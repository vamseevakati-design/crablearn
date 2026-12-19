// Controlled load test for parallel Junnu Direct rooms.
//
// Example (against a local API):
//   LOAD_BASE_URL=http://localhost:4000
//   LOAD_IDENTIFIER=... LOAD_PASSWORD=... LOAD_ROLE=supervisor
//   LOAD_ROOMS=200 LOAD_DURATION_SEC=10 node scripts/junnu-parallel-load.mjs
//
// Use only against environments where creating/removing Direct rooms is safe.
// The script joins, polls with signed room tokens, then leaves every peer.

import process from "node:process";

const BASE = process.env.LOAD_BASE_URL || "http://localhost:4000";
const ROOMS = Number(process.env.LOAD_ROOMS || 10);
const PEERS_PER_ROOM = Number(process.env.LOAD_PEERS_PER_ROOM || 2);
const POLL_MS = Number(process.env.LOAD_POLL_MS || 700);
const DURATION_SEC = Number(process.env.LOAD_DURATION_SEC || 10);
const IDENTIFIER = process.env.LOAD_IDENTIFIER || "";
const PASSWORD = process.env.LOAD_PASSWORD || "";
const ROLE = process.env.LOAD_ROLE || "supervisor";
const ROOM_START = Number(process.env.LOAD_ROOM_START || 900001);

if (!IDENTIFIER || !PASSWORD) {
  console.error("Set LOAD_IDENTIFIER and LOAD_PASSWORD before running.");
  process.exit(1);
}

const latencies = { join: [], poll: [], leave: [] };
let success = 0;
let failures = 0;
let joinsOk = 0;
let leavesOk = 0;

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const index = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[index];
}

async function timedFetch(url, body) {
  const started = performance.now();
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  const payload = await response.json().catch(() => null);
  const latency = performance.now() - started;
  const category = url.endsWith("/join") ? "join" : url.endsWith("/poll") ? "poll" : "leave";
  latencies[category].push(latency);
  if (!response.ok || payload?.ok === false) {
    const error = new Error(`${url} -> ${response.status} ${payload?.message || ""}`.trim());
    error.status = response.status;
    throw error;
  }
  return payload;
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
      roomId: `Direct-${ROOM_START + roomIndex}`,
      peerId: `p-load-${ROOM_START + roomIndex}-${peerIndex}`,
      name: `Load Peer ${roomIndex}-${peerIndex}`,
      token: "",
      after: 0,
    });
  }
}

console.log(`BASE=${BASE} rooms=${ROOMS} peers=${peers.length} duration=${DURATION_SEC}s`);
const joinStart = Date.now();
await runPool(peers, 25, async (peer) => {
  try {
    const joined = await timedFetch(`${BASE}/api/junnu/join`, {
      identifier: IDENTIFIER,
      password: PASSWORD,
      role: ROLE,
      roomId: peer.roomId,
      peerId: peer.peerId,
      name: peer.name,
    });
    peer.token = joined.roomToken || "";
    peer.after = joined.after || 0;
    joinsOk += 1;
  } catch (error) {
    failures += 1;
    console.error("join failed:", error.message);
  }
});
console.log(`joined=${joinsOk}/${peers.length} in ${((Date.now() - joinStart) / 1000).toFixed(2)}s`);

const pollingEndsAt = Date.now() + DURATION_SEC * 1000;
const pollStart = Date.now();
const pollLoops = peers.filter((peer) => peer.token).map(async (peer) => {
  let localSuccess = 0;
  let localFailure = 0;
  while (Date.now() < pollingEndsAt) {
    try {
      const response = await timedFetch(`${BASE}/api/junnu/poll`, {
        roomId: peer.roomId,
        peerId: peer.peerId,
        after: peer.after,
        roomToken: peer.token,
      });
      peer.after = response.after || peer.after;
      localSuccess += 1;
    } catch (error) {
      localFailure += 1;
      if (localFailure <= 2) {
        console.error("poll failed:", error.message);
      }
    }
    const remaining = POLL_MS - (Date.now() % POLL_MS);
    await new Promise((resolve) => setTimeout(resolve, Math.max(0, remaining)));
  }
  success += localSuccess;
  failures += localFailure;
});
await Promise.all(pollLoops);
const pollElapsed = (Date.now() - pollStart) / 1000;
console.log(`polls success=${success} failures=${failures} elapsed=${pollElapsed.toFixed(2)}s rate=${(success / pollElapsed).toFixed(1)}/s`);

const leaveStart = performance.now();
const leavePeers = peers.filter((peer) => peer.token);
await runPool(leavePeers, 25, async (peer) => {
  try {
    await timedFetch(`${BASE}/api/junnu/leave`, {
      roomId: peer.roomId,
      peerId: peer.peerId,
      roomToken: peer.token,
    });
    leavesOk += 1;
  } catch (error) {
    failures += 1;
    console.error("leave failed:", error.message);
  }
});
console.log(`left=${leavesOk}/${leavePeers.length} in ${((performance.now() - leaveStart) / 1000).toFixed(2)}s`);
for (const [category, values] of Object.entries(latencies)) {
  values.sort((a, b) => a - b);
  console.log(`${category} latency p50=${percentile(values, 50).toFixed(1)}ms p95=${percentile(values, 95).toFixed(1)}ms max=${values.at(-1)?.toFixed(1) || 0}ms count=${values.length}`);
}
console.log(`total requests=${latencies.join.length + latencies.poll.length + latencies.leave.length} failures=${failures}`);
process.exitCode = failures > 0 ? 1 : 0;
