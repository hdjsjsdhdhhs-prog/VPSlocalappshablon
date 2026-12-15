---
task: "0022"
attempt: 1
result: done
created: 2026-12-03
---

# Отчёт по задаче 0022, попытка 1

`result: done`. Все пункты «Что сделать» выполнены и проверены командами проекта. Не запускались e2e (нужны Docker и локальный Supabase); раскладка проверена скриншотами и числами харнесса, а не тестами (jsdom не измеряет вёрстку) — оба пункта названы в «Не проверено».

## Итог одной строкой

Редакторы вариантов и фото на странице существующего товара переведены с таблицы и строк на карточки (до 768) / колонки (от 768) и плитки с панелью действий выбранной плитки: на 360, 390, 768 и 1280 мелких целей 0, ничего не шире рамки; поведение редакторов прежнее, идентификаторы и имена сохранены.

## Что сделано

1. **Общая раскладка** (`components/VariantLayout.tsx`, `components/PhotoTiles.tsx`): `VariantColumnsHeader`, `VariantCard`, `VariantField`, `VariantFooter` и константы колонок; `PhotoTile`, `AddPhotoTile`, `PHOTO_GRID`. Ими пользуются и черновик нового товара (`DraftVariants`, `DraftPhotos` из 0021), и редакторы существующего: классы строк и плиток не копируются.
2. **`VariantsEditor`:** `Table` и `overflow-x-auto` убраны. До 768 строка — карточка в две колонки: заголовок (название варианта или «Основной вариант»), Вкус · Цвет, SKU · Остаток, внизу в одну линию «Активен» и ряд «Сохранить» / корзина (все 44×44 до 1024). От 768 — строка из шести колонок под общими заголовками. Строка «Новый вариант» — такая же карточка/строка, «Добавить» на всю ширину высотой 44 на телефоне. Логика (`dirty`, `updateVariant` + `setVariantStock`, удаление с `ConfirmDeleteDialog` и «Выключить вариант», `createVariant`, проверка дубля, тосты) не менялась.
3. **`ProductImagesEditor`:** плитки (3 в ряд на 360/390, 4 от 640, 5 от 768; `aspect-square`), главное помечено «Главное», выбранная плитка получает панель (`role="toolbar"`) «Заменить», «Сделать главным» (только у не главной), «Выше», «Ниже», «Удалить фото» с целями 44×44 до 1024; пока фото меньше 10 — плитка «Добавить фото». Загрузка → `uploadShopImage` → `addProductImage`, замена с `removeImageIfUnused`, порядок, главное, удаление, лимит 10 — прежние.
4. **Тесты редакторов:** `VariantsEditor.test.tsx` (18) и `ProductImagesEditor.test.tsx` (16) — своих тестов у редакторов раньше не было.
5. **Харнесс:** фикстура `editProduct: 'rich'` (у «Чашки» выключен вариант «Песочный»: остатки 12 / 0 / 5, один неактивный, три фото), экраны `admin-product-edit` (товар 1), `admin-product-edit-rich` (выбрана 2-я плитка), `admin-product-edit-delete` (открыто окно удаления) на 360, 390, 768, 1280 и `-vp`; метрика `checkProductEditLayout` печатает числа и роняет сценарий при нарушении.

## Изменённые файлы

Новые:
- `src/features/admin/components/VariantLayout.tsx`, `PhotoTiles.tsx` — общая раскладка
- `src/features/admin/components/VariantsEditor.test.tsx`, `ProductImagesEditor.test.tsx` — 34 теста

Изменённые (этой задачей):
- `src/features/admin/components/VariantsEditor.tsx`, `ProductImagesEditor.tsx` — переписаны под раскладку (`git diff --stat`: 2 files changed, 195 insertions(+), 121 deletions(-))
- `src/features/admin/components/DraftVariants.tsx`, `DraftPhotos.tsx` (файлы новые с 0021, ещё не отслеживаются) — переведены на общие компоненты, поведение и `data-testid` те же; тесты формы создания (47 в `ProductEditPage.test.tsx`) проходят без изменений
- `scripts/ui-shots/screens.ts`, `fixtures.ts` — экраны, сценарий `editProduct`, метрика
- `agent-bridge/reports/shots/0022/` — 31 файл (максимум 346 КБ), `_summary.json`

Не менялись этой задачей: `ImagePicker.tsx`, `api.ts`, `products-view.ts`, `product-create.ts`, `NewProductForm.tsx`, `ProductEditPage.tsx`, `ProductEditPage.test.tsx`, панель «Сохранить», витрина, `supabase/`, `package.json`.

