// Guard for the shop-name fonts (settings.appearance.titleFont): every @font-face in src/styles/index.css points at an existing
// self-hosted file, the four optional faces come as separate Cyrillic and Latin rules with unicode-range (so the browser
// fetches only the files a page actually uses), nothing is loaded from a CDN, every title font id has its rule, and the
// licence texts of the faces are in the repository.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { TITLE_FONTS } from '../../src/domain/appearance';
import { REPO_ROOT } from './edge-functions';

const CSS_PATH = join(REPO_ROOT, 'src/styles/index.css');
const read = () => readFileSync(CSS_PATH, 'utf8').replaceAll('\r', '');

export interface FontFace {
  family: string;
  urls: string[];
  unicodeRange: string | null;
  display: string | null;
  text: string;
}

/** Every @font-face rule of a stylesheet. */
export function parseFontFaces(css: string): FontFace[] {
  return [...css.matchAll(/@font-face\s*\{([^{}]*)\}/g)].map((m) => {
    const body = m[1] ?? '';
    return {
      family: /font-family:\s*['"]?([^;'"]+)['"]?\s*;/.exec(body)?.[1]?.trim() ?? '',
      urls: [...body.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)].map((u) => u[1] ?? ''),
      unicodeRange: /unicode-range:\s*([^;]+);/.exec(body)?.[1]?.trim() ?? null,
      display: /font-display:\s*([^;]+);/.exec(body)?.[1]?.trim() ?? null,
      text: body,
    };
  });
}

const OPTIONAL_FACES: Record<string, { family: string; license: string; filePrefix: string; id: string }> = {
  manrope: { id: 'manrope', family: 'Title Manrope', license: 'OFL-Manrope.txt', filePrefix: 'manrope' },
  playfair: { id: 'playfair', family: 'Title Playfair', license: 'OFL-PlayfairDisplay.txt', filePrefix: 'playfair-display' },
  unbounded: { id: 'unbounded', family: 'Title Unbounded', license: 'OFL-Unbounded.txt', filePrefix: 'unbounded' },
  oswald: { id: 'oswald', family: 'Title Oswald', license: 'OFL-Oswald.txt', filePrefix: 'oswald' },
};

describe('title fonts in index.css', () => {
  const css = read();
  const faces = parseFontFaces(css);

  it('finds the Benzin face and eight optional faces', () => {
    expect(faces.map((f) => f.family)).toContain('Benzin');
    expect(faces.filter((f) => f.family.startsWith('Title ')).length).toBe(8);
  });

  it('every url() of an @font-face is a relative path to an existing file', () => {
    for (const face of faces) {
      expect(face.urls.length, face.family).toBeGreaterThan(0);
      for (const url of face.urls) {
        expect(url, `${face.family}: ${url}`).not.toMatch(/^(?:https?:)?\/\//);
        expect(existsSync(resolve(dirname(CSS_PATH), url)), `${face.family}: ${url} does not exist`).toBe(true);
      }
    }
  });

  it('no @font-face loads anything from the network', () => {
    for (const face of faces) expect(face.text, face.family).not.toMatch(/https?:\/\//);
    expect(css).not.toMatch(/fonts\.googleapis|fonts\.gstatic|cdn\./i);
  });

  for (const face of Object.values(OPTIONAL_FACES)) {
    it(`${face.id}: separate cyrillic and latin woff2 rules, each with unicode-range and font-display: swap`, () => {
      const own = faces.filter((f) => f.family === face.family);
      expect(own).toHaveLength(2);
      for (const subset of ['cyrillic', 'latin']) {
        const rule = own.find((f) => f.urls.some((u) => u.includes(`${face.filePrefix}-${subset}-`)));
        expect(rule, `${face.family}: no ${subset} rule`).toBeDefined();
        expect(rule?.urls).toHaveLength(1);
        expect(rule?.urls[0]).toMatch(/\.woff2$/);
        expect(rule?.unicodeRange, `${face.family} ${subset}: unicode-range`).toMatch(/^U\+/);
        expect(rule?.display).toBe('swap');
      }
      // The cyrillic and the latin range must not be the same set, otherwise both files would always be fetched.
      expect(own[0]?.unicodeRange).not.toBe(own[1]?.unicodeRange);
    });

    it(`${face.id}: the pair of woff2 files is at most 40 KB and the SIL OFL text is in the repository`, () => {
      const own = faces.filter((f) => f.family === face.family);
      const bytes = own.flatMap((f) => f.urls).reduce((sum, u) => sum + statSync(resolve(dirname(CSS_PATH), u)).size, 0);
      expect(bytes).toBeLessThanOrEqual(40 * 1024);
      const license = readFileSync(join(REPO_ROOT, 'src/assets/fonts', face.license), 'utf8');
      expect(license).toMatch(/SIL OPEN FONT LICENSE Version 1\.1/);
      expect(license).toMatch(/^Copyright \d{4}/);
    });
  }

  it('every title font id has a [data-title-font] rule; the optional ones set a family from their own Title face', () => {
    for (const id of TITLE_FONTS) {
      expect(css, id).toContain(`[data-title-font='${id}']`);
    }
    for (const face of Object.values(OPTIONAL_FACES)) {
      const rule = new RegExp(`\\[data-title-font='${face.id}'\\]\\s*\\{([^{}]*)\\}`).exec(css)?.[1] ?? '';
      expect(rule, face.id).toContain(`font-family: '${face.family}'`);
      expect(rule, face.id).toMatch(/--title-scale:\s*[\d.]+;/);
      expect(rule, face.id).toMatch(/font-weight:\s*[67]00?;/);
    }
  });

  it('the Benzin rule keeps the default look: no family of its own and a neutral scale', () => {
    const rule = /\[data-title-font='benzin'\]\s*\{([^{}]*)\}/.exec(css)?.[1] ?? '';
    expect(rule).toContain('--title-scale: 1;');
    expect(rule).not.toContain('font-family');
  });

  it('the guard recognises a broken rule (mutation check on a copy of the stylesheet)', () => {
    const broken = css.replace("url('../assets/fonts/manrope-latin-600-normal.woff2')", "url('../assets/fonts/missing-font.woff2')");
    const urls = parseFontFaces(broken).flatMap((f) => f.urls);
    expect(urls.filter((u) => !existsSync(resolve(dirname(CSS_PATH), u)))).toEqual(['../assets/fonts/missing-font.woff2']);
    const noRange = css.replace(/unicode-range:[^;]+;/, '');
    expect(parseFontFaces(noRange).filter((f) => f.family.startsWith('Title ') && f.unicodeRange === null)).toHaveLength(1);
    const cdn = css.replace("url('../assets/fonts/oswald-latin-600-normal.woff2')", "url('https://fonts.example.test/o.woff2')");
    expect(parseFontFaces(cdn).some((f) => /https?:\/\//.test(f.text))).toBe(true);
  });
});
