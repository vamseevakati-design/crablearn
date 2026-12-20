// Direct SMS adapters for password OTP delivery.
// Twilio is used for global numbers; Fast2SMS is used for Indian mobiles via
// its Smart OTP template API. No SMS library is required: both providers expose
// simple HTTPS endpoints and we use the runtime fetch implementation.

let fetchOverride = null;

export function setSmsFetchForTests(fn) {
  fetchOverride = typeof fn === "function" ? fn : null;
}

export function resetSmsFetchForTests() {
  fetchOverride = null;
}

function doFetch(url, options) {
  return (fetchOverride || fetch)(url, options);
}

function envValue(env, name) {
  return String(env?.[name] || "").trim();
}

export function normalizeMobile(value) {
  const raw = String(value || "").trim();
  let digits = raw.replace(/\D/g, "");
  if (!digits) {
    return { valid: false, e164: "", national: "" };
  }
  if (digits.length === 11 && digits.startsWith("0")) {
    digits = digits.slice(1);
  }
  if (digits.length === 10) {
    return /^[6-9]/.test(digits)
      ? { valid: true, e164: `+91${digits}`, national: digits }
      : { valid: false, e164: "", national: "" };
  }
  if (digits.length === 12 && digits.startsWith("91")) {
    const national = digits.slice(2);
    return /^[6-9]\d{9}$/.test(national)
      ? { valid: true, e164: `+${digits}`, national }
      : { valid: false, e164: "", national: "" };
  }
  if (raw.startsWith("+") && digits.length >= 8 && digits.length <= 15) {
    return { valid: true, e164: `+${digits}`, national: digits.length > 10 ? digits.slice(-10) : digits };
  }
  return { valid: false, e164: "", national: "" };
}

export function maskMobile(value) {
  const normalized = normalizeMobile(value);
  const digits = normalized.valid ? normalized.e164.replace(/\D/g, "") : String(value || "").replace(/\D/g, "");
  if (!digits) {
    return "your registered mobile";
  }
  return `••••••${digits.slice(-4)}`;
}

function twilioConfiguration(env) {
  const missing = [];
  if (!envValue(env, "TWILIO_ACCOUNT_SID")) missing.push("TWILIO_ACCOUNT_SID");
  if (!envValue(env, "TWILIO_AUTH_TOKEN")) missing.push("TWILIO_AUTH_TOKEN");
  if (!envValue(env, "TWILIO_FROM_NUMBER") && !envValue(env, "TWILIO_MESSAGING_SERVICE_SID")) {
    missing.push("TWILIO_FROM_NUMBER or TWILIO_MESSAGING_SERVICE_SID");
  }
  return { provider: "twilio", configured: missing.length === 0, missing };
}

function fast2smsConfiguration(env) {
  const missing = [];
  if (!envValue(env, "FAST2SMS_API_KEY")) missing.push("FAST2SMS_API_KEY");
  if (!envValue(env, "FAST2SMS_OTP_ID")) missing.push("FAST2SMS_OTP_ID");
  return { provider: "fast2sms", configured: missing.length === 0, missing };
}

export function resolveSmsProvider(env = process.env) {
  const requested = envValue(env, "SMS_PROVIDER").toLowerCase();
  if (requested && !["twilio", "fast2sms", "auto"].includes(requested)) {
    return {
      provider: requested,
      configured: false,
      missing: [],
      error: "Unsupported SMS_PROVIDER. Use twilio or fast2sms."
    };
  }
  if (requested === "twilio") {
    return twilioConfiguration(env);
  }
  if (requested === "fast2sms") {
    return fast2smsConfiguration(env);
  }
  const twilio = twilioConfiguration(env);
  if (twilio.configured) {
    return twilio;
  }
  const fast2sms = fast2smsConfiguration(env);
  if (fast2sms.configured) {
    return fast2sms;
  }
  return twilio;
}

export function isSmsConfigured(env = process.env) {
  return resolveSmsProvider(env).configured;
}

function safeErrorMessage(value, fallback) {
  return String(value || fallback || "SMS delivery failed").replace(/\s+/g, " ").slice(0, 220);
}

