import express from "express";
import { PUSH_EVENTS } from "../shared/pushCatalog.js";
import {
  authenticatePushActor,
  isPrivilegedPushActor,
  requirePushAdmin,
  requirePushAuth
} from "./pushAuth.js";
import { getAuthorizationBearer } from "./pushSession.js";
import {
  pruneStalePushDevices,
  registerPushDevice,
  revokePushDeviceForUser,
  toAdminPushNotification,
  updatePushDevicePreferencesForUser,
  listPushDevicesForUser
} from "./pushDb.js";
import {
  PushValidationError,
  validateDeviceRegistration,
  validatePreferencesRequest
} from "./pushValidation.js";
import { rateLimit } from "./rateLimit.js";
import {
  createAiDraft,
  getPendingPushApprovalCount,
  getPushNotificationForAdmin,
  getPushPolicyOverview,
  listPushApprovals,
  notifyEducatorAnnouncement,
  notifyPaymentReminders,
  processDuePushQueue,
  approvePushNotificationById,
  rejectPushNotificationById,
  updatePushPolicy
} from "./pushService.js";
import { listPushRecipientDirectory } from "./pushRecipients.js";

const router = express.Router();

const PUBLIC_EVENTS = PUSH_EVENTS.map((event) => ({
  id: event.id,
  label: event.label,
  description: event.description,
  source: event.source
}));

function rateLimitMiddleware(group, envName, fallbackLimit) {
  return (req, res, next) => {
    const actor = req.pushActor;
    if (!actor) {
      return next();
    }
    const limit = Math.max(1, Number(process.env[envName] || fallbackLimit));
    const result = rateLimit({
      key: `push:${group}:${actor.role}:${actor.id}`,
      limit,
      windowMs: 60_000
    });
    if (!result.allowed) {
      res.setHeader("Retry-After", String(Math.max(1, Math.ceil(result.retryAfterMs / 1000))));
      return res.status(429).json({
        ok: false,
        code: "PUSH_RATE_LIMITED",
        message: "Too many push notification requests. Please try again shortly."
      });
    }
    return next();
  };
}

function validateUuidParam(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(value || ""));
}

const deviceWriteLimit = rateLimitMiddleware("device-write", "PUSH_RATE_DEVICE_WRITES_PER_MINUTE", 30);
const deviceReadLimit = rateLimitMiddleware("device-read", "PUSH_RATE_DEVICE_READS_PER_MINUTE", 120);
const adminActionLimit = rateLimitMiddleware("admin-action", "PUSH_RATE_ADMIN_ACTIONS_PER_MINUTE", 60);
const aiDraftLimit = rateLimitMiddleware("ai-draft", "PUSH_RATE_AI_DRAFTS_PER_MINUTE", 10);
const announcementLimit = rateLimitMiddleware("announcement", "PUSH_RATE_ANNOUNCEMENTS_PER_MINUTE", 20);
const paymentReminderLimit = rateLimitMiddleware("payment-reminder", "PUSH_RATE_PAYMENT_REMINDERS_PER_MINUTE", 20);

router.post("/api/push/devices", requirePushAuth, deviceWriteLimit, async (req, res) => {
  const input = validateDeviceRegistration(req.body || {});
  const result = await registerPushDevice({
    userId: req.pushActor.id,
    userRole: req.pushActor.role,
    installationId: input.installationId,
    token: input.fcmToken,
    platform: input.platform,
    notificationPermission: input.notificationPermission,
    preferences: input.preferences
  });
  return res.status(result.created ? 201 : 200).json({
    ok: true,
    created: result.created,
    device: result.device
  });
});

router.get("/api/push/devices", requirePushAuth, deviceReadLimit, async (req, res) => {
  const devices = await listPushDevicesForUser({
    userId: req.pushActor.id,
    userRole: req.pushActor.role
  });
  return res.json({
    ok: true,
    devices,
    events: PUBLIC_EVENTS
  });
});

router.delete("/api/push/devices/:id", requirePushAuth, deviceWriteLimit, async (req, res) => {
  if (!validateUuidParam(req.params.id)) {
    return res.status(404).json({ ok: false, code: "PUSH_DEVICE_NOT_FOUND", message: "Device registration not found." });
  }
  const result = await revokePushDeviceForUser({
    deviceId: req.params.id,
    userId: req.pushActor.id,
    userRole: req.pushActor.role
  });
  if (!result) {
    return res.status(404).json({ ok: false, code: "PUSH_DEVICE_NOT_FOUND", message: "Device registration not found." });
  }
  return res.json({
    ok: true,
    device: result.device,
    already_revoked: Boolean(result.alreadyRevoked)
  });
});

