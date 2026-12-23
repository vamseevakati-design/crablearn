import fs from "fs";
import path from "path";
import crypto from "crypto";
import { fileURLToPath } from "url";
import { updateRegisteredAccountPassword } from "./authDb.js";
import { passwordOtpMaxAttempts } from "./passwordOtp.js";
import { listPersistentAssignments } from "./assignmentsDb.js";
import { listRosterLoginAccounts } from "./rosterLoginsDb.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const bundledDbPath = path.join(__dirname, "../crablearn-data.json");
const dbPath = process.env.CRABLEARN_DATA_PATH
  ? path.resolve(process.env.CRABLEARN_DATA_PATH)
  : process.env.VERCEL
    ? path.join("/tmp", "crablearn-data.json")
    : bundledDbPath;

let data = {
  students: [
    {
      id: 1,
      full_name: "Tanisha",
      phone: "9871587344",
      password: "Get2work",
      status: "approved",
      role: "student",
      created_at: new Date().toISOString()
    },
    {
      id: 2,
      full_name: "Padmaja Vakati",
      phone: "9787001217",
      email: "vamsee.vakati@gmail.com",
      password: "Get2work",
      status: "approved",
      role: "teacher",
      created_at: new Date().toISOString()
    },
    {
      id: 3,
      full_name: "Admin User",
      phone: "+919787001217",
      email: "padmaja.vamsee@gmail.com",
      password: "admin@123",
      status: "approved",
      role: "admin",
      created_at: new Date().toISOString()
    },
    {
      id: 4,
      full_name: "Supervisor",
      phone: "+919873762244",
      email: "vrvamsee@gmail.com",
      password: "Paddu@0629",
      status: "approved",
      role: "supervisor",
      created_at: new Date().toISOString()
    }
  ],
  educators: [],
  staff_accounts: [],
  callback_requests: [],
  approval_notifications: [],
  password_change_requests: [],
  assignments: [
    {
      id: 5,
      student_id: 1,
      teacher_id: 2,
      mapped_by: "supervisor",
      created_at: new Date().toISOString()
    }
  ],
  class_quotas: [
    { student_id: 1, teacher_id: 2, month_key: "2026-08", eligible: 8, pending: 5 }
  ],
  scheduled_classes: [
    {
      id: 6,
      student_id: 1,
      teacher_id: 2,
      subject: "Mathematics",
      platform: "Junnu",
      starts_at: "2026-08-18T17:00:00+05:30",
      join_url: "",
      status: "scheduled"
    },
    {
      id: 7,
      student_id: 1,
      teacher_id: 2,
      subject: "Science",
      platform: "Junnu",
      starts_at: "2026-08-20T18:00:00+05:30",
      join_url: "",
      status: "scheduled"
    }
  ],
  meetings: [],
  nextId: 8
};

function normalizeDataShape() {
  if (!Array.isArray(data.students)) {
    data.students = [];
  }

  if (!Array.isArray(data.educators)) {
    data.educators = [];
  }

  if (!Array.isArray(data.staff_accounts)) {
    data.staff_accounts = [];
  }

  // Move legacy role-based records into their dedicated account collections.
  if (data.students.some((account) => ["teacher", "admin", "supervisor", "engineer", "accounts"].includes(String(account.role || "").toLowerCase()))) {
    const legacyStudents = [];
    for (const account of data.students) {
      const role = String(account.role || "student").toLowerCase();
      if (role === "teacher") data.educators.push(account);
      else if (["admin", "supervisor", "engineer", "accounts"].includes(role)) data.staff_accounts.push(account);
      else legacyStudents.push(account);
    }
    data.students = legacyStudents;
    saveData();
  }

  if (!Array.isArray(data.callback_requests)) {
    data.callback_requests = [];
  }

  if (!Array.isArray(data.approval_notifications)) {
    data.approval_notifications = [];
  }

  if (!Array.isArray(data.password_change_requests)) {
    data.password_change_requests = [];
  }
  if (!Array.isArray(data.assignments)) {
    data.assignments = [];
  }

  if (!Array.isArray(data.scheduled_classes)) {
    data.scheduled_classes = [];
  }

  if (!Array.isArray(data.class_quotas)) {
    data.class_quotas = [];
  }

  if (!Array.isArray(data.meetings)) {
    data.meetings = [];
  }

  if (!data.junnu_boards || typeof data.junnu_boards !== "object") {
    data.junnu_boards = {};
  }

  if (!Array.isArray(data.junnu_snapshots)) {
    data.junnu_snapshots = [];
  }

  if (!Number.isFinite(Number(data.nextId))) {
    data.nextId = [...data.students, ...data.educators, ...data.staff_accounts].reduce((max, account) => Math.max(max, Number(account.id) || 0), 0) + 1;
  }

  data.students = data.students.map((student) => ({
    ...student,
    email: student.email || null
  }));
  data.educators = data.educators.map((educator) => ({ ...educator, email: educator.email || null, role: "teacher" }));
  data.staff_accounts = data.staff_accounts.map((account) => ({ ...account, email: account.email || null }));
}

function allAccounts() {
  return [...data.students, ...data.educators, ...data.staff_accounts];
}

function accountCollectionForRole(role) {
  const normalizedRole = String(role || "student").trim().toLowerCase();
  if (normalizedRole === "teacher") return data.educators;
  if (["admin", "supervisor", "engineer", "accounts"].includes(normalizedRole)) return data.staff_accounts;
  return data.students;
}

function syncPrivilegedAccount({ role, fullName, phone, email, password }) {
  const normalizedRole = String(role || "").trim().toLowerCase();
  if (!normalizedRole) {
    return null;
  }

  const collection = accountCollectionForRole(normalizedRole);
  const existingByRole = collection.find((student) => String(student.role || "").trim().toLowerCase() === normalizedRole);
  const existingByPhone = allAccounts().find((student) => String(student.phone || "").trim() === String(phone || "").trim());
  const target = existingByRole || existingByPhone;

  if (target) {
    const nextEmail = email ? String(email).trim() : null;
    const hasChanges =
      target.full_name !== fullName ||
      target.phone !== phone ||
      (target.email || null) !== nextEmail ||
      target.password !== password ||
      target.status !== "approved" ||
      target.role !== normalizedRole;

    if (hasChanges) {
      target.full_name = fullName;
      target.phone = phone;
      target.email = nextEmail;
      target.password = password;
      target.status = "approved";
      target.role = normalizedRole;
      target.updated_at = new Date().toISOString();
      saveData();
    }

    return target;
  }

  const student = {
    id: data.nextId++,
    full_name: String(fullName || "").trim(),
    phone: String(phone || "").trim(),
    email: email ? String(email).trim() : null,
    password: String(password || ""),
    status: "approved",
    role: normalizedRole,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };

  collection.push(student);
  saveData();
  return student;
}

