---
task: "0018"
attempt: 1
result: partial
created: 2026-12-02
---

# Отчёт по задаче 0018, попытка 1

## Итог одной строкой

Сетка хаба переделана (на 1280: «Заказы | Товары», ряд из 4 и ряд из 3; на ≤ 1023 последняя плитка «Рассылка» занимает обе колонки), «Категории» на 360/390/768 больше не прокручиваются вбок и перестроены на телефоне; `pnpm check` зелёный. **Не выполнено до конца одно:** 4 переключателя «Видна» остаются 32×18 (см. «Отклонения» п. 1), поэтому `partial`.

## Что сделано
- **Хаб.** Сетка плиток: `grid-cols-2` → `lg:grid-cols-4` (было `lg:grid-cols-6`). «Заказы» и «Товары» всегда `col-span-2` (на 1280 — по две колонки в одном ряду, на меньших ширинах — на всю ширину), остальные семь — `col-span-1`; у обычных плиток класс `max-lg:[&:last-child:nth-child(odd)]:col-span-2`: при двух колонках последняя плитка, стоящая на нечётном месте, занимает обе колонки. Чистый CSS, без JS; порядок DOM не менялся.
- **«Категории».** Строка категории (`CategoryRow`): изображение, поля и действия — каждое на своей линии при ширине < 640 (`w-full`/`max-sm:w-full`); действия разбиты на две группы (1-я линия: бейдж «архив», «Видна», «Сохранить» справа; 2-я: «Выше», «Ниже», «В архив»/«Вернуть», «Удалить»), на ≥ 640 группы растворяются (`sm:contents`) в прежний единый ряд. На < 1024 кнопки, поля и кнопки `ImagePicker` высотой ≥ 44 px (`max-lg:h-11`, `max-lg:size-11`, подпись «Видна» `max-lg:min-h-11`). Порядок DOM и Tab прежний; `aria-label`, `data-testid` не менялись; логика страницы не менялась (в диффе без пробелов только классы и обёртки: +23/−9 строк).
- **Тест хаба** (`HubPage.test.tsx`): два новых теста на классы — сетка `lg:grid-cols-4`, доминирующие `col-span-2` и без `lg:col-span-3`, семь обычных `col-span-1`; класс «сироты» только у обычных плиток, последний ребёнок сетки — «Рассылка», число плиток нечётное.
- **Харнесс.** Сценарий `admin-categories`: `ready`, `prepare` (длинное название ≥ 60 символов в первой строке — только ввод, ничего не сохраняется; на ширинах < 1024 сценарий сам проверяет цели нажатия в строках и падает при < 44×44; `Switch` исключён, подпись-`label` проверяется на высоту ≥ 44). Фикстура: категория «Сезонное» стала архивной (`archived_at`), чтобы на снимке был бейдж «архив».

## Изменённые файлы
- `src/features/admin/pages/HubPage.tsx` — `lg:grid-cols-4` вместо `lg:grid-cols-6` (файл новый в дереве: создан задачей 0017).
- `src/features/admin/hub/HubTile.tsx` — классы колонок (новый файл задачи 0017).
- `src/features/admin/pages/CategoriesPage.tsx` — разметка/классы `CategoryRow`.
- `src/features/admin/pages/HubPage.test.tsx` — два теста сетки.
- `scripts/ui-shots/screens.ts` — сценарий `admin-categories`.
- `scripts/ui-shots/fixtures.ts` — «Сезонное» архивная.
- `agent-bridge/PROGRESS.md`, этот отчёт, `agent-bridge/reports/shots/0018/*` (24 файла + `_summary.json`).

## Проверки (только реально выполненные)
| Команда | Результат |
| --- | --- |
| `pnpm test src/features/admin/pages/HubPage.test.tsx src/features/admin/hub scripts/ui-shots` | 7 файлов, 151 тест прошли |
| `git grep -ln CategoriesPage -- src scripts e2e tests` | теста самой страницы «Категории» в репозитории нет (только `AdminRoutes.tsx` и сама страница) |
| `pnpm ui:shots --task 0018 --screens admin-dashboard,admin-hub-new-shop,admin-categories --widths 360,390,768,1280` | 20 снимков, без замечаний; неподменённых запросов 0, внешних 0, `console.error` 0; сценарий `prepare` категорий (цели строк ≥ 44 на < 1024) не упал |
| `pnpm ui:shots --task 0018 --screens storefront-home --widths 390,1280 --theme dark` | 4 снимка, без замечаний |
| `Get-FileHash` `storefront-home-{390,1280}-dark[-vp].png` в `shots/0014` и `shots/0018` | все 4 SHA-256 **совпадают**; `git status --short src/features/storefront` пуст |
| `pnpm check` (lint → typecheck → test → check:tenant-names) | lint 0 ошибок (1 предупреждение React Compiler в `ProductEditPage.tsx`, файл не менялся); typecheck чисто; 74 файла, 1123 теста прошли; tenant-names ✔ |
| `pnpm test src/features/admin/pages/HubPage.test.tsx` (после правки комментария) | 25 из 25 |

