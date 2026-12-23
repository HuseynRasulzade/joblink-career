import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, createSign, createVerify } from "node:crypto";
import { AZERICARD_SPEC, asciiOnly, autoPostPage, azericardAmount, azericardConfig, azericardTimestamp, bankOrderNumber, buildRequest, buildReversal, signString, verifyCallback, verifyHex } from "../lib/azericard.ts";
import { azericardCheckout, checkoutFor, paymentsOpen } from "../lib/payments.ts";

const mine = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
const bank = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
const env = { AZERICARD_GATEWAY_URL: "https://testmpi.3dsecure.az/cgi-bin/cgi_link", AZERICARD_TERMINAL: "17204971", AZERICARD_PRIVATE_KEY: mine.privateKey.replace(/\n/g, "\\n"), AZERICARD_BANK_PUBLIC_KEY: bank.publicKey };

test("the string to sign is exactly the one of the bank's own Java sample (PsignGeneration.java)", () => {
  // amount 1, AZN, terminal 17203590, trtype 1, timestamp 20240612060600, a 32-character nonce and merchUrl https://abb.test.az
  const data = signString(AZERICARD_SPEC.requestSignFields, {
    AMOUNT: "1", CURRENCY: "AZN", TERMINAL: "17203590", TRTYPE: "1", TIMESTAMP: "20240612060600",
    NONCE: "10077541feab809c88f074b56cf948d9", MERCH_URL: "https://abb.test.az",
  });
  assert.equal(data, "113AZN81720359011" + "1420240612060600" + "3210077541feab809c88f074b56cf948d9" + "19https://abb.test.az");
  // BACKREF and the other fields are not signed
  assert.deepEqual([...AZERICARD_SPEC.requestSignFields], ["AMOUNT", "CURRENCY", "TERMINAL", "TRTYPE", "TIMESTAMP", "NONCE", "MERCH_URL"]);
});

test("the adapter is open, uses the bank's name and sends the buyer to a page of the site", () => {
  assert.equal(checkoutFor("azericard"), azericardCheckout);
  assert.equal(paymentsOpen("azericard"), true);
  const made = azericardCheckout.createCheckout({ orderId: "11111111-2222-3333-4444-555555555555", amountCents: 354, currency: "AZN", description: "x", origin: "https://jobmatch.az", returnUrl: "" });
  assert.ok("url" in made);
  assert.equal(made.url, "https://jobmatch.az/api/joblink/pay/azericard/start?order=11111111-2222-3333-4444-555555555555");
  assert.match(made.providerRef, /^\d{16}$/);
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
  assert.equal(cfg.merchUrl, "https://jobmatch.az");
});

test("an empty value is written as a dash or as a zero, whichever the bank expects", () => {
  assert.equal(signString(["A", "B", "C"], { A: "10.00", B: "AZN" }), "510.003AZN-");
  assert.equal(signString(["A", "B", "C"], { A: "10.00", B: "AZN" }, "0"), "510.003AZN0");
});

test("amount, time stamp, the bank's order number and the Latin-only description have the formats the bank expects", () => {
  assert.equal(azericardAmount(354), "3.54");
  assert.equal(azericardAmount(2242), "22.42");
  assert.equal(azericardTimestamp(new Date("2026-12-15T09:08:07Z")), "20261215090807");
  assert.match(bankOrderNumber(new Date("2026-12-15T09:08:07Z")), /^20261215090807\d\d$/);
  assert.equal(asciiOnly("JobMatch Sadə paket"), "JobMatch Sade paket");
  assert.equal(asciiOnly("İş axtarışı çöl ğ"), "Is axtarisi col g");
});

