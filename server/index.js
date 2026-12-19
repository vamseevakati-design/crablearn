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
  junnuSignal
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
  getRegisteredAccountById,
  isAuthDbConfigured,
  listRegisteredAccounts,
  pingAuthDatabase,
  registerAccount,
  updateRegisteredAccountProfile,
  updateRegisteredAccountStatus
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
  settleClassStatuses,
  deleteAssignment,
  ensurePrivilegedAccounts,
  getAssignmentsForUser,
  getClassesForUser,
  getDb,
  listAllClasses,
  listApprovalNotifications,
  listPasswordChangeRequests,
  findStudentByIdentifier,
  findLocalAccountById,
  findLocalAccountByContact,
  listAssignments,
  listMeetings,
  listStudents,
  query,
  resetStudentPassword,
  createPasswordChangeRequest,
  reviewPasswordChangeRequest,
  updateStudentStatus,
  updateLocalAccountProfile,
  unlockStudent
} from "./db.js";
import {
  sendMeetingNotifications,
  sendApprovalStatusNotification,
  sendPasswordOtpNotifications,
  sendPasswordUpdatedNotification,
  triggerOnboardingWorkflow
} from "./notifications.js";
import { issuePushSessionToken } from "./pushSession.js";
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
const app = express();
const port = Number(process.env.PORT || 4000);

function shouldUseDirectJunnuDb(roomId) {
  return Boolean(String(roomId || "").trim()) && isAuthDbConfigured();
}

app.use(cors());
app.use(express.json({ limit: "8mb" }));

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
    ...(accountSource ? { accountSource } : {})
  };
}

function adminUserIdentityKey(user) {
  const role = String(user?.role || "").trim().toLowerCase();
  const email = String(user?.email || "").trim().toLowerCase();
  const phone = String(user?.phone || "").replace(/\D/g, "").slice(-10);
  return `${role}:${email || phone || user?.id}`;
}

