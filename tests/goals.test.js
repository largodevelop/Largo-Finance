"use strict";

const assert = require("assert");
const G = require("../public/goals.js");
const F = require("../public/forecast.js");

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

const today = "2026-12-07";
const base = () => ({
  accounts: [
    { id: "c", kind: "card", balance: 20000 },
    { id: "s", kind: "savings", balance: 50000 },
  ],
  incomes: [{ amount: 65000, day: 10 }],
  bills: [{ amount: 25000, day: 14 }],
  cards: [{ id: "t", bank: "tbank", debt: 10000, statementDay: 5 }], // минимум 800
  goals: [],
  settings: { cushionMonths: 6, payoffMonths: 12 },
});

test("подушка: 6 месяцев обязательного — аренда и минимумы", () => {
  const c = G.cushion(base());
  assert.strictEqual(c.monthly.total, 25000 + 800);
  assert.strictEqual(c.target, 25800 * 6);
  assert.strictEqual(c.saved, 50000);
  assert.strictEqual(Math.round(c.covers * 10) / 10, 1.9);
});

test("отложенное на цели не входит в подушку", () => {
  const data = base();
  data.goals = [{ id: "g", name: "Ноутбук", target: 90000, saved: 30000 }];
  assert.strictEqual(G.cushion(data).saved, 20000);
  data.goals[0].saved = 70000;
  assert.strictEqual(G.cushion(data).saved, 0);
  assert.ok(G.cushion(data).short, "на целях больше, чем на счетах");
});

test("своя сумма подушки", () => {
  const data = base();
  data.settings.cushionMode = "custom";
  data.settings.cushionAmount = 100000;
  assert.strictEqual(G.cushion(data).target, 100000);
});

test("цель со сроком: сколько в месяц", () => {
  const st = G.goalStatus({ target: 90000, saved: 30000, by: "2027-06-07" }, today);
  assert.strictEqual(st.months, 6);
  assert.strictEqual(st.perMonth, 10000);
  assert.strictEqual(st.pct, 33);
  assert.ok(G.goalStatus({ target: 1000, saved: 0, by: "2026-12-01" }, today).late);
});

test("накопления не считаются свободными деньгами в прогнозе", () => {
  const f = F.forecast(F.prepare(base()), today, 10);
  assert.strictEqual(f.start, 20000);
});

test("план накоплений: цели со сроком первыми, дальше подушка", () => {
  const data = base();
  data.goals = [{ id: "g", name: "Отпуск", target: 60000, saved: 0, by: "2027-06-07" }];
  const p = G.savingsPlan(data, today, 0);
  assert.strictEqual(p.datedNeed, 10000);
  assert.strictEqual(p.rest, p.spare - 10000);
  assert.ok(p.eta.cushion > today);
});

if (!process.exitCode) console.log(`${passed} tests passed`);
