import { useQuery } from '@tanstack/react-query';
import { queryKeys } from '@/domain/query-keys';
import { fetchHubCounts, fetchRecentOrders, type AdminShop } from '../api';
import { AdminApiError, botApi, broadcastApi, notificationsApi } from '../functions-api';
import type { AdminSectionKey } from '../shell/sections';
import { fetchWarehouses } from '../warehouses-api';
import {
  areNotificationsReady,
  botStatus,
  broadcastStatus,
  buildGettingStarted,
  categoriesStatus,
  designStatus,
  fulfillmentSectionState,
  isBotConnected,
  notificationsStatus,
  ordersStatus,
  productsStatus,
  sectionState,
  storeCompleteness,
  storeStatus,
  type GettingStarted,
  type SectionStatusState,
} from './hub-status';

const STALE_MS = 30_000;
export const RECENT_ORDERS_LIMIT = 5;

/** Same rule as the section pages: a 4xx answer is final (no retry), a server error is retried twice. */
const retryUnlessClientError = (count: number, err: unknown) => !(err instanceof AdminApiError && err.status < 500) && count < 2;

/**
 * Every source of the hub as its own query: all start at once, none waits for another and none hides the rest when it
 * fails. Bot, notifications and broadcast use the keys (and functions) of their pages, so the cache is shared with them.
 */
export function useHubQueries(shop: Pick<AdminShop, 'id'> & { multi_warehouse?: boolean | null }) {
  const counts = useQuery({ queryKey: queryKeys.adminHubCounts(shop.id), queryFn: () => fetchHubCounts(shop.id), staleTime: STALE_MS });
  const recent = useQuery({
    queryKey: queryKeys.adminRecentOrders(shop.id),
    queryFn: () => fetchRecentOrders(shop.id, RECENT_ORDERS_LIMIT),
    staleTime: STALE_MS,
  });
  const bot = useQuery({ queryKey: queryKeys.adminBot(shop.id), queryFn: () => botApi.get(shop.id), retry: retryUnlessClientError, staleTime: STALE_MS });
  const notifications = useQuery({
    queryKey: queryKeys.adminNotifications(shop.id),
    queryFn: () => notificationsApi.get(shop.id),
    retry: retryUnlessClientError,
    staleTime: STALE_MS,
  });
  const broadcast = useQuery({
    queryKey: queryKeys.adminBroadcast(shop.id),
    queryFn: () => broadcastApi.get(shop.id),
    retry: retryUnlessClientError,
    staleTime: STALE_MS,
  });
  // Only a shop with several warehouses asks for them: for any other shop the hub makes no new request. The key is the one
  // of the «Склады» block, so the cache is shared with the page.
  const warehouses = useQuery({
    queryKey: queryKeys.adminWarehouses(shop.id),
    queryFn: () => fetchWarehouses(shop.id),
    enabled: shop.multi_warehouse === true,
    staleTime: STALE_MS,
  });
  return { counts, recent, bot, notifications, broadcast, warehouses };
}

export type SectionStatuses = Record<Exclude<AdminSectionKey, 'home'>, SectionStatusState>;

type HubShop = Pick<
  AdminShop,
  'id' | 'theme_config' | 'settings' | 'delivery_enabled' | 'pickup_enabled' | 'logo_path' | 'cover_path' | 'description' | 'info'
> & { multi_warehouse?: boolean | null };

function deriveStatuses(shop: HubShop, q: ReturnType<typeof useHubQueries>): SectionStatuses {
  const ready = (status: ReturnType<typeof designStatus>): SectionStatusState => ({ kind: 'ready', status });
  return {
    orders: sectionState(q.counts, ordersStatus),
    products: sectionState(q.counts, productsStatus),
    categories: sectionState(q.counts, (c) => categoriesStatus(c.categories)),
    design: ready(designStatus(shop)),
    fulfillment: fulfillmentSectionState(shop, q.warehouses),
    store: ready(storeStatus(shop)),
    bot: sectionState(q.bot, botStatus),
    notifications: sectionState(q.notifications, notificationsStatus),
    broadcast: sectionState(q.broadcast, broadcastStatus),
  };
}

/** The status of every section but «Главная»: the hub tiles and the rows of the «Ещё» sheet show the same thing. */
export function useSectionStatuses(shop: HubShop): SectionStatuses {
  return deriveStatuses(shop, useHubQueries(shop));
}

const EMPTY_PROGRESS: GettingStarted = { done: 0, total: 0, steps: [] };

export interface HubData {
  queries: ReturnType<typeof useHubQueries>;
  statuses: SectionStatuses;
  gettingStarted: GettingStarted;
}

export function useHubData(shop: HubShop): HubData {
  const queries = useHubQueries(shop);
  // `undefined` = not known (failed, or the manager has no access): the step is not drawn.
  const built = buildGettingStarted({
    hasProducts: queries.counts.data ? queries.counts.data.products > 0 : undefined,
    botConnected: queries.bot.data ? isBotConnected(queries.bot.data) : undefined,
    notificationsReady: queries.notifications.data ? areNotificationsReady(queries.notifications.data) : undefined,
    storeFilled: storeCompleteness(shop).filled,
  });
  // The card waits until its three sources have answered (well or badly): it then neither grows nor loses a step, and
  // the page below it does not jump.
  const settled = !queries.counts.isPending && !queries.bot.isPending && !queries.notifications.isPending;
  const gettingStarted = settled ? built : EMPTY_PROGRESS;
  return { queries, statuses: deriveStatuses(shop, queries), gettingStarted };
}
