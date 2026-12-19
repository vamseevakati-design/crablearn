export const FIREBASE_SDK_VERSION = "13.5.1";
export const FIREBASE_MESSAGING_SW_PATH = "/firebase-messaging-sw.js";

let sdkPromise = null;
let appInstance = null;

function firebaseEnv() {
  if (typeof import.meta !== "undefined" && import.meta.env) {
    return import.meta.env;
  }
  return globalThis.__CRABLEARN_FIREBASE_ENV__ || {};
}

function firstValue(...values) {
  for (const value of values) {
    const normalized = String(value || "").trim();
    if (normalized) {
      return normalized;
    }
  }
  return "";
}

export function getFirebaseWebConfig(env = firebaseEnv()) {
  const config = {
    apiKey: firstValue(env.VITE_FIREBASE_API_KEY),
    authDomain: firstValue(env.VITE_FIREBASE_AUTH_DOMAIN),
    projectId: firstValue(env.VITE_FIREBASE_PROJECT_ID),
    storageBucket: firstValue(env.VITE_FIREBASE_STORAGE_BUCKET),
    messagingSenderId: firstValue(env.VITE_FIREBASE_MESSAGING_SENDER_ID),
    appId: firstValue(env.VITE_FIREBASE_APP_ID),
    measurementId: firstValue(env.VITE_FIREBASE_MEASUREMENT_ID)
  };
  return Object.fromEntries(Object.entries(config).filter(([, value]) => Boolean(value)));
}

export function getFirebaseVapidKey(env = firebaseEnv()) {
  return firstValue(env.VITE_FIREBASE_VAPID_KEY);
}

export function isFirebaseWebConfigured(env = firebaseEnv()) {
  const config = getFirebaseWebConfig(env);
  const vapidKey = getFirebaseVapidKey(env);
  return Boolean(
    config.apiKey &&
    config.projectId &&
    config.messagingSenderId &&
    config.appId &&
    vapidKey
  );
}

