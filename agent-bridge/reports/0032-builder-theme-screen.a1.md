---
task: "0032"
attempt: 1
result: done
created: 2026-12-04
---

# Отчёт по задаче 0032, попытка 1

## Итог одной строкой
Экран «Оформление» переделан: сегменты «Светлая / Тёмная» и «Прямой / Скруглённый интерфейс», 10 готовых тем карточками, «Точная настройка цветов» в сворачиваемом блоке, «Своя» с «Вернуть тему»; `themeBase` пишется в `settings.appearance` только у «Своей» темы. Две проверки не такие, как просит задача: `git status -- src/features/storefront` не пуст из-за правки прошлых задач (см. «Отклонения»), и `e2e` не запускался (Docker).

## Что сделано
- **Общие компоненты** (`src/features/admin/components/`): `SegmentedControl` (Radix `ToggleGroup` single; выбор не снимается повторным кликом; стрелки/Home/End; высота 44 на < 1024, 40 от 1024; иконка и мини-превью в сегменте), `OptionCardGroup` + `OptionCard` (`role="radiogroup"`/`radio`, `aria-checked`, одна точка Tab, рамка `primary` + галочка у выбранной; телефон — строки, от 768 — плитки; превью — слот), `ThemeSwatch` (полоса из 5 цветов), `ModePreview` (24×16), `CornerPreview`.
- **Экран** (`SettingsPage.tsx` + `pages/design/{ThemeSection,RadiusSection,ColorsSection}.tsx`, `color-labels.ts`): блок «Тема» (сегмент режима → `switchMode`, 5 карточек режима, строка «Своя тема на основе «…»» и «Вернуть тему»), блок «Скругление» («Прямой» → `toSharp`, ползунок скрыт; «Скруглённый» → `toRounded(theme, lastRadius)`, степени 6/10/14/20/28 и ползунок 1–28 с `NN px`), блок «Точная настройка цветов» (`Collapsible`, закрыт по умолчанию, 11 цветов с подписью и пояснением, `aria-label` полей прежние; поля 44 px на < 1024), короткая строка о контрасте над закрытым блоком, раскрытие блока при неверном hex перед переходом фокуса, прежний `ThemePreview` с текущим `theme`.
- **Форма** (`design-form.ts`): `DesignFormState = { theme, themeBase }`; `effectiveThemeBase` (основа только у «Своей»); `isDesignFormDirty` сравнивает нормализованную основу (запомненная при правке цвета основа сама по себе не «изменение»); `buildDesignPatch(form, shop)` → `{ theme_config, settings? }`, `settings` строится `mergeAppearance` на последнем `shop.settings` и передаётся только если основа изменилась.
- **Хаб**: `themePresetName(theme, themeBase)` и `designStatus` через `resolveBasePreset`/`isCustomTheme`/`radiusStyle` («Тёмная · Тёмное золото · Скруглённый», «Светлая · Своя · Прямой»; «Прямой» только при радиусе 0).
- `switchMode`: убран неиспользуемый `_themeBase` (решение по вердикту 0031).
- `updateShopSettings`: тип `settings?: Record<string, unknown>`.
- **Харнесс**: опция фикстур `design` (`light`/`custom`/`sharp`/`lowcontrast`), экраны `admin-settings-light/-custom/-sharp/-fine/-lowcontrast` (в `prepare` — проверки числами: пять карточек, выбрана нужная, раскладка строками/в один ряд, ползунок скрыт, текст строки «Своя» и контраста, 11 полей hex); `editPalette` и `admin-settings-tab` сначала раскрывают блок цветов.
- **e2e** `owner-branding.spec.ts`: перед вводом цвета клик по «Точная настройка цветов».

## Изменённые файлы
Новые:
- `src/features/admin/components/SegmentedControl.tsx`, `OptionCard.tsx`, `ThemeSwatch.tsx`
- `src/features/admin/pages/design/ThemeSection.tsx`, `RadiusSection.tsx`, `ColorsSection.tsx`, `color-labels.ts`
- `agent-bridge/reports/shots/0032/*` (84 PNG + `_summary.json`), `agent-bridge/PROGRESS.md`

