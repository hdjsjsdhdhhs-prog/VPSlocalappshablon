---
task: "0033"
attempt: 1
result: done
created: 2026-12-04
---

# Отчёт по задаче 0033, попытка 1

## Итог одной строкой
Все углы витрины теперь считаются от токена `--radius` (пять переменных `--sf-radius-*` на `:root` и `.storefront-scene`): при радиусе 0 в сценариях `-sharp` нет ни одного скруглённого угла, кроме помеченных `data-round`; при радиусе 14 витрина та же — 47 из 48 снимков совпали побайтово, в одном (`storefront-cart-768-dark-vp`) расходятся 8 пикселей на 1/255, и причина не в правках (см. «Отклонения», п. 1).

## Что сделано
- **Токены** в `src/styles/index.css` ровно по «Решению управляющего»: `--sf-radius-card/-panel/-pill/-dock/-nav-item` на `:root, .storefront-scene`; `.glass-dock` берёт `var(--sf-radius-dock)`, `--nav-item-radius` — `var(--sf-radius-nav-item)`. `clamp(20px…` в `.glass-dock` больше нет.
- **Замена зашитых радиусов** (работа начата прошлой сессией этого же исполнителя, в этой сессии проверена целиком): `rounded-xl` → `rounded-(--sf-radius-card)`, `rounded-2xl`/`rounded-t-2xl` → `…-panel`, `rounded-full` из списка задачи → `rounded-(--sf-radius-pill)` (поиск ×3, кнопка канала, «Все…», «назад», плашка скидки, «закрыть» листа, счётчик корзины, `Badge` в профиле — классом в месте вызова). Круглые по замыслу помечены `round-ok`. Дополнительно (в списке задачи его не было, но это тоже `rounded-full`): акцентная полоска у заголовка «Все товары» (`HomePage.tsx:163`) переведена на pill: при 14 это та же форма (ширина 4 px, радиус ограничивается половиной стороны).
- **Защитный тест** `scripts/lib/storefront-radius.test.ts` (6 тестов): сканирует `src/features/storefront/**` и `src/features/cart/**` (`*.tsx`, без `*.test.*`) и `index.css`; падает на `rounded-xl|2xl|3xl|full` (в том числе `rounded-t-2xl`, `after:rounded-full`) без `round-ok` в строке; в блоках `.glass-dock` нет `clamp(20px`. Там же — **тест токенов** по тексту `index.css` (пять формул в общем правиле `:root, .storefront-scene`, числа при 14 → 18/16/22/16, `--nav-item-radius`), проверка, что `cn()` (tailwind-merge) **заменяет** `rounded-full` из `ui/badge.tsx` на `rounded-(--sf-radius-pill)` (обход вроде `!rounded-…` не нужен), и самопроверка регулярки на примерах.
- **Харнесс:** сценарий данных `design: 'wide'` (радиус 28; как `sharp`, берёт цвета темы снимка, поэтому есть и тёмная, и светлая); экраны `storefront-home-sharp`, `storefront-product-sharp`, `storefront-cart-sharp`, `storefront-home-wide`. `prepare` для `-sharp` — `checkSquareStorefront`: у каждого элемента внутри `.storefront-scene` и у самой сцены (кроме `[data-round]`) все четыре угла = 0, иначе падение с первыми 10 нарушителями (тег, класс, значения). `prepare` для `-wide` — `checkWideRadii`. Дополнительно на обычном `storefront-home` — `checkDefaultRadii` (замер при 14; на снимок не влияет).
- Фикстуры не менялись, кроме сценария `wide`; тесты `scripts/ui-shots/mock.test.ts` дополнены (экраны на путях обычных, `design` задан, радиус 0/28 при остальных значениях темы равных базовым для dark и light).

