import cors from "cors";
import crypto from "crypto";
import dotenv from "dotenv";
import express from "express";
import fs from "fs";
import http from "http";
import path from "path";
import { fileURLToPath } from "url";
import {
  isAllowedJunnuRoomActor,
  junnuJoin,
  junnuLeave,
  junnuPoll,
  junnuSaveSnapshot,
  junnuSignal,
  listActiveJunnuDirectRooms
} from "./junnu.js";
import { attachJunnuWs } from "./junnuWs.js";
import { directJunnuJoin, directJunnuLeave, directJunnuPoll, directJunnuSignal } from "./junnuDirectDb.js";
import { createJunnuLiveKitToken, getLiveKitConfig } from "./junnuLiveKit.js";
import { createJunnuRoomToken, verifyJunnuRoomToken } from "./junnuRoomToken.js";
import {
  authenticateAccount,
  closeAuthDb,
  ensureAuthSchema,
  findRegisteredAccountByContact,
  findRegisteredAccountByIdentifier,
  getRegisteredAccountById,
  isAuthDbConfigured,
  listRegisteredAccounts,
  pingAuthDatabase,
  registerAccount,
  updateRegisteredAccountPassword,
  updateRegisteredAccountProfile,
  updateRegisteredAccountStatus,
  updateRegisteredAccountStatusById
} from "./authDb.js";
import {
  authenticateStudent,
  changeStudentPassword,
  completePasswordChangeRequest,
  closeDb,
  listJunnuSnapshots,
  createApprovalNotification,
  createAssignment,
  createMeeting,
  createStudent,
  cancelMeeting,
  rescheduleMeeting,
  markSessionStartedByRoom,
  normalizeMeetingKind,
  settleClassStatuses,
  deleteAssignment,
  ensurePrivilegedAccounts,
  getAssignmentsForUser,
  ensureRosterLoginAccounts,
  refreshAssignmentsCache,
  getClassesForUser,
  getDb,
  listAllClasses,
  listApprovalNotifications,
  listPasswordChangeRequests,
  getPasswordChangeRequest,
  findStudentByIdentifier,
  findLocalAccountById,
  findLocalAccountByContact,
  findLocalAccountByLoginId,
  listAssignments,
  listMeetings,
  listStudents,
  query,
  resetStudentPassword,
  setLocalAccountStatusById,
  createPasswordChangeRequest,
  renewPasswordChangeRequestOtp,
  reviewPasswordChangeRequest,
  updateStudentStatus,
  updateLocalAccountProfile,
  updateLocalAccountPassword,
  unlockStudent
} from "./db.js";
import { createPersistentAssignment, deletePersistentAssignment, listActiveDirectRooms } from "./assignmentsDb.js";
import { saveRosterLoginAccount } from "./rosterLoginsDb.js";
import {
  sendMeetingNotifications,
  sendApprovalStatusNotification,
  sendPasswordUpdatedNotification,
  triggerOnboardingWorkflow
} from "./notifications.js";
import { generatePasswordOtp, hashPasswordOtp, normalizeOtpInput, passwordOtpTtlMinutes } from "./passwordOtp.js";
import { consumeRateLimit } from "./rateLimit.js";
import { isValidEmail, maskEmail, normalizeEmail, resolveEmailProvider, sendEmailOtp } from "./emailProvider.js";
import { verifyFirebaseIdToken } from "./firebaseAdmin.js";
import { getAuthorizationBearer, issuePushSessionToken, verifyPushSessionToken } from "./pushSession.js";
import { listRosterProfiles, setRosterProfileStatus, upsertRosterProfile } from "./rosterProfiles.js";
import { buildTotpQrDataUrl, buildTotpUri, normalizeTotpCode } from "./totp.js";
import { clearTotpForAccount, confirmTotpSetup, disableTotp, getTotpStatus, startTotpSetup, verifyAccountTotp } from "./totpDb.js";
import { ensurePushSchema } from "./pushDb.js";
import pushRouter from "./pushRoutes.js";
import {
  notifyAssignmentCreated,
  notifyClassCancelled,
  notifyClassRescheduled,
  scheduleClassRemindersForMeeting
} from "./pushService.js";
import {
  closeAccountsDb,
  createAccountEntry,
  deleteAccountEntry,
  deleteSubjectFee,
  deleteTutorRate,
  deleteTutorRatesByCltId,
  ensureAccountsSchema,
  ensureRatesSchema,
  getAnalyticsSubjects,
  getAnalyticsTopTeachers,
  getAnalyticsTrends,
  getMonthlyAccountReports,
  getMonthlyClassCounts,
  getReportClassTypes,
  getReportPnL,
  getReportProfitShare,
  getReportStudentLedger,
  getReportTeacherPayout,
  getRosterDirectory,
  getRosterStudents,
  getRosterSubjects,
  getRosterTeachers,
  getSubjectFees,
  getTutorRates,
  importWorkbookToAccounts,
  listStudentAccounts,
  listJananiAccounts,
  listTeacherAccounts,
  lookupRates,
  renameRosterPerson,
  updateAccountEntry,
  upsertSubjectFee,
  upsertTutorRate
} from "./accountsDb.js";

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distPath = path.resolve(__dirname, "../dist");
const snapshotDir = process.env.VERCEL
  ? path.join("/tmp", "junnu-snapshots")
  : path.resolve(__dirname, "../junnu-snapshots");
function missingMandatoryProfileLabels(values = {}, options = {}) {
  const { role = "student", academic = true, dobGender = true, cityState = true } = options;
  const missing = [];
  const need = (value, label) => {
    if (!String(value ?? "").trim()) {
      missing.push(label);
    }
  };
  need(values.fullName, "full name");
  need(values.phone, "phone");
  need(values.email, "email");
  if (dobGender) {
    need(values.dateOfBirth, "date of birth");
    need(values.gender, "gender");
  }
  need(values.addressLine1, "address line 1");
  need(values.addressLine2, "address line 2");
  if (cityState) {
    need(values.city, "city");
    need(values.state, "state");
  }
  need(values.country, "country");
  need(values.postalCode, "postal / ZIP code");
  if (role === "teacher") {
    need(values.qualification, "qualification");
    need(values.specialization, "specialization");
  } else if (role === "student" && academic) {
    need(values.grade, "grade / class");
    need(values.subjects, "subjects");
  }
  return missing;
}

function mandatoryProfileMessage(missing) {
  return `All fields are required. Please complete: ${missing.join(", ")}.`;
}

const app = express();
const port = Number(process.env.PORT || 4000);

function shouldUseDirectJunnuDb(roomId) {
  return Boolean(String(roomId || "").trim()) && isAuthDbConfigured();
}

app.use(cors());
app.use(express.json({ limit: "8mb" }));
app.use(async (req, _res, next) => {
  if (req.path.startsWith("/api/")) {
    try {
      await ensureRosterLoginAccounts();
      await refreshAssignmentsCache();
    } catch (_error) {
      // Assignment persistence is best-effort when PostgreSQL is unavailable.
    }
  }
  next();
});

app.get("/healthz", (_req, res) => {
  res.status(200).json({ ok: true, service: "crablearn-signaling" });
});

const APPROVAL_CONTACTS = {
  admin: {
    role: "admin",
    phone: "+919787001217",
    email: "padmaja.vamsee@gmail.com"
  },
  supervisor: {
    role: "supervisor",
    phone: "+919873762244",
    email: "vrvamsee@gmail.com"
  }
};

function getApprovalContacts() {
  return APPROVAL_CONTACTS;
}

function queueApprovalNotification(student, reviewer = null) {
  const contacts = getApprovalContacts();
  const notification = createApprovalNotification({
    student,
    reviewer,
    targets: contacts
  });

  console.log(
    `[approval-notification] ${student.full_name} (${student.phone}) role=${student.role} status=${student.status} -> admin ${contacts.admin.phone}/${contacts.admin.email}, supervisor ${contacts.supervisor.phone}/${contacts.supervisor.email}`
  );

  return {
    notification,
    contacts
  };
}

function isPrivilegedRole(role) {
  return role === "admin" || role === "supervisor";
}

function isAllowedRoleForLogin(requestedRole, actualRole) {
  if (!requestedRole) {
    return true;
  }

  const normalizedRequested = String(requestedRole).trim().toLowerCase();
  const normalizedActual = String(actualRole || "").trim().toLowerCase();

  if (!normalizedRequested) {
    return true;
  }

  if (normalizedRequested === "student") {
    return ["student", "admin", "supervisor"].includes(normalizedActual);
  }

  if (normalizedRequested === "teacher") {
    return ["teacher", "admin", "supervisor"].includes(normalizedActual);
  }

  if (normalizedRequested === "engineer") {
    return normalizedActual === "engineer";
  }

  if (normalizedRequested === "accounts") {
    return ["accounts", "admin", "supervisor"].includes(normalizedActual);
  }

  return normalizedRequested === normalizedActual;
}

function sanitizeStudent(student) {
  if (!student) {
    return null;
  }

  return {
    id: student.id,
    full_name: student.full_name,
    phone: student.phone,
    email: student.email,
    loginId: String(student.login_id || ""),
    status: student.status,
    role: student.role,
    created_at: student.created_at
  };
}

function sanitizeAdminUser(student, accountSource = "") {
  return {
    ...sanitizeStudent(student),
    qualification: String(student?.qualification || "").trim(),
    specialization: String(student?.specialization || "").trim(),
    grade: String(student?.grade || "").trim(),
    subjects: String(student?.subjects || "").trim(),
    dob: normalizeAdminDateOnly(student?.dob),
    gender: String(student?.gender || "").trim(),
    address_line1: String(student?.address_line1 || "").trim(),
    address_line2: String(student?.address_line2 || "").trim(),
    city: String(student?.city || "").trim(),
    state: String(student?.state || "").trim(),
    country_code: String(student?.country_code || "").trim(),
    postal_code: String(student?.postal_code || "").trim(),
    loginId: String(student?.login_id || ""),
    ...(accountSource ? { accountSource } : {})
  };
}

function normalizeAdminDateOnly(value) {
  if (!value) {
    return "";
  }
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const year = value.getFullYear();
    const month = String(value.getMonth() + 1).padStart(2, "0");
    const day = String(value.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }
  const text = String(value).trim();
  const isoMatch = text.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoMatch) {
    return isoMatch[1];
  }
  const parsed = new Date(text);
  if (!Number.isNaN(parsed.getTime())) {
    const year = parsed.getFullYear();
    const month = String(parsed.getMonth() + 1).padStart(2, "0");
    const day = String(parsed.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }
  return "";
}

function adminUserIdentityKeys(user) {
  const role = String(user?.role || "").trim().toLowerCase();
  const email = String(user?.email || "").trim().toLowerCase();
  const phone = String(user?.phone || "").replace(/\D/g, "").slice(-10);
  const keys = [];
  if (email) {
    keys.push(`${role}:email:${email}`);
  }
  if (phone) {
    keys.push(`${role}:phone:${phone}`);
  }
  if (!keys.length) {
    keys.push(`${role}:fallback:${String(user?.full_name || "").trim().toLowerCase()}:${user?.id}`);
  }
  return keys;
}

function issueOptionalPushSessionToken(user, extra = {}) {
  try {
    return issuePushSessionToken({ ...user, ...extra });
  } catch (error) {
    console.error("Push session token could not be issued:", error.message);
    return null;
  }
}

function meetingPushRecipients(meeting) {
  const recipients = [];
  for (const id of meeting?.student_ids || []) {
    const numericId = Number(id);
    if (Number.isFinite(numericId) && numericId > 0) {
      recipients.push({ id: numericId, role: "student" });
    }
  }
  for (const id of meeting?.teacher_ids || []) {
    const numericId = Number(id);
    if (Number.isFinite(numericId) && numericId > 0) {
      recipients.push({ id: numericId, role: "teacher" });
    }
  }
  return recipients;
}

function requirePrivilegedActor(req, res) {
  const { adminIdentifier, adminPassword } = req.body ?? {};

  if (!adminIdentifier || !adminPassword) {
    res.status(400).json({
      ok: false,
      message: "adminIdentifier and adminPassword are required."
    });
    return null;
  }

  const actor = authenticateStudent(adminIdentifier, adminPassword);
  if (!actor) {
    res.status(401).json({ ok: false, message: "Invalid admin credentials." });
    return null;
  }

  if (!isPrivilegedRole(actor.role)) {
    res.status(403).json({ ok: false, message: "Only admin or supervisor can perform this action." });
    return null;
  }

  if (actor.status !== "approved") {
    res.status(403).json({ ok: false, message: "Privileged account is not approved." });
    return null;
  }

  return actor;
}

async function isRoomActorActive(actor) {
  const role = String(actor?.role || "").toLowerCase();
  if (!["student", "teacher"].includes(role)) {
    return true;
  }
  const source = String(actor?.accountSource || "").toLowerCase();
  const localCheck = () => {
    const local = findLocalAccountById(role, actor.id);
    return local ? local.status === "approved" : null;
  };
  const postgresCheck = async () => {
    if (!isAuthDbConfigured()) {
      return null;
    }
    try {
      const account = await getRegisteredAccountById(role, actor.id);
      return account ? account.status === "approved" : null;
    } catch (error) {
      console.error("Room actor status check failed:", error.message);
      return null;
    }
  };
  if (source === "postgres") {
    const active = await postgresCheck();
    return active === null ? true : active;
  }
  if (source === "local") {
    const localActive = localCheck();
    if (localActive !== null) {
      return localActive;
    }
    const active = await postgresCheck();
    return active === null ? true : active;
  }
  // Older room tokens did not carry the account source. Check both stores so
  // an exited account cannot slip through an ID collision in the other store.
  const localActive = localCheck();
  const postgresActive = await postgresCheck();
  if (localActive === false || postgresActive === false) {
    return false;
  }
  return true;
}

async function requireJunnuActor(req, res) {
  const roomToken = String(req.body?.roomToken || "").trim();
  const tokenRoomId = String(req.body?.roomId || "").trim();
  if (roomToken && tokenRoomId) {
    const tokenActor = verifyJunnuRoomToken(roomToken, tokenRoomId);
    if (tokenActor) {
      if (!(await isRoomActorActive(tokenActor))) {
        res.status(403).json({ ok: false, code: "ACCOUNT_INACTIVE", message: "This account is not active. You can no longer join this classroom." });
        return null;
      }
      return tokenActor;
    }
  }
  const { identifier, phone, password } = req.body ?? {};
  const loginId = String(phone || identifier || "").trim();
  if (!loginId || !password) {
    res.status(400).json({ ok: false, message: "Sign in is required to join Junnu." });
    return null;
  }
  const requestedRole = String(req.body?.role || "").trim().toLowerCase();
  let actor = null;
  if (["student", "teacher"].includes(requestedRole) && isAuthDbConfigured()) {
    try {
      actor = await authenticateAccount(loginId, String(password), requestedRole);
      if (actor) {
        actor.accountSource = "postgres";
      }
    } catch (error) {
      console.error("PostgreSQL authentication failed, falling back to local account store:", error.message);
    }
  }
  if (!actor) {
    actor = authenticateStudent(loginId, String(password));
    if (actor) {
      actor.accountSource = "local";
    }
  }
  if (!actor) {
    res.status(401).json({ ok: false, message: "Invalid login credentials." });
    return null;
  }
  if (!(await isRoomActorActive(actor))) {
    res.status(403).json({ ok: false, code: "ACCOUNT_INACTIVE", message: "This account is not active. You can no longer join this classroom." });
    return null;
  }
  return actor;
}

