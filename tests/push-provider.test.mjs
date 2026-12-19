import assert from "node:assert/strict";
import test from "node:test";
import {
  makeMessaging,
  makeSilentLogger,
  setupPushTestEnvironment
} from "./support/pushTestUtils.mjs";

const testEnv = setupPushTestEnvironment();

const {
  buildFcmMessage,
  handleInvalidRegistration,
  resetFcmProviderDependenciesForTests,
  sendPushNotification,
  sendPushToDevices,
  sendPushToUser,
  setFcmProviderDependenciesForTests
} = await import("../server/providers/fcmProvider.js");

const baseNotification = {
  id: "11111111-1111-4111-8111-111111111111",
  event_type: "class_reminder",
  title: "Class starts soon",
  body: "Your class starts at 10:30 am.",
  data: {
    event_type: "class_reminder",
    url: "/Student%20portal",
    entity_type: "meeting",
    entity_id: "meet-123"
  },
  target_user_id: 1,
  target_user_role: "student",
  dedupe_key: "class_reminder:meet-123:student:1"
};

const baseDevice = {
  id: "22222222-2222-4222-8222-222222222222",
  token: "fcm-provider-test-token-0123456789-abcdefghijklmnopqrstuvwxyz",
  platform: "web"
};

test.beforeEach(() => {
  resetFcmProviderDependenciesForTests();
});

test.afterEach(() => {
  resetFcmProviderDependenciesForTests();
});

test.after(() => {
  testEnv.cleanupDataFile();
});

test("sendPushNotification sends data-only FCM payloads without credentials or raw tokens", async () => {
  const messaging = makeMessaging();
  setFcmProviderDependenciesForTests({ getMessaging: async () => messaging, logger: makeSilentLogger(), sleep: async () => {} });
  const result = await sendPushNotification({ token: baseDevice.token, notification: baseNotification, deviceId: baseDevice.id });
  assert.equal(result.ok, true);
  assert.equal(result.attempts, 1);
  assert.equal(messaging.messages.length, 1);
  const message = messaging.messages[0];
  assert.equal(message.token, baseDevice.token);
  assert.equal(message.notification, undefined);
  assert.equal(message.data.title, "Class starts soon");
  assert.equal(message.data.body, "Your class starts at 10:30 am.");
  assert.equal(message.data.url, "/Student%20portal");
  assert.equal(message.data.event_type, "class_reminder");
  assert.equal(message.data.notification_id, baseNotification.id);
  assert.equal(message.webpush.headers.Urgency, "high");
  assert.equal(JSON.stringify(message.data).includes("otp"), false);
  assert.equal(JSON.stringify(message.data).includes(baseDevice.token), false);
});

test("sendPushNotification retries transient FCM errors and succeeds", async () => {
  const attempts = [];
  const messaging = makeMessaging((message, count) => {
    attempts.push(count);
    if (count < 3) {
      throw Object.assign(new Error("FCM is temporarily unavailable."), { code: "messaging/server-unavailable" });
    }
    return "projects/test/messages/retry-success";
  });
  const sleeps = [];
  setFcmProviderDependenciesForTests({
    getMessaging: async () => messaging,
    logger: makeSilentLogger(),
    sleep: async (ms) => { sleeps.push(ms); }
  });
  const result = await sendPushNotification(
    { token: baseDevice.token, notification: baseNotification },
    { maxAttempts: 3, retryBaseMs: 10 }
  );
  assert.equal(result.ok, true);
  assert.equal(result.attempts, 3);
  assert.equal(attempts.length, 3);
  assert.equal(messaging.messages.length, 3);
  assert.deepEqual(sleeps, [10, 20]);
});

test("sendPushNotification retries exhausted transient failures and reports failure", async () => {
  const messaging = makeMessaging(() => {
    throw Object.assign(new Error("Internal FCM error."), { code: "messaging/internal-error" });
  });
  setFcmProviderDependenciesForTests({ getMessaging: async () => messaging, logger: makeSilentLogger(), sleep: async () => {} });
  const result = await sendPushNotification(
    { token: baseDevice.token, notification: baseNotification },
    { maxAttempts: 3, retryBaseMs: 0 }
  );
  assert.equal(result.ok, false);
  assert.equal(result.attempts, 3);
  assert.equal(result.errorCode, "messaging/internal-error");
  assert.equal(result.retryable, true);
  assert.equal(messaging.messages.length, 3);
});

test("invalid FCM registrations are revoked and not retried", async () => {
  const messaging = makeMessaging(() => {
    throw Object.assign(new Error("The registration token is not registered."), {
      code: "messaging/registration-token-not-registered"
    });
  });
  const revoked = [];
  setFcmProviderDependenciesForTests({
    getMessaging: async () => messaging,
    logger: makeSilentLogger(),
    sleep: async () => {},
    revokeDevice: async (deviceId) => { revoked.push(deviceId); return { id: deviceId, is_active: false }; }
  });
  const result = await sendPushNotification({
    token: baseDevice.token,
    notification: baseNotification,
    deviceId: baseDevice.id
  });
  assert.equal(result.ok, false);
  assert.equal(result.attempts, 1);
  assert.equal(result.invalidRegistration, true);
  assert.equal(result.errorCode, "messaging/registration-token-not-registered");
  assert.deepEqual(revoked, [baseDevice.id]);
});

