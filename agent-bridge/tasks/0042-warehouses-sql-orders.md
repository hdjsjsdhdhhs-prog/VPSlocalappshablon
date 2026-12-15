---
id: "0042"
title: UX-3 — SQL, часть 2: заказы по складам (оформление, отмена, ответ заказа, клон DEMO), гонка удаления склада, починка ci-sync-src
created: 2026-12-09
owner_approval: standing
---

# Задача 0042: миграция `warehouses_orders` + тесты на CI-стеке + малая починка `ci-sync-src.sh`

`owner_approval: standing` — **только** в части CI-стека (как в 0041, см. «Границы»). **Рабочую (production) БД не менять, миграцию на неё не применять** — это выкатка R3.

## Цель
Цель UX-3 (`agent-bridge/GOALS.md`), критерии 3 (заказ списывает со склада, отмена возвращает на тот же склад, отказ при нехватке), 5 (магазины без опции — ответы прежние), 6–7 (приватность, миграция, интеграционные тесты). После задачи: в базе заказ знает свой склад; `create_order_v2` принимает склад и списывает с него; отмена возвращает остаток правильно; ответ `order_to_json` и клон DEMO знают склады; закрыты хвосты 0041 (заглушки `shop_open_warehouse_orders`/`warehouse_has_orders`, гонка удаления склада). **Клиентский код, Edge-функции и интерфейс не трогаем** (Edge `checkout` — 0043).

## Контекст (прочитай сам, целиком; пересказ ниже неполный)
- Вердикт и отчёт прошлой задачи: `agent-bridge/reviews/0041-warehouses-sql-core.a1.md`, `agent-bridge/reports/0041-warehouses-sql-core.a1.md` (отклонения, паттерны блокировок, как гонять CI-стек).
- Проект: `agent-bridge/design/03-warehouses.md` **§1 (заказы), §2, §4 (весь, включая дополнение от 2026-12-09 про несовпадение режима заказа и флага), §5, §10**.
- Миграция 0041: `supabase/migrations/20261208090000_warehouses_core.sql` — **образец стиля и порядка блокировок**; не менять (применённый/манифестный файл; новое — в новой миграции).
- Файл новой миграции: `supabase/migrations/20261208090100_warehouses_orders.sql`.
- **Порядок блокировок (из 0041, обязателен):** `shops` (только `FOR NO KEY UPDATE`, и только там, где меняется набор складов/режим) → `product_variants` по `id` → `variant_warehouse_stock` по `(variant_id, warehouse_id)`. `create_order_v2` уже берёт варианты по `id`; строки остатков склада — после них, в порядке `variant_id`.
- Последние определения (проверь `git grep -n "create or replace function <имя>" supabase/migrations`, не более поздних переопределений нет — **подтверди**): `public.create_order_v2` и `public.order_to_json`, `public.platform_create_demo_shop` — `20261113090000_stage_4b_admin_discounts_broadcasts.sql` (≈ строки 45, 89, 341); `public.admin_set_order_status` — `20261014090200_order_functions.sql` (≈ 295–375); `private.cancel_open_test_orders` — `20261030090000_owner_change_security.sql` (≈ 146–185). **Возврат остатка при отмене есть ровно в двух местах** (`git grep -n "cancel_restore"` → эти две функции) — обновить оба.
- `orders`: статусы `new / confirmed / ready / completed / cancelled`; `stock_state in ('deducted','restored')`. Права: `grant select on public.orders to authenticated` + политика `orders_member_read` (`20261026090000`): новые столбцы читаются участниками автоматически; **проверь**, что анонимы/покупатели не получают строк заказов напрямую (как сейчас), и запиши.

## Что сделать

