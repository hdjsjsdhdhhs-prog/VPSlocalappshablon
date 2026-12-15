---
id: "0039"
title: Витрина с вариантами: подложка banner, флаги в предпросмотре, матрица сочетаний (тест + снимки)
created: 2026-12-04
owner_approval: none
---

# Задача 0039: UX-5, часть 9 — проверка всех сочетаний вариантов + две малые правки

`owner_approval: none` — только код, тесты и снимки харнесса; на VPS не заходить, миграций нет.

## Цель
Закрыть UX-5 перед выкаткой R2. Три результата, один отчёт: (1) подложка шапки `banner` с обложкой оставляет обложку **видимой** и текст читаемым; (2) живой предпросмотр учитывает сохранённые флаги «Показывать категории» / «Показывать блок „О магазине“»; (3) доказано, что **все 27 сочетаний** «шапка × категории × каталог» работают (тест) и ключевые сочетания выглядят правильно на 360/390/768/1280, в светлой и тёмной теме, при радиусе 0 / 14 / 28 (снимки) — включая страницы, которые варианты не должны ломать: товар, лист выбора вкуса, профиль, баннер DEMO.

## Контекст
- Прежние решения, из которых исходим (`CONTEXT.md`): подложка `banner` сейчас `from-transparent via-background/85 via-30% to-background/95 … pt-14` (`ShopHeader.tsx`, функция `BannerHeader`, ветка `cover`); из 200 px обложки видны ~70 (вердикты 0034 и 0038). Читаемость текста держится на цвете темы, а не на картинке (белая обложка под тёмной темой и чёрная под светлой — читаемы): это свойство **сохранить**.
- `HomePage.tsx` читает `shop.settings.showCategories` и `shop.settings.showInfo` (строки ≈ 49–62, 110). `previewShop(state)` в `src/features/admin/preview/preview-data.ts` сейчас кладёт `parseShopSettings({})` (всё включено). Сообщение предпросмотра — `src/features/admin/preview/parse-preview-message.ts` (`PreviewState`, `buildPreviewMessage`, `PREVIEW_LIMITS`), отправитель — `LivePreview.tsx`, источник сохранённых значений — `shop.settings` на странице `SettingsPage` (0038).
- Харнесс: `scripts/ui-shots` (`screens.ts`, образцы — экраны шапки 0034, категорий 0035, каталога 0036, `settingsAppearance`/`appearance`-опции сценария, `checkSquareStorefront`, `both(...)`, `vpOnly`/`themed`). Правила шума и сверки — `reports/0036-…`, `PLAYBOOK.md` §8.
- Базы «до» (снимки до правок): `agent-bridge/reports/shots/0038/` (`storefront-home|product|cart`, все `storefront-home-header-*`, `-categories-*`, `-catalog-*`, `admin-settings-variants-preview*`) — **сними отдельный набор `shots/9939` (временный) ДО правки кода** для сверки «баннер без обложки и прочие шапки не изменились»; удали его после работы. **Сними SHA-256 файлов витрины ДО правок** (для отчёта «до/после»): `ShopHeader.tsx`, `HomePage.tsx`, `StorefrontLayout.tsx`, `CatalogGrid.tsx`, `ProductCard.tsx`, `CategoryTiles.tsx`, `ThemeScope.tsx`, `src/styles/index.css` (в вердиктах 0037 и 0038 этого не было — обязательно).

