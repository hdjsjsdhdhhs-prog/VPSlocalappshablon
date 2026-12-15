import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminShopContext } from '../admin-context';
import type * as Api from '../api';
import type { AdminCategory, AdminShop } from '../api';
import { CategoriesPage } from './CategoriesPage';

// 0064, characterization: the «Новая категория» form (field + «Создать») behaves the same after its targets grow on a phone.
const api = vi.hoisted(() => ({ fetchAdminCategories: vi.fn(), fetchAdminProducts: vi.fn(), createCategory: vi.fn() }));
vi.mock('../api', async (importOriginal) => ({ ...(await importOriginal<typeof Api>()), ...api }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));

const shop = { id: 'shop-a', slug: 'demo', currency: 'RUB', settings: {} } as unknown as AdminShop;

beforeEach(() => {
  api.fetchAdminCategories.mockReset().mockResolvedValue([] as AdminCategory[]);
  api.fetchAdminProducts.mockReset().mockResolvedValue([]);
  api.createCategory.mockReset().mockResolvedValue(undefined);
});

describe('CategoriesPage — форма «Новая категория»', () => {
  it('«Создать» недоступна, пока поле пустое; ввод и нажатие создают категорию и очищают поле', async () => {
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <AdminShopContext.Provider value={shop}>
          <CategoriesPage />
        </AdminShopContext.Provider>
      </QueryClientProvider>,
    );
    const field = await screen.findByLabelText('Новая категория');
    const create = screen.getByRole('button', { name: 'Создать' });
    expect(create).toBeDisabled();
    await userEvent.type(field, 'Чай');
    expect(field).toHaveValue('Чай');
    expect(create).toBeEnabled();
    await userEvent.click(create);
    await waitFor(() => expect(api.createCategory).toHaveBeenCalledWith('shop-a', expect.objectContaining({ name: 'Чай', sort_order: 1 })));
    await waitFor(() => expect(field).toHaveValue(''));
  });
});
