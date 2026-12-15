---
task: "0041"
attempt: 1
result: done
created: 2026-12-09
---

# Отчёт по задаче 0041, попытка 1

## Итог одной строкой
Миграция `20261208090000_warehouses_core.sql` (склады, остатки по складам, 9 функций администрирования, права, очистка при удалении магазина) написана и применена **только к CI-БД**; `pnpm check` зелёный локально, полный набор интеграционных тестов на CI-стеке — 32 файла / 495 тестов, 0 падений; рабочая БД не менялась (3/1/10/23 до и после).

## Что сделано
- Миграция по `design/03-warehouses.md` §1–§3: `shops.multi_warehouse`, таблицы `shop_warehouses` и `variant_warehouse_stock` (RLS включена, индексы, составные FK внутри магазина), `inventory_movements.warehouse_id` и расширенный `check` по `reason`, приватные `sync_variant_total`, `sync_shop_totals`, `shop_open_warehouse_orders` (сейчас `0`, комментарий про `…_warehouses_orders.sql`), `warehouse_has_orders` (сейчас `false`).
- Функции: `admin_set_multi_warehouse`, `admin_upsert_warehouse`, `admin_set_warehouse_active`, `admin_delete_warehouse`, `admin_reorder_warehouses`, `admin_set_variant_warehouse_stock`, `admin_add_variant_warehouse_stock`, `admin_transfer_variant_stock`, `admin_variant_warehouse_stock`; `admin_set_variant_stock` расширена веткой `use_warehouses`; `private.shop_delete_begin` — очистка двух таблиц.
- Порядок блокировок: `shops` (только `FOR NO KEY UPDATE`, см. «Отклонения») → `product_variants` по `id` → `variant_warehouse_stock`.
- Манифест миграций (23 → 24, стадия `5B`), allowlist `function-privileges`, `src/lib/database.types.ts` (**правился вручную**, `pnpm db:types` на этой машине невозможен: нет локального Supabase), интеграционные тесты `tests/integration/warehouses.test.ts` (45 тестов), юнит-тест стадии `5B` в `migration-integrity.test.ts`.

## Изменённые файлы
- `supabase/migrations/20261208090000_warehouses_core.sql` — новая миграция.
- `infra/migrations.sha256`, `scripts/lib/migration-plan.ts`, `scripts/lib/migration-integrity-manifest.ts` — запись о миграции и стадия `5B`.
- `scripts/lib/migration-plan.test.ts`, `scripts/lib/migration-integrity.test.ts` — числа 23 → 24, стадия `5B`, тесты структуры миграции (Expand, гранты, точный дифф `shop_delete_begin` и `admin_set_variant_stock`).
- `src/lib/database.types.ts` — вручную: новые таблицы, столбцы, функции (только то, что добавляет миграция).
- `tests/integration/function-privileges.test.ts` — 9 новых `public`-функций в `EXPECTED` (`actorCalls` не тронут: функций с `p_actor` нет).
- `tests/integration/warehouses.test.ts` — новый файл.

## Проверки (только реально выполненные)
| Команда | Результат |
| --- | --- |
| `pnpm check` (lint, `tsc -b`, `vitest run`, tenant-names) | зелёный: 105 файлов / 1919 тестов, 0 падений (лог вне репозитория) |
| `pnpm check:migration-integrity` | exit 0: `all 24 reviewed migration file(s) … match` (baseline 11, 3A 5, 3B 4, 4A 1, 4B 1, 5A 1, 5B 1) |
| `pnpm vps:migration-manifest --check` | exit 0: `infra/migrations.sha256 matches 24 reviewed migration(s)` |
| `ci-sync-src` (копия скрипта, см. «Отклонения») | 611 файлов отправлено, `pnpm install` на VPS ok |
| Перенакатка миграции на CI-БД (одна транзакция, только свои объекты; SHA файла сверен с манифестом, `e82298ed…`) | ok; ledger CI = 24, последняя `20261208090000` |
| `ci-stack.sh test` — **полный набор**, один раз, на финальном дереве | 32 файла / **495 тестов passed**, 0 failed, 1333.8 с, EXIT=0 (лог `logs/ci-0041-f1.log` на VPS) |
| В том же прогоне: `warehouses` 45 тестов, `security/shop-deletion` 19, `security/demo-deletion` 14, `function-privileges` 11, `security/stock-status` 16, `security/races` 8, `security/tenant-isolation` 15, `rls` 10, `storefront-public-access` 10, `variants-and-seed`, `catalog-delete` 10 и др. | все зелёные (перечисленные в п. 5 задачи файлы входят в полный набор) |
| `ci-stack.sh stop`, watchdog остановлен | все контейнеры `vpslocalappshablon-ci-*`, `supabase_*_vpslocalappshablon` остановлены; рабочие `vpslocalappshablon-*` на месте, `Up 12 days` |
| Рабочая БД, read-only (`default_transaction_read_only=on`), **до**: | `shops=3 platform_admins=1 auth.users=10 ledger=23 last=20261202090000`, таблиц складов 0 |
| Рабочая БД, read-only, **после**: | те же значения; таблиц складов 0 |

