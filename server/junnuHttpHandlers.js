import { authenticateAccount, isAuthDbConfigured } from "./authDb.js";
import { authenticateStudent, ensurePrivilegedAccounts, getDb, markSessionStartedByRoom } from "./db.js";
import {
  isAllowedJunnuRoomActor,
  junnuJoin,
  junnuLeave,
  junnuPoll,
  junnuSignal
} from "./junnu.js";
import {
  directJunnuJoin,
  directJunnuLeave,
  directJunnuPoll,
  directJunnuSignal
} from "./junnuDirectDb.js";
import { createJunnuRoomToken, verifyJunnuRoomToken } from "./junnuRoomToken.js";

const MAX_BODY_BYTES = 8 * 1024 * 1024;
const ROOM_FORBIDDEN_MESSAGE = "This Junnu room is only visible to the mapped educator, student, and admin.";
let localDataPromise = null;

function ensureJunnuLocalData() {
  if (!localDataPromise) {
    localDataPromise = (async () => {
      await getDb();
      ensurePrivilegedAccounts();
    })().catch((error) => {
      localDataPromise = null;
      throw error;
    });
  }
  return localDataPromise;
}

function shouldUseDirectJunnuDb(roomId) {
  return Boolean(String(roomId || "").trim()) && isAuthDbConfigured();
}

function sendJson(res, status, payload) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("X-Crablearn-Junnu-Api", "vercel-v1");
  res.statusCode = status;
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req, res) {
  if (req.body && typeof req.body === "object") {
    return req.body;
  }
  let raw = "";
  let size = 0;
  try {
    await new Promise((resolve, reject) => {
      req.on("data", (chunk) => {
        size += chunk.length;
        if (size > MAX_BODY_BYTES) {
          const error = new Error("BODY_TOO_LARGE");
          error.code = "BODY_TOO_LARGE";
          reject(error);
          return;
        }
        raw += chunk;
      });
      req.on("end", resolve);
      req.on("error", reject);
    });
  } catch (error) {
    sendJson(res, error.code === "BODY_TOO_LARGE" ? 413 : 400, {
      ok: false,
      message: "Invalid request body."
    });
    return null;
  }
  if (!raw.trim()) {
    return {};
  }
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("INVALID_OBJECT");
    }
    return parsed;
  } catch (_error) {
    sendJson(res, 400, { ok: false, message: "Invalid request body." });
    return null;
  }
}

async function requireJunnuActor(body, res) {
  const roomToken = String(body?.roomToken || "").trim();
  const tokenRoomId = String(body?.roomId || "").trim();
  if (roomToken && tokenRoomId) {
    const tokenActor = verifyJunnuRoomToken(roomToken, tokenRoomId);
    if (tokenActor) {
      return tokenActor;
    }
  }
  const loginId = String(body?.phone || body?.identifier || "").trim();
  const password = String(body?.password || "");
  if (!loginId || !password) {
    sendJson(res, 400, { ok: false, message: "Sign in is required to join Junnu." });
    return null;
  }
  const requestedRole = String(body?.role || "").trim().toLowerCase();
  let actor = null;
  if (["student", "teacher"].includes(requestedRole) && isAuthDbConfigured()) {
    try {
      actor = await authenticateAccount(loginId, password, requestedRole);
    } catch (error) {
      console.error("PostgreSQL authentication failed, falling back to local account store:", error.message);
    }
  }
  if (!actor) {
    actor = authenticateStudent(loginId, password);
  }
  if (!actor) {
    sendJson(res, 401, { ok: false, message: "Invalid login credentials." });
    return null;
  }
  return actor;
}

function junnuHttpHandler(handler) {
  return async (req, res) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    if (req.method === "OPTIONS") {
      res.statusCode = 204;
      res.end();
      return;
    }
    if (req.method !== "POST") {
      sendJson(res, 405, { ok: false, message: "Method not allowed." });
      return;
    }
    try {
      await ensureJunnuLocalData();
      await handler(req, res);
    } catch (error) {
      console.error("Junnu API request failed:", error.message);
      if (!res.headersSent) {
        sendJson(res, 500, { ok: false, message: "Junnu request failed." });
      }
    }
  };
}

