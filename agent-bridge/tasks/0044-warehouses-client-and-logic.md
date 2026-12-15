---
id: "0044"
title: UX-3 — клиентский слой складов и чистая логика (интерфейс не меняется)
created: 2026-12-09
owner_approval: none
---

# Задача 0044: типы и чистая логика складов, клиент серверных функций, ключи кеша

## Цель
Цель UX-3 (`agent-bridge/GOALS.md`). Серверная часть готова и проверена (0041–0043). Прежде чем рисовать экраны (0045–0049), нужен **проверяемый без браузера** слой: типы и разбор данных складов, правила форм и сообщений об ошибках, арифметика остатков и переносов, клиент RPC и ключи кеша, а также чистая логика выбора склада на витрине. **Интерфейс не меняется ни на пиксель**; в задаче нет VPS и нет выкатки.

## Контекст (прочитай сам)
- Проект: `agent-bridge/design/03-warehouses.md` — §2 (функции и коды ошибок, таблица), §3 (включение/выключение), §7 (тексты, состав экранов админки), §8 (витрина: состояние выбора, правила). Макеты: `agent-bridge/design/mockups/warehouses-*.png`, `storefront-warehouse-390.png`.
- Реальные сигнатуры и ответы функций: `supabase/migrations/20261208090000_warehouses_core.sql` (какой JSON возвращает каждая `admin_*`, какие коды ошибок и `detail` — **читай тела, не пересказ из дизайна**), `20261208090100_warehouses_orders.sql` (`order_to_json`: ключи `warehouse_id`, `warehouse` — только у заказов со складом). Типы БД уже обновлены: `src/lib/database.types.ts` (таблицы `shop_warehouses`, `variant_warehouse_stock`, функции `admin_*warehouse*`).
- Отчёты: `agent-bridge/reports/0041-warehouses-sql-core.a1.md`, `…/0042-…a1.md`, `…/0043-…a1.md`.
- Образцы стиля (повторять, не изобретать): `src/features/admin/products-view.ts` (+ `.test.ts`) — чистые функции с юнит-тестами; `src/features/admin/api.ts` — `check()`, `CatalogDeleteError`/`deleteRpc` (ошибки RPC как класс с `code` и `details`), `fetchVariantStock`; `src/domain/query-keys.ts` (+ тест изоляции ключей по магазинам); `src/domain/plural.ts`; `src/features/admin/hub/` (статусы плиток — чистые функции); `src/features/cart/cart-store.ts` (ключ состояния по `slug`).
- Права: все функции склада — участники магазина (`is_shop_member`: владелец и менеджер); клиент ничего не проверяет сам, сервер — источник истины.

## Что сделать

### A. Домен: `src/domain/warehouses.ts` (+ `.test.ts`)
Без импортов из `features/`.
1. Константы `WAREHOUSE_LIMIT = 5`, `WAREHOUSE_NAME_MAX = 60`, `WAREHOUSE_ADDRESS_MAX = 200`, `WAREHOUSE_DESCRIPTION_MAX = 200`, `STOCK_QUANTITY_MAX = 1_000_000` (значения — из SQL-проверок, сверь).
2. Типы и **терпимый** разбор (zod, не `strictObject`; неизвестные ключи игнорируются; кривая строка отбрасывается, а не валит список): `Warehouse` (`id, shopId, name, address, description, sortOrder, isActive`) для админки и для витрины (`PublicWarehouse` — то же без лишнего; витрина получит только публичные столбцы `id, shop_id, name, address, description, sort_order, is_active`), `parseWarehouseRows(rows)`; сортировка `sort_order, id`.
3. `activeWarehouses(list)`, `canAddWarehouse(list)` (всего, **с отключёнными**, < 5), `warehouseSummary(list)` → `{ total, active, disabled }`.
4. Снимок склада в заказе: `parseOrderWarehouse(order)` → `{ name, address } | null` из `orders.warehouse_snapshot` (jsonb; терпимо к `null`/мусору/отсутствию) — **не** из живого названия склада.
5. Выбор склада витрины (чистая логика, без React и без `localStorage` внутри функций — хранилище передаётся/возвращается значением): `warehouseStorageKey(slug)` = `tma-warehouse:<slug>`; `resolveWarehouseChoice({ enabled, warehouses, stored })` → один из: `{ kind: 'off' }` (опция выключена или активных складов 0), `{ kind: 'single', warehouseId }` (ровно один активный — выбор не нужен, id уходит в оформление), `{ kind: 'choose' }` (≥ 2 активных, сохранённого нет **или он недействителен/отключён**), `{ kind: 'chosen', warehouseId }` (сохранённый действителен); `shouldClearStoredChoice(…)` — когда сохранённое надо стереть. Тесты на все ветки и на мусор в хранилище.

