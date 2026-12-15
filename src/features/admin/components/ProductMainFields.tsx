import { useQuery } from '@tanstack/react-query';
import { Controller, type UseFormReturn } from 'react-hook-form';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { currencySymbol, formatMoney, parseMoneyInput } from '@/domain/money';
import { isValidDiscount } from '@/domain/pricing';
import { queryKeys } from '@/domain/query-keys';
import { useAdminShop } from '../admin-context';
import { fetchAdminCategories } from '../api';
import type { ProductFormOutput, ProductFormValues } from '../product-form';

/**
 * The main fields of a product: name, description, category, the one price, the optional discount with its preview, the
 * order and «Опубликован». The same fields for a new product and for the card of an existing one. Only categories that
 * are not archived are offered.
 */
export function ProductMainFields({ form }: { form: UseFormReturn<ProductFormValues, unknown, ProductFormOutput> }) {
  const shop = useAdminShop();
  const categories = useQuery({ queryKey: queryKeys.adminCategories(shop.id), queryFn: () => fetchAdminCategories(shop.id) });
  const { errors } = form.formState;
  // Live preview of how the storefront shows the two prices (only for a valid pair).
  const [priceInput, discountInput] = form.watch(['price', 'discountPrice']);
  const previewPrice = parseMoneyInput(priceInput ?? '');
  const previewDiscount = discountInput?.trim() ? parseMoneyInput(discountInput) : null;
  const activeCats = (categories.data ?? []).filter((c) => !c.archived_at);

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div className="space-y-1.5 md:col-span-2">
        <Label htmlFor="pf-name">Название</Label>
        <Input id="pf-name" className="max-lg:h-11" aria-invalid={!!errors.name} {...form.register('name')} />
        {errors.name && <p className="text-sm text-destructive-text">{errors.name.message}</p>}
      </div>
      <div className="space-y-1.5 md:col-span-2">
        <Label htmlFor="pf-desc">Описание</Label>
        <Textarea id="pf-desc" rows={4} {...form.register('description')} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="pf-cat">Категория</Label>
        <Controller
          control={form.control}
          name="categoryId"
          render={({ field }) => (
            <Select value={field.value} onValueChange={field.onChange}>
              <SelectTrigger id="pf-cat" className="w-full max-lg:data-[size=default]:h-11" aria-invalid={!!errors.categoryId}>
                <SelectValue placeholder="Выберите" />
              </SelectTrigger>
              <SelectContent>
                {activeCats.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                    {!c.is_active && ' (скрыта)'}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        />
        {errors.categoryId && <p className="text-sm text-destructive-text">{errors.categoryId.message}</p>}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="pf-price">Цена, {currencySymbol(shop.currency)}</Label>
        <Input
          id="pf-price"
          className="max-lg:h-11"
          inputMode="decimal"
          aria-invalid={!!errors.price}
          {...form.register('price')}
          data-testid="product-price-input"
        />
        {errors.price ? (
          <p className="text-sm text-destructive-text">{errors.price.message}</p>
        ) : (
          <p className="text-xs text-muted-foreground">Одна цена для всех вкусов и цветов товара.</p>
        )}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="pf-discount">
          Цена со скидкой, {currencySymbol(shop.currency)} <span className="font-normal text-muted-foreground">— необязательно</span>
        </Label>
        <Input
          id="pf-discount"
          className="max-lg:h-11"
          inputMode="decimal"
          placeholder="Без скидки"
          aria-invalid={!!errors.discountPrice}
          aria-describedby="pf-discount-hint"
          {...form.register('discountPrice')}
          data-testid="product-discount-input"
        />
        {errors.discountPrice ? (
          <p className="text-sm text-destructive-text" data-testid="product-discount-error">
            {errors.discountPrice.message}
          </p>
        ) : previewPrice !== null && isValidDiscount(previewPrice, previewDiscount) ? (
          <p id="pf-discount-hint" className="text-xs text-muted-foreground" data-testid="product-discount-preview">
            На витрине: <span className="font-semibold text-emerald-400">{formatMoney(previewDiscount, shop.currency)}</span>{' '}
            <s>{formatMoney(previewPrice, shop.currency)}</s>
          </p>
        ) : (
          <p id="pf-discount-hint" className="text-xs text-muted-foreground">
            Покупатель увидит её вместо обычной цены, а обычная будет зачёркнута. Оставьте поле пустым, если скидки нет.
          </p>
        )}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="pf-sort">Порядок</Label>
        <Input id="pf-sort" className="max-lg:h-11" inputMode="numeric" {...form.register('sortOrder')} />
      </div>
      <div className="flex items-center gap-6 md:pt-6">
        <Controller
          control={form.control}
          name="isPublished"
          render={({ field }) => (
            <label className="flex min-h-11 items-center gap-2 text-sm lg:min-h-0">
              <Switch checked={field.value} onCheckedChange={field.onChange} /> Опубликован
            </label>
          )}
        />
      </div>
    </div>
  );
}
