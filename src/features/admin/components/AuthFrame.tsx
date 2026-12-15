import { StorefrontIcon, type Icon } from '@phosphor-icons/react';
import type { ReactNode } from 'react';

/**
 * The frame of the sign-in, second-factor and set-password pages: a 44 px icon plate and the one `h1` of the page, the description
 * under them, then the card with the form. The column (the title, the description and the card) carries `testId`: an e2e spec reads
 * the e-mail of the account from `set-password`, and the title lived in that same element before the frame. The column sits in the
 * middle of a big window and is pinned to the top of a short one (a phone with the keyboard open, a landscape phone), so the
 * submit button never goes under the keyboard.
 */
export function AuthFrame({
  title,
  description,
  icon: IconComponent = StorefrontIcon,
  testId,
  children,
}: {
  title: string;
  description?: ReactNode;
  icon?: Icon;
  testId?: string;
  children: ReactNode;
}) {
  return (
    <main className="flex min-h-dvh flex-col items-center px-4 pt-[max(2rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] [@media(min-width:640px)_and_(min-height:640px)]:justify-center">
      <div className="w-full max-w-sm space-y-4" data-testid={testId}>
        <header className="space-y-2">
          <div className="flex items-center gap-3">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-lg border bg-muted" aria-hidden>
              <IconComponent weight="duotone" className="size-6" />
            </span>
            <h1 className="min-w-0 text-xl font-semibold break-words">{title}</h1>
          </div>
          {description && <div className="text-sm break-words text-muted-foreground">{description}</div>}
        </header>
        <div className="rounded-xl border bg-card p-5 shadow-[inset_0_1px_0_var(--tile-highlight)] sm:p-6">
          {children}
        </div>
      </div>
    </main>
  );
}
