import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as Api from '../api';
import type { AdminProduct } from '../api';
import { ProductImagesEditor } from './ProductImagesEditor';

const api = vi.hoisted(() => ({ addProductImage: vi.fn(), deleteProductImage: vi.fn(), setPrimaryImage: vi.fn(), updateProductImage: vi.fn() }));
vi.mock('../api', async (importOriginal) => ({ ...(await importOriginal<typeof Api>()), ...api }));
const media = vi.hoisted(() => ({ prepareImage: vi.fn(), uploadShopImage: vi.fn(), removeImageIfUnused: vi.fn() }));
vi.mock('../media', () => ({ ImageValidationError: class extends Error {}, ...media }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));

type Img = AdminProduct['product_images'][number];
const img = (n: number, over: Partial<Img> = {}): Img =>
  ({
    id: `i${n}`,
    shop_id: 'shop',
    product_id: 'p1',
    storage_path: `shop/product/p1/${n}.webp`,
    is_primary: n === 1,
    sort_order: n,
    alt_text: 'Товар',
    seed_key: null,
    created_at: `2026-10-0${n}T00:00:00Z`,
    ...over,
  }) as Img;

const THREE = [img(1), img(2), img(3)];
const file = (name: string) => new File([name], name, { type: 'image/webp' });

function renderEditor(images: Img[] = THREE) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ProductImagesEditor shopId="shop" productId="p1" productName="Чай улун" images={images} queryKey={['admin', 'shop', 'shop', 'product', 'p1']} />
    </QueryClientProvider>,
  );
}
const tile = (n: number, primary = false) => screen.getByRole('button', { name: `Фото ${n}${primary ? ', главное' : ''}` });
const toolbar = () => screen.getByRole('toolbar');

beforeEach(() => {
  vi.clearAllMocks();
  Object.values(api).forEach((m) => m.mockReset().mockResolvedValue({}));
  media.prepareImage.mockReset().mockImplementation(async (f: File) => f);
  media.uploadShopImage.mockReset().mockImplementation(async (_s: string, _e: string, _id: string, f: File) => `shop/product/p1/${f.name}`);
  media.removeImageIfUnused.mockReset().mockResolvedValue(undefined);
});

