---
task: "0014"
attempt: 1
result: done
created: 2026-12-03
---

# Отчёт по задаче 0014, попытка 1

## Итог одной строкой
Токены админки внесены, единая панель «Сохранить» (провайдер + хук + панель + диалог ухода + Ctrl/Cmd+S + `beforeunload`) работает на «Оформлении» вместо нижней кнопки; `pnpm check` зелёный (929 тестов), 48 снимков состояний панели × 4 ширины в `agent-bridge/reports/shots/0014/`.

## Что сделано
- **Токены** (`src/styles/index.css`, только блок `.admin-theme`, `@theme inline`, одно правило `html:has(body.admin-theme)`): `--input: #6b6e78`, `--warning`, `--warning-foreground`, `--destructive-text`, `--tile-highlight`, `--tile-sheen`, `--admin-header-h/-savebar-h/-sidebar-w/-sidebar-w-collapsed/-bottomnav-h`; в `@theme inline` — `--color-warning`, `--color-warning-foreground`, `--color-destructive-text`; `scroll-padding-top: calc(var(--admin-savebar-h, 3rem) + 1rem)` на `<html>` админки. `:root` и `.storefront-scene` не тронуты.
- **Механизм** `src/features/admin/save-bar/`:
  - `save-bar-context.ts` — типы, два контекста (стабильный API и то, что рисует панель), `useSaveBar({ dirty, onSave, onReset?, saveLabel?, hint?, disabled? })`, `deriveStatus`. Колбэки лежат в ref, в панель уходят только примитивы: новая функция `onSave` на каждом рендере страницы не перерисовывает панель (тест с `Profiler`: 5 перерисовок страницы → 0 коммитов панели).
  - `SaveBarProvider.tsx` — сам ведёт фазу `idle → saving → saved (3 с) → idle | error`, текст ошибки — `error.message` (не `Error` → «Неизвестная ошибка»), Ctrl/Cmd+S (по `code === 'KeyS'`, работает и на русской раскладке), `beforeunload` только при `dirty`, снятие регистрации при размонтировании страницы. После неудачного сохранения фокус сам идёт на первое поле `aria-invalid="true"`.
  - `SaveBar.tsx` — панель: `sticky`, `top: env(safe-area-inset-top, 0px)`, `z-30`, непрозрачный фон, высота `var(--admin-savebar-h)`; подпись `role="status"` (`aria-live="polite"`), при ошибке отдельный `role="alert"`, `aria-busy` при сохранении; кнопки фиксированной ширины (104 px на телефоне, 128 px от 640 px), подпись `truncate` + `title`, подсказка (`hint`) второй строкой от 768 px и в `title`.
  - `NavigationGuard.tsx` + `UnsavedChangesDialog.tsx` — `useBlocker` (блокирует только смену пути, `?status=…` не блокируется), диалог «Сохранить изменения?» / «На странице есть несохранённые изменения.» / «Сохранить» · «Не сохранять» · «Остаться»; Esc и подложка = «Остаться»; «Сохранить» уходит только после успеха, при ошибке остаёмся.
  - `focus-first-invalid.ts` («К ошибке» ищет поле только внутри `data-save-scope`).
