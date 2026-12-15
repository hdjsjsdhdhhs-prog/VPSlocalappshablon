---
task: "0047"
attempt: 1
result: done
created: 2026-12-09
---

# Отчёт по задаче 0047, попытка 1

## Итог одной строкой
Форма «Новый товар» у магазина с опцией «Несколько складов» показывает блок «Остатки по складам» вместо поля «Остаток» и при «Создать товар» пишет остатки только по складам (никогда через `setStock`); сбой остатков даёт `partial`; названия складов на телефоне в две строки; при выключенной опции 24 из 24 снимков `admin-product-new*` побайтно равны базе «до»; `pnpm check` зелёный (2272 → 2307 тестов), мутации (а)–(е) убиты.

## Что сделано
- **`product-create.ts`**: `VariantDraft.warehouseStock?: Record<string, number>` (только склады > 0), новая обязательная зависимость `CreateDeps.setWarehouseStock`. Шаг A.3: если у строки `warehouseStock` задано, остаток пишется **только** им и только при непустом наборе; `setStock` в этом режиме не вызывается. `stockWritten`/`missingStock`/повтор — прежние. Строки без `warehouseStock` — путь прежний, слово в слово.
- **`product-draft.ts`**: `VariantRowState.warehouseStock?` (тексты полей по id склада), `validateVariantRows(rows, { warehouses })`: в режиме склада поле `stock` не проверяется, вместо него `diffStockEdits({}, тексты)`; ошибки — `RowsCheck.stockErrors` (ключ строки → склад → сообщение), `RowError` обычного режима не менялся; пустое поле = 0 (`warehouseFieldTexts`); `areRowsPristine` учитывает поля складов (пусто и «0» — форма не тронута).
- **`NewProductForm.tsx`**: `useWarehouseStock(shop.id, shop.multi_warehouse === true)` (общий кеш с 0046; при выключенной опции запросов нет); проверка строк со складами, когда они загружены; `createDeps.setWarehouseStock = setVariantWarehouseStock`; пока склады `loading` / `error`, «Создать товар» ничего не отправляет и пишет в панели «Остатки по складам ещё загружаются — повторите» / «Не удалось загрузить склады — нажмите «Повторить» в блоке». Проверка полей строк идёт первой («Проверьте выделенные поля»), потом состояние складов.
- **`DraftVariants.tsx`**: проп `warehouses` (`WarehouseStockState`) и `stockErrors`; при состоянии не `off` вместо поля «Остаток» — `StockBlock` (скелетон / `StockBlockError` с «Повторить» / `StockBlockEmpty`), колонки `EDIT_COLUMNS_WAREHOUSES`, подвал `stacked`, описание «Остатки ведутся по складам. «Всего» — то, что продаётся: отключённые склады не считаются.»; `aria-label` полей «Остаток: <вариант>, <склад>»; ошибки показываются после первой попытки «Создать». Разметка и текст при выключенной опции не менялись.
- **`StockBlock.tsx`** (решение 9): на < 640 название склада — `line-clamp-2 break-words` (на ≥ 640 `sm:line-clamp-none sm:truncate`, как было), поле `w-24` вместо `w-28`; `title` остаётся. Добавлен необязательный проп `disabled` (поля блокируются у уже созданных вариантов формы).
- **Харнесс**: `fixtures.ts` — `newProduct: 'created'` (записываются и товар, и варианты; остаток по складам отвечает сценарием `warehouses.write`), набор складов `long5` (пять складов, названия по 60 знаков без пробелов, два отключены); `stock-screens.ts` — 7 экранов `admin-product-new-wh*` (функция `newProductStockScreens`), подключены в `screens.ts`. У магазина без `warehouses` в сценарии по-прежнему ни таблицы, ни RPC складов.

## Изменённые файлы
Изменены:
- `src/features/admin/product-create.ts` — `warehouseStock`, `setWarehouseStock`, шаг A.3.
- `src/features/admin/product-draft.ts` — состояние строки, проверка по складам, `stockErrors`, `warehouseFieldTexts`, `areRowsPristine`.
- `src/features/admin/components/NewProductForm.tsx` — хук складов, проверка, `setWarehouseStock`, защита от «Создать» при загрузке/ошибке складов.
- `src/features/admin/components/DraftVariants.tsx` — блок складов в строке черновика.
- `src/features/admin/components/warehouse-stock/StockBlock.tsx` — две строки названия, `w-24`, проп `disabled`.
- `src/features/admin/product-create.test.ts` — **механически**: заглушка `fake()` получила `setWarehouseStock` и `server.warehouseWrites`; плюс новый `describe` для режима складов; старые тесты не менялись.
- `scripts/ui-shots/fixtures.ts`, `scripts/ui-shots/screens.ts`, `scripts/ui-shots/stock-screens.ts` — фикстуры и экраны.

