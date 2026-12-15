import { readdirSync, readFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildAuditSet,
  CONFIRM_DELETE_USERS,
  countScreenThemes,
  DIALOG_USERS,
  DIALOGS_WITHOUT_SCREEN,
  EXTRA_SHOT_WIDTH_SCREENS,
  numberWidthsFor,
  shotWidthsFor,
  TIER1_ADMIN_GROUPS,
  TIER1_STOREFRONT,
  tier1Names,
} from './audit-set.ts';
import { SCREEN_NAMES, SCREENS } from './screens.ts';

const areaOf = (name: string) => SCREENS.find((s) => s.name === name)!.area;
const set = buildAuditSet(SCREEN_NAMES, areaOf);

describe('набор аудита', () => {
  it('каждое имя уровня 1 есть в реестре SCREENS', () => {
    const missing = tier1Names().filter((n) => !SCREEN_NAMES.includes(n));
    expect(missing).toEqual([]);
  });

  it('в уровне 1 нет повторов, и ни один экран не лежит в двух группах', () => {
    const names = tier1Names();
    expect(new Set(names).size).toBe(names.length);
  });

  it('набор покрывает реестр целиком, каждый экран по одному разу, у каждого есть группа', () => {
    expect(set.map((s) => s.name).sort()).toEqual([...SCREEN_NAMES].sort());
    for (const s of set) {
      expect(s.group, s.name).not.toBe('');
      expect(s.themes.length, s.name).toBeGreaterThan(0);
    }
  });

  it('у экранов витрины указаны темы: уровень 1 — тёмная и светлая, уровень 2 — тёмная; у админки — одна', () => {
    for (const s of set) {
      const themed = SCREENS.find((d) => d.name === s.name)!.themed;
      if (s.tier === 1 && themed) expect(s.themes, s.name).toEqual(['dark', 'light']);
      else expect(s.themes, s.name).toEqual(['dark']);
    }
    for (const name of TIER1_STOREFRONT) expect(SCREENS.find((d) => d.name === name)!.themed, name).toBe(true);
  });

  it('экраны витрины уровня 1 лежат в группе storefront, админские — в своих', () => {
    for (const s of set.filter((x) => x.tier === 1)) {
      const area = areaOf(s.name);
      expect(s.group === 'storefront', s.name).toBe(area === 'storefront');
    }
    expect(Object.keys(TIER1_ADMIN_GROUPS)).toEqual(['shell-hub', 'products', 'orders-categories', 'builder', 'connect', 'accounts']);
  });

  it('уровень 1 не больше 130 пар «экран × тема» (ориентир ≈ 120)', () => {
    const n = countScreenThemes(set, 1);
    expect(n).toBeLessThanOrEqual(130);
    expect(n).toBeGreaterThanOrEqual(100);
  });

  it('группы уровня 2 — other-admin и other-storefront', () => {
    const groups = new Set(set.filter((s) => s.tier === 2).map((s) => s.group));
    expect([...groups].sort()).toEqual(['other-admin', 'other-storefront']);
  });

  it('ширины: числа — шесть у уровня 1 и три у уровня 2; снимки — четыре, шесть у отдельных экранов, у уровня 2 нет', () => {
    expect(numberWidthsFor(1)).toEqual([360, 390, 640, 768, 1024, 1280]);
    expect(numberWidthsFor(2)).toEqual([360, 768, 1280]);
    expect(shotWidthsFor('admin-categories', 1)).toEqual([360, 390, 768, 1280]);
    expect(shotWidthsFor('admin-dashboard', 1)).toEqual([360, 390, 640, 768, 1024, 1280]);
    expect(shotWidthsFor('admin-dashboard', 2)).toEqual([]);
  });

  it('экраны с дополнительными ширинами 640 и 1024 существуют и входят в уровень 1', () => {
    for (const name of EXTRA_SHOT_WIDTH_SCREENS) expect(tier1Names(), name).toContain(name);
  });
});

function sourceFilesImportingDialog(): string[] {
  const root = join(process.cwd(), 'src');
  const found: string[] = [];
  for (const entry of readdirSync(root, { recursive: true }) as string[]) {
    if (!/\.tsx?$/.test(entry) || /\.test\.tsx?$/.test(entry)) continue;
    if (readFileSync(join(root, entry), 'utf8').includes('components/ui/dialog')) found.push(`src/${entry.split(sep).join('/')}`);
  }
  return found.sort();
}

describe('окна на базе components/ui/dialog', () => {
  it('список DIALOG_USERS совпадает с файлами, которые импортируют окно (новое окно без записи — ошибка)', () => {
    expect(DIALOG_USERS.map((d) => d.file).sort()).toEqual(sourceFilesImportingDialog());
  });

  it('у каждого окна есть экраны, и они есть в реестре; без экрана — только с причиной', () => {
    for (const d of DIALOG_USERS) {
      if (d.screens.length === 0) expect(d.reason, d.file).toBeTruthy();
      for (const name of d.screens) expect(SCREEN_NAMES, `${d.file}: ${name}`).toContain(name);
    }
  });

  // 0067, Q5: окна подтверждения (`ConfirmDeleteDialog`) тоже все на экранах, и «окон без экрана» не осталось.
  function sourceFilesUsingConfirmDelete(): string[] {
    const root = join(process.cwd(), 'src');
    const found: string[] = [];
    for (const entry of readdirSync(root, { recursive: true }) as string[]) {
      if (!/\.tsx?$/.test(entry) || /\.test\.tsx?$/.test(entry) || entry.endsWith('ConfirmDeleteDialog.tsx')) continue;
      if (readFileSync(join(root, entry), 'utf8').includes('ConfirmDeleteDialog')) found.push(`src/${entry.split(sep).join('/')}`);
    }
    return found.sort();
  }

  it('каждый потребитель ConfirmDeleteDialog имеет экран с открытым окном: список сверен с исходниками, экраны есть в реестре и в наборе', () => {
    expect(CONFIRM_DELETE_USERS.map((u) => u.file).sort()).toEqual(sourceFilesUsingConfirmDelete());
    const inSet = new Set(set.map((s) => s.name));
    for (const u of CONFIRM_DELETE_USERS) {
      expect(u.screens.length, u.file).toBeGreaterThan(0);
      for (const name of u.screens) {
        expect(SCREEN_NAMES, `${u.file}: ${name}`).toContain(name);
        expect(inSet.has(name), `${u.file}: ${name} в наборе аудита`).toBe(true);
      }
    }
  });

  it('«окон без экрана» нет; окна удаления категории и склада — на экранах уровня 1 и записаны у ConfirmDeleteDialog', () => {
    expect(DIALOGS_WITHOUT_SCREEN).toEqual([]);
    const confirm = DIALOG_USERS.find((d) => d.file.endsWith('ConfirmDeleteDialog.tsx'))!;
    for (const name of ['admin-categories-delete', 'admin-warehouse-delete']) {
      expect(confirm.screens).toContain(name);
      expect(tier1Names()).toContain(name);
    }
  });
});
