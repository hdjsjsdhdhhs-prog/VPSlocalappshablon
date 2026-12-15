import { CaretDownIcon, WarningCircleIcon } from '@phosphor-icons/react';
import { Collapsible } from 'radix-ui';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { plural } from '@/domain/plural';
import { THEME_COLOR_KEYS, type ContrastIssue, type ShopTheme, type ThemeColorKey } from '@/domain/theme';
import { isValidHexColor } from '../../form-utils';
import { COLOR_HINTS, COLOR_LABELS } from './color-labels';

interface ColorsSectionProps {
  theme: ShopTheme;
  issues: ContrastIssue[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onColor: (key: ThemeColorKey, value: string) => void;
}

/**
 * «Точная настройка цветов»: all 11 colours, closed by default. The low-contrast warning is inside; while the block is
 * closed a short line under its title repeats it, so the warning is never hidden.
 */
export function ColorsSection({ theme, issues, open, onOpenChange, onColor }: ColorsSectionProps) {
  return (
    <Card data-testid="design-colors" className="gap-0 py-0">
      <Collapsible.Root open={open} onOpenChange={onOpenChange}>
        <Collapsible.Trigger
          data-testid="colors-toggle"
          className="group flex min-h-14 w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-6 py-3 text-left font-semibold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden"
        >
          <span>Точная настройка цветов</span>
          <CaretDownIcon aria-hidden className="size-5 shrink-0 text-muted-foreground transition-transform group-data-[state=open]:rotate-180 motion-reduce:transition-none" />
        </Collapsible.Trigger>
        {!open && issues.length > 0 && (
          <p role="status" data-testid="colors-contrast-hint" className="flex items-start gap-2 px-6 pb-4 text-sm">
            <WarningCircleIcon aria-hidden weight="fill" className="mt-0.5 size-4 shrink-0" />
            <span>Низкий контраст у {issues.length} {plural(issues.length, 'пары', 'пар', 'пар')} — откройте точную настройку</span>
          </p>
        )}
        <Collapsible.Content className="space-y-4 px-6 pt-2 pb-6">
          <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
            {THEME_COLOR_KEYS.map((k) => (
              <div key={k} className="min-w-0 space-y-2">
                <div className="min-w-0">
                  <p className="text-sm font-medium">{COLOR_LABELS[k]}</p>
                  <p id={`color-hint-${k}`} className="text-[13px] leading-snug text-muted-foreground">{COLOR_HINTS[k]}</p>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    aria-label={COLOR_LABELS[k]}
                    aria-describedby={`color-hint-${k}`}
                    value={theme[k]}
                    onChange={(e) => onColor(k, e.target.value)}
                    className="size-11 shrink-0 cursor-pointer rounded border bg-transparent p-0.5 lg:size-9"
                  />
                  <Input
                    aria-label={`${COLOR_LABELS[k]} (hex)`}
                    aria-describedby={`color-hint-${k}`}
                    aria-invalid={!isValidHexColor(theme[k]) || undefined}
                    value={theme[k]}
                    onChange={(e) => onColor(k, e.target.value)}
                    className="h-11 w-32 font-mono lg:h-9"
                  />
                </div>
              </div>
            ))}
          </div>
          {issues.length > 0 && (
            <Alert>
              <AlertDescription>
                Низкий контраст: {issues.map((i) => `${COLOR_LABELS[i.pair[0]]} / ${COLOR_LABELS[i.pair[1]]} (${i.ratio.toFixed(1).replace('.', ',')}:1)`).join(', ')}. Нужно не меньше 4,5:1.
              </AlertDescription>
            </Alert>
          )}
        </Collapsible.Content>
      </Collapsible.Root>
    </Card>
  );
}
