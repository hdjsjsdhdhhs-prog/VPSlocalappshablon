// Набор экранов итогового аудита `pnpm ui:audit`: два уровня, группы, ширины и темы. Чистые данные и функции — без браузера.
//
// Уровень 1 — экраны, которые управляющий просматривает глазами: числа на шести ширинах, снимки и листы-сборки.
// Уровень 2 — всё остальное из реестра `SCREENS`: только числа на трёх ширинах (правила — `TIER2_RULES`).
import type { ThemeMode } from './args.ts';

export type AuditTier = 1 | 2;

export interface AuditScreen {
  name: string;
  group: string;
  tier: AuditTier;
  /** Витрина снимается в двух темах на уровне 1 и в тёмной на уровне 2; админка — всегда `[null]`-эквивалент: одна тема `dark` без метки в имени. */
  themes: ThemeMode[];
}

/** Ширины для чисел (и высоты окна под них, px). */
export const NUMBER_WIDTHS = [360, 390, 640, 768, 1024, 1280] as const;
export const AUDIT_HEIGHTS: Record<number, number> = { 360: 740, 390: 844, 640: 900, 768: 1024, 1024: 768, 1280: 800 };
/** Ширины, на которых снимается картинка (уровень 1). */
export const SHOT_WIDTHS = [360, 390, 768, 1280] as const;
/** Экраны, которые дополнительно снимаются на 640 и 1024 (пробелы 640–767 и 1024–1279). */
export const EXTRA_SHOT_WIDTH_SCREENS: readonly string[] = [
  'admin-dashboard',
  'admin-products',
  'admin-product-edit',
  'admin-orders',
  'admin-settings',
  'admin-store',
  'admin-fulfillment',
  'admin-shops-three',
  'admin-platform-states',
  'storefront-home',
];
export const TIER2_WIDTHS = [360, 768, 1280] as const;

/** Уровень 1, админка: группа → экраны. */
export const TIER1_ADMIN_GROUPS: Readonly<Record<string, readonly string[]>> = {
  'shell-hub': ['admin-dashboard', 'admin-hub-new-shop', 'admin-hub-manager', 'admin-more-sheet', 'admin-sidebar-collapsed'],
  products: [
    'admin-products',
    'admin-products-grouped',
    'admin-products-empty',
    'admin-products-out',
    'admin-product-edit',
    'admin-product-edit-rich',
    'admin-product-edit-delete',
    'admin-product-edit-unsaved',
    'admin-product-new',
    'admin-product-new-filled',
    'admin-product-new-error',
    'admin-products-wh-five',
    'admin-products-wh-open',
    'admin-product-new-wh',
    'admin-product-new-wh-five',
    'admin-product-new-wh-invalid',
    'admin-product-new-wh-partial',
    'admin-product-edit-wh-invalid',
  ],
  'orders-categories': [
    'admin-categories',
    'admin-categories-delete',
    'admin-orders',
    'admin-orders-new',
    'admin-orders-contacts',
    'admin-orders-blank',
    'admin-orders-pending',
    'admin-orders-wh',
    'admin-orders-wh-open',
    'admin-orders-wh-cancel',
  ],
  builder: [
    'admin-settings',
    'admin-settings-light',
    'admin-settings-custom',
    'admin-settings-sharp',
    'admin-settings-variants',
    'admin-settings-preview',
    'admin-settings-fine',
    'admin-settings-lowcontrast',
    'admin-settings-dirty',
    'admin-settings-error',
    'admin-store',
    'admin-store-dirty',
    'admin-fulfillment',
    'admin-fulfillment-dirty',
    'admin-warehouses',
    'admin-warehouses-five',
    'admin-warehouse-edit',
    'admin-warehouse-delete',
  ],
  connect: [
    'admin-notifications',
    'admin-notifications-connected',
    'admin-notifications-delete',
    'admin-notifications-error',
    'admin-bot',
    'admin-bot-connected',
    'admin-bot-conflict',
    'admin-bot-invalid',
    'admin-bot-confirm-disconnect',
    'admin-bot-confirm-replace',
    'admin-broadcast',
    'admin-broadcast-ready',
    'admin-broadcast-confirm',
    'admin-broadcast-leave',
    'admin-broadcast-sending',
  ],
  accounts: [
    'admin-login',
    'admin-login-invalid',
    'admin-login-short',
    'admin-set-password',
    'admin-set-password-invalid',
    'admin-shops-three',
    'admin-shops-manager',
    'admin-shops-admin',
    'admin-mfa-enroll',
    'admin-mfa-code',
    'admin-platform',
    'admin-platform-states',
    'admin-platform-dialog-create',
    'admin-platform-dialog-transfer',
    'admin-platform-dialog-delete-shop',
  ],
};

