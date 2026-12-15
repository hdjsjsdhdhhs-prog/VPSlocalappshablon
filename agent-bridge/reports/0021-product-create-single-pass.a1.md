---
task: "0021"
attempt: 1
result: done
created: 2026-12-03
---

# Отчёт по задаче 0021, попытка 1

`result: done`. Все пункты «Что сделать» реализованы и проверены командами проекта. Не запускались только e2e (нужны Docker и локальный Supabase — так сказано в задаче). Пункт 1.1 (можно ли вставлять `id` с клиента) решён чтением миграций, без CI-стека; это отдельно названо в «Не проверено».

## Итог одной строкой

Новый товар создаётся одной страницей (основное · фото · варианты и остатки) одной кнопкой «Создать товар» через чистую оркестровку `createProductFlow`, повтор после сбоя на любом шаге не плодит товаров, вариантов, фото и остатков; карточка существующего товара сохраняется панелью «Сохранить»; из карточки можно вернуться в список с теми же параметрами.

## Что сделано

1. **`product-create.ts` + `product-create.test.ts` (20 тестов).** `createProductFlow(deps, draft, progress)`: шаг A — товар → варианты одним пакетным `insert` (только если у товара ещё нет вариантов) → остатки; шаг B — фото по очереди (первое — главное). `progress` помнит id товара, записанные остатки и фото, а также файлы, которые уже в хранилище, но без строки. Исходы: `created`, `partial`, `failed_before_product`, `failed_in_step_a`; тексты ошибок по-русски (`explainCreateError`).
2. **П. 1.1: клиентского `id` нет.** `grant insert (shop_id, category_id, name, description, base_price_minor, is_published, is_featured, sort_order) on public.products to authenticated` (`20261014090100_access_control.sql`, перед ним `revoke all on all tables in schema public from anon, authenticated`) и `grant insert (discount_price_minor)` (`20261113090000_…`). `id` в списке нет, других грантов на `products` в миграциях нет. Значит вставка с `id` из PostgREST отвечает «permission denied». Поэтому id берётся с сервера и запоминается в `progress` сразу после шага A.1; повтор защищён в пределах открытой страницы. Остаточный риск описан в «Отклонениях».
3. **API (`api.ts`):** добавлены `insertProduct` (без `id`), `fetchProductVariantRefs`, `insertVariantsBatch` (одна вставка, `price_override_minor: null`, `sort_order` по порядку строк). `createProduct` нигде больше не нужен (`git grep` пуст) и удалён вместе с его тестом; вместо него — три теста новых функций в `api.test.ts`.
4. **Страница «Новый товар»** (`components/NewProductForm.tsx`, режим `products/new` в `ProductEditPage.tsx`): три секции «Основное», «Фото», «Варианты и остатки», панель с подписью «Создать товар», защита от ухода, фокус на первом невалидном поле, исходы по задаче:
   - `created` → `replace` на `…/products?sort=new` + уведомление «Товар создан» с действием «Открыть»; кэш обновляется теми же ключами;
   - `partial` → переход на карточку созданного товара, вверху постоянный `Alert role="status"`: «Товар создан, но сохранилось не всё: …» и «Добавьте недостающее ниже.»; кнопки «Создать» там нет;
   - `failed_*` → страница остаётся, черновик цел, панель «Не сохранилось: …», «Повторить» использует тот же `progress`; пока идёт сохранение, повторное нажатие (кнопка, Ctrl+S) не запускает вторую оркестровку.