async function ensureSchema() {
  await getDb(); // Load data from file first
  ensurePrivilegedAccounts();

  query(`
    CREATE TABLE IF NOT EXISTS students (
      student_id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      phone TEXT UNIQUE,
      password TEXT NOT NULL,
      email TEXT UNIQUE,
      country_code TEXT,
      first_name TEXT,
      last_name TEXT,
      dob DATE,
      gender TEXT,
      address_line1 TEXT,
      address_line2 TEXT,
      postal_code TEXT,
      status TEXT NOT NULL DEFAULT 'approved',
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);

  query(`
    CREATE TABLE IF NOT EXISTS educators (
      educator_id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      phone TEXT NOT NULL UNIQUE,
      password TEXT NOT NULL,
      email TEXT UNIQUE,
      country_code TEXT,
      specialization TEXT,
      qualification TEXT,
      status TEXT NOT NULL DEFAULT 'approved',
      salary_per_hour NUMERIC(10,2),
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);

  query(`
    CREATE TABLE IF NOT EXISTS staff_accounts (
      staff_id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      phone TEXT NOT NULL UNIQUE,
      password TEXT NOT NULL,
      email TEXT UNIQUE,
      role TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'approved',
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);

  query(`
    CREATE TABLE IF NOT EXISTS student_educator_map (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      educator_id INTEGER NOT NULL,
      subject_name TEXT,
      class_type TEXT,
      start_date DATE,
      end_date DATE,
      status TEXT NOT NULL DEFAULT 'ongoing'
    );
  `);

  query(`
    CREATE TABLE IF NOT EXISTS class_schedule (
      class_id INTEGER PRIMARY KEY AUTOINCREMENT,
      educator_id INTEGER NOT NULL,
      student_id INTEGER NOT NULL,
      subject_name TEXT,
      class_type TEXT,
      start_time DATETIME,
      end_time DATETIME,
      location TEXT,
      status TEXT NOT NULL DEFAULT 'scheduled',
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);

  query(`
    CREATE TABLE IF NOT EXISTS payments (
      payment_id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER,
      educator_id INTEGER,
      class_id INTEGER,
      amount NUMERIC(10,2),
      currency TEXT,
      payment_date DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      payment_method TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      transaction_reference TEXT UNIQUE
    );
  `);

  query(`
    CREATE TABLE IF NOT EXISTS callback_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      parent_name TEXT NOT NULL,
      parent_phone TEXT NOT NULL,
      program TEXT NOT NULL,
      message TEXT,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);

  try {
    query(
      `INSERT INTO students (full_name, phone, password, status)
       VALUES (?, ?, ?, ?)`,
      ["Tanisha", "9871587344", "demo-password", "approved"]
    );
  } catch (error) {
    // Student already exists, that's fine
  }

  try {
    query(
      `INSERT INTO students (full_name, phone, password, status, role)
       VALUES (?, ?, ?, ?, ?)`,
      ["Admin User", "+919787001217", "admin@123", "approved", "admin"]
    );
  } catch (error) {
    // Admin already exists, that's fine
  }

  try {
    query(
      `INSERT INTO students (full_name, phone, password, status, role)
       VALUES (?, ?, ?, ?, ?)`,
      ["Supervisor", "+919873762244", "Paddu@0629", "approved", "supervisor"]
    );
  } catch (error) {
    // Supervisor already exists, that's fine
  }
}

app.get("/api/health", (_req, res) => {
  try {
    const result = query("SELECT CURRENT_TIMESTAMP AS server_time");
    res.json({
      ok: true,
      serverTime: result.rows[0]?.server_time || new Date().toISOString(),
      authStorage: isAuthDbConfigured() ? "postgres" : "json-fallback"
    });
  } catch (error) {
    res.status(500).json({ ok: false, message: "Database connection failed." });
  }
});

app.get("/api/cron/keepalive", async (req, res) => {
  res.setHeader("Cache-Control", "no-store");

  const cronSecret = String(process.env.CRON_SECRET || "").trim();
  if (cronSecret) {
    const authorization = String(req.headers.authorization || "");
    if (authorization !== `Bearer ${cronSecret}`) {
      return res.status(401).json({ ok: false, message: "Unauthorized cron request." });
    }
  }

  try {
    const result = await pingAuthDatabase();
    if (!result.queried) {
      console.warn("[cron] database keep-alive skipped: Postgres is not configured");
      return res.json({
        ok: true,
        skipped: true,
        message: "Postgres is not configured; no keep-alive query was needed."
      });
    }
    console.log(`[cron] database keep-alive succeeded in ${result.durationMs} ms`);
    return res.json({
      ok: true,
      skipped: false,
      durationMs: result.durationMs,
      message: "Database keep-alive query succeeded."
    });
  } catch (error) {
    console.error("[cron] database keep-alive failed:", error.message);
    return res.status(503).json({
      ok: false,
      message: "Database keep-alive query failed."
    });
  }
});

async function loginTotpChallenge({ source, role, id, totpCode }) {
  if (!["student", "teacher"].includes(String(role || "").trim().toLowerCase())) {
    return null;
  }
  const status = await getTotpStatus({ source, role, id });
  if (!status.enabled) {
    return null;
  }
  const code = normalizeTotpCode(totpCode);
  if (!code) {
    return {
      status: 401,
      body: {
        ok: false,
        code: "TOTP_REQUIRED",
        message: "Enter the 6-digit code from your authenticator app to continue."
      }
    };
  }
  if (!/^\d{6}$/.test(code)) {
    return {
      status: 401,
      body: {
        ok: false,
        code: "TOTP_INVALID",
        message: "Enter the 6-digit code from your authenticator app."
      }
    };
  }
  const verification = await verifyAccountTotp({ source, role, id }, code);
  if (!verification.enabled) {
    return null;
  }
  if (!verification.valid) {
    return {
      status: 401,
      body: {
        ok: false,
        code: "TOTP_INVALID",
        message: "That authenticator code is incorrect or expired. Enter the current code from your app."
      }
    };
  }
  return null;
}

async function resolveGoogleAuthAccount(email, roleHint) {
  const normalizedEmail = normalizeEmail(email);
  if (!isValidEmail(normalizedEmail)) {
    return null;
  }
  const requestedRole = String(roleHint || "").trim().toLowerCase();
  const rolesToTry = ["student", "teacher"].includes(requestedRole) ? [requestedRole] : ["student", "teacher"];
  if (isAuthDbConfigured()) {
    for (const role of rolesToTry) {
      try {
        const account = await findRegisteredAccountByContact({ role, email: normalizedEmail });
        if (account) {
          return { source: "postgres", role, account };
        }
      } catch (error) {
        console.error("Google account lookup error:", error.message);
      }
    }
  }
  const localAccount = findStudentByIdentifier(normalizedEmail);
  if (
    localAccount &&
    ["student", "teacher"].includes(String(localAccount.role || "").toLowerCase()) &&
    (!requestedRole || localAccount.role === requestedRole)
  ) {
    return { source: "local", role: localAccount.role, account: localAccount };
  }
  return null;
}

async function getSecurityContext(req, res) {
  const actor = verifyPushSessionToken(getAuthorizationBearer(req));
  if (!actor || !["student", "teacher"].includes(actor.role)) {
    res.status(401).json({ ok: false, code: "SESSION_REQUIRED", message: "Please sign in as a student or educator to manage account security." });
    return null;
  }
  if (!actor.accountSource || !["postgres", "local"].includes(actor.accountSource)) {
    res.status(401).json({
      ok: false,
      code: "SESSION_REAUTH_REQUIRED",
      message: "Please sign out and sign in again to manage your authentication settings."
    });
    return null;
  }
  let account = null;
  if (actor.accountSource === "postgres") {
    account = await getRegisteredAccountById(actor.role, actor.id);
  } else {
    account = findLocalAccountById(actor.role, actor.id);
  }
  if (!account) {
    res.status(401).json({ ok: false, code: "SESSION_REQUIRED", message: "Your account session is no longer valid. Please sign in again." });
    return null;
  }
  return {
    actor,
    target: { source: actor.accountSource, role: actor.role, id: actor.id },
    account
  };
}

async function resolveSessionAccount(req) {
  const actor = verifyPushSessionToken(getAuthorizationBearer(req));
  if (!actor || !["student", "teacher"].includes(actor.role) || !actor.accountSource) {
    return null;
  }
  try {
    if (actor.accountSource === "postgres") {
      return await getRegisteredAccountById(actor.role, actor.id);
    }
    return findLocalAccountById(actor.role, actor.id);
  } catch (error) {
    console.error("Session account lookup error:", error.message);
    return null;
  }
}

app.post("/api/auth/login", async (req, res) => {
  const { phone, identifier, password, role, totpCode } = req.body ?? {};
  const loginId = String(phone || identifier || "").trim();

  if (!loginId || !password) {
    return res.status(400).json({ ok: false, message: "Username/phone and password are required." });
  }

  try {
    const requestedRole = String(role || "").trim().toLowerCase();
    if (["student", "teacher"].includes(requestedRole) && isAuthDbConfigured()) {
      let account = null;
      try {
        account = await authenticateAccount(loginId, String(password), requestedRole);
      } catch (error) {
        console.error("PostgreSQL login error, falling back to local account store:", error);
      }
      if (account) {
        if (account.status !== "approved") {
          if (account.status === "exited") {
            return res.status(403).json({ ok: false, code: "ACCOUNT_EXITED", message: "This account has exited or been retired. Contact admin or supervisor if you need access." });
          }
          return res.status(403).json({ ok: false, message: "Your account is awaiting approval from admin or supervisor." });
        }
        const totpPromise = loginTotpChallenge({
          source: "postgres",
          role: requestedRole,
          id: account.id,
          totpCode
        });
        const assignments = getAssignmentsForUser(account);
        const classes = getClassesForUser(account);
        const totpChallenge = await totpPromise;
        if (totpChallenge) {
          return res.status(totpChallenge.status).json(totpChallenge.body);
        }
        return res.json({
          ok: true,
          message: `Welcome back, ${account.full_name}.`,
          student: sanitizeStudent(account),
          sessionToken: issueOptionalPushSessionToken(account, { accountSource: "postgres", loginProvider: "password" }),
          assignments,
          classes
        });
      }
    }
    console.log("Login attempt with identifier:", loginId);
    const student = authenticateStudent(loginId, String(password));

    if (!student) {
      return res.status(401).json({ ok: false, message: "Invalid login credentials." });
    }

    if (!isAllowedRoleForLogin(role, student.role)) {
      return res.status(403).json({
        ok: false,
        message: `This account is not allowed for ${String(role || "selected")} login.`
      });
    }

    if (student.status !== "approved") {
      if (student.status === "exited") {
        return res.status(403).json({ ok: false, code: "ACCOUNT_EXITED", message: "This account has exited or been retired. Contact admin or supervisor if you need access." });
      }
      if (student.status === "denied") {
        return res.status(403).json({ ok: false, message: "Your access request was denied. Contact admin or supervisor for review." });
      }

      return res.status(403).json({
        ok: false,
        message: `Your account is awaiting approval from admin or supervisor. Admin: ${APPROVAL_CONTACTS.admin.phone} / ${APPROVAL_CONTACTS.admin.email}. Supervisor: ${APPROVAL_CONTACTS.supervisor.phone} / ${APPROVAL_CONTACTS.supervisor.email}.`
      });
    }

    const totpPromise = loginTotpChallenge({
      source: "local",
      role: student.role,
      id: student.id,
      totpCode
    });
    const assignments = getAssignmentsForUser(student);
    const classes = getClassesForUser(student);
    const totpChallenge = await totpPromise;
    if (totpChallenge) {
      return res.status(totpChallenge.status).json(totpChallenge.body);
    }

    return res.json({
      ok: true,
      message: `Welcome back, ${student.full_name}.`,
      student: sanitizeStudent(student),
      sessionToken: issueOptionalPushSessionToken(student, { accountSource: "local", loginProvider: "password" }),
      assignments,
      classes
    });
  } catch (error) {
    console.error("Login error:", error);
    return res.status(500).json({ ok: false, message: "Login failed. Please try again." });
  }
});

app.post("/api/auth/google", async (req, res) => {
  const { credential, role } = req.body ?? {};
  if (!credential || typeof credential !== "string") {
    return res.status(400).json({ ok: false, message: "A Google sign-in credential is required." });
  }
  try {
    const decoded = await verifyFirebaseIdToken(credential);
    const provider = String(decoded?.firebase?.sign_in_provider || "").toLowerCase();
    if (provider !== "google.com") {
      return res.status(401).json({ ok: false, code: "GOOGLE_PROVIDER_REQUIRED", message: "Please use the Continue with Google option." });
    }
    const emailVerified = decoded?.email_verified === true || decoded?.email_verified === "true";
    if (!emailVerified) {
      return res.status(403).json({ ok: false, code: "GOOGLE_EMAIL_UNVERIFIED", message: "Your Google email address must be verified to sign in." });
    }
    const email = normalizeEmail(decoded?.email);
    if (!isValidEmail(email)) {
      return res.status(400).json({ ok: false, code: "GOOGLE_EMAIL_MISSING", message: "Google did not share a verified email address." });
    }
    const requestedRole = ["student", "teacher"].includes(String(role || "").trim().toLowerCase())
      ? String(role).trim().toLowerCase()
      : "";
    const target = await resolveGoogleAuthAccount(email, requestedRole);
    if (!target) {
      return res.status(404).json({
        ok: false,
        code: "GOOGLE_ACCOUNT_NOT_FOUND",
        message: "No CrabLearn account matches this Google email. Use your password or ask the administrator to add this email to your account."
      });
    }
    if (String(target.account.status || "").toLowerCase() !== "approved") {
      if (String(target.account.status || "").toLowerCase() === "exited") {
        return res.status(403).json({ ok: false, code: "ACCOUNT_EXITED", message: "This account has exited or been retired. Contact admin or supervisor if you need access." });
      }
      return res.status(403).json({ ok: false, code: "ACCOUNT_NOT_APPROVED", message: "Your account is awaiting approval from admin or supervisor." });
    }
    return res.json({
      ok: true,
      message: `Welcome back, ${target.account.full_name}. Signed in with Google.`,
      student: sanitizeStudent(target.account),
      sessionToken: issueOptionalPushSessionToken(target.account, {
        accountSource: target.source,
        loginProvider: "google"
      }),
      assignments: getAssignmentsForUser(target.account),
      classes: getClassesForUser(target.account)
    });
  } catch (error) {
    if (error?.code === "GOOGLE_AUTH_NOT_CONFIGURED" || error?.code === "GOOGLE_TOKEN_MISSING") {
      return res.status(error.code === "GOOGLE_TOKEN_MISSING" ? 400 : 503).json({
        ok: false,
        code: error.code,
        message: error.code === "GOOGLE_TOKEN_MISSING"
          ? "A Google sign-in credential is required."
          : "Google Sign-In is not configured on the server yet."
      });
    }
    console.error("Google sign-in verification failed:", error.message);
    return res.status(401).json({ ok: false, code: "GOOGLE_AUTH_FAILED", message: "Google sign-in could not be verified. Please try again." });
  }
});

app.get("/api/auth/security", async (req, res) => {
  try {
    const context = await getSecurityContext(req, res);
    if (!context) {
      return;
    }
    const status = await getTotpStatus(context.target);
    return res.json({
      ok: true,
      email: normalizeEmail(context.account.email),
      totpEnabled: status.enabled,
      confirmedAt: status.confirmedAt || null,
      totpAvailable: status.available
    });
  } catch (error) {
    console.error("Security status error:", error.message);
    return res.status(500).json({ ok: false, message: "Could not load your security settings." });
  }
});

app.post("/api/auth/totp/setup/start", async (req, res) => {
  try {
    const context = await getSecurityContext(req, res);
    if (!context) {
      return;
    }
    const status = await getTotpStatus(context.target);
    if (status.enabled) {
      return res.status(409).json({ ok: false, code: "TOTP_ALREADY_ENABLED", message: "An authenticator app is already enabled for this account." });
    }
    const email = normalizeEmail(context.account.email);
    const accountName = email || context.account.phone || context.account.full_name || "account";
    const setup = await startTotpSetup({
      ...context.target,
      email: email || null,
      accountName
    });
    if (setup.error === "TOTP_ALREADY_ENABLED") {
      return res.status(409).json({ ok: false, code: "TOTP_ALREADY_ENABLED", message: "An authenticator app is already enabled for this account." });
    }
    const otpauthUri = buildTotpUri({ secret: setup.secret, accountName, issuer: "CrabLearn" });
    const qrDataUrl = await buildTotpQrDataUrl(otpauthUri);
    return res.json({
      ok: true,
      secret: setup.secret,
      otpauthUri,
      qrDataUrl,
      accountName
    });
  } catch (error) {
    if (error?.code === "TOTP_ENCRYPTION_NOT_CONFIGURED") {
      return res.status(503).json({ ok: false, code: error.code, message: "Authenticator setup is not configured on the server yet." });
    }
    console.error("Authenticator setup start error:", error.message);
    return res.status(500).json({ ok: false, message: "Could not start authenticator setup. Please try again." });
  }
});

app.post("/api/auth/totp/setup/confirm", async (req, res) => {
  const code = normalizeTotpCode(req.body?.code);
  if (!/^\d{6}$/.test(code)) {
    return res.status(400).json({ ok: false, code: "TOTP_INVALID", message: "Enter the 6-digit code shown in your authenticator app." });
  }
  try {
    const context = await getSecurityContext(req, res);
    if (!context) {
      return;
    }
    const result = await confirmTotpSetup(context.target, code);
    if (result.error === "TOTP_INVALID") {
      return res.status(400).json({ ok: false, code: result.error, message: "That code did not match. Check your authenticator app and try the current code." });
    }
    if (result.error === "TOTP_SETUP_NOT_STARTED") {
      return res.status(409).json({ ok: false, code: result.error, message: "Start authenticator setup before confirming a code." });
    }
    if (result.error === "TOTP_ALREADY_ENABLED") {
      return res.status(409).json({ ok: false, code: result.error, message: "An authenticator app is already enabled for this account." });
    }
    return res.json({ ok: true, message: "Authenticator app enabled. Your next password sign-in will ask for a 6-digit code." });
  } catch (error) {
    if (error?.code === "TOTP_ENCRYPTION_NOT_CONFIGURED") {
      return res.status(503).json({ ok: false, code: error.code, message: "Authenticator setup is not configured on the server yet." });
    }
    console.error("Authenticator confirmation error:", error.message);
    return res.status(500).json({ ok: false, message: "Could not enable the authenticator app. Please try again." });
  }
});

app.post("/api/auth/totp/disable", async (req, res) => {
  const code = normalizeTotpCode(req.body?.code);
  if (!/^\d{6}$/.test(code)) {
    return res.status(400).json({ ok: false, code: "TOTP_INVALID", message: "Enter the current 6-digit code from your authenticator app to turn it off." });
  }
  try {
    const context = await getSecurityContext(req, res);
    if (!context) {
      return;
    }
    const result = await disableTotp(context.target, code);
    if (result.error === "TOTP_NOT_ENABLED") {
      return res.status(409).json({ ok: false, code: result.error, message: "No authenticator app is enabled for this account." });
    }
    if (result.error === "TOTP_INVALID") {
      return res.status(400).json({ ok: false, code: result.error, message: "That code did not match. Enter the current code from your authenticator app." });
    }
    return res.json({ ok: true, message: "Authenticator app disabled. Password sign-in will no longer ask for a code." });
  } catch (error) {
    console.error("Authenticator disable error:", error.message);
    return res.status(500).json({ ok: false, message: "Could not disable the authenticator app. Please try again." });
  }
});

app.post("/api/auth/register", async (req, res) => {
  const {
    fullName,
    firstName,
    lastName,
    email,
    phone,
    dateOfBirth,
    gender,
    addressLine1,
    addressLine2,
    country,
    postalCode,
    qualification,
    specialization,
    password,
    role,
    requireCompleteProfile = false
  } = req.body ?? {};

  const normalizedRole = String(role || "student").trim().toLowerCase();
  const normalizedFullName = String(fullName || `${firstName || ""} ${lastName || ""}`).trim();
  if (!normalizedFullName || !password || (["student", "teacher"].includes(normalizedRole) && !email) || (normalizedRole === "teacher" && (!qualification || !specialization))) {
    return res.status(400).json({ ok: false, message: "Name, email, and password are required. Teachers must also provide qualification and specialization." });
  }
  if (requireCompleteProfile && ["student", "teacher"].includes(normalizedRole)) {
    const missing = missingMandatoryProfileLabels(
      { fullName: normalizedFullName, phone, email, dateOfBirth, gender, addressLine1, addressLine2, country, postalCode, qualification, specialization },
      { role: normalizedRole, academic: false, dobGender: normalizedRole === "student", cityState: false }
    );
    if (missing.length) {
      return res.status(400).json({ ok: false, message: mandatoryProfileMessage(missing) });
    }
  }

  try {
    const allowedRole = ["student", "teacher", "engineer"].includes(normalizedRole) ? normalizedRole : "student";
    let created = null;
    if (["student", "teacher"].includes(allowedRole)) {
      if (isAuthDbConfigured()) {
        try {
          created = await registerAccount({ fullName: normalizedFullName, firstName, lastName, email, phone, password, dateOfBirth, gender, addressLine1, addressLine2, country, postalCode, qualification, specialization, role: allowedRole });
        } catch (error) {
          if (error?.code === "23505") {
            throw error;
          }
          console.error("PostgreSQL registration failed, falling back to local account store:", error.message);
        }
      }
    }
    if (!created) {
      created = createStudent({
        fullName: normalizedFullName,
        firstName,
        lastName,
        email,
        phone,
        dateOfBirth,
        gender,
        addressLine1,
        addressLine2,
        country,
        postalCode,
        qualification,
        specialization,
        password: String(password),
        role: allowedRole,
        status: "pending"
      });
    }
    await triggerOnboardingWorkflow({ student: created });
    const { contacts } = queueApprovalNotification(created);

    return res.status(201).json({
      ok: true,
      message: `Account request created for ${created.full_name}. Approval notices sent to admin ${contacts.admin.phone} / ${contacts.admin.email} and supervisor ${contacts.supervisor.phone} / ${contacts.supervisor.email}.`,
      student: sanitizeStudent(created)
    });
  } catch (error) {
    if (String(error.message).includes("UNIQUE constraint failed") || error?.code === "23505") {
      return res.status(409).json({ ok: false, message: "A user with this phone already exists." });
    }
    if (String(error.message) === "MISSING_REQUIRED_FIELDS") {
      return res.status(400).json({ ok: false, message: "fullName, phone, and password are required." });
    }
    return res.status(500).json({ ok: false, message: "Could not create account." });
  }
});

const PASSWORD_OTP_RATE_WINDOW_MS = 15 * 60 * 1000;

function sendPasswordOtpRateLimit(res, limited) {
  const retryAfterSeconds = Math.max(1, Math.ceil((limited.retryAfterMs || 0) / 1000));
  res.set("Retry-After", String(retryAfterSeconds));
  return res.status(429).json({
    ok: false,
    code: "OTP_RATE_LIMITED",
    message: `Too many OTP requests. Please try again in about ${Math.ceil(retryAfterSeconds / 60)} minute${Math.ceil(retryAfterSeconds / 60) === 1 ? "" : "s"}.`,
    retryAfterSeconds
  });
}

async function resolvePasswordChangeTarget(loginId, roleHint) {
  const requestedRole = String(roleHint || "").trim().toLowerCase();
  const normalizedRoleHint = ["student", "teacher"].includes(requestedRole) ? requestedRole : "";
  const rolesToTry = normalizedRoleHint ? [normalizedRoleHint] : ["student", "teacher"];
  if (isAuthDbConfigured()) {
    for (const role of rolesToTry) {
      try {
        const account = await findRegisteredAccountByIdentifier(loginId, role);
        if (account) {
          return { source: "postgres", role, account };
        }
      } catch (error) {
        console.error("Registered account password lookup error:", error.message);
      }
    }
  }
  const localAccount = findStudentByIdentifier(loginId);
  if (
    localAccount &&
    ["student", "teacher"].includes(String(localAccount.role || "").toLowerCase()) &&
    (!normalizedRoleHint || localAccount.role === normalizedRoleHint)
  ) {
    return { source: "local", role: localAccount.role, account: localAccount };
  }
  return null;
}

app.post("/api/auth/change-password", async (req, res) => {
  const { identifier, phone, newPassword, role } = req.body ?? {};
  const loginId = String(phone || identifier || "").trim();
  if (!loginId || !newPassword) {
    return res.status(400).json({ ok: false, message: "Username/phone and new password are required." });
  }
  if (String(newPassword).length < 6) {
    return res.status(400).json({ ok: false, message: "New password must be at least 6 characters." });
  }

  const ipLimit = consumeRateLimit(`password-otp:create:ip:${req.ip || "local"}`, {
    limit: 20,
    windowMs: PASSWORD_OTP_RATE_WINDOW_MS
  });
  if (!ipLimit.allowed) {
    return sendPasswordOtpRateLimit(res, ipLimit);
  }

  try {
    const target = await resolvePasswordChangeTarget(loginId, role);
    if (!target || String(target.account.status || "").toLowerCase() !== "approved") {
      return res.status(404).json({ ok: false, message: "Approved educator or student account not found." });
    }
    const accountLimit = consumeRateLimit(
      `password-otp:create:${target.source}:${target.role}:${target.account.id}`,
      { limit: 5, windowMs: PASSWORD_OTP_RATE_WINDOW_MS }
    );
    if (!accountLimit.allowed) {
      return sendPasswordOtpRateLimit(res, accountLimit);
    }
    const email = normalizeEmail(target.account.email);
    if (!isValidEmail(email)) {
      return res.status(400).json({
        ok: false,
        code: "EMAIL_REQUIRED",
        message: "No valid registered email address is linked to this account. Please contact the administrator."
      });
    }
    const provider = resolveEmailProvider();
    if (!provider.configured) {
      console.error(`[password-otp] Email delivery is not configured (${provider.provider}); missing: ${(provider.missing || []).join(", ")}`);
      return res.status(503).json({
        ok: false,
        code: "EMAIL_NOT_CONFIGURED",
        message: "Email OTP delivery is not configured yet. Please contact the administrator."
      });
    }

    const otp = generatePasswordOtp();
    const ttlMinutes = passwordOtpTtlMinutes();
    const delivery = await sendEmailOtp({ to: email, otp, ttlMinutes });
    if (!delivery.ok) {
      console.error(`[password-otp] ${delivery.provider} delivery failed for ${target.account.full_name}: ${delivery.detail || delivery.error}`);
      if (delivery.error === "EMAIL_NOT_CONFIGURED") {
        return res.status(503).json({ ok: false, code: "EMAIL_NOT_CONFIGURED", message: "Email OTP delivery is not configured yet. Please contact the administrator." });
      }
      return res.status(502).json({
        ok: false,
        code: "EMAIL_DELIVERY_FAILED",
        message: "We could not send the OTP email right now. Please try again shortly or contact the administrator."
      });
    }

    const request = createPasswordChangeRequest({
      student: { ...target.account, role: target.role, email },
      accountSource: target.source,
      otpHash: hashPasswordOtp(otp),
      otpExpiresAt: new Date(Date.now() + ttlMinutes * 60 * 1000).toISOString(),
      delivery: {
        status: "sent",
        channel: "email",
        provider: delivery.provider,
        reference: delivery.reference,
        sentAt: new Date().toISOString()
      }
    });
    const emailHint = maskEmail(email);
    return res.status(202).json({
      ok: true,
      pending: true,
      approvalRequired: true,
      requestId: request.id,
      emailHint,
      message: `A 6-digit code was sent by email to ${emailHint}. Your request is pending supervisor approval; after it is approved, enter the code here to finish.`
    });
  } catch (error) {
    console.error("Password change request error:", error.message);
    return res.status(500).json({ ok: false, message: "Could not start the password change request." });
  }
});

app.post("/api/auth/change-password/resend", async (req, res) => {
  const { requestId } = req.body ?? {};
  if (!requestId) {
    return res.status(400).json({ ok: false, message: "Request ID is required." });
  }
  try {
    const request = getPasswordChangeRequest(requestId);
    if (!request) {
      return res.status(404).json({ ok: false, code: "REQUEST_NOT_FOUND", message: "Password request not found." });
    }
    if (request.status === "denied") {
      return res.status(403).json({ ok: false, code: "REQUEST_DENIED", message: "Your password change request was declined. Submit a new request." });
    }
    if (request.status === "completed") {
      return res.status(409).json({ ok: false, code: "REQUEST_ALREADY_COMPLETED", message: "This password request has already been completed." });
    }
    if (!["pending", "approved"].includes(request.status)) {
      return res.status(409).json({ ok: false, code: "REQUEST_NOT_ACTIVE", message: "This password request is no longer active." });
    }
    const limit = consumeRateLimit(`password-otp:resend:${request.id}`, { limit: 5, windowMs: PASSWORD_OTP_RATE_WINDOW_MS });
    if (!limit.allowed) {
      return sendPasswordOtpRateLimit(res, limit);
    }
    const email = normalizeEmail(request.student_email);
    if (!isValidEmail(email)) {
      return res.status(400).json({ ok: false, code: "EMAIL_REQUIRED", message: "No valid registered email address is linked to this account. Please contact the administrator." });
    }
    const provider = resolveEmailProvider();
    if (!provider.configured) {
      return res.status(503).json({ ok: false, code: "EMAIL_NOT_CONFIGURED", message: "Email OTP delivery is not configured yet. Please contact the administrator." });
    }
    const otp = generatePasswordOtp();
    const ttlMinutes = passwordOtpTtlMinutes();
    const delivery = await sendEmailOtp({ to: email, otp, ttlMinutes });
    if (!delivery.ok) {
      console.error(`[password-otp] resend via ${delivery.provider} failed for ${request.student_name}: ${delivery.detail || delivery.error}`);
      return res.status(delivery.error === "EMAIL_NOT_CONFIGURED" ? 503 : 502).json({
        ok: false,
        code: delivery.error === "EMAIL_NOT_CONFIGURED" ? "EMAIL_NOT_CONFIGURED" : "EMAIL_DELIVERY_FAILED",
        message: delivery.error === "EMAIL_NOT_CONFIGURED"
          ? "Email OTP delivery is not configured yet. Please contact the administrator."
          : "We could not resend the OTP email right now. Please try again shortly."
      });
    }
    const renewed = renewPasswordChangeRequestOtp(request.id, {
      otpHash: hashPasswordOtp(otp),
      otpExpiresAt: new Date(Date.now() + ttlMinutes * 60 * 1000).toISOString(),
      delivery: {
        status: "sent",
        channel: "email",
        provider: delivery.provider,
        reference: delivery.reference,
        sentAt: new Date().toISOString()
      }
    });
    if (renewed.error) {
      return res.status(409).json({ ok: false, code: renewed.error, message: "This password request can no longer be updated. Submit a new request." });
    }
    const emailHint = maskEmail(email);
    return res.json({
      ok: true,
      requestId: request.id,
      emailHint,
      message: `A new 6-digit code was sent by email to ${emailHint}. ${request.status === "approved" ? "Your request is approved; enter the new code to finish." : "Your request is still awaiting supervisor approval."}`
    });
  } catch (error) {
    console.error("Password OTP resend error:", error.message);
    return res.status(500).json({ ok: false, message: "Could not resend the OTP right now." });
  }
});

app.post("/api/auth/change-password/complete", async (req, res) => {
  const { requestId, otp, newPassword } = req.body ?? {};
  if (!requestId || !otp || !newPassword) {
    return res.status(400).json({ ok: false, message: "Request ID, one-time password, and new password are required." });
  }
  const normalizedOtp = normalizeOtpInput(otp);
  if (!/^\d{6}$/.test(normalizedOtp)) {
    return res.status(400).json({ ok: false, code: "INVALID_OTP_FORMAT", message: "Enter the 6-digit code sent to your mobile." });
  }

  try {
    const result = await completePasswordChangeRequest(requestId, hashPasswordOtp(normalizedOtp), String(newPassword));
    if (result.error === "REQUEST_NOT_APPROVED") {
      return res.status(403).json({ ok: false, code: result.error, message: "Your request is still awaiting supervisor approval. Please try again once it is approved." });
    }
    if (result.error === "REQUEST_DENIED") {
      return res.status(403).json({ ok: false, code: result.error, message: "Your password change request was declined. Submit a new request or contact the administrator." });
    }
    if (result.error === "REQUEST_ALREADY_COMPLETED") {
      return res.status(409).json({ ok: false, code: result.error, message: "This password request has already been completed. You can log in with your new password." });
    }
    if (result.error === "REQUEST_NOT_FOUND") {
      return res.status(404).json({ ok: false, code: result.error, message: "Password request not found. Submit a new request." });
    }
    if (result.error === "INVALID_OTP") {
      return res.status(401).json({
        ok: false,
        code: result.error,
        attemptsRemaining: result.attemptsRemaining,
        message: `The one-time password is incorrect.${typeof result.attemptsRemaining === "number" ? ` ${result.attemptsRemaining} attempt${result.attemptsRemaining === 1 ? "" : "s"} remaining.` : ""}`
      });
    }
    if (result.error === "TOO_MANY_ATTEMPTS") {
      return res.status(429).json({ ok: false, code: result.error, message: "Too many incorrect attempts. Use Resend code to get a fresh OTP, or submit a new request." });
    }
    if (result.error === "OTP_EXPIRED") {
      return res.status(401).json({ ok: false, code: result.error, message: "The one-time password has expired. Use Resend code to get a new one." });
    }
    if (result.error === "PASSWORD_TOO_SHORT") {
      return res.status(400).json({ ok: false, code: result.error, message: "New password must be at least 6 characters." });
    }
    if (result.error === "ACCOUNT_NOT_APPROVED") {
      return res.status(403).json({ ok: false, code: result.error, message: "This account is not active. Contact the administrator for help." });
    }
    if (result.error) {
      return res.status(404).json({ ok: false, code: result.error, message: "The account for this password request could not be found." });
    }
    // A supervisor-approved email-OTP reset is also the recovery path when the
    // user has lost their authenticator app. Requiring a fresh setup afterwards
    // avoids locking them out while keeping the reset gated by admin approval.
    if (result.request?.account_source && result.request?.role && result.request?.student_id) {
      await clearTotpForAccount({
        source: result.request.account_source,
        role: result.request.role,
        id: result.request.student_id
      });
    }
    const deliveries = await sendPasswordUpdatedNotification({ student: result.student });
    return res.json({
      ok: true,
      message: `Password updated for ${result.student.full_name}. You can now log in with the new password.`,
      deliveries
    });
  } catch (error) {
    console.error("Password change completion error:", error.message);
    return res.status(500).json({ ok: false, message: "Could not update the password right now." });
  }
});

app.post("/api/admin/users", async (req, res) => {
  const actor = requirePrivilegedActor(req, res);
  if (!actor) {
    return;
  }

  const {
    fullName,
    phone = "",
    email = "",
    password,
    role = "student",
    status = "approved",
    qualification = "",
    specialization = "",
    dateOfBirth = "",
    gender = "",
    addressLine1 = "",
    addressLine2 = "",
    city = "",
    state = "",
    country = "",
    postalCode = "",
    grade = "",
    subjects = "",
    requireCompleteProfile = false
  } = req.body ?? {};
  const normalizedName = String(fullName || "").trim();
  const normalizedPhone = String(phone || "").trim();
  const normalizedEmail = String(email || "").trim().toLowerCase();
  const normalizedPassword = String(password || "");
  const normalizedRole = String(role || "student").trim().toLowerCase();
  const normalizedStatus = String(status || "approved").trim().toLowerCase() === "pending" ? "pending" : "approved";
  const normalizedSubjects = [...new Set(String(subjects || "").split(/[,\n;]+/).map((item) => item.trim()).filter(Boolean))].join(", ");
  const cleanedProfile = {
    dateOfBirth: String(dateOfBirth || "").trim(),
    gender: String(gender || "").trim().toLowerCase(),
    addressLine1: String(addressLine1 || "").trim(),
    addressLine2: String(addressLine2 || "").trim(),
    city: String(city || "").trim(),
    state: String(state || "").trim(),
    country: String(country || "").trim().toUpperCase(),
    postalCode: String(postalCode || "").trim(),
    grade: String(grade || "").trim(),
    subjects: normalizedSubjects
  };
  const allowedRoles = ["student", "teacher", "admin", "supervisor", "engineer", "accounts"];

  if (!normalizedName || (!normalizedPhone && !normalizedEmail) || !normalizedPassword) {
    return res.status(400).json({ ok: false, message: "Full name, at least one contact (phone or email), and a password are required." });
  }
  if (!allowedRoles.includes(normalizedRole)) {
    return res.status(400).json({ ok: false, message: "Choose a valid role for the new account." });
  }
  if (normalizedPassword.length < 6) {
    return res.status(400).json({ ok: false, message: "Password must be at least 6 characters." });
  }
  if (normalizedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    return res.status(400).json({ ok: false, message: "Enter a valid email address." });
  }
  if (requireCompleteProfile && ["student", "teacher"].includes(normalizedRole)) {
    const missing = missingMandatoryProfileLabels(
      {
        fullName: normalizedName,
        phone: normalizedPhone,
        email: normalizedEmail,
        dateOfBirth: cleanedProfile.dateOfBirth,
        gender: cleanedProfile.gender,
        addressLine1: cleanedProfile.addressLine1,
        addressLine2: cleanedProfile.addressLine2,
        city: cleanedProfile.city,
        state: cleanedProfile.state,
        country: cleanedProfile.country,
        postalCode: cleanedProfile.postalCode,
        grade: cleanedProfile.grade,
        subjects: cleanedProfile.subjects,
        qualification,
        specialization
      },
      { role: normalizedRole, academic: true, dobGender: true, cityState: true }
    );
    if (missing.length) {
      return res.status(400).json({ ok: false, message: mandatoryProfileMessage(missing) });
    }
    if (cleanedProfile.dateOfBirth && (!/^\d{4}-\d{2}-\d{2}$/.test(cleanedProfile.dateOfBirth) || cleanedProfile.dateOfBirth > new Date().toISOString().slice(0, 10))) {
      return res.status(400).json({ ok: false, message: "Date of birth must be a valid date that is not in the future." });
    }
  }
  if (cleanedProfile.grade.length > 80 || cleanedProfile.subjects.length > 500) {
    return res.status(400).json({ ok: false, message: "Grade must be 80 characters or fewer and subjects 500 characters or fewer." });
  }
  if ([cleanedProfile.addressLine1, cleanedProfile.addressLine2].some((value) => value.length > 200) || cleanedProfile.city.length > 100 || cleanedProfile.state.length > 100 || cleanedProfile.country.length > 60 || cleanedProfile.postalCode.length > 20) {
    return res.status(400).json({ ok: false, message: "One of the address fields is too long." });
  }

  try {
    let created = null;
    let accountSource = "local";
    if (["student", "teacher"].includes(normalizedRole) && isAuthDbConfigured()) {
      created = await registerAccount({
        fullName: normalizedName,
        email: normalizedEmail,
        phone: normalizedPhone,
        password: normalizedPassword,
        qualification: normalizedRole === "teacher" ? String(qualification || "").trim() : "",
        specialization: normalizedRole === "teacher" ? String(specialization || "").trim() : "",
        ...cleanedProfile,
        grade: normalizedRole === "student" ? cleanedProfile.grade : "",
        subjects: normalizedRole === "student" ? cleanedProfile.subjects : "",
        role: normalizedRole,
        status: normalizedStatus
      });
      accountSource = "postgres";
    }
    if (!created) {
      created = createStudent({
        fullName: normalizedName,
        email: normalizedEmail,
        phone: normalizedPhone,
        password: normalizedPassword,
        qualification: String(qualification || "").trim(),
        specialization: String(specialization || "").trim(),
        dateOfBirth: cleanedProfile.dateOfBirth,
        gender: cleanedProfile.gender,
        addressLine1: cleanedProfile.addressLine1,
        addressLine2: cleanedProfile.addressLine2,
        city: cleanedProfile.city,
        state: cleanedProfile.state,
        country: cleanedProfile.country,
        postalCode: cleanedProfile.postalCode,
        grade: normalizedRole === "student" ? cleanedProfile.grade : "",
        subjects: normalizedRole === "student" ? cleanedProfile.subjects : "",
        role: normalizedRole,
        status: normalizedStatus
      });
    }
    const roleLabel = normalizedRole === "teacher" ? "an educator" : normalizedRole === "student" ? "a student" : `a ${normalizedRole}`;
    const loginHint = normalizedEmail || normalizedPhone;
    return res.status(201).json({
      ok: true,
      message: `${created.full_name} has been added as ${roleLabel}. They can sign in now with ${loginHint}.`,
      student: sanitizeStudent(created),
      accountSource
    });
  } catch (error) {
    if (String(error?.message || "").includes("UNIQUE constraint failed") || error?.code === "23505") {
      return res.status(409).json({ ok: false, message: "A user with this phone or email already exists." });
    }
    if (String(error?.message || "") === "MISSING_REQUIRED_FIELDS") {
      return res.status(400).json({ ok: false, message: "Full name, at least one contact (phone or email), and a password are required." });
    }
    console.error("Admin create user failed:", error?.message || error);
    return res.status(500).json({ ok: false, message: "Could not save the new account. Please try again." });
  }
});

app.post("/api/admin/users/list", async (req, res) => {
  const actor = requirePrivilegedActor(req, res);
  if (!actor) {
    return;
  }

  let registeredAccounts = [];
  try {
    registeredAccounts = await listRegisteredAccounts();
  } catch (error) {
    console.error("Registered account list error:", error.message);
  }
  let accountsRoster = { students: [], teachers: [], mappings: [] };
  try {
    accountsRoster = await getRosterDirectory();
  } catch (error) {
    console.error("Accounts roster lookup error:", error.message);
  }
  try {
    const rosterProfiles = await listRosterProfiles();
    accountsRoster.students = (accountsRoster.students || []).map((entry) => {
      const profile = rosterProfiles.get(`student:${entry.student_id}`);
      return {
        ...entry,
        phone: profile?.phone || "",
        email: profile?.email || "",
        grade: profile?.grade || "",
        subjects: profile?.subjects || "",
        dob: profile?.dob || "",
        gender: profile?.gender || "",
        address_line1: profile?.address_line1 || "",
        address_line2: profile?.address_line2 || "",
        city: profile?.city || "",
        state: profile?.state || "",
        country_code: profile?.country_code || "",
        postal_code: profile?.postal_code || "",
        directory_status: profile?.status === "exited" ? "exited" : "active",
        qualification: "",
        specialization: "",
        hasDirectoryProfile: Boolean(profile)
      };
    });
    accountsRoster.teachers = (accountsRoster.teachers || []).map((entry) => {
      const profile = rosterProfiles.get(`teacher:${entry.clt_id}`);
      return {
        ...entry,
        phone: profile?.phone || "",
        email: profile?.email || "",
        qualification: profile?.qualification || "",
        specialization: profile?.specialization || "",
        dob: profile?.dob || "",
        gender: profile?.gender || "",
        address_line1: profile?.address_line1 || "",
        address_line2: profile?.address_line2 || "",
        city: profile?.city || "",
        state: profile?.state || "",
        country_code: profile?.country_code || "",
        postal_code: profile?.postal_code || "",
        directory_status: profile?.status === "exited" ? "exited" : "active",
        hasDirectoryProfile: Boolean(profile)
      };
    });
  } catch (error) {
    console.error("Roster profile overlay error:", error.message);
  }
  const databaseUsers = registeredAccounts.map((student) => sanitizeAdminUser(student, "postgres"));
  const localUsers = listStudents().map((student) => sanitizeAdminUser(student, "local"));
  // Prefer PostgreSQL accounts when the same login exists in both stores; the
  // PostgreSQL account is authoritative for student/educator login. Matching by
  // role + email OR role + phone avoids showing a local mirror twice when the
  // two stores hold different email aliases for the same person.
  const seenIdentityKeys = new Set();
  const users = [];
  for (const user of [...databaseUsers, ...localUsers]) {
    const keys = adminUserIdentityKeys(user);
    if (keys.some((key) => seenIdentityKeys.has(key))) {
      continue;
    }
    keys.forEach((key) => seenIdentityKeys.add(key));
    users.push(user);
  }
  return res.json({
    ok: true,
    message: `User list generated by ${actor.full_name}.`,
    users,
    assignments: listAssignments(),
    classes: listAllClasses(),
    accountsRoster,
    approvalContacts: getApprovalContacts(),
    notifications: listApprovalNotifications(),
    passwordChangeRequests: listPasswordChangeRequests()
  });
});

app.post("/api/admin/users/update", async (req, res) => {
  const actor = requirePrivilegedActor(req, res);
  if (!actor) {
    return;
  }

  const body = req.body ?? {};
  const requireCompleteProfile = Boolean(body.requireCompleteProfile);
  const requestedRole = String(body.targetRole ?? body.role ?? "").trim().toLowerCase();
  const targetRole = requestedRole === "educator" ? "teacher" : requestedRole;
  if (!["student", "teacher"].includes(targetRole)) {
    return res.status(400).json({ ok: false, message: "Only student and educator accounts can be edited." });
  }
  const requestedSource = String(body.targetSource ?? body.accountSource ?? "").trim().toLowerCase();
  const targetSource = ["postgres", "postgresql", "db", "database"].includes(requestedSource)
    ? "postgres"
    : ["local", "json"].includes(requestedSource)
      ? "local"
      : ["roster", "accounts_roster", "accounts"].includes(requestedSource)
        ? "roster"
        : "";
  if (!targetSource) {
    return res.status(400).json({ ok: false, message: "Specify whether the account is stored in PostgreSQL, the local account store, or the Accounts roster." });
  }

  const fullName = String(body.fullName ?? body.full_name ?? "").trim();
  if (!fullName) {
    return res.status(400).json({ ok: false, message: "Full name is required." });
  }
  if (fullName.length > 160) {
    return res.status(400).json({ ok: false, message: "Full name must be 160 characters or fewer." });
  }

  const normalizedSubjects = [...new Set(String(body.subjects ?? "").split(/[,\n;]+/).map((item) => item.trim()).filter(Boolean))].join(", ");
  const profileExtras = {
    dateOfBirth: String(body.dateOfBirth ?? body.dob ?? "").trim(),
    gender: String(body.gender ?? "").trim().toLowerCase(),
    addressLine1: String(body.addressLine1 ?? body.address_line1 ?? "").trim(),
    addressLine2: String(body.addressLine2 ?? body.address_line2 ?? "").trim(),
    city: String(body.city ?? "").trim(),
    state: String(body.state ?? "").trim(),
    country: String(body.country ?? body.country_code ?? "").trim().toUpperCase(),
    postalCode: String(body.postalCode ?? body.postal_code ?? "").trim(),
    grade: targetRole === "student" ? String(body.grade ?? "").trim() : "",
    subjects: targetRole === "student" ? normalizedSubjects : ""
  };
  if (profileExtras.grade.length > 80 || profileExtras.subjects.length > 500) {
    return res.status(400).json({ ok: false, message: "Grade must be 80 characters or fewer and subjects 500 characters or fewer." });
  }
  if ([profileExtras.addressLine1, profileExtras.addressLine2].some((value) => value.length > 200) || profileExtras.city.length > 100 || profileExtras.state.length > 100 || profileExtras.country.length > 60 || profileExtras.postalCode.length > 20) {
    return res.status(400).json({ ok: false, message: "One of the address fields is too long." });
  }
  if (profileExtras.dateOfBirth && !/^\d{4}-\d{2}-\d{2}$/.test(profileExtras.dateOfBirth)) {
    return res.status(400).json({ ok: false, message: "Date of birth must use YYYY-MM-DD." });
  }

  if (targetSource === "roster") {
    const targetIdentifier = String(body.targetIdentifier ?? body.identifier ?? "").trim();
    if (!targetIdentifier) {
      return res.status(400).json({ ok: false, message: "The Accounts roster ID is required." });
    }
    if (targetIdentifier.length > 80) {
      return res.status(400).json({ ok: false, message: "The Accounts roster ID is too long." });
    }
    const rosterPhone = String(body.phone ?? "").trim();
    const rosterEmail = String(body.email ?? "").trim().toLowerCase();
    const rosterQualification = targetRole === "teacher" ? String(body.qualification ?? "").trim() : "";
    const rosterSpecialization = targetRole === "teacher" ? String(body.specialization ?? "").trim() : "";
    if (requireCompleteProfile) {
      const missing = missingMandatoryProfileLabels(
        { fullName, phone: rosterPhone, email: rosterEmail, qualification: rosterQualification, specialization: rosterSpecialization, ...profileExtras },
        { role: targetRole, academic: true, dobGender: true, cityState: true }
      );
      if (missing.length) {
        return res.status(400).json({ ok: false, message: mandatoryProfileMessage(missing) });
      }
      if (profileExtras.dateOfBirth && (!/^\d{4}-\d{2}-\d{2}$/.test(profileExtras.dateOfBirth) || profileExtras.dateOfBirth > new Date().toISOString().slice(0, 10))) {
        return res.status(400).json({ ok: false, message: "Date of birth must be a valid date that is not in the future." });
      }
    }
    if (rosterPhone.length > 40) {
      return res.status(400).json({ ok: false, message: "Phone number is too long." });
    }
    if (rosterEmail && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rosterEmail) || rosterEmail.length > 200)) {
      return res.status(400).json({ ok: false, message: "Enter a valid email address." });
    }
    if (rosterQualification.length > 160 || rosterSpecialization.length > 160) {
      return res.status(400).json({ ok: false, message: "Qualification and specialization must be 160 characters or fewer." });
    }
    try {
      const rowsUpdated = await renameRosterPerson({ role: targetRole, identifier: targetIdentifier, fullName });
      if (!rowsUpdated) {
        return res.status(404).json({ ok: false, message: "Accounts roster record not found." });
      }
      await upsertRosterProfile({
        role: targetRole,
        identifier: targetIdentifier,
        phone: rosterPhone,
        email: rosterEmail,
        qualification: rosterQualification,
        specialization: rosterSpecialization,
        ...profileExtras
      });
      return res.json({
        ok: true,
        message: `${fullName}'s directory details have been updated by ${actor.full_name}. This roster record does not create a login account.`,
        mirrored: false,
        mirror_warning: null,
        roster: {
          role: targetRole,
          identifier: targetIdentifier,
          full_name: fullName,
          phone: rosterPhone,
          email: rosterEmail,
          qualification: rosterQualification,
          specialization: rosterSpecialization
        },
        rows_updated: rowsUpdated
      });
    } catch (error) {
      console.error("Admin roster update failed:", error.message);
      if (error?.code === "ROSTER_PROFILE_DB_REQUIRED") {
        return res.status(503).json({ ok: false, message: "Directory profile storage is not configured." });
      }
      return res.status(500).json({ ok: false, message: "Could not update the Accounts roster details." });
    }
  }

  const targetId = Number(body.targetId ?? body.userId);
  if (!Number.isFinite(targetId) || targetId <= 0) {
    return res.status(400).json({ ok: false, message: "A valid account id is required." });
  }
  const phone = String(body.phone ?? "").trim();
  const email = String(body.email ?? "").trim().toLowerCase();
  const qualification = targetRole === "teacher" ? String(body.qualification ?? "").trim() : "";
  const specialization = targetRole === "teacher" ? String(body.specialization ?? "").trim() : "";
  if (requireCompleteProfile) {
    const missing = missingMandatoryProfileLabels(
      { fullName, phone, email, qualification, specialization, ...profileExtras },
      { role: targetRole, academic: true, dobGender: true, cityState: true }
    );
    if (missing.length) {
      return res.status(400).json({ ok: false, message: mandatoryProfileMessage(missing) });
    }
    if (profileExtras.dateOfBirth && (!/^\d{4}-\d{2}-\d{2}$/.test(profileExtras.dateOfBirth) || profileExtras.dateOfBirth > new Date().toISOString().slice(0, 10))) {
      return res.status(400).json({ ok: false, message: "Date of birth must be a valid date that is not in the future." });
    }
  }
  if (!phone && !email) {
    return res.status(400).json({ ok: false, message: "Provide at least one phone number or email address." });
  }
  if (phone.length > 40) {
    return res.status(400).json({ ok: false, message: "Phone number is too long." });
  }
  if (email && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200)) {
    return res.status(400).json({ ok: false, message: "Enter a valid email address." });
  }
  if (qualification.length > 160 || specialization.length > 160) {
    return res.status(400).json({ ok: false, message: "Qualification and specialization must be 160 characters or fewer." });
  }

  const profile = { role: targetRole, fullName, phone, email, qualification, specialization, ...profileExtras };
  const newPassword = String(body.newPassword ?? "");
  const confirmPassword = String(body.confirmPassword ?? "");
  const passwordChangeRequested = Boolean(newPassword || confirmPassword);
  if (passwordChangeRequested) {
    if (!newPassword) {
      return res.status(400).json({ ok: false, message: "Enter a new password." });
    }
    if (newPassword !== confirmPassword) {
      return res.status(400).json({ ok: false, message: "New password and Confirm password do not match." });
    }
    if (newPassword.length < 6) {
      return res.status(400).json({ ok: false, message: "New password must be at least 6 characters." });
    }
    if (newPassword.length > 200) {
      return res.status(400).json({ ok: false, message: "New password is too long." });
    }
  }
  try {
    const primary = targetSource === "postgres"
      ? await getRegisteredAccountById(targetRole, targetId)
      : findLocalAccountById(targetRole, targetId);
    if (!primary) {
      return res.status(404).json({ ok: false, message: "Account not found in the selected store." });
    }

    // The other store may hold a linked copy of the same person. Match it using
    // the target's current contact details before applying the change.
    let mirror = null;
    let mirrorStore = "";
    if (targetSource === "postgres") {
      mirror = findLocalAccountByContact({ role: targetRole, phone: primary.phone, email: primary.email });
      mirrorStore = "local";
    } else {
      mirror = await findRegisteredAccountByContact({ role: targetRole, phone: primary.phone, email: primary.email });
      mirrorStore = "postgres";
    }

    let updated = null;
    let mirrorUpdated = false;
    let mirrorWarning = null;
    if (targetSource === "postgres") {
      updated = await updateRegisteredAccountProfile({ ...profile, id: primary.id });
      if (!updated) {
        return res.status(404).json({ ok: false, message: "Account not found in the selected store." });
      }
      if (mirror) {
        try {
          mirrorUpdated = Boolean(updateLocalAccountProfile({ ...profile, id: mirror.id }));
        } catch (mirrorError) {
          mirrorWarning = String(mirrorError.message) === "PROFILE_CONFLICT"
            ? "The linked local account uses the same phone or email as another local record."
            : "The linked local account could not be updated.";
          console.error("Admin profile local mirror failed:", mirrorError.message);
        }
      }
    } else {
      try {
        updated = updateLocalAccountProfile({ ...profile, id: primary.id });
      } catch (localError) {
        if (String(localError.message) === "PROFILE_CONFLICT") {
          return res.status(409).json({ ok: false, message: "That phone number or email already belongs to another account." });
        }
        if (String(localError.message) === "PROFILE_REQUIRED") {
          return res.status(400).json({ ok: false, message: "Full name and at least one contact are required." });
        }
        throw localError;
      }
      if (!updated) {
        return res.status(404).json({ ok: false, message: "Account not found in the selected store." });
      }
      if (mirror) {
        try {
          const mirrored = await updateRegisteredAccountProfile({ ...profile, id: mirror.id });
          mirrorUpdated = Boolean(mirrored);
        } catch (mirrorError) {
          mirrorWarning = String(mirrorError.code) === "23505"
            ? "The linked PostgreSQL account uses the same phone or email as another record."
            : "The linked PostgreSQL account could not be updated.";
          console.error("Admin profile PostgreSQL mirror failed:", mirrorError.message);
        }
      }
    }

    let passwordUpdated = false;
    let passwordWarning = null;
    if (passwordChangeRequested) {
      try {
        if (targetSource === "postgres") {
          const changed = await updateRegisteredAccountPassword(targetRole, targetId, newPassword);
          if (!changed) {
            return res.status(404).json({ ok: false, message: "Account not found in the selected store." });
          }
          passwordUpdated = true;
          if (mirror) {
            try {
              updateLocalAccountPassword(targetRole, mirror.id, newPassword);
            } catch (mirrorPasswordError) {
              passwordWarning = "The linked local account password could not be synced.";
              console.error("Admin password local mirror failed:", mirrorPasswordError.message);
            }
          }
        } else {
          const changed = updateLocalAccountPassword(targetRole, targetId, newPassword);
          if (!changed) {
            return res.status(404).json({ ok: false, message: "Account not found in the selected store." });
          }
          passwordUpdated = true;
          if (mirror) {
            try {
              await updateRegisteredAccountPassword(targetRole, mirror.id, newPassword);
            } catch (mirrorPasswordError) {
              passwordWarning = "The linked PostgreSQL account password could not be synced.";
              console.error("Admin password PostgreSQL mirror failed:", mirrorPasswordError.message);
            }
          }
        }
      } catch (passwordError) {
        console.error("Admin password update failed:", passwordError.message);
        return res.status(500).json({ ok: false, message: "The profile could not be updated because the password change failed." });
      }
    }

    let message = `${updated.full_name}'s profile has been updated by ${actor.full_name}.`;
    if (mirrorUpdated) {
      message += ` The linked ${mirrorStore === "postgres" ? "PostgreSQL" : "local"} account record was synced.`;
    }
    if (passwordChangeRequested && passwordUpdated) {
      message += " The new password is active for future sign-ins.";
    }
    if (passwordWarning) {
      message += ` ${passwordWarning}`;
    }
    if (mirrorWarning) {
      message += ` ${mirrorWarning}`;
    }
    return res.json({
      ok: true,
      message,
      user: sanitizeAdminUser(updated, targetSource),
      mirrored: mirrorUpdated,
      mirror_warning: mirrorWarning,
      passwordUpdated
    });
  } catch (error) {
    if (String(error?.code) === "23505") {
      return res.status(409).json({ ok: false, message: "That phone number or email already belongs to another account." });
    }
    console.error("Admin profile update failed:", error.message);
    return res.status(500).json({ ok: false, message: "Could not update the account." });
  }
});