## Изменённые файлы
Файлы этой задачи (остальные ` M`/`??` в дереве — прежних задач):
- `src/styles/index.css` — токены, `.glass-dock`, `--nav-item-radius`; комментарий переформулирован без слов `rounded-xl/2xl`, чтобы защитный тест мог сканировать и CSS.
- `src/features/storefront/**` (`StorefrontLayout`, `BottomNav`, `CategoryTiles`, `ProductCard`, `QuickAddSheet`, `SearchBox`, `ShopLogo`, `TelegramChannelButton`, `Gallery`, `pages/{Home,Product,Cart,Profile}Page`) и `src/features/cart/CheckoutForm.tsx` — замена радиусов, пометки `round-ok`. Отступы, цвета, размеры, анимации не менялись.
- `scripts/lib/storefront-radius.test.ts` (новый), `scripts/ui-shots/screens.ts`, `scripts/ui-shots/fixtures.ts`, `scripts/ui-shots/mock.test.ts`.
- `agent-bridge/reports/shots/0033/` — 112 PNG и `_summary.json`.

## Проверки (только реально выполненные)
| Команда | Результат |
| --- | --- |
| `pnpm test scripts/lib/storefront-radius.test.ts` | 6 тестов прошли |
| мутация: в `CategoryTiles.tsx` `rounded-(--sf-radius-card)` → `rounded-xl`, затем `pnpm test scripts/lib/storefront-radius.test.ts` | тест упал: `CategoryTiles.tsx:31 … rounded-xl …`, 1 failed / 3 passed (тогда в файле было 4 теста). SHA-256 файла до и после отката **равны**: `06451918b72ccc1c682b7e6f11e2b9fed37ac7f2d9a1594cd8740d599dbf9c2e` |
| та же мутация + `pnpm ui:shots --task 9931 --screens storefront-home-sharp --widths 390 --theme dark` | сценарий упал: «при радиусе 0 остались скруглённые углы (3): `<button class="glass-panel … min-h-16 …">` 4px / 4px / 4px / 4px» (плитки категорий; `xl` = токен + 4 px). SHA-256 после отката тот же. Каталог 9931 удалён |
| `pnpm test scripts/lib/storefront-radius.test.ts src/domain scripts/ui-shots src/features/storefront` | 27 файлов, 302 теста прошли |
| `pnpm check` (lint + typecheck + 90 файлов / 1535 тестов + tenant-names) | прошёл, 0 ошибок. Первый прогон упал на typecheck (импорт `badge.tsx` в тесте `scripts/` без `--jsx`); тест переписан на чтение исходника `badge.tsx`, второй прогон зелёный |
| `pnpm ui:shots --task 0033 --screens storefront-home,storefront-product,storefront-cart,storefront-home-sharp,storefront-product-sharp,storefront-cart-sharp,storefront-home-wide --widths 360,390,768,1280 --theme both --viewport` | 112 снимков (7 экранов × 4 ширины × 2 темы × обычный и `-vp`), все `ok`; `horizontalScroll` 0, `console.error` 0, ошибок страницы 0, неподменённых запросов 0, внешних 0, самый большой файл 352 КБ |
| сверка `_summary.json` 0033 и 9930 по `horizontalScroll`, `consoleErrors`, `unmockedRequests`, `externalRequests`, `smallTargets`, `scrollWidth` для 48 записей `storefront-home/product/cart` | различий нет (мелких целей столько же, сколько в базе: home 7, product 5, cart 6 — прежнее состояние, этой задачей не затронуто) |
| сверка SHA-256, `shots/9930` (база до правок) ↔ `shots/0033`, 48 пар (3 экрана × 4 ширины × dark/light × обычный и `-vp`) | **47 равны, 1 нет** — `storefront-cart-768-dark-vp.png`; разбор ниже |
| SHA-256 `shots/0014/storefront-home-{390,1280}-dark.png` ↔ `shots/0033` | оба равны |
| `git status --short -- pnpm-lock.yaml supabase src/domain/theme.ts src/components/ui/badge.tsx src/components/ui/button.tsx` | пусто (не изменены); `package.json` (` M`, mtime 02.12), `src/features/storefront/api.ts` (mtime 04.12 13:55, задача 0031), `src/features/admin/**` (новейший файл 04.12 15:19), `src/components/ui/dialog.tsx` (03.12), `supabase/` (02.12) — по времени изменения раньше этой задачи; в 0033 их не трогал |
| `git grep -nE "rounded-(xl\|2xl\|3xl\|full)" -- src/features/storefront src/features/cart` | 5 строк, все с `round-ok`: `StorefrontLayout.tsx:26,36`, `Gallery.tsx:47`, `ProfilePage.tsx:108,188` |

