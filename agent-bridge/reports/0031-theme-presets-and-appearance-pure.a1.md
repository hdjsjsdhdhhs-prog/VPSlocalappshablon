---
task: "0031"
attempt: 1
result: done
created: 2026-12-04
---

# Отчёт по задаче 0031, попытка 1

## Итог одной строкой
Добавлены 10 готовых тем с чистыми правилами («Светлая/Тёмная», «Прямой/Скруглённый», «Своя»), схема и разбор `settings.appearance`, а витрина и форма «Магазин и контакты» читают `settings` терпимо к неизвестным ключам; интерфейс и витрина не менялись, `pnpm check` зелёный (89 файлов, 1490 тестов).

`owner_approval: none`: на VPS не заходил, миграций нет.

## Что сделано
- `src/domain/theme-presets.ts`: `THEME_PRESETS` (10, цвета из `design/02` §2 дословно, `radius` 14), `DEFAULT_PRESET_ID`, `presetsForMode`, `getPreset`, `isPresetId`, `themeColorsMatch`, `resolveBasePreset`, `isCustomTheme`, `applyPreset`, `switchMode`, `radiusStyle`, `RADIUS_STEPS`, `defaultRoundedRadius`, `toSharp`, `toRounded`.
- `src/domain/appearance.ts`: типы и списки значений (`HEADER_STYLES`, `CATEGORY_STYLES`, `CATALOG_STYLES`, `TITLE_FONTS`), `DEFAULT_APPEARANCE`, `parseAppearance` (каждый ключ отдельно), `appearanceToStored` (только отличия от умолчаний), `mergeAppearance` (чужие ключи не трогает, пустой `appearance` удаляет, вход не мутирует), локальный `isRecord` (в `domain/` ничего из `features/` не импортируется).
- `src/domain/tenant-config.ts`: добавлены `ShopSettings` и `parseShopSettings` (берёт только три известных флага, неверный тип → умолчание этого флага). `shopSettingsSchema`, `tenantConfigSchema` не менялись.
- `src/features/storefront/api.ts`: `settings: parseShopSettings(data.settings)`; `src/features/admin/store-form.ts`: то же для `settings`, `info` оставлен на `readKnown`.
- Пресеты и `appearance` пока нигде не используются, кроме тестов (подключение — 0032).

## Изменённые файлы
- `src/domain/theme-presets.ts`, `theme-presets.test.ts` — новые.
- `src/domain/appearance.ts`, `appearance.test.ts` — новые.
- `src/domain/tenant-config.ts` (+22 строки: тип и функция), `tenant-config.test.ts` (+блок `parseShopSettings`).
- `src/features/storefront/api.ts` — импорт, удалена строка `const settings = …safeParse`, строка `settings:`.
- `src/features/admin/store-form.ts` — импорт, строка `settings:`, удалена теперь ненужная `SETTINGS_KEYS`.

## Проверки (только реально выполненные)
| Команда | Результат |
| --- | --- |
| `pnpm test src/domain src/features/admin/store-form.test.ts src/features/storefront` | 22 файла, 221 тест прошли; `store-form.test.ts` без правок ожиданий |
| Мутация 1: `parseShopSettings` сначала разбирает объект строго целиком | упали 2 теста `tenant-config.test.ts` («extra key no longer resets the flags», «wrong type falls back for that flag only») |
| Мутация 2: `mergeAppearance` не удаляет пустой `appearance` | упали 2 теста `appearance.test.ts` («removes `appearance` when back to defaults», «not an object gives just the appearance»); в сумме `4 failed \| 33 passed (37)` |
| Откат из копии | SHA-256 `tenant-config.ts` до и после: `66c19510…00828`; `appearance.ts`: `cd3c0b20…c9472` — совпали |
| `pnpm check` (1-й раз) | lint: 3 ошибки (`consistent-type-imports` ×2 в `api.ts` и `store-form.ts`, неиспользуемая `_previous` в `appearance.ts`) — **моя недоработка**, исправил |
| Узко после правок (те же 3 группы) | 22 файла, 221 тест |
| `pnpm check` (2-й раз) | lint, typecheck чисто; `Test Files 89 passed (89)`, `Tests 1490 passed (1490)`; `check:tenant-names` ✔ (169 файлов) |

