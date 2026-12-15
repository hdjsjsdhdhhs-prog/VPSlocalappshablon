---
id: "0060"
title: UX-6 (3/3) — дамп и линт текстов интерфейса, статическая опись кода
created: 2026-12-11
owner_approval: none
---

# Задача 0060: модуль `texts` в `--checks` и `audit-static`

## Цель
0058–0059 измерили то, что видно прибором в браузере: геометрию, доступность, клавиатуру, движение. `GOALS.md` UX-6, п. 4 требует ещё
того, что приборами не видно: **тексты по `unslop-ui`**, «нет осиротевших старых вкладок, нижних кнопок «Сохранить», разнобоя
радиусов и отступов». Эта задача даёт два инструмента и первый прогон; **исправлять найденное не нужно** — разбор и задачи исправлений
пишет управляющий (он сам прочитает дамп текстов и применит `unslop-ui`).

## Контекст (прочитай до работы)
- Отчёт и вердикт 0059: `agent-bridge/reports/0059-ui-audit-runtime-checks.a1.md`, `agent-bridge/reviews/0059-ui-audit-runtime-checks.a1.md`;
  результаты — `agent-bridge/reports/shots/audit/_checks.md`.
- Каркас модулей: `scripts/ui-shots/audit-checks/{types,plan,report,run}.ts` (флаг `--checks axe,keys,motion|all`, `parseChecks`, ключ `--resume`,
  запись после каждой группы), образец чистой + браузерной частей — `audit-checks/axe.ts`/`motion.ts`, мутации — `audit-checks-mutations.ts`.
- Правила и запреты текстов интерфейса: `agent-bridge/UI-BRIEF.md` §2 («Запреты (ИИ-шаблонность и шум)»), `agent-bridge/GOALS.md`
  («Язык интерфейса»). Навык `unslop-ui` лежит в `C:\Users\Zhenya\AppData\Roaming\GitLab\duo\skills\unslop-ui\SKILL.md` — прочитай, чтобы
  правила линта совпадали с ним (не пересказывай его в коде дословно — выбери механически проверяемые).
- Среда: на машине мало виртуальной памяти, `pnpm test` с параллельными воркерами падает по OOM (0059). Тесты гонять
  `pnpm test --no-file-parallelism` (≈ 20 мин для всего набора; для своих файлов — по одному); это известное ограничение среды, не
  дефект задачи.

## Что сделать

### Часть A. Модуль `texts` (`pnpm ui:audit --checks texts`)
1. Добавь `texts` в `CheckModule`/`parseChecks`/`all`. По умолчанию (без флага) поведение не меняется; `--checks axe,keys,motion` не
   затрагивает `texts`, а `all` теперь включает четыре модуля (обнови тесты разбора).
2. Файл `scripts/ui-shots/audit-checks/texts.ts`: **чистая часть** (без браузера) и браузерная.
   - Браузерная: на каждом кадре уровня 1 (ширины **390 и 1280**, обе темы у витрины — как у `keys`) пройти по DOM (`TreeWalker`, без
     `script/style/noscript/template`) и собрать строки пяти видов: `text` (видимый текстовый узел, `getComputedStyle`: `display≠none`,
     `visibility≠hidden`, ненулевой `getBoundingClientRect`), `sr` (текст в `.sr-only`/визуально скрытый, но доступный чтению), `aria-label`,
     `title`/`placeholder`/`alt`, `option`/`value` у `input[type=button|submit]`. Не заходить в `iframe` (предпросмотр = витрина, она снимается
     отдельными экранами). Нормализуй пробелы (`\s+` → один; неразрывный пробел сохранить и пометить), обрезай по 200 знаков, у числовых
     строк (`^[\d\s.,:/₽%-]+$`) — не собирать.
   - Чистая: `classifyText(s, kind)` → список идентификаторов правил линта (ниже); `aggregateTexts(records)` — уникальная строка → {виды, число
     экранов, до 5 образцов экранов, правила}; отчёт.
