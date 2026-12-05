import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  TEXT_STYLES,
  DEFAULT_TEXT_STYLE,
  getTextStyle,
  isTextStyleKey,
  applyTextStyle,
} from '@/utils/textStyles';
import { LOCAL_STORAGE_KEYS } from '@/constants';

const ROOT = process.cwd();
const read = (rel: string): string =>
  readFileSync(path.join(ROOT, rel), 'utf8');

const GLOBALS_CSS = read('src/app/globals.css');
const LAYOUT_TSX = read('src/app/layout.tsx');
const PREFS_TAB_TSX = read(
  'src/components/smartbill/panels/settings/PreferencesTab.tsx',
);
const SETTINGS_CONSTANTS_TS = read(
  'src/components/smartbill/panels/settings/settingsConstants.ts',
);

const EXPECTED_FONT_PACKAGES = [
  'roboto',
  'open-sans',
  'poppins',
  'montserrat',
  'source-sans-3',
  'nunito-sans',
  'lato',
  'merriweather',
  'lora',
  'playfair-display',
  'fira-code',
  'source-code-pro',
  'ibm-plex-mono',
  'cascadia-code',
  'ubuntu-mono',
  'space-mono',
  'vt323',
] as const;

const PACKAGE_WEIGHTS: Record<string, string[]> = {
  lato: ['400', '700'],
  'ubuntu-mono': ['400', '700'],
  'space-mono': ['400', '700'],
  vt323: ['400'],
};

const RETRO_WINDOWS_KEYS = ['win95', 'win98', 'win2000', 'winxp'] as const;

beforeEach(() => {
  document.documentElement.removeAttribute('data-font');
  try { localStorage.clear(); } catch {  }
});

afterEach(() => {
  document.documentElement.removeAttribute('data-font');
});

describe('text-styles — TEXT_STYLES registry (utils/textStyles.ts)', () => {
  it('ships AT LEAST 10 text styles (standing user requirement)', () => {
    expect(TEXT_STYLES.length).toBeGreaterThanOrEqual(10);
    expect(TEXT_STYLES.length).toBe(23);
  });

  it('has unique keys and unique labels', () => {
    const keys = TEXT_STYLES.map((s) => s.key);
    const labels = TEXT_STYLES.map((s) => s.label);
    expect(new Set(keys).size).toBe(keys.length);
    expect(new Set(labels).size).toBe(labels.length);
  });

  it('uses kebab-case keys (safe for data-* attributes + localStorage)', () => {
    for (const s of TEXT_STYLES) {
      expect(s.key).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    }
  });

  it('gives every style a label, description, and non-empty stack', () => {
    for (const s of TEXT_STYLES) {
      expect(s.label.trim().length).toBeGreaterThan(0);
      expect(s.desc.trim().length).toBeGreaterThan(0);
      expect(s.stack.trim().length).toBeGreaterThan(0);
    }
  });

  it('ends every stack with a generic font family (CSS safety)', () => {
    for (const s of TEXT_STYLES) {
      expect(s.stack).toMatch(/(sans-serif|serif|monospace)\s*;?\s*$/);
    }
  });

  it('covers all four categories (sans / serif / mono / retro)', () => {
    const cats = new Set(TEXT_STYLES.map((s) => s.category));
    expect(cats.has('sans')).toBe(true);
    expect(cats.has('serif')).toBe(true);
    expect(cats.has('mono')).toBe(true);
    expect(cats.has('retro')).toBe(true);
  });

  it('ships the retro Windows-era styles the user named (95/98/2000/XP)', () => {
    for (const key of RETRO_WINDOWS_KEYS) {
      const opt = getTextStyle(key);
      expect(opt, `missing retro style '${key}'`).not.toBeNull();
      expect(opt!.category).toBe('retro');
    }
    expect(getTextStyle('win95')!.stack).toContain("'MS Sans Serif'");
    expect(getTextStyle('win98')!.stack.startsWith('Verdana')).toBe(true);
    expect(getTextStyle('win2000')!.stack.startsWith('Tahoma')).toBe(true);
    expect(getTextStyle('winxp')!.stack).toContain("'Trebuchet MS'");
  });

  it('differentiates the retro eras (no two retro stacks identical)', () => {
    const retroStacks = TEXT_STYLES.filter((s) => s.category === 'retro')
      .map((s) => s.stack);
    expect(new Set(retroStacks).size).toBe(retroStacks.length);
  });

  it('ships MORE coding-style monospace faces (user request)', () => {
    const mono = TEXT_STYLES.filter((s) => s.category === 'mono');
    expect(mono.length).toBeGreaterThanOrEqual(7);
    for (const key of ['fira-code', 'source-code-pro', 'ibm-plex-mono', 'cascadia-code', 'ubuntu-mono', 'space-mono']) {
      expect(isTextStyleKey(key), `missing coding style '${key}'`).toBe(true);
    }
  });

  it('defaults to Inter (the pre-v22 look — no behavior change until chosen)', () => {
    expect(DEFAULT_TEXT_STYLE).toBe('inter');
    const inter = getTextStyle('inter');
    expect(inter).not.toBeNull();
    expect(inter!.stack).toContain('Inter');
  });

  it('quotes multi-word font family names in stacks', () => {
    for (const s of TEXT_STYLES) {
      const unquoted = s.stack.match(/(?:^|,)\s*([A-Z][A-Za-z0-9 ]+)\s*(?:,|$)/);
      if (unquoted) {
        expect(unquoted[1].trim()).toMatch(/^[A-Za-z]+$/);
      }
    }
  });
});

