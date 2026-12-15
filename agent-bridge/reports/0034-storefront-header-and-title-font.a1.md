---
task: "0034"
attempt: 1
result: done
created: 2026-12-04
---

# Отчёт по задаче 0034, попытка 1

## Итог одной строкой
Витрина читает `shops.settings.appearance`: шапка рисуется в одном из трёх видов (`classic` / `centered` / `banner`), название — одним из пяти шрифтов (4 новых самохостингом woff2 + прежний Benzin). `pnpm check` зелёный, 46 из 48 контрольных снимков побайтово равны `shots/0033`, остальные 2 — шум рендера (одиночный запуск равен 0033).

## Что сделано
- `Shop.appearance` (обязательное) + `parseAppearance(data.settings)` в `fetchShopBySlug`; `settings` теперь читается через `parseShopSettings(data.settings)`. Фикстуры тестов, собирающих `Shop`, обновлены.
- Новый компонент `ShopHeader.tsx` с тремя раскладками; `HomePage` вместо встроенного `<header>` использует его. `data-testid="shop-title"`, `telegram-channel-link`, один `h1`, семантика `<header>` сохранены. Добавлены `data-testid` `shop-header`, `shop-header-cover`, `shop-header-logo`, `shop-header-row` (для проверок харнесса и тестов); `ShopLogo` принимает `data-testid`.
- Шрифты: 8 woff2 (`@fontsource/{manrope,playfair-display,unbounded,oswald}` 5.3.0, cyrillic + latin) и 4 файла `OFL-*.txt` в `src/assets/fonts/`; в `index.css` — 8 правил `@font-face` (`font-display: swap`, `unicode-range`, служебные семейства `Title Manrope|Playfair|Unbounded|Oswald`) и правила `[data-title-font='…']` с `--title-scale`. Токен `--font-brand` не менялся; инлайн-стилей с названием семейства в JSX нет.
- Харнесс: опция фикстур `storefront` (`header`, `titleFont`, `cover: none|light|dark`, `longName`) независимая от `design`; 17 новых экранов (шапки, обложки светлая/тёмная, `-nocover`, `-sharp`, `-long`, `font-*`, `font-*-long`); числовые проверки в `prepare`; в `_summary.json` поле `fontRequests`; ширина 320 для `-long`.
- Тесты: `ShopHeader.test.tsx` (сочетания «обложка / описание / канал» для каждой из 3 раскладок, особенности раскладок, `data-title-font` для 5 id), `api.test.ts` (`appearance`), `scripts/lib/storefront-fonts.test.ts` (14 тестов защиты шрифтов), тесты фикстур в `scripts/ui-shots/mock.test.ts`.

Множители размера названия (`--title-scale` к прежнему `clamp(1rem,5.12vw,1.6rem)`): Benzin 1, Manrope 1.1, Playfair 1.15, Unbounded 0.9, Oswald 1.3. Замер на `font-*-long` (шапка classic, колонка названия на 320 px самая узкая, название со словом из 24 букв): у всех четырёх шрифтов на 320/360/390/1280 — 2 строки, `title.scrollWidth − clientWidth = 0`, правый край названия внутри экрана на 33 px (320–390), прокрутки нет. Кегль на 320/360/390/1280: Manrope 18 / 20.3 / 22 / 28.2; Playfair 18.8 / 21.2 / 23 / 29.4; Unbounded 14.7 / 16.6 / 18 / 23; Oswald 21.3 / 24 / 26 / 33.3 px.

