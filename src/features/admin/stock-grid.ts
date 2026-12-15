import { STOCK_QUANTITY_MAX, type Warehouse, type WarehouseStockRow } from '@/domain/warehouses';

/**
 * Stock by warehouse (design/03-warehouses.md §7.2): the «variant × warehouse» grid, the diff of an edit, the checks of the
 * «Пополнить» and «Перенести» windows. Pure functions: no React, no network. The server re-checks everything.
 */

const MAX_TEXT = '1 000 000';
const OUT_OF_RANGE = `Не больше ${MAX_TEXT}.`;

// ---- one number typed by a person ----------------------------------------------------------------------------------------

export type QuantityParse = { ok: true; value: number } | { ok: false; error: string };

/**
 * A whole number from 0 to 1 000 000 typed into a field. Surrounding spaces are ignored; an empty field, a sign, a decimal
 * point or exponent, a space inside, a letter and non-Latin digits («١٢») are refused. Leading zeros are fine.
 */
export function parseQuantityInput(text: string): QuantityParse {
  const trimmed = text.trim();
  if (trimmed === '') return { ok: false, error: 'Введите число.' };
  if (!/^[0-9]+$/.test(trimmed)) return { ok: false, error: 'Только целое число, без знаков и пробелов.' };
  const value = Number(trimmed);
  if (value > STOCK_QUANTITY_MAX) return { ok: false, error: OUT_OF_RANGE };
  return { ok: true, value };
}

/** A field may hold the typed text or an already parsed number (a number must itself be a valid whole quantity). */
function parseField(raw: string | number): QuantityParse {
  if (typeof raw === 'string') return parseQuantityInput(raw);
  if (!Number.isInteger(raw) || raw < 0) return { ok: false, error: 'Только целое число, без знаков и пробелов.' };
  if (raw > STOCK_QUANTITY_MAX) return { ok: false, error: OUT_OF_RANGE };
  return { ok: true, value: raw };
}

// ---- the grid ------------------------------------------------------------------------------------------------------------------

export interface StockCell {
  warehouseId: string;
  quantity: number;
  /** A disabled warehouse keeps its stock, but the stock is not sold and not in the total. */
  isActive: boolean;
}

export interface StockGridRow {
  variantId: string;
  /** One cell per warehouse, in the order of `warehouses`. */
  cells: StockCell[];
  /** Sum over the ACTIVE warehouses, like the server (private.sync_variant_total). */
  total: number;
}

export interface StockGrid {
  rows: StockGridRow[];
  /** Per warehouse: everything lying there over all given variants (a disabled warehouse shows its own stock too). */
  warehouseTotals: Record<string, number>;
  /** Sum of the totals of the variants: what the shop sells. */
  total: number;
}

const wholeQuantity = (value: number): number => Math.min(STOCK_QUANTITY_MAX, Math.max(0, Math.trunc(value)));

/**
 * The grid from the rows of admin_variant_warehouse_stock. No row means 0; a row of a variant or a warehouse that is not
 * given is ignored; for a repeated pair the last row wins. Variants and warehouses keep the order they are given in.
 */
export function buildStockGrid({
  variants,
  warehouses,
  rows,
}: {
  variants: readonly { id: string }[];
  warehouses: readonly Pick<Warehouse, 'id' | 'isActive'>[];
  rows: readonly WarehouseStockRow[];
}): StockGrid {
  const byPair = new Map<string, number>();
  for (const r of rows) byPair.set(`${r.variant_id}\u0000${r.warehouse_id}`, wholeQuantity(r.quantity));

  const warehouseTotals: Record<string, number> = Object.fromEntries(warehouses.map((w) => [w.id, 0]));
  let total = 0;
  const gridRows = variants.map((variant): StockGridRow => {
    let rowTotal = 0;
    const cells = warehouses.map((w): StockCell => {
      const quantity = byPair.get(`${variant.id}\u0000${w.id}`) ?? 0;
      warehouseTotals[w.id] = (warehouseTotals[w.id] ?? 0) + quantity;
      if (w.isActive) rowTotal += quantity;
      return { warehouseId: w.id, quantity, isActive: w.isActive };
    });
    total += rowTotal;
    return { variantId: variant.id, cells, total: rowTotal };
  });
  return { rows: gridRows, warehouseTotals, total };
}