## Дизайн-решения управляющего (выполнить как написано; отклонение — в отчёт)
**1. Подложка `banner` с обложкой (`BannerHeader`, ветка с обложкой).** Цель: видимая часть обложки ≥ ~110 из 200 px (раньше ~70), текст читается на любой обложке под любой темой. Способ — подбор по замеру, начинать с: контейнер подложки `pt-20` вместо `pt-14` **не добавлять высоту обложки** (высота обложки `h-50` остаётся), градиент `from-transparent via-background/60 via-40% to-background/90`, **плюс** к тексту (название, описание) добавить мягкую подложку **только под текстом**, если замер контраста не проходит: `bg-background/55` с `backdrop-blur-sm` на блоке текста (`rounded` по токену `--sf-radius-panel`) — не на всей ленте. Критерий — числовой (см. «Харнесс»): контраст названия и описания относительно **худших** обложек харнесса (`…-banner-lightcover` для тёмной темы и `…-banner-darkcover` для светлой) ≥ 4,5:1 для описания и ≥ 3:1 для названия (крупный текст), **считается по фактическим пикселям снимка** (медианный цвет фона под текстом из снимка и цвет текста из `getComputedStyle`; способ опиши в отчёте). Если подбор не укладывается за 4 попытки — оставь прежний вариант, опиши замеры и скажи, какие значения проверены (не «так красивее»). Ветка без обложки, `classic`, `centered` — **не менять** (хеши их снимков равны `shots/9939`).
**2. Флаги в предпросмотре.** `PreviewState` получает `settings: { showCategories: boolean; showInfo: boolean }` (в `PreviewShop` или рядом — по месту, по образцу существующих полей); `buildPreviewMessage` берёт значения из **сохранённого** `shop.settings` (через `parseShopSettings`), не из формы (на странице «Оформление» их не редактируют); `parsePreviewMessage` разбирает строго: не `boolean` → `true` (как умолчание витрины), лишние ключи отбрасываются; `previewShop` кладёт их в `shop.settings`. Тексты не добавляются. Предпросмотр у магазина с `showCategories: false` не показывает блок категорий, с `showInfo: false` — блок «О магазине»; у остальных — как сейчас (хеши экранов предпросмотра 0038 при включённых флагах равны).
**3. Матрица сочетаний — тест (jsdom).** Новый тест `src/features/storefront/pages/HomePage.variants.test.tsx` (или рядом с `CatalogGrid.test.tsx` — выбери место, повторяющее существующие хелперы): для каждого из 3 × 3 × 3 = 27 сочетаний `header × categories × catalog` и каждого из двух состояний (магазин с обложкой и без; не 54 рендера по очереди без нужды — можно `it.each`) рисуется `HomePage` в `ThemeScope`, и проверяется: нет исключений и предупреждений React в консоли (шпион `console.error` падает), есть `[data-header=…]` ровно выбранной шапки, есть **ровно один** вид категорий по выбранному (`category-tile` / чипы / `category-icon`; `showCategories: false` → ни одного), `product-grid[data-catalog=…]` выбранный и ≥ 1 карточка/строка товара, `h1` один. Плюс два пограничных случая: пустой список товаров и пустой список категорий для всех трёх видов (нет пустых рамок, нет исключений). Добавлять компоненты витрины **нельзя** — тест читает существующие.
**4. Матрица сочетаний — снимки.** Новые экраны харнесса (по шаблону существующих, `vpOnly`, `themed`, `expectWoff2: []`), сценарий — `appearance` через те же опции, что у экранов 0034–0036; названия и состав:
- `storefront-home-combo-a` — `header: banner`, `titleFont: oswald`, `categories: icons`, `catalog: list`, **с обложкой**;
- `storefront-home-combo-b` — `header: centered`, `titleFont: playfair`, `categories: chips`, `catalog: large`;
- `storefront-home-combo-c` — `header: banner` **без** обложки, `titleFont: unbounded`, `categories: tiles` (умолчание), `catalog: grid` (умолчание);
- `storefront-home-combo-a-sharp` и `-wide` (радиус 0 и 28; `checkSquareStorefront` на `-sharp`, как у экранов 0033) — только `combo-a`;
- `storefront-product-combo-a`, `storefront-profile-combo-a` (профиль — как он снимается в харнессе сегодня; если экрана нет — добавь по образцу других витринных), `storefront-cart-combo-a` — страницы, которые варианты не затрагивают: проверка «не сломалось» (радиус от токена, шрифт заголовков страницы — как прежде);
- лист выбора вкуса/варианта (`QuickAddSheet` или то, что открывается по «В корзину» у товара с вариантами — по харнессу 0021/0036; если сценария нет — создай, **без** новых компонентов) при `combo-a` и `-sharp`: проверка `checkSquareStorefront` на листе;
- баннер DEMO витрины (режим `mode: 'preview'` магазина с DEMO-плашкой — как он снимается в харнессе; если экрана нет — добавь) при `combo-a` и `-sharp` с `checkSquareStorefront`.
Ширины 360/390/768/1280, обе темы (`--theme both`), `--viewport`. Числовые проверки в `prepare` (падение при нарушении, значения печатаются): нет горизонтальной прокрутки страницы; у `combo-a` обложка видна ≥ 110 px из 200 (замер по `getBoundingClientRect` текста и подложки или по пикселям — опиши способ); контраст названия/описания по п. 1; `checkSquareStorefront` на `-sharp`; у `combo-b` в `large` на 360/390 — одна колонка, на 768/1280 — две; у `combo-a` `list` — одна колонка; `consoleErrors`, `pageErrors`, `unmockedRequests`, `externalRequests` = 0; `smallTargets` у новых экранов не больше, чем у ближайшего прежнего экрана с теми же элементами (витрина — без админских целей 44 × 44 для текста, но кнопки/иконки/чипы ≥ 44 на телефоне — `smallTargets` 0 у экранов `…-combo-*`, иначе — в отчёт с причиной).
**5. Экраны предпросмотра.** Добавь экран `admin-settings-variants-preview-nocat` (сценарий: `settings: { showCategories: false, showInfo: false }` + `appearance` как у `variants-preview`): в кадре **нет** `category-icon`/`category-tile`/чипов и нет блока «О магазине» (числовая проверка в `checkLivePreview`), снимки 360/390/768/1024/1280 `-vp`.

