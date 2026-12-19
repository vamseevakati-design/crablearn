import crypto from "node:crypto";
import { getAssignmentsForUser } from "./db.js";
import { generateAiReplyDraft } from "./aiDraftProvider.js";
import { triggerNovuPushEvent } from "./notifications.js";
import {
  approvePushNotification,
  cancelScheduledClassReminders,
  claimDuePushNotifications,
  claimPushDelivery,
  createPushNotification,
  getPushNotificationById,
  getPushPolicy,
  listDeliveryDevicesForUser,
  listPendingPushNotifications,
  listPushDeliveriesForNotification,
  listPushNotificationsForAdmin,
  listPushPolicies,
  rejectPushNotification,
  recordPushDeliveryResult,
  updatePushNotification,
  upsertPushPolicy
} from "./pushDb.js";
import {
  loadPushRecipientDirectory,
  resolvePushRecipient,
  resolvePushRecipients
} from "./pushRecipients.js";
import {
  PushValidationError,
  assertSafePushContent,
  normalizePushRole,
  notificationPortalUrl,
  requirePushRole,
  sanitizePushUrl
} from "./pushValidation.js";
import { sendPushNotification } from "./providers/fcmProvider.js";
import { PUSH_EVENTS, getPushEvent, isAiPushEvent } from "../shared/pushCatalog.js";

export const AI_REPLY_EVENT = "admin_approved_ai_reply";
const PRIVILEGED_ROLES = new Set(["admin", "supervisor"]);
const TEACHER_ANNOUNCEMENT_ROLES = new Set(["teacher", "admin", "supervisor"]);

function pushError(code, message, status = 400) {
  const error = new Error(message || code);
  error.code = code;
  error.status = status;
  return error;
}

function actorShape(actor = {}) {
  const id = Number(actor.user_id ?? actor.id ?? 0);
  return {
    user_id: Number.isFinite(id) && id > 0 ? id : null,
    role: normalizePushRole(actor.role),
    name: String(actor.full_name || actor.name || "").trim() || null
  };
}

function isPrivileged(actor) {
  return PRIVILEGED_ROLES.has(String(actor?.role || "").toLowerCase());
}

function isTeacherOrAdmin(actor) {
  return TEACHER_ANNOUNCEMENT_ROLES.has(String(actor?.role || "").toLowerCase());
}

function formatClassTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "the scheduled time";
  }
  try {
    return date.toLocaleString("en-IN", {
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "numeric",
      minute: "2-digit",
      timeZone: "Asia/Calcutta"
    });
  } catch (_error) {
    return date.toLocaleString("en-IN");
  }
}

function positiveMinutes(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? Math.min(1440, Math.floor(number)) : fallback;
}

function normalizeRecipient(recipient) {
  const id = Number(recipient?.id ?? recipient?.user_id ?? recipient?.userId);
  const role = normalizePushRole(recipient?.role ?? recipient?.user_role);
  if (!Number.isFinite(id) || id <= 0 || !role) {
    throw pushError("INVALID_RECIPIENT", "A valid notification recipient is required.", 400);
  }
  return {
    id,
    role,
    full_name: String(recipient.full_name || recipient.name || "").trim(),
    email: recipient.email || null,
    phone: recipient.phone || null
  };
}

function dedupeKey(parts) {
  return parts.map((part) => String(part ?? "").replace(/:/g, "_")).join(":");
}

async function evaluateEventPolicy(eventType) {
  const definition = getPushEvent(eventType);
  if (!definition) {
    throw pushError("UNKNOWN_PUSH_EVENT", `Unknown notification event: ${eventType}`, 400);
  }
  const ai = definition.source === "ai" || isAiPushEvent(eventType);
  const policy = ai ? null : await getPushPolicy(eventType);
  const autoApproved = Boolean(!ai && policy?.enabled && policy?.auto_approve);
  return {
    definition,
    isAi: ai,
    policy,
    autoApproved,
    requiresApproval: !autoApproved
  };
}

