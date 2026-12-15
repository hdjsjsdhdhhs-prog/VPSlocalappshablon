import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { RADIUS_STEPS, radiusStyle } from '@/domain/theme-presets';
import { cn } from '@/lib/utils';
import { SegmentedControl, type SegmentOption } from '../../components/SegmentedControl';
import { CornerPreview } from '../../components/ThemeSwatch';

type Style = 'sharp' | 'rounded';

const STYLE_OPTIONS: readonly SegmentOption<Style>[] = [
  { value: 'sharp', label: 'Прямой интерфейс', preview: <CornerPreview radius={0} />, testId: 'radius-sharp' },
  { value: 'rounded', label: 'Скруглённый интерфейс', preview: <CornerPreview radius={6} />, testId: 'radius-rounded' },
];

interface RadiusSectionProps {
  radius: number;
  onStyle: (style: Style) => void;
  onRadius: (radius: number) => void;
}

/** «Скругление»: «Прямой / Скруглённый интерфейс»; the steps and the slider exist only for the rounded one (0 is «Прямой»). */
export function RadiusSection({ radius, onStyle, onRadius }: RadiusSectionProps) {
  const style = radiusStyle(radius);
  return (
    <Card data-testid="design-radius">
      <CardHeader>
        <CardTitle>Скругление</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <SegmentedControl aria-label="Стиль углов" value={style} onValueChange={onStyle} options={STYLE_OPTIONS} />
        {style === 'rounded' && (
          <div className="space-y-3">
            <div role="group" aria-label="Степень скругления" className="flex flex-wrap gap-2">
              {RADIUS_STEPS.map((step) => (
                <button
                  key={step}
                  type="button"
                  aria-pressed={radius === step}
                  aria-label={`${step} px`}
                  onClick={() => onRadius(step)}
                  className={cn(
                    'flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-lg border bg-card px-3 text-sm font-medium tabular-nums transition-colors lg:min-h-9 lg:min-w-9',
                    'hover:border-foreground/40 active:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden',
                    radius === step && 'border-primary bg-accent ring-1 ring-primary',
                  )}
                >
                  {step}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-3">
              <input
                type="range"
                min={1}
                max={28}
                value={radius}
                onChange={(e) => onRadius(Number(e.target.value))}
                aria-label="Скругление углов"
                className="h-11 min-w-0 flex-1 cursor-pointer accent-primary lg:h-6"
              />
              <output className="w-14 shrink-0 text-right text-sm tabular-nums">{radius} px</output>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
