---
id: "0041"
title: UX-3 — SQL, часть 1: схема складов, функции администрирования, права, очистка при удалении магазина, интеграционные тесты
created: 2026-12-07
owner_approval: standing
---

# Задача 0041: миграция `warehouses_core` + функции администрирования + тесты на CI-стеке

`owner_approval: standing` — **только** в части CI-стека (см. «Границы»). **Рабочую (production) БД не менять и миграцию на неё не применять** — это задача выкатки R3 (0049).

## Цель
Цель UX-3 (`agent-bridge/GOALS.md`), критерии 1, 2, 3 (серверная часть: остатки по складам, атомарность, отсутствие минуса), 6 (приватность, очистка при удалении магазина, права) и 7 (миграция, интеграционные тесты).
Эта задача **не трогает заказы и оформление** (это 0042), клиентский код и интерфейс (0043+). После неё в базе есть склады, остатки по складам и функции для админки; у магазинов без опции всё работает как раньше.

## Контекст (самодостаточно; детали и причины — `agent-bridge/design/03-warehouses.md`, **прочитай целиком**: §0–§3, §6, §10)
- Решение по архитектуре принято (`CONTEXT.md`, «Принятые решения», 2026-12-07): `product_variants.stock_quantity` остаётся «итогом» (сумма по **активным** складам при включённой опции); источник истины при включённой опции — новая таблица `variant_warehouse_stock` (разреженная: нет строки = 0); выключено = как сегодня.
- Что именно создать — **`design/03-warehouses.md` §1 (таблицы, столбцы, ограничения), §1 «RLS и гранты» (таблица прав), §2 (функции, ошибки, порядок блокировок), §3 (включение/выключение)**. Не изменяй имена функций, параметры и коды ошибок без записи в отчёт «Отклонения».
- Файл миграции: `supabase/migrations/20261208090000_warehouses_core.sql` (следующий по времени после `20261202090000`). Применённые миграции не менять.
- Образцы стиля и приёмов: `20261102090100_stock_status_projection.sql` (колоночные гранты, сгенерированный `stock_status`, `admin_variant_stock`), `20261014090200_order_functions.sql` строки ≈ 340–375 (`admin_set_variant_stock`: блокировка `for update`, `is_shop_member`, журнал движений), `20261014090100_access_control.sql` (политики `*_member_*`, `*_public_read`, `shop_is_public`, `product_is_public`), `20261202090000_platform_shop_marks.sql` (последняя миграция: как оформлены `revoke/grant`, манифест).
- **Очистка при удалении магазина (PLAYBOOK §4, обязательно):** `private.shop_delete_begin` и `private.shop_leftover_rows` — последние определения в `20261113090000_stage_4b_admin_discounts_broadcasts.sql`, строки ≈ 1407–1500. `shop_leftover_rows` сам обходит все таблицы со столбцом `shop_id` (значит, непустая новая таблица **сломает** удаление с `deletion_verification_failed`). Скопируй `shop_delete_begin` целиком в новую миграцию (`create or replace`) и добавь `delete from public.variant_warehouse_stock where shop_id = p_shop.id;` и `delete from public.shop_warehouses where shop_id = p_shop.id;` **после** удаления заказов и `inventory_movements` и **до** `product_variants`. Проверь `git grep -n "shop_delete_begin" supabase/migrations`: нет ли более поздних переопределений.
- **Что расширяется в существующих объектах:** (1) `shops.multi_warehouse boolean not null default false` — столбец **не** добавлять в `grant update (…)`; (2) `inventory_movements`: столбец `warehouse_id uuid null` (без FK или с `on delete set null` — выбери по тому, как сейчас устроены ссылки в таблице; запиши) и расширение `check` для `reason`: добавить `'admin_add','transfer_out','transfer_in','warehouse_seed','warehouse_collapse'` (пересоздать ограничение в одной транзакции; старые значения сохранить); (3) `public.admin_set_variant_stock(uuid, integer)` — `create or replace` той же сигнатуры, скопировав последнюю версию (`git grep -n "function public.admin_set_variant_stock" supabase/migrations`) и добавив **в начало** ветку: если у магазина варианта `multi_warehouse` → `raise exception 'use_warehouses'`; остальное — без изменений.
- Права (`GOALS.md`, «Общие условия»): новые функции — `revoke all … from public, anon, authenticated`; `grant execute … to authenticated, service_role` для админских (проверка членства внутри — `public.is_shop_member`), приватные (`private.*`) — без грантов клиентам. Прочитай `20261017090000_harden_function_privileges.sql` и `tests/integration/function-privileges.test.ts`: новые `public`-функции нужно **внести в allowlist** этого теста.
- Роли: **владелец и менеджер** (как у `admin_set_variant_stock`) — `is_shop_member`; права не расширяются и не сужаются.
- Типы клиента: `pnpm db:types` требует локального Supabase (нет на этой машине). Допиши `src/lib/database.types.ts` **вручную**, в формате существующих записей (новые таблицы, столбцы, функции), только то, что добавляет эта миграция; запиши в отчёт, что файл правился вручную.

