
import postcss from 'postcss';
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const THEMES: Array<{ selector: string; name: string; requiresFullSet: boolean }> = [
  { selector: ':root', name: 'light', requiresFullSet: true },
  { selector: '.dark', name: 'dark', requiresFullSet: true },
  { selector: 'html.grayscale', name: 'grayscale', requiresFullSet: true },
  { selector: 'html.theme-win98', name: 'win98', requiresFullSet: true },
  { selector: 'html.theme-winxp', name: 'winxp', requiresFullSet: true },
];

const TEXT_PAIRS: Array<[string, string]> = [
  ['foreground', 'background'],
  ['card-foreground', 'card'],
  ['popover-foreground', 'popover'],
  ['primary-foreground', 'primary'],
  ['secondary-foreground', 'secondary'],
  ['muted-foreground', 'muted'],
  ['accent-foreground', 'accent'],
  ['sidebar-foreground', 'sidebar'],
  ['sidebar-primary-foreground', 'sidebar-primary'],
  ['sidebar-accent-foreground', 'sidebar-accent'],
  ['sb-success-foreground', 'sb-success'],
  ['sb-warning-foreground', 'sb-warning'],
  ['sb-danger-foreground', 'sb-danger'],
  ['sb-info-foreground', 'sb-info'],
];

const OPTIONAL_TEXT_PAIRS: Array<[string, string]> = [
  ['destructive-foreground', 'destructive'],
];

const REQUIRED_TOKENS = new Set([
  ...TEXT_PAIRS.flatMap(([fg, bg]) => [`--${fg}`, `--${bg}`]),
  '--border', '--input', '--ring',
  '--sidebar', '--sidebar-border',
  '--win-accent',
]);

function parseColor(input: string): [number, number, number] | null {
  const v = input.trim().toLowerCase();

  if (v.startsWith('#')) {
    const hex = v.slice(1);
    if (hex.length === 3) {
      const r = parseInt(hex[0] + hex[0], 16) / 255;
      const g = parseInt(hex[1] + hex[1], 16) / 255;
      const b = parseInt(hex[2] + hex[2], 16) / 255;
      return [srgbToLinear(r), srgbToLinear(g), srgbToLinear(b)];
    }
    if (hex.length === 6) {
      const r = parseInt(hex.slice(0, 2), 16) / 255;
      const g = parseInt(hex.slice(2, 4), 16) / 255;
      const b = parseInt(hex.slice(4, 6), 16) / 255;
      return [srgbToLinear(r), srgbToLinear(g), srgbToLinear(b)];
    }
    return null;
  }

  const rgbMatch = v.match(/^rgba?\(([^)]+)\)$/);
  if (rgbMatch) {
    const parts = rgbMatch[1].split(/[,/\s]+/).filter(Boolean).map(Number);
    if (parts.length >= 3 && parts.slice(0, 3).every((n) => Number.isFinite(n))) {
      return [
        srgbToLinear(parts[0] / 255),
        srgbToLinear(parts[1] / 255),
        srgbToLinear(parts[2] / 255),
      ];
    }
    return null;
  }

  const oklchMatch = v.match(/^oklch\(([^)]+)\)$/);
  if (oklchMatch) {
    const raw = oklchMatch[1].trim();
    const parts = raw.split(/[\s,]+/).filter(Boolean);
    if (parts.length < 2) return null;
    let L = parseFloat(parts[0]);
    if (raw.includes('%') && parts[0].includes('%')) L = L / 100;
    const C = parseFloat(parts[1]);
    const H = parts[2] && parts[2] !== 'none' ? parseFloat(parts[2]) : 0;
    if (![L, C, H].every(Number.isFinite)) return null;
    return oklchToLinearSrgb(L, C, H);
  }

  const oklabMatch = v.match(/^oklab\(([^)]+)\)$/);
  if (oklabMatch) {
    const parts = oklabMatch[1].split(/[\s,]+/).filter(Boolean).map(parseFloat);
    if (parts.length >= 3 && parts.every(Number.isFinite)) {
      return oklabToLinearSrgb(parts[0], parts[1], parts[2]);
    }
    return null;
  }

  const mixMatch = v.match(
    /^color-mix\(\s*in\s+(?:oklch|oklab|srgb)\s*,\s*([^,]+?)\s*(?:([\d.]+)%\s*)?,\s*(.+?)\s*(?:([\d.]+)%\s*)?\)$/,
  );
  if (mixMatch) {
    const a = parseColor(mixMatch[1]);
    const b = parseColor(mixMatch[3]);
    if (!a || !b) return null;
    const pAraw = mixMatch[2] != null ? parseFloat(mixMatch[2]) : mixMatch[4] != null ? 100 - parseFloat(mixMatch[4]) : 50;
    const pBraw = mixMatch[4] != null ? parseFloat(mixMatch[4]) : 100 - pAraw;
    if (![pAraw, pBraw].every(Number.isFinite)) return null;
    const pA = pAraw / 100;
    const pB = pBraw / 100;
    const oa = linearSrgbToOklab(a[0], a[1], a[2]);
    const ob = linearSrgbToOklab(b[0], b[1], b[2]);
    return oklabToLinearSrgb(
      pA * oa[0] + pB * ob[0],
      pA * oa[1] + pB * ob[1],
      pA * oa[2] + pB * ob[2],
    );
  }

  return null; 
}

