---
task: "0009"
attempt: 1
result: done
created: 2026-12-02
---

# Отчёт по задаче 0009, попытка 1

## Итог одной строкой
Добавлены Edge-действие `set-mark` (zod, `invalid_mark: 400`), клиентский `platformApi.setMark` с типом/константами/полем `mark` и русскими текстами ошибок, 22 юнит-теста клиента и 35 интеграционных тестов Edge-действия; на CI-стеке новый файл (35/35) и затронутые файлы зелёные, `pnpm check` зелёный (56 файлов, 716 тестов), рабочий VPS не менялся.

## Основание для записи
`owner_approval: standing`, только в рамках задачи: `ci-sync-src.sh`, `ci-stack.sh up|test|stop`, служебные файлы CI в `/opt/vpslocalappshablon` (`ci-src/`, `incoming/`, `logs/`). Рабочая БД, рабочие контейнеры и деплой на рабочий VPS не затрагивались (выкатка — 0011).

## Чек-лист `CLAUDE.md` §3 (до записи; CI-проект, не рабочий — как в 0008)
1. Проект: `D:\VPSlocalappshablon`; на VPS CI — `/opt/vpslocalappshablon/ci-stack`, `ci-src`. 2. `origin` = `https://github.com/hdjsjsdhdhhs-prog/VPSlocalappshablon.git` (проверяет и `ci-sync-src.sh`). 3. Compose project **`vpslocalappshablon-ci`** (рабочий `vpslocalappshablon`: 10 контейнеров healthy до и после). 4. PostgreSQL: контейнер CI-БД `supabase_db_vpslocalappshablon`, CI API `127.0.0.1:54421`. 5. База: одноразовая `postgres` CI-стека; в ней ledger 23 (миграция из 0008), заново не применялась. 6. Совпадений с оригиналом нет. 7. Старый Supabase ref не используется (`check_ci_env`, watchdog). 8. Production credentials не используются (CI-секреты проверяются на отличие от рабочих; значения не печатались). 9. Telegram: мок Bot API, webhook не затрагивается. 10. Рабочие службы только наблюдаются watchdog (в замерах `prod_running=10 prod_unhealthy=0 oom=0`; watchdog не сработал, оба прогона дошли до штатного `ci-stack.sh stop`).

## Что сделано
1. **Edge-действие** `supabase/functions/platform-admin/index.ts`: в `bodySchema` — `z.object({ action: z.literal('set-mark'), shopId: z.uuid(), mark: z.enum(['interested','declined','ready_to_ship']).nullable() })` (поле обязательно: `null` — сброс, отсутствие поля — `invalid_body`); обработчик вызывает `platform_set_shop_mark` с `p_actor = auth.userId` (подтверждённый вызывающий, не значение из тела) и отвечает телом SQL `{ shop_id, mark }` (форма как у `handover-cancel`); `requireAal2` общий, действует до разбора тела; комментарий шапки со списком действий дополнен.
2. `supabase/functions/_shared/admin-auth.ts`: `invalid_mark: 400` в `RPC_ERRORS`. Других списков действий (документация, `scripts/lib/edge-functions*`) нет — действия описаны только в шапке `index.ts`.
3. **Клиент** `src/features/admin/functions-api.ts`: `type ShopMark`, `SHOP_MARKS` (`interested` «Заинтересовало», `declined` «Отказ», `ready_to_ship` «Готов к отправке»), `NO_MARK_LABEL = 'Без пометки'`, `PlatformShop.mark?: ShopMark | null`, `platformApi.setMark(shopId, mark | null)`.
4. **Тексты ошибок** `src/features/admin/mark-messages.ts` (по образцу `delete-messages.ts`, чистая функция): `explainMarkError(e)` — свой русский текст для `invalid_mark`, `invalid_body`, `shop_not_found`, `mfa_required`, `forbidden`, `network_error`, `auth_required` (и 401 с неизвестным кодом); остальное — общий запасной текст.
5. **Юнит-тесты** `src/features/admin/shop-marks.test.ts` (22).
6. **Интеграционные тесты** `tests/integration/security/platform-shop-marks-edge.test.ts` (35).
7. Прогоны на CI-стеке (ниже).

