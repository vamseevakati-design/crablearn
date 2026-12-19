# CrabLearn FCM Push Notifications

This document covers the Firebase Cloud Messaging (FCM) implementation: device
token lifecycle, push APIs, the FCM provider, Novu integration, event triggers,
admin approval, security, testing, and deployment.

## 1. Architecture

```
React client
  ├─ firebaseMessaging.js        public Firebase web config + VAPID key
  ├─ pushNotificationService.js  permission, device registration, token refresh,
  │                              preferences, logout, foreground notifications
  ├─ PushNotificationControls    permission / device / preference UI
  └─ AdminPushCenter             AI draft review + automation policies
            │
            ▼  Bearer app-session token
Express API (/api/push/*, /api/cron/push-queue)
  ├─ pushAuth.js          verifies signed app sessions (and optional Supabase JWT)
  ├─ pushValidation.js    payload, URL, preference, and sensitive-content checks
  ├─ pushDb.js            PostgreSQL persistence / transactions / delivery queue
  ├─ pushService.js       event creation, admin approval, dedupe, queue worker
  ├─ providers/fcmProvider.js  Firebase Admin sends with retries + error handling
  └─ notifications.js     existing Novu workflow trigger bridge
            │
            ▼
PostgreSQL communication.* tables        Firebase Cloud Messaging
```

1:1 Junnu media remains peer-to-peer WebRTC and is untouched by this feature.
`firebase-messaging-sw.js` handles background pushes and notification clicks.

## 2. Authentication note (important)

The repository's active login flow is the existing signed-in account flow
(`/api/auth/login`, PostgreSQL `students`/`educators` plus the local staff
account store). The unused `src/utils/supabase` client files are not wired into
login, and there are no Supabase Auth sessions today.

To avoid replacing the existing auth system:

- `/api/auth/login` now returns a signed `sessionToken`; the React client stores
  it in `sessionStorage` and sends it as `Authorization: Bearer <sessionToken>`
  to push endpoints.
- Push endpoints also accept a **Supabase Auth access token** when
  `SUPABASE_URL` and `SUPABASE_ANON_KEY` are configured. The Supabase user is
  verified server-side and mapped by email/phone to an existing local account.
- Identity is always reduced to the existing account ID and role
  (`student`, `teacher`, `admin`, `supervisor`, `engineer`, `accounts`).

If you later make Supabase Auth the primary login, the optional verification
path lets the push APIs keep working without changing device ownership rules.

## 3. Files

### Created

- `shared/pushCatalog.js` — push event catalog shared by client and server.
- `server/migrations/20261220_001_create_communication_push.sql` — incremental
  PostgreSQL migration.
- `server/pushSchema.js` — schema DDL used by serverless cold starts; kept in
  sync with the migration by a test.
- `server/pushDb.js` — device registration/revocation, token encryption at
  rest, notification queue, policies, deliveries.
- `server/pushCrypto.js` — AES-256-GCM token encryption and SHA-256 token hashes.
- `server/pushSession.js` — signed app-session tokens.
- `server/pushAuth.js` — bearer auth, optional Supabase token verification,
  admin authorization.
- `server/pushValidation.js` — device/preference validation, URL sanitization,
  and sensitive push-content blocking.
- `server/rateLimit.js` — per-actor in-process sliding-window limiter.
- `server/pushRecipients.js` — resolves existing local/PostgreSQL accounts for
  recipient display and Novu contacts.
- `server/aiDraftProvider.js` — DeepSeek draft generator with deterministic
  fallback.
- `server/pushService.js` — event pipeline, reminders, approvals, dedupe,
  delivery queue worker.
- `server/pushRoutes.js` — authenticated Express push/admin/cron endpoints.
- `server/firebaseAdmin.js` — lazy Firebase Admin initialization from env.
- `server/providers/fcmProvider.js` — `sendPushNotification`,
  `sendPushToDevices`, `sendPushToUser`, `handleInvalidRegistration`.
- `src/services/firebaseMessaging.js` — Firebase Web SDK setup, VAPID token
  retrieval, SW registration, foreground message normalization.
