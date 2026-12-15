import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { serviceClient } from '../scripts/lib/supabase-env.ts';

const db = serviceClient();
const owners = () => JSON.parse(readFileSync(join(process.cwd(), 'e2e', '.auth', 'owners.json'), 'utf8')) as Record<string, { email: string; password: string }>;
const productName = `E2E товар ${Date.now()}`;

// A 1×1 PNG: enough for the browser to compress it like a real photo.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

test.afterAll(async () => {
  await db.from('products').delete().eq('name', productName);
});

test('owner creates a product with a photo and two variants in one pass → list with the new one first → card has everything, nothing doubled', async ({ page }) => {
  await page.goto('/admin');
  await page.getByLabel('Email').fill(owners()['mint-lab']!.email);
  await page.getByLabel('Пароль').fill(owners()['mint-lab']!.password);
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page.getByRole('heading', { name: 'Мои магазины' })).toBeVisible();
  await page.getByTestId('my-shop').filter({ hasText: 'Mint Lab' }).getByRole('link', { name: 'Открыть админку: Mint Lab' }).click();
  await page.getByRole('navigation', { name: 'Разделы магазина' }).getByRole('link', { name: 'Товары', exact: true }).click();
  await page.getByRole('link', { name: 'Новый товар' }).click();
  await expect(page).toHaveURL(/\/admin\/shops\/mint-lab\/products\/new$/);

  // One page: main data, photos, variants with stock; one «Создать товар» in the bar of the shell.
  await expect(page.getByRole('heading', { name: 'Варианты и остатки' })).toBeVisible();
  await expect(page.getByTestId('save-bar-save')).toHaveText('Создать товар');
  await page.getByLabel('Название').fill(productName);
  await page.getByLabel('Категория').click();
  await page.getByRole('option').first().click();
  await page.getByTestId('product-price-input').fill('1290');
  await page.getByLabel('Добавить фото: выбрать файлы').setInputFiles({ name: 'e2e.png', mimeType: 'image/png', buffer: PNG });
  await expect(page.getByTestId('draft-photo')).toHaveCount(1);

  const rows = page.getByTestId('draft-variant');
  await rows.nth(0).getByLabel('Вкус').fill('Мята');
  await rows.nth(0).getByLabel('Остаток').fill('7');
  await page.getByRole('button', { name: 'Добавить вариант' }).click();
  await rows.nth(1).getByLabel('Вкус').fill('Манго');
  await rows.nth(1).getByLabel('Остаток').fill('3');

  await page.getByTestId('save-bar-save').click();
  await expect(page.getByText('Товар создан')).toBeVisible();

  // The owner is in the list with the new product first, not on a half-made card.
  await expect(page).toHaveURL(/\/admin\/shops\/mint-lab\/products\?sort=new$/);
  await expect(page.getByTestId('admin-product-link').first()).toHaveText(productName);

  // Everything is in the database exactly once.
  const { data: created } = await db.from('products').select('id').eq('name', productName);
  expect(created).toHaveLength(1);
  const id = created![0]!.id;
  const { data: variants } = await db.from('product_variants').select('flavor, stock_quantity, price_override_minor').eq('product_id', id).order('sort_order');
  expect(variants).toEqual([
    { flavor: 'Мята', stock_quantity: 7, price_override_minor: null },
    { flavor: 'Манго', stock_quantity: 3, price_override_minor: null },
  ]);
  const { data: images } = await db.from('product_images').select('is_primary, sort_order').eq('product_id', id);
  expect(images).toEqual([{ is_primary: true, sort_order: 0 }]);

  // «Открыть» in the notice (or the link in the list) leads to the card, which shows the same.
  await page.getByTestId('admin-product-link').first().click();
  await expect(page).toHaveURL(new RegExp(`/admin/shops/mint-lab/products/${id}$`));
  await expect(page.getByLabel('Название')).toHaveValue(productName);
  await expect(page.getByTestId('variant-row')).toHaveCount(2);
  await expect(page.getByTestId('product-image-row')).toHaveCount(1);
  // …and «← Все товары» goes back to the same list view.
  await page.getByRole('link', { name: '← Все товары' }).click();
  await expect(page).toHaveURL(/\/admin\/shops\/mint-lab\/products\?sort=new$/);
});
