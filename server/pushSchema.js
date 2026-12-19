// Keep in sync with server/migrations/20261220_001_create_communication_push.sql.
// The migration file is the deployment artifact; this string lets serverless
// environments provision the schema without relying on runtime file tracing.
export const PUSH_SCHEMA_SQL = `
CREATE SCHEMA IF NOT EXISTS communication;

CREATE TABLE IF NOT EXISTS communication.push_devices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id BIGINT NOT NULL,
  user_role TEXT NOT NULL,
  installation_id TEXT NOT NULL,
  fcm_token TEXT NOT NULL,
  token_hash TEXT NOT NULL,
  platform TEXT NOT NULL DEFAULT 'web',
  notification_permission TEXT NOT NULL DEFAULT 'granted',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  preferences JSONB NOT NULL DEFAULT '{}'::jsonb,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  token_updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at TIMESTAMPTZ,
  CONSTRAINT push_devices_user_role_check
    CHECK (user_role IN ('student', 'teacher', 'admin', 'supervisor', 'engineer', 'accounts')),
  CONSTRAINT push_devices_platform_check
    CHECK (platform IN ('web', 'android', 'ios')),
  CONSTRAINT push_devices_permission_check
    CHECK (notification_permission IN ('granted', 'denied', 'default')),
  CONSTRAINT push_devices_active_revoked_check
    CHECK ((is_active AND revoked_at IS NULL) OR (NOT is_active AND revoked_at IS NOT NULL))
);

CREATE UNIQUE INDEX IF NOT EXISTS push_devices_active_installation_uidx
  ON communication.push_devices (installation_id)
  WHERE is_active AND revoked_at IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS push_devices_active_token_hash_uidx
  ON communication.push_devices (token_hash)
  WHERE is_active AND revoked_at IS NULL;

CREATE INDEX IF NOT EXISTS push_devices_user_active_idx
  ON communication.push_devices (user_id, user_role)
  WHERE is_active AND revoked_at IS NULL;

CREATE INDEX IF NOT EXISTS push_devices_last_seen_idx
  ON communication.push_devices (last_seen_at)
  WHERE is_active AND revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS communication.push_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'system',
  is_ai_generated BOOLEAN NOT NULL DEFAULT FALSE,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  target_user_id BIGINT NOT NULL,
  target_user_role TEXT NOT NULL,
  target_entity_type TEXT,
  target_entity_id TEXT,
  dedupe_key TEXT NOT NULL UNIQUE,
  requires_approval BOOLEAN NOT NULL DEFAULT TRUE,
  policy_auto_approved BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'pending_approval',
  requested_by_user_id BIGINT,
  requested_by_role TEXT,
  requested_by_name TEXT,
  approved_by_user_id BIGINT,
  approved_by_role TEXT,
  approved_by_name TEXT,
  approved_at TIMESTAMPTZ,
  rejected_by_user_id BIGINT,
  rejected_by_role TEXT,
  rejected_by_name TEXT,
  rejected_at TIMESTAMPTZ,
  rejection_reason TEXT,
  scheduled_for TIMESTAMPTZ,
  queued_at TIMESTAMPTZ,
  sent_at TIMESTAMPTZ,
  attempt_count INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  novu_status TEXT,
  novu_triggered_at TIMESTAMPTZ,
  novu_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT push_notifications_source_check
    CHECK (source IN ('system', 'ai')),
  CONSTRAINT push_notifications_ai_source_check
    CHECK ((source = 'ai') = is_ai_generated),
  CONSTRAINT push_notifications_ai_approval_check
    CHECK (NOT is_ai_generated OR requires_approval),
  CONSTRAINT push_notifications_ai_autoapprove_check
    CHECK (NOT is_ai_generated OR NOT policy_auto_approved),
  CONSTRAINT push_notifications_target_role_check
    CHECK (target_user_role IN ('student', 'teacher', 'admin', 'supervisor', 'engineer', 'accounts')),
  CONSTRAINT push_notifications_status_check
    CHECK (status IN (
      'pending_approval', 'approved', 'rejected', 'scheduled', 'queued',
      'sending', 'sent', 'partially_sent', 'failed', 'cancelled', 'no_devices'
    ))
);

CREATE INDEX IF NOT EXISTS push_notifications_pending_idx
  ON communication.push_notifications (status, created_at)
  WHERE status = 'pending_approval';

CREATE INDEX IF NOT EXISTS push_notifications_due_idx
  ON communication.push_notifications (status, scheduled_for)
  WHERE status IN ('scheduled', 'queued');

CREATE INDEX IF NOT EXISTS push_notifications_target_idx
  ON communication.push_notifications (target_user_id, target_user_role, status);

CREATE INDEX IF NOT EXISTS push_notifications_entity_idx
  ON communication.push_notifications (target_entity_type, target_entity_id, event_type);

CREATE INDEX IF NOT EXISTS push_notifications_ai_idx
  ON communication.push_notifications (is_ai_generated, status);

CREATE TABLE IF NOT EXISTS communication.push_deliveries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  notification_id UUID NOT NULL REFERENCES communication.push_notifications(id) ON DELETE CASCADE,
  device_id UUID NOT NULL REFERENCES communication.push_devices(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'queued',
  attempt_count INTEGER NOT NULL DEFAULT 0,
  last_attempt_at TIMESTAMPTZ,
  sent_at TIMESTAMPTZ,
  provider_message_id TEXT,
  error_code TEXT,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT push_deliveries_status_check
    CHECK (status IN ('queued', 'sending', 'sent', 'failed', 'invalid_token', 'skipped')),
  CONSTRAINT push_deliveries_unique UNIQUE (notification_id, device_id)
);

CREATE INDEX IF NOT EXISTS push_deliveries_queue_idx
  ON communication.push_deliveries (status, created_at);

CREATE INDEX IF NOT EXISTS push_deliveries_notification_idx
  ON communication.push_deliveries (notification_id);

CREATE TABLE IF NOT EXISTS communication.push_policies (
  event_type TEXT PRIMARY KEY,
  enabled BOOLEAN NOT NULL DEFAULT FALSE,
  auto_approve BOOLEAN NOT NULL DEFAULT FALSE,
  updated_by_user_id BIGINT,
  updated_by_role TEXT,
  updated_by_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE communication.push_devices IS
  'FCM device registrations. fcm_token is encrypted at rest; token_hash is used for uniqueness and lookups.';
COMMENT ON TABLE communication.push_notifications IS
  'Durable notification approvals and delivery queue. AI-generated rows always require approval.';
COMMENT ON TABLE communication.push_deliveries IS
  'Per-device FCM delivery log and queue.';
COMMENT ON TABLE communication.push_policies IS
  'Explicit administrator policies controlling automated system-notification delivery.';
`;
