import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DARK_PREMIUM_THEME } from '@/domain/theme';
import type { AdminShop } from '../api';
import { LivePreview } from './LivePreview';

const origin = window.location.origin;
const APPEARANCE = { header: 'classic', categories: 'tiles', catalog: 'grid', titleFont: 'benzin' } as const;
const SHOP = { name: 'Демо-магазин', description: '', logo_path: 'shop/logo.webp', cover_path: null, info: { address: 'Москва' }, settings: { showFeatured: true, showInfo: true, showCategories: false, foreign: 1 } } as unknown as AdminShop;

const frame = () => screen.getByTitle('Предпросмотр витрины') as HTMLIFrameElement;
const ready = () =>
  act(() => {
    window.dispatchEvent(new MessageEvent('message', { data: { type: 'builder-preview:ready' }, origin, source: frame().contentWindow }));
  });
const aside = () => frame().closest('aside')!;

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('LivePreview: область страницы (0062)', () => {
  it('<aside> предпросмотра — область «Предпросмотр витрины»: у боковой панели админки своё имя, и области не путаются', () => {
    render(<LivePreview theme={DARK_PREMIUM_THEME} appearance={APPEARANCE} shop={SHOP} />);
    expect(screen.getByRole('complementary', { name: 'Предпросмотр витрины' })).toBe(aside());
  });
});

