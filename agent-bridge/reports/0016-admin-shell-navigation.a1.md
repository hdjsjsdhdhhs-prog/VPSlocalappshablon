---
task: "0016"
attempt: 1
result: done
created: 2026-12-02
---

# Отчёт по задаче 0016, попытка 1

## Итог одной строкой
Горизонтальные вкладки заменены оболочкой: боковая панель на ≥ 1024 px, нижняя панель из 5 слотов + лист «Ещё» и перекомпонованная шапка на < 1024 px; `pnpm check` зелёный (1036 тестов), 68 снимков без замечаний по оболочке, витрина побайтово совпадает с `0014`. e2e не запускались.

## Что сделано
- `shell/sections.ts`: `ADMIN_SECTIONS` (10 разделов, порядок и маршруты §3.1, описания из §4.2, иконки Phosphor — компоненты), `PRIMARY_SECTIONS`/`SECONDARY_SECTIONS`, `activeSection` (карточка товара подсвечивает «Товары»), `pageTitle`/`pageKind`, `formatNewOrders` («99+»), `ordersLabel` («Заказы, N новых»).
- `components/ui/sheet.tsx` и `tooltip.tsx` поверх `radix-ui` (новых зависимостей нет).
- `AdminSidebar` (≥ 1024): «Мои магазины», название с `title`, чипы режима, 10 пунктов, `aria-current`, счётчик, сворачивание с `aria-expanded`, подсказки в свёрнутом виде, состояние в `localStorage['admin-sidebar-collapsed']`.
- `AdminBottomNav` (< 1024): 5 слотов, подписи всегда, бейдж, «Ещё» подсвечено на разделе не из панели, скрывается при экранной клавиатуре (`use-keyboard-open.ts`: `visualViewport` < 75 % и активное поле ввода).
- `MoreSheet`: 6 остальных разделов строками ≥ 60 px с `description` вместо статуса, затем «Мои магазины», «Витрина» (`target="_blank" rel="noreferrer"`), «Выйти».
- `AdminHeader`: компьютер — `h1` раздела (для карточки товара «Товар»/«Новый товар» + крошка «Товары»), «Витрина», «Выйти»; телефон — 56 px, не залипает, кнопка «назад» («На главную» / «Товары»), на главной плашка магазина, «Открыть витрину», «⋯» (меню «Мои магазины», «Выйти»), без чипа режима. `ModeChips` вынесены отдельно; на главной телефона это первая строка над `DashboardPage`.
- `AdminShopLayout`: сборка оболочки, ссылка «Перейти к содержимому» → `<main id="admin-main" tabIndex={-1}>`, одна `nav` условным рендером (`use-media-query.ts`, без `matchMedia` считает телефоном), отступы 16/24/32, `padding-bottom` под нижнюю панель; `AdminShopContext`, загрузка/ошибка/«Нет доступа», `SaveBarProvider`/`SaveBar`/`data-save-scope` без изменений.
- Счётчик новых заказов: `fetchNewOrdersCount` (head-счётчик) в `api.ts`, ключ `['admin','shop',shopId,'new-orders-count']` в `query-keys.ts`, `staleTime` 30 с, `refetchOnWindowFocus`; при ошибке бейджа нет.
- CSS: `scroll-padding-bottom` под нижнюю панель на < 1024 (рядом с правилом из 0014).
- Харнесс: сценарии `admin-more-sheet` (≤ 768), `admin-sidebar-collapsed` (≥ 1024), метрики оболочки в `_summary.json` (`shellNavCount`, `bottomNavGapPx`, `shellSmallTargets`; `shellNotes` в `summary.ts` с тестами), фикстура: 2 новых заказа.
- e2e: `order-flow.spec.ts` ищет ссылку по `/^Заказы/` — при новых заказах имя ссылки «Заказы, N новых», а `exact: 'Заказы'` её бы не нашёл.

