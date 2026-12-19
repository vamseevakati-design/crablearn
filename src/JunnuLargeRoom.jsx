import { useEffect, useRef, useState } from "react";
import { LiveKitRoom, VideoConference, useLocalParticipant, useParticipants } from "@livekit/components-react";
import { DisconnectReason, RoomEvent } from "livekit-client";
import { UsersRound } from "lucide-react";
import "@livekit/components-styles";
import JunnuRoom from "./JunnuRoom";

const JUNNU_CAPTURE_HANDLE = "crablearn-junnu-room";
const MAX_P2P_FALLBACK_PARTICIPANTS = 6;
const ROSTER_EVENTS = [
  RoomEvent.ParticipantConnected,
  RoomEvent.ParticipantDisconnected,
  RoomEvent.ConnectionStateChanged
];

function makePeerId() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return `p-${crypto.randomUUID()}`;
  }
  return `p-${Date.now()}-${Math.random()}`;
}

function participantRole(participant) {
  try {
    const metadata = JSON.parse(participant?.metadata || "{}");
    return String(metadata.role || "").trim().toLowerCase();
  } catch (_error) {
    return "";
  }
}

function LargeRoomPresence({ onChange }) {
  const participants = useParticipants({ updateOnlyOn: ROSTER_EVENTS });
  useEffect(() => {
    onChange(participants.length);
  }, [participants.length, onChange]);
  return null;
}

function LargeRoomRoster({ onClose }) {
  const participants = useParticipants({ updateOnlyOn: ROSTER_EVENTS });
  const { localParticipant } = useLocalParticipant();
  const ordered = [...participants].sort((left, right) => {
    const leftSelf = left.identity === localParticipant?.identity ? 0 : 1;
    const rightSelf = right.identity === localParticipant?.identity ? 0 : 1;
    if (leftSelf !== rightSelf) {
      return leftSelf - rightSelf;
    }
    return String(left.name || left.identity).localeCompare(String(right.name || right.identity));
  });
  return (
    <aside className="junnu-large-room__roster" aria-label="Participants">
      <header>
        <strong>{`People (${participants.length})`}</strong>
        <button type="button" title="Close people" aria-label="Close people" onClick={onClose}>×</button>
      </header>
      <ul>
        {ordered.length ? ordered.map((participant) => {
          const isLocal = participant.identity === localParticipant?.identity;
          const role = participantRole(participant);
          return (
            <li key={participant.identity}>
              <span className="junnu-large-room__roster-name">{`${participant.name || participant.identity}${isLocal ? " (You)" : ""}`}</span>
              {role ? <span className="junnu-large-room__roster-role">{role}</span> : null}
            </li>
          );
        }) : (
          <li className="junnu-large-room__roster-empty">Waiting for participants…</li>
        )}
      </ul>
    </aside>
  );
}