function eventContent(eventType, context = {}, recipient) {
  const role = normalizePushRole(recipient?.role) || "student";
  const baseData = {
    event_type: eventType,
    url: sanitizePushUrl(context.url || notificationPortalUrl(role))
  };
  switch (eventType) {
    case "class_reminder":
      return {
        title: "Class starting soon",
        body: `Your class starts at ${formatClassTime(context.startsAt)}.`,
        data: { ...baseData, entity_type: "meeting", entity_id: String(context.entityId || "") }
      };
    case "class_cancelled":
      return {
        title: "Class cancelled",
        body: "Your scheduled class was cancelled. Open your portal for updates.",
        data: { ...baseData, entity_type: "meeting", entity_id: String(context.entityId || "") }
      };
    case "class_rescheduled":
      return {
        title: "Class rescheduled",
        body: `Your class has been moved to ${formatClassTime(context.startsAt)}.`,
        data: { ...baseData, entity_type: "meeting", entity_id: String(context.entityId || "") }
      };
    case "assignment":
      return {
        title: "New learning pair",
        body: "A new student–educator pairing was added to your CrabLearn account.",
        data: { ...baseData, entity_type: "assignment", entity_id: String(context.entityId || "") }
      };
    case "payment_reminder":
      return {
        title: "Payment reminder",
        body: "Your CrabLearn fee payment is due. Open your portal for details.",
        data: { ...baseData }
      };
    case "educator_announcement": {
      const defaultTitle = role === "teacher" ? "Announcement from your educator" : "CrabLearn announcement";
      return {
        title: String(context.title || defaultTitle).trim(),
        body: String(context.message || "").trim(),
        data: { ...baseData, entity_type: "announcement", entity_id: String(context.entityId || "") }
      };
    }
    case AI_REPLY_EVENT:
      return {
        title: String(context.title || "Message from CrabLearn").trim(),
        body: String(context.message || "").trim(),
        data: { ...baseData, entity_type: "ai_reply", entity_id: String(context.entityId || "") }
      };
    default:
      throw pushError("UNKNOWN_PUSH_EVENT", `Unknown notification event: ${eventType}`, 400);
  }
}

async function createEventNotification({
  eventType,
  recipient,
  content,
  dedupeKey: key,
  targetEntityType = null,
  targetEntityId = null,
  scheduledFor = null,
  requestedBy = null
}) {
  const policy = await evaluateEventPolicy(eventType);
  const normalizedRecipient = normalizeRecipient(recipient);
  if (!key) {
    throw pushError("MISSING_DEDUPE_KEY", "A dedupe key is required for notification events.", 400);
  }
  const finalData = {
    ...(content?.data || {}),
    event_type: eventType,
    url: sanitizePushUrl(content?.data?.url || notificationPortalUrl(normalizedRecipient.role))
  };
  const safe = assertSafePushContent({
    title: content?.title,
    body: content?.body,
    data: finalData
  });
  const ai = policy.isAi;
  const autoApproved = ai ? false : policy.autoApproved;
  let status = "pending_approval";
  if (autoApproved) {
    status = scheduledFor ? "scheduled" : "queued";
  }
  const { notification, created } = await createPushNotification({
    eventType,
    source: ai ? "ai" : "system",
    isAiGenerated: ai,
    title: safe.title,
    body: safe.body,
    data: safe.data,
    targetUserId: normalizedRecipient.id,
    targetUserRole: normalizedRecipient.role,
    targetEntityType,
    targetEntityId,
    dedupeKey: String(key).slice(0, 900),
    requiresApproval: !autoApproved,
    policyAutoApproved: autoApproved,
    status,
    scheduledFor,
    requestedBy: actorShape(requestedBy || {})
  });
  let processed = null;
  if (created && autoApproved && !ai) {
    const due = !scheduledFor || new Date(scheduledFor).getTime() <= Date.now();
    if (due) {
      processed = await processPushQueue({ notificationIds: [notification.id], limit: 1 });
    }
  }
  const latest = notification?.id ? await getPushNotificationById(notification.id) : notification;
  return {
    notification: latest || notification,
    created,
    autoApproved,
    requiresApproval: !autoApproved,
    processed
  };
}

