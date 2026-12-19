import pg from "pg";
import bcrypt from "bcryptjs";

const { Pool } = pg;
let pool;

const poolOptions = {
  max: Number(process.env.PGPOOL_MAX || 1),
  idleTimeoutMillis: Number(process.env.PGPOOL_IDLE_TIMEOUT || 5000),
  connectionTimeoutMillis: Number(process.env.PGPOOL_CONNECTION_TIMEOUT || 10000)
};

function normalizeConnectionString(value) {
  const raw = String(value || "").trim();
  if (!raw || !/supabase\.co|supabase\.com/i.test(raw)) return raw;
  try {
    const url = new URL(raw);
    if (/pooler\.supabase\.com$/i.test(url.hostname) && url.port === "5432") {
      url.port = "6543";
    }
    url.searchParams.set("pgbouncer", "true");
    return url.toString();
  } catch (_error) {
    return raw;
  }
}

// Postgres is optional. When none of the standard connection variables are
// present (for example on Vercel without DATABASE_URL), callers fall back to
// the bundled JSON account store instead of failing every API request.
export function isAuthDbConfigured() {
  const env = process.env;
  return Boolean(
    String(env.DATABASE_URL || env.POSTGRES_URL || "").trim() ||
    String(env.PGHOST || env.POSTGRES_HOST || "").trim() ||
    String(env.PGUSER || env.POSTGRES_USER || "").trim() ||
    String(env.PGPASSWORD || env.POSTGRES_PASSWORD || "").trim() ||
    String(env.PGDATABASE || env.POSTGRES_DATABASE || "").trim()
  );
}

export async function queryAuthDatabase(sql, params = []) {
  if (!isAuthDbConfigured()) {
    const error = new Error("AUTH_DB_NOT_CONFIGURED");
    error.code = "AUTH_DB_NOT_CONFIGURED";
    throw error;
  }
  return getPool().query(sql, params);
}

// Push device/notification transactions share the existing auth database pool
// instead of opening a second pool (important on the Supabase pooler limit).
export async function withAuthDbClient(callback) {
  if (!isAuthDbConfigured()) {
    const error = new Error("AUTH_DB_NOT_CONFIGURED");
    error.code = "AUTH_DB_NOT_CONFIGURED";
    throw error;
  }
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const result = await callback(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch (_rollbackError) {
      // Keep the original error.
    }
    throw error;
  } finally {
    client.release();
  }
}

function getPool() {
  if (pool) return pool;
  const connectionString = normalizeConnectionString(process.env.DATABASE_URL || process.env.POSTGRES_URL);
  const ssl =
    process.env.PGSSLMODE === "require" ||
    /sslmode=require/i.test(connectionString || "") ||
    /\.supabase\.co|\.supabase\.com|\.neon\.tech|\.render\.com|\.vercel-storage\.com/i.test(connectionString || "")
      ? { rejectUnauthorized: false }
      : undefined;
  pool = connectionString
    ? new Pool({ connectionString, ...poolOptions, ssl })
    : new Pool({
      ...poolOptions,
        host: process.env.PGHOST || "127.0.0.1",
        port: Number(process.env.PGPORT || 5432),
        user: process.env.PGUSER || "crablearn",
        password: process.env.PGPASSWORD || "crablearn123",
        database: process.env.PGDATABASE || "crablearn",
        ssl
      });
  return pool;
}

function mapAccount(row, role) {
  return {
    id: role === "teacher" ? row.educator_id : (row.student_id || row.id),
    full_name: row.full_name,
    first_name: row.first_name,
    last_name: row.last_name,
    phone: row.phone,
    email: row.email,
    qualification: row.qualification || null,
    specialization: row.specialization || null,
    dob: row.dob || null,
    gender: row.gender || null,
    address_line1: row.address_line1 || null,
    address_line2: row.address_line2 || null,
    country_code: row.country_code || null,
    postal_code: row.postal_code || null,
    password: row.password,
    status: row.status,
    role,
    created_at: row.created_at,
    updated_at: row.updated_at
  };
}

