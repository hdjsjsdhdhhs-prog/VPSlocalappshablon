import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Warehouse } from '@/domain/warehouses';
import type * as WarehousesApi from '../../warehouses-api';
import { WarehouseError } from '../../warehouses-api';
import { AddStockDialog } from './AddStockDialog';
import { TransferStockDialog } from './TransferStockDialog';

const whApi = vi.hoisted(() => ({ addVariantWarehouseStock: vi.fn(), transferVariantStock: vi.fn() }));
vi.mock('../../warehouses-api', async (importOriginal) => ({ ...(await importOriginal<typeof WarehousesApi>()), ...whApi }));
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

const wh = (id: string, name: string, isActive = true): Warehouse => ({ id, shopId: 's', name, address: null, description: null, sortOrder: 0, isActive });
// active first, disabled last (the editor passes them in this order)
const WAREHOUSES = [wh('wa', 'Основной склад'), wh('wb', 'Склад на Заводской'), wh('wc', 'Склад в центре', false)];

const handlers = () => ({
  onChanged: vi.fn().mockResolvedValue(undefined),
  onOptionOff: vi.fn(),
  onRefused: vi.fn(),
  onClose: vi.fn(),
  onCloseAutoFocus: vi.fn(),
});

function renderWith(ui: React.ReactElement) {
  return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}>{ui}</QueryClientProvider>);
}

beforeEach(() => {
  vi.clearAllMocks();
  Object.values(whApi).forEach((m) => m.mockReset());
  whApi.addVariantWarehouseStock.mockResolvedValue({ variantId: 'v', stockQuantity: 0 });
  whApi.transferVariantStock.mockResolvedValue({ variantId: 'v', stockQuantity: 0 });
});

