# 08. Целевая архитектура

Дата: 2026-12-10. Принцип: **эволюция текущего проекта**, а не переписывание. Ни одна существующая таблица, миграция, RPC или Edge Function не выбрасывается; новые сущности добавляются рядом и постепенно принимают на себя роль «источника истины».

## 1. Общая схема

```mermaid
flowchart TB
  subgraph Clients
    TGc[Telegram WebView]
    MAXc[MAX WebView]
    WEBc[Web / PWA]
    AGENT[Claude / ChatGPT / Cursor / Codex]
  end

  subgraph Edge[Периметр: Caddy + CDN]
    STATIC[Runtime bundle + published snapshots, кэш]
  end

  subgraph CP[Control Plane — Studio: Vite+React SPA]
    DASH[Кабинет: организации, приложения, биллинг]
    EDITOR[Visual Editor: холст, слои, свойства, Undo/Redo]
    COMM[Commerce-админка существующая]
  end

  subgraph SVC[Builder API — Node/TS, Hono]
    PUB[Publish: валидация → снимок → версия]
    AIB[AI Builder: генерация и патчи схемы]
    MCP[MCP-сервер, OAuth]
    ADAPT[Channel Adapters]
    DATAAPI[Data API по ключам]
  end

  WORK[Worker: pg-boss — рассылки, публикация, AI-задачи, вебхуки]

  subgraph SB[Supabase self-hosted]
    PGR[PostgREST]
    AU[GoTrue]
    ST[Storage]
    EF[Edge Functions: checkout, my-orders, telegram-webhook]
    PG[(PostgreSQL 17: RLS, JSONB App Schema, версии, данные)]
  end

  TGc & MAXc & WEBc --> STATIC
  STATIC --> RT[Mini App Runtime: Vite+React CSR + renderer по схеме]
  RT --> PGR
  RT --> EF
  CP --> PGR & AU & ST
  CP --> SVC
  AGENT --> MCP
  SVC --> PG
  WORK --> PG
  PUB --> STATIC
  ADAPT --> TGc & MAXc
```

## 2. Подсистемы (A–I из задания) и что с ними делать

| Подсистема | Решение | Опора на существующее |
| --- | --- | --- |
| **A. Control Plane** | Расширить кабинет: `organizations`, `org_members`, роли, `apps` (бывш. `shops` + тип приложения), тарифы/квоты/биллинг | `shops`, `shop_memberships`, `platform_admins`, экран «Магазины платформы», MFA |
| **B. Visual Editor** | Новый модуль `studio` внутри SPA: холст (iframe того же Runtime, как уже сделан `BuilderPreviewPage`), дерево страниц/слоёв, панель свойств, Undo/Redo, адаптив, темы | `LivePreview.tsx`+`parse-preview-message.ts` (протокол host→frame), `ThemeScope`, `theme-presets`, `appearance` |
| **C. Component Registry** | Пакет `@platform/registry`: определение компонента = Zod-схема свойств + дефолты + превью + рендерер + события/действия + версия | текущие компоненты витрины (`CatalogGrid`, `ShopHeader`, `CategoryChips`, `ProductCard*`) становятся первыми записями реестра |
| **D. App Schema** | Пакет `@platform/schema` на Zod → типы + JSON Schema (для AI/MCP) + миграции версий схемы | `tenantConfigSchema`, `appearance.ts`, `theme.ts` (идея «толерантный парсер + хранить отличия от дефолта») |
| **E. Mini App Runtime** | Выделить из витрины пакет `apps/runtime`: рендерер по схеме + роутер страниц + data-hooks + action-движок | вся `src/features/storefront`, `cart` |
| **F. Backend / Data Engine** | Commerce-ядро сохранить; добавить универсальные таблицы `app_tables/app_columns/app_rows` (JSONB) с RLS, формы, Data API | `create_order_v2`, `inventory_movements`, склады, `private.*` |
| **G. Templates Engine** | `templates` + `template_versions` (в них App Schema + демо-данные); «создать из шаблона» = копия схемы + seed данных; связь `apps.template_id/version` | `tenants/*/shop.config.json` и `tenant:seed` → импортируются в `template_versions`; `theme-presets` |
| **H. AI Builder** | Генерация и патчи **App Schema** (не кода), валидация Zod, предпросмотр, откат | см. 11 |
| **I. MCP** | MCP-сервер в Node-сервисе, OAuth, права «структура / данные / публикация» | см. 11 |

## 3. Принятые архитектурные решения и обоснования

