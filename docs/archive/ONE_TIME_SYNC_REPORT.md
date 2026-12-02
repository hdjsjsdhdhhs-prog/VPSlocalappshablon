> **АРХИВ. НЕ ИСПОЛЬЗУЕТСЯ. НЕ ВЫПОЛНЯТЬ КОМАНДЫ ИЗ ЭТОГО ДОКУМЕНТА.**
> Документ относится к hosted-оригиналу (Supabase Cloud, Cloudflare Pages, GitHub Actions release). В этой VPS-платформе
> hosted-инфраструктуры нет, а команды из него (`supabase link`, `db push`, `functions deploy`, `wrangler`, release workflow)
> могли бы затронуть коммерческий оригинал. Актуальная эксплуатация — [infra/README.md](../../infra/README.md) и `CLAUDE.md`.
> Production-идентификаторы в тексте заменены на `<...REDACTED>`.

# ONE_TIME_SYNC_REPORT

Однократное обновление VPS-копии (`VPSlocalappshablon`) до актуального состояния оригинала (`miniappshablon`).
Дата: 2026-11-16. После этого обновления проекты развиваются независимо, механизмов синхронизации нет.

## 1–4. Commit SHA

| | SHA |
| --- | --- |
| 1. Оригинал `main` до синхронизации (точка клонирования) | `c0b8d744e9612977e78f12d42bcf4775b82b1357` |
| 2. Оригинал `main` на момент синхронизации (и при повторной проверке после неё) | `70775591a9e2b8209ecdfcd8354db205581d0294` |
| 3. VPS-копия до обновления (локально и `origin/main`) | `c0b8d744e9612977e78f12d42bcf4775b82b1357` |
| 4. VPS-копия после обновления (локально и `origin/main`) | `70775591a9e2b8209ecdfcd8354db205581d0294` |

VPS-копия не имела собственных коммитов и незакоммиченных изменений, история оригинала была прямым продолжением
`c0b8d74`, поэтому обновление выполнено как fast-forward: без merge-коммита, без `reset --hard`, без force push.

## 5. Перенесённые изменения

Один коммит оригинала: `7077559 feat: delete LIVE shops, discount prices, broadcasts and buyer notifications (stage 4B) (#8)` —
81 файл, +10370 / −258. Перенесён целиком, без правок.

| Область | Что вошло |
| --- | --- |
| Frontend / витрина | компонент `Price` (цена со скидкой), `ProductCard`, `QuickAddSheet`, `ProductPage`, `CartPage`, `ProfilePage`, `storefront/api.ts` |
| Админ-панель | `BroadcastPage` (рассылки), `DeleteShopDialog` (удаление LIVE-магазина), `PremiumEmoji`, `TelegramPreview`, `ProductEditPage` / `ProductsPage` (скидочная цена), `OrdersPage`, `PlatformShopsPage`, `BotConnectionPage`, маршруты и layout |
| Каталог, корзина, заказы | `domain/pricing.ts`, `cart-store.ts`, `checkout-api.ts`, `checkout-errors.ts` |
| Магазины и мультитенантность | удаление LIVE-магазинов, `platform-admin` Edge Function |
| Авторизация и MFA | `features/admin/mfa.ts`, `_shared/admin-auth.ts` (step-up для удаления) |
| Telegram и боты магазинов | `_shared/broadcast.ts`, `customer-notification.ts`, `telegram-rich.ts`, `telegram-bot-api.ts`, `bot-connection.ts`, `bot-welcome.ts`, `order-notification.ts` |
| Edge Functions | `bot-connection`, `checkout`, `platform-admin` (новых функций нет) |
| SQL / RLS / миграции | `20261113090000_stage_4b_admin_discounts_broadcasts.sql` (стадия 4B), manifest целостности и план миграций |
| Storage и изображения | тип изображения `broadcast` в `config/images.ts`, `features/admin/media.ts` |
| Общие библиотеки | `lib/database.types.ts`, `domain/query-keys.ts`, `domain/bot-welcome.ts` |
| Тесты | unit (в т. ч. `broadcast.test.ts`, `telegram-rich.test.ts`), integration (`discounts`, `broadcast`, `customer-notifications`, `premium-emoji`, `shop-deletion`), e2e (`broadcast`, `discount`, `shop-delete`) |
| Конфигурации и документация | `tsconfig.test.json`, `RELEASE.md`, `scripts/lib/release*.ts`, `telegram-mock.ts`, `dev-stage4b-check.ts`, комментарий в `supabase-deploy.yml` |

`package.json` и `pnpm-lock.yaml` в оригинале не менялись.

## 6. Что не перенесено

Из кода — ничего: в диапазоне `c0b8d74..7077559` нет секретов и локальных конфигураций, исключать было нечего.

Не переносилось (и не существует в VPS-репозитории): `.env`, ключи Supabase, токены Telegram и Cloudflare, GitHub Secrets,
Variables и Environments оригинала. В дереве есть только `.env.example`.

## 7. Конфликты

Не возникло (fast-forward).

## 8. Новые миграции — добавлены в код, не применялись

- `supabase/migrations/20261113090000_stage_4b_admin_discounts_broadcasts.sql`
  (SHA-256 `cb59725584e8c50afce6e60c8966743eac336aab55898eff79b23dabd54f15ba`, совпадает с manifest).

Ни к одной действующей базе данных миграции не применялись. Единственное применение — эфемерный локальный Supabase
в Docker внутри раннера GitHub Actions (job `integration` в CI), который уничтожается вместе с раннером.

## 9. VPS-специфические настройки

