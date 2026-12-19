import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import test from "node:test";
import request from "supertest";
import {
  assertLocalDatabase,
  cleanupPushTestData,
  makeMessaging,
  makeSilentLogger,
  mintPushToken,
  setupPushTestEnvironment,
  snapshotPushPolicies,
  testDeviceRegistration
} from "./support/pushTestUtils.mjs";

const testEnv = setupPushTestEnvironment();
assertLocalDatabase();
const prefix = testEnv.prefix;

const { default: app } = await import("../server/index.js");
const { getDb } = await import("../server/db.js");
const { ensurePushSchema, getPushDeviceForUser } = await import("../server/pushDb.js");
const { queryAuthDatabase } = await import("../server/authDb.js");
const { verifyPushSessionToken } = await import("../server/pushSession.js");
const { resetRateLimits } = await import("../server/rateLimit.js");
const {
  resetFcmProviderDependenciesForTests,
  setFcmProviderDependenciesForTests
} = await import("../server/providers/fcmProvider.js");

const STUDENT_TOKEN = await mintPushToken({ id: 1, role: "student", full_name: "Tanisha Vakati" });
const STUDENT_B_TOKEN = await mintPushToken({ id: 2, role: "student", full_name: "Second Student" });
const TEACHER_TOKEN = await mintPushToken({ id: 2, role: "teacher", full_name: "Padmaja Vakati" });
const ADMIN_TOKEN = await mintPushToken({ id: 3, role: "admin", full_name: "Push Test Admin" });
const OTHER_ADMIN_TOKEN = await mintPushToken({ id: 4, role: "supervisor", full_name: "Push Test Admin" });

let policySnapshot = [];
let messaging = null;

function auth(token) {
  return { Authorization: `Bearer ${token}` };
}

function bearer(token) {
  return `Bearer ${token}`;
}

async function registerDevice(token, installationSuffix, rawTokenSuffix = installationSuffix) {
  const registration = testDeviceRegistration(prefix, rawTokenSuffix);
  const response = await request(app)
    .post("/api/push/devices")
    .set(auth(token))
    .send({
      installation_id: `${prefix}-install-${installationSuffix}`,
      fcm_token: registration.token,
      platform: "web",
      notification_permission: "granted"
    });
  return { response, registration, installationId: `${prefix}-install-${installationSuffix}` };
}

async function activeDeviceCount(installationPrefix) {
  const result = await queryAuthDatabase(
    "SELECT COUNT(*)::int AS count FROM communication.push_devices WHERE installation_id LIKE $1 AND is_active AND revoked_at IS NULL",
    [`${installationPrefix}%`]
  );
  return result.rows[0].count;
}

test.before(async () => {
  await ensurePushSchema();
  await getDb();
  policySnapshot = await snapshotPushPolicies();
  await queryAuthDatabase("DELETE FROM communication.push_notifications WHERE dedupe_key LIKE $1", [`%${prefix}%`]);
  await queryAuthDatabase("DELETE FROM communication.push_devices WHERE installation_id LIKE $1", [`${prefix}%`]);
});

test.beforeEach(() => {
  resetRateLimits();
  messaging = makeMessaging();
  setFcmProviderDependenciesForTests({
    getMessaging: async () => messaging,
    sleep: async () => {},
    logger: makeSilentLogger()
  });
});

test.afterEach(() => {
  resetFcmProviderDependenciesForTests();
  resetRateLimits();
});

test.after(async () => {
  resetFcmProviderDependenciesForTests();
  await cleanupPushTestData({ runId: testEnv.runId, policySnapshot });
  testEnv.cleanupDataFile();
});

