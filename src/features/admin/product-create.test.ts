import { describe, expect, it } from 'vitest';
import type { ProductInput } from './api';
import {
  comboKey,
  createProductFlow,
  describeIncomplete,
  explainCreateError,
  newCreateProgress,
  type CreateDeps,
  type CreateDraft,
  type CreateProgress,
  type ImageDraft,
  type VariantDraft,
  type VariantRef,
} from './product-create';

const PRODUCT: ProductInput = {
  name: 'Клубничный йогурт',
  description: '',
  category_id: 'cat',
  base_price_minor: 89000,
  discount_price_minor: null,
  is_published: false,
  sort_order: 0,
};

const variant = (key: string, flavor: string | null, stock: number, over: Partial<VariantDraft> = {}): VariantDraft => ({
  key,
  flavor,
  color: null,
  sku: null,
  isActive: true,
  stock,
  ...over,
});
const image = (key: string): ImageDraft => ({ key, file: new File([key], `${key}.webp`, { type: 'image/webp' }) });

const draft = (over: Partial<CreateDraft> = {}): CreateDraft => ({
  product: PRODUCT,
  variants: [variant('v1', 'Клубника', 12), variant('v2', 'Ваниль', 0), variant('v3', 'Банан', 5)],
  images: [image('i1'), image('i2'), image('i3')],
  ...over,
});

/**
 * A tiny "server" behind the dependencies. `failAt('setStock', 2)` makes the 2nd call of setStock throw (before it writes);
 * `lostAt('insertVariants', 1)` makes the 1st call write and THEN throw (the answer is lost).
 */
function fake() {
  const server = {
    products: [] as string[],
    variants: [] as VariantRef[],
    variantInsertions: [] as Array<Array<{ flavor: string | null; color: string | null; sku: string | null; is_active: boolean }>>,
    stock: new Map<string, number>(),
    stockWrites: [] as Array<[string, number]>,
    warehouseWrites: [] as Array<[string, Record<string, number>]>,
    files: [] as string[],
    images: [] as Array<{ productId: string; path: string; sortOrder: number; isPrimary: boolean; alt: string }>,
  };
  const calls: Record<string, number> = {};
  const fail = new Map<string, Set<number>>();
  const lost = new Map<string, Set<number>>();
  const failAt = (name: string, n: number) => void fail.set(name, (fail.get(name) ?? new Set()).add(n));
  const lostAt = (name: string, n: number) => void lost.set(name, (lost.get(name) ?? new Set()).add(n));
  const enter = (name: string) => {
    calls[name] = (calls[name] ?? 0) + 1;
    const n = calls[name]!;
    if (fail.get(name)?.has(n)) throw new Error('Failed to fetch');
    return () => {
      if (lost.get(name)?.has(n)) throw new Error('Failed to fetch');
    };
  };
  let seq = 0;
  const deps: CreateDeps = {
    async insertProduct() {
      const done = enter('insertProduct');
      const id = `p${++seq}`;
      server.products.push(id);
      done();
      return { id };
    },
    async listVariants(productId) {
      enter('listVariants');
      return server.variants.filter((v) => v.id.startsWith(`${productId}:`)).map((v) => ({ ...v }));
    },
    async insertVariants(productId, rows) {
      const done = enter('insertVariants');
      server.variantInsertions.push(rows);
      const created = rows.map((r, i) => ({ id: `${productId}:v${server.variants.length + i}`, flavor: r.flavor, color: r.color }));
      server.variants.push(...created);
      done();
      return created;
    },
    async setStock(variantId, quantity) {
      const done = enter('setStock');
      server.stock.set(variantId, quantity);
      server.stockWrites.push([variantId, quantity]);
      done();
    },
    async setWarehouseStock(variantId, quantities) {
      const done = enter('setWarehouseStock');
      server.warehouseWrites.push([variantId, { ...quantities }]);
      done();
    },
    async uploadImage(productId, file) {
      const done = enter('uploadImage');
      const path = `shop/product/${productId}/${file.name}/${server.files.length}`;
      server.files.push(path);
      done();
      return path;
    },
    async addImage(productId, path, sortOrder, isPrimary, alt) {
      const done = enter('addImage');
      server.images.push({ productId, path, sortOrder, isPrimary, alt });
      done();
    },
  };
  return { deps, server, calls, failAt, lostAt };
}