На момент синхронизации VPS-копия не содержала собственных настроек — сохранять было нечего. Сохранены: собственный
`origin`, отсутствие окружений и деплой-конфигурации в VPS-репозитории.

Production-привязки оригинала, которые перенесены как есть и подлежат замене при построении VPS-инфраструктуры:

| Где | Что |
| --- | --- |
| `scripts/lib/release.ts` | `PRODUCTION_SUPABASE_PROJECT_REF = '<ORIGINAL-PRODUCTION-REF-REDACTED>'`, окружения `production` / `production-frontend` |
| `.github/workflows/supabase-deploy.yml` | тот же project ref, проверка Session Pooler `*.pooler.supabase.com`, `supabase link` / `db push` / `functions deploy` в hosted Supabase |
| `.github/workflows/release.yml` | деплой на Cloudflare Pages (`PRODUCTION_CLOUDFLARE_*`), `vars.VITE_SUPABASE_*`, `vars.PRODUCTION_APP_URL` |
| `scripts/release-preflight.ts`, `scripts/release-smoke.ts` | проверки, привязанные к hosted Supabase и Pages |
| `scripts/lib/workflows.test.ts` | unit-тесты, фиксирующие содержимое обоих workflows и `RELEASE.md` — менять вместе с workflows |
| `RELEASE.md`, `ACCEPTANCE.md`, `SETUP.md` | документация hosted-релиза, упоминания `miniappdemo.pages.dev` |
| `vercel.json` | конфигурация hosted-хостинга |

## 10. CI и проверки безопасности

**GitHub Actions, VPS-репозиторий, `7077559`:** run [43780117112](https://github.com/hdjsjsdhdhhs-prog/VPSlocalappshablon/actions/runs/43780117112) — success:

- `Lint · types · unit · build` — success
- `Edge Functions · deno check` — success
- `SQL/integration + Playwright (local Supabase in Docker)` — success

**Локально (Windows, Node 22.23.2, pnpm 10.33.4), до push:**

- `pnpm install --frozen-lockfile` — OK
- `pnpm lint` — 0 ошибок, 1 предупреждение (`react-hooks/incompatible-library`, `ProductEditPage.tsx:68`, пришло из оригинала)
- `pnpm typecheck` — OK
- `pnpm check:migration-integrity` — 22 из 22 миграций совпадают с SHA-256
- `pnpm check:tenant-names` — OK; `tenant:validate` для 3 tenants — OK
- `pnpm build` (placeholder-значения) + `pnpm check:bundle-secrets` — OK, секретов в бандле нет
- `pnpm test`: в LF-чекауте того же коммита — 686 из 686; в основном рабочем дереве — 685 из 686 (см. ниже)

Локально не запускались: `deno check` (Deno не установлен), integration и Playwright — их покрыл CI.

**Известная особенность (не дефект синхронизации):** `scripts/lib/migration-integrity.test.ts` →
`changed whitespace inside the content, a BOM, a trailing blank line` падает в рабочем дереве на Windows. Причина:
системный `core.autocrlf=true` выписывает миграции с CRLF, и правка `'\n' → ' \n'` в тесте даёт «голый CR» —
срабатывает другая отказывающая ветка проверки. Строка теста существует с `bbb61c0` (до точки клонирования).
На Linux и в LF-чекауте тест проходит. Тест не изменялся.

**Проверки безопасности:**

- Поиск по диапазону `c0b8d74..7077559` по шаблонам ключей/токенов (JWT, `sb_secret`, `github_pat`, `ghp_`, приватные ключи,
  токены Telegram-ботов, `CLOUDFLARE_API`) — совпадений нет, кроме тестовых фикстур с вымышленными адресами.
  Это поиск по шаблонам, а не специализированный сканер (gitleaks не запускался).
- Файлов `.env`, `*.pem`, `*.key`, credentials в дереве нет (только `.env.example`).
- Триггеры: на `push` реагирует только `ci.yml` (не деплоит, не использует environments и secrets);
  `release.yml` — только `workflow_dispatch`; `supabase-deploy.yml` — только `workflow_call`.
- После push запустился только `CI`. Запусков `Production release` — 0, deployments — 0, environments — 0.
- **Не проверено:** списки repository Secrets и Variables VPS-репозитория (API вернул 403 — у токена нет прав).

## 11. `origin`

```
origin  https://github.com/hdjsjsdhdhhs-prog/VPSlocalappshablon.git (fetch)
origin  https://github.com/hdjsjsdhdhhs-prog/VPSlocalappshablon.git (push)
```

Других remotes нет; в `.git/config` упоминаний `miniappshablon` нет.

## 12. Временный `upstream`

Remote `upstream` не создавался. Оригинал был получен однократно по URL в локальный ref `refs/sync/original-main`
(команда выполнялась внутри `D:\VPSlocalappshablon`); после обновления ref удалён, `FETCH_HEAD` очищен.
Scheduled-workflows, автоматический импорт и авто-PR не настраивались.

## 13. Оригинальный проект не изменён

- `main` оригинала на GitHub: `7077559` до и после работ (два `git ls-remote`).
- К оригинальному репозиторию выполнялись только чтения: `git ls-remote` и один `git fetch` по URL из VPS-копии.
  Push, API-запросы на запись, операции с его Actions, Secrets, Supabase и Cloudflare не выполнялись.
- В локальной папке `D:\neirotemki\miniappshablon` не выполнялось ни одной команды (в том числе чтения).

## Точки восстановления

Локально в VPS-копии (в GitHub не отправлялись): тег `backup/pre-sync-c0b8d74` и ветка `backup/pre-sync-main`,
обе указывают на `c0b8d74`.
