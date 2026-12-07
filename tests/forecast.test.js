"use strict";

const assert = require("assert");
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

test("31-е число в коротком месяце — последний день", () => {
  assert.deepStrictEqual(F.monthly(31, "2027-02-01", "2027-03-31"), ["2027-02-28", "2027-03-31"]);
});

test("зарплата и аванс повторяются каждый месяц", () => {
  const ev = F.buildEvents({ incomes: [{ id: "a", name: "Аванс", amount: 30000, day: 25 }] }, today, 60);
  assert.deepStrictEqual(ev.map((e) => e.date), ["2026-12-25", "2027-01-25"]);
});

test("карта без льготы: минимум каждый месяц, следующий — от выросшего долга", () => {
  const ev = F.buildEvents({ cards: [{ id: "t", bank: "tbank", name: "Т", debt: 86400, minPayment: 9800, payDay: 15 }] }, today, 40);
  assert.deepStrictEqual(ev.map((e) => [e.date, Boolean(e.estimate)]), [["2026-12-15", false], ["2027-01-15", true]]);
  assert.strictEqual(ev[0].amount, 9800, "вписанный минимум");
  const next = Math.max(600, Math.round(Math.round((86400 - 9800) * (1 + 34.9 / 1200)) * 0.08));
  assert.strictEqual(ev[1].amount, next, "дальше по тарифу от нового долга");
});

test("Т-Банк с льготой: весь долг к ближайшему дню платежа", () => {
  const ev = F.buildEvents({ cards: [{ id: "t", bank: "tbank", debt: 50000, grace: true, statementDay: 5 }] }, today, 40);
  assert.deepStrictEqual(ev.map((e) => [e.date, e.amount]), [["2026-12-30", 50000]]); // 5.12 + 25 дней
});

test("Альфа с льготой: минимумы до конца периода, остаток — к концу", () => {
  const ev = F.buildEvents({ cards: [{ id: "a", bank: "alfa", name: "А", debt: 42000, grace: true, statementDay: 22, graceEnd: "2027-01-05" }] }, today, 60);
  const mins = ev.filter((e) => e.source === "card");
  assert.deepStrictEqual(mins.map((e) => [e.date, e.amount]), [["2026-12-12", 1260]]); // 22.11 + 20 дней; 3% от 42 000
  assert.strictEqual(ev.find((e) => e.source === "grace").amount, 42000 - 1260);
});

test("оплаченное не попадает в прогноз", () => {
  const data = { bills: [{ id: "b", name: "Связь", amount: 650, day: 10 }], paid: { "bill:b:2026-12-10": true } };
  assert.deepStrictEqual(F.buildEvents(data, today, 10), []);
});

test("первый дефицит и сколько нужно в день", () => {
  const data = {
    accounts: [{ balance: 10000 }],
    bills: [{ id: "r", name: "Аренда", amount: 25000, day: 17 }],
    settings: { rentbotDaily: 1000, rentbotFactor: 1 },
  };
  const f = F.forecast(data, today, 30);
  assert.strictEqual(f.firstGap.date, "2026-12-17");
  assert.strictEqual(f.firstGap.amount, 5000); // 10000 + 10 дней × 1000 − 25000
  assert.strictEqual(f.firstGap.perDay, 500);
});

test("кредит заканчивается после последнего платежа", () => {
  const ev = F.buildEvents({ loans: [{ id: "l", name: "Кредит", payment: 14300, day: 25, left: 1 }] }, today, 90);
  assert.strictEqual(ev.length, 1);
});

test("Rent Bot выключен — ни прибыли, ни баланса FunPay", () => {
  const data = { accounts: [{ balance: 1000 }], rentbot: { days: [], avgNet30: 900, balance: { availableRub: 5000 } }, settings: { rentbotOn: false, rentbotFactor: 1 } };
  const f = F.forecast(F.prepare(data), today, 5);
  assert.strictEqual(f.start, 1000);
  assert.strictEqual(f.rentDaily, 0);
  data.settings.rentbotOn = true;
  assert.strictEqual(F.forecast(F.prepare(data), today, 5).start, 6000);
});

console.log(`${passed} tests passed`);
