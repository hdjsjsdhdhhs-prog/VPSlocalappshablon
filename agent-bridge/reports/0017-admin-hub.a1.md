---
task: "0017"
attempt: 1
result: done
created: 2026-12-02
---

# Отчёт по задаче 0017, попытка 1

## Итог одной строкой
«Главная» стала хабом (сводка, «Начало работы», 9 плиток со статусами, последние заказы), те же статусы показаны в листе «Ещё», подписи нижней панели больше не обрезаются; `pnpm check` зелёный (1121 тест), 34 снимка без замечаний, витрина побайтово совпадает с `0014`. e2e не запускались, новые запросы к реальному PostgREST не выполнялись (только подмена харнесса).

## Что сделано
- `src/domain/plural.ts` (+ тест 1, 2, 4, 5, 11, 12, 14, 21, 22, 25, 101, 111): `plural(n, one, few, many)` через `Intl.PluralRules('ru')`; готовой функции в коде не было (`git grep plural` пуст).
- `hub/hub-status.ts` (+ `hub-status.test.ts`, 41 тест): чистые функции статусов по таблице §4.2 дословно — `ordersStatus`, `productsStatus`, `categoriesStatus`, `designStatus` + точка расширения `themePresetName` (пока `null`, пресет = «Своя»), `fulfillmentStatus`, `storeCompleteness` (ровно 7 признаков) / `storeStatus`, `botStatus`, `notificationsStatus`, `broadcastStatus`, `sectionState` (запрос → `loading` / `error` «—» / `ready`; `forbidden` → «Только для владельца»), `buildGettingStarted` (порог контактов 4 из 7), `isGettingStartedVisible`.
- `api.ts`: `fetchHubCounts` — пять параллельных `head`-счётчиков внутри `Promise.all` (новые, «в работе», товары не в архиве, категории, варианты `out_of_stock` активных товаров вместо выборки 20 строк); `fetchRecentOrders(shopId, limit)` — `limit` строк, порядок `created_at desc`, только нужные 10 столбцов. `fetchDashboardStats` удалена.
- `query-keys.ts`: `adminHubCounts`, `adminRecentOrders` (под `['admin','shop',shopId,…]`); `adminStats` удалён; тест ключей обновлён.
- `hub/use-hub-data.ts`: `useHubQueries` — пять независимых `useQuery`; бот, уведомления, рассылка идут с ключами и функциями своих страниц (`adminBot`, `adminNotifications`, `adminBroadcast`) и тем же `retry` (4xx не повторять), `staleTime` 30 с. `useSectionStatuses` (хаб и лист «Ещё») и `useHubData`.
- UI хаба: `pages/HubPage.tsx`, `hub/HubTile.tsx`, `StatusChip.tsx` (чип, скелетон, «—», `StatusText` для листа), `tone-class.ts`, `HubSummary.tsx`, `GettingStartedCard.tsx`, `RecentOrders.tsx`. `data-testid`: `hub-tile-<key>`, `hub-summary`, `hub-getting-started`, `hub-recent-orders`. `DashboardPage.tsx` удалён, индекс маршрута ведёт на `HubPage`. «Закончились» и старые плитки убраны.
- `MoreSheet`: под названием раздела статус вместо `description`. Запросы статусов стартуют только при открытом листе (хук внутри содержимого листа, оно не монтируется закрытым), а не на каждой странице с нижней панелью.
- Нижняя панель: подпись 11/500 `tracking-tight`, у слота нет бокового отступа; `truncate` оставлен запасом.
- Харнесс: сценарии `admin-hub-new-shop`, `admin-hub-manager`; `admin-dashboard` (`ready` → плитка «Заказы» со статусом) и `admin-more-sheet` идут на данных «подключено»; `FixtureOptions.hub` (`connected` / `new-shop` / `manager`), `FunctionFailure` (подменённая Edge-функция отвечает `403 { error: { code: 'forbidden' } }`) и его обработка в `mock.ts`; метрики `bottomNavTruncatedLabels` и `hubTilesTooShort` в `_summary.json` и `shellNotes`.