Переписаны/изменены:
- `src/features/admin/pages/SettingsPage.tsx` (переписан), `SettingsPage.test.tsx` (переписан, 37 тестов)
- `src/features/admin/design-form.ts` (переписан), `design-form.test.ts` (переписан, 20 тестов)
- `src/features/admin/api.ts` — тип `settings` + приведение к `TablesUpdate<'shops'>` на границе БД
- `src/features/admin/hub/hub-status.ts`, `use-hub-data.ts` (`settings` в `HubShop`), `hub-status.test.ts`, `src/features/admin/pages/HubPage.test.tsx` (одна строка ожидания)
- `src/domain/theme-presets.ts` (параметр `switchMode`, одна фраза в комментарии), `theme-presets.test.ts` (вызов без третьего аргумента)
- `e2e/owner-branding.spec.ts`
- `scripts/ui-shots/fixtures.ts`, `screens.ts`, `mock.test.ts`

Не менялись мной: витрина, `ThemeScope`, `themeToCssVars`, `src/styles/index.css`, `themeSchema`, `shopSettingsSchema`, миграции, `save-bar/*`, `components/ui/*`, `package.json`, `pnpm-lock.yaml` (даты изменения файлов — до начала этого хода; `pnpm-lock.yaml` в `git status` нет).

## Проверки (только реально выполненные)
| Команда | Результат |
| --- | --- |
| `pnpm test src/features/admin/pages/SettingsPage.test.tsx src/features/admin/design-form.test.ts src/features/admin/hub src/features/admin/pages/HubPage.test.tsx scripts/ui-shots src/domain` (до правок хвоста) | 21 файл прошёл, 1 тест упал: порядок радиогрупп в моём новом тесте — исправлен |
| `pnpm test src/features/admin/pages/SettingsPage.test.tsx src/domain/theme-presets.test.ts src/features/admin/design-form.test.ts src/features/admin/hub scripts/ui-shots` (финальное дерево) | 10 файлов, 224 теста прошли |
| `pnpm typecheck` | 0 ошибок (после правок: первая попытка нашла 3 ошибки типов — `settings` в `updateShopSettings` против `Json`, третий аргумент `switchMode` в старом тесте, `settings: null` в моём тесте; исправлены) |
| `pnpm exec eslint` (admin, domain, ui-shots, e2e-файл) | без замечаний |
| `pnpm check` — первый запуск | lint и typecheck чисто; тесты: 88 файлов прошли, **1 упал: `scripts/lib/ci-stack.test.ts` «Test timed out in 5000ms»** (файл не затронут; под нагрузкой параллельного прогона) |
| `pnpm test scripts/lib/ci-stack.test.ts` отдельно | 38 из 38 прошли за 17 с |
| `pnpm check` — второй полный запуск (финальное дерево до правки e2e-файла и двух строк текста) | lint, typecheck, **89 файлов, 1528 тестов прошли**, `check:tenant-names` — 26 строк в 176 файлах, названий нет |
| после этого: правка e2e-файла и двух формулировок (комментарий в `theme-presets.ts`, заголовок/строка теста) | повторно прогнаны узкий набор выше, `eslint` по затронутым файлам и `pnpm typecheck` — чисто; полный `pnpm check` после этих трёх мелких правок не повторялся |
| `git grep -n "Тёмная тема" -- src e2e scripts` | пусто (две строки в неотслеживаемых файлах — мой тест и комментарий `theme-presets.ts` — переформулированы, чтобы поиск не находил и их) |
| `pnpm ui:shots --task 0032 --screens <11 экранов> --widths 360,390,768,1280` (финальный запуск) | 84 снимка, без замечаний 84, не снято 0 |
| `_summary.json` (totals) | `horizontalScroll` 0, `consoleErrors` 0, `pageErrors` 0, `unmockedRequests` 0, `externalRequests` 0, `oversize` 0; сумма `smallTargets` по 84 снимкам = **0**; макс. размер файла 126 КБ |
| Сверка SHA-256 с эталонами (временный каталог `shots/9932`, потом удалён) | сверено 90 пар: `storefront-home-{390,1280}-dark` и `-vp` против `0014` (4), `admin-store-360`, `admin-categories-360` против `0022` (2), `admin-bot-connected/-dirty` во всех ширинах и `-vp` против `0027` (16), все `admin-broadcast*` против `0029` (68). **88 совпали сразу; 2 отличались** (`admin-broadcast-768`, `admin-broadcast-1280`, экран «бот не подключён»). Отдельный перезапуск только этого экрана (`shots/9933`, удалён) дал хеши, **равные** эталонным `0029` (768: `aa788de1…c16`, 1280: `45934039…a99`) — значит, расхождение было шумом длинного прогона; причину шума не выясняла |
| Мутация 1: `switchMode` не применяет палитру (`return { ...theme, mode }`), `SettingsPage.test.tsx` + `theme-presets.test.ts` | упало 4 теста (2 в `theme-presets`, 2 в `SettingsPage`: «Светлая применяет палитру…», «ручные цвета при смене режима не переносятся…»). SHA-256 до = после = `21617C0F87C17DE4669CFF634A2888CDC1817B2A8DF38D12F7AD66A788160A96` (мутант `FE6D2602…8DAC`) |
| Мутация 2: `buildDesignPatch` без раннего возврата — `settings` пишется всегда, `SettingsPage.test.tsx` + `design-form.test.ts` | упало 5 тестов (3 в `design-form`, 2 в `SettingsPage`). SHA-256 до = после = `59CF4F83CB9BB621B61AE6BDF524CCE654088B46397BB784810B7FFB5A51A12B` (мутант `115EEFBE…CFE4`) |
| Мутация 3: `flushSync(() => setColorsOpen(true))` → `setColorsOpen(true)`, `SettingsPage.test.tsx` | **выжила: 37 из 37 прошли**. SHA-256 до = после = `93A1526DA6BED7F110B12A361C2295C1C160A6D897635FBE86A38AD212C0D92E` |

