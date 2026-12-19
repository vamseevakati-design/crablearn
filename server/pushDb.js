import { isAuthDbConfigured, queryAuthDatabase, withAuthDbClient } from "./authDb.js";
import { PUSH_SCHEMA_SQL } from "./pushSchema.js";
import { decryptPushToken, encryptPushToken, hashPushToken } from "./pushCrypto.js";
import { PUSH_DEFAULT_PREFERENCES } from "../shared/pushCatalog.js";
import { normalizePushPreferences, normalizePushRole, requirePushRole } from "./pushValidation.js";

let schemaReady = null;

function pushDbError(code, message, status = 503) {
  const error = new Error(message || code);
  error.code = code;
  error.status = status;
  return error;
}

export function isPushDbConfigured() {
  return isAuthDbConfigured();
}

export async function ensurePushSchema() {
  if (!isAuthDbConfigured()) {
    throw pushDbError("PUSH_DB_NOT_CONFIGURED", "Push notifications require the PostgreSQL database.");
  }
  if (!schemaReady) {
    schemaReady = queryAuthDatabase(PUSH_SCHEMA_SQL).catch((error) => {
      schemaReady = null;
      throw error;
    });
  }
  return schemaReady;
}

function isUuid(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(value || ""));
}

function positiveInteger(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Math.floor(number) : fallback;
}

function storedPreferences(value, fallback = {}) {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return { ...fallback, ...value };
  }
  return { ...fallback };
}

export function toPublicPushDevice(row) {
  if (!row) {
    return null;
  }
  return {
    id: row.id,
    platform: row.platform,
    notification_permission: row.notification_permission,
    is_active: Boolean(row.is_active),
    preferences: storedPreferences(row.preferences, PUSH_DEFAULT_PREFERENCES),
    last_seen_at: row.last_seen_at,
    token_updated_at: row.token_updated_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
    revoked_at: row.revoked_at
  };
}

export function toAdminPushNotification(row) {
  if (!row) {
    return null;
  }
  return {
    id: row.id,
    event_type: row.event_type,
    source: row.source,
    is_ai_generated: Boolean(row.is_ai_generated),
    title: row.title,
    body: row.body,
    data: storedPreferences(row.data),
    target_user_id: row.target_user_id,
    target_user_role: row.target_user_role,
    target_entity_type: row.target_entity_type,
    target_entity_id: row.target_entity_id,
    dedupe_key: row.dedupe_key,
    requires_approval: Boolean(row.requires_approval),
    policy_auto_approved: Boolean(row.policy_auto_approved),
    status: row.status,
    requested_by_user_id: row.requested_by_user_id,
    requested_by_role: row.requested_by_role,
    requested_by_name: row.requested_by_name,
    approved_by_user_id: row.approved_by_user_id,
    approved_by_role: row.approved_by_role,
    approved_by_name: row.approved_by_name,
    approved_at: row.approved_at,
    rejected_by_user_id: row.rejected_by_user_id,
    rejected_by_role: row.rejected_by_role,
    rejected_by_name: row.rejected_by_name,
    rejected_at: row.rejected_at,
    rejection_reason: row.rejection_reason,
    scheduled_for: row.scheduled_for,
    queued_at: row.queued_at,
    sent_at: row.sent_at,
    attempt_count: row.attempt_count,
    last_error: row.last_error,
    novu_status: row.novu_status,
    novu_triggered_at: row.novu_triggered_at,
    novu_error: row.novu_error,
    created_at: row.created_at,
    updated_at: row.updated_at,
    delivery_counts: row.delivery_counts || undefined
  };
}

async function revokeActiveDevices(client, whereClause, params) {
  const result = await client.query(
    `UPDATE communication.push_devices
     SET is_active = FALSE, revoked_at = COALESCE(revoked_at, NOW()), updated_at = NOW()
     WHERE is_active AND revoked_at IS NULL AND ${whereClause}
     RETURNING id`,
    params
  );
  const ids = result.rows.map((row) => row.id);
  if (ids.length) {
    await client.query(
      `UPDATE communication.push_deliveries
       SET status = 'skipped', error_code = 'DEVICE_REVOKED',
           error_message = 'Device registration was revoked before delivery.', updated_at = NOW()
       WHERE device_id = ANY($1::uuid[]) AND status IN ('queued', 'sending')`,
      [ids]
    );
  }
  return ids;
}

