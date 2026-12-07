"use strict";

const assert = require("assert");
const B = require("../public/budget.js");
const F = require("../public/forecast.js");
const D = require("../public/debts.js");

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
  accounts: [{ id: "c", kind: "card", balance: 20000 }],
  incomes: [{ amount: 90000, day: 10 }],
  bills: [{ amount: 30000, day: 14 }],
  cards: [],
  loans: [{ id: "l", kind: "credit", balance: 120000, rate: 0, payment: 10000, left: 12, day: 15 }],
  goals: [],
  expenses: [],
  settings: { payoffMonths: 12, cushionMonths: 6, savePct: 20 },
});

test("на жизнь: доходы − платежи − долги − накопления", () => {
  const b = B.budget(base(), today, 0);
  // 90 000 − 30 000 − 10 000 = 50 000; 20% в подушку = 10 000; на жизнь 40 000
  assert.strictEqual(b.after, 50000);
  assert.strictEqual(b.save, 10000);
  assert.strictEqual(b.living, 40000);
  assert.strictEqual(b.daily, 1333);
  const food = b.cats.find((c) => c.name === "Еда");
  assert.strictEqual(food.daily, 600, "еда 45%");
});

test("цели со сроком забирают своё до трат на жизнь", () => {
  const data = base();
  data.goals = [{ id: "g", name: "Отпуск", target: 30000, saved: 0, by: "2027-06-07" }];
  const b = B.budget(data, today, 0);
  assert.strictEqual(b.goals, 5000);
  assert.strictEqual(b.living, 36000);
});

test("подушка собрана и целей нет — копить незачем", () => {
  const data = base();
  data.settings.cushionMode = "custom";
  data.settings.cushionAmount = 1000;
  data.accounts.push({ id: "s", kind: "savings", balance: 5000 });
  assert.strictEqual(B.budget(data, today, 0).save, 0);
});

test("минимум на жизнь важнее накоплений; если не хватает — видно сколько", () => {
  const data = base();
  data.settings.livingMin = 1500; // 45 000 в месяц
  let b = B.budget(data, today, 0);
  assert.strictEqual(b.living, 45000);
  assert.strictEqual(b.save, 5000);
  data.settings.livingMin = 2000;
  b = B.budget(data, today, 0);
  assert.strictEqual(b.save, 0);
  assert.strictEqual(b.short, 10000);
  assert.strictEqual(b.daily, 2000);
});

test("месяц: потрачено и сколько осталось в день по категории", () => {
  const data = base();
  data.expenses = [{ date: "2026-12-02", category: "Еда", amount: 9000 }, { date: "2026-11-30", category: "Еда", amount: 5000 }];
  const food = B.budget(data, today, 0).cats.find((c) => c.name === "Еда");
  // лимит на декабрь: 40 000 / 30 × 31 × 45% = 18 600; потрачено 9 000; осталось 9 600 на 25 дней
  assert.strictEqual(food.limit, 18600);
  assert.strictEqual(food.spent, 9000);
  assert.strictEqual(food.perDay, 384);
});

test("прогноз вычитает траты на жизнь каждый день", () => {
  const data = base();
  const f = F.forecast(F.prepare(data, today), today, 2);
  assert.strictEqual(f.livingDaily, 1333);
  assert.strictEqual(f.series[2].balance, 20000 - 2 * 1333);
  data.settings.livingInForecast = false;
  assert.strictEqual(F.forecast(F.prepare(data, today), today, 2).series[2].balance, 20000);
});

test("рефинансирование: платёж, переплата, выгода и порог ставки", () => {
  const data = { cards: [{ id: "t", bank: "tbank", debt: 188000, rate: 54.4, statementDay: 21, payDay: 15 }, { id: "a", bank: "alfa", debt: 87517, rate: 39.9, statementDay: 1, payDay: 21 }] };
  const r = D.refinance(data, ["t", "a"], 25, 24, 0);
  assert.strictEqual(r.total, 275517);
  assert.strictEqual(r.newPay, 14705);
  assert.ok(r.save > 80000 && r.save < 95000, String(r.save));
  assert.ok(r.breakeven > 45 && r.breakeven < 52, String(r.breakeven));
  const worse = D.refinance(data, ["a"], 45, 24, 0);
  assert.ok(worse.save < 0, "45% дороже Альфы");
});

test("куда уходят деньги: платежи, долги, траты месяца, доли", () => {
  const data = base();
  data.expenses = [{ date: "2026-12-02", category: "Еда", amount: 6000 }, { date: "2026-12-05", category: "Транспорт", amount: 4000 }, { date: "2026-11-30", category: "Еда", amount: 9999 }];
  const o = B.outflows(data, "2026-12");
  assert.deepStrictEqual(o.items.map((i) => [i.name, i.amount, i.weight]), [["Платёж", 30000, 60], ["Долги", 10000, 20], ["Еда", 6000, 12], ["Транспорт", 4000, 8]]);
  assert.strictEqual(o.total, 50000);
  const small = B.outflows(data, "2026-12", 3);
  assert.deepStrictEqual(small.items.map((i) => i.name), ["Платёж", "Долги", "Остальное"]);
  assert.strictEqual(small.items[2].amount, 10000);
});

if (!process.exitCode) console.log(`${passed} tests passed`);
