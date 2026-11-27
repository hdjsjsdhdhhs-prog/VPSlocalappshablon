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
| `ci-stack.sh`, `ci-sync-src.sh` | VPS / Git Bash | изолированный CI-стек + интеграционные тесты |
| `release.sh` | Git Bash на рабочей машине | полный релиз: проверки → сборка → загрузка → миграции → функции → статика → smoke |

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
