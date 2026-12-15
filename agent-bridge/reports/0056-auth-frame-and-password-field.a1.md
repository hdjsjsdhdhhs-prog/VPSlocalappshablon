---
task: "0056"
attempt: 1
result: done
created: 2026-12-11
---

# Отчёт по задаче 0056, попытка 1

## Итог одной строкой
Вход, второй фактор и установка пароля собраны в `AuthFrame` с `PasswordField` (глаз «Показывать символы» внутри поля, поля и кнопки 44, шрифт 16, `h1`, на коротком окне карточка у верха), «Скопировать ключ» для MFA; 33 характеризующих теста написаны до переделки на старом коде и прошли после неё без единой правки; `pnpm check` зелёный (2752 теста); одно отклонение от текста задачи (`testId` стоит на колонке, а не на карточке — причина ниже).

## Что сделано
- **Шаг 1 (код страниц не тронут).** Экраны харнесса `scripts/ui-shots/auth-screens.ts` (14 экранов) и база «до» на старом коде: `agent-bridge/reports/shots/9956/` (50 снимков). Для них харнесс получил подмену Supabase Auth: вход (`/auth/v1/token`, 400 `invalid_credentials`), настройка фактора (`POST /auth/v1/factors`: маленький svg-QR без символа `#`, вымышленный ключ), `challenge` и `verify` (200 / 400), а у пользователя и сессии — список подтверждённых факторов (`session.ts`, `mock.ts`, `fixtures.ts` — `AuthScenario`, `run.ts` — одна строка).
- **Шаг 2.** `LoginPage.test.tsx` (9), `MfaPage.test.tsx` (14), `SetPasswordPage.test.tsx` (10) — **33 характеризующих теста, на старом коде зелёные** (`pnpm test …`: 3 файла, 33 теста).
- **Шаг 3.** `AuthFrame.tsx`, `PasswordField.tsx`; `LoginPage`, `MfaPage`, `SetPasswordPage` переделаны на них; в `CopyLinkButton.tsx` добавлен `export` у `copyText`. Логика, тексты ошибок и `data-testid` прежние.
  - Вход: поле e-mail `h-11`, 16 px, `inputMode="email"`, `autoCapitalize="none"`, `autoCorrect="off"`, `spellCheck={false}`; «Войти» `h-11 w-full`; автофокуса нет.
  - MFA: поле кода `h-12 text-center text-2xl tabular-nums tracking-[0.4em]`, `inputMode="numeric"`, `one-time-code`, `maxLength=6`; ключ `mfa-secret` в рамке `rounded-lg border bg-muted/40 p-3`, `select-all`, под ним «Скопировать ключ» (44, на всю ширину; тосты «Ключ скопирован» / «Не удалось скопировать. Выделите ключ вручную.»; значение ключа нигде, кроме самого блока); все кнопки `h-11 w-full`, QR как был.
  - Установка пароля: обе ветки в `AuthFrame`; два `PasswordField`, **одна** кнопка у первого, видимость второго — проп от первого, `aria-controls="new-password repeat-password"`.
- **Шаг 4.** Новые тесты: `PasswordField.test.tsx` (11), `AuthFrame.test.tsx` (6), `LoginPage.fields.test.tsx` (8), `SetPasswordPage.fields.test.tsx` (6), `MfaPage.copy.test.tsx` (5), плюс 1 тест в `scripts/ui-shots/mock.test.ts` на новые ответы Auth. Характеризующие файлы не правились.
- **Шаг 5.** `checkAuthFrame` в `auth-screens.ts` (запускается после подготовки каждого экрана; на коротких — после смены окна на 360×480) и снимки «после» `shots/0056/` (50 файлов).

## Изменённые файлы
- `src/features/admin/components/AuthFrame.tsx`, `PasswordField.tsx` (новые) и их тесты.
- `src/features/admin/pages/LoginPage.tsx`, `MfaPage.tsx`, `SetPasswordPage.tsx` — рамка, поля, кнопки (разметка и классы; логика не менялась, см. `git diff` ниже).
- `src/features/admin/components/CopyLinkButton.tsx` — `export` у `copyText` (в `git diff` этого файла есть ещё `touch`/`max-lg:h-11` — это правка прошлой задачи, не этой).
- Тесты: `LoginPage.test.tsx`, `MfaPage.test.tsx`, `SetPasswordPage.test.tsx` (характеризующие), `LoginPage.fields.test.tsx`, `SetPasswordPage.fields.test.tsx`, `MfaPage.copy.test.tsx`, `PasswordField.test.tsx`, `AuthFrame.test.tsx`.
- Харнесс: `scripts/ui-shots/auth-screens.ts` (новый), `fixtures.ts` (`AuthScenario`, `auth` в `Fixtures`/`FixtureOptions`, `TEST_TOTP_SECRET`), `mock.ts` (`handleFakeAuth`), `session.ts` (факторы пользователя), `run.ts` (факторы в сессию), `screens.ts` (регистрация), `mock.test.ts` (см. «Отклонения»).
- `e2e/` не менялся (см. проверку селекторов).