async function createEventNotifications({
  eventType,
  recipients = [],
  buildContent,
  buildDedupeKey,
  targetEntityType = null,
  targetEntityId = null,
  scheduledFor = null,
  requestedBy = null
}) {
  const results = [];
  for (const recipient of recipients) {
    const normalized = normalizeRecipient(recipient);
    const content = buildContent(normalized);
    const key = buildDedupeKey(normalized);
    // Sequential writes keep the small database pool from queueing many
    // duplicate notification transactions at once.
    results.push(await createEventNotification({
      eventType,
      recipient: normalized,
      content,
      dedupeKey: key,
      targetEntityType,
      targetEntityId,
      scheduledFor,
      requestedBy
    }));
  }
  return results;
}

export async function scheduleClassRemindersForMeeting({
  meeting,
  recipients = [],
  requestedBy = null,
  leadMinutes = null
}) {
  if (!meeting?.id || !meeting?.starts_at) {
    return { reminders: [], createdCount: 0 };
  }
  const start = new Date(meeting.starts_at);
  if (Number.isNaN(start.getTime()) || start.getTime() <= Date.now()) {
    return { reminders: [], createdCount: 0, skipped: "meeting_already_started" };
  }
  const lead = positiveMinutes(leadMinutes, positiveMinutes(process.env.PUSH_CLASS_REMINDER_MINUTES, 15));
  const reminderAt = new Date(start.getTime() - lead * 60 * 1000).toISOString();
  const list = (recipients.length ? recipients : [...(meeting.students || []), ...(meeting.teachers || [])])
    .filter((recipient) => ["student", "teacher"].includes(normalizePushRole(recipient?.role)));
  const reminders = [];
  for (const recipient of list) {
    const normalized = normalizeRecipient(recipient);
    reminders.push(await createEventNotification({
      eventType: "class_reminder",
      recipient: normalized,
      content: eventContent("class_reminder", { startsAt: start, entityId: meeting.id }, normalized),
      dedupeKey: dedupeKey(["class_reminder", meeting.id, start.toISOString(), lead, normalized.role, normalized.id]),
      targetEntityType: "meeting",
      targetEntityId: meeting.id,
      scheduledFor: reminderAt,
      requestedBy
    }));
  }
  return { reminders, createdCount: reminders.filter((item) => item.created).length };
}

export async function notifyClassCancelled({ meeting, recipients = [], requestedBy = null } = {}) {
  if (!meeting?.id) {
    return { cancelledReminders: 0, notifications: [] };
  }
  const cancelResult = await cancelScheduledClassReminders({ entityType: "meeting", entityId: meeting.id });
  const list = (recipients.length ? recipients : [...(meeting.students || []), ...(meeting.teachers || [])])
    .filter((recipient) => ["student", "teacher"].includes(normalizePushRole(recipient?.role)));
  const notifications = [];
  for (const recipient of list) {
    const normalized = normalizeRecipient(recipient);
    notifications.push(await createEventNotification({
      eventType: "class_cancelled",
      recipient: normalized,
      content: eventContent("class_cancelled", { entityId: meeting.id }, normalized),
      dedupeKey: dedupeKey(["class_cancelled", meeting.id, meeting.starts_at, normalized.role, normalized.id]),
      targetEntityType: "meeting",
      targetEntityId: meeting.id,
      requestedBy
    }));
  }
  return {
    cancelledReminders: cancelResult.cancelledCount,
    notifications
  };
}

