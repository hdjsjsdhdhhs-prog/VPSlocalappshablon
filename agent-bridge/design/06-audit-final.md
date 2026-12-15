# 06 — Итог повторного аудита интерфейса (задача 0067)

Пишет исполнитель; управляющий дополнит выводом. Первый прогон — задачи 0058–0060 (`reports/shots/audit/`, 2026-12-11), повторный — 0067 (2026-12-13/14). Повторный прогон сделан на нынешнем коде, после 0061–0066 и правок прибора Q1–Q6.

## 1. Как собран итог (важно для чтения чисел)

Повторный прогон не один файл, а три запуска одного прибора, свёрнутые в итоговый каталог (в репозитории — `reports/audit-final/`, только текст):

| Что | Запуск | Каталог (вне репозитория) |
| --- | --- | --- |
| `_audit.md`, `_audit.json` (числа раннера 0058, кадры, листы) | `pnpm ui:audit --out C:\Temp\audit0067-plain` | 1181 кадр, не снято 0 |
| `_checks.md` (axe, keys, motion), `_texts.md`, `_texts-dump.txt` | `pnpm ui:audit --checks all --out C:\Temp\audit0067` | 741 запись; 1 сбой (axe, `storefront-home-wide` 360 light, таймаут `page.goto`) |
| доснято | `--checks keys --screens admin-warehouse-delete` (после правки детектора, п. 4) и `--checks axe --screens storefront-home-wide --widths 360` | в копии `C:\Temp\audit0067-final`; не снято 0 |
| `_static.md` | `pnpm exec tsx scripts/ui-shots/audit-static.ts` | 232 файла `src/**` |

Что это значит: `keys` на остальных 18 окнах («экран × тема») снят до правок `escClosedDialog` и `returnedKind` (п. 4). У одиночных окон результат этими правками не меняется (новое правило отличается от прежнего, только когда после Esc остаётся ещё одно окно, а такой экран один — `admin-warehouse-delete`), поэтому они не перепрогонялись. Это вывод из кода, а не повторное измерение.

## 2. Покрытие

| Сводка | Первый прогон | Повторный |
| --- | ---: | ---: |
| `_audit`: кадров (экран × ширина × тема) | 1163 | 1181 |
| `_audit`: экранов × тем | 272 | 275 |
| `_audit`: листов-сборок | 237 | 243 |
| `_audit`: не снято | 0 | 0 |
| axe: кадров / экранов × тем | 237 / 120 | 243 / 123 |
| keys: кадров / экранов × тем / остановок фокуса | 236 / 119 / 4883 | 242 / 122 / 4869 |
| motion: кадров / экранов × тем | 13 / 7 | 15 / 8 |
| texts: кадров / экранов / уникальных строк | 236 / 98 / 1016 | 242 / 101 / 1039 |
| static: прочитано файлов `src/**` | 231 | 232 |
| не снято (все модули) | 0 | 0 |

Прибавка кадров — экраны, добавленные после первого прогона (в том числе два окна Q5: `admin-categories-delete`, `admin-warehouse-delete`).

## 3. Таблица «правило → первый прогон → повторный»

Числа «экранов / кадров / экземпляров», если не сказано иное.

### 3.1. Раннер 0058 (`_audit`)

| Категория | Вид | Первый | Повторный |
| --- | --- | --- | --- |
| Горизонтальная прокрутка страницы | дефект | 0 / 0 / 0 | 0 / 0 / 0 |
| Мелкие цели нажатия (админка) | дефект | 21 / 58 / 246 | 1 / 4 / 8 |
| Мелкие пункты меню, списков и вкладок (админка) | дефект | 2 / 8 / 36 | 0 / 0 / 0 |
| Текст обрезан без многоточия | дефект | 4 / 8 / 8 | 0 / 0 / 0 |
| Элемент закрыт залипающей панелью | дефект | 0 / 0 / 0 | 0 / 0 / 0 |
| Шрифт поля ввода меньше 16 px | дефект | 0 / 0 / 0 | 0 / 0 / 0 |
| Картинка без `alt` | дефект | 0 / 0 / 0 | 0 / 0 / 0 |
| Кнопка, ссылка или поле без имени | дефект | 0 / 0 / 0 | 0 / 0 / 0 |
| Ошибки консоли и страницы | дефект | 0 / 0 / 0 | 0 / 0 / 0 |
| Неподменённые и внешние запросы | дефект | 0 / 0 / 0 | 0 / 0 / 0 |
| Замечания подготовки экрана | дефект | 1 / 1 / 1 | 1 / 1 / 1 |
| Мелкие цели (витрина: область нажатия) | замечание | 92 / 260 / 1254 | 92 / 260 / 1254 |
| Мелкие пункты меню и вкладки (витрина) | замечание | 0 / 0 / 0 | 0 / 0 / 0 |
| Текст обрезан с многоточием | замечание | 35 / 78 / 341 | 35 / 78 / 341 |
| Число `h1` не равно одному | замечание | 44 / 190 / 190 | 44 / 193 / 193 |

