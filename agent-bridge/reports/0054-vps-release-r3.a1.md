---
task: "0054"
attempt: 1
result: done
created: 2026-12-11
---

# Отчёт по задаче 0054, попытка 1

## Итог одной строки
R3 (несколько складов) выкачен на рабочий VPS: релиз `20261211T002003Z-c4d7ce1`, `release.sh` завершился `RELEASE … DONE` и `SMOKE PASSED` (21 проверка `OK`), применены ровно две миграции по порядку (`plan: mode=apply applied=23 pending=2`, ledger 23 → **25**), опция `multi_warehouse` выключена у 3 из 3 магазинов, счётчики до/после совпадают, схема PostgREST перезагрузилась сама в ту же секунду (`restart rest` не понадобился).

## Основание для записи
`owner_approval: standing`, `agent-bridge/GOALS.md`, «Режим автономной работы», п. 1. Писал только то, что перечислено в задаче:
- `backup.sh incr` → `backup/`;
- `ci-sync-src.sh`, `ci-stack.sh up|test|stop` и временный скрипт в `logs/` (удалён) — только CI-проект `vpslocalappshablon-ci`, служебные каталоги `ci-src/`, `incoming/`, `logs/`;
- `release.sh --skip-tests`: `releases/`, `scripts/`, `incoming/`, `volumes/functions/`, `www/`, перезапуск Edge-контейнера (делает `deploy-functions.sh`), `apply-migrations.sh` — **две** миграции `20261208090000_warehouses_core.sql` и `20261208090100_warehouses_orders.sql`.

Не делал: `restart rest` (не потребовался), включение опции, создание магазинов/складов/учёток/заказов, вызовы `admin_*` и `checkout`, ручной SQL с записью, правки `.env`/Caddyfile/firewall/SSH/DNS, правки кода. Значения `.env` и секреты не читал и не печатал.

## Чек-лист `CLAUDE.md` §3 (до первой записи; письменно)
Для CI-стека (`ci-sync-src.sh`, `ci-stack.sh`) и для `release.sh`:
1. **Проект/каталог:** `D:\VPSlocalappshablon`; на VPS `/opt/vpslocalappshablon` (CI — `ci-src/`, `ci-stack/`; рабочий стек — `supabase/`).
2. **Git remote:** `origin` = `https://github.com/hdjsjsdhdhhs-prog/VPSlocalappshablon.git` (fetch и push; `git remote -v`), единственный.
3. **Compose project:** CI — `vpslocalappshablon-ci` (`guard()` в `ci-stack.sh` отказывает при другом); рабочий — `vpslocalappshablon` (`docker compose -p vpslocalappshablon ps`: 10 контейнеров).
4. **PostgreSQL endpoint:** CI — своя БД в контейнере CI, порты 544xx на loopback; рабочая — unix-сокет контейнера `vpslocalappshablon-db` (строка `release.sh`: `target: db=postgres via unix-socket in container 3e5b60f3969f, project=vpslocalappshablon`).
5. **Какая база изменится:** CI — только CI-БД (в ней уже было 25 миграций: `CI database already has 25 migrations: leaving as is`); рабочая — `postgres` на этом VPS (PostgreSQL 17, `server_version_num=170006`), и только двумя перечисленными миграциями.
6. **Совпадения с оригиналом:** нет. `release.sh` проверил цель (`vps:release-guard`): `app.144-31-234-199.sslip.io` / `api.144-31-234-199.sslip.io`; каталог оригинала не открывался.
7. **Старый Supabase ref:** не используется (проверка бандла `release.sh`: `OK bundle … no hosted Supabase project`; watchdog CI: `realurl=0` во всех выборках).
8. **Production credentials:** не использовались; CI-стек использует собственный `ci-stack/.env` (проверка `check_ci_env` в `ci-stack.sh up` прошла), ключ `ANON_KEY` рабочего стека `release.sh` берёт на VPS сам и в вывод не печатает.
9. **Telegram webhook:** не затронут. Код `telegram-webhook` выложен без изменений (хеш до = после), токены/webhook не менялись; CI использует мок Bot API на хосте.
10. **Работающие службы VPS:** CI-стек ограничен (CPUQuota 40 % у раннера, 1,6 vCPU у контейнеров); watchdog всё время наблюдал: `prod_running=10 prod_unhealthy=0`, ни одного `ABORT`. При выкатке перезапущен только `vpslocalappshablon-functions`; остальные 9 контейнеров — `Up 13 days`, `RestartCount=0`.

