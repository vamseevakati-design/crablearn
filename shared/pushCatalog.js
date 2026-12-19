// Push event catalog shared by the React client and the Express server.
// Keep this file free of Node-only or browser-only APIs.

export const PUSH_EVENTS = Object.freeze([
  Object.freeze({
    id: "class_reminder",
    label: "Class reminders",
    description: "Reminders before a scheduled class starts.",
    source: "system",
    autoApproveAllowed: true,
    workflowEnv: "NOVU_CLASS_REMINDER_WORKFLOW"
  }),
  Object.freeze({
    id: "class_cancelled",
    label: "Class cancellations",
    description: "Notices when a scheduled class is cancelled.",
    source: "system",
    autoApproveAllowed: true,
    workflowEnv: "NOVU_CLASS_CANCELLED_WORKFLOW"
  }),
  Object.freeze({
    id: "class_rescheduled",
    label: "Class rescheduling",
    description: "Notices when a class moves to a new time.",
    source: "system",
    autoApproveAllowed: true,
    workflowEnv: "NOVU_CLASS_RESCHEDULED_WORKFLOW"
  }),
  Object.freeze({
    id: "assignment",
    label: "Assignment notifications",
    description: "Student and educator pairing updates.",
    source: "system",
    autoApproveAllowed: true,
    workflowEnv: "NOVU_ASSIGNMENT_WORKFLOW"
  }),
  Object.freeze({
    id: "payment_reminder",
    label: "Payment reminders",
    description: "Fee payment reminders for students.",
    source: "system",
    autoApproveAllowed: true,
    workflowEnv: "NOVU_PAYMENT_REMINDER_WORKFLOW"
  }),
  Object.freeze({
    id: "educator_announcement",
    label: "Educator announcements",
    description: "Announcements from an educator to their students.",
    source: "system",
    autoApproveAllowed: true,
    workflowEnv: "NOVU_EDUCATOR_ANNOUNCEMENT_WORKFLOW"
  }),
  Object.freeze({
    id: "admin_approved_ai_reply",
    label: "Admin-approved AI replies",
    description: "AI-drafted replies that require administrator approval before delivery.",
    source: "ai",
    autoApproveAllowed: false,
    workflowEnv: "NOVU_AI_REPLY_WORKFLOW"
  })
]);

export const PUSH_EVENT_IDS = Object.freeze(PUSH_EVENTS.map((event) => event.id));

export const PUSH_DEFAULT_PREFERENCES = Object.freeze(
  Object.fromEntries(PUSH_EVENT_IDS.map((id) => [id, true]))
);

const PUSH_EVENT_BY_ID = new Map(PUSH_EVENTS.map((event) => [event.id, event]));

export function getPushEvent(eventId) {
  return PUSH_EVENT_BY_ID.get(String(eventId || "").trim()) || null;
}

export function isPushEventId(eventId) {
  return Boolean(getPushEvent(eventId));
}

export function isAiPushEvent(eventId) {
  return getPushEvent(eventId)?.source === "ai";
}
