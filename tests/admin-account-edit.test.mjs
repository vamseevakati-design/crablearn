import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import test from "node:test";
import request from "supertest";
import { assertLocalDatabase, prepareTestDataFile } from "./support/pushTestUtils.mjs";

// Import the Express app without starting its local listener. Accounts roster
// read/write helpers need an explicit DATABASE_URL when VERCEL is set, so build
// one from the local PG* settings if the environment does not already have it.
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
const runId = crypto.randomUUID().slice(0, 8);
const cleanupDataFile = prepareTestDataFile();
const dataPath = process.env.CRABLEARN_DATA_PATH;
const data = JSON.parse(fs.readFileSync(dataPath, "utf8"));

const admin = [...(data.staff_accounts || []), ...(data.students || []), ...(data.educators || [])]
  .find((account) => String(account.role || "").toLowerCase() === "admin" && account.phone && account.password);
assert.ok(admin, "a local admin account is required for admin edit tests");
const adminIdentifier = admin.phone || admin.email || admin.full_name;
const adminPassword = admin.password;
const localStudent = (data.students || []).find((account) => String(account.role || "").toLowerCase() === "student" && account.password);
const legacyLocalEducator = (data.educators || []).find((account) => (
  String(account.full_name || "").trim().toLowerCase() === "padmaja vakati" && account.password
));

const digest = crypto.createHash("sha256").update(runId).digest("hex");
const phoneSuffix = String(BigInt(`0x${digest.slice(0, 12)}`) % 900000000n + 100000000n);
const uniquePhone = (suffix) => `9${String((Number(phoneSuffix) + suffix) % 1000000000).padStart(9, "0")}`;
const emailFor = (label) => `admin-edit-${runId}-${label}@example.test`;

let nextId = Math.max(
  ...([...(data.students || []), ...(data.educators || []), ...(data.staff_accounts || [])]
    .map((account) => Number(account.id))
    .filter(Number.isFinite)),
  Number(data.nextId) || 1,
  100
) + 1;

const localTeacher = {
  id: nextId++,
  full_name: `Local Educator ${runId}`,
  first_name: "Local",
  last_name: `Educator ${runId}`,
  phone: uniquePhone(1),
  email: emailFor("local-teacher"),
  password: "EditTestPassword!123",
  role: "teacher",
  status: "approved",
  qualification: "B.Ed",
  specialization: "Mathematics",
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString()
};
const localMirrorStudent = {
  id: nextId++,
  full_name: `Local Mirror Student ${runId}`,
  first_name: "Local",
  last_name: `Mirror Student ${runId}`,
  phone: uniquePhone(2),
  email: emailFor("db-student"),
  password: "EditTestPassword!123",
  role: "student",
  status: "approved",
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString()
};
data.students = [...(data.students || []), localMirrorStudent];
data.educators = [...(data.educators || []), localTeacher];
data.nextId = nextId;
fs.writeFileSync(dataPath, JSON.stringify(data, null, 2));

const { default: app } = await import("../server/index.js");
const { getDb, findLocalAccountById, closeDb } = await import("../server/db.js");
const { ensureAuthSchema, queryAuthDatabase, getRegisteredAccountById, closeAuthDb } = await import("../server/authDb.js");
const { ensureAccountsSchema, getRosterDirectory, closeAccountsDb } = await import("../server/accountsDb.js");

let dbStudentId = null;
let dbEducatorId = null;
const rosterMonthKey = `admin-edit-${runId}`;
const rosterStudentId = `CLS-EDIT-${runId}`;
const rosterTeacherId = `CLT-EDIT-${runId}`;
const rosterStudentName = `Roster Student ${runId}`;
const rosterTeacherName = `Roster Educator ${runId}`;

function adminPayload(extra = {}) {
  return {
    adminIdentifier,
    adminPassword,
    ...extra
  };
}

async function listUsers() {
  return request(app).post("/api/admin/users/list").send(adminPayload());
}

