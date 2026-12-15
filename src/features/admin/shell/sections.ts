import {
  BellRingingIcon,
  HouseIcon,
  MegaphoneIcon,
  PackageIcon,
  PaletteIcon,
  ReceiptIcon,
  RobotIcon,
  SquaresFourIcon,
  StorefrontIcon,
  WarehouseIcon,
  type Icon,
} from '@phosphor-icons/react';

export type AdminSectionKey =
  | 'home'
  | 'orders'
  | 'products'
  | 'categories'
  | 'design'
  | 'fulfillment'
  | 'store'
  | 'bot'
  | 'notifications'
  | 'broadcast';

export interface AdminSection {
  key: AdminSectionKey;
  /** Route relative to `/admin/shops/:slug`; '' is the index route. */
  to: string;
  label: string;
  /** One line under the name: the hub tiles and the «Ещё» sheet show it. */
  description: string;
  icon: Icon;
  /** Has its own slot in the phone's bottom bar; the rest live under «Ещё». */
  primary: boolean;
}

/**
 * The one list of shop sections: the sidebar, the bottom bar, the «Ещё» sheet and (next) the hub are built from it.
 * Order = frequency × urgency (design spec §3.1); descriptions are the tile texts of spec §4.2.
 */
export const ADMIN_SECTIONS: readonly AdminSection[] = [
  { key: 'home', to: '', label: 'Главная', description: 'Сводка магазина и быстрые переходы', icon: HouseIcon, primary: true },
  { key: 'orders', to: 'orders', label: 'Заказы', description: 'Новые заказы, статусы и контакты покупателей', icon: ReceiptIcon, primary: true },
  { key: 'products', to: 'products', label: 'Товары', description: 'Каталог, цены, остатки и фото', icon: PackageIcon, primary: true },
  { key: 'categories', to: 'categories', label: 'Категории', description: 'Разделы каталога и их порядок', icon: SquaresFourIcon, primary: false },
  { key: 'design', to: 'settings', label: 'Оформление', description: 'Тема, цвета и вид витрины', icon: PaletteIcon, primary: true },
  { key: 'fulfillment', to: 'fulfillment', label: 'Склады и получение', description: 'Доставка, самовывоз и точки выдачи', icon: WarehouseIcon, primary: false },
  { key: 'store', to: 'store', label: 'Магазин и контакты', description: 'Название, логотип, обложка и связь', icon: StorefrontIcon, primary: false },
  { key: 'bot', to: 'bot', label: 'Подключение бота', description: 'Бот магазина в Telegram', icon: RobotIcon, primary: false },
  { key: 'notifications', to: 'notifications', label: 'Уведомления', description: 'Сообщения о заказах в ваш чат или канал', icon: BellRingingIcon, primary: false },
  { key: 'broadcast', to: 'broadcast', label: 'Рассылка', description: 'Сообщения покупателям', icon: MegaphoneIcon, primary: false },
];

export const PRIMARY_SECTIONS: readonly AdminSection[] = ADMIN_SECTIONS.filter((s) => s.primary);
export const SECONDARY_SECTIONS: readonly AdminSection[] = ADMIN_SECTIONS.filter((s) => !s.primary);

export const shopBasePath = (slug: string): string => `/admin/shops/${slug}`;

/** Absolute link of a section (the index route has no trailing slash). */
export function sectionHref(slug: string, section: AdminSection): string {
  const base = shopBasePath(slug);
  return section.to ? `${base}/${section.to}` : base;
}

/** The part of the path under the shop (`products/42`); '' for the hub. */
function innerPath(pathname: string, slug: string): string {
  const base = shopBasePath(slug);
  const rest = pathname.startsWith(base) ? pathname.slice(base.length) : '';
  return rest.replace(/^\/+|\/+$/g, '');
}

/** The section the current path belongs to («Товары» is active on `products/:id` too); null for an unknown path. */
export function activeSection(pathname: string, slug: string): AdminSection | null {
  const first = innerPath(pathname, slug).split('/')[0] ?? '';
  return ADMIN_SECTIONS.find((s) => s.to === first) ?? null;
}

/** Where the open page sits: the top level of a section or the card of one product («products/:id»). */
export type PageKind = 'section' | 'product';

export function pageKind(pathname: string, slug: string): PageKind {
  const parts = innerPath(pathname, slug).split('/');
  return parts[0] === 'products' && parts.length > 1 ? 'product' : 'section';
}

/** The heading of the open page: the section name, «Товар»/«Новый товар» on a product card, the shop name on the hub. */
export function pageTitle(pathname: string, slug: string, shopName: string): string {
  const parts = innerPath(pathname, slug).split('/');
  if (parts[0] === 'products' && parts.length > 1) return parts[1] === 'new' ? 'Новый товар' : 'Товар';
  if (parts[0] === '') return shopName;
  return ADMIN_SECTIONS.find((s) => s.to === parts[0])?.label ?? shopName;
}

/** Visible counter of new orders: more than 99 is «99+». */
export function formatNewOrders(count: number): string {
  return count > 99 ? '99+' : String(count);
}

/**
 * Spoken name of the «Заказы» entry with a counter. It starts with the visible words and has no comma, so the name keeps the
 * visible label as it is (WCAG 2.5.3): where the label and the counter are on screen the name is built from them (see
 * `OrdersCountText`), where only the counter is shown (the folded sidebar) this string is the `aria-label`.
 */
export function ordersLabel(label: string, count: number | undefined): string {
  return count && count > 0 ? `${label} ${count} новых` : label;
}
