// Шапка «Баннер» с обложкой (0039): сколько обложки видно сквозь подложку и читается ли название — по пикселям скриншота, не на глаз.
import type { Page } from '@playwright/test';
import { composite, contrastRatio, decodePng, medianColor, overlayAlphaByRow, visibleRowsFromTop, type Rgb } from './pixels.ts';

const COVER = '[data-testid="shop-header-cover"]';

/** Прозрачность подложки, до которой обложка считается видимой: пропускает не меньше половины картинки. */
export const VISIBLE_ALPHA = 0.5;

export interface TextContrast {
  /** Строк текста, по которым снят фон. */
  lines: number;
  /** Худший контраст среди строк: цвет текста (с его прозрачностью) поверх медианного цвета снимка под строкой. */
  worst: number;
  /** Медианный цвет фона под худшей строкой и итоговый цвет текста. */
  background: Rgb;
  text: Rgb;
  alpha: number;
}

export interface BannerOverlayFacts {
  coverHeight: number;
  /** Строк обложки сверху подряд, где подложка пропускает ≥ 50 % картинки / ≥ 75 %. */
  visibleHalf: number;
  visibleQuarter: number;
  title: TextContrast;
  description: TextContrast | null;
}

interface TextProbe {
  lines: Array<{ x: number; y: number; w: number; h: number }>;
  color: Rgb;
  alpha: number;
}

/** Данные текста в браузере: прямоугольники строк (Range) и цвет с прозрачностью (через canvas: он понимает любой CSS-цвет). Без вложенных именованных функций (tsx вставил бы `__name`). */
async function probeText(page: Page, selector: string): Promise<TextProbe | null> {
  return page.evaluate(
    (args: { cover: string; selector: string }) => {
      const cover = document.querySelector(args.cover);
      const el = cover?.querySelector<HTMLElement>(args.selector) ?? null;
      if (!el || !el.textContent?.trim()) return null;
      const range = document.createRange();
      range.selectNodeContents(el);
      // `line-clamp` прячет лишние строки, но Range отдаёт и их: в счёт идут только строки внутри видимой коробки элемента.
      const box = el.getBoundingClientRect();
      const lines = [...range.getClientRects()]
        .filter((r) => r.width > 1 && r.height > 1 && (r.top + r.bottom) / 2 >= box.top && (r.top + r.bottom) / 2 <= box.bottom)
        .map((r) => ({ x: r.left, y: r.top, w: r.width, h: r.height }));
      const canvas = document.createElement('canvas');
      canvas.width = 1;
      canvas.height = 1;
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      ctx.fillStyle = '#ff00ff';
      ctx.fillStyle = getComputedStyle(el).color;
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillRect(0, 0, 1, 1);
      const px = ctx.getImageData(0, 0, 1, 1).data;
      if (px[0] === 255 && px[1] === 0 && px[2] === 255 && px[3] === 255) throw new Error(`цвет текста не разобран: ${getComputedStyle(el).color}`);
      return { lines, color: [px[0]!, px[1]!, px[2]!] as Rgb, alpha: px[3]! / 255 };
    },
    { cover: COVER, selector },
  );
}

async function setHidden(page: Page, selector: string, hidden: boolean): Promise<void> {
  await page.evaluate(
    (args: { cover: string; selector: string; hidden: boolean }) => {
      const el = document.querySelector(args.cover)?.querySelector<HTMLElement>(args.selector);
      if (el) el.style.visibility = args.hidden ? 'hidden' : '';
    },
    { cover: COVER, selector, hidden },
  );
}

function contrastOf(shot: ReturnType<typeof decodePng>, probe: TextProbe, origin: { x: number; y: number }): TextContrast {
  let worst = Infinity;
  let worstBackground: Rgb = [0, 0, 0];
  let worstText: Rgb = [0, 0, 0];
  for (const line of probe.lines) {
    const background = medianColor(shot, { x: line.x - origin.x, y: line.y - origin.y, w: line.w, h: line.h });
    const text = composite(probe.color, probe.alpha, background);
    const ratio = contrastRatio(text, background);
    if (ratio < worst) {
      worst = ratio;
      worstBackground = background;
      worstText = text;
    }
  }
  return { lines: probe.lines.length, worst, background: worstBackground, text: worstText, alpha: probe.alpha };
}