/**
 * What lies at each warehouse over all variants: { warehouseId → sum }, from the rows of admin_variant_warehouse_stock. A
 * disabled warehouse counts too (its stock is still there). A warehouse without any row is simply absent: read it with `?? 0`.
 * Rows of warehouses the screen does not show are harmless: the screen only looks its own warehouses up.
 */
export function warehouseTotals(rows: readonly WarehouseStockRow[]): Map<string, number> {
  const totals = new Map<string, number>();
  for (const r of rows) totals.set(r.warehouse_id, (totals.get(r.warehouse_id) ?? 0) + wholeQuantity(r.quantity));
  return totals;
}

// ---- the edit of one variant ---------------------------------------------------------------------------------------------

export type StockEditResult =
  | { ok: true; /** Only the warehouses whose number changed: the argument of admin_set_variant_warehouse_stock. */ changes: Record<string, number> }
  | { ok: false; /** Message by warehouse id; nothing is sent while any field is wrong. */ errors: Record<string, string> };

/**
 * `original` is what the server holds ({ warehouseId → quantity }, a missing key is 0), `edited` is what the fields hold now
 * (text or number, by warehouse id). Result: the warehouses that changed, or errors by field. A warehouse that is not in
 * `edited` is not touched.
 */
export function diffStockEdits(
  original: Readonly<Record<string, number>>,
  edited: Readonly<Record<string, string | number>>,
): StockEditResult {
  const errors: Record<string, string> = {};
  const changes: Record<string, number> = {};
  for (const [warehouseId, raw] of Object.entries(edited)) {
    const parsed = parseField(raw);
    if (!parsed.ok) {
      errors[warehouseId] = parsed.error;
      continue;
    }
    if (parsed.value !== (original[warehouseId] ?? 0)) changes[warehouseId] = parsed.value;
  }
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, changes };
}

// ---- «Пополнить» ---------------------------------------------------------------------------------------------------------------

/** What lies at the warehouse after adding `delta`; null while the number is not a valid addition. */
export function quantityAfterAdd({ current, delta }: { current: number; delta: string | number }): number | null {
  return validateAdd({ current, delta }) === null ? current + addAmount(delta) : null;
}

function addAmount(delta: string | number): number {
  const parsed = parseField(delta);
  return parsed.ok ? parsed.value : 0;
}

/** Message for the «Пополнить» window, or null: the addition is 1…1 000 000 and the result stays within 1 000 000. */
export function validateAdd({ current, delta }: { current: number; delta: string | number }): string | null {
  const parsed = parseField(delta);
  if (!parsed.ok) return parsed.error;
  if (parsed.value < 1) return 'Введите число от 1.';
  if (current + parsed.value > STOCK_QUANTITY_MAX) return `Итог не может быть больше ${MAX_TEXT}.`;
  return null;
}

// ---- «Перенести» -----------------------------------------------------------------------------------------------------------------

export interface TransferInput {
  from: string | null;
  to: string | null;
  /** What lies at `from` now. */
  available: number;
  quantity: string | number;
  /** What lies at `to` now; when given, the result there must stay within 1 000 000. */
  targetCurrent?: number;
}

/** Message for the «Перенести» window, or null: two different warehouses, 1 ≤ quantity ≤ available. */
export function validateTransfer({ from, to, available, quantity, targetCurrent }: TransferInput): string | null {
  if (!from) return 'Выберите склад, откуда переносить.';
  if (!to) return 'Выберите склад, куда переносить.';
  if (from === to) return 'Выберите два разных склада.';
  const parsed = parseField(quantity);
  if (!parsed.ok) return parsed.error;
  if (parsed.value < 1) return 'Введите число от 1.';
  if (parsed.value > available) return `На складе только ${available} шт.`;
  if (targetCurrent !== undefined && targetCurrent + parsed.value > STOCK_QUANTITY_MAX) {
    return `Итог на складе не может быть больше ${MAX_TEXT}.`;
  }
  return null;
}

/** The «итог после» line of the window: both numbers after the transfer; null while the input is not valid. */
export function quantitiesAfterTransfer(input: TransferInput & { targetCurrent: number }): { from: number; to: number } | null {
  if (validateTransfer(input) !== null) return null;
  const amount = addAmount(input.quantity);
  return { from: input.available - amount, to: input.targetCurrent + amount };
}

