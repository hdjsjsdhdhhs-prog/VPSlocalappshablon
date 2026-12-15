import { describe, expect, it } from 'vitest';
import { shellNotes } from './summary.ts';

describe('shellNotes: оболочка админки числами', () => {
  it('одна nav, нижняя панель не закрывает содержимое, цели ≥ 44 — замечаний нет', () => {
    expect(shellNotes({ navCount: 1, bottomNavGap: 16, smallTargets: 0 }, 390)).toEqual([]);
    expect(shellNotes({ navCount: 1, bottomNavGap: null, smallTargets: 0 }, 1280)).toEqual([]);
    expect(shellNotes({ navCount: 1, bottomNavGap: 0, smallTargets: 0 }, 360)).toEqual([]);
  });

  it('две nav или ни одной — замечание с числом', () => {
    expect(shellNotes({ navCount: 2, bottomNavGap: null, smallTargets: 0 }, 1280)).toEqual(['в дереве 2 nav «Разделы магазина», нужна ровно одна']);
    expect(shellNotes({ navCount: 0, bottomNavGap: null, smallTargets: 0 }, 1280)).toEqual(['в дереве 0 nav «Разделы магазина», нужна ровно одна']);
  });

  it('нижняя панель закрывает конец страницы — замечание с высотой перекрытия', () => {
    expect(shellNotes({ navCount: 1, bottomNavGap: -12, smallTargets: 0 }, 390)).toEqual(['нижняя панель закрывает конец содержимого на 12 px']);
  });

  it('мелкие цели считаются только на ширинах < 1024', () => {
    expect(shellNotes({ navCount: 1, bottomNavGap: 16, smallTargets: 3 }, 768)).toEqual(['у оболочки 3 целей меньше 44×44']);
    expect(shellNotes({ navCount: 1, bottomNavGap: null, smallTargets: 3 }, 1280)).toEqual([]);
  });

  it('обрезанные подписи нижней панели — замечание с числом; ноль и «нет панели» — нет', () => {
    expect(shellNotes({ navCount: 1, bottomNavGap: 16, smallTargets: 0, truncatedLabels: 1 }, 360)).toEqual(['подписей нижней панели обрезано: 1']);
    expect(shellNotes({ navCount: 1, bottomNavGap: 16, smallTargets: 0, truncatedLabels: 0 }, 360)).toEqual([]);
    expect(shellNotes({ navCount: 1, bottomNavGap: null, smallTargets: 0 }, 1280)).toEqual([]);
  });

  it('плитки хаба ниже своего min-h — замечание; нет хаба (null) или все в норме — нет', () => {
    expect(shellNotes({ navCount: 1, bottomNavGap: null, smallTargets: 0, hubTilesTooShort: 2 }, 1280)).toEqual(['плиток хаба ниже своего min-h: 2']);
    expect(shellNotes({ navCount: 1, bottomNavGap: null, smallTargets: 0, hubTilesTooShort: 0 }, 1280)).toEqual([]);
    expect(shellNotes({ navCount: 1, bottomNavGap: null, smallTargets: 0, hubTilesTooShort: null }, 1280)).toEqual([]);
  });

  it('несколько проблем сразу — все замечания', () => {
    expect(shellNotes({ navCount: 2, bottomNavGap: -1, smallTargets: 1 }, 360)).toHaveLength(3);
  });
});