## Изменённые файлы
Новые: `src/domain/plural.ts(.test.ts)`, `src/features/admin/hub/*` (hub-status + тест, use-hub-data, HubTile, HubSummary, GettingStartedCard, RecentOrders, StatusChip, tone-class), `src/features/admin/pages/HubPage.tsx(.test.tsx)`, `agent-bridge/reports/shots/0017/`.
Изменены: `src/features/admin/api.ts`, `src/domain/query-keys.ts(.test.ts)`, `AdminRoutes.tsx`, `shell/MoreSheet.tsx`, `shell/AdminBottomNav.tsx`, `AdminShopLayout.test.tsx` (моки статусов, проверка статусов вместо описаний), `scripts/ui-shots/{fixtures,mock,screens,run,summary}.ts` (+ `mock.test.ts`, `summary.test.ts`).
Удалён: `src/features/admin/pages/DashboardPage.tsx`.
Остальные `M`/`??` в `git status` — результат 0013–0016.

## Проверки (только реально выполненные)
| Команда | Результат |
| --- | --- |
| `pnpm test src/domain/plural.test.ts src/features/admin/hub` | 53 теста прошли |
| `pnpm test src/features/admin/pages/HubPage.test.tsx src/features/admin/hub scripts/ui-shots src/features/admin/AdminShopLayout.test.tsx` | 8 файлов, 186 тестов прошли |
| Мутация: рассылка стартует только после ответа бота (`enabled: !!bot.data`) → `HubPage.test.tsx` | упали «all five sources start at once» и тест менеджера; мутация откатана |
| `pnpm typecheck` / `pnpm lint` | без ошибок; 1 предупреждение (`ProductEditPage.tsx:68`, файл не менялся). Мой файл `StatusChip.tsx` давал `only-export-components`: константу вынес в `tone-class.ts` |
| `pnpm check` (финальный, на итоговом дереве) | 74 файла, 1121 тест прошли; `check:tenant-names` ок |
| `pnpm ui:shots --task 0017 --screens admin-dashboard,admin-hub-new-shop,admin-hub-manager,admin-more-sheet --widths 360,390,768,1280 --viewport` | 30 снимков, без замечаний; `console.error` 0, неподменённых и внешних запросов 0 (дважды: до и после правки фикстуры менеджера) |
| `pnpm ui:shots --task 0017 --screens storefront-home --widths 390,1280 --theme dark --viewport` | 4 снимка без замечаний |
| `Get-FileHash` `storefront-home-{390,1280}-dark[-vp].png`: `0014` против `0017` | все 4 пары SHA-256 совпали; `git status src/features/storefront` пуст |
| `git grep -n -e fetchDashboardStats -e DashboardPage -e adminStats` (+ `findstr` по неотслеживаемым файлам) | в коде пусто; остался комментарий в `tests/integration/security/stock-status.test.ts:222` («fetchDashboardStats: out of stock via…») — не менял, файл вне границ задачи |
| `git grep -n -e "Последние заказы" -e "Новые заказы" -e "Обзор" -e "stat-" -- e2e` | пусто |
| `git grep -n "limit(" -- src/features/admin/api.ts` | `fetchAdminOrders` — `.limit(100)` (не используется хабом); `fetchRecentOrders` — `.limit(limit)` (api.ts:414), вызывается с `RECENT_ORDERS_LIMIT = 5` (тест проверяет вызов `('shop-a', 5)`) |

`_summary.json` (34 записи, 4 ширины): `shellNavCount` = 1; зазор нижней панели 15–16 px; `shellSmallTargets` = 0; `bottomNavTruncatedLabels` = 0 на 360/390/768 (на открытом листе и на ≥ 1024 — `null`); `hubTilesTooShort` = 0; горизонтальной прокрутки страницы нет.

## Критерии приёмки
- [x] `pnpm check` без ошибок — финальная строка.
- [x] «Главная» — хаб: сводка, «Начало работы» (пока не всё готово), 9 плиток в порядке §3.1, «Последние заказы»; `DashboardPage.tsx` и «Закончились» удалены; индекс → `HubPage` (`HubPage.test.tsx`: порядок и ссылки 9 плиток, нет «Главной», нет «Закончились»).
- [x] Тексты статусов дословно из §4.2 — `hub-status.test.ts`; цвет везде дублирует текст (точка `aria-hidden` + слово).
- [x] Запросы параллельны (тест + мутация); ошибка одного не прячет остальное (тест: `notifications` → «—», остальные со статусами; отказ счётчиков убирает только сводку и две плитки); новых заказов грузится не больше 5 строк (см. таблицу).
- [x] Менеджер: «Только для владельца» у бота, уведомлений, рассылки; шагов про них нет — `HubPage.test.tsx` + `admin-hub-manager-*` (карточка «1 из 2», «Осталось: контакты»).
- [x] Лист «Ещё» показывает статусы вместо описаний (`AdminShopLayout.test.tsx`, `admin-more-sheet-390-vp`); «Оформление» видно целиком на 360 и 390 (`admin-dashboard-360-vp`, `trunc` = 0 на всех снимках).
- [x] Скриншоты в `shots/0017/` (список ниже).
- [x] Витрина не менялась; хеши совпали.