Узкие прогоны во время работы (предыдущие сессии, по `PROGRESS.md`): `warehouses.test.ts` 43/44 (моя ошибка в тесте ACL, исправлена), набор из 10 файлов — 152/152; затем ужесточён грант и найдена гонка (см. «Отклонения»), после чего `warehouses.test.ts` прошёл 45/45. Эти прогоны **вытеснены** финальным полным прогоном `f1` на итоговом файле миграции.

### Дифф `private.shop_delete_begin` против `20261202090000` (последнего определения; в `20261113090000` оно переопределено позже)
Проверено `git grep -n "shop_delete_begin" supabase/migrations`: последнее прежнее определение — `20261202090000_platform_shop_marks.sql`; от него и отсчитан дифф (в миграции — комментарий о том же).
```
   delete from public.inventory_movements where shop_id = p_shop.id;
+  delete from public.variant_warehouse_stock where shop_id = p_shop.id;
+  delete from public.shop_warehouses where shop_id = p_shop.id;
   delete from public.product_images where shop_id = p_shop.id;
```
Больше ничем. Это же проверяет юнит-тест `shop_delete_begin equals its 5A definition plus the two deletes…` (строки `before ⊂ after`, ровно +2, порядок после заказов/журнала и до вариантов).

### Дифф `public.admin_set_variant_stock` против `20261014090200`
```
   end if;
 
+  if exists (select 1 from public.shops s where s.id = v_variant.shop_id and s.multi_warehouse) then
+    raise exception 'use_warehouses' using errcode = 'P0001';
+  end if;
+
   if v_variant.stock_quantity <> p_quantity then
```
Больше ничем (юнит-тест `admin_set_variant_stock equals its 20261014090200 definition plus the use_warehouses branch`).

### Права и политики новых объектов (CI-БД, read-only запрос)
- RLS: `shop_warehouses` — включена, `variant_warehouse_stock` — включена (`force` нет, как у соседних таблиц).
- Табличных грантов для `anon`/`authenticated`/`PUBLIC`: нет. `service_role`: все права на обе таблицы.
- Колоночные `SELECT`, `anon` и `authenticated` одинаково: `shop_warehouses` — `id, shop_id, name, address, description, sort_order, is_active`; `variant_warehouse_stock` — `variant_id, warehouse_id, shop_id, stock_status` (**`quantity` нет**).
- Политики: `shop_warehouses_public_read` (anon, authenticated: активный склад живого магазина с включённой опцией), `shop_warehouses_member_read` (authenticated: `is_shop_member`), `variant_warehouse_stock_public_read` (anon, authenticated: активный склад и публичный активный вариант).
- Индексы: `shop_warehouses_name_uidx (shop_id, lower(btrim(name)))`, `shop_warehouses_sort_idx (shop_id, sort_order)`, `variant_warehouse_stock_warehouse_idx (shop_id, warehouse_id)`.
- `EXECUTE`: 9 новых админских функций и `admin_set_variant_stock` — `authenticated, service_role` (+ владелец `postgres`), `anon` и `PUBLIC` — нет; 5 приватных (`sync_*`, `shop_open_warehouse_orders`, `warehouse_has_orders`, `shop_delete_begin`) — только владелец.
- `shops.multi_warehouse` в `UPDATE`-грантах клиентских ролей: 0.
- `reason`-check: `checkout, cancel_restore, admin_set, seed` + `admin_add, transfer_out, transfer_in, warehouse_seed, warehouse_collapse`.

