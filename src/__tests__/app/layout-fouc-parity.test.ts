import { describe, it, expect, vi } from 'vitest';
import { THEME_CLASSES, ALL_THEME_CLASSES, THEME_ORDER, applyAccent, ACCENT_OPTIONS } from '@/utils/theme';
import { warmthToOklch } from '@/utils/color-temp';
import { getFontScale } from '@/utils/ui-utils';
import { TEXT_STYLES, applyTextStyle } from '@/utils/textStyles';
import { readFileSync } from 'fs';
import { join } from 'path';

const layoutSource = readFileSync(
  join(process.cwd(), 'src/app/layout.tsx'),
  'utf-8',
);

describe('FOUC script ↔ theme.ts parity', () => {
  it('THEME_ORDER covers all themes the FOUC script handles', () => {
    const foucThemes: string[] = [];
    const regex = /pref\s*===\s*'([a-z][a-z0-9]*)'/g;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(layoutSource)) !== null) {
      if (!foucThemes.includes(match[1])) foucThemes.push(match[1]);
    }
    for (const theme of THEME_ORDER) {
      if (theme === 'light') continue;
      expect(foucThemes, `FOUC script missing branch for theme "${theme}"`).toContain(theme);
    }
  });

  it('every theme in THEME_CLASSES has a matching class-addition in the FOUC script', () => {
    for (const [themeName, classes] of Object.entries(THEME_CLASSES)) {
      const branchRegex = new RegExp(
        `pref\\s*===\\s*'${themeName}'\\s*\\)\\s*\\{[^}]*html\\.classList\\.add\\(([^)]+)\\)`,
      );
      const match = layoutSource.match(branchRegex);
      expect(match, `FOUC script missing classList.add for theme "${themeName}"`).not.toBeNull();
      if (!match) continue;

      const foucClasses = match[1]
        .split(',')
        .map((s) => s.trim().replace(/['"`]/g, ''))
        .filter(Boolean);

      for (const cls of classes) {
        expect(
          foucClasses,
          `FOUC script doesn't add class "${cls}" for theme "${themeName}"`,
        ).toContain(cls);
      }
    }
  });

  it('ALL_THEME_CLASSES matches the FOUC script\'s classList.remove list', () => {
    const removeMatch = layoutSource.match(/html\.classList\.remove\(([^)]+)\)/);
    expect(removeMatch, 'FOUC script missing classList.remove call').not.toBeNull();
    if (!removeMatch) return;

    const foucRemoveClasses = removeMatch[1]
      .split(',')
      .map((s) => s.trim().replace(/['"`]/g, ''))
      .filter(Boolean)
      .sort();

    const expectedRemoveClasses = [...ALL_THEME_CLASSES].sort();

    for (const cls of expectedRemoveClasses) {
      expect(
        foucRemoveClasses,
        `FOUC script's classList.remove is missing "${cls}"`,
      ).toContain(cls);
    }
  });

  it('FOUC script handles the system/null/undefined case (prefers-color-scheme)', () => {
    expect(layoutSource).toMatch(/prefers-color-scheme:\s*dark/);
    expect(layoutSource).toMatch(/pref\s*===\s*'system'/);
  });

  it('FOUC script handles the legacy smartbill_dark_mode key', () => {
    expect(layoutSource).toMatch(/smartbill_dark_mode/);
  });

  it('FOUC script restores high-contrast mode before paint', () => {
    expect(layoutSource).toMatch(/smartbill_high_contrast/);
  });
});

describe('FOUC script ↔ color-temp.ts warmth parity', () => {
  const warmthMatch = layoutSource.match(
    /var warmth = parseInt\(localStorage\.getItem\('smartbill_warmth'\)[\s\S]*?setProperty\('--sb-warmth-chroma', String\(wChroma\)\);\s*\}/,
  );

  function runFoucWarmth(warmth: number | null): { hue: number; chroma: number } | null {
    expect(warmthMatch, 'FOUC warmth block not found in layout.tsx').not.toBeNull();
    if (!warmthMatch) return null;
    const captured: Record<string, string> = {};
    const fakeStorage = {
      getItem: (k: string) => (k === 'smartbill_warmth' ? (warmth === null ? null : String(warmth)) : null),
    };
    const fakeHtml = {
      style: {
        setProperty: (name: string, value: string) => {
          captured[name] = value;
        },
      },
    };
    const fn = new Function('localStorage', 'html', warmthMatch[0]);
    fn(fakeStorage, fakeHtml);
    if (captured['--sb-warmth-hue'] === undefined) return null;
    return {
      hue: parseFloat(captured['--sb-warmth-hue']),
      chroma: parseFloat(captured['--sb-warmth-chroma']),
    };
  }

  it('the FOUC warmth block exists in layout.tsx', () => {
    expect(warmthMatch).not.toBeNull();
  });

  it('FOUC default (missing key) matches warmthToOklch(50) — the neutral D65 point', () => {
    const fouc = runFoucWarmth(null);
    const mod = warmthToOklch(50);
    expect(fouc).not.toBeNull();
    expect(fouc!.hue).toBeCloseTo(mod.hue, 10);
    expect(fouc!.chroma).toBeCloseTo(mod.chroma, 10);
  });

  it('FOUC output matches warmthToOklch() EXACTLY at every probe position (0–100 sweep)', () => {
    const probes = [0, 5, 10, 20, 25, 30, 40, 45, 49, 50, 51, 55, 60, 70, 75, 80, 90, 95, 100];
    for (const w of probes) {
      const fouc = runFoucWarmth(w);
      const mod = warmthToOklch(w);
      expect(fouc, `FOUC warmth block produced nothing for slider=${w}`).not.toBeNull();
      expect(
        fouc!.hue,
        `hue drift at slider=${w}: FOUC=${fouc!.hue} vs module=${mod.hue}`,
      ).toBeCloseTo(mod.hue, 10);
      expect(
        fouc!.chroma,
        `chroma drift at slider=${w}: FOUC=${fouc!.chroma} vs module=${mod.chroma}`,
      ).toBeCloseTo(mod.chroma, 10);
    }
  });

  it('FOUC clamps out-of-range stored values exactly like the module', () => {
    expect(runFoucWarmth(-20)!.hue).toBeCloseTo(warmthToOklch(0).hue, 10);
    expect(runFoucWarmth(150)!.chroma).toBeCloseTo(warmthToOklch(100).chroma, 10);
  });

  it('a non-numeric stored value is ignored (isNaN guard — no setProperty at all)', () => {
    const result = runFoucWarmthWithRaw('abc');
    expect(result).toBeNull();
  });

  function runFoucWarmthWithRaw(raw: string): { hue: number; chroma: number } | null {
    if (!warmthMatch) return null;
    const captured: Record<string, string> = {};
    const fakeStorage = { getItem: () => raw };
    const fakeHtml = {
      style: { setProperty: (n: string, v: string) => { captured[n] = v; } },
    };
    const fn = new Function('localStorage', 'html', warmthMatch[0]);
    fn(fakeStorage, fakeHtml);
    if (captured['--sb-warmth-hue'] === undefined) return null;
    return { hue: parseFloat(captured['--sb-warmth-hue']), chroma: parseFloat(captured['--sb-warmth-chroma']) };
  }
});

describe('FOUC script ↔ theme.ts accent parity', () => {
  const accentBlockMatch = layoutSource.match(
    /var accent = localStorage\.getItem\('smartbill_accent'\);[\s\S]*?setProperty\('--chart-1', p\);\s*\}\s*\}/,
  );

  function runFoucAccent(
    accentKey: string,
    pref: string | null,
    darkMode: string | null = null,
  ): Record<string, string> {
    expect(accentBlockMatch, 'FOUC accent block not found in layout.tsx').not.toBeNull();
    if (!accentBlockMatch) return {};
    const captured: Record<string, string> = {};
    const fakeStorage = {
      getItem: (k: string) =>
        k === 'smartbill_accent'
          ? accentKey
          : k === 'smartbill_theme_pref'
            ? pref
            : k === 'smartbill_dark_mode'
              ? darkMode
              : null,
    };
    const fakeHtml = {
      style: { setProperty: (n: string, v: string) => { captured[n] = v; } },
    };
    const fakeWindow = { matchMedia: () => ({ matches: false }) };
    const fn = new Function('localStorage', 'html', 'pref', 'window', 'darkMode', accentBlockMatch[0]);
    fn(fakeStorage, fakeHtml, pref, fakeWindow, darkMode);
    return captured;
  }

  function runModuleAccent(key: string, dark: boolean): Record<string, string> {
    const el = document.documentElement;
    const captured: Record<string, string> = {};
    el.classList.toggle('dark', dark);
    const spy = vi.spyOn(el.style, 'setProperty');
    spy.mockImplementation((property: string, value: string | null, _priority?: string) => {
      captured[property] = value as string;
    });
    try {
      applyAccent(key);
    } finally {
      spy.mockRestore();
      el.classList.remove('dark');
    }
    return captured;
  }

  const ACCENT_PROPS = [
    '--primary', '--primary-foreground', '--ring', '--accent', '--accent-foreground',
    '--sidebar-primary', '--sidebar-primary-foreground', '--sidebar-accent',
    '--sidebar-accent-foreground', '--sidebar-ring', '--win-accent',
    '--win-accent-strong', '--win-accent-soft', '--sb-success', '--chart-1',
  ];

  it('the FOUC accent block exists in layout.tsx', () => {
    expect(accentBlockMatch).not.toBeNull();
  });

  it('DATA PARITY: the inline accentMap matches ACCENT_OPTIONS field-for-field (minus emerald)', () => {
    const expected = ACCENT_OPTIONS.filter((o) => o.key !== 'emerald');
    expect(accentBlockMatch).not.toBeNull();
    if (!accentBlockMatch) return;
    for (const opt of expected) {
      const re = new RegExp(`${opt.key}:\\s*\\{L:([\\d.]+),C:([\\d.]+),dL:([\\d.]+),dC:([\\d.]+),H:([\\d.]+),dt:(true|false)\\}`);
      const m = accentBlockMatch[0].match(re);
      expect(
        m,
        `FOUC accentMap entry "${opt.key}" missing or malformed ` +
          `(expected {L:${opt.L},C:${opt.C},dL:${opt.darkL},dC:${opt.darkC},H:${opt.hue},dt:${opt.darkText === true}})`,
      ).not.toBeNull();
      if (!m) continue;
      expect(Number(m[1]), `accent "${opt.key}" L drifted (FOUC ${m[1]} vs ${opt.L})`).toBeCloseTo(opt.L, 10);
      expect(Number(m[2]), `accent "${opt.key}" C drifted (FOUC ${m[2]} vs ${opt.C})`).toBeCloseTo(opt.C, 10);
      expect(Number(m[3]), `accent "${opt.key}" dL drifted (FOUC ${m[3]} vs ${opt.darkL})`).toBeCloseTo(opt.darkL, 10);
      expect(Number(m[4]), `accent "${opt.key}" dC drifted (FOUC ${m[4]} vs ${opt.darkC})`).toBeCloseTo(opt.darkC, 10);
      expect(Number(m[5]), `accent "${opt.key}" H drifted (FOUC ${m[5]} vs ${opt.hue})`).toBeCloseTo(opt.hue, 10);
      expect(m[6] === 'true', `accent "${opt.key}" dt drifted (FOUC ${m[6]} vs ${opt.darkText === true})`).toBe(opt.darkText === true);
    }
    const foucKeys = [...accentBlockMatch[0].matchAll(/([a-z]+):\s*\{L:[\d.]+,C:/g)].map((m) => m[1]);
    expect(foucKeys.sort()).toEqual(expected.map((o) => o.key).sort());
  });

  it('BEHAVIORAL PARITY: FOUC output === applyAccent() for EVERY accent × light/dark', () => {
    const accents = ACCENT_OPTIONS.filter((o) => o.key !== 'emerald').map((o) => o.key);
    for (const key of accents) {
      for (const dark of [false, true]) {
        const pref = dark ? 'dark' : 'light';
        const fouc = runFoucAccent(key, pref);
        const mod = runModuleAccent(key, dark);
        for (const prop of ACCENT_PROPS) {
          expect(
            fouc[prop],
            `accent "${key}" (${pref}): FOUC ${prop} mismatch — ` +
              `FOUC="${fouc[prop] ?? '<unset>'}" vs applyAccent="${mod[prop] ?? '<unset>'}"`,
          ).toBe(mod[prop]);
        }
      }
    }
  });

  it('FOUC applies NOTHING for the default accents (emerald/default) — matching applyAccent\'s reset path', () => {
    expect(Object.keys(runFoucAccent('emerald', 'light'))).toEqual([]);
    expect(Object.keys(runFoucAccent('default', 'light'))).toEqual([]);
    expect(Object.keys(runFoucAccent('', 'dark'))).toEqual([]);
  });

  it('FOUC applies NOTHING for unknown accent keys (mirrors applyAccent\'s !opt no-op)', () => {
    expect(Object.keys(runFoucAccent('not-a-real-accent', 'light'))).toEqual([]);
  });

  it('FOUC skips accents for the colored themes (grayscale/win98/winxp) — the isAccentSupported contract', () => {
    for (const pref of ['grayscale', 'win98', 'winxp']) {
      expect(Object.keys(runFoucAccent('teal', pref)), `pref=${pref}`).toEqual([]);
    }
  });

  it('FOUC resolves system-theme accents via prefers-color-scheme (light result, like a fresh morning load)', () => {
    const fouc = runFoucAccent('teal', 'system');
    const mod = runModuleAccent('teal', false);
    expect(fouc['--primary']).toBe(mod['--primary']);
    expect(fouc['--win-accent-strong']).toBe(mod['--win-accent-strong']);
  });

  it('FOUC honors the legacy smartbill_dark_mode key for accent tuning (system pref + legacy dark → DARK accent values)', () => {
    const fouc = runFoucAccent('teal', 'system', 'true');
    const mod = runModuleAccent('teal', true);
    expect(fouc['--primary']).toBe(mod['--primary']);
    expect(fouc['--win-accent-strong']).toBe(mod['--win-accent-strong']);
    expect(fouc['--accent-foreground']).toBe(mod['--accent-foreground']);
  });

  it('FOUC honors the legacy key in the "1" form too (smartbill_dark_mode="1")', () => {
    const fouc = runFoucAccent('rose', 'system', '1');
    const mod = runModuleAccent('rose', true);
    expect(fouc['--primary']).toBe(mod['--primary']);
  });

  it('FOUC ignores the legacy key when pref is an explicit light choice (light wins, mirroring applyTheme)', () => {
    const fouc = runFoucAccent('teal', 'light', 'true');
    const mod = runModuleAccent('teal', false);
    expect(fouc['--primary']).toBe(mod['--primary']);
  });
});

describe('FOUC script ↔ ui-utils.ts font-scale parity', () => {
  const scaleMatch = layoutSource.match(
    /var fsc = parseFloat\(localStorage\.getItem\('smartbill_font_scale'\)\);[\s\S]*?documentElement\.style\.fontSize = String\(fsc \* 100\) \+ '%';\s*\}/,
  );

  function runFoucScale(raw: string | null): string | null {
    expect(scaleMatch, 'FOUC font-scale block not found in layout.tsx').not.toBeNull();
    if (!scaleMatch) return null;
    const fakeDoc = { documentElement: { style: { fontSize: '' } } };
    const fakeStorage = { getItem: () => raw };
    const fn = new Function('localStorage', 'document', scaleMatch[0]);
    fn(fakeStorage, fakeDoc);
    return fakeDoc.documentElement.style.fontSize || null;
  }

  it('the FOUC font-scale block exists in layout.tsx', () => {
    expect(scaleMatch).not.toBeNull();
  });

  it('FOUC output === getFontScale()/applyFontScale() at every probe (0.85–1.30 sweep)', () => {
    for (const raw of ['0.85', '0.9', '1', '1.05', '1.1', '1.15', '1.2', '1.25', '1.3']) {
      localStorage.setItem('smartbill_font_scale', raw);
      const expected = `${getFontScale() * 100}%`;
      expect(runFoucScale(raw), `raw=${raw}`).toBe(expected);
    }
    localStorage.removeItem('smartbill_font_scale');
  });

  it('FOUC clamps out-of-range stored values exactly like getFontScale()', () => {
    expect(runFoucScale('0.5')).toBe('85%');
    expect(runFoucScale('5')).toBe('130%');
    localStorage.setItem('smartbill_font_scale', '0.5');
    expect(`${getFontScale() * 100}%`).toBe('85%');
    localStorage.removeItem('smartbill_font_scale');
  });

  it('a non-numeric stored value leaves fontSize untouched (isNaN guard)', () => {
    expect(runFoucScale('abc')).toBeNull();
    expect(runFoucScale('')).toBeNull();
  });

  it('a MISSING key leaves fontSize untouched (parseFloat(null) = NaN)', () => {
    expect(runFoucScale(null)).toBeNull();
  });
});

describe('FOUC script ↔ textStyles.ts data-font parity', () => {
  const globalsCss = readFileSync(
    join(process.cwd(), 'src/app/globals.css'),
    'utf-8',
  );

  const tsMatch = layoutSource.match(
    /var tsKey = localStorage\.getItem\('smartbill_text_style'\);[\s\S]*?setAttribute\('data-font', tsKey\);\s*\}/,
  );

  function runFoucTextStyle(raw: string | null): string | null {
    expect(tsMatch, 'FOUC text-style block not found in layout.tsx').not.toBeNull();
    if (!tsMatch) return null;
    const captured: { attr?: string; value?: string } = {};
    const fakeStorage = { getItem: () => raw };
    const fakeDocument = {
      documentElement: {
        setAttribute: (name: string, value: string) => { captured.attr = name; captured.value = value; },
      },
    };
    const fn = new Function('localStorage', 'document', tsMatch[0]);
    fn(fakeStorage, fakeDocument);
    return captured.attr === 'data-font' ? (captured.value as string) : null;
  }

  it('the FOUC text-style block exists in layout.tsx', () => {
    expect(tsMatch).not.toBeNull();
  });

  it('every TEXT_STYLES key is written verbatim by the FOUC script AND by applyTextStyle()', () => {
    for (const opt of TEXT_STYLES) {
      expect(runFoucTextStyle(opt.key), `FOUC attribute for key "${opt.key}"`).toBe(opt.key);
      document.documentElement.removeAttribute('data-font');
      expect(applyTextStyle(opt.key), `applyTextStyle('${opt.key}') should succeed`).toBe(true);
      expect(document.documentElement.getAttribute('data-font')).toBe(opt.key);
      document.documentElement.removeAttribute('data-font');
    }
  });

  it('every TEXT_STYLES key has a matching html[data-font] rule in globals.css', () => {
    for (const opt of TEXT_STYLES) {
      const re = new RegExp(`html\\[data-font="${opt.key}"\\]\\s*\\{`);
      expect(
        globalsCss,
        `globals.css is missing the [data-font="${opt.key}"] rule — the text style would silently fall back to Inter`,
      ).toMatch(re);
    }
  });

  it('a missing/empty stored key leaves the attribute untouched (Inter default)', () => {
    expect(runFoucTextStyle(null)).toBeNull();
    expect(runFoucTextStyle('')).toBeNull();
  });
});
