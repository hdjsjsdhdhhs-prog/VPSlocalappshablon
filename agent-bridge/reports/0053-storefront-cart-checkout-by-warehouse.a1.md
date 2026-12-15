---
task: "0053"
attempt: 1
result: partial
created: 2026-12-11
---

# Отчёт по задаче 0053, попытка 1

`result: partial`: всё из «Что сделать» A–D выполнено и проверено, кроме одного — e2e-спека написана и проходит lint/typecheck, но по условию задачи **не запускалась** (нужны Docker и локальный Supabase). Других невыполненных критериев нет.

## Итог одной строкой
Корзина знает свой склад, смена склада с непустой корзиной идёт через окно «Сменить склад?» и согласование по статусам склада, оформление шлёт `warehouseId`, заказ и профиль показывают склад; без опции тело запроса, ключ, `localStorage` и экраны — прежние (23 из 24 снимков побайтно равны `shots/0051`, один отличается на 8 пикселей по 1/255).

## Что сделано
- **Привязка корзины** (решение 1): `src/features/cart/cart-warehouse.ts` — `tma-cart-warehouse:v1:<shopId>`, чтение и запись в `try/catch`. `CartLine`, ключ `tma-cart:v1:*`, `add/setQuantity/remove/clear` не менялись.
- **Одно правило согласования** (решение 2): `CartWarehouseSync.tsx` монтируется только в `ActiveGate` (`WarehouseGate.tsx`); таблица правил из задачи реализована построчно. Устаревший ответ отбрасывается, повторный запуск на то же состояние (в т. ч. `StrictMode`) не делается.
- **Согласование** (решение 3): чистая `fitCartToWarehouse` + `describeFit/describeFitFailure` в `warehouse-fit.ts`; `cartStore.fitToWarehouse(shopId, statuses, checkedVariantIds)` применяет результат к **текущим** строкам и только к тем, о которых спрашивали (строка, добавленная во время запроса, не затирается). Нет записи = `out_of_stock`; `low_stock` → не больше `LOW_STOCK_MAX`; `reconcile` не используется. `fetchWarehouseStatuses` в `warehouses/api.ts` просит ровно `variant_id, stock_status`.
- **Уведомление** (решение 4): `cart-notice.ts` (`useSyncExternalStore`, `useCartNotice`, `useCartFitting`), `Alert` с `role="status"` и «Понятно» (44 px) наверху `CartPage`; `warehouses/short-name.ts` — общая обрезка до 60 знаков, `empty-text.ts` только импортирует её.
- **Окно «Сменить склад?»** (решение 5): в `WarehouseSwitcher.tsx` — Radix Dialog без портала, тексты дословно, «Сменить» / «Остаться», крестика нет, фокус на «Остаться» при открытии и на кнопку склада при закрытии; без строк в корзине — поведение 0052 без окна; число строк берётся через `useContext(ShopContext)` (вне магазина — 0).
- **`CartPage`** (решение 6): строка склада (тот же `<WarehouseSwitcher />` при `canSwitch`, иначе статичная `MapPinIcon` + `Склад: …`), уведомление, `warehouseId` в теле только когда он не `null`, `checkoutKeyFor(…, warehouseId?)` — склад последним элементом отпечатка и только когда задан, кнопка оформления отключена на время согласования, «Заказ №… отправлен» + ` Склад: <название>, <адрес>.`.
- **Ошибки** (решение 7): `warehouse_required` → «Выберите склад.», `warehouse_unavailable` → «Склад больше недоступен. Выберите другой.»; `refreshWarehouses` → инвалидация `queryKeys.warehouses(shop.id)` и `queryKeys.shop(shop.slug)`; `resetIdempotencyKey: true`.
- **Профиль** (решение 8): `OrderDto.warehouse_id?/warehouse?`, `orderWarehouseLine(order, sep)` в `checkout-api.ts` (общий для корзины и профиля), строка склада в `OrderCard` (13 px, `line-clamp-2`, `title`).
- **Настоящий PostgREST** (часть C): `tests/integration/storefront-cart-warehouse.test.ts`, 10 тестов через ту же `fetchWarehouseStatuses`.
- **Харнесс** (часть D): `scripts/ui-shots/storefront-cart-screens.ts` (9 экранов), `fixtures.ts` (сценарии `checkout: 'placed' | 'gone' | 'gone-vanished'`, `myOrders: 'with-warehouse'`, `fitCartLines()`, ключи корзины), регистрация в `screens.ts`.
- **E2e-спека** (часть E): `e2e/warehouse-order-flow.spec.ts`, два сценария из задачи; `e2e/shops.ts` не менялся.