## Что сделано
1. Прочитал задачу, `PLAYBOOK.md`, образец 0040; сверил разрешение в `GOALS.md`.
2. Read-only осмотр VPS до записей (одним заходом).
3. Локально: `pnpm check`, `check:migration-integrity`, `vps:migration-manifest --check`.
4. `ci-sync-src.sh`, один `ci-stack.sh up`, полный `ci-stack.sh test`, `ci-stack.sh stop` (в фоне, с watchdog).
5. `backup.sh incr` — `ok` до выкатки.
6. `release.sh --skip-tests`.
7. Read-only проверки после, `curl` с этой машины, сверка LF-хешей функций с репозиторием.

## Изменённые файлы
- `agent-bridge/reports/0054-vps-release-r3.a1.md` — этот отчёт. Код, миграции, тесты не правились.
- Временные `scratch0054-pre.sh`, `scratch0054-ci.sh`, `scratch0054-post.sh`, `scratch0054-hash.mjs` в корне удалены до `release.sh` (кроме post/hash — они созданы после и тоже удалены); `dir /b scratch*` — пусто; в `GIT_STATUS` релиза строк со `scratch` — **0**. Копия `scratch0054-ci.sh` на VPS (`logs/`) удалена. `dist/` пересобран (игнорируется Git).
- Логи вне репозитория: `C:\Temp\pre-0054.log`, `check-0054.log`, `cisync-0054.log`, `backup-0054.log`, `release-0054.log`, `post-0054.log`, `localhash-0054.log`, `curl-0054.log`; на VPS `logs/ci-integration-0054.log`, `ci-watchdog-0054.log`, `ci-run-0054.status`, `ci-up-0054.log`.

## Проверки (только реально выполненные)

### До выкатки
| Что | Результат |
| --- | --- |
| Осмотр VPS (`ssh` с `StrictHostKeyChecking=yes`, `known_hosts` владельца; хост принят) | `www/current` → `releases/20261207T175751Z-c4d7ce1` (как ожидалось); 10 контейнеров healthy/Up (`functions` 3 дня, остальные 13), `RestartCount=0` у всех; `/` 79 ГБ, занято 14 ГБ (19 %); бэкап `incr` `2026-12-10T23:30:03Z` `ok:true`, `offsite: not-configured` |
| SQL с `default_transaction_read_only=on` | `shops=3`, `shop_memberships=4`, `platform_admins=1`, `auth.users=10`, `products=21`, `product_variants=42`, `sum(stock_quantity)=359`, `orders=0`, `inventory_movements=37`; остатки: `in_stock 31`, `low_stock 6`, `out_of_stock 5`; ledger **23**, последняя `20261202090000`; `appearance` у 0 магазинов; `not is_valid_theme(theme_config)` = 0 |
| Состояние «до» | `to_regclass('public.shop_warehouses')` и `…variant_warehouse_stock` — пусто; `shops.multi_warehouse` — нет; столбцов склада в `orders`/`inventory_movements` нет; `create_order_v2` — одна перегрузка, **11** аргументов (последний `p_expected_total_minor bigint`) |
| Права «до» (`anon`/`authenticated`/`service_role`) | `admin_set_order_status` f/t/t; `admin_set_variant_stock` f/t/t; `create_order_v2` f/f/t; `order_to_json` f/f/t; `platform_create_demo_shop` f/f/t; `has_schema_privilege` на `private`: anon f, authenticated f |
| Event trigger'ы | `pgrst_ddl_watch` и `pgrst_drop_watch` **есть** (плюс `issue_graphql_placeholder`, `issue_pg_cron_access`, `issue_pg_graphql_access`, `issue_pg_net_access`); последняя перезагрузка схемы `rest` — 02.12 11:07 |
| LF-хеши функций (первые 16 символов, итог по каталогу) | `checkout/index.ts bce4ad71a3971778` (итог `cdeab4ebab9aa57b`); `_shared` итог `975b6682ac60076a`; `my-orders 8389727f2b063fc3`, `notification-settings a1853860fcfa5a9d`, `platform-admin 18f6f037b7866766`, `bot-connection 0d1ad3d257ac31f4`, `telegram-webhook d3e40c6b6b126004` |
| `pnpm check` | lint и `tsc -b` чисты; **152 файла / 2662 теста прошли** (как ожидалось); `check:tenant-names` ✔ (26 строк в 226 файлах) |
| `pnpm check:migration-integrity` | `all 25 reviewed migration file(s) … match the approved SHA-256 (baseline 11, 3A 5, 3B 4, 4A 1, 4B 1, 5A 1, 5B 1, 5C 1)` |
| `pnpm vps:migration-manifest --check` | `OK infra/migrations.sha256 matches 25 reviewed migration(s)` |
| `where deno` / `pnpm check:edge-functions` | Deno 2.1.4 не найден → **не проверено** (команда не запускалась) |
| `git status --short -- supabase infra tenants` | 11 строк: `infra/migrations.sha256`, `infra/scripts/ci-sync-src.sh`, 5 файлов `supabase/functions/_shared`/`checkout` (правки 0043), 2 новые миграции, 2 новых файла `_shared/checkout-request-hash*` — всё из принятых задач 0041–0043 |
| **Полный CI-набор** (`ci-sync-src.sh` → один `up` → `test` без аргументов → `stop`) | `up` rc=0 (23:52:30Z–23:54:44Z); `test` rc=0, 23:54:44Z–00:18:51Z; **`Test Files 36 passed (36)`, `Tests 565 passed (565)`**, `Duration 1441.36s`; `stop` rc=0, CI-контейнеров после — 0. `platform-admin-mfa` не упал, повтор не понадобился. Watchdog: 109 замеров, `min_mem_avail=4781MB`, `max_load5=2.71`, `peak_host_cpu=62%`, `ABORT`=0, `prod_running=10 prod_unhealthy=0` |
| `backup.sh incr` (запись) | `done (incr) in 1s`, `backup-rc=0`; `status.json`: `{"ok":true,"mode":"incr","at":"2026-12-11T00:19:22Z","seconds":1,"offsite":"not-configured","repo_size":"72M"}` — **до** выкатки (`uploaded release` — 00:20:03Z). Кроме того `apply-migrations.sh` сам записал строку `backup before migrating existing data` (00:20:17Z) |

