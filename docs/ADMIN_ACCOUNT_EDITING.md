# Admin student & educator editing

## Adding a student or educator

Open **Admin → User Management** and click the single **+ Enroll student / educator** button at the top of the directory.

1. As the first option in the dialog, choose **Student** or **Educator**. The rest of the form adapts to that role.
2. Enter the full name, date of birth, gender, at least one contact (phone or email), and a temporary password (minimum 6 characters). Students can also search and select multiple subjects from a preloaded list (or add a custom subject); educators can add qualification and specialization (preloaded suggestions, or type a custom value). Country, state, city, gender, and grade are searchable dropdowns; state and city suggestions follow the selected country.
3. Save. The account is approved immediately and the person can sign in with their phone/email and the temporary password.
4. Open **Mappings** and link the new student to an educator (or the educator to their students) so classes can be scheduled.

The same **Add** dialog and the **Edit profile** dialog also manage directory/profile fields:

- **Students:** grade/class, subjects (searchable multi-select dropdown with removable chips plus custom subjects, stored comma-separated), date of birth, gender, address line 1, address line 2, city, state, country, postal/ZIP code.
- **Educators:** date of birth, gender, qualification, specialization, address line 1, address line 2, city, state, country, postal/ZIP code.
- **Phone (students and educators):** one unified phone input shows the country flag, ISO code, dialing code, and number. The country picker is searchable across all supported countries and defaults to India (`+91`) for new users. Numbers are validated for the selected country with `libphonenumber-js` and saved in E.164 format (for example `+447700900123` or `+971501234567`); an existing local Indian number such as `9871587344` opens as `IN +91` + `9871587344` and is saved as `+919871587344`. Existing E.164 numbers open with their saved country; unknown legacy values are preserved. Registration uses the same phone input.
- **Validation & layout:** all enrollment/profile fields are mandatory and marked with `*` — personal details, academic or teaching profile, and complete address. Errors appear below the relevant input, and the server enforces the same requirements for form submissions. The only optional section is the edit form's password reset, which stays closed unless credentials are being changed. The desktop form uses a two-column responsive grid (single column on mobile) with 44px inputs, 8px radii, and visible focus rings. The modal has a scrolling body with a fixed action bar. The Enroll dialog opens with compact Student / Educator role cards directly under the header.

These fields are stored on PostgreSQL login accounts (`students` / `educators`), mirrored to the local JSON accounts when a linked mirror exists, and stored in `roster_profiles` for roster-only people. They appear in the expanded person details after saving. The Accounts ledger's class/subject records are separate accounting data and are not changed by student profile edits.

Passwords are stored hashed. New student/educator logins are written to the PostgreSQL auth tables when configured; the local data store is used only as a fallback. Admin/supervisor staff accounts still use the local Tools form.

The collapsible guide at the top of User Management summarises this workflow. Every editable row has a visible **Edit** button.

## What can be edited

The admin **People** directory has a pencil button in every student/educator row and an **Edit profile** button in the expanded details. Both open the edit modal.

### Login-linked accounts

Editable fields:

- Full name
- Phone
- Email
- Qualification and specialization (educators only)
- **New password + Confirm password (optional)** — inside a collapsible "Reset password" section with show/hide controls. Leave the section closed (or both fields blank) to keep the current password; if filled they must match and be at least 6 characters. Collapsing the section clears any unsubmitted password entries.

Changes to phone/email take effect at the next sign-in; existing sessions are not revoked. A new password takes effect immediately for future sign-ins. Password reset stays optional in a collapsible section of the same modal, so blank password fields never overwrite the stored password. Closing a changed form warns about unsaved changes, and the save button is disabled while a request is in flight.

### Roster-only Accounts records

Accounts roster records with no login account have `no_login` status. They now support directory fields:

- Full name (updates all `account_entries` rows with that student/clt ID)
- Phone (optional)
- Email (optional)
- Qualification + specialization (educator records only)

These values are stored in the `roster_profiles` table (created automatically) and shown in the People directory; they do **not** create a login account or password. To give a roster person login access, create/link a login account separately; the roster name match will merge the two rows.

## Login accounts and duplicates

The People list combines PostgreSQL login accounts and local JSON login accounts.

