# VPSlocalappshablon

Мультиарендная витрина Telegram Mini App (магазины, каталог, заказы, админка, MFA платформы) на **собственном VPS** с
официальным self-hosted Supabase (PostgreSQL 17, Auth/GoTrue, PostgREST, Storage, Edge Functions, Vault) за Caddy.

Это самостоятельная платформа: у неё свои база, ключи, Telegram-боты и инфраструктура. Она **не связана** с каким-либо
hosted-проектом Supabase, Cloudflare Pages или GitHub release-пайплайном.

| Что | Где |
| --- | --- |
| Инфраструктура VPS (Compose, Caddy, бэкапы, скрипты) | [`infra/`](infra/README.md) |
| Правила для AI-агентов и протоколы безопасности | [`CLAUDE.md`](CLAUDE.md), [`.claude/rules/`](.claude/rules/) |
| Миграции БД (22 файла, SHA-256 манифест) | `supabase/migrations/`, `scripts/lib/migration-integrity-manifest.ts` |
| Edge Functions (6 функций) | `supabase/functions/` |
| Архив документов hosted-оригинала (не применять) | [`docs/archive/`](docs/archive/) |

## Локальная разработка

Нужны Node ≥ 22, pnpm 10, Docker (для локального Supabase CLI-стека; его `project_id` — `vpslocalappshablon`, порты 544xx).

```bash
pnpm install
pnpm check            # lint + typecheck + unit + проверка имён тенантов
pnpm db:start         # локальный Supabase (применяет миграции из Git)
pnpm test:integration # SQL/RLS-тесты на локальном стеке
pnpm dev:local        # frontend + демо-данные на локальном стеке
```

Тесты, пишущие данные, принимают **только** локальный Supabase (`scripts/lib/local-supabase-guard.ts`).

## Релиз на VPS

`infra/scripts/release.sh` (запускается из Git Bash на машине разработчика): проверки → сборка frontend с адресами VPS →
загрузка → миграции → Edge Functions → атомарное переключение статики → проверка. Подробности — в `infra/README.md`.
