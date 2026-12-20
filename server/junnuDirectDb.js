import { queryAuthDatabase } from "./authDb.js";
import { iceServers } from "./junnu.js";
import { listJunnuSnapshots } from "./db.js";
import { applyBoardOp, emptyBoard, normalizeBoard } from "../shared/junnuBoard.js";

let schemaPromise = null;

async function ensureDirectJunnuSchema() {
  if (!schemaPromise) {
    schemaPromise = queryAuthDatabase(`
      CREATE TABLE IF NOT EXISTS junnu_direct_peers (
        room_id TEXT NOT NULL,
        peer_id TEXT NOT NULL,
        name TEXT NOT NULL,
        seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (room_id, peer_id)
      );
      CREATE TABLE IF NOT EXISTS junnu_direct_signals (
        id BIGSERIAL PRIMARY KEY,
        room_id TEXT NOT NULL,
        from_peer TEXT NOT NULL,
        to_peer TEXT NOT NULL DEFAULT '*',
        type TEXT NOT NULL,
        data JSONB,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS junnu_direct_signals_room_id_id_idx
        ON junnu_direct_signals (room_id, id);
    `).catch((error) => {
      schemaPromise = null;
      throw error;
    });
  }
  return schemaPromise;
}

function mapPeers(peers) {
  return Array.isArray(peers) ? peers : [];
}

function mapMessages(messages) {
  return Array.isArray(messages) ? messages : [];
}

function replayRoomHistory(messages) {
  let board = emptyBoard();
  const chat = [];
  const files = [];
  let presenter = null;
  let notes = "";
  for (const message of mapMessages(messages)) {
    const data = message?.data;
    if (message?.type === "shared-notes") {
      notes = String(data?.content || "").slice(0, 20000);
      continue;
    }
    if (message?.type === "presenter") {
      if (data?.active) {
        presenter = {
          peerId: message.from,
          name: data.name || "Presenter"
        };
      } else if (presenter?.peerId === message.from) {
        presenter = null;
      }
      continue;
    }
    if (message?.type === "board") {
      if (data?.action !== "laser") {
        board = applyBoardOp(board, data);
      }
      continue;
    }
    if (message?.type === "chat") {
      const text = String(data?.text || "").trim();
      if (!text) {
        continue;
      }
      chat.push({
        id: String(data.id || `${message.from}-${Date.now()}`),
        from: message.from,
        name: data.name || "Classmate",
        text: text.slice(0, 1200),
        replyTo: data.replyTo || null,
        reactions: {}
      });
      if (chat.length > 200) {
        chat.shift();
      }
      continue;
    }
    if (message?.type === "chat-reaction" && data?.messageId && data?.emoji) {
      const target = chat.find((item) => item.id === String(data.messageId));
      if (target) {
        const emoji = String(data.emoji).slice(0, 8);
        target.reactions[emoji] = [...new Set([...(target.reactions[emoji] || []), message.from])];
      }
      continue;
    }
    if (message?.type === "file" && data?.id && data?.url) {
      if (!files.some((item) => item.id === String(data.id))) {
        files.push({
          id: String(data.id),
          name: String(data.name || "Shared file").slice(0, 180),
          url: String(data.url),
          type: String(data.type || "application/octet-stream"),
          size: Number(data.size) || 0,
          from: data.from || message.from,
          nameBy: data.nameBy || ""
        });
        if (files.length > 50) {
          files.shift();
        }
      }
    }
  }
  return {
    board: normalizeBoard(board),
    chat,
    files,
    presenter,
    notes
  };
}

export async function directJunnuJoin({ roomId, peerId, name }) {
  if (!roomId || !peerId) {
    throw new Error("ROOM_REQUIRED");
  }
  await ensureDirectJunnuSchema();
  await queryAuthDatabase(
    "DELETE FROM junnu_direct_signals WHERE room_id = $1 AND created_at < NOW() - INTERVAL '2 hours'",
    [roomId]
  );
  const result = await queryAuthDatabase(`
    WITH upserted AS (
      INSERT INTO junnu_direct_peers (room_id, peer_id, name, seen_at)
      VALUES ($1, $2, $3, NOW())
      ON CONFLICT (room_id, peer_id)
      DO UPDATE SET name = EXCLUDED.name, seen_at = NOW()
      RETURNING peer_id
    ),
    peers AS (
      SELECT peer_id, name
      FROM junnu_direct_peers
      WHERE room_id = $1
        AND peer_id <> $2
        AND seen_at > NOW() - INTERVAL '20 seconds'
    ),
    latest AS (
      SELECT COALESCE(MAX(id), 0)::bigint AS max_id
      FROM junnu_direct_signals
      WHERE room_id = $1
    ),
    history AS (
      SELECT COALESCE(
        JSON_AGG(
          JSON_BUILD_OBJECT(
            'id', s.id,
            'from', s.from_peer,
            'type', s.type,
            'data', s.data
          )
          ORDER BY s.id
        ),
        '[]'::json
      ) AS messages
      FROM junnu_direct_signals s
      WHERE s.room_id = $1
        AND s.created_at > NOW() - INTERVAL '2 hours'
        AND s.type IN ('board', 'chat', 'chat-reaction', 'file', 'presenter', 'shared-notes')
    )
    SELECT
      COALESCE((
        SELECT JSON_AGG(JSON_BUILD_OBJECT('peerId', p.peer_id, 'name', p.name))
        FROM peers p
      ), '[]'::json) AS peers,
      (SELECT max_id FROM latest) AS after,
      (SELECT messages FROM history) AS history;
  `, [roomId, peerId, String(name || "Guest").trim() || "Guest"]);
  const row = result.rows[0] || {};
  const history = replayRoomHistory(mapMessages(row.history));
  return {
    peerId,
    peers: mapPeers(row.peers),
    iceServers: iceServers(),
    after: Number(row.after) || 0,
    board: history.board,
    chat: history.chat,
    files: history.files,
    notes: history.notes || "",
    presenter: history.presenter,
    snapshots: listJunnuSnapshots(roomId)
  };
}

