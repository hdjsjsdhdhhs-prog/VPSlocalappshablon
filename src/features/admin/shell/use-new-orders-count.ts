import { useQuery } from '@tanstack/react-query';
import { queryKeys } from '@/domain/query-keys';
import { fetchNewOrdersCount } from '../api';

/**
 * Number of new orders for the badge next to «Заказы». One cheap `head` count; shared by the sidebar and the bottom bar
 * (same key). `undefined` while loading and when the count failed: the badge is then simply not drawn.
 */
export function useNewOrdersCount(shopId: string): number | undefined {
  const q = useQuery({
    queryKey: queryKeys.adminNewOrdersCount(shopId),
    queryFn: () => fetchNewOrdersCount(shopId),
    staleTime: 30_000,
    refetchOnWindowFocus: true,
  });
  return q.isError ? undefined : q.data;
}