## Изменённые файлы
Только файлы из «Что менять» + новые. SHA-256 `src/features/storefront/**` и `src/features/cart/**` сняты до правок (`C:\Temp\sha0053-before.json`) и сверены после: **равны 68 файлов, изменены ровно 9, новые 18, удалённых 0.**
- Изменены (все из списка задачи): `cart/cart-store.ts` (только `fitToWarehouse`), `cart/checkout-api.ts`, `cart/checkout-errors.ts`, `storefront/pages/CartPage.tsx`, `pages/ProfilePage.tsx` (`OrderCard` + передача строки), `warehouses/WarehouseGate.tsx` (только монтирование `CartWarehouseSync`), `warehouses/WarehouseSwitcher.tsx` (окно), `warehouses/api.ts` (одна функция), `warehouses/empty-text.ts` (импорт общей обрезки).
- Равны (проверено SHA): `QuickAddSheet`, `ProductPage`, `ProductCard*`, `CatalogGrid`, `HomePage`, `storefront/api.ts`, `hooks.ts`, `useCart.ts`, `domain/*`, `WarehouseChoiceScreen`, `WarehouseOption`, `WarehouseRadioGroup`, **все существующие тесты** (ни один тест не менялся и не ослаблялся).
- Новые: `cart/{CartWarehouseSync.tsx, cart-notice.ts, cart-warehouse.ts, warehouse-fit.ts}` + тесты (`CartWarehouseSync.test.tsx`, `cart-notice.test.ts`, `cart-store.fit.test.ts`, `cart-warehouse.test.ts`, `checkout-api.test.ts`, `checkout-errors.warehouse.test.ts`, `warehouse-fit.test.ts`); `storefront/warehouses/{short-name.ts, short-name.test.ts, api.statuses.test.ts, WarehouseGate.cart.test.tsx, WarehouseSwitcher.confirm.test.tsx}`; `storefront/pages/{CartPage.warehouse.test.tsx, ProfilePage.warehouse.test.tsx}`.
- Вне `src/`: `tests/integration/storefront-cart-warehouse.test.ts`, `e2e/warehouse-order-flow.spec.ts`, `scripts/ui-shots/{storefront-cart-screens.ts (новый), fixtures.ts, screens.ts}`, `agent-bridge/reports/shots/0053/` (104 PNG + `_summary.json`).
- Не трогались (проверено по mtime файлов после 22:49 10.12): `supabase/`, `infra/`, `package.json`, админка, `theme/**`, `components/ui/*`, `src/styles/index.css`. Файлы `docs/technical-audit/*` (00:32–00:47) и `prompt1.md` (00:24) в этом интервале изменил **не я** (это было во время обрыва моей сессии); я их не открывал.

