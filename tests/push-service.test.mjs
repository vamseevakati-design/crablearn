import assert from "node:assert/strict";
import test from "node:test";
import {
  assertLocalDatabase,
  cleanupPushTestData,
  makeMessaging,
  makeSilentLogger,
  setupPushTestEnvironment,
  snapshotPushPolicies,
  testDeviceRegistration
} from "./support/pushTestUtils.mjs";

const testEnv = setupPushTestEnvironment();
assertLocalDatabase();
const prefix = testEnv.prefix;

const { queryAuthDatabase } = await import("../server/authDb.js");
const {
  ensurePushSchema,
  getPushDeviceForUser,
  listPushDeliveriesForNotification,
  pruneStalePushDevices,
  registerPushDevice,
  updatePushDevicePreferencesForUser,
  upsertPushPolicy
} = await import("../server/pushDb.js");
const {
  approvePushNotificationById,
  createAiDraft,
  notifyAssignmentCreated,
  notifyClassCancelled,
  notifyClassRescheduled,
  notifyEducatorAnnouncement,
  notifyPaymentReminders,
  processDuePushQueue,
  rejectPushNotificationById,
  scheduleClassRemindersForMeeting,
  updatePushPolicy
} = await import("../server/pushService.js");
const {
  resetFcmProviderDependenciesForTests,
  setFcmProviderDependenciesForTests
} = await import("../server/providers/fcmProvider.js");
const { PUSH_EVENT_IDS } = await import("../shared/pushCatalog.js");

const ADMIN = { id: 3, role: "admin", full_name: "Push Test Admin" };
const TEACHER = { id: 2, role: "teacher", full_name: "Padmaja Vakati" };
const DEVICE_A = testDeviceRegistration(prefix, "student-a");
const DEVICE_B = testDeviceRegistration(prefix, "student-b");

let policySnapshot = [];
let messaging = null;
let messagingBehavior = null;

async function clearPolicies() {
  for (const eventType of PUSH_EVENT_IDS) {
    await upsertPushPolicy({
      eventType,
      enabled: false,
      autoApprove: false,
      actor: ADMIN
    });
  }
}

async function findNotifications(eventType, targetUserId = null) {
  const params = [`%${prefix}%`, eventType];
  let extra = "";
  if (targetUserId != null) {
    params.push(Number(targetUserId));
    extra = `AND target_user_id = $${params.length}`;
  }
  const result = await queryAuthDatabase(
    `SELECT * FROM communication.push_notifications
     WHERE dedupe_key LIKE $1 AND event_type = $2 ${extra}
     ORDER BY created_at ASC`,
    params
  );
  return result.rows;
}

function assignmentFor(id, studentId = 1, teacherId = 2) {
  return {
    id,
    student: { id: studentId, role: "student", full_name: "Tanisha Vakati", email: null, phone: null },
    teacher: { id: teacherId, role: "teacher", full_name: "Padmaja Vakati", email: null, phone: null }
  };
}

test.before(async () => {
  await ensurePushSchema();
  policySnapshot = await snapshotPushPolicies();
  await queryAuthDatabase("DELETE FROM communication.push_notifications WHERE dedupe_key LIKE $1", [`%${prefix}%`]);
  await queryAuthDatabase("DELETE FROM communication.push_devices WHERE installation_id LIKE $1", [`${prefix}%`]);
  await registerPushDevice({
    userId: 1,
    userRole: "student",
    installationId: DEVICE_A.installationId,
    token: DEVICE_A.token,
    platform: "web",
    notificationPermission: "granted"
  });
  const deviceB = await registerPushDevice({
    userId: 1,
    userRole: "student",
    installationId: DEVICE_B.installationId,
    token: DEVICE_B.token,
    platform: "web",
    notificationPermission: "granted"
  });
  await updatePushDevicePreferencesForUser({
    deviceId: deviceB.device.id,
    userId: 1,
    userRole: "student",
    preferences: { assignment: false }
  });
});

