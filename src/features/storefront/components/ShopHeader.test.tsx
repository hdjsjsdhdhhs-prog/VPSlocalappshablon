import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_APPEARANCE, HEADER_STYLES, TITLE_FONTS, type Appearance } from '@/domain/appearance';
import { DARK_PREMIUM_THEME } from '@/domain/theme';
import type { Shop } from '../api';
import { ShopHeader } from './ShopHeader';

vi.mock('@/lib/supabase', () => ({
  supabase: {},
  publicImageUrl: (path: string | null | undefined) => (path ? `https://img.test/${path}` : null),
}));

const CHANNEL = { telegramChannelUrl: 'https://t.me/demo_channel', telegramChannelLabel: 'Наш канал' };

function makeShop(overrides: { appearance?: Partial<Appearance>; coverPath?: string | null; description?: string; channel?: boolean; logoPath?: string | null } = {}): Shop {
  return {
    id: 'shop-1',
    slug: 'demo',
    name: 'Демо-магазин',
    description: overrides.description ?? 'Чай, кофе и посуда для дома.',
    logoPath: overrides.logoPath === undefined ? 'shop-1/logo.webp' : overrides.logoPath,
    coverPath: overrides.coverPath === undefined ? 'shop-1/cover.webp' : overrides.coverPath,
    theme: DARK_PREMIUM_THEME,
    currency: 'RUB',
    mode: 'live',
    isDemo: false,
    ageRestriction: 0,
    fulfillment: { delivery: true, pickup: true, pickupInstructions: '' },
    info: {
      address: '',
      hours: '',
      delivery: '',
      payment: '',
      phone: '',
      telegram: '',
      ...(overrides.channel === false ? { telegramChannelUrl: '', telegramChannelLabel: '' } : CHANNEL),
    },
    settings: { showFeatured: true, showInfo: true, showCategories: true },
    appearance: { ...DEFAULT_APPEARANCE, ...overrides.appearance },
    telegram: { botUsername: null, miniAppShortName: null },
    multiWarehouse: false,
  };
}

const renderHeader = (shop: Shop) => render(<ShopHeader shop={shop} />);
const cover = () => screen.queryByTestId('shop-header-cover');

