import { describe, it, expect, beforeEach } from 'vitest';
import {
  getFontScale,
  setFontScale,
  applyFontScale,
  increaseFontSize,
  decreaseFontSize,
  resetFontSize,
  toggleHighContrast} from '@/utils/ui-utils';

describe('font scale', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.style.cssText = '';
  });

  it('getFontScale returns 1.0 by default', () => {
    expect(getFontScale()).toBe(1.0);
  });

  it('setFontScale persists value to localStorage', () => {
    setFontScale(1.1);
    expect(parseFloat(localStorage.getItem('smartbill_font_scale') || '0')).toBe(1.1);
  });

  it('setFontScale clamps to MAX_FONT_SCALE (1.3)', () => {
    setFontScale(2.0);
    expect(getFontScale()).toBe(1.3);
  });

  it('setFontScale clamps to MIN_FONT_SCALE (0.85)', () => {
    setFontScale(0.5);
    expect(getFontScale()).toBe(0.85);
  });

  it('applyFontScale sets document.documentElement.style.fontSize', () => {
    applyFontScale(1.2);
    expect(document.documentElement.style.fontSize).toBe('120%');
  });

  it('applyFontScale with 1.0 sets 100%', () => {
    applyFontScale(1.0);
    expect(document.documentElement.style.fontSize).toBe('100%');
  });

  it('applyFontScale with 0.85 sets 85%', () => {
    applyFontScale(0.85);
    expect(document.documentElement.style.fontSize).toBe('85%');
  });

  it('applyFontScale with 1.3 sets 130%', () => {
    applyFontScale(1.3);
    expect(document.documentElement.style.fontSize).toBe('130%');
  });

  it('increaseFontSize bumps scale by 0.05', () => {
    setFontScale(1.0);
    increaseFontSize();
    expect(getFontScale()).toBeCloseTo(1.05, 5);
  });

  it('decreaseFontSize reduces scale by 0.05', () => {
    setFontScale(1.0);
    decreaseFontSize();
    expect(getFontScale()).toBeCloseTo(0.95, 5);
  });

  it('resetFontSize restores 1.0', () => {
    setFontScale(1.2);
    resetFontSize();
    expect(getFontScale()).toBe(1.0);
  });

  it('getFontScale handles NaN in localStorage', () => {
    localStorage.setItem('smartbill_font_scale', 'abc');
    expect(getFontScale()).toBe(1.0);
  });

  it('getFontScale handles empty string in localStorage (parseFloat("")=NaN)', () => {
    localStorage.setItem('smartbill_font_scale', '');
    expect(getFontScale()).toBe(1.0);
  });

  it('getFontScale clamps a sub-min stored value (0.5 → 0.85)', () => {
    localStorage.setItem('smartbill_font_scale', '0.5');
    expect(getFontScale()).toBe(0.85);
  });

  it('getFontScale clamps a supra-max stored value (5 → 1.3)', () => {
    localStorage.setItem('smartbill_font_scale', '5');
    expect(getFontScale()).toBe(1.3);
  });

  it('getFontScale keeps an in-range stored value as-is (1.15)', () => {
    localStorage.setItem('smartbill_font_scale', '1.15');
    expect(getFontScale()).toBe(1.15);
  });

  it('getFontScale returns default when localStorage.getItem throws (Object.defineProperty mock)', () => {
    const original = Object.getOwnPropertyDescriptor(localStorage, 'getItem');
    Object.defineProperty(localStorage, 'getItem', {
      configurable: true,
      value: () => { throw new Error('denied'); }});
    try {
      expect(getFontScale()).toBe(1.0);
    } finally {
      if (original) Object.defineProperty(localStorage, 'getItem', original);
      else delete (localStorage as Record<string, unknown>).getItem;
    }
  });

  it('setFontScale silently ignores thrown localStorage.setItem (applyFontScale still fires)', () => {
    const original = Object.getOwnPropertyDescriptor(localStorage, 'setItem');
    Object.defineProperty(localStorage, 'setItem', {
      configurable: true,
      value: () => { throw new Error('write denied'); }});
    try {
      expect(() => setFontScale(1.1)).not.toThrow();
      expect(document.documentElement.style.fontSize.startsWith('110')).toBe(true);
    } finally {
      if (original) Object.defineProperty(localStorage, 'setItem', original);
      else delete (localStorage as Record<string, unknown>).setItem;
    }
  });

  it('setFontScale clamps the persisted value to 0.85..1.3 (round-trip)', () => {
    setFontScale(99);
    const stored = parseFloat(localStorage.getItem('smartbill_font_scale') || '0');
    expect(stored).toBe(1.3);
    setFontScale(-5);
    const stored2 = parseFloat(localStorage.getItem('smartbill_font_scale') || '0');
    expect(stored2).toBe(0.85);
  });

  it('increaseFontSize at MAX stays clamped at 1.3', () => {
    setFontScale(1.3);
    increaseFontSize();
    expect(getFontScale()).toBe(1.3);
  });

  it('decreaseFontSize at MIN stays clamped at 0.85', () => {
    setFontScale(0.85);
    decreaseFontSize();
    expect(getFontScale()).toBe(0.85);
  });

  it('applyFontScale is a no-op when document is undefined', () => {
    const original = globalThis.document;
    // @ts-expect-error deliberate undefined for branch coverage
    delete globalThis.document;
    try {
      expect(() => applyFontScale(1.2)).not.toThrow();
    } finally {
      globalThis.document = original;
    }
  });

  it('getFontScale returns default when localStorage is undefined (caught by try/catch)', () => {
    const original = globalThis.localStorage;
    // @ts-expect-error deliberate undefined for branch coverage
    delete globalThis.localStorage;
    try {
      expect(getFontScale()).toBe(1.0);
    } finally {
      globalThis.localStorage = original;
    }
  });
});

describe('toggleHighContrast', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.classList.remove('high-contrast');
  });

  it('returns true on first invocation (enables high-contrast)', () => {
    expect(toggleHighContrast()).toBe(true);
    expect(localStorage.getItem('smartbill_high_contrast')).toBe('1');
    expect(document.documentElement.classList.contains('high-contrast')).toBe(true);
  });

  it('returns false on second invocation (disables high-contrast)', () => {
    expect(toggleHighContrast()).toBe(true);
    expect(toggleHighContrast()).toBe(false);
    expect(localStorage.getItem('smartbill_high_contrast')).toBe('0');
    expect(document.documentElement.classList.contains('high-contrast')).toBe(false);
  });

  it('toggles back and forth on repeated invocations', () => {
    expect(toggleHighContrast()).toBe(true);
    expect(toggleHighContrast()).toBe(false);
    expect(toggleHighContrast()).toBe(true);
    expect(toggleHighContrast()).toBe(false);
  });
});
