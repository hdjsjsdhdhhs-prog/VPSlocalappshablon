import { CaretDownIcon, MapPinIcon, XIcon } from '@phosphor-icons/react';
import { Dialog as DialogPrimitive } from 'radix-ui';
import { useContext, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { DialogClose, DialogDescription, DialogOverlay, DialogTitle } from '@/components/ui/dialog';
import type { PublicWarehouse } from '@/domain/warehouses';
import { cartStore } from '@/features/cart/cart-store';
import { cn } from '@/lib/utils';
import { ShopContext } from '../shop-context';
import { shortWarehouseName } from './short-name';
import { useStorefrontWarehouse } from './warehouse-context';
import { WarehouseRadioGroup } from './WarehouseRadioGroup';

function scrollToTop() {
  const reduced = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
}

/**
 * The button with the chosen warehouse above the search of the home page, and the bottom sheet it opens. Draws NOTHING (null,
 * not an empty box) unless the buyer can switch — two or more active warehouses — so the home page of a shop without the option
 * is unchanged to the byte. A choice in the sheet applies at once and closes it.
 *
 * The sheet is built like the quick-add one: the Radix dialog WITHOUT a portal, so it stays inside `.storefront-scene` and inherits
 * the shop's glass tokens; it sits above the bottom nav (z-50 against z-40) and pads itself by the safe area. Esc, the dimmed
 * background and the cross close it, and the focus goes back to the button.
 */
export function WarehouseSwitcher() {
  const { canSwitch, warehouse, warehouses, select } = useStorefrontWarehouse();
  // Outside a shop (tests, previews) there is no cart to look at: the switcher then works as it always did.
  const shopId = useContext(ShopContext)?.id ?? null;
  const [open, setOpen] = useState(false);
  // The other warehouse the buyer picked while the cart has lines: it is applied only after «Сменить». The target stays after the
  // window is closed (the text must not change while it fades out); `confirming` says whether the window is open.
  const [target, setTarget] = useState<PublicWarehouse | null>(null);
  const [confirming, setConfirming] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const stayRef = useRef<HTMLButtonElement>(null);
  if (!canSwitch || !warehouse) return null;

  const apply = (id: string) => {
    select(id);
    // Another warehouse is another catalog: show it from its beginning.
    scrollToTop();
  };

  return (
    <>
      <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
        <div className="mb-3">
          <DialogPrimitive.Trigger asChild>
            <button
              ref={triggerRef}
              type="button"
              aria-label={`Склад: ${warehouse.name}. Сменить`}
              data-testid="warehouse-switcher"
              className="glass-panel glass-transition glass-press flex h-11 w-full items-center gap-2 rounded-(--sf-radius-pill) px-4 text-sm font-medium hover:border-(--glass-edge-strong) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <MapPinIcon aria-hidden className="size-5 shrink-0 text-primary" />
              <span className="min-w-0 flex-1 truncate text-left">{warehouse.name}</span>
              <CaretDownIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            </button>
          </DialogPrimitive.Trigger>
        </div>
        <DialogOverlay className="duration-300" />
        <DialogPrimitive.Content
          data-testid="warehouse-sheet"
          className={cn(
            'glass-bar glass-sheet fixed inset-x-0 bottom-0 z-50 mx-auto flex w-full max-w-lg flex-col rounded-t-(--sf-radius-panel) border-b-0 outline-none',
            'max-h-[calc(100dvh-var(--safe-top)-1.5rem)]',
            'duration-300 ease-(--ease-glass) data-[state=closed]:animate-out data-[state=closed]:slide-out-to-bottom data-[state=open]:animate-in data-[state=open]:slide-in-from-bottom',
          )}
        >
          <div className="flex items-center justify-between gap-3 p-4 pb-3">
            <DialogTitle className="text-lg font-semibold">Склад</DialogTitle>
            <DialogDescription className="sr-only">Выберите склад, чтобы видеть товары в наличии</DialogDescription>
            <DialogClose asChild>
              <Button variant="ghost" size="icon-lg" className="-mr-1 size-11 shrink-0 rounded-(--sf-radius-pill)" aria-label="Закрыть">
                <XIcon aria-hidden />
              </Button>
            </DialogClose>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[calc(1rem+var(--safe-bottom))]">
            <WarehouseRadioGroup
              warehouses={warehouses}
              value={warehouse.id}
              commitOn="any"
              label="Склад"
              onCommit={(id) => {
                const changed = id !== warehouse.id;
                const other = changed ? warehouses.find((w) => w.id === id) : undefined;
                // Another warehouse with something in the cart: ask first (the cart will be checked against the new warehouse).
                if (other && shopId !== null && cartStore.getLines(shopId).length > 0) {
                  setOpen(false);
                  setTarget(other);
                  setConfirming(true);
                  return;
                }
                select(id);
                setOpen(false);
                // The same choice changes nothing.
                if (changed) scrollToTop();
              }}
            />
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Root>

      <DialogPrimitive.Root open={confirming} onOpenChange={setConfirming}>
        <DialogOverlay className="duration-200" />
        <DialogPrimitive.Content
          data-testid="warehouse-confirm"
          // The safe choice gets the focus; after closing it goes back to the button of the warehouse (the sheet that opened this is gone).
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            stayRef.current?.focus();
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            triggerRef.current?.focus();
          }}
          className={cn(
            'glass-bar glass-sheet fixed top-1/2 left-1/2 z-50 w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-(--sf-radius-panel) p-5 outline-none',
            'duration-200 ease-(--ease-glass) data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95',
          )}
        >
          <DialogTitle className="text-lg font-semibold">Сменить склад?</DialogTitle>
          <DialogDescription className="mt-2 text-sm break-words text-muted-foreground">
            {`Корзина привязана к складу. Проверим наличие на «${shortWarehouseName(target?.name ?? '')}»: чего нет — уберём, чего меньше — уменьшим.`}
          </DialogDescription>
          <div className="mt-5 flex flex-col gap-2">
            <Button
              type="button"
              size="lg"
              className="h-11 w-full rounded-(--sf-radius-pill)"
              onClick={() => {
                if (target) apply(target.id);
                setConfirming(false);
              }}
            >
              Сменить
            </Button>
            <Button ref={stayRef} type="button" variant="outline" size="lg" className="h-11 w-full rounded-(--sf-radius-pill)" onClick={() => setConfirming(false)}>
              Остаться
            </Button>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Root>
    </>
  );
}