describe('ShopHeader — common to every variant', () => {
  for (const header of HEADER_STYLES) {
    describe(header, () => {
      for (const withCover of [true, false]) {
        for (const withDescription of [true, false]) {
          for (const withChannel of [true, false]) {
            const label = `${withCover ? 'cover' : 'no cover'}, ${withDescription ? 'description' : 'no description'}, ${withChannel ? 'channel' : 'no channel'}`;
            it(`renders one h1 with the name, the optional parts in place: ${label}`, () => {
              renderHeader(
                makeShop({
                  appearance: { header },
                  coverPath: withCover ? 'shop-1/cover.webp' : null,
                  description: withDescription ? 'Описание магазина' : '',
                  channel: withChannel,
                }),
              );
              expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
              expect(screen.getByTestId('shop-title')).toHaveTextContent('Демо-магазин');
              expect(screen.getByTestId('shop-header')).toHaveAttribute('data-header', header);
              expect(screen.queryByText('Описание магазина') !== null).toBe(withDescription);
              expect(screen.queryByTestId('telegram-channel-link') !== null).toBe(withChannel);
              // The picture of the cover is decorative: no alt text, hidden from assistive tech.
              const picture = screen.getByTestId('shop-header').querySelector('img[src$="cover.webp"]');
              expect(picture !== null).toBe(withCover);
              if (picture) {
                expect(picture).toHaveAttribute('alt', '');
                expect(picture.closest('[aria-hidden="true"]')).not.toBeNull();
              }
              // The logo keeps its accessible name of ShopLogo.
              expect(screen.getByAltText('Логотип Демо-магазин')).toBeInTheDocument();
            });
          }
        }
      }

      it('the channel link follows the name in the tab order and keeps its test id', () => {
        renderHeader(makeShop({ appearance: { header } }));
        const title = screen.getByTestId('shop-title');
        const link = screen.getByTestId('telegram-channel-link');
        expect(link).toHaveAttribute('href', 'https://t.me/demo_channel');
        expect(title.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      });

      it('a shop without a logo picture gets the letters tile', () => {
        renderHeader(makeShop({ appearance: { header }, logoPath: null }));
        expect(screen.queryByAltText('Логотип Демо-магазин')).not.toBeInTheDocument();
        expect(screen.getByTestId('shop-header-logo')).toHaveTextContent('Д');
      });
    });
  }
});

describe('ShopHeader — classic (the default)', () => {
  it('is the original panel: glass panel with a description in muted text, cover above it', () => {
    renderHeader(makeShop());
    const header = screen.getByTestId('shop-header');
    expect(header).toHaveClass('relative');
    expect(header.querySelector('.glass-panel')).not.toBeNull();
    expect(screen.getByText('Чай, кофе и посуда для дома.')).toHaveClass('text-muted-foreground', 'mt-3');
    // The description is not clamped (the pre-variant markup had no line-clamp on it).
    expect(screen.getByText('Чай, кофе и посуда для дома.').className).not.toMatch(/line-clamp/);
    expect(cover()).toHaveClass('h-40', 'sm:h-52');
  });

  it('without a cover the panel stands alone with the old top padding', () => {
    renderHeader(makeShop({ coverPath: null }));
    expect(cover()).not.toBeInTheDocument();
    expect(screen.getByTestId('shop-header').querySelector('.px-4.pt-5')).not.toBeNull();
  });

  it('default face Benzin: attribute benzin and the font-brand class, as before', () => {
    renderHeader(makeShop());
    const title = screen.getByTestId('shop-title');
    expect(title).toHaveClass('font-brand', 'font-semibold', 'line-clamp-2', 'text-[clamp(1rem,5.12vw,1.6rem)]');
    expect(title).toHaveAttribute('data-title-font', 'benzin');
  });
});

describe('ShopHeader — centered', () => {
  it('has a 120 px ribbon, a 72 px logo over it, centred text without a glass panel; description clamps at 3 lines', () => {
    renderHeader(makeShop({ appearance: { header: 'centered' } }));
    const header = screen.getByTestId('shop-header');
    expect(cover()).toHaveClass('h-30');
    expect(screen.getByTestId('shop-header-logo')).toHaveClass('size-18', 'rounded-(--sf-radius-panel)');
    expect(screen.getByTestId('shop-title')).toHaveClass('text-center');
    expect(screen.getByText('Чай, кофе и посуда для дома.')).toHaveClass('line-clamp-3');
    expect(header.querySelector('.glass-panel')).toBeNull();
    expect(header.querySelector('.-mt-9')).not.toBeNull();
  });

  it('without a cover the ribbon is a card → background gradient of the same height', () => {
    renderHeader(makeShop({ appearance: { header: 'centered' }, coverPath: null }));
    expect(cover()).toHaveClass('h-30');
    expect(cover()?.querySelector('img')).toBeNull();
    expect(cover()?.firstElementChild).toHaveClass('bg-linear-to-b', 'from-card', 'to-background');
  });
});

describe('ShopHeader — banner', () => {
  it('with a cover: a 200 px block, the name on a fade, a 40 px logo, description clamped at 2 lines', () => {
    renderHeader(makeShop({ appearance: { header: 'banner' } }));
    expect(cover()).toHaveClass('h-50');
    // The fade is measured from the bottom edge (90 % → 50 % at 90 px → 0 at 160 px), so about 110 px of the picture stay visible
    // (0039; it was 70 px). The name and the description stand on a plate of the scene colour: they never stand on the picture itself.
    const fade = within(cover()!).getByTestId('shop-title').closest('.bg-linear-to-t');
    expect(fade).not.toBeNull();
    expect(fade).toHaveClass('from-background/90', 'via-background/50', 'to-transparent');
    const plate = within(cover()!).getByTestId('shop-title').closest('.backdrop-blur-sm');
    expect(plate).not.toBeNull();
    expect(plate).toHaveClass('bg-background/55', 'rounded-(--sf-radius-panel)');
    expect(fade).toContainElement(plate as HTMLElement);
    expect(screen.getByTestId('shop-header-logo')).toHaveClass('size-10');
    expect(screen.getByText('Чай, кофе и посуда для дома.')).toHaveClass('line-clamp-2');
    expect(within(cover()!).getByTestId('shop-title')).toBeInTheDocument();
  });

  it('without a cover: a compact row, no cover block, the description under the row', () => {
    renderHeader(makeShop({ appearance: { header: 'banner' }, coverPath: null }));
    expect(cover()).not.toBeInTheDocument();
    const row = screen.getByTestId('shop-header-row');
    expect(within(row).getByTestId('shop-title')).toBeInTheDocument();
    expect(within(row).getByTestId('telegram-channel-link')).toBeInTheDocument();
    expect(within(row).queryByText('Чай, кофе и посуда для дома.')).not.toBeInTheDocument();
    expect(screen.getByText('Чай, кофе и посуда для дома.')).toHaveClass('line-clamp-2');
  });
});

describe('ShopHeader — title font', () => {
  for (const font of TITLE_FONTS) {
    it(`${font}: data-title-font is the chosen id, font-brand only for benzin`, () => {
      for (const header of HEADER_STYLES) {
        const { unmount } = renderHeader(makeShop({ appearance: { header, titleFont: font } }));
        const title = screen.getByTestId('shop-title');
        expect(title).toHaveAttribute('data-title-font', font);
        expect(title.classList.contains('font-brand')).toBe(font === 'benzin');
        expect(title).toHaveClass('line-clamp-2', 'break-words');
        unmount();
      }
    });
  }
});