- **Оболочка** `AdminShopLayout.tsx`: `SaveBarProvider` вокруг содержимого, `<SaveBar />` между вкладками и `<Outlet />`, `Outlet` в `<div data-save-scope>`. Вкладки и логика не менялись (большой дифф — из-за отступа вложенного JSX).
- **«Оформление»** (`SettingsPage.tsx`, новый `settings-form.ts`): нижняя кнопка и `data-testid="settings-save"` удалены; `useSaveBar`; `dirty` считается от **текущей** строки магазина (`settingsFormFromShop(shop)` против формы, сравнение с сортировкой ключей); после успеха форма заново берётся из сохранённой строки (обрезанное название, «канонический» `https://t.me/…`), страница снова «чистая»; `onReset` возвращает к сохранённому; `saveLabel` «Сохранить», `hint` по режиму магазина (`mode === 'live'` → «Изменения сразу видны покупателям», иначе «Витрина в режиме предпросмотра: покупатели изменений не видят»). Все проверки и тексты ошибок прежние; тосты успеха/ошибки убраны; подпись «Загружается сразу» у логотипа и обложки; `aria-invalid` у названия (пустое, плюс подпись «Название обязательно») и у hex-полей с неверным форматом.
- **Харнесс** (`scripts/ui-shots/`): `PATCH` по таблице с `write` (`apply` — строка меняется только в памяти и возвращается как у PostgREST, `fail` — 500 «Сервер не отвечает», `hold` — ответ держится до конца снимка); запись в таблицы без `write` и любые POST/DELETE по-прежнему «не подменено»; сценарии `admin-settings-dirty`, `-saving`, `-saved`, `-error`, `-tab`; у экрана новые поля `mock`, `keepScroll`, `stretchTimeoutsMs` (таймер 3 с растягивается до часа, чтобы «Сохранено» дожило до снимка), `expectedConsoleErrors` (500 подменённого сервера в сценарии ошибки не считается ошибкой консоли).

## Изменённые файлы
- `src/styles/index.css` — токены и `scroll-padding` (см. выше; `git diff --numstat`: +24/−1, только разрешённые блоки).
- `src/features/admin/save-bar/` (новые): `save-bar-context.ts`, `SaveBarProvider.tsx`, `SaveBar.tsx`, `NavigationGuard.tsx`, `UnsavedChangesDialog.tsx`, `focus-first-invalid.ts`, `index.ts`, `save-bar.test.tsx`.
- `src/features/admin/AdminShopLayout.tsx` — провайдер, панель, область `data-save-scope`.
- `src/features/admin/pages/SettingsPage.tsx` — панель вместо кнопки, `aria-invalid`, «Загружается сразу».
- `src/features/admin/settings-form.ts`, `settings-form.test.ts`, `pages/SettingsPage.test.tsx` — новые.
- `scripts/ui-shots/postgrest.ts`, `fixtures.ts`, `screens.ts`, `run.ts` + тесты `postgrest.test.ts`, `mock.test.ts` (`mock.ts` не менялся: `hold` проходит через него вместе с остальным ответом).
- `agent-bridge/reports/shots/0014/` (64 файла + `_summary.json`), `agent-bridge/PROGRESS.md`.

