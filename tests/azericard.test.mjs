import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { AZERICARD_SPEC, autoPostPage, azericardAmount, azericardConfig, azericardTimestamp, bankOrderNumber, buildRequest, signString, verifyCallback, verifyHex } from "../lib/azericard.ts";
import { azericardCheckout, checkoutFor, paymentsOpen } from "../lib/payments.ts";

const mine = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
const bank = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
const env = { AZERICARD_GATEWAY_URL: "https://testmpi.example/cgi-bin/cgi_link", AZERICARD_TERMINAL: "17201234", AZERICARD_PRIVATE_KEY: mine.privateKey.replace(/\n/g, "\\n"), AZERICARD_BANK_PUBLIC_KEY: bank.publicKey };
const confirmed = { ...AZERICARD_SPEC, confirmed: true };

test("the adapter stays closed until the bank's rules were confirmed against the document", () => {
  assert.equal(AZERICARD_SPEC.confirmed, false);
  const made = azericardCheckout.createCheckout({ orderId: "11111111-2222-3333-4444-555555555555", amountCents: 354, currency: "AZN", description: "x", origin: "https://jobmatch.az", returnUrl: "" });
  assert.ok("error" in made);
  assert.equal(checkoutFor("azericard"), azericardCheckout);
  assert.equal(paymentsOpen("azericard"), true);
});

test("the configuration names every missing parameter and accepts keys written on one line", () => {
  const none = azericardConfig({});
  assert.ok("error" in none);
  assert.match(none.error, /AZERICARD_TERMINAL/);
  assert.match(none.error, /AZERICARD_PRIVATE_KEY/);
  assert.ok("error" in azericardConfig({ ...env, AZERICARD_GATEWAY_URL: "http://plain.example" }));
  const cfg = azericardConfig(env);
  assert.ok(!("error" in cfg));
  assert.match(cfg.privateKeyPem, /BEGIN PRIVATE KEY/);
  assert.equal(cfg.merchName, "JobMatch");
});

test("the string to sign is length + value for each field, and a dash for an empty one", () => {
  assert.equal(signString(["A", "B", "C"], { A: "10.00", B: "AZN" }), "510.003AZN-");
});

test("amount, time stamp and the bank's order number have the formats the bank expects", () => {
  assert.equal(azericardAmount(354), "3.54");
  assert.equal(azericardAmount(2242), "22.42");
  assert.equal(azericardTimestamp(new Date("2026-12-15T09:08:07Z")), "20261215090807");
  assert.match(bankOrderNumber(1796000000000), /^\d{17}$/);
});

test("the request is signed with our private key and the signature checks out with our public key", async () => {
  const cfg = azericardConfig(env);
  const form = await buildRequest(cfg, { order: "17960000000000123", amountCents: 354, currency: "AZN", description: "JobMatch Sadə", backref: "https://jobmatch.az/api/joblink/pay/azericard/return?order=x" }, new Date("2026-12-15T09:08:07Z"), confirmed);
  assert.equal(form.action, env.AZERICARD_GATEWAY_URL);
  assert.equal(form.fields.AMOUNT, "3.54");
  assert.equal(form.fields.TERMINAL, "17201234");
  assert.equal(form.fields.TIMESTAMP, "20261215090807");
  assert.match(form.fields.NONCE, /^[0-9a-f]{32}$/);
  assert.equal(await verifyHex(mine.publicKey, signString(confirmed.requestSignFields, form.fields), form.fields.P_SIGN), true);
  // a changed amount no longer matches the signature
  assert.equal(await verifyHex(mine.publicKey, signString(confirmed.requestSignFields, { ...form.fields, AMOUNT: "0.01" }), form.fields.P_SIGN), false);
  const page = autoPostPage({ action: form.action, fields: { ...form.fields, DESC: 'a"<b>' } });
  assert.match(page, /method="post"/);
  assert.ok(!page.includes('a"<b>'));
  assert.match(page, /a&quot;&lt;b&gt;/);
});

async function bankAnswer(over = {}) {
  const { createSign } = await import("node:crypto");
  const params = { TERMINAL: "17201234", TRTYPE: "1", ORDER: "17960000000000123", AMOUNT: "3.54", CURRENCY: "AZN", ACTION: "0", RC: "00", APPROVAL: "123456", RRN: "123456789012", INT_REF: "ABC", TIMESTAMP: "20261215090900", NONCE: "00ff", ...over };
  const sign = createSign("RSA-SHA256");
  sign.update(signString(confirmed.callbackSignFields, params));
  return { ...params, P_SIGN: sign.sign(bank.privateKey, "hex") };
}

test("a callback is accepted only with the bank's valid signature", async () => {
  const cfg = azericardConfig(env);
  const good = await verifyCallback(cfg, await bankAnswer(), confirmed);
  assert.equal(good.ok, true);
  assert.equal(good.paid, true);
  assert.equal(good.order, "17960000000000123");
  assert.equal(good.rrn, "123456789012");
  const declined = await verifyCallback(cfg, await bankAnswer({ RC: "05" }), confirmed);
  assert.equal(declined.ok, true);
  assert.equal(declined.paid, false);
  const forged = { ...(await bankAnswer()), AMOUNT: "0.01" };
  assert.equal((await verifyCallback(cfg, forged, confirmed)).ok, false);
  assert.equal((await verifyCallback(cfg, { ...(await bankAnswer()), P_SIGN: "" }, confirmed)).ok, false);
  assert.equal((await verifyCallback(cfg, await bankAnswer({ TERMINAL: "99999999" }), confirmed)).ok, false);
  // while the rules are not confirmed, nothing is accepted
  assert.equal((await verifyCallback(cfg, await bankAnswer())).ok, false);
});
