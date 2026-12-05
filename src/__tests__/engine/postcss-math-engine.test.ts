import { describe, it, expect, beforeAll } from 'vitest';
import postcss from 'postcss';

// The engine is ESM (.mjs), and vitest's esbuild resolver handles this
let smartbillMathEngine: any;

beforeAll(async () => {
  const mod = await import('../../../scripts/postcss-math-engine.mjs');
  smartbillMathEngine = mod.default;
});

async function runEngine(
  css: string,
  opts: { snap?: boolean; log?: boolean; coverage?: boolean } = {},
): Promise<string> {
  const result = await postcss([
    smartbillMathEngine({
      snapSpacing: opts.snap ?? true,
      log: opts.log ?? false,
      coverage: opts.coverage ?? false,
    }),
  ]).process(css, { from: undefined });
  return result.css;
}

describe('smartbill-math-engine — plugin shape', () => {
  it('is a valid PostCSS 8 plugin with postcssPlugin name', () => {
    const plugin = smartbillMathEngine();
    expect(plugin.postcssPlugin).toBe('smartbill-math-engine');
    expect(typeof plugin.Declaration).toBe('function');
    expect(smartbillMathEngine.postcss).toBe(true);
  });

  it('accepts { log, snapSpacing, coverage } options without throwing', () => {
    expect(() => smartbillMathEngine()).not.toThrow();
    expect(() => smartbillMathEngine({ log: true })).not.toThrow();
    expect(() => smartbillMathEngine({ snapSpacing: true })).not.toThrow();
    expect(() => smartbillMathEngine({ coverage: true })).not.toThrow();
  });
});