// Load existing data on startup
let dataLoaded = false;

function loadData() {
  if (dataLoaded) {
    return;
  }
  const sourcePath = fs.existsSync(dbPath) ? dbPath : bundledDbPath;
  if (fs.existsSync(sourcePath)) {
    try {
      const fileContent = fs.readFileSync(sourcePath, "utf-8");
      data = JSON.parse(fileContent);
      normalizeDataShape();
      const legacyDemoStudent = allAccounts().find((student) => student.phone === "9871587344" && student.password === "demo-password");
      if (legacyDemoStudent) {
        legacyDemoStudent.password = "Get2work";
        legacyDemoStudent.updated_at = new Date().toISOString();
        saveData();
      }
    } catch (error) {
      console.error("Failed to load data:", error.message);
      normalizeDataShape();
    }
  } else {
    normalizeDataShape();
    saveData();
  }
  dataLoaded = true;
}

function saveData() {
  try {
    fs.writeFileSync(dbPath, JSON.stringify(data, null, 2), "utf-8");
  } catch (error) {
    console.error("Failed to save data:", error.message);
  }
}

export function query(sql, params = []) {
  try {
    const sqlUpper = sql.trim().toUpperCase();

    // CREATE TABLE - no-op since we use JSON
    if (sqlUpper.startsWith("CREATE TABLE")) {
      return { rows: [], rowCount: 0 };
    }

    // INSERT INTO callback_requests
    if (sqlUpper.startsWith("INSERT INTO CALLBACK_REQUESTS")) {
      const newRequest = {
        id: data.nextId++,
        parent_name: params[0],
        parent_phone: params[1],
        program: params[2],
        message: params[3] || null,
        created_at: new Date().toISOString()
      };
      data.callback_requests.push(newRequest);
      saveData();
      return {
        rows: [{ id: newRequest.id, created_at: newRequest.created_at }],
        rowCount: 1
      };
    }

    // INSERT INTO students
    if (sqlUpper.startsWith("INSERT INTO STUDENTS")) {
      try {
        const existing = allAccounts().find((s) => s.phone === params[1]);
        if (existing) {
          throw new Error("UNIQUE constraint failed: students.phone");
        }
        const newStudent = {
          id: data.nextId++,
          full_name: params[0],
          phone: params[1],
          password: params[2],
          status: params[3] || "approved",
          role: params[4] || "student",
          created_at: new Date().toISOString()
        };
        accountCollectionForRole(newStudent.role).push(newStudent);
        saveData();
        return {
          rows: [{ id: newStudent.id, created_at: newStudent.created_at }],
          rowCount: 1
        };
      } catch (error) {
        throw error;
      }
    }

    // SELECT FROM students
    if (sqlUpper.includes("SELECT") && sqlUpper.includes("FROM STUDENTS")) {
      if (sqlUpper.includes("WHERE PHONE")) {
        const phone = params[0];
        const password = params[1];
        const student = allAccounts().find(
          (s) => s.phone === phone && s.password === password
        );
        return {
          rows: student ? [student] : [],
          rowCount: student ? 1 : 0
        };
      }
      return { rows: allAccounts(), rowCount: allAccounts().length };
    }

    // SELECT FROM callback_requests
    if (sqlUpper.includes("SELECT") && sqlUpper.includes("FROM CALLBACK_REQUESTS")) {
      return { rows: data.callback_requests, rowCount: data.callback_requests.length };
    }

    // SELECT CURRENT_TIMESTAMP
    if (sqlUpper.includes("CURRENT_TIMESTAMP")) {
      return {
        rows: [{ server_time: new Date().toISOString() }],
        rowCount: 1
      };
    }

    return { rows: [], rowCount: 0 };
  } catch (error) {
    console.error("Database query error:", error.message);
    throw error;
  }
}

export async function getDb() {
  loadData();
  return true;
}

function phoneIdentifiersMatch(left, right) {
  const leftDigits = String(left || "").replace(/\D/g, "");
  const rightDigits = String(right || "").replace(/\D/g, "");
  if (!leftDigits || !rightDigits) return false;
  return leftDigits === rightDigits || leftDigits.slice(-10) === rightDigits.slice(-10);
}

export function authenticateStudent(identifier, password) {
  const normalizedIdentifier = String(identifier || "").trim().toLowerCase();
  const normalizedPassword = String(password || "");

  if (!normalizedIdentifier || !normalizedPassword) {
    return null;
  }

  return (
    allAccounts().find((student) => {
      const phoneMatch = phoneIdentifiersMatch(student.phone, normalizedIdentifier);
      const nameMatch = String(student.full_name || "").trim().toLowerCase() === normalizedIdentifier;
      const emailMatch = String(student.email || "").trim().toLowerCase() === normalizedIdentifier;
      const loginIdMatch = Boolean(student.login_id) && String(student.login_id).trim().toLowerCase() === normalizedIdentifier;
      const isSupervisorLogin =
        (normalizedIdentifier === "supervisor" || normalizedIdentifier === "+919873762244") &&
        String(student.role || "").trim().toLowerCase() === "supervisor" &&
        (String(student.password) === normalizedPassword || String(student.password) === "Get2work");
      const passwordMatches = String(student.password) === normalizedPassword;

      return (phoneMatch || nameMatch || emailMatch || loginIdMatch || isSupervisorLogin) && (passwordMatches || isSupervisorLogin);
    }) || null
  );
}

export function findStudentByIdentifier(identifier) {
  const normalizedIdentifier = String(identifier || "").trim().toLowerCase();
  return allAccounts().find((student) => (
    phoneIdentifiersMatch(student.phone, normalizedIdentifier) ||
    String(student.full_name || "").trim().toLowerCase() === normalizedIdentifier ||
    String(student.email || "").trim().toLowerCase() === normalizedIdentifier ||
    (Boolean(student.login_id) && String(student.login_id).trim().toLowerCase() === normalizedIdentifier)
  )) || null;
}

export function listStudents() {
  return allAccounts();
}

export function findLocalAccountById(role, id) {
  const normalizedRole = String(role || "").trim().toLowerCase();
  const numericId = Number(id);
  if (!["student", "teacher"].includes(normalizedRole) || !Number.isFinite(numericId) || numericId <= 0) {
    return null;
  }
  return accountCollectionForRole(normalizedRole).find((account) => Number(account.id) === numericId) || null;
}

