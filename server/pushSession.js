import crypto from "crypto";

const TOKEN_ISSUER = "crablearn";
const TOKEN_AUDIENCE = "crablearn-push";
const SESSION_ROLES = new Set(["student", "teacher", "admin", "supervisor", "engineer", "accounts"]);
let ephemeralSecret = "";
let warnedEphemeral = false;

function base64url(value) {
  return Buffer.from(value).toString("base64url");
}

function parseJsonBase64url(value) {
  return JSON.parse(Buffer.from(String(value || ""), "base64url").toString("utf8"));
}

function sessionSecret() {
  const configured = String(
    process.env.PUSH_SESSION_SECRET ||
    process.env.SESSION_SECRET ||
    process.env.JUNNU_TOKEN_SECRET ||
    process.env.CRON_SECRET ||
    ""
  ).trim();
  if (configured) {
    return configured;
  }
  if (!ephemeralSecret) {
    ephemeralSecret = crypto.randomBytes(32).toString("hex");
  }
  if (!warnedEphemeral) {
    warnedEphemeral = true;
    console.warn("[push] No PUSH_SESSION_SECRET is configured; using an ephemeral signing secret. Sessions will not survive a server restart.");
  }
  return ephemeralSecret;
}

function normalizeRole(role) {
  const normalized = String(role || "").trim().toLowerCase();
  return SESSION_ROLES.has(normalized) ? normalized : "student";
}

function sign(value, secret = sessionSecret()) {
  return crypto.createHmac("sha256", secret).update(value).digest("base64url");
}

export function issuePushSessionToken(actor, options = {}) {
  const id = Number(actor?.id ?? actor?.user_id);
  if (!Number.isFinite(id) || id <= 0) {
    throw new Error("PUSH_SESSION_INVALID_ACTOR");
  }
  const now = Math.floor(Date.now() / 1000);
  const ttlSeconds = Math.max(60, Number(options.ttlSeconds || process.env.PUSH_SESSION_TTL_SECONDS || 86400));
  const requestedSource = String(options.accountSource || actor?.accountSource || "").trim().toLowerCase();
  const accountSource = ["postgres", "local"].includes(requestedSource) ? requestedSource : "";
  const email = String(options.email || actor?.email || "").trim().toLowerCase().slice(0, 254);
  const requestedProvider = String(options.loginProvider || actor?.loginProvider || "").trim().toLowerCase();
  const loginProvider = ["password", "google"].includes(requestedProvider) ? requestedProvider : "";
  const header = { alg: "HS256", typ: "JWT" };
  const payload = {
    sub: String(id),
    role: normalizeRole(actor?.role),
    name: String(actor?.full_name || actor?.name || "").trim().slice(0, 160),
    ...(accountSource ? { accountSource } : {}),
    ...(email ? { email } : {}),
    ...(loginProvider ? { loginProvider } : {}),
    iss: TOKEN_ISSUER,
    aud: TOKEN_AUDIENCE,
    iat: now,
    exp: now + ttlSeconds
  };
  const unsigned = `${base64url(JSON.stringify(header))}.${base64url(JSON.stringify(payload))}`;
  return `${unsigned}.${sign(unsigned)}`;
}

export function verifyPushSessionToken(token) {
  const raw = String(token || "").trim();
  const parts = raw.split(".");
  if (parts.length !== 3) {
    return null;
  }
  const [headerPart, payloadPart, signaturePart] = parts;
  let header;
  let payload;
  try {
    header = parseJsonBase64url(headerPart);
    payload = parseJsonBase64url(payloadPart);
  } catch (_error) {
    return null;
  }
  if (header?.alg !== "HS256" || header?.typ !== "JWT") {
    return null;
  }
  if (payload?.iss !== TOKEN_ISSUER || payload?.aud !== TOKEN_AUDIENCE) {
    return null;
  }
  const expected = Buffer.from(sign(`${headerPart}.${payloadPart}`));
  const actual = Buffer.from(String(signaturePart || ""));
  if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
    return null;
  }
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(Number(payload.exp)) || Number(payload.exp) <= now) {
    return null;
  }
  const id = Number(payload.sub);
  if (!Number.isFinite(id) || id <= 0) {
    return null;
  }
  return {
    id,
    user_id: id,
    role: normalizeRole(payload.role),
    full_name: String(payload.name || ""),
    accountSource: ["postgres", "local"].includes(payload.accountSource) ? payload.accountSource : null,
    email: String(payload.email || "").trim().toLowerCase(),
    loginProvider: ["password", "google"].includes(payload.loginProvider) ? payload.loginProvider : null,
    auth_provider: "crablearn-session"
  };
}

export function getAuthorizationBearer(req) {
  const header = String(req?.headers?.authorization || "").trim();
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : "";
}
