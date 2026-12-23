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
    if (!phone) {
      next.phone = "Phone number is required.";
    } else if (!isValidPhoneValue(phone)) {
      next.phone = "Enter a valid phone number for the selected country.";
    }
    if (!email) {
      next.email = "Email address is required.";
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      next.email = "Enter a valid email address.";
    }
    if (!form.dateOfBirth) {
      next.dateOfBirth = "Date of birth is required.";
    } else if (!/^\d{4}-\d{2}-\d{2}$/.test(form.dateOfBirth) || form.dateOfBirth > todayIso()) {
      next.dateOfBirth = "Enter a valid date of birth that is not in the future.";
    }
    if (!form.gender.trim()) {
      next.gender = "Select a gender.";
    }
    if (isEducator) {
      if (!form.qualification.trim()) {
        next.qualification = "Qualification is required.";
      }
      if (!form.specialization.trim()) {
        next.specialization = "Specialization is required.";
      }
    } else {
      if (!form.grade.trim()) {
        next.grade = "Grade / class is required.";
      }
      if (!form.subjects.trim()) {
        next.subjects = "Select at least one subject.";
      }
    }
    if (!form.addressLine1.trim()) {
      next.addressLine1 = "Address line 1 is required.";
    }
    if (!form.addressLine2.trim()) {
      next.addressLine2 = "Address line 2 is required.";
    }
    if (!form.city.trim()) {
      next.city = "City is required.";
    }
    if (!form.state.trim()) {
      next.state = "State is required.";
    }
    if (!form.country.trim()) {
      next.country = "Country is required.";
    }
    if (!form.postalCode.trim()) {
      next.postalCode = "Postal / ZIP code is required.";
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
        gender: "addGender",
        qualification: "addQualification",
        specialization: "addSpecialization",
        grade: "addGrade",
        subjects: "addSubjects",
        addressLine1: "addAddress1",
        addressLine2: "addAddress2",
        city: "addCity",
        state: "addState",
        country: "addCountry",
        postalCode: "addPostal",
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
            <p>Choose Student or Educator first, then fill in the details.</p>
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

            <div className="form-role-picker" role="radiogroup" aria-label="Enroll as">
              <label className={`form-role-option${role === "student" ? " is-selected" : ""}`}>
                <input type="radio" name="role" value="student" checked={role === "student"} onChange={() => handleRoleChange("student")} disabled={saving} />
                <span className="form-role-option-text">
                  <strong>Student</strong>
                  <small>Grade, subjects &amp; learning profile</small>
                </span>
              </label>
              <label className={`form-role-option${role === "teacher" ? " is-selected" : ""}`}>
                <input type="radio" name="role" value="teacher" checked={role === "teacher"} onChange={() => handleRoleChange("teacher")} disabled={saving} />
                <span className="form-role-option-text">
                  <strong>Educator</strong>
                  <small>Qualification &amp; teaching profile</small>
                </span>
              </label>
            </div>

            <FormSection title="Personal details" description="All personal details are required." icon={<UserRound size={15} />}>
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
                <FormField label="Phone" htmlFor="addPhone" required error={errors.phone}>
                  <PhoneInput
                    id="addPhone"
                    value={form.phone}
                    onChange={(value) => setField("phone", value)}
                    defaultCountry="IN"
                    placeholder="Phone number"
                    disabled={saving}
                    required
                  />
                </FormField>
                <FormField label="Email" htmlFor="addEmail" required error={errors.email}>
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
                    required
                  />
                </FormField>
                <FormField label="Date of birth" htmlFor="addDob" hint="DD-MM-YYYY" required error={errors.dateOfBirth}>
                  <DateInput
                    id="addDob"
                    name="dateOfBirth"
                    value={form.dateOfBirth}
                    onChange={(value) => setField("dateOfBirth", value)}
                    disabled={saving}
                    required
                  />
                </FormField>
                <FormField label="Gender" htmlFor="addGender" required error={errors.gender}>
                  <SearchableSelect
                    id="addGender"
                    value={form.gender}
                    onChange={(value) => setField("gender", value)}
                    options={GENDER_OPTIONS}
                    placeholder="Select gender"
                    disabled={saving}
                    required
                  />
                </FormField>
              </div>
            </FormSection>

            <FormSection
              title={isEducator ? "Teaching profile" : "Academic details"}
              description={isEducator ? "Qualification, specialization, and what they teach." : "Current grade and the subjects the student is learning."}
              icon={<GraduationCap size={15} />}
            >
              <div className="form-grid">
                {isEducator ? (
                  <>
                    <FormField label="Qualification" htmlFor="addQualification" required error={errors.qualification}>
                      <SearchableSelect
                        id="addQualification"
                        value={form.qualification}
                        onChange={(value) => setField("qualification", value)}
                        options={QUALIFICATION_OPTIONS}
                        placeholder="Select or type qualification"
                        allowCustom
                        customLabel="Use qualification"
                        disabled={saving}
                        required
                      />
                    </FormField>
                    <FormField label="Specialization" htmlFor="addSpecialization" required error={errors.specialization}>
                      <SearchableSelect
                        id="addSpecialization"
                        value={form.specialization}
                        onChange={(value) => setField("specialization", value)}
                        options={SPECIALIZATION_OPTIONS}
                        placeholder="Select or type subject"
                        allowCustom
                        customLabel="Use subject"
                        disabled={saving}
                        required
                      />
                    </FormField>
                  </>
                ) : (
                  <>
                    <FormField label="Grade / class" htmlFor="addGrade" required error={errors.grade}>
                      <SearchableSelect
                        id="addGrade"
                        value={form.grade}
                        onChange={(value) => setField("grade", value)}
                        options={GRADE_OPTIONS}
                        placeholder="Select or type grade"
                        allowCustom
                        customLabel="Use grade"
                        disabled={saving}
                        required
                      />
                    </FormField>
                    <FormField label="Subjects" htmlFor="addSubjects" required error={errors.subjects}>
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
                        required
                      />
                    </FormField>
                  </>
                )}
              </div>
            </FormSection>

            <FormSection title="Address" description="All address fields are required." icon={<MapPin size={15} />}>
              <div className="form-grid">
                <FormField label="Address line 1" htmlFor="addAddress1" required error={errors.addressLine1} className="form-field--full">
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
                    required
                  />
                </FormField>
                <FormField label="Address line 2" htmlFor="addAddress2" required error={errors.addressLine2} className="form-field--full">
                  <input
                    id="addAddress2"
                    name="addressLine2"
                    type="text"
                    className="form-control"
                    value={form.addressLine2}
                    onChange={(event) => setField("addressLine2", event.target.value)}
                    maxLength={200}
                    autoComplete="address-line2"
                    placeholder="Apartment, area, landmark"
                    disabled={saving}
                    required
                  />
                </FormField>
                <FormField label="City" htmlFor="addCity" required error={errors.city}>
                  <SearchableSelect
                    id="addCity"
                    value={form.city}
                    onChange={(value) => setField("city", value)}
                    options={cityOptions}
                    placeholder={cityOptions.length ? "Select or type city" : "Type city"}
                    allowCustom
                    customLabel="Use city"
                    disabled={saving}
                    required
                  />
                </FormField>
                <FormField label="State" htmlFor="addState" required error={errors.state}>
                  <SearchableSelect
                    id="addState"
                    value={form.state}
                    onChange={handleStateChange}
                    options={stateOptions}
                    placeholder={stateOptions.length ? "Select or type state" : "Type state / region"}
                    allowCustom
                    customLabel="Use state"
                    disabled={saving}
                    required
                  />
                </FormField>
                <FormField label="Country" htmlFor="addCountry" required error={errors.country}>
                  <SearchableSelect
                    id="addCountry"
                    value={form.country}
                    onChange={handleCountryChange}
                    options={ADDRESS_COUNTRY_OPTIONS}
                    placeholder="Select country"
                    allowCustom
                    customLabel="Use country"
                    disabled={saving}
                    required
                  />
                </FormField>
                <FormField label="Postal / ZIP code" htmlFor="addPostal" required error={errors.postalCode}>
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
                    required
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
