// Azericard (ABB) hosted e-commerce checkout: the buyer is sent to the bank's page with a signed form, the card is typed there, and the
// bank calls our callback URL with the result (POST). Two RSA keys are involved:
//   - OUR private key signs the request (P_SIGN); the bank has our PUBLIC key (sent to Azericard with the callback URL);
//   - the BANK's public key (given with the test data) verifies the callback.
//
// IMPORTANT: the field lists and the way the string to sign is built below follow the usual Azericard e-commerce scheme but are NOT
// confirmed against the official document (developer.azericard.com is behind a bot check and could not be read when this was written).
// `AZERICARD_SPEC.confirmed` stays false until the lists were compared with the document; while it is false the adapter refuses to
// send a buyer to the bank, so a wrong guess can never reach production. See docs/AZERICARD.md.
export type AzericardSpec = {
  confirmed: boolean;
  requestSignFields: readonly string[];
  callbackSignFields: readonly string[];
  trtype: string;
  country: string;
  merchGmt: string;
  paidAction: string;
  paidRc: string;
};
export const AZERICARD_SPEC: AzericardSpec = {
  confirmed: false,
  // Fields of the request, in the order they are signed (each value is added as <length><value>; an empty value as "-").
  requestSignFields: ["AMOUNT", "CURRENCY", "TERMINAL", "TRTYPE", "TIMESTAMP", "NONCE", "MERCH_URL", "BACKREF"],
  // Fields of the bank's callback, in the order they are signed.
  callbackSignFields: ["TERMINAL", "TRTYPE", "ORDER", "AMOUNT", "CURRENCY", "ACTION", "RC", "APPROVAL", "RRN", "INT_REF", "TIMESTAMP", "NONCE"],
  trtype: "1", // 1 = purchase (authorisation with immediate capture)
  country: "AZ",
  merchGmt: "+4",
  // In the bank's answer: ACTION 0 with RC 00 means paid.
  paidAction: "0",
  paidRc: "00",
};

export type AzericardConfig = { gatewayUrl: string; terminal: string; merchName: string; merchUrl: string; privateKeyPem: string; bankPublicKeyPem: string };
export type AzericardEnv = {
  AZERICARD_GATEWAY_URL?: string;
  AZERICARD_TERMINAL?: string;
  AZERICARD_MERCH_NAME?: string;
  AZERICARD_MERCH_URL?: string;
  AZERICARD_PRIVATE_KEY?: string;
  AZERICARD_BANK_PUBLIC_KEY?: string;
};
// The keys may be kept in one line with "\n" written out (environment variables are single-line in many panels).
const unescapePem = (v: string | undefined) => String(v || "").replace(/\\n/g, "\n").trim();
export function azericardConfig(env: AzericardEnv): AzericardConfig | { error: string } {
  const gatewayUrl = String(env.AZERICARD_GATEWAY_URL || "").trim();
  const terminal = String(env.AZERICARD_TERMINAL || "").trim();
  const privateKeyPem = unescapePem(env.AZERICARD_PRIVATE_KEY);
  const bankPublicKeyPem = unescapePem(env.AZERICARD_BANK_PUBLIC_KEY);
  const missing = [
    !gatewayUrl && "AZERICARD_GATEWAY_URL",
    !terminal && "AZERICARD_TERMINAL",
    !privateKeyPem && "AZERICARD_PRIVATE_KEY",
    !bankPublicKeyPem && "AZERICARD_BANK_PUBLIC_KEY",
  ].filter(Boolean);
  if (missing.length) return { error: `Azericard parametrləri hələ daxil edilməyib: ${missing.join(", ")}.` };
  if (!/^https:\/\//.test(gatewayUrl)) return { error: "AZERICARD_GATEWAY_URL https ilə başlamalıdır." };
  return {
    gatewayUrl,
    terminal,
    merchName: String(env.AZERICARD_MERCH_NAME || "JobMatch").trim() || "JobMatch",
    merchUrl: String(env.AZERICARD_MERCH_URL || "https://jobmatch.az").trim(),
    privateKeyPem,
    bankPublicKeyPem,
  };
}

// ---- RSA (WebCrypto: works in the Cloudflare Worker and in Node) ----
function pemBody(pem: string) {
  return pem.replace(/-----BEGIN [A-Z ]+-----/g, "").replace(/-----END [A-Z ]+-----/g, "").replace(/\s+/g, "");
}
const b64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, "0")).join("");
const fromHex = (h: string) => Uint8Array.from((h.match(/../g) || []).map((x) => parseInt(x, 16)));
const ALGO = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" } as const;
// PKCS#8 private key ("BEGIN PRIVATE KEY"): create it with `openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048`.
export async function importPrivateKey(pem: string) {
  if (/BEGIN RSA PRIVATE KEY/.test(pem)) throw new Error("Açar PKCS#8 formatında olmalıdır (BEGIN PRIVATE KEY).");
  return crypto.subtle.importKey("pkcs8", b64(pemBody(pem)), ALGO, false, ["sign"]);
}
// SPKI public key ("BEGIN PUBLIC KEY").
export async function importPublicKey(pem: string) {
  if (/BEGIN RSA PUBLIC KEY/.test(pem)) throw new Error("Açar SPKI formatında olmalıdır (BEGIN PUBLIC KEY).");
  return crypto.subtle.importKey("spki", b64(pemBody(pem)), ALGO, false, ["verify"]);
}

