import { getFirebaseMessaging } from "../firebaseAdmin.js";
import { listDeliveryDevicesForUser, revokePushDeviceById } from "../pushDb.js";
import {
  PushValidationError,
  assertSafePushContent,
  notificationPortalUrl,
  sanitizePushUrl
} from "../pushValidation.js";
import { isAiPushEvent } from "../../shared/pushCatalog.js";

const INVALID_TOKEN_CODES = new Set([
  "messaging/registration-token-not-registered",
  "messaging/invalid-registration-token",
  "messaging/invalid-recipient",
  "registration-token-not-registered",
  "invalid-registration-token"
]);

const RETRYABLE_CODES = new Set([
  "messaging/internal-error",
  "messaging/server-unavailable",
  "messaging/quota-exceeded",
  "messaging/third-party-auth-error",
  "messaging/unknown-error",
  "internal-error",
  "server-unavailable",
  "quota-exceeded",
  "third-party-auth-error",
  "unknown-error",
  "ETIMEDOUT",
  "ECONNRESET",
  "ECONNREFUSED"
]);

const defaults = {
  getMessaging: getFirebaseMessaging,
  listDevices: listDeliveryDevicesForUser,
  revokeDevice: revokePushDeviceById,
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now: () => Date.now(),
  logger: console
};

let dependencies = { ...defaults };

export function setFcmProviderDependenciesForTests(overrides = {}) {
  dependencies = { ...dependencies, ...overrides };
}

export function resetFcmProviderDependenciesForTests() {
  dependencies = { ...defaults };
}

function errorCodeOf(error) {
  return String(error?.code || error?.name || "FCM_SEND_FAILED");
}

function sanitizeErrorMessage(error, token = "") {
  let message = String(error?.message || "FCM delivery failed").replace(/\s+/g, " ").trim();
  if (token) {
    message = message.split(token).join("[redacted]");
  }
  return message.slice(0, 300);
}

export function classifyFcmError(error) {
  const code = errorCodeOf(error);
  const message = sanitizeErrorMessage(error);
  if (INVALID_TOKEN_CODES.has(code)) {
    return { code, message, invalidRegistration: true, retryable: false };
  }
  if (code === "messaging/invalid-argument" && /registration[\s-]?token|recipient|token is not a valid|not a valid fcm/i.test(message)) {
    return { code, message, invalidRegistration: true, retryable: false };
  }
  if (RETRYABLE_CODES.has(code) || /timeout|temporarily unavailable|try again/i.test(message)) {
    return { code, message, invalidRegistration: false, retryable: true };
  }
  return { code, message, invalidRegistration: false, retryable: false };
}

function requiresAiApproval(notification = {}) {
  const eventType = notification.event_type || notification.eventType || "";
  return Boolean(
    notification.is_ai_generated ||
    notification.isAiGenerated ||
    isAiPushEvent(eventType)
  );
}

function isApprovedPush(notification = {}) {
  return Boolean(
    notification.approved_at ||
    notification.approvedAt ||
    notification.adminApproved === true
  );
}

function buildFcmData({ notification, content, url }) {
  const eventType = String(notification.event_type || notification.eventType || "");
  const data = {};
  for (const [key, value] of Object.entries(content.data)) {
    data[key] = String(value);
  }
  data.title = content.title;
  data.body = content.body;
  data.url = sanitizePushUrl(url || content.data.url || "/");
  data.event_type = eventType;
  if (notification.id) {
    data.notification_id = String(notification.id);
  }
  data.tag = String(notification.tag || content.data.tag || notification.id || eventType || "crablearn");
  const bytes = Buffer.byteLength(JSON.stringify(data), "utf8");
  if (bytes > 3800) {
    throw new PushValidationError("PUSH_DATA_TOO_LARGE", "The FCM data payload exceeds the safe 4 KB limit.");
  }
  return data;
}