app.post("/api/assignments/mine", (req, res) => {
  const { phone, identifier, password } = req.body ?? {};
  const loginId = String(phone || identifier || "").trim();
  if (!loginId || !password) {
    return res.status(400).json({ ok: false, message: "Username/phone and password are required." });
  }
  const actor = authenticateStudent(loginId, String(password));
  if (!actor) {
    return res.status(401).json({ ok: false, message: "Invalid login credentials." });
  }
  return res.json({
    ok: true,
    assignments: getAssignmentsForUser(actor)
  });
});

app.post("/api/classes/mine", async (req, res) => {
  const { phone, identifier, password } = req.body ?? {};
  const loginId = String(phone || identifier || "").trim();
  const actor = (loginId && password ? authenticateStudent(loginId, String(password)) : null)
    || await resolveSessionAccount(req);
  if (!actor) {
    return res.status(401).json({ ok: false, message: "Invalid login credentials." });
  }
  const classes = getClassesForUser(actor);
  try {
    const fromAccounts = await getMonthlyClassCounts({
      fullName: actor.full_name,
      role: actor.role,
      monthKey: classes.month_key
    });
    if (fromAccounts && Number(fromAccounts.eligible) > 0) {
      classes.eligible = Number(fromAccounts.eligible);
      classes.pending = Number(fromAccounts.pending);
      if (fromAccounts.month_label) {
        classes.month_label = fromAccounts.month_label;
      }
    }
  } catch (_error) {
    // JSON class quotas remain when accounts data is unavailable.
  }
  return res.json({ ok: true, classes, assignments: getAssignmentsForUser(actor) });
});