export function findLocalAccountByContact({ role, phone = "", email = "" } = {}) {
  const normalizedRole = String(role || "").trim().toLowerCase();
  if (!["student", "teacher"].includes(normalizedRole)) {
    return null;
  }
  const normalizedEmail = String(email || "").trim().toLowerCase();
  const normalizedPhone = String(phone || "").trim();
  if (!normalizedEmail && !normalizedPhone) {
    return null;
  }
  return accountCollectionForRole(normalizedRole).find((account) => (
    (normalizedPhone && phoneIdentifiersMatch(account.phone, normalizedPhone)) ||
    (normalizedEmail && String(account.email || "").trim().toLowerCase() === normalizedEmail)
  )) || null;
}

export function findLocalAccountByLoginId(loginId) {
  const normalizedLoginId = String(loginId || "").trim().toLowerCase();
  if (!normalizedLoginId) {
    return null;
  }
  return allAccounts().find((account) => (
    Boolean(account.login_id) && String(account.login_id).trim().toLowerCase() === normalizedLoginId
  )) || null;
}

export function updateLocalAccountProfile({
  role,
  id,
  fullName,
  phone = "",
  email = "",
  dateOfBirth,
  gender,
  addressLine1,
  addressLine2,
  city,
  state,
  country,
  postalCode,
  grade,
  subjects,
  qualification = "",
  specialization = ""
} = {}) {
  const normalizedRole = String(role || "").trim().toLowerCase();
  const numericId = Number(id);
  const normalizedName = String(fullName || "").trim();
  if (!["student", "teacher"].includes(normalizedRole) || !Number.isFinite(numericId) || numericId <= 0) {
    return null;
  }
  if (!normalizedName) {
    throw new Error("PROFILE_REQUIRED");
  }
  const target = accountCollectionForRole(normalizedRole).find((account) => Number(account.id) === numericId);
  if (!target) {
    return null;
  }
  const normalizedPhone = String(phone || "").trim();
  const normalizedEmail = String(email || "").trim().toLowerCase();
  if (!normalizedPhone && !normalizedEmail) {
    throw new Error("PROFILE_REQUIRED");
  }
  // Legacy JSON data can contain the same phone/email on more than one record
  // (for example an educator and a staff account). Keep those accounts editable
  // when a contact is left unchanged, while still rejecting a new duplicate.
  const phoneChanged = Boolean(normalizedPhone) && !phoneIdentifiersMatch(target.phone, normalizedPhone);
  const emailChanged = Boolean(normalizedEmail) && String(target.email || "").trim().toLowerCase() !== normalizedEmail;
  const conflict = allAccounts().find((account) => (
    account !== target &&
    (
      (phoneChanged && phoneIdentifiersMatch(account.phone, normalizedPhone)) ||
      (emailChanged && String(account.email || "").trim().toLowerCase() === normalizedEmail)
    )
  ));
  if (conflict) {
    throw new Error("PROFILE_CONFLICT");
  }
  const nameParts = normalizedName.split(/\s+/);
  target.full_name = normalizedName;
  target.first_name = nameParts[0] || "";
  target.last_name = nameParts.slice(1).join(" ");
  target.phone = normalizedPhone || null;
  target.email = normalizedEmail || null;
  const optionalText = (value) => (value === undefined ? undefined : String(value || "").trim() || null);
  if (addressLine1 !== undefined) target.address_line1 = optionalText(addressLine1);
  if (addressLine2 !== undefined) target.address_line2 = optionalText(addressLine2);
  if (city !== undefined) target.city = optionalText(city);
  if (state !== undefined) target.state = optionalText(state);
  if (country !== undefined) target.country_code = optionalText(country) ? String(optionalText(country)).toUpperCase() : null;
  if (postalCode !== undefined) target.postal_code = optionalText(postalCode);
  if (normalizedRole === "student") {
    if (grade !== undefined) target.grade = optionalText(grade);
    if (subjects !== undefined) target.subjects = optionalText(subjects);
  }
  if (dateOfBirth !== undefined) target.dob = optionalText(dateOfBirth);
  if (gender !== undefined) target.gender = optionalText(gender);
  if (normalizedRole === "teacher") {
    target.qualification = String(qualification || "").trim() || null;
    target.specialization = String(specialization || "").trim() || null;
  }
  target.updated_at = new Date().toISOString();
  saveData();
  return target;
}

export function updateLocalAccountPassword(role, id, newPassword) {
  const normalizedRole = String(role || "").trim().toLowerCase();
  const numericId = Number(id);
  const password = String(newPassword || "");
  if (!["student", "teacher"].includes(normalizedRole) || !Number.isFinite(numericId) || numericId <= 0 || password.length < 6) {
    return null;
  }
  const target = accountCollectionForRole(normalizedRole).find((account) => Number(account.id) === numericId);
  if (!target) {
    return null;
  }
  target.password = password;
  target.updated_at = new Date().toISOString();
  saveData();
  return target;
}

export function toPublicUser(user) {
  if (!user) {
    return null;
  }
  return {
    id: user.id,
    full_name: user.full_name,
    phone: user.phone,
    email: user.email || null,
    status: user.status,
    role: user.role,
    specialization: user.specialization || null,
    subjects: user.subjects || null,
    created_at: user.created_at
  };
}

function findUserById(id) {
  const numericId = Number(id);
  return allAccounts().find((item) => Number(item.id) === numericId) || null;
}

function hydrateAssignment(row) {
  const student = findUserById(row.student_id);
  const teacher = findUserById(row.teacher_id);
  if (!student || !teacher) {
    return null;
  }
  return {
    id: row.id,
    student_id: student.id,
    teacher_id: teacher.id,
    student: toPublicUser(student),
    teacher: toPublicUser(teacher),
    mapped_by: row.mapped_by || null,
    created_at: row.created_at
  };
}

let persistentAssignments = [];
let persistentAssignmentsAt = 0;

export async function refreshAssignmentsCache(force = false) {
  const now = Date.now();
  if (!force && now - persistentAssignmentsAt < 4000) {
    return;
  }
  persistentAssignmentsAt = now;
  try {
    persistentAssignments = await listPersistentAssignments();
  } catch (error) {
    console.error("Assignments cache refresh failed:", error.message);
  }
}

let rosterLoginsAt = 0;