5. **Общие части:** `product-form.ts` (схема и правила основных полей — те же тексты, что были), `ProductMainFields.tsx` (одни и те же поля для создания и редактирования, те же `data-testid`), `product-draft.ts` (проверка строк вариантов черновика: границы и тексты `variantFormSchema`, дубли «вкус/цвет» через `findDuplicateCombos`, дубли SKU), `DraftVariants.tsx`, `DraftPhotos.tsx`.
6. **Редактирование существующего товара:** основные поля сохраняет панель оболочки (`useSaveBar`, подпись «Сохранить», «Отменить», `saveProductWithPrice` как раньше); `VariantsEditor` и `ProductImagesEditor` не менялись (задача 0022). Сообщение о частичном создании читается из `state` навигации.
7. **Возврат в список:** `ProductRow` кладёт в `state` ссылки `listSearch` (текущий `location.search` списка, вместе с чужими параметрами); «← Все товары» и переход после удаления ведут на `…/products` + `listSearch`; состояние без адресной формы (`^\?[^#]*$`) игнорируется.
8. **Малые пункты вердикта 0020:** колонка «Остаток» 7,5 → 10,5 rem и `lg:whitespace-nowrap` у чипа; «N из M» в статусе хаба склеен неразрывными пробелами (`hub-status.ts` и его тест).
9. **Харнесс и фикстуры:** экраны `admin-product-new`, `admin-product-new-filled`, `admin-product-new-error`, `admin-product-edit` (+ `-vp`); в `postgrest.ts` добавлена подмена POST (`insert: 'apply' | 'fail'`) с тестами; метрика геометрии секции вариантов печатает числа и роняет сценарий при нарушении.

## Изменённые файлы

Новые:
- `src/features/admin/product-create.ts`, `product-create.test.ts` — оркестровка и 20 тестов
- `src/features/admin/product-draft.ts`, `product-draft.test.ts` — черновик вариантов, 13 тестов
- `src/features/admin/product-form.ts` — общая схема и значения основных полей
- `src/features/admin/components/NewProductForm.tsx`, `EditProductForm.tsx`, `ProductMainFields.tsx`, `DraftVariants.tsx`, `DraftPhotos.tsx`

Изменённые (из них только мои правки по этой задаче; общий дифф дерева включает работу прошлых задач):
- `src/features/admin/pages/ProductEditPage.tsx` — разбор на `NewProductForm` / `ExistingProduct`, `listSearch`, `Alert` о частичном создании, возврат после удаления
- `src/features/admin/pages/ProductEditPage.test.tsx` — 47 тестов (см. «Изменённые ожидания»)
- `src/features/admin/api.ts`, `api.test.ts` — новые функции, `createProduct` удалён
- `src/features/admin/pages/ProductsPage.tsx`, `products/ProductRow.tsx` — `listSearch` в `state`; колонка «Остаток»
- `src/features/admin/hub/hub-status.ts`, `hub-status.test.ts` — неразрывные пробелы в «N из M»
- `e2e/admin-product-create.spec.ts` (переписан под новый поток), `e2e/discount.spec.ts` (`product-save` → `save-bar-save`, тост → статус панели)
- `scripts/ui-shots/screens.ts`, `fixtures.ts`, `postgrest.ts`, `postgrest.test.ts` — экраны, сценарий `newProduct`, подмена POST
- `agent-bridge/reports/shots/0021/` — 41 файл (максимум 346 КБ), `_summary.json`

`git diff --stat` по изменённым отслеживаемым файлам этой задачи: 7 files changed, 1054 insertions(+), 396 deletions(-) (новые файлы в `git diff` не входят: они не отслеживаются).

## Проверки (только реально выполненные)