## Проверки (только реально выполненные)
| Команда | Результат |
| --- | --- |
| `pnpm test src/features/admin/save-bar` | 1 файл, 40 тестов прошли (повторно после правки высоты кнопок — 40 прошли) |
| `pnpm test src/features/admin/pages/SettingsPage.test.tsx src/features/admin/settings-form.test.ts` | 2 файла, 37 тестов прошли (18 + 19) |
| `pnpm test scripts/ui-shots/` | 4 файла, 70 тестов прошли (было 61) |
| `pnpm check` (`lint && typecheck && test && check:tenant-names`) | lint: 0 ошибок, 1 прежнее предупреждение (React Compiler в `ProductEditPage.tsx`, файл не менялся); typecheck без ошибок; **929 тестов прошли** (было 843: +86); `src/ не содержит названий tenants (26 строк … в 123 файлах)` |
| Мутация: убрал `applyForm(settingsFormFromShop(stored))` из `SettingsPage` | 2 теста упали (обрезка названия, «@канал» → `https://t.me/…`), файл восстановлен, тесты снова зелёные |
| Мутация: `scroll-padding-top: 0` в `index.css` и `pnpm ui:shots --task 9999 --screens admin-settings-tab --widths 390` | сценарий упал: «поле «Телефон» перекрыто панелью сохранения: верх поля 8 px выше низа панели 48 px»; CSS восстановлен (`findstr` по файлу подтвердил), каталог `shots/9999` удалён |
| `pnpm ui:shots --task 0014 --screens admin-settings,admin-settings-dirty,admin-settings-saving,admin-settings-saved,admin-settings-error,admin-settings-tab --widths 360,390,768,1280 --viewport` | 48 снимков (по 8 на экран: 4 ширины × полный и `-vp`), все без замечаний; неподменённых 0, внешних 0, `console.error` 0 (в `error` ожидаемый 500 отфильтрован), ошибок страницы 0; код выхода 0 |
| Дополнительно `pnpm ui:shots --task 0014 --screens admin-products,admin-product-edit,admin-orders,admin-categories,storefront-home,storefront-cart --widths 390,1280` | 16 снимков: влияние `--input` на другие экраны и сверка витрины |
| Сверка `Get-FileHash` витрины `0014` ↔ `0013` | 8 из 8 файлов `storefront-{home,cart}-{390,1280}-dark[-vp].png` **побайтово совпали** с базой: витрина не изменилась |
| `_summary.json` (`node`, 64 записи) | максимум 346 КБ; без замечаний 63, с замечанием 1 (`admin-categories-390`: горизонтальная прокрутка 483 px — прежний дефект, не мой); у экранов `admin-settings*` ширины ≤ 1023: **ни одной кнопки панели меньше 44×44** (до правки на 768 px было 36 px, исправлено) |
| `git diff -- src/styles/index.css` | только блок `.admin-theme`, `@theme inline` и правило `html:has(body.admin-theme)` |
| `findstr /s /i /c:"опубликовать изменения" src\*.ts src\*.tsx` | пусто |
| Расчёт контраста (`contrastRatio` из `src/domain/theme.ts`, через `tsx`) | `--input` было `#3a3b43`: 1,59:1 к `--card` и 1,71:1 к `--background`; **стало `#6b6e78`: 3,49:1 к `--card`, 3,74:1 к `--background`**. Заодно: `--warning` на `--card` 10,63:1, `--warning-foreground` на `--warning` 10,95:1, `--destructive-text` на `--background` 6,88:1 |

## Критерии приёмки
- [x] `pnpm check` без ошибок — строка таблицы.
- [x] `--input` = `#6b6e78`, контраст ≥ 3:1 к `--card` и `--background` (3,49 и 3,74), токены из п. 1 добавлены, значения витрины не менялись (8/8 снимков витрины совпали побайтово, `git diff` только в разрешённых блоках).
- [x] На «Оформлении» нет нижней кнопки; панель вверху показывает 5 состояний дословно (`clean`, `dirty`, `saving`, `saved`, `error` — тесты и снимки); «опубликовать изменения» в `src` не осталось.
- [x] Ctrl/Cmd+S сохраняет; переход на другую вкладку при несохранённых изменениях открывает диалог с тремя кнопками; «Остаться» остаётся, «Не сохранять» уходит (без `onReset` и без запроса), «Сохранить» сохраняет и уходит, при ошибке остаётся — всё покрыто тестами (`save-bar.test.tsx`, `SettingsPage.test.tsx`).
- [x] Скриншоты в `agent-bridge/reports/shots/0014/` (4 ширины × `clean`, `dirty`, `saving`, `saved`, `error`, плюс сценарий Tab). Я открыл и посмотрел: `dirty-390-vp`, `dirty-1280-vp`, `error-390-vp`, `error-768-vp`, `error-1280-vp` (до правки высоты), `saving-360-vp`, `saving-1280-vp`, `saved-360-vp`, `saved-768-vp`, `admin-settings-360-vp` (clean), `tab-390-vp`, `tab-1280-vp`. Панель при Tab не перекрывает поле (число проверяется в сценарии, см. мутацию выше), подпись и кнопки не прыгают (кнопки фиксированной ширины, «Сохранить» всегда у правого края), на 360/390 нет горизонтальной прокрутки (`scrollWidth = innerWidth` во всех снимках `admin-settings*`), цели ≥ 44×44 у кнопок панели на 360–1023 px.
- [x] Страницы без формы (`orders`, обзор) панели не имеют: тест «Не сохранять уходит … на странице без формы панели нет»; `AdminShopLayout.test.tsx` зелёный без правок.

