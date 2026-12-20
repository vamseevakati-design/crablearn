import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import test from "node:test";
import request from "supertest";
import { assertLocalDatabase, configurePushTestEnvironment, prepareTestDataFile } from "./support/pushTestUtils.mjs";

configurePushTestEnvironment();
process.env.VERCEL = "1";
if (!process.env.DATABASE_URL && !process.env.POSTGRES_URL) {
  const host = process.env.PGHOST || "127.0.0.1";
  const port = process.env.PGPORT || "5432";
  const user = process.env.PGUSER || "crablearn";
  const password = process.env.PGPASSWORD || "crablearn123";
  const database = process.env.PGDATABASE || "crablearn";
  process.env.DATABASE_URL = `postgresql://${encodeURIComponent(user)}:${encodeURIComponent(password)}@${host}:${port}/${database}`;
}
assertLocalDatabase();

const cleanupDataFile = prepareTestDataFile();
const dataPath = process.env.CRABLEARN_DATA_PATH;
const data = JSON.parse(fs.readFileSync(dataPath, "utf8"));
const runId = crypto.randomUUID().slice(0, 8);
const digest = crypto.createHash("sha256").update(runId).digest("hex");
const phoneSuffix = String(BigInt(`0x${digest.slice(0, 12)}`) % 900000000n + 100000000n);
const uniquePhone = (index) => `9${String((Number(phoneSuffix) + index) % 1000000000).padStart(9, "0")}`;
const teacherEmail = `zero-cost-auth-${runId}@example.test`;
let nextId = Math.max(
  ...([...(data.students || []), ...(data.educators || []), ...(data.staff_accounts || [])]
    .map((account) => Number(account.id))
    .filter(Number.isFinite)),
  Number(data.nextId) || 1,
  100
) + 1;
const teacher = {
  id: nextId++,
  full_name: `Zero Cost Teacher ${runId}`,
  first_name: "Zero",
  last_name: `Cost ${runId}`,
  phone: uniquePhone(1),
  email: teacherEmail,
  password: "ZeroCostOld!123",
  role: "teacher",
  status: "approved",
  qualification: "B.Ed",
  specialization: "Mathematics",
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString()
};
data.educators = [...(data.educators || []), teacher];
data.nextId = nextId;
fs.writeFileSync(dataPath, JSON.stringify(data, null, 2));

const { default: app } = await import("../server/index.js");
const { getDb, closeDb } = await import("../server/db.js");
const { ensureAuthSchema, queryAuthDatabase, closeAuthDb } = await import("../server/authDb.js");
const { setFirebaseTokenVerifierForTests, resetFirebaseAdminForTests } = await import("../server/firebaseAdmin.js");
const { generateTotpCode } = await import("../server/totp.js");
const { verifyPushSessionToken } = await import("../server/pushSession.js");

function authHeader(token) {
  return { Authorization: `Bearer ${token}` };
}

function login(extra = {}) {
  return request(app).post("/api/auth/login").send({
    identifier: teacher.phone,
    password: teacher.password,
    role: "teacher",
    ...extra
  });
}

test.before(async () => {
  await getDb();
  await ensureAuthSchema();
});

test.after(async () => {
  try {
    await queryAuthDatabase("DELETE FROM account_totp WHERE email = $1", [teacherEmail]);
  } finally {
    resetFirebaseAdminForTests();
    closeAuthDb();
    closeDb();
    cleanupDataFile();
  }
});

test("session tokens carry the verified account source and email for security operations", async () => {
  const response = await login();
  assert.equal(response.status, 200);
  assert.equal(response.body.ok, true);
  const actor = verifyPushSessionToken(response.body.sessionToken);
  assert.ok(actor);
  assert.equal(actor.role, "teacher");
  assert.equal(actor.accountSource, "local");
  assert.equal(actor.email, teacherEmail);
  assert.equal(actor.loginProvider, "password");
});

test("security endpoints require a signed-in student or educator session", async () => {
  const missing = await request(app).get("/api/auth/security");
  assert.equal(missing.status, 401);
  const invalid = await request(app).get("/api/auth/security").set(authHeader("not-a-token"));
  assert.equal(invalid.status, 401);
  assert.equal(invalid.body.code, "SESSION_REQUIRED");
});

test("authenticator app enrollment issues a QR code and cannot be confirmed with a bad code", async () => {
  const loginResponse = await login();
  const token = loginResponse.body.sessionToken;

  const before = await request(app).get("/api/auth/security").set(authHeader(token));
  assert.equal(before.status, 200);
  assert.equal(before.body.totpEnabled, false);
  assert.equal(before.body.email, teacherEmail);

  const start = await request(app).post("/api/auth/totp/setup/start").set(authHeader(token)).send({});
  assert.equal(start.status, 200);
  assert.equal(start.body.ok, true);
  assert.match(start.body.secret, /^[A-Z2-7]{16,}$/);
  assert.match(start.body.otpauthUri, /^otpauth:\/\/totp\/CrabLearn%3A/);
  assert.match(start.body.otpauthUri, /issuer=CrabLearn/);
  assert.match(start.body.qrDataUrl, /^data:image\/png;base64,/);

  const invalid = await request(app).post("/api/auth/totp/setup/confirm").set(authHeader(token)).send({ code: "000000" });
  assert.equal(invalid.status, 400);
  assert.equal(invalid.body.code, "TOTP_INVALID");
  assert.equal((await request(app).get("/api/auth/security").set(authHeader(token))).body.totpEnabled, false);

  const code = generateTotpCode(start.body.secret);
  const confirmed = await request(app).post("/api/auth/totp/setup/confirm").set(authHeader(token)).send({ code });
  assert.equal(confirmed.status, 200);
  assert.equal(confirmed.body.ok, true);
  const after = await request(app).get("/api/auth/security").set(authHeader(token));
  assert.equal(after.status, 200);
  assert.equal(after.body.totpEnabled, true);

  const cleanupDisable = await request(app).post("/api/auth/totp/disable").set(authHeader(token)).send({ code: generateTotpCode(start.body.secret) });
  assert.equal(cleanupDisable.status, 200);
});