## Проверки (только реально выполненные)
| Команда | Результат |
| --- | --- |
| `pnpm test src/features/admin/pages/LoginPage.test.tsx src/features/admin/pages/MfaPage.test.tsx src/features/admin/pages/SetPasswordPage.test.tsx` **на старом коде** (конец шага 2) | 3 файла, **33 теста прошли**; SHA-256 (первые 16 знаков) файлов: `52CA6C776A4BA02C` Login, `33A0394181A4ADB8` Mfa, `93AD16BBE10D3AAA` SetPassword |
| то же **после переделки** | 3 файла, 33 теста прошли; **SHA-256 тех же файлов совпали** (те же три значения) — файлы не менялись |
| `pnpm test` новых файлов (`PasswordField`, `AuthFrame`, `*.fields`, `MfaPage.copy`) | один падал (мой тест порядка Tab: `el.id ?? …` вместо `||`), исправлен тест (не код), затем 5 файлов, 36 тестов прошли |
| `pnpm check` (lint → typecheck → test → check:tenant-names) | lint: 0 ошибок, **1 предупреждение** (см. «Не проверено и ограничения»); `tsc` без ошибок; 162 файла, **2752** теста прошли (было 2682: +33 характеризующих, +36 новых, +1 в `mock.test.ts`); `check:tenant-names` ✔ (229 файлов). В первом прогоне три теста упали (разбор ниже), второй прогон зелёный |
| первый `pnpm check`: упали 3 теста | `scripts/lib/ci-stack.test.ts` — таймаут 5 с (нагрузка при полном прогоне; отдельно вместе с `mock.test.ts` — 95 тестов прошли, в финальном `pnpm check` прошёл); `mock.test.ts` — два теста реестра экранов: новые экраны входа без сессии и «короткие» окна 360 (см. «Отклонения») |
| `findstr /s /n` по `e2e\*.ts` на `getByLabel(`, `getByTestId('mfa-`, `getByTestId('set-password`, `name: 'Войти'` | см. таблицу селекторов ниже |
| `pnpm ui:shots --task 0056 --screens …` (14 экранов × 360/390/768/1280, три «коротких» только 360) | 50 снимков, без замечаний; `smallTargets` 0 у **всех** 50; `scrollWidth` = ширине окна у всех (`horizontalScroll` 0); `consoleErrors` 0 (400-е экранов ошибок ожидаемы, `expectedConsoleErrors`), `pageErrors` 0, `unmockedRequests` 0, `externalRequests` 0; максимум 45 КБ |
| база «до»: `pnpm ui:shots --task 9956 --screens …` на старом коде | 50 снимков, без замечаний; у экранов < 1280 `smallTargets` 3 (поля и кнопка) или 1–2 у MFA/«Ссылка недействительна» — ожидаемо (в базе QR-экран переснят после исправления svg-QR в подмене: первый вариант с `#` ломал data-адрес) |
| SHA-256 `src/features/storefront/**` + `src/features/cart/**` (95 файлов) до (`C:\Temp\sha-before-0056.txt`) и после | списки **идентичны** |
| mtime файлов новее базы в `supabase/`, `infra/`, `src/domain/`, `src/styles/`, `src/components/ui/`, `src/features/admin/shell/`, `src/app/` | таких файлов нет; `auth.ts`, `mfa.ts`, `AdminRoutes.tsx` — даты старые (10.12, 16.11, 03.12) |
| `findstr /n /r "#[0-9a-fA-F]{3}" "rounded-\["` по `AuthFrame.tsx`, `PasswordField.tsx`, трём страницам | совпадений нет (код выхода 1) |
| `git diff --ignore-space-at-eol -U0` трёх страниц, строки `-` | только разметка/классы/обёртки: `Card*`, `main`, `<Label>/<Input>` полей пароля, `className="w-full"` → `"h-11 w-full"`, перенос блоков с новым отступом; из логики и текстов интерфейса нет ни одной удалённой строки с изменением (все `-` строки с `signIn`, `updateUser`, `replaceState`, `toast.success`, текстами ошибок и `data-testid` вернулись в `+` с тем же текстом и новым отступом) |
| `git diff -U0` `CopyLinkButton.tsx`, строка моей правки | `-async function copyText` / `+export async function copyText` |

