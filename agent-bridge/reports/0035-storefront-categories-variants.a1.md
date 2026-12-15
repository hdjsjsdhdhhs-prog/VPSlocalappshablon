---
task: "0035"
attempt: 1
result: done
created: 2026-12-04
---

# Отчёт по задаче 0035, попытка 1

## Итог одной строкой
Витрина рисует категории в трёх видах по `shop.appearance.categories` (`tiles` — без изменений, `chips`, `icons`), в редакторе категорий при `chips` у каждой строки стоит пометка «В выбранном стиле не используется». `pnpm check` зелёный, `admin-categories` побайтово равен снимкам до правок (8 из 8), `storefront-home|product|cart` — 46 из 48 (2 — шум рендера, одиночный запуск равен 0033).

## Что сделано
- `CategoryRail.tsx` — общая лента `chips` и `icons`: один `ul[aria-label="Категории"]`, `overflow-x-auto`, скрытая полоса (`scrollbar-none`), `overscroll-x-contain`, `snap-x snap-proximity scroll-px-4`, `px-4`; вертикальные отступы `pt-2 pb-4` гасятся отрицательными полями (ритм страницы тот же), кольцо фокуса и тени не обрезаются. `reveal-pressed.ts` — прокрутка ленты к нажатому элементу (на монтировании и при смене выбора).
- `CategoryChips.tsx` (+ скелет): «Все» первым (`onSelect(null)`), чип высотой 44 (`h-11`), `rounded-(--sf-radius-pill)`, `text-sm font-medium`, одна строка, `truncate` + `max-w-64` + `title`; активный — `bg-primary text-primary-foreground border-primary` без `glass-panel` (нет блика под заливкой), остальные — `glass-panel text-foreground/85`. Картинок нет; пустой список — ничего не рисуется.
- `CategoryIcons.tsx` (+ скелет): кнопка-столбик 72 px (`w-18`), фото 64×64 в `rounded-(--sf-radius-pill)` (`aria-hidden`, кнопку называет подпись), подпись `text-xs`, по центру, `line-clamp-2 break-words`; без фото — плашка той же формы с первой заглавной буквой на `bg-muted text-muted-foreground`; активный — `ring-2 ring-(--glass-accent-edge)` и `text-foreground`, обычный — `ring-1 ring-(--glass-edge)` и `text-foreground/85`; «Все» нет.
- `CategoryPicker.tsx` — `switch` по `CategoryStyle` (умолчание — `CategoryTiles`) и `CategoryPickerSkeleton` (у плиток прежний `ProductGridSkeleton count={4}`). `HomePage` использует их и читает `shop.appearance.categories`; остальное в `HomePage` не менялось.
- Админка: `CategoriesPage` — при `parseAppearance(shop.settings).categories === 'chips'` picker и `<p id="category-photo-unused-<id>" data-testid="category-photo-unused">` лежат в одной обёртке `flex-col`; при `tiles`/`icons`/без `appearance` разметка строки прежняя (picker прямо в строке). `ImagePicker` получил необязательный проп `describedBy` (`aria-describedby` на кнопку «Загрузить/Заменить» и на поле файла); без него разметка не меняется.
- Харнесс: `StorefrontScenario.categories` и `manyCategories` (14 категорий: «Чай», «Кофе», «Посуда» + 11; длинные названия, одна без фото, одно слово из 27 букв), `categoryImageRequests` в `_summary.json` и `expectNoCategoryImages` у экранов `chips`, экраны (10 витрины + 2 админки), числовые проверки.

