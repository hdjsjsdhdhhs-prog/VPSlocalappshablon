import { Link } from 'react-router';
import { ProductImage } from '@/components/product-image';
import { Badge } from '@/components/ui/badge';
import { formatMoney } from '@/domain/money';
import { cn } from '@/lib/utils';
import type { AdminProduct } from '../api';
import { StatusChip } from '../hub/StatusChip';
import { outOfStockVariantCount, productStatus, productStock } from '../products-view';

/** Columns of the list from 1024: photo · name (the category under it) · price · stock · status. */
const COLUMNS = 'lg:grid-cols-[3rem_minmax(0,1fr)_8rem_10.5rem_9rem]';

/** Titles of the columns; read by nobody (every cell says what it is), so hidden from assistive tech. Only from 1024. */
export function ProductsListHeader() {
  return (
    <div aria-hidden data-testid="products-list-header" className={cn('hidden gap-x-4 px-[13px] pb-1 text-xs font-medium text-muted-foreground lg:grid', COLUMNS)}>
      <span>Фото</span>
      <span>Название</span>
      <span className="text-right">Цена</span>
      <span className="text-right">Остаток</span>
      <span>Статус</span>
    </div>
  );
}

const STATUS_LABEL = { published: 'Опубликован', hidden: 'Скрыт', archived: 'Архив' } as const;

/**
 * One product. A single list serves both widths, so there is one element per testid: a card up to 1024 (photo at the
 * left, name, category and a row of price, stock and chips at the right), a row of five columns from it.
 * The name is the only link; it is stretched over the whole card (`after:absolute`), so the whole card is a target.
 */
export function ProductRow({
  product: p,
  categoryName,
  currency,
  listSearch = '',
  breakdown,
}: {
  product: AdminProduct;
  categoryName: string | undefined;
  currency: string;
  /** The address parameters of the list (`?category=…&sort=…`): the card hands them back, so «← Все товары» returns to this very view. */
  listSearch?: string;
  /**
   * A shop with warehouses, «Все склады»: the line under the stock, «по складам: 40 · 14 · 0». `text` is shown, `full` (every warehouse
   * with its name) is the title and the accessible name. Without it (or with an empty `text`) the row is the same as it always was.
   */
  breakdown?: { text: string; full: string };
}) {
  const primary = [...p.product_images].sort((a, b) => Number(b.is_primary) - Number(a.is_primary) || a.sort_order - b.sort_order)[0];
  const status = productStatus(p);
  const activeVariants = p.product_variants.filter((v) => v.is_active).length;
  const out = outOfStockVariantCount(p);
  return (
    <li
      data-testid="admin-product"
      data-status={status}
      className={cn(
        'relative grid min-w-0 grid-cols-[4rem_minmax(0,1fr)] gap-x-3 gap-y-1 rounded-lg border bg-card p-3 transition-colors hover:border-foreground/30 has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-ring lg:items-center lg:gap-x-4 lg:py-2',
        COLUMNS,
      )}
    >
      <ProductImage path={primary?.storage_path} alt={p.name} className="row-span-3 size-16 rounded-md lg:row-span-1 lg:size-12" sizes="64px" />
      <div className="min-w-0">
        <Link
          to={p.id}
          state={{ listSearch }}
          title={p.name}
          data-testid="admin-product-link"
          // Up to 1024 the link itself is ≥ 44 px high (padding, cancelled by the negative margin: nothing moves); the name is
          // clamped inside it, so a third line does not show in the padding.
          className="block outline-hidden after:absolute after:inset-0 after:rounded-lg hover:underline max-lg:-my-2.5 max-lg:py-2.5"
        >
          <span className="line-clamp-2 font-medium break-words">{p.name}</span>
        </Link>
        <p className="truncate text-[13px] text-muted-foreground">{categoryName ?? '—'}</p>
      </div>
      <div className="col-start-2 flex flex-wrap items-center gap-x-3 gap-y-1 lg:contents">
        <span data-testid="admin-product-price" className="font-semibold tabular-nums lg:justify-self-end lg:text-right">
          {p.discount_price_minor != null ? (
            <>
              <span className="text-success">{formatMoney(p.discount_price_minor, currency)}</span>{' '}
              <s className="text-xs font-normal text-muted-foreground">{formatMoney(p.base_price_minor, currency)}</s>
            </>
          ) : (
            formatMoney(p.base_price_minor, currency)
          )}
        </span>
        <span data-testid="admin-product-stock" className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm lg:flex-col lg:items-end lg:justify-self-end">
          {p.product_variants.length === 0 ? (
            <span className="text-[13px] text-muted-foreground">вариантов нет</span>
          ) : (
            <span className="tabular-nums text-muted-foreground">{productStock(p)} шт.</span>
          )}
          {out > 0 && (
            // From 1024 the column is wide enough for the longest text on one line; on a card it wraps as before.
            <StatusChip className="lg:whitespace-nowrap" status={{ tone: 'warn', text: out === activeVariants ? 'Нет в наличии' : `${out} вар. нет в наличии` }} />
          )}
          {breakdown?.text && (
            // On a card a line of its own under the number and the chip; in the column of the table under them, to the right.
            // The digits alone say little: the picture of them is named after every warehouse (title and accessible name).
            <span
              role="img"
              aria-label={breakdown.full}
              title={breakdown.full}
              data-testid="admin-product-breakdown"
              className="basis-full text-[13px] leading-snug break-words text-muted-foreground tabular-nums lg:text-right"
            >
              {breakdown.text}
            </span>
          )}
        </span>
        {status === 'published' ? (
          <Badge variant="outline" data-testid="admin-product-status" className="max-lg:hidden">
            {STATUS_LABEL.published}
          </Badge>
        ) : (
          <Badge variant={status === 'hidden' ? 'secondary' : 'outline'} data-testid="admin-product-status">
            {STATUS_LABEL[status]}
          </Badge>
        )}
      </div>
    </li>
  );
}
