---
task: "0043"
attempt: 1
result: done
created: 2026-12-09
---

# Отчёт по задаче 0043, попытка 1

## Итог одной строкой
Edge `checkout` принимает `warehouseId` (хеш запроса без склада побайтно прежний), превращает `warehouse_required`/`warehouse_unavailable` в 409 и при отказе по остатку отдаёт статус **выбранного склада**; уведомления администратору и покупателю называют склад только когда он есть; `pnpm check` зелёный (106 файлов, 1942 теста), на CI зелёные новый `checkout-warehouse` (9 тестов) и узкий набор из 10 файлов (166 тестов); рабочий VPS не менялся.

## Что сделано
- **`supabase/functions/checkout/index.ts`:** `warehouseId: z.uuid().nullish()` в `baseShape`; `DB_ERRORS` + `warehouse_required: 409`, `warehouse_unavailable: 409` (других кодов нет); вызов RPC с `p_warehouse_id: body.warehouseId ?? null` (именованным аргументом); `insufficientStockDetails(details, { shopSlug, warehouseId })`: если запрос нёс склад — читается `shops.multi_warehouse` по `slug` (**только на пути отказа**) и, при включённой опции, `variant_warehouse_stock.stock_status` по `(shop_id, warehouse_id, variant_id in …)` (нет строки → `out_of_stock`); иначе прежний путь `product_variants.stock_status`. Любая ошибка чтения (магазина или остатков) → `out_of_stock` для всех. Число покупателю не уходит. Шапка файла обновлена. `checkout_stock_probe_guard` и `checkout_record_stock_refusal` не тронуты.
- **Хеш запроса — маленькая чистая функция** `supabase/functions/_shared/checkout-request-hash.ts` (`checkoutRequestPayload`, `checkoutRequestHash`, `sha256Hex`): сортировка позиций и `JSON.stringify` перенесены из `index.ts` без изменений, поле `w` (id склада в нижнем регистре) добавляется **только если склад задан**. Это то «разумное выделение», которое разрешает задача: без него хеш нельзя покрыть тестом.
- **`_shared/order-notification.ts`:** `NotificationOrder.warehouse?`; новая `describeWarehouse` («название» или «название — адрес»); в `formatOrderNotification` строка `<b>Склад:</b> …` (через `escapeHtml`) после блока «Получение/Адрес доставки», до «Комментария».
- **`_shared/customer-notification.ts`:** строка `<b>Склад:</b> …` входит в `tail` (то есть в фиксированную часть бюджета `MESSAGE_MAX`) после «Способа получения»; название и адрес режутся до 200 символов каждые **до** экранирования (с `…`), потом экранируются. Комментарий в шапке файла уточнён («склад — название и адрес»).
- **Новый интеграционный тест** `tests/integration/security/checkout-warehouse.test.ts` — 9 тестов через реальную Edge-функцию (список ниже).
- Миграции, манифест, `src/`, `infra/`, `package.json` — **не менялись**. SQL не менялся: `order_to_json` и `notify_claim` отдают склад сами (0042).

## Изменённые файлы (строки этой задачи)
- `supabase/functions/checkout/index.ts` — см. выше (дифф полностью в разделе «Дифф»).
- `supabase/functions/_shared/checkout-request-hash.ts` (+ `.test.ts`) — новые.
- `supabase/functions/_shared/order-notification.ts`, `customer-notification.ts` — склад в сообщениях.
- `supabase/functions/_shared/order-notification.test.ts` (+4 теста), `customer-notification.test.ts` (+4 теста).
- `tests/integration/security/checkout-warehouse.test.ts` — новый.