## Проверки (только реально выполненные)
| Команда | Результат |
| --- | --- |
| `pnpm check` (lint + typecheck + `vitest run` + tenant-names) | 0 ошибок; **152 файла, 2662 теста прошли** (было 2555 → +107); tenant-names: 226 файлов без названий тенантов. Первый заход упал только на `no-control-regex` в моём временном `scratch0053-mut.ts`; файл удалён, `pnpm check` повторён целиком и зелёный |
| `vitest run src/features/cart src/features/storefront` (до `check`, узко) | 29 файлов, 368 тестов — зелёные; затем узкие прогоны новых файлов: Sync 15, CartPage.warehouse 19, `warehouses/` 8 файлов / 74, Profile + api.statuses + Gate.cart + CartPage 4 файла / 32 — зелёные |
| `eslint e2e/warehouse-order-flow.spec.ts scripts/ui-shots/*.ts` и `pnpm typecheck` (`tsconfig.node.json` включает `e2e`) | чисто |
| CI-стек, прогон 1: `ci-stack.sh test tests/integration/storefront-cart-warehouse.test.ts` | 1 файл, **10 тестов прошли** (12,65 с), `logs/ci-0053-run1.log` |
| CI-стек, прогон 2: `storefront-cart-warehouse` + `storefront-warehouse-catalog` (0052) + `security/checkout-warehouse` (0043) | **3 файла, 36 тестов прошли** (17 + 9 + 10; 45,16 с), `logs/ci-0053-run2.log` |
| `ci-stack.sh stop` | `STOP EXIT 0`, процессов watchdog 0, контейнеры CI остановлены |
| Read-only SQL и хеш функции на VPS, до (20:13 UTC) и после (22:36 UTC) | `shops=3 platform_admins=1 auth.users=10 ledger=23`; хеш `checkout` на VPS `bce4ad71a3971778` — **без изменений**; контейнеры `vpslocalappshablon-*` (рабочие) те же, `Up 13 days` / `Up 3 days` |
| `pnpm ui:shots --task 0053 --screens <9 экранов> --widths 360,390,768,1280 --theme both` | 104 снимка, 0 замечаний (см. «Скриншоты») |
| Сверка «не изменилось»: `storefront-home/product/cart` (тёмная, 4 ширины, обычные и `-vp`) против `shots/0051` | 24 файла: **23 побайтно равны**, `storefront-cart-768-dark-vp` — 8 пикселей, максимум 1/255 (допуск ≤ 40 / ≤ 3) |
| Сверка экранов 0052 (7 экранов × 4 ширины × 2 темы = 72 файла) против `shots/0052` | **66 побайтно равны**; 6 с шумом: `empty-768/1280-dark-vp` 22 и 9 пикселей / 3/255; `quickadd-*-light-vp` 5, 10, 42, 95 пикселей / 9, 1, 17, 6 из 255 (допуск: ≤ 40 / ≤ 3 для остальных, ≤ 150 / ≤ 17 для листа и светлой) |
| Сверка экранов 0051 (12 экранов × 4 ширины, тёмная = 72 файла) против `shots/0051` | **69 побайтно равны**; 3 — лист «Склад» `-vp`: 4, 84, 87 пикселей / 1–2 из 255 |
| Мутации (а)–(ж), копия файла → правка → узкий прогон → откат | см. таблицу ниже; **все роняют тесты, SHA после отката равен SHA до** |

**Чек-лист `CLAUDE.md` §3 перед записью на VPS (CI-стек), письменно.** 1) Проект/каталог: `D:\VPSlocalappshablon` → на VPS `/opt/vpslocalappshablon`, только `ci-src/`, `ci-stack/`, `incoming/`, `logs/`. 2) Remote: `hdjsjsdhdhhs-prog/VPSlocalappshablon`. 3) Compose project: CI-стек `vpslocalappshablon-ci` (скрипты `ci-stack.sh up|test|stop`), рабочий `vpslocalappshablon` не трогался. 4) PostgreSQL endpoint: БД CI-стека (контейнер `supabase_db_vpslocalappshablon`, loopback), не рабочая `vpslocalappshablon-db`. 5) Изменится: только CI-БД (тесты создают и удаляют свои магазины); миграций нет. 6) Совпадений с оригиналом нет. 7) Старый ref не используется. 8) Production-ключей нет (ключи CI-стека). 9) Webhook Telegram не затрагивается. 10) Рабочие службы не затрагиваются — подтверждено read-only до/после (строка таблицы выше). Выполнено: `ci-sync-src.sh`, `ci-stack.sh up` (один раз), два `test`, `stop`; запрещённое (`reset`, `down`, `-v`, `prune`, `deploy-functions.sh`, `release.sh`, правки `.env`) не вызывалось.