- PostgreSQL accounts are authoritative for student/educator login.
- Duplicate login records are merged by **role + email** and now also by **role + phone digits**. A local mirror that shares either identity with a PostgreSQL account is hidden from People. Example: a local educator record left behind after the PostgreSQL educator was created no longer appears as a second "Padmaja Vakati".
- Editing a PostgreSQL account also syncs a linked local copy found by phone/email; editing a local account mirrors to a linked PostgreSQL account when one exists. A warning is returned if the mirror cannot be updated.
- Roster people with the same name but different Account IDs are separate people; the People table header explains that Account IDs should be used to distinguish them.

The People panel now uses `roster_profiles` contact data for roster-only rows, so those rows can show phone/email and educator details instead of only a name. The modal still requires a full name for login accounts and at least one login contact (phone or email) for login accounts; roster-only records can be saved with any name and optional contact fields.

## Exiting / retiring a student or educator

Use the red **Exit / Retire** icon on a student/educator row (or open the row and click **Exit / Retire**). The confirmation dialog explains that this is a safe offboarding archive rather than a hard delete:

- Sets the login account status to `exited` (both PostgreSQL and any linked local mirror), which blocks password and Google sign-in with `ACCOUNT_EXITED`.
- Blocks live-classroom access (including existing room tokens) through the Junnu room authorization check.
- Removes the person's active live-class mappings (student–educator links) and cancels their upcoming/live scheduled classes.
- Keeps class history, Accounts records, profile details, and roster data.
- For roster-only people (no login), stores `status = 'exited'` in `roster_profiles`.

Exited people appear under **Status → Exited / Retired** with a grey badge. Click the green **Reactivate** icon (or **Reactivate account** in the expanded row) to restore sign-in. Previous mappings and cancelled classes are not restored automatically — re-add mappings in Mappings.

Permanent hard deletion is intentionally not offered here because it would break class and fee history. Use Exit / Retire as the delete/offboard action.

### API

`POST /api/admin/users/offboard`

```json
{
  "adminIdentifier": "...",
  "adminPassword": "...",
  "targetRole": "student",
  "targetSource": "postgres",
  "targetId": 22,
  "action": "exit"
}
```

`action` is `exit` or `reactivate`. For a roster-only person use `targetSource: "roster"` and `targetIdentifier` (Account ID) instead of `targetId`. Responses report `mappingsRemoved` and `classesCancelled`.

## Data storage

- Login accounts: `students` / `educators` in PostgreSQL (bcrypt passwords) or `crablearn-data.json` for legacy local accounts.
- Roster directory overrides: `roster_profiles` keyed by `(role, identifier)`.
- Roster display names: `account_entries.student_name` / `teacher_name`.

## API

`POST /api/admin/users/update`

Admin/supervisor authorization is required (`adminIdentifier`, `adminPassword`).

Login account payload:

```json
{
  "targetRole": "teacher",
  "targetSource": "local",
  "targetId": 2,
  "fullName": "Educator Name",
  "phone": "9876543210",
  "email": "educator@example.com",
  "qualification": "M.Ed",
  "specialization": "English",
  "newPassword": "optional-new-password",
  "confirmPassword": "optional-new-password"
}
```

`targetRole` is `student` or `teacher` (`educator` accepted). `targetSource` is `postgres` or `local`. Omit the password fields to leave the password unchanged. Mismatched/missing/short passwords return `400` before any profile changes. Responses include `{ ok, message, user, mirrored, mirror_warning, passwordUpdated }`.

Roster-only payload:

```json
{
  "targetRole": "teacher",
  "targetSource": "roster",
  "targetIdentifier": "CLT-001",
  "fullName": "Roster Educator",
  "phone": "9000000000",
  "email": "roster@example.com",
  "qualification": "B.Ed",
  "specialization": "Mathematics"
}
```

Only full name is required for roster records; the other fields are optional. The response reports `does not create a login account`.

## Login page cleanup

`/educator-login` and `/join-student` now redirect to the single clean `/Teacher portal` and `/Student portal` login screens. The old duplicate marketing/login layouts, duplicate brand rows, "secure access" badge and login tabs are no longer shown. Both pages now include:

- A focused sign-in card with only the required fields
- **Forgot password?** with **New password + Confirm Password**
- Real **Continue with Google** (when Firebase is configured)
- **Create new account** with full name, email, phone, qualification/specialization (educators), password, and **Confirm Password**
- Client and server validation for matching passwords; new registrations are created as pending for admin/supervisor approval

Legacy links on the home page now point to these canonical login portals.