test.beforeEach(async () => {
  await clearPolicies();
  messagingBehavior = null;
  messaging = makeMessaging((message, count) => {
    if (messagingBehavior) {
      return messagingBehavior(message, count);
    }
    return `projects/push-test/messages/${count}`;
  });
  setFcmProviderDependenciesForTests({
    getMessaging: async () => messaging,
    sleep: async () => {},
    logger: makeSilentLogger(),
    listDevices: async () => []
  });
});

test.afterEach(() => {
  resetFcmProviderDependenciesForTests();
  messagingBehavior = null;
});

test.after(async () => {
  resetFcmProviderDependenciesForTests();
  await cleanupPushTestData({ runId: testEnv.runId, policySnapshot });
  testEnv.cleanupDataFile();
});

test("class reminders require approval when no policy is set, then deliver once approved and due", async () => {
  const start = new Date(Date.now() + 40 * 60 * 1000).toISOString();
  const meeting = {
    id: `meet-${prefix}-reminder`,
    starts_at: start,
    duration_min: 45,
    students: [{ id: 1, role: "student" }],
    teachers: [{ id: 2, role: "teacher" }]
  };
  await scheduleClassRemindersForMeeting({ meeting, leadMinutes: 15, requestedBy: ADMIN });
  await scheduleClassRemindersForMeeting({ meeting, leadMinutes: 15, requestedBy: ADMIN });
  const rows = await findNotifications("class_reminder");
  assert.equal(rows.length, 2);
  assert.equal(rows.every((row) => row.status === "pending_approval"), true);
  assert.equal(messaging.messages.length, 0);

  const studentReminder = rows.find((row) => row.target_user_role === "student");
  const teacherReminder = rows.find((row) => row.target_user_role === "teacher");
  assert.ok(studentReminder);
  assert.equal(teacherReminder.status, "pending_approval");

  const approved = await approvePushNotificationById({ id: studentReminder.id, actor: ADMIN });
  assert.equal(approved.notification.status, "scheduled");
  assert.equal(approved.notification.approved_by_name, ADMIN.full_name);
  assert.equal(messaging.messages.length, 0);
  assert.equal((await processDuePushQueue({ notificationIds: [studentReminder.id] })).claimed, 0);

  await queryAuthDatabase(
    "UPDATE communication.push_notifications SET scheduled_for = NOW() - INTERVAL '1 minute' WHERE id = $1",
    [studentReminder.id]
  );
  const processed = await processDuePushQueue({ notificationIds: [studentReminder.id] });
  assert.equal(processed.claimed, 1);
  assert.equal(messaging.messages.length, 2);
  assert.equal(new Set(messaging.messages.map((m) => m.token)).size, 2);
  const latest = await queryAuthDatabase("SELECT * FROM communication.push_notifications WHERE id = $1", [studentReminder.id]);
  assert.equal(latest.rows[0].status, "sent");
  assert.ok(latest.rows[0].sent_at);
  const deliveries = await listPushDeliveriesForNotification(studentReminder.id);
  assert.equal(deliveries.length, 2);
  assert.equal(deliveries.every((delivery) => delivery.status === "sent" && delivery.attempt_count === 1), true);

  const teacherApproved = await approvePushNotificationById({ id: teacherReminder.id, actor: ADMIN });
  assert.equal(teacherApproved.notification.status, "scheduled");
  await queryAuthDatabase(
    "UPDATE communication.push_notifications SET scheduled_for = NOW() - INTERVAL '1 minute' WHERE id = $1",
    [teacherReminder.id]
  );
  await processDuePushQueue({ notificationIds: [teacherReminder.id] });
  const teacherLatest = await queryAuthDatabase("SELECT * FROM communication.push_notifications WHERE id = $1", [teacherReminder.id]);
  assert.equal(teacherLatest.rows[0].status, "no_devices");
  assert.equal(messaging.messages.length, 2);
});

