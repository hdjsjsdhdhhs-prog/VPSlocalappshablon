import { ArrowSquareOutIcon } from '@phosphor-icons/react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ShopLogo } from '@/features/storefront/components/ShopLogo';
import type { AdminShop } from '../api';
import { storefrontPath } from '../shop-search';
import { ModeChips, NeutralChip } from '../shell/ModeChips';

const ROLE_LABELS: Record<string, string> = { owner: 'Владелец', manager: 'Менеджер' };

/**
 * One shop of «Мои магазины» (design/04 §2): the logo, the name (a link into the admin; the link is 44 px high without moving
 * the text: the padding is taken back by the margin), the storefront address, the state and role chips, and two actions —
 * «Открыть админку» and «Витрина» (a new tab). The actions stay at the bottom, so tiles of a row end on one line.
 */
export function ShopTile({ shop, role }: { shop: Pick<AdminShop, 'slug' | 'name' | 'mode' | 'is_demo' | 'logo_path'>; role: string }) {
  const adminHref = `/admin/shops/${shop.slug}`;
  return (
    <li
      className="flex min-w-0 flex-col gap-4 rounded-xl border bg-card p-4 shadow-[inset_0_1px_0_var(--tile-highlight)] transition-colors duration-150 hover:border-foreground/30 md:p-5"
      data-testid="my-shop"
    >
      <div className="flex items-start gap-3">
        <ShopLogo name={shop.name} path={shop.logo_path} className="size-12 shrink-0 rounded-lg text-lg" />
        <div className="min-w-0 flex-1">
          <Link
            to={adminHref}
            title={shop.name}
            className="-my-2 block rounded-md py-2 text-lg leading-7 font-semibold hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden"
          >
            <span className="line-clamp-2 break-words">{shop.name}</span>
          </Link>
          <p className="mt-1 truncate font-mono text-xs text-muted-foreground" title={storefrontPath(shop.slug)}>
            {storefrontPath(shop.slug)}
          </p>
        </div>
      </div>
      <ModeChips shop={shop}>
        <NeutralChip>{ROLE_LABELS[role] ?? role}</NeutralChip>
      </ModeChips>
      <div className="mt-auto flex gap-2">
        <Button asChild className="h-11 min-w-0 flex-1">
          <Link to={adminHref} aria-label={`Открыть админку: ${shop.name}`}>
            Открыть админку
          </Link>
        </Button>
        <Button asChild variant="outline" className="h-11 shrink-0 px-4">
          <a href={storefrontPath(shop.slug)} target="_blank" rel="noreferrer" aria-label={`Витрина: ${shop.name}`}>
            Витрина <ArrowSquareOutIcon aria-hidden />
          </a>
        </Button>
      </div>
    </li>
  );
}

/** The tile while the list loads: the same blocks and heights as `ShopTile`, so nothing jumps when the real ones arrive. */
export function ShopTileSkeleton() {
  return (
    <div className="flex min-w-0 flex-col gap-4 rounded-xl border bg-card p-4 md:p-5" aria-hidden data-testid="my-shop-skeleton">
      <div className="flex items-start gap-3">
        <Skeleton className="size-12 shrink-0 rounded-lg" />
        <div className="min-w-0 flex-1 space-y-2">
          <Skeleton className="h-5 w-3/5" />
          <Skeleton className="h-3 w-2/5" />
        </div>
      </div>
      <div className="flex gap-2">
        <Skeleton className="h-6 w-28 rounded-full" />
        <Skeleton className="h-6 w-20 rounded-full" />
      </div>
      <div className="flex gap-2">
        <Skeleton className="h-11 flex-1" />
        <Skeleton className="h-11 w-28" />
      </div>
    </div>
  );
}