/** Уровень 1, витрина: каждый экран снимается в тёмной и светлой темах. */
export const TIER1_STOREFRONT: readonly string[] = [
  'storefront-home',
  'storefront-product',
  'storefront-cart',
  'storefront-home-sharp',
  'storefront-home-wide',
  'storefront-home-header-centered',
  'storefront-home-header-banner',
  'storefront-home-categories-chips',
  'storefront-home-categories-icons',
  'storefront-home-catalog-list',
  'storefront-home-catalog-large',
  'storefront-home-combo-a',
  'storefront-home-combo-b',
  'storefront-warehouse-choose',
  'storefront-home-warehouse-sheet',
  'storefront-cart-warehouse-confirm',
  'storefront-cart-warehouse-fitted',
  'storefront-cart-warehouse-placed',
  'storefront-profile-warehouse',
  'storefront-product-warehouse-out',
  'storefront-home-warehouse-empty',
];

export const STOREFRONT_GROUP = 'storefront';

/** Правила уровня 2 (попадают в `_audit.md`). */
export const TIER2_RULES: readonly string[] = [
  'Уровень 2 — все экраны реестра, которых нет на уровне 1; ни один экран не исключён, как «дубль по данным»: каждый из них проверяет своё состояние.',
  'Ширины уровня 2: 360, 768, 1280; витрина — только в тёмной теме; картинки и листы не сохраняются, только числа.',
  'Группа уровня 2: `other-admin` или `other-storefront` (по области экрана).',
];

/** Все экраны уровня 1 как плоский список имён (порядок групп сохранён). */
export function tier1Names(): string[] {
  return [...Object.values(TIER1_ADMIN_GROUPS).flat(), ...TIER1_STOREFRONT];
}

/**
 * Полный набор аудита по именам реестра. `areaOf` говорит, к какой области относится экран уровня 2 (по реестру) — для группы `other-*`.
 * Порядок: группы уровня 1, затем уровень 2 в порядке реестра.
 */
export function buildAuditSet(allNames: readonly string[], areaOf: (name: string) => 'admin' | 'storefront'): AuditScreen[] {
  const set: AuditScreen[] = [];
  for (const [group, names] of Object.entries(TIER1_ADMIN_GROUPS)) {
    for (const name of names) set.push({ name, group, tier: 1, themes: ['dark'] });
  }
  for (const name of TIER1_STOREFRONT) set.push({ name, group: STOREFRONT_GROUP, tier: 1, themes: ['dark', 'light'] });
  const tier1 = new Set(set.map((s) => s.name));
  for (const name of allNames) {
    if (tier1.has(name)) continue;
    const area = areaOf(name);
    set.push({ name, group: area === 'admin' ? 'other-admin' : 'other-storefront', tier: 2, themes: ['dark'] });
  }
  return set;
}

/** Сколько пар «экран × тема» в наборе. */
export const countScreenThemes = (set: readonly AuditScreen[], tier?: AuditTier): number =>
  set.filter((s) => tier === undefined || s.tier === tier).reduce((n, s) => n + s.themes.length, 0);

/** Ширины для чисел: уровень 1 — шесть, уровень 2 — три. */
export const numberWidthsFor = (tier: AuditTier): readonly number[] => (tier === 1 ? NUMBER_WIDTHS : TIER2_WIDTHS);

/** Ширины для снимков: четыре, плюс 640 и 1024 у отдельных экранов; у уровня 2 снимков нет. */
export function shotWidthsFor(name: string, tier: AuditTier): number[] {
  if (tier !== 1) return [];
  const extra = EXTRA_SHOT_WIDTH_SCREENS.includes(name);
  return [...NUMBER_WIDTHS].filter((w) => (SHOT_WIDTHS as readonly number[]).includes(w) || extra);
}