router.patch("/api/push/devices/:id/preferences", requirePushAuth, deviceWriteLimit, async (req, res) => {
  if (!validateUuidParam(req.params.id)) {
    return res.status(404).json({ ok: false, code: "PUSH_DEVICE_NOT_FOUND", message: "Device registration not found." });
  }
  const { preferences } = validatePreferencesRequest(req.body || {});
  const device = await updatePushDevicePreferencesForUser({
    deviceId: req.params.id,
    userId: req.pushActor.id,
    userRole: req.pushActor.role,
    preferences
  });
  if (!device) {
    return res.status(404).json({ ok: false, code: "PUSH_DEVICE_NOT_FOUND", message: "Device registration not found." });
  }
  return res.json({ ok: true, device });
});

router.post("/api/push/admin/ai-drafts", requirePushAuth, requirePushAdmin, aiDraftLimit, async (req, res) => {
  const body = req.body || {};
  const result = await createAiDraft({
    actor: req.pushActor,
    targetUserId: body.target_user_id ?? body.targetUserId,
    targetUserRole: body.target_user_role ?? body.targetUserRole,
    prompt: body.prompt,
    context: body.context,
    requestId: body.request_id ?? body.requestId
  });
  return res.status(201).json({
    ok: true,
    notification: toAdminPushNotification(result.notification),
    ai_provider: result.aiProvider,
    requires_approval: true
  });
});

router.get("/api/push/admin/approvals", requirePushAuth, requirePushAdmin, adminActionLimit, async (req, res) => {
  const status = String(req.query.status || "pending_approval").trim() === "all"
    ? ""
    : String(req.query.status || "pending_approval").trim();
  const notifications = await listPushApprovals({ status, limit: req.query.limit });
  return res.json({
    ok: true,
    notifications,
    pending_count: await getPendingPushApprovalCount(),
    events: PUBLIC_EVENTS
  });
});

router.get("/api/push/admin/notifications", requirePushAuth, requirePushAdmin, adminActionLimit, async (req, res) => {
  const status = String(req.query.status || "").trim();
  const notifications = await listPushApprovals({ status, limit: req.query.limit });
  return res.json({
    ok: true,
    notifications,
    pending_count: await getPendingPushApprovalCount(),
    events: PUBLIC_EVENTS
  });
});

router.get("/api/push/admin/notifications/:id", requirePushAuth, requirePushAdmin, adminActionLimit, async (req, res) => {
  if (!validateUuidParam(req.params.id)) {
    return res.status(404).json({ ok: false, code: "PUSH_NOTIFICATION_NOT_FOUND", message: "Notification not found." });
  }
  const result = await getPushNotificationForAdmin(req.params.id);
  return res.json({
    ok: true,
    notification: toAdminPushNotification(result.notification),
    deliveries: result.deliveries
  });
});

router.post("/api/push/admin/notifications/:id/approve", requirePushAuth, requirePushAdmin, adminActionLimit, async (req, res) => {
  if (!validateUuidParam(req.params.id)) {
    return res.status(404).json({ ok: false, code: "PUSH_NOTIFICATION_NOT_FOUND", message: "Notification draft not found." });
  }
  const result = await approvePushNotificationById({ id: req.params.id, actor: req.pushActor });
  return res.json({
    ok: true,
    notification: toAdminPushNotification(result.notification),
    deliveries: result.deliveries,
    processed: result.processed
  });
});

router.post("/api/push/admin/notifications/:id/reject", requirePushAuth, requirePushAdmin, adminActionLimit, async (req, res) => {
  if (!validateUuidParam(req.params.id)) {
    return res.status(404).json({ ok: false, code: "PUSH_NOTIFICATION_NOT_FOUND", message: "Notification draft not found." });
  }
  const result = await rejectPushNotificationById({
    id: req.params.id,
    actor: req.pushActor,
    reason: req.body?.reason
  });
  return res.json({ ok: true, notification: toAdminPushNotification(result.notification) });
});