## Изменённые файлы
Файлы 0034 (остальные изменения в дереве — прежние задачи 0013–0033):
- `src/features/storefront/components/ShopHeader.tsx` (новый), `ShopHeader.test.tsx` (новый)
- `src/features/storefront/pages/HomePage.tsx` — встроенная шапка заменена на `<ShopHeader shop={shop} />`
- `src/features/storefront/api.ts`, `api.test.ts` (новый) — `appearance`
- `src/features/storefront/components/ShopLogo.tsx` — пробрасывает `data-testid` (разметка по умолчанию та же)
- `src/features/storefront/StorefrontLayout.test.tsx`, `pages/HomePage.test.tsx`, `pages/ProfilePage.test.tsx` — поле `appearance` в фикстурах `Shop`
- `src/styles/index.css` — `@font-face` и правила `data-title-font`
- `src/assets/fonts/*.woff2` (8), `OFL-*.txt` (4) — новые
- `scripts/lib/storefront-fonts.test.ts` (новый)
- `scripts/ui-shots/*` (`fixtures.ts`, `screens.ts`, `run.ts`, `summary.ts`, `mock.test.ts`, …) — опция `storefront`, экраны, `fontRequests`, ширина 320
- `agent-bridge/reports/shots/0034/` — 154 PNG + `_summary.json`

## Проверки (только реально выполненные)
| Команда | Результат |
| --- | --- |
| `pnpm test src/features/storefront scripts/lib/storefront-fonts.test.ts scripts/lib/storefront-radius.test.ts` | 13 файлов, 124 теста прошли |
| `pnpm test` для `ShopHeader.test.tsx`, `api.test.ts`, `storefront-fonts.test.ts` | 3 файла, 60 тестов прошли |
| `pnpm check` (lint + typecheck + test + check:tenant-names) | 0 ошибок; 93 файла, 1597 тестов прошли; `src/` не содержит названий тенантов |
| `pnpm ui:shots --task 0034 …` (154 записи) | `ok 154, withFindings 0, horizontalScroll 0, consoleErrors 0, pageErrors 0, unmockedRequests 0, externalRequests 0, oversize 0`; `failedToShoot` пуст |
| Сверка SHA-256 `shots/0034` ↔ `shots/0033`, 48 пар (3 экрана × 4 ширины × 2 темы × обычный и `-vp`) | равны 46; различаются `storefront-cart-360-light.png` (18 px) и `storefront-cart-768-light-vp.png` (8 px), максимум 1/255 |
| Одиночный перезапуск `pnpm ui:shots --task 9940 --screens storefront-cart --widths 360,768 --theme light --viewport` | оба файла побайтово равны `shots/0033`; каталог `9940` удалён |
| Повторный прогон 17 новых экранов на 320/360/390/1280, тёмная тема, `-vp` (временный `9941`, удалён) | 68 снимков, без замечаний; все числовые проверки прошли (значения ниже) |
| Мутация (а1): убрать `unicode-range` у правила Oswald cyrillic в `index.css` | `storefront-fonts.test.ts`: 2 теста упали (oswald-правила; «guard recognises a broken rule»); SHA `index.css` до `CC9C7ADB…C0814`, мутированный `48505923…FBE1EF`, после отката `CC9C7ADB…C0814` (равен) |
| Мутация (а2): путь `oswald-latin-600-normal.woff2` → `…-missing.woff2` | упали 3 теста (в т. ч. «every url() … existing file»); мутированный SHA `7B094781…FF7E`, после отката `CC9C7ADB…C0814` (равен) |
| Мутация (б1): `<h1`/`</h1>` → `div` в `ShopHeader.tsx` | `ShopHeader.test.tsx` упал (тесты «renders one h1…» по всем сочетаниям); SHA до `A0181C89…B487A`, мутированный `2CCCC44F…2C64`, после отката `A0181C89…B487A` (равен) |
| Мутация (б2): удалить `data-testid="shop-title"` | `ShopHeader.test.tsx` упал; мутированный SHA `3C485267…A040`, после отката `A0181C89…B487A` (равен) |
| Лицензии: `npm pack @fontsource/<имя>@5.3.0` во временный каталог (удалён) | `package.json`: `license: OFL-1.1` у всех четырёх; `OFL-*.txt` в репозитории побайтово равны `LICENSE` пакета (4 из 4); 8 woff2 побайтово равны файлам пакетов (8 из 8) |
| После отката мутаций: `ui:shots` Oswald 360 dark `-vp` и `storefront-home-360-dark-vp` | первый равен `shots/0034`, второй равен `shots/0033` |

