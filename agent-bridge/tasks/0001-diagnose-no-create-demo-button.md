---
id: "0001"
title: Диагностика - почему у владельца нет кнопки «Создать DEMO-магазин»
created: 2026-12-02
owner_approval: none
---

# Задача 0001: Диагностика — почему у владельца нет кнопки «Создать DEMO-магазин»

`owner_approval: none` — задача **только на чтение**: на рабочем VPS и в репозитории ничего не меняется. Если для любого
шага тебе кажется, что нужна запись (миграция, деплой, `owner:add`, правка файлов на VPS, создание/удаление чего-либо) —
не делай, укажи это в отчёте как рекомендацию для следующей задачи.

## Цель
Цель 1 из `agent-bridge/GOALS.md`, критерий 1: таблица фактов по гипотезам H1–H5 и причина, названная **по фактам**, а не
по догадке. Результат определяет, какие задачи на исправление ставить дальше.

## Контекст
Владелец вошёл в главную админку под учёткой «Owner» и не нашёл кнопки «Создать DEMO-магазин». Полный текст цели и
гипотез — `agent-bridge/GOALS.md`, «Цель 1». Что я (управляющий) прочитал в коде — сводка в
`agent-bridge/CONTEXT.md`, раздел «Что выяснено при чтении кода»; проверь это сам, а не принимай на веру.

Файлы, на которые опирается диагностика:
- `src/features/admin/pages/PlatformShopsPage.tsx` — кнопка `data-testid="platform-create-demo"` рисуется только при
  `shops.data` (успешный `list`); при загрузке/ошибке/`mfa_required`/403 её нет.
- `src/features/admin/use-platform-admin.ts` + `fetchIsPlatformAdmin` в `src/features/admin/functions-api.ts` — «админ ли я»
  = клиентский select своей строки из `public.platform_admins`; от этого зависят вкладка «Все магазины платформы»
  (`components/AdminTopBar.tsx`) и сама страница.
- `src/features/admin/AdminRoutes.tsx` (`RequireAuth`) — администратор без aal2 перенаправляется на `/admin/mfa`.
- `supabase/functions/platform-admin/index.ts` — `requireAal2` (403 `mfa_required` / `forbidden`), действия `list` и
  `create-demo`.
- `supabase/migrations/20261102090000_platform_admin_mfa.sql` — aal2 в SQL (`private.assert_platform_admin`) и **триггеры
  разделения ролей** (§5): учётка с записью в `shop_memberships` не может стать администратором платформы
  (`platform_admin_has_memberships`), и наоборот. Это влияет на то, чем можно исправить H1 — зафиксируй в отчёте, есть ли
  у кандидатов на роль администратора членства в магазинах.
- `supabase/migrations/20261102090200_demo_shop_deletion.sql` — последнее определение `platform_list_shops`.
- `scripts/owner-add.ts` (`--platform-admin`), `infra/scripts/release.sh` / `deploy-frontend.sh` / `deploy-functions.sh` —
  как выглядит релиз на VPS (`/opt/vpslocalappshablon/releases/<UTC>-<shortsha>/`, файл `GIT_COMMIT`, `www/current` →
  симлинк на релиз; функции в `volumes/functions/…`).
- `infra/migrations.sha256` — манифест миграций репозитория.

Подключение к VPS — `.claude/rules/vps-connection.local.md` (файл локальный; если реквизитов не хватает — запроси их у
владельца отчётом `result: blocked`, ничего не придумывай). Приватный SSH-ключ не читать и не печатать.

## Что сделать
0. **Чек-лист `CLAUDE.md` §3** — до первого обращения к VPS письменно ответь на все 10 пунктов в отчёте (проект, remote,
   compose project, endpoint PostgreSQL, база, совпадения с оригиналом, ref, credentials, webhook, службы VPS).