## Изменённые файлы
Файлы 0035 (остальное в дереве — задачи 0013–0034):
- новые: `src/features/storefront/components/{CategoryRail,CategoryChips,CategoryIcons,CategoryPicker}.tsx`, `reveal-pressed.ts`, тесты `CategoryChips.test.tsx`, `CategoryIcons.test.tsx`; `src/features/admin/pages/CategoriesPage.test.tsx`
- `src/features/storefront/pages/HomePage.tsx`, `HomePage.test.tsx` — выбор вида; тест: выбор вида, `?category=`, скелеты, `showCategories` выкл.; мок `useCategories` умеет состояние загрузки
- `src/features/admin/pages/CategoriesPage.tsx`, `src/features/admin/components/ImagePicker.tsx` — пометка и `describedBy`
- `scripts/ui-shots/{fixtures,screens,run,summary,mock.test}.ts` — сценарий данных, экраны, проверки, тест харнесса
- `agent-bridge/reports/shots/0035/` — 152 PNG + `_summary.json`

## Проверки (только реально выполненные)
| Команда | Результат |
| --- | --- |
| `pnpm test` для `CategoryChips.test.tsx`, `CategoryIcons.test.tsx` (первый запуск) | 2 файла, 22 теста прошли |
| `pnpm test` для `HomePage.test.tsx`, `CategoriesPage.test.tsx` | 2 файла прошли (HomePage 16 тестов, из них 6 новых; CategoriesPage 7 тестов) |
| `pnpm test scripts/ui-shots` | 5 файлов, 97 тестов прошли |
| `pnpm check` (после выноса `revealPressed` в отдельный файл — финальное дерево) | lint без ошибок и без предупреждений, typecheck чист, 96 файлов / 1633 теста прошли, `check:tenant-names` ок. Первый прогон показал одно предупреждение `react-refresh/only-export-components`; исправлено, второй прогон чист |
| `pnpm ui:shots --task 0035 --screens <12 новых + storefront-home,product,cart + admin-categories> --widths 360,390,768,1280 --theme both --viewport` | 152 снимка: `ok 152, withFindings 0, horizontalScroll 0, consoleErrors 0, pageErrors 0, unmockedRequests 0, externalRequests 0, oversize 0`, `failedToShoot` пуст |
| Сверка SHA-256 `storefront-home|product|cart` (48 пар) `0035` ↔ `0034` | равны 46; различаются `storefront-cart-360-light.png` и `storefront-cart-768-dark-vp.png` |
| Одиночный перезапуск `ui:shots --task 9952 --screens storefront-cart --widths 360,768 --theme both --viewport` (каталог удалён) | оба файла побайтово равны `0033`; `768-dark-vp` равен и `0034`. Попиксельно `0035` ↔ `0034`: 18 px и 8 px, максимум 1/255 (в пределах «≤ 10 px и ≤ 2/255» для 768; для 360-light 18 px — тот же известный шум корзины, что описан в отчёте 0034, одиночный запуск равен `0033`) |
| Сверка 48 пар `0035` ↔ `0033` | равны 46; различаются `storefront-cart-768-dark-vp.png` и `storefront-cart-768-light-vp.png` (шум одной и той же корзины на 768) |
| `storefront-home-{390,1280}-dark.png` ↔ `shots/0014` | оба равны |
| `admin-categories`: «до» — снимок на временно откатанном коде (`ImagePicker` без `describedBy`, пометка выключена; каталог `9951`, удалён), «после» — `0035`; 4 ширины × обычный и `-vp` | 8 пар, различий 0. SHA файлов до/после отката: `CategoriesPage.tsx` `B693B870…A5D9` → `B693B870…A5D9` (равны), `ImagePicker.tsx` `2C6C60AD…9DCD` → `2C6C60AD…9DCD` (равны) |
| Сверка `admin-categories` с `shots/0018` (последняя принятая база; `-vp` там нет) | 360, 390, 1280 равны; 768 не равен — снимок «до» (9951) тоже отличается от `0018` на 768, значит причина в задачах между 0018 и 0035, не в этой |
| Мутация (а): в `HomePage.tsx` `style={shop.appearance.categories}` → `style="tiles"` | `HomePage.test.tsx`: 3 теста упали (выбор `chips`, `icons`, скелеты); SHA до `4BD2518B…EAC3`, мутированный `1B69BBCA…8E65`, после отката `4BD2518B…EAC3` (равен) |
| Мутация (б): убрать чип «Все» из `CategoryChips.tsx` | `CategoryChips.test.tsx`: 4 теста упали; SHA до `1B8A1FBB…227B`, мутированный `3DF863FD…D4F3`, после отката `1B8A1FBB…227B` (равен) |
| Мутация (в): в `CategoriesPage.tsx` `=== 'chips'` → `!== 'chips'` | `CategoriesPage.test.tsx`: упали 6+ тестов (пометка при `chips` и отсутствие при остальных); SHA до `B693B870…A5D9`, мутированный `C4971F10…7D01`, после отката `B693B870…A5D9` (равен) |
| `CategoryTiles.tsx` SHA-256 | до задачи и в конце: `06451918B72CCC1C682B7E6F11E2B9FED37AC7F2D9A1594CD8740D599DBF9C2E` (равны) |

