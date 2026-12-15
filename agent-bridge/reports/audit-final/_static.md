# Статическая опись кода интерфейса (`pnpm exec tsx scripts/ui-shots/audit-static.ts`)

Сформировано: 2026-12-13T23:30:51.840Z. Прочитано файлов: 232 (`src/**` без тестов, `src/test/`, `src/assets/`, `database.types.ts`). Правила — эвристики: образцы смотрит человек.

| № | Правило | Вхождений | Файлов | Подавлено |
| ---: | --- | ---: | ---: | ---: |
| 1 | `color-literal` — Цвета литералами | 1 | 1 | 125 |
| 2 | `arbitrary-value` — Произвольные значения Tailwind | 202 | 77 | 0 |
| 3 | `tiny-text` — Шрифт мельче 12 px | 2 | 2 | 0 |
| 4 | `radius-census` — Перепись радиусов | 175 | 76 | 0 |
| 5 | `viewport-units` — Единицы vh вместо dvh | 0 | 0 | 0 |
| 6 | `hover-only` — Только по наведению | 0 | 0 | 0 |
| 7 | `outline-none` — outline-none без замены | 10 | 9 | 0 |
| 8 | `save-buttons` — Нижние кнопки вместо панели сохранения | 32 | 15 | 0 |
| 9 | `old-nav` — Осиротевшая навигация | 0 | 0 | 0 |
| 10 | `native-dialogs` — Системные окна | 0 | 0 | 0 |
| 11 | `z-index` — Слои (z-index) | 24 | 19 | 0 |
| 12 | `emoji-in-source` — Эмодзи в исходниках | 3 | 2 | 0 |
| 13 | `fixed-layers` — Фиксированные и залипающие слои | 18 | 15 | 0 |
| 14 | `scroll-padding` — scroll-padding / scroll-margin | 5 | 3 | 0 |
| 15 | `aria-label-nav` — aria-label в навигации | 10 | 4 | 0 |

## 1. `color-literal` — Цвета литералами

`#rgb/#rrggbb/#rrggbbaa`, `rgb(`, `rgba(`, `hsl(`, `oklch(` в `.ts/.tsx` и в `.css` вне блоков токенов (`:root`, `.admin-theme`, `.dark`, `.storefront-scene`, `@theme`); файлы-данные из `COLOR_DATA_FILES` показаны отдельно

Вхождений: **1**, файлов: **1**, подавлено: 125.

Топ-1 файлов: `features/storefront/StorefrontLayout.tsx` 1.

