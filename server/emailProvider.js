// Zero-cost email OTP delivery. Supports Resend's HTTP API (free tier) or any
// SMTP mailbox such as a Gmail account with an App Password. No SMS provider
// is used for password OTPs.

import nodemailer from "nodemailer";

let fetchOverride = null;
let transporterOverride = null;

export function setEmailFetchForTests(fn) {
  fetchOverride = typeof fn === "function" ? fn : null;
}

export function setEmailTransporterForTests(transporter) {
  transporterOverride = transporter && typeof transporter.sendMail === "function" ? transporter : null;
}

export function resetEmailProviderForTests() {
  fetchOverride = null;
  transporterOverride = null;
}

function doFetch(url, options) {
  return (fetchOverride || fetch)(url, options);
}

function envValue(env, name) {
  return String(env?.[name] || "").trim();
}

export function normalizeEmail(value) {
  return String(value || "").trim().toLowerCase();
}

export function isValidEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizeEmail(value));
}

export function maskEmail(value) {
  const email = normalizeEmail(value);
  if (!email || !email.includes("@")) {
    return "your registered email";
  }
  const [local, domain] = email.split("@");
  const visible = local.slice(0, 1) || "*";
  return `${visible}•••@${domain}`;
}

function resendConfiguration(env) {
  const missing = [];
  if (!envValue(env, "RESEND_API_KEY")) missing.push("RESEND_API_KEY");
  if (!envValue(env, "EMAIL_FROM")) missing.push("EMAIL_FROM");
  return { provider: "resend", configured: missing.length === 0, missing };
}

function smtpConfiguration(env) {
  const missing = [];
  if (!envValue(env, "SMTP_HOST")) missing.push("SMTP_HOST");
  if (!envValue(env, "SMTP_USER")) missing.push("SMTP_USER");
  if (!envValue(env, "SMTP_PASS")) missing.push("SMTP_PASS");
  if (!envValue(env, "EMAIL_FROM")) missing.push("EMAIL_FROM");
  return { provider: "smtp", configured: missing.length === 0, missing };
}

export function resolveEmailProvider(env = process.env) {
  const requested = envValue(env, "EMAIL_PROVIDER").toLowerCase();
  if (requested && !["resend", "smtp", "auto"].includes(requested)) {
    return {
      provider: requested,
      configured: false,
      missing: [],
      error: "Unsupported EMAIL_PROVIDER. Use resend or smtp."
    };
  }
  if (requested === "resend") {
    return resendConfiguration(env);
  }
  if (requested === "smtp") {
    return smtpConfiguration(env);
  }
  const resend = resendConfiguration(env);
  if (resend.configured) {
    return resend;
  }
  const smtp = smtpConfiguration(env);
  if (smtp.configured) {
    return smtp;
  }
  return resend;
}

export function isEmailConfigured(env = process.env) {
  return resolveEmailProvider(env).configured;
}

function safeErrorMessage(value, fallback) {
  return String(value || fallback || "Email delivery failed").replace(/\s+/g, " ").slice(0, 240);
}

function buildEmailContent({ otp, ttlMinutes }) {
  const subject = "Your CrabLearn verification code";
  const text = `Your CrabLearn verification code is ${otp}. It expires in ${ttlMinutes} minutes. Do not share this code with anyone.`;
  const html = [
    '<div style="font-family:Segoe UI,Arial,sans-serif;color:#142033;line-height:1.55;max-width:520px;margin:auto">',
    '<p style="font-size:14px;color:#64748b;margin:0 0 8px">CrabLearn account security</p>',
    `<p style="font-size:18px;font-weight:700;margin:0 0 14px">Your verification code</p>`,
    `<p style="font-size:34px;font-weight:800;letter-spacing:8px;color:#0f3d3e;margin:0 0 14px">${otp}</p>`,
    `<p style="font-size:14px;color:#475569;margin:0 0 12px">This code expires in ${ttlMinutes} minutes. Do not share it with anyone, including CrabLearn staff.</p>`,
    '<p style="font-size:13px;color:#64748b;margin:0">If you did not request a password change, you can ignore this email.</p>',
    "</div>"
  ].join("");
  return { subject, text, html };
}

