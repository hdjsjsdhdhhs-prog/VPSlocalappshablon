# VPSlocalappshablon — инструкции для AI-агента (Claude/Opus и др.)

Этот репозиторий — **самостоятельная VPS-платформа** Telegram Mini App на собственном VPS с официальным self-hosted
Supabase. Это НЕ коммерческий оригинал. Читай этот файл и `.claude/rules/` перед любой работой.

Подробные правила (загружаются автоматически, не дублируются здесь):

- @.claude/rules/vps-safety.md — безопасная эксплуатация VPS, firewall, Docker, версии, Vault, бэкапы, чек-лист.
- @.claude/rules/agent-bridge.md — протокол «исполнитель + управляющий» через файлы `agent-bridge/` (только если владелец
  назначил роль в начале сессии).
- @.claude/rules/vps-connection.local.md — машинно-зависимое подключение по SSH (файл ЛОКАЛЬНЫЙ, исключён из Git через
  `.git/info/exclude`; если его нет на машине — SSH-реквизиты запросить у владельца, не придумывать).

## 1. Два контура. Оригинал неприкосновенен

| Контур | Что | Статус |
| --- | --- | --- |
| №1 ORIGINAL PRODUCTION | `D:\neirotemki\miniappshablon`, GitHub `hdjsjsdhdhhs-prog/miniappshablon`, hosted Supabase и Cloudflare Pages оригинала, его Telegram-боты, магазины | **ЗАПРЕЩЕНО ТРОГАТЬ** |
| №2 VPS PLATFORM | `D:\VPSlocalappshablon`, GitHub `hdjsjsdhdhhs-prog/VPSlocalappshablon`, self-hosted Supabase на VPS, новые боты | единственное место работы |

Запрещено (без исключений): менять папку оригинала; запускать там git-команды, меняющие состояние, `git fetch`, Docker,
Supabase CLI, Wrangler; подключаться к hosted Supabase оригинала; использовать его ключи, секреты, Vault, токены
Telegram-ботов; менять его GitHub Actions/Secrets, Cloudflare, DNS, Telegram Webhook. Разрешено только чтение кода
оригинала для справки (лучше не нужно вовсе). Нет уверенности, что операция не заденет оригинал, — операция запрещена.
Новая версия проверяется только на VPS-инфраструктуре.

Дальнейшей синхронизации с оригиналом нет. `origin` этого репозитория — только VPSlocalappshablon.

## 2. Шесть обязательных протоколов безопасности

1. **Уникальный project_id.** `supabase/config.toml` → `project_id = "vpslocalappshablon"`; значение оригинала
   (`tma-shop-showcase`) в рабочей конфигурации не использовать. Локальные порты CLI — уникальный диапазон 5442x
   (не 5432x оригинала). Docker Compose project на VPS — `vpslocalappshablon`; свои сети, тома, контейнеры, каталоги.
   Никаких `docker compose down -v`, `docker volume prune`, `docker system prune --volumes`, `reset.sh` на
   установленной системе. Остановка Docker — только с явным `-p vpslocalappshablon`.
2. **Нет привязок к production Supabase.** Ref `xcbugcjmddtubytpvffa` и `*.supabase.co` не должны быть активной
   конфигурацией. Старый hosted-release заменён VPS-релизом (`infra/`, `scripts/lib/vps-release.ts`). Исторические
   документы (`RELEASE.md`, `ACCEPTANCE.md`) помечены как архив: их команды не выполнять.
3. **Только новые Telegram-боты.** Токены, Vault и webhook оригинала — никогда. `setWebhook` — только для ботов,
   созданных для этой платформы. Нет токена — плейсхолдер и запрос владельцу, не поиск в оригинале.
4. **Сеть VPS.** Наружу только 22, 80, 443. PostgreSQL, Studio, шлюз Kong, PostgREST, Edge Runtime — только внутренняя
   Docker-сеть или `127.0.0.1`/SSH-туннель. Docker обходит UFW для опубликованных портов — публиковать только на
   `127.0.0.1` (кроме Caddy 80/443). Firewall не сбрасывать, сначала сохранить правила и сохранить SSH.
5. **Версии закреплены.** Никаких `latest`. Все образы Supabase — конкретные теги в `infra/supabase/docker-compose.yml`;
   PostgreSQL major = 17 (как в `config.toml`), major не обновлять без отдельного плана миграции.
6. **Vault и бэкапы.** Корневой ключ Vault — новый, только этой платформы; потеря = потеря токенов ботов. До записи
   реальных секретов он должен быть сохранён шифрованной копией с SHA-256. Бэкапы (PostgreSQL+WAL, Storage, конфиг,
   ключи) шифруются; локальная копия на том же VPS не считается off-site.

## 3. Контрольный список перед любой опасной операцией (БД, Docker, сервер, порты, конфиг, deploy)

Ответь письменно ДО выполнения. Любое «не знаю» = остановить операцию и исследовать:

1. В каком проекте/каталоге я? 2. Какой git remote? 3. Какой Docker Compose project name? 4. Какой PostgreSQL endpoint?
5. Какая база изменится? 6. Нет ли совпадений с инфраструктурой оригинала? 7. Не используется ли старый Supabase ref?
8. Не используются ли production credentials? 9. Не затронет ли это существующий Telegram webhook?
10. Не затронет ли это работающие службы VPS?

## 4. Что нельзя без отдельного согласования владельца

Переустановка ОС; удаление Docker volumes/файлов; остановка посторонних контейнеров; сброс firewall; смена
маршрутизации/VPN; смена SSH-авторизации (`sshd_config`, `authorized_keys`); покупка услуг; регистрация внешних
аккаунтов; изменение DNS в сторонних панелях; `git push`, force-push, rewrite истории, MR — только по просьбе.

## 5. Секреты

Приватный SSH-ключ: никогда не читать, не печатать, не загружать на VPS, не коммитить. Секреты (ключи Supabase,
пароли, токены ботов, SMTP) — только в `.env`-файлах на VPS (права 600) и в зашифрованных бэкапах; в Git, логи,
отчёты и чат не попадают. В репозитории — только `.env.example` с плейсхолдерами.

## 6. Рабочие команды проекта

`pnpm check` (lint+typecheck+unit+tenant-names), `pnpm test`, `pnpm build`, `pnpm check:migration-integrity`,
`pnpm check:edge-functions` (нужен Deno 2.1.4). Отчёты развёртывания — в
`D:\VPSlocalappshablon-analysis\SELF_HOSTED-MIGRATION\` (вне Git); инфраструктура — в `infra/`.
