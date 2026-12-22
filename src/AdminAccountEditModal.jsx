import React, { useEffect, useMemo, useRef, useState } from "react";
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

const COUNTRY_NAME_LOOKUP = {
  INDIA: "IN",
  "UNITED STATES": "US",
  "UNITED KINGDOM": "GB",
  CANADA: "CA",
  AUSTRALIA: "AU",
  "UNITED ARAB EMIRATES": "AE",
  SINGAPORE: "SG"
};

function todayIso() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function initialForm(person) {
  const user = person?.loginUser || {};
  const rawCountry = String(user.country_code || person?.country || person?.country_code || "").trim().toUpperCase();
  const country = COUNTRY_NAME_LOOKUP[rawCountry] || rawCountry;
  const rawDob = String(user.dob || person?.dateOfBirth || person?.dob || "").slice(0, 10);
  const rawGender = String(user.gender || person?.gender || "").trim();
  return {
    fullName: user.full_name || person?.fullName || "",
    phone: normalizePhoneForStorage(user.phone || person?.phone || "", "IN"),
    email: user.email || person?.email || "",
    qualification: user.qualification || person?.qualification || "",
    specialization: user.specialization || person?.specialization || "",
    grade: user.grade || person?.grade || "",
    subjects: user.subjects || person?.subjects || "",
    dateOfBirth: /^\d{4}-\d{2}-\d{2}$/.test(rawDob) ? rawDob : "",
    gender: GENDER_OPTIONS.some((option) => option.value === rawGender.toLowerCase()) ? rawGender.toLowerCase() : rawGender,
    addressLine1: user.address_line1 || person?.addressLine1 || person?.address_line1 || "",
    addressLine2: user.address_line2 || person?.addressLine2 || person?.address_line2 || "",
    city: user.city || person?.city || "",
    state: user.state || person?.state || "",
    country,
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
  const initial = useMemo(() => initialForm(person), [person]);
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState("");
  const [saving, setSaving] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const baselineRef = useRef(JSON.stringify(initial));
  const scrollRef = useRef(null);
  const dirty = JSON.stringify(form) !== baselineRef.current;

  useEffect(() => {
    const next = initialForm(person);
    baselineRef.current = JSON.stringify(next);
    setForm(next);
    setErrors({});
    setServerError("");
    setSaving(false);
    setPasswordOpen(false);
    scrollRef.current?.scrollTo({ top: 0 });
  }, [person]);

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

  if (!person || (!hasLogin && !(person.rosterEntry && person.identifier))) {
    return null;
  }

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
      return {
        ...current,
        country: nextCountry,
        state: nextState,
        city: cityValid ? current.city : ""
      };
    });
    setErrors((current) => {
      if (!current.country && !current.state && !current.city) {
        return current;
      }
      const next = { ...current };
      delete next.country;
      delete next.state;
      delete next.city;
      return next;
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
    setErrors((current) => {
      if (!current.state && !current.city) {
        return current;
      }
      const next = { ...current };
      delete next.state;
      delete next.city;
      return next;
    });
    if (serverError) {
      setServerError("");
    }
  }

  function validate() {
    const next = {};
    const fullName = form.fullName.trim();
    const phone = form.phone.trim();
    const email = form.email.trim().toLowerCase();
    if (!fullName) {
      next.fullName = "Full name is required.";
    }
    if (hasLogin && !phone && !email) {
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
    if (hasLogin && (form.newPassword || form.confirmPassword)) {
      if (!form.newPassword) {
        next.newPassword = "Enter a new password, or clear Confirm password to keep the current password.";
      } else if (form.newPassword.length < 6) {
        next.newPassword = "New password must be at least 6 characters.";
      }
      if (form.confirmPassword && form.newPassword !== form.confirmPassword) {
        next.confirmPassword = "Passwords do not match.";
      }
      if (!form.confirmPassword && form.newPassword) {
        next.confirmPassword = "Re-enter the new password to confirm.";
      }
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
      if (nextErrors.newPassword || nextErrors.confirmPassword) {
        setPasswordOpen(true);
      }
      const focusIds = {
        fullName: "editFullName",
        phone: "editPhone",
        email: "editEmail",
        dateOfBirth: "editDob",
        newPassword: "editNewPassword",
        confirmPassword: "editConfirmPassword"
      };
      const firstKey = Object.keys(nextErrors)[0];
      window.requestAnimationFrame(() => document.getElementById(focusIds[firstKey] || "")?.focus());
      return;
    }
    setSaving(true);
    setServerError("");
    try {
      const profileExtras = {
        addressLine1: form.addressLine1.trim(),
        addressLine2: form.addressLine2.trim(),
        city: form.city.trim(),
        state: form.state.trim(),
        country: form.country.trim(),
        postalCode: form.postalCode.trim(),
        dateOfBirth: form.dateOfBirth,
        gender: form.gender,
        ...(isEducator
          ? {
            qualification: form.qualification.trim(),
            specialization: form.specialization.trim()
          }
          : {
            grade: form.grade.trim(),
            subjects: form.subjects.trim()
          })
      };
      await onSave({
        targetRole: person.role,
        fullName: form.fullName.trim(),
        ...(isRosterOnly
          ? {
            targetSource: "roster",
            targetIdentifier: person.identifier,
            phone: normalizePhoneForStorage(form.phone.trim(), "IN"),
            email: form.email.trim().toLowerCase(),
            ...profileExtras
          }
          : {
            targetId: Number(loginUser.id),
            targetSource: loginUser.accountSource || "",
            phone: normalizePhoneForStorage(form.phone.trim(), "IN"),
            email: form.email.trim().toLowerCase(),
            ...(form.newPassword ? { newPassword: form.newPassword, confirmPassword: form.confirmPassword } : {}),
            ...profileExtras
          })
      });
    } catch (saveError) {
      setServerError(saveError?.message || "Could not update the account.");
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

  const status = hasLogin
    ? String(loginUser.status || person.status || "approved").replace(/_/g, " ")
    : "no login";
  const sourceLabel = isRosterOnly ? sourceLabelFor("roster") : sourceLabelFor(loginUser.accountSource);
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
      <section
        className="admin-edit-modal admin-edit-modal--modern"
        role="dialog"
        aria-modal="true"
        aria-labelledby="adminEditAccountTitle"
      >
        <header className="admin-edit-head">
          <div>
            <span className="admin-edit-eyebrow">Edit {isEducator ? "educator" : "student"}</span>
            <h3 id="adminEditAccountTitle">{isRosterOnly ? "Edit roster details" : isEducator ? "Edit educator profile" : "Edit student profile"}</h3>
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
          <div className="admin-edit-scroll" ref={scrollRef}>
            {isRosterOnly ? (
              <div className="form-alert form-alert--info">
                Roster-only record — this updates directory details only. No login is created or changed.
              </div>
            ) : null}
            {serverError ? (
              <div className="form-alert form-alert--error" role="alert">
                <AlertCircle size={16} aria-hidden="true" />
                <span>{serverError}</span>
              </div>
            ) : null}

            <FormSection title="Personal details" description="Fields marked * are required. Provide at least one phone number or email." icon={<UserRound size={15} />}>
              <div className="form-grid">
                <FormField label="Full name" htmlFor="editFullName" required error={errors.fullName} className="form-field--full">
                  <input
                    id="editFullName"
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
                <FormField label="Phone" htmlFor="editPhone" optional error={errors.phone}>
                  <PhoneInput
                    id="editPhone"
                    value={form.phone}
                    onChange={(value) => setField("phone", value)}
                    defaultCountry="IN"
                    placeholder="Phone number"
                    disabled={saving}
                  />
                </FormField>
                <FormField label="Email" htmlFor="editEmail" optional error={errors.email}>
                  <input
                    id="editEmail"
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
                <FormField label="Date of birth" htmlFor="editDob" optional hint="DD-MM-YYYY" error={errors.dateOfBirth}>
                  <DateInput
                    id="editDob"
                    name="dateOfBirth"
                    value={form.dateOfBirth}
                    onChange={(value) => setField("dateOfBirth", value)}
                    disabled={saving}
                  />
                </FormField>
                <FormField label="Gender" htmlFor="editGender" optional error={errors.gender}>
                  <SearchableSelect
                    id="editGender"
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
              description={isEducator ? "Qualification, specialization, and subjects you teach." : "Current grade and the subjects the student is learning."}
              icon={<GraduationCap size={15} />}
            >
              <div className="form-grid">
                {isEducator ? (
                  <>
                    <FormField label="Qualification" htmlFor="editQualification" optional error={errors.qualification}>
                      <SearchableSelect
                        id="editQualification"
                        value={form.qualification}
                        onChange={(value) => setField("qualification", value)}
                        options={QUALIFICATION_OPTIONS}
                        placeholder="Select or type qualification"
                        allowCustom
                        customLabel="Use qualification"
                        disabled={saving}
                      />
                    </FormField>
                    <FormField label="Specialization" htmlFor="editSpecialization" optional error={errors.specialization}>
                      <SearchableSelect
                        id="editSpecialization"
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
                    <FormField label="Grade / class" htmlFor="editGrade" optional error={errors.grade}>
                      <SearchableSelect
                        id="editGrade"
                        value={form.grade}
                        onChange={(value) => setField("grade", value)}
                        options={GRADE_OPTIONS}
                        placeholder="Select or type grade"
                        allowCustom
                        customLabel="Use grade"
                        disabled={saving}
                      />
                    </FormField>
                    <FormField label="Subjects" htmlFor="editSubjects" optional error={errors.subjects}>
                      <MultiSelect
                        id="editSubjects"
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
                <FormField label="Address line 1" htmlFor="editAddress1" optional className="form-field--full">
                  <input
                    id="editAddress1"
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
                <FormField label="Address line 2" htmlFor="editAddress2" optional className="form-field--full">
                  <input
                    id="editAddress2"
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
                <FormField label="City" htmlFor="editCity" optional>
                  <SearchableSelect
                    id="editCity"
                    value={form.city}
                    onChange={(value) => setField("city", value)}
                    options={cityOptions}
                    placeholder={cityOptions.length ? "Select or type city" : "Type city"}
                    allowCustom
                    customLabel="Use city"
                    disabled={saving}
                  />
                </FormField>
                <FormField label="State" htmlFor="editState" optional>
                  <SearchableSelect
                    id="editState"
                    value={form.state}
                    onChange={handleStateChange}
                    options={stateOptions}
                    placeholder={stateOptions.length ? "Select or type state" : "Type state / region"}
                    allowCustom
                    customLabel="Use state"
                    disabled={saving}
                  />
                </FormField>
                <FormField label="Country" htmlFor="editCountry" optional>
                  <SearchableSelect
                    id="editCountry"
                    value={form.country}
                    onChange={handleCountryChange}
                    options={ADDRESS_COUNTRY_OPTIONS}
                    placeholder="Select country"
                    allowCustom
                    customLabel="Use country"
                    disabled={saving}
                  />
                </FormField>
                <FormField label="Postal / ZIP code" htmlFor="editPostal" optional>
                  <input
                    id="editPostal"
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

            {hasLogin ? (
              <FormSection
                title="Reset password"
                description="Optional — leave closed to keep the current password."
                icon={<LockKeyhole size={15} />}
                collapsible
                open={passwordOpen}
                onOpenChange={(nextOpen) => {
                  setPasswordOpen(nextOpen);
                  if (!nextOpen) {
                    setForm((current) => ({ ...current, newPassword: "", confirmPassword: "" }));
                    setErrors((current) => {
                      if (!current.newPassword && !current.confirmPassword) {
                        return current;
                      }
                      const next = { ...current };
                      delete next.newPassword;
                      delete next.confirmPassword;
                      return next;
                    });
                  }
                }}
              >
                <div className="form-grid">
                  <FormField label="New password" htmlFor="editNewPassword" error={errors.newPassword}>
                    <PasswordInput
                      id="editNewPassword"
                      value={form.newPassword}
                      onChange={(event) => setField("newPassword", event.target.value)}
                      placeholder="At least 6 characters"
                      autoComplete="new-password"
                      disabled={saving}
                    />
                  </FormField>
                  <FormField label="Confirm password" htmlFor="editConfirmPassword" error={errors.confirmPassword}>
                    <PasswordInput
                      id="editConfirmPassword"
                      value={form.confirmPassword}
                      onChange={(event) => setField("confirmPassword", event.target.value)}
                      placeholder="Re-enter new password"
                      autoComplete="new-password"
                      disabled={saving}
                    />
                  </FormField>
                </div>
                <p className="form-note">Leave both fields blank to keep the current password. The new password is validated only when you fill this section.</p>
              </FormSection>
            ) : null}
          </div>
          <footer className="admin-edit-actions">
            <button className="admin-btn admin-btn--ghost" type="button" onClick={handleClose} disabled={saving}>
              Cancel
            </button>
            <button className="admin-btn admin-btn--primary" type="submit" disabled={saving} aria-busy={saving}>
              {saving ? <><span className="form-spinner" aria-hidden="true" /> Saving...</> : "Save changes"}
            </button>
          </footer>
        </form>
      </section>
    </div>
  );

  return createPortal(modal, document.body);
}