## Скриншоты
Каталог `agent-bridge/reports/shots/0014/`; имена `экран-ширина[-vp].png`, ширины 360/390/768/1280, `-vp` — видимая область (залипающая панель).

| Файлы | Состояние | Что видно |
| --- | --- | --- |
| `admin-settings-{360,390,768,1280}[-vp].png` | clean | «Все изменения сохранены», «Сохранить» неактивна, отмены нет |
| `admin-settings-dirty-…` | dirty | название изменено: янтарная точка, «Есть несохранённые изменения» (на телефоне «Есть изменения»), «Отменить» (иконка 44×44 / текст), «Сохранить»; от 768 px подсказка второй строкой |
| `admin-settings-saving-…` | saving | ответ на «Сохранить» задержан: «Сохраняем…», спиннер, обе кнопки неактивны (на телефоне в кнопке только спиннер) |
| `admin-settings-saved-…` | saved | «Сохранено» с зелёной галочкой; в шапке уже новое название магазина |
| `admin-settings-error-…` | error | «Не сохранилось: Сервер не отвечает» красным (на телефоне «Не сохранилось»), «К ошибке» (от 640 px), «Отменить», «Повторить» |
| `admin-settings-tab-…` | Tab | страница прокручена, поле «Телефон» получило фокус клавишей Shift+Tab и стоит ниже залипающей панели (смотреть `-vp`) |
| `admin-{products,product-edit,orders,categories}-{390,1280}.png` | справка | как выглядят поля, переключатели и кнопки с новым `--input` на других экранах |
| `storefront-{home,cart}-{390,1280}-dark[-vp].png` | справка | байт-в-байт как в `0013` |

## Где ушло время
По времени файлов и вывода команд (часы машины): чтение задачи и спецификации ≈ 10 мин (00:03–00:13); код токенов, механизма и `SettingsPage` ≈ 10 мин; тесты панели, страницы и формы — запуск 00:16–00:25 (всё с первого прогона; затем мутационная проверка); расширение харнесса и сценарии ≈ 5 мин; три прогона `ui:shots` по 1–2 мин (00:30–00:37), в том числе правки полей панели и высоты кнопок после просмотра снимков; `pnpm check` ≈ 2 мин.

## Не проверено и ограничения
- Озвучивание скринридером (`role="status"` / `role="alert"`, `aria-live`) проверено только по DOM и тестам, не живым скринридером.
- `beforeunload` проверен событием `window.dispatchEvent(new Event('beforeunload'))` (`defaultPrevented`), системного окна браузера я не видел. Ctrl/Cmd+S проверен `fireEvent.keyDown`, не настоящей клавишей в браузере.
- `env(safe-area-inset-top)` в Chromium харнесса равен 0: поведение на iPhone с вырезом и с экранной клавиатурой не проверено.
- Telegram WebView не запускался.
- Адаптивность подписей сделана только CSS (оба текста в DOM, лишний `display:none`): тесты проверяют классы (`sm:hidden`, `hidden sm:inline`), а не видимость, поэтому реальную смену подписи на 639/640 px подтверждают только снимки 360/390 и 768.
- `pnpm check:edge-functions` и `check:migration-integrity` не запускались: ни Edge-функции, ни миграции задачей не затронуты.
- `admin-categories-390`/`-360`: горизонтальная прокрутка 483 px — прежний дефект (см. отчёт 0013), в эту задачу не входил.

