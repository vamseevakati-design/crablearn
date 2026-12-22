import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";

export default function AdminAddAccountModal({ initialRole = "student", onClose, onSave }) {
  const [role, setRole] = useState(initialRole === "teacher" ? "teacher" : "student");
  const [form, setForm] = useState({
    fullName: "",
    phone: "",
    email: "",
    password: "",
    confirmPassword: "",
    qualification: "",
    specialization: ""
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const isEducator = role === "teacher";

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

  const updateField = (field) => (event) => {
    setForm((current) => ({ ...current, [field]: event.target.value }));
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
    const password = form.password;
    const confirmPassword = form.confirmPassword;
    if (!fullName) {
      setError("Full name is required.");
      return;
    }
    if (!phone && !email) {
      setError("Enter a phone number, an email address, or both.");
      return;
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError("Enter a valid email address.");
      return;
    }
    if (!password) {
      setError("Set a temporary password for the new account.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Password and Confirm password do not match.");
      return;
    }
    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await onSave({
        role,
        fullName,
        phone,
        email,
        password,
        qualification: isEducator ? form.qualification.trim() : "",
        specialization: isEducator ? form.specialization.trim() : "",
        status: "approved"
      });
    } catch (saveError) {
      setError(saveError?.message || "Could not add the new account.");
      setSaving(false);
    }
  }

  function handleClose() {
    if (!saving) {
      onClose?.();
    }
  }

  const roleLabel = isEducator ? "educator" : "student";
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
        aria-labelledby="adminAddAccountTitle"
      >
        <header className="admin-edit-head">
          <div>
            <span className="admin-edit-eyebrow">Add a new account</span>
            <h3 id="adminAddAccountTitle">Add {roleLabel}</h3>
            <p>Creates an approved Crablearn login. Add a mapping next so classes can be scheduled.</p>
          </div>
          <button
            className="admin-edit-close"
            type="button"
            aria-label="Close add account"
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
              <span>Account type</span>
              <select name="role" value={role} onChange={(event) => setRole(event.target.value)} disabled={saving}>
                <option value="student">Student</option>
                <option value="teacher">Educator</option>
              </select>
            </label>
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
            {isEducator ? (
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
          <div className="admin-edit-password-block">
            <span className="admin-edit-section-title">Temporary sign-in password</span>
            <div className="admin-edit-grid">
              <label className="admin-edit-field">
                <span>Password</span>
                <input
                  name="password"
                  type="password"
                  value={form.password}
                  onChange={updateField("password")}
                  maxLength={200}
                  autoComplete="new-password"
                  placeholder="At least 6 characters"
                  disabled={saving}
                />
              </label>
              <label className="admin-edit-field">
                <span>Confirm password</span>
                <input
                  name="confirmPassword"
                  type="password"
                  value={form.confirmPassword}
                  onChange={updateField("confirmPassword")}
                  maxLength={200}
                  autoComplete="new-password"
                  placeholder="Re-enter the password"
                  disabled={saving}
                />
              </label>
            </div>
            <p className="admin-edit-hint">Share this temporary password securely. The user signs in with their phone or email and can change the password later.</p>
          </div>
          <p className="admin-edit-hint">
            At least one of phone or email is required. The account is approved immediately. After saving, map the{" "}
            {isEducator ? "educator to their students" : "student to an educator"} in the Mappings tab.
          </p>
          {error ? <div className="admin-edit-error" role="alert">{error}</div> : null}
          <footer className="admin-edit-actions">
            <button className="admin-btn admin-btn--ghost" type="button" onClick={handleClose} disabled={saving}>
              Cancel
            </button>
            <button className="admin-btn admin-btn--primary" type="submit" disabled={saving}>
              {saving ? "Adding..." : `Add ${roleLabel}`}
            </button>
          </footer>
        </form>
      </section>
    </div>
  );

  return createPortal(modal, document.body);
}