## Что сделать
1. Миграция `20261208090000_warehouses_core.sql` по `design/03-warehouses.md`:
   - столбец `shops.multi_warehouse`; таблицы `shop_warehouses`, `variant_warehouse_stock` (+ индексы: уникальный по `(shop_id, lower(btrim(name)))`, по `(shop_id, sort_order)`, по `(shop_id, warehouse_id)` на остатках); RLS включена на обеих; гранты и политики — строго по таблице §1 «RLS и гранты» (анонимам и покупателям **нет столбца `quantity`**; прямых `insert/update/delete` у клиентов нет);
   - `private.sync_variant_total(uuid)` и `private.sync_shop_totals(uuid)`;
   - функции §2: `admin_set_multi_warehouse`, `admin_upsert_warehouse`, `admin_set_warehouse_active`, `admin_delete_warehouse`, `admin_reorder_warehouses`, `admin_set_variant_warehouse_stock`, `admin_add_variant_warehouse_stock`, `admin_transfer_variant_stock`, `admin_variant_warehouse_stock`; расширение `admin_set_variant_stock`;
   - порядок блокировок **строго**: `shops` (если меняется набор/режим) → `product_variants` по `id` → `variant_warehouse_stock` по `(variant_id, warehouse_id)`;
   - `private.shop_delete_begin` (очистка новых таблиц); `inventory_movements` (столбец, `check`).
   - В **этой** миграции открытых заказов со складом ещё не бывает (`orders.warehouse_id` появится в 0042): функция `admin_set_multi_warehouse(…, false)` в части проверки «открытые заказы со склада» должна быть написана так, чтобы миграция 0042 расширила её **не переписывая смысл**: сделай проверку отдельной приватной функцией `private.shop_open_warehouse_orders(p_shop_id uuid) returns integer`, которая сейчас возвращает `0` (комментарий: «переопределяется в `…_warehouses_orders.sql`»).
