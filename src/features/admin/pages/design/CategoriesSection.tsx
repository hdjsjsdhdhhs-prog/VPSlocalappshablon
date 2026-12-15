import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { CATEGORY_STYLES, type CategoryStyle } from '@/domain/appearance';
import { OptionCardGroup, type OptionCardOption } from '../../components/OptionCard';
import { CategoriesPreview } from './variant-previews';

const LABELS: Record<CategoryStyle, string> = { tiles: 'Плитки с фото', chips: 'Чипы', icons: 'Иконки с фото' };
const NOTES: Partial<Record<CategoryStyle, string>> = { tiles: 'по умолчанию', chips: 'без фото' };

const OPTIONS: readonly OptionCardOption[] = CATEGORY_STYLES.map((id) => ({ value: id, label: LABELS[id], note: NOTES[id], preview: <CategoriesPreview id={id} /> }));

interface CategoriesSectionProps {
  value: CategoryStyle;
  onChange: (value: CategoryStyle) => void;
}

/** «Категории»: how the category list looks on the storefront home page (tiles with a photo, chips, icons with a photo). */
export function CategoriesSection({ value, onChange }: CategoriesSectionProps) {
  return (
    <Card data-testid="design-categories">
      <CardHeader>
        <CardTitle>Категории</CardTitle>
      </CardHeader>
      <CardContent>
        <OptionCardGroup
          aria-label="Категории"
          layout="tile"
          value={value}
          onValueChange={(id) => {
            const next = CATEGORY_STYLES.find((s) => s === id);
            if (next) onChange(next);
          }}
          options={OPTIONS}
          className="grid-cols-3"
        />
      </CardContent>
    </Card>
  );
}
