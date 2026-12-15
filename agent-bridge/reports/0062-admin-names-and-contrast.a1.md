---
task: "0062"
attempt: 1
result: done
created: 2026-12-13
---

# Отчёт по задаче 0062, попытка 1

## Итог одной строкой
На админских экранах четыре правила axe (`label-content-name-mismatch`, `landmark-unique`, `frame-focusable-content`, `color-contrast`) и `aria-hidden-focus` дали 0 (последнее — узкое исключение для Radix-`Select` с причиной и тестами); витрина и корзина не изменились ни байтом, кадры без красного текста и бейджа «Подключён» совпали по хешу.

## Что сделано
- **A. Имена.** По `_checks.json` все 99 узлов `label-content-name-mismatch` (51 экран) сводятся к трём местам в двух файлах кода (таблица ниже). У ссылок «Заказы N» (боковая панель и нижняя панель) убран `aria-label`, имя строится из содержимого: видимое «Заказы» + скрытое « 3 новых». У «Платформа/Все магазины платформы» убран `aria-label`; на узком экране видимое «Платформа» дополнено скрытым «: все магазины», на широком — видимое «Все магазины платформы».
- **B. Контраст.** Красный текст `text-destructive` (#ef4444 → 4,0–3,4:1 на поверхностях админки) в админке читается от уже существующего токена `--destructive-text` (#f87171). Для `Alert` (им делится с витриной `CartPage`) — два правила в `index.css` с селектором `.admin-theme [data-slot='alert'].text-destructive`, `alert.tsx` не тронут. Текстовые места `text-destructive` в страницах админки переведены на `text-destructive-text`. Бейдж «Подключён» — новые токены `--success-strong: #008559` / `--success-strong-foreground: #ffffff` (белое на нём 4,67:1; было emerald-600 `#009966` = 3,65:1).
- **C. Области.** Имена: `<aside>` боковой панели — «Меню магазина»; `<aside>` предпросмотра «Оформления» — «Предпросмотр витрины»; рассылка — «Предпросмотр рассылки»; бот — «Предпросмотр приветствия»; уведомления — «Подсказка по подключению» (это не предпросмотр, а инструкция «Как подключить»).
- **D. Кадр предпросмотра.** `inert` на `<body>` документа `/builder-preview` (внутри кадра), вариант (б) задачи. Убирает из дерева доступности фокусируемое содержимое, второй `main`, вторую секцию уведомлений и все `dl` кадра; колесо мыши по-прежнему прокручивает кадр (наблюдения ниже).
- **E. Раскрытый `Select`.** Исправить без правки Radix нельзя → исключение в `KNOWN_NOISE` по маркеру `data-aria-hidden="true"` (его ставит библиотека `aria-hidden`), с причиной, версией правил `a2` и 5 тестами.
- **F. Прогоны до/после** — ниже: axe по 7 группам (237 записей до и после, сбоев 0), 64 кадра до/после по хешу и попиксельно.

## Изменённые файлы (записаны в этой сессии; по времени записи)
- `src/features/admin/shell/sections.ts` — `ordersLabel`: «Заказы 3 новых» (без запятой, начинается с видимого слова); нужен только свёрнутой боковой панели.
- `src/features/admin/shell/OrdersBadge.tsx` — новый `OrdersCountText` (скрытое « N новых» с отдельным текстовым узлом-пробелом).
- `src/features/admin/shell/AdminSidebar.tsx` — `aria-label` у «Заказы» только в свёрнутом виде; `OrdersCountText`; `aria-label="Меню магазина"` у `<aside>`.
- `src/features/admin/shell/AdminBottomNav.tsx` — убран `aria-label` у «Заказы», `OrdersCountText` внутри подписи (подпись остаётся последним потомком ссылки — на это опирается замер харнесса «подписей обрезано»).
- `src/features/admin/components/AccountBar.tsx` — без `aria-label`; одна видимая подпись по `useMediaQuery('(max-width: 639.98px)')`.
- `src/features/admin/preview/BuilderPreviewPage.tsx` — `inert` на `document.body` (эффект, снимается при размонтировании).
- `src/features/admin/preview/LivePreview.tsx`, `pages/BroadcastPage.tsx`, `pages/BotConnectionPage.tsx`, `pages/NotificationsPage.tsx` — `aria-label` у `<aside>`.
- `src/features/admin/pages/BotConnectionPage.tsx`, `NotificationsPage.tsx` — бейдж: `bg-success-strong text-success-strong-foreground` вместо `bg-emerald-600 text-white`.
- `src/features/admin/pages/ProductEditPage.tsx`, `BroadcastPage.tsx` (3 места), `StorePage.tsx`, `components/PasswordField.tsx`, `pages/LoginPage.tsx` — красный текст `text-destructive` → `text-destructive-text`.
- `src/styles/index.css` — только добавления: в `.admin-theme` два токена бейджа, после блока два правила для `Alert`, в `@theme inline` две строки отображения токенов (см. «Отклонения»).
- `scripts/ui-shots/audit-checks/axe.ts` — поле `html` у `KnownNoise`, запись исключения, `AXE_RULES_VERSION = 'a2'`.
- Тесты: `src/styles/admin-theme-contrast.test.ts` (новый), `scripts/ui-shots/audit-checks.test.ts`, `src/features/admin/AdminShopLayout.test.tsx`, `components/AccountBar.test.tsx`, `components/PasswordField.test.tsx`, `shell/sections.test.ts`, `preview/LivePreview.test.tsx`, `preview/BuilderPreviewPage.test.tsx`, `pages/SettingsPage.test.tsx`.
- Не тронуто: `src/features/storefront/**`, `src/features/cart/**`, `src/components/ui/**` (в `git status` у `components/ui` изменения прежних задач, мои — нет), миграции, функции, `package.json`/`pnpm-lock.yaml`, e2e (нет ожиданий со старыми именами: `findstr`/поиск по `e2e` и `scripts/` — только `navigation «Разделы магазина»`, оно не менялось).

## Часть A. Узлы `label-content-name-mismatch` (из `_checks.json` до правок)
| Экраны (число) | Селектор / элемент | Видимый текст | Имя было | Имя стало |
| --- | --- | --- | --- | --- |
| 48 админских экранов магазина, 1280 (`admin-dashboard`, `admin-hub-manager`, `admin-settings*`, `admin-store*`, `admin-bot*`, `admin-notifications*`, `admin-broadcast*`, `admin-categories`, `admin-orders*`, `admin-product-*`, `admin-products*`, `admin-warehouses*`, `admin-fulfillment*`) | `a[href$="orders"]` в `AdminSidebar` | «Заказы» + значок «2» | `aria-label="Заказы, 2 новых"` | из содержимого: «Заказы 2 новых», `aria-label` нет |
| те же 48 экранов, 360 | `a[href$="orders"]` в `AdminBottomNav` | значок «2», «Заказы» | `aria-label="Заказы, 2 новых"` | «Заказы 2 новых», `aria-label` нет |
| 3: `admin-platform`, `admin-platform-states`, `admin-shops-admin` (360) | `a[aria-label="Все магазины платформы"]` в `AccountBar` | «Платформа» | `aria-label="Все магазины платформы"` | «Платформа: все магазины» (≥ 640 px — видимое «Все магазины платформы») |

48 × 2 + 3 = 99 кадров, 51 экран — сходится с `_checks.md`. Свёрнутая боковая панель (`admin-sidebar-collapsed`) нарушения не давала (видимый только значок «2», имя «Заказы 2 новых» его содержит) и осталась на `aria-label`.

## Часть B. Узлы `color-contrast` (админка, до правок; полные списки узлов — `_checks.json`)
| Экран(ы) | Элемент | Цвет текста / фона | Было | Что сделано | Стало |
| --- | --- | --- | --- | --- | --- |
| `admin-platform-dialog-delete-shop` | описание `Alert` (`alert-description`) | #d94040 / #17181c | 4,01:1 | CSS-правило `Alert` → `--destructive-text` | axe 0 |
| `admin-bot-conflict` | `<p>` в описании `Alert` и кнопка «…» в нём (наследует цвет `Alert`) | #d94040 / #17181c | 4,01:1 (2 узла) | то же правило | axe 0 |
| `admin-product-edit`, `-delete`, `-rich`, `-unsaved`, `-wh-invalid`, `admin-product-new-wh-partial` | кнопка `product-delete` (outline, `text-destructive`) | #ef4444 / #2b2c31 | 3,70:1 | `text-destructive-text` на кнопке | 5,04:1 (расчёт), axe 0 |
| `admin-bot-connected`, `-invalid`, `-confirm-disconnect`, `-confirm-replace`, `admin-notifications-connected`, `-error` | `Badge` «Бот подключён» / «Подключено» | #ffffff / #009966 | 3,65:1 | токены `--success-strong*` | 4,67:1, axe 0 |

14 админских экранов (30 узлов) → 0. Витринные `storefront-product (light)` и `storefront-product-warehouse-out (light)` (#22c55e / #ef4444 на #f7f7f5) не тронуты по условию (решение владельца, `design/05` A6).

**Токены и контраст** (`contrastRatio` из `src/domain/theme.ts`, поверхности админки):
| Текст | background | card | popover | muted | accent | secondary |
| --- | --- | --- | --- | --- | --- | --- |
| `#ef4444` (`--destructive`, как текст) | 5,06 | 4,71 | 4,47 | 4,32 | 3,96 | 4,06 |
| `#d94040` (прежний цвет `Alert`: 90 % от `--destructive`) | 4,31 | 4,02 | 3,81 | 3,68 | 3,37 | 3,46 |
| `#f87171` (`--destructive-text`, уже был, красный тот же оттенок, светлее) | 6,88 | 6,41 | 6,08 | 5,88 | 5,38 | 5,52 |

Роль «фон кнопки»: `--destructive` не менялся; белый текст на красной кнопке (`dark:bg-destructive/60`) проверен тестом на всех шести поверхностях ≥ 4,5:1. Новый цвет текста — не новый «другой красный», а существующий токен 0014 (Tailwind red-400); бейдж: оттенок тот же (160°), светлота `#009966` → `#008559`, белое на нём 4,67:1 (минимально достаточным был бы `#00875a` = 4,55:1; взят шаг с запасом).

**`index.css`: вне `.admin-theme` ни одна существующая строка не менялась.** Мои правки — только добавления (правки сделаны вставками, удалений нет):
```
+ (в .admin-theme, после --destructive-text)  --success-strong: #008559;  --success-strong-foreground: #ffffff;  (+ комментарий)
+ (после блока .admin-theme)  .admin-theme [data-slot='alert'].text-destructive { color: var(--destructive-text); }
+                             .admin-theme [data-slot='alert'].text-destructive > [data-slot='alert-description'] { color: color-mix(in oklab, var(--destructive-text) 90%, transparent); }
+ (в @theme inline, после --color-destructive-text)  --color-success-strong: var(--success-strong);  --color-success-strong-foreground: var(--success-strong-foreground);
```
`.storefront-scene`, `:root`, `themeToCssVars` — без изменений. Правила `Alert` действуют только под `.admin-theme` (на `<body>` и корне админки); витринный `CartPage` с `Alert variant="destructive"` предка `.admin-theme` не имеет.

## Часть C. Области
| Область | Было | Стало |
| --- | --- | --- |
| `<aside data-testid="admin-sidebar">` | без имени | «Меню магазина» (вложенный `nav` — «Разделы магазина», без изменений) |
| `<aside>` `LivePreview` («Оформление») | без имени | «Предпросмотр витрины» |
| `<aside>` рассылки / бота / уведомлений | без имени | «Предпросмотр рассылки» / «Предпросмотр приветствия» / «Подсказка по подключению» |
| `<main id="admin-main">` | axe ругался из-за второго `main` в кадре предпросмотра | имени не нужно; дубль убран `inert` кадра (часть D) |
| `section «Notifications alt+T»` (Sonner) | дубль внутри кадра | убран тем же `inert` |
| нижняя панель | — | **не переименована** (см. «Отклонения») |

`landmark-unique`: 17 экранов (39 узлов) → 0.

## Часть D. Кадр предпросмотра: что проверено в настоящем Chromium 156 (скрипт на харнессе, `admin-settings` 1280 и `admin-settings-preview` 360)
| Вариант | axe `frame-focusable-content` | Tab (60 нажатий) заходит в кадр | колесо над кадром (прокрутка +250 px) | клик по ссылке/кнопке в кадре |
| --- | --- | --- | --- | --- |
| без изменений (база) | 10 экранов / 11 узлов | нет (`tabindex=-1` у `<iframe>`) | прокручивает кадр: scrollY кадра 250 | кадр на месте (гасит `blockClick`, тесты 0038) |
| (а) `inert` на `<iframe>` | 0 | нет | **отнимает прокрутку**: кадр 0, колесо ушло в страницу (250) | кадр на месте |
| (б) `inert` на `<body>` внутри кадра — **выбран** | **0** | нет | **прокручивает кадр: 250**, страница 0 | кадр на месте |
| (б′) `inert` на `<html>` внутри кадра | не мерил | нет | кадр 250 | кадр на месте |

Выбран (б): `inert` на `<iframe>` ломает колесо, `inert` на `<body>` — нет (хит-тест уходит в корневой документ, он и прокручивается). Побочная польза: из кадра ушли `dl`/`dlitem`/`landmark-*` — `definition-list` и `dlitem` на админских экранах 10 → 0 (они были внутри кадра). Что не измерено: касание пальцем — `Input.synthesizeScrollGesture` в этой среде не двигает кадр даже в базе (ноль во всех вариантах), поэтому вывод по касанию — по аналогии с колесом (один и тот же хит-тест), **не проверен**. Tab не заходил в кадр и в базе: дефект axe — про дерево доступности (виртуальный курсор), а не про порядок Tab.

## Часть E. Раскрытый `Select`
- Диагностика (`admin-products-wh-open`, `admin-orders-wh-open`, Chromium): открытый список (`div[role=listbox]` в портале `body`) — Radix `hideOthers` ставит `aria-hidden="true"` с маркером `data-aria-hidden="true"` на всё остальное: на «Заказы» — на корень `.admin-theme` (внутри 4 ссылки), на «Товарах» — на ссылку «Перейти к содержимому», боковую панель, шапку, поиск, плитки категорий, три `Select`-триггера и переключатель, ссылки товаров. Фокусируемое внутри — обычные ссылки/кнопки/поля страницы, не скрытый `<select>` формы.
- Проверено: пока список открыт, 12 нажатий Tab/Shift+Tab держат фокус внутри списка (`inList=true` на каждом шаге) — Radix `FocusScope`. То есть скрытое недостижимо с клавиатуры. axe такой список за модальное окно не считает; у окон `Dialog` этого дефекта в аудите нет (предположение: axe учитывает их `aria-modal`, отдельно не проверял).
- Решение: **исключение**, не правка `select.tsx`/Radix. `KNOWN_NOISE`: правило `aria-hidden-focus` + регулярное выражение по HTML узла `data-aria-hidden="true"`; запись с причиной видна в `_checks.md` («Подавлено»). Исключение шире, чем «открытый Select» (маркер ставит любая модалка Radix), но у `Dialog` axe это и так не флагует; на обычный `aria-hidden` без маркера и на другие правила оно не действует.
- Тесты правила (5): подавляется узел с маркером (причина и число видны); обычный `aria-hidden` на ссылке остаётся дефектом; маркер у узла другого правила (`link-name`) не подавляется; `data-aria-hidden="false"` и `data-x-aria-hidden` не маркер; в списке ровно одна запись. Мутации: **расширить** (убрать условие по HTML) → падают 3 теста; **сузить** (маркер «не совпадает») → падает 1 тест (оба результата — запуск `pnpm test scripts/ui-shots/audit-checks.test.ts`, 3 и 1 из 49).
- Пункты `Select` ≈ 32 px — не в этой задаче (0064).

## Часть F. Прогон axe до/после (`pnpm ui:audit --checks axe --group shell-hub,products,orders-categories,builder,connect,accounts,storefront`; `C:\Temp\axe0062-before` → `C:\Temp\axe0062-after`; по 237 записей, сбоев 0)
Группа `warehouses` из задачи — отдельной группы в `pnpm ui:audit --list` нет; экраны складов (`admin-warehouses*`, `admin-fulfillment*`) входят в `builder`. Добавлена группа `storefront`, чтобы доказать «витрина не изменилась».

| Правило | Админка: экранов (узлов) до → после | Витрина: экранов (узлов) до → после |
| --- | --- | --- |
| `label-content-name-mismatch` | 51 (99) → **0** | — |
| `landmark-unique` | 17 (39) → **0** | — |
| `frame-focusable-content` | 10 (11) → **0** | — |
| `color-contrast` | 14 (30) → **0** | 2 (6) → 2 (6): светлая витрина, не трогали |
| `aria-hidden-focus` | 2 (18) → **0** (подавлено 18 узлов на 2 экранах, с причиной) | — |
| `definition-list` | 10 (11) → 0 (внутри кадра предпросмотра) | 12 (48) → 12 (48) |
| `dlitem` | 10 (132) → 0 (то же) | 12 (576) → 12 (576) |
| `scrollable-region-focusable` | — | 2 (8) → 2 (8) |
| `landmark-one-main`, `page-has-heading-one`, `region` | 1, 2, 2 (2, 4, 4) → без изменений | 1 (4), 1 (4), 1 (4) → без изменений |

Остаётся на админских экранах `admin-orders-wh-open` и `admin-products-wh-open` (были до правок, не из списка задачи): `landmark-one-main`, `page-has-heading-one`, `region` — те же артефакты открытого `Select` (`main` скрыт `aria-hidden`, `region` — вьюпорт списка); это best-practice, не WCAG-дефекты. На витрине осталось всё прежнее: `dlitem`/`definition-list` (0063), `scrollable-region-focusable` (0063), светлый `color-contrast` (владелец).

**Пиксели** (`pnpm ui:shots --task 0062`, 11 экранов × 360/390/768/1280, `-vp` где фиксированные панели; база до — `C:\Temp\shots0062-before`, 64 кадра; сверка скриптом по попиксельному различию порог 3/255):
- 29 кадров — **хеш равен** (`admin-dashboard` ×8 с нижней панелью «Заказы 2» и боковой панелью, `admin-settings` ×4 с предпросмотром, `admin-orders` ×4, `admin-platform` ×4 («Платформа» на 360), `admin-products` ×4, `admin-broadcast` ×3, `admin-bot-conflict` 360/390 `-vp`); 1 — различие ≤ 3/255, 0 пикселей выше порога (`admin-broadcast-1280`).
- 34 кадра изменены **только** там, где менялся цвет: `admin-bot-connected` (бейдж, рамка 106×22 px, ≈2050 px, maxΔ 21), `admin-notifications-connected` (бейдж, ≈1780 px, maxΔ 21), `admin-product-edit` (текст кнопки «Удалить», 72×14 px, 369 px, maxΔ 45), `admin-platform-dialog-delete-shop` (абзац красного текста окна, 3300–4700 px, maxΔ 41), `admin-bot-conflict` (текст предупреждения, ≈6000 px, maxΔ 45). Других областей различий нет (проверены ограничивающие рамки каждого кадра).
- По числам харнесса все 64 кадра идентичны базе: `scrollWidth`, `smallTargets` (0 → 0), `bottomNavTruncatedLabels`, `console.error` 0, неподменённых и внешних запросов 0.

## Мутации (числа «до → после»)
| Мутация | Что ловит | Результат |
| --- | --- | --- |
| (а) вернуть `aria-label="Заказы, 2 новых"` (`ordersLabel` с запятой + `aria-label` при `count`) | axe `label-content-name-mismatch` на `admin-dashboard`/`admin-settings`/`admin-bot-connected` 1280 | 0 → 1 узел на экран; тесты: падают 2 (`AdminShopLayout.test`: счётчик, свёрнутая панель) + 1 (`sections.test`) |
| (б) вернуть `--destructive-text: #d94040` и `--success-strong: #009966` | защитный тест; axe `color-contrast` | `admin-theme-contrast.test`: падают 2 теста (текст ≥ 4,5:1 и бейдж); axe: 0 → 1 на `admin-platform-dialog-delete-shop` (3,47:1, #c63c3c) и 0 → 1 на `admin-bot-connected` (3,65:1) |
| (в) убрать имена у обоих `<aside>` | axe `landmark-unique` на `admin-settings` | 0 → 3 (`.top-0`, `#admin-main`, `section` кадра — вместе с (г)); тесты: падают `AdminShopLayout.test` (боковая панель), `LivePreview.test` |
| (г) убрать `inert` | axe `frame-focusable-content` | 0 → 1 на `admin-settings`; тест `BuilderPreviewPage.test` падает. Tab в кадр не заходит и без `inert` (см. D) |
| (д) исключение `Select`: расширить / сузить | тесты правила | падают 3 / 1 из 49 |

Все мутации применялись одним набором к рабочему дереву и откатывались из бэкапа; после отката файлы побайтно совпали с бэкапом, повторный прогон — зелёный.

## Проверки (только реально выполненные)
| Команда | Результат |
| --- | --- |
| `pnpm lint` | 0 ошибок и предупреждений (запускалась дважды: после правок и на финальном дереве) |
| `pnpm typecheck` | ✔ (дважды, так же) |
| `pnpm check:tenant-names` | ✔ (235 файлов в `src/`) |
| `pnpm test --no-file-parallelism` (финальное дерево) | **177 файлов, 2996 тестов — все прошли** (было 176 / 2976: +1 файл, +20 тестов); 1257 с. Первый полный прогон до правки `SettingsPage.test` дал 1 падение — см. таблицу правок тестов |
| `pnpm test` узкие: `admin-theme-contrast`, `audit-checks`, `AccountBar`, `AdminShopLayout`, `shell`, `preview`, `PasswordField` | зелёные до полного прогона; мутации — таблица выше |
| `pnpm ui:audit --checks axe` до и после (7 групп) | таблица части F |
| `pnpm ui:shots --task 0062` до и после | 64 кадра до/после; сверка — часть F |
| SHA-256 `src/features/storefront/**` + `src/features/cart/**` до/после (скрипт, база снята до правок) | 95 файлов, **различий: 0**, сводный хеш `5fb61290…f8ec521` до и после |
| проверки в браузере (скрипты на харнессе) | часть D (кадр), часть E (Tab в списке), `aria-hidden` диагностика |

`pnpm check` одним вызовом не запускался: те же четыре проверки отдельно (OOM не было; так принято в 0059–0061). Не запускались: e2e, `check:edge-functions` (нет Deno), VPS — не требовались.

## Критерии приёмки
- [x] `lint` 0 / `typecheck` ✔ / `check:tenant-names` ✔ / полный `test` — все зелёные, новые добавлены (+20) — таблица проверок.
- [x] `axe` по затронутым группам: админ — четыре правила = 0, `aria-hidden-focus` = 0 через узкое исключение с причиной и мутацией — часть F, E, мутации.
- [x] Таблицы узлов частей A и B полные (все узлы админских экранов из `_checks.json`; у части A 99 кадров = 48×2+3; у B — 14 экранов).
- [x] Защитный тест контраста токенов `.admin-theme` есть, мутация возврата `#d94040` его роняет (2 теста).
- [x] SHA-256 витрины и корзины — различий 0; `index.css` вне `.admin-theme` — только добавления в `@theme inline` (две строки новых отображений), существующие строки не менялись; `components/ui/` — не изменён.
- [x] Хеши кадров без изменённых цветов равны базе (29 + 1 в шуме), `smallTargets` не больше базы (0 → 0).
- [x] Тесты, ожидавшие старые имена, исправлены точными новыми именами (таблица ниже).
- [x] Нет `#hex` в компонентах (цвета — токены), секретов, названий тенантов (`check:tenant-names`).

## Правки существующих тестов (файл → что → было → стало → почему)
| Файл | Тест / строка | Было | Стало | Почему |
| --- | --- | --- | --- | --- |
| `shell/sections.test.ts` | `ordersLabel` | `'Заказы, 3 новых'`, `'Заказы, 120 новых'` | `'Заказы 3 новых'`, `'Заказы 120 новых'` | имя без запятой, начинается с видимого слова (WCAG 2.5.3) |
| `AdminShopLayout.test.tsx` | «the counter of new orders…» | ссылка `name: 'Заказы, 3 новых'` / `'Заказы, 120 новых'` | `name: 'Заказы 3 новых'` / `'Заказы 120 новых'` + проверки: нет `aria-label`, скрытый текст «3 новых» | `aria-label` убран, имя из содержимого |
| там же | «folded: …badge sits inside «Заказы»» | `name: 'Заказы, 2 новых'` | `name: 'Заказы 2 новых'` + `aria-label` равен ему | в свёрнутом виде имя остаётся `aria-label` |
| там же | «the badge of new orders sits in the «Заказы» slot…» (телефон) | `name: 'Заказы, 2 новых'` | `name: 'Заказы 2 новых'` | то же |
| `components/AccountBar.test.tsx` | «the second section keeps the full accessible name…» (проверял `aria-label` и два скрытых `span`) | `aria-label` = «Все магазины платформы», два `aria-hidden` span | два теста: широкий — видимое «Все магазины платформы» без `aria-label`; узкий (`matchMedia`) — «Платформа: все магазины», имя начинается с видимого | `aria-label` убран |
| `components/PasswordField.test.tsx` | класс сообщения об ошибке | `text-destructive` | `text-destructive-text` | красный текст — токен текста |
| `pages/SettingsPage.test.tsx` | «подпись «Предпросмотр» над рамкой…» | `expect(aside).not.toHaveAttribute('aria-label')` | `aria-label` = «Предпросмотр витрины», `aria-labelledby` нет, `title` кадра прежний | **изменилось по задаче** (часть C: у `<aside>` должно быть имя); ожидание не ослаблено, а заменено на точное |

Остальные тесты `ShopsPage`, `PlatformShopsPage.mobile` (имя «Все магазины платформы» в jsdom без `matchMedia` — широкая подпись) проходят без правок.

## Скриншоты (обязательный минимум UI-задачи: 360/390/768/1280)
Каталог `agent-bridge/reports/shots/0062/` (72 файла PNG, максимум 268 КБ, `_summary.json` — числа харнесса). «После» — все 11 экранов × 4 ширины (+ `-vp`), «до» — 8 кадров с изменённым цветом (суффикс `-before`) на 390 и 1280.
| Файл | Экран · ширина · тема | Что видно |
| --- | --- | --- |
| `admin-bot-connected-390-before.png` / `…-390-vp.png` | бот подключён · 390 · тёмная админка | бейдж «Бот подключён»: был `#009966`, стал темнее `#008559`, текст читается |
| `admin-bot-connected-1280-before.png` / `…-1280-vp.png` | то же · 1280 | то же рядом с предпросмотром приветствия |
| `admin-notifications-connected-390-before.png` / `…-390.png`, `…-1280-*` | уведомления подключены · 390, 1280 | бейдж «Подключено» — тот же сдвиг |
| `admin-platform-dialog-delete-shop-390-before.png` / `…-390.png`, `…-1280-*` | «Удалить магазин» · 390, 1280 | предупреждающий красный текст окна светлее (`#f87171`), раскладка окна прежняя |
| `admin-product-edit-390-before.png` / `…-390.png`, `…-1280-*` | карточка товара · 390, 1280 | кнопка «Удалить» — светлее красный текст, остальное без изменений |
| `admin-dashboard-390-vp.png`, `…-360-vp.png` | главная · 360/390 | нижняя панель с «Заказы» и значком «2» — **кадр совпал с базой по хешу** |
| `admin-settings-{360,390,768,1280}.png` | «Оформление» с предпросмотром | кадр совпал с базой по хешу (в т.ч. рамка предпросмотра) |
| `admin-platform-{360,390,768,1280}.png` | все магазины платформы | кадр совпал по хешу (на 360 — «Платформа») |
| `admin-orders-*`, `admin-products-*`, `admin-broadcast-*`, `admin-bot-conflict-*` | заказы, товары, рассылка, конфликт webhook | совпали по хешу, кроме красного текста предупреждения у `admin-bot-conflict` |

**Открыл сам и описал:** (1) кадр окна «Удалить магазин» (`admin-platform-dialog-delete-shop-390.png`) — красный текст предупреждения теперь светло-красный, читается на тёмной карточке, окно и кнопки на тех же местах; (2) кадр «Бот подключён» (`admin-bot-connected-390-vp.png`) — зелёный бейдж чуть темнее прежнего, белая подпись чёткая; (3) нижняя панель на 390 (`admin-dashboard-390-vp.png`) — «Главная · Заказы с значком 2 · Товары · Оформление · Ещё», визуально и по хешу как прежде.

## Где ушло время
- диагностика (узлы, `Select`, кадр предпросмотра в Chromium), включая ошибки в моих скриптах → ≈ 55 мин;
- правки кода и тестов + узкие прогоны → ≈ 50 мин;
- axe до (предыдущая сессия, ≈ 7 мин) и после → ≈ 7 мин; shots до и после → ≈ 12 мин (первый снимок «до» дал 4 разовых `ERR_NETWORK_ACCESS_DENIED`, повторил);
- мутации → ≈ 15 мин;
- полный `pnpm test` ×2 → ≈ 21 + 21 мин (первый — с одним реальным падением).

## Не проверено и ограничения
- **Касание пальцем по кадру предпросмотра** (прокрутка внутри кадра на телефоне) в браузере не проверено: синтезированный жест не двигает кадр даже без изменений. Колесо проверено. Вывод по касанию — по тому же хит-тесту, но это вывод, не измерение.
- Экранный диктор (NVDA/VoiceOver) не запускался: имена проверены `getByRole` в jsdom (точные строки), axe и правилами Chromium; порядок чтения скрытых подписей («Заказы 3 новых», «Платформа: все магазины») в настоящем дикторе не слушал.
- e2e не запускались (в e2e нет ожиданий со старыми именами).
- Исключение `Select` работает по маркеру библиотеки `aria-hidden`; при смене версии Radix/`aria-hidden` маркер надо перепроверить (тест правила это не поймает, поймает только прогон axe с открытым списком).
- `pnpm check` одним вызовом не запускался (четыре проверки отдельно, см. выше).

## Отклонения от задачи и принятые решения
1. **Нижняя панель не переименована** («Основные разделы», часть C п. 1). Причины: axe её не флагует (боковая и нижняя панели никогда не в дереве одновременно); харнесс `ui:shots` считает ровно один `nav «Разделы магазина»` на странице (`run.ts`, `summary.ts`, их тесты) — переименование сломало бы замер на телефонных кадрах; `e2e` ищет `navigation «Разделы магазина»`. Если нужно — отдельной маленькой задачей вместе с правкой замера.
2. **`ordersLabel` без запятой** («Заказы 3 новых»): единое имя для свёрнутой боковой панели (`aria-label`) и для остальных мест (из содержимого).
3. **Пробел перед скрытым текстом — отдельный текстовый узел** (`{' '}`): в jsdom имя из inline-содержимого без него склеивалось («Заказы3 новых»); между flex-элементами узел ничего не рисует (кадры совпали по хешу).
4. **Скрытый « N новых» в нижней панели лежит внутри подписи**, а не рядом: замер харнесса «подписей нижней панели обрезано» берёт последний `span` ссылки, а скрытый 1-пиксельный `span` ложно срабатывал (42 кадра с замечанием; после перестановки — 0 из 64).
5. **`AccountBar`: одна подпись по `matchMedia`** вместо двух `span` с `sm:hidden`: так имя соответствует видимому тексту на каждой ширине; в jsdom без `matchMedia` — широкая подпись (потому тесты `ShopsPage`/`PlatformShopsPage.mobile` не менялись). Запрос `(max-width: 639.98px)` — дополнение `sm` (640 px).
6. **`Alert` — через CSS-правила в `index.css`, а не через `alert.tsx`:** тот же `Alert variant="destructive"` рисует витринный `CartPage`; правка компонента изменила бы витрину. Правила — после блока `.admin-theme { … }`, но с селектором `.admin-theme …`; плюс две новые строки в `@theme inline` для классов `bg-success-strong`/`text-success-strong-foreground`. Это добавления вне блока `.admin-theme`; существующих строк не менялось.
7. **`VariantsEditor.tsx:219`** (иконка-кнопка «Удалить вариант», `text-destructive`) и `state-views`/`WarehousesCard`/`StockBlock` (иконки `text-destructive`) не переводил: это значки (порог 3:1, `#ef4444` на поверхностях ≥ 3,96:1), не текст; axe их не флагует. Если нужна единообразность — отдельно.
8. Расширение харнесса: `KnownNoise.html` (необязательный фильтр по HTML узла) — чтобы исключение для `Select` было узким; версия правил `a2` (старые записи `--resume` пересчитаются).
9. `aria-label` у `<aside>` предпросмотра («Предпросмотр витрины») совпадает с `title` его `iframe` (так просила задача); прежний тест 0038 «у рамки нет лишних подписей» заменён на точное ожидание имени (см. таблицу правок).
10. Группа `warehouses` не существует в `ui:audit`; склады входят в `builder`, добавлена `storefront` (для доказательства «витрина не изменилась»).

## Вопросы и блокеры к владельцу или управляющему
Нет.

## Состояние рабочего дерева
Рабочее дерево с этапа 1–2 целиком не закоммичено (в `git status --short` ≈ 458 строк: файлы задач 0013–0062). Строки, относящиеся к 0062 (остальное — результат прежних задач):
```
 M src/features/admin/AdminShopLayout.test.tsx
 M src/features/admin/pages/BotConnectionPage.tsx
 M src/features/admin/pages/BroadcastPage.tsx
 M src/features/admin/pages/LoginPage.tsx
 M src/features/admin/pages/NotificationsPage.tsx
 M src/features/admin/pages/ProductEditPage.tsx
 M src/styles/index.css
?? src/features/admin/components/AccountBar.test.tsx
?? src/features/admin/components/AccountBar.tsx
?? src/features/admin/components/PasswordField.test.tsx
?? src/features/admin/components/PasswordField.tsx
?? src/features/admin/pages/SettingsPage.test.tsx
?? src/features/admin/pages/StorePage.tsx
?? src/features/admin/preview/            (LivePreview.tsx, LivePreview.test.tsx, BuilderPreviewPage.tsx, BuilderPreviewPage.test.tsx)
?? src/features/admin/shell/              (sections.ts, sections.test.ts, OrdersBadge.tsx, AdminSidebar.tsx, AdminBottomNav.tsx)
?? src/styles/admin-theme-contrast.test.ts
?? scripts/ui-shots/                      (audit-checks/axe.ts, audit-checks.test.ts)
?? agent-bridge/reports/shots/0062/       (72 PNG + _summary.json)
?? agent-bridge/reports/0062-admin-names-and-contrast.a1.md
```
Временные скрипты (`scratch0062-*`) вынесены из репозитория в `C:\Temp\scratch0062\`; бэкапы мутаций — `C:\Temp\mut0062` (файлы в дереве совпадают с ними побайтно). Ничего не закоммичено и не отправлено.

## Предложение следующего шага
(решает управляющий) 0063 — доступность витрины (`dlitem`/`definition-list`, `scrollable-region-focusable`); отдельно — маленькая задача на переименование нижней панели вместе с правкой замера `navCount` в харнессе, если имя «Основные разделы» нужно.
<!-- END -->
