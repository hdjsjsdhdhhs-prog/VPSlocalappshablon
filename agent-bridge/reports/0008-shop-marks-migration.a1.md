---
task: "0008"
attempt: 1
result: partial
created: 2026-12-02
---

# Отчёт по задаче 0008, попытка 1

## Итог одной строкой
Миграция `20261202090000_platform_shop_marks.sql`, манифест и 29 интеграционных тестов готовы; на CI-стеке все 29 новых тестов и 29 из 30 файлов набора зелёные, но один **прежний** тест (`variants-and-seed`, `tenant:seed` ×6) упал по таймауту 60 с (60,1 с; изолированно 67,6 с), поэтому результат `partial`. Попутно тест нашёл ошибку в решении №4 («каскада достаточно»): удаление магазина с пометкой падало, миграция исправлена переопределением `private.shop_delete_begin`. Рабочая БД не менялась.

## Основание для записи
`owner_approval: standing`, запись только в рамках задачи (`GOALS.md`, «Режим автономной работы», п. 1; «Границы» задачи): `ci-sync-src.sh`, `ci-stack.sh up|test|stop`, применение единственной новой миграции к **CI-БД**, служебные файлы CI в `/opt/vpslocalappshablon` (`ci-src/`, `incoming/`, `logs/`). Рабочая БД, её контейнеры и `.env` не затрагивались.

## Чек-лист `CLAUDE.md` §3 (до первой записи; это CI-проект, не рабочий)
1. Проект/каталог: `D:\VPSlocalappshablon`; на VPS — `/opt/vpslocalappshablon/ci-stack`, `ci-src` (CI), рабочее — `/opt/vpslocalappshablon/supabase`.
2. Git remote: `origin` = `https://github.com/hdjsjsdhdhhs-prog/VPSlocalappshablon.git` (его же проверяет `ci-sync-src.sh`).
3. Compose project: **`vpslocalappshablon-ci`** (рабочий — `vpslocalappshablon`, его контейнеры не трогались: 10 из 10 healthy до и после).
4. PostgreSQL endpoint: контейнер CI-БД `supabase_db_vpslocalappshablon` (unix-сокет через `docker exec`), CI API `127.0.0.1:54421`; не рабочая БД.
5. База: `postgres` CI-стека (одноразовая, 18 МБ); миграция применялась только к ней.
6. Совпадений с оригиналом нет (оригинал не открывался).
7. Старый Supabase ref не использовался (`check_ci_env` и watchdog следят за `supabase.co`/ref в логах: `realurl=0`).
8. Production credentials не использовались: `ci-stack.sh` проверяет, что секреты CI отличаются от рабочих; значения не печатались.
9. Telegram webhook не затрагивался: в CI — мок Bot API и placeholder-токен.
10. Работающие службы VPS: только наблюдение watchdog (в просмотренных замерах `prod_running=10 prod_unhealthy=0 oom_kernel=0 oom_docker=0`; watchdog не сработал ни в одном прогоне, каждый дошёл до штатного `ci-stack.sh stop`); ресурсы CI ≤ 2,0 vCPU по лимитам стека.

## Что сделано
1. **Миграция** `supabase/migrations/20261202090000_platform_shop_marks.sql`:
   - `private.platform_shop_marks(shop_id uuid primary key references public.shops(id) on delete cascade, mark text not null check (mark in ('interested','declined','ready_to_ship')), set_by uuid references auth.users(id) on delete set null, updated_at timestamptz not null default now())`; `enable row level security` без политик; `revoke all … from public, anon, authenticated`;
   - `public.platform_set_shop_mark(p_actor, p_shop_id, p_mark) returns jsonb` (`security definer`, `search_path = ''`): `private.assert_platform_admin(p_actor)` первым; `p_mark` не `null` и не из трёх значений → `invalid_mark`; несуществующий магазин (или `null`) → `shop_not_found` (с `for key share`, чтобы магазин нельзя было удалить между проверкой и вставкой); `null` → `delete`, иначе `insert … on conflict (shop_id) do update` (`set_by = p_actor`, `updated_at = now()`); возвращает `{shop_id, mark}`;
   - `platform_list_shops` — `create or replace`, дословно определение из `20261102090200` + ключ `mark` (`null`, если пометки нет), порядок `created_at desc, slug` прежний;
   - **`private.shop_delete_begin`** — `create or replace` из `20261113090000` + одна строка `delete from private.platform_shop_marks where shop_id = p_shop.id;` (см. «Находка»);
   - `revoke … from public, anon, authenticated` и `grant execute … to service_role` для двух public-функций; `revoke` для `shop_delete_begin`.
   Хеш SHA-256 (LF): `e9ed409ec008d32204199908ec59f9b1ed27ace3ddfde542a833c8806a7dd34a`.