## Проверки (только реально выполненные)

| Команда | Результат |
| --- | --- |
| `pnpm test src/features/admin/components` | 3 файла, 48 из 48 (34 новых теста редакторов + 14 прежних) |
| `pnpm test src/features/admin/pages/ProductEditPage.test.tsx` | 47 из 47, без единого изменённого ожидания (файл не правился) |
| Мутация: в `VariantsEditor.tsx` `disabled={!dirty \|\| save.isPending}` → `disabled={save.isPending}` («Сохранить» всегда активна) | падает 1 тест («is off while the row equals the stored one…»), остальные 17 проходят; откат копией файла, SHA-256 до и после `414AF4131B322CDA82B9C17F623015697D815682040D1B045F78C29DA6448DCB` — совпал |
| `pnpm check` (один, на финальном дереве) | `eslint .` без ошибок; `tsc -b --noEmit` без ошибок; `vitest run`: 81 файл, 1309 тестов прошли; `check:tenant-names` ок |
| `pnpm ui:shots --task 0022 --screens admin-product-edit,admin-product-edit-rich,admin-product-edit-delete --widths 360,390,768,1280` | 24 снимка без замечаний; неподменённых запросов 0, внешних 0, `console.error` 0 |
| `pnpm ui:shots --task 0022 --screens admin-store,admin-categories --widths 360` | 2 снимка без замечаний |
| `pnpm ui:shots --task 0022 --screens storefront-home --widths 390,1280 --theme dark` + `Get-FileHash` против `shots/0014` | 4 из 4 SHA-256 совпали (`716085DDAF6A…`, `63B5A36F9C76…`, `E85496FDC17D…`, `AF3D8F814B5F…`) |
| `Get-FileHash` `admin-categories-360.png` против `shots/0020` | совпал (`D32913CF2AD2…`) |
| `git status --short -- src/features/storefront supabase` | пусто |
| `git status --short -- src/features/admin/components/ImagePicker.tsx` и время изменения файла | не изменён (последняя правка 12.11) |
| `git grep` по идентификаторам до и после | см. ниже |

### `git grep` идентификаторов до и после

До правки (`git grep --untracked -n "variant-row|variant-stock|variant-save|variant-delete|product-image-row|Остаток нового варианта|Новый вкус" -- src e2e scripts`): в коде `variant-row`, `variant-stock`, `variant-save`, `variant-delete`, `variant-delete-dialog`, `variant-delete-deactivate` (в `VariantsEditor.tsx`), `product-image-row` (в `ProductImagesEditor.tsx`), `Новый вкус`/`Остаток нового варианта` (aria-label в `VariantsEditor.tsx`); ссылки — `e2e/catalog-delete.spec.ts` (156–179), `e2e/order-flow.spec.ts` (151–158), `e2e/admin-product-create.spec.ts` (68–69), `ProductEditPage.test.tsx` (159–188), `scripts/ui-shots/screens.ts`.
После правки: те же ссылки на месте и ни одна не изменена (`variant-row` на карточке строки, `variant-stock` на поле остатка, `variant-save`, `variant-delete`, `variant-delete-dialog` (+ `-confirm`, `-error`), `variant-delete-deactivate`, `product-image-row` на `li` плитки). Имена `Вкус`, `Цвет`, `SKU`, `Остаток`, `Активен`, `Новый вкус`, `Новый цвет`, `Новый SKU`, `Остаток нового варианта`, `Удалить вариант …`, `Выше`, `Ниже` проверены новыми тестами по `getByLabelText`/`getByRole`; `e2e` не запускались. Добавлены новые: `variants-editor`, `variant-new-row`, `product-photos`, `product-photo-toolbar`.

### Тесты редакторов (перечень)

