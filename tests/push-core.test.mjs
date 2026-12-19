import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  setupPushTestEnvironment
} from "./support/pushTestUtils.mjs";

const testEnv = setupPushTestEnvironment();

const {
  decryptPushToken,
  encryptPushToken,
  hashPushToken,
  isEncryptedPushToken
} = await import("../server/pushCrypto.js");
const {
  getAuthorizationBearer,
  issuePushSessionToken,
  verifyPushSessionToken
} = await import("../server/pushSession.js");
const {
  assertSafePushContent,
  normalizePushPreferences,
  notificationPortalUrl,
  sanitizePushUrl,
  validateDeviceRegistration,
  validatePreferencesRequest
} = await import("../server/pushValidation.js");
const { rateLimit, resetRateLimits } = await import("../server/rateLimit.js");
const {
  findPushAccountForSupabaseUser,
  resolveSupabasePushActor
} = await import("../server/pushAuth.js");
const { resolveFirebaseAdminCredentials } = await import("../server/firebaseAdmin.js");
const { triggerNovuPushEvent } = await import("../server/notifications.js");
const { PUSH_SCHEMA_SQL } = await import("../server/pushSchema.js");

test.after(() => {
  testEnv.cleanupDataFile();
});

test("FCM registration tokens are encrypted, hashed, and tamper-evident", () => {
  process.env.PUSH_TOKEN_ENCRYPTION_KEY = "unit-test-encryption-key";
  const token = "fcm-token-value-0123456789-abcdefghijklmnopqrstuvwxyz";
  const encrypted = encryptPushToken(token);
  assert.equal(isEncryptedPushToken(encrypted), true);
  assert.notEqual(encrypted, token);
  assert.equal(decryptPushToken(encrypted), token);
  assert.equal(hashPushToken(token), hashPushToken(token));
  assert.notEqual(hashPushToken(token), hashPushToken(`${token}-other`));
  assert.throws(() => decryptPushToken(`${encrypted.slice(0, -2)}xx`), /PUSH_TOKEN_DECRYPT_FAILED/);
});

test("the embedded push schema stays in sync with the incremental SQL migration", () => {
  const migration = fs.readFileSync(
    path.resolve(process.cwd(), "server/migrations/20261220_001_create_communication_push.sql"),
    "utf8"
  );
  const normalize = (sql) => sql.replace(/--.*$/gm, "").replace(/\s+/g, " ").trim();
  assert.equal(normalize(PUSH_SCHEMA_SQL), normalize(migration));
});

test("app session tokens round-trip and reject tampering", () => {
  const token = issuePushSessionToken({ id: 42, role: "teacher", full_name: "Test Teacher" });
  const actor = verifyPushSessionToken(token);
  assert.equal(actor.id, 42);
  assert.equal(actor.role, "teacher");
  assert.equal(actor.full_name, "Test Teacher");
  assert.equal(getAuthorizationBearer({ headers: { authorization: `Bearer ${token}` } }), token);
  assert.equal(verifyPushSessionToken(`${token.slice(0, -1)}x`), null);
  assert.equal(verifyPushSessionToken("not-a-token"), null);
  const otherSecret = issuePushSessionToken({ id: 42, role: "teacher", full_name: "Test Teacher" });
  process.env.PUSH_SESSION_SECRET = "another-session-secret";
  assert.equal(verifyPushSessionToken(otherSecret), null);
  process.env.PUSH_SESSION_SECRET = "push-test-session-secret-do-not-use-in-production";
});

test("device registration validation accepts aliases and rejects malformed data", () => {
  const valid = validateDeviceRegistration({
    installationId: "install-12345678",
    fcmToken: "fcm-token-value-0123456789-abcdefghijklmnopqrstuvwxyz",
    platform: "web",
    notificationPermission: "granted",
    preferences: { class_reminder: true, payment_reminder: false }
  });
  assert.equal(valid.installationId, "install-12345678");
  assert.equal(valid.notificationPermission, "granted");
  assert.deepEqual(valid.preferences, { class_reminder: true, payment_reminder: false });
  assert.throws(() => validateDeviceRegistration({ installation_id: "short", fcm_token: "x" }), /installation_id/);
  assert.throws(
    () => validateDeviceRegistration({ installation_id: "install-12345678", fcm_token: "short" }),
    /FCM registration token/
  );
  assert.throws(() => normalizePushPreferences({ unknown_event: true }), /Unknown notification event/);
  assert.throws(() => normalizePushPreferences({ class_reminder: "yes" }), /true or false/);
  assert.throws(() => validatePreferencesRequest({ preferences: {} }), /At least one preference/);
});