## Критерии приёмки
- [x] `pnpm check` проходит без ошибок — второй полный запуск (первый упал на нерелевантном таймауте `ci-stack.test.ts`, см. выше); три мелкие правки после него проверены узко, не полным `check`.
- [x] `git grep "Тёмная тема"` пусто; на странице два `SegmentedControl` («Режим темы», «Стиль углов») и один `radiogroup` тем («Готовые темы»); `Switch` не используется. Нюанс: Radix одиночный `ToggleGroup` сам имеет `role="radiogroup"`, поэтому на странице три `radiogroup` по ролям — тест `два сегмента (режим, скругление) и группа карточек тем` проверяет их имена и отсутствие `switch`/`checkbox`.
- [x] Тесты п. 3 проходят; перечень переписанных старых тестов — ниже; мутации 1 и 2 роняют тесты, откат по SHA-256 подтверждён (мутация 3 выжила — см. «Отклонения»).
- [x] Магазин без выбора и без правок: «Сохранить» недоступна, патч без `settings` (`design-form.test.ts`, `SettingsPage.test.tsx`); готовая тема пишет только `theme_config`; `showCategories`/`showInfo`/чужие ключи `settings` не теряются (тесты «Своя» и «возврат к готовой»).
- [x] Снимки `admin-settings*` на 360/390/768/1280: прокрутки нет, ошибок консоли и неподменённых/внешних запросов 0, `smallTargets` 0 (прежние 24 мелкие цели на `admin-settings-error` ушли), снимки открыты (список ниже).
- [~] Хеши не изменились: 90 из 90 пар совпали (88 сразу, 2 — после отдельного перезапуска). `git status --short -- src/features/storefront supabase` **не пуст**: ` M src/features/storefront/api.ts` — правка прошлых задач, файл изменён 04.12 в 13:55, то есть до начала этого хода; я его не открывала. `supabase/` в статусе нет. `package.json` (` M`, изменён 02.12), `pnpm-lock.yaml` (в статусе нет), `src/features/admin/save-bar/*` (последний файл — 03.12 08:33) я не трогала.
- [x] Контраст конструктора — токены (`bg-card`, `bg-muted`, `text-muted-foreground`, `border-primary`), `#hex` в компонентах нет (цвета тем — данные из `THEME_PRESETS` через `style`); выбранная карточка — рамка 2 px + галочка.

