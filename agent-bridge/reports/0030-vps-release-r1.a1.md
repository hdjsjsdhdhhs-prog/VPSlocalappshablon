---
task: "0030"
attempt: 1
result: partial
created: 2026-12-04
---

# Отчёт по задаче 0030, попытка 1

## Итог одной строкой
R1 выкачен на рабочий VPS: релиз `20261204T104211Z-c4d7ce1`, `release.sh` завершился `RELEASE … DONE`, `SMOKE PASSED`, миграций применено 0 (ledger 23), воркер сжатия фото отдаётся как JavaScript с совпадающим хешем. `result: partial` из-за одного пункта: строка `cdn.jsdelivr` в бандле **есть** (2 вхождения, мёртвый fallback самой библиотеки, подробности ниже); счётчики хаба подтверждены SQL, но не живым PostgREST-запросом.

## Основание для записи
`owner_approval: standing`, `GOALS.md` «Режим автономной работы» п. 1. Писал только: бэкап (`backup/`), `release.sh` (`releases/`, `scripts/`, функции, `www/`). Миграций, SQL с записью, правок `.env`/Caddy/firewall/SSH, учёток и магазинов не было.

## Чек-лист `CLAUDE.md` §3 (до первой записи)
1. Проект/каталог: `D:\VPSlocalappshablon`; на VPS `/opt/vpslocalappshablon`.
2. Git remote: `origin` = VPSlocalappshablon (`release.sh` сам проверяет remote).
3. Compose project: `vpslocalappshablon` (`docker compose -p vpslocalappshablon ps`: 10 контейнеров, все `healthy`/`Up`).
4. Endpoint PostgreSQL: unix-сокет в контейнере `vpslocalappshablon-db` (из лога `apply-migrations.sh`: `db=postgres via unix-socket`).
5. База: `postgres`, PostgreSQL 17 (`server_version_num=170006`); выкатка базу не меняет (`pending=0`).
6. Совпадений с инфраструктурой оригинала нет: `vps:release-guard` проверил цель (`app.144-31-234-199.sslip.io`, `api.144-31-234-199.sslip.io`) и бандл.
7. Старый Supabase ref не используется (то же охранное правило, `OK bundle: … no hosted Supabase project`).
8. Production credentials не использовались; `.env` не читал и не печатал.
9. Telegram webhook не затрагивался (код функций выложен без изменения содержимого, webhook и переменные не менялись).
10. Работающие службы: перезапущен только `vpslocalappshablon-functions` (это делает `deploy-functions.sh`); остальные 9 контейнеров — `Up 7 days`.

## Что сделано
1. Read-only до записей (SSH одним заходом).
2. Локально `pnpm check` и `pnpm check:migration-integrity`.
3. `backup.sh incr`, статус `ok`.
4. `release.sh --skip-tests`.
5. Проверки после (read-only), SQL и логи для хаба, сверка функций.

## Изменённые файлы
- `agent-bridge/reports/0030-vps-release-r1.a1.md` — этот отчёт. Код не правился. Временные `scratch0030*.sh` (корень репозитория) удалены. `dist/` пересобран (игнорируемый каталог).

