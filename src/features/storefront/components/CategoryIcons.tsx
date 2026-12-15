import { ProductImage } from '@/components/product-image';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import type { Category } from '../api';
import { CategoryRail } from './CategoryRail';

/** The 64 px picture: the category photo, or a plate with the first letter of the name when there is none. */
function IconPicture({ category, active }: { category: Category; active: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        // Same size in both states; selection thickens and recolours the ring (a cue that is not only a colour).
        'glass-transition block size-16 shrink-0 overflow-hidden rounded-(--sf-radius-pill) ring-(--glass-edge)',
        active ? 'ring-2 ring-(--primary)' : 'ring-1',
      )}
    >
      {category.imagePath ? (
        <ProductImage path={category.imagePath} alt={category.name} className="size-16 bg-muted/60" sizes="64px" />
      ) : (
        <span data-testid="category-icon-letter" className="flex size-16 items-center justify-center bg-muted text-xl font-semibold text-muted-foreground">
          {(Array.from(category.name.trim())[0] ?? '').toLocaleUpperCase('ru-RU')}
        </span>
      )}
    </span>
  );
}

/**
 * Category icons of the shop home page: a sideways strip of round photos with a caption (square when the shop's radius is 0).
 * Selecting one filters the product list in place; tapping the active one again keeps it. «Все товары» next to the list title
 * resets the filter, so there is no «Все» item here. Shows nothing when the shop has no categories.
 */
export function CategoryIcons({
  categories,
  selected,
  onSelect,
}: {
  categories: Category[];
  selected: string | null;
  onSelect: (slug: string) => void;
}) {
  if (categories.length === 0) return null;
  return (
    <CategoryRail selected={selected} className="gap-3">
      {categories.map((c) => {
        const active = c.slug === selected;
        return (
          <li key={c.id} className="shrink-0 snap-start">
            <button
              type="button"
              aria-pressed={active}
              onClick={() => onSelect(c.slug)}
              data-testid="category-icon"
              // The picture is decorative: the button is named by its caption.
              className={cn(
                'glass-transition glass-press flex w-18 flex-col items-center gap-1.5 rounded-(--sf-radius-card) text-center',
                active ? 'text-foreground' : 'text-foreground/85 hover:text-foreground',
              )}
            >
              <IconPicture category={c} active={active} />
              <span className="line-clamp-2 w-full text-xs leading-tight font-medium break-words">{c.name}</span>
            </button>
          </li>
        );
      })}
    </CategoryRail>
  );
}

/** Loading shape of the icons: five round pictures with a caption bar. */
export function CategoryIconsSkeleton() {
  return (
    <div className="flex gap-3 overflow-hidden px-4" aria-busy="true" aria-label="Загрузка">
      {Array.from({ length: 5 }, (_, i) => (
        <div key={i} className="flex w-18 shrink-0 flex-col items-center gap-1.5">
          <Skeleton className="size-16 rounded-(--sf-radius-pill)" />
          <Skeleton className="h-3 w-12" />
        </div>
      ))}
    </div>
  );
}
