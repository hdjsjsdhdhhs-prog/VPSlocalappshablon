import type { CategoryStyle } from '@/domain/appearance';
import { ProductGridSkeleton } from '@/components/state-views';
import type { Category } from '../api';
import { CategoryChips, CategoryChipsSkeleton } from './CategoryChips';
import { CategoryIcons, CategoryIconsSkeleton } from './CategoryIcons';
import { CategoryTiles } from './CategoryTiles';

/** The category view the shop chose (settings.appearance.categories): tiles (the default), chips or icons. */
export function CategoryPicker({
  style,
  categories,
  selected,
  onSelect,
}: {
  style: CategoryStyle;
  categories: Category[];
  selected: string | null;
  /** `null` is «Все» (only the chips have it). */
  onSelect: (slug: string | null) => void;
}) {
  switch (style) {
    case 'chips':
      return <CategoryChips categories={categories} selected={selected} onSelect={onSelect} />;
    case 'icons':
      return <CategoryIcons categories={categories} selected={selected} onSelect={onSelect} />;
    default:
      return <CategoryTiles categories={categories} selected={selected} onSelect={onSelect} />;
  }
}

/** What stands in for the picker while the categories load: the shape of the chosen view. */
export function CategoryPickerSkeleton({ style }: { style: CategoryStyle }) {
  switch (style) {
    case 'chips':
      return <CategoryChipsSkeleton />;
    case 'icons':
      return <CategoryIconsSkeleton />;
    default:
      return <ProductGridSkeleton count={4} />;
  }
}
