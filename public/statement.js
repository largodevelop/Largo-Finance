// Разбор выписки банка из строк PDF (ячейки строки через « | »). Пока — выписка по кредитной карте Т-Банка.
// Чистые функции: окно (window.Statement) и тесты (require).
(function (root) {
  "use strict";

  // «- 186 827.68», «+ 10 000.00», «13 400.00» → число со знаком
  function money(text) {
    const t = String(text || "").replace(/[\s\u00a0₽]/g, "").replace(",", ".");
    const m = /^([+-]?)(\d+(?:\.\d+)?)$/.exec(t);
    if (!m) return null;
    return (m[1] === "-" ? -1 : 1) * Number(m[2]);
  }
  // 21.11.26 или 21.11.2026 → 2026-11-21
  function date(text) {
    const m = /(\d{2})\.(\d{2})\.(\d{4}|\d{2})/.exec(String(text || ""));
    if (!m) return "";
    const y = m[3].length === 2 ? `20${m[3]}` : m[3];
    return `${y}-${m[2]}-${m[1]}`;
  }
  function daysBetween(a, b) {
    const d = (k) => {
      const [y, m, dd] = k.split("-").map(Number);
      return new Date(y, m - 1, dd);
    };
    return Math.round((d(b) - d(a)) / 86400000);
  }

  const CATEGORY_RULES = [
    ["Здоровье", /apte|aptek|pharm|аптек|клиник|clinic|stomat|стомат|медиц|med/i],
    ["Транспорт", /taxi|такси|metro|метро|transport|транспорт|azs|азс|lukoil|gazprom|rosneft|parking|парков/i],
    ["Еда", /pyaterochka|пятёроч|пятероч|magnit|магнит|perekrestok|перекрёст|перекрест|vkusvill|вкусвилл|samokat|самокат|lavka|лавка|eda|еда|kfc|burger|mcdonald|cafe|кафе|coffee|кофе|restoran|ресторан|dodo|додо/i],
    ["Дом", /leroy|леруа|ikea|икеа|hoff|\bobi\b|жкх|zhkh|kvartplat|квартпл/i],
    ["Техника", /dns|mvideo|м\.видео|eldorado|эльдорадо|citilink|ситилинк|apple|xiaomi|samsung/i],
  ];
  function category(desc) {
    for (const [name, re] of CATEGORY_RULES) if (re.test(desc)) return name;
    return "Другое";
  }

  // Выписка по кредитной карте Т-Банка: «Оплатить до», «Минимальный платеж», «Кредитный лимит», «Баланс на …», операции
  function parseTbankCard(lines) {
    const text = lines.join("\n");
    if (!/Оплатить до/.test(text) || !/Кредитный лимит/.test(text) || !/Баланс на/.test(text)) return null;
    const get = (re) => {
      const m = re.exec(text);
      return m ? m[1] : "";
    };
    // Балансы в рублях (баллы «Браво» идут без ₽ — их пропускаем)
    const balances = [];
    for (const m of text.matchAll(/Баланс на (\d{2}\.\d{2}\.\d{2,4}) \| ([+-]?\s?[\d\s.]+?) \| ₽/g)) balances.push({ date: date(m[1]), value: money(m[2]) });
    if (balances.length < 1) return null;
    const open = balances[0];
    const close = balances[balances.length - 1];

    const ops = [];
    for (const line of lines) {
      const p = line.split(" | ");
      if (p.length < 4 || !/^\d{2}\.\d{2}\.\d{2}/.test(p[0]) || !/^\d{2}\.\d{2}\.\d{2}/.test(p[1])) continue;
      const desc = p[2];
      const amount = money(p[3]);
      if (amount === null || !desc) continue;
      const kind = /^Проценты/i.test(desc) ? "interest" : /^Плата за|^Комиссия/i.test(desc) ? "fee" : /^\+/.test(p[3].trim()) ? "in" : "buy";
      ops.push({ date: date(p[0]), desc, amount: Math.abs(amount), kind, category: kind === "buy" ? category(desc) : "" });
    }
    const interestLine = money(get(/(?:^|\n)[•\s|]*Проценты \| ([+-]?\s?[\d\s.]+?) \| ₽/));
    const interest = Math.abs(interestLine !== null ? interestLine : ops.filter((o) => o.kind === "interest").reduce((s, o) => s + o.amount, 0));
    const days = Math.max(1, daysBetween(open.date, close.date) || 30);
    const base = Math.abs(open.value || close.value || 0);
    const debt = Math.max(0, -close.value);
    const limit = Math.abs(money(get(/Кредитный лимит \| ([\d\s.]+?) \| ₽/)) || 0);
    return {
      bank: /Браво/.test(text) ? "tbank" : "other",
      contract: get(/Номер договора: \| (\d+)/) || get(/по договору №\s?(\d+)/),
      last4: get(/\*{4,}(\d{4})/),
      statementDate: close.date,
      openDate: open.date,
      dueDate: date(get(/Оплатить до \| ([\d.]+)/)),
      minPayment: Math.round(Math.abs(money(get(/Минимальный платеж \| ([\d\s.]+?) \|/)) || 0)),
      limit: Math.round(limit),
      debt: Math.round(debt),
      over: limit && debt > limit ? Math.round(debt - limit) : 0,
      interest: Math.round(interest),
      // ставка в год по начисленным процентам: проценты / долг на начало × (365 / дней в периоде)
      rate: interest > 0 && base > 0 ? Math.round((interest / base) * (365 / days) * 1000) / 10 : 0,
      fees: ops.filter((o) => o.kind === "fee"),
      paidIn: Math.round(ops.filter((o) => o.kind === "in").reduce((s, o) => s + o.amount, 0)),
      buys: ops.filter((o) => o.kind === "buy"),
    };
  }

  function parse(lines) {
    return parseTbankCard(lines || []);
  }

  const api = { parse, parseTbankCard, money, date, category };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Statement = api;
})(typeof window !== "undefined" ? window : globalThis);
