import { listRegisteredAccounts } from "./authDb.js";
import { listStudents } from "./db.js";
import { normalizePushRole } from "./pushValidation.js";

let directoryPromise = null;
let directoryLoadedAt = 0;
const DIRECTORY_TTL_MS = 30_000;

function normalizeAccount(account) {
  if (!account) return null;
  const id = Number(account.id ?? account.student_id ?? account.educator_id);
  const role = normalizePushRole(account.role);
  if (!Number.isFinite(id) || id <= 0 || !role) {
    return null;
  }
  return {
    id,
    role,
    full_name: String(account.full_name || account.name || "").trim(),
    email: account.email || null,
    phone: account.phone || null,
    status: String(account.status || "approved").trim().toLowerCase()
  };
}

export async function loadPushRecipientDirectory({ fresh = false } = {}) {
  if (!fresh && directoryPromise && Date.now() - directoryLoadedAt < DIRECTORY_TTL_MS) {
    return directoryPromise;
  }
  directoryPromise = (async () => {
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
    const combined = [];
    const seen = new Set();
    for (const account of [...dbAccounts, ...localAccounts]) {
      const normalized = normalizeAccount(account);
      if (!normalized) continue;
      const key = `${normalized.role}:${normalized.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      combined.push(normalized);
    }
    return combined;
  })().catch((error) => {
    directoryPromise = null;
    throw error;
  });
  directoryLoadedAt = Date.now();
  return directoryPromise;
}

export async function resolvePushRecipient({ userId, userRole }) {
  const id = Number(userId);
  const role = normalizePushRole(userRole);
  if (!Number.isFinite(id) || id <= 0 || !role) {
    return null;
  }
  const directory = await loadPushRecipientDirectory();
  return directory.find((account) => account.id === id && account.role === role) || null;
}

export async function resolvePushRecipients(recipients = []) {
  const directory = await loadPushRecipientDirectory();
  return recipients
    .map((recipient) => {
      const id = Number(recipient?.id ?? recipient?.user_id ?? recipient?.userId);
      const role = normalizePushRole(recipient?.role ?? recipient?.user_role ?? recipient?.userRole);
      return directory.find((account) => account.id === id && account.role === role) || null;
    })
    .filter(Boolean);
}

export async function listPushRecipientDirectory({ role = "" } = {}) {
  const directory = await loadPushRecipientDirectory();
  const normalizedRole = normalizePushRole(role);
  return directory
    .filter((account) => !normalizedRole || account.role === normalizedRole)
    .map((account) => ({
      id: account.id,
      role: account.role,
      full_name: account.full_name,
      status: account.status
    }));
}

export function resetPushRecipientDirectoryForTests() {
  directoryPromise = null;
  directoryLoadedAt = 0;
}
