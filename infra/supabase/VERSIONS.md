# Закреплённые версии и процедура обновления

Ничего не ставится «latest». Все образы и источники закреплены; изменение версии — только по процедуре ниже.

## Источник (официальный self-hosted Supabase)

| Что | Значение |
| --- | --- |
| Репозиторий | `https://github.com/supabase/supabase`, каталог `docker/` |
| Релизный тег | `self-hosted/v0.8.5` (23.11.2026) |
| Коммит | `0ee83da5e5c5c406747ffc35d293c81c144ba61f` (проверяется `infra/scripts/01-bootstrap.sh`) |
| Что берётся из upstream | `docker/volumes/{api,db,functions,logs,realtime,snippets}` (init-SQL, конфиг Envoy, роутер Edge Functions `main/`) |
| Что своё | `docker-compose.yml` (урезанная копия), `Caddyfile`, `pg_hba.conf` (+1 строка для `pg_basebackup`), скрипты |
| В Git из upstream | `infra/supabase/edge-runtime/` — `main/index.ts`, `main/memory-pressure.ts`, `deno.jsonc` побайтно из этого тега, с `SHA256SUMS`; устанавливаются `01-bootstrap.sh` |

Исходная копия upstream-файлов на сервере: `/opt/vpslocalappshablon/upstream/supabase-src` (git checkout тега).

## Образы (`infra/supabase/docker-compose.yml`)

| Сервис | Образ | Примечание |
| --- | --- | --- |
| db | `supabase/postgres:17.6.1.136` | **PostgreSQL 17.6** = `major_version = 17` в `supabase/config.toml`; проверено `show server_version_num` = 170006 |
| auth | `supabase/gotrue:v2.198.0` | TOTP MFA включён явно |
| rest | `postgrest/postgrest:v14.18` | |
| storage | `supabase/storage-api:v1.98.6` | backend `file`, без imgproxy |
| functions | `supabase/edge-runtime:v1.79.2` | |
| meta | `supabase/postgres-meta:v0.100.1` | нужен только Studio |
| studio | `supabase/studio:2026.11.23-sha-4a73166` | только `127.0.0.1` + SSH-туннель |
| api-gw | `envoyproxy/envoy:v1.39.6` | официальный шлюз Supabase (не Kong) |
| caddy | `caddy:2.11.9` | TLS, статика, allow-list API |
| mailpit | `axllent/mailpit:v1.34.0` | только тестовая почта (профиль `mailtest`) |

Не развёрнуты (осознанно): realtime, imgproxy, supavisor, logflare/vector (приложение их не использует).

Инструменты хоста: Docker Engine 29.10.1 / Compose v5.8.0 (apt, репозиторий docker.com), restic 0.16.4, age 1.1.1 (apt Ubuntu 24.04),
Node v22.23.5 (tarball nodejs.org, проверка SHA-256, `/opt/vpslocalappshablon/tools`, только для тестов/операторских скриптов).

## PostgreSQL: совместимость

* Образ и `config.toml` = major 17; все 22 миграции применены к пустой базе без ошибок (`apply-migrations.sh`, 22/22).
* **Major-версию PostgreSQL не менять** без отдельного плана миграции (pg_upgrade/логический дамп, тест восстановления).
  Минорные обновления образа `17.x` — по процедуре ниже.
* `pg_hba.conf` примонтирован поверх файла образа. После смены образа: `docker cp <db>:/etc/postgresql/pg_hba.conf` из НОВОГО
  образа, вручную добавить строку `local replication supabase_admin trust`, сравнить diff.

## Процедура обновления (любого компонента)

1. Прочитать `CHANGELOG`/`versions.md` upstream (`docker/versions.md` в репозитории supabase) между тегами; убедиться, что major PostgreSQL не меняется.
2. Полный бэкап: `/opt/vpslocalappshablon/scripts/backup.sh full` (+ `vault-key-backup.sh backup`), проверить `backup/status.json`.
3. Проверить на CI-стеке **без сброса CI-БД**: изменить тег в `infra/supabase/docker-compose.yml`, `ci-sync-src.sh`, затем на VPS
   `ci-stack.sh up && ci-stack.sh test` (`up` пересоздаёт только контейнеры, существующая CI-БД и её миграции сохраняются).
   `ci-stack.sh reset` в процедуру не входит: условия и обязательная проверка холодной копии — в `infra/README.md`, раздел «CI-стек».
   CI-стек использует закреплённый override `infra/ci/docker-compose.ci.yml` (БД 1 ГиБ, `shared_buffers=256MB`, ≤ 1,60 vCPU на все контейнеры).
4. Рабочий стек: заменить `docker-compose.yml`, `docker compose -p vpslocalappshablon --env-file .env pull <сервис>`, затем
   `up -d <сервис>` (по одному сервису; db — последним и только минорное обновление).
5. `scripts/smoke.sh`, `scripts/status.sh`. Записать новую версию в этот файл и в `VPS_DEPLOYMENT_LOG.md`.
6. Откат: вернуть прежний тег в compose и `up -d <сервис>`; данные в bind-mount/томах не затрагиваются; при проблемах с БД —
   восстановление из бэкапа (`BACKUP_AND_RESTORE.md`) в изолированное окружение, затем осознанное решение.
