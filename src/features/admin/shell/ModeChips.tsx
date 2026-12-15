import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import type { AdminShop } from '../api';

const CHIP = 'inline-flex min-h-6 max-w-full items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs leading-snug font-medium';

/**
 * «Опубликован» (green) / «Предпросмотр» (amber) and the outlined «DEMO»: a dot plus the word, so the state is not
 * carried by colour alone. The sidebar shows it on a computer, the hub row on a phone.
 */
export function ModeChips({ shop, className, children }: { shop: Pick<AdminShop, 'mode' | 'is_demo'>; className?: string; children?: ReactNode }) {
  const live = shop.mode === 'live';
  return (
    <div className={cn('flex flex-wrap items-center gap-2', className)} data-testid="mode-chips">
      <span className={cn(CHIP, 'bg-card', live ? 'text-success' : 'text-warning')} data-testid="mode-chip">
        <span aria-hidden className={cn('size-2 shrink-0 rounded-full', live ? 'bg-success' : 'bg-warning')} />
        {live ? 'Опубликован' : 'Предпросмотр'}
      </span>
      {shop.is_demo && <span className={cn(CHIP, 'text-foreground')}>DEMO</span>}
      {children}
    </div>
  );
}

/** A chip of the same form without a state colour (the role in the shop): a grey dot plus the word. For `ModeChips` children. */
export function NeutralChip({ children }: { children: ReactNode }) {
  return (
    <span className={cn(CHIP, 'bg-card text-muted-foreground')} data-testid="neutral-chip">
      <span aria-hidden className="size-2 shrink-0 rounded-full bg-muted-foreground" />
      {children}
    </span>
  );
}
