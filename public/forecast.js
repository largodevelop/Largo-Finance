// Прогноз денег: события (доходы, платежи) на горизонт и остаток на каждый день.
// Чистые функции без DOM: работает и в окне (window.Forecast), и в тестах Node (require).
(function (root) {
  "use strict";

  // ---- даты: строки YYYY-MM-DD в местном времени ----
  function pad(n) {
    return String(n).padStart(2, "0");
  }
  function toKey(d) {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
  function fromKey(key) {
    const [y, m, d] = String(key).split("-").map(Number);
    return new Date(y, (m || 1) - 1, d || 1);
  }
  function addDays(key, n) {
    const d = fromKey(key);
    d.setDate(d.getDate() + n);
    return toKey(d);
  }
  function daysBetween(a, b) {
    return Math.round((fromKey(b) - fromKey(a)) / 86400000);
  }
  function lastDay(y, m) {
    return new Date(y, m + 1, 0).getDate();
  }
  // Дата с числом day в месяце (y, m); 31-е в коротком месяце — последний день
  function dayInMonth(y, m, day) {
    return toKey(new Date(y, m, Math.min(Math.max(1, Number(day) || 1), lastDay(y, m))));
  }
  // Все даты «каждый месяц, число day» в [from, to]
  function monthly(day, from, to, startKey) {
    const out = [];
    const f = fromKey(from);
    for (let i = 0; i < 40; i += 1) {
      const key = dayInMonth(f.getFullYear(), f.getMonth() + i, day);
      if (key > to) break;
      if (key >= from && (!startKey || key >= startKey)) out.push(key);
    }
    return out;
  }

  const D = typeof module !== "undefined" && module.exports ? require("./debts.js") : root.Debts;
  const B = typeof module !== "undefined" && module.exports ? require("./budget.js") : root.Budget;
  const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
  const money = (v) => Math.round(num(v));

  // ---- события ----
  function buildEvents(data, today, horizon) {
    const to = addDays(today, horizon);
    const paid = (data && data.paid) || {};
    const events = [];
    const push = (ev) => {
      if (ev.amount <= 0 || ev.date < today || ev.date > to) return;
      ev.key = `${ev.source}:${ev.refId}:${ev.date}`;
      if (paid[ev.key]) return;
      events.push(ev);
    };

    for (const inc of (data && data.incomes) || []) {
      const dates = inc.once ? [inc.date] : monthly(inc.day, today, to);
      for (const date of dates) push({ date, kind: "in", source: "income", refId: inc.id, name: inc.name, amount: money(inc.amount) });
    }

    for (const bill of (data && data.bills) || []) {
      for (const date of monthly(bill.day, today, to)) push({ date, kind: "out", source: "bill", refId: bill.id, name: bill.name, amount: money(bill.amount) });
    }

    for (const loan of (data && data.loans) || []) {
      const t = D.loanTerms(loan);
      if (loan.kind === "person") {
        // Долг человеку — одним платежом в дату возврата; просроченный — сегодня. Без даты в календарь не попадает.
        const date = loan.by && loan.by < today ? today : loan.by;
        if (date && date <= to && t.balance > 0) push({ date, kind: "out", source: "loan", refId: loan.id, name: loan.name, amount: t.balance });
        continue;
      }
      let left = Number.isFinite(t.left) ? t.left : 999;
      let balance = t.balance;
      for (const date of monthly(loan.day, today, to)) {
        if (left <= 0) break;
        left -= 1;
        const amount = left === 0 && balance > 0 ? Math.min(t.payment, Math.round(balance * (1 + t.rate / 1200))) : t.payment;
        balance = Math.round(balance * (1 + t.rate / 1200) - amount);
        push({ date, kind: "out", source: "loan", refId: loan.id, name: loan.name, amount: money(amount) });
      }
    }

    for (const card of (data && data.cards) || []) D.cardEvents(card, today, to, push);

    events.sort((a, b) => (a.date === b.date ? (a.kind === b.kind ? 0 : a.kind === "in" ? -1 : 1) : a.date < b.date ? -1 : 1));
    return events;
  }

  // ---- прогноз ----
  function forecast(data, today, horizon = 60) {
    const settings = (data && data.settings) || {};
    const start = ((data && data.accounts) || []).reduce((sum, a) => sum + num(a.balance), 0);
    const rentDaily = Math.max(0, num(settings.rentbotDaily)) * clamp(num(settings.rentbotFactor ?? 0.8), 0, 1);
    const livingDaily = Math.max(0, num(settings.livingDaily)); // траты на жизнь каждый день (еда, транспорт…)
    const events = buildEvents(data, today, horizon);
    const byDay = new Map();
    for (const ev of events) {
      if (!byDay.has(ev.date)) byDay.set(ev.date, []);
      byDay.get(ev.date).push(ev);
    }
    let balance = money(start);
    const series = [];
    let firstGap = null;
    let low = { date: today, balance };
    for (let i = 0; i <= horizon; i += 1) {
      const date = addDays(today, i);
      if (i > 0) balance += rentDaily - livingDaily; // сегодняшние доход и траты уже в остатках
      for (const ev of byDay.get(date) || []) {
        balance += ev.kind === "in" ? ev.amount : -ev.amount;
        ev.after = Math.round(balance);
        if (!firstGap && ev.kind === "out" && balance < 0) firstGap = { date, amount: Math.round(-balance), event: ev };
      }
      if (balance < low.balance) low = { date, balance: Math.round(balance) };
      series.push({ date, balance: Math.round(balance) });
    }
    if (firstGap) {
      const days = Math.max(1, daysBetween(today, firstGap.date));
      firstGap.days = days;
      firstGap.perDay = Math.ceil(firstGap.amount / days);
    }
    const in30 = addDays(today, 30);
    const within = (ev) => ev.date <= in30;
    return {
      today,
      start: money(start),
      events,
      series,
      firstGap,
      low,
      rentDaily: Math.round(rentDaily),
      livingDaily: Math.round(livingDaily),
      living30: Math.round(livingDaily * 30),
      out30: events.filter((e) => e.kind === "out" && within(e)).reduce((s, e) => s + e.amount, 0),
      in30: events.filter((e) => e.kind === "in" && within(e)).reduce((s, e) => s + e.amount, 0) + Math.round(rentDaily * 30),
      cardDebt: ((data && data.cards) || []).reduce((s, c) => s + money(c.debt), 0),
    };
  }

  // Данные для прогноза: прибыль Rent Bot в день (авто — среднее за 30 дней из последнего ответа бота, иначе ручная)
  // и свободный баланс FunPay как ещё один счёт. Одно место для окна и для напоминаний.
  function rentbotInfo(data) {
    const rb = data && data.rentbot && Array.isArray(data.rentbot.days) ? data.rentbot : null;
    const settings = (data && data.settings) || {};
    if (settings.rentbotOn === false) return { rb: null, auto: false, daily: 0, funpay: 0, off: true }; // Rent Bot не используется
    const auto = settings.rentbotAuto !== false && Boolean(rb);
    const daily = auto ? Math.max(0, num(rb.avgNet30)) : Math.max(0, num(settings.rentbotDaily));
    const bal = rb && rb.balance;
    const funpay = settings.funpayInFree !== false && bal && typeof bal.availableRub === "number" ? Math.max(0, bal.availableRub) : 0;
    return { rb, auto, daily, funpay };
  }
  function prepare(data, today) {
    const info = rentbotInfo(data);
    // Накопления (подушка и цели) — не свободные деньги: в прогнозе не тратятся
    const accounts = ((data && data.accounts) || []).filter((a) => a.kind !== "savings");
    if (info.funpay) accounts.push({ id: "funpay", name: "FunPay", kind: "card", balance: info.funpay });
    const settings = { ...((data && data.settings) || {}), rentbotDaily: info.daily };
    // Траты на жизнь из бюджета: Rent Bot в нём считается так же, как в прогнозе
    if (settings.livingInForecast !== false && B) {
      const rent = info.daily * clamp(num(settings.rentbotFactor ?? 0.8), 0, 1);
      settings.livingDaily = B.budget({ ...data, settings }, today || toKey(new Date()), rent).daily;
    } else settings.livingDaily = 0;
    return { ...data, accounts, settings };
  }

  function clamp(v, a, b) {
    return Math.min(b, Math.max(a, v));
  }

  const api = { forecast, prepare, rentbotInfo, buildEvents, toKey, fromKey, addDays, daysBetween, monthly, dayInMonth };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Forecast = api;
})(typeof window !== "undefined" ? window : globalThis);