/**
 * Замеряет шапку «Баннер» с обложкой на странице, прокрученной наверх; страница после замера как была (обложка, видимость).
 * 1. Контраст: текст (название и описание) скрывается, снимается полоса обложки, под каждой строкой берётся медианный цвет, цвет текста — из
 *    `getComputedStyle` с его прозрачностью; WCAG-контраст считается по худшей строке.
 * 2. Видимая обложка: картинка подменяется сначала белой, потом чёрной заливкой, всё содержимое подложки скрывается (виден только её градиент);
 *    по двум узким полосам считается прозрачность градиента по строкам (`overlayAlphaByRow`), видимыми считаются строки сверху, пока она ≤ 50 %.
 */
export async function measureBannerOverlay(page: Page): Promise<BannerOverlayFacts> {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(
      [...document.images].map((img) =>
        img.complete ? null : new Promise((r) => {
          img.onload = img.onerror = () => r(null);
          setTimeout(() => r(null), 4000);
        }),
      ),
    );
    window.scrollTo(0, 0);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(null))));
  });
  const box = await page.evaluate((selector: string) => {
    const r = document.querySelector(selector)?.getBoundingClientRect();
    return r ? { x: r.left, y: r.top, w: r.width, h: r.height, innerHeight: window.innerHeight } : null;
  }, COVER);
  if (!box) throw new Error('banner: нет блока обложки для замера');
  if (box.y < 0 || box.y + box.h > box.innerHeight) throw new Error(`banner: обложка (${box.y}…${box.y + box.h}) не помещается в окно высотой ${box.innerHeight}`);

  // 1. Контраст текста.
  const title = await probeText(page, '[data-testid="shop-title"]');
  const description = await probeText(page, 'p');
  if (!title) throw new Error('banner: нет названия магазина в обложке');
  await setHidden(page, '[data-testid="shop-title"]', true);
  await setHidden(page, 'p', true);
  const clip = { x: box.x, y: box.y, width: box.w, height: box.h };
  let band: Buffer;
  try {
    band = await page.screenshot({ clip, type: 'png', animations: 'disabled' });
  } finally {
    await setHidden(page, '[data-testid="shop-title"]', false);
    await setHidden(page, 'p', false);
  }
  const shot = decodePng(band);
  const origin = { x: box.x, y: box.y };
  const titleContrast = contrastOf(shot, title, origin);
  const descriptionContrast = description ? contrastOf(shot, description, origin) : null;

  // 2. Видимая обложка: две заливки, виден только градиент подложки.
  const original = await page.evaluate((selector: string) => {
    const img = document.querySelector<HTMLImageElement>(`${selector} img`)!;
    const overlay = document.querySelector(selector)!.lastElementChild as HTMLElement;
    for (const child of overlay.children) (child as HTMLElement).style.visibility = 'hidden';
    return { src: img.getAttribute('src') ?? '' };
  }, COVER);
  const strips: Array<ReturnType<typeof decodePng>> = [];
  try {
    for (const fill of ['#ffffff', '#000000']) {
      await page.evaluate(
        async (args: { selector: string; fill: string }) => {
          const img = document.querySelector<HTMLImageElement>(`${args.selector} img`)!;
          img.src = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="${args.fill}"/></svg>`)}`;
          await img.decode();
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(null))));
        },
        { selector: COVER, fill },
      );
      strips.push(decodePng(await page.screenshot({ clip: { x: box.x, y: box.y, width: 4, height: box.h }, type: 'png', animations: 'disabled' })));
    }
  } finally {
    await page.evaluate(
      async (args: { selector: string; src: string }) => {
        const img = document.querySelector<HTMLImageElement>(`${args.selector} img`)!;
        img.setAttribute('src', args.src);
        await img.decode().catch(() => undefined);
        const overlay = document.querySelector(args.selector)!.lastElementChild as HTMLElement;
        for (const child of overlay.children) (child as HTMLElement).style.visibility = '';
      },
      { selector: COVER, src: original.src },
    );
  }
  const alpha = overlayAlphaByRow(strips[0]!, strips[1]!);
  return {
    coverHeight: box.h,
    visibleHalf: visibleRowsFromTop(alpha, VISIBLE_ALPHA),
    visibleQuarter: visibleRowsFromTop(alpha, 0.25),
    title: titleContrast,
    description: descriptionContrast,
  };
}
