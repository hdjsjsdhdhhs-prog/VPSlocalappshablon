import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import type { SaveBarLeaveGuard } from './save-bar-context';

/** The words of the dialog for each way of asking (`leaveGuard`). */
const TEXTS: Record<SaveBarLeaveGuard, { title: string; description: string; discard: string }> = {
  save: { title: 'Сохранить изменения?', description: 'На странице есть несохранённые изменения.', discard: 'Не сохранять' },
  discard: { title: 'Выйти без отправки?', description: 'Сообщение не отправлено.', discard: 'Выйти' },
};

/**
 * Leaving a page with unsaved changes. Esc and a tap on the backdrop mean «Остаться»: nothing is lost by accident.
 * `mode` `discard` (a page whose action is «Отправить»): no save button — leaving never sends anything.
 */
export function UnsavedChangesDialog({
  mode = 'save',
  open,
  busy,
  onSave,
  onDiscard,
  onStay,
}: {
  mode?: SaveBarLeaveGuard;
  open: boolean;
  /** The save from this dialog is running: the buttons wait. */
  busy: boolean;
  onSave: () => void;
  onDiscard: () => void;
  onStay: () => void;
}) {
  const texts = TEXTS[mode];
  return (
    <Dialog open={open} onOpenChange={(next) => !next && !busy && onStay()}>
      <DialogContent showCloseButton={false} data-testid="unsaved-dialog">
        <DialogHeader>
          <DialogTitle>{texts.title}</DialogTitle>
          <DialogDescription>{texts.description}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="ghost" className="h-11 lg:h-9" disabled={busy} onClick={onStay} data-testid="unsaved-stay">
            Остаться
          </Button>
          <Button variant="outline" className="h-11 lg:h-9" disabled={busy} onClick={onDiscard} data-testid="unsaved-discard">
            {texts.discard}
          </Button>
          {mode === 'save' && (
            <Button className="h-11 lg:h-9" disabled={busy} onClick={onSave} data-testid="unsaved-save">
              Сохранить
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