export async function notifyClassRescheduled({
  meeting,
  previousStartsAt = null,
  recipients = [],
  requestedBy = null
} = {}) {
  if (!meeting?.id) {
    return { cancelledReminders: 0, notifications: [], reminders: [] };
  }
  const cancelResult = await cancelScheduledClassReminders({ entityType: "meeting", entityId: meeting.id });
  const list = (recipients.length ? recipients : [...(meeting.students || []), ...(meeting.teachers || [])])
    .filter((recipient) => ["student", "teacher"].includes(normalizePushRole(recipient?.role)));
  const notifications = [];
  for (const recipient of list) {
    const normalized = normalizeRecipient(recipient);
    notifications.push(await createEventNotification({
      eventType: "class_rescheduled",
      recipient: normalized,
      content: eventContent("class_rescheduled", { startsAt: meeting.starts_at, entityId: meeting.id }, normalized),
      dedupeKey: dedupeKey(["class_rescheduled", meeting.id, previousStartsAt || "", meeting.starts_at, normalized.role, normalized.id]),
      targetEntityType: "meeting",
      targetEntityId: meeting.id,
      requestedBy
    }));
  }
  const reminderResult = await scheduleClassRemindersForMeeting({
    meeting,
    recipients: list,
    requestedBy
  });
  return {
    cancelledReminders: cancelResult.cancelledCount,
    notifications,
    reminders: reminderResult.reminders
  };
}

export async function notifyAssignmentCreated({ assignment, requestedBy = null } = {}) {
  const recipients = [assignment?.student, assignment?.teacher]
    .filter(Boolean)
    .map((person) => ({
      id: person.id,
      role: normalizePushRole(person.role),
      full_name: person.full_name,
      email: person.email,
      phone: person.phone
    }))
    .filter((person) => ["student", "teacher"].includes(person.role));
  if (!recipients.length) {
    return { notifications: [] };
  }
  const notifications = [];
  for (const recipient of recipients) {
    const normalized = normalizeRecipient(recipient);
    notifications.push(await createEventNotification({
      eventType: "assignment",
      recipient: normalized,
      content: eventContent("assignment", { entityId: assignment.id }, normalized),
      dedupeKey: dedupeKey(["assignment", assignment.id, normalized.role, normalized.id]),
      targetEntityType: "assignment",
      targetEntityId: assignment.id,
      requestedBy
    }));
  }
  return { notifications };
}

export async function notifyPaymentReminders({ studentIds = [], requestedBy = null, dueDate = null } = {}) {
  const ids = Array.isArray(studentIds) ? studentIds.map(Number).filter((id) => Number.isFinite(id) && id > 0) : [];
  if (!ids.length) {
    throw pushError("STUDENT_IDS_REQUIRED", "Choose at least one student for a payment reminder.", 400);
  }
  const directory = await loadPushRecipientDirectory();
  const recipients = [];
  for (const id of [...new Set(ids)]) {
    const account = directory.find((item) => item.role === "student" && item.id === id);
    if (account && account.status === "approved") {
      recipients.push(account);
    }
  }
  if (!recipients.length) {
    throw pushError("NO_VALID_STUDENTS", "No approved students were found for this reminder.", 400);
  }
  const dueKey = String(dueDate || new Date().toISOString().slice(0, 10)).slice(0, 40);
  const notifications = [];
  for (const recipient of recipients) {
    const normalized = normalizeRecipient(recipient);
    notifications.push(await createEventNotification({
      eventType: "payment_reminder",
      recipient: normalized,
      content: eventContent("payment_reminder", {}, normalized),
      dedupeKey: dedupeKey(["payment_reminder", dueKey, normalized.role, normalized.id]),
      targetEntityType: "payment_reminder",
      targetEntityId: dueKey,
      requestedBy
    }));
  }
  return { notifications };
}

