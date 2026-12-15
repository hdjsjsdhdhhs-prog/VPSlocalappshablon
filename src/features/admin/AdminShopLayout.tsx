import { useQuery } from '@tanstack/react-query';
import { Link, Outlet, useLocation, useParams } from 'react-router';
import { EmptyState, ErrorState, PageSpinner } from '@/components/state-views';
import { Button } from '@/components/ui/button';
import { queryKeys } from '@/domain/query-keys';
import { AdminShopContext } from './admin-context';
import { fetchAdminShop } from './api';
import { SaveBar, SaveBarProvider } from './save-bar';
import { AdminBottomNav } from './shell/AdminBottomNav';
import { AdminHeader } from './shell/AdminHeader';
import { AdminSidebar } from './shell/AdminSidebar';
import { ModeChips } from './shell/ModeChips';
import { shopBasePath } from './shell/sections';
import { useIsDesktop } from './shell/use-media-query';

/** «Перейти к содержимому»: the first stop of Tab; moves focus to `<main>` (an anchor jump would only change the URL). */
function SkipLink() {
  return (
    <a
      href="#admin-main"
      onClick={(e) => {
        e.preventDefault();
        document.getElementById('admin-main')?.focus();
      }}
      className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-foreground focus:ring-[3px] focus:ring-ring focus:outline-hidden"
    >
      Перейти к содержимому
    </a>
  );
}

export function AdminShopLayout() {
  const { slug = '' } = useParams();
  const { pathname } = useLocation();
  const isDesktop = useIsDesktop();
  const shop = useQuery({ queryKey: queryKeys.adminShop(slug), queryFn: () => fetchAdminShop(slug) });

  if (shop.isPending) return <PageSpinner />;
  if (shop.isError) return <ErrorState onRetry={() => void shop.refetch()} />;
  if (!shop.data) {
    return (
      <EmptyState
        className="min-h-dvh justify-center"
        title="Нет доступа к магазину"
        description="Магазин не найден или ваш аккаунт не является его владельцем."
        action={
          <Button asChild variant="outline">
            <Link to="/admin/shops">Мои магазины</Link>
          </Button>
        }
      />
    );
  }
  const s = shop.data;
  const onHub = pathname.replace(/\/+$/, '') === shopBasePath(s.slug);
  return (
    <AdminShopContext.Provider value={s}>
      <SaveBarProvider>
        <SkipLink />
        <div className="flex min-h-dvh">
          {isDesktop && <AdminSidebar shop={s} />}
          <div className="min-w-0 flex-1">
            {/* Under 1024 px the fixed bottom bar must not cover the end of the page. */}
            <div className="mx-auto w-full max-w-[1120px] px-4 pb-[calc(var(--admin-bottomnav-h)+env(safe-area-inset-bottom)+16px)] md:px-6 lg:px-8 lg:pb-10">
              <AdminHeader shop={s} isDesktop={isDesktop} />
              <main id="admin-main" tabIndex={-1} className="outline-none">
                <SaveBar />
                {/* The phone header carries no mode chip: on the hub it is the first row of the content. */}
                {onHub && !isDesktop && <ModeChips shop={s} className="mb-4" />}
                {/* «К ошибке» looks for invalid fields only inside this block */}
                <div data-save-scope="">
                  <Outlet />
                </div>
              </main>
            </div>
          </div>
        </div>
        {!isDesktop && <AdminBottomNav shop={s} />}
      </SaveBarProvider>
    </AdminShopContext.Provider>
  );
}
