---
task: "0023"
attempt: 1
result: done
created: 2026-12-03
---

# Отчёт по задаче 0023, попытка 1

## Итог одной строкой
`prepareImage` больше не обращается к внешнему CDN: скрипт воркера сжатия отдаётся с адреса самого приложения (способ 1), сценарий харнесса реально прогоняет сжатие в Chromium и падает при любом запросе к чужому origin или при отсутствии запроса скрипта воркера.

## Что сделано
- `src/features/admin/media.ts`: `libURL` берётся из `import … 'browser-image-compression/dist/browser-image-compression.js?url'` и делается абсолютным (`new URL(…, location.href).href`). Опции сжатия вынесены в чистую `compressionOptions(kind, libURL)`; адрес — в `compressionWorkerUrl()`. `IMAGE_SETTINGS`, форматы, тексты ошибок и остальные функции файла не менялись.
- `src/features/admin/media.test.ts` (новый, 7 тестов): адрес воркера абсолютный и с origin приложения; размеры, качество, `useWebWorker`, `libURL` берутся из `IMAGE_SETTINGS` и из аргумента для всех 5 видов; JPEG только у `broadcast`. Реальное сжатие в jsdom не гоняется.
- `scripts/ui-shots/screens.ts`: удалена строка, отрезавшая `cdn.jsdelivr.net` до общей блокировки (теперь такой запрос — внешний, снимок падает, код выхода 1). `solidPng` разложен на `encodePng` + `solidPng` (байты прежних PNG те же) и добавлен `noisyPng` (градиент и шум на собственном генераторе, 480×480 ≈ 588 КБ). Сценарий `admin-product-new-filled` расширен функцией `addPhotoWithRealCompression`: первое фото черновика — этот большой PNG, выбранный через скрытое поле «Добавить фото: выбрать файлы», второе и третье — прежние крошечные.
- Что проверяет сценарий (число, не взгляд; нарушение — ошибка): плитка появилась; создан веб-воркер (`page.on('worker')`); скрипт воркера запрошен и получен с 200; он с origin Vite; запросов к origin, кроме Vite и подменённого Supabase, нет; результат — `image/webp` и меньше исходного; тестовый PNG ≥ 200 КБ. Библиотека при любой неудаче воркера молча сжимает в основном потоке, поэтому одной плитки как доказательства недостаточно.

## Изменённые файлы
- `src/features/admin/media.ts` — самохостинг скрипта воркера, чистая функция опций.
- `src/features/admin/media.test.ts` — новый, тесты чистой части.
- `scripts/ui-shots/screens.ts` — убрана маскировка CDN, реальное сжатие в сценарии (файл вне Git, как и весь `scripts/ui-shots/`).
- `agent-bridge/reports/shots/0023/` — снимки сценария и `_summary.json`.
- `agent-bridge/PROGRESS.md` — пульс.

## Проверки (только реально выполненные)
| Команда | Результат |
| --- | --- |
| `pnpm test src/features/admin/media.test.ts` | 1 файл, 7 тестов прошли |
| `pnpm ui:shots --task 0023 --screens admin-product-new-filled --widths 390` | код 0; 2 снимка без замечаний; неподменённых 0, внешних 0, console.error 0. Строка сценария: `[сжатие фото] исходный PNG 588 КБ → image/webp 68 КБ; воркеров 1; скрипт воркера: 200 http://127.0.0.1:5193/node_modules/.pnpm/browser-image-compression@2.0.2/node_modules/browser-image-compression/dist/browser-image-compression.js; запросов к чужим origin: 0` |
| Мутация: временно `libURL: undefined` в `compressionOptions`, тот же сценарий (`--task 9999`, каталог удалён) | код 1: `✖ Внешний адрес заблокирован: GET https://cdn.jsdelivr.net/npm/browser-image-compression@2.0.2/dist/browser-image-compression.js`; `«Сжатие фото»: скрипт воркера не запрошен у приложения; запросы к другим origin: …`. Заодно видно, что без своего `libURL` сжатие всё равно проходит (WebP 68 КБ), то есть молча в основном потоке. Мутация убрана, проверено `findstr MUTATION src\features\admin\media.ts` (пусто) |
| `pnpm build` | код 0 (`tsc -b && vite build`); в `dist/assets` появился `browser-image-compression-IJag5AvL.js` (57,06 кБ) |
| Поиск `cdn.jsdelivr.net` в `dist/assets/*.js` (Node-скрипт: `findstr` на минифицированных строках отказывает «Line 1 is too long») | 2 вхождения, оба — значение по умолчанию `libURL=libURL\|\|"https://cdn.jsdelivr.net/…"` внутри кода библиотеки: `AdminRoutes-Bu9jZtyL.js` @294880 и `browser-image-compression-IJag5AvL.js` @55682; в `index-*.js` 0. В `AdminRoutes` свой адрес: `var gm=\`/assets/browser-image-compression-IJag5AvL.js\``. Что при этом внешних запросов нет, показано сценарием (строка выше), а не чтением |
| `findstr /S /I jsdelivr src\*.ts src\*.tsx scripts\*.ts` и `git grep -i jsdelivr -- scripts src` | пусто (`scripts/ui-shots/` не в Git, поэтому дополнительно проверено `findstr`) |
| Витрина: `pnpm ui:shots --task 9998 --screens storefront-home --widths 390,1280 --theme dark --viewport` (временный каталог, удалён) против `shots/0014` | 4 из 4 хешей SHA-256 совпали (`storefront-home-390-dark[-vp]`, `-1280-dark[-vp]`) |
| `pnpm check` (`lint && typecheck && test && check:tenant-names`) | все шаги прошли; 82 файла, 1316 тестов (было 1309; +7 новых); `check:tenant-names` ✔ |

