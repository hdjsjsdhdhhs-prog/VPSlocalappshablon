# Проверки аудита в браузере (`pnpm ui:audit --checks axe,keys,motion`)

Сформировано: 2026-12-14T00:23:30.373Z. Правила: axe a2, keys k5, motion m1.
- axe: кадров 243, экранов × тем 123.
- keys: кадров 242, экранов × тем 122, остановок фокуса 4869.
- motion: кадров 15, экранов × тем 8.
- не снято: 0.

## axe

| Правило | Влияние | Вид | Экранов | Кадров | Узлов | Топ-10 экранов |
| --- | --- | --- | ---: | ---: | ---: | --- |
| `color-contrast` — Elements must meet minimum color contrast ratio thresholds | serious | дефект | 2 | 4 | 6 | storefront-product (light) 4, storefront-product-warehouse-out (light) 2 |
| `region` — All page content should be contained by landmarks | moderate | best-practice | 4 | 8 | 8 | admin-orders-wh-open 2, admin-products-wh-open 2, storefront-warehouse-choose (dark) 2, storefront-warehouse-choose (light) 2 |
| `landmark-one-main` — Document should have one main landmark | moderate | best-practice | 3 | 6 | 6 | admin-orders-wh-open 2, storefront-warehouse-choose (dark) 2, storefront-warehouse-choose (light) 2 |
| `page-has-heading-one` — Page should contain a level-one heading | moderate | best-practice | 2 | 4 | 4 | admin-orders-wh-open 2, admin-products-wh-open 2 |

### Образцы (первый экран с правилом)

