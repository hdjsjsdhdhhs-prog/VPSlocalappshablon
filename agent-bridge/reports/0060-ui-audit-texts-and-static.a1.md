---
task: "0060"
attempt: 1
result: done
created: 2026-12-11
---

# Отчёт по задаче 0060, попытка 1

`result`: `done` — все критерии приёмки выполнены и проверены; оговорки — в разделах «Не проверено» и «Отклонения».

## Итог одной строкой
Модуль `texts` (`pnpm ui:audit --checks texts`) и опись `audit-static` готовы и прогнаны: 236 кадров (7 групп уровня 1, 98 экранов, 390 и 1280, обе темы у витрины) → 1016 уникальных строк, 0 сбоев; 15 правил описи дали числа; шесть мутаций текстов ловятся, «скрытый текст» не собирается; продукт не менялся (SHA-256 до/после совпали, различий 0).

## Что сделано
- **Часть A.** `texts` добавлен в `CheckModule`/`parseChecks`/`all` (без флага поведение прежнее, `--checks axe,keys,motion` не затрагивает `texts`, `all` = четыре модуля). Чистая часть — `audit-checks/texts-core.ts` (`classifyText`, `aggregateTexts`, отчёт, дамп, списки `LATIN_ALLOWED`/`TECH_ALLOWED`/`ABBREVIATIONS`/`PROPER_NAMES`/`LONG_LABEL_ALLOWED` с причиной у каждой записи), браузерная — `audit-checks/texts.ts` (`TreeWalker`, виды `text`/`sr`/`aria-label`/`title`/`placeholder`/`alt`/`value`/`option`/текст кнопки, без `iframe`, обрезка 200 знаков, числовые строки не собираются). Двенадцать правил линта: `exclaim`, `filler`, `emoji`, `ascii-quotes`, `three-dots`, `hyphen-dash`, `latin-leak`, `tech-leak`, `title-case`, `trailing-dot-short`, `too-long-label`, `dup-label` (замечание). Выход: `_texts.json`, `_texts.md`, `_texts-dump.txt` (67 154 байта ≤ 150 КБ, один файл), `--resume` работает.
- **Часть B.** `scripts/ui-shots/audit-static.ts` (обвязка по файлам) + `audit-static-rules.ts` (15 правил — чистые функции над строкой исходника). Выход: `_static.json`, `_static.md`; `COLOR_DATA_FILES` подавляют и показываются отдельно (126 подавленных вхождений, с причиной).
- **Часть C.** Тесты: `audit-texts.test.ts` (45; правила, агрегация, отчёт, план, хеш и готовность к `--resume`), `audit-static.test.ts` (35), расширен `audit-checks.test.ts` (разбор `texts`/`all`/порядка запуска; 42 в файле). Мутации — в `audit-checks-mutations.ts`.
- **Часть D.** Первый прогон (ниже). Продукт не правился, найденное не исправлялось.
- Эта запись — продолжение сессии, которая оборвалась на этапе «итоговый прогон»: код и тесты писала она (по `PROGRESS.md`); исходники модулей я целиком не перечитывал, а **заново прогнал** все проверки на финальном дереве (ниже), перепрогнал `texts` начисто, прочитал результаты и поправил одну мелочь в `run.ts` (см. «Отклонения»).

## Изменённые файлы
Всё внутри `scripts/ui-shots/` (каталог в Git пока не отслеживается, поэтому в `git status` он одной строкой) и новые файлы в `agent-bridge/reports/shots/audit/`:
- `scripts/ui-shots/audit-checks/texts-core.ts` — новый: правила, агрегация, отчёт и дамп текстов.
- `scripts/ui-shots/audit-checks/texts.ts` — новый: браузерный сбор строк.
- `scripts/ui-shots/audit-checks/{types,plan,run}.ts` — модуль `texts` в плане, записях, `--resume`, группах; `run.ts` — ещё правка учёта сбоев при `--resume` (см. «Отклонения»).
- `scripts/ui-shots/audit-static.ts`, `audit-static-rules.ts` — новые: опись кода.
- `scripts/ui-shots/audit-texts.test.ts`, `audit-static.test.ts` — новые тесты; `audit-checks.test.ts`, `audit-checks-mutations.ts` — расширены.
- `agent-bridge/reports/shots/audit/_texts.json`, `_texts.md`, `_texts-dump.txt`, `_static.json`, `_static.md` — результаты прогона. `_audit.json`, `_checks.json/md` не менялись.
- Не менялись: `src/**`, `supabase/**`, `infra/**`, `e2e/**`, `package.json`, `pnpm-lock.yaml`, формат `_audit.json`, `scripts/ui-shots/run.ts`.

## Проверки (только реально выполненные)
| Команда | Результат |
| --- | --- |
| SHA-256 всех файлов `src/**`, `supabase/**`, `infra/**`, `e2e/**`, `package.json`, `pnpm-lock.yaml` до (`C:\Temp\sha0060-before.json`) и после | до: 497 файлов, сводный `620AB24EB95D6303A1129C7BEE98A3C841B2548FB18FCBEB8D8A14995AD9547A`; после: 497 файлов, тот же сводный хеш; **различий: 0** |
| `pnpm test scripts/ui-shots/audit-texts.test.ts audit-static.test.ts audit-checks.test.ts audit-args.test.ts audit-report.test.ts --no-file-parallelism` | 5 файлов, 148 тестов зелёные (texts 45, static 35, checks 42, args 5, report 21) |
| `pnpm test --no-file-parallelism` (один раз, на финальном дереве, после правки `run.ts`) | 173 файла, 2960 тестов зелёные (было 2879 в 171 файле), 1274 с; в выводе «Not implemented: Window's scrollTo()» — шум jsdom, не ошибка |
| `pnpm lint` | 0 ошибок, 0 предупреждений |
| `pnpm typecheck` | без ошибок |
| `pnpm check:tenant-names` | ✔ 26 строк из `tenants/` проверено в 234 файлах |
| `pnpm exec tsx scripts/ui-shots/audit-checks-mutations.ts` | 7 из 7 текстовых случаев как ожидалось, 5 из 5 прежних (axe/keys/motion) ловятся — числа ниже |
| `pnpm ui:audit --checks texts --group <группа>` × 7 (без `--resume`, начисто) | 236 записей, 0 сбоев; время групп ниже |
| `--resume` в копии каталога результатов (`--out C:\Temp\o0060`, в `_texts.json` вручную вписан устаревший сбой кадра `admin-dashboard 390`), группа `shell-hub` | «пропущено по --resume: 8; сбоев: 0», в файле после прогона `failed: 0`, 236 записей — правка `run.ts` работает; рабочие результаты не затронуты |
| `pnpm exec tsx scripts/ui-shots/audit-static.ts` | прочитано 231 файл `src/**`; 15 правил, числа ниже |
| `pnpm check` одним вызовом | **не запускался** (ограничение среды: OOM при параллельных воркерах, см. задачу); вместо него — раздельные `lint`, `typecheck`, `test --no-file-parallelism`, `check:tenant-names` (все зелёные). Это дисклеймер, а не «успех» одного вызова |

### Мутации (настоящий Chromium, `page.setContent`, продукт не трогается)
| Мутация | Правило | До → после |
| --- | --- | --- |
| а) «Добро пожаловать!» | `filler` + `exclaim` | filler 0 → 1; exclaim 0 → 1 |
| б) «Click here to continue» | `latin-leak` | 0 → 1 |
| в) «Ошибка: undefined» | `tech-leak` | 0 → 1 |
| г) «Сохранить 😊» | `emoji` | 0 → 1 |
| д) `<button aria-label="…81 знак…">` | `too-long-label` | 0 → 1 |
| е) Нажмите "ОК"... | `ascii-quotes` + `three-dots` | ascii-quotes 0 → 1; three-dots 0 → 1 |
| ж) скрытый текст (`display:none`, `visibility:hidden`) с «Добро пожаловать!», «undefined» и т. п. | не собирается | filler 0 → 0; exclaim 0 → 0; tech-leak 0 → 0; latin-leak 0 → 0 |
| прежние а–д (axe/keys/motion) | как в 0059 | axe 0 → 2; keys: без индикатора 0 → 1, фокус перекрыт 0 → 1, вышел из окна 0 → 20 из 40; motion 0 → 12 |

## Критерии приёмки
- [x] `pnpm lint` — 0 предупреждений; `pnpm typecheck` ✔; `pnpm test --no-file-parallelism` — 173 файла / 2960 тестов зелёные; `check:tenant-names` ✔ — таблица проверок.
- [x] `pnpm ui:audit` и `--checks axe,keys,motion` ведут себя как в 0059: тесты разбора (`audit-args`, `audit-checks`) и `audit-report.test.ts` (формат `_audit.json`) зелёные; `_audit.json` и `_checks.json` не перезаписывались. Сам `pnpm ui:audit` без флага целиком **не** запускался (долго, не менялся) — только тестами.
- [x] `--checks texts` прошёл все 7 групп уровня 1: есть `_texts.json`, `_texts.md`, `_texts-dump.txt`; в `_texts.md` — числа по правилам, образцы, «Не измерено», пороги; подавленное (`LATIN_ALLOWED`/`TECH_ALLOWED`/`PROPER_NAMES`) показано с причиной.
- [x] `audit-static` отработал; `_static.json`/`_static.md`; у каждого из 15 правил число (есть нули: `viewport-units`, `hover-only`, `old-nav`) и описание; `COLOR_DATA_FILES` показаны (126).
- [x] Шесть мутаций текстов ловятся (до → после, таблица); «скрытый текст не собирается» подтверждён (строка ж).
- [x] Продукт не менялся: SHA-256 до/после совпали, различий 0 (оба сводных хеша выше).
- [x] Нет `#hex` в новых файлах вне данных и тестов (поиск по `texts-core.ts`, `texts.ts`, `audit-static.ts`, `audit-static-rules.ts` пуст); секретов нет; названия тенантов не используются (`check:tenant-names`).