**Числовые проверки харнесса** (все прошли; значения из прогона, тёмная тема 360 — на остальных ширинах те же, если не указано):
- `chips`: чипов 4 (Все + 3), высота чипа min = max = 44, нажатых 1, картинок внутри чипов 0, запросов фото категорий 0, целей меньше 44×44 — 0, `overflow-x: auto`, полоса прокрутки скрыта, `scroll-snap` по x, прокрутка страницы 0.
- `chips-many`: чипов 15, высота 44, лента шире своей рамки на 1968 px (прокручена на 1968), выбранный чип внутри ленты с запасом 16 px; страница не прокручивается.
- `chips-sharp` (радиус 0, 15 чипов): `checkSquareStorefront` — проверено 227 элементов, исключено `[data-round]` 0, скруглённых углов нет.
- `icons`: 3 иконки, ширина элемента 72, фото 64×64, радиус фото 1400 px (круг ≥ 32), плашек с буквой 0, подпись 1 строка, целей < 44×44 — 0.
- `icons-many`: 14 иконок, плашек с буквой 1, подпись до 2 строк, лента шире рамки на 836 px и прокручена на 836, выбранная иконка внутри ленты с запасом 16.
- `icons-sharp` (14 иконок): радиус фото 0, `checkSquareStorefront` — проверено 265 элементов, `[data-round]` 0.
- `*-focus` (клавиша Tab до первого элемента): `:focus-visible` = 1, запас от элемента до верха ленты 8 px, до низа 16 px, до левого края 16 px (кольцо 2 px + отступ 2 px = 4 px — не обрезано).
- `admin-categories-chips`: строк 4, пометок 4, элементов с `aria-describedby` на пометку 8 (кнопка и поле файла на каждую строку), текст пометки ровно по спецификации, прокрутки 0. `admin-categories-icons`: пометок 0, `aria-describedby` 0.
- `_summary.json`: у всех 10 экранов витрины `smallTargets` не больше, чем у `storefront-home` на той же ширине/теме/режиме (7 на 360/390/768, 0 на 1280; у лент собственных мелких целей 0); `categoryImageRequests` у экранов `chips` пусто, у `icons` — файлы `category-*.jpg`; у `admin-categories`, `-chips`, `-icons` `smallTargets` 0/2, как у прежнего `admin-categories`.

