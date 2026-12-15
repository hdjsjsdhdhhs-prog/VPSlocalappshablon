---
task: "0044"
attempt: 1
result: done
created: 2026-12-09
---

# Отчёт по задаче 0044, попытка 1

## Итог одной строкой
Готов проверяемый без браузера слой складов: домен, правила форм и тексты, арифметика остатков, клиент RPC, ключи кеша и чтение публичных складов; `pnpm check` зелёный (111 файлов, 2108 тестов), интерфейс и файлы витрины/корзины не тронуты, мутации 19 из 19 пойманы тестами.

## Что сделано
- **A. `src/domain/warehouses.ts`** (+ тест, 33): лимиты (5 / 60 / 200 / 200 / 1 000 000, сверены с SQL), `WAREHOUSE_COLUMNS` (ровно выданные столбцы), `Warehouse`/`PublicWarehouse`, терпимый `parseWarehouseRows` (zod `object`, кривая строка отбрасывается, повтор id — первая строка, не массив → `[]`, порядок `sort_order, id`), `activeWarehouses`, `canAddWarehouse` (считает отключённые), `warehouseSummary`, `parseStockRows`, `parseOrderWarehouse` (из снимка `warehouse_snapshot`, запасной путь — ключ `warehouse` из `order_to_json`; мусор → `null`), `warehouseStorageKey`, `resolveWarehouseChoice` (`off`/`single`/`choose`/`chosen`), `shouldClearStoredChoice`. Хранилище передаётся значением, без `localStorage` внутри.
- **B. `src/features/admin/warehouses-form.ts`** (+ тест, 38): `validateWarehouseDraft`/`normalizeWarehouseDraft`/`counterState` (символы считаются как `char_length` в PostgreSQL — по code point, эмодзи = 1), `describeWarehouseError` (все коды из задачи, тексты дословно), `warehouseActions`, `moveWarehouse`, `ENABLE_/DISABLE_WAREHOUSES_DIALOG`, `warehouseTileStatus`.
- **C. `src/features/admin/stock-grid.ts`** (+ тест, 60): `parseQuantityInput`, `buildStockGrid` (итог варианта — по активным складам, итог склада — всё, что на нём лежит), `diffStockEdits`, `validateAdd`/`quantityAfterAdd`, `validateTransfer`/`quantitiesAfterTransfer`, `describeByWarehouses`.
- **D. Клиент.** `src/features/admin/warehouses-api.ts` (+ тест, 30) — отдельный файл (≈150 строк, `api.ts` не раздувал и не трогал): класс `WarehouseError` (`code`, `details`, по образцу `CatalogDeleteError`), `fetchWarehouses`, `fetchWarehouseStock`, `setMultiWarehouse`, `upsertWarehouse`, `setWarehouseActive`, `deleteWarehouse`, `reorderWarehouses`, `setVariantWarehouseStock`, `addVariantWarehouseStock`, `transferVariantStock`. `src/features/storefront/warehouses/api.ts` (+ тест, 4) — `fetchPublicWarehouses`. Ключи в `query-keys.ts`: `warehouses`, `adminWarehouses`, `adminWarehouseStock` (+1 тест изоляции).
- Файл `src/domain/warehouses.ts` был начат прервавшейся сессией (без теста). Я прочитал его целиком, сверил с SQL и задачей, правок не потребовалось; тест написал сам.

## Изменённые файлы
- Новые: `src/domain/warehouses.ts`, `src/domain/warehouses.test.ts`, `src/features/admin/warehouses-form.ts`, `…/warehouses-form.test.ts`, `…/stock-grid.ts`, `…/stock-grid.test.ts`, `…/warehouses-api.ts`, `…/warehouses-api.test.ts`, `src/features/storefront/warehouses/api.ts`, `…/api.test.ts`.
- Изменены: `src/domain/query-keys.ts` (+3 ключа), `src/domain/query-keys.test.ts` (+3 ключа в проверку изоляции и новый тест). `.tsx`, `package.json`, `supabase/`, `infra/`, `api.ts` — не менялись.