2. **Манифест:** `scripts/lib/migration-plan.ts` (стадия `5A`), `scripts/lib/migration-integrity-manifest.ts` (запись с хешем), `infra/migrations.sha256` (сгенерирован `pnpm vps:migration-manifest`, 23 строки).
3. **Тесты:**
   - новый `tests/integration/security/platform-shop-marks.test.ts` — 29 тестов;
   - обновлены прежние тесты, привязанные к числу миграций и составу функций (см. «Отклонения»);
   - два новых юнит-теста `5A` в `scripts/lib/migration-integrity.test.ts`: форма миграции (приватная таблица, RLS без политик, нет grant клиентским ролям, две public-функции service_role-only) и «`shop_delete_begin` идентична версии 4B, кроме одной строки».
4. **Прогоны на CI-стеке** (ниже).

## Находка: каскада FK недостаточно (решение №4 опровергнуто тестом)
Задача велела «ничего не менять в функциях удаления (каскад FK достаточен — проверь тестом)». Проверка показала обратное. Первый прогон на CI (первая версия миграции без правки удаления): тесты «DEMO shop (demo-delete)» и «live shop (shop-delete…)» упали с
`{"error":{"code":"deletion_verification_failed","details":{"private.platform_shop_marks":1}}}` (HTTP 409).
Причина: шаг 1 удаления (`private.shop_delete_begin`) вручную очищает таблицы магазина, а строку `public.shops` оставляет (`status = 'deleting'`) до `finalize`; сразу после этого `private.shop_leftover_rows` перебирает **все** таблицы `public`/`private` со столбцом `shop_id` и отказывает, пока в любой осталась строка этого магазина. Каскад срабатывает только при удалении самой строки магазина (в `finalize`), то есть слишком поздно. Прямое удаление строки (`delete from shops`) каскадом проходило — это отдельный тест, он зелёный.
Исправление по образцу репозитория (так 4B добавил `purge_shop_bot`): пометка удаляется в `shop_delete_begin`; каскад остаётся запасным; страховочная проверка `shop_leftover_rows` не тронута. Копия функции механически сверена с 4B: отличается ровно одной добавленной строкой (`node`-сравнение построчно, плюс юнит-тест).
Это затрагивает функции удаления, которые решение №4 просило не менять, и делает миграцию «не ровно» из пяти перечисленных частей (добавлена шестая). Без этого цель 3 критерий 5 («удаление магазина по-прежнему проходит») невыполним. Прошу управляющего признать это в вердикте.

## Проверки (только реально выполненные)
| Команда | Результат |
| --- | --- |
| `pnpm check > лог && echo CHECK_OK \|\| echo CHECK_FAILED` (финальная версия) | **`CHECK_OK`**: lint `0 errors, 1 warning` (то же, что до задачи), `Test Files 55 passed (55)`, `Tests 694 passed (694)` (было 692: +2 теста `5A`), `check:tenant-names ✔` |
| `pnpm check:migration-integrity` | `all 23 reviewed migration file(s) … match the approved SHA-256 (baseline 11, 3A 5, 3B 4, 4A 1, 4B 1, 5A 1)` |
| `pnpm vps:migration-manifest --check` | `OK  infra/migrations.sha256 matches 23 reviewed migration(s)` |
| `pnpm test scripts/lib/migration-plan.test.ts scripts/lib/migration-integrity.test.ts` | `Tests 45 passed (45)` |
| `pnpm typecheck`, `eslint` по новому и изменённым файлам | чисто |

