import { useCallback, useContext, useState } from 'react';
import { UNSAFE_DataRouterContext, useBlocker, type BlockerFunction } from 'react-router';
import type { SaveBarLeaveGuard } from './save-bar-context';
import { UnsavedChangesDialog } from './UnsavedChangesDialog';

function RouterBlocker({ dirty, save, mode }: { dirty: boolean; save: () => Promise<boolean>; mode: SaveBarLeaveGuard }) {
  // Only a change of the path asks: `?status=…` and the hash stay on the same page.
  const shouldBlock = useCallback<BlockerFunction>(
    ({ currentLocation, nextLocation }) => dirty && currentLocation.pathname !== nextLocation.pathname,
    [dirty],
  );
  const blocker = useBlocker(shouldBlock);
  const [busy, setBusy] = useState(false);
  const blocked = blocker.state === 'blocked';

  return (
    <UnsavedChangesDialog
      mode={mode}
      open={blocked}
      busy={busy}
      onStay={() => blocker.state === 'blocked' && blocker.reset()}
      onDiscard={() => blocker.state === 'blocked' && blocker.proceed()}
      onSave={async () => {
        setBusy(true);
        try {
          // Saves first and leaves only when it worked; on a failure we stay and the error is in the bar.
          const saved = await save();
          if (blocker.state === 'blocked') {
            if (saved) blocker.proceed();
            else blocker.reset();
          }
        } finally {
          setBusy(false);
        }
      }}
    />
  );
}

/**
 * Blocks in-app navigation while the page has unsaved changes. `useBlocker` needs a data router (the app has one);
 * under a plain `<MemoryRouter>` there is nothing to block, so the guard stays out instead of throwing.
 */
export function NavigationGuard({ dirty, save, mode = 'save' }: { dirty: boolean; save: () => Promise<boolean>; mode?: SaveBarLeaveGuard }) {
  const dataRouter = useContext(UNSAFE_DataRouterContext);
  return dataRouter ? <RouterBlocker dirty={dirty} save={save} mode={mode} /> : null;
}
