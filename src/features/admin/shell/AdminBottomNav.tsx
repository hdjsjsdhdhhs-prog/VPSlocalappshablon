import { DotsThreeIcon } from '@phosphor-icons/react';
import type { ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router';
import { cn } from '@/lib/utils';
import type { AdminShop } from '../api';
import { MoreSheet } from './MoreSheet';
import { OrdersBadge, OrdersCountText } from './OrdersBadge';
import { activeSection, PRIMARY_SECTIONS, sectionHref } from './sections';
import { useKeyboardOpen } from './use-keyboard-open';
import { useNewOrdersCount } from './use-new-orders-count';

const SLOT = 'flex h-full w-full min-w-0 flex-col items-center justify-center gap-0.5 px-0 text-[11px] font-medium tracking-tight focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring focus-visible:outline-hidden';

function Pill({ active, children }: { active: boolean; children: ReactNode }) {
  return <span className={cn('relative flex h-7 w-14 items-center justify-center rounded-lg transition-colors duration-150', active && 'bg-accent')}>{children}</span>;
}

/**
 * The phone/tablet navigation (< 1024 px): four main sections and «Ещё», five slots of equal width, labels always shown.
 * Fixed to the bottom, opaque, safe-area aware. Hidden while the on-screen keyboard is up.
 */
export function AdminBottomNav({ shop }: { shop: AdminShop }) {
  const { pathname } = useLocation();
  const newOrders = useNewOrdersCount(shop.id);
  const keyboardOpen = useKeyboardOpen();
  const current = activeSection(pathname, shop.slug);
  const moreActive = !!current && !current.primary;

  if (keyboardOpen) return null;

  return (
    <nav
      aria-label="Разделы магазина"
      data-testid="admin-bottom-nav"
      className="fixed inset-x-0 bottom-0 z-40 border-t bg-card pb-[env(safe-area-inset-bottom)]"
    >
      <ul className="mx-auto grid h-[var(--admin-bottomnav-h)] max-w-2xl grid-cols-5">
        {PRIMARY_SECTIONS.map((section) => {
          const Icon = section.icon;
          const count = section.key === 'orders' ? newOrders : undefined;
          return (
            <li key={section.key} className="min-w-0">
              <NavLink
                to={sectionHref(shop.slug, section)}
                end={section.to === ''}
                className={({ isActive }) => cn(SLOT, isActive ? 'text-foreground' : 'text-muted-foreground')}
              >
                {({ isActive }) => (
                  <>
                    <Pill active={isActive}>
                      <Icon aria-hidden weight={isActive ? 'fill' : 'regular'} className="size-6" />
                      <OrdersBadge count={count} className="absolute -top-1 right-0 h-[18px] min-w-[18px] px-1" />
                    </Pill>
                    {/* The spoken count sits inside the label: the label stays the last child of the link (the harness measures it). */}
                    <span className="max-w-full truncate">
                      {section.label}
                      <OrdersCountText count={count} />
                    </span>
                  </>
                )}
              </NavLink>
            </li>
          );
        })}
        <li className="min-w-0">
          <MoreSheet
            shop={shop}
            trigger={
              <button type="button" aria-current={moreActive ? 'true' : undefined} data-active={moreActive} className={cn(SLOT, moreActive ? 'text-foreground' : 'text-muted-foreground')}>
                <Pill active={moreActive}>
                  <DotsThreeIcon aria-hidden weight={moreActive ? 'fill' : 'regular'} className="size-6" />
                </Pill>
                <span className="max-w-full truncate">Ещё</span>
              </button>
            }
          />
        </li>
      </ul>
    </nav>
  );
}
