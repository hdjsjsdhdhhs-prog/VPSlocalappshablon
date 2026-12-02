---
task: "0002"
attempt: 1
result: done
created: 2026-12-02
---

# Отчёт по задаче 0002, попытка 1

## Итог одной строкой
На `/admin/platform` кнопка «Создать DEMO-магазин» теперь всегда видна администратору (отключена с видимым пояснением, пока список не загружен/не загрузился/нужен код), диалог без шаблонов объясняет, что делать, а `?create=demo` открывает диалог один раз; `pnpm check` зелёный (629 тестов).

## Что сделано
- `PlatformShopsPage.tsx`
  - Кнопка показывается при `isAdmin.data === true` и если страница не в `denied` (то есть при 403 не-MFA — «Нет доступа» и кнопки нет). Отключена, пока нет `shops.data`.
  - Пояснение рядом с кнопкой (`data-testid="platform-create-demo-hint"`, `id` связан с кнопкой через `aria-describedby`; при готовом списке пояснения и `aria-describedby` нет). Тексты: «Список магазинов загружается…», «Не удалось загрузить список магазинов — обновите страницу или повторите попытку.», «Сначала подтвердите вход кодом.» (приоритет: готов → `mfa_required` → ошибка → загрузка).
  - `?create=demo`: диалог открыт, если `creating` **или** (`create=demo` в адресе и `isAdmin.data === true` и список загружен). Закрытие диалога (в т. ч. после создания) убирает только параметр `create` через `setSearchParams(…, { replace: true })`; остальные параметры остаются. Реализовано как производное значение, без `useEffect` (первая версия с `setState` в эффекте не прошла lint `react-hooks/set-state-in-effect` — переписана).
  - `retry` запроса `list`, ключи запросов, MFA-перенаправление, остальные диалоги и кнопки строк не менялись.
- `CreateDemoDialog.tsx`: красная строка заменена на `Alert` (`data-testid="create-demo-no-template"`). Случай (а): «Нет ни одного DEMO-магазина, поэтому создавать не из чего.» + «…Попросите оператора платформы добавить DEMO-шаблон на сервере, затем обновите страницу.» Случай (б): «DEMO-магазинов: N, но ни один не активен (приостановлен или удаляется)…» + «…восстановить DEMO-шаблон…». N = `is_demo && status !== 'active'`. Поля, валидация, ошибки сервера, `defaultTemplateOf`, `createDemo`, `canSubmit` не тронуты (кнопка «Создать» отключена без `templateId`, как и раньше).
- `PlatformShopsPage.test.tsx`: `renderAt(ui, initialEntries?)` (+ `retryDelay: 0` в тестовом `QueryClient`, чтобы собственный `retry` страницы не заставлял ждать секунды; продакшн-код не менялся) и `LocationProbe`; в существующий тест не-администратора добавлены две проверки `queryByTestId(...)` (утверждения не ослаблены). Новые тесты (13):
  - кнопка у администратора: загрузка, ошибка списка, `mfa_required` (ссылка «Подтвердить вход кодом» на месте), готовый список (включена, без пояснения, открывает диалог), 403 `forbidden` («Нет доступа», кнопки нет);
  - диалог без шаблонов: случай (а), случай (б) (2 DEMO в `suspended`/`deleting`), и «с шаблоном пояснения нет»; в (а) и (б) «Создать» отключена при валидных названии и slug;
  - `?create=demo`: открывается после загрузки и при закрытии параметр уходит (`keep=1` остаётся); не открывается пока список грузится (параметр остаётся); не открывается при ошибке списка; не-администратор — нет запроса списка, диалога, кнопки; без параметра диалог сам не открывается.

## Изменённые файлы
- `src/features/admin/pages/PlatformShopsPage.tsx` — кнопка/пояснение/`?create=demo`
- `src/features/admin/components/CreateDemoDialog.tsx` — пояснение при отсутствии шаблонов
- `src/features/admin/pages/PlatformShopsPage.test.tsx` — тесты
- `agent-bridge/reports/0001-diagnose-no-create-demo-button.a1.md` — правка собственного отчёта (см. «Отклонения»)
- `agent-bridge/reports/0002-platform-page-demo-button-always-visible.a1.md` — этот отчёт

## Проверки (только реально выполненные)
| Команда | Результат |
| --- | --- |
| `pnpm test` (до правок, база) | 54 файла, 616 тестов: 615 прошли, 1 упал — `scripts/lib/no-production-refs.test.ts`, причина — мой отчёт 0001 содержал значение старого Supabase ref (не код); исправлено (см. «Отклонения») |
| `pnpm test src/features/admin/pages/PlatformShopsPage.test.tsx` (до правок кода) | 8 из 8 прошли (в полном прогоне базы они тоже были зелёные) |
| `pnpm test src/features/admin/pages/PlatformShopsPage.test.tsx` (после) | 21 из 21 прошли (8 прежних + 13 новых) |
| `pnpm check` (lint → typecheck → test → check:tenant-names) | lint: 0 ошибок, 1 предупреждение (уже существующее, `ProductEditPage.tsx`, `react-hooks/incompatible-library`); typecheck чисто; `vitest run`: 54 файла, **629 тестов прошли, 0 упало** (было 616: +13 новых); `check:tenant-names`: ✔ «src/ не содержит названий tenants» |
| Первый `pnpm check` (после первой версии кода) | lint упал: `react-hooks/set-state-in-effect` на `setCreating(true)` в `useEffect`; код переписан без эффекта, второй прогон зелёный |