2. Манифест (PLAYBOOK §4): `pnpm vps:migration-manifest`, `scripts/lib/migration-plan.ts`, `scripts/lib/migration-integrity-manifest.ts`, числа в `scripts/lib/migration-plan.test.ts` и `migration-integrity.test.ts` (23 → 24, посмотри, как менял 0008); `pnpm check:migration-integrity` и `pnpm vps:migration-manifest --check` зелёные.
3. Allowlist `tests/integration/function-privileges.test.ts` — новые `public`-функции. Функций с `p_actor` здесь нет → `actorCalls` не трогать.
4. Интеграционные тесты `tests/integration/warehouses.test.ts` (образец и хелперы — `tests/integration/variants-and-seed.test.ts`, `security/stock-status.test.ts`, `security/tenant-isolation.test.ts`, `security/sec-helpers.ts`; изучи, как получают токены владельца/менеджера/чужого/анонима). Минимум:
   - **Выключено = как сегодня:** у нового магазина `multi_warehouse = false`, таблицы пусты; `admin_set_variant_stock` работает как раньше; `stock_status` и `admin_variant_stock` не изменились.
   - **Включение:** создаётся «Основной склад»; остаток каждого варианта оказывается на нём; итог (`stock_quantity`, `stock_status`) не изменился; повтор включения — «как есть», движений не удвоилось; журнал `warehouse_seed`.
   - **Выключение:** при открытых заказах со склада — `open_warehouse_orders` **(в этой задаче проверь через временный тестовый путь, например SQL-подмену `private.shop_open_warehouse_orders` в тестовой транзакции, либо оставь тест для 0042 и явно напиши это в отчёте)**; без открытых — итог = сумма активных, строки остатков удалены, склады остались, флаг сброшен; повторное включение кладёт итог на первый активный склад.
   - **Склады:** лимит 5 (шестой — `warehouse_limit`, отключённые считаются); одинаковые имена (регистр и пробелы) — `warehouse_name_taken`; длины названия/адреса/описания; нельзя отключить последний активный; удаление: пустой склад удаляется, со складским остатком — `warehouse_has_stock`; перестановка — перестановка всех, иначе `invalid_order`.
   - **Остатки:** `set` пакетом (атомарно: ошибка в одном ключе — не применился ни один), `add` (границы 1…1 000 000), `transfer` (источник = приёмник → `invalid_transfer`; больше остатка → `insufficient_stock`; итог не меняется; два движения), отключённый склад не входит в итог, `stock_quantity` никогда не отрицателен; `admin_set_variant_stock` при включённой опции → `use_warehouses`.
   - **Гонки (по образцу `security/races.test.ts`):** два параллельных `transfer` с одного склада на сумму больше остатка — применился ровно один/остаток не ушёл в минус; параллельные `add` не теряют обновлений; `transfer` ∥ `set` не даёт тупика (оба завершились).
   - **Права и приватность (главное, в духе `GOALS.md` UX-3 п. 6):** для функций и таблиц — владелец, менеджер **своего** магазина: можно; владелец **другого** магазина, пользователь без членства, anon: `shop_not_found`/отказ; REST-чтение `shop_warehouses` анонимом — только активные склады публичного магазина с включённой опцией и только разрешённые столбцы; REST-чтение `variant_warehouse_stock` анонимом — **нет `quantity`** (запрос столбца → ошибка, `select=*` не возвращает его, фильтр/сортировка по `quantity` невозможны); прямые `insert/update/delete` в обе таблицы любой клиентской ролью — отказ; `select` чужого магазина — пусто.
   - **Удаление магазина:** обычного и DEMO с включённой опцией, складами и остатками — удаление проходит (`shop_leftover_rows` пуст), строк в новых таблицах не осталось (по образцу `security/shop-deletion.test.ts`, `security/demo-deletion.test.ts`).
   - Витрина магазина без опции не изменилась (публичный запрос каталога до/после миграции одинаков по набору столбцов).
5. Прогон на **CI-стеке** (`PLAYBOOK.md` §3, `infra/README.md` «CI-стек»): синхронизировать исходники, `up` **один раз**, применить новую миграцию к CI-БД тем же способом, что `migrate()` в `ci-stack.sh` (одна транзакция + запись в `supabase_migrations.schema_migrations`; ledger CI-БД проверь read-only, ожидается 23 → 24), гонять **узко**: `warehouses`, `function-privileges`, `rls`, `security/shop-deletion`, `security/demo-deletion`, `security/tenant-isolation`, `security/stock-status`, `variants-and-seed`, `security/races`, `storefront-public-access`; **полный набор — один раз в конце** на финальном дереве (миграция меняет `shop_delete_begin`, `admin_set_variant_stock`, права); затем `ci-stack.sh stop`. Watchdog — как требует `infra/README.md`.
6. Если тест вскрыл ошибку **в проекте** (в `design/03`) — исправь решение минимально, внеси в «Отклонения» с причиной; не ослабляй тест.