## Проверки (только реально выполненные)
| Команда | Результат |
| --- | --- |
| `pnpm check > лог && echo CHECK_OK \|\| echo CHECK_FAILED` (финальное дерево) | **`CHECK_OK`**: lint `0 errors, 1 warning` (то же, что до задачи), `Test Files 56 passed (56)`, `Tests 716 passed (716)` (было 694: +22 юнит-теста клиента), `check:tenant-names ✔` |
| `pnpm check:migration-integrity` | `all 23 reviewed migration file(s) … match` (миграции не менялись) |
| `pnpm vps:migration-manifest --check` | `OK  infra/migrations.sha256 matches 23 reviewed migration(s)` |
| `pnpm test src/features/admin/shop-marks.test.ts` | `Tests 22 passed (22)` |
| `pnpm typecheck`, `eslint` по новым/изменённым файлам | чисто (в первой версии `eslint` указал на `import()`-тип в тесте — исправлено) |

### CI-стек (`ci-stack.sh up` разворачивает функции из `ci-src`; раннер под `CPUQuota=40%`; watchdog запущен до `up` и остановлен после)
Перед тестами read-only: ledger CI = 23, `private.platform_shop_marks` и `platform_set_shop_mark` есть; в развёрнутой CI-функции `set-mark` встречается 3 раза, `invalid_mark` в `admin-auth.ts` — 1 раз.

| Прогон | Файлы | Результат |
| --- | --- | --- |
| 1 (09:49Z, сразу после `up`) | `platform-shop-marks-edge`, `platform-shop-marks`, `platform-admin-mfa`, `platform-admin`, `function-privileges` | `Test Files 2 failed \| 3 passed (5)`, `Tests 2 failed \| 96 passed (98)`: `platform-shop-marks` **29/29 ✓**, `function-privileges` **11/11 ✓**, `platform-admin` **6/6 ✓**; ✗ — (а) в моём новом файле 1 тест, (б) в прежнем `platform-admin-mfa` 1 тест (подробно ниже) |
| 2 (10:00Z, после исправления теста и ожидания готовности Storage/PostgREST + 30 с) | `platform-shop-marks-edge`, `platform-admin-mfa` | **`Test Files 2 passed (2)`, `Tests 52 passed (52)`**: новый файл **35/35 ✓**, `platform-admin-mfa` **17/17 ✓**; `ci-stack.sh test` exit code 0 |

Падения прогона 1:
- (а) **Моя ошибка в тесте:** в `platform-shop-marks-edge` последовательность `[...MARKS, null, 'declined', null]` кончалась сбросом, а я ожидал после неё одну строку пометки (`expected +0 to be 1`). Исправлено: последовательность кончается на `'declined'`, потом отдельная проверка сброса. Ожидания не ослаблялись.
- (б) **Прежний тест** `platform-admin-mfa > «Edge Function, service-role RPCs, RLS, admin_* RPCs and Storage are allowed»`: `upload: 'denied'` вместо `'ok'` (загрузка файла администратором aal2 в `shop-media`). В 0008 (полный прогон) этот же тест был зелёным, код 0009 к Storage/RLS не относится, миграций нет. Тест называет `denied` **любую** ошибку загрузки, а этот файл шёл первым сразу после `up`, который перезапускает `rest`/`storage` и не ждёт их готовности. На прогретом стеке (прогон 2, ожидание healthy + 30 с) тот же файл — 17/17. **Это объяснение по косвенным данным, не доказано** (текст ошибки загрузки тест не печатает; отдельно «холодный» повтор не делал).

