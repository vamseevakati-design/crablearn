import crypto from "node:crypto";
import QRCode from "qrcode";

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const TOTP_ISSUER = "CrabLearn";
const TOTP_PERIOD_SECONDS = 30;
const TOTP_DIGITS = 6;

export function base32Encode(buffer) {
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

export function base32Decode(input) {
  const normalized = String(input || "").toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0;
  let value = 0;
  const bytes = [];
  for (const char of normalized) {
    const index = BASE32_ALPHABET.indexOf(char);
    if (index < 0) {
      continue;
    }
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function generateTotpSecret(bytes = 20) {
  return base32Encode(crypto.randomBytes(bytes));
}

export function normalizeTotpCode(value) {
  return String(value || "").replace(/[\s-]/g, "");
}

export function buildTotpUri({ secret, accountName, issuer = TOTP_ISSUER }) {
  const label = `${issuer}:${String(accountName || "account").trim()}`;
  const params = new URLSearchParams({
    secret: String(secret || "").toUpperCase(),
    issuer,
    algorithm: "SHA1",
    digits: String(TOTP_DIGITS),
    period: String(TOTP_PERIOD_SECONDS)
  });
  return `otpauth://totp/${encodeURIComponent(label)}?${params.toString()}`;
}

function hotpAtStep(secret, step) {
  const counter = Buffer.alloc(8);
  counter.writeUInt32BE(Math.floor(step / 0x100000000), 0);
  counter.writeUInt32BE(step >>> 0, 4);
  const digest = crypto.createHmac("sha1", base32Decode(secret)).update(counter).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary = (
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff)
  );
  return String(binary % 10 ** TOTP_DIGITS).padStart(TOTP_DIGITS, "0");
}

export function generateTotpCode(secret, { timestamp = Date.now() } = {}) {
  const step = Math.floor(timestamp / 1000 / TOTP_PERIOD_SECONDS);
  return hotpAtStep(secret, step);
}

export function verifyTotpCode(secret, code, { timestamp = Date.now(), window = 1 } = {}) {
  const normalizedCode = normalizeTotpCode(code);
  if (!/^\d{6}$/.test(normalizedCode) || !secret) {
    return { valid: false, step: null };
  }
  const currentStep = Math.floor(timestamp / 1000 / TOTP_PERIOD_SECONDS);
  const expectedBuffer = Buffer.from(normalizedCode);
  for (let offset = -window; offset <= window; offset += 1) {
    const step = currentStep + offset;
    if (step < 0) {
      continue;
    }
    const candidate = Buffer.from(hotpAtStep(secret, step));
    if (candidate.length === expectedBuffer.length && crypto.timingSafeEqual(candidate, expectedBuffer)) {
      return { valid: true, step };
    }
  }
  return { valid: false, step: null };
}

function encryptionKey(env = process.env) {
  const configured = String(
    env.TOTP_ENCRYPTION_KEY ||
    env.PUSH_TOKEN_ENCRYPTION_KEY ||
    env.PUSH_SESSION_SECRET ||
    env.CRON_SECRET ||
    ""
  ).trim();
  if (!configured) {
    return null;
  }
  return crypto.createHash("sha256").update(configured).digest();
}

export function encryptTotpSecret(secret, env = process.env) {
  const key = encryptionKey(env);
  if (!key) {
    const error = new Error("TOTP encryption is not configured.");
    error.code = "TOTP_ENCRYPTION_NOT_CONFIGURED";
    throw error;
  }
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(String(secret), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1.${iv.toString("base64url")}.${tag.toString("base64url")}.${encrypted.toString("base64url")}`;
}

export function decryptTotpSecret(payload, env = process.env) {
  const key = encryptionKey(env);
  if (!key) {
    const error = new Error("TOTP encryption is not configured.");
    error.code = "TOTP_ENCRYPTION_NOT_CONFIGURED";
    throw error;
  }
  const parts = String(payload || "").split(".");
  if (parts.length !== 4 || parts[0] !== "v1") {
    throw new Error("Invalid encrypted authenticator secret.");
  }
  const authTag = Buffer.from(parts[2], "base64url");
  const iv = Buffer.from(parts[1], "base64url");
  const encrypted = Buffer.from(parts[3], "base64url");
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
}

export async function buildTotpQrDataUrl(otpauthUri) {
  return QRCode.toDataURL(String(otpauthUri), {
    errorCorrectionLevel: "M",
    margin: 1,
    width: 220
  });
}
