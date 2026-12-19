const LIVEKIT_TOKEN_TTL = "4h";

function normalizeLiveKitUrl(rawUrl) {
  const value = String(rawUrl || "").trim();
  if (/^https:\/\//i.test(value)) {
    return value.replace(/^https:/i, "wss:");
  }
  if (/^http:\/\//i.test(value)) {
    return value.replace(/^http:/i, "ws:");
  }
  return value;
}

export function getLiveKitConfig(env = process.env) {
  const url = normalizeLiveKitUrl(env.LIVEKIT_URL);
  const apiKey = String(env.LIVEKIT_API_KEY || "").trim();
  const apiSecret = String(env.LIVEKIT_API_SECRET || "").trim();
  if (!url || !apiKey || !apiSecret) {
    return null;
  }
  return { url, apiKey, apiSecret };
}

export function liveKitNotConfiguredError() {
  const error = new Error("Large-class media is not configured.");
  error.code = "LIVEKIT_NOT_CONFIGURED";
  return error;
}

export async function createJunnuLiveKitToken({
  roomId,
  peerId,
  actor,
  config = getLiveKitConfig()
}) {
  if (!config) {
    throw liveKitNotConfiguredError();
  }
  const room = String(roomId || "").trim();
  const peer = String(peerId || "").trim();
  if (!room || !peer || !actor?.id) {
    throw new Error("LiveKit room and participant are required.");
  }
  const { AccessToken } = await import("livekit-server-sdk");
  const role = String(actor.role || "student").trim().toLowerCase();
  const identity = `${role}-${actor.id}-${peer}`;
  const token = new AccessToken(config.apiKey, config.apiSecret, {
    identity,
    name: String(actor.full_name || actor.name || actor.phone || "Junnu participant"),
    metadata: JSON.stringify({
      userId: actor.id,
      role,
      roomId: room,
      peerId: peer
    }),
    ttl: LIVEKIT_TOKEN_TTL
  });
  token.addGrant({
    roomJoin: true,
    room,
    canPublish: true,
    canSubscribe: true,
    canPublishData: true
  });
  return {
    token: await token.toJwt(),
    serverUrl: config.url,
    roomName: room,
    identity
  };
}