## Изменённые файлы
Новые: `src/features/admin/shell/*` (sections, AdminSidebar, AdminBottomNav, MoreSheet, AdminHeader, ModeChips, OrdersBadge, use-media-query, use-keyboard-open, use-new-orders-count, use-sign-out + `sections.test.ts`), `src/components/ui/sheet.tsx`, `src/components/ui/tooltip.tsx`, `agent-bridge/reports/shots/0016/`.
Изменены в этой задаче: `src/features/admin/AdminShopLayout.tsx`, `AdminShopLayout.test.tsx`, `api.ts`, `src/domain/query-keys.ts`, `src/styles/index.css`, `scripts/ui-shots/{screens,fixtures,run,summary}.ts` (+ тесты), `e2e/order-flow.spec.ts`.
Прочие `M`/`??` в `git status` (страницы `Settings/Store/Fulfillment`, `save-bar/`, форма-хелперы, e2e 0015, `package.json`) — результат 0013–0015, в этой задаче не менялись.

## Проверки (только реально выполненные)
| Команда | Результат |
| --- | --- |
| `pnpm test src/features/admin/AdminShopLayout.test.tsx src/features/admin/shell` | 2 файла, 45 тестов прошли (до исправления из «Отклонений») |
| `pnpm test src/features/admin/AdminShopLayout.test.tsx` (после исправления + 2 новых теста) | 37 прошли |
| Мутация: вернул функцию в `className` `NavLink` листа «Ещё» → `pnpm test … -t "sheet rows keep"` | новый тест упал; исправление возвращено |
| `pnpm typecheck` | без ошибок |
| `pnpm check` (финальный, на итоговом дереве) | lint 0 ошибок, 1 предупреждение (`ProductEditPage.tsx:68`, файл не менялся); 71 файл, 1036 тестов прошли; `check:tenant-names` ок |
| `pnpm ui:shots --task 0016 --screens admin-dashboard,admin-orders,admin-products,admin-product-edit,admin-settings-dirty,admin-store,admin-categories,admin-more-sheet,admin-sidebar-collapsed --widths 360,390,768,1280 --viewport` | 64 снимка; 60 без замечаний, 4 с замечаниями (все — `admin-categories` 360/390, см. ниже); `console.error` 0, неподменённых и внешних запросов 0 |
| `pnpm ui:shots --task 0016 --screens storefront-home --widths 390,1280 --theme dark --viewport` | 4 снимка без замечаний |
| `Get-FileHash` `storefront-home-{390,1280}-dark[-vp].png`: `0014` против `0016` | все 4 пары SHA-256 совпадают; `git status src/features/storefront` пуст |
| `git grep -n "Разделы магазина" -- e2e` | 7 мест; по именам ссылок нашлись, кроме «Заказы» (поправлено, см. выше) |

`_summary.json` по оболочке (все 64 админ-снимка): `shellNavCount` = 1 везде; на < 1024 зазор между концом содержимого и верхом нижней панели 15…377 px (≥ 0, панель ничего не перекрывает); `shellSmallTargets` = 0 (оболочка, цели ≥ 44×44).

## Критерии приёмки
- [x] `pnpm check` без ошибок — строка «финальный».
- [x] Вкладок нет; ≥ 1024 — боковая панель, 10 разделов в порядке §3.1; < 1024 — 5 слотов и лист «Ещё» (6 разделов + «Мои магазины», «Витрина», «Выйти»); всегда одна `nav aria-label="Разделы магазина"` — тесты `AdminShopLayout.test.tsx` («exactly one navigation…», порядок и `href` всех 10) и `shellNavCount` = 1 на всех снимках.
- [x] Маршруты, права, логика страниц не менялись: в этой задаче `src/features/admin/pages/` не трогал. Накопленный `git diff` по `pages/` непустой только из-за `SettingsPage.tsx` из 0015.
- [x] Шапка телефона 56 px (`h-14`), не залипает (тест), без чипа режима (тест + снимок `admin-dashboard-390-vp`); компьютер — название раздела, «Витрина», «Выйти»; панель сохранения под шапкой не перекрыта (`admin-settings-dirty-390-vp`, `-1280-vp`, просмотрены).
- [x] Цели ≥ 44×44 в оболочке (`shellSmallTargets` = 0); состояние боковой панели в `localStorage` (тесты); Tab/Enter/Esc и «Перейти к содержимому» — тесты.
- [x] Скриншоты в `shots/0016/` (список ниже); для залипающих панелей есть `-vp`.
- [x] Витрина не менялась; хеши совпали с `0014`.