export async function notifyEducatorAnnouncement({
  actor,
  studentIds = [],
  title = "",
  message = "",
  requestId = ""
} = {}) {
  if (!isTeacherOrAdmin(actor)) {
    throw pushError("ANNOUNCEMENT_FORBIDDEN", "Only educators, administrators, and supervisors can send announcements.", 403);
  }
  const safeMessage = String(message || "").trim();
  if (!safeMessage) {
    throw pushError("ANNOUNCEMENT_MESSAGE_REQUIRED", "Announcement message is required.", 400);
  }
  const requestedIds = Array.isArray(studentIds) ? studentIds.map(Number).filter((id) => Number.isFinite(id) && id > 0) : [];
  const directory = await loadPushRecipientDirectory();
  let mappedIds = null;
  if (String(actor.role || "").toLowerCase() === "teacher") {
    const assignments = getAssignmentsForUser(actor);
    mappedIds = new Set(assignments.map((item) => Number(item.student_id)));
    if (requestedIds.some((id) => !mappedIds.has(id))) {
      throw pushError("ANNOUNCEMENT_FORBIDDEN", "You can only announce to students mapped to you.", 403);
    }
  }
  const targetIds = requestedIds.length
    ? requestedIds
    : (mappedIds ? [...mappedIds] : []);
  if (!targetIds.length) {
    throw pushError("STUDENT_IDS_REQUIRED", "Choose at least one student for this announcement.", 400);
  }
  const recipients = directory.filter((account) => (
    account.role === "student" &&
    account.status === "approved" &&
    targetIds.includes(account.id) &&
    (!mappedIds || mappedIds.has(account.id))
  ));
  if (!recipients.length) {
    throw pushError("NO_VALID_STUDENTS", "No approved students were found for this announcement.", 400);
  }
  const announcementId = String(requestId || crypto.randomUUID()).slice(0, 80);
  const notifications = [];
  for (const recipient of recipients) {
    const normalized = normalizeRecipient(recipient);
    notifications.push(await createEventNotification({
      eventType: "educator_announcement",
      recipient: normalized,
      content: eventContent("educator_announcement", {
        title: title || undefined,
        message: safeMessage,
        entityId: announcementId
      }, normalized),
      dedupeKey: dedupeKey(["educator_announcement", announcementId, normalized.role, normalized.id]),
      targetEntityType: "announcement",
      targetEntityId: announcementId,
      requestedBy: actor
    }));
  }
  return { announcementId, notifications };
}

export async function createAiDraft({
  actor,
  targetUserId,
  targetUserRole,
  prompt = "",
  context = "",
  requestId = "",
  generator = null
} = {}) {
  if (!isPrivileged(actor)) {
    throw pushError("AI_DRAFT_FORBIDDEN", "Only administrators and supervisors can create AI notification drafts.", 403);
  }
  const targetId = Number(targetUserId);
  const targetRole = normalizePushRole(targetUserRole);
  if (!Number.isFinite(targetId) || targetId <= 0 || !targetRole) {
    throw pushError("INVALID_AI_RECIPIENT", "A valid target user and role are required for an AI draft.", 400);
  }
  const recipient = await resolvePushRecipient({ userId: targetId, userRole: targetRole });
  if (!recipient) {
    throw pushError("AI_RECIPIENT_NOT_FOUND", "The target account could not be found.", 404);
  }
  const safePrompt = String(prompt || "").trim().slice(0, 1500);
  const safeContext = String(context || "").trim().slice(0, 2500);
  const generate = typeof generator === "function" ? generator : generateAiReplyDraft;
  const draft = await generate({
    prompt: safePrompt,
    context: safeContext,
    recipient
  });
  if (!draft || !draft.title || !draft.body) {
    throw pushError("AI_DRAFT_EMPTY", "The AI draft provider returned an empty draft.", 502);
  }
  const draftId = String(requestId || crypto.randomUUID()).slice(0, 80);
  const normalized = normalizeRecipient(recipient);
  const content = eventContent(AI_REPLY_EVENT, {
    title: draft.title,
    message: draft.body,
    entityId: draftId
  }, normalized);
  const result = await createEventNotification({
    eventType: AI_REPLY_EVENT,
    recipient: normalized,
    content,
    dedupeKey: dedupeKey(["ai_reply", draftId, normalized.role, normalized.id]),
    targetEntityType: "ai_reply",
    targetEntityId: draftId,
    requestedBy: actor
  });
  return {
    ...result,
    aiProvider: draft.provider || "unknown"
  };
}