Новые:
- `src/features/admin/product-draft.warehouses.test.ts` — 12 тестов проверки/«не тронуто»/текстов полей.
- `src/features/admin/components/NewProductForm.warehouses.test.tsx` — 13 тестов формы.
- `src/features/admin/components/warehouse-stock/StockBlock.test.tsx` — 4 теста (две строки, `w-24`, `disabled`).

`product-draft.test.ts`, `ProductEditPage.test.tsx`, `VariantsEditor.test.tsx`, `VariantsEditor.warehouses.test.tsx`, `StockDialogs.test.tsx` — **не менялись**, проходят.

## Проверки (только реально выполненные)
| Команда | Результат |
| --- | --- |
| SHA-256 `src/features/storefront/**` + `src/features/cart/**` до правок и после (`scratch0047-sha.cjs snap`/`cmp`, сравнение после мутаций и после `pnpm check`) | 58 файлов до, 58 после, расхождений 0 |
| `pnpm ui:shots --task 9948 --screens admin-product-new,admin-product-new-filled,admin-product-new-error --widths 360,390,768,1280` (до правок) и то же с `--task 9949` (после) | 24 PNG (3 экрана × 4 ширины × полный/`-vp`) в базе и после: **побайтно равны (SHA-256), расхождений 0**; `_summary.json` после: ok 24, прокрутки 0, `console.error` 0, неподменённых 0, внешних 0. Каталоги 9948/9949 удалены |
| `pnpm test src/features/admin/product-draft src/features/admin/product-create` | 3 файла, 52 теста прошли (после правок логики) |
| `pnpm test src/features/admin/components/NewProductForm.warehouses.test.tsx` | 13 тестов прошли |
| `pnpm test src/features/admin/components/warehouse-stock src/features/admin/components/VariantsEditor src/features/admin/pages/ProductEditPage` | 6 файлов, 136 тестов прошли (прежние тесты редактора и страницы без правок) |
| `pnpm ui:shots --task 0047 --screens <7 экранов admin-product-new-wh*> --widths 360,390,768,1024,1280` | 70 PNG, 70 без замечаний; прокрутки 0, `console.error` 0, неподменённых 0, внешних 0, `smallTargets` 0 |
| `pnpm ui:shots --task 0047 --screens admin-product-edit-wh,-five,-longtext,-dirty,-newrow --widths 360,390,768,1024,1280` (пересъёмка редактора 0046 после правки `StockBlock`) | 50 PNG, 50 без замечаний, те же нули |
| `_summary.json` каталога `shots/0047` | записей 120, ok 120, withFindings 0, прокрутка 0, consoleErrors 0, pageErrors 0, unmockedRequests 0, externalRequests 0, oversize 0; снимков с `smallTargets` > 0 — 0; самый большой PNG 201 888 байт |
| `pnpm check` (lint, typecheck, unit, tenant-names) на финальном дереве, **один прогон** | 0 ошибок; **120 файлов, 2307 тестов прошли (было 2272, +35)**; `check:tenant-names` ✔ (211 файлов) |
| Мутации (а)–(е) — таблица ниже | все убиты, откат по SHA-256 равен |

### Мутации
Скрипт заменял одну строку, гонял 8 файлов (`NewProductForm.warehouses.test.tsx`, `product-create.test.ts`, `product-draft.warehouses.test.ts`, `product-draft.test.ts`, `StockBlock.test.tsx`, `stock-grid.block.test.ts`, `stock-grid.test.ts`, `ProductEditPage.test.tsx`; 198 тестов), восстанавливал копию и сверял SHA-256 до/после.

