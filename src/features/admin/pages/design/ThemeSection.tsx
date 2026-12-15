import { MoonIcon, SunIcon } from '@phosphor-icons/react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import type { ShopTheme } from '@/domain/theme';
import { DEFAULT_PRESET_ID, getPreset, presetsForMode, type ThemeMode, type ThemePreset } from '@/domain/theme-presets';
import { OptionCardGroup } from '../../components/OptionCard';
import { SegmentedControl, type SegmentOption } from '../../components/SegmentedControl';
import { ModePreview, ThemeSwatch } from '../../components/ThemeSwatch';

/** The default palette of a mode: what the segment promises (a preset id of `DEFAULT_PRESET_ID` always exists). */
const defaultTheme = (mode: ThemeMode): ShopTheme => (getPreset(DEFAULT_PRESET_ID[mode]) as ThemePreset).theme;

const MODE_OPTIONS: readonly SegmentOption<ThemeMode>[] = [
  { value: 'light', label: 'Светлая', icon: <SunIcon />, preview: <ModePreview theme={defaultTheme('light')} />, testId: 'mode-light' },
  { value: 'dark', label: 'Тёмная', icon: <MoonIcon />, preview: <ModePreview theme={defaultTheme('dark')} />, testId: 'mode-dark' },
];

interface ThemeSectionProps {
  theme: ShopTheme;
  /** The preset the colours are measured against, and whether the colours differ from it («Своя»). */
  base: ThemePreset;
  custom: boolean;
  onMode: (mode: ThemeMode) => void;
  onPreset: (preset: ThemePreset) => void;
  onRevert: () => void;
}

/** «Тема»: «Светлая / Тёмная», then the five ready-made themes of the chosen mode. A «Своя» theme has no chosen card. */
export function ThemeSection({ theme, base, custom, onMode, onPreset, onRevert }: ThemeSectionProps) {
  const presets = presetsForMode(theme.mode);
  const defaultId = DEFAULT_PRESET_ID[theme.mode];
  return (
    <Card data-testid="design-theme">
      <CardHeader>
        <CardTitle>Тема</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <SegmentedControl aria-label="Режим темы" value={theme.mode} onValueChange={onMode} options={MODE_OPTIONS} />
        {custom && (
          <div data-testid="theme-custom" className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-lg border bg-muted px-3 py-2">
            <p className="min-w-0 text-sm break-words">Своя тема на основе «{base.label}»</p>
            <Button type="button" variant="outline" className="min-h-11 lg:min-h-9" onClick={onRevert}>
              Вернуть тему
            </Button>
          </div>
        )}
        <OptionCardGroup
          aria-label="Готовые темы"
          value={custom ? null : base.id}
          onValueChange={(id) => {
            const preset = presets.find((p) => p.id === id);
            if (preset) onPreset(preset);
          }}
          options={presets.map((p) => ({
            value: p.id,
            label: p.label,
            note: p.id === defaultId ? 'по умолчанию' : undefined,
            preview: <ThemeSwatch theme={p.theme} />,
          }))}
          className="md:grid-cols-5 lg:grid-cols-3 xl:grid-cols-5"
        />
      </CardContent>
    </Card>
  );
}