// The string to sign: for each field in the given order, the length of the value and the value; an empty value is written as "-".
export function signString(fields: readonly string[], values: Record<string, string | undefined>) {
  return fields.map((name) => {
    const v = String(values[name] ?? "");
    return v.length ? `${v.length}${v}` : "-";
  }).join("");
}
export async function signHex(privateKeyPem: string, text: string) {
  const key = await importPrivateKey(privateKeyPem);
  return hex(await crypto.subtle.sign(ALGO, key, new TextEncoder().encode(text)));
}
export async function verifyHex(publicKeyPem: string, text: string, signatureHex: string) {
  if (!/^[0-9a-fA-F]+$/.test(signatureHex || "") || signatureHex.length % 2) return false;
  const key = await importPublicKey(publicKeyPem);
  return crypto.subtle.verify(ALGO, key, fromHex(signatureHex), new TextEncoder().encode(text));
}

// ---- Request ----
export const azericardAmount = (cents: number) => (cents / 100).toFixed(2);
export const azericardTimestamp = (at = new Date()) => at.toISOString().replace(/[-:T]/g, "").slice(0, 14); // UTC, YYYYMMDDHHMMSS
// The bank's ORDER is a number (6-32 digits); the site's order id is a UUID, so the bank gets this number and the site finds the order by it.
export function bankOrderNumber(now = Date.now()) {
  const rnd = crypto.getRandomValues(new Uint32Array(1))[0] % 10000;
  return `${now}${String(rnd).padStart(4, "0")}`; // 17 digits
}
export const nonce = () => [...crypto.getRandomValues(new Uint8Array(16))].map((x) => x.toString(16).padStart(2, "0")).join("");
export type AzericardForm = { action: string; fields: Record<string, string> };
export async function buildRequest(
  cfg: AzericardConfig,
  input: { order: string; amountCents: number; currency: string; description: string; email?: string; backref: string; lang?: string },
  at = new Date(),
  spec: AzericardSpec = AZERICARD_SPEC,
): Promise<AzericardForm> {
  const fields: Record<string, string> = {
    AMOUNT: azericardAmount(input.amountCents),
    CURRENCY: input.currency,
    ORDER: input.order,
    DESC: input.description.slice(0, 50),
    MERCH_NAME: cfg.merchName.slice(0, 50),
    MERCH_URL: cfg.merchUrl,
    TERMINAL: cfg.terminal,
    EMAIL: input.email || "",
    TRTYPE: spec.trtype,
    COUNTRY: spec.country,
    MERCH_GMT: spec.merchGmt,
    TIMESTAMP: azericardTimestamp(at),
    NONCE: nonce(),
    BACKREF: input.backref,
    LANG: input.lang || "az",
  };
  fields.P_SIGN = await signHex(cfg.privateKeyPem, signString(spec.requestSignFields, fields));
  return { action: cfg.gatewayUrl, fields };
}

// A page that posts the form to the bank at once (the browser must POST: the bank does not take GET).
const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] as string);
export function autoPostPage(form: AzericardForm) {
  const inputs = Object.entries(form.fields).map(([k, v]) => `<input type="hidden" name="${esc(k)}" value="${esc(v)}">`).join("");
  return `<!doctype html><html lang="az"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Bank səhifəsinə keçid</title>
<style>body{font-family:system-ui,sans-serif;background:#f3f6f4;margin:0;display:grid;place-items:center;min-height:100vh;color:#17332b}</style></head><body>
<form id="f" method="post" action="${esc(form.action)}">${inputs}<noscript><button type="submit">Bank səhifəsinə keç</button></noscript></form>
<p>Təhlükəsiz bank ödəniş səhifəsinə yönləndirilirsiniz…</p><script>document.getElementById("f").submit()</script></body></html>`;
}

// ---- Callback ----
export type AzericardCallback = { ok: boolean; order: string; paid: boolean; amount: string; terminal: string; rrn: string; error: string };
export async function verifyCallback(cfg: AzericardConfig, params: Record<string, string>, spec: AzericardSpec = AZERICARD_SPEC): Promise<AzericardCallback> {
  const bad = (error: string): AzericardCallback => ({ ok: false, order: String(params.ORDER || ""), paid: false, amount: "", terminal: "", rrn: "", error });
  if (!spec.confirmed) return bad("Azericard qaydaları hələ sənədlə təsdiqlənməyib.");
  if (!params.P_SIGN) return bad("İmza yoxdur.");
  let valid = false;
  try {
    valid = await verifyHex(cfg.bankPublicKeyPem, signString(spec.callbackSignFields, params), params.P_SIGN);
  } catch {
    return bad("Bankın açarı oxunmadı.");
  }
  if (!valid) return bad("Bankın imzası yanlışdır.");
  if (params.TERMINAL !== cfg.terminal) return bad("Terminal uyğun gəlmir.");
  const paid = params.ACTION === spec.paidAction && params.RC === spec.paidRc;
  return { ok: true, order: String(params.ORDER || ""), paid, amount: String(params.AMOUNT || ""), terminal: params.TERMINAL, rrn: String(params.RRN || params.INT_REF || ""), error: paid ? "" : "Bank ödənişi qəbul etmədi." };
}
