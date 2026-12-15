import { zodResolver } from '@hookform/resolvers/zod';
import { WarningCircleIcon } from '@phosphor-icons/react';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useAdminShop } from '../admin-context';
import { addProductImage, fetchProductVariantRefs, insertProduct, insertVariantsBatch, setVariantStock } from '../api';
import { ru } from '../delete-messages';
import { uploadShopImage } from '../media';
import { createProductFlow, newCreateProgress, type CreateDeps } from '../product-create';
import { areRowsPristine, MAX_DRAFT_PHOTOS, newVariantRow, nextRowKey, validateVariantRows, type VariantRowState } from '../product-draft';
import { productFormDefaults, productFormSchema, toProductInput, type ProductFormOutput, type ProductFormValues } from '../product-form';
import { useSaveBar } from '../save-bar';
import { useSaveBarView } from '../save-bar/save-bar-context';
import { setVariantWarehouseStock } from '../warehouses-api';
import { DraftPhotos, type DraftImage } from './DraftPhotos';
import { DraftVariants } from './DraftVariants';
import { ProductMainFields } from './ProductMainFields';
import { useWarehouseStock } from './warehouse-stock/use-warehouse-stock';

/** The calls the create flow makes, bound to this shop. */
function createDeps(shopId: string): CreateDeps {
  return {
    insertProduct: (input) => insertProduct(shopId, input),
    listVariants: fetchProductVariantRefs,
    insertVariants: (productId, rows) => insertVariantsBatch(shopId, productId, rows),
    setStock: setVariantStock,
    setWarehouseStock: setVariantWarehouseStock,
    uploadImage: (productId, file) => uploadShopImage(shopId, 'product', productId, file),
    addImage: (productId, path, sortOrder, isPrimary, alt) => addProductImage(shopId, productId, path, sortOrder, isPrimary, alt),
  };
}

interface Leave {
  to: string;
  state?: unknown;
}

/**
 * «Новый товар»: the main data, the photos and the variants with their stock on ONE page and one «Создать товар» in the
 * save bar. Nothing is written until then; the photos and rows are a draft in memory. What the bar does is
 * `createProductFlow` (see product-create.ts for the order of the steps and for what a repeat does).
 */
