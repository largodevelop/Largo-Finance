"use strict";

const { app, BrowserWindow, ipcMain, Tray, Menu, nativeImage, shell, dialog } = require("electron");
const path = require("path");
const fs = require("fs");
const store = require("./store");
const updater = require("./updater");
const rentbot = require("./rentbot");
const notifier = require("./notifier");
const { pdfLines } = require("./pdftext");

const APP_ID = "dev.largo.finance";
let mainWindow = null;
let tray = null;
let quitting = false;
let rentbotLast = null;
let rentbotLink = null;
let reminders = null;

const publicDir = () => path.join(__dirname, "..", "public");

function showWindow() {
  if (!mainWindow) return createWindow();
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

// ---- автообновление (как в Largo Accept) ----
let updateInfo = null;
let updating = false;

function broadcastUpdate(extra = {}) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (typeof extra.progress === "number") mainWindow.setProgressBar(extra.progress);
    else if (!updating || extra.error) mainWindow.setProgressBar(-1);
    mainWindow.webContents.send("update:changed", { available: Boolean(updateInfo), latest: updateInfo?.latest || "", updating, ...extra });
  }
  updateTrayMenu();
}

async function checkUpdates() {
  if (!app.isPackaged && !process.env.LARGO_UPDATE_API) return;
  if (updating) return;
  const info = await updater.checkForUpdate(app.getVersion());
  updateInfo = info.available ? info : null;
  broadcastUpdate();
}

async function installUpdate() {
  if (!updateInfo || updating) return { ok: false };
  updating = true;
  broadcastUpdate({ progress: 0 });
  try {
    const zip = await updater.download(updateInfo, (progress) => broadcastUpdate({ progress }));
    broadcastUpdate({ progress: 1 });
    await new Promise((resolve) => setTimeout(resolve, 1200));
    const exe = process.execPath;
    updater.applyAndRestart(zip, path.dirname(exe), exe, process.pid);
    quitting = true;
    app.quit();
    return { ok: true };
  } catch (error) {
    updating = false;
    broadcastUpdate({ error: String((error && error.message) || error) });
    return { ok: false, error: String((error && error.message) || error) };
  }
}

// ---- трей: приложение живёт в фоне, чтобы напоминать о платежах ----
function trayImage() {
  const ico = path.join(publicDir(), "icon.ico");
  if (!fs.existsSync(ico)) return nativeImage.createEmpty();
  return nativeImage.createFromPath(ico).resize({ width: 16, height: 16 });
}

function updateTrayMenu() {
  if (!tray) return;
  tray.setToolTip("Largo Finance");
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: "Открыть", click: () => showWindow() },
      ...(updateInfo ? [{ label: `Обновить до ${updateInfo.latest}`, click: () => installUpdate() }] : []),
      { type: "separator" },
      {
        label: "Выход",
        click: () => {
          quitting = true;
          app.quit();
        },
      },
    ])
  );
}