## Скриншоты
Не требуется (инструмент).

## Первый прогон
**Числа `texts`:** кадров 236; экранов 98; уникальных строк 1016 (строк с повторами 18 246); по видам (уникальные пары «вид + строка»): text 782, sr 21, aria-label 246, title 104, placeholder 20, alt 20, option 6. Не снято: 0.

| Правило | Строк | Экранов |
| --- | ---: | ---: |
| `exclaim` | 2 | 8 |
| `filler` | 1 | 4 |
| `emoji` | 4 | 8 |
| `ascii-quotes` | 0 | 0 |
| `three-dots` | 1 | 3 |
| `hyphen-dash` | 0 | 0 |
| `latin-leak` | 2 | 98 |
| `tech-leak` | 1 | 1 |
| `title-case` | 0 | 0 |
| `trailing-dot-short` | 0 | 0 |
| `too-long-label` | 19 | 28 |
| `dup-label` (замечание) | 4 | 20 |

**Время групп `texts` (с):** shell-hub 19, products 90, orders-categories 42, builder 95, connect 71, accounts 63, storefront 165 — всего ≈ 545 с (из `timings` в `_texts.json`).

### Реальные примеры по сработавшим правилам текстов и честная оценка шума
- `exclaim` (2) и `filler` (1) — **весь шум харнесса**: оба текста — тестовые данные, а не интерфейс: «Здравствуйте! Это магазин … Нажмите кнопку ниже…» (`scripts/ui-shots/fixtures.ts:1474`, приветствие бота) и «…Загляните за подарками к празднику!» (`fixtures.ts:1600`, текст рассылки). Продукт строк с «!» и штампами не показал. Сужение: не считать строки из `textarea`/предпросмотра Telegram (введённый пользователем текст) — или оставить, но помечать «данные».
- `emoji` (4) — 3 из 4 настоящие и в исходниках: `src/features/admin/pages/BroadcastPage.tsx:319` (подсказка поля «…в каталоге 🔥»), `src/features/admin/components/PremiumEmoji.tsx:24` и `:75` (`🙂`, `🔥` как пример разметки/подсказки). Четвёртая — тестовый текст рассылки из `fixtures.ts`. Спорно: это примеры того, что вводит пользователь, но `UI-BRIEF.md` §2 запрещает эмодзи в интерфейсе — решает управляющий.
- `three-dots` (1) — настоящее: `src/features/admin/pages/BotConnectionPage.tsx:91` (`placeholder="123456789:AA..."`); в соседнем `NotificationsPage.tsx:217` уже «…» — разнобой.
- `latin-leak` (2) — «Notifications alt+T»: настоящее, на **всех 98 экранах** — подпись области уведомлений библиотеки `sonner` (`src/app/providers.tsx:19`, `<Toaster position="top-center" />`, без русской подписи); «storage timeout» — текст ошибки из данных (`fixtures.ts:1079`, `last_error`), интерфейс выводит серверную ошибку как есть (на платформенных экранах `admin-platform-dialog-*`).
- `tech-leak` (1) — настоящее: `src/features/admin/components/CreateDemoDialog.tsx:83` («…с собственным shop_id на основе DEMO-шаблона…», экран `admin-platform-dialog-create`).
- `too-long-label` (19) — шума ≈ половина: у 9–10 строк это название товара из тестовых данных внутри `aria-label` («В корзину — Подарочный набор «Утро в горах»: …»), длина задана данными, а не интерфейсом; настоящие: длинные тексты ошибок/пояснений в `title`/подписях (`admin-notifications-error`, `admin-product-new-error`, подсказка рассылки «Пользователь заблокировал бота…»), перечисление пяти складов в одном `aria-label` (`admin-products-wh-five`). Сужение: считать длину без части с названием сущности (текст в «…»).
- `dup-label` (4, замечание) — **почти весь шум (> 50 %)**: во всех четырёх случаях `aria-label` начинается с видимого текста («Ссылка» → «Ссылка: <адрес>», «Отключить» → «Отключить «Склад…»», «В корзину» → «В корзину — <товар>»), то есть правило «подпись содержит видимое имя» соблюдено и для чтения с экрана это не путаница. Сужение: не считать, если каждый `aria-label` начинается с видимого текста. Пока оставлено как есть (не подавлено молча).
- Правила с нулём — `ascii-quotes`, `hyphen-dash`, `title-case`, `trailing-dot-short`: на текущем наборе экранов настоящих срабатываний нет; живой пример не приведён, правило проверено положительным/отрицательным тестом и (для `ascii-quotes`) мутацией е.
- Подавлено с причиной (в `_texts.md`): `LATIN_ALLOWED` — 15 записей (адреса, имена ботов, e-mail, шрифты и т. п.), `TECH_ALLOWED` — 3 (в том числе `harness-origin`: адрес Vite `127.0.0.1:5193` в ссылке «Ссылка: …» — артефакт харнесса), `PROPER_NAMES` — 1 (длинное ФИО из тестовых данных).

### Опись кода: числа и примеры
| № | Правило | Вхождений | Файлов | Пример (`файл:строка`) и оценка шума |
| ---: | --- | ---: | ---: | --- |
| 1 | `color-literal` | 5 (+126 подавлено) | 5 | `src/features/admin/components/PremiumEmoji.tsx:20` `text-[#6ab3f3]`; `BotConnectionPage.tsx:460`, `BroadcastPage.tsx:108`, `NotificationsPage.tsx:162` — `text-[#2aabee]` (цвет Telegram); `StorefrontLayout.tsx:37` — `bg-[#ff5a5f]`. Все 5 настоящие, 4 из них — фирменный синий Telegram: стоит решить, вынести в токен или внести в список «бренд» |
| 2 | `arbitrary-value` | 204 | 76 | `text-[13px]` 24 раза в 13 файлах, `ring-[3px]` 15 (почти все — `components/ui/*`, стандарт shadcn), `pb-[max(1.5rem,env(safe-area-inset-bottom))]` 8. > 50 % — стандартные приёмы shadcn/safe-area; сужение: не считать `components/ui/**` и `ring-[3px]` |
| 3 | `tiny-text` | 2 | 2 | `src/features/admin/shell/AdminBottomNav.tsx:12` и `src/features/storefront/components/BottomNav.tsx:180` — `text-[11px]`; настоящие |
| 4 | `radius-census` | 175 | 76 | перепись: `features/admin` — 123 (из них `rounded-full` 32, `rounded-lg` 38, `rounded-xl` 10, произвольных 4), `components/ui` 26, `features/storefront` 19; 24 файла админки с `xl/2xl/3xl/full/[…]` — например `ShopTile.tsx` (xl 2, full 2), `variant-previews.tsx` (full 7). Это перепись, не дефекты |
| 5 | `viewport-units` | 0 | 0 | нет `100vh`/`h-screen` — хорошо; примера нет (правило проверено тестом) |
| 6 | `hover-only` | 0 | 0 | нет; примера нет (тест) |
| 7 | `outline-none` | 8 | 7 | 3 из них `components/ui/*` (`dialog.tsx:62`, `sheet.tsx:66`, `tabs.tsx:82`); `AdminShopLayout.tsx:66` — `<main tabIndex={-1} className="outline-none">` (цель программного фокуса, допустимо). > 50 % шум: контейнеры окон/листов и `tabIndex={-1}`; сужение: игнорировать `tabIndex={-1}` и контейнеры `Dialog`/`Sheet`. Что смотреть человеку: `AdminHeader.tsx:10` (пункт меню, замена — `data-[highlighted]`), `WarehouseSwitcher.tsx:69,123` |
| 8 | `save-buttons` | 32 | 15 | подписи без панели: `pages/CategoriesPage.tsx:214,325`, `components/VariantsEditor.tsx:214`, `pages/ProductEditPage.tsx:169`; `<form` без панели — 10 мест, из них 6 — окна (`*Dialog.tsx`) и 3 — формы входа (`LoginPage`, `MfaPage`, `SetPasswordPage`), где кнопка в форме нормальна. > 50 % шум; сужение: разделить страницы, окна и формы входа. Панель используют 12 файлов (`useSaveBar`/`SaveBar`) |
| 9 | `old-nav` | 0 | 0 | осиротевших вкладок и `AdminTopBar` нет |
| 10 | `native-dialogs` | 1 | 1 | `src/features/admin/pages/NotificationsPage.tsx:284` — `window.confirm('Удалить подключение? …')`; настоящее |
| 11 | `z-index` | 24 | 19 | шкала: `10` ×7, `30` ×2 (`SaveBar.tsx:89`, `StorefrontLayout.tsx`), `40` ×2 (`AdminBottomNav.tsx:35`, `BottomNav.tsx:146`), `50` ×10 (окна, листы, меню), `[60]` ×1 (`AdminShopLayout.tsx:25`, ссылка «к содержимому»), `-1` ×2 (`styles/index.css`) — разнобоя нет, шкала в целом есть |
| 12 | `emoji-in-source` | 3 | 2 | `PremiumEmoji.tsx:24`, `:75`, `BroadcastPage.tsx:319` — те же места, что у `emoji` текстов; настоящие |
| 13 | `fixed-layers` | 18 | 15 | админка 8, витрина 6, прочее 4; `AdminBottomNav.tsx:35` (`fixed bottom-0 z-40`), `SaveBar.tsx:89` (`sticky z-30`), `BottomNav.tsx:146`; боковые `aside … lg:sticky` (3 страницы) — перепись |
| 14 | `scroll-padding` | 4 | 3 | `src/styles/index.css:236` (`scroll-padding-top`, под панель сохранения) и `:242` (`scroll-padding-bottom`, под нижнюю навигацию админки), `CategoryRail.tsx:22` `scroll-px-4`; для нижней навигации витрины отступа прокрутки в `src/**` **нет** (задача связывает это с замечанием «навигация витрины перекрывает фокус») |
| 15 | `aria-label-nav` | 10 | 4 | `AdminBottomNav.tsx:33` «Разделы магазина», `AdminHeader.tsx:81` «Открыть витрину», `:87` «Меню магазина», `BottomNav.tsx:143` «Основная навигация»; выражения (`backLabel`, `ordersLabel(...)`, `collapsed ? 'Развернуть' : undefined`) — для сверки с `label-content-name-mismatch` |