| # | Решение | Основание | Альтернатива и почему отклонена |
| --- | --- | --- | --- |
| D1 | **Не вводить Next.js**; Studio и Runtime — Vite+React | редактор — клиентский; Runtime — WebView; статика 6 500 req/s на 4 vCPU [ИЗМЕРЕНО]; миграция без выигрыша | Next для Control Plane — SSR за логином не нужен |
| D2 | **JSON App Schema + универсальный Runtime** (вариант A→C) | уже работает как «один бандл, конфиг в БД»; мгновенные обновления для всех; безопасность (нет чужого кода) | B (проект на приложение) — линейный рост затрат и сборок |
| D3 | **Опубликованное = неизменяемый снимок** (`app_versions`), Runtime читает снимок | кэшируется (CDN/Caddy), снимает нагрузку с PostgREST, делает откат тривиальным | живое чтение черновика — нагрузка и нестабильность |
| D4 | **Новый Node-сервис** (Hono) + **pg-boss** воркер, а не расширение Edge | Edge ограничен CPU-политикой (воркеры прерываются при насыщении [ИЗМЕРЕНО]); для AI/MCP/публикации нужны долгие задачи и очереди | Edge для всего — упрётся в лимиты; Redis/Kafka — преждевременно |
| D5 | **Shared DB + `app_id` (tenant) + RLS**, добавить уровень `organization` | уже реализовано и протестировано; schema-per-tenant — миграции ×N, database-per-tenant — стоимость | см. 09 §4 |
| D6 | **Не вводить ORM**; Kysely в новом сервисе | SQL — источник истины, права в БД | Prisma дублирует схему, не знает RLS-контекста |
| D7 | **Пользовательские действия — декларативный DSL**, не JS | безопасность по умолчанию; JS — только в WASM-песочнице позже | `eval`/Node VM на сервере — недопустимо |
| D8 | **Адаптеры каналов** вместо веток по платформам в UI | Telegram/MAX/LINE/Zalo/WeChat различаются SDK, авторизацией, платежами | единый код с `if (platform)` — не масштабируется |
| D9 | Commerce остаётся **модулем**, не ядром | конструктор шире магазинов (формы, записи, каталоги) | оставить «магазин» центром — не даст конструктора |

## 4. Модель данных — что добавить (эскиз; в этой сессии **не реализуется**)

```mermaid
erDiagram
  organizations ||--o{ org_members : has
  organizations ||--o{ apps : owns
  apps ||--o{ app_drafts : "1 живой черновик"
  apps ||--o{ app_versions : "неизменяемые снимки"
  apps ||--o{ app_tables : "динамические таблицы"
  app_tables ||--o{ app_rows : rows
  templates ||--o{ template_versions : versions
  template_versions ||--o{ apps : "создано из"
  apps ||--o| shops : "тип=shop: существующие таблицы commerce"
  apps ||--o{ app_channels : "Telegram/MAX/…"
  apps ||--o{ api_keys : "Data API / MCP"
```

Ключевые поля: `apps(id, org_id, slug, kind, template_version_id, published_version_id, status)`, `app_drafts(app_id, schema jsonb, schema_version int, updated_by, rev)`, `app_versions(id, app_id, schema jsonb, schema_version, created_at, created_by, note, checksum)`, `app_rows(app_id, table_id, data jsonb, …)`. `shops` остаётся; мост `apps.kind='shop' ↔ shops.id` (1:1) позволяет мигрировать без потери данных (ключевое требование задания: магазины, заказы, склады не теряются).

## 5. Поток публикации

```mermaid
sequenceDiagram
  participant U as Владелец (Studio)
  participant S as Builder API
  participant DB as PostgreSQL
  participant W as Worker
  participant C as Кэш/CDN
  U->>S: Publish(app)
  S->>DB: читает app_drafts.schema
  S->>S: валидация Zod + лимиты тарифа + проверка ссылок на данные/действия
  S->>DB: INSERT app_versions (снимок, checksum)
  S->>DB: UPDATE apps.published_version_id (одна транзакция)
  S->>W: job: прогреть кэш, уведомить каналы
  W->>C: purge/warm  /a/{slug}/snapshot.json
  U-->>U: Откат = переключить published_version_id на предыдущую версию
```

## 6. Целевые нефункциональные характеристики
| Параметр | Цель | Как достигается |
| --- | --- | --- |
| Холодный старт Runtime в WebView | ≤ 2 с на среднем телефоне (**цель, не измерено**) | CSR-бандл + ленивая загрузка компонентов реестра + снимок из кэша |
| Нагрузка на БД от просмотров | снижена в разы | снимки в кэше; динамические данные — через PostgREST с TTL |
| RPO/RTO | как сейчас (WAL + restic) + off-site | |
| Безопасность тенантов | сохранить текущий уровень проверок | RLS-тесты на новые таблицы обязательны (шаблон — `tests/integration/security`) |