test("login issues a signed push-capable session token from the existing account store", async () => {
  const data = JSON.parse(fs.readFileSync(process.env.CRABLEARN_DATA_PATH, "utf8"));
  const admin = [...(data.staff_accounts || []), ...(data.students || []), ...(data.educators || [])]
    .find((account) => String(account.role || "").toLowerCase() === "admin" && account.phone && account.password);
  assert.ok(admin, "a local admin account is required for this test");
  const response = await request(app)
    .post("/api/auth/login")
    .send({ phone: admin.phone, password: admin.password, role: "admin" });
  assert.equal(response.status, 200);
  assert.equal(response.body.ok, true);
  assert.ok(response.body.sessionToken);
  const actor = verifyPushSessionToken(response.body.sessionToken);
  assert.equal(actor.role, "admin");
  assert.equal(actor.id, Number(admin.id));
});

test("device endpoints require authentication and reject invalid bearer tokens", async () => {
  const missing = await request(app).get("/api/push/devices");
  assert.equal(missing.status, 401);
  const invalid = await request(app).get("/api/push/devices").set(auth("not-a-session-token"));
  assert.equal(invalid.status, 401);
  assert.equal(invalid.body.code, "PUSH_AUTH_REQUIRED");
});

test("device registration supports multiple devices, duplicate prevention, secure storage, and token refresh", async () => {
  const first = await registerDevice(STUDENT_TOKEN, "multi-a");
  assert.equal(first.response.status, 201);
  assert.equal(first.response.body.ok, true);
  assert.ok(first.response.body.device.id);
  assert.equal(JSON.stringify(first.response.body).includes(first.registration.token), false);
  assert.equal(JSON.stringify(first.response.body).includes("token_hash"), false);
  assert.equal(JSON.stringify(first.response.body).includes("fcm_token"), false);

  const stored = await queryAuthDatabase(
    "SELECT * FROM communication.push_devices WHERE id = $1",
    [first.response.body.device.id]
  );
  assert.equal(stored.rows.length, 1);
  assert.notEqual(stored.rows[0].fcm_token, first.registration.token);
  assert.match(stored.rows[0].fcm_token, /^v1\./);
  assert.equal(stored.rows[0].token_hash, crypto.createHash("sha256").update(first.registration.token).digest("hex"));

  const duplicate = await request(app)
    .post("/api/push/devices")
    .set(auth(STUDENT_TOKEN))
    .send({
      installation_id: first.installationId,
      fcm_token: first.registration.token,
      platform: "web",
      notification_permission: "granted"
    });
  assert.equal(duplicate.status, 200);
  assert.equal(duplicate.body.device.id, first.response.body.device.id);
  assert.equal(await activeDeviceCount(first.installationId), 1);

  const second = await registerDevice(STUDENT_TOKEN, "multi-b");
  assert.equal(second.response.status, 201);
  const list = await request(app).get("/api/push/devices").set(auth(STUDENT_TOKEN));
  assert.equal(list.status, 200);
  assert.equal(list.body.ok, true);
  assert.ok(list.body.devices.length >= 2);
  assert.ok(list.body.events.some((event) => event.id === "class_reminder"));
  assert.equal(JSON.stringify(list.body).includes(first.registration.token), false);
  assert.equal(JSON.stringify(list.body).includes(second.registration.token), false);

  const oldUpdatedAt = stored.rows[0].token_updated_at;
  await new Promise((resolve) => setTimeout(resolve, 20));
  const refreshedToken = testDeviceRegistration(prefix, "multi-a-refreshed");
  const refresh = await request(app)
    .post("/api/push/devices")
    .set(auth(STUDENT_TOKEN))
    .send({
      installation_id: first.installationId,
      fcm_token: refreshedToken.token,
      platform: "web",
      notification_permission: "granted"
    });
  assert.equal(refresh.status, 200);
  assert.equal(refresh.body.device.id, first.response.body.device.id);
  const afterRefresh = await queryAuthDatabase(
    "SELECT * FROM communication.push_devices WHERE id = $1",
    [first.response.body.device.id]
  );
  assert.notEqual(afterRefresh.rows[0].fcm_token, stored.rows[0].fcm_token);
  assert.equal(afterRefresh.rows[0].token_hash, crypto.createHash("sha256").update(refreshedToken.token).digest("hex"));
  assert.ok(new Date(afterRefresh.rows[0].token_updated_at).getTime() >= new Date(oldUpdatedAt).getTime());
  assert.equal(await activeDeviceCount(first.installationId), 1);
});

