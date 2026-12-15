---
task: "0042"
attempt: 1
result: done
created: 2026-12-09
---

# Отчёт по задаче 0042, попытка 1

## Итог одной строкой
Миграция `20261208090100_warehouses_orders.sql` (заказ знает склад, `create_order_v2` с `p_warehouse_id`, отмена возвращает на нужный склад, `order_to_json`, клон DEMO, настоящие `warehouse_has_orders`/`shop_open_warehouse_orders`, замок строк остатков в `admin_delete_warehouse`) применена **только к CI-БД**; на CI зелёные узкий набор (23 файла, 377 тестов) и полный (33 файла, 529 тестов); `pnpm check` зелёный; `ci-sync-src.sh` исправлен и отработал без копии; рабочая БД не менялась.

## Что сделано
- **Сессия.** Работа велась двумя сессиями (первая оборвалась на 73-й минуте без отчёта). Новая сверила состояние read-only (рабочая БД без изменений, CI-БД ledger 25, `warehouse-orders` + `warehouses` 78/78 зелёные) и доделала остальное. Повторных записей на VPS из уже сделанного не было, кроме перенакатки своей миграции на CI-БД (см. ниже).
- **Миграция** (только перечисленное в задаче): `orders.warehouse_id`/`warehouse_snapshot` + составной FK `on delete restrict` + check + индекс; настоящие `private.shop_open_warehouse_orders`, `private.warehouse_has_orders`; новый приватный помощник `private.order_restore_warehouse(shop, order_warehouse)` (одно место с правилами возврата для обеих функций отмены); `admin_delete_warehouse` (+ замок строк остатков); `create_order_v2` с `p_warehouse_id uuid default null` последним (старая сигнатура удалена в той же миграции); `order_to_json`; `admin_set_order_status`; `private.cancel_open_test_orders`; `platform_create_demo_shop`.
- **Гонка удаления склада — важный результат (см. «Отклонения»):** тест из задачи («`admin_set_variant_warehouse_stock` ∥ `admin_delete_warehouse`») проходит и **без** исправления; я добавила второй тест, который без исправления падает, и показала это.
- **Часть D:** `infra/scripts/ci-sync-src.sh` пропускает удалённые, но не проиндексированные пути (сообщение в stderr), пустой список даёт `die`.
- **Часть B:** манифест (`infra/migrations.sha256`, `migration-integrity-manifest.ts`), стадия 5C в `migration-plan.ts`, числа 24 → 25 в тестах, юнит-тесты структуры; `function-privileges` (ключ новой сигнатуры, 12 типов); `database.types.ts` — **вручную** (`orders.warehouse_id/warehouse_snapshot` в Row/Insert/Update, `create_order_v2` с необязательным `p_warehouse_id`).

## Изменённые файлы (строки этой задачи)
- `supabase/migrations/20261208090100_warehouses_orders.sql` — новая миграция (742 строки, hash `fe65c2fe…05de`).
- `infra/migrations.sha256`, `scripts/lib/migration-integrity-manifest.ts`, `scripts/lib/migration-plan.ts`, `scripts/lib/migration-plan.test.ts`, `scripts/lib/migration-integrity.test.ts` — манифест, стадия 5C, юнит-тесты структуры (в т.ч. «функция = прежняя + только ветка склада» для всех шести).
- `src/lib/database.types.ts` — вручную (см. выше).
- `tests/integration/function-privileges.test.ts` — ключ новой сигнатуры `create_order_v2`.
- `tests/integration/security/warehouse-orders.test.ts` — новый (34 теста).
- `tests/integration/warehouses.test.ts` — подмена функции удалена, настоящие `warehouse_in_use`/`open_warehouse_orders` (усиление).
- `infra/scripts/ci-sync-src.sh` — часть D.
- `supabase/functions/`, существующие миграции, `src/` кроме `database.types.ts` — **не менялись**.

## Чек-лист `CLAUDE.md` §3 (письменно, по фактам хода)
1. Каталог `D:\VPSlocalappshablon`. 2. `origin` — VPSlocalappshablon. 3. Compose-проект записи — только `vpslocalappshablon-ci`. 4. PostgreSQL — контейнер CI-БД `supabase_db_vpslocalappshablon` (скрипт применения проверяет метку проекта `vpslocalappshablon-ci` и отказывает иначе). 5. Изменялась только CI-БД. 6–8. Совпадений с оригиналом, старого ref и production-ключей нет. 9. Webhook Telegram не затрагивался (CI-стек, боты не подключались). 10. Рабочие контейнеры `vpslocalappshablon-*` остались `Up` (12 дней), их не трогали.