export function NewProductForm() {
  const shop = useAdminShop();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const barView = useSaveBarView();
  const base = `/admin/shops/${shop.slug}/products`;

  const form = useForm<ProductFormValues, unknown, ProductFormOutput>({ resolver: zodResolver(productFormSchema), defaultValues: productFormDefaults(null) });
  const [rows, setRows] = useState<VariantRowState[]>(() => [newVariantRow(nextRowKey())]);
  const [images, setImages] = useState<DraftImage[]>([]);
  const [showRowErrors, setShowRowErrors] = useState(false);
  // What the earlier attempts of this page did: a repeat continues from there and never creates a second product.
  const progress = useRef(newCreateProgress());
  // Once the product row exists its fields no longer reach the server (a repeat does not rewrite it): they are locked; the
  // variants are locked once they are written.
  const [created, setCreated] = useState<{ productId: string; variantsDone: boolean } | null>(null);
  const [leave, setLeave] = useState<Leave | null>(null);

  // A shop with warehouses: the stock is typed per warehouse. The warehouses come from the cache shared with the editor and are
  // asked for only while the option is on.
  const warehouses = useWarehouseStock(shop.id, shop.multi_warehouse === true);
  const warehouseList = warehouses.status === 'ready' ? warehouses.warehouses : null;
  const check = useMemo(() => validateVariantRows(rows, warehouseList ? { warehouses: warehouseList } : {}), [rows, warehouseList]);
  // A created product has nothing left to lose: the guard of the bar must not ask when the page leaves.
  const dirty = leave === null && (form.formState.isDirty || images.length > 0 || !areRowsPristine(rows));

  const save = async () => {
    setShowRowErrors(true);
    const fieldsOk = await form.trigger();
    const parsed = productFormSchema.safeParse(form.getValues());
    if (!fieldsOk || !parsed.success || !check.ok) {
      // The bar looks for the first invalid field right after this rejection: let the page draw the marks first.
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      throw new Error('Проверьте выделенные поля');
    }
    // Without the warehouses the numbers cannot be checked or written, and a product must not be created «without stock, to add later».
    if (warehouses.status === 'loading') throw new Error('Остатки по складам ещё загружаются — повторите');
    if (warehouses.status === 'error') throw new Error('Не удалось загрузить склады — нажмите «Повторить» в блоке');
    const outcome = await createProductFlow(
      createDeps(shop.id),
      { product: toProductInput(parsed.data), variants: check.drafts, images: images.map(({ key, file }) => ({ key, file })) },
      progress.current,
    );
    if (progress.current.productId) setCreated({ productId: progress.current.productId, variantsDone: progress.current.variantsDone });
    if (outcome.kind === 'failed_before_product' || outcome.kind === 'failed_in_step_a') throw new Error(outcome.message);

    await qc.invalidateQueries({ queryKey: ['admin', 'shop', shop.id] });
    await qc.invalidateQueries({ queryKey: ['shop', shop.id] });
    if (outcome.kind === 'created') {
      toast.success('Товар создан', { action: { label: 'Открыть', onClick: () => void navigate(`${base}/${outcome.productId}`) } });
      setLeave({ to: `${base}?sort=new` });
    } else {
      setLeave({ to: `${base}/${outcome.productId}`, state: { createdIncomplete: outcome.message } });
    }
  };

  useSaveBar({ dirty, onSave: save, saveLabel: 'Создать товар', hint: 'Товар создаётся сразу с фото, вариантами и остатками.' });

  // Leave only once the bar has seen the page become clean: its guard decides with the last state it was given. The guard
  // takes that state in an effect of its own, which runs after this one in the same commit, so the step waits one task.
  useEffect(() => {
    if (!leave || !barView || barView.meta.dirty) return;
    const timer = setTimeout(() => void navigate(leave.to, { replace: true, state: leave.state }), 0);
    return () => clearTimeout(timer);
  }, [leave, barView, navigate]);

  return (
    <div className="space-y-4">
      <div>
        <Button asChild variant="ghost" size="sm" className="max-lg:h-11">
          <Link to={base}>← Все товары</Link>
        </Button>
      </div>

      {created && !leave && (
        <Alert role="status" aria-live="polite" data-testid="product-created-alert">
          <WarningCircleIcon aria-hidden />
          <AlertDescription>
            <p>Товар уже создан, но варианты не записались. Нажмите «Повторить»: второй товар не создастся.</p>
            <p>
              <Link to={`${base}/${created.productId}`} className="inline-flex min-h-11 items-center underline underline-offset-4 lg:min-h-0">
                Открыть товар
              </Link>
            </p>
          </AlertDescription>
        </Alert>
      )}

      <form noValidate onSubmit={(e) => e.preventDefault()} aria-label="Новый товар" className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle>
              <h2>Основное</h2>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <fieldset disabled={created !== null} className="min-w-0">
              <ProductMainFields form={form} />
            </fieldset>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-baseline justify-between gap-2">
              <h2>Фото</h2>
              <span className="text-sm font-normal text-muted-foreground tabular-nums">
                {images.length} из {MAX_DRAFT_PHOTOS}
              </span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <DraftPhotos images={images} setImages={setImages} />
            <p className="text-sm text-muted-foreground">Фото загрузятся при создании товара.</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-baseline justify-between gap-2">
              <h2>Варианты и остатки</h2>
              <span className="text-sm font-normal text-muted-foreground">
                {rows.length} {ru(rows.length, 'вариант', 'варианта', 'вариантов')}
              </span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <DraftVariants
              rows={rows}
              setRows={setRows}
              errors={check.errors}
              stockErrors={check.stockErrors}
              showErrors={showRowErrors}
              disabled={!!created?.variantsDone}
              warehouses={warehouses}
            />
          </CardContent>
        </Card>
      </form>
    </div>
  );
}