export async function registerPushDevice({
  userId,
  userRole,
  installationId,
  token,
  platform = "web",
  notificationPermission = "granted",
  preferences = {},
  maxDevices = positiveInteger(process.env.PUSH_MAX_DEVICES_PER_USER, 10),
  staleDays = positiveInteger(process.env.PUSH_DEVICE_STALE_DAYS, 60)
}) {
  await ensurePushSchema();
  const normalizedUserId = positiveInteger(userId, 0);
  const normalizedRole = requirePushRole(userRole);
  if (!normalizedUserId) {
    throw pushDbError("INVALID_PUSH_USER", "A valid user is required.", 400);
  }
  const normalizedPreferences = normalizePushPreferences(preferences);
  const tokenHash = hashPushToken(token);
  const encryptedToken = encryptPushToken(token);

  return withAuthDbClient(async (client) => {
    const lockKeys = [
      `push-device-installation:${installationId}`,
      `push-device-token:${tokenHash}`
    ].sort();
    for (const key of lockKeys) {
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [key]);
    }

    const installationResult = await client.query(
      `SELECT * FROM communication.push_devices
       WHERE is_active AND revoked_at IS NULL AND installation_id = $1
       FOR UPDATE`,
      [installationId]
    );
    let existing = installationResult.rows[0] || null;
    const revokedIds = [];
    if (existing && (Number(existing.user_id) !== normalizedUserId || existing.user_role !== normalizedRole)) {
      revokedIds.push(...await revokeActiveDevices(client, "id = $1", [existing.id]));
      existing = null;
    }

    // A token can only point at one active registration. Revoke any prior
    // owner (or prior installation for the same owner) before writing.
    if (existing) {
      revokedIds.push(...await revokeActiveDevices(client, "token_hash = $1 AND id <> $2", [tokenHash, existing.id]));
    } else {
      revokedIds.push(...await revokeActiveDevices(client, "token_hash = $1", [tokenHash]));
    }

    // Stale registrations for this user are removed on every registration.
    // The row for the current installation, if any, is refreshed below.
    if (staleDays > 0) {
      revokedIds.push(...await revokeActiveDevices(
        client,
        `user_id = $1 AND user_role = $2 AND installation_id <> $3
         AND last_seen_at < NOW() - ($4::int * INTERVAL '1 day')`,
        [normalizedUserId, normalizedRole, installationId, staleDays]
      ));
    }

    let device;
    let created = false;
    if (existing) {
      const updated = await client.query(
        `UPDATE communication.push_devices
         SET fcm_token = $1,
             token_hash = $2,
             platform = $3,
             notification_permission = $4,
             preferences = COALESCE(preferences, '{}'::jsonb) || $5::jsonb,
             is_active = TRUE,
             revoked_at = NULL,
             last_seen_at = NOW(),
             token_updated_at = CASE WHEN token_hash = $2 THEN token_updated_at ELSE NOW() END,
             updated_at = NOW()
         WHERE id = $6
         RETURNING *`,
        [encryptedToken, tokenHash, platform, notificationPermission, JSON.stringify(normalizedPreferences), existing.id]
      );
      device = updated.rows[0];
    } else {
      const inserted = await client.query(
        `INSERT INTO communication.push_devices
           (user_id, user_role, installation_id, fcm_token, token_hash, platform,
            notification_permission, is_active, preferences, last_seen_at, token_updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE, $8::jsonb, NOW(), NOW())
         RETURNING *`,
        [
          normalizedUserId,
          normalizedRole,
          installationId,
          encryptedToken,
          tokenHash,
          platform,
          notificationPermission,
          JSON.stringify(normalizedPreferences)
        ]
      );
      device = inserted.rows[0];
      created = true;
    }

    const evictedIds = [];
    if (maxDevices > 0) {
      const activeDevices = await client.query(
        `SELECT id, last_seen_at, created_at FROM communication.push_devices
         WHERE user_id = $1 AND user_role = $2 AND is_active AND revoked_at IS NULL
         ORDER BY last_seen_at DESC, created_at DESC`,
        [normalizedUserId, normalizedRole]
      );
      const overflow = activeDevices.rows.length - maxDevices;
      if (overflow > 0) {
        const toEvict = activeDevices.rows
          .filter((row) => row.id !== device.id)
          .slice(-overflow)
          .map((row) => row.id);
        if (toEvict.length) {
          evictedIds.push(...await revokeActiveDevices(client, "id = ANY($1::uuid[])", [toEvict]));
        }
      }
    }

    return {
      device: toPublicPushDevice(device),
      created,
      revokedDeviceCount: revokedIds.length + evictedIds.length
    };
  });
}