export async function ensureAuthSchema() {
  if (!isAuthDbConfigured()) {
    return false;
  }
  const db = getPool();
  await db.query(`
    CREATE TABLE IF NOT EXISTS students (
      student_id SERIAL PRIMARY KEY,
      full_name TEXT NOT NULL,
      phone TEXT UNIQUE,
      password TEXT NOT NULL,
      email TEXT UNIQUE,
      country_code TEXT,
      status TEXT NOT NULL DEFAULT 'approved',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS educators (
      educator_id SERIAL PRIMARY KEY,
      full_name TEXT NOT NULL,
      phone TEXT UNIQUE,
      password TEXT NOT NULL,
      email TEXT UNIQUE,
      country_code TEXT,
      specialization TEXT,
      qualification TEXT,
      status TEXT NOT NULL DEFAULT 'approved',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    ALTER TABLE students
      ALTER COLUMN phone DROP NOT NULL;
    ALTER TABLE educators
      ALTER COLUMN phone DROP NOT NULL;
    ALTER TABLE students
      ADD COLUMN IF NOT EXISTS full_name TEXT,
      ADD COLUMN IF NOT EXISTS phone TEXT,
      ADD COLUMN IF NOT EXISTS password TEXT,
      ADD COLUMN IF NOT EXISTS email TEXT,
      ADD COLUMN IF NOT EXISTS country_code TEXT,
      ADD COLUMN IF NOT EXISTS first_name TEXT,
      ADD COLUMN IF NOT EXISTS last_name TEXT,
      ADD COLUMN IF NOT EXISTS dob DATE,
      ADD COLUMN IF NOT EXISTS gender TEXT,
      ADD COLUMN IF NOT EXISTS address_line1 TEXT,
      ADD COLUMN IF NOT EXISTS address_line2 TEXT,
      ADD COLUMN IF NOT EXISTS postal_code TEXT;
    ALTER TABLE educators
      ADD COLUMN IF NOT EXISTS full_name TEXT,
      ADD COLUMN IF NOT EXISTS phone TEXT,
      ADD COLUMN IF NOT EXISTS password TEXT,
      ADD COLUMN IF NOT EXISTS email TEXT,
      ADD COLUMN IF NOT EXISTS country_code TEXT,
      ADD COLUMN IF NOT EXISTS first_name TEXT,
      ADD COLUMN IF NOT EXISTS last_name TEXT,
      ADD COLUMN IF NOT EXISTS address_line1 TEXT,
      ADD COLUMN IF NOT EXISTS address_line2 TEXT,
      ADD COLUMN IF NOT EXISTS postal_code TEXT;
  `);
  return true;
}

export async function registerAccount({ role, firstName, lastName, fullName, email, phone, password, dateOfBirth, gender, addressLine1, addressLine2, country, postalCode, qualification, specialization }) {
  if (!isAuthDbConfigured()) {
    const error = new Error("AUTH_DB_NOT_CONFIGURED");
    error.code = "AUTH_DB_NOT_CONFIGURED";
    throw error;
  }
  const normalizedRole = role === "teacher" ? "teacher" : "student";
  const table = normalizedRole === "teacher" ? "educators" : "students";
  const passwordHash = await bcrypt.hash(String(password), 12);
  const columns = normalizedRole === "teacher"
    ? "full_name, first_name, last_name, email, phone, password, country_code, address_line1, address_line2, postal_code, qualification, specialization, status"
    : "full_name, first_name, last_name, email, phone, password, country_code, dob, gender, address_line1, address_line2, postal_code, status";
  const values = normalizedRole === "teacher"
    ? [fullName, firstName || null, lastName || null, email.toLowerCase(), phone || null, passwordHash, country || null, addressLine1 || null, addressLine2 || null, postalCode || null, qualification || null, specialization || null]
    : [fullName, firstName || null, lastName || null, email.toLowerCase(), phone || null, passwordHash, country || null, dateOfBirth || null, gender || null, addressLine1 || null, addressLine2 || null, postalCode || null];
  const placeholders = values.map((_, index) => `$${index + 1}`).join(",");
  const result = await getPool().query(`INSERT INTO ${table} (${columns}) VALUES (${placeholders}, 'pending') RETURNING *`, values);
  return mapAccount(result.rows[0], normalizedRole);
}

