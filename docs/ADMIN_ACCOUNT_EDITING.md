# Admin Student & Educator Editing

## What was added

The admin **People** directory now has an **Edit** pencil button in every
student/educator row and an **Edit profile** button in the expanded row details.
The pencil opens a focused edit modal.

Editable fields for login-linked student/educator accounts:

- Full name
- Phone
- Email
- Qualification and specialization (educators only)

Editable field for roster-only Accounts records (students/educators with no
login account yet):

- Full name — updates the display name on all Accounts entries with that
  student/clt ID.

For login-linked accounts, the form requires a full name and at least one
contact (phone or email). Both client and server validate email format and
length. Roster-only edits require only a full name. Passwords, approval status,
roles, and login identifiers such as account IDs are not changed by this form.
Existing approvals and the Tools → Reset User Password flow continue to work.

Staff accounts are intentionally not editable here. Roster-only Accounts
records have no phone, email, qualification, or login profile to edit, so their
modal exposes only the full-name field and explains that limitation. The
Accounts workspace remains the place for detailed finance/roster data.

## Data handling

The People directory combines PostgreSQL login accounts and local JSON login
accounts. Each login user now carries an `accountSource` value:

- `postgres` — the authoritative login account for students/educators; when a
  matching local copy exists, the PostgreSQL record is shown and edited.
- `local` — a login account that exists only in the local account store.

When an edit is saved, the primary record is updated and a linked copy in the
other store (matched by role and current phone/email) is synced so assignment,
meeting, and notification views remain consistent. A warning is returned if a
linked copy cannot be synced.

For roster-only records, the update applies the new full name to every row in
`account_entries` with the matching `student_id` (student) or `clt_id`
(educator). This keeps roster totals and mappings on one display name. It does
not create a login account or change phone/email details.

Phone and email conflicts are rejected with `409`. Legacy local data may contain
the same phone on an educator and a staff account; such an account can still be
edited while keeping its existing contact unchanged. Any new/changed contact
must be unique. Editing a phone or email changes that user's sign-in identifier
on their next login; existing session tokens are not revoked.

PostgreSQL account queries now handle both schema variants (`student_id` /
`id` for students and `educator_id` / `id` for educators) and return
qualification/specialization for educators.

## API

`POST /api/admin/users/update`

The endpoint uses the same admin/supervisor verification as the other
`/api/admin/users/*` endpoints: the body must include `adminIdentifier` and
`adminPassword` for an approved admin or supervisor.

```json
{
  "adminIdentifier": "<admin phone or email>",
  "adminPassword": "<admin password>",
  "targetRole": "student",
  "targetId": 5,
  "targetSource": "postgres",
  "fullName": "Student Full Name",
  "phone": "9876543210",
  "email": "student@example.com",
  "qualification": "",
  "specialization": ""
}
```

`targetRole` is `student` or `teacher` (`educator` is accepted as an alias).
`targetSource` is `postgres`, `local`, or `roster`. Student payloads ignore
qualification and specialization. A successful login edit returns `{ ok: true,
message, user, mirrored, mirror_warning }`.

Roster-only request:

```json
{
  "adminIdentifier": "<admin phone or email>",
  "adminPassword": "<admin password>",
  "targetRole": "student",
  "targetSource": "roster",
  "targetIdentifier": "CLS-0044",
  "fullName": "Updated Roster Name"
}
```

A successful roster edit returns `{ ok: true, message, mirrored: false,
mirror_warning: null, roster, rows_updated }`. `targetIdentifier` is
`student_id` for students and `clt_id` for educators.

Validation/authorization behavior:

- Missing admin credentials: `400`
- Wrong admin password: `401`
- Non-privileged account: `403`
- Invalid role/source/contact/email: `400`
- Account not found in the selected store: `404`
- Missing/unknown Accounts roster ID: `400` / `404`
- Duplicate phone or email: `409`
- Missing full name or both contact fields empty: `400`

## Files

- `src/AdminAccountEditModal.jsx` — edit dialog (portal, fields, validation,
  saving/error states, Escape/backdrop close).
- `src/admin-edit.css` — modal, notice, and blue edit-icon styles.
- `src/App.jsx` — edit action buttons, source-aware people display, save
  handler, refresh/notice flow.
- `src/main.jsx` — imports the modal stylesheet.
- `server/index.js` — source-tagged admin users list and account update route.
- `server/accountsDb.js` — roster name update across matching Accounts entries.
- `server/authDb.js` — schema-flexible account listing and PostgreSQL profile
  lookup/update helpers.
- `server/db.js` — local JSON account lookup/update helpers and uniqueness
  handling.
- `tests/admin-account-edit.test.mjs` — seven integration tests covering both
  stores, linked-copy sync, educator fields, legacy duplicate contacts,
  roster-only student/educator names, auth, validation, and conflicts.

## Verification

- `npm test` — 58 tests pass (51 existing FCM/push tests plus 7 new edit tests).
- `npm run build` — production build passes.
- Browser smoke test against an isolated local data copy and a temporary
  PostgreSQL student verified:
  - The default People page shows 20 edit controls.
  - Roster-only student and educator modals open as "Edit roster name" with
    only the full-name field; saves update the Accounts rows.
  - Login-linked student modal opens with PostgreSQL source and correct
    prefill; save updates the row and PostgreSQL record.
  - Local educator modal opens with local source and qualification/
    specialization fields; save updates the row and local JSON record.
  - Required-name client validation works.
  - The edit flow logs no page or console errors.
