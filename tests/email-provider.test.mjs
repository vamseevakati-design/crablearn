import assert from "node:assert/strict";
import test from "node:test";
import {
  isValidEmail,
  maskEmail,
  normalizeEmail,
  resetEmailProviderForTests,
  resolveEmailProvider,
  sendEmailOtp,
  setEmailFetchForTests,
  setEmailTransporterForTests
} from "../server/emailProvider.js";

const MANAGED_ENV = [
  "EMAIL_PROVIDER",
  "RESEND_API_KEY",
  "EMAIL_FROM",
  "EMAIL_REPLY_TO",
  "RESEND_API_URL",
  "SMTP_HOST",
  "SMTP_PORT",
  "SMTP_SECURE",
  "SMTP_USER",
  "SMTP_PASS"
];
const originalEnv = Object.fromEntries(MANAGED_ENV.map((name) => [name, process.env[name]]));

function setEnv(overrides = {}) {
  for (const name of MANAGED_ENV) {
    delete process.env[name];
  }
  for (const [name, value] of Object.entries(overrides)) {
    process.env[name] = value;
  }
}

function restoreEnv() {
  for (const name of MANAGED_ENV) {
    if (originalEnv[name] === undefined) {
      delete process.env[name];
    } else {
      process.env[name] = originalEnv[name];
    }
  }
}

test.afterEach(() => {
  resetEmailProviderForTests();
  restoreEnv();
});

test("email normalization, validity, and masking work", () => {
  assert.equal(normalizeEmail("  Teacher@Example.COM "), "teacher@example.com");
  assert.equal(isValidEmail("teacher@example.com"), true);
  assert.equal(isValidEmail("not-an-email"), false);
  assert.equal(maskEmail("vamsee.vakati@gmail.com"), "v•••@gmail.com");
  assert.equal(maskEmail(""), "your registered email");
});

test("email OTP fails honestly when no email provider is configured", async () => {
  setEnv();
  assert.equal(resolveEmailProvider().configured, false);
  let fetched = false;
  setEmailFetchForTests(async () => {
    fetched = true;
    return new Response("{}", { status: 200 });
  });
  const result = await sendEmailOtp({ to: "teacher@example.com", otp: "123456", ttlMinutes: 10 });
  assert.equal(result.ok, false);
  assert.equal(result.error, "EMAIL_NOT_CONFIGURED");
  assert.equal(fetched, false);
});

test("Resend adapter sends the OTP email and surfaces provider failures", async () => {
  setEnv({
    EMAIL_PROVIDER: "resend",
    RESEND_API_KEY: "re_test_key",
    EMAIL_FROM: "CrabLearn <no-reply@example.test>",
    EMAIL_REPLY_TO: "support@example.test"
  });
  const calls = [];
  let failNext = false;
  setEmailFetchForTests(async (url, options) => {
    calls.push({ url: String(url), options });
    if (failNext) {
      return new Response(JSON.stringify({ statusCode: 403, message: "The example.test domain is not verified" }), {
        status: 403,
        headers: { "content-type": "application/json" }
      });
    }
    return new Response(JSON.stringify({ id: "email_test_123" }), {
      status: 200,
      headers: { "content-type": "application/json" }
    });
  });

  const sent = await sendEmailOtp({ to: "Teacher@Example.com", otp: "654321", ttlMinutes: 10 });
  assert.equal(sent.ok, true);
  assert.equal(sent.provider, "resend");
  assert.equal(sent.reference, "email_test_123");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://api.resend.com/emails");
  assert.equal(calls[0].options.headers.Authorization, "Bearer re_test_key");
  const payload = JSON.parse(calls[0].options.body);
  assert.equal(payload.from, "CrabLearn <no-reply@example.test>");
  assert.deepEqual(payload.to, ["teacher@example.com"]);
  assert.equal(payload.reply_to, "support@example.test");
  assert.match(payload.subject, /verification code/i);
  assert.match(payload.text, /verification code is 654321/);
  assert.match(payload.text, /expires in 10 minutes/);
  assert.match(payload.html, /654321/);

  failNext = true;
  const failed = await sendEmailOtp({ to: "teacher@example.com", otp: "654321", ttlMinutes: 10 });
  assert.equal(failed.ok, false);
  assert.equal(failed.error, "EMAIL_DELIVERY_FAILED");
  assert.match(failed.detail, /domain is not verified/);
});

test("SMTP adapter sends through the configured mailbox (works with a Gmail App Password)", async () => {
  setEnv({
    EMAIL_PROVIDER: "smtp",
    SMTP_HOST: "smtp.gmail.com",
    SMTP_PORT: "465",
    SMTP_SECURE: "true",
    SMTP_USER: "teacher@example.test",
    SMTP_PASS: "app-password-test",
    EMAIL_FROM: "CrabLearn <teacher@example.test>"
  });
  const sentMessages = [];
  let failNext = false;
  setEmailTransporterForTests({
    sendMail: async (message) => {
      sentMessages.push(message);
      if (failNext) {
        throw new Error("Invalid login: 535-5.7.8 Username and Password not accepted");
      }
      return { messageId: "<smtp-test-message@example.test>" };
    }
  });

  const sent = await sendEmailOtp({ to: "student@example.test", otp: "112233", ttlMinutes: 10 });
  assert.equal(sent.ok, true);
  assert.equal(sent.provider, "smtp");
  assert.equal(sent.reference, "<smtp-test-message@example.test>");
  assert.equal(sentMessages.length, 1);
  assert.equal(sentMessages[0].to, "student@example.test");
  assert.equal(sentMessages[0].from, "CrabLearn <teacher@example.test>");
  assert.match(sentMessages[0].subject, /verification code/i);
  assert.match(sentMessages[0].text, /verification code is 112233/);
  assert.match(sentMessages[0].html, /112233/);

  failNext = true;
  const failed = await sendEmailOtp({ to: "student@example.test", otp: "112233", ttlMinutes: 10 });
  assert.equal(failed.ok, false);
  assert.equal(failed.error, "EMAIL_DELIVERY_FAILED");
  assert.match(failed.detail, /Username and Password not accepted/);
});