test("explicit policy automation delivers system notifications, respects device preferences, and dedupes duplicates", async () => {
  await updatePushPolicy({ eventType: "assignment", enabled: true, autoApprove: true, actor: ADMIN });
  const assignment = assignmentFor(`${prefix}-assignment-1`);
  const first = await notifyAssignmentCreated({ assignment, requestedBy: ADMIN });
  const studentResult = first.notifications.find((item) => item.notification.target_user_role === "student");
  const teacherResult = first.notifications.find((item) => item.notification.target_user_role === "teacher");
  assert.equal(studentResult.notification.status, "sent");
  assert.equal(teacherResult.notification.status, "no_devices");
  assert.equal(messaging.messages.length, 1);
  assert.equal(messaging.messages[0].token, DEVICE_A.token);
  assert.equal(messaging.messages[0].data.event_type, "assignment");
  assert.equal(messaging.messages[0].data.title, "New learning pair");

  const deliveries = await listPushDeliveriesForNotification(studentResult.notification.id);
  assert.equal(deliveries.length, 1);
  assert.equal(deliveries[0].status, "sent");
  assert.equal(deliveries[0].attempt_count, 1);

  const second = await notifyAssignmentCreated({ assignment, requestedBy: ADMIN });
  assert.equal(second.notifications.every((item) => item.created === false), true);
  assert.equal(messaging.messages.length, 1);
  const rows = await findNotifications("assignment");
  assert.equal(rows.filter((row) => Number(row.target_user_id) === 1).length, 1);

  const direct = await queryAuthDatabase(
    "SELECT * FROM communication.push_notifications WHERE dedupe_key LIKE $1 AND target_user_role = 'student'",
    [`%${prefix}-assignment-1%`]
  );
  assert.equal(direct.rows[0].status, "sent");
  assert.equal(direct.rows[0].requires_approval, false);
  assert.equal(direct.rows[0].policy_auto_approved, true);
});

test("AI drafts always require approval, cannot be auto-approved, and are rejected when unsafe", async () => {
  await assert.rejects(
    updatePushPolicy({ eventType: "admin_approved_ai_reply", enabled: true, autoApprove: true, actor: ADMIN }),
    /AI-generated notifications can never be auto-approved/
  );
  const draftResult = await createAiDraft({
    actor: ADMIN,
    targetUserId: 1,
    targetUserRole: "student",
    prompt: "Reply to the student's schedule question.",
    requestId: `${prefix}-ai-1`,
    generator: async () => ({ title: "Schedule update", body: "Your class time has been updated. Open CrabLearn for details." })
  });
  assert.equal(draftResult.notification.status, "pending_approval");
  assert.equal(draftResult.notification.is_ai_generated, true);
  assert.equal(draftResult.notification.requires_approval, true);
  assert.equal(draftResult.notification.approved_at, null);
  assert.equal(messaging.messages.length, 0);
  const pendingRows = await findNotifications("admin_approved_ai_reply");
  assert.equal(pendingRows.length, 1);

  const approved = await approvePushNotificationById({ id: draftResult.notification.id, actor: ADMIN });
  assert.equal(approved.notification.status, "sent");
  assert.equal(approved.notification.approved_by_name, ADMIN.full_name);
  assert.ok(approved.notification.approved_at);
  assert.equal(messaging.messages.length, 2);
  const deliveries = await listPushDeliveriesForNotification(draftResult.notification.id);
  assert.equal(deliveries.length, 2);
  assert.equal(deliveries.every((delivery) => delivery.status === "sent"), true);

  await assert.rejects(
    approvePushNotificationById({ id: draftResult.notification.id, actor: ADMIN }),
    /Only notifications awaiting approval can be approved/
  );
  await assert.rejects(
    rejectPushNotificationById({ id: draftResult.notification.id, actor: ADMIN, reason: "late" }),
    /Only notifications awaiting approval can be rejected/
  );

  const rejectedDraft = await createAiDraft({
    actor: ADMIN,
    targetUserId: 1,
    targetUserRole: "student",
    requestId: `${prefix}-ai-2`,
    generator: async () => ({ title: "A follow-up", body: "Please check your updated timetable in CrabLearn." })
  });
  const rejected = await rejectPushNotificationById({
    id: rejectedDraft.notification.id,
    actor: ADMIN,
    reason: "Does not match the class context"
  });
  assert.equal(rejected.notification.status, "rejected");
  assert.equal(rejected.notification.rejection_reason, "Does not match the class context");
  assert.equal(messaging.messages.length, 2);

  await assert.rejects(
    createAiDraft({
      actor: ADMIN,
      targetUserId: 1,
      targetUserRole: "student",
      requestId: `${prefix}-ai-unsafe`,
      generator: async () => ({ title: "Your OTP", body: "Use code 123456 to continue." })
    }),
    /one-time code/
  );
  assert.equal(messaging.messages.length, 2);

  await assert.rejects(
    createAiDraft({
      actor: { id: 1, role: "student", full_name: "Student" },
      targetUserId: 1,
      targetUserRole: "student",
      requestId: `${prefix}-ai-forbidden`
    }),
    /Only administrators and supervisors/
  );
});

