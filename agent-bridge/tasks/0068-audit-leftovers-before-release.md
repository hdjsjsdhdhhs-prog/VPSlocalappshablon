---
id: "0068"
title: UX-6 (хвосты перед выкаткой) — цели 44 px в окне удаления категории, «один код дважды» для светлых иконок категорий, ложный `latin-leak` фикстуры
created: 2026-12-14
owner_approval: none
---

# Задача 0068: хвосты аудита перед R4

## Цель
Закрыть три остатка повторного аудита (`design/06-audit-final.md` п. 5–6; вердикт `reviews/0067-audit-rerun-and-detector-fixes.a1.md`) и не нести их в выкатку R4 (0069): (1) две цели 36 px в окне «Удалить категорию»; (2) доказать измерением, что расхождение пикселей светлых `storefront-home-categories-icons*` в 0067 — шум харнесса, а не следствие удаления хвоста; (3) убрать ложное срабатывание `latin-leak` «storage timeout» (строка из тестовых данных).
Предыдущая задача — `reports/0067-audit-rerun-and-detector-fixes.a1.md`.

## Контекст (прочитай до работы)
- Находка 1: `src/features/admin/pages/CategoriesPage.tsx`, `DeleteCategoryDialog`: `SelectTrigger id="move-…"` (`className="w-full"`) и кнопка `alternative` «В архив» (`<Button variant="outline">`) — высота 36 на ≤ 768, нужно 44. У «Отмена» и «Удалить навсегда» в `components/ConfirmDeleteDialog.tsx` уже `max-lg:h-11`; общий `ConfirmDeleteDialog` и `components/ui/select.tsx` **не менять** — правка в месте использования, как в 0064 (`max-lg:`), без изменения вида на ≥ 1024. Другие потребители `ConfirmDeleteDialog` (`ProductEditPage`, `VariantsEditor`, `WarehouseDialog`) в аудите замечаний по целям не дали — не трогать. Кадры: `agent-bridge/reports/shots/0067/admin-categories-delete-*`.
- Находка 3: `scripts/ui-shots/fixtures.ts:1079` — `last_error: 'storage timeout'` в данных очереди удаления магазина (экраны платформы). Это не текст продукта (в `src/` строки нет).
- Пиксели: сверка 0067 — `C:\Temp\pix0067-b3.txt` (против `before0064`), `C:\Temp\pix0067-f3.txt` (против `final0064`); данные шума прежних задач — `reports/0063-storefront-invisible-a11y.a1.md` (раздел «Пиксели покоя»), `reports/0064-touch-targets-and-clipping.a1.md` (п. «Витрина», `pix0064-noise2.txt`).
- Среда: мало виртуальной памяти. **Тесты — только `pnpm test <файлы> --no-file-parallelism`**; полный набор один раз в конце (≈ 23 мин). `pnpm check` одним вызовом падает по OOM — раздельно `typecheck`, `test`, `check:tenant-names`, `eslint --max-warnings 0` по изменённым файлам.
- **Витрина существующих магазинов не меняется ни на пиксель** (`GOALS.md`); в этой задаче `src/features/storefront/**` и `src/features/cart/**` **не правятся вовсе**.

