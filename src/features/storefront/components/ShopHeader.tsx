import type { TitleFont } from '@/domain/appearance';
import { publicImageUrl } from '@/lib/supabase';
import { cn } from '@/lib/utils';
import type { Shop } from '../api';
import { ShopLogo } from './ShopLogo';
import { TelegramChannelButton } from './TelegramChannelButton';

/**
 * Shop header of the storefront home page in one of three variants (settings.appearance.header): `classic` (the original
 * panel over an optional cover), `centered` (cover ribbon, logo overlapping it, text centred on the scene) and `banner`
 * (a 200 px cover with the name on a fade, or a compact row without a cover). All corners follow the --radius tokens
 * (--sf-radius-*), all colours are theme tokens. The shop name is a single h1 in the chosen face (appearance.titleFont).
 */

/**
 * The shop name. Benzin is a wide display face (~0.67 em per letter): the size follows the viewport so that a one-word name still
 * fits the column on a 320 px phone, and is capped on wide screens. Every bound is 80 % of the previous clamp(1.25rem, 6.4vw, 2rem).
 * The other faces keep this clamp and multiply it by their own --title-scale (index.css, [data-title-font]).
 */
function ShopTitle({ name, font, className }: { name: string; font: TitleFont; className?: string }) {
  return (
    <h1
      data-testid="shop-title"
      data-title-font={font}
      className={cn(
        font === 'benzin' && 'font-brand',
        'line-clamp-2 max-w-full text-[clamp(1rem,5.12vw,1.6rem)] leading-[1.1] font-semibold text-balance break-words',
        className,
      )}
    >
      {name}
    </h1>
  );
}

function Description({ text, className }: { text: string; className?: string }) {
  if (!text) return null;
  return <p className={cn('text-sm leading-relaxed text-pretty break-words', className)}>{text}</p>;
}

type HeaderProps = { shop: Shop; cover: string | null };

function ClassicHeader({ shop, cover }: HeaderProps) {
  const info = shop.info;
  return (
    <header className="relative" data-testid="shop-header" data-header="classic">
      {cover && (
        <div aria-hidden className="relative h-40 overflow-hidden sm:h-52" data-testid="shop-header-cover">
          <img src={cover} alt="" className="size-full object-cover" />
          {/* The cover melts into the scene so the brand panel can sit on it. */}
          <div className="absolute inset-0 bg-linear-to-b from-transparent from-35% to-background" />
        </div>
      )}
      {/* Brand panel: real glass over the cover (or over the scene light when there is no cover). */}
      <div className={cover ? 'relative -mt-16 px-4' : 'px-4 pt-5'}>
        <div className="glass-panel rounded-(--sf-radius-panel) p-4">
          <div className="flex items-center gap-3.5 sm:gap-4">
            <ShopLogo
              name={shop.name}
              path={shop.logoPath}
              data-testid="shop-header-logo"
              className="size-16 shrink-0 rounded-(--sf-radius-panel) shadow-(--glass-shadow) ring-1 ring-(--glass-edge-strong) max-[359px]:size-14 sm:size-20"
            />
            {/* Title + channel link stack next to the logo; without a link the title stays centred on it. */}
            <div className="flex min-w-0 flex-1 flex-col items-start gap-2">
              <ShopTitle name={shop.name} font={shop.appearance.titleFont} />
              <TelegramChannelButton url={info.telegramChannelUrl} label={info.telegramChannelLabel} />
            </div>
          </div>
          {shop.description && <Description text={shop.description} className="mt-3 text-muted-foreground" />}
        </div>
      </div>
    </header>
  );
}

/** Cover ribbon of the centered header: the cover fading into the scene, or a card → background gradient without a cover. */
function Ribbon({ cover }: { cover: string | null }) {
  return (
    <div aria-hidden className="relative h-30 overflow-hidden" data-testid="shop-header-cover">
      {cover ? (
        <>
          <img src={cover} alt="" className="size-full object-cover" />
          <div className="absolute inset-0 bg-linear-to-b from-transparent from-35% to-background" />
        </>
      ) : (
        <div className="absolute inset-0 bg-linear-to-b from-card to-background" />
      )}
    </div>
  );
}

