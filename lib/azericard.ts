// Azericard (ABB) hosted e-commerce checkout: the buyer is sent to the bank's page with a signed form, the card is typed there, and the
// bank calls our callback URL with the result (server to server, POST). Two RSA keys are involved:
//   - OUR private key signs the request (P_SIGN); the bank has our PUBLIC key;
//   - the BANK's public key (in the test config the bank sent) verifies the callback.
//
// The request side follows the bank's own sample scripts (auth-fin-RSA.php, PsignGeneration.java and the test config sent by ABB/Azericard):
//   P_SIGN = hex( RSA-SHA256( len(AMOUNT)AMOUNT len(CURRENCY)CURRENCY len(TERMINAL)TERMINAL len(TRTYPE)TRTYPE
//                             len(TIMESTAMP)TIMESTAMP len(NONCE)NONCE len(MERCH_URL)MERCH_URL ) )
// BACKREF is NOT part of the signature. The callback address is set up on the bank's side, not sent with the request.
//
// The samples do not show which fields the bank signs in its CALLBACK. `callbackSignCandidates` lists the likely orders; a callback is
// accepted only when the bank's RSA signature is valid over one of them, so a wrong guess can at worst make a real callback fail (the
// handler logs the field names then), and can never let a forged one through. After the first test callback keep only the one that matched.
export type AzericardSpec = {
  requestSignFields: readonly string[];
  callbackSignCandidates: readonly (readonly string[])[];
  reversalSignFields: readonly string[];
  reversalTrtype: string;
  trtype: string;
  country: string;
  merchGmt: string;
  paidAction: string;
  paidRc: string;
};
export const AZERICARD_SPEC: AzericardSpec = {
  requestSignFields: ["AMOUNT", "CURRENCY", "TERMINAL", "TRTYPE", "TIMESTAMP", "NONCE", "MERCH_URL"],
  callbackSignCandidates: [
    ["TERMINAL", "TRTYPE", "ORDER", "AMOUNT", "CURRENCY", "ACTION", "RC", "APPROVAL", "RRN", "INT_REF", "TIMESTAMP", "NONCE"],
    ["AMOUNT", "CURRENCY", "TERMINAL", "TRTYPE", "ORDER", "ACTION", "RC", "APPROVAL", "RRN", "INT_REF", "TIMESTAMP", "NONCE"],
    ["AMOUNT", "CURRENCY", "TERMINAL", "TRTYPE", "TIMESTAMP", "NONCE", "ORDER", "ACTION", "RC", "APPROVAL", "RRN", "INT_REF"],
    ["ORDER", "AMOUNT", "CURRENCY", "TERMINAL", "TRTYPE", "ACTION", "RC", "RRN", "INT_REF", "TIMESTAMP", "NONCE"],
    ["TERMINAL", "TRTYPE", "ORDER", "AMOUNT", "CURRENCY", "ACTION", "RC", "RRN", "INT_REF", "TIMESTAMP", "NONCE"],
  ],
  // Reversal (the bank's reversal_rsa.php): TRTYPE 22, signed over these fields in this order.
  reversalSignFields: ["AMOUNT", "CURRENCY", "TERMINAL", "TRTYPE", "ORDER", "RRN", "INT_REF"],
  reversalTrtype: "22",
  trtype: "1", // 1 = authorisation and checkout (purchase)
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
    merchName: asciiOnly(String(env.AZERICARD_MERCH_NAME || "JobMatch").trim() || "JobMatch"),
    merchUrl: String(env.AZERICARD_MERCH_URL || "https://jobmatch.az").trim(),
    privateKeyPem,
    bankPublicKeyPem,
  };
}
// The bank wants the description (and the merchant name) in Latin letters only: Azerbaijani letters are written with their plain Latin look.
const LATIN: Record<string, string> = { "ə": "e", "Ə": "E", "ı": "i", "İ": "I", "ö": "o", "Ö": "O", "ü": "u", "Ü": "U", "ç": "c", "Ç": "C", "ş": "s", "Ş": "S", "ğ": "g", "Ğ": "G" };
export const asciiOnly = (t: string) => t.replace(/[əƏıİöÖüÜçÇşŞğĞ]/g, (c) => LATIN[c]).replace(/[^\x20-\x7e]/g, "").replace(/\s+/g, " ").trim();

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