### Выкатка
`release.sh --skip-tests` (Git Bash; `HOME`/`USERPROFILE` = `C:\Users\Zhenya`, `VPS_HOST`, `VPS_KEY` — только в окружении этого процесса; отпечаток хоста не отключал). `--skip-tests`: `pnpm check` (2662 теста) зелёный на том же дереве непосредственно перед этим и полный CI на нём же; дерево между ними не менялось (создавались только `scratch0054-*`, удалены до `release.sh`). Первая попытка прошла, повторов не было. Ключевые строки (`C:\Temp\release-0054.log`):
- `uploaded release 20261211T002003Z-c4d7ce1`;
- `integrity ok: 25 files match migrations.sha256`, **`plan: mode=apply applied=23 pending=2 public_objects=88`**;
- `apply 20261208090000_warehouses_core.sql` (00:20:24Z), затем `apply 20261208090100_warehouses_orders.sql` (00:20:25Z), `done: 25/25 migrations recorded`, `public tables: 13, with RLS: 13`;
- `functions copied: _shared checkout my-orders notification-settings platform-admin bot-connection telegram-webhook`, контейнер `functions` перезапущен, шесть проверок `GET -> 405`, `functions deployed and answering`;
- `frontend: current -> releases/20261211T002003Z-c4d7ce1`;
- 21 проверка `OK` (shell `/` 200, SPA-фолбэк 200, auth 200, витринный запрос под anon 200, OpenAPI не открыт 403, без ключа 401, storage 200, функции 405, `checkout` без `initData` 401, Studio/auth admin/S3/pg-meta/realtime/служебные функции/`_shared` закрыты 404);
- `SMOKE PASSED`; `RELEASE 20261211T002003Z-c4d7ce1 DONE: https://app.144-31-234-199.sslip.io`; `release-rc=0`.

