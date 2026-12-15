---
id: "0008"
title: Цель 3 - миграция приватных пометок магазинов, SQL-функции и интеграционные тесты приватности
created: 2026-12-02
owner_approval: standing
---

# Задача 0008: миграция `private.platform_shop_marks` + SQL + тесты приватности

`owner_approval: standing` — **только** в части запуска интеграционных тестов на изолированном CI-стеке (см. «Границы»).
**Рабочую (production) БД в этой задаче не менять и миграцию на неё не применять** — это отдельная задача выкатки.

## Цель
Цель 3 (`agent-bridge/GOALS.md`), критерии 1, 2, 3 (SQL-часть), 4, 5, 7 (миграция, права, SQL-тесты): личные пометки
администратора платформы на магазинах хранятся в приватной таблице, читаются и пишутся только через функции для
администратора платформы; `platform_list_shops` возвращает `mark`; удаление магазина удаляет пометку.

## Контекст
- Критерии цели 3 (дословно из `GOALS.md`, относящиеся к этой задаче):
  - «Пометка — чисто внутренняя: **не влияет** на магазин (витрина, заказы, права, публикация, передача, удаление).»
  - «Пометки хранятся в отдельной приватной таблице (например `private.platform_shop_marks`: `shop_id` → `public.shops(id) on delete
    cascade`, `mark` с `check` на три значения, `set_by`, `updated_at`), **не** в `public.shops` и не в других таблицах, которые читают
    участники магазина. Владелец и менеджер магазина, анонимный пользователь и пользователь без `platform_admins` не могут ни
    прочитать, ни записать пометку — ни через REST, ни через RPC. Это проверяется тестом (в т. ч. с токеном владельца магазина).»
  - «Пометка одна на магазин, общая для всех администраторов платформы; меняется и сбрасывается … SQL-функция проверяет
    `private.assert_platform_admin`.»
  - «`platform_list_shops` возвращает пометку (`mark`), миграция делает это через `create or replace` без потери существующих полей.»
  - «При удалении магазина (DEMO и обычного) пометка удаляется вместе с ним; удаление магазина по-прежнему проходит.»
  - «Миграция по правилам репозитория (манифест, `pnpm check:migration-integrity`, права функций).»
- Правила миграций (`GOALS.md`, «Общие условия»): только новые файлы, применённые не менять; манифест `infra/migrations.sha256`,
  `scripts/lib/migration-plan.ts` и его тест; новые SQL-функции — `revoke … from public, anon, authenticated`, `grant … to service_role`
  (как у `platform_list_shops` в `supabase/migrations/20261102090200_demo_shop_deletion.sql`, ~строки 458–511); проверка прав —
  `private.assert_platform_admin(p_actor)`. Как добавлялась последняя миграция (`20261113090000_stage_4b_admin_discounts_broadcasts.sql`) —
  посмотри в `git log`/`git show` для списка затронутых файлов манифеста.
- Последнее определение `platform_list_shops` — `20261102090200_demo_shop_deletion.sql` (строки ~458–496): **скопируй его целиком**
  и добавь одно поле `'mark'` (значение `null`, если пометки нет); все прежние поля и порядок (`order by s.created_at desc, s.slug`) сохрани.
- **Решения ORCHESTRATOR** (записаны в `CONTEXT.md`):
  1. Файл миграции: `supabase/migrations/20261202090000_platform_shop_marks.sql` (следующий по времени после `20261113090000`).
  2. Таблица `private.platform_shop_marks(shop_id uuid primary key references public.shops(id) on delete cascade,
     mark text not null check (mark in ('interested','declined','ready_to_ship')), set_by uuid references auth.users(id) on delete set null,
     updated_at timestamptz not null default now())`; `alter table … enable row level security` без политик;
     `revoke all on private.platform_shop_marks from public, anon, authenticated`. Сброс пометки = удаление строки (значения `null` в таблице нет).
  3. Функция `public.platform_set_shop_mark(p_actor uuid, p_shop_id uuid, p_mark text) returns jsonb` (`security definer`,
     `set search_path = ''`): `perform private.assert_platform_admin(p_actor)`; `p_mark` не `null` и не из трёх значений → исключение
     в стиле соседних функций (код ошибки, который Edge-функция уже умеет отдавать; посмотри, как `platform-admin/index.ts` мапит
     ошибки SQL, и выбери совместимый вариант, например `invalid_mark`); несуществующий магазин → `shop_not_found` (или как у соседей);
     `p_mark is null` → `delete`; иначе `insert … on conflict (shop_id) do update set mark, set_by = p_actor, updated_at = now()`;
     возвращает `jsonb_build_object('shop_id', …, 'mark', <значение или null>)`. Права: `revoke all … from public, anon, authenticated;
     grant execute … to service_role`.
  4. Никаких триггеров/зависимостей между пометкой и таблицами магазина; ничего не менять в функциях удаления (каскад FK достаточен — проверь тестом).

## Что сделать
1. Миграция по п. 1–3 выше. Не менять применённые миграции.
2. Манифест: `infra/migrations.sha256`, `scripts/lib/migration-plan.ts` и его тест (по образцу прошлой миграции);
   `pnpm check:migration-integrity` и `pnpm check` зелёные.
