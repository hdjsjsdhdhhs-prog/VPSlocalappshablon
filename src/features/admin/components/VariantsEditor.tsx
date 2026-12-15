import { PlusIcon, TrashIcon } from '@phosphor-icons/react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { findDuplicateCombos, variantFormSchema, variantLabel } from '@/domain/variants';
import type { Warehouse } from '@/domain/warehouses';
import type { Tables } from '@/lib/supabase';
import { createVariant, deleteVariant, setVariantStock, updateVariant } from '../api';
import { explainDeleteError } from '../delete-messages';
import { diffStockEdits, liveTotal, savedActiveTotal, stockFieldValues } from '../stock-grid';
import { refreshWarehouses } from '../warehouses/refresh';
import { setVariantWarehouseStock, WarehouseError } from '../warehouses-api';
import { describeWarehouseError } from '../warehouses-form';
import { ConfirmDeleteDialog } from './ConfirmDeleteDialog';
import { EDIT_COLUMNS, EDIT_COLUMNS_WAREHOUSES, VariantCard, VariantColumnsHeader, VariantField, VariantFooter } from './VariantLayout';
import { StockActions } from './warehouse-stock/StockActions';
import { StockBlock, StockBlockEmpty, StockBlockError, StockBlockSkeleton } from './warehouse-stock/StockBlock';
import { useWarehouseStock, type WarehouseStockState } from './warehouse-stock/use-warehouse-stock';

type Variant = Tables<'product_variants'>;

// A product has ONE price (products.base_price_minor) for every flavor/color. A variant row has no price
// field at all; creating or saving a variant never writes a price (see VariantInput in ../api).
interface RowDraft {
  flavor: string;
  color: string;
  sku: string;
  stock: string;
  isActive: boolean;
}

const toDraft = (v: Variant): RowDraft => ({
  flavor: v.flavor ?? '',
  color: v.color ?? '',
  sku: v.sku ?? '',
  stock: String(v.stock_quantity),
  isActive: v.is_active,
});

const EMPTY: RowDraft = { flavor: '', color: '', sku: '', stock: '0', isActive: true };

function parseRow(d: RowDraft) {
  const r = variantFormSchema.safeParse(d);
  if (!r.success) return { ok: false as const, error: r.error.issues[0]?.message ?? 'Ошибка' };
  return {
    ok: true as const,
    input: {
      flavor: r.data.flavor || null,
      color: r.data.color || null,
      sku: r.data.sku || null,
      is_active: r.data.isActive,
    },
    stock: r.data.stock,
  };
}

/** The fields of a variant (without the stock number): what «Сохранить» sends through `updateVariant` in a shop with warehouses. */
const variantFieldsKey = (d: RowDraft) => JSON.stringify([d.flavor, d.color, d.sku, d.isActive]);

const reasonOf = (e: unknown): string =>
  e instanceof WarehouseError ? describeWarehouseError(e.code, e.details) : describeWarehouseError('');

/** The stock write of a row failed (the variant itself may have been saved before it). */
class StockSaveError extends Error {
  constructor(
    readonly original: unknown,
    readonly variantSaved: boolean,
  ) {
    super(reasonOf(original));
  }
}

/** A variant was created but its stock was not written. */
class StockAfterCreateError extends Error {
  constructor(readonly original: unknown) {
    super(reasonOf(original));
  }
}

/** The numbers typed into the stock fields are wrong: the messages are put at the fields, nothing is sent. */
class StockFieldsError extends Error {
  constructor(readonly errors: Record<string, string>) {
    super('invalid stock fields');
  }
}

/** What a row needs in a shop with several warehouses. */
interface RowWarehouses {
  state: Exclude<WarehouseStockState, { status: 'off' }>;
  /** Typed texts of the touched stock fields of THIS variant (kept by the editor: they outlive a re-mount of the row). */
  typed: Readonly<Record<string, string>>;
  setTyped: (next: Record<string, string>) => void;
  /** Re-read stock, products and the storefront after a change. */
  onChanged: () => Promise<void>;
  /** A refusal that shows the stock is not what the screen thinks: read it again. */
  onRefused: () => void;
  onOptionOff: () => void;
}

