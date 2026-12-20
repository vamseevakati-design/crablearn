import { isAuthDbConfigured, queryAuthDatabase } from "./authDb.js";
import {
  decryptTotpSecret,
  encryptTotpSecret,
  generateTotpSecret,
  verifyTotpCode
} from "./totp.js";

let schemaPromise = null;

function totpError(code, message) {
  const error = new Error(message || code);
  error.code = code;
  return error;
}

function normalizeTarget(target = {}) {
  const source = String(target.source || "").trim().toLowerCase();
  const role = String(target.role || "").trim().toLowerCase();
  const numericId = Number(target.id);
  if (!["postgres", "local"].includes(source)) {
    throw totpError("TOTP_TARGET_INVALID", "A valid account source is required.");
  }
  if (!["student", "teacher"].includes(role)) {
    throw totpError("TOTP_TARGET_INVALID", "Authenticator verification is available for student and educator accounts.");
  }
  if (!Number.isFinite(numericId) || numericId <= 0) {
    throw totpError("TOTP_TARGET_INVALID", "A valid account id is required.");
  }
  return { source, role, id: numericId };
}

export async function ensureTotpSchema() {
  if (!isAuthDbConfigured()) {
    throw totpError("TOTP_DB_NOT_CONFIGURED", "Authenticator storage needs the PostgreSQL database.");
  }
  if (!schemaPromise) {
    schemaPromise = (async () => {
      await queryAuthDatabase(`
        CREATE TABLE IF NOT EXISTS account_totp (
          account_source TEXT NOT NULL,
          role TEXT NOT NULL,
          account_id BIGINT NOT NULL,
          email TEXT,
          secret_encrypted TEXT NOT NULL,
          enabled BOOLEAN NOT NULL DEFAULT FALSE,
          confirmed_at TIMESTAMPTZ,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (account_source, role, account_id)
        )
      `);
    })().catch((error) => {
      schemaPromise = null;
      throw error;
    });
  }
  await schemaPromise;
}

async function selectRecord(target) {
  const result = await queryAuthDatabase(
    `SELECT account_source, role, account_id, email, secret_encrypted, enabled, confirmed_at, created_at, updated_at
       FROM account_totp
      WHERE account_source = $1 AND role = $2 AND account_id = $3`,
    [target.source, target.role, target.id]
  );
  return result.rows[0] || null;
}

export async function getTotpStatus({ source, role, id } = {}) {
  try {
    const target = normalizeTarget({ source, role, id });
    await ensureTotpSchema();
    const record = await selectRecord(target);
    return {
      enabled: Boolean(record?.enabled),
      confirmedAt: record?.confirmed_at || null,
      email: record?.email || null,
      available: true
    };
  } catch (error) {
    if (error?.code === "TOTP_TARGET_INVALID") {
      return { enabled: false, confirmedAt: null, email: null, available: false };
    }
    if (error?.code !== "TOTP_DB_NOT_CONFIGURED") {
      console.error("Authenticator status lookup failed:", error.message);
    }
    return { enabled: false, confirmedAt: null, email: null, available: false };
  }
}

export async function startTotpSetup({ source, role, id, email = null, accountName = "" } = {}) {
  const target = normalizeTarget({ source, role, id });
  await ensureTotpSchema();
  const existing = await selectRecord(target);
  if (existing?.enabled) {
    return { error: "TOTP_ALREADY_ENABLED" };
  }
  const secret = generateTotpSecret();
  const encrypted = encryptTotpSecret(secret);
  await queryAuthDatabase(
    `INSERT INTO account_totp (account_source, role, account_id, email, secret_encrypted, enabled, confirmed_at, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, FALSE, NULL, NOW(), NOW())
     ON CONFLICT (account_source, role, account_id)
     DO UPDATE SET email = EXCLUDED.email,
                   secret_encrypted = EXCLUDED.secret_encrypted,
                   enabled = FALSE,
                   confirmed_at = NULL,
                   updated_at = NOW()`,
    [target.source, target.role, target.id, email, encrypted]
  );
  return { secret, accountName: String(accountName || email || "account").trim() };
}

export async function confirmTotpSetup({ source, role, id } = {}, code) {
  const target = normalizeTarget({ source, role, id });
  await ensureTotpSchema();
  const record = await selectRecord(target);
  if (!record) {
    return { error: "TOTP_SETUP_NOT_STARTED" };
  }
  if (record.enabled) {
    return { error: "TOTP_ALREADY_ENABLED" };
  }
  const secret = decryptTotpSecret(record.secret_encrypted);
  const verification = verifyTotpCode(secret, code);
  if (!verification.valid) {
    return { error: "TOTP_INVALID" };
  }
  await queryAuthDatabase(
    `UPDATE account_totp
        SET enabled = TRUE, confirmed_at = NOW(), updated_at = NOW()
      WHERE account_source = $1 AND role = $2 AND account_id = $3`,
    [target.source, target.role, target.id]
  );
  return { ok: true };
}

export async function disableTotp({ source, role, id } = {}, code) {
  const target = normalizeTarget({ source, role, id });
  await ensureTotpSchema();
  const record = await selectRecord(target);
  if (!record || !record.enabled) {
    return { error: "TOTP_NOT_ENABLED" };
  }
  const secret = decryptTotpSecret(record.secret_encrypted);
  const verification = verifyTotpCode(secret, code);
  if (!verification.valid) {
    return { error: "TOTP_INVALID" };
  }
  await queryAuthDatabase(
    "DELETE FROM account_totp WHERE account_source = $1 AND role = $2 AND account_id = $3",
    [target.source, target.role, target.id]
  );
  return { ok: true };
}

export async function verifyAccountTotp(target, code) {
  try {
    const normalizedTarget = normalizeTarget(target);
    await ensureTotpSchema();
    const record = await selectRecord(normalizedTarget);
    if (!record || !record.enabled) {
      return { enabled: false, valid: false };
    }
    const secret = decryptTotpSecret(record.secret_encrypted);
    const verification = verifyTotpCode(secret, code);
    return { enabled: true, valid: verification.valid, step: verification.step };
  } catch (error) {
    console.error("Authenticator verification failed:", error.message);
    return { enabled: true, valid: false, error: "TOTP_VERIFICATION_FAILED" };
  }
}

export async function clearTotpForAccount(target = {}) {
  try {
    const normalizedTarget = normalizeTarget(target);
    await ensureTotpSchema();
    await queryAuthDatabase(
      "DELETE FROM account_totp WHERE account_source = $1 AND role = $2 AND account_id = $3",
      [normalizedTarget.source, normalizedTarget.role, normalizedTarget.id]
    );
    return true;
  } catch (error) {
    console.error("Could not clear authenticator after password reset:", error.message);
    return false;
  }
}