### 3.2. axe

| Правило | Вид | Первый | Повторный |
| --- | --- | --- | --- |
| `dlitem` | дефект | 34 / 59 / 708 | 0 |
| `definition-list` | дефект | 34 / 59 / 59 | 0 |
| `label-content-name-mismatch` | дефект | 51 / 99 / 99 | 0 |
| `frame-focusable-content` | дефект | 10 / 11 / 11 | 0 |
| `scrollable-region-focusable` | дефект | 4 / 8 / 8 | 0 |
| `aria-hidden-focus` | дефект | 2 / 4 / 18 | 0 (18 узлов — в «Подавлено», Radix-маркер, п. 5.Q6) |
| `color-contrast` | дефект | 16 / 32 / 36 | 2 / 4 / 6 |
| `landmark-unique` | best-practice | 17 / 18 / 39 | 0 |
| `page-has-heading-one` | best-practice | 4 / 8 / 8 | 2 / 4 / 4 |
| `region` | best-practice | 4 / 8 / 8 | 4 / 8 / 8 |
| `landmark-one-main` | best-practice | 3 / 6 / 6 | 3 / 6 / 6 |
| `incomplete`: `color-contrast` (экранов / узлов) | не дефект | 78 / 3338 | 71 / 2924 |

### 3.3. Клавиатура (`keys`)

| Правило | Вид | Первый | Повторный |
| --- | --- | --- | --- |
| Нет видимого индикатора фокуса (k1) | дефект | 18 / 35 / 45 | 0 / 0 / 0 |
| Фокус перекрыт целиком (k2) | дефект | 12 / 16 / 26 | 0 / 0 / 0 |
| Фокус перекрыт частично (k2) | дефект | 22 / 38 / 98 | 0 / 0 / 0 |
| Фокус вне окна браузера | дефект | 0 | 0 |
| `tabindex` больше 0 | дефект | 0 | 0 |
| Ловушка Tab | дефект | 0 | 0 |
| Окно: фокус не внутри / Tab вывел за окно | дефект | 0 | 0 |
| Окно: Esc не закрыл | дефект | 0 | 0 |
| Окно: после закрытия фокус не вернулся к открывшему (k3) | дефект | 10 / 20 / 20 | 0 / 0 / 0 |
| Оболочка / панель сохранения / конструктор / Enter на витрине | дефект | 0 | 0 |
| Порядок Tab отличается от визуального (k4) | замечание | 100 / 188 / 372 | 102 / 193 / 378 |
| Видимые элементы, до которых Tab не дошёл | замечание | 11 / 21 / 61 | 11 / 21 / 60 |

### 3.4. `motion`

Нарушений при `prefers-reduced-motion` — 0 / 0 / 0 в обоих прогонах (анимация, бесконечная анимация, переход); индикатор загрузки, анимированный при reduce, — 0 в обоих.

### 3.5. Тексты (`texts`, строк / экранов)

| Правило | Вид | Первый | Повторный |
| --- | --- | --- | --- |
| `exclaim` | дефект | 2 / 8 | 2 / 8 |
| `filler` | дефект | 1 / 4 | 1 / 4 |
| `emoji` | дефект | 4 / 8 | 0 / 0 (4 строки — в «Подавлено» как «пример сообщения») |
| `three-dots` | дефект | 1 / 3 | 0 / 0 |
| `latin-leak` | дефект | 2 / 98 | 1 / 4 |
| `tech-leak` | дефект | 1 / 1 | 0 / 0 |
| `too-long-label` | дефект | 19 / 28 | 16 / 11 |
| `dup-label` | замечание | 4 / 20 | 0 / 0 |
| `ascii-quotes`, `hyphen-dash`, `title-case`, `trailing-dot-short` | дефект | 0 | 0 |