export async function listPushDevicesForUser({ userId, userRole, includeInactive = false }) {
  await ensurePushSchema();
  const normalizedUserId = positiveInteger(userId, 0);
  const normalizedRole = normalizePushRole(userRole);
  if (!normalizedUserId || !normalizedRole) {
    return [];
  }
  const result = await queryAuthDatabase(
    `SELECT * FROM communication.push_devices
     WHERE user_id = $1 AND user_role = $2
       ${includeInactive ? "" : "AND is_active AND revoked_at IS NULL"}
     ORDER BY last_seen_at DESC, created_at DESC`,
    [normalizedUserId, normalizedRole]
  );
  return result.rows.map(toPublicPushDevice);
}

export async function getPushDeviceForUser({ deviceId, userId, userRole, activeOnly = false }) {
  await ensurePushSchema();
  if (!isUuid(deviceId)) {
    return null;
  }
  const normalizedUserId = positiveInteger(userId, 0);
  const normalizedRole = normalizePushRole(userRole);
  const result = await queryAuthDatabase(
    `SELECT * FROM communication.push_devices
     WHERE id = $1 AND user_id = $2 AND user_role = $3
       ${activeOnly ? "AND is_active AND revoked_at IS NULL" : ""}
     LIMIT 1`,
    [deviceId, normalizedUserId, normalizedRole]
  );
  return result.rows[0] || null;
}

export async function revokePushDeviceForUser({ deviceId, userId, userRole }) {
  await ensurePushSchema();
  if (!isUuid(deviceId)) {
    return null;
  }
  const normalizedUserId = positiveInteger(userId, 0);
  const normalizedRole = normalizePushRole(userRole);
  return withAuthDbClient(async (client) => {
    const owned = await client.query(
      `SELECT * FROM communication.push_devices
       WHERE id = $1 AND user_id = $2 AND user_role = $3
       FOR UPDATE`,
      [deviceId, normalizedUserId, normalizedRole]
    );
    const row = owned.rows[0];
    if (!row) {
      return null;
    }
    if (!row.is_active) {
      return { device: toPublicPushDevice(row), alreadyRevoked: true };
    }
    await revokeActiveDevices(client, "id = $1", [row.id]);
    const refreshed = await client.query("SELECT * FROM communication.push_devices WHERE id = $1", [row.id]);
    return { device: toPublicPushDevice(refreshed.rows[0]), alreadyRevoked: false };
  });
}

export async function updatePushDevicePreferencesForUser({ deviceId, userId, userRole, preferences }) {
  await ensurePushSchema();
  if (!isUuid(deviceId)) {
    return null;
  }
  const normalizedUserId = positiveInteger(userId, 0);
  const normalizedRole = normalizePushRole(userRole);
  const normalizedPreferences = normalizePushPreferences(preferences);
  const result = await queryAuthDatabase(
    `UPDATE communication.push_devices
     SET preferences = COALESCE(preferences, '{}'::jsonb) || $1::jsonb, updated_at = NOW()
     WHERE id = $2 AND user_id = $3 AND user_role = $4 AND is_active AND revoked_at IS NULL
     RETURNING *`,
    [JSON.stringify(normalizedPreferences), deviceId, normalizedUserId, normalizedRole]
  );
  return result.rows[0] ? toPublicPushDevice(result.rows[0]) : null;
}