3. Правила линта (механические; каждое — id, описание, положительный и отрицательный тест; **список расширять можно, сужать нельзя**):
   - `exclaim` — «!» в строке интерфейса (кроме строки целиком из спецсимволов);
   - `filler` — штампы: «Добро пожаловать», «Здесь вы можете», «Вы можете», «Пожалуйста», «Нажмите кнопку», «с помощью», «успешно», «Что-то пошло не так»,
     «Произошла ошибка», «Упс», «Ура», «Не волнуйтесь», «К сожалению», «В данный момент», «осуществить», «данный» (как слово);
   - `emoji` — символ `\p{Extended_Pictographic}` (эмодзи вместо иконок запрещены, `UI-BRIEF.md` §2);
   - `ascii-quotes` — `"` внутри русского текста вместо «ёлочек»; `three-dots` — `...` вместо `…`; `hyphen-dash` — ` - ` вместо « — »;
   - `latin-leak` — строка без кириллицы с ≥ 2 слов или ≥ 8 букв, не из белого списка (`Telegram`, `DEMO`, `TOTP`, `OK`, `Email`, `URL`, `@имя`, `PNG|JPG|WEBP`,
     единицы, `Ctrl`/`Cmd` и т. п. — список `LATIN_ALLOWED` с причиной у каждого, подавленное видно в отчёте);
   - `tech-leak` — `undefined`, `null`, `NaN`, `[object`, `{{`, `}}`, `Error:`, UUID, snake_case-идентификаторы (`use_warehouses`, `idempotency_conflict`), `http://localhost`, `127.0.0.1`;
   - `title-case` — две и более слов подряд с заглавной буквы в середине русского предложения (кроме собственных имён из тестовых данных — список `PROPER_NAMES`);
   - `trailing-dot-short` — подпись/кнопка/метка короче 4 слов с точкой на конце (`button`, `label`, `th`, `a`, `option`, заголовки `h1–h4`);
   - `too-long-label` — `aria-label`, `title` или кнопка длиннее 80 знаков (кроме явного списка);
   - `dup-label` — одинаковая строка у двух разных элементов-кнопок одного экрана с разными `aria-label` (путаница для чтения с экрана) — **замечание**, не дефект.
4. Выход: `agent-bridge/reports/shots/audit/_texts.json`, `_texts.md` (сводка по правилам: правило → строк → экранов → топ-10 строк с экранами; затем «Не измерено» и
   пороги/правила) и **полный дамп** `_texts-dump.txt` — по одной уникальной строке на строку файла в формате `<вид>\t<число экранов>\t<строка>`, отсортирован по виду, затем по
   алфавиту (управляющий читает его целиком; размер ожидается ≤ 150 КБ — если больше, раздели по группам `_texts-dump-<группа>.txt`). `--resume` работает как у других модулей.
5. Мутация в настоящем Chromium (`page.setContent`, продукт не трогать), каждая должна **ловиться** (число до/после): «Добро пожаловать!» → `filler`+`exclaim`;
   «Click here to continue» → `latin-leak`; «Ошибка: undefined» → `tech-leak`; «Сохранить 😊» → `emoji`; `<button aria-label="…81 знак…">` → `too-long-label`;
   «Нажмите "ОК"...» → `ascii-quotes`+`three-dots`. Скрытый текст (`display:none`) **не** собирается — мутация «до» это подтверждает.

### Часть B. Статическая опись `audit-static` (`pnpm exec tsx scripts/ui-shots/audit-static.ts`)
Скрипт читает `src/**` (без `*.test.*`, `src/test/`, `src/assets/`, `src/lib/database.types.ts`) и пишет
`agent-bridge/reports/shots/audit/_static.json` и `_static.md`. Каждое правило — **чистая функция над строкой исходника** (тестируется без файловой системы),
запуск по файлам — тонкая обвязка. Правила и поля отчёта: id, описание, число вхождений, число файлов, топ-15 файлов, до 10 образцов `файл:строка — фрагмент ≤ 100 знаков`.
1. `color-literal` — `#rgb|#rrggbb|#rrggbbaa`, `rgb(`, `rgba(`, `hsl(`, `oklch(` в `.ts/.tsx` **и** в `.css` вне блоков объявления токенов (`:root`, `.admin-theme`, `.dark`, `.storefront-scene`,
   `@theme`); файлы-данные тем (`src/domain/theme*.ts`, `appearance*.ts`, `tenant-config.ts`, `ThemeSwatch`, `design/ColorsSection` и т. п.) вынеси в список `COLOR_DATA_FILES`
   **с причиной**, подавленное показывается отдельной строкой.