## Что сделать
1. **Пиксели «один код дважды» (первым, до правок кода).** Снять `storefront-home-categories-icons*` (экраны `storefront-home-categories-icons`, `…-many`, `…-sharp`; все ширины 360/390/768/1024/1280; обе темы; `-vp`) **два раза подряд на нынешнем коде** в `C:\Temp\scratch0068\run1` и `run2` тем же способом, каким снимались «после» в 0067 (команда — в `PROGRESS.md` за 0067 или в `C:\Temp\scratch0067\`; если не нашёл — `pnpm ui:shots --task 0068a --screens <экраны> --widths 360,390,768,1024,1280 --theme both --viewport`, вне репозитория). Сравнить `run1` ↔ `run2` тем же скриптом попиксельной сверки, что в 0067 (`pix0067-*.txt`), и `run1`/`run2` ↔ `before0064` по тем же кадрам. Записать таблицу: какие кадры расходятся **между двумя прогонами одного кода** (число пикселей, maxΔ, область) и совпадают ли они с кадрами, расходившимися в 0067. Исход:
   - если между прогонами расходятся те же светлые кадры в тех же областях и с теми же значениями (≤ 40 px, maxΔ ≤ 34) — шум доказан; больше ничего не делать, записать в отчёт;
   - если `run1` = `run2` побайтно, а `before0064` отличается — это **не шум**: опиши (кадры, область, значения), `CategoryIcons.tsx` не трогать и сразу закрыть отчёт `result: partial` с этим выводом (решит управляющий).
   `reports/shots/` не пополнять: каталоги — в `C:\Temp\scratch0068\`.
2. **Цели 44 px в окне категории.** `max-lg:h-11` на `SelectTrigger` «Перенести товары в» и на кнопку «В архив» в `DeleteCategoryDialog` (`CategoriesPage.tsx`); на ≥ 1024 вид прежний (проверь кадрами 1024/1280: хеш равен `shots/0067/admin-categories-delete-{1024?,1280}*`, либо ≤ 3/255). Тест: в `CategoriesPage.test.tsx` (посмотри, как проверены `max-lg:h-11` у соседних элементов — по образцу) — окно содержит оба элемента с классом `max-lg:h-11`; второй тест — защитный `scripts/lib/touch-targets.test.ts` дополни проверкой, что в `DeleteCategoryDialog` нет кнопки/списка без `max-lg:h-11` (по образцу существующих проверок файла). Мутация: убрать класс у «В архив» → тест падает.
3. **`latin-leak` «storage timeout».** Выбери проще и честнее: заменить `last_error: 'storage timeout'` в `fixtures.ts` русским текстом данных («Хранилище не ответило вовремя») — **если** от текста не зависят существующие тесты/кадры сверх экранов платформы с этой записью; иначе — считать значения из `last_error` данными в `texts-core.ts` (как `MESSAGE_EXAMPLES`: «подавлено как данные», с двумя тестами «ложное уходит / чужая латиница рядом ловится»). В отчёт — что выбрано и почему; после правки `pnpm ui:audit --checks texts --screens admin-platform-states,admin-platform-dialog-create --widths 390 --out C:\Temp\audit0068` → `latin-leak` 0 по этим экранам.
4. Перепрогнать `pnpm ui:audit --checks all --screens admin-categories-delete,admin-warehouse-delete --out C:\Temp\audit0068-win`: мелкие цели у `admin-categories-delete` 0, `keys` по обоим окнам — дефектов окна 0 (заодно это измерение `keys` для окна категории после правок 0067). В `agent-bridge/design/06-audit-final.md` **не править**: итог — в отчёте (управляющий дополнит документ).
5. Полный набор тестов один раз в конце; SHA-256 `src/features/storefront/**`, `src/features/cart/**`, `src/components/ui/**`, `src/styles/**` до/после — различий 0 (скрипт `C:\Temp\scratch0067\sha.cjs`, база «до» снимается **до правок**).

## Критерии приёмки
- [ ] Шаг 1: таблица «один код дважды» в отчёте; вывод «шум доказан» либо описанное расхождение (тогда `partial`).
- [ ] `admin-categories-delete`: мелких целей 0 на 360/390/640/768; на 1024/1280 кадры равны (или ≤ 3/255) кадрам 0067.
- [ ] Два теста по правке 2 (+ мутация ловится); `latin-leak` на экранах платформы 0.
- [ ] `pnpm typecheck` ✔, `eslint --max-warnings 0` по изменённым файлам ✔, `pnpm check:tenant-names` ✔, `pnpm test --no-file-parallelism` — весь набор зелёный (было 3101 в 189 файлах), число тестов не меньше.
- [ ] SHA витрины/корзины/`components/ui`/`styles` — без различий.
- [ ] Нет секретов, названий тенантов, `#hex` в компонентах.

## Границы
- В продукте — только `src/features/admin/pages/CategoriesPage.tsx` (и его тест). Прибор — `scripts/ui-shots/**`, `scripts/lib/touch-targets.test.ts`. Не менять: `ConfirmDeleteDialog.tsx`, `components/ui/**`, `supabase/**`, `infra/**`, `package.json`, `pnpm-lock.yaml`, `index.css`, `agent-bridge/design/06-audit-final.md`.
- Не запускать e2e, не трогать VPS; `git add/commit/push` — нет. Временные файлы — `C:\Temp\scratch0068\`; в корне репозитория не оставлять.

## Проверки, которые нужно выполнить и показать в отчёте
- Таблица «один код дважды» (шаг 1) и вывод.
- Числа «до → после»: мелкие цели `admin-categories-delete`; `latin-leak` по экранам платформы.
- Открой сам и опиши (одно предложение на кадр): окно «Удалить категорию» на 390 и на 1280 после правки.
- Мутация по правке 2.

## Дизайн
Не требуется: размер двух элементов на телефоне (как у соседних кнопок окна, `max-lg:h-11`); вид на ≥ 1024 прежний. Тексты не меняются.

## CI-стек и связанные правки
Не требуется.

## Отчёт
Файл `agent-bridge/reports/0068-audit-leftovers-before-release.a1.md` по `agent-bridge/templates/report.md`, с разделами «Где ушло время» и «Не проверено». Маркер конца файла — последним действием.
<!-- END -->
