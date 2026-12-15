import { MagnifyingGlassIcon } from '@phosphor-icons/react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

/**
 * The search field over a list of shops. On a phone it is 44 px high (the font is already 16 px there, so iOS does not zoom);
 * `className` is for the label that wraps the field, `inputClassName` for the field itself (a page that wants 44 px everywhere).
 */
export function ShopSearchInput({
  value,
  onChange,
  placeholder = 'Название или slug',
  className,
  inputClassName,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  className?: string;
  inputClassName?: string;
}) {
  return (
    <label className={cn('relative w-full sm:ml-auto sm:w-72', className)}>
      <MagnifyingGlassIcon aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        type="search"
        aria-label="Поиск магазинов"
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cn('pl-8 max-sm:h-11', inputClassName)}
      />
    </label>
  );
}
