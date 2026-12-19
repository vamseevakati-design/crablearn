import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export function configurePushTestEnvironment() {
  process.env.VERCEL = "1";
  process.env.PUSH_SESSION_SECRET = "push-test-session-secret-do-not-use-in-production";
  process.env.PUSH_TOKEN_ENCRYPTION_KEY = "push-test-token-encryption-secret-do-not-use-in-production";
  process.env.PUSH_SESSION_TTL_SECONDS = "3600";
  process.env.PUSH_AI_DRAFT_PROVIDER = "template";
  process.env.NOVU_API_KEY = "";
  process.env.NOVU_SECRET_KEY = "";
  process.env.DEEPSEEK_API_KEY = "";
  process.env.FIREBASE_SERVICE_ACCOUNT_JSON = "";
  process.env.FIREBASE_SERVICE_ACCOUNT_JSON_BASE64 = "";
  process.env.FIREBASE_SERVICE_ACCOUNT_PATH = "";
  process.env.GOOGLE_APPLICATION_CREDENTIALS = "";
  process.env.FIREBASE_USE_APPLICATION_DEFAULT = "";
  process.env.CRON_SECRET = "push-test-cron-secret";
  process.env.FCM_MAX_ATTEMPTS = "3";
  process.env.FCM_RETRY_BASE_MS = "0";
  process.env.PUSH_RATE_DEVICE_WRITES_PER_MINUTE = "1000";
  process.env.PUSH_RATE_DEVICE_READS_PER_MINUTE = "1000";
  process.env.PUSH_RATE_ADMIN_ACTIONS_PER_MINUTE = "1000";
  process.env.PUSH_RATE_AI_DRAFTS_PER_MINUTE = "1000";
  process.env.PUSH_RATE_ANNOUNCEMENTS_PER_MINUTE = "1000";
  process.env.PUSH_RATE_PAYMENT_REMINDERS_PER_MINUTE = "1000";
  process.env.PUSH_MAX_DEVICES_PER_USER = "10";
}

export function prepareTestDataFile() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "crablearn-push-test-"));
  const source = path.resolve(process.cwd(), "crablearn-data.json");
  const target = path.join(directory, "crablearn-data.json");
  fs.copyFileSync(source, target);
  process.env.CRABLEARN_DATA_PATH = target;
  return () => {
    try {
      fs.rmSync(directory, { recursive: true, force: true });
    } catch (_error) {
      // Temporary data cleanup is best effort.
    }
  };
}

export function setupPushTestEnvironment() {
  configurePushTestEnvironment();
  const cleanupDataFile = prepareTestDataFile();
  const runId = crypto.randomUUID().slice(0, 8);
  return {
    runId,
    prefix: `push-test-${runId}`,
    cleanupDataFile
  };
}

export function assertLocalDatabase() {
  if (String(process.env.PUSH_TEST_ALLOW_REMOTE_DB || "") === "1") {
    return;
  }
  const url = String(process.env.DATABASE_URL || process.env.POSTGRES_URL || "");
  let host = String(process.env.PGHOST || process.env.POSTGRES_HOST || "").trim();
  if (url) {
    try {
      host = new URL(url).hostname;
    } catch (_error) {
      // Keep the explicit host value.
    }
  }
  if (!["127.0.0.1", "localhost", "::1"].includes(host)) {
    throw new Error(
      `Refusing to run push integration tests against PostgreSQL host "${host || "(unknown)"}". ` +
      "Run against a local test database or deliberately set PUSH_TEST_ALLOW_REMOTE_DB=1."
    );
  }
}

export async function mintPushToken(actor) {
  const { issuePushSessionToken } = await import("../../server/pushSession.js");
  return issuePushSessionToken(actor);
}

export async function snapshotPushPolicies() {
  const { queryAuthDatabase } = await import("../../server/authDb.js");
  const result = await queryAuthDatabase("SELECT * FROM communication.push_policies");
  return result.rows;
}

export async function restorePushPolicies(snapshot = []) {
  const { queryAuthDatabase } = await import("../../server/authDb.js");
  await queryAuthDatabase("DELETE FROM communication.push_policies WHERE updated_by_name = $1", ["Push Test Admin"]);
  for (const row of snapshot) {
    await queryAuthDatabase(
      `INSERT INTO communication.push_policies
         (event_type, enabled, auto_approve, updated_by_user_id, updated_by_role, updated_by_name, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, COALESCE($7, NOW()), COALESCE($8, NOW()))
       ON CONFLICT (event_type) DO UPDATE
       SET enabled = EXCLUDED.enabled,
           auto_approve = EXCLUDED.auto_approve,
           updated_by_user_id = EXCLUDED.updated_by_user_id,
           updated_by_role = EXCLUDED.updated_by_role,
           updated_by_name = EXCLUDED.updated_by_name,
           updated_at = EXCLUDED.updated_at`,
      [
        row.event_type,
        row.enabled,
        row.auto_approve,
        row.updated_by_user_id,
        row.updated_by_role,
        row.updated_by_name,
        row.created_at,
        row.updated_at
      ]
    );
  }
}

export async function cleanupPushTestData({
  runId,
  policySnapshot = null,
  installationPrefix = null,
  notificationPrefix = null
} = {}) {
  const { queryAuthDatabase } = await import("../../server/authDb.js");
  const prefix = `push-test-${runId}`;
  await queryAuthDatabase(
    "DELETE FROM communication.push_notifications WHERE dedupe_key LIKE $1",
    [`%${notificationPrefix || prefix}%`]
  );
  await queryAuthDatabase(
    "DELETE FROM communication.push_devices WHERE installation_id LIKE $1",
    [`${installationPrefix || prefix}%`]
  );
  if (policySnapshot) {
    await restorePushPolicies(policySnapshot);
  }
}

export function makeSilentLogger() {
  return {
    log() {},
    warn() {},
    error() {}
  };
}

export function makeMessaging(handler) {
  const messages = [];
  return {
    messages,
    async send(message) {
      messages.push(message);
      if (handler) {
        return handler(message, messages.length);
      }
      return `projects/push-test/messages/${messages.length}`;
    }
  };
}

export function testDeviceRegistration(prefix, suffix = "1") {
  const token = `fcm-${prefix}-${suffix}-${"x".repeat(90)}`;
  return {
    installationId: `${prefix}-install-${suffix}`,
    token
  };
}
