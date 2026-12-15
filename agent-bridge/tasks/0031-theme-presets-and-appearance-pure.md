---
id: "0031"
title: Конструктор оформления — чистая логика: пресеты тем, `settings.appearance`, терпимый разбор
created: 2026-12-04
owner_approval: none
---

# Задача 0031: UX-5, часть 1 — данные и чистые функции конструктора (без изменения интерфейса)

`owner_approval: none` — только код и тесты в рабочем дереве; на VPS не заходить, миграций нет, интерфейс и снимки не меняются.

## Цель
Цель UX-5 (`agent-bridge/GOALS.md`, критерии 2, 3, 9): подготовить данные и чистые функции, на которых следующие задачи соберут экран «Оформление» и варианты витрины. Здесь —
(а) 10 готовых тем (по 5 на режим) с проверенным контрастом; (б) схема и безопасный разбор `shops.settings.appearance` (варианты шапки/категорий/каталога, шрифт названия, основа темы);
(в) **терпимый к неизвестным ключам разбор `settings` на витрине** — сегодня витрина разбирает `settings` строгим `strictObject` целиком, и любой новый ключ откатывает все флаги на `true`
(`src/features/storefront/api.ts:100,116`); (г) чистые правила «Светлая/Тёмная», «Прямой/Скруглённый», «Своя». Экран и стили — в следующих задачах (0032+).

## Контекст
- Решения и данные — **`agent-bridge/design/02-presets-and-variants.md`**: §1 (хранение, схема `appearance`, «Своя»/`themeBase`), §2 (таблица 10 пресетов — цвета брать оттуда **дословно**), §3 (варианты и шрифты), §4 (поведение переключателей). Миграций нет: тема остаётся в `theme_config` в прежнем формате (его проверяет SQL `is_valid_theme`), новые значения — в `settings.appearance`.
- Код: `src/domain/theme.ts` (`themeSchema` — strictObject, `themeContrastIssues`, `DARK_PREMIUM_THEME` = цвета «Тёмного золота», радиус 14), `src/domain/tenant-config.ts` (`shopSettingsSchema` — strictObject `showFeatured/showInfo/showCategories`; `tenantConfigSchema` использует его как вход сидера — **не менять**),
  `src/features/storefront/api.ts` (`fetchShopBySlug`), `src/features/admin/store-form.ts` (там уже есть локальные `pickKeys`/`readKnown` — образец терпимого разбора, 0015), `src/features/admin/form-utils.ts` (`asRecord`), `src/features/admin/design-form.ts`.
- Совместимость (важно): витрина **уже выкаченных** сборок строго разбирает `settings`; новый ключ `appearance` на них даст откат флагов — это принято (`design/02` §1), поэтому **значения по умолчанию в `settings` не пишутся**: `appearance` хранит только то, что отличается от умолчаний, а при всех умолчаниях ключа нет вовсе (магазин без выбора остаётся байт-в-байт как был).

