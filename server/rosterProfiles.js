import { isAuthDbConfigured, queryAuthDatabase } from "./authDb.js";

let schemaPromise = null;

async function ensureRosterProfileSchema() {
  if (!isAuthDbConfigured()) {
    const error = new Error("Directory profile storage requires PostgreSQL.");
    error.code = "ROSTER_PROFILE_DB_REQUIRED";
    throw error;
  }
  if (!schemaPromise) {
    schemaPromise = queryAuthDatabase(`
      CREATE TABLE IF NOT EXISTS roster_profiles (
        role TEXT NOT NULL,
        identifier TEXT NOT NULL,
        phone TEXT,
        email TEXT,
        qualification TEXT,
        specialization TEXT,
        grade TEXT,
        subjects TEXT,
        dob TEXT,
        gender TEXT,
        address_line1 TEXT,
        address_line2 TEXT,
        city TEXT,
        state TEXT,
        country_code TEXT,
        postal_code TEXT,
        status TEXT NOT NULL DEFAULT 'active',
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (role, identifier)
      );
      ALTER TABLE roster_profiles
        ADD COLUMN IF NOT EXISTS grade TEXT,
        ADD COLUMN IF NOT EXISTS subjects TEXT,
        ADD COLUMN IF NOT EXISTS dob TEXT,
        ADD COLUMN IF NOT EXISTS gender TEXT,
        ADD COLUMN IF NOT EXISTS address_line1 TEXT,
        ADD COLUMN IF NOT EXISTS address_line2 TEXT,
        ADD COLUMN IF NOT EXISTS city TEXT,
        ADD COLUMN IF NOT EXISTS state TEXT,
        ADD COLUMN IF NOT EXISTS country_code TEXT,
        ADD COLUMN IF NOT EXISTS postal_code TEXT,
        ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active';
    `).catch((error) => {
      schemaPromise = null;
      throw error;
    });
  }
  await schemaPromise;
}

export async function listRosterProfiles() {
  if (!isAuthDbConfigured()) {
    return new Map();
  }
  try {
    await ensureRosterProfileSchema();
    const result = await queryAuthDatabase(
      "SELECT * FROM roster_profiles"
    );
    return new Map(result.rows.map((row) => [`${row.role}:${row.identifier}`, row]));
  } catch (error) {
    console.error("Roster profile lookup failed:", error.message);
    return new Map();
  }
}

export async function upsertRosterProfile({
  role,
  identifier,
  phone = "",
  email = "",
  qualification = "",
  specialization = "",
  grade = "",
  subjects = "",
  dateOfBirth = "",
  gender = "",
  addressLine1 = "",
  addressLine2 = "",
  city = "",
  state = "",
  country = "",
  postalCode = ""
}) {
  await ensureRosterProfileSchema();
  const result = await queryAuthDatabase(
    `INSERT INTO roster_profiles (role, identifier, phone, email, qualification, specialization, grade, subjects, dob, gender, address_line1, address_line2, city, state, country_code, postal_code, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, NOW())
     ON CONFLICT (role, identifier)
     DO UPDATE SET phone = EXCLUDED.phone,
                   email = EXCLUDED.email,
                   qualification = EXCLUDED.qualification,
                   specialization = EXCLUDED.specialization,
                   grade = EXCLUDED.grade,
                   subjects = EXCLUDED.subjects,
                   dob = EXCLUDED.dob,
                   gender = EXCLUDED.gender,
                   address_line1 = EXCLUDED.address_line1,
                   address_line2 = EXCLUDED.address_line2,
                   city = EXCLUDED.city,
                   state = EXCLUDED.state,
                   country_code = EXCLUDED.country_code,
                   postal_code = EXCLUDED.postal_code,
                   updated_at = NOW()
     RETURNING *`,
    [
      role,
      String(identifier),
      phone || null,
      email || null,
      qualification || null,
      specialization || null,
      grade || null,
      subjects || null,
      dateOfBirth || null,
      gender || null,
      addressLine1 || null,
      addressLine2 || null,
      city || null,
      state || null,
      country || null,
      postalCode || null
    ]
  );
  return result.rows[0] || null;
}

export async function setRosterProfileStatus({ role, identifier, status = "active" }) {
  await ensureRosterProfileSchema();
  const normalizedStatus = String(status || "").trim().toLowerCase() === "exited" ? "exited" : "active";
  const result = await queryAuthDatabase(
    `INSERT INTO roster_profiles (role, identifier, status, updated_at)
     VALUES ($1, $2, $3, NOW())
     ON CONFLICT (role, identifier)
     DO UPDATE SET status = EXCLUDED.status, updated_at = NOW()
     RETURNING *`,
    [role, String(identifier), normalizedStatus]
  );
  return result.rows[0] || null;
}
