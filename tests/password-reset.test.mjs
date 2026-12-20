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

// Use a deterministic mock for Twilio; the test suite must never send real SMS.
process.env.SMS_PROVIDER = "twilio";
process.env.TWILIO_ACCOUNT_SID = "ACpasswordresettest";
process.env.TWILIO_AUTH_TOKEN = "password-reset-test-token";
process.env.TWILIO_FROM_NUMBER = "+15005550006";
process.env.PASSWORD_OTP_SECRET = "password-reset-test-otp-secret";
process.env.PASSWORD_OTP_TTL_MINUTES = "10";
process.env.PASSWORD_OTP_MAX_ATTEMPTS = "5";

const cleanupDataFile = prepareTestDataFile();
const dataPath = process.env.CRABLEARN_DATA_PATH;
const data = JSON.parse(fs.readFileSync(dataPath, "utf8"));
const admin = [...(data.staff_accounts || []), ...(data.students || []), ...(data.educators || [])]
  .find((account) => String(account.role || "").toLowerCase() === "admin" && account.phone && account.password);
assert.ok(admin, "a local admin account is required for password-reset tests");
const adminIdentifier = admin.phone || admin.email || admin.full_name;
const adminPassword = admin.password;

const runId = crypto.randomUUID().slice(0, 8);
const digest = crypto.createHash("sha256").update(runId).digest("hex");
const phoneSuffix = String(BigInt(`0x${digest.slice(0, 12)}`) % 900000000n + 100000000n);
const uniquePhone = (index) => `9${String((Number(phoneSuffix) + index) % 1000000000).padStart(9, "0")}`;
const emailFor = (label) => `pw-reset-${runId}-${label}@example.test`;

let nextId = Math.max(
  ...([...(data.students || []), ...(data.educators || []), ...(data.staff_accounts || [])]
    .map((account) => Number(account.id))
    .filter(Number.isFinite)),
  Number(data.nextId) || 1,
  100
) + 1;

function makeLocalTeacher(label, index) {
  return {
    id: nextId++,
    full_name: `PW Reset Local ${label} ${runId}`,
    first_name: "PW",
    last_name: `Reset ${label} ${runId}`,
    phone: uniquePhone(index),
    email: emailFor(`local-${label}`),
    password: "LocalOldPass!123",
    role: "teacher",
    status: "approved",
    qualification: "B.Ed",
    specialization: "Mathematics",
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };
}

const localTeacherA = makeLocalTeacher("A", 1);
const localTeacherB = makeLocalTeacher("B", 2);
const localTeacherC = makeLocalTeacher("C", 4);
data.educators = [...(data.educators || []), localTeacherA, localTeacherB, localTeacherC];
data.nextId = nextId;
fs.writeFileSync(dataPath, JSON.stringify(data, null, 2));

const { default: app } = await import("../server/index.js");
const { setSmsFetchForTests, resetSmsFetchForTests } = await import("../server/smsProvider.js");
const { resetRateLimits } = await import("../server/rateLimit.js");
const { closeDb, getDb } = await import("../server/db.js");
const {
  ensureAuthSchema,
  queryAuthDatabase,
  authenticateAccount,
  closeAuthDb
} = await import("../server/authDb.js");
const { ensureAccountsSchema, closeAccountsDb } = await import("../server/accountsDb.js");

const smsCalls = [];
let smsShouldFail = false;
setSmsFetchForTests(async (url, options = {}) => {
  const params = new URLSearchParams(String(options?.body || ""));
  const body = params.get("Body") || "";
  smsCalls.push({ url: String(url), to: params.get("To"), body });
  if (smsShouldFail) {
    return new Response(JSON.stringify({ code: 21211, message: "Simulated SMS rejection" }), {
      status: 400,
      headers: { "content-type": "application/json" }
    });
  }
  const sid = `SM${crypto.randomUUID().replace(/-/g, "").slice(0, 30)}`;
  return new Response(JSON.stringify({ sid, status: "queued" }), {
    status: 201,
    headers: { "content-type": "application/json" }
  });
});

const dbTeacherEmail = emailFor("postgres");
const dbTeacherPhone = uniquePhone(3);
const dbTeacherOldPassword = "DbOldPass!123";
let dbTeacherId = null;

function otpFromCall(call) {
  return call?.body.match(/verification code: (\d{6})/)?.[1] || "";
}

function readDataFile() {
  return JSON.parse(fs.readFileSync(dataPath, "utf8"));
}

