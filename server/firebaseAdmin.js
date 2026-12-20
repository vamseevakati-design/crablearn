import fs from "node:fs";

let messagingInstance = null;
let initializingPromise = null;
let testMessaging = null;
let testTokenVerifier = null;

function firebaseError(code, message) {
  const error = new Error(message || code);
  error.code = code;
  return error;
}

function decodeBase64Json(value) {
  const text = Buffer.from(String(value || "").trim(), "base64").toString("utf8");
  return JSON.parse(text);
}

function normalizeServiceAccount(value) {
  if (!value || typeof value !== "object") {
    return null;
  }
  const projectId = String(value.project_id || value.projectId || "").trim();
  const clientEmail = String(value.client_email || value.clientEmail || "").trim();
  const privateKey = String(value.private_key || value.privateKey || "").replace(/\\n/g, "\n").trim();
  if (!projectId || !clientEmail || !privateKey) {
    return null;
  }
  return { project_id: projectId, client_email: clientEmail, private_key: privateKey };
}

export function resolveFirebaseAdminCredentials(env = process.env) {
  if (env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    try {
      const raw = String(env.FIREBASE_SERVICE_ACCOUNT_JSON || "").trim();
      const parsed = raw.startsWith("{") ? JSON.parse(raw) : decodeBase64Json(raw);
      const normalized = normalizeServiceAccount(parsed);
      if (normalized) {
        return normalized;
      }
    } catch (_error) {
      // Fall through to the other credential shapes.
    }
  }
  if (env.FIREBASE_SERVICE_ACCOUNT_JSON_BASE64) {
    try {
      const normalized = normalizeServiceAccount(decodeBase64Json(env.FIREBASE_SERVICE_ACCOUNT_JSON_BASE64));
      if (normalized) {
        return normalized;
      }
    } catch (_error) {
      // Fall through.
    }
  }
  if (env.FIREBASE_SERVICE_ACCOUNT_PATH) {
    try {
      const parsed = JSON.parse(fs.readFileSync(String(env.FIREBASE_SERVICE_ACCOUNT_PATH), "utf8"));
      const normalized = normalizeServiceAccount(parsed);
      if (normalized) {
        return normalized;
      }
    } catch (_error) {
      // Fall through.
    }
  }
  const projectId = String(env.FIREBASE_PROJECT_ID || "").trim();
  const clientEmail = String(env.FIREBASE_CLIENT_EMAIL || "").trim();
  const privateKey = String(env.FIREBASE_PRIVATE_KEY || "").replace(/\\n/g, "\n").trim();
  if (projectId && clientEmail && privateKey) {
    return { project_id: projectId, client_email: clientEmail, private_key: privateKey };
  }
  if (env.GOOGLE_APPLICATION_CREDENTIALS || env.FIREBASE_USE_APPLICATION_DEFAULT === "1") {
    return { applicationDefault: true, project_id: projectId || undefined };
  }
  return null;
}

export function isFirebaseAdminConfigured(env = process.env) {
  return Boolean(testMessaging || resolveFirebaseAdminCredentials(env));
}

export function setFirebaseMessagingForTests(adapter) {
  testMessaging = adapter || null;
  messagingInstance = null;
}

export function setFirebaseTokenVerifierForTests(verifier) {
  testTokenVerifier = typeof verifier === "function" ? verifier : null;
}

export function resetFirebaseAdminForTests() {
  testMessaging = null;
  messagingInstance = null;
  initializingPromise = null;
  testTokenVerifier = null;
}

async function initializeFirebaseMessaging() {
  if (messagingInstance) {
    return messagingInstance;
  }
  if (initializingPromise) {
    return initializingPromise;
  }
  const credentials = resolveFirebaseAdminCredentials();
  if (!credentials) {
    throw firebaseError(
      "FCM_NOT_CONFIGURED",
      "Firebase Admin credentials are not configured. Set FIREBASE_SERVICE_ACCOUNT_JSON(_BASE64) or FIREBASE_PROJECT_ID/FIREBASE_CLIENT_EMAIL/FIREBASE_PRIVATE_KEY."
    );
  }
  initializingPromise = (async () => {
    try {
      const appModule = await import("firebase-admin/app");
      const messagingModule = await import("firebase-admin/messaging");
      const apps = appModule.getApps();
      let app;
      if (apps.length) {
        app = apps[0];
      } else if (credentials.applicationDefault) {
        app = appModule.initializeApp(credentials.project_id ? { projectId: credentials.project_id } : undefined);
      } else {
        app = appModule.initializeApp({
          credential: appModule.cert(credentials),
          projectId: credentials.project_id
        });
      }
      messagingInstance = messagingModule.getMessaging(app);
      return messagingInstance;
    } catch (error) {
      const wrapped = firebaseError("FCM_INIT_FAILED", "Firebase Admin SDK could not be initialized. Check the service-account environment variables.");
      wrapped.cause = error;
      throw wrapped;
    } finally {
      initializingPromise = null;
    }
  })();
  return initializingPromise;
}

export async function getFirebaseMessaging() {
  if (testMessaging) {
    return testMessaging;
  }
  return initializeFirebaseMessaging();
}

export async function verifyFirebaseIdToken(idToken) {
  const token = String(idToken || "").trim();
  if (!token) {
    throw firebaseError("GOOGLE_TOKEN_MISSING", "A Google sign-in credential is required.");
  }
  if (testTokenVerifier) {
    return testTokenVerifier(token);
  }
  const credentials = resolveFirebaseAdminCredentials();
  if (!credentials) {
    throw firebaseError(
      "GOOGLE_AUTH_NOT_CONFIGURED",
      "Firebase Admin credentials are not configured, so Google Sign-In cannot be verified."
    );
  }
  const appModule = await import("firebase-admin/app");
  const authModule = await import("firebase-admin/auth");
  const apps = appModule.getApps();
  const app = apps.length
    ? apps[0]
    : credentials.applicationDefault
      ? appModule.initializeApp(credentials.project_id ? { projectId: credentials.project_id } : undefined)
      : appModule.initializeApp({
        credential: appModule.cert(credentials),
        projectId: credentials.project_id
      });
  const auth = authModule.getAuth(app);
  return auth.verifyIdToken(token);
}
