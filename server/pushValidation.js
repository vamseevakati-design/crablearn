import { PUSH_EVENT_IDS, isPushEventId } from "../shared/pushCatalog.js";

export const PUSH_ROLES = Object.freeze(["student", "teacher", "admin", "supervisor", "engineer", "accounts"]);

const SENSITIVE_TEXT_PATTERNS = [
  { label: "one-time code", pattern: /\b(?:otp|one[-\s]?time(?:\s+(?:password|code|pin))?|verification\s+code|security\s+code|authentication\s+code|passcode|2fa\s+code|login\s+code)\b/i },
  { label: "password", pattern: /\b(?:password|passwd|pwd)\b/i },
  { label: "access secret", pattern: /\b(?:api\s*key|access\s*token|secret\s*key|private\s*key|bearer\s+token)\b/i },
  { label: "email address", pattern: /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i },
  { label: "phone number", pattern: /(?:\+\d[\d\s().-]{9,}\d|\b\d{10,}\b)/ },
  { label: "government ID", pattern: /\b(?:\d{4}\s?\d{4}\s?\d{4}|[A-Z]{5}\d{4}[A-Z])\b/i }
];

const ALLOWED_DATA_KEYS = new Set([
  "event_type",
  "eventType",
  "url",
  "tag",
  "entity_type",
  "entityType",
  "entity_id",
  "entityId"
]);

export class PushValidationError extends Error {
  constructor(code, message) {
    super(message || code);
    this.name = "PushValidationError";
    this.code = code;
    this.status = 400;
  }
}

export function normalizePushRole(value, fallback = "") {
  const normalized = String(value || "").trim().toLowerCase();
  if (PUSH_ROLES.includes(normalized)) {
    return normalized;
  }
  return fallback;
}

export function requirePushRole(value) {
  const role = normalizePushRole(value);
  if (!role) {
    throw new PushValidationError("INVALID_ROLE", "A valid account role is required.");
  }
  return role;
}

export function normalizePushPreferences(input, { allowEmpty = true } = {}) {
  if (input == null) {
    return {};
  }
  if (typeof input !== "object" || Array.isArray(input)) {
    throw new PushValidationError("INVALID_PREFERENCES", "Preferences must be an object.");
  }
  const output = {};
  for (const [key, value] of Object.entries(input)) {
    if (!isPushEventId(key)) {
      throw new PushValidationError("UNKNOWN_PUSH_EVENT", `Unknown notification event: ${key}`);
    }
    if (typeof value !== "boolean") {
      throw new PushValidationError("INVALID_PREFERENCE_VALUE", `Preference ${key} must be true or false.`);
    }
    output[key] = value;
  }
  if (!allowEmpty && !Object.keys(output).length) {
    throw new PushValidationError("EMPTY_PREFERENCES", "At least one preference is required.");
  }
  return output;
}

export function validateInstallationId(value) {
  const installationId = String(value || "").trim();
  if (!installationId || installationId.length < 8 || installationId.length > 128) {
    throw new PushValidationError("INVALID_INSTALLATION_ID", "installation_id must be 8-128 characters.");
  }
  if (!/^[A-Za-z0-9._:-]+$/.test(installationId)) {
    throw new PushValidationError("INVALID_INSTALLATION_ID", "installation_id contains unsupported characters.");
  }
  return installationId;
}

export function validateFcmToken(value) {
  const token = String(value || "").trim();
  if (!token || token.length < 20 || token.length > 4096) {
    throw new PushValidationError("INVALID_FCM_TOKEN", "A valid FCM registration token is required.");
  }
  if (/[\u0000-\u001f\u007f]/.test(token)) {
    throw new PushValidationError("INVALID_FCM_TOKEN", "The FCM registration token is malformed.");
  }
  return token;
}

