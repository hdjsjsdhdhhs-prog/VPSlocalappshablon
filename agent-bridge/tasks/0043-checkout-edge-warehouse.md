---
id: "0043"
title: UX-3 — Edge `checkout` и тексты уведомлений: склад в заказе
created: 2026-12-09
owner_approval: standing
---

# Задача 0043: Edge-функция `checkout` принимает склад; уведомления называют склад

`owner_approval: standing` — **только** в части CI-стека (как в 0041/0042, см. «Границы»). **Рабочий VPS и production-функции не менять, ничего не выкатывать** — выкатка R3 отдельной задачей.

## Цель
Цель UX-3 (`agent-bridge/GOALS.md`), критерии 5 (корзина и заказ: списание с выбранного склада, заказ и уведомление/бот сообщают склад) и 6 (приватность остатков, `checkout_stock_probe_guard`). После задачи: тело запроса `checkout` может нести `warehouseId`; ошибки склада превращаются в понятные коды; при отказе по остатку покупатель получает **статус склада, а не число**; сообщение администратору и копия покупателю содержат строку «Склад», **только когда склад есть**. Клиент (витрина, корзина) в этой задаче **не меняется**.

## Контекст (прочитай сам; пересказ неполный)
- Вердикт и отчёт 0042: `agent-bridge/reviews/0042-warehouses-sql-orders.a1.md`, `agent-bridge/reports/0042-warehouses-sql-orders.a1.md` (сигнатура `create_order_v2(…, p_warehouse_id uuid default null)`; ответ `order_to_json` содержит `warehouse_id` и `warehouse` = `{name, address}` **только** при заказе со складом).
- Проект: `agent-bridge/design/03-warehouses.md` §4 (заказ), §5 (совместимость), §8 (витрина — тексты ошибок).
- Файлы: `supabase/functions/checkout/index.ts` (схема тела, `requestHash`, вызов `create_order_v2` ≈ строка 143, `DB_ERRORS`, `insufficientStockDetails`), `supabase/functions/_shared/order-notification.ts` (`NotificationOrder`, `formatOrderNotification`), `supabase/functions/_shared/customer-notification.ts` (`formatCustomerOrderMessage`), их тесты `order-notification.test.ts`, `customer-notification.test.ts` (запускаются обычным `pnpm test`). Обе функции получают заказ из `public.order_to_json` (проверено мной: `notify_claim` и `customer_notify_claim`), поэтому новые ключи придут сами — SQL не менять.
- Схема таблицы остатков склада: `supabase/migrations/20261208090000_warehouses_core.sql` (`variant_warehouse_stock`: `stock_status` — сгенерированный столбец, `quantity` публично не читается).

## Что сделать

### A. `supabase/functions/checkout/index.ts`
1. Схема тела (`baseShape`): необязательное `warehouseId: z.uuid().nullish()`. Магазин без опции его игнорирует на стороне SQL (не ошибка).
2. `requestHash`: склад — часть запроса (повтор с тем же ключом и другим складом = `idempotency_conflict`), **но хеш запроса без склада должен остаться побайтно прежним**: поле `w` добавляется в объект `JSON.stringify` **только когда `warehouseId` задан** (иначе повтор запроса от старой сборки, начатый до выкатки и повторённый после неё, получил бы `idempotency_conflict`). Покрой тестом, если логику можно вынести в маленькую чистую функцию в `_shared/` (разумное выделение, не больше); иначе — записать в отчёт, чем проверено.
3. Вызов RPC: передать `p_warehouse_id: body.warehouseId ?? null` (именованным аргументом).
4. `DB_ERRORS`: `warehouse_required: 409`, `warehouse_unavailable: 409`. Других новых кодов нет.
5. `insufficientStockDetails`: теперь статус отказанных вариантов должен браться **с того склада, с которого пытались списать**. Правило: если запрос нёс `warehouseId` **и** у магазина включена опция (`shops.multi_warehouse`, читать `serviceClient()` по `slug`, **только на пути отказа** — на обычном пути лишних запросов нет) → `variant_warehouse_stock.stock_status` по `(warehouse_id, variant_id in …)`, нет строки → `out_of_stock`; иначе — прежний путь (`product_variants.stock_status`). Точное число (`available`) покупателю по-прежнему **не уходит**. Ошибка чтения — как сегодня: `out_of_stock` для всех.
6. `checkout_stock_probe_guard` и `checkout_record_stock_refusal` — без изменений.
7. Шапку-комментарий файла (формат тела) обновить одной строкой.

### B. Уведомления (`_shared`)
1. `NotificationOrder`: необязательное `warehouse?: { name?: string | null; address?: string | null } | null` (терпимо к отсутствию и к `null`).
2. `formatOrderNotification` (администратору): если `order.warehouse?.name` непусто — строка `<b>Склад:</b> <название>` и, если адрес непуст, ` — <адрес>`, **после** блока «Получение/Адрес доставки» и до «Комментарий»; всё через `escapeHtml`. Без склада — сообщение **побайтно прежнее** (тест).
3. `formatCustomerOrderMessage` (покупателю): строка `<b>Склад:</b> <название>` (адрес — если есть: для самовывоза покупателю нужен адрес) после «Способ получения» и **до** пустой строки перед итоговой фразой; бюджет длины сообщения (`MESSAGE_MAX`) учитывается как у остальных строк (строка склада входит в `tail`/фиксированную часть, длинные название/адрес обрезаются до 200 символов). Без склада — **побайтно прежнее**.
4. Тесты: оба формата со складом (с адресом и без), с `warehouse: null`, без ключа; HTML-экранирование названия/адреса; длинное название не ломает лимит 4096.

