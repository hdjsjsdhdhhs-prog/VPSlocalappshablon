# 10. Visual Editor, Component Registry, App Schema, Runtime

Дата: 2026-12-10. Это проектный документ; в этой сессии код не менялся. Версии/лицензии библиотек — по реестру npm на 2026-12-10. Паттерны Webflow/Framer/Bubble/WeWeb/FlutterFlow/WeDa описаны **из общих знаний** и в эту сессию не проверялись; на них нет ссылок как на доказательство.

## 1. Что уже есть и переиспользуется

| Существующее | Файл | Как использовать |
| --- | --- | --- |
| Протокол «хост → iframe» для предпросмотра: `buildPreviewMessage`/`parsePreviewMessage`, `PREVIEW_READY_TYPE`, проверка `origin` | `src/features/admin/preview/*` | становится протоколом **холста редактора** (расширяется командами `select/hover/patch`) |
| Предпросмотр рисует **реальные** компоненты на встроенных данных, без сети; отдельный `QueryClient` с `staleTime: Infinity` | `BuilderPreviewPage.tsx` | эталон «рендер без бэкенда» — основа режима редактирования |
| Тема как CSS-переменные, сменяемая в рантайме | `ThemeScope.tsx`, `domain/theme.ts` | остаётся механизмом тем |
| «Хранить только отличия от дефолта», «толерантный парсер» | `domain/appearance.ts` | формат хранения `props` узлов (только изменённые) |
| 10 цветовых пресетов с проверкой контраста | `theme-presets.ts` + тест | библиотека тем |
| Единые Zod-схемы | `domain/tenant-config.ts` | прообраз App Schema |
| Свод правил «Save bar», защита от потери несохранённого | `admin/save-bar/*` | переиспользовать в Studio |

## 2. Component Registry

Определение компонента (TypeScript, пакет `@platform/registry`):

```ts
interface ComponentDef<P extends z.ZodTypeAny> {
  type: 'catalog.grid' | 'hero.banner' | 'form.lead' | string; // стабильный ID
  version: number;                 // semver-подобная целая, для миграции props
  title: string; category: 'layout'|'content'|'commerce'|'form'|'navigation'|…;
  props: P;                        // Zod-схема свойств → панель свойств, валидация, JSON Schema для AI
  defaults: z.input<P>;
  responsive?: ('mobile'|'tablet'|'desktop')[];   // какие свойства переопределяются по брейкпоинтам
  slots?: Record<string, { accepts: string[]; max?: number }>; // вложенность (контейнеры)
  events?: Record<string, EventDef>;               // onClick, onSubmit, onAdd…
  actions?: ActionDef[];                           // что компонент предоставляет как действие
  dataBindings?: Record<string, BindingDef>;       // откуда берёт данные (таблица/запрос)
  runtime: () => Promise<{ default: React.ComponentType<RuntimeProps<P>> }>; // lazy
  editor?: { preview: React.ComponentType; inspector?: React.ComponentType; icon: string };
  plan?: 'free'|'pro'|'premium';                   // платные блоки
  migrate?: Record<number, (oldProps: unknown) => unknown>; // vN→vN+1
}
```

Принципы:
1. **Одна Zod-схема на компонент — единый источник** для панели свойств (автогенерация форм через `react-hook-form`, уже в стеке), валидации, подсказки AI (JSON Schema из Zod 4) и миграций.
2. **Runtime-реализация грузится лениво** (`runtime()`), редактор-реализация — отдельно: Runtime-бандл не тянет код редактора.
3. **Первые записи реестра — уже существующие компоненты**: `ShopHeader` (3 стиля = enum-свойство `variant`), `CategoryTiles/Chips/Icons`, `CatalogGrid` (grid/list/large), `ProductCard`, `InfoBlock`, `BottomNav`. Enum из `appearance.ts` превращается в свойства компонентов без потери текущих магазинов (миграция §6).
4. Пользовательские и платные компоненты — позже: сторонний компонент = декларативный набор встроенных примитивов (композиция), а не произвольный код. Произвольный код — только в песочнице (12 §3).