export function buildFcmMessage({ token, notification = {} } = {}) {
  if (!token) {
    throw new PushValidationError("MISSING_FCM_TOKEN", "An FCM registration token is required.");
  }
  if (requiresAiApproval(notification) && !isApprovedPush(notification)) {
    const error = new Error("AI-generated notifications require administrator approval before FCM delivery.");
    error.code = "AI_APPROVAL_REQUIRED";
    throw error;
  }
  const content = assertSafePushContent({
    title: notification.title,
    body: notification.body,
    data: notification.data || {}
  });
  const targetRole = notification.target_user_role || notification.targetUserRole || "";
  const url = sanitizePushUrl(content.data.url || notificationPortalUrl(targetRole));
  const data = buildFcmData({ notification, content, url });
  const ttlSeconds = Math.max(60, Number(process.env.FCM_WEBPUSH_TTL_SECONDS || 3600));
  return {
    token: String(token),
    data,
    webpush: {
      headers: {
        Urgency: "high",
        TTL: String(ttlSeconds)
      }
    },
    android: { priority: "high" },
    apns: {
      headers: { "apns-priority": "10" },
      payload: { aps: { "content-available": 1 } }
    }
  };
}

function retryOptions(options = {}) {
  const maxAttempts = Math.min(5, Math.max(1, Number(options.maxAttempts || process.env.FCM_MAX_ATTEMPTS || 3)));
  const retryBaseMs = Math.min(10000, Math.max(0, Number(
    Object.prototype.hasOwnProperty.call(options, "retryBaseMs")
      ? options.retryBaseMs
      : (process.env.FCM_RETRY_BASE_MS || 300)
  )));
  return { maxAttempts, retryBaseMs };
}

function retryDelay(retryBaseMs, attempt) {
  if (!retryBaseMs) {
    return 0;
  }
  return Math.round(retryBaseMs * (2 ** Math.max(0, attempt - 1)));
}

export async function sendPushNotification(input, options = {}) {
  let payload;
  let callOptions;
  if (typeof input === "string") {
    payload = { token: input, notification: options };
    callOptions = arguments[2] || {};
  } else {
    payload = input || {};
    callOptions = options || {};
  }
  const token = String(payload.token || "").trim();
  const notification = payload.notification || {};
  const deviceId = payload.deviceId || payload.device_id || callOptions.deviceId || null;
  const onAttempt = callOptions.onAttempt || payload.onAttempt || null;
  const { maxAttempts, retryBaseMs } = retryOptions(callOptions);

  if (requiresAiApproval(notification) && !isApprovedPush(notification)) {
    return {
      ok: false,
      attempts: 0,
      messageId: null,
      errorCode: "AI_APPROVAL_REQUIRED",
      errorMessage: "AI-generated notifications require administrator approval before FCM delivery.",
      retryable: false,
      invalidRegistration: false
    };
  }
  if (!token) {
    return {
      ok: false,
      attempts: 0,
      messageId: null,
      errorCode: "MISSING_FCM_TOKEN",
      errorMessage: "No FCM registration token was supplied.",
      retryable: false,
      invalidRegistration: false
    };
  }

  let message;
  try {
    message = buildFcmMessage({ token, notification });
  } catch (error) {
    return {
      ok: false,
      attempts: 0,
      messageId: null,
      errorCode: error.code || "PUSH_PAYLOAD_INVALID",
      errorMessage: sanitizeErrorMessage(error, token),
      retryable: false,
      invalidRegistration: false
    };
  }

  let messaging;
  try {
    messaging = await dependencies.getMessaging();
  } catch (error) {
    return {
      ok: false,
      attempts: 0,
      messageId: null,
      errorCode: error.code || "FCM_NOT_CONFIGURED",
      errorMessage: sanitizeErrorMessage(error, token),
      retryable: false,
      invalidRegistration: false
    };
  }

  let attempts = 0;
  let lastFailure = null;
  while (attempts < maxAttempts) {
    attempts += 1;
    const startedAt = Date.now();
    try {
      const messageId = await messaging.send(message);
      await notifyAttempt(onAttempt, {
        attempt: attempts,
        ok: true,
        messageId,
        durationMs: Date.now() - startedAt
      });
      return {
        ok: true,
        attempts,
        messageId: messageId || null,
        errorCode: null,
        errorMessage: null,
        retryable: false,
        invalidRegistration: false
      };
    } catch (error) {
      const failure = classifyFcmError(error);
      lastFailure = failure;
      await notifyAttempt(onAttempt, {
        attempt: attempts,
        ok: false,
        errorCode: failure.code,
        errorMessage: failure.message,
        invalidRegistration: failure.invalidRegistration,
        retryable: failure.retryable,
        willRetry: failure.retryable && attempts < maxAttempts,
        durationMs: Date.now() - startedAt
      });
      if (failure.invalidRegistration) {
        await handleInvalidRegistration(deviceId, error);
        return {
          ok: false,
          attempts,
          messageId: null,
          errorCode: failure.code,
          errorMessage: failure.message,
          retryable: false,
          invalidRegistration: true
        };
      }
      if (!failure.retryable || attempts >= maxAttempts) {
        return {
          ok: false,
          attempts,
          messageId: null,
          errorCode: failure.code,
          errorMessage: failure.message,
          retryable: failure.retryable,
          invalidRegistration: false
        };
      }
      const delay = retryDelay(retryBaseMs, attempts);
      if (delay > 0) {
        await dependencies.sleep(delay);
      }
    }
  }

  return {
    ok: false,
    attempts,
    messageId: null,
    errorCode: lastFailure?.code || "FCM_SEND_FAILED",
    errorMessage: lastFailure?.message || "FCM delivery failed.",
    retryable: Boolean(lastFailure?.retryable),
    invalidRegistration: false
  };
}