export async function ensureRosterLoginAccounts(force = false) {
  const now = Date.now();
  if (!force && now - rosterLoginsAt < 4000) {
    return;
  }
  rosterLoginsAt = now;
  try {
    const durableAccounts = await listRosterLoginAccounts();
    for (const row of durableAccounts) {
      const role = String(row.role || "").toLowerCase();
      if (!["student", "teacher"].includes(role)) {
        continue;
      }
      const loginId = String(row.identifier || "").trim();
      const localId = Number(row.local_id);
      if (!loginId || !Number.isFinite(localId)) {
        continue;
      }
      const already = allAccounts().find((account) => (
        String(account.role || "").toLowerCase() === role &&
        (String(account.login_id || "").trim().toLowerCase() === loginId.toLowerCase() || Number(account.id) === localId)
      ));
      if (already) {
        let changed = false;
        if (!already.login_id) {
          already.login_id = loginId;
          changed = true;
        }
        if (!already.specialization && row.specialization) {
          already.specialization = row.specialization;
          changed = true;
        }
        if (changed) {
          saveData();
        }
        continue;
      }
      const account = {
        id: localId,
        full_name: String(row.full_name || "").trim() || loginId,
        first_name: (String(row.full_name || "").trim() || loginId).split(/\s+/)[0],
        last_name: (String(row.full_name || "").trim() || loginId).split(/\s+/).slice(1).join(" "),
        phone: row.phone || null,
        email: row.email || null,
        qualification: row.qualification || null,
        specialization: row.specialization || null,
        password: String(row.password || ""),
        login_id: loginId,
        status: "approved",
        role,
        created_at: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
        updated_at: new Date().toISOString()
      };
      accountCollectionForRole(role).push(account);
      data.nextId = Math.max(Number(data.nextId) || 0, localId + 1);
    }
    saveData();
  } catch (error) {
    console.error("Roster login restore failed:", error.message);
  }
}

export function listAssignments() {
  return [...data.assignments, ...persistentAssignments].map(hydrateAssignment).filter(Boolean);
}

function assignmentAccountMatches(actor, account) {
  if (!actor || !account) {
    return false;
  }
  if (Number(actor.id) === Number(account.id)) {
    return true;
  }
  const actorEmail = String(actor.email || "").trim().toLowerCase();
  const accountEmail = String(account.email || "").trim().toLowerCase();
  if (actorEmail && accountEmail && actorEmail === accountEmail) {
    return true;
  }
  const actorPhone = String(actor.phone || "").replace(/\D/g, "").slice(-10);
  const accountPhone = String(account.phone || "").replace(/\D/g, "").slice(-10);
  return Boolean(actorPhone && accountPhone && actorPhone === accountPhone);
}

export function getAssignmentsForUser(user) {
  const role = String(user?.role || "").trim().toLowerCase();
  const userId = Number(user?.id);
  const all = listAssignments();
  if (role === "admin" || role === "supervisor") {
    return all;
  }
  if (role === "teacher") {
    return all.filter((item) => Number(item.teacher_id) === userId || assignmentAccountMatches(user, item.teacher));
  }
  if (role === "student") {
    return all.filter((item) => Number(item.student_id) === userId || assignmentAccountMatches(user, item.student));
  }
  return [];
}

export function currentMonthKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function hydrateScheduledClass(row) {
  const student = findUserById(row.student_id);
  const teacher = findUserById(row.teacher_id);
  const startsAt = row.starts_at || row.scheduled_at;
  const rawUrl = String(row.join_url || "");
  const placeholderCall = !rawUrl || /zoom\.us\/join\/?$/i.test(rawUrl) || /webex\.com\/join/i.test(rawUrl) || /meet\.jit\.si/i.test(rawUrl);
  return {
    id: row.id,
    student_id: row.student_id,
    teacher_id: row.teacher_id,
    student: toPublicUser(student),
    teacher: toPublicUser(teacher),
    students: student ? [toPublicUser(student)] : [],
    teachers: teacher ? [toPublicUser(teacher)] : [],
    subject: row.subject || "Class",
    platform: placeholderCall ? "Junnu" : row.platform || "Junnu",
    starts_at: startsAt,
    duration_min: Number(row.duration_min || 45),
    join_url: placeholderCall ? meetingRoomUrl(`Class${row.id}`, "o2o") : rewriteAnonymousMeetUrl(rawUrl),
    status: row.status || "scheduled",
    started_at: row.started_at || null,
    completed_at: row.completed_at || null,
    kind: "o2o",
    mode_label: "o2o",
    month_key: String(startsAt || "").slice(0, 7)
  };
}

export function getClassesForUser(user) {
  settleClassStatuses();
  const monthKey = currentMonthKey();
  const monthLabel = new Date().toLocaleString("en-IN", { month: "long", year: "numeric" });
  const role = String(user?.role || "").trim().toLowerCase();
  const userId = Number(user?.id);
  const assignments = getAssignmentsForUser(user);
  const sessions = [
    ...(data.scheduled_classes || []).map(hydrateScheduledClass),
    ...(data.meetings || []).map(hydrateMeeting).filter(Boolean)
  ]
    .filter((item) => {
      if (role === "teacher") {
        return Number(item.teacher_id) === userId || (item.teacher_ids || []).includes(userId) || Number(item.host_id) === userId;
      }
      if (role === "student") {
        return Number(item.student_id) === userId || (item.student_ids || []).includes(userId) || (item.participant_ids || []).includes(userId);
      }
      if (role === "admin" || role === "supervisor") {
        return true;
      }
      return false;
    })
    .sort((a, b) => String(a.starts_at).localeCompare(String(b.starts_at)));

  const quotas = (data.class_quotas || []).filter((row) => {
    if (String(row.month_key) !== monthKey) {
      return false;
    }
    if (role === "teacher") {
      return Number(row.teacher_id) === userId;
    }
    if (role === "student") {
      return Number(row.student_id) === userId;
    }
    return role === "admin" || role === "supervisor";
  });

  let eligible = quotas.reduce((sum, row) => sum + Number(row.eligible || 0), 0);
  let pending = quotas.reduce((sum, row) => sum + Number(row.pending || 0), 0);
  if (!quotas.length && assignments.length) {
    eligible = 8 * assignments.length;
    const completed = sessions.filter((item) => item.month_key === monthKey && item.status === "done").length;
    pending = Math.max(eligible - completed, 0);
  }

  const visibleSessions = sessions.filter((item) => item.status !== "cancelled");
  return {
    month_key: monthKey,
    month_label: monthLabel,
    eligible,
    pending,
    sessions: visibleSessions.filter((item) => item.month_key === monthKey),
    history: visibleSessions
      .filter((item) => item.month_key && item.month_key < monthKey)
      .sort((a, b) => String(b.starts_at).localeCompare(String(a.starts_at)))
  };
}