## Проверки (только реально выполненные)
| Команда | Результат |
| --- | --- |
| `pnpm check` (lint, typecheck, `vitest run`, tenant-names) | зелёный: 105 файлов, 1929 тестов, 0 падений; запущен на финальном дереве, после него код не менялся |
| `pnpm check:migration-integrity` | `all 25 reviewed migration file(s) … match` (5C 1) |
| `pnpm vps:migration-manifest --check` | `OK infra/migrations.sha256 matches 25 reviewed migration(s)` |
| `pnpm test scripts/lib/migration-integrity.test.ts scripts/lib/migration-plan.test.ts` | 2 файла, 60 тестов зелёные |
| `ci-sync-src.sh` (реальный, без копии; дерево с удалённым непроиндексированным `DashboardPage.tsx`) | `exit=0`, `skipped (deleted, not staged): src/features/admin/pages/DashboardPage.tsx`, `sending 625 files`, `source synced`; `STOPPED` нет (за задачу запускался несколько раз, копии скрипта не использовались) |
| CI: миграция применена к CI-БД | ledger 24 → 25, одна перегрузка `create_order_v2` (12 арг.). Файл правился после первого применения дважды (UPDATE без WHERE — см. «Отклонения»; возврат `admin_delete_warehouse`), поэтому **перенакатывалась одной транзакцией** по PLAYBOOK §3 (drop только своих столбцов `orders`, 12-арг. `create_order_v2`, возврат старой 11-арг., повтор файла целиком; ledger остался 25, sha проверялся скриптом по манифесту) |
| CI: `warehouse-orders` + `warehouses` (w2) | 2 файла, 78/78 (первый прогон w1: 24 падения из-за UPDATE без WHERE в моей ветке `create_order_v2`; исправлено и перепрогнано) |
| CI: гонка до/после (w4, w5 без исправления → w6 с исправлением), фильтр `-t delete` | **без исправления:** 1 failed / 6 passed — упал новый тест «delete ∥ запись остатка без журнала» (`expected null to be 'warehouse_has_stock'`: удаление прошло, 7 шт. потеряны каскадом); **с исправлением:** 7/7 passed |
| CI: узкий набор n1 (23 файла из части E) | **23 файла, 377 тестов, 0 падений**, 1146 с, лог `logs/ci-0042-n1.log` |
| CI: **полный набор f1** (один раз, на финальном дереве) | **33 файла, 529 тестов, 0 падений**, 1439 с, лог `logs/ci-0042-f1.log` (добавлен в `logs/ci-integration.log`) |
| `ci-stack.sh stop`, watchdog остановлен | контейнеры CI остановлены; `docker ps`: только рабочие `vpslocalappshablon-*` (`Up 12 days`, `functions` `Up 41 hours`), все healthy |
| Рабочая БД read-only, ДО (начало сессии) и ПОСЛЕ | одинаково: `shops=3 platform_admins=1 auth.users=10 ledger=23 last=20261202090000 warehouse_tables=0 orders.warehouse_id=0` |

