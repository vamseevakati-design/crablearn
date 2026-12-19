// Controlled load test for Junnu Direct rooms using WebSocket signaling.
//
// Example (against a local persistent API):
//   LOAD_BASE_URL=http://localhost:4000
//   LOAD_IDENTIFIER=... LOAD_PASSWORD=... LOAD_ROLE=supervisor
//   LOAD_ROOMS=200 LOAD_DURATION_SEC=10 node scripts/junnu-ws-load.mjs
//
// The script joins each peer, authenticates a WebSocket with the room token,
// sends one directed signal per room, polls at the app's WebSocket-mode
// interval, then leaves every peer. Set LOAD_WS_POLL=1 to send polls over the
// WebSocket (matching the browser client) instead of HTTP. Use only where
// creating/removing Direct rooms is safe. Overrides: LOAD_PEERS_PER_ROOM,
// LOAD_ROOM_START, LOAD_POLL_MS, LOAD_JOIN_CONCURRENCY, LOAD_WS_CONCURRENCY,
// LOAD_WS_SIGNAL_CHECK, LOAD_WS_URL, LOAD_WS_POLL.

import process from "node:process";
import WebSocket from "ws";

const BASE = String(process.env.LOAD_BASE_URL || "http://localhost:4000").replace(/\/+$/, "");
const ROOMS = Number(process.env.LOAD_ROOMS || 10);
const PEERS_PER_ROOM = Number(process.env.LOAD_PEERS_PER_ROOM || 2);
const POLL_MS = Number(process.env.LOAD_POLL_MS || 2000);
const DURATION_SEC = Number(process.env.LOAD_DURATION_SEC || 10);
const JOIN_CONCURRENCY = Number(process.env.LOAD_JOIN_CONCURRENCY || 25);
const WS_CONCURRENCY = Number(process.env.LOAD_WS_CONCURRENCY || 50);
const ROOM_START = Number(process.env.LOAD_ROOM_START || 960001);
const SIGNAL_CHECK = process.env.LOAD_WS_SIGNAL_CHECK !== "0";
const WS_POLL = process.env.LOAD_WS_POLL === "1";
const IDENTIFIER = process.env.LOAD_IDENTIFIER || "";
const PASSWORD = process.env.LOAD_PASSWORD || "";
const ROLE = process.env.LOAD_ROLE || "supervisor";

if (!IDENTIFIER || !PASSWORD) {
  console.error("Set LOAD_IDENTIFIER and LOAD_PASSWORD before running.");
  process.exit(1);
}

function deriveWsUrl() {
  if (process.env.LOAD_WS_URL) {
    return process.env.LOAD_WS_URL;
  }
  const url = new URL(BASE);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  url.pathname = "/junnu-ws";
  url.search = "";
  url.hash = "";
  return url.toString();
}

const WS_URL = deriveWsUrl();
const latencies = { join: [], ws: [], poll: [], leave: [] };
let failures = 0;
let joinsOk = 0;
let wsReady = 0;
let wsFailures = 0;
let pollSuccess = 0;
let pollFailures = 0;
let leavesOk = 0;
let signalsSent = 0;
let signalsDelivered = 0;
let wsAdvertised = 0;

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const index = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[index];
}

function recordFailure(label, error, shown) {
  failures += 1;
  if (!shown.has(label) && shown.size < 6) {
    console.error(`${label}: ${error.message}`);
    shown.add(label);
  }
}

async function timedFetch(url, body, category, shown) {
  const started = performance.now();
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000)
    });
    const payload = await response.json().catch(() => null);
    latencies[category].push(performance.now() - started);
    if (!response.ok || payload?.ok === false) {
      const error = new Error(`${url} -> ${response.status} ${payload?.message || ""}`.trim());
      error.status = response.status;
      throw error;
    }
    return payload;
  } catch (error) {
    failures += 1;
    if (!shown.has(category) && shown.size < 6) {
      console.error(`${category} failed: ${error.message}`);
      shown.add(category);
    }
    throw error;
  }
}

async function runPool(items, limit, worker) {
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const item = items[cursor++];
      await worker(item);
    }
  });
  await Promise.all(workers);
}

const peers = [];
for (let roomIndex = 0; roomIndex < ROOMS; roomIndex += 1) {
  for (let peerIndex = 0; peerIndex < PEERS_PER_ROOM; peerIndex += 1) {
    peers.push({
      roomIndex,
      roomId: `Direct-${ROOM_START + roomIndex}`,
      peerId: `p-ws-load-${ROOM_START + roomIndex}-${peerIndex}`,
      name: `WS Load Peer ${roomIndex}-${peerIndex}`,
      token: "",
      after: 0,
      socket: null,
      ready: false,
      receivedSignals: 0,
      signalSource: null,
      pollSignalSource: null,
      pendingPolls: new Map(),
      pollSequence: 0
    });
  }
}

