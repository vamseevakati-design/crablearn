import { WebSocketServer } from "ws";
import { authenticateAccount, isAuthDbConfigured } from "./authDb.js";
import { authenticateStudent } from "./db.js";
import {
  isAllowedJunnuRoomActor,
  junnuBindSocket,
  junnuBroadcast,
  junnuPoll,
  junnuSendToPeer,
  junnuSignal,
  junnuUnbindSocket
} from "./junnu.js";
import { directJunnuPoll, directJunnuSignal } from "./junnuDirectDb.js";
import { verifyJunnuRoomToken } from "./junnuRoomToken.js";

const MAX_SOCKET_PAYLOAD_BYTES = 8 * 1024 * 1024;

async function authenticateSocketHello(message) {
  const roomId = String(message.roomId || "").trim();
  const roomToken = String(message.roomToken || "").trim();
  if (roomToken) {
    const tokenActor = verifyJunnuRoomToken(roomToken, roomId);
    if (tokenActor) {
      return { actor: tokenActor, roomId };
    }
  }
  const identifier = String(message.phone || message.identifier || "").trim();
  const password = String(message.password || "");
  if (!identifier || !password) {
    return { actor: null, roomId };
  }
  const requestedRole = String(message.role || "").trim().toLowerCase();
  let actor = null;
  if (["student", "teacher"].includes(requestedRole) && isAuthDbConfigured()) {
    try {
      actor = await authenticateAccount(identifier, password, requestedRole);
    } catch (_error) {
      actor = null;
    }
  }
  if (!actor) {
    actor = authenticateStudent(identifier, password);
  }
  return { actor, roomId };
}

function bindJunnuWs(wss) {
  wss.on("connection", (socket) => {
    if (process.env.JUNNU_WS_DEBUG === "1") {
      console.error("[junnu-ws] connected");
    }
    let messageChain = Promise.resolve();
    socket.directJunnuDb = isAuthDbConfigured();

    async function handleRaw(raw) {
      let message;
      try {
        message = JSON.parse(String(raw));
      } catch (_error) {
        return;
      }
      if (!message || typeof message !== "object") {
        return;
      }

      if (message.type === "hello") {
        if (socket.peerId) {
          return;
        }
        const { actor, roomId } = await authenticateSocketHello(message);
        if (!actor || !roomId || !message.peerId || !isAllowedJunnuRoomActor(actor, roomId)) {
          if (process.env.JUNNU_WS_DEBUG === "1") {
            console.error("[junnu-ws] hello rejected", {
              hasActor: Boolean(actor),
              roomId,
              hasPeerId: Boolean(message.peerId),
              hasRoomToken: Boolean(message.roomToken)
            });
          }
          socket.close();
          return;
        }
        socket.roomId = roomId;
        socket.peerId = String(message.peerId);
        socket.junnuActor = actor;
        socket.directJunnuDb = isAuthDbConfigured();
        junnuBindSocket(roomId, socket.peerId, socket);
        if (socket.readyState === 1) {
          socket.send(JSON.stringify({ kind: "ready" }));
        }
        return;
      }

      if (message.type === "poll" && socket.peerId && socket.roomId) {
        const requestId = message.id == null ? null : String(message.id);
        try {
          if (!socket.junnuActor || !isAllowedJunnuRoomActor(socket.junnuActor, socket.roomId)) {
            throw new Error("FORBIDDEN");
          }
          const payload = socket.directJunnuDb
            ? await directJunnuPoll({
              roomId: socket.roomId,
              peerId: socket.peerId,
              after: message.after
            })
            : junnuPoll({
              roomId: socket.roomId,
              peerId: socket.peerId,
              after: message.after
            });
          if (socket.readyState === 1) {
            socket.send(JSON.stringify({ kind: "poll", id: requestId, payload }));
          }
        } catch (error) {
          if (socket.readyState === 1) {
            socket.send(JSON.stringify({
              kind: "poll",
              id: requestId,
              error: String(error?.message || "poll failed")
            }));
          }
        }
        return;
      }

      if (message.type === "signal" && socket.peerId && socket.roomId) {
        const to = String(message.to || "*").trim() || "*";
        const signalType = String(message.signalType || message.kind || "").trim();
        if (!signalType) {
          return;
        }
        const data = message.data ?? null;
        const from = socket.peerId;
        if (socket.directJunnuDb) {
          try {
            const persisted = await directJunnuSignal({
              roomId: socket.roomId,
              from,
              to,
              type: signalType,
              data
            });
            const outgoing = {
              kind: "signal",
              message: { id: persisted.id, from, to, type: signalType, data }
            };
            if (to === "*") {
              junnuBroadcast(socket.roomId, outgoing, from);
            } else {
              junnuSendToPeer(socket.roomId, to, outgoing);
            }
          } catch (_error) {
            // Drop signals from a peer that has already left the room.
          }
          return;
        }
        junnuSignal({
          roomId: socket.roomId,
          from,
          to,
          type: signalType,
          data
        });
      }
    }

    socket.on("message", (raw) => {
      // Preserve offer/answer/ICE and board operation ordering from one peer.
      messageChain = messageChain
        .then(() => handleRaw(raw))
        .catch((error) => {
          if (process.env.JUNNU_WS_DEBUG === "1") {
            console.error("[junnu-ws] message failed:", error?.message || String(error));
          }
        });
    });
    socket.on("close", () => {
      junnuUnbindSocket(socket.roomId, socket.peerId);
    });
    socket.on("error", () => {
      try {
        socket.close();
      } catch (_error) {
        // Already closed.
      }
    });
  });
}

export function attachJunnuWs(httpServer, options = {}) {
  const requestedPath = typeof options === "string" ? options : options?.path;
  const path = requestedPath === null
    ? null
    : String(requestedPath || "/junnu-ws").trim() || "/junnu-ws";
  bindJunnuWs(new WebSocketServer({
    server: httpServer,
    ...(path ? { path } : {}),
    maxPayload: MAX_SOCKET_PAYLOAD_BYTES
  }));
}
