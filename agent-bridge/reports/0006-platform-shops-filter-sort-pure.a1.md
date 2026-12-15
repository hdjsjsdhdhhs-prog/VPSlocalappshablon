---
task: "0006"
attempt: 1
result: done
created: 2026-12-02
---

# Отчёт по задаче 0006, попытка 1

## Итог одной строки
Добавлены чистые функции типа магазина, фильтра, сортировки и счётчиков (`platform-shops-view.ts`) и 26 юнит-тестов к ним; `pnpm check` зелёный (55 файлов, 668 тестов), экраны и `functions-api.ts` не тронуты, на VPS не заходил.

## Что сделано
Новый файл `src/features/admin/platform-shops-view.ts` (без React, без сети; из `functions-api` берётся только тип через `import type`, из `shop-search` — `matchesShopSearch`):
- `ShopKind = 'live' | 'demo' | 'draft'`, `shopKind(shop)`: `status === 'deleting'` → `null`; иначе `is_demo` → `demo`; иначе `mode === 'live'` → `live`, `preview` → `draft`. DEMO в `mode = 'live'` — это `demo`.
- `TYPE_FILTERS` (`all/live/demo/draft` → «Все», «Опубликованные», «DEMO», «Черновики»), `SORT_MODES` (`new/name/type` → «Новые сначала», «По названию», «По типу»), типы `TypeFilter`, `SortMode`, `DEFAULT_TYPE_FILTER = 'all'`, `DEFAULT_SORT_MODE = 'new'`.
- `parseTypeFilter(raw)` / `parseSortMode(raw)`: неизвестное, пустое, `null`, `undefined` → значение по умолчанию (проверка по списку значений, поэтому `__proto__`/`constructor` тоже дают значение по умолчанию).
- `selectPlatformShops(shops, { query, type, sort })`: параметры опциональные, один объект опций (цель 3 добавит `mark` без смены сигнатуры); поиск — `matchesShopSearch(query, name, slug, ...members.map(email))`, как на странице сейчас; магазин без типа (`deleting`) проходит любой фильтр типа, но подчиняется поиску; сортировка устойчивая (явный тай-брейк по исходному индексу), `new` — порядок сервера без изменений, `name` — `localeCompare(…, 'ru', { sensitivity: 'accent' })`, `type` — Опубликован → DEMO → Черновик → без типа; возвращается новый массив, те же объекты, вход не мутируется. Обобщённая сигнатура `<T extends ShopFields>`: возвращаются полные объекты `PlatformShop` (а в тестах — минимальные).
- `countPlatformShops(shops)` → `{ total, live, preview, demo }` (`mode === 'live'`, `mode === 'preview'`, `is_demo`) по тем же правилам, что сейчас в `platform-summary`.

Новый файл `src/features/admin/platform-shops-view.test.ts` (26 тестов): тип для всех четырёх комбинаций `is_demo`/`mode`, для `suspended`, для `deleting` при всех комбинациях; подписи и значения по умолчанию; `parse*` с известными значениями и мусором (`''`, регистр, пробел, чужие значения, `__proto__`, `constructor`, `null`, `undefined`); каждый фильтр, `all`/по умолчанию, пустой список и пустой результат; `deleting` проходит каждый фильтр и отсекается поиском, при `sort: 'type'` идёт последним; поиск по названию/slug/e-mail без учёта регистра, `null`-e-mail, пустой запрос из пробелов; фильтр + поиск; сортировки `new`, `name` (русские названия, регистр, «ё», латиница после кириллицы), устойчивость `name` и `type`; фильтр + сортировка; вход не мутируется, возвращается новый массив, объекты те же; `count*` (включая DEMO в `mode = 'live'` и `deleting`, пустой список, независимость от фильтра).

## Изменённые файлы
- `src/features/admin/platform-shops-view.ts` — новый, функции выше.
- `src/features/admin/platform-shops-view.test.ts` — новый, юнит-тесты.
- `agent-bridge/reports/0006-platform-shops-filter-sort-pure.a1.md` — этот отчёт.

