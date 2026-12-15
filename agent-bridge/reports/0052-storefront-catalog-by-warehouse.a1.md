---
task: "0052"
attempt: 1
result: done
created: 2026-12-10
---

# Отчёт по задаче 0052, попытка 1

## Итог одной строкой
Каталог, страница товара и быстрое добавление показывают наличие **выбранного склада** (статус варианта подменяется статусом склада в `api.ts`); без склада запрос, ключи и разметка прежние. Новый запрос проверен на настоящем PostgREST CI-стека (17/17), `pnpm check` зелёный (2500 → 2555 тестов), мутации (а)–(е) убиты, рабочий VPS не менялся. Одна оговорка: допуск шума сверки с `shots/0051` выполнен не на всех экранах склада (см. «Отклонения»).

## Что сделано
- **Код (решения 1–6).**
  - `api.ts`: `fetchProductsPage(shopId, params, page, warehouseId = null)` и `fetchProduct(shopId, productId, warehouseId = null)`. Со складом список строится как `in_stock:product_variants!inner(id, variant_warehouse_stock!inner(stock_status))` плюс фильтры `in_stock.is_active`, `in_stock.variant_warehouse_stock.warehouse_id`, `neq … 'out_of_stock'`. У вариантов товара — встраивание без `!inner` `wstock:variant_warehouse_stock(warehouse_id, stock_status)` с фильтром `product_variants.wstock.warehouse_id`.
  - `toDetail(row, warehouseId)`: статус варианта = статус строки своего склада; нет строки или значение не прошло `isStockStatus` → `out_of_stock`. Поле `wstock` в результат не попадает, форма `Variant` прежняя.
  - Без склада строки `select` и цепочка фильтров прежние (`PRODUCT_COLUMNS`/`LIST_COLUMNS` стали функциями от `warehouseId`; при `null` дают ту же строку).
  - `query-keys.ts`: `products(shopId, params, warehouseId?)` и `product(shopId, productId, warehouseId?)`; склад добавляется последним элементом **только если задан**.
  - `hooks.ts`: `useProducts` и `useProduct` берут `warehouseId` из `useStorefrontWarehouse()`. Подписи хуков не менялись, `placeholderData` не добавлялся.
  - `WarehouseSwitcher.tsx`: после закрытия листа с **другим** выбранным складом — `window.scrollTo({ top: 0 })` (без анимации при `prefers-reduced-motion`). Тот же склад — ничего.
  - `warehouses/empty-text.ts` (новый): `emptyAtWarehouseText(name, inCategory)`, название обрезается до 60 знаков с «…». `HomePage.tsx`: только подстановка описания, когда `warehouse && canSwitch` и нет поиска.
- **Способ для интеграционного теста (часть A).** Новая подпись с клиентом не понадобилась. Интеграционные тесты подменяют `@/lib/supabase` через `vi.mock` (как `storefront-public-access.test.ts`), и новый тест вызывает **те же** `fetchProductsPage`/`fetchProduct` с клиентом `anon()`. Копии строки запроса в тесте нет.
- **Харнесс.**
  - `postgrest.ts` понимает вложенные встраивания и фильтры по пути `псевдоним.связь.столбец` (внутренний `!inner` отсекает родителя, необязательное встраивание фильтрует только вложенные строки).
  - `fixtures.ts`: `warehouseStock: 'differs' | 'none'`; без ключа на каждом складе всё в наличии, как раньше.
  - Новые экраны — в `storefront-catalog-screens.ts`, регистрация — в `screens.ts`. Тест `postgrest.nested.test.ts` проверяет подмену.
- **Константы «до».** Строки `select` и цепочки фильтров без склада сняты до правок и лежат константами в `api.catalog-warehouse.test.ts`; тест сравнивает с ними и список, и товар.

