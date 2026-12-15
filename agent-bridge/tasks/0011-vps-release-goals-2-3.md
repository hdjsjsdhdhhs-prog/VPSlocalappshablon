---
id: "0011"
title: VPS - выкатка целей 2 и 3 (миграция пометок, функция platform-admin, фронтенд)
created: 2026-12-02
owner_approval: standing
---

# Задача 0011: VPS — выкатка целей 2 и 3

`owner_approval: standing`. Основание — `agent-bridge/GOALS.md`, «Режим автономной работы», п. 1. Из списка здесь разрешено **только**:
- «применить новые миграции (`infra/scripts/apply-migrations.sh`, сначала бэкап `infra/scripts/backup.sh`)» — одна миграция `20261202090000_platform_shop_marks.sql`;
- «выкатить фронтенд и Edge-функции (`infra/scripts/release.sh`, `deploy-functions.sh`; релиз собирается из рабочего дерева, коммит не нужен)»;
- «записать собственные служебные файлы проекта (`releases/`, `backup/`)» и служебные файлы CI (`ci-src/`, `incoming/`, `logs/`) для предварительного CI-прогона.

Больше ничего не разрешено (в том числе перезапуск сервисов вне того, что делает сам `deploy-functions.sh`, и любые правки данных вручную).

## Цель
Цель 2 (фильтр/сортировка по типу, только клиент) и цель 3 (личные пометки: миграция + `set-mark` + экран) приняты в коде (0006–0010) и ещё не на рабочем VPS.
Нужно, чтобы владелец на `https://app.144-31-234-199.sslip.io/admin/platform` увидел фильтр и сортировку по типу и пометке, переключатель пометки на карточках,
а пометки были приватными и работали на рабочей БД. Закрывает критерии цели 3: 7 («выкатка отдельной задачей») и проверяемую на VPS часть 2, 4, 5.

## Контекст
- Принято: SQL — `agent-bridge/reports/0008-shop-marks-migration.a1.md` (+ вердикт `reviews/0008-…a1.md`): миграция `supabase/migrations/20261202090000_platform_shop_marks.sql`
  создаёт `private.platform_shop_marks`, `platform_set_shop_mark`, пересоздаёт `platform_list_shops` (поле `mark`) и **одной строкой правит `private.shop_delete_begin`**
  (удаление пометки вместе с магазином); манифест 23 файла (`infra/migrations.sha256`).
- Edge-функция `set-mark` и клиент — `reports/0009-…a1.md`; экран — `reports/0010-shop-marks-screen.a1.md`. Фронтенд собирается из рабочего дерева.
- Предыдущая выкатка как образец: `agent-bridge/tasks/0005-vps-release-current-tree.md`, `reports/0005-vps-release-current-tree.a1.md` (релиз `20261202T073743Z-763438f`,
  `www/current`, чек-лист §3, бэкап, проверки до/после). Текущее состояние VPS по моим read-only проверкам: ledger миграций 22, таблицы пометок нет.
  Не принимай это на веру — перепроверь в п. 1.
- Скрипт `infra/scripts/release.sh` запускается из Git Bash, из репозитория, с `VPS_HOST`, `VPS_KEY` (путь к ключу, содержимое не читать), `VPS_KNOWN_HOSTS` — реквизиты в
  `.claude/rules/vps-connection.local.md` (локальный файл). Он сам применяет миграции (`apply-migrations.sh`), раскатывает функции и статику и запускает smoke.
- В 0008/0009 интеграционные тесты гонялись на отдельном CI-стеке (`/opt/vpslocalappshablon/ci-stack`, compose project `vpslocalappshablon-ci`; запуск —
  `infra/scripts/ci-sync-src.sh`, `ci-stack.sh up|test|stop`), рабочая БД не затрагивалась. В 0009 прежний тест `platform-admin-mfa` («upload») один раз упал, вероятно из-за
  холодного Storage сразу после `up`; прогон 2 был зелёным. Отдельно: `variants-and-seed` в 0008 упал по лимиту 60 с (зелёный при `--testTimeout=180000`); это хрупкость CI, не связана с миграцией.
- Рабочее дерево содержит чужие правки владельца и неотслеживаемые файлы — они не мешают; `release.sh` их зафиксирует в `GIT_STATUS` релиза.

## Что сделать
0. **Чек-лист `CLAUDE.md` §3** — письменно все 10 пунктов в отчёте до первой записи на VPS.
1. Read-only до записей (команды и результат в отчёт): `www/current` → релиз; `docker compose -p vpslocalappshablon ps` (10 контейнеров healthy); `df -h /opt`; последний бэкап
   (`backup/status.json`/`logs/backup.log`, без секретов); счётчики `shops`, `shop_memberships`, `platform_admins`, `auth.users`; ledger миграций (ожидается 22); `to_regclass('private.platform_shop_marks')`
   (ожидается пусто); существует ли `private.platform_set_shop_mark` (ожидается нет). Если картина другая — остановись и опиши.
2. Локально: `pnpm check`, `pnpm check:migration-integrity` зелёные (в отчёт).
3. **Предварительный CI-прогон** на CI-стеке (не на рабочей БД): `ci-sync-src.sh` → `ci-stack.sh up` → `ci-stack.sh test` для файлов, затрагивающих миграцию:
   `tests/integration/security/platform-shop-marks.test.ts`, `…/platform-shop-marks-edge.test.ts`, `…/shop-deletion.test.ts`, `…/demo-deletion.test.ts`, `…/platform-admin-mfa.test.ts`,
   `tests/integration/platform-admin.test.ts`, `tests/integration/function-privileges.test.ts`; затем `ci-stack.sh stop`. Если `platform-admin-mfa` («upload») снова упал сразу после `up` —
   подожди готовности Storage и повтори этот файл один раз, оба результата в отчёт. Любое **другое** падение — остановись, рабочую БД не трогай, опиши.
   Без `reset`, `down`, `-v`, `prune`; рабочие контейнеры не трогать.