async function listActiveInstantRoomRows() {
  const memoryRows = listActiveJunnuDirectRooms();
  if (!isAuthDbConfigured()) {
    return memoryRows;
  }
  const dbRows = await listActiveDirectRooms();
  return dbRows.length ? dbRows : memoryRows;
}

function hydrateInstantLiveRoom(row, assignment) {
  if (!assignment?.student || !assignment?.teacher) {
    return null;
  }
  const nowIso = new Date().toISOString();
  const activeNames = Array.isArray(row.names) ? row.names.filter(Boolean) : [];
  const subject = String(assignment.teacher?.specialization || "").trim() || "Instant live class";
  return {
    id: assignment.id,
    meeting_id: null,
    room_id: String(row.room_id || `Direct-${assignment.id}`),
    kind: "o2o",
    subject,
    title: subject,
    mode_label: "o2o",
    platform: "Junnu",
    starts_at: nowIso,
    started_at: nowIso,
    status: "live",
    duration_min: 60,
    student_id: assignment.student_id,
    teacher_id: assignment.teacher_id,
    student: assignment.student,
    teacher: assignment.teacher,
    participant_ids: [assignment.student_id, assignment.teacher_id].filter(Boolean),
    active_peer_count: Number(row.peer_count) || activeNames.length,
    active_names: activeNames,
    last_seen: row.last_seen,
    instant: true
  };
}

