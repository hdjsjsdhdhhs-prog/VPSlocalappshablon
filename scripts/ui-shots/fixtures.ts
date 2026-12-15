// Тестовые и вымышленные данные харнесса. Ничего боевого: ни одной настоящей строки базы, названий тенантов или их товаров.
// Добавить таблицу — одна запись в `tables` (и `relations`, если страницы запрашивают вложения); RPC — запись в `rpc`;
// Edge-функция — запись в `functions`.
import type { CatalogStyle, CategoryStyle, HeaderStyle, TitleFont } from '../../src/domain/appearance.ts';
import { THEME_PRESETS } from '../../src/domain/theme-presets.ts';
import type { ThemeMode } from './args.ts';
import { TEST_USER_EMAIL, TEST_USER_ID } from './session.ts';
import { RpcRefusal, type Dataset, type Row, type WriteMode } from './postgrest.ts';

export const FAKE_SUPABASE_URL = 'http://127.0.0.1:54399';
export const FAKE_ANON_KEY = 'ui-shots-anon-key';

export const SHOP_ID = '11111111-1111-4111-8111-111111111111';
export const SHOP_SLUG = 'demo-shop';
const ISO = '2026-11-20T09:00:00.000Z';

/** Текущие значения «по умолчанию» до этапа 2 (тёмная — как DARK_PREMIUM_THEME; светлая — спокойная нейтральная). */
const THEMES: Record<ThemeMode, Row> = {
  dark: {
    mode: 'dark',
    radius: 14,
    background: '#0e0e10',
    foreground: '#f4f4f5',
    card: '#18181b',
    cardForeground: '#f4f4f5',
    primary: '#d4a24c',
    primaryForeground: '#141414',
    accent: '#2b2b31',
    accentForeground: '#f4f4f5',
    muted: '#232327',
    mutedForeground: '#a1a1aa',
    border: '#2e2e34',
  },
  light: {
    mode: 'light',
    radius: 14,
    background: '#f7f7f5',
    foreground: '#18181b',
    card: '#ffffff',
    cardForeground: '#18181b',
    primary: '#2f6f5e',
    primaryForeground: '#ffffff',
    accent: '#e8efe9',
    accentForeground: '#18181b',
    muted: '#efefec',
    mutedForeground: '#5b5b63',
    border: '#dcdcd6',
  },
};

export function themeConfigFor(mode: ThemeMode): Row {
  return { ...THEMES[mode] };
}

const CATEGORIES = [
  { id: 'c0000000-0000-4000-8000-000000000001', name: 'Чай', slug: 'tea', sort_order: 10, is_active: true, image_path: 'demo/category-tea.jpg' },
  { id: 'c0000000-0000-4000-8000-000000000002', name: 'Кофе', slug: 'coffee', sort_order: 20, is_active: true, image_path: 'demo/category-coffee.jpg' },
  { id: 'c0000000-0000-4000-8000-000000000003', name: 'Посуда', slug: 'tableware', sort_order: 30, is_active: true, image_path: 'demo/category-tableware.jpg' },
  { id: 'c0000000-0000-4000-8000-000000000004', name: 'Сезонное', slug: 'seasonal', sort_order: 40, is_active: false, image_path: null },
] as const;

export const TEA_CATEGORY_ID = CATEGORIES[0].id;
const [TEA, COFFEE, WARE, SEASONAL] = CATEGORIES.map((c) => c.id) as [string, string, string, string];

interface VariantSeed {
  flavor?: string;
  color?: string;
  stock: number;
  active?: boolean;
}
interface ProductSeed {
  n: number;
  category: string;
  name: string;
  description: string;
  price: number;
  discount?: number;
  published?: boolean;
  archived?: boolean;
  variants: VariantSeed[];
  images: number;
  /** Порядок на витрине; без значения — по месту в списке (шаг 10). Нужен только дополнительным товарам сценария `catalog`. */
  sort?: number;
}

