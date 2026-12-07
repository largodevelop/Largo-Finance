# Карта проекта Largo Finance

Личные финансы для Windows: доходы (включая прибыль Largo Rent Bot), кредитные карты и кредиты, обязательные платежи, траты на жизнь, прогноз «хватит / не хватит», подушка и цели, напоминания.

## Стек и команды
- Electron 33, обычный JS без фреймворка и сборщика. Окно без рамки, трей, автозапуск, одно окно (single-instance).
- `npm start` — запуск из исходников.
- `npm test` — тесты Node (`assert`), без зависимостей.
- `npm run lint` — ESLint.
- `npm run build` — `electron-builder --win dir` → `release/win-unpacked`.
- `npm run install:local` — ставит в `%LOCALAPPDATA%\Programs\Largo Finance` и пересоздаёт ярлык на рабочем столе.
- Превью в браузере без Electron: `python -m http.server 8790 --bind 127.0.0.1`, потом открыть `/tests/preview.html` (тестовые данные, мост `window.largo` подменён).
- Выпуск: zip из `release/win-unpacked/*` → `LargoFinance-win.zip`, релиз GitHub `largodevelop/Largo-Finance` (публичный). Обновления проверяет `electron/updater.js`.

## Папки
```
electron/   главный процесс: окно, IPC, хранилище, Rent Bot, напоминания, PDF, обновления
public/     окно: index.html, app.js (все экраны), app.css, chart.js и чистые модули расчётов
tests/      *.test.js (node), preview.html (окно в браузере), store-check.js (шифрование в Electron)
scripts/    make-icon.js (иконка), after-pack.js (иконка в exe), install-local.ps1
build/      иконки (генерируются)
docs/       REFERENCES.md, reference/ (скриншоты), AGENT_PROMPT.md
```

## Чистые модули (public/, UMD: `window.X` в окне, `require` в Node и тестах)
Порядок подключения в `index.html`: debts → goals → budget → statement → forecast → chart → app.

| Файл | window | Назначение | Главное |
|---|---|---|---|
| `debts.js` | `Debts` | карты, кредиты, план погашения | `BANKS`, `cardMin`, `cardMinAuto`, `cardRate`, `payDayOf`, `payDates`, `cardEvents`, `annuity`, `monthsToPay`, `loanTerms`, `debtList`, `minimumPath`, `monthlyFlow`, `payoffPlan`, `refinance`, `migrateCard` |
| `goals.js` | `Goals` | подушка и цели (← debts) | `cushion`, `goalStatus`, `savingsPlan`, `mandatoryMonthly`, `monthsUntil` |
| `budget.js` | `Budget` | сколько можно тратить на жизнь, куда уходят деньги (← debts, goals) | `budget`, `outflows`, `shares`, `CATEGORIES`, `SHARES` |
| `statement.js` | `Statement` | разбор выписки PDF (строки через « \| ») | `parse`, `parseTbankCard`, `money`, `date`, `category` |
| `forecast.js` | `Forecast` | события и остаток по дням (← debts, budget) | `prepare`, `forecast`, `buildEvents`, `rentbotInfo`, даты (`toKey`, `addDays`, `daysBetween`, `monthly`) |
| `chart.js` | `LargoChart` | линейный график (перенос из Rent Bot) | `draw` |
| `app.js` | — | все экраны, формы, обработчики | см. «Экраны» |

## Главный процесс (electron/)
- `main.js` — окно, трей, IPC: `data:load/save`, `app:version`, `rentbot:last/refresh`, `backup:export/import`, `statement:open`, `notify:check/test`, `window:*`, `update:status/install`.
- `preload.js` — мост `window.largo` (load, save, rentbotLast, statementOpen, backup*, notify*, окно, обновления).
- `store.js` — `load`/`save`: `%APPDATA%\largo-finance\finance.dat`, шифрование safeStorage (DPAPI), запись через временный файл, копия `finance.bak`.
- `rentbot.js` — `fetchSummary`, `start`: опрос `http://127.0.0.1:8765/api/finance/summary` раз в 10 мин.
- `remind.js` (чистый) — `due(data, now, sent)`: какие напоминания пора показать; `bundle`, `inQuiet`, `prune`.
- `notifier.js` — расписание проверок (час, после сна, после сохранения), `notified.json`, ярлык в «Пуске» с AUMID `dev.largo.finance`, автозапуск `--hidden`.
- `pdftext.js` — `pdfLines(file)`: pdfjs-dist (распакован из asar), строки по высоте.
- `updater.js` — `checkForUpdate`, `download`, `applyAndRestart`: последний релиз GitHub.

