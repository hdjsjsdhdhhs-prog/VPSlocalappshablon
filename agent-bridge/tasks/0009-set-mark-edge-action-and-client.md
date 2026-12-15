---
id: "0009"
title: Цель 3 - действие set-mark в Edge-функции platform-admin и клиентский API
created: 2026-12-02
owner_approval: standing
---

# Задача 0009: `set-mark` в `platform-admin` + `platformApi.setMark`

`owner_approval: standing` — **только** в части запуска интеграционных тестов на изолированном CI-стеке (см. «Границы»);
рабочий VPS не менять, Edge-функцию на рабочий VPS не выкатывать (это 0011).

## Цель
Цель 3 (`agent-bridge/GOALS.md`), критерий 3: «Пометка … меняется и сбрасывается действием `set-mark` Edge-функции
`platform-admin` (`{ shopId, mark: 'interested' | 'declined' | 'ready_to_ship' | null }`, zod-схема), SQL-функция проверяет
`private.assert_platform_admin`; требует aal2 как все действия функции.» Плюс клиентская часть для экрана (0010): тип пометки
и метод API. Экран в этой задаче не делаем.

## Контекст
- Готовая SQL-часть: `supabase/migrations/20261202090000_platform_shop_marks.sql` (`public.platform_set_shop_mark(p_actor, p_shop_id, p_mark)`
  возвращает `{ shop_id, mark }`; ошибки `invalid_mark`, `shop_not_found`, `forbidden`, `mfa_required`; `platform_list_shops` отдаёт `mark`).
  Отчёт и вердикт: `agent-bridge/reports/0008-shop-marks-migration.a1.md`, `agent-bridge/reviews/0008-shop-marks-migration.a1.md`.
- Edge-функция: `supabase/functions/platform-admin/index.ts` — zod-`discriminatedUnion` действий (~строки 48–63), общий вход через `requireAal2`
  (уже действует для всех действий), маппинг ошибок RPC в `supabase/functions/_shared/admin-auth.ts` (`RPC_ERRORS`: **нет `invalid_mark`** — добавить,
  статус 400; `shop_not_found` (404), `forbidden`, `mfa_required` уже есть). Возьми за образец близкое по форме действие (`handover-check`/`demo-delete-preview`:
  `shopId: z.uuid()`, вызов `rpc(...)`, форма ответа).
- Клиент: `src/features/admin/functions-api.ts` — интерфейс `PlatformShop` (~строка 299), `platformApi` (~строка 442), `callAdminFunction`, `AdminApiError`;
  соседние тесты клиента (`src/features/admin/api.test.ts` и др. — посмотри, как проверяют `platformApi`). Тексты ошибок для пользователя — как делают соседние
  диалоги/`delete-messages.ts`: нужна функция понятного русского текста для кодов `invalid_mark`, `shop_not_found`, `forbidden`, `mfa_required`, прочих (общий запасной текст).
- Тесты Edge-функций (Deno) на этой машине не запускаются: **Deno 2.1.4 нет → `pnpm check:edge-functions` пометить «не проверено»**, не пропускать молча.
  Проверку Edge-действия обеспечивают интеграционные тесты на CI-стеке (образец — `tests/integration/security/platform-shop-marks.test.ts`: там уже
  есть вызов Edge-действия `list`; и `tests/integration/security/platform-admin-mfa.test.ts`, `sec-helpers.ts` — как получить сессию aal2).
- **Решения ORCHESTRATOR (записаны в `CONTEXT.md`):**
  1. Схема: `z.object({ action: z.literal('set-mark'), shopId: z.uuid(), mark: z.enum(['interested','declined','ready_to_ship']).nullable() })`
     (поле `mark` обязательно, значение `null` = сброс; отсутствие поля — ошибка валидации). Ответ — как у соседних действий; минимум `{ shop_id, mark }` из SQL.
  2. Клиент: `export type ShopMark = 'interested' | 'declined' | 'ready_to_ship'`; константа `SHOP_MARKS` (массив `{ value, label }`: `interested` → «Заинтересовало»,
     `declined` → «Отказ», `ready_to_ship` → «Готов к отправке») и `NO_MARK_LABEL = 'Без пометки'` — **ровно эти названия**; `PlatformShop.mark?: ShopMark | null`
     (необязательное, чтобы старые ответы и существующие тестовые фикстуры оставались валидными); `platformApi.setMark(shopId: string, mark: ShopMark | null)`.
  3. Серверный ответ с неизвестным значением `mark` в списке клиент не ломает (поле просто игнорируется экраном — это в 0010; здесь только тип).