export async function revokePushDeviceById(deviceId) {
  await ensurePushSchema();
  if (!isUuid(deviceId)) {
    return null;
  }
  return withAuthDbClient(async (client) => {
    const existing = await client.query(
      "SELECT * FROM communication.push_devices WHERE id = $1 FOR UPDATE",
      [deviceId]
    );
    const row = existing.rows[0];
    if (!row) {
      return null;
    }
    if (row.is_active) {
      await revokeActiveDevices(client, "id = $1", [row.id]);
    }
    return toPublicPushDevice({ ...row, is_active: false, revoked_at: row.revoked_at || new Date() });
  });
}

export async function pruneStalePushDevices({ staleDays = positiveInteger(process.env.PUSH_DEVICE_STALE_DAYS, 60) } = {}) {
  await ensurePushSchema();
  if (!(staleDays > 0)) {
    return { revokedCount: 0 };
  }
  return withAuthDbClient(async (client) => {
    const ids = await revokeActiveDevices(
      client,
      "last_seen_at < NOW() - ($1::int * INTERVAL '1 day')",
      [staleDays]
    );
    return { revokedCount: ids.length };
  });
}

// Internal delivery lookup. Returns decrypted tokens only to server-side
// delivery code; never call this from a REST response.
export async function listDeliveryDevicesForUser({ userId, userRole, eventType }) {
  await ensurePushSchema();
  const normalizedUserId = positiveInteger(userId, 0);
  const normalizedRole = normalizePushRole(userRole);
  if (!normalizedUserId || !normalizedRole) {
    return [];
  }
  const params = [normalizedUserId, normalizedRole];
  let preferenceClause = "";
  if (eventType) {
    params.push(String(eventType));
    preferenceClause = `AND COALESCE((preferences ->> $3)::boolean, TRUE) = TRUE`;
  }
  const result = await queryAuthDatabase(
    `SELECT * FROM communication.push_devices
     WHERE user_id = $1 AND user_role = $2
       AND is_active AND revoked_at IS NULL
       AND notification_permission = 'granted'
       ${preferenceClause}
     ORDER BY last_seen_at DESC, created_at DESC`,
    params
  );
  return result.rows.map((row) => {
    try {
      return {
        id: row.id,
        platform: row.platform,
        token: decryptPushToken(row.fcm_token),
        tokenError: null
      };
    } catch (_error) {
      return {
        id: row.id,
        platform: row.platform,
        token: null,
        tokenError: "TOKEN_DECRYPT_FAILED"
      };
    }
  });
}

export async function createPushNotification(input) {
  await ensurePushSchema();
  const {
    eventType,
    source = "system",
    isAiGenerated = false,
    title,
    body,
    data = {},
    targetUserId,
    targetUserRole,
    targetEntityType = null,
    targetEntityId = null,
    dedupeKey,
    requiresApproval = true,
    policyAutoApproved = false,
    status = "pending_approval",
    scheduledFor = null,
    requestedBy = null
  } = input;
  const targetRole = requirePushRole(targetUserRole);
  const actor = requestedBy || {};
  const result = await queryAuthDatabase(
    `INSERT INTO communication.push_notifications
       (event_type, source, is_ai_generated, title, body, data,
        target_user_id, target_user_role, target_entity_type, target_entity_id,
        dedupe_key, requires_approval, policy_auto_approved, status, scheduled_for,
        requested_by_user_id, requested_by_role, requested_by_name)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)
     ON CONFLICT (dedupe_key) DO NOTHING
     RETURNING *`,
    [
      eventType,
      source,
      Boolean(isAiGenerated),
      title,
      body,
      JSON.stringify(data || {}),
      positiveInteger(targetUserId, 0),
      targetRole,
      targetEntityType,
      targetEntityId == null ? null : String(targetEntityId),
      String(dedupeKey),
      Boolean(requiresApproval),
      Boolean(policyAutoApproved),
      status,
      scheduledFor || null,
      actor.user_id ?? actor.id ?? null,
      actor.role || null,
      actor.name || actor.full_name || null
    ]
  );
  if (result.rows[0]) {
    return { notification: result.rows[0], created: true };
  }
  const existing = await queryAuthDatabase(
    "SELECT * FROM communication.push_notifications WHERE dedupe_key = $1 LIMIT 1",
    [String(dedupeKey)]
  );
  return { notification: existing.rows[0] || null, created: false };
}

