"use strict";

// Выписка выдуманная: та же раскладка, что у Т-Банка, но имя, номера и суммы — не настоящие.
const assert = require("assert");
const S = require("../public/statement.js");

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

const lines = [
  "01.12.26 г.",
  "Сумма и дата оплаты",
  "ИВАНОВ ИВАН ИВАНОВИЧ",
  "Номер договора: | 0000123456",
  "Оплатить до | 10.12.2026",
  "Минимальный платеж | 7 000.00 | ₽",
  "Выписка по договору №0000123456 | Баллы Браво",
  "Кредитный лимит | 100 000.00 | ₽ | Баланс на 16.10.26 | 200.00",
  "Баланс на 16.10.26 | - 98 000.00 | ₽ | • | Начислено | 10.00",
  "• | Поступления | 5 000.00 | ₽ | Баланс на 15.11.26 | 210.00",
  "• | Расходы | - 4 100.00 | ₽",
  "• | Проценты | -4 000.00 | ₽",
  "Баланс на 15.11.26 | - 101 100.00 | ₽",
  "Операции по карте № 400000******1234 ИВАНОВ ИВАН",
  "Расходы: 4 100.00 | ₽",
  "Дата и время | Дата | Сумма | Сумма",
  "операции | обработки | Описание | операции | в валюте счёта",
  "02.11.26 | 02.11.26 | Перевод себе | + 5 000.00 | ₽ | + 5 000.00 | ₽",
  "03.11.26 12:00 | 03.11.26 | Оплата в YANDEX*APTEKI MOSCOW RU | 1 500.00 | ₽ | 1 500.00 | ₽",
  "05.11.26 09:10 | 05.11.26 | Оплата в PYATEROCHKA 123 | 2 400.00 | ₽ | 2 400.00 | ₽",
  "15.11.26 | 15.11.26 | Проценты по кредиту | - 4 000.00 | ₽ | - 4 000.00 | ₽",
  "15.11.26 | 15.11.26 | Плата за оповещения об операциях | 99.00 | ₽ | 99.00 | ₽",
  "15.11.26 | 15.11.26 | Плата за Программу страховой защиты | 101.00 | ₽ | 101.00 | ₽",
];

test("суммы и даты", () => {
  assert.strictEqual(S.money("- 186 827.68"), -186827.68);
  assert.strictEqual(S.money("+ 10 000.00 ₽"), 10000);
  assert.strictEqual(S.date("21.11.26"), "2026-11-21");
  assert.strictEqual(S.date("15.12.2026"), "2026-12-15");
});

test("шапка выписки Т-Банка", () => {
  const r = S.parse(lines);
  assert.strictEqual(r.bank, "tbank");
  assert.strictEqual(r.contract, "0000123456");
  assert.strictEqual(r.last4, "1234");
  assert.strictEqual(r.dueDate, "2026-12-10");
  assert.strictEqual(r.statementDate, "2026-11-15");
  assert.strictEqual(r.minPayment, 7000);
  assert.strictEqual(r.limit, 100000);
  assert.strictEqual(r.debt, 101100);
  assert.strictEqual(r.over, 1100, "долг больше лимита");
  assert.strictEqual(r.interest, 4000);
  assert.strictEqual(r.paidIn, 5000);
});

test("ставка по начисленным процентам", () => {
  // 4000 / 98000 × 365 / 30 ≈ 49.7%
  assert.strictEqual(S.parse(lines).rate, 49.7);
});

test("операции: покупки с категориями, платы отдельно, баллы не путаются с рублями", () => {
  const r = S.parse(lines);
  assert.deepStrictEqual(r.buys.map((b) => [b.date, b.amount, b.category]), [["2026-11-03", 1500, "Здоровье"], ["2026-11-05", 2400, "Еда"]]);
  assert.deepStrictEqual(r.fees.map((f) => f.amount), [99, 101]);
});

test("категории по названию магазина", () => {
  assert.strictEqual(S.category("Оплата в OBI MOSCOW"), "Дом");
  assert.strictEqual(S.category("Оплата в ROBINZON"), "Другое", "obi внутри слова не считается");
});

test("не выписка — null", () => {
  assert.strictEqual(S.parse(["Привет", "мир"]), null);
});

if (!process.exitCode) console.log(`${passed} tests passed`);