## Что сделать
1. До правок: SHA файлов витрины; набор `shots/9939` по списку «Снимки (сверка)» ниже.
2. Правка подложки `banner` (п. 1), с замерами — какие варианты пробовал и цифры.
3. Флаги в предпросмотре (п. 2) + тесты: `parsePreviewMessage` (флаги корректные / не `boolean` → `true` / лишние ключи), `BuilderPreviewPage` (при `showCategories: false` нет блока категорий; при `showInfo: false` нет «О магазине»), `LivePreview`/`SettingsPage` (сообщение несёт сохранённые флаги; после «Сохранить» страницы «Магазин и контакты» сообщение следует за обновлёнными — через `invalidate` кеша магазина; если это не так — отчёт: «как есть»).
4. Тест матрицы (п. 3).
5. Харнесс (п. 4–5) и снимки.
6. Мутации по одной, SHA до/после, откат: (а) в `BannerHeader` вернуть прежний градиент — упали числовые проверки обложки/контраста в харнессе (покажи вывод) **или** тест (если такого теста нет — запиши, что мутация поймана только харнессом); (б) в `previewShop` игнорировать присланные флаги — тест «нет блока категорий» упал; (в) в тесте матрицы: сломать выбор вида категорий в `HomePage` (временно поменять местами `chips`/`icons`) — тест матрицы упал. Все три мутации откатить; SHA `HomePage.tsx`, `ShopHeader.tsx`, `preview-data.ts` до и после мутаций — равны.

## Снимки (сверка), которые нужны
- До правок (`shots/9939`): `storefront-home`, `storefront-home-header-centered`, `…-header-centered-nocover`, `…-header-banner-nocover`, `…-header-classic`-эквивалент (`storefront-home`), `storefront-home-categories-*`, `storefront-home-catalog-*` на 360/390/768/1280, обе темы — **после** правки подложки эти кадры **равны** (кроме экранов `…-header-banner`, `…-banner-lightcover`, `…-banner-darkcover`, `…-banner-long` и новых `combo-a`, где подложка меняется ожидаемо — опиши отличия попиксельно: меняется только область подложки обложки).
- После: `pnpm ui:shots --task 0039 --screens storefront-home,storefront-product,storefront-cart,storefront-home-header-banner,storefront-home-header-banner-lightcover,storefront-home-header-banner-darkcover,storefront-home-header-banner-long,storefront-home-combo-a,storefront-home-combo-a-sharp,storefront-home-combo-a-wide,storefront-home-combo-b,storefront-home-combo-c,storefront-product-combo-a,storefront-profile-combo-a,storefront-cart-combo-a,<лист выбора и DEMO — как назовёшь>,admin-settings-variants-preview,admin-settings-variants-preview-nocat --widths 360,390,768,1280 --theme both --viewport` (для `admin-*` темы магазина — как у прежних экранов; 1024 — для двух экранов предпросмотра). Каждый PNG ≤ 400 КБ.
- Сверка SHA-256 (скрипт вне репозитория, правило шума): `storefront-home|product|cart` и `admin-settings-variants-preview` из `shots/0039` против `shots/0038` — **равны** (кроме `…-banner*`/`combo-*`, которых в `0038` нет); `storefront-home-header-centered*`, `…-banner-nocover`, `categories-*`, `catalog-*` — против `shots/9939`.

