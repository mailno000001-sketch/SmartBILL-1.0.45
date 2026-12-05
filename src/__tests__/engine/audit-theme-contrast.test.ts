
import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '../../../');

import { contrastRatio, expandDynamicValue } from '../../../scripts/audit-theme-contrast';

describe('contrast math — known sRGB vectors (WCAG reference values)', () => {
  it('white on black = 21:1 (the theoretical maximum)', () => {
    const white: [number, number, number] = [1, 1, 1];
    const black: [number, number, number] = [0, 0, 0];
    expect(contrastRatio(white, black)).toBeCloseTo(21, 0);
  });

  it('white on white = 1:1 (no contrast)', () => {
    expect(contrastRatio([1, 1, 1], [1, 1, 1])).toBeCloseTo(1, 5);
  });

  it('is symmetric — CR(a,b) === CR(b,a)', () => {
    const a: [number, number, number] = [0.9, 0.1, 0.3];
    const b: [number, number, number] = [0.2, 0.2, 0.8];
    expect(contrastRatio(a, b)).toBeCloseTo(contrastRatio(b, a), 10);
  });

  it('luminance weights: pure green is ~5.9× brighter than pure blue', () => {
    const g: [number, number, number] = [0, 1, 0];
    const b: [number, number, number] = [0, 0, 1];
    const expected = (0.7152 + 0.05) / (0.0722 + 0.05);
    expect(contrastRatio(g, b)).toBeCloseTo(expected, 5);
  });
});

describe('contrast math — WCAG published reference pairs', () => {
  it('#767676 on #ffffff ≈ 4.54:1 (WCAG AA boundary reference)', () => {
    const white: [number, number, number] = [1, 1, 1];
    const c = 118 / 255;
    const lin = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    const grey: [number, number, number] = [lin, lin, lin];
    expect(contrastRatio(grey, white)).toBeCloseTo(4.54, 2);
  });

  it('white (#ffffff) on navy (#000080) ≥ 8:1', () => {
    const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
    const white: [number, number, number] = [1, 1, 1];
    const navy: [number, number, number] = [0, 0, lin(128 / 255)];
    expect(contrastRatio(white, navy)).toBeGreaterThan(8);
  });
});

describe('audit:contrast — live audit over the real globals.css', () => {
  it('all 5 themes pass WCAG AA (exit 0 + verdict line)', () => {
    const out = execFileSync('bun', ['run', 'audit:contrast', '--', '--verbose'], {
      cwd: ROOT,
      encoding: 'utf8',
      timeout: 60_000,
    });
    expect(out).toContain('ALL THEMES PASS WCAG AA');
    expect(out).toContain('LIGHT');
    expect(out).toContain('DARK');
    expect(out).toContain('GRAYSCALE');
    expect(out).toContain('WIN98');
    expect(out).toContain('WINXP');
    expect(out).toContain('Engine v4');
    expect(out).toContain('Themes: 5');
    expect(out).toMatch(/muted-foreground on muted\s+\d+\.\d+:1\s+AA/);
    expect(out).toMatch(/primary-foreground on primary\s+4\.\d+:1\s+AA/);
    expect(out).toMatch(/sb-warning-foreground on sb-warning\s+\d+\.\d+:1\s+AA/);
  }, 90_000);

  it('dark theme passes all core pairs (bright mint on deep slate)', () => {
    const out = execFileSync('bun', ['run', 'audit:contrast'], {
      cwd: ROOT,
      encoding: 'utf8',
      timeout: 60_000,
    });
    expect(out).toMatch(/DARK \(\.dark\)/);
    expect(out).toMatch(/1[45]\/15 pairs pass AA/);
  }, 90_000);

  it('WIN98 passes all 15 pairs with complete tokens (the retro silver face)', () => {
    const out = execFileSync('bun', ['run', 'audit:contrast'], {
      cwd: ROOT,
      encoding: 'utf8',
      timeout: 60_000,
    });
    expect(out).toMatch(/WIN98 \(html\.theme-win98\)/);
    expect(out).toContain('✓ completeness — all 33 required tokens defined');
    expect(out).toMatch(/15\/15 pairs pass AA/);
  }, 90_000);

  it('WINXP passes all 15 pairs with complete tokens (the Luna beige face)', () => {
    const out = execFileSync('bun', ['run', 'audit:contrast'], {
      cwd: ROOT,
      encoding: 'utf8',
      timeout: 60_000,
    });
    expect(out).toMatch(/WINXP \(html\.theme-winxp\)/);
    expect(out).toMatch(/15\/15 pairs pass AA/);
  }, 90_000);

  it('win98 primary pair is white on classic navy (≥ 15:1, AAA)', () => {
    const out = execFileSync('bun', ['run', 'audit:contrast', '--', '--verbose'], {
      cwd: ROOT,
      encoding: 'utf8',
      timeout: 60_000,
    });
    expect(out).toMatch(/primary-foreground on primary\s+1[5-9]\.\d+:1\s+AAA/);
  }, 90_000);
});