### Мутации (а)–(ж)
| № | Мутация | Файл | SHA до → с мутацией (первые 16) | Результат | Откат |
| --- | --- | --- | --- | --- | --- |
| а | нет записи в ответе склада → строка остаётся (`in_stock` вместо `out_of_stock`) | `cart/warehouse-fit.ts` | `2bc18216…` → `083709ed…` | **9 упали** из 37 (`warehouse-fit`, `cart-store.fit`, `CartWarehouseSync`) | `2bc18216…` (равен) |
| б | `warehouseId` не попадает в тело | `cart/checkout-api.ts` | `daa7686e…` → `f7403de3…` | **2 упали** из 32 (`checkout-api`, `CartPage.warehouse`) | `daa7686e…` (равен) |
| в | отпечаток ключа без склада | `cart/checkout-api.ts` | `daa7686e…` → `c4a2dca2…` | **2 упали** из 32 | `daa7686e…` (равен) |
| г | `CartWarehouseSync` не согласует при несовпадении привязки | `cart/CartWarehouseSync.tsx` | `9b195619…` → `dc9771ce…` | **12 упали** из 19 (`CartWarehouseSync`, `WarehouseGate.cart`) | `9b195619…` (равен) |
| д | `select` сразу, минуя окно, при непустой корзине | `warehouses/WarehouseSwitcher.tsx` | `0ee9173f…` → `d51b04bc…` | **8 упали** из 11 (`WarehouseSwitcher.confirm`) | `0ee9173f…` (равен) |
| е1 | при выключенной опции в теле `warehouseId: null` | `cart/checkout-api.ts` | `daa7686e…` → `367cf065…` | **4 упали** из 32 (в т. ч. константа «до» побайтно) | `daa7686e…` (равен) |
| е2 | без активного склада пишется привязка в `localStorage` | `cart/CartWarehouseSync.tsx` | `9b195619…` → `7080b2d5…` | **4 упали** из 19 | `9b195619…` (равен) |
| ж | `warehouse_unavailable` не инвалидирует список складов | `pages/CartPage.tsx` | `7ca1b4a0…` → `92ad427c…` | **2 упали** из 19 (`warehouse_unavailable`, `warehouse_required`) | `7ca1b4a0…` (равен) |

Мутация (е) из задачи покрыта двумя вариантами (е1 — тело, е2 — привязка), потому что это два разных места кода. Монтирование `CartWarehouseSync` вне `ActiveGate` отдельно не мутировалось: его защищает тест `WarehouseGate.cart.test.tsx` «магазин БЕЗ опции: ни чтения, ни записи, ни запроса» — честно: именно эту мутацию я не прогонял.

### Константы «до» и ключи
Тест `checkout-api.test.ts` сравнивает тело оформления без склада с константой, снятой **до правок**, и ключ `checkoutKeyFor` на фиксированном входе с прежним значением; со складом ключ отличается и стабилен при повторе. `CartPage.warehouse.test.tsx` — то же для страницы (тело без ключа `warehouseId`, прежний текст «Заказ №… отправлен» дословно). На снимке `storefront-cart-warehouse-off` (магазин без опции, оформление «из Telegram») в теле ровно ключи `comment, currency, expectedTotalMinor, fulfillment, idempotencyKey, items, shopSlug`, в `localStorage` нет `tma-cart-warehouse*` и `tma-warehouse*`, запросов к `shop_warehouses` и `variant_warehouse_stock` — 0.