## 3. App Schema (v1)

```jsonc
{
  "schemaVersion": 1,
  "meta": { "name": "Mint Lab", "locale": "ru", "currency": "RUB" },
  "theme": { "mode": "light", "radius": 8, "colors": { "primary": "#0f766e", /* … ровно как theme_config */ },
             "fonts": { "title": "manrope" } },
  "navigation": { "type": "bottomTabs", "items": [
     { "label": "Каталог", "icon": "grid", "to": "page:home" },
     { "label": "Корзина", "icon": "bag",  "to": "page:cart" } ] },
  "pages": {
    "home": { "title": "Главная", "route": "/", "root": "n1" },
    "cart": { "title": "Корзина", "route": "/cart", "root": "n9" }
  },
  "nodes": {                                  // плоская карта: проще патчить, Undo/Redo, AI-правки
    "n1": { "type": "layout.stack", "props": { "gap": 12 }, "children": ["n2","n3"] },
    "n2": { "type": "commerce.categories", "props": { "variant": "chips" }, "bind": { "categories": "$data.categories" } },
    "n3": { "type": "commerce.catalog", "props": { "variant": "grid" },
            "events": { "onAdd": [{ "do": "cart.add", "args": { "variantId": "$event.variantId" } }] } }
  },
  "data": {                                   // источники: коммерческие сущности и пользовательские таблицы
    "categories": { "source": "commerce.categories" },
    "leads":      { "source": "table:leads", "access": "write-only" }
  },
  "actions": { "submitLead": [ { "do": "table.insert", "table": "leads", "values": "$form" }, { "do": "navigate", "to": "page:thanks" } ] },
  "i18n": { "ru": { /* … */ }, "en": { /* … */ } }
}
```

Решения:
- **Плоская карта узлов** (`nodes` + `children`), а не вложенное дерево: патчи по `id` (JSON Patch/immer), Undo/Redo, стабильные ссылки для AI и MCP.
- **Выражения** — json-logic-подобный ограниченный язык (`json-logic-js` 2.0.5 MIT [NPM] либо собственный минимальный) без доступа к глобалям; никакого `eval`.
- **Действия** — белый список (`navigate`, `cart.add`, `order.create`, `table.insert/update`, `http.call` по allow-list доменов, `telegram.haptic`, `share`, `open_link`…); каждое действие объявлено в реестре с Zod-схемой аргументов.
- **Версионирование:** `schemaVersion` + функции миграции; Runtime умеет читать N и N−1 (мягкая раскатка).
- **Совместимость с текущим форматом:** `theme` = `shops.theme_config`; `appearance.*` → свойства узлов; `settings.show*` → видимость узлов. Конвертер `shop → AppSchema v1` детерминирован и покрывается тестами на 3 демо-тенантах.

## 4. Mini App Runtime

Выделить из витрины пакет/приложение `apps/runtime` (тот же репозиторий, pnpm-workspace):
1. Загружает **снимок** публикации: `GET /a/{slug}/snapshot.json` (кэшируемый, ETag по `checksum`).
2. `Renderer` обходит `nodes`, лениво подгружает компоненты реестра, разрешает `bind`/выражения.
3. `DataLayer`: источники `commerce.*` → PostgREST (как сейчас); `table:*` → PostgREST/Data API с RLS по `app_id`; кэш — TanStack Query (уже в стеке).
4. `ActionEngine`: исполняет декларативные цепочки; все побочные эффекты (заказ, запись строки) идут **на сервер** (Edge/Node) с проверкой Telegram initData — клиенту не доверяем.
5. `ChannelAdapter` (см. §7): авторизация, back-button, тема, платежи, haptics.
6. Бюджет: Runtime без редактора; админка и Studio не входят в бандл (так уже сделано для `/admin` через `lazy`).