### Переписанные старые тесты (`SettingsPage.test.tsx`) и причина
1. «здесь только палитра и предпросмотр…» → ищет блоки «Тема», «Скругление», «Точная настройка цветов», а не текст «Палитра» (его на странице больше нет).
2. «режим и скругление тоже идут через панель» (опирался на `switch` и ползунок без выбора «Скруглённый») → через сегмент «Скруглённый интерфейс», ползунок и сегмент «Светлая».
3. «Оформление отправляет только theme_config и не трогает название, info, settings…» → **изменено поведение**: правка цвета делает тему «Своя», и в патче теперь два ключа: `theme_config` и `settings` (с `appearance.themeBase`); проверено, что `showFeatured`/`showInfo`/`showCategories`, название, `info`, способы получения не изменились. Прежнее утверждение «в патче только `theme_config`» перенесено на выбор готовой темы (отдельный тест).
4. Все тесты, которые вводят цвет, теперь сначала раскрывают блок (вспомогательная `hex()` кликает «Точная настройка цветов»): смысл не менялся; остальные (панель, «Отменить», возврат правки руками, `Ctrl+S`, неверный hex, ошибка сервера, уход со страницы) сохранены.
Прочие тесты, которые я изменила: `design-form.test.ts` (`buildDesignPatch(form, shop)`, форма с `themeBase`, дополнено правилами записи основы), `hub-status.test.ts` (вместо «пресетов нет» — готовая, «Своя», золото = «Тёмное золото»; «радиус 7 — Прямой» стал «Скруглённый» по новому правилу «Прямой только при 0», как требует задача), `HubPage.test.tsx` (строка «Тёмная · Тёмное золото · Скруглённый»), `theme-presets.test.ts` (вызов без третьего аргумента), `mock.test.ts` (добавлены тесты экранов и фикстур тем).

## Скриншоты (для UI-задач; иначе «не требуется»)
В `agent-bridge/reports/shots/0032/` по 4 ширины (360/390/768/1280) для каждого экрана; `-vp` — у всех, кроме `admin-settings`.
| Файл | Экран · ширина · тема | Что видно |
| --- | --- | --- |
| `admin-settings-390.png` | «Оформление», магазин с прежним золотом | сегмент «Светлая / Тёмная» с мини-превью и иконками; пять тем списком строк (образец 96×28, название, «по умолчанию» у «Графит»); выбрана «Тёмное золото» — рамка и галочка; «Прямой / Скруглённый интерфейс», степени 6–28, ползунок, «14 px»; свёрнутый блок «Точная настройка цветов»; предпросмотр ниже |
| `admin-settings-1280.png` | то же, 1280 | боковая панель; темы пятью плитками в одном ряду; предпросмотр справа, липкий |
| `admin-settings-light-360.png` | светлая тема магазина | сегмент «Светлая» выбран; пять светлых тем строками, выбрана «Белый графит»; предпросмотр светлый |
| `admin-settings-custom-390.png`, `-1280.png` | «Своя» | строка «Своя тема на основе «Лёд»» и «Вернуть тему», ни одна карточка не выбрана, предпросмотр фиолетовый |
| `admin-settings-sharp-768.png` | «Прямой интерфейс» | выбран «Прямой», ползунка и степеней нет, предпросмотр с прямыми углами, пять плиток тем в одном ряду |
| `admin-settings-fine-360.png`, `-1280.png` | блок открыт | 11 цветов: подпись, пояснение, поле цвета и hex (одна колонка на телефоне, две на 1280) |
| `admin-settings-lowcontrast-360.png` | закрытый блок | под заголовком блока строка «Низкий контраст у 1 пары — откройте точную настройку»; кнопка «В корзину» в предпросмотре без читаемой подписи (так и задумано в данных) |
| `admin-settings-dirty-1280-vp.png` | правка цвета | панель «Есть несохранённые изменения», «Своя тема на основе «Тёмное золото»», предпросмотр фиолетовый |
| `admin-settings-error-360-vp.png` | сервер ответил 500 | панель «Не сохранилось» с причиной второй строкой, «Повторить»; ниже блок «Тема» |
| `admin-settings-tab-360-vp.png` | фокус клавишей Tab | поле «Второстепенный текст (hex)» в фокусе ниже панели, не перекрыто |
Не открыты глазами по одному (проверены только метриками `_summary.json` и проверками внутри сценариев): `admin-settings-saving/-saved` на всех ширинах и остальные ширины перечисленных экранов.

## Где ушло время
Приблизительно (по часам машины, в ходе я их не засекала): чтение кода и спецификации и проектирование ≈ 20 мин; код компонентов, формы, страницы, хаба ≈ 30 мин; тесты (написание и два круга правок, включая ошибку роли Radix) ≈ 20 мин; три прогона харнесса и контрольный прогон 100 снимков ≈ 20 мин; два `pnpm check` ≈ 5 мин; мутации ≈ 4 мин. Потери: две правки одного файла, отправленные одним вызовом, конфликтовали («modified concurrently»), одна запись `screens.ts` трижды упала с `EPERM` (временная блокировка файла, четвёртая попытка прошла); параллельная запись файла через PowerShell и `edit_file` затёрла правку теста — повторила.