test("device preferences update, validate, and are enforced only for the owning user", async () => {
  const registration = await registerDevice(STUDENT_TOKEN, "prefs");
  const deviceId = registration.response.body.device.id;
  const patch = await request(app)
    .patch(`/api/push/devices/${deviceId}/preferences`)
    .set(auth(STUDENT_TOKEN))
    .send({ preferences: { assignment: false, class_reminder: true } });
  assert.equal(patch.status, 200);
  assert.equal(patch.body.device.preferences.assignment, false);
  assert.equal(patch.body.device.preferences.class_reminder, true);

  const invalid = await request(app)
    .patch(`/api/push/devices/${deviceId}/preferences`)
    .set(auth(STUDENT_TOKEN))
    .send({ preferences: { made_up_event: false } });
  assert.equal(invalid.status, 400);
  assert.equal(invalid.body.code, "UNKNOWN_PUSH_EVENT");

  const notOwned = await request(app)
    .patch(`/api/push/devices/${deviceId}/preferences`)
    .set(auth(STUDENT_B_TOKEN))
    .send({ preferences: { assignment: true } });
  assert.equal(notOwned.status, 404);
  const deleteNotOwned = await request(app)
    .delete(`/api/push/devices/${deviceId}`)
    .set(auth(STUDENT_B_TOKEN));
  assert.equal(deleteNotOwned.status, 404);
  const getB = await request(app).get("/api/push/devices").set(auth(STUDENT_B_TOKEN));
  assert.equal(getB.body.devices.some((device) => device.id === deviceId), false);
});

test("a new account on the same installation revokes the previous account's registration", async () => {
  const userA = await mintPushToken({ id: 920010, role: "student", full_name: "Switch A" });
  const userB = await mintPushToken({ id: 920011, role: "student", full_name: "Switch B" });
  const registration = await registerDevice(userA, "switch");
  const oldDeviceId = registration.response.body.device.id;
  const switched = await request(app)
    .post("/api/push/devices")
    .set(auth(userB))
    .send({
      installation_id: registration.installationId,
      fcm_token: registration.registration.token,
      platform: "web",
      notification_permission: "granted"
    });
  assert.equal(switched.status, 201);
  assert.notEqual(switched.body.device.id, oldDeviceId);
  const oldDevice = await getPushDeviceForUser({ deviceId: oldDeviceId, userId: 920010, userRole: "student" });
  assert.equal(oldDevice.is_active, false);
  assert.ok(oldDevice.revoked_at);
  const listA = await request(app).get("/api/push/devices").set(auth(userA));
  assert.equal(listA.body.devices.some((device) => device.id === oldDeviceId), false);
  const listB = await request(app).get("/api/push/devices").set(auth(userB));
  assert.equal(listB.body.devices.some((device) => device.id === switched.body.device.id), true);
});

test("device removal revokes the registration immediately", async () => {
  const registration = await registerDevice(STUDENT_TOKEN, "remove");
  const deviceId = registration.response.body.device.id;
  const removed = await request(app).delete(`/api/push/devices/${deviceId}`).set(auth(STUDENT_TOKEN));
  assert.equal(removed.status, 200);
  assert.equal(removed.body.ok, true);
  assert.equal(removed.body.device.is_active, false);
  assert.ok(removed.body.device.revoked_at);
  const list = await request(app).get("/api/push/devices").set(auth(STUDENT_TOKEN));
  assert.equal(list.body.devices.some((device) => device.id === deviceId), false);
  const again = await request(app).delete(`/api/push/devices/${deviceId}`).set(auth(STUDENT_TOKEN));
  assert.equal(again.status, 200);
  assert.equal(again.body.already_revoked, true);
});

