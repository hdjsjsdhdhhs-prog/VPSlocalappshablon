import type { ShopTheme } from '@/domain/theme';
import { cn } from '@/lib/utils';

/** A strip of the five colours that tell a theme apart; no text inside. Decorative: the caller names the theme. */
export function ThemeSwatch({ theme, className }: { theme: ShopTheme; className?: string }) {
  const colors = [theme.background, theme.card, theme.primary, theme.accent, theme.mutedForeground];
  return (
    <span aria-hidden className={cn('flex h-7 w-24 overflow-hidden rounded-md border md:h-10 md:w-full', className)}>
      {colors.map((color, i) => (
        <span key={i} className="h-full flex-1" style={{ backgroundColor: color }} />
      ))}
    </span>
  );
}

/** 24×16: background, a «card» and a «button» in the colours of a palette — the picture inside the «Светлая / Тёмная» segments. */
export function ModePreview({ theme }: { theme: ShopTheme }) {
  return (
    <span aria-hidden className="relative block h-4 w-6 overflow-hidden rounded-[3px] border" style={{ backgroundColor: theme.background }}>
      <span className="absolute top-[3px] left-[3px] h-2 w-2.5 rounded-[2px]" style={{ backgroundColor: theme.card }} />
      <span className="absolute right-[3px] bottom-[3px] h-1.5 w-1.5 rounded-[2px]" style={{ backgroundColor: theme.primary }} />
    </span>
  );
}

/** A square with square corners / with 6 px corners — the picture inside the «Прямой / Скруглённый интерфейс» segments. */
export function CornerPreview({ radius }: { radius: number }) {
  return <span aria-hidden className="block size-4 border-2 border-current" style={{ borderRadius: radius }} />;
}
