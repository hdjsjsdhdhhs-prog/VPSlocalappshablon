import { Skeleton } from '@/components/ui/skeleton';
import { PLATFORM_ROW } from './platform-shop-classes';

/**
 * A shop of «Все магазины платформы» while the list loads: the blocks and heights of the real card (logo and lines, two
 * rows of mark buttons, two rows of actions and the danger one), so nothing jumps when the shops arrive. From 1024 — the
 * row of the list. Hidden from readers: the loading area that holds the skeletons speaks for them.
 */
export function PlatformShopSkeleton() {
  return (
    <div className={PLATFORM_ROW} aria-hidden data-testid="platform-shop-skeleton">
      <div className="grid min-w-0 flex-1 grid-cols-[2.5rem_minmax(0,1fr)] items-start gap-x-3 gap-y-3 lg:gap-y-2">
        <Skeleton className="size-10 rounded-lg" />
        <div className="space-y-2">
          <Skeleton className="h-5 w-3/5" />
          <Skeleton className="h-3 w-4/5" />
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-3 w-1/2" />
        </div>
        <div className="col-span-2 grid grid-cols-2 gap-2 lg:col-span-1 lg:col-start-2 lg:flex lg:gap-1.5">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-11 lg:h-8 lg:w-24" />
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2 lg:flex lg:shrink-0 lg:gap-1.5">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-11 lg:h-8 lg:w-20" />
        ))}
        <Skeleton className="col-span-2 h-11 lg:col-span-1 lg:h-8 lg:w-32" />
      </div>
    </div>
  );
}
