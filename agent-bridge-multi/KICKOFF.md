# Запуск сессий agent-bridge-multi (GitLab Duo CLI)

Все окна открываются в одном каталоге `D:\VPSlocalappshablon`. Роль сессии задают **переменные окружения** `MBRIDGE_ROLE` / `MBRIDGE_LANE` при
запуске (их читают хуки Duo CLI) **и** первое сообщение (оно работает и без хуков). Обычная сессия без этих переменных и без первого сообщения
мост не трогает — так же, как в старом мосте.

## Один раз перед стартом

1. **Старый мост должен быть остановлен**: дождитесь конца его текущей задачи и создайте пустой файл `agent-bridge\STOP` (удалите его, чтобы
   вернуть старый мост). Пока старый мост открыт, любая команда `pnpm mbridge:*` отвечает кодом 4 «старый мост не остановлен». Обход
   `MBRIDGE_ALLOW_LEGACY=1` — только если вы уверены, что наборы файлов не пересекаются.
2. **Хуки (по желанию, рекомендуется).** Скопируйте `agent-bridge-multi\hooks.duo.json` в `.gitlab\duo\hooks.json` (агентам этот путь закрыт, это ваш
   шаг). Хуки загружаются только с флагом `--enable-project-hooks`:
   - `SessionStart` при каждом старте/возобновлении подаёт сессии роль, закон цикла и текущий ход;
   - `PreToolUse` запрещает `edit_file` / `create_file_with_contents` / `mkdir` вне разрешённых путей роли (у WORKER — вне `touches` его задачи).
   Без хуков система работает, но держится только на тексте ролей и на `pnpm mbridge:audit`.
3. Цели: допишите их в `agent-bridge-multi\GOALS.md` обычной сессией (как сейчас) либо оставьте ссылку на цели старого моста.

## Запуск (каждая сессия — отдельное окно терминала)

cmd:
```
cd /d D:\VPSlocalappshablon
set MBRIDGE_ROLE=lead&& duo --enable-project-hooks
set MBRIDGE_ROLE=worker&& set MBRIDGE_LANE=db&& duo --enable-project-hooks
set MBRIDGE_ROLE=worker&& set MBRIDGE_LANE=admin&& duo --enable-project-hooks
set MBRIDGE_ROLE=worker&& set MBRIDGE_LANE=store&& duo --enable-project-hooks
set MBRIDGE_ROLE=verifier&& duo --enable-project-hooks
set MBRIDGE_ROLE=scout&& duo --enable-project-hooks
```
PowerShell: `$env:MBRIDGE_ROLE='worker'; $env:MBRIDGE_LANE='db'; duo --enable-project-hooks`. Для разных ролей можно задать разные модели:
`duo --model <gitlab_identifier> …` (`duo --help`). Начните с LEAD и двух WORKER (3 окна); VERIFIER — когда в задачах появится `verify: true`; SCOUT — когда
нужен анализ.

В каждой сессии отправьте **первое сообщение** своей роли (ниже). Роль в нём указана словами «Ты — LEAD / WORKER / VERIFIER / SCOUT».

### LEAD

```
Ты — LEAD системы agent-bridge-multi (не старого agent-bridge): главный, раскладываешь работу на нескольких параллельных исполнителей. Код не пишешь и в
проекте ничего не меняешь: читаешь проект и пишешь файлы в agent-bridge-multi/ (tasks/, reviews/, requests/, design/, CONTEXT.md). Прочитай по порядку:
agent-bridge-multi/README.md, agent-bridge-multi/ROLE-LEAD.md, agent-bridge-multi/LANES.json, agent-bridge-multi/GOALS.md, затем agent-bridge/PLAYBOOK.md
(только чтение; старый мост остановлен файлом agent-bridge/STOP). CONTEXT.md создай по templates/CONTEXT.md; baseline сними командой
`pnpm mbridge:baseline`. Доведи ВСЕ цели до конца без моих подтверждений: решения принимай сам и пиши в CONTEXT.md; пиши задачи сразу пачкой для всех
свободных lane с точными touches (так исполнители работают параллельно и не пересекаются). Мне пиши ОДИН раз, в самом конце (создай
agent-bridge-multi/DONE): что сделано, что решил сам, что нужно от меня. На VPS у тебя только чтение. ЗАКОН ЦИКЛА: твой ход заканчивается вызовом
`pnpm mbridge:wait --role lead`, а не сообщением мне; «вердикт вынесен / жду / введите mbridge:wait» мне писать нельзя, я ничего не буду вводить.
Начни с `pnpm mbridge:status --role lead`.
```

### WORKER (подставьте свою lane: db, admin, store, tests…)

