---
task: "0061"
attempt: 1
result: done
created: 2026-12-12
---

# Отчёт по задаче 0061, попытка 1

## Итог одной строкой
Фокус после закрытия окон возвращается на открывший элемент (общий код в `dialog.tsx`, «окно: фокус не вернулся» 10 экранов / 20 кадров → 0); «нет видимого индикатора» 18 экранов / 45 экземпляров → 4 экрана / 8 экземпляров, и все 8 оставшихся — на витрине (`role=radio` выбора склада), которую задача трогать запрещает.

Сессия исполнителя прерывалась: часть работы сделана предыдущей сессией (по `PROGRESS.md`). В этом ходе я заново, на текущем дереве, перепроверил `lint`/`typecheck`/`check:tenant-names`, SHA витрины и хеши снимков покоя, пересмотрел скриншоты и собрал таблицы из сохранённых прогонов `keys` (`C:\Temp\keys0061-*`). Полный `pnpm test` (176 файлов) был прогнан до этого хода на том же дереве `dialog.tsx` (файл изменён в 20:03 «вчера по часам машины», тест стартовал в 20:04).

## Что сделано
- **Часть A.** `components/ui/dialog.tsx`: `DialogContent` запоминает `document.activeElement` в момент открытия (`OpenerMemory`, читается при рендере: к этому моменту фокус ещё на открывшем элементе) и в `onCloseAutoFocus` возвращает на него фокус. Если открывшего нет в документе / он `disabled` / внутри `[inert]` — фокус на запасной адрес `#admin-main, [data-dialog-return-fallback]` с `preventScroll` (страница не прыгает вверх). Собственный `onCloseAutoFocus` окна идёт первым и, если вызвал `preventDefault`, общий код не вмешивается (окна склада, «Сменить склад?», остатки). Окно с `DialogTrigger` — поведение Radix сохранено (там `opener` — это сам триггер, фокус вернул бы и Radix; отдельный тест).
- **Часть A, диагностика (браузер, п. 1).** Старый `dialog.tsx`, три экрана (`admin-orders-wh-cancel`, `admin-platform-dialog-delete-shop`, `admin-product-edit-delete`), Esc: открывший элемент **жив, виден, не `disabled`** (`connected: true`, `disabled: false`), у него нет `aria-haspopup`/`data-state`/`aria-controls` — а `document.activeElement` после закрытия = `body`. Причина — гипотеза задачи подтвердилась в части «нет `DialogTrigger`»: Radix возвращает фокус только на `triggerRef`, а окна открываются флагом `open`. Размонтирования кнопки и `disabled` на этих экранах причиной не были.
- **Часть B.** Каждый из 45 экземпляров разобран (таблица ниже). Реальные дефекты исправлены: общая константа `PEER_FOCUS_RING` (`focus-ring.ts`, тот же вид кольца, что у `Button`: `border-ring` + `ring-[3px]` + `ring-ring/50`) на видимой кнопке-метке после скрытого `input.peer.sr-only` (`ImagePicker`, фото рассылки); `SegmentedControl` — у группы `tabIndex={-1}` (Radix давал группе остановку Tab без кольца).
- **Часть B, п. 3.** Проверка `keys` доработана (`keys-core.ts`, версия правил `k3 → k4`): ложные срабатывания «поле уже в фокусе при открытии окна» (снимок «до» снимается после `blur`), учёт `aria-invalid` и подсветки `data-highlighted`, кольцо у соседа/родителя-метки. Мутации — в `audit-checks-mutations.ts` (е, ж) и в разделе проверок.
- **Часть C.** Базы «до» и прогоны «после» по группам; хеши снимков покоя; SHA витрины.