## Критерии приёмки
- [ ] `pnpm check` проходит без ошибок.
- [ ] Подложка `banner`: числа замеров (видимая обложка px, контраст названия и описания на худших обложках) в отчёте и в `prepare`; кадры без `banner` с обложкой равны `shots/9939`; текст читается — я смотрю `…-banner-lightcover` (тёмная тема) и `…-banner-darkcover` (светлая) на 360 и 390.
- [ ] Предпросмотр: сообщение несёт флаги из сохранённых настроек; экран `admin-settings-variants-preview-nocat` проходит проверки; хеши прежних экранов предпросмотра (флаги включены) равны `shots/0038`.
- [ ] Тест матрицы: 27 сочетаний × 2 состояния обложки + пустые списки — проходят; в консоли нет предупреждений React.
- [ ] Снимки `combo-a|b|c`, `-sharp`, `-wide`, товар/профиль/корзина/лист выбора/DEMO открыты и описаны; на `-sharp` — `checkSquareStorefront` проходит; нет горизонтальной прокрутки.
- [ ] SHA-256 файлов витрины до/после приведены; из файлов витрины изменён **только** `ShopHeader.tsx` (`BannerHeader`, ветка с обложкой); `HomePage.tsx`, `StorefrontLayout.tsx`, `CatalogGrid.tsx`, `ProductCard.tsx`, `CategoryTiles.tsx`, `ThemeScope.tsx`, `index.css` — **побайтово прежние**.
- [ ] Мутации (а)–(в) — по списку выше, SHA до/после.
- [ ] Не менялись: `package.json`, `pnpm-lock.yaml`, `supabase/`, `src/domain/**` (кроме добавления **ничего**), `src/components/ui/*`, `src/features/theme/**`, `src/features/admin/save-bar/*`.

## Границы
Не менять: схему `appearance`, расчёт тем, остальные компоненты витрины (кроме `BannerHeader`, ветка с обложкой), `src/lib/supabase.ts`, маршруты. Не добавлять npm-зависимости и внешние ресурсы. Названия тенантов и их товаров в `src/` не писать. Не коммитить, не пушить, на VPS не заходить. В файлах моста не писать значение старого Supabase ref. Временные каталоги снимков (`shots/99xx`) и `adhoc-*.ps1` удалять после работы. Мутации — по одной, с откатом и SHA до/после. Один `pnpm check` в конце (узко — `pnpm test <путь>`).

## Проверки, которые нужно выполнить и показать в отчёте
`pnpm test src/features/admin/preview src/features/storefront scripts` (узко), затем **один** `pnpm check`; снимки и сверка по списку выше; `_summary.json` (`horizontalScroll`, `consoleErrors`, `pageErrors`, `unmockedRequests`, `externalRequests`, `smallTargets`, `oversize`); мутации; `git status --short` по путям попытки; «Отклонения», «Где ушло время», «Не проверено».

## Дизайн
- Спецификация: `design/02-presets-and-variants.md` §3 (`banner`: 200 px, подложка снизу, читаемость текста), §4 (предпросмотр); `design/00-design-spec.md` §6.
- Состояния: светлая/тёмная тема магазина, радиус 0/14/28, обложка светлая/тёмная/нет, длинное название (24 буквы без пробелов на 320 — уже в `…-banner-long`), 15 категорий, пустой каталог/категории.
- Тексты: новых нет.
- Мобильная версия: 360/390/768/1280, нет горизонтальной прокрутки, цели ≥ 44, фиксированная нижняя панель витрины с `safe-area` — как прежде.
- Скриншоты: `agent-bridge/reports/shots/0039/`, имена `экран-ширина[-тема][-vp].png`, каждый ≤ 400 КБ.

## CI-стек и связанные правки
не требуется (миграций, RLS и Edge-функций нет).

## Отчёт
Файл `agent-bridge/reports/0039-storefront-variants-matrix.a1.md` по `agent-bridge/templates/report.md`. Ожидаемая длительность — 4 часа.

<!-- END -->