test("device write rate limits return 429 with Retry-After", async () => {
  const previousLimit = process.env.PUSH_RATE_DEVICE_WRITES_PER_MINUTE;
  process.env.PUSH_RATE_DEVICE_WRITES_PER_MINUTE = "2";
  resetRateLimits();
  try {
    const limitedUser = await mintPushToken({ id: 920020, role: "student", full_name: "Rate Limit User" });
    const registration = testDeviceRegistration(prefix, "rate");
    const payload = {
      installation_id: `${prefix}-install-rate`,
      fcm_token: registration.token,
      platform: "web",
      notification_permission: "granted"
    };
    const first = await request(app).post("/api/push/devices").set(auth(limitedUser)).send(payload);
    const second = await request(app).post("/api/push/devices").set(auth(limitedUser)).send(payload);
    const third = await request(app).post("/api/push/devices").set(auth(limitedUser)).send(payload);
    assert.equal(first.status, 201);
    assert.equal(second.status, 200);
    assert.equal(third.status, 429);
    assert.equal(third.body.code, "PUSH_RATE_LIMITED");
    assert.ok(Number(third.headers["retry-after"]) >= 1);
  } finally {
    process.env.PUSH_RATE_DEVICE_WRITES_PER_MINUTE = previousLimit || "1000";
    resetRateLimits();
  }
});

test("admin approval queues, approves, delivers, rejects, and configures policies", async () => {
  const studentDevice = await registerDevice(STUDENT_TOKEN, "ai-target");
  assert.equal(studentDevice.response.status, 201);

  const studentAttempt = await request(app)
    .post("/api/push/admin/ai-drafts")
    .set(auth(STUDENT_TOKEN))
    .send({ target_user_id: 1, target_user_role: "student", prompt: "Hello" });
  assert.equal(studentAttempt.status, 403);

  const draft = await request(app)
    .post("/api/push/admin/ai-drafts")
    .set(auth(ADMIN_TOKEN))
    .send({
      target_user_id: 1,
      target_user_role: "student",
      prompt: "Reply to the student about the class time.",
      request_id: `${prefix}-api-ai-1`
    });
  assert.equal(draft.status, 201);
  assert.equal(draft.body.notification.status, "pending_approval");
  assert.equal(draft.body.notification.is_ai_generated, true);
  assert.equal(draft.body.requires_approval, true);
  assert.equal(messaging.messages.length, 0);
  const draftId = draft.body.notification.id;

  const approvals = await request(app).get("/api/push/admin/approvals").set(auth(ADMIN_TOKEN));
  assert.equal(approvals.status, 200);
  assert.equal(approvals.body.notifications.some((item) => item.id === draftId), true);
  assert.equal(approvals.body.notifications.find((item) => item.id === draftId).source, "ai");

  const approved = await request(app)
    .post(`/api/push/admin/notifications/${draftId}/approve`)
    .set(auth(ADMIN_TOKEN))
    .send({});
  assert.equal(approved.status, 200);
  assert.equal(approved.body.ok, true);
  assert.equal(approved.body.notification.status, "sent");
  assert.equal(approved.body.notification.approved_by_name, "Push Test Admin");
  assert.ok(messaging.messages.length >= 1);
  assert.equal(messaging.messages[0].data.event_type, "admin_approved_ai_reply");
  assert.equal(approved.body.deliveries.every((delivery) => delivery.status === "sent"), true);
  const messagesAfterApproval = messaging.messages.length;

  const duplicateApproval = await request(app)
    .post(`/api/push/admin/notifications/${draftId}/approve`)
    .set(auth(ADMIN_TOKEN))
    .send({});
  assert.equal(duplicateApproval.status, 409);

  const rejectDraft = await request(app)
    .post("/api/push/admin/ai-drafts")
    .set(auth(ADMIN_TOKEN))
    .send({
      target_user_id: 1,
      target_user_role: "student",
      prompt: "Follow up",
      request_id: `${prefix}-api-ai-2`
    });
  assert.equal(rejectDraft.status, 201);
  const rejected = await request(app)
    .post(`/api/push/admin/notifications/${rejectDraft.body.notification.id}/reject`)
    .set(auth(ADMIN_TOKEN))
    .send({ reason: "Needs a different tone" });
  assert.equal(rejected.status, 200);
  assert.equal(rejected.body.notification.status, "rejected");
  assert.equal(messaging.messages.length, messagesAfterApproval);

  const policiesBefore = await request(app).get("/api/push/admin/policies").set(auth(ADMIN_TOKEN));
  assert.equal(policiesBefore.status, 200);
  assert.ok(policiesBefore.body.policies.some((policy) => policy.event_type === "admin_approved_ai_reply" && policy.auto_approve_allowed === false));

  const noPolicyAuto = await request(app)
    .put("/api/push/admin/policies/admin_approved_ai_reply")
    .set(auth(ADMIN_TOKEN))
    .send({ enabled: true, autoApprove: true });
  assert.equal(noPolicyAuto.status, 400);
  assert.equal(noPolicyAuto.body.code, "AI_POLICY_AUTO_APPROVE_FORBIDDEN");

  const nonAdminPolicy = await request(app)
    .put("/api/push/admin/policies/class_reminder")
    .set(auth(STUDENT_TOKEN))
    .send({ enabled: true, autoApprove: true });
  assert.equal(nonAdminPolicy.status, 403);

  const autoPolicy = await request(app)
    .put("/api/push/admin/policies/class_reminder")
    .set(auth(OTHER_ADMIN_TOKEN))
    .send({ enabled: true, autoApprove: true });
  assert.equal(autoPolicy.status, 200);
  assert.equal(autoPolicy.body.policy.auto_approve, true);
  const policiesAfter = await request(app).get("/api/push/admin/policies").set(auth(ADMIN_TOKEN));
  assert.equal(policiesAfter.body.policies.find((policy) => policy.event_type === "class_reminder").auto_approve, true);
});