/** A variant that is already saved: its own «Сохранить» (only while the row differs from the stored one) and its own delete. */
function VariantRow({ variant, onSaved, onDeleted, warehouse }: { variant: Variant; onSaved: () => void; onDeleted: () => void; warehouse?: RowWarehouses }) {
  const uid = useId();
  const [d, setD] = useState<RowDraft>(() => toDraft(variant));
  const [stockErrors, setStockErrors] = useState<Record<string, string>>({});

  const ready = warehouse?.state.status === 'ready' ? warehouse.state : null;
  const saved = ready ? (ready.byVariant.get(variant.id) ?? {}) : {};
  const values = ready ? stockFieldValues(ready.warehouses, saved, warehouse!.typed) : {};
  const edits = ready ? diffStockEdits(saved, values) : null;
  // A field that is not a valid number counts as a change: the row is not clean until it is put right.
  const stockDirty = edits ? !edits.ok || Object.keys(edits.changes).length > 0 : false;
  const fieldsDirty = warehouse ? variantFieldsKey(d) !== variantFieldsKey(toDraft(variant)) : JSON.stringify(d) !== JSON.stringify(toDraft(variant));
  const dirty = fieldsDirty || stockDirty;

  const save = useMutation({
    mutationFn: async () => {
      const r = parseRow(d);
      if (!r.ok) throw new Error(r.error);
      if (!warehouse) {
        await updateVariant(variant.id, r.input);
        if (r.stock !== variant.stock_quantity) await setVariantStock(variant.id, r.stock);
        return;
      }
      // A shop with warehouses never touches the old single number (the server answers `use_warehouses`).
      const diff = ready ? diffStockEdits(saved, values) : null;
      if (diff && !diff.ok) throw new StockFieldsError(diff.errors);
      const variantChanged = variantFieldsKey(d) !== variantFieldsKey(toDraft(variant));
      if (variantChanged) await updateVariant(variant.id, r.input);
      const changes = diff?.ok ? diff.changes : {};
      if (Object.keys(changes).length > 0) {
        try {
          await setVariantWarehouseStock(variant.id, changes);
        } catch (e) {
          throw new StockSaveError(e, variantChanged);
        }
      }
    },
    onSuccess: async () => {
      toast.success('Вариант сохранён');
      if (!warehouse) {
        onSaved();
        return;
      }
      setStockErrors({});
      await warehouse.onChanged();
      warehouse.setTyped({});
    },
    onError: (e) => {
      if (e instanceof StockFieldsError) {
        setStockErrors(e.errors);
        return;
      }
      if (e instanceof StockSaveError && warehouse) {
        toast.error(e.variantSaved ? `Вариант сохранён, остатки — нет: ${e.message}` : e.message);
        if (e.original instanceof WarehouseError && e.original.code === 'multi_warehouse_disabled') warehouse.onOptionOff();
        if (e.variantSaved) onSaved();
        warehouse.onRefused();
        return;
      }
      toast.error(e instanceof Error && /duplicate|unique/i.test(e.message) ? 'Такое сочетание вкус/цвет уже есть' : (e as Error).message);
    },
  });

  /** The numbers are checked first; a wrong one is shown at its field and nothing is sent. */
  const trySave = () => {
    if (ready && edits && !edits.ok) {
      setStockErrors(edits.errors);
      const first = ready.warehouses.find((w) => edits.errors[w.id]);
      if (first) document.getElementById(`${uid}-stock-${first.id}`)?.focus();
      return;
    }
    save.mutate();
  };
  const set = (k: keyof RowDraft) => (e: React.ChangeEvent<HTMLInputElement>) => setD({ ...d, [k]: e.target.value });
  const typeStock = (warehouseId: string, text: string) => {
    warehouse?.setTyped({ ...warehouse.typed, [warehouseId]: text });
    if (stockErrors[warehouseId]) setStockErrors((prev) => ({ ...prev, [warehouseId]: '' }));
  };

  const [deleteOpen, setDeleteOpen] = useState(false);
  const remove = useMutation({
    mutationFn: () => deleteVariant(variant.id),
    onSuccess: () => {
      setDeleteOpen(false);
      toast.success('Вариант удалён');
      onDeleted();
    },
    onError: (e) => {
      if (explainDeleteError(e, 'variant').gone) onDeleted();
    },
  });
  const deactivate = useMutation({
    mutationFn: () => updateVariant(variant.id, { is_active: false }),
    onSuccess: () => {
      setDeleteOpen(false);
      toast.success('Вариант выключен');
      onSaved();
    },
    onError: (e) => toast.error((e as Error).message),
  });
  const deleteError = remove.isError ? explainDeleteError(remove.error, 'variant') : null;
  const label = variantLabel(variant) || 'Основной вариант';

  const footer = (
    <VariantFooter stacked={!!warehouse}>
      <label className="flex min-h-11 items-center gap-2 text-sm lg:min-h-9">
        <Switch checked={d.isActive} onCheckedChange={(v) => setD({ ...d, isActive: v })} />
        <span className="md:sr-only">Активен</span>
      </label>
      <div className="flex items-center gap-1">
        <Button size="sm" className="px-3 max-lg:h-11" disabled={!dirty || save.isPending} onClick={trySave} data-testid="variant-save">
          {save.isPending ? '…' : 'Сохранить'}
        </Button>
        <Button
          size="icon"
          variant="ghost"
          className="size-11 text-destructive hover:text-destructive lg:size-8"
          aria-label={`Удалить вариант ${label}`}
          title="Удалить вариант"
          onClick={() => {
            remove.reset();
            setDeleteOpen(true);
          }}
          data-testid="variant-delete"
        >
          <TrashIcon aria-hidden />
        </Button>
      </div>
    </VariantFooter>
  );
  const deleteDialog = (
    <ConfirmDeleteDialog
      open={deleteOpen}
      onOpenChange={setDeleteOpen}
      testId="variant-delete-dialog"
      title={`Удалить вариант «${label}»?`}
      description="Вариант и его остаток будут удалены без возможности восстановления. Если вариант уже есть в заказах, удаление будет отменено — такой вариант можно только выключить."
      pending={remove.isPending}
      error={deleteError ? deleteError.text + (deleteError.suggest === 'deactivate' && !variant.is_active ? ' Вариант уже выключен.' : '') : null}
      alternative={
        deleteError?.suggest === 'deactivate' && variant.is_active ? (
          <Button variant="outline" className="max-lg:h-11" disabled={deactivate.isPending} onClick={() => deactivate.mutate()} data-testid="variant-delete-deactivate">
            Выключить вариант
          </Button>
        ) : null
      }
      confirmDisabled={deleteError?.suggest === 'deactivate' || deleteError?.code === 'last_variant'}
      onConfirm={() => remove.mutate()}
    />
  );

  if (!warehouse) {
    return (
      <VariantCard columns={EDIT_COLUMNS} title={label} data-testid="variant-row">
        <VariantField id={`${uid}-flavor`} label="Вкус" value={d.flavor} onChange={set('flavor')} placeholder="—" />
        <VariantField id={`${uid}-color`} label="Цвет" value={d.color} onChange={set('color')} placeholder="—" />
        <VariantField id={`${uid}-sku`} label="SKU" value={d.sku} onChange={set('sku')} placeholder="—" />
        <VariantField id={`${uid}-stock`} label="Остаток" value={d.stock} onChange={set('stock')} inputMode="numeric" data-testid="variant-stock" />
        {footer}
        {deleteDialog}
      </VariantCard>
    );
  }

  const state = warehouse.state;
  return (
    <VariantCard columns={EDIT_COLUMNS_WAREHOUSES} title={label} data-testid="variant-row">
      <VariantField id={`${uid}-flavor`} label="Вкус" value={d.flavor} onChange={set('flavor')} placeholder="—" />
      <VariantField id={`${uid}-color`} label="Цвет" value={d.color} onChange={set('color')} placeholder="—" />
      <div className="col-span-2 md:col-span-1">
        <VariantField id={`${uid}-sku`} label="SKU" value={d.sku} onChange={set('sku')} placeholder="—" />
      </div>
      {state.status === 'loading' && <StockBlockSkeleton />}
      {state.status === 'error' && <StockBlockError onRetry={state.retry} />}
      {ready && ready.warehouses.length === 0 && <StockBlockEmpty />}
      {ready && ready.warehouses.length > 0 && (
        <>
          <StockBlock
            idPrefix={`${uid}-stock`}
            variantName={label}
            warehouses={ready.warehouses}
            values={values}
            errors={stockErrors}
            total={liveTotal(values, ready.warehouses, savedActiveTotal(ready.warehouses, saved))}
            onChange={typeStock}
          />
          <StockActions
            idPrefix={`${uid}-stock`}
            variantId={variant.id}
            variantName={label}
            warehouses={ready.warehouses}
            saved={saved}
            dirty={stockDirty}
            onChanged={warehouse.onChanged}
            onOptionOff={warehouse.onOptionOff}
            onRefused={warehouse.onRefused}
          />
        </>
      )}
      {footer}
      {deleteDialog}
    </VariantCard>
  );
}