function storedRequest(requestId) {
  return (readDataFile().password_change_requests || []).find((item) => String(item.id) === String(requestId));
}

function adminPost(path, extra = {}) {
  return request(app).post(path).send({ adminIdentifier, adminPassword, ...extra });
}

function login(identifier, password, role = "teacher") {
  return request(app).post("/api/auth/login").send({ identifier, password, role });
}

test.before(async () => {
  await getDb();
  await ensureAuthSchema();
  await ensureAccountsSchema();
  const inserted = await queryAuthDatabase(
    `INSERT INTO educators (full_name, first_name, last_name, phone, email, password, qualification, specialization, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'approved')
     RETURNING *`,
    [`DB PW Reset ${runId}`, "DB", `PW Reset ${runId}`, dbTeacherPhone, dbTeacherEmail, dbTeacherOldPassword, "M.Sc", "Physics"]
  );
  dbTeacherId = inserted.rows[0].educator_id ?? inserted.rows[0].id;
});

test.beforeEach(() => {
  resetRateLimits();
  smsCalls.length = 0;
  smsShouldFail = false;
});

test.after(async () => {
  try {
    if (dbTeacherId) {
      await queryAuthDatabase("DELETE FROM educators WHERE educator_id = $1", [dbTeacherId]);
    }
  } finally {
    resetSmsFetchForTests();
    closeAuthDb();
    closeDb();
    await closeAccountsDb();
    cleanupDataFile();
  }
});

test("password change fails honestly and creates no pending request when SMS is not configured", async () => {
  const savedEnv = {
    SMS_PROVIDER: process.env.SMS_PROVIDER,
    TWILIO_ACCOUNT_SID: process.env.TWILIO_ACCOUNT_SID,
    TWILIO_AUTH_TOKEN: process.env.TWILIO_AUTH_TOKEN,
    TWILIO_FROM_NUMBER: process.env.TWILIO_FROM_NUMBER,
    TWILIO_MESSAGING_SERVICE_SID: process.env.TWILIO_MESSAGING_SERVICE_SID
  };
  delete process.env.SMS_PROVIDER;
  delete process.env.TWILIO_ACCOUNT_SID;
  delete process.env.TWILIO_AUTH_TOKEN;
  delete process.env.TWILIO_FROM_NUMBER;
  delete process.env.TWILIO_MESSAGING_SERVICE_SID;
  try {
    const response = await request(app).post("/api/auth/change-password").send({
      identifier: localTeacherA.phone,
      newPassword: "NeverApplied!123",
      role: "teacher"
    });
    assert.equal(response.status, 503);
    assert.equal(response.body.ok, false);
    assert.equal(response.body.code, "SMS_NOT_CONFIGURED");
    assert.equal(smsCalls.length, 0);
    const pending = (readDataFile().password_change_requests || []).filter((item) => (
      item.student_phone === localTeacherA.phone && item.status === "pending"
    ));
    assert.equal(pending.length, 0, "no fake pending request may be created when the SMS cannot be sent");
  } finally {
    for (const [name, value] of Object.entries(savedEnv)) {
      if (value === undefined) {
        delete process.env[name];
      } else {
        process.env[name] = value;
      }
    }
  }
});