- `src/services/pushNotificationService.js` — device installation ID, API
  calls, permission handling, token refresh, logout, opt-out, foreground
  subscription, URL navigation.
- `src/PushNotificationControls.jsx` — header push bell, enable/disable flow,
  device list, preferences, foreground toast.
- `src/AdminPushCenter.jsx` — pending approval queue, AI draft composer,
  automation policies.
- `src/push.css` — push and admin push styles.
- `public/firebase-messaging-sw.js` — background message display and click
  navigation service worker.
- `public/push-icon-192.png`, `public/push-icon-512.png`,
  `public/push-badge-96.png` — notification icons derived from the app icon.
- `tests/push-core.test.mjs`, `tests/push-provider.test.mjs`,
  `tests/push-service.test.mjs`, `tests/push-api.test.mjs`,
  `tests/push-frontend.test.mjs`, `tests/push-sw.test.mjs`,
  `tests/support/pushTestUtils.mjs` — automated tests and fixtures.
- `scripts/run-push-migration.mjs` — migration runner.
- `docs/PUSH_NOTIFICATIONS.md` — this document.

### Modified

- `package.json` / `package-lock.json` — add `firebase`, `firebase-admin`,
  `supertest`, `db:migrate:push`, and `test`.
- `server/authDb.js` — add reusable `withAuthDbClient()` transaction helper using
  the existing pool.
- `server/notifications.js` — add generic Novu push-event bridge and
  transaction-id dedupe support; existing notification behavior is preserved.
- `server/index.js` — issue session tokens at login, mount push router, add
  meeting/reminder/cancel/reschedule/assignment hooks, ensure push schema.
- `server/db.js` — add `rescheduleMeeting()`; allow a test-safe
  `CRABLEARN_DATA_PATH` override for the local JSON store.
- `src/App.jsx` — store session token, mount push controls, push-aware logout,
  admin Push tab, notification deep-link handling (`?open=push-approvals`).
- `src/main.jsx` — import push styles.
- `.env.example` — document all new variables.

## 4. Database migration

Migration:

`server/migrations/20261220_001_create_communication_push.sql`

Apply it:

```bash
npm run db:migrate:push
# or
psql "$DATABASE_URL" -f server/migrations/20261220_001_create_communication_push.sql
```

The migration is idempotent (`IF NOT EXISTS`). `communication` schema tables:

- `communication.push_devices` — requested fields plus `user_role` and
  `preferences`; required because student and educator IDs overlap and
  preferences are per device.
  - `fcm_token` stores AES-256-GCM ciphertext (`v1.iv.tag.ciphertext`).
  - `token_hash` is SHA-256 of the raw FCM token, used for lookup/uniqueness.
  - Partial unique indexes prevent two active registrations for the same
    installation or token.
- `communication.push_notifications` — AI drafts, system events, approval and
  delivery state, dedupe key, schedule, approver/rejecter audit fields, Novu
  status.
- `communication.push_deliveries` — per-device queue/delivery log
  (`attempt_count`, `status`, `error_code`, `provider_message_id`, timestamps).
- `communication.push_policies` — explicit auto-approval policies.

Enums/constraints enforce:

- AI rows are always `source = 'ai'`, `is_ai_generated = true`,
  `requires_approval = true`, and never `policy_auto_approved = true`.
- Active device uniqueness and `is_active` / `revoked_at` consistency.
- Allowed role, platform, permission, and status values.

Schema provisioning also happens lazily through `ensurePushSchema()` on server
startup/API calls. If PostgreSQL is not configured, push APIs return 503 and
the rest of the app continues to work.

## 5. API endpoints

All endpoints require:

```http
Authorization: Bearer <sessionToken>
Content-Type: application/json
```

The `sessionToken` is returned by `POST /api/auth/login` along with the existing
login payload. Test/session tokens are app-scoped and signed with
`PUSH_SESSION_SECRET`.

