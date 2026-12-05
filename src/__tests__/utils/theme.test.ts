import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  THEME_CLASSES,
  THEME_ORDER,
  EXPLICIT_THEME_CYCLE,
  ALL_THEME_CLASSES,
  ACCENT_OPTIONS,
  DEFAULT_ACCENT,
  applyTheme,
  applyAccent,
  isAccentSupported,
} from '@/utils/theme';

describe('THEME_CLASSES', () => {
  it('contains exactly 4 named themes (grayscale, dark, win98, winxp)', () => {
    expect(THEME_CLASSES.grayscale).toEqual(['grayscale']);
    expect(THEME_CLASSES.dark).toEqual(['dark']);
    expect(THEME_CLASSES.win98).toEqual(['theme-win98']);
    expect(THEME_CLASSES.winxp).toEqual(['theme-winxp']);
    expect(Object.keys(THEME_CLASSES)).toHaveLength(4);
  });
});

describe('THEME_ORDER', () => {
  it('contains 6 entries (light, grayscale, dark, win98, winxp, system)', () => {
    expect(THEME_ORDER).toHaveLength(6);
    expect(THEME_ORDER).toContain('light');
    expect(THEME_ORDER).toContain('dark');
    expect(THEME_ORDER).toContain('system');
    expect(THEME_ORDER).toContain('grayscale');
    expect(THEME_ORDER).toContain('win98');
    expect(THEME_ORDER).toContain('winxp');
  });
});

describe('EXPLICIT_THEME_CYCLE', () => {
  it('excludes system (cannot cycle into a system-dependent mode)', () => {
    expect(EXPLICIT_THEME_CYCLE).not.toContain('system');
  });

  it('includes 5 themes (light, dark, grayscale, win98, winxp)', () => {
    expect(EXPLICIT_THEME_CYCLE).toHaveLength(5);
    expect(EXPLICIT_THEME_CYCLE).toContain('light');
    expect(EXPLICIT_THEME_CYCLE).toContain('dark');
    expect(EXPLICIT_THEME_CYCLE).toContain('grayscale');
    expect(EXPLICIT_THEME_CYCLE).toContain('win98');
    expect(EXPLICIT_THEME_CYCLE).toContain('winxp');
  });
});

describe('ALL_THEME_CLASSES', () => {
  it('contains every CSS class applyTheme may add', () => {
    expect(ALL_THEME_CLASSES).toContain('dark');
    expect(ALL_THEME_CLASSES).toContain('grayscale');
    expect(ALL_THEME_CLASSES).toContain('theme-win98');
    expect(ALL_THEME_CLASSES).toContain('theme-winxp');
    expect(ALL_THEME_CLASSES).toHaveLength(4);
  });
});