Лог и коды: хвост `check0031.log` показывает `check:tenant-names ✔`; цепочка `lint && typecheck && test && tenant-names`, значит предыдущие шаги прошли.

### Минимальный контраст из пяти пар (одноразовый скрипт вне репозитория, формула `src/domain/theme.ts`; скрипт удалён)
| Пресет | Режим | Минимум | Пара | Совпало с `design/02` |
| --- | --- | --- | --- | --- |
| `dark-graphite` | dark | 7,53 | mutedForeground/background | да |
| `dark-gold` | dark | 7,52 | mutedForeground/background | да |
| `dark-neon` | dark | 5,08 | primaryForeground/primary | да |
| `dark-emerald` | dark | 8,40 | mutedForeground/background | да |
| `dark-ice` | dark | 7,50 | primaryForeground/primary | да |
| `light-graphite` | light | 6,17 | mutedForeground/background | да |
| `light-mint` | light | 5,47 | primaryForeground/primary | да |
| `light-rose` | light | 6,07 | mutedForeground/background | да |
| `light-indigo` | light | 5,86 | mutedForeground/background | да |
| `light-sand` | light | 6,06 | mutedForeground/background | да |

Все пять пар каждого пресета ≥ 5,0 (минимум 5,08), `themeContrastIssues` у всех пуст; в тесте это проверено по каждой паре отдельно, плюс сверка слабой пары с цифрами из дизайна (`toBeCloseTo(…, 1)`).

## Критерии приёмки
- [x] `pnpm check` без ошибок (2-й прогон).
- [x] Тесты `theme-presets`, `appearance`, `parseShopSettings` зелёные; кейсы перечислены ниже.
- [x] Десять пресетов: 5 + 5, графит первый и по умолчанию, `dark-gold` = `DARK_PREMIUM_THEME` (`toEqual`), контраст выше.
- [~] `git diff -- src/features/storefront` — **не «только одна строка»**: в `api.ts` ещё удалена строка `const settings = …safeParse(...)` (иначе осталась бы неиспользуемая переменная) и изменён тип в импорте (`type shopSettingsSchema`, требование линтера: схема теперь нужна только для типа поля `settings`). Логика витрины иначе не менялась. `git diff -- src/domain/tenant-config.ts` — только добавление (`+22`, без удалений); `shopSettingsSchema` не менялась (тест это проверяет).
- [x] Витрина существующих магазинов не изменилась: тест «gives what the strict schema gave for every clean object» сравнивает `parseShopSettings` и `shopSettingsSchema.parse` на `{}`, `{showCategories:false}`, трёх флагах `true`, `{showInfo:false}`.
- [x] `pnpm check:tenant-names` зелёный; `package.json`, `pnpm-lock.yaml`, `supabase/` задачей не менялись (см. ограничения ниже про `package.json`).

### Какие кейсы покрыты тестами
- **Пресеты:** ровно 10, 5+5, порядок id, первый = умолчание; режим пресета = режим темы, радиус 14; уникальные `id` и `label`, цвета строчные `#rrggbb`; `themeSchema.parse`; `dark-gold` = `DARK_PREMIUM_THEME`; нет замечаний контраста, каждая пара ≥ 5,0; слабая пара совпадает с цифрами дизайна; нет названий тенантов; `getPreset`/`isPresetId`.
- **`themeColorsMatch`/`isCustomTheme`:** регистр hex, разный режим и радиус не мешают; один изменённый цвет → «Своя».
- **`resolveBasePreset`:** золотая → `dark-gold`; `themeBase` того же режима побеждает (даже при правке цветов); `themeBase` другого режима, неизвестный и пустой игнорируются; несовпавшие цвета → умолчание режима; тема, у которой старым переключателем изменили только `mode`, не присваивает пресет другого режима; каждый пресет определяется сам собой.
- **`applyPreset`/`switchMode`:** радиус сохраняется (в т. ч. 0); палитра нового режима по умолчанию; тот же режим → тот же объект; ручные цвета не переносятся; вход не мутируется.
- **Радиус:** `radiusStyle`, `RADIUS_STEPS`, `defaultRoundedRadius`, `toSharp`, `toRounded` (последнее ненулевое, 0/отрицательное/нет → 14).
- **`parseAppearance`:** пусто/`null`/строка/число/массив/`true`/`{}`/неверный `appearance` → умолчания; частично неверный объект; неверный тип значения; неизвестный `themeBase`; лишние ключи; точное совпадение значений (`Banner`, `constructor`, `__proto__`); результат — копия.
- **`appearanceToStored`/`mergeAppearance`:** пусто при умолчаниях; только отличия; `themeBase` только известный; не затирает `showCategories: false` и чужой ключ; удаляет `appearance` при возврате к умолчаниям; заменяет `appearance` целиком; не мутирует вход; не-объект на входе; круговой тест `parse(merge(s, a)) = a`.
- **`parseShopSettings`:** `{}` и три флага как раньше; равенство со строгой схемой на чистых объектах; лишний ключ `appearance` не сбрасывает флаги (и строгая схема на нём падает — подтверждено в тесте); флаг неверного типа → умолчание только его; `null`/`'x'`/`7`/`true`/`[]`/массив → умолчания; результат — новый объект; `shopSettingsSchema` не изменена.