### Тесты проверяют именно новое поведение
Каждая правка временно откатывалась в рабочей копии (с резервной копией вне репозитория и проверкой `fc` «no differences» после возврата), прогон файла `PlatformShopsPage.test.tsx`:

| Откат | Результат |
| --- | --- |
| `showCreate` вернули к прежнему `!!shops.data` (кнопка только при готовом списке) | **5 из 21 красные**: тесты загрузки, ошибки, `mfa_required`, и два теста `?create=demo` (загрузка/ошибка) |
| Диалог: вместо `Alert` вернули старую красную строку | **2 красные**: случаи (а) и (б) без шаблонов |
| `createOpen` без учёта `?create=demo` (только `creating`) | **1 красный**: «opens the dialog once the list is loaded…» |
| Убрали `setParams(next, { replace: true })` при закрытии | **1 красный**: тот же тест (адрес остаётся `?create=demo&keep=1`) |

После каждого отката файл возвращён из резервной копии; финальный `pnpm check` выполнен уже на возвращённом коде.

## Критерии приёмки
- [x] `pnpm check` без ошибок; тестов до — 616 (1 красный из-за отчёта 0001), после — 629, все зелёные.
- [x] Файл `PlatformShopsPage.test.tsx` зелёный; все 8 прежних тестов проходят, утверждения не менялись (дописаны две проверки в тест не-администратора).
- [x] Новые тесты из п. 4 присутствуют; доказательство «падают без правки» — таблица выше (4 отката).
- [x] `git diff --stat` по `src`: только `PlatformShopsPage.tsx`, `CreateDemoDialog.tsx`, `PlatformShopsPage.test.tsx` (см. ниже).
- [x] Не затронуты `ShopsPage.tsx`, `AdminTopBar.tsx`, `AdminRoutes.tsx`, `mfa.ts`, `use-platform-admin.ts`, `functions-api.ts`, `supabase/`, миграции (подтверждено `git status --short`).
- [x] `pnpm check:tenant-names` проходит (в составе `pnpm check`, отдельная строка вывода выше).
- [x] Видимые тексты — русские, без кодов ошибок и команд (в пояснении диалога — «оператора платформы… на сервере», без `pnpm`).

## Не проверено и ограничения
- Визуальный вид (вёрстка пояснения рядом с кнопкой, `Alert` в диалоге) в браузере не смотрел — только тесты jsdom. Класс-обёртка `flex flex-wrap items-center gap-2` и `text-sm text-muted-foreground` взяты из соседних мест страницы.
- `pnpm check:edge-functions` не запускался (серверного кода нет).
- Выкатка на VPS не выполнялась (вне задачи).
- Историю браузера (что запись именно заменяется) проверяет только адрес в `MemoryRouter`; `replace: true` задан в вызове, тест на количество записей истории не писал.
- Поведение после MFA (возврат на `/admin/platform` без `?create=demo`) — принятое ограничение задачи, не менялось.

## Отклонения от задачи и принятые решения
- Отчёт 0001 (мой же файл) содержал литерал старого Supabase ref, из-за чего `scripts/lib/no-production-refs.test.ts` падал. Я заменил его в отчёте 0001 на ссылку на `CLAUDE.md` §2 п. 2 (остальной текст без изменений). Вердикт по 0001 это не затрагивает; говорю об этом явно, потому что файл уже был сдан.
- `useEffect` для `?create=demo` заменён на производное состояние из-за lint-правила проекта (`react-hooks/set-state-in-effect`).
- Для команд тестов использовал `pnpm test <файл>`. Замечание: `pnpm exec vitest run <файл>` в этой среде у меня падает во всех файлах с `vi.mock('../auth')` (`Cannot read properties of undefined (reading 'getSession')`, мок не применяется), а `pnpm test <файл>` и полный прогон проходят. Причину не выяснял (похоже на особенность запуска под Windows); код проекта этим не затронут. Это может сбивать того, кто будет перепроверять другой командой.
- Мелкая особенность: пока работают собственные повторы `list` (2 повтора), страница показывает спиннер и пояснение «Список магазинов загружается…»; текст про ошибку появляется после последней попытки. `retry` по заданию не менялся.

## Вопросы и блокеры к владельцу или управляющему
- Нет.

## Состояние рабочего дерева
`git status --short`:
```
 M CLAUDE.md
 M infra/scripts/ci-sync-src.sh
 M package.json
 M src/features/admin/components/CreateDemoDialog.tsx
 M src/features/admin/pages/PlatformShopsPage.test.tsx
 M src/features/admin/pages/PlatformShopsPage.tsx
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
```
`git diff --stat -- src`: `CreateDemoDialog.tsx` 15, `PlatformShopsPage.test.tsx` 172, `PlatformShopsPage.tsx` 49 (итого 3 файла, 224 вставки, 12 удалений) — к моменту записи отчёта. Остальные изменённые/неотслеживаемые файлы (`CLAUDE.md`, `package.json`, `infra/scripts/ci-sync-src.sh`, `agent-bridge/`, скрипты моста и т. д.) существовали до начала моей работы. Ничего не закоммичено и не отправлено; VPS в этой задаче не трогался.

## Предложение следующего шага
Задача 0003 из плана (кнопка «Создать DEMO-магазин» на «Мои магазины» только для администратора, ссылка `/admin/platform?create=demo`). Для неё `?create=demo` на странице платформы уже готов.
<!-- END -->
