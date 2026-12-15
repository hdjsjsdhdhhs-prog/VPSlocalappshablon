import { ArrowSquareOutIcon, PlusIcon, TrashIcon } from '@phosphor-icons/react';
import { useMutation, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { EmptyState, ErrorState } from '@/components/state-views';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { queryKeys } from '@/domain/query-keys';
import { ShopLogo } from '@/features/storefront/components/ShopLogo';
import { useSession } from '../auth';
import { AccountBar } from '../components/AccountBar';
import { FilterStrip } from '../components/FilterStrip';
import { PlatformShopSkeleton } from '../components/PlatformShopSkeleton';
import { PLATFORM_LIST, PLATFORM_ROW } from '../components/platform-shop-classes';
import { ShopModeBadge } from '../components/ShopQuickLinks';
import { ShopSearchInput } from '../components/ShopSearchInput';
import { CopyLinkButton } from '../components/CopyLinkButton';
import { CreateDemoDialog } from '../components/CreateDemoDialog';
import { DeleteDemoDialog } from '../components/DeleteDemoDialog';
import { DeleteShopDialog } from '../components/DeleteShopDialog';
import { MFA_REQUIRED_TEXT } from '../mfa';
import { HandoverDialog } from '../components/HandoverDialog';
import { TransferShopDialog } from '../components/TransferShopDialog';
import { AdminApiError, NO_MARK_LABEL, SHOP_MARKS, platformApi, publicShopUrl, type PlatformShop, type ShopMark } from '../functions-api';
import { explainMarkError } from '../mark-messages';
import {
  DEFAULT_MARK_FILTER,
  DEFAULT_SORT_MODE,
  DEFAULT_TYPE_FILTER,
  MARK_FILTERS,
  SORT_MODES,
  TYPE_FILTERS,
  countPlatformShops,
  parseMarkFilter,
  parseSortMode,
  parseTypeFilter,
  selectPlatformShops,
  shopMark,
} from '../platform-shops-view';
import { storefrontPath } from '../shop-search';
import { useIsPlatformAdmin } from '../use-platform-admin';

/** A destructive action of a card: below 1024 alone on the last line of the action grid. */
const DANGER = 'max-lg:col-span-2 max-lg:mt-1 max-lg:h-11';

const date = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('ru-RU') : null);

function NotificationBadge({ n }: { n: PlatformShop['notifications'] }) {
  if (!n) return <span className="text-muted-foreground">не настроены</span>;
  if (!n.enabled) return <span className="text-muted-foreground">выключены</span>;
  return n.status === 'ok' ? <span className="text-emerald-400">подключены</span> : <span className="text-destructive">ошибка</span>;
}

/**
 * The platform admin's personal mark of one shop: four buttons, the pressed one is the current mark («Без пометки» by
 * default). The mark is private bookkeeping: it changes nothing about the shop. It is written through the server and
 * then updated in the cached list in place, so the page is neither reloaded nor refetched. A failed change leaves the
 * value as it was and says why under the buttons.
 */