describe('applyTheme', () => {
  beforeEach(() => {
    document.documentElement.className = '';
  });

  it('light: no class added', () => {
    applyTheme('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(document.documentElement.classList.contains('grayscale')).toBe(false);
  });

  it('dark: adds dark class', () => {
    applyTheme('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });

  it('grayscale: adds grayscale class', () => {
    applyTheme('grayscale');
    expect(document.documentElement.classList.contains('grayscale')).toBe(true);
  });

  it('win98: adds theme-win98 class', () => {
    applyTheme('win98');
    expect(document.documentElement.classList.contains('theme-win98')).toBe(true);
    expect(document.documentElement.classList.contains('theme-winxp')).toBe(false);
  });

  it('winxp: adds theme-winxp class', () => {
    applyTheme('winxp');
    expect(document.documentElement.classList.contains('theme-winxp')).toBe(true);
    expect(document.documentElement.classList.contains('theme-win98')).toBe(false);
  });

  it('switching retro themes removes the previous skin class', () => {
    applyTheme('win98');
    applyTheme('winxp');
    expect(document.documentElement.classList.contains('theme-win98')).toBe(false);
    expect(document.documentElement.classList.contains('theme-winxp')).toBe(true);
  });

  it('unrecognized preference: falls back to light (no class added)', () => {
    applyTheme('some-removed-theme');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(document.documentElement.classList.contains('grayscale')).toBe(false);
  });

  it('system with no OS preference + no legacy key: no dark class', () => {
    applyTheme('system');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });

  it('system with legacy smartbill_dark_mode=true: adds dark class', () => {
    localStorage.setItem('smartbill_dark_mode', 'true');
    applyTheme('system');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    localStorage.removeItem('smartbill_dark_mode');
  });

  it('null/undefined pref behaves like system', () => {
    document.documentElement.className = '';
    applyTheme(null);
    expect(document.documentElement.classList.contains('grayscale')).toBe(false);
    expect(document.documentElement.classList.contains('theme-colorful')).toBe(false);
  });

  it('custom element param: applies classes to provided element', () => {
    const el = document.createElement('div');
    applyTheme('dark', el);
    expect(el.classList.contains('dark')).toBe(true);
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });

  it('returns early when the target element is null', () => {
    document.documentElement.className = 'pre-existing';
    applyTheme('dark', null as unknown as HTMLElement);
    expect(document.documentElement.className).toBe('pre-existing');
  });

  it('returns early when the target element is undefined (default param picks up documentElement)', () => {
    document.documentElement.className = 'pre-existing';
    applyTheme('dark', undefined);
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });

  it('sets darkActive=true when prefers-color-scheme: dark matches', () => {
    const matchMediaSpy = vi.fn().mockImplementation((query: string) => ({
      matches: query === '(prefers-color-scheme: dark)',
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
    vi.stubGlobal('matchMedia', matchMediaSpy);
    document.documentElement.className = '';
    applyTheme('system');
    expect(matchMediaSpy).toHaveBeenCalledWith('(prefers-color-scheme: dark)');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    vi.unstubAllGlobals();
  });

  it('SSR: document undefined → default param evaluates to undefined → if(!el) returns', async () => {
    vi.resetModules();
    vi.stubGlobal('document', undefined);
    try {
      const themeModule = await import('@/utils/theme');
      expect(() => themeModule.applyTheme('dark')).not.toThrow();
    } finally {
      vi.unstubAllGlobals();
      vi.resetModules();
    }
  });

  it('applyAccent returns early when document is undefined (SSR)', async () => {
    vi.resetModules();
    vi.stubGlobal('document', undefined);
    try {
      const themeModule = await import('@/utils/theme');
      expect(() => themeModule.applyAccent('blue')).not.toThrow();
    } finally {
      vi.unstubAllGlobals();
      vi.resetModules();
    }
  });
});

describe('applyAccent', () => {
  beforeEach(() => {
    document.documentElement.style.cssText = '';
    document.documentElement.className = '';
  });

  it('resets CSS variables for null/default key', () => {
    document.documentElement.style.setProperty('--primary', 'red');
    applyAccent(null);
    expect(document.documentElement.style.getPropertyValue('--primary')).toBe('');
  });

  it('resets for "default" key', () => {
    document.documentElement.style.setProperty('--primary', 'red');
    applyAccent('default');
    expect(document.documentElement.style.getPropertyValue('--primary')).toBe('');
  });

  it('resets for DEFAULT_ACCENT (emerald)', () => {
    document.documentElement.style.setProperty('--primary', 'red');
    applyAccent(DEFAULT_ACCENT);
    expect(document.documentElement.style.getPropertyValue('--primary')).toBe('');
  });

  it('sets --primary for a known accent key (blue, light theme)', () => {
    applyAccent('blue');
    expect(document.documentElement.style.getPropertyValue('--primary')).toMatch(/oklch/);
  });

  it('sets --primary for a known accent key (dark theme)', () => {
    document.documentElement.classList.add('dark');
    applyAccent('blue');
    expect(document.documentElement.style.getPropertyValue('--primary')).toMatch(/oklch/);
  });

  it('does nothing for unknown accent key', () => {
    applyAccent('nonexistent');
    expect(document.documentElement.style.getPropertyValue('--primary')).toBe('');
  });

  it('sets --chart-1 variable for known accent', () => {
    applyAccent('violet');
    expect(document.documentElement.style.getPropertyValue('--chart-1')).toMatch(/oklch/);
  });

  it('sets --win-accent for known accent', () => {
    applyAccent('red');
    expect(document.documentElement.style.getPropertyValue('--win-accent')).toMatch(/oklch/);
  });
});

describe('isAccentSupported', () => {
  it('returns true for light', () => {
    expect(isAccentSupported('light')).toBe(true);
  });

  it('returns true for dark', () => {
    expect(isAccentSupported('dark')).toBe(true);
  });

  it('returns true for system', () => {
    expect(isAccentSupported('system')).toBe(true);
  });

  it('returns true for null/undefined', () => {
    expect(isAccentSupported(null)).toBe(true);
    expect(isAccentSupported(undefined)).toBe(true);
    expect(isAccentSupported('')).toBe(true);
  });

  it('returns false for grayscale', () => {
    expect(isAccentSupported('grayscale')).toBe(false);
  });

  it('returns false for the retro skins (fixed, historically-authentic palettes)', () => {
    expect(isAccentSupported('win98')).toBe(false);
    expect(isAccentSupported('winxp')).toBe(false);
  });

});

describe('ACCENT_OPTIONS', () => {
  it('contains 20+ accent options', () => {
    expect(ACCENT_OPTIONS.length).toBeGreaterThanOrEqual(20);
  });

  it('emerald is the first/default option', () => {
    expect(ACCENT_OPTIONS[0].key).toBe('emerald');
  });

  it('each option has the required fields', () => {
    ACCENT_OPTIONS.forEach(o => {
      expect(o.key).toBeTruthy();
      expect(o.label).toBeTruthy();
      expect(typeof o.L).toBe('number');
      expect(typeof o.C).toBe('number');
      expect(typeof o.darkL).toBe('number');
      expect(typeof o.darkC).toBe('number');
      expect(typeof o.hue).toBe('number');
      expect(o.swatch).toMatch(/oklch/);
    });
  });

  it('options have unique keys', () => {
    const keys = ACCENT_OPTIONS.map(o => o.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('yellow/lime/amber have darkText=true (light theme)', () => {
    const yellow = ACCENT_OPTIONS.find(o => o.key === 'yellow');
    const lime = ACCENT_OPTIONS.find(o => o.key === 'lime');
    const amber = ACCENT_OPTIONS.find(o => o.key === 'amber');
    expect(yellow?.darkText).toBe(true);
    expect(lime?.darkText).toBe(true);
    expect(amber?.darkText).toBe(true);
  });
});
