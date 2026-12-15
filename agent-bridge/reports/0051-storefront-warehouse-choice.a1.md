---
task: "0051"
attempt: 1
result: done
created: 2026-12-10
---

# Отчёт по задаче 0051, попытка 1

`result: done` с двумя оговорками, названными прямо: (1) сверку «до/после» для `storefront-home/product/cart` делала предыдущая сессия (оборвалась на `pnpm check`), базу `9951` она удалила по задаче, поэтому
**я не могу пересверить её заново** — число пикселей шума не сохранилось (раздел «Не проверено»); (2) в ходе работы тронуты два файла вне списка задачи (раздел «Отклонения»).

## Итог одной строкой
Витрина получила выбор склада: шлюз `WarehouseGate` перед любой страницей, экран выбора, кнопка склада на главной и нижний лист смены, запоминание в `localStorage`; при выключенной опции ни запросов, ни обращений к хранилищу. `pnpm check`: 2442 → **2500** тестов, 132 файла, без ошибок.

## Что сделано
- `Shop.multiWarehouse` (обязательное поле), столбец `multi_warehouse` в `SHOP_COLUMNS`, разбор `data.multi_warehouse === true`.
- `WarehouseGate` оборачивает содержимое `ShopFrame` (`Outlet` + `ScrollRestoration` + `BottomNav`): опция выключена → содержимое сразу, без запроса и без `localStorage`; загрузка → скелет (`role="status"`, «Загрузка складов»);
  ошибка без данных → `ErrorState` «Не удалось загрузить склады» + «Повторить»; `off`/`single` → содержимое; `choose` → экран выбора без нижней панели; `chosen` → содержимое на том же адресе.
- `StorefrontWarehouseContext` + `useStorefrontWarehouse()` (`warehouseId`, `warehouse`, `warehouses`, `canSwitch`, `select`); значение вне провайдера — «выключено».
- `WarehouseChoiceScreen` (`radiogroup`, предвыбран первый, roving tabindex, стрелки, Enter/Space, Enter = «Продолжить», липкая кнопка с `safe-area`), `WarehouseOption`/`WarehouseRadioGroup` (общие для экрана и листа).
- `WarehouseSwitcher` (кнопка `h-11`, `aria-haspopup="dialog"`, `aria-label="Склад: <название>. Сменить"`, возвращает `null` при `canSwitch = false`) + нижний лист «Склад» (Esc, затемнение, крестик, возврат фокуса, выбор применяется сразу).
- Хранилище `stored-warehouse.ts`: чтение/запись/стирание в `try/catch` с запасом в памяти; `shouldClearStoredChoice` → ключ стирается.
- Харнесс: фикстуры (`warehouses: three|five|long|single|none-active|error|pending`, `storedWarehouse: first|second|invalid`, анон видит только активные склады), 12 новых экранов с числовыми проверками.

**Порядок выкатки (одной строкой):** запрос магазина теперь просит столбец `multi_warehouse`, которого до миграции 0041 нет, — выкатка фронтенда раньше миграций сломает все магазины; R3 обязан применять миграции до переключения `current` (`release.sh`: бэкап → миграции → релиз).

## Изменённые файлы
Новые (`src/features/storefront/warehouses/`): `WarehouseGate.tsx` (+`.test.tsx`), `warehouse-context.ts`, `stored-warehouse.ts`, `FullScreen.tsx`, `WarehouseChoiceScreen.tsx` (+`.test.tsx`), `WarehouseOption.tsx`, `WarehouseRadioGroup.tsx`, `WarehouseSwitcher.tsx` (+`.test.tsx`).
Новые тесты: `src/features/storefront/api.warehouse.test.ts`, `src/features/storefront/pages/HomePage.warehouses.test.tsx`.
Существующие, разрешённые задачей: `StorefrontLayout.tsx` (подключение шлюза), `api.ts` (поле и столбец), `pages/HomePage.tsx` (импорт + одна строка `<WarehouseSwitcher />`).
Механически (поле `multiWarehouse: false` в фикстуре `Shop`, ожидания не менялись): `StorefrontLayout.test.tsx`, `pages/HomePage.test.tsx`, `pages/HomePage.variants.test.tsx`, `pages/ProfilePage.test.tsx`, `components/ShopHeader.test.tsx`, `src/features/admin/preview/preview-data.ts` (данные предпросмотра конструктора — поле обязательное).
Вне списка: `src/components/state-views.tsx` — необязательный проп `retryClassName` у `ErrorState` (см. «Отклонения»).
Харнесс: `scripts/ui-shots/fixtures.ts`, `run.ts`, `screens.ts`, новый `storefront-warehouse-screens.ts`.
Снимки: `agent-bridge/reports/shots/0051/` (168 PNG + `_summary.json`).

