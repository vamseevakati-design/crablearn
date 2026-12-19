import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";

function initialForm(person) {
  const user = person?.loginUser || {};
  return {
    fullName: user.full_name || person?.fullName || "",
    phone: user.phone || "",
    email: user.email || "",
    qualification: user.qualification || "",
    specialization: user.specialization || ""
  };
}

function sourceLabelFor(accountSource) {
  if (accountSource === "postgres") {
    return "PostgreSQL login account";
  }
  if (accountSource === "local") {
    return "Local login account";
  }
  if (accountSource === "roster") {
    return "Accounts roster record";
  }
  return "Login account";
}

export default function AdminAccountEditModal({ person, onClose, onSave }) {
  const loginUser = person?.loginUser || {};
  const hasLogin = Boolean(loginUser.id);
  const isRosterOnly = !hasLogin;
  const isEducator = person?.role === "teacher";
  const [form, setForm] = useState(() => initialForm(person));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setForm(initialForm(person));
    setSaving(false);
    setError("");
  }, [person]);

  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === "Escape" && !saving) {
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
  }, [onClose, saving]);

  if (!person || (!hasLogin && !(person.rosterEntry && person.identifier))) {
    return null;
  }

  const updateField = (field) => (event) => {
    const value = event.target.value;
    setForm((current) => ({ ...current, [field]: value }));
    if (error) {
      setError("");
    }
  };

  async function handleSubmit(event) {
    event.preventDefault();
    if (saving) {
      return;
    }
    const fullName = form.fullName.trim();
    const phone = form.phone.trim();
    const email = form.email.trim().toLowerCase();
    if (!fullName) {
      setError("Full name is required.");
      return;
    }
    if (hasLogin && !phone && !email) {
      setError("Provide at least one phone number or email address.");
      return;
    }
    if (hasLogin && email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError("Enter a valid email address.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await onSave({
        targetRole: person.role,
        fullName,
        ...(isRosterOnly
          ? {
            targetSource: "roster",
            targetIdentifier: person.identifier
          }
          : {
            targetId: Number(loginUser.id),
            targetSource: loginUser.accountSource || "",
            phone,
            email,
            ...(isEducator ? {
              qualification: form.qualification.trim(),
              specialization: form.specialization.trim()
            } : {})
          })
      });
    } catch (saveError) {
      setError(saveError?.message || "Could not update the account.");
      setSaving(false);
    }
  }

  function handleClose() {
    if (!saving) {
      onClose?.();
    }
  }

  const status = hasLogin
    ? String(loginUser.status || person.status || "approved").replace(/_/g, " ")
    : "no login";
  const sourceLabel = isRosterOnly ? sourceLabelFor("roster") : sourceLabelFor(loginUser.accountSource);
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
        className="admin-edit-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="adminEditAccountTitle"
      >
        <header className="admin-edit-head">
          <div>
            <span className="admin-edit-eyebrow">Edit {isEducator ? "educator" : "student"}</span>
            <h3 id="adminEditAccountTitle">{isRosterOnly ? "Edit roster name" : "Edit profile"}</h3>
            <p>{sourceLabel} · ID {hasLogin ? loginUser.id : person.identifier} · {status}</p>
          </div>
          <button
            className="admin-edit-close"
            type="button"
            aria-label="Close edit profile"
            title="Close"
            onClick={handleClose}
            disabled={saving}
          >
            ×
          </button>
        </header>
        <form className="admin-edit-form" onSubmit={handleSubmit} noValidate>
          <div className="admin-edit-grid">
            <label className="admin-edit-field admin-edit-field--wide">
              <span>Full name</span>
              <input
                name="fullName"
                type="text"
                value={form.fullName}
                onChange={updateField("fullName")}
                maxLength={160}
                autoFocus
                required
                disabled={saving}
              />
            </label>
            {hasLogin ? (
              <>
                <label className="admin-edit-field">
                  <span>Phone</span>
                  <input
                    name="phone"
                    type="tel"
                    value={form.phone}
                    onChange={updateField("phone")}
                    maxLength={40}
                    autoComplete="off"
                    placeholder="Phone number"
                    disabled={saving}
                  />
                </label>
                <label className="admin-edit-field">
                  <span>Email</span>
                  <input
                    name="email"
                    type="email"
                    value={form.email}
                    onChange={updateField("email")}
                    maxLength={200}
                    autoComplete="off"
                    placeholder="name@example.com"
                    disabled={saving}
                  />
                </label>
              </>
            ) : null}
            {hasLogin && isEducator ? (
              <>
                <label className="admin-edit-field">
                  <span>Qualification</span>
                  <input
                    name="qualification"
                    type="text"
                    value={form.qualification}
                    onChange={updateField("qualification")}
                    maxLength={160}
                    disabled={saving}
                  />
                </label>
                <label className="admin-edit-field">
                  <span>Specialization</span>
                  <input
                    name="specialization"
                    type="text"
                    value={form.specialization}
                    onChange={updateField("specialization")}
                    maxLength={160}
                    disabled={saving}
                  />
                </label>
              </>
            ) : null}
          </div>
          {isRosterOnly ? (
            <p className="admin-edit-hint">
              This is a roster-only Accounts record. Its display name can be updated here for every Accounts
              entry with this roster ID. Phone, email, qualification and login details require a linked login account.
            </p>
          ) : (
            <p className="admin-edit-hint">
              Full name is required, along with at least one phone number or email address. Phone or email is
              used to sign in, so a change takes effect on the next sign-in. The password is not changed here.
            </p>
          )}
          {error ? (
            <div className="admin-edit-error" role="alert">{error}</div>
          ) : null}
          <footer className="admin-edit-actions">
            <button className="admin-btn admin-btn--ghost" type="button" onClick={handleClose} disabled={saving}>
              Cancel
            </button>
            <button className="admin-btn admin-btn--primary" type="submit" disabled={saving}>
              {saving ? "Saving..." : "Save changes"}
            </button>
          </footer>
        </form>
      </section>
    </div>
  );

  return createPortal(modal, document.body);
}