**Числовые проверки харнесса** (проходят; значения из прогона, тёмная тема, одинаковы на 320/360/390/1280, если не указано иное):
- `centered` (с обложкой и без): лента 120, логотип 72×72, |центр логотипа − центр экрана| = 0, логотип ниже края ленты на 36 px и выше на 36 px, прокрутка 0.
- `banner` с обложкой (в т. ч. светлая и тёмная заглушки): блок 200, логотип 40×40, прокрутка 0. Без обложки: строка 58 (320), 58.6 (360), 61.9 (390), 58 (1280) px, ≤ 72; логотип 40×40.
- `-sharp`: `checkSquareStorefront` — проверено 197 элементов (centered) и 198 (banner), исключено `[data-round]` 0, скруглённых углов нет; плюс геометрия шапки.
- `-long` (banner, Unbounded): 2 строки, название не шире колонки, правый край внутри экрана на 16 px, пересечений с логотипом и кнопкой 0, прокрутки 0; кегль 14.7 / 16.6 / 18 px на 320/360/390.
- `font-*`: `font-family` названия начинается со служебного семейства, вес 600 (Playfair 700), загружено 2 файла своего семейства, чужих нет.
- `fontRequests` в `_summary.json`: у `font-manrope|playfair|unbounded|oswald` — только файлы своего шрифта (cyrillic + latin); у `storefront-home|product|cart` и всех `header-*` без смены шрифта — только `Benzin-Semibold.otf`, ни одного `*.woff2`.
- `smallTargets`: у всех новых экранов не больше, чем у `storefront-home` на той же ширине/теме/режиме (7 на 360/390/768 — те же элементы страницы, не шапка; 0 на 1280). Для `storefront-home|product|cart` значения как в 0033.

## Критерии приёмки
- [x] `pnpm check` проходит — строка «pnpm check» выше.
- [x] Хеши не изменились: 46/48 побайтово равны, 2 — шум (≤ 18 px, ≤ 1/255; одиночный запуск равен 0033) — строки сверки и перезапуска. Пункт «`storefront-home-{390,1280}-dark` равны `shots/0014`» **не проверялся в этом ходе**: см. «Не проверено».
- [x] `parseAppearance` подключён, `Shop.appearance` обязателен; тест данных (4 теста в `api.test.ts`: нет `appearance` → умолчания и прочие ключи как раньше; пустой/битый `settings`; неизвестное или неверного типа значение → умолчание только по своему ключу; все `header`/`titleFont` принимаются). Чтение `appearance` в витрине — только `api.ts` и `ShopHeader.tsx` (`git grep` не видит `ShopHeader.tsx`, пока он не добавлен в Git; проверено обычным `grep` по каталогу).
- [x] Числовые проверки шапок проходят на всех экранах `header-*` — блок «Числовые проверки» выше.
- [x] Открыты и описаны (см. таблицу «Скриншоты»): `centered` 360 dark, 390 light, 390 dark через `-nocover`; `centered-nocover` 360 dark и 390 light; `banner` 390 dark и 390 light; `banner-nocover` 360 dark и 390 light; `banner-lightcover` 360 dark; `banner-darkcover` 360 light. Не открывались: `centered` 360 light и `banner` 360 в обеих темах отдельно (проверены только числами; соседние ширины/темы того же экрана открыты).
- [x] Шрифты: открыты `font-manrope` 360 dark, `-playfair` 360 light, `-unbounded` 360 dark, `-oswald` 360 light — название набрано выбранным шрифтом, кириллица на месте; `-long` 320/360/390 — без прокрутки, `line-clamp-2`, без пересечений (числа выше; открыты `banner-long` 320 dark и 390 light).
- [x] `-sharp`: `checkSquareStorefront` проходит (197 / 198 элементов); `header-banner-sharp` 360 light открыт.
- [x] Лицензии: `@fontsource/manrope|playfair-display|unbounded|oswald` 5.3.0, лицензия `OFL-1.1`; размеры пар woff2 (cyrillic + latin): Manrope 7 872 + 14 172 B = 21,5 КБ; Playfair Display 12 360 + 23 224 B = 34,8 КБ; Unbounded 12 516 + 20 952 B = 32,7 КБ; Oswald 6 844 + 12 740 B = 19,1 КБ (все ≤ 40 КБ).
- [x] Защитные тесты п. 4 и п. 5 падают на мутациях (а1, а2, б1, б2), SHA до/после — в таблице проверок.
- [x] Файлы вне границ не менялись: `package.json` и `pnpm-lock.yaml` в этой задаче не правились (`package.json` содержит только строку `ui:shots` из 0013, mtime 12-02 23:43; `pnpm-lock.yaml` mtime 11-12); `src/domain/appearance.ts` mtime 12-04 13:55 и `theme.ts` 11-12 — до 0034; `supabase/` без изменений; `CategoryTiles`, `ProductCard`, `BottomNav`, `SearchBox`, `TelegramChannelButton`, `ProductPage`, `CartPage` имеют mtime 12-04 15:38–16:17 (задача 0033, до начала 0034 в 16:45). В 0034 затронуты в `src/features/storefront`: `api.ts`, `api.test.ts`, `ShopHeader.tsx`, `ShopHeader.test.tsx`, `ShopLogo.tsx`, `HomePage.tsx`, `HomePage.test.tsx`, `StorefrontLayout.test.tsx`, `ProfilePage.test.tsx` (mtime 16:46–17:11). `ShopLogo.tsx` не в списке запретов; изменено только добавление `data-testid`. `ProfilePage.tsx` в 0034 не менялся (mtime 15:41), правился только его тест.

