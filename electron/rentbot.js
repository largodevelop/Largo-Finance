"use strict";

// Связь с Largo Rent Bot на этом ПК: GET http://127.0.0.1:8765/api/finance/summary.
// Запрос идёт из главного процесса (не из окна): у него нет заголовков браузера, и Rent Bot его принимает.
const http = require("http");

const DEFAULT_PORT = 8765;
const EVERY_MS = 10 * 60 * 1000;

function fetchSummary(port = DEFAULT_PORT, days = 90) {
  return new Promise((resolve) => {
    const req = http.get({ host: "127.0.0.1", port, path: `/api/finance/summary?days=${days}`, headers: { Accept: "application/json" } }, (res) => {
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => {
        if (res.statusCode === 404) return resolve({ ok: false, error: "old", text: "Rent Bot или код на VPS ещё без /api/finance/summary." });
        if (res.statusCode !== 200) return resolve({ ok: false, error: "status", text: `Rent Bot ответил ${res.statusCode}.` });
        try {
          const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
          if (!body || !body.ok || !Array.isArray(body.days)) return resolve({ ok: false, error: "format", text: "Rent Bot прислал не то." });
          resolve({ ok: true, at: Date.now(), ...body });
        } catch (_) {
          resolve({ ok: false, error: "format", text: "Rent Bot прислал не то." });
        }
      });
    });
    req.setTimeout(15000, () => req.destroy(new Error("timeout")));
    req.on("error", () => resolve({ ok: false, error: "offline", text: "Rent Bot не запущен." }));
  });
}

function start(onResult, getPort = () => DEFAULT_PORT) {
  let timer = null;
  let busy = false;
  const tick = async () => {
    if (busy) return;
    busy = true;
    try {
      onResult(await fetchSummary(getPort()));
    } finally {
      busy = false;
    }
  };
  tick();
  timer = setInterval(tick, EVERY_MS);
  return { refresh: tick, stop: () => clearInterval(timer) };
}

module.exports = { fetchSummary, start, DEFAULT_PORT };