## Проверки (только реально выполненные)
| Команда | Результат |
| --- | --- |
| SSH read-only до записей (`readlink`, `compose ps`, `df`, `backup/status.json`, `psql` с `default_transaction_read_only=on`) | `www/current` → `releases/20261202T111248Z-763438f`; 10 контейнеров healthy/Up (functions 47 ч, остальные 7 дней); `/` 79 ГБ, занято 14 ГБ (19%); бэкап `incr` `2026-12-04T10:30:03Z` `ok:true`; `shops=3 memberships=4 platform_admins=1 users=10`; ledger **23**, последняя `20261202090000` |
| `pnpm check` | exit 0: lint, typecheck, 87 файлов / 1437 тестов, `check:tenant-names` ✔ |
| `pnpm check:migration-integrity` | `all 23 reviewed migration file(s) … match the approved SHA-256` |
| `where deno` / `pnpm check:edge-functions` | Deno 2.1.4 не найден → **не проверено** |
| `git status --short -- supabase` | пусто |
| `backup.sh incr` на VPS | `done (incr) in 2s`; `status.json`: `{"ok":true,"mode":"incr","at":"2026-12-04T10:41:10Z","offsite":"not-configured","repo_size":"72M"}` — **до** выкатки (она началась в 10:42:11Z) |
| `release.sh --skip-tests` (Git Bash) | `OK migration integrity`, `OK infra/migrations.sha256 matches 23`, сборка, `Секретов в бандле не найдено (5 файлов)`, `OK bundle`, `uploaded release 20261204T104211Z-c4d7ce1`, **`plan: mode=skip applied=23 pending=0` → `nothing to apply`**, функции `GET -> 405` ×6, `functions deployed and answering`, `frontend: current -> releases/20261204T104211Z-c4d7ce1`, 21 проверка `OK`, `SMOKE PASSED`, **`RELEASE 20261204T104211Z-c4d7ce1 DONE: https://app.144-31-234-199.sslip.io`** |

`--skip-tests`: `pnpm check` только что прошёл на том же дереве; `release.sh` всё равно прогнал `check:migration-integrity`, проверку манифеста, `check:bundle-secrets` и `release-guard`.

### Проверка после
| Что | Результат |
| --- | --- |
| `www/current` | `/opt/vpslocalappshablon/supabase/www/releases/20261204T104211Z-c4d7ce1` |
| `GIT_COMMIT` релиза | `c4d7ce1cb05b943ee5e12f47cc02419e5a29f4be` — это HEAD (появился коммит `feat(agent-bridge)…`; сделал не я). Релиз собран из рабочего дерева, `GIT_STATUS` фиксирует правки (в т. ч. всё этапа 2: `src/features/admin/**`, `scripts/ui-shots/` и др.) |
| Контейнеры | `functions` — `Up 53 seconds (healthy)` (перезапуск `deploy-functions.sh`); остальные 9 — `Up 7 days`, healthy |
| Ledger и счётчики до → после | ledger 23 → 23 (последняя `20261202090000`); `shops 3→3`, `memberships 4→4`, `platform_admins 1→1`, `users 10→10` |
| Строки интерфейса в бандле (`grep -F -c`, сумма по `assets/*.js`) | «Начало работы» 1; «Склады и получение» 1; «Магазин и контакты» 1; «Подключение бота» 1; «Напишите сообщение» 1; «Сообщение готово к отправке» 1; «Выйти без отправки?» 1; «Создать товар» 1; «Ничего не найдено» 2. Точные строки сверены с `src/` (`GettingStartedCard.tsx`, `sections.ts`, `BroadcastPage.tsx`, `UnsavedChangesDialog.tsx`, `NewProductForm.tsx`, `products-view.ts`) |
| **`cdn.jsdelivr` в `assets/*.js`** | **2 вхождения**: `AdminRoutes-Cp8JuYeQ.js` — 1, `browser-image-compression-IJag5AvL.js` — 1. Критерий «нет» **не выполнен** (разбор ниже) |
| Воркер сжатия: файл | `browser-image-compression-IJag5AvL.js`, 57069 байт, SHA-256 `c6713a21…cdb6fb87` — **тот же** на VPS (`sha256sum`), в `dist` релиза (`certutil`) и в теле ответа `curl` |
| Воркер сжатия: HTTP | `curl -sI https://app.144-31-234-199.sslip.io/assets/browser-image-compression-IJag5AvL.js`: `HTTP/2 200`, `content-type: text/javascript; charset=utf-8`, `content-length: 57069`, `cache-control: public, max-age=31536000, immutable`. Контроль: несуществующий `/assets/definitely-missing-0030.js` отдаёт `200 text/html` (SPA-фолбэк работает, но наш файл им не подменён) |
| Функции на VPS vs репозиторий (LF-хеш) | 21 из 21 файл (все `.ts` кроме `*.test.ts`, плюс `main/*`, `deno.jsonc` исключены из сравнения обеих сторон одинаково): **IDENTICAL** |

