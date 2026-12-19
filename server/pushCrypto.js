import crypto from "crypto";

const TOKEN_CIPHER_VERSION = "v1";
let warnedAboutDerivedKey = false;

function base64url(buffer) {
  return Buffer.from(buffer).toString("base64url");
}

function fromBase64url(value) {
  return Buffer.from(String(value || ""), "base64url");
}

export function sha256Hex(value) {
  return crypto.createHash("sha256").update(String(value || ""), "utf8").digest("hex");
}

export function hashPushToken(token) {
  return sha256Hex(String(token || "").trim());
}

function tokenKeyMaterial() {
  const configured = String(process.env.PUSH_TOKEN_ENCRYPTION_KEY || "").trim();
  if (configured) {
    return `${configured}`;
  }
  const sessionSecret = String(
    process.env.PUSH_SESSION_SECRET ||
    process.env.SESSION_SECRET ||
    process.env.JUNNU_TOKEN_SECRET ||
    process.env.CRON_SECRET ||
    ""
  ).trim();
  if (sessionSecret) {
    if (!warnedAboutDerivedKey) {
      warnedAboutDerivedKey = true;
      console.warn("[push] PUSH_TOKEN_ENCRYPTION_KEY is not set; deriving a token key from the server secret. Set a dedicated 32-byte key in production.");
    }
    return `derived:${sessionSecret}`;
  }
  if (!warnedAboutDerivedKey) {
    warnedAboutDerivedKey = true;
    console.warn("[push] No push encryption secret is configured; generating an ephemeral key. Encrypted tokens will not survive a server restart.");
  }
  if (!globalThis.__crablearnEphemeralPushKey) {
    globalThis.__crablearnEphemeralPushKey = crypto.randomBytes(32).toString("hex");
  }
  return `ephemeral:${globalThis.__crablearnEphemeralPushKey}`;
}

function encryptionKey() {
  // HKDF-like domain separation; supports base64, hex, or arbitrary passphrases.
  return crypto.createHash("sha256").update(`crablearn-push-token:${tokenKeyMaterial()}`).digest();
}

export function encryptPushToken(token) {
  const plain = String(token || "").trim();
  if (!plain) {
    throw new Error("PUSH_TOKEN_REQUIRED");
  }
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", encryptionKey(), iv);
  cipher.setAAD(Buffer.from("crablearn-push-device-token"));
  const ciphertext = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [
    TOKEN_CIPHER_VERSION,
    base64url(iv),
    base64url(tag),
    base64url(ciphertext)
  ].join(".");
}

export function decryptPushToken(encrypted) {
  const raw = String(encrypted || "").trim();
  const parts = raw.split(".");
  if (parts.length !== 4 || parts[0] !== TOKEN_CIPHER_VERSION) {
    throw new Error("PUSH_TOKEN_DECRYPT_FAILED");
  }
  try {
    const decipher = crypto.createDecipheriv("aes-256-gcm", encryptionKey(), fromBase64url(parts[1]));
    decipher.setAAD(Buffer.from("crablearn-push-device-token"));
    decipher.setAuthTag(fromBase64url(parts[2]));
    return Buffer.concat([decipher.update(fromBase64url(parts[3])), decipher.final()]).toString("utf8");
  } catch (_error) {
    throw new Error("PUSH_TOKEN_DECRYPT_FAILED");
  }
}

export function isEncryptedPushToken(value) {
  return /^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(String(value || ""));
}