// The string to sign: for each field in the given order, the length of the value and the value (the bank's samples: strlen($x).$x).
// For an EMPTY value the bank's samples show nothing (their fields are never empty); `emptyAs` picks how it is written: "0" (length only) or "-".
export function signString(fields: readonly string[], values: Record<string, string | undefined>, emptyAs: "0" | "-" = "-") {
  return fields.map((name) => {
    const v = String(values[name] ?? "");
    return v.length ? `${v.length}${v}` : emptyAs;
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
// The bank's ORDER is a number (the samples use 6 and 14 digits); the site's order id is a UUID, so the bank gets this number and the site
// finds the order by it. 16 digits: the UTC second plus two random digits.
export function bankOrderNumber(now = new Date()) {
  const rnd = crypto.getRandomValues(new Uint32Array(1))[0] % 100;
  return `${azericardTimestamp(now)}${String(rnd).padStart(2, "0")}`;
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
    DESC: asciiOnly(input.description).slice(0, 50) || "JobMatch",
    MERCH_NAME: cfg.merchName.slice(0, 50),
    MERCH_URL: cfg.merchUrl,
    TERMINAL: cfg.terminal,
    EMAIL: input.email || "info@digilabs.az",
    TRTYPE: spec.trtype,
    COUNTRY: spec.country,
    MERCH_GMT: spec.merchGmt,
    TIMESTAMP: azericardTimestamp(at),
    NONCE: nonce(),
    BACKREF: input.backref,
    LANG: (input.lang || "az").toUpperCase(),
    M_INFO: "", // 3-D Secure browser data: filled in by the page in the buyer's browser (see autoPostPage); not part of the signature
  };
  fields.P_SIGN = await signHex(cfg.privateKeyPem, signString(spec.requestSignFields, fields));
  return { action: cfg.gatewayUrl, fields };
}

// Reversal of a paid order: a form with TRTYPE 22 posted to the same gateway address (the bank's reversal_rsa.php). It needs the bank's
// ORDER, the amount of the payment and the RRN and INT_REF that came with the payment's callback.
export async function buildReversal(
  cfg: AzericardConfig,
  input: { order: string; amountCents: number; currency: string; rrn: string; intRef: string },
  at = new Date(),
  spec: AzericardSpec = AZERICARD_SPEC,
): Promise<AzericardForm> {
  const fields: Record<string, string> = {
    AMOUNT: azericardAmount(input.amountCents),
    CURRENCY: input.currency,
    ORDER: input.order,
    RRN: input.rrn,
    INT_REF: input.intRef,
    TERMINAL: cfg.terminal,
    TRTYPE: spec.reversalTrtype,
    TIMESTAMP: azericardTimestamp(at),
    NONCE: nonce(),
  };
  fields.P_SIGN = await signHex(cfg.privateKeyPem, signString(spec.reversalSignFields, fields));
  return { action: cfg.gatewayUrl, fields };
}

// A page that posts the form to the bank at once (the browser must POST: the bank does not take GET). Before it posts it fills M_INFO
// (base64 of a small JSON with the screen size and the time zone, as in the bank's sample): 3-D Secure 2 asks the browser for these.
const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] as string);
export function autoPostPage(form: AzericardForm) {
  const inputs = Object.entries(form.fields).map(([k, v]) => `<input type="hidden" name="${esc(k)}" value="${esc(v)}">`).join("");
  return `<!doctype html><html lang="az"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Bank səhifəsinə keçid</title>
<style>body{font-family:system-ui,sans-serif;background:#f3f6f4;margin:0;display:grid;place-items:center;min-height:100vh;color:#17332b}</style></head><body>
<form id="f" method="post" action="${esc(form.action)}">${inputs}<noscript><button type="submit">Bank səhifəsinə keç</button></noscript></form>
<p>Təhlükəsiz bank ödəniş səhifəsinə yönləndirilirsiniz…</p>
<script>try{var m={browserScreenHeight:String(screen.height),browserScreenWidth:String(screen.width),browserTZ:String(new Date().getTimezoneOffset())};document.getElementsByName("M_INFO")[0].value=btoa(JSON.stringify(m))}catch(e){}document.getElementById("f").submit()</script></body></html>`;
}

// ---- Callback ----
export type AzericardCallback = { ok: boolean; order: string; paid: boolean; amount: string; terminal: string; rrn: string; intRef: string; error: string; matched: number };
// Field names the bank sent (never the values of the card) for the log when a callback could not be checked.
export const describeParams = (params: Record<string, string>) => Object.keys(params).filter((k) => k !== "P_SIGN").join(",");
export async function verifyCallback(cfg: AzericardConfig, params: Record<string, string>, spec: AzericardSpec = AZERICARD_SPEC): Promise<AzericardCallback> {
  const bad = (error: string): AzericardCallback => ({ ok: false, order: String(params.ORDER || ""), paid: false, amount: "", terminal: "", rrn: "", intRef: "", error, matched: -1 });
  if (!params.P_SIGN) return bad("İmza yoxdur.");
  let matched = -1;
  try {
    outer: for (let i = 0; i < spec.callbackSignCandidates.length; i++) {
      // Every candidate carries the order, the amount, the terminal and the result (ACTION/RC), so a signature over some other message
      // of the bank cannot be reused for this order.
      for (const emptyAs of ["-", "0"] as const) {
        if (await verifyHex(cfg.bankPublicKeyPem, signString(spec.callbackSignCandidates[i], params, emptyAs), params.P_SIGN)) { matched = i; break outer; }
      }
    }
  } catch {
    return bad("Bankın açarı oxunmadı.");
  }
  if (matched < 0) return bad("Bankın imzası yoxlanılmadı.");
  if (params.TERMINAL !== cfg.terminal) return bad("Terminal uyğun gəlmir.");
  const paid = params.ACTION === spec.paidAction && params.RC === spec.paidRc;
  return { ok: true, order: String(params.ORDER || ""), paid, amount: String(params.AMOUNT || ""), terminal: params.TERMINAL, rrn: String(params.RRN || ""), intRef: String(params.INT_REF || ""), error: paid ? "" : "Bank ödənişi qəbul etmədi.", matched };
}