### B. Правила форм и тексты: `src/features/admin/warehouses-form.ts` (+ `.test.ts`)
1. `validateWarehouseDraft({ name, address, description })` → ошибки по полям или `null`; нормализация (`trim`, пустое → `null`), счётчики символов (показывать при > 80 % лимита — функция `counterState(value, max)`).
2. `describeWarehouseError(code, details)` → дословные русские тексты: `warehouse_name_taken` → «Склад с таким названием уже есть.»; `warehouse_limit` → «Больше пяти складов нельзя.»; `last_active_warehouse` → «Нужен хотя бы один активный склад.»; `warehouse_in_use` → «Есть заказы с этого склада. Отключите его вместо удаления.»; `warehouse_has_stock` → «На складе есть остаток. Перенесите его на другой склад или отключите склад.»; `open_warehouse_orders` (с `count`) → «Есть открытые заказы со склада: N. Завершите или отмените их.» (склонение — `plural`, формулировку подбери по грамматике: «заказ/заказа/заказов»); `invalid_name`/`invalid_address`/`invalid_description`; `multi_warehouse_disabled`; `use_warehouses` → «При нескольких складах остатки меняются по складам.»; `invalid_transfer`, `insufficient_stock` (с `available`) → «На складе только N шт.»; `invalid_quantity`; `warehouse_not_found`/`variant_not_found`/`shop_not_found` → «Не найдено. Обновите страницу.»; неизвестный код → «Не удалось выполнить действие. Попробуйте ещё раз.». Тексты — коротко, по-русски, без ИИ-штампов (`unslop-ui`, если доступен).
3. Возможности действий (для кнопок и подсказок): `warehouseActions(warehouse, { totalQuantity, hasOrders?, isLastActive, list })` → `{ canDisable, canEnable, canDelete, deleteHint }`: удалить можно только **отключённый** склад без остатка (заказы сервер проверяет сам — клиент знает заказы только если ему их передали, иначе не обещает); подсказка «Склад с остатком или заказами удалить нельзя — отключите его.» (дословно из `design/03` §7.1); `moveWarehouse(ids, id, 'up'|'down')` → новый порядок (границы не двигает).
4. Тексты переключателя и окон (§3 `design/03`): константы `ENABLE_WAREHOUSES_DIALOG`, `DISABLE_WAREHOUSES_DIALOG` (заголовок, текст, подписи кнопок — дословно из §3), чтобы экран не придумывал их заново.
5. Статус плитки хаба: `warehouseTileStatus({ multi, total, active })` → `{ text, tone }`: выключено — «Доставка и самовывоз» (нейтральный); включено — «N склад/склада/складов» (активные; отключённые не считаются, нейтральный); данных нет/ошибка — «—». (Подключение к хабу — в 0045; здесь только функция и тест.)

### C. Остатки по складам: `src/features/admin/stock-grid.ts` (+ `.test.ts`)
1. `buildStockGrid({ variants, warehouses, rows })` — из строк `admin_variant_warehouse_stock` (`variant_id, warehouse_id, quantity`; нет строки = 0) строит сетку «вариант × склад» и итоги: по варианту (сумма по **активным** складам — как сервер, `sync_variant_total`), по складу, общий.
2. `diffStockEdits(original, edited)` → только изменённые склады варианта (для `admin_set_variant_warehouse_stock`: `{ "<warehouse_id>": n }`); невалидные значения (пусто, не целое, < 0, > 1 000 000) → ошибки по полю, пакет не строится.
3. `validateAdd({ current, delta })` (1…1 000 000, итог ≤ 1 000 000) и `validateTransfer({ from, to, available, quantity })` (`from ≠ to`, `1 ≤ quantity ≤ available`) → сообщение или `null`; `quantityAfter…` для строки «итог после» в окнах.
4. `describeByWarehouses(list, max = 3)` → «по складам: 40 · 14 · 0» (до 3 складов, дальше «ещё N»), порядок складов как в списке.
5. `parseQuantityInput(text)` → число или ошибка (пробелы, пустое, `1e3`, `-1`, `1.5`, `+5`, «١٢» — отвергнуть; ведущие нули допустимы).