### Device management

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/api/push/devices` | Register/update a device and its FCM token |
| `GET` | `/api/push/devices` | List the current user's active devices and event catalog |
| `DELETE` | `/api/push/devices/:id` | Revoke a device owned by the current user |
| `PATCH` | `/api/push/devices/:id/preferences` | Merge per-event notification preferences |

`POST /api/push/devices` accepts:

```json
{
  "installation_id": "stable-browser-profile-id",
  "fcm_token": "<registration token>",
  "platform": "web",
  "notification_permission": "granted",
  "preferences": { "assignment": false }
}
```

Behavior:

- Token/installation IDs are unique among active registrations. Registering a
  new account on the same installation revokes the previous account's active
  registration (and queued deliveries for that device are skipped).
- A token refresh for the same installation updates the existing row and
  `token_updated_at`; it does not create a duplicate active row.
- A user can have multiple devices (default cap 10). Oldest devices are evicted
  when the cap is exceeded; stale devices older than 60 days are revoked.
- Responses never include `fcm_token`, `token_hash`, or `installation_id`.
- `PATCH` merges only supplied event preferences; unknown events or non-boolean
  values are rejected with `400`.

### Admin approval and policies

Requires role `admin` or `supervisor`:

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/push/admin/approvals` | Pending approval queue |
| `GET` | `/api/push/admin/notifications?status=` | Notification history/filter |
| `GET` | `/api/push/admin/notifications/:id` | Notification + delivery logs |
| `POST` | `/api/push/admin/notifications/:id/approve` | Approve, queue, and process if due |
| `POST` | `/api/push/admin/notifications/:id/reject` | Reject with optional `reason` |
| `POST` | `/api/push/admin/ai-drafts` | Create an AI draft (`pending_approval`) |
| `GET` | `/api/push/admin/policies` | Event catalog + current policies |
| `PUT` | `/api/push/admin/policies/:eventType` | Set `{ "enabled": boolean, "autoApprove": boolean }` |
| `GET` | `/api/push/admin/recipients?role=` | Recipient directory for the composer |
| `POST` | `/api/push/admin/events/payment-reminder` | Create payment reminder event(s) |

AI draft request:

```json
{
  "target_user_id": 1,
  "target_user_role": "student",
  "prompt": "Reply about the updated class time.",
  "context": "Optional approved context.",
  "request_id": "idempotency-key"
}
```

AI drafts are always created as `pending_approval`; `autoApprove: true` for
`admin_approved_ai_reply` returns `400 AI_POLICY_AUTO_APPROVE_FORBIDDEN`.