## Критерии приёмки
- [ ] `pnpm check`, `pnpm check:migration-integrity`, `pnpm vps:migration-manifest --check` зелёные (вывод в отчёте).
- [ ] Миграция создаёт ровно объекты из `design/03-warehouses.md` §1–§2; применённые миграции не менялись; `shop_delete_begin` переопределён с очисткой двух таблиц и **больше ничем** (дифф с `20261113090000` — только две строки `delete` и комментарий); `admin_set_variant_stock` отличается от прежней только веткой `use_warehouses` (показать дифф в отчёте).
- [ ] `tests/integration/warehouses.test.ts` и перечисленные прежние файлы — зелёные **на CI-стеке** (вывод: число файлов/тестов, ноль падений); полный набор — один раз в конце, зелёный. Если CI-стек поднять нельзя — отчёт `result: blocked`, а не «зелёный по чтению».
- [ ] Приватность: в тестах покрыты владелец/менеджер **этого** магазина, владелец/менеджер **другого**, не член, anon — для REST и RPC; `quantity` анонимам недоступен ни выборкой, ни фильтром.
- [ ] Рабочая БД не менялась: read-only SQL до/после (счётчики `shops`, `platform_admins`, `auth.users`, число миграций в ledger = 23) совпадают.
- [ ] `git status --short`: изменены/добавлены только миграция, манифест (`infra/migrations.sha256`, `scripts/lib/migration-plan.ts` и тесты, `migration-integrity-manifest.ts`), `src/lib/database.types.ts`, `tests/integration/function-privileges.test.ts`, новый `tests/integration/warehouses.test.ts` (+ хелпер при необходимости) и файл отчёта.

## Границы
- **Разрешённая запись на VPS (только эта):** `infra/scripts/ci-sync-src.sh` и `ci-stack.sh up|test|stop` (CI-стек `vpslocalappshablon-ci`, каталоги `ci-stack/`, `ci-src/`, `incoming/`, лог `logs/ci-integration.log`) и применение **единственной новой миграции к CI-БД** способом из п. 5. Чек-лист `CLAUDE.md` §3 — письменно, до записи, с отметкой, что это CI-проект, а не рабочий.
- **Запрещено:** любая запись в рабочую БД/контейнеры `vpslocalappshablon-*` (кроме CI), `ci-stack.sh reset`, `docker compose down`, `-v`, `prune`, удаление томов, перезапуск рабочих сервисов, правки `.env`.
- Не менять: `create_order_v2`, `admin_set_order_status`, `order_to_json`, `platform_create_demo_shop` и прочее из 0042; `supabase/functions/` (Edge); `src/` кроме `src/lib/database.types.ts`; существующие миграции.
- Не добавлять npm-зависимости. `git add/commit/push` — нет. `CLAUDE.md` и `.claude/rules/` главнее задачи; секреты не печатать; в файлах моста не писать значение старого Supabase ref.
- Временные скрипты — `scratch0041-*.sh` в корне, **удалить до завершения**. Длинный вывод — в файл вне репозитория. `pnpm check` один раз в конце.

## Проверки, которые нужно выполнить и показать в отчёте
`pnpm check`, `pnpm check:migration-integrity`, `pnpm vps:migration-manifest --check`; вывод узких прогонов и полного набора на CI-стеке; read-only SQL по рабочей БД до/после; дифф `shop_delete_begin` и `admin_set_variant_stock` против прежних версий; список политик/грантов новых таблиц (вывод `\dp` или `information_schema` на CI-БД — **без** значений секретов); «Отклонения», «Где ушло время», «Не проверено» (Deno нет — `check:edge-functions` не нужен: Edge не менялась).

## Дизайн
Не требуется (серверная часть); спецификация — `design/03-warehouses.md`.

## CI-стек и связанные правки
Файлы интеграционных тестов для прогона — перечислены в п. 5; полный набор — один раз в конце. Связанные правки (PLAYBOOK §4): манифест миграций, allowlist `function-privileges`, очистка в `private.shop_delete_begin`. Ожидаемая длительность: 4–6 часов (полный прогон 19–25 мин).

## Отчёт
Файл `agent-bridge/reports/0041-warehouses-sql-core.a1.md` по `agent-bridge/templates/report.md`.
<!-- END -->
