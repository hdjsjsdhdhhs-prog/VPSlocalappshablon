import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as Api from '../api';
import type { AdminVariant } from '../api';
import { CatalogDeleteError } from '../api';
import { VariantsEditor } from './VariantsEditor';

const api = vi.hoisted(() => ({ createVariant: vi.fn(), updateVariant: vi.fn(), setVariantStock: vi.fn(), deleteVariant: vi.fn() }));
vi.mock('../api', async (importOriginal) => ({ ...(await importOriginal<typeof Api>()), ...api }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));

// Radix Switch measures itself with ResizeObserver, which jsdom does not provide.
beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

const variant = (id: string, over: Partial<AdminVariant> = {}): AdminVariant =>
  ({
    id,
    shop_id: 'shop',
    product_id: 'p1',
    flavor: null,
    color: null,
    sku: null,
    price_override_minor: null,
    stock_quantity: 5,
    stock_status: 'in_stock',
    is_active: true,
    sort_order: 0,
    seed_key: null,
    created_at: '2026-10-01T00:00:00Z',
    updated_at: '2026-10-01T00:00:00Z',
    ...over,
  }) as AdminVariant;

const VARIANTS = [
  variant('a', { flavor: 'Мята', sku: 'MT-1', stock_quantity: 12, sort_order: 1 }),
  variant('b', { flavor: 'Манго', color: 'Красный', stock_quantity: 0, sort_order: 2 }),
  variant('c', { flavor: 'Ваниль', stock_quantity: 3, is_active: false, sort_order: 3 }),
];

function renderEditor(variants: AdminVariant[] = VARIANTS) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <VariantsEditor shopId="shop" productId="p1" variants={variants} queryKey={['admin', 'shop', 'shop', 'product', 'p1']} />
    </QueryClientProvider>,
  );
}
const rows = () => screen.getAllByTestId('variant-row');

beforeEach(() => {
  vi.clearAllMocks();
  Object.values(api).forEach((m) => m.mockReset());
});