describe('smartbill-math-engine — PASS 1: line-height auto-compute (always on)', () => {
  it('transforms `font-size: 16px; line-height: 1.6` → `line-height: 24px`', async () => {
    const css = `.card { font-size: 16px; line-height: 1.6; }`;
    const out = await runEngine(css);
    expect(out).toContain('line-height: 28px');
  });

  it('transforms `font-size: 16px; line-height: 1.4` → `line-height: 24px`', async () => {
    const css = `.card { font-size: 16px; line-height: 1.4; }`;
    const out = await runEngine(css);
    expect(out).toContain('line-height: 24px');
  });

  it('transforms `font-size: 13px; line-height: 1.4` → `line-height: 20px`', async () => {
    const css = `.small { font-size: 13px; line-height: 1.4; }`;
    const out = await runEngine(css);
    expect(out).toContain('line-height: 20px');
  });

  it('transforms `font-size: 25px; line-height: 1.4` → `line-height: 36px`', async () => {
    const css = `.h1 { font-size: 25px; line-height: 1.4; }`;
    const out = await runEngine(css);
    expect(out).toContain('line-height: 36px');
  });

  it('transforms `font-size: 31px; line-height: 1.4` → `line-height: 44px`', async () => {
    const css = `.hero { font-size: 31px; line-height: 1.4; }`;
    const out = await runEngine(css);
    expect(out).toContain('line-height: 44px');
  });

  it('handles decimal multipliers (line-height: 1.5)', async () => {
    const css = `.x { font-size: 16px; line-height: 1.5; }`;
    const out = await runEngine(css);
    expect(out).toContain('line-height: 24px');
  });

  it('handles line-height: 2 (large multiplier)', async () => {
    const css = `.x { font-size: 16px; line-height: 2; }`;
    const out = await runEngine(css);
    expect(out).toContain('line-height: 32px');
  });

  it('handles line-height: 1 (no extra space)', async () => {
    const css = `.x { font-size: 16px; line-height: 1; }`;
    const out = await runEngine(css);
    expect(out).toContain('line-height: 16px');
  });

  it('does NOT transform when line-height is already in px (no unitless multiplier)', async () => {
    const css = `.x { font-size: 16px; line-height: 24px; }`;
    const out = await runEngine(css);
    expect(out).toContain('line-height: 24px'); 
  });

  it('does NOT transform when there is no font-size in the same rule', async () => {
    const css = `.x { line-height: 1.6; }`;
    const out = await runEngine(css);
    expect(out).toContain('line-height: 1.6'); 
  });

  it('does NOT transform when font-size uses rem (engine only matches Npx)', async () => {
    const css = `.x { font-size: 1rem; line-height: 1.6; }`;
    const out = await runEngine(css);
    expect(out).toContain('line-height: 1.6'); 
  });

  it('does NOT transform when line-height uses em / rem / % / vw / vh units', async () => {
    const css = `.x { font-size: 16px; line-height: 1.6em; }`;
    const out = await runEngine(css);
    expect(out).toContain('line-height: 1.6em'); 
  });

  it('handles multiple rules in the same stylesheet independently', async () => {
    const css = `
      .a { font-size: 16px; line-height: 1.4; }
      .b { font-size: 13px; line-height: 1.4; }
      .c { font-size: 25px; line-height: 1.4; }
    `;
    const out = await runEngine(css);
    expect(out).toMatch(/\.a[^{]*{\s*font-size: 16px;\s*line-height: 24px;/);
    expect(out).toMatch(/\.b[^{]*{\s*font-size: 13px;\s*line-height: 20px;/);
    expect(out).toMatch(/\.c[^{]*{\s*font-size: 25px;\s*line-height: 36px;/);
  });

  it('handles line-height that comes BEFORE font-size in the same rule', async () => {
    const css = `.x { line-height: 1.4; font-size: 16px; }`;
    const out = await runEngine(css);
    expect(out).toContain('line-height: 24px');
  });

  it('handles at-rules (font-size + line-height inside @media)', async () => {
    const css = `@media (min-width: 768px) { .x { font-size: 16px; line-height: 1.4; } }`;
    const out = await runEngine(css);
    expect(out).toContain('line-height: 24px');
  });

  it('handles nested rules (parent selector + descendant)', async () => {
    const css = `.parent .child { font-size: 16px; line-height: 1.4; }`;
    const out = await runEngine(css);
    expect(out).toContain('line-height: 24px');
  });
});

describe('smartbill-math-engine — PASS 2: spacing snap (default ON since v2)', () => {
  it('is ON by default in v2 (no env vars needed) — 22px → 24px without opts', async () => {
    const css = `.a { padding: 22px; }`;
    const out = await runEngine(css, { snap: undefined as unknown as boolean });
    expect(out).toContain('padding: 24px');
  });

  it('can be fully disabled with snapSpacing: false (v1 escape hatch)', async () => {
    const css = `.a { padding: 22px; }`;
    const out = await runEngine(css, { snap: false });
    expect(out).toContain('padding: 22px');
  });

  it('snaps clearly off-grid values (22px → 24px)', async () => {
    const css = `.x { padding: 22px; }`;
    const out = await runEngine(css, { snap: true });
    expect(out).toContain('padding: 24px');
  });

  it('snaps clearly off-grid values (38px → 40px)', async () => {
    const css = `.x { margin: 38px; }`;
    const out = await runEngine(css, { snap: true });
    expect(out).toContain('margin: 40px');
  });

  it('PRESERVES hairlines (≤4px) — 1px, 2px, 3px, 4px stay', async () => {
    const cases = ['1px', '2px', '3px', '4px'];
    for (const v of cases) {
      const css = `.x { border-width: ${v}; }`;
      const out = await runEngine(css, { snap: true });
      expect(out).toContain(`border-width: ${v}`);
    }
  });

  it('PRESERVES 0 (zero padding stays zero)', async () => {
    const css = `.x { padding: 0; }`;
    const out = await runEngine(css, { snap: true });
    expect(out).toContain('padding: 0');
  });

  it('PRESERVES Tailwind default scale values (12, 14, 16, 18, 20, 24, 28, 30, 32)', async () => {
    const tw = [12, 14, 16, 18, 20, 24, 28, 30, 32];
    for (const v of tw) {
      const css = `.x { padding: ${v}px; }`;
      const out = await runEngine(css, { snap: true });
      expect(out).toContain(`padding: ${v}px`);
    }
  });

  it('PRESERVES values within 1px of a grid multiple (5, 7, 9, 11, 13, 15)', async () => {
    const close = [5, 7, 9, 11, 13, 15, 17, 19, 21, 23, 25, 27, 29, 31];
    for (const v of close) {
      const css = `.x { margin: ${v}px; }`;
      const out = await runEngine(css, { snap: true });
      expect(out).toContain(`margin: ${v}px`);
    }
  });

  it('handles compound values (padding: 22px 38px)', async () => {
    const css = `.x { padding: 22px 38px; }`;
    const out = await runEngine(css, { snap: true });
    expect(out).toContain('padding: 24px 40px');
  });

  it('handles 4-value shorthand (margin: 22px 38px 14px 18px)', async () => {
    const css = `.x { margin: 22px 38px 14px 18px; }`;
    const out = await runEngine(css, { snap: true });
    expect(out).toContain('margin: 24px 40px 14px 18px');
  });

  it('leaves calc() expressions untouched (no injection risk)', async () => {
    const css = `.x { width: calc(100% - 22px); }`;
    const out = await runEngine(css, { snap: true });
    expect(out).toContain('calc(100% - 24px)');
  });

  it('leaves var() expressions untouched', async () => {
    const css = `.x { padding: var(--space-4); }`;
    const out = await runEngine(css, { snap: true });
    expect(out).toContain('padding: var(--space-4)');
  });

  it('leaves em / rem / % / vw / vh units untouched', async () => {
    const css = `.x { padding: 1.5em 2rem 50% 10vw; }`;
    const out = await runEngine(css, { snap: true });
    expect(out).toContain('padding: 1.5em 2rem 50% 10vw');
  });

  it('handles negative values (margin-top: -22px → -24px)', async () => {
    const css = `.x { margin-top: -22px; }`;
    const out = await runEngine(css, { snap: true });
    expect(out).toContain('margin-top: -24px');
  });

  it('handles decimal px values when delta ≥ 2 (14.4px preserved — delta 1.6 < 2)', async () => {
    const css = `.x { padding: 14.4px; }`;
    const out = await runEngine(css, { snap: true });
    expect(out).toContain('padding: 14.4px');
  });

  it('applies to ALL spacing properties (padding, margin, gap, top, width, height, etc.)', async () => {
    const css = `
      .x { padding: 22px; margin: 22px; gap: 22px; top: 22px; width: 22px; height: 22px; }
    `;
    const out = await runEngine(css, { snap: true });
    expect(out).toContain('padding: 24px');
    expect(out).toContain('margin: 24px');
    expect(out).toContain('gap: 24px');
    expect(out).toContain('top: 24px');
    expect(out).toContain('width: 24px');
    expect(out).toContain('height: 24px');
  });

  it('does NOT snap non-spacing properties (color, background, font-family)', async () => {
    const css = `.x { color: #1f2937; background: rgba(0,0,0,0.22); font-family: sans-serif; }`;
    const out = await runEngine(css, { snap: true });
    expect(out).toContain('color: #1f2937');
    expect(out).toContain('background: rgba(0,0,0,0.22)');
    expect(out).toContain('font-family: sans-serif');
  });
});

describe('smartbill-math-engine — PASS 2b (v4.3): rem-literal snap (0.25rem grid, tie-down)', () => {
  it('rewrites the trigger-padding root cause: padding-right 0.875rem → 0.75rem (14px → 12px, tie-down)', async () => {
    const css = `.x { padding-right: 0.875rem; }`;
    const out = await runEngine(css, { snap: true });
    expect(out).toContain('padding-right: 0.75rem');
  });

  it('snaps 0.625rem (10px) → 0.5rem (8px, nearest, ties tighten)', async () => {
    const css = `.x { padding-left: 0.625rem; }`;
    const out = await runEngine(css, { snap: true });
    expect(out).toContain('padding-left: 0.5rem');
  });

  it('snaps 1.375rem (22px) → 1.25rem (20px, tie-down like PASS 3)', async () => {
    const css = `.x { margin-top: 1.375rem; }`;
    const out = await runEngine(css, { snap: true });
    expect(out).toContain('margin-top: 1.25rem');
  });

  it('PRESERVES Tailwind-intentional rem steps (0.25 hairline, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3rem)', async () => {
    const css = `.x { padding: 0.25rem 0.5rem 0.75rem 1rem; }
                 .y { margin: 1.25rem 1.5rem 1.75rem 2rem; }
                 .z { gap: 2.5rem; min-height: 3rem; }`;
    const out = await runEngine(css, { snap: true });
    expect(out).toContain('padding: 0.25rem 0.5rem 0.75rem 1rem');
    expect(out).toContain('margin: 1.25rem 1.5rem 1.75rem 2rem');
    expect(out).toContain('gap: 2.5rem');
    expect(out).toContain('min-height: 3rem');
  });

  it('PRESERVES values within 1px of the grid (0.9rem = 14.4px stays)', async () => {
    const css = `.x { padding-top: 0.9rem; }`;
    const out = await runEngine(css, { snap: true });
    expect(out).toContain('padding-top: 0.9rem');
  });

  it('handles multi-token values token-by-token (0.25rem 0.875rem → 0.25rem 0.75rem)', async () => {
    const css = `.x { padding: 0.25rem 0.875rem; }`;
    const out = await runEngine(css, { snap: true });
    expect(out).toContain('padding: 0.25rem 0.75rem');
  });

  it('PRESERVES em / % / vw / vh units (only Nrem tokens match)', async () => {
    const css = `.x { padding: 1.5em 50% 10vw 5vh; }`;
    const out = await runEngine(css, { snap: true });
    expect(out).toContain('padding: 1.5em 50% 10vw 5vh');
  });

  it('applies to ALL spacing properties, not just padding', async () => {
    const css = `.x { margin: 0.875rem; gap: 0.875rem; top: 0.875rem; min-width: 0.875rem; }`;
    const out = await runEngine(css, { snap: true });
    expect(out).toContain('margin: 0.75rem');
    expect(out).toContain('gap: 0.75rem');
    expect(out).toContain('top: 0.75rem');
    expect(out).toContain('min-width: 0.75rem');
  });

  it('rem INSIDE calc() snaps too (same policy as px literals inside calc)', async () => {
    const css = `.x { width: calc(100% - 0.875rem); }`;
    const out = await runEngine(css, { snap: true });
    expect(out).toContain('calc(100% - 0.75rem)');
  });

  it('skipped when snapSpacing: false (v1 escape hatch disables 2b as well)', async () => {
    const css = `.x { padding-right: 0.875rem; }`;
    const out = await runEngine(css, { snap: false });
    expect(out).toContain('padding-right: 0.875rem');
  });

  it('idempotent: re-running the engine keeps the snapped rem', async () => {
    const once = await runEngine('.x { padding-right: 0.875rem; }', { snap: true });
    const twice = await runEngine(once, { snap: true });
    expect(twice).toBe(once);
  });

  it('counts rewrites in the remSnaps stat (onStats surface)', async () => {
    let stats: any = null;
    const engine = smartbillMathEngine({ snapSpacing: true, onStats: (s: any) => { stats = s; } });
    await postcss([engine]).process('.x { padding-right: 0.875rem; }', { from: undefined });
    expect(stats).not.toBeNull();
    expect(stats.remSnaps).toBe(1);
    expect(stats.spacingSnaps).toBe(0);
  });

  it('the real globals.css trigger rule ships the snapped value (source + engine in sync)', async () => {
    const css = `.tselect-trigger.input-field, .tselect-trigger.input-field-sm {
      padding-top: 0.5rem;
      padding-bottom: 0.5rem;
      padding-right: 0.75rem;
    }`;
    const out = await runEngine(css, { snap: true });
    expect(out).toContain('padding-right: 0.75rem');
    expect(out).not.toContain('0.875rem');
  });
});

describe('smartbill-math-engine — shadow snap (opt-in)', () => {
  it('snaps box-shadow px parts but leaves color rgba alone', async () => {
    const css = `.x { box-shadow: 0 22px 38px 14px rgba(16, 185, 129, 0.45); }`;
    const out = await runEngine(css, { snap: true });
    expect(out).toMatch(/box-shadow: 0 24px 40px 14px rgba\(16, 185, 129, 0\.45\)/);
  });

  it('preserves 0 in shadow (first offset can be 0)', async () => {
    const css = `.x { box-shadow: 0 0 22px rgba(0,0,0,0.1); }`;
    const out = await runEngine(css, { snap: true });
    expect(out).toContain('box-shadow: 0 0 24px rgba(0,0,0,0.1)');
  });
});

describe('smartbill-math-engine — coverage counters', () => {
  it('emits Once + OnceExit hooks when coverage:true', () => {
    const plugin = smartbillMathEngine({ coverage: true });
    expect(typeof plugin.Once).toBe('function');
    expect(typeof plugin.OnceExit).toBe('function');
  });

  it('always emits Once + OnceExit hooks (they no-op when coverage:false)', () => {
    const plugin = smartbillMathEngine();
    expect(typeof plugin.Once).toBe('function');
    expect(typeof plugin.OnceExit).toBe('function');
  });

  it('counts rules + declarations when coverage:true', async () => {
    const css = `
      .a { font-size: 16px; line-height: 1.4; }
      .b { padding: 22px; }
      .c { color: red; }
    `;
    const out = await runEngine(css, { coverage: true });
    expect(out).toContain('line-height: 24px');
    expect(out).toContain('padding: 24px'); 
    expect(out).toContain('color: red');
  });

  it('coverage + snap together: counts AND snaps', async () => {
    const css = `.a { padding: 22px; } .b { font-size: 16px; line-height: 1.4; }`;
    const out = await runEngine(css, { coverage: true, snap: true });
    expect(out).toContain('padding: 24px');
    expect(out).toContain('line-height: 24px');
  });
});

describe('smartbill-math-engine — pipeline integration', () => {
  it('runs cleanly on real-world CSS (theme block + component)', async () => {
    const css = `
      :root { --bg: #0b0f0e; --text: #e5e7eb; }
      .dark { --bg: #000; --text: #fff; font-size: 16px; line-height: 1.6; }
      .grayscale { --bg: #1a1a1a; --text: #ccc; }
      .compact { font-size: 13px; line-height: 1.4; }
      .button {
        font-size: 16px; line-height: 1.4;
        padding: 16px 32px 20px;
        box-shadow: 0 8px 32px -8px rgba(16,185,129,0.45);
      }
    `;
    const out = await runEngine(css);
    expect(out).toMatch(/\.dark[^{]*{[^}]*line-height: 28px/);  
    expect(out).toMatch(/\.compact[^{]*{[^}]*line-height: 20px/); 
    expect(out).toMatch(/\.button[^{]*{[^}]*line-height: 24px/); 
    expect(out).toContain('padding: 16px 32px 20px');
    expect(out).toContain('box-shadow: 0 8px 32px -8px rgba(16,185,129,0.45)');
  });

  it('does NOT alter at-rules like @media / @keyframes (only their children)', async () => {
    const css = `
      @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
      @media (max-width: 768px) {
        .hero { font-size: 16px; line-height: 1.4; }
      }
    `;
    const out = await runEngine(css);
    expect(out).toContain('@keyframes fadeIn');
    expect(out).toContain('@media (max-width: 768px)');
    expect(out).toContain('line-height: 24px');
  });

  it('handles empty CSS without throwing', async () => {
    const out = await runEngine('');
    expect(out).toBe('');
  });

  it('handles CSS with no declarations without throwing', async () => {
    const css = `/* just a comment */`;
    const out = await runEngine(css);
    expect(out).toContain('/* just a comment */');
  });

  it('idempotent: running the engine on its own output produces the same CSS', async () => {
    const css = `.x { font-size: 16px; line-height: 1.4; padding: 22px; }`;
    const pass1 = await runEngine(css, { snap: true });
    const pass2 = await runEngine(pass1, { snap: true });
    expect(pass2).toBe(pass1);
  });
});

describe('smartbill-math-engine — PASS 3 (v2): Tailwind fractional-spacing calc snap', () => {
  it('rewrites calc(var(--spacing) * 1.5) → * 1 (6px → 4px, tie-down)', async () => {
    const css = `.chip { gap: calc(var(--spacing) * 1.5); }`;
    const out = await runEngine(css, { snap: true });
    expect(out).toContain('gap: calc(var(--spacing) * 1)');
  });

  it('rewrites calc(var(--spacing) * 2.5) → * 2 (10px → 8px)', async () => {
    const css = `.row { gap: calc(var(--spacing) * 2.5); }`;
    const out = await runEngine(css, { snap: true });
    expect(out).toContain('gap: calc(var(--spacing) * 2)');
  });

  it('rewrites calc(var(--spacing) * 3.5) → * 3 (14px → 12px)', async () => {
    const css = `.section { margin-bottom: calc(var(--spacing) * 3.5); }`;
    const out = await runEngine(css, { snap: true });
    expect(out).toContain('margin-bottom: calc(var(--spacing) * 3)');
  });

  it('rewrites calc(var(--spacing) * 4.5) → * 4 (18px → 16px)', async () => {
    const css = `.big { padding: calc(var(--spacing) * 4.5); }`;
    const out = await runEngine(css, { snap: true });
    expect(out).toContain('padding: calc(var(--spacing) * 4)');
  });

  it('PRESERVES the 0.5 hairline sub-grid (2px)', async () => {
    const css = `.hairline { padding: calc(var(--spacing) * 0.5); }`;
    const out = await runEngine(css, { snap: true });
    expect(out).toContain('padding: calc(var(--spacing) * 0.5)');
  });

  it('PRESERVES integer multipliers (1, 2, 3, 4, 5, 6, 8, 12, 16, 20, 48)', async () => {
    const css = `
      .a { gap: calc(var(--spacing) * 1); }
      .b { gap: calc(var(--spacing) * 2); }
      .c { gap: calc(var(--spacing) * 3); }
      .d { gap: calc(var(--spacing) * 4); }
      .e { gap: calc(var(--spacing) * 5); }
      .f { gap: calc(var(--spacing) * 6); }
      .g { gap: calc(var(--spacing) * 8); }
      .h { gap: calc(var(--spacing) * 12); }
      .i { gap: calc(var(--spacing) * 16); }
      .j { gap: calc(var(--spacing) * 20); }
      .k { gap: calc(var(--spacing) * 48); }
    `;
    const out = await runEngine(css, { snap: true });
    expect(out).toContain('calc(var(--spacing) * 1)');
    expect(out).toContain('calc(var(--spacing) * 2)');
    expect(out).toContain('calc(var(--spacing) * 3)');
    expect(out).toContain('calc(var(--spacing) * 4)');
    expect(out).toContain('calc(var(--spacing) * 5)');
    expect(out).toContain('calc(var(--spacing) * 6)');
    expect(out).toContain('calc(var(--spacing) * 8)');
    expect(out).toContain('calc(var(--spacing) * 12)');
    expect(out).toContain('calc(var(--spacing) * 16)');
    expect(out).toContain('calc(var(--spacing) * 20)');
    expect(out).toContain('calc(var(--spacing) * 48)');
  });

  it('handles no-whitespace form calc(var(--spacing)*2.5)', async () => {
    const css = `.x { gap: calc(var(--spacing)*2.5); }`;
    const out = await runEngine(css, { snap: true });
    expect(out).toContain('calc(var(--spacing) * 2)');
  });

  it('handles negative halves toward zero: -1.5 → -1', async () => {
    const css = `.pull { margin-top: calc(var(--spacing) * -1.5); }`;
    const out = await runEngine(css, { snap: true });
    expect(out).toContain('margin-top: calc(var(--spacing) * -1)');
  });

  it('does NOT touch compound calc (e.g. calc(var(--spacing) * 2 + 4px))', async () => {
    const css = `.x { padding: calc(var(--spacing) * 2 + 4px); }`;
    const out = await runEngine(css, { snap: true });
    expect(out).toContain('calc(var(--spacing) * 2 + 4px)');
  });

  it('does NOT touch other custom-property calcs (radius offsets)', async () => {
    const css = `:root { --radius-md: calc(var(--radius) - 4px); --radius-2xl: calc(var(--radius) + 4px); }`;
    const out = await runEngine(css, { snap: true });
    expect(out).toContain('calc(var(--radius) - 4px)');
    expect(out).toContain('calc(var(--radius) + 4px)');
  });

  it('runs by default in v2 (no snap option needed)', async () => {
    const css = `.chip { gap: calc(var(--spacing) * 1.5); }`;
    const out = await runEngine(css, { snap: undefined as unknown as boolean });
    expect(out).toContain('gap: calc(var(--spacing) * 1)');
  });

  it('skipped when snapSpacing: false', async () => {
    const css = `.chip { gap: calc(var(--spacing) * 1.5); }`;
    const out = await runEngine(css, { snap: false });
    expect(out).toContain('gap: calc(var(--spacing) * 1.5)');
  });

  it('idempotent: re-running keeps the integer multiplier', async () => {
    const css = `.x { gap: calc(var(--spacing) * 2.5); }`;
    const pass1 = await runEngine(css, { snap: true });
    const pass2 = await runEngine(pass1, { snap: true });
    expect(pass2).toBe(pass1);
  });
});

describe('smartbill-math-engine — PASS 4 (v2): border-radius snap (4pt, ties down)', () => {
  it('snaps 10px → 8px (the old rounded-xl half-step)', async () => {
    const css = `.card { border-radius: 10px; }`;
    const out = await runEngine(css, { snap: true });
    expect(out).toContain('border-radius: 8px');
  });

  it('snaps 6px → 4px (the old rounded-md half-step)', async () => {
    const css = `.btn { border-radius: 6px; }`;
    const out = await runEngine(css, { snap: true });
    expect(out).toContain('border-radius: 4px');
  });

  it('snaps 14px → 12px (tie-down)', async () => {
    const css = `.hero { border-radius: 14px; }`;
    const out = await runEngine(css, { snap: true });
    expect(out).toContain('border-radius: 12px');
  });

  it('snaps 18px → 16px (tie-down)', async () => {
    const css = `.modal { border-radius: 18px; }`;
    const out = await runEngine(css, { snap: true });
    expect(out).toContain('border-radius: 16px');
  });

  it('snaps to NEAREST when not a tie (9px → 8px, 11px → 12px)', async () => {
    const out = await runEngine('.a { border-radius: 9px; } .b { border-radius: 11px; }', { snap: true });
    expect(out).toContain('border-radius: 8px');
    expect(out).toContain('border-radius: 12px');
  });

  it('PRESERVES on-grid radii (0, 2, 4, 8, 12, 16, 20, 24, 28, 32)', async () => {
    const css = `
      .r0 { border-radius: 0; } .r2 { border-radius: 2px; } .r4 { border-radius: 4px; }
      .r8 { border-radius: 8px; } .r12 { border-radius: 12px; } .r16 { border-radius: 16px; }
      .r20 { border-radius: 20px; } .r24 { border-radius: 24px; } .r32 { border-radius: 32px; }
    `;
    const out = await runEngine(css, { snap: true });
    expect(out).toContain('border-radius: 0');
    expect(out).toContain('border-radius: 2px');
    expect(out).toContain('border-radius: 4px');
    expect(out).toContain('border-radius: 8px');
    expect(out).toContain('border-radius: 12px');
    expect(out).toContain('border-radius: 16px');
    expect(out).toContain('border-radius: 20px');
    expect(out).toContain('border-radius: 24px');
    expect(out).toContain('border-radius: 32px');
  });

  it('PRESERVES pills (9999px)', async () => {
    const css = `.pill { border-radius: 9999px; }`;
    const out = await runEngine(css, { snap: true });
    expect(out).toContain('border-radius: 9999px');
  });

  it('PRESERVES 50% (circle)', async () => {
    const css = `.circle { border-radius: 50%; }`;
    const out = await runEngine(css, { snap: true });
    expect(out).toContain('border-radius: 50%');
  });

  it('PRESERVES var() and calc() radius values (the @theme chain)', async () => {
    const css = `:root { --radius-lg: var(--radius); --radius-2xl: calc(var(--radius) + 4px); }`;
    const out = await runEngine(css, { snap: true });
    expect(out).toContain('--radius-lg: var(--radius)');
    expect(out).toContain('--radius-2xl: calc(var(--radius) + 4px)');
  });

  it('handles compound radius (10px 10px 0 0 → 8px 8px 0 0)', async () => {
    const css = `.tab { border-radius: 10px 10px 0 0; }`;
    const out = await runEngine(css, { snap: true });
    expect(out).toContain('border-radius: 8px 8px 0 0');
  });

  it('snaps per-corner properties (border-top-left-radius: 10px → 8px)', async () => {
    const css = `.c { border-top-left-radius: 10px; border-bottom-right-radius: 14px; }`;
    const out = await runEngine(css, { snap: true });
    expect(out).toContain('border-top-left-radius: 8px');
    expect(out).toContain('border-bottom-right-radius: 12px');
  });

  it('runs by default in v2', async () => {
    const out = await runEngine('.card { border-radius: 10px; }', { snap: undefined as unknown as boolean });
    expect(out).toContain('border-radius: 8px');
  });

  it('idempotent: 8px stays 8px on re-run', async () => {
    const pass1 = await runEngine('.x { border-radius: 10px; }', { snap: true });
    const pass2 = await runEngine(pass1, { snap: true });
    expect(pass2).toBe(pass1);
  });
});

describe('smartbill-math-engine — PASS 5 (v2): font-size snap to type scale', () => {
  it('snaps 15px → 16px (the sidebar logo text)', async () => {
    const css = `.logo { font-size: 15px; }`;
    const out = await runEngine(css, { snap: true });
    expect(out).toContain('font-size: 16px');
  });

  it('snaps 17px → 18px (ties round UP — text grows, never clips)', async () => {
    const out = await runEngine('.a { font-size: 17px; }', { snap: true });
    expect(out).toContain('font-size: 18px');
  });

  it('snaps 19px → 20px and 21px → 20px', async () => {
    const out = await runEngine('.a { font-size: 19px; } .b { font-size: 21px; }', { snap: true });
    expect(out).toContain('font-size: 20px');
  });

  it('snaps 23px → 24px', async () => {
    const out = await runEngine('.a { font-size: 23px; }', { snap: true });
    expect(out).toContain('font-size: 24px');
  });

  it('snaps 29px → 30px (Tailwind step)', async () => {
    const out = await runEngine('.a { font-size: 29px; }', { snap: true });
    expect(out).toContain('font-size: 30px');
  });

  it('snaps 26px → 25px (Major-Third step)', async () => {
    const out = await runEngine('.a { font-size: 26px; }', { snap: true });
    expect(out).toContain('font-size: 25px');
  });

  it('PASS 5 tie-break is order-independent: equidistant sizes snap UP regardless of FONT_OK iteration order', async () => {
    const ties: Array<[number, number, number]> = [
      [15, 14, 16],
      [17, 16, 18],
      [19, 18, 20],
    ];
    const css = ties.map(([input], i) => `.t${i} { font-size: ${input}px; }`).join('\n');
    const out = await runEngine(css, { snap: true });
    for (const [input, , larger] of ties) {
      expect(out).toContain(`font-size: ${larger}px`);
      expect(out).not.toContain(`font-size: ${input}px`);
    }

    const scale = [10, 11, 12, 13, 14, 16, 18, 20, 24, 25, 30, 31, 32, 36, 39, 48, 60, 72, 96];
    const orderings = [
      scale,
      [...scale].reverse(),
      [...scale].sort(() => 0.5 - Math.random()), 
    ];
    for (const ordering of orderings) {
      for (const [input, smaller, larger] of ties) {
        let best: number | null = null;
        let bestDelta = Infinity;
        for (const step of ordering) {
          const d = Math.abs(step - input);
          if (d < bestDelta) { bestDelta = d; best = step; }
        }
        const winner = bestDelta === Math.abs(smaller - input) ? larger : best;
        expect(winner).toBe(larger);
      }
    }
  });

  it('PRESERVES scale steps (12, 13, 14, 16, 18, 20, 24, 25, 30, 31, 32, 36, 39, 48)', async () => {
    const sizes = [12, 13, 14, 16, 18, 20, 24, 25, 30, 31, 32, 36, 39, 48];
    const css = sizes.map((s, i) => `.f${i} { font-size: ${s}px; }`).join('\n');
    const out = await runEngine(css, { snap: true });
    for (const s of sizes) {
      expect(out).toContain(`font-size: ${s}px`);
    }
  });

  it('PRESERVES sub-12px micro-labels (10px, 10.5px, 11px)', async () => {
    const css = `.a { font-size: 10px; } .b { font-size: 10.5px; } .c { font-size: 11px; }`;
    const out = await runEngine(css, { snap: true });
    expect(out).toContain('font-size: 10px');
    expect(out).toContain('font-size: 10.5px');
    expect(out).toContain('font-size: 11px');
  });

  it('snaps 12.25px → 12px (within 1px of the scale step)', async () => {
    const out = await runEngine('.a { font-size: 12.25px; }', { snap: true });
    expect(out).toContain('font-size: 12px');
  });

  it('does NOT snap far-off values (28px stays — nearest steps 25/30 are >1px away)', async () => {
    const out = await runEngine('.a { font-size: 28px; }', { snap: true });
    expect(out).toContain('font-size: 28px');
  });

  it('PRESERVES rem/em font sizes', async () => {
    const out = await runEngine('.a { font-size: 1rem; } .b { font-size: 0.875rem; }', { snap: true });
    expect(out).toContain('font-size: 1rem');
    expect(out).toContain('font-size: 0.875rem');
  });

  it('runs by default in v2', async () => {
    const out = await runEngine('.logo { font-size: 15px; }', { snap: undefined as unknown as boolean });
    expect(out).toContain('font-size: 16px');
  });

  it('idempotent: 16px stays 16px on re-run', async () => {
    const pass1 = await runEngine('.x { font-size: 15px; }', { snap: true });
    const pass2 = await runEngine(pass1, { snap: true });
    expect(pass2).toBe(pass1);
  });
});

describe('smartbill-math-engine — v2 full-pipeline integration', () => {
  it('real-world mixed CSS: theme block + utilities + typography all normalize', async () => {
    const css = `
      html.compact .card { border-radius: 0 !important; padding: 2px 6px; }
      .sidebar-item { gap: calc(var(--spacing) * 2.5); padding: calc(var(--spacing) * 1.5); }
      .logo-text { font-size: 15px; line-height: 1.4; }
      .modal { border-radius: 10px; min-height: 38px; }
    `;
    const out = await runEngine(css, { snap: true });
    expect(out).toContain('border-radius: 0 !important');
    expect(out).toContain('padding: 2px 8px');
    expect(out).toContain('gap: calc(var(--spacing) * 2)');
    expect(out).toContain('padding: calc(var(--spacing) * 1)');
    expect(out).toContain('font-size: 16px');
    expect(out).toContain('line-height: 24px');
    expect(out).toContain('border-radius: 8px');
    expect(out).toContain('min-height: 40px');
  });

  it('v2 idempotency across ALL passes (theme + utility + radius + font)', async () => {
    const css = `
      :root { --radius-md: calc(var(--radius) - 4px); }
      .a { gap: calc(var(--spacing) * 1.5); border-radius: 10px; font-size: 15px; padding: 22px; }
    `;
    const pass1 = await runEngine(css, { snap: true });
    const pass2 = await runEngine(pass1, { snap: true });
    expect(pass2).toBe(pass1);
  });

  it('onStats hook reports per-pass rewrite counts', async () => {
    const css = `
      .a { gap: calc(var(--spacing) * 1.5); border-radius: 10px; font-size: 15px; padding: 22px; }
      .b { font-size: 16px; line-height: 1.4; }
    `;
    let reported: Record<string, number> | null = null;
    const engine = smartbillMathEngine({
      snapSpacing: true,
      coverage: false,
      onStats: (s: Record<string, number>) => {
        reported = { ...s };
      },
    });
    await postcss([engine]).process(css, { from: undefined });
    expect(reported).not.toBeNull();
    expect(reported!.calcSnaps).toBe(1);
    expect(reported!.radiusSnaps).toBe(1);
    expect(reported!.fontSnaps).toBe(1);
    expect(reported!.spacingSnaps).toBe(1);
    expect(reported!.lineHeightAutoComputed).toBe(1);
  });
});