## Проверки (только реально выполненные)
| Команда | Результат |
| --- | --- |
| `pnpm test src/features/storefront/warehouses src/features/storefront/api.warehouse.test.ts src/features/storefront/pages/HomePage.warehouses.test.tsx` (этот ход) | 6 файлов, 62 теста прошли |
| `pnpm check` (lint + typecheck + test + tenant-names), этот ход | код выхода 0; **132 файла, 2500 тестов прошли** (было 2442, +58); `check:tenant-names` — ✔ (26 строк, 220 файлов) |
| `pnpm check` — первый запуск предыдущей сессии | упал только `scripts/lib/ci-stack.test.ts` (11 тестов, коды `3221225794`, «Worker exited unexpectedly»; прогон шёл 633 с под нагрузкой); файл не мой |
| `pnpm test scripts/lib/ci-stack.test.ts` отдельно | 40 из 40 прошли; повторный полный `pnpm check` — зелёный (строка выше). Та же картина, что в отчёте 0032 |
| `pnpm ui:shots --task 0051 …` (3 экрана × 4 ширины × 2 темы + 12 новых экранов, предыдущая сессия) | `_summary.json`: 168 снимков, 168 ок, прокрутка вбок 0, `console.error` 0, ошибок страницы 0, неподменённых запросов 0, внешних 0, больше 400 КБ — 0 (максимум 363 991 байт) |
| Мутации (а)–(е), `%TEMP%\mut0051.log` (предыдущая сессия) | см. таблицу ниже; все роняют тесты, откат точный по SHA-256 |
| SHA-256 `src/features/storefront/**` и `src/features/cart/**` до/после (`%TEMP%\sha0051-before.json`, 58 файлов; пересверено в этот ход) | изменились ровно 8: `api.ts`, `StorefrontLayout.tsx`, `HomePage.tsx` (разрешены) и 5 тестов с механическим `multiWarehouse: false` (`ShopHeader.test`, `HomePage.test`, `HomePage.variants.test`, `ProfilePage.test`, `StorefrontLayout.test`); остальные 50 равны; новые файлы — только перечисленные выше; `src/features/cart/**` не тронут |
| Поиск `#hex`, `rounded-[`, `rounded-xl`, `rounded-full`, `emoji` в нетестовых файлах `warehouses/` | совпадений нет; защитный тест исходников — в составе зелёного `pnpm check` |

Мутации (тесты — `warehouses/*.test.tsx`, `HomePage.warehouses.test.tsx`, `api.warehouse.test.ts`: 54 теста в прогоне):
| Мутация | Результат | SHA-256 (начало) до → после отката |
| --- | --- | --- |
| (а) шлюз пускает при `choose` | упало 9 | `316156E2…` → `316156E2…` |
| (б) опция выключена, но склады запрашиваются и читается хранилище | упало 2 | `316156E2…` → `316156E2…` |
| (в) недействительное значение не стирается | упало 4 | `316156E2…` → `316156E2…` |
| (г) кнопка склада рисуется при одном активном | упало 2 | `5FF491C6…` → `5FF491C6…` |
| (д) выбор не записывается в хранилище | упало 3 | `316156E2…` → `316156E2…` |
| (е) стрелки не переносят выбор | упало 1 | `254E12FC…` → `254E12FC…` |