test("push payload safety blocks OTPs, passwords, contact data, and unsafe keys", () => {
  const safe = assertSafePushContent({
    title: "Class starts soon",
    body: "Your class starts at Sun, 20 Dec, 10:30 am.",
    data: { event_type: "class_reminder", url: "/Student%20portal", entity_type: "meeting", entity_id: "meet-1" }
  });
  assert.equal(safe.title, "Class starts soon");
  assert.equal(safe.data.url, "/Student%20portal");
  assert.throws(
    () => assertSafePushContent({ title: "Your OTP", body: "Use code 123456", data: {} }),
    /one-time code/
  );
  assert.throws(
    () => assertSafePushContent({ title: "Password reset", body: "Use the reset link", data: {} }),
    /password/
  );
  assert.throws(
    () => assertSafePushContent({ title: "Contact", body: "Call 9876543210", data: {} }),
    /phone number/
  );
  assert.throws(
    () => assertSafePushContent({ title: "Notice", body: "Details", data: { student_email: "x@example.com" } }),
    /not permitted/
  );
  assert.throws(
    () => assertSafePushContent({ title: "Notice", body: "Details", data: { entity_id: { nested: true } } }),
    /must be a scalar/
  );
  assert.equal(sanitizePushUrl("https://evil.example/steal"), "/");
  assert.equal(sanitizePushUrl("//evil.example/steal"), "/");
  assert.equal(sanitizePushUrl("/Student%20portal?open=push-approvals"), "/Student%20portal?open=push-approvals");
  assert.equal(notificationPortalUrl("teacher"), "/Teacher%20portal");
});

test("rate limiter enforces per-key windows and can be reset", () => {
  resetRateLimits();
  const first = rateLimit({ key: "test:rate", limit: 2, windowMs: 60000, now: 1_000_000 });
  const second = rateLimit({ key: "test:rate", limit: 2, windowMs: 60000, now: 1000 });
  const third = rateLimit({ key: "test:rate", limit: 2, windowMs: 60000, now: 1000 });
  assert.equal(first.allowed, true);
  assert.equal(second.allowed, true);
  assert.equal(third.allowed, false);
  assert.ok(third.retryAfterMs > 0);
  resetRateLimits();
  assert.equal(rateLimit({ key: "test:rate", limit: 1, windowMs: 60000, now: 2000 }).allowed, true);
});

test("Supabase access tokens map to existing local accounts and preserve role ambiguity safety", async () => {
  const accounts = [
    { id: 1, role: "student", full_name: "Student One", email: "shared@example.com", phone: "+919876543210" },
    { id: 2, role: "teacher", full_name: "Teacher Two", email: "shared@example.com", phone: "9876500000" }
  ];
  const mappedStudent = findPushAccountForSupabaseUser(
    { email: "shared@example.com", app_metadata: { crablearn_role: "student" } },
    accounts
  );
  assert.deepEqual(mappedStudent, {
    id: 1,
    user_id: 1,
    role: "student",
    full_name: "Student One",
    email: "shared@example.com",
    phone: "+919876543210",
    auth_provider: "supabase"
  });
  assert.equal(
    findPushAccountForSupabaseUser({ phone: "9876543210" }, [accounts[0]])?.id,
    1
  );
  assert.equal(findPushAccountForSupabaseUser({ email: "shared@example.com" }, accounts), null);
  assert.equal(findPushAccountForSupabaseUser({ email: "missing@example.com" }, accounts), null);
  let requestedUrl = "";
  let requestedHeaders = null;
  const actor = await resolveSupabasePushActor("supabase-access-token", {
    env: { SUPABASE_URL: "https://example.supabase.co/", SUPABASE_ANON_KEY: "anon-key" },
    accounts,
    fetchImpl: async (url, options) => {
      requestedUrl = url;
      requestedHeaders = options.headers;
      return {
        ok: true,
        async json() {
          return { user: { id: "uuid", email: "shared@example.com", app_metadata: { crablearn_role: "student" } } };
        }
      };
    }
  });
  assert.equal(requestedUrl, "https://example.supabase.co/auth/v1/user");
  assert.equal(requestedHeaders.apikey, "anon-key");
  assert.equal(requestedHeaders.Authorization, "Bearer supabase-access-token");
  assert.equal(actor.id, 1);
  assert.equal(actor.role, "student");
});