router.get("/api/push/admin/policies", requirePushAuth, requirePushAdmin, adminActionLimit, async (_req, res) => {
  return res.json({
    ok: true,
    policies: await getPushPolicyOverview(),
    events: PUBLIC_EVENTS
  });
});

router.put("/api/push/admin/policies/:eventType", requirePushAuth, requirePushAdmin, adminActionLimit, async (req, res) => {
  const body = req.body || {};
  const policy = await updatePushPolicy({
    eventType: req.params.eventType,
    enabled: body.enabled === true,
    autoApprove: body.autoApprove === true || body.auto_approve === true,
    actor: req.pushActor
  });
  return res.json({ ok: true, policy });
});

router.get("/api/push/admin/recipients", requirePushAuth, requirePushAdmin, adminActionLimit, async (req, res) => {
  const role = String(req.query.role || "").trim();
  return res.json({
    ok: true,
    recipients: await listPushRecipientDirectory({ role })
  });
});

router.post("/api/push/admin/events/payment-reminder", requirePushAuth, requirePushAdmin, paymentReminderLimit, async (req, res) => {
  const body = req.body || {};
  const result = await notifyPaymentReminders({
    studentIds: body.student_ids ?? body.studentIds ?? [],
    dueDate: body.due_date ?? body.dueDate ?? null,
    requestedBy: req.pushActor
  });
  return res.status(201).json({
    ok: true,
    notifications: result.notifications.map((item) => toAdminPushNotification(item.notification)),
    requires_approval: result.notifications.some((item) => item.requiresApproval)
  });
});

router.post("/api/push/events/announcement", requirePushAuth, announcementLimit, async (req, res) => {
  const body = req.body || {};
  const result = await notifyEducatorAnnouncement({
    actor: req.pushActor,
    studentIds: body.student_ids ?? body.studentIds ?? [],
    title: body.title,
    message: body.message,
    requestId: body.request_id ?? body.requestId
  });
  return res.status(201).json({
    ok: true,
    announcement_id: result.announcementId,
    notifications: result.notifications.map((item) => toAdminPushNotification(item.notification)),
    requires_approval: result.notifications.some((item) => item.requiresApproval)
  });
});

async function cronHandler(req, res) {
  const cronSecret = String(process.env.CRON_SECRET || "").trim();
  if (cronSecret) {
    if (getAuthorizationBearer(req) !== cronSecret) {
      return res.status(401).json({ ok: false, message: "Unauthorized cron request." });
    }
  } else {
    const actor = await authenticatePushActor(req);
    if (!actor || !isPrivilegedPushActor(actor)) {
      return res.status(401).json({ ok: false, message: "Unauthorized cron request." });
    }
  }
  let prune = { revokedCount: 0 };
  try {
    prune = await pruneStalePushDevices();
  } catch (error) {
    console.error("[cron] push device pruning skipped:", error.message);
  }
  const result = await processDuePushQueue({
    limit: Number(process.env.PUSH_QUEUE_BATCH_SIZE || 25)
  });
  return res.json({
    ok: true,
    prunedDevices: prune.revokedCount || 0,
    claimed: result.claimed,
    processed: result.processed,
    results: result.results
  });
}

router.get("/api/cron/push-queue", cronHandler);
router.post("/api/cron/push-queue", cronHandler);

router.use((error, _req, res, _next) => {
  if (res.headersSent) {
    return;
  }
  const status = Number(error?.status) || (error?.code === "PUSH_DB_NOT_CONFIGURED" || error?.code === "AUTH_DB_NOT_CONFIGURED" ? 503 : 500);
  if (status >= 500) {
    console.error("[push] Request failed:", error?.message || error);
  }
  let code = error?.code || "PUSH_REQUEST_FAILED";
  if (error?.code === "23505") {
    code = "PUSH_DEVICE_CONFLICT";
    return res.status(409).json({
      ok: false,
      code,
      message: "This device registration conflicts with an existing active registration. Please retry."
    });
  }
  if (error instanceof PushValidationError) {
    return res.status(status).json({ ok: false, code, message: error.message });
  }
  return res.status(status).json({
    ok: false,
    code,
    message: status >= 500
      ? "Push notifications are temporarily unavailable. Please try again."
      : (error?.message || "Push notification request failed.")
  });
});

export default router;