`VariantsEditor.test.tsx` (18): строка на вариант как именованная группа, без таблицы и без `overflow-x-auto`; имена и отсутствие цены; «Основной вариант»; «Сохранить» выключена/включена/выключена при отмене правки; запись строки без цены и остаток только при изменении; смена остатка через `setVariantStock` числом; «…» во время сохранения; дубль вкус/цвет с сервера по-русски; остаток меньше нуля без вызова API; удаление с вопросом и подтверждением; отказ «вариант в заказах» с причиной и «Выключить вариант»; уже выключенный вариант без повторного предложения; последний вариант (`last_variant`) — подтверждение выключено, альтернативы нет; создание нового варианта без цены с остатком; дубль вкус/цвет без регистра — сообщение без вызова API; остаток «1.5» — отказ; сбой сервера оставляет введённое; классы раскладки (44 px, две колонки, колонки с 768).
`ProductImagesEditor.test.tsx` (16): плитки по порядку сервера, «Главное»; выбор плитки и панель с именем; у главной нет «Сделать главным», у первой «Выше» выключена, у последней «Ниже»; цели 44 px в панели; «Сделать главным» → `setPrimaryImage`; «Выше»/«Ниже» меняют порядок двумя `updateProductImage` (в том числе при равных `sort_order`); сбой перестановки; удаление строки и файла и снятие выбора; сбой удаления; новая фото (папка товара, порядок после последней, не главная), первая фото товара — главная; негодный файл без загрузки; замена в той же строке со снятием старого файла; девять фото — есть место, десять — плитки «Добавить фото» нет.

Изменённых ожиданий в существующих тестах нет: правились только добавленные в этой задаче файлы.

## Критерии приёмки

- [x] `pnpm check` проходит — строка в таблице.
- [x] Тесты редакторов и `ProductEditPage.test.tsx` проходят без ослабления; перечень выше, изменённых ожиданий нет.
- [x] `admin-product-edit` на 360, 390, 768: мелких целей 0 (метрика `_summary.json`: у всех 24 снимков `admin-product-edit` и `-rich` — 0), горизонтальной прокрутки страницы нет; внутри секций `scrollWidth ≤ clientWidth`. Числа (`scrollWidth/clientWidth`), у `admin-product-edit` и `-rich` одинаковы: секция вариантов 278/278 (360), 308/308 (390), 670/670 (768), 926/926 (1280); карточка вариантов 326/326, 356/356, 718/718, 974/974; секция фото 278/278, 308/308, 670/670, 926/926; карточка фото те же, что у вариантов; страница 360/360, 390/390, 768/768, 1280/1280; строк вариантов 4 (3 + новая), плиток 3; ни один элемент строки или плитки не выходит за её правый край (на 1280 мелких целей тоже 0).
- [x] Снимки `admin-product-edit` на четырёх ширинах открыты и описаны (раздел «Скриншоты»).
- [x] Поведение редакторов прежнее — тесты выше; `git grep` до и после — выше; e2e, которые ссылаются на идентификаторы редакторов (по `git grep`: `catalog-delete`, `order-flow`, `admin-product-create`), используют сохранённые `data-testid` и имена; `quick-add` и `discount` на идентификаторы редакторов не ссылаются (в задаче они названы заранее); сами e2e **не запускались**.
- [x] `ImagePicker` не изменился: файл не правился; категории 360 — SHA-256 совпал с `shots/0020`; логотип/обложка (`admin-store-360`) — снимок открыт и сравнён глазами с `shots/0016` (блоки «Логотип»/«Обложка» с «Заменить»/«Удалить» те же); хеш не совпал только из-за подписи «Оформление» в нижней панели, которую правили в 0017–0018 уже после `shots/0016` (до этого она обрезалась до «Оформле…»).
- [x] `_summary.json` всех снимков этого запуска: `console.error` 0, неподменённых запросов 0, внешних 0.
- [x] Витрина не менялась: `git status --short -- src/features/storefront` пуст, 4 из 4 хешей `storefront-home-*` совпали; `supabase/`, `package.json`, `api.ts`, `products-view.ts`, `product-create.ts`, `NewProductForm.tsx` — этой задачей не менялись.
- [x] Тексты — как в прежних редакторах, кроме двух подсказок строки «Новый вариант» (см. «Отклонения», п. 6).

## Скриншоты

`agent-bridge/reports/shots/0022/`, полные страницы и `-vp`. Из 31 файла глазами открыто 11: `admin-product-edit-{360,390,768,1280}`, `admin-product-edit-rich-{360,768,1280}`, `admin-product-edit-delete-360` и `-360-vp`, `admin-store-360` (0022 и 0016). Остальные — `rich-390`, `delete-{390,768,1280}`, все прочие `-vp` — только метриками `_summary.json`; `storefront-home-*` и `admin-categories-360` — по хешу.