describe('VariantsEditor: what is on the screen', () => {
  it('a row per variant in the order of the server, each a named group with its own fields; one more row for a new variant; no table', () => {
    renderEditor();
    expect(rows()).toHaveLength(3);
    expect(screen.getByRole('group', { name: 'Мята' })).toBe(rows()[0]);
    expect(screen.getByRole('group', { name: 'Манго · Красный' })).toBe(rows()[1]);
    expect(screen.getByRole('group', { name: 'Новый вариант' })).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getByTestId('variants-editor').querySelector('.overflow-x-auto')).toBeNull();

    const first = within(rows()[0]!);
    expect(first.getByLabelText('Вкус')).toHaveValue('Мята');
    expect(first.getByLabelText('Цвет')).toHaveValue('');
    expect(first.getByLabelText('SKU')).toHaveValue('MT-1');
    expect(first.getByTestId('variant-stock')).toHaveValue('12');
    expect(first.getByLabelText('Остаток')).toBe(first.getByTestId('variant-stock'));
    expect(first.getByRole('switch', { name: 'Активен' })).toBeChecked();
    expect(within(rows()[2]!).getByRole('switch', { name: 'Активен' })).not.toBeChecked();
    expect(first.getByTestId('variant-save')).toHaveTextContent('Сохранить');
    expect(first.getByRole('button', { name: 'Удалить вариант Мята' })).toBeInTheDocument();
  });

  it('keeps the names the tests and e2e refer to; a variant has no price anywhere', () => {
    renderEditor();
    for (const name of ['Новый вкус', 'Новый цвет', 'Новый SKU', 'Остаток нового варианта']) expect(screen.getByLabelText(name)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Добавить/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Удалить вариант Манго · Красный' })).toBeInTheDocument();
    expect(screen.queryByLabelText(/цена/i)).not.toBeInTheDocument();
    for (const row of rows()) expect(row.querySelectorAll('input')).toHaveLength(4);
    expect(screen.getByText(/Цена у всех вариантов одна — цена товара/)).toBeInTheDocument();
  });

  it('the row of a variant without flavor and color is «Основной вариант»', () => {
    renderEditor([variant('x')]);
    expect(screen.getByRole('group', { name: 'Основной вариант' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Удалить вариант Основной вариант' })).toBeInTheDocument();
  });
});

describe('VariantsEditor: «Сохранить» of a row', () => {
  it('is off while the row equals the stored one, on after an edit, off again when the edit is undone', async () => {
    const user = userEvent.setup();
    renderEditor();
    const save = within(rows()[0]!).getByTestId('variant-save');
    expect(save).toBeDisabled();
    const sku = within(rows()[0]!).getByLabelText('SKU');
    await user.type(sku, 'X');
    expect(save).toBeEnabled();
    await user.type(sku, '{Backspace}');
    expect(save).toBeDisabled();
    await user.click(within(rows()[0]!).getByRole('switch', { name: 'Активен' }));
    expect(save).toBeEnabled();
  });

  it('writes the row (never a price); the stock only when it changed', async () => {
    const user = userEvent.setup();
    api.updateVariant.mockResolvedValue({});
    renderEditor();
    const row = within(rows()[0]!);
    await user.type(row.getByLabelText('SKU'), '2');
    await user.click(row.getByTestId('variant-save'));
    await waitFor(() => expect(api.updateVariant).toHaveBeenCalledTimes(1));
    expect(api.updateVariant).toHaveBeenCalledWith('a', { flavor: 'Мята', color: null, sku: 'MT-12', is_active: true });
    expect(api.updateVariant.mock.calls[0]![1]).not.toHaveProperty('price_override_minor');
    expect(api.setVariantStock).not.toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith('Вариант сохранён');
  });

  it('a changed stock goes through the stock function, the new number as a number', async () => {
    const user = userEvent.setup();
    api.updateVariant.mockResolvedValue({});
    api.setVariantStock.mockResolvedValue(undefined);
    renderEditor();
    const row = within(rows()[1]!);
    await user.clear(row.getByTestId('variant-stock'));
    await user.type(row.getByTestId('variant-stock'), '2');
    await user.click(row.getByTestId('variant-save'));
    await waitFor(() => expect(api.setVariantStock).toHaveBeenCalledWith('b', 2));
    expect(api.updateVariant).toHaveBeenCalledWith('b', { flavor: 'Манго', color: 'Красный', sku: null, is_active: true });
  });

  it('while it is saving the button shows «…» and is off', async () => {
    const user = userEvent.setup();
    let release!: () => void;
    api.updateVariant.mockImplementation(() => new Promise<void>((r) => (release = r)));
    renderEditor();
    const row = within(rows()[0]!);
    await user.type(row.getByLabelText('SKU'), '2');
    await user.click(row.getByTestId('variant-save'));
    await waitFor(() => expect(row.getByTestId('variant-save')).toHaveTextContent('…'));
    expect(row.getByTestId('variant-save')).toBeDisabled();
    release();
    await waitFor(() => expect(row.getByTestId('variant-save')).toHaveTextContent('Сохранить'));
  });

  it('a duplicate flavor/color from the server is explained in Russian', async () => {
    const user = userEvent.setup();
    api.updateVariant.mockRejectedValue(new Error('duplicate key value violates unique constraint "x"'));
    renderEditor();
    await user.type(within(rows()[0]!).getByLabelText('SKU'), '2');
    await user.click(within(rows()[0]!).getByTestId('variant-save'));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Такое сочетание вкус/цвет уже есть'));
  });

  it('a stock below zero is refused before any call', async () => {
    const user = userEvent.setup();
    renderEditor();
    const row = within(rows()[0]!);
    await user.clear(row.getByTestId('variant-stock'));
    await user.type(row.getByTestId('variant-stock'), '-1');
    await user.click(row.getByTestId('variant-save'));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Не меньше 0'));
    expect(api.updateVariant).not.toHaveBeenCalled();
    expect(api.setVariantStock).not.toHaveBeenCalled();
  });
});

describe('VariantsEditor: delete', () => {
  const open = async (user: ReturnType<typeof userEvent.setup>, name: string) => {
    await user.click(screen.getByRole('button', { name }));
    return screen.findByTestId('variant-delete-dialog');
  };

  it('asks first, names the variant, and removes it on confirm', async () => {
    const user = userEvent.setup();
    api.deleteVariant.mockResolvedValue({ id: 'a', product_id: 'p1', deleted: true });
    renderEditor();
    const dialog = await open(user, 'Удалить вариант Мята');
    expect(dialog).toHaveTextContent('Удалить вариант «Мята»?');
    expect(api.deleteVariant).not.toHaveBeenCalled();
    await user.click(screen.getByTestId('variant-delete-dialog-confirm'));
    await waitFor(() => expect(api.deleteVariant).toHaveBeenCalledWith('a'));
    expect(toast.success).toHaveBeenCalledWith('Вариант удалён');
  });

  it('a variant that is in orders is refused with the reason and «Выключить вариант» instead', async () => {
    const user = userEvent.setup();
    api.deleteVariant.mockRejectedValue(new CatalogDeleteError('variant_has_orders', { orders: 1 }));
    api.updateVariant.mockResolvedValue({});
    renderEditor();
    await open(user, 'Удалить вариант Мята');
    await user.click(screen.getByTestId('variant-delete-dialog-confirm'));
    expect(await screen.findByTestId('variant-delete-dialog-error')).toHaveTextContent('Вариант нельзя удалить: он уже есть в 1 заказе');
    expect(screen.getByTestId('variant-delete-dialog-confirm')).toBeDisabled();
    await user.click(screen.getByTestId('variant-delete-deactivate'));
    await waitFor(() => expect(api.updateVariant).toHaveBeenCalledWith('a', { is_active: false }));
    expect(toast.success).toHaveBeenCalledWith('Вариант выключен');
  });

  it('an already switched off variant is not offered «Выключить вариант» again', async () => {
    const user = userEvent.setup();
    api.deleteVariant.mockRejectedValue(new CatalogDeleteError('variant_has_orders', { orders: 2 }));
    renderEditor();
    await open(user, 'Удалить вариант Ваниль');
    await user.click(screen.getByTestId('variant-delete-dialog-confirm'));
    expect(await screen.findByTestId('variant-delete-dialog-error')).toHaveTextContent('Вариант уже выключен.');
    expect(screen.queryByTestId('variant-delete-deactivate')).not.toBeInTheDocument();
  });

  it('the last variant of a product cannot be removed: the reason is shown, confirm stays off, no alternative', async () => {
    const user = userEvent.setup();
    api.deleteVariant.mockRejectedValue(new CatalogDeleteError('last_variant', {}));
    renderEditor([variant('x', { flavor: 'Мята' })]);
    await open(user, 'Удалить вариант Мята');
    await user.click(screen.getByTestId('variant-delete-dialog-confirm'));
    expect(await screen.findByTestId('variant-delete-dialog-error')).toHaveTextContent('единственный вариант товара');
    expect(screen.getByTestId('variant-delete-dialog-confirm')).toBeDisabled();
    expect(screen.queryByTestId('variant-delete-deactivate')).not.toBeInTheDocument();
  });
});

describe('VariantsEditor: a new variant', () => {
  const fill = async (user: ReturnType<typeof userEvent.setup>, v: { flavor?: string; color?: string; sku?: string; stock?: string }) => {
    if (v.flavor) await user.type(screen.getByLabelText('Новый вкус'), v.flavor);
    if (v.color) await user.type(screen.getByLabelText('Новый цвет'), v.color);
    if (v.sku) await user.type(screen.getByLabelText('Новый SKU'), v.sku);
    if (v.stock) {
      await user.clear(screen.getByLabelText('Остаток нового варианта'));
      await user.type(screen.getByLabelText('Остаток нового варианта'), v.stock);
    }
  };

  it('is created at once, without a price, with its stock; the row is emptied', async () => {
    const user = userEvent.setup();
    api.createVariant.mockResolvedValue({ id: 'n' });
    renderEditor();
    await fill(user, { flavor: 'Персик', color: 'Жёлтый', sku: 'PE-1', stock: '7' });
    await user.click(screen.getByRole('button', { name: /Добавить/ }));
    await waitFor(() => expect(api.createVariant).toHaveBeenCalledTimes(1));
    expect(api.createVariant).toHaveBeenCalledWith('shop', 'p1', { flavor: 'Персик', color: 'Жёлтый', sku: 'PE-1', is_active: true }, 7);
    expect(toast.success).toHaveBeenCalledWith('Вариант добавлен');
    await waitFor(() => expect(screen.getByLabelText('Новый вкус')).toHaveValue(''));
    expect(screen.getByLabelText('Остаток нового варианта')).toHaveValue('0');
  });

  it('a flavor and color that exist already is refused with a message and no call (case does not matter)', async () => {
    const user = userEvent.setup();
    renderEditor();
    await fill(user, { flavor: 'манго', color: 'красный' });
    await user.click(screen.getByRole('button', { name: /Добавить/ }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Такое сочетание вкус/цвет уже есть'));
    expect(api.createVariant).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Новый вкус')).toHaveValue('манго'); // what was typed stays
  });

  it('a stock that is not a whole number from zero is refused with no call', async () => {
    const user = userEvent.setup();
    renderEditor();
    await fill(user, { flavor: 'Персик', stock: '1.5' });
    await user.click(screen.getByRole('button', { name: /Добавить/ }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Целое число'));
    expect(api.createVariant).not.toHaveBeenCalled();
  });

  it('a failure of the server is reported and the typed row stays', async () => {
    const user = userEvent.setup();
    api.createVariant.mockRejectedValue(new Error('сеть пропала'));
    renderEditor();
    await fill(user, { flavor: 'Персик' });
    await user.click(screen.getByRole('button', { name: /Добавить/ }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('сеть пропала'));
    expect(screen.getByLabelText('Новый вкус')).toHaveValue('Персик');
  });
});

describe('VariantsEditor: layout contract (jsdom cannot measure; the classes are what the screenshots rely on)', () => {
  it('a row is a card of two columns up to 768 and columns from it; fields and buttons are 44 px up to 1024', () => {
    renderEditor();
    const row = rows()[0]!;
    expect(row.className).toMatch(/grid-cols-2/);
    expect(row.className).toMatch(/md:grid-cols-\[/);
    expect(within(row).getByLabelText('Вкус').className).toMatch(/max-lg:h-11/);
    expect(within(row).getByTestId('variant-save').className).toMatch(/max-lg:h-11/);
    expect(within(row).getByRole('button', { name: /Удалить вариант/ }).className).toMatch(/size-11/);
    expect(screen.getByRole('button', { name: /Добавить/ }).className).toMatch(/max-lg:h-11/);
    expect(screen.getByRole('button', { name: /Добавить/ }).className).toMatch(/col-span-2/);
  });
});