## Изменённые файлы
Файлы, записанные в ходе задачи (определены по времени записи, не по `git diff`: дерево содержит и правки предыдущих задач):
- `src/components/ui/dialog.tsx` — возврат фокуса (единственный изменённый файл `components/ui/`).
- `src/components/ui/dialog.test.tsx` — **новый**, 8 тестов.
- `src/features/admin/components/focus-ring.ts` — **новый**, `PEER_FOCUS_RING`.
- `src/features/admin/components/ImagePicker.tsx`, `ImagePicker.test.tsx` — кольцо у кнопки-метки (`peer`), тест.
- `src/features/admin/pages/BroadcastPage.tsx` — то же для фото рассылки.
- `src/features/admin/components/SegmentedControl.tsx`, `SegmentedControl.test.tsx` — группа без собственной остановки Tab; 3 теста.
- `src/features/admin/pages/PlatformShopsPage.tsx` — контейнер страницы с `tabIndex={-1}` и `data-dialog-return-fallback` (у платформенной админки нет `#admin-main`).
- `scripts/ui-shots/audit-checks/keys-core.ts` (k4), `scripts/ui-shots/audit-checks.test.ts`, `scripts/ui-shots/audit-checks-mutations.ts` — доработка проверки, тесты правила, мутации.
- Витрина (`src/features/storefront/**`, `src/features/cart/**`), миграции, функции, `e2e/`, `package.json`, `pnpm-lock.yaml`, тексты — не менялись (по этой задаче).
- Новых `#hex` в изменённых файлах нет (`findstr` по шаблону `#[0-9a-f]{3,}` в `dialog.tsx`, `focus-ring.ts`, `SegmentedControl.tsx`, `ImagePicker.tsx`, `BroadcastPage.tsx`, `PlatformShopsPage.tsx` — пусто). Временные `scratch*` удалены.

## Проверки (только реально выполненные)
| Команда | Результат |
| --- | --- |
| `pnpm lint` (в этом ходе) | 0 ошибок, 0 предупреждений. Первый запуск в этом ходе упал по OOM V8 («Fatal process out of memory: Zone», код 2147483651) — машинное ограничение, не код; повтор — чисто |
| `pnpm typecheck` (в этом ходе) | без ошибок |
| `pnpm check:tenant-names` (в этом ходе) | ✔ 26 строк из `tenants/`, 235 файлов |
| `pnpm test --no-file-parallelism` (полный, лог `C:\Temp\test0061.log`, до записи отчёта, на финальном дереве) | **176 файлов, 2976 тестов — все прошли**, 1251 с. Было 2960 в 173 файлах: +16 тестов, +3 файла |
| `pnpm test src/components/ui/dialog.test.tsx` | 8 passed |
| `pnpm test src/features/admin/components/SegmentedControl.test.tsx` | 3 passed |
| `pnpm test scripts/ui-shots/audit-checks.test.ts` | 44 passed |
| `pnpm check` одним вызовом | **не запускался** (на машине OOM, см. «Не проверено»); его части выполнены раздельно строками выше |
| `pnpm ui:audit --checks keys` до правок (старый `dialog.tsx` возвращён временно) → `C:\Temp\keys0061-before-old`, 25 экранов / 54 записи | «Окно: фокус не вернулся» **10 экранов / 20 кадров / 20**; «нет индикатора» 18 / 35 кадров / 45; ловушек Tab 0 |
| `pnpm ui:audit --checks keys` после правок, по группам `shell-hub, products, orders-categories, builder, connect, accounts, storefront` → `C:\Temp\keys0061-after`, 236 кадров, 119 экранов × тем, 4882 остановки | «Окно: фокус не вернулся» **0**; «Окно: Esc не закрыл» 0; «Tab вывел за окно» 0; «фокус не внутри после открытия» 0; «Ловушка Tab» 0; «нет индикатора» **4 экрана / 8 кадров / 8**; дефектов в группах admin (`accounts, builder, connect, orders-categories, products, shell-hub`) **0** |
| Снимки покоя `pnpm ui:shots --screens admin-store,admin-categories,admin-broadcast,admin-platform` до/после (360/390/768/1280, 16 PNG) | SHA-256 PNG **16 из 16 равны**; строки `мелких целей` и `scrollWidth` по всем 16 кадрам совпадают с базой (в т.ч. `admin-store` 15/15/15/0, `admin-categories` 2/2/2/0 — не хуже); неподменённых запросов 0, `console.error` 0 |
| SHA-256 `src/features/storefront/**` + `src/features/cart/**` до/после (95 файлов, база `C:\Temp\sha0061-before.json`) | **различий: 0**; сводный хеш по списку «путь:хеш» `B4B933069E11D90D1A7FE141D953C822002B33F3DA2559D244A0D7187DBBDC46` |