| Команда | Результат |
| --- | --- |
| `pnpm test src/features/admin/product-create.test.ts` | 20 из 20 |
| `pnpm test src/features/admin/pages/ProductEditPage.test.tsx src/features/admin/pages/ProductsPage.test.tsx src/features/admin/hub src/features/admin/api.test.ts src/features/admin/product-draft.test.ts` | 6 файлов, 138 из 138 |
| `pnpm test scripts/ui-shots src/features/admin/pages/ProductsPage.test.tsx src/features/admin/hub src/features/admin/AdminShopLayout.test.tsx` (после правок харнесса) | 9 файлов, 195 из 195 |
| Мутация M1: в `product-create.ts` заменено `if (refs.length === 0) {` на `if (true) {` (убрана проверка «у товара уже есть варианты») | падают 5 тестов из 20; откат копией файла, SHA-256 до `15CD9387E4DB3283A317A9C34EF8E27CA33BDCF7B48148174B64093B486E653E` и после — совпали |
| Мутация M2: `if (progress.productId === null) {` → `if (true) {` (повтор снова вставляет товар) | падают 8 тестов из 20; SHA после отката совпал с тем же значением |
| Мутация M3 (страница): в `NewProductForm.tsx` `progress.current` → `newCreateProgress()` (`progress` не переносится между повторами) | падают 2 теста страницы («повтор тем же progress и черновиком», «повтор после блокировки полей»); SHA-256 до и после `9EE500355F1F1B36543083D7FB334BFFA5192463F7DB5A8EE6A091E7EB46BD7B` совпал |
| `pnpm check` (один, на финальном дереве) | `eslint .` без ошибок; `tsc -b --noEmit` без ошибок; `vitest run`: 79 файлов, 1275 тестов прошли; `check:tenant-names` ок |
| `pnpm ui:shots --task 0021 --screens admin-product-new,admin-product-new-filled,admin-product-new-error,admin-product-edit --widths 360,390,768,1280` | 28 снимков без замечаний; неподменённых запросов 0, внешних 0, `console.error` 0 |
| `pnpm ui:shots --task 0021 --screens admin-product-edit --widths 360,390,768,1280` (повтор с `-vp`) | 8 снимков без замечаний |
| `pnpm ui:shots --task 0021 --screens admin-products --widths 1024,1280` | 2 снимка, `checkProductRows` не упал; мелких целей 0 |
| `pnpm ui:shots --task 0021 --screens admin-dashboard --widths 360` | 2 снимка, мелких целей 0 |
| `pnpm ui:shots --task 0021 --screens storefront-home --widths 390,1280 --theme dark` + `Get-FileHash` против `shots/0014` | 4 из 4 SHA-256 совпали (`716085DDAF6A…`, `63B5A36F9C76…`, `E85496FDC17D…`, `AF3D8F814B5F…`) |
| `git status --short -- src/features/storefront supabase` | пусто |
| `git diff -- package.json` | единственное отличие от HEAD — строка `ui:shots` из задачи 0013; я `package.json` не трогал, зависимостей не добавлял |

### Перечень сбоев, покрытых тестами оркестровки, и таблица «шаг → исход → повтор»

| Сбой | Исход первого вызова | Что делает повтор тем же `progress` | Тест |
| --- | --- | --- | --- |
| Вставка товара | `failed_before_product`, товара нет, `progress.productId = null` | создаёт ровно один товар, затем всё остальное | «the product itself fails…» |
| Пакетная вставка вариантов | `failed_in_step_a`, товар есть, вариантов нет; остатки и фото не пробуются | не вставляет второй товар; вставляет варианты один раз | «the batch of variants fails…» |
| Ответ на пакет потерян после записи | `failed_in_step_a`, варианты уже в базе | `listVariants` находит их, повторной вставки нет, остатки пишутся по найденным id | «the answer … is lost AFTER it was written…» |
| Чтение вариантов | `failed_in_step_a` | дубликатов нет | «listing the variants fails…» |
| Остаток 2-й строки | `partial`, `missingStock: ['Банан']`, фото при этом записаны | пишет только недостающий остаток (всего 3 вызова: 1-й остаток один раз, 2-й дважды) | «the stock of the 2nd row fails…» |
| 2-я загрузка фото | `partial` «фото 1 из 3», 3-е не пробуется | 1-е фото не загружается заново, догружаются 2-е и 3-е (4 вызова загрузки всего) | «the 2nd photo fails…» |
| Файл в хранилище есть, строка `product_images` нет | `partial` | использует уже загруженный путь, новый файл не грузит | «a file reached the storage…» |
| Остатки и фото сразу | один `partial`, в тексте оба перечня | — | «stock and photos fail together…» |
| Сбой на каждом шаге подряд | `failed_before_product` → `failed_in_step_a` → `partial` → `created` | итог: 1 товар, 3 варианта, 3 фото, 3 файла, 2 записи остатков | «a failure on every step in a row…» |
| Двойное нажатие при известном `productId` | — | `insertProduct` не вызывается | «a second press while the product already exists…» |
| Повтор после полного успеха | `created` | на сервере ничего не меняется | «a repeat after full success…» |

Остальное: успех со всеми шагами (порядок и «главное» у фото, цена варианта не передаётся); товар без фото с одной строкой варианта; 10 фото; одинаковый вкус разного цвета — разные варианты; тексты ошибок (занятый SKU, дубль вкус/цвет, нет прав; сырой текст сервера не показывается).

### Изменённые ожидания в `ProductEditPage.test.tsx` и почему

