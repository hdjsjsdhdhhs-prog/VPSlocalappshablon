import { ArrowLeftIcon, ArrowRightIcon, StarIcon, TrashIcon, UploadSimpleIcon } from '@phosphor-icons/react';
import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { publicImageUrl, type Tables } from '@/lib/supabase';
import { addProductImage, deleteProductImage, setPrimaryImage, updateProductImage } from '../api';
import { ImageValidationError, prepareImage, removeImageIfUnused, uploadShopImage } from '../media';
import { AddPhotoTile, PHOTO_GRID, PhotoTile } from './PhotoTiles';

type Img = Tables<'product_images'>;

const MAX_PHOTOS = 10;

/**
 * The photos of an existing product: tiles (the main one is marked «Главное»), a tap selects one and the bar under the
 * tiles acts on it. Every action is made at once, as before: it is written to the storage and the database as soon as it
 * is done (no draft, no «Сохранить»).
 */
export function ProductImagesEditor({
  shopId,
  productId,
  productName,
  images,
  queryKey,
}: {
  shopId: string;
  productId: string;
  productName: string;
  images: Img[];
  queryKey: readonly unknown[];
}) {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: queryKey as unknown[] });
  const sorted = [...images].sort((a, b) => a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at));
  const addInput = useRef<HTMLInputElement>(null);
  const replaceInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const index = selected === null ? -1 : sorted.findIndex((i) => i.id === selected);
  const current = index >= 0 ? sorted[index]! : null;

  /** Pick → validate → compress (WebP) → `onUpload`, with the messages every photo picker of the admin gives. */
  const upload = async (file: File | undefined, input: HTMLInputElement | null, onUpload: (prepared: File) => Promise<void>) => {
    if (!file) return;
    setBusy(true);
    try {
      await onUpload(await prepareImage(file, 'product'));
      toast.success('Изображение сохранено');
    } catch (e) {
      toast.error(e instanceof ImageValidationError ? e.message : e instanceof Error ? e.message : 'Ошибка загрузки');
    } finally {
      setBusy(false);
      if (input) input.value = '';
    }
  };

  const move = async (from: number, dir: -1 | 1) => {
    const a = sorted[from];
    const b = sorted[from + dir];
    if (!a || !b) return;
    try {
      await updateProductImage(a.id, { sort_order: b.sort_order === a.sort_order ? a.sort_order + dir : b.sort_order });
      await updateProductImage(b.id, { sort_order: a.sort_order });
      await refresh();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const makePrimary = async (img: Img) => {
    try {
      await setPrimaryImage(productId, img.id);
      await refresh();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const remove = async (img: Img) => {
    setBusy(true);
    try {
      await deleteProductImage(img.id);
      await removeImageIfUnused(shopId, img.storage_path);
      setSelected(null);
      await refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Ошибка');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3" data-testid="product-photos">
      <ul className={PHOTO_GRID}>
        {sorted.map((img, i) => (
          <li key={img.id} className="min-w-0" data-testid="product-image-row">
            <PhotoTile
              src={publicImageUrl(img.storage_path)}
              label={`Фото ${i + 1}${img.is_primary ? ', главное' : ''}`}
              primary={img.is_primary}
              selected={img.id === selected}
              onClick={() => setSelected((s) => (s === img.id ? null : img.id))}
            />
          </li>
        ))}
        {sorted.length < MAX_PHOTOS && (
          <li className="min-w-0">
            <AddPhotoTile busy={busy} onClick={() => addInput.current?.click()} />
          </li>
        )}
      </ul>
      <input
        ref={addInput}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        tabIndex={-1}
        className="sr-only"
        aria-label="Новое фото: выбрать файл"
        onChange={(e) =>
          void upload(e.target.files?.[0], addInput.current, async (file) => {
            const path = await uploadShopImage(shopId, 'product', productId, file);
            const nextOrder = sorted.reduce((m, x) => Math.max(m, x.sort_order), -1) + 1;
            await addProductImage(shopId, productId, path, nextOrder, sorted.length === 0, productName);
            await refresh();
          })
        }
      />
      <input
        ref={replaceInput}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        tabIndex={-1}
        className="sr-only"
        aria-label="Заменить фото: выбрать файл"
        onChange={(e) =>
          void upload(e.target.files?.[0], replaceInput.current, async (file) => {
            if (!current) return;
            const old = current.storage_path;
            const path = await uploadShopImage(shopId, 'product', productId, file);
            await updateProductImage(current.id, { storage_path: path });
            await removeImageIfUnused(shopId, old);
            await refresh();
          })
        }
      />
      {current && (
        <div role="toolbar" aria-label={`Фото ${index + 1}`} className="flex flex-wrap items-center gap-2" data-testid="product-photo-toolbar">
          <Button type="button" variant="outline" className="max-lg:h-11" disabled={busy} onClick={() => replaceInput.current?.click()}>
            <UploadSimpleIcon aria-hidden /> Заменить
          </Button>
          {!current.is_primary && (
            <Button type="button" variant="outline" className="max-lg:h-11" onClick={() => void makePrimary(current)}>
              <StarIcon aria-hidden /> Сделать главным
            </Button>
          )}
          <Button type="button" variant="outline" size="icon" className="max-lg:size-11" aria-label={`Поднять фото ${index + 1}`} disabled={index === 0} onClick={() => void move(index, -1)}>
            <ArrowLeftIcon aria-hidden />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="max-lg:size-11"
            aria-label={`Опустить фото ${index + 1}`}
            disabled={index === sorted.length - 1}
            onClick={() => void move(index, 1)}
          >
            <ArrowRightIcon aria-hidden />
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="text-destructive-text hover:text-destructive-text max-lg:h-11"
            disabled={busy}
            onClick={() => void remove(current)}
          >
            <TrashIcon aria-hidden /> Удалить фото
          </Button>
        </div>
      )}
    </div>
  );
}