### Чек-лист `CLAUDE.md` §3 (письменно, до записи на VPS, этот ход)
1. Каталог `D:\VPSlocalappshablon`. 2. `origin` = `https://github.com/hdjsjsdhdhhs-prog/VPSlocalappshablon.git`. 3. Compose project записи — **`vpslocalappshablon-ci`** (метка контейнера `supabase_db_vpslocalappshablon` проверена скриптом перед записью: `com.docker.compose.project=vpslocalappshablon-ci`; рабочая БД `vpslocalappshablon-db` имеет проект `vpslocalappshablon`). 4. Endpoint — контейнер `supabase_db_vpslocalappshablon` (CI). 5. Изменялась только CI-БД (временная, пересоздаваемая). 6. Совпадений с инфраструктурой оригинала нет. 7. Старый ref не используется. 8. Production-ключи не использовались. 9. Telegram webhook не затрагивался. 10. Рабочие службы не затронуты (проверено: `Up 12 days`, рабочая БД до/после совпадает). Запись — в рамках `owner_approval: standing`, п. «Границы» задачи.

## Критерии приёмки
- [x] `pnpm check`, `check:migration-integrity`, `vps:migration-manifest --check` зелёные — таблица проверок.
- [x] Миграция создаёт объекты из `design/03` §1–§2; применённые миграции не менялись (`check:migration-integrity` — SHA прежних 23 совпадают); `shop_delete_begin` и `admin_set_variant_stock` — диффы выше.
- [x] `warehouses.test.ts` и перечисленные файлы зелёные на CI-стеке; полный набор — один раз в конце на финальном дереве: 32 / 495, 0 падений.
- [x] Приватность: в `warehouses.test.ts` покрыты владелец/менеджер этого магазина, владелец другого, не член, платформенный админ aal1 / aal2, anon — для RPC (`rights: RPC`) и REST (`rights: REST`); `quantity` анонимам недоступен ни выборкой, ни `select=*`, ни фильтром (`eq/gt`), ни сортировкой; прямые `insert/update/delete` в обе таблицы и в `shops.multi_warehouse` отказывают всем клиентским ролям.
- [x] Рабочая БД не менялась: read-only до/после совпадают (3 / 1 / 10 / 23).
- [~] `git status --short`: изменены/добавлены только файлы задачи **среди файлов этой задачи**, но в рабочем дереве, как и раньше, лежат незакоммиченные изменения этапа 2 (задачи 0013–0040) — см. раздел «Состояние рабочего дерева».

## Скриншоты (для UI-задач; иначе «не требуется»)
Не требуется (серверная часть, интерфейс не менялся).

## Где ушло время
- Эта сессия (третья по задаче): чтение состояния и ревизия миграции — ≈ 10 мин; `ci-sync-src` + перенакатка миграции — ≈ 5 мин (из них лишний круг на ошибку `tar` из-за удалённого `DashboardPage.tsx`); полный набор на CI — 22 мин 14 с (параллельно локальный `pnpm check` ≈ 2.5 мин); сбор ACL/политик, диффов, отчёт — ≈ 15 мин.
- Предыдущие сессии (по `PROGRESS.md`): написание миграции и тестов, три узких прогона и диагностика гонки со `shops FOR UPDATE` — основное время задачи (несколько часов); обрыв сессии стоил ≈ 12 ч простоя, но на VPS незавершённой записи не оставил.

## Не проверено и ограничения
- `pnpm db:types` не запускался (нет локального Supabase): `database.types.ts` дописан вручную; `pnpm typecheck` его принимает, но соответствие автогенерации побайтно не сверялось.
- `pnpm check:edge-functions` не нужен (Edge не менялась; Deno на машине нет).
- `pnpm e2e` не запускался (нужен локальный Supabase + Docker).
- Открытые заказы «со склада» проверены **подменой** `private.shop_open_warehouse_orders` в откатываемой транзакции (допустимо по задаче): настоящая проверка появится в 0042 вместе с `orders.warehouse_id`. Так же для `warehouse_in_use` (`warehouse_has_orders` сейчас всегда `false`) — тест перейдёт в 0042.
- Оформление заказа (`create_order_v2`) в этой задаче не склад-зависимое; тест «администрирование ∥ checkout» проверяет только отсутствие зависания (ограничение прямо записано в тесте).
- На рабочий VPS миграция не применялась (это 0049); поведение на рабочих данных не проверялось.
- Конкретные причины падения `w2` (второй узкий прогон `warehouses.test.ts` вчера) в заметках не записаны; корневая причина гонки найдена и исправлена (см. ниже), последующие прогоны — зелёные, но отдельно «раньше падало по причине X» я утверждать не могу.

