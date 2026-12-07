// Подушка безопасности и цели. Накопления — счета вида «Накопления»: они не считаются свободными деньгами.
// Подушка = накопления минус то, что отложено на цели. Чистые функции: окно (window.Goals) и тесты (require).
(function (root) {
  "use strict";

  const D = typeof module !== "undefined" && module.exports ? require("./debts.js") : root.Debts;
  const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
  const money = (v) => Math.round(num(v));

  function pad(n) {
    return String(n).padStart(2, "0");
  }
  function fromKey(key) {
    const [y, m, d] = String(key).split("-").map(Number);
    return new Date(y, (m || 1) - 1, d || 1);
  }
  function toKey(d) {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
  // Сколько месяцев до даты (не меньше 1, неполный месяц — целый)
  function monthsUntil(today, date) {
    const a = fromKey(today);
    const b = fromKey(date);
    let m = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
    if (b.getDate() > a.getDate()) m += 1;
    return Math.max(1, m);
  }
  function addMonths(today, n) {
    const d = fromKey(today);
    d.setDate(1);
    d.setMonth(d.getMonth() + Math.max(0, Math.ceil(n)));
    return toKey(d);
  }

  const savingsTotal = (data) => ((data && data.accounts) || []).filter((a) => a.kind === "savings").reduce((s, a) => s + money(a.balance), 0);
  const goalsSaved = (data) => ((data && data.goals) || []).reduce((s, g) => s + Math.max(0, money(g.saved)), 0);

  // Обязательные траты в месяц: регулярные платежи и обязательное по долгам (минимумы, платежи по кредитам)
  function mandatoryMonthly(data) {
    const bills = ((data && data.bills) || []).reduce((s, b) => s + money(b.amount), 0);
    const debts = D.debtList(data).reduce((s, d) => s + (d.min || 0), 0);
    return { bills, debts, total: bills + debts };
  }

  function cushion(data) {
    const s = (data && data.settings) || {};
    const monthly = mandatoryMonthly(data);
    const months = num(s.cushionMonths) || 6;
    const custom = s.cushionMode === "custom" && money(s.cushionAmount) > 0;
    const target = custom ? money(s.cushionAmount) : Math.round(monthly.total * months);
    const saved = Math.max(0, savingsTotal(data) - goalsSaved(data));
    return {
      target,
      saved,
      left: Math.max(0, target - saved),
      months: custom ? null : months,
      monthly,
      covers: monthly.total > 0 ? saved / monthly.total : null, // на сколько месяцев обязательных трат хватит
      pct: target > 0 ? Math.min(100, Math.round((saved / target) * 100)) : 0,
      // откладывается больше, чем лежит на счетах «Накопления» — где-то расхождение
      short: goalsSaved(data) > savingsTotal(data),
    };
  }

  function goalStatus(goal, today) {
    const target = money(goal.target);
    const saved = Math.max(0, money(goal.saved));
    const left = Math.max(0, target - saved);
    const months = goal.by ? monthsUntil(today, goal.by) : null;
    return {
      target,
      saved,
      left,
      done: target > 0 && left === 0,
      months,
      late: Boolean(goal.by && goal.by < today && left > 0),
      perMonth: months && left ? Math.ceil(left / months) : 0,
      pct: target > 0 ? Math.min(100, Math.round((saved / target) * 100)) : 0,
    };
  }

  // Сколько можно откладывать: свободно в месяц после обязательного и плана погашения долгов.
  // Цели со сроком забирают своё; остаток идёт на подушку и цели без срока — по очереди, подушка первой.
  // living — сколько в месяц уходит на жизнь (из бюджета): копится только то, что остаётся после неё
  function savingsPlan(data, today, rentDaily, living = 0) {
    const plan = D.payoffPlan(data, (data && data.settings && data.settings.payoffMonths) || 12, rentDaily, today);
    const spare = (plan.total ? plan.diff : plan.flow.free) - Math.max(0, num(living));
    const goals = ((data && data.goals) || []).map((g) => ({ goal: g, st: goalStatus(g, today) }));
    const dated = goals.filter((x) => x.goal.by && !x.st.done);
    const datedNeed = dated.reduce((s, x) => s + x.st.perMonth, 0);
    let rest = Math.max(0, spare - datedNeed);
    const c = cushion(data);
    const queue = [{ id: "cushion", left: c.left }, ...goals.filter((x) => !x.goal.by && !x.st.done).map((x) => ({ id: x.goal.id, left: x.st.left }))];
    // Очередь: каждая следующая цель начинается, когда закрыта предыдущая
    const eta = {};
    let monthsUsed = 0;
    for (const q of queue) {
      if (!q.left) {
        eta[q.id] = today;
        continue;
      }
      if (rest <= 0) {
        eta[q.id] = null;
        continue;
      }
      monthsUsed += q.left / rest;
      eta[q.id] = addMonths(today, monthsUsed);
    }
    return { spare, datedNeed, enough: spare >= datedNeed, rest, perMonthFree: rest, eta, cushion: c };
  }

  const api = { cushion, goalStatus, savingsPlan, mandatoryMonthly, savingsTotal, goalsSaved, monthsUntil };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Goals = api;
})(typeof window !== "undefined" ? window : globalThis);