## Критерии приёмки
- [x] `pnpm check` без ошибок; было 2555 → стало 2662 теста (строка 1 таблицы).
- [x] Без склада: тело и ключ побайтно прежние (тесты с константами «до», мутации б/в/е1); `localStorage` без новых ключей и запросов к `variant_warehouse_stock` нет (экран `-off`, мутация е2); `storefront-home/product/cart` без опции равны `shots/0051` (23/24 побайтно, 1 — 8 пикселей по 1/255).
- [x] Со складом: тело содержит `warehouseId` (экраны `-placed`, `-gone`: `warehouseId = склад 2` проверено по перехваченному запросу); кнопка оформления отключена на время согласования (тест `CartPage.warehouse`, `useCartFitting`); заказ и профиль показывают склад из ответа (`-placed`, `storefront-profile-warehouse`).
- [x] Согласование: правила п. 2 — по строкам таблицы тестами `CartWarehouseSync` (15 тестов); `in_stock` не уменьшается, `low_stock` ограничивается `LOW_STOCK_MAX`, нет записи убирается (мутация а); устаревший ответ, сбой запроса, строка, добавленная во время запроса, `StrictMode` — отдельные тесты.
- [x] Окно «Сменить склад?»: тексты дословно (проверено в браузере харнессом на 4 ширинах × 2 темы: заголовок, описание, `role="dialog"`, `aria-labelledby/describedby`, кнопки `Сменить|Остаться` по 44 px, поля 16/16 на 360 и 390, фокус на «Остаться», склад не сменился до подтверждения); «Остаться»/Esc/«Сменить» (ровно один `select` и один `scrollTo({top:0})`), пустая корзина и тот же склад — компонентными тестами `WarehouseSwitcher.confirm`; мутация д.
- [x] На настоящем PostgREST (CI-стек) все проверки части C зелёные: 10 тестов, 3 файла / 36 тестов в прогоне 2; отключённый, чужой и неизвестный склады → `{}` без ошибки; пустой список вариантов — запроса нет (`from` не вызван); 60 вариантов — один запрос; ответ без `quantity` (`select … quantity` → `permission denied`); вариант неопубликованного товара, неактивный вариант и чужой магазин в ответе отсутствуют.
- [x] `warehouse_required`/`warehouse_unavailable`: тексты дословно, ключ идемпотентности сброшен, два ключа кеша инвалидированы (тесты `CartPage.warehouse` и `checkout-errors.warehouse`; мутация ж); остальные коды и тексты — существующие тесты без правок.
- [x] Мутации (а)–(ж) роняют тесты, откат по SHA-256 (таблица выше); оговорка про монтирование вне `ActiveGate` — выше.
- [x] SHA-256 `src/features/storefront/**` и `src/features/cart/**` до/после: изменены только файлы «Что менять»; `QuickAddSheet`, `ProductPage`, `ProductCard*`, `CatalogGrid`, `HomePage`, `api.ts`, `hooks.ts`, `useCart.ts` равны. Границы не нарушены (mtime-обход, см. выше).
- [x] Рабочая БД и функции на VPS не менялись: read-only до/после (`shops=3`, `platform_admins=1`, `auth.users=10`, ledger=23, хеш `checkout` `bce4ad71a3971778`).
- [x] Открыты глазами и описаны: `-cart-warehouse` 390, `-cart-warehouse-confirm` 360-vp (и 390-vp), `-cart-warehouse-fitted` 390 (и 1280 светлая), `-cart-warehouse-gone` 360 (и 390), `-cart-warehouse-placed` 390, `-profile-warehouse` 390, а также `-gone-choice` 390; остальные — только числами и `_summary.json` (честно: не смотрены).
- [ ] E2e-спека **написана** и проходит `eslint` и `tsc` (`tsconfig.node.json`), но **не запускалась** (так и должно было быть по задаче); запуск — в очередь владельца (нужны Docker и локальный Supabase).

## Скриншоты
`agent-bridge/reports/shots/0053/`, 104 файла, имена `экран-ширина-тема[-vp].png` (тема в имени; ширины 360/390/768/1280; тёмная и светлая). `_summary.json`: **снимков 104, замечаний 0, прокруток вбок 0, `console.error` 0, `pageErrors` 0, неподменённых запросов 0, внешних 0, больше 400 КБ — 0** (максимум около 230 КБ).