### Счётчики хаба (read-only SQL, `PGOPTIONS='-c default_transaction_read_only=on'`)
Смысл запроса из `fetchHubCounts` (неархивные товары, категории, активные варианты неархивных товаров с `stock_status='out_of_stock'`):

| shop | products | categories | oos по `stock_status` | oos по `stock_quantity=0` |
| --- | --- | --- | --- | --- |
| mint-lab | 6 | 3 | 2 | 2 |
| noir-vapor | 7 | 4 | 2 | 2 |
| pilot-shop-001 | 8 | 3 | 1 | 1 |

- `select count(*) from product_variants where (stock_quantity=0) <> (stock_status='out_of_stock')` → **0**: `stock_status` и нулевой остаток согласованы, поэтому счётчик по `stock_status` равен счётчику по остатку.
- Для embed `products!inner` у `product_variants` есть внешние ключи `product_variants_shop_id_fkey`, `product_variants_shop_id_product_id_fkey`.
- Логи за 40 мин (`docker logs --since 40m`): `rest` — 0 строк, `caddy` — 0 строк, `envoy` — 18 строк, ни одной с `product_variants`/`products`/`orders`/`categories` и кодом ≥ 400; ошибок `error|fatal` в `rest` нет.
- **Вывод: «смысл подтверждён SQL; сам head-запрос через PostgREST не проверен».** Логи пусты по этим путям, потому что трафика не было (я его не создавал по условию задачи), поэтому отсутствие 4xx/5xx ничего не доказывает. Живую проверку делает владелец (п. 9 инструкции).

## Критерии приёмки
- [x] 10 пунктов чек-листа до записи; бэкап `ok` до выкатки (10:41:10Z, выкатка с 10:42).
- [x] `pnpm check`, `pnpm check:migration-integrity` зелёные; `check:edge-functions` — **не проверено** (нет Deno).
- [x] `release.sh` завершился `RELEASE 20261204T104211Z-c4d7ce1 DONE`; `www/current` → он; применено миграций 0; ledger 23.
- [~] Строки интерфейса найдены (список выше). **`cdn.jsdelivr` в бандле отсутствует — не выполнено** (2 вхождения).
- [x] Воркер сжатия: `200`, `text/javascript`, хеш = `dist` релиза.
- [~] Счётчики хаба: SQL подтверждён, таблицы до/после совпадают, `platform_admins` без изменений; живой PostgREST-запрос и логи по ним — не получены (нет трафика).
- [x] Список команд и `git status --short` — ниже.
- [x] Инструкция владельцу — ниже; что не проверено — перечислено.

### Почему `cdn.jsdelivr` остался
Это не вызов из кода продукта. В обоих файлах строка стоит в `i.libURL = i.libURL || \`https://cdn.jsdelivr.net/npm/browser-image-compression@2.0.2/dist/browser-image-compression.js\`` — запасной адрес внутри библиотеки `browser-image-compression@2.0.2`, который используется только если `libURL` не передан. `src/features/admin/media.ts` передаёт `libURL` всегда (`compressionWorkerUrl()` — адрес нашего хешированного файла, `compressionOptions(kind, libURL)`), поэтому по чтению кода до внешнего CDN дело не доходит. Строка есть и в двух предыдущих релизах (`20261202T111248Z-763438f`, `20261127T052301Z-3d72663`, там одно вхождение — до выноса воркера).
**Не проверено:** что браузер реально не ходит на CDN при загрузке фото. Это вывод из чтения кода и тестов, а не из сетевой панели браузера. Я код не правил (запрещено задачей); если критерий «нет строки» нужен буквально — потребуется отдельная задача (например, замена литерала при сборке или патч зависимости), решать управляющему.

