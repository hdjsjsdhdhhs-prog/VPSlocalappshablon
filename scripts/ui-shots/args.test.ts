import { describe, expect, it } from 'vitest';
import { CliError } from '../lib/cli.ts';
import { buildFileName, DEFAULT_WIDTHS, heightForWidth, parseCliArgs, themesFor } from './args.ts';

const ALL = ['admin-dashboard', 'storefront-home'];

describe('parseCliArgs', () => {
  it('разбирает полный набор флагов в обеих формах', () => {
    const o = parseCliArgs(['--task', '0013', '--screens=admin-dashboard,storefront-home', '--widths', '360,1280', '--theme', 'both', '--viewport'], ALL);
    expect(o).toEqual({ task: '0013', screens: ALL, widths: [360, 1280], theme: 'both', viewport: true, list: false });
  });

  it('по умолчанию: четыре ширины, тёмная тема, без viewport', () => {
    const o = parseCliArgs(['--task', '0014', '--screens', 'admin-dashboard'], ALL);
    expect(o.widths).toEqual([...DEFAULT_WIDTHS]);
    expect(o.theme).toBe('dark');
    expect(o.viewport).toBe(false);
  });

  it('--screens all раскрывается в весь реестр', () => {
    expect(parseCliArgs(['--task', '0013', '--screens', 'all'], ALL).screens).toEqual(ALL);
  });

  it('--list не требует --task и --screens', () => {
    expect(parseCliArgs(['--list'], ALL).list).toBe(true);
  });

  it('убирает повторы ширин', () => {
    expect(parseCliArgs(['--task', '0013', '--screens', 'a', '--widths', '360,360,390'], ALL).widths).toEqual([360, 390]);
  });

  it.each([
    [['--screens', 'a'], /--task/],
    [['--task', '13', '--screens', 'a'], /четыре цифры/],
    [['--task', '0013'], /--screens/],
    [['--task', '0013', '--screens', 'a', '--theme', 'blue'], /--theme/],
    [['--task', '0013', '--screens', 'a', '--widths', '360,abc'], /--widths/],
    [['--task', '0013', '--screens', 'a', '--widths', '100'], /--widths/],
    [['--task', '0013', '--screens', 'a', '--nope'], /Неизвестный флаг --nope/],
    [['--task', '0013', '--screens'], /значение/],
    [['0013'], /Неожиданный аргумент/],
  ])('отклоняет %j', (argv, message) => {
    expect(() => parseCliArgs(argv, ALL)).toThrowError(CliError);
    expect(() => parseCliArgs(argv, ALL)).toThrowError(message);
  });
});

describe('themesFor / heightForWidth', () => {
  it('both → обе темы', () => {
    expect(themesFor('both')).toEqual(['dark', 'light']);
    expect(themesFor('light')).toEqual(['light']);
  });

  it('высоты окна по UI-BRIEF §10', () => {
    expect([360, 390, 768, 1280].map(heightForWidth)).toEqual([740, 844, 1024, 800]);
    expect(heightForWidth(1024)).toBe(800);
    expect(heightForWidth(320)).toBe(640); // самый узкий телефон: снимается только экран «длинное название» (0034)
  });
});

describe('buildFileName', () => {
  it('экран-ширина без темы и суффиксов', () => {
    expect(buildFileName({ screen: 'admin-dashboard', width: 360, theme: null, viewport: false, ext: 'png' })).toBe('admin-dashboard-360.png');
  });

  it('тема витрины и видимая область', () => {
    expect(buildFileName({ screen: 'storefront-home', width: 390, theme: 'light', viewport: false, ext: 'png' })).toBe('storefront-home-390-light.png');
    expect(buildFileName({ screen: 'storefront-home', width: 390, theme: 'dark', viewport: true, ext: 'jpg' })).toBe('storefront-home-390-dark-vp.jpg');
  });
});