async function insertDbStudent() {
  const result = await queryAuthDatabase(
    `INSERT INTO students (full_name, first_name, last_name, phone, email, password, status)
     VALUES ($1, $2, $3, $4, $5, $6, 'approved')
     RETURNING *`,
    [`DB Student ${runId}`, "DB", `Student ${runId}`, uniquePhone(2), emailFor("db-student"), "EditTestPassword!123"]
  );
  return result.rows[0].student_id ?? result.rows[0].id;
}

async function insertDbEducator() {
  const result = await queryAuthDatabase(
    `INSERT INTO educators (full_name, first_name, last_name, phone, email, password, qualification, specialization, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'approved')
     RETURNING *`,
    [`DB Educator ${runId}`, "DB", `Educator ${runId}`, uniquePhone(3), emailFor("db-teacher"), "EditTestPassword!123", "M.Sc", "Physics"]
  );
  return result.rows[0].educator_id ?? result.rows[0].id;
}

test.before(async () => {
  await getDb();
  await ensureAuthSchema();
  await ensureAccountsSchema();
  dbStudentId = await insertDbStudent();
  dbEducatorId = await insertDbEducator();
  await queryAuthDatabase(
    `INSERT INTO account_entries
       (month_key, month_label, month_date, sheet_name, source_row_index, student_name, student_id)
     VALUES ($1, 'Test month', '2026-01-01', 'Admin edit test', 1, $2, $3)`,
    [rosterMonthKey, rosterStudentName, rosterStudentId]
  );
  await queryAuthDatabase(
    `INSERT INTO account_entries
       (month_key, month_label, month_date, sheet_name, source_row_index, teacher_name, clt_id)
     VALUES ($1, 'Test month', '2026-01-01', 'Admin edit test', 2, $2, $3)`,
    [rosterMonthKey, rosterTeacherName, rosterTeacherId]
  );
});

test.after(async () => {
  try {
    if (dbStudentId) {
      await queryAuthDatabase("DELETE FROM students WHERE id = $1", [dbStudentId]);
    }
    if (dbEducatorId) {
      await queryAuthDatabase("DELETE FROM educators WHERE educator_id = $1", [dbEducatorId]);
    }
    await queryAuthDatabase("DELETE FROM account_entries WHERE month_key = $1", [rosterMonthKey]);
  } finally {
    closeAuthDb();
    closeDb();
    await closeAccountsDb();
    cleanupDataFile();
  }
});

test("admin user list tags login sources, prefers PostgreSQL duplicates, and exposes educator fields", async () => {
  const response = await listUsers();
  assert.equal(response.status, 200);
  assert.equal(response.body.ok, true);
  const users = response.body.users;

  const dbStudent = users.find((user) => user.email === emailFor("db-student"));
  assert.ok(dbStudent, "database student should be listed");
  assert.equal(dbStudent.accountSource, "postgres");
  assert.equal(Number(dbStudent.id), Number(dbStudentId));
  assert.equal(users.filter((user) => user.email === emailFor("db-student")).length, 1, "linked local copy should be deduped");

  const dbTeacher = users.find((user) => user.email === emailFor("db-teacher"));
  assert.ok(dbTeacher, "database educator should be listed");
  assert.equal(dbTeacher.role, "teacher");
  assert.equal(dbTeacher.accountSource, "postgres");
  assert.equal(dbTeacher.qualification, "M.Sc");
  assert.equal(dbTeacher.specialization, "Physics");

  const localEducator = users.find((user) => user.email === emailFor("local-teacher"));
  assert.ok(localEducator, "local educator should be listed");
  assert.equal(localEducator.accountSource, "local");
  assert.equal(localEducator.qualification, "B.Ed");
  assert.equal(localEducator.specialization, "Mathematics");
  assert.equal(localEducator.password, undefined, "admin list must never return passwords");
});

