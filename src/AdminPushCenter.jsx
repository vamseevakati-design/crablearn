import { useCallback, useEffect, useState } from "react";
import { Check, LoaderCircle, RefreshCw, Send, X } from "lucide-react";

function formatWhen(value) {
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

function roleLabel(role) {
  switch (String(role || "").toLowerCase()) {
    case "teacher":
      return "Educator";
    case "student":
      return "Student";
    case "admin":
      return "Admin";
    case "supervisor":
      return "Supervisor";
    case "accounts":
      return "Accounts";
    case "engineer":
      return "Engineer";
    default:
      return role || "User";
  }
}

export default function AdminPushCenter({ apiBaseUrl = "", sessionToken = "", currentUser = null }) {
  const [notifications, setNotifications] = useState([]);
  const [policies, setPolicies] = useState([]);
  const [recipients, setRecipients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busyKey, setBusyKey] = useState("");
  const [selectedRecipient, setSelectedRecipient] = useState("");
  const [prompt, setPrompt] = useState("Write a concise reply for the selected CrabLearn user.");
  const [context, setContext] = useState("");
  const [creating, setCreating] = useState(false);

  const canUsePushAdmin = ["admin", "supervisor"].includes(String(currentUser?.role || "").toLowerCase());
  const adminRequest = useCallback(async (path, { method = "GET", body = undefined } = {}) => {
    if (!sessionToken) {
      throw Object.assign(new Error("Sign in again to manage push approvals."), { status: 401 });
    }
    const response = await fetch(`${String(apiBaseUrl || "").replace(/\/+$/, "")}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${sessionToken}`,
        "Content-Type": "application/json"
      },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    let payload = null;
    try {
      payload = await response.json();
    } catch (_error) {
      payload = null;
    }
    if (!response.ok || payload?.ok === false) {
      throw Object.assign(
        new Error(payload?.message || "Push notification request failed."),
        { status: response.status, code: payload?.code || `PUSH_HTTP_${response.status}` }
      );
    }
    return payload || {};
  }, [apiBaseUrl, sessionToken]);

  const loadApprovals = useCallback(async () => {
    const payload = await adminRequest("/api/push/admin/approvals");
    setNotifications(Array.isArray(payload.notifications) ? payload.notifications : []);
  }, [adminRequest]);

  const loadPolicies = useCallback(async () => {
    const payload = await adminRequest("/api/push/admin/policies");
    setPolicies(Array.isArray(payload.policies) ? payload.policies : []);
  }, [adminRequest]);

  const loadRecipients = useCallback(async () => {
    const payload = await adminRequest("/api/push/admin/recipients");
    setRecipients(Array.isArray(payload.recipients) ? payload.recipients : []);
  }, [adminRequest]);

  const loadAll = useCallback(async () => {
    if (!sessionToken || !canUsePushAdmin) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      await Promise.all([loadApprovals(), loadPolicies(), loadRecipients()]);
    } catch (loadError) {
      setError(loadError?.message || "Could not load push notification data.");
    } finally {
      setLoading(false);
    }
  }, [canUsePushAdmin, loadApprovals, loadPolicies, loadRecipients, sessionToken]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function handleDecision(id, decision) {
    if (busyKey) return;
    setBusyKey(`${decision}:${id}`);
    setError("");
    setMessage("");
    try {
      const payload = await adminRequest(`/api/push/admin/notifications/${encodeURIComponent(id)}/${decision}`, {
        method: "POST",
        body: decision === "reject" ? { reason: "Rejected by administrator" } : {}
      });
      const status = payload?.notification?.status || "";
      setMessage(decision === "approve"
        ? `Notification approved and queued${status ? ` (${status.replaceAll("_", " ")})` : ""}.`
        : "Notification rejected.");
      await loadApprovals();
    } catch (decisionError) {
      setError(decisionError?.message || "Could not update the notification.");
    } finally {
      setBusyKey("");
    }
  }

  async function handlePolicyToggle(eventType, checked) {
    if (busyKey) return;
    setBusyKey(`policy:${eventType}`);
    setError("");
    setMessage("");
    try {
      await adminRequest(`/api/push/admin/policies/${encodeURIComponent(eventType)}`, {
        method: "PUT",
        body: { enabled: checked, autoApprove: checked }
      });
      setMessage(checked
        ? "Automatic delivery enabled for this event type."
        : "Automatic delivery disabled. Future events will wait for administrator approval.");
      await loadPolicies();
    } catch (policyError) {
      setError(policyError?.message || "Could not update the automation policy.");
    } finally {
      setBusyKey("");
    }
  }

  async function handleCreateAiDraft(event) {
    event.preventDefault();
    if (creating || !selectedRecipient) {
      if (!selectedRecipient) {
        setError("Choose a recipient for the AI draft.");
      }
      return;
    }
    const [role, rawId] = selectedRecipient.split(":");
    const targetId = Number(rawId);
    if (!role || !Number.isFinite(targetId)) {
      setError("Choose a valid recipient.");
      return;
    }
    setCreating(true);
    setError("");
    setMessage("");
    try {
      let requestId = "";
      try {
        requestId = crypto.randomUUID();
      } catch (_error) {
        requestId = `ai-${Date.now()}`;
      }
      await adminRequest("/api/push/admin/ai-drafts", {
        method: "POST",
        body: {
          target_user_id: targetId,
          target_user_role: role,
          prompt,
          context,
          request_id: requestId
        }
      });
      setMessage("AI draft created. Review it below before approving delivery.");
      setContext("");
      await loadApprovals();
    } catch (draftError) {
      setError(draftError?.message || "Could not create the AI draft.");
    } finally {
      setCreating(false);
    }
  }

  if (!sessionToken) {
    return (
      <section className="admin-panel admin-push">
        <div className="admin-push-empty">Sign in again to open the push notification approval center.</div>
      </section>
    );
  }

  if (!canUsePushAdmin) {
    return (
      <section className="admin-panel admin-push">
        <div className="admin-push-empty">Push approvals are available to administrators and supervisors.</div>
      </section>
    );
  }

  return (
    <section className="admin-panel admin-push">
      <div className="admin-push-head">
        <div>
          <span className="audit-eyebrow">Delivery control</span>
          <h4>Push notification approvals</h4>
          <p className="admin-push-intro">
            AI-generated messages are never delivered automatically. Review each draft, approve it, then let the delivery queue send it through FCM.
            System reminders may run automatically only when you enable an explicit policy below.
          </p>
        </div>
        <button type="button" className="admin-btn admin-btn--primary" onClick={() => void loadAll()} disabled={loading}>
          <RefreshCw size={15} aria-hidden="true" /> {loading ? "Loading…" : "Refresh"}
        </button>
      </div>

      <div className="admin-push-workflow" aria-label="Notification approval workflow">
        <span>AI Draft</span><b>→</b><span>Admin Approval</span><b>→</b><span>Delivery Queue</span><b>→</b><span>FCM</span>
      </div>

      {error ? <div className="admin-push-alert admin-push-alert--error" role="alert">{error}</div> : null}
      {message ? <div className="admin-push-alert admin-push-alert--ok" role="status">{message}</div> : null}

      <div className="admin-push-grid">
        <article className="admin-push-card admin-push-card--drafts">
          <div className="admin-push-card-head">
            <div>
              <h5>Pending approval</h5>
              <p>AI drafts and system events that need an administrator.</p>
            </div>
            <span className="admin-push-count">{notifications.length}</span>
          </div>

          <div className="admin-push-pending-list">
            {notifications.length ? notifications.map((item) => (
              <div className="admin-push-pending" key={item.id}>
                <div className="admin-push-pending-top">
                  <div className="admin-push-badges">
                    {item.is_ai_generated ? <span className="admin-push-badge admin-push-badge--ai">AI draft</span> : <span className="admin-push-badge">System event</span>}
                    <span className="admin-push-badge admin-push-badge--muted">{item.event_label || item.event_type}</span>
                  </div>
                  <small>{formatWhen(item.created_at)}</small>
                </div>
                <strong>{item.title}</strong>
                <p>{item.body}</p>
                <div className="admin-push-recipient">
                  <span>To</span>
                  <b>{item.recipient?.full_name || `User ${item.target_user_id}`}</b>
                  <small>{roleLabel(item.target_user_role)}</small>
                  {item.scheduled_for ? <small>· scheduled {formatWhen(item.scheduled_for)}</small> : null}
                </div>
                {item.requested_by_name ? <small className="admin-push-meta">Requested by {item.requested_by_name}</small> : null}
                <div className="admin-push-actions">
                  <button
                    type="button"
                    className="admin-btn admin-btn--success admin-btn--small"
                    onClick={() => handleDecision(item.id, "approve")}
                    disabled={Boolean(busyKey)}
                  >
                    {busyKey === `approve:${item.id}` ? <LoaderCircle size={14} className="push-spin" aria-hidden="true" /> : <Check size={14} aria-hidden="true" />}
                    Approve &amp; queue
                  </button>
                  <button
                    type="button"
                    className="admin-btn admin-btn--danger admin-btn--small"
                    onClick={() => handleDecision(item.id, "reject")}
                    disabled={Boolean(busyKey)}
                  >
                    {busyKey === `reject:${item.id}` ? <LoaderCircle size={14} className="push-spin" aria-hidden="true" /> : <X size={14} aria-hidden="true" />}
                    Reject
                  </button>
                </div>
              </div>
            )) : (
              <div className="admin-push-empty">
                {loading ? "Loading pending notifications…" : "Nothing is waiting for approval right now."}
              </div>
            )}
          </div>
        </article>

        <div className="admin-push-side">
          <article className="admin-push-card">
            <div className="admin-push-card-head">
              <div>
                <h5>Compose an AI reply draft</h5>
                <p>The draft stays in the approval queue until you approve it.</p>
              </div>
            </div>
            <form className="admin-push-form" onSubmit={handleCreateAiDraft}>
              <label htmlFor="adminPushRecipient">Recipient</label>
              <select
                id="adminPushRecipient"
                value={selectedRecipient}
                onChange={(event) => setSelectedRecipient(event.target.value)}
                disabled={creating}
                required
              >
                <option value="">Choose a recipient…</option>
                {recipients.map((recipient) => (
                  <option key={`${recipient.role}:${recipient.id}`} value={`${recipient.role}:${recipient.id}`}>
                    {recipient.full_name || `User ${recipient.id}`} · {roleLabel(recipient.role)}
                  </option>
                ))}
              </select>
              <label htmlFor="adminPushPrompt">Administrator instruction</label>
              <input
                id="adminPushPrompt"
                type="text"
                value={prompt}
                onChange={(event) => setPrompt(event.target.value)}
                maxLength={1500}
                disabled={creating}
                placeholder="What should the reply say?"
              />
              <label htmlFor="adminPushContext">Context (optional)</label>
              <textarea
                id="adminPushContext"
                rows={3}
                value={context}
                onChange={(event) => setContext(event.target.value)}
                maxLength={2500}
                disabled={creating}
                placeholder="Add only the context needed for the reply. Do not include OTPs, passwords, or unnecessary student data."
              />
              <button type="submit" className="admin-btn admin-btn--primary" disabled={creating || !selectedRecipient}>
                {creating ? <LoaderCircle size={15} className="push-spin" aria-hidden="true" /> : <Send size={15} aria-hidden="true" />}
                {creating ? "Creating draft…" : "Create AI draft"}
              </button>
              <p className="admin-push-hint">AI output is untrusted until reviewed. Phone numbers, emails, OTPs, passwords, and similar sensitive content are rejected automatically.</p>
            </form>
          </article>

          <article className="admin-push-card">
            <div className="admin-push-card-head">
              <div>
                <h5>Automation policies</h5>
                <p>Only explicitly enabled system events may bypass the approval queue. AI events never can.</p>
              </div>
            </div>
            <div className="admin-push-policy-list">
              {policies.map((policy) => (
                <label className={`admin-push-policy${policy.auto_approve ? " is-on" : ""}`} key={policy.event_type}>
                  <span>
                    <strong>{policy.label}</strong>
                    <small>{policy.description}</small>
                  </span>
                  {policy.auto_approve_allowed ? (
                    <input
                      type="checkbox"
                      checked={Boolean(policy.auto_approve)}
                      onChange={(event) => handlePolicyToggle(policy.event_type, event.target.checked)}
                      disabled={Boolean(busyKey)}
                      aria-label={`Automatically deliver ${policy.label}`}
                    />
                  ) : (
                    <span className="admin-push-locked">Admin approval always required</span>
                  )}
                </label>
              ))}
            </div>
            <p className="admin-push-hint">Enabling a policy allows automatic FCM delivery for that event on a best-effort basis. Reject/approve actions are recorded with the administrator name.</p>
          </article>
        </div>
      </div>
    </section>
  );
}