### Часть A. Миграция `20261208090100_warehouses_orders.sql` (по `design/03` §4; имена и коды ошибок не менять без записи в «Отклонения»)
1. **`orders`:** `warehouse_id uuid null`, `warehouse_snapshot jsonb null` (`{"name","address"}`), составной FK `(shop_id, warehouse_id) → shop_warehouses (shop_id, id) on delete restrict`, `check (warehouse_snapshot is null or warehouse_id is not null)`, индекс `(shop_id, warehouse_id) where warehouse_id is not null`. Столбцы **не** добавлять ни в какие `grant insert/update`. Убедись, что `private.shop_delete_begin` (0041) удаляет заказы **до** складов (так и есть) и `shop_leftover_rows` остаётся пустым — тест удаления магазина с заказами на складе (DEMO и обычный).
2. **Заглушки 0041 → настоящие:** `private.shop_open_warehouse_orders(p_shop_id)` = число заказов магазина с `warehouse_id is not null`, `status in ('new','confirmed','ready')`, `stock_state = 'deducted'`; `private.warehouse_has_orders(p_warehouse_id)` = существует заказ с этим складом. Переопределить `create or replace`, права как у прежних (`revoke … from public, anon, authenticated`).
3. **Исправление гонки `public.admin_delete_warehouse`** (находка 1 вердикта 0041): переопределить функцию — после блокировки строки склада и **до** проверки `quantity > 0` взять `select … from public.variant_warehouse_stock where warehouse_id = p_warehouse_id for update`; остальное — как в 0041 (дифф покажи). **Тест гонки «delete ∥ set»** (параллельно `admin_set_variant_warehouse_stock` поднимает существующую нулевую строку этого склада и `admin_delete_warehouse`): результат — либо удаление отказало `warehouse_has_stock`, либо удаление прошло, а запись отказала; **никогда** итог (`stock_quantity`) ≠ суммы активных складов. Покажи в отчёте, что тест **падает** без правки (временно откати переопределение на CI-БД и прогони, вернуть обратно) — иначе гонка не доказана.
4. **`public.create_order_v2`:** добавить `p_warehouse_id uuid default null` **последним** параметром; **старую сигнатуру удалить** `drop function public.create_order_v2(text, bigint, jsonb, jsonb, uuid, text, text, text, text, text, bigint)` в той же миграции (иначе «function is not unique»). Тело — копия последней версии + ветка склада (дифф против `20261113090000` покажи, он должен быть только про склад). Поведение:
   - магазин **без** опции — `p_warehouse_id` игнорируется (не ошибка), весь путь побайтно прежний (ответ и записи те же);
   - магазин **с** опцией: `p_warehouse_id is null` → `warehouse_required`; склад чужого магазина/несуществующий/отключённый → `warehouse_unavailable`; проверка остатка — по строке `(вариант, склад)` под `FOR UPDATE` (нет строки = 0), нехватка → `insufficient_stock` с тем же detail, что сейчас (`variant_id`, `available` — **остаток склада**); списание `update … set quantity = quantity - n where … and quantity >= n` + проверка `row_count`, затем `private.sync_variant_total`; движение `checkout` с `warehouse_id` и прежним шаблоном `operation_key`; заказ: `warehouse_id` и `warehouse_snapshot = {name, address}` на момент заказа;
   - **идемпотентность не ломается**: повтор с тем же ключом возвращает тот же заказ; где именно в функции проверяется склад относительно ветки повтора — реши по существующему коду и запиши (повтор не должен падать `warehouse_unavailable` из-за позднего отключения склада — запиши, как сделано, и покрой тестом);
   - привилегии новой сигнатуры: `revoke all … from public, anon, authenticated`, `grant execute … to service_role` (как у прежней).
5. **Отмена:** `public.admin_set_order_status` (→ `cancelled`) и `private.cancel_open_test_orders`. Правила возврата по заказу, уже в состоянии `deducted`:
   - у заказа **есть** `warehouse_id` и опция **включена** → возврат в строку **этого** склада (`upsert quantity + n`, даже если склад отключён) + `sync_variant_total`; движение `cancel_restore` с `warehouse_id`;
   - у заказа **есть** `warehouse_id`, опция **выключена** (закрытый заказ, см. `design/03` §4 «Несовпадение режима») → возврат только в `product_variants.stock_quantity`, как раньше; движение без `warehouse_id`;
   - у заказа **нет** `warehouse_id`, опция **включена** (заказ оформлен до включения) → возврат на **первый активный склад** (`sort_order, id`) + `sync_variant_total`; движение с этим `warehouse_id`;
   - иначе — как раньше. Идемпотентность — прежние ключи `cancel:<order>:<item>` и `stock_state = 'restored'`; повторная отмена ничего не удваивает. Блокировки: варианты по `id`, затем строки остатков. Дифф обеих функций против прежних покажи (только ветки склада).