## Выполненные команды
Чтение (VPS): `readlink -f`, `ls`, `cat backup/status.json`, `tail logs/backup.log`, `docker compose ps`, `df -h`, `psql` с `default_transaction_read_only=on`, `grep -F -c/-o`, `sha256sum`, `wc -c`, `curl -sI`/`curl -s`, `docker logs --since 40m`, `find | sha256sum` по функциям. Локально: `pnpm check`, `pnpm check:migration-integrity`, `where deno`, `certutil -hashfile`, расчёт LF-хешей `supabase/functions`.
**Запись (отмечено):**
1. `ssh … /opt/vpslocalappshablon/scripts/backup.sh incr` — `backup/`.
2. `bash infra/scripts/release.sh --skip-tests` — загрузка релиза в `releases/`, обновление `scripts/`, `apply-migrations.sh` (ничего не применил), `deploy-functions.sh` (копия функций, рестарт контейнера `functions`), `deploy-frontend.sh` (переключение `www/current`), `smoke.sh` (только запросы).
Первая попытка `release.sh` оборвалась `Host key verification failed` **до загрузки чего-либо** (ничего не записано; проверку хоста не отключал).

## Где ушло время
- Read-only осмотр VPS ≈ 3 мин (включая неудачную попытку записать скрипт под именем `adhoc*.sh`: инструмент не пишет в игнорируемые Git пути, взял `scratch*.sh` и удалил).
- `pnpm check` + `check:migration-integrity` ≈ 3 мин; бэкап — 2 с; `release.sh` — ≈ 1 мин (с `--skip-tests`).
- Разбор `Host key verification failed` из Git Bash ≈ 5 мин (см. «Отклонения»).
- Проверки после и сверка функций ≈ 6 мин; разбор `cdn.jsdelivr` ≈ 6 мин.

## Не проверено и ограничения
- `pnpm check:edge-functions`: нет Deno 2.1.4. Заменой — совпадение 21 из 21 хешей функций и `SMOKE PASSED` (функции отвечают), это не типовая проверка.
- Сам вход под владельцем (TOTP) и вид интерфейса в браузере (в том числе на телефоне) — не проверялись; наличие нового UI подтверждено строками бандла.
- Живой PostgREST-запрос счётчиков хаба; сетевая картина загрузки фото (нет ли обращения к CDN); работа воркера в браузере — только по статике и коду.
- Off-site-копия бэкапа не настроена (`offsite: not-configured`) — известное ограничение проекта.
- Релиз ≠ коммит: `GIT_COMMIT` = HEAD, но в релизе правки рабочего дерева (см. `GIT_STATUS`). Повторить выкатку «с нуля» можно только из этого же дерева.
- `infra/scripts/restore-test.sh` в 0011 ожидал 22 миграции; в нашем дереве уже строка про манифест из релиза (коммит `4b1357b`), поэтому ожидаемое число теперь берётся из манифеста — я это не проверял.

## Отклонения от задачи и принятые решения
- `--skip-tests` — разрешено задачей, причина выше.
- SSH для `release.sh`: запуск `bash -lc "HOME=…"` не помог (логин-оболочка подставила профиль `@studio/desktop/profiles/…/.ssh/known_hosts`). Помогло задать `HOME=C:\Users\Zhenya` и `USERPROFILE` **в окружении cmd до запуска** `bash.exe -c` (без `-l`); тогда `ssh -G` показал `known_hosts` владельца, и вход прошёл. Проверка отпечатка хоста (`StrictHostKeyChecking=yes` в моих прямых ssh-вызовах; в `release.sh` — настройки владельца) не отключалась. Это стоит записать в `PLAYBOOK.md` §2.
- Записать вывод `release.sh` вышло через `tee /tmp/release-0030.log` внутри Git Bash (не в `%TEMP%` Windows); хвост вывода (последние 70 строк) приведён выше по факту.
- Временные скрипты назвал `scratch0030*.sh`: маска `adhoc*.sh` для `create_file_with_contents` недоступна (инструмент не пишет в игнорируемые Git пути). Файлы удалены; проверка `git status` показывает, что их нет.

