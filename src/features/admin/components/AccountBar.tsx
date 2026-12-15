import { SignOutIcon } from '@phosphor-icons/react';
import { NavLink } from 'react-router';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useSession } from '../auth';
import { useMediaQuery } from '../shell/use-media-query';
import { useSignOut } from '../shell/use-sign-out';
import { useIsPlatformAdmin } from '../use-platform-admin';

const ITEM =
  'flex min-h-11 items-center justify-center rounded-lg border border-transparent px-3 text-sm font-semibold whitespace-nowrap transition-colors sm:px-4 ' +
  'focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden';

const itemClass = ({ isActive }: { isActive: boolean }) =>
  cn(ITEM, isActive ? 'border-border bg-background text-foreground' : 'text-muted-foreground hover:text-foreground active:bg-accent');

/** Tailwind's `sm` is 640 px: below it the second section is shortened. */
const NARROW_QUERY = '(max-width: 639.98px)';

/**
 * The top row of «Мои магазины» and «Все магазины платформы». A platform admin has two sections, shown as one segment (links, the
 * current one is `aria-current="page"`), then the account's e-mail and «Выйти»; on a phone the e-mail drops to a line of its own
 * under the row and the second section is called «Платформа» (its accessible name continues the visible word: «Платформа: все
 * магазины»). Anyone else has one section, which the page title already names: no segment around it, the row is the e-mail on the
 * left and «Выйти» on the right. The segment is not drawn until the answer for the role is in, so a regular user never sees a
 * one-item segment flash. For a platform admin it appears one or two frames later, while the page below is still a spinner
 * (measured at 360 and 1280 px), and the row does not move after the content is there.
 */
export function AccountBar() {
  const { session } = useSession();
  // Below Tailwind `sm` the short spelling; without `matchMedia` (jsdom, old WebViews) the answer is `false`: the full one.
  const narrow = useMediaQuery(NARROW_QUERY);
  const isPlatformAdmin = useIsPlatformAdmin().data === true;
  const signOut = useSignOut();

  return (
    <header className={cn('flex min-h-14 items-center gap-x-3 gap-y-1', isPlatformAdmin && 'flex-wrap sm:flex-nowrap')} data-testid="account-bar">
      {isPlatformAdmin && (
        <nav aria-label="Разделы админки" className="order-1 flex min-w-0 flex-1 gap-1 rounded-xl border bg-card p-1 sm:flex-none">
          <NavLink to="/admin/shops" end className={itemClass}>
            Мои магазины
          </NavLink>
          <NavLink to="/admin/platform" className={itemClass}>
            {/* One spelling at a time, and the link's name is that visible text (WCAG 2.5.3): «Платформа» on a phone, completed for assistive tech. */}
            {narrow ? (
              <>
                Платформа<span className="sr-only">: все магазины</span>
              </>
            ) : (
              'Все магазины платформы'
            )}
          </NavLink>
        </nav>
      )}
      <p
        className={cn(
          'min-w-0 truncate text-[13px] text-muted-foreground',
          isPlatformAdmin ? 'order-3 w-full sm:order-2 sm:w-auto sm:flex-1 sm:text-right' : 'flex-1 text-left',
        )}
        data-testid="admin-user-email"
      >
        {session?.user.email}
      </p>
      <Button
        type="button"
        variant="outline"
        className={cn('size-11 shrink-0 px-0 md:w-auto md:px-4', isPlatformAdmin && 'order-2 sm:order-3')}
        aria-label="Выйти"
        onClick={() => void signOut()}
      >
        <SignOutIcon aria-hidden className="size-5" />
        <span aria-hidden className="hidden md:inline">
          Выйти
        </span>
      </Button>
    </header>
  );
}
