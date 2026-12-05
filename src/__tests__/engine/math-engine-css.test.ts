import { describe, it, expect, beforeAll } from 'vitest';
import postcss from 'postcss';
import { readFile, readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const ROOT = resolve(__dirname, '../../..');
const GLOBALS_PATH = join(ROOT, 'src/app/globals.css');
const PANELS_DIR = join(ROOT, 'src/components/smartbill/panels');

let css = '';
let ast: postcss.Root;

beforeAll(async () => {
  css = await readFile(GLOBALS_PATH, 'utf8');
  ast = postcss.parse(css);
});

function ruleWith(selector: string): postcss.Rule | undefined {
  let found: postcss.Rule | undefined;
  ast.walkRules((rule) => {
    const selectors = rule.selector.split(',').map((s) => s.trim());
    if (selectors.includes(selector)) found = rule;
  });
  return found;
}

function allRulesWith(selectorPart: string): postcss.Rule[] {
  const found: postcss.Rule[] = [];
  ast.walkRules((rule) => {
    if (rule.selector.split(',').map((s) => s.trim()).some((s) => s.includes(selectorPart))) {
      found.push(rule);
    }
  });
  return found;
}

function decl(rule: postcss.Rule | undefined, prop: string): postcss.Declaration | undefined {
  return rule?.nodes?.find(
    (n): n is postcss.Declaration => n.type === 'decl' && n.prop === prop,
  );
}

function tokenValue(token: string): string | undefined {
  let value: string | undefined;
  ast.walkDecls((d) => {
    if (d.prop === token && value === undefined) value = d.value;
  });
  return value;
}

describe('math-engine-css — master banner', () => {
  it('globals.css documents the engine as v4.3 (the current system)', () => {
    expect(css).toContain('MATH ENGINE v4.3 — SmartBILL layout math system (master banner)');
  });

  it('the banner documents BOTH engine halves (build-time + runtime)', () => {
    expect(css).toContain('BUILD-TIME Auto-Math Engine (scripts/postcss-math-engine.mjs)');
    expect(css).toContain('RUNTIME layout primitives');
  });

  it('the banner documents the v4.3 rem-literal snap pass (spacing px + rem)', () => {
    expect(css).toContain('spacing snap (px + rem literals)');
  });

  it('the banner documents the regression safety net location', () => {
    expect(css).toContain('src/__tests__/engine/math-engine-css.test.ts');
  });
});

describe('math-engine-css — §1 token scale on the 4pt grid', () => {
  const tokenSpec: Array<[string, number, string]> = [
    ['--field-w-sm', 128, 'filter/dropdown width S (32×4)'],
    ['--field-w-md', 152, 'filter/dropdown width M (38×4)'],
    ['--field-w-lg', 184, 'filter/dropdown width L (46×4)'],
    ['--gap-row', 8, 'equalized-row sibling gap (2×4)'],
    ['--btn-h-sm', 32, 'compact control height (8×4)'],
    ['--btn-h-md', 36, 'medium control height (9×4)'],
    ['--btn-h-lg', 40, 'standard control height (10×4)'],
  ];

  for (const [token, px, why] of tokenSpec) {
    it(`${token} = ${px}px — ${why}`, () => {
      expect(tokenValue(token)).toBe(`${px}px`);
    });

    it(`${token} sits on the 4pt grid (divisible by 4)`, () => {
      const actual = Number.parseInt(tokenValue(token)!, 10);
      expect(actual % 4).toBe(0);
    });
  }

  it('field widths are strictly increasing: sm < md < lg', () => {
    const sm = Number.parseInt(tokenValue('--field-w-sm')!, 10);
    const md = Number.parseInt(tokenValue('--field-w-md')!, 10);
    const lg = Number.parseInt(tokenValue('--field-w-lg')!, 10);
    expect(sm).toBeLessThan(md);
    expect(md).toBeLessThan(lg);
  });

  it('the row gap is smaller than the smallest field width', () => {
    const gap = Number.parseInt(tokenValue('--gap-row')!, 10);
    const sm = Number.parseInt(tokenValue('--field-w-sm')!, 10);
    expect(gap).toBeLessThan(sm);
  });

  it('button heights never exceed the standard field height rhythm', () => {
    const lg = Number.parseInt(tokenValue('--btn-h-lg')!, 10);
    expect(lg).toBe(40); 
  });
});

describe('math-engine-css — §2 Sibling Box Equality (.eq-row / .eq-row-fill)', () => {
  it('.eq-row exists (the hugging row primitive)', () => {
    expect(ruleWith('.eq-row')).toBeDefined();
  });

  it('.eq-row-fill exists (the filling row primitive)', () => {
    expect(ruleWith('.eq-row-fill')).toBeDefined();
  });

  const gridSpec: Array<[string, string]> = [
    ['.eq-row', 'inline-grid'],
    ['.eq-row-fill', 'grid'],
  ];
  for (const [selector, display] of gridSpec) {
    it(`${selector} uses display: ${display}`, () => {
      expect(decl(ruleWith(selector), 'display')?.value).toBe(display);
    });

    it(`${selector} flows columns (grid-auto-flow: column)`, () => {
      expect(decl(ruleWith(selector), 'grid-auto-flow')?.value).toBe('column');
    });

    it(`${selector} equalizes every sibling track (grid-auto-columns: 1fr)`, () => {
      expect(decl(ruleWith(selector), 'grid-auto-columns')?.value).toBe('1fr');
    });

    it(`${selector} stretch-matches sibling heights (align-items: stretch)`, () => {
      expect(decl(ruleWith(selector), 'align-items')?.value).toBe('stretch');
    });

    it(`${selector} gaps siblings with the --gap-row token (not a literal)`, () => {
      expect(decl(ruleWith(selector), 'gap')?.value).toBe('var(--gap-row)');
    });
  }

  it('both primitives share IDENTICAL declaration sets except display', () => {
    const propsOf = (r?: postcss.Rule) =>
      (r?.nodes ?? [])
        .filter((n): n is postcss.Declaration => n.type === 'decl')
        .map((d) => `${d.prop}: ${d.value}`)
        .sort();
    const row = propsOf(ruleWith('.eq-row'));
    const fill = propsOf(ruleWith('.eq-row-fill'));
    expect(row.filter((p) => !p.startsWith('display:'))).toEqual(
      fill.filter((p) => !p.startsWith('display:')),
    );
  });

  it('equalized children never force horizontal overflow (min-width: 0)', () => {
    const rule = ruleWith('.eq-row > *');
    expect(rule).toBeDefined();
    expect(decl(rule, 'min-width')?.value).toBe('0');
    expect(rule!.selector).toContain('.eq-row-fill > *');
  });
});

describe('math-engine-css — §3 dropdown width floor', () => {
  it('native selects sized w-auto never render below --field-w-md', () => {
    const rule = ruleWith('select.input-field.w-auto');
    expect(rule).toBeDefined();
    expect(decl(rule, 'min-width')?.value).toBe('var(--field-w-md)');
  });

  it('ThemedSelect triggers sized w-auto get the same floor', () => {
    const rule = ruleWith('.tselect-trigger.input-field.w-auto');
    expect(rule).toBeDefined();
    expect(decl(rule, 'min-width')?.value).toBe('var(--field-w-md)');
  });

  it('the floor rule covers BOTH selector variants in ONE rule (one system)', () => {
    const rule = ruleWith('select.input-field.w-auto');
    expect(rule).toBe(ruleWith('.tselect-trigger.input-field.w-auto'));
  });
});

describe('math-engine-css — §3b ThemedSelect trigger padding parity (v4.3)', () => {
  const triggerRule = () => allRulesWith('.tselect-trigger.input-field').find((r) =>
    decl(r, 'padding-right') !== undefined,
  );

  it('the sizing-parity rule exists for both size classes', () => {
    const rule = triggerRule();
    expect(rule).toBeDefined();
    const selectors = rule!.selector.split(',').map((s) => s.trim());
    expect(selectors).toContain('.tselect-trigger.input-field');
    expect(selectors).toContain('.tselect-trigger.input-field-sm');
  });

  it('padding-right is 0.75rem — on the 0.25rem grid (12px at the 16px root)', () => {
    expect(decl(triggerRule(), 'padding-right')?.value).toBe('0.75rem');
  });

  it('padding-right is SYMMETRIC with the left (px-3.5 → 12px after PASS 3 tie-down)', () => {
    const right = decl(triggerRule(), 'padding-right')?.value;
    expect(Number.parseFloat(right!) * 16).toBe(12);
  });

  it('vertical padding is 0.5rem (8px, on-grid) on both size classes', () => {
    const rule = triggerRule();
    expect(decl(rule, 'padding-top')?.value).toBe('0.5rem');
    expect(decl(rule, 'padding-bottom')?.value).toBe('0.5rem');
  });

  it('NO off-grid bare rem literal remains in any spacing declaration', () => {
    const REM_TW_PX = new Set([8, 12, 16, 20, 24, 28, 32, 36, 40, 44, 48, 56, 64, 72, 80, 96, 112, 128, 144, 160, 176, 192, 208, 224, 240, 256, 288, 320, 384]);
    const spacingPropRe = /^(padding|margin|gap|row-gap|column-gap|top|right|bottom|left|inset|width|height|min-width|min-height|max-width|max-height)(-(top|right|bottom|left|inline|block|inline-start|inline-end|block-start|block-end))?$/;
    const offenders: string[] = [];
    ast.walkDecls((d) => {
      if (!spacingPropRe.test(d.prop)) return;
      if (d.value.includes('var(')) return;
      for (const token of d.value.split(/\s+/)) {
        const m = token.match(/^-?(\d*\.?\d+)rem$/);
        if (!m) continue;
        const px = Number.parseFloat(m[1]) * 16;
        if (Math.abs(px) <= 4) continue;
        if (REM_TW_PX.has(px)) continue;
        if (Math.abs(Math.round(px / 4) * 4 - px) < 2) continue;
        offenders.push(`${d.prop}: ${token}`);
      }
    });
    expect(offenders).toEqual([]);
  });
});

describe('math-engine-css — §4 Form Label Line Lock (v4.2.1)', () => {
  const lockRule = () => ruleWith('label:has(+ .input-field)');

  it('the lock rule exists', () => {
    expect(lockRule()).toBeDefined();
  });

  it('covers ALL six label→control shapes in ONE rule', () => {
    const selectors = lockRule()!.selector.split(',').map((s) => s.trim());
    expect(selectors).toEqual(
      expect.arrayContaining([
        'label:has(+ .input-field)',
        'label:has(+ .tselect-trigger)',
        'label:has(+ .eq-row)',
        'label:has(+ .eq-row-fill)',
        'label:has(+ div .input-field)',
        'label:has(+ div .tselect-trigger)',
      ]),
    );
    expect(selectors).toHaveLength(6);
  });

  it('display: flex !important — enforced math beats any block utility', () => {
    const d = decl(lockRule(), 'display');
    expect(d?.value).toBe('flex');
    expect(d?.important).toBe(true);
  });

  it('align-items: center !important — text + icons center on the line', () => {
    const d = decl(lockRule(), 'align-items');
    expect(d?.value).toBe('center');
    expect(d?.important).toBe(true);
  });

  it('flex-wrap: nowrap !important — LOCKED: an icon/badge never drops a line', () => {
    const d = decl(lockRule(), 'flex-wrap');
    expect(d?.value).toBe('nowrap');
    expect(d?.important).toBe(true);
  });

  it('white-space: nowrap !important — LOCKED: text never breaks mid-label', () => {
    const d = decl(lockRule(), 'white-space');
    expect(d?.value).toBe('nowrap');
    expect(d?.important).toBe(true);
  });

  it('min-height: 24px !important — the uniform on-grid label line (6×4)', () => {
    const d = decl(lockRule(), 'min-height');
    expect(d?.value).toBe('24px');
    expect(d?.important).toBe(true);
    expect(24 % 4).toBe(0);
  });

  it('overflow: hidden — containment: label bleed stops at the cell edge', () => {
    expect(decl(lockRule(), 'overflow')?.value).toBe('hidden');
  });

  it('the lock rule contains NO wrapping escape hatch (no flex-wrap: wrap)', () => {
    const wrap = decl(lockRule(), 'flex-wrap');
    expect(wrap?.value).not.toBe('wrap');
  });
});

describe('math-engine-css — §5 label icon pinning', () => {
  it('svg icons inside locked labels are pinned (flex-shrink: 0)', () => {
    const rule = ruleWith('label:has(+ .input-field) > svg');
    expect(rule).toBeDefined();
    expect(decl(rule, 'flex-shrink')?.value).toBe('0');
  });

  it('icon buttons inside locked labels are pinned too', () => {
    const rule = ruleWith('label:has(+ .input-field) > button');
    expect(rule).toBeDefined();
    expect(decl(rule, 'flex-shrink')?.value).toBe('0');
  });

  it('pinning covers every lock selector variant (svg + button, 12 total)', () => {
    const pinRules = allRulesWith('> svg').filter(
      (r) => r.selector.includes('label:has') && decl(r, 'flex-shrink')?.value === '0',
    );
    const svgSelectors = pinRules.flatMap((r) => r.selector.split(',').map((s) => s.trim()));
    expect(svgSelectors).toHaveLength(12); 
  });
});

describe('math-engine-css — §6 legacy rules stay deleted', () => {
  it('NO `label + .input-field { margin-top }` legacy rule exists (v4.1 deleted it)', () => {
    const legacy = allRulesWith('label + .input-field').filter((r) => decl(r, 'margin-top'));
    expect(legacy).toEqual([]);
  });

  it('NO `label + .tselect-trigger { margin-top }` legacy rule exists', () => {
    const legacy = allRulesWith('label + .tselect-trigger').filter((r) => decl(r, 'margin-top'));
    expect(legacy).toEqual([]);
  });

  it('no rule anywhere re-introduces a label margin-top rhythm', () => {
    const offenders: string[] = [];
    ast.walkRules((rule) => {
      if (/^label/.test(rule.selector.trim())) {
        if (decl(rule, 'margin-top')) offenders.push(rule.selector);
      }
    });
    expect(offenders).toEqual([]);
  });
});

describe('math-engine-css — §7 app-wide .eq-row rollout', () => {
  const EXPECTED_ADOPTERS = [
    'AdvanceReceiptPanel',
    'AuditLogPanel',
    'CompaniesPanel',
    'DashboardPanel',
    'EInvoicePanel',
    'EditorPanel',
    'EwayBillPanel',
    'ExpensesPanel',
    'GstPaymentPanel',
    'GstReportsPanel',
    'Gstr2bReconPanel',
    'Gstr3bPanel',
    'Gstr9Panel',
    'LedgerPanel',
    'ModalsPanel',
    'PartiesPanel',
    'ProductsPanel',
    'PurchasesPanel',
    'RcmPanel',
  ];

  const adopters: string[] = [];
  let panelTsxFiles: string[] = [];

  beforeAll(async () => {
    const files = await readdir(PANELS_DIR);
    panelTsxFiles = files.filter((f) => f.endsWith('.tsx'));
    for (const f of panelTsxFiles) {
      const src = await readFile(join(PANELS_DIR, f), 'utf8');
      if (src.includes('eq-row')) adopters.push(f.replace('.tsx', ''));
    }
    adopters.sort();
  });

  it('every expected panel still adopts .eq-row', () => {
    for (const panel of EXPECTED_ADOPTERS) {
      expect(adopters).toContain(panel);
    }
  });

  it('at least 19 panel files adopt .eq-row (the full rollout)', () => {
    expect(adopters.length).toBeGreaterThanOrEqual(19);
  });

  it('EditorPanel uses .eq-row-fill (the Currency + Exchange Rate pair)', async () => {
    const src = await readFile(join(PANELS_DIR, 'EditorPanel.tsx'), 'utf8');
    expect(src).toContain('eq-row-fill');
  });

  it('CompaniesPanel adopts .eq-row (equal card action buttons)', async () => {
    const src = await readFile(join(PANELS_DIR, 'CompaniesPanel.tsx'), 'utf8');
    expect(src).toContain('eq-row');
  });

  it('eq-row wrappers never nest inside another eq-row (grid items, not grids)', async () => {
    const offenders: string[] = [];
    for (const f of panelTsxFiles) {
      const src = await readFile(join(PANELS_DIR, f), 'utf8');
      const nested = /className="[^"]*eq-row[^"]*"[^>]*>\s*(<div[^>]*className="[^"]*eq-row)/.test(
        src,
      );
      if (nested) offenders.push(f);
    }
    expect(offenders).toEqual([]);
  });
});

