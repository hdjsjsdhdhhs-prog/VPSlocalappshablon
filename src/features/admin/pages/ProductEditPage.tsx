import { ArchiveIcon, ArrowCounterClockwiseIcon, TrashIcon, WarningCircleIcon } from '@phosphor-icons/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import { EmptyState, ErrorState, PageSpinner } from '@/components/state-views';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { queryKeys } from '@/domain/query-keys';
import { useAdminShop } from '../admin-context';
import { deleteProduct, fetchAdminProduct, updateProduct } from '../api';
import { ConfirmDeleteDialog } from '../components/ConfirmDeleteDialog';
import { EditProductForm } from '../components/EditProductForm';
import { NewProductForm } from '../components/NewProductForm';
import { ProductImagesEditor } from '../components/ProductImagesEditor';
import { VariantsEditor } from '../components/VariantsEditor';
import { explainDeleteError } from '../delete-messages';
import { refreshShopQueries } from '../form-utils';
import { useSaveBarView } from '../save-bar/save-bar-context';

/** What the pages put into the `state` of a navigation: the list's address (to come back to it) and the report of a half-created product. */
function readNavState(state: unknown): { listSearch: string; incomplete: string | null } {
  const s = state && typeof state === 'object' ? (state as Record<string, unknown>) : {};
  const search = typeof s.listSearch === 'string' && /^\?[^#]*$/.test(s.listSearch) ? s.listSearch : '';
  return { listSearch: search, incomplete: typeof s.createdIncomplete === 'string' && s.createdIncomplete ? s.createdIncomplete : null };
}

/** `products/new` creates a product on one page; `products/<id>` is the card of an existing one. */
export function ProductEditPage() {
  const { productId = '' } = useParams();
  return productId === 'new' ? <NewProductForm /> : <ExistingProduct productId={productId} />;
}

function ExistingProduct({ productId }: { productId: string }) {
  const shop = useAdminShop();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const barView = useSaveBarView();
  const { listSearch, incomplete } = readNavState(useLocation().state);
  const listPath = `/admin/shops/${shop.slug}/products${listSearch}`;
  const key = queryKeys.adminProduct(shop.id, productId);
  const product = useQuery({ queryKey: key, queryFn: () => fetchAdminProduct(shop.id, productId) });

  const archive = useMutation({
    mutationFn: (archived: boolean) => updateProduct(productId, { archived_at: archived ? new Date().toISOString() : null }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin', 'shop', shop.id] });
      void qc.invalidateQueries({ queryKey: ['shop', shop.id] });
      toast.success('Готово');
    },
    onError: (e) => toast.error((e as Error).message),
  });

  const [deleteOpen, setDeleteOpen] = useState(false);
  // After a delete the page goes back to the list. Edits of the deleted card must not stop it with the question «Сохранить
  // изменения?»: then the form says it is leaving and the page goes once the bar has seen it clean.
  const [leaveTo, setLeaveTo] = useState<string | null>(null);
  const barDirty = useRef(false);
  useEffect(() => {
    barDirty.current = barView?.meta.dirty ?? false;
  });
  const leaving = useRef(false);
  const finishDelete = async (to: string) => {
    // The card is gone: drop its cache instead of refetching a row that no longer exists.
    qc.removeQueries({ queryKey: key });
    await qc.invalidateQueries({ queryKey: queryKeys.adminProducts(shop.id) });
    void qc.invalidateQueries({ queryKey: ['admin', 'shop', shop.id] });
    void qc.invalidateQueries({ queryKey: ['shop', shop.id] });
    void navigate(to, { replace: true });
  };
  // One task of waiting: the guard of the bar takes the clean state in an effect that runs after this one in the same commit.
  useEffect(() => {
    if (leaveTo === null || !barView || barView.meta.dirty || leaving.current) return;
    const timer = setTimeout(() => {
      if (leaving.current) return;
      leaving.current = true;
      void finishDelete(leaveTo);
    }, 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- finishDelete only reads stable values of this render
  }, [leaveTo, barView]);

  const remove = useMutation({
    mutationFn: () => deleteProduct(productId),
    onSuccess: async (r) => {
      setDeleteOpen(false);
      toast.success('Товар удалён');
      if (r.media.failed) toast.warning('Товар удалён, но часть фото не удалось убрать из хранилища.');
      if (barDirty.current) setLeaveTo(listPath);
      else await finishDelete(listPath);
    },
    onError: (e) => {
      if (explainDeleteError(e, 'product').gone) {
        void qc.invalidateQueries({ queryKey: ['admin', 'shop', shop.id] });
      }
    },
  });

  if (product.isPending) return <PageSpinner />;
  if (product.isError) return <ErrorState onRetry={() => void product.refetch()} />;
  if (!product.data) {
    return <EmptyState title="Товар не найден" action={<Button asChild variant="outline"><Link to="..">К товарам</Link></Button>} />;
  }
  const p = product.data;
  const deleteError = remove.isError ? explainDeleteError(remove.error, 'product') : null;
  return (
    <div className="space-y-6">
      {incomplete && (
        <Alert role="status" aria-live="polite" data-testid="product-incomplete-alert">
          <WarningCircleIcon aria-hidden />
          <AlertDescription>
            <p>{incomplete}</p>
            <p>Добавьте недостающее ниже.</p>
          </AlertDescription>
        </Alert>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button asChild variant="ghost" size="sm" className="max-lg:h-11">
          <Link to={listPath}>← Все товары</Link>
        </Button>
        <div className="ml-auto flex flex-wrap gap-2">
          {p.archived_at ? (
            <Button variant="outline" size="sm" className="max-lg:h-11" onClick={() => archive.mutate(false)}>
              <ArrowCounterClockwiseIcon aria-hidden /> Вернуть из архива
            </Button>
          ) : (
            <Button variant="outline" size="sm" className="max-lg:h-11" onClick={() => archive.mutate(true)}>
              <ArchiveIcon aria-hidden /> В архив
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            className="text-destructive-text hover:text-destructive-text max-lg:h-11"
            onClick={() => {
              remove.reset();
              setDeleteOpen(true);
            }}
            data-testid="product-delete"
          >
            <TrashIcon aria-hidden /> Удалить
          </Button>
        </div>
      </div>
      <ConfirmDeleteDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        testId="product-delete-dialog"
        title={`Удалить «${p.name}»?`}
        description={
          <>
            Товар будет удалён без возможности восстановления вместе с вариантами ({p.product_variants.length}), их остатками и
            фотографиями ({p.product_images.length}). Если товар уже есть в заказах, удаление будет отменено — такой товар можно
            только отправить в архив.
          </>
        }
        pending={remove.isPending}
        error={deleteError ? deleteError.text + (deleteError.suggest === 'archive' && p.archived_at ? ' Товар уже в архиве.' : '') : null}
        alternative={
          deleteError?.suggest === 'archive' && !p.archived_at ? (
            <Button
              variant="outline"
              className="max-lg:h-11"
              disabled={archive.isPending}
              onClick={() => archive.mutate(true, { onSuccess: () => setDeleteOpen(false) })}
              data-testid="product-delete-archive"
            >
              <ArchiveIcon aria-hidden /> Отправить в архив
            </Button>
          ) : null
        }
        confirmDisabled={deleteError?.suggest === 'archive'}
        onConfirm={() => remove.mutate()}
      />
      {/* Keyed by the product, not by its `updated_at`: the card stays mounted when it is saved (the bar shows «Сохранено»). */}
      <EditProductForm key={p.id} product={p} leaving={leaveTo !== null} />
      <Card>
        <CardHeader>
          <CardTitle>Варианты: вкусы, цвета и остатки</CardTitle>
        </CardHeader>
        <CardContent>
          <VariantsEditor
            shopId={shop.id}
            productId={p.id}
            variants={p.product_variants}
            queryKey={key}
            multiWarehouse={shop.multi_warehouse === true}
            onOptionOff={() => void refreshShopQueries(qc, shop.slug)}
          />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Фотографии</CardTitle>
        </CardHeader>
        <CardContent>
          <ProductImagesEditor shopId={shop.id} productId={p.id} productName={p.name} images={p.product_images} queryKey={key} />
        </CardContent>
      </Card>
    </div>
  );
}