app.post("/api/classes/live-rooms", async (req, res) => {
  const { phone, identifier, password } = req.body ?? {};
  const loginId = String(phone || identifier || "").trim();
  const actor = (loginId && password ? authenticateStudent(loginId, String(password)) : null)
    || await resolveSessionAccount(req);
  if (!actor) {
    return res.status(401).json({ ok: false, message: "Invalid login credentials." });
  }
  const role = String(actor.role || "").toLowerCase();
  if (!["student", "teacher", "admin", "supervisor"].includes(role)) {
    return res.status(403).json({ ok: false, message: "Only students, educators, and supervisors can view live classrooms." });
  }
  try {
    await refreshAssignmentsCache(true);
    const activeRows = await listActiveInstantRoomRows();
    const assignments = getAssignmentsForUser(actor);
    const rooms = activeRows.map((row) => {
      const match = String(row.room_id || "").match(/^Direct-(\d+)$/i);
      const assignmentId = match ? Number(match[1]) : 0;
      const assignment = assignments.find((item) => Number(item.id) === assignmentId);
      return hydrateInstantLiveRoom(row, assignment);
    }).filter(Boolean);
    return res.json({ ok: true, rooms });
  } catch (error) {
    console.error("Live classroom list failed:", error.message);
    return res.status(500).json({ ok: false, message: "Could not load live classrooms." });
  }
});

app.post("/api/meetings", async (req, res) => {
  const { phone, identifier, password, title, kind, startsAt, durationMin, platform, joinUrl, studentIds, teacherIds, recurrence, occurrences } = req.body ?? {};
  const loginId = String(phone || identifier || "").trim();
  const actor = (loginId && password ? authenticateStudent(loginId, String(password)) : null)
    || await resolveSessionAccount(req);
  if (!actor) {
    return res.status(401).json({ ok: false, message: "Invalid login credentials." });
  }
  const role = String(actor.role || "").toLowerCase();
  if (role === "student") {
    return res.status(403).json({ ok: false, message: "Students cannot schedule classes. Join a class when your educator starts or schedules one." });
  }
  if (!["teacher", "admin", "supervisor"].includes(role)) {
    return res.status(403).json({ ok: false, message: "Only educators and supervisors can schedule calls." });
  }
  try {
    const assignments = getAssignmentsForUser(actor);
    const assignedStudentIds = assignments.map((item) => Number(item.student_id));
    const normalizedKind = normalizeMeetingKind(kind);
    const nextStudentIds = Array.isArray(studentIds) ? studentIds : [studentIds];
    const nextTeacherIds = role === "teacher"
      ? (normalizedKind === "o2m" ? [actor.id] : [actor.id, ...(Array.isArray(teacherIds) ? teacherIds : [])])
      : (Array.isArray(teacherIds) ? teacherIds : [teacherIds]);
    if (role === "teacher") {
      const allowed = new Set(assignedStudentIds);
      if (nextStudentIds.some((id) => !allowed.has(Number(id)))) {
        return res.status(403).json({ ok: false, message: "You can only schedule calls with students mapped to you." });
      }
    }
    const repeatCount = recurrence === "weekly" ? Math.min(52, Math.max(2, Number(occurrences) || 4)) : 1;
    const meetings = Array.from({ length: repeatCount }, (_, index) => {
      const occurrenceStart = new Date(startsAt);
      occurrenceStart.setDate(occurrenceStart.getDate() + index * 7);
      return createMeeting({
        title,
        kind,
        startsAt: occurrenceStart.toISOString(),
        durationMin,
        platform,
        joinUrl,
        hostId: actor.id,
        studentIds: nextStudentIds,
        teacherIds: nextTeacherIds,
        createdBy: actor.full_name,
        recurrence: recurrence === "weekly" ? "weekly" : "none"
      });
    });
    const meeting = meetings[0];
    let registeredAccounts = [];
    try {
      registeredAccounts = await listRegisteredAccounts();
    } catch (error) {
      console.error("Meeting notification account lookup error:", error.message);
    }
    const participants = [...listStudents(), ...registeredAccounts]
      .filter((user, index, list) => list.findIndex((item) => `${item.role}:${item.id}` === `${user.role}:${user.id}`) === index)
      .filter((user) => meeting.participant_ids.includes(Number(user.id)));
    const notifications = await Promise.all(meetings.map((item) => sendMeetingNotifications({ meeting: item, recipients: participants })));
    let pushReminders = [];
    try {
      pushReminders = await Promise.all(meetings.map((item) => scheduleClassRemindersForMeeting({
        meeting: item,
        recipients: meetingPushRecipients(item),
        requestedBy: actor
      })));
    } catch (pushError) {
      console.error("Class reminder push scheduling failed:", pushError.message);
    }
    return res.status(201).json({
      ok: true,
      message: `${repeatCount > 1 ? `${repeatCount} weekly ` : ""}${meeting.mode_label} Junnu call scheduled.`,
      meeting,
      meetingsCreated: meetings,
      notifications,
      pushReminders,
      classes: getClassesForUser(actor),
      meetings: listMeetings()
    });
  } catch (error) {
    if (String(error.message) === "O2O_REQUIRES_PAIR") {
      return res.status(400).json({ ok: false, message: "o2o needs one student and one educator." });
    }
    if (String(error.message) === "M2M_REQUIRES_GROUP") {
      return res.status(400).json({ ok: false, message: "o2m needs one educator and at least two students." });
    }
    if (String(error.message) === "START_REQUIRED") {
      return res.status(400).json({ ok: false, message: "Choose a start time." });
    }
    return res.status(500).json({ ok: false, message: "Could not schedule the call." });
  }
});

app.post("/api/junnu/join", async (req, res) => {
  const actor = await requireJunnuActor(req, res);
  if (!actor) {
    return;
  }
  const roomId = String(req.body?.roomId || "").trim();
  if (!isAllowedJunnuRoomActor(actor, roomId)) {
    return res.status(403).json({
      ok: false,
      message: "This Junnu room is only visible to the mapped educator, student, and admin."
    });
  }
  try {
    let payload;
    if (shouldUseDirectJunnuDb(roomId)) {
      payload = await directJunnuJoin({
        roomId,
        peerId: req.body?.peerId,
        name: req.body?.name || actor.full_name
      });
    } else {
      markSessionStartedByRoom(roomId);
      payload = junnuJoin({
        roomId,
        peerId: req.body?.peerId,
        name: req.body?.name || actor.full_name
      });
    }
    const roomToken = createJunnuRoomToken({ actor, roomId });
    const wsSignalingAvailable = process.env.JUNNU_WS_SIGNALING !== "0";
    const wsPath = process.env.VERCEL === "1" ? "/api/junnu-ws" : "/junnu-ws";
    return res.json({
      ok: true,
      ...payload,
      ...(wsSignalingAvailable ? { wsSignaling: true, wsPath } : {}),
      ...(roomToken ? { roomToken: roomToken.token, roomTokenExpiresAt: roomToken.expiresAt } : {})
    });
  } catch (error) {
    console.error("Junnu join failed:", error.message);
    return res.status(400).json({ ok: false, message: "Could not join Junnu." });
  }
});

app.post("/api/junnu/livekit-token", async (req, res) => {
  const actor = await requireJunnuActor(req, res);
  if (!actor) {
    return;
  }
  const roomId = String(req.body?.roomId || "").trim();
  const peerId = String(req.body?.peerId || "").trim();
  if (!roomId || !peerId) {
    return res.status(400).json({ ok: false, message: "Junnu room and participant are required." });
  }
  if (!isAllowedJunnuRoomActor(actor, roomId)) {
    return res.status(403).json({
      ok: false,
      message: "This Junnu room is only visible to the mapped educator, student, and admin."
    });
  }
  const config = getLiveKitConfig();
  if (!config) {
    return res.status(503).json({
      ok: false,
      code: "LIVEKIT_NOT_CONFIGURED",
      message: "Large-class media is not configured."
    });
  }
  try {
    const issued = await createJunnuLiveKitToken({
      roomId,
      peerId,
      actor,
      config
    });
    return res.json({ ok: true, ...issued });
  } catch (error) {
    console.error("Junnu LiveKit token failed:", error.message);
    return res.status(500).json({
      ok: false,
      message: "Could not start large-class media."
    });
  }
});

app.post("/api/classes/start", async (req, res) => {
  const actor = await requireJunnuActor(req, res);
  if (!actor) {
    return;
  }
  markSessionStartedByRoom(req.body?.roomId);
  settleClassStatuses();
  return res.json({ ok: true, classes: getClassesForUser(actor) });
});

