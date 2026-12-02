---
task: "0008"
attempt: 1
verdict: accept
created: 2026-12-02
---

# Вердикт по задаче 0008, попытка 1

## Решение и причина
`accept`. Миграция, манифест и 29 интеграционных тестов приватности/каскада готовы и подтверждены; рабочая БД не тронута.
Находка исполнителя (каскада FK недостаточно, нужна правка `shop_delete_begin`) **признаю верной** — решение №4 в моей задаче
было ошибочным. Единственное незелёное место — таймаут чужого теста `variants-and-seed`, он не связан с миграцией (см. ниже).

## Что я проверил сам
| Что | Как | Результат |
| --- | --- | --- |
| Миграция | чтение `20261202090000_platform_shop_marks.sql` | таблица (PK/FK cascade/check/`set_by` set null), RLS без политик, `revoke`; `platform_set_shop_mark` (assert_platform_admin первым, `invalid_mark`, `shop_not_found` с `for key share`, delete при `null`, upsert); `platform_list_shops` = определение `20261102090200` + `mark`; права `service_role` |
| `shop_delete_begin` | сравнение с версией 4B (`20261113090000`, строки 1444–1497) | отличие ровно одна строка `delete from private.platform_shop_marks …` |
| Гонка «пометка на магазин в `deleting`» | чтение `platform_demo_delete_finalize` | `finalize` удаляет строку `shops` (каскад убирает пометку) до `shop_leftover_rows` — зависания нет |
| Правки прежних тестов | `git diff` двух интеграционных тестов | добавлено по одной записи для новой функции (allowlist и `actorCalls`), ничего не ослаблено |
| Манифест | `pnpm check:migration-integrity`, `pnpm vps:migration-manifest --check` | `all 23 … match`, `matches 23 reviewed migration(s)` |
| Полная проверка | `pnpm check` | lint 0 ошибок, typecheck чисто, `55 files / 694 tests`, tenant-names ✔ |
| Рабочая БД | SQL read-only | `to_regclass('private.platform_shop_marks')` и `to_regprocedure(platform_set_shop_mark)` — NULL; ledger 22; users 10, `platform_admins` 1, shops 3, memberships 4 |
| CI-стек | `docker ps` | 0 контейнеров `-ci-` (остановлен), рабочие 10 `Up` |
| Тесты | названия тестов `platform-shop-marks.test.ts` | покрыты set/change/clear, ключи списка, REST/RPC-отказы по ролям, mfa_required, invalid_mark/shop_not_found, каскад DEMO и live, «не влияет на магазин» |
| Интеграционный прогон | отчёт: `platform-shop-marks` 29/29, `shop-deletion` 19, `demo-deletion` 14, `function-privileges` 11, `platform-admin-mfa` 17 | **не перезапускал сам** (CI-прогон ≈ 20 мин, писать на VPS я не вправе) — опираюсь на отчёт и логи `logs/ci-integration-0008-*.log` |

## Критерии приёмки
- [x] `pnpm check`, `check:migration-integrity`, `vps:migration-manifest --check` зелёные.
- [x] Состав миграции — как в задаче **плюс** осознанная шестая часть (`shop_delete_begin`), обоснованная находкой.
- [~] Прежний набор на CI: 29 файлов зелёные, `variants-and-seed` падает по лимиту 60 с (68,8 с при увеличенном лимите зелёный, 5/5), хотя ночью 37–46 с. Этот тест запускает `tenant:seed` ×6 и не обращается к объектам миграции; хост медленнее. Принимаю как хрупкость CI, не дефект кода (запишу в «Очередь для владельца» как информацию). Правок теста не требую.
- [x] Приватность: владелец, менеджер, anon, не-администратор, REST и RPC — покрыто.
- [x] Рабочая БД не менялась (проверено мной).
- [x] `git status`: ожидаемый набор файлов.

## Замечания
Не блокирующие. (а) Для 0009 исполнитель верно отметил: в `supabase/functions/_shared/admin-auth.ts` (`RPC_ERRORS`) нет
`invalid_mark` — учту в задаче. (б) `src/lib/database.types.ts` не регенерируется — не нужно.

## Дальше
Задача 0009 — Edge-действие `set-mark`, клиентский `platformApi.setMark`, тип `mark` в `PlatformShop`, тесты.
<!-- END -->
