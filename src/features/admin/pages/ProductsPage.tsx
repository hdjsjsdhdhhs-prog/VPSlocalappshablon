import { PlusIcon } from '@phosphor-icons/react';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useMemo, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { EmptyState, ErrorState, PageSpinner } from '@/components/state-views';
import { Button } from '@/components/ui/button';
import { queryKeys } from '@/domain/query-keys';
import { useAdminShop } from '../admin-context';
import { fetchAdminCategories, fetchAdminProducts, type AdminProduct } from '../api';
import { ProductRow, ProductsListHeader } from '../products/ProductRow';
import { ProductsToolbar, type CategoryChip, type WarehouseControl } from '../products/ProductsToolbar';
import { useWarehouseStock } from '../components/warehouse-stock/use-warehouse-stock';
import {
  ALL_WAREHOUSES,
  categoryCounts,
  describeBreakdown,
  describeEmptyView,
  groupByCategory,
  isDefaultView,
  parseProductsView,
  productsViewToParams,
  resetView,
  selectProducts,
  warehouseBreakdown,
  withWarehouseStock,
  type ProductsView,
} from '../products-view';

/** The address parameters the list owns; any other one is left alone when the list writes its own. */
const OWN_PARAMS = new Set(['q', 'category', 'warehouse', 'status', 'stock', 'sort']);

/**
 * «Товары»: the view (search, category, warehouse, status, stock, sort) lives in the address and is read and written by
 * products-view.ts; the page only draws it. A change replaces the history entry, so typing does not fill the history.
 * A shop with the option «Несколько складов» also gets the field «Склад»: the list then shows the stock of that warehouse (the
 * products are copies whose variants hold it, see withWarehouseStock) or, for «Все склады», the total and the line «по складам: …».
 */