6. **`public.order_to_json`:** ключи `warehouse_id` и `warehouse` (`{name, address}` из снимка) добавляются **только если** `warehouse_id is not null`; у остальных заказов ответ **дословно** прежний (тест сравнивает JSON до/после на заказе без склада — набор ключей и значения).
7. **`public.platform_create_demo_shop`:** если у шаблона `multi_warehouse` — копирует склады (новые id; порядок, активность, названия сохраняются), строки `variant_warehouse_stock` по карте вариантов (`demo_map`/как устроено в функции — прочитай) и флаг; `stock_quantity` копии = итог по активным складам (согласуй с тем, как функция сейчас копирует остатки). Без опции у шаблона — путь прежний (тест `demo-lifecycle` остаётся зелёным без правок). **Склады шаблона не должны попасть в чужие магазины** (id новые, `shop_id` копии).
8. **Что не меняется:** `checkout_stock_probe_guard`, `checkout_record_stock_refusal`, `private.change_shop_owner`, `shop_handover_problems`, всё в `supabase/functions/` (Edge `checkout` вызывает RPC **по именам аргументов**, новый параметр с умолчанием не требует правок — **проверь**: `supabase/functions/checkout/index.ts` ≈ строка 143, и CI-тест `checkout.test.ts` зелёный на новой сигнатуре без правок Edge).
9. **`git grep -n "inventory_movements" -- src supabase/functions scripts`** — есть ли читатели, сверяющие сумму `delta` с остатком (нужно из-за движений `warehouse_seed`/`warehouse_collapse`, вердикт 0041, находка 3). Результат — в отчёт; если такие читатели есть — не чинить, а описать.

### Часть B. Манифест, права, типы, юнит-тесты (как в 0041; связанные правки — `PLAYBOOK.md` §4)
- Манифест миграций: `pnpm vps:migration-manifest`, `scripts/lib/migration-plan.ts`, `scripts/lib/migration-integrity-manifest.ts` (стадия — следующая за `5B`, по образцу 0041), числа в `migration-plan.test.ts`/`migration-integrity.test.ts` (24 → 25); юнит-тесты структуры миграции: переопределённые функции равны прежним версиям **плюс только ветки склада** (по образцу тестов 0041 для `shop_delete_begin`/`admin_set_variant_stock`). `pnpm check:migration-integrity` и `pnpm vps:migration-manifest --check` зелёные.
- `tests/integration/function-privileges.test.ts`: ключ старой сигнатуры `create_order_v2(…11 типов…)` заменить ключом новой (12 типов, `uuid` последним); права — как были (только `service_role`). Подделка прямого вызова `create_order_v2` (`forgedCreateOrderArgs`) — убедиться, что отказ сохраняется и для новой сигнатуры.
- `src/lib/database.types.ts` — вручную: столбцы `orders.warehouse_id/warehouse_snapshot` (Row/Insert/Update по формату), `create_order_v2` с необязательным `p_warehouse_id`; запиши в отчёт, что правилось вручную. Больше ничего в `src/` не менять.