2. `arbitrary-value` — Tailwind-произвольные значения `bg-[`, `text-[`, `border-[`, `rounded-[`, `p[xytblr]?-[`, `m[xytblr]?-[`, `gap-[`, `w-[`, `h-[`, `min-w-[`, `min-h-[`, `max-w-[`, `max-h-[`, `size-[`,
   `z-[`, `shadow-[`, `tracking-[`, `leading-[`, `top-[`, `inset-[` и т. д.; сгруппируй по виду и покажи 15 самых частых **значений** (например `text-[10px]`, `min-h-[44px]`).
3. `tiny-text` — размеры шрифта < 12 px: `text-[8..11px]`, `text-[0.6..0.7rem]`, `font-size` в `.css` < 12 px.
4. `radius-census` — частота классов `rounded-(none|sm|md|lg|xl|2xl|3xl|full|\[…\])` и `rounded-(t|b|l|r|s|e|tl|tr|bl|br)-…` **по каталогам** (`features/admin`, `features/storefront`, `features/cart`,
   `components/ui`, `app`, `pages`…): таблица «каталог × радиус»; плюс список файлов админки с `rounded-xl|2xl|3xl|full`/`rounded-[` (разнобой с токеном `--radius`).
5. `viewport-units` — `100vh`, `h-screen`, `min-h-screen`, `max-h-screen`, `100svh`/`100lvh` (ожидаем `dvh`).
6. `hover-only` — `group-hover:opacity-100|visible|block|flex|translate…`, `hover:opacity-100` на скрытом элементе (`opacity-0`, `invisible`, `hidden`, `sr-only`) без
   `focus-within:`/`focus-visible:`/`group-focus` в той же строке или соседнем `className`; `onMouseEnter|onMouseOver|onMouseLeave` без `onFocus|onBlur`; `title=` как единственная подпись у кнопки-иконки
   (кнопка без текстового ребёнка и без `aria-label`) — **эвристика, образцы смотрит человек**.
7. `outline-none` — `outline-none`/`focus:outline-none`/`focus-visible:outline-none` без `focus-visible:ring`/`focus-visible:outline`/`focus-visible:border`/`has-[…:focus-visible]` в том же `className` (источник
   «нет индикатора фокуса» из `_checks.md`; `components/ui/*` показать отдельно).
8. `save-buttons` — в `src/features/admin/**` (не `components/ui`): файлы, где в JSX-строках есть «Сохранить|Создать|Применить|Отправить» **и** нет `useSaveBar`/`SaveBar` → список с `файл:строка`; отдельно
   файлы с `<form` и `type="submit"` без `useSaveBar`. Это опись «нижних кнопок», не вердикт: образцы смотрит человек. Рядом — перечень страниц, которые панель используют (`useSaveBar`).
9. `old-nav` — импорты `components/ui/tabs` и использование `TabsList` в `src/features/admin/**` (осиротевшие вкладки), любые упоминания `AdminTopBar`, `NAV =`/`NAV:` вне `shell/`.
10. `native-dialogs` — `window.confirm|alert|prompt`, `confirm(`, `alert(` вызовы.
11. `z-index` — таблица значений z-index (классы `z-N`, `z-[N]`, `zIndex:` в стилях) с числом вхождений и файлами: цель — увидеть, есть ли шкала слоёв или разнобой.
12. `emoji-in-source` — `\p{Extended_Pictographic}` в строках/JSX `src/**` (не в комментариях и тестах).
13. `fixed-layers` — `fixed`/`sticky` в `className` админки и витрины: число и файлы (для сопоставления с «перекрыт фокус»).
14. `scroll-padding` — есть ли в `src/styles/index.css` и `src/**` `scroll-padding`/`scroll-margin`: список (для задачи про «нижняя навигация витрины перекрывает фокус»).
15. `aria-label-nav` — все `aria-label={…}`/`aria-label="…"` в `src/features/admin/shell/**` и `src/features/storefront/components/BottomNav.tsx` (для `label-content-name-mismatch` из `_checks.md`): `файл:строка — выражение`.

### Часть C. Тесты
- `scripts/ui-shots/audit-checks.test.ts` или новый `audit-texts.test.ts` и `audit-static.test.ts`: на каждое правило — положительный пример (срабатывает) и отрицательный (нет), включая границы
  (`LATIN_ALLOWED`, `PROPER_NAMES`, `COLOR_DATA_FILES` подавляют и **показываются**); агрегация (одна строка на двух экранах — одна запись, два экрана); отчёт из пустых данных и с данными;
  разбор `--checks texts`/`all`; `--resume`.
