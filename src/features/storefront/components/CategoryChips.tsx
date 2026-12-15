import { cn } from '@/lib/utils';
import { Skeleton } from '@/components/ui/skeleton';
import type { Category } from '../api';
import { CategoryRail } from './CategoryRail';

/** One pill: 44 px high, one line of text. Selection changes colour only, never size or weight. */
function Chip({ label, title, active, onClick, testId }: { label: string; title?: string; active: boolean; onClick: () => void; testId: string }) {
  return (
    <li className="shrink-0 snap-start">
      <button
        type="button"
        aria-pressed={active}
        onClick={onClick}
        data-testid={testId}
        title={title}
        // The active chip is a plain --primary fill (no glass sheen under it), the others are glass.
        className={cn(
          'glass-transition glass-press inline-flex h-11 max-w-64 items-center rounded-(--sf-radius-pill) border px-4 text-sm font-medium whitespace-nowrap',
          active
            ? 'border-primary bg-primary text-primary-foreground'
            : 'glass-panel text-foreground/85 hover:border-(--glass-edge-strong) hover:text-foreground',
        )}
      >
        <span className="truncate">{label}</span>
      </button>
    </li>
  );
}

/**
 * Category chips of the shop home page: a sideways strip of text pills, «Все» first. Selecting a chip filters the product list
 * in place; tapping the active chip again keeps it (a filter, not a toggle). Shows nothing when the shop has no categories.
 * Category photos are not used in this view (and not requested).
 */
export function CategoryChips({
  categories,
  selected,
  onSelect,
}: {
  categories: Category[];
  selected: string | null;
  onSelect: (slug: string | null) => void;
}) {
  if (categories.length === 0) return null;
  return (
    <CategoryRail selected={selected}>
      <Chip label="Все" active={selected === null} onClick={() => onSelect(null)} testId="category-chip" />
      {categories.map((c) => (
        <Chip key={c.id} label={c.name} title={c.name} active={c.slug === selected} onClick={() => onSelect(c.slug)} testId="category-chip" />
      ))}
    </CategoryRail>
  );
}

/** Loading shape of the chips: four pills of the final height, so the page does not jump when the real ones arrive. */
export function CategoryChipsSkeleton() {
  return (
    <div className="flex gap-2 overflow-hidden px-4" aria-busy="true" aria-label="Загрузка">
      {['w-14', 'w-24', 'w-20', 'w-28'].map((w, i) => (
        <Skeleton key={i} className={cn('h-11 shrink-0 rounded-(--sf-radius-pill)', w)} />
      ))}
    </div>
  );
}
