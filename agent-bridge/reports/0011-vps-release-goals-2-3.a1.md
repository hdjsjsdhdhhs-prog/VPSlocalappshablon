---
task: "0011"
attempt: 1
result: partial
created: 2026-12-02
---

# Отчёт по задаче 0011, попытка 1

## Итог одной строкой
Остановился на п. 1: на VPS уже выкачено то, что должна была выкатить эта задача (миграция применена, ledger = 23, релиз `20261202T111248Z-763438f` активен), причём не в этой сессии. По условию «если картина другая — остановись и опиши» я ничего на VPS не писал (ни бэкапа, ни `release.sh`, ни CI-прогона); сделал только read-only проверки и ниже описываю, что именно найдено и что из критериев закрыто, а что нет.

## Что найдено (расхождение с задачей)
Задача ожидала: ledger 22, таблицы пометок нет, `www/current` → релиз `20261202T073743Z-763438f`. Фактически (VPS, 2026-12-02 ~11:32Z):
- `www/current` → `/opt/vpslocalappshablon/supabase/www/releases/20261202T111248Z-763438f`.
- ledger = 23, последняя запись `20261202090000_platform_shop_marks`; `private.platform_shop_marks` существует.
- `logs/migrations.log`: в 11:07:25Z `plan: mode=apply applied=22 pending=1`, «backup before migrating existing data», в 11:07:34Z `apply 20261202090000_platform_shop_marks.sql` → `done: 23/23`; в 11:13:45Z повторный запуск `plan: mode=skip applied=23 pending=0 … nothing to apply`.
- В `releases/` есть ещё каталог `20261202T110628Z-763438f` (11:06:29Z) и `20261202T111248Z-763438f` (11:12:48Z); `functions-previous` создан 11:13:47Z; контейнер `functions` перезапущен ~11:14Z (на момент проверки «Up 18 minutes»).
- В `GIT_STATUS` релиза `…111248Z` перечислены `prompt-b11-before.txt`, `prompt-b11-mid.txt`, `prompt-b11-state.sh`: следы предыдущей сессии исполнителя по этой же задаче. Локально этих файлов уже нет, отчёта 0011 в `reports/` не было. Я не знаю, что именно та сессия проверяла до выкатки (CI-прогон п. 3, `pnpm check`), у меня есть только следы на сервере.

Вывод: выкатка, по всем наблюдаемым признакам, выполнена целиком, но не оформлена отчётом, и доказательств выполнения пунктов 0, 2, 3 и 4 задачи у меня нет.

## Основание для работы
`owner_approval: standing`. В этой сессии я выполнял только чтение на VPS (SSH, `psql` с `default_transaction_read_only=on`, `grep`, `sha256sum`, `ls`, `cat`, `tail`, `docker compose ps`/`docker ps`). Записей на VPS я не делал.

## Чек-лист `CLAUDE.md` §3 (для моих read-only действий; записи не выполнялись)
1. Каталог: `D:\VPSlocalappshablon`; на VPS `/opt/vpslocalappshablon`. 2. Remote репозитория: `origin` = VPSlocalappshablon (в этой сессии git-команд, меняющих состояние, и `release.sh` не запускал). 3. Compose project `vpslocalappshablon`. 4. PostgreSQL: контейнер `vpslocalappshablon-db`, `docker exec … psql`. 5. Базу не менял; запросы только на чтение (`default_transaction_read_only=on`). 6–8. Оригинал, старый Supabase ref и production credentials не использовались; `.env` не читал. 9. Webhook не затрагивался. 10. Службы VPS не трогал.

