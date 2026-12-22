import React from "react";
import { DateInput, FormField, FormSection, PasswordInput, PhoneInput, SearchableSelect } from "./formControls";
import {
  ADDRESS_COUNTRY_OPTIONS,
  GENDER_OPTIONS,
  QUALIFICATION_OPTIONS,
  SPECIALIZATION_OPTIONS
} from "./formOptions";

function buildIds(prefix) {
  if (prefix === "register") {
    return {
      fullName: "registerFullName",
      email: "registerEmail",
      phone: "registerPhone",
      qualification: "registerQualification",
      specialization: "registerSpecialization",
      password: "registerPassword",
      confirmPassword: "registerConfirmPassword"
    };
  }
  const phoneId = prefix === "educator" ? "educatorAuthRegId" : "studentAuthRegId";
  return {
    firstName: `${prefix}FirstName`,
    lastName: `${prefix}LastName`,
    email: `${prefix}Email`,
    phone: phoneId,
    qualification: `${prefix}Qualification`,
    specialization: `${prefix}Specialization`,
    dob: `${prefix}Dob`,
    gender: `${prefix}Gender`,
    address1: `${prefix}AddressLine1`,
    address2: `${prefix}AddressLine2`,
    country: `${prefix}Country`,
    postal: `${prefix}PostalCode`,
    password: `${prefix}AuthRegPassword`,
    confirmPassword: `${prefix}ConfirmPassword`
  };
}

/**
 * Shared student / educator registration fields.
 * The portal variant is the compact signup shown on the portal login card;
 * the full variant is the standalone "Join Crab Learn" / "Sign up as an Educator" page.
 * Inputs remain uncontrolled so the existing FormData-based registration handler stays untouched.
 */
