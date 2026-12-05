
interface PrintPalette {
  ink: string;
  cardBg: string;
  cardBorder: string;
  headBg: string;
  headInk: string;
  rowAlt: string;
  totalBg: string;
  totalBorder: string;
  totalInk: string;
}

export const DEFAULT_PRINT_BASE_COLOR = '#3a6b9e';

interface Hsl {
  h: number;
  s: number;
  l: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function clamp01(value: number): number {
  return clamp(value, 0, 1);
}

function parseHex(hex: string): { r: number; g: number; b: number } | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  let digits = m[1];
  if (digits.length === 3) digits = digits.split('').map((c) => c + c).join('');
  const num = parseInt(digits, 16);
  if (!Number.isFinite(num)) return null;
  return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
}

function rgbToHsl(r: number, g: number, b: number): Hsl {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === rn) h = ((gn - bn) / d) % 6;
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  h *= 60;
  if (h < 0) h += 360;
  return { h, s, l };
}

function hslToRgb(h: number, s: number, l: number): { r: number; g: number; b: number } {
  const hn = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = l - c / 2;
  let rgb: [number, number, number];
  if (hn < 60) rgb = [c, x, 0];
  else if (hn < 120) rgb = [x, c, 0];
  else if (hn < 180) rgb = [0, c, x];
  else if (hn < 240) rgb = [0, x, c];
  else if (hn < 300) rgb = [x, 0, c];
  else rgb = [c, 0, x];
  return {
    r: Math.round(clamp01(rgb[0] + m) * 255),
    g: Math.round(clamp01(rgb[1] + m) * 255),
    b: Math.round(clamp01(rgb[2] + m) * 255),
  };
}

function toHex({ r, g, b }: { r: number; g: number; b: number }): string {
  const part = (v: number) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0');
  return `#${part(r)}${part(g)}${part(b)}`;
}

const MONOCHROME_SATURATION = 0.12;

function paletteFromHsl(h: number, s: number): PrintPalette {
  const sC = clamp(s, 0.28, 0.6);
  return {
    ink: toHex(hslToRgb(h, Math.min(sC * 0.9, 0.6), 0.2)),
    cardBg: toHex(hslToRgb(h, Math.min(sC, 0.55), 0.953)),
    cardBorder: toHex(hslToRgb(h, Math.min(sC, 0.5), 0.815)),
    headBg: toHex(hslToRgb(h, sC * 0.55, 0.945)),
    headInk: toHex(hslToRgb(h, sC * 0.5, 0.32)),
    rowAlt: toHex(hslToRgb(h, sC * 0.45, 0.975)),
    totalBg: toHex(hslToRgb(h, sC, 0.9)),
    totalBorder: toHex(hslToRgb(h, sC, 0.78)),
    totalInk: toHex(hslToRgb(h, Math.min(sC * 1.1, 0.65), 0.27)),
  };
}

export const DEFAULT_PRINT_PALETTE: PrintPalette = (() => {
  const rgb = parseHex(DEFAULT_PRINT_BASE_COLOR)!;
  const { h, s } = rgbToHsl(rgb.r, rgb.g, rgb.b);
  return paletteFromHsl(h, s);
})();

export function derivePrintPalette(baseColor?: string | null): PrintPalette {
  if (!baseColor) return DEFAULT_PRINT_PALETTE;
  const rgb = parseHex(baseColor);
  if (!rgb) return DEFAULT_PRINT_PALETTE;
  const { h, s } = rgbToHsl(rgb.r, rgb.g, rgb.b);
  if (s < MONOCHROME_SATURATION) return DEFAULT_PRINT_PALETTE;
  return paletteFromHsl(h, s);
}

export function printPaletteVars(baseColor?: string | null): Record<string, string> {
  const p = derivePrintPalette(baseColor);
  return {
    '--a4-ink': p.ink,
    '--a4-card-bg': p.cardBg,
    '--a4-card-border': p.cardBorder,
    '--a4-head-bg': p.headBg,
    '--a4-head-ink': p.headInk,
    '--a4-row-alt': p.rowAlt,
    '--a4-total-bg': p.totalBg,
    '--a4-total-border': p.totalBorder,
    '--a4-total-ink': p.totalInk,
  };
}
