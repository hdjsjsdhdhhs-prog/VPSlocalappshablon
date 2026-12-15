# 02. Фактический технологический стек

Дата: 2026-12-10. Источник: `package.json`, `tsconfig*.json`, `vite.config.ts`, `infra/supabase/*`, `.github/workflows/ci.yml`. Версии — диапазоны из `package.json` (точные — в `pnpm-lock.yaml`, не разбирался).

## 1. Таблица (п. 1.3)

| Подсистема | Технология | Версия (диапазон) | Назначение | Фактическое использование |
| --- | --- | --- | --- | --- |
| Язык | TypeScript | ~6.0.3, `strict`, `noUnusedLocals/Parameters` | клиент, скрипты, Edge | везде; Edge — Deno-TS |
| Frontend framework | React | ^19.3.0 | UI | SPA (Vite), без SSR |
| Сборка | Vite + `@vitejs/plugin-react` | ^8.3.4 / ^6.1.2 | dev-сервер, бандл | `pnpm build` = `tsc -b && vite build` |
| Роутинг | react-router | ^8.4.0 | `createBrowserRouter`; админка — `lazy` chunk | 5 групп маршрутов |
| CSS | Tailwind CSS 4 (`@tailwindcss/vite`), `tw-animate-css`, `class-variance-authority`, `tailwind-merge`, `clsx` | ^4.3.3 | стили, темы через CSS-переменные | `ThemeScope.tsx` ставит переменные на `documentElement` |
| UI-примитивы | `radix-ui` + собственные shadcn-подобные обёртки (`src/components/ui/*`: dialog, sheet, select, tabs, switch, tooltip…), `@phosphor-icons/react`, `sonner` | ^1.8.1 | доступные компоненты | `components.json` (shadcn) |
| Состояние сервера | `@tanstack/react-query` | ^5.104.2 | кэш запросов | `src/app/providers.tsx` |
| Состояние клиента | собственный стор корзины (`cart-store.ts`), React state/context | — | | **Zustand/Redux/Jotai отсутствуют** |
| Формы/валидация | `react-hook-form` + `@hookform/resolvers` + `zod` | ^7.90 / ^5.9 / ^4.6.7 | формы админки, схемы конфигов | Zod также на Edge (`npm:zod@4.6.7`) |
| Drag-and-drop | **нет** | — | | не найдено ни одной DnD-библиотеки |
| Telegram SDK | `@tma.js/sdk-react` | ^3.0.23 | WebApp-интеграция | `features/telegram/telegram.ts` |
| Сжатие фото | `browser-image-compression` | ^2.0.2 | сжатие на клиенте перед загрузкой | `admin/media.ts` |
| API-клиент | `@supabase/supabase-js` | ^2.117.3 | PostgREST/Auth/Storage/Functions | единый клиент `src/lib/supabase.ts` (anon key + JWT владельца) |
| Backend (данные) | PostgREST | v14.18 | авто-REST по схеме `public` | через шлюз Envoy v1.39.6 |
| Backend (логика) | PL/pgSQL `security definer` RPC | PostgreSQL 17 | заказы, склад, права | ≈ 194 функций в миграциях |
| Backend (серверный код) | Supabase Edge Runtime (Deno) | v1.79.2 | 6 функций: checkout, my-orders, notification-settings, platform-admin, bot-connection, telegram-webhook | CI: Deno 2.1.4 `deno check` |
| ORM | **нет** | — | типы из `supabase gen types` | Prisma/Drizzle/Kysely не используются |
| База данных | PostgreSQL (образ `supabase/postgres`) | 17.6.1.136 | всё состояние | RLS, Vault (токены ботов), `pg_trgm`; WAL-архив |
| Миграции | SQL-файлы Supabase CLI + SHA-256 манифест | 25 файлов | схема | `check:migration-integrity`, `infra/scripts/apply-migrations.sh` |
| Auth | GoTrue | v2.198.0 | email/пароль владельцев, TOTP MFA платформы | регистрация выключена; покупатели — Telegram initData (HMAC) |
| Storage | Supabase Storage API, backend `file` | v1.98.6 | бакет `shop-media` (публичное чтение, 5 МБ, webp/jpeg/png) | S3-протокол/imgproxy не развёрнуты |
| Realtime | не развёрнут | — | | `[realtime] enabled=false` по документам |
| Очереди / фоновые задачи | нет | — | | |
| Кэш | Redis отсутствует | — | | |
| API gateway / прокси | Envoy + Caddy | 1.39.6 / 2.11.9 | TLS, статика SPA, allow-list API | порты наружу: 22, 80, 443 |
| Контейнеры | Docker Compose (project `vpslocalappshablon`) | Docker 29.10.1 / Compose 5.8.0 | | `mem_limit` на сервис |
| Unit-тесты | Vitest + jsdom + Testing Library | ^4.1.11 | | ≈ 21 000 строк тестов в `src` |
| Интеграционные тесты | Vitest (`vitest.integration.config.ts`) на локальном Supabase | | RLS/SQL/Edge-права | `tests/integration/**` (35 tracked) |
| E2E | Playwright | ^1.64.0 | 8 спецификаций в `e2e/` | в CI на локальном стеке |
| Линтинг | ESLint 10 + typescript-eslint + react-hooks + react-refresh | | | |
| CI | GitHub Actions `ci.yml` | | 3 job: quality, deno-check, integration(+Playwright) | **без деплоя и секретов**, проверка в `workflows.test.ts` |
| CD | `infra/scripts/release.sh` (SSH, из Git Bash разработчика) | | проверки → сборка → загрузка → миграции → функции → атомарная смена `current` | `vps-release-guard.ts` запрещает hosted-адреса |
| Бэкапы | restic (шифрованный), WAL-архив, `vault-key-backup.sh` | restic 0.16.4, age 1.1.1 | | off-site — ожидает реквизитов владельца [ДОК] |
| Менеджер пакетов | pnpm | 10.33.4, Node ≥ 22 | | |
| Мониторинг/логи | не найдено | | | `live-check`, `status.sh`, `smoke.sh` — ручные |
| Vercel / Cloudflare | **не используются** | | | упоминаются лишь в архивных документах hosted-оригинала |