### CI-стек: `ci-stack.sh test` (весь набор `pnpm test:integration`), раннер под `systemd-run CPUQuota=40%`, watchdog запущен до `up` и остановлен после
| Прогон | Что в БД CI | Результат |
| --- | --- | --- |
| 1 (08:19Z) | первая версия миграции (без правки удаления), ledger 22 → 23 | 30 файлов: 29 ✓, 1 ✗; 415 тестов: 413 ✓, **2 ✗** (удаление DEMO и live с пометкой — находка выше). Все прежние файлы зелёные |
| 2 (08:47Z) | финальный файл применён целиком (одна транзакция), `shop_delete_begin` чистит пометку | `Test Files 1 failed \| 29 passed (30)`, `Tests 1 failed \| 414 passed (415)`; **`platform-shop-marks` 29/29 ✓**, `shop-deletion` 19 ✓, `demo-deletion` 14 ✓, `platform-admin-mfa` 17 ✓, `function-privileges` 11 ✓; упал `variants-and-seed` (таймаут 60 с) |
| 3 (09:14Z) | то же | только `variants-and-seed`, 2 попытки подряд: оба раза тот же тест ✗ (67,6 с и 67,1 с), 4 других теста файла ✓ |
| диагностика (09:22Z) | то же | замеры под тем же лимитом CPU: `node -e 0` 0,1 с; `pnpm -s exec tsx -e 0` **4,4 с**; `tenant:seed` 8,0–8,8 с на запуск (6 запусков ≈ 50 с); CI-БД: 6 магазинов, 55 объектов Storage, 18 МБ, раздувания нет, пометок 0 |
| 4 (09:26Z) | то же | `variants-and-seed` с `--testTimeout=180000` **в командной строке** (файл теста не менялся): `Tests 5 passed (5)`, нужный тест 68,8 с — **функционально зелёный, падает только по лимиту 60 с** |

Падение `variants-and-seed` — не в моём коде, но и не «зелёный набор»: тест в прошлых прогонах занимал 45,6 с (01.12) и 37,5 с (02.12 ночью), в первом моём прогоне 59,9 с (прошёл с запасом 130 мс), во втором 60,1 с (упал). Сравнение условий: загрузка хоста и CI сходна (host_cpu 23–35%, load1 2,2–2,9, свободная память ~5 ГБ во всех прогонах); `sar`: `%steal` 0,41% ночью → 0,97% и 2,00% в моих окнах (мало, но выросло); другие тесты, которых миграция не касается, тоже стали медленнее (`function-privileges` 38 → 39 → 47 с, `demo-deletion` 55 → 62 → 70 с), а `checkout-orders` не изменился; весь набор: 1134 с (до) против 1312 и 1406 с. Вывод по данным: время теста определяется стартом `tsx` (4,4 с из ~8 с на запуск) при потолке 40% CPU, и сейчас хост медленнее, чем ночью; `tenant:seed` не обращается ни к одному объекту миграции (нет триггеров и зависимостей). **Это вывод по косвенным данным, а не A/B-эксперимент:** сравнить с БД без миграции я не мог (CI-БД не откатывается, `reset` запрещён).

## Критерии приёмки
- [x] `pnpm check`, `pnpm check:migration-integrity`, `pnpm vps:migration-manifest --check` зелёные (вывод выше).
- [~] Миграция содержит таблицу, RLS без политик, `revoke`, `platform_set_shop_mark`, `create or replace platform_list_shops` с `mark`, `revoke/grant`; прежние поля сохранены (тест сравнивает набор ключей: 17 прежних + `mark`) — **плюс** переопределение `shop_delete_begin` (шестая часть, обоснована выше).
- [~] Новые тесты и прежний набор зелёные на CI-стеке: **новые 29/29 ✓; прежние — 29 файлов ✓ и 1 файл с одним тестом ✗ по таймауту 60 с** (функционально зелёный при увеличенном лимите, прогон 4). Полностью зелёного прогона набора **нет** — не заявляю.
- [x] Тесты приватности покрывают токены владельца, менеджера, anon и не-администратора, REST и RPC (+ администратор aal1 и aal2 через API).
- [x] Рабочая БД не менялась: до/после `users 10`, `platform_admins 1`, `shops 3`, `memberships 4`, ledger **22**; таблицы `private.platform_shop_marks` и функции `platform_set_shop_mark` на рабочей БД нет.
- [x] `git status --short`: изменены/добавлены миграция, манифест (`infra/migrations.sha256`, `migration-plan.ts`, `migration-integrity-manifest.ts` и два их теста), новый интеграционный тест, **два прежних интеграционных теста** (см. «Отклонения») и этот отчёт; остальное — как до задачи.