describe('LivePreview: загрузка, ошибка, повтор', () => {
  it('до «ready» — заставка со статусом; без «ready» за 5 с — «Предпросмотр не загрузился» и «Повторить»', () => {
    render(<LivePreview theme={DARK_PREMIUM_THEME} appearance={APPEARANCE} shop={SHOP} />);
    expect(within(aside()).getByRole('status')).toHaveTextContent('Загрузка предпросмотра…');
    expect(screen.queryByText('Предпросмотр не загрузился')).not.toBeInTheDocument();

    act(() => void vi.advanceTimersByTime(4900));
    expect(screen.queryByText('Предпросмотр не загрузился')).not.toBeInTheDocument();
    act(() => void vi.advanceTimersByTime(200));
    expect(screen.getByText('Предпросмотр не загрузился')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Повторить' })).toBeInTheDocument();
    expect(within(aside()).queryByRole('status')).not.toBeInTheDocument();
  });

  it('«ready» вовремя — заставки нет и ошибка не наступает', () => {
    render(<LivePreview theme={DARK_PREMIUM_THEME} appearance={APPEARANCE} shop={SHOP} />);
    ready();
    expect(within(aside()).queryByRole('status')).not.toBeInTheDocument();
    act(() => void vi.advanceTimersByTime(20_000));
    expect(screen.queryByText('Предпросмотр не загрузился')).not.toBeInTheDocument();
  });

  it('«Повторить» перезагружает iframe (новый элемент), возвращает заставку и заново ждёт 5 с', () => {
    render(<LivePreview theme={DARK_PREMIUM_THEME} appearance={APPEARANCE} shop={SHOP} />);
    const first = frame();
    act(() => void vi.advanceTimersByTime(5100));
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    expect(frame()).not.toBe(first);
    expect(first.isConnected).toBe(false);
    expect(within(aside()).getByRole('status')).toHaveTextContent('Загрузка предпросмотра…');
    expect(screen.queryByText('Предпросмотр не загрузился')).not.toBeInTheDocument();

    act(() => void vi.advanceTimersByTime(4900));
    expect(screen.queryByText('Предпросмотр не загрузился')).not.toBeInTheDocument();
    act(() => void vi.advanceTimersByTime(200));
    expect(screen.getByText('Предпросмотр не загрузился')).toBeInTheDocument();
  });

  it('после повтора новый кадр получает состояние на свой «ready»; «ready» старого окна не считается', () => {
    render(<LivePreview theme={DARK_PREMIUM_THEME} appearance={APPEARANCE} shop={SHOP} />);
    const oldWindow = frame().contentWindow;
    act(() => void vi.advanceTimersByTime(5100));
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    const post = vi.spyOn(frame().contentWindow!, 'postMessage');
    act(() => {
      window.dispatchEvent(new MessageEvent('message', { data: { type: 'builder-preview:ready' }, origin, source: oldWindow }));
    });
    expect(post).not.toHaveBeenCalled();
    ready();
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('поздний «ready» после ошибки убирает ошибку', () => {
    render(<LivePreview theme={DARK_PREMIUM_THEME} appearance={APPEARANCE} shop={SHOP} />);
    act(() => void vi.advanceTimersByTime(5100));
    expect(screen.getByText('Предпросмотр не загрузился')).toBeInTheDocument();
    ready();
    expect(screen.queryByText('Предпросмотр не загрузился')).not.toBeInTheDocument();
  });
});

describe('LivePreview: сообщения', () => {
  it('на «ready» уходит состояние; на каждую смену темы, вариантов и текстов магазина — ещё одно, не больше одного на коммит', () => {
    const { rerender } = render(<LivePreview theme={DARK_PREMIUM_THEME} appearance={APPEARANCE} shop={SHOP} />);
    const post = vi.spyOn(frame().contentWindow!, 'postMessage');
    ready();
    expect(post).toHaveBeenCalledTimes(1);
    expect(post.mock.calls[0]).toEqual([expect.objectContaining({ type: 'builder-preview:state', appearance: APPEARANCE }), origin]);
    expect(post.mock.calls[0]![0]).toMatchObject({ shop: { name: 'Демо-магазин', logoPath: 'shop/logo.webp', coverPath: null, info: { address: 'Москва' } } });

    rerender(<LivePreview theme={DARK_PREMIUM_THEME} appearance={{ ...APPEARANCE, catalog: 'large' }} shop={SHOP} />);
    expect(post).toHaveBeenCalledTimes(2);
    expect(post.mock.calls[1]![0]).toMatchObject({ appearance: { catalog: 'large' } });

    rerender(<LivePreview theme={{ ...DARK_PREMIUM_THEME, mode: 'light' }} appearance={{ ...APPEARANCE, catalog: 'large' }} shop={SHOP} />);
    expect(post).toHaveBeenCalledTimes(3);
    expect(post.mock.calls[2]![0]).toMatchObject({ theme: { mode: 'light' } });

    // The saved shop name changed (another page saved it): the frame learns it too.
    rerender(<LivePreview theme={{ ...DARK_PREMIUM_THEME, mode: 'light' }} appearance={{ ...APPEARANCE, catalog: 'large' }} shop={{ ...SHOP, name: 'Новое имя' }} />);
    expect(post).toHaveBeenCalledTimes(4);
    expect(post.mock.calls[3]![0]).toMatchObject({ shop: { name: 'Новое имя' } });
  });

  it('сообщение несёт сохранённые переключатели (только два), и следующее сообщение — их новые значения', () => {
    const { rerender } = render(<LivePreview theme={DARK_PREMIUM_THEME} appearance={APPEARANCE} shop={SHOP} />);
    const post = vi.spyOn(frame().contentWindow!, 'postMessage');
    ready();
    expect(post.mock.calls[0]![0]).toMatchObject({ shop: { settings: { showCategories: false, showInfo: true } } });
    expect((post.mock.calls[0]![0] as { shop: { settings: object } }).shop.settings).toEqual({ showCategories: false, showInfo: true });

    const saved = { ...SHOP, settings: { showFeatured: true, showInfo: false, showCategories: true } } as unknown as AdminShop;
    rerender(<LivePreview theme={DARK_PREMIUM_THEME} appearance={APPEARANCE} shop={saved} />);
    expect(post).toHaveBeenCalledTimes(2);
    expect(post.mock.calls[1]![0]).toMatchObject({ shop: { settings: { showCategories: true, showInfo: false } } });
  });

  it('сообщения до «ready» не уходят; чужой источник и чужой origin «ready» не открывают отправку', () => {
    render(<LivePreview theme={DARK_PREMIUM_THEME} appearance={APPEARANCE} shop={SHOP} />);
    const post = vi.spyOn(frame().contentWindow!, 'postMessage');
    act(() => {
      window.dispatchEvent(new MessageEvent('message', { data: { type: 'builder-preview:ready' }, origin: 'https://evil.example', source: frame().contentWindow }));
      window.dispatchEvent(new MessageEvent('message', { data: { type: 'builder-preview:ready' }, origin, source: window }));
      window.dispatchEvent(new MessageEvent('message', { data: { type: 'other' }, origin, source: frame().contentWindow }));
      window.dispatchEvent(new MessageEvent('message', { data: 'builder-preview:ready', origin, source: frame().contentWindow }));
    });
    expect(post).not.toHaveBeenCalled();
  });

  it('рамка и окно: окно 390 × 780, рамка — CSS, без картинок', () => {
    render(<LivePreview theme={DARK_PREMIUM_THEME} appearance={APPEARANCE} shop={SHOP} />);
    expect(frame().style.height).toBe('780px');
    expect(aside().querySelector('img')).toBeNull();
    expect(screen.getByTestId('live-preview-frame')).toHaveClass('border-4');
  });
});