## 2. Дополнительные вопросы п. 1.3

- **Клиентский/серверный код.** Серверная логика не пишется на Node: она в SQL и Deno. SSR нет.
- **Обработка ошибок.** Типизированные ошибки БД (`DB_ERRORS` в `checkout/index.ts`: коды → HTTP), `checkout-errors.ts` на клиенте, `state-views.tsx`; отдельной телеметрии ошибок (Sentry и т. п.) нет.
- **Валидация.** Двойная: Zod (клиент/Edge) и CHECK/триггеры в PostgreSQL. Политика «секретов в публичном конфиге нет» (`FORBIDDEN_CONFIG_KEYS`).
- **Работа с данными.** Прямые вызовы из React через `supabase.from(...)` и RPC (≈ 23 прямых обращения в `features/**`).

## 3. Оценка пригодности стека для конструктора (обоснование — 06, 14)

| Компонент | Годен как основа конструктора? | Комментарий |
| --- | --- | --- |
| React 19 + TS strict | **Да** | лучшая экосистема визуальных редакторов (Puck, Craft.js, dnd-kit, xyflow — все под MIT) |
| Vite 8 | **Да, идеален для Runtime** | лёгкий CSR-бандл для WebView; для Control Plane — приемлем |
| react-router 8 | Да | |
| Tailwind 4 + CSS-переменные тем | Да | темизация уже на токенах |
| TanStack Query | Да | |
| Zod 4 | **Да, ключевой** | будущий язык App Schema (одна схема → типы → валидация → JSON Schema для AI) |
| Supabase (PG 17, GoTrue, Storage, PostgREST) | Да для MVP–средних нагрузок | см. 09: нужны воркер-слой и разделение ролей |
| Edge Functions (Deno) | Ограниченно | CPU-политика, нет очередей; для AI/MCP/публикации нужен отдельный Node-сервис |
| Отсутствие ORM | **Не проблема** | см. 06 §4: смена ради моды не оправдана |
| Отсутствие Redis/очередей | Пробел | закрывается `pg-boss` на том же PostgreSQL, Redis — позже |
| Отсутствие DnD/состояния редактора | Пробел | новые зависимости для Studio (см. 10) |