## Скриншоты
`agent-bridge/reports/shots/0017/`: 34 файла + `_summary.json`, все ≤ 400 КБ (`oversize` 0).
`admin-dashboard`, `admin-hub-new-shop`, `admin-hub-manager` — 360/390/768/1280 + `-vp`; `admin-more-sheet` — 360/390/768 + `-vp`; `storefront-home-{390,1280}-dark[-vp]` — для сравнения хешей.
Лично просмотрены (остальные — только по метрикам):
| Файл | Экран · ширина | Что видно |
| --- | --- | --- |
| `admin-dashboard-1280.png` | хаб · 1280 | сводка `2 новых · 4 в работе · 3 нет в наличии`, «Заказы» и «Товары» крупные в две колонки, 7 плиток по 3, чипы ok/warn/neutral, 5 последних заказов |
| `admin-dashboard-390.png`, `-360-vp.png` | хаб · 390/360 | чип «Опубликован», строка сводки, «Заказы»/«Товары» во всю ширину, остальные в 2 колонки, чипы переносятся; подпись «Оформление» целиком |
| `admin-dashboard-768.png` | хаб · 768 | «Заказы»/«Товары» во всю ширину, остальные в 2 колонки, строки заказов в одну линию |
| `admin-hub-new-shop-390.png` | новый магазин · 390 | «Начало работы: 0 из 4 / Осталось: товар, бот, уведомления, контакты», «Добавьте категорию», «Способы не включены» (красный), «Не подключён/Не подключены» (янтарные), «Заказов пока нет.» |
| `admin-hub-manager-390.png`, `-1280.png` | менеджер | «Начало работы: 1 из 2» только про товар и контакты; бот, уведомления, рассылка — «Только для владельца» |
| `admin-more-sheet-390-vp.png` | лист «Ещё» · 390 | 6 строк со статусами (`4 категории`, `Доставка и самовывоз`, `Заполнено 7 из 7`, `Подключён @demo_shop_bot`, `Подключены`, `Последняя: 28 нояб. · 24 получателя`), ниже три действия |

## Где ушло время
- Полный `pnpm check` ≈ 100 с (2 прогона); узкие прогоны тестов 15–25 с.
- `ui:shots` на 30 снимков — 3 запуска (два по 30 и один на 4 снимка витрины), время отдельно не замерял.
- Лишний круг: сначала параллельные `edit_file` одного файла упирались в «modified concurrently», а `node -e` с переносами в cmd молча не срабатывал (дважды) — правки делал заново по одной.

## Не проверено и ограничения
- e2e (`pnpm e2e`) не запускались; поиск по `e2e` на старые тексты хаба пуст.
- Новые запросы (`head`-счётчики, в том числе `product_variants` с `products!inner` и `count: exact, head: true`) проверены только на подмене харнесса (`mock.test.ts`, `postgrest.ts`) и по типам; против реального PostgREST/CI-стека не гонялись. Форма запроса повторяет прежний (тот же фильтр `products.archived_at is null`), но вывод «работает на боевом» из этого делать нельзя.
- Снимки 360/768 `admin-hub-*` и `admin-more-sheet-360/768` я лично не открывал — только метрики.
- Hover/pressed/focus-visible плиток в браузере не снимались (классы по §4.1, без теста).
- `pnpm check:edge-functions` не относится к задаче.