## Покрытие пункта 3 задачи → тесты `platform-shop-marks.test.ts` (29)
- Ставит/меняет/сбрасывает, три значения, повтор идемпотентен, одна пометка на магазин, общая для администраторов (`set_by`), другой магазин не затронут → `describe('set, change and clear')` (5).
- `platform_list_shops`: набор ключей (17 прежних + `mark`), `mark: null` без пометки, значение после установки, остальное в записи не меняется, порядок списка тот же, DEMO, Edge-действие `list` отдаёт `mark` → `describe('platform_list_shops …')` (4).
- Приватность (владелец, менеджер, anon, пользователь без `platform_admins`, администратор aal1 и aal2 через API): чтение REST (в `public` и `Accept-Profile: private`, и через `supabase-js .schema('private')`) — отказ/пусто, данных нет; запись REST (POST, upsert, PATCH, DELETE, в т. ч. `Content-Profile: private`) — отказ, БД не изменилась; RPC `platform_set_shop_mark`/`platform_list_shops` — `permission denied`; service_role с `p_actor` владельца/менеджера/постороннего/случайного/`null` — `forbidden`, и с чужой aal2-сессией; администратор без aal2 — `mfa_required` (без сессии, со своей aal1, с чужой); `shops` не содержит `mark`, нет столбцов/таблиц с таким именем в `public`; таблица: RLS включён, политик нет, нет прав у anon/authenticated, FK каскадный → `describe('privacy …')` (7).
- Неверное значение (`foo`, пустая строка, регистр, пробелы, `ready-to-ship`, `'null'`) → `invalid_mark`; несуществующий магазин/`null` → `shop_not_found`; `check`, `not null` и FK таблицы не дают вставить мусор даже владельцу БД → `describe('bad input')` (9 = 7 + 2).
- Каскад: удаление DEMO (`demo-delete`) и обычного (`shop-delete` с step-up TOTP) убирает строку, удаление проходит; прямое удаление строки магазина; чужие пометки остаются → `describe('deleting a shop …')` (3).
- Пометка не влияет на магазин (строка `shops` целиком, члены, остатки, витрина для anon, каталог, вид для владельца — до/с каждой пометкой/после сброса) → `describe('a mark does not affect the shop')` (1).

## Выполненные на VPS команды
Чтение: `ls`/`stat`, `docker compose -p vpslocalappshablon ps`, `psql` c `default_transaction_read_only=on` по рабочей БД (счётчики до/после, `to_regclass`, `to_regprocedure`), `ci-watchdog.sh sample`, `sar`, чтение логов `logs/`.
**Запись (CI и служебные файлы):**
- `ci-sync-src.sh` ×2 (в `incoming/`, `ci-src/`; `pnpm install --frozen-lockfile` в `ci-src`);
- `scp` скриптов прогона в `incoming/b8-*.sh` и их запуск (`nohup`); по завершении они удалены по точным именам (пять файлов);
- `ci-stack.sh up|test|stop` (поднятие и остановка только CI-контейнеров; `up` каждый раз ставит пароль роли `postgres` CI-БД и перезапускает `rest`/`storage` CI — штатное поведение скрипта);
- в CI-БД: прогон 1 — применение первой версии миграции одной транзакцией вместе со строкой ledger (как `migrate()`); прогон 2 — в **одной транзакции** `drop function public.platform_set_shop_mark`, `drop table private.platform_shop_marks` (обе созданы мной в прогоне 1, таблица пуста: `marks table rows before: 0`) и повтор финального файла целиком (строку ledger не трогал); `docker restart vpslocalappshablon-ci-rest` (CI-контейнер) после схемы;
- логи `logs/ci-integration-0008-*.log`, `logs/ci-watchdog-0008-*.log` оставлены для разбора.
Не выполнялось: `reset`, `docker compose down`, `-v`, `prune`, правки `.env`, любые записи в рабочую БД и в рабочие контейнеры.

## Не проверено и ограничения
- **Полностью зелёного прогона всего набора нет** (см. таймаут `variants-and-seed`); причина названа по косвенным данным, не A/B.
- **Edge-действие `set-mark` и клиент не делались** (задача 0009): записывать пометку через Edge-функцию пока нельзя; в тестах запись идёт RPC от service_role, чтение — в том числе через Edge-действие `list`.
- Для 0009: **в `supabase/functions/_shared/admin-auth.ts` (`RPC_ERRORS`) нет `invalid_mark`** — его надо добавить (`invalid_mark: 400`), иначе ошибка уйдёт клиенту как неизвестная. `shop_not_found` (404) и `forbidden`/`mfa_required` (403) уже есть. `src/lib/database.types.ts` не регенерировался (в нём и других `platform_*` функций нет).
- Deno 2.1.4 нет: `pnpm check:edge-functions` — **не проверено** (к этой задаче не относится, функции не менялись).
- Выкатка миграции на рабочий VPS не выполнялась (по задаче) — в рабочей БД применено 22 из 23.
- Параллельный прогон CI и других задач не проверялся.

