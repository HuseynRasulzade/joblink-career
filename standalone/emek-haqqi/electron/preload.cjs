// The only thing the page may do outside itself: read and write its data file (through the main process).
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("appStore", {
  load: () => ipcRenderer.invoke("store:load"),
  save: (text) => ipcRenderer.invoke("store:save", text),
  info: () => ipcRenderer.invoke("store:info"),
});
contextBridge.exposeInMainWorld("appUpdate", {
  info: () => ipcRenderer.invoke("update:info"),
  check: () => ipcRenderer.invoke("update:check"),
  install: () => ipcRenderer.invoke("update:install"),
  fromFile: () => ipcRenderer.invoke("update:file"),
  setUrl: (url) => ipcRenderer.invoke("update:setUrl", url),
});