## Изменённые файлы
- `src/features/storefront/api.ts`, `hooks.ts`, `src/domain/query-keys.ts` — решения 1–4.
- `src/features/storefront/warehouses/WarehouseSwitcher.tsx` — прокрутка (решение 5).
- `src/features/storefront/warehouses/empty-text.ts` (+ `empty-text.test.ts`) — новые.
- `src/features/storefront/pages/HomePage.tsx` — подстановка описания пустого каталога.
- Новые тесты: `src/features/storefront/api.catalog-warehouse.test.ts`, `hooks.warehouse.test.tsx`, `pages/HomePage.warehouse-empty.test.tsx`, `warehouses/WarehouseSwitcher.scroll.test.tsx`, `src/domain/query-keys.warehouse.test.ts`.
- `tests/integration/storefront-warehouse-catalog.test.ts` — новый (настоящий PostgREST).
- `scripts/ui-shots/`: `postgrest.ts`, `fixtures.ts`, `screens.ts`, `storefront-catalog-screens.ts`, `postgrest.nested.test.ts`.
- `agent-bridge/reports/shots/0052/` — 72 снимка и `_summary.json`.
- Не тронуты: `ProductCard*`, `CatalogGrid`, `QuickAddSheet`, `ProductPage`, `CartPage`, `ProfilePage`, `src/features/cart/**`, админка, `supabase/`, `infra/`, `package.json`.

## Проверки (только реально выполненные)
| Команда | Результат |
| --- | --- |
| Узко: `pnpm test` на `api.catalog-warehouse`, `query-keys(.warehouse)`, `warehouses`, `hooks.warehouse`, `HomePage.warehouse-empty` | 11 файлов, 99 тестов прошли |
| Шире: `pnpm test src/features/storefront src/features/admin/preview src/domain` | 44 файла, 595 тестов прошли |
| `pnpm test scripts/ui-shots/postgrest.nested.test.ts postgrest.test.ts mock.test.ts` | 3 файла, 89 тестов прошли |
| **`pnpm check`, один раз в конце** (lint + typecheck + `vitest run` + `check:tenant-names`) | 0 ошибок; **139 файлов, 2555 тестов прошли**. Было 2500 (по задаче), стало **2555** (+55). Tenant-names: 26 строк проверено в 221 файле. В выводе jsdom печатает «Not implemented: Window's scrollTo() method» — шум тестов, где переключатель срабатывает без шпиона; на результат не влияет |
| **CI-стек, часть C**, run1: `tests/integration/storefront-warehouse-catalog.test.ts` (лог `logs/ci-0052-run1.log` на VPS) | **17/17 прошли** на настоящем PostgREST |
| CI, run2: новый файл + `storefront-public-access`, `security/stock-status`, `discounts`, `demo-profile` (`ci-0052-run2.log`) | **5 файлов, 54 теста прошли** |
| CI, run3 (`ci-0052-run3.log`): мутация (а), мутированный `api.ts` синхронизирован в `ci-src` | 4 из 17 тестов нового файла упали; затем `ci-src` пересинхронизирован: LF-SHA-256 `ci-src/api.ts` (`13c7a4982a7d78a2`) = локальному |
| `ci-sync-src.sh` → `ci-stack.sh up` (один раз) → узкие прогоны → `ci-stack.sh stop` | контейнеры `vpslocalappshablon-ci-*` остановлены (`Exited`), watchdog остановлен, процессов `vitest` нет, временные скрипты в `incoming/` удалены |
| VPS read-only **до** и **после** | `shops=3`, `platform_admins=1`, `auth.users=10`, `ledger=23` (последняя `20261202090000`), `warehouse_tables=0`, хеш функции `checkout` (LF) `bce4ad71a3971778` — **равны**; `www/current` тот же; 10 рабочих контейнеров `Up 13 дней` (functions `Up 3 дня`), healthy |
| SHA-256 `src/features/storefront/**` + `src/features/cart/**`: снимок до правок (71 файл) против текущего | изменились ровно 4: `api.ts`, `hooks.ts`, `pages/HomePage.tsx`, `warehouses/WarehouseSwitcher.tsx`; новых 6 (`api.catalog-warehouse.test.ts`, `hooks.warehouse.test.tsx`, `pages/HomePage.warehouse-empty.test.tsx`, `warehouses/empty-text.ts`, `empty-text.test.ts`, `WarehouseSwitcher.scroll.test.tsx`); исчезнувших 0; `ProductCard*`, `CatalogGrid`, `QuickAddSheet`, `ProductPage`, `CartPage`, `ProfilePage`, `src/features/cart/**` равны |
| `pnpm ui:shots --task 0052 --screens <7 экранов> --widths 360,390,768,1280 --theme both --viewport` | 72 снимка: ok 72, withFindings 0, прокрутка вбок 0, `console.error` 0, ошибок страницы 0, неподменённых запросов 0, внешних 0, больше 400 КБ — 0 (максимум 315 535 Б) |
| Сверка 0051: повторная съёмка 15 экранов 0051 (`--task 9952`, 232 файла), пиксельное сравнение с `shots/0051` | из 168 файлов 0051 **142 побайтно равны**, 26 различаются. **`storefront-home`, `storefront-product`, `storefront-cart` — все равны.** Различия только в `storefront-home-warehouse-sheet` (8 файлов), `storefront-product-warehouse` (2) и `storefront-warehouse-choose*` (16), см. «Отклонения». 64 файла без пары в 0051 — `-vp`-варианты, которых там не было |
| Проверка шума: две съёмки одного и того же кода (`9953`, `9954`: 5 экранов склада × 4 ширины × 2 темы + `-vp`) сравнены между собой | 21 из 72 файлов различаются между собой (до 141 пикселя, до 17/255; лист «Склад» и светлая тема) — тот же порядок, что и расхождения с 0051 |
| Временные каталоги `shots/9952`, `9953`, `9954` и `scratch0052-*` | удалены, в `shots/` и в корне репозитория их нет |

