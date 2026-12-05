import { describe, it, expect } from 'vitest';
import {
  designSystem,
  typeScale,
  lineHeightFor,
  fluidInterpolation,
  type DesignSystem,
} from '../../../design-system.config';

describe('designSystem — single source of truth', () => {
  it('exports a frozen-ish config object', () => {
    expect(designSystem).toHaveProperty('grid');
    expect(designSystem).toHaveProperty('type');
    expect(designSystem).toHaveProperty('lineHeight');
    expect(designSystem).toHaveProperty('viewport');
    expect(designSystem).toHaveProperty('space');
    expect(designSystem).toHaveProperty('radius');
    expect(designSystem).toHaveProperty('optical');
  });

  it('uses a 4pt micro grid (every 8pt value is also a 4pt value)', () => {
    expect(designSystem.grid).toBe(4);
  });

  it('uses Major-Third type scale (r=1.25) with 16px base', () => {
    expect(designSystem.type.base).toBe(16);
    expect(designSystem.type.ratio).toBe(1.25);
  });

  it('declares k bounds (minK=-1 → xs, maxK=4 → 2xl)', () => {
    expect(designSystem.type.minK).toBe(-1);
    expect(designSystem.type.maxK).toBe(4);
  });

  it('uses 1.4 line-height multiplier (comfortable reading rhythm)', () => {
    expect(designSystem.lineHeight.multiplier).toBe(1.4);
    expect(designSystem.lineHeight.snap).toBe(true);
  });

  it('uses mobile-first viewport bounds (320 mobile, 1024 desktop)', () => {
    expect(designSystem.viewport.min).toBe(320);
    expect(designSystem.viewport.max).toBe(1024);
    expect(designSystem.viewport.max).toBeGreaterThan(designSystem.viewport.min);
  });

  it('space scale is hybrid Fibonacci / 8pt (all multiples of grid)', () => {
    expect(designSystem.space).toEqual([4, 8, 12, 16, 24, 32, 48]);
    for (const v of designSystem.space) {
      expect(v % designSystem.grid).toBe(0);
    }
  });

  it('radius scale covers no-radius → pill (full range, all 4pt multiples)', () => {
    expect(designSystem.radius).toEqual([0, 4, 8, 12, 16, 20, 9999]);
    for (const r of designSystem.radius) {
      if (r === 9999) continue;
      expect(r % designSystem.grid).toBe(0);
    }
  });

  it('ENGINE v2 — fractional-utility policy is round-down-to-grid', () => {
    expect(designSystem.fractionalPolicy).toBe('round-down-to-grid');
  });

  it('ENGINE v2 — z-index ladder is multiples of 10 + 9999', () => {
    const { ladder } = designSystem.zIndex;
    expect(ladder[ladder.length - 1]).toBe(9999);
    for (const z of ladder.slice(0, -1)) {
      expect(z % 10).toBe(0);
    }
    expect(designSystem.zIndex.tokens).toEqual({
      base: 0, sticky: 20, dropdown: 50, modal: 70, popover: 80, overlay: 90, toast: 100,
    });
  });

  it('ENGINE v2 — contrast contract enforces WCAG AA thresholds', () => {
    expect(designSystem.contrast.textMin).toBe(4.5);
    expect(designSystem.contrast.uiMin).toBe(3.0);
  });

  it('ENGINE v2 — type scale snap tolerance is 1px', () => {
    expect(designSystem.type.snapTolerance).toBe(1);
  });

  it('optical descender ratio is 0.25 (≈4px at 16px font)', () => {
    expect(designSystem.optical.descenderRatio).toBe(0.25);
    expect(16 * designSystem.optical.descenderRatio).toBe(4);
  });
});

describe('typeScale() — Major-Third progression', () => {
  const ts = typeScale();
  const byK = Object.fromEntries(ts.map((t) => [t.k, t.px]));

  it('produces 6 entries (k = -1..4)', () => {
    expect(ts).toHaveLength(6);
    expect(Object.keys(byK).sort()).toEqual(['-1', '0', '1', '2', '3', '4']);
  });

  it('k=0 → base (16px)', () => {
    expect(byK[0]).toBe(16);
  });

  it('k=-1 → 13px (16 / 1.25 = 12.8, rounded)', () => {
    expect(byK[-1]).toBe(13);
  });

  it('k=1 → 20px (16 × 1.25)', () => {
    expect(byK[1]).toBe(20);
  });

  it('k=2 → 25px (16 × 1.25² = 25.0)', () => {
    expect(byK[2]).toBe(25);
  });

  it('k=3 → 31px (16 × 1.25³ = 31.25, rounded)', () => {
    expect(byK[3]).toBe(31);
  });

  it('k=4 → 39px (16 × 1.25⁴ = 39.06, rounded)', () => {
    expect(byK[4]).toBe(39);
  });

  it('each step is ≈ 1.25× the previous (Major-Third)', () => {
    const sorted = ts.map((t) => t.px);
    for (let i = 1; i < sorted.length; i++) {
      const ratio = sorted[i] / sorted[i - 1];
      expect(ratio).toBeGreaterThan(1.2);
      expect(ratio).toBeLessThan(1.3);
    }
  });

  it('respects custom minK / maxK bounds', () => {
    const custom: DesignSystem = {
      ...designSystem,
      type: { base: 16, ratio: 1.25, minK: 0, maxK: 2 },
    };
    const ts2 = typeScale(custom);
    expect(ts2).toHaveLength(3);
    expect(ts2.map((t) => t.px)).toEqual([16, 20, 25]);
  });
});

