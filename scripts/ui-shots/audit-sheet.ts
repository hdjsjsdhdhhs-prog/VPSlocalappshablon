// Листы-сборки аудита: несколько ширин одного экрана на одной картинке. Склейка — через страницу-обёртку в самом Playwright, без зависимостей.
import type { Browser } from '@playwright/test';
import { MAX_SHEET_BYTES } from './audit-report.ts';

export interface SheetFrame {
  /** Подпись над кадром («360 px»). */
  label: string;
  /** Кадр видимой области (JPEG). */
  image: Buffer;
  width: number;
  height: number;
  /** Подписи дефектов в углу кадра. */
  captions: string[];
}

export const SHEET_HEIGHT = 900;
const LABEL_HEIGHT = 30;
const GAP = 10;
const PAD = 6;

const escapeHtml = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Ширина листа: кадры, зазоры и поля. Для 360+390+768 это 1550. */
export const sheetWidth = (frames: readonly Pick<SheetFrame, 'width'>[]): number => frames.reduce((n, f) => n + f.width, 0) + GAP * Math.max(0, frames.length - 1) + PAD * 2;

/** Разметка листа. Высота кадра — не больше `SHEET_HEIGHT − подпись`; лишнее снизу обрезается. */
export function sheetHtml(frames: readonly SheetFrame[]): string {
  const frameMax = SHEET_HEIGHT - LABEL_HEIGHT;
  const figures = frames
    .map((f) => {
      const h = Math.min(f.height, frameMax);
      const captions = f.captions.map((c) => `<span class="flag">${escapeHtml(c)}</span>`).join('');
      // Подписи дефектов — в правом верхнем углу ячейки, в полосе подписи ширины: кадр они не закрывают.
      return `<figure style="width:${f.width}px"><div class="cap"><span>${escapeHtml(f.label)}</span><span class="flags">${captions}</span></div><div class="frame" style="width:${f.width}px;height:${h}px"><img alt="" src="data:image/jpeg;base64,${f.image.toString('base64')}" width="${f.width}" height="${f.height}"></div></figure>`;
    })
    .join('');
  return `<!doctype html><meta charset="utf-8"><style>
html,body{margin:0;background:rgb(24 24 27);color:rgb(244 244 245);font:600 15px/1.2 system-ui,sans-serif}
.row{display:flex;gap:${GAP}px;padding:0 ${PAD}px;align-items:flex-start}
figure{margin:0}
.cap{display:flex;justify-content:space-between;align-items:center;gap:6px;height:${LABEL_HEIGHT}px;white-space:nowrap}
.frame{position:relative;overflow:hidden;background:rgb(63 63 70)}
.frame img{display:block}
.flags{display:flex;gap:4px;min-width:0;overflow:hidden}
.flag{background:rgb(185 28 28);color:rgb(255 255 255);font:700 12px/1.2 system-ui,sans-serif;padding:2px 5px;border-radius:3px}
</style><div class="row">${figures}</div>`;
}

/** Собрать лист и подобрать качество JPEG, пока он не уложится в 400 КБ. */
export async function buildSheet(browser: Browser, frames: readonly SheetFrame[]): Promise<{ buffer: Buffer; quality: number; width: number; height: number }> {
  if (frames.length === 0) throw new Error('buildSheet: нет кадров');
  const width = sheetWidth(frames);
  const height = Math.min(SHEET_HEIGHT, LABEL_HEIGHT + Math.max(...frames.map((f) => f.height)));
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  try {
    await page.setContent(sheetHtml(frames), { waitUntil: 'load' });
    await page.waitForFunction(() => [...document.images].every((img) => img.complete), null, { timeout: 15_000 });
    let last: { buffer: Buffer; quality: number } | null = null;
    for (const quality of [78, 70, 60, 50, 40]) {
      const buffer = await page.screenshot({ type: 'jpeg', quality, clip: { x: 0, y: 0, width, height } });
      last = { buffer, quality };
      if (buffer.length <= MAX_SHEET_BYTES) break;
    }
    return { ...last!, width, height };
  } finally {
    await page.close();
  }
}
