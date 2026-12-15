import type { ProductInput } from './api';

/**
 * Creating a product «in one pass»: the product, its variants with their stock and its photos from one form.
 *
 * The server has no transaction around all of it, so the steps run one after another and the function is built to be
 * REPEATED after any failure without duplicating anything:
 *  - step A (mandatory): the product → its variants in ONE batch insert (one SQL statement, all or nothing) → the stock
 *    of every variant that has any;
 *  - step B: the photos one by one (the first one is the main one).
 * `progress` is the memory of the attempts (the page keeps it for as long as it is open): the id of the created product,
 * the rows whose stock and photos are already written. A repeat skips what is done.
 *
 * Why no client-generated product id (the usual way to make an insert idempotent): the `authenticated` role may insert
 * only the columns listed in the grant on `products` (20261014090100, 20261113090000), and `id` is not one of them. So the
 * id comes from the server and is remembered in `progress` right after step A.1. The risk that is left: the product row
 * was written but the answer never arrived (the page does not learn the id) — a repeat then creates a second product.
 *
 * Pure: no React, no supabase. Every effect goes through `CreateDeps`, so every failure is testable by a stub.
 */

export interface VariantDraft {
  /** Stable id of the row in the form (never sent to the server). */
  key: string;
  flavor: string | null;
  color: string | null;
  sku: string | null;
  isActive: boolean;
  /** Exact stock to write; 0 writes nothing (a new variant starts at 0). Always 0 when `warehouseStock` is given. */
  stock: number;
  /**
   * A shop with several warehouses: the exact stock by warehouse id, only the warehouses that hold something (> 0). When it is
   * given (even empty) the variant is written ONLY through `setWarehouseStock` and never through `setStock`; when it is absent
   * the single number `stock` is used, as before.
   */
  warehouseStock?: Record<string, number>;
}

export interface ImageDraft {
  /** Stable id of the photo in the form (never sent to the server). */
  key: string;
  /** Already checked and compressed by `prepareImage`. */
  file: File;
}

export interface CreateDraft {
  product: ProductInput;
  variants: VariantDraft[];
  images: ImageDraft[];
}

/** What a variant row is when written to the server (a variant has no price of its own). */
export interface NewVariantRow {
  flavor: string | null;
  color: string | null;
  sku: string | null;
  is_active: boolean;
}

export interface VariantRef {
  id: string;
  flavor: string | null;
  color: string | null;
}

export interface CreateDeps {
  /** Inserts the product row and returns the id the server gave it. */
  insertProduct(input: ProductInput): Promise<{ id: string }>;
  /** The variants the product has right now. */
  listVariants(productId: string): Promise<VariantRef[]>;
  /** One batch insert of all the variants; returns the created rows. */
  insertVariants(productId: string, rows: NewVariantRow[]): Promise<VariantRef[]>;
  setStock(variantId: string, quantity: number): Promise<unknown>;
  /** Shop with warehouses: sets the exact stock of the variant at the given warehouses (the other warehouses stay 0). Safe to repeat. */
  setWarehouseStock(variantId: string, quantities: Record<string, number>): Promise<unknown>;
  /** Puts the file into the storage (the path holds the product id); returns the path. */
  uploadImage(productId: string, file: File): Promise<string>;
  /** Adds the `product_images` row. */
  addImage(productId: string, path: string, sortOrder: number, isPrimary: boolean, alt: string): Promise<unknown>;
}

/** What has been done so far; mutated by `createProductFlow`, kept by the caller between the attempts. */
export interface CreateProgress {
  productId: string | null;
  /** The variants exist (inserted by this or an earlier attempt). From then on the rows of the draft are no longer sent. */
  variantsDone: boolean;
  /** Keys of the variant rows whose stock is written. */
  stockWritten: Set<string>;
  /** Photo key → path of the file already in the storage (an upload that succeeded but whose row did not). */
  uploaded: Map<string, string>;
  /** Keys of the photos whose `product_images` row is written. */
  imagesWritten: Set<string>;
}

export function newCreateProgress(): CreateProgress {
  return { productId: null, variantsDone: false, stockWritten: new Set(), uploaded: new Map(), imagesWritten: new Set() };
}

export type CreateOutcome =
  /** Everything is saved. */
  | { kind: 'created'; productId: string }
  /** The product and its variants exist; some stock or photos are not written (the owner finishes on the product page). */
  | { kind: 'partial'; productId: string; imagesSaved: number; imagesTotal: number; missingStock: string[]; message: string }
  /** Nothing was created: a repeat on the same page is safe. */
  | { kind: 'failed_before_product'; message: string }
  /** The product exists but its variants do not; a repeat with the same `progress` is safe. */
  | { kind: 'failed_in_step_a'; productId: string; message: string };

export type CreateStep = 'product' | 'variants' | 'stock' | 'photo';