function ShopMarkSwitch({ shop, listKey }: { shop: PlatformShop; listKey: QueryKey }) {
  const queryClient = useQueryClient();
  const current = shopMark(shop);
  const save = useMutation({
    mutationFn: (mark: ShopMark | null) => platformApi.setMark(shop.id, mark),
    onSuccess: (_answer, mark) => {
      queryClient.setQueryData<PlatformShop[]>(listKey, (list) => list?.map((s) => (s.id === shop.id ? { ...s, mark } : s)));
    },
  });
  const choose = (mark: ShopMark | null) => {
    // Pressing the mark that is already set does nothing (clearing is the «Без пометки» button).
    if (mark === current || save.isPending) return;
    save.mutate(mark);
  };
  const options: Array<{ value: ShopMark | null; label: string; id: string }> = [
    { value: null, label: NO_MARK_LABEL, id: 'none' },
    ...SHOP_MARKS.map((m) => ({ value: m.value as ShopMark | null, label: m.label, id: m.value })),
  ];
  return (
    <div className="space-y-1">
      {/* Below 1024 the marks are a 2-column grid of 44 px buttons under their caption; from 1024 a wrapping row. */}
      <div role="group" aria-label="Пометка" className="grid grid-cols-2 gap-2 lg:flex lg:flex-wrap lg:items-center lg:gap-1.5" data-testid="platform-mark">
        <span className="col-span-2 text-xs text-muted-foreground lg:col-auto" aria-hidden>
          Пометка
        </span>
        {options.map((o) => (
          <Button
            key={o.id}
            size="sm"
            className="max-lg:h-11 max-lg:min-w-0 max-lg:px-2 lg:max-xl:px-2.5"
            variant={current === o.value ? 'default' : 'outline'}
            aria-pressed={current === o.value}
            disabled={save.isPending}
            onClick={() => choose(o.value)}
            data-testid={`platform-mark-${o.id}`}
          >
            {o.label}
          </Button>
        ))}
      </div>
      {save.isError && (
        <p role="alert" className="text-xs text-destructive" data-testid="platform-mark-error">
          {explainMarkError(save.error)}
        </p>
      )}
    </div>
  );
}

