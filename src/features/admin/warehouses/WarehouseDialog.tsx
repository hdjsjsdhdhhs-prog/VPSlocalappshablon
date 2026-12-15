import { TrashIcon, WarningCircleIcon } from '@phosphor-icons/react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { WAREHOUSE_ADDRESS_MAX, WAREHOUSE_DESCRIPTION_MAX, WAREHOUSE_NAME_MAX, type Warehouse } from '@/domain/warehouses';
import { useAdminShop } from '../admin-context';
import { ConfirmDeleteDialog } from '../components/ConfirmDeleteDialog';
import { deleteWarehouse, upsertWarehouse, WarehouseError } from '../warehouses-api';
import {
  counterState,
  describeWarehouseError,
  validateWarehouseDraft,
  warehouseActions,
  type WarehouseDraft,
  type WarehouseDraftErrors,
  type WarehouseDraftField,
} from '../warehouses-form';
import { refreshWarehouses } from './refresh';

const errorText = (error: unknown): string =>
  error instanceof WarehouseError ? describeWarehouseError(error.code, error.details) : describeWarehouseError('');

interface WarehouseDialogProps {
  /** null — a new warehouse. */
  warehouse: Warehouse | null;
  /** All warehouses of the shop (the delete rules look at them). */
  list: readonly Warehouse[];
  /** What lies at this warehouse; null while the stock is not known (deleting is then not offered). */
  totalQuantity: number | null;
  onClose: () => void;
  /** Radix gives the focus back only to a Trigger; this window has none, so the opener of the window does it. */
  onCloseAutoFocus: (event: Event) => void;
}

const FIELDS: Array<{ key: WarehouseDraftField; id: string; label: string; max: number }> = [
  { key: 'name', id: 'warehouse-name', label: 'Название', max: WAREHOUSE_NAME_MAX },
  { key: 'address', id: 'warehouse-address', label: 'Адрес', max: WAREHOUSE_ADDRESS_MAX },
  { key: 'description', id: 'warehouse-description', label: 'Часы и как найти', max: WAREHOUSE_DESCRIPTION_MAX },
];

/**
 * The window «Склад»: add or change a warehouse (design/03 §7.1). Mounted only while open, so every opening starts with a
 * clean form and no stale server error. A draft is not guarded on close (it is three short fields). A server refusal is shown
 * as text in the window and nothing typed is lost.
 */