### D. Клиент данных (`src/features/admin/api.ts` или новый `warehouses-api.ts` — выбери по размеру; в `api.ts` не раздувать, если больше ~80 строк)
Функции (все через `supabase.rpc`/`from` и **существующую** обработку ошибок; ошибка RPC → класс `WarehouseError` с `code` и `details`, по образцу `CatalogDeleteError`):
`fetchWarehouses(shopId)` (таблица `shop_warehouses`, все строки магазина — политика участника, **без** `created_at/updated_at`, которых клиенту не выдано — проверь грант), `fetchWarehouseStock(shopId)` (`admin_variant_warehouse_stock`), `setMultiWarehouse(shopId, enabled)`, `upsertWarehouse(shopId, id | null, draft)`, `setWarehouseActive(id, active)`, `deleteWarehouse(id)`, `reorderWarehouses(shopId, ids)`, `setVariantWarehouseStock(variantId, quantities)`, `addVariantWarehouseStock(variantId, warehouseId, delta)`, `transferVariantStock(variantId, from, to, quantity)`.
Ключи кеша в `src/domain/query-keys.ts`: `adminWarehouses(shopId)`, `adminWarehouseStock(shopId)` (под префиксом `['admin','shop',shopId,…]`, чтобы инвалидация магазина их обновляла); публичные: `warehouses(shopId)` (`['shop', shopId, 'warehouses']`) — для витрины (0048). Обновить тест изоляции ключей.
Витрина: **только** функция чтения публичных складов `fetchPublicWarehouses(shopId)` (столбцы публичного списка) в `src/features/storefront/api.ts`? — **нет**: файл витрины в этой задаче не трогаем (SHA «до/после»), функцию положи в новый `src/features/storefront/warehouses/api.ts`, подключение — в 0048.
Тесты клиента — образец `api.test.ts`: имена RPC и аргументов, разбор ошибок (`code`, `details`), что `fetchWarehouses` не запрашивает недоступные столбцы, что кривые строки не валят список.

### E. Не делать
Экранов, компонентов, подключения в хаб/страницы/витрину/корзину, правок `SettingsPage`, `FulfillmentPage`, харнесса (фикстуры — 0045), миграций, Edge. Файлы витрины и корзины не менять (проверить SHA-256 до/после для `src/features/storefront/**` и `src/features/cart/**` — **снять до правок**, правило 0039).

## Критерии приёмки
- [ ] `pnpm check` зелёный (число тестов выросло; покажи «было/стало»).
- [ ] `git status`: новые `src/domain/warehouses*.ts`, `src/features/admin/{warehouses-form,stock-grid}*.ts`, клиентский файл(ы), `src/features/storefront/warehouses/api.ts` (+ тесты), правки `query-keys.ts` (+ тест) и, если нужно, `api.ts`; **ни одного** `.tsx`; файлы витрины/корзины — SHA «до» = «после».
- [ ] Все тексты ошибок и окон — дословно из «Что сделать»/`design/03` §3, §7; коды ошибок сверены с телами функций в миграции (в отчёте — таблица «код → где поднимается»).
- [ ] Разбор терпим к лишним/недостающим ключам и к мусору (тесты); `resolveWarehouseChoice` покрыт всеми ветками, включая недействительное сохранённое значение.
- [ ] Итоги по складам считаются **как сервер** (активные склады) — тест на отключённый склад.
- [ ] Мутационная проверка: для `resolveWarehouseChoice`, `diffStockEdits`, `validateTransfer`, `warehouseActions` показать (как в прошлых задачах), что тесты падают при порче логики.

## Границы
- Без VPS, без записи куда-либо кроме рабочего дерева и отчёта. `git add/commit/push` — нет. Секреты не печатать. Не добавлять зависимости.
- Не менять: `supabase/`, `infra/`, миграции и манифест, существующие страницы и компоненты, `src/features/storefront/**` и `src/features/cart/**` (кроме нового `warehouses/api.ts` в витрине), `package.json`.
- Названия тенантов и их товаров (≥ 4 символов) в `src/` не писать (`pnpm check:tenant-names`) — в тестовых данных использовать нейтральные («Основной склад», «Склад на Ленина» допустимо, если не совпадает с `tenants/`; `pnpm check` проверит).
- Временные скрипты `scratch0044-*` удалить. `pnpm check` — один раз в конце.

## Проверки, которые нужно выполнить и показать в отчёте
`pnpm check` (было/стало тестов); узкий прогон новых тестов; SHA-256 «до/после» файлов витрины и корзины; таблица кодов ошибок; мутации; `git status` строк задачи; «Не проверено».

## Дизайн
Не требуется как отдельный артефакт: тексты и правила — в этом файле и `design/03` §3, §7, §8; интерфейс не меняется, скриншоты не нужны.

## CI-стек и связанные правки
Не требуется (SQL не меняется).

## Отчёт
Файл `agent-bridge/reports/0044-warehouses-client-and-logic.a1.md` по `agent-bridge/templates/report.md`.
<!-- END -->
