---
id: "0006"
title: Цель 2 - чистые функции типа магазина, фильтра и сортировки + юнит-тесты
created: 2026-12-02
owner_approval: none
---

# Задача 0006: чистые функции фильтра и сортировки «Все магазины платформы»

`owner_approval: none` — только код в репозитории, на VPS не заходить.

## Цель
Цель 2 (`agent-bridge/GOALS.md`), критерий 4: «Логика отбора/сортировки вынесена в чистые функции (по образцу `shop-search.ts`)
и покрыта юнит-тестами». Это основание для экрана (задача 0007) и для цели 3 (фильтр/сортировка по пометке добавятся в те же
функции), поэтому интерфейс делаем расширяемым.

## Контекст
- Образец: `src/features/admin/shop-search.ts` (`matchesShopSearch`) — чистая функция без React.
- Тип данных: `PlatformShop` в `src/features/admin/functions-api.ts` (поля `mode: 'preview' | 'live'`, `is_demo: boolean`,
  `status: 'active' | 'suspended' | 'deleting'`, `name`, `slug`, `created_at`, `members[]` с `email`). **Не менять.**
- Сейчас страница (`src/features/admin/pages/PlatformShopsPage.tsx`, `useMemo` `visible`) только ищет через
  `matchesShopSearch(query, s.name, s.slug, ...s.members.map((m) => m.email))`. Сервер отдаёт список в порядке
  `created_at desc, slug` (`supabase/migrations/20261102090200_demo_shop_deletion.sql`, ~строка 489).
- Определение типа из `GOALS.md` (цель 2):

| Тип | Условие | Подпись |
| --- | --- | --- |
| DEMO | `is_demo = true` | DEMO |
| Опубликован | `is_demo = false` и `mode = 'live'` | Опубликован |
| Черновик | `is_demo = false` и `mode = 'preview'` | Черновик |

  Магазины в `status = 'deleting'` в типы не входят и «показываются как раньше».
- **Решения ORCHESTRATOR (записаны в `CONTEXT.md`):**
  1. `deleting`-магазин **не имеет типа** (`null`) и **всегда проходит фильтр по типу** (виден при любом значении фильтра, но
     по-прежнему подчиняется поиску) — на нём висит действие «Продолжить удаление», прятать его нельзя.
  2. Значения фильтра: `all` | `live` | `demo` | `draft` (подписи «Все», «Опубликованные», «DEMO», «Черновики»).
  3. Значения сортировки: `new` (по умолчанию: порядок сервера **без изменений**), `name` (по названию, без учёта регистра,
     `localeCompare('ru')`, при равенстве — исходный порядок), `type` (Опубликован → DEMO → Черновик → без типа
     (`deleting`); внутри типа — исходный порядок).
  4. Сортировка устойчивая, исходный массив не мутируется.

## Что сделать
1. Новый файл `src/features/admin/platform-shops-view.ts` (без React, без обращений к сети) с экспортами:
   - `type ShopKind = 'live' | 'demo' | 'draft'`; `shopKind(shop): ShopKind | null` (`null` для `status === 'deleting'`);
   - `TYPE_FILTERS` и `SORT_MODES` — массивы `{ value, label }` с подписями из п. 2–3 выше (их использует экран), типы
     `TypeFilter`, `SortMode`; константы `DEFAULT_TYPE_FILTER = 'all'`, `DEFAULT_SORT_MODE = 'new'`;
   - `parseTypeFilter(raw: string | null | undefined): TypeFilter` и `parseSortMode(...)` — неизвестное/пустое значение →
     значение по умолчанию (для чтения адреса и `localStorage` в 0007);
   - `selectPlatformShops(shops, { query, type, sort })` → отфильтрованный и отсортированный **новый** массив; поиск — через
     существующую `matchesShopSearch` по тем же полям, что сейчас (название, slug, e-mail участников). Параметры — один объект
     опций, чтобы цель 3 добавила поле `mark` без смены сигнатуры;
   - `countPlatformShops(shops)` → `{ total, live, preview, demo }` по тем же правилам, что сейчас в `data-testid="platform-summary"`
     (`live` = `mode === 'live'`, `preview` = `mode === 'preview'`, `demo` = `is_demo`) — именно эти четыре числа остаются
     в счётчике; их считает экран по **полному** списку, а число «показано» — `selectPlatformShops(...).length`.
2. Юнит-тесты `src/features/admin/platform-shops-view.test.ts`: тип для всех комбинаций `is_demo`/`mode` и для `deleting`
   (в т. ч. DEMO в `mode = 'live'` — это DEMO, не Опубликован); каждый фильтр; `deleting` проходит каждый фильтр, но отсекается
   поиском; комбинация фильтр + поиск; каждая сортировка (в т. ч. устойчивость, русские названия с разным регистром и «ё»,
   `new` не меняет порядок); исходный массив не изменён; `parse*` с мусором, `null`, `undefined`; пустой результат; `count*`.
3. Файлы страниц (`PlatformShopsPage.tsx`, `ShopsPage.tsx`) и `functions-api.ts` **не трогать** — экран в 0007.

## Критерии приёмки
- [ ] `pnpm check` — без ошибок (lint, typecheck, все тесты, `check:tenant-names`); новых предупреждений lint нет.
- [ ] `pnpm test src/features/admin/platform-shops-view.test.ts` — зелёный, тестов не меньше, чем пунктов в п. 2 выше.
- [ ] Из файлов проекта изменены/добавлены только `platform-shops-view.ts` и `platform-shops-view.test.ts`
      (`git status --short`: других правок, кроме уже присутствующих до задачи — `CLAUDE.md`, `infra/scripts/ci-sync-src.sh`,
      `package.json`, `CreateDemoDialog.tsx`, `PlatformShopsPage(.test).tsx`, `ShopsPage.tsx`, и неотслеживаемых из `agent-bridge/`).
- [ ] Функции чистые: нет импорта `react`, `@tanstack/*`, `fetch`/`supabase`; названий tenants в `src/` нет.

## Границы
- Не менять `PlatformShop`, серверный код, миграции, `shop-search.ts`, экраны. Не добавлять зависимости.
- На VPS не заходить, `git add/commit/push` — нет. `CLAUDE.md` и `.claude/rules/` главнее задачи.

## Проверки, которые нужно выполнить и показать в отчёте
- `pnpm test src/features/admin/platform-shops-view.test.ts` (не `pnpm exec vitest run` — см. `CONTEXT.md`), затем `pnpm check`.

## Отчёт
Файл `agent-bridge/reports/0006-platform-shops-filter-sort-pure.a1.md` по `agent-bridge/templates/report.md`.
<!-- END -->