### Мутации (а)–(е)
Прогон: `api.catalog-warehouse`, `hooks.warehouse`, `query-keys.warehouse`, `WarehouseSwitcher.scroll`. Файл возвращался из копии; SHA-256 до = после.

| № | Мутация | Результат | SHA (начало) до → после |
| --- | --- | --- | --- |
| а | список не фильтруется по складу | локально 2 из 27 упали; **на CI 4 из 17 упали** | `api.ts` `031DB534` → тот же (восстановлен) |
| б | статус варианта берётся из итога `product_variants.stock_status` | 10 тестов упали | `031DB534` → `031DB534` |
| в | ключ кеша без склада | 3 теста упали | `query-keys.ts` `E05D61AA` → `E05D61AA` |
| г | «нет строки» трактуется как `in_stock` | 8 тестов упали | `api.ts` `031DB534` → `031DB534` |
| д | встраивание склада и при `warehouseId = null` | 4 теста упали | `031DB534` → `031DB534` |
| е | прокрутка при смене склада не сбрасывается | 2 теста упали | `WarehouseSwitcher.tsx` `9C1AF945` → `9C1AF945` |

## Критерии приёмки
- [x] `pnpm check` без ошибок; было 2500, стало 2555 — строка `pnpm check`.
- [x] Без склада запрос списка и товара прежние (константы «до» в тесте), ключи прежние, существующие тесты ключей и `BuilderPreviewPage` без правок; экраны `storefront-home/product/cart` побайтно равны `shots/0051` (все 24 варианта).
- [x] Со складом: список — товары с остатком **этого склада**, у вариантов статус этого склада, нет строки = «Нет в наличии»; смена склада — новый ключ, старый каталог не показывается (мутации б, в, г; тест хука).
- [x] Настоящий PostgREST (CI): 17/17 новых и 54 теста регрессии зелёные. Покрыто: склад 1 и склад 2, постраничность (страницы по `PAGE_SIZE`, без повторов и потерь), статусы вариантов, категория и поиск, **отключённый** и **чужой** склады → пустой список без ошибки, числа остатка в ответах нет, колонки запроса ровно выданные грантом, магазин без опции работает как раньше.
- [x] Страница товара и быстрое добавление показывают статусы выбранного склада: `product-warehouse-out` и `-quickadd` открыты глазами.
- [x] Пустой склад: текст с названием склада (`-empty`, `-category-empty`, открыты); смена склада сбрасывает прокрутку: числа в `prepare` («было 309 px и 6 карточек, стало 0 px и 3 карточки») и тест `WarehouseSwitcher.scroll`.
- [x] Мутации (а)–(е) роняют тесты, откат по SHA равен.
- [x] SHA витрины и корзины: изменились только `api.ts`, `hooks.ts`, `HomePage.tsx`, `WarehouseSwitcher.tsx` (+ тесты и новые файлы).
- [x] Рабочая БД и функции на VPS не менялись: read-only до/после равны, хеш `checkout` прежний.
- [x] Открыты глазами: `-catalog` 390, `-empty` 360, `-category-empty` 390, `product-warehouse-out` 360, `-quickadd` 390-vp, `-switched` 390; остальные — числами.
- [ ] Допуск шума сверки «не изменилось» (≤ 40 пикселей, ≤ 3/255) выполнен **не для всех** экранов склада из 0051: лист «Склад» и светлая тема выходят за него, при этом два прогона одного и того же кода различаются так же (подробно в «Отклонениях»). Побайтное равенство доказано для всех экранов `home`/`product`/`cart`.

