import crypto from "crypto";

const TOKEN_VERSION = 1;
const DEFAULT_TTL_SECONDS = 4 * 60 * 60;
const LOCAL_DEV_SECRET = "crablearn-local-junnu-room-token";

function getRoomTokenSecret() {
  const configured = String(
    process.env.JUNNU_TOKEN_SECRET
    || process.env.CRON_SECRET
    || process.env.LIVEKIT_API_SECRET
    || ""
  ).trim();
  if (configured) {
    return configured;
  }
  if (!process.env.VERCEL) {
    return LOCAL_DEV_SECRET;
  }
  return "";
}

function signPayload(encodedPayload, secret) {
  return crypto
    .createHmac("sha256", secret)
    .update(encodedPayload)
    .digest("base64url");
}

export function createJunnuRoomToken({ actor, roomId, ttlSeconds = DEFAULT_TTL_SECONDS }) {
  const secret = getRoomTokenSecret();
  if (!secret || !actor?.id || !roomId) {
    return null;
  }
  const now = Math.floor(Date.now() / 1000);
  const ttl = Math.max(60, Math.min(24 * 60 * 60, Number(ttlSeconds) || DEFAULT_TTL_SECONDS));
  const payload = {
    v: TOKEN_VERSION,
    sub: String(actor.id),
    role: String(actor.role || "").trim().toLowerCase(),
    name: String(actor.full_name || actor.name || "Junnu user"),
    phone: String(actor.phone || "").trim(),
    email: String(actor.email || "").trim().toLowerCase(),
    source: String(actor.accountSource || "").trim().toLowerCase(),
    room: String(roomId),
    iat: now,
    exp: now + ttl
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signature = signPayload(encodedPayload, secret);
  return {
    token: `${encodedPayload}.${signature}`,
    expiresAt: payload.exp
  };
}

export function verifyJunnuRoomToken(token, roomId) {
  const secret = getRoomTokenSecret();
  if (!secret || !token || !roomId) {
    return null;
  }
  const parts = String(token).split(".");
  if (parts.length !== 2) {
    return null;
  }
  const [encodedPayload, providedSignature] = parts;
  const expectedSignature = signPayload(encodedPayload, secret);
  const expectedBuffer = Buffer.from(expectedSignature, "base64url");
  const providedBuffer = Buffer.from(providedSignature, "base64url");
  if (expectedBuffer.length !== providedBuffer.length || !crypto.timingSafeEqual(expectedBuffer, providedBuffer)) {
    return null;
  }
  let payload;
  try {
    payload = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8"));
  } catch (_error) {
    return null;
  }
  if (!payload || payload.v !== TOKEN_VERSION) {
    return null;
  }
  if (String(payload.room) !== String(roomId)) {
    return null;
  }
  const exp = Number(payload.exp);
  if (!Number.isFinite(exp) || exp <= Math.floor(Date.now() / 1000)) {
    return null;
  }
  const numericId = Number(payload.sub);
  return {
    id: Number.isFinite(numericId) ? numericId : payload.sub,
    role: String(payload.role || ""),
    full_name: String(payload.name || "Junnu user"),
    name: String(payload.name || "Junnu user"),
    phone: String(payload.phone || ""),
    email: String(payload.email || ""),
    accountSource: String(payload.source || ""),
    roomId: String(roomId),
    viaRoomToken: true
  };
}
