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
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (role, identifier)
      )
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
      "SELECT role, identifier, phone, email, qualification, specialization, updated_at FROM roster_profiles"
    );
    return new Map(result.rows.map((row) => [`${row.role}:${row.identifier}`, row]));
  } catch (error) {
    console.error("Roster profile lookup failed:", error.message);
    return new Map();
  }
}

export async function upsertRosterProfile({ role, identifier, phone = "", email = "", qualification = "", specialization = "" }) {
  await ensureRosterProfileSchema();
  const result = await queryAuthDatabase(
    `INSERT INTO roster_profiles (role, identifier, phone, email, qualification, specialization, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, NOW())
     ON CONFLICT (role, identifier)
     DO UPDATE SET phone = EXCLUDED.phone,
                   email = EXCLUDED.email,
                   qualification = EXCLUDED.qualification,
                   specialization = EXCLUDED.specialization,
                   updated_at = NOW()
     RETURNING role, identifier, phone, email, qualification, specialization, updated_at`,
    [role, String(identifier), phone || null, email || null, qualification || null, specialization || null]
  );
  return result.rows[0] || null;
}