### Диффы переопределённых функций против прежних версий (только ветки склада; `git diff --no-index -U0`)
Все также зафиксированы юнит-тестами (`migration-integrity.test.ts`, блок 5C): «удалено = ровно эти строки, остальные на своих местах».
- **`admin_delete_warehouse`** (0041 → 0042): `+ perform 1 from public.variant_warehouse_stock s where s.warehouse_id = p_warehouse_id order by s.variant_id for update;` — после замка строки склада, до проверки `quantity > 0`. Больше ничего.
- **`order_to_json`** (4B → 0042): `+ || case when o.warehouse_id is not null then jsonb_build_object('warehouse_id', …, 'warehouse', o.warehouse_snapshot) else '{}'::jsonb end`. Удалённых строк нет.
- **`create_order_v2`** (4B → 0042): параметр `p_warehouse_id uuid default null`; `v_multi`, `v_wh`; блок «флаг читается ПОСЛЕ блокировки вариантов» (`warehouse_required` → `warehouse_unavailable`, блокировка строк остатков `order by variant_id for update of s`, подмена `stock_quantity` в `checkout_priced` остатком склада, `where k.variant_id is not null`); `warehouse_id`/`warehouse_snapshot` в `insert into orders`; ветка списания `if v_multi … else <прежний update>`; `sync_variant_total` при `v_multi`; `warehouse_id` в движении `checkout`. Повтор по ключу отвечает **раньше** проверки склада (тест порядка в юнит-тесте + CI-тест на отключённый после заказа склад).
- **`admin_set_order_status`** (`20261014090200` → 0042): `v_target`; блокировка вариантов заказа по `id`, затем `private.order_restore_warehouse(...)`; `warehouse_id` в движении `cancel_restore`; `if v_target is not null then upsert в склад + sync_variant_total else <прежний update>`.
- **`private.cancel_open_test_orders`** (`20261030090000` → 0042): то же, плюс `select … o.shop_id, o.warehouse_id`.
- **`platform_create_demo_shop`** (4B → 0042): `multi_warehouse` в списке столбцов и значений; один блок `if v_tpl.multi_warehouse then` (склады с новыми id через `demo_map`, остатки по карте вариантов).
- `private.shop_delete_begin` **не переопределялась** (тест: очистка 0041 удаляет заказы до складов; удаление DEMO- и обычного магазина с заказами на складе — зелёные на CI, `shop_leftover_rows` пуст).

### Совместимость и привилегии
- Edge `checkout/index.ts` (стр. 143) вызывает `create_order_v2` через `rpc(...)` с **именованными** аргументами; новый параметр с умолчанием правок не требует. `checkout.test.ts` и `checkout-*` зелёные на новой сигнатуре без правок Edge.
- Привилегии новой сигнатуры: `revoke all … from public, anon, authenticated`, `grant execute … to service_role`; подделка прямого вызова (`forgedCreateOrderArgs`) отказывает (файл `function-privileges` зелёный).
- Приватность: анонимы, покупатели, чужой владелец не читают заказы и `warehouse_snapshot`; владелец и менеджер магазина — читают (`orders_member_read`, новые столбцы без новых `grant`); тест `rights and privacy` зелёный.

### Пункт 9: `git grep inventory_movements -- src supabase/functions scripts`
`src/`, `supabase/functions/` — **0 совпадений**; `scripts/` — только `scripts/lib/migration-integrity.test.ts` (проверки структуры миграции 0041). **Читателей, сверяющих сумму `delta` с остатком, нет**; движения `warehouse_seed`/`warehouse_collapse` ничего не ломают. Починки не требуются.

## Критерии приёмки
- [x] `pnpm check`, `check:migration-integrity`, `vps:migration-manifest --check` зелёные — см. таблицу.
- [x] Миграция создаёт только перечисленное (юнит-тест «единственное изменение таблицы — один ALTER и один индекс; один drop функции; грантов клиентам нет»); применённые миграции, включая 0041, не менялись; диффы шести функций — только про склад (выше).
- [x] `warehouse-orders`, `warehouses` и 23 файла части E — зелёные на CI; полный набор один раз в конце: 33 файла / 529 тестов / 0 падений.
- [x] Тест гонки «delete ∥ …» **падает без исправления и проходит с ним** — но **не тот тест, который был в задаче** (см. «Отклонения»).
- [x] Магазин без опции: ответ `order_to_json` по набору ключей и значений прежний, отмена/склад в заказе пуст/клон DEMO без опции прежние (`warehouse-orders`, `demo-lifecycle`, `demo-profile` без правок — зелёные).
- [x] `ci-sync-src.sh` исправлен и реально отработал на дереве с удалённым непроиндексированным файлом, без копии.
- [x] Рабочая БД не менялась (до/после совпадают; ledger = 23, таблиц/столбцов склада нет), рабочие контейнеры `Up`.
- [x] `git status` — см. ниже.

## Скриншоты
Не требуется (серверная часть).

## Где ушло время
(точные только прогоны CI и `pnpm check` — по логам; остальное — оценка, метки времени в `PROGRESS.md` первой сессии неровные)
- Первая сессия (миграция, юнит-тесты, манифест, `ci-sync-src.sh`, тесты, первое применение на CI, w1 с поиском UPDATE без WHERE) — порядка 3 ч; отчёта не оставила, сессия оборвалась.
- Обрыв: пульс `PROGRESS.md` устарел на 73 мин до моего старта.
- Разбор состояния, «почему гонка не воспроизводится», возврат замка + новый тест + манифест + перенакатка → ≈ 30 мин.
- Узкий набор n1 → 19 мин (1146 с); полный набор f1 → 24 мин (1439 с); `pnpm check` → 2,2 мин (134 с).

