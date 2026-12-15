import { deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { composite, contrastRatio, decodePng, medianColor, overlayAlphaByRow, visibleRowsFromTop, type Raster } from './pixels.ts';

/** PNG из растра: каждая строка своим фильтром (0…4 по кругу). CRC не считается: разборщик его не проверяет. */
function encode(raster: Raster, channels: 3 | 4, filters: number[] = [0, 1, 2, 3, 4]): Buffer {
  const { width, height, data } = raster;
  const stride = width * channels;
  const pixels = Buffer.alloc(stride * height);
  for (let i = 0; i < width * height; i += 1) for (let c = 0; c < channels; c += 1) pixels[i * channels + c] = data[i * 4 + c]!;
  const out: number[] = [];
  const paeth = (a: number, b: number, c: number) => {
    const p = a + b - c;
    const pa = Math.abs(p - a);
    const pb = Math.abs(p - b);
    const pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  };
  for (let y = 0; y < height; y += 1) {
    const filter = filters[y % filters.length]!;
    out.push(filter);
    for (let x = 0; x < stride; x += 1) {
      const left = x >= channels ? pixels[y * stride + x - channels]! : 0;
      const up = y > 0 ? pixels[(y - 1) * stride + x]! : 0;
      const upLeft = y > 0 && x >= channels ? pixels[(y - 1) * stride + x - channels]! : 0;
      const predicted = [0, left, up, (left + up) >> 1, paeth(left, up, upLeft)][filter]!;
      out.push((pixels[y * stride + x]! - predicted) & 0xff);
    }
  }
  const chunk = (type: string, body: Buffer) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(body.length);
    return Buffer.concat([length, Buffer.from(type, 'ascii'), body, Buffer.alloc(4)]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = channels === 4 ? 6 : 2;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.from(out))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function noise(width: number, height: number): Raster {
  const data = new Uint8Array(width * height * 4);
  let seed = 12345;
  for (let i = 0; i < data.length; i += 1) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    data[i] = i % 4 === 3 ? 255 : seed % 256;
  }
  return { width, height, data };
}

const solid = (width: number, height: number, rgb: [number, number, number]): Raster => {
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i += 1) data.set([...rgb, 255], i * 4);
  return { width, height, data };
};

describe('decodePng', () => {
  it('RGBA и RGB, все пять фильтров строк: пиксели читаются без искажений', () => {
    const source = noise(9, 11);
    expect(decodePng(encode(source, 4))).toEqual(source);
    expect(decodePng(encode(source, 3))).toEqual(source);
    for (const filter of [0, 1, 2, 3, 4]) expect(decodePng(encode(source, 4, [filter]))).toEqual(source);
  });

  it('не PNG, чужая глубина цвета и обрезанные данные — ошибка, а не мусор', () => {
    expect(() => decodePng(Buffer.from('not a png at all, definitely not a png at all'))).toThrow(/не PNG/);
    const png = encode(noise(2, 2), 4);
    const indexed = Buffer.from(png);
    indexed[25] = 3; // тип цвета в IHDR → палитра
    expect(() => decodePng(indexed)).toThrow(/поддержаны только/);
    expect(() => decodePng(png.subarray(0, 40))).toThrow();
  });
});

describe('замеры', () => {
  it('медианный цвет устойчив к выбросам: пара ярких пикселей не сдвигает фон', () => {
    const raster = solid(10, 10, [20, 40, 60]);
    raster.data.set([255, 255, 255, 255], 0);
    raster.data.set([255, 255, 255, 255], 4);
    expect(medianColor(raster, { x: 0, y: 0, w: 10, h: 10 })).toEqual([20, 40, 60]);
    expect(() => medianColor(raster, { x: 20, y: 20, w: 5, h: 5 })).toThrow(/пустая область/);
  });

  it('контраст по WCAG: чёрное на белом 21, одинаковые цвета 1, серый #767676 на белом ≈ 4,54', () => {
    expect(contrastRatio([0, 0, 0], [255, 255, 255])).toBeCloseTo(21, 5);
    expect(contrastRatio([120, 120, 120], [120, 120, 120])).toBeCloseTo(1, 5);
    expect(contrastRatio([118, 118, 118], [255, 255, 255])).toBeCloseTo(4.54, 2);
    expect(composite([255, 255, 255], 0.8, [0, 0, 0])).toEqual([204, 204, 204]);
  });

  it('прозрачность подложки по двум полосам: фон сокращается, видимые строки считаются сверху подряд', () => {
    // Фон (20, 30, 40) и слой прозрачности 0 → 1 по 10 строкам: белая = 255(1−α)+фон·α, чёрная = фон·α.
    const bg = [20, 30, 40];
    const alphas = Array.from({ length: 10 }, (_, y) => y / 9);
    const strip = (cover: number) => {
      const raster = solid(3, 10, [0, 0, 0]);
      alphas.forEach((a, y) => {
        for (let x = 0; x < 3; x += 1) raster.data.set([0, 1, 2].map((c) => Math.round(cover * (1 - a) + bg[c]! * a)).concat(255), (y * 3 + x) * 4);
      });
      return raster;
    };
    const measured = overlayAlphaByRow(strip(255), strip(0));
    measured.forEach((a, y) => expect(a).toBeCloseTo(alphas[y]!, 1));
    // α ≤ 0,5 при y/9 ≤ 0,5 → строки 0…4.
    expect(visibleRowsFromTop(measured, 0.5)).toBe(5);
    expect(visibleRowsFromTop([0.9, 0.1], 0.5)).toBe(0);
    expect(() => overlayAlphaByRow(solid(2, 3, [0, 0, 0]), solid(2, 4, [0, 0, 0]))).toThrow(/высоты/);
  });
});