## Критерии приёмки
- [x] `pnpm check` зелёный; новых предупреждений lint нет; `pnpm check:migration-integrity` зелёный.
- [x] Юнит-тесты клиента п. 3 — отдельные тесты (таблица ниже).
- [x] Интеграционные п. 4 + затронутые п. 5 зелёные на CI-стеке: `platform-shop-marks-edge` 35/35 (прогон 2), `platform-admin-mfa` 17/17 (прогон 2), `platform-shop-marks` 29/29, `function-privileges` 11/11, `platform-admin` 6/6 (прогон 1; их код после этого не менялся). **Оговорка:** единого прогона всех пяти файлов без падений нет — в прогоне 1 один тест нового файла (моя ошибка, исправлена) и один тест `platform-admin-mfa` (вероятно, холодный старт) упали; оба файла пройдены в прогоне 2.
- [x] Права не расширены: `set-mark` недоступно владельцу, менеджеру, anon и пользователю без `platform_admins` (тесты ниже); SQL-функция по-прежнему только `service_role` (`function-privileges` 11/11).
- [x] Рабочий VPS не менялся (таблица ниже).
- [x] `git status --short`: изменены `platform-admin/index.ts`, `_shared/admin-auth.ts`, `functions-api.ts`; добавлены `mark-messages.ts` (разрешён п. 2 задачи: функция текста «рядом, по образцу»), `shop-marks.test.ts`, `platform-shop-marks-edge.test.ts`, отчёт; остальное — как до задачи.
- [x] Честно отмечено «не проверено»: `pnpm check:edge-functions` (нет Deno), экран не менялся, полный набор не запускался (см. ниже).

## Пункт задачи → тест
**Юнит-тесты клиента** (`src/features/admin/shop-marks.test.ts`, 22):
| Пункт п. 3 | Тест |
| --- | --- |
| `setMark` шлёт `{ action: 'set-mark', shopId, mark }` для значения | `it.each` «sends { action: "set-mark", shopId, mark: "%s" } … with the admin token» (3 значения; проверены URL функции, метод POST, `Authorization: Bearer`, тело, ответ) |
| и для `null` | «clearing sends mark: null explicitly …» (поле `mark` присутствует в теле) |
| ошибка сервера → `AdminApiError` с кодом | `it.each` «a server answer %i %s becomes an AdminApiError …» (`invalid_mark`, `invalid_body`, `shop_not_found`, `forbidden`, `mfa_required`, `internal_error`); «an error answer without a body is an unknown_error; a lost connection is network_error; no session never calls the server» |
| текст ошибки для каждого кода и запасной | `it.each` «has its own plain Russian text for %#» (7 кодов); «a 401 with an unknown code is a lost session; everything else gets the general text»; «never shows a code, a status number or English to the user» |
| подписи `SHOP_MARKS` — ровно три названия и «Без пометки» | «are exactly the three names of the goal, in this order, plus «Без пометки»»; «have distinct values and labels …» |

**Интеграционные тесты** (`platform-shop-marks-edge.test.ts`, 35; через Edge-функцию, сессии Supabase Auth, aal2 у администратора):
| Пункт п. 4 | Тесты |
| --- | --- |
| установка/смена/сброс всех трёх значений и `null`; видно в `list`; повтор того же значения — успех | `describe('set-mark by a platform admin in an aal2 session')` (5): последовательность значений с проверкой ответа `{shop_id, mark}`, строки в БД и `list`; идемпотентность (3 повтора, сброс без пометки); общая для двух администраторов; другой магазин не затронут; 6 параллельных изменений от двух администраторов → 200 и ровно одна валидная строка |
| владелец, менеджер, anon, пользователь без `platform_admins` — отказ, пометка не меняется | `describe('who is refused …')` (6): `it.each` владелец / менеджер / вошедший пользователь → **403 `forbidden`** на установку, сброс и смену; без токена и с anon-ключом → **401**; ответы не содержат слов пометок; пометка после каждого сценария та же |
| администратор без aal2 — `mfa_required` | «a platform admin whose session is password-only (aal1) → 403 mfa_required, before anything else» (в т. ч. с заведомо неверным телом) |
| `mark: 'foo'`, пустая строка, нет `mark`, нет `shopId`, не-uuid → 400 до SQL | `describe('body validation (zod, before any SQL)')` (21): 11 вариантов `mark` (`foo`, `''`, регистр, пробелы, `'null'`, число, boolean, объект, массив, поле отсутствует, `undefined`), 7 вариантов `shopId` (нет, не uuid, число, `''`, `null`, не-hex, массив), тело не объект / другое действие; везде **400 `invalid_body`** — именно код zod, а не SQL (SQL ответил бы `invalid_mark`), значит SQL не вызывался; пометка в БД не менялась |
| несуществующий `shopId` — 404 | «a shop that does not exist → 404 shop_not_found (set and clear); no row is created»; «the shop id of a deleted shop is "not found" too …» (после `demo-delete` пометки нет и новая не создаётся) |
| `invalid_mark: 400` | `describe('the Edge Function source …')` (3): через Edge этот код недостижим (zod отвечает раньше), поэтому проверены тексты исходников — отображение `invalid_mark: 400`, схема (`.nullable()`, не `optional`, `shopId: z.uuid()`), единственный вызов `platform_set_shop_mark` с `p_actor: auth.userId` и `p_mark: body.mark` |
| регрессия соседних | `platform-shop-marks` (29), `platform-admin-mfa` (17), `platform-admin` (6), `function-privileges` (11) |

