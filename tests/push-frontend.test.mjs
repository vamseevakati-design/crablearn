import assert from "node:assert/strict";
import test from "node:test";

const {
  buildMessagingServiceWorkerUrl,
  getFirebaseVapidKey,
  getFirebaseWebConfig,
  isBrowserMessagingSupported,
  isFirebaseWebConfigured,
  normalizeFirebaseMessage,
  sanitizeNotificationPath,
  subscribeToFirebaseMessages
} = await import("../src/services/firebaseMessaging.js");
const {
  enablePushNotifications,
  getPushAvailability,
  getOrCreateInstallationId,
  getPushEventCatalog,
  getStoredCurrentDevice,
  isPushOptedOut,
  listPushDevices,
  removePushDevice,
  syncPushRegistration,
  subscribeToForegroundPush,
  unregisterCurrentDeviceForLogout,
  updatePushDevicePreferences
} = await import("../src/services/pushNotificationService.js");

const firebaseEnv = {
  VITE_FIREBASE_API_KEY: "web-api-key",
  VITE_FIREBASE_AUTH_DOMAIN: "demo.firebaseapp.com",
  VITE_FIREBASE_PROJECT_ID: "demo-project",
  VITE_FIREBASE_STORAGE_BUCKET: "demo-project.appspot.com",
  VITE_FIREBASE_MESSAGING_SENDER_ID: "1234567890",
  VITE_FIREBASE_APP_ID: "1:1234567890:web:abcdef",
  VITE_FIREBASE_VAPID_KEY: "test-vapid-public-key"
};

function createLocalStorage() {
  const store = new Map();
  return {
    store,
    getItem(key) {
      return store.has(key) ? store.get(key) : null;
    },
    setItem(key, value) {
      store.set(key, String(value));
    },
    removeItem(key) {
      store.delete(key);
    }
  };
}

function createFakeAdapter(overrides = {}) {
  const state = {
    configured: true,
    supportedSync: true,
    supported: true,
    permission: "granted",
    token: "fcm-frontend-token-1",
    tokenRequests: 0,
    permissionRequests: 0,
    deleted: 0,
    subscribedHandler: null,
    unsubscribed: false,
    ...overrides.state
  };
  const adapter = {
    state,
    isConfigured: () => state.configured,
    isSupportedSync: () => state.supportedSync,
    isSupported: async () => state.supported,
    getPermission: () => state.permission,
    requestPermission: async () => {
      state.permissionRequests += 1;
      state.permission = overrides.permissionResult || "granted";
      return state.permission;
    },
    getToken: async () => {
      state.tokenRequests += 1;
      if (overrides.getTokenError) {
        throw overrides.getTokenError;
      }
      return state.token;
    },
    deleteToken: async () => {
      state.deleted += 1;
      return true;
    },
    subscribe: (handler) => {
      state.subscribedHandler = handler;
      return () => {
        state.unsubscribed = true;
      };
    }
  };
  return adapter;
}

function createFetchRecorder() {
  const calls = [];
  let nextDeviceId = 1;
  const handler = async (url, options = {}) => {
    calls.push({
      url: String(url),
      method: options.method || "GET",
      headers: options.headers || {},
      body: options.body ? JSON.parse(options.body) : undefined
    });
    const method = options.method || "GET";
    if (method === "GET" && String(url).endsWith("/api/push/devices")) {
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            ok: true,
            devices: [{ id: "current-device", platform: "web", preferences: {} }],
            events: getPushEventCatalog()
          };
        }
      };
    }
    if (method === "POST" && String(url).endsWith("/api/push/devices")) {
      return {
        ok: true,
        status: 201,
        async json() {
          return {
            ok: true,
            created: true,
            device: {
              id: `device-${nextDeviceId++}`,
              platform: "web",
              notification_permission: "granted",
              is_active: true,
              preferences: { class_reminder: true }
            }
          };
        }
      };
    }
    if (method === "DELETE" && /\/api\/push\/devices\/[^/]+$/.test(String(url))) {
      return { ok: true, status: 200, async json() { return { ok: true, device: { id: "removed" } }; } };
    }
    if (method === "PATCH" && String(url).includes("/preferences")) {
      return {
        ok: true,
        status: 200,
        async json() {
          return { ok: true, device: { id: "current-device", preferences: { assignment: false } } };
        }
      };
    }
    return { ok: false, status: 500, async json() { return { ok: false, code: "TEST_ERROR", message: "Unexpected test request" }; } };
  };
  return { calls, handler };
}

const user = { id: 1, role: "student", full_name: "Test Student" };
let originalFetch;
let originalLocalStorage;

test.beforeEach(() => {
  originalFetch = globalThis.fetch;
  originalLocalStorage = globalThis.localStorage;
  globalThis.localStorage = createLocalStorage();
});

test.afterEach(() => {
  globalThis.fetch = originalFetch;
  if (originalLocalStorage === undefined) {
    delete globalThis.localStorage;
  } else {
    globalThis.localStorage = originalLocalStorage;
  }
});

