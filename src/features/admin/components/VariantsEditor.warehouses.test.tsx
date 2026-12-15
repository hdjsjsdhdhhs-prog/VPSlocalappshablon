import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';
import { beforeAll, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { queryKeys } from '@/domain/query-keys';
import type { Warehouse, WarehouseStockRow } from '@/domain/warehouses';
import type * as Api from '../api';
import type { AdminVariant } from '../api';
import type * as WarehousesApi from '../warehouses-api';
import { WarehouseError } from '../warehouses-api';
import { VariantsEditor } from './VariantsEditor';

const api = vi.hoisted(() => ({ createVariant: vi.fn(), updateVariant: vi.fn(), setVariantStock: vi.fn(), deleteVariant: vi.fn() }));
const whApi = vi.hoisted(() => ({
  fetchWarehouses: vi.fn(),
  fetchWarehouseStock: vi.fn(),
  setVariantWarehouseStock: vi.fn(),
  addVariantWarehouseStock: vi.fn(),
  transferVariantStock: vi.fn(),
}));
vi.mock('../api', async (importOriginal) => ({ ...(await importOriginal<typeof Api>()), ...api }));
vi.mock('../warehouses-api', async (importOriginal) => ({ ...(await importOriginal<typeof WarehousesApi>()), ...whApi }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.setPointerCapture ??= () => {};
  Element.prototype.releasePointerCapture ??= () => {};
  Element.prototype.scrollIntoView ??= () => {};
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

const wh = (id: string, name: string, sortOrder: number, isActive = true): Warehouse => ({
  id,
  shopId: 'shop',
  name,
  address: null,
  description: null,
  sortOrder,
  isActive,
});
// The server order puts the disabled «Склад в центре» in the middle: the editor must move it to the end.
const WAREHOUSES = [wh('wa', 'Основной склад', 0), wh('wc', 'Склад в центре', 1, false), wh('wb', 'Склад на Заводской', 2)];
const row = (variant_id: string, warehouse_id: string, quantity: number): WarehouseStockRow => ({ variant_id, warehouse_id, quantity });
const STOCK = [row('a', 'wa', 12), row('a', 'wb', 3), row('a', 'wc', 6)];

const VARIANTS = [variant('a', { flavor: 'Мята', stock_quantity: 15, sort_order: 1 }), variant('b', { flavor: 'Манго', stock_quantity: 0, sort_order: 2 })];
const KEY = ['admin', 'shop', 'shop', 'product', 'p1'];

let onOptionOff: Mock<() => void>;

function renderEditor({ multi = true, variants = VARIANTS }: { multi?: boolean; variants?: AdminVariant[] } = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tree = (list: AdminVariant[]) => (
    <QueryClientProvider client={qc}>
      <VariantsEditor shopId="shop" productId="p1" variants={list} queryKey={KEY} multiWarehouse={multi} onOptionOff={onOptionOff} />
    </QueryClientProvider>
  );
  const view = render(tree(variants));
  return { qc, rerender: (list: AdminVariant[]) => view.rerender(tree(list)) };
}
const rows = () => screen.getAllByTestId('variant-row');
const fieldOf = (rowIndex: number, warehouseName: string) => within(rows()[rowIndex]!).getByRole('textbox', { name: new RegExp(`^Остаток: .*, ${warehouseName}$`) });
const readyEditor = async (opts?: Parameters<typeof renderEditor>[0]) => {
  const view = renderEditor(opts);
  await screen.findAllByTestId('stock-block');
  return view;
};

beforeEach(() => {
  vi.clearAllMocks();
  Object.values(api).forEach((m) => m.mockReset());
  Object.values(whApi).forEach((m) => m.mockReset());
  whApi.fetchWarehouses.mockResolvedValue(WAREHOUSES);
  whApi.fetchWarehouseStock.mockResolvedValue(STOCK);
  api.updateVariant.mockResolvedValue({});
  api.createVariant.mockResolvedValue({ id: 'new-variant' });
  whApi.setVariantWarehouseStock.mockResolvedValue({ variantId: 'a', stockQuantity: 0 });
  onOptionOff = vi.fn<() => void>();
});

describe('VariantsEditor with the option off', () => {
  it('asks for no warehouses and no stock, keeps the single «Остаток» field and the old description', () => {
    renderEditor({ multi: false });
    expect(whApi.fetchWarehouses).not.toHaveBeenCalled();
    expect(whApi.fetchWarehouseStock).not.toHaveBeenCalled();
    expect(screen.queryByTestId('stock-block')).not.toBeInTheDocument();
    expect(within(rows()[0]!).getByTestId('variant-stock')).toHaveValue('15');
    expect(screen.getByTestId('variants-editor')).toHaveTextContent('Остаток меняется через журнал склада.');
  });

  it('is the default: no prop at all means no warehouses', () => {
    const qc = new QueryClient();
    render(
      <QueryClientProvider client={qc}>
        <VariantsEditor shopId="shop" productId="p1" variants={VARIANTS} queryKey={KEY} />
      </QueryClientProvider>,
    );
    expect(whApi.fetchWarehouses).not.toHaveBeenCalled();
    expect(screen.queryByTestId('stock-block')).not.toBeInTheDocument();
  });
});

describe('VariantsEditor with warehouses: the block', () => {
  it('asks once for the whole editor (not per variant) and replaces the single field by the block', async () => {
    await readyEditor();
    expect(whApi.fetchWarehouses).toHaveBeenCalledTimes(1);
    expect(whApi.fetchWarehouseStock).toHaveBeenCalledTimes(1);
    expect(whApi.fetchWarehouses).toHaveBeenCalledWith('shop');
    expect(screen.queryByTestId('variant-stock')).not.toBeInTheDocument();
    expect(within(rows()[0]!).getByRole('group', { name: 'Остатки по складам: Мята' })).toBeInTheDocument();
    expect(screen.getByTestId('variants-editor')).toHaveTextContent('Остатки ведутся по складам. «Всего» — то, что продаётся: отключённые склады не считаются.');
  });

  it('a field per warehouse: active ones first, the disabled one last and marked «не продаётся»; the saved numbers are in the fields', async () => {
    await readyEditor();
    const cells = within(rows()[0]!).getAllByTestId('stock-cell');
    expect(cells.map((c) => within(c).getByText(/склад/i).textContent)).toEqual(['Основной склад', 'Склад на Заводской', 'Склад в центре']);
    expect(within(cells[2]!).getByText('не продаётся')).toBeInTheDocument();
    expect(within(cells[0]!).queryByText('не продаётся')).not.toBeInTheDocument();
    expect(fieldOf(0, 'Основной склад')).toHaveValue('12');
    expect(fieldOf(0, 'Склад на Заводской')).toHaveValue('3');
    expect(fieldOf(0, 'Склад в центре')).toHaveValue('6');
    // a variant without rows has 0 everywhere
    expect(fieldOf(1, 'Основной склад')).toHaveValue('0');
  });

  it('the fields are named after the variant and the warehouse and take numbers', async () => {
    await readyEditor();
    const field = screen.getByRole('textbox', { name: 'Остаток: Мята, Основной склад' });
    expect(field).toHaveAttribute('inputmode', 'numeric');
  });

  it('«Всего» counts only the active warehouses', async () => {
    await readyEditor();
    expect(within(rows()[0]!).getByTestId('stock-total')).toHaveTextContent('Всего 15');
    expect(within(rows()[1]!).getByTestId('stock-total')).toHaveTextContent('Всего 0');
  });

  it('«Всего» follows the fields while typing; a disabled warehouse does not change it', async () => {
    const user = userEvent.setup();
    await readyEditor();
    await user.clear(fieldOf(0, 'Основной склад'));
    await user.type(fieldOf(0, 'Основной склад'), '20');
    expect(within(rows()[0]!).getByTestId('stock-total')).toHaveTextContent('Всего 23');
    await user.clear(fieldOf(0, 'Склад в центре'));
    await user.type(fieldOf(0, 'Склад в центре'), '99');
    expect(within(rows()[0]!).getByTestId('stock-total')).toHaveTextContent('Всего 23');
  });

  it('while a field is not a valid number «Всего» shows the saved total', async () => {
    const user = userEvent.setup();
    await readyEditor();
    await user.clear(fieldOf(0, 'Основной склад'));
    expect(within(rows()[0]!).getByTestId('stock-total')).toHaveTextContent('Всего 15');
    await user.type(fieldOf(0, 'Основной склад'), '1x');
    expect(within(rows()[0]!).getByTestId('stock-total')).toHaveTextContent('Всего 15');
  });
});

describe('VariantsEditor with warehouses: states of the block', () => {
  it('while loading: a skeleton in place of the block, the other fields work and «Сохранить» saves only them', async () => {
    const user = userEvent.setup();
    whApi.fetchWarehouses.mockReturnValue(new Promise(() => {}));
    renderEditor();
    expect(screen.getAllByTestId('stock-block-loading')).toHaveLength(3); // two rows and the new-variant row
    await user.type(within(rows()[0]!).getByLabelText('SKU'), 'X');
    await user.click(within(rows()[0]!).getByTestId('variant-save'));
    await waitFor(() => expect(api.updateVariant).toHaveBeenCalledWith('a', expect.objectContaining({ sku: 'X' })));
    expect(whApi.setVariantWarehouseStock).not.toHaveBeenCalled();
    expect(api.setVariantStock).not.toHaveBeenCalled();
  });

  it('on a failed read: «Не удалось загрузить остатки» and «Повторить», which asks again', async () => {
    const user = userEvent.setup();
    whApi.fetchWarehouseStock.mockRejectedValueOnce(new Error('boom'));
    renderEditor();
    const errors = await screen.findAllByTestId('stock-block-error');
    expect(within(errors[0]!).getByText('Не удалось загрузить остатки')).toBeInTheDocument();
    await user.click(within(errors[0]!).getByRole('button', { name: 'Повторить' }));
    await screen.findAllByTestId('stock-block');
    expect(whApi.fetchWarehouseStock).toHaveBeenCalledTimes(2);
  });

  it('with no warehouse in the answer: «Склады не найдены» and no fields', async () => {
    whApi.fetchWarehouses.mockResolvedValue([]);
    renderEditor();
    expect((await screen.findAllByTestId('stock-block-empty'))[0]).toHaveTextContent('Склады не найдены');
    expect(screen.queryByTestId('stock-field')).not.toBeInTheDocument();
  });
});

describe('VariantsEditor with warehouses: «Сохранить»', () => {
  it('sends only the warehouses that changed and never touches the old single number', async () => {
    const user = userEvent.setup();
    await readyEditor();
    const save = within(rows()[0]!).getByTestId('variant-save');
    expect(save).toBeDisabled();
    await user.clear(fieldOf(0, 'Основной склад'));
    await user.type(fieldOf(0, 'Основной склад'), '20');
    await user.click(save);
    await waitFor(() => expect(whApi.setVariantWarehouseStock).toHaveBeenCalledTimes(1));
    expect(whApi.setVariantWarehouseStock).toHaveBeenCalledWith('a', { wa: 20 });
    expect(api.updateVariant).not.toHaveBeenCalled();
    expect(api.setVariantStock).not.toHaveBeenCalled();
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Вариант сохранён'));
  });

  it('a field typed back to the saved number is not a change', async () => {
    const user = userEvent.setup();
    await readyEditor();
    await user.clear(fieldOf(0, 'Основной склад'));
    await user.type(fieldOf(0, 'Основной склад'), '12');
    expect(within(rows()[0]!).getByTestId('variant-save')).toBeDisabled();
  });

  it('only the fields of the variant changed: updateVariant, no stock call', async () => {
    const user = userEvent.setup();
    await readyEditor();
    await user.type(within(rows()[0]!).getByLabelText('SKU'), 'MT-9');
    await user.click(within(rows()[0]!).getByTestId('variant-save'));
    await waitFor(() => expect(api.updateVariant).toHaveBeenCalledWith('a', expect.objectContaining({ sku: 'MT-9' })));
    expect(whApi.setVariantWarehouseStock).not.toHaveBeenCalled();
    expect(api.setVariantStock).not.toHaveBeenCalled();
  });

  it('both changed: the variant first, then the stock', async () => {
    const user = userEvent.setup();
    await readyEditor();
    await user.type(within(rows()[0]!).getByLabelText('SKU'), 'MT-9');
    await user.clear(fieldOf(0, 'Склад на Заводской'));
    await user.type(fieldOf(0, 'Склад на Заводской'), '0');
    await user.click(within(rows()[0]!).getByTestId('variant-save'));
    await waitFor(() => expect(whApi.setVariantWarehouseStock).toHaveBeenCalledWith('a', { wb: 0 }));
    expect(api.updateVariant.mock.invocationCallOrder[0]).toBeLessThan(whApi.setVariantWarehouseStock.mock.invocationCallOrder[0]!);
  });

  it('a disabled warehouse can be changed too', async () => {
    const user = userEvent.setup();
    await readyEditor();
    await user.clear(fieldOf(0, 'Склад в центре'));
    await user.type(fieldOf(0, 'Склад в центре'), '7');
    await user.click(within(rows()[0]!).getByTestId('variant-save'));
    await waitFor(() => expect(whApi.setVariantWarehouseStock).toHaveBeenCalledWith('a', { wc: 7 }));
  });

  it('a wrong number is shown at its field, the focus goes there and NOTHING is sent', async () => {
    const user = userEvent.setup();
    await readyEditor();
    await user.type(within(rows()[0]!).getByLabelText('SKU'), 'MT-9');
    await user.clear(fieldOf(0, 'Склад на Заводской'));
    await user.type(fieldOf(0, 'Склад на Заводской'), 'abc');
    await user.click(within(rows()[0]!).getByTestId('variant-save'));
    const field = fieldOf(0, 'Склад на Заводской');
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(field).toHaveFocus();
    const error = within(rows()[0]!).getByTestId('stock-field-error');
    expect(error).toHaveTextContent('Только целое число, без знаков и пробелов.');
    expect(field).toHaveAttribute('aria-describedby', error.id);
    expect(api.updateVariant).not.toHaveBeenCalled();
    expect(whApi.setVariantWarehouseStock).not.toHaveBeenCalled();
    // typing again clears the message
    await user.clear(field);
    await user.type(field, '4');
    expect(within(rows()[0]!).queryByTestId('stock-field-error')).not.toBeInTheDocument();
  });

  it('an empty field is a wrong number, not 0', async () => {
    const user = userEvent.setup();
    await readyEditor();
    await user.clear(fieldOf(0, 'Основной склад'));
    expect(within(rows()[0]!).getByTestId('variant-save')).toBeEnabled();
    await user.click(within(rows()[0]!).getByTestId('variant-save'));
    expect(within(rows()[0]!).getByTestId('stock-field-error')).toHaveTextContent('Введите число.');
    expect(whApi.setVariantWarehouseStock).not.toHaveBeenCalled();
  });

  it('the stock failed after the variant was saved: the toast says both, the typed numbers stay in the fields', async () => {
    const user = userEvent.setup();
    whApi.setVariantWarehouseStock.mockRejectedValue(new WarehouseError('insufficient_stock', { available: 2 }));
    await readyEditor();
    await user.type(within(rows()[0]!).getByLabelText('SKU'), 'MT-9');
    await user.clear(fieldOf(0, 'Основной склад'));
    await user.type(fieldOf(0, 'Основной склад'), '30');
    await user.click(within(rows()[0]!).getByTestId('variant-save'));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Вариант сохранён, остатки — нет: На складе только 2 шт.'));
    expect(toast.success).not.toHaveBeenCalled();
    expect(fieldOf(0, 'Основной склад')).toHaveValue('30');
  });

  it('the typed numbers survive the row being re-read after the variant was saved', async () => {
    const user = userEvent.setup();
    whApi.setVariantWarehouseStock.mockRejectedValue(new WarehouseError('invalid_quantity'));
    const { rerender } = await readyEditor();
    await user.type(within(rows()[0]!).getByLabelText('SKU'), 'MT-9');
    await user.clear(fieldOf(0, 'Основной склад'));
    await user.type(fieldOf(0, 'Основной склад'), '31');
    await user.click(within(rows()[0]!).getByTestId('variant-save'));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    const rowBefore = rows()[0]!;
    // the page re-reads the product: the variant now has a new updated_at, so its row is mounted anew (and shows the saved SKU)
    rerender([variant('a', { flavor: 'Мята', sku: 'MT-9', stock_quantity: 15, sort_order: 1, updated_at: '2026-10-02T00:00:00Z' }), VARIANTS[1]!]);
    await waitFor(() => expect(rows()[0]).not.toBe(rowBefore));
    expect(within(rows()[0]!).getByLabelText('SKU')).toHaveValue('MT-9');
    expect(fieldOf(0, 'Основной склад')).toHaveValue('31');
  });

  it('the stock failed and the variant did not change: just the reason, no «Вариант сохранён»', async () => {
    const user = userEvent.setup();
    whApi.setVariantWarehouseStock.mockRejectedValue(new WarehouseError('warehouse_not_found'));
    await readyEditor();
    await user.clear(fieldOf(0, 'Основной склад'));
    await user.type(fieldOf(0, 'Основной склад'), '20');
    await user.click(within(rows()[0]!).getByTestId('variant-save'));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Не найдено. Обновите страницу.'));
    expect(api.updateVariant).not.toHaveBeenCalled();
  });

  it('«multi_warehouse_disabled» tells the page to re-read the shop', async () => {
    const user = userEvent.setup();
    whApi.setVariantWarehouseStock.mockRejectedValue(new WarehouseError('multi_warehouse_disabled'));
    await readyEditor();
    await user.clear(fieldOf(0, 'Основной склад'));
    await user.type(fieldOf(0, 'Основной склад'), '20');
    await user.click(within(rows()[0]!).getByTestId('variant-save'));
    await waitFor(() => expect(onOptionOff).toHaveBeenCalledTimes(1));
    expect(toast.error).toHaveBeenCalledWith('Несколько складов выключены.');
  });

  it('after a successful save the stock and the products are read again', async () => {
    const user = userEvent.setup();
    await readyEditor();
    await user.clear(fieldOf(0, 'Основной склад'));
    await user.type(fieldOf(0, 'Основной склад'), '20');
    await user.click(within(rows()[0]!).getByTestId('variant-save'));
    await waitFor(() => expect(whApi.fetchWarehouseStock).toHaveBeenCalledTimes(2));
  });

  it('a number that changed on the server shows in an untouched field; a typed one is kept', async () => {
    const user = userEvent.setup();
    const { qc } = await readyEditor();
    await user.clear(fieldOf(0, 'Склад на Заводской'));
    await user.type(fieldOf(0, 'Склад на Заводской'), '9');
    act(() => {
      qc.setQueryData(queryKeys.adminWarehouseStock('shop'), [row('a', 'wa', 50), row('a', 'wb', 3), row('a', 'wc', 6)]);
    });
    await waitFor(() => expect(fieldOf(0, 'Основной склад')).toHaveValue('50'));
    expect(fieldOf(0, 'Склад на Заводской')).toHaveValue('9');
  });
});

describe('VariantsEditor with warehouses: «Пополнить» and «Перенести» in the row', () => {
  it('clean row: both buttons work and open their windows; the focus returns to the button when the window closes', async () => {
    const user = userEvent.setup();
    await readyEditor();
    const add = within(rows()[0]!).getByRole('button', { name: 'Пополнить' });
    expect(add).not.toHaveAttribute('aria-disabled');
    await user.click(add);
    expect(await screen.findByTestId('add-stock-dialog')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByTestId('add-stock-dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(add).toHaveFocus());

    const transfer = within(rows()[0]!).getByRole('button', { name: 'Перенести' });
    await user.click(transfer);
    expect(await screen.findByTestId('transfer-stock-dialog')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(transfer).toHaveFocus());
  });

  it('unsaved stock edits: both are aria-disabled with «Сначала сохраните остатки.» and open nothing', async () => {
    const user = userEvent.setup();
    await readyEditor();
    await user.clear(fieldOf(0, 'Основной склад'));
    await user.type(fieldOf(0, 'Основной склад'), '20');
    const add = within(rows()[0]!).getByRole('button', { name: 'Пополнить' });
    const transfer = within(rows()[0]!).getByRole('button', { name: 'Перенести' });
    expect(add).toHaveAttribute('aria-disabled', 'true');
    expect(transfer).toHaveAttribute('aria-disabled', 'true');
    const hint = within(rows()[0]!).getByTestId('stock-actions-hint');
    expect(hint).toHaveTextContent('Сначала сохраните остатки.');
    expect(add).toHaveAccessibleDescription('Сначала сохраните остатки.');
    expect(transfer).toHaveAccessibleDescription('Сначала сохраните остатки.');
    await user.click(add);
    await user.click(transfer);
    expect(screen.queryByTestId('add-stock-dialog')).not.toBeInTheDocument();
    expect(screen.queryByTestId('transfer-stock-dialog')).not.toBeInTheDocument();
  });

  it('changes of the variant fields alone do not disable them', async () => {
    const user = userEvent.setup();
    await readyEditor();
    await user.type(within(rows()[0]!).getByLabelText('SKU'), 'Z');
    expect(within(rows()[0]!).getByRole('button', { name: 'Пополнить' })).not.toHaveAttribute('aria-disabled');
  });

  it('nothing lies anywhere: «Перенести» is aria-disabled with «Переносить нечего.», «Пополнить» works', async () => {
    const user = userEvent.setup();
    await readyEditor();
    const transfer = within(rows()[1]!).getByRole('button', { name: 'Перенести' });
    expect(transfer).toHaveAttribute('aria-disabled', 'true');
    expect(transfer).toHaveAccessibleDescription('Переносить нечего.');
    await user.click(transfer);
    expect(screen.queryByTestId('transfer-stock-dialog')).not.toBeInTheDocument();
    expect(within(rows()[1]!).getByRole('button', { name: 'Пополнить' })).not.toHaveAttribute('aria-disabled');
  });

  it('one warehouse only: «Перенести» says «Нужно два склада.»', async () => {
    whApi.fetchWarehouses.mockResolvedValue([wh('wa', 'Основной склад', 0)]);
    await readyEditor();
    expect(within(rows()[0]!).getByRole('button', { name: 'Перенести' })).toHaveAccessibleDescription('Нужно два склада.');
  });
});

describe('VariantsEditor with warehouses: a new variant', () => {
  const fillNew = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.type(screen.getByLabelText('Новый вкус'), 'Ваниль');
  };
  const newField = (warehouseName: string) => within(screen.getByTestId('variant-new-row')).getByRole('textbox', { name: new RegExp(`${warehouseName}$`) });

  it('has the same warehouse fields at 0 and a «Всего 0» chip; no single «Остаток» field', async () => {
    await readyEditor();
    const row = within(screen.getByTestId('variant-new-row'));
    expect(row.getAllByTestId('stock-field')).toHaveLength(3);
    expect(newField('Основной склад')).toHaveValue('0');
    expect(row.getByTestId('stock-total')).toHaveTextContent('Всего 0');
    expect(screen.queryByLabelText('Остаток нового варианта')).not.toBeInTheDocument();
  });

  it('creates the variant with 0 and writes the numbers to the warehouses; the old single number is never used', async () => {
    const user = userEvent.setup();
    await readyEditor();
    await fillNew(user);
    await user.clear(newField('Основной склад'));
    await user.type(newField('Основной склад'), '5');
    await user.click(within(screen.getByTestId('variant-new-row')).getByRole('button', { name: /Добавить/ }));
    await waitFor(() => expect(whApi.setVariantWarehouseStock).toHaveBeenCalledWith('new-variant', { wa: 5 }));
    expect(api.createVariant).toHaveBeenCalledWith('shop', 'p1', expect.objectContaining({ flavor: 'Ваниль' }), 0);
    expect(api.setVariantStock).not.toHaveBeenCalled();
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Вариант добавлен'));
  });

  it('with all zeros it does not write stock at all', async () => {
    const user = userEvent.setup();
    await readyEditor();
    await fillNew(user);
    await user.click(within(screen.getByTestId('variant-new-row')).getByRole('button', { name: /Добавить/ }));
    await waitFor(() => expect(api.createVariant).toHaveBeenCalledWith('shop', 'p1', expect.anything(), 0));
    expect(whApi.setVariantWarehouseStock).not.toHaveBeenCalled();
  });

  it('a wrong number: message at the field, the variant is NOT created', async () => {
    const user = userEvent.setup();
    await readyEditor();
    await fillNew(user);
    await user.clear(newField('Склад на Заводской'));
    await user.type(newField('Склад на Заводской'), '-2');
    await user.click(within(screen.getByTestId('variant-new-row')).getByRole('button', { name: /Добавить/ }));
    expect(newField('Склад на Заводской')).toHaveAttribute('aria-invalid', 'true');
    expect(newField('Склад на Заводской')).toHaveFocus();
    expect(api.createVariant).not.toHaveBeenCalled();
  });

  it('the stock write failed after the variant was created: a toast with the reason, the variant exists', async () => {
    const user = userEvent.setup();
    whApi.setVariantWarehouseStock.mockRejectedValue(new WarehouseError('warehouse_not_found'));
    await readyEditor();
    await fillNew(user);
    await user.clear(newField('Основной склад'));
    await user.type(newField('Основной склад'), '5');
    await user.click(within(screen.getByTestId('variant-new-row')).getByRole('button', { name: /Добавить/ }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Вариант добавлен, остатки не записаны: Не найдено. Обновите страницу.'));
    expect(api.createVariant).toHaveBeenCalledTimes(1);
    // the form is emptied: the variant exists now, with zeros
    expect(screen.getByLabelText('Новый вкус')).toHaveValue('');
    await waitFor(() => expect(whApi.fetchWarehouseStock).toHaveBeenCalledTimes(2));
  });
});