- Мутации (часть A, п. 5) — в `scripts/ui-shots/audit-checks-mutations.ts` (расширь) с числами до/после.

### Часть D. Первый прогон
1. `pnpm ui:audit --checks texts` **по группам** (`--group …`, затем `--resume`), без правок продукта.
2. `pnpm exec tsx scripts/ui-shots/audit-static.ts`.
3. В отчёт: первые 80 строк `_texts.md` и `_static.md` (остальное ссылкой), число уникальных строк и экранов, число срабатываний каждого правила, время по группам.

## Критерии приёмки
- [ ] `pnpm lint` — 0 предупреждений; `pnpm typecheck` ✔; `pnpm test --no-file-parallelism` — все тесты зелёные (было 2879 в 171 файле; новые тесты добавляются); `check:tenant-names` ✔.
      Если полный `pnpm check` одним вызовом снова упадёт по OOM — так и написать, приложить вывод и числа из раздельных запусков (это не «успех» критерия, а дисклеймер).
- [ ] `pnpm ui:audit` и `pnpm ui:audit --checks axe,keys,motion` ведут себя как в 0059; `_audit.json` формат прежний (`audit-report.test.ts` зелёный).
- [ ] `pnpm ui:audit --checks texts` прошёл все 7 групп уровня 1; есть `_texts.json`, `_texts.md`, `_texts-dump*.txt`; в `_texts.md` — числа по правилам, образцы, «Не измерено», пороги; подавленное
      (`LATIN_ALLOWED`/`PROPER_NAMES`) показано с причиной.
- [ ] `audit-static` отработал; `_static.json`/`_static.md` есть; у каждого из 15 правил есть число (в том числе ноль) и описание; подавленное (`COLOR_DATA_FILES`) показано.
- [ ] Шесть мутаций текстов ловятся (до → после); отрицательный пример «скрытый текст не собирается» подтверждён.
- [ ] Продукт не менялся: SHA-256 всех файлов `src/**`, `supabase/**`, `infra/**`, `e2e/**`, `package.json`, `pnpm-lock.yaml` до/после **совпали полностью** (в 0059 различались lock/package — сейчас **нет**:
      новых зависимостей нет). Хеши — до работы в `C:\Temp\sha0060-before.json`, после — сверка; оба сводных хеша и «различий: 0» в отчёте.
- [ ] Нет `#hex` в новых файлах вне данных/тестов, секретов нет, названия тенантов не используются.

## Границы
- Не менять: `src/**`, миграции, функции, `e2e/`, `infra/`, `supabase/`, `package.json`, `pnpm-lock.yaml`, `run.ts` (кроме общего без смены поведения), формат `_audit.json`, формат `_checks.json` у уже существующих модулей.
- Не исправлять найденное; не удалять и не править чужие результаты в `agent-bridge/reports/shots/audit/` (кроме новых файлов этой задачи и обновлённого `_checks.json`/`_checks.md`, если `all` теперь включает `texts`).
- Новых зависимостей нет. Не запускать `pnpm e2e`; не ходить на VPS; `git add/commit/push` — нет.
- `CLAUDE.md` и `.claude/rules/` главнее задачи.

## Проверки, которые нужно выполнить и показать в отчёте
- Хеши до/после; число тестов по файлам задачи; полный `pnpm test --no-file-parallelism` один раз в конце; `pnpm lint`, `pnpm typecheck`, `pnpm check:tenant-names`.
- Мутации: до/после по каждой.
- По одному реальному примеру из прогона на каждое **сработавшее** правило текстов и каждое правило описи (`файл:строка` или `экран`): чтобы было видно, что правило ловит настоящее, а не шум. Если правило даёт
  > 50 % явного шума — скажи прямо и предложи сужение (не подавляй молча).
- Прочитай свой отчёт после записи целиком. Маркер `<!-- END -->` — последним действием.

## Дизайн (для UI-задач этапа 2; иначе «не требуется»)
Не требуется (инструмент). Скриншоты не нужны.

## CI-стек и связанные правки
Не требуется.

## Отчёт
Файл `agent-bridge/reports/0060-ui-audit-texts-and-static.a1.md` по `agent-bridge/templates/report.md`, с разделами «Где ушло время» и «Не проверено». Файл отчёта заканчивай маркером
`<!-- END -->` последним действием.
<!-- END -->
