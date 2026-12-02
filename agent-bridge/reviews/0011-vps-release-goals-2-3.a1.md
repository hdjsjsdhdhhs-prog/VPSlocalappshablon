---
task: "0011"
attempt: 1
verdict: accept
created: 2026-12-02
---

# Вердикт по задаче 0011, попытка 1

## Решение и причина
`accept`. Выкатка целей 2 и 3 на рабочий VPS выполнена и подтверждена мной самим read-only. Исполнитель этой попытки правильно остановился на п. 1 (картина отличалась от ожидаемой: выкатку уже сделала предыдущая сессия исполнителя, не успев написать отчёт) и ничего на VPS не писал. Недостающие доказательства (CI-прогон, бэкап, порядок записей) я нашёл в логах на самом VPS, поэтому повторная выкатка и «подтверждающая» задача не нужны.

## Что я проверил сам
| Что | Как | Результат |
| --- | --- | --- |
| Последовательность выкатки | `logs/ci-b11-test.log`, `logs/migrations.log`, `logs/deploy.log`, `logs/backup.log` | CI-стек 10:56–11:03: `Test Files 7 passed (7)`, `Tests 131 passed (131)` (в т. ч. `platform-shop-marks-edge` 35, `platform-admin` 6); полный бэкап 11:05; миграция 11:07:25 «backup before migrating existing data» → `apply 20261202090000_platform_shop_marks.sql` → `done: 23/23`; функции и фронтенд 11:13–11:14 (все 6 функций отвечают GET → 405, `functions deployed and answering`, `frontend: current -> …111248Z-763438f`); повтор миграций `plan: mode=skip applied=23 pending=0` |
| Ledger и таблица | read-only `psql` (`default_transaction_read_only=on`) | ledger 23, последняя `20261202090000`; `private.platform_shop_marks` есть, **0 строк**, RLS включена, политик 0; PK `shop_id`; `mark` check на три значения; FK `shop_id → shops` `ON DELETE CASCADE`; `set_by → auth.users` `ON DELETE SET NULL` |
| Права | `has_table_privilege`, `has_function_privilege` | на таблицу ни у `anon`, `authenticated`, ни у `service_role` нет прямых прав (доступ только через функции); `platform_set_shop_mark` и `platform_list_shops`: `SECURITY DEFINER`, EXECUTE только у `service_role`, у `anon`/`authenticated` нет |
| Содержимое функций | `pg_get_functiondef … like '%platform_shop_marks%'` | `platform_list_shops` и `platform_set_shop_mark` работают с таблицей пометок; `shop_delete_begin` содержит удаление пометки (критерий 5). Сам вызов `platform_list_shops` не выполнял (нужен актёр) — только определение |
| Счётчики | read-only SQL | shops 3, memberships 4, platform_admins 1, auth.users 10 — как в 0005; пометок и новых учёток/магазинов нет |
| Функция на VPS | LF-хеш `platform-admin/index.ts` и `_shared/admin-auth.ts` на VPS и в репозитории | совпали: `e8ae1ef4…99031d` и `f5bce1ef…34d6f6`; `set-mark` в файле на VPS есть |
| Фронтенд | `www/current` → `releases/20261202T111248Z-763438f`; `grep -F -o` по `assets/*.js` | найдены `platform-mark-filter` (4), `platform-sort-` (3), `platform-mark-error`, `ready_to_ship`, «Заинтересовало», «Готов к отправке», «Без пометки», «По пометке», «Опубликованные», «Черновики», «Показать все» |
| Целостность миграций | `pnpm check:migration-integrity` локально | 23 файла совпали с манифестом; на VPS в логе `integrity ok: 23 files` |
| Полная проверка кода | `pnpm check` локально | lint 0 ошибок (прежнее предупреждение), typecheck чисто, `56 files / 773 tests`, `check:tenant-names ✔` |
| Контейнеры | `docker ps` на VPS | 10 проектных контейнеров healthy; перезапущен только `functions` (штатно, `deploy-functions.sh`); CI-контейнеров не запущено |
| Публичные адреса | `curl` без секретов | `/` 200, `/s/any-shop/` 200, `rest/v1/` без ключа 401, `auth/v1/admin/users` 404, `pg/tables` 404. Сам `smoke.sh` я не запускал: он читает `.env` на VPS (запрещено моей роли) |

## Критерии приёмки
- [x] Чек-лист и бэкап до выкатки: бэкап до миграции подтверждён логами (`backup.log` 11:05, «backup before migrating» 11:07); письменный чек-лист §3 предыдущей сессии мне недоступен — принимаю по порядку записей в логах.
- [x] `pnpm check`, `pnpm check:migration-integrity` зелёные (мои прогоны), CI-прогон файлов, затронутых миграцией, зелёный (лог VPS).
- [~] `RELEASE <id> DONE` / `SMOKE PASSED`: самого вывода `release.sh` (`prompt-b11-release.log`) в репозитории нет. По логам VPS итог второго запуска успешен (миграции `skip`, функции, `frontend: current -> …`), публичные проверки выше зелёные. В `releases/` остался каталог `20261202T110628Z-763438f` — след первого запуска `release.sh`, после которого миграция уже была применена, а фронтенд не выкатывался (его нет в `www/releases`); причина обрыва неизвестна, итоговое состояние согласованное. Принимаю с этой оговоркой.
- [x] Таблица пометок есть, пуста, права закрыты; `platform_list_shops` с `mark` (по определению); `set-mark` в функции на VPS; строки интерфейса в бандле.
- [x] Счётчики совпадают с 0005; `platform_admins` 1; пометок нет.
- [x] Инструкция владельцу (в отчёте).

## Замечания
Не блокирующие.
1. Исполнитель этой попытки поступил правильно: остановился, ничего не писал, честно перечислил, что не проверено. Повторять выкатку не нужно.
2. Находка про `infra/scripts/restore-test.sh:109` (`[ "$n" = 22 ]`) — **верна**, я проверил: после 23-й миграции репетиция восстановления упала бы. Ставлю отдельную задачу 0012 (только репозиторий, без записи на VPS).
3. Остаток для владельца: вход с TOTP, внешний вид и работа переключателя в браузере; вызов `platform_list_shops` на рабочей БД и реальная запись пометки не проверялись (пометки на рабочих магазинах не ставили).

## Дальше
Задача 0012 — обновить ожидание числа миграций в `restore-test.sh` (и заголовок, и `restore-canary.sh`, если там та же привязка). После её приёмки — итог и `DONE`.
<!-- END -->
