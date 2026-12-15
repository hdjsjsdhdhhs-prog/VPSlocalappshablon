// Генерируемые картинки для поддельного Storage: никаких внешних адресов и файлов, один и тот же путь — один и тот же рисунок.

const PALETTE: Array<[string, string, string]> = [
  ['#3b3a36', '#1f1e1c', '#d8c9a3'],
  ['#2f3a36', '#18201d', '#a9c7b5'],
  ['#3a3236', '#1f1a1d', '#d3b0bd'],
  ['#323a44', '#1a1f26', '#a7bdd6'],
  ['#44392f', '#241d17', '#dfba8c'],
  ['#38383c', '#1c1c1f', '#c7c7cf'],
];

export function hashString(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Квадратная SVG-картинка 800×800 (в `object-cover` вписывается и в квадрат, и в широкую обложку). */
export function placeholderSvg(path: string): string {
  // Обложки-заглушки для проверки читаемости названия на подложке шапки (0034): почти белая и почти чёрная.
  if (path.endsWith('cover-light.jpg')) return extremeCover('#ffffff', '#f1eee6', '#e2dccb');
  if (path.endsWith('cover-dark.jpg')) return extremeCover('#050506', '#101012', '#232326');
  const h = hashString(path);
  const [from, to, accent] = PALETTE[h % PALETTE.length]!;
  const cx = 300 + (h % 200);
  const cy = 280 + ((h >> 8) % 160);
  const r = 150 + ((h >> 16) % 80);
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 800" preserveAspectRatio="xMidYMid slice">',
    `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs>`,
    '<rect width="800" height="800" fill="url(#g)"/>',
    `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${accent}" fill-opacity="0.85"/>`,
    `<rect x="${120 + ((h >> 4) % 120)}" y="560" width="${360 + ((h >> 12) % 120)}" height="60" rx="30" fill="${accent}" fill-opacity="0.35"/>`,
    '</svg>',
  ].join('');
}

/** Обложка почти одного цвета (градиент from → to) с неброским кругом: худший случай для текста поверх картинки. */
function extremeCover(from: string, to: string, accent: string): string {
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 800" preserveAspectRatio="xMidYMid slice">',
    `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs>`,
    '<rect width="800" height="800" fill="url(#g)"/>',
    `<circle cx="520" cy="340" r="170" fill="${accent}"/>`,
    '</svg>',
  ].join('');
}