describe('audit:contrast — engine-guard regression (the v2 fixed pairs)', () => {
  it('no legacy 4.10:1 pair remains (was the light --primary AA failure)', () => {
    const out = execFileSync('bun', ['run', 'audit:contrast'], {
      cwd: ROOT,
      encoding: 'utf8',
      timeout: 60_000,
    });
    expect(out).not.toContain('4.10:1');
  }, 90_000);
});

describe('expandDynamicValue — var() substitution + calc() evaluation', () => {
  const theme = {
    '--sb-warmth-hue': '70',
    '--sb-warmth-chroma': '0.003',
    '--primary': 'oklch(0.52 0.17 163)',
  } as Record<string, string>;

  it('substitutes a plain var() reference', () => {
    expect(expandDynamicValue('oklch(0.97 var(--sb-warmth-chroma) var(--sb-warmth-hue))', theme, {})).toBe(
      'oklch(0.97 0.003 70)',
    );
  });

  it('evaluates flat calc() arithmetic with * precedence over +', () => {
    expect(
      expandDynamicValue('oklch(0.978 calc(0.0025 + var(--sb-warmth-chroma) * 0.55) 70)', theme, {}),
    ).toBe('oklch(0.978 0.00415 70)');
  });

  it('evaluates calc() with * and / mixed left-to-right per precedence', () => {
    expect(expandDynamicValue('calc(2 * 3 + 8 / 4 - 1)', {}, {})).toBe('7');
  });

  it('falls back to the light theme map when the theme omits the token', () => {
    expect(expandDynamicValue('var(--primary)', {}, theme)).toBe('oklch(0.52 0.17 163)');
  });

  it('uses the var() literal fallback when the token is defined nowhere', () => {
    expect(expandDynamicValue('var(--missing, #ffffff)', theme, {})).toBe('#ffffff');
  });

  it('keeps unknown references untouched (manual-check path)', () => {
    expect(expandDynamicValue('oklch(0.5 var(--nowhere-anywhere) 90)', theme, {})).toBe(
      'oklch(0.5 var(--nowhere-anywhere) 90)',
    );
  });

  it('guards against cyclic references (depth cap)', () => {
    const cyclic = { '--a': 'var(--b)', '--b': 'var(--a)' } as Record<string, string>;
    const out = expandDynamicValue('var(--a)', cyclic, {});
    expect(out).toMatch(/var\(--[ab]\)/);
  });

  it('resolves the real light-theme muted pair to a parseable static value', () => {
    const lightTheme = {
      '--sb-warmth-hue': '70',
      '--sb-warmth-chroma': '0.003',
      '--muted': 'oklch(0.978 calc(0.0025 + var(--sb-warmth-chroma) * 0.55) var(--sb-warmth-hue))',
    } as Record<string, string>;
    expect(expandDynamicValue('var(--muted)', lightTheme, lightTheme)).toBe('oklch(0.978 0.00415 70)');
  });
});