## Проверки (только реально выполненные)
| Команда | Результат |
| --- | --- |
| `pnpm check` (lint, typecheck, `vitest run`, tenant-names), один раз на финальном дереве | зелёный: **111 файлов, 2108 тестов** (было 106 / 1942 по отчёту 0043: +5 файлов, +166 тестов = 33 + 38 + 60 + 30 + 4 + 1); `check:tenant-names`: «src/ не содержит названий tenants (26 строк … в 200 файлах)» |
| Узкие прогоны по ходу: `pnpm test src/domain/warehouses.test.ts`, `…/warehouses-form.test.ts`, `…/stock-grid.test.ts`, `…/warehouses-api.test.ts`, `src/features/storefront/warehouses/api.test.ts`, `src/domain/query-keys.test.ts` | 33, 38, 60, 30 (после правки — 30 из 30), 4, query-keys зелёные |
| Один тест упал при первом прогоне клиента: `setMultiWarehouse` отвечал `multiWarehouse` как `data.multi_warehouse === enabled` (при повторе текущего состояния выключения вернулось `true`) | Ошибка была в моём коде, не в тесте; исправлено на «значение из ответа, иначе запрошенное», тест оставлен как был, добавлен тест на ответ без флага |
| `pnpm typecheck` отдельно (до `pnpm check`), `eslint` на всех новых файлах | без ошибок |
| SHA-256 `src/features/storefront/**` и `src/features/cart/**`: список из 56 файлов «до» и «после» | **идентичны** (агрегатный SHA-256 списка «до» `84C68153CBB95F2871B5577EDEAB7B7D75684303C4690A47142AD3552E8509E5`); единственное отличие — 2 новых файла `storefront/warehouses/api.ts` и `api.test.ts`. Снято в начале этой сессии, до моих правок (дерево уже содержало изменения прежних задач; на момент снятия `storefront/warehouses/` не существовало) |
| Мутационная проверка: временный скрипт подменял фрагмент кода, гонял тест файла, возвращал исходник (скрипт удалён) | **19 из 19 мутаций убиты**, таблица ниже |

### Мутации
| Функция | Порча | Тесты |
| --- | --- | --- |
| `resolveWarehouseChoice` | выключенная опция не даёт `off` | 1 упал |
| | `single` только при двух активных | 6 упали |
| | отключённый склад считается действительным | 1 упал |
| | любой сохранённый id считается действительным | 2 упали |
| `shouldClearStoredChoice` | стирает при выключенной опции / пустом списке | 1 упал |
| | не стирает недействительный id | 2 упали |
| `diffStockEdits` | инвертировано сравнение | 7 упали |
| | отдаёт все склады | 4 упали |
| | отсутствие строки считается не нулём | 1 упал |
| | пакет строится при ошибках | 10 упали |
| `validateTransfer` | можно на тот же склад | 2 упали |
| | можно на 1 больше остатка | 3 упали |
| | можно перенести 0 | 1 упал |
| | не требуется склад назначения | 1 упал |
| `warehouseActions` | можно удалить активный склад | 2 упали |
| | можно удалить склад с остатком | 1 упал |
| | можно отключить последний активный | 1 упал |
| | известные заказы не мешают удалению | 1 упал |
| | нет подсказки | 2 упали |