export function ProductsPage() {
  const shop = useAdminShop();
  const products = useQuery({ queryKey: queryKeys.adminProducts(shop.id), queryFn: () => fetchAdminProducts(shop.id) });
  const categories = useQuery({ queryKey: queryKeys.adminCategories(shop.id), queryFn: () => fetchAdminCategories(shop.id) });
  // Only while the option is on: the same pair of requests (and cache) as the editor and the form of a product.
  const warehouses = useWarehouseStock(shop.id, shop.multi_warehouse === true);
  const [params, setParams] = useSearchParams();
  // A card opened from here gets this address (in the `state` of the link) and brings the owner back to this very view.
  const { search: listSearch } = useLocation();

  // A failed list of categories does not break the products: the page works as if the shop had none.
  const cats = useMemo(() => categories.data ?? [], [categories.data]);
  const all = useMemo(() => products.data ?? [], [products.data]);
  const warehouseList = warehouses.status === 'ready' ? warehouses.warehouses : undefined;
  const byVariant = warehouses.status === 'ready' ? warehouses.byVariant : undefined;
  const view = useMemo(() => parseProductsView(params, cats, warehouseList), [params, cats, warehouseList]);

  // The box keeps what was typed (with its spaces); the address keeps it trimmed. The box follows the address only when
  // the address changes to something else (a link, a reset), never while the user types.
  const [text, setText] = useState(view.query);
  const [seenQuery, setSeenQuery] = useState(view.query);
  if (view.query !== seenQuery) {
    setSeenQuery(view.query);
    setText(view.query);
  }

  // While the warehouses are not known yet (loading, or failed) a `warehouse` of the address cannot be judged: it is kept as it
  // is, even when another filter changes. With the option off it is not kept (it means nothing there).
  const keepRawWarehouse = warehouses.status === 'loading' || warehouses.status === 'error';

  const change = useCallback(
    (patch: Partial<ProductsView>) => {
      setParams(
        (prev) => {
          const raw = prev.get('warehouse');
          const kept = keepRawWarehouse && raw ? { warehouse: raw } : {};
          const next = productsViewToParams({ ...parseProductsView(prev, cats, warehouseList), ...kept, ...patch });
          for (const [key, value] of prev) if (!OWN_PARAMS.has(key)) next.append(key, value);
          return next;
        },
        { replace: true },
      );
    },
    [cats, keepRawWarehouse, setParams, warehouseList],
  );

  // A chosen warehouse: the products are copies whose variants hold the stock of that warehouse, so «Нет в наличии», the filter, the
  // sort «Мало на складе» and the counters below all follow it. «Все склады» (and anything not known yet): the products as they are.
  const shown = useMemo(
    () => (byVariant && view.warehouse !== ALL_WAREHOUSES ? withWarehouseStock(all, byVariant, view.warehouse) : all),
    [all, byVariant, view.warehouse],
  );
  const rows = useMemo(() => selectProducts(shown, cats, view), [shown, cats, view]);
  const counts = useMemo(() => categoryCounts(shown, cats, view), [shown, cats, view]);
  // Everything of the chosen status: the «M» of «Показано N из M».
  const inStatus = useMemo(() => categoryCounts(shown, cats, { status: view.status }).all, [shown, cats, view.status]);
  const names = useMemo(() => new Map(cats.map((c) => [c.id, c.name])), [cats]);

  if (products.isPending || categories.isPending) return <PageSpinner />;
  if (products.isError) return <ErrorState onRetry={() => void products.refetch()} />;

  // The chips: the categories that are not archived; a chosen one that has been archived keeps its chip.
  const chips: CategoryChip[] = cats
    .filter((c) => !c.archived_at || c.id === view.category)
    .map((c) => ({ id: c.id, name: c.name, count: counts.byCategory[c.id] ?? 0 }));

  const onReset = () => {
    setText('');
    change(resetView());
  };
  const shownText = rows.length === inStatus ? '' : `Показано ${rows.length} из ${inStatus}`;
  const empty = describeEmptyView(view, all.length);

  const warehouseControl: WarehouseControl | undefined =
    warehouses.status === 'off'
      ? undefined
      : warehouses.status === 'ready'
        ? { status: 'ready', options: warehouses.warehouses }
        : warehouses.status === 'error'
          ? { status: 'error', onRetry: warehouses.retry }
          : { status: 'loading' };
  // «Все склады» only: under a chosen warehouse the number in the column already is that warehouse's.
  const breakdownOf = (p: AdminProduct) =>
    warehouses.status === 'ready' && view.warehouse === ALL_WAREHOUSES ? describeBreakdown(warehouseBreakdown(p, warehouses.warehouses, warehouses.byVariant).items) : undefined;

  const renderRows = (list: AdminProduct[]) => (
    <ul className="space-y-2">
      {list.map((p) => (
        <ProductRow key={p.id} product={p} categoryName={names.get(p.category_id)} currency={shop.currency} listSearch={listSearch} breakdown={breakdownOf(p)} />
      ))}
    </ul>
  );

  return (
    <div className="space-y-4">
      <ProductsToolbar
        view={view}
        text={text}
        onText={(t) => {
          setText(t);
          change({ query: t });
        }}
        onChange={change}
        allCount={counts.all}
        chips={chips}
        canReset={!isDefaultView(view)}
        onReset={onReset}
        shownText={shownText}
        warehouses={warehouseControl}
      />

      {rows.length === 0 ? (
        <div data-testid="products-empty">
          <EmptyState
            title={empty.title}
            description={all.length === 0 ? 'Создайте первый товар' : undefined}
            action={
              all.length === 0 ? (
                <Button asChild className="max-lg:h-11">
                  <Link to="new">
                    <PlusIcon aria-hidden /> Новый товар
                  </Link>
                </Button>
              ) : empty.resettable ? (
                <Button type="button" variant="outline" className="max-lg:h-11" onClick={onReset}>
                  Сбросить
                </Button>
              ) : (
                <Button type="button" variant="outline" className="max-lg:h-11" onClick={() => change({ status: 'archived' })}>
                  Показать архив
                </Button>
              )
            }
          />
        </div>
      ) : (
        <div className="space-y-3">
          <ProductsListHeader />
          {view.sort === 'category' ? (
            <div className="space-y-5">
              {groupByCategory(rows, cats).map((group) => {
                const key = group.category?.id ?? 'none';
                return (
                  <section key={key} aria-labelledby={`group-${key}`} className="space-y-2" data-testid="product-group">
                    <h2 id={`group-${key}`} className="text-sm font-semibold">
                      {group.category?.name ?? 'Без категории'} <span className="font-normal text-muted-foreground tabular-nums">{group.products.length}</span>
                    </h2>
                    {renderRows(group.products)}
                  </section>
                );
              })}
            </div>
          ) : (
            renderRows(rows)
          )}
        </div>
      )}
    </div>
  );
}