## Где ушло время
- Чтение дизайна, кода и тестов ≈ 10 мин; код и тесты ≈ 25 мин; мутации ≈ 5 мин; два прогона `pnpm check` ≈ 6 мин (первый упал на линте и потратил ≈ 3 мин); таблица контраста ≈ 2 мин.
- Параллельные `edit_file` в одном файле (`storefront/api.ts`) столкнулись и потребовали повторов — дальше правил файл последовательно.

## Не проверено и ограничения
- Витрина и админка в браузере не открывались: интерфейс этой задачей не менялся, снимки не требовались. Поведение проверено юнит-тестами и существующими тестами форм.
- Совместимость со **старыми** собранными бандлами (строгий разбор) не проверялась — это известное, принятое решение `design/02` §1.
- `git diff --stat` по `package.json`, `src/features/admin/pages/SettingsPage.tsx`, `src/styles/index.css` показывает изменения — это накопленная работа этапа 2 (0014–0029) и правки владельца, не этой задачи; в задаче я эти файлы не открывал и не менял. Отделить «до» и «после» по `git diff` нельзя (коммита этапа нет).
- `check:edge-functions` не запускался (Deno нет, функции не менялись).

## Отклонения от задачи и принятые решения
- Сигнатура `switchMode(theme, mode, themeBase?)` из задачи принята, но `themeBase` не влияет на результат (`design/02` §4: «пары-близнеца не вводим»; в задаче сказано «палитра пресета по умолчанию нового режима»). Параметр оставлен с префиксом `_` ради одинакового вида вызова на экране; если он не нужен, управляющий уберёт его вместе с 0032.
- Тесты на «нет названий тенантов» в `theme-presets.test.ts` проверяют фиксированный список слов (`noir|vapor|mint-lab|pilot`); общую защиту обеспечивает `check:tenant-names`, он зелёный.
- В `api.ts` и `store-form.ts` `shopSettingsSchema` теперь импортируется как `type` (требование правила `consistent-type-imports`): значение схемы из этих файлов больше не нужно.
- Модуль `appearance.ts` импортирует `isPresetId` из `theme-presets.ts` (чтобы `themeBase` разбирался только по известным id); это в пределах `domain/`.

## Вопросы и блокеры к владельцу или управляющему
- Нет.

## Состояние рабочего дерева
`git status --short` по файлам этой задачи (остальное — накопленная работа этапа 2, как в отчётах 0013–0030):
```
 M src/domain/tenant-config.test.ts
 M src/domain/tenant-config.ts
 M src/features/storefront/api.ts
 M src/features/admin/store-form.ts   (в списке изменённых с 0015; в этой задаче — 3 строки)
?? src/domain/appearance.test.ts
?? src/domain/appearance.ts
?? src/domain/theme-presets.test.ts
?? src/domain/theme-presets.ts
```
Временный `scratch0031.ts` удалён. Ничего не закоммичено и не отправлено.

## Предложение следующего шага
(решает управляющий) 0032: экран «Оформление» на `THEME_PRESETS`, `switchMode`, `toSharp/toRounded`, `mergeAppearance` и панели сохранения; в нём же решить, нужен ли параметр `themeBase` у `switchMode`.
<!-- END -->