| Файл | Экран · ширина | Что видно |
| --- | --- | --- |
| `admin-product-edit-360.png`, `-390.png` | Товар «Чай зелёный листовой», 360 и 390 | Панель «Все изменения сохранены» и выключенная «Сохранить»; «← Все товары», «В архив», «Удалить»; «Карточка товара» без кнопки в форме. «Варианты…»: три карточки (Жасмин / Сенча / Мята) с заголовком, полями Вкус · Цвет и SKU · Остаток в две колонки, внизу «Активен» + серая «Сохранить» + красная корзина; карточка «Новый вариант» с пустыми полями и «Добавить» на всю ширину. «Фотографии»: три плитки в ряд, первая с «Главное», отдельная плитка «Добавить фото» |
| `admin-product-edit-768.png` | то же, 768 | Строки вариантов — колонки Вкус · Цвет · SKU · Остаток · Активен · действия под общими заголовками; в строке «Сохранить» и корзина; строка «Новый вариант» с «+ Добавить» в колонке действий (подсказки «Вкус», «Цвет»). Плитки фото — четыре в ряду, четвёртая «Добавить фото». Нижняя панель оболочки посередине полной страницы — эффект fullPage-снимка |
| `admin-product-edit-1280.png` | то же, 1280 | С боковой панелью; колонки вариантов широкие, «Сохранить» и корзина справа; плитки фото крупнее |
| `admin-product-edit-rich-360.png`, `-768.png`, `-1280.png` | «Чашка керамическая»: варианты Белый 12 / Графит 0 / Песочный 5 (выключен — переключатель серый) | Те же карточки и колонки; выбрана вторая плитка фото (рамка), под плитками панель «Заменить», «Сделать главным», стрелки влево/вправо, «Удалить фото»; на 360 панель переносится на три строки («Заменить» / «Сделать главным» со стрелками / «Удалить фото»), цели 44 px |
| `admin-product-edit-delete-360.png`, `-360-vp.png` | Окно удаления варианта «Белый» | «Удалить вариант «Белый»?», описание про заказы, красная «Удалить навсегда» и «Отмена»; в `-vp` окно стоит над страницей, карточка товара видна за ним |
| `admin-store-360.png` | Магазин и контакты | Блоки «Логотип» и «Обложка»: миниатюра, «Заменить», «Удалить» — как в `shots/0016` |

## Где ушло время

| Операция | Минуты |
| --- | --- |
| Чтение задачи, редакторов, образцов 0021, `git grep` идентификаторов | ≈ 4 |
| `VariantLayout`/`PhotoTiles`, переписывание двух редакторов и перевод черновика на общие компоненты | ≈ 7 |
| Тесты редакторов (34) и проверка страницы | ≈ 5 |
| Харнесс: фикстура, метрика, экраны, поиск `__name` в `page.evaluate` | ≈ 5 |
| `ui:shots` (24 + 2 + 4 снимка), просмотр снимков, правка подсказок, мутация | ≈ 9 |
| `pnpm check` (≈ 110 с), отчёт | ≈ 8 |

## Не проверено и ограничения

- **e2e не запускались** (`catalog-delete`, `order-flow`, `admin-product-create` — ссылаются на идентификаторы редакторов; `quick-add`, `discount` — нет): нужны Docker и локальный Supabase. Совместимость с ними подтверждена только сохранёнными `data-testid`/именами и компонентными тестами.
- **Раскладка проверена скриншотами и метриками Chromium из харнесса, а не тестами:** jsdom не измеряет вёрстку, поэтому тест раскладки проверяет лишь наличие классов (44 px, колонки), а не результат.
- Загрузка, замена и удаление фото проверены на подмене `api`/`media`, а не на живом хранилище; сжатие в самом браузере (`prepareImage`) в тестах замещено.
- Глазами просмотрено 11 из 31 снимка (список выше); остальное — метриками и хешами.
- `Switch` «Активен» внутри `label` не считается мелкой целью по решению управляющего: подпись целиком 44 px на ширинах до 1024.

## Отклонения от задачи и принятые решения