Полные числа и образцы: `agent-bridge/reports/shots/audit/_texts.md`, `_static.md`. Ниже — их первые 80 строк (остальное — по ссылке).

#### Первые 80 строк `_texts.md`
~~~text
# Тексты интерфейса: линт (`pnpm ui:audit --checks texts`)

Сформировано: 2026-12-11T14:25:38.128Z. Правила: texts t2.
- кадров: 236; экранов: 98; уникальных строк: 1016; строк с повторами: 18246.
- по видам (уникальных пар «вид + строка»): text 782, sr 21, aria-label 246, title 104, placeholder 20, alt 20, option 6.
- не снято: 0.
- полный дамп: `_texts-dump.txt` (формат «вид ⇥ число экранов ⇥ строка»).

## Правила линта

| Правило | Вид | Строк | Экранов | Топ-10 строк (экраны) |
| --- | --- | ---: | ---: | --- |
| `exclaim` — Восклицательный знак | дефект | 2 | 8 | «Здравствуйте! Это магазин Демо-магазин. Нажмите кнопку ниже, чтобы открыть каталог.» (admin-bot-confirm-disconnect, admin-bot-confirm-replace, admin-bot-connected +1); «Новые поступления чая и кофе уже в каталоге. Загляните за подарками к празднику!» (admin-broadcast-confirm, admin-broadcast-leave, admin-broadcast-ready +1) |
| `filler` — Штампы и вода | дефект | 1 | 4 | «Здравствуйте! Это магазин Демо-магазин. Нажмите кнопку ниже, чтобы открыть каталог.» (admin-bot-confirm-disconnect, admin-bot-confirm-replace, admin-bot-connected +1) |
| `emoji` — Эмодзи в тексте | дефект | 4 | 8 | «<tg-emoji emoji-id="ID">🙂</tg-emoji>» (admin-bot-confirm-disconnect, admin-bot-confirm-replace, admin-bot-connected +5); «🔥» (admin-bot-confirm-disconnect, admin-bot-confirm-replace, admin-bot-connected +5); «Например: новые поступления уже в каталоге 🔥» (admin-broadcast-confirm, admin-broadcast-leave, admin-broadcast-ready +1); «Новинки недели уже в каталоге Демо-магазин. Загляните за подарками к празднику и успейте забрать их со скидкой 🔥» (admin-broadcast-confirm, admin-broadcast-leave, admin-broadcast-sending) |
| `ascii-quotes` — Прямые кавычки "…" в русском тексте | дефект | 0 | 0 | — |
| `three-dots` — Три точки вместо «…» | дефект | 1 | 3 | «123456789:AA...» (admin-bot, admin-bot-confirm-replace, admin-bot-conflict) |
| `hyphen-dash` — Дефис вместо тире | дефект | 0 | 0 | — |
| `latin-leak` — Латиница вместо русского | дефект | 2 | 98 | «Notifications alt+T» (admin-bot, admin-bot-confirm-disconnect, admin-bot-confirm-replace +95); «storage timeout» (admin-platform-dialog-create, admin-platform-dialog-delete-shop, admin-platform-dialog-transfer +1) |
| `tech-leak` — Технические следы | дефект | 1 | 1 | «Отдельный магазин с собственным shop_id на основе DEMO-шаблона: каталог, фото, оформление. Покупатели видят баннер DEMO, демо-профиль и тестовый заказ; настоящие заказы не создаются.» (admin-platform-dialog-create) |
| `title-case` — Два слова с заглавной подряд | дефект | 0 | 0 | — |
| `trailing-dot-short` — Точка в конце короткой подписи | дефект | 0 | 0 | — |
| `too-long-label` — Слишком длинная подпись | дефект | 19 | 28 | «Подарочный набор «Утро в горах»: чай, кофе, мёд и керамическая кружка ручной работы в коробке» (admin-orders, admin-orders-contacts, admin-orders-wh +18); «В корзину — Подарочный набор «Утро в горах»: чай, кофе, мёд и керамическая кружка ручной работы в коробке» (storefront-home, storefront-home-catalog-large, storefront-home-catalog-list +9); «Новогодний подарочный набор «Чаепитие у ёлки»: чай, пряности, сухофрукты и глиняная чашка ручной работы» (admin-products, admin-products-grouped, admin-products-out +2); «Новогодний подарочный набор «Чаепитие у ёлки»: чай, пряности, сухофрукты и глиняная чашка ручной работы: нет фото» (admin-products, admin-products-grouped, admin-products-out +2); «В корзину — Электроэнцефалографистка — подарочный набор из редких чаёв и керамической посуды ручной работы в коробке» (storefront-home-catalog-large, storefront-home-catalog-list, storefront-home-combo-a +1); «Пользователь заблокировал бота или удалил аккаунт. Больше сообщения ему не отправляются.» (admin-broadcast-confirm, admin-broadcast-leave, admin-broadcast-ready +1); «Бот не может отправлять сообщения в этот чат. Добавьте его администратором с правом публикации сообщений.» (admin-notifications-error); «Не сохранилось: Бот не может отправлять сообщения в этот чат. Добавьте его администратором с правом публикации сообщений.» (admin-notifications-error); «Не сохранилось: Товар создан, но варианты не записались. Повторите: товар второй раз не создастся.» (admin-product-new-error); «Основной склад: 0, Склад на Заводской: 0, Склад в центре: 0, Склад на Садовой: 0, Склад у вокзала: 0» (admin-products-wh-five) |
| `dup-label` — Одинаковый текст у кнопок с разными aria-label | замечание | 4 | 20 | «В корзину» (storefront-home, storefront-home-catalog-large, storefront-home-catalog-list +9); «Ссылка» (admin-platform, admin-platform-dialog-create, admin-platform-dialog-delete-shop +2); «Отключить» (admin-warehouse-edit, admin-warehouses, admin-warehouses-five); «Включить» (admin-warehouses-five) |

### Подавлено (`LATIN_ALLOWED`, `TECH_ALLOWED`, `ABBREVIATIONS`, `PROPER_NAMES`)

| Правило | Запись | Причина | Строк | Примеры |
| --- | --- | --- | ---: | --- |
| `latin-leak` | `url` | адрес или домен: данные, не текст интерфейса | 12 | «http://127.0.0.1:5193/s/book-corner/»; «http://127.0.0.1:5193/s/demo/»; «http://127.0.0.1:5193/s/tea-shop/» |
| `latin-leak` | `handle` | имя бота или канала: данные пользователя, не текст интерфейса | 10 | «@demo_shop_bot»; «@username»; «@demo_orders_bot» |
| `latin-leak` | `email-address` | адрес почты: данные пользователя | 4 | «owner@example.invalid»; «owner1@example.invalid»; «client@example.com» |
| `latin-leak` | `shop-path` | адрес витрины `/s/<slug>/`: данные магазина | 3 | «/s/book-corner/»; «/s/demo/»; «/s/tea-shop/» |
| `latin-leak` | `acronyms` | общепринятые сокращения без русского аналога | 2 | «<tg-emoji emoji-id="ID">🙂</tg-emoji>»; «Premium Emoji ID» |
| `latin-leak` | `fonts` | название шрифта в выборе шрифта: собственное имя гарнитуры | 2 | «Playfair Display»; «Unbounded» |
| `latin-leak` | `slug` | slug магазина (латиница через дефис): данные, а не текст интерфейса | 2 | «tea-shop»; «<tg-emoji emoji-id="ID">🙂</tg-emoji>» |
| `latin-leak` | `telegram` | название платформы или её раздела; по-русски не пишется | 2 | «Telegram»; «@BotFather» |
| `latin-leak` | `premium-emoji` | название функции Telegram | 1 | «Premium Emoji ID» |
| `tech-leak` | `harness-origin` | адрес самого харнесса (Vite 127.0.0.1:5193): ссылка на витрину строится от адреса страницы, в работе там домен платформы | 19 | «Ссылка: http://127.0.0.1:5193/s/book-corner/»; «Ссылка: http://127.0.0.1:5193/s/demo/»; «Ссылка: http://127.0.0.1:5193/s/tea-shop/» |
| `tech-leak` | `handle` | имя бота или канала в Telegram (`@имя_бота`): данные пользователя, а не идентификатор из кода | 13 | «@demo_shop_bot»; «Бот @demo_shop_bot перестанет отвечать на /start и открывать магазин. Настройки приветствия, уведомления и сам магазин не изменятся.»; «Выберите бота @demo_shop_bot → Bot Settings → Configure Mini App → Enable Mini App.» |
| `tech-leak` | `telegram-link` | пример ссылки на канал в подсказке поля (`https://t.me/имя_канала`): адрес, а не идентификатор из кода | 1 | «https://t.me/your_channel» |
| `title-case` | `Александра-Екатерина Константиновна-Вознесенская` | тестовое длинное ФИО покупателя из данных харнесса (проверка переноса): собственное имя | 1 | «Александра-Екатерина Константиновна-Вознесенская Мелентьевск» |