## Не проверено и ограничения
- `e2e/owner-branding.spec.ts` **не запускался** (нужны Docker и локальный Supabase): правка — клик по «Точная настройка цветов» перед вводом hex; проверена только `eslint` и `tsc`.
- Раскрытие закрытого блока при неверном hex и переход фокуса проверены в jsdom (`неверный цвет в закрытом блоке…`); в настоящем браузере этот сценарий харнессом не снимался (сценарий `admin-settings-error` — отказ сервера, а не неверный hex).
- Раскладка тем на ширинах 1024–1279 (три колонки: `lg:grid-cols-3`, потому что рядом колонка предпросмотра 320 px и боковая панель) **не снималась** — харнесс не имеет такой ширины в наборе; проверены 360, 390, 768 (пять в ряд) и 1280 (пять в ряд).
- `pnpm check:edge-functions` не нужен (Edge-функций нет), Deno на машине нет.
- Полный `pnpm check` после трёх последних мелких правок (e2e-файл, комментарий в `theme-presets.ts`, заголовок и строка теста) не повторялся: перед ними он был зелёным, после — узкий прогон, `eslint`, `tsc`.
- Нагрузочное поведение: первый `pnpm check` упал на `ci-stack.test.ts` по таймауту 5 с под нагрузкой — тест не мой, отдельный запуск и повторный полный `check` прошли.
- Расхождение хешей двух снимков `admin-broadcast-{768,1280}` в длинном прогоне (причина не найдена; повтор совпал с эталоном).

## Отклонения от задачи и принятые решения
- **Выжившая мутация 3.** `flushSync` вокруг раскрытия блока тестами не отличить от обычного `setState`: к моменту, когда панель ищет неверное поле, DOM уже обновлён и в jsdom, и (по порядку микрозадач) скорее всего в браузере. Оставила `flushSync` как страховку порядка (панель вызывает `focusFirstInvalid` сразу после отказа `onSave`), но проверкой тестом она не подкреплена.
- **Роли Radix.** Одиночный `ToggleGroup` — это `radiogroup` из `radio`, а не `group`: тесты и подписи группы («Режим темы», «Стиль углов») сделаны под это; «ровно два сегмента и radiogroup тем» проверяется по именам трёх групп.
- **Стрелки на карточках тем только двигают фокус**, выбор — Enter/пробел (как у сегментов); иначе стрелка без предупреждения затирала бы «Свою» тему (спецификация этого прямо не говорит).
- **Основа запоминается при правке цвета** (состояние страницы), а «изменённость» и патч считаются по нормализованной основе (`effectiveThemeBase`): возврат цвета руками делает страницу чистой, и `settings` в патче нет, пока основа не изменилась.
- У магазина без сохранённой основы и с цветами, не совпавшими ни с одной темой (старый «свой» вариант), основа выводится из режима, то есть «Своя тема на основе «Графит»» (так работает `resolveBasePreset` из 0031; виден на `admin-settings-lowcontrast-360.png`). Сохранение такой темы запишет `themeBase` («Своя» → пишется).
- Фикстура `admin-settings` («прежний: графит» в тексте задачи) на деле — старое золото, то есть готовая «Тёмное золото» (выбрана она); хаб теперь показывает «Тёмная · Тёмное золото · Скруглённый», а не «Своя».
- «Низкий контраст у N пар»: слово склоняется (`plural`: «у 1 пары», «у 2 пар», «у 21 пары»), для N ≥ 2 совпадает с текстом задачи дословно.
- `updateShopSettings`: тип `settings` — `Record<string, unknown>`, как просила задача, но сгенерированный тип `Json` его не принимает, поэтому на границе БД одно приведение `as TablesUpdate<'shops'>` (с комментарием).
- Галочка выбранной карточки имеет круглую подложку `bg-card`: на плитках она ложилась на образец цвета и терялась.
- `git status -- src/features/storefront supabase` не пуст — см. критерии приёмки (правка прошлых задач).

## Вопросы и блокеры к владельцу или управляющему
- Нет. (К управляющему: решить, нужен ли отдельный снимок на 1024–1279, если трёхколоночная раскладка тем на «lg» важна.)