## Отклонения от задачи и принятые решения
- **«К ошибке» только от 640 px.** На 360 px в строке нет места (подпись + иконка 44 + «Повторить» 104). Взамен после неудачного сохранения фокус сам уходит на первое поле с `aria-invalid` (спецификация §5.3). Кнопка показывается в состоянии `error` всегда; если невалидных полей нет (ошибка сервера), она фокусирует сообщение об ошибке.
- **Высота кнопок панели и диалога 44 px до 1023 px, 36 px от 1024 px** (`h-11 lg:h-9`): задача давала размеры только для телефона, но спецификация §2.4 требует ≥ 44 px на ≤ 768; на планшете было 36 px, найдено по `_summary.json` и исправлено.
- **Панель не выходит за поля страницы** (без `-mx-4`): граница панели совпадает по ширине с линией вкладок; внутренние отступы — как у страницы.
- **Подсказка (`hint`)** занимает вторую строку от 768 px всегда (в любом состоянии), чтобы подпись не прыгала по вертикали при смене состояния.
- **`NavigationGuard`** рисуется только пока страница зарегистрирована и только внутри data-роутера (`UNSAFE_DataRouterContext`): `useBlocker` под обычным `MemoryRouter` бросает исключение, а `AdminShopLayout.test.tsx` (на `MemoryRouter`, без правок) должен остаться зелёным. Под `MemoryRouter` у зарегистрированной страницы нет блокировки переходов (остаются `beforeunload` и Ctrl+S); в приложении (`createBrowserRouter`) блокировка работает, тесты на `createMemoryRouter`. `UNSAFE_`-префикс — публичный экспорт `react-router`.
- **После успешного сохранения форма заново берётся из сохранённой строки** (раньше обновлялся только `info`): иначе обрезанное при сохранении название оставляло страницу «грязной».
- **Тесты харнесса:** в `mock.test.ts` случай «PATCH магазина = не подменено» заменён на PATCH категорий и POST/DELETE магазина (PATCH магазина теперь подменён по этой задаче); в `postgrest.test.ts` уточнён текст ожидаемой ошибки для записи в таблицу без `write`. Проверка не ослаблена: запись в неописанные таблицы по-прежнему ошибка «не подменено».
- **`--input` и заливка полей.** Поля, `Select`, `Textarea`, outline-кнопки и вкладки используют `dark:bg-input/30`, переключатель в выключенном состоянии — `bg-input/80`: с новым значением заливка стала светлее. Измерено по снимкам: поле было `#222227`, стало `#303137`; контраст текста `#ececef` на ней 10,99:1, плейсхолдера `#a1a1ab` 5,06:1 (было 6,18:1). Визуально всё читаемо, выключенный переключатель — светло-серый трек с белым бегунком (`admin-categories-1280`). Компоненты `components/ui/*` не менял (они общие с витриной); если заливка кажется тяжёлой — это решение для спецификации (например, отдельный токен заливки поля).
- Граница поля против собственной заливки даёт 2,55:1: критерий WCAG 1.4.11 относится к границе против окружающей поверхности (3,49:1 к карточке), его я и привёл.

## Вопросы и блокеры к владельцу или управляющему
- Нет.

## Состояние рабочего дерева
`git status --short` (мои изменения; остальное — файлы управляющего и прежние):
```
 M package.json
 M src/features/admin/AdminShopLayout.tsx
 M src/features/admin/pages/SettingsPage.tsx
 M src/styles/index.css
?? scripts/ui-shots/
?? src/features/admin/pages/SettingsPage.test.tsx
?? src/features/admin/save-bar/
?? src/features/admin/settings-form.test.ts
?? src/features/admin/settings-form.ts
?? agent-bridge/reports/shots/
?? agent-bridge/PROGRESS.md
```
`package.json` — единственная строка `ui:shots` из задачи 0013, в 0014 не менялся; `pnpm-lock.yaml` не менялся. Ничего не закоммичено и не отправлено.

## Предложение следующего шага
(решает управляющий) Перенести новые поля реестра харнесса (`mock`, `keepScroll`, `stretchTimeoutsMs`, `expectedConsoleErrors`) и приём «число вместо взгляда» (сценарий `admin-settings-tab`) в `PLAYBOOK.md` §8; затем подключить панель к остальным страницам по инвентаризации §5.4 (карточка товара, уведомления, бот, рассылка с `saveLabel="Отправить"`) и решить, нужен ли отдельный токен заливки поля вместо `bg-input/30`.
<!-- END -->
