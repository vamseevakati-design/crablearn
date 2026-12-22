import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { combinePhoneNumber, countryCodes } from "./countryCodes";
import { EDUCATOR_QUALIFICATION_OPTIONS, EDUCATOR_SPECIALIZATION_OPTIONS } from "./educatorOptions";

export default function AdminAddAccountModal({ initialRole = "student", onClose, onSave }) {
  const [role, setRole] = useState(initialRole === "teacher" ? "teacher" : "student");
  const [phoneCountryCode, setPhoneCountryCode] = useState("+91");
  const [form, setForm] = useState({
    fullName: "",
    phone: "",
    email: "",
    password: "",
    confirmPassword: "",
    qualification: "",
    specialization: "",
    grade: "",
    subjects: "",
    dateOfBirth: "",
    gender: "",
    addressLine1: "",
    addressLine2: "",
    city: "",
    state: "",
    country: "",
    postalCode: ""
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
    const phoneInput = form.phone.trim();
    const phone = combinePhoneNumber(phoneCountryCode, phoneInput);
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
    if (phoneInput && !phone) {
      setError("Enter a valid phone number.");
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
        grade: isEducator ? "" : form.grade.trim(),
        subjects: isEducator ? "" : form.subjects.trim(),
        dateOfBirth: form.dateOfBirth,
        gender: form.gender,
        addressLine1: form.addressLine1.trim(),
        addressLine2: form.addressLine2.trim(),
        city: form.city.trim(),
        state: form.state.trim(),
        country: form.country.trim(),
        postalCode: form.postalCode.trim(),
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
            <span className="admin-edit-eyebrow">Enroll</span>
            <h3 id="adminAddAccountTitle">Enroll student or educator</h3>
            <p>First choose Student or Educator, then fill in the details. Creates an approved Crablearn login.</p>
          </div>
          <button
            className="admin-edit-close"
            type="button"
            aria-label="Close enroll form"
            title="Close"
            onClick={handleClose}
            disabled={saving}
          >
            ×
          </button>
        </header>
        <form className="admin-edit-form" onSubmit={handleSubmit} noValidate>
          <div className="admin-edit-grid">
            <div className="admin-edit-field admin-edit-field--wide admin-enroll-role-field">
              <span>1. Enroll as <b>*</b></span>
              <div className="admin-enroll-role-options" role="radiogroup" aria-label="Enroll as">
                <label className={`admin-enroll-role-option${role === "student" ? " is-selected" : ""}`}>
                  <input
                    type="radio"
                    name="role"
                    value="student"
                    checked={role === "student"}
                    onChange={() => {
                      setRole("student");
                      if (error) setError("");
                    }}
                    disabled={saving}
                  />
                  <span>Student</span>
                </label>
                <label className={`admin-enroll-role-option${role === "teacher" ? " is-selected" : ""}`}>
                  <input
                    type="radio"
                    name="role"
                    value="teacher"
                    checked={role === "teacher"}
                    onChange={() => {
                      setRole("teacher");
                      if (error) setError("");
                    }}
                    disabled={saving}
                  />
                  <span>Educator</span>
                </label>
              </div>
            </div>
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
            <div className="admin-edit-field">
              <span>Phone</span>
              <div className="admin-edit-phone-row">
                <select
                  name="phoneCountryCode"
                  aria-label="Phone country code"
                  value={phoneCountryCode}
                  onChange={(event) => setPhoneCountryCode(event.target.value)}
                  disabled={saving}
                >
                  {countryCodes.map((country) => (
                    <option key={country.value} value={country.value}>{country.label}</option>
                  ))}
                </select>
                <input
                  name="phone"
                  type="tel"
                  aria-label="Phone number"
                  value={form.phone}
                  onChange={updateField("phone")}
                  maxLength={25}
                  autoComplete="off"
                  placeholder="Phone number"
                  disabled={saving}
                />
              </div>
            </div>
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
            <label className="admin-edit-field">
              <span>Date of birth</span>
              <input
                name="dateOfBirth"
                type="date"
                value={form.dateOfBirth}
                onChange={updateField("dateOfBirth")}
                disabled={saving}
              />
            </label>
            <label className="admin-edit-field">
              <span>Gender</span>
              <select name="gender" value={form.gender} onChange={updateField("gender")} disabled={saving}>
                <option value="">Select gender</option>
                <option value="male">Male</option>
                <option value="female">Female</option>
                <option value="other">Other</option>
              </select>
            </label>
            {!isEducator ? (
              <>
                <label className="admin-edit-field">
                  <span>Grade / class</span>
                  <input
                    name="grade"
                    type="text"
                    list="adminAddGradeOptions"
                    value={form.grade}
                    onChange={updateField("grade")}
                    maxLength={80}
                    placeholder="e.g. Class 8"
                    disabled={saving}
                  />
                </label>
                <label className="admin-edit-field admin-edit-field--wide">
                  <span>Subjects</span>
                  <input
                    name="subjects"
                    type="text"
                    value={form.subjects}
                    onChange={updateField("subjects")}
                    maxLength={500}
                    placeholder="e.g. Mathematics, Science, English"
                    disabled={saving}
                  />
                  <small className="admin-edit-field-note">Separate multiple subjects with commas.</small>
                </label>
              </>
            ) : null}
            {isEducator ? (
              <>
                <label className="admin-edit-field">
                  <span>Qualification</span>
                  <input
                    name="qualification"
                    type="text"
                    list="adminAddQualificationOptions"
                    value={form.qualification}
                    onChange={updateField("qualification")}
                    maxLength={160}
                    autoComplete="off"
                    placeholder="Choose a qualification or type your own"
                    disabled={saving}
                  />
                </label>
                <label className="admin-edit-field">
                  <span>Specialization</span>
                  <input
                    name="specialization"
                    type="text"
                    list="adminAddSpecializationOptions"
                    value={form.specialization}
                    onChange={updateField("specialization")}
                    maxLength={160}
                    autoComplete="off"
                    placeholder="Choose a subject or type your own"
                    disabled={saving}
                  />
                </label>
                <p className="admin-edit-field-note admin-edit-options-note">Select a suggestion from the list — or simply type the exact qualification / subject if it is not listed.</p>
              </>
            ) : null}
            <label className="admin-edit-field admin-edit-field--wide">
              <span>Address line 1</span>
              <input
                name="addressLine1"
                type="text"
                value={form.addressLine1}
                onChange={updateField("addressLine1")}
                maxLength={200}
                autoComplete="address-line1"
                placeholder="Street address"
                disabled={saving}
              />
            </label>
            <label className="admin-edit-field admin-edit-field--wide">
              <span>Address line 2</span>
              <input
                name="addressLine2"
                type="text"
                value={form.addressLine2}
                onChange={updateField("addressLine2")}
                maxLength={200}
                autoComplete="address-line2"
                placeholder="Area, landmark (optional)"
                disabled={saving}
              />
            </label>
            <label className="admin-edit-field">
              <span>City</span>
              <input
                name="city"
                type="text"
                value={form.city}
                onChange={updateField("city")}
                maxLength={100}
                autoComplete="address-level2"
                disabled={saving}
              />
            </label>
            <label className="admin-edit-field">
              <span>State</span>
              <input
                name="state"
                type="text"
                value={form.state}
                onChange={updateField("state")}
                maxLength={100}
                autoComplete="address-level1"
                disabled={saving}
              />
            </label>
            <label className="admin-edit-field">
              <span>Country</span>
              <select name="country" value={form.country} onChange={updateField("country")} disabled={saving}>
                <option value="">Select country</option>
                <option value="IN">India</option>
                <option value="US">United States</option>
                <option value="GB">United Kingdom</option>
                <option value="CA">Canada</option>
                <option value="AU">Australia</option>
                <option value="OTHER">Other</option>
              </select>
            </label>
            <label className="admin-edit-field">
              <span>Postal / ZIP code</span>
              <input
                name="postalCode"
                type="text"
                value={form.postalCode}
                onChange={updateField("postalCode")}
                maxLength={20}
                autoComplete="postal-code"
                disabled={saving}
              />
            </label>
          </div>
          <datalist id="adminAddGradeOptions">
            {["LKG", "UKG", "Class 1", "Class 2", "Class 3", "Class 4", "Class 5", "Class 6", "Class 7", "Class 8", "Class 9", "Class 10", "Class 11", "Class 12"].map((option) => (
              <option key={option} value={option} />
            ))}
          </datalist>
          {isEducator ? (
            <>
              <datalist id="adminAddQualificationOptions">
                {EDUCATOR_QUALIFICATION_OPTIONS.map((option) => (
                  <option key={option} value={option} />
                ))}
              </datalist>
              <datalist id="adminAddSpecializationOptions">
                {EDUCATOR_SPECIALIZATION_OPTIONS.map((option) => (
                  <option key={option} value={option} />
                ))}
              </datalist>
            </>
          ) : null}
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
              {saving ? "Enrolling..." : `Enroll ${roleLabel}`}
            </button>
          </footer>
        </form>
      </section>
    </div>
  );

  return createPortal(modal, document.body);
}