## Критерии приёмки
- [x] `pnpm check` без ошибок — строка таблицы выше.
- [x] Сценарий: реальное сжатие (плитка появилась; 588 КБ → 68 КБ WebP), внешних 0, неподменённых 0; строка про CDN из `screens.ts` удалена, `jsdelivr` в `scripts`/`src` пусто.
- [x] Способ 1: скрипт воркера запрошен с `127.0.0.1:5193` и получен, код 200 (строка сценария). Это в логе сценария; в `_summary.json` этих данных нет (там общие метрики снимка), поэтому строка приведена в отчёте.
- [x] `pnpm build` выполнен; результат проверки `dist` приведён.
- [x] Вызывающий код (`ProductImagesEditor`, `DraftPhotos`, `ImagePicker`, страница рассылки), `IMAGE_SETTINGS`, `uploadShopImage` не менялись; существующие тесты проходят без изменения ожиданий (`pnpm check`).
- [x] Витрина не менялась: `git status --short -- src/features/storefront supabase pnpm-lock.yaml` пуст; хеши `storefront-home-*` совпадают с `shots/0014`. `package.json` в этой задаче не менялся (его `M` в дереве — строка `ui:shots` из 0013).

## Скриншоты (для UI-задач; иначе «не требуется»)
| Файл в `agent-bridge/reports/shots/0023/` | Экран · ширина · тема | Что видно |
| --- | --- | --- |
| `admin-product-new-filled-390.png` | «Новый товар», 390, графитовая админка | 3 плитки фото (первая — градиент, прошедший реальное сжатие, «Главное»), три варианта, панель «Есть изменения» |
| `admin-product-new-filled-390-vp.png` | то же, видимая область | верх страницы с панелью «Создать товар» |
| `_summary.json` | оба снимка | `ok: true`, внешних 0, неподменённых 0 |

## Где ушло время
- Чтение задачи, `media.ts`, харнесса, библиотеки → ≈ 15 мин.
- Код `media.ts` + тест + сценарий → ≈ 20 мин.
- Прогон сценария, мутация, витрина по хешам → ≈ 10 мин.
- `pnpm build` + разбор `dist` → ≈ 5 мин; `pnpm check` → ≈ 2 мин (108 с тестов).

## Не проверено и ограничения
- Сжатие в браузере проверено только на dev-сервере Vite (харнесс поднимает именно его). Собранный `dist` в браузере не запускался: проверена только статика (хешированный файл в `dist/assets`, ссылка `/assets/…` в бандле). Адрес в сборке строится от `location.href`; `base` в `vite.config.ts` не задан, то есть корень `/`.
- Только Chromium 156 (Playwright). Firefox и Safari не запускались: `importScripts` из `blob:`-воркера по абсолютному адресу того же origin там штатный, но не проверен.
- CSP в репозитории не найдена (поиск `Content-Security-Policy`/`worker-src` в `infra/` и `public/` пуст); конфигурацию Caddy на VPS не читал (задача без захода на VPS). Если CSP когда-нибудь появится, нужно разрешить `worker-src 'self' blob:` и `script-src 'self'` для воркера.
- MIME-тип файла воркера на VPS не проверялся (Caddy обычно отдаёт `.js` как JavaScript); при неверном типе `importScripts` упадёт и библиотека сожмёт в основном потоке — внешнего запроса и тогда не будет.
- Время сжатия в основном потоке не измерялось: способ 2 не понадобился.
- `check:edge-functions` не запускался (нет Deno 2.1.4; задача Edge-функций не касается).

## Отклонения от задачи и принятые решения
- Первое фото в `admin-product-new-filled` теперь большой PNG (раньше три крошечных однотонных): плитка 1 на снимке выглядит иначе, чем в снимках 0021/0022 этого экрана. Число плиток (3) и раскладка те же.
- Строка `jsdelivr` была и в моём тесте (`not.toContain`): убрана, чтобы `grep` по `src` был пустым; адрес проверяется по origin.
- Мутацию и сверку витрины делал во временные каталоги `shots/9999` и `shots/9998`; оба удалены, в `shots/` остался только `0023`.

## Вопросы и блокеры к владельцу или управляющему
- Нет.

## Состояние рабочего дерева
`git status --short` в целом показывает и незакоммиченную работу задач 0013–0022; в этой задаче затронуты только:
```
 M src/features/admin/media.ts
?? src/features/admin/media.test.ts
?? scripts/ui-shots/                      (каталог вне Git целиком; правлен screens.ts)
?? agent-bridge/reports/0023-photo-compress-no-cdn.a1.md
?? agent-bridge/reports/shots/              (появился каталог 0023/)
?? agent-bridge/PROGRESS.md
```
`dist/` — игнорируемый каталог. Временных файлов в корне нет; логи — в `%TEMP%`. Ничего не закоммичено и не отправлено; на VPS не заходил.

## Предложение следующего шага
(решает управляющий) После выкатки на VPS один раз открыть загрузку фото в боевой админке с DevTools и убедиться, что скрипт воркера отдаётся с типом JavaScript и без запросов к чужим адресам.
<!-- END -->
