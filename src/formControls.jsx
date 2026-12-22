import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { CalendarDays, Check, ChevronDown, Eye, EyeOff, Search, X } from "lucide-react";
import { AsYouType, isValidPhoneNumber, parsePhoneNumberFromString } from "libphonenumber-js";
import { PHONE_COUNTRIES, PHONE_COUNTRY_BY_ISO } from "./formOptions";

function useOutsideClose(ref, onClose, active) {
  useEffect(() => {
    if (!active) {
      return undefined;
    }
    function handlePointerDown(event) {
      if (ref.current && !ref.current.contains(event.target)) {
        onClose?.();
      }
    }
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [ref, onClose, active]);
}

export function FormField({ label, htmlFor, required = false, optional = false, error = "", hint = "", note = "", className = "", children }) {
  const errorId = error && htmlFor ? `${htmlFor}-error` : undefined;
  const describedBy = errorId || undefined;
  const child = React.isValidElement(children)
    ? React.cloneElement(children, {
      "aria-invalid": error ? "true" : undefined,
      "aria-describedby": describedBy
    })
    : children;
  return (
    <div className={`form-field${error ? " has-error" : ""}${className ? ` ${className}` : ""}`}>
      {label ? (
        <div className="form-label-row">
          <label className="form-label" htmlFor={htmlFor}>
            {label}
            {required ? <span className="form-required" aria-hidden="true"> *</span> : null}
            {required ? <span className="sr-only"> (required)</span> : null}
            {optional ? <span className="form-optional">Optional</span> : null}
          </label>
          {hint ? <span className="form-hint">{hint}</span> : null}
        </div>
      ) : null}
      {child}
      {note ? <p className="form-note">{note}</p> : null}
      {error ? <p className="form-error" id={errorId} role="alert">{error}</p> : null}
    </div>
  );
}

export function FormSection({ title, description, icon = null, collapsible = false, open, defaultOpen = true, onOpenChange, className = "", children }) {
  const [innerOpen, setInnerOpen] = useState(defaultOpen);
  const bodyId = useId();
  const isOpen = collapsible ? (open === undefined ? innerOpen : open) : true;
  function toggle() {
    if (!collapsible) {
      return;
    }
    const next = !isOpen;
    if (open === undefined) {
      setInnerOpen(next);
    }
    onOpenChange?.(next);
  }
  return (
    <section className={`form-section${collapsible ? " form-section--collapsible" : ""}${isOpen ? " is-open" : ""}${className ? ` ${className}` : ""}`}>
      {title ? (
        collapsible ? (
          <button
            type="button"
            className="form-section-toggle"
            aria-expanded={isOpen}
            aria-controls={bodyId}
            onClick={toggle}
          >
            <span className="form-section-heading">
              {icon ? <span className="form-section-icon" aria-hidden="true">{icon}</span> : null}
              <span>
                <strong>{title}</strong>
                {description ? <small>{description}</small> : null}
              </span>
            </span>
            <ChevronDown size={18} aria-hidden="true" className="form-section-chevron" />
          </button>
        ) : (
          <div className="form-section-head">
            <span className="form-section-heading">
              {icon ? <span className="form-section-icon" aria-hidden="true">{icon}</span> : null}
              <span>
                <strong>{title}</strong>
                {description ? <small>{description}</small> : null}
              </span>
            </span>
          </div>
        )
      ) : null}
      {isOpen ? <div className="form-section-body" id={bodyId}>{children}</div> : null}
    </section>
  );
}

export function SearchableSelect({
  id,
  value,
  defaultValue = "",
  onChange,
  name,
  options = [],
  placeholder = "Select an option",
  allowCustom = false,
  customLabel = "Use this value",
  emptyMessage = "No matches found",
  disabled = false,
  className = "",
  ...rest
}) {
  const autoId = useId();
  const controlId = id || `select-${autoId}`;
  const listId = `${controlId}-listbox`;
  const rootRef = useRef(null);
  const inputRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const controlled = value !== undefined;
  const [innerValue, setInnerValue] = useState(defaultValue || "");
  const currentValue = controlled ? value : innerValue;

  function commit(next) {
    if (!controlled) {
      setInnerValue(next);
    }
    onChange?.(next);
  }

  const normalized = useMemo(() => options.map((option) => (
    typeof option === "string" ? { value: option, label: option } : option
  )), [options]);
  const selectedOption = normalized.find((option) => String(option.value) === String(currentValue));
  const displayValue = selectedOption?.label ?? (currentValue === undefined || currentValue === null || currentValue === "" ? "" : String(currentValue));

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) {
      return normalized;
    }
    return normalized.filter((option) => String(option.search || `${option.label} ${option.value}`).toLowerCase().includes(needle));
  }, [normalized, query]);

  const customAllowed = allowCustom && Boolean(query.trim()) && !normalized.some((option) => (
    String(option.value).toLowerCase() === query.trim().toLowerCase()
    || String(option.label).toLowerCase() === query.trim().toLowerCase()
  ));
  const totalRows = filtered.length + (customAllowed ? 1 : 0);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, open]);

  useOutsideClose(rootRef, () => {
    if (open && allowCustom && query.trim()) {
      commit(query.trim());
    }
    setOpen(false);
    setQuery("");
  }, open);

  function openMenu() {
    if (disabled) {
      return;
    }
    setQuery("");
    setOpen(true);
    setActiveIndex(0);
    window.requestAnimationFrame(() => inputRef.current?.focus());
  }

  function closeMenu() {
    setOpen(false);
    setQuery("");
  }

  function choose(optionValue) {
    commit(optionValue);
    closeMenu();
  }

  function handleInputChange(event) {
    setQuery(event.target.value);
    setOpen(true);
  }

  function handleBlur() {
    if (!open) {
      return;
    }
    if (allowCustom && query.trim()) {
      const exact = normalized.find((option) => String(option.label).toLowerCase() === query.trim().toLowerCase() || String(option.value).toLowerCase() === query.trim().toLowerCase());
      commit(exact ? exact.value : query.trim());
    }
    setOpen(false);
    setQuery("");
  }

  function handleKeyDown(event) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!open) {
        openMenu();
        return;
      }
      setActiveIndex((current) => (totalRows ? Math.min(totalRows - 1, current + 1) : 0));
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) {
        return;
      }
      setActiveIndex((current) => Math.max(0, current - 1));
      return;
    }
    if (event.key === "Enter") {
      if (open) {
        event.preventDefault();
        if (activeIndex < filtered.length) {
          choose(filtered[activeIndex].value);
        } else if (customAllowed) {
          choose(query.trim());
        }
      } else {
        event.preventDefault();
        openMenu();
      }
      return;
    }
    if (event.key === "Escape") {
      if (open) {
        event.preventDefault();
        closeMenu();
      }
      return;
    }
    if (event.key === "Tab") {
      if (open) {
        window.setTimeout(() => {
          setOpen(false);
          setQuery("");
        }, 0);
      }
    }
  }

  return (
    <div className={`form-select${open ? " is-open" : ""}${className ? ` ${className}` : ""}`} ref={rootRef}>
      <Search className="form-select-search-icon" size={15} aria-hidden="true" />
      <input
        {...rest}
        ref={inputRef}
        id={controlId}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-autocomplete="list"
        aria-activedescendant={open && activeIndex < filtered.length ? `${controlId}-option-${activeIndex}` : undefined}
        className="form-control form-select-input"
        value={open ? query : displayValue}
        onChange={handleInputChange}
        onFocus={() => {
          if (!open) {
            openMenu();
          }
        }}
        onBlur={handleBlur}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        autoComplete="off"
        disabled={disabled}
      />
      {currentValue && !disabled ? (
        <button
          type="button"
          className="form-select-clear"
          aria-label="Clear selection"
          title="Clear selection"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            commit("");
            closeMenu();
            inputRef.current?.focus();
          }}
        >
          <X size={14} aria-hidden="true" />
        </button>
      ) : null}
      <button
        type="button"
        className="form-select-toggle"
        aria-label={open ? "Close options" : "Open options"}
        aria-haspopup="listbox"
        tabIndex={-1}
        disabled={disabled}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => (open ? closeMenu() : openMenu())}
      >
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      {open ? (
        <ul className="form-select-menu" id={listId} role="listbox" aria-label={rest["aria-label"] || placeholder}>
          {filtered.map((option, index) => {
            const active = String(option.value) === String(currentValue);
            return (
              <li
                key={`${option.value}-${index}`}
                id={`${controlId}-option-${index}`}
                role="option"
                aria-selected={active}
                className={`form-select-option${index === activeIndex ? " is-active" : ""}${active ? " is-selected" : ""}`}
                onMouseEnter={() => setActiveIndex(index)}
                onMouseDown={(event) => {
                  event.preventDefault();
                  choose(option.value);
                }}
              >
                <span className="form-select-option-label">
                  {option.flagIso ? <span className={`fi fi-${option.flagIso.toLowerCase()} form-select-flag`} aria-hidden="true" /> : null}
                  <span>{option.label}</span>
                </span>
                {active ? <Check size={15} aria-hidden="true" /> : null}
              </li>
            );
          })}
          {customAllowed ? (
            <li
              id={`${controlId}-option-${filtered.length}`}
              role="option"
              aria-selected={false}
              className={`form-select-option form-select-option--custom${activeIndex === filtered.length ? " is-active" : ""}`}
              onMouseEnter={() => setActiveIndex(filtered.length)}
              onMouseDown={(event) => {
                event.preventDefault();
                choose(query.trim());
              }}
            >
              <span>+ {customLabel} “{query.trim()}”</span>
            </li>
          ) : null}
          {!filtered.length && !customAllowed ? (
            <li className="form-select-empty" role="presentation">{emptyMessage}</li>
          ) : null}
        </ul>
      ) : null}
      {name ? <input type="hidden" name={name} value={currentValue ?? ""} /> : null}
    </div>
  );
}