test("class cancellation and rescheduling cancel old reminders and create the right events", async () => {
  const start = new Date(Date.now() + 40 * 60 * 1000).toISOString();
  const meeting = {
    id: `meet-${prefix}-cancel`,
    starts_at: start,
    duration_min: 45,
    students: [{ id: 1, role: "student" }],
    teachers: [{ id: 2, role: "teacher" }]
  };
  await scheduleClassRemindersForMeeting({ meeting, leadMinutes: 15, requestedBy: ADMIN });
  await updatePushPolicy({ eventType: "class_cancelled", enabled: true, autoApprove: true, actor: ADMIN });
  const cancelled = await notifyClassCancelled({ meeting, requestedBy: ADMIN });
  assert.equal(cancelled.cancelledReminders, 2);
  const reminders = (await findNotifications("class_reminder"))
    .filter((row) => row.target_entity_id === meeting.id);
  assert.equal(reminders.every((row) => row.status === "cancelled"), true);
  const cancelRows = await findNotifications("class_cancelled");
  assert.equal(cancelRows.length, 2);
  assert.equal(messaging.messages.length, 2);
  assert.ok(messaging.messages.every((message) => message.data.event_type === "class_cancelled"));
  assert.equal((await findNotifications("class_cancelled")).filter((row) => row.status === "sent").length, 1);
  assert.equal((await findNotifications("class_cancelled")).filter((row) => row.status === "no_devices").length, 1);

  const start2 = new Date(Date.now() + 70 * 60 * 1000).toISOString();
  const shifted = new Date(Date.now() + 90 * 60 * 1000).toISOString();
  const meeting2 = {
    id: `meet-${prefix}-reschedule`,
    starts_at: start2,
    duration_min: 45,
    students: [{ id: 1, role: "student" }],
    teachers: [{ id: 2, role: "teacher" }]
  };
  await scheduleClassRemindersForMeeting({ meeting: meeting2, leadMinutes: 15, requestedBy: ADMIN });
  await updatePushPolicy({ eventType: "class_rescheduled", enabled: true, autoApprove: true, actor: ADMIN });
  const movedMeeting = { ...meeting2, starts_at: shifted };
  const rescheduled = await notifyClassRescheduled({
    meeting: movedMeeting,
    previousStartsAt: start2,
    requestedBy: ADMIN
  });
  assert.equal(rescheduled.cancelledReminders, 2);
  assert.equal(rescheduled.reminders.length, 2);
  const rescheduleRows = await findNotifications("class_rescheduled");
  assert.equal(rescheduleRows.length, 2);
  assert.equal(messaging.messages.length, 4);
  const allReminders = await queryAuthDatabase(
    "SELECT * FROM communication.push_notifications WHERE dedupe_key LIKE $1 AND event_type = 'class_reminder' ORDER BY created_at",
    [`%${prefix}-reschedule%`]
  );
  assert.equal(allReminders.rows.filter((row) => row.status === "cancelled").length, 2);
  assert.equal(allReminders.rows.filter((row) => row.status === "pending_approval").length, 2);
});