const joinMessages = new Set();
const wsMessages = new Set();
console.log(`BASE=${BASE} WS=${WS_URL} rooms=${ROOMS} peers=${peers.length} duration=${DURATION_SEC}s pollMs=${POLL_MS} wsPoll=${WS_POLL ? "on" : "off"}`);
const joinStart = Date.now();
await runPool(peers, JOIN_CONCURRENCY, async (peer) => {
  try {
    const joined = await timedFetch(`${BASE}/api/junnu/join`, {
      identifier: IDENTIFIER,
      password: PASSWORD,
      role: ROLE,
      roomId: peer.roomId,
      peerId: peer.peerId,
      name: peer.name
    }, "join", joinMessages);
    peer.token = joined.roomToken || "";
    peer.after = joined.after || 0;
    if (joined.wsSignaling) {
      wsAdvertised += 1;
    }
    joinsOk += 1;
  } catch (_error) {
    // timedFetch already recorded the failure.
  }
});
console.log(`joined=${joinsOk}/${peers.length} wsAdvertised=${wsAdvertised} in ${((Date.now() - joinStart) / 1000).toFixed(2)}s`);

function connectPeer(peer) {
  return new Promise((resolve) => {
    const started = performance.now();
    const socket = new WebSocket(WS_URL);
    let settled = false;
    const finish = (ready, error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      latencies.ws.push(performance.now() - started);
      if (ready) {
        peer.socket = socket;
        peer.ready = true;
        wsReady += 1;
      } else {
        wsFailures += 1;
        recordFailure("ws", error || new Error("WebSocket closed before ready"), wsMessages);
        try { socket.close(); } catch (_error) {}
      }
      resolve();
    };
    const timer = setTimeout(() => finish(false, new Error(`ready timeout after ${WS_URL}`)), 15000);
    socket.on("open", () => {
      socket.send(JSON.stringify({
        type: "hello",
        identifier: IDENTIFIER,
        password: PASSWORD,
        role: ROLE,
        roomToken: peer.token,
        roomId: peer.roomId,
        peerId: peer.peerId
      }));
    });
    socket.on("message", (raw) => {
      let payload;
      try {
        payload = JSON.parse(String(raw));
      } catch (_error) {
        return;
      }
      if (payload.kind === "ready") {
        finish(true);
        return;
      }
      if (payload.kind === "poll") {
        const entry = peer.pendingPolls.get(String(payload.id));
        if (!entry) {
          return;
        }
        peer.pendingPolls.delete(String(payload.id));
        clearTimeout(entry.timer);
        if (payload.error) {
          entry.reject(new Error(payload.error));
        } else {
          entry.resolve({ payload: payload.payload, latency: performance.now() - entry.started });
        }
        return;
      }
      if (payload.kind === "signal" && payload.message) {
        if (peer.signalSource == null && payload.message.from) {
          peer.signalSource = payload.message.from;
        }
        peer.receivedSignals += 1;
      }
    });
    socket.on("error", (error) => {
      if (!peer.ready) finish(false, error);
    });
    socket.on("close", () => {
      for (const [id, entry] of peer.pendingPolls) {
        clearTimeout(entry.timer);
        entry.reject(new Error("WebSocket closed."));
        peer.pendingPolls.delete(id);
      }
      if (!peer.ready) finish(false, new Error("WebSocket closed before ready"));
    });
  });
}

function pollPeerOverSocket(peer, after) {
  return new Promise((resolve, reject) => {
    if (!peer.socket || peer.socket.readyState !== WebSocket.OPEN) {
      reject(new Error("WebSocket polling is not available."));
      return;
    }
    const id = `${peer.peerId}-poll-${++peer.pollSequence}`;
    const started = performance.now();
    const timer = setTimeout(() => {
      peer.pendingPolls.delete(id);
      reject(new Error("WebSocket poll timed out."));
    }, 15000);
    peer.pendingPolls.set(id, { resolve, reject, timer, started });
    try {
      peer.socket.send(JSON.stringify({ type: "poll", id, after }));
    } catch (error) {
      clearTimeout(timer);
      peer.pendingPolls.delete(id);
      reject(error);
    }
  });
}

function recordPolledSignals(peer, payload) {
  for (const message of payload?.messages || []) {
    if (message?.type === "offer" && message.from) {
      peer.pollSignalSource = message.from;
    }
  }
}

const wsStart = Date.now();
await runPool(peers.filter((peer) => peer.token), WS_CONCURRENCY, connectPeer);
console.log(`wsReady=${wsReady}/${peers.filter((peer) => peer.token).length} failures=${wsFailures} in ${((Date.now() - wsStart) / 1000).toFixed(2)}s`);