## Не проверено и ограничения
- `pnpm check:edge-functions` не запускался: Deno 2.1.4 на этой машине нет; Edge-функции не менялись.
- `pnpm db:types` не запускался (нет локального Supabase): `database.types.ts` правился вручную, сверен с `pnpm typecheck`.
- Рабочая БД, выкатка и реальный Telegram — не затрагивались (выкатка — R3).
- Нагрузка/гонки проверены на CI-стеке с `CPUQuota=40%`; взаимоблокировки по сценариям из задачи (заказы ∥ перенос ∥ запись остатка ∥ отключение склада; отмены ∥ запись; выключение опции ∥ заказы) не воспроизвелись, но это не доказательство отсутствия на другом железе.

## Отклонения от задачи и принятые решения
1. **Гонка «delete ∥ set» из вердикта 0041 в описанном виде не воспроизводится — и всё равно требует исправления.** Тест `delete || set on a zero row` (параллельно `admin_set_variant_warehouse_stock` поднимает существующую нулевую строку) проходит **и без исправления**: журнал `inventory_movements.warehouse_id` (FK на склад) берёт у записывающего key-share замок на строку склада, и `admin_delete_warehouse` ждёт его на `select … for update`. Первая сессия, судя по следам в рабочем дереве (её временные скрипты убирали этот блок из генератора), убрала исправление из миграции, не оставив записи о причине; я его **вернула** (требование п. 3 задачи, дёшево и защищает от записи без строки журнала) и добавила тест `delete || a write of the stock row that leaves no journal line` (прямой `update variant_warehouse_stock … quantity = 7` в открытой транзакции): **без** замка он падает (удаление прошло, строка с 7 шт. удалена каскадом — итог ≠ сумме), **с** замком проходит. Это и есть показ «падает без исправления». Оба теста оставлены.
2. **Лишний частный помощник** `private.order_restore_warehouse` (не из задачи): единое место правил возврата для двух функций отмены, чтобы они не разошлись. Права — `revoke … from public, anon, authenticated`, ничего не выдаётся.
3. **Реальная ошибка в моей первой версии `create_order_v2`** (нашёл первый CI-прогон): `UPDATE pg_temp.checkout_priced` без `WHERE` отклоняется базой — добавлено `where k.variant_id is not null`. Тесты на сервере доказали исправление.
4. **Порядок «повтор по ключу — проверка склада»:** повтор отвечает раньше проверки склада, поэтому склад, отключённый после заказа, не ломает повторный запрос (тест на CI + проверка порядка в юнит-тесте).
5. **Нумерация разделов миграции** (1–7) — внутренняя; на поведение не влияет.

## Вопросы и блокеры к владельцу или управляющему
- Нет. Для выкатки (R3) миграция должна идти после 0041 (`20261208090000`) тем же релизом; рабочая БД сейчас на ledger 23.

## Состояние рабочего дерева
`git status --short` (строки этой задачи; остальное — накопленные изменения этапа 2 и протокола, не относящиеся к 0042):
```
 M infra/migrations.sha256
 M infra/scripts/ci-sync-src.sh
 M scripts/lib/migration-integrity-manifest.ts
 M scripts/lib/migration-integrity.test.ts
 M scripts/lib/migration-plan.test.ts
 M scripts/lib/migration-plan.ts
 M src/lib/database.types.ts
 M tests/integration/function-privileges.test.ts
?? supabase/migrations/20261208090100_warehouses_orders.sql
?? tests/integration/security/warehouse-orders.test.ts
?? tests/integration/warehouses.test.ts
?? agent-bridge/reports/0042-warehouses-sql-orders.a1.md
```
Временные `scratch0042-*` удалены (в корне нет ни одного `scratch*`). Ничего не закоммичено и не отправлено.

## Предложение следующего шага
0043 — Edge `checkout` (передача `warehouseId` из тела запроса в `p_warehouse_id`, коды `warehouse_required`/`warehouse_unavailable` → ответы) и затем выкатка R3 (0041 + 0042 одним релизом).
<!-- END -->
