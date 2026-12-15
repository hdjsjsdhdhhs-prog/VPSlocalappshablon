---
id: "0005"
title: VPS - выкатка актуального рабочего дерева (код 0002/0003)
created: 2026-12-02
owner_approval: standing
---

# Задача 0005: VPS — выкатка актуального рабочего дерева

`owner_approval: standing`. Основание — `agent-bridge/GOALS.md`, «Режим автономной работы», п. 1: «выкатить фронтенд и
Edge-функции (`infra/scripts/release.sh`, `deploy-functions.sh`; релиз собирается из рабочего дерева, коммит не нужен)»,
«сначала бэкап `infra/scripts/backup.sh`», «записать служебные файлы (`releases/`, `backup/`)». Больше ничего не разрешено.

## Цель
Цель 1, критерий 2 («выкатить актуальный релиз»): релиз на VPS (`GIT_COMMIT 3d72663`) отстаёт от HEAD; в рабочем дереве
лежат принятые правки 0002 и 0003 (кнопка «Создать DEMO-магазин» всегда видна администратору платформы, `?create=demo`,
кнопка на «Мои магазины», пояснение без шаблонов). Нужно, чтобы владелец, войдя учёткой из 0004, увидел именно их.

## Контекст
- Диагностика и факты о релизе: `agent-bridge/reports/0001-diagnose-no-create-demo-button.a1.md`.
- Учётка администратора заведена: `agent-bridge/reports/0004-vps-grant-platform-admin.a2.md` (в этой задаче её не трогать).
- Скрипт: `infra/scripts/release.sh` (проверки → сборка под домен VPS → загрузка → миграции → функции → статика → smoke);
  его описание — `infra/README.md`, раздел «Релиз». Запускается из Git Bash, из репозитория `VPSlocalappshablon`, переменные
  `VPS_HOST` и `VPS_KEY` (путь к ключу; содержимое ключа не читать) — реквизиты в `.claude/rules/vps-connection.local.md`.
  Скрипт требует `git remote origin` = репозиторий VPSlocalappshablon и ровно один remote.
- Миграции в этой выкатке **новых нет** (22/22 по манифесту); `apply-migrations.sh` внутри `release.sh` должен ничего не
  применить. Если он что-то собирается применять — остановись и опиши в отчёте.
- В рабочем дереве есть чужие правки владельца (`CLAUDE.md`, `infra/scripts/ci-sync-src.sh`, `package.json`) и неотслеживаемые файлы:
  они не мешают; `release.sh` собирает фронтенд и функции из дерева, `GIT_STATUS` релиза их зафиксирует.
- SSH: клиент только Git for Windows (`C:\Program Files\Git\usr\bin\ssh.exe`); проверку отпечатка хоста не отключать.

## Что сделать
0. **Чек-лист `CLAUDE.md` §3** — письменно все 10 пунктов в отчёте до первой записи.
1. Read-only перед выкаткой: текущий `supabase/www/current` → какой релиз; `docker compose -p vpslocalappshablon ps`;
   свободное место (`df -h /opt`); дата и результат последнего бэкапа (`backup/status.json` или `logs/backup.log`, без секретов);
   счётчики `shops`, `shop_memberships`, `platform_admins`, `auth.users` (read-only SQL).
2. Бэкап перед записью: `/opt/vpslocalappshablon/scripts/backup.sh` (или тот же скрипт из `infra/scripts/`, установленный на VPS),
   результат — в отчёт (без паролей restic).
3. Локально до выкатки: `pnpm check` зелёный; `pnpm check:migration-integrity` зелёный.
4. Выкатка: `release.sh` из Git Bash (допустим вариант `--skip-tests`, если `pnpm check` из п. 3 только что прошёл на том же
   дереве; решение и причину запиши). Сохрани id релиза.
5. Проверка после (read-only): `www/current` → новый релиз; `GIT_COMMIT` и `GIT_STATUS` релиза; в собранном бандле
   (`www/current/assets/*.js`, `grep -c`) есть новые строки интерфейса из 0002/0003 (возьми точные строки из диффа
   `src/features/admin/pages/PlatformShopsPage.tsx`, `ShopsPage.tsx`, `components/CreateDemoDialog.tsx`); `functions/platform-admin`
   на VPS идентична репозиторию (LF-хеш, как в 0001); контейнеры без перезапусков, кроме тех, что перезапускает `deploy-functions.sh`;
   `smoke.sh` из релиза — OK; счётчики из п. 1 не изменились.
6. **Инструкция владельцу для приёмки цели 1 (критерий 4 `GOALS.md`)** — короткая, по шагам, без секретов, для нетехнического
   человека; опирайся на п. «Инструкция владельцу» отчёта 0004 (a2) и на то, что реально видно в выкаченном интерфейсе
   (вход → `/admin/mfa` → кнопка «Создать DEMO-магазин» → тестовый DEMO → витрина → «Удалить DEMO»). Опиши, чего проверить не мог
   (вход с TOTP за владельца невозможен).
7. Сам DEMO-магазин на VPS не создавай (это приёмка владельца; создание вне этой задачи).

## Критерии приёмки
- [ ] 10 пунктов чек-листа до записи; бэкап выполнен до выкатки, результат в отчёте.
- [ ] `pnpm check` и `pnpm check:migration-integrity` зелёные (вывод в отчёте).
- [ ] `release.sh` завершился `RELEASE <id> DONE`; id релиза в отчёте; `www/current` указывает на него.
- [ ] В бандле на VPS найдены новые строки интерфейса из 0002/0003 (список строк и результат `grep -c`).
- [ ] Новых миграций не применено; счётчики до/после совпадают; `platform_admins` по-прежнему одна строка.
- [ ] Список выполненных команд (записывающие помечены), `git status --short` в конце (в репозитории только файл отчёта и
      возможные артефакты сборки в игнорируемых каталогах).
- [ ] Инструкция владельцу из п. 6.

## Границы
- Разрешено писать только: `releases/`, `www/` (через `deploy-frontend.sh`), `volumes/functions/` (через `deploy-functions.sh`),
  `backup/` (через `backup.sh`), `logs/`, перезапуск Edge-контейнера, который делает сам `deploy-functions.sh`.
- Нельзя: миграции вне манифеста, `docker compose down`, удаление томов/данных/`prune`, правки `.env`/Caddyfile/firewall/SSH,
  создание или удаление магазинов и учёток, правки кода (если выкатка вскрыла проблему в коде — опиши и остановись).
- Не трогать оригинал (`D:\neirotemki\miniappshablon`), hosted Supabase, чужих ботов; значения `.env` не печатать.
- `git add/commit/push` — нет.

## Проверки, которые нужно выполнить и показать в отчёте
- `pnpm check`, `pnpm check:migration-integrity`, вывод `release.sh`, read-only проверки из п. 5 (команды и результат).
- Если нет Deno 2.1.4 — `pnpm check:edge-functions` отметь «не проверено» (не пропускать молча).

## Отчёт
Файл `agent-bridge/reports/0005-vps-release-current-tree.a1.md` по `agent-bridge/templates/report.md`.
<!-- END -->