export async function approvePushNotificationById({ id, actor } = {}) {
  if (!isPrivileged(actor)) {
    throw pushError("PUSH_ADMIN_REQUIRED", "Administrator or supervisor access is required.", 403);
  }
  const existing = await getPushNotificationById(id);
  if (!existing) {
    throw pushError("PUSH_NOTIFICATION_NOT_FOUND", "Notification draft not found.", 404);
  }
  if (existing.status !== "pending_approval") {
    throw pushError("PUSH_NOTIFICATION_NOT_PENDING", "Only notifications awaiting approval can be approved.", 409);
  }
  assertSafePushContent({ title: existing.title, body: existing.body, data: existing.data || {} });
  const approval = await approvePushNotification({ id, actor: actorShape(actor) });
  if (!approval.updated) {
    throw pushError("PUSH_NOTIFICATION_STATE_CHANGED", "This notification changed before it could be approved.", 409);
  }
  let processed = null;
  if (approval.notification.status === "queued") {
    processed = await processPushQueue({ notificationIds: [id], limit: 1 });
  }
  const latest = await getPushNotificationById(id);
  return {
    notification: latest,
    processed,
    deliveries: await listPushDeliveriesForNotification(id)
  };
}

export async function rejectPushNotificationById({ id, actor, reason = "" } = {}) {
  if (!isPrivileged(actor)) {
    throw pushError("PUSH_ADMIN_REQUIRED", "Administrator or supervisor access is required.", 403);
  }
  const result = await rejectPushNotification({ id, actor: actorShape(actor), reason });
  if (!result.updated) {
    if (!result.notification) {
      throw pushError("PUSH_NOTIFICATION_NOT_FOUND", "Notification draft not found.", 404);
    }
    throw pushError("PUSH_NOTIFICATION_NOT_PENDING", "Only notifications awaiting approval can be rejected.", 409);
  }
  return { notification: result.notification };
}

async function resolveNovuRecipient(notification) {
  try {
    return await resolvePushRecipient({
      userId: notification.target_user_id,
      userRole: notification.target_user_role
    });
  } catch (_error) {
    return null;
  }
}

async function triggerNovuForNotification(notification) {
  const eventType = notification.event_type;
  const definition = getPushEvent(eventType);
  if (!definition) {
    return { status: "unsupported_event", workflowId: null };
  }
  const recipient = await resolveNovuRecipient(notification);
  return triggerNovuPushEvent({
    eventType,
    recipient,
    notification,
    transactionId: notification.dedupe_key
  });
}

