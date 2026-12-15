import { useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { flushSync } from 'react-dom';
import { THEME_COLOR_KEYS, themeContrastIssues, type ShopTheme, type ThemeColorKey } from '@/domain/theme';
import { applyPreset, defaultRoundedRadius, isCustomTheme, resolveBasePreset, switchMode, toRounded, toSharp, type ThemeMode, type ThemePreset } from '@/domain/theme-presets';
import { cn } from '@/lib/utils';
import { useAdminShop } from '../admin-context';
import { updateShopSettings } from '../api';
import { SegmentedControl } from '../components/SegmentedControl';
import { buildDesignPatch, designFormFromShop, isDesignFormDirty, type DesignAppearance, type DesignFormState } from '../design-form';
import { isValidHexColor, refreshShopQueries, settingsSaveHint } from '../form-utils';
import { LivePreview } from '../preview/LivePreview';
import { useSaveBar } from '../save-bar';
import { CatalogSection } from './design/CatalogSection';
import { CategoriesSection } from './design/CategoriesSection';
import { ColorsSection } from './design/ColorsSection';
import { HeaderSection } from './design/HeaderSection';
import { RadiusSection } from './design/RadiusSection';
import { ThemeSection } from './design/ThemeSection';

type ScreenTab = 'settings' | 'preview';
const SCREEN_TABS = [
  { value: 'settings', label: 'Настройки' },
  { value: 'preview', label: 'Предпросмотр' },
] as const;

/**
 * «Оформление»: the theme (light / dark and ten ready-made themes), the corner rounding, the storefront variants (header, title
 * font, categories, catalog) and the 11 colours in a fold-out block, plus the live preview of the storefront. Saves `theme_config`,
 * and `settings.appearance` (only the keys that differ from the defaults, and `themeBase` while the theme is «Своя»).
 * The preview is a column on the right from 1024 px; below it the segment «Настройки | Предпросмотр» swaps the two (the hidden
 * one stays mounted, so nothing typed is lost).
 */
export function SettingsPage() {
  const shop = useAdminShop();
  const qc = useQueryClient();
  // The first values come from the stored row; «dirty» is always judged against the CURRENT stored row (below).
  const [initial] = useState(() => designFormFromShop(shop));
  const [theme, setTheme] = useState<ShopTheme>(initial.theme);
  const [themeBase, setThemeBase] = useState<string | null>(initial.themeBase);
  const [appearance, setAppearance] = useState<DesignAppearance>(initial.appearance);
  // The last non-zero radius: «Прямой» → «Скруглённый» brings it back. Not part of the form; the save bar does not touch it.
  const [lastRadius, setLastRadius] = useState(initial.theme.radius > 0 ? initial.theme.radius : defaultRoundedRadius);
  const [colorsOpen, setColorsOpen] = useState(false);
  const [tab, setTab] = useState<ScreenTab>('settings');
  const issues = themeContrastIssues(theme);

  const base = resolveBasePreset(theme, themeBase);
  const custom = isCustomTheme(theme, base);

  const saved = useMemo(() => designFormFromShop(shop), [shop]);
  const dirty = isDesignFormDirty({ theme, themeBase, appearance }, saved);

  const applyForm = (f: DesignFormState) => {
    setTheme(f.theme);
    setThemeBase(f.themeBase);
    setAppearance(f.appearance);
  };
  // The four variants are independent of each other and of the theme: a choice changes only its own key.
  const chooseVariant = <K extends keyof DesignAppearance>(key: K, value: DesignAppearance[K]) => setAppearance((a) => ({ ...a, [key]: value }));

  const chooseMode = (mode: ThemeMode) => {
    setTheme(switchMode(theme, mode));
    setThemeBase(null);
  };
  const choosePreset = (preset: ThemePreset) => {
    setTheme(applyPreset(theme, preset));
    setThemeBase(null);
  };
  const revertTheme = () => {
    setTheme(applyPreset(theme, base));
    setThemeBase(null);
  };
  // A hand-made colour makes the theme «Своя»; the base it started from is remembered here (it would be lost with the colours).
  const editColor = (key: ThemeColorKey, value: string) => {
    setThemeBase(base.id);
    setTheme({ ...theme, [key]: value });
  };
  const chooseRadius = (radius: number) => {
    if (radius > 0) setLastRadius(radius);
    setTheme({ ...theme, radius });
  };
  const chooseStyle = (style: 'sharp' | 'rounded') => {
    if (style === 'sharp') {
      if (theme.radius > 0) setLastRadius(theme.radius);
      setTheme(toSharp(theme));
    } else {
      const next = toRounded(theme, lastRadius);
      setLastRadius(next.radius);
      setTheme(next);
    }
  };

  // Validation and its message are `buildDesignPatch`'s; the save bar shows the message of a rejected save.
  const saveSettings = async () => {
    let patch: ReturnType<typeof buildDesignPatch>;
    try {
      patch = buildDesignPatch({ theme, themeBase, appearance }, shop);
    } catch (e) {
      // The invalid field may sit in the closed block: open it now, so the bar finds the field and leads the focus to it.
      if (THEME_COLOR_KEYS.some((k) => !isValidHexColor(theme[k]))) flushSync(() => setColorsOpen(true));
      throw e;
    }
    const stored = await updateShopSettings(shop.id, patch);
    // Show what was actually stored, so the page is clean again.
    applyForm(designFormFromShop(stored));
    await refreshShopQueries(qc, shop.slug);
  };

  useSaveBar({
    dirty,
    onSave: saveSettings,
    onReset: () => applyForm(saved),
    saveLabel: 'Сохранить',
    hint: settingsSaveHint(shop.mode),
  });

  return (
    <>
      <SegmentedControl className="mb-4 lg:hidden" aria-label="Режим экрана" value={tab} onValueChange={setTab} options={SCREEN_TABS} />
      <div className="grid gap-6 lg:grid-cols-[1fr_minmax(0,20rem)] xl:grid-cols-[1fr_minmax(0,24rem)]">
        {/* Below 1024 px one of the two shows; the hidden one stays in the tree (the form keeps what was typed). */}
        <div className={cn('min-w-0 space-y-6', tab === 'preview' && 'hidden lg:block')}>
          <ThemeSection theme={theme} base={base} custom={custom} onMode={chooseMode} onPreset={choosePreset} onRevert={revertTheme} />
          <RadiusSection radius={theme.radius} onStyle={chooseStyle} onRadius={chooseRadius} />
          <HeaderSection
            header={appearance.header}
            titleFont={appearance.titleFont}
            onHeader={(v) => chooseVariant('header', v)}
            onTitleFont={(v) => chooseVariant('titleFont', v)}
          />
          <CategoriesSection value={appearance.categories} onChange={(v) => chooseVariant('categories', v)} />
          <CatalogSection value={appearance.catalog} onChange={(v) => chooseVariant('catalog', v)} />
          <ColorsSection theme={theme} issues={issues} open={colorsOpen} onOpenChange={setColorsOpen} onColor={editColor} />
        </div>
        {/* Sticky below the save bar (not under it). The texts are the SAVED ones: they are edited on «Магазин и контакты». */}
        <LivePreview
          theme={theme}
          appearance={appearance}
          shop={shop}
          className={cn('min-w-0 space-y-2 lg:sticky lg:top-[calc(var(--admin-savebar-h,3rem)+1rem)] lg:self-start', tab === 'settings' && 'hidden lg:block')}
        />
      </div>
    </>
  );
}