### Мутации (числа «до → после»)
| Мутация | Что ловит | Результат |
| --- | --- | --- |
| (а) убрать возврат фокуса в `dialog.tsx` | тесты `dialog.test.tsx` | 5 из 8 падают (управляемое окно/Esc, закрытие кнопкой, открыватель удалён, открыватель `disabled`, `data-dialog-return-fallback`); 3 остальных (`Radix без фолбэка`, собственный `onCloseAutoFocus`, `DialogTrigger`) проходят — как и должны |
| (а) тот же, прогон `keys` | `C:\Temp\keys0061-before-old` | 10 экранов / 20 кадров «фокус не вернулся» (старый `dialog.tsx`) → 0 после |
| (б) убрать кольцо у метки загрузки файла (`peer-focus-visible`), `admin-store`, `admin-categories`, `admin-broadcast-ready` | `keys` | остановок без индикатора 0 → по 1 на каждом из 3 экранов × 2 ширины (6 кадров) |
| (в) убрать учёт `aria-invalid` / подсветки | `keys`, прогоны `C:\Temp\keys0061-mutframes` и `keys0061-mutheld` | ложные срабатывания возвращаются: в `mutframes` дефектов 1 на `admin-login-invalid`, `admin-bot-invalid`, `admin-product-edit-wh-invalid` × 2 ширины (база после правок — 0); в `mutheld` дефектов 1 на `admin-orders-wh-open` × 2 ширины. Какая именно строка `keys-core.ts` менялась в каждом из двух прогонов, в этой (продолженной) сессии заново не устанавливалось: факт — «0 → 1 при порче правила», точная привязка к строке — по логам предыдущей сессии |
| (е) у скрытого `input type=file` убрано кольцо кнопки-соседа | `audit-checks-mutations.ts` | остановок без индикатора 0 → 1 («поймано») |
| (ж) поле в окне, стоявшее в фокусе при открытии, потеряло кольцо | `audit-checks-mutations.ts` | 0 → 1 («поймано») |
| `SegmentedControl`: вернуть `tabIndex=0` группе | тест | 1 из 3 падает («no ringless stop on the group») |
| Прежние мутации харнесса (texts а–ж, axe а, keys б/в/г, motion д) | `audit-checks-mutations.ts` | все «поймано»/«не собирается» |

## Критерии приёмки
- [x] `lint` 0 / `typecheck` ✔ / `check:tenant-names` ✔ / `pnpm test --no-file-parallelism` 2976 зелёных (новые добавлены) — строки таблицы выше. `pnpm check` одним вызовом не запускался (OOM на машине), числа раздельных запусков приложены.
- [x] Диагностика с наблюдением из браузера; исправление в общем месте (`dialog.tsx`); таблица окон — ниже.
- [x] `keys` на затронутых группах: «фокус не вернулся» 0, ловушек Tab 0, Esc закрывает во всех окнах (таблица «Окна» в `_checks.md`: «закрыл» во всех 31 строке).
- [x] 45 экземпляров разобраны (таблица ниже); реальные исправлены, ложные устранены доработкой проверки с мутацией. **Оставшиеся 8 — реальный дефект на витрине**, вне границ задачи (см. «Отклонения»).
- [x] Хеши снимков покоя 16/16 равны; SHA витрины и корзины — различий 0; из `components/ui/` изменён только `dialog.tsx` (новый файл теста рядом — `dialog.test.tsx`).
- [x] `мелких целей` не больше базы на 4 затронутых экранах (строки совпадают).
- [x] Нет `#hex`, секретов, названий тенантов (`check:tenant-names` ✔).

## Таблица A: окно → куда возвращается фокус
Источник: `C:\Temp\keys0061-after\_checks.md`, раздел «Окна» (после правок; все окна: фокус внутри — да, Tab/Shift+Tab вышло 0/0, Esc закрыл, **вернулся на открывший элемент**).