function splitPhoneValue(rawValue, fallbackCountry = "IN") {
  const raw = String(rawValue || "").trim();
  const fallback = PHONE_COUNTRY_BY_ISO.has(fallbackCountry) ? fallbackCountry : "IN";
  if (!raw) {
    return { country: fallback, digits: "" };
  }
  if (raw.includes("@") || /[a-z]/i.test(raw)) {
    return { country: fallback, digits: raw.replace(/\D/g, "").slice(0, 15) };
  }
  try {
    const parsed = raw.startsWith("+") ? parsePhoneNumberFromString(raw) : parsePhoneNumberFromString(raw, fallback);
    if (parsed) {
      return {
        country: parsed.country && PHONE_COUNTRY_BY_ISO.has(parsed.country) ? parsed.country : fallback,
        digits: String(parsed.nationalNumber || "")
      };
    }
  } catch (error) {
    // Fall back to extracting digits below.
  }
  const digits = raw.replace(/\D/g, "").slice(0, 15);
  return { country: fallback, digits };
}

export function normalizePhoneForStorage(rawValue, fallbackCountry = "IN") {
  const raw = String(rawValue || "").trim();
  if (!raw) {
    return "";
  }
  if (raw.includes("@") || /[a-z]/i.test(raw)) {
    return raw;
  }
  try {
    const parsed = raw.startsWith("+") ? parsePhoneNumberFromString(raw) : parsePhoneNumberFromString(raw, fallbackCountry);
    if (parsed) {
      return parsed.number;
    }
  } catch (error) {
    // Preserve the stored value if it cannot be parsed.
  }
  return raw;
}