## Что проверено на VPS (read-only), результат
| Проверка | Результат |
| --- | --- |
| 10 контейнеров проекта | 10 в статусе healthy/Up; 9 — `Up 5 days`, `functions` — `Up 18 minutes (healthy)` (перезапуск при выкатке) |
| Диск | `/` 79 ГБ, занято 14 ГБ (18%) |
| Бэкап | `backup/status.json`: `{"ok":true,"mode":"incr","at":"2026-12-02T11:30:04Z",…,"offsite":"not-configured"}`; отдельно в `migrations.log` — «backup before migrating existing data» (11:07:25Z) перед применением миграции |
| Счётчики | shops 3, shop_memberships 4, platform_admins 1, auth.users 10 (те же значения, что в отчёте 0005; «до этой выкатки» я их сам не снимал) |
| PostgreSQL | `server_version_num=170006` (major 17) |
| Ledger | 23 записи, `ledger_dupes=0`, последняя `20261202090000_platform_shop_marks` |
| `private.platform_shop_marks` | существует, **0 строк**, `relrowsecurity=true`, политик 0, `has_table_privilege` для `anon` и `authenticated` (select/insert/update/delete) — `false` |
| `platform_set_shop_mark(uuid,uuid,text)` | есть, `SECURITY DEFINER`; EXECUTE: `anon=false`, `authenticated=false`, `service_role=true` |
| `platform_list_shops(uuid)` | есть; в определении (`pg_get_functiondef`, `like '%mark%'`) поле пометки присутствует; EXECUTE у `anon`/`authenticated` — `false`. **Сам вызов функции не выполнялся** (нужен актёр), проверка только по определению |
| `shop_delete_begin` | в определении упоминается `platform_shop_marks` (удаление пометки вместе с магазином) |
| Строки в бандле `www/current/assets/*.js` (`grep -F -c`, сумма по файлам) | «Заинтересовало» 2; «Готов к отправке» 2; «Без пометки» 1; «По пометке» 1; `platform-mark` 1; «Опубликованные» 1; «Черновики» 1; «Показано» 1; «Показать все» 2 — все найдены |
| `functions/platform-admin/index.ts` | на VPS и в репозитории LF-хеш совпал: `e8ae1ef4…99031d`; в файле на VPS `set-mark` встречается 3 раза |
| `functions/_shared/admin-auth.ts` | на VPS и в репозитории LF-хеш совпал: `f5bce1ef…34d6f6` |
| Манифест миграций | `migrations.log`: `integrity ok: 23 files match migrations.sha256`; релиз содержит 23 файла миграций, последний `20261202090000_platform_shop_marks.sql` |
| CI-стек | запущенных контейнеров `vpslocalappshablon-ci*` — 0 (остановлен) |

## Критерии приёмки
- [ ] 10 пунктов чек-листа до записи; бэкап `ok` до выкатки: **мной не выполнено** (записей не было). Косвенно: бэкап перед миграцией в `migrations.log`, `incr` 11:30:04Z `ok:true`.
- [ ] `pnpm check`, `pnpm check:migration-integrity`, предварительный CI-прогон п. 3: **мной не запускались**; результата CI-прогона предыдущей сессии у меня нет.
- [ ] `release.sh` с `RELEASE <id> DONE` в моей сессии: **не запускался**; по следам на сервере релиз `20261202T111248Z-763438f` активен, миграция применена ровно одна (`applied=22 pending=1`, затем `skip applied=23`); лога самого `release.sh` у меня нет, `SMOKE PASSED` не подтверждён.
- [x] Таблица пометок есть, пуста, права закрыты; `platform_list_shops` с полем пометки (по определению), `set-mark` в функции на VPS, строки интерфейса в бандле — см. таблицу выше.
- [~] Счётчики совпадают с отчётом 0005 (3/4/1/10); «до/после» именно этой выкатки не сравнивал; `platform_admins` по-прежнему 1; пометок 0.
- [x] Список команд и `git status --short` — ниже.
- [x] Инструкция владельцу — ниже.

## Не проверено и ограничения
- `pnpm check`, `pnpm check:migration-integrity`, `pnpm check:edge-functions` (Deno 2.1.4 на машине нет, как и в 0005) — не запускались.
- Предварительный CI-прогон (`ci-sync-src.sh`, `ci-stack.sh up|test|stop`) — не запускался; кто и с каким результатом гонял его до выкатки, неизвестно.
- `smoke.sh` не запускался; `SMOKE PASSED` после релиза `…111248Z` не подтверждён.
- Вызов `platform_list_shops` не выполнялся; поле пометки подтверждено только по тексту определения.
- Остальные Edge-функции (`checkout`, `my-orders` и т. д.) сравнивал не все: хеши сверены только для `platform-admin/index.ts` и `_shared/admin-auth.ts`.
- Интерфейс в браузере не открывал, вход под администратором (TOTP) не выполнял.
- Установить, какая именно сессия и в какое время выкатила релиз, я не могу; запись `…110628Z` в `releases/` (без соответствующего `www/releases/…`) похожа на промежуточную попытку. Не интерпретирую это дальше.

## Находка для управляющего (код не правил)
`infra/scripts/restore-test.sh:109` проверяет «22 migrations in the ledger» (`[ "$n" = 22 ]`), там же в заголовке `22 migrations`. После применения 23-й миграции это условие вернёт ошибку при следующей репетиции восстановления. Это не часть задачи 0011 и я файл не менял; стоит отдельной маленькой задачей обновить ожидаемое число (и сверить `restore-canary.sh`).