### После выкатки (read-only; `C:\Temp\post-0054.log`, `scratch0054-post.sh` по SSH)
| Что | Результат |
| --- | --- |
| Релиз | `www/current` → `/opt/vpslocalappshablon/supabase/www/releases/20261211T002003Z-c4d7ce1`; `GIT_COMMIT` = `c4d7ce1cb05b943ee5e12f47cc02419e5a29f4be` (= HEAD); `GIT_STATUS` — 388 строк (незакоммиченный этап 2 и файлы владельца), строк `scratch` — 0 |
| Сервисы | 10 из 10 healthy/Up; `functions` — `Up 49 seconds (healthy)`, `StartedAt 00:20:37Z`; остальные 9 — `Up 13 days`, `RestartCount=0` у всех; `df -h /opt`: 79 ГБ, занято 14 ГБ (19 %) |
| Ledger | **25**, последние три: `20261208090100 warehouses_orders`, `20261208090000 warehouses_core`, `20261202090000 platform_shop_marks`; `logs/migrations.log`: обе применены, ошибок нет |
| Счётчики до → после | `shops 3→3`, `shop_memberships 4→4`, `platform_admins 1→1`, `auth.users 10→10`, `products 21→21`, `product_variants 42→42`, `sum_stock 359→359`, `orders 0→0`, `inventory_movements 37→37`; `in_stock 31`, `low_stock 6`, `out_of_stock 5` — без изменений; `appearance` 0→0; `not is_valid_theme` 0→0 |
| Новые таблицы | `shop_warehouses` и `variant_warehouse_stock`: `relrowsecurity = t`, `relforcerowsecurity = f`, **0 строк** в каждой |
| `shops.multi_warehouse` | `boolean`, умолчание `false`, `NOT NULL`; **`enabled = 0` из `total = 3`** |
| Столбцы склада | `orders.warehouse_id uuid`, `orders.warehouse_snapshot jsonb`, `inventory_movements.warehouse_id uuid`; заказов со складом 0 (`warehouse_id`) и 0 (`warehouse_snapshot`); движений со складом 0 |
| `CHECK` причин | `inventory_movements_reason_check`: `checkout, cancel_restore, admin_set, seed, admin_add, transfer_out, transfer_in, warehouse_seed, warehouse_collapse` — все пять новых причин есть |
| `create_order_v2` | **одна** перегрузка, 12 аргументов, последний `p_warehouse_id uuid`; 11-аргументной нет |
| Права после | Десять `admin_*` (`admin_set_multi_warehouse`, `admin_upsert_warehouse`, `admin_set_warehouse_active`, `admin_delete_warehouse`, `admin_reorder_warehouses`, `admin_set_variant_warehouse_stock`, `admin_add_variant_warehouse_stock`, `admin_transfer_variant_stock`, `admin_variant_warehouse_stock`, `admin_set_variant_stock`): anon **f**, authenticated **t**, service_role **t**, `PUBLIC` **f**. `create_order_v2` f/f/t; `order_to_json` f/f/t; `platform_create_demo_shop` f/f/t; `admin_set_order_status` f/t/t — **те же значения, что до**. `has_schema_privilege` на `private`: anon f, authenticated f — как до |
| Столбцовые права таблиц склада | `anon` и `authenticated`: у `shop_warehouses` — `SELECT` на `address, description, id, is_active, name, shop_id, sort_order`; у `variant_warehouse_stock` — `SELECT` на `shop_id, stock_status, variant_id, warehouse_id` (**`quantity` нет**); `INSERT/UPDATE/DELETE` нет (запрос по `table_privileges` для `anon`/`authenticated`/`PUBLIC` пуст) |
| Политики | `shop_warehouses_member_read` (SELECT, authenticated), `shop_warehouses_public_read` (SELECT, anon+authenticated), `variant_warehouse_stock_public_read` (SELECT, anon+authenticated) |
| `order_to_json` | **не вызвана**: в системе 0 заказов, вызов без актёра сделал бы лишнее. Вместо этого определение (`pg_get_functiondef`, строки со словом `warehouse`): `|| case when o.warehouse_id is not null then jsonb_build_object('warehouse_id', o.warehouse_id, 'warehouse', o.warehouse_snapshot) else '{}'::jsonb end` — ключи склада добавляются только при `warehouse_id is not null`. Ответ у реального заказа не проверялся |
| **Схема PostgREST** | `pgrst_ddl_watch`/`pgrst_drop_watch` были до выкатки. Журнал `rest`: `11/Dec/2026:00:20:25 +0000: Schema cache loaded 13 Relations, 16 Relationships, 85 RPCs …` (было 11 / 14 / 76 при последней перезагрузке 02.12) — это ровно секунда применения второй миграции (`apply … warehouses_orders` в 00:20:25Z). `restart rest` **не выполнялся**, окно, когда оформление могло падать, — не более секунды (миграция 00:20:24–00:20:25Z, перезагрузка 00:20:25Z) |
| 4xx/5xx по путям `shop_warehouses`, `variant_warehouse_stock`, `create_order_v2`, `/functions/v1/checkout` (журналы `rest`, `functions`, `caddy` за 3 часа) | `path_lines=0`, `errors=0` во всех трёх контейнерах (по этим путям запросов не было; трафика я не создавал). Журнал Caddy может быть неполон: это проверка по подстроке |
| Функции: LF-хеши VPS и репозитория (`node` с тем же алгоритмом) | `checkout` итог `cc5620c35fe4753c` (VPS = репозиторий; `index.ts fb4daf2de9332140`); `_shared` `959cfd3df1253feb` (VPS = репозиторий; изменились `checkout-request-hash.ts` — новый, `customer-notification.ts`, `order-notification.ts`); `my-orders 8389727f2b063fc3`, `notification-settings a1853860fcfa5a9d`, `platform-admin 18f6f037b7866766`, `bot-connection 0d1ad3d257ac31f4`, `telegram-webhook d3e40c6b6b126004` — **те же, что до**, и равны репозиторию (7 из 7 каталогов совпали; `*.test.ts` не сравнивались, `release.sh` их не выкладывает) |
| Строки интерфейса в `assets/*.js` (сумма `grep -F -c`) | `Сменить склад?` 1; `Склад больше недоступен. Выберите другой.` 1; `Выберите склад.` 1; `Остатки по складам` 1; `Несколько складов` 2; `Включить несколько складов?` 1; `Выключить несколько складов?` 1; `Добавить склад` 1; `Больше пяти складов нельзя.` 2; `Пополнить остаток` 1; `Перенести остаток` 1; `Покажем товары, которые есть в наличии именно там.` 1; `Показать заказы` 1; `Показать все склады` 1; `Без склада` 1; `Остаться` 2. Не найденных нет. Точные строки взяты из `WarehousesCard.tsx`, `warehouses-form.ts`, `WarehouseChoiceScreen.tsx`, `WarehouseSwitcher.tsx`, `StockBlock.tsx`, `AddStockDialog.tsx`, `TransferStockDialog.tsx`, `checkout-errors`/тестов |
| `cdn.jsdelivr` в `assets/*.js` | 2 вхождения, как в R1/R2 |
| Публично (`curl.exe`, без входа, с этой машины) | `GET /` → 200 `text/html`; `/builder-preview` → 200 `text/html`; `/s/noir-vapor/`, `/s/mint-lab/`, `/s/pilot-shop-001/` (три существующих магазина) → 200 `text/html` (это ответ оболочки приложения, данные витрины в нём не проверялись); `woff2` (Manrope кириллица 7872 Б, Unbounded латиница 20952 Б, Oswald латиница 12740 Б) → 200 `font/woff2` с размерами из R2; `BuilderPreviewPage-oX_AHHQo.js` → 200 `text/javascript` (3432 Б); `index-DDG4AV3T.css` → 200 `text/css` |

