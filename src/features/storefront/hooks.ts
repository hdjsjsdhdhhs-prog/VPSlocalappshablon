import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { queryKeys } from '@/domain/query-keys';
import {
  fetchCategories,
  fetchProduct,
  fetchProductsPage,
  fetchShopBySlug,
  NotFoundError,
} from './api';
import { useStorefrontWarehouse } from './warehouses/warehouse-context';

const retry = (count: number, err: unknown) => !(err instanceof NotFoundError) && count < 2;

export function useShopQuery(slug: string) {
  return useQuery({ queryKey: queryKeys.shop(slug), queryFn: () => fetchShopBySlug(slug), retry, staleTime: 60_000 });
}

export function useCategories(shopId: string) {
  return useQuery({ queryKey: queryKeys.categories(shopId), queryFn: () => fetchCategories(shopId), staleTime: 60_000 });
}

// The warehouse of the buyer comes from the context, not from the callers: outside a provider (or with the option off) it is null
// and the query, its key and its answer are the ones the storefront always had. A new warehouse is a new key, so the catalog of
// the previous one is never shown (no placeholderData on purpose).
export function useProducts(shopId: string, params: { categoryId: string | null; search: string }) {
  const { warehouseId } = useStorefrontWarehouse();
  return useInfiniteQuery({
    queryKey: queryKeys.products(shopId, params, warehouseId),
    queryFn: ({ pageParam }) => fetchProductsPage(shopId, params, pageParam, warehouseId),
    initialPageParam: 0,
    getNextPageParam: (last) => last.nextPage,
    staleTime: 15_000,
  });
}

export function useProduct(shopId: string, productId: string) {
  const { warehouseId } = useStorefrontWarehouse();
  return useQuery({
    queryKey: queryKeys.product(shopId, productId, warehouseId),
    queryFn: () => fetchProduct(shopId, productId, warehouseId),
    retry,
    // Stock and price must be fresh on the product page.
    staleTime: 0,
  });
}