### 3.6. Статическая опись (вхождений / файлов)

| Правило | Первый | Повторный |
| --- | --- | --- |
| `color-literal` (подавлено: данные) | 5 / 5 (126) | 1 / 1 (125) |
| `arbitrary-value` | 204 / 76 | 202 / 77 |
| `tiny-text` | 2 / 2 | 2 / 2 |
| `radius-census` | 175 / 76 | 175 / 76 |
| `viewport-units`, `hover-only`, `old-nav` | 0 | 0 |
| `outline-none` без замены | 8 / 7 | 10 / 9 |
| `save-buttons` | 32 / 15 | 32 / 15 |
| `native-dialogs` | 1 / 1 | 0 / 0 |
| `z-index` | 24 / 19 | 24 / 19 |
| `emoji-in-source` | 3 / 2 | 3 / 2 |
| `fixed-layers` | 18 / 15 | 18 / 15 |
| `scroll-padding` | 4 / 3 | 5 / 3 |
| `aria-label-nav` | 10 / 4 | 10 / 4 |

## 4. Что менялось в приборе (Q1–Q6)

| № | Что | До → после |
| --- | --- | --- |
| Q1 | `keys`: кольцо, которое рисует сосед-оверлей (по вычисленным стилям соседа при фокусе: `overlayRing`) | «нет индикатора» у галереи витрины: 8 записей (`reviews/0063`) → 0; всего по правилу 18 / 35 / 45 → 0. Мутация «у галереи убран оверлей-кольцо» ловится (0 → 1) |
| Q2 | «обрезка без многоточия»: выступ «…» у `line-clamp` не считается (замер при снятом `line-clamp`, `audit-dom.ts`); хвост `-mx-[0.25px] w-[calc(100%+0.5px)]` убран из `CategoryIcons.tsx` | подпись категории: наивный замер `scrollWidth > clientWidth` (76 > 72) → 1, правило после сужения → 0; после удаления хвоста — 0. Настоящая обрезка («Рентгеноэлектрокардиография» при 72 px) ловится (0 → 1) |
| Q3 | `dup-label`: все подписи начинаются с видимого текста — не считать; `too-long-label` — без частей в «…» и без остатка после видимого текста кнопки | `dup-label` 4 / 20 → 0; `too-long-label` 19 / 28 → 16 / 11 (остаток — п. 5). Настоящее ловится: две кнопки «Удалить» с подписями «Склад А» / «Склад Б» (0 → 1), подпись > 80 знаков вне «…» (0 → 1) |
| Q4 | `emoji`: строки из `MESSAGE_EXAMPLES` (`BroadcastPage.tsx`, `PremiumEmoji.tsx`, текст рассылки харнесса) — «пример сообщения» | `emoji` 4 / 8 → 0; 4 строки видны в «Подавлено». Чужой эмодзи рядом с примером ловится (0 → 1) |
| Q5 | экраны `admin-categories-delete` и `admin-warehouse-delete`; `DIALOGS_WITHOUT_SCREEN` пуст; тест набора «каждый потребитель `ConfirmDeleteDialog` имеет экран» | окон без экрана 2 → 0; окна открываются, кадры — `reports/shots/0067/` |
| Q6 | `axe` с открытым `Select` (`admin-products-wh-open`, `admin-orders-wh-open`) | дефектов axe 0 (best-practice: `region`, `page-has-heading-one`, `landmark-one-main` — портал Radix вне `main`); «Подавлено» — только Radix-маркер `aria-hidden-focus` (18 узлов). На витрине `Select` нет: «Склад» — кнопки `role=radio` и окно, они проверены `keys` и axe отдельными экранами |

Две правки сверх Q1–Q6 — следствие экранов Q5 (на `admin-warehouse-delete` подтверждение стоит поверх окна «Склад», один Esc закрывает только верхнее):