### Часть C. Тесты на CI-стеке — новый `tests/integration/security/warehouse-orders.test.ts` + доработка `warehouses.test.ts`
Минимум:
- **Магазин без опции:** `create_order_v2` с `p_warehouse_id` (любым, даже чужим) и без него — заказ и ответ прежние, склад в заказе пуст, `order_to_json` без ключей склада; остатки списываются как раньше.
- **С опцией:** без склада → `warehouse_required`; чужой/несуществующий/отключённый → `warehouse_unavailable`; нет строки остатка → `insufficient_stock`/`available 0`; успех: остаток склада уменьшился, `stock_quantity` (итог) тоже, `orders.warehouse_id` и снимок (после переименования склада снимок прежний), движение `checkout` с `warehouse_id`, `order_to_json` с ключами склада.
- **Гонка двух покупателей на последнюю единицу склада** (образец — `security/races.test.ts`): ровно один заказ, второй `insufficient_stock`; остаток склада 0, не минус; итог = сумма активных; нет тупика с `admin_transfer_variant_stock`/`admin_set_variant_warehouse_stock`/`admin_set_warehouse_active` на том же варианте (параллельные запуски, все завершились).
- **Отмена:** четыре случая из п. 5 (со складом при включённой опции — возврат **именно на этот склад**, в том числе отключённый; со складом при выключенной опции; без склада при включённой — на первый активный; без склада и без опции — как раньше); повторная отмена не удваивает; `cancel_open_test_orders` (путь передачи/удаления — по существующим тестам `handover-sessions`/`owner-change`) возвращает на склад заказа.
- **Выключение опции:** с открытым заказом со склада (`new`/`confirmed`/`ready`) → `open_warehouse_orders` с `count`; после завершения/отмены — проходит. **Заменить в `warehouses.test.ts` тест с подменой функции на настоящий** (усиление, не ослабление; подмену и «`warehouse_in_use` ждёт 0042» удалить, добавить настоящие `warehouse_in_use` и `open_warehouse_orders`).
- **Удаление склада:** склад с заказом (даже закрытым) → `warehouse_in_use`; гонка «delete ∥ set» (п. 3).
- **Удаление магазина** (обычного и DEMO) с заказами на складе и остатками — проходит, `shop_leftover_rows` пуст.
- **Клон DEMO:** шаблон с опцией, двумя складами и остатками → копия с теми же названиями/порядком/остатками, другие id, флаг включён, итоги верны, шаблон не изменился; шаблон без опции — как раньше.
- **Приватность:** анонимы/покупатели не читают заказы и не видят `warehouse_snapshot`; `create_order_v2` недоступна `anon`/`authenticated` (в `function-privileges`).

### Часть D. Малая починка `infra/scripts/ci-sync-src.sh`
Скрипт падает, если в рабочем дереве есть **удалённый, но ещё не проиндексированный** файл (`git ls-files -co` его перечисляет — так сейчас с `src/features/admin/pages/DashboardPage.tsx`): 0041 обходился копией скрипта с `tar --ignore-failed-read`. Исправь **в самом скрипте** минимально: отфильтровать несуществующие пути из списка файлов до `tar` (например, `… | while IFS= read -r -d '' f; do [ -e "$f" ] && printf '%s\0' "$f"; done | grep -zv …` — выбери простой способ под `set -euo pipefail`, чтобы пустой/частичный список не давал тихого успеха). Остальное в скрипте не менять. Проверка — **реальным запуском** (ты и так синхронизируешь исходники для CI): число отправленных файлов выведено, `STOPPED` нет, копии скрипта не используются. Если правка скрипта требует изменения чего-то ещё в `infra/` — стоп и запись в отчёт.

### Часть E. Прогон на CI-стеке
По `PLAYBOOK.md` §3 и опыту 0041 (`reports/0041-…a1.md`): чек-лист `CLAUDE.md` §3 письменно (CI-проект `vpslocalappshablon-ci`, БД `supabase_db_vpslocalappshablon`, не рабочая) → `ci-sync-src.sh` (исправленный) → watchdog + `ci-stack.sh up` **один раз** → применить **единственную новую миграцию** к CI-БД (одна транзакция + ledger 24 → 25; ledger CI-БД проверь read-only) → **узкие прогоны**: `warehouses`, `security/warehouse-orders`, `function-privileges`, `rls`, `checkout`, `security/checkout-orders`, `security/checkout-limits`, `security/races`, `security/stock-status`, `security/shop-deletion`, `security/demo-deletion`, `security/tenant-isolation`, `demo-lifecycle`, `demo-profile`, `discounts`, `catalog-delete`, `security/customer-notifications`, `security/notifications`, `telegram-notifications`, `security/handover-sessions`, `security/owner-change-notifications`, `variants-and-seed`, `storefront-public-access` → **полный набор — один раз в конце** на финальном дереве → `ci-stack.sh stop`. При перенакатке миграции на CI-БД — только свои объекты, одной транзакцией (PLAYBOOK §3).