test("editing a PostgreSQL student updates the login account and its linked local copy", async () => {
  const newName = `Updated DB Student ${runId}`;
  const newPhone = uniquePhone(4);
  const newEmail = emailFor("db-student-updated");
  const response = await request(app).post("/api/admin/users/update").send(adminPayload({
    targetRole: "student",
    targetId: dbStudentId,
    targetSource: "postgres",
    fullName: newName,
    phone: newPhone,
    email: newEmail,
    qualification: "Should be ignored for a student"
  }));
  assert.equal(response.status, 200);
  assert.equal(response.body.ok, true);
  assert.equal(response.body.user.full_name, newName);
  assert.equal(response.body.user.phone, newPhone);
  assert.equal(response.body.user.email, newEmail);
  assert.equal(response.body.user.accountSource, "postgres");
  assert.equal(response.body.user.qualification, "");
  assert.equal(response.body.mirrored, true);

  const dbStudent = await getRegisteredAccountById("student", dbStudentId);
  assert.equal(dbStudent.full_name, newName);
  assert.equal(dbStudent.first_name, "Updated");
  assert.equal(dbStudent.phone, newPhone);
  assert.equal(dbStudent.email, newEmail);

  const mirror = findLocalAccountById("student", localMirrorStudent.id);
  assert.equal(mirror.full_name, newName);
  assert.equal(mirror.phone, newPhone);
  assert.equal(mirror.email, newEmail);

  const rawRow = await queryAuthDatabase("SELECT password FROM students WHERE id = $1", [dbStudentId]);
  assert.equal(rawRow.rows[0].password, "EditTestPassword!123", "editing a profile must not change the password");

  const list = await listUsers();
  const updatedRows = list.body.users.filter((user) => user.email === newEmail);
  assert.equal(updatedRows.length, 1);
  assert.equal(updatedRows[0].accountSource, "postgres");
  assert.equal(updatedRows[0].full_name, newName);
});

test("editing a local educator persists profile and qualification fields", async () => {
  const newName = `Updated Local Educator ${runId}`;
  const newPhone = uniquePhone(5);
  const newEmail = emailFor("local-teacher-updated");
  const response = await request(app).post("/api/admin/users/update").send(adminPayload({
    targetRole: "teacher",
    targetId: localTeacher.id,
    targetSource: "local",
    fullName: newName,
    phone: newPhone,
    email: newEmail,
    qualification: "M.A. Education",
    specialization: "English Literature"
  }));
  assert.equal(response.status, 200);
  assert.equal(response.body.ok, true);
  assert.equal(response.body.user.role, "teacher");
  assert.equal(response.body.user.accountSource, "local");
  assert.equal(response.body.user.qualification, "M.A. Education");
  assert.equal(response.body.user.specialization, "English Literature");
  assert.equal(response.body.mirrored, false);

  const local = findLocalAccountById("teacher", localTeacher.id);
  assert.equal(local.full_name, newName);
  assert.equal(local.phone, newPhone);
  assert.equal(local.email, newEmail);
  assert.equal(local.qualification, "M.A. Education");
  assert.equal(local.specialization, "English Literature");

  const list = await listUsers();
  const updated = list.body.users.find((user) => user.email === newEmail);
  assert.ok(updated);
  assert.equal(updated.accountSource, "local");
  assert.equal(updated.full_name, newName);
});

test("a legacy local educator whose phone duplicates another account can still be edited", async () => {
  assert.ok(legacyLocalEducator, "the local fixture educator with a legacy duplicate phone is required");
  assert.ok(
    String(admin.phone || "").replace(/\D/g, "").endsWith(String(legacyLocalEducator.phone || "").replace(/\D/g, "").slice(-10)),
    "fixture expectation: the local educator phone duplicates the local admin phone"
  );
  const response = await request(app).post("/api/admin/users/update").send(adminPayload({
    targetRole: "teacher",
    targetId: legacyLocalEducator.id,
    targetSource: "local",
    fullName: legacyLocalEducator.full_name,
    phone: legacyLocalEducator.phone,
    email: legacyLocalEducator.email,
    qualification: "M.Ed",
    specialization: "Inclusive Education"
  }));
  assert.equal(response.status, 200);
  assert.equal(response.body.ok, true);
  assert.equal(response.body.user.qualification, "M.Ed");
  assert.equal(response.body.user.specialization, "Inclusive Education");

  const local = findLocalAccountById("teacher", legacyLocalEducator.id);
  assert.equal(local.qualification, "M.Ed");
  assert.equal(local.specialization, "Inclusive Education");
  assert.equal(local.phone, legacyLocalEducator.phone, "the existing duplicated phone should be preserved");
});

