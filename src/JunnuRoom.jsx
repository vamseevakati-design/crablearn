import { useEffect, useRef, useState } from "react";
import { SelfieSegmentation } from "@mediapipe/selfie_segmentation";
import { Camera, Hand, LayoutPanelTop, Mic, MicOff, MonitorUp, PhoneOff, SmilePlus, UsersRound, MessageCircle, Settings, VideoOff, Paperclip, Pencil, Highlighter, Eraser, Type, StickyNote, Minus, Square, Circle, MousePointer2, Undo2, Redo2, ChevronLeft, ChevronRight, X, Grid2x2, MoreVertical, Save, FileText } from "lucide-react";
import { applyBoardOp, currentPage, normalizeBoard } from "../shared/junnuBoard.js";

const AUDIO_CONSTRAINTS = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
  channelCount: 1
};

const VIDEO_CONSTRAINTS = {
  aspectRatio: { ideal: 1.777 },
  width: { min: 1280, ideal: 1920, max: 1920 },
  height: { min: 720, ideal: 1080, max: 1080 },
  frameRate: { ideal: 30, max: 60 },
  facingMode: "user"
};

const BOARD_COLORS = ["#111827", "#dc2626", "#2563eb", "#059669", "#d97706"];
const JUNNU_CAPTURE_HANDLE = "crablearn-junnu-room";

function shouldOffer(localId, remoteId) {
  return String(localId) < String(remoteId);
}