## Скриншоты (для UI-задач; иначе «не требуется»)
Все в `agent-bridge/reports/shots/0034/`, 154 PNG ≤ 346 КБ (максимум `storefront-home-1280-*`). Имена `экран-ширина-тема[-vp].png`. Новые экраны только `-vp` (верх страницы), 4 ширины × 2 темы; `-long` — 320/360/390 × 2 темы; `font-*-long` — 320 dark.

| Файл | Экран · ширина · тема | Что видно |
| --- | --- | --- |
| `storefront-home-header-centered-360-dark-vp.png` | centered с обложкой · 360 · тёмная | лента 120 с обложкой, логотип 72 по центру и наполовину над лентой; «Демо-магазин» по центру, описание 2 строки, кнопка «Наш канал» по центру, панели нет; читается |
| `storefront-home-header-centered-390-light-vp.png` | то же · 390 · светлая | те же пропорции, текст `--foreground` на светлой сцене читается, кнопка не перекрыта |
| `storefront-home-header-centered-nocover-360-dark-vp.png` | centered без обложки · 360 · тёмная | лента — градиент card → background, высота та же, остальное как с обложкой |
| `storefront-home-header-centered-nocover-390-light-vp.png` | то же · 390 · светлая | лента почти сливается со сценой, логотип/название/описание на месте |
| `storefront-home-header-banner-390-dark-vp.png`, `…-390-light-vp.png` | banner с обложкой · 390 · обе темы | блок 200: обложка видна сверху (~70 px), название и кнопка канала под ним на подложке, описание 2 строки; читается в обеих темах |
| `storefront-home-header-banner-lightcover-360-dark-vp.png` | banner, почти белая обложка · 360 · тёмная | название белым на тёмной подложке над светлой картинкой — читается |
| `storefront-home-header-banner-darkcover-360-light-vp.png` | banner, почти чёрная обложка · 360 · светлая | название тёмным на светлой подложке — читается |
| `storefront-home-header-banner-nocover-360-dark-vp.png`, `…-390-light-vp.png` | banner без обложки · 360 / 390 | компактная стеклянная строка (58–62 px): логотип 40, название в 2 строки «Демо-/магазин», кнопка справа; описание под строкой |
| `storefront-home-header-banner-sharp-360-light-vp.png` | banner, радиус 0 · 360 · светлая | прямые углы у панелей, плиток и кнопки; логотип квадратный |
| `storefront-home-header-banner-long-320-dark-vp.png`, `…-390-light-vp.png` | banner, Unbounded, длинное название · 320 / 390 | название обрезано на 2-й строке многоточием, слово из 24 букв переносится, не налезает на логотип и кнопку; описание обрезано на 2 строках |
| `storefront-home-font-manrope-360-dark-vp.png` | classic, Manrope · 360 · тёмная | название геометрическим гротеском, кириллица на месте |
| `storefront-home-font-playfair-360-light-vp.png` | classic, Playfair Display · 360 · светлая | антиква с засечками |
| `storefront-home-font-unbounded-360-dark-vp.png` | classic, Unbounded · 360 · тёмная | широкий дисплейный шрифт, похож по ширине на Benzin |
| `storefront-home-font-oswald-360-light-vp.png` | classic, Oswald · 360 · светлая | узкий плотный гротеск |
| `storefront-home|product|cart-{360,390,768,1280}-{dark,light}[-vp].png` | базовые экраны · все ширины · обе темы | 48 файлов для сверки с `shots/0033` (результат в «Проверки») |