### Мутации (временная правка → `pnpm test <файлы>` → восстановление; скрипт удалён)
| № | Правка | Результат |
| --- | --- | --- |
| а | имя кнопки «Показывать пароль» (со словом «парол») | `PasswordField.test.tsx` + `LoginPage.fields.test.tsx`: 10 из 19 упали, в т. ч. «a lookup by label finds one element» |
| б | убран `type="button"` | `PasswordField.test.tsx`: 1 из 11 упал («pressing it does not submit the form») |
| в | убран `aria-pressed` | 3 упали (переключатель, пара полей, «ровно одна кнопка…») |
| г | у второго поля «Установите пароль» снова своя кнопка (убран `showToggle={false}`) | `SetPasswordPage.fields.test.tsx`: 3 из 6 упали («exactly one button…», `aria-controls`, порядок Tab) |
| д | убран `inputMode="numeric"` у поля кода | 2 упали: новый («the code field is numeric») и характеризующий в `MfaPage.test.tsx` |
| е | значение ключа в `aria-label` кнопки «Скопировать ключ» | `MfaPage.copy.test.tsx`: 4 из 5 упали, в т. ч. «the value of the key is in no label of the page…» |
После мутаций файлы восстановлены, финальный `pnpm check` (2752) прошёл на восстановленном дереве.

### Селекторы e2e (урок 0055): по разметке и тестам каждый даёт один элемент
| Селектор в `e2e/` | Что даёт на новой разметке |
| --- | --- |
| `getByLabel('Email')`, `getByLabel('Пароль')`, `getByRole('button', { name: 'Войти' })` (11 спеков: `admin-product-create`, `broadcast`, `catalog-delete`, `demo-delete`, `demo-lifecycle`, `discount`, `handover-reservation`, `order-flow`, `owner-branding`, `platform-admin`, `shop-delete`, `telegram-channel`) | подпись «Пароль» связана только с полем; имя кнопки-глаза «Показывать символы» не содержит «парол» (тест `queryAllByLabelText(/парол/i)` на странице входа: 1 элемент) |
| `getByLabel('Новый пароль')`, `getByLabel('Повторите пароль')` (`demo-lifecycle.spec.ts:252–256`) | по одному элементу (тест `SetPasswordPage.fields.test.tsx`) |
| `getByTestId('set-password')` + `toContainText(clientEmail)` (`demo-lifecycle.spec.ts:249–250`) | e-mail лежит в описании над карточкой; `testId` стоит на колонке (заголовок + описание + карточка), поэтому `toContainText` проходит (на карточке-только он упал бы — причина отклонения) |
| `mfa-page`, `mfa-enroll`, `mfa-enrollment`, `mfa-secret` (`textContent().trim()` = ключ), `mfa-code`, `mfa-submit`, `mfa-error`, `mfa-recovery` (`platform-admin.spec.ts`, `shops.ts`) | на месте; `mfa-secret` содержит только ключ (кнопка копирования — отдельный элемент) |
| `set-password-submit`, `set-password-invalid`, `mfa-status`, `mfa-add-backup`, `mfa-continue` | на месте |
`e2e/` правок не потребовал; спеки **не запускались** (нужны Docker и локальный Supabase).

## Критерии приёмки
- [x] `pnpm check` зелёный (2752), `check:tenant-names` ✔; число тестов выросло на 70 — таблица, строка `pnpm check`.
- [x] Характеризующие тесты написаны до переделки, 33 штуки, прошли на старом коде и после без правок — совпадение SHA-256 (таблица, две строки).
- [x] Все `data-testid` и имена из списка e2e на месте; `queryAllByLabelText(/парол/i)` на странице входа даёт одно поле; на странице установки — по одному элементу на «Новый пароль» и «Повторите пароль» (тесты `LoginPage.fields`, `SetPasswordPage.fields`).
- [x] Новые тексты — только четыре: «Показывать символы», «Скопировать ключ», «Ключ скопирован», «Не удалось скопировать. Выделите ключ вручную.»; `git diff` страниц — разметка и классы.
- [x] Снимки 360/390/768/1280 открыты и описаны (ниже); поля и кнопки 44, шрифт полей ≥ 16 (`checkAuthFrame`), глаз внутри поля, карточка ≤ 24 rem, нет горизонтальной прокрутки; 360×480: «Войти» и «Сохранить и войти» целиком в окне (`checkAuthFrame --short` прошёл, `admin-login-short-360-vp.png`, `admin-set-password-short-360-vp.png`).
- [x] `admin-login-390.png` согласуется с макетом `login-390.png`: плашка иконки, заголовок рядом, описание под ним, карточка с полями, глаз в поле пароля, карточка у верха.
- [x] Нет `#hex`, `rounded-[…]`, эмодзи, «eyebrow»; цвета и радиусы — токены (строка `findstr`). Запись `tracking-[0.4em]` — длина трекинга поля кода из спецификации, не радиус и не цвет.
- [x] SHA-256 `storefront/**` + `cart/**` равны; в запретных каталогах изменённых файлов нет; в `CopyLinkButton.tsx` моя правка — только `export`.

