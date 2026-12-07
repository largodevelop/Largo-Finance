// Сколько можно тратить на жизнь: доходы минус обязательные платежи, план по долгам, цели со сроком и взнос в накопления.
// Остаток делится на дни и категории. Траты этого месяца показывают, сколько осталось на каждую категорию.
// Чистые функции: окно (window.Budget) и тесты (require).
(function (root) {
  "use strict";

  const node = typeof module !== "undefined" && module.exports;
  const D = node ? require("./debts.js") : root.Debts;
  const G = node ? require("./goals.js") : root.Goals;
  const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
  const money = (v) => Math.round(num(v));

  // Категории те же, что у расходов. «Другое» — запас на непредвиденное.
  const CATEGORIES = ["Еда", "Транспорт", "Здоровье", "Дом", "Техника", "Другое"];
  const SHARES = { Еда: 45, Транспорт: 15, Здоровье: 5, Дом: 10, Техника: 5, Другое: 20 };

  function pad(n) {
    return String(n).padStart(2, "0");
  }
  function todayKey() {
    const d = new Date();
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
  function daysInMonth(key) {
    const [y, m] = key.split("-").map(Number);
    return new Date(y, m, 0).getDate();
  }

  function shares(settings) {
    const s = Object.assign({}, SHARES, (settings && settings.spendShares) || {});
    const out = {};
    for (const c of CATEGORIES) out[c] = Math.max(0, num(s[c]));
    const total = CATEGORIES.reduce((sum, c) => sum + out[c], 0);
    if (!total) return { ...SHARES };
    return out;
  }

  // Взнос в накопления в месяц: процент от того, что остаётся после обязательного, или своя сумма.
  // Когда подушка собрана и целей без срока нет — копить незачем, всё идёт на жизнь.
  function saveWanted(data, after, today) {
    const s = (data && data.settings) || {};
    const c = G.cushion(data);
    const undated = ((data && data.goals) || []).some((g) => !g.by && !G.goalStatus(g, today).done);
    if (!c.left && !undated) return 0;
    if (s.saveMode === "amount") return Math.max(0, money(s.saveAmount));
    const pct = s.savePct === undefined || s.savePct === "" ? 20 : Math.max(0, Math.min(100, num(s.savePct)));
    return Math.max(0, Math.round((after * pct) / 100));
  }

  function budget(data, today, rentDaily) {
    const day = today || todayKey();
    const s = (data && data.settings) || {};
    const plan = D.payoffPlan(data, s.payoffMonths || 12, rentDaily, day);
    const flow = plan.flow;
    const debts = plan.total ? plan.need : 0;
    const dated = ((data && data.goals) || []).filter((g) => g.by).map((g) => G.goalStatus(g, day)).filter((st) => !st.done);
    const goals = dated.reduce((sum, st) => sum + st.perMonth, 0);
    const after = flow.free - debts - goals; // на жизнь и накопления
    const minDaily = Math.max(0, money(s.livingMin));
    const minMonth = minDaily * 30;
    let save = after > 0 ? Math.min(after, saveWanted(data, after, day)) : 0;
    let living = Math.max(0, after - save);
    if (living < minMonth) {
      // Минимум на жизнь важнее накоплений
      save = Math.max(0, after - minMonth);
      living = Math.max(living, Math.min(minMonth, Math.max(0, after)));
    }
    const short = Math.max(0, minMonth - Math.max(0, after)); // не хватает даже на минимум
    const plannedMonth = Math.max(living, minMonth); // сколько закладывать в прогноз
    const sh = shares(s);
    const total = CATEGORIES.reduce((sum, c) => sum + sh[c], 0);

    // Этот месяц: лимит категории, сколько потрачено, сколько осталось в день до конца месяца
    const month = day.slice(0, 7);
    const dim = daysInMonth(day);
    const daysLeft = dim - Number(day.slice(8, 10)) + 1;
    const spentBy = {};
    for (const e of (data && data.expenses) || []) {
      if (!e.date || !e.date.startsWith(month)) continue;
      const c = CATEGORIES.includes(e.category) ? e.category : "Другое";
      spentBy[c] = (spentBy[c] || 0) + money(e.amount);
    }
    const monthLimit = (plannedMonth / 30) * dim;
    const cats = CATEGORIES.map((name) => {
      const share = sh[name] / total;
      const limit = Math.round(monthLimit * share);
      const spent = spentBy[name] || 0;
      const left = limit - spent;
      return { name, share: Math.round(share * 100), daily: Math.round((plannedMonth / 30) * share), limit, spent, left, perDay: Math.max(0, Math.floor(left / daysLeft)), over: left < 0 };
    });
    const spent = cats.reduce((sum, c) => sum + c.spent, 0);
    const limit = Math.round(monthLimit);
    return {
      income: flow.income + flow.rent,
      bills: flow.bills,
      debts,
      goals,
      after,
      save,
      living,
      plannedMonth,
      daily: Math.round(plannedMonth / 30),
      minDaily,
      short,
      cats,
      month: { limit, spent, left: limit - spent, daysLeft, perDay: Math.max(0, Math.floor((limit - spent) / daysLeft)) },
    };
  }

  // Куда уходят деньги за месяц: обязательные платежи (по плану), долги (обязательные платежи), траты по категориям (по факту).
  // month — "YYYY-MM". Мелочь сверх max пунктов сливается в «Остальное».
  function outflows(data, month, max = 9) {
    const items = [];
    for (const b of (data && data.bills) || []) {
      const amount = money(b.amount);
      if (amount > 0) items.push({ name: b.name || "Платёж", amount, kind: "bill" });
    }
    const debts = D.debtList(data).reduce((sum, d) => sum + (d.min || 0), 0);
    if (debts > 0) items.push({ name: "Долги", amount: Math.round(debts), kind: "debt" });
    const spent = {};
    for (const e of (data && data.expenses) || []) {
      if (!e.date || !e.date.startsWith(month)) continue;
      const c = CATEGORIES.includes(e.category) ? e.category : "Другое";
      spent[c] = (spent[c] || 0) + money(e.amount);
    }
    for (const c of CATEGORIES) if (spent[c] > 0) items.push({ name: c, amount: spent[c], kind: "spend" });
    items.sort((a, b) => b.amount - a.amount);
    let list = items;
    if (items.length > max) {
      const rest = items.slice(max - 1).reduce((sum, i) => sum + i.amount, 0);
      list = [...items.slice(0, max - 1), { name: "Остальное", amount: rest, kind: "rest" }];
    }
    const total = list.reduce((sum, i) => sum + i.amount, 0);
    return { total, items: list.map((i) => ({ ...i, weight: total ? Math.round((i.amount / total) * 1000) / 10 : 0 })) };
  }

  const api = { budget, outflows, shares, CATEGORIES, SHARES };
  if (node) module.exports = api;
  else root.Budget = api;
})(typeof window !== "undefined" ? window : globalThis);
