---
id: "0033"
title: Витрина: все радиусы от токена --radius («Прямой интерфейс» = прямые углы), вид по умолчанию без единого пикселя разницы
created: 2026-12-04
owner_approval: none
---

# Задача 0033: UX-5, часть 3 — радиусы витрины следуют токену `--radius`

`owner_approval: none` — только код, тесты и снимки харнесса; на VPS не заходить, миграций нет.

## Цель
Сегмент «Прямой интерфейс» из 0032 пишет `theme_config.radius = 0`, но витрина этого не слушается: часть углов зашита (`rounded-xl` = токен + 4 px → при радиусе 0 всё равно 4 px; `rounded-2xl` = 16 px всегда; `rounded-full` — всегда круг/таблетка; плавающая нижняя панель держит 20–26 px). Нужно, чтобы **радиус темы магазина управлял всеми углами витрины**, а у магазинов с радиусом по умолчанию (14) и у всех существующих тем витрина осталась **побайтово той же** (хеши снимков). Это критерий UX-5 «выбор Прямой/Скруглённый меняет вид витрины» (`agent-bridge/GOALS.md`, цели UX-5; `design/02-presets-and-variants.md` §3, первая строка «Общее»).
Варианты шапки/категорий/каталога, шрифты и чтение `settings.appearance` на витрине — **не здесь** (0034–0036): первый потребитель `appearance` — 0034, там же добавится поле в `Shop`. Решение управляющего: в 0033 витрина `appearance` не читает.

## Контекст
- Токен: `themeToCssVars` кладёт `--radius: <radius/16>rem` в корень `ThemeScope` (`src/features/theme/ThemeScope.tsx`: на `div.storefront-scene` и, эффектом, на `document.documentElement` — поэтому порталы вроде нижнего листа тоже его видят). По умолчанию 14 → `0.875rem` = 14 px.
- Tailwind-радиусы в `src/styles/index.css` (строки 116–119, `@theme inline`): `sm = токен − 4px`, `md = токен − 2px`, `lg = токен`, `xl = токен + 4px`. **`2xl` и `full` в токенах не заданы** (Tailwind по умолчанию: `2xl` = 1rem = 16 px, `full` = 9999 px). Отрицательный результат `calc` (`sm`/`md` при 0) браузер приводит к 0 — это уже работает и не трогается.
- Что зашито (проверено мной `git grep -nE "rounded-(xl|2xl|full)"`; `git grep` надёжнее инструмента поиска):
  - `rounded-xl` (18 px при 14): `ProductCard.tsx:33`, `CategoryTiles.tsx:31`, `ShopLogo.tsx:12,17`, `CartPage.tsx:155,187`, `ProfilePage.tsx:63,115`, `src/features/cart/CheckoutForm.tsx:88`.
  - `rounded-2xl`/`rounded-t-2xl` (16 px): `HomePage.tsx:114,119,233`, `ProfilePage.tsx:25`, `QuickAddSheet.tsx:225` (`rounded-t-2xl` нижнего листа).
  - `rounded-full`, которые должны следовать токену (таблетка/круглая кнопка → при 0 квадрат): `SearchBox.tsx:33,52,62`, `TelegramChannelButton.tsx:27`, `HomePage.tsx:169` (кнопка «Все…»), `ProductPage.tsx:109` (кнопка «назад»), `ProductCard.tsx:49` (плашка скидки), `QuickAddSheet.tsx:246` (закрыть), `BottomNav.tsx:180` (счётчик корзины).
  - Нижняя панель: `index.css` `.glass-bar.glass-dock` — `border-radius: clamp(20px, calc(var(--radius) + 8px), 26px)` (при 14 = 22 px) и `--nav-item-radius: clamp(14px, calc(var(--radius) + 2px), 18px)` (при 14 = 16 px), им пользуются `.glass-nav-pill` и пункты `BottomNav.tsx:169`.
  - Остаются круглыми **по замыслу** (отметь комментарием `round-ok` в той же строке/блоке): точки-индикаторы `StorefrontLayout.tsx:26,35`, `Gallery.tsx:47`; аватар и цифра-кружок в профиле `ProfilePage.tsx:108,188`; спиннер `components/state-views.tsx:94` (вне витрины тоже). `after:rounded-[inherit]` и `rounded-lg/md/sm` трогать не надо.
  - `ui/*` на витрине: `Badge` (`rounded-full`) в `ProfilePage.tsx` (статус заказа) — менять **не `ui/badge.tsx`**, а передать класс в месте вызова; `Alert`, `Button`, `Input` уже на `lg/md`.
- Хеши — единственное доказательство «ничего не изменилось»: харнесс `pnpm ui:shots` (`agent-bridge/PLAYBOOK.md` §8; экраны `storefront-home`, `storefront-product`, `storefront-cart`, ключи `--theme dark|light|both`, `--viewport`).

