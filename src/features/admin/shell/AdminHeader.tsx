import { ArrowSquareOutIcon, CaretLeftIcon, CaretRightIcon, DotsThreeIcon, SignOutIcon, StorefrontIcon } from '@phosphor-icons/react';
import { DropdownMenu } from 'radix-ui';
import { Link, useLocation } from 'react-router';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { AdminShop } from '../api';
import { pageKind, pageTitle, shopBasePath } from './sections';
import { useSignOut } from './use-sign-out';

const MENU_ITEM = 'flex min-h-11 w-full cursor-default items-center gap-3 rounded-md px-3 text-sm outline-none select-none data-[highlighted]:bg-accent';

/** Title of the page; the only `h1` of the screen. */
function Title({ children, className }: { children: string; className?: string }) {
  return (
    <h1 className={cn('min-w-0 truncate font-semibold', className)} title={children}>
      {children}
    </h1>
  );
}

/** Computer: the page name on the left, «Витрина» and «Выйти» on the right; the card of a product gets a «Товары ›» crumb. */
function DesktopHeader({ shop }: { shop: AdminShop }) {
  const { pathname } = useLocation();
  const signOut = useSignOut();
  const title = pageTitle(pathname, shop.slug, shop.name);
  return (
    <header className="flex h-14 items-center justify-between gap-4" data-testid="admin-header">
      <div className="flex min-w-0 items-center gap-2">
        {pageKind(pathname, shop.slug) === 'product' && (
          <Link to={`${shopBasePath(shop.slug)}/products`} className="flex shrink-0 items-center gap-1 rounded-md text-sm text-muted-foreground hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-hidden">
            Товары
            <CaretRightIcon aria-hidden className="size-4" />
          </Link>
        )}
        <Title className="text-2xl">{title}</Title>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <Button asChild variant="outline" size="sm" className="h-9">
          <a href={`/s/${shop.slug}/`} target="_blank" rel="noreferrer">
            Витрина <ArrowSquareOutIcon aria-hidden />
          </a>
        </Button>
        <Button variant="ghost" size="sm" className="h-9" onClick={() => void signOut()}>
          <SignOutIcon aria-hidden /> Выйти
        </Button>
      </div>
    </header>
  );
}

/**
 * Phone and tablet: 56 px, scrolls away with the page. Left: «back» (44×44) — «На главную» on a section, «Товары» on a
 * product card — or, on the hub, the shop's plate; then the title; right: «Витрина» and «⋯» (to «Мои магазины», «Выйти»).
 * The mode chip is not here (it is the first row of the hub).
 */
function MobileHeader({ shop }: { shop: AdminShop }) {
  const { pathname } = useLocation();
  const signOut = useSignOut();
  const base = shopBasePath(shop.slug);
  const kind = pageKind(pathname, shop.slug);
  const title = pageTitle(pathname, shop.slug, shop.name);
  const onHub = pathname.replace(/\/+$/, '') === base;
  const backTo = kind === 'product' ? `${base}/products` : base;
  const backLabel = kind === 'product' ? 'Товары' : 'На главную';

  return (
    <header className="flex h-14 items-center gap-1" data-testid="admin-header">
      {onHub ? (
        <span aria-hidden className="mr-2 flex size-8 shrink-0 items-center justify-center rounded-lg border bg-muted">
          <StorefrontIcon className="size-5" />
        </span>
      ) : (
        <Button asChild variant="ghost" className="-ml-3 size-11 shrink-0 px-0">
          <Link to={backTo} aria-label={backLabel} data-testid="header-back">
            <CaretLeftIcon aria-hidden className="size-6" />
          </Link>
        </Button>
      )}
      <Title className="flex-1 text-lg">{title}</Title>
      <Button asChild variant="ghost" className="size-11 shrink-0 px-0">
        <a href={`/s/${shop.slug}/`} target="_blank" rel="noreferrer" aria-label="Открыть витрину">
          <ArrowSquareOutIcon aria-hidden className="size-6" />
        </a>
      </Button>
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <Button variant="ghost" className="-mr-3 size-11 shrink-0 px-0" aria-label="Меню магазина" data-testid="header-menu">
            <DotsThreeIcon aria-hidden weight="bold" className="size-6" />
          </Button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            align="end"
            sideOffset={4}
            className="z-50 min-w-52 rounded-lg border bg-popover p-1 text-popover-foreground shadow-[0_8px_24px_-8px_rgb(0_0_0/0.5)] data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0"
          >
            <DropdownMenu.Item asChild>
              <Link to="/admin/shops" className={MENU_ITEM}>
                <CaretLeftIcon aria-hidden className="size-5" />
                Мои магазины
              </Link>
            </DropdownMenu.Item>
            <DropdownMenu.Item className={MENU_ITEM} onSelect={() => void signOut()}>
              <SignOutIcon aria-hidden className="size-5" />
              Выйти
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    </header>
  );
}

export function AdminHeader({ shop, isDesktop }: { shop: AdminShop; isDesktop: boolean }) {
  return isDesktop ? <DesktopHeader shop={shop} /> : <MobileHeader shop={shop} />;
}