export const auditHeightFor = (width: number): number => AUDIT_HEIGHTS[width] ?? 800;

/**
 * Окна на базе `components/ui/dialog` (список из `findstr /s /n "components/ui/dialog" src\*.tsx`): файл → экраны набора, которые их показывают.
 * Пустой список — экрана нет, причина попадает в раздел «Не измерено».
 */
export const DIALOG_USERS: ReadonlyArray<{ file: string; screens: readonly string[]; reason?: string }> = [
  { file: 'src/features/admin/components/ConfirmDeleteDialog.tsx', screens: ['admin-product-edit-delete', 'admin-notifications-delete', 'admin-categories-delete', 'admin-warehouse-delete'] },
  { file: 'src/features/admin/components/CreateDemoDialog.tsx', screens: ['admin-platform-dialog-create'] },
  { file: 'src/features/admin/components/DeleteDemoDialog.tsx', screens: ['admin-platform-dialog-delete-demo'] },
  { file: 'src/features/admin/components/DeleteShopDialog.tsx', screens: ['admin-platform-dialog-delete-shop'] },
  { file: 'src/features/admin/components/HandoverDialog.tsx', screens: ['admin-platform-dialog-handover'] },
  { file: 'src/features/admin/components/TransferShopDialog.tsx', screens: ['admin-platform-dialog-transfer'] },
  { file: 'src/features/admin/components/warehouse-stock/AddStockDialog.tsx', screens: ['admin-product-edit-wh-add'] },
  { file: 'src/features/admin/components/warehouse-stock/TransferStockDialog.tsx', screens: ['admin-product-edit-wh-transfer'] },
  { file: 'src/features/admin/pages/BotConnectionPage.tsx', screens: ['admin-bot-confirm-disconnect', 'admin-bot-confirm-replace'] },
  { file: 'src/features/admin/pages/BroadcastPage.tsx', screens: ['admin-broadcast-confirm', 'admin-broadcast-leave'] },
  { file: 'src/features/admin/pages/OrdersPage.tsx', screens: ['admin-orders-wh-cancel', 'admin-orders-wh-cancel-plain'] },
  { file: 'src/features/admin/save-bar/UnsavedChangesDialog.tsx', screens: ['admin-product-edit-unsaved'] },
  { file: 'src/features/admin/warehouses/MultiWarehouseDialog.tsx', screens: ['admin-warehouses-enable'] },
  { file: 'src/features/admin/warehouses/WarehouseDialog.tsx', screens: ['admin-warehouse-add', 'admin-warehouse-edit'] },
  { file: 'src/features/storefront/components/QuickAddSheet.tsx', screens: ['storefront-home-warehouse-quickadd'] },
  { file: 'src/features/storefront/warehouses/WarehouseSwitcher.tsx', screens: ['storefront-home-warehouse-sheet'] },
];

/**
 * Потребители `ConfirmDeleteDialog` (`findstr /s /n "ConfirmDeleteDialog" src\*.tsx`, без самого компонента и тестов): файл → экраны набора,
 * на которых окно открыто. Тест сверяет список с исходниками: новое окно подтверждения без экрана — ошибка (0067, Q5).
 */
export const CONFIRM_DELETE_USERS: ReadonlyArray<{ file: string; screens: readonly string[] }> = [
  { file: 'src/features/admin/components/VariantsEditor.tsx', screens: ['admin-product-edit-delete'] },
  { file: 'src/features/admin/pages/CategoriesPage.tsx', screens: ['admin-categories-delete'] },
  { file: 'src/features/admin/pages/NotificationsPage.tsx', screens: ['admin-notifications-delete'] },
  { file: 'src/features/admin/pages/ProductEditPage.tsx', screens: ['admin-product-edit-delete-product'] },
  { file: 'src/features/admin/warehouses/WarehouseDialog.tsx', screens: ['admin-warehouse-delete'] },
];

/** Окна, которых в реестре экранов нет: попадают в «Не измерено» с причиной. С 0067 пусто: у каждого окна есть экран. */
export const DIALOGS_WITHOUT_SCREEN: ReadonlyArray<{ where: string; reason: string }> = [];