## Критерии приёмки
- [x] `pnpm check` проходит — строка «pnpm check».
- [x] Хеши: `storefront-home|product|cart` 46/48 равны `0034` (2 — шум, описано выше), `admin-categories` 8/8 равны «до», `home 390/1280 dark` равны `0014`, `CategoryTiles.tsx` не менялся (SHA выше).
- [x] Чтение `appearance` в витрине (обычный `grep` по каталогу, без тестов): `api.ts`, `ShopHeader.tsx`, `HomePage.tsx` и `CategoryPicker.tsx` (тип `CategoryStyle`); каталог, карточки, нижняя панель про `appearance` не знают.
- [x] Числовые проверки п. 5 проходят на всех 12 новых экранах (значения выше).
- [x] Снимки открыты и описаны (см. таблицу): `chips`, `chips-selected`, `chips-many`, `chips-sharp`, `icons`, `icons-selected`, `icons-many`, `icons-sharp` на 360/390 в обеих темах — не все 32 комбинации, а по одной-две на каждый экран с обеими темами и обеими ширинами в сумме (список в таблице); остальные проверены только числами. Один кадр с фокусом на первом элементе по Tab — `chips-focus` и `icons-focus` (360 dark, 390 light).
- [x] `admin-categories-chips` открыт на 360 (vp) и 1280: пометка видна у каждой строки, поле фото рабочее (кнопки «Заменить/Загрузить/Удалить» на месте); `admin-categories-icons` (360 vp) — пометки нет.
- [x] Тесты п. 4 проходят; мутации (а)–(в) роняют их, SHA до/после — в таблице.
- [x] Не менялись (проверено временем файлов, ни один не новее начала 0035 в 18:00): `package.json` (12-02 23:43, только строка `ui:shots` из 0013), `pnpm-lock.yaml` (11-12), `supabase/`, `src/domain/**` (`appearance.ts` 13:55, `theme.ts` 11-12), `src/components/ui/*`, `src/features/admin/save-bar/*`, `CategoryTiles.tsx` (SHA), `ProductCard`, `BottomNav`, `SearchBox`, `TelegramChannelButton`, страницы товара/корзины/профиля (mtime 15:38–16:17, до 0035). `ShopHeader.tsx` — mtime 18:08, но это откат моей проверочной мутации задачи 0034 (перезапись тем же содержимым); SHA `A0181C89…B487A` совпадает со значением из отчёта 0034. Остальные админские страницы не менялись; тронуты только `CategoriesPage.tsx` и `ImagePicker.tsx` (по задаче).

## Скриншоты (для UI-задач; иначе «не требуется»)
Все в `agent-bridge/reports/shots/0035/`, 152 PNG ≤ 346 КБ. Витринные новые экраны только `-vp`, 4 ширины × 2 темы; `admin-categories*` — обычный и `-vp` на 4 ширинах; `storefront-home|product|cart` — как в 0034 (обычные и `-vp`).