describe('text-styles — lookup + application (getTextStyle / isTextStyleKey / applyTextStyle)', () => {
  it('getTextStyle returns the option for a known key', () => {
    const roboto = getTextStyle('roboto');
    expect(roboto?.label).toBe('Roboto');
  });

  it('getTextStyle returns null for an unknown key', () => {
    expect(getTextStyle('comic-sans')).toBeNull();
  });

  it('isTextStyleKey validates correctly (incl. the new retro keys)', () => {
    expect(isTextStyleKey('inter')).toBe(true);
    expect(isTextStyleKey('playfair-display')).toBe(true);
    expect(isTextStyleKey('win95')).toBe(true);
    expect(isTextStyleKey('winxp')).toBe(true);
    expect(isTextStyleKey('fira-code')).toBe(true);
    expect(isTextStyleKey('vt323')).toBe(true);
    expect(isTextStyleKey('')).toBe(false);
    expect(isTextStyleKey('nope')).toBe(false);
  });

  it('applyTextStyle writes data-font="<key>" on <html>', () => {
    expect(applyTextStyle('poppins')).toBe(true);
    expect(document.documentElement.getAttribute('data-font')).toBe('poppins');
  });

  it('applyTextStyle works for retro + coding keys', () => {
    expect(applyTextStyle('win2000')).toBe(true);
    expect(document.documentElement.getAttribute('data-font')).toBe('win2000');
    expect(applyTextStyle('fira-code')).toBe(true);
    expect(document.documentElement.getAttribute('data-font')).toBe('fira-code');
  });

  it('applyTextStyle rejects unknown keys and writes nothing', () => {
    expect(applyTextStyle('bogus-font')).toBe(false);
    expect(document.documentElement.getAttribute('data-font')).toBeNull();
  });

  it('applyTextStyle handles SSR (no document) without throwing', () => {
    expect(applyTextStyle('lora')).toBe(true);
  });

  it('applyTextStyle does not persist to localStorage itself (caller-owned)', () => {
    applyTextStyle('lato');
    expect(localStorage.getItem(LOCAL_STORAGE_KEYS.TEXT_STYLE)).toBeNull();
  });
});