async function sendViaResend({ env, email, otp, ttlMinutes }) {
  const apiKey = envValue(env, "RESEND_API_KEY");
  const from = envValue(env, "EMAIL_FROM");
  const replyTo = envValue(env, "EMAIL_REPLY_TO");
  const endpoint = envValue(env, "RESEND_API_URL") || "https://api.resend.com/emails";
  const content = buildEmailContent({ otp, ttlMinutes });
  const body = {
    from,
    to: [email],
    subject: content.subject,
    text: content.text,
    html: content.html,
    ...(replyTo ? { reply_to: replyTo } : {})
  };
  const response = await doFetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(body)
  });
  let data = null;
  try {
    data = await response.json();
  } catch (_error) {
    data = null;
  }
  if (!response.ok || !data?.id) {
    return {
      ok: false,
      provider: "resend",
      error: "EMAIL_DELIVERY_FAILED",
      detail: safeErrorMessage(data?.message || data?.error?.message, `Resend HTTP ${response.status}`)
    };
  }
  return { ok: true, provider: "resend", reference: data.id, status: "queued" };
}

function createSmtpTransporter(env) {
  const port = Number(envValue(env, "SMTP_PORT") || 587);
  const secureValue = envValue(env, "SMTP_SECURE").toLowerCase();
  const secure = secureValue ? ["1", "true", "yes"].includes(secureValue) : port === 465;
  const options = {
    host: envValue(env, "SMTP_HOST"),
    port: Number.isFinite(port) ? port : 587,
    secure,
    connectionTimeout: 12000,
    greetingTimeout: 12000,
    socketTimeout: 20000
  };
  const user = envValue(env, "SMTP_USER");
  if (user) {
    options.auth = { user, pass: envValue(env, "SMTP_PASS") };
  }
  return nodemailer.createTransport(options);
}

async function sendViaSmtp({ env, email, otp, ttlMinutes }) {
  const from = envValue(env, "EMAIL_FROM");
  const content = buildEmailContent({ otp, ttlMinutes });
  const transporter = transporterOverride || createSmtpTransporter(env);
  try {
    const info = await transporter.sendMail({
      from,
      to: email,
      subject: content.subject,
      text: content.text,
      html: content.html
    });
    return {
      ok: true,
      provider: "smtp",
      reference: info?.messageId || null,
      status: "sent"
    };
  } catch (error) {
    return {
      ok: false,
      provider: "smtp",
      error: "EMAIL_DELIVERY_FAILED",
      detail: safeErrorMessage(error?.message, "SMTP delivery failed")
    };
  }
}

export async function sendEmailOtp({ to, otp, ttlMinutes = 10, env = process.env } = {}) {
  const email = normalizeEmail(to);
  if (!isValidEmail(email)) {
    return {
      ok: false,
      provider: resolveEmailProvider(env).provider,
      error: "INVALID_EMAIL",
      detail: "A valid registered email address is required for an OTP."
    };
  }
  const config = resolveEmailProvider(env);
  if (!config.configured) {
    return {
      ok: false,
      provider: config.provider,
      error: "EMAIL_NOT_CONFIGURED",
      missing: config.missing || [],
      detail: config.error || "Email delivery is not configured."
    };
  }
  try {
    const result = config.provider === "smtp"
      ? await sendViaSmtp({ env, email, otp, ttlMinutes })
      : await sendViaResend({ env, email, otp, ttlMinutes });
    return { ...result, maskedEmail: maskEmail(email) };
  } catch (error) {
    return {
      ok: false,
      provider: config.provider,
      error: "EMAIL_DELIVERY_FAILED",
      detail: safeErrorMessage(error?.message, "Email provider request failed")
    };
  }
}