## Рабочий VPS не менялся (read-only SQL и файлы, до → после)
| | До | После |
| --- | --- | --- |
| `users` / `platform_admins` / `shops` / `memberships` | 10 / 1 / 3 / 4 | 10 / 1 / 3 / 4 |
| ledger | 22 | 22 |
| `private.platform_shop_marks` / `platform_set_shop_mark` на рабочей БД | нет / нет | нет / нет |
| `www/current` | `releases/20261202T073743Z-763438f` | то же |
| функция `platform-admin/index.ts` на VPS (LF-хеш, 16 симв.), `admin-auth.ts` | `60d295d2ed17bb94`, `85acda039842d511`; `set-mark`: 0 вхождений | те же; 0 вхождений |
| рабочие контейнеры | 10 healthy | 10 healthy, без перезапусков (`functions` `Up 2 hours` с выкатки 0005) |
| CI-контейнеры | остановлены | остановлены (0 running), watchdog завершён |

## Выполненные на VPS команды
Чтение: `psql` с `default_transaction_read_only=on` (рабочая БД и CI-БД), `readlink`, `sha256sum`, `grep -c`, `docker compose -p vpslocalappshablon ps`, `docker ps`/`inspect`, `ci-watchdog.sh sample`, чтение логов.
**Запись (CI и служебные файлы):** `ci-sync-src.sh` ×2 (`incoming/`, `ci-src/`); `scp` временных скриптов в `incoming/b9-*.sh` и их запуск (`nohup`); `ci-stack.sh up|test|stop` ×2 (только CI; `up` перезапускает `rest`/`storage` CI и разворачивает функции из `ci-src`); копии логов `logs/ci-integration-0009-run1.log`, `logs/ci-integration-0008-run4.log`, новые `logs/ci-watchdog-0009*.log`. Уборка по точным именам: `incoming/b9-run.sh`, `incoming/b9-run2.sh`, `ci-src/b9-run2.sh` (временный скрипт попал в архив синхронизации, потому что я создал его одновременно с запуском `ci-sync-src.sh`; из `ci-src` удалён, проверено: 0 файлов `b9-*`).
Не выполнялось: любые записи в рабочую БД и контейнеры, `reset`, `down`, `-v`, `prune`, правки `.env`, деплой.

## Не проверено и ограничения
- **`pnpm check:edge-functions` — не проверено:** Deno 2.1.4 на этой машине нет. Заменой служит только исполнение кода Edge-функции в Edge Runtime CI-стека (35 интеграционных тестов вызывают его по-настоящему), это не проверка типов Deno.
- **Полный набор интеграционных тестов не запускался** (по задаче — в 0011): `variants-and-seed` и остальные файлы, кроме перечисленных, в этой задаче не прогонялись.
- **Экран не менялся**: UI с переключателем пометки — задача 0010; `PlatformShop.mark` в клиенте необязательное, существующие фикстуры не менялись.
- Сбой `platform-admin-mfa` в прогоне 1 объяснён по косвенным данным (холодный старт Storage), холодный повтор не делался; если он повторится в полном прогоне 0011, его надо разбирать отдельно (смотреть текст ошибки `upload`, которого тест не выводит).
- Выкатка Edge-действия и миграции на рабочий VPS не выполнялась (рабочая функция без `set-mark`).