Десять прежних тестов остались (названия те же). Что в них изменено, и только это:
- Страница теперь использует панель оболочки, поэтому рендер идёт в обёртке `SaveBarProvider` + `SaveBar` в data-роутере, а не в голом `MemoryRouter`.
- Клик `getByTestId('product-save')` заменён на `getByTestId('save-bar-save')`: панель не принимает собственный `data-testid`, а собственной кнопки на странице больше нет.
- Сохранение теперь асинхронное (панель), поэтому проверки вызова `saveProductWithPrice` стоят после `waitFor`, а не сразу после клика. Сами ожидания (аргументы вызова, `updateProduct` не вызывается, `discount_price_minor` и т. д.) не менялись.
- Тест «скидка не принимается» дополнен: проверяет ещё и ошибку на панели и фокус на поле. Ожидания `product-discount-error` и «ничего не сохранено» остались.
- Мок `../api` стал частичным (`importOriginal`), потому что новые компоненты и `delete-messages` берут из него больше функций; мок `ProductImagesEditor` оставлен.

Новые 37 тестов: единая панель на карточке (выкл/вкл, «Сохранено», сбой и «Повторить», «Отменить», архивная категория не предлагается); возврат в список с параметрами (чужие параметры, состояние без адреса, после удаления, правки удаляемой карточки не вызывают вопрос); создание (секции и «Основной вариант»; поток целиком через мок `api` с проверкой аргументов каждого вызова; охранник после успеха; валидация — пустое название, нет категории и цены, скидка ≥ цены/0, дубль вкус/цвет с фокусом на строке, остаток `-3`, ошибки строк не показываются до первой попытки); варианты (последнюю нельзя удалить, заголовок карточки, «Активен»); фото (до сохранения не загружаются, порядок/«Главное», «Выше/Ниже/Удалить» с освобождением URL, более 10, негодный файл); сбои (`failed_before_product`, `failed_in_step_a` с блокировкой полей и тем же `progress`, `partial` → `Alert`, двойное нажатие и Ctrl+S, уход с черновиком, чистая форма уходит без вопроса).

## Критерии приёмки

- [x] `pnpm check` проходит — строка «`pnpm check`» в таблице.
- [x] `pnpm test src/features/admin/product-create.test.ts` — 20 из 20; перечень сбоев и таблица выше; мутации M1 (5 падений) и M2 (8 падений), ещё M3 на странице.
- [x] `pnpm test src/features/admin/pages/ProductEditPage.test.tsx` — 47 из 47; изменённые ожидания перечислены выше.
- [x] Повтор после сбоя на каждом шаге не создаёт второй товар, не дублирует варианты, фото и остатки — таблица «шаг → исход → повтор».
- [x] На 360/390/768 у `admin-product-new*` нет горизонтальной прокрутки страницы и внутри секции вариантов; мелких целей < 44 px нет. Числа (`scrollWidth/clientWidth`): секция вариантов 326/326 (360), 356/356 (390), 718/718 (768), 974/974 (1280); список строк 278/278, 308/308, 670/670, 926/926; каждая строка варианта — без превышения; страница 360/360, 390/390, 768/768, 1280/1280. `smallTargets` в `_summary.json` у всех 24 снимков трёх экранов `admin-product-new*` равен 0.
- [x] Снимки `admin-product-new`, `-filled`, `-error`, `admin-product-edit` на 360, 390, 768, 1280 открыты и описаны — раздел «Скриншоты».
- [x] «← Все товары» возвращает в список с теми же `category/sort/status/stock/q` (и чужими параметрами) — тесты в блоке «back to the list, with its parameters».
- [x] Колонка «Остаток» на 1024/1280: чип в одну строку (снимки открыты); «Заполнено 7 из 7» на `admin-dashboard-360` без одинокой «7» (снимок открыт).
- [x] Витрина не менялась: `git status --short -- src/features/storefront` пуст; 4 из 4 хешей `storefront-home-*` совпали с `shots/0014`; `supabase/` не менялся; `package.json` мной не менялся.
- [x] `e2e/admin-product-create.spec.ts` и `e2e/discount.spec.ts` обновлены под новый поток без ослабления ожиданий (в create-спеке ожиданий стало больше: варианты, остатки, фото, единственность товара, возврат в список). **Не запускались** — нужны Docker и локальный Supabase.

