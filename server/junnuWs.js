import { WebSocketServer } from "ws";
import { authenticateAccount, isAuthDbConfigured } from "./authDb.js";
import { authenticateStudent } from "./db.js";
import {
  isAllowedJunnuRoomActor,
  junnuBindSocket,
  junnuBroadcast,
  junnuSendToPeer,
  junnuSignal,
  junnuUnbindSocket
} from "./junnu.js";
import { directJunnuSignal } from "./junnuDirectDb.js";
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

export function attachJunnuWs(httpServer) {
  const wss = new WebSocketServer({
    server: httpServer,
    path: "/junnu-ws",
    maxPayload: MAX_SOCKET_PAYLOAD_BYTES
  });
  wss.on("connection", (socket) => {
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
          socket.close();
          return;
        }
        socket.roomId = roomId;
        socket.peerId = String(message.peerId);
        socket.directJunnuDb = isAuthDbConfigured();
        junnuBindSocket(roomId, socket.peerId, socket);
        if (socket.readyState === 1) {
          socket.send(JSON.stringify({ kind: "ready" }));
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
        .catch(() => {});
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