| Файл | Экран · ширина · тема | Что видно |
| --- | --- | --- |
| `storefront-home-categories-chips-360-light-vp.png` | chips · 360 · светлая | «Все» залит зелёным `--primary`, «Чай», «Кофе», «Посуда» — светлое стекло; чипы одной высоты, лента выровнена с полем поиска |
| `storefront-home-categories-chips-selected-390-light-vp.png`, `…-selected-360-dark-vp.png` | chips, выбран «Чай» · 390 светлая / 360 тёмная | «Чай» залит `--primary` (золото на тёмной, зелёный на светлой), текст читается; «Все» обычный; рядом «Все товары» и заголовок списка «Чай» |
| `storefront-home-categories-chips-many-390-light-vp.png`, `…-many-360-dark-vp.png` | chips, 15 чипов, выбрана последняя | лента прокручена до конца: выбранный «Новинки месяца» целиком, отступ справа 16 px, слева виден обрезанный соседний чип «Аксессуары для заваривания»; страница не сдвинута |
| `storefront-home-categories-chips-sharp-360-light-vp.png`, `…-sharp-390-dark-vp.png` | chips, радиус 0 | чипы, поиск и панели прямоугольные; длинное название у границы экрана обрезается самой лентой |
| `storefront-home-categories-chips-focus-360-dark-vp.png` | chips · 360 · тёмная | фокус Tab на «Все»: двойное кольцо вокруг залитого чипа целиком, не обрезано лентой |
| `storefront-home-categories-icons-390-dark-vp.png` | icons · 390 · тёмная | три круглые фото-иконки 64 px с подписями «Чай», «Кофе», «Посуда» под ними, по центру |
| `storefront-home-categories-icons-selected-360-light-vp.png`, `…-selected-360-dark-vp.png` | icons, выбран «Кофе» · 360 | у «Кофе» кольцо толще (2 px, цвет акцента) и подпись жирнее/ярче; на светлой кольцо бледно-зелёное — заметно, но спокойно (см. «Отклонения») |
| `storefront-home-categories-icons-many-390-light-vp.png`, `…-many-360-dark-vp.png` | icons, 14 категорий, выбрана последняя | лента прокручена к «Новинки месяца» (с кольцом), справа отступ 16 px; подписи «Рентгеноэле / ктрокарди…» и «Аксессуары для…» в 2 строки с многоточием |
| `storefront-home-categories-icons-sharp-390-light-vp.png`, `…-sharp-360-dark-vp.png` | icons, радиус 0 | фото квадратные, подписи в 2 строки; рядом круглых форм нет |
| `storefront-home-categories-icons-focus-360-dark-vp.png`, `…-focus-390-light-vp.png` | icons · фокус Tab на первой | кольцо вокруг всей кнопки (фото и подпись), не обрезано лентой |
| `admin-categories-chips-1280.png`, `admin-categories-chips-360-vp.png` | админка, категории, вид «чипы» | под фото каждой строки `text-xs` «В выбранном стиле не используется»; «Заменить/Удалить», поля и действия на месте; раскладка строки та же, что без пометки (`admin-categories-icons-1280.png`), строка выше на высоту пометки |
| `admin-categories-icons-360-vp.png` | админка, категории, вид «иконки» | пометки нет, строка как в `admin-categories` |

Остальные из 152 снимков (в том числе светлая тема `-many`/`-focus` и ширины 768/1280) сняты тем же прогоном и проверены числами; глазами открыты только перечисленные выше. Снимки пробного прогона (`9950`: 360 dark) открывались до основного, каталог удалён.

## Где ушло время
- Чтение кода, компоненты, тесты → ≈ 55 мин.
- Харнесс (сценарий, проверки, 12 экранов, тест) → ≈ 30 мин; пробный прогон 12 экранов ≈ 2 мин; полный прогон 152 снимков ≈ 8 мин.
- Базовые снимки `admin-categories` на откатанном коде и сверка хешей ≈ 8 мин; мутации ×3 ≈ 3 мин (+ 6 мин на исправление скриптов: кириллица в `.ps1` без BOM читалась как «умные кавычки»); `pnpm check` ×2 ≈ 5 мин.
- Просмотр снимков и отчёт ≈ 20 мин.

## Не проверено и ограничения
- Глазами не открывались: светлая тема у `chips-many`/`icons-many` на 360, тёмная на 390 у `chips-selected`, `chips-many`, `icons-selected`, 768/1280 для всех новых экранов — только числовые проверки харнесса.
- Реальные устройства, свайп пальцем и инерция прокрутки, `scroll-snap` на iOS Safari не проверялись (Chromium под Playwright); видимость полосы прокрутки проверена вычисленным `scrollbar-width: none`.
- Не запускались: `pnpm e2e` (нужен локальный Supabase), `pnpm check:edge-functions` (нужен Deno 2.1.4). VPS не использовался.
- Контраст `--primary-foreground` на `--primary` не пересчитывался (по заданию — токены проверены в 0031); активное кольцо иконки `--glass-accent-edge` отдельно на контраст не измерялось.
- `admin-categories` на 768 не равен снимку `0018` — причина вне этой задачи (см. таблицу), но чем именно вызвано расхождение, я не выяснял.
- В корне есть чужие неотслеживаемые файлы, не созданные в этой задаче (`3`, `prompt1–3.md`, `promptresearch.md`, `adhoc4.sh`, `~$`-файлы Word); не трогал.