test("roster-only student and educator display names can be updated from the People editor", async () => {
  const before = await getRosterDirectory();
  assert.ok(before.students.some((student) => student.student_id === rosterStudentId));
  assert.ok(before.teachers.some((teacher) => teacher.clt_id === rosterTeacherId));

  const updatedStudentName = `Roster Student Edited ${runId}`;
  const studentResponse = await request(app).post("/api/admin/users/update").send(adminPayload({
    targetRole: "student",
    targetSource: "roster",
    targetIdentifier: rosterStudentId,
    fullName: updatedStudentName
  }));
  assert.equal(studentResponse.status, 200);
  assert.equal(studentResponse.body.ok, true);
  assert.equal(studentResponse.body.mirrored, false);
  assert.equal(studentResponse.body.rows_updated, 1);
  assert.equal(studentResponse.body.roster.identifier, rosterStudentId);

  const updatedTeacherName = `Roster Educator Edited ${runId}`;
  const teacherResponse = await request(app).post("/api/admin/users/update").send(adminPayload({
    targetRole: "teacher",
    targetSource: "roster",
    targetIdentifier: rosterTeacherId,
    fullName: updatedTeacherName
  }));
  assert.equal(teacherResponse.status, 200);
  assert.equal(teacherResponse.body.ok, true);
  assert.equal(teacherResponse.body.rows_updated, 1);

  const after = await getRosterDirectory();
  assert.equal(after.students.find((student) => student.student_id === rosterStudentId)?.student_name, updatedStudentName);
  assert.equal(after.teachers.find((teacher) => teacher.clt_id === rosterTeacherId)?.teacher_name, updatedTeacherName);

  const missingIdentifier = await request(app).post("/api/admin/users/update").send(adminPayload({
    targetRole: "student",
    targetSource: "roster",
    fullName: "No Identifier"
  }));
  assert.equal(missingIdentifier.status, 400);

  const missingRoster = await request(app).post("/api/admin/users/update").send(adminPayload({
    targetRole: "student",
    targetSource: "roster",
    targetIdentifier: `CLS-MISSING-${runId}`,
    fullName: "Nobody"
  }));
  assert.equal(missingRoster.status, 404);
});

test("editing a PostgreSQL educator persists qualification and specialization", async () => {
  const newName = `Updated DB Educator ${runId}`;
  const response = await request(app).post("/api/admin/users/update").send(adminPayload({
    targetRole: "teacher",
    targetId: dbEducatorId,
    targetSource: "postgres",
    fullName: newName,
    phone: uniquePhone(6),
    email: emailFor("db-teacher-updated"),
    qualification: "Ph.D. Education",
    specialization: "Curriculum Design"
  }));
  assert.equal(response.status, 200);
  assert.equal(response.body.ok, true);
  assert.equal(response.body.user.role, "teacher");
  assert.equal(response.body.user.qualification, "Ph.D. Education");
  assert.equal(response.body.user.specialization, "Curriculum Design");

  const dbEducator = await getRegisteredAccountById("teacher", dbEducatorId);
  assert.equal(dbEducator.full_name, newName);
  assert.equal(dbEducator.first_name, "Updated");
  assert.equal(dbEducator.qualification, "Ph.D. Education");
  assert.equal(dbEducator.specialization, "Curriculum Design");
});