const pid = (n: number) => `p0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
/** Идентификатор товара каталога по номеру (для экранов, которые открывают конкретный товар). */
export const productIdOf = pid;
const vid = (n: number, i: number) => `v0000000-0000-4000-8000-${String(n * 10 + i).padStart(12, '0')}`;
const iid = (n: number, i: number) => `i0000000-0000-4000-8000-${String(n * 10 + i).padStart(12, '0')}`;

const PRODUCTS: ProductSeed[] = [
  {
    n: 1,
    category: TEA,
    name: 'Чай зелёный листовой, 100 г',
    description: 'Нежный листовой чай с мягким травяным вкусом. Заваривать водой 80 °C, 2–3 минуты.',
    price: 59000,
    discount: 49000,
    variants: [{ flavor: 'Жасмин', stock: 24 }, { flavor: 'Сенча', stock: 2 }, { flavor: 'Мята', stock: 0 }],
    images: 3,
  },
  {
    n: 2,
    category: TEA,
    name: 'Чай чёрный с бергамотом, 100 г',
    description: 'Плотный чёрный чай с ароматом бергамота.',
    price: 45000,
    variants: [{ flavor: 'Классический', stock: 40 }],
    images: 2,
  },
  {
    n: 3,
    category: COFFEE,
    name: 'Кофе в зёрнах, свежая обжарка, 250 г',
    description: 'Средняя обжарка, ноты шоколада и орехов.',
    price: 89000,
    variants: [{ flavor: 'Арабика', stock: 15 }, { flavor: 'Смесь', stock: 8 }],
    images: 2,
  },
  {
    n: 4,
    category: COFFEE,
    name: 'Кофе молотый для турки, 200 г',
    description: 'Мелкий помол, насыщенный вкус.',
    price: 69000,
    variants: [{ flavor: 'Классический', stock: 0 }],
    images: 1,
  },
  {
    n: 5,
    category: WARE,
    name: 'Чашка керамическая, 300 мл',
    description: 'Керамика с матовой глазурью, подходит для посудомоечной машины.',
    price: 39000,
    variants: [{ color: 'Белый', stock: 12 }, { color: 'Графит', stock: 0 }, { color: 'Песочный', stock: 5 }],
    images: 3,
  },
  {
    n: 6,
    category: WARE,
    name: 'Заварочный чайник стеклянный, 600 мл',
    description: 'Колба из жаропрочного стекла с ситечком.',
    price: 129000,
    published: false,
    variants: [{ stock: 6 }],
    images: 1,
  },
  {
    n: 7,
    category: WARE,
    name: 'Набор для чайной церемонии',
    description: 'Снят с продажи.',
    price: 249000,
    archived: true,
    variants: [{ stock: 3 }],
    images: 1,
  },
  {
    n: 8,
    category: TEA,
    name: 'Подарочный набор «Утро в горах»: чай, кофе, мёд и керамическая кружка ручной работы в коробке',
    description: 'Набор для подарка: две пачки чая, пачка кофе, баночка мёда и кружка. Упаковывается в коробку с лентой.',
    price: 349000,
    variants: [{ stock: 9 }],
    images: 2,
  },
  {
    n: 9,
    category: COFFEE,
    name: 'Мёд липовый, 250 г',
    description: 'Светлый густой мёд.',
    price: 35000,
    variants: [{ stock: 30 }, { flavor: 'С орехами', stock: 1, active: false }],
    images: 1,
  },
  // 10–11 — для экрана «Товары»; оба скрыты (на витрину не попадают), 10 — ещё и в неактивной категории «Сезонное».
  {
    n: 10,
    category: SEASONAL,
    name: 'Новогодний подарочный набор «Чаепитие у ёлки»: чай, пряности, сухофрукты и глиняная чашка ручной работы',
    description: 'Сезонный набор.',
    price: 459000,
    discount: 399000,
    published: false,
    variants: [{ flavor: 'Чёрный', stock: 6 }, { flavor: 'Зелёный', stock: 0 }],
    images: 0,
  },
  {
    n: 11,
    category: WARE,
    name: 'Деревянная подставка под чайник',
    description: 'Без вариантов.',
    price: 59000,
    published: false,
    variants: [],
    images: 0,
  },
];

export const FIXTURE_PRODUCT_ID = pid(1);
/** «Чашка керамическая»: три варианта (остатки 12 / 0 / 5) и три фото; в сценарии `editProduct: 'rich'` её последний вариант выключен. */
export const RICH_PRODUCT_ID = pid(5);
export const FIXTURE_VARIANT_ID = vid(1, 0);

function stockStatus(quantity: number): string {
  return quantity <= 0 ? 'out_of_stock' : quantity <= 2 ? 'low_stock' : 'in_stock';
}

/** Номер дополнительного товара «в наличии по фильтру витрины, но все варианты закончились» (см. `STALE_LISTING_IDS`). */
const SOLD_OUT_VISIBLE_N = 23;

/**
 * Дополнительные товары сценариев `storefront.products` (0036): `varied` — четыре товара впереди списка (длинное название со скидкой,
 * без фото, «Нет в наличии», скидка с длинными ценами), `many` — они же и ещё 16 обычных, всего 26 на витрине (больше одной страницы
 * в 20 товаров: появляется «Показать ещё»). Без сценария список прежний.
 */
function extraProducts(kind: 'varied' | 'many' | undefined): ProductSeed[] {
  if (!kind) return [];
  const varied: ProductSeed[] = [
    {
      n: 21,
      sort: 1,
      category: TEA,
      name: 'Электроэнцефалографистка — подарочный набор из редких чаёв и керамической посуды ручной работы в коробке',
      description: 'Набор для подарка.',
      price: 349000,
      discount: 299000,
      variants: [{ flavor: 'Классический', stock: 9 }],
      images: 2,
    },
    { n: 22, sort: 2, category: COFFEE, name: 'Чашка без фото', description: 'Нет фотографии.', price: 39000, variants: [{ color: 'Белый', stock: 12 }], images: 0 },
    // Остатков нет ни у одного варианта: на витрину такой товар попадает только из устаревшего ответа (см. `STALE_LISTING_IDS`).
    { n: SOLD_OUT_VISIBLE_N, sort: 3, category: TEA, name: 'Чай улун, весенний сбор', description: 'Закончился.', price: 79000, variants: [{ flavor: 'Классический', stock: 0 }, { flavor: 'Молочный', stock: 0 }], images: 1 },
    {
      n: 24,
      sort: 4,
      category: WARE,
      name: 'Набор посуды на шесть персон',
      description: 'Скидка с длинными ценами.',
      price: 1249000,
      discount: 999000,
      variants: [{ color: 'Графит', stock: 4 }],
      images: 1,
    },
  ];
  if (kind === 'varied') return varied;
  const categories = [TEA, COFFEE, WARE];
  const regular: ProductSeed[] = Array.from({ length: 16 }, (_, i) => ({
    n: 30 + i,
    sort: 100 + i,
    category: categories[i % 3]!,
    name: `Товар каталога № ${i + 1}`,
    description: 'Обычный товар для длинного списка.',
    price: 30000 + i * 1000,
    variants: [{ stock: 10 }],
    images: 1,
  }));
  return [...varied, ...regular];
}

/** Товары, которые «в наличии» для фильтра витрины (`in_stock`), хотя все их варианты закончились: так воспроизводится устаревший ответ. */
function staleListingIds(extra: readonly ProductSeed[]): Set<string> {
  return new Set(extra.filter((p) => p.n === SOLD_OUT_VISIBLE_N).map((p) => pid(p.n)));
}

function buildCatalog(extra: readonly ProductSeed[] = []) {
  const products: Row[] = [];
  const variants: Row[] = [];
  const images: Row[] = [];
  [...PRODUCTS, ...extra].forEach((p, index) => {
    products.push({
      id: pid(p.n),
      shop_id: SHOP_ID,
      category_id: p.category,
      name: p.name,
      description: p.description,
      base_price_minor: p.price,
      discount_price_minor: p.discount ?? null,
      is_published: p.published ?? true,
      is_featured: false,
      archived_at: p.archived ? ISO : null,
      sort_order: p.sort ?? (index + 1) * 10,
      seed_key: null,
      created_at: `2026-11-${String(10 + (index % 20)).padStart(2, '0')}T09:00:00.000Z`,
      updated_at: ISO,
    });
    p.variants.forEach((v, i) => {
      variants.push({
        id: vid(p.n, i),
        shop_id: SHOP_ID,
        product_id: pid(p.n),
        flavor: v.flavor ?? null,
        color: v.color ?? null,
        sku: null,
        price_override_minor: null,
        stock_quantity: v.stock,
        stock_status: stockStatus(v.stock),
        is_active: v.active ?? true,
        sort_order: (i + 1) * 10,
        seed_key: null,
        created_at: ISO,
        updated_at: ISO,
      });
    });
    for (let i = 0; i < p.images; i += 1) {
      images.push({
        id: iid(p.n, i),
        shop_id: SHOP_ID,
        product_id: pid(p.n),
        storage_path: `demo/product-${p.n}-${i + 1}.jpg`,
        is_primary: i === 0,
        sort_order: i * 10,
        alt_text: p.name,
        seed_key: null,
        created_at: ISO,
      });
    }
  });
  return { products, variants, images };
}

interface OrderSeed {
  n: number;
  status: string;
  test?: boolean;
  method: 'delivery' | 'pickup';
  customer: string;
  username: string | null;
  phone: string | null;
  address: string | null;
  comment: string | null;
  items: Array<{ product: number; variant: number; qty: number; price: number; was?: number }>;
}

const ORDERS: OrderSeed[] = [
  {
    n: 1042,
    status: 'new',
    method: 'delivery',
    customer: 'Анна',
    username: 'anna_demo',
    phone: null,
    address: 'Москва, ул. Образцовая, д. 5, кв. 12',
    comment: 'Позвоните за час до доставки',
    items: [
      { product: 1, variant: 0, qty: 2, price: 49000, was: 59000 },
      { product: 5, variant: 0, qty: 1, price: 39000 },
    ],
  },
  { n: 1041, status: 'new', test: true, method: 'pickup', customer: 'Тестовый покупатель', username: null, phone: null, address: null, comment: null, items: [{ product: 9, variant: 0, qty: 1, price: 35000 }] },
  {
    n: 1040,
    status: 'confirmed',
    method: 'delivery',
    customer: 'Игорь',
    username: 'igor_demo',
    phone: null,
    address: 'Санкт-Петербург, Тестовый проспект, 18',
    comment: null,
    items: [{ product: 3, variant: 0, qty: 1, price: 89000 }, { product: 2, variant: 0, qty: 2, price: 45000 }],
  },
  { n: 1039, status: 'ready', method: 'pickup', customer: 'Мария', username: null, phone: null, address: null, comment: 'Заберу после шести', items: [{ product: 8, variant: 0, qty: 1, price: 349000 }] },
  { n: 1038, status: 'completed', method: 'pickup', customer: 'Олег', username: 'oleg_demo', phone: null, address: null, comment: null, items: [{ product: 5, variant: 2, qty: 2, price: 39000 }] },
  { n: 1037, status: 'cancelled', method: 'delivery', customer: 'Елена', username: null, phone: null, address: 'Казань, ул. Примерная, 3', comment: null, items: [{ product: 4, variant: 0, qty: 1, price: 69000 }] },
];

function buildOrders() {
  const orders: Row[] = [];
  const items: Row[] = [];
  ORDERS.forEach((o, index) => {
    const total = o.items.reduce((sum, i) => sum + i.price * i.qty, 0);
    const id = `o0000000-0000-4000-8000-${String(o.n).padStart(12, '0')}`;
    orders.push({
      id,
      shop_id: SHOP_ID,
      order_number: o.n,
      status: o.status,
      is_test: o.test ?? false,
      currency: 'RUB',
      total_minor: total,
      customer_tg_id: 1000 + o.n,
      customer_snapshot: { username: o.username, first_name: o.customer },
      contact_name: null,
      contact_phone: o.phone,
      fulfillment_method: o.method,
      delivery_address: o.address,
      comment: o.comment,
      idempotency_key: `ui-shots-${o.n}`,
      request_hash: `ui-shots-${o.n}`,
      stock_state: 'reserved',
      // Чем меньше номер в списке, тем новее заказ: самый свежий — №1042.
      created_at: new Date(Date.UTC(2026, 11, 2, 15, 20) - index * 4 * 3600_000).toISOString(),
      updated_at: ISO,
    });
    o.items.forEach((i, k) => {
      const seed = PRODUCTS.find((p) => p.n === i.product)!;
      const v = seed.variants[i.variant]!;
      items.push({
        id: `t0000000-0000-4000-8000-${String(o.n * 10 + k).padStart(12, '0')}`,
        shop_id: SHOP_ID,
        order_id: id,
        product_id: pid(i.product),
        variant_id: vid(i.product, i.variant),
        product_name: seed.name,
        variant_label: [v.flavor, v.color].filter(Boolean).join(' · '),
        flavor: v.flavor ?? null,
        color: v.color ?? null,
        quantity: i.qty,
        unit_price_minor: i.price,
        original_unit_price_minor: i.was ?? null,
        line_total_minor: i.price * i.qty,
        created_at: ISO,
      });
    });
  });
  return { orders, items };
}

export interface CartSeedLine {
  variantId: string;
  productId: string;
  name: string;
  variantLabel: string;
  unitPriceMinor: number;
  originalUnitPriceMinor: number | null;
  imagePath: string | null;
  quantity: number;
  maxQuantity: number;
}

export interface Fixtures {
  shop: Row;
  dataset: Dataset;
  /** Содержимое корзины для экрана storefront-cart. */
  cartLines: CartSeedLine[];
  /** Ответы Edge-функций: имя → (тело запроса) → JSON. */
  functions: Record<string, (body: Record<string, unknown>) => unknown>;
  /** Что отвечает Supabase Auth на вход и второй фактор (0056); без сценария — только чтение пользователя без факторов. */
  auth: AuthScenario;
}

/**
 * Сценарий Supabase Auth для экранов входа и второго фактора (0056).
 * - `factors: 'verified'` — у пользователя один подтверждённый TOTP-фактор (его читает `mfa.listFactors`; в сессию он кладётся через `ScreenDef.mock`);
 * - `signIn: 'invalid'` — `/auth/v1/token` отвечает 400 `invalid_credentials` («Неверный email или пароль.»);
 * - `verify: 'fail'` — проверка кода (`/factors/<id>/verify`) отвечает 400.
 * Настройка нового фактора (`POST /auth/v1/factors`) отвечает всегда: QR — маленький svg, ключ — вымышленный `TEST_TOTP_SECRET`.
 */
export interface AuthScenario {
  factors?: 'verified';
  signIn?: 'invalid';
  verify?: 'fail';
}

/** Вымышленный ключ TOTP экранов MFA: настоящих ключей в харнессе нет. */
export const TEST_TOTP_SECRET = 'JBSWY3DPEHPK3PXP';

const NOT_CONNECTED_NOTIFICATIONS = {
  configured: false,
  enabled: false,
  token_hint: null,
  bot_username: null,
  chat_id: null,
  chat_title: null,
  chat_type: null,
  status: 'unverified',
  last_error: null,
  last_checked_at: null,
  updated_at: null,
  queue: { pending: 0, sent: 0, dead: 0 },
};

/** Обработчик Edge-функции вернул это: подменённый сервер отвечает ошибкой `{ error: { code } }` с таким статусом. */
export class FunctionFailure {
  constructor(
    readonly status: number,
    readonly code: string,
    /** Попадает в `error.details`: так сервер сообщает подробности (например, `{ host }` конфликта вебхука). */
    readonly details?: unknown,
  ) {}
}

/**
 * Сценарии хаба и листа «Ещё». Без значения — прежний вид: бот, уведомления и рассылка не подключены.
 * - `connected` — бот и уведомления подключены, рассылка уже была;
 * - `new-shop` — пустой магазин: ни товаров, ни категорий, ни заказов, контакты и способы получения не заполнены;
 * - `manager` — те же данные, что у `connected`, но роль «менеджер»: функции бота, уведомлений и рассылки отвечают `forbidden`.
 */
export type HubScenario = 'connected' | 'new-shop' | 'manager';

/**
 * Сценарии «Мои магазины» (0055). Без значения — один магазин, как у остальных экранов.
 * - `three` — три магазина: опубликованный (владелец), предпросмотр + DEMO (владелец), опубликованный (менеджер);
 * - `empty` / `error` / `loading` — список пуст / чтение отвечает 500 / чтение не отвечает (скелетоны);
 * - `long-names` — названия ≥ 50 знаков: одно слово без пробелов и фраза с пробелами, плюс обычный магазин;
 * - `twelve` — двенадцать магазинов (разные режимы и роли);
 * - `manager` — два магазина, оба с ролью менеджера;
 * - `admin` — три магазина и тестовый пользователь — администратор платформы (сессия `aal2`: `ScreenDef.aal`);
 * - `admin-empty` — администратор без собственных магазинов.
 * Для `admin` и `admin-empty` отвечает и список «Все магазины платформы» (функция `platform-admin`, действие `list`).
 */
export type MyShopsScenario = 'three' | 'empty' | 'error' | 'loading' | 'long-names' | 'twelve' | 'manager' | 'admin' | 'admin-empty';

/** Покупатель с длинными именем (60 знаков, слова с дефисами) и @username (32 знака) для экрана «Заказы» (0050). */
export const LONG_BUYER_NAME = 'Александра-Екатерина Константиновна-Вознесенская Мелентьевская'.slice(0, 60);
export const LONG_BUYER_USERNAME = 'very_long_telegram_username_0032';

/** Сценарии экрана поверх обычных данных. */
export interface FixtureOptions {
  /**
   * «Заказы» на телефоне (0050). Без значения — заказы как всегда (экран `admin-orders` не меняется). `phone` — у заказа №1042 есть телефон
   * (рядом с @username); `contacts` — разные сочетания контактов: №1042 длинное имя (60) + @username (32) + телефон, №1041 только @username,
   * №1040 только телефон, №1039 без имени и без контактов («Покупатель»); `none` — заказов нет вовсе; `pending` — чтение заказов не отвечает
   * (на экране скелеты загрузки).
   */
  ordersView?: 'phone' | 'contacts' | 'none' | 'pending';
  /** Что отвечает PATCH магазина («Сохранить» на «Оформлении»): apply (по умолчанию) — меняет строку в памяти, fail — 500, hold — задерживает ответ. */
  shopPatch?: WriteMode;
  hub?: HubScenario;
  /**
   * «Новый товар»: `variants-fail` — товар записывается, а пакетная вставка вариантов отвечает 500 (черновик остаётся на месте,
   * панель «Не сохранилось», товар уже создан); `created` — записываются и товар, и варианты (дальше работает сценарий `warehouses`:
   * запись остатков по складам может отвечать успехом или отказом). Без значения любая вставка — «не подменено».
   */
  newProduct?: 'variants-fail' | 'created';
  /** Карточка товара: `rich` — у «Чашки» выключен вариант «Песочный» (есть неактивный, с остатком 0 и больше нуля, три фото). Витрину и остальные экраны не касается. */
  editProduct?: 'rich';
  /**
   * Удаление товара и варианта: `has-orders` — сервер отказывает, потому что товар и вариант уже есть в заказах (`product_has_orders`,
   * `variant_has_orders`, 2 заказа): в окне видна причина и запасная кнопка («Отправить в архив», «Выключить вариант»).
   * Без значения удаление не подменено (окно можно открыть, но не подтвердить).
   */
  deleteRefusal?: 'has-orders';
  /**
   * «Уведомления»: `connected` — подключены (бот, получатель, очередь с неотправленными), «Сохранить» отвечает успехом;
   * `save-refused` — то же, но сервер отказывает при сохранении (`bot_cannot_post`, 400): в панели «Не сохранилось: …».
   * Без значения — как раньше (не подключены; на хабе зависит от `hub`).
   */
  notifications?: 'connected' | 'save-refused';
  /**
   * «Подключение бота»: `connected` — бот подключён (`@demo_shop_bot`, токен-заглушка, адрес витрины, приветствие по умолчанию),
   * «Сохранить» отвечает успехом (возвращает сохранённое, ссылка менеджера нормализуется); `save-refused` — то же, но сервер отказывает
   * при сохранении (`too_many_custom_emoji`, 400); `conflict` — бот не подключён, а «Подключить бота» отвечает 409 `webhook_conflict`
   * (бот уже подключён к другому сервису). Без значения — как раньше (не подключён; на хабе зависит от `hub`).
   */
  bot?: 'connected' | 'save-refused' | 'conflict';
  /**
   * «Рассылка»: `ready` — бот `@demo_shop_bot` подключён, получателей 128 (отписались 4, заблокировали 3), в истории две рассылки
   * (завершённая с неудачами — есть «Повторить неудачные» — и остановленная), «Отправить» запускает рассылку; `sending` — то же, но идёт
   * рассылка (карточка прогресса, панель отключена); `start-refused` — как `ready`, но запуск отвечает 502 `telegram_unavailable`.
   * Без значения — как раньше (бот не подключён). Экраны со сценарием фиксируют время браузера (`fixedTime`): даты в истории и окно повтора
   * (48 часов) не зависят от дня съёмки.
   */
  broadcast?: 'ready' | 'sending' | 'start-refused';
  /**
   * «Оформление»: какая тема у магазина. Без значения — прежние цвета (старое золото = готовая «Тёмное золото», скругление 14);
   * `light` — «Белый графит»; `custom` — «Лёд» с рукой правленым основным цветом и основой `dark-ice` в `settings.appearance`;
   * `sharp` — «Тёмное золото» с прямыми углами (радиус 0); `lowcontrast` — золото, у которого подпись на кнопках совпала с цветом кнопок;
   * `wide` — «Тёмное золото» с большим скруглением (радиус 28). `sharp` и `wide` берут цвета выбранной темы снимка (dark/light),
   * меняется только радиус: так витрину можно снять и тёмной, и светлой.
   */
  design?: DesignScenario;
  /**
   * Витрина (0034): шапка, шрифт названия и обложка — независимо от `design` (тема и радиус остаются от него и от темы снимка).
   * `header`/`titleFont` пишутся в `settings.appearance`; `cover`: `none` — без обложки, `light` — почти белая заглушка, `dark` — почти
   * чёрная (читаемость названия на подложке); `longName` — название ~60 знаков с 24-буквенным словом и описание на три строки.
   */
  storefront?: StorefrontScenario;
  /**
   * «Оформление» (0037): значения вариантов витрины, которые магазин уже сохранил в `settings.appearance` (шапка, шрифт названия, категории,
   * каталог) — на экране выбраны они, а не умолчания. Независимо от `design` и `storefront`: тема и радиус остаются от `design`.
   */
  settingsAppearance?: Partial<Record<'header' | 'categories' | 'catalog' | 'titleFont', string>>;
  /**
   * «Склады» (0045). Без значения — у магазина опция «Несколько складов» выключена, таблицы `shop_warehouses` и функций складов в подмене
   * НЕТ: любой запрос к ним на таком экране попадёт в «неподменённые» и уронит снимок (так проверяется, что у магазина без опции
   * новых запросов не появилось).
   */
  warehouses?: WarehouseScenario;
  /** «Мои магазины» (0055): какие магазины у тестового пользователя и кто он. Без значения — один магазин, как у остальных экранов. */
  myShops?: MyShopsScenario;
  /** Вход и второй фактор (0056): что отвечает Supabase Auth. Без значения — как прежде (чтение пользователя, выход). */
  auth?: AuthScenario;
  /** «Все магазины платформы» (0057): набор магазинов и состояние списка. Тестовый пользователь — администратор платформы (кроме `denied`). */
  platform?: PlatformScenario;
}

export interface WarehouseScenario {
  /**
   * Состав: `three` — «Основной склад», «Склад на Заводской», «Склад в центре» (отключён, остаток 0); `five` — ещё «Склад на Садовой» и
   * отключённый «Склад у вокзала» (пять с отключёнными); `long` — первый склад с названием в 60 знаков без пробелов и адресом в 200;
   * `empty` — складов нет; `long5` — пять складов, названия по 60 знаков без пробелов (два из них отключены); `five-active` — те же
   * пять, что в `five`, но все включены (в разбивке остатка по складам видно «ещё 2»; остатки списка лежат только на первых двух).
   */
  set: 'three' | 'five' | 'long' | 'long5' | 'five-active' | 'empty';
  /** Опция магазина (`multi_warehouse`): по умолчанию включена; `false` — выключена, но склады в таблице есть (повторное включение). */
  enabled?: boolean;
  /** Чтение складов: `fail` — ответ 500 («Не удалось загрузить склады»), `hold` — без ответа (скелетон). */
  read?: 'fail' | 'hold';
  /**
   * Ответы функций, которые меняют склады: без значения — успех; `open-orders` — выключение отвечает `open_warehouse_orders` ({count: 3});
   * `name-taken` — создание и правка отвечают `warehouse_name_taken`.
   */
  write?: 'open-orders' | 'name-taken' | 'insufficient' | 'fail';
  /**
   * Остатки по складам (0046). Без значения — как в 0045 (по складам лежит остаток двух вариантов других товаров, для списка складов).
   * `editor` — остатки трёх вариантов товара экрана `admin-product-edit` («Жасмин», «Сенча», «Мята»): сумма по активным складам равна
   * итогу варианта в каталоге (24 / 2 / 0), на отключённом складе лежит остаток, который не продаётся.
   * `list` (0048) — остатки вариантов всех товаров списка «Товары»: итог по активным складам равен итогу варианта в каталоге; «Склад на
   * Заводской» пуст у «Кофе в зёрнах» и у кофе для турки, у кофе для турки нет остатка нигде; на отключённом «Склад в центре» лежит остаток
   * чая «Жасмин» (не продаётся и не в итоге).
   */
  stockSet?: 'editor' | 'list';
  /**
   * Склад у заказов (0049). Без значения — заказы без склада (как всегда). `by-warehouse`: №1042 и №1038 — «Основной склад», №1040 и №1037 —
   * склад 2, **в снимке со старым именем** «Склад на Северной» (живой склад уже называется «Склад на Заводской»), №1039 — склад 3
   * (отключён), №1041 (тестовый, новый) — без склада. `long` — то же, но у №1042 в снимке название в 60 знаков без пробелов и адрес в 200.
   */
  orders?: 'by-warehouse' | 'long';
}

export const warehouseId = (n: number) => WH(n);

/**
 * Корзина для экранов «корзина по складу» (0053), строки как в `localStorage`: три позиции, собранные на складе 1. На складе 2 («differs») из них
 * «Жасмин» — 2 шт. («мало»: 3 → 2), «Белая чашка» — нет строки (убирается), «Арабика» — 6 шт. («есть»: без изменений).
 */
export function fitCartLines(): CartSeedLine[] {
  const line = (p: number, v: number, name: string, variantLabel: string, unitPriceMinor: number, originalUnitPriceMinor: number | null, quantity: number): CartSeedLine => ({
    variantId: vid(p, v),
    productId: pid(p),
    name,
    variantLabel,
    unitPriceMinor,
    originalUnitPriceMinor,
    imagePath: `demo/product-${p}-1.jpg`,
    quantity,
    maxQuantity: 99,
  });
  return [
    line(1, 0, PRODUCTS[0]!.name, 'Жасмин', 49000, 59000, 3),
    line(5, 0, PRODUCTS[4]!.name, 'Белый', 39000, null, 1),
    line(3, 0, PRODUCTS[2]!.name, 'Арабика', 89000, null, 1),
  ];
}
/** Ключи `localStorage` корзины магазина и её склада (как в `cart-store.ts` и `cart-warehouse.ts`). */
export const CART_STORAGE_KEY = `tma-cart:v1:${SHOP_ID}`;
export const CART_WAREHOUSE_STORAGE_KEY = `tma-cart-warehouse:v1:${SHOP_ID}`;
const WH = (n: number) => `w0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
export const LONG_WAREHOUSE_NAME = 'Центральныйраспределительныйскладкрупногабаритныхтоваровбезпробелов'.slice(0, 60);
export const LONG_WAREHOUSE_ADDRESS = 'Улицаоченьдлинногоназваниябезпробеловдомстроениекорпус'.repeat(4).slice(0, 200);