test("local account: OTP request stays pending until admin approval; resend invalidates the old code; password changes only after OTP verification", async () => {
  const oldPassword = localTeacherA.password;
  const newPassword = "LocalNewPass!456";
  const started = await request(app).post("/api/auth/change-password").send({
    identifier: localTeacherA.phone,
    newPassword,
    role: "teacher"
  });
  assert.equal(started.status, 202);
  assert.equal(started.body.ok, true);
  assert.equal(started.body.pending, true);
  assert.equal(started.body.approvalRequired, true);
  assert.match(started.body.message, /pending supervisor approval/i);
  assert.match(started.body.message, /••••••/);
  const requestId = String(started.body.requestId || "");
  assert.match(requestId, /^[0-9a-f-]{36}$/i, "new password requests should use unguessable IDs");
  assert.equal(smsCalls.length, 1);
  assert.equal(smsCalls[0].to, `+91${localTeacherA.phone}`);
  const otp1 = otpFromCall(smsCalls[0]);
  assert.match(otp1, /^\d{6}$/);

  const stored = storedRequest(requestId);
  assert.equal(stored.status, "pending");
  assert.equal(stored.account_source, "local");
  assert.equal(stored.student_id, localTeacherA.id);
  assert.equal(stored.delivery_status, "sent");
  assert.equal(stored.delivery_provider, "twilio");
  assert.equal(stored.new_password, undefined, "the new password must not be stored before verification");
  assert.ok(stored.otp_hash);
  assert.notEqual(stored.otp_hash, otp1, "OTP must be stored as a hash, not plaintext");

  const adminList = await adminPost("/api/admin/users/list");
  assert.equal(adminList.status, 200);
  const listed = (adminList.body.passwordChangeRequests || []).find((item) => String(item.id) === requestId);
  assert.ok(listed, "admin request desk should receive the pending password request");
  assert.equal(listed.status, "pending");
  assert.equal(listed.otp_hash, undefined);
  assert.equal(listed.new_password, undefined);
  assert.equal(listed.delivery_status, "sent");

  const earlyCompletion = await request(app).post("/api/auth/change-password/complete").send({
    requestId,
    otp: otp1,
    newPassword
  });
  assert.equal(earlyCompletion.status, 403);
  assert.equal(earlyCompletion.body.code, "REQUEST_NOT_APPROVED");
  assert.equal((await login(localTeacherA.phone, newPassword)).status, 401, "password must not change before approval");
  assert.equal((await login(localTeacherA.phone, oldPassword)).status, 200);

  const approved = await adminPost(`/api/admin/password-change-requests/${requestId}/approved`);
  assert.equal(approved.status, 200);
  assert.equal(approved.body.request.status, "approved");
  assert.equal(approved.body.request.otp_hash, undefined);
  assert.match(approved.body.message, /approved/i);
  assert.equal(storedRequest(requestId).otp_hash, stored.otp_hash, "approval must keep the same OTP hash for the user");
  assert.equal((await login(localTeacherA.phone, newPassword)).status, 401, "approval alone must not apply the new password");

  const resent = await request(app).post("/api/auth/change-password/resend").send({ requestId });
  assert.equal(resent.status, 200);
  assert.equal(smsCalls.length, 2);
  const otp2 = otpFromCall(smsCalls[1]);
  assert.match(otp2, /^\d{6}$/);
  assert.notEqual(otp2, otp1);
  assert.notEqual(storedRequest(requestId).otp_hash, stored.otp_hash, "resending must replace the stored OTP hash");

  const oldCodeAttempt = await request(app).post("/api/auth/change-password/complete").send({
    requestId,
    otp: otp1,
    newPassword
  });
  assert.equal(oldCodeAttempt.status, 401);
  assert.equal(oldCodeAttempt.body.code, "INVALID_OTP");

  const completed = await request(app).post("/api/auth/change-password/complete").send({
    requestId,
    otp: otp2,
    newPassword
  });
  assert.equal(completed.status, 200);
  assert.equal(completed.body.ok, true);
  assert.match(completed.body.message, /Password updated/i);
  const finished = storedRequest(requestId);
  assert.equal(finished.status, "completed");
  assert.equal(finished.otp_hash, null);
  assert.equal(finished.new_password, undefined);
  assert.equal((await login(localTeacherA.phone, oldPassword)).status, 401);
  const newLogin = await login(localTeacherA.phone, newPassword);
  assert.equal(newLogin.status, 200);
  assert.equal(newLogin.body.student.id, localTeacherA.id);

  const refreshed = await adminPost("/api/admin/users/list");
  assert.equal(refreshed.status, 200);
  assert.equal((refreshed.body.passwordChangeRequests || []).some((item) => String(item.id) === requestId && item.status === "pending"), false);
});

test("a declined password request keeps the old password and cannot be completed or resent", async () => {
  const oldPassword = localTeacherB.password;
  const newPassword = "DeclinedPass!789";
  const started = await request(app).post("/api/auth/change-password").send({
    identifier: localTeacherB.phone,
    newPassword,
    role: "teacher"
  });
  assert.equal(started.status, 202);
  const requestId = started.body.requestId;
  const otp = otpFromCall(smsCalls[0]);

  const denied = await adminPost(`/api/admin/password-change-requests/${requestId}/denied`);
  assert.equal(denied.status, 200);
  assert.equal(denied.body.request.status, "denied");
  const stored = storedRequest(requestId);
  assert.equal(stored.status, "denied");
  assert.equal(stored.otp_hash, null, "denial must invalidate the OTP");

  const completion = await request(app).post("/api/auth/change-password/complete").send({ requestId, otp, newPassword });
  assert.equal(completion.status, 403);
  assert.equal(completion.body.code, "REQUEST_DENIED");
  const resend = await request(app).post("/api/auth/change-password/resend").send({ requestId });
  assert.equal(resend.status, 403);
  assert.equal(resend.body.code, "REQUEST_DENIED");
  assert.equal(smsCalls.length, 1, "no further SMS should be sent for a denied request");
  assert.equal((await login(localTeacherB.phone, oldPassword)).status, 200);
  assert.equal((await login(localTeacherB.phone, newPassword)).status, 401);
});