| № | Мутация | Файл | Результат |
| --- | --- | --- | --- |
| а | `setWarehouseStock` получает все склады (в том числе 0), а не только > 0 | `product-draft.ts` | 5 упали (в т. ч. «keeps only the warehouses with a number above 0…», «writes the stock by warehouse for the rows that have any, only the warehouses above 0…»); SHA после = до |
| б | отключённый склад входит в «Всего» | `stock-grid.ts` | 2 упали («sums the typed numbers of the active warehouses…», ««Всего» follows the fields while typing and leaves the disabled warehouse out…»); SHA равен |
| в | в режиме склада дополнительно вызывается `setStock` | `product-create.ts` | 4 упали (в т. ч. «a variant with a warehouse set is never written through setStock…»); SHA равен |
| г | выключенная опция запрашивает склады из формы (`enabled = true`) | `NewProductForm.tsx` | 15 упали (в т. ч. «asks for no warehouses and no stock…», «the flag set to false behaves the same», два теста `ProductEditPage.test.tsx`: форма без складов дергала запрос); SHA равен |
| д1 | «Создать товар» при загрузке складов не останавливается | `NewProductForm.tsx` | 1 упал («while they load: a skeleton…»); SHA равен |
| д2 | то же при ошибке загрузки складов | `NewProductForm.tsx` | 1 упал («when they did not load…»); SHA равен |
| е | неверное число в поле склада не мешает создать товар (`ok` без `stockErrors`) | `product-draft.ts` | 3 упали («a wrong number is an error of its own warehouse…», «more than 1 000 000 is refused», «a wrong number is marked at its own field… nothing at all is created»); SHA равен |

## Критерии приёмки
- [x] `pnpm check` без ошибок; 2272 → 2307 — строка `pnpm check`.
- [x] Опция выключена: `admin-product-new`, `-filled`, `-error` на 360/390/768/1280 (+`-vp`) побайтно равны базе «до» (24/24); `fetchWarehouses`/`fetchWarehouseStock` из формы не вызываются (тесты «NewProductForm with the option off» + мутация г); старые тесты `product-create.test.ts` проходят без правок (только заглушка `setWarehouseStock`).
- [x] Включена: вместо «Остаток» блок складов, «Всего» только по активным с живым пересчётом, отключённый склад последним, `setStock` не вызывается (в), `setWarehouseStock` получает только склады > 0 (а), у строки без чисел вызова нет — `NewProductForm.warehouses.test.tsx`, `product-create.test.ts`.
- [x] Ошибка поля — у поля, фокус на нём, ничего не создаётся (е); пока склады грузятся/не загрузились — «Создать» ничего не отправляет и говорит почему (д1, д2).
- [x] Повтор после сбоя остатков не создаёт второй товар и не переписывает записанные строки (`product-create.test.ts`, новый `describe`: «the write of the 2nd row fails → partial…; the repeat writes only the missing row, no second product», «a repeat after full success writes nothing again»); сбой остатков → `partial` с названием варианта и переход на карточку (`NewProductForm` тест «the stock does not reach the warehouses: partial…»: `location.state.createdIncomplete = «Товар создан, но сохранилось не всё: остатки не записаны у: Клубника.»`) и снимок `admin-product-new-wh-partial`.
- [x] После правки 9: названия на 360/390 в две строки (снимки `-longtext`), пять складов × 60 знаков без пробелов — прокрутки нет, поля ≥ 44 на < 1024 (`_summary.json`, проверка `checkStockBlocks`).
- [x] Снимки: `_summary.json` чистый, `smallTargets` 0; открыты и описаны — раздел «Скриншоты».
- [x] SHA-256 витрины и корзины до/после равны (58/58); запрещённые файлы этой задачей не менялись (по времени изменения файлов после задачи изменены только перечисленные выше; `supabase/`, `infra/`, `package.json`, `storefront/**`, `cart/**`, `components/ui/*`, `save-bar/*`, `SettingsPage`, `StorePage`, `warehouses/*`, `VariantsEditor.tsx`, остальные файлы `warehouse-stock/*`, `ProductMainFields`, `DraftPhotos`, `ProductsPage` — не тронуты).
- [x] Мутации (а)–(е) роняют тесты, откат по SHA.

## Скриншоты
Каталог `agent-bridge/reports/shots/0047/`: имена `экран-ширина[-vp].png`, ширины 360/390/768/1024/1280, всего 120 (70 новых экранов формы + 50 пересъёмки редактора 0046). **Открыл глазами** (`read_file`) перечисленные ниже; остальные ширины и экраны проверены только по числам `_summary.json` и проверкам харнесса (нет прокрутки, нет ячеек и полей за правым краем блока/строки, поля и кнопки ≥ 44 на < 1024).

