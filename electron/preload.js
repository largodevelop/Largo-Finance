"use strict";

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("largo", {
  load: () => ipcRenderer.invoke("data:load"),
  save: (data) => ipcRenderer.invoke("data:save", data),
  version: () => ipcRenderer.invoke("app:version"),
  rentbotLast: () => ipcRenderer.invoke("rentbot:last"),
  rentbotRefresh: () => ipcRenderer.invoke("rentbot:refresh"),
  onRentbot(cb) {
    ipcRenderer.on("rentbot:changed", (_e, result) => cb(result));
  },
  backupExport: (data) => ipcRenderer.invoke("backup:export", data),
  statementOpen: () => ipcRenderer.invoke("statement:open"),
  backupImport: () => ipcRenderer.invoke("backup:import"),
  notifyCheck: () => ipcRenderer.invoke("notify:check"),
  notifyTest: () => ipcRenderer.invoke("notify:test"),
  onNotifyOpen(cb) {
    ipcRenderer.on("notify:open", (_e, date) => cb(date));
  },
  minimize: () => ipcRenderer.invoke("window:minimize"),
  maximize: () => ipcRenderer.invoke("window:maximize"),
  close: () => ipcRenderer.invoke("window:close"),
  onMaximized(cb) {
    ipcRenderer.on("window:maximized", (_e, value) => cb(value));
  },
  getUpdate: () => ipcRenderer.invoke("update:status"),
  installUpdate: () => ipcRenderer.invoke("update:install"),
  onUpdateChanged(cb) {
    ipcRenderer.on("update:changed", (_e, state) => cb(state));
  },
});