1. **Репозиторий (локально).** Зафиксируй: HEAD (`git rev-parse HEAD`); какие коммиты добавили `create-demo` и кнопку
   (`git log --oneline -S"platform-create-demo" -- src` и
   `git log --oneline -S"create-demo" -- supabase/functions/platform-admin`); SHA-256
   `supabase/functions/platform-admin/index.ts` и `supabase/functions/_shared/admin-auth.ts` (для сравнения с VPS).
2. **Какая сборка развёрнута (H4).** На VPS (read-only): `readlink` для `www/current`; `GIT_COMMIT` этого релиза; содержит ли
   он коммиты из п. 1 (`git merge-base --is-ancestor <коммит> <GIT_COMMIT релиза>` локально; если коммит релиза локальному
   git неизвестен — так и напиши). В собранном фронтенде найди (grep по `www/current/assets/*.js`, **без вывода содержимого
   файлов**, только факт и число файлов) строки `platform-create-demo`, `Создать DEMO-магазин`, `create-demo`. Также
   получи публичную главную страницу приложения (один `GET` HTML; домен — из
   `/opt/vpslocalappshablon/supabase/Caddyfile`, **не из `.env`**) и подтверди, что она ссылается на тот же набор
   `assets/*.js`, что лежит в `www/current`.
3. **Развёрнутая функция `platform-admin` (H4/H5).** Сравни SHA-256 развёрнутого файла функции (каталог
   `volumes/functions/platform-admin/` на VPS) с локальным из п. 1; есть ли в нём `create-demo`. Прочитай последние логи
   контейнера Edge Runtime, отфильтрованные по `platform-admin` (не больше ~100 строк, только ошибки/коды; токены и e-mail
   пользователей в отчёт не переносить).
4. **База (H1–H3, H5) — только SELECT, в read-only транзакции**, например
   `docker exec -i vpslocalappshablon-db env PGOPTIONS='-c default_transaction_read_only=on' psql -U postgres -v ON_ERROR_STOP=1 -c "..."`
   (имя контейнера и БД проверь, не угадывай). **Запрещено выбирать** секретные колонки: `auth.users.encrypted_password`,
   любые токены, `auth.mfa_factors.secret`, `auth.sessions.*token*`, `vault.*`. Собери:
   - **H1.** Все строки `public.platform_admins` с e-mail (`auth.users`); список учёток `auth.users` (e-mail, `created_at`,
     `last_sign_in_at`, `email_confirmed_at is not null`, `banned_until`, `deleted_at`; если учёток больше 40 — только те,
     у кого e-mail содержит `owner`, плюс счётчик остальных); для каждой учётки её `shop_memberships` (slug магазина, роль).
     Отдельно ответь: есть ли учётка, похожая на «Owner» (по e-mail, без догадок), входит ли она в `platform_admins`, есть
     ли у неё членства в магазинах.
   - **H2.** Для каждого администратора платформы: число строк `auth.mfa_factors` по `factor_type`/`status` (только эти
     поля) и есть ли у него хоть одна запись `auth.sessions` с `aal = 'aal2'` и когда (`created_at`, `not_after`; без токенов).
   - **H3.** `select slug, name, mode, status, is_demo, created_at` для магазинов с `is_demo` (или для всех, если их мало) и
     по каждому активному DEMO — число товаров и категорий. Итог: сколько активных DEMO-шаблонов и их slug.
   - **H5 (часть БД).** Есть ли в `pg_proc` функции `platform_list_shops`, `platform_create_demo_shop`,
     `platform_publish_demo_shop`, `platform_discard_demo_shop`, `private.assert_platform_admin` (определения не выводить).
     Применённые миграции: сравни журнал применения на VPS (найди, где `apply-migrations.sh` его хранит) с
     `infra/migrations.sha256`; отметь расхождения и отсутствующие миграции.
   - Результат запроса `list` от имени администратора выполнить **нельзя** без его aal2-сессии — не пытайся и не создавай
     сессий/токенов. Вместо этого в отчёте дай владельцу 2–3 короткие строки: что открыть в браузере (DevTools → Network →
     запрос к `platform-admin`) и какой статус/код ответа прислать.