async function notifyAttempt(onAttempt, info) {
  if (typeof onAttempt !== "function") {
    return;
  }
  try {
    await onAttempt(info);
  } catch (_error) {
    // Delivery must not fail because an audit callback failed.
  }
}

export async function sendPushToDevices(devices = [], notification = {}, options = {}) {
  const results = [];
  for (const device of Array.isArray(devices) ? devices : []) {
    const normalized = typeof device === "string"
      ? { token: device, id: null }
      : {
          token: device?.token || "",
          id: device?.id || device?.deviceId || device?.device_id || null,
          tokenError: device?.tokenError || null
        };
    if (!normalized.token) {
      results.push({
        deviceId: normalized.id,
        ok: false,
        attempts: 0,
        errorCode: normalized.tokenError || "MISSING_FCM_TOKEN",
        errorMessage: normalized.tokenError ? "The registration token could not be decrypted." : "No FCM registration token was supplied.",
        retryable: false,
        invalidRegistration: false
      });
      continue;
    }
    const result = await sendPushNotification({
      token: normalized.token,
      notification,
      deviceId: normalized.id
    }, options);
    results.push({ deviceId: normalized.id, ...result });
  }
  return results;
}

export async function sendPushToUser({
  userId,
  userRole,
  notification = {},
  eventType = "",
  options = {}
} = {}) {
  if (requiresAiApproval(notification) && !isApprovedPush(notification)) {
    return {
      ok: false,
      noDevices: false,
      sent: 0,
      failed: 0,
      errorCode: "AI_APPROVAL_REQUIRED",
      errorMessage: "AI-generated notifications require administrator approval before FCM delivery.",
      results: []
    };
  }
  let devices;
  try {
    devices = await dependencies.listDevices({
      userId,
      userRole,
      eventType: eventType || notification.event_type || notification.eventType || ""
    });
  } catch (error) {
    return {
      ok: false,
      noDevices: false,
      sent: 0,
      failed: 0,
      errorCode: error.code || "PUSH_DEVICE_LOOKUP_FAILED",
      errorMessage: sanitizeErrorMessage(error),
      results: []
    };
  }
  if (!devices.length) {
    return { ok: true, noDevices: true, sent: 0, failed: 0, results: [] };
  }
  const results = await sendPushToDevices(devices, notification, options);
  const sent = results.filter((result) => result.ok).length;
  const failed = results.length - sent;
  return {
    ok: failed === 0,
    noDevices: false,
    sent,
    failed,
    results
  };
}

export async function handleInvalidRegistration(deviceId, error = null) {
  if (!deviceId) {
    return null;
  }
  try {
    const revoked = await dependencies.revokeDevice(deviceId);
    dependencies.logger?.warn?.(`[fcm] Invalid registration revoked for device ${deviceId}${error?.code ? ` (${error.code})` : ""}.`);
    return revoked;
  } catch (revokeError) {
    dependencies.logger?.error?.(`[fcm] Could not revoke invalid device ${deviceId}: ${sanitizeErrorMessage(revokeError)}`);
    return null;
  }
}