export async function directJunnuSignal({ roomId, from, to, type, data, allowMissingPeer = false }) {
  if (!roomId || !from || !to || !type) {
    throw new Error("SIGNAL_REQUIRED");
  }
  await ensureDirectJunnuSchema();
  const result = await queryAuthDatabase(`
    WITH seen AS (
      UPDATE junnu_direct_peers
      SET seen_at = NOW()
      WHERE room_id = $1 AND peer_id = $2
      RETURNING peer_id
    )
    INSERT INTO junnu_direct_signals (room_id, from_peer, to_peer, type, data)
    SELECT $1, $2, $3, $4, $5::jsonb
    WHERE $6::boolean OR EXISTS (SELECT 1 FROM seen)
    RETURNING id;
  `, [roomId, String(from), String(to || "*"), String(type), JSON.stringify(data ?? null), Boolean(allowMissingPeer)]);
  const inserted = result.rows[0];
  if (!inserted) {
    throw new Error("PEER_NOT_JOINED");
  }
  return { id: Number(inserted.id) };
}

export async function directJunnuPoll({ roomId, peerId, after }) {
  if (!roomId || !peerId) {
    throw new Error("ROOM_REQUIRED");
  }
  await ensureDirectJunnuSchema();
  const cursor = Number(after) || 0;
  const result = await queryAuthDatabase(`
    WITH known_peer AS (
      SELECT peer_id
      FROM junnu_direct_peers
      WHERE room_id = $1 AND peer_id = $2
    ),
    touched AS (
      UPDATE junnu_direct_peers
      SET seen_at = NOW()
      WHERE room_id = $1
        AND peer_id = $2
        AND seen_at < NOW() - INTERVAL '5 seconds'
      RETURNING peer_id
    ),
    peers AS (
      SELECT peer_id, name
      FROM junnu_direct_peers
      WHERE room_id = $1
        AND peer_id <> $2
        AND seen_at > NOW() - INTERVAL '20 seconds'
    ),
    messages AS (
      SELECT id, from_peer, to_peer, type, data
      FROM junnu_direct_signals
      WHERE room_id = $1
        AND id > $3
        AND from_peer <> $2
        AND (to_peer = $2 OR to_peer = '*')
      ORDER BY id
    ),
    latest AS (
      SELECT COALESCE(MAX(id), 0)::bigint AS max_id
      FROM junnu_direct_signals
      WHERE room_id = $1
    )
    SELECT
      (SELECT COUNT(*) FROM known_peer) AS known,
      COALESCE((
        SELECT JSON_AGG(JSON_BUILD_OBJECT('peerId', p.peer_id, 'name', p.name))
        FROM peers p
      ), '[]'::json) AS peers,
      COALESCE((
        SELECT JSON_AGG(
          JSON_BUILD_OBJECT(
            'id', m.id,
            'from', m.from_peer,
            'to', m.to_peer,
            'type', m.type,
            'data', m.data
          )
          ORDER BY m.id
        )
        FROM messages m
      ), '[]'::json) AS messages,
      (SELECT max_id FROM latest) AS max_id;
  `, [roomId, peerId, cursor]);
  const row = result.rows[0] || {};
  if (Number(row.known) === 0) {
    return {
      peers: [],
      messages: [],
      after: cursor,
      iceServers: iceServers(),
      board: emptyBoard(),
      files: []
    };
  }
  return {
    peers: mapPeers(row.peers),
    messages: mapMessages(row.messages),
    after: Math.max(cursor, Number(row.max_id) || 0),
    iceServers: iceServers(),
    board: emptyBoard(),
    files: []
  };
}

export async function directJunnuLeave({ roomId, peerId }) {
  if (!roomId || !peerId) {
    return { ok: true };
  }
  await ensureDirectJunnuSchema();
  await queryAuthDatabase(`
    WITH removed AS (
      DELETE FROM junnu_direct_peers
      WHERE room_id = $1 AND peer_id = $2
      RETURNING peer_id
    )
    INSERT INTO junnu_direct_signals (room_id, from_peer, to_peer, type, data)
    SELECT $1, $2, '*', 'leave', NULL FROM removed;
  `, [roomId, peerId]);
  const remaining = await queryAuthDatabase(
    "SELECT COUNT(*)::int AS count FROM junnu_direct_peers WHERE room_id = $1",
    [roomId]
  );
  if (!Number(remaining.rows[0]?.count)) {
    await queryAuthDatabase("DELETE FROM junnu_direct_signals WHERE room_id = $1", [roomId]);
  }
  return { ok: true };
}