function junnuWsUrl(apiBaseUrl, wsPath = "/junnu-ws") {
  const path = wsPath.startsWith("/") ? wsPath : `/${wsPath}`;
  if (apiBaseUrl) {
    const base = new URL(apiBaseUrl, window.location.origin);
    base.protocol = base.protocol === "https:" ? "wss:" : "ws:";
    base.pathname = path;
    base.search = "";
    return base.toString();
  }
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.host}${path}`;
}

function junnuAssetUrl(url, apiBaseUrl) {
  const value = String(url || "");
  if (!value || value.startsWith("data:") || /^[a-z][a-z0-9+.-]*:\/\//i.test(value)) {
    return value;
  }
  if (value.startsWith("/") && apiBaseUrl) {
    return `${String(apiBaseUrl).replace(/\/+$/, "")}${value}`;
  }
  return value;
}

async function requestMediaWithTimeout(constraints, timeoutMs = 8000) {
  const request = navigator.mediaDevices.getUserMedia(constraints).catch(() => null);
  const timeout = new Promise((resolve) => window.setTimeout(() => resolve(null), timeoutMs));
  const stream = await Promise.race([request, timeout]);
  if (!stream) {
    request.then((lateStream) => lateStream?.getTracks().forEach((track) => track.stop()));
  }
  return stream;
}

function pointFromEvent(event, canvas) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) / rect.width,
    y: (event.clientY - rect.top) / rect.height
  };
}

function paintBackground(ctx, width, height, kind) {
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  if (kind === "ruled") {
    ctx.strokeStyle = "#e2e8f0";
    ctx.lineWidth = 1;
    const step = height / 22;
    for (let y = step; y < height; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
  }
  if (kind === "graph") {
    ctx.strokeStyle = "#dbeafe";
    ctx.lineWidth = 1;
    const step = width / 24;
    for (let x = 0; x <= width; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = 0; y <= height; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
  }
}

function paintVideoBackground(ctx, width, height, kind) {
  const colors = kind === "dawn" ? ["#f97316", "#fef3c7"] : kind === "forest" ? ["#14532d", "#bbf7d0"] : ["#075985", "#a5f3fc"];
  const gradient = ctx.createLinearGradient(0, 0, width, height);
  gradient.addColorStop(0, colors[0]);
  gradient.addColorStop(1, colors[1]);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);
}

function distance(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

function chaikin(points, rounds = 2) {
  let next = points;
  for (let pass = 0; pass < rounds; pass += 1) {
    if (next.length < 3) {
      break;
    }
    const smoothed = [next[0]];
    for (let i = 0; i < next.length - 1; i += 1) {
      const a = next[i];
      const b = next[i + 1];
      smoothed.push({ x: 0.75 * a.x + 0.25 * b.x, y: 0.75 * a.y + 0.25 * b.y });
      smoothed.push({ x: 0.25 * a.x + 0.75 * b.x, y: 0.25 * a.y + 0.75 * b.y });
    }
    smoothed.push(next[next.length - 1]);
    next = smoothed;
  }
  return next;
}

function paintStroke(ctx, stroke, width, height) {
  if (!stroke?.points?.length) {
    return;
  }
  const pts = stroke.points.map((point) => ({ x: point.x * width, y: point.y * height }));
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const highlight = stroke.mode === "highlight";
  ctx.globalAlpha = highlight ? 0.35 : 1;
  ctx.globalCompositeOperation = stroke.mode === "erase" ? "destination-out" : "source-over";
  ctx.lineWidth = Math.max(2.4, (Number(stroke.size) || 3) * (width / 720) * (highlight ? 2.4 : 1));
  ctx.strokeStyle = stroke.color || "#111827";
  ctx.beginPath();
  if (pts.length === 1) {
    ctx.arc(pts[0].x, pts[0].y, ctx.lineWidth / 2, 0, Math.PI * 2);
    ctx.fillStyle = ctx.strokeStyle;
    ctx.fill();
  } else if (pts.length === 2) {
    ctx.moveTo(pts[0].x, pts[0].y);
    ctx.lineTo(pts[1].x, pts[1].y);
    ctx.stroke();
  } else {
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length - 1; i += 1) {
      const midX = (pts[i].x + pts[i + 1].x) / 2;
      const midY = (pts[i].y + pts[i + 1].y) / 2;
      ctx.quadraticCurveTo(pts[i].x, pts[i].y, midX, midY);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last.x, last.y);
    ctx.stroke();
  }
  ctx.restore();
}

function paintShape(ctx, shape, width, height) {
  const x1 = shape.x1 * width;
  const y1 = shape.y1 * height;
  const x2 = shape.x2 * width;
  const y2 = shape.y2 * height;
  ctx.save();
  ctx.strokeStyle = shape.color || "#111827";
  ctx.lineWidth = Math.max(2, (Number(shape.size) || 3) * (width / 720));
  ctx.beginPath();
  if (shape.kind === "line") {
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
  } else if (shape.kind === "ellipse") {
    ctx.ellipse((x1 + x2) / 2, (y1 + y2) / 2, Math.abs(x2 - x1) / 2, Math.abs(y2 - y1) / 2, 0, 0, Math.PI * 2);
  } else {
    ctx.rect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
  }
  ctx.stroke();
  ctx.restore();
}

function paintPage(canvas, page) {
  if (!canvas) {
    return;
  }
  const ctx = canvas.getContext("2d");
  const width = canvas.width;
  const height = canvas.height;
  paintBackground(ctx, width, height, page?.background || "white");
  (page?.strokes || []).forEach((stroke) => paintStroke(ctx, stroke, width, height));
  (page?.shapes || []).forEach((shape) => paintShape(ctx, shape, width, height));
  (page?.texts || []).forEach((item) => {
    if (item.sticky) {
      const x = item.x * width;
      const y = item.y * height;
      const size = Math.max(16, (Number(item.size) || 18) * (width / 900));
      ctx.fillStyle = "#fef08a";
      ctx.fillRect(x - 12, y - size, Math.min(width * 0.28, Math.max(120, item.text.length * size * 0.6)), size * 1.55);
    }
    ctx.fillStyle = item.color || "#111827";
    ctx.font = `${Math.max(16, (Number(item.size) || 18) * (width / 900))}px sans-serif`;
    ctx.fillText(item.text, item.x * width, item.y * height);
  });
}

function downloadDataUrl(dataUrl, filename) {
  const link = document.createElement("a");
  link.href = dataUrl;
  link.download = filename;
  link.click();
}

async function applyCrystalSenders(pc) {
  for (const sender of pc.getSenders()) {
    if (sender.track?.kind !== "video") {
      continue;
    }
    sender.track.contentHint = "detail";
    const params = sender.getParameters();
    if (!params.encodings?.length) {
      params.encodings = [{}];
    }
    params.encodings[0].maxBitrate = 4500000;
    params.encodings[0].maxFramerate = 30;
    params.degradationPreference = "maintain-resolution";
    try {
      await sender.setParameters(params);
    } catch (_error) {
      // Some browsers reject bitrate hints; HD capture still applies.
    }
  }
}

export default function JunnuRoom({ apiBaseUrl, roomId, displayName, identifier, password, title, waitingFor, userRole, invite = null, onLeave }) {
  const localVideoRef = useRef(null);
  const boardRef = useRef(null);
  const peerIdRef = useRef(`p-${typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`}`);
  const afterRef = useRef(0);
  const peersRef = useRef(new Map());
  const streamRef = useRef(null);
  const screenStreamRef = useRef(null);
  const virtualStreamRef = useRef(null);
  const videoBackgroundRef = useRef("none");
  const shareModeRef = useRef("camera");
  const presenterRef = useRef(null);
  const meetingMenuRef = useRef(null);
  const statusLockRef = useRef(0);
  const roomTokenRef = useRef("");
  const sendBoardRef = useRef(async () => {});
  const sendControlRef = useRef(async () => {});
  const sendChatRef = useRef(async () => {});
  const boardStateRef = useRef(normalizeBoard(null));
  const drawingRef = useRef(null);
  const laserTimerRef = useRef(null);
  const iceServersRef = useRef([{ urls: ["stun:stun.l.google.com:19302"] }]);
  const wsReadyRef = useRef(false);
  const connectionsRef = useRef(new Map());
  const notesEditorRef = useRef(null);
  const notesSendTimerRef = useRef(null);
  const [status, setStatus] = useState("Starting Junnu…");
  const [remoteTiles, setRemoteTiles] = useState([]);
  const [tool, setTool] = useState("pen");
  const [color, setColor] = useState("#111827");
  const [brush, setBrush] = useState(4);
  const [laser, setLaser] = useState(null);
  const [textDraft, setTextDraft] = useState(null);
  const [snapshots, setSnapshots] = useState([]);
  const [aiStatus, setAiStatus] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [shareMode, setShareMode] = useState("camera");
  const [workspace, setWorkspace] = useState("notes");
  // Keep the meeting stage unobstructed on launch; Profile settings opens only when requested from the meeting rail.
  const [profileOpen, setProfileOpen] = useState(false);
  const [presenceStatus, setPresenceStatus] = useState("Available");
  const [meetingMenuOpen, setMeetingMenuOpen] = useState(false);
  const [theme, setTheme] = useState("ocean");
  const [videoBackground, setVideoBackground] = useState("none");
  const [cameraReady, setCameraReady] = useState(false);
  const [audioEnabled, setAudioEnabled] = useState(true);
  const [videoEnabled, setVideoEnabled] = useState(true);
  const [chatMessages, setChatMessages] = useState([]);
  const [chatText, setChatText] = useState("");
  const [replyTo, setReplyTo] = useState(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [peopleOpen, setPeopleOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [sharedNotes, setSharedNotes] = useState("");
  const [handRaised, setHandRaised] = useState(false);
  const [raisedHands, setRaisedHands] = useState({});
  const [reactionPickerOpen, setReactionPickerOpen] = useState(false);
  const [reactionBurst, setReactionBurst] = useState([]);
  const [sharedFiles, setSharedFiles] = useState([]);
  const [inviteCopied, setInviteCopied] = useState(false);
  const [presenter, setPresenter] = useState(null);
  const [boardMeta, setBoardMeta] = useState({
    pageIndex: 0,
    pageCount: 1,
    canUndo: false,
    canRedo: false,
    background: "white"
  });
  function applyPresenter(nextPresenter) {
    presenterRef.current = nextPresenter;
    setPresenter(nextPresenter);
  }
  function setNotice(message, duration = 4000) {
    statusLockRef.current = Date.now() + duration;
    setStatus(message);
  }
  const initials = String(displayName || "J").trim().split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase();
  const inviteLink = String(invite?.link || "").trim();
  const invitePhoneDigits = String(invite?.phone || "").replace(/\D/g, "");
  const inviteWhatsAppNumber = invitePhoneDigits.length === 10 ? `91${invitePhoneDigits}` : invitePhoneDigits;
  const inviteMessage = inviteLink ? `Join my Crab Learn live class: ${inviteLink}` : "";
  const inviteWhatsAppHref = inviteLink
    ? `https://wa.me/${inviteWhatsAppNumber}?text=${encodeURIComponent(inviteMessage)}`
    : "";
  const inviteEmailHref = inviteLink
    ? `mailto:${String(invite?.email || "")}?subject=${encodeURIComponent("Crab Learn live class")}&body=${encodeURIComponent(inviteMessage)}`
    : "";

  async function copyInviteLink() {
    if (!inviteLink) {
      return;
    }
    try {
      await navigator.clipboard.writeText(inviteLink);
      setInviteCopied(true);
      window.setTimeout(() => setInviteCopied(false), 2000);
    } catch (_error) {
      setInviteCopied(false);
    }
  }

  function toggleHand() {
    const next = !handRaised;
    setHandRaised(next);
    sendChatRef.current("hand", { raised: next, name: displayName });
    setNotice(next ? "Your hand is raised. Everyone in the room can see it." : "Hand lowered.", 3000);
  }

  function sendReaction(emoji) {
    sendChatRef.current("reaction", { emoji, name: displayName });
    setReactionBurst((current) => [...current.slice(-5), { id: `${peerIdRef.current || "me"}-${Date.now()}`, emoji, name: displayName }]);
    setReactionPickerOpen(false);
  }

  useEffect(() => {
    if (!meetingMenuOpen) {
      return undefined;
    }
    const handlePointerDown = (event) => {
      if (meetingMenuRef.current && !meetingMenuRef.current.contains(event.target)) {
        setMeetingMenuOpen(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setMeetingMenuOpen(false);
      }
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [meetingMenuOpen]);

  useEffect(() => {
    if (!reactionBurst.length) {
      return undefined;
    }
    const timer = window.setTimeout(() => setReactionBurst((current) => current.slice(1)), 3200);
    return () => window.clearTimeout(timer);
  }, [reactionBurst]);

  function syncLocalSenders(pc) {
    const cameraStream = streamRef.current;
    const screenStream = screenStreamRef.current;
    const activeStream = shareModeRef.current === "screen" && screenStream ? screenStream : cameraStream;
    const activeVideo = (shareModeRef.current === "camera" ? virtualStreamRef.current?.getVideoTracks?.()[0] : null) || activeStream?.getVideoTracks?.()[0] || null;
    const activeAudio = cameraStream?.getAudioTracks?.()[0] || null;
    if (activeVideo) {
      const currentSender = pc.getSenders().find((sender) => sender.track?.kind === "video");
      if (currentSender) {
        currentSender.replaceTrack(activeVideo).catch(() => {});
      } else {
        pc.addTrack(activeVideo, activeStream);
      }
    }
    if (activeAudio) {
      const currentSender = pc.getSenders().find((sender) => sender.track?.kind === "audio");
      if (currentSender) {
        currentSender.replaceTrack(activeAudio).catch(() => {});
      } else {
        pc.addTrack(activeAudio, cameraStream);
      }
    }
  }

  function toggleAudio() {
    const nextEnabled = !audioEnabled;
    streamRef.current?.getAudioTracks().forEach((track) => {
      track.enabled = nextEnabled;
    });
    setAudioEnabled(nextEnabled);
  }

  function toggleVideo() {
    const nextEnabled = !videoEnabled;
    streamRef.current?.getVideoTracks().forEach((track) => {
      track.enabled = nextEnabled;
    });
    screenStreamRef.current?.getVideoTracks().forEach((track) => {
      track.enabled = nextEnabled;
    });
    setVideoEnabled(nextEnabled);
  }

  function syncMeta() {
    const board = boardStateRef.current;
    setBoardMeta({
      pageIndex: board.pageIndex,
      pageCount: board.pages.length,
      canUndo: Boolean(board.undo?.length),
      canRedo: Boolean(board.redo?.length),
      background: currentPage(board).background || "white"
    });
  }

  function applyChatMessage(message) {
    if (message.type === "chat" && message.data?.id) {
      setChatMessages((items) => items.some((item) => item.id === message.data.id) ? items : [...items, {
        ...message.data,
        from: message.from,
        name: message.data.name || peersRef.current.get(message.from) || "Classmate"
      }]);
    }
    if (message.type === "chat-reaction" && message.data?.messageId) {
      setChatMessages((items) => items.map((item) => item.id !== message.data.messageId ? item : {
        ...item,
        reactions: {
          ...(item.reactions || {}),
          [message.data.emoji]: [...new Set([...(item.reactions?.[message.data.emoji] || []), message.from])]
        }
      }));
    }
    if (message.type === "file" && message.data?.id) {
      setSharedFiles((items) => items.some((item) => item.id === message.data.id) ? items : [...items, message.data]);
    }
  }

  async function shareFile(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || file.size > 6 * 1024 * 1024) {
      return;
    }
    const data = await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.readAsDataURL(file);
    });
    const payload = await fetch(`${apiBaseUrl}/api/junnu/file`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        identifier,
        password,
        roomToken: roomTokenRef.current || undefined,
        peerId: peerIdRef.current,
        roomId,
        file: { name: file.name, size: file.size, data }
      })
    }).then((response) => response.json());
    if (payload.file) {
      setSharedFiles((items) => [...items, payload.file]);
    }
  }

  function submitChat(event) {
    event.preventDefault();
    const text = chatText.trim();
    if (!text) {
      return;
    }
    const message = {
      id: `chat-${peerIdRef.current}-${Date.now()}`,
      text,
      replyTo: replyTo?.id || null,
      name: displayName
    };
    applyChatMessage({ type: "chat", from: peerIdRef.current, data: message });
    sendChatRef.current("chat", message);
    setChatText("");
    setReplyTo(null);
  }

  useEffect(() => {
    const cameraStream = streamRef.current;
    if (!cameraStream || videoBackgroundRef.current === "none") {
      virtualStreamRef.current?.getTracks().forEach((track) => track.stop());
      virtualStreamRef.current = null;
      if (localVideoRef.current && shareModeRef.current === "camera") {
        localVideoRef.current.srcObject = cameraStream || null;
      }
      connectionsRef.current.forEach((item) => syncLocalSenders(item.pc));
      return undefined;
    }

    const source = document.createElement("video");
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    let cancelled = false;
    let frameId = 0;
    let processing = false;
    let lastFrameAt = 0;
    const segmentation = new SelfieSegmentation({
      locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/selfie_segmentation/${file}`
    });

    segmentation.setOptions({ modelSelection: 1 });
    segmentation.onResults((results) => {
      if (cancelled || !context) {
        return;
      }
      context.save();
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.drawImage(results.segmentationMask, 0, 0, canvas.width, canvas.height);
      context.globalCompositeOperation = "source-in";
      context.drawImage(results.image, 0, 0, canvas.width, canvas.height);
      context.globalCompositeOperation = "destination-atop";
      paintVideoBackground(context, canvas.width, canvas.height, videoBackgroundRef.current);
      context.restore();
    });

    source.srcObject = cameraStream;
    source.muted = true;
    source.playsInline = true;
    source.play().then(() => {
      if (cancelled) {
        return;
      }
      const sourceWidth = source.videoWidth || 1280;
      const sourceHeight = source.videoHeight || 720;
      canvas.width = Math.min(sourceWidth, 640);
      canvas.height = Math.round(canvas.width * sourceHeight / sourceWidth);
      const virtualStream = canvas.captureStream(15);
      virtualStreamRef.current = virtualStream;
      if (localVideoRef.current && shareModeRef.current === "camera") {
        localVideoRef.current.srcObject = virtualStream;
      }
      connectionsRef.current.forEach((item) => syncLocalSenders(item.pc));
      const render = async (timestamp) => {
        if (cancelled) {
          return;
        }
        if (!processing && timestamp - lastFrameAt >= 66) {
          processing = true;
          lastFrameAt = timestamp;
          try {
            await segmentation.send({ image: source });
          } catch (_error) {
          } finally {
            processing = false;
          }
        }
        frameId = requestAnimationFrame(render);
      };
      frameId = requestAnimationFrame(render);
    }).catch(() => {});

    return () => {
      cancelled = true;
      cancelAnimationFrame(frameId);
      segmentation.close();
      virtualStreamRef.current?.getTracks().forEach((track) => track.stop());
      virtualStreamRef.current = null;
      connectionsRef.current.forEach((item) => syncLocalSenders(item.pc));
    };
  }, [cameraReady, videoBackground === "none"]);

  function redraw() {
    paintPage(boardRef.current, currentPage(boardStateRef.current));
    syncMeta();
  }

  async function toggleScreenShare() {
    if (shareModeRef.current === "screen" && screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((track) => track.stop());
      screenStreamRef.current = null;
      shareModeRef.current = "camera";
      setShareMode("camera");
      applyPresenter(null);
      sendControlRef.current({ active: false });
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = virtualStreamRef.current || streamRef.current || null;
      }
      connectionsRef.current.forEach((item) => syncLocalSenders(item.pc));
      setNotice("Camera is back on. Whiteboard remains live.", 3000);
      return;
    }
    const currentPresenter = presenterRef.current;
    if (currentPresenter && currentPresenter.peerId !== peerIdRef.current) {
      setNotice(`${currentPresenter.name || "Someone else"} is already presenting. Stop their share before sharing your screen.`, 5000);
      return;
    }
    try {
      try {
        navigator.mediaDevices?.setCaptureHandleConfig?.({
          handle: JUNNU_CAPTURE_HANDLE,
          exposeOrigin: false,
          permittedOrigins: ["*"]
        });
      } catch (_error) {
        // Capture-handle detection is a Chromium enhancement; ignore if unavailable.
      }
      const capture = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: 30 },
        audio: false,
        preferCurrentTab: false,
        selfBrowserSurface: "exclude",
        monitorTypeSurfaces: "exclude"
      });
      const videoTrack = capture.getVideoTracks()[0];
      if (!videoTrack) {
        throw new Error("No display video track was captured.");
      }
      let displaySurface = "";
      try {
        displaySurface = videoTrack.getSettings?.().displaySurface || "";
      } catch (_error) {
        displaySurface = "";
      }
      if (displaySurface === "monitor") {
        capture.getTracks().forEach((track) => track.stop());
        setNotice("Screen share stopped: choose a specific window or tab instead of the entire screen so the class does not show itself.", 6000);
        return;
      }
      let capturedHandle = null;
      try {
        capturedHandle = videoTrack.getCaptureHandle?.() || null;
      } catch (_error) {
        capturedHandle = null;
      }
      if (capturedHandle?.handle === JUNNU_CAPTURE_HANDLE) {
        capture.getTracks().forEach((track) => track.stop());
        setNotice("Screen share stopped: you selected this Junnu window. Choose another window or tab so the class is not mirrored.", 6000);
        return;
      }
      const remotePresenter = presenterRef.current;
      if (remotePresenter && remotePresenter.peerId !== peerIdRef.current) {
        capture.getTracks().forEach((track) => track.stop());
        setNotice(`${remotePresenter.name || "Someone else"} started presenting. Choose another time to share your screen.`, 6000);
        return;
      }
      videoTrack.onended = () => {
        if (screenStreamRef.current === capture) {
          toggleScreenShare();
        }
      };
      screenStreamRef.current = capture;
      shareModeRef.current = "screen";
      setShareMode("screen");
      applyPresenter({ peerId: peerIdRef.current, name: displayName });
      sendControlRef.current({ active: true, name: displayName });
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = capture;
      }
      connectionsRef.current.forEach((item) => syncLocalSenders(item.pc));
      setNotice("Screen share is live. Camera preview is hidden while presenting; click Share again to stop.", 5000);
    } catch (_error) {
      setNotice("Screen share was blocked. Your camera remains active.", 5000);
    }
  }

  function applyLocalOp(op, fromSelf = false) {
    if (!op || op.action === "laser") {
      return;
    }
    if (fromSelf && (op.action === "move" || op.action === "end" || op.action === "shape-move")) {
      redraw();
      return;
    }
    boardStateRef.current = applyBoardOp(boardStateRef.current, op);
    redraw();
  }

  useEffect(() => {
    const canvas = boardRef.current;
    if (!canvas) {
      return undefined;
    }
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const nextWidth = Math.max(960, Math.round(rect.width * 2));
      const nextHeight = Math.max(540, Math.round(rect.height * 2));
      if (canvas.width !== nextWidth || canvas.height !== nextHeight) {
        canvas.width = nextWidth;
        canvas.height = nextHeight;
        redraw();
      }
    };
    resize();
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, [workspace]);

  useEffect(() => {
    let cancelled = false;
    const connections = new Map();
    const iceQueues = new Map();
    // Junnu rooms default to the durable polling transport. A non-Vercel API
    // advertises WebSocket signaling in its join response for lower-latency,
    // lower-request-rate signaling while retaining polling as the fallback.
    let directRoom = true;
    let socketPath = "/junnu-ws";
    connectionsRef.current = connections;
    let socket;
    let pollInFlight = false;
    let socketReconnectTimer = null;
    let socketRetry = 0;
    let pollRequestId = 0;
    const pendingPolls = new Map();
    const seenSignalIds = new Set();
    const seenSignalOrder = [];

    function markSignalSeen(message) {
      if (!message || message.id == null) {
        return true;
      }
      const key = String(message.id);
      if (seenSignalIds.has(key)) {
        return false;
      }
      seenSignalIds.add(key);
      seenSignalOrder.push(key);
      if (seenSignalOrder.length > 1000) {
        seenSignalIds.delete(seenSignalOrder.shift());
      }
      return true;
    }

    function pollOverSocket(after) {
      return new Promise((resolve, reject) => {
        if (!socket || socket.readyState !== WebSocket.OPEN || !wsReadyRef.current) {
          reject(new Error("WebSocket polling is not available."));
          return;
        }
        const id = `poll-${++pollRequestId}`;
        const timer = window.setTimeout(() => {
          pendingPolls.delete(id);
          reject(new Error("WebSocket poll timed out."));
        }, 15000);
        pendingPolls.set(id, { resolve, reject, timer });
        try {
          socket.send(JSON.stringify({ type: "poll", id, after }));
        } catch (error) {
          window.clearTimeout(timer);
          pendingPolls.delete(id);
          reject(error);
        }
      });
    }

    function rejectPendingPolls(error) {
      for (const [id, entry] of pendingPolls) {
        window.clearTimeout(entry.timer);
        entry.reject(error);
        pendingPolls.delete(id);
      }
    }

    function updateTiles() {
      setRemoteTiles([...connections.entries()].map(([peerId, item]) => ({
        peerId,
        name: item.name || "Classmate",
        stream: item.stream
      })));
    }

    async function post(path, body) {
      const response = await fetch(`${apiBaseUrl}${path}`, {
        method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...body,
        role: userRole,
        roomToken: roomTokenRef.current || undefined
      })
      });
      const contentType = response.headers.get("content-type") || "";
      if (!contentType.includes("application/json")) {
        throw new Error(`Junnu server returned an invalid response (${response.status}).`);
      }
      const payload = await response.json();
      if (!response.ok || payload?.ok === false) {
        throw new Error(payload?.message || "Junnu request failed.");
      }
      return payload;
    }

    function setConnectionStatus(message) {
      if (Date.now() >= statusLockRef.current) {
        setStatus(message);
      }
    }

    async function sendSignal(to, type, data) {
      if (socket?.readyState === WebSocket.OPEN && wsReadyRef.current) {
        socket.send(JSON.stringify({
          type: "signal",
          to,
          signalType: type,
          data
        }));
        return;
      }
      await post("/api/junnu/signal", {
        identifier,
        password,
        roomId,
        from: peerIdRef.current,
        to,
        type,
        data
      });
    }

    sendBoardRef.current = (data) => sendSignal("*", "board", data);
    sendControlRef.current = (data) => sendSignal("*", "presenter", data);
    sendChatRef.current = (type, data) => sendSignal("*", type, data);

    function attachLocal(pc) {
      const stream = streamRef.current;
      if (!stream) {
        return;
      }
      stream.getTracks().forEach((track) => {
        if (track.kind === "video") {
          track.contentHint = "detail";
        }
        if (!pc.getSenders().some((sender) => sender.track === track)) {
          pc.addTrack(track, stream);
        }
      });
      syncLocalSenders(pc);
      applyCrystalSenders(pc);
    }

    async function flushIce(peerId) {
      const pc = connections.get(peerId)?.pc;
      const queued = iceQueues.get(peerId) || [];
      if (!pc?.remoteDescription) {
        return;
      }
      iceQueues.set(peerId, []);
      for (const candidate of queued) {
        try {
          await pc.addIceCandidate(candidate);
        } catch (_error) {
          // Ignore stale candidates after a renegotiation.
        }
      }
    }

    function ensureConnection(peerId, name) {
      const existing = connections.get(peerId);
      if (existing) {
        existing.name = name || existing.name;
        return existing.pc;
      }
      const pc = new RTCPeerConnection({ iceServers: iceServersRef.current });
      const entry = { pc, name: name || "Classmate", stream: null };
      connections.set(peerId, entry);
      iceQueues.set(peerId, []);
      attachLocal(pc);
      pc.onicecandidate = (event) => {
        if (event.candidate) {
          sendSignal(peerId, "ice", event.candidate.toJSON()).catch(() => {});
        }
      };
      pc.ontrack = (event) => {
        entry.stream = event.streams[0] || new MediaStream([event.track]);
        updateTiles();
        setConnectionStatus("Junnu HD connected");
      };
      pc.onconnectionstatechange = () => {
        if (["failed", "disconnected", "closed"].includes(pc.connectionState) && connections.size < 2) {
          setConnectionStatus("Waiting for the other person to join Junnu…");
        }
      };
      updateTiles();
      return pc;
    }

    async function makeOffer(peerId, name) {
      const pc = ensureConnection(peerId, name);
      if (pc.signalingState !== "stable") {
        return;
      }
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await sendSignal(peerId, "offer", offer);
    }

    async function handleMessage(message) {
      if (message.type === "presenter") {
        const incomingActive = Boolean(message.data?.active);
        const incomingPresenter = {
          peerId: message.from,
          name: message.data.name || peersRef.current.get(message.from) || "Presenter"
        };
        if (incomingActive && message.from !== peerIdRef.current && shareModeRef.current === "screen") {
          // Both sides started sharing around the same time. Keep exactly one
          // share by using a stable peer-id tie-break.
          if (String(peerIdRef.current) < String(message.from)) {
            applyPresenter({ peerId: peerIdRef.current, name: displayName });
            sendControlRef.current({ active: true, name: displayName });
            return;
          }
          toggleScreenShare();
          applyPresenter(incomingPresenter);
          setNotice(`${incomingPresenter.name} is presenting. Your screen share was stopped to avoid mirroring.`, 6000);
          return;
        }
        if (!incomingActive) {
          if (presenterRef.current?.peerId === message.from) {
            applyPresenter(null);
          }
          return;
        }
        applyPresenter(incomingPresenter);
        return;
      }
      if (message.type === "board") {
        if (message.data?.action === "laser") {
          setLaser({ x: message.data.x, y: message.data.y });
          clearTimeout(laserTimerRef.current);
          laserTimerRef.current = setTimeout(() => setLaser(null), 700);
          return;
        }
        applyLocalOp(message.data);
        return;
      }
      if (message.type === "shared-notes") {
        setSharedNotes(String(message.data?.content || "").slice(0, 20000));
        return;
      }
      if (["chat", "chat-reaction", "file"].includes(message.type)) {
        applyChatMessage(message);
        return;
      }
      if (message.type === "hand") {
        const name = message.data?.name || peersRef.current.get(message.from) || "Participant";
        setRaisedHands((current) => {
          const next = { ...current };
          if (message.data?.raised) {
            next[message.from] = name;
          } else {
            delete next[message.from];
          }
          return next;
        });
        if (message.data?.raised) {
          setNotice(`${name} raised a hand.`, 4000);
        }
        return;
      }
      if (message.type === "reaction") {
        const emoji = String(message.data?.emoji || "👍").slice(0, 8);
        const name = message.data?.name || peersRef.current.get(message.from) || "Participant";
        setReactionBurst((current) => [...current.slice(-5), { id: `${message.from}-${Date.now()}`, emoji, name }]);
        return;
      }
      if (message.type === "leave") {
        const item = connections.get(message.from);
        item?.pc.close();
        connections.delete(message.from);
        iceQueues.delete(message.from);
        setRaisedHands((current) => {
          if (!(message.from in current)) {
            return current;
          }
          const next = { ...current };
          delete next[message.from];
          return next;
        });
        updateTiles();
        if (!connections.size) {
          setConnectionStatus("Waiting for the other person to join Junnu…");
        }
        return;
      }
      if (message.type === "offer") {
        const pc = ensureConnection(message.from, peersRef.current.get(message.from));
        await pc.setRemoteDescription(new RTCSessionDescription(message.data));
        await flushIce(message.from);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        await sendSignal(message.from, "answer", answer);
        return;
      }
      if (message.type === "answer") {
        const pc = connections.get(message.from)?.pc;
        if (!pc) {
          return;
        }
        await pc.setRemoteDescription(new RTCSessionDescription(message.data));
        await flushIce(message.from);
        return;
      }
      if (message.type === "ice" && message.data) {
        const pc = connections.get(message.from)?.pc;
        if (!pc?.remoteDescription) {
          const queued = iceQueues.get(message.from) || [];
          queued.push(message.data);
          iceQueues.set(message.from, queued);
          return;
        }
        try {
          await pc.addIceCandidate(message.data);
        } catch (_error) {
          // Drop candidates that arrive after the peer left.
        }
      }
    }

    async function syncPeers(list) {
      const seen = new Set(list.map((item) => item.peerId));
      list.forEach((item) => peersRef.current.set(item.peerId, item.name));
      for (const peer of list) {
        if (shouldOffer(peerIdRef.current, peer.peerId) && !connections.has(peer.peerId)) {
          await makeOffer(peer.peerId, peer.name);
        }
      }
      for (const [peerId, item] of connections) {
        if (!seen.has(peerId)) {
          item.pc.close();
          connections.delete(peerId);
        }
      }
      updateTiles();
    }

    function scheduleSocketReconnect() {
      if (cancelled || directRoom || socketReconnectTimer) {
        return;
      }
      const delay = Math.min(15000, 1000 * 2 ** Math.min(socketRetry, 4));
      socketRetry += 1;
      socketReconnectTimer = window.setTimeout(() => {
        socketReconnectTimer = null;
        if (!cancelled) {
          openSocket();
        }
      }, delay);
    }

    function openSocket() {
      if (directRoom) {
        return;
      }
      if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) {
        return;
      }
      try {
        socket = new WebSocket(junnuWsUrl(apiBaseUrl, socketPath));
      } catch (_error) {
        scheduleSocketReconnect();
        return;
      }
      socket.onopen = () => {
        socket.send(JSON.stringify({
          type: "hello",
          identifier,
          password,
          role: userRole,
          roomToken: roomTokenRef.current || undefined,
          roomId,
          peerId: peerIdRef.current
        }));
      };
      socket.onmessage = (event) => {
        let payload;
        try {
          payload = JSON.parse(event.data);
        } catch (_error) {
          return;
        }
        if (payload.kind === "ready") {
          socketRetry = 0;
          wsReadyRef.current = true;
          return;
        }
        if (payload.kind === "poll") {
          const entry = pendingPolls.get(String(payload.id));
          if (!entry) {
            return;
          }
          pendingPolls.delete(String(payload.id));
          window.clearTimeout(entry.timer);
          if (payload.error) {
            entry.reject(new Error(String(payload.error)));
          } else {
            entry.resolve(payload.payload);
          }
          return;
        }
        if (payload.kind === "signal" && payload.message && markSignalSeen(payload.message)) {
          handleMessage(payload.message);
        }
      };
      socket.onclose = () => {
        wsReadyRef.current = false;
        rejectPendingPolls(new Error("WebSocket closed."));
        scheduleSocketReconnect();
      };
    }

    async function start() {
      setStatus("Opening Junnu… allow camera and mic if the browser asks.");
      let stream = await requestMediaWithTimeout({
        audio: AUDIO_CONSTRAINTS,
        video: VIDEO_CONSTRAINTS
      });
      if (!stream) {
        stream = await requestMediaWithTimeout({ audio: AUDIO_CONSTRAINTS, video: true }, 2500);
      }
      if (!stream) {
        setStatus("Camera and mic are unavailable. Joining the class with whiteboard access.");
      }
      if (cancelled) {
        stream?.getTracks().forEach((track) => track.stop());
        return;
      }
      if (stream) {
        stream.getVideoTracks().forEach((track) => {
          track.contentHint = "detail";
        });
        streamRef.current = stream;
        setCameraReady(true);
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = stream;
        }
      }
      const joined = await post("/api/junnu/join", {
        identifier,
        password,
        roomId,
        peerId: peerIdRef.current,
        name: displayName
      });
      if (cancelled) {
        return;
      }
      directRoom = !joined.wsSignaling;
      socketPath = joined.wsPath || "/junnu-ws";
      roomTokenRef.current = String(joined.roomToken || "");
      iceServersRef.current = joined.iceServers || iceServersRef.current;
      afterRef.current = joined.after || 0;
      boardStateRef.current = normalizeBoard(joined.board);
      setSnapshots(joined.snapshots || []);
      applyPresenter(joined.presenter || null);
      setChatMessages(joined.chat || []);
      setSharedFiles(joined.files || []);
      setSharedNotes(String(joined.notes || ""));
      redraw();
      setStatus(joined.peers?.length ? "Connecting Junnu HD…" : "Waiting for the other person to join Junnu…");
      openSocket();
      await syncPeers(joined.peers || []);

    async function poll() {
      if (cancelled || pollInFlight) {
        return;
      }
      pollInFlight = true;
      try {
          let snapshot;
          if (!directRoom && wsReadyRef.current && socket?.readyState === WebSocket.OPEN) {
            try {
              snapshot = await pollOverSocket(afterRef.current);
            } catch (_wsPollError) {
              if (cancelled) {
                throw _wsPollError;
              }
              snapshot = await post("/api/junnu/poll", {
                identifier,
                password,
                roomId,
                peerId: peerIdRef.current,
                after: afterRef.current
              });
            }
          } else {
            snapshot = await post("/api/junnu/poll", {
              identifier,
              password,
              roomId,
              peerId: peerIdRef.current,
              after: afterRef.current
            });
          }
          afterRef.current = snapshot.after || afterRef.current;
          iceServersRef.current = snapshot.iceServers || iceServersRef.current;
          if (snapshot.snapshots) {
            setSnapshots(snapshot.snapshots);
          }
          if (Object.prototype.hasOwnProperty.call(snapshot, "presenter")) {
            applyPresenter(snapshot.presenter || null);
          }
          await syncPeers(snapshot.peers || []);
          for (const message of snapshot.messages || []) {
            if (markSignalSeen(message)) {
              await handleMessage(message);
            }
          }
          const hasRemoteStream = [...connections.values()].some((item) => Boolean(item.stream));
          if (hasRemoteStream) {
            setConnectionStatus("Junnu HD connected");
          } else if ((snapshot.peers || []).length) {
            setConnectionStatus("Connecting Junnu HD…");
          } else {
            setConnectionStatus("Waiting for the other person to join Junnu…");
          }
        } catch (_error) {
          if (!cancelled) {
            setStatus("Junnu lost the class connection. Rejoining…");
          }
        } finally {
          pollInFlight = false;
        }
      }

      let pollTimer = null;
      const schedulePoll = () => {
        if (cancelled) {
          return;
        }
        const delay = directRoom ? 700 : (wsReadyRef.current ? 2000 : 700);
        pollTimer = window.setTimeout(async () => {
          if (cancelled) {
            return;
          }
          await poll();
          schedulePoll();
        }, delay);
      };
      await poll();
      schedulePoll();
      return () => window.clearTimeout(pollTimer);
    }

    let stopPoll = () => {};
    start()
      .then((cleanup) => {
        if (typeof cleanup === "function") {
          stopPoll = cleanup;
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setStatus(error.message || "Could not start Junnu.");
        }
      });

    return () => {
      cancelled = true;
      stopPoll();
      rejectPendingPolls(new Error("Junnu room closed."));
      if (socketReconnectTimer) {
        window.clearTimeout(socketReconnectTimer);
        socketReconnectTimer = null;
      }
      wsReadyRef.current = false;
      socket?.close();
      post("/api/junnu/leave", {
        identifier,
        password,
        roomId,
        peerId: peerIdRef.current
      }).catch(() => {});
      connections.forEach((item) => item.pc.close());
      connections.clear();
      connectionsRef.current = new Map();
      screenStreamRef.current?.getTracks().forEach((track) => track.stop());
      screenStreamRef.current = null;
      shareModeRef.current = "camera";
      setShareMode("camera");
      applyPresenter(null);
      streamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, [apiBaseUrl, roomId, displayName, identifier, password]);

  useEffect(() => {
    remoteTiles.forEach((tile) => {
      const node = document.getElementById(`junnu-remote-${tile.peerId}`);
      if (node && tile.stream && node.srcObject !== tile.stream) {
        node.srcObject = tile.stream;
      }
    });
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = virtualStreamRef.current || streamRef.current || null;
    }
  }, [remoteTiles, workspace]);

  useEffect(() => {
    if (workspace !== "notes") {
      return undefined;
    }
    const frame = window.requestAnimationFrame(() => redraw());
    return () => window.cancelAnimationFrame(frame);
  }, [workspace]);

  function emit(op) {
    applyLocalOp(op, true);
    sendBoardRef.current(op);
  }

  function onBoardPointerDown(event) {
    const canvas = boardRef.current;
    if (!canvas || textDraft) {
      return;
    }
    event.preventDefault();
    const point = pointFromEvent(event, canvas);
    if (tool === "text" || tool === "sticky") {
      setTextDraft({ ...point, value: "", sticky: tool === "sticky" });
      return;
    }
    if (tool === "laser") {
      sendBoardRef.current({ action: "laser", x: point.x, y: point.y });
      setLaser(point);
      return;
    }
    canvas.setPointerCapture(event.pointerId);
    const id = `s-${peerIdRef.current}-${Date.now()}`;
    if (["rect", "ellipse", "line"].includes(tool)) {
      drawingRef.current = { id, kind: tool };
      const op = { action: "shape-start", id, kind: tool, color, size: brush, x1: point.x, y1: point.y, x2: point.x, y2: point.y };
      boardStateRef.current = applyBoardOp(boardStateRef.current, op);
      redraw();
      sendBoardRef.current(op);
      return;
    }
    const mode = tool === "erase" ? "erase" : tool === "highlight" ? "highlight" : "pen";
    const stroke = { id, color, size: brush, mode, points: [point] };
    drawingRef.current = { ...stroke, pending: [] };
    const op = { action: "start", id, color, size: brush, mode, x: point.x, y: point.y };
    boardStateRef.current = applyBoardOp(boardStateRef.current, op);
    redraw();
    sendBoardRef.current(op);
  }

  function onBoardPointerMove(event) {
    const canvas = boardRef.current;
    const drawing = drawingRef.current;
    const point = canvas ? pointFromEvent(event, canvas) : null;
    if (tool === "laser" && point && event.buttons) {
      sendBoardRef.current({ action: "laser", x: point.x, y: point.y });
      setLaser(point);
      return;
    }
    if (!canvas || !drawing || !point) {
      return;
    }
    if (drawing.kind) {
      const op = { action: "shape-move", id: drawing.id, x2: point.x, y2: point.y };
      boardStateRef.current = applyBoardOp(boardStateRef.current, op);
      redraw();
      sendBoardRef.current(op);
      return;
    }
    drawing.pending.push(point);
    const page = currentPage(boardStateRef.current);
    const stroke = page.strokes.find((item) => item.id === drawing.id);
    const last = stroke?.points?.[stroke.points.length - 1];
    if (last && distance(last, point) < 0.006) {
      return;
    }
    if (stroke) {
      stroke.points.push(point);
    }
    redraw();
    const minBatch = wsReadyRef.current ? 1 : 3;
    if (drawing.pending.length >= minBatch) {
      const batch = drawing.pending.splice(0, drawing.pending.length);
      sendBoardRef.current({ action: "move", id: drawing.id, points: batch });
    }
  }

  function onBoardPointerUp(event) {
    const drawing = drawingRef.current;
    if (!drawing) {
      return;
    }
    if (drawing.pending?.length) {
      sendBoardRef.current({ action: "move", id: drawing.id, points: drawing.pending });
    }
    if (!drawing.kind) {
      sendBoardRef.current({ action: "end", id: drawing.id, points: [] });
      const page = currentPage(boardStateRef.current);
      const stroke = page.strokes.find((item) => item.id === drawing.id);
      if (stroke?.points?.length > 2) {
        const points = chaikin(stroke.points, 2);
        const op = { action: "smooth-stroke", id: drawing.id, points };
        boardStateRef.current = applyBoardOp(boardStateRef.current, op);
        redraw();
        sendBoardRef.current(op);
      }
    }
    drawingRef.current = null;
    try {
      boardRef.current?.releasePointerCapture(event.pointerId);
    } catch (_error) {
      // Capture may already be released.
    }
  }

  function commitText(event) {
    event.preventDefault();
    const draft = textDraft;
    setTextDraft(null);
    if (!draft?.value?.trim()) {
      return;
    }
    const op = {
      action: draft.sticky ? "sticky" : "text",
      id: `t-${peerIdRef.current}-${Date.now()}`,
      x: draft.x,
      y: draft.y,
      text: draft.value.trim(),
      color,
      size: Math.max(14, brush * 4)
    };
    boardStateRef.current = applyBoardOp(boardStateRef.current, op);
    redraw();
    sendBoardRef.current(op);
    setTextDraft(null);
  }

  function renderPageDataUrl(page) {
    const canvas = document.createElement("canvas");
    canvas.width = 1600;
    canvas.height = 900;
    paintPage(canvas, page);
    return canvas.toDataURL("image/png");
  }

  function savePng() {
    const page = currentPage(boardStateRef.current);
    downloadDataUrl(renderPageDataUrl(page), `Junnu-Board-${boardMeta.pageIndex + 1}.png`);
  }

  function savePdf() {
    const printWindow = window.open("", "junnu-board");
    if (!printWindow) {
      return;
    }
    const images = boardStateRef.current.pages.map((page, index) => `<img src="${renderPageDataUrl(page)}" alt="Board ${index + 1}" />`);
    printWindow.document.write(`<!doctype html><title>Junnu board</title><style>img{width:100%;page-break-after:always}</style>${images.join("")}</body>`);
    printWindow.document.close();
    printWindow.focus();
    printWindow.print();
  }

  async function makeWritingClear() {
    const page = currentPage(boardStateRef.current);
    if (!page.strokes.length) {
      setAiStatus("Write with the pen first, then click Make clear.");
      return;
    }
    setAiBusy(true);
    setAiStatus("Reading handwriting…");
    try {
      const canvas = document.createElement("canvas");
      canvas.width = 1600;
      canvas.height = 900;
      const ctx = canvas.getContext("2d");
      paintBackground(ctx, canvas.width, canvas.height, "white");
      page.strokes.forEach((stroke) => paintStroke(ctx, { ...stroke, size: Math.max(stroke.size || 4, 6) }, canvas.width, canvas.height));
      const { createWorker } = await import("tesseract.js");
      const worker = await createWorker("eng");
      await worker.setParameters({
        tessedit_char_whitelist: "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ+-×÷=().,/? "
      });
      const result = await worker.recognize(canvas);
      await worker.terminate();
      const text = String(result?.data?.text || "").replace(/\s+/g, " ").trim();
      if (!text) {
        setAiStatus("Could not read that writing. Try larger, slower letters, then Make clear again.");
        return;
      }
      const bounds = page.strokes.flatMap((stroke) => stroke.points);
      const xs = bounds.map((point) => point.x);
      const ys = bounds.map((point) => point.y);
      const op = {
        action: "ai-text",
        id: `ai-${peerIdRef.current}-${Date.now()}`,
        text,
        x: Math.max(0.06, Math.min(...xs)),
        y: Math.max(0.12, Math.min(...ys) + 0.04),
        color,
        size: 32
      };
      boardStateRef.current = applyBoardOp(boardStateRef.current, op);
      redraw();
      sendBoardRef.current(op);
      setAiStatus(`Cleared to: ${text}`);
    } catch (_error) {
      setAiStatus("AI text could not run in this browser. The pen is still smoothed as you write.");
    } finally {
      setAiBusy(false);
    }
  }

  async function saveToClass() {
    const page = currentPage(boardStateRef.current);
    try {
      const response = await fetch(`${apiBaseUrl}/api/junnu/snapshot`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier,
          password,
          roomId,
          pageIndex: boardMeta.pageIndex,
          title: title || "Junnu board",
          image: renderPageDataUrl(page)
        })
      });
      const contentType = response.headers.get("content-type") || "";
      if (!contentType.includes("application/json")) {
        throw new Error(`Junnu server returned an invalid response (${response.status}).`);
      }
      const payload = await response.json();
      if (payload?.snapshots) {
        setSnapshots(payload.snapshots);
      }
    } catch (_error) {
      // Keep the local PNG download path if class save is unavailable.
    }
  }

  const activePanel = peopleOpen ? "people" : chatOpen ? "chat" : notesOpen ? "notes" : profileOpen ? "profile" : "";
  const roleKey = String(userRole || "").toLowerCase();
  const roleLabel = roleKey === "teacher"
    ? "Educator"
    : roleKey === "student"
      ? "Student"
      : ["admin", "supervisor"].includes(roleKey)
        ? "Supervisor"
        : "Participant";

  function toggleProfilePanel() {
    const opening = activePanel !== "profile";
    setProfileOpen(opening);
    if (opening) {
      setChatOpen(false);
      setPeopleOpen(false);
      setNotesOpen(false);
    }
  }

  function togglePeoplePanel() {
    const opening = activePanel !== "people";
    setPeopleOpen(opening);
    if (opening) {
      setChatOpen(false);
      setProfileOpen(false);
      setNotesOpen(false);
    }
  }

  function toggleChatPanel() {
    const opening = activePanel !== "chat";
    setChatOpen(opening);
    if (opening) {
      setPeopleOpen(false);
      setProfileOpen(false);
      setNotesOpen(false);
    }
  }

  function toggleNotesPanel() {
    const opening = activePanel !== "notes";
    setNotesOpen(opening);
    if (opening) {
      setPeopleOpen(false);
      setChatOpen(false);
      setProfileOpen(false);
    }
  }

  useEffect(() => {
    const editor = notesEditorRef.current;
    if (!editor || !notesOpen) {
      return;
    }
    const nextHtml = sharedNotes || "";
    if (editor.innerHTML === nextHtml) {
      return;
    }
    const wasFocused = document.activeElement === editor;
    let caretOffset = null;
    if (wasFocused) {
      const selection = window.getSelection();
      if (selection?.rangeCount) {
        const range = selection.getRangeAt(0);
        if (editor.contains(range.endContainer)) {
          const beforeCaret = range.cloneRange();
          beforeCaret.selectNodeContents(editor);
          beforeCaret.setEnd(range.endContainer, range.endOffset);
          caretOffset = beforeCaret.toString().length;
        }
      }
    }
    editor.innerHTML = nextHtml;
    if (wasFocused && caretOffset != null) {
      try {
        const range = document.createRange();
        let remaining = Math.max(0, caretOffset);
        let placed = false;
        const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
        let node = walker.nextNode();
        while (node) {
          const length = (node.nodeValue || "").length;
          if (remaining <= length) {
            range.setStart(node, remaining);
            range.collapse(true);
            placed = true;
            break;
          }
          remaining -= length;
          node = walker.nextNode();
        }
        if (!placed) {
          range.selectNodeContents(editor);
          range.collapse(false);
        }
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
      } catch (_error) {
        // Caret restoration is best-effort; the shared text is still updated.
      }
    }
  }, [sharedNotes, notesOpen]);

  useEffect(() => () => window.clearTimeout(notesSendTimerRef.current), []);

  function pushNotesUpdate(nextHtml) {
    const editor = notesEditorRef.current;
    const html = String(nextHtml ?? editor?.innerHTML ?? "").slice(0, 20000);
    setSharedNotes(html);
    window.clearTimeout(notesSendTimerRef.current);
    notesSendTimerRef.current = window.setTimeout(() => {
      sendChatRef.current("shared-notes", { content: html, name: displayName });
    }, 320);
  }

  function handleNotesInput(event) {
    pushNotesUpdate(event.currentTarget.innerHTML);
  }

  function handleNotesBlur(event) {
    const html = String(event.currentTarget.innerHTML || "").slice(0, 20000);
    window.clearTimeout(notesSendTimerRef.current);
    sendChatRef.current("shared-notes", { content: html, name: displayName });
  }

  function formatNotes(command, value = null) {
    const editor = notesEditorRef.current;
    if (!editor) {
      return;
    }
    editor.focus();
    document.execCommand(command, false, value);
    pushNotesUpdate(editor.innerHTML);
  }

  return (
    <div className={`junnu-stage junnu-stage--teams bbb-room junnu-stage--${theme}`}>
      <aside className="bbb-rail" aria-label="Meeting tools">
        <button
          className={`bbb-rail-logo${activePanel === "profile" ? " active" : ""}`}
          type="button"
          title="Profile settings"
          aria-label="Profile settings"
          onClick={toggleProfilePanel}
        >
          {initials || "CL"}
        </button>
        <div className="bbb-rail-group">
          <button
            className={`bbb-rail-btn${activePanel === "people" ? " active" : ""}`}
            type="button"
            title="Participants"
            aria-label="Participants"
            aria-pressed={peopleOpen}
            onClick={togglePeoplePanel}
          >
            <UsersRound size={20} />
            <span className="bbb-rail-count">{remoteTiles.length + 1}</span>
          </button>
          <button
            className={`bbb-rail-btn${activePanel === "chat" ? " active" : ""}`}
            type="button"
            title="Chat"
            aria-label="Chat"
            aria-pressed={chatOpen}
            onClick={toggleChatPanel}
          >
            <MessageCircle size={20} />
          </button>
          <button
            className={`bbb-rail-btn${workspace === "notes" ? " active" : ""}`}
            type="button"
            title="Whiteboard"
            aria-label="Whiteboard"
            aria-pressed={workspace === "notes"}
            onClick={() => setWorkspace("notes")}
          >
            <LayoutPanelTop size={20} />
          </button>
          <button
            className={`bbb-rail-btn${activePanel === "notes" ? " active" : ""}`}
            type="button"
            title="Shared notes"
            aria-label="Shared notes"
            aria-pressed={notesOpen}
            onClick={toggleNotesPanel}
          >
            <FileText size={19} />
          </button>
        </div>
        <div className="bbb-rail-spacer" />
        <button
          className={`bbb-rail-btn${activePanel === "profile" ? " active" : ""}`}
          type="button"
          title="Profile and audio-video settings"
          aria-label="Profile and audio-video settings"
          onClick={toggleProfilePanel}
        >
          <Settings size={20} />
        </button>
      </aside>

      <aside className={`bbb-left-panel${activePanel ? "" : " is-closed"}${activePanel === "notes" ? " bbb-left-panel--notes" : ""}`} aria-label="Meeting panel">
        {activePanel === "notes" ? (
          <section className="bbb-notes-panel" aria-label="Shared notes">
            <div className="bbb-panel-head">
              <span>Shared notes</span>
              <button type="button" onClick={() => setNotesOpen(false)} aria-label="Close shared notes"><Minus size={17} /></button>
            </div>
            <div className="bbb-notes-toolbar" role="toolbar" aria-label="Notes formatting">
              {[
                { title: "Heading", label: "H", command: "formatBlock", value: "<h2>" },
                { title: "Bold", label: <strong>B</strong>, command: "bold" },
                { title: "Italic", label: <em>I</em>, command: "italic" },
                { title: "Underline", label: <u>U</u>, command: "underline" },
                { title: "Strikethrough", label: <s>S</s>, command: "strikeThrough" },
                { title: "Bulleted list", label: "• List", command: "insertUnorderedList" },
                { title: "Numbered list", label: "1. List", command: "insertOrderedList" },
                { title: "Align left", label: "Left", command: "justifyLeft" },
                { title: "Align center", label: "Center", command: "justifyCenter" },
                { title: "Align right", label: "Right", command: "justifyRight" },
                { title: "Clear formatting", label: "Clear", command: "removeFormat" }
              ].map((item) => (
                <button
                  key={item.title}
                  type="button"
                  title={item.title}
                  aria-label={item.title}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => formatNotes(item.command, item.value || null)}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <div
              className="bbb-notes-editor"
              ref={notesEditorRef}
              contentEditable
              suppressContentEditableWarning
              data-placeholder="Write shared notes together…"
              role="textbox"
              aria-multiline="true"
              aria-label="Shared notes"
              onInput={handleNotesInput}
              onBlur={handleNotesBlur}
            />
            <div className="bbb-notes-footer">
              <span className="bbb-notes-dot" /> Shared live with everyone in this room
            </div>
          </section>
        ) : null}

        {activePanel === "profile" ? (
          <section className="bbb-profile">
            <div className="bbb-panel-head">
              <span>Profile settings</span>
              <button type="button" onClick={() => setProfileOpen(false)} aria-label="Close profile settings"><Minus size={17} /></button>
            </div>
            <div className={`bbb-profile-preview${!videoEnabled ? " is-camera-off" : ""}`}>
              <span className="bbb-profile-avatar">{initials || "Y"}</span>
              {!videoEnabled ? <span className="bbb-profile-preview-state"><VideoOff size={15} /> Camera off</span> : null}
            </div>
            <div className="bbb-profile-name">
              <small>Username</small>
              <strong>{displayName}</strong>
              <span>{roleLabel} · {title || "Live classroom"}</span>
            </div>
            <label className="bbb-profile-field">
              <span>Status</span>
              <select value={presenceStatus} onChange={(event) => setPresenceStatus(event.target.value)}>
                <option>Available</option>
                <option>Away</option>
                <option>Do not disturb</option>
              </select>
            </label>
            <div className="bbb-device-row">
              <span className={`bbb-device-icon${audioEnabled ? "" : " is-off"}`}>{audioEnabled ? <Mic size={17} /> : <MicOff size={17} />}</span>
              <div><small>Microphone</small><strong>{audioEnabled ? "On · default microphone" : "Muted"}</strong></div>
              <button type="button" className={`bbb-switch${audioEnabled ? " is-on" : ""}`} aria-label={audioEnabled ? "Mute microphone" : "Unmute microphone"} aria-pressed={audioEnabled} onClick={toggleAudio}><span /></button>
            </div>
            <div className="bbb-device-row">
              <span className={`bbb-device-icon${videoEnabled ? "" : " is-off"}`}>{videoEnabled ? <Camera size={17} /> : <VideoOff size={17} />}</span>
              <div><small>Webcam</small><strong>{videoEnabled ? "On · default camera" : "Camera off"}</strong></div>
              <button type="button" className={`bbb-switch${videoEnabled ? " is-on" : ""}`} aria-label={videoEnabled ? "Stop camera" : "Start camera"} aria-pressed={videoEnabled} onClick={toggleVideo}><span /></button>
            </div>
            <label className="bbb-profile-field">
              <span>Virtual background</span>
              <select value={videoBackground} onChange={(event) => { videoBackgroundRef.current = event.target.value; setVideoBackground(event.target.value); }}>
                <option value="none">None</option>
                <option value="ocean">Ocean</option>
                <option value="dawn">Dawn</option>
                <option value="forest">Forest</option>
              </select>
            </label>
            <p className="bbb-profile-note">You are signed in as {roleLabel}. Mute your microphone or stop your webcam at any time without leaving the class.</p>
            <button className="bbb-camera-stop" type="button" onClick={toggleVideo}>
              {videoEnabled ? <><VideoOff size={17} /> Stop sharing webcam</> : <><Camera size={17} /> Start webcam</>}
            </button>
            {invite?.link ? (
              <button className="bbb-invite-button" type="button" onClick={copyInviteLink}><Paperclip size={15} /> {inviteCopied ? "Invite link copied" : "Copy class invite link"}</button>
            ) : null}
            <button className="bbb-modal-close-btn" type="button" onClick={onLeave}><PhoneOff size={16} /> Leave meeting</button>
          </section>
        ) : null}

        {activePanel === "people" ? (
          <section className="junnu-chat junnu-people bbb-panel-content" aria-label="Participants">
            <div className="junnu-chat-header">
              <strong>Participants</strong>
              <span className="junnu-people-count">{remoteTiles.length + 1}</span>
            </div>
            <div className="junnu-people-list">
              <div className="junnu-person">
                <span className="junnu-person-avatar">{initials || "Y"}</span>
                <div className="junnu-person-copy">
                  <strong>{displayName} <em>You</em></strong>
                  <small>{roleLabel}{presenter?.peerId === peerIdRef.current ? " · Presenter" : ""}</small>
                </div>
                {handRaised ? <div className="junnu-person-badges"><span title="Hand raised"><Hand size={14} /> Hand raised</span></div> : null}
              </div>
              {remoteTiles.map((tile) => (
                <div className="junnu-person" key={tile.peerId}>
                  <span className="junnu-person-avatar">{String(tile.name || "?").trim().split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase() || "?"}</span>
                  <div className="junnu-person-copy">
                    <strong>{tile.name}{presenter?.peerId === tile.peerId ? <em>Presenter</em> : null}</strong>
                    <small>{raisedHands[tile.peerId] ? "Hand raised" : "In the room"}</small>
                  </div>
                  {raisedHands[tile.peerId] ? <div className="junnu-person-badges"><span title="Hand raised"><Hand size={14} /> Hand raised</span></div> : null}
                </div>
              ))}
            </div>
            <p className="junnu-people-note">People appear here as they join the classroom. Raised hands are shown to everyone in the room.</p>
          </section>
        ) : null}

        {activePanel === "chat" ? (
          <section className="junnu-chat bbb-panel-content" aria-label="Meeting chat">
            <div className="junnu-chat-header">
              <strong>Chat</strong>
              {replyTo ? <button type="button" onClick={() => setReplyTo(null)}>Cancel reply</button> : null}
            </div>
            <div className="junnu-chat-list">
              {chatMessages.length ? chatMessages.map((message) => (
                <article className="junnu-chat-message" key={message.id}>
                  <strong>{message.name}</strong>
                  {message.replyTo ? <span className="junnu-chat-reply">Replying to a message</span> : null}
                  <p>{message.text}</p>
                  <div className="junnu-chat-actions">
                    <button type="button" onClick={() => setReplyTo(message)}>Reply</button>
                    {["👍", "❤️", "😂"].map((emoji) => <button key={emoji} type="button" onClick={() => sendChatRef.current("chat-reaction", { messageId: message.id, emoji })}>{emoji}{message.reactions?.[emoji]?.length ? ` ${message.reactions[emoji].length}` : ""}</button>)}
                  </div>
                </article>
              )) : <p className="bbb-chat-empty">No messages yet. Say hello or ask a question.</p>}
            </div>
            <form className="junnu-chat-compose" onSubmit={submitChat}>
              <input value={chatText} onChange={(event) => setChatText(event.target.value)} placeholder={replyTo ? `Reply to ${replyTo.name}` : "Message everyone"} maxLength="1200" />
              <button type="submit">Send</button>
            </form>
            <div className="junnu-files">
              <label>Share file<input type="file" onChange={shareFile} /></label>
              {sharedFiles.map((file) => <a key={file.id} href={junnuAssetUrl(file.url, apiBaseUrl)} target="_blank" rel="noreferrer">{file.name}</a>)}
            </div>
          </section>
        ) : null}
      </aside>

      <main className="bbb-main">
        <header className="bbb-topbar">
          <div className="bbb-topbar-left">
            <span className="bbb-live-chip"><span className="bbb-live-dot" /> Live</span>
            <span className="bbb-connection"><span className={`bbb-signal${cameraReady ? " is-on" : ""}`} /> {status}</span>
          </div>
          <div className="bbb-topbar-title">
            <strong>{title || "Junnu class"}</strong>
            <span aria-hidden="true">⌄</span>
          </div>
          <div className="bbb-topbar-actions" ref={meetingMenuRef}>
            <button className="bbb-menu-btn" type="button" title="Meeting options" aria-label="Meeting options" aria-haspopup="menu" aria-expanded={meetingMenuOpen} onClick={() => setMeetingMenuOpen((open) => !open)}><MoreVertical size={19} /></button>
            <button className="bbb-leave-top" type="button" onClick={onLeave}><PhoneOff size={18} /><span>Leave</span></button>
            {meetingMenuOpen ? (
              <div className="bbb-meeting-menu" role="menu" aria-label="Meeting options">
                {invite?.link ? (
                  <>
                    <button className="bbb-menu-item" type="button" role="menuitem" onClick={() => { copyInviteLink(); setMeetingMenuOpen(false); }}><Paperclip size={15} /><span>{inviteCopied ? "Invite link copied" : "Copy invite link"}</span></button>
                    <div className="bbb-menu-sep" role="none" />
                  </>
                ) : null}
                <button className="bbb-menu-item" type="button" role="menuitem" onClick={() => { setWorkspace(workspace === "notes" ? "video" : "notes"); setMeetingMenuOpen(false); }}><LayoutPanelTop size={15} /><span>{workspace === "notes" ? "Switch to video gallery" : "Open whiteboard"}</span></button>
                <div className="bbb-menu-sep" role="none" />
                <button className="bbb-menu-item bbb-menu-item--danger" type="button" role="menuitem" onClick={() => { setMeetingMenuOpen(false); onLeave?.(); }}><PhoneOff size={15} /><span>Leave meeting</span></button>
              </div>
            ) : null}
          </div>
        </header>

        {workspace === "notes" ? (
          <section className="bbb-board-area" aria-label="Whiteboard and presentation">
            <div className="bbb-video-strip" aria-label="Webcams">
              {remoteTiles.length ? remoteTiles.map((tile) => (
                <figure key={tile.peerId} className={`bbb-video-tile${raisedHands[tile.peerId] ? " has-raised-hand" : ""}`}>
                  <video id={`junnu-remote-${tile.peerId}`} autoPlay playsInline disablePictureInPicture />
                  <figcaption>
                    <span>{tile.name}</span>
                    <span className="bbb-tile-badges">
                      {presenter?.peerId === tile.peerId ? <span className="junnu-presenter-badge">Presenter</span> : null}
                      {raisedHands[tile.peerId] ? <span className="junnu-hand-badge"><Hand size={12} /> Hand raised</span> : null}
                    </span>
                  </figcaption>
                </figure>
              )) : (
                <div className="bbb-waiting-tile">
                  <span className="bbb-waiting-avatar">{initials || "Y"}</span>
                  <div>
                    <strong>{`Waiting for ${waitingFor || "the other participant"}…`}</strong>
                    {invite?.link ? (
                      <div className="bbb-invite-actions">
                        <a href={inviteWhatsAppHref} target="_blank" rel="noreferrer">WhatsApp</a>
                        <a href={inviteEmailHref}>Email</a>
                        <button type="button" onClick={copyInviteLink}>{inviteCopied ? "Copied" : "Copy link"}</button>
                      </div>
                    ) : <small>Share the class link to invite them.</small>}
                  </div>
                </div>
              )}
              <figure className={`bbb-video-tile bbb-video-tile--self${!videoEnabled ? " is-camera-off" : ""}`}>
                <video ref={localVideoRef} autoPlay muted playsInline disablePictureInPicture />
                {!videoEnabled ? <span className="bbb-camera-off"><VideoOff size={20} /><small>Camera off</small></span> : null}
                <figcaption>
                  <span>You · {displayName}</span>
                  {handRaised ? <span className="junnu-hand-badge"><Hand size={12} /> Hand raised</span> : null}
                </figcaption>
              </figure>
            </div>

            <div className="bbb-board-stage">
              <div className="bbb-board-wrap junnu-board-wrap">
                <canvas
                  ref={boardRef}
                  className="junnu-board"
                  onPointerDown={onBoardPointerDown}
                  onPointerMove={onBoardPointerMove}
                  onPointerUp={onBoardPointerUp}
                />
                {laser ? <span className="junnu-laser" style={{ left: `${laser.x * 100}%`, top: `${laser.y * 100}%` }} /> : null}
                {textDraft ? (
                  <form className="junnu-text-draft" style={{ left: `${textDraft.x * 100}%`, top: `${textDraft.y * 100}%` }} onSubmit={commitText}>
                    <input
                      autoFocus
                      value={textDraft.value}
                      onChange={(event) => setTextDraft({ ...textDraft, value: event.target.value })}
                      onBlur={commitText}
                      placeholder="Type and press Enter"
                    />
                  </form>
                ) : null}
              </div>

              <div className="bbb-board-toolbar" role="toolbar" aria-label="Whiteboard tools">
                <button type="button" title="Undo" aria-label="Undo" disabled={!boardMeta.canUndo} onClick={() => emit({ action: "undo" })}><Undo2 size={17} /></button>
                <button type="button" title="Redo" aria-label="Redo" disabled={!boardMeta.canRedo} onClick={() => emit({ action: "redo" })}><Redo2 size={17} /></button>
                <span className="bbb-tool-sep" />
                <button className={tool === "pen" ? "active" : ""} type="button" title="Pen" aria-label="Pen" onClick={() => setTool("pen")}><Pencil size={17} /></button>
                <button className={tool === "highlight" ? "active" : ""} type="button" title="Highlighter" aria-label="Highlighter" onClick={() => setTool("highlight")}><Highlighter size={17} /></button>
                <button className={tool === "erase" ? "active" : ""} type="button" title="Eraser" aria-label="Eraser" onClick={() => setTool("erase")}><Eraser size={17} /></button>
                <button className={tool === "text" ? "active" : ""} type="button" title="Text" aria-label="Text" onClick={() => setTool("text")}><Type size={17} /></button>
                <button className={tool === "sticky" ? "active" : ""} type="button" title="Sticky note" aria-label="Sticky note" onClick={() => setTool("sticky")}><StickyNote size={17} /></button>
                <button className={tool === "line" ? "active" : ""} type="button" title="Line" aria-label="Line" onClick={() => setTool("line")}><Minus size={17} /></button>
                <button className={tool === "rect" ? "active" : ""} type="button" title="Box" aria-label="Box" onClick={() => setTool("rect")}><Square size={17} /></button>
                <button className={tool === "ellipse" ? "active" : ""} type="button" title="Circle" aria-label="Circle" onClick={() => setTool("ellipse")}><Circle size={17} /></button>
                <button className={tool === "laser" ? "active" : ""} type="button" title="Laser pointer" aria-label="Laser pointer" onClick={() => setTool("laser")}><MousePointer2 size={17} /></button>
                <span className="bbb-tool-sep" />
                <div className="bbb-color-row" aria-label="Ink color">
                  {BOARD_COLORS.map((value) => (
                    <button
                      key={value}
                      className={`bbb-color-dot${color === value ? " active" : ""}`}
                      type="button"
                      style={{ background: value }}
                      onClick={() => setColor(value)}
                      aria-label={`Ink ${value}`}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="bbb-board-footer">
              <div className="bbb-board-footer-left">
                <label>Background
                  <select value={boardMeta.background} onChange={(event) => emit({ action: "background", value: event.target.value })}>
                    <option value="white">Blank</option>
                    <option value="ruled">Lined</option>
                    <option value="graph">Graph</option>
                  </select>
                </label>
                <label className="bbb-size-control">Size<input type="range" min="2" max="18" value={brush} onChange={(event) => setBrush(Number(event.target.value))} /></label>
                <button type="button" onClick={() => emit({ action: "clear" })}>Clear</button>
                <button type="button" disabled={aiBusy} onClick={makeWritingClear}>{aiBusy ? "Reading…" : "Make clear"}</button>
              </div>
              <div className="bbb-board-footer-center">
                <button type="button" title="Previous slide" aria-label="Previous slide" onClick={() => emit({ action: "page", dir: "prev" })}><ChevronLeft size={17} /></button>
                <strong>Slide {boardMeta.pageIndex + 1}</strong>
                <span>of {boardMeta.pageCount}</span>
                <button type="button" title="Next slide" aria-label="Next slide" onClick={() => emit({ action: "page", dir: "next" })}><ChevronRight size={17} /></button>
              </div>
              <div className="bbb-board-footer-right">
                <button type="button" onClick={() => emit({ action: "page", dir: "add" })}>+ Slide</button>
                <button type="button" title="Save board to class" onClick={saveToClass}><Save size={15} /><span>Save</span></button>
                <button type="button" title="Download PNG" onClick={savePng}>PNG</button>
                <button type="button" title="Download PDF" onClick={savePdf}>PDF</button>
              </div>
            </div>
            {(aiStatus || snapshots.length) ? (
              <div className="bbb-board-meta">
                {aiStatus ? <span>{aiStatus}</span> : null}
                {snapshots.slice(-4).map((item) => (
                  <a key={item.id} href={junnuAssetUrl(item.url, apiBaseUrl)} target="_blank" rel="noreferrer">Board {(item.page_index || 0) + 1}</a>
                ))}
              </div>
            ) : null}
          </section>
        ) : (
          <section className="bbb-video-area" aria-label="Live cameras">
            <div className="junnu-video-canvas bbb-video-canvas">
              {remoteTiles.length ? remoteTiles.map((tile) => (
                <figure key={tile.peerId} className={`junnu-main-video${raisedHands[tile.peerId] ? " has-raised-hand" : ""}`}>
                  <video id={`junnu-remote-${tile.peerId}`} autoPlay playsInline disablePictureInPicture />
                  <figcaption>
                    {tile.name}
                    {presenter?.peerId === tile.peerId ? <span className="junnu-presenter-badge">Presenter</span> : null}
                    {raisedHands[tile.peerId] ? <span className="junnu-hand-badge"><Hand size={12} /> Hand raised</span> : null}
                  </figcaption>
                </figure>
              )) : (
                <div className="junnu-waiting-state">
                  <span>{initials}</span>
                  <strong>{`Waiting for ${waitingFor || "the other participant"} to join...`}</strong>
                  {invite?.link ? (
                    <div className="junnu-waiting-invite">
                      <p>{`Share the room link with ${invite.name || "the other participant"} while you wait.`}</p>
                      <div className="junnu-waiting-actions">
                        <a className="junnu-share-btn junnu-share-btn--whatsapp" href={inviteWhatsAppHref} target="_blank" rel="noreferrer">WhatsApp</a>
                        <a className="junnu-share-btn" href={inviteEmailHref}>Email</a>
                        <button className="junnu-share-btn" type="button" onClick={copyInviteLink}>{inviteCopied ? "Link copied" : "Copy link"}</button>
                      </div>
                    </div>
                  ) : null}
                </div>
              )}
              <figure className={`junnu-self-preview${presenter || shareMode === "screen" ? " is-hidden" : ""}`}>
                <video ref={localVideoRef} autoPlay muted playsInline disablePictureInPicture />
                <figcaption>You · {displayName}{handRaised ? <span className="junnu-hand-badge"><Hand size={12} /> Hand raised</span> : null}</figcaption>
              </figure>
            </div>
          </section>
        )}

        <footer className="bbb-bottom">
          <div className="bbb-bottom-left">
            <span className="bbb-session-label">{workspace === "notes" ? "Whiteboard" : "Video gallery"}</span>
          </div>
          <div className="bbb-dock" role="toolbar" aria-label="Classroom controls">
            <button
              className={`bbb-dock-btn${audioEnabled ? " is-on" : " is-off"}`}
              type="button"
              title={audioEnabled ? "Mute microphone" : "Unmute microphone"}
              aria-label={audioEnabled ? "Mute microphone" : "Unmute microphone"}
              aria-pressed={audioEnabled}
              onClick={toggleAudio}
            >
              {audioEnabled ? <Mic size={20} /> : <MicOff size={20} />}
            </button>
            <button
              className={`bbb-dock-btn${videoEnabled ? " is-on" : " is-off"}`}
              type="button"
              title={videoEnabled ? "Stop camera" : "Start camera"}
              aria-label={videoEnabled ? "Stop camera" : "Start camera"}
              aria-pressed={videoEnabled}
              onClick={toggleVideo}
            >
              {videoEnabled ? <Camera size={20} /> : <VideoOff size={20} />}
            </button>
            <button
              className={`bbb-dock-btn${shareMode === "screen" ? " is-on" : ""}`}
              type="button"
              title="Share screen"
              aria-label="Share screen"
              aria-pressed={shareMode === "screen"}
              onClick={toggleScreenShare}
            >
              <MonitorUp size={20} />
            </button>
            <div className="bbb-react-anchor">
              <button
                className={`bbb-dock-btn${reactionPickerOpen ? " is-on" : ""}`}
                type="button"
                title="React"
                aria-label="React"
                aria-expanded={reactionPickerOpen}
                onClick={() => setReactionPickerOpen((open) => !open)}
              >
                <SmilePlus size={20} />
              </button>
              {reactionPickerOpen ? (
                <div className="junnu-reaction-picker" role="menu" aria-label="Send a reaction">
                  {["👍", "👏", "❤️", "😂", "🎉", "🙋"].map((emoji) => (
                    <button key={emoji} type="button" onClick={() => sendReaction(emoji)} aria-label={`React ${emoji}`}>{emoji}</button>
                  ))}
                </div>
              ) : null}
            </div>
            <button
              className={`bbb-dock-btn${handRaised ? " is-raised" : ""}`}
              type="button"
              title={handRaised ? "Lower hand" : "Raise hand"}
              aria-label={handRaised ? "Lower hand" : "Raise hand"}
              aria-pressed={handRaised}
              onClick={toggleHand}
            >
              <Hand size={20} />
            </button>
          </div>
          <div className="bbb-bottom-right">
            <button className={`bbb-layout-btn${workspace === "notes" ? " active" : ""}`} type="button" title="Whiteboard" aria-label="Show whiteboard" aria-pressed={workspace === "notes"} onClick={() => setWorkspace("notes")}><LayoutPanelTop size={18} /></button>
            <button className={`bbb-layout-btn${workspace === "video" ? " active" : ""}`} type="button" title="Video gallery" aria-label="Show video gallery" aria-pressed={workspace === "video"} onClick={() => setWorkspace("video")}><Grid2x2 size={18} /></button>
          </div>
        </footer>
      </main>

      {reactionBurst.length ? (
        <div className="junnu-reaction-burst" aria-live="polite">
          {reactionBurst.map((item) => (
            <span key={item.id} title={`${item.name} reacted`}>{item.emoji}</span>
          ))}
        </div>
      ) : null}
    </div>
  );
}