5. **Сведение в таблицу и причина.** Таблица «H1…H5: подтверждена / опровергнута / не проверено, какой факт, откуда
   (команда/файл)». Назови наиболее вероятную причину (или несколько) и степень уверенности. Для каждой подтверждённой
   причины предложи **конкретную** следующую задачу (что делать на VPS, что требует `owner_approval: required`, какой
   вопрос задать владельцу) — без выполнения. Отдельно укажи, мешают ли исправлению триггеры разделения ролей.

## Критерии приёмки
Из `GOALS.md`, цель 1, критерий 1 (дословно): «**Диагностика (только чтение, на VPS без записи).** Таблица фактов по H1–H5 без
секретов: какие учётки (e-mail) состоят в `platform_admins` и есть ли у них TOTP-фактор; сколько активных DEMO-шаблонов и их
slug; совпадает ли развёрнутый релиз и функция `platform-admin` с репозиторием (есть ли `create-demo` и кнопка в собранном
фронтенде); что отвечает `list`. Причина названа по фактам, не по догадке.» Наблюдаемо:
- [ ] Отчёт содержит ответы на все 10 пунктов чек-листа `CLAUDE.md` §3 **до** результатов с VPS.
- [ ] Список `platform_admins` (e-mail) и для каждого — число TOTP-факторов по статусам и наличие/время aal2-сессии.
- [ ] Список учёток и их членств; явный ответ про учётку «Owner»: в `platform_admins` или нет, есть ли членства.
- [ ] Число активных DEMO-шаблонов и их slug (или «0»), с числом товаров/категорий.
- [ ] Развёрнутый релиз: имя каталога, `GIT_COMMIT`, соотношение с HEAD и с коммитом, добавившим кнопку/`create-demo`;
      результат grep по бандлу (три строки: найдено/нет, число файлов).
- [ ] Функция `platform-admin`: SHA-256 на VPS и в репозитории, совпадают или нет; есть ли `create-demo`; итог по логам.
- [ ] Наличие SQL-функций из п. 4 и сверка миграций с `infra/migrations.sha256`.
- [ ] Для `list`: либо факт из логов, либо честное «не проверено» + инструкция владельцу (п. 4).
- [ ] Таблица H1–H5 с вердиктом по каждой и названная причина (или перечень) с источником факта.
- [ ] В отчёте нет секретов: паролей, токенов, TOTP-секретов, содержимого `.env`, значений секретных колонок.
- [ ] `git status --short` в конце отчёта показывает, что тобой в репозитории создан только файл отчёта
      (`agent-bridge/reports/…`); на VPS ничего не записано (перечисли выполненные там команды списком).

## Границы
- Только чтение. Никаких `INSERT/UPDATE/DELETE/DDL`, изменяющих `docker`-команд, `owner:add`, `apply-migrations`,
  `deploy-*`, `release.sh`, правок файлов на VPS и в репозитории (кроме отчёта).
- Не создавать сессий, токенов, пользователей; не пытаться войти в админку; не вызывать `platform-admin` с чужими данными.
- Не трогать оригинал (`D:\neirotemki\miniappshablon`), hosted Supabase, чужих ботов, firewall, SSH-настройки.
- Не печатать значения `.env`/`functions.env`; секретные колонки БД не выбирать (даже «чтобы посмотреть»).
- `git add/commit/push` — нет.

## Проверки, которые нужно выполнить и показать в отчёте
- Все команды из «Что сделать» п. 1–4 с кратким результатом (для SQL — сам запрос и числа/e-mail; без секретных колонок).
- Если какой-то пункт выполнить не удалось (нет доступа, нет команды, нет Docker) — явно «не проверено» и причина, а не
  пропуск. `pnpm check` для этой задачи не нужен (кода нет); если не запускал — так и напиши.

## Отчёт
Файл `agent-bridge/reports/0001-diagnose-no-create-demo-button.a1.md` по `agent-bridge/templates/report.md`.
<!-- END -->