/** "Все магазины платформы": every shop regardless of who owns it. Platform admins only (checked on the server). */
export function PlatformShopsPage() {
  const { session } = useSession();
  const isAdmin = useIsPlatformAdmin();
  const listKey = queryKeys.platformShops(session?.user.id ?? '');
  const shops = useQuery({
    queryKey: listKey,
    queryFn: platformApi.list,
    enabled: isAdmin.data === true,
    retry: (count, err) => !(err instanceof AdminApiError && err.status === 403) && count < 2,
  });
  const [query, setQuery] = useState('');
  const [transferring, setTransferring] = useState<PlatformShop | null>(null);
  const [handingOver, setHandingOver] = useState<PlatformShop | null>(null);
  const [deleting, setDeleting] = useState<PlatformShop | null>(null);
  const [creating, setCreating] = useState(false);
  // The type filter, the mark filter and the sort live in the address (?type=live|demo|draft&mark=none|interested|…
  // &sort=name|type|mark), so a reload keeps them. Defaults are never written there; unknown values read as the
  // defaults; other parameters (create) are kept.
  const [params, setParams] = useSearchParams();
  const type = parseTypeFilter(params.get('type'));
  const mark = parseMarkFilter(params.get('mark'));
  const sort = parseSortMode(params.get('sort'));
  const setView = (key: 'type' | 'mark' | 'sort', value: string, byDefault: string) => {
    const next = new URLSearchParams(params);
    if (value === byDefault) next.delete(key);
    else next.set(key, value);
    setParams(next, { replace: true });
  };
  /** «Показать все»: clears both filters (type and mark); the search and the sort stay. */
  const resetFilters = () => {
    const next = new URLSearchParams(params);
    next.delete('type');
    next.delete('mark');
    setParams(next, { replace: true });
  };
  const visible = useMemo(() => selectPlatformShops(shops.data ?? [], { query, type, mark, sort }), [shops.data, query, type, mark, sort]);
  const counts = useMemo(() => (shops.data ? countPlatformShops(shops.data) : null), [shops.data]);
  const mfaRequired = shops.error instanceof AdminApiError && shops.error.code === 'mfa_required';
  const denied = isAdmin.data === false || (shops.error instanceof AdminApiError && shops.error.status === 403 && !mfaRequired);

  // The button is shown to a platform admin whatever the list is doing, and is enabled only once the list is loaded.
  // Why it is disabled is written next to it (it used to be missing altogether, which looked like a lack of rights).
  const showCreate = isAdmin.data === true && !denied;
  const createHint = shops.data
    ? null
    : mfaRequired
      ? 'Сначала подтвердите вход кодом.'
      : shops.isError
        ? 'Не удалось загрузить список магазинов — обновите страницу или повторите попытку.'
        : 'Список магазинов загружается…';

  // ?create=demo opens the dialog as soon as the viewer is a platform admin and the list is loaded; closing the dialog
  // removes the parameter (history entry replaced), so it opens once and a reload does not open it again.
  const createRequested = params.get('create') === 'demo';
  const createOpen = creating || (createRequested && isAdmin.data === true && !!shops.data);
  const onCreateOpenChange = (open: boolean) => {
    setCreating(open);
    if (!open && params.has('create')) {
      const next = new URLSearchParams(params);
      next.delete('create');
      setParams(next, { replace: true });
    }
  };

  return (
    // `data-dialog-return-fallback`: where the focus goes after a window closes when its button is gone (a deleted shop's card).
    <main
      tabIndex={-1}
      data-dialog-return-fallback
      className="mx-auto min-h-dvh max-w-264 space-y-5 px-4 pt-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] outline-none md:px-6 md:pt-6"
    >
      <AccountBar />
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between lg:gap-4">
        <div>
          <h1 className="text-[22px] font-semibold md:text-2xl">Все магазины платформы</h1>
          {counts && (
            <p className="text-sm text-muted-foreground" data-testid="platform-summary">
              Всего: {counts.total} · опубликованы: {counts.live} · предпросмотр: {counts.preview} · DEMO: {counts.demo}
            </p>
          )}
          {counts && visible.length < counts.total && (
            <p className="text-sm text-muted-foreground" data-testid="platform-shown">
              Показано: {visible.length} из {counts.total}
            </p>
          )}
        </div>
        <div className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-center">
          <ShopSearchInput
            value={query}
            onChange={setQuery}
            placeholder="Название, slug или email владельца"
            className="sm:ml-0 sm:w-full md:w-80 lg:w-72"
            inputClassName="max-lg:h-11"
          />
          {showCreate && (
            <div className="flex flex-col gap-1.5 md:flex-row md:items-center md:gap-2">
              <Button
                className="max-lg:h-11 max-md:w-full"
                onClick={() => setCreating(true)}
                disabled={!shops.data}
                aria-describedby={createHint ? 'platform-create-demo-hint' : undefined}
                data-testid="platform-create-demo"
              >
                <PlusIcon aria-hidden /> Создать DEMO-магазин
              </Button>
              {createHint && (
                <p id="platform-create-demo-hint" className="text-sm text-muted-foreground" data-testid="platform-create-demo-hint">
                  {createHint}
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Only when the list is loaded and may be seen: not while loading, on an error, without a second factor or access. */}
      {shops.data && !shops.isError && !denied && !mfaRequired && (
        <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center lg:gap-x-6 lg:gap-y-2" data-testid="platform-view-controls">
          <FilterStrip labelId="platform-type-filter-label" label="Тип" testId="platform-type-filter" selected={type}>
            {TYPE_FILTERS.map((f) => (
              <Button
                key={f.value}
                size="sm"
                className="max-lg:h-11 max-lg:px-4"
                variant={type === f.value ? 'default' : 'outline'}
                aria-pressed={type === f.value}
                onClick={() => setView('type', f.value, DEFAULT_TYPE_FILTER)}
                data-testid={`platform-type-filter-${f.value}`}
              >
                {f.label}
              </Button>
            ))}
          </FilterStrip>
          <FilterStrip labelId="platform-mark-filter-label" label="Пометка" testId="platform-mark-filter" selected={mark}>
            {MARK_FILTERS.map((f) => (
              <Button
                key={f.value}
                size="sm"
                className="max-lg:h-11 max-lg:px-4"
                variant={mark === f.value ? 'default' : 'outline'}
                aria-pressed={mark === f.value}
                onClick={() => setView('mark', f.value, DEFAULT_MARK_FILTER)}
                data-testid={`platform-mark-filter-${f.value}`}
              >
                {f.label}
              </Button>
            ))}
          </FilterStrip>
          <FilterStrip labelId="platform-sort-label" label="Сортировка" testId="platform-sort" selected={sort}>
            {SORT_MODES.map((m) => (
              <Button
                key={m.value}
                size="sm"
                className="max-lg:h-11 max-lg:px-4"
                variant={sort === m.value ? 'default' : 'outline'}
                aria-pressed={sort === m.value}
                onClick={() => setView('sort', m.value, DEFAULT_SORT_MODE)}
                data-testid={`platform-sort-${m.value}`}
              >
                {m.label}
              </Button>
            ))}
          </FilterStrip>
        </div>
      )}

      {denied ? (
        <EmptyState title="Нет доступа" description="Этот раздел доступен только администратору платформы." />
      ) : mfaRequired ? (
        <EmptyState
          title="Нужна двухфакторная аутентификация"
          description={MFA_REQUIRED_TEXT}
          action={
            <Button asChild className="max-lg:h-11">
              <Link to="/admin/mfa">Подтвердить вход кодом</Link>
            </Button>
          }
        />
      ) : isAdmin.isPending || shops.isPending ? (
        <div role="status" aria-label="Загрузка" className={PLATFORM_LIST}>
          {[0, 1, 2].map((i) => (
            <PlatformShopSkeleton key={i} />
          ))}
        </div>
      ) : shops.isError ? (
        <ErrorState onRetry={() => void shops.refetch()} retryClassName="h-11" />
      ) : visible.length === 0 ? (
        <EmptyState
          title="Ничего не найдено"
          description={
            query.trim()
              ? `Нет магазинов по запросу «${query.trim()}».`
              : (shops.data?.length ?? 0) > 0
                ? 'В этом разделе магазинов нет.'
                : 'Магазинов пока нет.'
          }
          action={
            type !== DEFAULT_TYPE_FILTER || mark !== DEFAULT_MARK_FILTER ? (
              <Button variant="outline" className="max-lg:h-11" onClick={resetFilters} data-testid="platform-reset-filter">
                Показать все
              </Button>
            ) : undefined
          }
        />
      ) : (
        <ul className={PLATFORM_LIST} data-testid="platform-shops">
          {visible.map((s) => {
            const owners = s.members.filter((m) => m.role === 'owner');
            return (
              <li key={s.id} className={PLATFORM_ROW} data-testid="platform-shop">
                {/* One grid for both looks: the logo and the lines side by side, the marks under them — full width below 1024,
                    under the lines from 1024 (the same place as before). */}
                <div className="grid min-w-0 flex-1 grid-cols-[2.5rem_minmax(0,1fr)] items-start gap-x-3 gap-y-3 lg:gap-y-0.5">
                  <ShopLogo name={s.name} path={s.logo_path} className="size-10 shrink-0 rounded-lg text-sm" />
                  <div className="min-w-0 space-y-0.5">
                    <p className="flex flex-wrap items-center gap-1.5">
                      <span className="min-w-0 font-medium break-words">{s.name}</span>
                      <ShopModeBadge mode={s.mode} />
                      {s.is_demo && <Badge variant="outline">DEMO</Badge>}
                      {s.status === 'deleting' ? (
                        <Badge variant="destructive" data-testid="platform-shop-deleting" title={s.deletion?.last_error ?? undefined}>
                          Удаляется: файлы не очищены
                        </Badge>
                      ) : (
                        s.status !== 'active' && <Badge variant="destructive">{s.status}</Badge>
                      )}
                      {s.pending_handover && !s.pending_handover.expired && (
                        <Badge
                          variant="secondary"
                          className="max-w-full text-left break-all whitespace-normal"
                          data-testid="platform-handover-pending"
                          title={s.pending_handover.last_error ?? undefined}
                        >
                          Ждёт подтверждения: {s.pending_handover.email}
                        </Badge>
                      )}
                    </p>
                    <p className="font-mono text-xs break-all text-muted-foreground lg:truncate" data-testid="platform-shop-url">
                      {publicShopUrl(s.slug)}
                    </p>
                    <p className="text-sm break-words" data-testid="platform-shop-owner">
                      Владелец:{' '}
                      {owners.length ? owners.map((o) => o.email ?? o.user_id).join(', ') : <span className="text-muted-foreground">не назначен</span>}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Создан {date(s.created_at)}
                      {s.last_transfer_at && ` · передан ${date(s.last_transfer_at)}`} · уведомления: <NotificationBadge n={s.notifications} />
                    </p>
                    {!s.delivery_enabled && !s.pickup_enabled && (
                      <p className="text-xs text-destructive">Способы получения выключены — заказы не принимаются.</p>
                    )}
                  </div>
                  {/* A shop being deleted has no mark any more (it is removed with the data), so there is nothing to set. */}
                  {s.status !== 'deleting' && (
                    <div className="col-span-2 lg:col-span-1 lg:col-start-2">
                      <ShopMarkSwitch shop={s} listKey={listKey} />
                    </div>
                  )}
                </div>
                {/* Below 1024: two columns of 44 px buttons and the danger one alone on the last line; from 1024 one wrapping row. */}
                <div className="grid grid-cols-2 gap-2 lg:flex lg:shrink-0 lg:flex-wrap lg:gap-1.5">
                  <CopyLinkButton url={publicShopUrl(s.slug)} label="Ссылка" testId="platform-copy-link" touch />
                  <Button asChild size="sm" variant="ghost" className="max-lg:h-11 max-lg:border max-lg:border-input">
                    <a href={storefrontPath(s.slug)} target="_blank" rel="noreferrer">
                      Витрина <ArrowSquareOutIcon aria-hidden />
                    </a>
                  </Button>
                  <Button asChild size="sm" variant="outline" className="max-lg:h-11">
                    <Link to={`/admin/shops/${s.slug}`}>Админка</Link>
                  </Button>
                  {s.status === 'deleting' ? (
                    <Button size="sm" variant="destructive" className={DANGER} onClick={() => setDeleting(s)} data-testid="platform-demo-delete-resume">
                      Продолжить удаление
                    </Button>
                  ) : s.is_demo ? (
                    <>
                      <Button size="sm" className="max-lg:h-11" onClick={() => setHandingOver(s)} data-testid="platform-handover">
                        Передать клиенту
                      </Button>
                      {/* Only DEMO shops (is_demo, whatever the mode); the server refuses any other shop. */}
                      <Button size="sm" variant="destructive" className={DANGER} onClick={() => setDeleting(s)} data-testid="platform-demo-delete">
                        <TrashIcon aria-hidden /> Удалить DEMO
                      </Button>
                    </>
                  ) : (
                    <>
                      <Button size="sm" className="max-lg:h-11" onClick={() => setTransferring(s)} data-testid="platform-transfer">
                        Передать
                      </Button>
                      {/* Any LIVE shop: with or without an owner. The server asks for a fresh TOTP code and the slug. */}
                      <Button size="sm" variant="destructive" className={DANGER} onClick={() => setDeleting(s)} data-testid="platform-shop-delete">
                        <TrashIcon aria-hidden /> Удалить магазин
                      </Button>
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {transferring && <TransferShopDialog shop={transferring} open onOpenChange={(o) => !o && setTransferring(null)} />}
      {handingOver && <HandoverDialog shop={handingOver} open onOpenChange={(o) => !o && setHandingOver(null)} />}
      {/* DEMO: slug only (unchanged). Any other shop: slug + a fresh TOTP code, both checked by the server. */}
      {deleting &&
        (deleting.is_demo ? (
          <DeleteDemoDialog shop={deleting} open onOpenChange={(o) => !o && setDeleting(null)} />
        ) : (
          <DeleteShopDialog shop={deleting} open onOpenChange={(o) => !o && setDeleting(null)} />
        ))}
      {createOpen && shops.data && <CreateDemoDialog shops={shops.data} open onOpenChange={onCreateOpenChange} />}
    </main>
  );
}
