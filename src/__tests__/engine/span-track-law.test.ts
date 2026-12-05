import { describe, it, expect, beforeAll } from 'vitest';
import postcss from 'postcss';
import { readFile, readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const ROOT = resolve(__dirname, '../../..');
const GLOBALS_PATH = join(ROOT, 'src/app/globals.css');
const SRC_ROOTS = [join(ROOT, 'src/components'), join(ROOT, 'src/app')];

function stripComments(src: string): string {
  return src
    .replace(/(?<=^|[\s{])\/\*[\s\S]*?\*\//g, '')
    .replace(/^[ \t]*\/\/[^\n]*$/gm, '');
}

const BP_ORDER = ['', 'sm', 'md', 'lg', 'xl', '2xl'] as const;
type Bp = (typeof BP_ORDER)[number];
const bpLevel = (bp: string): number => BP_ORDER.indexOf(bp as Bp);

function spanTokens(fragment: string): { bp: Bp; n: number; raw: string }[] {
  const out: { bp: Bp; n: number; raw: string }[] = [];
  const re = /(?:^|[\s"'{])((?:(sm|md|lg|xl|2xl):)?col-span-(\d+))/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(fragment)) !== null) {
    out.push({ bp: (m[2] || '') as Bp, n: parseInt(m[3], 10), raw: m[1] });
  }
  return out;
}

function gridTokens(fragment: string): { bp: Bp; cols: number }[] {
  const out: { bp: Bp; cols: number }[] = [];
  const re = /(?:^|[\s"'{])((?:(sm|md|lg|xl|2xl):)?grid-cols-(\d+))/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(fragment)) !== null) {
    out.push({ bp: (m[2] || '') as Bp, cols: parseInt(m[3], 10) });
  }
  return out;
}

function effectiveCols(grid: { bp: Bp; cols: number }[], level: number): number {
  let cols = 1; 
  for (const t of grid) if (bpLevel(t.bp) <= level) cols = t.cols;
  return cols;
}

async function walkTsx(dir: string): Promise<string[]> {
  const out: string[] = [];
  let entries: import('node:fs').Dirent[];
  try { entries = await readdir(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...(await walkTsx(p)));
    else if (e.name.endsWith('.tsx')) out.push(p);
  }
  return out;
}

interface Violation {
  file: string;
  line: number;
  span: string;
  gridLine: number;
  reason: string;
}

const GRID_SEARCH_WINDOW = 60;

async function scanSources(): Promise<{ violations: Violation[]; pairedSpans: number }> {
  const files = (await Promise.all(SRC_ROOTS.map(walkTsx))).flat().sort();
  const violations: Violation[] = [];
  let pairedSpans = 0;

  for (const file of files) {
    const raw = await readFile(file, 'utf8');
    if (!raw.includes('col-span-')) continue;
    const src = stripComments(raw);
    const lines = src.split('\n');

    for (let i = 0; i < lines.length; i++) {
      const spans = spanTokens(lines[i]);
      if (spans.length === 0) continue;

      let gridLine = -1;
      let grid: { bp: Bp; cols: number }[] = [];
      for (let j = i - 1; j >= Math.max(0, i - GRID_SEARCH_WINDOW); j--) {
        if (lines[j].includes('grid-cols-') && lines[j].includes('className')) {
          const tokens = gridTokens(lines[j]);
          if (tokens.length > 0) { gridLine = j; grid = tokens; break; }
        }
      }

      for (const span of spans) {
        const rel = file.slice(ROOT.length + 1);
        if (gridLine === -1) {
          violations.push({
            file: rel, line: i + 1, span: span.raw, gridLine: -1,
            reason: 'no grid-cols opener found within the search window — pair it manually or widen the scan',
          });
          continue;
        }
        pairedSpans++;
        for (let level = bpLevel(span.bp); level < BP_ORDER.length; level++) {
          const cols = effectiveCols(grid, level);
          if (cols < span.n) {
            violations.push({
              file: rel, line: i + 1, span: span.raw, gridLine: gridLine + 1,
              reason: `grid has only ${cols} explicit column(s) at ${BP_ORDER[level] || 'base'} — a ${span.raw} span mints an implicit ghost column there`,
            });
            break; 
          }
        }
      }
    }
  }
  return { violations, pairedSpans };
}

describe('MATH ENGINE v4.2.2 §Span-Track Law — source scan', () => {
  let result: { violations: Violation[]; pairedSpans: number };

  beforeAll(async () => {
    result = await scanSources();
  });

  it('scanner is live: pairs at least the 20 known span sites (plain + prefixed)', () => {
    expect(result.pairedSpans).toBeGreaterThanOrEqual(20);
  });

  it('sees BOTH plain and prefixed spans (self-check against the vacuous-pass bug)', () => {
    const companies = spanTokens('className="lg:col-span-2" data-x="col-span-2"');
    expect(companies.map((s) => s.raw)).toEqual(['lg:col-span-2', 'col-span-2']);
    expect(companies.map((s) => s.bp)).toEqual(['lg', '']);
    const grids = gridTokens('grid grid-cols-1 lg:grid-cols-2');
    expect(grids).toEqual([
      { bp: '', cols: 1 },
      { bp: 'lg', cols: 2 },
    ]);
  });

  it('every col-span child sits in a grid with enough explicit columns at every active breakpoint', () => {
    const details = result.violations
      .map((v) => `  ${v.file}:${v.line} — ${v.span}: ${v.reason}`)
      .join('\n');
    expect(
      result.violations,
      `§Span-Track Law violations (ghost-column preconditions):\n${details}\n` +
        'Fix: give the span a responsive prefix matching the grid breakpoint ' +
        '(e.g. lg:col-span-2 inside grid-cols-1 lg:grid-cols-2).',
    ).toEqual([]);
  });

  it('the fixed bug pattern stays fixed: no plain multi-column span in CompaniesPanel', async () => {
    const raw = await readFile(join(ROOT, 'src/components/smartbill/panels/CompaniesPanel.tsx'), 'utf8');
    const src = stripComments(raw);
    expect(src).toMatch(/grid grid-cols-1 lg:grid-cols-2 gap-5/);
    const plain = spanTokens(src).filter((t) => t.bp === '' && t.n >= 2);
    expect(plain, `plain spans found: ${plain.map((p) => p.raw).join(', ')}`).toEqual([]);
  });
});

describe('MATH ENGINE v4.2.2 §Span-Track Law — C-031 zoom-stack clamps', () => {
  let css = '';
  let ast: postcss.Root;

  beforeAll(async () => {
    css = await readFile(GLOBALS_PATH, 'utf8');
    ast = postcss.parse(css);
  });

  interface MediaClamp {
    max: string;
    selector: string;
    decl: string;
    important: boolean;
  }
  const clamps: MediaClamp[] = [];

  beforeAll(() => {
    ast.walkAtRules('media', (atRule) => {
      const max = atRule.params.match(/max-width:\s*(\d+)px/)?.[1] ?? '';
      atRule.walkRules((rule) => {
        const selectors = rule.selector.split(',').map((s) => s.trim());
        rule.walkDecls((decl) => {
          if (decl.prop === 'grid-column') {
            for (const sel of selectors) {
              if (/col-span/.test(sel)) {
                clamps.push({ max, selector: sel, decl: decl.value, important: decl.important });
              }
            }
          }
        });
      });
    });
  });

  it('globals.css documents the law in the Math Engine master banner', () => {
    expect(css).toContain('§Span-Track Law');
    expect(css).toContain('v4.2.2');
  });

  it('≤768px stack clamps sm: spans to the forced track counts', () => {
    const c768 = clamps.filter((c) => c.max === '768');
    const span2 = c768.find((c) => c.selector === '.sm\\:col-span-2');
    expect(span2, 'sm:col-span-2 must clamp to auto in the 1-track ≤768 zone').toBeDefined();
    expect(span2!.decl).toBe('auto');
    expect(span2!.important).toBe(true);
    const span3 = c768.find((c) => c.selector === '.sm\\:col-span-3');
    expect(span3, 'sm:col-span-3 must clamp to span 2 in the 2-track ≤768 zone').toBeDefined();
    expect(span3!.decl).toBe('span 2 / span 2');
    expect(span3!.important).toBe(true);
  });

  it('≤640px stack clamps sm: spans to a single auto cell', () => {
    const c640 = clamps.filter((c) => c.max === '640');
    for (const sel of ['.sm\\:col-span-2', '.sm\\:col-span-3']) {
      const clamp = c640.find((c) => c.selector === sel);
      expect(clamp, `${sel} must clamp to auto in the 1-track ≤640 zone`).toBeDefined();
      expect(clamp!.decl).toBe('auto');
      expect(clamp!.important).toBe(true);
    }
  });

  it('every clamp rule pairs with the restack rule that forces it (no orphan clamps)', () => {
    ast.walkAtRules('media', (atRule) => {
      const max = atRule.params.match(/max-width:\s*(\d+)px/)?.[1] ?? '';
      if (max !== '768' && max !== '640') return;
      const hasClamp = atRule.toString().includes('col-span');
      if (hasClamp) {
        expect(
          atRule.toString(),
          `the ≤${max}px block clamps spans but never restacks grids — clamp would be dead code`,
        ).toMatch(/grid-template-columns/);
      }
    });
  });
});