## Критерии приёмки
- [x] 10 пунктов чек-листа до записи; бэкап `ok` (00:19:22Z) до выкатки (00:20:03Z) — «Проверки», `backup.sh`.
- [x] `pnpm check` (2662 / 152 файла), `check:migration-integrity` (25), `vps:migration-manifest --check` зелёные; `check:edge-functions` — **не проверено** (нет Deno 2.1.4), сказано прямо.
- [x] Полный набор на CI на финальном дереве: 36 файлов / 565 тестов, все зелёные, лог на VPS `logs/ci-integration-0054.log`; повтор `platform-admin-mfa` не понадобился.
- [x] `RELEASE 20261211T002003Z-c4d7ce1 DONE`, `SMOKE PASSED`; применены ровно две миграции по порядку; ledger 23 → 25; `www/current` → новый релиз.
- [x] Схема после: таблицы есть, RLS включена, 0 строк; `multi_warehouse` у 0 магазинов из 3; склад у существующих заказов — заказов нет (0), столбцы есть, ненулевых 0; `create_order_v2` — одна перегрузка, 12 аргументов.
- [x] Права после по п. 6: `admin_*` — authenticated/service_role, не anon/PUBLIC; `create_order_v2` — только `service_role`; столбцы таблиц склада — только `SELECT`, без `quantity`; остальные функции — как до.
- [x] Счётчики и разбивка остатков до/после совпадают; `appearance`, `is_valid_theme` — как до; магазинов, учёток, пометок не создавалось.
- [x] PostgREST: строка `Schema cache loaded 13 Relations, … 85 RPCs` в 00:20:25Z приведена; `restart rest` не нужен; 4xx/5xx по затронутым путям — 0 (запросов не было).
- [x] Функции на VPS: `checkout` и `_shared` равны репозиторию, остальные пять — как до.
- [x] Строки интерфейса найдены (16 из 16, `grep -c` выше); `cdn.jsdelivr` = 2; публичные адреса — 200.
- [ ] `order_to_json` у **существующего заказа** — не выполнено по причине «заказов нет» (0); приведено определение функции (допустимо по формулировке задачи: «не вызвано» с причиной).
- [x] Список команд ниже; `git status --short` ниже; `scratch0054-*` удалены.
- [x] Инструкция владельцу ниже; что не проверено — перечислено.