- `escClosedDialog(before, after)`: «Esc закрыл окно» — число окон уменьшилось. Было «окон не осталось»; на двух кадрах (390, 1280) давало ложное «Esc не закрыл окно». Тесты: 2 (закрыло верхнее 2 → 1 — не дефект; окно не отреагировало 1 → 1 и 2 → 2 — дефект).
- `returnedKind(landing, remaining)`: после закрытия верхнего окна фокус вернулся на «Удалить склад» внутри нижнего (оно осталось открытым) — это и есть открывший элемент подтверждения; прежнее правило сверяло с открывшим элементом нижнего окна и давало ложное «фокус не вернулся» (2 кадра). Фокус на `body` или вне оставшегося окна по-прежнему дефект. Тесты: 2 (ложное уходит; `body`, «вне окон» и «окон не осталось, фокус не на открывшем» ловятся). После правки `keys` для `admin-warehouse-delete`: дефектов окна 0.

## 5. Оставшиеся записи и причины

Причины: **ложное** — прибор ошибается; **решение** — принято по записанному решению (`05-audit-findings.md`, вердикты); **отклонение** — известное, исправление вне 0067.

| Правило | Что осталось | Причина |
| --- | --- | --- |
| Мелкие цели (админка), 1 / 4 / 8 | `admin-categories-delete`, 360–768: `button#move-… «Выберите категорию»` (список «Перенести товары в») и `button «В архив»`, высота 36 при минимуме 44 | **новая находка** (п. 6); в продукте не правилось |
| Замечания подготовки, 1 | `admin-platform-states` · 1024: строка «Все магазины платформы» 243 px при пороге 230 | отклонение: то же и в первом прогоне; порог встроенной проверки экрана |
| Мелкие цели витрины (область нажатия), 92 / 260 / 1254 | витрина исправляется невидимой областью нажатия; правило «ни пикселя» | решение (замечание, без изменений) |
| Обрезка с многоточием, 35 / 78 / 341 | штатное поведение `line-clamp` и `truncate` | решение (замечание, без изменений) |
| `h1` не равно одному, 44 / 193 | окна и вспомогательные кадры (у окна `h1` нет по замыслу, правило допускает 0) | решение |
| `color-contrast`, 2 / 4 / 6 | светлая витрина: цена со скидкой `text-success` на `#f7f7f5` 2,12:1 (`storefront-product`) и «Нет в наличии» `text-destructive` (`storefront-product-warehouse-out`) | отклонение: меняет вид существующих светлых магазинов, решение владельца в очереди `CONTEXT.md` |
| `region`, `landmark-one-main`, `page-has-heading-one` | кадры «список открыт» (`admin-orders-wh-open`, `admin-products-wh-open`) и кадр выбора склада витрины | решение: портал Radix вне `main` — артефакт кадра |
| `incomplete` `color-contrast`, 71 / 2924 | стекло и градиент, прибор не вычисляет | решение: ручная проверка по выборке, не блокирует |
| Порядок Tab (k4), 102 / 193 / 378 | витрина: плавающая шапка и нижняя панель в DOM раньше или позже визуального места | решение (замечание, порядок логичен) |
| Tab не дошёл до видимых, 11 / 21 / 60 | `admin-product-new-error` (14), `admin-settings*` (по 5) и др. | не разбирал в 0067 (замечание вне Q1–Q6); прежняя гипотеза — не первые `radio` в группах (одна Tab-остановка по замыслу) |
| `exclaim` 2 / 8, `filler` 1 / 4 | «Здравствуйте! Это магазин …» (приветствие бота) и «…к празднику!» (текст рассылки) | решение T9: тестовые данные харнесса, не интерфейс |
| `latin-leak` 1 / 4 | строка `storage timeout` в окнах платформы и `admin-platform-states` | не разбирал в 0067; вне Q1–Q6 (кандидат в находки, п. 6) |
| `too-long-label` 16 / 11 | 11 строк — данные: названия товаров без «…» (2) и сводка остатков по пяти складам в `aria-label`/`title` (9); 5 строк — настоящие длинные `title`/`aria-label` (тексты ошибок и подсказок, повторяют видимый текст) | решение T10: длину задают данные; прибор не сужался дальше Q3 |
| `outline-none` 10 / 9 | эвристика (замена кольца дальше ±2 строк); `main` с `tabIndex=-1`, контент `Dialog`/`Sheet`/`Tabs` из `components/ui` | **ложное** в части; динамическая проверка `keys` по ним — 0 дефектов |
| `tiny-text` 2, `emoji-in-source` 3, `radius-census`, `z-index`, `fixed-layers` | перепись, а не дефекты; `emoji-in-source` — примеры сообщений | решение |

