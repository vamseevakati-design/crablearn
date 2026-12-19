import { listRegisteredAccounts } from "./authDb.js";
import { listStudents } from "./db.js";
import { getAuthorizationBearer, verifyPushSessionToken } from "./pushSession.js";

const PRIVILEGED_ROLES = new Set(["admin", "supervisor"]);
const SUPABASE_ROLES = new Set(["student", "teacher", "admin", "supervisor", "engineer", "accounts"]);

function normalizePhone(value) {
  return String(value || "").replace(/\D/g, "");
}

function phonesMatch(left, right) {
  const leftDigits = normalizePhone(left);
  const rightDigits = normalizePhone(right);
  if (!leftDigits || !rightDigits) {
    return false;
  }
  return leftDigits === rightDigits ||
    (leftDigits.length >= 10 && rightDigits.length >= 10 && leftDigits.slice(-10) === rightDigits.slice(-10));
}

function normalizeEmail(value) {
  return String(value || "").trim().toLowerCase();
}

function supabaseEnv(env = process.env) {
  return {
    url: String(
      env.SUPABASE_URL ||
      env.NEXT_PUBLIC_SUPABASE_URL ||
      env.VITE_SUPABASE_URL ||
      ""
    ).trim().replace(/\/+$/, ""),
    key: String(
      env.SUPABASE_ANON_KEY ||
      env.SUPABASE_PUBLISHABLE_KEY ||
      env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      env.VITE_SUPABASE_PUBLISHABLE_KEY ||
      ""
    ).trim()
  };
}

export function isSupabaseTokenVerificationConfigured(env = process.env) {
  const { url, key } = supabaseEnv(env);
  return Boolean(url && key);
}

function preferredSupabaseRole(user) {
  const appRole = String(user?.app_metadata?.crablearn_role || user?.app_metadata?.role || "").trim().toLowerCase();
  // Only admin-controlled app_metadata may select a local role. User-editable
  // metadata is not trusted for privilege mapping.
  if (SUPABASE_ROLES.has(appRole)) {
    return appRole;
  }
  return "";
}

export function findPushAccountForSupabaseUser(user, accounts = []) {
  if (!user || !Array.isArray(accounts)) {
    return null;
  }
  const email = normalizeEmail(user.email);
  const phone = normalizePhone(user.phone);
  if (!email && !phone) {
    return null;
  }
  const preferredRole = preferredSupabaseRole(user);
  const matches = accounts.filter((account) => {
    if (!account) return false;
    if (preferredRole && String(account.role || "").toLowerCase() !== preferredRole) {
      return false;
    }
    const accountEmail = normalizeEmail(account.email);
    return (email && accountEmail && email === accountEmail) ||
      phonesMatch(phone, account.phone);
  });
  if (!matches.length) {
    return null;
  }
  // Student and educator IDs can overlap. Prefer a role-qualified match;
  // without role metadata, resolve only when there is a single unambiguous match.
  if (!preferredRole) {
    const uniqueIdentities = new Set(matches.map((account) => `${String(account.role).toLowerCase()}:${account.id}`));
    if (uniqueIdentities.size > 1) {
      return null;
    }
  }
  const account = matches[0];
  const role = String(account.role || "").trim().toLowerCase();
  if (!SUPABASE_ROLES.has(role) || !account.id) {
    return null;
  }
  return {
    id: Number(account.id),
    user_id: Number(account.id),
    role,
    full_name: String(account.full_name || account.name || "").trim(),
    email: account.email || null,
    phone: account.phone || null,
    auth_provider: "supabase"
  };
}

async function loadPushAccounts() {
  let dbAccounts = [];
  try {
    dbAccounts = await listRegisteredAccounts();
  } catch (_error) {
    dbAccounts = [];
  }
  let localAccounts = [];
  try {
    localAccounts = listStudents();
  } catch (_error) {
    localAccounts = [];
  }
  const combined = [...localAccounts, ...dbAccounts];
  return combined.filter((account, index) => (
    account &&
    combined.findIndex((item) => (
      item &&
      String(item.role || "").toLowerCase() === String(account.role || "").toLowerCase() &&
      Number(item.id) === Number(account.id)
    )) === index
  ));
}

export async function resolveSupabasePushActor(token, options = {}) {
  const env = options.env || process.env;
  const { url, key } = supabaseEnv(env);
  if (!url || !key || !String(token || "").trim()) {
    return null;
  }
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  if (typeof fetchImpl !== "function") {
    return null;
  }
  try {
    const response = await fetchImpl(`${url}/auth/v1/user`, {
      method: "GET",
      headers: {
        apikey: key,
        Authorization: `Bearer ${token}`,
        Accept: "application/json"
      },
      signal: typeof AbortSignal !== "undefined" && AbortSignal.timeout
        ? AbortSignal.timeout(Number(options.timeoutMs || 5000))
        : undefined
    });
    if (!response?.ok) {
      return null;
    }
    const payload = await response.json();
    const user = payload?.user || payload;
    if (!user?.id) {
      return null;
    }
    const accounts = options.accounts || await loadPushAccounts();
    return findPushAccountForSupabaseUser(user, accounts);
  } catch (_error) {
    return null;
  }
}

export async function authenticatePushActor(req, options = {}) {
  const token = getAuthorizationBearer(req);
  if (!token) {
    return null;
  }
  const appActor = verifyPushSessionToken(token);
  if (appActor) {
    return appActor;
  }
  // Avoid an outbound Supabase call for random/corrupt bearer values. Supabase
  // access tokens always carry an issuer; app tokens were already checked.
  if (!looksLikeSupabaseAccessToken(token)) {
    return null;
  }
  return resolveSupabasePushActor(token, options);
}

function looksLikeSupabaseAccessToken(token) {
  const parts = String(token || "").split(".");
  if (parts.length !== 3) {
    return false;
  }
  try {
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    const issuer = String(payload?.iss || "");
    return /supabase/i.test(issuer) || issuer.includes("/auth/v1");
  } catch (_error) {
    return false;
  }
}

export async function requirePushAuth(req, res, next) {
  const actor = await authenticatePushActor(req);
  if (!actor) {
    return res.status(401).json({
      ok: false,
      code: "PUSH_AUTH_REQUIRED",
      message: "Push notification access requires a valid CrabLearn session."
    });
  }
  req.pushActor = actor;
  return next();
}

export function isPrivilegedPushActor(actor) {
  return PRIVILEGED_ROLES.has(String(actor?.role || "").toLowerCase());
}

export function requirePushAdmin(req, res, next) {
  if (!req.pushActor) {
    return res.status(401).json({ ok: false, code: "PUSH_AUTH_REQUIRED", message: "Authentication is required." });
  }
  if (!isPrivilegedPushActor(req.pushActor)) {
    return res.status(403).json({
      ok: false,
      code: "PUSH_ADMIN_REQUIRED",
      message: "Administrator or supervisor access is required."
    });
  }
  return next();
}