export function WarehouseDialog({ warehouse, list, totalQuantity, onClose, onCloseAutoFocus }: WarehouseDialogProps) {
  const shop = useAdminShop();
  const qc = useQueryClient();
  const [draft, setDraft] = useState<WarehouseDraft>({
    name: warehouse?.name ?? '',
    address: warehouse?.address ?? '',
    description: warehouse?.description ?? '',
  });
  const [errors, setErrors] = useState<WarehouseDraftErrors>({});
  const [confirmDelete, setConfirmDelete] = useState(false);
  const refs = useRef<Record<WarehouseDraftField, HTMLInputElement | HTMLTextAreaElement | null>>({ name: null, address: null, description: null });

  const save = useMutation({
    mutationFn: () => upsertWarehouse(shop.id, warehouse?.id ?? null, draft),
    onSuccess: async () => {
      await refreshWarehouses(qc, shop.id, 'list');
      toast.success(warehouse ? 'Склад сохранён' : 'Склад добавлен');
      onClose();
    },
  });
  const remove = useMutation({
    mutationFn: () => deleteWarehouse(warehouse!.id),
    onSuccess: async () => {
      await refreshWarehouses(qc, shop.id, 'all');
      toast.success('Склад удалён');
      onClose();
    },
    onError: () => void refreshWarehouses(qc, shop.id, 'list'),
  });

  const actions = warehouse ? warehouseActions(warehouse, { totalQuantity, list }) : null;
  const pending = save.isPending;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (pending) return;
    const found = validateWarehouseDraft(draft);
    setErrors(found ?? {});
    if (found) {
      const first = FIELDS.find((f) => found[f.key]);
      if (first) refs.current[first.key]?.focus();
      return;
    }
    save.reset();
    save.mutate();
  };

  const change = (key: WarehouseDraftField, value: string) => {
    setDraft((d) => ({ ...d, [key]: value }));
    if (errors[key]) setErrors((prev) => ({ ...prev, [key]: undefined }));
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !pending && onClose()}>
      <DialogContent
        data-testid="warehouse-dialog"
        aria-describedby={undefined}
        onCloseAutoFocus={onCloseAutoFocus}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto pb-[max(1.5rem,env(safe-area-inset-bottom))]"
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          refs.current.name?.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle>{warehouse ? 'Склад' : 'Новый склад'}</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} noValidate className="grid gap-4">
          {FIELDS.map(({ key, id, label, max }) => {
            const counter = counterState(draft[key], max);
            const errorId = `${id}-error`;
            const counterId = `${id}-counter`;
            const describedBy = [errors[key] ? errorId : null, counter.visible ? counterId : null].filter(Boolean).join(' ') || undefined;
            const common = {
              id,
              value: draft[key],
              'aria-invalid': errors[key] ? true : undefined,
              'aria-describedby': describedBy,
              onChange: (e: { target: { value: string } }) => change(key, e.target.value),
            } as const;
            return (
              <div key={key} className="min-w-0 space-y-1.5">
                <Label htmlFor={id}>{label}</Label>
                {key === 'description' ? (
                  <Textarea {...common} rows={3} className="max-h-40 min-h-20" ref={(el) => void (refs.current[key] = el)} />
                ) : (
                  <Input {...common} className="max-lg:h-11" autoComplete="off" ref={(el) => void (refs.current[key] = el)} />
                )}
                {errors[key] && (
                  <p id={errorId} className="text-sm text-destructive-text" data-testid={`${id}-error`}>
                    {errors[key]}
                  </p>
                )}
                {counter.visible && (
                  <p id={counterId} className={counter.over ? 'text-right text-xs text-destructive-text' : 'text-right text-xs text-muted-foreground'} data-testid={`${id}-counter`}>
                    {counter.text}
                  </p>
                )}
              </div>
            );
          })}

          {save.isError && (
            <Alert variant="destructive" data-testid="warehouse-dialog-error">
              <WarningCircleIcon aria-hidden />
              <AlertDescription>{errorText(save.error)}</AlertDescription>
            </Alert>
          )}

          {actions && (
            <div className="border-t pt-4">
              {actions.canDelete ? (
                <Button
                  type="button"
                  variant="ghost"
                  className="text-destructive-text hover:text-destructive-text max-lg:h-11"
                  onClick={() => {
                    remove.reset();
                    setConfirmDelete(true);
                  }}
                  data-testid="warehouse-delete"
                >
                  <TrashIcon aria-hidden /> Удалить склад
                </Button>
              ) : (
                <p className="text-sm text-muted-foreground" data-testid="warehouse-delete-hint">
                  {actions.deleteHint}
                </p>
              )}
            </div>
          )}

          <DialogFooter>
            <Button type="button" variant="ghost" className="max-lg:h-11" disabled={pending} onClick={onClose}>
              Отмена
            </Button>
            <Button type="submit" className="max-lg:h-11" disabled={pending} data-testid="warehouse-save">
              {pending ? 'Сохраняем…' : warehouse ? 'Сохранить' : 'Добавить'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>

      {confirmDelete && warehouse && (
        <ConfirmDeleteDialog
          open
          onOpenChange={setConfirmDelete}
          testId="warehouse-delete-dialog"
          title={`Удалить склад «${warehouse.name}»?`}
          description="Это нельзя отменить."
          confirmLabel="Удалить"
          pending={remove.isPending}
          error={remove.isError ? errorText(remove.error) : null}
          onConfirm={() => remove.mutate()}
        />
      )}
    </Dialog>
  );
}