## Скриншоты
Папка `agent-bridge/reports/shots/0052/`; имена `экран-ширина-тема[-vp].png` (`-vp` — снимок окна, а не всей страницы); ширины 360/390/768/1280, тёмная и светлая темы. Всего 72 файла.

| Файл (шаблон имени) | Экран · ширина · тема | Что видно |
| --- | --- | --- |
| `storefront-home-warehouse-catalog-390-dark.png` (+ остальные ширины, обе темы, `-vp`) | каталог на складе 2 «Склад на Заводской» · 390 · тёмная | кнопка склада над поиском, ровно три карточки (чай, кофе, мёд). Открыт |
| `storefront-home-warehouse-empty-360-dark-vp.png` | склад 3, без категории · 360 · тёмная, окно | «Сейчас нет товаров в наличии» и описание «На складе «Склад в центре» пока ничего нет. Выберите другой склад.»; без горизонтальной прокрутки. Кнопки склада в кадре окна нет (она выше): её наличие проверено числами в `prepare`. Открыт |
| `storefront-home-warehouse-category-empty-390-dark-vp.png` | склад 3 + категория «Чай» · 390 · тёмная, окно | «В категории «Чай» сейчас нет товаров в наличии», описание «На складе «Склад в центре» пока нет таких товаров. Выберите другой склад.», кнопка «Показать все товары». Открыт |
| `storefront-product-warehouse-out-360-dark.png` | товар есть на складе 1, но не на выбранном · 360 · тёмная | красная строка «Нет в наличии», вкус «Классический» зачёркнут, кнопка «Нет в наличии» приглушена. Открыт |
| `storefront-product-warehouse-low-390-dark.png` (+ другие) | статус «мало» выбранного склада | проверено числами и `_summary.json`, глазами не открывал |
| `storefront-home-warehouse-quickadd-390-dark-vp.png` | быстрое добавление · 390 · тёмная, окно | в листе один вариант «Жасмин» с пометкой «Осталось мало»; недоступных вариантов нет. Открыт |
| `storefront-home-warehouse-switched-390-dark.png` (+ `-vp`, другие ширины, обе темы) | после смены склада · 390 · тёмная | три карточки вместо шести; прокрутка 0 px. Открыт |

## Где ушло время
По `PROGRESS.md` (локальное время):
- чтение, константы «до», SHA «до», код и новые тесты — с 21:37; зелёные 99 тестов в 21:42;
- `ci-sync-src.sh` + `ci-stack.sh up` + run1 (с 21:47 до 21:55), run2 — до 22:00;
- харнесс (вложенные встраивания, фикстуры) шёл параллельно CI; съёмка 7 новых экранов × 4 ширины × 2 темы и 0051-экранов для сверки — 21:56–22:15, основной расход;
- мутации (а)–(е) с одним CI-прогоном — 22:00–22:03;
- `pnpm check` — 202 с на тесты; первый запуск прервал обрыв сессии, этот — повторный, полный;
- вывод первой сверки с 0051 потерялся при обрыве, поэтому в этом ходе я заново снял экраны 0051 и сравнил (`9952`), затем ещё двумя съёмками проверил шум (`9953`, `9954`): ~15 минут.