## Решение управляющего: как задать токены (выполнить как написано, отклонение — в отчёт)
В `src/styles/index.css`, вне `@layer` или в `@layer components`, **на `:root` и на `.storefront-scene`** (на оба: вложенная область с другим радиусом, например будущий предпросмотр в админке, должна пересчитать значения от **своего** `--radius`, иначе унаследует вычисленное значение корня):
```
--sf-radius-card:  calc(var(--radius) * 9 / 7);              /* 18 px при 14 — прежний xl */
--sf-radius-panel: calc(var(--radius) * 8 / 7);              /* 16 px при 14 — прежний 2xl */
--sf-radius-pill:  calc(var(--radius) * 100);                /* >0 — таблетка/круг (браузер ограничит половиной стороны), 0 — квадрат */
--sf-radius-dock: min(calc(var(--radius) * 11 / 7), 26px);   /* 22 px при 14 — прежняя нижняя панель */
--sf-radius-nav-item: min(calc(var(--radius) * 8 / 7), 18px);/* 16 px при 14 */
```
Классы в разметке — `rounded-(--sf-radius-card)`, `rounded-t-(--sf-radius-panel)` и т. д. (синтаксис Tailwind v4, образец — `rounded-(--nav-item-radius)` в `BottomNav.tsx:169`). `.glass-dock` и `--nav-item-radius` переведи на `--sf-radius-dock` / `--sf-radius-nav-item`. Следствие, принятое осознанно: у **нестандартных** радиусов (например 6 или 20) нижняя панель теперь пропорциональна радиусу, а не зажата в 20–26 px; на 14 и у всех пресетов (радиус 14) — как было. Если какая-то формула при 14 даёт не те пиксели (проверь в браузере через `getComputedStyle`, корневой шрифт 16 px) — исправь формулу, а не вид.
`cn()` склеивает классы через `tailwind-merge`: убедись, что `rounded-(--sf-radius-pill)` **заменяет** `rounded-full` из `ui/badge.tsx` на месте вызова (а не остаётся рядом); если нет — тест и обход (например `!rounded-(--sf-radius-pill)`) опиши в отчёте.

## Что сделать
1. **Базовые снимки до правок** (обязательно первым шагом, на текущем дереве): `pnpm ui:shots --task 9930 --screens storefront-home,storefront-product,storefront-cart --widths 360,390,768,1280 --theme both --viewport` и тот же запуск без `--viewport`. Каталог `shots/9930` — временный, в конце удалить.
2. Токены и замена зашитых радиусов по списку в «Контексте»; нижняя панель; круглые по замыслу — комментарий `round-ok`. Больше в разметке ничего не менять (отступы, цвета, размеры).
3. **Защитный тест** `scripts/lib/storefront-radius.test.ts` (рядом с похожими проверками исходников, образец — тест `no-production-refs`): читает `src/features/storefront/**/*.tsx`, `src/features/cart/**/*.tsx` и `src/styles/index.css` (кроме `*.test.*`) и падает, если встречает `rounded-xl`, `rounded-2xl`, `rounded-t-2xl`, `rounded-3xl` или `rounded-full` **без** метки `round-ok` в той же строке; в `index.css` в блоке `.glass-dock` не должно быть `clamp(20px`. Тест должен проходить на готовом дереве и **падать на мутации** (верни `rounded-xl` в `CategoryTiles.tsx` — упасть; откат по SHA-256).
4. **Тест токенов** (юнит, без браузера): в `src/domain/theme.test.ts` или новом файле — формулы из «Решения» проверены по тексту `index.css` (пять объявлений на `:root` и на `.storefront-scene`). Если это неестественно для проекта — замени проверкой в харнессе (п. 5) и скажи об этом.
5. **Харнесс**: фикстура `design` из 0032 (`light|custom|sharp|lowcontrast`) уже умеет прямую тему для админки; добавь для витрины экраны `storefront-home-sharp`, `storefront-product-sharp`, `storefront-cart-sharp` (радиус 0) и `storefront-home-wide` (радиус 28) — через уже существующий механизм фикстур. В `prepare` сценариев `-sharp` проверь **числами**: у всех элементов внутри `.storefront-scene` (кроме помеченных `[data-round]` или перечисленных в отчёте точек/аватара/спиннера) вычисленный `border-radius` по всем четырём углам равен `0px`; сценарий падает при нарушении и печатает первые 10 нарушителей (тег, класс). Для `-wide` — что карточка товара имеет `border-radius` ≈ `calc(28px*9/7) = 36px`, нижняя панель = `26px` (потолок), плашка поиска остаётся таблеткой.
6. Снимки: `pnpm ui:shots --task 0033 --screens storefront-home,storefront-product,storefront-cart,storefront-home-sharp,storefront-product-sharp,storefront-cart-sharp,storefront-home-wide --widths 360,390,768,1280 --theme both --viewport` (для `-sharp`/`-wide` — по одной теме достаточно, но хотя бы одна светлая и одна тёмная в `home`). Сверка по SHA-256 (ниже).

