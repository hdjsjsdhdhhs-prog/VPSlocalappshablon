import { findDuplicateCombos, variantFormSchema, variantLabel } from '@/domain/variants';
import type { Warehouse } from '@/domain/warehouses';
import type { VariantDraft } from './product-create';
import { diffStockEdits } from './stock-grid';

/**
 * The variant rows of the «new product» form while they are only a draft: what the owner typed (strings), checked as a
 * whole before «Создать товар». The limits and texts are those of `variantFormSchema` (the same as when a variant of
 * an existing product is saved) plus the duplicate rules; nothing here talks to the server.
 */
export interface VariantRowState {
  key: string;
  flavor: string;
  color: string;
  sku: string;
  stock: string;
  isActive: boolean;
  /**
   * A shop with several warehouses: what is typed in the field of each warehouse, by warehouse id. Absent or a missing key = the
   * field is untouched (empty, counts as 0). `stock` stays '0' in this mode and is not checked.
   */
  warehouseStock?: Record<string, string>;
}

export type RowField = 'flavor' | 'color' | 'sku' | 'stock';

/** The first problem of a row: which field to mark and what to say. */
export interface RowError {
  field: RowField;
  message: string;
}

export const MAX_DRAFT_PHOTOS = 10;

let rowSeq = 0;
/** A key for a new row of the form (it only has to differ from the keys of the other rows). */
export const nextRowKey = (): string => `row${++rowSeq}`;

export const newVariantRow = (key: string): VariantRowState => ({ key, flavor: '', color: '', sku: '', stock: '0', isActive: true });

/** The title of a row's card: its flavor and color, «Основной вариант» for the first one while it has none, else its number. */
export function rowTitle(row: Pick<VariantRowState, 'flavor' | 'color'>, index: number): string {
  return variantLabel({ flavor: row.flavor.trim() || null, color: row.color.trim() || null }) || (index === 0 ? 'Основной вариант' : `Вариант ${index + 1}`);
}

/** True while the rows are exactly what the form starts with (one untouched row): then they do not make the form dirty. */
export function areRowsPristine(rows: readonly VariantRowState[]): boolean {
  if (rows.length !== 1) return false;
  const r = rows[0]!;
  // A shop with warehouses: the fields of the warehouses count like the single stock field — empty or «0» is untouched.
  const warehousesUntouched = Object.values(r.warehouseStock ?? {}).every((text) => text.trim() === '' || text.trim() === '0');
  return r.flavor === '' && r.color === '' && r.sku === '' && r.stock === '0' && r.isActive && warehousesUntouched;
}

/** The texts of the warehouse fields of a row, for the check and the «Всего» chip: an empty field counts as 0. */
export function warehouseFieldTexts(warehouses: readonly Pick<Warehouse, 'id'>[], row: Pick<VariantRowState, 'warehouseStock'>): Record<string, string> {
  return Object.fromEntries(
    warehouses.map((w) => {
      const text = row.warehouseStock?.[w.id] ?? '';
      return [w.id, text.trim() === '' ? '0' : text];
    }),
  );
}

export interface RowsCheck {
  ok: boolean;
  /** Row key → its first problem. */
  errors: Record<string, RowError>;
  /** Shop with warehouses: row key → { warehouse id → message } for the fields that hold a wrong number. Empty otherwise. */
  stockErrors: Record<string, Record<string, string>>;
  /** The rows as the flow writes them (only meaningful when `ok`). */
  drafts: VariantDraft[];
}

export interface ValidateOptions {
  /**
   * The shop keeps stock per warehouse and the warehouses are known: the single `stock` field is not checked, the warehouse fields
   * are, and `drafts[i].warehouseStock` holds the warehouses with a number above 0. Without it the rows are checked as before.
   */
  warehouses?: readonly Pick<Warehouse, 'id'>[];
}

const STOCK_TEXT = /^\d{1,7}$/;

export function validateVariantRows(rows: readonly VariantRowState[], options: ValidateOptions = {}): RowsCheck {
  const { warehouses } = options;
  const errors: Record<string, RowError> = {};
  const stockErrors: Record<string, Record<string, string>> = {};
  const drafts: VariantDraft[] = [];

  for (const row of rows) {
    // A shop with warehouses: the numbers are checked per warehouse (an empty field is 0) and only those above 0 are kept.
    let warehouseStock: Record<string, number> | undefined;
    if (warehouses) {
      const diff = diffStockEdits({}, warehouseFieldTexts(warehouses, row));
      if (diff.ok) warehouseStock = diff.changes;
      else {
        stockErrors[row.key] = diff.errors;
        warehouseStock = {};
      }
    }
    const withWarehouses = warehouseStock === undefined ? {} : { warehouseStock };

    // Not `variantFormSchema.stock` alone: for «abc» it answers in English.
    if (!warehouses && !STOCK_TEXT.test(row.stock.trim())) {
      errors[row.key] = { field: 'stock', message: 'Остаток: целое число от 0' };
      drafts.push({ key: row.key, flavor: null, color: null, sku: null, isActive: row.isActive, stock: 0 });
      continue;
    }
    const parsed = variantFormSchema.safeParse({
      flavor: row.flavor,
      color: row.color,
      sku: row.sku,
      stock: warehouses ? '0' : row.stock,
      isActive: row.isActive,
    });
    if (!parsed.success) {
      const field = parsed.error.issues[0]?.path[0];
      const where: RowField = field === 'flavor' || field === 'color' || field === 'sku' || field === 'stock' ? field : 'flavor';
      const message =
        where === 'sku' ? 'SKU не длиннее 64 символов' : where === 'stock' ? (parsed.error.issues[0]?.message ?? 'Ошибка') : 'Не длиннее 60 символов';
      errors[row.key] = { field: where, message };
      drafts.push({ key: row.key, flavor: null, color: null, sku: null, isActive: row.isActive, stock: 0, ...withWarehouses });
      continue;
    }
    const v = parsed.data;
    drafts.push({ key: row.key, flavor: v.flavor || null, color: v.color || null, sku: v.sku || null, isActive: v.isActive, stock: v.stock, ...withWarehouses });
  }

  // The same flavor and color twice would break the unique index of the database: the later row is the one to change.
  const combos = rows.map((r) => ({ flavor: r.flavor.trim() || null, color: r.color.trim() || null }));
  for (const i of findDuplicateCombos(combos)) {
    const key = rows[i]!.key;
    errors[key] ??= { field: 'flavor', message: 'Такое сочетание вкус/цвет уже есть' };
  }
  // The same SKU twice: the database keeps SKUs unique inside a shop.
  const seenSku = new Set<string>();
  for (const d of drafts) {
    if (!d.sku) continue;
    if (seenSku.has(d.sku)) errors[d.key] ??= { field: 'sku', message: 'Такой SKU уже есть в этом товаре' };
    seenSku.add(d.sku);
  }

  return { ok: Object.keys(errors).length === 0 && Object.keys(stockErrors).length === 0, errors, stockErrors, drafts };
}