interface WarehouseSeed {
  n: number;
  name: string;
  address: string | null;
  description: string | null;
  active: boolean;
  /** Остаток по складу: к варианту «Жасмин» чая (v1.0) и кофе «Арабика» (v3.0). */
  stock: [number, number];
}

const FIVE_SEEDS: WarehouseSeed[] = [
  { n: 1, name: 'Основной склад', address: 'ул. Ленина, 1', description: 'ежедневно 10:00–20:00', active: true, stock: [100, 28] },
  { n: 2, name: 'Склад на Заводской', address: 'ул. Заводская, 14', description: 'пн–сб 09:00–19:00', active: true, stock: [54, 0] },
  { n: 3, name: 'Склад в центре', address: 'пр. Мира, 7', description: 'ежедневно 11:00–21:00', active: false, stock: [0, 0] },
  { n: 4, name: 'Склад на Садовой', address: 'ул. Садовая, 3', description: null, active: true, stock: [12, 0] },
  { n: 5, name: 'Склад у вокзала', address: 'Привокзальная пл., 2', description: 'пн–пт 08:00–18:00', active: false, stock: [0, 0] },
];

const WAREHOUSE_SEEDS: Record<WarehouseScenario['set'], WarehouseSeed[]> = {
  three: [
    { n: 1, name: 'Основной склад', address: 'ул. Ленина, 1', description: 'ежедневно 10:00–20:00', active: true, stock: [100, 28] },
    { n: 2, name: 'Склад на Заводской', address: 'ул. Заводская, 14', description: 'пн–сб 09:00–19:00', active: true, stock: [54, 0] },
    { n: 3, name: 'Склад в центре', address: 'пр. Мира, 7', description: 'ежедневно 11:00–21:00', active: false, stock: [0, 0] },
  ],
  five: FIVE_SEEDS,
  'five-active': FIVE_SEEDS.map((s) => ({ ...s, active: true })),
  long: [
    { n: 1, name: LONG_WAREHOUSE_NAME, address: LONG_WAREHOUSE_ADDRESS, description: 'ежедневно 10:00–20:00', active: true, stock: [100, 28] },
    { n: 2, name: 'Склад на Заводской', address: 'ул. Заводская, 14', description: 'пн–сб 09:00–19:00', active: true, stock: [54, 0] },
    { n: 3, name: 'Склад в центре', address: 'пр. Мира, 7', description: null, active: false, stock: [0, 0] },
  ],
  long5: [
    { n: 1, name: LONG_WAREHOUSE_NAME, address: null, description: null, active: true, stock: [100, 28] },
    { n: 2, name: 'Северныйпромышленныйскладоптовойторговлисбольшимкоэффициентом'.slice(0, 60), address: null, description: null, active: true, stock: [54, 0] },
    { n: 3, name: 'Южныйраспределительныйцентрмелкооптовыхпоставокбезпробеловвназвании'.slice(0, 60), address: null, description: null, active: false, stock: [0, 0] },
    { n: 4, name: 'Восточныйпунктвыдачизаказовиприёмавозвратовсдополнительнымиуслугами'.slice(0, 60), address: null, description: null, active: true, stock: [12, 0] },
    { n: 5, name: 'Западныйлогистическийкомплексдляхраненияикомплектациитоваров'.slice(0, 60), address: null, description: null, active: false, stock: [0, 0] },
  ],
  empty: [],
};