## Проверки (только реально выполненные)
| Команда | Результат |
| --- | --- |
| `pnpm test src/features/admin/platform-shops-view.test.ts` (первый запуск) | 25 прошли, **1 упал** — моя ошибка в ожидании теста, а не в коде (см. «Отклонения») |
| `pnpm test src/features/admin/platform-shops-view.test.ts` (после исправления теста) | `Test Files 1 passed`, `Tests 26 passed (26)` |
| `pnpm check > лог && echo CHECK_OK \|\| echo CHECK_FAILED` | **`CHECK_OK`**; lint `0 errors, 1 warning` (то же предупреждение, что и до задачи; в моих файлах предупреждений нет), `Test Files 55 passed (55)`, `Tests 668 passed (668)` (было 642: +26), `check:tenant-names ✔` |
| `findstr` по импортам `platform-shops-view.ts` | нет `react`, `@tanstack/*`, `supabase`, `fetch`; импорты — `import type … './functions-api'` и `matchesShopSearch` |

## Критерии приёмки
- [x] `pnpm check` без ошибок (lint, typecheck, все тесты, `check:tenant-names`); новых предупреждений lint нет — строка 2 таблицы проверок.
- [x] `pnpm test src/features/admin/platform-shops-view.test.ts` зелёный: 26 тестов (пунктов в п. 2 задачи — около 14).
- [x] Из файлов проекта добавлены только `platform-shops-view.ts` и `platform-shops-view.test.ts` (см. `git status` ниже; остальное — как было до задачи).
- [x] Функции чистые: нет импорта `react`, `@tanstack/*`, `fetch`/`supabase`; названий tenants в `src/` нет (`check:tenant-names ✔`).

## Не проверено и ограничения
- Сортировка `name` зависит от ICU Node (`localeCompare('ru')`). Тесты проходят на Node этой машины с полным ICU; в браузере владельца порядок определяет ICU браузера (для русского и латиницы он тот же по стандарту, но вживую не проверялось).
- Экран в этой задаче не менялся (0007): как фильтр выглядит на странице, не проверялось.
- Deno-проверки (`check:edge-functions`) не относятся к этой задаче и не запускались.

## Отклонения от задачи и принятые решения
- `sensitivity: 'accent'` для сортировки `name`: игнорирует регистр (как требует задача), но различает «е»/«ё» (при `'base'` они считались бы равными и сортировка выглядела бы «случайной» среди них; с `'accent'` «береза» идёт перед «Берёза»).
- Первый запуск тестов: я ошибочно ожидал, что в русской сортировке латиница идёт раньше кириллицы; на деле кириллица первая. Исправлено ожидание теста (поведение функции осталось прежним и корректно для русскоязычного интерфейса), ослабления проверки нет — порядок остаётся явным перечислением. Заодно удалил из того же теста бессмысленное утверждение, сортировавшее ожидаемый список тем же `localeCompare`.
- Параметры `query`/`type`/`sort` сделал опциональными (в задаче — `{ query, type, sort }`): так вызов `selectPlatformShops(shops)` возвращает копию в порядке сервера, а цели 3 не придётся менять сигнатуру.

## Вопросы и блокеры к владельцу или управляющему
- Блокеров нет. Владельцу вопросов нет.

## Состояние рабочего дерева
`git status --short`:
```
 M CLAUDE.md
 M infra/scripts/ci-sync-src.sh
 M package.json
 M src/features/admin/components/CreateDemoDialog.tsx
 M src/features/admin/pages/PlatformShopsPage.test.tsx
 M src/features/admin/pages/PlatformShopsPage.tsx
 M src/features/admin/pages/ShopsPage.tsx
?? .claude/rules/agent-bridge.md
?? 3
?? agent-bridge/
?? prompt1.md
?? prompt2.md
?? prompt3.md
?? promptresearch.md
?? scripts/agent-bridge.ts
?? scripts/lib/agent-bridge.test.ts
?? scripts/lib/agent-bridge.ts
?? src/features/admin/platform-shops-view.test.ts
?? src/features/admin/platform-shops-view.ts
```
Ничего не закоммичено и не отправлено; на VPS в этой задаче не заходил.

## Предложение следующего шага
Задача 0007: экран «Все магазины платформы» — подключить `selectPlatformShops`/`countPlatformShops`, фильтр (Все/Опубликованные/DEMO/Черновики) и сортировку, сохранение выбора (адрес или `localStorage` через `parseTypeFilter`/`parseSortMode`), счётчик «показано N из M», пустой результат «Ничего не найдено», компонентные тесты.
<!-- END -->