describe('text-styles — globals.css wiring (§Text Style Engine)', () => {
  it('declares a [data-font] rule for EVERY style key', () => {
    for (const s of TEXT_STYLES) {
      expect(GLOBALS_CSS).toContain(`html[data-font="${s.key}"]`);
    }
  });

  it('each [data-font] rule sets --app-font-family with a stack EXACTLY matching the module', () => {
    for (const s of TEXT_STYLES) {
      const re = new RegExp(
        `html\\[data-font="${s.key}"\\]\\s*\\{\\s*--app-font-family:\\s*([^;]+);`,
      );
      const m = GLOBALS_CSS.match(re);
      expect(m, `missing/unparsable rule for '${s.key}'`).not.toBeNull();
      const cssStack = m![1].trim();
      expect(cssStack).toBe(s.stack);
    }
  });

  it('has NO [data-font] rules for keys missing from the registry', () => {
    const cssKeys = Array.from(
      GLOBALS_CSS.matchAll(/html\[data-font="([a-z0-9-]+)"\]/g),
    ).map((m) => m[1]);
    const registryKeys = new Set(TEXT_STYLES.map((s) => s.key));
    for (const k of cssKeys) {
      expect(registryKeys.has(k), `orphan CSS rule for '${k}'`).toBe(true);
    }
  });

  it('uses DOUBLE-quoted attribute values (single-quoted selectors are dropped by the build)', () => {
    const singleQuoted = GLOBALS_CSS.match(/html\[data-font='[a-z0-9-]+'\]/g);
    expect(singleQuoted, `single-quoted data-font selectors: ${singleQuoted}`).toBeNull();
    for (const s of TEXT_STYLES) {
      expect(GLOBALS_CSS).toContain(`html[data-font="${s.key}"]`);
    }
  });

  it('wires --font-sans through --app-font-family (@theme inline)', () => {
    expect(GLOBALS_CSS).toMatch(/--font-sans:\s*var\(--app-font-family\)/);
  });

  it('declares the :root default --app-font-family (Inter fallback)', () => {
    expect(GLOBALS_CSS).toMatch(
      /--app-font-family:\s*var\(--font-inter\)/,
    );
  });

  it('keeps --font-inter + --font-jetbrains-mono declarations (stack fallbacks)', () => {
    expect(GLOBALS_CSS).toMatch(/--font-inter:\s*'Inter'/);
    expect(GLOBALS_CSS).toMatch(/--font-jetbrains-mono:\s*'JetBrains Mono'/);
  });

  it('ships the .tselect-swatch dot style (Accent dropdown affordance)', () => {
    expect(GLOBALS_CSS).toMatch(/\.tselect-swatch\s*\{/);
  });
});

describe('text-styles — layout.tsx (font bundling + FOUC restore)', () => {
  it('imports @fontsource CSS for all BUNDLED font packages (v22 + v23)', () => {
    for (const pkg of EXPECTED_FONT_PACKAGES) {
      expect(LAYOUT_TSX).toContain(`@fontsource/${pkg}/400.css`);
    }
  });

  it('does NOT bundle the retro Windows-era styles (system font stacks)', () => {
    expect(LAYOUT_TSX).not.toContain('@fontsource/ms-sans-serif');
    expect(LAYOUT_TSX).not.toContain('@fontsource/tahoma');
    expect(LAYOUT_TSX).not.toContain('@fontsource/verdana');
    expect(LAYOUT_TSX).not.toContain('@fontsource/trebuchet');
  });

  it('imports weight 500/600/700 where the package ships them', () => {
    for (const pkg of EXPECTED_FONT_PACKAGES) {
      const weights = PACKAGE_WEIGHTS[pkg] ?? ['400', '500', '600', '700'];
      for (const w of weights) {
        expect(
          LAYOUT_TSX.includes(`@fontsource/${pkg}/${w}.css`),
          `missing @fontsource/${pkg}/${w}.css`,
        ).toBe(true);
      }
    }
  });

  it('FOUC script restores data-font from smartbill_text_style BEFORE paint', () => {
    expect(LAYOUT_TSX).toContain("localStorage.getItem('smartbill_text_style')");
    expect(LAYOUT_TSX).toMatch(/setAttribute\('data-font',\s*tsKey\)/);
  });

  it('FOUC script guards against a missing key (no attribute → Inter default)', () => {
    expect(LAYOUT_TSX).toMatch(/if\s*\(tsKey\)\s*\{\s*document\.documentElement\.setAttribute\('data-font',\s*tsKey\);\s*\}/);
  });
});

describe('text-styles — PreferencesTab dropdown UI (v23)', () => {
  it('imports the engine (TEXT_STYLES + applyTextStyle + DEFAULT_TEXT_STYLE)', () => {
    expect(PREFS_TAB_TSX).toMatch(/import\s*\{[^}]*TEXT_STYLES[^}]*\}\s*from\s*'@\/utils\/textStyles'/s);
    expect(PREFS_TAB_TSX).toContain('applyTextStyle');
    expect(PREFS_TAB_TSX).toContain('DEFAULT_TEXT_STYLE');
  });

  it('renders the Text Style picker as a DROPDOWN (ThemedSelect), not a card grid', () => {
    expect(PREFS_TAB_TSX).toContain('aria-label="Text style"');
    expect(PREFS_TAB_TSX).toContain('value={textStyle}');
    expect(PREFS_TAB_TSX).toContain('handleTextStyleChange(e.target.value)');
    expect(PREFS_TAB_TSX).not.toContain('data-text-style={opt.key}');
    expect(PREFS_TAB_TSX).not.toContain('Aa ₹123');
    expect(PREFS_TAB_TSX).not.toContain('aria-label="Text style options"');
  });

  it('renders one <option> per style, each carrying its font stack (data-font specimen)', () => {
    expect(PREFS_TAB_TSX).toMatch(
      /<option key=\{opt\.key\} value=\{opt\.key\} data-font=\{opt\.stack\}>/,
    );
    expect(PREFS_TAB_TSX).toMatch(/\{opt\.label\} — \{opt\.desc\}/);
  });

  it('renders the Accent Color picker as a DROPDOWN with swatch dots', () => {
    expect(PREFS_TAB_TSX).toContain('aria-label="Accent color"');
    expect(PREFS_TAB_TSX).toContain('value={accentKey}');
    expect(PREFS_TAB_TSX).toContain('handleAccentChange(e.target.value)');
    expect(PREFS_TAB_TSX).toMatch(
      /<option key=\{opt\.key\} value=\{opt\.key\} data-swatch=\{opt\.swatch\}>/,
    );
    expect(PREFS_TAB_TSX).not.toContain('aria-label={`Accent: ${opt.label}`}');
    expect(PREFS_TAB_TSX).not.toContain('grid-cols-5 sm:grid-cols-10');
  });

  it('persists the choice under LOCAL_STORAGE_KEYS.TEXT_STYLE', () => {
    expect(PREFS_TAB_TSX).toContain(
      'localStorage.setItem(LOCAL_STORAGE_KEYS.TEXT_STYLE, key)',
    );
  });

  it('does not persist when applyTextStyle rejects an unknown key', () => {
    expect(PREFS_TAB_TSX).toMatch(/if\s*\(!applied\)\s*return;/);
  });
});

describe('text-styles — constants + settings search', () => {
  it('registers the persistence key (single source of truth)', () => {
    expect(LOCAL_STORAGE_KEYS.TEXT_STYLE).toBe('smartbill_text_style');
  });

  it('adds text-style + retro/coding keywords to the Preferences search index', () => {
    const prefsLine = SETTINGS_CONSTANTS_TS
      .split('\n')
      .find((l) => l.includes("tab: 'preferences'"));
    expect(prefsLine).toBeDefined();
    for (const kw of ['text', 'style', 'typeface', 'retro', 'windows', 'coding']) {
      expect(prefsLine!).toContain(`'${kw}'`);
    }
  });
});
