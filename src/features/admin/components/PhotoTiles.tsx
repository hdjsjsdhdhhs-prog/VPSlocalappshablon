import { PlusIcon } from '@phosphor-icons/react';
import { cn } from '@/lib/utils';

/** Photos are tiles, three in a row on a phone: shared by the draft of a new product and the editor of an existing one. */
export const PHOTO_GRID = 'grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-5';

const TILE = 'relative aspect-square min-w-0 overflow-hidden rounded-lg border outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50';

/** A photo: the picture, «Главное» across its bottom when it is the main one; a tap selects it (the bar under the tiles acts on it). */
export function PhotoTile({
  src,
  label,
  primary,
  selected,
  disabled,
  onClick,
}: {
  src: string | null;
  /** The accessible name («Фото 2», «Фото 1, главное»). */
  label: string;
  primary: boolean;
  selected: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={selected}
      aria-label={label}
      onClick={onClick}
      className={cn(TILE, 'block w-full bg-muted', selected ? 'border-ring ring-2 ring-ring' : 'border-border')}
    >
      {src && <img src={src} alt="" className="size-full object-cover" />}
      {primary && <span className="absolute inset-x-0 bottom-0 bg-background/80 px-1 py-0.5 text-center text-xs font-medium">Главное</span>}
    </button>
  );
}

/** The last tile while there is room: «Добавить фото». */
export function AddPhotoTile({ busy, disabled, onClick }: { busy: boolean; disabled?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      disabled={disabled || busy}
      onClick={onClick}
      className={cn(TILE, 'flex w-full flex-col items-center justify-center gap-1 border-dashed text-muted-foreground hover:bg-accent/50')}
    >
      <PlusIcon aria-hidden className="size-6" />
      <span className="px-1 text-center text-xs leading-tight">{busy ? 'Подготовка…' : 'Добавить фото'}</span>
    </button>
  );
}