const stockOf = (s: ReturnType<typeof fake>['server'], flavor: string) => s.stock.get(s.variants.find((v) => v.flavor === flavor)!.id);

describe('createProductFlow — the whole product at once', () => {
  it('writes the product, its variants in ONE batch, the stock of those that have any, and the photos with the first as main', async () => {
    const { deps, server, calls } = fake();
    const progress = newCreateProgress();
    const r = await createProductFlow(deps, draft(), progress);

    expect(r).toEqual({ kind: 'created', productId: 'p1' });
    expect(server.products).toEqual(['p1']);
    expect(calls.insertVariants).toBe(1);
    expect(server.variantInsertions[0]).toEqual([
      { flavor: 'Клубника', color: null, sku: null, is_active: true },
      { flavor: 'Ваниль', color: null, sku: null, is_active: true },
      { flavor: 'Банан', color: null, sku: null, is_active: true },
    ]);
    // Stock 0 is not written (a new variant starts at 0).
    expect(calls.setStock).toBe(2);
    expect(stockOf(server, 'Клубника')).toBe(12);
    expect(stockOf(server, 'Банан')).toBe(5);
    expect(stockOf(server, 'Ваниль')).toBeUndefined();
    // Photos in the order of the form; only the first is main; the alt text is the product name.
    expect(server.images.map((i) => [i.sortOrder, i.isPrimary, i.alt])).toEqual([
      [0, true, 'Клубничный йогурт'],
      [1, false, 'Клубничный йогурт'],
      [2, false, 'Клубничный йогурт'],
    ]);
    expect(server.images.every((i) => i.productId === 'p1')).toBe(true);
    expect(progress.productId).toBe('p1');
    expect(progress.variantsDone).toBe(true);
  });

  it('the batch never carries a price: a variant row has no price field at all', async () => {
    const { deps, server } = fake();
    await createProductFlow(deps, draft(), newCreateProgress());
    for (const row of server.variantInsertions[0]!) expect(Object.keys(row).sort()).toEqual(['color', 'flavor', 'is_active', 'sku']);
  });

  it('a product without photos and with the single default variant', async () => {
    const { deps, server, calls } = fake();
    const r = await createProductFlow(deps, draft({ variants: [variant('v1', null, 0)], images: [] }), newCreateProgress());
    expect(r.kind).toBe('created');
    expect(server.variants).toHaveLength(1);
    expect(server.variants[0]).toMatchObject({ flavor: null, color: null });
    expect(calls.setStock).toBeUndefined();
    expect(calls.uploadImage).toBeUndefined();
    expect(server.images).toEqual([]);
  });

  it('ten photos: all written in the order of the form, only the first one is main', async () => {
    const { deps, server } = fake();
    const images = Array.from({ length: 10 }, (_, i) => image(`i${i}`));
    const r = await createProductFlow(deps, draft({ images }), newCreateProgress());
    expect(r.kind).toBe('created');
    expect(server.images.map((i) => i.sortOrder)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(server.images.filter((i) => i.isPrimary).map((i) => i.sortOrder)).toEqual([0]);
  });

  it('identical flavors of different colors are different variants', async () => {
    const { deps, server } = fake();
    const v = [variant('a', 'Мята', 3, { color: 'Красный' }), variant('b', 'Мята', 4, { color: 'Синий' })];
    const r = await createProductFlow(deps, draft({ variants: v, images: [] }), newCreateProgress());
    expect(r.kind).toBe('created');
    const byColor = (c: string) => server.stock.get(server.variants.find((x) => x.color === c)!.id);
    expect(byColor('Красный')).toBe(3);
    expect(byColor('Синий')).toBe(4);
  });
});

describe('createProductFlow — a failure on every step and the repeat', () => {
  it('the product itself fails → failed_before_product, nothing exists, the repeat on the same page creates exactly one', async () => {
    const f = fake();
    f.failAt('insertProduct', 1);
    const progress = newCreateProgress();
    const first = await createProductFlow(f.deps, draft(), progress);
    expect(first.kind).toBe('failed_before_product');
    expect(first).toHaveProperty('message', expect.stringContaining('ничего не создано'));
    expect(f.server.products).toEqual([]);
    expect(progress.productId).toBeNull();

    const again = await createProductFlow(f.deps, draft(), progress);
    expect(again).toEqual({ kind: 'created', productId: 'p1' });
    expect(f.server.products).toEqual(['p1']);
    expect(f.server.variants).toHaveLength(3);
    expect(f.server.images).toHaveLength(3);
  });

  it('the batch of variants fails → failed_in_step_a with the id; the repeat creates no second product and inserts the variants once', async () => {
    const f = fake();
    f.failAt('insertVariants', 1);
    const progress = newCreateProgress();
    const first = await createProductFlow(f.deps, draft(), progress);
    expect(first).toMatchObject({ kind: 'failed_in_step_a', productId: 'p1' });
    expect(f.server.products).toEqual(['p1']);
    expect(f.server.variants).toEqual([]);
    expect(progress.variantsDone).toBe(false);
    expect(f.calls.setStock).toBeUndefined(); // nothing after the failed step
    expect(f.calls.uploadImage).toBeUndefined();

    const again = await createProductFlow(f.deps, draft(), progress);
    expect(again).toEqual({ kind: 'created', productId: 'p1' });
    expect(f.calls.insertProduct).toBe(1);
    expect(f.server.products).toEqual(['p1']);
    expect(f.server.variants).toHaveLength(3);
    expect(f.calls.insertVariants).toBe(2); // the failed call wrote nothing (one SQL statement), the second wrote all
    expect(f.server.variantInsertions).toHaveLength(1);
    expect(f.server.images).toHaveLength(3);
  });

  it('the answer to the batch is lost AFTER it was written → the repeat finds the variants, does not insert them again, and still writes the stock', async () => {
    const f = fake();
    f.lostAt('insertVariants', 1);
    const progress = newCreateProgress();
    const first = await createProductFlow(f.deps, draft(), progress);
    expect(first.kind).toBe('failed_in_step_a');
    expect(f.server.variants).toHaveLength(3);

    const again = await createProductFlow(f.deps, draft(), progress);
    expect(again.kind).toBe('created');
    expect(f.calls.insertVariants).toBe(1);
    expect(f.server.variants).toHaveLength(3);
    expect(stockOf(f.server, 'Клубника')).toBe(12);
    expect(stockOf(f.server, 'Банан')).toBe(5);
  });

  it('listing the variants fails → failed_in_step_a; the repeat does not duplicate anything', async () => {
    const f = fake();
    f.failAt('listVariants', 1);
    const progress = newCreateProgress();
    expect((await createProductFlow(f.deps, draft(), progress)).kind).toBe('failed_in_step_a');
    expect(f.calls.insertVariants).toBeUndefined();
    expect((await createProductFlow(f.deps, draft(), progress)).kind).toBe('created');
    expect(f.server.products).toEqual(['p1']);
    expect(f.server.variants).toHaveLength(3);
  });

  it('the stock of the 2nd row fails → partial that names the row; the repeat writes only what is missing', async () => {
    const f = fake();
    f.failAt('setStock', 2);
    const progress = newCreateProgress();
    const first = await createProductFlow(f.deps, draft(), progress);
    expect(first).toMatchObject({ kind: 'partial', productId: 'p1', imagesSaved: 3, imagesTotal: 3, missingStock: ['Банан'] });
    expect(first).toHaveProperty('message', 'Товар создан, но сохранилось не всё: остатки не записаны у: Банан.');
    expect(progress.stockWritten).toEqual(new Set(['v1']));
    expect(f.server.images).toHaveLength(3); // the photos do not wait for the stock

    const again = await createProductFlow(f.deps, draft(), progress);
    expect(again).toEqual({ kind: 'created', productId: 'p1' });
    expect(f.calls.setStock).toBe(3); // Клубника once, Банан twice (the first one failed)
    expect(f.server.stockWrites.filter(([, q]) => q === 12)).toHaveLength(1);
    expect(stockOf(f.server, 'Банан')).toBe(5);
    expect(f.calls.insertProduct).toBe(1);
    expect(f.calls.insertVariants).toBe(1);
    expect(f.server.images).toHaveLength(3); // not written twice
  });

  it('the 2nd photo fails → partial «фото 1 из 3», the 3rd is not tried; the repeat does not upload the 1st again', async () => {
    const f = fake();
    f.failAt('uploadImage', 2);
    const progress = newCreateProgress();
    const first = await createProductFlow(f.deps, draft(), progress);
    expect(first).toMatchObject({ kind: 'partial', imagesSaved: 1, imagesTotal: 3, missingStock: [] });
    expect(first).toHaveProperty('message', 'Товар создан, но сохранилось не всё: фото 1 из 3.');
    expect(f.calls.uploadImage).toBe(2); // stopped at the first failure
    expect(f.server.images).toHaveLength(1);
    expect(f.server.images[0]).toMatchObject({ sortOrder: 0, isPrimary: true });

    const again = await createProductFlow(f.deps, draft(), progress);
    expect(again).toEqual({ kind: 'created', productId: 'p1' });
    expect(f.calls.uploadImage).toBe(4); // 1, 2 (failed), 2, 3
    expect(f.server.images.map((i) => [i.sortOrder, i.isPrimary])).toEqual([
      [0, true],
      [1, false],
      [2, false],
    ]);
    expect(new Set(f.server.images.map((i) => i.path)).size).toBe(3);
    expect(f.calls.insertProduct).toBe(1);
    expect(f.calls.insertVariants).toBe(1);
  });

  it('a file reached the storage but its row failed → the repeat uses that file instead of uploading another one', async () => {
    const f = fake();
    f.failAt('addImage', 2);
    const progress = newCreateProgress();
    expect((await createProductFlow(f.deps, draft(), progress)).kind).toBe('partial');
    expect(f.calls.uploadImage).toBe(2);
    expect(progress.uploaded.size).toBe(2);
    expect(progress.imagesWritten).toEqual(new Set(['i1']));

    expect((await createProductFlow(f.deps, draft(), progress)).kind).toBe('created');
    expect(f.calls.uploadImage).toBe(3); // 1, 2, and only the 3rd after that
    expect(f.server.files).toHaveLength(3);
    expect(f.server.images.map((i) => i.sortOrder)).toEqual([0, 1, 2]);
  });

  it('stock and photos fail together → one partial that lists both', async () => {
    const f = fake();
    f.failAt('setStock', 1);
    f.failAt('addImage', 1);
    const r = await createProductFlow(f.deps, draft(), newCreateProgress());
    expect(r).toMatchObject({ kind: 'partial', imagesSaved: 0, imagesTotal: 3, missingStock: ['Клубника'] });
    expect(r).toHaveProperty('message', 'Товар создан, но сохранилось не всё: фото 0 из 3; остатки не записаны у: Клубника.');
  });

  it('a failure on every step in a row still ends with one product, one set of variants, one set of photos', async () => {
    const f = fake();
    f.failAt('insertProduct', 1);
    f.failAt('insertVariants', 1);
    f.failAt('setStock', 1);
    f.failAt('uploadImage', 2);
    const progress = newCreateProgress();
    const kinds: string[] = [];
    for (let i = 0; i < 6 && kinds.at(-1) !== 'created'; i++) kinds.push((await createProductFlow(f.deps, draft(), progress)).kind);
    expect(kinds).toEqual(['failed_before_product', 'failed_in_step_a', 'partial', 'created']);
    expect(f.server.products).toHaveLength(1);
    expect(f.server.variants).toHaveLength(3);
    expect(f.server.images).toHaveLength(3);
    expect(f.server.files).toHaveLength(3);
    expect(f.server.stockWrites).toHaveLength(2);
  });

  it('a second press while the product already exists (progress remembers it) does not create another one', async () => {
    const f = fake();
    const progress: CreateProgress = { ...newCreateProgress(), productId: 'p1' };
    f.server.products.push('p1');
    const r = await createProductFlow(f.deps, draft(), progress);
    expect(r).toMatchObject({ kind: 'created', productId: 'p1' });
    expect(f.calls.insertProduct).toBeUndefined();
    expect(f.server.products).toEqual(['p1']);
  });

  it('a repeat after full success changes nothing on the server', async () => {
    const f = fake();
    const progress = newCreateProgress();
    await createProductFlow(f.deps, draft(), progress);
    const before = JSON.stringify([f.server.products, f.server.variants, f.server.stockWrites, f.server.files, f.server.images]);
    const again = await createProductFlow(f.deps, draft(), progress);
    expect(again.kind).toBe('created');
    expect(JSON.stringify([f.server.products, f.server.variants, f.server.stockWrites, f.server.files, f.server.images])).toBe(before);
  });

  it('a row with an empty flavor and color is named «Основной вариант» in the list of the missing', async () => {
    const f = fake();
    f.failAt('setStock', 1);
    const r = await createProductFlow(f.deps, draft({ variants: [variant('v1', null, 9)], images: [] }), newCreateProgress());
    expect(r).toMatchObject({ kind: 'partial', missingStock: ['Основной вариант'] });
  });
});

describe('createProductFlow — a shop with warehouses (the stock goes by warehouse)', () => {
  const byWarehouse = (flavor: string, key: string, warehouseStock: Record<string, number>): VariantDraft => variant(key, flavor, 0, { warehouseStock });
  const wdraft = (over: Partial<CreateDraft> = {}): CreateDraft =>
    draft({
      variants: [byWarehouse('Клубника', 'v1', { wa: 12, wc: 3 }), byWarehouse('Ваниль', 'v2', {}), byWarehouse('Банан', 'v3', { wb: 5 })],
      images: [],
      ...over,
    });
  const writeOf = (s: ReturnType<typeof fake>['server'], flavor: string) => s.warehouseWrites.find(([id]) => id === s.variants.find((v) => v.flavor === flavor)!.id)?.[1];

  it('writes only the rows that hold something, only the warehouses given, and never the old single number', async () => {
    const { deps, server, calls } = fake();
    const r = await createProductFlow(deps, wdraft(), newCreateProgress());
    expect(r).toEqual({ kind: 'created', productId: 'p1' });
    expect(calls.setWarehouseStock).toBe(2);
    expect(writeOf(server, 'Клубника')).toEqual({ wa: 12, wc: 3 });
    expect(writeOf(server, 'Банан')).toEqual({ wb: 5 });
    expect(writeOf(server, 'Ваниль')).toBeUndefined(); // an empty set writes nothing
    expect(calls.setStock).toBeUndefined();
  });

  it('a variant with a warehouse set is never written through setStock, even when its `stock` is not 0', async () => {
    const { deps, calls } = fake();
    const v = [variant('v1', 'Клубника', 9, { warehouseStock: { wa: 1 } })];
    await createProductFlow(deps, draft({ variants: v, images: [] }), newCreateProgress());
    expect(calls.setStock).toBeUndefined();
    expect(calls.setWarehouseStock).toBe(1);
  });

  it('rows without a warehouse set keep the old path word for word (setStock, no warehouse call)', async () => {
    const { deps, calls } = fake();
    const r = await createProductFlow(deps, draft({ images: [] }), newCreateProgress());
    expect(r.kind).toBe('created');
    expect(calls.setStock).toBe(2);
    expect(calls.setWarehouseStock).toBeUndefined();
  });

  it('the write of the 2nd row fails → partial that names the row; the repeat writes only the missing row, no second product', async () => {
    const f = fake();
    f.failAt('setWarehouseStock', 2);
    const progress = newCreateProgress();
    const first = await createProductFlow(f.deps, wdraft(), progress);
    expect(first).toMatchObject({ kind: 'partial', productId: 'p1', missingStock: ['Банан'] });
    expect(first).toHaveProperty('message', 'Товар создан, но сохранилось не всё: остатки не записаны у: Банан.');
    expect(progress.stockWritten).toEqual(new Set(['v1']));

    const again = await createProductFlow(f.deps, wdraft(), progress);
    expect(again).toEqual({ kind: 'created', productId: 'p1' });
    expect(f.calls.setWarehouseStock).toBe(3); // Клубника once, Банан twice (the first try failed)
    expect(f.server.warehouseWrites.filter(([, q]) => q.wa === 12)).toHaveLength(1);
    expect(writeOf(f.server, 'Банан')).toEqual({ wb: 5 });
    expect(f.calls.insertProduct).toBe(1);
    expect(f.calls.insertVariants).toBe(1);
    expect(f.server.products).toEqual(['p1']);
  });

  it('a failure on the variants step comes before any warehouse write; the repeat creates no second product', async () => {
    const f = fake();
    f.failAt('insertVariants', 1);
    const progress = newCreateProgress();
    expect((await createProductFlow(f.deps, wdraft(), progress)).kind).toBe('failed_in_step_a');
    expect(f.calls.setWarehouseStock).toBeUndefined();
    expect((await createProductFlow(f.deps, wdraft(), progress)).kind).toBe('created');
    expect(f.server.products).toEqual(['p1']);
    expect(f.server.warehouseWrites).toHaveLength(2);
  });

  it('a repeat after full success writes nothing again', async () => {
    const f = fake();
    const progress = newCreateProgress();
    await createProductFlow(f.deps, wdraft(), progress);
    const before = JSON.stringify(f.server.warehouseWrites);
    expect((await createProductFlow(f.deps, wdraft(), progress)).kind).toBe('created');
    expect(JSON.stringify(f.server.warehouseWrites)).toBe(before);
  });
});

describe('messages', () => {
  it('a taken SKU and a duplicate flavor/color are explained, a raw server text is never shown', () => {
    const sku = new Error('duplicate key value violates unique constraint "product_variants_sku_uidx"');
    expect(explainCreateError(sku, 'variants')).toBe('Такой SKU уже занят другим вариантом магазина. Измените SKU.');
    const combo = new Error('duplicate key value violates unique constraint "product_variants_combo_uidx"');
    expect(explainCreateError(combo, 'variants')).toBe('Такое сочетание вкус/цвет уже есть.');
    expect(explainCreateError(new Error('permission denied for table products'), 'product')).toMatch(/Нет прав/);
    for (const step of ['product', 'variants', 'stock', 'photo'] as const) {
      expect(explainCreateError(new Error('PGRST301: boom {"code":"X"}'), step)).not.toMatch(/PGRST|boom/);
    }
  });

  it('describeIncomplete lists only what is missing', () => {
    expect(describeIncomplete({ imagesSaved: 2, imagesTotal: 3, missingStock: [] })).toBe('Товар создан, но сохранилось не всё: фото 2 из 3.');
    expect(describeIncomplete({ imagesSaved: 3, imagesTotal: 3, missingStock: ['А', 'Б'] })).toBe('Товар создан, но сохранилось не всё: остатки не записаны у: А, Б.');
  });

  it('comboKey tells apart a null from an empty-looking pair', () => {
    expect(comboKey({ flavor: 'a', color: null })).not.toBe(comboKey({ flavor: null, color: 'a' }));
  });
});