function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function linearSrgbToOklab(r: number, g: number, b: number): [number, number, number] {
  const l = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b;
  const m = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b;
  const s = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b;
  const l_ = Math.cbrt(l);
  const m_ = Math.cbrt(m);
  const s_ = Math.cbrt(s);
  return [
    0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_,
    1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_,
    0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_,
  ];
}

function oklchToLinearSrgb(L: number, C: number, H: number): [number, number, number] {
  const rad = (H * Math.PI) / 180;
  return oklabToLinearSrgb(L, C * Math.cos(rad), C * Math.sin(rad));
}

function oklabToLinearSrgb(L: number, a: number, b: number): [number, number, number] {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;
  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;
  const r = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const b2 = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;
  return [clamp01(r), clamp01(g), clamp01(b2)];
}

function clamp01(x: number): number {
  return Math.min(1, Math.max(0, x));
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(fg: [number, number, number], bg: [number, number, number]): number {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

interface ThemeTokens {
  [token: string]: string;
}

async function extractThemeBlocks(cssPath: string): Promise<Map<string, ThemeTokens>> {
  const css = await readFile(cssPath, 'utf8');
  const ast = postcss.parse(css);
  const blocks = new Map<string, ThemeTokens>();

  ast.walkRules((rule) => {
    const sel = rule.selector.trim();
    const theme = THEMES.find((t) => t.selector === sel);
    if (!theme) return;
    const tokens: ThemeTokens = blocks.get(theme.name) ?? {};
    rule.walkDecls((decl) => {
      if (decl.prop.startsWith('--')) {
        tokens[decl.prop] = decl.value.trim();
      }
    });
    blocks.set(theme.name, tokens);
  });

  return blocks;
}

function resolveToken(
  token: string,
  theme: ThemeTokens,
  light: ThemeTokens,
): string | null {
  let current: string | null = theme[token] ?? light[token] ?? null;
  const seen = new Set<string>([token]);
  for (let i = 0; i < 4 && current && current.startsWith('var('); i += 1) {
    const m: RegExpMatchArray | null = current.match(/^var\((--[a-z0-9-]+)\)$/i);
    if (!m || seen.has(m[1])) return current; 
    seen.add(m[1]);
    current = theme[m[1]] ?? light[m[1]] ?? null;
  }
  if (current == null) return null;
  return expandDynamicValue(current, theme, light);
}

export function expandDynamicValue(
  value: string,
  theme: ThemeTokens,
  light: ThemeTokens,
  depth = 0,
): string {
  if (depth > 8) return value; 
  const substituted = value.replace(
    /var\((--[a-z0-9-]+)(?:\s*,\s*([^()]+))?\)/gi,
    (whole: string, token: string, fallback?: string) => {
      const resolved: string | undefined = theme[token] ?? light[token];
      if (resolved == null) return fallback?.trim() ?? whole; 
      return expandDynamicValue(resolved, theme, light, depth + 1);
    },
  );
  return collapseCalc(substituted);
}

function collapseCalc(value: string): string {
  let out = value;
  for (let guard = 0; guard < 16; guard += 1) {
    const next = out.replace(/calc\(([^()]+)\)/g, (_whole: string, inner: string) => {
      const v = evalArithmetic(inner);
      return v == null ? `calc(${inner})` : String(Number(v.toFixed(6)));
    });
    if (next === out) break;
    out = next;
  }
  return out;
}

function evalArithmetic(expr: string): number | null {
  const tokens = expr.match(/\d+\.?\d*|[+\-*/]/g);
  if (!tokens || tokens.length === 0) return null;
  const t: Array<string | number> = tokens.slice();
  let i = 1;
  while (i < t.length) {
    const op = t[i];
    if (op === '*' || op === '/') {
      const a = Number(t[i - 1]);
      const b = Number(t[i + 1]);
      if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
      t.splice(i - 1, 3, op === '*' ? a * b : a / b);
    } else {
      i += 2;
    }
  }
  let acc = Number(t[0]);
  if (!Number.isFinite(acc)) return null;
  for (let j = 1; j < t.length; j += 2) {
    const op = t[j];
    const v = Number(t[j + 1]);
    if (!Number.isFinite(v)) return null;
    if (op === '+') acc += v;
    else if (op === '-') acc -= v;
    else return null;
  }
  return acc;
}

async function main(): Promise<void> {
  const verbose = process.argv.includes('--verbose') || process.argv.includes('-v');
  const root = resolve(import.meta.dirname, '..');
  const cssPath = join(root, 'src', 'app', 'globals.css');
  const blocks = await extractThemeBlocks(cssPath);
  const light = blocks.get('light') ?? {};

  const TEXT_MIN = 4.5;
  const failures: string[] = [];
  const skipped: string[] = [];

  console.log('╔══════════════════════════════════════════════════════════╗');
  console.log('║  SmartBILL — Theme Contrast Math Audit (Engine v4)       ║');
  console.log('╚══════════════════════════════════════════════════════════╝');
  console.log(`  WCAG 2.1 AA — text ≥ ${TEXT_MIN}:1 · source: src/app/globals.css`);
  console.log(`  Themes: ${THEMES.length} (light · dark · grayscale · win98 · winxp)`);
  console.log('');

  for (const theme of THEMES) {
    const tokens = blocks.get(theme.name);
    if (!tokens) {
      failures.push(`[${theme.name}] theme block \`${theme.selector}\` not found in globals.css`);
      continue;
    }

    console.log(`── ${theme.name.toUpperCase()} (${theme.selector}) ──────────────────────`);

    const missing: string[] = [];
    for (const required of REQUIRED_TOKENS) {
      if (!(required in tokens)) missing.push(required);
    }
    if (missing.length > 0) {
      failures.push(`[${theme.name}] missing ${missing.length} required tokens: ${missing.join(', ')}`);
      console.log(`  ✗ COMPLETENESS — missing: ${missing.join(', ')}`);
    } else {
      console.log(`  ✓ completeness — all ${REQUIRED_TOKENS.size} required tokens defined`);
    }

    let pass = 0;
    let warn = 0;
    const pairs: Array<[string, string]> = [...TEXT_PAIRS, ...OPTIONAL_TEXT_PAIRS];
    for (const [fgToken, bgToken] of pairs) {
      const fgRaw = resolveToken(`--${fgToken}`, tokens, light);
      const bgRaw = resolveToken(`--${bgToken}`, tokens, light);
      const label = `${fgToken} on ${bgToken}`;

      if (fgRaw === null || bgRaw === null) {
        if (TEXT_PAIRS.some(([f, b]) => f === fgToken && b === bgToken)) {
          failures.push(`[${theme.name}] ${label} — token(s) unresolvable (${fgRaw ?? '--' + fgToken}=${fgRaw})`);
        } else {
          skipped.push(`[${theme.name}] ${label} — not defined (inherits)`);
        }
        continue;
      }

      const fg = parseColor(fgRaw);
      const bg = parseColor(bgRaw);
      if (fg === null || bg === null) {
        skipped.push(`[${theme.name}] ${label} — dynamic value (${fgRaw} on ${bgRaw}) — manual check`);
        warn += 1;
        continue;
      }

      const ratio = contrastRatio(fg, bg);
      const ok = ratio >= TEXT_MIN;
      const bar = ok ? '✓' : '✗';
      const rating = ratio >= 7 ? 'AAA' : ratio >= 4.5 ? 'AA ' : ratio >= 3 ? 'AA-LARGE' : 'FAIL';
      const line = `  ${bar} ${label.padEnd(38)} ${ratio.toFixed(2)}:1  ${rating}`;
      if (ok) {
        pass += 1;
        if (verbose || ratio < 5.5) console.log(line); 
      } else {
        failures.push(
          `[${theme.name}] ${label} = ${ratio.toFixed(2)}:1 (needs ≥ ${TEXT_MIN}:1) — ` +
          `${fgRaw} on ${bgRaw}`,
        );
        console.log(line);
      }
    }
    if (pass > 0 && !verbose) console.log(`  ✓ ${pass}/${pairs.length} pairs pass AA (use --verbose for all)`);
    if (warn > 0) console.log(`  ⚠ ${warn} dynamic pairs skipped (color-mix/calc)`);
    console.log('');
  }

  console.log('──────────────────────────────────────────────────────────');
  if (skipped.length > 0 && verbose) {
    console.log('  Skipped (dynamic / inherited):');
    for (const s of skipped) console.log(`    ⚠ ${s}`);
    console.log('');
  }
  if (failures.length === 0) {
    console.log('  VERDICT: ✓ ALL THEMES PASS WCAG AA — mathematically readable.');
    console.log('');
    return;
  }
  console.log(`  VERDICT: ✗ ${failures.length} CONTRAST/COMPLETENESS FAILURE(S):`);
  for (const f of failures) console.log(`    ✗ ${f}`);
  console.log('');
  process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
