// Updates of the program's own pages without reinstalling: a small bundle (one JSON file, about 1 MB) is downloaded
// from the address in latest.json, checked against its SHA-256 and unpacked into the user's folder. The shell
// (Electron itself) stays as installed; a bundle that needs a newer shell says so and is refused.
const { app, net, dialog } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const crypto = require("node:crypto");

const DEFAULT_URL = "https://jobmatch.az/kadr-update/latest.json";
const SHELL_API = 1; // raised when main.cjs / preload.cjs change in a way old bundles cannot use
const root = () => path.join(app.getPath("userData"), "updates");
const configFile = () => path.join(root(), "config.json");
const currentFile = () => path.join(root(), "current.json");
const bundledVersion = () => app.getVersion();

const cmp = (a, b) => {
  const x = String(a).split(".").map(Number);
  const y = String(b).split(".").map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0) ? 1 : -1;
  return 0;
};
const readJson = (file) => { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return null; } };

// The folder of pages to show: the newest installed update that is newer than the bundled pages, otherwise the bundled ones.
function activeContent() {
  const cur = readJson(currentFile());
  const dir = cur && /^\d+\.\d+\.\d+$/.test(cur.version) ? path.join(root(), cur.version) : "";
  if (dir && cmp(cur.version, bundledVersion()) > 0 && fs.existsSync(path.join(dir, "index.html"))) return { version: cur.version, dir };
  return { version: bundledVersion(), dir: path.join(__dirname, "..", "dist") };
}
const getUrl = () => (readJson(configFile())?.url || DEFAULT_URL);
function setUrl(url) {
  const clean = String(url || "").trim();
  if (clean && !/^https:\/\/[^\s]+\.json(\?.*)?$/i.test(clean)) return { ok: false, error: "Ünvan https:// ilə başlamalı və .json faylına işarə etməlidir." };
  fs.mkdirSync(root(), { recursive: true });
  fs.writeFileSync(configFile(), JSON.stringify({ url: clean }));
  return { ok: true };
}

async function getText(url, limit) {
  const res = await net.fetch(url, { headers: { "cache-control": "no-cache" } });
  if (!res.ok) throw new Error(`Server cavab verdi: ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > limit) throw new Error("Fayl gözlənildiyindən böyükdür.");
  return buf;
}

async function check() {
  try {
    const manifest = JSON.parse((await getText(getUrl(), 100_000)).toString("utf8"));
    if (!/^\d+\.\d+\.\d+$/.test(manifest.version || "")) throw new Error("latest.json düzgün deyil.");
    const here = activeContent().version;
    if (cmp(manifest.version, here) <= 0) return { available: false, version: here };
    if ((manifest.shellApi || 1) > SHELL_API) return { available: false, version: here, error: `Yeni versiya (${manifest.version}) proqramın yenidən quraşdırılmasını tələb edir. Yeni qurulum faylını alın.` };
    return { available: true, version: manifest.version, notes: String(manifest.notes || ""), current: here };
  } catch (e) {
    return { available: false, error: `Yenilik yoxlanmadı: ${e.message || e}` };
  }
}

const ALLOWED = /\.(html|js|css|svg|png|ico|woff2?|json|map|txt)$/i;
function unpack(bundle, target) {
  if (!bundle || typeof bundle.files !== "object" || !/^\d+\.\d+\.\d+$/.test(bundle.version || "")) throw new Error("Yenilik faylı düzgün deyil.");
  if ((bundle.shellApi || 1) > SHELL_API) throw new Error("Bu versiya proqramın yenidən quraşdırılmasını tələb edir.");
  const names = Object.keys(bundle.files);
  if (!names.includes("index.html")) throw new Error("Yenilik faylında index.html yoxdur.");
  let total = 0;
  const temp = `${target}.tmp`;
  fs.rmSync(temp, { recursive: true, force: true });
  for (const name of names) {
    if (!/^[A-Za-z0-9._\-/]+$/.test(name) || name.includes("..") || name.startsWith("/") || !ALLOWED.test(name)) throw new Error(`Yenilik faylında icazəsiz ad: ${name}`);
    const data = Buffer.from(String(bundle.files[name]), "base64");
    total += data.length;
    if (total > 40_000_000) throw new Error("Yenilik faylı çox böyükdür.");
    const out = path.join(temp, name);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, data);
  }
  fs.rmSync(target, { recursive: true, force: true });
  fs.renameSync(temp, target);
}
function activate(version) {
  fs.writeFileSync(currentFile(), JSON.stringify({ version }));
  // Keep the two newest installed updates, remove the rest.
  const old = fs.readdirSync(root()).filter((n) => /^\d+\.\d+\.\d+$/.test(n)).sort(cmp).slice(0, -2);
  for (const n of old) fs.rmSync(path.join(root(), n), { recursive: true, force: true });
}

async function install() {
  try {
    const manifestUrl = getUrl();
    const manifest = JSON.parse((await getText(manifestUrl, 100_000)).toString("utf8"));
    const url = new URL(manifest.url, manifestUrl).toString();
    if (!url.startsWith("https://") && !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(url)) throw new Error("Yükləmə ünvanı https olmalıdır.");
    const raw = await getText(url, 60_000_000);
    const sum = crypto.createHash("sha256").update(raw).digest("hex");
    if (!manifest.sha256 || sum !== String(manifest.sha256).toLowerCase()) throw new Error("Yüklənən faylın yoxlama cəmi uyğun gəlmir (fayl zədələnib və ya dəyişdirilib).");
    const bundle = JSON.parse(raw.toString("utf8"));
    if (bundle.version !== manifest.version) throw new Error("Faylın versiyası latest.json ilə uyğun gəlmir.");
    fs.mkdirSync(root(), { recursive: true });
    unpack(bundle, path.join(root(), bundle.version));
    activate(bundle.version);
    return { ok: true, version: bundle.version };
  } catch (e) {
    return { ok: false, error: `Yenilənmədi: ${e.message || e}` };
  }
}

// An update file given by hand (no network): the same bundle, without the checksum from the server.
async function installFile(win) {
  const pick = await dialog.showOpenDialog(win, { title: "Yenilik faylını seçin", properties: ["openFile"], filters: [{ name: "Kadr yeniliyi", extensions: ["json"] }] });
  if (pick.canceled || !pick.filePaths[0]) return { ok: false, error: "" };
  try {
    const bundle = JSON.parse(fs.readFileSync(pick.filePaths[0], "utf8"));
    if (cmp(bundle.version, activeContent().version) <= 0) return { ok: false, error: `Bu fayl (${bundle.version}) hazırkı versiyadan (${activeContent().version}) yeni deyil.` };
    fs.mkdirSync(root(), { recursive: true });
    unpack(bundle, path.join(root(), bundle.version));
    activate(bundle.version);
    return { ok: true, version: bundle.version };
  } catch (e) {
    return { ok: false, error: `Yenilənmədi: ${e.message || e}` };
  }
}

module.exports = { activeContent, check, install, installFile, getUrl, setUrl, DEFAULT_URL, shellVersion: bundledVersion };