## Отклонения от задачи и принятые решения
1. **`shops` блокируется `FOR NO KEY UPDATE`, а не `FOR UPDATE`.** Тест гонки «администрирование ∥ checkout» вскрыл реальный цикл блокировок: любая вставка строки со ссылкой на `shops` (заказ, строка журнала) берёт `FOR KEY SHARE` на строку магазина, уже удерживая блокировки вариантов; `FOR UPDATE` на `shops` с ним конфликтует и замыкает цикл (останавливал его только `statement_timeout`). `FOR NO KEY UPDATE` совместим с `KEY SHARE` и по-прежнему сериализует функции администрирования между собой и с держателями `FOR UPDATE` (смена владельца, удаление). Порядок «`shops` → варианты → остатки» сохранён. Так же `admin_set_warehouse_active` берёт `FOR NO KEY UPDATE` на строку склада (запись остатка берёт `KEY SHARE` через FK). Причина и объяснение — в шапке миграции и комментариях; тест не ослаблялся.
2. **Дополнительная приватная функция `private.warehouse_has_orders(uuid)`** (сейчас `false`) — для кода ошибки `warehouse_in_use` из `design/03`; переопределяется в 0042 рядом с `shop_open_warehouse_orders`, по тому же принципу, что требует задача.
3. **Ветка `use_warehouses` в `admin_set_variant_stock` стоит не «в самом начале», а после проверки `invalid_quantity`, блокировки строки варианта и проверки членства.** Иначе посторонний по ответу узнавал бы флаг магазина, а флаг читался бы без блокировки варианта (гонка с включением). Остальное в функции без изменений (дифф выше).
4. **`inventory_movements.warehouse_id`** — FK на `shop_warehouses(id)` с `on delete set null`: история движений переживает удаление пустого склада (остальные ссылки таблицы — ограничивающие, но у склада нужен именно сброс).
5. **Грант на `shop_warehouses`** — один список столбцов для `anon` и `authenticated` (участник магазина и вошедший покупатель — одна роль PostgreSQL, колонки разделить нельзя; различаются строки — две политики). `created_at`/`updated_at` не выдаются; `is_active` выдан (нужен админке и политикам). Если в `design/03` §1 для участников перечислены другие столбцы — управляющему поправить спецификацию.
6. **`ci-sync-src.sh` запускался копией с `tar --ignore-failed-read`:** в рабочем дереве удалён `src/features/admin/pages/DashboardPage.tsx` (удаление из задач этапа 2 ещё не в индексе), а `git ls-files -co` его по-прежнему перечисляет, и оригинал скрипта падает с `Cannot stat`. Сам `infra/scripts/ci-sync-src.sh` не менялся. Предложение управляющему: добавить в скрипт `--exclude-deleted` (`git ls-files -co --exclude-standard --deduplicate` + отбор существующих) отдельной мелкой задачей.
7. **Перенакатка миграции на CI-БД дважды** (после ужесточения гранта и после замены `FOR UPDATE`→`FOR NO KEY UPDATE`): в одной транзакции удалены только объекты этой миграции и связанные тестовые строки, файл применён заново, строка ledger сохранена (PLAYBOOK §3). Финальный прогон — на итоговом файле (`e82298ed…`).

## Вопросы и блокеры к владельцу или управляющему
- Нет.

## Состояние рабочего дерева
`git status --short` содержит 284 строки: в основном незакоммиченные изменения прошлых принятых задач этапа 2 и файлы почты. Строки, относящиеся к этой задаче:
```
 M infra/migrations.sha256
 M scripts/lib/migration-integrity-manifest.ts
 M scripts/lib/migration-integrity.test.ts
 M scripts/lib/migration-plan.test.ts
 M scripts/lib/migration-plan.ts
 M src/lib/database.types.ts
 M tests/integration/function-privileges.test.ts
?? supabase/migrations/20261208090000_warehouses_core.sql
?? tests/integration/warehouses.test.ts
?? agent-bridge/reports/0041-warehouses-sql-core.a1.md
```
Временные `scratch0041-*` удалены (в корне их больше нет). На VPS: CI-стек остановлен, каталоги `ci-src`/`incoming` обновлены. Ничего не закоммичено и не отправлено.

## Предложение следующего шага
(решает управляющий) 0042 — `orders.warehouse_id`, `create_order_v2`, отмена, `order_to_json`, переопределение `private.shop_open_warehouse_orders` / `private.warehouse_has_orders` и перенос тестов «открытые заказы» / `warehouse_in_use` на реальные данные; отдельной мелкой задачей — починка `ci-sync-src.sh` для удалённых, но не проиндексированных файлов.
<!-- END -->
