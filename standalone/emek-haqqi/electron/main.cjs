// Desktop shell: opens the built page (dist/index.html) in a window. No server, no network access: the calculators run in the window.
const { app, BrowserWindow, Menu, shell, ipcMain } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const updater = require("./updater.cjs");

// The data lives in one JSON file of the user's own folder; once a day a copy goes to backups/ (the last 14 are kept).
const dataFile = () => path.join(app.getPath("userData"), "data.json");
const backupDir = () => path.join(app.getPath("userData"), "backups");
function dailyBackup() {
  try {
    if (!fs.existsSync(dataFile())) return;
    fs.mkdirSync(backupDir(), { recursive: true });
    const target = path.join(backupDir(), `data-${new Date().toISOString().slice(0, 10)}.json`);
    if (!fs.existsSync(target)) fs.copyFileSync(dataFile(), target);
    const old = fs.readdirSync(backupDir()).filter((f) => /^data-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort().slice(0, -14);
    for (const f of old) fs.unlinkSync(path.join(backupDir(), f));
  } catch {
    // A failed backup must not stop the program.
  }
}
ipcMain.handle("store:load", () => {
  try {
    return fs.existsSync(dataFile()) ? fs.readFileSync(dataFile(), "utf8") : null;
  } catch {
    return null;
  }
});
ipcMain.handle("store:save", (_event, text) => {
  if (typeof text !== "string" || text.length > 50_000_000) return false;
  fs.mkdirSync(path.dirname(dataFile()), { recursive: true });
  // Write to a temporary file and rename it: a crash in the middle never leaves a half-written data file.
  const temp = `${dataFile()}.tmp`;
  fs.writeFileSync(temp, text, "utf8");
  fs.renameSync(temp, dataFile());
  return true;
});
const mainWindow = () => BrowserWindow.getAllWindows()[0];
const reloadContent = () => mainWindow()?.loadFile(path.join(updater.activeContent().dir, "index.html"));
ipcMain.handle("update:info", () => ({ shell: app.getVersion(), content: updater.activeContent().version, url: updater.getUrl(), defaultUrl: updater.DEFAULT_URL }));
ipcMain.handle("update:check", () => updater.check());
ipcMain.handle("update:install", async () => { const r = await updater.install(); if (r.ok) setTimeout(reloadContent, 300); return r; });
ipcMain.handle("update:file", async () => { const r = await updater.installFile(mainWindow()); if (r.ok) setTimeout(reloadContent, 300); return r; });
ipcMain.handle("update:setUrl", (_e, url) => updater.setUrl(url));
ipcMain.handle("store:info", () => ({ path: dataFile(), backups: backupDir() }));

function createWindow() {
  const win = new BrowserWindow({
    width: 1180,
    height: 820,
    minWidth: 760,
    minHeight: 560,
    title: "Kadr və əmək haqqı",
    backgroundColor: "#f4f6f5",
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, preload: path.join(__dirname, "preload.cjs") },
  });
  win.loadFile(path.join(updater.activeContent().dir, "index.html"));
  // Links to the outside open in the browser; the window itself stays on the app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (event, url) => {
    if (!url.startsWith("file:")) { event.preventDefault(); if (/^https?:/i.test(url)) shell.openExternal(url); }
  });
}

app.whenReady().then(() => {
  dailyBackup();
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(process.platform === "darwin" ? [{ role: "appMenu" }] : []),
    { role: "editMenu" },
    { label: "Görünüş", submenu: [{ role: "reload" }, { role: "togglefullscreen" }, { role: "zoomIn" }, { role: "zoomOut" }, { role: "resetZoom" }] },
    { role: "windowMenu" },
  ]));
  createWindow();
  app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