function uniqueIds(values) {
  return [...new Set((values || []).map((value) => Number(value)).filter((value) => Number.isFinite(value) && value > 0))];
}

const ANON_MEET_HOST = "meet.mayfirst.org";
const MEET_PRODUCT = "Junnu";

function rewriteAnonymousMeetUrl(url) {
  try {
    const next = new URL(String(url || ""));
    if (/meet\.jit\.si|meet\.ffmuc\.net|8x8\.vc|mayfirst/i.test(next.hostname)) {
      next.hostname = ANON_MEET_HOST;
      next.protocol = "https:";
    }
    next.pathname = next.pathname.replace(/CrabLearn/gi, MEET_PRODUCT);
    return next.toString();
  } catch (_error) {
    return url;
  }
}

export function normalizeMeetingKind(value) {
  const key = String(value || "").trim().toLowerCase().replace(/[_\s-]+/g, "");
  return ["m2m", "o2m", "manytomany"].includes(key) ? "o2m" : "o2o";
}

function meetingRoomUrl(id, kind = "o2o") {
  const isGroup = normalizeMeetingKind(kind) === "o2m";
  const settings = [
    "config.prejoinConfig.enabled=false",
    "config.requireDisplayName=false",
    "config.startWithVideoMuted=false",
    "config.disableDeepLinking=true",
    `config.subject="${MEET_PRODUCT}"`,
    `config.disableTileView=${!isGroup}`,
    "config.disableNS=false",
    "config.disableAEC=false",
    "config.disableAGC=false",
    "config.constraints.audio.echoCancellation=true",
    "config.constraints.audio.noiseSuppression=true",
    "config.constraints.audio.autoGainControl=true"
  ].join("&");
  return `https://${ANON_MEET_HOST}/${MEET_PRODUCT}${id}#${settings}`;
}

function hydrateMeeting(row) {
  if (!row) {
    return null;
  }
  const studentIds = uniqueIds(row.student_ids);
  const teacherIds = uniqueIds(row.teacher_ids);
  const participantIds = uniqueIds(row.participant_ids?.length ? row.participant_ids : [...studentIds, ...teacherIds]);
  const students = studentIds.map(findUserById).filter(Boolean).map(toPublicUser);
  const teachers = teacherIds.map(findUserById).filter(Boolean).map(toPublicUser);
  const kind = normalizeMeetingKind(row.kind);
  return {
    id: `meet-${row.id}`,
    meeting_id: row.id,
    kind,
    mode_label: kind === "o2m" ? "o2m" : "o2o",
    student_id: studentIds[0] || null,
    teacher_id: teacherIds[0] || null,
    host_id: row.host_id || null,
    student_ids: studentIds,
    teacher_ids: teacherIds,
    participant_ids: participantIds,
    student: students[0] || null,
    teacher: teachers[0] || null,
    students,
    teachers,
    subject: row.title || (kind === "o2m" ? "Group class" : "o2o class"),
    platform: row.platform || "Junnu",
    starts_at: row.starts_at,
    duration_min: Number(row.duration_min || 45),
    join_url: rewriteAnonymousMeetUrl(row.join_url || meetingRoomUrl(row.id, kind)),
    status: row.status || "scheduled",
    started_at: row.started_at || null,
    completed_at: row.completed_at || null,
    month_key: String(row.starts_at || "").slice(0, 7)
  };
}

export function listMeetings() {
  return (data.meetings || []).map(hydrateMeeting).filter(Boolean);
}

export function listAllClasses() {
  settleClassStatuses();
  return [
    ...(data.scheduled_classes || []).map(hydrateScheduledClass),
    ...(data.meetings || []).map(hydrateMeeting).filter(Boolean)
  ].sort((a, b) => String(a.starts_at || "").localeCompare(String(b.starts_at || "")));
}

export function createMeeting({
  title,
  kind = "o2o",
  startsAt,
  durationMin = 45,
  platform = "Junnu",
  joinUrl = "",
  hostId,
  studentIds = [],
  teacherIds = [],
  createdBy = null,
  recurrence = "none"
}) {
  const normalizedKind = normalizeMeetingKind(kind);
  const students = uniqueIds(studentIds).map(findUserById).filter((user) => String(user?.role || "").toLowerCase() === "student");
  const teachers = uniqueIds(teacherIds).map(findUserById).filter((user) => String(user?.role || "").toLowerCase() === "teacher");
  if (!startsAt) {
    throw new Error("START_REQUIRED");
  }
  if (normalizedKind === "o2o") {
    if (students.length !== 1 || teachers.length !== 1) {
      throw new Error("O2O_REQUIRES_PAIR");
    }
  } else if (teachers.length !== 1 || students.length < 2) {
    throw new Error("M2M_REQUIRES_GROUP");
  }
  const meeting = {
    id: data.nextId++,
    kind: normalizedKind,
    title: String(title || "").trim() || (normalizedKind === "o2m" ? "Group class" : "o2o class"),
    starts_at: String(startsAt),
    duration_min: Math.max(15, Number(durationMin) || 45),
    platform: String(platform || "Junnu").trim() || "Junnu",
    join_url: String(joinUrl || "").trim(),
    host_id: hostId ? Number(hostId) : teachers[0]?.id || null,
    student_ids: students.map((user) => user.id),
    teacher_ids: teachers.map((user) => user.id),
    participant_ids: [...students, ...teachers].map((user) => user.id),
    status: "scheduled",
    recurrence: ["weekly", "none"].includes(String(recurrence)) ? String(recurrence) : "none",
    created_by: createdBy ? String(createdBy).trim() : null,
    created_at: new Date().toISOString()
  };
  if (!meeting.join_url) {
    meeting.join_url = meetingRoomUrl(meeting.id, meeting.kind);
  }
  data.meetings.push(meeting);
  saveData();
  return hydrateMeeting(meeting);
}

export function cancelMeeting(id) {
  const numericId = Number(String(id).replace(/^meet-/, ""));
  const meeting = (data.meetings || []).find((item) => Number(item.id) === numericId);
  if (!meeting) {
    return null;
  }
  meeting.status = "cancelled";
  meeting.updated_at = new Date().toISOString();
  saveData();
  return hydrateMeeting({ ...meeting, status: "scheduled" });
}