### Коды ошибок → где поднимаются (`20261208090000_warehouses_core.sql`, номера строк; `describeWarehouseError` отвечает на каждый)
| Код | Где |
| --- | --- |
| `shop_not_found` | `admin_set_multi_warehouse` 245/253, `admin_upsert_warehouse` 352/357, `admin_reorder_warehouses` 508/512, `admin_variant_warehouse_stock` 752 |
| `open_warehouse_orders` (`{"count"}`) | `admin_set_multi_warehouse` 307 |
| `multi_warehouse_disabled` | `admin_upsert_warehouse` 360, `admin_set_warehouse_active` 438, `admin_set_variant_warehouse_stock` 564, `admin_add_…` 639, `admin_transfer_…` 699 |
| `invalid_name` / `invalid_address` / `invalid_description` | `admin_upsert_warehouse` 364 / 367 / 370 |
| `warehouse_limit` (`{"max":5}`) | `admin_upsert_warehouse` 375 |
| `warehouse_name_taken` | `admin_upsert_warehouse` 378 (создание), 393 (правка) |
| `warehouse_not_found` | `admin_upsert_warehouse` 387, `admin_set_warehouse_active` 423/435, `admin_delete_warehouse` 471/477, `admin_set_variant_warehouse_stock` 574/577, `admin_add_…` 643, `admin_transfer_…` 705 |
| `last_active_warehouse` | `admin_set_warehouse_active` 445, `admin_delete_warehouse` 489 |
| `warehouse_has_stock` | `admin_delete_warehouse` 484 |
| `warehouse_in_use` | `admin_delete_warehouse` 481 (заглушка), настоящая проверка — `20261208090100_warehouses_orders.sql` 118 |
| `invalid_order` | `admin_reorder_warehouses` 524 |
| `variant_not_found` | `admin_set_variant_warehouse_stock` 557/561, `admin_add_…` 632/636, `admin_transfer_…` 692/696 |
| `invalid_quantity` | `admin_set_variant_warehouse_stock` 567/580/584, `admin_add_…` 646/653, `admin_transfer_…` 718, `admin_set_multi_warehouse` 299 (засев), `admin_set_variant_stock` 778 |
| `invalid_transfer` | `admin_transfer_variant_stock` 702 |
| `insufficient_stock` (`{"available"}`) | `admin_transfer_variant_stock` 714 |
| `use_warehouses` | `admin_set_variant_stock` 787 |
| `invalid_argument` | `admin_set_multi_warehouse` 248, `admin_set_warehouse_active` 426 — достижим только при `null` в аргументе; клиент `null` не шлёт, отдельного текста нет (общий) |

Коды `warehouse_required` / `warehouse_unavailable` относятся к оформлению заказа (0048) и здесь не описаны.

## Критерии приёмки
- [x] `pnpm check` зелёный, число тестов выросло, «было/стало» показано — таблица выше. «Было» взято из отчёта 0043, до правок я `pnpm test` целиком не гонял.
- [x] `git status`: новые файлы из списка задачи, правки `query-keys.ts` (+ тест); **ни одного `.tsx`**; SHA витрины/корзины «до» = «после» (кроме двух новых файлов `warehouses/`). `api.ts` не менялся.
- [x] Тексты ошибок и окон — дословно из задачи/`design/03` §3, §7 (тесты сравнивают строки целиком); коды сверены с телами функций — таблица.
- [x] Разбор терпим к лишним/недостающим ключам и мусору — тесты `parseWarehouseRows`, `parseStockRows`, `parseOrderWarehouse`, клиента; `resolveWarehouseChoice` покрыт всеми ветками, включая недействительное и мусорное сохранённое значение.
- [x] Итоги по складам считаются как сервер (активные): тест «sum over ACTIVE warehouses only» в `buildStockGrid`.
- [x] Мутации для `resolveWarehouseChoice`, `diffStockEdits`, `validateTransfer`, `warehouseActions` — 19 из 19 пойманы.

## Скриншоты
Не требуется: интерфейс не менялся (в задаче нет `.tsx`).

## Где ушло время
- Чтение задачи, дизайна, SQL, образцов → ≈ 10 мин
- Код и тесты четырёх слоёв → ≈ 35 мин
- Мутации (19 прогонов по ≈ 4 с) → ≈ 2 мин
- `pnpm check` → 129 с (vitest) плюс lint/typecheck

## Не проверено и ограничения
- Ничего не запускалось против настоящей БД или PostgREST: клиент проверен подменой `supabase` (имена RPC, аргументы, цепочка запроса). Что политика `shop_warehouses_member_read` отдаёт участнику отключённые склады, а анону — нет, подтверждено только чтением SQL и интеграционными тестами 0041, не этой задачей.
- Тип `admin_upsert_warehouse` в `database.types.ts` запрещает `null` в `p_warehouse_id` (создание), хотя функция его принимает: передаю `id as string` (приведение, с комментарием). Если типы будут перегенерированы с `default null`, приведение можно убрать.
- Базовое число тестов «было» не перемерялось (см. выше).

