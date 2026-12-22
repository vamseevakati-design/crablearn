import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, GraduationCap, LockKeyhole, MapPin, UserRound } from "lucide-react";
import {
  DateInput,
  FormField,
  FormSection,
  MultiSelect,
  PasswordInput,
  PhoneInput,
  SearchableSelect,
  isValidPhoneValue,
  normalizePhoneForStorage
} from "./formControls";
import {
  ADDRESS_COUNTRY_OPTIONS,
  GENDER_OPTIONS,
  GRADE_OPTIONS,
  QUALIFICATION_OPTIONS,
  SPECIALIZATION_OPTIONS,
  SUBJECT_OPTION_VALUES,
  cityOptionsFor,
  stateOptionsFor
} from "./formOptions";

function todayIso() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

const blankForm = {
  fullName: "",
  phone: "",
  email: "",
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
  postalCode: "",
  password: "",
  confirmPassword: ""
};

export default function AdminAddAccountModal({ initialRole = "student", onClose, onSave }) {
  const [role, setRole] = useState(initialRole === "teacher" ? "teacher" : "student");
  const [form, setForm] = useState(blankForm);
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState("");
  const [saving, setSaving] = useState(false);
  const baselineRef = useRef(JSON.stringify(blankForm));
  const scrollRef = useRef(null);
  const dirty = JSON.stringify(form) !== baselineRef.current;
  const isEducator = role === "teacher";
  const roleLabel = isEducator ? "educator" : "student";

  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === "Escape" && !event.defaultPrevented && !saving) {
        event.preventDefault();
        handleClose();
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose, saving, dirty]);

  function setField(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
    setErrors((current) => {
      const keys = field === "phone" || field === "email" ? ["phone", "email", field] : [field];
      if (!keys.some((key) => current[key])) {
        return current;
      }
      const next = { ...current };
      keys.forEach((key) => delete next[key]);
      return next;
    });
    if (serverError) {
      setServerError("");
    }
  }

  function handleCountryChange(nextCountry) {
    setForm((current) => {
      const nextStates = stateOptionsFor(nextCountry).map((option) => option.value);
      const stateValid = !current.state || !nextStates.length || nextStates.includes(current.state);
      const nextState = stateValid ? current.state : "";
      const nextCities = cityOptionsFor(nextCountry, nextState).map((option) => option.value);
      const cityValid = !current.city || !nextCities.length || nextCities.includes(current.city);
      return { ...current, country: nextCountry, state: nextState, city: cityValid ? current.city : "" };
    });
    if (serverError) {
      setServerError("");
    }
  }

  function handleStateChange(nextState) {
    setForm((current) => {
      const nextCities = cityOptionsFor(current.country, nextState).map((option) => option.value);
      const cityValid = !current.city || !nextCities.length || nextCities.includes(current.city);
      return { ...current, state: nextState, city: cityValid ? current.city : "" };
    });
    if (serverError) {
      setServerError("");
    }
  }

  function handleRoleChange(nextRole) {
    if (saving || nextRole === role) {
      return;
    }
    setRole(nextRole);
    setErrors({});
    setServerError("");
  }

  function validate() {
    const next = {};
    const fullName = form.fullName.trim();
    const phone = form.phone.trim();
    const email = form.email.trim().toLowerCase();
    if (!fullName) {
      next.fullName = "Full name is required.";
    }
    if (!phone && !email) {
      next.phone = "Enter a phone number or email address.";
      next.email = "Enter an email address or phone number.";
    }
    if (phone && !isValidPhoneValue(phone)) {
      next.phone = "Enter a valid phone number for the selected country.";
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      next.email = "Enter a valid email address.";
    }
    if (form.dateOfBirth && (!/^\d{4}-\d{2}-\d{2}$/.test(form.dateOfBirth) || form.dateOfBirth > todayIso())) {
      next.dateOfBirth = "Date of birth cannot be in the future.";
    }
    if (!form.password) {
      next.password = "Set a temporary password for the new account.";
    } else if (form.password.length < 6) {
      next.password = "Password must be at least 6 characters.";
    }
    if (!form.confirmPassword) {
      next.confirmPassword = "Re-enter the temporary password.";
    } else if (form.password !== form.confirmPassword) {
      next.confirmPassword = "Passwords do not match.";
    }
    return next;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (saving) {
      return;
    }
    const nextErrors = validate();
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) {
      setServerError("");
      const focusIds = {
        fullName: "addFullName",
        phone: "addPhone",
        email: "addEmail",
        dateOfBirth: "addDob",
        password: "addPassword",
        confirmPassword: "addConfirm"
      };
      const firstKey = Object.keys(nextErrors)[0];
      window.requestAnimationFrame(() => document.getElementById(focusIds[firstKey] || "")?.focus());
      return;
    }
    setSaving(true);
    setServerError("");
    try {
      await onSave({
        role,
        fullName: form.fullName.trim(),
        phone: normalizePhoneForStorage(form.phone.trim(), "IN"),
        email: form.email.trim().toLowerCase(),
        password: form.password,
        confirmPassword: form.confirmPassword,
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
      setServerError(saveError?.message || "Could not add the new account.");
      setSaving(false);
    }
  }

  function handleClose() {
    if (saving) {
      return;
    }
    if (dirty && !window.confirm("You have unsaved changes. Discard them?")) {
      return;
    }
    onClose?.();
  }

  const stateOptions = stateOptionsFor(form.country);
  const cityOptions = cityOptionsFor(form.country, form.state);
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
      <section className="admin-edit-modal admin-edit-modal--modern" role="dialog" aria-modal="true" aria-labelledby="adminAddAccountTitle">
        <header className="admin-edit-head">
          <div>
            <span className="admin-edit-eyebrow">Enroll</span>
            <h3 id="adminAddAccountTitle">Enroll student or educator</h3>
            <p>Choose Student or Educator first, then fill in the details. Creates an approved Crablearn login.</p>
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
          <div className="admin-edit-scroll" ref={scrollRef}>
            {serverError ? (
              <div className="form-alert form-alert--error" role="alert">
                <AlertCircle size={16} aria-hidden="true" />
                <span>{serverError}</span>
              </div>
            ) : null}

            <FormSection title="Enroll as" description="Choose Student or Educator first — the form adapts to your choice." icon={<UserRound size={15} />}>
              <div className="form-role-picker" role="radiogroup" aria-label="Enroll as">
                <label className={`form-role-option${role === "student" ? " is-selected" : ""}`}>
                  <input type="radio" name="role" value="student" checked={role === "student"} onChange={() => handleRoleChange("student")} disabled={saving} />
                  <span className="form-role-option-text">
                    <strong>Student</strong>
                    <small>Grade, subjects, and learning profile</small>
                  </span>
                </label>
                <label className={`form-role-option${role === "teacher" ? " is-selected" : ""}`}>
                  <input type="radio" name="role" value="teacher" checked={role === "teacher"} onChange={() => handleRoleChange("teacher")} disabled={saving} />
                  <span className="form-role-option-text">
                    <strong>Educator</strong>
                    <small>Qualification, specialization, and teaching profile</small>
                  </span>
                </label>
              </div>
            </FormSection>

            <FormSection title="Personal details" description="Fields marked * are required. Provide at least one phone number or email." icon={<UserRound size={15} />}>
              <div className="form-grid">
                <FormField label="Full name" htmlFor="addFullName" required error={errors.fullName} className="form-field--full">
                  <input
                    id="addFullName"
                    name="fullName"
                    type="text"
                    className="form-control"
                    value={form.fullName}
                    onChange={(event) => setField("fullName", event.target.value)}
                    maxLength={160}
                    autoFocus
                    autoComplete="name"
                    required
                    disabled={saving}
                  />
                </FormField>
                <FormField label="Phone" htmlFor="addPhone" optional error={errors.phone}>
                  <PhoneInput
                    id="addPhone"
                    value={form.phone}
                    onChange={(value) => setField("phone", value)}
                    defaultCountry="IN"
                    placeholder="Phone number"
                    disabled={saving}
                  />
                </FormField>
                <FormField label="Email" htmlFor="addEmail" optional error={errors.email}>
                  <input
                    id="addEmail"
                    name="email"
                    type="email"
                    className="form-control"
                    value={form.email}
                    onChange={(event) => setField("email", event.target.value)}
                    maxLength={200}
                    autoComplete="email"
                    placeholder="name@example.com"
                    disabled={saving}
                  />
                </FormField>
                <FormField label="Date of birth" htmlFor="addDob" optional hint="DD-MM-YYYY" error={errors.dateOfBirth}>
                  <DateInput
                    id="addDob"
                    name="dateOfBirth"
                    value={form.dateOfBirth}
                    onChange={(value) => setField("dateOfBirth", value)}
                    disabled={saving}
                  />
                </FormField>
                <FormField label="Gender" htmlFor="addGender" optional error={errors.gender}>
                  <SearchableSelect
                    id="addGender"
                    value={form.gender}
                    onChange={(value) => setField("gender", value)}
                    options={GENDER_OPTIONS}
                    placeholder="Select gender"
                    disabled={saving}
                  />
                </FormField>
              </div>
            </FormSection>

            <FormSection
              title={isEducator ? "Teaching profile" : "Academic details"}
              description={isEducator ? "Optional — qualification, specialization, and what they teach." : "Optional — current grade and the subjects the student is learning."}
              icon={<GraduationCap size={15} />}
            >
              <div className="form-grid">
                {isEducator ? (
                  <>
                    <FormField label="Qualification" htmlFor="addQualification" optional error={errors.qualification}>
                      <SearchableSelect
                        id="addQualification"
                        value={form.qualification}
                        onChange={(value) => setField("qualification", value)}
                        options={QUALIFICATION_OPTIONS}
                        placeholder="Select or type qualification"
                        allowCustom
                        customLabel="Use qualification"
                        disabled={saving}
                      />
                    </FormField>
                    <FormField label="Specialization" htmlFor="addSpecialization" optional error={errors.specialization}>
                      <SearchableSelect
                        id="addSpecialization"
                        value={form.specialization}
                        onChange={(value) => setField("specialization", value)}
                        options={SPECIALIZATION_OPTIONS}
                        placeholder="Select or type subject"
                        allowCustom
                        customLabel="Use subject"
                        disabled={saving}
                      />
                    </FormField>
                  </>
                ) : (
                  <>
                    <FormField label="Grade / class" htmlFor="addGrade" optional error={errors.grade}>
                      <SearchableSelect
                        id="addGrade"
                        value={form.grade}
                        onChange={(value) => setField("grade", value)}
                        options={GRADE_OPTIONS}
                        placeholder="Select or type grade"
                        allowCustom
                        customLabel="Use grade"
                        disabled={saving}
                      />
                    </FormField>
                    <FormField label="Subjects" htmlFor="addSubjects" optional error={errors.subjects}>
                      <MultiSelect
                        id="addSubjects"
                        value={form.subjects}
                        onChange={(value) => setField("subjects", value)}
                        options={SUBJECT_OPTION_VALUES}
                        placeholder="Search subjects"
                        emptyLabel="Select subjects"
                        customLabel="Add subject"
                        hint="Select one or more preloaded subjects, or add a custom subject."
                        disabled={saving}
                      />
                    </FormField>
                  </>
                )}
              </div>
            </FormSection>

            <FormSection title="Address" description="All address fields are optional." icon={<MapPin size={15} />}>
              <div className="form-grid">
                <FormField label="Address line 1" htmlFor="addAddress1" optional className="form-field--full">
                  <input
                    id="addAddress1"
                    name="addressLine1"
                    type="text"
                    className="form-control"
                    value={form.addressLine1}
                    onChange={(event) => setField("addressLine1", event.target.value)}
                    maxLength={200}
                    autoComplete="address-line1"
                    placeholder="Street address"
                    disabled={saving}
                  />
                </FormField>
                <FormField label="Address line 2" htmlFor="addAddress2" optional className="form-field--full">
                  <input
                    id="addAddress2"
                    name="addressLine2"
                    type="text"
                    className="form-control"
                    value={form.addressLine2}
                    onChange={(event) => setField("addressLine2", event.target.value)}
                    maxLength={200}
                    autoComplete="address-line2"
                    placeholder="Area, landmark (optional)"
                    disabled={saving}
                  />
                </FormField>
                <FormField label="City" htmlFor="addCity" optional>
                  <SearchableSelect
                    id="addCity"
                    value={form.city}
                    onChange={(value) => setField("city", value)}
                    options={cityOptions}
                    placeholder={cityOptions.length ? "Select or type city" : "Type city"}
                    allowCustom
                    customLabel="Use city"
                    disabled={saving}
                  />
                </FormField>
                <FormField label="State" htmlFor="addState" optional>
                  <SearchableSelect
                    id="addState"
                    value={form.state}
                    onChange={handleStateChange}
                    options={stateOptions}
                    placeholder={stateOptions.length ? "Select or type state" : "Type state / region"}
                    allowCustom
                    customLabel="Use state"
                    disabled={saving}
                  />
                </FormField>
                <FormField label="Country" htmlFor="addCountry" optional>
                  <SearchableSelect
                    id="addCountry"
                    value={form.country}
                    onChange={handleCountryChange}
                    options={ADDRESS_COUNTRY_OPTIONS}
                    placeholder="Select country"
                    allowCustom
                    customLabel="Use country"
                    disabled={saving}
                  />
                </FormField>
                <FormField label="Postal / ZIP code" htmlFor="addPostal" optional>
                  <input
                    id="addPostal"
                    name="postalCode"
                    type="text"
                    className="form-control"
                    value={form.postalCode}
                    onChange={(event) => setField("postalCode", event.target.value)}
                    maxLength={20}
                    autoComplete="postal-code"
                    disabled={saving}
                  />
                </FormField>
              </div>
            </FormSection>

            <FormSection title="Sign-in password" description="Set a temporary password. The account is approved immediately." icon={<LockKeyhole size={15} />}>
              <div className="form-grid">
                <FormField label="Password" htmlFor="addPassword" required error={errors.password}>
                  <PasswordInput
                    id="addPassword"
                    value={form.password}
                    onChange={(event) => setField("password", event.target.value)}
                    placeholder="At least 6 characters"
                    autoComplete="new-password"
                    disabled={saving}
                    required
                  />
                </FormField>
                <FormField label="Confirm password" htmlFor="addConfirm" required error={errors.confirmPassword}>
                  <PasswordInput
                    id="addConfirm"
                    value={form.confirmPassword}
                    onChange={(event) => setField("confirmPassword", event.target.value)}
                    placeholder="Re-enter the password"
                    autoComplete="new-password"
                    disabled={saving}
                    required
                  />
                </FormField>
              </div>
              <p className="form-note">Share this temporary password securely. The user signs in with their phone or email and can change the password later.</p>
            </FormSection>
          </div>
          <footer className="admin-edit-actions">
            <button className="admin-btn admin-btn--ghost" type="button" onClick={handleClose} disabled={saving}>
              Cancel
            </button>
            <button className="admin-btn admin-btn--primary" type="submit" disabled={saving} aria-busy={saving}>
              {saving ? <><span className="form-spinner" aria-hidden="true" /> Enrolling...</> : `Enroll ${roleLabel}`}
            </button>
          </footer>
        </form>
      </section>
    </div>
  );

  return createPortal(modal, document.body);
}