export async function processPushQueue({ limit = null, notificationIds = null } = {}) {
  const batchSize = Math.min(100, Math.max(1, Number(limit || process.env.PUSH_QUEUE_BATCH_SIZE || 25)));
  const claimed = await claimDuePushNotifications({ limit: batchSize, notificationIds });
  const summaries = [];
  for (const notification of claimed) {
    const summary = {
      notificationId: notification.id,
      eventType: notification.event_type,
      status: "failed",
      sent: 0,
      failed: 0,
      noDevices: false,
      novu: null,
      devices: []
    };
    try {
      if (notification.is_ai_generated && !notification.approved_at) {
        throw pushError("AI_APPROVAL_REQUIRED", "AI-generated notifications require administrator approval.", 403);
      }
      if (!notification.novu_triggered_at) {
        try {
          const novuResult = await triggerNovuForNotification(notification);
          summary.novu = novuResult.status;
          await updatePushNotification(notification.id, {
            novuStatus: novuResult.status || "unknown",
            novuTriggeredAt: new Date(),
            novuError: novuResult.error || null
          });
        } catch (novuError) {
          summary.novu = "failed";
          await updatePushNotification(notification.id, {
            novuStatus: "failed",
            novuTriggeredAt: new Date(),
            novuError: String(novuError?.message || "Novu trigger failed").slice(0, 300)
          });
        }
      } else {
        summary.novu = notification.novu_status || "already_attempted";
      }

      const devices = await listDeliveryDevicesForUser({
        userId: notification.target_user_id,
        userRole: notification.target_user_role,
        eventType: notification.event_type
      });
      if (!devices.length) {
        const latest = await updatePushNotification(notification.id, {
          status: "no_devices",
          sentAt: null,
          attemptCount: 0,
          lastError: null
        });
        summary.status = "no_devices";
        summary.noDevices = true;
        summary.notification = latest;
        summaries.push(summary);
        continue;
      }

      let totalAttempts = 0;
      let firstError = null;
      let sentCount = 0;
      let failedCount = 0;
      for (const device of devices) {
        const delivery = await claimPushDelivery({ notificationId: notification.id, deviceId: device.id });
        if (!delivery) {
          continue;
        }
        if (device.tokenError || !device.token) {
          const errorCode = device.tokenError || "MISSING_FCM_TOKEN";
          await recordPushDeliveryResult({
            deliveryId: delivery.id,
            status: "failed",
            attemptCount: 0,
            errorCode,
            errorMessage: "The device registration token could not be decrypted."
          });
          failedCount += 1;
          firstError = firstError || errorCode;
          summary.devices.push({ deviceId: device.id, ok: false, errorCode });
          continue;
        }
        const result = await sendPushNotification({
          token: device.token,
          notification,
          deviceId: device.id
        });
        totalAttempts += Number(result.attempts) || 0;
        if (result.ok) {
          sentCount += 1;
          await recordPushDeliveryResult({
            deliveryId: delivery.id,
            status: "sent",
            attemptCount: result.attempts,
            sentAt: new Date(),
            providerMessageId: result.messageId || null,
            errorCode: null,
            errorMessage: null
          });
        } else {
          failedCount += 1;
          const deliveryStatus = result.invalidRegistration ? "invalid_token" : "failed";
          await recordPushDeliveryResult({
            deliveryId: delivery.id,
            status: deliveryStatus,
            attemptCount: result.attempts,
            errorCode: result.errorCode || "FCM_SEND_FAILED",
            errorMessage: result.errorMessage || "FCM delivery failed."
          });
          firstError = firstError || result.errorCode || "FCM_SEND_FAILED";
        }
        summary.devices.push({
          deviceId: device.id,
          ok: Boolean(result.ok),
          errorCode: result.errorCode || null,
          attempts: result.attempts || 0
        });
      }

      const totalDevices = sentCount + failedCount;
      let finalStatus;
      if (totalDevices === 0) {
        finalStatus = "failed";
      } else if (sentCount === 0) {
        finalStatus = "failed";
      } else if (failedCount > 0) {
        finalStatus = "partially_sent";
      } else {
        finalStatus = sentCount === devices.length ? "sent" : "partially_sent";
      }
      const latest = await updatePushNotification(notification.id, {
        status: finalStatus,
        sentAt: sentCount > 0 ? new Date() : null,
        attemptCount: totalAttempts,
        lastError: firstError ? String(firstError).slice(0, 300) : null
      });
      summary.status = finalStatus;
      summary.sent = sentCount;
      summary.failed = failedCount;
      summary.notification = latest;
      summaries.push(summary);
    } catch (error) {
      const safeError = String(error?.message || "Push queue processing failed").slice(0, 300);
      let latest = notification;
      try {
        latest = await updatePushNotification(notification.id, {
          status: "failed",
          lastError: safeError
        });
      } catch (_updateError) {
        // Preserve the original failure in the summary/log.
      }
      summary.status = "failed";
      summary.error = safeError;
      summary.notification = latest;
      summaries.push(summary);
    }
  }
  return { claimed: claimed.length, processed: summaries.length, results: summaries };
}