/** A server's refusal in words of the owner. The raw PostgREST/Postgres text is never shown as is. */
export function explainCreateError(e: unknown, step: CreateStep): string {
  const text = e instanceof Error ? e.message : '';
  if (/product_variants_sku_uidx|sku/i.test(text) && /duplicate|unique/i.test(text)) return 'Такой SKU уже занят другим вариантом магазина. Измените SKU.';
  if (/duplicate|unique/i.test(text) && step === 'variants') return 'Такое сочетание вкус/цвет уже есть.';
  if (/permission denied|row-level security|not allowed|forbidden|jwt/i.test(text)) return 'Нет прав на это действие или сессия истекла. Войдите заново и повторите.';
  switch (step) {
    case 'product':
      return 'Не удалось создать товар. Проверьте соединение и повторите: ничего не создано.';
    case 'variants':
      return 'Товар создан, но варианты не записались. Повторите: товар второй раз не создастся.';
    case 'stock':
      return 'Не удалось записать остаток.';
    case 'photo':
      return 'Не удалось загрузить фото.';
  }
}

/** «Товар создан, но сохранилось не всё: фото 2 из 3; остатки не записаны у: Клубника, Ваниль.» */
export function describeIncomplete(r: { imagesSaved: number; imagesTotal: number; missingStock: readonly string[] }): string {
  const parts: string[] = [];
  if (r.imagesSaved < r.imagesTotal) parts.push(`фото ${r.imagesSaved} из ${r.imagesTotal}`);
  if (r.missingStock.length) parts.push(`остатки не записаны у: ${r.missingStock.join(', ')}`);
  return `Товар создан, но сохранилось не всё: ${parts.join('; ')}.`;
}

/** The combination that identifies a variant of one product (the database keeps flavor/color unique per product). */
export const comboKey = (v: { flavor: string | null; color: string | null }): string => `${v.flavor ?? ''}\u0000${v.color ?? ''}`;

const variantTitle = (v: VariantDraft): string => [v.flavor, v.color].filter(Boolean).join(' · ') || 'Основной вариант';

export async function createProductFlow(deps: CreateDeps, draft: CreateDraft, progress: CreateProgress): Promise<CreateOutcome> {
  // ---- A.1 the product (once; a repeat finds its id in `progress`) ----------------------------------------------
  if (progress.productId === null) {
    try {
      progress.productId = (await deps.insertProduct(draft.product)).id;
    } catch (e) {
      return { kind: 'failed_before_product', message: explainCreateError(e, 'product') };
    }
  }
  const productId = progress.productId;

  // ---- A.2 the variants, in one batch, and only when the product has none yet ------------------------------------
  let refs: VariantRef[];
  try {
    refs = await deps.listVariants(productId);
    if (refs.length === 0) {
      refs = await deps.insertVariants(
        productId,
        draft.variants.map((v) => ({ flavor: v.flavor, color: v.color, sku: v.sku, is_active: v.isActive })),
      );
    }
    progress.variantsDone = true;
  } catch (e) {
    return { kind: 'failed_in_step_a', productId, message: explainCreateError(e, 'variants') };
  }
  const idByCombo = new Map(refs.map((r) => [comboKey(r), r.id]));

  // ---- A.3 the stock of the variants that have any, each row once ------------------------------------------------
  // A row with `warehouseStock` goes only through the warehouses (the server of such a shop refuses the single number).
  const missingStock: string[] = [];
  for (const v of draft.variants) {
    const byWarehouse = v.warehouseStock;
    const hasStock = byWarehouse !== undefined ? Object.keys(byWarehouse).length > 0 : v.stock > 0;
    if (!hasStock || progress.stockWritten.has(v.key)) continue;
    const variantId = idByCombo.get(comboKey(v));
    if (!variantId) {
      missingStock.push(variantTitle(v));
      continue;
    }
    try {
      if (byWarehouse !== undefined) await deps.setWarehouseStock(variantId, byWarehouse);
      else await deps.setStock(variantId, v.stock);
      progress.stockWritten.add(v.key);
    } catch {
      missingStock.push(variantTitle(v));
    }
  }

  // ---- B the photos, one by one; the first failure stops the rest ------------------------------------------------
  const imagesTotal = draft.images.length;
  for (const [index, image] of draft.images.entries()) {
    if (progress.imagesWritten.has(image.key)) continue;
    try {
      let path = progress.uploaded.get(image.key);
      if (path === undefined) {
        path = await deps.uploadImage(productId, image.file);
        progress.uploaded.set(image.key, path);
      }
      await deps.addImage(productId, path, index, index === 0, draft.product.name);
      progress.imagesWritten.add(image.key);
    } catch {
      break;
    }
  }
  const imagesSaved = draft.images.filter((i) => progress.imagesWritten.has(i.key)).length;

  if (imagesSaved < imagesTotal || missingStock.length > 0) {
    const part = { imagesSaved, imagesTotal, missingStock };
    return { kind: 'partial', productId, ...part, message: describeIncomplete(part) };
  }
  return { kind: 'created', productId };
}
