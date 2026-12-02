---
task: "0012"
attempt: 1
result: done
created: 2026-12-02
---

# Отчёт по задаче 0012, попытка 1

## Итог одной строкой
`infra/scripts/restore-test.sh` больше не ждёт ровно 22 записи в ledger: ожидаемое число считается по строкам манифеста самого свежего релиза на VPS (`$ROOT/releases/*/migrations.sha256`), добавлен тест-страж, `pnpm check` и `pnpm check:migration-integrity` зелёные; на VPS не заходил.

## Что сделано
- В `restore-test.sh` заменил `[ "$n" = 22 ] && ok "migration ledger: $n/22"` на вычисляемое значение: `MANIFEST` — последний по имени файл `$ROOT/releases/*/migrations.sha256` (id релиза начинается с UTC-метки, порядок имён = порядок времени; `functions-previous` манифеста не содержит и не мешает), `want` — число строк манифеста (`wc -l`, как в `apply-migrations.sh`). Если манифеста нет или число не положительное — проверка **падает** с понятным сообщением (`bad`), а не проходит молча. Сообщение теперь `migration ledger: $n/$want (manifest releases/<id>/migrations.sha256)`.
- Привёл в соответствие комментарий в заголовке скрипта (убрано «22 migrations»).
- Добавил `scripts/lib/restore-test.test.ts` (4 теста): ожидаемое число берётся из `releases/*/migrations.sha256`; нет сравнения ledger с числовым литералом (`"$n" = <число>`, `$n/<число>`); при отсутствии манифеста есть явный отказ; в комментариях заголовка нет «N migrations».
- Источник числа выбран по условию задачи: тот же манифест, который читает `apply-migrations.sh` (`$REL/migrations.sha256`; `release.sh` кладёт его в каждый релиз `/opt/vpslocalappshablon/releases/<id>/`). Значение 23 не зашивал.

## Что нашёл и что менял (п. 2 задачи)
- `infra/scripts/restore-canary.sh` — привязки к числу миграций нет (grep по `migration|ledger|22`: пусто), не менял.
- Остальной `infra/`: единственное другое вхождение — `infra/supabase/VERSIONS.md:40` («все 22 миграции… 22/22») — исторический факт, по условию не менял. Прочих привязок к числу миграций нет (`grep "22 миграц|22 migrat|22/22|из 22"` по `infra/` — только эти два места).

## Изменённые файлы
- `infra/scripts/restore-test.sh` — проверка ledger вычисляется из манифеста; комментарий в заголовке (+12/−2 строк).
- `scripts/lib/restore-test.test.ts` — новый тест-страж.
- `agent-bridge/reports/0012-restore-test-migration-count.a1.md` — этот отчёт.
Миграции, `infra/migrations.sha256`, `src/`, `supabase/`, `VERSIONS.md` не менялись.

## Проверки (только реально выполненные)
| Команда | Результат |
| --- | --- |
| `bash -n infra/scripts/restore-test.sh` (Git Bash) | без ошибок (`SYNTAX_OK_restore-test`) |
| `findstr /n "22" infra\scripts\restore-test.sh` | вхождений нет (код выхода 1) — жёсткого `22` в скрипте не осталось |
| `pnpm exec vitest run scripts/lib/restore-test.test.ts` | `Test Files 1 passed (1)`, `Tests 4 passed (4)` |
| Те же регулярки теста по версии скрипта из `HEAD` (`git show HEAD:infra/scripts/restore-test.sh`, `node -e`) | `literalCompare: true`, `literalOk: true`, `hasManifest: false`, `headerCount: true` — т. е. тест на прежней версии упал бы по всем четырём пунктам |
| Имитация логики в Git Bash на временном каталоге (фрагмент строк из самого скрипта, `sql`/`ok`/`bad` — заглушки; манифесты на 22, 23 и 22 строки + каталог `functions-previous`) | ledger 23 → `OK migration ledger: 23/23 (manifest releases/20261202T111248Z-bbb/…)`; ledger 22 → `FAIL … has 22 rows, … lists 23`; нет манифеста → `FAIL no release manifest…` без аварийного выхода скрипта; взят самый свежий манифест, `functions-previous` проигнорирован. Временные файлы удалены |
| `pnpm check` (lint → typecheck → test → check:tenant-names) | lint `0 errors, 1 warning` (прежнее предупреждение React Compiler в форме), typecheck чисто, `Test Files 57 passed (57)`, `Tests 777 passed (777)` (было 56 / 773: +1 файл, +4 теста), `check:tenant-names ✔` |
| `pnpm check:migration-integrity` | `all 23 reviewed migration file(s) … match the approved SHA-256` |
| `git status --short`, `git diff --stat` | см. ниже |

## Критерии приёмки
- [x] В `restore-test.sh` нет жёсткого `22` как ожидаемого числа; значение вычисляется из манифеста (`findstr "22"` по скрипту — пусто).
- [x] `bash -n` для изменённого скрипта без ошибок (`restore-canary.sh` не менялся).
- [x] `pnpm check` и `pnpm check:migration-integrity` зелёные; тесты не удалялись и не ослаблялись.
- [x] Изменены только `restore-test.sh`, новый тест и отчёт; остальные ` M`/`??` в `git status` — прежние правки владельца и предыдущих задач (миграции, манифест, `src/`, `supabase/` в этой задаче не менялись; `git diff --stat` по `restore-test.sh`: 12 строк).
- [x] Скрипт на VPS не запускался, репетиция восстановления не выполнялась; ответ про копию на VPS — ниже.