## Отклонения от задачи и принятые решения
- **Прокрутка к выбранному.** Вместо `scrollIntoView({ inline: 'nearest', block: 'nearest' })` лента сама двигает свой `scrollLeft` (`reveal-pressed.ts`): `scrollIntoView` дёрнул бы и страницу, если лента на глубоких магазинах оказалась бы ниже экрана при загрузке. Поведение «ближайшая позиция, без плавности, запас 16 px» сохранено; тест не зависит от наличия метода в jsdom.
- **Активное состояние иконок.** Сделано точно по заданию (`ring-2 ring-(--glass-accent-edge)`), но `--glass-accent-edge` в стеклянном режиме — 45 % от `--primary`, поэтому на светлой теме кольцо бледное. Состояние заметно (толщина кольца 2 px против 1 px и более яркая подпись), но не бросается в глаза. Если нужен сильнее, замените на `ring-(--primary)` в спецификации — правка в одной строке `CategoryIcons.tsx`.
- **Активный чип без `glass-panel`.** Чтобы блик стекла не лёг под заливку `--primary`, активный чип — обычная заливка с границей `--primary`; размер, граница (1 px) и вес те же, раскладка не прыгает.
- **Админка.** Пометка стоит под фото внутри обёртки `flex-col` (только при `chips`). На 1280 сравнил `admin-categories-chips-1280.png` с `admin-categories-icons-1280.png`: расположение элементов в строке то же (действия и там и там на второй линии), строка выше на высоту пометки (≈ 16 px); на 360 пометка стоит между picker и полями.
- **`aria-describedby`.** Повешен и на кнопку «Загрузить/Заменить», и на `input[type=file]` (8 элементов на 4 строки), чтобы пометка читалась с любым из них.
- `chips-sharp` и `icons-sharp` снимаются на наборе из 14 категорий (а не из 3), чтобы квадратная форма проверялась и на плашке с буквой, и на длинных названиях.
- Добавлены экраны `*-focus` (по пожеланию задачи) и поле `categoryImageRequests`/флаг `expectNoCategoryImages` в харнессе — нужны для проверки «фото категорий не запрашиваются».

## Вопросы и блокеры к владельцу или управляющему
- Нет.

## Состояние рабочего дерева
`git status --short` — ниже строки, относящиеся к 0035 (в дереве есть и изменения задач 0013–0034, без изменений в этом ходе; список сокращён):
```
 M src/features/storefront/pages/HomePage.tsx
 M src/features/storefront/pages/HomePage.test.tsx
 M src/features/admin/pages/CategoriesPage.tsx
 M src/features/admin/components/ImagePicker.tsx
?? agent-bridge/reports/0035-storefront-categories-variants.a1.md
?? agent-bridge/reports/shots/            (в нём 0035/)
?? scripts/ui-shots/                      (fixtures.ts, screens.ts, run.ts, summary.ts, mock.test.ts правлены)
?? src/features/storefront/components/CategoryChips.test.tsx
?? src/features/storefront/components/CategoryChips.tsx
?? src/features/storefront/components/CategoryIcons.test.tsx
?? src/features/storefront/components/CategoryIcons.tsx
?? src/features/storefront/components/CategoryPicker.tsx
?? src/features/storefront/components/CategoryRail.tsx
?? src/features/storefront/components/reveal-pressed.ts
?? src/features/admin/pages/CategoriesPage.test.tsx
```
Ничего не закоммичено и не отправлено. Временные каталоги `shots/9950`, `9951`, `9952` и скрипты `adhoc-0035-*.ps1` удалены.

## Предложение следующего шага
- 0036 (каталог товаров: `grid` / `list` / `large` по `appearance.catalog`) и 0037 (выбор вариантов шапки, шрифта и категорий в конструкторе). Вид категорий и шапки уже читаются из данных, конструктору достаточно записывать `appearance`.
<!-- END -->