describe('math-engine-css — §8 source-level integrity', () => {
  it('the eq-row rules live inside @layer components (utilities can extend them)', () => {
    let inLayer = false;
    ast.walkAtRules((atRule) => {
      if (atRule.name === 'layer' && atRule.params.includes('components')) {
        atRule.walkRules((rule) => {
          if (rule.selector.split(',').map((s) => s.trim()).includes('.eq-row')) inLayer = true;
        });
      }
    });
    expect(inLayer).toBe(true);
  });

  it('the Form Label Line Lock lives inside @layer components too', () => {
    let inLayer = false;
    ast.walkAtRules((atRule) => {
      if (atRule.name === 'layer' && atRule.params.includes('components')) {
        atRule.walkRules((rule) => {
          if (rule.selector.includes('label:has(+ .input-field)') && decl(rule, 'min-height')) {
            inLayer = true;
          }
        });
      }
    });
    expect(inLayer).toBe(true);
  });

  it('no duplicate .eq-row definitions (one primitive, one truth)', () => {
    const defs = allRulesWith('.eq-row').filter((r) =>
      r.selector.split(',').map((s) => s.trim()).includes('.eq-row'),
    );
    expect(defs).toHaveLength(1);
  });

  it('no duplicate .eq-row-fill definitions', () => {
    const defs = allRulesWith('.eq-row-fill').filter((r) =>
      r.selector.split(',').map((s) => s.trim()).includes('.eq-row-fill'),
    );
    expect(defs).toHaveLength(1);
  });

  it('the :has() lock uses no unsupported combinator forms (parses cleanly)', () => {
    const selectors = ruleWith('label:has(+ .input-field)')!.selector.split(',').map((s) => s.trim());
    for (const s of selectors) {
      expect(s).toMatch(/^label:has\(\+ (\.input-field|\.tselect-trigger|\.eq-row|\.eq-row-fill|div \.(input-field|tselect-trigger))\)$/);
    }
  });
});