describe('lineHeightFor() — LH = ⌈FS × 1.4 ÷ grid⌉ × grid', () => {
  it('snaps 13px → 20px (13×1.4=18.2 → ⌈4.55⌉×4=20)', () => {
    expect(lineHeightFor(13)).toBe(20);
  });

  it('snaps 16px → 24px (16×1.4=22.4 → ⌈5.60⌉×4=24)', () => {
    expect(lineHeightFor(16)).toBe(24);
  });

  it('snaps 20px → 28px (20×1.4=28.0 → 28)', () => {
    expect(lineHeightFor(20)).toBe(28);
  });

  it('snaps 25px → 36px (25×1.4=35.0 → ⌈8.75⌉×4=36)', () => {
    expect(lineHeightFor(25)).toBe(36);
  });

  it('snaps 31px → 44px (31×1.4=43.4 → ⌈10.85⌉×4=44)', () => {
    expect(lineHeightFor(31)).toBe(44);
  });

  it('snaps 39px → 56px (39×1.4=54.6 → ⌈13.65⌉×4=56)', () => {
    expect(lineHeightFor(39)).toBe(56);
  });

  it('always returns a grid multiple (4pt)', () => {
    for (let fs = 8; fs <= 80; fs++) {
      const lh = lineHeightFor(fs);
      expect(lh % 4).toBe(0);
    }
  });

  it('always returns LH ≥ FS × multiplier (rounding UP)', () => {
    for (let fs = 8; fs <= 80; fs++) {
      const lh = lineHeightFor(fs);
      expect(lh).toBeGreaterThanOrEqual(Math.ceil(fs * 1.4));
    }
  });

  it('honors snap: false (returns raw float)', () => {
    const custom: DesignSystem = {
      ...designSystem,
      lineHeight: { multiplier: 1.4, snap: false },
    };
    expect(lineHeightFor(13, custom)).toBe(18.2);
    expect(lineHeightFor(16, custom)).toBe(22.4);
  });

  it('honors custom multiplier', () => {
    const custom: DesignSystem = {
      ...designSystem,
      lineHeight: { multiplier: 1.5, snap: true },
    };
    expect(lineHeightFor(16, custom)).toBe(24);
    expect(lineHeightFor(13, custom)).toBe(20);
  });

  it('honors custom grid size', () => {
    const custom: DesignSystem = {
      ...designSystem,
      grid: 8,
    };
    expect(lineHeightFor(16, custom)).toBe(24);
    expect(lineHeightFor(20, custom)).toBe(32);
  });
});

describe('fluidInterpolation() — clamp(S_min, b + m·vw, S_max)', () => {
  it('returns slope m = (S_max − S_min) / (V_max − V_min)', () => {
    const r = fluidInterpolation(16, 48);
    expect(r.m).toBeCloseTo(32 / 704, 6);
  });

  it('returns intercept b = S_min − m · V_min', () => {
    const r = fluidInterpolation(16, 48);
    expect(r.b).toBeCloseTo(16 - (32 / 704) * 320, 6);
  });

  it('mVw is m × 100 rounded to 2 decimal places', () => {
    const r = fluidInterpolation(16, 48);
    expect(r.mVw).toBe(4.55);
  });

  it('bPx is b rounded to 2 decimal places', () => {
    const r = fluidInterpolation(16, 48);
    expect(r.bPx).toBe(1.45);
  });

  it('emits a valid CSS clamp() expression', () => {
    const r = fluidInterpolation(16, 48);
    expect(r.css).toMatch(/^clamp\(/);
    expect(r.css).toMatch(/\)$/);
    expect(r.css).toContain('16px');        
    expect(r.css).toContain('48px');        
    expect(r.css).toContain('vw');          
    expect(r.css).toContain('1.45px');      
    expect(r.css).toContain('4.55vw');      
  });

  it('preserves S_min and S_max in the CSS output (mobile→S_min, desktop→S_max)', () => {
    const r = fluidInterpolation(20, 31);
    expect(r.css).toContain('20px');
    expect(r.css).toContain('31px');
  });

  it('produces identical S_min when S_min === S_max (no scaling)', () => {
    const r = fluidInterpolation(32, 32);
    expect(r.m).toBe(0);
    expect(r.b).toBe(32);
    expect(r.css).toContain('32px');
  });

  it('interpolates correctly for the 4 fluid tokens shipped in design-tokens.css', () => {
    expect(fluidInterpolation(16, 48).css).toContain('4.55vw');
    expect(fluidInterpolation(24, 40).css).toContain('2.27vw');
    expect(fluidInterpolation(20, 31).css).toContain('1.56vw');
    expect(fluidInterpolation(48, 64).css).toContain('2.27vw');
  });

  it('honors custom viewport bounds', () => {
    const custom: DesignSystem = {
      ...designSystem,
      viewport: { min: 400, max: 1200 },
    };
    const r = fluidInterpolation(16, 48, custom);
    expect(r.m).toBeCloseTo(0.04, 6);
    expect(r.b).toBeCloseTo(0, 6);
  });
});