### `dup-label` по экранам (замечание)

- `admin-platform`: «Ссылка» → «Ссылка: http://127.0.0.1:5193/s/book-corner/», «Ссылка: http://127.0.0.1:5193/s/demo/», «Ссылка: http://127.0.0.1:5193/s/tea-shop/»
- `admin-platform-dialog-create`: «Ссылка» → «Ссылка: http://127.0.0.1:5193/s/book-corner/», «Ссылка: http://127.0.0.1:5193/s/ceramics/», «Ссылка: http://127.0.0.1:5193/s/demo-coffee/»
- `admin-platform-dialog-delete-shop`: «Ссылка» → «Ссылка: http://127.0.0.1:5193/s/book-corner/», «Ссылка: http://127.0.0.1:5193/s/ceramics/», «Ссылка: http://127.0.0.1:5193/s/demo-coffee/»
- `admin-platform-dialog-transfer`: «Ссылка» → «Ссылка: http://127.0.0.1:5193/s/book-corner/», «Ссылка: http://127.0.0.1:5193/s/ceramics/», «Ссылка: http://127.0.0.1:5193/s/demo-coffee/»
- `admin-platform-states`: «Ссылка» → «Ссылка: http://127.0.0.1:5193/s/book-corner/», «Ссылка: http://127.0.0.1:5193/s/ceramics/», «Ссылка: http://127.0.0.1:5193/s/demo-coffee/»
- `admin-warehouse-edit`: «Отключить» → «Отключить «Основной склад»», «Отключить «Склад на Заводской»»
- `admin-warehouses`: «Отключить» → «Отключить «Основной склад»», «Отключить «Склад на Заводской»»
- `admin-warehouses-five`: «Включить» → «Включить «Склад в центре»», «Включить «Склад у вокзала»»; «Отключить» → «Отключить «Основной склад»», «Отключить «Склад на Заводской»», «Отключить «Склад на Садовой»»
- `storefront-home`: «В корзину» → «В корзину — Кофе в зёрнах, свежая обжарка, 250 г», «В корзину — Мёд липовый, 250 г», «В корзину — Подарочный набор «Утро в горах»: чай, кофе, мёд и керамическая кружка ручной работы в коробке»
- `storefront-home-catalog-large`: «В корзину» → «В корзину — Кофе в зёрнах, свежая обжарка, 250 г», «В корзину — Мёд липовый, 250 г», «В корзину — Набор посуды на шесть персон»
- `storefront-home-catalog-list`: «В корзину» → «В корзину — Кофе в зёрнах, свежая обжарка, 250 г», «В корзину — Мёд липовый, 250 г», «В корзину — Набор посуды на шесть персон»
- `storefront-home-categories-chips`: «В корзину» → «В корзину — Кофе в зёрнах, свежая обжарка, 250 г», «В корзину — Мёд липовый, 250 г», «В корзину — Подарочный набор «Утро в горах»: чай, кофе, мёд и керамическая кружка ручной работы в коробке»
- `storefront-home-categories-icons`: «В корзину» → «В корзину — Кофе в зёрнах, свежая обжарка, 250 г», «В корзину — Мёд липовый, 250 г», «В корзину — Подарочный набор «Утро в горах»: чай, кофе, мёд и керамическая кружка ручной работы в коробке»
- `storefront-home-combo-a`: «В корзину» → «В корзину — Кофе в зёрнах, свежая обжарка, 250 г», «В корзину — Мёд липовый, 250 г», «В корзину — Набор посуды на шесть персон»
- `storefront-home-combo-b`: «В корзину» → «В корзину — Кофе в зёрнах, свежая обжарка, 250 г», «В корзину — Мёд липовый, 250 г», «В корзину — Набор посуды на шесть персон»
- `storefront-home-header-banner`: «В корзину» → «В корзину — Кофе в зёрнах, свежая обжарка, 250 г», «В корзину — Мёд липовый, 250 г», «В корзину — Подарочный набор «Утро в горах»: чай, кофе, мёд и керамическая кружка ручной работы в коробке»
- `storefront-home-header-centered`: «В корзину» → «В корзину — Кофе в зёрнах, свежая обжарка, 250 г», «В корзину — Мёд липовый, 250 г», «В корзину — Подарочный набор «Утро в горах»: чай, кофе, мёд и керамическая кружка ручной работы в коробке»
- `storefront-home-sharp`: «В корзину» → «В корзину — Кофе в зёрнах, свежая обжарка, 250 г», «В корзину — Мёд липовый, 250 г», «В корзину — Подарочный набор «Утро в горах»: чай, кофе, мёд и керамическая кружка ручной работы в коробке»
- `storefront-home-warehouse-sheet`: «В корзину» → «В корзину — Кофе в зёрнах, свежая обжарка, 250 г», «В корзину — Мёд липовый, 250 г», «В корзину — Подарочный набор «Утро в горах»: чай, кофе, мёд и керамическая кружка ручной работы в коробке»
- `storefront-home-wide`: «В корзину» → «В корзину — Кофе в зёрнах, свежая обжарка, 250 г», «В корзину — Мёд липовый, 250 г», «В корзину — Подарочный набор «Утро в горах»: чай, кофе, мёд и керамическая кружка ручной работы в коробке»

## Не измерено

- Не снято: нет.
- Запланированных кадров без записи: нет.
- Не заходит в `iframe` (предпросмотр конструктора — это витрина, она снимается отдельными экранами).
- Не видны: текст из CSS (`content` у `::before`/`::after`), текст внутри `canvas`, строки, которые появляются только после действия (наведение, открытие списка, ошибка после отправки), если экран-сценарий их не показывает.
- Видимыми считаются узлы с ненулевым прямоугольником и `visibility` не `hidden`; прозрачные (`opacity: 0`) и вынесенные за край окна тексты собираются как видимые.
- `dup-label` считает только кнопки с видимым текстом; кнопки-иконки без текста в правило не попадают.

## Правила и пороги

- Собираемые виды: `text`, `sr`, `aria-label`, `title`, `placeholder`, `alt`, `value`, `option`, `button-text`. Пробелы схлопываются (`\s+` → один), неразрывный пробел сохраняется и показан как `⍽`; строка обрезается до 200 знаков; строки из цифр и `.,:/₽%-` не собираются.
- **`exclaim`** (дефект): «!» в строке интерфейса, кроме строки целиком из спецсимволов.
- **`filler`** (дефект): совпадение со списком `FILLER` (Добро пожаловать, Вы можете, Пожалуйста, успешно, Что-то пошло не так, Упс, К сожалению, данный …).
~~~

#### Первые 80 строк `_static.md`
~~~text
# Статическая опись кода интерфейса (`pnpm exec tsx scripts/ui-shots/audit-static.ts`)

Сформировано: 2026-12-11T14:26:24.637Z. Прочитано файлов: 231 (`src/**` без тестов, `src/test/`, `src/assets/`, `database.types.ts`). Правила — эвристики: образцы смотрит человек.

| № | Правило | Вхождений | Файлов | Подавлено |
| ---: | --- | ---: | ---: | ---: |
| 1 | `color-literal` — Цвета литералами | 5 | 5 | 126 |
| 2 | `arbitrary-value` — Произвольные значения Tailwind | 204 | 76 | 0 |
| 3 | `tiny-text` — Шрифт мельче 12 px | 2 | 2 | 0 |
| 4 | `radius-census` — Перепись радиусов | 175 | 76 | 0 |
| 5 | `viewport-units` — Единицы vh вместо dvh | 0 | 0 | 0 |
| 6 | `hover-only` — Только по наведению | 0 | 0 | 0 |
| 7 | `outline-none` — outline-none без замены | 8 | 7 | 0 |
| 8 | `save-buttons` — Нижние кнопки вместо панели сохранения | 32 | 15 | 0 |
| 9 | `old-nav` — Осиротевшая навигация | 0 | 0 | 0 |
| 10 | `native-dialogs` — Системные окна | 1 | 1 | 0 |
| 11 | `z-index` — Слои (z-index) | 24 | 19 | 0 |
| 12 | `emoji-in-source` — Эмодзи в исходниках | 3 | 2 | 0 |
| 13 | `fixed-layers` — Фиксированные и залипающие слои | 18 | 15 | 0 |
| 14 | `scroll-padding` — scroll-padding / scroll-margin | 4 | 3 | 0 |
| 15 | `aria-label-nav` — aria-label в навигации | 10 | 4 | 0 |