4. Бэкап перед записью: `backup.sh` на VPS (результат без паролей restic — в отчёт); убедись, что бэкап завершился `ok` до п. 5.
5. Выкатка: `release.sh` из Git Bash. `--skip-tests` допустим, если п. 2 только что прошёл на том же дереве (решение и причину запиши). Сохрани id релиза. Если `apply-migrations.sh`
   собирается применить **не** ровно одну миграцию `20261202090000_platform_shop_marks.sql` — остановись и опиши.
6. Проверка после (read-only, команды и результат в отчёт):
   - `www/current` → новый релиз; `GIT_COMMIT`, `GIT_STATUS`; `smoke.sh` — OK; 10 контейнеров healthy, без лишних перезапусков;
   - ledger = 23, последняя запись — `20261202090000_platform_shop_marks`; таблица `private.platform_shop_marks` существует, **0 строк** (пометок ещё никто не ставил), RLS включена,
     `has_table_privilege` для `anon`, `authenticated` на таблицу — `false`; `platform_set_shop_mark` и `platform_list_shops` на месте, у `anon`/`authenticated` нет `EXECUTE` на `platform_set_shop_mark`;
   - `platform_list_shops` возвращает поле `mark` (проверь вызовом **read-only** с `PGOPTIONS='-c default_transaction_read_only=on'` от имени, при котором функция допускается; если без актёра
     функцию вызвать нельзя — проверь по определению `pg_get_functiondef` и скажи, что вызов не выполнен);
   - в бандле `www/current/assets/*.js` (`grep -c`) есть строки: «Заинтересовало», «Готов к отправке», «Без пометки», «По пометке», `platform-mark`, а также «Опубликованные», «Черновики», «Показано», «Показать все»
     (точные строки возьми из `PlatformShopsPage.tsx`/`platform-shops-view.ts`);
   - `functions/platform-admin` на VPS идентична репозиторию (LF-хеш, как в 0001/0005), в ней есть `set-mark`; остальные функции без изменений;
   - счётчики из п. 1 не изменились (`shops`, `shop_memberships`, `platform_admins`, `auth.users`).
7. Приватность на рабочей БД — только read-only по определениям, **без пометок и без вызова `set-mark`** (ставить пометку на рабочих магазинах не нужно: это приёмка владельца).
8. **Инструкция владельцу для приёмки цели 3 (и цели 2)** — короткая, пошаговая, без секретов, для нетехнического человека: вход → `/admin/platform` → фильтр «Тип» и «Пометка», сортировки,
   переключатель на карточке, обновление без перезагрузки, пометка видна только администратору платформы (как проверить: открыть «Мои магазины» владельцем — пометок нет). Укажи, чего проверить
   не мог (вход с TOTP за владельца, внешний вид в браузере).

## Критерии приёмки
- [ ] 10 пунктов чек-листа до записи; бэкап `ok` до выкатки (вывод в отчёте).
- [ ] `pnpm check`, `pnpm check:migration-integrity` зелёные; предварительный CI-прогон п. 3 — все файлы зелёные (повтор `platform-admin-mfa` оговорён выше), результат по каждому файлу в отчёте.
- [ ] `release.sh` завершился `RELEASE <id> DONE`; применена ровно одна миграция; ledger 22 → 23; `www/current` → новый релиз.
- [ ] Таблица пометок есть, пуста, права закрыты (проверки п. 6), `platform_list_shops` с `mark`, `set-mark` в функции на VPS, строки интерфейса в бандле (список строк и `grep -c`).
- [ ] Счётчики до/после совпадают; `platform_admins` по-прежнему 1; пометок и новых магазинов/учёток не создавалось.
- [ ] Список выполненных команд (записывающие помечены); `git status --short` в конце (в репозитории только файл отчёта и артефакты сборки в игнорируемых каталогах).
- [ ] Инструкция владельцу из п. 8; что не проверено — перечислено.

## Границы
- Писать можно только: `releases/`, `www/` (через `deploy-frontend.sh`), `volumes/functions/` (через `deploy-functions.sh`), `backup/` (через `backup.sh`), `logs/`, `ci-src/`, `incoming/`,
  БД — только одной миграцией через `apply-migrations.sh`; перезапуск Edge-контейнера, который делает сам `deploy-functions.sh`.
- Нельзя: другие миграции, ручной SQL с записью, `docker compose down`, `-v`, `prune`, `reset.sh`, правки `.env`/Caddyfile/firewall/SSH, создание или удаление магазинов, учёток и пометок, правки кода
  (если выкатка вскрыла проблему в коде — опиши и остановись), оригинал `D:\neirotemki\miniappshablon`, hosted Supabase и чужие боты; значения `.env` не печатать.
- Если миграция или функция после выкатки ведёт себя не так и нужен откат — **сам откат не делай**: опиши состояние, что есть бэкап, и закрой отчёт `result: blocked`.
- `git add/commit/push` — нет. `CLAUDE.md` и `.claude/rules/` главнее задачи.

## Проверки, которые нужно выполнить и показать в отчёте
- Выводы `pnpm check`, `pnpm check:migration-integrity`, CI-прогона, `backup.sh`, `release.sh`, все read-only проверки до/после (команда и результат).
- Если нет Deno 2.1.4 — `pnpm check:edge-functions` отметь «не проверено» (не пропускать молча).

## Отчёт
Файл `agent-bridge/reports/0011-vps-release-goals-2-3.a1.md` по `agent-bridge/templates/report.md`.
<!-- END -->