| Файл | Экран · ширина | Что видно |
| --- | --- | --- |
| `admin-product-new-wh-390.png` | форма «Новый товар», 3 склада · 390 | секции «Основное», «Фото», «Варианты и остатки · 2 варианта»; у «Молочный» блок «Остатки по складам», чип «Всего 24» (14 + 10, отключённые 6 не считаются), у третьего склада «не продаётся»; у «Классический» «Всего 8», в поле «8» фокус; «Активен» и ✕ в подвале; панель «Есть изменения» / «Создать товар» |
| `admin-product-new-wh-longtext-390.png` | пять складов по 60 знаков · 390 | названия в две строки с обрывом по знакам («Центральныйра / спределитель…»), поле справа 96 px, ничего не выходит за рамку; два отключённых помечены |
| `admin-product-new-wh-longtext-360-vp.png` | то же · 360 | названия в две строки, пять строк в блоке, «Всего 27», поле числа целиком, горизонтальной прокрутки нет |
| `admin-product-new-wh-five-768-vp.png` | пять складов · 768 | четыре ячейки в ряд, пятая («Склад у во…») одна на второй строке; «Всего 27» / «Всего 9»; без «Остаток» в шапке колонок: только «Вкус / Цвет / SKU» |
| `admin-product-new-wh-five-1280-vp.png` | пять складов · 1280 | все пять ячеек в один ряд у обоих вариантов, названия обрезаны многоточием в одну строку, отключённые подписаны «не продаётся» |
| `admin-product-new-wh-loading-390-vp.png` | склады грузятся · 390 | вместо блока скелетон, остальные поля доступны; в панели «Не сохранилось» и «Остатки по складам ещё загружаются — повторите», кнопка «Повторить» |
| `admin-product-new-wh-error-390-vp.png` | склады не загрузились · 390 | в блоке «Не удалось загрузить остатки» и «Повторить»; в панели «Не удалось загрузить склады — нажмите «Повторить» в блоке» |
| `admin-product-new-wh-invalid-390-vp.png` | неверное число · 390 | у поля «abc» красная рамка и «Только целое число, без знаков и пробелов.», в панели «Проверьте выделенные поля»; чип показывает «Всего 0» (сохранённый итог, пока одно поле неверно — решение 6 задачи 0046) |
| `admin-product-new-wh-partial-390.png` | карточка созданного товара · 390 | вверху «Товар создан, но сохранилось не всё: остатки не записаны у: Молочный. Добавьте недостающее ниже.»; в редакторе 0046 у «Молочный» блок со складами и нулями («Всего 0»), «Перенести» неактивна с «Переносить нечего.», ниже строка «Новый вариант» |
| `admin-product-edit-wh-390-vp.png` | редактор товара после правки `StockBlock` · 390 | «Склад на Заводской» и «Склад в центре» теперь в две строки, поле уже; «Всего 24», «Пополнить»/«Перенести» на всю ширину |
| `admin-product-edit-wh-longtext-360-vp.png` | редактор, длинное название · 360 | первое название в две строки с обрывом («Центральн / ыйраспре…»), остальные в две строки целиком |

Только по числам (не открывал): остальные ширины всех семи новых экранов; `-vp` ширин 768/1024/1280 для `-invalid`, `-loading`, `-error`, `-longtext`; все экраны `admin-product-edit-wh*` пересъёмки, кроме двух открытых выше (`-five`, `-dirty`, `-newrow` пересняты, но не открыты). Экраны редактора 0046 без блока складов в кадре (`-add`, `-add-invalid`, `-transfer`, `-transfer-error`, `-loading`, `-error`, `-invalid`) не переснимались: правка `StockBlock` на них не сказывается (кроме `-invalid`, у которого блок в кадре; он остался в `shots/0046/` со старым видом).