async function sendViaTwilio({ env, mobile, otp, ttlMinutes }) {
  const sid = envValue(env, "TWILIO_ACCOUNT_SID");
  const token = envValue(env, "TWILIO_AUTH_TOKEN");
  const from = envValue(env, "TWILIO_FROM_NUMBER");
  const messagingServiceSid = envValue(env, "TWILIO_MESSAGING_SERVICE_SID");
  const baseUrl = (envValue(env, "TWILIO_API_BASE_URL") || "https://api.twilio.com").replace(/\/+$/, "");
  const message = `CrabLearn verification code: ${otp}. It expires in ${ttlMinutes} minutes. Do not share this code.`;
  const body = new URLSearchParams({
    To: mobile.e164,
    Body: message
  });
  if (from) {
    body.set("From", from);
  } else {
    body.set("MessagingServiceSid", messagingServiceSid);
  }
  const response = await doFetch(`${baseUrl}/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded"
    },
    body: body.toString()
  });
  let data = null;
  try {
    data = await response.json();
  } catch (_error) {
    data = null;
  }
  if (!response.ok) {
    return {
      ok: false,
      provider: "twilio",
      error: "SMS_DELIVERY_FAILED",
      detail: safeErrorMessage(data?.message, `Twilio HTTP ${response.status}`)
    };
  }
  if (["failed", "undelivered"].includes(String(data?.status || "").toLowerCase())) {
    return {
      ok: false,
      provider: "twilio",
      error: "SMS_DELIVERY_FAILED",
      detail: safeErrorMessage(data?.error_message, "Twilio did not accept the message")
    };
  }
  return {
    ok: true,
    provider: "twilio",
    reference: data?.sid || null,
    status: data?.status || "queued"
  };
}

async function sendViaFast2Sms({ env, mobile, otp, ttlMinutes }) {
  const apiKey = envValue(env, "FAST2SMS_API_KEY");
  const otpId = envValue(env, "FAST2SMS_OTP_ID");
  const endpoint = envValue(env, "FAST2SMS_API_URL") || "https://www.fast2sms.com/dev/otp/send";
  if (!/^[6-9]\d{9}$/.test(mobile.national)) {
    return {
      ok: false,
      provider: "fast2sms",
      error: "SMS_DELIVERY_FAILED",
      detail: "Fast2SMS requires an Indian 10-digit mobile number."
    };
  }
  const response = await doFetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: apiKey,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      mobile: mobile.national,
      otp_id: otpId,
      otp: String(otp),
      otp_expiry: ttlMinutes,
      otp_length: String(otp).length
    })
  });
  let data = null;
  try {
    data = await response.json();
  } catch (_error) {
    data = null;
  }
  const accepted = response.ok && (data?.return === true || data?.status_code === 200);
  if (!accepted) {
    return {
      ok: false,
      provider: "fast2sms",
      error: "SMS_DELIVERY_FAILED",
      detail: safeErrorMessage(data?.message, `Fast2SMS HTTP ${response.status}`)
    };
  }
  return {
    ok: true,
    provider: "fast2sms",
    reference: data?.request_id || null,
    status: "sent"
  };
}

export async function sendSmsOtp({ to, otp, ttlMinutes = 10, env = process.env } = {}) {
  const mobile = normalizeMobile(to);
  if (!mobile.valid) {
    return {
      ok: false,
      provider: resolveSmsProvider(env).provider,
      error: "INVALID_MOBILE",
      detail: "A valid registered mobile number is required for an OTP SMS."
    };
  }
  const config = resolveSmsProvider(env);
  if (!config.configured) {
    return {
      ok: false,
      provider: config.provider,
      error: "SMS_NOT_CONFIGURED",
      missing: config.missing || [],
      detail: config.error || "SMS delivery is not configured."
    };
  }
  try {
    const result = config.provider === "fast2sms"
      ? await sendViaFast2Sms({ env, mobile, otp, ttlMinutes })
      : await sendViaTwilio({ env, mobile, otp, ttlMinutes });
    return { ...result, maskedMobile: maskMobile(mobile.e164) };
  } catch (error) {
    return {
      ok: false,
      provider: config.provider,
      error: "SMS_DELIVERY_FAILED",
      detail: safeErrorMessage(error?.message, "SMS provider request failed")
    };
  }
}