test("assignment events use only the allowed automated policy and do not bypass approval when policy is off", async () => {
  const assignment = assignmentFor(`${prefix}-assignment-2`);
  const result = await notifyAssignmentCreated({ assignment, requestedBy: ADMIN });
  assert.equal(result.notifications.every((item) => item.notification.status === "pending_approval"), true);
  assert.equal(messaging.messages.length, 0);
  const rows = await queryAuthDatabase(
    "SELECT * FROM communication.push_notifications WHERE dedupe_key LIKE $1",
    [`%${prefix}-assignment-2%`]
  );
  assert.equal(rows.rows.length, 2);
  assert.equal(rows.rows.every((row) => row.policy_auto_approved === false && row.requires_approval === true), true);
});

test("invalid FCM tokens are revoked and provider failures are retried with delivery logs", async () => {
  await updatePushPolicy({ eventType: "assignment", enabled: true, autoApprove: true, actor: ADMIN });
  const invalidRegistration = testDeviceRegistration(prefix, "invalid-user");
  const invalidDevice = await registerPushDevice({
    userId: 910001,
    userRole: "student",
    installationId: invalidRegistration.installationId,
    token: invalidRegistration.token,
    platform: "web",
    notificationPermission: "granted"
  });
  messagingBehavior = () => {
    throw Object.assign(new Error("The registration token is not registered."), {
      code: "messaging/registration-token-not-registered"
    });
  };
  const invalidAssignment = assignmentFor(`${prefix}-assignment-invalid`, 910001, 2);
  await notifyAssignmentCreated({ assignment: invalidAssignment, requestedBy: ADMIN });
  assert.equal(messaging.messages.length, 1);
  const invalidRows = await queryAuthDatabase(
    "SELECT * FROM communication.push_notifications WHERE dedupe_key LIKE $1 AND target_user_id = $2",
    [`%${prefix}-assignment-invalid%`, 910001]
  );
  assert.equal(invalidRows.rows[0].status, "failed");
  const invalidDeliveries = await listPushDeliveriesForNotification(invalidRows.rows[0].id);
  assert.equal(invalidDeliveries.length, 1);
  assert.equal(invalidDeliveries[0].status, "invalid_token");
  assert.equal(invalidDeliveries[0].attempt_count, 1);
  const revokedDevice = await getPushDeviceForUser({
    deviceId: invalidDevice.device.id,
    userId: 910001,
    userRole: "student"
  });
  assert.equal(revokedDevice.is_active, false);
  assert.ok(revokedDevice.revoked_at);

  messagingBehavior = () => {
    throw Object.assign(new Error("FCM is temporarily unavailable."), {
      code: "messaging/server-unavailable"
    });
  };
  const failureRegistration = testDeviceRegistration(prefix, "failure-user");
  await registerPushDevice({
    userId: 910002,
    userRole: "student",
    installationId: failureRegistration.installationId,
    token: failureRegistration.token,
    platform: "web",
    notificationPermission: "granted"
  });
  const failureAssignment = assignmentFor(`${prefix}-assignment-failure`, 910002, 2);
  await notifyAssignmentCreated({ assignment: failureAssignment, requestedBy: ADMIN });
  assert.equal(messaging.messages.length, 4);
  const failureRows = await queryAuthDatabase(
    "SELECT * FROM communication.push_notifications WHERE dedupe_key LIKE $1 AND target_user_id = $2",
    [`%${prefix}-assignment-failure%`, 910002]
  );
  assert.equal(failureRows.rows[0].status, "failed");
  assert.equal(failureRows.rows[0].attempt_count, 3);
  const failureDeliveries = await listPushDeliveriesForNotification(failureRows.rows[0].id);
  assert.equal(failureDeliveries.length, 1);
  assert.equal(failureDeliveries[0].status, "failed");
  assert.equal(failureDeliveries[0].attempt_count, 3);
  assert.equal(failureDeliveries[0].error_code, "messaging/server-unavailable");
});

