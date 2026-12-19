import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";

const source = fs.readFileSync(path.resolve(process.cwd(), "public/firebase-messaging-sw.js"), "utf8");

function encodeConfig(config) {
  return Buffer.from(JSON.stringify(config)).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function loadServiceWorker({
  config = {
    apiKey: "public-api-key",
    authDomain: "demo.firebaseapp.com",
    projectId: "demo-project",
    messagingSenderId: "1234567890",
    appId: "1:1234567890:web:abcdef"
  },
  windowClients = [],
  includeConfig = true
} = {}) {
  const listeners = {};
  const notifications = [];
  const openedWindows = [];
  const firebaseConfigs = [];
  const importedScripts = [];
  let backgroundHandler = null;
  const clients = {
    matchAll: async () => windowClients,
    openWindow: async (url) => {
      openedWindows.push(url);
      return { url };
    },
    claim: async () => {}
  };
  const self = {
    location: {
      href: `https://app.example/firebase-messaging-sw.js${includeConfig ? `?config=${encodeConfig(config)}` : ""}`,
      origin: "https://app.example"
    },
    registration: {
      showNotification: async (title, options) => {
        notifications.push({ title, options });
      }
    },
    clients,
    skipWaiting: () => {},
    addEventListener: (type, handler) => {
      listeners[type] = handler;
    }
  };
  const firebase = {
    initializeApp(initializedConfig) {
      firebaseConfigs.push(initializedConfig);
    },
    messaging() {
      return {
        onBackgroundMessage(handler) {
          backgroundHandler = handler;
        }
      };
    }
  };
  const sandbox = {
    self,
    clients,
    firebase,
    importScripts: (...urls) => {
      importedScripts.push(...urls);
    },
    console: { warn() {}, log() {}, error() {} },
    URL,
    TextDecoder,
    atob,
    Uint8Array,
    setTimeout,
    clearTimeout
  };
  vm.runInNewContext(source, sandbox, { filename: "firebase-messaging-sw.js" });
  return {
    listeners,
    notifications,
    openedWindows,
    firebaseConfigs,
    importedScripts,
    backgroundHandler,
    clients
  };
}

test("service worker loads compat SDKs and displays safe background notifications", async () => {
  const sw = loadServiceWorker();
  assert.equal(sw.firebaseConfigs.length, 1);
  assert.equal(sw.firebaseConfigs[0].projectId, "demo-project");
  assert.equal(sw.importedScripts.length, 2);
  assert.ok(sw.importedScripts.every((url) => url.includes("firebasejs/13.5.1")));
  assert.equal(typeof sw.backgroundHandler, "function");

  await sw.backgroundHandler({
    data: {
      title: "Class starts soon",
      body: "Your class starts at 10:30 am.",
      url: "/Student%20portal?open=class",
      event_type: "class_reminder",
      notification_id: "notification-1",
      tag: "class-1"
    }
  });
  assert.equal(sw.notifications.length, 1);
  const notification = sw.notifications[0];
  assert.equal(notification.title, "Class starts soon");
  assert.equal(notification.options.body, "Your class starts at 10:30 am.");
  assert.equal(notification.options.icon, "/push-icon-192.png");
  assert.equal(notification.options.badge, "/push-badge-96.png");
  assert.equal(notification.options.tag, "class-1");
  assert.equal(notification.options.data.url, "/Student%20portal?open=class");
  assert.equal(notification.options.data.eventType, "class_reminder");
  assert.equal(notification.options.data.notificationId, "notification-1");

  await sw.backgroundHandler({
    data: {
      title: "Suspicious",
      body: "Should not navigate externally",
      url: "https://evil.example/phish"
    }
  });
  assert.equal(sw.notifications.length, 2);
  assert.equal(sw.notifications[1].options.data.url, "/");

  await sw.backgroundHandler({
    notification: { title: "SDK-managed notification" }
  });
  assert.equal(sw.notifications.length, 2);
});

test("notification clicks focus and navigate an existing CrabLearn window", async () => {
  const events = [];
  const client = {
    url: "https://app.example/Student%20portal",
    focus: async () => { events.push("focus"); },
    navigate: async (url) => { events.push(`navigate:${url}`); }
  };
  const sw = loadServiceWorker({ windowClients: [client] });
  let closeCalled = false;
  let waitPromise = null;
  const event = {
    notification: {
      data: { url: "/Teacher%20portal" },
      close() { closeCalled = true; }
    },
    waitUntil(promise) { waitPromise = promise; }
  };
  sw.listeners.notificationclick(event);
  assert.equal(closeCalled, true);
  await waitPromise;
  assert.deepEqual(events, ["focus", "navigate:/Teacher%20portal"]);
  assert.equal(sw.openedWindows.length, 0);
});

test("notification clicks open a new window with an internal URL when no window is open", async () => {
  const sw = loadServiceWorker({ windowClients: [] });
  let waitPromise = null;
  const event = {
    notification: {
      data: { url: "/Student%20portal?open=class" },
      close() {}
    },
    waitUntil(promise) { waitPromise = promise; }
  };
  sw.listeners.notificationclick(event);
  await waitPromise;
  assert.deepEqual(sw.openedWindows, ["https://app.example/Student%20portal?open=class"]);

  let maliciousWait = null;
  const malicious = {
    notification: {
      data: { url: "https://evil.example/phish" },
      close() {}
    },
    waitUntil(promise) { maliciousWait = promise; }
  };
  sw.listeners.notificationclick(malicious);
  await maliciousWait;
  assert.equal(sw.openedWindows.at(-1), "https://app.example/");
});

test("service worker stays inert when the public Firebase configuration is missing", () => {
  const sw = loadServiceWorker({ includeConfig: false });
  assert.equal(sw.firebaseConfigs.length, 0);
  assert.equal(sw.importedScripts.length, 0);
  assert.equal(sw.backgroundHandler, null);
  assert.equal(typeof sw.listeners.notificationclick, "function");
});