/**
 * Остатки сценария `stockSet: 'editor'`: номер склада → остаток вариантов «Жасмин», «Сенча», «Мята» товара экрана `admin-product-edit`.
 * Активные склады (1, 2, 4) дают итоги каталога 24 / 2 / 0; на отключённых (3, 5) лежит остаток, который не продаётся.
 */
const EDITOR_STOCK: Record<number, [number, number, number]> = {
  1: [14, 0, 0],
  2: [10, 2, 0],
  3: [6, 0, 0],
  4: [0, 0, 0],
  5: [3, 0, 0],
};

/**
 * Остатки сценария `stockSet: 'list'`: «номер товара.номер варианта» → номер склада → остаток (варианты как в `PRODUCTS`). Итог по складам 1 и 2
 * (активные в наборах `three` и `five`) равен остатку варианта в каталоге; склад 3 (отключён) хранит 6 шт. чая «Жасмин».
 */
const LIST_STOCK: Record<string, Record<number, number>> = {
  '1.0': { 1: 14, 2: 10, 3: 6 },
  '1.1': { 2: 2 },
  '2.0': { 1: 25, 2: 15 },
  '3.0': { 1: 15 },
  '3.1': { 1: 8 },
  '5.0': { 1: 8, 2: 4 },
  '5.2': { 1: 5 },
  '6.0': { 1: 6 },
  '7.0': { 1: 3 },
  '8.0': { 1: 4, 2: 5 },
  '9.0': { 1: 30 },
  '9.1': { 1: 1 },
  '10.0': { 2: 6 },
};

/** Склады, остатки по ним и ответы функций сценария `warehouses`. */
function buildWarehouses(shopId: string, scenario: WarehouseScenario) {
  const seeds = WAREHOUSE_SEEDS[scenario.set];
  const rows: Row[] = seeds.map((s, i) => ({
    id: WH(s.n),
    shop_id: shopId,
    name: s.name,
    address: s.address,
    description: s.description,
    sort_order: i,
    is_active: s.active,
    created_at: ISO,
    updated_at: ISO,
  }));
  const editorVariants = [vid(1, 0), vid(1, 1), vid(1, 2)];
  const stock: Row[] =
    scenario.stockSet === 'editor'
      ? seeds.flatMap((s) =>
          editorVariants.flatMap((variant, k) => {
            const quantity = EDITOR_STOCK[s.n]?.[k] ?? 0;
            return quantity > 0 ? [{ variant_id: variant, warehouse_id: WH(s.n), quantity }] : [];
          }),
        )
      : scenario.stockSet === 'list'
        ? seeds.flatMap((s) =>
            // В наборе «five-active» склады 3 и 5 включены, но ничего не хранят: итог по складам остаётся равным итогу в каталоге.
            scenario.set === 'five-active' && (s.n === 3 || s.n === 5)
              ? []
              : Object.entries(LIST_STOCK).flatMap(([key, byWarehouse]) => {
                  const quantity = byWarehouse[s.n] ?? 0;
                  const [p, v] = key.split('.').map(Number) as [number, number];
                  return quantity > 0 ? [{ variant_id: vid(p, v), warehouse_id: WH(s.n), quantity }] : [];
                }),
          )
      : seeds.flatMap((s) =>
          [vid(1, 0), vid(3, 0)].flatMap((variant, k) => (s.stock[k]! > 0 ? [{ variant_id: variant, warehouse_id: WH(s.n), quantity: s.stock[k]! }] : [])),
        );
  const stockWrite = (variantId: unknown): Row | RpcRefusal => {
    if (scenario.write === 'insufficient') return new RpcRefusal('insufficient_stock', { available: 3 });
    if (scenario.write === 'fail') return new RpcRefusal('stock_write_refused');
    return { variant_id: variantId as string, stock_quantity: 24 };
  };
  const rpc: Dataset['rpc'] = {
    admin_variant_warehouse_stock: () => stock,
    admin_set_variant_warehouse_stock: (args) => stockWrite(args.p_variant_id),
    admin_add_variant_warehouse_stock: (args) => stockWrite(args.p_variant_id),
    admin_transfer_variant_stock: (args) => stockWrite(args.p_variant_id),
    admin_set_multi_warehouse: (args) =>
      scenario.write === 'open-orders' && args.p_enabled === false
        ? new RpcRefusal('open_warehouse_orders', { count: 3 })
        : { shop_id: shopId, multi_warehouse: args.p_enabled, changed: true },
    admin_upsert_warehouse: (args) =>
      scenario.write === 'name-taken'
        ? new RpcRefusal('warehouse_name_taken')
        : {
            id: args.p_warehouse_id ?? WH(90),
            shop_id: shopId,
            name: args.p_name,
            address: args.p_address || null,
            description: args.p_description || null,
            sort_order: seeds.length,
            is_active: true,
          },
    admin_set_warehouse_active: (args) => ({ id: args.p_warehouse_id, is_active: args.p_active }),
    admin_delete_warehouse: () => null,
    admin_reorder_warehouses: () => null,
  };
  return { rows, rpc };
}

export interface StorefrontScenario {
  header?: HeaderStyle;
  titleFont?: TitleFont;
  cover?: 'none' | 'light' | 'dark';
  longName?: boolean;
  /** Вид категорий (0035): пишется в `settings.appearance.categories`. */
  categories?: CategoryStyle;
  /** Много категорий (14): длинные названия, одна без фото, одна — одним словом из 27 букв; первые три — штатные «Чай», «Кофе», «Посуда». */
  manyCategories?: boolean;
  /** Вид каталога (0036): пишется в `settings.appearance.catalog`. */
  catalog?: CatalogStyle;
  /**
   * Товары для видов каталога (0036): `varied` — к штатным добавляются четыре товара впереди списка (длинное название со скидкой, без фото,
   * «Нет в наличии», скидка с длинными ценами); `many` — они же и ещё 16 обычных (26 на витрине, «Показать ещё»). Без значения — прежний список.
   */
  products?: 'varied' | 'many';
  /** DEMO-магазин (0039): `is_demo` — над страницей плашка DEMO, профиль — демонстрационный. */
  demo?: boolean;
  /** Сохранённые переключатели `settings` (0039): без значения — включены. «Оформление» шлёт их в предпросмотр, главная витрины читает. */
  showCategories?: boolean;
  showInfo?: boolean;
  /**
   * Склады витрины (0051): магазин получает `multi_warehouse: true` и таблицу `shop_warehouses`, из которой покупателю отдаются только активные
   * склады (запрос витрины фильтрует `is_active`). `three` — три активных; `five` — пять активных; `long` — у первого название в 60 знаков без
   * пробелов, адрес и «Часы и как найти» по 200; `single` — один активный и один отключённый; `none-active` — склады есть, все отключены;
   * `error` — чтение складов отвечает 500; `pending` — чтение складов не отвечает (скелет выбора). Без значения — у магазина нет опции, таблицы
   * складов в подмене нет, и любой запрос к ней попал бы в «неподменённые».
   */
  warehouses?: 'three' | 'five' | 'long' | 'single' | 'none-active' | 'error' | 'pending';
  /**
   * Остатки по складам витрины (0052; нужен `warehouses`). Без значения — на каждом активном складе лежит всё, что есть в каталоге (экраны 0051
   * остаются прежними). `differs`: склад 1 — все шесть товаров; склад 2 («Склад на Заводской») — три: чай «Жасмин» (2 шт. — «мало»; «Сенча» и «Мята»
   * без строки), «Кофе в зёрнах» (только «Арабика»; «Смеси» нет) и мёд; на остальных складах пусто. `none` — склады есть, остатков нет нигде.
   * Таблица `variant_warehouse_stock` в подмене есть, только если задан `warehouses`: у магазина без опции любой запрос к ней — «неподменённый».
   */
  warehouseStock?: 'differs' | 'none';
  /**
   * Оформление и профиль покупателя (0053; нужен `warehouses`). Ответ Edge `checkout`: `placed` — заказ принят, и склад в ответе тот, что пришёл в теле
   * запроса (нет `warehouseId` в теле — заказ без склада, как у магазина без опции); `gone` — 409 `warehouse_unavailable` (список складов прежний);
   * `gone-vanished` — то же, но склад 2 при этом отключается в данных: следующее чтение складов его уже не вернёт. Ответ `my-orders`:
   * `with-warehouse` — два заказа, первый с складом-снимком («Склад на Заводской», адрес), второй без склада.
   */
  checkout?: 'placed' | 'gone' | 'gone-vanished';
  myOrders?: 'with-warehouse';
}

/** Дополнительные категории сценария `manyCategories` (после штатных «Чай», «Кофе», «Посуда»); `image: false` — без фото. */
export const EXTRA_CATEGORIES: ReadonlyArray<{ name: string; image: boolean }> = [
  { name: 'Электроэнцефалографические аксессуары', image: true },
  { name: 'Подарочные наборы и сертификаты', image: true },
  { name: 'Сиропы и топпинги', image: true },
  { name: 'Мёд, варенье и сладости', image: true },
  { name: 'Чайные церемонии', image: false },
  { name: 'Зелёный чай', image: true },
  { name: 'Чёрный чай', image: true },
  { name: 'Рентгеноэлектрокардиография', image: true },
  { name: 'Травяные сборы', image: true },
  { name: 'Аксессуары для заваривания', image: true },
  { name: 'Новинки месяца', image: true },
];
/** Адресная часть (slug) последней из 14 категорий: выбирается в кадре «-many», чтобы лента прокрутилась к ней. */
export const LAST_MANY_CATEGORY_SLUG = `cat-${String(3 + EXTRA_CATEGORIES.length).padStart(2, '0')}`;