### Event endpoints

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/api/push/events/announcement` | Educator/admin announcement to students |
| `POST` | `/api/push/admin/events/payment-reminder` | Payment reminder to student(s) |
| `GET`/`POST` | `/api/cron/push-queue` | Process due reminders and retryable queue work; prunes stale devices |

Announcement body: `{ "title", "message", "student_ids"?, "request_id"? }`.
Teachers can target only mapped students; admins/supervisors must supply
student IDs.

Payment reminder body: `{ "student_ids": [1], "due_date": "2026-12-20" }`.

### Existing endpoints extended with hooks

- `POST /api/meetings` — schedules `class_reminder` notifications at
  `starts_at - PUSH_CLASS_REMINDER_MINUTES` (default 15).
- `POST /api/admin/meetings/:id/cancel` — cancels pending reminders and creates
  `class_cancelled` events.
- `PATCH /api/admin/meetings/:id` — `{ startsAt, title?, durationMin? }` plus
  existing `adminIdentifier`/`adminPassword`; creates `class_rescheduled`
  events and schedules new reminders. Existing `meeting` route auth style is
  unchanged.
- `POST /api/admin/assignments` — creates `assignment` notifications for the
  student and educator.

`POST /api/auth/login` now additionally returns `sessionToken`.

### Cron authorization

Send either:

- `Authorization: Bearer <CRON_SECRET>` when `CRON_SECRET` is configured, or
- a valid admin/supervisor Bearer session token when `CRON_SECRET` is unset.

## 6. Event and policy model

Catalog IDs:

| Event ID | Trigger |
|---|---|
| `class_reminder` | Meeting creation schedules them; due worker delivers |
| `class_cancelled` | Admin cancel route |
| `class_rescheduled` | Admin reschedule route |
| `assignment` | Admin student–educator mapping route |
| `payment_reminder` | Admin payment-reminder endpoint |
| `educator_announcement` | Teacher/admin announcement endpoint |
| `admin_approved_ai_reply` | AI draft composer / AI endpoint after approval |

Default behavior:

- System events (`source = system`) are created as `pending_approval` unless an
  administrator policy explicitly enables automation
  (`enabled = true` and `auto_approve = true`).
- System events with a due `scheduled_for` and an auto-approval policy are
  queued as `scheduled`; others wait for approval.
- AI events always require approval and can never be auto-approved.
- Approval:
  - If `scheduled_for` is in the future → `scheduled`; the worker sends when due.
  - Otherwise → `queued` and processed immediately when approved.
- Rejection records the rejecting actor, timestamp, and reason; nothing is sent.
- Notifications are deduped by a unique `dedupe_key`. FCM deliveries have a
  unique `(notification_id, device_id)` pair. Novu triggers use the same key
  as `transactionId` to prevent duplicate workflow events.

## 7. FCM provider and delivery

`server/providers/fcmProvider.js`:

- `sendPushNotification()` — single token send; retryable errors get exponential
  backoff up to `FCM_MAX_ATTEMPTS`; invalid tokens are revoked and never retried.
- `sendPushToDevices()` — per-device send results.
- `sendPushToUser()` — loads eligible devices for a user, respecting active
  permission, event preference, and AI approval.
- `handleInvalidRegistration()` — revokes the device row; safe and idempotent.

Payloads are **data-only** FCM messages. The service worker displays background
notifications and handles clicks; foreground messages are shown as in-app
toasts by `PushNotificationControls`. Data contains only:
`title`, `body`, `url`, `event_type`, `notification_id`, `tag`, and optional
entity identifiers.

Safety:

- Titles/bodies are rejected if they contain OTP/one-time code wording,
  passwords, access secrets, email addresses, phone numbers, or government ID
  patterns.
- Data keys are allowlisted; arbitrary keys such as `otp`, `student_email`, or
  nested objects are rejected.
- URLs must be internal paths; external or protocol-relative URLs fall back to
  `/`.

## 8. Novu integration

Existing Novu triggers and workflows (password OTP, password updated, account
status, meeting scheduled, onboarding) are unchanged.

For the new push-related events, the delivery queue calls the same Novu
`/v1/events/trigger` bridge (`triggerNovuPushEvent`) with:

- workflow ID from the event's `NOVU_*_WORKFLOW` env variable;
- recipient email/phone resolved from the existing account store;
- a `transactionId` equal to the notification dedupe key;
- safe payload fields only.

Create matching workflows in Novu for the events you want on email/SMS/WhatsApp.
**Do not add a Push step inside Novu for these workflows**; FCM is delivered
directly by `fcmProvider.js`, and enabling both would create duplicate pushes.
Novu subscriber preferences continue to govern Novu channels; device push
preferences govern FCM.

## 9. Security checklist

- Every device/admin/event API request is Bearer-authenticated; user identity
  comes from the signed session (or verified Supabase access token), never from
  request body user IDs.
- Ownership is enforced on every device PATCH/DELETE; non-owners receive 404.
- Active installation/token uniqueness plus transactional revocation prevents
  cross-account delivery; queue loads only the target user's active devices.
- Raw FCM tokens are encrypted at rest; only token hashes are used for lookup;
  tokens are never returned by REST or logged.
- FCM service-account credentials are server-only; the browser receives only
  public web config and the public VAPID key.
- Rate limits are applied per user for device, admin, AI, announcement, and
  payment endpoints (`PUSH_RATE_*`). The default limiter is in-process; for a
  strict multi-instance limit, place a WAF/Redis-backed limiter in front.
- OTPs, passwords, contact details, and government IDs are blocked from push
  content/data. Existing password-OTP notifications remain on Novu and never
  enter the FCM pipeline.
- Admin approval actions and policy changes record the acting account.

## 10. Environment variables

See `.env.example` for the complete list. Key variables:

### Public browser (build-time in Vite)

`VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`,
`VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`,
`VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`,
`VITE_FIREBASE_MEASUREMENT_ID`, `VITE_FIREBASE_VAPID_KEY`.

### Server-only

- `FIREBASE_SERVICE_ACCOUNT_JSON_BASE64` (recommended) or
  `FIREBASE_SERVICE_ACCOUNT_JSON`, `FIREBASE_SERVICE_ACCOUNT_PATH`, or
  `FIREBASE_PROJECT_ID` + `FIREBASE_CLIENT_EMAIL` + `FIREBASE_PRIVATE_KEY`.
- `PUSH_SESSION_SECRET` (strongly recommended; falls back to
  `SESSION_SECRET`, `JUNNU_TOKEN_SECRET`, or `CRON_SECRET`).
- `PUSH_TOKEN_ENCRYPTION_KEY` (strongly recommended; falls back to a key derived
  from the session secret). Changing it makes existing encrypted tokens
  unreadable; devices simply need to re-register.
- `PUSH_SESSION_TTL_SECONDS` (default 86400).
- `FCM_MAX_ATTEMPTS` (3), `FCM_RETRY_BASE_MS` (300),
  `FCM_WEBPUSH_TTL_SECONDS` (3600), `PUSH_QUEUE_BATCH_SIZE` (25),
  `PUSH_DEVICE_STALE_DAYS` (60), `PUSH_MAX_DEVICES_PER_USER` (10).
- `PUSH_CLASS_REMINDER_MINUTES` (15).
- `PUSH_AI_DRAFT_PROVIDER` (blank/`deepseek`, or `template` for deterministic
  fallback). Uses existing `DEEPSEEK_API_KEY`/`DEEPSEEK_API_URL`/`DEEPSEEK_MODEL`.
- `NOVU_API_KEY`, `NOVU_API_URL`, and the new `NOVU_*_WORKFLOW` names in
  `.env.example`.
- Optional `SUPABASE_URL`, `SUPABASE_ANON_KEY` for Supabase access-token
  verification.
- `CRON_SECRET` for `/api/cron/push-queue`.
- Existing `DATABASE_URL` / PostgreSQL connection variables.

Never use a `VITE_` prefix for the service account or any server-only secret.

## 11. Firebase setup steps

1. In the Firebase console, create/select the CrabLearn project.
2. Add a Web app and copy its public config.
3. Open **Project settings → Cloud Messaging** and generate a Web Push
   certificate key pair. The public key is `VITE_FIREBASE_VAPID_KEY`.
4. Open **Project settings → Service accounts → Generate new private key**.
   Store the JSON only in server env. To base64-encode it:

   ```bash
   node -e "console.log(Buffer.from(require('fs').readFileSync('service-account.json')).toString('base64'))"
   ```

   Set `FIREBASE_SERVICE_ACCOUNT_JSON_BASE64` to that output.
5. Set all `VITE_FIREBASE_*` and server Firebase env variables in the
   deployment environment. In Vite, `VITE_*` values are baked at build time, so
   rebuild/redeploy after changing them.
6. Confirm the app origin is HTTPS (required for service workers and Web Push).
   Localhost is accepted during development.
7. Sign in as a user, open the push bell, click **Enable notifications**, and
   allow the browser prompt. A row should appear in
   `communication.push_devices`.
8. Send a test AI draft from the admin **Push** tab, approve it, and confirm:
   - notification appears while the app is closed/in background (service worker);
   - notification appears in-app while foreground (toast);
   - clicking opens the portal route;
   - delivery and attempt records exist in `communication.push_deliveries`.

## 12. Deployment

### Vercel

1. Apply the migration to the production database (`npm run db:migrate:push`
   with production `DATABASE_URL`, or run the SQL in the Supabase SQL editor).
2. Add `VITE_FIREBASE_*` and server env variables in Vercel Production.
3. Deploy/rebuild. Verify:
   - `/firebase-messaging-sw.js` returns JavaScript (not the SPA HTML);
   - `/push-icon-192.png` and `/push-badge-96.png` return PNGs;
   - `/api/push/devices` without a token returns `401 PUSH_AUTH_REQUIRED`;
   - login response includes `sessionToken`.
4. **Scheduled reminders:** class reminders are scheduled rows and require a
   worker. Vercel Hobby only allows daily cron jobs, so a frequent Vercel cron
   cannot be used on Hobby. Use either:
   - Vercel Pro cron: `GET /api/cron/push-queue` (e.g. every minute) with
     `Authorization: Bearer <CRON_SECRET>`, or
   - an external HTTPS scheduler (e.g. cron-job.org) calling the same endpoint
     with the same header.
   Immediate events (cancellations, reschedule, announcements, payment
   reminders, approved AI replies) are processed inline and do not wait for the
   worker.
5. Existing Junnu, Supabase database, and Novu env variables remain unchanged.

### Docker / self-hosted Express

1. Add Firebase/push variables to `.env.docker` (never commit real service
   account keys to a public repository).
2. Start/restart the app container. The startup path calls
   `ensurePushSchema()`, which can also provision the tables; for controlled
   migrations use `npm run db:migrate:push`.
3. Serve the frontend build so `/firebase-messaging-sw.js` and push icons are
   available at the site root over HTTPS.
4. Schedule `/api/cron/push-queue` with the same CRON secret.

### Novu

Create workflows for the env workflow IDs you intend to use, with email/SMS/
WhatsApp steps. Keep Novu's Push step disabled for these workflows because
FCM delivery is handled by this application.

## 13. Testing

Run:

```bash
npm test
```

The suite uses the local PostgreSQL database, mocks Firebase Admin messaging,
uses deterministic AI draft generation, disables Novu network calls, and never
sends real notifications. It covers:

- device registration, multiple devices, duplicate prevention, token refresh;
- logout, account switching, ownership, invalid tokens;
- device preferences and rate limiting;
- foreground payload normalization and background service-worker behavior;
- notification click navigation and unsafe URL rejection;
- FCM success, transient retries, exhausted retries, invalid-token revocation;
- AI approval gating, rejection, unsafe AI output, immutable AI policy rule;
- policy-gated system automation, duplicate prevention, delivery logs;
- class reminders/cancellations/rescheduling, assignments, announcements,
  payment reminders, and the cron queue endpoint;
- Novu workflow bridge transaction IDs and Supabase token-to-account mapping.

Tests copy `crablearn-data.json` to a temporary file, use test-only prefixes for
devices/notifications, snapshot and restore policies, and clean up their rows.
They refuse to run against a non-local PostgreSQL host unless
`PUSH_TEST_ALLOW_REMOTE_DB=1` is deliberately set.

At delivery time the suite contains **51 automated tests**, all passing against
the local PostgreSQL database with mocked Firebase/Novu/AI providers.

### Live Firebase verification

The automated suite intentionally does not call real FCM or send real
notifications. Real device delivery still requires a Firebase project, valid
`VITE_FIREBASE_*` config, a VAPID key, a server service account, an HTTPS
origin, and a browser with notifications allowed. Use Section 11 steps 6–8 for
that final manual acceptance check.

## 14. Known limitations / notes

- The active login is not Supabase Auth; see Section 2. Push APIs support both
  signed app sessions and optional verified Supabase access tokens.
- Per-user rate limits are in-process. Use a shared store/WAF for strict limits
  across many serverless instances.
- AI drafting uses DeepSeek when configured; without a key it falls back to a
  deterministic template draft. In both cases the draft requires admin approval.
- The scheduled worker is not added to `vercel.json` because Hobby cannot run
  sub-daily cron jobs. Configure a worker as described in Section 12.
- Existing account approval, password, and meeting-scheduled Novu workflows are
  untouched; new push events use new Novu workflow IDs only when configured.