function issueOptionalPushSessionToken(user) {
  try {
    return issuePushSessionToken(user);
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

async function requireJunnuActor(req, res) {
  const roomToken = String(req.body?.roomToken || "").trim();
  const tokenRoomId = String(req.body?.roomId || "").trim();
  if (roomToken && tokenRoomId) {
    const tokenActor = verifyJunnuRoomToken(roomToken, tokenRoomId);
    if (tokenActor) {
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
    } catch (error) {
      console.error("PostgreSQL authentication failed, falling back to local account store:", error.message);
    }
  }
  if (!actor) {
    actor = authenticateStudent(loginId, String(password));
  }
  if (!actor) {
    res.status(401).json({ ok: false, message: "Invalid login credentials." });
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
      ["supervisor", "+919873762244", "Paddu@0629", "approved", "supervisor"]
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

app.post("/api/auth/login", async (req, res) => {
  const { phone, identifier, password, role } = req.body ?? {};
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
          return res.status(403).json({ ok: false, message: "Your account is awaiting approval from admin or supervisor." });
        }
        return res.json({
          ok: true,
          message: `Welcome back, ${account.full_name}.`,
          student: sanitizeStudent(account),
          sessionToken: issueOptionalPushSessionToken(account),
          assignments: getAssignmentsForUser(account),
          classes: getClassesForUser(account)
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
      if (student.status === "denied") {
        return res.status(403).json({ ok: false, message: "Your access request was denied. Contact admin or supervisor for review." });
      }

      return res.status(403).json({
        ok: false,
        message: `Your account is awaiting approval from admin or supervisor. Admin: ${APPROVAL_CONTACTS.admin.phone} / ${APPROVAL_CONTACTS.admin.email}. Supervisor: ${APPROVAL_CONTACTS.supervisor.phone} / ${APPROVAL_CONTACTS.supervisor.email}.`
      });
    }

    return res.json({
      ok: true,
      message: `Welcome back, ${student.full_name}.`,
      student: sanitizeStudent(student),
      sessionToken: issueOptionalPushSessionToken(student),
      assignments: getAssignmentsForUser(student),
      classes: getClassesForUser(student)
    });
  } catch (error) {
    console.error("Login error:", error);
    return res.status(500).json({ ok: false, message: "Login failed. Please try again." });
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
    role
  } = req.body ?? {};

  const normalizedRole = String(role || "student").trim().toLowerCase();
  const normalizedFullName = String(fullName || `${firstName || ""} ${lastName || ""}`).trim();
  if (!normalizedFullName || !password || (["student", "teacher"].includes(normalizedRole) && !email) || (normalizedRole === "teacher" && (!qualification || !specialization))) {
    return res.status(400).json({ ok: false, message: "Name, email, and password are required. Teachers must also provide qualification and specialization." });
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

app.post("/api/auth/change-password", async (req, res) => {
  const { identifier, phone, newPassword } = req.body ?? {};
  const loginId = String(phone || identifier || "").trim();
  if (!loginId || !newPassword) {
    return res.status(400).json({ ok: false, message: "Username/phone and new password are required." });
  }
  try {
    const student = findStudentByIdentifier(loginId);
    if (!student || student.status !== "approved") {
      return res.status(404).json({ ok: false, message: "Approved educator or student account not found." });
    }
    if (String(newPassword).length < 6) {
      return res.status(400).json({ ok: false, message: "New password must be at least 6 characters." });
    }
    const otp = String(crypto.randomInt(100000, 1000000));
    const request = createPasswordChangeRequest({
      student,
      newPassword: String(newPassword),
      otpHash: crypto.createHash("sha256").update(otp).digest("hex"),
      otpExpiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString()
    });
    const deliveries = await sendPasswordOtpNotifications({ student, otp });
    return res.status(202).json({ ok: true, pending: true, requestId: request.id, deliveries, message: `Verification code sent for ${request.student_name}. Enter it below to finish updating your password.` });
  } catch (error) {
    if (String(error.message) === "INVALID_CURRENT_PASSWORD") {
      return res.status(401).json({ ok: false, message: "Current password is incorrect." });
    }
    if (String(error.message) === "PASSWORD_TOO_SHORT") {
      return res.status(400).json({ ok: false, message: "New password must be at least 6 characters." });
    }
    return res.status(500).json({ ok: false, message: "Could not change password." });
  }
});

app.post("/api/auth/change-password/complete", async (req, res) => {
  const { requestId, otp, newPassword } = req.body ?? {};
  if (!requestId || !otp || !newPassword) {
    return res.status(400).json({ ok: false, message: "Request ID, one-time password, and new password are required." });
  }

  const result = completePasswordChangeRequest(requestId, crypto.createHash("sha256").update(String(otp)).digest("hex"), String(newPassword));
  if (result.error === "REQUEST_NOT_APPROVED") return res.status(403).json({ ok: false, message: "Your request is still awaiting supervisor approval." });
  if (result.error === "INVALID_OTP") return res.status(401).json({ ok: false, message: "The one-time password is incorrect." });
  if (result.error === "OTP_EXPIRED") return res.status(401).json({ ok: false, message: "The one-time password has expired. Submit a new request." });
  if (result.error === "PASSWORD_TOO_SHORT") return res.status(400).json({ ok: false, message: "New password must be at least 6 characters." });
  if (result.error) return res.status(404).json({ ok: false, message: "Password request user not found." });
  const deliveries = await sendPasswordUpdatedNotification({ student: result.student });
  return res.json({
    ok: true,
    message: `Password updated for ${result.student.full_name}. You can now log in with the new password.`,
    deliveries
  });
});

app.post("/api/admin/users", (req, res) => {
  const actor = requirePrivilegedActor(req, res);
  if (!actor) {
    return;
  }

  const { fullName, phone, password, role = "student", status = "approved" } = req.body ?? {};

  if (!fullName || !phone || !password) {
    return res.status(400).json({ ok: false, message: "Name, email, and password are required." });
  }

  try {
    const created = createStudent({ fullName, phone, password, role, status });
    return res.status(201).json({
      ok: true,
      message: `${created.full_name} has been created by ${actor.full_name}.`,
      student: sanitizeStudent(created)
    });
  } catch (error) {
    if (String(error.message).includes("UNIQUE constraint failed")) {
      return res.status(409).json({ ok: false, message: "A user with this phone or email already exists." });
    }
    if (String(error.message) === "MISSING_REQUIRED_FIELDS") {
      return res.status(400).json({ ok: false, message: "fullName, phone, and password are required." });
    }
    return res.status(500).json({ ok: false, message: "Failed to create user." });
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
  const databaseUsers = registeredAccounts.map((student) => sanitizeAdminUser(student, "postgres"));
  const localUsers = listStudents().map((student) => sanitizeAdminUser(student, "local"));
  // Prefer PostgreSQL accounts when the same login exists in both stores; the
  // PostgreSQL account is authoritative for student/educator login.
  const users = [...databaseUsers, ...localUsers]
    .filter((user, index, list) => list.findIndex((item) => adminUserIdentityKey(item) === adminUserIdentityKey(user)) === index);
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

  if (targetSource === "roster") {
    const targetIdentifier = String(body.targetIdentifier ?? body.identifier ?? "").trim();
    if (!targetIdentifier) {
      return res.status(400).json({ ok: false, message: "The Accounts roster ID is required." });
    }
    if (targetIdentifier.length > 80) {
      return res.status(400).json({ ok: false, message: "The Accounts roster ID is too long." });
    }
    try {
      const rowsUpdated = await renameRosterPerson({ role: targetRole, identifier: targetIdentifier, fullName });
      if (!rowsUpdated) {
        return res.status(404).json({ ok: false, message: "Accounts roster record not found." });
      }
      return res.json({
        ok: true,
        message: `${fullName}'s Accounts roster name has been updated by ${actor.full_name}.`,
        mirrored: false,
        mirror_warning: null,
        roster: { role: targetRole, identifier: targetIdentifier, full_name: fullName },
        rows_updated: rowsUpdated
      });
    } catch (error) {
      console.error("Admin roster rename failed:", error.message);
      return res.status(500).json({ ok: false, message: "Could not update the Accounts roster name." });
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

  const profile = { role: targetRole, fullName, phone, email, qualification, specialization };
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

    let message = `${updated.full_name}'s profile has been updated by ${actor.full_name}.`;
    if (mirrorUpdated) {
      message += ` The linked ${mirrorStore === "postgres" ? "PostgreSQL" : "local"} account record was synced.`;
    }
    if (mirrorWarning) {
      message += ` ${mirrorWarning}`;
    }
    return res.json({
      ok: true,
      message,
      user: sanitizeAdminUser(updated, targetSource),
      mirrored: mirrorUpdated,
      mirror_warning: mirrorWarning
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
  if (!loginId || !password) {
    return res.status(400).json({ ok: false, message: "Username/phone and password are required." });
  }
  const actor = authenticateStudent(loginId, String(password));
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
  return res.json({ ok: true, classes });
});

app.post("/api/meetings", async (req, res) => {
  const { phone, identifier, password, title, kind, startsAt, durationMin, platform, joinUrl, studentIds, teacherIds, recurrence, occurrences } = req.body ?? {};
  const loginId = String(phone || identifier || "").trim();
  if (!loginId || !password) {
    return res.status(400).json({ ok: false, message: "Sign in is required to schedule a call." });
  }
  const actor = authenticateStudent(loginId, String(password));
  if (!actor) {
    return res.status(401).json({ ok: false, message: "Invalid login credentials." });
  }
  const role = String(actor.role || "").toLowerCase();
  if (!["student", "teacher", "admin", "supervisor"].includes(role)) {
    return res.status(403).json({ ok: false, message: "Only students, educators, and supervisors can schedule calls." });
  }
  try {
    const assignments = getAssignmentsForUser(actor);
    const assignedStudentIds = assignments.map((item) => Number(item.student_id));
    const assignedTeacherIds = assignments.map((item) => Number(item.teacher_id));
    const nextStudentIds = Array.isArray(studentIds) ? studentIds : [studentIds];
    const nextTeacherIds = role === "student"
      ? [actor.id]
      : role === "teacher"
      ? [actor.id, ...(Array.isArray(teacherIds) ? teacherIds : [])]
      : (Array.isArray(teacherIds) ? teacherIds : [teacherIds]);
    if (role === "student") {
      if (String(kind || "o2o").toLowerCase() !== "o2o") {
        return res.status(400).json({ ok: false, message: "Students can schedule 1 to 1 Junnu calls only." });
      }
      const requestedTeacherIds = Array.isArray(teacherIds) ? teacherIds : [teacherIds];
      if (requestedTeacherIds.length !== 1 || !assignedTeacherIds.includes(Number(requestedTeacherIds[0]))) {
        return res.status(403).json({ ok: false, message: "You can only schedule with an educator mapped to your account." });
      }
      nextStudentIds.splice(0, nextStudentIds.length, actor.id);
      nextTeacherIds.splice(0, nextTeacherIds.length, Number(requestedTeacherIds[0]));
    }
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
      return res.status(400).json({ ok: false, message: "1 to 1 needs one student and one educator." });
    }
    if (String(error.message) === "M2M_REQUIRES_GROUP") {
      return res.status(400).json({ ok: false, message: "Many to many needs at least three people." });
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

app.post("/api/admin/assignments", async (req, res) => {
  const actor = requirePrivilegedActor(req, res);
  if (!actor) {
    return;
  }
  const { studentId, teacherId } = req.body ?? {};
  try {
    const assignment = createAssignment({
      studentId,
      teacherId,
      mappedBy: actor.full_name
    });
    let pushNotifications = null;
    try {
      pushNotifications = await notifyAssignmentCreated({ assignment, requestedBy: actor });
    } catch (pushError) {
      console.error("Assignment push failed:", pushError.message);
    }
    return res.status(201).json({
      ok: true,
      message: `Mapped ${assignment.student.full_name} with ${assignment.teacher.full_name}.`,
      assignment,
      assignments: listAssignments(),
      pushNotifications
    });
  } catch (error) {
    if (String(error.message) === "STUDENT_NOT_FOUND") {
      return res.status(400).json({ ok: false, message: "Select an approved student account." });
    }
    if (String(error.message) === "TEACHER_NOT_FOUND") {
      return res.status(400).json({ ok: false, message: "Select an educator account." });
    }
    if (String(error.message) === "ASSIGNMENT_EXISTS") {
      return res.status(409).json({ ok: false, message: "That student is already mapped to this educator." });
    }
    return res.status(500).json({ ok: false, message: "Could not save the mapping." });
  }
});

app.post("/api/admin/assignments/:id/remove", (req, res) => {
  const actor = requirePrivilegedActor(req, res);
  if (!actor) {
    return;
  }
  const removed = deleteAssignment(req.params.id);
  if (!removed) {
    return res.status(404).json({ ok: false, message: "Mapping not found." });
  }
  return res.json({
    ok: true,
    message: "Student and educator mapping removed.",
    assignments: listAssignments()
  });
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
    message: `Password request ${decision} by ${actor.full_name}.`,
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