app.post("/api/junnu/signal", async (req, res) => {
  const actor = await requireJunnuActor(req, res);
  if (!actor) {
    return;
  }
  const roomId = String(req.body?.roomId || "").trim();
  if (!isAllowedJunnuRoomActor(actor, roomId)) {
    return res.status(403).json({
      ok: false,
      message: "This Junnu room is only visible to the mapped educator, student, and admin."
    });
  }
  try {
    const payload = shouldUseDirectJunnuDb(roomId)
      ? await directJunnuSignal({
        roomId,
        from: req.body?.from,
        to: req.body?.to,
        type: req.body?.type,
        data: req.body?.data
      })
      : junnuSignal({
        roomId,
        from: req.body?.from,
        to: req.body?.to,
        type: req.body?.type,
        data: req.body?.data
      });
    return res.json({ ok: true, ...payload });
  } catch (error) {
    console.error("Junnu signal failed:", error.message);
    return res.status(400).json({ ok: false, message: "Could not send Junnu signal." });
  }
});

app.post("/api/junnu/poll", async (req, res) => {
  const actor = await requireJunnuActor(req, res);
  if (!actor) {
    return;
  }
  const roomId = String(req.body?.roomId || "").trim();
  if (!isAllowedJunnuRoomActor(actor, roomId)) {
    return res.status(403).json({
      ok: false,
      message: "This Junnu room is only visible to the mapped educator, student, and admin."
    });
  }
  try {
    const payload = shouldUseDirectJunnuDb(roomId)
      ? await directJunnuPoll({
        roomId,
        peerId: req.body?.peerId,
        after: req.body?.after
      })
      : junnuPoll({
        roomId,
        peerId: req.body?.peerId,
        after: req.body?.after
      });
    return res.json({ ok: true, ...payload });
  } catch (error) {
    console.error("Junnu poll failed:", error.message);
    return res.status(400).json({ ok: false, message: "Could not read Junnu room." });
  }
});

app.post("/api/junnu/leave", async (req, res) => {
  const actor = await requireJunnuActor(req, res);
  if (!actor) {
    return;
  }
  const roomId = String(req.body?.roomId || "").trim();
  if (roomId && !isAllowedJunnuRoomActor(actor, roomId)) {
    return res.status(403).json({
      ok: false,
      message: "This Junnu room is only visible to the mapped educator, student, and admin."
    });
  }
  try {
    const payload = shouldUseDirectJunnuDb(roomId)
      ? await directJunnuLeave({ roomId, peerId: req.body?.peerId })
      : junnuLeave({ roomId, peerId: req.body?.peerId });
    return res.json({ ok: true, ...payload });
  } catch (error) {
    console.error("Junnu leave failed:", error.message);
    return res.status(400).json({ ok: false, message: "Could not leave Junnu." });
  }
});

app.post("/api/junnu/snapshot", async (req, res) => {
  const actor = await requireJunnuActor(req, res);
  if (!actor) {
    return;
  }
  const roomId = String(req.body?.roomId || "").trim();
  const image = String(req.body?.image || "");
  const match = image.match(/^data:image\/png;base64,(.+)$/);
  if (!roomId || !match) {
    return res.status(400).json({ ok: false, message: "A PNG snapshot is required." });
  }
  const safeRoom = roomId.replace(/[^a-zA-Z0-9._-]/g, "_");
  const roomDir = path.join(snapshotDir, safeRoom);
  const filename = `board-${Number(req.body?.pageIndex) || 0}-${Date.now()}.png`;
  try {
    fs.mkdirSync(roomDir, { recursive: true });
    fs.writeFileSync(path.join(roomDir, filename), Buffer.from(match[1], "base64"));
  } catch (error) {
    console.error("Junnu snapshot write failed:", error.message);
    return res.status(503).json({ ok: false, message: "Snapshot storage is unavailable on this host." });
  }
  const url = `/junnu-snapshots/${safeRoom}/${filename}`;
  junnuSaveSnapshot({
    roomId,
    pageIndex: req.body?.pageIndex,
    filename,
    url,
    title: req.body?.title,
    createdBy: actor.full_name
  });
  return res.json({
    ok: true,
    url,
    snapshots: listJunnuSnapshots(roomId)
  });
});

app.post("/api/junnu/file", async (req, res) => {
  const actor = await requireJunnuActor(req, res);
  if (!actor) {
    return;
  }
  const roomId = String(req.body?.roomId || "").trim();
  const file = req.body?.file || {};
  const match = String(file.data || "").match(/^data:([^;]+);base64,(.+)$/);
  if (!roomId || !match || !isAllowedJunnuRoomActor(actor, roomId)) {
    return res.status(400).json({ ok: false, message: "A valid shared file is required." });
  }
  const safeRoom = roomId.replace(/[^a-zA-Z0-9._-]/g, "_");
  const safeName = String(file.name || "shared-file").replace(/[^a-zA-Z0-9._-]/g, "_").slice(-180);
  const filename = `${Date.now()}-${safeName}`;
  const fromPeer = String(req.body?.peerId || "").trim() || `file-${actor.id}`;
  const roomDir = path.join(snapshotDir, safeRoom, "files");
  try {
    fs.mkdirSync(roomDir, { recursive: true });
    fs.writeFileSync(path.join(roomDir, filename), Buffer.from(match[2], "base64"));
  } catch (_error) {
    return res.status(503).json({ ok: false, message: "Shared file storage is unavailable." });
  }
  const shared = {
    id: `file-${Date.now()}`,
    name: safeName,
    url: `/junnu-snapshots/${safeRoom}/files/${filename}`,
    type: match[1],
    size: Number(file.size) || 0,
    from: fromPeer,
    nameBy: actor.full_name || actor.name || "Classmate"
  };
  try {
    if (shouldUseDirectJunnuDb(roomId)) {
      await directJunnuSignal({
        roomId,
        from: fromPeer,
        to: "*",
        type: "file",
        data: shared,
        allowMissingPeer: true
      });
    } else {
      junnuSignal({ roomId, from: fromPeer, to: "*", type: "file", data: shared });
    }
  } catch (error) {
    console.error("Junnu file signal failed:", error.message);
    return res.status(503).json({ ok: false, message: "The file was stored but could not be shared with the room." });
  }
  return res.status(201).json({ ok: true, file: shared });
});

app.post("/api/admin/meetings/:id/cancel", async (req, res) => {
  const actor = requirePrivilegedActor(req, res);
  if (!actor) {
    return;
  }
  const removed = cancelMeeting(req.params.id);
  if (!removed) {
    return res.status(404).json({ ok: false, message: "Meeting not found." });
  }
  let pushNotifications = null;
  try {
    pushNotifications = await notifyClassCancelled({
      meeting: removed,
      recipients: meetingPushRecipients(removed),
      requestedBy: actor
    });
  } catch (pushError) {
    console.error("Class cancellation push failed:", pushError.message);
  }
  return res.json({
    ok: true,
    message: "Call cancelled.",
    meetings: listMeetings(),
    classes: getClassesForUser(actor),
    pushNotifications
  });
});

app.patch("/api/admin/meetings/:id", async (req, res) => {
  const actor = requirePrivilegedActor(req, res);
  if (!actor) {
    return;
  }
  try {
    const result = rescheduleMeeting(req.params.id, {
      startsAt: req.body?.startsAt,
      title: req.body?.title,
      durationMin: req.body?.durationMin
    });
    if (!result) {
      return res.status(404).json({ ok: false, message: "Meeting not found." });
    }
    let pushNotifications = null;
    try {
      pushNotifications = await notifyClassRescheduled({
        meeting: result.meeting,
        previousStartsAt: result.previousStartsAt,
        recipients: meetingPushRecipients(result.meeting),
        requestedBy: actor
      });
    } catch (pushError) {
      console.error("Class reschedule push failed:", pushError.message);
    }
    return res.json({
      ok: true,
      message: "Call rescheduled.",
      meeting: result.meeting,
      meetings: listMeetings(),
      classes: getClassesForUser(actor),
      pushNotifications
    });
  } catch (error) {
    if (String(error.message) === "START_REQUIRED") {
      return res.status(400).json({ ok: false, message: "Choose a valid new start time." });
    }
    console.error("Meeting reschedule failed:", error.message);
    return res.status(500).json({ ok: false, message: "Could not reschedule the call." });
  }
});

async function resolveAssignmentLocalAccount({ role, id, source }) {
  const normalizedRole = String(role || "").trim().toLowerCase();
  const numericId = Number(id);
  const sourceKey = String(source || "").trim().toLowerCase();
  if (!Number.isFinite(numericId) || numericId <= 0) {
    return null;
  }
  if (sourceKey !== "postgres") {
    const local = findLocalAccountById(normalizedRole, numericId);
    if (local && String(local.status || "approved").toLowerCase() === "approved") {
      return local;
    }
    if (sourceKey === "local") {
      return null;
    }
  }
  let dbAccount = null;
  try {
    dbAccount = await getRegisteredAccountById(normalizedRole, numericId);
  } catch (error) {
    console.error("Assignment account lookup failed:", error.message);
  }
  if (!dbAccount || String(dbAccount.status || "approved").toLowerCase() !== "approved") {
    return null;
  }
  let mirror = findLocalAccountByContact({ role: normalizedRole, phone: dbAccount.phone, email: dbAccount.email });
  if (mirror) {
    return mirror;
  }
  // Assignments reference the local identity used by the calendar/classroom
  // store. If a PostgreSQL account has no local copy yet, create an internal
  // mirror so it can still be mapped; its real login remains in PostgreSQL.
  try {
    mirror = createStudent({
      fullName: dbAccount.full_name,
      firstName: dbAccount.first_name || "",
      lastName: dbAccount.last_name || "",
      email: dbAccount.email || "",
      phone: dbAccount.phone || "",
      qualification: dbAccount.qualification || "",
      specialization: dbAccount.specialization || "",
      password: crypto.randomBytes(24).toString("hex"),
      status: "approved",
      role: normalizedRole
    });
    return mirror;
  } catch (error) {
    console.error("Assignment local mirror creation failed:", error.message);
    return null;
  }
}

async function resolveRosterAssignmentAccount({ role, rosterId, newPassword }) {
  const normalizedRole = String(role || "").trim().toLowerCase();
  const normalizedRosterId = String(rosterId || "").trim();
  if (!["student", "teacher"].includes(normalizedRole) || !normalizedRosterId) {
    return { error: "NOT_FOUND" };
  }
  const existingLogin = findLocalAccountByLoginId(normalizedRosterId);
  if (existingLogin && String(existingLogin.role || "").toLowerCase() === normalizedRole) {
    await saveRosterLoginAccount({
      role: normalizedRole,
      identifier: normalizedRosterId,
      local_id: existingLogin.id,
      full_name: existingLogin.full_name,
      phone: existingLogin.phone,
      email: existingLogin.email,
      qualification: existingLogin.qualification,
      specialization: existingLogin.specialization,
      password: existingLogin.password || ""
    });
    return { account: existingLogin, created: false };
  }
  let directory;
  try {
    directory = await getRosterDirectory();
  } catch (error) {
    console.error("Roster lookup for mapping failed:", error.message);
    return { error: "NOT_FOUND" };
  }
  const entries = normalizedRole === "student" ? directory.students : directory.teachers;
  const entry = (entries || []).find((item) => String(
    normalizedRole === "student" ? item.student_id : item.clt_id
  ) === normalizedRosterId);
  if (!entry) {
    return { error: "NOT_FOUND" };
  }
  let profile = null;
  try {
    const profiles = await listRosterProfiles();
    profile = profiles.get(`${normalizedRole}:${normalizedRosterId}`) || null;
  } catch (error) {
    console.error("Roster profile lookup for mapping failed:", error.message);
  }
  const contactMirror = findLocalAccountByContact({
    role: normalizedRole,
    phone: profile?.phone || "",
    email: profile?.email || ""
  });
  if (contactMirror) {
    if (String(contactMirror.status || "approved").toLowerCase() === "exited") {
      return { error: "ACCOUNT_INACTIVE" };
    }
    return { account: contactMirror, created: false };
  }
  const password = String(newPassword || "");
  if (password.length < 6) {
    return { error: "PASSWORD_REQUIRED" };
  }
  const fullName = String(
    normalizedRole === "student" ? entry.student_name : entry.teacher_name
  ).trim();
  if (!fullName) {
    return { error: "NOT_FOUND" };
  }
  try {
    const account = createStudent({
      fullName,
      email: profile?.email || "",
      phone: profile?.phone || "",
      qualification: normalizedRole === "teacher" ? profile?.qualification || "" : "",
      specialization: normalizedRole === "teacher" ? profile?.specialization || "" : "",
      password,
      loginId: normalizedRosterId,
      role: normalizedRole,
      status: "approved"
    });
    await saveRosterLoginAccount({
      role: normalizedRole,
      identifier: normalizedRosterId,
      local_id: account.id,
      full_name: account.full_name,
      phone: account.phone,
      email: account.email,
      qualification: account.qualification,
      specialization: account.specialization,
      password
    });
    return { account, created: true, loginId: normalizedRosterId };
  } catch (error) {
    console.error("Roster login creation for mapping failed:", error.message);
    return { error: "CREATE_FAILED" };
  }
}

