import crypto from "node:crypto";

const LOCAL_DEV_SECRET = "crablearn-local-password-otp-development-secret";

function otpSecret(env = process.env) {
  const configured = String(
    env.PASSWORD_OTP_SECRET ||
    env.PUSH_SESSION_SECRET ||
    env.CRON_SECRET ||
    ""
  ).trim();
  if (configured) {
    return configured;
  }
  return env.VERCEL ? "" : LOCAL_DEV_SECRET;
}

export function generatePasswordOtp() {
  return String(crypto.randomInt(100000, 1000000));
}

export function hashPasswordOtp(otp, env = process.env) {
  const secret = otpSecret(env);
  if (secret) {
    return crypto.createHmac("sha256", secret).update(String(otp)).digest("hex");
  }
  // This fallback is only reachable if a production deployment is missing every
  // server secret. It still avoids storing the plain OTP in the request file.
  return crypto.createHash("sha256").update(String(otp)).digest("hex");
}

export function normalizeOtpInput(value) {
  return String(value || "").replace(/\s+/g, "").slice(0, 12);
}

export function passwordOtpTtlMinutes(env = process.env) {
  const value = Number(env.PASSWORD_OTP_TTL_MINUTES || 10);
  if (!Number.isFinite(value)) {
    return 10;
  }
  return Math.min(Math.max(Math.round(value), 1), 60);
}

export function passwordOtpMaxAttempts(env = process.env) {
  const value = Number(env.PASSWORD_OTP_MAX_ATTEMPTS || 5);
  if (!Number.isFinite(value)) {
    return 5;
  }
  return Math.min(Math.max(Math.round(value), 1), 10);
}
