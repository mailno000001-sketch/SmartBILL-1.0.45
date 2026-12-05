
import { describe, it, expect } from 'vitest';
import { sliderToKelvin, warmthToOklch } from '@/utils/color-temp';

describe('sliderToKelvin — the piecewise linear slider→Kelvin map', () => {
  it('anchors the three labelled points: 0 → 10000K, 50 → 6500K (D65), 100 → 2700K', () => {
    expect(sliderToKelvin(0)).toBe(10000);
    expect(sliderToKelvin(50)).toBe(6500);
    expect(sliderToKelvin(100)).toBe(2700);
  });

  it('interpolates linearly on the cool half (0–50): 25 → 8250K', () => {
    expect(sliderToKelvin(25)).toBe(8250);
  });

  it('interpolates linearly on the warm half (50–100): 75 → 4600K', () => {
    expect(sliderToKelvin(75)).toBe(4600);
  });

  it('clamps out-of-range input (negative → 10000K, >100 → 2700K)', () => {
    expect(sliderToKelvin(-20)).toBe(10000);
    expect(sliderToKelvin(150)).toBe(2700);
  });

  it('the two half-maps agree at the D65 seam (exactly 50 both ways)', () => {
    const justBelow = sliderToKelvin(50);
    expect(justBelow).toBe(6500);
  });
});

describe('warmthToOklch — the blackbody → OKLCH pipeline', () => {
  it('cool extreme (0): sky-blue hue ≈ 266°, gentle ice-blue chroma ≈ 0.014', () => {
    const { hue, chroma, kelvin } = warmthToOklch(0);
    expect(kelvin).toBe(10000);
    expect(hue).toBeGreaterThan(255);
    expect(hue).toBeLessThan(275);
    expect(chroma).toBeGreaterThan(0.010);
    expect(chroma).toBeLessThan(0.018);
  });

  it('warm extreme (100): golden-amber hue ≈ 60°, soft ivory chroma ≈ 0.028', () => {
    const { hue, chroma, kelvin } = warmthToOklch(100);
    expect(kelvin).toBe(2700);
    expect(hue).toBeGreaterThan(55);
    expect(hue).toBeLessThan(65);
    expect(chroma).toBeGreaterThan(0.024);
    expect(chroma).toBeLessThan(0.032);
  });

  it('perceptual asymmetry: max cool chroma is roughly HALF the max warm chroma', () => {
    const warm = warmthToOklch(100).chroma;
    const cool = warmthToOklch(0).chroma;
    expect(cool).toBeLessThan(warm * 0.75);
    expect(cool).toBeGreaterThan(warm * 0.3);
  });

  it('neutral point (50): pinned to the v9 "Ivory" whisper (hue 70, chroma 0.003)', () => {
    const { hue, chroma, kelvin } = warmthToOklch(50);
    expect(hue).toBe(70);
    expect(chroma).toBe(0.003);
    expect(kelvin).toBe(6500);
  });

  it('the neutral pin band is continuous across the D65 seam (no hue flicker at 49/50/51)', () => {
    const a = warmthToOklch(49);
    const b = warmthToOklch(50);
    const c = warmthToOklch(51);
    expect(a.hue).toBe(70);
    expect(b.hue).toBe(70);
    expect(c.hue).toBe(70);
    expect(a.chroma).toBe(0.003);
    expect(c.chroma).toBe(0.003);
  });

  it('the neutral band extends ~±10 slider steps around D65 (40 and 60 stay pinned)', () => {
    expect(warmthToOklch(40).hue).toBe(70);
    expect(warmthToOklch(60).hue).toBe(70);
  });

  it('clear of the pin band the hue takes the locus direction again (25 → cool, 75 → warm)', () => {
    expect(warmthToOklch(25).hue).toBeGreaterThan(255); 
    expect(warmthToOklch(75).hue).toBeGreaterThan(55);  
    expect(warmthToOklch(75).hue).toBeLessThan(70);
  });

  it('clamps out-of-range input exactly like sliderToKelvin', () => {
    expect(warmthToOklch(-20).kelvin).toBe(10000);
    expect(warmthToOklch(150).kelvin).toBe(2700);
    expect(warmthToOklch(-20).hue).toBeCloseTo(warmthToOklch(0).hue, 10);
    expect(warmthToOklch(150).chroma).toBeCloseTo(warmthToOklch(100).chroma, 10);
  });

  it('the kelvin readout is an integer (UI prints `{kelvin}K` via tabular-nums)', () => {
    for (const w of [0, 17, 33, 50, 66, 84, 100]) {
      const k = warmthToOklch(w).kelvin;
      expect(Number.isInteger(k)).toBe(true);
    }
  });

  it('the Kelvin readout is strictly non-increasing across the full slider sweep', () => {
    let prev = Infinity;
    for (let w = 0; w <= 100; w += 1) {
      const k = warmthToOklch(w).kelvin;
      expect(k, `warmth ${w} read ${k}K after ${prev}K — a warmer position must never read cooler`).toBeLessThanOrEqual(prev);
      prev = k;
    }
    expect(warmthToOklch(0).kelvin).toBe(10000);
    expect(warmthToOklch(100).kelvin).toBe(2700);
  });

  it('documented physical anchors match the PreferencesTab labels (10000K ↔ 2700K)', () => {
    expect(sliderToKelvin(0)).toBe(10000);
    expect(sliderToKelvin(100)).toBe(2700);
  });
});
