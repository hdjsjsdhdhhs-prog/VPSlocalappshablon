# infra/ — инфраструктура VPS-платформы

Всё, что нужно, чтобы поднять и эксплуатировать платформу на собственном VPS: Docker Compose (официальный self-hosted
Supabase, урезанный и закреплённый по версиям), Caddy, скрипты миграций/релиза/бэкапа/восстановления. Правила безопасности —
в [`CLAUDE.md`](../CLAUDE.md) и [`.claude/rules/vps-safety.md`](../.claude/rules/vps-safety.md); полное описание и пошаговые
инструкции — в `D:\VPSlocalappshablon-analysis\SELF_HOSTED-MIGRATION\` (вне Git, без секретов).

## Раскладка на сервере (`/opt/vpslocalappshablon`)

| Путь | Что |
| --- | --- |
| `supabase/` | compose-каталог: `docker-compose.yml`, `Caddyfile`, `pg_hba.conf`, `.env` и `functions.env` (600, не в Git), `volumes/` (данные БД, Storage, функции, конфиг Envoy), `www/` (статика: `releases/<id>`, `current` → симлинк) |
| `scripts/` | установленные скрипты (из `infra/scripts/`), владелец root, 700 |
| `backup/` | restic-репозиторий (шифрован), `.restic-password`, `vault-key/*.age`, `keys/backup.age.recipient`, `status.json` |
| `releases/` | распакованные релизы (мигр., функции, dist) + `functions-previous` |
| `upstream/` | клон официального supabase/supabase на закреплённом теге |
| `ci-stack/`, `ci-src/` | изолированный CI-стек и копия исходников для интеграционных тестов |
| `tools/` | Node 22 (для тестов/операторских скриптов) |
| `logs/` | `migrations.log`, `deploy.log`, `backup.log`, `ci-integration.log` |
| `incoming/` | временная выгрузка файлов с рабочей машины |

Docker: compose project `vpslocalappshablon`; контейнеры `vpslocalappshablon-*`; сеть `vpslocalappshablon_default`; тома
`vpslocalappshablon_db-config` (корневой ключ Vault!), `_deno-cache`, `_caddy_data`, `_caddy_config`; данные БД и Storage — bind-mount в
`supabase/volumes/`.

## Скрипты (`infra/scripts/`)

| Скрипт | Где запускается | Назначение |
| --- | --- | --- |
| `00-install-docker.sh` | VPS | Docker Engine + Compose из репозитория docker.com (идемпотентно) |
| `01-bootstrap.sh` | VPS | каталоги, закреплённые файлы upstream, файлы Edge Runtime из `supabase/edge-runtime/` (с проверкой SHA-256), **новые** секреты `.env` (не перезаписывает существующий) |
| `02-firewall.sh` | VPS | UFW: 22/80/443, предварительно сохраняет правила; ничего не сбрасывает |
| `03-install-cron.sh` | VPS | расписание бэкапов (`infra/cron/`) + logrotate |
| `04-install-node.sh` | VPS | Node 22 в `/opt/vpslocalappshablon/tools` (проверка SHA-256) |
| `apply-migrations.sh` | VPS | миграции только в базу VPS: проверки цели/версии/SHA-256, пустая БД → bootstrap, транзакция на файл |
| `deploy-functions.sh` | VPS | 6 функций в Edge Runtime, проверка ответов, откат-копия |
| `deploy-frontend.sh` | VPS | атомарное переключение `www/current` |
| `smoke.sh` | VPS | проверки публичных HTTPS-эндпоинтов и закрытых путей |
| `status.sh` | VPS | отчёт о состоянии (только чтение) |
| `backup.sh` | VPS (cron) | restic: WAL + Storage + конфиг каждые 30 мин, pg_basebackup + ключ Vault ежедневно |
| `vault-key-backup.sh` | VPS (cron) | зашифрованная (age) копия корневого ключа Vault + SHA-256 |
| `restore-test.sh` | VPS | репетиция восстановления в изолированном окружении |
| `ci-stack.sh`, `ci-sync-src.sh`, `ci-watchdog.sh` | VPS / Git Bash | изолированный CI-стек + интеграционные тесты + защитный watchdog |
| `release.sh` | Git Bash на рабочей машине | полный релиз: проверки → сборка → загрузка → миграции → функции → статика → smoke |

## CI-стек (`ci-sync-src.sh`, `ci-stack.sh`)

Изолированный стек для интеграционных тестов: compose project строго `vpslocalappshablon-ci`, каталог `/opt/vpslocalappshablon/ci-stack`,
свои тома, сеть, секреты (`ci-stack/.env`, 600, создаётся оператором один раз, из рабочего `.env` не копируется) и своя БД.
Рабочий стек и его `.env` не используются как конфигурация и не меняются (рабочий `.env` читается только внутри shell, чтобы
доказать, что секреты CI от него отличаются; значения не выводятся).

**Обычный запуск (БД не сбрасывается):**

```bash
# рабочая машина, Git Bash: исходники, скрипты и compose-override + SHA-256 override
VPS_HOST=<ip> VPS_KEY=<ключ> VPS_KNOWN_HOSTS=<known_hosts> bash infra/scripts/ci-sync-src.sh
# VPS
/opt/vpslocalappshablon/scripts/ci-stack.sh up      # создаёт или запускает стек; существующая CI-БД и журнал миграций сохраняются
/opt/vpslocalappshablon/scripts/ci-stack.sh test    # интеграционные тесты; раннер сам запускается под systemd-run CPUQuota=40%
/opt/vpslocalappshablon/scripts/ci-stack.sh stop    # остановка, данные остаются
```

* `up` никогда не вызывает `reset`. Миграции применяются только в пустую CI-БД (журнал пуст); в непустой они не повторяются и не
  откатываются. Каждый `up` выставляет пароль роли `postgres` CI-БД (нужен тестовому CLI) и перезапускает `rest`/`storage`.
* **Одна версия compose.** `ci-stack.sh` использует только `ci-stack/docker-compose.yml` и `ci-stack/docker-compose.ci.yml`.
  Их ставит `up` (атомарно, через временный файл и `mv`) из `ci-src/infra/supabase/docker-compose.yml` и
  `incoming/docker-compose.ci.yml`; хэш override сверяется с `incoming/docker-compose.ci.yml.sha256` (его пишет `ci-sync-src.sh`).
  Каждый вызов compose заново проверяет оба файла: устаревший файл — остановка с указанием выполнить `up`, не тихая работа со
  старой конфигурацией. `test` дополнительно проверяет, что контейнер БД создан с актуальными лимитами. Рабочий
  `docker-compose.yml` не используется.
* **Ресурсы** (сумма потолков одновременно работающих контейнеров, а не потолок одного):

  | | |
  | --- | --- |
  | БД | 1 ГиБ RAM (без swap), 0,60 vCPU, `shared_buffers = 256MB` (`PG_SHARED_BUFFERS` в CI `.env`, проверяется) |
  | Все контейнеры CI (8 сервисов `up`) | ровно 1,60 vCPU (db 0,60 + functions 0,40 + meta 0,15 + storage/rest/auth/api-gw по 0,10 + mailpit 0,05), ≤ 3712 МиБ RAM (functions 768 МиБ); `memswap_limit` = `mem_limit`; `studio` и `caddy` отключены (профиль `ci-disabled`) |
  | healthcheck `meta` | тот же настоящий запрос `GET /health` (ожидается 200), что и в образе; `timeout` 15 с, `start_period` 180 с, `interval` 30 с, `retries` 3. Проба — новый процесс `node` (~1 CPU-секунда), при 0,05 vCPU она не укладывалась в 5 с, а сам `meta` стартовал ~5 минут |
  | Тестовый раннер | `systemd-run --scope -p CPUQuota=40%` (включается автоматически; `nice` лимит CPU не даёт и не заменяет его) |
  | Итого CI | ≤ 2,0 vCPU из 4; рабочему стеку остаётся ≥ 2 vCPU |

* **Watchdog** (`ci-watchdog.sh run <лог>`, запускается перед `up`, останавливается после `test`; `sample` — один замер без остановки).
  Только читает; при срабатывании выполняет `ci-stack.sh stop` (только CI, без `down`/`reset`/`-v`). Пороги — константы файла.
  Немедленная остановка: MemAvailable < 1,5 ГиБ, OOM (ядро или контейнер CI), unhealthy или пропавший production-контейнер,
  упоминание production URL / реального Telegram API в логах CI или теста, нечитаемый замер. Единственное условие с выдержкой:
  `load5 > 4.0` непрерывно 30 с (замер каждые ~10 с; один замер ниже порога обнуляет отсчёт). Тесты: `scripts/lib/ci-watchdog.test.ts`.

**`reset` — не часть обычного сценария.** Он удаляет CI-контейнеры, тома и каталоги данных CI-БД и рассматривается только если
CI-БД нельзя починить или стек нужно пересоздать с нуля (повреждённый кластер, смена major PostgreSQL по отдельному плану). Не
использовать для «чистого прогона» тестов и при обновлении образов. Перед ним обязательна проверенная холодная копия *этой* БД:

1. остановить CI (`ci-stack.sh stop`), убедиться, что контейнер БД не запущен и нет `postmaster.pid`;
2. скопировать `ci-stack/volumes/db/data` и `wal-archive` в новый каталог внутри `/opt/vpslocalappshablon/ci-backups/`
   (`rsync -aHAX --numeric-ids`, каталог копии 700), составить `SHA256SUMS` и проверить его (`sha256sum -c`);
3. запускать только так: `CI_RESET_CONFIRM=destroy-ci-database-vpslocalappshablon-ci CI_RESET_BACKUP=<каталог копии> ci-stack.sh reset`.
   Скрипт сам проверит манифест копии и что `system_identifier` копии совпадает с удаляемой БД; без этого он ничего не удаляет.

Копии в `ci-backups/` — локальные точки отката, не off-site; их не удаляют вместе с `reset`.

## Релиз (`release.sh`)

```bash
VPS_HOST=<ip> VPS_KEY=<путь к приватному ключу> bash infra/scripts/release.sh          # с тестами
VPS_HOST=<ip> VPS_KEY=<путь к приватному ключу> bash infra/scripts/release.sh --skip-tests
```

Скрипт отказывается работать не из репозитория `VPSlocalappshablon`, читает адреса цели из `.env` самого VPS и проверяет их
(`scripts/lib/vps-release.ts`: только публичные HTTPS-домены VPS; hosted Supabase, `*.pages.dev`, localhost, внутренние имена Docker, IP —
запрещены), проверяет, что собранный бандл ссылается только на API VPS.

## Что не входит в `infra/` и нужно предоставить владельцу

См. `FINAL_DEPLOYMENT_REPORT.md`: домен приложения/API, SMTP (Resend) и подтверждённый домен отправителя, токены **новых** Telegram-ботов,
реквизиты внешнего хранилища бэкапов (`backup/offsite.env`).