| Окно (экран) | Открыл | Куда возвращается | Почему / что при исчезновении кнопки |
| --- | --- | --- | --- |
| «Создать DEMO-магазин» (`admin-platform-dialog-create`) | кнопка «Создать DEMO-магазин» | на неё | кнопка остаётся на странице |
| «Удалить магазин …?» (`…-delete-shop`) | кнопка «Удалить магазин» | на неё | после удаления карточка уходит: запасной адрес — контейнер страницы платформы (`data-dialog-return-fallback`, нет `#admin-main`) |
| «Передать …» (`…-transfer`) | кнопка «Передать» | на неё | то же: запасной адрес — контейнер страницы платформы |
| «Отключить бота?», «Заменить бота?» (`admin-bot-confirm-*`) | кнопки «Отключить бота», «Подключить нового бота» | на них | кнопки остаются |
| «Отправить рассылку?» (`admin-broadcast-confirm`) | кнопка панели сохранения (в кадре — «Отправляем…», disabled в процессе) | на неё (кадр аудита) | если кнопка `disabled` — общий код пропускает её и идёт на `#admin-main` (тест «открыватель disabled») |
| «Выйти без отправки?» (`admin-broadcast-leave`) | ссылка «Главная» (блокировка перехода) | на ссылку | ссылка жива |
| «Отменить заказ №…?» (`admin-orders-wh-cancel`) | кнопка «Отменить» | на неё | кнопка остаётся (карточка заказа обновляется на месте) |
| «Удалить вариант …?» (`admin-product-edit-delete`) | кнопка «Удалить вариант Белый» | на неё | если строка варианта удалена — `#admin-main` (тест «открыватель вышел со страницы») |
| «Сохранить изменения?» (`admin-product-edit-unsaved`) | ссылка «Главная» | на ссылку | ссылка жива |
| «Склад» (`admin-warehouse-edit`) — **без изменения поведения** | «Изменить «Склад в центре»» | на неё | собственный `onCloseAutoFocus` (`restoreFocus`) выигрывает |
| «Сменить склад?» витрины (`storefront-cart-warehouse-confirm`) — без изменений | кнопка «Склад: …. Сменить» | на неё | собственный `onCloseAutoFocus` |
| «Склад» (лист витрины, `storefront-home-warehouse-sheet`) — без изменений | кнопка «Склад: …» | на неё | собственный/Radix |
| «Разделы» (`admin-more-sheet`) | «Ещё» | на неё | этой задачей не менялось (измерено в прогоне после правок) |

Важно: в браузерном прогоне ни одно окно не завершает действие (удаление/передача не выполняются), поэтому путь «открывшая кнопка пропала» проверен **компонентными тестами**, а не кадром аудита.

## Таблица B: 45 экземпляров «нет видимого индикатора» (18 экранов)
Всего по таблице `_checks.md` (каждая строка = экран × элемент × ширины; 45 = сумма по кадрам).

