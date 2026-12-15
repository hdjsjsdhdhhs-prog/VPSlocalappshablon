import { ArrowsLeftRightIcon, PlusIcon } from '@phosphor-icons/react';
import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import type { Warehouse } from '@/domain/warehouses';
import { transferSources } from '../../stock-grid';
import { AddStockDialog } from './AddStockDialog';
import { TransferStockDialog } from './TransferStockDialog';

const DIRTY_HINT = 'Сначала сохраните остатки.';
const NOTHING_TO_TRANSFER_HINT = 'Переносить нечего.';
const TWO_WAREHOUSES_HINT = 'Нужно два склада.';

interface StockActionsProps {
  idPrefix: string;
  variantId: string;
  variantName: string;
  /** Active warehouses first, disabled ones last. */
  warehouses: readonly Warehouse[];
  /** Saved numbers of this variant by warehouse. */
  saved: Readonly<Record<string, number>>;
  /** The fields hold numbers that are not saved yet: the windows would show numbers that disagree with the fields. */
  dirty: boolean;
  onChanged: () => Promise<void>;
  onOptionOff: () => void;
  onRefused: () => void;
}

/**
 * «Пополнить» and «Перенести» of one variant. Instant actions with windows of their own. A button that cannot act is
 * `aria-disabled` (it stays reachable) and the reason is a sentence under the buttons, not a tooltip.
 */
export function StockActions({ idPrefix, variantId, variantName, warehouses, saved, dirty, onChanged, onOptionOff, onRefused }: StockActionsProps) {
  const [open, setOpen] = useState<'add' | 'transfer' | null>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const transferButton = useRef<HTMLButtonElement>(null);

  const transferHint = dirty
    ? DIRTY_HINT
    : warehouses.length < 2
      ? TWO_WAREHOUSES_HINT
      : transferSources(warehouses, saved).length === 0
        ? NOTHING_TO_TRANSFER_HINT
        : null;
  const addHint = dirty ? DIRTY_HINT : null;
  const addId = `${idPrefix}-add-hint`;
  const transferId = `${idPrefix}-transfer-hint`;

  return (
    <div className="col-span-full space-y-1.5" data-testid="stock-actions">
      <div className="grid grid-cols-2 gap-2 lg:flex">
        <Button
          ref={addButton}
          type="button"
          variant="outline"
          size="sm"
          className="max-lg:h-11 aria-disabled:opacity-50"
          aria-disabled={addHint ? true : undefined}
          aria-describedby={addHint ? addId : undefined}
          onClick={() => !addHint && setOpen('add')}
          data-testid="stock-add"
        >
          <PlusIcon aria-hidden /> Пополнить
        </Button>
        <Button
          ref={transferButton}
          type="button"
          variant="outline"
          size="sm"
          className="max-lg:h-11 aria-disabled:opacity-50"
          aria-disabled={transferHint ? true : undefined}
          aria-describedby={transferHint ? (dirty ? addId : transferId) : undefined}
          onClick={() => !transferHint && setOpen('transfer')}
          data-testid="stock-transfer"
        >
          <ArrowsLeftRightIcon aria-hidden /> Перенести
        </Button>
      </div>
      {dirty ? (
        <p id={addId} className="text-xs text-muted-foreground" data-testid="stock-actions-hint">
          {DIRTY_HINT}
        </p>
      ) : (
        transferHint && (
          <p id={transferId} className="text-xs text-muted-foreground" data-testid="stock-actions-hint">
            {transferHint}
          </p>
        )
      )}

      {open === 'add' && (
        <AddStockDialog
          variantId={variantId}
          variantName={variantName}
          warehouses={warehouses}
          saved={saved}
          onChanged={onChanged}
          onOptionOff={onOptionOff}
          onRefused={onRefused}
          onClose={() => setOpen(null)}
          onCloseAutoFocus={(event) => {
            // Radix returns the focus only to a Trigger; this window is opened by a button, so the button is focused here.
            event.preventDefault();
            addButton.current?.focus();
          }}
        />
      )}
      {open === 'transfer' && (
        <TransferStockDialog
          variantId={variantId}
          variantName={variantName}
          warehouses={warehouses}
          saved={saved}
          onChanged={onChanged}
          onOptionOff={onOptionOff}
          onRefused={onRefused}
          onClose={() => setOpen(null)}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            transferButton.current?.focus();
          }}
        />
      )}
    </div>
  );
}