## Выполненные команды
Чтение (VPS, `ssh` по `known_hosts` владельца, `StrictHostKeyChecking=yes`, один заход на скрипт): `readlink -f`, `docker compose ps`, `docker inspect`, `docker logs … | grep`, `df -h`, `cat backup/status.json`, `tail logs/*.log`, `psql` с `default_transaction_read_only=on` (только `select`: счётчики, `information_schema`, `pg_proc`, `pg_policies`, `pg_event_trigger`, `pg_get_functiondef`, `pg_get_constraintdef`, `has_function_privilege`), `find … | sha256sum`, `grep -F -c/-o` по `assets/`. С этой машины: `curl.exe`, `node` (LF-хеши), `pnpm check`, `pnpm check:migration-integrity`, `pnpm vps:migration-manifest --check`, `git status`, `git remote -v`.

**Запись (отмечено):**
1. `bash infra/scripts/ci-sync-src.sh` — `ci-src/`, `incoming/` (служебные каталоги CI).
2. `cat > /opt/vpslocalappshablon/logs/scratch0054-ci.sh` и `nohup bash …` — запуск фонового прогона; затем `rm -f` этого файла.
3. `ci-stack.sh up`, `ci-stack.sh test`, `ci-stack.sh stop` + `ci-watchdog.sh run` — только проект `vpslocalappshablon-ci`.
4. `ssh … /opt/vpslocalappshablon/scripts/backup.sh incr` — `backup/`.
5. `bash infra/scripts/release.sh --skip-tests` — загрузка релиза, `scripts/`, `apply-migrations.sh` (**две миграции**), `deploy-functions.sh` (+ перезапуск контейнера `functions`), `deploy-frontend.sh`, `smoke.sh`.

## Где ушло время
- Чтение задачи, образцов, осмотр VPS (с одной ошибкой скрипта — `docker exec -i` съел остаток stdin, PLAYBOOK §2) ≈ 10 мин; `pnpm check` + integrity + manifest ≈ 4 мин.
- CI: `ci-sync-src` 1 мин, `up` ≈ 2 мин, полный `test` 24 мин 5 с, `stop` 11 с; пока шёл прогон — подготовка инструкции и чтение текстов интерфейса ≈ 15 мин (параллельно).
- `backup.sh` 1 с; `release.sh` ≈ 50 с (с `--skip-tests`); post-проверки + `curl` + хеши ≈ 8 мин; отчёт ≈ 15 мин.
- Потеря ≈ 3 мин: многострочные команды в `run_command` выполняют только первую строку (для шагов нужен `&` в одной строке), и `ssh` с `&` внутри кавычек удерживал канал до таймаута.