## Отклонения от задачи и принятые решения
- Ответ действия — «плоский» `{ shop_id, mark }` (как у `handover-cancel`), а не `{ mark: … }` в обёртке: клиент и тесты на это опираются.
- Для `invalid_mark: 400` добавлены тесты по тексту исходников: код недостижим через Edge-функцию (zod отвечает `invalid_body` раньше), а Deno-проверки нет.
- Новый файл `mark-messages.ts` вместо правки `delete-messages.ts`: тексты ошибок пометок не относятся к удалению каталога; шаблон — тот же (чистая функция + отдельный тест).
- Прогон 2 — только два файла (новый и тот, что упал в прогоне 1), с ожиданием готовности сервисов; остальные три файла в прогоне 1 уже прошли на том же коде.
- SSH: проверку хоста не отключал (`UserKnownHostsFile` владельца); при серии быстрых подключений sshd дважды отвечал «Connection timed out during banner exchange» — выждал минуту, это не затронуло VPS.

## Вопросы и блокеры к владельцу или управляющему
- Блокеров нет. Управляющему на заметку: стоит ли отдельной маленькой задачей научить `ci-stack.sh up` ждать готовности `rest`/`storage` после их перезапуска (иначе первый тестовый файл прогона может попасть на холодный Storage); в этой задаче скрипт не менялся.

## Состояние рабочего дерева
`git status --short`:
```
 M CLAUDE.md
 M infra/migrations.sha256
 M infra/scripts/ci-sync-src.sh
 M package.json
 M scripts/lib/migration-integrity-manifest.ts
 M scripts/lib/migration-integrity.test.ts
 M scripts/lib/migration-plan.test.ts
 M scripts/lib/migration-plan.ts
 M src/features/admin/components/CreateDemoDialog.tsx
 M src/features/admin/functions-api.ts
 M src/features/admin/pages/PlatformShopsPage.test.tsx
 M src/features/admin/pages/PlatformShopsPage.tsx
 M src/features/admin/pages/ShopsPage.tsx
 M supabase/functions/_shared/admin-auth.ts
 M supabase/functions/platform-admin/index.ts
 M tests/integration/function-privileges.test.ts
 M tests/integration/security/platform-admin-mfa.test.ts
?? .claude/rules/agent-bridge.md
?? 3
?? agent-bridge/
?? prompt1.md
?? prompt2.md
?? prompt3.md
?? promptresearch.md
?? scripts/agent-bridge.ts
?? scripts/lib/agent-bridge.test.ts
?? scripts/lib/agent-bridge.ts
?? src/features/admin/mark-messages.ts
?? src/features/admin/platform-shops-view.test.ts
?? src/features/admin/platform-shops-view.ts
?? src/features/admin/shop-marks.test.ts
?? supabase/migrations/20261202090000_platform_shop_marks.sql
?? tests/integration/security/platform-shop-marks-edge.test.ts
?? tests/integration/security/platform-shop-marks.test.ts
```
Из этой задачи в дереве: `platform-admin/index.ts`, `_shared/admin-auth.ts`, `functions-api.ts`, `mark-messages.ts`, `shop-marks.test.ts`, `platform-shop-marks-edge.test.ts` и этот отчёт; остальное осталось от прежних задач и правок владельца. Ничего не закоммичено и не отправлено; временные файлы в корне удалены.

## Предложение следующего шага
0010: экран «Все магазины платформы» — переключатель пометки на карточке (`SHOP_MARKS` / `NO_MARK_LABEL`, `platformApi.setMark`, обновление без перезагрузки, ошибки через `explainMarkError`), фильтр и сортировка по пометке в `platform-shops-view.ts` (поле `mark` в `PlatformShopsView`, значения «Без пометки» и три пометки), компонентные тесты. Затем 0011: выкатка миграции и функции на рабочий VPS (`release.sh`, `owner_approval: standing`) и полный CI-прогон набора.
<!-- END -->
