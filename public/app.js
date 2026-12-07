// Largo Finance — окно приложения.
(function () {
  "use strict";

  const F = window.Forecast;
  const D = window.Debts;
  const G = window.Goals;
  const B = window.Budget;
  const S = window.Statement;
  const api = window.largo || null;

  // ---------- утилиты ----------
  const $ = (id) => document.getElementById(id);
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const uid = () => Math.random().toString(36).slice(2, 10);
  const nf = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 0 });
  const pf = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 });
  function rub(v, sign = false) {
    const n = Math.round(Number(v) || 0);
    const body = `${nf.format(Math.abs(n))}\u00a0₽`;
    if (n < 0) return `−${body}`;
    return sign && n > 0 ? `+${body}` : body;
  }
  const MONTHS = ["янв.", "февр.", "марта", "апр.", "мая", "июня", "июля", "авг.", "сент.", "окт.", "нояб.", "дек."];
  const MONTHS_FULL = ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"];
  const MONTHS_GEN = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
  const WEEKDAYS = ["воскресенье", "понедельник", "вторник", "среда", "четверг", "пятница", "суббота"];
  function shortDate(key) {
    const d = F.fromKey(key);
    return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
  }
  function longDate(key) {
    const d = F.fromKey(key);
    return `${d.getDate()} ${MONTHS_GEN[d.getMonth()]}, ${WEEKDAYS[d.getDay()]}`;
  }
  const numDate = (key) => {
    const d = F.fromKey(key);
    return `${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}`;
  };
  const todayKey = () => F.toKey(new Date());
  function parseMoney(text) {
    const clean = String(text ?? "").replace(/[\s\u00a0₽]/g, "").replace(",", ".").replace("−", "-");
    if (clean === "") return null;
    const n = Number(clean);
    return Number.isFinite(n) ? n : NaN;
  }
  function plural(n, one, few, many) {
    const a = Math.abs(n) % 100;
    const b = a % 10;
    if (a > 10 && a < 20) return many;
    if (b > 1 && b < 5) return few;
    if (b === 1) return one;
    return many;
  }

  // ---------- данные ----------
  const BANKS = [
    ["tbank", "Т-Банк"],
    ["alfa", "Альфа-Банк"],
    ["other", "Другой"],
  ];
  const ACCOUNT_KINDS = [
    ["card", "Карта"],
    ["cash", "Наличные"],
    ["savings", "Накопления"],
  ];
  const LOAN_KINDS = [
    ["credit", "Кредит"],
    ["installment", "Рассрочка"],
    ["person", "Долг человеку"],
  ];
  const CATEGORIES = ["Еда", "Транспорт", "Здоровье", "Дом", "Техника", "Другое"];

  function blank() {
    return { version: 1, accounts: [], incomes: [], cards: [], loans: [], bills: [], expenses: [], goals: [], paid: {}, rentbot: null, settings: { rentbotAuto: true, rentbotDaily: 0, rentbotFactor: 0.8, funpayInFree: true, horizon: 60, remindDays: [7, 3, 1], quietOn: true, quietFrom: "23:00", quietTo: "09:00", notifyGap: true, notifyGrace: true, autostart: true, payoffMonths: 12, cushionMode: "months", cushionMonths: 6, cushionAmount: 0, rentbotOn: true, onboarded: false } };
  }
  function migrate(raw) {
    const data = Object.assign(blank(), raw || {});
    for (const key of ["accounts", "incomes", "cards", "loans", "bills", "expenses", "goals"]) if (!Array.isArray(data[key])) data[key] = [];
    data.paid = data.paid && typeof data.paid === "object" ? data.paid : {};
    data.settings = Object.assign(blank().settings, data.settings || {});
    data.cards = data.cards.map(D.migrateCard);
    // Уже заполненные данные — начальная настройка не нужна
    if (!raw || !raw.settings || raw.settings.onboarded === undefined) data.settings.onboarded = ["accounts", "incomes", "cards", "loans", "bills"].some((k) => data[k].length);
    return data;
  }

  let data = blank();
  let saveTimer = null;
  function commit() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      if (!api) return;
      const res = await api.save(data);
      if (!res || !res.ok) toast(`Не сохранилось: ${(res && res.error) || "ошибка записи"}`);
    }, 250);
    render();
  }

  // Записать сразу, не дожидаясь паузы (перед «Проверить сейчас»: главный процесс читает файл)
  async function flushSave() {
    if (!api) return;
    clearTimeout(saveTimer);
    await api.save(data);
  }

  let toastTimer = null;
  function toast(text) {
    const el = $("toast");
    el.textContent = text;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (el.hidden = true), 3200);
  }

  // ---------- навигация ----------
  const ICONS = {
    home: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
    incomes: '<path d="M12 3v18"/><path d="M17 8c0-2-2-3-5-3s-5 1-5 3 2 3 5 3 5 1 5 3-2 3-5 3-5-1-5-3"/>',
    accounts: '<rect x="3" y="6" width="18" height="13" rx="2.5"/><path d="M3 10h14a4 4 0 0 1 4 4"/><circle cx="16.5" cy="14.5" r="1"/>',
    debts: '<rect x="2" y="5" width="20" height="14" rx="3"/><path d="M2 10h20M6 15h4"/>',
    start: '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.5 2.5L16 9.5"/>',
    goals: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2"/>',
    expenses: '<path d="M4 4h16v16l-3-2-3 2-2-2-2 2-3-2-3 2z"/><path d="M8 9h8M8 13h5"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
  };
  const NAV_MAIN = [
    ["home", "Сводка"],
    ["expenses", "Расходы"],
    ["debts", "Долги"],
    ["incomes", "Доходы"],
    ["accounts", "Счета"],
    ["goals", "Цели"],
  ];
  const NAV_SETUP = [["settings", "Настройки"]];
  let view = "home";

  function icon(name) {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;
  }
  function renderNav() {
    const counts = { accounts: data.accounts.length, incomes: data.incomes.length, debts: data.cards.length + data.loans.length, goals: data.goals.length };
    const item = ([id, label]) =>
      `<button type="button" class="nav-item${view === id ? " is-active" : ""}" data-nav="${id}">${icon(id)}<span>${label}</span>${counts[id] ? `<span class="nav-count">${counts[id]}</span>` : ""}</button>`;
    $("nav-main").innerHTML = (data.settings.onboarded ? NAV_MAIN : [["start", "Начало"], ...NAV_MAIN]).map(item).join("");
    $("nav-setup").innerHTML = NAV_SETUP.map(item).join("");
  }
  document.addEventListener("click", (event) => {
    const nav = event.target.closest("[data-nav]");
    if (nav && nav.dataset.nav !== view) {
      view = nav.dataset.nav;
      render(true);
    }
  });

  // ---------- Rent Bot ----------
  // Последний ответ /api/finance/summary хранится в data.rentbot: без Rent Bot прогноз считается по нему.
  let rbLive = null; // результат последнего опроса: { ok, text }
  const rbData = () => F.rentbotInfo(data).rb;
  const rbAuto = () => F.rentbotInfo(data).auto;
  const rbDaily = () => F.rentbotInfo(data).daily;
  const funpayRub = () => F.rentbotInfo(data).funpay;
  const forecastInput = () => F.prepare(data);
  const budgetNow = () => B.budget(data, todayKey(), fc ? fc.rentDaily : 0);
  function hhmm(ms) {
    const d = new Date(ms);
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  }
  const rbOn = () => data.settings.rentbotOn !== false;
  function rbStatus() {
    if (!rbOn()) return "";
    const rb = rbData();
    if (rbLive && rbLive.ok) return `Rent Bot подключён, обновлено в ${hhmm(rbLive.at)}`;
    if (rbLive && !rbLive.ok) return rb ? `${rbLive.text} Данные от ${numDate(F.toKey(new Date(rb.at)))} ${hhmm(rb.at)}` : rbLive.text;
    if (rb) return `Rent Bot: данные от ${numDate(F.toKey(new Date(rb.at)))} ${hhmm(rb.at)}`;
    return rbDaily() > 0 ? `Rent Bot: ${rub(rbDaily())} в день, вручную` : "Rent Bot не подключён";
  }
  function applyRentbot(res) {
    if (!res || !rbOn()) return;
    rbLive = res;
    if (res.ok) {
      data.rentbot = {
        at: res.at,
        avgNet30: Number(res.avgNet30) || 0,
        total30: res.total30 || {},
        days: res.days.slice(-90).map((d) => ({ date: d.date, net: Number(d.net) || 0, gross: Number(d.gross) || 0, refunds: Number(d.refunds) || 0, orders: Number(d.orders) || 0 })),
        balance: res.balance ? { totalRub: res.balance.totalRub ?? null, availableRub: res.balance.availableRub ?? null } : null,
      };
      return commit();
    }
    render(false);
  }

  // ---------- общий рендер ----------
  let fc = null;
  function render(fresh = false) {
    fc = F.forecast(forecastInput(), todayKey(), Number(data.settings.horizon) || 60);
    renderNav();
    const main = $("main");
    const html = { start: startHtml, home: homeHtml, incomes: incomesHtml, accounts: accountsHtml, debts: debtsHtml, goals: goalsHtml, expenses: expensesHtml, settings: settingsHtml }[view]();
    main.innerHTML = html;
    if (!fresh) main.querySelectorAll(".view-body").forEach((el) => (el.style.animation = "none"));
    if (view === "home") afterHome(fresh);
    if (view === "incomes") afterIncomes(fresh);
    $("foot-status").textContent = rbStatus();
  }

  function head(title, center = "", right = "") {
    return `<div class="view-head"><h1>${title}</h1><div>${center}</div><div class="head-right">${right}</div></div>`;
  }

  // ---------- Сводка ----------
  let homeFace = "money";
  let flipping = false;
  let calMonth = null; // "YYYY-MM-01"
  let calSel = null;
  let homeAnim = 0;

  function homeHtml() {
    const seg = `<div class="seg">${[["money", "Деньги"], ["cal", "Календарь"], ["chart", "График"]].map(([id, l]) => `<button type="button" data-face="${id}" class="${homeFace === id ? "is-on" : ""}">${l}</button>`).join("")}</div>`;
    const right = `<button type="button" class="btn" data-act="expense-add">Добавить расход</button>`;
    return `${head("Сводка", seg, right)}<div class="view-body home-body">${heroHtml()}${kpisHtml()}<div class="home-flip" id="home-flip">${homeFace === "money" ? moneyFace() : homeFace === "chart" ? chartFace() : calFace()}</div></div>`;
  }

  function gapLine() {
    const g = fc.firstGap;
    if (!g) {
      const total = data.accounts.length + data.cards.length + data.bills.length + data.incomes.length;
      return total ? `<p class="gap-line">На ${fc.series.length - 1} дней вперёд денег хватает. Минимум ${rub(fc.low.balance)} — ${shortDate(fc.low.date)}</p>` : `<p class="gap-line muted">Добавь счета, доходы и платежи — здесь появится прогноз.</p>`;
    }
    const rentNote = fc.rentDaily ? ` Rent Bot уже учтён: ${rub(fc.rentDaily)} в день.` : "";
    return `<p class="gap-line">${shortDate(g.date)} не хватит <b class="num bad">${rub(g.amount)}</b> на «${esc(g.event.name)}». Нужно ещё ${rub(g.perDay)} в день, ${g.days} ${plural(g.days, "день", "дня", "дней")}.${rentNote}</p>`;
  }

  function upcomingRows(wide) {
    const list = fc.events.filter((e) => e.kind === "out").slice(0, wide ? 12 : 8);
    if (!list.length) return `<p class="empty">Платежей нет.</p>`;
    return list
      .map(
        (e) => `<div class="row${wide ? " pay-row" : ""}"${wide ? "" : ' style="grid-template-columns:44px 1fr auto auto"'}>
        <span class="code muted">${numDate(e.date)}</span>
        <span>${esc(e.name)}${e.estimate ? ' <span class="muted">≈</span>' : ""}</span>
        <span class="num r">${rub(e.amount)}</span>
        ${wide ? `<span class="num r muted pay-after${e.after < 0 ? " bad" : ""}">${rub(e.after)}</span>` : ""}
        <span class="act"><button type="button" class="btn mini" data-pay="${esc(e.key)}">Оплачено</button></span>
      </div>`
      )
      .join("");
  }

  function cardsBlock() {
    if (!data.cards.length) return `<p class="empty">Карт нет. <button type="button" class="btn mini" data-act="card-add">Добавить</button></p>`;
    return data.cards
      .map((c) => {
        const used = c.limit > 0 ? Math.min(100, Math.round((c.debt / c.limit) * 100)) : 0;
        let note = "";
        let bad = false;
        const next = D.payDates(c, todayKey(), F.addDays(todayKey(), 45))[0];
        if (c.grace && c.bank === "alfa" && c.graceEnd) {
          const left = F.daysBetween(todayKey(), c.graceEnd);
          bad = left <= 14;
          note = left >= 0 ? `без процентов ещё ${left} ${plural(left, "день", "дня", "дней")}, до ${shortDate(c.graceEnd)}` : `льготный период закончился ${shortDate(c.graceEnd)}`;
        } else if (c.grace && next) note = `всю выписку до ${shortDate(next)}, без процентов`;
        else if (next && c.debt > 0) note = `минимум ${rub(D.cardMin(c))} до ${shortDate(next)}`;
        else if (!next) note = "не указан день выписки";
        return `<div class="card-line"><div class="top"><span>${esc(c.name)}</span><span class="num">${c.limit ? `${rub(c.debt)} из ${nf.format(c.limit)}` : rub(c.debt)}</span></div>
          <div class="bar${bad ? " is-bad" : ""}"><i style="width:${c.limit ? used : 0}%"></i></div><small class="${c.grace && c.debt > 0 && (c.bank !== "alfa" || c.graceEnd) ? "warn" : ""}">${note}</small></div>`;
      })
      .join("");
  }

  // ---- «Деньги»: блоки-подсказки ----
  const MONTH_TO = ["январю", "февралю", "марту", "апрелю", "маю", "июню", "июлю", "августу", "сентябрю", "октябрю", "ноябрю", "декабрю"];
  function targetMonth(months) {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() + Number(months));
    return `${MONTH_TO[d.getMonth()]} ${d.getFullYear()}`;
  }
  // ₽ мельче цифр — для крупных сумм
  function big(v) {
    return `${nf.format(Math.round(v))}<span class="rub">₽</span>`;
  }
  function monthNet() {
    const today = todayKey();
    const end = F.toKey(new Date(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 0));
    const list = fc.events.filter((e) => e.date <= end);
    const inc = Math.round(list.filter((e) => e.kind === "in").reduce((s, e) => s + e.amount, 0) + fc.rentDaily * F.daysBetween(today, end));
    const out = list.filter((e) => e.kind === "out").reduce((s, e) => s + e.amount, 0) + Math.round(fc.livingDaily * F.daysBetween(today, end));
    return { inc, out, net: inc - out };
  }
  // Главный блок: не хватает денег — «Нужно заработать к дате», хватает — «Можно тратить сегодня»
  function heroHtml() {
    const g = fc.firstGap;
    const b = budgetNow();
    const total = data.accounts.length + data.cards.length + data.bills.length + data.incomes.length + data.loans.length;
    if (!total) return `<section class="panel hero"><div class="hero-main"><span class="hero-label">Можно тратить сегодня</span><b class="hero-big num">—</b><p>Добавь счета, доходы и платежи: здесь появится, сколько можно тратить в день и хватит ли денег на платежи.</p></div></section>`;
    const m = monthNet();
    const month = `До конца месяца придёт ${rub(m.inc)}, уйдёт ${rub(m.out)}.`;
    const rent = !rbOn() ? "" : fc.rentDaily ? ` Rent Bot учтён: ${rub(fc.rentDaily)} в день.` : "";
    if (g) {
      const live = b.minDaily || b.month.perDay;
      return `<section class="panel hero is-bad"><div class="hero-main"><span class="hero-label">Нужно заработать к ${shortDate(g.date)}</span><b class="hero-big num">${big(g.amount)}</b>
          <p>Иначе не хватит на «${esc(g.event.name)}». Это ${rub(g.perDay)} в день, ${g.days} ${plural(g.days, "день", "дня", "дней")}.</p><p class="muted">${month}${rent}</p></div>
        <div class="hero-side hero-side-one"><span class="hero-label">Пока не закроешь, на жизнь</span><b class="num hero-mid">${nf.format(live)}<span class="rub">₽ в день</span></b><span class="muted">${b.minDaily ? "минимум из настроек" : "по плану трат"}, накопления на паузе</span></div></section>`;
    }
    const cats = b.cats
      .filter((c) => c.limit > 0 || c.spent > 0)
      .map((c) => {
        const pct = c.over ? 100 : c.limit > 0 ? Math.max(0, Math.round((c.left / c.limit) * 100)) : 0; // сколько лимита осталось
        return `<div class="hero-cat"><span>${esc(c.name)}</span><span class="bar${c.over ? " is-bad" : ""}"><i style="width:${pct}%"></i></span><b class="num${c.over ? " bad" : ""}">${rub(c.perDay)}</b></div>`;
      })
      .join("");
    const low = `На ${fc.series.length - 1} дней вперёд хватает. Меньше всего останется ${shortDate(fc.low.date)}: ${rub(fc.low.balance)}.`;
    return `<section class="panel hero${b.month.left < 0 ? " is-bad" : ""}"><div class="hero-main"><span class="hero-label">Можно тратить сегодня</span><b class="hero-big num">${big(b.month.perDay)}</b>
        <p>${rub(Math.max(0, b.month.left))} до конца месяца, ${b.month.daysLeft} ${plural(b.month.daysLeft, "день", "дня", "дней")}. ${month}</p><p class="muted">${low}${b.save ? ` В накопления — ${rub(b.save)} в месяц.` : ""}${rent}</p></div>
      <div class="hero-side">${cats}<span class="muted hero-note">осталось в день по категориям</span></div></section>`;
  }
  function kpisHtml() {
    const debts = D.debtList(data).reduce((s, d) => s + d.balance, 0);
    const months = Number(data.settings.payoffMonths) || 12;
    const c = G.cushion(data);
    const days = c.covers === null ? null : Math.round(c.covers * 30);
    const cushion = days === null ? "—" : days < 90 ? `${days} ${plural(days, "день", "дня", "дней")}` : `${pf.format(Math.round(c.covers * 10) / 10)} мес.`;
    const fourth = !rbOn()
      ? `<div class="kpi"><span>Обязательно в месяц</span><b class="num">${big(G.mandatoryMonthly(data).total)}</b><small>платежи и долги</small></div>`
      : rbData()
        ? `<div class="kpi"><span>Rent Bot, 30 дней</span><b class="num acc">${big(rbData().total30.net || 0)}</b><small>${rub(rbData().avgNet30)} в день</small></div>`
        : `<div class="kpi"><span>Rent Bot, 30 дней</span><b class="num acc">${big(fc.rentDaily * 30)}</b><small>${fc.rentDaily ? "прогноз" : "не подключён"}</small></div>`;
    return `<div class="kpis" style="grid-template-columns:repeat(4,minmax(0,1fr))">
      <div class="kpi"><span>Свободно сейчас</span><b class="num">${big(fc.start)}</b><small>${data.accounts.length ? `${data.accounts.length} ${plural(data.accounts.length, "счёт", "счёта", "счетов")}${funpayRub() ? " и FunPay" : ""}` : funpayRub() ? "FunPay" : "добавь счета"}</small></div>
      <div class="kpi is-click" data-nav="debts"><span>Долги</span><b class="num">${big(debts)}</b><small>${debts ? `без долгов к ${targetMonth(months)}` : "долгов нет"}</small></div>
      <div class="kpi is-click" data-nav="goals"><span>Подушка</span><b class="num">${cushion}</b><small>${c.months ? `цель — ${c.months} мес. обязательных трат` : `цель — ${rub(c.target)}`}</small></div>
      ${fourth}
    </div>`;
  }
  function coversText(m) {
    if (m < 1) return `${Math.max(0, Math.round(m * 30))} ${plural(Math.max(0, Math.round(m * 30)), "день", "дня", "дней")}`;
    const r = Math.round(m * 10) / 10;
    return `${pf.format(r)} мес.`;
  }
  function moneyFace() {
    const plan = D.payoffPlan(data, Number(data.settings.payoffMonths) || 12, fc.rentDaily, todayKey());
    const foot = plan.total ? `<div class="cards-foot"><span>План: ${rub(plan.need)} в месяц${plan.diff < 0 ? `, <span class="bad">не хватает ${rub(-plan.diff)}</span>` : ""}</span><button type="button" class="btn mini" data-nav="debts">Долги</button></div>` : "";
    return `<section class="panel home-left"><div class="panel-head"><h2>Ближайшие платежи</h2></div>
        <div class="thead pay-row"><span>Дата</span><span>Платёж</span><span class="r">Сумма</span><span class="r pay-after">Останется</span><span></span></div>
        <div class="scroll">${upcomingRows(true)}</div></section>
      <section class="panel home-right"><div class="panel-head"><h2>Кредитные карты</h2></div><div class="scroll">${cardsBlock()}</div>${foot}</section>`;
  }

  function chartFace() {
    const periods = [7, 30, 60]
      .map((d) => `<button type="button" data-horizon="${d}" class="${Number(data.settings.horizon) === d ? "is-on" : ""}">${d}д</button>`)
      .join(" / ");
    return `<section class="panel home-left">
        <div class="panel-head"><h2>Прогноз остатка</h2><span class="periods">${periods}</span><span class="right chart-total num">${rub(fc.series[fc.series.length - 1].balance)}</span></div>
        <div class="lc" id="chart"></div>
        ${gapLine()}
      </section>
      <div class="home-right">
        <section class="panel" style="flex:1"><div class="panel-head"><h2>Ближайшие платежи</h2></div><div class="scroll">${upcomingRows()}</div></section>
        <section class="panel"><div class="panel-head"><h2>Кредитные карты</h2></div>${cardsBlock()}</section>
      </div>`;
  }

  function chartPoints() {
    const byDay = new Map();
    for (const e of fc.events) {
      if (!byDay.has(e.date)) byDay.set(e.date, []);
      byDay.get(e.date).push(e);
    }
    return fc.series.map((s) => ({ key: s.date, label: shortDate(s.date), val: s.balance, events: byDay.get(s.date) || [] }));
  }

  function afterHome(fresh) {
    if (homeFace !== "chart") return;
    if (fresh) homeAnim += 1;
    window.LargoChart.draw($("chart"), chartPoints(), {
      animKey: `${homeAnim}|${data.settings.horizon}`,
      ariaLabel: "Прогноз остатка по дням. Стрелки влево и вправо двигают линию.",
      tip: (p) => {
        const rows = p.events.map((e) => `<span class="lc-tip-row">${esc(e.name)}<b>${e.kind === "in" ? "+" : "−"}${rub(e.amount)}</b></span>`).join("");
        return `<strong>${esc(longDate(p.key))}</strong>${rows}<span class="lc-tip-row">Останется<b class="${p.val < 0 ? "bad" : ""}">${rub(p.val)}</b></span>`;
      },
      onPick: (p) => {
        calMonth = p.key.slice(0, 8) + "01";
        calSel = p.key;
        flipTo("cal");
      },
    });
  }

  // Переворот нижней области — как setMarketOpen в Rent Bot
  function flipTo(face) {
    if (face === homeFace || flipping) return;
    const el = $("home-flip");
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!el || reduce || typeof el.animate !== "function") {
      homeFace = face;
      render(true);
      return;
    }
    flipping = true;
    const base = "perspective(1400px) ";
    const out = el.animate([{ transform: `${base}rotateY(0deg)`, opacity: 1 }, { transform: `${base}rotateY(90deg)`, opacity: 0.3 }], { duration: 200, easing: "ease-in", fill: "forwards" });
    let swapped = false;
    const swap = () => {
      if (swapped) return;
      swapped = true;
      homeFace = face;
      homeAnim += 1;
      render(false);
      const next = $("home-flip");
      const back = next.animate([{ transform: `${base}rotateY(-90deg)`, opacity: 0.3 }, { transform: `${base}rotateY(0deg)`, opacity: 1 }], { duration: 260, easing: "ease-out" });
      out.cancel();
      back.onfinish = back.oncancel = () => (flipping = false);
      setTimeout(() => (flipping = false), 400);
    };
    out.onfinish = swap;
    setTimeout(swap, 260); // окно в фоне — анимация может не тикать
  }

  // ---- календарь ----
  function calFace() {
    const today = todayKey();
    if (!calMonth) calMonth = today.slice(0, 8) + "01";
    const first = F.fromKey(calMonth);
    const y = first.getFullYear();
    const m = first.getMonth();
    const days = new Date(y, m + 1, 0).getDate();
    const lead = (first.getDay() + 6) % 7;
    const monthEvents = F.buildEvents(data, calMonth < today ? today : calMonth, Math.max(0, F.daysBetween(calMonth < today ? today : calMonth, F.toKey(new Date(y, m, days)))));
    const byDay = new Map();
    for (const e of monthEvents) {
      const d = byDay.get(e.date) || { in: 0, out: 0, list: [] };
      d[e.kind === "in" ? "in" : "out"] += e.amount;
      d.list.push(e);
      byDay.set(e.date, d);
    }
    const rentDaily = fc.rentDaily;
    const maxIn = Math.max(1, ...[...byDay.values()].map((d) => d.in + rentDaily));
    const gapDate = fc.firstGap ? fc.firstGap.date : "";
    let cells = "";
    for (let i = 0; i < lead; i += 1) cells += `<span class="cal-cell is-out"></span>`;
    for (let d = 1; d <= days; d += 1) {
      const key = F.toKey(new Date(y, m, d));
      const info = byDay.get(key) || { in: 0, out: 0 };
      const future = key > today;
      const income = info.in + (future ? rentDaily : 0);
      const heat = income > 0 ? Math.min(5, 1 + Math.floor((income / maxIn) * 4.99)) : 0;
      const cls = ["cal-cell", heat ? `cal-h${heat}` : "", key < today ? "is-past" : "", key === today ? "is-today" : "", key === calSel ? "is-sel" : "", key === gapDate ? "is-gap" : ""].filter(Boolean).join(" ");
      cells += `<button type="button" class="${cls}" data-day="${key}"><b>${d}</b>${income ? `<span class="cal-sum is-in">+${nf.format(income)}</span>` : ""}${info.out ? `<span class="cal-sum is-out">−${nf.format(info.out)}</span>` : ""}</button>`;
    }
    const sel = calSel || today;
    const dayInfo = byDay.get(sel);
    const point = fc.series.find((s) => s.date === sel);
    const list = dayInfo && dayInfo.list.length
      ? dayInfo.list
          .map((e) => `<div class="row" style="grid-template-columns:1fr auto auto"><span>${esc(e.name)}</span><span class="num r${e.kind === "in" ? " acc" : ""}">${e.kind === "in" ? "+" : ""}${rub(e.amount)}</span><span class="act">${e.kind === "out" ? `<button type="button" class="btn mini" data-pay="${esc(e.key)}">Оплачено</button>` : ""}</span></div>`)
          .join("")
      : `<p class="empty">В этот день платежей и поступлений нет.</p>`;
    return `<section class="panel home-left">
        <div class="cal-nav"><button type="button" class="cal-arrow" data-cal="-1" aria-label="Прошлый месяц">‹</button><h2>${MONTHS_FULL[m]} ${y}</h2><button type="button" class="cal-arrow" data-cal="1" aria-label="Следующий месяц">›</button></div>
        <div class="cal-wd"><span>пн</span><span>вт</span><span>ср</span><span>чт</span><span>пт</span><span>сб</span><span>вс</span></div>
        <div class="cal-grid">${cells}</div>
      </section>
      <div class="home-right"><section class="panel" style="flex:1">
        <div class="panel-head"><h2>${esc(longDate(sel))}</h2></div>
        <div class="scroll">${list}</div>
        ${point ? `<div class="row" style="grid-template-columns:1fr auto;margin-top:auto"><span class="muted">Останется к вечеру</span><span class="num r${point.balance < 0 ? " bad" : ""}">${rub(point.balance)}</span></div>` : ""}
      </section></div>`;
  }

  // ---------- Доходы ----------
  function incomesHtml() {
    const rows = data.incomes.length
      ? data.incomes
          .map(
            (i) => `<div class="row" style="grid-template-columns:1fr 140px 140px 150px"><span>${esc(i.name)}</span><span class="muted">${i.once ? `разово, ${shortDate(i.date)}` : `${i.day}-го числа`}</span><span class="num r">${rub(i.amount)}</span>
            <span class="act"><button type="button" class="btn mini" data-edit="incomes:${i.id}">Изменить</button><button type="button" class="btn mini btn-danger" data-del="incomes:${i.id}">Удалить</button></span></div>`
          )
          .join("")
      : `<p class="empty">Доходов нет. Добавь аванс и зарплату: сумму и число месяца.</p>`;
    const monthly = data.incomes.filter((i) => !i.once).reduce((s, i) => s + Number(i.amount || 0), 0);
    return `${head("Доходы", "", `<button type="button" class="btn" data-act="income-add">Добавить доход</button>`)}<div class="view-body">
      <div class="kpis" style="grid-template-columns:repeat(3,minmax(0,1fr))">
        <div class="kpi"><span>Зарплата и регулярные, в месяц</span><b class="num">${rub(monthly)}</b></div>
        ${rbOn() ? `<div class="kpi"><span>Rent Bot, в день</span><b class="num acc">${rub(rbDaily())}</b><small>${rbAuto() ? "среднее за 30 дней" : "вручную"}, в прогнозе ${Math.round(data.settings.rentbotFactor * 100)}%: ${rub(fc.rentDaily)}</small></div>` : `<div class="kpi"><span>Разовые поступления</span><b class="num">${rub(data.incomes.filter((i) => i.once && i.date >= todayKey()).reduce((s, i) => s + Number(i.amount || 0), 0))}</b><small>впереди</small></div>`}
        <div class="kpi"><span>Придёт за 30 дней</span><b class="num">${rub(fc.in30)}</b></div>
      </div>
      <section class="panel" style="flex:1"><div class="panel-head"><h2>Поступления</h2></div>
        <div class="thead" style="grid-template-columns:1fr 140px 140px 150px"><span>Название</span><span>Когда</span><span class="r">Сумма</span><span></span></div>
        <div class="scroll">${rows}</div></section>
      ${rbOn() ? rentbotPanel() : ""}
    </div>`;
  }

  function rbPoints() {
    return rbData()
      .days.slice(-30)
      .map((d) => ({ key: d.date, label: shortDate(d.date), val: d.net, day: d }));
  }
  function rentbotPanel() {
    const rb = rbData();
    const btn = `<button type="button" class="btn mini" data-act="rentbot">Изменить</button>`;
    if (!rb) {
      const why = rbLive && !rbLive.ok ? rbLive.text : "Ждём ответ от Rent Bot на этом компьютере.";
      return `<section class="panel"><div class="panel-head"><h2>Largo Rent Bot</h2><span class="right">${btn}</span></div>
        <p class="muted" style="font-size:13px">${esc(why)} Пока прибыль в день можно ввести вручную.</p></section>`;
    }
    return `<section class="panel" style="height:280px;flex:none"><div class="panel-head"><h2>Прибыль Rent Bot по дням</h2><span class="right rb-head"><span class="chart-total num">${rub(rb.total30.net || 0)}</span>${btn}</span></div>
      <div class="lc" id="rb-chart"></div></section>`;
  }
  let incAnim = 0;
  function afterIncomes(fresh) {
    if (!rbOn() || !rbData()) return;
    if (fresh) incAnim += 1;
    window.LargoChart.draw($("rb-chart"), rbPoints(), {
      animKey: String(incAnim),
      ariaLabel: "Прибыль Rent Bot за 30 дней. Стрелки влево и вправо двигают линию.",
      tip: (p) =>
        `<strong>${esc(longDate(p.key))}</strong><span class="lc-tip-row">Выручка<b>${rub(p.day.gross)}</b></span>${p.day.refunds ? `<span class="lc-tip-row">Возвраты<b>${rub(p.day.refunds)}</b></span>` : ""}<span class="lc-tip-row">Заказов<b>${p.day.orders}</b></span><span class="lc-tip-row">Прибыль<b>${rub(p.val)}</b></span>`,
    });
  }

  // ---------- Счета ----------
  function accountsHtml() {
    const kindName = Object.fromEntries(ACCOUNT_KINDS);
    const rows = data.accounts.length
      ? data.accounts
          .map(
            (a) => `<div class="row" style="grid-template-columns:1fr 140px 160px 150px"><span>${esc(a.name)}</span><span class="muted">${kindName[a.kind] || ""}</span><span class="num r">${rub(a.balance)}</span>
            <span class="act"><button type="button" class="btn mini" data-edit="accounts:${a.id}">Изменить</button><button type="button" class="btn mini btn-danger" data-del="accounts:${a.id}">Удалить</button></span></div>`
          )
          .join("")
      : `<p class="empty">Счетов нет. Добавь карты и наличные с текущим остатком.</p>`;
    return `${head("Счета", "", `<button type="button" class="btn" data-act="account-add">Добавить счёт</button>`)}<div class="view-body">
      <div class="kpis" style="grid-template-columns:repeat(3,minmax(0,1fr))">
        <div class="kpi is-main"><span>Свободно</span><b class="num">${rub(fc.start)}</b>${funpayRub() ? `<small>вместе с FunPay ${rub(funpayRub())}</small>` : ""}</div>
        <div class="kpi"><span>Накопления</span><b class="num">${rub(G.savingsTotal(data))}</b><small>подушка и цели, в прогнозе не тратятся</small></div>
        <div class="kpi"><span>Наличные</span><b class="num">${rub(data.accounts.filter((a) => a.kind === "cash").reduce((s, a) => s + Number(a.balance || 0), 0))}</b></div>
      </div>
      <section class="panel" style="flex:1"><div class="thead" style="grid-template-columns:1fr 140px 160px 150px"><span>Счёт</span><span>Вид</span><span class="r">Остаток</span><span></span></div><div class="scroll">${rows}</div></section>
    </div>`;
  }

  // ---------- Долги ----------
  function debtsHtml() {
    const bankName = Object.fromEntries(BANKS);
    const cardCols = "minmax(140px,1fr) 100px 90px 90px 90px 76px";
    const cards = data.cards.length
      ? data.cards
          .map((c) => {
            const pay = D.payDayOf(c);
            const days = c.statementDay ? `${c.statementDay} → ${pay || "?"}` : pay ? `платёж ${pay}-го` : "—";
            const grace = !c.grace ? "нет" : c.bank === "alfa" ? (c.graceEnd ? `до ${shortDate(c.graceEnd)}` : "есть, нет даты") : "есть";
            return `<div class="row is-click" data-edit="cards:${c.id}" title="Изменить" style="grid-template-columns:${cardCols}"><span class="cell2"><span>${esc(c.name)}</span><small class="muted">${bankName[c.bank] || ""}${c.limit ? `, лимит ${nf.format(c.limit)}` : ""}</small></span>
              <span class="num r">${rub(c.debt)}</span><span class="num r">${rub(D.cardMin(c))}</span><span class="r muted">${days}</span><span class="r muted">${grace}</span>
              <span class="act"><button type="button" class="btn mini btn-danger" data-del="cards:${c.id}">Удалить</button></span></div>`;
          })
          .join("")
      : `<p class="empty">Карт нет. Нужны банк, долг, день выписки и есть ли льготный период — остальное подставится само.</p>`;
    const kindName = Object.fromEntries(LOAN_KINDS);
    const loanCols = "minmax(140px,1fr) 100px 100px 60px 90px 76px";
    const loans = data.loans.length
      ? data.loans
          .map((l) => {
            const t = D.loanTerms(l);
            const person = l.kind === "person";
            const when = person ? (l.by ? `до ${shortDate(l.by)}` : "без срока") : Number.isFinite(t.left) ? `${t.left} мес.` : "не гасится";
            return `<div class="row is-click" data-edit="loans:${l.id}" title="Изменить" style="grid-template-columns:${loanCols}"><span class="cell2"><span>${esc(l.name)}</span><small class="muted">${kindName[l.kind || "credit"]}${t.rate ? `, ${pf.format(t.rate)}%` : ""}</small></span>
              <span class="num r">${rub(t.balance)}</span><span class="num r">${person ? "—" : rub(t.payment)}</span><span class="r muted">${person ? "—" : `${l.day}-го`}</span><span class="r muted">${when}</span>
              <span class="act"><button type="button" class="btn mini btn-danger" data-del="loans:${l.id}">Удалить</button></span></div>`;
          })
          .join("")
      : `<p class="empty">Кредитов, рассрочек и долгов людям нет.</p>`;
    const list = D.debtList(data);
    const total = list.reduce((s, d) => s + d.balance, 0);
    const mins = list.reduce((s, d) => s + (d.min || 0), 0);
    const people = list.filter((d) => d.type === "person").reduce((s, d) => s + d.balance, 0);
    const path = D.minimumPath(data);
    const pathText = !total ? "долгов нет" : Number.isFinite(path.months) ? `без долгов через ${path.months} мес., проценты ≈ ${rub(path.interest)}` : "минимумы не покрывают проценты";
    return `${head("Долги", "", `<button type="button" class="btn" data-act="statement">Загрузить выписку</button><button type="button" class="btn" data-act="loan-add">Добавить долг</button><button type="button" class="btn" data-act="refi">Сравнить кредит</button><button type="button" class="btn" data-act="card-add">Добавить карту</button>`)}<div class="view-body">
      <div class="kpis" style="grid-template-columns:repeat(3,minmax(0,1fr))">
        <div class="kpi is-main"><span>Долги всего</span><b class="num">${rub(total)}</b><small>карты ${rub(fc.cardDebt)}, кредиты ${rub(total - fc.cardDebt - people)}${people ? `, людям ${rub(people)}` : ""}</small></div>
        <div class="kpi"><span>Обязательно в месяц</span><b class="num">${rub(mins)}</b><small>минимумы по картам и платежи по кредитам</small></div>
        <div class="kpi"><span>Если платить только обязательное</span><b class="num">${!total ? "—" : Number.isFinite(path.months) ? `${path.months} мес.` : "∞"}</b><small>${pathText}</small></div>
      </div>
      <div class="debts-split">
        <div class="debts-left">
          <section class="panel" style="flex:1"><div class="panel-head"><h2>Кредитные карты</h2><span class="right muted" style="font-size:12px">нажми на строку, чтобы изменить</span></div>
            <div class="thead" style="grid-template-columns:${cardCols}"><span>Карта</span><span class="r">Долг</span><span class="r">Минимум</span><span class="r">Выписка, платёж</span><span class="r">Льгота</span><span></span></div>
            <div class="scroll">${cards}</div></section>
          <section class="panel" style="flex:0.8"><div class="panel-head"><h2>Кредиты, рассрочки, долги</h2></div>
            <div class="thead" style="grid-template-columns:${loanCols}"><span>Название</span><span class="r">Остаток</span><span class="r">Платёж</span><span class="r">День</span><span class="r">Осталось</span><span></span></div>
            <div class="scroll">${loans}</div></section>
        </div>
        ${planPanel()}
      </div>
    </div>`;
  }

  const PAYOFF_OPTS = [6, 12, 18, 24, 36];
  function planPanel() {
    const months = Number(data.settings.payoffMonths) || 12;
    const plan = D.payoffPlan(data, months, fc.rentDaily, todayKey());
    const periods = PAYOFF_OPTS.map((m) => `<button type="button" data-payoff="${m}" class="${months === m ? "is-on" : ""}">${m} мес</button>`).join(" / ");
    if (!plan.total) return `<section class="panel plan"><div class="panel-head"><h2>План погашения</h2></div><p class="empty">Долгов нет.</p></section>`;
    const rows = plan.rows
      .slice()
      .sort((a, b) => b.rate - a.rate)
      .map((r) => `<div class="row" style="grid-template-columns:1fr auto"><span class="cell2"><span>${esc(r.name)}</span><small class="muted">${rub(r.balance)}${r.rate ? `, ${pf.format(r.rate)}%` : r.type === "person" ? (r.by ? `, вернуть до ${shortDate(r.by)}` : ", без процентов") : ""}</small></span><span class="num r">${rub(r.need)}</span></div>`)
      .join("");
    const f = plan.flow;
    return `<section class="panel plan"><div class="panel-head"><h2>План погашения</h2></div>
      <div class="plan-target"><span>Без долгов к ${targetMonth(months)}</span><span class="periods">${periods}</span></div>
      <div class="plan-big"><b class="num">${rub(plan.need)}</b><span>вносить в месяц</span></div>
      <div class="scroll">${rows}</div>
      <div class="plan-sum">
        <div class="row" style="grid-template-columns:1fr auto"><span class="muted">Зарплата и регулярные доходы</span><span class="num r">${rub(f.income)}</span></div>
        ${rbOn() ? `<div class="row" style="grid-template-columns:1fr auto"><span class="muted">Rent Bot, ${Math.round((Number(data.settings.rentbotFactor) || 0.8) * 100)}% от средней</span><span class="num r">${rub(f.rent)}</span></div>` : ""}
        <div class="row" style="grid-template-columns:1fr auto"><span class="muted">Обязательные платежи</span><span class="num r">−${rub(f.bills)}</span></div>
        <div class="row" style="grid-template-columns:1fr auto"><span class="muted">На долги</span><span class="num r">−${rub(plan.need)}</span></div>
        <div class="row plan-total" style="grid-template-columns:1fr auto"><span>${plan.diff >= 0 ? "Остаётся в месяц" : "Не хватает в месяц"}</span><span class="num r ${plan.diff >= 0 ? "" : "bad"}">${rub(Math.abs(plan.diff))}</span></div>
      </div>
      <p class="muted plan-note">${plan.diff >= 0 ? `Когда долги закроются, эти ${rub(plan.need)} в месяц освободятся.` : `Нужно зарабатывать ещё ${rub(Math.ceil(-plan.diff / 30))} в день или взять срок дольше.`} Проценты за срок ≈ ${rub(plan.overpay)}.</p>
    </section>`;
  }

  // ---------- Начало: первая настройка ----------
  function startHtml() {
    const step = (n, title, text, done, buttons) => `<div class="start-step${done ? " is-done" : ""}">
        <span class="start-n num">${done ? "✓" : n}</span>
        <span class="cell2"><span>${title}</span><small class="muted">${text}</small></span>
        <span class="start-act">${buttons}</span></div>`;
    const btn = (act, label) => `<button type="button" class="btn mini" data-act="${act}">${label}</button>`;
    const cnt = (n, one, few, many) => (n ? `${n} ${plural(n, one, few, many)}` : "");
    const rb = data.settings.rentbotOn !== false;
    return `${head("Начало")}<div class="view-body"><section class="panel start">
      <div class="panel-head"><h2>Пять шагов, и прогноз готов</h2></div>
      ${step(1, "Счета", cnt(data.accounts.length, "счёт", "счёта", "счетов") || "Карты и наличные с остатком на сегодня.", data.accounts.length, btn("account-add", "Добавить счёт"))}
      ${step(2, "Доходы", cnt(data.incomes.length, "доход", "дохода", "доходов") || "Зарплата, аванс: сумма и число месяца.", data.incomes.length, btn("income-add", "Добавить доход"))}
      ${step(3, "Обязательные платежи", cnt(data.bills.length, "платёж", "платежа", "платежей") || "Аренда, связь, подписки.", data.bills.length, btn("bill-add", "Добавить платёж"))}
      ${step(4, "Кредитки и кредиты", cnt(data.cards.length + data.loans.length, "долг", "долга", "долгов") || "Если есть. Минимальный платёж посчитается сам.", data.cards.length + data.loans.length, btn("card-add", "Карта") + btn("loan-add", "Кредит"))}
      ${step(5, "Largo Rent Bot", rb ? "Прибыль подтянется сама, если бот запущен на этом компьютере." : "Не используется.", true, `<span class="periods"><button type="button" data-yn="rentbotOn:1" class="${rb ? "is-on" : ""}">есть</button> / <button type="button" data-yn="rentbotOn:0" class="${rb ? "" : "is-on"}">нет</button></span>`)}
      <div class="tip-foot"><button type="button" class="btn btn-primary" data-act="onboard-done">Готово</button><span class="muted" style="font-size:12px;align-self:center">Всё можно поменять потом в разделах слева.</span></div>
    </section></div>`;
  }

  // ---------- выписка банка ----------
  async function openStatement() {
    if (!api || !api.statementOpen) return toast("Выписка загружается только в приложении.");
    const res = await api.statementOpen();
    if (!res || res.canceled) return;
    if (!res.ok) return toast(res.error || "PDF не читается.");
    const st = S.parse(res.lines);
    if (!st) return toast("Не узнал выписку. Пока понимаю выписки по кредитным картам Т-Банка.");
    const same = data.cards.find((c) => (st.contract && c.contract === st.contract) || (st.last4 && c.last4 === st.last4)) || data.cards.find((c) => c.bank === st.bank);
    const known = new Set(data.expenses.map((e) => e.src).filter(Boolean));
    const fresh = st.buys.filter((b) => !known.has(buyKey(st, b)));
    drawerState = { kind: "statement", st, fresh, values: { card: same ? same.id : "new", buys: fresh.length > 0 }, custom: statementHtml };
    drawRender();
  }
  const buyKey = (st, b) => `stmt:${st.contract || st.last4}:${b.date}:${b.amount}:${b.desc}`;
  function statementHtml() {
    const { st, fresh, values: v } = drawerState;
    const feeSum = st.fees.reduce((s, f) => s + f.amount, 0);
    const row = (label, value, cls = "") => `<div class="row" style="grid-template-columns:1fr auto"><span class="muted">${label}</span><span class="num r ${cls}">${value}</span></div>`;
    const cards = [...data.cards.map((c) => [c.id, c.name]), ["new", "Новая карта"]];
    return `<h2>Выписка ${st.bank === "tbank" ? "Т-Банка" : "банка"}</h2>
      <p class="hint">Карта${st.last4 ? ` •${esc(st.last4)}` : ""}, выписка на ${shortDate(st.statementDate)}.</p>
      ${row(`Долг на ${shortDate(st.statementDate)}`, rub(st.debt), st.over ? "bad" : "")}
      ${st.over ? `<p class="err">Больше лимита на ${rub(st.over)}.</p>` : ""}
      ${row("Лимит", rub(st.limit))}
      ${row(`Минимальный платёж до ${shortDate(st.dueDate)}`, rub(st.minPayment))}
      ${st.interest ? row(`Проценты за месяц, около ${pf.format(st.rate)}% годовых`, rub(st.interest), "bad") : row("Проценты", "нет")}
      ${feeSum ? row(`Платы банку: ${st.fees.map((f) => esc(f.desc.replace(/^Плата за /, "").toLowerCase())).join(", ")}`, rub(feeSum)) : ""}
      ${row("Внесено за месяц", rub(st.paidIn))}
      ${st.interest ? `<p class="hint">Раз начислены проценты, льготного периода сейчас нет: в прогнозе — минимум и ставка из выписки.</p>` : ""}
      <label class="field"><span>Какую карту обновить</span><div class="seg is-small" style="flex-wrap:wrap">${cards.map(([id, l]) => `<button type="button" data-seg="card" data-val="${esc(JSON.stringify(id))}" class="${v.card === id ? "is-on" : ""}">${esc(l)}</button>`).join("")}</div></label>
      <label class="field"><span>Покупки в «Расходы»</span><div class="seg is-small">${[[true, fresh.length ? `Добавить ${fresh.length} на ${rub(fresh.reduce((s, b) => s + b.amount, 0))}` : "Новых нет"], [false, "Не добавлять"]].map(([id, l]) => `<button type="button" data-seg="buys" data-val="${id}" class="${v.buys === id ? "is-on" : ""}"${id && !fresh.length ? " disabled" : ""}>${l}</button>`).join("")}</div><small class="hint">Остатки счетов не меняются: покупки уже в долге по карте.</small></label>
      <p class="hint">Если после ${shortDate(st.statementDate)} ты платил или тратил с карты, поправь долг в карточке.</p>
      <div class="drawer-actions"><button type="button" class="btn btn-primary" data-dr="statement">Обновить</button><button type="button" class="btn" data-dr="cancel">Отмена</button></div>`;
  }
  function applyStatement() {
    const { st, fresh, values: v } = drawerState;
    let card = data.cards.find((c) => c.id === v.card);
    if (!card) {
      card = { id: uid(), bank: st.bank, name: st.bank === "tbank" ? "Т-Банк Платинум" : "Кредитная карта", grace: false };
      data.cards.push(card);
    }
    const day = (key) => Number(key.slice(8, 10));
    Object.assign(card, {
      bank: st.bank === "other" ? card.bank : st.bank,
      contract: st.contract || card.contract || "",
      last4: st.last4 || card.last4 || "",
      limit: st.limit || card.limit,
      debt: st.debt,
      minPayment: st.minPayment,
      payDay: st.dueDate ? day(st.dueDate) : card.payDay,
      statementDay: st.statementDate ? day(st.statementDate) : card.statementDay,
      statementAt: st.statementDate,
    });
    if (st.interest > 0) {
      card.grace = false;
      card.graceEnd = "";
      if (st.rate) card.rate = st.rate;
    }
    let added = 0;
    if (v.buys) {
      for (const b of fresh) {
        data.expenses.push({ id: uid(), date: b.date, amount: b.amount, category: b.category, note: b.desc.replace(/^Оплата (в |услуг )?/, ""), accountId: "", src: buyKey(st, b) });
        added += 1;
      }
    }
    drawerState = null;
    drawRender();
    toast(`${card.name}: обновлено по выписке${added ? `, покупок в «Расходах»: ${added}` : ""}`);
    commit();
  }

  async function backupExport() {
    if (!api || !api.backupExport) return toast("Копия работает только в приложении.");
    const res = await api.backupExport(data);
    if (res && res.ok) toast("Копия сохранена.");
    else if (res && !res.canceled) toast(`Не сохранилось: ${res.error || "ошибка"}`);
  }
  async function backupImport() {
    if (!api || !api.backupImport) return toast("Копия работает только в приложении.");
    const res = await api.backupImport();
    if (!res || res.canceled) return;
    if (!res.ok) return toast(res.error || "Файл не читается.");
    data = migrate(res.data);
    data.settings.onboarded = true;
    await flushSave();
    view = "home";
    render(true);
    toast("Данные загружены из копии.");
  }

  // ---------- Цели ----------
  const MONTH_IN = ["январе", "феврале", "марте", "апреле", "мае", "июне", "июле", "августе", "сентябре", "октябре", "ноябре", "декабре"];
  const inMonth = (key) => `в ${MONTH_IN[Number(key.slice(5, 7)) - 1]} ${key.slice(0, 4)}`;
  function goalsHtml() {
    const today = todayKey();
    const c = G.cushion(data);
    const sp = G.savingsPlan(data, today, fc.rentDaily, budgetNow().living);
    const goals = data.goals.map((g) => ({ g, st: G.goalStatus(g, today) }));
    const gSaved = goals.reduce((s, x) => s + x.st.saved, 0);
    const gTarget = goals.reduce((s, x) => s + x.st.target, 0);
    const noSavings = !data.accounts.some((a) => a.kind === "savings");

    const eta = sp.eta.cushion;
    const cushionWhen = !c.left
      ? "Подушка собрана."
      : eta
        ? `Если откладывать то, что остаётся после долгов, трат на жизнь${sp.datedNeed ? " и целей со сроком" : ""} (${rub(sp.rest)} в месяц), подушка соберётся ${inMonth(eta)}.`
        : "После долгов и трат на жизнь ничего не остаётся: подушка пока не копится. Доля на накопления — в «Расходы → Настроить».";
    const cushionPanel = `<section class="panel cushion"><div class="panel-head"><h2>Подушка безопасности</h2><span class="right"><button type="button" class="btn mini" data-act="cushion">Изменить</button></span></div>
      <div class="plan-big"><b class="num">${rub(c.saved)}</b><span>из ${rub(c.target)}</span></div>
      <div class="bar"><i style="width:${c.pct}%"></i></div>
      <div class="cushion-lines">
        <p>${c.months ? `Цель — ${c.months} мес. обязательных трат: ${rub(c.monthly.total)} в месяц (платежи ${rub(c.monthly.bills)}, долги ${rub(c.monthly.debts)}).` : "Цель — своя сумма."}</p>
        ${c.covers !== null ? `<p>Сейчас хватит на <b>${coversText(c.covers)}</b> без доходов.</p>` : ""}
        <p>${cushionWhen}</p>
        ${noSavings ? `<p class="muted">Подушка — это счета вида «Накопления». Нажми «Отложить», и такой счёт появится сам.</p>` : ""}
        ${c.short ? `<p class="bad">На цели отложено больше, чем лежит на счетах «Накопления». Проверь остатки.</p>` : ""}
      </div>
      <div class="tip-foot"><button type="button" class="btn" data-act="save-open" data-to="cushion">Отложить</button></div>
    </section>`;

    const cols = "minmax(150px,1fr) 120px 150px 160px";
    const rows = goals.length
      ? goals
          .map(({ g, st }) => {
            const when = st.done ? "собрано" : g.by ? `${st.late ? "срок прошёл " : "к "}${shortDate(g.by)}` : sp.eta[g.id] ? `без срока, соберётся ${inMonth(sp.eta[g.id])}` : "без срока";
            const per = !st.done && g.by ? `, ${rub(st.perMonth)} в месяц` : "";
            return `<div class="row is-click" data-edit="goals:${g.id}" title="Изменить" style="grid-template-columns:${cols}"><span class="cell2"><span>${esc(g.name)}</span><small class="muted${st.late ? " bad" : ""}">${when}${per}</small></span>
              <span class="goal-bar"><span class="bar"><i style="width:${st.pct}%"></i></span><small class="muted num">${st.pct}%</small></span>
              <span class="num r">${nf.format(st.saved)} из ${rub(st.target)}</span>
              <span class="act"><button type="button" class="btn mini" data-act="save-open" data-to="${g.id}">Отложить</button><button type="button" class="btn mini btn-danger" data-del="goals:${g.id}">Удалить</button></span></div>`;
          })
          .join("")
      : `<p class="empty">Целей нет. Например: «Ноутбук, 90 000 ₽, к июню».</p>`;
    return `${head("Цели", "", `<button type="button" class="btn" data-act="save-open">Отложить</button><button type="button" class="btn" data-act="goal-add">Добавить цель</button>`)}<div class="view-body">
      <div class="kpis" style="grid-template-columns:repeat(4,minmax(0,1fr))">
        <div class="kpi is-main"><span>Подушка</span><b class="num">${c.pct}%</b><small>${rub(c.saved)} из ${rub(c.target)}</small></div>
        <div class="kpi"><span>На цели отложено</span><b class="num">${rub(gSaved)}</b><small>${gTarget ? `из ${rub(gTarget)}` : "целей нет"}</small></div>
        <div class="kpi"><span>Можно откладывать в месяц</span><b class="num${sp.spare < 0 ? " bad" : ""}">${rub(Math.max(0, sp.spare))}</b><small>после долгов и трат на жизнь</small></div>
        <div class="kpi"><span>Цели со сроком, в месяц</span><b class="num${sp.enough ? "" : " bad"}">${rub(sp.datedNeed)}</b><small>${sp.datedNeed ? (sp.enough ? "успеваешь" : `не хватает ${rub(sp.datedNeed - Math.max(0, sp.spare))}`) : "сроков нет"}</small></div>
      </div>
      <div class="debts-split">
        ${cushionPanel}
        <section class="panel" style="flex:1;min-width:0"><div class="panel-head"><h2>Цели</h2><span class="right muted" style="font-size:12px">нажми на строку, чтобы изменить</span></div>
          <div class="thead" style="grid-template-columns:${cols}"><span>Цель</span><span>Собрано</span><span class="r">Отложено</span><span></span></div>
          <div class="scroll">${rows}</div></section>
      </div>
    </div>`;
  }

  function openCushion() {
    const s = data.settings;
    drawerState = {
      kind: "cushion",
      values: { mode: s.cushionMode === "custom" ? "custom" : "months", months: Number(s.cushionMonths) || 6, amount: s.cushionAmount || "" },
      custom: () => {
        const v = drawerState.values;
        const monthly = G.mandatoryMonthly(data).total;
        return `<h2>Подушка безопасности</h2><p class="hint">Деньги на случай, если доходы пропадут. Обычно это 3–6 месяцев обязательных трат.</p>
        <label class="field"><span>Размер</span><div class="seg is-small">${[["months", "Месяцы трат"], ["custom", "Своя сумма"]].map(([k, l]) => `<button type="button" data-seg="mode" data-val='"${k}"' class="${v.mode === k ? "is-on" : ""}">${l}</button>`).join("")}</div></label>
        ${v.mode === "months"
          ? `<label class="field"><span>Сколько месяцев</span><div class="seg is-small">${[3, 6, 9, 12].map((m) => `<button type="button" data-seg="months" data-val="${m}" class="${Number(v.months) === m ? "is-on" : ""}">${m} мес.</button>`).join("")}</div><small class="hint">Это ${rub(monthly * Number(v.months))}: обязательные траты ${rub(monthly)} в месяц.</small></label>`
          : `<label class="field"><span>Сумма, ₽</span><input type="text" inputmode="decimal" class="num" data-f="amount" value="${esc(v.amount ? nf.format(v.amount) : "")}"></label>`}
        ${drawerState.error ? `<p class="err">${esc(drawerState.error)}</p>` : ""}
        <div class="drawer-actions"><button type="button" class="btn btn-primary" data-dr="cushion">Сохранить</button><button type="button" class="btn" data-dr="cancel">Отмена</button></div>`;
      },
    };
    drawRender();
  }
  function saveCushion() {
    readInputs();
    const v = drawerState.values;
    if (v.mode === "custom") {
      const n = parseMoney(v.amount);
      if (!(n > 0)) return formError("Нужна сумма.");
      data.settings.cushionAmount = n;
    }
    data.settings.cushionMode = v.mode;
    data.settings.cushionMonths = Number(v.months) || 6;
    drawerState = null;
    drawRender();
    commit();
  }

  // «Отложить»: со свободного счёта на счёт «Накопления», и в подушку или цель
  function openSave(to) {
    const free = data.accounts.filter((a) => a.kind !== "savings");
    const savings = data.accounts.filter((a) => a.kind === "savings");
    drawerState = {
      kind: "save",
      values: { to: to || "cushion", amount: "", from: free[0] ? free[0].id : "", into: savings[0] ? savings[0].id : "" },
      custom: () => {
        const v = drawerState.values;
        const targets = [["cushion", "Подушка"], ...data.goals.filter((g) => !G.goalStatus(g, todayKey()).done).map((g) => [g.id, g.name])];
        const seg = (key, opts) => `<div class="seg is-small" style="flex-wrap:wrap">${opts.map(([id, l]) => `<button type="button" data-seg="${key}" data-val="${esc(JSON.stringify(id))}" class="${v[key] === id ? "is-on" : ""}">${esc(l)}</button>`).join("")}</div>`;
        return `<h2>Отложить</h2>
        <label class="field"><span>Куда</span>${seg("to", targets)}</label>
        <label class="field"><span>Сумма, ₽</span><input type="text" inputmode="decimal" class="num" data-f="amount" value="${esc(v.amount)}"></label>
        <label class="field"><span>С какого счёта</span>${seg("from", [...free.map((a) => [a.id, `${a.name}, ${rub(a.balance)}`]), ["", "Не списывать"]])}</label>
        <label class="field"><span>На счёт накоплений</span>${savings.length ? seg("into", savings.map((a) => [a.id, a.name])) : `<small class="hint">Счёт «Накопления» создастся сам.</small>`}</label>
        ${drawerState.error ? `<p class="err">${esc(drawerState.error)}</p>` : ""}
        <div class="drawer-actions"><button type="button" class="btn btn-primary" data-dr="save-money">Отложить</button><button type="button" class="btn" data-dr="cancel">Отмена</button></div>`;
      },
    };
    drawRender();
  }
  function confirmSave() {
    readInputs();
    const v = drawerState.values;
    const amount = parseMoney(v.amount);
    if (!(amount > 0)) return formError("Нужна сумма.");
    const from = data.accounts.find((a) => a.id === v.from && a.kind !== "savings");
    let into = data.accounts.find((a) => a.id === v.into && a.kind === "savings");
    if (!into) {
      into = { id: uid(), name: "Накопления", kind: "savings", balance: 0 };
      data.accounts.push(into);
    }
    if (from) from.balance = Number(from.balance || 0) - amount;
    into.balance = Number(into.balance || 0) + amount;
    const goal = data.goals.find((g) => g.id === v.to);
    if (goal) goal.saved = Number(goal.saved || 0) + amount;
    drawerState = null;
    drawRender();
    toast(`Отложено ${rub(amount)}: ${goal ? goal.name : "подушка"}`);
    commit();
  }

  // ---------- Расходы ----------
  function expensesHtml() {
    const now = new Date();
    const months = [];
    for (let i = 5; i >= 0; i -= 1) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const prefix = F.toKey(d).slice(0, 7);
      months.push({ label: MONTHS[d.getMonth()].replace(".", ""), sum: data.expenses.filter((e) => e.date.startsWith(prefix)).reduce((s, e) => s + Number(e.amount || 0), 0), now: i === 0 });
    }
    const max = Math.max(1, ...months.map((m) => m.sum));
    const bars = months.map((m, i) => `<div class="${m.now ? "is-now" : ""}"><b>${m.sum ? nf.format(m.sum) : ""}</b><i style="height:${Math.max(2, (m.sum / max) * 100)}%;animation-delay:${i * 40}ms"></i><span>${m.label}</span></div>`).join("");
    const list = [...data.expenses].sort((a, b) => (a.date < b.date ? 1 : -1));
    const rows = list.length
      ? list
          .map(
            (e) => `<div class="row" style="grid-template-columns:56px 110px 1fr 130px 90px"><span class="code muted">${numDate(e.date)}</span><span class="muted">${esc(e.category)}</span><span>${esc(e.note || "")}</span><span class="num r">${rub(e.amount)}</span>
            <span class="act"><button type="button" class="btn mini btn-danger" data-del="expenses:${e.id}">Удалить</button></span></div>`
          )
          .join("")
      : `<p class="empty">Трат нет. Вноси их кнопкой «Добавить расход» или загрузи выписку в «Долгах».</p>`;
    const bills = data.bills.length
      ? data.bills
          .map(
            (b) => `<div class="row" style="grid-template-columns:1fr 70px 110px 150px"><span>${esc(b.name)}</span><span class="r muted">${b.day}-го</span><span class="num r">${rub(b.amount)}</span>
            <span class="act"><button type="button" class="btn mini" data-edit="bills:${b.id}">Изменить</button><button type="button" class="btn mini btn-danger" data-del="bills:${b.id}">Удалить</button></span></div>`
          )
          .join("")
      : `<p class="empty">Обязательных платежей нет: жильё, связь, подписки.</p>`;
    const monthSum = months[5].sum;
    const avg = Math.round(months.slice(0, 5).reduce((s, m) => s + m.sum, 0) / 5);
    return `${head("Расходы", "", `<button type="button" class="btn" data-act="bill-add">Добавить обязательный</button><button type="button" class="btn" data-act="expense-add">Добавить расход</button>`)}<div class="view-body exp-body">
      <div class="exp-left">
      ${outflowPanel()}
      ${budgetPanel()}
      <section class="panel" style="flex:1;min-width:0;min-height:260px">
        <div class="panel-head"><h2>Траты</h2><span class="right muted" style="font-size:12px">этот месяц <b class="num" style="color:var(--text)">${rub(monthSum)}</b>, в среднем ${rub(avg)}</span></div>
        <div class="bars">${bars}</div>
        <div class="thead" style="grid-template-columns:56px 110px 1fr 130px 90px;margin-top:14px"><span>Дата</span><span>Категория</span><span>Что</span><span class="r">Сумма</span><span></span></div>
        <div class="scroll">${rows}</div>
      </section>
      </div>
      <section class="panel exp-bills"><div class="panel-head"><h2>Обязательные каждый месяц</h2></div><div class="scroll">${bills}</div></section>
    </div>`;
  }

  // ---- Куда уходят деньги: круг по месяцу ----
  const MONTH_NAMES = ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"];
  const OUT_COLORS = ["#8b7cf6", "#e0605e", "#3fb5a3", "#e6a24c", "#5b8def", "#d16fb4", "#8fc05a", "#c98a5a", "#7d8a96"];
  let outMonth = null; // "YYYY-MM"
  function outflowPanel() {
    const cur = todayKey().slice(0, 7);
    const month = outMonth || cur;
    const o = B.outflows(data, month);
    const b = month === cur ? budgetNow() : null;
    const [y, m] = month.split("-").map(Number);
    const nav = `<span class="month-nav"><button type="button" class="cal-arrow" data-omonth="-1" aria-label="Прошлый месяц">‹</button><span>${MONTH_NAMES[m - 1]} ${y}</span><button type="button" class="cal-arrow" data-omonth="1" aria-label="Следующий месяц"${month >= cur ? " disabled" : ""}>›</button></span>`;
    if (!o.total) return `<section class="panel outflow"><div class="panel-head"><h2>Куда уходят деньги</h2>${nav}</div><p class="empty">За этот месяц нет ни платежей, ни трат.</p></section>`;
    const R = 86;
    const C = 2 * Math.PI * R;
    let start = 0;
    const arcs = o.items
      .map((it, i) => {
        const part = it.amount / o.total;
        const len = Math.max(0.5, part * C - (o.items.length > 1 ? 3 : 0));
        const deg = (start / o.total) * 360;
        start += it.amount;
        return `<circle cx="100" cy="100" r="${R}" stroke="${OUT_COLORS[i % OUT_COLORS.length]}" stroke-dasharray="${len.toFixed(1)} ${C.toFixed(1)}" style="--len:${len.toFixed(1)};animation-delay:${i * 60}ms" transform="rotate(${deg.toFixed(2)} 100 100)"></circle>`;
      })
      .join("");
    const cols = "minmax(0,1fr) 120px 70px";
    const rows = o.items
      .map((it, i) => {
        const cat = b && it.kind === "spend" ? b.cats.find((c) => c.name === it.name) : null;
        const sub = cat ? `<small class="muted${cat.over ? " bad" : ""}">из ${rub(cat.limit)}</small>` : it.kind === "bill" ? `<small class="muted">обязательный</small>` : it.kind === "debt" ? `<small class="muted">минимумы и кредиты</small>` : "";
        return `<div class="row" style="grid-template-columns:${cols}"><span class="name"><i class="dot" style="background:${OUT_COLORS[i % OUT_COLORS.length]}"></i><span class="cell2"><span>${esc(it.name)}</span>${sub}</span></span><span class="num r">${rub(it.amount)}</span><span class="num r muted">${pf.format(it.weight)}%</span></div>`;
      })
      .join("");
    return `<section class="panel outflow"><div class="panel-head"><h2>Куда уходят деньги</h2>${nav}</div>
      <div class="outflow-body">
        <div class="donut"><svg viewBox="0 0 200 200" role="img" aria-label="Доли расходов за месяц">${arcs}</svg><div class="donut-center"><span>Всего за месяц</span><b>${big(o.total)}</b></div></div>
        <div class="outflow-list"><div class="thead" style="grid-template-columns:${cols}"><span>Категории, ${o.items.length}</span><span class="r">Сумма</span><span class="r">Доля</span></div>${rows}
          <p class="muted" style="font-size:12px;margin-top:8px">Платежи и долги — по плану на месяц, траты — внесённые и из выписки.</p></div>
      </div></section>`;
  }

  // ---- На жизнь: сколько можно тратить по категориям ----
  function budgetPanel() {
    const b = budgetNow();
    const cols = "minmax(120px,1fr) 90px 150px 150px";
    const rows = b.cats
      .map((c) => {
        const pct = c.limit > 0 ? Math.min(100, Math.round((c.spent / c.limit) * 100)) : c.spent ? 100 : 0;
        return `<div class="row" style="grid-template-columns:${cols}"><span class="cell2"><span>${esc(c.name === "Другое" ? "Другое и непредвиденное" : c.name)}</span><span class="bar${c.over ? " is-bad" : ""}"><i style="width:${pct}%"></i></span></span>
          <span class="num r muted">${rub(c.daily)}</span><span class="num r">${nf.format(c.spent)} из ${rub(c.limit)}</span><span class="num r${c.over ? " bad" : ""}">${c.over ? `перерасход ${rub(-c.left)}` : rub(c.perDay)}</span></div>`;
      })
      .join("");
    const how = `${rub(b.income)} доходов − ${rub(b.bills)} обязательных − ${rub(b.debts)} на долги${b.goals ? ` − ${rub(b.goals)} на цели` : ""}${b.save ? ` − ${rub(b.save)} в накопления` : ""} = <b class="num">${rub(b.living)}</b> в месяц на жизнь.`;
    const warn = b.short
      ? `<p class="bad">На минимум ${rub(b.minDaily)} в день не хватает ${rub(b.short)} в месяц. Можно взять срок погашения дольше или найти доход.</p>`
      : b.after <= 0 && b.income
        ? `<p class="bad">После платежей и долгов на жизнь ничего не остаётся. Возьми срок погашения дольше в «Долгах» или укажи минимум в день в настройке.</p>`
        : "";
    return `<section class="panel budget"><div class="panel-head"><h2>На жизнь</h2><span class="right"><button type="button" class="btn mini" data-act="budget">Настроить</button></span></div>
      <div class="budget-top"><div class="plan-big"><b class="num${b.month.left < 0 ? " bad" : ""}">${rub(b.month.perDay)}</b><span>в день до конца месяца</span></div>
        <p class="muted">${rub(Math.max(0, b.month.left))} на ${b.month.daysLeft} ${plural(b.month.daysLeft, "день", "дня", "дней")}, потрачено ${rub(b.month.spent)} из ${rub(b.month.limit)}</p></div>
      <div class="thead" style="grid-template-columns:${cols}"><span>Категория</span><span class="r">План в день</span><span class="r">Потрачено за месяц</span><span class="r">Осталось в день</span></div>
      ${rows}
      <p class="muted budget-how">${how}${data.settings.livingInForecast !== false ? " Эти траты уже вычитаются в прогнозе." : ""}</p>${warn}
    </section>`;
  }

  function openBudget() {
    const s = data.settings;
    const sh = B.shares(s);
    const values = { saveMode: s.saveMode === "amount" ? "amount" : "pct", savePct: s.savePct === undefined ? 20 : Number(s.savePct), saveAmount: s.saveAmount || "", livingMin: s.livingMin || "", livingInForecast: s.livingInForecast !== false };
    for (const c of B.CATEGORIES) values[`share_${c}`] = String(sh[c]);
    drawerState = {
      kind: "budget",
      values,
      custom: () => {
        const v = drawerState.values;
        const seg = (key, opts) => `<div class="seg is-small" style="flex-wrap:wrap">${opts.map(([id, l]) => `<button type="button" data-seg="${key}" data-val="${esc(JSON.stringify(id))}" class="${v[key] === id ? "is-on" : ""}">${esc(l)}</button>`).join("")}</div>`;
        const shares = B.CATEGORIES.map((c) => `<label class="field"><span>${c === "Другое" ? "Другое и непредвиденное" : c}, %</span><input type="text" inputmode="decimal" class="num" data-f="share_${c}" value="${esc(v[`share_${c}`])}"></label>`);
        const pairs = [];
        for (let i = 0; i < shares.length; i += 2) pairs.push(`<div class="field-row">${shares[i]}${shares[i + 1] || ""}</div>`);
        return `<h2>Траты на жизнь</h2><p class="hint">После платежей, долгов и целей остаток делится: часть в накопления, остальное — на жизнь по категориям.</p>
        <label class="field"><span>В накопления</span>${seg("saveMode", [["pct", "Процент"], ["amount", "Своя сумма"]])}</label>
        ${v.saveMode === "pct"
          ? `<label class="field"><span>Сколько процентов остатка</span>${seg("savePct", [0, 10, 20, 30, 50].map((p) => [p, `${p}%`]))}<small class="hint">Когда подушка собрана и целей без срока нет, всё идёт на жизнь.</small></label>`
          : `<label class="field"><span>Сумма в месяц, ₽</span><input type="text" inputmode="decimal" class="num" data-f="saveAmount" value="${esc(v.saveAmount ? nf.format(parseMoney(String(v.saveAmount)) || 0) : "")}"></label>`}
        <label class="field"><span>Минимум на жизнь в день, ₽</span><input type="text" inputmode="decimal" class="num" data-f="livingMin" value="${esc(v.livingMin ? String(v.livingMin) : "")}" placeholder="не задан"><small class="hint">Меньше нельзя: если не хватает, покажу сколько.</small></label>
        <label class="field"><span>Доли категорий</span></label>${pairs.join("")}
        <label class="field"><span>Вычитать траты на жизнь в прогнозе</span>${seg("livingInForecast", [[true, "Да"], [false, "Нет"]])}</label>
        ${drawerState.error ? `<p class="err">${esc(drawerState.error)}</p>` : ""}
        <div class="drawer-actions"><button type="button" class="btn btn-primary" data-dr="budget">Сохранить</button><button type="button" class="btn" data-dr="cancel">Отмена</button></div>`;
      },
    };
    drawRender();
  }
  function saveBudget() {
    readInputs();
    const v = drawerState.values;
    const shares = {};
    let total = 0;
    for (const c of B.CATEGORIES) {
      const n = parseMoney(String(v[`share_${c}`] || "0"));
      if (!Number.isFinite(n) || n < 0) return formError(`Доля «${c}» — число от 0.`);
      shares[c] = n;
      total += n;
    }
    if (!total) return formError("Хотя бы одна категория должна быть больше нуля.");
    const s = data.settings;
    s.spendShares = shares;
    s.saveMode = v.saveMode;
    s.savePct = Number(v.savePct) || 0;
    if (v.saveMode === "amount") {
      const n = parseMoney(String(v.saveAmount || "0"));
      if (!Number.isFinite(n) || n < 0) return formError("Нужна сумма в месяц.");
      s.saveAmount = n;
    }
    const min = String(v.livingMin || "").trim() ? parseMoney(String(v.livingMin)) : 0;
    if (!Number.isFinite(min) || min < 0) return formError("Минимум в день — число.");
    s.livingMin = min;
    s.livingInForecast = v.livingInForecast !== false;
    drawerState = null;
    drawRender();
    commit();
  }

  // ---- Сравнить кредит: рефинансирование выбранных долгов ----
  function refiCandidates() {
    return D.debtList(data).filter((d) => d.type !== "person");
  }
  function openRefi() {
    const list = refiCandidates();
    if (!list.length) return toast("Нечего рефинансировать: нет карт и кредитов с долгом.");
    drawerState = {
      kind: "refi",
      values: { ids: list.filter((d) => d.type === "card").map((d) => d.id), rate: "25", months: 24, fee: "", day: String(new Date().getDate()) },
      live: () => refiResult(),
      custom: () => {
        const v = drawerState.values;
        const picks = list.map((d) => `<button type="button" data-refi="${esc(d.id)}" class="${v.ids.includes(d.id) ? "is-on" : ""}">${esc(d.name)}, ${rub(d.balance)}</button>`).join("");
        return `<h2>Сравнить кредит</h2><p class="hint">Закрыть долги одним кредитом наличными. Сравниваю с тем, чтобы закрыть те же долги за тот же срок как сейчас.</p>
        <label class="field"><span>Что закрыть</span><div class="seg is-small" style="flex-wrap:wrap">${picks}</div></label>
        <div class="field-row"><label class="field"><span>Ставка, % годовых</span><input type="text" inputmode="decimal" class="num" data-f="rate" value="${esc(v.rate)}"><small class="hint">Лучше ПСК из договора.</small></label>
        <label class="field"><span>Страховка, комиссия, ₽</span><input type="text" inputmode="decimal" class="num" data-f="fee" value="${esc(v.fee)}" placeholder="0"><small class="hint">Если включают в сумму кредита.</small></label></div>
        <label class="field"><span>Срок</span><div class="seg is-small">${[12, 24, 36, 48, 60].map((m) => `<button type="button" data-seg="months" data-val="${m}" class="${Number(v.months) === m ? "is-on" : ""}">${m} мес.</button>`).join("")}</div></label>
        <div id="refi-out">${refiResult()}</div>
        ${drawerState.error ? `<p class="err">${esc(drawerState.error)}</p>` : ""}
        <label class="field"><span>Если взял: день платежа</span><input type="text" inputmode="decimal" class="num" data-f="day" value="${esc(v.day)}"></label>
        <div class="drawer-actions"><button type="button" class="btn btn-primary" data-dr="refi">Взял этот кредит</button><button type="button" class="btn" data-dr="cancel">Закрыть</button></div>`;
      },
    };
    drawRender();
  }
  function refiNumbers() {
    const v = drawerState.values;
    const rate = parseMoney(String(v.rate || ""));
    const fee = parseMoney(String(v.fee || "0"));
    return { rate: Number.isFinite(rate) ? rate : NaN, fee: Number.isFinite(fee) ? fee : 0, months: Number(v.months) || 24 };
  }
  function refiResult() {
    const v = drawerState.values;
    const n = refiNumbers();
    if (!v.ids.length) return `<p class="muted">Отметь, какие долги закрыть.</p>`;
    if (!(n.rate >= 0)) return `<p class="muted">Впиши ставку.</p>`;
    const r = D.refinance(data, v.ids, n.rate, n.months, n.fee);
    const line = (label, a, b) => `<div class="row" style="grid-template-columns:1fr 110px 110px"><span class="muted">${label}</span><span class="num r">${a}</span><span class="num r">${b}</span></div>`;
    const good = r.save > 0;
    const verdict = good
      ? `<b class="acc">Выгодно:</b> экономия ${rub(r.save)} за ${n.months} мес., платёж на ${rub(Math.abs(r.oldPay - r.newPay))} ${r.newPay <= r.oldPay ? "меньше" : "больше"}.`
      : `<b class="bad">Невыгодно:</b> переплатишь на ${rub(-r.save)} больше, чем если гасить как сейчас.`;
    return `<div class="refi">
      <div class="thead" style="grid-template-columns:1fr 110px 110px"><span></span><span class="r">Как сейчас</span><span class="r">Кредит</span></div>
      ${line(`Платёж в месяц, ${n.months} мес.`, rub(r.oldPay), rub(r.newPay))}
      ${line("Переплата за срок", rub(r.oldOver), rub(r.newOver))}
      ${line("Сумма кредита", "", rub(r.principal))}
      <p>${verdict}</p>
      ${r.breakeven !== null ? `<p class="muted">Выгодно, пока ставка ниже ${pf.format(r.breakeven)}%. Минимальные платежи по ним сейчас: ${rub(r.mins)} в месяц.</p>` : ""}
      <p class="muted">Бери только с фиксированной ставкой на весь срок, без льготных месяцев, и проверь, при каких условиях ставку поднимают. Закрытыми картами больше не плати.</p>
    </div>`;
  }
  function applyRefi() {
    readInputs();
    const v = drawerState.values;
    const n = refiNumbers();
    if (!v.ids.length) return formError("Отметь, какие долги закрыть.");
    if (!(n.rate >= 0)) return formError("Нужна ставка.");
    const day = Math.round(parseMoney(String(v.day || "")));
    if (!(day >= 1 && day <= 31)) return formError("День платежа — от 1 до 31.");
    const r = D.refinance(data, v.ids, n.rate, n.months, n.fee);
    for (const c of data.cards) if (v.ids.includes(c.id)) {
      c.debt = 0;
      delete c.minPayment;
    }
    data.loans = data.loans.filter((l) => !v.ids.includes(l.id));
    data.loans.push({ id: uid(), kind: "credit", name: "Рефинансирование", balance: r.principal, rate: n.rate, payment: r.newPay, left: n.months, day });
    drawerState = null;
    drawRender();
    commit();
    toast(`Долги закрыты, добавлен кредит ${rub(r.principal)} на ${n.months} мес.`);
  }

  // ---------- Настройки ----------
  const REMIND_OPTS = [14, 7, 3, 2, 1];
  const remindDays = () => (Array.isArray(data.settings.remindDays) ? data.settings.remindDays.map(Number) : [7, 3, 1]);
  function yesNo(label, key) {
    const on = data.settings[key] !== false;
    return `<div class="row" style="grid-template-columns:1fr auto"><span>${label}</span><span class="periods"><button type="button" data-yn="${key}:1" class="${on ? "is-on" : ""}">да</button> / <button type="button" data-yn="${key}:0" class="${on ? "" : "is-on"}">нет</button></span></div>`;
  }
  function openQuiet() {
    const s = data.settings;
    drawerState = {
      kind: "quiet",
      values: { on: s.quietOn !== false, quietFrom: s.quietFrom || "23:00", quietTo: s.quietTo || "09:00" },
      custom: () => `<h2>Тихие часы</h2><p class="hint">В это время уведомления не приходят. Что накопилось, придёт после конца тихих часов одним сообщением.</p>
        <label class="field"><span>Тихие часы</span><div class="seg is-small">${[[true, "Включены"], [false, "Выключены"]].map(([v, l]) => `<button type="button" data-seg="on" data-val="${v}" class="${drawerState.values.on === v ? "is-on" : ""}">${l}</button>`).join("")}</div></label>
        ${drawerState.values.on ? `<div class="field-row"><label class="field"><span>С</span><input type="text" class="num" data-f="quietFrom" placeholder="23:00" value="${esc(drawerState.values.quietFrom)}"></label><label class="field"><span>До</span><input type="text" class="num" data-f="quietTo" placeholder="09:00" value="${esc(drawerState.values.quietTo)}"></label></div>` : ""}
        ${drawerState.error ? `<p class="err">${esc(drawerState.error)}</p>` : ""}
        <div class="drawer-actions"><button type="button" class="btn btn-primary" data-dr="quiet">Сохранить</button><button type="button" class="btn" data-dr="cancel">Отмена</button></div>`,
    };
    drawRender();
  }
  function saveQuiet() {
    readInputs();
    const v = drawerState.values;
    const norm = (t) => {
      const m = /^(\d{1,2})[:.]?(\d{2})?$/.exec(String(t).trim());
      if (!m || Number(m[1]) > 23 || Number(m[2] || 0) > 59) return null;
      return `${m[1].padStart(2, "0")}:${m[2] || "00"}`;
    };
    if (v.on) {
      const from = norm(v.quietFrom);
      const to = norm(v.quietTo);
      if (!from || !to || from === to) return formError("Время в виде 23:00, начало и конец разные.");
      data.settings.quietFrom = from;
      data.settings.quietTo = to;
    }
    data.settings.quietOn = v.on;
    drawerState = null;
    drawRender();
    commit();
  }
  async function notifyCheck() {
    if (!api || !api.notifyCheck) return toast("Уведомления работают только в приложении.");
    await flushSave();
    const res = await api.notifyCheck();
    if (!res || !res.ok) return toast("Проверить не вышло: данные не прочитаны.");
    toast(res.count ? `Отправлено напоминаний: ${res.count}` : "Новых напоминаний нет: о ближайших платежах уже напомнили или срок не подошёл.");
  }
  function openDay(date) {
    view = "home";
    if (date) {
      calMonth = date.slice(0, 8) + "01";
      calSel = date;
      homeFace = "cal";
    }
    drawerState = null;
    drawRender();
    render(true);
  }
  function settingsHtml() {
    const s = data.settings;
    const rb = rbOn();
    return `${head("Настройки")}<div class="view-body"><section class="panel" style="max-width:640px">
      ${yesNo("Largo Rent Bot: прибыль и баланс FunPay в прогнозе", "rentbotOn")}
      ${rb ? `<div class="row" style="grid-template-columns:1fr auto auto"><span>Rent Bot: прибыль в день${rbAuto() ? ", среднее за 30 дней" : ", вручную"}</span><span class="num">${rub(rbDaily())}</span><button type="button" class="btn mini" data-act="rentbot">Изменить</button></div>
      <div class="row" style="grid-template-columns:1fr auto auto"><span>Сколько от Rent Bot закладывать в прогноз</span><span class="num">${Math.round(s.rentbotFactor * 100)}%</span><button type="button" class="btn mini" data-act="rentbot">Изменить</button></div>
      <div class="row" style="grid-template-columns:1fr auto"><span>Баланс FunPay считать свободными деньгами</span><span class="periods"><button type="button" data-funpay="1" class="${s.funpayInFree !== false ? "is-on" : ""}">да</button> / <button type="button" data-funpay="0" class="${s.funpayInFree === false ? "is-on" : ""}">нет</button></span></div>` : ""}
      <div class="row" style="grid-template-columns:1fr auto"><span>Горизонт прогноза</span><span class="periods">${[7, 30, 60].map((d) => `<button type="button" data-horizon="${d}" class="${Number(s.horizon) === d ? "is-on" : ""}">${d}д</button>`).join(" / ")}</span></div>
    </section>
    <section class="panel" style="max-width:640px"><div class="panel-head"><h2>Уведомления Windows</h2></div>
      <div class="row" style="grid-template-columns:1fr auto"><span>Напоминать о платеже, за сколько дней</span><span class="periods">${REMIND_OPTS.map((d) => `<button type="button" data-remind="${d}" class="${remindDays().includes(d) ? "is-on" : ""}">${d}д</button>`).join(" / ")}</span></div>
      <div class="row" style="grid-template-columns:1fr auto"><span class="muted">В день платежа напоминание приходит всегда</span><span></span></div>
      ${yesNo("Когда денег не хватит на платёж", "notifyGap")}
      ${yesNo("Конец льготного периода, ещё и за 14 дней", "notifyGrace")}
      <div class="row" style="grid-template-columns:1fr auto auto"><span>Тихие часы</span><span class="num">${s.quietOn === false ? "выключены" : `${esc(s.quietFrom)}–${esc(s.quietTo)}`}</span><button type="button" class="btn mini" data-act="quiet">Изменить</button></div>
      ${yesNo("Запускать вместе с Windows, свёрнутым в трей", "autostart")}
      <div class="row" style="grid-template-columns:1fr auto auto"><span class="muted">Проверка раз в час, после сна и после правок</span><button type="button" class="btn mini" data-act="notify-test">Пример</button><button type="button" class="btn mini" data-act="notify-check">Проверить сейчас</button></div>
    </section>
    <section class="panel" style="max-width:640px"><div class="panel-head"><h2>Данные</h2></div>
      <div class="row" style="grid-template-columns:1fr auto"><span>Копия в файл, чтобы перенести на другой компьютер<small class="muted" style="display:block;font-size:12px">файл не зашифрован, храни его у себя</small></span><button type="button" class="btn mini" data-act="backup-export">Сохранить копию</button></div>
      <div class="row" style="grid-template-columns:1fr auto"><span>Загрузить из копии<small class="muted" style="display:block;font-size:12px">текущие данные заменятся</small></span><button type="button" class="btn mini btn-danger" data-act="backup-import">Загрузить</button></div>
      <div class="row" style="grid-template-columns:1fr auto"><span>Начальная настройка</span><button type="button" class="btn mini" data-act="onboard-again">Открыть</button></div>
    </section></div>`;
  }

  // ---------- формы (боковая панель) ----------
  const FORMS = {
    accounts: {
      title: ["Новый счёт", "Счёт"],
      fields: [
        { key: "name", label: "Название", type: "text", placeholder: "Т-Банк Black" },
        { key: "kind", label: "Вид", type: "seg", options: ACCOUNT_KINDS },
        { key: "balance", label: "Остаток сейчас, ₽", type: "money" },
      ],
      defaults: { kind: "card" },
    },
    incomes: {
      title: ["Новый доход", "Доход"],
      fields: [
        { key: "name", label: "Название", type: "text", placeholder: "Аванс" },
        { key: "amount", label: "Сумма, ₽", type: "money" },
        { key: "once", label: "Повтор", type: "seg", options: [[false, "Каждый месяц"], [true, "Один раз"]] },
        { key: "day", label: "Число месяца", type: "day", show: (v) => !v.once },
        { key: "date", label: "Дата", type: "date", show: (v) => v.once },
      ],
      defaults: { once: false, day: 25 },
    },
    cards: {
      title: ["Новая кредитная карта", "Кредитная карта"],
      fields: [
        { key: "bank", label: "Банк", type: "seg", options: BANKS },
        { key: "name", label: "Название", type: "text", placeholder: (v) => D.bankOf(v).cardName },
        { key: "limit", label: "Лимит, ₽", type: "money", half: true },
        { key: "debt", label: "Долг сейчас, ₽", type: "money", half: true },
        { key: "statementDay", label: "День выписки", type: "day", optional: true, half: true },
        { key: "payDay", label: "День платежа", type: "day", optional: true, half: true, placeholder: (v) => String(D.payDayOf({ ...cardOf(v), payDay: 0 }) || ""), hint: (v) => `Пусто — ${D.bankOf(v).payOffset} дней после выписки, как у банка.` },
        { key: "grace", label: "Льготный период без процентов", type: "seg", options: [[true, "Есть"], [false, "Нет"]], hint: (v) => (v.grace ? D.bankOf(v).graceText : "Платится минимум, на остаток идут проценты.") },
        { key: "graceEnd", label: "Без процентов до", type: "date", show: (v) => v.grace && D.bankOf(v).grace === "purchase", hint: () => "Дата есть в приложении Альфы. Пусто — считаю как без льготы." },
        { key: "minPayment", label: "Минимальный платёж, ₽", type: "money", half: true, placeholder: (v) => (cardOf(v).debt > 0 ? `${nf.format(D.cardMinAuto(cardOf(v)))} по тарифу` : "по тарифу") },
        { key: "rate", label: "Ставка, % годовых", type: "money", half: true, placeholder: (v) => String(D.bankOf(v).rate) },
      ],
      hint: (v) => `${D.bankOf(v).note} Пустые поля считаются сами.`,
      defaults: { bank: "tbank", grace: false },
    },
    loans: {
      title: ["Новый долг", "Долг"],
      fields: [
        { key: "kind", label: "Что это", type: "seg", options: LOAN_KINDS },
        { key: "name", label: "Название", type: "text", placeholder: (v) => ({ credit: "Кредит наличными", installment: "Рассрочка на телефон", person: "Кому: например, Саше" })[v.kind || "credit"] },
        { key: "balance", label: "Осталось вернуть, ₽", type: "money", half: true, show: (v) => v.kind !== "person", placeholder: (v) => { const t = D.loanTerms(loanOf(v)); return t.balance ? nf.format(t.balance) : ""; } },
        { key: "rate", label: "Ставка, % годовых", type: "money", half: true, show: (v) => (v.kind || "credit") === "credit" },
        { key: "balance", label: "Сколько должен, ₽", type: "money", show: (v) => v.kind === "person" },
        { key: "by", label: "Вернуть до", type: "date", optional: true, show: (v) => v.kind === "person", hint: () => "Можно без даты. С датой долг появится в календаре и напоминаниях." },
        { key: "day", label: "День платежа", type: "day", half: true, show: (v) => v.kind !== "person" },
        { key: "payment", label: "Платёж в месяц, ₽", type: "money", half: true, show: (v) => v.kind !== "person", placeholder: (v) => { const t = D.loanTerms(loanOf(v)); return t.payment ? nf.format(t.payment) : ""; } },
        { key: "left", label: "Осталось месяцев", type: "int", half: true, show: (v) => v.kind !== "person", placeholder: (v) => { const t = D.loanTerms(loanOf(v)); return t.left && Number.isFinite(t.left) ? String(t.left) : ""; } },
      ],
      hint: (v) => (v.kind === "person" ? "Без процентов и графика: просто сумма. Вернули часть — поменяй сумму." : "Остаток и что-то одно: платёж в месяц или сколько месяцев осталось. Второе посчитается само."),
      defaults: { kind: "credit", day: 25 },
    },
    goals: {
      title: ["Новая цель", "Цель"],
      fields: [
        { key: "name", label: "Что", type: "text", placeholder: "Ноутбук" },
        { key: "target", label: "Сколько нужно, ₽", type: "money", half: true },
        { key: "saved", label: "Уже отложено, ₽", type: "money", half: true },
        { key: "by", label: "К какой дате", type: "date", optional: true, hint: () => "Можно без даты: тогда цель копится после подушки, по очереди." },
      ],
    },
    bills: {
      title: ["Обязательный платёж", "Обязательный платёж"],
      fields: [
        { key: "name", label: "Название", type: "text", placeholder: "Аренда квартиры" },
        { key: "amount", label: "Сумма, ₽", type: "money", half: true },
        { key: "day", label: "Число месяца", type: "day", half: true },
      ],
      defaults: { day: 10 },
    },
    expenses: {
      title: ["Расход", "Расход"],
      fields: [
        { key: "amount", label: "Сумма, ₽", type: "money", half: true },
        { key: "date", label: "Дата", type: "date", half: true },
        { key: "category", label: "Категория", type: "seg", options: CATEGORIES.map((c) => [c, c]) },
        { key: "note", label: "Что", type: "text", placeholder: "Продукты" },
        { key: "accountId", label: "Списать со счёта", type: "seg", options: () => [["", "Не списывать"], ...data.accounts.map((a) => [a.id, a.name])] },
      ],
      defaults: () => ({ date: todayKey(), category: "Другое", accountId: data.accounts[0] ? data.accounts[0].id : "" }),
    },
  };

  let drawerState = null;
  // Значения формы как карта / кредит: для подсказок по ходу ввода
  function numOf(v) {
    const n = parseMoney(v);
    return Number.isFinite(n) ? n : 0;
  }
  function cardOf(v) {
    return { bank: v.bank, debt: numOf(v.debt), statementDay: numOf(v.statementDay), payDay: numOf(v.payDay), minPayment: numOf(v.minPayment), grace: v.grace };
  }
  function loanOf(v) {
    return { kind: v.kind, balance: numOf(v.balance), rate: (v.kind || "credit") === "credit" ? numOf(v.rate) : 0, payment: numOf(v.payment), left: numOf(v.left) };
  }

  function openForm(kind, id) {
    const spec = FORMS[kind];
    const item = id ? data[kind].find((x) => x.id === id) : null;
    const defaults = typeof spec.defaults === "function" ? spec.defaults() : spec.defaults || {};
    drawerState = { kind, id, values: Object.assign({}, defaults, item || {}), error: "" };
    drawRender();
  }

  function fieldHtml(f, v) {
    const val = v[f.key];
    let input;
    if (f.type === "seg") {
      const opts = typeof f.options === "function" ? f.options() : f.options;
      input = `<div class="seg is-small" style="flex-wrap:wrap">${opts.map(([value, label]) => `<button type="button" data-seg="${f.key}" data-val="${esc(JSON.stringify(value))}" class="${val === value ? "is-on" : ""}">${esc(label)}</button>`).join("")}</div>`;
    } else if (f.type === "date") {
      input = `<input type="date" data-f="${f.key}" value="${esc(val || "")}">`;
    } else {
      const empty = val === undefined || val === null || val === "" || ((f.type === "money" || f.type === "int" || f.optional) && Number(val) === 0 && typeof val === "number");
      const shown = empty ? "" : f.type === "money" && typeof val === "number" ? nf.format(val) : val;
      const ph = typeof f.placeholder === "function" ? f.placeholder(v) : f.placeholder || "";
      input = `<input type="text" ${f.type === "text" ? "" : 'inputmode="decimal" class="num"'} data-f="${f.key}" value="${esc(shown)}" placeholder="${esc(ph)}">`;
    }
    const hint = typeof f.hint === "function" ? f.hint(v) : f.hint;
    return `<label class="field"><span>${f.label}</span>${input}${hint ? `<small class="hint" data-hint="${f.key}">${hint}</small>` : ""}</label>`;
  }

  function drawRender() {
    const wrap = $("drawer");
    if (!drawerState) {
      wrap.hidden = true;
      wrap.innerHTML = "";
      return;
    }
    const { kind, id, values, error } = drawerState;
    const spec = FORMS[kind];
    if (drawerState.custom) {
      wrap.innerHTML = `<div class="drawer" role="dialog" aria-modal="true">${drawerState.custom()}</div>`;
    } else {
      const visible = spec.fields.filter((f) => !f.show || f.show(values));
      let body = "";
      for (let i = 0; i < visible.length; i += 1) {
        const f = visible[i];
        if (f.half && visible[i + 1] && visible[i + 1].half) {
          body += `<div class="field-row">${fieldHtml(f, values)}${fieldHtml(visible[i + 1], values)}</div>`;
          i += 1;
        } else body += fieldHtml(f, values);
      }
      const hint = spec.hint ? `<p class="hint">${typeof spec.hint === "function" ? spec.hint(values) : spec.hint[values.bank] || ""}</p>` : "";
      wrap.innerHTML = `<div class="drawer" role="dialog" aria-modal="true"><h2>${spec.title[id ? 1 : 0]}</h2>${hint}${body}${error ? `<p class="err">${esc(error)}</p>` : ""}
        <div class="drawer-actions"><button type="button" class="btn btn-primary" data-dr="save">Сохранить</button><button type="button" class="btn" data-dr="cancel">Отмена</button></div></div>`;
    }
    const wasHidden = wrap.hidden;
    wrap.hidden = false;
    if (!wasHidden) wrap.querySelector(".drawer").style.animation = "none";
    else {
      const first = wrap.querySelector("input");
      if (first) setTimeout(() => first.focus(), 30);
    }
  }

  // Подсказки и рассчитанные значения обновляются по ходу ввода, без перерисовки формы
  document.addEventListener("input", (event) => {
    if (!drawerState || !event.target.closest("#drawer")) return;
    if (drawerState.custom) {
      if (!drawerState.live) return;
      readInputs();
      const out = $("refi-out");
      if (out) out.innerHTML = drawerState.live();
      return;
    }
    readInputs();
    const spec = FORMS[drawerState.kind];
    for (const f of spec.fields) {
      if (f.show && !f.show(drawerState.values)) continue;
      const el = $("drawer").querySelector(`[data-f="${f.key}"]`);
      if (el && typeof f.placeholder === "function") el.placeholder = f.placeholder(drawerState.values);
      const h = $("drawer").querySelector(`[data-hint="${f.key}"]`);
      if (h && typeof f.hint === "function") h.textContent = f.hint(drawerState.values);
    }
  });

  function readInputs() {
    if (!drawerState) return;
    $("drawer")
      .querySelectorAll("[data-f]")
      .forEach((el) => {
        drawerState.values[el.dataset.f] = el.value;
      });
  }

  function saveForm() {
    readInputs();
    const { kind, id, values } = drawerState;
    const spec = FORMS[kind];
    const out = {};
    for (const f of spec.fields) {
      if (f.show && !f.show(values)) continue;
      let v = values[f.key];
      if (f.type === "money" || f.type === "int" || f.type === "day") {
        const n = parseMoney(v);
        if (Number.isNaN(n)) return formError(`«${f.label}»: нужно число.`);
        v = n === null ? 0 : n;
        if (f.type === "day" && f.optional && n === null) {
          out[f.key] = 0;
          continue;
        }
        if (f.type === "day") {
          if (v < 1 || v > 31) return formError("Число месяца — от 1 до 31.");
          v = Math.round(v);
        }
        if (f.type === "int") v = Math.max(0, Math.round(v));
      }
      out[f.key] = v;
    }
    if ("name" in out && !String(out.name || "").trim() && kind !== "cards" && kind !== "loans") return formError("Нужно название.");
    if (kind === "expenses" && !(out.amount > 0)) return formError("Нужна сумма.");
    if (kind === "cards") {
      if (!String(out.name || "").trim()) out.name = D.bankOf(out).cardName;
      if (!out.statementDay && !out.payDay) return formError("Нужен день выписки или день платежа: они есть в приложении банка.");
      if (!out.grace) out.graceEnd = "";
    }
    if (kind === "loans") {
      if (!String(out.name || "").trim()) out.name = LOAN_KINDS.find(([k]) => k === (out.kind || "credit"))[1];
      if ((out.kind || "credit") !== "credit") out.rate = 0;
      if (out.kind === "person") {
        if (!(out.balance > 0)) return formError("Нужна сумма долга.");
        out.payment = 0;
        out.left = 0;
      } else out.by = "";
      const t = D.loanTerms(out);
      if (out.kind !== "person" && (!t.payment || !t.left)) return formError("Нужен остаток и платёж в месяц или сколько месяцев осталось.");
      if (out.kind !== "person" && !Number.isFinite(t.left)) return formError("Платёж меньше процентов: так долг не уменьшается.");
      if (!out.balance) out.balance = t.balance;
    }
    if (spec.fields.some((f) => f.type === "date" && !f.optional && (!f.show || f.show(values)) && !out[f.key]) && kind !== "cards") return formError("Нужна дата.");
    if (kind === "goals" && !(out.target > 0)) return formError("Нужна сумма цели.");
    if (kind === "expenses") {
      const acc = data.accounts.find((a) => a.id === out.accountId);
      if (acc) acc.balance = Number(acc.balance || 0) - out.amount;
    }
    if (id) Object.assign(data[kind].find((x) => x.id === id), out);
    else data[kind].push(Object.assign({ id: uid() }, out));
    drawerState = null;
    drawRender();
    commit();
  }

  function formError(text) {
    drawerState.error = text;
    drawRender();
  }

  // Отметить платёж оплаченным: списать со счёта и уменьшить долг карты / число платежей кредита
  function openPay(key) {
    const ev = fc.events.find((e) => e.key === key) || F.buildEvents(data, todayKey(), 400).find((e) => e.key === key);
    if (!ev) return;
    drawerState = {
      kind: "pay",
      values: { accountId: data.accounts[0] ? data.accounts[0].id : "" },
      custom: () => {
        const opts = [["", "Не списывать"], ...data.accounts.map((a) => [a.id, a.name])];
        return `<h2>Оплачено</h2><p>${esc(ev.name)}, ${esc(longDate(ev.date))}</p><p class="chart-total num">${rub(ev.amount)}</p>
          <label class="field"><span>Списать со счёта</span><div class="seg is-small" style="flex-wrap:wrap">${opts.map(([v, l]) => `<button type="button" data-seg="accountId" data-val="${esc(JSON.stringify(v))}" class="${drawerState.values.accountId === v ? "is-on" : ""}">${esc(l)}</button>`).join("")}</div></label>
          <div class="drawer-actions"><button type="button" class="btn btn-primary" data-dr="pay">Отметить</button><button type="button" class="btn" data-dr="cancel">Отмена</button></div>`;
      },
      ev,
    };
    drawRender();
  }

  function confirmPay() {
    const { ev, values } = drawerState;
    data.paid[ev.key] = new Date().toISOString();
    const acc = data.accounts.find((a) => a.id === values.accountId);
    if (acc) acc.balance = Number(acc.balance || 0) - ev.amount;
    if (ev.source === "card" || ev.source === "grace") {
      const card = data.cards.find((c) => c.id === ev.refId);
      if (card) {
        card.debt = Math.max(0, Number(card.debt || 0) - ev.amount);
        card.minPayment = 0; // вписанный минимум был на этот месяц, дальше — по тарифу от нового долга
        if (ev.source === "grace") card.graceEnd = "";
      }
    }
    if (ev.source === "loan") {
      const loan = data.loans.find((l) => l.id === ev.refId);
      if (loan) {
        const t = D.loanTerms(loan);
        loan.balance = Math.max(0, Math.round(t.balance * (1 + t.rate / 1200) - ev.amount));
        if (Number(loan.left) > 0) loan.left = Number(loan.left) - 1;
        if (!loan.payment) loan.payment = t.payment;
      }
    }
    drawerState = null;
    drawRender();
    toast(`Отмечено: ${ev.name}`);
    commit();
  }

  function openRentbot() {
    drawerState = {
      kind: "rentbot",
      values: { auto: data.settings.rentbotAuto !== false, rentbotDaily: data.settings.rentbotDaily, rentbotFactor: Math.round(data.settings.rentbotFactor * 100) },
      custom: () => `<h2>Largo Rent Bot</h2><p class="hint">Прибыль в день берётся из «Аналитики» Rent Bot: среднее за 30 полных дней. В прогноз идёт только часть, чтобы не рассчитывать на лучшие дни.</p>
        <label class="field"><span>Прибыль в день</span><div class="seg is-small">${[[true, "Из Rent Bot"], [false, "Вручную"]].map(([v, l]) => `<button type="button" data-seg="auto" data-val="${v}" class="${drawerState.values.auto === v ? "is-on" : ""}">${l}</button>`).join("")}</div></label>
        ${drawerState.values.auto
          ? `<p class="hint">${rbData() ? `Сейчас ${rub(rbData().avgNet30)} в день.` : `Rent Bot ещё не ответил: до первого ответа в прогнозе ручное значение, ${rub(data.settings.rentbotDaily)} в день.`}</p>`
          : `<label class="field"><span>Прибыль в день, ₽</span><input type="text" inputmode="decimal" class="num" data-f="rentbotDaily" value="${esc(nf.format(drawerState.values.rentbotDaily || 0))}"></label>`}
        <label class="field"><span>Закладывать в прогноз, %</span><input type="text" inputmode="decimal" class="num" data-f="rentbotFactor" value="${esc(drawerState.values.rentbotFactor)}"></label>
        ${drawerState.error ? `<p class="err">${esc(drawerState.error)}</p>` : ""}
        <div class="drawer-actions"><button type="button" class="btn btn-primary" data-dr="rentbot">Сохранить</button><button type="button" class="btn" data-dr="cancel">Отмена</button></div>`,
    };
    drawRender();
  }

  function saveRentbot() {
    readInputs();
    const daily = parseMoney(drawerState.values.rentbotDaily);
    const factor = parseMoney(drawerState.values.rentbotFactor);
    if (Number.isNaN(daily) || Number.isNaN(factor) || factor === null || factor < 0 || factor > 100) return formError("Проверь числа: процент от 0 до 100.");
    data.settings.rentbotAuto = drawerState.values.auto;
    if (!drawerState.values.auto) data.settings.rentbotDaily = Math.max(0, daily || 0);
    data.settings.rentbotFactor = factor / 100;
    drawerState = null;
    drawRender();
    commit();
  }

  // Удаление — второе нажатие подтверждает («Точно?»), как sure() в Rent Bot
  function sure(btn, fn) {
    if (btn.dataset.sure) return fn();
    btn.dataset.sure = "1";
    const label = btn.textContent;
    btn.textContent = "Точно?";
    setTimeout(() => {
      if (!btn.isConnected) return;
      delete btn.dataset.sure;
      btn.textContent = label;
    }, 2500);
  }

  // ---------- события ----------
  document.addEventListener("click", (event) => {
    const t = event.target;
    const face = t.closest("[data-face]");
    if (face) return flipTo(face.dataset.face);
    const po = t.closest("[data-payoff]");
    if (po) {
      data.settings.payoffMonths = Number(po.dataset.payoff);
      return commit();
    }
    const yn = t.closest("[data-yn]");
    if (yn) {
      const [key, val] = yn.dataset.yn.split(":");
      data.settings[key] = val === "1";
      return commit();
    }
    const rd = t.closest("[data-remind]");
    if (rd) {
      const d = Number(rd.dataset.remind);
      const cur = remindDays();
      data.settings.remindDays = (cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d]).sort((a, b) => b - a);
      return commit();
    }
    const fp = t.closest("[data-funpay]");
    if (fp) {
      data.settings.funpayInFree = fp.dataset.funpay === "1";
      return commit();
    }
    const om = t.closest("[data-omonth]");
    if (om) {
      const [y, m] = (outMonth || todayKey().slice(0, 7)).split("-").map(Number);
      const next = F.toKey(new Date(y, m - 1 + Number(om.dataset.omonth), 1)).slice(0, 7);
      if (next > todayKey().slice(0, 7)) return;
      outMonth = next;
      return render(false);
    }
    const hz = t.closest("[data-horizon]");
    if (hz) {
      data.settings.horizon = Number(hz.dataset.horizon);
      homeAnim += 1;
      return commit();
    }
    const cal = t.closest("[data-cal]");
    if (cal) {
      const d = F.fromKey(calMonth);
      calMonth = F.toKey(new Date(d.getFullYear(), d.getMonth() + Number(cal.dataset.cal), 1));
      return render(false);
    }
    const day = t.closest("[data-day]");
    if (day) {
      calSel = day.dataset.day;
      return render(false);
    }
    const pay = t.closest("[data-pay]");
    if (pay) return openPay(pay.dataset.pay);
    const edit = t.closest("[data-edit]");
    if (edit && !t.closest("[data-del]") && !t.closest("[data-act]")) {
      const [kind, id] = edit.dataset.edit.split(":");
      return openForm(kind, id);
    }
    const del = t.closest("[data-del]");
    if (del)
      return sure(del, () => {
        const [kind, id] = del.dataset.del.split(":");
        const gone = data[kind].find((x) => x.id === id);
        // Удалённый расход возвращает деньги на счёт, с которого был списан
        const acc = kind === "expenses" && gone ? data.accounts.find((a) => a.id === gone.accountId) : null;
        if (acc) acc.balance = Number(acc.balance || 0) + Number(gone.amount || 0);
        data[kind] = data[kind].filter((x) => x.id !== id);
        commit();
      });
    const act = t.closest("[data-act]");
    if (act) {
      const map = { "goal-add": "goals", "account-add": "accounts", "income-add": "incomes", "card-add": "cards", "loan-add": "loans", "bill-add": "bills", "expense-add": "expenses" };
      if (act.dataset.act === "rentbot") return openRentbot();
      if (act.dataset.act === "quiet") return openQuiet();
      if (act.dataset.act === "cushion") return openCushion();
      if (act.dataset.act === "budget") return openBudget();
      if (act.dataset.act === "refi") return openRefi();
      if (act.dataset.act === "statement") return openStatement();
      if (act.dataset.act === "onboard-done") {
        data.settings.onboarded = true;
        view = "home";
        return commit();
      }
      if (act.dataset.act === "onboard-again") {
        data.settings.onboarded = false;
        view = "start";
        return commit();
      }
      if (act.dataset.act === "backup-export") return backupExport();
      if (act.dataset.act === "backup-import") return sure(act, backupImport);
      if (act.dataset.act === "save-open") return openSave(act.dataset.to);
      if (act.dataset.act === "notify-check") return notifyCheck();
      if (act.dataset.act === "notify-test") return api && api.notifyTest ? api.notifyTest() : toast("Уведомления работают только в приложении.");
      if (map[act.dataset.act]) return openForm(map[act.dataset.act]);
    }
    // боковая форма
    const rf = t.closest("[data-refi]");
    if (rf && drawerState) {
      readInputs();
      const ids = drawerState.values.ids;
      const id = rf.dataset.refi;
      drawerState.values.ids = ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
      return drawRender();
    }
    const seg = t.closest("[data-seg]");
    if (seg && drawerState) {
      readInputs();
      drawerState.values[seg.dataset.seg] = JSON.parse(seg.dataset.val);
      return drawRender();
    }
    const dr = t.closest("[data-dr]");
    if (dr) {
      if (dr.dataset.dr === "save") return saveForm();
      if (dr.dataset.dr === "pay") return confirmPay();
      if (dr.dataset.dr === "rentbot") return saveRentbot();
      if (dr.dataset.dr === "quiet") return saveQuiet();
      if (dr.dataset.dr === "cushion") return saveCushion();
      if (dr.dataset.dr === "budget") return saveBudget();
      if (dr.dataset.dr === "refi") return sure(dr, applyRefi);
      if (dr.dataset.dr === "statement") return applyStatement();
      if (dr.dataset.dr === "save-money") return confirmSave();
      drawerState = null;
      return drawRender();
    }
    if (t.id === "drawer") {
      drawerState = null;
      drawRender();
    }
  });
  document.addEventListener("keydown", (event) => {
    if (!drawerState) return;
    if (event.key === "Escape") {
      drawerState = null;
      drawRender();
    } else if (event.key === "Enter" && event.target.tagName === "INPUT") {
      const primary = $("drawer").querySelector(".btn-primary");
      if (primary) primary.click();
    }
  });

  // ---------- окно ----------
  function setupWindow() {
    if (!api) return;
    $("tb-min").onclick = () => api.minimize();
    $("tb-max").onclick = () => api.maximize();
    $("tb-close").onclick = () => api.close();
    api.version().then((v) => ($("foot-version").textContent = `v${v}`));
    const upd = $("tb-update");
    const paint = (s) => {
      upd.hidden = !s.available;
      upd.title = s.available ? `Обновить до ${s.latest}` : "";
    };
    api.getUpdate().then(paint);
    api.onUpdateChanged(paint);
    upd.onclick = () => api.installUpdate();
  }

  // Смена суток, пока окно открыто: прогноз считается от нового «сегодня»
  let lastDay = todayKey();
  setInterval(() => {
    if (todayKey() !== lastDay) {
      lastDay = todayKey();
      render(false);
    }
  }, 60000);

  async function start() {
    setupWindow();
    if (api) {
      const res = await api.load();
      if (res && res.ok) {
        data = migrate(res.data);
        if (res.restored) toast("Файл данных был повреждён — открыта последняя копия.");
      } else {
        data = migrate(null);
        toast(`Данные не открылись: ${(res && res.error) || "ошибка"}. Изменения не сохраняются.`);
        api.save = async () => ({ ok: false, error: "файл данных не прочитан" });
      }
    }
    if (!data.settings.onboarded) view = "start";
    render(true);
    if (api && api.onNotifyOpen) api.onNotifyOpen(openDay);
    if (api && api.rentbotLast) {
      api.onRentbot(applyRentbot);
      api.rentbotLast().then(applyRentbot);
    }
  }
  start();
})();
