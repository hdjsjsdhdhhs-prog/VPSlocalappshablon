import { WarningCircleIcon } from '@phosphor-icons/react';
import { useMutation } from '@tanstack/react-query';
import { useRef, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { Warehouse } from '@/domain/warehouses';
import { quantityAfterAdd, parseQuantityInput, validateAdd } from '../../stock-grid';
import { addVariantWarehouseStock, WarehouseError } from '../../warehouses-api';
import { describeWarehouseError } from '../../warehouses-form';
import { warehouseOptionLabel } from './option-label';

interface AddStockDialogProps {
  variantId: string;
  variantName: string;
  /** Active warehouses first, disabled ones last. */
  warehouses: readonly Warehouse[];
  /** What lies at each warehouse now (a missing key is 0). Read live: it follows the re-read after an error. */
  saved: Readonly<Record<string, number>>;
  /** Re-read stock, products and the storefront after a successful change. */
  onChanged: () => Promise<void>;
  /** A refusal that shows the option was switched off in another tab: the editor goes back to the plain view. */
  onOptionOff: () => void;
  /** The window re-reads the numbers after a refusal, so the next try sees the real ones. */
  onRefused: () => void;
  onClose: () => void;
  onCloseAutoFocus: (event: Event) => void;
}

/** «Пополнить остаток»: pick a warehouse, say how many to add (the server receives the addition, not the new total). */
export function AddStockDialog({ variantId, variantName, warehouses, saved, onChanged, onOptionOff, onRefused, onClose, onCloseAutoFocus }: AddStockDialogProps) {
  const [warehouseId, setWarehouseId] = useState(() => warehouses.find((w) => w.isActive)?.id ?? warehouses[0]?.id ?? '');
  const [amount, setAmount] = useState('');
  const [error, setError] = useState<string | null>(null);
  const amountRef = useRef<HTMLInputElement>(null);

  const current = saved[warehouseId] ?? 0;
  const after = quantityAfterAdd({ current, delta: amount });

  const add = useMutation({
    mutationFn: async () => {
      const parsed = parseQuantityInput(amount);
      if (!parsed.ok) throw new Error(parsed.error);
      await addVariantWarehouseStock(variantId, warehouseId, parsed.value);
    },
    onSuccess: async () => {
      await onChanged();
      toast.success('Остаток пополнен');
      onClose();
    },
    onError: (e) => {
      if (e instanceof WarehouseError && e.code === 'multi_warehouse_disabled') onOptionOff();
      onRefused();
    },
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (add.isPending) return;
    const problem = validateAdd({ current, delta: amount });
    setError(problem);
    if (problem) {
      amountRef.current?.focus();
      return;
    }
    add.reset();
    add.mutate();
  };

  const serverError = add.isError ? (add.error instanceof WarehouseError ? describeWarehouseError(add.error.code, add.error.details) : describeWarehouseError('')) : null;

  return (
    <Dialog open onOpenChange={(open) => !open && !add.isPending && onClose()}>
      <DialogContent
        data-testid="add-stock-dialog"
        onCloseAutoFocus={onCloseAutoFocus}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto pb-[max(1.5rem,env(safe-area-inset-bottom))]"
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          amountRef.current?.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle>Пополнить остаток</DialogTitle>
          <DialogDescription>{variantName}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} noValidate className="grid gap-4">
          <div className="min-w-0 space-y-1.5">
            <Label htmlFor="add-stock-warehouse">Склад</Label>
            <Select
              value={warehouseId}
              onValueChange={(value) => {
                setWarehouseId(value);
                setError(null);
              }}
              disabled={add.isPending}
            >
              <SelectTrigger id="add-stock-warehouse" className="w-full max-lg:data-[size=default]:h-11">
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper" className="w-(--radix-select-trigger-width)">
                {warehouses.map((w) => (
                  <SelectItem key={w.id} value={w.id} className="max-lg:min-h-11">
                    <span className="block truncate">{warehouseOptionLabel(w, saved[w.id] ?? 0)}</span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="min-w-0 space-y-1.5">
            <Label htmlFor="add-stock-amount">Сколько добавить</Label>
            <Input
              id="add-stock-amount"
              ref={amountRef}
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value);
                setError(null);
              }}
              inputMode="numeric"
              autoComplete="off"
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? 'add-stock-amount-error' : after !== null ? 'add-stock-after' : undefined}
              disabled={add.isPending}
              className="max-lg:h-11"
            />
            {error ? (
              <p id="add-stock-amount-error" className="text-sm text-destructive-text" data-testid="add-stock-error">
                {error}
              </p>
            ) : (
              after !== null && (
                <p id="add-stock-after" className="text-sm text-muted-foreground tabular-nums" data-testid="add-stock-after">
                  Станет: {after} шт.
                </p>
              )
            )}
          </div>
          {serverError && (
            <Alert variant="destructive" data-testid="add-stock-server-error">
              <WarningCircleIcon aria-hidden />
              <AlertDescription>{serverError}</AlertDescription>
            </Alert>
          )}
          <DialogFooter>
            <Button type="button" variant="ghost" className="max-lg:h-11" disabled={add.isPending} onClick={onClose}>
              Отмена
            </Button>
            <Button type="submit" className="max-lg:h-11" disabled={add.isPending} data-testid="add-stock-submit">
              {add.isPending ? 'Пополняем…' : 'Пополнить'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
