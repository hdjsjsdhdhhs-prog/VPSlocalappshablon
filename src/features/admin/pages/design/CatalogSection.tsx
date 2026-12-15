import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { CATALOG_STYLES, type CatalogStyle } from '@/domain/appearance';
import { OptionCardGroup, type OptionCardOption } from '../../components/OptionCard';
import { CatalogPreview } from './variant-previews';

const LABELS: Record<CatalogStyle, string> = { grid: 'Сетка', list: 'Список', large: 'Крупные карточки' };

const OPTIONS: readonly OptionCardOption[] = CATALOG_STYLES.map((id) => ({
  value: id,
  label: LABELS[id],
  note: id === 'grid' ? 'по умолчанию' : undefined,
  preview: <CatalogPreview id={id} />,
}));

interface CatalogSectionProps {
  value: CatalogStyle;
  onChange: (value: CatalogStyle) => void;
}

/** «Товары в каталоге»: how the products are laid out on the storefront (grid, list, large cards). */
export function CatalogSection({ value, onChange }: CatalogSectionProps) {
  return (
    <Card data-testid="design-catalog">
      <CardHeader>
        <CardTitle>Товары в каталоге</CardTitle>
      </CardHeader>
      <CardContent>
        <OptionCardGroup
          aria-label="Товары в каталоге"
          layout="tile"
          value={value}
          onValueChange={(id) => {
            const next = CATALOG_STYLES.find((s) => s === id);
            if (next) onChange(next);
          }}
          options={OPTIONS}
          className="grid-cols-3"
        />
      </CardContent>
    </Card>
  );
}