test("admin profile edits reject unauthorized requests, invalid input, and duplicate contacts", async () => {
  const validUpdate = {
    targetRole: "student",
    targetId: dbStudentId,
    targetSource: "postgres",
    fullName: "Another Name",
    phone: uniquePhone(7),
    email: emailFor("conflict")
  };

  const missingCredentials = await request(app).post("/api/admin/users/update").send(validUpdate);
  assert.equal(missingCredentials.status, 400);

  const wrongPassword = await request(app).post("/api/admin/users/update").send({
    ...validUpdate,
    adminIdentifier,
    adminPassword: "definitely-wrong-password"
  });
  assert.equal(wrongPassword.status, 401);

  assert.ok(localStudent, "a local student account is required for the role check");
  const nonAdmin = await request(app).post("/api/admin/users/update").send({
    ...validUpdate,
    adminIdentifier: localStudent.phone || localStudent.email || localStudent.full_name,
    adminPassword: localStudent.password
  });
  assert.equal(nonAdmin.status, 403);

  const invalidRole = await request(app).post("/api/admin/users/update").send(adminPayload({
    ...validUpdate,
    targetRole: "admin"
  }));
  assert.equal(invalidRole.status, 400);

  const missingSource = await request(app).post("/api/admin/users/update").send(adminPayload({
    ...validUpdate,
    targetSource: undefined
  }));
  assert.equal(missingSource.status, 400);

  const missingContact = await request(app).post("/api/admin/users/update").send(adminPayload({
    ...validUpdate,
    phone: "",
    email: ""
  }));
  assert.equal(missingContact.status, 400);

  const invalidEmail = await request(app).post("/api/admin/users/update").send(adminPayload({
    ...validUpdate,
    email: "not-an-email"
  }));
  assert.equal(invalidEmail.status, 400);

  const missingAccount = await request(app).post("/api/admin/users/update").send(adminPayload({
    ...validUpdate,
    targetId: 999999999
  }));
  assert.equal(missingAccount.status, 404);

  // Another database student (the local fixture id 1) already owns this phone.
  const duplicatePhone = await request(app).post("/api/admin/users/update").send(adminPayload({
    ...validUpdate,
    phone: "9871587344",
    email: emailFor("unused-conflict")
  }));
  assert.equal(duplicatePhone.status, 409);
  assert.match(duplicatePhone.body.message, /already belongs/i);

  // Local uniqueness spans students, educators, and staff accounts.
  const duplicateLocal = await request(app).post("/api/admin/users/update").send(adminPayload({
    targetRole: "teacher",
    targetId: localTeacher.id,
    targetSource: "local",
    fullName: localTeacher.full_name,
    phone: admin.phone,
    email: localTeacher.email,
    qualification: localTeacher.qualification,
    specialization: localTeacher.specialization
  }));
  assert.equal(duplicateLocal.status, 409);

  const dbStudent = await getRegisteredAccountById("student", dbStudentId);
  assert.equal(dbStudent.email, emailFor("db-student-updated"), "failed edits must not change the account");
  assert.equal(dbStudent.phone, uniquePhone(4));
});

test("admin can update a student or educator and reset the password with confirmation", async () => {
  const phone = uniquePhone(6);
  const email = emailFor("password-edit");
  const created = await request(app).post("/api/admin/users").send(adminPayload({
    fullName: "Password Edit Educator",
    phone,
    password: "InitialPass!123",
    role: "teacher",
    status: "approved"
  }));
  assert.equal(created.status, 201);
  const teacherId = created.body.student.id;

  const mismatch = await request(app).post("/api/admin/users/update").send(adminPayload({
    targetRole: "teacher",
    targetSource: "local",
    targetId: teacherId,
    fullName: "Password Edit Educator",
    phone,
    email,
    qualification: "B.Ed",
    specialization: "Mathematics",
    newPassword: "NewAdminPass!456",
    confirmPassword: "DifferentPass!789"
  }));
  assert.equal(mismatch.status, 400);
  assert.match(mismatch.body.message, /do not match/i);

  const oldStillWorks = await request(app).post("/api/auth/login").send({ phone, password: "InitialPass!123", role: "teacher" });
  assert.equal(oldStillWorks.status, 200, "a rejected password confirmation must leave the old password working");

  const updated = await request(app).post("/api/admin/users/update").send(adminPayload({
    targetRole: "teacher",
    targetSource: "local",
    targetId: teacherId,
    fullName: "Password Edit Educator",
    phone,
    email,
    qualification: "B.Ed",
    specialization: "Mathematics",
    newPassword: "NewAdminPass!456",
    confirmPassword: "NewAdminPass!456"
  }));
  assert.equal(updated.status, 200);
  assert.equal(updated.body.ok, true);
  assert.equal(updated.body.passwordUpdated, true);
  assert.match(updated.body.message, /new password is active/i);
  assert.equal(updated.body.user.email, email);
  assert.equal(updated.body.user.qualification, "B.Ed");

  const oldLogin = await request(app).post("/api/auth/login").send({ phone, password: "InitialPass!123", role: "teacher" });
  assert.equal(oldLogin.status, 401);
  const newLogin = await request(app).post("/api/auth/login").send({ phone, password: "NewAdminPass!456", role: "teacher" });
  assert.equal(newLogin.status, 200);
});