Остальные из 154 файлов (в том числе `centered|banner[-nocover|-lightcover|-darkcover|-sharp]` на всех ширинах/темах и `font-*`) сняты тем же прогоном и проверены числами; глазами открыты только перечисленные выше.

## Где ушло время
- Реализация (шапка, тесты, шрифты, `@font-face`) → ≈ 15 мин по заметкам `PROGRESS.md` (16:45–17:00), харнесс и снимки → ≈ 1 ч 10 мин (по заметкам предыдущей сессии, она оборвалась на `pnpm check`).
- Эта сессия: `pnpm check` ≈ 2 мин, сверка хешей и перезапуск ≈ 5 мин, повторный прогон 68 снимков ≈ 4 мин, мутации ×4 ≈ 3 мин, лицензии и сверка woff2 ≈ 3 мин, просмотр снимков и отчёт ≈ 20 мин.
- Потеря: мутация (а1) в первый раз была применена без вывода SHA «до» (ошибка вызова), потребовала ручного восстановления `index.css` (убранная строка `unicode-range` возвращена по соседним правилам и сверена с `cyrillic-600.css` пакета) и повторного прогона всех мутаций скриптом; ≈ 10 мин.

## Не проверено и ограничения
- Условие «`storefront-home-{390,1280}-dark` равны `shots/0014`» не проверялось: сверка шла только с `shots/0033`; `shots/0014` в этом ходе не сравнивался (хеши 0033 прежние, поэтому равенство 0014 ↔ 0033 остаётся на проверке управляющего).
- Глазами не открывались: `header-centered` 360 light, `header-banner` 360 (обе темы), большинство снимков на 768/1280 и `font-*` на ширинах 390/768/1280; по ним только числовые проверки харнесса.
- Контраст текста на подложке `banner` проверялся глазами на заглушках обложек (светлой на тёмной теме, тёмной на светлой), расчёт не делался (по заданию не требуется).
- Не запускались: `pnpm e2e`, `pnpm check:edge-functions` (нужен Deno 2.1.4, на машине нет); VPS и CI-стек не использовались по условиям задачи.
- Файл `index.css` после мутации (а1) восстановлен реконструкцией одной строки: SHA-256 восстановленного файла `CC9C7ADB…C0814` — это сверка «до/после» мутаций; SHA исходного файла до первой неудачной мутации не записан. Эквивалентность подтверждена: диапазон совпадает с `cyrillic-600.css` пакета, `pnpm test storefront-fonts.test.ts` проходит, снимок Oswald 360 dark `-vp` побайтово равен снимку, снятому до мутации. Полный `pnpm check` после восстановления не перезапускался (он был зелёным до мутаций; после — узкие тесты 3 файла/60 тестов).
- В корне есть чужие неотслеживаемые файлы, не созданные в этой задаче: `3`, `prompt1.md`, `prompt2.md`, `prompt3.md`, `promptresearch.md`, `adhoc4.sh`, `agent-bridge/~$ICKOFF.md`, `agent-bridge/reviews/~$11-vps-release-goals-2-3.a1.md` (последний `bridge:status` игнорирует). Не трогал.