function rosterNamesMatch(left, right) {
  const a = String(left || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const b = String(right || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  if (!a || !b) {
    return false;
  }
  return a === b || a.startsWith(`${b} `) || b.startsWith(`${a} `) || a.split(" ")[0] === b.split(" ")[0];
}

async function syncRosterAssignments({ newPassword }) {
  const password = String(newPassword || "");
  if (password.length < 6) {
    const error = new Error("PASSWORD_REQUIRED");
    error.code = "PASSWORD_REQUIRED";
    throw error;
  }
  const directory = await getRosterDirectory();
  const profiles = await listRosterProfiles();
  const studentEntries = new Map((directory.students || []).map((entry) => [String(entry.student_id), entry]));
  const teacherEntries = new Map((directory.teachers || []).map((entry) => [String(entry.clt_id), entry]));
  const pairs = [];
  const seenPairs = new Set();
  for (const mapping of directory.mappings || []) {
    const studentId = String(mapping.student_id || "").trim();
    const teacherId = String(mapping.clt_id || "").trim();
    const key = `${studentId}|${teacherId}`;
    if (!studentId || !teacherId || seenPairs.has(key)) {
      continue;
    }
    seenPairs.add(key);
    pairs.push({ studentId, teacherId, studentName: mapping.student_name || "", teacherName: mapping.teacher_name || "" });
  }
  const resolved = new Map();
  const createdLogins = [];
  async function ensureRosterAccount(role, identifier, fallbackName) {
    const cacheKey = `${role}:${identifier}`;
    if (resolved.has(cacheKey)) {
      return resolved.get(cacheKey);
    }
    async function persistExisting(account) {
      if (account?.login_id && account.role === role) {
        await saveRosterLoginAccount({
          role,
          identifier: account.login_id,
          local_id: account.id,
          full_name: account.full_name,
          phone: account.phone,
          email: account.email,
          qualification: account.qualification,
          specialization: account.specialization,
          password: account.password || ""
        });
      }
      return account;
    }
    const byLoginId = findLocalAccountByLoginId(identifier);
    if (byLoginId && String(byLoginId.role || "").toLowerCase() === role) {
      resolved.set(cacheKey, byLoginId);
      return persistExisting(byLoginId);
    }
    const profile = profiles.get(`${role}:${identifier}`) || null;
    const byContact = findLocalAccountByContact({ role, phone: profile?.phone || "", email: profile?.email || "" });
    if (byContact) {
      resolved.set(cacheKey, byContact);
      return persistExisting(byContact);
    }
    const entry = role === "student" ? studentEntries.get(identifier) : teacherEntries.get(identifier);
    const fullName = String(role === "student" ? entry?.student_name || fallbackName : entry?.teacher_name || fallbackName).trim();
    if (!fullName) {
      return null;
    }
    const nameMatch = listStudents().filter((account) => String(account.role || "").toLowerCase() === role)
      .find((account) => rosterNamesMatch(account.full_name, fullName));
    if (nameMatch) {
      resolved.set(cacheKey, nameMatch);
      return persistExisting(nameMatch);
    }
    const created = createStudent({
      fullName,
      email: profile?.email || "",
      phone: profile?.phone || "",
      qualification: role === "teacher" ? profile?.qualification || "" : "",
      specialization: role === "teacher" ? profile?.specialization || "" : "",
      password,
      loginId: identifier,
      role,
      status: "approved"
    });
    await saveRosterLoginAccount({
      role,
      identifier,
      local_id: created.id,
      full_name: created.full_name,
      phone: created.phone,
      email: created.email,
      qualification: created.qualification,
      specialization: created.specialization,
      password
    });
    resolved.set(cacheKey, created);
    createdLogins.push({ role, name: created.full_name, loginId: identifier });
    return created;
  }
  await refreshAssignmentsCache(true);
  const existingPairs = new Set(listAssignments().map((item) => `${item.student_id}|${item.teacher_id}`));
  let createdMappings = 0;
  let skipped = 0;
  for (const pair of pairs) {
    const student = await ensureRosterAccount("student", pair.studentId, pair.studentName);
    const teacher = await ensureRosterAccount("teacher", pair.teacherId, pair.teacherName);
    if (!student || !teacher || [student.status, teacher.status].some((status) => String(status || "approved").toLowerCase() === "exited")) {
      skipped += 1;
      continue;
    }
    const localKey = `${student.id}|${teacher.id}`;
    if (existingPairs.has(localKey)) {
      skipped += 1;
      continue;
    }
    try {
      await createPersistentAssignment({ studentId: student.id, teacherId: teacher.id, mappedBy: "Accounts roster import" });
    } catch (error) {
      if (String(error.message) === "ASSIGNMENT_EXISTS") {
        skipped += 1;
        existingPairs.add(localKey);
        continue;
      }
      if (String(error.code) === "ASSIGNMENT_DB_REQUIRED") {
        createAssignment({ studentId: student.id, teacherId: teacher.id, mappedBy: "Accounts roster import" });
      } else {
        throw error;
      }
    }
    existingPairs.add(localKey);
    createdMappings += 1;
  }
  await refreshAssignmentsCache(true);
  return { createdMappings, skipped, createdLogins, totalPairs: pairs.length };
}

app.post("/api/admin/live-rooms", async (req, res) => {
  const actor = requirePrivilegedActor(req, res);
  if (!actor) {
    return;
  }
  try {
    await refreshAssignmentsCache(true);
    const activeRows = await listActiveInstantRoomRows();
    const assignments = listAssignments();
    const rooms = activeRows.map((row) => {
      const match = String(row.room_id || "").match(/^Direct-(\d+)$/i);
      const assignmentId = match ? Number(match[1]) : 0;
      const assignment = assignments.find((item) => Number(item.id) === assignmentId);
      return hydrateInstantLiveRoom(row, assignment);
    }).filter(Boolean);
    return res.json({ ok: true, rooms });
  } catch (error) {
    console.error("Active classroom list failed:", error.message);
    return res.status(500).json({ ok: false, message: "Could not load active classrooms." });
  }
});

app.post("/api/admin/assignments", async (req, res) => {
  const actor = requirePrivilegedActor(req, res);
  if (!actor) {
    return;
  }
  const { studentId, teacherId, studentSource, teacherSource, studentRosterId, teacherRosterId, newPassword } = req.body ?? {};
  try {
    const studentResolution = String(studentSource || "").toLowerCase() === "roster"
      ? await resolveRosterAssignmentAccount({ role: "student", rosterId: studentRosterId, newPassword })
      : { account: await resolveAssignmentLocalAccount({ role: "student", id: studentId, source: studentSource }), created: false };
    const teacherResolution = String(teacherSource || "").toLowerCase() === "roster"
      ? await resolveRosterAssignmentAccount({ role: "teacher", rosterId: teacherRosterId, newPassword })
      : { account: await resolveAssignmentLocalAccount({ role: "teacher", id: teacherId, source: teacherSource }), created: false };
    if (studentResolution.error === "PASSWORD_REQUIRED" || teacherResolution.error === "PASSWORD_REQUIRED") {
      return res.status(400).json({ ok: false, message: "Set a temporary password of at least 6 characters for the new roster login." });
    }
    const student = studentResolution.account;
    const teacher = teacherResolution.account;
    if (!student) {
      return res.status(400).json({ ok: false, message: "Select an approved student account." });
    }
    if (!teacher) {
      return res.status(400).json({ ok: false, message: "Select an approved educator account." });
    }
    await refreshAssignmentsCache(true);
    const exists = listAssignments().some((item) => (
      Number(item.student_id) === Number(student.id) && Number(item.teacher_id) === Number(teacher.id)
    ));
    if (exists) {
      return res.status(409).json({ ok: false, message: "That student is already mapped to this educator." });
    }
    let assignment = null;
    try {
      const row = await createPersistentAssignment({
        studentId: student.id,
        teacherId: teacher.id,
        mappedBy: actor.full_name
      });
      await refreshAssignmentsCache(true);
      assignment = listAssignments().find((item) => Number(item.id) === Number(row.id)) || null;
    } catch (persistError) {
      if (String(persistError.message) === "ASSIGNMENT_EXISTS") {
        return res.status(409).json({ ok: false, message: "That student is already mapped to this educator." });
      }
      if (String(persistError.code) === "ASSIGNMENT_DB_REQUIRED") {
        const localAssignment = createAssignment({
          studentId: student.id,
          teacherId: teacher.id,
          mappedBy: actor.full_name
        });
        assignment = listAssignments().find((item) => Number(item.id) === Number(localAssignment.id)) || localAssignment;
      } else {
        throw persistError;
      }
    }
    if (!assignment) {
      return res.status(500).json({ ok: false, message: "The mapping was saved but could not be loaded." });
    }
    let pushNotifications = null;
    try {
      pushNotifications = await notifyAssignmentCreated({ assignment, requestedBy: actor });
    } catch (pushError) {
      console.error("Assignment push failed:", pushError.message);
    }
    const createdLogins = [];
    if (studentResolution.created) {
      createdLogins.push({ role: "student", name: student.full_name, loginId: student.login_id });
    }
    if (teacherResolution.created) {
      createdLogins.push({ role: "teacher", name: teacher.full_name, loginId: teacher.login_id });
    }
    let message = `Mapped ${assignment.student.full_name} with ${assignment.teacher.full_name}.`;
    if (createdLogins.length) {
      message += ` Created login ${createdLogins.map((item) => `${item.name} (${item.loginId})`).join(" and ")} — sign in with the Account ID and the temporary password you set.`;
    }
    return res.status(201).json({
      ok: true,
      message,
      assignment,
      assignments: listAssignments(),
      pushNotifications,
      createdLogins
    });
  } catch (error) {
    if (String(error.message) === "STUDENT_NOT_FOUND") {
      return res.status(400).json({ ok: false, message: "Select an approved student account." });
    }
    if (String(error.message) === "TEACHER_NOT_FOUND") {
      return res.status(400).json({ ok: false, message: "Select an approved educator account." });
    }
    if (String(error.message) === "ASSIGNMENT_EXISTS") {
      return res.status(409).json({ ok: false, message: "That student is already mapped to this educator." });
    }
    console.error("Assignment creation failed:", error.message);
    return res.status(500).json({ ok: false, message: "Could not save the mapping." });
  }
});

app.post("/api/admin/assignments/sync-roster", async (req, res) => {
  const actor = requirePrivilegedActor(req, res);
  if (!actor) {
    return;
  }
  try {
    const summary = await syncRosterAssignments({ newPassword: req.body?.newPassword });
    let message = `Imported ${summary.createdMappings} roster mapping${summary.createdMappings === 1 ? "" : "s"} (${summary.skipped} already existed or were skipped).`;
    if (summary.createdLogins.length) {
      message += ` Created ${summary.createdLogins.length} login${summary.createdLogins.length === 1 ? "" : "s"}; new users sign in with their Account ID and the temporary password you set.`;
    }
    return res.json({
      ok: true,
      message,
      createdMappings: summary.createdMappings,
      skipped: summary.skipped,
      createdLogins: summary.createdLogins,
      assignments: listAssignments()
    });
  } catch (error) {
    if (String(error.message) === "PASSWORD_REQUIRED" || String(error.code) === "PASSWORD_REQUIRED") {
      return res.status(400).json({ ok: false, message: "Set a temporary password of at least 6 characters before importing roster mappings." });
    }
    console.error("Roster mapping import failed:", error.message);
    return res.status(500).json({ ok: false, message: "Could not import Accounts roster mappings." });
  }
});

app.post("/api/admin/assignments/:id/remove", async (req, res) => {
  const actor = requirePrivilegedActor(req, res);
  if (!actor) {
    return;
  }
  const numericId = Number(req.params.id);
  await refreshAssignmentsCache(true);
  let removed = false;
  try {
    if (Number.isFinite(numericId) && numericId >= 100000) {
      removed = await deletePersistentAssignment(numericId);
    } else {
      removed = Boolean(deleteAssignment(numericId));
    }
  } catch (error) {
    console.error("Mapping removal failed:", error.message);
    return res.status(500).json({ ok: false, message: "Could not remove the mapping." });
  }
  await refreshAssignmentsCache(true);
  if (!removed) {
    return res.status(404).json({ ok: false, message: "Mapping not found." });
  }
  return res.json({
    ok: true,
    message: "Student and educator mapping removed.",
    assignments: listAssignments()
  });
});

app.post("/api/admin/users/offboard", async (req, res) => {
  const actor = requirePrivilegedActor(req, res);
  if (!actor) {
    return;
  }
  const body = req.body ?? {};
  const requestedRole = String(body.targetRole ?? body.role ?? "").trim().toLowerCase();
  const targetRole = requestedRole === "educator" ? "teacher" : requestedRole;
  if (!["student", "teacher"].includes(targetRole)) {
    return res.status(400).json({ ok: false, message: "Only student and educator accounts can exit or be reactivated." });
  }
  const action = String(body.action ?? "exit").trim().toLowerCase() === "reactivate" ? "reactivate" : "exit";
  const requestedSource = String(body.targetSource ?? "").trim().toLowerCase();
  const targetSource = ["postgres", "postgresql", "db", "database"].includes(requestedSource)
    ? "postgres"
    : ["local", "json"].includes(requestedSource)
      ? "local"
      : ["roster", "accounts_roster", "accounts"].includes(requestedSource)
        ? "roster"
        : "";
  if (!targetSource) {
    return res.status(400).json({ ok: false, message: "Could not determine where this account is stored." });
  }
  const roleLabel = targetRole === "teacher" ? "educator" : "student";

  if (targetSource === "roster") {
    const targetIdentifier = String(body.targetIdentifier ?? body.identifier ?? "").trim();
    if (!targetIdentifier) {
      return res.status(400).json({ ok: false, message: "The Accounts roster ID is required." });
    }
    try {
      const directory = await getRosterDirectory();
      const rosterEntry = targetRole === "student"
        ? (directory.students || []).find((entry) => String(entry.student_id) === targetIdentifier)
        : (directory.teachers || []).find((entry) => String(entry.clt_id) === targetIdentifier);
      if (!rosterEntry) {
        return res.status(404).json({ ok: false, message: "Accounts roster record not found." });
      }
      const profiles = await listRosterProfiles();
      const profile = profiles.get(`${targetRole}:${targetIdentifier}`);
      const currentStatus = profile?.status === "exited" ? "exited" : "active";
      if (action === "exit" && currentStatus === "exited") {
        return res.status(409).json({ ok: false, message: "This roster person is already marked as exited." });
      }
      if (action === "reactivate" && currentStatus !== "exited") {
        return res.status(409).json({ ok: false, message: "Only an exited roster person can be reactivated." });
      }
      await setRosterProfileStatus({
        role: targetRole,
        identifier: targetIdentifier,
        status: action === "exit" ? "exited" : "active"
      });
      const displayName = String(targetRole === "student" ? rosterEntry.student_name : rosterEntry.teacher_name || "This person").trim();
      return res.json({
        ok: true,
        message: action === "exit"
          ? `${displayName} has been marked as exited / retired in the directory. This roster record has no login account; Accounts history is preserved.`
          : `${displayName} has been reactivated in the directory.`,
        action,
        mappingsRemoved: 0,
        classesCancelled: 0
      });
    } catch (error) {
      console.error("Roster offboarding failed:", error.message);
      return res.status(500).json({ ok: false, message: "Could not update the roster person's status." });
    }
  }

  const targetId = Number(body.targetId ?? body.userId);
  if (!Number.isFinite(targetId) || targetId <= 0) {
    return res.status(400).json({ ok: false, message: "A valid account id is required." });
  }
  try {
    const primary = targetSource === "postgres"
      ? await getRegisteredAccountById(targetRole, targetId)
      : findLocalAccountById(targetRole, targetId);
    if (!primary) {
      return res.status(404).json({ ok: false, message: "Account not found." });
    }
    const currentStatus = String(primary.status || "approved").toLowerCase();
    if (action === "exit" && currentStatus === "exited") {
      return res.status(409).json({ ok: false, message: "This account is already marked as exited / retired." });
    }
    if (action === "reactivate" && currentStatus !== "exited") {
      return res.status(409).json({ ok: false, message: "Only an exited / retired account can be reactivated." });
    }
    const nextStatus = action === "exit" ? "exited" : "approved";
    let mirror = null;
    if (targetSource === "postgres") {
      mirror = findLocalAccountByContact({ role: targetRole, phone: primary.phone, email: primary.email });
    } else {
      mirror = await findRegisteredAccountByContact({ role: targetRole, phone: primary.phone, email: primary.email });
    }
    let updated = null;
    let mirrored = false;
    if (targetSource === "postgres") {
      updated = await updateRegisteredAccountStatusById(targetRole, targetId, nextStatus);
      if (mirror) {
        try {
          mirrored = Boolean(setLocalAccountStatusById(targetRole, mirror.id, nextStatus));
        } catch (mirrorError) {
          console.error("Offboard local mirror update failed:", mirrorError.message);
        }
      }
    } else {
      updated = setLocalAccountStatusById(targetRole, targetId, nextStatus);
      if (mirror) {
        try {
          mirrored = Boolean(await updateRegisteredAccountStatusById(targetRole, mirror.id, nextStatus));
        } catch (mirrorError) {
          console.error("Offboard PostgreSQL mirror update failed:", mirrorError.message);
        }
      }
    }
    if (!updated) {
      return res.status(404).json({ ok: false, message: "Account not found." });
    }

    const displayName = updated.full_name || primary.full_name;
    let mappingsRemoved = 0;
    let classesCancelled = 0;
    if (action === "exit") {
      // Live mappings always reference the local classroom identity.
      const localIdentities = new Set();
      if (targetSource === "local") {
        localIdentities.add(Number(primary.id));
      } else if (mirror) {
        localIdentities.add(Number(mirror.id));
      }
      try {
        await refreshAssignmentsCache(true);
        if (localIdentities.size) {
          const matchingAssignments = listAssignments().filter((assignment) => {
            const personId = targetRole === "student" ? Number(assignment.student_id) : Number(assignment.teacher_id);
            return localIdentities.has(personId);
          });
          for (const assignment of matchingAssignments) {
            let removed = false;
            if (Number(assignment.id) >= 100000) {
              removed = await deletePersistentAssignment(assignment.id);
            } else {
              removed = Boolean(deleteAssignment(assignment.id));
            }
            if (removed) {
              mappingsRemoved += 1;
            }
          }
          await refreshAssignmentsCache(true);
        }
        if (localIdentities.size) {
          const now = Date.now();
          const sessions = listAllClasses();
          const upcoming = sessions.filter((session) => {
            const status = String(session.status || "").toLowerCase();
            if (["done", "cancelled", "ended", "expired"].includes(status)) {
              return false;
            }
            const startAt = new Date(session.starts_at).getTime();
            const durationMin = Math.max(15, Number(session.duration_min) || 45);
            if (Number.isFinite(startAt) && startAt + durationMin * 60 * 1000 < now) {
              return false;
            }
            const participantIds = new Set([
              session.student_id,
              session.teacher_id,
              ...(Array.isArray(session.student_ids) ? session.student_ids : []),
              ...(Array.isArray(session.teacher_ids) ? session.teacher_ids : []),
              ...(Array.isArray(session.participant_ids) ? session.participant_ids : []),
              ...((session.students || []).map((person) => person?.id)),
              ...((session.teachers || []).map((person) => person?.id))
            ].map(Number).filter(Number.isFinite));
            return [...localIdentities].some((identity) => participantIds.has(identity));
          });
          for (const session of upcoming) {
            const cancelled = cancelMeeting(session.id);
            if (!cancelled) {
              continue;
            }
            classesCancelled += 1;
            try {
              await notifyClassCancelled({
                meeting: cancelled,
                recipients: meetingPushRecipients(cancelled),
                requestedBy: actor
              });
            } catch (notifyError) {
              console.error("Offboard class cancellation notice failed:", notifyError.message);
            }
          }
        }
      } catch (cleanupError) {
        console.error("Offboarding cleanup warning:", cleanupError.message);
      }
    }

    const message = action === "exit"
      ? `${displayName} (${roleLabel}) has exited / been retired. Sign-in and live-class access are blocked; ${mappingsRemoved} active mapping${mappingsRemoved === 1 ? "" : "s"} removed and ${classesCancelled} upcoming class${classesCancelled === 1 ? "" : "es"} cancelled. Class history and Accounts records are preserved.`
      : `${displayName} (${roleLabel}) has been reactivated and can sign in again. Re-add mappings in Mappings; previous cancelled classes stay cancelled.`;
    return res.json({
      ok: true,
      message,
      action,
      user: sanitizeAdminUser(updated, targetSource),
      mappingsRemoved,
      classesCancelled,
      mirrored
    });
  } catch (error) {
    console.error("Account offboarding failed:", error.message);
    return res.status(500).json({ ok: false, message: "Could not update the account status. Please try again." });
  }
});

app.post("/api/admin/users/:phone/approve", async (req, res) => {
  const actor = requirePrivilegedActor(req, res);
  if (!actor) {
    return;
  }

  const targetPhone = String(req.params.phone || "").trim();
  if (!targetPhone) {
    return res.status(400).json({ ok: false, message: "Target phone is required." });
  }

  const updated = updateStudentStatus(targetPhone, "approved", actor.full_name) || await updateRegisteredAccountStatus(targetPhone, "approved", actor.full_name);
  if (!updated) {
    return res.status(404).json({ ok: false, message: "User not found." });
  }

  const deliveries = await sendApprovalStatusNotification({ student: updated, status: "approved", reviewedBy: actor.full_name });
  return res.json({
    ok: true,
    message: `${updated.full_name} has been approved by ${actor.full_name}.`,
    student: sanitizeStudent(updated),
    deliveries
  });
});

app.post("/api/admin/users/:phone/unlock", (req, res) => {
  const actor = requirePrivilegedActor(req, res);
  if (!actor) {
    return;
  }

  const targetPhone = String(req.params.phone || "").trim();
  if (!targetPhone) {
    return res.status(400).json({ ok: false, message: "Target phone is required." });
  }

  const updated = unlockStudent(targetPhone);
  if (!updated) {
    return res.status(404).json({ ok: false, message: "User not found." });
  }

  return res.json({
    ok: true,
    message: `${updated.full_name} has been unlocked by ${actor.full_name}.`,
    student: sanitizeStudent(updated),
    deliveries
  });
});

app.post("/api/admin/users/:phone/deny", async (req, res) => {
  const actor = requirePrivilegedActor(req, res);
  if (!actor) {
    return;
  }

  const targetPhone = String(req.params.phone || "").trim();
  if (!targetPhone) {
    return res.status(400).json({ ok: false, message: "Target phone is required." });
  }

  const updated = updateStudentStatus(targetPhone, "denied", actor.full_name) || await updateRegisteredAccountStatus(targetPhone, "denied", actor.full_name);
  if (!updated) {
    return res.status(404).json({ ok: false, message: "User not found." });
  }

  const deliveries = await sendApprovalStatusNotification({ student: updated, status: "denied", reviewedBy: actor.full_name });
  return res.json({
    ok: true,
    message: `${updated.full_name} has been denied by ${actor.full_name}.`,
    student: sanitizeStudent(updated),
    deliveries
  });
});

app.post("/api/admin/users/:phone/reset-password", (req, res) => {
  const actor = requirePrivilegedActor(req, res);
  if (!actor) {
    return;
  }

  const targetPhone = String(req.params.phone || "").trim();
  const { newPassword } = req.body ?? {};

  if (!targetPhone || !newPassword) {
    return res.status(400).json({ ok: false, message: "Target phone and newPassword are required." });
  }

  try {
    const updated = resetStudentPassword(targetPhone, String(newPassword));
    if (!updated) {
      return res.status(404).json({ ok: false, message: "User not found." });
    }

    return res.json({
      ok: true,
      message: `${updated.full_name}'s password has been reset by ${actor.full_name}.`,
      student: sanitizeStudent(updated)
    });
  } catch (error) {
    if (String(error.message) === "PASSWORD_REQUIRED") {
      return res.status(400).json({ ok: false, message: "newPassword is required." });
    }
    return res.status(500).json({ ok: false, message: "Failed to reset password." });
  }
});

app.post("/api/admin/password-change-requests/:id/:decision", (req, res) => {
  const actor = requirePrivilegedActor(req, res);
  if (!actor) {
    return;
  }

  const decision = String(req.params.decision || "").trim().toLowerCase();
  if (!["approved", "denied"].includes(decision)) {
    return res.status(400).json({ ok: false, message: "Decision must be approved or denied." });
  }

  const request = reviewPasswordChangeRequest(req.params.id, decision, actor.full_name);
  if (!request) {
    return res.status(404).json({ ok: false, message: "Pending password request not found." });
  }

  return res.json({
    ok: true,
    message: decision === "approved"
      ? `Password change approved for ${request.student_name} by ${actor.full_name}. They can now finish with the OTP sent to their registered email.`
      : `Password change denied for ${request.student_name} by ${actor.full_name}.`,
    request
  });
});

app.post("/api/callback-requests", (req, res) => {
  console.log("Callback endpoint hit with body:", req.body);
  const { parentName, parentPhone, program, message } = req.body ?? {};

  if (!parentName || !parentPhone || !program) {
    console.log("Missing required fields");
    return res.status(400).json({ ok: false, message: "Parent name, phone, and program are required." });
  }

  try {
    console.log("Calling query with callback insert");
    const insert = query(
      `INSERT INTO callback_requests (parent_name, parent_phone, program, message)
       VALUES (?, ?, ?, ?)`,
      [
        String(parentName).trim(),
        String(parentPhone).trim(),
        String(program).trim(),
        message ? String(message).trim() : null
      ]
    );

    console.log("Query returned:", insert);
    return res.status(201).json({
      ok: true,
      message: `${parentName}, your callback request for ${program} has been saved.`,
      request: insert.rows[0]
    });
  } catch (error) {
    console.error("Callback error:", error.message);
    return res.status(500).json({ ok: false, message: "Could not save callback request." });
  }
});

app.post("/api/accounts/import", async (req, res) => {
  const { workbookPath, workbookBase64, skipSheets } = req.body ?? {};

  try {
    const workbookBuffer = workbookBase64 ? Buffer.from(String(workbookBase64), "base64") : null;
    const result = await importWorkbookToAccounts(workbookPath, { skipSheets: skipSheets || [], workbookBuffer });
    return res.status(201).json({
      ok: true,
      message: `Imported ${result.rowsImported} rows from accounts workbook.`,
      import: result
    });
  } catch (error) {
    return res.status(500).json({
      ok: false,
      message: `Accounts import failed: ${String(error.message || error)}`
    });
  }
});

app.get("/api/accounts/students", async (req, res) => {
  const month = String(req.query.month || "").trim() || null;
  try {
    const rows = await listStudentAccounts(month);
    return res.json({ ok: true, rows });
  } catch (error) {
    return res.status(500).json({ ok: false, message: `Could not load student accounts: ${String(error.message || error)}` });
  }
});

app.get("/api/accounts/teachers", async (req, res) => {
  const month = String(req.query.month || "").trim() || null;
  try {
    const rows = await listTeacherAccounts(month);
    return res.json({ ok: true, rows });
  } catch (error) {
    return res.status(500).json({ ok: false, message: `Could not load teacher accounts: ${String(error.message || error)}` });
  }
});

app.get("/api/accounts/janani", async (req, res) => {
  try {
    const rows = await listJananiAccounts(String(req.query.month || "").trim() || null);
    return res.json({ ok: true, rows });
  } catch (error) {
    return res.status(500).json({ ok: false, message: `Could not load Janani Accounts: ${String(error.message || error)}` });
  }
});

app.get("/api/accounts/reports/monthly", async (_req, res) => {
  try {
    const rows = await getMonthlyAccountReports();
    return res.json({ ok: true, rows });
  } catch (error) {
    return res.status(500).json({ ok: false, message: `Could not load monthly account reports: ${String(error.message || error)}` });
  }
});

app.get("/api/accounts/analytics/trends", async (_req, res) => {
  try {
    const rows = await getAnalyticsTrends();
    return res.json({ ok: true, rows });
  } catch (error) {
    return res.status(500).json({ ok: false, message: `Could not load analytics trends: ${String(error.message || error)}` });
  }
});

app.get("/api/accounts/analytics/top-teachers", async (_req, res) => {
  try {
    const rows = await getAnalyticsTopTeachers();
    return res.json({ ok: true, rows });
  } catch (error) {
    return res.status(500).json({ ok: false, message: `Could not load top teachers: ${String(error.message || error)}` });
  }
});

app.get("/api/accounts/analytics/subjects", async (_req, res) => {
  try {
    const rows = await getAnalyticsSubjects();
    return res.json({ ok: true, rows });
  } catch (error) {
    return res.status(500).json({ ok: false, message: `Could not load subject analytics: ${String(error.message || error)}` });
  }
});

app.get("/api/accounts/reports/pnl", async (_req, res) => {
  try {
    const rows = await getReportPnL();
    return res.json({ ok: true, rows });
  } catch (error) {
    return res.status(500).json({ ok: false, message: `Could not load P&L report: ${String(error.message || error)}` });
  }
});

app.get("/api/accounts/reports/student-ledger", async (_req, res) => {
  try {
    const rows = await getReportStudentLedger();
    return res.json({ ok: true, rows });
  } catch (error) {
    return res.status(500).json({ ok: false, message: `Could not load student ledger: ${String(error.message || error)}` });
  }
});

app.get("/api/accounts/reports/teacher-payout", async (_req, res) => {
  try {
    const rows = await getReportTeacherPayout();
    return res.json({ ok: true, rows });
  } catch (error) {
    return res.status(500).json({ ok: false, message: `Could not load teacher payout report: ${String(error.message || error)}` });
  }
});

app.get("/api/accounts/reports/class-types", async (_req, res) => {
  try {
    const rows = await getReportClassTypes();
    return res.json({ ok: true, rows });
  } catch (error) {
    return res.status(500).json({ ok: false, message: `Could not load class type report: ${String(error.message || error)}` });
  }
});

app.get("/api/accounts/reports/profit-share", async (_req, res) => {
  try {
    const rows = await getReportProfitShare();
    return res.json({ ok: true, rows });
  } catch (error) {
    return res.status(500).json({ ok: false, message: `Could not load profit share report: ${String(error.message || error)}` });
  }
});

app.get("/api/accounts/roster/students", async (_req, res) => {
  try {
    const rows = await getRosterStudents();
    return res.json({ ok: true, rows });
  } catch (error) {
    return res.status(500).json({ ok: false, message: String(error.message || error) });
  }
});

app.get("/api/accounts/roster/teachers", async (_req, res) => {
  try {
    const rows = await getRosterTeachers();
    return res.json({ ok: true, rows });
  } catch (error) {
    return res.status(500).json({ ok: false, message: String(error.message || error) });
  }
});

app.get("/api/accounts/roster/subjects", async (_req, res) => {
  try {
    const data = await getRosterSubjects();
    return res.json({ ok: true, ...data });
  } catch (error) {
    return res.status(500).json({ ok: false, message: String(error.message || error) });
  }
});

app.post("/api/accounts/entries", async (req, res) => {
  try {
    const row = await createAccountEntry(req.body ?? {});
    return res.status(201).json({ ok: true, message: "Entry created.", entry: row });
  } catch (error) {
    return res.status(400).json({ ok: false, message: String(error.message || error) });
  }
});

app.patch("/api/accounts/entries/:id", async (req, res) => {
  const actor = requirePrivilegedActor(req, res);
  if (!actor) return;
  try {
    const row = await updateAccountEntry(Number(req.params.id), req.body ?? {});
    return res.json({ ok: true, message: `Entry updated by ${actor.full_name}.`, entry: row });
  } catch (error) {
    return res.status(400).json({ ok: false, message: String(error.message || error) });
  }
});

app.delete("/api/accounts/entries/:id", async (req, res) => {
  const actor = requirePrivilegedActor(req, res);
  if (!actor) return;
  try {
    await deleteAccountEntry(Number(req.params.id));
    return res.json({ ok: true, message: `Entry deleted by ${actor.full_name}.` });
  } catch (error) {
    return res.status(400).json({ ok: false, message: String(error.message || error) });
  }
});

// ── Rate configuration routes ──────────────────────────────────────────────────

app.get("/api/accounts/rates", async (_req, res) => {
  try {
    const [tutorRates, subjectFees] = await Promise.all([getTutorRates(), getSubjectFees()]);
    return res.json({ ok: true, tutorRates, subjectFees });
  } catch (error) {
    return res.status(500).json({ ok: false, message: String(error.message || error) });
  }
});

app.get("/api/accounts/rates/lookup", async (req, res) => {
  try {
    const { cltId, classTypeCode, subClassTypeCode, subjectName, forDate } = req.query;
    const result = await lookupRates({ cltId, classTypeCode, subClassTypeCode, subjectName, forDate });
    return res.json({ ok: true, ...result });
  } catch (error) {
    return res.status(500).json({ ok: false, message: String(error.message || error) });
  }
});

app.post("/api/accounts/rates/tutors", async (req, res) => {
  const actor = requirePrivilegedActor(req, res);
  if (!actor) return;
  try {
    const row = await upsertTutorRate(req.body ?? {});
    return res.json({ ok: true, message: `Tutor rate saved by ${actor.full_name}.`, row });
  } catch (error) {
    return res.status(400).json({ ok: false, message: String(error.message || error) });
  }
});

app.delete("/api/accounts/rates/tutors/by-clt/:cltId", async (req, res) => {
  const actor = requirePrivilegedActor(req, res);
  if (!actor) return;
  try {
    const result = await deleteTutorRatesByCltId(req.params.cltId);
    return res.json({
      ok: true,
      message: `Removed teacher ${result.cltId} (${result.deleted} rate${result.deleted === 1 ? "" : "s"}) by ${actor.full_name}.`,
      ...result
    });
  } catch (error) {
    return res.status(400).json({ ok: false, message: String(error.message || error) });
  }
});

app.delete("/api/accounts/rates/tutors/:id", async (req, res) => {
  const actor = requirePrivilegedActor(req, res);
  if (!actor) return;
  try {
    await deleteTutorRate(Number(req.params.id));
    return res.json({ ok: true, message: `Tutor rate deleted by ${actor.full_name}.` });
  } catch (error) {
    return res.status(400).json({ ok: false, message: String(error.message || error) });
  }
});

app.post("/api/accounts/rates/subjects", async (req, res) => {
  const actor = requirePrivilegedActor(req, res);
  if (!actor) return;
  try {
    const row = await upsertSubjectFee(req.body ?? {});
    return res.json({ ok: true, message: `Subject fee saved by ${actor.full_name}.`, row });
  } catch (error) {
    return res.status(400).json({ ok: false, message: String(error.message || error) });
  }
});

app.delete("/api/accounts/rates/subjects/:id", async (req, res) => {
  const actor = requirePrivilegedActor(req, res);
  if (!actor) return;
  try {
    await deleteSubjectFee(Number(req.params.id));
    return res.json({ ok: true, message: `Subject fee deleted by ${actor.full_name}.` });
  } catch (error) {
    return res.status(400).json({ ok: false, message: String(error.message || error) });
  }
});

try {
  fs.mkdirSync(snapshotDir, { recursive: true });
} catch (error) {
  console.warn("Junnu snapshot directory skipped:", error.message);
}
app.use("/junnu-snapshots", express.static(snapshotDir));

app.use(pushRouter);

app.use("/api", (_req, res) => {
  res.status(404).json({ ok: false, message: "API endpoint not found." });
});

if (fs.existsSync(distPath)) {
  app.use(express.static(distPath));
  app.get(/^\/(?!api(?:\/|$)|junnu-snapshots(?:\/|$)|junnu-ws(?:\/|$)).*/, (_req, res) => {
    res.sendFile(path.join(distPath, "index.html"));
  });
}

function start() {
  (async () => {
    try {
      await ensureSchema();
      try {
        await ensureAuthSchema();
      } catch (authError) {
        console.warn("Auth database initialization skipped:", authError.message);
      }
      try {
        await ensureAccountsSchema();
      } catch (accountsError) {
        console.warn("Accounts schema initialization skipped:", accountsError.message);
      }
      try {
        await ensureRatesSchema();
      } catch (ratesError) {
        console.warn("Rates schema initialization skipped:", ratesError.message);
      }
      try {
        await ensurePushSchema();
      } catch (pushError) {
        console.warn("Push notification schema initialization skipped:", pushError.message);
      }
      const server = http.createServer(app);
      attachJunnuWs(server);
      server.listen(port, () => {
        console.log(`crablearn listening on http://localhost:${port}`);
        if (fs.existsSync(distPath)) {
          console.log(`Serving frontend from: ${distPath}`);
        }
        console.log(`Data store: crablearn-data.json (JSON fallback) / Postgres when configured`);
      });
    } catch (error) {
      console.error("Failed to start API:", error.message);
      closeDb();
      closeAuthDb();
      closeAccountsDb();
      process.exit(1);
    }
  })();
}

let readyPromise = null;
export async function ensureReady() {
  if (!readyPromise) {
    readyPromise = (async () => {
      await ensureSchema();
      try {
        await ensureAuthSchema();
      } catch (authError) {
        console.warn("Auth database initialization skipped:", authError.message);
      }
      try {
        await ensureAccountsSchema();
      } catch (accountsError) {
        console.warn("Accounts schema initialization skipped:", accountsError.message);
      }
      try {
        await ensureRatesSchema();
      } catch (ratesError) {
        console.warn("Rates schema initialization skipped:", ratesError.message);
      }
      try {
        await ensurePushSchema();
      } catch (pushError) {
        console.warn("Push notification schema initialization skipped:", pushError.message);
      }
    })();
  }
  return readyPromise;
}

export default app;

// Local / Docker: listen on a port. Vercel: export the app only.
if (!process.env.VERCEL) {
  start();
}
