"use strict";

// Какие напоминания пора показать. Чистые функции: данные и время на входе, список на выходе.
// Главный процесс решает, когда звать due() и что уже было показано (sent).
const F = require("../public/forecast.js");
const D = require("../public/debts.js");

const DEFAULTS = { remindDays: [7, 3, 1], quietOn: true, quietFrom: "23:00", quietTo: "09:00", notifyGap: true, notifyGrace: true, autostart: true };
const GRACE_EXTRA = 14; // о конце льготного периода — ещё и за две недели

const nf = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 0 });
const rub = (v) => `${nf.format(Math.round(Number(v) || 0))} ₽`;
const dm = (key) => `${key.slice(8, 10)}.${key.slice(5, 7)}`;
function plural(n, one, few, many) {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b > 1 && b < 5) return few;
  if (b === 1) return one;
  return many;
}
const inDays = (d) => (d === 0 ? "сегодня" : d === 1 ? "завтра" : `через ${d} ${plural(d, "день", "дня", "дней")}`);

function settingsOf(data) {
  const s = Object.assign({}, DEFAULTS, (data && data.settings) || {});
  s.remindDays = (Array.isArray(s.remindDays) ? s.remindDays : DEFAULTS.remindDays).map(Number).filter((d) => d > 0 && d <= 60);
  return s;
}

function minutes(hhmm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ""));
  return m ? Math.min(23, Number(m[1])) * 60 + Math.min(59, Number(m[2])) : null;
}
function inQuiet(now, s) {
  if (!s.quietOn) return false;
  const from = minutes(s.quietFrom);
  const to = minutes(s.quietTo);
  if (from === null || to === null || from === to) return false;
  const t = now.getHours() * 60 + now.getMinutes();
  return from < to ? t >= from && t < to : t >= from || t < to;
}

// Отметка — наименьший срок из настроек, не меньше оставшихся дней. Если ПК был выключен в день «за 3 дня»,
// напоминание придёт позже с той же отметкой, а не потеряется.
function markFor(daysLeft, marks) {
  return marks.filter((m) => m >= daysLeft).sort((a, b) => a - b)[0];
}

function due(raw, now, sent = {}) {
  const data = { ...raw, cards: ((raw && raw.cards) || []).map(D.migrateCard) }; // старые карты — как в окне
  const s = settingsOf(data);
  const today = F.toKey(now);
  const marks = [...new Set([0, ...s.remindDays])];
  const graceMarks = s.notifyGrace ? [...new Set([...marks, GRACE_EXTRA])] : marks;
  const horizon = Math.max(60, ...graceMarks) + 1;
  const fc = F.forecast(F.prepare(data, today), today, horizon);
  const out = [];
  const add = (item) => {
    if (!sent[item.id]) out.push(item);
  };

  for (const e of fc.events) {
    if (e.kind !== "out") continue;
    const d = F.daysBetween(today, e.date);
    const isGrace = e.source === "grace";
    const mark = markFor(d, isGrace ? graceMarks : marks);
    if (mark === undefined || d < 0) continue;
    const short = e.after < 0 ? -e.after : 0;
    let body = `${e.estimate ? "Примерно " : ""}${rub(e.amount)} до ${dm(e.date)}.`;
    if (isGrace) body = `Закрыть ${rub(e.amount)} до ${dm(e.date)}, иначе начнутся проценты.`;
    if (short) body += ` Денег не хватит: нужно ещё ${rub(short)}${d > 0 ? `, это ${rub(Math.ceil(short / d))} в день` : ""}.`;
    add({
      id: `pay:${e.key}:${mark}`,
      date: e.date,
      short: Boolean(short),
      title: isGrace ? `${e.name.replace(/, конец льготного периода$/, "")}: льготный период кончается ${inDays(d)}` : `${e.name}: платёж ${inDays(d)}`,
      body,
    });
  }

  const g = fc.firstGap;
  if (s.notifyGap && g && F.daysBetween(today, g.date) <= 30) {
    const rent = fc.rentDaily ? ` Rent Bot в прогнозе уже учтён: ${rub(fc.rentDaily)} в день.` : "";
    add({
      id: `gap:${g.event.key}`,
      date: g.date,
      short: true,
      title: `К ${dm(g.date)} не хватит ${rub(g.amount)}`,
      body: `На «${g.event.name}». Нужно ещё ${rub(g.perDay)} в день, ${g.days} ${plural(g.days, "день", "дня", "дней")}.${rent}`,
    });
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

// Несколько напоминаний разом (утро после тихих часов, первый запуск) — одним сообщением
function bundle(items) {
  if (items.length <= 2) return items.map((i) => ({ title: i.title, body: i.body, date: i.date }));
  const head = items.slice(0, 3).map((i) => i.title);
  const more = items.length - head.length;
  return [
    {
      title: `${items.length} ${plural(items.length, "напоминание", "напоминания", "напоминаний")} о платежах`,
      body: head.join("\n") + (more ? `\nи ещё ${more}` : ""),
      date: items[0].date,
    },
  ];
}

// Старые отметки не нужны: платёж прошёл
function prune(sent, now, keepDays = 90) {
  const edge = now.getTime() - keepDays * 86400000;
  const out = {};
  for (const [id, at] of Object.entries(sent || {})) if (Number(at) >= edge) out[id] = at;
  return out;
}

module.exports = { DEFAULTS, settingsOf, inQuiet, markFor, due, bundle, prune };
