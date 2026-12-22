import React, { useEffect } from "react";
import { createPortal } from "react-dom";

export default function AdminOffboardModal({ person, busy = false, error = "", onClose, onConfirm }) {
  const isExited = person?.status === "exited";
  const isRosterOnly = !person?.loginUser?.id;
  const roleLabel = person?.role === "teacher" ? "educator" : "student";
  const name = person?.fullName || "this person";
  const mappingCount = Array.isArray(person?.mappingNames) ? person.mappingNames.length : 0;

  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === "Escape" && !busy) {
        event.preventDefault();
        onClose?.();
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose, busy]);

  if (!person) {
    return null;
  }

  function handleClose() {
    if (!busy) {
      onClose?.();
    }
  }

  const modal = (
    <div
      className="admin-edit-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          handleClose();
        }
      }}
    >
      <section
        className="admin-edit-modal admin-offboard-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="adminOffboardTitle"
      >
        <header className="admin-edit-head">
          <div>
            <span className="admin-edit-eyebrow">{isExited ? "Reactivate account" : "Offboard account"}</span>
            <h3 id="adminOffboardTitle">{isExited ? `Reactivate ${name}?` : `Remove ${name} from the organisation?`}</h3>
            <p>
              {roleLabel} · {person.phone || person.email || "No contact"} · {isRosterOnly ? "Accounts roster record (no login)" : "Login account"}
            </p>
          </div>
          <button
            className="admin-edit-close"
            type="button"
            aria-label="Close offboarding dialog"
            title="Close"
            onClick={handleClose}
            disabled={busy}
          >
            ×
          </button>
        </header>
        <div className="admin-offboard-body">
          {isExited ? (
            <>
              <p className="admin-offboard-lead">
                This restores sign-in access for {name}. Previous mappings and cancelled classes are not restored automatically —
                re-add mappings in the Mappings tab.
              </p>
              <div className="admin-offboard-note">
                History, Accounts records, and profile details are still preserved.
              </div>
            </>
          ) : (
            <>
              <p className="admin-offboard-lead">
                Mark this {roleLabel} as <strong>Exited / Retired</strong> to safely remove them from active teaching and learning.
              </p>
              <ul className="admin-offboard-list">
                <li>Blocks sign-in and live-classroom access</li>
                {isRosterOnly ? (
                  <li>Marks the Accounts roster directory record as exited — no login exists to block</li>
                ) : (
                  <>
                    <li>Removes their {mappingCount ? `${mappingCount} active ` : "active "}mapping{mappingCount === 1 ? "" : "s"}</li>
                    <li>Cancels their upcoming scheduled classes</li>
                  </>
                )}
                <li>Keeps class history, Accounts records, and profile details</li>
                <li>Can be reactivated later from the same row</li>
              </ul>
              <div className="admin-offboard-note">
                <strong>Why not permanent delete?</strong> Class and fee history must stay intact, so accounts are archived as Exited / Retired
                instead of being erased. The person stops appearing in active scheduling and cannot sign in.
              </div>
            </>
          )}
          {error ? <div className="admin-edit-error" role="alert">{error}</div> : null}
          <footer className="admin-edit-actions">
            <button className="admin-btn admin-btn--ghost" type="button" onClick={handleClose} disabled={busy}>
              Cancel
            </button>
            {isExited ? (
              <button className="admin-btn admin-btn--primary" type="button" onClick={() => onConfirm("reactivate")} disabled={busy}>
                {busy ? "Reactivating..." : "Reactivate account"}
              </button>
            ) : (
              <button className="admin-btn admin-btn--danger" type="button" onClick={() => onConfirm("exit")} disabled={busy}>
                {busy ? "Offboarding..." : "Exit / Retire"}
              </button>
            )}
          </footer>
        </div>
      </section>
    </div>
  );

  return createPortal(modal, document.body);
}
