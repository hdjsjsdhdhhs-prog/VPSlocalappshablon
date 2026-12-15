import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useAdminShop } from '../admin-context';
import { saveProductWithPrice, type AdminProduct } from '../api';
import { productFormDefaults, productFormSchema, toProductInput, type ProductFormOutput, type ProductFormValues } from '../product-form';
import { useSaveBar } from '../save-bar';
import { ProductMainFields } from './ProductMainFields';

/**
 * The card of an existing product: the main fields saved by the save bar of the shell («Сохранить»), like every other form
 * of the admin. The variants and the photos below it save at once, each action on its own.
 * `leaving`: the page is being left (the product was deleted): unsaved edits of a deleted product are not worth a question.
 */
export function EditProductForm({ product, leaving = false }: { product: AdminProduct; leaving?: boolean }) {
  const shop = useAdminShop();
  const qc = useQueryClient();
  const form = useForm<ProductFormValues, unknown, ProductFormOutput>({ resolver: zodResolver(productFormSchema), defaultValues: productFormDefaults(product) });
  const { isDirty } = form.formState;

  const save = async () => {
    const fieldsOk = await form.trigger();
    const parsed = productFormSchema.safeParse(form.getValues());
    if (!fieldsOk || !parsed.success) {
      // The bar looks for the first invalid field right after this rejection: let the page draw the marks first.
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      throw new Error('Проверьте выделенные поля');
    }
    // One price per product: saving it also clears any per-variant price, so every variant sells at it.
    await saveProductWithPrice(product.id, toProductInput(parsed.data));
    await qc.invalidateQueries({ queryKey: ['admin', 'shop', shop.id] });
    await qc.invalidateQueries({ queryKey: ['shop', shop.id] });
    form.reset(parsed.data);
  };

  useSaveBar({ dirty: isDirty && !leaving, onSave: save, onReset: () => form.reset(), saveLabel: 'Сохранить' });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Карточка товара</CardTitle>
      </CardHeader>
      <CardContent>
        <form noValidate onSubmit={(e) => e.preventDefault()} aria-label="Карточка товара">
          <ProductMainFields form={form} />
        </form>
      </CardContent>
    </Card>
  );
}