## Что сделать
1. **`src/domain/theme-presets.ts`** (+ `theme-presets.test.ts`). `THEME_PRESETS: readonly ThemePreset[]`, `ThemePreset = { id, mode, label, theme: ShopTheme }` — 10 штук из `design/02` §2 (идентификаторы `dark-graphite`, `dark-gold`, `dark-neon`, `dark-emerald`, `dark-ice`, `light-graphite`, `light-mint`, `light-rose`, `light-indigo`, `light-sand`; названия — столбец «Название»; `radius` у всех пресетов 14, как у текущей темы). Экспорт: `DEFAULT_PRESET_ID: Record<'dark'|'light', string>` (`dark-graphite`/`light-graphite`), `presetsForMode(mode)`, `getPreset(id)` (неизвестный → `undefined`), `isPresetId(x)`.
   - `dark-gold.theme` **равна** `DARK_PREMIUM_THEME` по всем полям (тест `toEqual`) — существующие золотые магазины определятся как этот пресет.
   - Чистые функции (все без побочных эффектов, `ShopTheme` на входе и выходе):
     - `themeColorsMatch(a, b)`: все 11 цветов равны без учёта регистра `#RRGGBB`.
     - `resolveBasePreset(theme, themeBase?)` → пресет: если `themeBase` — известный пресет **того же режима, что у `theme.mode`**, он; иначе пресет, чьи 11 цветов совпадают с темой (существующая золотая → `dark-gold`); иначе `DEFAULT_PRESET_ID[theme.mode]`.
     - `isCustomTheme(theme, base)` → `!themeColorsMatch(theme, base.theme)` (радиус и режим на «Своя» не влияют).
     - `applyPreset(theme, preset)` → цвета и режим пресета, **радиус остаётся текущий** (скругление — отдельный выбор).
     - `switchMode(theme, mode, themeBase?)` → если режим не меняется — та же тема; иначе палитра пресета по умолчанию нового режима (`DEFAULT_PRESET_ID[mode]`), радиус сохраняется; ручные цвета не переносятся (`design/02` §4: кнопка «Отменить» вернёт).
     - `radiusStyle(radius)` → `'sharp'` при `0`, иначе `'rounded'`; `RADIUS_STEPS = [6, 10, 14, 20, 28]`; `defaultRoundedRadius = 14`; `toSharp(theme)` → `radius: 0`; `toRounded(theme, lastRadius?)` → `radius = lastRadius > 0 ? lastRadius : 14` (последнее ненулевое значение хранит экран в состоянии формы, здесь только правило).
   - Тесты: ровно 10 пресетов, 5 тёмных и 5 светлых, первый в каждом режиме = `DEFAULT_PRESET_ID`; **каждый проходит `themeContrastIssues` без замечаний и все пять пар ≥ 5,0** (перечисли в тесте, не округляй); `themeSchema.parse(preset.theme)` проходит; уникальные `id` и `label`; цвета — только `#rrggbb` строчными; в `id` и `label` нет названий тенантов (`pnpm check:tenant-names` зелёный); `resolveBasePreset`: золотая тема → `dark-gold`, `themeBase` другого режима игнорируется, неизвестный `themeBase` игнорируется, неподходящие цвета → умолчание режима; `switchMode` сохраняет радиус и меняет палитру; `applyPreset` сохраняет радиус; `isCustomTheme` ложен при совпадении (с разным регистром hex) и истинен после правки одного цвета.
2. **`src/domain/appearance.ts`** (+ `appearance.test.ts`). Значения и умолчания — `design/02` §1 «Схема» и §3: `header` `classic|centered|banner`, `categories` `tiles|chips|icons`, `catalog` `grid|list|large`, `titleFont` `benzin|manrope|playfair|unbounded|oswald`, `themeBase` (id пресета). Экспорт: типы, `DEFAULT_APPEARANCE` (по умолчанию: `classic`, `tiles`, `grid`, `benzin`, `themeBase: null`), списки значений (`HEADER_STYLES` и т. д. — для экрана), `parseAppearance(settings: unknown): Appearance` — читает `asRecord(settings).appearance`; **каждый ключ разбирается отдельно**: неизвестное/неверного типа значение → умолчание только этого ключа, остальные сохраняются; `appearance` не объект/`null`/отсутствует → `DEFAULT_APPEARANCE`; лишние ключи игнорируются.
   - `appearanceToStored(appearance: Appearance): Record<string, string>` — **только отличающиеся от умолчаний** ключи (`themeBase` — только если задан и известен); `mergeAppearance(settings: unknown, appearance: Appearance): Record<string, unknown>` — `{ ...asRecord(settings), appearance }`, но при пустом `appearanceToStored` ключ `appearance` **удаляется**; остальные ключи `settings` (`showFeatured`, `showInfo`, `showCategories`, любые чужие) остаются как есть, входной объект не мутируется.
   - Тесты: пусто/`null`/строка/массив/число → умолчания; частично неверный объект (`{ header: 'zzz', catalog: 'list' }` → `header` умолчание, `catalog: 'list'`); неверный тип значения; лишний ключ; `appearanceToStored` пуст при умолчаниях; `mergeAppearance` не затирает `showCategories: false` и чужой ключ, удаляет `appearance` при возврате к умолчаниям, не мутирует вход; круговой тест `parseAppearance(mergeAppearance(s, a))` = `a`.
   - Где проверить, что нет импортов из `features/` в `domain/`: `asRecord` лежит в `src/features/admin/form-utils.ts` — в `domain/` **не импортировать** оттуда; сделай маленький локальный `isRecord` в `appearance.ts` (и используй его же в п. 3), а `form-utils` не трогай.