## 6. Новые находки (не чинились)

1. **`admin-categories-delete`: две цели ниже 44 px** на 360 / 390 / 640 / 768 — `button#move-… «Выберите категорию»` (`Select` «Перенести товары в») и `button.inline-flex «В архив»`, высота 36 (ширина 278 при 360, 308 при 390, 462 и 85 при 640–768). Воспроизведение: `pnpm ui:audit --screens admin-categories-delete --widths 390`; кадр `reports/shots/0067/admin-categories-delete-390-vp.png`. Окно удаления категории само по себе существует (в `CONTEXT.md` у 0024 записано обратное — запись устарела).
2. **`latin-leak` «storage timeout»** на четырёх экранах платформы (`admin-platform-dialog-create`, `-delete-shop`, `-transfer`, `admin-platform-states`) — английская строка в интерфейсе; в 0067 не разбирал, откуда она (данные харнесса или текст продукта).

Решение, нужна ли задача перед 0068, — за управляющим.

## 7. Экраны уровня 1: чисто / замечание / дефект

Отметка по всем кадрам экрана (ширины и темы), по всем модулям: раннер 0058, axe, keys, motion, texts. «Дефект» — хотя бы одно правило вида «дефект» из п. 5; «замечание» — только замечания и best-practice. Коды в последнем столбце: `h1`, `ellipsis`, `small-targets-storefront` — категории раннера; `tab-order`, `unreachable` — keys; `axe:*` — правила axe; `текст:*` — правила texts; `notes` — замечание подготовки экрана.

Экранов уровня 1: 102; чисто 8; только замечания 72; с дефектами 22.