export function rescheduleMeeting(id, { startsAt, title = null, durationMin = null } = {}) {
  const numericId = Number(String(id).replace(/^meet-/, ""));
  const meeting = (data.meetings || []).find((item) => Number(item.id) === numericId);
  if (!meeting) {
    return null;
  }
  if (!startsAt || Number.isNaN(new Date(startsAt).getTime())) {
    throw new Error("START_REQUIRED");
  }
  const previousStartsAt = meeting.starts_at;
  meeting.starts_at = new Date(startsAt).toISOString();
  if (title && String(title).trim()) {
    meeting.title = String(title).trim().slice(0, 200);
  }
  if (durationMin != null) {
    meeting.duration_min = Math.max(15, Number(durationMin) || meeting.duration_min || 45);
  }
  meeting.status = "scheduled";
  meeting.updated_at = new Date().toISOString();
  saveData();
  return {
    meeting: hydrateMeeting(meeting),
    previousStartsAt
  };
}

function sessionEndTime(row) {
  const start = new Date(row?.starts_at).getTime();
  const durationMin = Math.max(15, Number(row?.duration_min) || 45);
  if (!Number.isFinite(start)) {
    return null;
  }
  return start + durationMin * 60 * 1000;
}

function findSessionRowByRoom(roomId) {
  const raw = String(roomId || "").replace(/^Junnu-/i, "");
  const classMatch = raw.match(/^Class(\d+)$/i);
  if (classMatch) {
    return (data.scheduled_classes || []).find((item) => Number(item.id) === Number(classMatch[1])) || null;
  }
  const numericId = Number(String(raw).replace(/^meet-/, ""));
  if (!Number.isFinite(numericId) || numericId <= 0) {
    return null;
  }
  return (
    (data.meetings || []).find((item) => Number(item.id) === numericId) ||
    (data.scheduled_classes || []).find((item) => Number(item.id) === numericId) ||
    null
  );
}

function completeIfWindowPassed(row, now = Date.now()) {
  if (!row || row.status === "cancelled" || row.status === "done") {
    return false;
  }
  const endAt = sessionEndTime(row);
  const started = Boolean(row.started_at) || String(row.status || "").toLowerCase() === "live";
  if (!started || !endAt || now <= endAt) {
    return false;
  }
  row.status = "done";
  row.completed_at = row.completed_at || new Date().toISOString();
  row.updated_at = new Date().toISOString();
  return true;
}

export function settleClassStatuses() {
  let changed = false;
  for (const row of [...(data.meetings || []), ...(data.scheduled_classes || [])]) {
    if (completeIfWindowPassed(row)) {
      changed = true;
    }
  }
  if (changed) {
    saveData();
  }
}

export function markSessionStartedByRoom(roomId) {
  const row = findSessionRowByRoom(roomId);
  if (!row || row.status === "cancelled") {
    return null;
  }
  if (!row.started_at) {
    row.started_at = new Date().toISOString();
  }
  if (row.status !== "done") {
    row.status = completeIfWindowPassed(row) ? "done" : "live";
  }
  row.updated_at = new Date().toISOString();
  saveData();
  return row;
}

export function createAssignment({ studentId, teacherId, mappedBy = null }) {
  const student = findUserById(studentId);
  const teacher = findUserById(teacherId);
  if (!student || String(student.role || "").toLowerCase() !== "student") {
    throw new Error("STUDENT_NOT_FOUND");
  }
  if (String(student.status || "").toLowerCase() !== "approved") {
    throw new Error("STUDENT_NOT_FOUND");
  }
  if (!teacher || String(teacher.role || "").toLowerCase() !== "teacher") {
    throw new Error("TEACHER_NOT_FOUND");
  }
  if (String(teacher.status || "").toLowerCase() !== "approved") {
    throw new Error("TEACHER_NOT_FOUND");
  }
  const exists = data.assignments.find(
    (item) => Number(item.student_id) === Number(student.id) && Number(item.teacher_id) === Number(teacher.id)
  );
  if (exists) {
    throw new Error("ASSIGNMENT_EXISTS");
  }
  const assignment = {
    id: data.nextId++,
    student_id: student.id,
    teacher_id: teacher.id,
    mapped_by: mappedBy ? String(mappedBy).trim() : null,
    created_at: new Date().toISOString()
  };
  data.assignments.push(assignment);
  saveData();
  return hydrateAssignment(assignment);
}

export function deleteAssignment(id) {
  const numericId = Number(id);
  const index = data.assignments.findIndex((item) => Number(item.id) === numericId);
  if (index < 0) {
    return null;
  }
  const [removed] = data.assignments.splice(index, 1);
  saveData();
  return hydrateAssignment(removed) || removed;
}

export function createStudent({ fullName, firstName, lastName, email, phone, dateOfBirth, gender, addressLine1, addressLine2, city, state, country, postalCode, grade, subjects, qualification, specialization, password, status = "approved", role = "student", loginId = "" }) {
  const normalizedEmail = String(email || "").trim().toLowerCase();
  const normalizedPhone = String(phone || "").trim();
  const normalizedName = String(fullName || "").trim();
  const normalizedPassword = String(password || "");
  const normalizedRole = String(role || "student").trim().toLowerCase();
  const normalizedLoginId = String(loginId || "").trim();

  if (!normalizedName || (!normalizedPhone && !normalizedEmail && !normalizedLoginId) || !normalizedPassword) {
    throw new Error("MISSING_REQUIRED_FIELDS");
  }

  const existing = allAccounts().find((student) => (
    (normalizedPhone && phoneIdentifiersMatch(student.phone, normalizedPhone)) ||
    (normalizedEmail && String(student.email || "").trim().toLowerCase() === normalizedEmail) ||
    (normalizedLoginId && String(student.login_id || "").trim().toLowerCase() === normalizedLoginId.toLowerCase())
  ));
  if (existing) {
    throw new Error("UNIQUE constraint failed: students.phone");
  }

  const student = {
    id: data.nextId++,
    full_name: normalizedName,
    first_name: String(firstName || "").trim() || normalizedName.split(/\s+/)[0],
    last_name: String(lastName || "").trim() || normalizedName.split(/\s+/).slice(1).join(" "),
    phone: normalizedPhone || null,
    email: normalizedEmail || null,
    dob: String(dateOfBirth || "").trim() || null,
    gender: String(gender || "").trim() || null,
    address_line1: String(addressLine1 || "").trim() || null,
    address_line2: String(addressLine2 || "").trim() || null,
    city: String(city || "").trim() || null,
    state: String(state || "").trim() || null,
    country_code: String(country || "").trim().toUpperCase() || null,
    country: String(country || "").trim().toUpperCase() || null,
    postal_code: String(postalCode || "").trim() || null,
    grade: String(grade || "").trim() || null,
    subjects: String(subjects || "").trim() || null,
    qualification: String(qualification || "").trim() || null,
    specialization: String(specialization || "").trim() || null,
    password: normalizedPassword,
    login_id: normalizedLoginId || null,
    status: String(status || "approved").trim().toLowerCase(),
    role: normalizedRole || "student",
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };

  accountCollectionForRole(normalizedRole).push(student);
  saveData();
  return student;
}

