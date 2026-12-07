"use strict";

// Хранилище данных: один JSON-файл в папке пользователя, зашифрованный через safeStorage (Windows DPAPI).
// Запись: временный файл → замена; рядом копия прошлой версии (finance.bak).
const fs = require("fs");
const path = require("path");
const { app, safeStorage } = require("electron");

const FILE = "finance.dat";
const BACKUP = "finance.bak";
const HEADER = "LFv1:";

function dir() {
  return app.getPath("userData");
}

function encode(text) {
  if (safeStorage.isEncryptionAvailable()) return HEADER + safeStorage.encryptString(text).toString("base64");
  return "PLAIN:" + Buffer.from(text, "utf8").toString("base64");
}

function decode(raw) {
  const text = String(raw || "");
  if (text.startsWith(HEADER)) return safeStorage.decryptString(Buffer.from(text.slice(HEADER.length), "base64"));
  if (text.startsWith("PLAIN:")) return Buffer.from(text.slice(6), "base64").toString("utf8");
  throw new Error("Неизвестный формат файла данных.");
}

function readFile(name) {
  const file = path.join(dir(), name);
  if (!fs.existsSync(file)) return null;
  return JSON.parse(decode(fs.readFileSync(file, "utf8")));
}

function load() {
  try {
    const data = readFile(FILE);
    if (data) return { ok: true, data };
  } catch (error) {
    try {
      const data = readFile(BACKUP);
      if (data) return { ok: true, data, restored: true };
    } catch (_) {
      /* копия тоже не читается */
    }
    return { ok: false, error: String((error && error.message) || error) };
  }
  return { ok: true, data: null };
}

function save(data) {
  const target = path.join(dir(), FILE);
  const temp = `${target}.tmp`;
  fs.mkdirSync(dir(), { recursive: true });
  const body = encode(JSON.stringify(data));
  const fd = fs.openSync(temp, "w");
  try {
    fs.writeSync(fd, body);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  if (fs.existsSync(target)) fs.copyFileSync(target, path.join(dir(), BACKUP));
  fs.renameSync(temp, target);
  return { ok: true };
}

module.exports = { load, save };