test("announcement and payment-reminder event APIs create queued push notifications", async () => {
  const studentDevice = await registerDevice(STUDENT_TOKEN, "events");
  assert.equal(studentDevice.response.status, 201);
  await request(app)
    .put("/api/push/admin/policies/educator_announcement")
    .set(auth(ADMIN_TOKEN))
    .send({ enabled: true, autoApprove: true });
  await request(app)
    .put("/api/push/admin/policies/payment_reminder")
    .set(auth(ADMIN_TOKEN))
    .send({ enabled: true, autoApprove: true });

  const announcement = await request(app)
    .post("/api/push/events/announcement")
    .set(auth(TEACHER_TOKEN))
    .send({
      title: "Class notes update",
      message: "Please review the notes before tomorrow's lesson.",
      request_id: `${prefix}-api-announcement`
    });
  assert.equal(announcement.status, 201);
  assert.equal(announcement.body.ok, true);
  assert.equal(announcement.body.notifications.length, 1);
  assert.equal(announcement.body.notifications[0].status, "sent");
  assert.equal(announcement.body.notifications[0].is_ai_generated, false);

  const payment = await request(app)
    .post("/api/push/admin/events/payment-reminder")
    .set(auth(ADMIN_TOKEN))
    .send({ student_ids: [1], due_date: `${prefix}-api-due` });
  assert.equal(payment.status, 201);
  assert.equal(payment.body.notifications.length, 1);
  assert.equal(payment.body.notifications[0].status, "sent");
  assert.ok(messaging.messages.length >= 2);
  assert.ok(messaging.messages.some((message) => message.data.event_type === "educator_announcement"));
  assert.ok(messaging.messages.some((message) => message.data.event_type === "payment_reminder"));
});

test("cron queue endpoint requires CRON_SECRET and processes due notifications", async () => {
  const unauthorized = await request(app).get("/api/cron/push-queue");
  assert.equal(unauthorized.status, 401);
  const authorized = await request(app)
    .get("/api/cron/push-queue")
    .set("Authorization", `Bearer ${process.env.CRON_SECRET}`);
  assert.equal(authorized.status, 200);
  assert.equal(authorized.body.ok, true);
  assert.equal(typeof authorized.body.claimed, "number");
});