| Экран (файлы `<экран>-<ширина>-<тема>[-vp].png`) | Что видно |
| --- | --- |
| `storefront-cart-warehouse` (+ `-vp`) | Корзина при выбранном «Склад на Заводской»: над позициями кнопка склада 44 px с `CaretDown`, уведомления нет; привязка = склад 2, запросов наличия 0 (проверено в `prepare`) |
| `storefront-cart-warehouse-single` (+ `-vp`) | Один активный склад: статичная строка «Склад: Основной склад» с булавкой, без стрелки и не нажимается |
| `storefront-cart-warehouse-confirm-…-vp` | Окно «Сменить склад?» по центру поверх корзины: заголовок, пояснение с «Склад на Заводской», «Сменить» и «Остаться» по 44 px; 360 — окно 328×254, поля 16/16; 768/1280 — 384 px по центру |
| `storefront-cart-warehouse-fitted` (+ `-vp`) | После «Сменить»: было 3 позиции, стало 2 («Белая чашка» убрана, «Жасмин» 3 → 2, «Арабика» без изменений); уведомление «…убрано позиций — 1, уменьшено — 1. Проверьте корзину.» и «Понятно» наверху, итог 1 870 ₽ |
| `storefront-cart-warehouse-gone-…-vp` | После отказа 409: красное «Склад больше недоступен. Выберите другой.» над блоком «Получение заказа», выбран «Самовывоз» |
| `storefront-cart-warehouse-gone-choice` (+ `-vp`) | После отказа склад 2 исчез из списка: вместо корзины экран «Выберите склад» с двумя складами (склада 2 нет), без нижней панели |
| `storefront-cart-warehouse-placed` | «Заказ №1051 отправлен», в описании «…Склад: Склад на Заводской, ул. Заводская, 14.» |
| `storefront-cart-warehouse-off` | Магазин без опции: «Заказ №1051 отправлен» прежним текстом, без строки склада |
| `storefront-profile-warehouse` | Профиль: заказ №1051 со строкой «Склад: Склад на Заводской · ул. Заводская, 14» под способом получения, заказ №1050 без склада — без строки |

Полные страницы (без `-vp`) рисуют плавающую нижнюю панель посреди кадра — известная особенность `fullPage` (`PLAYBOOK.md` §8); настоящий вид окон и ошибок — на `-vp`.

## Где ушло время
Сессия прервалась после запуска CI (≈ 23:17); работу продолжил в новой сессии около 01:30 (сверка состояния VPS и логов 5 мин — CI был поднят, прогон 1 зелёный, дубль записей не делал).
- Код и компонентные тесты (первая часть сессии): ≈ 18 мин (22:51 → 23:09); CI up + прогон 1: ≈ 4 мин.
- Прогон 2 на CI (3 файла): 45 с; `stop`: 1 мин.
- Харнесс: экраны, фикстуры, отладка (в т. ч. `signature` в `initData` — без него SDK не видит Telegram): ≈ 35 мин; полный снимок 104 PNG: ≈ 5 мин.
- Сверка с 0051/0052 (перекраска 168 снимков + сравнение): ≈ 25 мин.
- Мутации: ≈ 8 мин на прогон; `pnpm check`: ≈ 4 мин (205 с vitest).

## Не проверено и ограничения
- **E2e-спека не запускалась** (нужны Docker и локальный Supabase): корректность её селекторов (`warehouse-choice`, `warehouse-continue`, кнопка «Каталог» нижней панели, выбор варианта на странице товара) проверена только чтением кода и `eslint`/`tsc`. Первая попытка запуска может потребовать правки селекторов.
- Фокус при закрытии окна «Сменить склад?» (возврат на кнопку склада) проверен компонентными тестами в jsdom; в настоящем браузере я проверил только фокус при открытии («Остаться»). Клавиатурный обход Tab и скринридер не проверялись.
- Мутация «`CartWarehouseSync` смонтирован и для магазина без опции» не прогонялась (см. выше).
- Рабочий PostgREST VPS не проверялся: таблицы склада там появятся только с R3 (0054). Настоящая проверка — на CI-стеке.
- Цели нажатия: у **существующих** элементов корзины остаются меньше 44 px («Очистить» 32, ссылка на товар 40, «Удалить» 36, часть кнопок оформления) — они были такими до задачи и в её границах не менялись (и тот же список у `storefront-cart` 0051). Новые элементы (кнопка склада, «Понятно», кнопки окна) — 44 px. Предложение: отдельная мелкая задача на цели нажатия корзины.
- Снимки сняты на Chromium харнесса с подменёнными данными; настоящий Telegram-клиент не использовался.