## Установленная на VPS копия (для вашего учёта)
`release.sh` **не** обновляет `restore-test.sh` на VPS. Он копирует все `infra/scripts/*.sh` в `/opt/vpslocalappshablon/incoming/` (строка с `rscp infra/scripts/*.sh`), но командой `install -m 700` ставит в `scripts/` только `apply-migrations.sh`, `deploy-functions.sh`, `deploy-frontend.sh`, `backup.sh`, `vault-key-backup.sh`, `status.sh`, `smoke.sh`. Значит, после этой задачи свежая версия `restore-test.sh` будет лежать в `incoming/` после ближайшего `release.sh` (или `ci-sync-src.sh`, который тоже кладёт `infra/scripts/*.sh` в `incoming/`), но в `scripts/` не окажется; как именно владелец запускает репетицию (из `incoming/`, из `scripts/` или с копией) — по коду репозитория не видно. Решение о доставке (добавить файл в `install` или копировать вручную) — отдельная задача управляющего; я её не делаю (правка `release.sh` вне scope, и это запись на VPS).

## Не проверено и ограничения
- Сам `restore-test.sh run` на VPS не запускался (по условию), проверка end-to-end не выполнялась; логику числа проверил только имитацией выше и `bash -n`.
- Допущение: восстановленный ledger должен совпасть с манифестом **самого свежего** релиза в `releases/`. Если на VPS загружен релиз с новой миграцией, которая ещё не применена (выкатка оборвалась до `apply-migrations.sh`), репетиция честно покажет расхождение (`has N rows, manifest lists N+1`). Это сознательное поведение: проверка сообщает о рассинхроне, а не подгоняется под ledger.
- Бэкап `latest` + WAL-архив воспроизводят состояние на конец архива, поэтому ledger совпадает с живой БД; если в момент репетиции миграция применяется прямо сейчас, возможна кратковременная разница — повторить репетицию.
- `pnpm check:edge-functions` не запускался (нужен Deno 2.1.4, его на машине нет; задачи не касается).

## Отклонения от задачи и принятые решения
- Выбран вычисляемый вариант (предпочтительный в задаче), а не значение 23 с тестом на равенство манифесту.
- Тест — статический (читает скрипт как текст, по образцу `ci-stack.test.ts`/`ci-watchdog.test.ts`); исполнять bash-часть в тесте не стал, чтобы он не зависел от наличия bash на машине.

## Вопросы и блокеры к владельцу или управляющему
- Блокеров нет. Вопрос к управляющему (не блокирует): нужна ли отдельная задача, чтобы `release.sh` устанавливал `restore-test.sh`/`restore-canary.sh` в `/opt/vpslocalappshablon/scripts/` (см. раздел про копию на VPS).

## Состояние рабочего дерева
`git status --short`:
```
 M CLAUDE.md
 M infra/migrations.sha256
 M infra/scripts/ci-sync-src.sh
 M infra/scripts/restore-test.sh
 M package.json
 M scripts/lib/migration-integrity-manifest.ts
 M scripts/lib/migration-integrity.test.ts
 M scripts/lib/migration-plan.test.ts
 M scripts/lib/migration-plan.ts
 M src/features/admin/components/CreateDemoDialog.tsx
 M src/features/admin/functions-api.ts
 M src/features/admin/pages/PlatformShopsPage.test.tsx
 M src/features/admin/pages/PlatformShopsPage.tsx
 M src/features/admin/pages/ShopsPage.tsx
 M supabase/functions/_shared/admin-auth.ts
 M supabase/functions/platform-admin/index.ts
 M tests/integration/function-privileges.test.ts
 M tests/integration/security/platform-admin-mfa.test.ts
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
?? scripts/lib/restore-test.test.ts
?? src/features/admin/mark-messages.ts
?? src/features/admin/platform-shops-view.test.ts
?? src/features/admin/platform-shops-view.ts
?? src/features/admin/shop-marks.test.ts
?? supabase/migrations/20261202090000_platform_shop_marks.sql
?? tests/integration/security/platform-shop-marks-edge.test.ts
?? tests/integration/security/platform-shop-marks.test.ts
```
Новое в этой задаче: ` M infra/scripts/restore-test.sh`, `?? scripts/lib/restore-test.test.ts`, этот отчёт (внутри `agent-bridge/`). Остальное — прежние правки. Ничего не закоммичено и не отправлено.

## Предложение следующего шага
(решает управляющий) Если все цели из `GOALS.md` закрыты — итог и `DONE`. Опционально: отдельная задача на доставку `restore-test.sh`/`restore-canary.sh` в `scripts/` на VPS и на реальную репетицию восстановления (запись на VPS, потребует согласия по `GOALS.md`).
<!-- END -->