1. **Общих компонентов два, а не один:** `VariantLayout` (строка варианта) и `PhotoTiles` (плитки). `DraftVariants` и `DraftPhotos` переведены на них, как разрешено задачей («вынести общую раскладку без изменения поведения и `data-testid`»); 47 тестов страницы, в том числе вся форма создания, проходят без правок.
2. **Колонки редактора шире, чем у черновика:** в редакторе последняя колонка 9 rem (там «Сохранить» и корзина), колонки остатка и «Активен» чуть уже (5 rem и 3.5 rem). На 768 колонки Вкус / Цвет / SKU получаются около 125 / 96 / 96 px — тесно, но поля читаются и ничего не обрезается (метрика выхода за край — 0).
3. **`ImagePicker` в редакторе фото не используется:** панель действий выбранной плитки заменила кнопки «Заменить»/«Удалить» каждой плитки, а `ImagePicker` рисует миниатюру со своими кнопками. Чтобы не менять общий компонент (логотип, обложка, категории), в `ProductImagesEditor` повторена его логика загрузки (проверка и сжатие → загрузка → те же сообщения «Изображение сохранено» и текст ошибки; около 12 строк). `ImagePicker.tsx` не тронут.
4. **Поле выбора файла у фото:** вместо `Фото N: выбрать файл` у каждой строки теперь два скрытых поля: «Новое фото: выбрать файл» (имя сохранено) и «Заменить фото: выбрать файл» (для выбранной плитки). Старая кнопка «Главное» с `aria-pressed` у главного фото заменена подписью «Главное» на плитке и именем плитки «Фото 1, главное»; ссылок на неё в тестах и e2e не было.
5. **«Выше»/«Ниже» у фото — стрелки влево/вправо** (плитки лежат в ряд); имена кнопок прежние.
6. **Подсказки строки «Новый вариант»:** «Новый вкус»/«Новый цвет» → «Вкус»/«Цвет». На 768 «Новый цвет» обрезался в колонке 96 px. Доступные имена полей («Новый вкус», «Новый цвет», «Новый SKU», «Остаток нового варианта») не менялись.
7. **Окно удаления на телефоне даёт 3 мелкие цели** (`admin-product-edit-delete` на 360/390/768): «Отмена» и «Удалить навсегда» (36 px, общий `ConfirmDeleteDialog`) и крестик «Закрыть» (16 px, общий `Dialog`). Я их не трогал: оба компонента общие для товара, категории и варианта, вне границ этой задачи, а снимок окна задан «по желанию». Предложение — ниже.
8. **Фикстура `editProduct: 'rich'`** включается только в двух новых экранах; витрина и остальные экраны не затронуты (хеши витрины совпали).
9. В `page.evaluate` харнесса нельзя объявлять именованные локальные функции: сборка `tsx` подставляет `__name`, которого нет в браузере (первый прогон новой метрики упал с `ReferenceError: __name is not defined`); метрика написана без них.

## Вопросы и блокеры к владельцу или управляющему

нет

## Состояние рабочего дерева

`git status --short` (каталог со снимками показан одной строкой; сам отчёт появляется в списке как `?? agent-bridge/reports/0022-product-edit-mobile.a1.md`):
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
 M e2e/demo-lifecycle.spec.ts
 M e2e/discount.spec.ts
 M e2e/order-flow.spec.ts
 M e2e/owner-branding.spec.ts
 M e2e/telegram-channel.spec.ts
 M package.json
 M src/domain/query-keys.test.ts
 M src/domain/query-keys.ts
 M src/features/admin/AdminRoutes.tsx
 M src/features/admin/AdminShopLayout.test.tsx
 M src/features/admin/AdminShopLayout.tsx
 M src/features/admin/api.test.ts
 M src/features/admin/api.ts
 M src/features/admin/components/ProductImagesEditor.tsx
 M src/features/admin/components/VariantsEditor.tsx
 M src/features/admin/pages/CategoriesPage.tsx
 D src/features/admin/pages/DashboardPage.tsx
 M src/features/admin/pages/ProductEditPage.test.tsx
 M src/features/admin/pages/ProductEditPage.tsx
 M src/features/admin/pages/ProductsPage.tsx
 M src/features/admin/pages/SettingsPage.tsx
 M src/styles/index.css