**Базовые снимки.** `shots/9930` сняты прошлой сессией этого же исполнителя в 15:36–15:37, до первой правки исходников (правки: `ProductCard`/`CartPage` 15:40:16 и позже, `index.css` 15:42:37; сверено по времени файлов). Каталоги 9930–9935 удалены.

**Расхождение `storefront-cart-768-dark-vp.png`.** Побайтово файлы разные, по пикселям: `PIL ImageChops.difference` — 8 пикселей в области x 738–744, y 636–639 (угол кнопки «Самовывоз», у неё `rounded-lg`, класс не менялся), максимальная разница 1 из 255. Одиночный запуск (как просили) воспроизводит хеш 0033, а не 9930; три запуска подряд дают один и тот же хеш `8FD90B0D…`. Контрольные эксперименты (временно, файлы восстановлены, SHA-256 `index.css` до и после равен `154ae882…baf0`): (а) вернул старые формулы `.glass-dock` (`clamp(20px…)`, `clamp(14px…)`) — хеш тот же `8FD90B0D…`; (б) вернул **все** старые классы (`rounded-xl/2xl/t-2xl/full`) и старый `clamp` — хеш всё равно `8FD90B0D…`. То есть на старом коде результат такой же, как на новом, а базовый снимок 9930 из длинного прогона отличается сам; полностраничный снимок того же экрана совпадает. Причину в базовом прогоне (антиалиасинг угла при растеризации) установить не удалось; на вид снимки неотличимы. Решение — за управляющим, я считаю это шумом базового прогона, а не регрессией.

## Критерии приёмки
- [x] `pnpm check` проходит без ошибок — строка таблицы «pnpm check».
- [~] **Хеши не изменились** — 47 из 48 равны, `0014` равны; одно расхождение на 8 пикселей по 1/255, подтверждённо не от правок (опыт на откате выше).
- [x] **`storefront-*-sharp`:** числами — в `home-sharp` проверено 200 элементов, в `product-sharp` 82 (исключено 3 `span[data-round]` — точки галереи), в `cart-sharp` 100; нарушителей нет, на мутации сценарий падает. Исключения (все помечены `data-round`/`round-ok`): точки-индикаторы галереи (`Gallery.tsx`), две точки-индикатора в `StorefrontLayout` (баннер DEMO/предпросмотра; на экранах харнесса баннера нет, поэтому числами не проверялись), аватар и цифра-кружок в профиле (`ProfilePage.tsx`; экрана профиля в харнессе нет, числами не проверялся), спиннер `state-views.tsx` (в харнессе не виден). Что **увидел** (открыты `home-sharp-390-dark`, `home-sharp-390-light-vp`, `product-sharp-390-dark-vp`, `cart-sharp-390-light-vp`): плашка шапки магазина и логотип — прямоугольники; поле поиска — прямоугольник с иконкой лупы слева; плитки категорий и их миниатюры — прямоугольники; карточки товара, фото и кнопка «В корзину» — прямые; «О магазине» — прямоугольная панель; плашка скидки, кнопка «Назад», счётчик корзины (квадрат с цифрой «3»), степпер количества, поля формы, «Доставка/Самовывоз» — прямоугольные; нижняя панель — прямоугольник с прямоугольным выделенным пунктом; точки галереи на странице товара круглые (так задумано).
- [x] **`storefront-home-wide` (28):** замеры в сценарии: карточка 36 px, плитка 36 px, нижняя панель 26 px (потолок), пункт панели 18 px (потолок), поиск 2800 px при высоте 50 (таблетка). Открыты `home-wide-390-light-vp` и `home-wide-1280-dark-vp`: шапка и карточки с большими, но ровными углами, фото в карточке обрезается по скруглению, плитки категорий — «таблетки» с круглыми миниатюрами (миниатюра `rounded-lg` = токен 28 → круг, это прежнее поведение токена), нижняя панель — скруглённый прямоугольник, не круг и не капсула.
- [x] **Защитный тест** проходит и падает на мутации, SHA-256 до = после; `git grep` показывает только строки с `round-ok`.
- [x] **Нижняя панель при 14:** замер `getComputedStyle` в `storefront-home` (все 8 снимков): карточка 18, плитка 18, **нижняя панель 22**, **пункт панели 16**, поиск — таблетка (1400 px при высоте 50); плюс хеши `storefront-*` равны (в кадре `-vp` есть панель).
- [x] `package.json`, `pnpm-lock.yaml`, `supabase/`, `src/features/admin/**`, `src/domain/theme.ts`, `src/components/ui/*`, `src/features/storefront/api.ts` в этой задаче не менялись (см. таблицу).