## Не проверено и ограничения
- **Весь путь «опция включена»** на живой системе (включение, склады, остатки, витрина с выбором склада, корзина, заказ со складом, отмена с возвратом на тот же склад): нужны вход под владельцем и подписанные данные Telegram бота магазина; DEMO-магазины заказы не принимают; включать опцию нельзя по границам задачи. Покрыто только CI (565 тестов, из них `warehouses`, `warehouse-orders`, `checkout-warehouse`, `storefront-cart-warehouse`, `storefront-warehouse-catalog`) и строками бандла.
- **`order_to_json` у реального заказа** — заказов нет, функция не вызывалась; проверено только определение.
- **`e2e/warehouse-order-flow.spec.ts`** не запускался (нужны Docker и локальный Supabase).
- **Вид интерфейса в браузере** (в том числе на телефоне, через Telegram) не смотрел: наличие нового интерфейса подтверждено строками бандла, а не показом. Страницы `/s/<slug>/` дали 200 как оболочка приложения; данные витрины в браузере не проверялись.
- **`pnpm check:edge-functions`** не запускался (нет Deno 2.1.4). Заменой — 7 из 7 совпадений LF-хешей функций, `SMOKE PASSED` и CI-прогон интеграционных тестов checkout; это не типовая проверка.
- **`release.sh --skip-tests`**: набор `pnpm test` внутри `release.sh` не гонялся (зелёный `pnpm check` на том же дереве непосредственно до этого).
- Журнал Caddy для «5xx по путям» проверен по подстроке, формат записи не разбирал; трафика к `checkout` не было, поэтому ноль — ожидаемый.
- Off-site-копия бэкапа не настроена (`offsite: not-configured`), локальная копия на том же VPS не защищает от потери сервера (известное ограничение проекта).
- Релиз ≠ коммит: `GIT_COMMIT` = HEAD, но релиз собран из рабочего дерева (388 строк `GIT_STATUS`).

## Отклонения от задачи и принятые решения
- `order_to_json` не вызывал (заказов 0); см. выше — приведено определение.
- `GIT_COMMIT`/`GIT_STATUS` взяты из `releases/<id>/` (в `www/current` их нет).
- Скрипты названы `scratch0054-*` (маска `adhoc*.sh` недоступна инструменту записи); `scratch0054-pre.sh` удалён до CI, `scratch0054-ci.sh` — до `release.sh`; `post` и `hash` созданы после выкатки и тоже удалены.
- Временный скрипт запуска CI положил в `logs/` на VPS (разрешённый служебный каталог) и удалил после прогона.
- Хеш `_shared` и других сверил итоговым значением (хеш списка «файл + 16 символов хеша»), как в 0040, а не `sha256sum` по каждому полному файлу.

## Вопросы и блокеры к владельцу или управляющему
- Нет. Приёмка R3 — владельцем по инструкции ниже.

## Инструкция владельцу для приёмки R3 (без секретов)
Сайт `https://app.144-31-234-199.sslip.io/admin` уже работает с новой версией. Вход как обычно: e-mail и пароль администратора, затем код из приложения-аутентификатора. Если страница выглядит по-старому, обновите её с очисткой кеша (Ctrl+F5; на телефоне закройте вкладку и откройте заново). Сейчас опция «Несколько складов» **выключена у всех трёх магазинов**, и пока вы её не включите, ничего у покупателей не меняется.

**Важно.** Если включить опцию на магазине с настоящими покупателями, они увидят экран выбора склада. Для пробы лучше взять магазин без живых покупателей, либо включить на короткое время и сразу вернуть (шаг 11).