## Скриншоты
Папка `agent-bridge/reports/shots/0056/` (50 файлов, ≤ 45 КБ); база «до» — `agent-bridge/reports/shots/9956/` (50 файлов). Имена `экран-ширина.png`; «короткие» — `…-360-vp.png` (только видимая область 360×480). Экраны: `admin-login`, `-invalid`, `-error`, `-shown`, `-short`; `admin-set-password`, `-error`, `-invalid`, `-short`; `admin-mfa-enroll`, `-enroll-qr`, `-code`, `-code-error`, `-aal2`. Глазами открыты: `admin-login-390` (до и после), `admin-login-shown-390`, `admin-login-short-360-vp`, `admin-mfa-enroll-qr-360`, `admin-set-password-error-390`, `admin-mfa-code-error-1280`, а также `admin-mfa-enroll-qr-390` в базе «до»; остальные проверены числами (`checkAuthFrame`, `_summary.json`), не открывались.
| Файл | Что видно |
| --- | --- |
| `admin-login-390.png` | плашка с иконкой магазина 44×44 слева от `h1` «Вход для владельцев», описание под ними, карточка у верха с полями 44 высотой, в поле пароля справа иконка-глаз, «Войти» на всю ширину |
| `admin-login-shown-390.png` | пароль виден (`test-password`), иконка-глаз перечёркнута (`aria-pressed=true`), текст не наезжает на кнопку (`pr-12`) |
| `admin-login-short-360-vp.png` | окно 360×480: плашка, заголовок, оба поля и «Войти» целиком, карточка прижата к верху |
| `admin-set-password-error-390.png` | два поля пароля, глаз только у первого, Alert «Пароли не совпадают.» над кнопкой |
| `admin-mfa-enroll-qr-360.png` | QR на белой подложке, ключ в рамке, «Скопировать ключ» на всю ширину, поле кода 48 высотой, «Подтвердить и включить», примечание про сброс фактора, «Выйти» |
| `admin-mfa-code-error-1280.png` | колонка 24 rem по центру окна (окно ≥ 640×640), Alert «Код не подошёл или устарел…» под полем кода |
**Что изменилось по сравнению с «до» (по снимкам и `_summary.json`):** до — карточка по центру экрана без заголовка `h1`, поля и кнопки 36 px (`smallTargets` 3 на экранах < 1280), пароль нельзя показать, на коротком окне карточка по центру; после — плашка иконки и `h1` над карточкой, поля и кнопки 44 px, глаз внутри поля, карточка у верха при ширине < 640 или высоте < 640 (по центру — только в окне ≥ 640×640), `smallTargets` 0 на всех 50 снимках.

## Где ушло время
Чтение задачи и кода ≈ 10 мин; харнесс (подмена Auth, 14 экранов, база «до» с двумя пересъёмками QR) ≈ 35 мин; характеризующие тесты ≈ 15 мин; компоненты и страницы ≈ 15 мин; новые тесты и правка отклонения `testId` ≈ 15 мин; снимки «после» (две пробы: падение `__name` в `page.evaluate` — именованные функции внутри, исправлено) ≈ 15 мин; мутации ≈ 5 мин; два `pnpm check` по ≈ 5 мин каждый; отчёт ≈ 10 мин.

## Не проверено и ограничения
- **e2e-спеки не запускались** (Docker и локальный Supabase запрещены этой задачей); селекторы проверены по разметке и компонентным тестам.
- **Предупреждение lint** `react-refresh/only-export-components` в `CopyLinkButton.tsx` (строка 7): файл теперь экспортирует и компонент, и `copyText`. Задача допускала в этом файле только `export` — я больше ничего там не менял. Ошибок нет (`pnpm check` зелёный). Варианты: строка `// eslint-disable-next-line react-refresh/only-export-components` перед функцией, либо вынести `copyText` в отдельный файл — решает управляющий.
- Реальные устройства, iOS Safari, настоящая экранная клавиатура не проверялись: окно 360×480 в Chromium имитирует клавиатуру. Подмена Auth — свои ответы харнесса: настоящий формат ответов GoTrue проверен только тем, что `supabase-js` на них отработал в снимках и в экранах ошибок.
- `findstr` по e2e не может доказать «один элемент» сам по себе: доказательство — компонентные тесты на подписи и роли (таблица селекторов).
- Не открывал глазами 44 из 50 снимков «после» (список открытых выше).

