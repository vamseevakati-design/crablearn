/* global firebase, clients, self */
// Firebase Cloud Messaging service worker for CrabLearn.
// The public Firebase web config is passed by the app at registration time:
//   /firebase-messaging-sw.js?config=<base64url(public config)>
// Service-account credentials are never present in the browser.
//
// Keep FIREBASE_SDK_VERSION in sync with src/services/firebaseMessaging.js and
// the installed "firebase" package.
const FIREBASE_SDK_VERSION = "13.5.1";
const ICON_URL = "/push-icon-192.png";
const BADGE_URL = "/push-badge-96.png";

function readFirebaseConfig() {
  try {
    const raw = new URL(self.location.href).searchParams.get("config");
    if (!raw) {
      return null;
    }
    const normalized = raw.replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    const parsed = JSON.parse(new TextDecoder().decode(bytes));
    const config = {};
    for (const key of ["apiKey", "authDomain", "projectId", "storageBucket", "messagingSenderId", "appId", "measurementId"]) {
      if (parsed?.[key]) {
        config[key] = String(parsed[key]);
      }
    }
    if (!config.apiKey || !config.projectId || !config.messagingSenderId || !config.appId) {
      return null;
    }
    return config;
  } catch (_error) {
    return null;
  }
}

function sanitizePath(value) {
  const raw = String(value || "").trim();
  if (!raw) {
    return "/";
  }
  try {
    const origin = self.location.origin;
    const parsed = new URL(raw, origin);
    if (parsed.origin !== origin || !["http:", "https:"].includes(parsed.protocol)) {
      return "/";
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}` || "/";
  } catch (_error) {
    return "/";
  }
}

function normalizeNotification(payload = {}) {
  const data = payload?.data && typeof payload.data === "object" ? payload.data : {};
  const notification = payload?.notification && typeof payload.notification === "object" ? payload.notification : {};
  return {
    title: String(data.title || notification.title || "CrabLearn").trim() || "CrabLearn",
    body: String(data.body || notification.body || "").trim(),
    url: sanitizePath(data.url || "/"),
    eventType: String(data.event_type || data.eventType || ""),
    notificationId: String(data.notification_id || payload.messageId || ""),
    tag: String(data.tag || data.notification_id || "crablearn")
  };
}

function showBackgroundNotification(payload) {
  const message = normalizeNotification(payload);
  if (!message.body && !message.title) {
    return Promise.resolve();
  }
  return self.registration.showNotification(message.title, {
    body: message.body,
    icon: ICON_URL,
    badge: BADGE_URL,
    tag: message.tag,
    renotify: false,
    data: {
      url: message.url,
      eventType: message.eventType,
      notificationId: message.notificationId
    }
  });
}

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

const firebaseConfig = readFirebaseConfig();
if (firebaseConfig) {
  importScripts(
    `https://www.gstatic.com/firebasejs/${FIREBASE_SDK_VERSION}/firebase-app-compat.js`,
    `https://www.gstatic.com/firebasejs/${FIREBASE_SDK_VERSION}/firebase-messaging-compat.js`
  );
  try {
    firebase.initializeApp(firebaseConfig);
    const messaging = firebase.messaging();
    messaging.onBackgroundMessage((payload) => {
      // Data-only FCM messages are displayed here. Notifications that already
      // include an FCM notification payload are handled by the SDK; showing
      // them again would duplicate the notification.
      if (payload?.notification) {
        return;
      }
      return showBackgroundNotification(payload);
    });
  } catch (error) {
    console.warn("[push-sw] Firebase messaging could not initialize:", error?.message || error);
  }
} else {
  console.warn("[push-sw] Missing public Firebase configuration; background messages are disabled.");
}

self.addEventListener("notificationclick", (event) => {
  const data = event.notification?.data || {};
  const target = sanitizePath(data.url || "/");
  event.notification.close();
  event.waitUntil((async () => {
    const windowClients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of windowClients) {
      try {
        const clientUrl = new URL(client.url);
        if (clientUrl.origin !== self.location.origin) {
          continue;
        }
        if (typeof client.focus === "function") {
          await client.focus();
        }
        if (typeof client.navigate === "function") {
          try {
            await client.navigate(target);
            return;
          } catch (_error) {
            // Fall through to opening a new window.
          }
        }
        if (typeof client.postMessage === "function") {
          client.postMessage({ type: "crablearn-push-navigate", url: target });
          return;
        }
      } catch (_error) {
        // Try the next client.
      }
    }
    if (self.clients.openWindow) {
      await self.clients.openWindow(new URL(target, self.location.origin).href);
    }
  })());
});