## 1. `color-literal` — Цвета литералами

`#rgb/#rrggbb/#rrggbbaa`, `rgb(`, `rgba(`, `hsl(`, `oklch(` в `.ts/.tsx` и в `.css` вне блоков токенов (`:root`, `.admin-theme`, `.dark`, `.storefront-scene`, `@theme`); файлы-данные из `COLOR_DATA_FILES` показаны отдельно

Вхождений: **5**, файлов: **5**, подавлено: 126.

Топ-5 файлов: `features/admin/components/PremiumEmoji.tsx` 1, `features/admin/pages/BotConnectionPage.tsx` 1, `features/admin/pages/BroadcastPage.tsx` 1, `features/admin/pages/NotificationsPage.tsx` 1, `features/storefront/StorefrontLayout.tsx` 1.

Образцы:
- `src/features/admin/components/PremiumEmoji.tsx:20` — …kleIcon aria-hidden weight="fill" className="size-3.5 text-[#6ab3f3]" /> Premium Emoji: как добави…
- `src/features/admin/pages/BotConnectionPage.tsx:460` — <TelegramLogoIcon aria-hidden weight="fill" className="size-5 text-[#2aabee]" />
- `src/features/admin/pages/BroadcastPage.tsx:108` — <PaperPlaneTiltIcon aria-hidden weight="fill" className="size-5 text-[#2aabee]" />
- `src/features/admin/pages/NotificationsPage.tsx:162` — <TelegramLogoIcon aria-hidden weight="fill" className="size-5 text-[#2aabee]" />
- `src/features/storefront/StorefrontLayout.tsx:37` — …1.5 shrink-0 rounded-full bg-[#ff5a5f] shadow-[0_0_6px_1px_rgba(255,90,95,0.85),0_0_0_3px_rgba(255…

Подавлено (данные, не стилизация):
- `src/domain/theme-presets.ts` ×110 — данные готовых тем (цвета — содержимое пресетов)
- `src/domain/theme.ts` ×11 — значения темы по умолчанию и разбор цветов
- `src/features/admin/components/TelegramPreview.tsx` ×5 — имитация интерфейса Telegram: цвета самого Telegram, а не токены продукта

## 2. `arbitrary-value` — Произвольные значения Tailwind

`bg-[…]`, `min-h-[44px]`, `rounded-[…]` и т. п. (вариантные префиксы `has-[…]:`, `data-[…]:` не считаются); группировка по виду, 15 частых значений

Вхождений: **204**, файлов: **76**.

Частые значения:

| Значение | Вхождений | Файлов |
| --- | ---: | ---: |
| `text-[13px]` | 24 | 13 |
| `ring-[3px]` | 15 | 15 |
| `pb-[max(1.5rem,env(safe-area-inset-bottom))]` | 8 | 8 |
| `content-['']` | 5 | 5 |
| `max-h-[calc(100dvh-2rem)]` | 5 | 5 |
| `grid-cols-[auto_1fr]` | 4 | 4 |
| `shadow-[inset_0_1px_0_var(--tile-highlight)]` | 4 | 4 |
| `transition-[color,box-shadow]` | 4 | 4 |
| `rounded-[2px]` | 3 | 2 |
| `shadow-[0_8px_24px_-8px_rgb(0_0_0/0.5)]` | 3 | 3 |
| `text-[#2aabee]` | 3 | 3 |
| `text-[0.9375rem]` | 3 | 3 |
| `bg-[#2b5278]` | 2 | 1 |
| `grid-cols-[1fr_340px]` | 2 | 2 |
| `grid-cols-[2.5rem_minmax(0,1fr)]` | 2 | 2 |

По видам: `text` 40, `grid-cols` 24, `shadow` 17, `ring` 15, `pb` 14, `transition` 9, `max-h` 8, `h` 7, `rounded` 7, `bg` 6, `content` 6, `w` 6, `min-h` 4, `translate-y` 4, `max-w` 3, `min-w` 3, `pt` 3, `top` 3, `tracking` 3, `bottom` 2.

Топ-15 файлов: `features/admin/components/ThemeSwatch.tsx` 7, `features/admin/hub/HubTile.tsx` 7, `features/admin/components/TelegramPreview.tsx` 6, `features/admin/products/ProductRow.tsx` 6, `features/admin/shell/AdminBottomNav.tsx` 6, `features/storefront/components/ProductCard.tsx` 6, `components/ui/dialog.tsx` 5, `components/ui/select.tsx` 5, `features/admin/hub/StatusChip.tsx` 5, `features/admin/shell/AdminSidebar.tsx` 5, `features/storefront/components/BottomNav.tsx` 5, `features/storefront/components/DemoBannerText.tsx` 5, `components/ui/sheet.tsx` 4, `components/ui/tabs.tsx` 4, `features/admin/AdminShopLayout.tsx` 4.

Образцы:
- `src/components/state-views.tsx:96` — <div className="flex min-h-[50dvh] items-center justify-center" role="status" aria-live="polite">
- `src/components/ui/alert.tsx:6` — "relative grid w-full grid-cols-[0_1fr] items-start gap-y-0.5 rounded-lg border px-4 py-3 text-sm …
- `src/components/ui/badge.tsx:7` — …font-medium whitespace-nowrap transition-[color,box-shadow] focus-visible:border-ring focus-visibl…
- `src/components/ui/button.tsx:7` — …ble:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none d…
- `src/components/ui/card.tsx:22` — …ard-header grid auto-rows-min grid-rows-[auto_auto] items-start gap-2 px-6 has-data-[slot=card-act…
- `src/components/ui/checkbox.tsx:14` — "peer size-4 shrink-0 rounded-[4px] border border-input shadow-xs transition-shadow outline-none f…
- `src/components/ui/dialog.tsx:62` — "fixed top-[50%] left-[50%] z-50 grid w-full max-w-[calc(100%-2rem)] translate-x-[-50%] translate-…
~~~

## Где ушло время
- Прежняя сессия: код `texts`/`audit-static`, тесты, мутации — по пульсу ≈ 1,5 ч; полный `pnpm test --no-file-parallelism` ≈ 20 мин (там же).
- Первый прогон `texts` по группам — ≈ 9 мин (545 с); повторный «для точного времени» упал на Vite (`memory allocation … failed`, код 3221226505: не хватает памяти на машине) и затёр бы результат, поэтому ещё один чистый прогон по группам: ≈ 9 мин. Группа `storefront` ещё раз (≈ 3 мин): инструмент убил фоновый процесс по тайм-ауту 600 с — дальше длинные прогоны запускались отдельным процессом.
- Финальный полный `pnpm test --no-file-parallelism`: 1275 с (≈ 21 мин), после него `lint`, `typecheck`, `check:tenant-names` — по ≈ 1–2 мин.
- Разбор для отчёта (примеры из исходников, шум правил): ≈ 15 мин.

## Не проверено и ограничения
- `pnpm check` одним вызовом не запускался (OOM при параллельных воркерах, известное ограничение среды); раздельные запуски зелёные — это не «успех» одного вызова.
- Сам `pnpm ui:audit` без флага (уровни 1 и 2, кадры, листы) и `--checks axe,keys,motion` целиком не перезапускались: код этих модулей не менялся (кроме общего учёта сбоев в `run.ts`), поведение подтверждено тестами разбора и формата `_audit.json`, а не прогоном.
- Правка `run.ts` (учёт сбоев при `--resume`) проверена вручную на копии каталога результатов (строка в таблице); автоматическим тестом не покрыта — цикл по группам исполняется только в браузере.
- `pnpm e2e` и VPS не использовались (по задаче).
- Эвристики описи (`hover-only`, `save-buttons`, `outline-none`) — образцы должен смотреть человек; примеров для правил с нулём (`viewport-units`, `hover-only`, `old-nav` и `ascii-quotes`, `hyphen-dash`, `title-case`, `trailing-dot-short`) в реальном коде нет — они проверены только тестами и мутациями.
- Не видны (в `_texts.md`, «Не измерено»): текст из CSS `content`, `canvas`, строки, появляющиеся только после действия, если экран-сценарий их не показывает; прозрачные (`opacity: 0`) тексты собираются как видимые.
- Часть «шума» (тексты из тестовых данных харнесса: приветствие бота, рассылка, названия товаров, `storage timeout`) показана в отчётах как есть и не подавлена — решает управляющий, нужны ли метки «данные».

## Отклонения от задачи и принятые решения
- **`audit-checks/run.ts`, учёт сбоев при `--resume`.** Обнаружено: если запуск группы упал (Vite OOM), а следующий с `--resume` пропускал кадры (записи уже есть), старые строки `failed` в `_texts.json`/`_checks.json` оставались, и сводка показывала «сбоев: 65» при полном наборе записей. Решение: кадры, пропущенные по `--resume` (годная запись есть), снимают старый сбой этого кадра (`resumedOk`). Поведение без `--resume` и формат файлов не менялись; `_audit.json` не затронут.
- Сводка `texts` пишется в отдельные `_texts.*` (не в `_checks.json`): `_checks.json`/`_checks.md` остаются прежними, поэтому «обновлённый `_checks.*`» не понадобился.
- Дамп один (`_texts-dump.txt`, 67 КБ ≤ 150 КБ), разбивка по группам не нужна (код умеет `_texts-dump-<группа>.txt`).
- Шумные правила не сужены и не подавлены — только описаны (раздел «Первый прогон»): по задаче «сужение предлагай».

## Вопросы и блокеры к владельцу или управляющему
- Нет блокеров. Решения управляющего: (1) считать ли эмодзи в подсказках (`BroadcastPage.tsx:319`, `PremiumEmoji.tsx`) дефектом; (2) заменить английскую подпись «Notifications alt+T» у `sonner` (`src/app/providers.tsx:19`) — она на всех 98 экранах; (3) сужать ли `dup-label`, `too-long-label`, `outline-none`, `save-buttons`, `arbitrary-value` (предложения выше); (4) брать ли в токены цвет Telegram `#2aabee`.

## Состояние рабочего дерева
`git status --short` (дерево общее со всей этапной работой; `scripts/ui-shots/` — неотслеживаемый каталог целиком, `agent-bridge/reports/shots/` — тоже):
```
 M .claude/rules/agent-bridge.md
 M agent-bridge/CONTEXT.md
 M agent-bridge/GOALS.md
 M agent-bridge/KICKOFF.md
 M agent-bridge/PLAYBOOK.md
 M agent-bridge/README.md
 M agent-bridge/ROLE-EXECUTOR.md
 M agent-bridge/ROLE-ORCHESTRATOR.md
 M agent-bridge/templates/report.md
 M agent-bridge/templates/task.md
 M e2e/admin-product-create.spec.ts
 M e2e/broadcast.spec.ts
 M e2e/demo-lifecycle.spec.ts
 M e2e/discount.spec.ts
 M e2e/order-flow.spec.ts
 M e2e/owner-branding.spec.ts
 M e2e/platform-admin.spec.ts
 M e2e/telegram-channel.spec.ts
 M infra/migrations.sha256
 M infra/scripts/ci-sync-src.sh
 M package.json
 M pnpm-lock.yaml
 M scripts/agent-bridge.ts
 M scripts/lib/agent-bridge.ts
 M scripts/lib/ci-stack.test.ts
 M scripts/lib/migration-integrity-manifest.ts
 M scripts/lib/migration-integrity.test.ts
 M scripts/lib/migration-plan.test.ts
 M scripts/lib/migration-plan.ts
 M src/app/router.tsx
 M src/components/state-views.tsx
 M src/components/ui/dialog.tsx
 M src/domain/query-keys.test.ts
 M src/domain/query-keys.ts
 M src/domain/tenant-config.test.ts
 M src/domain/tenant-config.ts
 M src/features/admin/AdminRoutes.tsx
 M src/features/admin/AdminShopLayout.test.tsx
 M src/features/admin/AdminShopLayout.tsx
 M src/features/admin/api.test.ts
 M src/features/admin/api.ts
 D src/features/admin/components/AdminTopBar.tsx
 M src/features/admin/components/ConfirmDeleteDialog.tsx
 M src/features/admin/components/CopyLinkButton.tsx
 M src/features/admin/components/CreateDemoDialog.tsx
 M src/features/admin/components/DeleteDemoDialog.tsx
 M src/features/admin/components/DeleteShopDialog.tsx
 M src/features/admin/components/HandoverDialog.tsx
 M src/features/admin/components/ImagePicker.tsx
 M src/features/admin/components/PremiumEmoji.tsx
 M src/features/admin/components/ProductImagesEditor.tsx
 M src/features/admin/components/ShopQuickLinks.tsx
 M src/features/admin/components/ShopSearchInput.tsx
 M src/features/admin/components/TransferShopDialog.tsx
 M src/features/admin/components/VariantsEditor.tsx
 M src/features/admin/media.ts
 M src/features/admin/pages/BotConnectionPage.test.tsx
 M src/features/admin/pages/BotConnectionPage.tsx
 M src/features/admin/pages/BroadcastPage.test.tsx
 M src/features/admin/pages/BroadcastPage.tsx
 M src/features/admin/pages/CategoriesPage.tsx
 D src/features/admin/pages/DashboardPage.tsx
 M src/features/admin/pages/LoginPage.tsx
 M src/features/admin/pages/MfaPage.tsx
 M src/features/admin/pages/NotificationsPage.test.tsx
 M src/features/admin/pages/NotificationsPage.tsx
 M src/features/admin/pages/OrdersPage.tsx
 M src/features/admin/pages/PlatformShopsPage.test.tsx
 M src/features/admin/pages/PlatformShopsPage.tsx
 M src/features/admin/pages/ProductEditPage.test.tsx
 M src/features/admin/pages/ProductEditPage.tsx
 M src/features/admin/pages/ProductsPage.tsx
 M src/features/admin/pages/SetPasswordPage.tsx
 M src/features/admin/pages/SettingsPage.tsx
 M src/features/admin/pages/ShopsPage.tsx
 M src/features/admin/shop-search.ts
 M src/features/cart/CheckoutForm.tsx
 M src/features/cart/cart-store.ts
 M src/features/cart/checkout-api.ts
 M src/features/cart/checkout-errors.ts
 M src/features/storefront/StorefrontLayout.test.tsx
 M src/features/storefront/StorefrontLayout.tsx
 M src/features/storefront/api.ts
 M src/features/storefront/components/BottomNav.tsx
 M src/features/storefront/components/CategoryTiles.tsx
 M src/features/storefront/components/Gallery.tsx
 M src/features/storefront/components/ProductCard.tsx
 M src/features/storefront/components/QuickAddSheet.tsx
 M src/features/storefront/components/SearchBox.tsx
 M src/features/storefront/components/ShopLogo.tsx
 M src/features/storefront/components/TelegramChannelButton.tsx
 M src/features/storefront/hooks.ts
 M src/features/storefront/pages/CartPage.tsx
 M src/features/storefront/pages/HomePage.test.tsx
 M src/features/storefront/pages/HomePage.tsx
 M src/features/storefront/pages/ProductPage.tsx
 M src/features/storefront/pages/ProfilePage.test.tsx
 M src/features/storefront/pages/ProfilePage.tsx
 M src/lib/database.types.ts
 M src/main.tsx
 M src/styles/index.css
 M supabase/functions/_shared/customer-notification.test.ts
 M supabase/functions/_shared/customer-notification.ts
 M supabase/functions/_shared/order-notification.test.ts
 M supabase/functions/_shared/order-notification.ts
 M supabase/functions/checkout/index.ts
 M tests/integration/function-privileges.test.ts
?? .claude/rules/agent-bridge-multi.md
?? .claude/settings.json
?? 0
?? 3
?? Microsoft/
?? []
?? agent-bridge-multi/
?? agent-bridge/PROGRESS.md
?? agent-bridge/UI-BRIEF.md
?? agent-bridge/archive/
?? agent-bridge/design/
?? agent-bridge/reports/0013-ui-screenshot-harness.a1.md
?? agent-bridge/reports/0014-admin-tokens-and-save-bar.a1.md
?? agent-bridge/reports/0015-split-settings-into-three-pages.a1.md
?? agent-bridge/reports/0016-admin-shell-navigation.a1.md
?? agent-bridge/reports/0017-admin-hub.a1.md
?? agent-bridge/reports/0018-hub-grid-and-categories-mobile.a1.md
?? agent-bridge/reports/0019-products-view-pure.a1.md
?? agent-bridge/reports/0020-products-list-screen.a1.md
?? agent-bridge/reports/0021-product-create-single-pass.a1.md
?? agent-bridge/reports/0022-product-edit-mobile.a1.md
?? agent-bridge/reports/0023-photo-compress-no-cdn.a1.md
?? agent-bridge/reports/0024-dialog-touch-targets.a1.md
?? agent-bridge/reports/0025-notifications-save-bar.a1.md
?? agent-bridge/reports/0026-save-bar-mobile-error.a1.md
?? agent-bridge/reports/0027-bot-save-bar.a1.md
?? agent-bridge/reports/0028-save-bar-send-mode.a1.md
?? agent-bridge/reports/0029-broadcast-save-bar.a1.md
?? agent-bridge/reports/0030-vps-release-r1.a1.md
?? agent-bridge/reports/0031-theme-presets-and-appearance-pure.a1.md
?? agent-bridge/reports/0032-builder-theme-screen.a1.md
?? agent-bridge/reports/0033-storefront-radius-token.a1.md
?? agent-bridge/reports/0034-storefront-header-and-title-font.a1.md
?? agent-bridge/reports/0035-storefront-categories-variants.a1.md
?? agent-bridge/reports/0036-storefront-catalog-variants.a1.md
?? agent-bridge/reports/0037-appearance-builder-blocks.a1.md
?? agent-bridge/reports/0038-builder-live-preview.a1.md
?? agent-bridge/reports/0039-storefront-variants-matrix.a1.md
?? agent-bridge/reports/0040-vps-release-r2.a1.md
?? agent-bridge/reports/0041-warehouses-sql-core.a1.md
?? agent-bridge/reports/0042-warehouses-sql-orders.a1.md
?? agent-bridge/reports/0043-checkout-edge-warehouse.a1.md
?? agent-bridge/reports/0044-warehouses-client-and-logic.a1.md
?? agent-bridge/reports/0045-warehouses-admin-block.a1.md
?? agent-bridge/reports/0046-warehouse-stock-in-product-editor.a1.md
?? agent-bridge/reports/0047-warehouse-stock-in-product-create.a1.md
?? agent-bridge/reports/0048-products-list-by-warehouse.a1.md
?? agent-bridge/reports/0049-orders-by-warehouse.a1.md
?? agent-bridge/reports/0050-orders-mobile-layout.a1.md
?? agent-bridge/reports/0051-storefront-warehouse-choice.a1.md
?? agent-bridge/reports/0052-storefront-catalog-by-warehouse.a1.md
?? agent-bridge/reports/0053-storefront-cart-checkout-by-warehouse.a1.md
?? agent-bridge/reports/0054-vps-release-r3.a1.md
?? agent-bridge/reports/0055-account-bar-and-my-shops-tiles.a1.md
?? agent-bridge/reports/0055-account-bar-and-my-shops-tiles.a2.md
?? agent-bridge/reports/0056-auth-frame-and-password-field.a1.md
?? agent-bridge/reports/0057-platform-shops-mobile.a1.md
?? agent-bridge/reports/0058-ui-audit-harness.a1.md
?? agent-bridge/reports/0059-ui-audit-runtime-checks.a1.md
?? agent-bridge/reports/shots/
?? agent-bridge/reviews/0013-ui-screenshot-harness.a1.md
?? agent-bridge/reviews/0014-admin-tokens-and-save-bar.a1.md
?? agent-bridge/reviews/0015-split-settings-into-three-pages.a1.md
?? agent-bridge/reviews/0016-admin-shell-navigation.a1.md
?? agent-bridge/reviews/0017-admin-hub.a1.md
?? agent-bridge/reviews/0018-hub-grid-and-categories-mobile.a1.md
?? agent-bridge/reviews/0019-products-view-pure.a1.md
?? agent-bridge/reviews/0020-products-list-screen.a1.md
?? agent-bridge/reviews/0021-product-create-single-pass.a1.md
?? agent-bridge/reviews/0022-product-edit-mobile.a1.md
?? agent-bridge/reviews/0023-photo-compress-no-cdn.a1.md
?? agent-bridge/reviews/0024-dialog-touch-targets.a1.md
?? agent-bridge/reviews/0025-notifications-save-bar.a1.md
?? agent-bridge/reviews/0026-save-bar-mobile-error.a1.md
?? agent-bridge/reviews/0027-bot-save-bar.a1.md
?? agent-bridge/reviews/0028-save-bar-send-mode.a1.md
?? agent-bridge/reviews/0029-broadcast-save-bar.a1.md
?? agent-bridge/reviews/0030-vps-release-r1.a1.md
?? agent-bridge/reviews/0031-theme-presets-and-appearance-pure.a1.md
?? agent-bridge/reviews/0032-builder-theme-screen.a1.md
?? agent-bridge/reviews/0033-storefront-radius-token.a1.md
?? agent-bridge/reviews/0034-storefront-header-and-title-font.a1.md
?? agent-bridge/reviews/0035-storefront-categories-variants.a1.md
?? agent-bridge/reviews/0036-storefront-catalog-variants.a1.md
?? agent-bridge/reviews/0037-appearance-builder-blocks.a1.md
?? agent-bridge/reviews/0038-builder-live-preview.a1.md
?? agent-bridge/reviews/0039-storefront-variants-matrix.a1.md
?? agent-bridge/reviews/0040-vps-release-r2.a1.md
?? agent-bridge/reviews/0041-warehouses-sql-core.a1.md
?? agent-bridge/reviews/0042-warehouses-sql-orders.a1.md
?? agent-bridge/reviews/0043-checkout-edge-warehouse.a1.md
?? agent-bridge/reviews/0044-warehouses-client-and-logic.a1.md
?? agent-bridge/reviews/0045-warehouses-admin-block.a1.md
?? agent-bridge/reviews/0046-warehouse-stock-in-product-editor.a1.md
?? agent-bridge/reviews/0047-warehouse-stock-in-product-create.a1.md
?? agent-bridge/reviews/0048-products-list-by-warehouse.a1.md
?? agent-bridge/reviews/0049-orders-by-warehouse.a1.md
?? agent-bridge/reviews/0050-orders-mobile-layout.a1.md
?? agent-bridge/reviews/0051-storefront-warehouse-choice.a1.md
?? agent-bridge/reviews/0052-storefront-catalog-by-warehouse.a1.md
?? agent-bridge/reviews/0053-storefront-cart-checkout-by-warehouse.a1.md
?? agent-bridge/reviews/0054-vps-release-r3.a1.md
?? agent-bridge/reviews/0055-account-bar-and-my-shops-tiles.a1.md
?? agent-bridge/reviews/0055-account-bar-and-my-shops-tiles.a2.md
?? agent-bridge/reviews/0056-auth-frame-and-password-field.a1.md
?? agent-bridge/reviews/0057-platform-shops-mobile.a1.md
?? agent-bridge/reviews/0058-ui-audit-harness.a1.md
?? agent-bridge/reviews/0059-ui-audit-runtime-checks.a1.md
?? agent-bridge/reviews/~$11-vps-release-goals-2-3.a1.md
?? agent-bridge/tasks/0013-ui-screenshot-harness.md
?? agent-bridge/tasks/0014-admin-tokens-and-save-bar.md
?? agent-bridge/tasks/0015-split-settings-into-three-pages.md
?? agent-bridge/tasks/0016-admin-shell-navigation.md
?? agent-bridge/tasks/0017-admin-hub.md
?? agent-bridge/tasks/0018-hub-grid-and-categories-mobile.md
?? agent-bridge/tasks/0019-products-view-pure.md
?? agent-bridge/tasks/0020-products-list-screen.md
?? agent-bridge/tasks/0021-product-create-single-pass.md
?? agent-bridge/tasks/0022-product-edit-mobile.md
?? agent-bridge/tasks/0023-photo-compress-no-cdn.md
?? agent-bridge/tasks/0024-dialog-touch-targets.md
?? agent-bridge/tasks/0025-notifications-save-bar.md
?? agent-bridge/tasks/0026-save-bar-mobile-error.md
?? agent-bridge/tasks/0027-bot-save-bar.md
?? agent-bridge/tasks/0028-save-bar-send-mode.md
?? agent-bridge/tasks/0029-broadcast-save-bar.md
?? agent-bridge/tasks/0030-vps-release-r1.md
?? agent-bridge/tasks/0031-theme-presets-and-appearance-pure.md
?? agent-bridge/tasks/0032-builder-theme-screen.md
?? agent-bridge/tasks/0033-storefront-radius-token.md
?? agent-bridge/tasks/0034-storefront-header-and-title-font.md
?? agent-bridge/tasks/0035-storefront-categories-variants.md
?? agent-bridge/tasks/0036-storefront-catalog-variants.md
?? agent-bridge/tasks/0037-appearance-builder-blocks.md
?? agent-bridge/tasks/0038-builder-live-preview.md
?? agent-bridge/tasks/0039-storefront-variants-matrix.md
?? agent-bridge/tasks/0040-vps-release-r2.md
?? agent-bridge/tasks/0041-warehouses-sql-core.md
?? agent-bridge/tasks/0042-warehouses-sql-orders.md
?? agent-bridge/tasks/0043-checkout-edge-warehouse.md
?? agent-bridge/tasks/0044-warehouses-client-and-logic.md
?? agent-bridge/tasks/0045-warehouses-admin-block.md
?? agent-bridge/tasks/0046-warehouse-stock-in-product-editor.md
?? agent-bridge/tasks/0047-warehouse-stock-in-product-create.md
?? agent-bridge/tasks/0048-products-list-by-warehouse.md
?? agent-bridge/tasks/0049-orders-by-warehouse.md
?? agent-bridge/tasks/0050-orders-mobile-layout.md
?? agent-bridge/tasks/0051-storefront-warehouse-choice.md
?? agent-bridge/tasks/0052-storefront-catalog-by-warehouse.md
?? agent-bridge/tasks/0053-storefront-cart-checkout-by-warehouse.md
?? agent-bridge/tasks/0054-vps-release-r3.md
?? agent-bridge/tasks/0055-account-bar-and-my-shops-tiles.md
?? agent-bridge/tasks/0056-auth-frame-and-password-field.md
?? agent-bridge/tasks/0057-platform-shops-mobile.md
?? agent-bridge/tasks/0058-ui-audit-harness.md
?? agent-bridge/tasks/0059-ui-audit-runtime-checks.md
?? agent-bridge/tasks/0060-ui-audit-texts-and-static.md
?? agent-bridge/~$ICKOFF.md
?? docs/technical-audit/
?? e2e/warehouse-order-flow.spec.ts
?? positions[i]!
?? prompt1.md
?? prompt2.md
?? prompt3.md
?? promptresearch.md
?? scripts/agent-bridge-stop-hook.ts
?? scripts/lib/agent-bridge-hook.test.ts
?? scripts/lib/agent-bridge-hook.ts
?? scripts/lib/multi-bridge-io.test.ts
?? scripts/lib/multi-bridge-io.ts
?? scripts/lib/multi-bridge.test.ts
?? scripts/lib/multi-bridge.ts
?? scripts/lib/storefront-fonts.test.ts
?? scripts/lib/storefront-radius.test.ts
?? scripts/multi-bridge-guard.ts
?? scripts/multi-bridge-session-hook.ts
?? scripts/multi-bridge.ts
?? scripts/ui-shots/
?? src/assets/fonts/OFL-Manrope.txt
?? src/assets/fonts/OFL-Oswald.txt
?? src/assets/fonts/OFL-PlayfairDisplay.txt
?? src/assets/fonts/OFL-Unbounded.txt
?? src/assets/fonts/manrope-cyrillic-600-normal.woff2
?? src/assets/fonts/manrope-latin-600-normal.woff2
?? src/assets/fonts/oswald-cyrillic-600-normal.woff2
?? src/assets/fonts/oswald-latin-600-normal.woff2
?? src/assets/fonts/playfair-display-cyrillic-700-normal.woff2
?? src/assets/fonts/playfair-display-latin-700-normal.woff2
?? src/assets/fonts/unbounded-cyrillic-600-normal.woff2
?? src/assets/fonts/unbounded-latin-600-normal.woff2
?? src/components/ui/sheet.tsx
?? src/components/ui/tooltip.tsx
?? src/domain/appearance.test.ts
?? src/domain/appearance.ts
?? src/domain/plural.test.ts
?? src/domain/plural.ts
?? src/domain/query-keys.warehouse.test.ts
?? src/domain/theme-presets.test.ts
?? src/domain/theme-presets.ts
?? src/domain/warehouses.test.ts
?? src/domain/warehouses.ts
?? src/features/admin/api.orders.test.ts
?? src/features/admin/bot-welcome-form.test.ts
?? src/features/admin/bot-welcome-form.ts
?? src/features/admin/broadcast-form.test.ts
?? src/features/admin/broadcast-form.ts
?? src/features/admin/components/AccountBar.test.tsx
?? src/features/admin/components/AccountBar.tsx
?? src/features/admin/components/AuthFrame.test.tsx
?? src/features/admin/components/AuthFrame.tsx
?? src/features/admin/components/DraftPhotos.tsx
?? src/features/admin/components/DraftVariants.tsx
?? src/features/admin/components/EditProductForm.tsx
?? src/features/admin/components/FilterStrip.test.tsx
?? src/features/admin/components/FilterStrip.tsx
?? src/features/admin/components/NewProductForm.tsx
?? src/features/admin/components/NewProductForm.warehouses.test.tsx
?? src/features/admin/components/OptionCard.tsx
?? src/features/admin/components/PasswordField.test.tsx
?? src/features/admin/components/PasswordField.tsx
?? src/features/admin/components/PhotoTiles.tsx
?? src/features/admin/components/PlatformShopSkeleton.tsx
?? src/features/admin/components/ProductImagesEditor.test.tsx
?? src/features/admin/components/ProductMainFields.tsx
?? src/features/admin/components/SegmentedControl.tsx
?? src/features/admin/components/ShopTile.tsx
?? src/features/admin/components/ThemeSwatch.tsx
?? src/features/admin/components/VariantLayout.tsx
?? src/features/admin/components/VariantsEditor.test.tsx
?? src/features/admin/components/VariantsEditor.warehouses.test.tsx
?? src/features/admin/components/platform-shop-classes.ts
?? src/features/admin/components/warehouse-stock/
?? src/features/admin/copy-text.ts
?? src/features/admin/design-form.test.ts
?? src/features/admin/design-form.ts
?? src/features/admin/form-utils.test.ts
?? src/features/admin/form-utils.ts
?? src/features/admin/fulfillment-form.test.ts
?? src/features/admin/fulfillment-form.ts
?? src/features/admin/hub/
?? src/features/admin/media.test.ts
?? src/features/admin/notifications-form.test.ts
?? src/features/admin/notifications-form.ts
?? src/features/admin/orders-view.test.ts
?? src/features/admin/orders-view.ts
?? src/features/admin/pages/CategoriesPage.test.tsx
?? src/features/admin/pages/FulfillmentPage.test.tsx
?? src/features/admin/pages/FulfillmentPage.tsx
?? src/features/admin/pages/FulfillmentPage.warehouses.test.tsx
?? src/features/admin/pages/HubPage.test.tsx
?? src/features/admin/pages/HubPage.tsx
?? src/features/admin/pages/LoginPage.fields.test.tsx
?? src/features/admin/pages/LoginPage.test.tsx
?? src/features/admin/pages/MfaPage.copy.test.tsx
?? src/features/admin/pages/MfaPage.test.tsx
?? src/features/admin/pages/OrdersPage.mobile.test.tsx
?? src/features/admin/pages/OrdersPage.test.tsx
?? src/features/admin/pages/PlatformShopsPage.mobile.test.tsx
?? src/features/admin/pages/ProductEditPage.warehouses.test.tsx
?? src/features/admin/pages/ProductsPage.test.tsx
?? src/features/admin/pages/ProductsPage.warehouses.test.tsx
?? src/features/admin/pages/SetPasswordPage.fields.test.tsx
?? src/features/admin/pages/SetPasswordPage.test.tsx
?? src/features/admin/pages/SettingsPage.test.tsx
?? src/features/admin/pages/ShopsPage.test.tsx
?? src/features/admin/pages/StorePage.test.tsx
?? src/features/admin/pages/StorePage.tsx
?? src/features/admin/pages/design/
?? src/features/admin/preview/
?? src/features/admin/product-create.test.ts
?? src/features/admin/product-create.ts
?? src/features/admin/product-draft.test.ts
?? src/features/admin/product-draft.ts
?? src/features/admin/product-draft.warehouses.test.ts
?? src/features/admin/product-form.ts
?? src/features/admin/products-view.test.ts
?? src/features/admin/products-view.ts
?? src/features/admin/products-view.warehouses.test.ts
?? src/features/admin/products/
?? src/features/admin/save-bar/
?? src/features/admin/shell/
?? src/features/admin/stock-grid.block.test.ts
?? src/features/admin/stock-grid.test.ts
?? src/features/admin/stock-grid.ts
?? src/features/admin/store-form.test.ts
?? src/features/admin/store-form.ts
?? src/features/admin/strip-overflow.test.ts
?? src/features/admin/strip-overflow.ts
?? src/features/admin/warehouses-api.test.ts
?? src/features/admin/warehouses-api.ts
?? src/features/admin/warehouses-form.test.ts
?? src/features/admin/warehouses-form.ts
?? src/features/admin/warehouses/
?? src/features/cart/CartWarehouseSync.test.tsx
?? src/features/cart/CartWarehouseSync.tsx
?? src/features/cart/cart-notice.test.ts
?? src/features/cart/cart-notice.ts
?? src/features/cart/cart-store.fit.test.ts
?? src/features/cart/cart-warehouse.test.ts
?? src/features/cart/cart-warehouse.ts
?? src/features/cart/checkout-api.test.ts
?? src/features/cart/checkout-errors.warehouse.test.ts
?? src/features/cart/warehouse-fit.test.ts
?? src/features/cart/warehouse-fit.ts
?? src/features/storefront/api.catalog-warehouse.test.ts
?? src/features/storefront/api.test.ts
?? src/features/storefront/api.warehouse.test.ts
?? src/features/storefront/components/CatalogCards.test.tsx
?? src/features/storefront/components/CatalogGrid.test.tsx
?? src/features/storefront/components/CatalogGrid.tsx
?? src/features/storefront/components/CategoryChips.test.tsx
?? src/features/storefront/components/CategoryChips.tsx
?? src/features/storefront/components/CategoryIcons.test.tsx
?? src/features/storefront/components/CategoryIcons.tsx
?? src/features/storefront/components/CategoryPicker.tsx
?? src/features/storefront/components/CategoryRail.tsx
?? src/features/storefront/components/ProductCardLarge.tsx
?? src/features/storefront/components/ProductRow.tsx
?? src/features/storefront/components/ShopHeader.test.tsx
?? src/features/storefront/components/ShopHeader.tsx
?? src/features/storefront/components/product-availability.ts
?? src/features/storefront/components/product-card-parts.tsx
?? src/features/storefront/components/reveal-pressed.ts
?? src/features/storefront/hooks.warehouse.test.tsx
?? src/features/storefront/pages/CartPage.warehouse.test.tsx
?? src/features/storefront/pages/HomePage.variants.test.tsx
?? src/features/storefront/pages/HomePage.warehouse-empty.test.tsx
?? src/features/storefront/pages/HomePage.warehouses.test.tsx
?? src/features/storefront/pages/ProfilePage.warehouse.test.tsx
?? src/features/storefront/warehouses/
?? src/test/admin-settings-kit.tsx
?? supabase/functions/_shared/checkout-request-hash.test.ts
?? supabase/functions/_shared/checkout-request-hash.ts
?? supabase/migrations/20261208090000_warehouses_core.sql
?? supabase/migrations/20261208090100_warehouses_orders.sql
?? tests/integration/security/checkout-warehouse.test.ts
?? tests/integration/security/warehouse-orders.test.ts
?? tests/integration/storefront-cart-warehouse.test.ts
?? tests/integration/storefront-warehouse-catalog.test.ts
?? tests/integration/warehouses.test.ts
```
Ничего не закоммичено и не отправлено. Временные файлы `scratch0060-*` удалены до записи отчёта; `C:\Temp\*0060*` — вне репозитория.

## Предложение следующего шага
(решает управляющий) Прочитать `_texts-dump.txt` целиком и применить `unslop-ui` к реальным находкам (`Notifications alt+T`, `shop_id` в окне DEMO, эмодзи в подсказках, `...` в подсказке токена, `window.confirm` в `NotificationsPage.tsx:284`), отдельной задачей — вынести цвет Telegram в токен и добавить отступ прокрутки под нижнюю навигацию витрины; затем решить, сужать ли шумные правила (`dup-label`, `outline-none`, `save-buttons`, `arbitrary-value`).
<!-- END -->