export async function getPushNotificationById(id) {
  await ensurePushSchema();
  if (!isUuid(id)) {
    return null;
  }
  const result = await queryAuthDatabase(
    "SELECT * FROM communication.push_notifications WHERE id = $1 LIMIT 1",
    [id]
  );
  return result.rows[0] || null;
}

export async function listPendingPushNotifications({ limit = 50 } = {}) {
  await ensurePushSchema();
  const safeLimit = Math.min(200, Math.max(1, Number(limit) || 50));
  const result = await queryAuthDatabase(
    `SELECT * FROM communication.push_notifications
     WHERE status = 'pending_approval'
     ORDER BY created_at ASC
     LIMIT $1`,
    [safeLimit]
  );
  return result.rows;
}

export async function listPushNotificationsForAdmin({ status = "", limit = 100, eventType = "" } = {}) {
  await ensurePushSchema();
  const safeLimit = Math.min(200, Math.max(1, Number(limit) || 100));
  const where = [];
  const params = [];
  if (status) {
    params.push(String(status));
    where.push(`n.status = $${params.length}`);
  }
  if (eventType) {
    params.push(String(eventType));
    where.push(`n.event_type = $${params.length}`);
  }
  params.push(safeLimit);
  const result = await queryAuthDatabase(
    `SELECT n.*,
       (SELECT COUNT(*)::int FROM communication.push_deliveries d WHERE d.notification_id = n.id) AS delivery_count,
       (SELECT COUNT(*)::int FROM communication.push_deliveries d WHERE d.notification_id = n.id AND d.status = 'sent') AS sent_count,
       (SELECT COUNT(*)::int FROM communication.push_deliveries d WHERE d.notification_id = n.id AND d.status = 'failed') AS failed_count
     FROM communication.push_notifications n
     ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
     ORDER BY n.created_at DESC
     LIMIT $${params.length}`,
    params
  );
  return result.rows;
}

export async function approvePushNotification({ id, actor = {} }) {
  await ensurePushSchema();
  if (!isUuid(id)) {
    return { updated: false, notification: null };
  }
  const result = await queryAuthDatabase(
    `UPDATE communication.push_notifications
     SET approved_by_user_id = $2,
         approved_by_role = $3,
         approved_by_name = $4,
         approved_at = NOW(),
         status = CASE
           WHEN scheduled_for IS NOT NULL AND scheduled_for > NOW() THEN 'scheduled'
           ELSE 'queued'
         END,
         updated_at = NOW()
     WHERE id = $1 AND status = 'pending_approval'
     RETURNING *`,
    [id, actor.user_id ?? actor.id ?? null, actor.role || null, actor.name || actor.full_name || null]
  );
  if (result.rows[0]) {
    return { updated: true, notification: result.rows[0] };
  }
  return { updated: false, notification: await getPushNotificationById(id) };
}

export async function rejectPushNotification({ id, actor = {}, reason = "" }) {
  await ensurePushSchema();
  if (!isUuid(id)) {
    return { updated: false, notification: null };
  }
  const safeReason = String(reason || "").trim().slice(0, 500) || null;
  const result = await queryAuthDatabase(
    `UPDATE communication.push_notifications
     SET rejected_by_user_id = $2,
         rejected_by_role = $3,
         rejected_by_name = $4,
         rejected_at = NOW(),
         rejection_reason = $5,
         status = 'rejected',
         updated_at = NOW()
     WHERE id = $1 AND status = 'pending_approval'
     RETURNING *`,
    [id, actor.user_id ?? actor.id ?? null, actor.role || null, actor.name || actor.full_name || null, safeReason]
  );
  if (result.rows[0]) {
    return { updated: true, notification: result.rows[0] };
  }
  return { updated: false, notification: await getPushNotificationById(id) };
}