## Отклонения от задачи и принятые решения
1. **`private.shop_delete_begin` переопределена** в новой миграции (находка выше): против решения №4 и формулировки критерия «миграция содержит ровно…».
2. **Изменены прежние интеграционные тесты** (расширение списков под новую функцию, не ослабление): `tests/integration/function-privileges.test.ts` — запись `'public.platform_set_shop_mark(uuid,uuid,text)': r(false, false, true)` в allowlist (без неё тест «every public function matches the reviewed allowlist» падает); `tests/integration/security/platform-admin-mfa.test.ts` — запись `['platform_set_shop_mark', …]` в `actorCalls` (без неё тест «pg_proc has no actor RPC outside the list» падает; запись проверяется во всех отказных сценариях: без MFA, не-администратор, чужая сессия). В задаче перечислены «новый интеграционный тест (+ хелпер)», эти две правки — вынужденные.
3. **Прежние юнит-тесты манифеста** (привязаны к числу миграций и составу стадий): `migration-plan.test.ts` (стадии `…,'5A'`, `E_FILES`, 22 → 23 ×2, `EXTRA` сдвинут на `20261220090000`, чтобы остаться «позже всех проверенных»), `migration-integrity.test.ts` (22 → 23 ×3, строка CLI с `5A 1`, `entry 22` → `entry 23`, тест «нет миграций после 4B» → «после 5A» с новым последним файлом) + два новых теста `5A`.
4. **Применение финальной версии к CI-БД** не «поверх», а заменой объектов первой версии в одной транзакции (иначе `create table` упал бы): это не откатывает ничего, кроме собственных объектов задачи; ledger остался 23.
5. `docker restart vpslocalappshablon-ci-rest` после применения схемы (кеш схемы PostgREST CI), как делает `up` для `rest`/`storage`.
6. SSH: проверку хоста **не отключал**: отпечаток ED25519 сверен с `known_hosts` владельца (как в 0004/0005); `ci-sync-src.sh` — через `VPS_KNOWN_HOSTS`, остальное — `-o UserKnownHostsFile`.
7. Моя ошибка при подготовке: первая ssh-команда запуска фонового прогона не вернула управление (подшелл держал канал); сам прогон работал, дальнейшие запуски — через `nohup … &` отдельной командой.

## Вопросы и блокеры к владельцу или управляющему
- Управляющему: (а) признать правку `shop_delete_begin` (решение №4 опровергнуто); (б) решить, что делать с `variants-and-seed`: принять как известную хрупкость CI (тест на границе лимита 60 с при 6 запусках `tsx` под CPUQuota 40%) и поставить отдельную маленькую задачу (например, поднять `testTimeout` этого теста или сократить число запусков seed), либо потребовать повторный полный прогон позже; код этой задачи от решения не зависит. Владельцу вопросов нет.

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
 M src/features/admin/pages/PlatformShopsPage.test.tsx
 M src/features/admin/pages/PlatformShopsPage.tsx
 M src/features/admin/pages/ShopsPage.tsx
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
?? src/features/admin/platform-shops-view.test.ts
?? src/features/admin/platform-shops-view.ts
?? supabase/migrations/20261202090000_platform_shop_marks.sql
?? tests/integration/security/platform-shop-marks.test.ts
```
Ничего не закоммичено и не отправлено; временные файлы в корне удалены.

## Предложение следующего шага
0009: Edge-действие `set-mark` в `platform-admin` (zod `{ shopId, mark: 'interested' | 'declined' | 'ready_to_ship' | null }`, `invalid_mark: 400` в `RPC_ERRORS`, `requireAal2` уже общий) + клиентский API `platformApi.setMark`, затем экран (переключатель на карточке, фильтр и сортировка по пометке в `platform-shops-view.ts` полем `mark`). Выкатка миграции и функции на рабочий VPS — отдельной задачей с `owner_approval: standing` (применить 23-ю миграцию через `release.sh`).
<!-- END -->