test("stale registrations are pruned", async () => {
  const registration = testDeviceRegistration(prefix, "stale-user");
  const created = await registerPushDevice({
    userId: 910003,
    userRole: "student",
    installationId: registration.installationId,
    token: registration.token,
    platform: "web",
    notificationPermission: "granted"
  });
  await queryAuthDatabase(
    "UPDATE communication.push_devices SET last_seen_at = NOW() - INTERVAL '61 days' WHERE id = $1",
    [created.device.id]
  );
  const pruned = await pruneStalePushDevices();
  assert.ok(pruned.revokedCount >= 1);
  const row = await getPushDeviceForUser({
    deviceId: created.device.id,
    userId: 910003,
    userRole: "student"
  });
  assert.equal(row.is_active, false);
  assert.ok(row.revoked_at);
});

test("a revoked installation cannot receive a queued notification for a previous account", async () => {
  const registration = testDeviceRegistration(prefix, "switch-queue");
  const oldDevice = await registerPushDevice({
    userId: 910004,
    userRole: "student",
    installationId: registration.installationId,
    token: registration.token,
    platform: "web",
    notificationPermission: "granted"
  });
  const assignment = assignmentFor(`${prefix}-assignment-switch`, 910004, 2);
  const created = await notifyAssignmentCreated({ assignment, requestedBy: ADMIN });
  const studentNotification = created.notifications.find((item) => Number(item.notification.target_user_id) === 910004);
  assert.ok(studentNotification);
  assert.equal(studentNotification.notification.status, "pending_approval");
  assert.equal(messaging.messages.length, 0);

  const replacementToken = testDeviceRegistration(prefix, "switch-queue-b");
  await registerPushDevice({
    userId: 910005,
    userRole: "student",
    installationId: registration.installationId,
    token: replacementToken.token,
    platform: "web",
    notificationPermission: "granted"
  });
  const approved = await approvePushNotificationById({ id: studentNotification.notification.id, actor: ADMIN });
  assert.equal(approved.notification.status, "no_devices");
  assert.equal(messaging.messages.length, 0);
  const oldDeviceRow = await getPushDeviceForUser({
    deviceId: oldDevice.device.id,
    userId: 910004,
    userRole: "student"
  });
  assert.equal(oldDeviceRow.is_active, false);
});

test("educator announcements and payment reminders are supported with explicit automation policy", async () => {
  await updatePushPolicy({ eventType: "educator_announcement", enabled: true, autoApprove: true, actor: ADMIN });
  await updatePushPolicy({ eventType: "payment_reminder", enabled: true, autoApprove: true, actor: ADMIN });
  const announcement = await notifyEducatorAnnouncement({
    actor: TEACHER,
    message: "Please review the new class notes before tomorrow's lesson.",
    title: "Class notes update",
    requestId: `${prefix}-announcement-1`
  });
  assert.equal(announcement.notifications.length, 1);
  assert.equal(announcement.notifications[0].notification.status, "sent");
  assert.equal(messaging.messages.length, 2);
  assert.equal(messaging.messages[0].data.title, "Class notes update");
  const announcementAgain = await notifyEducatorAnnouncement({
    actor: TEACHER,
    message: "Please review the new class notes before tomorrow's lesson.",
    title: "Class notes update",
    requestId: `${prefix}-announcement-1`
  });
  assert.equal(announcementAgain.notifications[0].created, false);
  assert.equal(messaging.messages.length, 2);

  const reminder = await notifyPaymentReminders({
    studentIds: [1],
    dueDate: `${prefix}-due`,
    requestedBy: ADMIN
  });
  assert.equal(reminder.notifications.length, 1);
  assert.equal(reminder.notifications[0].notification.status, "sent");
  assert.equal(messaging.messages.length, 4);
  const reminderAgain = await notifyPaymentReminders({
    studentIds: [1],
    dueDate: `${prefix}-due`,
    requestedBy: ADMIN
  });
  assert.equal(reminderAgain.notifications[0].created, false);
  assert.equal(messaging.messages.length, 4);
});
