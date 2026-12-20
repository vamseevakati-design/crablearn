import { isAuthDbConfigured, queryAuthDatabase } from "./authDb.js";

let schemaPromise = null;

async function ensureSchema() {
  if (!isAuthDbConfigured()) {
    return false;
  }
  if (!schemaPromise) {
    schemaPromise = queryAuthDatabase(`
      CREATE TABLE IF NOT EXISTS roster_login_accounts (
        role TEXT NOT NULL,
        identifier TEXT NOT NULL,
        local_id INTEGER NOT NULL,
        full_name TEXT NOT NULL,
        phone TEXT,
        email TEXT,
        qualification TEXT,
        specialization TEXT,
        password TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (role, identifier),
        UNIQUE (role, local_id)
      )
    `).catch((error) => {
      schemaPromise = null;
      throw error;
    });
  }
  await schemaPromise;
  return true;
}

export async function listRosterLoginAccounts() {
  if (!isAuthDbConfigured()) {
    return [];
  }
  try {
    await ensureSchema();
    const result = await queryAuthDatabase(
      "SELECT role, identifier, local_id, full_name, phone, email, qualification, specialization, password FROM roster_login_accounts ORDER BY local_id"
    );
    return result.rows;
  } catch (error) {
    console.error("Roster login lookup failed:", error.message);
    return [];
  }
}

export async function saveRosterLoginAccount(account) {
  if (!isAuthDbConfigured()) {
    return false;
  }
  try {
    await ensureSchema();
    await queryAuthDatabase(
      `INSERT INTO roster_login_accounts (role, identifier, local_id, full_name, phone, email, qualification, specialization, password)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       ON CONFLICT (role, identifier)
       DO UPDATE SET local_id = EXCLUDED.local_id, full_name = EXCLUDED.full_name, phone = EXCLUDED.phone,
                     email = EXCLUDED.email, qualification = EXCLUDED.qualification,
                     specialization = EXCLUDED.specialization, password = EXCLUDED.password`,
      [
        String(account.role || "").toLowerCase(),
        String(account.identifier || "").trim(),
        Number(account.local_id),
        String(account.full_name || "").trim(),
        account.phone || null,
        account.email || null,
        account.qualification || null,
        account.specialization || null,
        String(account.password || "")
      ]
    );
    return true;
  } catch (error) {
    console.error("Roster login persistence failed:", error.message);
    return false;
  }
}
