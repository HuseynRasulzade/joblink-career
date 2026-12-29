// Kadr: the Kadr (HR) section of JobMatch as a separate desktop program.
// The window shows JobMatch's own pages, served by a local copy of the site that runs only on this computer.
const { app, BrowserWindow, shell, dialog } = require("electron");
const { spawn, spawnSync } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");

const PORT = 3470;
const BASE = `http://127.0.0.1:${PORT}`;
const EMAIL = "isveren@joblink.test";
let server = null;
let win = null;
let quitting = false;
let logFile = "";

if (!app.requestSingleInstanceLock()) app.quit();
app.on("second-instance", () => {
  if (win) {
    if (win.isMinimized()) win.restore();
    win.focus();
  }
});

const bundledServer = () => (app.isPackaged ? path.join(process.resourcesPath, "server") : path.resolve(__dirname, "..", ".."));

// A random password per installation (the site listens on this computer only); it is kept next to the data.
function password(dataDir) {
  const file = path.join(dataDir, "login.key");
  try {
    return fs.readFileSync(file, "utf8").trim();
  } catch {
    const value = crypto.randomBytes(18).toString("base64url");
    fs.writeFileSync(file, value, { mode: 0o600 });
    return value;
  }
}

// The site runs from a writable working copy (sources) that uses the program's node_modules through a link.
// The data (.wrangler) lives outside it, so a new version of the program keeps everything.
function prepareWork(dataDir) {
  const src = bundledServer();
  const work = path.join(dataDir, `work-${app.getVersion()}`);
  const stamp = path.join(work, ".ready");
  const state = path.join(dataDir, "state");
  fs.mkdirSync(state, { recursive: true });
  if (!fs.existsSync(stamp)) {
    fs.mkdirSync(work, { recursive: true });
    for (const name of fs.readdirSync(src)) {
      if (name === "node_modules" || name === ".wrangler" || name === ".git" || name === "standalone" || name === "release") continue;
      fs.cpSync(path.join(src, name), path.join(work, name), { recursive: true, force: true });
    }
    fs.writeFileSync(stamp, "ok");
  }
  const link = (target, at) => {
    try {
      fs.lstatSync(at);
    } catch {
      fs.symlinkSync(target, at, process.platform === "win32" ? "junction" : "dir");
    }
  };
  link(path.join(src, "node_modules"), path.join(work, "node_modules"));
  link(state, path.join(work, ".wrangler"));
  return work;
}

const ping = () =>
  new Promise((resolve) => {
    const req = http.get({ host: "127.0.0.1", port: PORT, path: "/", timeout: 2500 }, (res) => {
      res.resume();
      resolve(res.statusCode === 200);
    });
    req.on("error", () => resolve(false));
    req.on("timeout", () => {
      req.destroy();
      resolve(false);
    });
  });

function startServer(work, pass) {
  const out = fs.openSync(logFile, "w");
  server = spawn(process.execPath, ["local/run.mjs"], {
    cwd: work,
    detached: process.platform !== "win32",
    windowsHide: true,
    stdio: ["ignore", out, out],
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: "1", // the program's own runtime acts as Node.js
      NODE_OPTIONS: `--require "${path.join(__dirname, "node-fix.cjs").replace(/\\/g, "/")}"`,
      NEXT_PUBLIC_KADR_APP: "1",
      JOBLINK_NO_BROWSER: "1",
      JOBLINK_PASSWORD: pass,
      PORT: String(PORT),
    },
  });
  server.on("exit", () => {
    server = null;
    if (!quitting && win) showError();
  });
}

function stopServer() {
  if (!server || !server.pid) return;
  try {
    if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(server.pid), "/T", "/F"], { windowsHide: true });
    else process.kill(-server.pid, "SIGTERM");
  } catch {
    // already gone
  }
  server = null;
}

function showError() {
  let tail = "";
  try {
    tail = fs.readFileSync(logFile, "utf8").split("\n").slice(-25).join("\n");
  } catch {
    tail = "(jurnal tapılmadı)";
  }
  const esc = tail.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const html = `<meta charset="utf-8"><body style="font-family:Segoe UI,Arial;padding:28px"><h2>Kadr açıla bilmədi</h2><p>Bu mətni göndərin:</p><pre style="background:#f3f3f3;padding:14px;white-space:pre-wrap">${esc}</pre></body>`;
  if (win) win.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(html));
}

async function login(pass) {
  const result = await win.webContents.executeJavaScript(
    `fetch("/api/joblink/auth/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email:${JSON.stringify(EMAIL)},password:${JSON.stringify(pass)}})}).then(r=>r.status)`,
  );
  return result === 200;
}

async function boot() {
  const dataDir = path.join(app.getPath("userData"), "kadr-data");
  fs.mkdirSync(dataDir, { recursive: true });
  logFile = path.join(dataDir, "kadr.log");
  win = new BrowserWindow({ width: 1440, height: 920, minWidth: 980, minHeight: 640, title: "Kadr", autoHideMenuBar: true, backgroundColor: "#1b0f0b" });
  win.loadFile(path.join(__dirname, "loading.html"));
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith(BASE)) return { action: "allow" };
    shell.openExternal(url);
    return { action: "deny" };
  });
  win.on("closed", () => {
    win = null;
  });
  const pass = password(dataDir);
  if (!(await ping())) {
    try {
      startServer(prepareWork(dataDir), pass);
    } catch (error) {
      fs.writeFileSync(logFile, String(error && error.stack ? error.stack : error));
      showError();
      return;
    }
  }
  for (let i = 0; i < 240; i++) {
    if (!win) return;
    if (await ping()) break;
    await new Promise((r) => setTimeout(r, 2000));
    if (i === 239) return showError();
  }
  if (!win) return;
  await win.loadURL(`${BASE}/`);
  if (!(await login(pass))) {
    dialog.showErrorBox("Kadr", "Giriş alınmadı. Proqramı bağlayıb yenidən açın.");
    return;
  }
  await win.loadURL(`${BASE}/?app=kadr#hr-overview`);
}

app.whenReady().then(boot);
app.on("before-quit", () => {
  quitting = true;
  stopServer();
});
app.on("window-all-closed", () => app.quit());