/** Название и описание для экрана «длинное название»: слово из 24 букв без пробелов и всего ~60 знаков. */
export const LONG_SHOP_NAME = 'Электроэнцефалографистка и мастерская редких чаёв и посуды';
export const LONG_SHOP_DESCRIPTION =
  'Редкие чаи из горных районов, обжарка кофе по заказу, керамика ручной работы и подарочные наборы. Привозим небольшими партиями и пишем на каждой упаковке дату сбора и обжарки.';
export const COVER_PATH_LIGHT = 'demo/cover-light.jpg';
export const COVER_PATH_DARK = 'demo/cover-dark.jpg';

export type DesignScenario = 'light' | 'custom' | 'sharp' | 'wide' | 'lowcontrast';

/** «Часы и как найти» в 200 знаков без пробелов — для сценария витрины `warehouses: 'long'`. */
export const LONG_WAREHOUSE_HOURS = 'Часыработыиинструкциякакнайтискладбезпробелов'.repeat(5).slice(0, 200);

/** Склады витрины (0051): состав сценария `storefront.warehouses` и как отвечает чтение. Все склады — с адресом и «Часы и как найти». */
function storefrontWarehouses(kind: NonNullable<StorefrontScenario['warehouses']>): { seeds: WarehouseSeed[]; read?: 'fail' | 'hold' } {
  const active = (list: WarehouseSeed[]) => list.map((s) => ({ ...s, active: true }));
  switch (kind) {
    case 'three':
      return { seeds: active(FIVE_SEEDS.slice(0, 3)) };
    case 'five':
      return { seeds: active(FIVE_SEEDS) };
    case 'long':
      return {
        seeds: active([
          { ...FIVE_SEEDS[0]!, name: LONG_WAREHOUSE_NAME, address: LONG_WAREHOUSE_ADDRESS, description: LONG_WAREHOUSE_HOURS },
          FIVE_SEEDS[1]!,
          FIVE_SEEDS[2]!,
        ]),
      };
    case 'single':
      return { seeds: [FIVE_SEEDS[0]!, { ...FIVE_SEEDS[1]!, active: false }] };
    case 'none-active':
      return { seeds: FIVE_SEEDS.slice(0, 2).map((s) => ({ ...s, active: false })) };
    case 'error':
      return { seeds: active(FIVE_SEEDS.slice(0, 3)), read: 'fail' };
    case 'pending':
      return { seeds: active(FIVE_SEEDS.slice(0, 3)), read: 'hold' };
  }
}

/** Остатки склада 2 в сценарии `warehouseStock: 'differs'`: вариант → количество. Всё остальное на этом складе — «нет строки» (= 0). */
const DIFFERS_AT_SECOND: ReadonlyArray<readonly [string, number]> = [
  [vid(1, 0), 2],
  [vid(3, 0), 6],
  [vid(9, 0), 10],
];

/**
 * Строки `variant_warehouse_stock`, как их видит покупатель (столбцы, выданные анону: без количества) — только активные склады, только активные
 * варианты опубликованных товаров (политика `variant_warehouse_stock_public_read`). Таблица разрежённая: нет строки — на складе 0.
 */
function buildStorefrontStock(catalog: { products: Row[]; variants: Row[] }, seeds: WarehouseSeed[], kind: StorefrontScenario['warehouseStock']): Row[] {
  if (kind === 'none') return [];
  const sold = new Set(catalog.products.filter((p) => p.is_published === true && p.archived_at === null).map((p) => p.id));
  const rows: Row[] = [];
  for (const seed of seeds.filter((s) => s.active)) {
    for (const v of catalog.variants) {
      if (v.is_active !== true || !sold.has(v.product_id)) continue;
      let quantity = Number(v.stock_quantity);
      if (kind === 'differs') {
        quantity = seed.n === 1 ? quantity : seed.n === 2 ? (DIFFERS_AT_SECOND.find(([id]) => id === v.id)?.[1] ?? 0) : 0;
        // «Сенча» на складе 2 — явная нулевая строка («out_of_stock»), «Мята» — строки нет совсем: обе записи значат «нет в наличии».
        if (quantity <= 0 && !(seed.n === 2 && v.id === vid(1, 1))) continue;
      } else if (quantity <= 0) {
        continue;
      }
      rows.push({ variant_id: v.id, warehouse_id: WH(seed.n), shop_id: SHOP_ID, stock_status: stockStatus(quantity) });
    }
  }
  return rows;
}

/** Тема магазина и (для `custom`) основа «Своей» под сценарий экрана «Оформление». */
function designScenario(kind: DesignScenario, base: Row): { theme: Row; appearance?: Row } {
  const preset = (id: string) => THEME_PRESETS.find((p) => p.id === id)!.theme;
  switch (kind) {
    case 'light':
      return { theme: { ...preset('light-graphite') } };
    case 'custom':
      return { theme: { ...preset('dark-ice'), primary: '#a78bfa' }, appearance: { themeBase: 'dark-ice' } };
    case 'sharp':
      return { theme: { ...base, radius: 0 } };
    case 'wide':
      return { theme: { ...base, radius: 28 } };
    case 'lowcontrast':
      return { theme: { ...base, primaryForeground: base.primary } };
  }
}

/** Время браузера на экранах «Рассылки» (`ScreenDef.fixedTime`): история рассылок отсчитывается от него. */
export const BROADCAST_NOW = '2026-11-28T18:00:00.000Z';

interface MyShopSeed {
  slug: string;
  name: string;
  mode: 'live' | 'preview';
  demo: boolean;
  role: 'owner' | 'manager';
}

const THREE_SHOPS: MyShopSeed[] = [
  { slug: 'demo', name: 'Демо-магазин', mode: 'live', demo: false, role: 'owner' },
  { slug: 'tea-shop', name: 'Чайная лавка на Заводской', mode: 'preview', demo: true, role: 'owner' },
  { slug: 'book-corner', name: 'Книжный уголок', mode: 'live', demo: false, role: 'manager' },
];

const LONG_SHOPS: MyShopSeed[] = [
  { slug: 'demo', name: 'Демо-магазин', mode: 'live', demo: false, role: 'owner' },
  // 56 знаков одним словом, без пробелов и дефисов: переносится только посреди слова.
  { slug: 'super-long-one-word-name-without-any-spaces-at-all', name: 'Суперпупердлинноеназваниемагазинабезединогопробелавообще', mode: 'live', demo: false, role: 'owner' },
  // 86 знаков с пробелами: три строки не помещаются, остаются две.
  { slug: 'chaynaya-lavka-na-zavodskoy-ulitse', name: 'Чайная лавка на Заводской улице с очень длинным названием для проверки переноса строк', mode: 'preview', demo: true, role: 'manager' },
];

const TWELVE_SHOPS: MyShopSeed[] = [
  ['demo', 'Демо-магазин', 'live', false, 'owner'],
  ['tea-shop', 'Чайная лавка', 'preview', true, 'owner'],
  ['book-corner', 'Книжный уголок', 'live', false, 'manager'],
  ['flower-studio', 'Цветочная студия', 'live', false, 'owner'],
  ['coffee-point', 'Кофейная точка', 'preview', false, 'owner'],
  ['sport-house', 'Спортивный дом', 'live', false, 'manager'],
  ['toy-land', 'Страна игрушек', 'preview', true, 'owner'],
  ['home-textile', 'Домашний текстиль', 'live', false, 'owner'],
  ['craft-beer', 'Крафтовое пиво', 'live', false, 'manager'],
  ['pet-shop', 'Зоомагазин', 'preview', false, 'owner'],
  ['stationery', 'Канцелярия', 'live', false, 'owner'],
  ['garden-tools', 'Садовый инструмент', 'preview', true, 'manager'],
].map(([slug, name, mode, demo, role]) => ({ slug, name, mode, demo, role }) as MyShopSeed);

const MANAGER_SHOPS: MyShopSeed[] = [
  { slug: 'tea-shop', name: 'Чайная лавка', mode: 'live', demo: false, role: 'manager' },
  { slug: 'book-corner', name: 'Книжный уголок', mode: 'preview', demo: false, role: 'manager' },
];

/** Магазины пользователя по сценарию «Мои магазины» (0055); у `error` и `loading` список строк есть, но чтение не отвечает. */
function myShopsScenario(scenario: MyShopsScenario) {
  const seeds: MyShopSeed[] =
    scenario === 'three' || scenario === 'error' || scenario === 'loading' || scenario === 'admin'
      ? THREE_SHOPS
      : scenario === 'long-names'
        ? LONG_SHOPS
        : scenario === 'twelve'
          ? TWELVE_SHOPS
          : scenario === 'manager'
            ? MANAGER_SHOPS
            : [];
  const shops: Row[] = seeds.map((s, i) => ({
    id: `22222222-2222-4222-8222-${String(i + 1).padStart(12, '0')}`,
    slug: s.slug,
    name: s.name,
    mode: s.mode,
    status: 'active',
    is_demo: s.demo,
    logo_path: null,
    delivery_enabled: true,
    pickup_enabled: true,
    created_at: ISO,
    published_at: s.mode === 'live' ? ISO : null,
    updated_at: ISO,
  }));
  const memberships: Row[] = seeds.map((s, i) => ({
    id: `m2222222-2222-4222-8222-${String(i + 1).padStart(12, '0')}`,
    shop_id: shops[i]!.id,
    user_id: TEST_USER_ID,
    role: s.role,
    created_at: ISO,
  }));
  const admin = scenario === 'admin' || scenario === 'admin-empty';
  // «Все магазины платформы»: те же магазины с владельцем (тестовый пользователь), без пометок и уведомлений.
  const platformShops = shops.map((s, i) => ({
    ...s,
    last_transfer_at: null,
    last_handover_at: null,
    members: [{ user_id: TEST_USER_ID, email: TEST_USER_EMAIL, role: seeds[i]!.role, since: ISO }],
    notifications: null,
    mark: null,
  }));
  const read: 'fail' | 'hold' | undefined = scenario === 'error' ? 'fail' : scenario === 'loading' ? 'hold' : undefined;
  return { shops, memberships, admin, platformShops, read };
}

/** Обработчик Edge-функции вернул это: подменённый сервер не отвечает, пока харнесс не закроет страницу (экран с загрузкой). */
export class FunctionHold {}

/**
 * Сценарии «Все магазины платформы» (0057).
 * - `states` — 8 магазинов на все случаи: опубликованный, предпросмотр, два DEMO, «Удаляется», «Ждёт подтверждения», без владельца, без способов получения;
 * - `long` — названия в 56 знаков одним словом и в 86 с пробелами, e-mail владельца длиннее 60 знаков;
 * - `many` — 30 магазинов (разные режимы, DEMO, пометки); `empty` — магазинов нет;
 * - `error` — список отвечает 500; `loading` — не отвечает (скелетоны); `mfa` — 403 `mfa_required`; `denied` — тестовый пользователь не администратор платформы.
 */
export type PlatformScenario = 'states' | 'long' | 'many' | 'empty' | 'error' | 'loading' | 'mfa' | 'denied';