### C. Прогон на CI-стеке (только то, что затронуто)
По `PLAYBOOK.md` §3 (чек-лист `CLAUDE.md` §3 письменно → `ci-sync-src.sh` → `ci-stack.sh up` **один раз** → узкие прогоны → `stop`): `checkout`, `security/checkout-orders`, `security/checkout-limits`, `security/warehouse-orders`, `security/customer-notifications`, `security/notifications`, `telegram-notifications`, `security/races` и `tests/integration/helpers.ts` — как есть. **Новый интеграционный тест через Edge-функцию** (`tests/integration/security/checkout-warehouse.test.ts`; образец вызова — `checkout-limits.test.ts`): магазин с опцией и двумя складами —
- запрос без `warehouseId` → 409 `warehouse_required`; с чужим/несуществующим/отключённым → 409 `warehouse_unavailable`;
- успех со складом: 201, в ответе `order.warehouse` с названием и адресом; остаток **этого** склада уменьшился, другого — нет;
- `insufficient_stock` на складе, где товар есть на другом: в `details` у варианта `stock_status` **склада** (`out_of_stock`), поля `available`/числа **нет**;
- повтор тем же ключом и тем же складом — 200, `replayed: true`; тот же ключ с другим складом — 422 `idempotency_conflict`;
- магазин **без** опции: запрос с произвольным `warehouseId` проходит как раньше (201, в ответе нет ключей `warehouse*`), `insufficient_stock` берёт статус из `product_variants`.
Если Edge-функции в CI-стеке не обновляются тем же способом, как в 0042 (проверь — после `up` функции разворачиваются заново из `ci-src`), остановись и запиши причину. **Deno на этой машине нет** (`pnpm check:edge-functions` — «не проверено»): единственная проверка кода функции — интеграционный прогон на CI и юнит-тесты `_shared`.

## Критерии приёмки
- [ ] `pnpm check` зелёный (новые юнит-тесты `_shared` — в числе); `pnpm check:migration-integrity` и `pnpm vps:migration-manifest --check` — без изменений (миграций нет).
- [ ] `git diff` по `supabase/`: только `checkout/index.ts`, `_shared/order-notification.ts`, `_shared/customer-notification.ts` и их тесты (+ при необходимости один маленький новый файл в `_shared/`); **миграции не менялись**.
- [ ] Хеш запроса без склада совпадает с прежним (показано: тест или вычисление «до/после» на одном входе).
- [ ] Сообщения без склада побайтно прежние (тесты: сравнение со строкой, снятой «до» — зафиксируй её в тесте).
- [ ] `checkout-warehouse.test.ts` и перечисленные в части C файлы зелёные на CI-стеке (числа файлов/тестов, лог). Полный набор **не нужен** (миграций нет, Edge-функция единственная).
- [ ] Покупатель нигде не получает точное число остатка (тест на отсутствие `available`/`quantity` в ответе при отказе).
- [ ] Рабочая БД и функции не менялись: read-only до/после (`shops`, `platform_admins`, `auth.users`, ledger = 23; функции в рабочем контейнере `vpslocalappshablon-functions` — хеш `checkout/index.ts` на VPS **равен прежнему**, не равен новому — т. е. выкатки не было).

## Границы
- **Разрешённая запись на VPS (только эта):** `infra/scripts/ci-sync-src.sh`, `ci-stack.sh up|test|stop` (CI-стек `vpslocalappshablon-ci`, каталоги `ci-stack/`, `ci-src/`, `incoming/`, лог `logs/ci-integration.log`). Чек-лист `CLAUDE.md` §3 — письменно, до записи. Миграций нет — к CI-БД ничего не применять (она уже на ledger 25).
- **Запрещено:** запись в рабочую БД/контейнеры `vpslocalappshablon-*` (кроме CI), `deploy-functions.sh`, `release.sh`, `ci-stack.sh reset`, `down`, `-v`, `prune`, правки `.env`.
- Не менять: `src/` (клиент — 0044+), миграции, манифест, `infra/` (кроме запуска скриптов), `package.json`. Не добавлять зависимости. `git add/commit/push` — нет. Секреты не печатать.
- Временные скрипты — `scratch0043-*.sh` в корне, удалить до конца. `pnpm check` один раз в конце.
- `PROGRESS.md` обновляй после каждого шага (сессия может оборваться).

## Проверки, которые нужно выполнить и показать в отчёте
`pnpm check`; дифф `supabase/functions/**` (полностью, он небольшой); вывод CI-прогонов (файлов/тестов/падений, лог); результат проверки хеша запроса; read-only SQL и хеш функции на VPS до/после; «Не проверено» (Deno).

## Дизайн
Не требуется (серверная часть). Тексты сообщений — дословно из части B.

## CI-стек и связанные правки
Файлы для прогона — часть C. Связанные правки (`PLAYBOOK.md` §4): новых функций в `public` нет — allowlist не трогать; `DB_ERRORS` — единственная таблица кодов Edge. Ожидаемая длительность: 1,5–2,5 часа.

## Отчёт
Файл `agent-bridge/reports/0043-checkout-edge-warehouse.a1.md` по `agent-bridge/templates/report.md`.
<!-- END -->