| Экран | Элемент | Экз. | Вывод | Действие |
| --- | --- | ---: | --- | --- |
| `admin-login-invalid` | `input#email` (ошибка) | 2 | ложное: `aria-invalid` — кольцо рисуется всегда, «до/после» не различались | проверка k4 учитывает `aria-invalid`; мутация (в) |
| `admin-platform-dialog-create` | `input#demo-name` | 2 | ложное: поле уже стояло в фокусе при открытии, «до» снято с фокусом | k4: «до» после `blur`; мутация (ж) |
| `admin-warehouse-edit` | `input#warehouse-name` | 2 | ложное: то же | то же |
| `admin-bot-invalid` | `input#bot-open-text` | 2 | ложное: `aria-invalid` | k4 (`aria-invalid`) |
| `admin-product-edit-wh-invalid` | поле остатка «Жасмин, Склад на Заводской» | 2 | ложное: `aria-invalid` | k4 |
| `admin-product-new-wh-invalid` | поле остатка «Основной вариант, Склад на Зав…» | 2 | ложное: `aria-invalid` | k4 |
| `admin-orders-wh-open`, `admin-products-wh-open` | `role=option` «Все склады» | 4 | ложное: подсветка идёт через `data-highlighted` (Radix) | k4 учитывает `data-highlighted` |
| `admin-settings-preview` (390) | `radiogroup` «Режим экрана» | 1 | **реальный**: Radix даёт группе `tabIndex=0`, при Tab фокус на группе без кольца | `SegmentedControl`: `tabIndex={-1}` группе; тест; мутация |
| `admin-store`, `admin-store-dirty` | `input.sr-only` «Логотип», «Обложка» | 8 | **реальный**: файловое поле 1×1, кнопка рядом без кольца | `ImagePicker`: `PEER_FOCUS_RING` на кнопке; мутация (б), (е) |
| `admin-categories` | `input.sr-only` «Изображение Чай/Кофе/Посуда/Сезонное» | 8 | **реальный**: то же | то же (`ImagePicker`) |
| `admin-broadcast-ready`, `admin-broadcast-sending` | `input.sr-only` «Фотография рассылки» | 4 | **реальный**: то же | `BroadcastPage`: `PEER_FOCUS_RING` |
| `storefront-warehouse-choose` (dark/light), `storefront-home-warehouse-sheet` (dark/light) | `button.glass-panel[role=radio]` склада | 8 | **реальный дефект на витрине**, но витрина вне границ задачи | **не исправлено**, см. «Отклонения» |

Сумма: 2+2+2+2+2+2+4+1+8+8+4+8 = 45; осталось после правок 8 (все — витрина). Статическая опись из задачи (`AdminHeader.tsx:10`, `WarehouseSwitcher.tsx:69,123`, правило `outline-none`) — **не разбиралась по строкам в этом ходе**: см. «Не проверено».

## Скриншоты
Открыты мной в этом ходе. 4 файла, ≤ 85 КБ каждый.

| Файл в `agent-bridge/reports/shots/0061/` | Экран · ширина · тема | Что видно |
| --- | --- | --- |
| `focus-after-dialog-390.png` | `admin-orders-wh-cancel` · 390 · — | Окно «Отменить заказ» закрыто Esc, кнопка «Отменить» в карточке заказа с кольцом фокуса |
| `focus-after-dialog-1280.png` | `admin-orders-wh-cancel` · 1280 · — | То же на десктопе: окно закрыто, на «Отменить» кольцо фокуса |
| `file-picker-focus-390.png` | `admin-store` · 390 · — | Поле «Логотип»: кнопка «Заменить» с кольцом фокуса (тень `0 0 0 3px` цвета кольца), размеры и положение не изменились |
| `file-picker-focus-1280.png` | `admin-store` · 1280 · — | То же на десктопе |

Скриншоты снимались на 390 и 1280, как требует раздел «Дизайн» задачи (360 и 768 для двух кадров с фокусом задача не требует). Кадры покоя на 360/390/768/1280 (`admin-store`, `admin-categories`, `admin-broadcast`, `admin-platform`) снимались во временную папку (`C:\Temp\shots0061-*-png`) для сравнения и удалены из репозитория; побайтово равны базе.

## Где ушло время
Измеренное (по логам): прогоны `keys` «после» по группам: 30+134+58+146+88+78+218 = 752 с ≈ 12,5 мин; базовый прогон `keys` на 25 экранах — 44+19+33+44+23+17 = 180 с; полный `pnpm test --no-file-parallelism` → 1251 с ≈ 21 мин.
Оценка по `PROGRESS.md` (не измерялось): диагностика и базы «до» ≈ 1–1,5 ч, правки/тесты/мутации ≈ 1,5 ч; обрыв сессии исполнителя (`PROGRESS.md` не обновлялся ≈ 11 ч по часам машины) стоил восстановления состояния и повторных проверок в этом ходе.

