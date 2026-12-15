import { ArrowLeftIcon, ArrowRightIcon, StarIcon, TrashIcon } from '@phosphor-icons/react';
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { ImageValidationError, prepareImage } from '../media';
import { MAX_DRAFT_PHOTOS } from '../product-draft';
import { AddPhotoTile, PHOTO_GRID, PhotoTile } from './PhotoTiles';

/** A photo of the draft: checked and compressed, shown from memory; it reaches the storage only when the product is created. */
export interface DraftImage {
  key: string;
  file: File;
  /** An object URL of `file`; released when the photo is removed and when the form goes away. */
  url: string;
}

let seq = 0;
const nextKey = () => `img${++seq}`;

/**
 * Photos of a new product, before it exists: tiles (the first is «Главное»), a tap selects one and the bar under the
 * tiles moves it, makes it the main one or removes it (a tile is too small for four 44 px buttons on a phone).
 */
export function DraftPhotos({
  images,
  setImages,
  disabled = false,
}: {
  images: DraftImage[];
  setImages: Dispatch<SetStateAction<DraftImage[]>>;
  disabled?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);

  // Object URLs are released when the form goes away (the list at that moment, not the one of the first render).
  const latest = useRef(images);
  useEffect(() => {
    latest.current = images;
  });
  useEffect(() => () => latest.current.forEach((i) => URL.revokeObjectURL(i.url)), []);

  const add = async (files: FileList | null) => {
    const list = files ? Array.from(files) : [];
    if (list.length === 0) return;
    setBusy(true);
    try {
      const room = MAX_DRAFT_PHOTOS - latest.current.length;
      if (list.length > room) toast.error(`Не больше ${MAX_DRAFT_PHOTOS} фото: лишние не добавлены.`);
      const added: DraftImage[] = [];
      for (const file of list.slice(0, Math.max(room, 0))) {
        try {
          const prepared = await prepareImage(file, 'product');
          added.push({ key: nextKey(), file: prepared, url: URL.createObjectURL(prepared) });
        } catch (e) {
          toast.error(e instanceof ImageValidationError ? e.message : e instanceof Error ? e.message : 'Не удалось подготовить изображение.');
        }
      }
      if (added.length) setImages((prev) => [...prev, ...added].slice(0, MAX_DRAFT_PHOTOS));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  const index = selected === null ? -1 : images.findIndex((i) => i.key === selected);
  const move = (from: number, to: number) =>
    setImages((prev) => {
      const next = [...prev];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item!);
      return next;
    });
  const remove = (key: string) => {
    const gone = images.find((i) => i.key === key);
    if (gone) URL.revokeObjectURL(gone.url);
    setImages((prev) => prev.filter((i) => i.key !== key));
    setSelected(null);
  };

  return (
    <div className="space-y-3">
      <ul className={PHOTO_GRID} data-testid="draft-photos">
        {images.map((img, i) => (
          <li key={img.key} className="min-w-0" data-testid="draft-photo">
            <PhotoTile
              src={img.url}
              label={`Фото ${i + 1}${i === 0 ? ', главное' : ''}`}
              primary={i === 0}
              selected={img.key === selected}
              disabled={disabled}
              onClick={() => setSelected((s) => (s === img.key ? null : img.key))}
            />
          </li>
        ))}
        {images.length < MAX_DRAFT_PHOTOS && (
          <li className="min-w-0">
            <AddPhotoTile busy={busy} disabled={disabled} onClick={() => input.current?.click()} />
          </li>
        )}
      </ul>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        tabIndex={-1}
        className="sr-only"
        aria-label="Добавить фото: выбрать файлы"
        onChange={(e) => void add(e.target.files)}
      />
      {index >= 0 && !disabled && (
        <div role="toolbar" aria-label={`Фото ${index + 1}`} className="flex flex-wrap items-center gap-2" data-testid="draft-photo-toolbar">
          {index > 0 && (
            <Button type="button" variant="outline" className="max-lg:h-11" onClick={() => move(index, 0)}>
              <StarIcon aria-hidden /> Сделать главным
            </Button>
          )}
          <Button type="button" variant="outline" size="icon" className="max-lg:size-11" aria-label={`Поднять фото ${index + 1}`} disabled={index === 0} onClick={() => move(index, index - 1)}>
            <ArrowLeftIcon aria-hidden />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="max-lg:size-11"
            aria-label={`Опустить фото ${index + 1}`}
            disabled={index === images.length - 1}
            onClick={() => move(index, index + 1)}
          >
            <ArrowRightIcon aria-hidden />
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="text-destructive-text hover:text-destructive-text max-lg:h-11"
            onClick={() => remove(images[index]!.key)}
          >
            <TrashIcon aria-hidden /> Удалить фото
          </Button>
        </div>
      )}
    </div>
  );
}