3. Интеграционные тесты `tests/integration/security/platform-shop-marks.test.ts` (по образцу `tests/integration/security/platform-admin-mfa.test.ts`
   и `sec-helpers.ts`; изучи, как они получают токены/aal2 и вызывают RPC) — минимум:
   - администратор платформы (service_role-вызов функции с `p_actor` — как делают соседние тесты) ставит, меняет, сбрасывает пометку; все три
     значения; повтор — идемпотентен; одна пометка на магазин (вторая запись обновляет, `count = 1`);
   - `platform_list_shops` возвращает `mark` (`null` без пометки, значение после установки) **и все прежние поля** (сравни набор ключей
     с ключами до миграции: перечисли их в тесте);
   - **приватность (главное):** токеном **владельца магазина**, **менеджера**, **анонимным** ключом и токеном пользователя без `platform_admins`:
     (а) чтение таблицы через REST (`/rest/v1/platform_shop_marks`, а также с `Accept-Profile: private`) отказ/пусто/ошибка, никогда не данные;
     (б) запись через REST — отказ; (в) RPC `platform_set_shop_mark` и `platform_list_shops` — отказ по правам (`permission denied`/403);
     (г) вызов `platform_set_shop_mark` с `p_actor` не-администратора через service_role — `forbidden` (как у соседей);
     (д) `public.shops` и любые представления/таблицы, доступные участникам, не содержат пометки (SELECT `*` у владельца: нет поля `mark`);
   - неверное значение (`'foo'`, пустая строка) и несуществующий магазин — ошибка; `check` таблицы не даёт вставить мусор напрямую;
   - **каскад:** удаление обычного магазина и DEMO (через существующие функции удаления, как в `tests/integration/security/shop-deletion.test.ts`
     и `demo-deletion.test.ts`) убирает строку пометки, удаление проходит;
   - пометка не влияет на магазин: витрина (публичный RPC/REST магазина), `mode`, `status`, `members` до и после установки одинаковы.
4. Прогон на **CI-стеке** (см. «Границы»): синхронизировать исходники, поднять стек, применить новую миграцию к CI-БД, запустить весь набор
   интеграционных тестов (`ci-stack.sh test`) — и новые, и прежние (регрессия, особенно `function-privileges.test.ts`, `rls.test.ts`,
   `shop-deletion`, `demo-deletion`, `platform-admin*`), затем `ci-stack.sh stop`.

## Критерии приёмки
- [ ] `pnpm check` и `pnpm check:migration-integrity` зелёные (вывод в отчёте); `vps:migration-manifest --check` (`pnpm vps:migration-manifest --check`) зелёный.
- [ ] Миграция содержит ровно: таблицу, RLS без политик, `revoke`, функцию `platform_set_shop_mark`, `create or replace platform_list_shops`
      с полем `mark`, `revoke/grant`; прежние поля `platform_list_shops` сохранены (дифф с определением из `20261102090200` — только `mark`).
- [ ] Новые интеграционные тесты и весь прежний набор — зелёные **на CI-стеке** (вывод `ci-stack.sh test`: число файлов/тестов, ноль падений).
      Если CI-стек поднять нельзя — отчёт `result: blocked` с причиной, не «зелёный по чтению».
- [ ] Тесты приватности из п. 3 покрывают токены владельца, менеджера, anon и не-администратора, REST и RPC.
- [ ] Рабочая БД не менялась: до и после — счётчики read-only SQL (`platform_admins`, `shops`, число применённых миграций 22) совпадают.
- [ ] `git status --short`: изменены/добавлены только миграция, манифест (`infra/migrations.sha256`, `scripts/lib/migration-plan.ts`
      и тест), новый интеграционный тест (+ при необходимости хелпер) и файл отчёта.

## Границы
- **Разрешённая запись на VPS (только эта):** `infra/scripts/ci-sync-src.sh` и `ci-stack.sh up|test|stop` (CI-стек `vpslocalappshablon-ci`,
  каталоги `ci-stack/`, `ci-src/`, `incoming/`, лог `logs/ci-integration.log`) — служебные файлы и сервисы проекта внутри
  `/opt/vpslocalappshablon`; применение **единственной новой миграции** к **CI-БД** тем же способом, что делает `migrate()` в
  `ci-stack.sh` (одна транзакция + запись в `supabase_migrations.schema_migrations`), потому что `up` не применяет миграции в непустую CI-БД
  (проверь ledger read-only: ожидается 22 → 23 записи). Чек-лист `CLAUDE.md` §3 — письменно, до записи, с отметкой, что это CI-проект, а не рабочий.
- **Запрещено:** любая запись в рабочую БД/контейнеры `vpslocalappshablon-*` (кроме CI), `ci-stack.sh reset`, `docker compose down`, `-v`, `prune`,
  удаление томов; перезапуск рабочих сервисов; правки `.env`. Если CI-стек выходит за лимиты (watchdog) или тесты шлют запросы на рабочий API —
  остановить и описать в отчёте. Использовать watchdog так, как требует `infra/README.md` (раздел «CI-стек»).
- Не менять: `supabase/functions/` (Edge-действие `set-mark` — задача 0009), `src/` (клиент и экран — 0009/0010), существующие миграции.
- `git add/commit/push` — нет. `CLAUDE.md` и `.claude/rules/` главнее задачи; секреты не печатать.

## Проверки, которые нужно выполнить и показать в отчёте
- `pnpm check`, `pnpm check:migration-integrity`, `pnpm vps:migration-manifest --check`; вывод `ci-stack.sh test`; read-only SQL по рабочей БД до/после.
- Что не проверено (например, Deno 2.1.4 — для этой задачи не нужен) — перечислить явно.

## Отчёт
Файл `agent-bridge/reports/0008-shop-marks-migration.a1.md` по `agent-bridge/templates/report.md`.
<!-- END -->