function CenteredHeader({ shop, cover }: HeaderProps) {
  const info = shop.info;
  return (
    <header className="relative" data-testid="shop-header" data-header="centered">
      <Ribbon cover={cover} />
      {/* The 72 px logo sits half over the ribbon (-36 px); the text stands straight on the scene, no panel. */}
      <div className="relative -mt-9 flex flex-col items-center gap-2 px-4 text-center">
        <ShopLogo
          name={shop.name}
          path={shop.logoPath}
          data-testid="shop-header-logo"
          className="size-18 shrink-0 rounded-(--sf-radius-panel) shadow-(--glass-shadow) ring-1 ring-(--glass-edge-strong)"
        />
        <ShopTitle name={shop.name} font={shop.appearance.titleFont} className="text-center" />
        <Description text={shop.description} className="line-clamp-3 max-w-prose text-muted-foreground" />
        <TelegramChannelButton url={info.telegramChannelUrl} label={info.telegramChannelLabel} />
      </div>
    </header>
  );
}

function BannerLogo({ shop }: { shop: Shop }) {
  return <ShopLogo name={shop.name} path={shop.logoPath} data-testid="shop-header-logo" className="size-10 shrink-0" />;
}

function BannerHeader({ shop, cover }: HeaderProps) {
  const info = shop.info;
  const font = shop.appearance.titleFont;
  const channel = <TelegramChannelButton url={info.telegramChannelUrl} label={info.telegramChannelLabel} />;

  if (cover) {
    return (
      <header className="relative" data-testid="shop-header" data-header="banner">
        <div className="relative h-50 overflow-hidden" data-testid="shop-header-cover">
          <img src={cover} alt="" aria-hidden className="absolute inset-0 size-full object-cover" />
          {/* The fade is counted from the bottom edge in px (90 % of the scene colour at the edge, 50 % 90 px up, none 160 px up), so the same
              ~110 px of the picture stay visible whatever the height of the text. The text itself sits on a plate of the scene colour (55 %,
              blurred): the name stands on the theme colour, not on the picture, so a white cover under the dark theme and a black one under
              the light theme stay readable (measured on the screenshot pixels by `pnpm ui:shots`, scripts/ui-shots/banner-checks.ts). */}
          <div className="absolute inset-x-0 bottom-0 bg-linear-to-t from-background/90 via-background/50 via-[90px] to-transparent to-[160px] px-4 pt-20 pb-4">
            <div className="flex flex-col gap-2 rounded-(--sf-radius-panel) bg-background/55 p-3 backdrop-blur-sm">
              <div className="flex items-center gap-3">
                <BannerLogo shop={shop} />
                {/* Phone: the channel link goes under the name; from 640 px it stands in the row at the right. */}
                <div className="flex min-w-0 flex-1 flex-col items-start gap-1.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                  <ShopTitle name={shop.name} font={font} />
                  {channel}
                </div>
              </div>
              <Description text={shop.description} className="line-clamp-2 text-foreground/80" />
            </div>
          </div>
        </div>
      </header>
    );
  }

  // No cover: one compact glass row (logo, name, channel link at the right), the description under it.
  return (
    <header className="space-y-2 px-4 pt-5" data-testid="shop-header" data-header="banner">
      <div className="glass-panel flex items-center gap-3 rounded-(--sf-radius-panel) px-3 py-2" data-testid="shop-header-row">
        <BannerLogo shop={shop} />
        <div className="min-w-0 flex-1">
          <ShopTitle name={shop.name} font={font} />
        </div>
        <div className="shrink-0">{channel}</div>
      </div>
      <Description text={shop.description} className="line-clamp-2 px-1 text-muted-foreground" />
    </header>
  );
}

export function ShopHeader({ shop }: { shop: Shop }) {
  const cover = publicImageUrl(shop.coverPath);
  switch (shop.appearance.header) {
    case 'centered':
      return <CenteredHeader shop={shop} cover={cover} />;
    case 'banner':
      return <BannerHeader shop={shop} cover={cover} />;
    default:
      return <ClassicHeader shop={shop} cover={cover} />;
  }
}