describe('AddStockDialog «Пополнить остаток»', () => {
  const open = (saved: Record<string, number> = { wa: 40, wb: 14, wc: 0 }, over: Partial<ReturnType<typeof handlers>> = {}) => {
    const h = { ...handlers(), ...over };
    renderWith(<AddStockDialog variantId="v1" variantName="Классический" warehouses={WAREHOUSES} saved={saved} {...h} />);
    return h;
  };

  it('title, the variant as description, the first ACTIVE warehouse chosen, focus in the amount', () => {
    open();
    const dialog = screen.getByRole('dialog', { name: 'Пополнить остаток' });
    expect(within(dialog).getByText('Классический')).toBeInTheDocument();
    expect(within(dialog).getByRole('combobox', { name: 'Склад' })).toHaveTextContent('Основной склад · 40 шт.');
    expect(within(dialog).getByLabelText('Сколько добавить')).toHaveFocus();
    expect(within(dialog).getByRole('button', { name: 'Пополнить' })).toBeEnabled();
    expect(within(dialog).getByRole('button', { name: 'Отмена' })).toBeInTheDocument();
  });

  it('lists every warehouse with its stock; a disabled one is marked', async () => {
    const user = userEvent.setup();
    open();
    await user.click(screen.getByRole('combobox', { name: 'Склад' }));
    expect(await screen.findByRole('option', { name: 'Склад на Заводской · 14 шт.' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Склад в центре · 0 шт. · отключён' })).toBeInTheDocument();
  });

  it('shows «Станет: N шт.» only while the amount is valid', async () => {
    const user = userEvent.setup();
    open();
    const amount = screen.getByLabelText('Сколько добавить');
    expect(screen.queryByTestId('add-stock-after')).not.toBeInTheDocument();
    await user.type(amount, '5');
    expect(screen.getByTestId('add-stock-after')).toHaveTextContent('Станет: 45 шт.');
    await user.type(amount, 'x');
    expect(screen.queryByTestId('add-stock-after')).not.toBeInTheDocument();
  });

  it('«Станет» follows the chosen warehouse', async () => {
    const user = userEvent.setup();
    open();
    await user.click(screen.getByRole('combobox', { name: 'Склад' }));
    await user.click(await screen.findByRole('option', { name: 'Склад на Заводской · 14 шт.' }));
    await user.type(screen.getByLabelText('Сколько добавить'), '6');
    expect(screen.getByTestId('add-stock-after')).toHaveTextContent('Станет: 20 шт.');
  });

  it.each([
    ['', 'Введите число.'],
    ['0', 'Введите число от 1.'],
    ['-3', 'Только целое число, без знаков и пробелов.'],
    ['1.5', 'Только целое число, без знаков и пробелов.'],
    ['1000000', 'Итог не может быть больше 1 000 000.'],
  ])('amount %j: the message is at the field and nothing is sent', async (text, message) => {
    const user = userEvent.setup();
    open();
    const amount = screen.getByLabelText('Сколько добавить');
    if (text) await user.type(amount, text);
    await user.click(screen.getByRole('button', { name: 'Пополнить' }));
    expect(screen.getByTestId('add-stock-error')).toHaveTextContent(message);
    expect(amount).toHaveAttribute('aria-invalid', 'true');
    expect(amount).toHaveAttribute('aria-describedby', 'add-stock-amount-error');
    expect(amount).toHaveFocus();
    expect(whApi.addVariantWarehouseStock).not.toHaveBeenCalled();
  });

  it('sends the ADDITION, not the new total; then re-reads, says so, closes', async () => {
    const user = userEvent.setup();
    const h = open();
    await user.type(screen.getByLabelText('Сколько добавить'), '5');
    await user.click(screen.getByRole('button', { name: 'Пополнить' }));
    await waitFor(() => expect(whApi.addVariantWarehouseStock).toHaveBeenCalledWith('v1', 'wa', 5));
    await waitFor(() => expect(h.onClose).toHaveBeenCalled());
    expect(h.onChanged).toHaveBeenCalledTimes(1);
    expect(toast.success).toHaveBeenCalledWith('Остаток пополнен');
  });

  it('Enter in the amount sends the form', async () => {
    const user = userEvent.setup();
    open();
    await user.type(screen.getByLabelText('Сколько добавить'), '3{Enter}');
    await waitFor(() => expect(whApi.addVariantWarehouseStock).toHaveBeenCalledWith('v1', 'wa', 3));
  });

  it('a refusal of the server stays in the window as an alert; what was typed is kept; the numbers are read again', async () => {
    const user = userEvent.setup();
    whApi.addVariantWarehouseStock.mockRejectedValue(new WarehouseError('warehouse_not_found'));
    const h = open();
    await user.type(screen.getByLabelText('Сколько добавить'), '5');
    await user.click(screen.getByRole('button', { name: 'Пополнить' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Не найдено. Обновите страницу.');
    expect(screen.getByLabelText('Сколько добавить')).toHaveValue('5');
    expect(h.onClose).not.toHaveBeenCalled();
    expect(h.onRefused).toHaveBeenCalledTimes(1);
    expect(h.onChanged).not.toHaveBeenCalled();
  });

  it('«multi_warehouse_disabled» also tells the page that the option is off', async () => {
    const user = userEvent.setup();
    whApi.addVariantWarehouseStock.mockRejectedValue(new WarehouseError('multi_warehouse_disabled'));
    const h = open();
    await user.type(screen.getByLabelText('Сколько добавить'), '5');
    await user.click(screen.getByRole('button', { name: 'Пополнить' }));
    await waitFor(() => expect(h.onOptionOff).toHaveBeenCalledTimes(1));
  });

  it('while the request runs: «Пополняем…», the buttons are off and Esc does not close the window', async () => {
    const user = userEvent.setup();
    whApi.addVariantWarehouseStock.mockReturnValue(new Promise(() => {}));
    const h = open();
    await user.type(screen.getByLabelText('Сколько добавить'), '5');
    await user.click(screen.getByRole('button', { name: 'Пополнить' }));
    const busy = await screen.findByRole('button', { name: 'Пополняем…' });
    expect(busy).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Отмена' })).toBeDisabled();
    await user.keyboard('{Escape}');
    expect(h.onClose).not.toHaveBeenCalled();
  });

  it('«Отмена» and Esc close without a request', async () => {
    const user = userEvent.setup();
    const h = open();
    await user.click(screen.getByRole('button', { name: 'Отмена' }));
    await user.keyboard('{Escape}');
    expect(h.onClose).toHaveBeenCalled();
    expect(whApi.addVariantWarehouseStock).not.toHaveBeenCalled();
  });
});

describe('TransferStockDialog «Перенести остаток»', () => {
  const open = (saved: Record<string, number> = { wa: 40, wb: 14, wc: 0 }, over: Partial<ReturnType<typeof handlers>> = {}) => {
    const h = { ...handlers(), ...over };
    renderWith(<TransferStockDialog variantId="v1" variantName="Классический" warehouses={WAREHOUSES} saved={saved} {...h} />);
    return h;
  };

  it('title, «итого на складах не меняется», defaults: from the warehouse with most stock, to the first active other one', () => {
    open();
    const dialog = screen.getByRole('dialog', { name: 'Перенести остаток' });
    expect(within(dialog).getByText('Классический · итого на складах не меняется')).toBeInTheDocument();
    expect(within(dialog).getByRole('combobox', { name: 'Откуда' })).toHaveTextContent('Основной склад · 40 шт.');
    expect(within(dialog).getByRole('combobox', { name: 'Куда' })).toHaveTextContent('Склад на Заводской · 14 шт.');
    expect(within(dialog).getByLabelText('Сколько (1–40)')).toHaveFocus();
    expect(within(dialog).getByRole('button', { name: 'Перенести' })).toBeEnabled();
  });

  it('«Откуда» offers only the warehouses with stock, «Куда» every warehouse except the source', async () => {
    const user = userEvent.setup();
    open();
    await user.click(screen.getByRole('combobox', { name: 'Откуда' }));
    expect(await screen.findAllByRole('option')).toHaveLength(2);
    expect(screen.getByRole('option', { name: 'Основной склад · 40 шт.' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /Склад в центре/ })).not.toBeInTheDocument();
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('combobox', { name: 'Куда' }));
    const options = await screen.findAllByRole('option');
    expect(options.map((o) => o.textContent)).toEqual(['Склад на Заводской · 14 шт.', 'Склад в центре · 0 шт. · отключён']);
  });

  it('the limit follows the source: «Сколько (1–N)»', async () => {
    const user = userEvent.setup();
    open();
    await user.click(screen.getByRole('combobox', { name: 'Откуда' }));
    await user.click(await screen.findByRole('option', { name: 'Склад на Заводской · 14 шт.' }));
    expect(screen.getByLabelText('Сколько (1–14)')).toBeInTheDocument();
    // the old target was the chosen source now: «Куда» moves to another warehouse
    expect(screen.getByRole('combobox', { name: 'Куда' })).toHaveTextContent('Основной склад · 40 шт.');
  });

  it('«Останется: X · станет: Y» and the button with the number, while the input is valid', async () => {
    const user = userEvent.setup();
    open();
    expect(screen.queryByTestId('transfer-result')).not.toBeInTheDocument();
    await user.type(screen.getByLabelText('Сколько (1–40)'), '15');
    expect(screen.getByTestId('transfer-result')).toHaveTextContent('Останется: 25 · станет: 29');
    expect(screen.getByRole('button', { name: 'Перенести 15 шт.' })).toBeInTheDocument();
    await user.type(screen.getByLabelText('Сколько (1–40)'), '0');
    expect(screen.queryByTestId('transfer-result')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Перенести' })).toBeInTheDocument();
  });

  it.each([
    ['', 'Введите число.'],
    ['0', 'Введите число от 1.'],
    ['41', 'На складе только 40 шт.'],
    ['x', 'Только целое число, без знаков и пробелов.'],
  ])('quantity %j: the message is at the field and nothing is sent', async (text, message) => {
    const user = userEvent.setup();
    open();
    const quantity = screen.getByLabelText('Сколько (1–40)');
    if (text) await user.type(quantity, text);
    await user.click(screen.getByRole('button', { name: /^Перенести/ }));
    expect(screen.getByTestId('transfer-error')).toHaveTextContent(message);
    expect(quantity).toHaveAttribute('aria-invalid', 'true');
    expect(quantity).toHaveFocus();
    expect(whApi.transferVariantStock).not.toHaveBeenCalled();
  });

  it('sends source, target and quantity; then re-reads, says so, closes', async () => {
    const user = userEvent.setup();
    const h = open();
    await user.type(screen.getByLabelText('Сколько (1–40)'), '15');
    await user.click(screen.getByRole('button', { name: 'Перенести 15 шт.' }));
    await waitFor(() => expect(whApi.transferVariantStock).toHaveBeenCalledWith('v1', 'wa', 'wb', 15));
    await waitFor(() => expect(h.onClose).toHaveBeenCalled());
    expect(h.onChanged).toHaveBeenCalledTimes(1);
    expect(toast.success).toHaveBeenCalledWith('Остаток перенесён');
  });

  it('moves into a chosen target', async () => {
    const user = userEvent.setup();
    open();
    await user.click(screen.getByRole('combobox', { name: 'Куда' }));
    await user.click(await screen.findByRole('option', { name: /Склад в центре/ }));
    await user.type(screen.getByLabelText('Сколько (1–40)'), '40');
    await user.click(screen.getByRole('button', { name: 'Перенести 40 шт.' }));
    await waitFor(() => expect(whApi.transferVariantStock).toHaveBeenCalledWith('v1', 'wa', 'wc', 40));
  });

  it('«insufficient_stock» says how much there is («Доступно»), the typed number stays and the stock is read again', async () => {
    const user = userEvent.setup();
    whApi.transferVariantStock.mockRejectedValue(new WarehouseError('insufficient_stock', { available: 3 }));
    const h = open();
    await user.type(screen.getByLabelText('Сколько (1–40)'), '15');
    await user.click(screen.getByRole('button', { name: 'Перенести 15 шт.' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('На складе только 3 шт.');
    expect(screen.getByLabelText('Сколько (1–40)')).toHaveValue('15');
    expect(h.onRefused).toHaveBeenCalledTimes(1);
    expect(h.onClose).not.toHaveBeenCalled();
  });

  it('a source that has run dry after the re-read is replaced by one with stock', () => {
    const h = handlers();
    const { rerender } = renderWith(<TransferStockDialog variantId="v1" variantName="K" warehouses={WAREHOUSES} saved={{ wa: 40, wb: 14 }} {...h} />);
    expect(screen.getByRole('combobox', { name: 'Откуда' })).toHaveTextContent('Основной склад');
    rerender(
      <QueryClientProvider client={new QueryClient()}>
        <TransferStockDialog variantId="v1" variantName="K" warehouses={WAREHOUSES} saved={{ wa: 0, wb: 14 }} {...h} />
      </QueryClientProvider>,
    );
    expect(screen.getByRole('combobox', { name: 'Откуда' })).toHaveTextContent('Склад на Заводской · 14 шт.');
  });

  it('while the request runs: «Переносим…», the buttons are off, Esc does not close', async () => {
    const user = userEvent.setup();
    whApi.transferVariantStock.mockReturnValue(new Promise(() => {}));
    const h = open();
    await user.type(screen.getByLabelText('Сколько (1–40)'), '2');
    await user.click(screen.getByRole('button', { name: 'Перенести 2 шт.' }));
    expect(await screen.findByRole('button', { name: 'Переносим…' })).toBeDisabled();
    await user.keyboard('{Escape}');
    expect(h.onClose).not.toHaveBeenCalled();
  });

  it('Enter in the quantity sends the form', async () => {
    const user = userEvent.setup();
    open();
    await user.type(screen.getByLabelText('Сколько (1–40)'), '4{Enter}');
    await waitFor(() => expect(whApi.transferVariantStock).toHaveBeenCalledWith('v1', 'wa', 'wb', 4));
  });
});