## Отклонения от задачи и принятые решения
- **Сетка хаба на ≥ 1024: 6 колонок (3 равные плитки по 2 колонки, доминирующие по 3 колонки каждая).** Задача: «3 колонки на ≥ 1024» и две доминирующие бок о бок. Макет `hub-desktop-1280.png` рисует 4 колонки (2 + 2 доминирующие по 2 из 4). Сделал по тексту задачи; если нужна как на макете — это замена `lg:grid-cols-6 / col-span-3 / col-span-2` на четыре колонки.
- **Телефон: две строки чипов** (`Опубликован` из оболочки, затем сводка), а не одна лента, как на `hub-mobile-390.png`: задача велит ничего не менять в сборке `AdminShopLayout`. Чипы сводки на < 1024 высотой 44 px (цели нажатия), на ≥ 1024 — 32.
- **Карточка «Начало работы» показывается, когда ответили все три источника** (счётчики, бот, уведомления; успехом или ошибкой). Иначе она появлялась бы с одним шагом и «вырастала» до четырёх, сдвигая страницу. Шаг источника, который не ответил (не `forbidden`), в карточку не попадает. Тесты: «waits for its three sources», «a source that failed drops its step».
- **Статус уведомлений** — порядок как у бейджа страницы: не настроено → выключено → ok → ошибка → «Не проверены». Если настроено, выключено и в статусе `error`, показывается «Выключены», а не «Ошибка» (в задаче порядок не разведён).
- В тип шага «Начало работы» добавил поле `short` (для «Осталось: бот, уведомления»).
- «В работе» = новые + подтверждённые + готовые, то же число, что даёт фильтр `orders?status=active` и что показывал старый хаб.
- «Последняя: …» в рассылке — самая свежая по `created_at` среди идущей (`active`) и истории; число получателей — `total` рассылки.
- Карточка плитки читается «Название. Описание … Статус»: после названия невидимое «. ». В jsdom блочные `span` склеиваются без пробела, поэтому тест проверяет только `/^Заказы\./`.
- Фикстура менеджера: контакты не заполнены, иначе карточка «Начало работы» на его снимке была бы скрыта и шагов не показывала. Фикстура `new-shop`: каталога, заказов, контактов нет, способы получения выключены.
- В режиме менеджера сервер отвечает 403, и Chromium пишет это в консоль сам: сценарий `admin-hub-manager` исключает такие сообщения (`expectedConsoleErrors`), `console.error` в сводке 0.
- Цвета чипов — токены `text-success` / `text-warning` / `text-destructive-text` (`--destructive-text` уже был в `.admin-theme` с 0014, `index.css` не менял).

## Вопросы и блокеры к владельцу или управляющему
- Сетка на ≥ 1024: оставить 3 колонки (как в задаче) или 4 (как на макете)?
- Телефон: нужна ли одна лента «режим + сводка», как на макете? Это правка `AdminShopLayout` и хаба вместе.
- Комментарий с `fetchDashboardStats` в `tests/integration/security/stock-status.test.ts:222` можно заменить на «hub counts», если интеграционные тесты входят в зону правок.

## Состояние рабочего дерева
`git status --short` (срез по `src`, `e2e`, `scripts`, `package.json`, `tests`):
```
 M e2e/demo-lifecycle.spec.ts
 M e2e/order-flow.spec.ts
 M e2e/owner-branding.spec.ts
 M e2e/telegram-channel.spec.ts
 M package.json
 M src/domain/query-keys.test.ts
 M src/domain/query-keys.ts
 M src/features/admin/AdminRoutes.tsx
 M src/features/admin/AdminShopLayout.test.tsx
 M src/features/admin/AdminShopLayout.tsx
 M src/features/admin/api.ts
 D src/features/admin/pages/DashboardPage.tsx
 M src/features/admin/pages/SettingsPage.tsx
 M src/styles/index.css
?? scripts/ui-shots/
?? src/components/ui/sheet.tsx
?? src/components/ui/tooltip.tsx
?? src/domain/plural.test.ts
?? src/domain/plural.ts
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
?? src/features/admin/pages/SettingsPage.test.tsx
?? src/features/admin/pages/StorePage.test.tsx
?? src/features/admin/pages/StorePage.tsx
?? src/features/admin/save-bar/
?? src/features/admin/shell/
?? src/features/admin/store-form.test.ts
?? src/features/admin/store-form.ts
?? src/test/admin-settings-kit.tsx
```
Ничего не закоммичено и не отправлено. На VPS не заходил. Временных файлов в репозитории нет (`adhoc-0017-fix.cjs` создан и удалён, логи — в `%TEMP%`).

## Предложение следующего шага
0018 (UX-2): список товаров и карточка товара на телефоне (в том числе столбец «Остаток» на 1280 и фильтр «нет в наличии», на который теперь ведёт чип сводки), и прокрутка «Категорий» на 360/390.
<!-- END -->