## Дифф `supabase/functions/**` (кроме тестов)
`checkout/index.ts` (+62/−17 по `git diff --stat` вместе с остальным; суть):
```
+ import { checkoutRequestHash } from '../_shared/checkout-request-hash.ts';
+ warehouseId: z.uuid().nullish(),                      // baseShape
+ warehouse_required: 409, warehouse_unavailable: 409,   // DB_ERRORS
- async function insufficientStockDetails(details)
+ async function insufficientStockDetails(details, request: { shopSlug; warehouseId })
+   if (request.warehouseId) { shops(slug) → multi_warehouse ? variant_warehouse_stock.stock_status по складу : прежний путь }
- async function sha256Hex(...)                          // перенесено в _shared/checkout-request-hash.ts
- const canonicalItems = ...; const requestHash = await sha256Hex(JSON.stringify({ s, i, f, a, c, cur }))
+ const warehouseId = body.warehouseId ?? null;
+ const requestHash = await checkoutRequestHash({ shopSlug, items, method, address, comment, currency, warehouseId });
+ p_warehouse_id: warehouseId,                           // rpc create_order_v2
- details = await insufficientStockDetails(details);
+ details = await insufficientStockDetails(details, { shopSlug: body.shopSlug, warehouseId });
```
`order-notification.ts`: `+ warehouse?: { name?; address? } | null` в `NotificationOrder`; `+ describeWarehouse()`; `+ const warehouse = describeWarehouse(order.warehouse); if (warehouse) lines.push(\`<b>Склад:</b> ${e(warehouse)}\`);` перед «Комментарием».
`customer-notification.ts`: `+ WAREHOUSE_PART_MAX = 200`, `+ clip()`, `+ const warehouse = …` и `+ ...(warehouse ? [\`<b>Склад:</b> ${e(warehouse)}\`] : [])` в `tail` после «Способа получения»; комментарий шапки.

## Проверки (только реально выполненные)
| Команда | Результат |
| --- | --- |
| `pnpm check` (lint, typecheck, `vitest run`, tenant-names) | зелёный на финальном дереве: **106 файлов, 1942 теста** (было 105/1929: +13 = 5 хеш + 4 админ + 4 покупатель), 0 падений |
| `pnpm test` трёх `_shared`-файлов отдельно | 3 файла, 33 теста зелёные |
| Сравнение с версиями из `HEAD` (временный тест, **удалён**) | `formatOrderNotification` и `formatCustomerOrderMessage` из `git show HEAD:…` против новых на 216 заказах без склада (метод ×3, комментарий ×3, 0/1/3/50 позиций, тест/не тест, ключ склада: нет / `null` / `undefined`) — **строки совпали побайтно** |
| `pnpm exec eslint` по новому тесту и `_shared`; `pnpm typecheck` | без замечаний (папка `supabase/functions/checkout` в ESLint-игноре репозитория) |
| `ci-sync-src.sh` (реальный, без копии) | `exit=0`, `sending 617 files`, `skipped (deleted, not staged): …/DashboardPage.tsx`, `source synced` |
| `ci-stack.sh up` (один раз) | `CI database already has 25 migrations: leaving as is`, функции развёрнуты заново из `ci-src` (контейнер `supabase_edge_runtime_vpslocalappshablon` перезапущен), `CI stack is up` |
| CI: `security/checkout-warehouse` (c1, первый прогон) | **1 файл, 9 тестов, 0 падений**, 28 с (лог `logs/ci-0043-c1.log`) |
| CI: узкий набор n1 — `checkout-warehouse`, `checkout`, `security/checkout-orders`, `checkout-limits`, `warehouse-orders`, `customer-notifications`, `notifications`, `telegram-notifications`, `races`, `stock-status` | **10 файлов, 166 тестов, 0 падений**, 460 с (лог `logs/ci-0043-n1.log`, дописан в `logs/ci-integration.log`) |
| `ci-stack.sh stop`, watchdog | CI-контейнеры остановлены; `ps`: ни watchdog, ни vitest; `docker ps` — только рабочие `vpslocalappshablon-*` (`Up 12 days`, `functions` `Up 42 hours`), все healthy |
| Рабочая БД read-only ДО и ПОСЛЕ | совпадают: `shops=3 platform_admins=1 auth.users=10 ledger=23 last=20261202090000 warehouse_tables=0` |
| Рабочая функция `checkout` ДО и ПОСЛЕ | sha256 `/opt/vpslocalappshablon/supabase/volumes/functions/checkout/index.ts` = `bce4ad71…77c6` и до, и после; он **равен** sha256 `git show HEAD:supabase/functions/checkout/index.ts` (тот же LF-текст) и **не равен** новому (`fb4daf2d…abf27c`); `checkout-request-hash.ts` в рабочих `_shared` **нет** → выкатки не было |
| `pnpm check:migration-integrity`, `pnpm vps:migration-manifest --check` (в конце задачи) | `all 25 reviewed migration file(s) … match`; `OK infra/migrations.sha256 matches 25 reviewed migration(s)` — миграции и манифест в этой задаче не менялись |

