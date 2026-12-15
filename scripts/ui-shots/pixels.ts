// Пиксельные замеры для числовых проверок харнесса: разбор PNG скриншота Playwright и контраст по WCAG. Без зависимостей (node:zlib).
import { inflateSync } from 'node:zlib';

export interface Raster {
  width: number;
  height: number;
  /** RGBA, 4 байта на пиксель, строка за строкой. */
  data: Uint8Array;
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** Предсказатель Paeth из спецификации PNG. */
function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  return pb <= pc ? b : c;
}

/** Разбор PNG: 8 бит, без чересстрочности, цвет RGB (2) или RGBA (6) — то, что отдаёт Chromium. Иное — понятная ошибка. */
export function decodePng(buffer: Buffer): Raster {
  if (buffer.length < 33 || !buffer.subarray(0, 8).equals(PNG_SIGNATURE)) throw new Error('decodePng: это не PNG');
  let width = 0;
  let height = 0;
  let channels = 0;
  const idat: Buffer[] = [];
  let offset = 8;
  while (offset + 8 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    const body = buffer.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      const depth = body[8];
      const colorType = body[9];
      const interlace = body[12];
      if (depth !== 8 || interlace !== 0 || (colorType !== 2 && colorType !== 6)) {
        throw new Error(`decodePng: поддержаны только 8-битные RGB/RGBA без чересстрочности (глубина ${depth}, цвет ${colorType}, чересстрочность ${interlace})`);
      }
      channels = colorType === 6 ? 4 : 3;
    } else if (type === 'IDAT') idat.push(Buffer.from(body));
    else if (type === 'IEND') break;
    offset += 12 + length;
  }
  if (width === 0 || height === 0 || idat.length === 0) throw new Error('decodePng: нет IHDR или IDAT');
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  if (raw.length !== (stride + 1) * height) throw new Error(`decodePng: длина данных ${raw.length}, ожидалась ${(stride + 1) * height}`);
  const rows = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)]!;
    const src = y * (stride + 1) + 1;
    const dst = y * stride;
    for (let x = 0; x < stride; x += 1) {
      const left = x >= channels ? rows[dst + x - channels]! : 0;
      const up = y > 0 ? rows[dst - stride + x]! : 0;
      const upLeft = y > 0 && x >= channels ? rows[dst - stride + x - channels]! : 0;
      const value = raw[src + x]!;
      let add: number;
      switch (filter) {
        case 0:
          add = 0;
          break;
        case 1:
          add = left;
          break;
        case 2:
          add = up;
          break;
        case 3:
          add = (left + up) >> 1;
          break;
        case 4:
          add = paeth(left, up, upLeft);
          break;
        default:
          throw new Error(`decodePng: неизвестный фильтр строки ${filter}`);
      }
      rows[dst + x] = (value + add) & 0xff;
    }
  }
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    data[i * 4] = rows[i * channels]!;
    data[i * 4 + 1] = rows[i * channels + 1]!;
    data[i * 4 + 2] = rows[i * channels + 2]!;
    data[i * 4 + 3] = channels === 4 ? rows[i * channels + 3]! : 255;
  }
  return { width, height, data };
}

export type Rgb = [number, number, number];

/** Прямоугольник в пикселях растра (границы округляются внутрь, обрезаются по растру). */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** Медианный цвет области (по каналам). Пустая область — ошибка: замер без пикселей ничего не доказывает. */
export function medianColor(raster: Raster, box: Box): Rgb {
  const x0 = Math.max(0, Math.floor(box.x));
  const y0 = Math.max(0, Math.floor(box.y));
  const x1 = Math.min(raster.width, Math.ceil(box.x + box.w));
  const y1 = Math.min(raster.height, Math.ceil(box.y + box.h));
  if (x1 <= x0 || y1 <= y0) throw new Error(`medianColor: пустая область ${JSON.stringify(box)} в растре ${raster.width}×${raster.height}`);
  const channels: number[][] = [[], [], []];
  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      const i = (y * raster.width + x) * 4;
      channels[0]!.push(raster.data[i]!);
      channels[1]!.push(raster.data[i + 1]!);
      channels[2]!.push(raster.data[i + 2]!);
    }
  }
  return [median(channels[0]!), median(channels[1]!), median(channels[2]!)];
}

/** Средняя по каналам и по ширине полосы яркость каждой строки растра (0…255): колонка пикселей в один столбец чисел. */
export function rowMeans(raster: Raster): number[] {
  const rows: number[] = [];
  for (let y = 0; y < raster.height; y += 1) {
    let sum = 0;
    for (let x = 0; x < raster.width; x += 1) {
      const i = (y * raster.width + x) * 4;
      sum += raster.data[i]! + raster.data[i + 1]! + raster.data[i + 2]!;
    }
    rows.push(sum / (raster.width * 3));
  }
  return rows;
}

function channelLuminance(value: number): number {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** Относительная яркость sRGB по WCAG 2. */
export function relativeLuminance([r, g, b]: Rgb): number {
  return 0.2126 * channelLuminance(r) + 0.7152 * channelLuminance(g) + 0.0722 * channelLuminance(b);
}

/** Коэффициент контраста WCAG 2 (1…21) двух непрозрачных цветов. */
export function contrastRatio(a: Rgb, b: Rgb): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Цвет текста с прозрачностью `alpha` поверх фона — непрозрачный цвет, который видит глаз. */
export function composite(text: Rgb, alpha: number, background: Rgb): Rgb {
  return [0, 1, 2].map((i) => text[i]! * alpha + background[i]! * (1 - alpha)) as Rgb;
}

/**
 * Прозрачность подложки по строкам. Снимаются две полосы одной и той же обложки-заливки: белой и чёрной. Строка со слоем прозрачности α даёт
 * `белая = 255·(1−α) + фон·α` и `чёрная = 0·(1−α) + фон·α`, поэтому `α = 1 − (белая − чёрная) / 255` — цвет фона и его градиенты сокращаются.
 */
export function overlayAlphaByRow(onWhite: Raster, onBlack: Raster): number[] {
  if (onWhite.height !== onBlack.height) throw new Error(`overlayAlphaByRow: высоты полос разные (${onWhite.height} и ${onBlack.height})`);
  const white = rowMeans(onWhite);
  const black = rowMeans(onBlack);
  return white.map((w, y) => Math.min(1, Math.max(0, 1 - (w - black[y]!) / 255)));
}

/** Сколько строк сверху подряд пропускают обложку: прозрачность подложки не выше `limit`. */
export function visibleRowsFromTop(alphaByRow: number[], limit: number): number {
  let n = 0;
  while (n < alphaByRow.length && alphaByRow[n]! <= limit) n += 1;
  return n;
}