test("AI-generated pushes are blocked until approved", async () => {
  const messaging = makeMessaging();
  setFcmProviderDependenciesForTests({ getMessaging: async () => messaging, logger: makeSilentLogger(), sleep: async () => {} });
  const draft = {
    ...baseNotification,
    id: "33333333-3333-4333-8333-333333333333",
    event_type: "admin_approved_ai_reply",
    title: "Update from CrabLearn",
    body: "Your educator posted an update.",
    is_ai_generated: true,
    approved_at: null
  };
  const blocked = await sendPushNotification({ token: baseDevice.token, notification: draft });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.errorCode, "AI_APPROVAL_REQUIRED");
  assert.equal(messaging.messages.length, 0);

  const approved = { ...draft, approved_at: new Date().toISOString(), approved_by_name: "Test Admin" };
  const sent = await sendPushNotification({ token: baseDevice.token, notification: approved });
  assert.equal(sent.ok, true);
  assert.equal(messaging.messages.length, 1);
});

test("buildFcmMessage rejects OTPs, passwords, phone numbers, and unsafe data keys", () => {
  assert.throws(
    () => buildFcmMessage({ token: baseDevice.token, notification: { ...baseNotification, title: "Your OTP", body: "Use code 123456" } }),
    /one-time code/
  );
  assert.throws(
    () => buildFcmMessage({ token: baseDevice.token, notification: { ...baseNotification, title: "Password update", body: "Your password was changed" } }),
    /password/
  );
  assert.throws(
    () => buildFcmMessage({ token: baseDevice.token, notification: { ...baseNotification, body: "Call 9876543210 now" } }),
    /phone number/
  );
  assert.throws(
    () => buildFcmMessage({ token: baseDevice.token, notification: { ...baseNotification, data: { otp: "123456" } } }),
    /not permitted/
  );
});

test("sendPushToDevices returns per-device results", async () => {
  const messaging = makeMessaging((message) => {
    if (message.token.includes("invalid")) {
      throw Object.assign(new Error("Invalid token"), { code: "messaging/invalid-registration-token" });
    }
    return "projects/test/messages/ok";
  });
  const revoked = [];
  setFcmProviderDependenciesForTests({
    getMessaging: async () => messaging,
    logger: makeSilentLogger(),
    sleep: async () => {},
    revokeDevice: async (deviceId) => { revoked.push(deviceId); return null; }
  });
  const results = await sendPushToDevices([
    { id: "device-ok", token: "valid-fcm-token-0123456789-abcdefghijklmnopqrstuvwxyz" },
    { id: "device-bad", token: "invalid-fcm-token-0123456789-abcdefghijklmnopqrstuvwxyz" }
  ], baseNotification);
  assert.equal(results.length, 2);
  assert.equal(results[0].ok, true);
  assert.equal(results[1].ok, false);
  assert.equal(results[1].invalidRegistration, true);
  assert.deepEqual(revoked, ["device-bad"]);
});

test("sendPushToUser respects device lookup and event preferences", async () => {
  const messaging = makeMessaging();
  let listArgs = null;
  setFcmProviderDependenciesForTests({
    getMessaging: async () => messaging,
    logger: makeSilentLogger(),
    sleep: async () => {},
    listDevices: async (args) => {
      listArgs = args;
      return args.userId === 1
        ? [{ id: "device-1", token: baseDevice.token, platform: "web", tokenError: null }]
        : [];
    }
  });
  const result = await sendPushToUser({
    userId: 1,
    userRole: "student",
    notification: baseNotification,
    eventType: "class_reminder"
  });
  assert.equal(result.ok, true);
  assert.equal(result.sent, 1);
  assert.equal(result.noDevices, false);
  assert.deepEqual(listArgs, { userId: 1, userRole: "student", eventType: "class_reminder" });
  listArgs = null;
  const noDevices = await sendPushToUser({
    userId: 2,
    userRole: "teacher",
    notification: baseNotification,
    eventType: "class_reminder"
  });
  assert.equal(noDevices.ok, true);
  assert.equal(noDevices.noDevices, true);
  assert.equal(listArgs.userRole, "teacher");
});

test("handleInvalidRegistration is safe for missing or failed revocations", async () => {
  assert.equal(await handleInvalidRegistration(null), null);
  const revoked = [];
  setFcmProviderDependenciesForTests({
    logger: makeSilentLogger(),
    revokeDevice: async (deviceId) => { revoked.push(deviceId); return { id: deviceId }; }
  });
  const result = await handleInvalidRegistration("device-123", { code: "messaging/invalid-registration-token" });
  assert.equal(result.id, "device-123");
  assert.deepEqual(revoked, ["device-123"]);
  setFcmProviderDependenciesForTests({
    logger: makeSilentLogger(),
    revokeDevice: async () => { throw new Error("db down"); }
  });
  assert.equal(await handleInvalidRegistration("device-456"), null);
});