## Отклонения от задачи и принятые решения
1. **`testId` стоит на колонке (заголовок + описание + карточка), а не на самой карточке.** Причины: (а) e2e `demo-lifecycle.spec.ts:250` проверяет `getByTestId('set-password')` → `toContainText(clientEmail)`, а e-mail лежит в описании, которое по макету над карточкой; с `testId` на карточке спека упала бы; (б) характеризующие тесты (`mfa-page`, `set-password`, `set-password-invalid`) проверяют заголовок и описание внутри этого элемента — и по условию задачи они не правятся. Тест `AuthFrame.test.tsx` фиксирует именно это.
2. **`scripts/ui-shots/mock.test.ts`: два существующих теста реестра экранов обновлены, третий добавлен** (харнесс-тесты, не код приложения; правило не ослаблено, список имён расширен): (а) «остальные экраны снимаются на всех ширинах» — исключения расширены двумя «короткими» (`admin-login-short`, `admin-set-password-short`) с проверкой, что у них `minWidth = maxWidth = 360` и `vpOnly`; (б) «вход снимается без сессии» — вместо одного `admin-login` перечислены без сессии `admin-login`, `-invalid`, `-error`, `-shown`, `-short`, `admin-set-password-invalid`; остальные админ-экраны по-прежнему обязаны быть с сессией; (в) новый тест на ответы Auth (вход, `verify`, `challenge`, фактор в пользователе, QR без `#`).
3. Бейдж иконки по умолчанию — `StorefrontIcon` у входа и установки пароля, `ShieldCheckIcon` у MFA (как в задаче); у «Ссылка недействительна» иконка та же, что у остальных (в спецификации другой не названо).
4. Алерты ошибок установки пароля остаются над кнопкой (как до переделки), а не под полем: в задаче сказано «логика без изменений», у `PasswordField` ошибка поля поддерживается (`error`), используется на входе.
5. `PasswordField` принимает `controls` (необязательный список id для `aria-controls`): без него у первой кнопки пары `aria-controls` содержал бы только её поле, а решение 2 требует перечислить оба.
6. QR в подмене харнесса — маленький svg без символа `#`: с `fill="#fff"` `supabase-js` собирает `data:image/svg+xml;utf-8,…`, и `#` обрывает адрес (картинка не показывалась). Это касается только харнесса.

## Вопросы и блокеры к владельцу или управляющему
- Нет. Единственное решение для управляющего — предупреждение lint в `CopyLinkButton.tsx` (см. «Не проверено и ограничения»).

## Состояние рабочего дерева
Строки `git status --short`, относящиеся к 0056 (остальное — прежние незакоммиченные задачи, см. отчёт 0055):
```
 M src/features/admin/components/CopyLinkButton.tsx
 M src/features/admin/pages/LoginPage.tsx
 M src/features/admin/pages/MfaPage.tsx
 M src/features/admin/pages/SetPasswordPage.tsx
?? scripts/ui-shots/        (весь каталог не отслеживается; 0056: auth-screens.ts, fixtures/mock/session/run/screens/mock.test)
?? src/features/admin/components/AuthFrame.test.tsx
?? src/features/admin/components/AuthFrame.tsx
?? src/features/admin/components/PasswordField.test.tsx
?? src/features/admin/components/PasswordField.tsx
?? src/features/admin/pages/LoginPage.fields.test.tsx
?? src/features/admin/pages/LoginPage.test.tsx
?? src/features/admin/pages/MfaPage.copy.test.tsx
?? src/features/admin/pages/MfaPage.test.tsx
?? src/features/admin/pages/SetPasswordPage.fields.test.tsx
?? src/features/admin/pages/SetPasswordPage.test.tsx
?? agent-bridge/reports/shots/        (0056 и 9956)
```
Временный скрипт мутаций удалён до отчёта. Ничего не закоммичено и не отправлено.

## Предложение следующего шага
0057 («Все магазины платформы») по плану UX-7. Для неё `smallTargets` 41–42 кнопок фильтров и сортировки на телефоне видны в базе `admin-platform` отчёта 0055; `AccountBar` уже готов.
<!-- END -->
