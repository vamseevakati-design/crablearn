# Zero-cost authentication: email OTP, Google Sign-In, and authenticator app

This project no longer sends password OTPs by SMS. The password-change flow uses **email OTP**, and signed-in students/educators can additionally protect password sign-in with a free **authenticator app**. **Google Sign-In** is available as a passwordless login option. None of these require a paid SMS gateway.

## 1. Email OTP for password-change requests

Flow:

1. A student or educator opens **Forgot password / Change password** on the login screen and submits their username/phone and a new password.
2. The server resolves the account in PostgreSQL first and then in the local account store. Only approved student/educator accounts with a valid registered **email** can request a change.
3. The server generates a 6-digit OTP, emails it to the registered email address, and only then stores the request as **pending**. No plaintext OTP or new password is stored.
4. Admins and supervisors see the pending request in **Admin dashboard → Requests → Passwords**. The row shows the registered email, role, delivery status (`OTP sent via email`), and code expiry.
5. Approving does **not** change the password; it only lets the user finish. The user then enters the emailed OTP plus the new password.
6. The server checks approval, code expiry, attempt count and OTP hash, then updates the password in the account's own store (PostgreSQL bcrypt hash or legacy local account).
7. A denied request invalidates its OTP. The user can request a new code with **Resend OTP** (5 sends per request per 15 minutes; 10-minute code expiry; 5 wrong attempts). New request IDs are random UUIDs.

The request flow is rate-limited (5 OTP starts per account per 15 minutes, 20 per IP per 15 minutes, 5 resends per request per 15 minutes). A successful, admin-approved email-OTP password reset also clears any existing authenticator enrollment, so a user who lost their phone/app can recover and set up a new authenticator afterwards.

### Email delivery setup (required)

Pick **one** free email route and add these variables to Vercel Production (and local `.env` if testing delivery):

**Option A — Resend (free tier, HTTP API)**

| Variable | Example |
| --- | --- |
| `EMAIL_PROVIDER` | `resend` |
| `RESEND_API_KEY` | `re_...` from Resend |
| `EMAIL_FROM` | `CrabLearn <no-reply@your-verified-domain>` |

Verify the sending domain in Resend. For a quick test, `onboarding@resend.dev` can be used as `EMAIL_FROM` but it only delivers to the Resend account owner's address.

**Option B — Gmail SMTP with a Google App Password (free)**

1. Enable 2-Step Verification on the Google account.
2. Create an App Password (Google Account → Security → App passwords).
3. Add:

| Variable | Value |
| --- | --- |
| `EMAIL_PROVIDER` | `smtp` |
| `SMTP_HOST` | `smtp.gmail.com` |
| `SMTP_PORT` | `465` |
| `SMTP_SECURE` | `true` |
| `SMTP_USER` | full Gmail address |
| `SMTP_PASS` | the 16-character Google App Password (not the normal password) |
| `EMAIL_FROM` | `CrabLearn <your-gmail-address>` |

Use a dedicated mailbox, not a personal inbox, where possible. Gmail has daily sending limits suitable for a small coaching centre; Resend's free tier is a good option if email volume grows.

If no email provider is configured, `POST /api/auth/change-password` returns `503 EMAIL_NOT_CONFIGURED` and creates **no** fake pending request. The UI shows an honest error instead of claiming a code was sent.

Other optional settings: `PASSWORD_OTP_TTL_MINUTES` (default 10), `PASSWORD_OTP_MAX_ATTEMPTS` (default 5), `PASSWORD_OTP_SECRET` (falls back to `PUSH_SESSION_SECRET` / `CRON_SECRET`).

**Important:** every account that uses email-OTP recovery needs a registered email. Admins can add/update it from **People → edit account**; accounts without an email receive a clear `EMAIL_REQUIRED` message and can still use Google Sign-In or, once enrolled, an authenticator app.

## 2. Google Sign-In

The login screen shows **Continue with Google** when Firebase web settings are present. It reuses the existing Firebase project and the existing server-side `FIREBASE_SERVICE_ACCOUNT_JSON_BASE64`; no new environment variables are required.

### Firebase setup (one-time, free)