export function PhoneInput({
  id,
  value,
  defaultValue = "",
  onChange,
  name = "phone",
  defaultCountry = "IN",
  placeholder = "Phone number",
  disabled = false,
  className = "",
  ...rest
}) {
  const autoId = useId();
  const inputId = id || `phone-${autoId}`;
  const rootRef = useRef(null);
  const phoneInputRef = useRef(null);
  const searchRef = useRef(null);
  const initialValue = value !== undefined ? value : defaultValue;
  const initialParts = splitPhoneValue(initialValue, defaultCountry);
  const [country, setCountry] = useState(initialParts.country);
  const [digits, setDigits] = useState(initialParts.digits);
  const [innerValue, setInnerValue] = useState(String(initialValue || ""));
  const lastEmitted = useRef(String(initialValue || ""));
  const [menuOpen, setMenuOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  const currentValue = value !== undefined ? value : innerValue;
  const currentCountry = PHONE_COUNTRY_BY_ISO.get(country) || PHONE_COUNTRY_BY_ISO.get("IN");
  const formattedNational = useMemo(() => (digits ? new AsYouType(country).input(digits) : ""), [digits, country]);

  const filteredCountries = useMemo(() => {
    const needle = search.trim().toLowerCase();
    if (!needle) {
      return PHONE_COUNTRIES;
    }
    return PHONE_COUNTRIES.filter((item) => item.search.includes(needle) || item.label.toLowerCase().includes(needle));
  }, [search]);

  useEffect(() => {
    if (value === undefined || value === lastEmitted.current) {
      return;
    }
    const parts = splitPhoneValue(value, defaultCountry);
    setCountry(parts.country);
    setDigits(parts.digits);
    lastEmitted.current = String(value || "");
  }, [value, defaultCountry]);

  useEffect(() => {
    if (!menuOpen) {
      return undefined;
    }
    const timer = window.setTimeout(() => searchRef.current?.focus(), 20);
    return () => window.clearTimeout(timer);
  }, [menuOpen]);

  useEffect(() => {
    setActiveIndex(0);
  }, [search, menuOpen]);

  useOutsideClose(rootRef, () => setMenuOpen(false), menuOpen);

  function emit(nextCountry, nextDigits) {
    let nextValue = "";
    if (nextDigits) {
      let parsed = null;
      try {
        parsed = parsePhoneNumberFromString(nextDigits, nextCountry);
      } catch (error) {
        parsed = null;
      }
      const dial = PHONE_COUNTRY_BY_ISO.get(nextCountry)?.dial || "+91";
      nextValue = parsed?.number || `${dial}${nextDigits}`;
    }
    lastEmitted.current = nextValue;
    if (value === undefined) {
      setInnerValue(nextValue);
    }
    onChange?.(nextValue);
  }

  function handleNationalChange(event) {
    const nextDigits = event.target.value.replace(/\D/g, "").slice(0, 15);
    setDigits(nextDigits);
    emit(country, nextDigits);
  }

  function chooseCountry(nextIso) {
    const nextDigits = digits;
    setCountry(nextIso);
    setMenuOpen(false);
    setSearch("");
    emit(nextIso, nextDigits);
    window.requestAnimationFrame(() => phoneInputRef.current?.focus());
  }

  function handleSearchKeyDown(event) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((current) => Math.min(filteredCountries.length - 1, current + 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((current) => Math.max(0, current - 1));
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (filteredCountries[activeIndex]) {
        chooseCountry(filteredCountries[activeIndex].iso);
      }
    } else if (event.key === "Escape") {
      event.preventDefault();
      setMenuOpen(false);
      window.requestAnimationFrame(() => phoneInputRef.current?.focus());
    }
  }

  return (
    <div className={`form-phone${menuOpen ? " is-open" : ""}${className ? ` ${className}` : ""}`} ref={rootRef}>
      <button
        type="button"
        className="form-phone-country"
        aria-label={`Country code: ${currentCountry.name} ${currentCountry.dial}`}
        aria-haspopup="listbox"
        aria-expanded={menuOpen}
        disabled={disabled}
        onClick={() => {
          setMenuOpen((open) => !open);
          setSearch("");
        }}
      >
        <span className={`fi fi-${currentCountry.iso.toLowerCase()} form-phone-flag`} aria-hidden="true" />
        <span className="form-phone-iso">{currentCountry.iso}</span>
        <span className="form-phone-dial">{currentCountry.dial}</span>
        <ChevronDown size={14} aria-hidden="true" className="form-phone-chevron" />
      </button>
      <input
        {...rest}
        ref={phoneInputRef}
        id={inputId}
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        className="form-control form-phone-number"
        value={formattedNational}
        onChange={handleNationalChange}
        placeholder={placeholder}
        disabled={disabled}
        aria-label={rest["aria-label"] || placeholder}
      />
      <input type="hidden" name={name} value={currentValue} />
      {menuOpen ? (
        <div className="form-phone-menu">
          <div className="form-phone-search">
            <Search size={15} aria-hidden="true" />
            <input
              ref={searchRef}
              type="text"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              onKeyDown={handleSearchKeyDown}
              placeholder="Search country, ISO code, or +code"
              aria-label="Search countries"
              autoComplete="off"
            />
          </div>
          <ul className="form-phone-list" role="listbox" aria-label="Countries">
            {filteredCountries.map((item, index) => {
              const active = item.iso === country;
              return (
                <li
                  key={item.iso}
                  role="option"
                  aria-selected={active}
                  className={`form-phone-option${index === activeIndex ? " is-active" : ""}${active ? " is-selected" : ""}`}
                  onMouseEnter={() => setActiveIndex(index)}
                  onMouseDown={(event) => {
                    event.preventDefault();
                    chooseCountry(item.iso);
                  }}
                >
                  <span className={`fi fi-${item.iso.toLowerCase()} form-phone-option-flag`} aria-hidden="true" />
                  <span className="form-phone-option-name">{item.name}</span>
                  <span className="form-phone-option-iso">{item.iso}</span>
                  <span className="form-phone-option-dial">{item.dial}</span>
                  {active ? <Check size={14} aria-hidden="true" /> : null}
                </li>
              );
            })}
            {!filteredCountries.length ? <li className="form-select-empty" role="presentation">No countries match “{search}”.</li> : null}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

export function isValidPhoneValue(value) {
  const raw = String(value || "").trim();
  if (!raw) {
    return true;
  }
  try {
    return isValidPhoneNumber(raw) || (raw.startsWith("+") ? isValidPhoneNumber(raw) : false);
  } catch (error) {
    return false;
  }
}

export function DateInput({ id, value, defaultValue = "", onChange, disabled = false, className = "", ...rest }) {
  const autoId = useId();
  const inputId = id || `date-${autoId}`;
  const today = new Date().toISOString().slice(0, 10);
  const controlled = value !== undefined;
  const [innerValue, setInnerValue] = useState(defaultValue || "");
  const currentValue = controlled ? String(value || "").slice(0, 10) : String(innerValue || "").slice(0, 10);

  function commit(next) {
    if (!controlled) {
      setInnerValue(next);
    }
    onChange?.(next);
  }

  return (
    <div className={`form-date${className ? ` ${className}` : ""}`}>
      <CalendarDays size={16} aria-hidden="true" className="form-date-icon" />
      <input
        {...rest}
        id={inputId}
        type="date"
        lang="en-IN"
        className="form-control form-date-input"
        value={currentValue}
        min={rest.min || "1900-01-01"}
        max={rest.max || today}
        title="Date format: DD-MM-YYYY"
        onChange={(event) => {
          const next = event.target.value;
          if (!next) {
            commit("");
            return;
          }
          if (next > today) {
            return;
          }
          commit(next);
        }}
        disabled={disabled}
      />
    </div>
  );
}

export function PasswordInput({ id, value, defaultValue = "", onChange, placeholder = "Password", autoComplete = "new-password", disabled = false, className = "", ...rest }) {
  const autoId = useId();
  const inputId = id || `password-${autoId}`;
  const [visible, setVisible] = useState(false);
  const controlled = value !== undefined;
  const [innerValue, setInnerValue] = useState(defaultValue || "");
  const currentValue = controlled ? value : innerValue;

  function handleChange(event) {
    if (!controlled) {
      setInnerValue(event.target.value);
    }
    onChange?.(event);
  }

  return (
    <div className={`form-password${className ? ` ${className}` : ""}`}>
      <input
        {...rest}
        id={inputId}
        type={visible ? "text" : "password"}
        className="form-control form-password-input"
        value={currentValue}
        onChange={handleChange}
        placeholder={placeholder}
        autoComplete={autoComplete}
        disabled={disabled}
      />
      <button
        type="button"
        className="form-password-toggle"
        aria-label={visible ? "Hide password" : "Show password"}
        aria-pressed={visible}
        title={visible ? "Hide password" : "Show password"}
        disabled={disabled}
        onClick={() => setVisible((current) => !current)}
      >
        {visible ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
      </button>
    </div>
  );
}

function parseMultiValue(value) {
  const seen = new Set();
  const result = [];
  for (const part of String(value || "").split(/[,\n;]+/)) {
    const item = part.trim();
    const key = item.toLowerCase();
    if (item && !seen.has(key)) {
      seen.add(key);
      result.push(item);
    }
  }
  return result;
}

export function MultiSelect({
  id,
  value = "",
  onChange,
  options = [],
  allowCustom = true,
  placeholder = "Search subjects",
  emptyLabel = "Select options",
  customLabel = "Add subject",
  hint = "",
  disabled = false,
  name = "subjects",
  className = "",
  ...rest
}) {
  const autoId = useId();
  const controlId = id || `multi-${autoId}`;
  const listId = `${controlId}-options`;
  const rootRef = useRef(null);
  const searchRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const normalized = useMemo(() => options.map((option) => (
    typeof option === "string" ? { value: option, label: option } : option
  )), [options]);
  const selected = parseMultiValue(value);
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) {
      return normalized;
    }
    return normalized.filter((option) => String(option.label).toLowerCase().includes(needle));
  }, [normalized, query]);
  const exactMatch = normalized.some((option) => option.label.toLowerCase() === query.trim().toLowerCase());
  const canAddCustom = allowCustom && Boolean(query.trim()) && !exactMatch;

  useEffect(() => {
    if (!open) {
      return undefined;
    }
    const timer = window.setTimeout(() => searchRef.current?.focus(), 20);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, open]);

  useOutsideClose(rootRef, () => {
    setOpen(false);
    setQuery("");
  }, open);

  function commit(next) {
    onChange?.(next.join(", "));
  }

  function toggle(label) {
    if (selected.some((item) => item.toLowerCase() === label.toLowerCase())) {
      commit(selected.filter((item) => item.toLowerCase() !== label.toLowerCase()));
    } else {
      commit([...selected, label]);
    }
  }

  function addCustom() {
    const additions = parseMultiValue(query);
    if (!additions.length) {
      return;
    }
    const merged = [...selected];
    for (const addition of additions) {
      if (!merged.some((item) => item.toLowerCase() === addition.toLowerCase())) {
        merged.push(addition);
      }
    }
    commit(merged);
    setQuery("");
    window.setTimeout(() => searchRef.current?.focus(), 0);
  }

  function closeAndReset() {
    setOpen(false);
    setQuery("");
  }

  function handleKeyDown(event) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((current) => Math.min(Math.max(filtered.length - 1, 0), current + 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((current) => Math.max(0, current - 1));
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (filtered[activeIndex]) {
        toggle(filtered[activeIndex].label);
      } else if (canAddCustom) {
        addCustom();
      }
    } else if (event.key === "Escape") {
      event.preventDefault();
      closeAndReset();
      window.requestAnimationFrame(() => document.getElementById(controlId)?.focus());
    } else if (event.key === "Tab") {
      window.setTimeout(closeAndReset, 0);
    }
  }

  return (
    <div className={`form-multi${open ? " is-open" : ""}${className ? ` ${className}` : ""}`} ref={rootRef}>
      <div
        className="form-multi-control"
        onMouseDown={(event) => {
          if (event.target.closest("button")) {
            return;
          }
          if (!disabled) {
            setOpen(true);
          }
        }}
      >
        <div className="form-multi-selected" aria-live="polite" aria-label="Selected subjects">
          {selected.length ? (
            selected.map((item) => (
              <span className="form-chip" key={item}>
                {item}
                <button
                  type="button"
                  aria-label={`Remove ${item}`}
                  title={`Remove ${item}`}
                  disabled={disabled}
                  onClick={() => commit(selected.filter((entry) => entry !== item))}
                >
                  <X size={12} aria-hidden="true" />
                </button>
              </span>
            ))
          ) : (
            <span className="form-multi-placeholder">{emptyLabel}</span>
          )}
        </div>
        <button
          {...rest}
          id={controlId}
          type="button"
          className="form-multi-toggle"
          aria-label={open ? "Close subjects" : "Choose subjects"}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          disabled={disabled}
          onClick={() => {
            if (open) {
              closeAndReset();
            } else {
              setOpen(true);
              setQuery("");
            }
          }}
        >
          <ChevronDown size={16} aria-hidden="true" />
        </button>
      </div>
      {open ? (
        <div className="form-multi-menu">
          <div className="form-multi-search">
            <Search size={15} aria-hidden="true" />
            <input
              ref={searchRef}
              type="text"
              role="combobox"
              aria-expanded="true"
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={filtered[activeIndex] ? `${controlId}-opt-${activeIndex}` : undefined}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={placeholder}
              aria-label={placeholder}
              autoComplete="off"
              disabled={disabled}
            />
          </div>
          <div className="form-multi-options" id={listId} role="listbox" aria-label="Subjects" aria-multiselectable="true">
            {filtered.map((option, index) => {
              const active = selected.some((item) => item.toLowerCase() === String(option.label).toLowerCase());
              return (
                <button
                  key={option.value}
                  id={`${controlId}-opt-${index}`}
                  type="button"
                  role="option"
                  aria-selected={active}
                  className={`form-multi-option${index === activeIndex ? " is-active" : ""}${active ? " is-selected" : ""}`}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => toggle(option.label)}
                  disabled={disabled}
                >
                  <span className="form-multi-check" aria-hidden="true">{active ? <Check size={12} /> : null}</span>
                  <span>{option.label}</span>
                </button>
              );
            })}
            {!filtered.length ? (
              <p className="form-multi-no-match">No preloaded subjects match “{query}”.</p>
            ) : null}
          </div>
          {canAddCustom ? (
            <button type="button" className="form-multi-custom" onClick={addCustom} disabled={disabled}>
              + {customLabel} “{query.trim()}”
            </button>
          ) : null}
          {allowCustom ? (
            <p className="form-multi-menu-note">Can’t find it? Type a subject name above to add a custom subject.</p>
          ) : null}
        </div>
      ) : null}
      {hint ? <p className="form-note">{hint}</p> : null}
      <input type="hidden" name={name} value={selected.join(", ")} />
    </div>
  );
}
