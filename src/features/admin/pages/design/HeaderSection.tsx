import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { HEADER_STYLES, TITLE_FONTS, type HeaderStyle, type TitleFont } from '@/domain/appearance';
import { OptionCardGroup, type OptionCardOption } from '../../components/OptionCard';
import { HeaderPreview, TitleFontPreview } from './variant-previews';

const HEADER_LABELS: Record<HeaderStyle, string> = { classic: 'Классическая', centered: 'По центру', banner: 'Баннер' };
const FONT_LABELS: Record<TitleFont, string> = { benzin: 'Benzin', manrope: 'Manrope', playfair: 'Playfair Display', unbounded: 'Unbounded', oswald: 'Oswald' };

const HEADER_OPTIONS: readonly OptionCardOption[] = HEADER_STYLES.map((id) => ({
  value: id,
  label: HEADER_LABELS[id],
  note: id === 'classic' ? 'по умолчанию' : undefined,
  preview: <HeaderPreview id={id} />,
}));

const FONT_OPTIONS: readonly OptionCardOption[] = TITLE_FONTS.map((id) => ({
  value: id,
  label: FONT_LABELS[id],
  note: id === 'benzin' ? 'по умолчанию' : undefined,
  preview: <TitleFontPreview id={id} />,
}));

interface HeaderSectionProps {
  header: HeaderStyle;
  titleFont: TitleFont;
  onHeader: (header: HeaderStyle) => void;
  onTitleFont: (font: TitleFont) => void;
}

/** «Шапка магазина»: three header layouts, and under them the face of the shop name. Neither depends on the theme. */
export function HeaderSection({ header, titleFont, onHeader, onTitleFont }: HeaderSectionProps) {
  return (
    <Card data-testid="design-header">
      <CardHeader>
        <CardTitle>Шапка магазина</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        <OptionCardGroup
          aria-label="Шапка магазина"
          layout="tile"
          value={header}
          onValueChange={(id) => {
            const next = HEADER_STYLES.find((s) => s === id);
            if (next) onHeader(next);
          }}
          options={HEADER_OPTIONS}
          // «Классическая» is wider than a third of the row on a phone and beside the preview column (1024–1279 px): the first tile
          // takes a little more there, so the word is not torn apart (checked by number in the harness). Elsewhere the tiles are equal.
          className="grid-cols-[minmax(0,1.3fr)_repeat(2,minmax(0,1fr))] sm:grid-cols-3 lg:grid-cols-[minmax(0,1.3fr)_repeat(2,minmax(0,1fr))] xl:grid-cols-3"
        />
        <div className="space-y-3">
          <p className="text-sm font-medium">Шрифт названия</p>
          <OptionCardGroup
            aria-label="Шрифт названия"
            layout="tile"
            value={titleFont}
            onValueChange={(id) => {
              const next = TITLE_FONTS.find((f) => f === id);
              if (next) onTitleFont(next);
            }}
            options={FONT_OPTIONS}
            // The preview column takes the right of the page from 1024 px, so the blocks are narrower there: 2 columns at 1024–1279 and 3 from 1280
            // (5 columns left the sample «Аа Кофе» wider than its frame).
            className="grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3"
          />
        </div>
      </CardContent>
    </Card>
  );
}
