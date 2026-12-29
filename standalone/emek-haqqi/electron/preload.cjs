// The only thing the page may do outside itself: read and write its data file (through the main process).
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("appStore", {
  load: () => ipcRenderer.invoke("store:load"),
  save: (text) => ipcRenderer.invoke("store:save", text),
  info: () => ipcRenderer.invoke("store:info"),
});
