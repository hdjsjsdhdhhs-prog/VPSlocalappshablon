import { ArrowSquareOutIcon, CaretLeftIcon, CaretRightIcon, SignOutIcon } from '@phosphor-icons/react';
import type { ReactElement } from 'react';
import { Link, NavLink, useLocation } from 'react-router';
import { Sheet, SheetClose, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import type { AdminShop } from '../api';
import { StatusText } from '../hub/StatusChip';
import { useSectionStatuses } from '../hub/use-hub-data';
import { activeSection, SECONDARY_SECTIONS, sectionHref, type AdminSectionKey } from './sections';
import { useSignOut } from './use-sign-out';

const FOCUS = 'focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-hidden';
const ACTION_ROW = cn('flex min-h-12 w-full items-center gap-3 rounded-md px-3 text-base text-muted-foreground hover:bg-accent/60 hover:text-foreground', FOCUS);

/**
 * The rows of the sections without a slot of their own, each with its status (the one the hub tile shows). The queries
 * start only when the sheet is open: this lives inside the sheet's content, which is not mounted while it is closed.
 */
function SecondaryRows({ shop, currentKey }: { shop: AdminShop; currentKey: AdminSectionKey | undefined }) {
  const statuses = useSectionStatuses(shop);
  return (
    <ul className="px-2">
      {SECONDARY_SECTIONS.map((section) => {
        const Icon = section.icon;
        return (
          <li key={section.key}>
            <SheetClose asChild>
              <NavLink
                to={sectionHref(shop.slug, section)}
                // A string, not a function: inside `asChild` Radix's Slot would glue a function into the class text.
                className={cn('flex min-h-[60px] items-center gap-3 rounded-lg px-2 py-2 hover:bg-accent/60', currentKey === section.key && 'bg-accent', FOCUS)}
              >
                <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-lg border bg-muted">
                  <Icon className="size-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-base font-medium">{section.label}</span>
                  <StatusText state={statuses[section.key as keyof typeof statuses]} />
                </span>
                <CaretRightIcon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
              </NavLink>
            </SheetClose>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * The sheet of the bottom bar's «Ещё»: the sections that have no slot of their own (a row ≥ 60 px: icon plate, name, its
 * status, an arrow), then «Мои магазины», «Витрина», «Выйти». `trigger` is the «Ещё» button itself, so the focus goes
 * back to it when the sheet closes.
 */
export function MoreSheet({ shop, trigger }: { shop: AdminShop; trigger: ReactElement }) {
  const signOut = useSignOut();
  const { pathname } = useLocation();
  const current = activeSection(pathname, shop.slug);
  return (
    <Sheet>
      <SheetTrigger asChild>{trigger}</SheetTrigger>
      <SheetContent data-testid="more-sheet">
        <SheetHeader>
          <SheetTitle>Разделы</SheetTitle>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto pb-2">
          <SecondaryRows shop={shop} currentKey={current?.key} />
          <div className="mx-4 mt-2 border-t pt-2">
            <SheetClose asChild>
              <Link to="/admin/shops" className={ACTION_ROW}>
                <CaretLeftIcon aria-hidden className="size-5 shrink-0" />
                Мои магазины
              </Link>
            </SheetClose>
            <SheetClose asChild>
              <a href={`/s/${shop.slug}/`} target="_blank" rel="noreferrer" className={ACTION_ROW}>
                <ArrowSquareOutIcon aria-hidden className="size-5 shrink-0" />
                Витрина
              </a>
            </SheetClose>
            <button type="button" onClick={() => void signOut()} className={ACTION_ROW}>
              <SignOutIcon aria-hidden className="size-5 shrink-0" />
              Выйти
            </button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
