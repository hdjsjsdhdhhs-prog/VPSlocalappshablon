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
import { parseQuantityInput, quantitiesAfterTransfer, transferDefaults, transferSources, validateTransfer } from '../../stock-grid';
import { transferVariantStock, WarehouseError } from '../../warehouses-api';
import { describeWarehouseError } from '../../warehouses-form';
import { warehouseOptionLabel } from './option-label';

interface TransferStockDialogProps {
  variantId: string;
  variantName: string;
  /** Active warehouses first, disabled ones last. */
  warehouses: readonly Warehouse[];
  /** What lies at each warehouse now (a missing key is 0). Read live: it follows the re-read after an error. */
  saved: Readonly<Record<string, number>>;
  onChanged: () => Promise<void>;
  onOptionOff: () => void;
  onRefused: () => void;
  onClose: () => void;
  onCloseAutoFocus: (event: Event) => void;
}

/** «Перенести остаток»: from a warehouse that has stock to another one; the total of the variant does not change. */
export function TransferStockDialog({ variantId, variantName, warehouses, saved, onChanged, onOptionOff, onRefused, onClose, onCloseAutoFocus }: TransferStockDialogProps) {
  const defaults = transferDefaults(warehouses, saved);
  const [pickedFrom, setPickedFrom] = useState<string | null>(defaults.from);
  const [pickedTo, setPickedTo] = useState<string | null>(defaults.to);
  const [quantity, setQuantity] = useState('');
  const [error, setError] = useState<string | null>(null);
  const quantityRef = useRef<HTMLInputElement>(null);

  const sources = transferSources(warehouses, saved);
  // The choice is kept only while it is still possible: the numbers are re-read after a refusal, and a source may have run dry.
  const from = pickedFrom && sources.some((w) => w.id === pickedFrom) ? pickedFrom : (defaults.from ?? sources[0]?.id ?? null);
  const targets = warehouses.filter((w) => w.id !== from);
  const to = pickedTo && targets.some((w) => w.id === pickedTo) ? pickedTo : (targets.find((w) => w.isActive)?.id ?? targets[0]?.id ?? null);

  const available = from ? (saved[from] ?? 0) : 0;
  const targetCurrent = to ? (saved[to] ?? 0) : 0;
  const parsed = parseQuantityInput(quantity);
  const input = { from, to, available, quantity, targetCurrent };
  const result = quantitiesAfterTransfer(input);
  const valid = validateTransfer(input) === null;

  const transfer = useMutation({
    mutationFn: async () => {
      if (!from || !to || !parsed.ok) throw new Error('invalid');
      await transferVariantStock(variantId, from, to, parsed.value);
    },
    onSuccess: async () => {
      await onChanged();
      toast.success('Остаток перенесён');
      onClose();
    },
    onError: (e) => {
      if (e instanceof WarehouseError && e.code === 'multi_warehouse_disabled') onOptionOff();
      onRefused();
    },
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (transfer.isPending) return;
    const problem = validateTransfer(input);
    setError(problem);
    if (problem) {
      quantityRef.current?.focus();
      return;
    }
    transfer.reset();
    transfer.mutate();
  };

  const serverError = transfer.isError ? (transfer.error instanceof WarehouseError ? describeWarehouseError(transfer.error.code, transfer.error.details) : describeWarehouseError('')) : null;

  return (
    <Dialog open onOpenChange={(open) => !open && !transfer.isPending && onClose()}>
      <DialogContent
        data-testid="transfer-stock-dialog"
        onCloseAutoFocus={onCloseAutoFocus}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto pb-[max(1.5rem,env(safe-area-inset-bottom))]"
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          quantityRef.current?.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle>Перенести остаток</DialogTitle>
          <DialogDescription>{variantName} · итого на складах не меняется</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} noValidate className="grid gap-4">
          <div className="min-w-0 space-y-1.5">
            <Label htmlFor="transfer-from">Откуда</Label>
            <Select
              value={from ?? ''}
              onValueChange={(value) => {
                setPickedFrom(value);
                setError(null);
              }}
              disabled={transfer.isPending}
            >
              <SelectTrigger id="transfer-from" className="w-full max-lg:data-[size=default]:h-11">
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper" className="w-(--radix-select-trigger-width)">
                {sources.map((w) => (
                  <SelectItem key={w.id} value={w.id} className="max-lg:min-h-11">
                    <span className="block truncate">{warehouseOptionLabel(w, saved[w.id] ?? 0)}</span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="min-w-0 space-y-1.5">
            <Label htmlFor="transfer-to">Куда</Label>
            <Select
              value={to ?? ''}
              onValueChange={(value) => {
                setPickedTo(value);
                setError(null);
              }}
              disabled={transfer.isPending}
            >
              <SelectTrigger id="transfer-to" className="w-full max-lg:data-[size=default]:h-11">
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper" className="w-(--radix-select-trigger-width)">
                {targets.map((w) => (
                  <SelectItem key={w.id} value={w.id} className="max-lg:min-h-11">
                    <span className="block truncate">{warehouseOptionLabel(w, saved[w.id] ?? 0)}</span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="min-w-0 space-y-1.5">
            <Label htmlFor="transfer-quantity">Сколько (1–{available})</Label>
            <Input
              id="transfer-quantity"
              ref={quantityRef}
              value={quantity}
              onChange={(e) => {
                setQuantity(e.target.value);
                setError(null);
              }}
              inputMode="numeric"
              autoComplete="off"
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? 'transfer-quantity-error' : result ? 'transfer-result' : undefined}
              disabled={transfer.isPending}
              className="max-lg:h-11"
            />
            {error ? (
              <p id="transfer-quantity-error" className="text-sm text-destructive-text" data-testid="transfer-error">
                {error}
              </p>
            ) : (
              result && (
                <p id="transfer-result" className="text-sm text-muted-foreground tabular-nums" data-testid="transfer-result">
                  Останется: {result.from} · станет: {result.to}
                </p>
              )
            )}
          </div>
          {serverError && (
            <Alert variant="destructive" data-testid="transfer-server-error">
              <WarningCircleIcon aria-hidden />
              <AlertDescription>{serverError}</AlertDescription>
            </Alert>
          )}
          <DialogFooter>
            <Button type="button" variant="ghost" className="max-lg:h-11" disabled={transfer.isPending} onClick={onClose}>
              Отмена
            </Button>
            <Button type="submit" className="max-lg:h-11" disabled={transfer.isPending} data-testid="transfer-submit">
              {transfer.isPending ? 'Переносим…' : valid && parsed.ok ? `Перенести ${parsed.value} шт.` : 'Перенести'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