## Скриншоты
Каталог `agent-bridge/reports/shots/0033/`, 112 PNG ≤ 352 КБ, имена `экран-ширина-тема[-vp].png`, ширины 360/390/768/1280, темы dark/light. Экраны: `storefront-home`, `storefront-product`, `storefront-cart` (обычные — для хешей), `storefront-home-sharp`, `storefront-product-sharp`, `storefront-cart-sharp` (радиус 0), `storefront-home-wide` (радиус 28). Подробно открыты и описаны:
| Файл | Экран · ширина · тема | Что видно |
| --- | --- | --- |
| `storefront-home-sharp-390-dark.png` | главная, радиус 0, 390, тёмная | все блоки прямоугольные: шапка, поиск, плитки, карточки, «О магазине»; нижняя панель в полностраничном кадре стоит посреди страницы (особенность fullPage) |
| `storefront-home-sharp-390-light-vp.png` | то же, видимая область, светлая | прямая нижняя панель с прямым выделенным пунктом, прямое поле поиска |
| `storefront-product-sharp-390-dark-vp.png` | товар, радиус 0 | «Назад», степпер, «В корзину», выбор вкуса — прямоугольники; точки галереи круглые |
| `storefront-cart-sharp-390-light-vp.png` | корзина, радиус 0 | строки, «Итого», выбор доставки, счётчик на «Корзине» — прямые |
| `storefront-home-wide-390-light-vp.png` | главная, радиус 28 | крупные ровные углы, поиск и плитки — таблетки, панель не круглая |
| `storefront-home-wide-1280-dark-vp.png` | главная, радиус 28, 1280 | то же на ширине 1280; карточки с углами 36 px |
Остальные снимки сняты тем же прогоном и прошли числовые проверки сценариев, но глазами не открывались (открыто 6 из 112, плюс `storefront-cart-768-dark-vp` у 9930 и 0033 при разборе расхождения).

## Где ушло время
Эта сессия — по часам машины 16:16–16:37 (≈ 21 мин); базовые снимки и правки разметки сделала прошлая сессия 15:36–15:42. Разбивка приблизительная, секундомера не было:
- Защитный тест, тест токенов, мутация теста → ≈ 3 мин.
- Харнесс (wide, три sharp, проверки), мутация сценария → ≈ 4 мин; ошибка `__name is not defined` (именованная вложенная функция в `page.evaluate`, esbuild/tsx) стоила одного лишнего прогона снимков.
- Прогон 112 снимков → ≈ 2–3 мин, два раза (первый упал на `__name` у `home`/`home-wide`).
- Расследование расхождения одного хеша (3 одиночных запуска, откат формул, откат всех классов) → ≈ 3 мин.
- `pnpm check` → ≈ 3 мин на прогон; лишние: цепочка `for` по ошибке запустила его 5 раз подряд, каждый раз он падал на typecheck (ошибка `--jsx` в моём тесте) за секунды; итоговый прогон зелёный.

