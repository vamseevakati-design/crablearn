import assert from "node:assert/strict";
import test from "node:test";
import {
  maskMobile,
  normalizeMobile,
  resetSmsFetchForTests,
  resolveSmsProvider,
  sendSmsOtp,
  setSmsFetchForTests
} from "../server/smsProvider.js";

const MANAGED_ENV = [
  "SMS_PROVIDER",
  "TWILIO_ACCOUNT_SID",
  "TWILIO_AUTH_TOKEN",
  "TWILIO_FROM_NUMBER",
  "TWILIO_MESSAGING_SERVICE_SID",
  "TWILIO_API_BASE_URL",
  "FAST2SMS_API_KEY",
  "FAST2SMS_OTP_ID",
  "FAST2SMS_API_URL"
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
  resetSmsFetchForTests();
  restoreEnv();
});

test("mobile normalization and masking handle Indian numbers", () => {
  assert.deepEqual(normalizeMobile("9787001217"), { valid: true, e164: "+919787001217", national: "9787001217" });
  assert.deepEqual(normalizeMobile("+91 97870 01217"), { valid: true, e164: "+919787001217", national: "9787001217" });
  assert.equal(normalizeMobile("12345").valid, false);
  assert.equal(maskMobile("+919787001217"), "••••••1217");
});

test("OTP SMS fails honestly when no provider is configured", async () => {
  setEnv();
  const config = resolveSmsProvider();
  assert.equal(config.configured, false);
  let fetched = false;
  setSmsFetchForTests(async () => {
    fetched = true;
    return new Response("{}", { status: 200 });
  });
  const result = await sendSmsOtp({ to: "9787001217", otp: "123456", ttlMinutes: 10 });
  assert.equal(result.ok, false);
  assert.equal(result.error, "SMS_NOT_CONFIGURED");
  assert.equal(fetched, false, "no provider request should happen without credentials");
});

test("Twilio adapter sends the OTP SMS and surfaces provider failures", async () => {
  setEnv({
    SMS_PROVIDER: "twilio",
    TWILIO_ACCOUNT_SID: "ACtestaccountsid",
    TWILIO_AUTH_TOKEN: "test-auth-token",
    TWILIO_FROM_NUMBER: "+15005550006"
  });
  const calls = [];
  let failNext = false;
  setSmsFetchForTests(async (url, options) => {
    calls.push({ url: String(url), options });
    if (failNext) {
      return new Response(JSON.stringify({ code: 21211, message: "Invalid 'To' Phone Number" }), {
        status: 400,
        headers: { "content-type": "application/json" }
      });
    }
    return new Response(JSON.stringify({ sid: "SMtest123", status: "queued" }), {
      status: 201,
      headers: { "content-type": "application/json" }
    });
  });

  const sent = await sendSmsOtp({ to: "9787001217", otp: "654321", ttlMinutes: 10 });
  assert.equal(sent.ok, true);
  assert.equal(sent.provider, "twilio");
  assert.equal(sent.reference, "SMtest123");
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /\/2010-04-01\/Accounts\/ACtestaccountsid\/Messages\.json$/);
  const params = new URLSearchParams(calls[0].options.body);
  assert.equal(params.get("To"), "+919787001217");
  assert.equal(params.get("From"), "+15005550006");
  assert.match(params.get("Body"), /CrabLearn verification code: 654321/);
  assert.match(params.get("Body"), /expires in 10 minutes/);
  assert.ok(calls[0].options.headers.Authorization.startsWith("Basic "));

  failNext = true;
  const failed = await sendSmsOtp({ to: "9787001217", otp: "654321", ttlMinutes: 10 });
  assert.equal(failed.ok, false);
  assert.equal(failed.error, "SMS_DELIVERY_FAILED");
  assert.match(failed.detail, /Invalid 'To' Phone Number/);
});

test("Fast2SMS adapter sends the generated OTP through a Smart OTP template", async () => {
  setEnv({
    SMS_PROVIDER: "fast2sms",
    FAST2SMS_API_KEY: "fast2sms-test-key",
    FAST2SMS_OTP_ID: "otp-template-test-id"
  });
  const calls = [];
  let responsePayload = { return: true, status_code: 200, request_id: "req-test-1" };
  let responseStatus = 200;
  setSmsFetchForTests(async (url, options) => {
    calls.push({ url: String(url), options });
    return new Response(JSON.stringify(responsePayload), {
      status: responseStatus,
      headers: { "content-type": "application/json" }
    });
  });

  const sent = await sendSmsOtp({ to: "+91 97870 01217", otp: "112233", ttlMinutes: 10 });
  assert.equal(sent.ok, true);
  assert.equal(sent.provider, "fast2sms");
  assert.equal(sent.reference, "req-test-1");
  assert.equal(calls[0].url, "https://www.fast2sms.com/dev/otp/send");
  assert.equal(calls[0].options.headers.Authorization, "fast2sms-test-key");
  const body = JSON.parse(calls[0].options.body);
  assert.equal(body.mobile, "9787001217");
  assert.equal(body.otp, "112233");
  assert.equal(body.otp_id, "otp-template-test-id");
  assert.equal(body.otp_expiry, 10);
  assert.equal(body.otp_length, 6);

  responsePayload = { return: false, status_code: 400, message: "Invalid OTP ID" };
  responseStatus = 400;
  const failed = await sendSmsOtp({ to: "9787001217", otp: "112233", ttlMinutes: 10 });
  assert.equal(failed.ok, false);
  assert.equal(failed.error, "SMS_DELIVERY_FAILED");
  assert.match(failed.detail, /Invalid OTP ID/);
});