async function handleJoin(req, res) {
  const body = await readJsonBody(req, res);
  if (!body) {
    return;
  }
  const actor = await requireJunnuActor(body, res);
  if (!actor) {
    return;
  }
  const roomId = String(body.roomId || "").trim();
  if (!isAllowedJunnuRoomActor(actor, roomId)) {
    sendJson(res, 403, { ok: false, message: ROOM_FORBIDDEN_MESSAGE });
    return;
  }
  try {
    let payload;
    if (shouldUseDirectJunnuDb(roomId)) {
      payload = await directJunnuJoin({
        roomId,
        peerId: body.peerId,
        name: body.name || actor.full_name
      });
    } else {
      markSessionStartedByRoom(roomId);
      payload = junnuJoin({
        roomId,
        peerId: body.peerId,
        name: body.name || actor.full_name
      });
    }
    const roomToken = createJunnuRoomToken({ actor, roomId });
    const wsSignalingAvailable = process.env.JUNNU_WS_SIGNALING !== "0";
    const wsPath = process.env.VERCEL === "1" ? "/api/junnu-ws" : "/junnu-ws";
    sendJson(res, 200, {
      ok: true,
      ...payload,
      ...(wsSignalingAvailable ? { wsSignaling: true, wsPath } : {}),
      ...(roomToken ? { roomToken: roomToken.token, roomTokenExpiresAt: roomToken.expiresAt } : {})
    });
  } catch (error) {
    console.error("Junnu join failed:", error.message);
    sendJson(res, 400, { ok: false, message: "Could not join Junnu." });
  }
}

async function handleSignal(req, res) {
  const body = await readJsonBody(req, res);
  if (!body) {
    return;
  }
  const actor = await requireJunnuActor(body, res);
  if (!actor) {
    return;
  }
  const roomId = String(body.roomId || "").trim();
  if (!isAllowedJunnuRoomActor(actor, roomId)) {
    sendJson(res, 403, { ok: false, message: ROOM_FORBIDDEN_MESSAGE });
    return;
  }
  try {
    const payload = shouldUseDirectJunnuDb(roomId)
      ? await directJunnuSignal({
        roomId,
        from: body.from,
        to: body.to,
        type: body.type,
        data: body.data
      })
      : junnuSignal({
        roomId,
        from: body.from,
        to: body.to,
        type: body.type,
        data: body.data
      });
    sendJson(res, 200, { ok: true, ...payload });
  } catch (error) {
    console.error("Junnu signal failed:", error.message);
    sendJson(res, 400, { ok: false, message: "Could not send Junnu signal." });
  }
}

async function handlePoll(req, res) {
  const body = await readJsonBody(req, res);
  if (!body) {
    return;
  }
  const actor = await requireJunnuActor(body, res);
  if (!actor) {
    return;
  }
  const roomId = String(body.roomId || "").trim();
  if (!isAllowedJunnuRoomActor(actor, roomId)) {
    sendJson(res, 403, { ok: false, message: ROOM_FORBIDDEN_MESSAGE });
    return;
  }
  try {
    const payload = shouldUseDirectJunnuDb(roomId)
      ? await directJunnuPoll({
        roomId,
        peerId: body.peerId,
        after: body.after
      })
      : junnuPoll({
        roomId,
        peerId: body.peerId,
        after: body.after
      });
    sendJson(res, 200, { ok: true, ...payload });
  } catch (error) {
    console.error("Junnu poll failed:", error.message);
    sendJson(res, 400, { ok: false, message: "Could not read Junnu room." });
  }
}

async function handleLeave(req, res) {
  const body = await readJsonBody(req, res);
  if (!body) {
    return;
  }
  const actor = await requireJunnuActor(body, res);
  if (!actor) {
    return;
  }
  const roomId = String(body.roomId || "").trim();
  if (roomId && !isAllowedJunnuRoomActor(actor, roomId)) {
    sendJson(res, 403, { ok: false, message: ROOM_FORBIDDEN_MESSAGE });
    return;
  }
  try {
    const payload = shouldUseDirectJunnuDb(roomId)
      ? await directJunnuLeave({ roomId, peerId: body.peerId })
      : junnuLeave({ roomId, peerId: body.peerId });
    sendJson(res, 200, { ok: true, ...payload });
  } catch (error) {
    console.error("Junnu leave failed:", error.message);
    sendJson(res, 400, { ok: false, message: "Could not leave Junnu." });
  }
}

export const handleJunnuJoin = junnuHttpHandler(handleJoin);
export const handleJunnuPoll = junnuHttpHandler(handlePoll);
export const handleJunnuSignal = junnuHttpHandler(handleSignal);
export const handleJunnuLeave = junnuHttpHandler(handleLeave);
