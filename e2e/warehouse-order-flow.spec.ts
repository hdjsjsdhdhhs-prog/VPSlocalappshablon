import { randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';
import { resolveSupabaseEnv, serviceClient } from '../scripts/lib/supabase-env.ts';
import { createAccount, createLiveShop, deleteShops, deleteUsers, type Account } from './shops';
import { openAsTelegramUser } from './telegram';

// A shop with the option «Несколько складов»: the buyer chooses a warehouse, the cart follows it, the order is placed AT that warehouse
// and the stock of only that warehouse goes down. Against the real local Supabase (task 0053; written, run by the owner: needs Docker).
const db = serviceClient();
const run = randomBytes(3).toString('hex');
const created = { shops: [] as string[], users: [] as string[] };

const WH1 = `E2E склад А ${run}`;
const WH2 = `E2E склад Б ${run}`;

interface Setup {
  slug: string;
  shopId: string;
  wh1: string;
  wh2: string;
  /** «Liquid»: at warehouse 1 — 5 pcs, at warehouse 2 — 7 pcs. */
  liquid: { productId: string; variantId: string };
  /** «Tea»: at warehouse 1 — 3 pcs, NO row at warehouse 2 (= not available there). */
  tea: { productId: string; variantId: string };
}

test.afterAll(async () => {
  await deleteShops(created.shops);
  await deleteUsers(created.users);
});

async function setupShop(label: string): Promise<Setup> {
  const owner: Account = await createAccount(`wh-${label}`);
  created.users.push(owner.id);
  const slug = `e2e-wh-${label}-${run}`;
  const shop = await createLiveShop(owner.id, slug, `Склады ${label} ${run}`);
  created.shops.push(shop.id);
  await db.from('shops').update({ delivery_enabled: true, pickup_enabled: true, pickup_instructions: 'Самовывоз со склада' }).eq('id', shop.id);

  // The owner works through the real admin RPCs (their own session), exactly as the admin panel does.
  const env = resolveSupabaseEnv();
  const client = createClient(env.url, env.anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error: se } = await client.auth.signInWithPassword({ email: owner.email, password: owner.password });
  if (se) throw se;
  const rpc = async (fn: string, args: Record<string, unknown>) => {
    const { error } = await client.rpc(fn as never, args as never);
    if (error) throw new Error(`${fn}: ${error.message}`);
  };
  await rpc('admin_set_multi_warehouse', { p_shop_id: shop.id, p_enabled: true });
  // The option creates the first warehouse itself; rename it and add the second.
  const first = await db.from('shop_warehouses').select('id').eq('shop_id', shop.id).single();
  if (first.error) throw first.error;
  await rpc('admin_upsert_warehouse', { p_shop_id: shop.id, p_warehouse_id: first.data.id, p_name: WH1, p_address: null, p_description: null });
  await rpc('admin_upsert_warehouse', { p_shop_id: shop.id, p_warehouse_id: null, p_name: WH2, p_address: null, p_description: null });
  const warehouses = await db.from('shop_warehouses').select('id, name').eq('shop_id', shop.id);
  if (warehouses.error) throw warehouses.error;
  const wh1 = warehouses.data.find((w) => w.name === WH1)!.id;
  const wh2 = warehouses.data.find((w) => w.name === WH2)!.id;

  const category = await db.from('categories').select('id').eq('shop_id', shop.id).limit(1).single();
  if (category.error) throw category.error;
  const product = await db
    .from('products')
    .insert({ shop_id: shop.id, category_id: category.data.id, name: 'Tea', base_price_minor: 30_000, is_published: true })
    .select('id')
    .single();
  if (product.error) throw product.error;
  const variant = await db.from('product_variants').insert({ shop_id: shop.id, product_id: product.data.id, flavor: 'Green', stock_quantity: 0 }).select('id').single();
  if (variant.error) throw variant.error;

  await rpc('admin_set_variant_warehouse_stock', { p_variant_id: shop.variantId, p_quantities: { [wh1]: 5, [wh2]: 7 } });
  await rpc('admin_set_variant_warehouse_stock', { p_variant_id: variant.data.id, p_quantities: { [wh1]: 3 } });
  return { slug, shopId: shop.id, wh1, wh2, liquid: { productId: shop.productId, variantId: shop.variantId }, tea: { productId: product.data.id, variantId: variant.data.id } };
}

async function stockAt(variantId: string, warehouseId: string): Promise<number | null> {
  const { data, error } = await db.from('variant_warehouse_stock').select('quantity').eq('variant_id', variantId).eq('warehouse_id', warehouseId).maybeSingle();
  if (error) throw error;
  return data?.quantity ?? null;
}

/** The choice screen of a shop with the option: pick a warehouse by name and continue. */
async function chooseWarehouse(page: Page, name: string) {
  await expect(page.getByTestId('warehouse-choice')).toBeVisible();
  await page.getByRole('radio', { name: new RegExp(name) }).click();
  await page.getByTestId('warehouse-continue').click();
  await expect(page.getByTestId('warehouse-choice')).toHaveCount(0);
}

/** Opens a product of the catalog by its name, picks the flavor when the page asks for one, and puts it in the cart. */
async function addToCart(page: Page, productName: string, flavor: string) {
  await page.getByTestId('product-card').filter({ hasText: productName }).getByTestId('product-card-link').click();
  const radio = page.getByRole('radio', { name: new RegExp(flavor) });
  if ((await radio.count()) > 0) await radio.click();
  await page.getByTestId('add-to-cart').click();
  await page.getByRole('link', { name: /Каталог/ }).click();
}

async function placePickupOrder(page: Page): Promise<number> {
  await page.getByTestId('fulfillment-pickup').click();
  await page.getByTestId('checkout-submit').click();
  const success = page.getByText(/Заказ №\d+ отправлен/);
  await expect(success).toBeVisible();
  return Number((await success.textContent())!.match(/№(\d+)/)![1]);
}

test('the buyer chooses warehouse 2, adds a product and orders: the order is AT warehouse 2 and only its stock goes down', async ({ page }) => {
  const s = await setupShop('order');
  const buyer = { id: 8_100_000_000 + Math.floor(Math.random() * 1_000_000), first_name: 'E2E' };

  await openAsTelegramUser(page, `/s/${s.slug}/`, buyer);
  await chooseWarehouse(page, WH2);
  await expect(page.getByTestId('warehouse-switcher')).toContainText(WH2);
  await addToCart(page, 'Liquid', 'Mint');
  await page.getByRole('link', { name: /Корзина/ }).click();
  await expect(page.getByTestId('cart-line')).toHaveCount(1);
  await expect(page.getByTestId('warehouse-switcher')).toContainText(WH2);

  const body: Array<Record<string, unknown>> = [];
  page.on('request', (r) => {
    if (r.method() === 'POST' && /\/functions\/v1\/checkout/.test(r.url())) body.push(JSON.parse(r.postData() ?? '{}') as Record<string, unknown>);
  });
  const orderNumber = await placePickupOrder(page);
  expect(body).toHaveLength(1);
  expect(body[0]!.warehouseId).toBe(s.wh2);
  // The confirmation names the warehouse.
  await expect(page.getByText(new RegExp(`Склад: ${WH2}`))).toBeVisible();

  const order = await db.from('orders').select('id, warehouse_id, order_items(variant_id, quantity)').eq('shop_id', s.shopId).eq('order_number', orderNumber).single();
  expect(order.error).toBeNull();
  expect(order.data!.warehouse_id).toBe(s.wh2);
  expect(order.data!.order_items).toEqual([{ variant_id: s.liquid.variantId, quantity: 1 }]);
  expect(await stockAt(s.liquid.variantId, s.wh2)).toBe(6);
  expect(await stockAt(s.liquid.variantId, s.wh1)).toBe(5);

  // The profile shows the warehouse of the order.
  await page.getByRole('link', { name: 'Мои заказы' }).click();
  await expect(page.getByTestId('my-order').filter({ hasText: `Заказ №${orderNumber}` }).getByTestId('order-warehouse')).toContainText(`Склад: ${WH2}`);
});

test('a cart gathered at warehouse 1 moves to warehouse 2: the window asks, the product that is not there goes, the rest is ordered', async ({ page }) => {
  const s = await setupShop('move');
  const buyer = { id: 8_100_000_000 + Math.floor(Math.random() * 1_000_000), first_name: 'E2E' };

  await openAsTelegramUser(page, `/s/${s.slug}/`, buyer);
  await chooseWarehouse(page, WH1);
  await addToCart(page, 'Liquid', 'Mint');
  await addToCart(page, 'Tea', 'Green');
  await page.getByRole('link', { name: /Корзина/ }).click();
  await expect(page.getByTestId('cart-line')).toHaveCount(2);

  // Another warehouse with a full cart: nothing changes until the buyer agrees.
  await page.getByTestId('warehouse-switcher').click();
  await page.getByRole('radio', { name: new RegExp(WH2) }).click();
  const confirm = page.getByTestId('warehouse-confirm');
  await expect(confirm).toBeVisible();
  await expect(confirm).toContainText('Сменить склад?');
  await expect(page.getByTestId('cart-line')).toHaveCount(2);
  await expect(page.getByTestId('warehouse-switcher')).toContainText(WH1);
  await confirm.getByRole('button', { name: 'Сменить', exact: true }).click();

  // «Tea» has no row at warehouse 2: it goes, with a notice; «Liquid» stays.
  const notice = page.getByTestId('cart-notice');
  await expect(notice).toContainText('убрано позиций — 1');
  await expect(page.getByTestId('cart-line')).toHaveCount(1);
  await expect(page.getByTestId('cart-line')).toContainText('Liquid');
  await expect(page.getByTestId('warehouse-switcher')).toContainText(WH2);
  await notice.getByRole('button', { name: 'Понятно' }).click();
  await expect(notice).toHaveCount(0);

  const orderNumber = await placePickupOrder(page);
  const order = await db.from('orders').select('warehouse_id, order_items(variant_id, quantity)').eq('shop_id', s.shopId).eq('order_number', orderNumber).single();
  expect(order.error).toBeNull();
  expect(order.data!.warehouse_id).toBe(s.wh2);
  expect(order.data!.order_items).toEqual([{ variant_id: s.liquid.variantId, quantity: 1 }]);
  expect(await stockAt(s.liquid.variantId, s.wh2)).toBe(6);
  expect(await stockAt(s.tea.variantId, s.wh1)).toBe(3);
});