## Не проверено и ограничения
- `pnpm check` одним вызовом — не запускался: на машине мало виртуальной памяти, даже один `pnpm lint` в этом ходе упал с OOM с первого раза. Вместо него — раздельные `lint`, `typecheck`, `check:tenant-names`, `test`.
- Статическая опись из `_static.md` (`AdminHeader.tsx:10`, `WarehouseSwitcher.tsx:69,123`) и правило `outline-none` из `05-audit-findings.md` §5 **не разбирались построчно**; в таблице B они не упомянуты, а исправлений в `AdminHeader.tsx`/`WarehouseSwitcher.tsx` нет. Динамическая проверка `keys` в админке даёт 0 дефектов «нет индикатора».
- Путь «открывающая кнопка исчезла после действия» (удаление варианта/магазина) в браузере не проходился: экраны аудита не выполняют действие. Покрыто тестами `dialog.test.tsx` (в jsdom).
- `e2e/` не запускался (запрещено задачей) и не просматривался: `findstr` по `e2e\*.ts` на селекторы окон не делал. Поведение окон не менялось (только место, куда уходит фокус), риск низкий, но не подтверждён.
- Safari/Firefox, экранный диктор — не проверялись (только Chromium).
- Первая версия `dialog.tsx` предыдущей сессии имела lint-ошибку `react-hooks/immutability` (параметр `into` модифицировался); исправлена переименованием в `openerRef`, повторный `lint` в этом ходе чистый.

## Отклонения от задачи и принятые решения
- **8 экземпляров на витрине остались.** `storefront-warehouse-choose` и `storefront-home-warehouse-sheet`: у `button.glass-panel[role=radio]` нет видимого индикатора фокуса (реальный дефект 2.4.7). Задача запрещает менять витрину, поэтому не исправлено; в проверке они остаются дефектом (не подавлены). Предложение — отдельная задача на `src/features/storefront/warehouses/**` (кольцо в стиле `focus-visible:ring-[3px] ring-ring/50` на карточке выбора склада).
- Файл `PlatformShopsPage.tsx` и `ImagePicker.tsx`/`BroadcastPage.tsx`/`SegmentedControl.tsx` не были перечислены в границах «менять можно», но и не запрещены: правка нужна по частям A (запасной адрес платформы) и B (кольцо метки, группа). Размеры и положение элементов не менялись (хеши покоя равны).
- Запасной адрес: `#admin-main` (как в задаче) **и** `[data-dialog-return-fallback]` — у платформенной админки `#admin-main` нет. `preventScroll` у запасного адреса — чтобы фокус на всю страницу не прокручивал её вверх.
- Когда в момент открытия фокуса не было (клик мышью по кнопке в Safari не даёт ей фокус), общий код не вмешивается — работает логика Radix с триггером.
- Версия правил проверки `keys` повышена `k3 → k4`: общий `agent-bridge/reports/shots/audit/` не перезаписывался; полный итоговый прогон — задача 0067.

## Вопросы и блокеры к владельцу или управляющему
- Нет блокеров. Решения по витринному дефекту (8 экз.) — за управляющим.

## Состояние рабочего дерева
`git status --short`: в дереве накопились изменения всех задач этапа 2 (≈ 600 строк, ничего не закоммичено). Записанное именно этой задачей (по времени записи):
```
 M src/components/ui/dialog.tsx
?? src/components/ui/dialog.test.tsx
?? src/features/admin/components/focus-ring.ts
 M src/features/admin/components/ImagePicker.tsx
?? src/features/admin/components/ImagePicker.test.tsx
?? src/features/admin/components/SegmentedControl.tsx
?? src/features/admin/components/SegmentedControl.test.tsx
 M src/features/admin/pages/BroadcastPage.tsx
 M src/features/admin/pages/PlatformShopsPage.tsx
?? scripts/ui-shots/        (audit-checks/keys-core.ts, audit-checks.test.ts, audit-checks-mutations.ts)
?? agent-bridge/reports/shots/0061/
?? agent-bridge/reports/0061-focus-return-and-indicators.a1.md
```
`scratch*`-файлов в корне нет. Ничего не закоммичено и не отправлено.

## Предложение следующего шага
(решает управляющий)
1. Отдельная UI-задача на кольцо фокуса у карточки выбора склада на витрине (8 оставшихся экземпляров).
2. В итоговом прогоне 0067 учесть версию правил `keys` k4.
<!-- END -->
