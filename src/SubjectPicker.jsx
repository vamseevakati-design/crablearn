import React, { useState } from "react";
import { SUBJECT_OPTIONS } from "./educatorOptions";

function parseSubjects(value) {
  const seen = new Set();
  const result = [];
  for (const part of String(value || "").split(/[,\n;]+/)) {
    const subject = part.trim();
    const key = subject.toLowerCase();
    if (subject && !seen.has(key)) {
      seen.add(key);
      result.push(subject);
    }
  }
  return result;
}

export default function SubjectPicker({ value = "", onChange, disabled = false, name = "subjects" }) {
  const [customInput, setCustomInput] = useState("");
  const selected = parseSubjects(value);

  function commit(next) {
    onChange?.(next.join(", "));
  }

  function toggleSubject(subject) {
    const exists = selected.some((item) => item.toLowerCase() === subject.toLowerCase());
    if (exists) {
      commit(selected.filter((item) => item.toLowerCase() !== subject.toLowerCase()));
    } else {
      commit([...selected, subject]);
    }
  }

  function removeSubject(subject) {
    commit(selected.filter((item) => item !== subject));
  }

  function addCustomSubjects() {
    const additions = parseSubjects(customInput);
    if (!additions.length) {
      return;
    }
    const merged = [...selected];
    for (const subject of additions) {
      if (!merged.some((item) => item.toLowerCase() === subject.toLowerCase())) {
        merged.push(subject);
      }
    }
    commit(merged);
    setCustomInput("");
  }

  return (
    <div className="admin-edit-field admin-edit-field--wide admin-subject-picker">
      <span>Subjects</span>
      <div className="admin-subject-selected" aria-live="polite" aria-label="Selected subjects">
        {selected.length ? (
          selected.map((subject) => (
            <span className="admin-subject-tag" key={subject}>
              {subject}
              <button
                type="button"
                aria-label={`Remove ${subject}`}
                title={`Remove ${subject}`}
                onClick={() => removeSubject(subject)}
                disabled={disabled}
              >
                ×
              </button>
            </span>
          ))
        ) : (
          <span className="admin-subject-empty">No subjects selected yet</span>
        )}
      </div>
      <div className="admin-subject-options" role="group" aria-label="Preloaded subjects">
        {SUBJECT_OPTIONS.map((subject) => {
          const active = selected.some((item) => item.toLowerCase() === subject.toLowerCase());
          return (
            <button
              key={subject}
              type="button"
              className={`admin-subject-chip${active ? " is-selected" : ""}`}
              aria-pressed={active}
              onClick={() => toggleSubject(subject)}
              disabled={disabled}
            >
              {active ? "✓ " : "+ "}
              {subject}
            </button>
          );
        })}
      </div>
      <div className="admin-subject-custom">
        <input
          type="text"
          value={customInput}
          onChange={(event) => setCustomInput(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              addCustomSubjects();
            }
          }}
          placeholder="Not listed? Type a subject and add it"
          aria-label="Custom subject"
          maxLength={120}
          disabled={disabled}
        />
        <button
          type="button"
          className="admin-btn admin-btn--ghost admin-btn--small"
          onClick={addCustomSubjects}
          disabled={disabled || !customInput.trim()}
        >
          Add subject
        </button>
      </div>
      <small className="admin-edit-field-note">Click one or more preloaded subjects, or add your own custom subject. Selected subjects can be removed above.</small>
      <input type="hidden" name={name} value={selected.join(", ")} />
    </div>
  );
}