function createTray() {
  tray = new Tray(trayImage());
  tray.on("click", () => showWindow());
  updateTrayMenu();
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1380,
    height: 830,
    minWidth: 960,
    minHeight: 640,
    frame: false,
    backgroundColor: "#0b0c0a",
    show: false,
    title: "Largo Finance",
    icon: path.join(publicDir(), "icon.ico"),
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  mainWindow.loadFile(path.join(publicDir(), "index.html"));
  mainWindow.once("ready-to-show", () => {
    if (!process.argv.includes("--hidden")) mainWindow.show();
  });
  const sendMax = () => mainWindow && mainWindow.webContents.send("window:maximized", mainWindow.isMaximized());
  mainWindow.on("maximize", sendMax);
  mainWindow.on("unmaximize", sendMax);
  // Ссылки наружу — в браузере, не в окне приложения
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  mainWindow.webContents.on("will-navigate", (event) => event.preventDefault());
  // Крестик прячет окно в трей; выход — из меню трея
  mainWindow.on("close", (event) => {
    if (!quitting) {
      event.preventDefault();
      mainWindow.hide();
    }
  });
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

ipcMain.handle("data:load", () => store.load());
ipcMain.handle("data:save", (_e, data) => {
  try {
    const res = store.save(data);
    if (reminders) reminders.soonCheck();
    return res;
  } catch (error) {
    return { ok: false, error: String((error && error.message) || error) };
  }
});
ipcMain.handle("app:version", () => app.getVersion());
ipcMain.handle("rentbot:last", () => rentbotLast);
ipcMain.handle("rentbot:refresh", async () => {
  if (rentbotLink) await rentbotLink.refresh();
  return rentbotLast;
});
// Копия данных в файл и обратно. Файл не зашифрован: его можно перенести на другой компьютер.
ipcMain.handle("backup:export", async (_e, data) => {
  const stamp = new Date().toISOString().slice(0, 10);
  const res = await dialog.showSaveDialog(mainWindow, {
    title: "Сохранить копию данных",
    defaultPath: path.join(app.getPath("documents"), `largo-finance-${stamp}.json`),
    filters: [{ name: "Largo Finance", extensions: ["json"] }],
  });
  if (res.canceled || !res.filePath) return { ok: false, canceled: true };
  try {
    fs.writeFileSync(res.filePath, JSON.stringify({ app: "Largo Finance", version: app.getVersion(), exportedAt: new Date().toISOString(), data }, null, 1), "utf8");
    return { ok: true, path: res.filePath };
  } catch (error) {
    return { ok: false, error: String((error && error.message) || error) };
  }
});
// Выписка банка: выбрать PDF и отдать окну строки текста (разбирает окно)
ipcMain.handle("statement:open", async () => {
  const res = await dialog.showOpenDialog(mainWindow, { title: "Выписка банка", properties: ["openFile"], filters: [{ name: "Выписка PDF", extensions: ["pdf"] }] });
  if (res.canceled || !res.filePaths[0]) return { ok: false, canceled: true };
  try {
    return { ok: true, lines: await pdfLines(res.filePaths[0]) };
  } catch (error) {
    return { ok: false, error: "PDF не читается." };
  }
});
ipcMain.handle("backup:import", async () => {
  const res = await dialog.showOpenDialog(mainWindow, { title: "Загрузить копию данных", properties: ["openFile"], filters: [{ name: "Largo Finance", extensions: ["json"] }] });
  if (res.canceled || !res.filePaths[0]) return { ok: false, canceled: true };
  try {
    const raw = JSON.parse(fs.readFileSync(res.filePaths[0], "utf8"));
    const data = raw && raw.app === "Largo Finance" ? raw.data : null;
    if (!data || typeof data !== "object" || !Array.isArray(data.accounts)) return { ok: false, error: "Это не копия Largo Finance." };
    return { ok: true, data };
  } catch (_) {
    return { ok: false, error: "Файл не читается." };
  }
});
ipcMain.handle("notify:check", () => (reminders ? reminders.check(true) : { ok: false, count: 0 }));
ipcMain.handle("notify:test", () => (reminders ? reminders.test() : { ok: false }));
ipcMain.handle("window:minimize", () => mainWindow?.minimize());
ipcMain.handle("window:maximize", () => {
  if (!mainWindow) return false;
  if (mainWindow.isMaximized()) mainWindow.unmaximize();
  else mainWindow.maximize();
  return mainWindow.isMaximized();
});
ipcMain.handle("window:close", () => mainWindow?.close());
ipcMain.handle("update:status", () => ({ available: Boolean(updateInfo), latest: updateInfo?.latest || "", updating }));
ipcMain.handle("update:install", () => installUpdate());

app.setAppUserModelId(APP_ID);

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => showWindow());
  app.whenReady().then(() => {
    createWindow();
    createTray();
    notifier.ensureStartMenuShortcut(APP_ID);
    reminders = notifier.create({
      iconPath: path.join(publicDir(), "brand.png"),
      onOpen: (date) => {
        showWindow();
        const send = () => mainWindow && mainWindow.webContents.send("notify:open", date);
        if (mainWindow && mainWindow.webContents.isLoading()) mainWindow.webContents.once("did-finish-load", send);
        else send();
      },
    });
    reminders.start();
    rentbotLink = rentbot.start((result) => {
      rentbotLast = result;
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send("rentbot:changed", result);
    });
    setTimeout(() => checkUpdates(), 5000);
    setInterval(() => checkUpdates(), 30 * 60 * 1000);
  });
  app.on("before-quit", () => {
    quitting = true;
  });
  app.on("window-all-closed", () => {
    /* остаёмся в трее */
  });
}
