// Долги: условия банков, минимальный платёж, даты выписки и платежа, план погашения.
// Чистые функции без DOM: окно (window.Debts), главный процесс и тесты (require).
(function (root) {
  "use strict";

  // Тарифы — подсказки по умолчанию. Точные суммы приходят в приложении банка; если они другие, их можно вписать.
  // payOffset — сколько дней от выписки до последнего дня платежа.
  const BANKS = {
    tbank: {
      title: "Т-Банк",
      cardName: "Т-Банк Платинум",
      minPct: 8,
      minAbs: 600,
      payOffset: 25,
      rate: 34.9,
      grace: "statement",
      graceText: "до 55 дней: всю выписку нужно внести до дня платежа",
      note: "Минимум у Т-Банка считается индивидуально, до 14% долга. Здесь 8%, не меньше 600 ₽. Если в приложении банка сумма другая, впиши её.",
    },
    alfa: {
      title: "Альфа-Банк",
      cardName: "Альфа 60 дней",
      minPct: 3,
      minAbs: 300,
      payOffset: 20,
      rate: 39.9,
      grace: "purchase",
      graceText: "60 дней с первой покупки: каждый месяц минимум, весь долг до конца срока",
      note: "Минимум у Альфы — около 3% долга, не меньше 300 ₽, внести за 20 дней после выписки. Если в приложении банка сумма другая, впиши её.",
    },
    other: {
      title: "Другой",
      cardName: "Кредитная карта",
      minPct: 5,
      minAbs: 500,
      payOffset: 20,
      rate: 35,
      grace: "statement",
      graceText: "всю выписку нужно внести до дня платежа",
      note: "Условия по умолчанию: минимум 5% долга, не меньше 500 ₽, платёж через 20 дней после выписки. Поправь, если в банке иначе.",
    },
  };
  const bankOf = (card) => BANKS[card && card.bank] || BANKS.other;

  const num = (v) => (Number.isFinite(Number(v)) && v !== "" && v !== null ? Number(v) : 0);
  const money = (v) => Math.round(num(v));
  const has = (v) => v !== undefined && v !== null && v !== "" && Number.isFinite(Number(v)) && Number(v) > 0;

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
  function dayInMonth(y, m, day) {
    const last = new Date(y, m + 1, 0).getDate();
    return toKey(new Date(y, m, Math.min(Math.max(1, Number(day) || 1), last)));
  }

  // ---- карта ----
  function cardRate(card) {
    return has(card.rate) ? num(card.rate) : bankOf(card).rate;
  }
  // Минимальный платёж: вписанный вручную или по тарифу от долга
  function cardMin(card, debt = card.debt) {
    const d = Math.max(0, money(debt));
    if (d <= 0) return 0;
    if (has(card.minPayment) && money(debt) === money(card.debt)) return Math.min(d, money(card.minPayment));
    const b = bankOf(card);
    return Math.min(d, Math.max(b.minAbs, Math.round((d * b.minPct) / 100)));
  }
  function cardMinAuto(card) {
    return cardMin({ ...card, minPayment: 0 });
  }
  // День платежа: вписанный или «выписка + срок банка»
  function payDayOf(card) {
    if (has(card.payDay)) return Math.min(31, Math.round(num(card.payDay)));
    if (!has(card.statementDay)) return 0;
    const s = dayInMonth(2027, 0, card.statementDay); // январь: 31 день, без сдвигов
    return fromKey(addDays(s, bankOf(card).payOffset)).getDate();
  }
  // Даты платежей по карте от today до to. Платёж считается от выписки (+ срок банка), если день платежа не вписан.
  function payDates(card, today, to) {
    const out = [];
    const t = fromKey(today);
    const statementDay = has(card.statementDay) ? num(card.statementDay) : 0;
    for (let i = -2; i < 40; i += 1) {
      let key;
      if (has(card.payDay) || !statementDay) {
        const day = payDayOf(card);
        if (!day) return out;
        key = dayInMonth(t.getFullYear(), t.getMonth() + i, day);
      } else {
        key = addDays(dayInMonth(t.getFullYear(), t.getMonth() + i, statementDay), bankOf(card).payOffset);
      }
      if (key > to) break;
      if (key >= today && !out.includes(key)) out.push(key);
    }
    return out;
  }
  function nextStatement(card, today) {
    if (!has(card.statementDay)) return "";
    const t = fromKey(today);
    for (let i = 0; i < 3; i += 1) {
      const key = dayInMonth(t.getFullYear(), t.getMonth() + i, card.statementDay);
      if (key >= today) return key;
    }
    return "";
  }

  // Платежи по карте на горизонт.
  // Льгота «от выписки» (Т-Банк): к ближайшему дню платежа — весь долг, процентов нет.
  // Льгота «от покупки» (Альфа): минимум каждый месяц, остаток — к концу льготного периода.
  // Без льготы: минимум каждый месяц, долг растёт на проценты, следующий минимум считается от нового долга.
  function cardEvents(card, today, to, push) {
    let debt = money(card.debt);
    if (debt <= 0) return;
    const name = card.name || bankOf(card).cardName;
    const r = cardRate(card) / 1200;
    const dates = payDates(card, today, to);
    const kind = bankOf(card).grace;
    if (card.grace && kind === "statement") {
      if (dates[0]) push({ date: dates[0], kind: "out", source: "card", refId: card.id, name: `${name}, вся выписка`, amount: debt, grace: true });
      return;
    }
    const graceEnd = card.grace && kind === "purchase" && card.graceEnd && card.graceEnd >= today ? card.graceEnd : "";
    let first = true;
    let graceDone = !graceEnd;
    for (const date of dates) {
      if (!graceDone && date >= graceEnd) {
        push({ date: graceEnd, kind: "out", source: "grace", refId: card.id, name: `${name}, конец льготного периода`, amount: debt, grace: true });
        debt = 0;
        graceDone = true;
        break;
      }
      const min = first ? cardMin(card, debt) : cardMin({ ...card, minPayment: 0 }, debt);
      if (min <= 0) break;
      push({ date, kind: "out", source: "card", refId: card.id, name: `${name}, минимум`, amount: min, estimate: !first });
      debt = graceEnd && date < graceEnd ? debt - min : Math.round((debt - min) * (1 + r));
      first = false;
      if (debt <= 0) break;
    }
    if (!graceDone && debt > 0 && graceEnd <= to) push({ date: graceEnd, kind: "out", source: "grace", refId: card.id, name: `${name}, конец льготного периода`, amount: debt, grace: true });
  }

  // ---- кредиты, рассрочки, долги людям ----
  // Аннуитет: платёж, чтобы закрыть balance за n месяцев при ставке rate % годовых
  function annuity(balance, rate, n) {
    const b = Math.max(0, num(balance));
    const k = Math.max(1, Math.round(num(n)));
    const r = num(rate) / 1200;
    if (b <= 0) return 0;
    if (r <= 0) return Math.ceil(b / k);
    return Math.ceil((b * r) / (1 - Math.pow(1 + r, -k)));
  }
  // Сколько месяцев платить платежом payment; Infinity — платёж не покрывает проценты
  function monthsToPay(balance, rate, payment) {
    const b = Math.max(0, num(balance));
    const p = num(payment);
    const r = num(rate) / 1200;
    if (b <= 0) return 0;
    if (p <= 0) return Infinity;
    if (r <= 0) return Math.ceil(b / p);
    if (p <= b * r) return Infinity;
    return Math.ceil(-Math.log(1 - (b * r) / p) / Math.log(1 + r));
  }
  // Остаток долга по платежу и числу платежей (если остаток не вписан)
  function presentValue(payment, rate, n) {
    const p = num(payment);
    const k = Math.max(0, Math.round(num(n)));
    const r = num(rate) / 1200;
    if (r <= 0) return Math.round(p * k);
    return Math.round((p * (1 - Math.pow(1 + r, -k))) / r);
  }
  // Кредит в одном виде: остаток, платёж, сколько платежей осталось
  function loanTerms(loan) {
    // Долг человеку: без процентов и графика, вернуть всё сразу (к дате или когда получится)
    if (loan.kind === "person") return { balance: has(loan.balance) ? money(loan.balance) : 0, payment: 0, left: 0, rate: 0, by: loan.by || "" };
    const rate = loan.kind === "credit" || !loan.kind ? num(loan.rate) : 0;
    let balance = has(loan.balance) ? money(loan.balance) : 0;
    let payment = has(loan.payment) ? money(loan.payment) : 0;
    let left = has(loan.left) ? Math.round(num(loan.left)) : 0;
    if (!balance && payment && left) balance = presentValue(payment, rate, left);
    if (balance && !payment && left) payment = annuity(balance, rate, left);
    if (balance && payment && !left) left = monthsToPay(balance, rate, payment);
    if (balance && payment && left && Number.isFinite(left)) left = Math.min(left, monthsToPay(balance, rate, payment));
    return { balance, payment, left, rate };
  }

  // Сколько месяцев до даты (не меньше 1, неполный месяц — целый)
  function monthsUntil(today, date) {
    const a = fromKey(today);
    const b = fromKey(date);
    let m = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
    if (b.getDate() > a.getDate()) m += 1;
    return Math.max(1, m);
  }

  // ---- план погашения ----
  // Все долги одним списком: карта или кредит, остаток, ставка, обязательный платёж в месяц
  function debtList(data) {
    const out = [];
    for (const c of (data && data.cards) || []) {
      const balance = money(c.debt);
      if (balance <= 0) continue;
      out.push({ id: c.id, type: "card", name: c.name || bankOf(c).cardName, balance, rate: cardRate(c), min: cardMin(c), card: c });
    }
    for (const l of (data && data.loans) || []) {
      const t = loanTerms(l);
      if (l.kind === "person") {
        if (t.balance > 0) out.push({ id: l.id, type: "person", name: l.name || "Долг", balance: t.balance, rate: 0, min: 0, by: t.by, loan: l });
        continue;
      }
      if (t.balance <= 0 && !(t.payment && t.left)) continue;
      out.push({ id: l.id, type: "loan", name: l.name || "Кредит", balance: t.balance, rate: t.rate, min: t.payment, left: t.left, loan: l });
    }
    return out;
  }

  // Платя только обязательное: когда закончатся долги и сколько уйдёт на проценты
  function minimumPath(data, maxMonths = 600) {
    const list = debtList(data).filter((d) => d.type !== "person").map((d) => ({ ...d })); // долги людям без процентов и обязательных платежей
    let month = 0;
    let interest = 0;
    let paidNow = 0;
    while (list.some((d) => d.balance > 0) && month < maxMonths) {
      for (const d of list) {
        if (d.balance <= 0) continue;
        const r = d.rate / 1200;
        const full = d.type === "card" && d.card.grace && bankOf(d.card).grace === "statement";
        const pay = full ? d.balance : d.type === "card" ? cardMin({ ...d.card, minPayment: month === 0 ? d.card.minPayment : 0 }, d.balance) : Math.min(d.balance * (1 + r), d.min || d.balance);
        if (month === 0) paidNow += pay;
        const accrued = d.type === "card" && d.card.grace ? 0 : (d.balance - pay) * r;
        interest += Math.max(0, accrued);
        d.balance = Math.max(0, Math.round(d.balance - pay + Math.max(0, accrued)));
        if (pay <= 0) d.balance = 0;
      }
      month += 1;
    }
    return { months: month >= maxMonths ? Infinity : month, interest: Math.round(interest), perMonth: Math.round(paidNow) };
  }

  // Что приходит и уходит каждый месяц, не считая долгов: зарплата и регулярные доходы, Rent Bot, обязательные платежи
  function monthlyFlow(data, rentDaily) {
    const income = ((data && data.incomes) || []).filter((i) => !i.once).reduce((s, i) => s + money(i.amount), 0);
    const rent = Math.round(num(rentDaily) * 30);
    const bills = ((data && data.bills) || []).reduce((s, b) => s + money(b.amount), 0);
    return { income, rent, bills, free: income + rent - bills };
  }

  // Закрыть все долги за months месяцев: сколько вносить в месяц, хватает ли свободных денег
  function payoffPlan(data, months, rentDaily, today) {
    const n = Math.max(1, Math.round(num(months) || 12));
    const list = debtList(data);
    const now = today || toKey(new Date());
    const rows = list.map((d) => {
      // Долг человеку: поровну до даты возврата, если она раньше срока плана
      if (d.type === "person") return { ...d, need: Math.ceil(d.balance / (d.by ? Math.min(n, monthsUntil(now, d.by)) : n)) };
      // Кредит, который и так закончится раньше срока, — по графику банка
      const own = d.type === "loan" && d.min && d.left && d.left <= n ? d.min : 0;
      const free = d.card && d.card.grace && bankOf(d.card).grace === "statement"; // гасится целиком каждый месяц — без процентов
      const need = own || Math.max(annuity(d.balance, free ? 0 : d.rate, n), d.type === "card" ? 0 : d.min);
      return { ...d, need };
    });
    const need = rows.reduce((s, r) => s + r.need, 0);
    const total = rows.reduce((s, r) => s + r.balance, 0);
    const flow = monthlyFlow(data, rentDaily);
    return { months: n, rows, need, total, flow, diff: flow.free - need, overpay: Math.max(0, need * n - total) };
  }

  // Рефинансирование: закрыть выбранные долги одним кредитом (ставка, срок, страховка/комиссия в сумме кредита).
  // «Как сейчас» — закрыть те же долги за тот же срок по их ставкам. Порог — ставка, при которой выгода нулевая.
  function refinance(data, ids, rate, months, fee) {
    const n = Math.max(1, Math.round(num(months) || 24));
    const pick = debtList(data).filter((d) => d.type !== "person" && (ids || []).includes(d.id));
    const total = pick.reduce((s, d) => s + d.balance, 0);
    const principal = total + Math.max(0, money(fee));
    const oldRows = pick.map((d) => {
      const free = d.card && d.card.grace && bankOf(d.card).grace === "statement";
      const own = d.type === "loan" && d.min && Number.isFinite(d.left) && d.left > 0 && d.left <= n;
      const pay = own ? d.min : annuity(d.balance, free ? 0 : d.rate, n);
      const count = own ? d.left : n;
      return { id: d.id, name: d.name, balance: d.balance, rate: free ? 0 : d.rate, min: d.min || 0, pay, cost: pay * count };
    });
    const oldCost = oldRows.reduce((s, r) => s + r.cost, 0);
    const oldPay = oldRows.reduce((s, r) => s + r.pay, 0);
    const mins = oldRows.reduce((s, r) => s + r.min, 0);
    const newPay = annuity(principal, rate, n);
    const newCost = newPay * n;
    // Порог ставки: при какой переплата по новому кредиту равна «как сейчас»
    let breakeven = null;
    if (total > 0 && oldCost > principal) {
      let lo = 0;
      let hi = 300;
      for (let i = 0; i < 60; i += 1) {
        const mid = (lo + hi) / 2;
        if (annuity(principal, mid, n) * n > oldCost) hi = mid;
        else lo = mid;
      }
      breakeven = Math.round(lo * 10) / 10;
    } else if (total > 0) breakeven = 0;
    return {
      months: n,
      total,
      principal,
      rows: oldRows,
      oldPay,
      oldCost: Math.round(oldCost),
      oldOver: Math.round(oldCost - total),
      mins,
      newPay,
      newCost: Math.round(newCost),
      newOver: Math.round(newCost - total),
      save: Math.round(oldCost - newCost),
      breakeven,
    };
  }

  // Старые карты (дата платежа одной датой, план «минимум/вся выписка») → дни месяца и «есть ли льгота»
  function migrateCard(card) {
    const c = { ...card };
    if (!has(c.payDay) && c.dueDate) c.payDay = fromKey(c.dueDate).getDate();
    if (!has(c.statementDay) && has(c.payDay)) {
      const s = addDays(dayInMonth(2027, 0, c.payDay), -bankOf(c).payOffset);
      c.statementDay = fromKey(s).getDate();
      c.payDay = c.payDay; // день платежа вписан пользователем — оставляем его
    }
    if (c.grace === undefined) c.grace = c.bank === "alfa" ? Boolean(c.graceEnd) : c.plan === "full";
    delete c.dueDate;
    delete c.plan;
    delete c.statementDebt;
    delete c.graceDebt;
    return c;
  }

  const api = { BANKS, bankOf, cardMin, cardMinAuto, cardRate, payDayOf, payDates, nextStatement, cardEvents, annuity, monthsToPay, presentValue, loanTerms, debtList, minimumPath, monthlyFlow, payoffPlan, refinance, migrateCard };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Debts = api;
})(typeof window !== "undefined" ? window : globalThis);