## Критерии приёмки
- [x] `pnpm check` без ошибок; было 2442 → стало 2500 — строка `pnpm check` выше.
- [~] Опция выключена: `HomePage`/шлюз без опции — тестами (`HomePage.warehouses.test.tsx`: без провайдера разметка прежняя, старые `HomePage*.test.tsx` проходят; шлюз: ни `fetchPublicWarehouses`, ни `localStorage.*` не вызываются; мутация б). Побайтное равенство снимков `storefront-home/product/cart` с базой «до» **моей проверкой не подтверждено** — см. «Не проверено».
- [x] Включена, ≥ 2 активных, выбора нет: экран выбора вместо любой страницы, включая товар (`storefront-product-warehouse-*`, открыт глазами), нижней панели нет; «Продолжить» сохраняет и показывает ту же страницу; мутация (а).
- [x] `chosen`: содержимое сразу + кнопка склада с названием (`storefront-home-warehouse-390`, открыт); лист: выбор применяется сразу; `single`/`off` — ни выбора, ни кнопки (`…-single-*`, `…-none-active-*`; мутация г).
- [x] Недействительное значение стирается и выбор запрашивается снова (мутация в); выбор записывается (мутация д); исключение хранилища не ломает страницу (тест).
- [x] Клавиатура/`aria-*`: roving, стрелки, Enter/Space, Enter = «Продолжить» (мутация е); Esc и возврат фокуса у листа — тестами ролей и имён (скринридер/реальная клавиатура не запускались).
- [x] Загрузка и ошибка показаны. Открыты глазами: `choose-360`, `choose-1280`, `choose-long-360`, `choose-sharp-390`, `home-warehouse-390`, `home-warehouse-sheet-390-vp`, `choose-error-360`, `product-warehouse-360-vp` (описание ниже). Остальные — только числами `_summary.json`/`prepare`.
- [x] Радиусы/цвета — токены, `#hex`/эмодзи нет, тексты дословно по задаче.
- [x] SHA-256 остальных файлов до/после равны (таблица проверок); из существующих файлов изменены только `StorefrontLayout.tsx`, `api.ts`, `HomePage.tsx` + механически фикстуры `Shop` (+ `preview-data.ts`, `state-views.tsx` — см. «Отклонения»).
- [x] Мутации (а)–(е) роняют тесты, откат по SHA.

## Скриншоты
Каталог `agent-bridge/reports/shots/0051/`; имена `экран-ширина-тема[-vp].png`, 360/390/768/1280, тёмная и светлая темы (светлые — только числами). Открыты мной:

| Файл | Экран · ширина · тема | Что видно |
| --- | --- | --- |
| `storefront-warehouse-choose-360-dark.png` | выбор, 3 склада · 360 · тёмная | заголовок «Выберите склад», пояснение, три карточки (плашка с пином, название, адрес, часы); первая выбрана — рамка цвета primary и галочка; «Продолжить» липко внизу, страница в одну высоту экрана |
| `storefront-warehouse-choose-1280-dark.png` | то же · 1280 | колонка по центру `max-w-3xl`, кнопка внизу на ширину колонки; нижней панели нет |
| `storefront-warehouse-choose-long-360-dark.png` | длинные тексты · 360 | название без пробелов переносится на 3 строки внутри карточки; адрес и часы обрезаны «…» в 2 строки; галочка не наезжает на текст; горизонтальной прокрутки нет |
| `storefront-warehouse-choose-sharp-390-dark.png` | радиус 0 · 390 | карточки, плашки иконок и кнопка прямоугольные; круглая галочка — глиф иконки `CheckCircleIcon` (см. «Отклонения») |
| `storefront-home-warehouse-390-dark.png` | главная, выбран «Склад на Заводской» · 390 | кнопка склада над поиском: пин, название, шеврон; та же ширина и стекло, что у поиска; остальная главная прежняя (плавающая нижняя панель посреди кадра — особенность fullPage, см. PLAYBOOK §8) |
| `storefront-home-warehouse-sheet-390-dark-vp.png` | лист смены, 5 складов · 390 · vp | лист «Склад» снизу, крестик справа, 5 карточек, выбранная с рамкой и галочкой; страница под ним затемнена |
| `storefront-warehouse-choose-error-360-dark.png` | ошибка загрузки · 360 | по центру значок ошибки, «Не удалось загрузить склады», описание по умолчанию, кнопка «Повторить» |
| `storefront-product-warehouse-360-dark-vp.png` | ссылка на товар без выбора · 360 · vp | вместо страницы товара — экран выбора, нижней панели нет |

Остальные (скелет `choose-loading`, `choose-five`, `home-warehouse-long`, `-single`, `-none-active`, светлая тема, 768) — только числами: прокрутка вбок 0, `console.error` 0, неподменённых и внешних запросов 0.
Цели < 44×44: у 24 снимков старых экранов и у `home-warehouse-*` (7 на снимок) — те же 7 старых целей витрины, что и у `storefront-home-360-dark` (7); целей новых элементов (карточки, «Продолжить», кнопка склада, крестик, «Повторить») — 0 (экраны `storefront-warehouse-*`: сумма `smallTargets` = 0).

## Где ушло время
Сессия 1 (по `PROGRESS.md`): чтение и база снимков ≈ 8 мин; код ≈ 8 мин; тесты ≈ 10 мин; фикстуры и 12 экранов ≈ 13 мин; снимки 144 + 24 ≈ 13 мин; мутации ≈ 4 мин; первый `pnpm check` ≈ 11 мин (633 с, упал на `ci-stack.test.ts` под нагрузкой, сессия оборвалась).
Сессия 2: разбор состояния и чтение снимков ≈ 10 мин; повторный `pnpm check` ≈ 3,5 мин (198 с) — зелёный.