## Не проверено и ограничения
- e2e (Playwright) не запускались: задача их не требует.
- Клавиатура и скринридер вручную не проверялись; порядок Tab и роли не менялись, покрыто компонентными тестами.
- Глазами открыто 7 снимков (см. таблицу); остальные 65 — числами (`_summary.json`, `prepare`) и сравнением; `storefront-product-warehouse-low` глазами не открывал.
- **Живой PostgREST рабочего VPS:** таблицы склада там появятся только после R3 (`warehouse_tables=0`); новый путь проверен на CI-БД (ledger 25).
- Запасной путь «второй запрос по `variant_id in (…)`» не понадобился: вложенные встраивание и фильтры работают на настоящем PostgREST.
- Полный набор интеграционных тестов не гонялся (миграций и Edge нет, как сказано в задаче); гонялись новый файл и четыре старых.
- Побайтная сверка с `shots/0051` доказана не для всех экранов склада: см. «Отклонения».

## Отклонения от задачи и принятые решения
1. **Допуск шума сверки с `shots/0051` превышен на части экранов склада.**
   - `storefront-home`, `storefront-product`, `storefront-cart` — побайтно равны.
   - Различаются 26 файлов 0051: лист «Склад» (`storefront-home-warehouse-sheet`, 8 файлов, до 121 пикселя, до 17/255) и светлая тема у `storefront-product-warehouse` / `storefront-warehouse-choose*` (3–23 пикселя, до 5/255, узкие столбцы у границ карточек).
   - Правило задачи — ≤ 40 пикселей и ≤ 3/255, поэтому часть различий формально не вписывается. Два прогона того же самого кода между собой различаются так же (21 из 72 файлов, до 141 пикселя, до 17/255), а моя правка листа — только `scrollTo` после закрытия. Поэтому считаю причиной недетерминированную отрисовку границ и анимации листа, а не вёрстку (то же явление описано в отчётах 0028 и 0048). Это вывод по косвенным данным: причину в отрисовке я не исследовал. Если нужен формально чистый допуск, нужно либо правило для листа «Склад» и светлой темы, либо ожидание конца анимации в `prepare` — отдельной задачей.
2. **Кнопка склада на `-empty`-снимке окна не видна** (она выше окна 360×740): наличие кнопки и текста и отсутствие горизонтальной прокрутки проверены числами в `prepare`. Полностраничного снимка у `-empty` в папке нет, экран снимается как окно.
3. Других отклонений от решений 1–6 нет.

## Вопросы и блокеры к владельцу или управляющему
Нет. По допуску шума (п. 1 «Отклонений») решает управляющий.

## Состояние рабочего дерева
`git status --short` — строки задачи (в дереве много изменений предыдущих задач, они не показаны):
```
 M src/domain/query-keys.ts
 M src/features/storefront/api.ts
 M src/features/storefront/hooks.ts
 M src/features/storefront/pages/HomePage.tsx
?? src/domain/query-keys.warehouse.test.ts
?? src/features/storefront/api.catalog-warehouse.test.ts
?? src/features/storefront/hooks.warehouse.test.tsx
?? src/features/storefront/pages/HomePage.warehouse-empty.test.tsx
?? src/features/storefront/warehouses/        (каталог целиком не в Git: empty-text.ts, empty-text.test.ts, WarehouseSwitcher.scroll.test.tsx, правка WarehouseSwitcher.tsx)
?? tests/integration/storefront-warehouse-catalog.test.ts
?? scripts/ui-shots/                           (postgrest.ts, fixtures.ts, screens.ts, storefront-catalog-screens.ts, postgrest.nested.test.ts)
?? agent-bridge/reports/shots/0052/
?? agent-bridge/reports/0052-storefront-catalog-by-warehouse.a1.md
```
Ничего не закоммичено и не отправлено.

## Предложение следующего шага
Задача 0053: корзина и оформление по складу (`warehouseId` в `checkout`, окно «Сменить склад?», привязка корзины), затем выкатка R3 (миграции склада и Edge на рабочий VPS). Отдельно, по желанию: правило допуска шума для листа «Склад» и светлой темы либо ожидание конца анимации в `prepare`.
<!-- END -->