interface PlatformSeed {
  name: string;
  slug: string;
  mode?: 'live' | 'preview';
  demo?: boolean;
  status?: 'active' | 'deleting';
  owner?: string | null;
  notifications?: 'ok' | 'error' | 'off' | null;
  mark?: 'interested' | 'declined' | 'ready_to_ship' | null;
  pending?: string;
  noFulfillment?: boolean;
  transferred?: boolean;
}

const platformShopId = (n: number) => `33333333-3333-4333-8333-${String(n).padStart(12, '0')}`;

function platformShopRow(seed: PlatformSeed, n: number): Row {
  const owner = seed.owner === undefined ? `owner${n}@example.invalid` : seed.owner;
  const mode = seed.mode ?? 'live';
  const deleting = seed.status === 'deleting';
  return {
    id: platformShopId(n),
    slug: seed.slug,
    name: seed.name,
    mode,
    status: seed.status ?? 'active',
    deletion: deleting
      ? { slug: seed.slug, requested_by: TEST_USER_ID, requested_at: ISO, completed_at: null, attempts: 3, last_attempt_at: ISO, last_error: 'Хранилище не ответило вовремя' }
      : null,
    is_demo: seed.demo ?? false,
    logo_path: null,
    delivery_enabled: !seed.noFulfillment,
    pickup_enabled: !seed.noFulfillment,
    created_at: new Date(Date.UTC(2026, 10, 28 - (n % 20), 12, n)).toISOString(),
    published_at: mode === 'live' ? ISO : null,
    last_transfer_at: seed.transferred ? '2026-12-01T10:00:00.000Z' : null,
    last_handover_at: null,
    members: owner ? [{ user_id: `44444444-4444-4444-8444-${String(n).padStart(12, '0')}`, email: owner, role: 'owner', since: ISO }] : [],
    notifications: seed.notifications === undefined || seed.notifications === null ? null : { enabled: seed.notifications !== 'off', status: seed.notifications === 'error' ? 'error' : 'ok' },
    pending_handover: seed.pending
      ? { user_id: `55555555-5555-4555-8555-${String(n).padStart(12, '0')}`, email: seed.pending, invitation: 'sent', created_at: ISO, expires_at: '2026-12-30T10:00:00.000Z', expired: false, last_error: null }
      : null,
    mark: seed.mark ?? null,
  };
}

const STATES_SEEDS: PlatformSeed[] = [
  { name: 'Чайная лавка', slug: 'tea-shop', notifications: 'ok', mark: 'interested' },
  { name: 'Книжный уголок', slug: 'book-corner', mode: 'preview', notifications: null },
  { name: 'Демо: цветочная студия', slug: 'demo-flowers', demo: true, owner: 'admin@example.invalid', notifications: 'off', mark: 'declined' },
  { name: 'Демо: кофейня', slug: 'demo-coffee', demo: true, mode: 'preview', owner: 'admin@example.invalid', notifications: 'error', mark: 'ready_to_ship' },
  { name: 'Спортивный дом', slug: 'sport-house', demo: true, status: 'deleting', owner: 'admin@example.invalid', notifications: null },
  { name: 'Студия керамики', slug: 'ceramics', demo: true, mode: 'preview', owner: 'admin@example.invalid', pending: 'client@example.invalid', notifications: 'ok' },
  { name: 'Магазин без владельца', slug: 'no-owner', owner: null, notifications: null, transferred: true },
  { name: 'Зоомагазин', slug: 'pet-shop', noFulfillment: true, notifications: 'off', mark: 'interested' },
];

const LONG_OWNER = 'very.long.owner.address.of.a.client.with.many.parts@subdomain.of.some.company.example.invalid';
const LONG_SEEDS: PlatformSeed[] = [
  { name: 'Суперпупердлинноеназваниемагазинабезединогопробелавообще', slug: 'super-long-one-word-name-without-any-spaces-at-all', owner: LONG_OWNER, notifications: 'ok', mark: 'interested' },
  { name: 'Чайная лавка на Заводской улице с очень длинным названием для проверки переноса строк', slug: 'chaynaya-lavka-na-zavodskoy-ulitse', mode: 'preview', demo: true, owner: LONG_OWNER, notifications: 'error', pending: LONG_OWNER },
  { name: 'Обычный магазин', slug: 'regular', notifications: null },
];

const MANY_SEEDS: PlatformSeed[] = Array.from({ length: 30 }, (_, i): PlatformSeed => {
  const marks = [null, 'interested', 'declined', 'ready_to_ship'] as const;
  return {
    name: `Магазин ${String(i + 1).padStart(2, '0')}`,
    slug: `shop-${String(i + 1).padStart(2, '0')}`,
    mode: i % 3 === 1 ? 'preview' : 'live',
    demo: i % 2 === 1,
    owner: i % 7 === 6 ? null : `owner${i + 1}@example.invalid`,
    notifications: (['ok', 'error', 'off', null] as const)[i % 4],
    mark: marks[i % 4],
  };
});

function platformScenario(scenario: PlatformScenario) {
  const seeds = scenario === 'states' ? STATES_SEEDS : scenario === 'long' ? LONG_SEEDS : scenario === 'many' ? MANY_SEEDS : [];
  const shops = scenario === 'denied' ? [] : seeds.map((seed, i) => platformShopRow(seed, i + 1));
  const list: 'ok' | 'fail' | 'hold' | 'mfa' = scenario === 'error' ? 'fail' : scenario === 'loading' ? 'hold' : scenario === 'mfa' ? 'mfa' : 'ok';
  return { shops, list, admin: scenario !== 'denied' };
}

/** Ответы функции `platform-admin` для окон страницы (передача, DEMO, удаление): по данным магазина, который выбран в окне. */
function platformDialogAnswer(shops: Row[], body: Record<string, unknown>): unknown {
  const shop = shops.find((s) => s.id === body.shopId);
  const brief = shop && { id: shop.id, slug: shop.slug, name: shop.name, mode: shop.mode, is_demo: shop.is_demo };
  switch (body.action) {
    case 'find-user':
      return {
        user: {
          user_id: '66666666-6666-4666-8666-000000000001',
          email: String(body.email ?? ''),
          is_platform_admin: false,
          state: 'confirmed',
          email_confirmed: true,
          shops: [{ slug: 'tea-shop', name: 'Чайная лавка', role: 'owner' }],
        },
      };
    case 'handover-check':
      return shop && { check: { ready: true, problems: [], shop: brief } };
    case 'demo-delete-preview':
    case 'shop-delete-preview':
      return (
        shop && {
          preview: {
            status: 'ready',
            shop: { ...brief, status: shop.status, created_at: shop.created_at },
            counts: { products: 12, categories: 4, variants: 30, images: 25, media_files: 25, orders: 3, members: (shop.members as unknown[]).length, subscribers: 18, broadcasts: 2 },
            members: shop.members,
            has_owner: (shop.members as unknown[]).length > 0,
            notifications: false,
            pending_handover: shop.pending_handover,
            reservation: null,
            deletion: shop.deletion,
            bot: body.action === 'shop-delete-preview' ? 'demo_shop_bot' : undefined,
          },
        }
      );
    case 'shop-delete-challenge':
      return { challenge: { challenged: true, expires_in_sec: 300 } };
    default:
      return null;
  }
}