### Хеш запроса без склада — «до/после»
Независимо от нового кода: ожидаемые значения получены отдельным скриптом, воспроизводящим **старый** код `index.ts` (канонические позиции + `JSON.stringify` из шести ключей) на тех же входах, и зафиксированы в `checkout-request-hash.test.ts` как константы:
- вход «самовывоз» → payload `{"s":"mint-shop","i":[["0b5f…01",2],["f1d2…f9",1]],"f":"pickup","a":null,"c":"","cur":"RUB"}`, sha256 `699cba4d…084513`;
- вход «доставка, адрес, комментарий» → sha256 `8778e024…239a70f`.
Новая функция даёт те же значения; тесты проверяют, что `warehouseId` `null`/`undefined`/отсутствует хешируются одинаково (и равно старому), склад добавляет `"w":"<id>"` в конец, другой склад — другой хеш, регистр id и порядок строк корзины не влияют. На CI: тот же ключ с `warehouseId: null` и без него в магазине без опции — replay 200, не conflict.

### Что проверяет `checkout-warehouse.test.ts` (всё через Edge)
Магазин с опцией и двумя складами: без `warehouseId` и с `null` → 409 `warehouse_required`; чужой, несуществующий, отключённый → 409 `warehouse_unavailable`; `not-a-uuid` → 400 `invalid_body`; остатки не двигались. Успех → 201, `order.warehouse_id` и `order.warehouse = {name, address}`, уменьшился только этот склад (и итог), другой склад продаётся независимо. `insufficient_stock`: у выбранного склада нет строки / нулевая строка → `out_of_stock`, 2 шт. → `low_stock`, 3 шт. → `in_stock` при общем итоге 5–8 (то есть берётся **статус склада**, не итога); в теле нет `available`/`stock_quantity`/`"quantity"`/`requested`/`remaining`. Два варианта, отказан один → в `details` только он. Replay тем же ключом и складом → 200 `replayed: true`; тот же ключ с другим складом или без склада → 422 `idempotency_conflict`; склад, отключённый после заказа, не ломает повтор. Магазин без опции: произвольный `warehouseId`/без него → 201, в ответе нет ключей `warehouse*`, `orders.warehouse_id/snapshot` пусты, списание с варианта; `insufficient_stock` берёт статус из `product_variants` (в т.ч. при переданном `warehouseId`).

## Критерии приёмки
- [x] `pnpm check` зелёный (новые юнит-тесты `_shared` в числе); миграций нет — `check:migration-integrity` и `vps:migration-manifest --check` зелёные (таблица).
- [x] `git diff` по `supabase/`: `checkout/index.ts`, `_shared/order-notification.ts`, `_shared/customer-notification.ts`, их тесты + один небольшой новый файл в `_shared/` (`checkout-request-hash.ts` + тест); миграции не менялись.
- [x] Хеш запроса без склада совпадает с прежним — константы из старого кода в тесте.
- [x] Сообщения без склада побайтно прежние — тесты (строка «до» выписана построчно) + сравнение с `HEAD` на 216 заказах.
- [x] `checkout-warehouse.test.ts` и файлы из части C зелёные на CI (9 и 166 тестов, логи выше). Полный набор не запускался — по условию задачи он не нужен.
- [x] Покупатель не получает число: тест на отсутствие `available`/`stock_quantity`/`quantity` в теле отказа (в обоих режимах).
- [x] Рабочая БД и функции не менялись (до/после, хеш функции на VPS не равен новому, равен `HEAD`).