test("Firebase web configuration and service-worker URL decode from public environment variables", () => {
  const config = getFirebaseWebConfig(firebaseEnv);
  assert.equal(config.projectId, "demo-project");
  assert.equal(config.messagingSenderId, "1234567890");
  assert.equal(isFirebaseWebConfigured(firebaseEnv), true);
  assert.equal(getFirebaseVapidKey(firebaseEnv), "test-vapid-public-key");
  assert.equal(isFirebaseWebConfigured({}), false);
  const url = buildMessagingServiceWorkerUrl(firebaseEnv);
  assert.ok(url.startsWith("/firebase-messaging-sw.js?config="));
  const encoded = new URL(`https://app.example${url}`).searchParams.get("config");
  const decoded = JSON.parse(Buffer.from(encoded.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"));
  assert.equal(decoded.projectId, "demo-project");
  assert.equal(decoded.appId, "1:1234567890:web:abcdef");
  assert.equal(buildMessagingServiceWorkerUrl({}), "");
  assert.equal(isBrowserMessagingSupported(), false);
  assert.equal(typeof subscribeToFirebaseMessages(() => {}), "function");
});

test("foreground payload normalization and notification path sanitization are safe", () => {
  const message = normalizeFirebaseMessage({
    messageId: "msg-1",
    data: {
      title: "Class starts soon",
      body: "Your class starts at 10:30 am.",
      url: "/Student%20portal?open=class",
      event_type: "class_reminder",
      notification_id: "notification-1",
      tag: "class-1"
    }
  });
  assert.equal(message.title, "Class starts soon");
  assert.equal(message.body, "Your class starts at 10:30 am.");
  assert.equal(message.url, "/Student%20portal?open=class");
  assert.equal(message.eventType, "class_reminder");
  assert.equal(message.notificationId, "notification-1");
  assert.equal(sanitizeNotificationPath("https://evil.example/phish"), "/");
  assert.equal(sanitizeNotificationPath("//evil.example/phish"), "/");
  assert.equal(sanitizeNotificationPath("/Teacher%20portal"), "/Teacher%20portal");
});

test("push availability reports unsupported, not configured, permission, and granted states", async () => {
  const unconfigured = createFakeAdapter({ state: { configured: false } });
  assert.equal((await getPushAvailability(unconfigured)).status, "not_configured");
  const unsupportedSync = createFakeAdapter({ state: { supportedSync: false } });
  assert.equal((await getPushAvailability(unsupportedSync)).status, "unsupported");
  const unsupportedSdk = createFakeAdapter({ state: { supported: false } });
  assert.equal((await getPushAvailability(unsupportedSdk)).status, "unsupported");
  const needsPermission = createFakeAdapter({ state: { permission: "default" } });
  assert.equal((await getPushAvailability(needsPermission)).status, "permission_required");
  const denied = createFakeAdapter({ state: { permission: "denied" } });
  assert.equal((await getPushAvailability(denied)).status, "denied");
  const granted = createFakeAdapter();
  assert.equal((await getPushAvailability(granted)).status, "granted");
});

test("sync registers an already-granted device without prompting and stores no raw FCM token", async () => {
  const adapter = createFakeAdapter();
  const backend = createFetchRecorder();
  globalThis.fetch = backend.handler;
  const beforeId = getOrCreateInstallationId();
  assert.ok(beforeId);
  const result = await syncPushRegistration({
    apiBaseUrl: "https://api.example",
    sessionToken: "app-session-token",
    user,
    adapter
  });
  assert.equal(result.status, "registered");
  assert.equal(adapter.state.permissionRequests, 0);
  assert.equal(backend.calls.length, 1);
  const call = backend.calls[0];
  assert.equal(call.method, "POST");
  assert.equal(call.url, "https://api.example/api/push/devices");
  assert.equal(call.headers.Authorization, "Bearer app-session-token");
  assert.equal(call.body.installation_id, beforeId);
  assert.equal(call.body.fcm_token, "fcm-frontend-token-1");
  assert.equal(call.body.platform, "web");
  assert.equal(call.body.notification_permission, "granted");
  assert.equal(getOrCreateInstallationId(), beforeId);
  assert.equal(getStoredCurrentDevice(user)?.deviceId, "device-1");
  const storageDump = JSON.stringify([...globalThis.localStorage.store.entries()]);
  assert.equal(storageDump.includes("fcm-frontend-token-1"), false);
  assert.equal(storageDump.includes("app-session-token"), false);
});

test("permission is requested only by the explicit enable action, not by automatic sync", async () => {
  const adapter = createFakeAdapter({ state: { permission: "default" } });
  const backend = createFetchRecorder();
  globalThis.fetch = backend.handler;
  const passive = await syncPushRegistration({
    apiBaseUrl: "",
    sessionToken: "token",
    user,
    adapter
  });
  assert.equal(passive.status, "permission_required");
  assert.equal(adapter.state.permissionRequests, 0);
  assert.equal(backend.calls.length, 0);

  const enabled = await enablePushNotifications({
    apiBaseUrl: "",
    sessionToken: "token",
    user,
    adapter
  });
  assert.equal(adapter.state.permissionRequests, 1);
  assert.equal(enabled.status, "registered");
  assert.equal(backend.calls.length, 1);
});

test("token refresh re-registers the same installation with the new token", async () => {
  const adapter = createFakeAdapter();
  const backend = createFetchRecorder();
  globalThis.fetch = backend.handler;
  const first = await syncPushRegistration({ apiBaseUrl: "", sessionToken: "token", user, adapter });
  assert.equal(first.status, "registered");
  adapter.state.token = "fcm-frontend-token-2";
  const second = await syncPushRegistration({ apiBaseUrl: "", sessionToken: "token", user, adapter });
  assert.equal(second.status, "refreshed");
  assert.equal(second.tokenChanged, true);
  assert.equal(backend.calls.length, 2);
  assert.equal(backend.calls[0].body.installation_id, backend.calls[1].body.installation_id);
  assert.equal(backend.calls[0].body.fcm_token, "fcm-frontend-token-1");
  assert.equal(backend.calls[1].body.fcm_token, "fcm-frontend-token-2");
});

test("logout removes the current device registration and deletes the Firebase token without opting out", async () => {
  const adapter = createFakeAdapter();
  const backend = createFetchRecorder();
  globalThis.fetch = backend.handler;
  await syncPushRegistration({ apiBaseUrl: "", sessionToken: "token", user, adapter });
  await unregisterCurrentDeviceForLogout({ apiBaseUrl: "", sessionToken: "token", user, adapter });
  assert.equal(backend.calls.length, 2);
  assert.equal(backend.calls[1].method, "DELETE");
  assert.match(backend.calls[1].url, /\/api\/push\/devices\/device-1$/);
  assert.equal(adapter.state.deleted, 1);
  assert.equal(getStoredCurrentDevice(user), null);
  assert.equal(isPushOptedOut(user), false);
});

test("explicit device removal opts out until the user re-enables notifications", async () => {
  const adapter = createFakeAdapter();
  const backend = createFetchRecorder();
  globalThis.fetch = backend.handler;
  await syncPushRegistration({ apiBaseUrl: "", sessionToken: "token", user, adapter });
  const removed = await removePushDevice({
    deviceId: "device-1",
    apiBaseUrl: "",
    sessionToken: "token",
    user,
    adapter
  });
  assert.equal(removed.wasCurrentDevice, true);
  assert.equal(adapter.state.deleted, 1);
  assert.equal(isPushOptedOut(user), true);
  assert.equal(getStoredCurrentDevice(user), null);

  const callsAfterRemoval = backend.calls.length;
  const passiveSync = await syncPushRegistration({ apiBaseUrl: "", sessionToken: "token", user, adapter });
  assert.equal(passiveSync.status, "opted_out");
  assert.equal(backend.calls.length, callsAfterRemoval);

  const enabled = await enablePushNotifications({ apiBaseUrl: "", sessionToken: "token", user, adapter });
  assert.equal(enabled.status, "registered");
  assert.equal(isPushOptedOut(user), false);
  assert.equal(backend.calls.length, callsAfterRemoval + 1);
});

test("device list, preference updates, foreground subscription, and API error handling work with fake transport", async () => {
  const backend = createFetchRecorder();
  globalThis.fetch = backend.handler;
  const list = await listPushDevices({ apiBaseUrl: "", sessionToken: "token" });
  assert.equal(list.devices.length, 1);
  assert.ok(list.events.some((event) => event.id === "class_reminder"));
  const updated = await updatePushDevicePreferences({
    deviceId: "current-device",
    preferences: { assignment: false },
    apiBaseUrl: "",
    sessionToken: "token"
  });
  assert.equal(updated.preferences.assignment, false);
  assert.equal(backend.calls.at(-1).method, "PATCH");
  assert.deepEqual(backend.calls.at(-1).body, { preferences: { assignment: false } });

  const adapter = createFakeAdapter();
  const received = [];
  const unsubscribe = subscribeToForegroundPush((message) => received.push(message), adapter);
  adapter.state.subscribedHandler({ title: "Hi", body: "There", url: "https://evil.example/phish" });
  assert.equal(received.length, 1);
  assert.equal(received[0].url, "/");
  unsubscribe();
  assert.equal(adapter.state.unsubscribed, true);

  globalThis.fetch = async () => ({
    ok: false,
    status: 401,
    async json() {
      return { ok: false, code: "PUSH_AUTH_REQUIRED", message: "Sign in again." };
    }
  });
  const failed = await syncPushRegistration({ apiBaseUrl: "", sessionToken: "expired", user, adapter });
  assert.equal(failed.status, "auth_required");
});

test("foreground subscription safely handles adapters that resolve their unsubscribe asynchronously", async () => {
  const adapter = createFakeAdapter();
  let cleanupCalled = false;
  const received = [];
  adapter.subscribe = (handler) => Promise.resolve(() => { cleanupCalled = true; });
  const unsubscribe = subscribeToForegroundPush((message) => received.push(message), adapter);
  assert.equal(typeof unsubscribe, "function");
  const unsubscribeAgain = subscribeToForegroundPush((message) => received.push(message), adapter);
  unsubscribe();
  unsubscribeAgain();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(cleanupCalled, true);
  assert.deepEqual(received, []);
});