## Отклонения от задачи и принятые решения
1. **«Есть открытые заказы со склада: N»** — склонение через `plural`, как разрешено задачей: «Есть 1 открытый заказ со склада. Завершите или отмените его.» / «Есть 2 открытых заказа …» / «Есть 5 открытых заказов …» (11 — «заказов», 21 — «заказ»). Формулировка с двоеточием из `design/03` §3 не сохранена дословно, чтобы не писать «Есть открытые заказы: 1». Без числа от сервера — «Есть открытые заказы со склада. Завершите или отмените их.».
2. **`parseQuantityInput`**: пробелы по краям обрезаются («  12  » → 12), пустое/только пробелы и пробел внутри («1 000») — ошибка. Если нужно отвергать и краевые пробелы — одна строка.
3. **`warehouseActions`**: `isLastActive` необязателен (по умолчанию считается из `list`); `totalQuantity: null` (остатки ещё не загружены) — удалять нельзя; `hasOrders` не передан — кнопка «Удалить» возможна, заказы проверит сервер (`warehouse_in_use`). `deleteHint` всегда одна фраза из `design/03` §7.1, пока удалить нельзя (у активного склада, у склада с остатком или с известными заказами).
4. **`warehouseTileStatus`**: принимает `multi: boolean | null | undefined`; `null`/нет данных/NaN → «—». Тип результата — `Status` хаба (`hub-status.ts`), чтобы 0045 подставил его в плитку без преобразования. Поле `total` принимается, но не используется (отключённые не считаются).
5. **Текст окна включения** (`ENABLE_WAREHOUSES_DIALOG`) дословно говорит «на склад «Основной склад»». При повторном включении (склады уже есть) остаток уйдёт в **первый активный** склад, а не обязательно в «Основной склад» — на экране (0045) стоит подставлять его название. Предложение для управляющего: сделать текст функцией от названия.
6. **Публичные склады**: `fetchPublicWarehouses` дополнительно фильтрует `is_active = true`, потому что участник магазина (та же роль `authenticated`) по политике читает и отключённые — покупатель-участник не должен их видеть.
7. **Лишние публичные функции** сверх задачи: `charCount`, `normalizeWarehouseDraft`, `parseWarehouseErrorDetails`, `quantitiesAfterTransfer`, `quantityAfterAdd`, `WAREHOUSE_COLUMNS`, `DELETE_HINT`, `WAREHOUSE_ERROR_FALLBACK` — нужны экранам 0045–0049 и тестам; логики сверх спецификации нет.
8. Тексты ошибок, которых нет в задаче (`invalid_name` и т. п., `invalid_order`, подписи полей «Введите название.» / «Не больше N символов.»), — мои короткие формулировки, помечаю для проверки управляющим.

## Вопросы и блокеры к владельцу или управляющему
- Нет.

## Состояние рабочего дерева
`git status --short` по файлам этой задачи (дерево в целом содержит незакоммиченную работу задач 0013–0043):
```
 M src/domain/query-keys.test.ts
 M src/domain/query-keys.ts
?? src/domain/warehouses.test.ts
?? src/domain/warehouses.ts
?? src/features/admin/stock-grid.test.ts
?? src/features/admin/stock-grid.ts
?? src/features/admin/warehouses-api.test.ts
?? src/features/admin/warehouses-api.ts
?? src/features/admin/warehouses-form.test.ts
?? src/features/admin/warehouses-form.ts
?? src/features/storefront/warehouses/
```
Временные файлы `scratch0044-*` удалены. Ничего не закоммичено и не отправлено.

## Предложение следующего шага
0045: блок «Склады» на странице «Склады и получение» + статус плитки хаба; использовать `fetchWarehouses`/`fetchWarehouseStock`, `warehouseActions`, `ENABLE_/DISABLE_WAREHOUSES_DIALOG`, `warehouseTileStatus`, `describeWarehouseError`, и добавить в `createFixtures` харнесса склады и остатки.
<!-- END -->
