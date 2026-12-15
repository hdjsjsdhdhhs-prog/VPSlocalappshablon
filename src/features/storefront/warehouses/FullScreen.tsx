import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * A page-sized block for the states that stand INSTEAD of the shop (choosing a warehouse, loading it, failing to load it).
 * The storefront frame keeps a bottom padding for the floating nav, which these states do not show; the negative margin
 * gives that room back, so the block is exactly one window high and the page does not scroll for nothing. The sum is the one
 * of `pb-nav` (src/styles/index.css).
 */
export function FullScreen({ children, className, ...rest }: { children: ReactNode; className?: string } & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      {...rest}
      className={cn('-mb-[calc(var(--bottom-nav-height)+var(--bottom-nav-gap)+var(--safe-bottom)+1rem)] flex min-h-dvh flex-col', className)}
    >
      {children}
    </div>
  );
}
