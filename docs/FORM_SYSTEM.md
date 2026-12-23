# CrabLearn form system

Shared form controls live in `src/formControls.jsx` with option data in `src/formOptions.js` and styles in `src/forms.css` (imported last in `src/main.jsx`).

## Components

| Component | Use |
|---|---|
| `FormField` | Label, required marker, hint, inline error and ARIA wiring |
| `FormSection` | Grouped fields; optional collapsible section for optional areas such as password reset |
| `PhoneInput` | Unified flag + ISO + dialing-code button, searchable country picker, country-aware formatting and E.164 output |
| `SearchableSelect` | Searchable, keyboard-accessible combobox with custom values; supports controlled and uncontrolled (hidden `name`) use |
| `DateInput` | Native date picker showing DD-MM-YYYY, with `max` set to today |
| `MultiSelect` | Searchable multi-select dropdown with removable chips and custom subjects |
| `PasswordInput` | Password field with show/hide toggle |

All controls use 44px height, 8px radius, 12px horizontal padding, visible focus rings and 14px/500 labels.

Required fields carry a `*`; there are no per-field “Optional” tags. The Enroll/Edit profile forms and the full registration form require every field; only the edit form’s password-reset section is optional (leave it closed to keep the current password).

## Where they are used

- **Admin → Edit student / educator profile** (`AdminAccountEditModal.jsx`): full profile form with sections, searchable country/state/city/gender/grade, phone, subjects multi-select, collapsible password reset, inline validation and unsaved-changes warning.
- **Admin → Enroll student / educator** (`AdminAddAccountModal.jsx`): same controls; Student/Educator choice is the first section.
- **Student, educator and portal registration** (`RegistrationFields.jsx`): shared fields used by the compact portal signup and the full signup page variants. Inputs stay uncontrolled and submit the same `FormData` names to the existing registration handler.
- **Home contact and Book an Educator callback forms** (`CallbackForm.jsx`): shared parent callback form with inline validation, E.164 phone submission, searchable program picker and submitting state. Uses the existing `handleCallbackSubmit`.
- **Admin Tools** and **Accounts** forms: inherit the common field, focus and radius styling; Accounts keeps its dense ledger layout.

## Data formats

- Phone numbers are saved as E.164 (`+919871587344`, `+12015550199`). Legacy local Indian numbers are normalised on load and save.
- Dates of birth remain ISO (`YYYY-MM-DD`) in state and payloads, displayed as DD-MM-YYYY. Future dates are blocked.
- Students' subjects remain comma-separated in the stored payload; the UI presents a searchable multi-select with removable chips and custom entries.
- Country values in profile/registration forms are ISO-2 codes; state/city values are names. Existing arbitrary/custom values are preserved.

## Dependencies

- `libphonenumber-js` — country metadata, as-you-type formatting and country-aware validation.
- `flag-icons` — SVG country flags that render consistently on Windows as well as mobile.