## Вопросы и блокеры к владельцу или управляющему
- Нужно ли убирать литерал `cdn.jsdelivr` из бандла (мёртвый fallback библиотеки)? Если да — отдельная задача на код/сборку; в выкатке я этого не трогал.

## Инструкция владельцу для приёмки R1 (без секретов)
Сайт `https://app.144-31-234-199.sslip.io/admin` уже работает с новой версией. Вход — как после прошлой выкатки (e-mail и пароль администратора, затем код из приложения-аутентификатора).
1. Войдите. Откроется «Мои магазины». Нажмите на магазин (например, DEMO).
2. **Хаб.** Вы должны увидеть крупные плитки разделов (Заказы и Товары крупнее остальных), у плиток — статусы («N товаров · M нет в наличии», «Не подключён» и т. п.) и карточку «Начало работы: N из M», если что-то ещё не настроено. Если статус «—» или плитка пустая — пришлите скриншот: это проверка счётчиков хаба на живой базе.
3. **Переключение разделов.** На компьютере слева боковая панель (можно свернуть). На телефоне внизу четыре пункта и «Ещё» (хаб), вверху стрелка «назад». Откройте несколько разделов и вернитесь в хаб.
4. **Панель вверху.** Откройте «Оформление» (или «Магазин и контакты», «Склады и получение», «Уведомления», «Подключение бота»), измените любое поле: вверху должно появиться «Есть несохранённые изменения», «Сохранить», «Отменить». Попробуйте уйти на другой раздел без сохранения: появится окно «Сохранить / Не сохранять / Остаться». Нажмите «Сохранить» и убедитесь, что вверху «Сохранено».
5. **Товары.** Откройте «Товары»: фильтр по категориям, сортировка, фильтр «Нет в наличии», поиск; введите несуществующее слово — «Ничего не найдено» и «Сбросить». На телефоне товары — карточками, без горизонтальной прокрутки.
6. **Новый товар.** «Новый товар»: на одной странице основное, фото, варианты и остатки; одна кнопка «Создать товар» вверху. Проверьте на тестовом DEMO-магазине, потом удалите товар.
7. **Рассылка.** Откройте «Рассылка» (бот должен быть подключён). Напишите текст — вверху «Сообщение готово к отправке» и «Отправить». Нажмите «Отправить»: откроется окно «Отправить рассылку?». **Нажмите «Отмена»** — реальную рассылку не запускайте. Попробуйте уйти со страницы с текстом: «Выйти без отправки?».
8. **Фото.** Загрузите логотип или фото товара в DEMO-магазине: файл должен сжаться и загрузиться без ошибки. Если можете, откройте инструменты разработчика браузера (вкладка «Сеть») и убедитесь, что запросов к `cdn.jsdelivr.net` нет, а скрипт `browser-image-compression-….js` берётся с `app.144-31-234-199.sslip.io`.
9. Если что-то не так — пришлите скриншот и текст ошибки.
Чего я проверить не мог: вход с TOTP под владельцем, вид на телефоне, живые запросы счётчиков хаба, сетевая картина загрузки фото.

## Состояние рабочего дерева
`git status --short`: 165 строк; это накопленная работа этапа 2 и правки владельца (как в отчётах 0013–0029). Новое в этой задаче — только файл `agent-bridge/reports/0030-vps-release-r1.a1.md`; код и скрипты не менялись, временные `scratch0030*.sh` удалены. Игнорируемые `dist/` и `/tmp/release-0030.log` (Git Bash) — артефакты сборки.
Ничего не закоммичено и не отправлено.

## Предложение следующего шага
(решает управляющий) 1) Решение по литералу `cdn.jsdelivr` (оставить как мёртвый fallback библиотеки или убрать сборкой). 2) Добавить в `PLAYBOOK.md` §2 способ запуска `release.sh` из Git Bash: `HOME`/`USERPROFILE` задаются в окружении cmd до `bash.exe -c`, без `-l`. 3) После живой проверки владельцем хаба — закрыть пункт про счётчики.
<!-- END -->