## Критерии приёмки
- [ ] `pnpm check`, `pnpm check:migration-integrity`, `pnpm vps:migration-manifest --check` зелёные (вывод в отчёте).
- [ ] Миграция создаёт только перечисленное; применённые миграции (включая 0041) не менялись; диффы `create_order_v2`, `order_to_json`, `platform_create_demo_shop`, `admin_set_order_status`, `private.cancel_open_test_orders`, `admin_delete_warehouse` против прежних версий — **только про склад** (показаны в отчёте).
- [ ] `warehouse-orders.test.ts`, обновлённый `warehouses.test.ts` и перечисленные в части E файлы зелёные **на CI-стеке**; полный набор — один раз в конце, зелёный (число файлов/тестов, 0 падений). CI поднять нельзя — `result: blocked`, а не «по чтению».
- [ ] Тест гонки «delete ∥ set» **падает без исправления** (показано) и проходит с ним.
- [ ] Магазин без опции: `create_order_v2`, `order_to_json`, отмена, клон DEMO — поведение и ответы прежние (тесты).
- [ ] `ci-sync-src.sh` исправлен и **реально отработал** на дереве с удалённым непроиндексированным файлом без копии скрипта.
- [ ] Рабочая БД не менялась: read-only до/после (`shops`, `platform_admins`, `auth.users`, ledger = 23, таблиц/столбцов склада нет) совпадают; рабочие контейнеры `Up`.
- [ ] `git status --short` (строки этой задачи): миграция, манифест (`infra/migrations.sha256`, `scripts/lib/migration-*`), `src/lib/database.types.ts`, `tests/integration/function-privileges.test.ts`, `tests/integration/warehouses.test.ts`, новый `tests/integration/security/warehouse-orders.test.ts`, `infra/scripts/ci-sync-src.sh`, отчёт.

## Границы
- **Разрешённая запись на VPS (только эта):** `infra/scripts/ci-sync-src.sh`, `ci-stack.sh up|test|stop` (CI-стек `vpslocalappshablon-ci`, каталоги `ci-stack/`, `ci-src/`, `incoming/`, лог `logs/ci-integration.log`) и применение **единственной новой миграции к CI-БД**. Чек-лист `CLAUDE.md` §3 — письменно, до записи.
- **Запрещено:** любая запись в рабочую БД/контейнеры `vpslocalappshablon-*` (кроме CI), `ci-stack.sh reset`, `docker compose down`, `-v`, `prune`, удаление томов, перезапуск рабочих сервисов, правки `.env`.
- Не менять: `supabase/functions/` (Edge — 0043), существующие миграции, `src/` кроме `src/lib/database.types.ts`, `infra/` кроме `infra/scripts/ci-sync-src.sh` и `infra/migrations.sha256`. Не добавлять npm-зависимости. `git add/commit/push` — нет. Секреты не печатать; в файлах моста не писать значение старого Supabase ref.
- Временные скрипты — `scratch0042-*.sh` в корне, **удалить до конца**. Длинный вывод — в файл вне репозитория. `pnpm check` один раз в конце.
- **Сессия может оборваться:** `PROGRESS.md` обновляй после каждого шага (что применено к CI-БД, какой лог, что дальше); перед записью на VPS по возобновлении — read-only проверка состояния CI-БД.

## Проверки, которые нужно выполнить и показать в отчёте
`pnpm check`, `pnpm check:migration-integrity`, `pnpm vps:migration-manifest --check`; вывод узких прогонов и полного набора на CI (файлов/тестов/падений, лог); дифф каждой переопределённой функции против прежней; «до/после» теста гонки удаления склада; результат п. 9 (`git grep inventory_movements`); read-only SQL по рабочей БД до/после; «Отклонения», «Где ушло время», «Не проверено» (Deno нет — `check:edge-functions` не нужен: Edge не менялась; `pnpm db:types` — нет локального Supabase).

## Дизайн
Не требуется (серверная часть).

## CI-стек и связанные правки
Файлы для прогона — в части E; полный набор — один раз в конце. Связанные правки (`PLAYBOOK.md` §4): манифест миграций, allowlist `function-privileges` (смена сигнатуры `create_order_v2`), очистка в `shop_delete_begin` уже сделана в 0041 (проверить тестом с заказами). Ожидаемая длительность: 4–6 часов (полный прогон ≈ 22 мин).

## Отчёт
Файл `agent-bridge/reports/0042-warehouses-sql-orders.a1.md` по `agent-bridge/templates/report.md`.
<!-- END -->