## Не проверено и ограничения
- Лист выбора вкуса `QuickAddSheet` (верхние углы `rounded-t-(--sf-radius-panel)`, кнопка «закрыть») и экран профиля (аватар, `Badge` статуса) не снимались: в харнессе нет этих экранов/сценариев, нужен отдельный `prepare` с открытием листа и экран `/profile`. Проверено только кодом (`git grep`), тестом `cn()` для `Badge` и защитным тестом. Баннер DEMO/предпросмотра (две точки) тоже вне экранов харнесса.
- Числовая проверка `-sharp` покрывает вычисленные `border-radius` элементов, но не псевдоэлементы (`::before/::after`, кольца фокуса `after:rounded-[inherit]`): они наследуют форму элемента.
- Hover/pressed/focus-состояния не снимались (радиус их не меняет).
- Расхождение одного хеша — см. выше; причина в базовом прогоне не установлена.
- `pnpm check:edge-functions` не запускался (Edge-функции не затрагивались).

## Отклонения от задачи и принятые решения
1. **Хеш `storefront-cart-768-dark-vp`** отличается от базового на 8 пикселей по 1/255 (подробный разбор выше). Решено считать шумом базового прогона: откат всего кода к старым классам даёт ту же картинку, что и новый код.
2. Токены и формулы — ровно как в задаче, без изменений; формулы при 14 дали 18/16/22/16 px замером, править не пришлось.
3. Тест токенов сделан по тексту `index.css` в том же файле, что и защитный (а не в `src/domain/theme.test.ts`), потому что проверяет CSS, а не `theme.ts`; плюс численный замер в харнессе (`checkDefaultRadii`).
4. В `index.css` переписан комментарий («the old rounded-xl» → «the former "xl" step»), иначе защитный тест, сканирующий CSS, срабатывал на собственном пояснении.
5. Акцентная полоска `HomePage.tsx:163` (`rounded-full`, не из списка задачи) переведена на pill — при 14 вид тот же, при 0 прямая.
6. `ProfilePage.tsx:108` (логотип-аватар): `data-round` на `ShopLogo` передать нельзя (компонент принимает только `className`), поэтому метка `round-ok` стоит комментарием в строке; это согласуется с тестом (смотрит на подстроку в строке).
7. Первый прогон шоты-харнесса упал на `__name` — вложенные именованные функции в `page.evaluate` недопустимы (tsx вставляет `__name`); код переписан без них (в `probeRadii` — массив селекторов и анонимный `map`).

## Вопросы и блокеры к владельцу или управляющему
- Нет. Для полноты UX-5 стоит решить, нужны ли снимки листа выбора вкуса, профиля и баннера DEMO при радиусе 0 (в харнессе их нет).

## Состояние рабочего дерева
`git status --short` по файлам этой задачи (полный вывод — это всё дерево этапа 2, ~200 строк ` M`/`??` прежних задач):
```
 M src/features/cart/CheckoutForm.tsx
 M src/features/storefront/StorefrontLayout.tsx
 M src/features/storefront/api.ts            (задача 0031, не эта)
 M src/features/storefront/components/{BottomNav,CategoryTiles,Gallery,ProductCard,QuickAddSheet,SearchBox,ShopLogo,TelegramChannelButton}.tsx
 M src/features/storefront/pages/{CartPage,HomePage,ProductPage,ProfilePage}.tsx
 M src/styles/index.css
?? scripts/lib/storefront-radius.test.ts
?? scripts/ui-shots/
?? agent-bridge/reports/shots/0033/
```
Временные `adhoc-0033-*.py` удалены; каталоги `shots/9930–9935` удалены; в корне остался чужой `adhoc4.sh` (не мой, не трогал). Ничего не закоммичено и не отправлено; VPS не затрагивался.

## Предложение следующего шага
0034 (первый потребитель `settings.appearance` на витрине). Попутно — при желании отдельная мелкая задача: экраны харнесса «лист выбора вкуса», «профиль», «баннер DEMO» с проверкой `checkSquareStorefront`.
<!-- END -->