export function validateDeviceRegistration(body = {}) {
  const installationId = validateInstallationId(body.installation_id ?? body.installationId);
  const fcmToken = validateFcmToken(body.fcm_token ?? body.fcmToken);
  const platform = String(body.platform || "web").trim().toLowerCase();
  if (!["web", "android", "ios"].includes(platform)) {
    throw new PushValidationError("INVALID_PLATFORM", "platform must be web, android, or ios.");
  }
  const permission = String(
    body.notification_permission ?? body.notificationPermission ?? body.permission ?? "granted"
  ).trim().toLowerCase();
  if (!["granted", "denied", "default"].includes(permission)) {
    throw new PushValidationError("INVALID_PERMISSION", "notification_permission must be granted, denied, or default.");
  }
  const preferences = normalizePushPreferences(body.preferences);
  return {
    installationId,
    fcmToken,
    platform,
    notificationPermission: permission,
    preferences
  };
}

export function validatePreferencesRequest(body = {}) {
  const preferences = normalizePushPreferences(body.preferences, { allowEmpty: false });
  return { preferences };
}

export function sanitizePushUrl(value, fallback = "/") {
  const url = String(value || "").trim();
  if (!url || !url.startsWith("/") || url.startsWith("//") || url.includes("\\") || /[\u0000-\u001f]/.test(url)) {
    return fallback;
  }
  return url.slice(0, 500);
}

export function assertSafePushContent({ title, body, data = {} } = {}) {
  const safeTitle = String(title || "").trim();
  const safeBody = String(body || "").trim();
  if (!safeTitle || safeTitle.length > 120) {
    throw new PushValidationError("INVALID_PUSH_TITLE", "Push title must be 1-120 characters.");
  }
  if (!safeBody || safeBody.length > 500) {
    throw new PushValidationError("INVALID_PUSH_BODY", "Push body must be 1-500 characters.");
  }
  const combined = `${safeTitle}\n${safeBody}`;
  for (const check of SENSITIVE_TEXT_PATTERNS) {
    if (check.pattern.test(combined)) {
      throw new PushValidationError(
        "SENSITIVE_PUSH_CONTENT",
        `Push notifications must not contain a ${check.label}.`
      );
    }
  }

  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    throw new PushValidationError("INVALID_PUSH_DATA", "Push data must be an object.");
  }
  const safeData = {};
  for (const [key, rawValue] of Object.entries(data)) {
    if (!ALLOWED_DATA_KEYS.has(key)) {
      throw new PushValidationError("UNSAFE_PUSH_DATA_KEY", `Push data field is not permitted: ${key}`);
    }
    if (rawValue == null) {
      continue;
    }
    if (typeof rawValue !== "string" && typeof rawValue !== "number" && typeof rawValue !== "boolean") {
      throw new PushValidationError("INVALID_PUSH_DATA", `Push data field ${key} must be a scalar value.`);
    }
    const value = String(rawValue).trim();
    if (value.length > 300) {
      throw new PushValidationError("INVALID_PUSH_DATA", `Push data field ${key} is too long.`);
    }
    if (key === "url" || key === "eventType" || key === "event_type" || key === "entityType" || key === "entity_type") {
      if (key === "url") {
        safeData[key] = sanitizePushUrl(value);
      } else {
        safeData[key] = value;
      }
    } else {
      safeData[key] = value;
    }
  }
  if (Buffer.byteLength(JSON.stringify(safeData), "utf8") > 3500) {
    throw new PushValidationError("PUSH_DATA_TOO_LARGE", "Push data payload is too large.");
  }
  return { title: safeTitle, body: safeBody, data: safeData };
}

export function notificationPortalUrl(role) {
  switch (normalizePushRole(role)) {
    case "teacher":
      return "/Teacher%20portal";
    case "accounts":
      return "/Accounts";
    case "engineer":
      return "/Engineer%20portal";
    case "admin":
    case "supervisor":
      return "/Student%20portal?open=push-approvals";
    case "student":
    default:
      return "/Student%20portal";
  }
}

export function allowedPushEventIds() {
  return [...PUSH_EVENT_IDS];
}
