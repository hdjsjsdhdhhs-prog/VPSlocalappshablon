import { describe, expect, it } from 'vitest';
import { SHEET_HEIGHT, sheetHtml, sheetWidth, type SheetFrame } from './audit-sheet.ts';

const frame = (width: number, height: number, captions: string[] = []): SheetFrame => ({ label: `${width} px`, image: Buffer.from('jpeg'), width, height, captions });

describe('лист-сборка', () => {
  it('ширина листа 360 | 390 | 768 — около 1550 px', () => {
    expect(sheetWidth([frame(360, 740), frame(390, 844), frame(768, 1024)])).toBe(1550);
    expect(sheetWidth([frame(1280, 800)])).toBe(1292);
  });

  it('разметка: подпись ширины над каждым кадром, подписи дефектов в углу, высота кадра ограничена листом', () => {
    const html = sheetHtml([frame(360, 740, ['прокрутка 483>360', 'мелких целей: 7']), frame(768, 1024)]);
    expect(html).toContain('<div class="cap"><span>360 px</span>');
    expect(html).toContain('<div class="cap"><span>768 px</span><span class="flags"></span></div>');
    expect(html).toContain('<span class="flag">прокрутка 483&gt;360</span>');
    expect(html).toContain('<span class="flag">мелких целей: 7</span>');
    expect(html).toContain(`width:768px;height:${SHEET_HEIGHT - 30}px`);
    expect(html).toContain('width:360px;height:740px');
  });

  it('подписи экранируются', () => {
    expect(sheetHtml([frame(360, 700, ['<b>&'])])).toContain('&lt;b&gt;&amp;');
  });
});