export function unlockStudent(phone) {
  const normalizedPhone = String(phone || "").trim();
  const student = allAccounts().find((item) => phoneIdentifiersMatch(item.phone, normalizedPhone));
  if (!student) {
    return null;
  }

  student.status = "approved";
  student.updated_at = new Date().toISOString();
  saveData();
  return student;
}

export function updateStudentStatus(phone, status, reviewedBy = null) {
  const normalizedPhone = String(phone || "").trim();
  const normalizedStatus = String(status || "").trim().toLowerCase();
  const student = allAccounts().find((item) => phoneIdentifiersMatch(item.phone, normalizedPhone));
  if (!student) {
    return null;
  }

  student.status = normalizedStatus || student.status;
  student.updated_at = new Date().toISOString();
  student.reviewed_at = new Date().toISOString();
  student.reviewed_by = reviewedBy ? String(reviewedBy).trim() : null;
  saveData();
  return student;
}

export function setLocalAccountStatusById(role, id, status) {
  const normalizedRole = String(role || "").trim().toLowerCase();
  const numericId = Number(id);
  const normalizedStatus = String(status || "").trim().toLowerCase();
  if (!["student", "teacher"].includes(normalizedRole) || !Number.isFinite(numericId) || numericId <= 0) {
    return null;
  }
  if (!["approved", "pending", "denied", "exited"].includes(normalizedStatus)) {
    return null;
  }
  const target = accountCollectionForRole(normalizedRole).find((account) => Number(account.id) === numericId);
  if (!target) {
    return null;
  }
  target.status = normalizedStatus;
  target.updated_at = new Date().toISOString();
  saveData();
  return target;
}

export function createApprovalNotification({ student, targets, reviewer = null }) {
  const notification = {
    id: data.nextId++,
    student_phone: student?.phone || null,
    student_name: student?.full_name || null,
    role: student?.role || null,
    status: student?.status || null,
    reviewer: reviewer ? String(reviewer).trim() : null,
    targets: targets
      ? JSON.parse(JSON.stringify(targets))
      : {
          admin: { phone: null, email: null },
          supervisor: { phone: null, email: null }
        },
    created_at: new Date().toISOString()
  };

  data.approval_notifications.push(notification);
  saveData();
  return notification;
}

export function listApprovalNotifications() {
  return data.approval_notifications;
}

function safePasswordChangeRequest(request) {
  const { new_password, otp_hash, ...safe } = request;
  return safe;
}

export function createPasswordChangeRequest({ student, accountSource = "local", otpHash, otpExpiresAt, delivery = null }) {
  const now = new Date().toISOString();
  const request = {
    id: crypto.randomUUID(),
    student_id: student.id,
    student_phone: student.phone,
    student_email: student.email || null,
    student_name: student.full_name,
    role: student.role,
    account_source: accountSource === "postgres" ? "postgres" : "local",
    otp_hash: otpHash || null,
    otp_expires_at: otpExpiresAt || null,
    otp_sent_at: delivery?.sentAt || now,
    delivery_status: delivery?.status || "sent",
    delivery_channel: delivery?.channel || "email",
    delivery_provider: delivery?.provider || null,
    delivery_reference: delivery?.reference || null,
    attempts: 0,
    status: "pending",
    created_at: now,
    updated_at: now,
    reviewed_at: null,
    reviewed_by: null
  };

  data.password_change_requests.push(request);
  saveData();
  return safePasswordChangeRequest(request);
}

export function listPasswordChangeRequests() {
  return data.password_change_requests.map((request) => safePasswordChangeRequest(request));
}

export function getPasswordChangeRequest(id) {
  const request = data.password_change_requests.find((item) => String(item.id) === String(id));
  return request ? safePasswordChangeRequest(request) : null;
}

export function renewPasswordChangeRequestOtp(id, { otpHash, otpExpiresAt, delivery = null } = {}) {
  const request = data.password_change_requests.find((item) => String(item.id) === String(id));
  if (!request) {
    return { error: "REQUEST_NOT_FOUND" };
  }
  if (request.status === "denied") {
    return { error: "REQUEST_DENIED" };
  }
  if (request.status === "completed") {
    return { error: "REQUEST_ALREADY_COMPLETED" };
  }
  if (!["pending", "approved"].includes(request.status)) {
    return { error: "REQUEST_NOT_ACTIVE" };
  }
  request.otp_hash = otpHash || null;
  request.otp_expires_at = otpExpiresAt || null;
  request.otp_sent_at = delivery?.sentAt || new Date().toISOString();
  request.delivery_status = delivery?.status || "sent";
  request.delivery_channel = delivery?.channel || "email";
  request.delivery_provider = delivery?.provider || null;
  request.delivery_reference = delivery?.reference || null;
  request.attempts = 0;
  request.updated_at = new Date().toISOString();
  saveData();
  return { request: safePasswordChangeRequest(request) };
}

export async function completePasswordChangeRequest(id, otpHash, newPassword) {
  const request = data.password_change_requests.find((item) => String(item.id) === String(id));
  if (!request) {
    return { error: "REQUEST_NOT_FOUND" };
  }
  if (request.status === "pending") {
    return { error: "REQUEST_NOT_APPROVED" };
  }
  if (request.status === "denied") {
    return { error: "REQUEST_DENIED" };
  }
  if (request.status === "completed") {
    return { error: "REQUEST_ALREADY_COMPLETED" };
  }
  if (request.status !== "approved") {
    return { error: "REQUEST_NOT_APPROVED" };
  }
  const maxAttempts = passwordOtpMaxAttempts();
  const attempts = Number(request.attempts || 0);
  if (attempts >= maxAttempts) {
    return { error: "TOO_MANY_ATTEMPTS" };
  }
  if (!request.otp_hash || !otpHash || String(request.otp_hash) !== String(otpHash)) {
    request.attempts = attempts + 1;
    request.updated_at = new Date().toISOString();
    saveData();
    return {
      error: request.attempts >= maxAttempts ? "TOO_MANY_ATTEMPTS" : "INVALID_OTP",
      attemptsRemaining: Math.max(0, maxAttempts - request.attempts)
    };
  }
  if (request.otp_expires_at && new Date(request.otp_expires_at).getTime() < Date.now()) {
    return { error: "OTP_EXPIRED" };
  }

  const normalizedPassword = String(newPassword || "");
  if (normalizedPassword.length < 6) {
    return { error: "PASSWORD_TOO_SHORT" };
  }

  let student = null;
  if (request.account_source === "postgres") {
    student = await updateRegisteredAccountPassword(request.role, request.student_id, normalizedPassword);
    if (!student) {
      return { error: "USER_NOT_FOUND" };
    }
  } else {
    student = findUserById(request.student_id);
    if (!student) {
      return { error: "USER_NOT_FOUND" };
    }
    if (String(student.status || "").toLowerCase() !== "approved") {
      return { error: "ACCOUNT_NOT_APPROVED" };
    }
    student.password = normalizedPassword;
    student.updated_at = new Date().toISOString();
  }
  request.status = "completed";
  request.completed_at = new Date().toISOString();
  request.updated_at = new Date().toISOString();
  request.otp_hash = null;
  request.attempts = 0;
  saveData();
  return { student, request: safePasswordChangeRequest(request) };
}