## Состояние рабочего дерева
`git status --short` (дерево общее для всех задач этапа 2, не закоммичено; относится к 0032 то, что перечислено в «Изменённые файлы»; `agent-bridge/~$ICKOFF.md` и `agent-bridge/reviews/~$11-…md` — файлы-замки Word владельца, не мои):
```
 M .claude/rules/agent-bridge.md
 M agent-bridge/CONTEXT.md
 M agent-bridge/GOALS.md
 M agent-bridge/KICKOFF.md
 M agent-bridge/PLAYBOOK.md
 M agent-bridge/README.md
 M agent-bridge/ROLE-EXECUTOR.md
 M agent-bridge/ROLE-ORCHESTRATOR.md
 M agent-bridge/templates/report.md
 M agent-bridge/templates/task.md
 M e2e/admin-product-create.spec.ts
 M e2e/broadcast.spec.ts
 M e2e/demo-lifecycle.spec.ts
 M e2e/discount.spec.ts
 M e2e/order-flow.spec.ts
 M e2e/owner-branding.spec.ts
 M e2e/platform-admin.spec.ts
 M e2e/telegram-channel.spec.ts
 M package.json
 M scripts/agent-bridge.ts
 M scripts/lib/agent-bridge.ts
 M src/components/ui/dialog.tsx
 M src/domain/query-keys.test.ts
 M src/domain/query-keys.ts
 M src/domain/tenant-config.test.ts
 M src/domain/tenant-config.ts
 M src/features/admin/AdminRoutes.tsx
 M src/features/admin/AdminShopLayout.test.tsx
 M src/features/admin/AdminShopLayout.tsx
 M src/features/admin/api.test.ts
 M src/features/admin/api.ts
 M src/features/admin/components/ConfirmDeleteDialog.tsx
 M src/features/admin/components/CopyLinkButton.tsx
 M src/features/admin/components/PremiumEmoji.tsx
 M src/features/admin/components/ProductImagesEditor.tsx
 M src/features/admin/components/VariantsEditor.tsx
 M src/features/admin/media.ts
 M src/features/admin/pages/BotConnectionPage.test.tsx
 M src/features/admin/pages/BotConnectionPage.tsx
 M src/features/admin/pages/BroadcastPage.test.tsx
 M src/features/admin/pages/BroadcastPage.tsx
 M src/features/admin/pages/CategoriesPage.tsx
 D src/features/admin/pages/DashboardPage.tsx
 M src/features/admin/pages/NotificationsPage.test.tsx
 M src/features/admin/pages/NotificationsPage.tsx
 M src/features/admin/pages/ProductEditPage.test.tsx
 M src/features/admin/pages/ProductEditPage.tsx
 M src/features/admin/pages/ProductsPage.tsx
 M src/features/admin/pages/SettingsPage.tsx
 M src/features/storefront/api.ts
 M src/styles/index.css
?? .claude/settings.json
?? 3
?? agent-bridge/PROGRESS.md
?? agent-bridge/UI-BRIEF.md
?? agent-bridge/archive/
?? agent-bridge/design/
?? agent-bridge/reports/0013…0031 (отчёты прошлых задач)
?? agent-bridge/reports/shots/
?? agent-bridge/reviews/0013…0031 (вердикты прошлых задач)
?? agent-bridge/tasks/0013…0032 (задачи)
?? prompt1.md, prompt2.md, prompt3.md, promptresearch.md
?? scripts/agent-bridge-stop-hook.ts, scripts/lib/agent-bridge-hook.ts, scripts/lib/agent-bridge-hook.test.ts
?? scripts/ui-shots/
?? src/components/ui/sheet.tsx, src/components/ui/tooltip.tsx
?? src/domain/appearance.ts, appearance.test.ts, plural.ts, plural.test.ts, theme-presets.ts, theme-presets.test.ts
?? src/features/admin/components/OptionCard.tsx, SegmentedControl.tsx, ThemeSwatch.tsx   (новые, 0032)
?? src/features/admin/pages/design/                                                      (новое, 0032)
?? src/features/admin/design-form.ts, design-form.test.ts, hub/, pages/SettingsPage.test.tsx, прочие файлы прошлых задач
```
(Вывод свёрнут по группам: полный список неотслеживаемых файлов прошлых задач не менялся. Командой `git status --short` в конце хода получено то же дерево плюс файлы 0032.) Ничего не закоммичено и не отправлено. Временные файлы `adhoc-0032-*.ps1`, `shots/9932`, `shots/9933` удалены.

## Предложение следующего шага
(решает управляющий) 0033: варианты шапки, категорий и каталога витрины (`appearance.header/categories/catalog`) на тех же `SegmentedControl`/`OptionCardGroup` (слот `preview` у карточки уже есть); при желании — отдельная мелкая задача на снимок «Оформления» на 1024–1279 px и тест, который отличает `flushSync` от обычного `setState`.

<!-- END -->
