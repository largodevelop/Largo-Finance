"use strict";

const assert = require("assert");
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

test("минимум по тарифу банка и вписанный вручную", () => {
  assert.strictEqual(D.cardMin({ bank: "tbank", debt: 86400 }), 6912);
  assert.strictEqual(D.cardMin({ bank: "tbank", debt: 5000 }), 600, "не меньше 600");
  assert.strictEqual(D.cardMin({ bank: "tbank", debt: 400 }), 400, "не больше долга");
  assert.strictEqual(D.cardMin({ bank: "alfa", debt: 42000 }), 1260);
  assert.strictEqual(D.cardMin({ bank: "alfa", debt: 42000, minPayment: 2100 }), 2100);
});

test("день платежа из дня выписки", () => {
  assert.strictEqual(D.payDayOf({ bank: "tbank", statementDay: 5 }), 30);
  assert.strictEqual(D.payDayOf({ bank: "tbank", statementDay: 20 }), 14);
  assert.strictEqual(D.payDayOf({ bank: "alfa", statementDay: 22 }), 11);
  assert.strictEqual(D.payDayOf({ bank: "alfa", statementDay: 22, payDay: 12 }), 12, "вписанный день важнее");
});

test("даты платежей: выписка + срок банка, по месяцам", () => {
  assert.deepStrictEqual(D.payDates({ bank: "tbank", statementDay: 20 }, "2026-12-07", "2027-02-20"), ["2026-12-15", "2027-01-14", "2027-02-14"]);
});

test("кредит: платёж из остатка и срока, срок из платежа", () => {
  assert.strictEqual(D.annuity(120000, 0, 12), 10000);
  const p = D.annuity(100000, 20, 12);
  assert.ok(p > 9200 && p < 9300, String(p));
  assert.strictEqual(D.monthsToPay(100000, 20, p), 12);
  assert.strictEqual(D.monthsToPay(100000, 20, 1000), Infinity, "платёж меньше процентов");
  const t = D.loanTerms({ balance: 100000, rate: 20, left: 12 });
  assert.strictEqual(t.payment, p);
  const t2 = D.loanTerms({ payment: 10000, left: 6, kind: "installment" });
  assert.strictEqual(t2.balance, 60000, "рассрочка без процентов");
});

test("старая карта переводится на дни месяца", () => {
  const c = D.migrateCard({ bank: "tbank", dueDate: "2026-12-15", plan: "full", minPayment: 9800 });
  assert.strictEqual(c.payDay, 15);
  assert.strictEqual(c.statementDay, 21);
  assert.strictEqual(c.grace, true);
  assert.ok(!("dueDate" in c) && !("plan" in c));
  assert.strictEqual(D.migrateCard({ bank: "alfa", graceEnd: "2027-01-05" }).grace, true);
});

test("план: без долгов за срок — сколько в месяц и хватает ли", () => {
  const data = {
    incomes: [{ amount: 65000, day: 10 }],
    bills: [{ amount: 25000 }],
    cards: [{ id: "a", bank: "alfa", debt: 42000 }],
    loans: [{ id: "l", name: "Кредит", balance: 100000, rate: 20, left: 24, day: 15 }],
  };
  const plan = D.payoffPlan(data, 12, 500);
  assert.strictEqual(plan.total, 142000);
  assert.strictEqual(plan.flow.free, 65000 + 15000 - 25000);
  const card = plan.rows.find((r) => r.type === "card");
  assert.strictEqual(card.need, D.annuity(42000, 39.9, 12));
  const loan = plan.rows.find((r) => r.type === "loan");
  assert.strictEqual(loan.need, D.annuity(100000, 20, 12), "кредит на 24 мес. закрывается досрочно за 12");
  assert.strictEqual(plan.diff, plan.flow.free - plan.need);
});

test("только минимумы: срок и переплата", () => {
  const path = D.minimumPath({ cards: [{ id: "t", bank: "tbank", debt: 50000 }] });
  assert.ok(path.months > 12 && path.months < 120, String(path.months));
  assert.ok(path.interest > 0);
  assert.strictEqual(D.minimumPath({ cards: [{ id: "t", bank: "tbank", debt: 50000, grace: true }] }).interest, 0);
});

test("долг человеку: без процентов и обязательных платежей", () => {
  const F = require("../public/forecast.js");
  const data = { loans: [{ id: "p", kind: "person", name: "Саша", balance: 30000, by: "2027-03-07" }, { id: "q", kind: "person", name: "Петя", balance: 5000 }] };
  const list = D.debtList(data);
  assert.deepStrictEqual(list.map((d) => [d.type, d.balance, d.min, d.rate]), [["person", 30000, 0, 0], ["person", 5000, 0, 0]]);
  assert.strictEqual(D.minimumPath(data).months, 0, "не входит в «только обязательное»");
  const plan = D.payoffPlan(data, 12, 0, "2026-12-07");
  assert.deepStrictEqual(plan.rows.map((r) => r.need), [10000, 417], "к дате возврата — за 3 месяца, без даты — на весь срок");
  const ev = F.buildEvents(F.prepare(data), "2026-12-07", 120).filter((e) => e.source === "loan");
  assert.deepStrictEqual(ev.map((e) => [e.date, e.amount]), [["2027-03-07", 30000]], "без даты в календарь не попадает");
});

if (!process.exitCode) console.log(`${passed} tests passed`);