## Скриншоты
Папка `agent-bridge/reports/shots/0016/`: 68 PNG + `_summary.json`, все ≤ 400 КБ (`oversize` 0). Имена `экран-ширина[-vp].png`, ширины 360/390/768/1280.
Экраны: `admin-dashboard`, `admin-orders`, `admin-products`, `admin-product-edit`, `admin-settings-dirty` (панель «Есть изменения»), `admin-store`, `admin-categories` — на 4 ширинах; `admin-more-sheet` — 360/390/768; `admin-sidebar-collapsed` — 1280; `storefront-home-{390,1280}-dark[-vp]` — для сравнения хешей.
Лично просмотрены (остальные — только по метрикам `_summary.json`):
| Файл | Экран · ширина · тема | Что видно |
| --- | --- | --- |
| `admin-dashboard-390-vp.png` | главная · 390 · тёмная | шапка 56 px: плашка магазина, название, «витрина», «⋯»; под ней чип «Опубликован»; внизу 5 слотов, бейдж «2» у «Заказы», «Оформлен…» обрезано |
| `admin-dashboard-1280-vp.png` | главная · 1280 | боковая панель с 10 пунктами, активная «Главная», бейдж «2», «Свернуть»; в шапке «Витрина» и «Выйти» |
| `admin-more-sheet-390-vp.png` | лист «Ещё» · 390 | 6 строк: плашка иконки, название, описание, стрелка справа; ниже «Мои магазины», «Витрина», «Выйти» |
| `admin-sidebar-collapsed-1280-vp.png` | свёрнутая панель · 1280 | только иконки, активная «Главная» с полосой слева, бейдж «2» на иконке «Заказы» |
| `admin-product-edit-390-vp.png` | карточка товара · 390 | кнопка «назад», «Товар», внизу активен слот «Товары» |
| `admin-settings-dirty-390-vp.png`, `-1280-vp.png` | оформление с правкой · 390 / 1280 | панель «Есть изменения / Сохранить» сразу под шапкой, не перекрыта; на 390 активен слот «Оформление» |
| `admin-orders-768-vp.png` | заказы · 768 | шапка «назад / Заказы», активен слот «Заказы» с бейджем, список не уходит под панель |

## Где ушло время
- Обе сессии: полный `pnpm check` ≈ 89 с каждый (2 прогона); узкие прогоны тестов оболочки ≈ 15 с.
- `ui:shots` на 64 снимка — снимал дважды (до и после исправления), время отдельно не замерял.
- Разбор после обрыва прошлой сессии: перечитать код и сверить тесты/харнесс — быстро, потому что почти всё уже было написано; пульс при этом отставал от факта.

## Не проверено и ограничения
- e2e (`pnpm e2e`) не запускались (нужны Supabase + Docker, по протоколу). Имена ссылок проверены только по `git grep`; правка в `order-flow.spec.ts` не прогонялась.
- Реальная экранная клавиатура (iOS/Android) не проверялась: поведение покрыто тестом с подменой `visualViewport`.
- Наведение (hover) и подсказки свёрнутой панели в браузере не снимались; подсказки покрыты только тем, что `aria-label` остаётся.
- Снимки 360/768 и экраны `admin-products`, `admin-store`, `admin-categories` я лично не открывал — только метрики `_summary.json` (одна `nav`, зазор, цели, прокрутка).
- `pnpm check:edge-functions` (Deno) не относится к задаче.

