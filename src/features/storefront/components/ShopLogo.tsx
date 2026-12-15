import { publicImageUrl } from '@/lib/supabase';
import { cn } from '@/lib/utils';

export function ShopLogo({
  name,
  path,
  className,
  'data-testid': testId,
}: {
  name: string;
  path: string | null;
  className?: string;
  'data-testid'?: string;
}) {
  const url = publicImageUrl(path);
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');
  return url ? (
    <img src={url} alt={`Логотип ${name}`} data-testid={testId} className={cn('size-12 rounded-(--sf-radius-card) object-cover', className)} />
  ) : (
    <span
      aria-hidden
      data-testid={testId}
      className={cn(
        'flex size-12 items-center justify-center rounded-(--sf-radius-card) bg-primary text-lg font-bold text-primary-foreground',
        className,
      )}
    >
      {initials}
    </span>
  );
}
