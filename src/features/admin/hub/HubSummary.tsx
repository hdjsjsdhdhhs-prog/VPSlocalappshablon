import { Link } from 'react-router';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import type { HubCounts } from '../api';
import { shopBasePath } from '../shell/sections';
import type { StatusTone } from './hub-status';
import { TONE_CLASS } from './tone-class';

interface Props {
  slug: string;
  /** `undefined` while the counts are loading. */
  counts: HubCounts | undefined;
  failed: boolean;
}

const CHIP = 'inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full border bg-card px-3 text-xs font-medium whitespace-nowrap lg:h-8';

/**
 * One row of numbers that need attention today: new, in work, out of stock; each a link to the matching list. On a phone
 * the row scrolls sideways inside itself; the page does not. No data: skeletons; failed: the row is not drawn.
 */
export function HubSummary({ slug, counts, failed }: Props) {
  if (failed) return null;
  const base = shopBasePath(slug);
  const items: Array<{ key: string; text: string; to: string; tone: StatusTone }> = counts
    ? [
        { key: 'new', text: `${counts.newOrders} новых`, to: `${base}/orders?status=new`, tone: counts.newOrders > 0 ? 'warn' : 'neutral' },
        { key: 'active', text: `${counts.active} в работе`, to: `${base}/orders?status=active`, tone: 'neutral' },
        { key: 'out', text: `${counts.outOfStockVariants} нет в наличии`, to: `${base}/products`, tone: counts.outOfStockVariants > 0 ? 'warn' : 'neutral' },
      ]
    : [];
  return (
    <ul data-testid="hub-summary" aria-label="Сводка" className="-mx-4 flex gap-2 overflow-x-auto px-4 md:-mx-6 md:px-6 lg:mx-0 lg:flex-wrap lg:overflow-visible lg:px-0">
      {counts
        ? items.map((item) => (
            <li key={item.key} className="shrink-0">
              <Link
                to={item.to}
                data-tone={item.tone}
                className={cn(CHIP, TONE_CLASS[item.tone], 'hover:border-foreground/30 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden')}
              >
                <span aria-hidden className="size-2 shrink-0 rounded-full bg-current" />
                {item.text}
              </Link>
            </li>
          ))
        : [0, 1, 2].map((i) => (
            <li key={i} className="shrink-0">
              <Skeleton data-testid="summary-skeleton" aria-hidden className="h-8 w-28 rounded-full" />
            </li>
          ))}
    </ul>
  );
}