Почему не Next/SSR: WebView, динамический контент за аутентификацией, снимок и так кэшируется; SSR добавил бы Node-процесс без выигрыша.

## 5. Visual Editor (Studio)

| Требование | Решение | Комментарий |
| --- | --- | --- |
| Холст | **iframe того же Runtime** в режиме `editor=true`, обмен через `postMessage` (протокол уже есть) | изоляция стилей, реальные media queries (как `PHONE_WIDTH=390` в `LivePreview`), безопасность |
| Выделение/hover/оверлей | оверлей над iframe, координаты узлов запрашиваются через `getBoundingClientRect` из iframe | |
| Drag-and-drop | **`@dnd-kit/react` 0.5.3** (MIT) для дерева слоёв и вставки из панели компонентов; на холсте — drop-индикаторы по `slots` | зависимость пока pre-1.0 — закрепить точную версию |
| Альтернатива «готовый редактор» | **Puck** (`@puckeditor/core` 0.24.2, MIT) или **Craft.js** 0.2.12 (MIT) | быстрее до MVP, но навязывают модель данных и UX; ваша App Schema (узлы + `slots` + действия + bindings) богаче |
| Свойства | автогенерация из Zod (`react-hook-form`) | |
| Layout | v1: **flex/stack/grid-контейнеры** с адаптивными свойствами (без абсолютного позиционирования — оно ломается на WebView-размерах); «свободный холст» — не цель | |
| Responsive | брейкпоинты mobile/tablet/desktop + `props.responsive.{bp}` | |
| Undo/Redo | история патчей (immer 11.2.14 `produceWithPatches` [NPM]) в памяти + сохранение `rev` | |
| Автосохранение | отправка патчей в `app_drafts` с оптимистичным `rev`; `SaveBar` уже есть | |
| Мультипользовательская правка | **не в v1**; блокировка «кто редактирует» | CRDT (Yjs) — отложить |
| Дерево страниц/навигация | отдельная панель; граф переходов (`xyflow` 13.1.0 [NPM]) — для визуализации действий | |
| Состояние редактора | **Zustand 5.1.0** (MIT) или `useReducer`+context; сейчас нет ни того, ни другого | решение при старте Stage 4 |

Лицензии GrapesJS Studio SDK (`SEE LICENSE`) — не MIT, для коммерческого SaaS требует проверки условий; не рекомендуется как основа.

## 6. Эволюция существующих шаблонов (как не потерять магазины)

1. Миграция `0001`: создать `templates`, `template_versions`, `apps`, `app_drafts`, `app_versions` — **аддитивно**, без изменения текущих таблиц.
2. Backfill: для каждого `shops` создать `apps(kind='shop')` и `app_drafts.schema` = конвертер(`theme_config`, `settings`, `appearance`). Витрина **продолжает читать старые колонки**.
3. Включить рендер по схеме за флагом `apps.runtime_mode = 'schema'` (по умолчанию `'legacy'`); сравнение скриншотами legacy vs schema (в репозитории уже есть `scripts/ui-shots`).
4. Когда эквивалентность подтверждена на всех магазинах — переключить, оставив старые колонки как зеркало на период отката.
5. `tenants/*/shop.config.json` → импорт как `template_versions` (названия `mint-lab`, `noir-vapor`, `neon-district`) с демо-данными.

## 7. Адаптеры каналов (минимум для Runtime)

```ts
interface ChannelAdapter {
  id: 'telegram'|'max'|'line'|'zalo'|'wechat'|'web';
  init(): Promise<void>;                         // SDK WebApp/Bridge/LIFF
  getIdentity(): Promise<{ provider: string; id: string; proof: string }>; // proof проверяется сервером
  theme(): ThemeParams; backButton(handler): void; haptic(kind): void;
  pay?(invoice): Promise<PaymentResult>;
  share?(payload): void; close(): void;
}
```
Сейчас реализован только Telegram (`features/telegram/telegram.ts`, `@tma.js/sdk-react`). См. 12 §6.