## Не проверено и ограничения
- **Побайтная сверка «после» с базой «до»** для `storefront-home/product/cart` (360/390/768/1280): её делала предыдущая сессия (заметка пульса: «красный набор снимков принят… 9951 удалён»), но каталог базы удалён по задаче, а размер шума в пикселях не записан. Я эту сверку не повторял. Подтверждено косвенно: в `HomePage.tsx` добавлена одна строка `<WarehouseSwitcher />` (+ импорт), старые `HomePage*.test.tsx` проходят без правок ожиданий, `WarehouseSwitcher` при `canSwitch = false` возвращает `null`, шлюз при выключенной опции отдаёт `children` как есть. Заново снять базу «до» невозможно (дерево не закоммичено, а HomePage.tsx в нём уже содержит правки 0033–0039 помимо этой задачи); если сверка нужна — отдельной задачей, с временным отключением шлюза.
- Не запускались: e2e, реальный PostgREST и БД (миграции 0041+ на CI-стеке/VPS здесь не участвуют), `pnpm check:edge-functions` (нет Deno).
- Клавиатура и скринридер — только роли, имена и состояния в компонентных тестах; живой проход Tab/стрелками не делался.
- Светлая тема, 768 px и снимки `-single`/`-none-active`/`-loading`/`-five`/`-long` главной — числами, глазами не открывались.
- Предпросмотр конструктора (`/builder-preview`) монтируется мимо `StorefrontLayout`, шлюз в нём не участвует (по коду); отдельным снимком не проверялся.

## Отклонения от задачи и принятые решения
1. **`src/components/state-views.tsx`** (вне списка): добавлен необязательный проп `retryClassName` у `ErrorState`; без него кнопка «Повторить» на экране ошибки склада была бы ниже 44 px. По умолчанию разметка всех прежних `ErrorState` не меняется. Альтернатива — собственная кнопка в шлюзе; выбрана минимальная правка.
2. **`src/features/admin/preview/preview-data.ts`**: `multiWarehouse: false` в тестовом `Shop` предпросмотра — поле обязательное, без него не проходит `tsc`. Поведение предпросмотра не меняется.
3. Круглая галочка выбранной карточки на `-sharp` остаётся круглой: это глиф иконки Phosphor, а не рамка элемента; числовая проверка квадратности относится к рамкам/плашкам/кнопкам. Если спецификация требует квадратный индикатор — поправит управляющий.
4. Длинное название без пробелов переносится (`break-words`), на `choose-long-360` занимает 3 строки; обрезка в 2 строки по задаче применена к адресу и часам, не к названию (в задаче для названия указан только `break-words`).
5. Мобильный корень: экран выбора и лист строго по задаче (`min-h-dvh`, `max-w-3xl`, лист `max-w-lg`); новых классов в `src/styles/index.css` не добавлено.

## Вопросы и блокеры к владельцу или управляющему
- Нет. Единственное для решения управляющего — нужна ли повторная побайтная сверка базы (см. «Не проверено»).

## Состояние рабочего дерева
`git status --short` (строки задачи; полное дерево содержит ~300 строк с накопленными изменениями этапа 2 — остальное не моё в этом ходе):
```
 M src/components/state-views.tsx
 M src/features/admin/preview/preview-data.ts
 M src/features/storefront/StorefrontLayout.test.tsx
 M src/features/storefront/StorefrontLayout.tsx
 M src/features/storefront/api.ts
 M src/features/storefront/pages/HomePage.test.tsx
 M src/features/storefront/pages/HomePage.tsx
 M src/features/storefront/pages/ProfilePage.test.tsx
?? src/features/storefront/api.warehouse.test.ts
?? src/features/storefront/components/ShopHeader.test.tsx          (изменён механически)
?? src/features/storefront/pages/HomePage.variants.test.tsx        (изменён механически)
?? src/features/storefront/pages/HomePage.warehouses.test.tsx
?? src/features/storefront/warehouses/
?? scripts/ui-shots/
?? agent-bridge/reports/shots/
```
Временные каталоги `shots/9951`, `scratch0051-*` удалены; логи — в `%TEMP%` вне репозитория. Ничего не закоммичено и не отправлено; на VPS не заходил.

## Предложение следующего шага
0052 — каталог по складу (запрос остатков по `warehouseId` из `useStorefrontWarehouse()`); контекст готов и форму менять не нужно.
<!-- END -->
