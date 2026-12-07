"use strict";

const assert = require("assert");
const R = require("../electron/remind.js");

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed += 1;
  } catch (error) {
    console.error(`FAIL ${name}\n  ${error.message}`);
    process.exitCode = 1;
  }
}

const at = (iso, time = "12:00") => new Date(`${iso}T${time}:00`);
const base = (extra = {}) => ({
  accounts: [{ id: "a", name: "Карта", balance: 20000 }],
  bills: [{ id: "flat", name: "Аренда", amount: 15000, day: 14 }],
  settings: { rentbotDaily: 0, rentbotFactor: 0.8, livingInForecast: false },
  ...extra,
});

test("за 7 дней — напоминание, повторно не приходит", () => {
  const items = R.due(base(), at("2026-12-07"));
  assert.strictEqual(items.length, 1);
  assert.match(items[0].title, /Аренда: платёж через 7 дней/);
  assert.match(items[0].body, /15\s000 ₽ до 14\.12/);
  const sent = { [items[0].id]: Date.now() };
  assert.strictEqual(R.due(base(), at("2026-12-08"), sent).length, 0, "на 6-й день та же отметка «7»");
});

test("пропущенная отметка догоняется", () => {
  const items = R.due(base(), at("2026-12-12"));
  assert.strictEqual(items.length, 1);
  assert.match(items[0].id, /:3$/);
  assert.match(items[0].title, /через 2 дня/);
});

test("в день платежа и завтра", () => {
  assert.match(R.due(base(), at("2026-12-13"))[0].title, /завтра/);
  assert.match(R.due(base(), at("2026-12-14"))[0].title, /сегодня/);
});

test("оплаченный платёж не напоминается", () => {
  const data = base({ paid: { "bill:flat:2026-12-14": "2026-12-10" } });
  assert.strictEqual(R.due(data, at("2026-12-13")).filter((i) => i.id.startsWith("pay:")).length, 0);
});

test("нехватка денег: в тексте сколько и сколько в день, плюс отдельное предупреждение", () => {
  const data = base({ accounts: [{ id: "a", name: "Карта", balance: 5000 }] });
  const items = R.due(data, at("2026-12-09"));
  const pay = items.find((i) => i.id.startsWith("pay:"));
  assert.match(pay.body, /нужно ещё 10\s000 ₽, это 2\s000 ₽ в день/);
  const gap = items.find((i) => i.id.startsWith("gap:"));
  assert.match(gap.title, /К 14\.12 не хватит 10\s000 ₽/);
  assert.strictEqual(R.due(data, at("2026-12-09"), { [gap.id]: 1, [pay.id]: 1 }).length, 0);
});

test("прибыль Rent Bot из последнего ответа бота закрывает нехватку", () => {
  const data = base({
    accounts: [{ id: "a", name: "Карта", balance: 10000 }],
    rentbot: { at: 1, avgNet30: 2000, total30: {}, days: [], balance: null },
  });
  // 5 дней × 2000 × 0.8 = 8000 → 18 000 к 14-му, аренда 15 000 проходит
  const items = R.due(data, at("2026-12-09"));
  assert.ok(!items.some((i) => i.short), JSON.stringify(items));
});

test("Альфа: конец льготного периода — ещё и за 14 дней", () => {
  const data = base({ bills: [], cards: [{ id: "al", bank: "alfa", name: "Альфа", debt: 42000, grace: true, statementDay: 25, graceEnd: "2026-12-21" }] });
  data.settings.notifyGap = false;
  const items = R.due(data, at("2026-12-07"));
  assert.strictEqual(items.length, 1);
  assert.match(items[0].title, /Альфа: льготный период кончается через 14 дней/);
  assert.match(items[0].body, /Закрыть 40\s740 ₽ до 21\.12/);
  data.settings.notifyGrace = false;
  assert.strictEqual(R.due(data, at("2026-12-07")).length, 0);
});

test("тихие часы через полночь и днём", () => {
  const s = R.settingsOf({});
  assert.ok(R.inQuiet(at("2026-12-07", "23:30"), s));
  assert.ok(R.inQuiet(at("2026-12-07", "08:59"), s));
  assert.ok(!R.inQuiet(at("2026-12-07", "09:00"), s));
  assert.ok(R.inQuiet(at("2026-12-07", "14:00"), { quietOn: true, quietFrom: "13:00", quietTo: "15:00" }));
  assert.ok(!R.inQuiet(at("2026-12-07", "23:30"), { ...s, quietOn: false }));
});

test("больше двух сразу — одним сообщением", () => {
  const items = [1, 2, 3, 4].map((n) => ({ title: `П${n}`, body: "", date: `2026-12-1${n}` }));
  const out = R.bundle(items);
  assert.strictEqual(out.length, 1);
  assert.match(out[0].title, /4 напоминания/);
  assert.match(out[0].body, /П1\nП2\nП3\nи ещё 1/);
  assert.strictEqual(R.bundle(items.slice(0, 2)).length, 2);
});

test("старые отметки чистятся", () => {
  const now = at("2026-12-07");
  const out = R.prune({ old: now.getTime() - 100 * 86400000, fresh: now.getTime() - 86400000 }, now);
  assert.deepStrictEqual(Object.keys(out), ["fresh"]);
});

if (!process.exitCode) console.log(`${passed} tests passed`);