## Скриншоты

Все — в `agent-bridge/reports/shots/0021/`; полные страницы и `-vp` (видимая область, где залипает панель). Из 41 файла (в том числе `_summary.json`) глазами открыты и просмотрены 20: все 16 полных снимков экранов `admin-product-new`, `-filled`, `-error`, `admin-product-edit` на 360, 390, 768 и 1280; `admin-products-1024` и `-1280`; `admin-dashboard-360`; `admin-product-new-error-390-vp`. Остальные `-vp` (15 штук) и `admin-dashboard-360-vp` проверены только метриками `_summary.json` (прокрутка, цели, консоль, сеть), `storefront-home-*` — только по хешу.

| Файл | Экран · ширина | Что видно |
| --- | --- | --- |
| `admin-product-new-{360,390,768,1280}.png` | Новый товар, пусто | Заголовок шапки «Новый товар»; панель «Все изменения сохранены» с серой выключенной «Создать товар»; «← Все товары»; секции «Основное» (пустые поля, подсказка про одну цену), «Фото» (0 из 10, плитка «Добавить фото», подпись «Фото загрузятся при создании товара.»), «Варианты и остатки» (1 вариант, карточка «Основной вариант»: Вкус · Цвет / SKU · Остаток 0 / «Активен» · кнопка удаления выключена). На 768 строка варианта — колонки с подписями-заголовками. Нижняя панель оболочки посередине полной страницы — эффект fullPage-снимка |
| `admin-product-new-filled-{360,390,768,1280}.png` | Черновик | Панель «Есть изменения» / «Есть несохранённые изменения» и «Создать товар»; название, категория «Чай», цена 590 и скидка 490 с превью «На витрине: 490 ₽ ~~590 ₽~~»; три цветных плитки фото, первая с подписью «Главное», «3 из 10»; три карточки вариантов (Молочный · Классический · «Жасмин · Зелёный»), остатки 12/0/5. На 360 карточки в две колонки, плитки по три в ряд |
| `admin-product-new-error-{360,390,768,1280}.png`, `-390-vp.png` | После «Создать товар» вставка вариантов ответила 500 | Панель красная «Не сохранилось» (на 1280 с полным текстом, «К ошибке») и кнопка «Повторить»; `Alert` «Товар уже создан, но варианты не записались…» со ссылкой «Открыть товар»; основные поля неактивны, секция вариантов с введёнными строками и активными полями — черновик цел |
| `admin-product-edit-{360,390,768,1280}.png` | Карточка существующего товара | Панель «Все изменения сохранены» и «Сохранить» (выключена); «← Все товары», «В архив», «Удалить»; «Карточка товара» без кнопки внутри формы (название, описание, категория «Чай», цена 590, скидка 490 с превью, порядок 10, «Опубликован»); ниже прежние редакторы: таблица вариантов (на 360 и 390 прокручивается внутри, на 768 и 1280 помещается — задача 0022) и фото со «Сделать главным» |
| `admin-products-1024.png`, `-1280.png` | Список товаров | Чипы «1 вар. нет в наличии» и «Нет в наличии» в одну строку в колонке «Остаток»; ни одна строка не выходит за край; на 1024 длинные названия обрезаются в две строки с многоточием, потому что колонка названия отдала место колонке остатка |
| `admin-dashboard-360.png` | Хаб | Плитка «Магазин и контакты»: «Заполнено» и под ним «7 из 7» одним блоком, без одинокой «7» |

В `admin-product-edit` метрика целей на 360/390/768 показывает 42 мелких цели: все 40 попавших в выборку — элементы редакторов вариантов и фото (Вкус, Цвет, SKU, Остаток, «Активен», «Сохранить», «Заменить», «Выше/Ниже», «Удалить»…), то есть объём задачи 0022; основные поля и панель целей < 44 не дают.

## Где ушло время