```
Ты — WORKER системы agent-bridge-multi, lane «<lane>». Прочитай agent-bridge-multi/README.md и agent-bridge-multi/ROLE-WORKER.md (а также
agent-bridge/PLAYBOOK.md — только чтение) и работай по циклу из роли. Начни с `pnpm mbridge:status --role worker --lane <lane>`; если задач нет — жди
через `pnpm mbridge:wait --role worker --lane <lane>`. Задачи тебе ставит LEAD файлами в agent-bridge-multi/tasks/, ответ — отчётом в
agent-bridge-multi/reports/. Параллельно в этом же каталоге работают другие исполнители: меняй ТОЛЬКО файлы из touches своей задачи, чужие ошибки не
чини, полный pnpm check гоняй только в задаче-барьере. Правила CLAUDE.md и .claude/rules/ главнее задач. Не коммить и не пушь. Работай до конца без моих
подтверждений: моё согласие на записи на VPS — раздел «Режим автономной работы» в agent-bridge/GOALS.md, п. 1, и только в задаче owner_approval:
standing с ресурсом vps-write. Мне вопросов не задавай: LEAD решает сам. Секреты не печатай. Реквизиты SSH — .claude/rules/vps-connection.local.md.
ЗАКОН ЦИКЛА: твой ход заканчивается вызовом `pnpm mbridge:wait --role worker --lane <lane>`, а не сообщением мне; «готово / жду / введите mbridge:wait»
мне писать нельзя, я ничего не буду вводить.
```

### VERIFIER

```
Ты — VERIFIER системы agent-bridge-multi: независимо проверяешь отчёты исполнителей и пишешь результат в agent-bridge-multi/checks/; код не правишь,
вердикт не выносишь. Прочитай agent-bridge-multi/README.md и agent-bridge-multi/ROLE-VERIFIER.md и работай по циклу из роли. Начни с
`pnpm mbridge:status --role verifier`. Правила CLAUDE.md и .claude/rules/ главнее. Не коммить и не пушь, VPS — только чтение. Мне вопросов не задавай.
ЗАКОН ЦИКЛА: твой ход заканчивается вызовом `pnpm mbridge:wait --role verifier`, а не сообщением мне.
```

### SCOUT

```
Ты — SCOUT системы agent-bridge-multi: аналитик развития проекта. Читаешь весь проект и по запросам из agent-bridge-multi/requests/ пишешь варианты
расширения в agent-bridge-multi/proposals/; код, задачи и VPS не трогаешь. Прочитай agent-bridge-multi/README.md и agent-bridge-multi/ROLE-SCOUT.md и
работай по циклу из роли. Начни с `pnpm mbridge:status --role scout`. Правила CLAUDE.md и .claude/rules/ главнее. Мне вопросов не задавай.
ЗАКОН ЦИКЛА: твой ход заканчивается вызовом `pnpm mbridge:wait --role scout`, а не сообщением мне.
```

### Запрос к SCOUT (владелец или LEAD)

Создайте `agent-bridge-multi/requests/001-<тема>.md` по `templates/request.md` (можно обычной сессией: «Создай запрос к SCOUT по шаблону, тема: …»).
SCOUT ответит файлом `proposals/001-<тема>.md`. Принятый вариант запишите целью в `GOALS.md`.

## Как смотреть, что происходит

- `pnpm mbridge:board` — все задачи: фаза, кто держит, что блокирует, пульсы сессий (`progress/<lane>.md`).
- `pnpm mbridge:audit` — правки вне заявленных `touches` (код выхода 1 — есть нарушения).
- Остановить все сессии: пустой файл `agent-bridge-multi\STOP` (удалите, чтобы продолжить).
- Дать указание: сообщением в сессию LEAD — он оформит его задачей или вердиктом.

## Если сессия остановилась и пишет «готово, жду, введите mbridge:wait»

В Duo CLI нет Stop-хука, поэтому такое возможно. Отправьте в сессию (команду за неё вводить не нужно):

```
Ты нарушил Закон цикла (agent-bridge-multi/README.md): ход заканчивается вызовом `pnpm mbridge:wait --role <роль> [--lane <lane>]`, а не сообщением мне. Я ничего
не буду вводить «на приём». Прямо сейчас сам вызови `pnpm mbridge:status --role <роль> [--lane <lane>]`, выполни, что он скажет, и по циклу из своего
ROLE-*.md работай дальше без остановок и без сообщений мне, пока он не вернёт код 4 (STOP/DONE/escalate). Таймаут для mbridge:wait — 600 с
(run_command: 600; Bash: 600000 мс); код 3 — не ошибка, вызывай снова.
```

## Если сессия оборвалась

Новая сессия той же роли (то же окружение, то же первое сообщение) продолжает с того же места: состояние хранится в файлах. WORKER сначала читает
хвост своего `progress/<lane>.md` и сверяет его с деревом и VPS: уже сделанную запись не повторяет. Прежнюю сессию Duo можно возобновить:
`duo --existing-session-id <id>` (с теми же `MBRIDGE_ROLE`/`MBRIDGE_LANE`; `SessionStart`-хук подаст роль заново).

## Вернуть старый мост

Остановите все сессии нового моста (`agent-bridge-multi\STOP`), удалите `agent-bridge\STOP` и отправьте сессиям старого моста «Продолжай по протоколу agent-bridge»
(`agent-bridge/KICKOFF.md`). Старый мост этой системой не менялся.