## Что сделать
1. `supabase/functions/platform-admin/index.ts`: действие `set-mark` по решению 1 (+ вызов `platform_set_shop_mark` с `p_actor` = id администратора, как у соседей);
   `_shared/admin-auth.ts`: `invalid_mark: 400`. Если рядом есть список действий для документации/проверок (`scripts/lib/edge-functions.test.ts`, README функции) — обнови по образцу соседних.
2. `src/features/admin/functions-api.ts`: тип, константы, поле `mark`, `platformApi.setMark`; функция русского текста ошибки (в существующем месте или рядом, по образцу).
3. Юнит-тесты клиента (vitest): `setMark` шлёт `{ action: 'set-mark', shopId, mark }` (для значения и для `null`); ошибка сервера превращается в `AdminApiError` с кодом;
   функция текста ошибки для каждого кода и запасной вариант; набор подписей `SHOP_MARKS` — ровно три названия из GOALS и `Без пометки`.
4. Интеграционные тесты `tests/integration/security/platform-shop-marks-edge.test.ts` (новый файл) — через Edge-функцию с сессией aal2 администратора платформы:
   установка/смена/сброс всех трёх значений и `null`; результат виден в `list`; **владелец магазина, менеджер, anon и пользователь без `platform_admins`** получают отказ
   (`forbidden`/401/403 — как у соседей) и пометка не меняется; администратор без aal2 — `mfa_required`; `mark: 'foo'`, пустая строка, пропущенный `mark`, нет `shopId`, не-uuid `shopId` — 400
   (валидация zod до SQL); несуществующий `shopId` — 404 (`shop_not_found`); повторная установка того же значения — успех.
5. Прогон на CI-стеке (как в 0008, см. «Границы»): синхронизация исходников, `ci-stack.sh up` (он разворачивает функции из `ci-src`), новый файл и **затронутые**: `platform-shop-marks`,
   `platform-admin-mfa`, `platform-admin`, `function-privileges` — зелёные; полный набор в этой задаче не нужен (будет в 0011), но укажи, что он не запускался.
   Миграция 23 уже в CI-БД с 0008 (ledger 23, проверь read-only); применять её заново не нужно.

## Критерии приёмки
- [ ] `pnpm check` зелёный (lint, typecheck, все тесты, `check:tenant-names`); новых предупреждений lint нет; `pnpm check:migration-integrity` зелёный (миграции не менялись).
- [ ] Юнит-тесты клиента из п. 3 — отдельные тесты (таблица «пункт → тест» в отчёте).
- [ ] Интеграционные тесты п. 4 + затронутые файлы п. 5 — зелёные **на CI-стеке** (вывод `ci-stack.sh test`/прогона: файлы, тесты, падений 0); если стек поднять нельзя — `result: blocked` с причиной.
- [ ] Права не расширены: `set-mark` недоступно ни владельцу, ни менеджеру, ни anon (тест); SQL-функция по-прежнему только `service_role` (`function-privileges` зелёный).
- [ ] Рабочий VPS не менялся: до/после read-only SQL (ledger 22, нет `platform_set_shop_mark`, счётчики) и `www/current` не изменился.
- [ ] `git status --short`: изменены/добавлены только `platform-admin/index.ts`, `_shared/admin-auth.ts` (+ их ближайшая документация/список действий при наличии),
      `functions-api.ts` и тесты, новый интеграционный файл, отчёт.
- [ ] Честно отмечено «не проверено»: `pnpm check:edge-functions` (нет Deno) и что экран не менялся.

## Границы
- **Разрешённая запись на VPS (только эта):** `ci-sync-src.sh`, `ci-stack.sh up|test|stop` (CI-стек `vpslocalappshablon-ci`, `ci-stack/`, `ci-src/`, `incoming/`, `logs/`) — как в 0008. Чек-лист
  `CLAUDE.md` §3 — письменно, до записи. Запрещено: рабочая БД и рабочие контейнеры, `reset`, `down`, `-v`, `prune`, правки `.env`, деплой на рабочий VPS.
- Не менять: миграции, `platform-shops-view.ts`, `PlatformShopsPage.tsx`, `ShopsPage.tsx`, `AdminTopBar.tsx`, остальные действия функции.
- `git add/commit/push` — нет. `CLAUDE.md` и `.claude/rules/` главнее задачи; секреты не печатать.

## Проверки, которые нужно выполнить и показать в отчёте
- `pnpm check`, `pnpm check:migration-integrity`; вывод CI-прогона; read-only SQL по рабочей БД до/после.

## Отчёт
Файл `agent-bridge/reports/0009-set-mark-edge-action-and-client.a1.md` по `agent-bridge/templates/report.md`.
<!-- END -->
