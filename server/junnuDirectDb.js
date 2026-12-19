import { queryAuthDatabase } from "./authDb.js";
import { iceServers } from "./junnu.js";
import { emptyBoard } from "../shared/junnuBoard.js";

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
    )
    SELECT
      COALESCE((
        SELECT JSON_AGG(JSON_BUILD_OBJECT('peerId', p.peer_id, 'name', p.name))
        FROM peers p
      ), '[]'::json) AS peers,
      (SELECT max_id FROM latest) AS after;
  `, [roomId, peerId, String(name || "Guest").trim() || "Guest"]);
  const row = result.rows[0] || {};
  return {
    peerId,
    peers: mapPeers(row.peers),
    iceServers: iceServers(),
    after: Number(row.after) || 0,
    board: emptyBoard(),
    chat: [],
    files: [],
    snapshots: []
  };
}

export async function directJunnuSignal({ roomId, from, to, type, data }) {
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
    SELECT $1, $2, $3, $4, $5::jsonb FROM seen
    RETURNING id;
  `, [roomId, String(from), String(to || "*"), String(type), JSON.stringify(data ?? null)]);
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