test("Firebase Admin credential resolution supports JSON, base64, and split env variables", () => {
  const serviceAccount = {
    project_id: "demo-project",
    client_email: "firebase@demo-project.iam.gserviceaccount.com",
    private_key: "-----BEGIN PRIVATE KEY-----\\nabc\\n-----END PRIVATE KEY-----\\n"
  };
  const fromJson = resolveFirebaseAdminCredentials({
    FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify(serviceAccount)
  });
  assert.equal(fromJson.project_id, "demo-project");
  assert.match(fromJson.private_key, /BEGIN PRIVATE KEY/);
  const encoded = Buffer.from(JSON.stringify(serviceAccount)).toString("base64");
  const fromBase64 = resolveFirebaseAdminCredentials({
    FIREBASE_SERVICE_ACCOUNT_JSON_BASE64: encoded
  });
  assert.equal(fromBase64.client_email, serviceAccount.client_email);
  const fromParts = resolveFirebaseAdminCredentials({
    FIREBASE_PROJECT_ID: "parts-project",
    FIREBASE_CLIENT_EMAIL: "firebase@parts.iam.gserviceaccount.com",
    FIREBASE_PRIVATE_KEY: "-----BEGIN PRIVATE KEY-----\\nxyz\\n-----END PRIVATE KEY-----"
  });
  assert.equal(fromParts.project_id, "parts-project");
  assert.equal(resolveFirebaseAdminCredentials({}), null);
});

test("Novu push-event bridge reuses workflow trigger with a dedupe transaction id", async () => {
  const originalFetch = globalThis.fetch;
  const previous = {
    NOVU_API_KEY: process.env.NOVU_API_KEY,
    NOVU_API_URL: process.env.NOVU_API_URL,
    NOVU_ASSIGNMENT_WORKFLOW: process.env.NOVU_ASSIGNMENT_WORKFLOW
  };
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options, body: JSON.parse(options.body) });
    return { ok: true, async text() { return ""; } };
  };
  process.env.NOVU_API_KEY = "novu-test-key";
  process.env.NOVU_API_URL = "https://novu.test";
  process.env.NOVU_ASSIGNMENT_WORKFLOW = "assignment-flow";
  try {
    const result = await triggerNovuPushEvent({
      eventType: "assignment",
      recipient: { id: 7, role: "student", full_name: "Test Student", email: "student@example.com" },
      notification: {
        id: "notification-1",
        title: "New learning pair",
        body: "A new pairing was added.",
        dedupe_key: "assignment:123:student:7",
        data: { event_type: "assignment", url: "/Student%20portal" }
      }
    });
    assert.equal(result.status, "queued");
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, "https://novu.test/v1/events/trigger");
    assert.equal(calls[0].options.headers.Authorization, "ApiKey novu-test-key");
    assert.equal(calls[0].body.name, "assignment-flow");
    assert.equal(calls[0].body.transactionId, "assignment:123:student:7");
    assert.equal(calls[0].body.payload.eventType, "assignment");
  } finally {
    globalThis.fetch = originalFetch;
    process.env.NOVU_API_KEY = previous.NOVU_API_KEY;
    if (previous.NOVU_API_URL === undefined) delete process.env.NOVU_API_URL;
    else process.env.NOVU_API_URL = previous.NOVU_API_URL;
    if (previous.NOVU_ASSIGNMENT_WORKFLOW === undefined) delete process.env.NOVU_ASSIGNMENT_WORKFLOW;
    else process.env.NOVU_ASSIGNMENT_WORKFLOW = previous.NOVU_ASSIGNMENT_WORKFLOW;
  }
});
