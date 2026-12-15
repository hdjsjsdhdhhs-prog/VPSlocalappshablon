import {
  ClockIcon,
  CreditCardIcon,
  MagnifyingGlassIcon,
  MapPinIcon,
  PackageIcon,
  PhoneIcon,
  TelegramLogoIcon,
  TruckIcon,
} from '@phosphor-icons/react';
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { EmptyState, ErrorState, StaleDataNotice } from '@/components/state-views';
import { Button } from '@/components/ui/button';
import { CatalogGrid, CatalogSkeleton } from '../components/CatalogGrid';
import { CategoryPicker, CategoryPickerSkeleton } from '../components/CategoryPicker';
import type { ProductDetail } from '../api';
import { QuickAddSheet } from '../components/QuickAddSheet';
import { SearchBox } from '../components/SearchBox';
import { ShopHeader } from '../components/ShopHeader';
import { useCategories, useProducts } from '../hooks';
import { useShop } from '../shop-context';
import { emptyAtWarehouseText } from '../warehouses/empty-text';
import { useStorefrontWarehouse } from '../warehouses/warehouse-context';
import { WarehouseSwitcher } from '../warehouses/WarehouseSwitcher';

function InfoRow({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  if (!value) return null;
  return (
    // A group of a definition list: `dt` and `dd` are the direct children of this `div`, which is a direct child of the `dl`. The grid
    // keeps the old picture: the icon column, then the label over the value (the icon spans both rows, as the old flex row did).
    <div className="grid grid-cols-[auto_1fr] gap-x-3">
      <span aria-hidden className="row-span-2 mt-0.5 text-primary [&_svg]:size-5">
        {icon}
      </span>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm">{value}</dd>
    </div>
  );
}

/**
 * Shop home = category picker + product list. The selected category and the search query live in the
 * URL (`?category=<slug>&q=<text>`, replace-navigation) so they survive opening a product and going back,
 * and old `/catalog?category=…` deep links keep working through a redirect.
 */
export function HomePage() {
  const shop = useShop();
  const { warehouse, canSwitch } = useStorefrontWarehouse();
  const [params, setParams] = useSearchParams();
  const categorySlug = params.get('category');
  const search = params.get('q') ?? '';
  const showCategories = shop.settings.showCategories;
  const categories = useCategories(shop.id);
  const info = shop.info;
  // The channel link lives in the header, so it alone does not make the "О магазине" block appear.
  const hasInfo =
    shop.settings.showInfo && [info.address, info.hours, info.delivery, info.payment, info.phone, info.telegram].some(Boolean);

  // An unknown/archived slug in the URL falls back to "all products".
  const category = useMemo(
    () => (showCategories ? (categories.data?.find((c) => c.slug === categorySlug) ?? null) : null),
    [showCategories, categories.data, categorySlug],
  );
  // While categories load, a category filter from the URL cannot be resolved yet.
  const waitingForCategory = showCategories && !!categorySlug && categories.isPending;
  const products = useProducts(shop.id, { categoryId: category?.id ?? null, search });
  const items = products.data?.pages.flatMap((p) => p.items) ?? [];

  const update = useCallback(
    (next: { category?: string | null; q?: string }) => {
      setParams(
        (prev) => {
          const p = new URLSearchParams(prev);
          if (next.category !== undefined) {
            if (next.category) p.set('category', next.category);
            else p.delete('category');
          }
          if (next.q !== undefined) {
            if (next.q) p.set('q', next.q);
            else p.delete('q');
          }
          return p;
        },
        { replace: true, preventScrollReset: true },
      );
    },
    [setParams],
  );
  const onSearch = useCallback((q: string) => update({ q }), [update]);

  // Quick flavor picker over the catalog. `seq` remounts it on every open, so a previous choice never leaks;
  // the product stays set after closing so the sheet can play its exit animation.
  const [quickAdd, setQuickAdd] = useState<{ product: ProductDetail; seq: number } | null>(null);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const openQuickAdd = useCallback((product: ProductDetail) => {
    setQuickAdd((prev) => ({ product, seq: (prev?.seq ?? 0) + 1 }));
    setQuickAddOpen(true);
  }, [setQuickAdd, setQuickAddOpen]);

  const listTitle = category?.name ?? 'Все товары';

  return (
    <main className="space-y-6 pb-6">
      <ShopHeader shop={shop} />

      {/* Search and category tiles form one filter block: the same 12 px rhythm as the gap between tiles
          (no visible "Категории" heading — the tile list is labelled for assistive tech instead). */}
      <div className="space-y-3">
        <div className="px-4">
          <WarehouseSwitcher />
          <SearchBox value={search} onChange={onSearch} />
        </div>

        {showCategories &&
          (categories.isPending ? (
            <CategoryPickerSkeleton style={shop.appearance.categories} />
          ) : categories.isError && !categories.data ? (
            <ErrorState onRetry={() => void categories.refetch()} />
          ) : (
            <CategoryPicker
              style={shop.appearance.categories}
              categories={categories.data}
              selected={category?.slug ?? null}
              onSelect={(slug) => update({ category: slug })}
            />
          ))}
      </div>

      <section aria-labelledby="products-title" aria-busy={products.isFetching} className="space-y-3">
        <div className="flex min-h-10 items-center justify-between gap-3 px-4">
          <h2 id="products-title" className="flex min-w-0 items-center gap-2.5 text-xl font-semibold tracking-tight" data-testid="products-title">
            <span aria-hidden className="h-5 w-1 shrink-0 rounded-(--sf-radius-pill) bg-primary shadow-[0_0_10px_var(--glass-accent-glow)]" />
            <span className="truncate">{listTitle}</span>
          </h2>
          {category && (
            <button
              type="button"
              className="glass-panel glass-transition glass-press inline-flex h-10 shrink-0 items-center rounded-(--sf-radius-pill) px-4 text-sm font-medium text-primary hover:border-(--glass-accent-edge)"
              onClick={() => update({ category: null })}
            >
              Все товары
            </button>
          )}
        </div>

        {products.isError && products.data && <StaleDataNotice onRetry={() => void products.refetch()} />}

        {products.isPending || waitingForCategory ? (
          <CatalogSkeleton style={shop.appearance.catalog} />
        ) : products.isError && !products.data ? (
          <ErrorState onRetry={() => void products.refetch()} />
        ) : items.length === 0 ? (
          search ? (
            <EmptyState
              icon={<MagnifyingGlassIcon />}
              title={`Ничего не найдено по запросу «${search}»`}
              description={category ? `В категории «${category.name}» нет подходящих товаров в наличии.` : 'Попробуйте изменить запрос.'}
              action={
                <Button variant="outline" onClick={() => update({ q: '' })}>
                  Сбросить поиск
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={<PackageIcon />}
              title={category ? `В категории «${category.name}» сейчас нет товаров в наличии` : 'Сейчас нет товаров в наличии'}
              description={
                warehouse && canSwitch
                  ? emptyAtWarehouseText(warehouse.name, !!category)
                  : category
                    ? 'Загляните позже или выберите другую категорию.'
                    : 'Загляните позже.'
              }
              action={
                category && (
                  <Button variant="outline" onClick={() => update({ category: null })}>
                    Показать все товары
                  </Button>
                )
              }
            />
          )
        ) : (
          <>
            <CatalogGrid style={shop.appearance.catalog} items={items} slug={shop.slug} currency={shop.currency} onAddToCart={openQuickAdd} />
            {products.hasNextPage && (
              <div className="px-4">
                <Button
                  variant="outline"
                  className="w-full"
                  disabled={products.isFetchingNextPage}
                  onClick={() => void products.fetchNextPage()}
                >
                  {products.isFetchingNextPage ? 'Загрузка…' : 'Показать ещё'}
                </Button>
              </div>
            )}
          </>
        )}
      </section>

      {hasInfo && (
        <section aria-labelledby="info-title" className="glass-panel mx-4 space-y-3 rounded-(--sf-radius-panel) p-4">
          <h2 id="info-title" className="font-semibold">
            О магазине
          </h2>
          <dl className="space-y-3">
            <InfoRow icon={<MapPinIcon />} label="Адрес" value={info.address} />
            <InfoRow icon={<ClockIcon />} label="Часы работы" value={info.hours} />
            <InfoRow icon={<TruckIcon />} label="Получение" value={info.delivery} />
            <InfoRow icon={<CreditCardIcon />} label="Оплата" value={info.payment} />
            <InfoRow icon={<PhoneIcon />} label="Телефон" value={info.phone} />
            <InfoRow icon={<TelegramLogoIcon />} label="Telegram" value={info.telegram} />
          </dl>
        </section>
      )}

      {/* shop.ageRestriction stays in the data (and is required for publishing / hand-over); the storefront
          does not show an age notice or an age gate. */}
      {quickAdd && (
        <QuickAddSheet key={quickAdd.seq} product={quickAdd.product} open={quickAddOpen} onOpenChange={setQuickAddOpen} />
      )}
    </main>
  );
}