`_summary.json` (`admin-categories`): `scrollWidth`/`innerWidth` = 360/360, 390/390, 768/768, 1280/1280, `horizontalScroll` нет (было 483 на 360/390). Хаб (`admin-dashboard`, `admin-hub-new-shop`, все ширины, `-vp` тоже): `scrollWidth = innerWidth`, мелких целей 0.

## Критерии приёмки
- [x] `pnpm check` проходит без ошибок — строка `pnpm check`.
- [x] Хаб: на 1280 ряд «Заказы | Товары», ниже 4 плитки и ряд из 3; на 360, 390, 768 «Рассылка» на всю ширину; текст статусов не обрезан — открыл `admin-dashboard-1280/360/768` лично (390 и `new-shop` — по метрикам и классам). Оговорка: на 360 «Подключён @demo_shop_bot» переносится посреди слова (см. «Отклонения» п. 4).
- [ ] `admin-categories`: горизонтальной прокрутки нет — **выполнено**; «в строке категории нет целей < 44×44 на < 1024» — **выполнено кроме четырёх `Switch` «Видна» 32×18** (метрика страницы: 6 мелких целей на 360/390/768 = 4 `Switch` + `input#new-cat` 328×36 и «Создать» 100×36 вне строки, те же, что были в базе; раньше было ≥ 41).
- [x] Поведение страницы «Категории» не изменилось: теста страницы нет, прочие тесты зелёные, в диффе только разметка/классы (`git diff -w`, +23/−9).
- [x] Снимки в `shots/0018/`: `admin-dashboard`, `admin-hub-new-shop` × 360/390/768/1280 с `-vp` (у хаба `alsoViewport` включён в реестре), `admin-categories` × 360/390/768/1280, `storefront-home` 390/1280 dark.
- [x] Витрина не менялась: `git status src/features/storefront` пуст, хеши совпадают.

## Скриншоты
| Файл в `agent-bridge/reports/shots/0018/` | Экран · ширина · тема | Что видно |
| --- | --- | --- |
| `admin-dashboard-1280.png` (+`-vp`) | хаб · 1280 · графит | «Заказы» и «Товары» в одном ряду по 2 колонки; ниже 4 плитки и 3 плитки; «Подключён @demo_shop_bot» и «Тёмная · Своя · Скруглённый» переносятся на 2 строки, не обрезаны |
| `admin-dashboard-768.png` (+`-vp`) | хаб · 768 | «Заказы», «Товары» на всю ширину; 3 пары плиток; «Рассылка» на всю ширину |
| `admin-dashboard-360.png`, `-390.png` (+`-vp`) | хаб · телефон | то же в узкой колонке; «Рассылка» на всю ширину; на `fullPage`-снимке нижняя панель стоит посреди страницы — это артефакт fixed-панели, для неё есть `-vp` |
| `admin-hub-new-shop-{360,390,768,1280}.png` (+`-vp`) | новый магазин | та же сетка, предупреждения в чипах (по метрикам и классам; глазами не открывал) |
| `admin-categories-360.png`, `-390.png` | «Категории» · телефон | три линии в строке: изображение; название и slug на всю ширину; «Видна» и «Сохранить»; «Выше / Ниже / В архив / Удалить»; без прокрутки вбок; 360 открыт лично, 390 — по метрикам |
| `admin-categories-768.png` | «Категории» · 768 | действия — вторая линия под изображением и полями; архивная «Сезонное» с бейджем «архив» и «Вернуть» |
| `admin-categories-1280.png` | «Категории» · 1280 | раскладка как в `shots/0016` (сверено глазами), отличаются только данные: длинное название в первой строке и архивная «Сезонное» |
| `storefront-home-{390,1280}-dark[-vp].png` | витрина · тёмная | байт в байт как в `shots/0014` |

## Где ушло время
- Чтение задачи, кода и базовой сводки 0016 — основная часть; из-за слишком подробного вывода `_summary.json` один шаг пришлось повторять компактнее.
- Две правки одного файла в параллельных вызовах дали отказ «modified concurrently» (повтор по одной).
- Харнесс: один прогон хаба и категорий (20 снимков) и один витрины (4 снимка), по несколько минут.
- `pnpm check`: ≈ 100 с (тесты 99 с по выводу Vitest).

## Не проверено и ограничения
- **Ширина 1024–1100 не снималась** (в задаче 1280): при 4 колонках плитка там уже, поведение переносов статусов на этой ширине не подтверждено.
- `pnpm e2e` не запускался (нужен локальный Supabase + Docker, `PLAYBOOK.md` §8); `e2e/catalog-delete.spec.ts` использует `category-row`, `category-delete`, `aria-label` изображения — они не менялись.
- `admin-product-*`, `admin-products` и др. снимки после правки фикстуры («Сезонное» архивная) не перегонялись: категория архивная теперь и в выпадающих списках админки; влияние на их снимки не оценивал. Витрина по хешам не изменилась.
- Снимки 390 и `admin-hub-new-shop` не открывал, только метрики.
- Фокус-порядок и нижняя панель на «Категориях» (зазор ≥ 0 после прокрутки) смотрел по снимку `-360` (последняя строка выше панели) и метрике оболочки `bottomNavGap`, отдельной проверки Tab мышью/клавишей в браузере нет (порядок DOM не менялся).