export async function claimDuePushNotifications({ limit = 20, notificationIds = null } = {}) {
  await ensurePushSchema();
  const safeLimit = Math.min(100, Math.max(1, Number(limit) || 20));
  const ids = Array.isArray(notificationIds) && notificationIds.length
    ? notificationIds.filter(isUuid)
    : null;
  if (Array.isArray(notificationIds) && notificationIds.length && !ids.length) {
    return [];
  }
  const result = await queryAuthDatabase(
    `WITH due AS (
       SELECT id
       FROM communication.push_notifications
       WHERE (status = 'queued' OR (status = 'scheduled' AND scheduled_for <= NOW()))
         AND (NOT is_ai_generated OR approved_at IS NOT NULL)
         AND ($1::uuid[] IS NULL OR id = ANY($1::uuid[]))
       ORDER BY COALESCE(scheduled_for, created_at) ASC
       LIMIT $2
       FOR UPDATE SKIP LOCKED
     )
     UPDATE communication.push_notifications n
     SET status = 'sending', updated_at = NOW()
     FROM due
     WHERE n.id = due.id
     RETURNING n.*`,
    [ids, safeLimit]
  );
  return result.rows;
}

export async function updatePushNotification(id, fields = {}) {
  await ensurePushSchema();
  if (!isUuid(id)) {
    return null;
  }
  const allowed = {
    status: "status",
    sentAt: "sent_at",
    attemptCount: "attempt_count",
    lastError: "last_error",
    novuStatus: "novu_status",
    novuTriggeredAt: "novu_triggered_at",
    novuError: "novu_error",
    scheduledFor: "scheduled_for",
    queuedAt: "queued_at"
  };
  const sets = [];
  const params = [id];
  for (const [key, column] of Object.entries(allowed)) {
    if (Object.prototype.hasOwnProperty.call(fields, key)) {
      params.push(fields[key]);
      sets.push(`${column} = $${params.length}`);
    }
  }
  if (!sets.length) {
    return getPushNotificationById(id);
  }
  sets.push("updated_at = NOW()");
  const result = await queryAuthDatabase(
    `UPDATE communication.push_notifications SET ${sets.join(", ")} WHERE id = $1 RETURNING *`,
    params
  );
  return result.rows[0] || null;
}

export async function cancelScheduledClassReminders({ entityType = "meeting", entityId, eventType = "class_reminder" } = {}) {
  await ensurePushSchema();
  if (!entityId) {
    return { cancelledCount: 0 };
  }
  return withAuthDbClient(async (client) => {
    const cancelled = await client.query(
      `UPDATE communication.push_notifications
       SET status = 'cancelled', updated_at = NOW()
       WHERE event_type = $1 AND target_entity_type = $2 AND target_entity_id = $3
         AND status IN ('pending_approval', 'approved', 'scheduled', 'queued')
       RETURNING id`,
      [eventType, entityType, String(entityId)]
    );
    const ids = cancelled.rows.map((row) => row.id);
    if (ids.length) {
      await client.query(
        `UPDATE communication.push_deliveries
         SET status = 'skipped', error_code = 'ENTITY_CHANGED',
             error_message = 'The related class changed before delivery.', updated_at = NOW()
         WHERE notification_id = ANY($1::uuid[]) AND status IN ('queued', 'sending')`,
        [ids]
      );
    }
    return { cancelledCount: ids.length };
  });
}

export async function getPushPolicy(eventType) {
  await ensurePushSchema();
  const result = await queryAuthDatabase(
    "SELECT * FROM communication.push_policies WHERE event_type = $1 LIMIT 1",
    [String(eventType)]
  );
  return result.rows[0] || null;
}