export async function authenticateAccount(identifier, password, role) {
  if (!isAuthDbConfigured()) {
    return null;
  }
  const normalizedRole = role === "teacher" ? "teacher" : "student";
  const table = normalizedRole === "teacher" ? "educators" : "students";
  const value = String(identifier || "").trim().toLowerCase();
  const digits = value.replace(/\D/g, "");
  const result = await getPool().query(
    `SELECT * FROM ${table}
     WHERE LOWER(COALESCE(email, '')) = $1
        OR LOWER(COALESCE(full_name, '')) = $1
        OR phone = $1
        OR ($2 <> '' AND regexp_replace(COALESCE(phone, ''), '\\D', '', 'g') LIKE '%' || RIGHT($2, 10))
     LIMIT 1`,
    [value, digits]
  );
  const row = result.rows[0];
  if (!row) return null;
  const valid = await bcrypt.compare(String(password), String(row.password));
  if (!valid && String(row.password) !== String(password)) return null;
  return mapAccount(row, normalizedRole);
}

export async function listRegisteredAccounts() {
  if (!isAuthDbConfigured()) {
    return [];
  }
  const result = await getPool().query(`
    SELECT student_id AS id, full_name, first_name, last_name, phone, email, status, created_at, updated_at, 'student' AS role
    FROM students
    UNION ALL
    SELECT educator_id AS id, full_name, first_name, last_name, phone, email, status, created_at, updated_at, 'teacher' AS role
    FROM educators
    ORDER BY created_at DESC
  `);
  return result.rows;
}

export async function pingAuthDatabase() {
  if (!isAuthDbConfigured()) {
    return { queried: false, durationMs: 0 };
  }
  const startedAt = Date.now();
  await getPool().query("SELECT 1");
  return { queried: true, durationMs: Date.now() - startedAt };
}

export async function updateRegisteredAccountStatus(identifier, status, reviewedBy) {
  if (!isAuthDbConfigured()) {
    return null;
  }
  const normalizedIdentifier = String(identifier || "").trim().toLowerCase();
  const normalizedStatus = String(status || "").trim().toLowerCase();
  if (!normalizedIdentifier || !["approved", "denied"].includes(normalizedStatus)) {
    return null;
  }

  const result = await getPool().query(`
    UPDATE students
    SET status = $1, updated_at = NOW()
    WHERE LOWER(COALESCE(phone, '')) = $2 OR LOWER(COALESCE(email, '')) = $2 OR LOWER(COALESCE(full_name, '')) = $2
    RETURNING *, 'student' AS role
  `, [normalizedStatus, normalizedIdentifier]);
  if (result.rows[0]) {
    return mapAccount(result.rows[0], "student");
  }

  const educatorResult = await getPool().query(`
    UPDATE educators
    SET status = $1, updated_at = NOW()
    WHERE LOWER(COALESCE(phone, '')) = $2 OR LOWER(COALESCE(email, '')) = $2 OR LOWER(COALESCE(full_name, '')) = $2
    RETURNING *, 'teacher' AS role
  `, [normalizedStatus, normalizedIdentifier]);
  return educatorResult.rows[0] ? mapAccount(educatorResult.rows[0], "teacher") : null;
}

export function closeAuthDb() {
  if (pool) {
    void pool.end();
    pool = null;
  }
}