3. **Терпимый разбор `settings` на витрине.** В `src/domain/tenant-config.ts` добавь `parseShopSettings(value: unknown): ShopSettings` (тип = `z.output` от `shopSettingsSchema`): берёт из объекта **только известные ключи** `showFeatured/showInfo/showCategories`, разбирает ими `shopSettingsSchema`, при неверном типе значения — умолчание **только для этого ключа** (не весь объект сразу); не объект → умолчания. `shopSettingsSchema` и `tenantConfigSchema` **не менять** (их использует сидер; сид и `tenants/*` остаются как были).
   - `src/features/storefront/api.ts`: `settings: parseShopSettings(data.settings)` вместо `safeParse(...)`; больше ничего в файле не менять (поле `appearance` на витрину подключится в 0033 — здесь **не читать и не добавлять** в `Shop`).
   - `src/features/admin/store-form.ts`: `readKnown(shopSettingsSchema, …)` для `settings` заменить на `parseShopSettings`; остальное (`info`) оставить. Поведение формы не меняется: прежние тесты `store-form.test.ts` проходят без правок ожиданий.
   - Тесты (`tenant-config.test.ts` или рядом): `{ showCategories: false, appearance: { header: 'banner' } }` → `showCategories: false`, `showInfo/showFeatured: true`; `{ showInfo: 'no' }` → `showInfo: true`, остальные как заданы; `null`/`'x'`/`[]` → умолчания; старое поведение для чистого объекта (`{}` и три флага) не меняется.
4. **Путь «Оформление» не меняется:** `SettingsPage.tsx`, `design-form.ts`, стили, оболочка, витрина (кроме п. 3 в `api.ts`) — не трогать. Пресеты, `appearance` и функции п. 1–2 пока нигде не используются, кроме тестов (подключение — 0032).

## Критерии приёмки
- [ ] `pnpm check` проходит без ошибок.
- [ ] `pnpm test src/domain/theme-presets.test.ts src/domain/appearance.test.ts` и тесты `parseShopSettings` зелёные; в них — все случаи из п. 1–3 (перечисли в отчёте, какие именно кейсы).
- [ ] Десять пресетов: по 5 на режим, графит первый и по умолчанию, `dark-gold` = `DARK_PREMIUM_THEME`, у каждого `themeContrastIssues(theme)` пуст и минимум по пяти парам ≥ 5,0 (выведи минимальный контраст каждого пресета в отчёт таблицей — сверю с `design/02` §2).
- [ ] `git diff -- src/features/storefront` — **только** одна строка `settings:` и импорт в `api.ts`; `git diff -- src/domain/tenant-config.ts` — только добавление `parseShopSettings` (и типа); `shopSettingsSchema` не изменена.
- [ ] Витрина существующих магазинов не изменилась: без снимков (интерфейс не менялся) — тест: `fetchShopBySlug`-эквивалент (разбор через `parseShopSettings`) для `{}`, `{showCategories:false}`, `{showInfo:true,showFeatured:true,showCategories:true}` даёт прежние значения.
- [ ] `pnpm check:tenant-names` зелёный; `package.json`, `pnpm-lock.yaml`, `supabase/` не менялись.

## Границы
Не менять: `SettingsPage`, оболочку, `save-bar/*`, `components/ui/*`, стили (`index.css`), `ThemeScope`, `themeToCssVars`, `themeSchema`, `shopSettingsSchema`, `tenantConfigSchema`, сид, `tenants/`, миграции, `package.json`. Новых зависимостей нет. Не коммитить и не пушить. На VPS не заходить.
Названия тенантов и их товаров (≥ 4 символов) в `src/` не писать — в том числе в названиях и `id` пресетов. В файлах моста не писать значение старого Supabase ref.

## Проверки, которые нужно выполнить и показать в отчёте
- Узко: `pnpm test src/domain src/features/admin/store-form.test.ts src/features/storefront`; затем **один** `pnpm check`.
- Таблица «пресет → минимальный контраст из пяти пар» (вычислена кодом теста или одноразовым скриптом вне репозитория).
- Мутация по выбору (например, в `parseShopSettings` вернуть строгий разбор целиком; или в `mergeAppearance` не удалять пустой `appearance`) — тест падает; откат копией файла с SHA-256 до/после.
- `git status --short`, `git diff --stat`; «Отклонения» и «Где ушло время».

## Дизайн
не требуется (чистая логика; экран — 0032, варианты витрины — 0033–0036). Данные берутся из `agent-bridge/design/02-presets-and-variants.md` §1–§4.

## CI-стек и связанные правки
не требуется (миграций, RLS и Edge-функций нет).

## Отчёт
Файл `agent-bridge/reports/0031-theme-presets-and-appearance-pure.a1.md` по `agent-bridge/templates/report.md`. Ожидаемая длительность — 1,5 часа.
<!-- END -->
