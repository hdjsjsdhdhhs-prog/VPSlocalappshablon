import { PlusIcon } from '@phosphor-icons/react';
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { EmptyState, ErrorState } from '@/components/state-views';
import { Button } from '@/components/ui/button';
import { queryKeys } from '@/domain/query-keys';
import { fetchMyShops } from '../api';
import { useSession } from '../auth';
import { AccountBar } from '../components/AccountBar';
import { ShopSearchInput } from '../components/ShopSearchInput';
import { ShopTile, ShopTileSkeleton } from '../components/ShopTile';
import { matchesShopSearch } from '../shop-search';
import { useIsPlatformAdmin } from '../use-platform-admin';

/** One column up to 768, two up to 1280, three from it (design/04 §2). */
const GRID = 'grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3';

/** "Мои магазины": only the shops the signed-in account is a member of, one tile each. */
export function ShopsPage() {
  const { session } = useSession();
  const shops = useQuery({ queryKey: queryKeys.adminShops(session?.user.id ?? ''), queryFn: fetchMyShops, enabled: !!session });
  // Cosmetic only (the server checks every platform right): a platform admin gets the way to the platform section.
  const isPlatformAdmin = useIsPlatformAdmin().data === true;
  const [query, setQuery] = useState('');
  const visible = useMemo(
    () => (shops.data ?? []).filter(({ shop }) => matchesShopSearch(query, shop.name, shop.slug)),
    [shops.data, query],
  );

  return (
    <main className="mx-auto min-h-dvh max-w-264 space-y-5 px-4 pt-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] md:px-6 md:pt-6">
      <AccountBar />
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between md:gap-4">
        <h1 className="text-[22px] font-semibold md:text-2xl">Мои магазины</h1>
        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <ShopSearchInput value={query} onChange={setQuery} className="sm:ml-0 sm:w-full md:w-80" inputClassName="h-11" />
          {isPlatformAdmin && (
            <Button asChild className="h-11 w-full md:w-auto">
              <Link to="/admin/platform?create=demo" data-testid="my-shops-create-demo">
                <PlusIcon aria-hidden /> Создать DEMO-магазин
              </Link>
            </Button>
          )}
        </div>
      </div>
      {shops.isPending ? (
        <div role="status" aria-label="Загрузка" className={GRID}>
          {[0, 1, 2].map((i) => (
            <ShopTileSkeleton key={i} />
          ))}
        </div>
      ) : shops.isError ? (
        <ErrorState onRetry={() => void shops.refetch()} retryClassName="h-11" />
      ) : shops.data.length === 0 ? (
        isPlatformAdmin ? (
          <EmptyState
            title="У этой учётной записи нет собственных магазинов"
            description="Здесь показаны только магазины, где вы назначены владельцем или менеджером. Все магазины платформы — в разделе «Все магазины платформы»."
            action={
              <Button asChild className="h-11">
                <Link to="/admin/platform" data-testid="my-shops-open-platform">
                  Все магазины платформы
                </Link>
              </Button>
            }
          />
        ) : (
          <EmptyState
            title="Нет доступных магазинов"
            description="Магазин появится здесь, когда администратор платформы назначит вас владельцем."
          />
        )
      ) : visible.length === 0 ? (
        <EmptyState title="Ничего не найдено" description={`Нет магазинов по запросу «${query.trim()}».`} />
      ) : (
        <ul className={GRID} data-testid="my-shops">
          {visible.map(({ shop, role }) => (
            <ShopTile key={shop.id} shop={shop} role={role} />
          ))}
        </ul>
      )}
    </main>
  );
}