export default function JunnuLargeRoom({
  apiBaseUrl = "",
  roomId,
  displayName,
  identifier,
  password,
  title,
  waitingFor,
  invite,
  participantCount = 0,
  userRole,
  onLeave
}) {
  const frameRef = useRef(null);
  const peerIdRef = useRef(makePeerId());
  const [attempt, setAttempt] = useState(0);
  const [session, setSession] = useState(null);
  const [status, setStatus] = useState("Connecting to Junnu large class…");
  const [error, setError] = useState("");
  const [fallback, setFallback] = useState(false);
  const [liveParticipantCount, setLiveParticipantCount] = useState(0);
  const [rosterOpen, setRosterOpen] = useState(false);
  const expectedParticipants = Number(participantCount);
  const canFallbackToP2P = Number.isFinite(expectedParticipants)
    && expectedParticipants > 0
    && expectedParticipants <= MAX_P2P_FALLBACK_PARTICIPANTS;

  useEffect(() => {
    if (fallback) {
      return undefined;
    }
    const media = typeof navigator !== "undefined" ? navigator.mediaDevices : null;
    if (!media?.getDisplayMedia) {
      return undefined;
    }
    const nativeGetDisplayMedia = media.getDisplayMedia;
    const guardedGetDisplayMedia = async (options = {}) => {
      try {
        media.setCaptureHandleConfig?.({
          handle: JUNNU_CAPTURE_HANDLE,
          exposeOrigin: false,
          permittedOrigins: ["*"]
        });
      } catch (_error) {
        // Capture-handle detection is a Chromium enhancement; ignore if unavailable.
      }
      const stream = await nativeGetDisplayMedia.call(media, {
        ...options,
        preferCurrentTab: false,
        selfBrowserSurface: "exclude",
        monitorTypeSurfaces: "exclude"
      });
      const videoTrack = stream.getVideoTracks()[0];
      let displaySurface = "";
      try {
        displaySurface = videoTrack?.getSettings?.().displaySurface || "";
      } catch (_error) {
        displaySurface = "";
      }
      let capturedHandle = null;
      try {
        capturedHandle = videoTrack?.getCaptureHandle?.() || null;
      } catch (_error) {
        capturedHandle = null;
      }
      if (displaySurface === "monitor" || capturedHandle?.handle === JUNNU_CAPTURE_HANDLE) {
        stream.getTracks().forEach((track) => track.stop());
        throw new DOMException(
          "Choose a specific window or tab instead of the entire screen or this Junnu window.",
          "NotAllowedError"
        );
      }
      return stream;
    };
    media.getDisplayMedia = guardedGetDisplayMedia;
    return () => {
      if (media.getDisplayMedia === guardedGetDisplayMedia) {
        media.getDisplayMedia = nativeGetDisplayMedia;
      }
    };
  }, [fallback]);

  useEffect(() => {
    if (!frameRef.current) {
      return undefined;
    }
    const disablePictureInPicture = () => {
      frameRef.current?.querySelectorAll("video").forEach((video) => {
        video.disablePictureInPicture = true;
        video.setAttribute("disablepictureinpicture", "");
      });
    };
    const observer = new MutationObserver(disablePictureInPicture);
    observer.observe(frameRef.current, { childList: true, subtree: true });
    disablePictureInPicture();
    return () => observer.disconnect();
  }, [session]);

  useEffect(() => {
    if (!roomId || !identifier || !password) {
      setError("Sign in to join this large class.");
      return undefined;
    }
    let cancelled = false;
    setSession(null);
    setFallback(false);
    setError("");
    setRosterOpen(false);
    setLiveParticipantCount(0);
    setStatus("Connecting to Junnu large class…");
    fetch(`${apiBaseUrl}/api/junnu/livekit-token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        identifier,
        password,
        role: userRole,
        roomId,
        peerId: peerIdRef.current
      })
    })
      .then(async (response) => {
        let payload = null;
        try {
          payload = await response.json();
        } catch (_error) {
          payload = null;
        }
        if (cancelled) {
          return;
        }
        if (!response.ok || !payload?.ok) {
          if (payload?.code === "LIVEKIT_NOT_CONFIGURED") {
            if (!canFallbackToP2P) {
              setStatus("Large-class media unavailable.");
              setError(
                `Large-class media is not configured for this ${Number.isFinite(expectedParticipants) && expectedParticipants > 0 ? `${expectedParticipants}-participant` : "multi-participant"} class.`
              );
              return;
            }
            setFallback(true);
            return;
          }
          throw new Error(payload?.message || "Could not start large-class media.");
        }
        if (!payload.token || !payload.serverUrl) {
          throw new Error("The large-class room returned an invalid media token.");
        }
        setSession({
          token: payload.token,
          serverUrl: payload.serverUrl
        });
      })
      .catch((requestError) => {
        if (!cancelled) {
          setStatus("Large-class media unavailable.");
          setError(requestError?.message || "Could not start large-class media.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [apiBaseUrl, roomId, identifier, password, userRole, attempt, expectedParticipants, canFallbackToP2P]);

  if (fallback) {
    return (
      <JunnuRoom
        apiBaseUrl={apiBaseUrl}
        roomId={roomId}
        displayName={displayName}
        identifier={identifier}
        password={password}
        title={title}
        waitingFor={waitingFor}
        invite={invite}
        userRole={userRole}
        onLeave={onLeave}
      />
    );
  }

  const header = (
    <header className="junnu-call-header">
      <div>
        <strong>{`Class: ${title || "Junnu class"}`}</strong>
        <span>{status}</span>
      </div>
      <div className="junnu-header-tools">
        {session ? (
          <button
            className={rosterOpen ? "active" : ""}
            type="button"
            title="People"
            aria-expanded={rosterOpen}
            onClick={() => setRosterOpen((value) => !value)}
          >
            <UsersRound size={19} />
            <span>{`People${liveParticipantCount ? ` (${liveParticipantCount})` : ""}`}</span>
          </button>
        ) : null}
        <span className="junnu-large-room__badge">Large class</span>
      </div>
    </header>
  );

  if (error) {
    return (
      <div className="junnu-stage junnu-stage--teams junnu-stage--ocean junnu-large-room">
        {header}
        <div className="junnu-large-room__frame junnu-large-room__frame--error" role="alert">
          <strong>Large class room unavailable</strong>
          <p>{error}</p>
          <div className="junnu-large-room__actions">
            <button
              className="junnu-share-btn"
              type="button"
              onClick={() => setAttempt((value) => value + 1)}
            >
              Try again
            </button>
            <button className="junnu-share-btn" type="button" onClick={onLeave}>
              Leave
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="junnu-stage junnu-stage--teams junnu-stage--ocean junnu-large-room">
      {header}
      <div className="junnu-large-room__frame" ref={frameRef}>
        {session ? (
          <LiveKitRoom
            token={session.token}
            serverUrl={session.serverUrl}
            connect
            audio
            video
            data-lk-theme="default"
            onConnected={() => {
              setError("");
              setStatus("Junnu HD connected");
            }}
            onDisconnected={(reason) => {
              setRosterOpen(false);
              setLiveParticipantCount(0);
              if (reason === DisconnectReason.CLIENT_INITIATED) {
                onLeave?.();
                return;
              }
              setSession(null);
              setStatus("Large-class connection closed.");
              setError("The large-class connection closed. You can try again or leave.");
            }}
            onError={(roomError) => {
              console.warn("Junnu large-class media error:", roomError);
            }}
          >
            <LargeRoomPresence onChange={setLiveParticipantCount} />
            <VideoConference />
            {rosterOpen ? <LargeRoomRoster onClose={() => setRosterOpen(false)} /> : null}
          </LiveKitRoom>
        ) : (
          <div className="junnu-large-room__frame--loading" role="status">
            <strong>Opening large class room…</strong>
            <span>Preparing secure media…</span>
          </div>
        )}
      </div>
    </div>
  );
}