// ---- the stock block of one variant row (design/03 §7.2) ------------------------------------------------------------------------

/** Active warehouses first, disabled ones last; inside each group the given (server) order is kept. */
export function orderForStock<T extends Pick<Warehouse, 'isActive'>>(warehouses: readonly T[]): T[] {
  return [...warehouses.filter((w) => w.isActive), ...warehouses.filter((w) => !w.isActive)];
}

/** Saved quantities by variant: { variantId → { warehouseId → quantity } }. No row = not listed = 0. A repeated pair: the last row wins. */
export function stockByVariant(rows: readonly WarehouseStockRow[]): Map<string, Record<string, number>> {
  const result = new Map<string, Record<string, number>>();
  for (const r of rows) {
    const quantities = result.get(r.variant_id) ?? {};
    quantities[r.warehouse_id] = wholeQuantity(r.quantity);
    result.set(r.variant_id, quantities);
  }
  return result;
}

/**
 * What the fields of a row hold: what the person typed for a warehouse, or the saved number (a missing key is 0) as text.
 * `typed` only holds the fields that were touched, so a number that changes on the server shows up in an untouched field.
 */
export function stockFieldValues(
  warehouses: readonly Pick<Warehouse, 'id'>[],
  saved: Readonly<Record<string, number>>,
  typed: Readonly<Record<string, string>> = {},
): Record<string, string> {
  return Object.fromEntries(warehouses.map((w) => [w.id, typed[w.id] ?? String(saved[w.id] ?? 0)]));
}

/** The sum the shop sells: saved numbers of the ACTIVE warehouses (like the server's total). */
export function savedActiveTotal(warehouses: readonly Pick<Warehouse, 'id' | 'isActive'>[], saved: Readonly<Record<string, number>>): number {
  return warehouses.reduce((sum, w) => (w.isActive ? sum + (saved[w.id] ?? 0) : sum), 0);
}

/**
 * The «Всего» chip while a person types: the sum of the ACTIVE warehouses' fields. While any field (a disabled warehouse's too)
 * is not a valid number, the saved total is shown instead of a guess.
 */
export function liveTotal(
  edited: Readonly<Record<string, string>>,
  warehouses: readonly Pick<Warehouse, 'id' | 'isActive'>[],
  savedTotal: number,
): number {
  let sum = 0;
  for (const w of warehouses) {
    const parsed = parseQuantityInput(edited[w.id] ?? '0');
    if (!parsed.ok) return savedTotal;
    if (w.isActive) sum += parsed.value;
  }
  return sum;
}

/** The warehouses «Откуда» may offer: only those with something to move. */
export function transferSources<T extends Pick<Warehouse, 'id'>>(warehouses: readonly T[], saved: Readonly<Record<string, number>>): T[] {
  return warehouses.filter((w) => (saved[w.id] ?? 0) > 0);
}

/**
 * The window's starting choice: «Откуда» — the warehouse with the most stock (the first one on a tie), «Куда» — the first ACTIVE
 * other warehouse, else the first other one. Both null while there is nothing to move.
 */
export function transferDefaults(
  warehouses: readonly Pick<Warehouse, 'id' | 'isActive'>[],
  saved: Readonly<Record<string, number>>,
): { from: string | null; to: string | null } {
  let from: string | null = null;
  let best = 0;
  for (const w of warehouses) {
    const quantity = saved[w.id] ?? 0;
    if (quantity > best) {
      best = quantity;
      from = w.id;
    }
  }
  if (from === null) return { from: null, to: null };
  const others = warehouses.filter((w) => w.id !== from);
  const target = others.find((w) => w.isActive) ?? others[0];
  return { from, to: target?.id ?? null };
}

// ---- the line «по складам: 40 · 14 · 0» ----------------------------------------------------------------------------------------

/** Quantities per warehouse, in the order of the warehouses; at most `max` of them are shown, the rest is «ещё N». */
export function describeByWarehouses(quantities: readonly number[], max = 3): string {
  if (quantities.length === 0) return '';
  const shown = quantities.slice(0, max).map(String);
  const rest = quantities.length - shown.length;
  return `по складам: ${[...shown, ...(rest > 0 ? [`ещё ${rest}`] : [])].join(' · ')}`;
}