## Скриншоты
Не требуется (серверная часть).

## Где ушло время
- Чтение, код, юнит-тесты, сравнение с `HEAD` → ≈ 40 мин.
- Интеграционный тест → ≈ 20 мин; `pnpm check` → 2,3 мин (139 с).
- CI: sync + up → ≈ 8 мин; c1 → 28 с; n1 → 7,7 мин (460 с); stop + проверки → ≈ 3 мин. Повторных прогонов не было.

## Не проверено и ограничения
- `pnpm check:edge-functions` не запускался: Deno 2.1.4 на этой машине нет. Единственная проверка кода `checkout/index.ts` — интеграционный прогон на CI-стеке (функция там исполняется настоящим Edge Runtime) и `pnpm typecheck` по `_shared`.
- Доставка Telegram-уведомления **со складом** end-to-end (outbox → `notify_claim` → `sendMessage`) на CI не проверялась: текстовые форматы покрыты юнит-тестами, `order_to_json` со складом — тестами 0042, а то, что `notify_claim`/`customer_notify_claim` берут заказ из `order_to_json`, взято из постановки задачи (я код этих функций заново не читала).
- Выкатка и рабочий VPS — не трогались (R3 отдельной задачей).

## Отклонения от задачи и принятые решения
1. **Порядок выкатки R3.** Edge теперь **всегда** передаёт `p_warehouse_id` (в том числе `null`), как требует п. A.3. Новая функция на рабочем VPS **до** миграции `20261208090100` получит от PostgREST «функция с таким набором аргументов не найдена» → 500 на каждом заказе. В релизе миграции должны быть применены раньше функций (так устроен `release.sh`, но в 0043 я его не проверяла) — обязательно учесть в задаче выкатки. Если нужна совместимость в обе стороны, достаточно передавать `p_warehouse_id` только при заданном складе (условный spread, 1 строка) — решает управляющий.
2. **Сбой чтения флага магазина на пути отказа** трактуется как «все варианты `out_of_stock`» (закрыто, как и сбой чтения остатков); в задаче это прямо не оговорено.
3. Нижний регистр id склада в хеше (`w`): повтор с тем же складом в другом регистре — тот же запрос. Мелочь сверх задачи.
4. В `index.ts` `import` `checkoutRequestHash` поставлен по алфавиту после `auth.ts`; порядок остальных не менялся.

## Вопросы и блокеры к владельцу или управляющему
- Нет (пункт 1 «Отклонений» — для постановки выкатки).

## Состояние рабочего дерева
`git status --short` (строки этой задачи; остальное — накопленные изменения этапа 2 и протокола):
```
 M supabase/functions/_shared/customer-notification.test.ts
 M supabase/functions/_shared/customer-notification.ts
 M supabase/functions/_shared/order-notification.test.ts
 M supabase/functions/_shared/order-notification.ts
 M supabase/functions/checkout/index.ts
?? supabase/functions/_shared/checkout-request-hash.test.ts
?? supabase/functions/_shared/checkout-request-hash.ts
?? tests/integration/security/checkout-warehouse.test.ts
?? agent-bridge/reports/0043-checkout-edge-warehouse.a1.md
```
Временные `scratch0043-*` и тест-сравнение `zz43-*` удалены (в корне и в `_shared` их нет). Ничего не закоммичено и не отправлено.

## Предложение следующего шага
Клиентская часть: корзина/витрина передают `warehouseId`, выбор склада в оформлении, тексты ошибок из `design/03` §8 (0044+); затем выкатка R3 (миграции 0041 + 0042, потом функции).
<!-- END -->