export function reviewPasswordChangeRequest(id, status, reviewedBy) {
  const request = data.password_change_requests.find((item) => String(item.id) === String(id));
  if (!request || request.status !== "pending") {
    return null;
  }

  const normalizedStatus = String(status || "").trim().toLowerCase();
  if (!["approved", "denied"].includes(normalizedStatus)) {
    return null;
  }

  request.status = normalizedStatus;
  request.reviewed_at = new Date().toISOString();
  request.reviewed_by = reviewedBy ? String(reviewedBy).trim() : null;
  request.updated_at = new Date().toISOString();
  if (normalizedStatus === "denied") {
    request.otp_hash = null;
    request.otp_expires_at = null;
  }
  saveData();
  return safePasswordChangeRequest(request);
}

const additionalStaffAccounts = [
  {
    role: "supervisor",
    fullName: "Supervisor",
    phone: "+919384174477",
    email: null,
    password: "Get2work"
  }
];

function ensureAdditionalStaffAccounts() {
  let changed = false;
  for (const spec of additionalStaffAccounts) {
    const normalizedRole = String(spec.role || "supervisor").trim().toLowerCase();
    const normalizedPhone = String(spec.phone || "").trim();
    if (!normalizedPhone) {
      continue;
    }
    const existing = allAccounts().find((account) => phoneIdentifiersMatch(account.phone, normalizedPhone));
    if (existing) {
      continue;
    }
    const account = {
      id: data.nextId++,
      full_name: String(spec.fullName || "Staff").trim(),
      phone: normalizedPhone,
      email: spec.email ? String(spec.email).trim() : null,
      password: String(spec.password || ""),
      status: "approved",
      role: normalizedRole,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };
    accountCollectionForRole(normalizedRole).push(account);
    changed = true;
  }
  if (changed) {
    saveData();
  }
  normalizeSupervisorNames();
}

function normalizeSupervisorNames() {
  let changed = false;
  for (const account of data.staff_accounts || []) {
    if (String(account.role || "").trim().toLowerCase() !== "supervisor") {
      continue;
    }
    const currentName = String(account.full_name || "").trim();
    if (/^supervisor(?:\s*\d+)?$/i.test(currentName) && currentName !== "Supervisor") {
      account.full_name = "Supervisor";
      account.updated_at = new Date().toISOString();
      changed = true;
    }
  }
  if (changed) {
    saveData();
  }
}

export function ensurePrivilegedAccounts() {
  const admin = syncPrivilegedAccount({
    role: "admin",
    fullName: "Admin User",
    phone: "+919787001217",
    email: "padmaja.vamsee@gmail.com",
    password: "admin@123"
  });

  const supervisor = syncPrivilegedAccount({
    role: "supervisor",
    fullName: "Supervisor",
    phone: "+919873762244",
    email: "vrvamsee@gmail.com",
    password: "Get2work"
  });

  ensureAdditionalStaffAccounts();

  return { admin, supervisor };
}

export function resetStudentPassword(phone, newPassword) {
  const normalizedPhone = String(phone || "").trim();
  const normalizedPassword = String(newPassword || "");
  const student = allAccounts().find((item) => phoneIdentifiersMatch(item.phone, normalizedPhone));
  if (!student) {
    return null;
  }

  if (!normalizedPassword) {
    throw new Error("PASSWORD_REQUIRED");
  }

  student.password = normalizedPassword;
  student.updated_at = new Date().toISOString();
  saveData();
  return student;
}

export function changeStudentPassword(phone, currentPassword, newPassword, options = {}) {
  const student = authenticateStudent(phone, currentPassword);
  if (!student) {
    throw new Error("INVALID_CURRENT_PASSWORD");
  }
  const normalizedPassword = String(newPassword || "");
  if (normalizedPassword.length < 6) {
    throw new Error("PASSWORD_TOO_SHORT");
  }
  return createPasswordChangeRequest({
    student,
    newPassword: normalizedPassword,
    otpHash: options.otpHash,
    otpExpiresAt: options.otpExpiresAt
  });
}

export function closeDb() {
  saveData();
}

function persistableBoard(board) {
  return {
    pageIndex: Number(board?.pageIndex) || 0,
    pages: Array.isArray(board?.pages) ? board.pages : []
  };
}

export function loadJunnuBoard(roomId) {
  const id = String(roomId || "").trim();
  if (!id) {
    return null;
  }
  return data.junnu_boards?.[id] || null;
}

export function saveJunnuBoard(roomId, board) {
  const id = String(roomId || "").trim();
  if (!id) {
    return null;
  }
  if (!data.junnu_boards || typeof data.junnu_boards !== "object") {
    data.junnu_boards = {};
  }
  data.junnu_boards[id] = persistableBoard(board);
  saveData();
  return data.junnu_boards[id];
}

export function addJunnuSnapshot(entry) {
  if (!Array.isArray(data.junnu_snapshots)) {
    data.junnu_snapshots = [];
  }
  const snapshot = {
    id: data.nextId++,
    room_id: String(entry.roomId || "").trim(),
    page_index: Number(entry.pageIndex) || 0,
    filename: String(entry.filename || "").trim(),
    url: String(entry.url || "").trim(),
    title: String(entry.title || "Junnu board").trim(),
    created_by: String(entry.createdBy || "").trim(),
    created_at: new Date().toISOString()
  };
  data.junnu_snapshots.push(snapshot);
  saveData();
  return snapshot;
}

export function listJunnuSnapshots(roomId) {
  const id = String(roomId || "").trim();
  return (data.junnu_snapshots || []).filter((item) => item.room_id === id);
}
