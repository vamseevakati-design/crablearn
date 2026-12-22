import React, { useState } from "react";
import { FormField, PhoneInput, SearchableSelect, isValidPhoneValue } from "./formControls";

const PROGRAM_OPTIONS = [
  "Home Tuition 1-on-1",
  "Live online 1-on-1",
  "Classes LKG–3",
  "Classes 4–12",
  "IIT-JEE",
  "NEET",
  "Government exams",
  "UPSC",
  "Defence exams",
  "Become educator"
];

/**
 * Parent callback / contact form shared by the home contact section and the
 * "Book an Educator" page. Submits through the existing App handler.
 */
export default function CallbackForm({ idPrefix = "", includeEducatorProgram = false, onSubmit }) {
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const ids = {
    parentName: idPrefix ? `${idPrefix}ParentName` : "parentName",
    parentPhone: idPrefix ? `${idPrefix}ParentPhone` : "parentPhone",
    program: idPrefix ? `${idPrefix}Program` : "program",
    message: idPrefix ? `${idPrefix}Message` : "message"
  };
  const programs = includeEducatorProgram ? PROGRAM_OPTIONS : PROGRAM_OPTIONS.filter((item) => item !== "Become educator");
  const programOptions = programs.map((item) => ({ value: item, label: item }));

  function clearError(field) {
    setErrors((current) => {
      if (!current[field]) {
        return current;
      }
      const next = { ...current };
      delete next[field];
      return next;
    });
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting) {
      return;
    }
    const formData = new FormData(event.currentTarget);
    const parentName = String(formData.get("parentName") || "").trim();
    const parentPhone = String(formData.get("parentPhone") || "").trim();
    const program = String(formData.get("program") || "").trim();
    const nextErrors = {};
    if (!parentName) {
      nextErrors.parentName = "Parent name is required.";
    }
    if (!parentPhone) {
      nextErrors.parentPhone = "Enter a phone number so we can call you back.";
    } else if (!isValidPhoneValue(parentPhone)) {
      nextErrors.parentPhone = "Enter a valid phone number for the selected country.";
    }
    if (!program) {
      nextErrors.program = "Choose a program.";
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) {
      const focusIds = {
        parentName: ids.parentName,
        parentPhone: ids.parentPhone,
        program: ids.program
      };
      const firstKey = Object.keys(nextErrors)[0];
      window.requestAnimationFrame(() => document.getElementById(focusIds[firstKey] || ids.parentName)?.focus());
      return;
    }
    setSubmitting(true);
    try {
      await onSubmit?.(event);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className="callback-form callback-form--modern" onSubmit={handleSubmit} noValidate>
      <FormField label="Parent name" htmlFor={ids.parentName} required error={errors.parentName}>
        <input
          id={ids.parentName}
          name="parentName"
          type="text"
          className="form-control"
          placeholder="Priya Sharma"
          autoComplete="name"
          onChange={() => clearError("parentName")}
          required
        />
      </FormField>
      <FormField label="Phone number" htmlFor={ids.parentPhone} required error={errors.parentPhone}>
        <PhoneInput
          id={ids.parentPhone}
          name="parentPhone"
          defaultCountry="IN"
          placeholder="Phone number"
          required
          onChange={() => clearError("parentPhone")}
        />
      </FormField>
      <FormField label="Program" htmlFor={ids.program} required error={errors.program}>
        <SearchableSelect
          id={ids.program}
          name="program"
          defaultValue="Home Tuition 1-on-1"
          options={programOptions}
          placeholder="Choose a program"
          onChange={() => clearError("program")}
          required
        />
      </FormField>
      <FormField label="Message" htmlFor={ids.message} optional>
        <textarea
          id={ids.message}
          name="message"
          className="form-control"
          rows="4"
          placeholder="Tell us about your child, grade level, and goals."
        />
      </FormField>
      <button className="button solid" type="submit" disabled={submitting} aria-busy={submitting}>
        {submitting ? <><span className="form-spinner" aria-hidden="true" /> Sending...</> : "Book a callback"}
      </button>
    </form>
  );
}