const peersByRoom = new Map();
for (const peer of peers) {
  if (!peersByRoom.has(peer.roomIndex)) peersByRoom.set(peer.roomIndex, []);
  peersByRoom.get(peer.roomIndex).push(peer);
}

if (SIGNAL_CHECK) {
  for (const roomPeers of peersByRoom.values()) {
    if (roomPeers.length < 2) continue;
    const [sender, receiver] = roomPeers;
    if (!sender.ready || !receiver.ready) continue;
    sender.socket.send(JSON.stringify({
      type: "signal",
      to: receiver.peerId,
      signalType: "offer",
      data: { sdp: "ws-load-test", type: "offer" }
    }));
    signalsSent += 1;
  }
  const signalDeadline = Date.now() + 5000;
  while (signalsDelivered < signalsSent && Date.now() < signalDeadline) {
    signalsDelivered = 0;
    for (const roomPeers of peersByRoom.values()) {
      const receiver = roomPeers[1];
      if (receiver && receiver.signalSource) signalsDelivered += 1;
    }
    if (signalsDelivered < signalsSent) await new Promise((resolve) => setTimeout(resolve, 50));
  }
  console.log(`ws signals sent=${signalsSent} delivered=${signalsDelivered}`);
}

const pollingEndsAt = Date.now() + DURATION_SEC * 1000;
const pollStart = Date.now();
const pollMessages = new Set();
const pollLoops = peers.filter((peer) => peer.token).map(async (peer) => {
  while (Date.now() < pollingEndsAt) {
    if (WS_POLL && peer.ready && peer.socket?.readyState === WebSocket.OPEN) {
      try {
        const result = await pollPeerOverSocket(peer, peer.after);
        peer.after = result.payload.after || peer.after;
        recordPolledSignals(peer, result.payload);
        latencies.poll.push(result.latency);
        pollSuccess += 1;
      } catch (error) {
        pollFailures += 1;
        failures += 1;
        if (pollFailures <= 3) {
          console.error("ws poll failed:", error.message);
        }
      }
    } else {
      try {
        const response = await timedFetch(`${BASE}/api/junnu/poll`, {
          roomId: peer.roomId,
          peerId: peer.peerId,
          after: peer.after,
          roomToken: peer.token
        }, "poll", pollMessages);
        peer.after = response.after || peer.after;
        recordPolledSignals(peer, response);
        pollSuccess += 1;
      } catch (_error) {
        pollFailures += 1;
      }
    }
    const next = POLL_MS - ((Date.now() - pollStart) % POLL_MS);
    await new Promise((resolve) => setTimeout(resolve, Math.max(0, next)));
  }
});
await Promise.all(pollLoops);
const pollElapsed = (Date.now() - pollStart) / 1000;
console.log(`polls success=${pollSuccess} failures=${pollFailures} elapsed=${pollElapsed.toFixed(2)}s rate=${(pollSuccess / Math.max(0.001, pollElapsed)).toFixed(1)}/s`);
if (SIGNAL_CHECK) {
  let immediate = 0;
  let viaPoll = 0;
  let delivered = 0;
  for (const roomPeers of peersByRoom.values()) {
    if (roomPeers.length < 2) continue;
    const receiver = roomPeers[1];
    if (receiver?.signalSource) {
      immediate += 1;
    }
    if (receiver?.pollSignalSource) {
      viaPoll += 1;
    }
    if (receiver?.signalSource || receiver?.pollSignalSource) {
      delivered += 1;
    }
  }
  const missing = Math.max(0, signalsSent - delivered);
  failures += missing;
  console.log(`signal delivery total=${delivered}/${signalsSent} immediateWs=${immediate} viaPoll=${viaPoll} missing=${missing}`);
}

for (const peer of peers) {
  try { peer.socket?.close(); } catch (_error) {}
}
const leaveStart = performance.now();
const leaveMessages = new Set();
await runPool(peers.filter((peer) => peer.token), JOIN_CONCURRENCY, async (peer) => {
  try {
    await timedFetch(`${BASE}/api/junnu/leave`, {
      roomId: peer.roomId,
      peerId: peer.peerId,
      roomToken: peer.token
    }, "leave", leaveMessages);
    leavesOk += 1;
  } catch (_error) {
    // timedFetch already recorded the failure.
  }
});
console.log(`left=${leavesOk}/${peers.filter((peer) => peer.token).length} in ${((performance.now() - leaveStart) / 1000).toFixed(2)}s`);
for (const [category, values] of Object.entries(latencies)) {
  values.sort((a, b) => a - b);
  console.log(`${category} latency p50=${percentile(values, 50).toFixed(1)}ms p95=${percentile(values, 95).toFixed(1)}ms max=${values.at(-1)?.toFixed(1) || 0}ms count=${values.length}`);
}
console.log(`total failures=${failures}`);
process.exitCode = failures > 0 ? 1 : 0;