export async function listPushPolicies() {
  await ensurePushSchema();
  const result = await queryAuthDatabase(
    "SELECT * FROM communication.push_policies ORDER BY event_type ASC"
  );
  return result.rows;
}

export async function upsertPushPolicy({ eventType, enabled = false, autoApprove = false, actor = {} }) {
  await ensurePushSchema();
  const result = await queryAuthDatabase(
    `INSERT INTO communication.push_policies
       (event_type, enabled, auto_approve, updated_by_user_id, updated_by_role, updated_by_name, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, NOW())
     ON CONFLICT (event_type) DO UPDATE
     SET enabled = EXCLUDED.enabled,
         auto_approve = EXCLUDED.auto_approve,
         updated_by_user_id = EXCLUDED.updated_by_user_id,
         updated_by_role = EXCLUDED.updated_by_role,
         updated_by_name = EXCLUDED.updated_by_name,
         updated_at = NOW()
     RETURNING *`,
    [
      String(eventType),
      Boolean(enabled),
      Boolean(autoApprove),
      actor.user_id ?? actor.id ?? null,
      actor.role || null,
      actor.name || actor.full_name || null
    ]
  );
  return result.rows[0];
}

export async function claimPushDelivery({ notificationId, deviceId }) {
  await ensurePushSchema();
  if (!isUuid(notificationId) || !isUuid(deviceId)) {
    return null;
  }
  return withAuthDbClient(async (client) => {
    await client.query(
      `INSERT INTO communication.push_deliveries (notification_id, device_id, status, created_at, updated_at)
       VALUES ($1, $2, 'queued', NOW(), NOW())
       ON CONFLICT (notification_id, device_id) DO NOTHING`,
      [notificationId, deviceId]
    );
    const claimed = await client.query(
      `UPDATE communication.push_deliveries
       SET status = 'sending', last_attempt_at = NOW(), updated_at = NOW()
       WHERE notification_id = $1 AND device_id = $2 AND status = 'queued'
       RETURNING *`,
      [notificationId, deviceId]
    );
    return claimed.rows[0] || null;
  });
}

export async function recordPushDeliveryResult({
  deliveryId,
  status,
  attemptCount = 0,
  sentAt = null,
  providerMessageId = null,
  errorCode = null,
  errorMessage = null
}) {
  await ensurePushSchema();
  if (!isUuid(deliveryId)) {
    return null;
  }
  const safeMessage = errorMessage ? String(errorMessage).slice(0, 500) : null;
  const result = await queryAuthDatabase(
    `UPDATE communication.push_deliveries
     SET status = $2,
         attempt_count = GREATEST(attempt_count, $3),
         sent_at = $4,
         provider_message_id = $5,
         error_code = $6,
         error_message = $7,
         updated_at = NOW()
     WHERE id = $1
     RETURNING *`,
    [deliveryId, status, Number(attemptCount) || 0, sentAt, providerMessageId, errorCode, safeMessage]
  );
  return result.rows[0] || null;
}

export async function listPushDeliveriesForNotification(notificationId) {
  await ensurePushSchema();
  if (!isUuid(notificationId)) {
    return [];
  }
  const result = await queryAuthDatabase(
    `SELECT d.*, p.platform, p.notification_permission, p.is_active AS device_is_active
     FROM communication.push_deliveries d
     JOIN communication.push_devices p ON p.id = d.device_id
     WHERE d.notification_id = $1
     ORDER BY d.created_at ASC`,
    [notificationId]
  );
  return result.rows.map((row) => ({
    id: row.id,
    notification_id: row.notification_id,
    device_id: row.device_id,
    status: row.status,
    attempt_count: row.attempt_count,
    last_attempt_at: row.last_attempt_at,
    sent_at: row.sent_at,
    provider_message_id: row.provider_message_id,
    error_code: row.error_code,
    error_message: row.error_message,
    created_at: row.created_at,
    updated_at: row.updated_at
  }));
}