## Отклонения от задачи и принятые решения
1. **Переключатель «Видна» остаётся 32×18.** Это общий `components/ui/switch.tsx`, им пользуется и витрина; увеличить его до 44×44 значит либо раздуть трек (подвинется внешний вид всех переключателей), либо менять общий компонент (запрещено границами). В строке я сделал целью нажатия подпись-`label` (`max-lg:min-h-11`, клик по «Видна» переключает) и проверяю её высоту в `prepare`. Метрика харнесса считает саму кнопку `Switch`, поэтому 4 цели остаются. Решение за управляющим: принять так, добавить общий вариант «touch» у `Switch` отдельной задачей или считать цель по `label`.
2. **Команда харнесса без `--viewport`.** Задача предписывала `--viewport` и отдельно без него; в реестре у хаба `alsoViewport: true`, поэтому один прогон без флага даёт и `fullPage`, и `-vp` (для хаба — на всех четырёх ширинах, не только 360/1280); для «Категорий» `-vp` не нужен.
3. **Состояния «Категорий»:** архивная и «без изображения» — «Сезонное» (фикстура); длинное название — вводом в `prepare` (не фикстурой, чтобы не менять витрину). Строка с одновременно архивной+длинной не снималась.
4. **Статус «Подключён @demo_shop_bot» на 360** переносится посреди слова («…@demo_shop_bo/t») внутри чипа: не обрезан, как требует задача, но выглядит неаккуратно. `StatusChip` вне границ задачи; предлагаю отдельной мелкой правкой (`break-all` → перенос по «@» либо короткий статус).
5. Метрику харнесса не менял; вместо этого — проверка внутри `prepare` сценария (падает при нарушении).
6. В тесте хаба проверены классы, не вычисленная раскладка (в jsdom CSS не считается); геометрию подтверждают снимки и `scrollWidth`.

## Вопросы и блокеры к владельцу или управляющему
- Решить по п. 1 (`Switch` 32×18): принять через `label` или завести задачу на touch-вариант общего компонента.

## Состояние рабочего дерева
`git status --short` (без файлов `agent-bridge/reports|reviews|tasks`, у них прежний состав плюс этот отчёт):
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
 M e2e/demo-lifecycle.spec.ts
 M e2e/order-flow.spec.ts
 M e2e/owner-branding.spec.ts
 M e2e/telegram-channel.spec.ts
 M package.json
 M src/domain/query-keys.test.ts
 M src/domain/query-keys.ts
 M src/features/admin/AdminRoutes.tsx
 M src/features/admin/AdminShopLayout.test.tsx
 M src/features/admin/AdminShopLayout.tsx
 M src/features/admin/api.ts
 M src/features/admin/pages/CategoriesPage.tsx
 D src/features/admin/pages/DashboardPage.tsx
 M src/features/admin/pages/SettingsPage.tsx
 M src/styles/index.css
?? 3
?? agent-bridge/PROGRESS.md
?? agent-bridge/UI-BRIEF.md
?? agent-bridge/archive/
?? agent-bridge/design/
?? agent-bridge/reports/shots/
?? prompt1.md
?? prompt2.md
?? prompt3.md
?? promptresearch.md
?? scripts/ui-shots/
?? src/components/ui/sheet.tsx
?? src/components/ui/tooltip.tsx
?? src/domain/plural.test.ts
?? src/domain/plural.ts
?? src/features/admin/design-form.test.ts
?? src/features/admin/design-form.ts
?? src/features/admin/form-utils.test.ts
?? src/features/admin/form-utils.ts
?? src/features/admin/fulfillment-form.test.ts
?? src/features/admin/fulfillment-form.ts
?? src/features/admin/hub/
?? src/features/admin/pages/FulfillmentPage.test.tsx
?? src/features/admin/pages/FulfillmentPage.tsx
?? src/features/admin/pages/HubPage.test.tsx
?? src/features/admin/pages/HubPage.tsx
?? src/features/admin/pages/SettingsPage.test.tsx
?? src/features/admin/pages/StorePage.test.tsx
?? src/features/admin/pages/StorePage.tsx
?? src/features/admin/save-bar/
?? src/features/admin/shell/
?? src/features/admin/store-form.test.ts
?? src/features/admin/store-form.ts
?? src/test/admin-settings-kit.tsx
```
Ничего не закоммичено и не отправлено. На VPS не заходил; чек-лист `CLAUDE.md` §3 к этой задаче не применим (локальный код и харнесс с подменённой сетью, без БД, Docker, портов, конфигурации и deploy).

## Предложение следующего шага
(решает управляющий) Закрыть вопрос с `Switch` (п. 1) и мелкий перенос статуса бота (п. 4), затем UX-2 (товары, 0019–0021).

<!-- END -->
