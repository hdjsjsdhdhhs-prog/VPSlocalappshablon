import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminShopContext } from '../admin-context';
import type * as Api from '../api';
import type { AdminCategory, AdminShop } from '../api';
import { CategoriesPage } from './CategoriesPage';

const api = vi.hoisted(() => ({ fetchAdminCategories: vi.fn(), fetchAdminProducts: vi.fn() }));
vi.mock('../api', async (importOriginal) => ({ ...(await importOriginal<typeof Api>()), ...api }));

const category = (id: string, name: string, sort_order: number, image_path: string | null = null) =>
  ({ id, name, slug: id, sort_order, is_active: true, archived_at: null, image_path, updated_at: '2026-01-01T00:00:00Z' }) as unknown as AdminCategory;
const CATEGORIES = [category('tea', 'Чай', 10, 'demo/tea.jpg'), category('coffee', 'Кофе', 20)];

const shopWith = (settings: unknown) => ({ id: 'shop-a', slug: 'demo', currency: 'RUB', settings }) as unknown as AdminShop;

async function renderCategories(settings: unknown) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AdminShopContext.Provider value={shopWith(settings)}>
        <CategoriesPage />
      </AdminShopContext.Provider>
    </QueryClientProvider>,
  );
  return screen.findAllByTestId('category-row');
}

beforeEach(() => {
  api.fetchAdminCategories.mockReset().mockResolvedValue(CATEGORIES);
  api.fetchAdminProducts.mockReset().mockResolvedValue([]);
});

describe('CategoriesPage — the note about the photo', () => {
  it('with the «chips» storefront view every row says the photo is not used, and the picker still works', async () => {
    const rows = await renderCategories({ showCategories: true, appearance: { categories: 'chips' } });
    expect(rows).toHaveLength(2);
    const notes = screen.getAllByTestId('category-photo-unused');
    expect(notes).toHaveLength(2);
    for (const [i, row] of rows.entries()) {
      expect(within(row).getByTestId('category-photo-unused')).toHaveTextContent('В выбранном стиле не используется');
      // The note names the picker's controls (read out with them), and the controls stay enabled: nothing is erased.
      const upload = within(row).getByRole('button', { name: /Загрузить|Заменить/ });
      expect(upload).toBeEnabled();
      expect(upload).toHaveAttribute('aria-describedby', notes[i]!.id);
      expect(within(row).getByLabelText(/выбрать файл/)).toHaveAttribute('aria-describedby', notes[i]!.id);
    }
    // A category that has a photo keeps its «Удалить» and image.
    expect(within(rows[0]!.firstElementChild as HTMLElement).getByRole('button', { name: 'Удалить' })).toBeEnabled();
    expect(within(rows[0]!).getByRole('img', { name: 'Изображение Чай' })).toBeInTheDocument();
    // Ids are unique per row.
    expect(new Set(notes.map((n) => n.id)).size).toBe(2);
  });

  it.each([
    ['tiles', { appearance: { categories: 'tiles' } }],
    ['icons', { appearance: { categories: 'icons' } }],
    ['no appearance', { showCategories: true }],
    ['an unknown value', { appearance: { categories: 'carousel' } }],
    ['no settings at all', null],
  ])('with %s there is no note and the row has the same markup as before (picker straight in the row)', async (_name, settings) => {
    const rows = await renderCategories(settings);
    expect(screen.queryAllByTestId('category-photo-unused')).toHaveLength(0);
    for (const row of rows) {
      const picker = row.firstElementChild!;
      // The picker is the first child of the row itself, not wrapped, and carries no description.
      expect(picker).toContainElement(within(row).getByLabelText(/выбрать файл/));
      expect(picker).not.toHaveClass('flex-col');
      expect(picker).toHaveClass('gap-3');
      expect(row.querySelector('[aria-describedby]')).toBeNull();
    }
  });

  it('in the chips view the picker and its note share one wrapper: the row keeps its other children', async () => {
    const [row] = await renderCategories({ appearance: { categories: 'chips' } });
    const wrapper = row!.firstElementChild!;
    expect(wrapper).toHaveClass('flex-col', 'max-sm:w-full');
    expect(wrapper).toContainElement(within(row!).getByTestId('category-photo-unused'));
    expect(wrapper).toContainElement(within(row!).getByLabelText(/выбрать файл/));
    expect(within(row!).getByRole('textbox', { name: 'Название' })).toBeInTheDocument();
    expect(within(row!).getByRole('textbox', { name: 'Slug' })).toBeInTheDocument();
  });
});

describe('CategoriesPage — the move buttons name the category', () => {
  it('«Поднять «Чай»» / «Опустить «Чай»» in the row of that category; the first cannot go up, the last cannot go down', async () => {
    const rows = await renderCategories(null);
    expect(within(rows[0]!).getByRole('button', { name: 'Поднять «Чай»' })).toBeDisabled();
    expect(within(rows[0]!).getByRole('button', { name: 'Опустить «Чай»' })).toBeEnabled();
    expect(within(rows[1]!).getByRole('button', { name: 'Поднять «Кофе»' })).toBeEnabled();
    expect(within(rows[1]!).getByRole('button', { name: 'Опустить «Кофе»' })).toBeDisabled();
    // The bare «Выше»/«Ниже» are gone: with a list of rows they do not say what moves.
    expect(screen.queryByRole('button', { name: /^(Выше|Ниже)$/ })).not.toBeInTheDocument();
  });
});

describe('CategoriesPage — the delete dialog on a phone (0068)', () => {
  it('the list «Перенести товары в» and «В архив» are 44 px high below 1024 px, like «Удалить навсегда» and «Отмена» next to them', async () => {
    api.fetchAdminProducts.mockResolvedValue([{ category_id: 'tea' }]);
    const rows = await renderCategories(null);
    await userEvent.click(within(rows[0]!).getByTestId('category-delete'));
    const dialog = await screen.findByTestId('category-delete-dialog');
    // The trigger has its own height (`data-[size=default]:h-9`), so the rule names «size=default» too: that is how the other dialogs do it.
    const target = within(dialog).getByTestId('category-delete-target');
    expect(target.className).toContain('max-lg:data-[size=default]:h-11');
    expect(within(dialog).getByTestId('category-delete-archive').className).toContain('max-lg:h-11');
    // Both stay what they were: the list names its label, «В архив» is a plain button, «Удалить навсегда» waits for a target.
    expect(target).toHaveAccessibleName('Перенести товары в');
    expect(within(dialog).getByRole('button', { name: 'В архив' })).toBeEnabled();
    expect(within(dialog).getByRole('button', { name: /Удалить навсегда/ })).toBeDisabled();
  });
});
