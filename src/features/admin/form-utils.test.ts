import { describe, expect, it } from 'vitest';
import { asRecord, isFormDirty, isValidHexColor, settingsSaveHint, stableStringify } from './form-utils';

describe('form-utils', () => {
  it('stableStringify: порядок ключей не важен, undefined пропускается', () => {
    expect(stableStringify({ b: 1, a: { d: [2, { z: 1, y: undefined }], c: null } })).toBe(stableStringify({ a: { c: null, d: [2, { z: 1 }] }, b: 1 }));
    expect(stableStringify('x')).toBe('"x"');
  });

  it('isFormDirty: одинаковое содержимое — не изменено, любое отличие — изменено', () => {
    expect(isFormDirty({ a: 1, b: { c: 2 } }, { b: { c: 2 }, a: 1 })).toBe(false);
    expect(isFormDirty({ a: 1 }, { a: 2 })).toBe(true);
  });

  it('isValidHexColor: только #RRGGBB', () => {
    expect(isValidHexColor('#0e0e10')).toBe(true);
    expect(isValidHexColor('#ABCDEF')).toBe(true);
    for (const bad of ['', '#fff', '0e0e10', '#12345g', '#1234567']) expect(isValidHexColor(bad)).toBe(false);
  });

  it('подсказка зависит от режима магазина', () => {
    expect(settingsSaveHint('live')).toBe('Изменения сразу видны покупателям');
    expect(settingsSaveHint('preview')).toBe('Витрина в режиме предпросмотра: покупатели изменений не видят');
  });

  it('asRecord: объект как есть, всё остальное — пустой объект', () => {
    expect(asRecord({ a: 1 })).toEqual({ a: 1 });
    for (const v of [null, undefined, 'x', 1, [1, 2]]) expect(asRecord(v)).toEqual({});
  });
});