export interface VariantsEditorProps {
  shopId: string;
  productId: string;
  variants: Variant[];
  queryKey: readonly unknown[];
  /** The shop keeps stock per warehouse (`shop.multi_warehouse`): the single «Остаток» field is replaced by the block «Остатки по складам». */
  multiWarehouse?: boolean;
  /** The server says the option is off (it was switched off in another tab): the page re-reads the shop and the editor goes back to the plain view. */
  onOptionOff?: () => void;
}

export function VariantsEditor({ shopId, productId, variants, queryKey, multiWarehouse = false, onOptionOff }: VariantsEditorProps) {
  const qc = useQueryClient();
  const stockState = useWarehouseStock(shopId, multiWarehouse);
  const [draft, setDraft] = useState<RowDraft>(EMPTY);
  // What was typed into the stock fields, by variant. Kept here, not in the rows: a row re-mounts when its variant is re-read.
  const [typed, setTyped] = useState<Record<string, Record<string, string>>>({});
  const [newTyped, setNewTyped] = useState<Record<string, string>>({});
  const [newErrors, setNewErrors] = useState<Record<string, string>>({});
  const refresh = () => void qc.invalidateQueries({ queryKey: queryKey as unknown[] });
  // A delete also changes the products list (variant count, stock) and the storefront.
  const refreshAll = () => {
    refresh();
    void qc.invalidateQueries({ queryKey: ['admin', 'shop', shopId] });
    void qc.invalidateQueries({ queryKey: ['shop', shopId] });
  };
  // A stock change moves the total of the variant too: stock numbers, the product, the lists and the storefront are read again.
  const onChanged = () => refreshWarehouses(qc, shopId, 'all');
  const onRefused = () => void refreshWarehouses(qc, shopId, 'list');

  const wh = stockState.status === 'off' ? null : stockState;
  const readyWh = stockState.status === 'ready' ? stockState : null;
  const newValues = readyWh ? stockFieldValues(readyWh.warehouses, {}, newTyped) : {};

  const add = useMutation({
    mutationFn: async () => {
      const r = parseRow(draft);
      if (!r.ok) throw new Error(r.error);
      const dupes = findDuplicateCombos([...variants, { flavor: r.input.flavor, color: r.input.color }]);
      if (dupes.length) throw new Error('Такое сочетание вкус/цвет уже есть');
      if (!wh) {
        // A new variant sells at the product price (createVariant always stores no own price).
        await createVariant(shopId, productId, r.input, r.stock);
        return;
      }
      // A shop with warehouses: the variant is created empty, then the numbers go to the warehouses (never the old single number).
      const diff = readyWh ? diffStockEdits({}, newValues) : null;
      if (diff && !diff.ok) throw new StockFieldsError(diff.errors);
      const created = await createVariant(shopId, productId, r.input, 0);
      const changes = diff?.ok ? diff.changes : {};
      if (Object.keys(changes).length > 0) {
        try {
          await setVariantWarehouseStock(created.id, changes);
        } catch (e) {
          throw new StockAfterCreateError(e);
        }
      }
    },
    onSuccess: async () => {
      setDraft(EMPTY);
      setNewTyped({});
      setNewErrors({});
      toast.success('Вариант добавлен');
      if (wh) await onChanged();
      else refresh();
    },
    onError: (e) => {
      if (e instanceof StockFieldsError) {
        setNewErrors(e.errors);
        return;
      }
      if (e instanceof StockAfterCreateError) {
        // The variant exists (with zeros): show it, and say why the numbers are not there.
        setDraft(EMPTY);
        setNewTyped({});
        setNewErrors({});
        toast.error(`Вариант добавлен, остатки не записаны: ${e.message}`);
        if (e.original instanceof WarehouseError && e.original.code === 'multi_warehouse_disabled') onOptionOff?.();
        void onChanged();
        return;
      }
      toast.error((e as Error).message);
    },
  });
  const sorted = [...variants].sort((a, b) => a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at));
  const set = (k: keyof RowDraft) => (e: React.ChangeEvent<HTMLInputElement>) => setDraft({ ...draft, [k]: e.target.value });

  const trySaveNew = () => {
    if (readyWh) {
      const diff = diffStockEdits({}, newValues);
      if (!diff.ok) {
        setNewErrors(diff.errors);
        const first = readyWh.warehouses.find((w: Warehouse) => diff.errors[w.id]);
        if (first) document.getElementById(`nv-stock-${first.id}`)?.focus();
        return;
      }
    }
    add.mutate();
  };

  return (
    <div className="space-y-2" data-testid="variants-editor">
      <p className="text-sm text-muted-foreground">
        {wh
          ? 'Остатки ведутся по складам. «Всего» — то, что продаётся: отключённые склады не считаются.'
          : 'Каждое сочетание вкуса и цвета — отдельная позиция со своим остатком. Цена у всех вариантов одна — цена товара. Остаток меняется через журнал склада.'}
      </p>
      <div className="space-y-3">
        <VariantColumnsHeader columns={wh ? EDIT_COLUMNS_WAREHOUSES : EDIT_COLUMNS} warehouses={!!wh} />
        <ul className="space-y-3">
          {sorted.map((v) => (
            <li key={`${v.id}:${v.updated_at}`}>
              <VariantRow
                variant={v}
                onSaved={refresh}
                onDeleted={refreshAll}
                warehouse={
                  wh
                    ? {
                        state: wh,
                        typed: typed[v.id] ?? {},
                        setTyped: (next) => setTyped((all) => ({ ...all, [v.id]: next })),
                        onChanged,
                        onRefused,
                        onOptionOff: () => onOptionOff?.(),
                      }
                    : undefined
                }
              />
            </li>
          ))}
          <li>
            {wh ? (
              <VariantCard columns={EDIT_COLUMNS_WAREHOUSES} title="Новый вариант" data-testid="variant-new-row">
                <VariantField id="nv-flavor" label="Вкус" ariaLabel="Новый вкус" value={draft.flavor} onChange={set('flavor')} placeholder="Вкус" />
                <VariantField id="nv-color" label="Цвет" ariaLabel="Новый цвет" value={draft.color} onChange={set('color')} placeholder="Цвет" />
                <div className="col-span-2 md:col-span-1">
                  <VariantField id="nv-sku" label="SKU" ariaLabel="Новый SKU" value={draft.sku} onChange={set('sku')} />
                </div>
                {wh.status === 'loading' && <StockBlockSkeleton />}
                {wh.status === 'error' && <StockBlockError onRetry={wh.retry} />}
                {readyWh && readyWh.warehouses.length === 0 && <StockBlockEmpty />}
                {readyWh && readyWh.warehouses.length > 0 && (
                  <StockBlock
                    idPrefix="nv-stock"
                    variantName="Новый вариант"
                    warehouses={readyWh.warehouses}
                    values={newValues}
                    errors={newErrors}
                    total={liveTotal(newValues, readyWh.warehouses, 0)}
                    onChange={(warehouseId, text) => {
                      setNewTyped((prev) => ({ ...prev, [warehouseId]: text }));
                      if (newErrors[warehouseId]) setNewErrors((prev) => ({ ...prev, [warehouseId]: '' }));
                    }}
                  />
                )}
                <Button variant="outline" size="sm" className="col-span-full w-full max-lg:h-11" disabled={add.isPending} onClick={trySaveNew}>
                  <PlusIcon aria-hidden /> Добавить
                </Button>
              </VariantCard>
            ) : (
              <VariantCard columns={EDIT_COLUMNS} title="Новый вариант" data-testid="variant-new-row">
                <VariantField id="nv-flavor" label="Вкус" ariaLabel="Новый вкус" value={draft.flavor} onChange={set('flavor')} placeholder="Вкус" />
                <VariantField id="nv-color" label="Цвет" ariaLabel="Новый цвет" value={draft.color} onChange={set('color')} placeholder="Цвет" />
                <VariantField id="nv-sku" label="SKU" ariaLabel="Новый SKU" value={draft.sku} onChange={set('sku')} />
                <VariantField id="nv-stock" label="Остаток" ariaLabel="Остаток нового варианта" value={draft.stock} onChange={set('stock')} inputMode="numeric" />
                <span aria-hidden className="hidden md:block" />
                <Button variant="outline" size="sm" className="col-span-2 w-full max-lg:h-11 md:col-span-1" disabled={add.isPending} onClick={() => add.mutate()}>
                  <PlusIcon aria-hidden /> Добавить
                </Button>
              </VariantCard>
            )}
          </li>
        </ul>
      </div>
    </div>
  );
}