export async function listPushApprovals({ status = "pending_approval", limit = 100 } = {}) {
  const rows = await listPushNotificationsForAdmin({ status, limit });
  const directory = await loadPushRecipientDirectory();
  return rows.map((row) => {
    const recipient = directory.find((account) => account.id === Number(row.target_user_id) && account.role === row.target_user_role);
    const definition = getPushEvent(row.event_type);
    return {
      id: row.id,
      event_type: row.event_type,
      event_label: definition?.label || row.event_type,
      source: row.source,
      is_ai_generated: Boolean(row.is_ai_generated),
      title: row.title,
      body: row.body,
      status: row.status,
      target_user_id: Number(row.target_user_id),
      target_user_role: row.target_user_role,
      recipient: recipient ? {
        id: recipient.id,
        role: recipient.role,
        full_name: recipient.full_name
      } : null,
      target_entity_type: row.target_entity_type,
      target_entity_id: row.target_entity_id,
      requested_by_name: row.requested_by_name,
      approved_by_name: row.approved_by_name,
      rejected_by_name: row.rejected_by_name,
      rejection_reason: row.rejection_reason,
      scheduled_for: row.scheduled_for,
      sent_at: row.sent_at,
      attempt_count: row.attempt_count,
      last_error: row.last_error,
      novu_status: row.novu_status,
      created_at: row.created_at,
      updated_at: row.updated_at,
      delivery_count: Number(row.delivery_count || 0),
      sent_count: Number(row.sent_count || 0),
      failed_count: Number(row.failed_count || 0)
    };
  });
}

export async function listPendingPushApprovals(options = {}) {
  return listPushApprovals({ ...options, status: "pending_approval" });
}

export async function getPushPolicyOverview() {
  const stored = await listPushPolicies();
  const byEvent = new Map(stored.map((row) => [row.event_type, row]));
  return PUSH_EVENTS.map((definition) => {
    const policy = byEvent.get(definition.id);
    return {
      event_type: definition.id,
      label: definition.label,
      description: definition.description,
      source: definition.source,
      auto_approve_allowed: Boolean(definition.autoApproveAllowed),
      enabled: Boolean(policy?.enabled),
      auto_approve: Boolean(policy?.auto_approve),
      updated_by_name: policy?.updated_by_name || null,
      updated_at: policy?.updated_at || null
    };
  });
}

export async function updatePushPolicy({ eventType, enabled = false, autoApprove = false, actor } = {}) {
  if (!isPrivileged(actor)) {
    throw pushError("PUSH_ADMIN_REQUIRED", "Administrator or supervisor access is required.", 403);
  }
  const definition = getPushEvent(eventType);
  if (!definition) {
    throw pushError("UNKNOWN_PUSH_EVENT", `Unknown notification event: ${eventType}`, 400);
  }
  if (!definition.autoApproveAllowed && Boolean(autoApprove)) {
    throw pushError("AI_POLICY_AUTO_APPROVE_FORBIDDEN", "AI-generated notifications can never be auto-approved. An administrator must approve each draft.", 400);
  }
  const row = await upsertPushPolicy({
    eventType: definition.id,
    enabled: Boolean(enabled),
    autoApprove: Boolean(autoApprove),
    actor: actorShape(actor)
  });
  return {
    event_type: row.event_type,
    label: definition.label,
    enabled: Boolean(row.enabled),
    auto_approve: Boolean(row.auto_approve),
    source: definition.source,
    auto_approve_allowed: Boolean(definition.autoApproveAllowed),
    updated_by_name: row.updated_by_name,
    updated_at: row.updated_at
  };
}

export async function getPushNotificationForAdmin(id) {
  const notification = await getPushNotificationById(id);
  if (!notification) {
    throw pushError("PUSH_NOTIFICATION_NOT_FOUND", "Notification not found.", 404);
  }
  return {
    notification,
    deliveries: await listPushDeliveriesForNotification(id)
  };
}

export async function processDuePushQueue(options = {}) {
  return processPushQueue(options);
}

export async function getPendingPushApprovalCount() {
  const rows = await listPendingPushNotifications({ limit: 200 });
  return rows.length;
}