## Где ушло время
- Чтение задачи и кода, база «до» (SHA + `admin-product-new*`): ≈ 5 мин.
- Логика и тесты (`product-create`, `product-draft`): ≈ 10 мин; форма, `DraftVariants`, `StockBlock`, тест формы: ≈ 15 мин.
- Фикстуры и 7 экранов, первая съёмка 70 снимков: ≈ 8 мин (с первого раза без замечаний); пересъёмка редактора и база «после»: ≈ 6 мин.
- Мутации (7 прогонов по 198 тестов): ≈ 8 мин; `pnpm check`: ≈ 3 мин (один прогон).
- Просмотр снимков: ≈ 5 мин.
- Лишнее: параллельные `edit_file` одного файла отклонялись («modified concurrently»), 3 правки повторены последовательно; временный скрипт с одновременным созданием и запуском не находился — запущен отдельным вызовом.

## Не проверено и ограничения
- e2e (`pnpm e2e`, нужен локальный Supabase + Docker) и реальный PostgREST не запускались: RPC и таблицы в снимках — подмена харнесса; серверные коды (`multi_warehouse_disabled`, `warehouse_not_found`, `invalid_quantity`) проверены только на подмене и в unit-тестах.
- Клавиатура, порядок Tab, `prefers-reduced-motion`, скринридер в живом браузере не проверялись. Перенос фокуса на первое неверное поле проверен тестом jsdom и числом в харнессе (`document.activeElement` после «Создать товар»), а не руками.
- `pnpm check:edge-functions` (нужен Deno 2.1.4) не запускался — Edge-функции не менялись.
- Экран `admin-product-edit-wh-invalid` из 0046 после правки `StockBlock` не пересняли (остался со старым видом блока).
- Часть ширин и экранов смотрел только по числам (см. раздел «Скриншоты»).
- VPS не трогался (`owner_approval: none`).

## Отклонения от задачи и принятые решения
- **Структура ошибок строки**: `RowsCheck.stockErrors: Record<ключ строки, Record<id склада, сообщение>>` и `ValidateOptions { warehouses }` — на моё усмотрение по задаче; `RowError` не менялся.
- **`warehouseFieldTexts`** (пустое поле = 0) вынесена в `product-draft.ts` и используется и проверкой, и чипом «Всего» (иначе очищенное поле возвращало бы сохранённый итог).
- **Проп `disabled` у `StockBlock`** — сверх решения 9: после записи вариантов поля формы блокируются (как все поля строки).
- **Порядок защит в `save`**: сначала ошибки полей («Проверьте выделенные поля»), потом состояние складов — чтобы владелец видел сначала то, что исправляется у поля.
- **Чип «Всего» при неверном поле** показывает сохранённый итог (0 для нового варианта), как решено в 0046; на снимке `-invalid` это выглядит как «Всего 0» при 14 в соседнем поле. Если нужно иначе (считать только верные поля), это правка `liveTotal` и решение управляющего.
- **Пять складов на 768/1024**: четыре в ряд, пятая одна во второй строке (как в 0046, принято там).
- **Пересъёмка редактора 0046**: сняты 5 из 12 экранов (`edit-wh`, `-five`, `-longtext`, `-dirty`, `-newrow`) — те, где блок складов виден и затронут правкой 9; остальные не пересняты (см. «Не проверено»).
- **Снимок `-partial`**: харнесс переходит на карточку без новых моков — достаточно `newProduct: 'created'` (запись товара и вариантов) и `warehouses.write: 'fail'`; карточка читает вставленные в память строки.

## Вопросы и блокеры к владельцу или управляющему
- Нет.

## Состояние рабочего дерева
Это общее дерево всех этапов (много изменённых и новых файлов прежних задач); строки этой задачи (`git status --short -- <пути>`):
```
?? agent-bridge/reports/shots/0047/
?? scripts/ui-shots/
?? src/features/admin/components/DraftVariants.tsx
?? src/features/admin/components/NewProductForm.tsx
?? src/features/admin/components/NewProductForm.warehouses.test.tsx
?? src/features/admin/components/warehouse-stock/
?? src/features/admin/product-create.test.ts
?? src/features/admin/product-create.ts
?? src/features/admin/product-draft.ts
?? src/features/admin/product-draft.warehouses.test.ts
```
(Все эти файлы в Git ещё не добавлены — они созданы прежними задачами этапа 2 или этой; изменения этой задачи в прежних файлах точечные и перечислены выше. Временные файлы `scratch0047-*` удалены, каталоги `shots/9948`, `shots/9949` удалены.) Ничего не закоммичено и не отправлено.

## Предложение следующего шага
Список товаров и заказы по складам (оставшиеся пункты критерия 3 цели UX-3), затем витрина «наличие по складам».
<!-- END -->