function base64UrlEncode(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function buildMessagingServiceWorkerUrl(env = firebaseEnv()) {
  const config = getFirebaseWebConfig(env);
  if (!config.apiKey || !config.projectId || !config.messagingSenderId || !config.appId) {
    return "";
  }
  const encoded = base64UrlEncode(JSON.stringify(config));
  return `${FIREBASE_MESSAGING_SW_PATH}?config=${encodeURIComponent(encoded)}`;
}

export function isBrowserMessagingSupported() {
  return Boolean(
    typeof window !== "undefined" &&
    typeof navigator !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window &&
    window.isSecureContext !== false
  );
}

export function getNotificationPermission() {
  if (typeof Notification === "undefined") {
    return "unsupported";
  }
  return Notification.permission;
}

export function requestNotificationPermission() {
  if (typeof Notification === "undefined") {
    return Promise.resolve("unsupported");
  }
  try {
    return Promise.resolve(Notification.requestPermission());
  } catch (_error) {
    return Promise.resolve("denied");
  }
}

export function sanitizeNotificationPath(value) {
  const raw = String(value || "").trim();
  const fallback = "/";
  if (!raw) {
    return fallback;
  }
  try {
    const origin = typeof window !== "undefined" ? window.location.origin : "http://localhost";
    const parsed = new URL(raw, origin);
    if (parsed.origin !== origin || !["http:", "https:"].includes(parsed.protocol)) {
      return fallback;
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}` || fallback;
  } catch (_error) {
    return fallback;
  }
}

export function normalizeFirebaseMessage(payload = {}) {
  const data = payload?.data && typeof payload.data === "object" ? payload.data : {};
  const notification = payload?.notification && typeof payload.notification === "object" ? payload.notification : {};
  const title = String(data.title || notification.title || "CrabLearn").trim();
  const body = String(data.body || notification.body || "").trim();
  return {
    title: title || "CrabLearn",
    body,
    url: sanitizeNotificationPath(data.url || "/"),
    eventType: String(data.event_type || data.eventType || ""),
    notificationId: String(data.notification_id || payload.messageId || ""),
    tag: String(data.tag || data.notification_id || "crablearn"),
    raw: payload
  };
}

async function loadSdk() {
  if (!sdkPromise) {
    sdkPromise = Promise.all([
      import("firebase/app"),
      import("firebase/messaging")
    ]).then(([app, messaging]) => ({ app, messaging }));
  }
  try {
    return await sdkPromise;
  } catch (error) {
    sdkPromise = null;
    throw error;
  }
}

async function getFirebaseApp() {
  if (appInstance) {
    return appInstance;
  }
  const { app: appSdk } = await loadSdk();
  const existing = appSdk.getApps();
  appInstance = existing.length ? existing[0] : appSdk.initializeApp(getFirebaseWebConfig());
  return appInstance;
}

async function getMessagingInstance() {
  const { messaging: messagingSdk } = await loadSdk();
  const app = await getFirebaseApp();
  return messagingSdk.getMessaging(app);
}

export async function isFirebaseMessagingSupported() {
  if (!isBrowserMessagingSupported()) {
    return false;
  }
  try {
    const { messaging: messagingSdk } = await loadSdk();
    return Boolean(await messagingSdk.isSupported());
  } catch (_error) {
    return false;
  }
}

function waitForServiceWorkerActivation(registration) {
  const pendingWorker = registration.installing || registration.waiting;
  if (!pendingWorker && registration.active) {
    return Promise.resolve(registration);
  }
  return new Promise((resolve, reject) => {
    const worker = pendingWorker;
    if (!worker) {
      navigator.serviceWorker.ready.then(resolve).catch(reject);
      return;
    }
    const timer = setTimeout(() => reject(new Error("Service worker activation timed out.")), 15000);
    worker.addEventListener("statechange", () => {
      if (worker.state === "activated") {
        clearTimeout(timer);
        resolve(registration);
      }
    });
  });
}

export async function registerMessagingServiceWorker(env = firebaseEnv()) {
  if (!isBrowserMessagingSupported()) {
    const error = new Error("Push notifications are not supported in this browser.");
    error.code = "PUSH_UNSUPPORTED";
    throw error;
  }
  const url = buildMessagingServiceWorkerUrl(env);
  if (!url) {
    const error = new Error("Firebase web configuration is incomplete.");
    error.code = "FIREBASE_NOT_CONFIGURED";
    throw error;
  }
  const registration = await navigator.serviceWorker.register(url, { scope: "/" });
  await waitForServiceWorkerActivation(registration);
  try {
    await registration.update();
  } catch (_error) {
    // A failed update should not prevent using the active worker.
  }
  return registration;
}

export async function requestFirebaseToken({ forceRefresh = false, env = firebaseEnv() } = {}) {
  if (!isFirebaseWebConfigured(env)) {
    const error = new Error("Push notifications are not configured.");
    error.code = "FIREBASE_NOT_CONFIGURED";
    throw error;
  }
  if (!(await isFirebaseMessagingSupported())) {
    const error = new Error("Push notifications are not supported in this browser.");
    error.code = "PUSH_UNSUPPORTED";
    throw error;
  }
  if (getNotificationPermission() !== "granted") {
    const error = new Error("Notification permission has not been granted.");
    error.code = "PUSH_PERMISSION_NOT_GRANTED";
    throw error;
  }
  const registration = await registerMessagingServiceWorker(env);
  const { messaging: messagingSdk } = await loadSdk();
  const messaging = await getMessagingInstance();
  if (forceRefresh) {
    try {
      await messagingSdk.deleteToken(messaging);
    } catch (_error) {
      // Re-subscribing below is still valid when an old token cannot be deleted.
    }
  }
  try {
    const token = await messagingSdk.getToken(messaging, {
      vapidKey: getFirebaseVapidKey(env),
      serviceWorkerRegistration: registration
    });
    if (!token) {
      const error = new Error("Firebase did not return a registration token.");
      error.code = "FCM_TOKEN_MISSING";
      throw error;
    }
    return token;
  } catch (error) {
    const wrapped = new Error(error?.message || "Could not obtain a push registration token.");
    wrapped.code = error?.code || "FCM_TOKEN_FAILED";
    throw wrapped;
  }
}

export async function deleteFirebaseToken() {
  if (!isFirebaseWebConfigured() || !isBrowserMessagingSupported()) {
    return false;
  }
  try {
    if (navigator.serviceWorker && typeof navigator.serviceWorker.getRegistration === "function") {
      const registration = await navigator.serviceWorker.getRegistration("/");
      if (!registration) {
        return false;
      }
    }
    const { messaging: messagingSdk } = await loadSdk();
    const messaging = await getMessagingInstance();
    await messagingSdk.deleteToken(messaging);
    return true;
  } catch (_error) {
    return false;
  }
}

export function subscribeToFirebaseMessages(handler) {
  if (typeof handler !== "function" || !isFirebaseWebConfigured() || !isBrowserMessagingSupported()) {
    return () => {};
  }
  let cancelled = false;
  let unsubscribe = null;
  void (async () => {
    try {
      const { messaging: messagingSdk } = await loadSdk();
      if (cancelled) {
        return;
      }
      const messaging = await getMessagingInstance();
      if (cancelled) {
        return;
      }
      unsubscribe = messagingSdk.onMessage(messaging, (payload) => {
        handler(normalizeFirebaseMessage(payload));
      });
    } catch (_error) {
      // Foreground subscriptions are best effort; background delivery is
      // still handled by the service worker.
    }
  })();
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

// Adapter used by pushNotificationService. Tests inject a fake adapter so the
// Firebase Web SDK and network are never touched in automated tests.
export const firebaseMessagingAdapter = {
  isConfigured: () => isFirebaseWebConfigured(),
  isSupported: () => isFirebaseMessagingSupported(),
  isSupportedSync: () => isBrowserMessagingSupported(),
  getPermission: () => getNotificationPermission(),
  requestPermission: () => requestNotificationPermission(),
  getToken: (options = {}) => requestFirebaseToken(options),
  deleteToken: () => deleteFirebaseToken(),
  subscribe: (handler) => subscribeToFirebaseMessages(handler)
};
