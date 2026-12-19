const DEFAULT_TITLE = "Update from CrabLearn";
const DEFAULT_BODY = "Your educator has a new update for you. Open CrabLearn to read it.";

function cleanLine(value, maxLength) {
  return String(value || "")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

function extractJsonObject(text) {
  const raw = String(text || "").trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    return JSON.parse(raw);
  } catch (_error) {
    const start = raw.indexOf("{");
    const end = raw.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(raw.slice(start, end + 1));
      } catch (_innerError) {
        return null;
      }
    }
    return null;
  }
}

function deterministicTemplate() {
  return { title: DEFAULT_TITLE, body: DEFAULT_BODY, provider: "template" };
}

export async function generateAiReplyDraft({
  prompt = "",
  context = "",
  recipient = null,
  fetchImpl = globalThis.fetch,
  env = process.env
} = {}) {
  const apiKey = String(env.DEEPSEEK_API_KEY || "").trim();
  const providerMode = String(env.PUSH_AI_DRAFT_PROVIDER || "").trim().toLowerCase();
  if (!apiKey || providerMode === "template") {
    return deterministicTemplate();
  }
  if (typeof fetchImpl !== "function") {
    throw Object.assign(new Error("AI draft provider is unavailable."), { code: "AI_DRAFT_FAILED", status: 502 });
  }
  const safePrompt = cleanLine(prompt, 1500);
  const safeContext = cleanLine(context, 2500);
  const recipientHint = recipient
    ? `Recipient role: ${recipient.role || "user"}. Recipient name: ${recipient.full_name || "there"}.`
    : "Recipient role: user.";
  const systemPrompt = [
    "You write concise web push notifications for CrabLearn, an education platform.",
    "Return only a JSON object with string fields title and body.",
    "Title must be at most 60 characters. Body must be at most 160 characters.",
    "Never include OTPs, verification codes, passwords, phone numbers, email addresses, government IDs, grades, fees, or other sensitive student data.",
    "Do not include links or HTML. Keep a warm, professional, factual tone and avoid making promises you cannot verify."
  ].join(" ");
  const userPrompt = [
    recipientHint,
    safePrompt ? `Administrator instructions: ${safePrompt}` : "",
    safeContext ? `Context (may be incomplete; do not invent facts): ${safeContext}` : "",
    "Write the notification draft now."
  ].filter(Boolean).join("\n");

  let response;
  try {
    response = await fetchImpl(
      String(env.DEEPSEEK_API_URL || "https://api.deepseek.com/v1/chat/completions"),
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model: String(env.DEEPSEEK_MODEL || "deepseek-chat"),
          temperature: 0.35,
          max_tokens: 220,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt }
          ]
        }),
        signal: typeof AbortSignal !== "undefined" && AbortSignal.timeout
          ? AbortSignal.timeout(15000)
          : undefined
      }
    );
  } catch (_error) {
    throw Object.assign(new Error("The AI draft provider could not be reached."), { code: "AI_DRAFT_FAILED", status: 502 });
  }
  if (!response?.ok) {
    throw Object.assign(new Error("The AI draft provider rejected the request."), { code: "AI_DRAFT_FAILED", status: 502 });
  }
  let data;
  try {
    data = await response.json();
  } catch (_error) {
    throw Object.assign(new Error("The AI draft provider returned an invalid response."), { code: "AI_DRAFT_FAILED", status: 502 });
  }
  const content = data?.choices?.[0]?.message?.content || "";
  const parsed = extractJsonObject(content);
  if (!parsed) {
    throw Object.assign(new Error("The AI draft provider did not return a usable draft. Try again."), { code: "AI_DRAFT_FAILED", status: 502 });
  }
  const title = cleanLine(parsed.title, 120);
  const body = cleanLine(parsed.body, 500);
  if (!title || !body) {
    throw Object.assign(new Error("The AI draft provider returned an empty draft."), { code: "AI_DRAFT_FAILED", status: 502 });
  }
  return { title, body, provider: "deepseek" };
}
