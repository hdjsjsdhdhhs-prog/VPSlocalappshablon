import { z } from 'zod';
import { minorToInput, parseMoneyInput } from '@/domain/money';
import { isValidDiscount } from '@/domain/pricing';
import type { AdminProduct, ProductInput } from './api';

/**
 * The main fields of a product (the card of an existing product and the first section of the new one): the same
 * rules and the same texts in both places. One price per product; the discount is optional, positive and below it.
 */
export const productFormSchema = z
  .object({
    name: z.string().trim().min(1, 'Укажите название').max(120),
    description: z.string().max(4000),
    categoryId: z.string().min(1, 'Выберите категорию'),
    price: z.string().refine((v) => parseMoneyInput(v) !== null, 'Цена в формате 1290 или 1290,50'),
    // Optional: empty = no discount. Otherwise a positive price below the regular one (the database checks the same).
    discountPrice: z.string().trim(),
    isPublished: z.boolean(),
    sortOrder: z.coerce.number().int().min(-100000).max(100000),
  })
  .superRefine((v, ctx) => {
    if (v.discountPrice === '') return;
    const discount = parseMoneyInput(v.discountPrice);
    const price = parseMoneyInput(v.price);
    if (discount === null) ctx.addIssue({ code: 'custom', path: ['discountPrice'], message: 'Цена в формате 990 или 990,50' });
    else if (discount <= 0) ctx.addIssue({ code: 'custom', path: ['discountPrice'], message: 'Цена со скидкой должна быть больше нуля' });
    else if (price !== null && !isValidDiscount(price, discount)) {
      ctx.addIssue({ code: 'custom', path: ['discountPrice'], message: 'Цена со скидкой должна быть ниже обычной цены' });
    }
  });

export type ProductFormValues = z.input<typeof productFormSchema>;
export type ProductFormOutput = z.output<typeof productFormSchema>;

/** The values a form starts with: the stored product, or an empty (unpublished) one. */
export function productFormDefaults(product: AdminProduct | null): ProductFormValues {
  return {
    name: product?.name ?? '',
    description: product?.description ?? '',
    categoryId: product?.category_id ?? '',
    price: product ? minorToInput(product.base_price_minor) : '',
    discountPrice: product?.discount_price_minor != null ? minorToInput(product.discount_price_minor) : '',
    isPublished: product?.is_published ?? false,
    sortOrder: product?.sort_order ?? 0,
  };
}

/** What is written to `products` (the values are already validated). */
export function toProductInput(v: ProductFormOutput): ProductInput {
  return {
    name: v.name,
    description: v.description,
    category_id: v.categoryId,
    base_price_minor: parseMoneyInput(v.price)!,
    discount_price_minor: v.discountPrice === '' ? null : parseMoneyInput(v.discountPrice),
    is_published: v.isPublished,
    sort_order: v.sortOrder,
  };
}
