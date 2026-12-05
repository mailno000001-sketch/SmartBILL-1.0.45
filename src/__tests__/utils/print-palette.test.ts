import { describe, it, expect } from 'vitest';
import {
  derivePrintPalette,
  printPaletteVars,
  DEFAULT_PRINT_PALETTE,
  DEFAULT_PRINT_BASE_COLOR,
} from '@/utils/print-palette';

describe('derivePrintPalette — fallbacks', () => {
  it('returns the default palette for undefined / null / empty input', () => {
    expect(derivePrintPalette(undefined)).toEqual(DEFAULT_PRINT_PALETTE);
    expect(derivePrintPalette(null)).toEqual(DEFAULT_PRINT_PALETTE);
    expect(derivePrintPalette('')).toEqual(DEFAULT_PRINT_PALETTE);
  });

  it('returns the default palette for invalid hex strings', () => {
    expect(derivePrintPalette('not-a-color')).toEqual(DEFAULT_PRINT_PALETTE);
    expect(derivePrintPalette('#12')).toEqual(DEFAULT_PRINT_PALETTE);
    expect(derivePrintPalette('#12345')).toEqual(DEFAULT_PRINT_PALETTE);
    expect(derivePrintPalette('#gggggg')).toEqual(DEFAULT_PRINT_PALETTE);
  });

  it('returns the default palette for monochrome colors (no hue to match)', () => {
    expect(derivePrintPalette('#000000')).toEqual(DEFAULT_PRINT_PALETTE);
    expect(derivePrintPalette('#ffffff')).toEqual(DEFAULT_PRINT_PALETTE);
    expect(derivePrintPalette('#808080')).toEqual(DEFAULT_PRINT_PALETTE);
  });

  it('the default palette is itself derived from the built-in default base', () => {
    expect(derivePrintPalette(DEFAULT_PRINT_BASE_COLOR)).toEqual(DEFAULT_PRINT_PALETTE);
  });
});

describe('derivePrintPalette — single-hue derivation', () => {
  it('keeps the logo hue across every surface of the palette', () => {
    const red = derivePrintPalette('#d32f2f'); 
    const teal = derivePrintPalette('#0d9488'); 
    const isReddish = (hex: string) => {
      const r = parseInt(hex.slice(1, 3), 16);
      const g = parseInt(hex.slice(3, 5), 16);
      const b = parseInt(hex.slice(5, 7), 16);
      return r > g && r > b;
    };
    const isTealish = (hex: string) => {
      const r = parseInt(hex.slice(1, 3), 16);
      const g = parseInt(hex.slice(3, 5), 16);
      const b = parseInt(hex.slice(5, 7), 16);
      return g > r && b > r;
    };
    for (const value of Object.values(red)) expect(isReddish(value)).toBe(true);
    for (const value of Object.values(teal)) expect(isTealish(value)).toBe(true);
  });

  it('derives the same palette for equivalent 3-digit and 6-digit hex', () => {
    expect(derivePrintPalette('#f00')).toEqual(derivePrintPalette('#ff0000'));
  });

  it('normalizes very dark / very light / oversaturated bases into printable tints', () => {
    const nearBlack = derivePrintPalette('#001122'); 
    const nearWhite = derivePrintPalette('#ddeeff'); 
    const neon = derivePrintPalette('#00ff40'); 
    const lightness = (hex: string) => {
      const r = parseInt(hex.slice(1, 3), 16) / 255;
      const g = parseInt(hex.slice(3, 5), 16) / 255;
      const b = parseInt(hex.slice(5, 7), 16) / 255;
      return (Math.max(r, g, b) + Math.min(r, g, b)) / 2;
    };
    for (const p of [nearBlack, nearWhite, neon]) {
      expect(lightness(p.totalBg)).toBeGreaterThan(0.8);
      expect(lightness(p.cardBg)).toBeGreaterThan(0.9);
      expect(lightness(p.totalInk)).toBeLessThan(0.35);
      expect(lightness(p.ink)).toBeLessThan(0.3);
    }
  });

  it('produces valid 6-digit hex colors for every surface', () => {
    for (const hex of Object.values(derivePrintPalette('#1a237e'))) {
      expect(hex).toMatch(/^#[0-9a-f]{6}$/);
    }
  });
});

describe('printPaletteVars — CSS custom properties', () => {
  it('exposes all nine surfaces as --a4-* variables', () => {
    const vars = printPaletteVars('#d32f2f');
    expect(Object.keys(vars).sort()).toEqual([
      '--a4-card-bg',
      '--a4-card-border',
      '--a4-head-bg',
      '--a4-head-ink',
      '--a4-ink',
      '--a4-row-alt',
      '--a4-total-bg',
      '--a4-total-border',
      '--a4-total-ink',
    ].sort());
  });

  it('carries the derived palette values', () => {
    const palette = derivePrintPalette('#0d9488');
    const vars = printPaletteVars('#0d9488');
    expect(vars['--a4-total-bg']).toBe(palette.totalBg);
    expect(vars['--a4-card-bg']).toBe(palette.cardBg);
    expect(vars['--a4-ink']).toBe(palette.ink);
  });

  it('falls back to the default palette without a logo color', () => {
    const vars = printPaletteVars(undefined);
    expect(vars['--a4-total-ink']).toBe(DEFAULT_PRINT_PALETTE.totalInk);
    expect(vars['--a4-row-alt']).toBe(DEFAULT_PRINT_PALETTE.rowAlt);
  });
});