export default function RegistrationFields({ prefix = "educator", variant = "full", role = "teacher", onSubmit, onBack }) {
  const ids = buildIds(prefix);
  const isEducator = role === "teacher";
  const isPortal = variant === "portal";
  const isStudentFull = !isPortal && !isEducator;

  if (isPortal) {
    return (
      <form className="portal-registration-fields" onSubmit={onSubmit}>
        <div className="form-grid">
          <FormField key="fullName" label="Full name" htmlFor={ids.fullName} required className="form-field--full">
            <input id={ids.fullName} name="fullName" type="text" className="form-control" placeholder="Enter your full name" autoComplete="name" required />
          </FormField>
          <FormField key="email" label="Email" htmlFor={ids.email} required className="form-field--full">
            <input id={ids.email} name="email" type="email" className="form-control" placeholder="name@example.com" autoComplete="email" required />
          </FormField>
          <FormField key="phone" label="Phone number" htmlFor={ids.phone} required className="form-field--full">
            <PhoneInput id={ids.phone} name="phone" defaultCountry="IN" placeholder="Phone number" required />
          </FormField>
          {isEducator ? (
            <>
              <FormField key="qualification" label="Qualification" htmlFor={ids.qualification} required>
                <SearchableSelect
                  id={ids.qualification}
                  name="qualification"
                  options={QUALIFICATION_OPTIONS}
                  placeholder="Choose or type qualification"
                  allowCustom
                  customLabel="Use qualification"
                  required
                />
              </FormField>
              <FormField key="specialization" label="Specialization / subject" htmlFor={ids.specialization} required>
                <SearchableSelect
                  id={ids.specialization}
                  name="specialization"
                  options={SPECIALIZATION_OPTIONS}
                  placeholder="Choose or type subject"
                  allowCustom
                  customLabel="Use subject"
                  required
                />
              </FormField>
            </>
          ) : null}
          <FormField key="password" label="Password" htmlFor={ids.password} required>
            <PasswordInput id={ids.password} name="password" placeholder="At least 6 characters" autoComplete="new-password" required />
          </FormField>
          <FormField key="confirmPassword" label="Confirm password" htmlFor={ids.confirmPassword} required>
            <PasswordInput id={ids.confirmPassword} name="confirm_password" placeholder="Re-enter your password" autoComplete="new-password" required />
          </FormField>
        </div>
        <button className="button portal-button blue" type="submit">Register</button>
        <button className="button ghost" type="button" onClick={onBack}>Back to login</button>
      </form>
    );
  }

  return (
    <form className="edu-registration-form" onSubmit={onSubmit}>
      <FormSection title="Personal details" description="Fields marked * are required. Provide at least one phone number or email.">
        <div className="form-grid">
          <FormField label="First name" htmlFor={ids.firstName} required>
            <input id={ids.firstName} name="first_name" type="text" className="form-control" placeholder="First name" autoComplete="given-name" required />
          </FormField>
          <FormField label="Last name" htmlFor={ids.lastName} required>
            <input id={ids.lastName} name="last_name" type="text" className="form-control" placeholder="Last name" autoComplete="family-name" required />
          </FormField>
          <FormField label="Email" htmlFor={ids.email} required>
            <input id={ids.email} name="email" type="email" className="form-control" placeholder="you@example.com" autoComplete="email" required />
          </FormField>
          <FormField label="Phone number" htmlFor={ids.phone} optional>
            <PhoneInput id={ids.phone} name="phone" defaultCountry="IN" placeholder="Phone number" />
          </FormField>
        </div>
      </FormSection>

      {isEducator ? (
        <FormSection title="Teaching profile" description="Tell students what you teach and your qualification.">
          <div className="form-grid">
            <FormField label="Qualification" htmlFor={ids.qualification} required>
              <SearchableSelect
                id={ids.qualification}
                name="qualification"
                options={QUALIFICATION_OPTIONS}
                placeholder="Choose or type qualification"
                allowCustom
                customLabel="Use qualification"
                required
              />
            </FormField>
            <FormField label="Subject specialization" htmlFor={ids.specialization} required>
              <SearchableSelect
                id={ids.specialization}
                name="specialization"
                options={SPECIALIZATION_OPTIONS}
                placeholder="Choose or type subject"
                allowCustom
                customLabel="Use subject"
                required
              />
            </FormField>
          </div>
        </FormSection>
      ) : null}

      {isStudentFull ? (
        <FormSection title="Student details" description="Optional — helps us place the student with the right educator.">
          <div className="form-grid">
            <FormField label="Date of birth" htmlFor={ids.dob} optional hint="DD-MM-YYYY">
              <DateInput id={ids.dob} name="dob" defaultValue="" />
            </FormField>
            <FormField label="Gender" htmlFor={ids.gender} optional>
              <SearchableSelect
                id={ids.gender}
                name="gender"
                options={GENDER_OPTIONS}
                placeholder="Select gender"
              />
            </FormField>
          </div>
        </FormSection>
      ) : null}

      <FormSection title="Address" description="Required for your enrolment record.">
        <div className="form-grid">
          <FormField label="Address line 1" htmlFor={ids.address1} required className="form-field--full">
            <input id={ids.address1} name="address_line1" type="text" className="form-control" placeholder="Street address" autoComplete="address-line1" required />
          </FormField>
          <FormField label="Address line 2" htmlFor={ids.address2} optional className="form-field--full">
            <input id={ids.address2} name="address_line2" type="text" className="form-control" placeholder="Apartment, area, landmark" autoComplete="address-line2" />
          </FormField>
          <FormField label="Country" htmlFor={ids.country} required>
            <SearchableSelect
              id={ids.country}
              name="country"
              options={ADDRESS_COUNTRY_OPTIONS}
              placeholder="Select country"
              required
            />
          </FormField>
          <FormField label="Postal / ZIP code" htmlFor={ids.postal} required>
            <input id={ids.postal} name="postal_code" type="text" className="form-control" placeholder="Postal code" autoComplete="postal-code" required />
          </FormField>
        </div>
      </FormSection>

      <FormSection title="Sign-in password" description="Use at least 6 characters. You will use this email or phone to sign in.">
        <div className="form-grid">
          <FormField label="Password" htmlFor={ids.password} required>
            <PasswordInput id={ids.password} name="password" placeholder="Create a password" autoComplete="new-password" required />
          </FormField>
          <FormField label="Confirm password" htmlFor={ids.confirmPassword} required>
            <PasswordInput id={ids.confirmPassword} name="confirm_password" placeholder="Confirm your password" autoComplete="new-password" required />
          </FormField>
        </div>
        <p className="form-note">New student and educator accounts are reviewed by an admin or supervisor before first sign-in.</p>
      </FormSection>

      <button className="button coral student-login-btn" type="submit">Sign up</button>
    </form>
  );
}