test("too many wrong OTP attempts lock the code; a resend resets attempts and allows completion", async () => {
  const oldPassword = localTeacherC.password;
  const newPassword = "AttemptsPass!321";
  const started = await request(app).post("/api/auth/change-password").send({
    identifier: localTeacherC.phone,
    newPassword,
    role: "teacher"
  });
  assert.equal(started.status, 202);
  const requestId = started.body.requestId;
  const otp = otpFromCall(smsCalls[0]);
  const wrongOtp = otp === "000000" ? "111111" : "000000";
  const approved = await adminPost(`/api/admin/password-change-requests/${requestId}/approved`);
  assert.equal(approved.status, 200);

  for (let attempt = 1; attempt <= 4; attempt += 1) {
    const response = await request(app).post("/api/auth/change-password/complete").send({ requestId, otp: wrongOtp, newPassword });
    assert.equal(response.status, 401, `attempt ${attempt} should be rejected as incorrect`);
    assert.equal(response.body.code, "INVALID_OTP");
    assert.equal(response.body.attemptsRemaining, 5 - attempt);
  }
  const locked = await request(app).post("/api/auth/change-password/complete").send({ requestId, otp: wrongOtp, newPassword });
  assert.equal(locked.status, 429);
  assert.equal(locked.body.code, "TOO_MANY_ATTEMPTS");
  const correctWhileLocked = await request(app).post("/api/auth/change-password/complete").send({ requestId, otp, newPassword });
  assert.equal(correctWhileLocked.status, 429);
  assert.equal(correctWhileLocked.body.code, "TOO_MANY_ATTEMPTS");

  const resent = await request(app).post("/api/auth/change-password/resend").send({ requestId });
  assert.equal(resent.status, 200);
  const otp2 = otpFromCall(smsCalls[1]);
  const completed = await request(app).post("/api/auth/change-password/complete").send({ requestId, otp: otp2, newPassword });
  assert.equal(completed.status, 200);
  assert.equal((await login(localTeacherC.phone, oldPassword)).status, 401);
  assert.equal((await login(localTeacherC.phone, newPassword)).status, 200);
});

test("PostgreSQL educator password change updates the bcrypt login password after approval and OTP", async () => {
  const newPassword = "DbNewPass!321";
  const started = await request(app).post("/api/auth/change-password").send({
    identifier: dbTeacherEmail,
    newPassword,
    role: "teacher"
  });
  assert.equal(started.status, 202);
  assert.equal(smsCalls.length, 1);
  assert.equal(smsCalls[0].to, `+91${dbTeacherPhone}`);
  const otp = otpFromCall(smsCalls[0]);
  const requestId = started.body.requestId;

  const stored = storedRequest(requestId);
  assert.equal(stored.account_source, "postgres");
  assert.equal(Number(stored.student_id), Number(dbTeacherId));
  assert.equal(stored.role, "teacher");
  assert.equal(stored.status, "pending");

  const approved = await adminPost(`/api/admin/password-change-requests/${requestId}/approved`);
  assert.equal(approved.status, 200);
  assert.equal(approved.body.request.status, "approved");
  assert.equal((await login(dbTeacherEmail, newPassword)).status, 401, "approval must not change the DB password by itself");

  const completed = await request(app).post("/api/auth/change-password/complete").send({ requestId, otp, newPassword });
  assert.equal(completed.status, 200);
  assert.equal(completed.body.ok, true);

  const row = await queryAuthDatabase("SELECT password FROM educators WHERE educator_id = $1", [dbTeacherId]);
  assert.match(row.rows[0].password, /^\$2[aby]\$/, "DB password should be stored as a bcrypt hash");
  assert.ok(await authenticateAccount(dbTeacherEmail, newPassword, "teacher"), "new DB password should authenticate");
  assert.equal(await authenticateAccount(dbTeacherEmail, dbTeacherOldPassword, "teacher"), null, "old DB password must stop working");
  const loginNew = await login(dbTeacherEmail, newPassword);
  assert.equal(loginNew.status, 200);
  assert.equal(loginNew.body.student.email, dbTeacherEmail);
  assert.equal((await login(dbTeacherEmail, dbTeacherOldPassword)).status, 401);
});
