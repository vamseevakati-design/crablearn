import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Bell, BellOff, BellRing, Check, LoaderCircle, Trash2, X } from "lucide-react";
import { isFirebaseWebConfigured } from "./services/firebaseMessaging";
import {
  enablePushNotifications,
  formatPushError,
  getPushAvailability,
  getPushEventCatalog,
  getStoredCurrentDevice,
  isPushOptedOut,
  listPushDevices,
  navigateToPushNotification,
  removePushDevice,
  startPushTokenSync,
  subscribeToForegroundPush,
  syncPushRegistration,
  updatePushDevicePreferences
} from "./services/pushNotificationService";

function platformLabel(platform) {
  switch (String(platform || "").toLowerCase()) {
    case "android":
      return "Android device";
    case "ios":
      return "iPhone / iPad";
    default:
      return "Web browser";
  }
}

function formatDeviceTime(value) {
  const date = new Date(value || "");
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  try {
    return date.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  } catch (_error) {
    return date.toLocaleString();
  }
}

export default function PushNotificationControls({ apiBaseUrl = "", sessionToken = "", currentUser = null }) {
  const firebaseConfigured = isFirebaseWebConfigured();
  const [open, setOpen] = useState(false);
  const [availability, setAvailability] = useState({
    status: "loading",
    configured: false,
    supported: false,
    permission: "default"
  });
  const [devices, setDevices] = useState([]);
  const [events, setEvents] = useState(() => getPushEventCatalog());
  const [currentDeviceId, setCurrentDeviceId] = useState("");
  const [optedOut, setOptedOut] = useState(false);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [toast, setToast] = useState(null);
  const wrapperRef = useRef(null);
  const toastTimerRef = useRef(null);

  const currentDevice = useMemo(
    () => devices.find((device) => device.id === currentDeviceId) || null,
    [devices, currentDeviceId]
  );
  const otherDevices = useMemo(
    () => devices.filter((device) => device.id !== currentDeviceId),
    [devices, currentDeviceId]
  );

  const refreshDevices = useCallback(async () => {
    if (!currentUser || !sessionToken) {
      setDevices([]);
      setCurrentDeviceId("");
      return;
    }
    try {
      const result = await listPushDevices({ apiBaseUrl, sessionToken });
      setDevices(result.devices);
      if (result.events.length) {
        setEvents(result.events);
      }
      const stored = getStoredCurrentDevice(currentUser);
      setCurrentDeviceId(stored?.deviceId || "");
    } catch (error) {
      if (error?.status === 401) {
        setAvailability((previous) => ({ ...previous, status: "auth_required" }));
        setMessage("Sign in again to manage push notifications.");
      } else {
        setMessage(formatPushError(error));
      }
    }
  }, [apiBaseUrl, currentUser, sessionToken]);

  const refreshState = useCallback(async () => {
    if (!firebaseConfigured) {
      return;
    }
    const nextAvailability = await getPushAvailability();
    setAvailability(nextAvailability);
    if (!currentUser || !sessionToken) {
      setDevices([]);
      setCurrentDeviceId("");
      return;
    }
    await refreshDevices();
    if (nextAvailability.status !== "granted") {
      return;
    }
    if (isPushOptedOut(currentUser)) {
      setOptedOut(true);
      return;
    }
    setOptedOut(false);
    const result = await syncPushRegistration({
      apiBaseUrl,
      sessionToken,
      user: currentUser
    });
    if (result.status === "registered" || result.status === "refreshed") {
      await refreshDevices();
      if (result.tokenChanged) {
        setMessage(result.message || "Push registration token refreshed.");
      }
    } else if (result.status === "opted_out") {
      setOptedOut(true);
    } else if (result.status === "auth_required") {
      setAvailability((previous) => ({ ...previous, status: "auth_required" }));
      setMessage(result.message || "Sign in again to enable push notifications.");
    } else if (result.status === "error") {
      setMessage(result.message || "Could not register this device for push notifications.");
    } else if (result.status === "permission_required" || result.status === "denied") {
      const refreshed = await getPushAvailability();
      setAvailability(refreshed);
    }
  }, [apiBaseUrl, currentUser, firebaseConfigured, refreshDevices, sessionToken]);

  useEffect(() => {
    if (!firebaseConfigured) {
      return;
    }
    void refreshState();
  }, [firebaseConfigured, refreshState]);

  useEffect(() => {
    if (!firebaseConfigured || !currentUser || !sessionToken) {
      return undefined;
    }
    return startPushTokenSync({
      apiBaseUrl,
      sessionToken,
      user: currentUser,
      onChange: async (result) => {
        if (result.status === "registered" || result.status === "refreshed") {
          setOptedOut(false);
          setAvailability((previous) => ({
            ...previous,
            status: "granted",
            permission: "granted",
            supported: true,
            configured: true
          }));
          if (result.tokenChanged) {
            setMessage(result.message || "Push registration token refreshed.");
          }
          await refreshDevices();
        } else if (result.status === "opted_out") {
          setOptedOut(true);
        } else if (result.status === "auth_required") {
          setAvailability((previous) => ({ ...previous, status: "auth_required" }));
        }
      }
    });
  }, [apiBaseUrl, currentUser, firebaseConfigured, refreshDevices, sessionToken]);

  useEffect(() => {
    if (!firebaseConfigured) {
      return undefined;
    }
    const unsubscribe = subscribeToForegroundPush((incoming) => {
      setToast(incoming);
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
      toastTimerRef.current = window.setTimeout(() => setToast(null), 9000);
    });
    return () => {
      unsubscribe?.();
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
    };
  }, [firebaseConfigured]);

  useEffect(() => {
    if (!open || !firebaseConfigured) {
      return undefined;
    }
    void refreshState();
    return undefined;
  }, [firebaseConfigured, open, refreshState]);

  useEffect(() => {
    if (!open) {
      return undefined;
    }
    function handlePointerDown(event) {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target)) {
        setOpen(false);
      }
    }
    function handleKeyDown(event) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  async function handleEnable() {
    if (busy) return;
    setBusy("enable");
    setMessage("");
    try {
      const result = await enablePushNotifications({
        apiBaseUrl,
        sessionToken,
        user: currentUser
      });
      const nextAvailability = await getPushAvailability();
      setAvailability(nextAvailability);
      if (result.status === "registered" || result.status === "refreshed") {
        setOptedOut(false);
        setMessage(result.message || "Push notifications are enabled on this device.");
        await refreshDevices();
      } else if (result.status === "auth_required") {
        setAvailability((previous) => ({ ...previous, status: "auth_required" }));
        setMessage(result.message || "Sign in again to enable push notifications.");
      } else {
        setMessage(result.message || "Could not enable push notifications.");
      }
    } catch (error) {
      setMessage(formatPushError(error));
    } finally {
      setBusy("");
    }
  }

  async function handleRemove(device) {
    if (busy) return;
    setBusy(`remove:${device.id}`);
    setMessage("");
    try {
      const result = await removePushDevice({
        deviceId: device.id,
        apiBaseUrl,
        sessionToken,
        user: currentUser
      });
      if (result.wasCurrentDevice) {
        setOptedOut(true);
        setMessage("Push notifications were turned off on this device.");
      } else {
        setMessage("Device removed from push notifications.");
      }
      await refreshDevices();
    } catch (error) {
      setMessage(formatPushError(error));
    } finally {
      setBusy("");
    }
  }

  async function handlePreference(eventId, checked) {
    if (!currentDevice || busy) {
      return;
    }
    setBusy(`pref:${eventId}`);
    setMessage("");
    try {
      const updated = await updatePushDevicePreferences({
        deviceId: currentDevice.id,
        preferences: { [eventId]: checked },
        apiBaseUrl,
        sessionToken
      });
      if (updated) {
        setDevices((previous) => previous.map((device) => device.id === updated.id ? updated : device));
      }
      setMessage("Notification preferences updated.");
    } catch (error) {
      setMessage(formatPushError(error));
    } finally {
      setBusy("");
    }
  }

  if (!firebaseConfigured || !currentUser) {
    return null;
  }

  const permission = availability.permission;
  const isGranted = availability.status === "granted" && permission === "granted";

  return (
    <div className="push-control" ref={wrapperRef}>
      {toast ? (
        <div className="push-toast" role="status" aria-live="polite">
          <button
            type="button"
            className="push-toast-main"
            onClick={() => {
              navigateToPushNotification(toast);
              setToast(null);
            }}
          >
            <BellRing size={17} aria-hidden="true" />
            <span>
              <strong>{toast.title || "CrabLearn notification"}</strong>
              {toast.body ? <small>{toast.body}</small> : null}
            </span>
          </button>
          <button type="button" className="push-toast-close" aria-label="Dismiss notification" onClick={() => setToast(null)}>
            <X size={15} aria-hidden="true" />
          </button>
        </div>
      ) : null}

      <button
        type="button"
        className={`push-bell-button${open ? " is-open" : ""}${isGranted && currentDevice ? " is-on" : ""}`}
        aria-label="Push notifications"
        aria-haspopup="dialog"
        aria-expanded={open}
        title="Push notifications"
        onClick={() => setOpen((previous) => !previous)}
      >
        {isGranted ? <BellRing size={18} aria-hidden="true" /> : <Bell size={18} aria-hidden="true" />}
        <span className={`push-bell-dot push-bell-dot--${isGranted && currentDevice ? "on" : availability.status === "unsupported" || availability.status === "denied" ? "off" : "idle"}`} aria-hidden="true" />
      </button>

      {open ? (
        <div className="push-panel" role="dialog" aria-label="Push notification settings">
          <div className="push-panel-head">
            <div>
              <span className="push-panel-kicker">CrabLearn alerts</span>
              <strong>Push notifications</strong>
            </div>
            <button type="button" className="push-icon-button" aria-label="Close push notification settings" onClick={() => setOpen(false)}>
              <X size={17} aria-hidden="true" />
            </button>
          </div>

          {availability.status === "loading" ? (
            <p className="push-panel-copy"><LoaderCircle size={15} className="push-spin" aria-hidden="true" /> Checking notification support…</p>
          ) : null}

          {availability.status === "not_configured" ? (
            <p className="push-panel-copy">Push notifications are not configured for this deployment yet.</p>
          ) : null}

          {availability.status === "unsupported" ? (
            <p className="push-panel-copy"><BellOff size={16} aria-hidden="true" /> This browser does not support web push notifications. You can still use the notification inbox when available.</p>
          ) : null}

          {availability.status === "denied" ? (
            <p className="push-panel-copy">Notifications are blocked by this browser. Allow notifications in your browser’s site settings, then reopen this panel.</p>
          ) : null}

          {!sessionToken || availability.status === "auth_required" ? (
            <p className="push-panel-copy">Sign in again to manage push notifications on this device.</p>
          ) : null}

          {availability.status === "permission_required" && sessionToken ? (
            <div className="push-enable-box">
              <p className="push-panel-copy">Allow notifications to get class reminders, updates, and approved announcements.</p>
              <button type="button" className="push-primary-button" onClick={handleEnable} disabled={busy === "enable"}>
                {busy === "enable" ? <LoaderCircle size={15} className="push-spin" aria-hidden="true" /> : <BellRing size={15} aria-hidden="true" />}
                {busy === "enable" ? "Enabling…" : "Enable notifications"}
              </button>
            </div>
          ) : null}

          {isGranted && sessionToken && availability.status !== "auth_required" ? (
            <>
              {!currentDevice || optedOut ? (
                <div className="push-enable-box">
                  <p className="push-panel-copy">
                    {optedOut
                      ? "Push notifications are turned off on this browser. Turn them on to receive class reminders and updates."
                      : "This browser is not registered for push notifications yet."}
                  </p>
                  <button type="button" className="push-primary-button" onClick={handleEnable} disabled={busy === "enable"}>
                    {busy === "enable" ? <LoaderCircle size={15} className="push-spin" aria-hidden="true" /> : <BellRing size={15} aria-hidden="true" />}
                    {busy === "enable" ? "Enabling…" : "Enable on this device"}
                  </button>
                </div>
              ) : (
                <p className="push-status-line"><Check size={15} aria-hidden="true" /> Push notifications are on for this browser.</p>
              )}

              {currentDevice ? (
                <div className="push-section">
                  <span className="push-section-label">Notify me about</span>
                  <div className="push-pref-list">
                    {events.map((event) => {
                      const enabled = currentDevice.preferences?.[event.id] !== false;
                      const preferenceBusy = busy === `pref:${event.id}`;
                      return (
                        <label key={event.id} className={`push-pref${enabled ? " is-enabled" : ""}`} title={event.description || event.label}>
                          <span>{event.label}</span>
                          <input
                            type="checkbox"
                            checked={enabled}
                            disabled={Boolean(busy) && !preferenceBusy}
                            onChange={(changeEvent) => handlePreference(event.id, changeEvent.target.checked)}
                            aria-label={event.label}
                          />
                        </label>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              <div className="push-section">
                <span className="push-section-label">Registered devices</span>
                {devices.length ? (
                  <ul className="push-device-list">
                    {currentDevice ? (
                      <li className="push-device-row">
                        <span>
                          <strong>{platformLabel(currentDevice.platform)}</strong>
                          <small>This device · last active {formatDeviceTime(currentDevice.last_seen_at)}</small>
                        </span>
                        <button
                          type="button"
                          className="push-device-remove"
                          onClick={() => handleRemove(currentDevice)}
                          disabled={Boolean(busy)}
                          aria-label="Turn off notifications on this device"
                        >
                          {busy === `remove:${currentDevice.id}` ? <LoaderCircle size={15} className="push-spin" aria-hidden="true" /> : <Trash2 size={15} aria-hidden="true" />}
                          Turn off
                        </button>
                      </li>
                    ) : null}
                    {otherDevices.map((device) => (
                      <li className="push-device-row" key={device.id}>
                        <span>
                          <strong>{platformLabel(device.platform)}</strong>
                          <small>Last active {formatDeviceTime(device.last_seen_at)}</small>
                        </span>
                        <button
                          type="button"
                          className="push-device-remove"
                          onClick={() => handleRemove(device)}
                          disabled={Boolean(busy)}
                          aria-label="Remove this device"
                        >
                          {busy === `remove:${device.id}` ? <LoaderCircle size={15} className="push-spin" aria-hidden="true" /> : <Trash2 size={15} aria-hidden="true" />}
                          Remove
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="push-panel-copy">No registered devices yet.</p>
                )}
                <p className="push-device-note">Only this browser’s push registration is shown as current. Removing another device stops its push delivery immediately.</p>
              </div>
            </>
          ) : null}

          {message ? <p className="push-panel-message" role="status">{message}</p> : null}
        </div>
      ) : null}
    </div>
  );
}
