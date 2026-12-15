import { WarningCircleIcon } from '@phosphor-icons/react';
import { Link } from 'react-router';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import type { WarehousesDialogText } from '../warehouses-form';

interface MultiWarehouseDialogProps {
  mode: 'enable' | 'disable';
  text: WarehousesDialogText;
  /** The confirm button waits (for the name of the warehouse the stock goes to, for the answer of the server). */
  waiting: boolean;
  pending: boolean;
  /** The server's refusal as text. */
  error: string | null;
  /** The refusal is «есть открытые заказы»: a link to them is offered. */
  ordersHref: string | null;
  onConfirm: () => void;
  onClose: () => void;
  /** Gives the focus back to the switch (Radix would look for a Trigger, which this window does not have). */
  onCloseAutoFocus: (event: Event) => void;
}

/** The confirmation before switching «Несколько складов» on or off (design/03 §3). Esc, the cross and «Отмена» change nothing. */
export function MultiWarehouseDialog({ mode, text, waiting, pending, error, ordersHref, onConfirm, onClose, onCloseAutoFocus }: MultiWarehouseDialogProps) {
  return (
    <Dialog open onOpenChange={(open) => !open && !pending && onClose()}>
      <DialogContent data-testid="multi-warehouse-dialog" data-mode={mode} onCloseAutoFocus={onCloseAutoFocus} className="max-h-[calc(100dvh-2rem)] overflow-y-auto pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <DialogHeader>
          <DialogTitle>{text.title}</DialogTitle>
          <DialogDescription>{text.description}</DialogDescription>
        </DialogHeader>
        {error && (
          <Alert variant="destructive" data-testid="multi-warehouse-dialog-error">
            <WarningCircleIcon aria-hidden />
            <AlertDescription>
              <p>{error}</p>
              {ordersHref && (
                <Link to={ordersHref} onClick={onClose} className="inline-flex min-h-11 items-center font-medium underline underline-offset-2 lg:min-h-0">
                  Показать заказы
                </Link>
              )}
            </AlertDescription>
          </Alert>
        )}
        <DialogFooter>
          <Button type="button" variant="ghost" className="max-lg:h-11" disabled={pending} onClick={onClose}>
            {text.cancel}
          </Button>
          <Button type="button" className="max-lg:h-11" disabled={pending || waiting} onClick={onConfirm} data-testid="multi-warehouse-confirm">
            {pending ? (mode === 'enable' ? 'Включаем…' : 'Выключаем…') : text.confirm}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