describe('ProductImagesEditor: tiles', () => {
  it('a tile per photo in the order of the server, the main one marked; no bar until one is chosen', () => {
    renderEditor([img(3), img(1), img(2)]);
    expect(screen.getAllByTestId('product-image-row')).toHaveLength(3);
    expect(tile(1, true)).toBeInTheDocument();
    expect(screen.getByText('Главное')).toBeInTheDocument();
    expect(screen.getAllByTestId('product-image-row').map((li) => li.querySelector('img')!.getAttribute('src')!.split('/').at(-1))).toEqual(['1.webp', '2.webp', '3.webp']);
    expect(screen.queryByRole('toolbar')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Добавить фото' })).toBeInTheDocument();
  });

  it('a tap chooses a photo and the bar names it; a second tap lets it go', async () => {
    const user = userEvent.setup();
    renderEditor();
    await user.click(tile(2));
    expect(tile(2)).toHaveAttribute('aria-pressed', 'true');
    expect(toolbar()).toHaveAccessibleName('Фото 2');
    for (const name of ['Заменить', 'Сделать главным', 'Поднять фото 2', 'Опустить фото 2', 'Удалить фото']) expect(screen.getByRole('button', { name })).toBeInTheDocument();
    await user.click(tile(2));
    expect(screen.queryByRole('toolbar')).not.toBeInTheDocument();
  });

  it('the main photo is not offered «Сделать главным»; the first cannot go up, the last cannot go down', async () => {
    const user = userEvent.setup();
    renderEditor();
    await user.click(tile(1, true));
    expect(screen.queryByRole('button', { name: 'Сделать главным' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Поднять фото 1' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Опустить фото 1' })).toBeEnabled();
    await user.click(tile(3));
    expect(screen.getByRole('button', { name: 'Опустить фото 3' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Поднять фото 3' })).toBeEnabled();
  });

  it('the bar has a 44 px target for every action up to 1024', async () => {
    const user = userEvent.setup();
    renderEditor();
    await user.click(tile(2));
    for (const name of ['Заменить', 'Сделать главным', 'Удалить фото']) expect(screen.getByRole('button', { name }).className).toMatch(/max-lg:h-11/);
    for (const name of ['Поднять фото 2', 'Опустить фото 2']) expect(screen.getByRole('button', { name }).className).toMatch(/max-lg:size-11/);
  });
});

describe('ProductImagesEditor: the main photo, the order, removal', () => {
  it('«Сделать главным» makes that photo the main one', async () => {
    const user = userEvent.setup();
    renderEditor();
    await user.click(tile(3));
    await user.click(screen.getByRole('button', { name: 'Сделать главным' }));
    await waitFor(() => expect(api.setPrimaryImage).toHaveBeenCalledWith('p1', 'i3'));
  });

  it('«Поднять фото» swaps the order of the photo and the one before it', async () => {
    const user = userEvent.setup();
    renderEditor();
    await user.click(tile(2));
    await user.click(screen.getByRole('button', { name: 'Поднять фото 2' }));
    await waitFor(() => expect(api.updateProductImage).toHaveBeenCalledTimes(2));
    expect(api.updateProductImage.mock.calls).toEqual([
      ['i2', { sort_order: 1 }],
      ['i1', { sort_order: 2 }],
    ]);
  });

  it('«Опустить фото» swaps with the next one; equal orders are told apart', async () => {
    const user = userEvent.setup();
    renderEditor([img(1, { sort_order: 0 }), img(2, { sort_order: 0 })]);
    await user.click(tile(1, true));
    await user.click(screen.getByRole('button', { name: 'Опустить фото 1' }));
    await waitFor(() => expect(api.updateProductImage).toHaveBeenCalledTimes(2));
    expect(api.updateProductImage.mock.calls).toEqual([
      ['i1', { sort_order: 1 }],
      ['i2', { sort_order: 0 }],
    ]);
  });

  it('a failure while moving is reported', async () => {
    const user = userEvent.setup();
    api.updateProductImage.mockRejectedValue(new Error('сеть пропала'));
    renderEditor();
    await user.click(tile(2));
    await user.click(screen.getByRole('button', { name: 'Поднять фото 2' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('сеть пропала'));
  });

  it('«Удалить фото» removes the row and the file when nothing else uses it, and lets the selection go', async () => {
    const user = userEvent.setup();
    renderEditor();
    await user.click(tile(2));
    await user.click(screen.getByRole('button', { name: 'Удалить фото' }));
    await waitFor(() => expect(api.deleteProductImage).toHaveBeenCalledWith('i2'));
    expect(media.removeImageIfUnused).toHaveBeenCalledWith('shop', 'shop/product/p1/2.webp');
    await waitFor(() => expect(screen.queryByRole('toolbar')).not.toBeInTheDocument());
  });

  it('a failed removal is reported and the photo stays chosen', async () => {
    const user = userEvent.setup();
    api.deleteProductImage.mockRejectedValue(new Error('нет прав'));
    renderEditor();
    await user.click(tile(2));
    await user.click(screen.getByRole('button', { name: 'Удалить фото' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('нет прав'));
    expect(media.removeImageIfUnused).not.toHaveBeenCalled();
    expect(tile(2)).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('ProductImagesEditor: upload and replace', () => {
  it('a new photo: checked, uploaded to the product folder, added after the last one and not main when there are others', async () => {
    const user = userEvent.setup();
    renderEditor();
    await user.upload(screen.getByLabelText('Новое фото: выбрать файл'), file('new.webp'));
    await waitFor(() => expect(api.addProductImage).toHaveBeenCalledTimes(1));
    expect(media.prepareImage).toHaveBeenCalledWith(expect.any(File), 'product');
    expect(media.uploadShopImage).toHaveBeenCalledWith('shop', 'product', 'p1', expect.any(File));
    expect(api.addProductImage).toHaveBeenCalledWith('shop', 'p1', 'shop/product/p1/new.webp', 4, false, 'Чай улун');
    expect(toast.success).toHaveBeenCalledWith('Изображение сохранено');
  });

  it('the first photo of a product is its main one', async () => {
    const user = userEvent.setup();
    renderEditor([]);
    await user.upload(screen.getByLabelText('Новое фото: выбрать файл'), file('first.webp'));
    await waitFor(() => expect(api.addProductImage).toHaveBeenCalledWith('shop', 'p1', 'shop/product/p1/first.webp', 0, true, 'Чай улун'));
  });

  it('a file that cannot be used is reported and nothing is uploaded', async () => {
    const user = userEvent.setup();
    const { ImageValidationError } = await import('../media');
    media.prepareImage.mockRejectedValueOnce(new ImageValidationError('Файл больше 10 МБ.'));
    renderEditor();
    await user.upload(screen.getByLabelText('Новое фото: выбрать файл'), file('big.webp'));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Файл больше 10 МБ.'));
    expect(media.uploadShopImage).not.toHaveBeenCalled();
    expect(api.addProductImage).not.toHaveBeenCalled();
  });

  it('«Заменить» puts the new file into the same row and removes the old file when unused', async () => {
    const user = userEvent.setup();
    renderEditor();
    await user.click(tile(2));
    await user.upload(screen.getByLabelText('Заменить фото: выбрать файл'), file('again.webp'));
    await waitFor(() => expect(api.updateProductImage).toHaveBeenCalledTimes(1));
    expect(media.uploadShopImage).toHaveBeenCalledWith('shop', 'product', 'p1', expect.any(File));
    expect(api.updateProductImage).toHaveBeenCalledWith('i2', { storage_path: 'shop/product/p1/again.webp' });
    expect(media.removeImageIfUnused).toHaveBeenCalledWith('shop', 'shop/product/p1/2.webp');
    expect(api.addProductImage).not.toHaveBeenCalled();
  });
});

describe('ProductImagesEditor: at most ten', () => {
  it('with nine photos there is room; with ten the «Добавить фото» tile is gone', () => {
    const nine = Array.from({ length: 9 }, (_, i) => img(i + 1));
    renderEditor(nine);
    expect(screen.getByRole('button', { name: 'Добавить фото' })).toBeInTheDocument();
  });

  it('ten photos: no way to add an eleventh', () => {
    renderEditor(Array.from({ length: 10 }, (_, i) => img(i + 1)));
    expect(screen.getAllByTestId('product-image-row')).toHaveLength(10);
    expect(screen.queryByRole('button', { name: 'Добавить фото' })).not.toBeInTheDocument();
  });
});