## Отклонения от задачи и принятые решения
- Метод `cartStore.fitToWarehouse` принимает третьим аргументом `checkedVariantIds` (не только `shopId, statuses`): без него «строка, добавленная во время запроса» была бы согласована по статусу, о котором сервер не спрашивали. Это уточнение п. 3 («новые строки не затираются»); отдельный тест `cart-store.fit.test.ts`.
- Сверх списка экранов добавлены три: `-cart-warehouse-single` (статичная строка), `-cart-warehouse-gone-choice` (после отказа — экран выбора; сценарий `checkout: 'gone-vanished'` отключает склад 2 в данных при ответе 409) и `-cart-warehouse-off` (проверка «без опции» на оформлении). Первое и второе предписаны задачей по смыслу («два кадра»), третье — моя проверка критерия «без склада тело прежнее».
- Оформление «из Telegram» в харнессе: страница открывается с `#tgWebAppData=…&signature=…`, подпись фиктивна (проверку делает подменённый сервер). В приложении ничего для этого не менялось.
- Мутация (е) разбита на е1 и е2 (два места кода).
- `pnpm check` запущен дважды: первый заход упал только на lint моего временного файла (удалён), итоговый — зелёный; других запусков `pnpm check` не было.
- Удалён пустой (0 байт) файл `w.id` в корне — мой случайный артефакт перенаправления; остальные посторонние файлы в корне (`0`, `3`, `[]`, `Microsoft/`, `prompt*.md`) не мои и не тронуты.

## Вопросы и блокеры к владельцу или управляющему
- Нет блокеров. Для приёмки нужен запуск `e2e/warehouse-order-flow.spec.ts` на машине с Docker (очередь владельца, см. «Не проверено»).

## Состояние рабочего дерева
`git status --short` (строки этой задачи; остальные `M`/`??` — состояние этапов 1–2 и других задач, они были до меня и в `src/features/admin`, `supabase/`, `infra/`, `agent-bridge/` я их не менял):
```
 M src/features/cart/cart-store.ts
 M src/features/cart/checkout-api.ts
 M src/features/cart/checkout-errors.ts
 M src/features/storefront/pages/CartPage.tsx
 M src/features/storefront/pages/ProfilePage.tsx
?? agent-bridge/reports/shots/0053/
?? e2e/warehouse-order-flow.spec.ts
?? scripts/ui-shots/                     (storefront-cart-screens.ts, fixtures.ts, screens.ts — этой задачи)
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
?? src/features/storefront/pages/CartPage.warehouse.test.tsx
?? src/features/storefront/pages/ProfilePage.warehouse.test.tsx
?? src/features/storefront/warehouses/        (в т. ч. новые: short-name.ts(+test), api.statuses.test.ts, WarehouseGate.cart.test.tsx, WarehouseSwitcher.confirm.test.tsx; изменены WarehouseGate/Switcher/api/empty-text — каталог целиком не отслеживался Git ещё с 0051)
?? tests/integration/storefront-cart-warehouse.test.ts
```
Ничего не закоммичено и не отправлено. Временные `scratch0053-*`, `shots/9951–9953` удалены.

## Предложение следующего шага
0054 — выкатка R3 (SQL склада, Edge `checkout`, фронтенд) по `PLAYBOOK.md`; до неё владельцу — запуск `e2e/warehouse-order-flow.spec.ts` локально. Отдельной мелкой задачей — цели нажатия существующей корзины (< 44 px: «Очистить», ссылка на товар, «Удалить»).
<!-- END -->
