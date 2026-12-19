import { PUSH_EVENTS } from "../../shared/pushCatalog.js";
import {
  firebaseMessagingAdapter,
  sanitizeNotificationPath
} from "./firebaseMessaging.js";

const INSTALLATION_ID_KEY = "crablearn.push.installation_id";
const CURRENT_DEVICE_KEY = "crablearn.push.current_device";
const OPT_OUT_KEY = "crablearn.push.opt_out";
const lastTokens = new Map();
let memoryInstallationId = "";

export class PushServiceError extends Error {
  constructor(code, message, status = 0) {
    super(message || code);
    this.name = "PushServiceError";
    this.code = code || "PUSH_SERVICE_ERROR";
    this.status = status;
  }
}

function ownerKey(user) {
  const role = String(user?.role || "").trim().toLowerCase();
  const id = Number(user?.id ?? user?.user_id);
  return role && Number.isFinite(id) && id > 0 ? `${role}:${id}` : "";
}

function storage() {
  try {
    if (typeof globalThis !== "undefined" && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch (_error) {
    // Access to storage can be blocked by strict privacy settings.
  }
  return null;
}

function safeStorageGet(key) {
  try {
    return storage()?.getItem(key) || "";
  } catch (_error) {
    return "";
  }
}

function safeStorageSet(key, value) {
  try {
    storage()?.setItem(key, value);
    return true;
  } catch (_error) {
    return false;
  }
}

function safeStorageRemove(key) {
  try {
    storage()?.removeItem(key);
  } catch (_error) {
    // Ignore storage failures.
  }
}

function generateId() {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
  } catch (_error) {
    // Fall through to the time-based fallback.
  }
  return `web-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

export function getOrCreateInstallationId() {
  const stored = safeStorageGet(INSTALLATION_ID_KEY).trim();
  if (stored) {
    return stored;
  }
  if (!memoryInstallationId) {
    memoryInstallationId = generateId();
  }
  safeStorageSet(INSTALLATION_ID_KEY, memoryInstallationId);
  return memoryInstallationId;
}

export function getStoredCurrentDevice(user) {
  const owner = ownerKey(user);
  if (!owner) {
    return null;
  }
  try {
    const parsed = JSON.parse(safeStorageGet(CURRENT_DEVICE_KEY) || "null");
    if (parsed?.owner === owner && parsed?.deviceId) {
      return { owner, deviceId: String(parsed.deviceId) };
    }
  } catch (_error) {
    // Ignore malformed local state.
  }
  return null;
}

function readOptOutMap() {
  try {
    const parsed = JSON.parse(safeStorageGet(OPT_OUT_KEY) || "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch (_error) {
    return {};
  }
}

export function isPushOptedOut(user) {
  const owner = ownerKey(user);
  return Boolean(owner && readOptOutMap()[owner] === true);
}

function setPushOptedOut(user, optedOut) {
  const owner = ownerKey(user);
  if (!owner) {
    return;
  }
  const map = readOptOutMap();
  if (optedOut) {
    map[owner] = true;
  } else {
    delete map[owner];
  }
  safeStorageSet(OPT_OUT_KEY, JSON.stringify(map));
}

function storeCurrentDevice(user, deviceId) {
  const owner = ownerKey(user);
  if (!owner || !deviceId) {
    return;
  }
  safeStorageSet(CURRENT_DEVICE_KEY, JSON.stringify({ owner, deviceId: String(deviceId) }));
}

function clearStoredCurrentDevice() {
  safeStorageRemove(CURRENT_DEVICE_KEY);
}

function apiUrl(apiBaseUrl, path) {
  return `${String(apiBaseUrl || "").replace(/\/+$/, "")}${path}`;
}

async function pushApiRequest(path, {
  method = "GET",
  apiBaseUrl = "",
  sessionToken = "",
  body = undefined,
  timeoutMs = 15000,
  keepalive = false
} = {}) {
  if (!sessionToken) {
    throw new PushServiceError("PUSH_AUTH_REQUIRED", "Sign in again to manage push notifications.");
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(1000, Number(timeoutMs) || 15000));
  let response;
  try {
    response = await fetch(apiUrl(apiBaseUrl, path), {
      method,
      headers: {
        Authorization: `Bearer ${sessionToken}`,
        "Content-Type": "application/json"
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
      keepalive
    });
  } catch (error) {
    clearTimeout(timer);
    if (error?.name === "AbortError") {
      throw new PushServiceError("PUSH_REQUEST_TIMEOUT", "Push notification request timed out. Please retry.");
    }
    throw new PushServiceError("PUSH_NETWORK_ERROR", "Could not reach the push notification service.");
  }
  clearTimeout(timer);
  let payload = null;
  try {
    payload = await response.json();
  } catch (_error) {
    payload = null;
  }
  if (!response.ok || payload?.ok === false) {
    throw new PushServiceError(
      payload?.code || `PUSH_HTTP_${response.status}`,
      payload?.message || "Push notification request failed.",
      response.status
    );
  }
  return payload || {};
}

export function getPushEventCatalog() {
  return PUSH_EVENTS.map((event) => ({
    id: event.id,
    label: event.label,
    description: event.description,
    source: event.source
  }));
}

export async function getPushAvailability(adapter = firebaseMessagingAdapter) {
  if (!adapter.isConfigured()) {
    return { status: "not_configured", configured: false, supported: false, permission: "unsupported" };
  }
  if (!adapter.isSupportedSync()) {
    return { status: "unsupported", configured: true, supported: false, permission: "unsupported" };
  }
  let supported = false;
  try {
    supported = await adapter.isSupported();
  } catch (_error) {
    supported = false;
  }
  if (!supported) {
    return { status: "unsupported", configured: true, supported: false, permission: "unsupported" };
  }
  const permission = adapter.getPermission();
  return {
    status: permission === "granted" ? "granted" : permission === "denied" ? "denied" : "permission_required",
    configured: true,
    supported: true,
    permission
  };
}

export async function listPushDevices({ apiBaseUrl = "", sessionToken = "" } = {}) {
  const payload = await pushApiRequest("/api/push/devices", { apiBaseUrl, sessionToken });
  return {
    devices: Array.isArray(payload.devices) ? payload.devices : [],
    events: Array.isArray(payload.events) ? payload.events : getPushEventCatalog()
  };
}

export async function syncPushRegistration({
  apiBaseUrl = "",
  sessionToken = "",
  user = null,
  adapter = firebaseMessagingAdapter,
  forceRefresh = false
} = {}) {
  if (!ownerKey(user)) {
    return { status: "auth_required", message: "Sign in to enable push notifications." };
  }
  if (!sessionToken) {
    return { status: "auth_required", message: "Sign in again to enable push notifications." };
  }
  if (isPushOptedOut(user)) {
    return { status: "opted_out", message: "Push notifications are turned off on this device." };
  }
  const availability = await getPushAvailability(adapter);
  if (availability.status === "not_configured") {
    return { status: "not_configured", message: "Push notifications are not configured for this deployment." };
  }
  if (availability.status === "unsupported") {
    return { status: "unsupported", message: "Push notifications are not supported in this browser." };
  }
  if (availability.permission === "denied") {
    return { status: "denied", message: "Notifications are blocked in this browser’s site settings." };
  }
  if (availability.permission !== "granted") {
    return { status: "permission_required", message: "Enable notifications to register this device." };
  }
  let token;
  try {
    token = await adapter.getToken({ forceRefresh });
  } catch (error) {
    return {
      status: "error",
      code: error?.code || "FCM_TOKEN_FAILED",
      message: error?.message || "Could not obtain a push registration token."
    };
  }
  if (!token) {
    return { status: "error", code: "FCM_TOKEN_MISSING", message: "Firebase did not return a push registration token." };
  }
  const owner = ownerKey(user);
  const previousToken = lastTokens.get(owner) || "";
  try {
    const payload = await pushApiRequest("/api/push/devices", {
      method: "POST",
      apiBaseUrl,
      sessionToken,
      body: {
        installation_id: getOrCreateInstallationId(),
        fcm_token: token,
        platform: "web",
        notification_permission: "granted"
      }
    });
    if (payload?.device?.id) {
      storeCurrentDevice(user, payload.device.id);
      lastTokens.set(owner, token);
    }
    return {
      status: previousToken && previousToken !== token ? "refreshed" : "registered",
      device: payload.device || null,
      tokenChanged: Boolean(previousToken && previousToken !== token),
      message: previousToken && previousToken !== token
        ? "Push registration token refreshed."
        : "Push notifications are enabled on this device."
    };
  } catch (error) {
    if (error?.status === 401) {
      return { status: "auth_required", message: "Sign in again to enable push notifications." };
    }
    return {
      status: "error",
      code: error?.code || "PUSH_REGISTRATION_FAILED",
      message: error?.message || "Could not register this device for push notifications."
    };
  }
}

export async function enablePushNotifications({
  apiBaseUrl = "",
  sessionToken = "",
  user = null,
  adapter = firebaseMessagingAdapter
} = {}) {
  if (!ownerKey(user) || !sessionToken) {
    return { status: "auth_required", message: "Sign in to enable push notifications." };
  }
  if (!adapter.isConfigured()) {
    return { status: "not_configured", message: "Push notifications are not configured for this deployment." };
  }
  if (!adapter.isSupportedSync()) {
    return { status: "unsupported", message: "Push notifications are not supported in this browser." };
  }

  // This must remain the first asynchronous operation so the browser still
  // treats the permission request as a direct user gesture.
  let permission = adapter.getPermission();
  if (permission === "default") {
    try {
      permission = await adapter.requestPermission();
    } catch (_error) {
      permission = "denied";
    }
  }
  if (permission === "denied") {
    return { status: "denied", message: "Notifications are blocked in this browser’s site settings." };
  }
  if (permission !== "granted") {
    return { status: "permission_required", message: "Notification permission was not granted." };
  }
  setPushOptedOut(user, false);
  return syncPushRegistration({ apiBaseUrl, sessionToken, user, adapter });
}

export function isCurrentPushDevice(user, deviceId) {
  const stored = getStoredCurrentDevice(user);
  return Boolean(stored && stored.deviceId && stored.deviceId === String(deviceId || ""));
}

export async function removePushDevice({
  deviceId,
  apiBaseUrl = "",
  sessionToken = "",
  user = null,
  adapter = firebaseMessagingAdapter
} = {}) {
  if (!deviceId) {
    throw new PushServiceError("PUSH_DEVICE_ID_REQUIRED", "A device id is required.");
  }
  const current = isCurrentPushDevice(user, deviceId);
  await pushApiRequest(`/api/push/devices/${encodeURIComponent(deviceId)}`, {
    method: "DELETE",
    apiBaseUrl,
    sessionToken
  });
  if (current) {
    setPushOptedOut(user, true);
    clearStoredCurrentDevice();
    if (ownerKey(user)) {
      lastTokens.delete(ownerKey(user));
    }
    try {
      await adapter.deleteToken();
    } catch (_error) {
      // Server-side revocation already prevents future delivery.
    }
  }
  return { status: "removed", wasCurrentDevice: current };
}

export async function updatePushDevicePreferences({
  deviceId,
  preferences,
  apiBaseUrl = "",
  sessionToken = ""
} = {}) {
  if (!deviceId) {
    throw new PushServiceError("PUSH_DEVICE_ID_REQUIRED", "A device id is required.");
  }
  const payload = await pushApiRequest(`/api/push/devices/${encodeURIComponent(deviceId)}/preferences`, {
    method: "PATCH",
    apiBaseUrl,
    sessionToken,
    body: { preferences }
  });
  return payload.device || null;
}

export async function unregisterCurrentDeviceForLogout({
  apiBaseUrl = "",
  sessionToken = "",
  user = null,
  adapter = firebaseMessagingAdapter
} = {}) {
  const owner = ownerKey(user);
  const stored = getStoredCurrentDevice(user);
  try {
    if (stored?.deviceId && stored.owner === owner && sessionToken) {
      await pushApiRequest(`/api/push/devices/${encodeURIComponent(stored.deviceId)}`, {
        method: "DELETE",
        apiBaseUrl,
        sessionToken,
        timeoutMs: 3000,
        keepalive: true
      });
    }
  } catch (_error) {
    // Logout must always proceed even if the API is unreachable.
  }
  clearStoredCurrentDevice();
  if (owner) {
    lastTokens.delete(owner);
  }
  try {
    await adapter.deleteToken();
  } catch (_error) {
    // Best effort token cleanup; registration is already revoked server-side.
  }
  return { status: "logged_out" };
}

export function subscribeToForegroundPush(handler, adapter = firebaseMessagingAdapter) {
  if (typeof handler !== "function") {
    return () => {};
  }
  let cancelled = false;
  let unsubscribe = null;
  const result = adapter.subscribe((message) => {
    handler({
      ...message,
      url: sanitizeNotificationPath(message?.url || "/")
    });
  });
  if (typeof result === "function") {
    unsubscribe = result;
  } else if (result && typeof result.then === "function") {
    result.then((cleanup) => {
      unsubscribe = typeof cleanup === "function" ? cleanup : null;
      if (cancelled && unsubscribe) {
        try {
          unsubscribe();
        } catch (_error) {
          // Ignore cleanup errors.
        }
      }
    }).catch(() => {});
  }
  return () => {
    cancelled = true;
    if (typeof unsubscribe === "function") {
      try {
        unsubscribe();
      } catch (_error) {
        // Ignore cleanup errors.
      }
    }
  };
}

export function navigateToPushNotification(messageOrUrl) {
  const rawUrl = typeof messageOrUrl === "string" ? messageOrUrl : messageOrUrl?.url;
  const url = sanitizeNotificationPath(rawUrl);
  if (typeof window !== "undefined") {
    window.location.assign(url);
  }
  return url;
}

export function startPushTokenSync({
  apiBaseUrl = "",
  sessionToken = "",
  user = null,
  adapter = firebaseMessagingAdapter,
  onChange = null,
  intervalMs = 6 * 60 * 60 * 1000
} = {}) {
  if (typeof window === "undefined" || !ownerKey(user) || !sessionToken) {
    return () => {};
  }
  let active = true;
  let running = false;
  const run = async (reason) => {
    if (!active || running) return;
    running = true;
    try {
      const result = await syncPushRegistration({ apiBaseUrl, sessionToken, user, adapter });
      if (active && typeof onChange === "function") {
        onChange({ ...result, reason });
      }
    } finally {
      running = false;
    }
  };
  const onVisibility = () => {
    if (document.visibilityState === "visible") {
      void run("visible");
    }
  };
  const onFocus = () => { void run("focus"); };
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("focus", onFocus);
  const timer = window.setInterval(() => { void run("interval"); }, Math.max(60_000, Number(intervalMs) || 6 * 60 * 60 * 1000));
  return () => {
    active = false;
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("focus", onFocus);
    window.clearInterval(timer);
  };
}

export function formatPushError(error) {
  if (!error) return "Push notification request failed.";
  switch (error.code) {
    case "PUSH_AUTH_REQUIRED":
      return "Sign in again to manage push notifications.";
    case "PUSH_PERMISSION_NOT_GRANTED":
      return "Notification permission was not granted.";
    case "PUSH_UNSUPPORTED":
      return "Push notifications are not supported in this browser.";
    case "FIREBASE_NOT_CONFIGURED":
      return "Push notifications are not configured for this deployment.";
    case "PUSH_RATE_LIMITED":
      return "Too many requests. Please wait a moment and try again.";
    default:
      return error.message || "Push notification request failed.";
  }
}
