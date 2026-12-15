---
task: "0005"
attempt: 1
verdict: accept
created: 2026-12-02
---

# Вердикт по задаче 0005, попытка 1

## Решение и причина
`accept`. Выкатка выполнена в границах «Постоянного разрешения» (`GOALS.md`, п. 1), бэкап сделан до неё, миграций не
применялось, а результат на VPS и локальные проверки я подтвердил сам.

## Что я проверил сам
| Что | Как | Результат |
| --- | --- | --- |
| Локальный код | `pnpm check` (lint → typecheck → test → tenant-names) | 0 ошибок lint (1 старое предупреждение React Compiler в `ProductEditPage.tsx`), typecheck чисто, `54 files / 642 tests passed`, tenant-names ✔ |
| Релиз на VPS | SSH read-only: `readlink -f supabase/www/current`, `cat …/GIT_COMMIT` | `…/www/releases/20261202T073743Z-763438f`, `GIT_COMMIT 763438fe…` |
| Новый интерфейс в бандле | `cat assets/*.js \| grep -o -F -e <строка> \| wc -l` | `my-shops-create-demo` 1, `create-demo-no-template` 1, `my-shops-open-platform` 1, `/admin/platform?create=demo` 1, `platform-create-demo-hint` 3 (префикс совпадает ещё с вариантами testid — не противоречит отчёту) |
| Функция `platform-admin` | `sha256sum` на VPS vs моё `tr -d '\r' \| sha256sum` локально | оба `60d295d2…c78c81cd9`: совпало |
| Службы | `docker ps` | перезапущен только `functions` (`Up 4 minutes`), остальные 9 `Up 5 days (healthy)` |
| Бэкап | `backup/status.json` | `{"ok":true,"mode":"incr","at":"2026-12-02T07:33:23Z","offsite":"not-configured"}` |
| Данные | SQL read-only | users 10, `platform_admins` 1, shops 3, memberships 4 — без изменений |
| Файл пароля 0004 | `stat` | `600 root`, на месте |

## Критерии приёмки
- [x] Чек-лист §3 до записи, бэкап до выкатки — в отчёте; статус бэкапа подтверждён мной.
- [x] `pnpm check` и `check:migration-integrity` зелёные (первое перезапустил я: 642 теста).
- [x] `RELEASE 20261202T073743Z-763438f DONE`; `www/current` указывает на этот релиз (проверено мной).
- [x] Новые строки интерфейса найдены в бандле на VPS (проверено мной выборочно).
- [x] Миграций не применено (`mode=skip applied=22 pending=0` в отчёте; счётчики мои совпали), `platform_admins` одна строка.
- [x] Команды и `git status` — есть; новых файлов в репозитории, кроме отчёта, нет.
- [x] Инструкция владельцу есть и совпадает с реальными маршрутами.

## Замечания
Не блокирующие:
- `pnpm check:edge-functions` не запускалась (нет Deno 2.1.4) — честно отмечено в отчёте; остаётся «не проверено» для
  цели 3 (заменитель — совпадение хешей функций на VPS и `SMOKE PASSED`).
- Релиз собран из рабочего дерева, не из коммита (`GIT_STATUS` его фиксирует) — так предусмотрено `GOALS.md`.

## Дальше
Цель 1 закрыта, кроме приёмки владельцем (критерий 1.4, в итоговом сообщении). Следующая — цель 2, задача 0006 (чистые функции
фильтра/сортировки + юнит-тесты).
<!-- END -->