| Операция | Минуты |
| --- | --- |
| Чтение задачи, `CONTEXT.md`, кода, миграций; решение по п. 1.1 | 5 |
| `product-create.ts`, 20 тестов, мутации M1/M2 | 3 |
| Компоненты страницы, API, список, хаб | 7 |
| `ProductEditPage.test.tsx`: написание, разбор падения охранника панели (7 тестов), правки | 8 |
| e2e, харнесс (POST), сценарии экранов | 5 |
| `ui:shots` (пробный, правка целей 44 px и CDN, полные прогоны), просмотр снимков | ≈ 10 |
| Мутации на финальном дереве, `pnpm check` (≈ 100 с), отчёт | ≈ 10 |

## Не проверено и ограничения

- **e2e не запускались** (`admin-product-create`, `discount`, затронутые): нужны Docker и локальный Supabase (по задаче). Новый create-спек использует `setInputFiles` с 1×1 PNG и `save-bar-save`; его работа на живой базе не подтверждена.
- **П. 1.1 решён чтением миграций, а не интеграционным тестом на CI-стеке.** Вывод «клиент не может вставить `id`» следует из `revoke all` + явного списка столбцов в `grant insert`, и я не нашёл ни одной миграции, которая добавляла бы `id`. Ответ живой базы «permission denied» не наблюдался. CI-стек не поднимался (условие из раздела «CI-стек» задачи не наступило).
- **Живой Supabase и хранилище не использовались:** пакетная вставка вариантов, `admin_set_variant_stock`, загрузка в хранилище проверены на подмене (тесты и харнесс), не на сервере.
- Хранилище при `partial`/`failed` может остаться с загруженным, но не привязанным файлом (при потере ответа на `product_images`): повтор использует тот же путь; если пользователь уйдёт со страницы, файл останется сиротой. Очистки нет (как и у существующего `ImagePicker`).
- Глазами просмотрено 17 из 41 снимка (список выше); остальное — метриками.
- `pnpm check:edge-functions` не нужен (серверная часть не менялась).

## Отклонения от задачи и принятые решения

1. **Клиентского `id` нет** (п. 1.1, обоснование выше). В результате остаётся риск, который я не могу закрыть без миграции: если запись товара дошла до базы, а ответ потерян (обрыв сети), страница не узнает id, и «Повторить» создаст второй товар. Для управляющего: в `CONTEXT.md` учесть; если риск неприемлем — нужна отдельная расширяющая миграция (грант `id` в `insert` или RPC создания), решать вам. Пункт задачи «повтор при ошибке уникальности» без клиентского id неприменим; его заменяет тест «двойное нажатие при известном `productId`».
2. **Сбой остатка — это `partial`, а не `failed_in_step_a`.** Задача называет остатки и частью шага A, и частью перечня `partial`. Я выбрал: к `failed_in_step_a` относятся только «товар есть, вариантов нет» (повтор на странице), а нехватка остатков или фото — `partial` с перечнем, потому что пользователь не должен застревать на странице, если RPC остатка стабильно падает; он попадает на карточку и дописывает остаток там. Повтор вызова оркестровки при этом по-прежнему безопасен (таблица выше).
3. **После появления строки товара поля «Основное» блокируются** (`fieldset disabled`) и показывается `Alert` со ссылкой «Открыть товар»; строки вариантов блокируются, когда варианты записаны. Причина: повтор не переписывает уже созданную строку товара, и правки в ней тихо потерялись бы. Это не было в задаче; без этого повтор нечестен. Фото и строки вариантов, ещё не записанных, остаются редактируемыми (нужно, например, при занятом SKU).
4. **Фото в черновике — плитки с панелью действий выбранной плитки**, а не четыре кнопки на каждой плитке: при трёх плитках в ряд на 360 четыре цели 44×44 не помещаются. Действия те же: «Сделать главным», «Выше», «Ниже», «Удалить фото»; «Выше/Ниже» — влево/вправо.
5. **`data-testid="product-save"` исчез:** панель оболочки не принимает свой `data-testid`, менять общий компонент панели я не стал (граница задачи); тесты и e2e используют `save-bar-save`. Тост «Товар сохранён» при редактировании больше не показывается: его заменил статус панели «Сохранено» (в `discount.spec.ts` ожидание заменено на `save-bar-status` «Сохранено»).
6. **Карточка товара не перемонтируется после сохранения** (`key={p.id}` вместо `key={p.updated_at}`): иначе провайдер панели терял бы фазу «Сохранено». После сохранения форма сбрасывается на сохранённые значения.
7. **Переход после создания откладывается на одну задачу** (`setTimeout(0)`) и идёт после того, как панель увидела чистую страницу: `useBlocker` принимает новое состояние в эффекте `NavigationGuard`, который выполняется после эффекта страницы в том же коммите, и без паузы охранник показывал диалог «Сохранить изменения?» после успешного создания. Тем же приёмом — «удалить товар с несохранёнными правками».
8. **Харнесс:** `postgrest.ts` научен подменять POST (`insert: 'apply' | 'fail'`) и добавлены тесты; текст «запись не подменяется» сохранён, чтобы существующие тесты не менялись. Выбор «подменой ответа можно» из п. 6 задачи — подмена сделана, `admin-product-new-error` снят.
9. **Харнесс и CDN:** `prepareImage` с `useWebWorker: true` просит у `cdn.jsdelivr.net` скрипт воркера (`browser-image-compression@2.0.2/dist/browser-image-compression.js`); без него библиотека сжимает в основном потоке (фото добавились). В сценарии `admin-product-new-filled` этот запрос отрезан до общей блокировки, иначе он засчитывался бы как внешний. Само приложение в проде делает этот внешний запрос — это существующее поведение (не из этой задачи); предложение — в «Предложении следующего шага».
10. В полях основных данных сообщения об ошибках теперь `text-destructive-text` (токен админки, как на других страницах панели) вместо `text-destructive`; на целях 44 px поля, кнопки и триггер категории стали `max-lg:h-11` (для `SelectTrigger` — `max-lg:data-[size=default]:h-11`, как в `ProductsToolbar`).
11. Колонка «Остаток»: 10,5 rem (в задаче «примерно 10 rem»), чтобы чип «N вар. нет в наличии» с двузначным N не упирался в край.
12. На странице создания есть «← Все товары» (как на карточке), своего заголовка «Новый товар» нет — его даёт шапка оболочки; тест проверяет форму по имени `Новый товар`.
13. Пакет вариантов пишет `sort_order` по порядку строк (в одном `insert` у всех одинаковый `created_at`, порядок иначе был бы случайным).
14. Посторонний файл `работаю` в корне репозитория (я создал его по ошибке перенаправления `>` в строке пульса) удалён; файл `3` в корне был до начала работы и не мой.