- `color-contrast` · storefront-product (light) · 360
  - `span[data-testid="price-current"]` · `<span class="text-success" data-testid="price-current">490&nbsp;₽</span>` · Fix any of the following: Element has insufficient color contrast of 2.12 (foreground color: #22c55e, background color: #f7f7f5, font size: 18.0pt (24px), font…
  - `.gap-1` · `<span class="inline-flex items-center gap-1 text-success">` · Fix any of the following: Element has insufficient color contrast of 2.12 (foreground color: #22c55e, background color: #f7f7f5, font size: 10.5pt (14px), font…
- `region` · admin-orders-wh-open · 360
  - `.p-1` · `<div data-radix-select-viewport="" role="presentation" class="p-1" style="position: relative; flex: 1 1 0%; overflow: h…` · Fix any of the following: Some page content is not contained by landmarks
- `landmark-one-main` · admin-orders-wh-open · 360
  - `html` · `<html lang="ru">` · Fix all of the following: Document does not have a main landmark
- `page-has-heading-one` · admin-orders-wh-open · 360
  - `html` · `<html lang="ru">` · Fix all of the following: Page must have a level-one heading

### Не определено (`incomplete`, не дефект)

| Правило | Экранов | Узлов |
| --- | ---: | ---: |
| `color-contrast` — Elements must meet minimum color contrast ratio thresholds | 71 | 2924 |
| `aria-hidden-focus` — ARIA hidden element must not be focusable or contain focusable elements | 21 | 243 |
| `aria-prohibited-attr` — Elements must only use permitted ARIA attributes | 4 | 20 |
| `frame-tested` — Frames should be tested with axe-core | 1 | 1 |

### Подавлено (`KNOWN_NOISE`)

- `aria-hidden-focus`: 18 узлов — Открытый Select (Radix) скрывает остальную страницу через aria-hidden (hideOthers) и держит фокус внутри списка (FocusScope, Tab наружу не уходит), поэтому «фокусируемое внутри aria-hidden» недостижимо с клавиатуры, пока список открыт; axe такой список за модальное окно не считает. Исключение действует только на узлы с маркером библиотеки data-aria-hidden="true" — обычный aria-hidden на ссылке или кнопке остаётся дефектом.

## keys (клавиатурный проход)

| Категория | Вид | Экранов | Кадров | Экземпляров | Топ-10 экранов |
| --- | --- | ---: | ---: | ---: | --- |
| Нет видимого индикатора фокуса (2.4.7) | дефект | 0 | 0 | 0 | — |
| Сфокусированный элемент перекрыт целиком (2.4.11) | дефект | 0 | 0 | 0 | — |
| Сфокусированный элемент перекрыт частично (2.4.11) | дефект | 0 | 0 | 0 | — |
| Фокус вне окна браузера | дефект | 0 | 0 | 0 | — |
| Элемент с `tabindex` больше 0 | дефект | 0 | 0 | 0 | — |
| Ловушка Tab (2.1.2) | дефект | 0 | 0 | 0 | — |
| Порядок Tab отличается от визуального | замечание | 102 | 193 | 378 | storefront-home (dark) 9, storefront-home (light) 9, storefront-home-categories-chips (dark) 9, storefront-home-categories-chips (light) 9, storefront-home-categories-icons (dark) 9, storefront-home-categories-icons (light) 9, storefront-home-header-banner (dark) 9, storefront-home-header-banner (light) 9, storefront-home-header-centered (dark) 9, storefront-home-header-centered (light) 9 |
| Видимые элементы, до которых Tab не дошёл | замечание | 11 | 21 | 60 | admin-product-new-error 14, admin-settings 5, admin-settings-custom 5, admin-settings-dirty 5, admin-settings-error 5, admin-settings-fine 5, admin-settings-light 5, admin-settings-lowcontrast 5, admin-settings-sharp 5, admin-settings-variants 5 |
| Окно: фокус не внутри после открытия | дефект | 0 | 0 | 0 | — |
| Окно: Tab или Shift+Tab вывел фокус за окно | дефект | 0 | 0 | 0 | — |
| Окно: Esc не закрыл окно | дефект | 0 | 0 | 0 | — |
| Окно: после закрытия фокус не вернулся к открывшему элементу | дефект | 0 | 0 | 0 | — |
| Оболочка: клавиатура не проходит сценарий | дефект | 0 | 0 | 0 | — |
| Панель сохранения: клавиатура не проходит сценарий | дефект | 0 | 0 | 0 | — |
| Конструктор: у группы `role=radio` нет стрелочной навигации | дефект | 0 | 0 | 0 | — |
| Конструктор: Space/Enter не выбирают вариант или несколько Tab-остановок | замечание | 0 | 0 | 0 | — |
| Enter на элементе витрины ничего не меняет | дефект | 0 | 0 | 0 | — |

Проходов Tab: 242; остановок: 4869; окончание: фокус ушёл за страницу — 198; круг замкнулся на первом элементе — 41; лимит 80 — 2; нет доступных Tab — 1.

### Окна

| Экран | Ширина | Окно | Открыл (по журналу фокуса) | Фокус внутри | Ловушка Tab / Shift+Tab (из 20) | Esc | Куда вернулся фокус |
| --- | ---: | --- | --- | --- | --- | --- | --- |
| `admin-platform-dialog-create` | 390 | Создать DEMO-магазин | button «Создать DEMO-магазин» | да | 0/0 вышло | закрыл | на открывший элемент |
| `admin-platform-dialog-create` | 1280 | Создать DEMO-магазин | button «Создать DEMO-магазин» | да | 0/0 вышло | закрыл | на открывший элемент |
| `admin-platform-dialog-delete-shop` | 390 | Удалить магазин «Чайная лавка»? | button «Удалить магазин» | да | 0/0 вышло | закрыл | на открывший элемент |
| `admin-platform-dialog-delete-shop` | 1280 | Удалить магазин «Чайная лавка»? | button «Удалить магазин» | да | 0/0 вышло | закрыл | на открывший элемент |
| `admin-platform-dialog-transfer` | 390 | Передать «Чайная лавка» | button «Передать» | да | 0/0 вышло | закрыл | на открывший элемент |
| `admin-platform-dialog-transfer` | 1280 | Передать «Чайная лавка» | button «Передать» | да | 0/0 вышло | закрыл | на открывший элемент |
| `admin-warehouse-delete` | 390 | Склад | button «Изменить «Склад в центре»» | да | 0/0 вышло | закрыл | на открывший элемент |
| `admin-warehouse-delete` | 1280 | Склад | button «Изменить «Склад в центре»» | да | 0/0 вышло | закрыл | на открывший элемент |
| `admin-warehouse-edit` | 390 | Склад | button «Изменить «Склад в центре»» | да | 0/0 вышло | закрыл | на открывший элемент |
| `admin-warehouse-edit` | 1280 | Склад | button «Изменить «Склад в центре»» | да | 0/0 вышло | закрыл | на открывший элемент |
| `admin-bot-confirm-disconnect` | 390 | Отключить бота? | button «Отключить бота» | да | 0/0 вышло | закрыл | на открывший элемент |
| `admin-bot-confirm-disconnect` | 1280 | Отключить бота? | button «Отключить бота» | да | 0/0 вышло | закрыл | на открывший элемент |
| `admin-bot-confirm-replace` | 390 | Заменить бота? | button «Подключить нового бота» | да | 0/0 вышло | закрыл | на открывший элемент |
| `admin-bot-confirm-replace` | 1280 | Заменить бота? | button «Подключить нового бота» | да | 0/0 вышло | закрыл | на открывший элемент |
| `admin-broadcast-confirm` | 390 | Отправить рассылку? | button «Отправляем…» | да | 0/0 вышло | закрыл | на открывший элемент |
| `admin-broadcast-confirm` | 1280 | Отправить рассылку? | button «Отправляем…» | да | 0/0 вышло | закрыл | на открывший элемент |
| `admin-broadcast-leave` | 390 | Выйти без отправки? | a «Главная» | да | 0/0 вышло | закрыл | на открывший элемент |
| `admin-broadcast-leave` | 1280 | Выйти без отправки? | a «Главная» | да | 0/0 вышло | закрыл | на открывший элемент |
| `admin-notifications-delete` | 390 | Удалить подключение? | button «Отключить и удалить» | да | 0/0 вышло | закрыл | на открывший элемент |
| `admin-notifications-delete` | 1280 | Удалить подключение? | button «Отключить и удалить» | да | 0/0 вышло | закрыл | на открывший элемент |
| `admin-categories-delete` | 390 | Удалить категорию «Чай»? | button «Удалить» | да | 0/0 вышло | закрыл | на открывший элемент |
| `admin-categories-delete` | 1280 | Удалить категорию «Чай»? | button «Удалить» | да | 0/0 вышло | закрыл | на открывший элемент |
| `admin-orders-wh-cancel` | 390 | Отменить заказ №1042? | button «Отменить» | да | 0/0 вышло | закрыл | на открывший элемент |
| `admin-orders-wh-cancel` | 1280 | Отменить заказ №1042? | button «Отменить» | да | 0/0 вышло | закрыл | на открывший элемент |
| `admin-product-edit-delete` | 390 | Удалить вариант «Белый»? | button «Удалить вариант Белый» | да | 0/0 вышло | закрыл | на открывший элемент |
| `admin-product-edit-delete` | 1280 | Удалить вариант «Белый»? | button «Удалить вариант Белый» | да | 0/0 вышло | закрыл | на открывший элемент |
| `admin-product-edit-unsaved` | 390 | Сохранить изменения? | a «Главная» | да | 0/0 вышло | закрыл | на открывший элемент |
| `admin-product-edit-unsaved` | 1280 | Сохранить изменения? | a «Главная» | да | 0/0 вышло | закрыл | на открывший элемент |
| `admin-more-sheet` | 390 | Разделы | button «Ещё» | да | 0/0 вышло | закрыл | на открывший элемент |
| `storefront-cart-warehouse-confirm (dark)` | 390 | Сменить склад? | button «Склад: Основной склад. Сменить» | да | 0/0 вышло | закрыл | на открывший элемент |
| `storefront-cart-warehouse-confirm (dark)` | 1280 | Сменить склад? | button «Склад: Основной склад. Сменить» | да | 0/0 вышло | закрыл | на открывший элемент |
| `storefront-cart-warehouse-confirm (light)` | 390 | Сменить склад? | button «Склад: Основной склад. Сменить» | да | 0/0 вышло | закрыл | на открывший элемент |
| `storefront-cart-warehouse-confirm (light)` | 1280 | Сменить склад? | button «Склад: Основной склад. Сменить» | да | 0/0 вышло | закрыл | на открывший элемент |
| `storefront-home-warehouse-sheet (dark)` | 390 | Склад | button «Склад: Склад на Заводской. Сме» | да | 0/0 вышло | закрыл | на открывший элемент |
| `storefront-home-warehouse-sheet (dark)` | 1280 | Склад | button «Склад: Склад на Заводской. Сме» | да | 0/0 вышло | закрыл | на открывший элемент |
| `storefront-home-warehouse-sheet (light)` | 390 | Склад | button «Склад: Склад на Заводской. Сме» | да | 0/0 вышло | закрыл | на открывший элемент |
| `storefront-home-warehouse-sheet (light)` | 1280 | Склад | button «Склад: Склад на Заводской. Сме» | да | 0/0 вышло | закрыл | на открывший элемент |

### Конструктор: как устроены группы вариантов

- `admin-settings` · 390: 8 групп `role=radiogroup`: «Режим экрана» — 2 шт., Tab-остановок 1, стрелки двигают фокус, Home/End да, Space выбирает, Enter выбирает; «Режим темы» — 2 шт., не проверена (скрыта на этой ширине или < 2 вариантов); «Готовые темы» — 5 шт., не проверена (скрыта на этой ширине или < 2 вариантов); «Стиль углов» — 2 шт., не проверена (скрыта на этой ширине или < 2 вариантов); «Шапка магазина» — 3 шт., не проверена (скрыта на этой ширине или < 2 вариантов); «Шрифт названия» — 5 шт., не проверена (скрыта на этой ширине или < 2 вариантов); «Категории» — 3 шт., не проверена (скрыта на этой ширине или < 2 вариантов); «Товары в каталоге» — 3 шт., не проверена (скрыта на этой ширине или < 2 вариантов); кнопок `aria-pressed` вне групп: 5 (соседних групп: 1).
- `admin-settings` · 1280: 8 групп `role=radiogroup`: «Режим экрана» — 2 шт., не проверена (скрыта на этой ширине или < 2 вариантов); «Режим темы» — 2 шт., Tab-остановок 1, стрелки двигают фокус, Home/End да, Space выбирает, Enter выбирает; «Готовые темы» — 5 шт., Tab-остановок 1, стрелки двигают фокус, Home/End да, Space выбирает, Enter выбирает; «Стиль углов» — 2 шт., Tab-остановок 1, стрелки двигают фокус, Home/End да, Space выбирает, Enter выбирает; «Шапка магазина» — 3 шт., Tab-остановок 1, стрелки двигают фокус, Home/End да, Space выбирает, Enter выбирает; «Шрифт названия» — 5 шт., Tab-остановок 1, стрелки двигают фокус, Home/End да, Space выбирает, Enter выбирает; «Категории» — 3 шт., Tab-остановок 1, стрелки двигают фокус, Home/End да, Space выбирает, Enter выбирает; «Товары в каталоге» — 3 шт., Tab-остановок 1, стрелки двигают фокус, Home/End да, Space выбирает, Enter выбирает; кнопок `aria-pressed` вне групп: 5 (соседних групп: 1).
- `admin-settings-variants` · 390: 8 групп `role=radiogroup`: «Режим экрана» — 2 шт., Tab-остановок 1, стрелки двигают фокус, Home/End да, Space выбирает, Enter выбирает; «Режим темы» — 2 шт., не проверена (скрыта на этой ширине или < 2 вариантов); «Готовые темы» — 5 шт., не проверена (скрыта на этой ширине или < 2 вариантов); «Стиль углов» — 2 шт., не проверена (скрыта на этой ширине или < 2 вариантов); «Шапка магазина» — 3 шт., не проверена (скрыта на этой ширине или < 2 вариантов); «Шрифт названия» — 5 шт., не проверена (скрыта на этой ширине или < 2 вариантов); «Категории» — 3 шт., не проверена (скрыта на этой ширине или < 2 вариантов); «Товары в каталоге» — 3 шт., не проверена (скрыта на этой ширине или < 2 вариантов); кнопок `aria-pressed` вне групп: 5 (соседних групп: 1).
- `admin-settings-variants` · 1280: 8 групп `role=radiogroup`: «Режим экрана» — 2 шт., не проверена (скрыта на этой ширине или < 2 вариантов); «Режим темы» — 2 шт., Tab-остановок 1, стрелки двигают фокус, Home/End да, Space выбирает, Enter выбирает; «Готовые темы» — 5 шт., Tab-остановок 1, стрелки двигают фокус, Home/End да, Space выбирает, Enter выбирает; «Стиль углов» — 2 шт., Tab-остановок 1, стрелки двигают фокус, Home/End да, Space выбирает, Enter выбирает; «Шапка магазина» — 3 шт., Tab-остановок 1, стрелки двигают фокус, Home/End да, Space выбирает, Enter выбирает; «Шрифт названия» — 5 шт., Tab-остановок 1, стрелки двигают фокус, Home/End да, Space выбирает, Enter выбирает; «Категории» — 3 шт., Tab-остановок 1, стрелки двигают фокус, Home/End да, Space выбирает, Enter выбирает; «Товары в каталоге» — 3 шт., Tab-остановок 1, стрелки двигают фокус, Home/End да, Space выбирает, Enter выбирает; кнопок `aria-pressed` вне групп: 5 (соседних групп: 1).

### Оболочка

- `admin-dashboard` · 390: первая остановка: a «Перейти к содержимому»; Enter → в содержимое: да; aria-current: 1; «Ещё»: Enter открывает, Space открывает, фокус внутри да, Esc закрывает, фокус вернулся на «Ещё» да.
- `admin-dashboard` · 1280: первая остановка: a «Перейти к содержимому»; Enter → в содержимое: да; aria-current: 1; сворачивание панели: да (240→72 px).

### Панель сохранения

- `admin-fulfillment-dirty` · 390: «Сохранить» за 6 Tab без прокрутки, «Отменить» за 5 Tab; Ctrl+S: PATCH 1, статус «СохраненоСохранено».
- `admin-fulfillment-dirty` · 1280: «Сохранить» за 17 Tab без прокрутки, «Отменить» за 16 Tab; Ctrl+S: PATCH 1, статус «СохраненоСохранено».
- `admin-settings-dirty` · 390: «Сохранить» за 6 Tab без прокрутки, «Отменить» за 5 Tab; Ctrl+S: PATCH 1, статус «СохраненоСохранено».
- `admin-settings-dirty` · 1280: «Сохранить» за 17 Tab без прокрутки, «Отменить» за 16 Tab; Ctrl+S: PATCH 1, статус «СохраненоСохранено».
- `admin-settings-error` · 390: «Сохранить» за 6 Tab без прокрутки, «Отменить» за 5 Tab; Ctrl+S: PATCH 1, статус «»; «К ошибке»: кнопки нет (скрыта на телефоне), ошибка — в `role=alert`.
- `admin-settings-error` · 1280: «Сохранить» за 18 Tab без прокрутки, «Отменить» за 17 Tab; Ctrl+S: PATCH 1, статус «»; «К ошибке»: фокус → span «Не сохранилосьНе сохранилось: Сервер не » (ок).
- `admin-store-dirty` · 390: «Сохранить» за 6 Tab без прокрутки, «Отменить» за 5 Tab; Ctrl+S: PATCH 1, статус «СохраненоСохранено».
- `admin-store-dirty` · 1280: «Сохранить» за 17 Tab без прокрутки, «Отменить» за 16 Tab; Ctrl+S: PATCH 1, статус «СохраненоСохранено».

### Enter на витрине

- `storefront-cart (dark)` · 390: увеличить количество: button «Увеличить количество: Чай зелё» — эффект: текст 592→594.
- `storefront-cart (dark)` · 1280: увеличить количество: button «Увеличить количество: Чай зелё» — эффект: текст 592→594.
- `storefront-cart (light)` · 390: увеличить количество: button «Увеличить количество: Чай зелё» — эффект: текст 592→594.
- `storefront-cart (light)` · 1280: увеличить количество: button «Увеличить количество: Чай зелё» — эффект: текст 592→594.
- `storefront-home (dark)` · 390: плитка категории: button «Чай» — эффект: адрес, aria-pressed false→true, текст 776→643.
- `storefront-home (dark)` · 390: «В корзину» у карточки: button «В корзину — Чай зелёный листов» — эффект: окон 0→1, текст 643→839.
- `storefront-home (dark)` · 1280: плитка категории: button «Чай» — эффект: адрес, aria-pressed false→true, текст 776→643.
- `storefront-home (dark)` · 1280: «В корзину» у карточки: button «В корзину — Чай зелёный листов» — эффект: окон 0→1, текст 643→839.
- `storefront-home (light)` · 390: плитка категории: button «Чай» — эффект: адрес, aria-pressed false→true, текст 776→643.
- `storefront-home (light)` · 390: «В корзину» у карточки: button «В корзину — Чай зелёный листов» — эффект: окон 0→1, текст 643→839.
- `storefront-home (light)` · 1280: плитка категории: button «Чай» — эффект: адрес, aria-pressed false→true, текст 776→643.
- `storefront-home (light)` · 1280: «В корзину» у карточки: button «В корзину — Чай зелёный листов» — эффект: окон 0→1, текст 643→839.
- `storefront-product (dark)` · 390: «В корзину» на странице товара: button «В корзину» — эффект: текст 263→345.
- `storefront-product (dark)` · 1280: «В корзину» на странице товара: button «В корзину» — эффект: текст 263→345.
- `storefront-product (light)` · 390: «В корзину» на странице товара: button «В корзину» — эффект: текст 263→345.
- `storefront-product (light)` · 1280: «В корзину» на странице товара: button «В корзину» — эффект: текст 263→345.

Пример «нет индикатора»: не найден (остановок проверено: 4869).
Пример «перекрыт»: не найден (остановок проверено: 4869).

## motion (`prefers-reduced-motion`)

| Категория | Вид | Экранов | Кадров | Экземпляров | Топ-10 экранов |
| --- | --- | ---: | ---: | ---: | --- |
| Движение не отключается: анимация при `reduce` | дефект | 0 | 0 | 0 | — |
| Движение не отключается: бесконечная анимация при `reduce` | дефект | 0 | 0 | 0 | — |
| Движение не отключается: переход при `reduce` | дефект | 0 | 0 | 0 | — |
| Индикатор загрузки анимируется при `reduce` | замечание | 0 | 0 | 0 | — |

Нарушений при `reduce`: 0 (по кадрам 0 из 15). Для сравнения при `no-preference`: 1083 анимаций/переходов, идёт сейчас: 0 (при `reduce` — 0).

| Экран | Ширина | reduce: анимаций / бесконечных / переходов / индикаторов | идёт сейчас (reduce → no-preference) |
| --- | ---: | --- | --- |
| `admin-settings` | 390 | 0 / 0 / 0 / 0 | 0 → 0 |
| `admin-settings` | 1280 | 0 / 0 / 0 / 0 | 0 → 0 |
| `admin-settings-dirty` | 390 | 0 / 0 / 0 / 0 | 0 → 0 |
| `admin-settings-dirty` | 1280 | 0 / 0 / 0 / 0 | 0 → 0 |
| `admin-settings-saved` | 390 | 0 / 0 / 0 / 0 | 0 → 0 |
| `admin-settings-saved` | 1280 | 0 / 0 / 0 / 0 | 0 → 0 |
| `admin-product-edit-delete` | 390 | 0 / 0 / 0 / 0 | 0 → 0 |
| `admin-product-edit-delete` | 1280 | 0 / 0 / 0 / 0 | 0 → 0 |
| `admin-dashboard` | 390 | 0 / 0 / 0 / 0 | 0 → 0 |
| `admin-dashboard` | 1280 | 0 / 0 / 0 / 0 | 0 → 0 |
| `admin-more-sheet` | 390 | 0 / 0 / 0 / 0 | 0 → 0 |
| `storefront-cart (dark)` | 390 | 0 / 0 / 0 / 0 | 0 → 0 |
| `storefront-cart (dark)` | 1280 | 0 / 0 / 0 / 0 | 0 → 0 |
| `storefront-home (dark)` | 390 | 0 / 0 / 0 / 0 | 0 → 0 |
| `storefront-home (dark)` | 1280 | 0 / 0 / 0 / 0 | 0 → 0 |

### Образцы нарушений

Нет.

### Статический обзор исходников (`src/`)

Файлов просмотрено: 235 (без тестов и шрифтов).

| Шаблон | Вхождений | Файлов | Больше всего |
| --- | ---: | ---: | --- |
| `prefers-reduced-motion` | 3 | 2 | src/styles/index.css 2, src/features/storefront/warehouses/WarehouseSwitcher.tsx 1 |
| `motion-reduce:` | 2 | 2 | src/features/admin/pages/design/ColorsSection.tsx 1, src/features/admin/warehouses/WarehousesCard.tsx 1 |
| `motion-safe:` | 2 | 2 | src/features/storefront/components/product-availability.ts 1, src/features/storefront/components/ProductCard.tsx 1 |
| `@keyframes` | 0 | 0 | — |
| `animate-` | 26 | 12 | src/components/ui/dialog.tsx 4, src/components/ui/sheet.tsx 4, src/features/storefront/warehouses/WarehouseSwitcher.tsx 4, src/components/ui/select.tsx 2 |

Глобальное правило `@media (prefers-reduced-motion: reduce)` с обнулением анимаций/переходов: **есть** (src/styles/index.css): `*, *::before, *::after { animation-duration: 0.01ms !important; animation-iteration-count: 1 !important; transition-duration: 0.01ms !important; scroll-behavior: auto !important; }`.

## Дефекты по группам

### accounts

Дефектов нет.

### builder

Дефектов нет.

### connect

Дефектов нет.

### orders-categories

Дефектов нет.

### products

Дефектов нет.

### shell-hub

Дефектов нет.

### storefront

- [axe] `storefront-product light` · 360, 1280 · color-contrast (serious): 2 · образец: span[data-testid="price-current"] — <span class="text-success" data-testid="price-current">490&nbsp;₽</span>
- [axe] `storefront-product-warehouse-out light` · 360, 1280 · color-contrast (serious): 1 · образец: .text-destructive — <span class="text-destructive">Нет в наличии</span>

### other-admin

Дефектов нет.

## Время прогона по группам

- shell-hub: 46 с
- products: 208 с
- orders-categories: 101 с
- builder: 6 с
- connect: 155 с
- accounts: 130 с
- storefront: 5 с
- other-admin: 7 с

## Не измерено

- Кадров, которые не удалось снять: нет.
- Запланированных кадров без записи: нет.
- Контраст на стекле/градиенте и текст поверх фото — в `incomplete` axe (раздел выше), а не в дефектах.
- Не входит в `keys`: экранный диктор, жесты, настоящий фокус-порядок в Safari/Firefox (Chromium).

## Правила и пороги

- **axe**: теги wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa, best-practice; дефект — влияние critical/serious у правила с WCAG-тегом, замечание — moderate/minor; `best-practice` — только замечания; `incomplete` — отдельно. Ширины 360 и 1280, весь уровень 1 (витрина в обеих темах).
- **Нет видимого индикатора фокуса (2.4.7)** (дефект): вычисленные `outline`, `box-shadow`, рамка и фон элемента, его потомков (до 30) и предков (до 3 уровней; у предков фон не считается) до и после фокуса не отличаются; элемент 1×1 — тоже.
- **Сфокусированный элемент перекрыт целиком (2.4.11)** (дефект): после прокрутки браузера центр и четыре точки у углов видимой части (отступ 20 %, чтобы скругления не давали ложных срабатываний) закрыты `fixed`/`sticky`-блоком.
- **Сфокусированный элемент перекрыт частично (2.4.11)** (дефект): закрыт центр или хотя бы одна из четырёх точек у углов видимой части.
- **Фокус вне окна браузера** (дефект): после Tab элемент целиком вне видимой области.
- **Элемент с `tabindex` больше 0** (дефект): любой элемент страницы с положительным `tabindex`.
- **Ловушка Tab (2.1.2)** (дефект): Tab замкнулся на уже посещённом элементе вне окна, не дойдя до начала; проход до 80 остановок без повторов — не ловушка.
- **Порядок Tab отличается от визуального** (замечание): переход выше предыдущей остановки больше чем на 8 px или левее на той же строке; в тексте — число переходов и первая пара.
- **Видимые элементы, до которых Tab не дошёл** (замечание): считается, только если проход закончился кругом (не лимитом 80).
- **Окно: фокус не внутри после открытия** (дефект): у открытого `[role=dialog]` активный элемент вне окна.
- **Окно: Tab или Shift+Tab вывел фокус за окно** (дефект): из 20 нажатий хотя бы одно оставило фокус вне окна.
- **Окно: Esc не закрыл окно** (дефект): через 1,5 с после Esc число открытых окон не уменьшилось (при подтверждении поверх окна Esc закрывает только верхнее; если закрытие запрещено сценарием, это видно в тексте окна).
- **Окно: после закрытия фокус не вернулся к открывшему элементу** (дефект): открывший элемент известен (журнал фокуса), но фокус на `body` или другом элементе.
- **Оболочка: клавиатура не проходит сценарий** (дефект): пропуск к содержимому, `aria-current="page"`, сворачивание боковой панели, лист «Ещё».
- **Панель сохранения: клавиатура не проходит сценарий** (дефект): «Сохранить» и «Отменить» достижимы Tab, Ctrl+S запускает сохранение, «К ошибке» ведёт к ошибке.
- **Конструктор: у группы `role=radio` нет стрелочной навигации** (дефект): стрелка не двигает ни фокус, ни выбор.
- **Конструктор: Space/Enter не выбирают вариант или несколько Tab-остановок** (замечание): у группы переключателей ожидается одна Tab-остановка и выбор по Space/Enter.
- **Enter на элементе витрины ничего не меняет** (дефект): после Enter не изменились адрес, число окон, `aria-pressed` и текст страницы.
- **Движение не отключается: анимация при `reduce`** (дефект): `animation-name` не `none` и длительность > 0.05 с у элемента при `prefers-reduced-motion: reduce`.
- **Движение не отключается: бесконечная анимация при `reduce`** (дефект): `animation-iteration-count: infinite` вне индикаторов загрузки.
- **Движение не отключается: переход при `reduce`** (дефект): `transition` длиннее 0.05 с, кроме цвета/фона/рамки/прозрачности/тени короче 0.2 с.
- **Индикатор загрузки анимируется при `reduce`** (замечание): `animate-spin`, `role=status`, `aria-busy` — допустимо, если это единственное движение; отмечается отдельно.
- `keys`: ширины 390 и 1280; настоящие нажатия `page.keyboard`; точка старта Tab — начало документа (на экранах с открытым окном — текущий фокус); индикатор считается по вычисленным стилям самого элемента, его потомков и предков до 3 уровней (кольцо через `:has`/`focus-within` учитывается); кольцо, нарисованное дальше или не через эти стили (например, `::after`/`filter` на соседе), не видно — такое отметит «нет индикатора» ложно, образцы нужно смотреть по кадрам `focus/`.
- `motion`: ширины 390 и 1280; `reduce` — эмуляция `prefers-reduced-motion`, `no-preference` — для сравнения.

