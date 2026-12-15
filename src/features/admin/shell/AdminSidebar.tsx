import { CaretLeftIcon, SidebarSimpleIcon } from '@phosphor-icons/react';
import { useState, type ReactElement } from 'react';
import { Link, NavLink, useLocation } from 'react-router';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import type { AdminShop } from '../api';
import { ModeChips } from './ModeChips';
import { OrdersBadge, OrdersCountText } from './OrdersBadge';
import { activeSection, ADMIN_SECTIONS, ordersLabel, sectionHref } from './sections';
import { useNewOrdersCount } from './use-new-orders-count';

export const SIDEBAR_COLLAPSED_KEY = 'admin-sidebar-collapsed';

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === '1';
  } catch {
    return false;
  }
}

/** Folded state of the sidebar, remembered in `localStorage` between visits. */
function useSidebarCollapsed(): [boolean, (next: boolean) => void] {
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const set = (next: boolean) => {
    setCollapsed(next);
    try {
      localStorage.setItem(SIDEBAR_COLLAPSED_KEY, next ? '1' : '0');
    } catch {
      /* private mode: the state just does not outlive the page */
    }
  };
  return [collapsed, set];
}

const FOCUS = 'focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-hidden';

/** A control of the folded sidebar gets its name as a tooltip (and keeps it as `aria-label`). */
function WithTooltip({ show, label, children }: { show: boolean; label: string; children: ReactElement }) {
  if (!show) return children;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  );
}

/**
 * The sidebar of the shop admin on a computer (≥ 1024 px): the way back to «Мои магазины», the shop and its mode, all
 * ten sections, and the fold button. Sticky, as tall as the window, scrolls on its own when the window is short.
 */
export function AdminSidebar({ shop }: { shop: AdminShop }) {
  const [collapsed, setCollapsed] = useSidebarCollapsed();
  const newOrders = useNewOrdersCount(shop.id);
  const { pathname } = useLocation();
  const current = activeSection(pathname, shop.slug);

  return (
    <TooltipProvider>
      <aside
        aria-label="Меню магазина"
        data-testid="admin-sidebar"
        data-collapsed={collapsed}
        className={cn(
          'sticky top-0 flex h-dvh shrink-0 self-start flex-col border-r bg-background transition-[width] duration-150 ease-out',
          collapsed ? 'w-[var(--admin-sidebar-w-collapsed)]' : 'w-[var(--admin-sidebar-w)]',
        )}
      >
        <div className={cn('shrink-0 space-y-3 px-3 pt-4 pb-3', collapsed && 'flex flex-col items-center')}>
          <WithTooltip show={collapsed} label="Мои магазины">
            <Link
              to="/admin/shops"
              aria-label={collapsed ? 'Мои магазины' : undefined}
              className={cn(
                'flex h-10 items-center gap-2 rounded-md text-sm font-medium text-muted-foreground hover:bg-accent/60 hover:text-foreground',
                collapsed ? 'w-10 justify-center' : 'px-2',
                FOCUS,
              )}
            >
              <CaretLeftIcon aria-hidden className="size-5 shrink-0" />
              {!collapsed && 'Мои магазины'}
            </Link>
          </WithTooltip>
          {!collapsed && (
            <div className="min-w-0 space-y-2 px-2">
              <p className="truncate text-base font-semibold" title={shop.name} data-testid="sidebar-shop-name">
                {shop.name}
              </p>
              <ModeChips shop={shop} />
            </div>
          )}
        </div>

        <nav aria-label="Разделы магазина" className="min-h-0 flex-1 overflow-y-auto border-t px-3 py-3">
          <ul className="space-y-1">
            {ADMIN_SECTIONS.map((section) => {
              const Icon = section.icon;
              const count = section.key === 'orders' ? newOrders : undefined;
              const name = ordersLabel(section.label, count);
              const isActive = current?.key === section.key;
              return (
                <li key={section.key}>
                  <WithTooltip show={collapsed} label={name}>
                    <NavLink
                      to={sectionHref(shop.slug, section)}
                      end={section.to === ''}
                      aria-label={collapsed ? name : undefined}
                      // A string, not a function: inside the tooltip's `asChild` Radix's Slot would glue a function into the class text.
                      className={cn(
                        'relative flex h-10 items-center gap-3 rounded-md px-3 text-sm font-medium',
                        collapsed && 'justify-center px-0',
                        isActive
                          ? "bg-accent text-foreground before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:rounded-full before:bg-primary before:content-['']"
                          : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground active:bg-accent',
                        FOCUS,
                      )}
                    >
                      <Icon aria-hidden weight={isActive ? 'fill' : 'regular'} className="size-5 shrink-0" />
                      {!collapsed && <span className="min-w-0 flex-1 truncate">{section.label}</span>}
                      <OrdersBadge count={count} className={collapsed ? 'absolute top-0.5 right-1 h-4 min-w-4 px-1' : undefined} />
                      {!collapsed && <OrdersCountText count={count} />}
                    </NavLink>
                  </WithTooltip>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className={cn('shrink-0 border-t p-3', collapsed && 'flex justify-center')}>
          <WithTooltip show={collapsed} label="Развернуть">
            <button
              type="button"
              aria-expanded={!collapsed}
              aria-label={collapsed ? 'Развернуть' : undefined}
              onClick={() => setCollapsed(!collapsed)}
              className={cn(
                'flex h-10 items-center gap-3 rounded-md text-sm font-medium text-muted-foreground hover:bg-accent/60 hover:text-foreground',
                collapsed ? 'w-10 justify-center' : 'w-full px-3',
                FOCUS,
              )}
              data-testid="sidebar-toggle"
            >
              <SidebarSimpleIcon aria-hidden className="size-5 shrink-0" />
              {!collapsed && 'Свернуть'}
            </button>
          </WithTooltip>
        </div>
      </aside>
    </TooltipProvider>
  );
}