test("enabled authenticator app requires a valid TOTP at password login and can be turned off", async () => {
  const tokenResponse = await login();
  const token = tokenResponse.body.sessionToken;
  const start = await request(app).post("/api/auth/totp/setup/start").set(authHeader(token)).send({});
  assert.equal(start.status, 200);
  const secret = start.body.secret;
  const enable = await request(app).post("/api/auth/totp/setup/confirm").set(authHeader(token)).send({ code: generateTotpCode(secret) });
  assert.equal(enable.status, 200);

  const passwordOnly = await login();
  assert.equal(passwordOnly.status, 401);
  assert.equal(passwordOnly.body.code, "TOTP_REQUIRED");
  assert.equal(passwordOnly.body.sessionToken, undefined);

  const validCode = generateTotpCode(secret);
  const wrongCode = validCode === "000000" ? "111111" : "000000";
  const wrong = await login({ totpCode: wrongCode });
  assert.equal(wrong.status, 401);
  assert.equal(wrong.body.code, "TOTP_INVALID");

  const valid = await login({ totpCode: generateTotpCode(secret) });
  assert.equal(valid.status, 200);
  assert.equal(valid.body.ok, true);
  assert.ok(valid.body.sessionToken);

  const disable = await request(app).post("/api/auth/totp/disable").set(authHeader(token)).send({ code: generateTotpCode(secret) });
  assert.equal(disable.status, 200);
  assert.equal((await request(app).get("/api/auth/security").set(authHeader(token))).body.totpEnabled, false);
  const passwordAfterDisable = await login();
  assert.equal(passwordAfterDisable.status, 200);
});

test("Google Sign-In accepts only verified google.com tokens that match an approved account email", async () => {
  resetFirebaseAdminForTests();
  let nextClaims = null;
  setFirebaseTokenVerifierForTests(async (credential) => {
    if (credential === "expired-or-bad") {
      throw Object.assign(new Error("Firebase ID token has expired"), { code: "auth/id-token-expired" });
    }
    if (!nextClaims) {
      throw new Error("No test claims configured");
    }
    return nextClaims;
  });

  nextClaims = {
    uid: "google-test-uid",
    email: teacherEmail,
    email_verified: true,
    firebase: { sign_in_provider: "google.com" }
  };
  const valid = await request(app).post("/api/auth/google").send({ credential: "google-id-token", role: "teacher" });
  assert.equal(valid.status, 200);
  assert.equal(valid.body.ok, true);
  assert.equal(valid.body.student.email, teacherEmail);
  const actor = verifyPushSessionToken(valid.body.sessionToken);
  assert.equal(actor.accountSource, "local");
  assert.equal(actor.loginProvider, "google");
  assert.equal(actor.email, teacherEmail);

  const security = await request(app).get("/api/auth/security").set(authHeader(valid.body.sessionToken));
  assert.equal(security.status, 200);
  assert.equal(security.body.email, teacherEmail);

  nextClaims = { ...nextClaims, firebase: { sign_in_provider: "password" } };
  const wrongProvider = await request(app).post("/api/auth/google").send({ credential: "google-id-token", role: "teacher" });
  assert.equal(wrongProvider.status, 401);
  assert.equal(wrongProvider.body.code, "GOOGLE_PROVIDER_REQUIRED");

  nextClaims = { ...nextClaims, firebase: { sign_in_provider: "google.com" }, email_verified: false };
  const unverified = await request(app).post("/api/auth/google").send({ credential: "google-id-token", role: "teacher" });
  assert.equal(unverified.status, 403);
  assert.equal(unverified.body.code, "GOOGLE_EMAIL_UNVERIFIED");

  nextClaims = { ...nextClaims, email_verified: true, email: `nobody-${runId}@example.test` };
  const unknownAccount = await request(app).post("/api/auth/google").send({ credential: "google-id-token", role: "teacher" });
  assert.equal(unknownAccount.status, 404);
  assert.equal(unknownAccount.body.code, "GOOGLE_ACCOUNT_NOT_FOUND");

  nextClaims = { ...nextClaims, email: teacherEmail, email_verified: true };
  const wrongRole = await request(app).post("/api/auth/google").send({ credential: "google-id-token", role: "student" });
  assert.equal(wrongRole.status, 404);

  const invalidToken = await request(app).post("/api/auth/google").send({ credential: "expired-or-bad", role: "teacher" });
  assert.equal(invalidToken.status, 401);
  assert.equal(invalidToken.body.code, "GOOGLE_AUTH_FAILED");
});