test("admin can update roster-only student and educator contact details and qualifications", async () => {
  const before = await listUsers();
  const teacher = (before.body.accountsRoster?.teachers || [])[0];
  const student = (before.body.accountsRoster?.students || [])[0];
  assert.ok(teacher?.clt_id, "a roster teacher is required");
  assert.ok(student?.student_id, "a roster student is required");
  const teacherPhone = uniquePhone(7);
  const teacherEmail = emailFor("roster-teacher");
  const studentEmail = emailFor("roster-student");

  try {
    const updatedTeacher = await request(app).post("/api/admin/users/update").send(adminPayload({
      targetRole: "teacher",
      targetSource: "roster",
      targetIdentifier: teacher.clt_id,
      fullName: teacher.teacher_name,
      phone: teacherPhone,
      email: teacherEmail,
      qualification: "M.Ed",
      specialization: "English"
    }));
    assert.equal(updatedTeacher.status, 200);
    assert.equal(updatedTeacher.body.ok, true);
    assert.match(updatedTeacher.body.message, /does not create a login account/i);

    const updatedStudent = await request(app).post("/api/admin/users/update").send(adminPayload({
      targetRole: "student",
      targetSource: "roster",
      targetIdentifier: student.student_id,
      fullName: student.student_name,
      phone: uniquePhone(8),
      email: studentEmail
    }));
    assert.equal(updatedStudent.status, 200);

    const after = await listUsers();
    const teacherRow = (after.body.accountsRoster.teachers || []).find((entry) => entry.clt_id === teacher.clt_id);
    assert.equal(teacherRow.phone, teacherPhone);
    assert.equal(teacherRow.email, teacherEmail);
    assert.equal(teacherRow.qualification, "M.Ed");
    assert.equal(teacherRow.specialization, "English");
    const studentRow = (after.body.accountsRoster.students || []).find((entry) => entry.student_id === student.student_id);
    assert.equal(studentRow.email, studentEmail);
    assert.equal(after.body.users.some((user) => user.email === teacherEmail), false, "roster editing must not create a login");
  } finally {
    await queryAuthDatabase("DELETE FROM roster_profiles WHERE role = 'teacher' AND identifier = $1", [teacher.clt_id]);
    await queryAuthDatabase("DELETE FROM roster_profiles WHERE role = 'student' AND identifier = $1", [student.student_id]);
  }
});

test("admin user list merges a local duplicate login when the PostgreSQL account shares its phone", async () => {
  const phone = uniquePhone(9);
  const localEmail = emailFor("duplicate-local");
  const dbEmail = emailFor("duplicate-postgres");
  const created = await request(app).post("/api/admin/users").send(adminPayload({
    fullName: "Duplicate Mirror Educator",
    phone,
    password: "DuplicatePass!123",
    role: "teacher",
    status: "approved"
  }));
  assert.equal(created.status, 201);

  const inserted = await queryAuthDatabase(
    `INSERT INTO educators (full_name, first_name, last_name, phone, email, password, qualification, specialization, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'approved')
     RETURNING *`,
    ["Duplicate Mirror Educator", "Duplicate", "Mirror", phone, dbEmail, "DuplicatePass!123", "B.Ed", "Science"]
  );
  const insertedId = inserted.rows[0].educator_id ?? inserted.rows[0].id;
  try {
    const list = await listUsers();
    const matches = (list.body.users || []).filter((user) => (
      user.role === "teacher" && String(user.phone || "").replace(/\D/g, "").endsWith(phone.slice(-10))
    ));
    assert.equal(matches.length, 1, "the local duplicate must be merged into the PostgreSQL login");
    assert.equal(matches[0].accountSource, "postgres");
    assert.equal(matches[0].email, dbEmail);
  } finally {
    await queryAuthDatabase("DELETE FROM educators WHERE educator_id = $1", [insertedId]);
  }
});
