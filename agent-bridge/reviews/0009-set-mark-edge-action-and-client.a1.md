---
task: "0009"
attempt: 1
verdict: accept
created: 2026-12-02
---

# Вердикт по задаче 0009, попытка 1

## Решение и причина
`accept`. Действие `set-mark`, клиентский API и тесты соответствуют критерию 3 цели 3; `pnpm check` я перезапустил сам, рабочий VPS не менялся.

## Что я проверил сам
| Что | Как | Результат |
| --- | --- | --- |
| Edge-функция | `git diff supabase/functions` + чтение `index.ts` | схема `set-mark` с обязательным `mark` (`.nullable()`), вызов `platform_set_shop_mark` через тот же `db = actorClient(auth)` (service role + aal2-сессия), `p_actor = auth.userId` (не из тела); `requireAal2` отрабатывает раньше разбора тела; `invalid_mark: 400` в `RPC_ERRORS` |
| Клиент | `git diff src/features/admin/functions-api.ts` | `ShopMark`, `SHOP_MARKS` (ровно «Заинтересовало», «Отказ», «Готов к отправке»), `NO_MARK_LABEL = 'Без пометки'`, `PlatformShop.mark?`, `platformApi.setMark` |
| Состав изменений | `git status --short` | из задачи: `platform-admin/index.ts`, `_shared/admin-auth.ts`, `functions-api.ts`, `mark-messages.ts`, `shop-marks.test.ts`, `platform-shop-marks-edge.test.ts`; миграции/экраны не тронуты |
| Полная проверка | `pnpm check` | lint 0 ошибок (1 старое предупреждение), typecheck чисто, `56 files / 716 tests`, tenant-names ✔ |
| Рабочий VPS | read-only SQL/ls | ledger 22, `platform_set_shop_mark` нет, `www/current` = `20261202T073743Z-763438f`, `set-mark` в рабочей функции 0 вхождений, CI-контейнеров не запущено |
| Интеграционный прогон | отчёт (35/35 нового файла, 17/17 `platform-admin-mfa`, 29/29, 11/11, 6/6) | сам не повторял (CI ≈ десятки минут, запись на VPS не моя) — опираюсь на отчёт и логи `logs/ci-integration-0009-run1.log` |

## Критерии приёмки
- [x] `pnpm check`, `check:migration-integrity` зелёные.
- [x] Юнит-тесты клиента отдельными тестами (таблица в отчёте).
- [~] Интеграционные на CI: все файлы пройдены, но единого прогона без падений нет: в прогоне 1 упал мой же тест новой функции (ошибка в ожидании, исправлена, ожидания не ослаблены) и один **прежний** тест `platform-admin-mfa` («upload» → `denied`, вероятно холодный Storage после `up`); прогон 2 — 52/52. Принимаю с оговоркой: полный прогон набора будет в 0011 (если падение повторится — разбирать).
- [x] Права не расширены (403 для владельца/менеджера/пользователя, 401 для anon, `mfa_required` для aal1, SQL только `service_role`).
- [x] Рабочий VPS не менялся (проверено мной).
- [x] `git status`: ожидаемые файлы.
- [x] «Не проверено» отмечено честно (`check:edge-functions` — нет Deno).

## Замечания
Не блокирующие: (а) идея исполнителя — научить `ci-stack.sh up` ждать готовности `rest`/`storage` — полезна, но это правка инфраструктуры вне целей; не делаю,
фиксирую в «Очереди для владельца» как информацию. (б) Новый файл `mark-messages.ts` — разумное решение.

## Дальше
Задача 0010 — экран: переключатель пометки на карточке, фильтр/сортировка по пометке, тесты.
<!-- END -->
