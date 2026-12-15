import { useAdminShop } from '../admin-context';
import { GettingStartedCard } from '../hub/GettingStartedCard';
import { HubSummary } from '../hub/HubSummary';
import { HubTile } from '../hub/HubTile';
import { RecentOrders } from '../hub/RecentOrders';
import { useHubData } from '../hub/use-hub-data';
import { ADMIN_SECTIONS, shopBasePath } from '../shell/sections';

/** «Заказы» and «Товары» are the dominant tiles (design spec §4). */
const DOMINANT = new Set(['orders', 'products']);
const TILES = ADMIN_SECTIONS.filter((s) => s.key !== 'home');

/**
 * The hub (the shop's home): what needs attention today, what is left to set up, a tile per section with its status and
 * the newest orders. Every source is its own request and none blocks the others.
 */
export function HubPage() {
  const shop = useAdminShop();
  const { queries, statuses, gettingStarted } = useHubData(shop);
  return (
    <div className="space-y-6" data-testid="hub">
      <HubSummary slug={shop.slug} counts={queries.counts.data} failed={queries.counts.isError} />
      <GettingStartedCard slug={shop.slug} progress={gettingStarted} />
      <div className="grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-4" data-testid="hub-tiles">
        {TILES.map((section) => (
          <HubTile
            key={section.key}
            slug={shop.slug}
            section={section}
            state={statuses[section.key as keyof typeof statuses]}
            dominant={DOMINANT.has(section.key)}
          />
        ))}
      </div>
      <RecentOrders
        allOrdersTo={`${shopBasePath(shop.slug)}/orders?status=all`}
        orders={queries.recent.data}
        failed={queries.recent.isError}
        onRetry={() => void queries.recent.refetch()}
      />
    </div>
  );
}