## Критерии приёмки
- [ ] `pnpm check` проходит без ошибок.
- [ ] **Хеши не изменились:** все снимки `storefront-home`, `storefront-product`, `storefront-cart` (360/390/768/1280 × dark/light × обычный и `-vp`) из `shots/0033` побайтово равны `shots/9930` (список пар и результат — в отчёте; отдельно — старые эталоны `shots/0014` для `storefront-home-{390,1280}-dark`: равны). Расхождение в одном-двух файлах длинного прогона перепроверь одиночным запуском (так было с `admin-broadcast` в 0032).
- [ ] На `storefront-*-sharp`: сценарий проверяет числами, что ненулевых радиусов нет, кроме отмеченных `round-ok`; в отчёте — список этих исключений (ожидается: две точки в `StorefrontLayout`, точки галереи, аватар и цифра в профиле, спиннер) и описание того, что ты **увидел** на каждом снимке (плитки категорий, карточки товара, панели «О магазине»/шапка, поиск, нижняя панель, корзина — всё прямоугольное).
- [ ] На `storefront-home-wide` (радиус 28): значения из п. 5, снимок открыт и описан (углы плитки/карточки/панели не «ломаются», нижняя панель не круглая).
- [ ] Защитный тест п. 3 проходит и падает на мутации (SHA-256 до = после); `git grep -nE "rounded-(xl|2xl|3xl|full)" -- src/features/storefront src/features/cart` показывает только строки с `round-ok`.
- [ ] Нижняя панель на 14 px = прежние 22 / 16 px: подтверждено хешем `storefront-*` (в кадре есть панель) **и** замером `getComputedStyle` в сценарии (число в отчёте).
- [ ] `package.json`, `pnpm-lock.yaml`, `supabase/`, `src/features/admin/**`, `src/domain/theme.ts` (`themeToCssVars`), `src/components/ui/*` — не менялись (`git status --short -- <пути>` в отчёте; `src/features/storefront/api.ts` уже изменён задачей 0031 — не трогать).

## Границы
Не менять: `themeToCssVars`, `themeSchema`, `shopSettingsSchema`, `parseShopSettings`, `Shop` и `src/features/storefront/api.ts`, админку (`src/features/admin/**`, в том числе предпросмотр), `components/ui/*`, `package.json`, миграции, `save-bar/*`, шрифты. Цвета, отступы, размеры, тени, анимации витрины — не трогать. Названия тенантов и их товаров в `src/` не писать. Не коммитить, не пушить, на VPS не заходить. В файлах моста не писать значение старого Supabase ref. Временные каталоги снимков (`shots/99xx`) удалять после сверки.

## Проверки, которые нужно выполнить и показать в отчёте
- Узко: `pnpm test scripts/lib/storefront-radius.test.ts src/domain scripts/ui-shots src/features/storefront`; затем **один** `pnpm check`.
- Снимки по п. 1 и п. 6, сверка SHA-256 (скрипт во временном файле вне репозитория или `adhoc-0033-*.ps1`, потом удалить), `_summary.json` (`horizontalScroll`, `consoleErrors`, `unmockedRequests`, `externalRequests`, `smallTargets` — по `storefront-*` без изменений относительно `9930`).
- Мутация защитного теста (п. 3) с SHA-256 до/после; `git status --short`, `git diff --stat`; «Отклонения» и «Где ушло время».

## Дизайн
- Спецификация: `agent-bridge/design/02-presets-and-variants.md` §3 («Общее»: все варианты следуют токену `--radius`; круглыми остаются аватары, индикаторы-точки, маркеры в выборе), `design/00-design-spec.md` §6.1 (сегмент «Прямой/Скруглённый»). Макетов витрины нет — приёмка по снимкам и числам.
- Состояния: обычный/наведение/нажатие/фокус не меняются (фокусное кольцо и `after:rounded-[inherit]` следуют форме элемента); плашки скидки и счётчик корзины при 0 — квадраты; поле поиска при 0 — прямоугольник с иконками на местах.
- Тексты интерфейса не меняются.
- Мобильная версия: 360/390 — основная (Telegram); 768/1280 — для полноты. Нижняя панель и лист выбора вкуса при радиусе 0 — прямые, без «срезанных» теней.
- Доступность: ничего нового; цели нажатия не уменьшаются (радиус не меняет размеры).
- Скриншоты: `agent-bridge/reports/shots/0033/`, каждый PNG ≤ 400 КБ.

## CI-стек и связанные правки
не требуется (миграций, RLS и Edge-функций нет).

## Отчёт
Файл `agent-bridge/reports/0033-storefront-radius-token.a1.md` по `agent-bridge/templates/report.md`. Ожидаемая длительность — 2 часа.
<!-- END -->
