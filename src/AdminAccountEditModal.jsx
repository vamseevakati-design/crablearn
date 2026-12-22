import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { combinePhoneNumber, countryCodes, splitPhoneNumber } from "./countryCodes";
import { EDUCATOR_QUALIFICATION_OPTIONS, EDUCATOR_SPECIALIZATION_OPTIONS } from "./educatorOptions";

function initialForm(person) {
  const user = person?.loginUser || {};
  const countryValue = String(user.country_code || person?.country || person?.country_code || "").trim().toUpperCase();
  const countryLookup = { INDIA: "IN", "UNITED STATES": "US", "UNITED KINGDOM": "GB", CANADA: "CA", AUSTRALIA: "AU" };
  const normalizedCountry = countryLookup[countryValue] || countryValue;
  const phoneParts = splitPhoneNumber(user.phone || person?.phone || "");
  return {
    fullName: user.full_name || person?.fullName || "",
    phone: phoneParts.localNumber,
    phoneCountryCode: phoneParts.countryCode,
    email: user.email || person?.email || "",
    qualification: user.qualification || person?.qualification || "",
    specialization: user.specialization || person?.specialization || "",
    grade: user.grade || person?.grade || "",
    subjects: user.subjects || person?.subjects || "",
    dateOfBirth: String(user.dob || person?.dateOfBirth || person?.dob || "").slice(0, 10),
    gender: user.gender || person?.gender || "",
    addressLine1: user.address_line1 || person?.addressLine1 || person?.address_line1 || "",
    addressLine2: user.address_line2 || person?.addressLine2 || person?.address_line2 || "",
    city: user.city || person?.city || "",
    state: user.state || person?.state || "",
    country: ["IN", "US", "GB", "CA", "AU"].includes(normalizedCountry) ? normalizedCountry : normalizedCountry ? "OTHER" : "",
    postalCode: user.postal_code || person?.postalCode || person?.postal_code || "",
    newPassword: "",
    confirmPassword: ""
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
    const phoneInput = form.phone.trim();
    const phone = combinePhoneNumber(form.phoneCountryCode, phoneInput);
    const email = form.email.trim().toLowerCase();
    const newPassword = form.newPassword;
    const confirmPassword = form.confirmPassword;
    if (!fullName) {
      setError("Full name is required.");
      return;
    }
    if (hasLogin && !phone && !email) {
      setError("Provide at least one phone number or email address.");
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
    if (hasLogin && (newPassword || confirmPassword)) {
      if (!newPassword) {
        setError("Enter a new password, or clear the Confirm password field to leave the password unchanged.");
        return;
      }
      if (newPassword !== confirmPassword) {
        setError("New password and Confirm password do not match.");
        return;
      }
      if (newPassword.length < 6) {
        setError("New password must be at least 6 characters.");
        return;
      }
    }
    setSaving(true);
    setError("");
    try {
      const profileExtras = {
        addressLine1: form.addressLine1.trim(),
        addressLine2: form.addressLine2.trim(),
        city: form.city.trim(),
        state: form.state.trim(),
        country: form.country.trim(),
        postalCode: form.postalCode.trim(),
        ...(isEducator
          ? {
            qualification: form.qualification.trim(),
            specialization: form.specialization.trim()
          }
          : {
            grade: form.grade.trim(),
            subjects: form.subjects.trim(),
            dateOfBirth: form.dateOfBirth,
            gender: form.gender
          })
      };
      await onSave({
        targetRole: person.role,
        fullName,
        ...(isRosterOnly
          ? {
            targetSource: "roster",
            targetIdentifier: person.identifier,
            phone,
            email,
            ...profileExtras
          }
          : {
            targetId: Number(loginUser.id),
            targetSource: loginUser.accountSource || "",
            phone,
            email,
            ...(newPassword ? { newPassword, confirmPassword } : {}),
            ...profileExtras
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
            <h3 id="adminEditAccountTitle">{isRosterOnly ? "Edit roster details" : "Edit profile"}</h3>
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
            <div className="admin-edit-field">
              <span>Phone{isRosterOnly ? " (optional)" : ""}</span>
              <div className="admin-edit-phone-row">
                <select
                  name="phoneCountryCode"
                  aria-label="Phone country code"
                  value={form.phoneCountryCode}
                  onChange={updateField("phoneCountryCode")}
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
              <span>Email{isRosterOnly ? " (optional)" : ""}</span>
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
            {!isEducator ? (
              <>
                <label className="admin-edit-field">
                  <span>Grade / class</span>
                  <input
                    name="grade"
                    type="text"
                    list="adminGradeOptions"
                    value={form.grade}
                    onChange={updateField("grade")}
                    maxLength={80}
                    placeholder="e.g. Class 8"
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
                    list="adminEditQualificationOptions"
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
                    list="adminEditSpecializationOptions"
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
          <datalist id="adminGradeOptions">
            {["LKG", "UKG", "Class 1", "Class 2", "Class 3", "Class 4", "Class 5", "Class 6", "Class 7", "Class 8", "Class 9", "Class 10", "Class 11", "Class 12"].map((option) => (
              <option key={option} value={option} />
            ))}
          </datalist>
          {isEducator ? (
            <>
              <datalist id="adminEditQualificationOptions">
                {EDUCATOR_QUALIFICATION_OPTIONS.map((option) => (
                  <option key={option} value={option} />
                ))}
              </datalist>
              <datalist id="adminEditSpecializationOptions">
                {EDUCATOR_SPECIALIZATION_OPTIONS.map((option) => (
                  <option key={option} value={option} />
                ))}
              </datalist>
            </>
          ) : null}
          {hasLogin ? (
            <div className="admin-edit-password-block">
              <span className="admin-edit-section-title">Reset password (optional)</span>
              <div className="admin-edit-grid">
                <label className="admin-edit-field">
                  <span>New password</span>
                  <input
                    name="newPassword"
                    type="password"
                    value={form.newPassword}
                    onChange={updateField("newPassword")}
                    maxLength={200}
                    autoComplete="new-password"
                    placeholder="Leave blank to keep current password"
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
                    placeholder="Re-enter new password"
                    disabled={saving}
                  />
                </label>
              </div>
              <p className="admin-edit-hint">Leave both password fields blank to keep the current password. A new password takes effect at the next sign-in.</p>
            </div>
          ) : null}
          {isRosterOnly ? (
            <p className="admin-edit-hint">
              This is a roster-only Accounts record. You can update the name, contact details and educator details saved
              in the People directory. This does not create a login account or a password.
            </p>
          ) : (
            <p className="admin-edit-hint">
              Full name is required, along with at least one phone number or email address. Phone or email is
              used to sign in, so a change takes effect on the next sign-in. The password changes only when you fill the optional password fields above.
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