test("the request is signed with our private key and carries the fields of the bank's sample form", async () => {
  const cfg = azericardConfig(env);
  const form = await buildRequest(cfg, { order: "2026121509080712", amountCents: 354, currency: "AZN", description: "JobMatch Sadə", backref: "https://jobmatch.az/api/joblink/pay/azericard/return?order=x" }, new Date("2026-12-15T09:08:07Z"));
  assert.equal(form.action, env.AZERICARD_GATEWAY_URL);
  for (const f of ["AMOUNT", "CURRENCY", "ORDER", "DESC", "MERCH_NAME", "MERCH_URL", "TERMINAL", "EMAIL", "TRTYPE", "COUNTRY", "MERCH_GMT", "TIMESTAMP", "NONCE", "BACKREF", "LANG", "M_INFO", "P_SIGN"]) assert.ok(f in form.fields, f);
  assert.equal(form.fields.AMOUNT, "3.54");
  assert.equal(form.fields.TERMINAL, "17204971");
  assert.equal(form.fields.DESC, "JobMatch Sade");
  assert.equal(form.fields.TRTYPE, "1");
  assert.equal(form.fields.LANG, "AZ");
  assert.match(form.fields.NONCE, /^[0-9a-f]{32}$/);
  const toSign = signString(AZERICARD_SPEC.requestSignFields, form.fields);
  assert.equal(await verifyHex(mine.publicKey, toSign, form.fields.P_SIGN), true);
  // the same check done the way the bank does it (OpenSSL / SHA256withRSA over the UTF-8 text, hex signature)
  const v = createVerify("RSA-SHA256"); v.update(toSign);
  assert.equal(v.verify(mine.publicKey, Buffer.from(form.fields.P_SIGN, "hex")), true);
  // a changed amount no longer matches the signature
  assert.equal(await verifyHex(mine.publicKey, signString(AZERICARD_SPEC.requestSignFields, { ...form.fields, AMOUNT: "0.01" }), form.fields.P_SIGN), false);
  const page = autoPostPage({ action: form.action, fields: { ...form.fields, DESC: 'a"<b>' } });
  assert.match(page, /method="post"/);
  assert.match(page, /name="M_INFO"/);
  assert.match(page, /btoa\(JSON.stringify/);
  assert.ok(!page.includes('a"<b>'));
  assert.match(page, /a&quot;&lt;b&gt;/);
});

function bankAnswer(over = {}, order = AZERICARD_SPEC.callbackSignCandidates[0], emptyAs = "-") {
  const params = { TERMINAL: "17204971", TRTYPE: "1", ORDER: "2026121509080712", AMOUNT: "3.54", CURRENCY: "AZN", ACTION: "0", RC: "00", APPROVAL: "123456", RRN: "123456789012", INT_REF: "ABC", TIMESTAMP: "20261215090900", NONCE: "00ff", ...over };
  const sign = createSign("RSA-SHA256");
  sign.update(signString(order, params, emptyAs));
  return { ...params, P_SIGN: sign.sign(bank.privateKey, "hex") };
}

test("a callback is accepted only with the bank's valid signature", async () => {
  const cfg = azericardConfig(env);
  const good = await verifyCallback(cfg, bankAnswer());
  assert.equal(good.ok, true);
  assert.equal(good.paid, true);
  assert.equal(good.order, "2026121509080712");
  assert.equal(good.rrn, "123456789012");
  assert.equal(good.matched, 0);
  const declined = await verifyCallback(cfg, bankAnswer({ RC: "05" }));
  assert.equal(declined.ok, true);
  assert.equal(declined.paid, false);
  // changed after signing, no signature, another terminal, signed by somebody else
  assert.equal((await verifyCallback(cfg, { ...bankAnswer(), AMOUNT: "0.01" })).ok, false);
  assert.equal((await verifyCallback(cfg, { ...bankAnswer(), RC: "00", ACTION: "0", ORDER: "1" })).ok, false);
  assert.equal((await verifyCallback(cfg, { ...bankAnswer(), P_SIGN: "" })).ok, false);
  assert.equal((await verifyCallback(cfg, bankAnswer({ TERMINAL: "99999999" }))).ok, false);
  const stranger = createSign("RSA-SHA256"); stranger.update(signString(AZERICARD_SPEC.callbackSignCandidates[0], bankAnswer()));
  assert.equal((await verifyCallback(cfg, { ...bankAnswer(), P_SIGN: stranger.sign(mine.privateKey, "hex") })).ok, false);
});

test("the other likely field orders and the two ways of writing an empty value are recognised", async () => {
  const cfg = azericardConfig(env);
  for (let i = 0; i < AZERICARD_SPEC.callbackSignCandidates.length; i++) {
    const r = await verifyCallback(cfg, bankAnswer({}, AZERICARD_SPEC.callbackSignCandidates[i]));
    assert.equal(r.ok, true, `candidate ${i}`);
    assert.equal(r.matched, i);
  }
  // an empty APPROVAL (a declined payment) written as "0" instead of "-"
  const r = await verifyCallback(cfg, bankAnswer({ APPROVAL: "", RC: "05" }, AZERICARD_SPEC.callbackSignCandidates[0], "0"));
  assert.equal(r.ok, true);
  assert.equal(r.paid, false);
  // every candidate binds the signature to this order, amount, terminal and result
  for (const c of AZERICARD_SPEC.callbackSignCandidates) for (const f of ["ORDER", "AMOUNT", "TERMINAL", "ACTION", "RC"]) assert.ok(c.includes(f), f);
});

test("a reversal is signed over AMOUNT, CURRENCY, TERMINAL, TRTYPE 22, ORDER, RRN and INT_REF, as in the bank's reversal sample", async () => {
  const cfg = azericardConfig(env);
  const form = await buildReversal(cfg, { order: "000742", amountCents: 1000, currency: "AZN", rrn: "321676432435", intRef: "660C5AA4B9D84B19" }, new Date("2026-12-15T09:08:07Z"));
  assert.equal(form.fields.TRTYPE, "22");
  assert.equal(form.fields.AMOUNT, "10.00");
  assert.equal(form.fields.TIMESTAMP, "20261215090807");
  const toSign = signString(AZERICARD_SPEC.reversalSignFields, form.fields);
  assert.equal(toSign, "510.003AZN817204971" + "222" + "6000742" + "12321676432435" + "16660C5AA4B9D84B19");
  const v = createVerify("RSA-SHA256"); v.update(toSign);
  assert.equal(v.verify(mine.publicKey, Buffer.from(form.fields.P_SIGN, "hex")), true);
});