1. **Включение.** Войдите, откройте магазин, затем раздел «Склады и получение». Под способами получения есть карточка «Несколько складов» с переключателем. Пока он выключен, рядом есть строка «Что произойдёт при включении» (раскрывается).
2. Включите переключатель. Откроется окно **«Включить несколько складов?»**: «Сейчас весь остаток будет записан на склад «Основной склад». Потом его можно перенести на другие склады. Покупатель при входе выберет склад.» Кнопки «Отмена» и «Включить». Нажмите «Включить»: появится сообщение «Несколько складов включены», в карточке будет склад «Основной склад» и его остаток в штуках. Весь текущий остаток товаров теперь лежит на нём.
3. **Склады.** Нажмите «Добавить склад»: окно «Новый склад» с полями «Название», «Адрес», «Часы и как найти», кнопки «Отмена» и «Добавить». Добавьте второй склад (после этого видно «2 из 5»; больше пяти складов нельзя). У каждого склада есть стрелки «Поднять»/«Опустить» (порядок склада в списке покупателя), карандаш «Изменить» (окно «Склад», кнопка «Сохранить»; там же «Удалить склад», если на нём нет остатка и заказов) и кнопка «Отключить»/«Включить». Единственный активный склад отключить нельзя — под ним будет подсказка.
4. **Остатки товара.** «Товары» → любой товар. Вместо одного поля «Остаток» у каждого варианта блок **«Остатки по складам»**: поле на каждый склад и итог «Всего». Рядом кнопки **«Пополнить»** (окно «Пополнить остаток»: выберите склад и сколько добавить) и **«Перенести»** (окно «Перенести остаток»: откуда, куда, сколько; «Всего» не меняется; без двух складов кнопка недоступна с подсказкой «Нужно два склада.»). Попробуйте создать новый товар: остатки в нём тоже вводятся по складам. После сохранения проверьте итоговое число.
5. **Список товаров.** Над списком появилось поле **«Склад»**: «Все склады» или один склад — число в столбце остатка меняется на остаток этого склада. При «Все склады» под числом строка вида «по складам: 40 · 14 · 0». Сортировка «Мало на складе» тоже идёт по выбранному складу.
6. **Витрина** (откройте магазин на телефоне через Telegram, как покупатель; при двух активных складах). При входе — экран **«Выберите склад»** («Покажем товары, которые есть в наличии именно там.»), первый склад выбран заранее, внизу кнопка «Продолжить». Если активен только один склад, выбора нет вовсе.
7. На главной над поиском появится кнопка «Склад: <название>. Сменить»; она открывает панель «Склад». В каталоге **только то, что есть в наличии на выбранном складе**. Если на складе ничего нет: «На складе «…» пока ничего нет. Выберите другой склад.»
8. **Корзина и смена склада.** Положите товар в корзину и смените склад: появится окно **«Сменить склад?»** («Корзина привязана к складу. Проверим наличие на «…»: чего нет — уберём, чего меньше — уменьшим.»), кнопки «Сменить» и «Остаться». После смены в корзине будет сообщение вида «На складе «…» нет части товаров: убрано позиций — N, уменьшено — M. Проверьте корзину.» Оформите заказ: на экране «Заказ отправлен» должна быть строка «Склад: <название>».
9. **Админка → «Заказы».** У заказа строка со складом, над списком — поле «Склад» («Все склады», названия, «Без склада»; на телефоне есть кнопка «Показать все склады»). Уведомление о заказе в Telegram содержит строку «Склад: …». Отмена заказа: текст подтверждения «Товары вернутся на склад «…». Действие нельзя отменить.» — после отмены остаток должен вернуться **на тот же склад** (проверьте в карточке товара).
10. **Профиль покупателя** (в витрине): у заказа под способом получения «Склад: <название> · <адрес>».
11. **Вернуть как было.** «Склады и получение» → выключите переключатель. Окно **«Выключить несколько складов?»**: «Остатки всех складов сложатся в одно число по каждому товару. Распределение по складам не сохранится. Покупатели перестанут выбирать склад.» («Отмена» / «Выключить»). Склады как записи остаются, но распределение остатков пропадает, остаётся сумма. Если есть открытые заказы по складам, сервер откажет, а в окне будет ссылка «Показать заказы» — закройте или отмените их и повторите. После выключения витрина должна быть как до пробы (без выбора склада, прежний каталог), остатки товаров — суммой по складам.

Что я проверить не мог: весь этот путь на живой системе, вход под владельцем (пароль и TOTP), вид на телефоне, заказ через настоящего бота, `e2e/warehouse-order-flow.spec.ts`. Сервер и миграции проверены по CI (565 тестов) и по состоянию рабочей БД после выкатки. Если что-то не так — пришлите скриншот, название магазина и шаг.

## Состояние рабочего дерева
`git status --short`: 388 строк до создания этого отчёта (то же накопленное дерево этапа 2 и файлы владельца, что в `GIT_STATUS` релиза); новое в этой задаче — только файл `agent-bridge/reports/0054-vps-release-r3.a1.md` (и `agent-bridge/PROGRESS.md`, он уже был неотслеживаемым). Для `supabase/`, `infra/`, `tenants/` — те же 11 строк (принятые 0041–0043), мои правки отсутствуют. `scratch0054-*` в корне нет. Игнорируемый `dist/` пересобран.
Ничего не закоммичено и не отправлено.

## Предложение следующего шага
(решает управляющий) Приёмка R3 владельцем по инструкции выше. Дальше — по плану. Для `PLAYBOOK.md`: (1) многострочные команды `run_command` исполняют только первую строку — использовать `&`; (2) `docker exec -i` в скрипте, поданном через stdin, съедает остаток скрипта — в `scratch*-pre.sh` для `psql -c` флаг `-i` не нужен.
<!-- END -->
