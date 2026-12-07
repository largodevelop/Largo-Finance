"use strict";

// Уведомления Windows о платежах. Проверка: через 20 с после запуска, раз в час, после сна и разблокировки,
// после сохранения данных. Что уже показано — в notified.json (без сумм и названий, только ключи).
const { app, Notification, powerMonitor, shell } = require("electron");
const path = require("path");
const fs = require("fs");
const store = require("./store");
const R = require("./remind");

const HOUR = 60 * 60 * 1000;
const sentFile = () => path.join(app.getPath("userData"), "notified.json");
const alive = new Set(); // держим ссылки, иначе клик по уведомлению теряется после сборки мусора

function readSent() {
  try {
    return JSON.parse(fs.readFileSync(sentFile(), "utf8")) || {};
  } catch (_) {
    return {};
  }
}
function writeSent(sent) {
  const tmp = `${sentFile()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(sent));
  fs.renameSync(tmp, sentFile());
}

function create({ iconPath, onOpen }) {
  let timer = null;
  let soon = null;

  function show({ title, body, date }) {
    if (!Notification.isSupported()) return;
    const note = new Notification({ title, body, icon: iconPath, timeoutType: "default" });
    alive.add(note);
    const done = () => alive.delete(note);
    note.on("click", () => {
      done();
      onOpen(date || null);
    });
    note.on("close", done);
    note.on("failed", done);
    note.show();
  }

  // force: «Проверить сейчас» из настроек — без тихих часов
  function check(force = false) {
    const res = store.load();
    if (!res || !res.ok || !res.data) return { ok: false, count: 0 };
    const data = res.data;
    const s = R.settingsOf(data);
    applyAutostart(s.autostart);
    const now = new Date();
    if (!force && R.inQuiet(now, s)) return { ok: true, count: 0, quiet: true };
    const sent = R.prune(readSent(), now);
    const items = R.due(data, now, sent);
    if (items.length) {
      for (const n of R.bundle(items)) show(n);
      for (const i of items) sent[i.id] = now.getTime();
    }
    writeSent(sent);
    return { ok: true, count: items.length };
  }

  function safeCheck(force) {
    try {
      return check(force);
    } catch (error) {
      return { ok: false, count: 0, error: String((error && error.message) || error) };
    }
  }

  // После правки данных (новый платёж, другая дата) — проверить чуть позже, когда пользователь закончит
  function soonCheck(ms = 15000) {
    clearTimeout(soon);
    soon = setTimeout(() => safeCheck(false), ms);
  }

  function start() {
    soonCheck(20000);
    timer = setInterval(() => safeCheck(false), HOUR);
    powerMonitor.on("resume", () => soonCheck(30000));
    powerMonitor.on("unlock-screen", () => soonCheck(30000));
  }

  function test() {
    show({ title: "Largo Finance", body: "Так будут выглядеть напоминания о платежах.", date: null });
    return { ok: Notification.isSupported() };
  }

  return { start, check: safeCheck, soonCheck, test, stop: () => clearInterval(timer) };
}

// Автозапуск с Windows: свёрнутым в трей. Только у установленной сборки, не у npm start.
function applyAutostart(on) {
  if (!app.isPackaged) return;
  const want = Boolean(on);
  const now = app.getLoginItemSettings({ path: process.execPath, args: ["--hidden"] }).openAtLogin;
  if (now !== want) app.setLoginItemSettings({ openAtLogin: want, path: process.execPath, args: ["--hidden"] });
}

// Windows показывает уведомления от имени ярлыка в «Пуске» с тем же AppUserModelID
function ensureStartMenuShortcut(appId) {
  if (!app.isPackaged || process.platform !== "win32") return;
  const lnk = path.join(app.getPath("appData"), "Microsoft", "Windows", "Start Menu", "Programs", "Largo Finance.lnk");
  const opts = { target: process.execPath, appUserModelId: appId, icon: process.execPath, iconIndex: 0, description: "Largo Finance" };
  try {
    const cur = fs.existsSync(lnk) ? shell.readShortcutLink(lnk) : null;
    if (!cur || cur.target !== opts.target || cur.appUserModelId !== appId) shell.writeShortcutLink(lnk, cur ? "replace" : "create", opts);
  } catch (_) {
    /* без ярлыка уведомления всё равно приходят, только с другим именем */
  }
}

module.exports = { create, ensureStartMenuShortcut, applyAutostart };