export function createFixtures(mode: ThemeMode, options: FixtureOptions = {}): Fixtures {
  const extra = extraProducts(options.storefront?.products);
  const catalog = buildCatalog(extra);
  const staleListing = staleListingIds(extra);
  if (options.editProduct === 'rich') {
    const sand = catalog.variants.find((v) => v.id === vid(5, 2));
    if (sand) sand.is_active = false;
  }
  const { orders, items } = buildOrders();
  const newShop = options.hub === 'new-shop';
  if (newShop) {
    // Пустой магазин: каталога и заказов нет.
    catalog.products.length = 0;
    catalog.variants.length = 0;
    catalog.images.length = 0;
    orders.length = 0;
    items.length = 0;
  }
  if (options.ordersView === 'phone') {
    // Заказ №1042 получает телефон: рядом с @username видны обе кнопки контактов.
    const first = orders.find((o) => o.order_number === 1042);
    if (first) first.contact_phone = '+7 900 123-45-67';
  }
  if (options.ordersView === 'contacts') {
    const contacts: Record<number, { name: string | null; username: string | null; phone: string | null }> = {
      1042: { name: LONG_BUYER_NAME, username: LONG_BUYER_USERNAME, phone: '+7 900 123-45-67' },
      1041: { name: 'Тестовый покупатель', username: 'test_buyer', phone: null },
      1040: { name: 'Игорь', username: null, phone: '+7 911 000-11-22' },
      1039: { name: null, username: null, phone: null },
    };
    for (const order of orders) {
      const c = contacts[Number(order.order_number)];
      if (!c) continue;
      order.customer_snapshot = { username: c.username, first_name: c.name };
      order.contact_phone = c.phone;
    }
  }
  if (options.ordersView === 'none') {
    orders.length = 0;
    items.length = 0;
  }

  const shop: Row = {
    id: SHOP_ID,
    slug: SHOP_SLUG,
    name: 'Демо-магазин',
    description: 'Чай, кофе и посуда для дома. Тестовые данные для проверки интерфейса.',
    logo_path: 'demo/logo.png',
    cover_path: 'demo/cover.jpg',
    theme_config: themeConfigFor(mode),
    currency: 'RUB',
    mode: 'live',
    status: 'active',
    is_demo: false,
    age_restriction: 0,
    delivery_enabled: true,
    pickup_enabled: true,
    pickup_instructions: 'Самовывоз по адресу магазина, ежедневно с 10:00 до 20:00.',
    legal_notice: '',
    info: {
      address: 'Москва, ул. Образцовая, д. 5',
      hours: 'Ежедневно, 10:00–20:00',
      delivery: 'По Москве от 300 ₽, бесплатно от 3000 ₽',
      payment: 'Наличными или переводом при получении',
      phone: '+7 900 000-00-00',
      telegram: '@demo_shop_manager',
      telegramChannelUrl: 'https://t.me/demo_shop_channel',
      telegramChannelLabel: 'Наш канал',
    },
    settings: { showFeatured: true, showInfo: true, showCategories: true },
    telegram: { botUsername: null, miniAppShortName: null },
    multi_warehouse: false,
    published_at: ISO,
    created_at: ISO,
    updated_at: ISO,
  };

  if (options.design) {
    const scenario = designScenario(options.design, shop.theme_config as Row);
    shop.theme_config = scenario.theme;
    if (scenario.appearance) shop.settings = { ...(shop.settings as Row), appearance: scenario.appearance };
  }

  if (options.settingsAppearance) {
    const appearance: Row = { ...(((shop.settings as Row).appearance as Row | undefined) ?? {}), ...options.settingsAppearance };
    shop.settings = { ...(shop.settings as Row), appearance };
  }

  if (options.storefront) {
    const sf = options.storefront;
    const appearance: Row = { ...(((shop.settings as Row).appearance as Row | undefined) ?? {}) };
    if (sf.header) appearance.header = sf.header;
    if (sf.titleFont) appearance.titleFont = sf.titleFont;
    if (sf.categories) appearance.categories = sf.categories;
    if (sf.catalog) appearance.catalog = sf.catalog;
    if (Object.keys(appearance).length > 0) shop.settings = { ...(shop.settings as Row), appearance };
    if (sf.cover === 'none') shop.cover_path = null;
    if (sf.cover === 'light') shop.cover_path = COVER_PATH_LIGHT;
    if (sf.cover === 'dark') shop.cover_path = COVER_PATH_DARK;
    if (sf.longName) {
      shop.name = LONG_SHOP_NAME;
      shop.description = LONG_SHOP_DESCRIPTION;
    }
    if (sf.demo) shop.is_demo = true;
    if (sf.showCategories !== undefined || sf.showInfo !== undefined) {
      const flags: Row = {};
      if (sf.showCategories !== undefined) flags.showCategories = sf.showCategories;
      if (sf.showInfo !== undefined) flags.showInfo = sf.showInfo;
      shop.settings = { ...(shop.settings as Row), ...flags };
    }
  }

  if (newShop) {
    // Только что созданный магазин: ни логотипа, ни обложки, ни контактов, способы получения не включены.
    Object.assign(shop, { logo_path: null, cover_path: null, description: '', info: {}, delivery_enabled: false, pickup_enabled: false, pickup_instructions: '' });
  }

  if (options.hub === 'manager') {
    // Контакты не заполнены: карточка «Начало работы» на снимке есть, и в ней только два шага (про бота и уведомления менеджеру не показываются).
    Object.assign(shop, { logo_path: null, cover_path: null, info: {} });
  }

  const categories: Row[] = newShop
    ? []
    : CATEGORIES.map((c) => ({
        ...c,
        shop_id: SHOP_ID,
        // «Сезонное» — архивная (бейдж «архив» на экране категорий); витрина и так не показывает скрытую категорию.
        archived_at: c.slug === 'seasonal' ? ISO : null,
        seed_key: null,
        created_at: ISO,
        updated_at: ISO,
      }));
  if (!newShop && options.storefront?.manyCategories) {
    EXTRA_CATEGORIES.forEach((extra, i) => {
      const n = i + 4;
      categories.push({
        id: `c0000000-0000-4000-8000-${String(100 + n).padStart(12, '0')}`,
        shop_id: SHOP_ID,
        name: extra.name,
        slug: `cat-${String(n).padStart(2, '0')}`,
        sort_order: 100 + n,
        is_active: true,
        // Имя файла начинается с `category-`: по нему харнесс узнаёт запросы фото категорий.
        image_path: extra.image ? `demo/category-extra-${n}.jpg` : null,
        archived_at: null,
        seed_key: null,
        created_at: ISO,
        updated_at: ISO,
      });
    });
  }

  const byId = (rows: Row[], id: unknown) => rows.filter((r) => r.id === id);
  const my = options.myShops ? myShopsScenario(options.myShops) : null;
  const platform = options.platform ? platformScenario(options.platform) : null;
  const storefrontWh = options.storefront?.warehouses ? storefrontWarehouses(options.storefront.warehouses) : null;
  const storefrontStock = storefrontWh ? buildStorefrontStock(catalog, storefrontWh.seeds, options.storefront?.warehouseStock) : null;
  const dataset: Dataset = {
    tables: {
      shops: { rows: [shop, ...(my ? my.shops : [])], write: options.shopPatch ?? 'apply' },
      categories: { rows: categories },
      products: {
        rows: catalog.products,
        ...(options.newProduct ? { insert: 'apply' as const } : {}),
        relations: {
          categories: { many: false, resolve: (p) => byId(categories, p.category_id) },
          product_variants: {
            many: true,
            // Остатки склада внутри вариантов (0052: `variant_warehouse_stock!inner(stock_status)` и `wstock:variant_warehouse_stock(...)`) — только у магазина со складами.
            ...(storefrontStock
              ? { relations: { variant_warehouse_stock: { many: true, resolve: (v: Row) => storefrontStock.filter((s) => s.variant_id === v.id) } } }
              : {}),
            // `in_stock:product_variants!inner(id)` — фильтр «есть вариант в наличии» витрины; у товаров из `staleListing` он отвечает «есть»,
            // а сами варианты в ответе — все с остатком 0 (устаревший список: остатки кончились после загрузки). Иначе такой товар в списке не бывает.
            resolve: (p, alias) =>
              alias === 'in_stock' && staleListing.has(String(p.id))
                ? [{ id: `${String(p.id)}-listing`, product_id: p.id, stock_status: 'in_stock', is_active: true }]
                : catalog.variants.filter((v) => v.product_id === p.id),
          },
          product_images: { many: true, resolve: (p) => catalog.images.filter((i) => i.product_id === p.id) },
        },
      },
      product_variants: {
        rows: catalog.variants,
        ...(options.newProduct === 'variants-fail' ? { insert: 'fail' as const } : options.newProduct === 'created' ? { insert: 'apply' as const } : {}),
        relations: { products: { many: false, resolve: (v) => byId(catalog.products, v.product_id) } },
      },
      product_images: { rows: catalog.images },
      orders: {
        rows: orders,
        ...(options.ordersView === 'pending' ? { read: 'hold' as const } : {}),
        relations: { order_items: { many: true, resolve: (o) => items.filter((i) => i.order_id === o.id) } },
      },
      order_items: { rows: items },
      shop_memberships: {
        rows: my
          ? my.memberships
          : [{ id: 'm0000000-0000-4000-8000-000000000001', shop_id: SHOP_ID, user_id: TEST_USER_ID, role: options.hub === 'manager' ? 'manager' : 'owner', created_at: ISO }],
        ...(my?.read ? { read: my.read } : {}),
        relations: { shops: { many: false, resolve: (m) => byId([shop, ...(my ? my.shops : [])], m.shop_id) } },
      },
      // Тестовый пользователь — не администратор платформы (иначе RequireAuth уведёт на /admin/mfa);
      // исключение — сценарии `admin` и `admin-empty` «Мои магазины» (их экраны идут с сессией aal2).
      platform_admins: { rows: my?.admin || platform?.admin ? [{ user_id: TEST_USER_ID, created_at: ISO }] : [] },
    },
    rpc: {
      is_shop_member: () => true,
      admin_variant_stock: () => catalog.variants.map((v) => ({ variant_id: v.id, stock_quantity: v.stock_quantity })),
      ...(options.deleteRefusal === 'has-orders'
        ? {
            admin_delete_product: () => new RpcRefusal('product_has_orders', { orders: 2 }),
            admin_delete_variant: () => new RpcRefusal('variant_has_orders', { orders: 2 }),
          }
        : {}),
    },
  };

  if (options.warehouses) {
    const w = buildWarehouses(SHOP_ID, options.warehouses);
    shop.multi_warehouse = options.warehouses.enabled ?? true;
    dataset.tables.shop_warehouses = { rows: w.rows, ...(options.warehouses.read ? { read: options.warehouses.read } : {}) };
    Object.assign(dataset.rpc, w.rpc);
    if (options.warehouses.orders) {
      // Склад заказа — снимок на момент оформления; живой склад может называться иначе (заказы №1040 и №1037).
      const named = (n: number): Row => {
        const seed = FIVE_SEEDS.find((s) => s.n === n)!;
        return { id: WH(n), name: seed.name, address: seed.address };
      };
      const placed: Record<number, Row | null> = {
        1042: options.warehouses.orders === 'long' ? { id: WH(1), name: LONG_WAREHOUSE_NAME, address: LONG_WAREHOUSE_ADDRESS } : named(1),
        1041: null,
        1040: { id: WH(2), name: 'Склад на Северной', address: 'ул. Северная, 9' },
        1039: named(3),
        1038: named(1),
        1037: { id: WH(2), name: 'Склад на Северной', address: 'ул. Северная, 9' },
      };
      for (const order of orders) {
        const snapshot = placed[Number(order.order_number)] ?? null;
        order.warehouse_id = snapshot ? snapshot.id : null;
        order.warehouse_snapshot = snapshot;
      }
    }
  }

  if (storefrontWh && storefrontStock) {
    const { seeds, read } = storefrontWh;
    shop.multi_warehouse = true;
    dataset.tables.variant_warehouse_stock = { rows: storefrontStock };
    dataset.tables.shop_warehouses = {
      rows: seeds.map((s, i) => ({
        id: WH(s.n),
        shop_id: SHOP_ID,
        name: s.name,
        address: s.address,
        description: s.description,
        sort_order: i,
        is_active: s.active,
        created_at: ISO,
        updated_at: ISO,
      })),
      ...(read ? { read } : {}),
    };
  }

  const cartLines: CartSeedLine[] = [
    {
      variantId: vid(1, 0),
      productId: pid(1),
      name: PRODUCTS[0]!.name,
      variantLabel: 'Жасмин',
      unitPriceMinor: 49000,
      originalUnitPriceMinor: 59000,
      imagePath: 'demo/product-1-1.jpg',
      quantity: 2,
      maxQuantity: 99,
    },
    {
      variantId: vid(5, 0),
      productId: pid(5),
      name: PRODUCTS[4]!.name,
      variantLabel: 'Белый',
      unitPriceMinor: 39000,
      originalUnitPriceMinor: null,
      imagePath: 'demo/product-5-1.jpg',
      quantity: 1,
      maxQuantity: 99,
    },
  ];

  const botView = {
    settings: {
      shop: { id: SHOP_ID, slug: SHOP_SLUG, name: 'Демо-магазин' },
      connection: null,
      welcome: {
        welcome_text: 'Здравствуйте! Это магазин {название_магазина}. Нажмите кнопку ниже, чтобы открыть каталог.',
        open_button_text: 'Открыть магазин',
        manager_button_text: 'Связаться с менеджером',
        manager_url: null,
        customized: false,
        updated_at: null,
      },
    },
    storefront_url: null,
  };

  // Бот, уведомления и рассылка «подключены» в сценариях connected и manager (менеджеру они всё равно отвечают forbidden).
  const connected = options.hub === 'connected' || options.hub === 'manager';
  const forbidden = options.hub === 'manager' ? new FunctionFailure(403, 'forbidden') : null;
  const connectedBotView = {
    ...botView,
    settings: {
      ...botView.settings,
      connection: {
        bot_id: 7000000001,
        bot_username: 'demo_shop_bot',
        token_hint: '7000000001:••••AbCd',
        status: 'connected',
        last_error: null,
        menu_button_url: null,
        connected_at: ISO,
        updated_at: ISO,
      },
    },
  };
  const notificationsView = connected
    ? {
        ...NOT_CONNECTED_NOTIFICATIONS,
        configured: true,
        enabled: true,
        token_hint: '7000000002:••••WxYz',
        bot_username: 'demo_orders_bot',
        chat_id: '-1001234567890',
        chat_title: 'Заказы Демо-магазина',
        chat_type: 'supergroup',
        status: 'ok',
        last_checked_at: ISO,
        updated_at: ISO,
      }
    : NOT_CONNECTED_NOTIFICATIONS;
  // Экран «Уведомления» в сценарии `notifications`: подключены, часть уведомлений ждёт отправки (виден ряд «Повторить неотправленные»).
  const notificationsConnected = {
    ...NOT_CONNECTED_NOTIFICATIONS,
    configured: true,
    enabled: true,
    token_hint: '000000000:••••TEST',
    bot_username: 'demo_orders_bot',
    chat_id: '-1001234567890',
    chat_title: 'Заказы Демо-магазина',
    chat_type: 'supergroup',
    status: 'ok',
    last_checked_at: ISO,
    updated_at: ISO,
    queue: { pending: 2, sent: 14, dead: 0 },
  };
  // Экран «Подключение бота» в сценарии `bot`: подключённый бот с адресом витрины (тестовый, не настоящий).
  const botScenarioConnected = {
    settings: {
      ...botView.settings,
      connection: {
        bot_id: 7000000001,
        bot_username: 'demo_shop_bot',
        token_hint: '000000000:••••TEST',
        status: 'connected',
        last_error: null,
        menu_button_url: `https://shop.example.test/s/${SHOP_SLUG}/`,
        connected_at: ISO,
        updated_at: ISO,
      },
    },
    storefront_url: `https://shop.example.test/s/${SHOP_SLUG}/`,
  };
  /** Ответы `bot-connection` сценария `bot`; `undefined` — действие не относится к сценарию (его ответит обычный обработчик). */
  const botScenario = (body: Record<string, unknown>): unknown => {
    if (options.bot === 'conflict') {
      if (body.action === 'get') return botView;
      if (body.action === 'connect') return new FunctionFailure(409, 'webhook_conflict', { host: 'crm.example.test' });
      return undefined;
    }
    if (body.action === 'get') return botScenarioConnected;
    if (body.action === 'save-welcome') {
      if (options.bot === 'save-refused') return new FunctionFailure(400, 'too_many_custom_emoji');
      const w = body.welcome as { welcomeText: string; openButtonText: string; managerButtonText: string; managerUrl: string; openButtonEmojiId: string; managerButtonEmojiId: string };
      const url = w.managerUrl.trim();
      return {
        ...botScenarioConnected,
        settings: {
          ...botScenarioConnected.settings,
          welcome: {
            welcome_text: w.welcomeText,
            open_button_text: w.openButtonText.trim(),
            manager_button_text: w.managerButtonText.trim(),
            manager_url: url.startsWith('@') ? `https://t.me/${url.slice(1)}` : url || null,
            open_button_emoji_id: w.openButtonEmojiId || null,
            manager_button_emoji_id: w.managerButtonEmojiId || null,
            customized: true,
            updated_at: ISO,
          },
        },
        menu_synced: false,
      };
    }
    return undefined;
  };
  // Экран «Рассылка» в сценарии `broadcast`: подключённый бот, 128 получателей, две завершённые рассылки в истории.
  const broadcastBase = {
    shop: botView.settings.shop,
    bot: { bot_username: 'demo_shop_bot', status: 'connected' },
    audience: { active: 128, unsubscribed: 4, blocked: 3 },
  };
  const broadcastItem = (patch: Record<string, unknown>) => ({
    photo_path: null,
    button_text: 'Открыть магазин',
    button_emoji_id: null,
    resume_at: null,
    last_error: null,
    ...patch,
  });
  const broadcastDone = broadcastItem({
    id: 'b0000000-0000-4000-8000-000000000011',
    status: 'completed',
    message_text: 'Новые поступления чая и кофе уже в каталоге. Загляните за подарками к празднику!',
    total: 128,
    counts: { pending: 0, sent: 121, failed: 4, blocked: 3, cancelled: 0 },
    created_at: '2026-11-28T12:00:00.000Z',
    completed_at: '2026-11-28T12:06:00.000Z',
  });
  const broadcastStopped = broadcastItem({
    id: 'b0000000-0000-4000-8000-000000000010',
    status: 'cancelled',
    message_text: 'Распродажа осенней коллекции: скидки до 30% только до воскресенья.',
    total: 128,
    counts: { pending: 0, sent: 40, failed: 0, blocked: 1, cancelled: 87 },
    created_at: '2026-11-26T09:30:00.000Z',
    completed_at: '2026-11-26T09:34:00.000Z',
  });
  const broadcastRunning = broadcastItem({
    id: 'b0000000-0000-4000-8000-000000000012',
    status: 'sending',
    message_text: 'Только сегодня: бесплатная доставка по городу при заказе от 2000 ₽.',
    total: 128,
    counts: { pending: 68, sent: 57, failed: 2, blocked: 1, cancelled: 0 },
    created_at: '2026-11-28T17:50:00.000Z',
    completed_at: null,
  });
  const broadcastView = (running: boolean) => ({
    overview: {
      ...broadcastBase,
      active: running ? broadcastRunning : null,
      history: running ? [broadcastRunning, broadcastDone, broadcastStopped] : [broadcastDone, broadcastStopped],
    },
    storefront_url: `https://shop.example.test/s/${SHOP_SLUG}/`,
    limits: { text: 4096, caption: 1024, button: 64 },
  });
  /** Ответы `broadcast-*` сценария `broadcast`; `undefined` — действие не относится к сценарию. */
  const broadcastScenario = (body: Record<string, unknown>): unknown => {
    const running = options.broadcast === 'sending';
    if (body.action === 'broadcast-get') return broadcastView(running);
    if (body.action === 'broadcast-run') return { ...broadcastView(running), worker: { state: running ? 'busy' : 'done', sent: 0 } };
    if (body.action === 'broadcast-start') {
      if (options.broadcast === 'start-refused') return new FunctionFailure(502, 'telegram_unavailable');
      return { ...broadcastView(true), replayed: false };
    }
    return undefined;
  };
  const broadcastHistory = connected
    ? [
        {
          id: 'b0000000-0000-4000-8000-000000000001',
          status: 'completed',
          message_text: 'Новые поступления чая',
          photo_path: null,
          button_text: null,
          button_emoji_id: null,
          total: 24,
          counts: { pending: 0, sent: 24, failed: 0, blocked: 0, cancelled: 0 },
          resume_at: null,
          last_error: null,
          created_at: new Date(Date.UTC(2026, 10, 28, 12, 0)).toISOString(),
          completed_at: new Date(Date.UTC(2026, 10, 28, 12, 5)).toISOString(),
        },
      ]
    : [];

  // Покупатель витрины (0053): ответ `checkout` и список `my-orders` — только у магазина со складами и только когда сценарий их задал.
  const orderItem = (n: number, variantId: string, quantity: number) => {
    const variant = catalog.variants.find((v) => v.id === variantId)!;
    const product = catalog.products.find((p) => p.id === variant.product_id)!;
    const unit = Number(product.discount_price_minor ?? product.base_price_minor);
    return {
      id: `oi000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
      product_id: product.id,
      variant_id: variant.id,
      product_name: product.name,
      variant_label: String(variant.flavor ?? variant.color ?? ''),
      flavor: variant.flavor ?? null,
      color: variant.color ?? null,
      unit_price_minor: unit,
      original_unit_price_minor: product.discount_price_minor == null ? null : Number(product.base_price_minor),
      quantity,
      line_total_minor: unit * quantity,
    };
  };
  const buyerOrder = (n: number, status: string, itemsList: Row[], warehouse: { id: string; name: string; address: string | null } | null): Row => ({
    id: `o1000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
    shop_id: SHOP_ID,
    order_number: n,
    status,
    currency: 'RUB',
    total_minor: itemsList.reduce((sum, i) => sum + Number(i.line_total_minor), 0),
    contact_name: null,
    contact_phone: null,
    comment: null,
    fulfillment_method: 'pickup',
    delivery_address: null,
    is_test: false,
    created_at: '2026-11-27T10:30:00.000Z',
    items: itemsList,
    // Как `order_to_json`: ключи склада есть только у заказа со складом.
    ...(warehouse ? { warehouse_id: warehouse.id, warehouse: { name: warehouse.name, address: warehouse.address } } : {}),
  });
  const storefrontScenario = options.storefront;
  const storefrontCheckout = (body: Record<string, unknown>): unknown => {
    if (storefrontScenario?.checkout === 'gone' || storefrontScenario?.checkout === 'gone-vanished') {
      if (storefrontScenario.checkout === 'gone-vanished') {
        // Склад 2 отключили, пока покупатель оформлял: чтение складов после отказа его уже не вернёт.
        for (const row of dataset.tables.shop_warehouses?.rows ?? []) if (row.id === WH(2)) row.is_active = false;
      }
      return new FunctionFailure(409, 'warehouse_unavailable');
    }
    const lines = (Array.isArray(body.items) ? body.items : []) as Array<{ variantId: string; quantity: number }>;
    const seed = storefrontWh?.seeds.find((s) => WH(s.n) === body.warehouseId);
    return {
      replayed: false,
      order: buyerOrder(
        1051,
        'new',
        lines.map((l, i) => orderItem(i + 1, l.variantId, l.quantity)),
        seed ? { id: WH(seed.n), name: seed.name, address: seed.address } : null,
      ),
    };
  };
  const storefrontMyOrders = (): unknown => {
    const second = storefrontWh?.seeds.find((s) => s.n === 2);
    return {
      user: { id: 42, first_name: 'Анна', username: 'anna_buyer' },
      orders: [
        buyerOrder(1051, 'new', [orderItem(1, vid(1, 0), 2), orderItem(2, vid(3, 0), 1)], second ? { id: WH(2), name: second.name, address: second.address } : null),
        buyerOrder(1050, 'completed', [orderItem(3, vid(5, 0), 1)], null),
      ],
    };
  };

  const functions: Fixtures['functions'] = {
    ...(storefrontScenario?.checkout ? { checkout: storefrontCheckout } : {}),
    ...(storefrontScenario?.myOrders ? { 'my-orders': storefrontMyOrders } : {}),
    // «Все магазины платформы» (0055: только чтобы увидеть общий верхний ряд): список те же магазины, остальные действия «не подменены».
    ...(platform
      ? {
          'platform-admin': (body: Record<string, unknown>) => {
            if (body.action !== 'list') return platformDialogAnswer(platform.shops, body);
            if (platform.list === 'hold') return new FunctionHold();
            if (platform.list === 'fail') return new FunctionFailure(500, 'internal');
            if (platform.list === 'mfa') return new FunctionFailure(403, 'mfa_required');
            return { shops: platform.shops };
          },
        }
      : my?.admin
        ? { 'platform-admin': (body: Record<string, unknown>) => (body.action === 'list' ? { shops: my.platformShops } : null) }
        : {}),
    'notification-settings': (body) => {
      if (options.notifications) {
        if (body.action === 'get') return { settings: notificationsConnected };
        if (body.action === 'save') {
          return options.notifications === 'save-refused' ? new FunctionFailure(400, 'bot_cannot_post') : { settings: notificationsConnected };
        }
        return null;
      }
      if (body.action !== 'get') return null;
      return forbidden ?? { settings: notificationsView };
    },
    'bot-connection': (body) => {
      if (options.bot) {
        const answer = botScenario(body);
        if (answer !== undefined) return answer;
      }
      if (options.broadcast) {
        const answer = broadcastScenario(body);
        if (answer !== undefined) return answer;
      }
      if (body.action === 'get') return forbidden ?? (connected ? connectedBotView : botView);
      if (body.action === 'broadcast-get') {
        return (
          forbidden ?? {
            overview: {
              shop: botView.settings.shop,
              bot: connected ? { bot_username: 'demo_shop_bot', status: 'connected' } : null,
              audience: connected ? { active: 24, unsubscribed: 1, blocked: 0 } : { active: 0, unsubscribed: 0, blocked: 0 },
              active: null,
              history: broadcastHistory,
            },
            storefront_url: null,
            limits: { text: 4096, caption: 1024, button: 64 },
          }
        );
      }
      return null;
    },
  };

  return { shop, dataset, cartLines, functions, auth: options.auth ?? {} };
}