Образцы:
- `src/features/storefront/StorefrontLayout.tsx:37` — …1.5 shrink-0 rounded-full bg-[#ff5a5f] shadow-[0_0_6px_1px_rgba(255,90,95,0.85),0_0_0_3px_rgba(255…

Подавлено (данные, не стилизация):
- `src/domain/theme-presets.ts` ×110 — данные готовых тем (цвета — содержимое пресетов)
- `src/domain/theme.ts` ×11 — значения темы по умолчанию и разбор цветов
- `src/features/admin/components/TelegramPreview.tsx` ×4 — имитация интерфейса Telegram: цвета самого Telegram, а не токены продукта

## 2. `arbitrary-value` — Произвольные значения Tailwind

`bg-[…]`, `min-h-[44px]`, `rounded-[…]` и т. п. (вариантные префиксы `has-[…]:`, `data-[…]:` не считаются); группировка по виду, 15 частых значений

Вхождений: **202**, файлов: **77**.

Частые значения:

| Значение | Вхождений | Файлов |
| --- | ---: | ---: |
| `text-[13px]` | 24 | 13 |
| `ring-[3px]` | 16 | 16 |
| `pb-[max(1.5rem,env(safe-area-inset-bottom))]` | 8 | 8 |
| `content-['']` | 5 | 5 |
| `grid-cols-[auto_1fr]` | 5 | 5 |
| `max-h-[calc(100dvh-2rem)]` | 5 | 5 |
| `shadow-[inset_0_1px_0_var(--tile-highlight)]` | 4 | 4 |
| `transition-[color,box-shadow]` | 4 | 4 |
| `rounded-[2px]` | 3 | 2 |
| `shadow-[0_8px_24px_-8px_rgb(0_0_0/0.5)]` | 3 | 3 |
| `text-[0.9375rem]` | 3 | 3 |
| `bg-[#2b5278]` | 2 | 1 |
| `grid-cols-[1fr_340px]` | 2 | 2 |
| `grid-cols-[2.5rem_minmax(0,1fr)]` | 2 | 2 |
| `grid-cols-[minmax(0,1.3fr)_repeat(2,minmax(0,1fr))]` | 2 | 1 |

По видам: `text` 35, `grid-cols` 25, `shadow` 18, `ring` 16, `pb` 14, `transition` 9, `max-h` 8, `h` 7, `rounded` 7, `bg` 6, `content` 6, `w` 6, `min-h` 4, `translate-y` 4, `max-w` 3, `min-w` 3, `pt` 3, `top` 3, `tracking` 3, `bottom` 2.

Топ-15 файлов: `features/admin/components/ThemeSwatch.tsx` 7, `features/admin/hub/HubTile.tsx` 7, `features/admin/products/ProductRow.tsx` 6, `features/admin/shell/AdminBottomNav.tsx` 6, `features/storefront/components/ProductCard.tsx` 6, `components/ui/dialog.tsx` 5, `components/ui/select.tsx` 5, `features/admin/components/TelegramPreview.tsx` 5, `features/admin/hub/StatusChip.tsx` 5, `features/admin/shell/AdminSidebar.tsx` 5, `features/storefront/components/BottomNav.tsx` 5, `features/storefront/components/DemoBannerText.tsx` 5, `components/ui/sheet.tsx` 4, `components/ui/tabs.tsx` 4, `features/admin/AdminShopLayout.tsx` 4.

Образцы:
- `src/components/state-views.tsx:99` — <div className="flex min-h-[50dvh] items-center justify-center" role="status" aria-live="polite">
- `src/components/ui/alert.tsx:6` — "relative grid w-full grid-cols-[0_1fr] items-start gap-y-0.5 rounded-lg border px-4 py-3 text-sm …
- `src/components/ui/badge.tsx:7` — …font-medium whitespace-nowrap transition-[color,box-shadow] focus-visible:border-ring focus-visibl…
- `src/components/ui/button.tsx:7` — …ble:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none d…
- `src/components/ui/card.tsx:22` — …ard-header grid auto-rows-min grid-rows-[auto_auto] items-start gap-2 px-6 has-data-[slot=card-act…
- `src/components/ui/checkbox.tsx:14` — "peer size-4 shrink-0 rounded-[4px] border border-input shadow-xs transition-shadow outline-none f…
- `src/components/ui/dialog.tsx:105` — "fixed top-[50%] left-[50%] z-50 grid w-full max-w-[calc(100%-2rem)] translate-x-[-50%] translate-…
- `src/components/ui/input.tsx:10` — …px-3 py-1 text-base shadow-xs transition-[color,box-shadow] outline-none selection:bg-primary sele…
- `src/components/ui/select.tsx:41` — …m whitespace-nowrap shadow-xs transition-[color,box-shadow] outline-none focus-visible:border-ring…
- `src/components/ui/sheet.tsx:66` — …-0 bottom-0 z-50 mx-auto flex max-h-[88dvh] w-full max-w-lg flex-col rounded-t-2xl border border-b…

## 3. `tiny-text` — Шрифт мельче 12 px

`text-[8..11px]`, `text-[<0.75rem]`, `font-size` и `fontSize` меньше 12 px

Вхождений: **2**, файлов: **2**.

Топ-2 файлов: `features/admin/shell/AdminBottomNav.tsx` 1, `features/storefront/components/BottomNav.tsx` 1.

Образцы:
- `src/features/admin/shell/AdminBottomNav.tsx:12` — …r justify-center gap-0.5 px-0 text-[11px] font-medium tracking-tight focus-visible:ring-[3px] focu…
- `src/features/storefront/components/BottomNav.tsx:180` — …) bg-primary px-1 text-center text-[11px] leading-5 font-semibold text-primary-foreground shadow-[…

## 4. `radius-census` — Перепись радиусов

частота `rounded-*` (в том числе боковых и произвольных) по каталогам; файлы админки с `rounded-xl/2xl/3xl/full/[…]`

Вхождений: **175**, файлов: **76**.

| Каталог | none | xs | sm | default | md | lg | xl | 2xl | 3xl | 4xl | full | arbitrary | всего | из них боковых |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `features/admin` | 2 | 0 | 4 | 7 | 23 | 38 | 10 | 1 | 1 | 1 | 32 | 4 | 123 | 1 |
| `components/ui` | 1 | 1 | 1 | 0 | 13 | 3 | 1 | 1 | 0 | 0 | 4 | 1 | 26 | 1 |
| `features/storefront` | 1 | 0 | 1 | 0 | 3 | 7 | 0 | 0 | 0 | 0 | 5 | 2 | 19 | 0 |
| `components` | 0 | 0 | 0 | 0 | 0 | 2 | 0 | 0 | 0 | 0 | 1 | 0 | 3 | 0 |
| `domain` | 0 | 0 | 0 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 2 | 0 |
| `features/cart` | 0 | 0 | 0 | 0 | 0 | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 2 | 0 |

Файлов админки с `rounded-xl|2xl|3xl|full|[…]`: **24**.
- `src/features/admin/pages/design/variant-previews.tsx` — full 7, arbitrary 1
- `src/features/admin/hub/StatusChip.tsx` — full 5
- `src/features/admin/components/ShopTile.tsx` — xl 2, full 2
- `src/features/admin/components/ThemeSwatch.tsx` — arbitrary 3
- `src/features/admin/hub/HubSummary.tsx` — full 3
- `src/features/admin/shell/ModeChips.tsx` — full 3
- `src/features/admin/components/TelegramPreview.tsx` — xl 1, 2xl 1
- `src/features/admin/components/warehouse-stock/StockBlock.tsx` — full 2
- `src/features/admin/pages/BroadcastPage.tsx` — full 2
- `src/features/admin/pages/OrdersPage.tsx` — full 2
- `src/features/admin/components/AccountBar.tsx` — xl 1
- `src/features/admin/components/AuthFrame.tsx` — xl 1
- `src/features/admin/components/OptionCard.tsx` — full 1
- `src/features/admin/components/platform-shop-classes.ts` — xl 1
- `src/features/admin/hub/GettingStartedCard.tsx` — xl 1
- `src/features/admin/hub/HubTile.tsx` — xl 1
- `src/features/admin/hub/RecentOrders.tsx` — xl 1
- `src/features/admin/pages/BotConnectionPage.tsx` — full 1
- `src/features/admin/pages/design/ColorsSection.tsx` — xl 1
- `src/features/admin/preview/LivePreview.tsx` — 3xl 1
- `src/features/admin/products/ProductsToolbar.tsx` — full 1
- `src/features/admin/save-bar/SaveBar.tsx` — full 1
- `src/features/admin/shell/AdminSidebar.tsx` — full 1
- `src/features/admin/shell/OrdersBadge.tsx` — full 1

Топ-15 файлов: `features/admin/pages/design/variant-previews.tsx` 13, `features/admin/components/ShopTile.tsx` 7, `features/admin/components/warehouse-stock/StockBlock.tsx` 7, `features/admin/pages/OrdersPage.tsx` 6, `components/ui/button.tsx` 5, `features/admin/components/TelegramPreview.tsx` 5, `features/admin/hub/StatusChip.tsx` 5, `features/admin/components/ThemeSwatch.tsx` 4, `features/admin/hub/RecentOrders.tsx` 4, `features/admin/pages/BotConnectionPage.tsx` 4, `features/admin/pages/design/RadiusSection.tsx` 4, `features/admin/shell/AdminHeader.tsx` 4, `features/admin/shell/AdminSidebar.tsx` 4, `components/state-views.tsx` 3, `components/ui/select.tsx` 3.

Образцы:
- `src/components/state-views.tsx:70` — … my-2 flex items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 …
- `src/components/ui/alert.tsx:6` — …[0_1fr] items-start gap-y-0.5 rounded-lg border px-4 py-3 text-sm has-[>svg]:grid-cols-[calc(var(-…
- `src/components/ui/badge.tsx:7` — …-center gap-1 overflow-hidden rounded-full border border-transparent px-2 py-0.5 text-xs font-medi…
- `src/components/ui/button.tsx:7` — …s-center justify-center gap-2 rounded-md text-sm font-medium whitespace-nowrap transition-all outl…
- `src/components/ui/card.tsx:9` — "flex flex-col gap-6 rounded-xl border bg-card py-6 text-card-foreground shadow-sm",
- `src/components/ui/checkbox.tsx:14` — "peer size-4 shrink-0 rounded-[4px] border border-input shadow-xs transition-shadow outline-none f…
- `src/components/ui/dialog.tsx:105` — …50%] translate-y-[-50%] gap-4 rounded-lg border bg-background p-6 shadow-lg duration-200 outline-n…
- `src/components/ui/input.tsx:10` — "h-9 w-full min-w-0 rounded-md border border-input bg-transparent px-3 py-1 text-base shadow-xs tr…
- `src/components/ui/select.tsx:41` — …-center justify-between gap-2 rounded-md border border-input bg-transparent px-3 py-2 text-sm whit…
- `src/components/ui/sheet.tsx:66` — …dvh] w-full max-w-lg flex-col rounded-t-2xl border border-b-0 bg-popover pb-[env(safe-area-inset-b…

## 5. `viewport-units` — Единицы vh вместо dvh

`100vh`, `h-screen`, `min-h-screen`, `max-h-screen`, `100svh`, `100lvh` (ожидаем `dvh`)

Вхождений: **0**, файлов: **0**.

## 6. `hover-only` — Только по наведению

`group-hover:`-показ и `hover:opacity-100` на скрытом элементе без `focus-within:`/`focus-visible:`; `onMouse*` без `onFocus/onBlur`; кнопка-иконка с `title` без `aria-label` (эвристика)

Вхождений: **0**, файлов: **0**.

## 7. `outline-none` — outline-none без замены

`outline-none` без `focus-visible:ring|outline|border|shadow` (и `focus:ring|border`) в окне ±2 строки; `components/ui` — отдельно

Вхождений: **10**, файлов: **9**.

Из них в `components/ui/*`: **3** (показаны отдельно: `note=ui` в `_static.json`).

- (ui) `src/components/ui/dialog.tsx:105` — …nd p-6 shadow-lg duration-200 outline-none data-[state=closed]:animate-out data-[state=closed]:fad…
- (ui) `src/components/ui/sheet.tsx:66` — …8px_24px_-8px_rgb(0_0_0/0.5)] outline-none duration-200 ease-out data-[state=closed]:animate-out d…
- (ui) `src/components/ui/tabs.tsx:82` — className={cn("flex-1 outline-none", className)}

Топ-9 файлов: `features/storefront/warehouses/WarehouseSwitcher.tsx` 2, `components/ui/dialog.tsx` 1, `components/ui/sheet.tsx` 1, `components/ui/tabs.tsx` 1, `features/admin/AdminShopLayout.tsx` 1, `features/admin/pages/PlatformShopsPage.tsx` 1, `features/admin/shell/AdminHeader.tsx` 1, `features/storefront/components/QuickAddSheet.tsx` 1, `features/storefront/warehouses/WarehouseOption.tsx` 1.

Образцы:
- `src/components/ui/dialog.tsx:105` — …nd p-6 shadow-lg duration-200 outline-none data-[state=closed]:animate-out data-[state=closed]:fad…
- `src/components/ui/sheet.tsx:66` — …8px_24px_-8px_rgb(0_0_0/0.5)] outline-none duration-200 ease-out data-[state=closed]:animate-out d…
- `src/components/ui/tabs.tsx:82` — className={cn("flex-1 outline-none", className)}
- `src/features/admin/AdminShopLayout.tsx:66` — <main id="admin-main" tabIndex={-1} className="outline-none">
- `src/features/admin/pages/PlatformShopsPage.tsx:179` — …w-264 space-y-5 px-4 pt-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] outline-none md:px-6 md:pt-…
- `src/features/admin/shell/AdminHeader.tsx:10` — …t items-center gap-3 rounded-md px-3 text-sm outline-none select-none data-[highlighted]:bg-accent…
- `src/features/storefront/components/QuickAddSheet.tsx:225` — …0 z-50 mx-auto flex w-full max-w-lg flex-col rounded-t-(--sf-radius-panel) border-b-0 outline-none…
- `src/features/storefront/warehouses/WarehouseOption.tsx:37` — …flex min-h-18 w-full items-start gap-3 rounded-(--sf-radius-card) p-3 pr-11 text-left outline-none…
- `src/features/storefront/warehouses/WarehouseSwitcher.tsx:69` — …0 z-50 mx-auto flex w-full max-w-lg flex-col rounded-t-(--sf-radius-panel) border-b-0 outline-none…
- `src/features/storefront/warehouses/WarehouseSwitcher.tsx:123` — …00%-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-(--sf-radius-panel) p-5 outline-none…

## 8. `save-buttons` — Нижние кнопки вместо панели сохранения

в `src/features/admin/**` подписи «Сохранить/Создать/Применить/Отправить», `<form`, `type="submit"` в файлах без `useSaveBar`/`SaveBar`; рядом — страницы с панелью

Вхождений: **32**, файлов: **15**.

- подписи «Сохранить/Создать/Применить/Отправить» в файлах без панели: **12** — `components/CreateDemoDialog.tsx:81`, `components/CreateDemoDialog.tsx:207`, `components/VariantsEditor.tsx:214`, `pages/CategoriesPage.tsx:214`, `pages/CategoriesPage.tsx:325`, `pages/PlatformShopsPage.tsx:213`, `pages/ProductEditPage.tsx:169`, `pages/SetPasswordPage.tsx:101`, `pages/ShopsPage.tsx:41`, `save-bar/UnsavedChangesDialog.tsx:48`, `save-bar/UnsavedChangesDialog.tsx:7`, `warehouses/WarehouseDialog.tsx:189`
- `<form` в файлах без панели: **10** — `components/CreateDemoDialog.tsx:110`, `components/HandoverDialog.tsx:285`, `components/TransferShopDialog.tsx:94`, `components/warehouse-stock/AddStockDialog.tsx:91`, `components/warehouse-stock/TransferStockDialog.tsx:99`, `pages/CategoriesPage.tsx:313`, `pages/LoginPage.tsx:33`, `pages/MfaPage.tsx:25`, `pages/SetPasswordPage.tsx:62`, `warehouses/WarehouseDialog.tsx:119`
- `type="submit"` в файлах без панели: **10** — `components/CreateDemoDialog.tsx:206`, `components/HandoverDialog.tsx:361`, `components/TransferShopDialog.tsx:116`, `components/warehouse-stock/AddStockDialog.tsx:153`, `components/warehouse-stock/TransferStockDialog.tsx:183`, `pages/CategoriesPage.tsx:324`, `pages/LoginPage.tsx:73`, `pages/MfaPage.tsx:51`, `pages/SetPasswordPage.tsx:100`, `warehouses/WarehouseDialog.tsx:188`

Страницы и компоненты с `useSaveBar`/`SaveBar` (12): `AdminShopLayout.tsx`, `components/EditProductForm.tsx`, `components/NewProductForm.tsx`, `pages/BotConnectionPage.tsx`, `pages/BroadcastPage.tsx`, `pages/FulfillmentPage.tsx`, `pages/NotificationsPage.tsx`, `pages/SettingsPage.tsx`, `pages/StorePage.tsx`, `save-bar/SaveBar.tsx`, `save-bar/index.ts`, `save-bar/save-bar-context.ts`.

Топ-15 файлов: `features/admin/components/CreateDemoDialog.tsx` 4, `features/admin/pages/CategoriesPage.tsx` 4, `features/admin/pages/SetPasswordPage.tsx` 3, `features/admin/warehouses/WarehouseDialog.tsx` 3, `features/admin/components/HandoverDialog.tsx` 2, `features/admin/components/TransferShopDialog.tsx` 2, `features/admin/components/warehouse-stock/AddStockDialog.tsx` 2, `features/admin/components/warehouse-stock/TransferStockDialog.tsx` 2, `features/admin/pages/LoginPage.tsx` 2, `features/admin/pages/MfaPage.tsx` 2, `features/admin/save-bar/UnsavedChangesDialog.tsx` 2, `features/admin/components/VariantsEditor.tsx` 1, `features/admin/pages/PlatformShopsPage.tsx` 1, `features/admin/pages/ProductEditPage.tsx` 1, `features/admin/pages/ShopsPage.tsx` 1.

Образцы:
- `src/features/admin/components/CreateDemoDialog.tsx:81` — <DialogTitle>Создать DEMO-магазин</DialogTitle>
- `src/features/admin/components/HandoverDialog.tsx:285` — <form
- `src/features/admin/components/TransferShopDialog.tsx:94` — <form
- `src/features/admin/components/VariantsEditor.tsx:214` — {save.isPending ? '…' : 'Сохранить'}
- `src/features/admin/components/warehouse-stock/AddStockDialog.tsx:91` — <form onSubmit={submit} noValidate className="grid gap-4">
- `src/features/admin/components/warehouse-stock/TransferStockDialog.tsx:99` — <form onSubmit={submit} noValidate className="grid gap-4">
- `src/features/admin/pages/CategoriesPage.tsx:214` — Сохранить
- `src/features/admin/pages/LoginPage.tsx:33` — <form
- `src/features/admin/pages/MfaPage.tsx:25` — <form
- `src/features/admin/pages/PlatformShopsPage.tsx:213` — <PlusIcon aria-hidden /> Создать DEMO-магазин

## 9. `old-nav` — Осиротевшая навигация

импорт `components/ui/tabs` и `<TabsList` в админке, `AdminTopBar`, `NAV =`/`NAV:` вне `shell/`

Вхождений: **0**, файлов: **0**.

## 10. `native-dialogs` — Системные окна

`window.confirm/alert/prompt`, `confirm(`, `alert(`, `prompt(`

Вхождений: **0**, файлов: **0**.

## 11. `z-index` — Слои (z-index)

классы `z-N`, `z-[N]`, `zIndex:` и CSS `z-index:` — таблица значений

Вхождений: **24**, файлов: **19**.

| Значение | Вхождений | Файлы (топ-5) |
| --- | ---: | --- |
| `-1` | 2 | `styles/index.css 2` |
| `10` | 7 | `features/admin/preview/LivePreview.tsx 2`, `features/storefront/components/ProductCard.tsx 1`, `features/storefront/components/ProductCardLarge.tsx 1`, `features/storefront/components/ProductRow.tsx 1`, `features/storefront/pages/ProductPage.tsx 1` |
| `30` | 2 | `features/admin/save-bar/SaveBar.tsx 1`, `features/storefront/StorefrontLayout.tsx 1` |
| `40` | 2 | `features/admin/shell/AdminBottomNav.tsx 1`, `features/storefront/components/BottomNav.tsx 1` |
| `50` | 10 | `components/ui/dialog.tsx 2`, `components/ui/sheet.tsx 2`, `features/storefront/warehouses/WarehouseSwitcher.tsx 2`, `components/ui/select.tsx 1`, `components/ui/tooltip.tsx 1` |
| `[60]` | 1 | `features/admin/AdminShopLayout.tsx 1` |

Топ-15 файлов: `components/ui/dialog.tsx` 2, `components/ui/sheet.tsx` 2, `features/admin/preview/LivePreview.tsx` 2, `features/storefront/warehouses/WarehouseSwitcher.tsx` 2, `styles/index.css` 2, `components/ui/select.tsx` 1, `components/ui/tooltip.tsx` 1, `features/admin/AdminShopLayout.tsx` 1, `features/admin/save-bar/SaveBar.tsx` 1, `features/admin/shell/AdminBottomNav.tsx` 1, `features/admin/shell/AdminHeader.tsx` 1, `features/storefront/components/BottomNav.tsx` 1, `features/storefront/components/ProductCard.tsx` 1, `features/storefront/components/ProductCardLarge.tsx` 1, `features/storefront/components/ProductRow.tsx` 1.

Образцы:
- `src/components/ui/dialog.tsx:40` — "fixed inset-0 z-50 bg-black/50 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 dat…
- `src/components/ui/select.tsx:66` — "relative z-50 max-h-(--radix-select-content-available-height) min-w-[8rem] origin-(--radix-select…
- `src/components/ui/sheet.tsx:42` — "fixed inset-0 z-50 bg-black/60 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 dat…
- `src/components/ui/tooltip.tsx:42` — "z-50 max-w-xs rounded-md border bg-popover px-3 py-1.5 text-xs font-medium text-popover-foregroun…
- `src/features/admin/AdminShopLayout.tsx:25` — …ocus:top-3 focus:left-3 focus:z-[60] focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus…
- `src/features/admin/preview/LivePreview.tsx:167` — <div role="status" className="absolute inset-0 z-10 flex flex-col gap-3 bg-card p-4">
- `src/features/admin/save-bar/SaveBar.tsx:89` — className="sticky z-30 mb-4 border-b bg-background"
- `src/features/admin/shell/AdminBottomNav.tsx:35` — className="fixed inset-x-0 bottom-0 z-40 border-t bg-card pb-[env(safe-area-inset-bottom)]"
- `src/features/admin/shell/AdminHeader.tsx:95` — className="z-50 min-w-52 rounded-lg border bg-popover p-1 text-popover-foreground shadow-[0_8px_24…
- `src/features/storefront/components/BottomNav.tsx:146` — …none fixed inset-x-0 bottom-0 z-40 px-4 transition-[translate,opacity] duration-200 ease-(--ease-g…

## 12. `emoji-in-source` — Эмодзи в исходниках

`\p{Extended_Pictographic}` вне комментариев (без тестов)

Вхождений: **3**, файлов: **2**.

Топ-2 файлов: `features/admin/components/PremiumEmoji.tsx` 2, `features/admin/pages/BroadcastPage.tsx` 1.

Образцы:
- `src/features/admin/components/PremiumEmoji.tsx:24` — …="font-mono text-foreground">&lt;tg-emoji emoji-id="ID"&gt;🙂&lt;/tg-emoji&gt;</span>. Внутри тега…
- `src/features/admin/pages/BroadcastPage.tsx:320` — placeholder="Например: новые поступления уже в каталоге 🔥"
- `src/features/admin/components/PremiumEmoji.tsx:75` — placeholder="🔥"

## 13. `fixed-layers` — Фиксированные и залипающие слои

`fixed`/`sticky` в классах и `position: fixed|sticky` (для сопоставления с «фокус перекрыт»)

Вхождений: **18**, файлов: **15**.

| Область | Вхождений | Файлов |
| --- | ---: | ---: |
| админка | 8 | 8 |
| витрина | 6 | 5 |
| прочее | 4 | 2 |

Топ-15 файлов: `components/ui/dialog.tsx` 2, `components/ui/sheet.tsx` 2, `features/storefront/warehouses/WarehouseSwitcher.tsx` 2, `features/admin/AdminShopLayout.tsx` 1, `features/admin/pages/BotConnectionPage.tsx` 1, `features/admin/pages/BroadcastPage.tsx` 1, `features/admin/pages/NotificationsPage.tsx` 1, `features/admin/pages/SettingsPage.tsx` 1, `features/admin/save-bar/SaveBar.tsx` 1, `features/admin/shell/AdminBottomNav.tsx` 1, `features/admin/shell/AdminSidebar.tsx` 1, `features/storefront/components/BottomNav.tsx` 1, `features/storefront/components/QuickAddSheet.tsx` 1, `features/storefront/StorefrontLayout.tsx` 1, `features/storefront/warehouses/WarehouseChoiceScreen.tsx` 1.

Образцы:
- `src/components/ui/dialog.tsx:40` — "fixed inset-0 z-50 bg-black/50 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 dat…
- `src/components/ui/sheet.tsx:42` — "fixed inset-0 z-50 bg-black/60 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 dat…
- `src/features/admin/AdminShopLayout.tsx:25` — …-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:rounded-md focus:b…
- `src/features/admin/pages/BotConnectionPage.tsx:337` — …ria-label="Предпросмотр приветствия" className="space-y-3 text-sm lg:sticky lg:top-4 lg:self-start…
- `src/features/admin/pages/BroadcastPage.tsx:438` — …e aria-label="Предпросмотр рассылки" className="space-y-3 text-sm lg:sticky lg:top-4 lg:self-start…
- `src/features/admin/pages/NotificationsPage.tsx:311` — …ria-label="Подсказка по подключению" className="space-y-3 text-sm lg:sticky lg:top-4 lg:self-start…
- `src/features/admin/pages/SettingsPage.tsx:141` — …ame={cn('min-w-0 space-y-2 lg:sticky lg:top-[calc(var(--admin-savebar-h,3rem)+1rem)] lg:self-start…
- `src/features/admin/save-bar/SaveBar.tsx:89` — className="sticky z-30 mb-4 border-b bg-background"
- `src/features/admin/shell/AdminBottomNav.tsx:35` — className="fixed inset-x-0 bottom-0 z-40 border-t bg-card pb-[env(safe-area-inset-bottom)]"
- `src/features/admin/shell/AdminSidebar.tsx:66` — 'sticky top-0 flex h-dvh shrink-0 self-start flex-col border-r bg-background transition-[width] du…

## 14. `scroll-padding` — scroll-padding / scroll-margin

есть ли отступы прокрутки под нижнюю навигацию

Вхождений: **5**, файлов: **3**.

Все вхождения:
- `src/components/ui/select.tsx:80` — scroll-my-1
- `src/features/storefront/components/CategoryRail.tsx:22` — scroll-px-4
- `src/styles/index.css:255` — scroll-padding-top
- `src/styles/index.css:261` — scroll-padding-bottom
- `src/styles/index.css:270` — scroll-padding-bottom

Топ-3 файлов: `styles/index.css` 3, `components/ui/select.tsx` 1, `features/storefront/components/CategoryRail.tsx` 1.

Образцы:
- `src/components/ui/select.tsx:80` — …h-[var(--radix-select-trigger-height)] w-full min-w-[var(--radix-select-trigger-width)] scroll-my-…
- `src/features/storefront/components/CategoryRail.tsx:22` — …2 -mb-4 flex snap-x snap-proximity scroll-px-4 overflow-x-auto overscroll-x-contain px-4 pt-2 pb-4…
- `src/styles/index.css:255` — scroll-padding-top: calc(var(--admin-savebar-h, 3rem) + 1rem);
- `src/styles/index.css:261` — scroll-padding-bottom: calc(var(--admin-bottomnav-h, 4rem) + env(safe-area-inset-bottom, 0px) + 0.…
- `src/styles/index.css:270` — scroll-padding-bottom: calc(var(--bottom-nav-height) + var(--bottom-nav-gap) + var(--safe-bottom) …

## 15. `aria-label-nav` — aria-label в навигации

все `aria-label=` в `shell/**` и `BottomNav.tsx` (для `label-content-name-mismatch`)

Вхождений: **10**, файлов: **4**.

Все вхождения:
- `src/features/admin/shell/AdminBottomNav.tsx:33` — "Разделы магазина"
- `src/features/admin/shell/AdminHeader.tsx:74` — {backLabel}
- `src/features/admin/shell/AdminHeader.tsx:81` — "Открыть витрину"
- `src/features/admin/shell/AdminHeader.tsx:87` — "Меню магазина"
- `src/features/admin/shell/AdminSidebar.tsx:62` — "Меню магазина"
- `src/features/admin/shell/AdminSidebar.tsx:74` — {collapsed ? 'Мои магазины' : undefined}
- `src/features/admin/shell/AdminSidebar.tsx:95` — "Разделы магазина"
- `src/features/admin/shell/AdminSidebar.tsx:108` — {collapsed ? name : undefined}
- `src/features/admin/shell/AdminSidebar.tsx:136` — {collapsed ? 'Развернуть' : undefined}
- `src/features/storefront/components/BottomNav.tsx:143` — "Основная навигация"

Топ-4 файлов: `features/admin/shell/AdminSidebar.tsx` 5, `features/admin/shell/AdminHeader.tsx` 3, `features/admin/shell/AdminBottomNav.tsx` 1, `features/storefront/components/BottomNav.tsx` 1.

Образцы:
- `src/features/admin/shell/AdminBottomNav.tsx:33` — aria-label="Разделы магазина"
- `src/features/admin/shell/AdminHeader.tsx:74` — <Link to={backTo} aria-label={backLabel} data-testid="header-back">
- `src/features/admin/shell/AdminSidebar.tsx:62` — aria-label="Меню магазина"
- `src/features/storefront/components/BottomNav.tsx:143` — aria-label="Основная навигация"
- `src/features/admin/shell/AdminHeader.tsx:81` — <a href={`/s/${shop.slug}/`} target="_blank" rel="noreferrer" aria-label="Открыть витрину">
- `src/features/admin/shell/AdminHeader.tsx:87` — …ghost" className="-mr-3 size-11 shrink-0 px-0" aria-label="Меню магазина" data-testid="header-menu…
- `src/features/admin/shell/AdminSidebar.tsx:74` — aria-label={collapsed ? 'Мои магазины' : undefined}
- `src/features/admin/shell/AdminSidebar.tsx:95` — <nav aria-label="Разделы магазина" className="min-h-0 flex-1 overflow-y-auto border-t px-3 py-3">
- `src/features/admin/shell/AdminSidebar.tsx:108` — aria-label={collapsed ? name : undefined}
- `src/features/admin/shell/AdminSidebar.tsx:136` — aria-label={collapsed ? 'Развернуть' : undefined}