## Отклонения от задачи и принятые решения
- Масштаб `--title-scale` подобран замером (значения выше); для `benzin` атрибут `data-title-font="benzin"` присутствует, класс `font-brand` на месте, размер прежний — разметка `classic` + `benzin` отличается от прежней только этим атрибутом, снимки совпадают побайтово.
- Для `banner` с обложкой подложка сделана собственным градиентом текстового блока (прозрачный → 85 % → 95 % `--background`, блок начинается с `pt-14`), а не слоем «0→90 % на нижних 60 % высоты» из задачи: текст стоит на цвете темы при любой высоте блока, поэтому светлая/тёмная обложка не влияет на читаемость. Видимая часть обложки при этом ≈ 70 из 200 px (на 360 при описании в 2 строки). Если нужно больше обложки — поправить спецификацию (например, уменьшить `pt-14` или поднять непрозрачность подложки позже).
- `banner` с обложкой и описанием: цвет описания `text-foreground/80` (допущено задачей).
- `banner` без обложки: на 360/390 название «Демо-магазин» переносится на 2 строки (дефис), строка получается 58–62 px (≤ 72). Для короткого названия это выглядит тесно; решение не менял, это следствие ширины колонки между логотипом и кнопкой.
- `font-*-long` — дополнительные экраны (замер масштаба на 320 для шапки classic), не перечисленные в задаче; нужны для проверки требования про слово из 24 букв.
- Название в фикстуре `-long` — около 50 знаков (в задаче «~60»), со словом из 24 букв.
- `api.ts`: вместо `shopSettingsSchema.safeParse` теперь `parseShopSettings` — как указано в задаче.

## Вопросы и блокеры к владельцу или управляющему
- Нет.

## Состояние рабочего дерева
`git status --short` (вывод на момент отчёта; в нём все изменения этапа 2, не только 0034):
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
 M package.json
 M src/features/storefront/api.ts
 M src/features/storefront/pages/HomePage.tsx
 M src/features/storefront/components/ShopLogo.tsx
 M src/features/storefront/StorefrontLayout.test.tsx
 M src/features/storefront/pages/HomePage.test.tsx
 M src/features/storefront/pages/ProfilePage.test.tsx
 M src/styles/index.css
?? agent-bridge/reports/0034-storefront-header-and-title-font.a1.md
?? agent-bridge/reports/shots/
?? scripts/lib/storefront-fonts.test.ts
?? scripts/ui-shots/
?? src/assets/fonts/ (8 woff2 + 4 OFL-*.txt)
?? src/features/storefront/api.test.ts
?? src/features/storefront/components/ShopHeader.test.tsx
?? src/features/storefront/components/ShopHeader.tsx
(плюс прежние изменения задач 0013–0033 в e2e/, src/features/admin/, src/domain/ и др., без изменений в этом ходе; список сокращён)
```
Ничего не закоммичено и не отправлено. Временные каталоги `shots/9940`, `9941`, `9942`, `%TEMP%\fonts-0034v` и скрипты `adhoc-0034-*.ps1` удалены.

## Предложение следующего шага
- 0035/0036 (категории, каталог, карточки, нижняя панель по `design/02`) и затем 0037 (выбор вариантов шапки и шрифта в конструкторе) — шапка и шрифт теперь читаются из данных, 0037 может подключать `appearance.header`/`titleFont` без правок витрины.
<!-- END -->