## Отклонения от задачи и принятые решения
- **Найден и исправлен баг по снимкам.** В свёрнутой боковой панели и в листе «Ещё» `NavLink` с функцией в `className` стоял под `asChild` (`TooltipTrigger`, `SheetClose`). `Slot` Radix склеивает `className` через `join`, функция превращалась в текст, и пропадали все классы: строки листа ложились столбиком (стрелка под текстом), бейдж «Заказы» уезжал в угол панели, подсветка активного пункта терялась. Тесты 45/45 этого не ловили. Исправление: активность считается через `useLocation` + `activeSection` и в `NavLink` уходит строка классов; добавлено 2 регресс-теста (свёрнутая панель; строки листа), мутацией подтверждено, что лист-тест падает на старом коде.
- Подпись «Оформление» в нижней панели на 390 и 360 px обрезается до «Оформлен…» (`truncate`, 12/500, слот ≈ 78 px). Задача требует `truncate`, поэтому оставил. Макеты рисуют полное слово: решить управляющему (короче подпись в панели или 11 px).
- В задаче сказано «остальные 5 разделов», в таблице §3.1 после 4 слотов остаётся 6 — лист показывает 6 (так в тесте и на снимке).
- Горизонтальная прокрутка 483 > 360/390 у `admin-categories` была и в базовых снимках `0013`; это содержимое `CategoriesPage`, страницы в задаче трогать нельзя. Предлагаю отдельной задачей.
- «Мелкие цели» на страницах (формы категорий и т. п., 15–41 штук) — это содержимое страниц, не оболочка; в критерий не входят.

## Вопросы и блокеры к владельцу или управляющему
- Подпись «Оформление» в нижней панели: оставить с обрезанием или сократить (см. выше).
- Горизонтальная прокрутка `CategoriesPage` на 360/390 — отдельная задача?

## Состояние рабочего дерева
`git status --short` (срез по `src`, `e2e`, `scripts`, `package.json`):
```
 M e2e/demo-lifecycle.spec.ts
 M e2e/order-flow.spec.ts
 M e2e/owner-branding.spec.ts
 M e2e/telegram-channel.spec.ts
 M package.json
 M src/domain/query-keys.ts
 M src/features/admin/AdminRoutes.tsx
 M src/features/admin/AdminShopLayout.test.tsx
 M src/features/admin/AdminShopLayout.tsx
 M src/features/admin/api.ts
 M src/features/admin/pages/SettingsPage.tsx
 M src/styles/index.css
?? agent-bridge/PROGRESS.md
?? scripts/ui-shots/
?? src/components/ui/sheet.tsx
?? src/components/ui/tooltip.tsx
?? src/features/admin/design-form.test.ts
?? src/features/admin/design-form.ts
?? src/features/admin/form-utils.test.ts
?? src/features/admin/form-utils.ts
?? src/features/admin/fulfillment-form.test.ts
?? src/features/admin/fulfillment-form.ts
?? src/features/admin/pages/FulfillmentPage.test.tsx
?? src/features/admin/pages/FulfillmentPage.tsx
?? src/features/admin/pages/SettingsPage.test.tsx
?? src/features/admin/pages/StorePage.test.tsx
?? src/features/admin/pages/StorePage.tsx
?? src/features/admin/save-bar/
?? src/features/admin/shell/
?? src/features/admin/store-form.test.ts
?? src/features/admin/store-form.ts
?? src/test/admin-settings-kit.tsx
```
Ничего не закоммичено и не отправлено. На VPS не заходил. Временных файлов в репозитории нет (логи прогонов — в `%TEMP%`).

## Предложение следующего шага
0017: хаб с плитками (описания уже в `ADMIN_SECTIONS`, статусы листа «Ещё» подключить там же) и, отдельно, исправление горизонтальной прокрутки `CategoriesPage` на узких экранах.
<!-- END -->