## Отклонения от задачи и принятые решения
- Остановился на п. 1, потому что картина другая (задача прямо требует остановиться). Повторять бэкап, CI-прогон и `release.sh` не стал: выкатывать нечего (`pending=0`), а повторная запись на рабочий VPS без новых оснований — лишний риск.
- SSH: у среды агента `known_hosts` отличается от владельца; проверку хоста не отключал. Отпечаток ED25519 `SHA256:y2g546+UN49EzLFt0SU85UsxNEKYUh9aNEo3gfrr57c` для `144.31.234.199` сверен по `C:\Users\Zhenya\.ssh\known_hosts` (`ssh-keygen -lf`), подключение — со `StrictHostKeyChecking=yes` и `UserKnownHostsFile` на этот файл. Ключ указан путём, содержимое не читалось.
- Временные скрипты `_b11-pre*.sh` создавал в корне репозитория и удалил; на VPS файлов не создавал (скрипты передавались через stdin).

## Вопросы и блокеры к управляющему
1. Принять состояние VPS как выполненную выкатку (критерии кода/БД подтверждены read-only выше), а недостающие доказательства (CI-прогон, `pnpm check`, `smoke.sh`) закрыть отдельной короткой задачей без записей на VPS, кроме `ci-stack`? Либо поставить задачу на повторный `release.sh --skip-tests` (идемпотентен: миграций к применению нет) ради подтверждённого `SMOKE PASSED` и записанного вывода.
2. Нужна ли отдельная задача на `restore-test.sh`/`restore-canary.sh` (ожидание 22 миграций).
Владельцу вопросов нет.

## Выполненные команды
Все — чтение. На VPS: `readlink -f`, `docker compose ps`, `docker ps`, `df -h`, `cat/tail` файлов `backup/status.json`, `logs/backup.log`, `logs/migrations.log`, `ls`, `cat GIT_COMMIT/GIT_STATUS`, `psql` с `PGOPTIONS='-c default_transaction_read_only=on'`, `grep -F -c`, `sed | sha256sum`. Локально: `ssh-keygen -lf` (отпечаток), `git status --short`, расчёт LF-SHA-256 двух файлов функций (PowerShell). Записывающих команд на VPS нет.

## Изменённые файлы
- `agent-bridge/reports/0011-vps-release-goals-2-3.a1.md` — этот отчёт. Других правок в репозитории я не делал.

## Инструкция владельцу для приёмки целей 2 и 3 (без секретов)
По проверкам сервера новая версия уже на `https://app.144-31-234-199.sslip.io`.
1. Откройте `https://app.144-31-234-199.sslip.io/admin`, войдите e-mail администратора платформы и паролем (если вы уже меняли временный пароль — своим).
2. Если система просит — введите код из приложения-аутентификатора (без этого `/admin/platform` не загружает список).
3. Перейдите в «Все магазины платформы» (`/admin/platform`). Должны появиться: фильтр «Тип» (все / опубликованные / черновики и т. п.), фильтр «Пометка» («Без пометки», «Заинтересовало», «Готов к отправке»), выбор сортировки, строка «Показано …» и кнопка «Показать все».
4. На карточке магазина найдите переключатель пометки. Выберите «Заинтересовало»: пометка должна появиться без перезагрузки страницы. Обновите страницу (F5): пометка сохранилась. Выберите «Готов к отправке», затем сбросьте пометку (снова «Без пометки»).
5. Проверьте фильтр «Пометка» и сортировку по пометке: список меняется, «Показать все» сбрасывает фильтры.
6. Приватность: откройте «Мои магазины» (`/admin`) как владелец магазина или выйдите и войдите владельцем: пометок там нет, они видны только администратору платформы.
7. Пометки ставьте на тестовых или собственных магазинах: на сервере сейчас 0 пометок, я их не ставил.
Чего я не мог проверить: вход с TOTP, внешний вид и работу переключателя в браузере, обновление без перезагрузки.

## Состояние рабочего дерева
`git status --short` (без строк ` M`, они те же, что у владельца и предыдущих задач; из новых — только этот отчёт):
```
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
Ничего не закоммичено и не отправлено.

## Предложение следующего шага
(решает управляющий) Принять выкатку по read-only доказательствам и поставить маленькую задачу «подтверждающая проверка»: `pnpm check` + `pnpm check:migration-integrity` + `smoke.sh` на VPS (read-only) и, если нужно, CI-прогон файлов из п. 3 на CI-стеке; отдельно — правка ожидаемого числа миграций в `restore-test.sh`.
<!-- END -->