?? 3
?? agent-bridge/PROGRESS.md
?? agent-bridge/UI-BRIEF.md
?? agent-bridge/archive/
?? agent-bridge/design/
?? agent-bridge/reports/0013-ui-screenshot-harness.a1.md
?? agent-bridge/reports/0014-admin-tokens-and-save-bar.a1.md
?? agent-bridge/reports/0015-split-settings-into-three-pages.a1.md
?? agent-bridge/reports/0016-admin-shell-navigation.a1.md
?? agent-bridge/reports/0017-admin-hub.a1.md
?? agent-bridge/reports/0018-hub-grid-and-categories-mobile.a1.md
?? agent-bridge/reports/0019-products-view-pure.a1.md
?? agent-bridge/reports/0020-products-list-screen.a1.md
?? agent-bridge/reports/0021-product-create-single-pass.a1.md
?? agent-bridge/reports/0022-product-edit-mobile.a1.md
?? agent-bridge/reports/shots/
?? agent-bridge/reviews/0013-ui-screenshot-harness.a1.md
?? agent-bridge/reviews/0014-admin-tokens-and-save-bar.a1.md
?? agent-bridge/reviews/0015-split-settings-into-three-pages.a1.md
?? agent-bridge/reviews/0016-admin-shell-navigation.a1.md
?? agent-bridge/reviews/0017-admin-hub.a1.md
?? agent-bridge/reviews/0018-hub-grid-and-categories-mobile.a1.md
?? agent-bridge/reviews/0019-products-view-pure.a1.md
?? agent-bridge/reviews/0020-products-list-screen.a1.md
?? agent-bridge/reviews/0021-product-create-single-pass.a1.md
?? agent-bridge/reviews/~$11-vps-release-goals-2-3.a1.md
?? agent-bridge/tasks/0013-ui-screenshot-harness.md
?? agent-bridge/tasks/0014-admin-tokens-and-save-bar.md
?? agent-bridge/tasks/0015-split-settings-into-three-pages.md
?? agent-bridge/tasks/0016-admin-shell-navigation.md
?? agent-bridge/tasks/0017-admin-hub.md
?? agent-bridge/tasks/0018-hub-grid-and-categories-mobile.md
?? agent-bridge/tasks/0019-products-view-pure.md
?? agent-bridge/tasks/0020-products-list-screen.md
?? agent-bridge/tasks/0021-product-create-single-pass.md
?? agent-bridge/tasks/0022-product-edit-mobile.md
?? prompt1.md
?? prompt2.md
?? prompt3.md
?? promptresearch.md
?? scripts/ui-shots/
?? src/components/ui/sheet.tsx
?? src/components/ui/tooltip.tsx
?? src/domain/plural.test.ts
?? src/domain/plural.ts
?? src/features/admin/components/DraftPhotos.tsx
?? src/features/admin/components/DraftVariants.tsx
?? src/features/admin/components/EditProductForm.tsx
?? src/features/admin/components/NewProductForm.tsx
?? src/features/admin/components/PhotoTiles.tsx
?? src/features/admin/components/ProductImagesEditor.test.tsx
?? src/features/admin/components/ProductMainFields.tsx
?? src/features/admin/components/VariantLayout.tsx
?? src/features/admin/components/VariantsEditor.test.tsx
?? src/features/admin/design-form.test.ts
?? src/features/admin/design-form.ts
?? src/features/admin/form-utils.test.ts
?? src/features/admin/form-utils.ts
?? src/features/admin/fulfillment-form.test.ts
?? src/features/admin/fulfillment-form.ts
?? src/features/admin/hub/
?? src/features/admin/pages/FulfillmentPage.test.tsx
?? src/features/admin/pages/FulfillmentPage.tsx
?? src/features/admin/pages/HubPage.test.tsx
?? src/features/admin/pages/HubPage.tsx
?? src/features/admin/pages/ProductsPage.test.tsx
?? src/features/admin/pages/SettingsPage.test.tsx
?? src/features/admin/pages/StorePage.test.tsx
?? src/features/admin/pages/StorePage.tsx
?? src/features/admin/product-create.test.ts
?? src/features/admin/product-create.ts
?? src/features/admin/product-draft.test.ts
?? src/features/admin/product-draft.ts
?? src/features/admin/product-form.ts
?? src/features/admin/products-view.test.ts
?? src/features/admin/products-view.ts
?? src/features/admin/products/
?? src/features/admin/save-bar/
?? src/features/admin/shell/
?? src/features/admin/store-form.test.ts
?? src/features/admin/store-form.ts
?? src/test/admin-settings-kit.tsx
```
Ничего не закоммичено и не отправлено. На VPS не заходил, миграций нет, CI-стек не поднимался, временных файлов в репозитории нет (`adhoc-0022-*` не создавались; логи в `%TEMP%` удалены).

## Предложение следующего шага

(решает управляющий)
1. Мелкая задача: на телефоне сделать цели 44×44 у общих окон — `ConfirmDeleteDialog` («Отмена», «Удалить навсегда») и крестик «Закрыть» в `Dialog`; тогда `admin-product-edit-delete` тоже даст 0 мелких целей (затронет удаление товара, категории и варианта, нужны снимки всех трёх).
2. Задача 0023 (воркер сжатия фото) — по плану.
3. e2e в очередь владельцу: правились и не запускались `admin-product-create` и `discount` (0021); `catalog-delete`, `order-flow`, `admin-product-create` зависят от идентификаторов редакторов, которые 0022 сохранила, но тоже не запускались.
<!-- END -->