## Модель данных (`data`, один объект, `version: 1`)
- `accounts[]` — `{id, name, kind: card|cash|savings, balance}`. Счета `savings` — накопления, в свободные деньги не входят.
- `incomes[]` — `{id, name, amount, day}` или разовый `{once: true, date}`.
- `bills[]` — обязательные платежи `{id, name, amount, day}`.
- `cards[]` — `{id, bank: tbank|alfa|other, name, limit, debt, statementDay, payDay?, grace, graceEnd? (Альфа), minPayment? (ручной), rate?, contract?, last4?, statementAt?}`.
- `loans[]` — `{id, kind: credit|installment|person, name, balance, rate, day, payment, left}`. У `person` нет процентов и графика, есть `by` (вернуть до).
- `expenses[]` — `{id, date, amount, category, note, accountId, src?}`. `src` — ключ строки выписки, защищает от дублей.
- `goals[]` — `{id, name, target, saved, by?}`.
- `paid{}` — отмеченные оплаты: ключ события `source:refId:date`.
- `rentbot` — последний ответ Rent Bot (`days`, `avgNet30`, `total30`, `balance`).
- `settings` — горизонт, Rent Bot (`rentbotOn`, `rentbotAuto`, `rentbotDaily`, `rentbotFactor`, `funpayInFree`), напоминания (`remindDays`, `quiet*`, `notifyGap`, `notifyGrace`, `autostart`), `payoffMonths`, подушка (`cushionMode`, `cushionMonths`, `cushionAmount`), бюджет (`saveMode`, `savePct`, `saveAmount`, `livingMin`, `spendShares`, `livingInForecast`), `onboarded`.
- Миграция старых данных: `migrate()` в `app.js` и `D.migrateCard`.

## Формулы
- **Свободно сейчас** — `F.prepare`: счета без `savings` плюс доступный баланс FunPay.
- **Прогноз** — `F.forecast`: каждый день остаток + Rent Bot (`daily × rentbotFactor`) − траты на жизнь (`budget().daily`), плюс события `buildEvents` (доходы, платежи, кредиты, `D.cardEvents`).
- **Нужно заработать к дате** — `forecast().firstGap`: первое списание, после которого остаток < 0. Сумма, дней до него, сколько это в день. Показывает `heroHtml` в `app.js` (вместо «Можно тратить сегодня»).
- **Минимальный платёж** — `D.cardMin`: процент долга по пресету банка, но не меньше порога и не больше долга (Т 8 % / 600 ₽, Альфа 3 % / 300 ₽, другой 5 % / 500 ₽). Ручной `minPayment` важнее, пока долг не изменился. `cardMinAuto` — без ручного.
- **Дни карты** — `payDayOf`: день выписки + отсрочка банка (Т +25, Альфа +20). `cardEvents`: льгота «вся выписка», льгота Альфы до `graceEnd`, иначе минимум каждый месяц.
- **Только минимумы** — `D.minimumPath`: месяцев до нуля и сумма процентов. Долги людям не входят.
- **План погашения** — `D.payoffPlan(data, months, rentDaily, today)`: аннуитет каждого долга на срок, долги людям — поровну до даты возврата. Затем `need` и `diff = monthlyFlow.free − need`.
- **Рефинансирование** — `D.refinance(data, ids, rate, months, fee)`: «как сейчас» (тот же срок, ставки долгов) против нового аннуитета. Выгода и порог ставки находятся бисекцией.
- **Подушка** — `G.cushion`: цель = `cushionMonths × mandatoryMonthly` (платежи + минимумы) или своя сумма. Собрано = накопления − отложенное на цели. `covers` — на сколько месяцев хватит.
- **На жизнь** — `B.budget`: доходы и Rent Bot − платежи − план по долгам − цели со сроком − накопления (% или сумма; 0, если подушка собрана и целей без срока нет) = `living`. Делится на 30 дней и по долям категорий. Месяц: лимит, потрачено, осталось в день.
- **Куда уходят деньги** — `B.outflows(data, "YYYY-MM")`: обязательные платежи (по плану), долги (обязательные платежи), траты месяца по категориям (факт). Доли в %, больше 9 пунктов — «Остальное».
- **Цели** — `G.goalStatus` (в месяц до срока), `G.savingsPlan(data, today, rentDaily, living)` (очередь: подушка, потом цели без срока).

## Экраны (`app.js`, `render()` → `*Html()`)
- `start` «Начало» → `startHtml`: 5 шагов первой настройки.
- `home` «Сводка» → `homeHtml`: главный блок `heroHtml` (не хватает денег — «Нужно заработать к дате», хватает — «Можно тратить сегодня» с остатком по категориям), 4 KPI `kpisHtml` (свободно, долги и дата выхода, подушка в днях, Rent Bot или обязательное), ниже три вида. «Деньги» (`moneyFace`: ближайшие платежи с остатком после каждого, карты с льготой и планом). «Календарь» (`calFace`). «График» (`chartFace`, `LargoChart`). Крупные суммы — `big()`: ₽ мельче цифр.
- `incomes` → `incomesHtml`, `rentbotPanel`.
- `accounts` → `accountsHtml`.
- `debts` → `debtsHtml`: карты, кредиты, `planPanel`. Окна: выписка (`openStatement`/`applyStatement`), «Сравнить кредит» (`openRefi`/`applyRefi`).
- `goals` → `goalsHtml`: подушка, цели, «Отложить» (`openSave`).
- `expenses` → `expensesHtml`: `outflowPanel` (круг «Куда уходят деньги» по месяцам, разноцветный, `OUT_COLORS`), `budgetPanel` (на жизнь, «Настроить» → `openBudget`), траты, обязательные платежи.
- Меню (`NAV_MAIN`): Сводка, Расходы, Долги, Доходы, Счета, Цели; Настройки отдельно.
- `settings` → `settingsHtml`: Rent Bot, уведомления, данные.
- Формы: `FORMS` и `openForm`/`saveForm` (поля seg, money, day, date, int; `show`, `hint`, `placeholder` — функции от значений). Своё окно: `drawerState.custom` (+ `live` для пересчёта на лету).

## Тесты
`forecast`, `debts`, `goals`, `statement`, `remind`, `budget` (`tests/*.test.js`). Данные в тестах выдуманные.