1. Firebase Console → Authentication → Sign-in method → **Google** → Enable; choose a support email.
2. Authentication → Settings → Authorized domains: add `www.crablearn.co.in`, `crablearn.co.in` (and `localhost` for local testing if needed). `*.vercel.app` preview domains need to be added if you use Google sign-in there.
3. Vercel Production already has the `VITE_FIREBASE_*` web config and Firebase Admin service account. No new keys are needed.
4. Redeploy after any `VITE_*` change (Vite bakes those in at build time).

Server flow: `POST /api/auth/google` receives a Firebase ID token, verifies it through Firebase Admin, requires `firebase.sign_in_provider === "google.com"` and a verified email, then matches that email to an **existing approved** student/educator account (PostgreSQL first, then the legacy local store, restricted to the login role). It never auto-creates accounts. Unknown/unapproved accounts get a clear message. The response uses the same session payload as password login; session tokens include account source and email so the Security page works for Google sessions too.

Google Sign-In is an alternative primary sign-in method: it does not require a password and is not blocked by authenticator 2FA. Students can schedule classes with a Google session via a bearer session token (no password stored in the browser).

## 3. Authenticator-app verification (TOTP)

Free, no SMS/email and no external service. Uses RFC 6238 TOTP (SHA-1, 6 digits, 30-second step, one-step clock skew) and AES-256-GCM encrypted secrets stored in PostgreSQL table `account_totp` (created automatically on first use).

Enrollment/management is in **Classes/History workspace → Security tab** for signed-in students and educators:

- **Set up authenticator app** → server returns a QR code and a manual base32 setup key; scan with Google Authenticator, Microsoft Authenticator, or Authy; enter the 6-digit code to confirm.
- Once enabled, password sign-in returns `401 TOTP_REQUIRED`; the login form reveals an **Authenticator code** field, and the user must enter the current 6-digit code to finish. Wrong codes return `TOTP_INVALID`.
- **Turn off authenticator app** requires a current code.
- Google Sign-In remains available as a separate login option.
- If the user loses the authenticator: a supervisor-approved email-OTP password reset clears the authenticator enrollment (see above); they can then sign in with the new password and enroll a new authenticator. Google Sign-In can also be used if the account email matches.
- Secrets are encrypted with `TOTP_ENCRYPTION_KEY`, falling back to `PUSH_TOKEN_ENCRYPTION_KEY`, then `PUSH_SESSION_SECRET` / `CRON_SECRET` (all already present in production). Changing that key invalidates existing enrollments.
- Security endpoints authenticate with the signed-in session bearer token (`Authorization: Bearer <sessionToken>`), which now includes the account's verified `accountSource`, `email`, and `loginProvider`. Old session tokens from before this change must sign in again once.

### API summary

- `POST /api/auth/login` — existing email/phone + password; add `totpCode` when the account has an authenticator enabled.
- `POST /api/auth/google` — `{ credential, role }` where `credential` is a Firebase Google ID token.
- `POST /api/auth/change-password` — `{ identifier, newPassword, role }` → `202` with `requestId` and masked email hint.
- `POST /api/auth/change-password/resend` — `{ requestId }` → new OTP email.
- `POST /api/auth/change-password/complete` — `{ requestId, otp, newPassword }` after admin approval.
- `POST /api/admin/password-change-requests/:id/approved|denied` — privileged review; approval no longer applies the password.
- `GET /api/auth/security` — authenticator status for the signed-in student/educator.
- `POST /api/auth/totp/setup/start`, `POST /api/auth/totp/setup/confirm`, `POST /api/auth/totp/disable` — enrollment management with bearer session.

## Verification

- `tests/email-provider.test.mjs` — Resend and SMTP payloads, failures, not-configured behavior, masking.
- `tests/password-reset.test.mjs` — pending approval, email OTP, resend/invalidation, denial, wrong-attempt lockout, legacy local and PostgreSQL password updates.
- `tests/zero-cost-auth.test.mjs` — session claims, security endpoints, QR enrollment, bad-code rejection, TOTP login challenge and disable, Google token provider/email verification/account matching.
- SMS is no longer used; Twilio/Fast2SMS adapters were removed.
