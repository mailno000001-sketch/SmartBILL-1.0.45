#!/usr/bin/env node

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const css = readFileSync(join(root, 'src/app/globals.css'), 'utf8');

function oklchToLinearRgb(L, C, H) {
  const h = (H * Math.PI) / 180;
  const a = C * Math.cos(h);
  const b = C * Math.sin(h);
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;
  const l = l_ ** 3, m = m_ ** 3, s = s_ ** 3;
  return {
    r: 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    g: -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    b: -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  };
}
function luminance(L, C, H) {
  const { r, g, b } = oklchToLinearRgb(L, C, H);
  const f = (x) => (x <= 0 ? 0 : x);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
function contrast(oklchA, oklchB) {
  const la = luminance(...oklchA), lb = luminance(...oklchB);
  const hi = Math.max(la, lb), lo = Math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
}

function extractBlock(selectorRe) {
  const idx = css.search(selectorRe);
  if (idx === -1) return null;
  const open = css.indexOf('{', idx);
  let depth = 1, i = open + 1;
  while (depth > 0 && i < css.length) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}') depth--;
    i++;
  }
  return css.slice(open + 1, i - 1);
}
function extractVars(block) {
  const vars = {};
  if (!block) return vars;
  const re = /--([\w-]+)\s*:\s*([^;]+);/g;
  let m;
  while ((m = re.exec(block))) vars[m[1]] = m[2].trim();
  return vars;
}
const themes = {
  light: extractVars(extractBlock(/:root\s*\{/)),
  dark: { ...extractVars(extractBlock(/:root\s*\{/)), ...extractVars(extractBlock(/\.dark\s*\{/, )) },
  grayscale: { ...extractVars(extractBlock(/:root\s*\{/)), ...extractVars(extractBlock(/html\.grayscale\s*\{/, )) },
  win98: { ...extractVars(extractBlock(/:root\s*\{/)), ...extractVars(extractBlock(/html\.theme-win98\s*\{/, )) },
  winxp: { ...extractVars(extractBlock(/:root\s*\{/)), ...extractVars(extractBlock(/html\.theme-winxp\s*\{/, )) },
};

function resolve(theme, name, seen = new Set()) {
  if (seen.has(name)) return null;
  seen.add(name);
  const raw = theme[name];
  if (!raw) return null;
  if (!raw.startsWith('oklch(')) {
    const ref = /var\(--([\w-]+)\)/.exec(raw);
    return ref ? resolve(theme, ref[1], seen) : null;
  }
  const inner = raw.slice(6, raw.lastIndexOf(')'));
  const resolveOne = (expr) => {
    let out = expr;
    let ref;
    while ((ref = /var\(--([\w-]+)\)/.exec(out))) {
      const val = theme[ref[1]];
      if (val === undefined) return null;
      out = out.replace(ref[0], val.trim());
    }
    if (/^[\d.\s+\-*/()]+$/.test(out) && /[+\-*/]/.test(out)) {
      try { out = String(new Function(`return (${out})`)()); } catch { return null; }
    }
    const num = parseFloat(out);
    return Number.isFinite(num) ? num : null;
  };
  const parts = inner.includes(',')
    ? inner.split(',').map((p) => p.trim())
    : inner.trim().split(/\s+/);
  if (parts.length !== 3) return null;
  const nums = parts.map(resolveOne);
  if (nums.some((n) => n === null)) return null;
  return nums;
}

const PAIRS = [
  ['foreground', 'background', 4.5, 'body text'],
  ['foreground', 'card', 4.5, 'body text'],
  ['foreground', 'popover', 4.5, 'body text'],
  ['muted-foreground', 'background', 4.5, 'body text'],
  ['muted-foreground', 'card', 4.5, 'body text'],
  ['muted-foreground', 'secondary', 4.5, 'body text'],
  ['muted-foreground', 'muted', 4.5, 'body text'],
  ['sidebar-foreground', 'sidebar', 4.5, 'body text'],
  ['primary-foreground', 'primary', 4.5, 'on-primary text'],
  ['destructive', 'background', 4.5, 'body text'],
  ['destructive', 'card', 4.5, 'body text'],
  ['sb-success-ink', 'sb-success-soft', 4.5, 'soft-badge text'],
  ['sb-danger-ink', 'sb-danger-soft', 4.5, 'soft-badge text'],
  ['sb-warning-ink', 'sb-warning-soft', 4.5, 'soft-badge text'],
  ['sb-info-ink', 'sb-info-soft', 4.5, 'soft-badge text'],
  ['primary', 'card', 3.0, 'icon / large'],
  ['sb-success', 'card', 3.0, 'icon / large'],
  ['sb-danger', 'card', 3.0, 'icon / large'],
  ['sb-warning', 'card', 3.0, 'icon / large'],
  ['sb-info', 'card', 3.0, 'icon / large'],
  ['primary', 'sidebar', 3.0, 'sidebar active'],
  ['sidebar-primary', 'sidebar', 3.0, 'sidebar active'],
];

let failures = 0, passes = 0;
const report = [];
for (const [themeName, vars] of Object.entries(themes)) {
  for (const [fg, bg, min, cls] of PAIRS) {
    const f = resolve(vars, fg), b = resolve(vars, bg);
    if (!f || !b) continue; 
    const ratio = contrast(f, b);
    const ok = ratio >= min;
    if (ok) passes++; else failures++;
    if (!ok || process.argv.includes('-v')) {
      report.push(`${ok ? 'PASS' : 'FAIL'} [${themeName}] ${fg} on ${bg} (${cls}): ${ratio.toFixed(2)}:1 (min ${min}:1)`);
    }
  }
}

const ACCENTS = [
  ['emerald', 0.52, 0.14, 0.70, 0.14, 162, false],
  ['teal', 0.48, 0.13, 0.66, 0.13, 185, false],
  ['cyan', 0.50, 0.15, 0.72, 0.15, 200, false],
  ['sky', 0.50, 0.16, 0.72, 0.16, 220, false],
  ['blue', 0.46, 0.18, 0.68, 0.18, 250, false],
  ['indigo', 0.43, 0.20, 0.65, 0.20, 265, false],
  ['violet', 0.53, 0.22, 0.70, 0.22, 280, false],
  ['purple', 0.48, 0.19, 0.68, 0.19, 305, false],
  ['magenta', 0.51, 0.24, 0.70, 0.24, 330, false],
  ['pink', 0.60, 0.18, 0.72, 0.18, 355, true],
  ['rose', 0.53, 0.17, 0.70, 0.17, 15, false],
  ['red', 0.46, 0.22, 0.66, 0.22, 27, false],
  ['coral', 0.60, 0.16, 0.72, 0.16, 35, true],
  ['orange', 0.53, 0.18, 0.70, 0.18, 50, false],
  ['amber', 0.60, 0.15, 0.75, 0.15, 70, true],
  ['yellow', 0.66, 0.16, 0.78, 0.16, 90, true],
  ['lime', 0.63, 0.14, 0.75, 0.14, 120, true],
  ['green', 0.48, 0.16, 0.68, 0.16, 140, false],
  ['forest', 0.40, 0.12, 0.62, 0.12, 155, false],
  ['mint', 0.60, 0.12, 0.75, 0.12, 170, true],
];
for (const [name, L, C, darkL, darkC, hue, darkText] of ACCENTS) {
  for (const mode of ['light', 'dark']) {
    const isDark = mode === 'dark';
    const aL = isDark ? darkL : L, aC = isDark ? darkC : C;
    const primary = [aL, aC, hue];
    const primaryFg = isDark
      ? [0.14, 0.02, hue]
      : darkText ? [0.14, 0, 0] : [0.99, 0.01, hue];
    const r1 = contrast(primaryFg, primary);
    if (r1 >= 4.5) passes++; else failures++;
    if (r1 < 4.5 || process.argv.includes('-v'))
      report.push(`${r1 >= 4.5 ? 'PASS' : 'FAIL'} [accent:${mode}:${name}] primary-foreground on primary (on-primary text): ${r1.toFixed(2)}:1 (min 4.5:1)`);
    const card = resolve(themes[mode], 'card');
    const r2 = contrast(primary, card);
    if (r2 >= 3.0) passes++; else failures++;
    if (r2 < 3.0 || process.argv.includes('-v'))
      report.push(`${r2 >= 3.0 ? 'PASS' : 'FAIL'} [accent:${mode}:${name}] primary on card (icon / large): ${r2.toFixed(2)}:1 (min 3:1)`);
  }
}

console.log(report.join('\n'));
console.log(`\n── Contrast audit: ${passes} passed, ${failures} failed (WCAG AA) ──`);
process.exit(failures > 0 ? 1 : 0);