## Вопросы и блокеры к владельцу или управляющему

- Нужна ли расширяющая миграция, чтобы закрыть остаточный риск «ответ потерян после успеха» (отклонение 1)? Без неё безопасность повтора — только в пределах открытой страницы.

## Состояние рабочего дерева

`git status --short` (вывод команды; строки без `agent-bridge/reports/shots/…` — каталог со снимками показан одной строкой):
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
?? agent-bridge/reports/shots/
?? agent-bridge/reviews/0013-ui-screenshot-harness.a1.md
?? agent-bridge/reviews/0014-admin-tokens-and-save-bar.a1.md
?? agent-bridge/reviews/0015-split-settings-into-three-pages.a1.md
?? agent-bridge/reviews/0016-admin-shell-navigation.a1.md
?? agent-bridge/reviews/0017-admin-hub.a1.md
?? agent-bridge/reviews/0018-hub-grid-and-categories-mobile.a1.md
?? agent-bridge/reviews/0019-products-view-pure.a1.md
?? agent-bridge/reviews/0020-products-list-screen.a1.md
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
?? src/features/admin/components/ProductMainFields.tsx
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

Ничего не закоммичено и не отправлено. На VPS не заходил, миграций нет, CI-стек не поднимался, временных файлов в репозитории нет (`adhoc-0021-*` не создавались; логи в `%TEMP%` удалены).

## Предложение следующего шага

(решает управляющий)
1. Задача 0022 (адаптивность `VariantsEditor` и `ProductImagesEditor` при редактировании): в `admin-product-edit` на 360–768 осталось 42 мелких цели и внутренняя прокрутка таблицы вариантов — всё из этих двух редакторов.
2. Решение по миграции для `id` товара (вопрос выше).
3. `prepareImage` в проде тянет скрипт воркера с `cdn.jsdelivr.net`: передать `libURL` с собственного адреса или `useWebWorker: false` (отдельная маленькая задача, затрагивает все загрузки фото и политику CSP/приватности).
<!-- END -->