| Экран | Группа | Кадров | Отметка | Что осталось |
| --- | --- | ---: | --- | --- |
| `admin-login` | accounts | 6 | чисто | — |
| `admin-login-invalid` | accounts | 6 | чисто | — |
| `admin-login-short` | accounts | 1 | чисто | — |
| `admin-mfa-code` | accounts | 6 | чисто | — |
| `admin-mfa-enroll` | accounts | 6 | чисто | — |
| `admin-platform` | accounts | 6 | замечание | tab-order |
| `admin-platform-dialog-create` | accounts | 6 | дефект | **текст:latin-leak**, h1, tab-order |
| `admin-platform-dialog-delete-shop` | accounts | 6 | дефект | **текст:latin-leak**, h1, tab-order |
| `admin-platform-dialog-transfer` | accounts | 6 | дефект | **текст:latin-leak**, h1, tab-order |
| `admin-platform-states` | accounts | 6 | дефект | **notes**, **текст:latin-leak**, tab-order |
| `admin-set-password` | accounts | 6 | чисто | — |
| `admin-set-password-invalid` | accounts | 6 | чисто | — |
| `admin-shops-admin` | accounts | 6 | замечание | tab-order |
| `admin-shops-manager` | accounts | 6 | замечание | tab-order |
| `admin-shops-three` | accounts | 6 | замечание | tab-order |
| `admin-fulfillment` | builder | 6 | замечание | tab-order |
| `admin-fulfillment-dirty` | builder | 6 | замечание | tab-order |
| `admin-settings` | builder | 6 | замечание | tab-order, unreachable |
| `admin-settings-custom` | builder | 6 | замечание | tab-order, unreachable |
| `admin-settings-dirty` | builder | 6 | замечание | tab-order, unreachable |
| `admin-settings-error` | builder | 6 | замечание | tab-order, unreachable |
| `admin-settings-fine` | builder | 6 | замечание | tab-order, unreachable |
| `admin-settings-light` | builder | 6 | замечание | tab-order, unreachable |
| `admin-settings-lowcontrast` | builder | 6 | замечание | tab-order, unreachable |
| `admin-settings-preview` | builder | 6 | замечание | unreachable |
| `admin-settings-sharp` | builder | 6 | замечание | tab-order, unreachable |
| `admin-settings-variants` | builder | 6 | замечание | tab-order, unreachable |
| `admin-store` | builder | 6 | замечание | tab-order |
| `admin-store-dirty` | builder | 6 | замечание | tab-order |
| `admin-warehouse-delete` | builder | 6 | замечание | h1, tab-order |
| `admin-warehouse-edit` | builder | 6 | замечание | h1, tab-order |
| `admin-warehouses` | builder | 6 | замечание | tab-order |
| `admin-warehouses-five` | builder | 6 | замечание | tab-order |
| `admin-bot` | connect | 6 | замечание | tab-order |
| `admin-bot-confirm-disconnect` | connect | 6 | дефект | **текст:exclaim**, **текст:filler**, h1, tab-order |
| `admin-bot-confirm-replace` | connect | 6 | дефект | **текст:exclaim**, **текст:filler**, h1, tab-order |
| `admin-bot-conflict` | connect | 6 | замечание | tab-order |
| `admin-bot-connected` | connect | 6 | дефект | **текст:exclaim**, **текст:filler**, tab-order |
| `admin-bot-invalid` | connect | 6 | дефект | **текст:exclaim**, **текст:filler**, ellipsis, tab-order |
| `admin-broadcast` | connect | 6 | замечание | tab-order |
| `admin-broadcast-confirm` | connect | 6 | дефект | **текст:exclaim**, **текст:too-long-label**, h1, tab-order |
| `admin-broadcast-leave` | connect | 6 | дефект | **текст:exclaim**, **текст:too-long-label**, h1, tab-order |
| `admin-broadcast-ready` | connect | 6 | дефект | **текст:exclaim**, **текст:too-long-label**, tab-order |
| `admin-broadcast-sending` | connect | 6 | дефект | **текст:exclaim**, **текст:too-long-label**, tab-order |
| `admin-notifications` | connect | 6 | замечание | tab-order |
| `admin-notifications-connected` | connect | 6 | замечание | tab-order |
| `admin-notifications-delete` | connect | 6 | замечание | h1, tab-order |
| `admin-notifications-error` | connect | 6 | дефект | **текст:too-long-label**, ellipsis, tab-order |
| `admin-categories` | orders-categories | 6 | замечание | tab-order |
| `admin-categories-delete` | orders-categories | 6 | дефект | **small-targets**, h1, tab-order |
| `admin-orders` | orders-categories | 6 | замечание | tab-order |
| `admin-orders-blank` | orders-categories | 6 | замечание | tab-order |
| `admin-orders-contacts` | orders-categories | 6 | замечание | tab-order |
| `admin-orders-new` | orders-categories | 6 | замечание | tab-order |
| `admin-orders-pending` | orders-categories | 6 | замечание | tab-order |
| `admin-orders-wh` | orders-categories | 6 | замечание | tab-order |
| `admin-orders-wh-cancel` | orders-categories | 6 | замечание | h1, tab-order |
| `admin-orders-wh-open` | orders-categories | 6 | замечание | h1, axe:landmark-one-main, axe:page-has-heading-one, axe:region |
| `admin-product-edit` | products | 6 | замечание | tab-order |
| `admin-product-edit-delete` | products | 6 | замечание | h1, tab-order |
| `admin-product-edit-rich` | products | 6 | замечание | tab-order |
| `admin-product-edit-unsaved` | products | 6 | замечание | h1, tab-order |
| `admin-product-edit-wh-invalid` | products | 6 | замечание | ellipsis, tab-order |
| `admin-product-new` | products | 6 | замечание | tab-order |
| `admin-product-new-error` | products | 6 | дефект | **текст:too-long-label**, ellipsis, tab-order, unreachable |
| `admin-product-new-filled` | products | 6 | замечание | tab-order |
| `admin-product-new-wh` | products | 6 | замечание | ellipsis, tab-order |
| `admin-product-new-wh-five` | products | 6 | замечание | ellipsis, tab-order |
| `admin-product-new-wh-invalid` | products | 6 | замечание | ellipsis, tab-order |
| `admin-product-new-wh-partial` | products | 6 | замечание | ellipsis, tab-order |
| `admin-products` | products | 6 | дефект | **текст:too-long-label**, tab-order |
| `admin-products-empty` | products | 6 | замечание | tab-order |
| `admin-products-grouped` | products | 6 | дефект | **текст:too-long-label**, tab-order |
| `admin-products-out` | products | 6 | дефект | **текст:too-long-label**, tab-order |
| `admin-products-wh-five` | products | 6 | дефект | **текст:too-long-label**, tab-order |
| `admin-products-wh-open` | products | 6 | дефект | **текст:too-long-label**, h1, axe:page-has-heading-one, axe:region |
| `admin-dashboard` | shell-hub | 6 | замечание | ellipsis, tab-order |
| `admin-hub-manager` | shell-hub | 6 | замечание | ellipsis, tab-order |
| `admin-hub-new-shop` | shell-hub | 6 | замечание | tab-order |
| `admin-more-sheet` | shell-hub | 4 | замечание | ellipsis, h1 |
| `admin-sidebar-collapsed` | shell-hub | 2 | замечание | tab-order |
| `storefront-cart` | storefront | 12 | замечание | small-targets-storefront, tab-order |
| `storefront-cart-warehouse-confirm` | storefront | 12 | замечание | small-targets-storefront, h1 |
| `storefront-cart-warehouse-fitted` | storefront | 12 | замечание | small-targets-storefront, tab-order |
| `storefront-cart-warehouse-placed` | storefront | 12 | замечание | small-targets-storefront |
| `storefront-home` | storefront | 12 | замечание | small-targets-storefront, tab-order |
| `storefront-home-catalog-large` | storefront | 12 | замечание | small-targets-storefront, tab-order |
| `storefront-home-catalog-list` | storefront | 12 | замечание | small-targets-storefront, tab-order |
| `storefront-home-categories-chips` | storefront | 12 | замечание | small-targets-storefront, tab-order |
| `storefront-home-categories-icons` | storefront | 12 | замечание | small-targets-storefront, tab-order |
| `storefront-home-combo-a` | storefront | 12 | замечание | small-targets-storefront, tab-order |
| `storefront-home-combo-b` | storefront | 12 | замечание | small-targets-storefront, tab-order |
| `storefront-home-header-banner` | storefront | 12 | замечание | small-targets-storefront, tab-order |
| `storefront-home-header-centered` | storefront | 12 | замечание | small-targets-storefront, tab-order |
| `storefront-home-sharp` | storefront | 12 | замечание | small-targets-storefront, tab-order |
| `storefront-home-warehouse-empty` | storefront | 12 | замечание | small-targets-storefront |
| `storefront-home-warehouse-sheet` | storefront | 12 | замечание | small-targets-storefront, h1, tab-order |
| `storefront-home-wide` | storefront | 12 | замечание | small-targets-storefront, tab-order |
| `storefront-product` | storefront | 12 | дефект | **axe:color-contrast**, small-targets-storefront, tab-order |
| `storefront-product-warehouse-out` | storefront | 12 | дефект | **axe:color-contrast**, small-targets-storefront, tab-order |
| `storefront-profile-warehouse` | storefront | 12 | чисто | — |
| `storefront-warehouse-choose` | storefront | 12 | замечание | axe:landmark-one-main, axe:region |

Отметка «дефект» здесь формальная (по виду правила). Разбор 22 экранов: 15 — только `exclaim`/`filler` (тестовые данные харнесса, решение T9) и `too-long-label` (длину задают данные, решение T10); 4 — `latin-leak` «storage timeout» (три окна платформы и `admin-platform-states`, находка 2 в п. 6; у `admin-platform-states` ещё замечание подготовки экрана, п. 5); 1 — `admin-categories-delete`, мелкие цели (находка 1); 2 — `storefront-product`, `storefront-product-warehouse-out`, контраст светлой витрины (очередь владельца). Итого 15 + 4 + 1 + 2 = 22.

## 8. Что не измерено

- Не заходит `iframe` предпросмотра конструктора; текст из CSS (`content`), `canvas`; строки, которые появляются только после действия, если сценарий их не показывает (`_texts.md`).
- Экранный диктор, жесты, фокус-порядок в Safari и Firefox (только Chromium).
- `incomplete` axe по контрасту на стекле и градиенте — только выборкой вручную.
- Уровень 2 (экраны «только числа») — в `_audit` на трёх ширинах; клавиатура, axe и тексты — только уровень 1.
<!-- END -->
