import { describe, it, expect } from 'vitest';
import { execSync } from 'node:child_process';

const ROOT = process.cwd();

interface AuditResult {
  stdout: string;
  stderr: string;
  exitCode: number;
}

function runAudit(args: string[] = []): AuditResult {
  try {
    const stdout = execSync(`bun run audit:math ${args.join(' ')}`.trim(), {
      cwd: ROOT,
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    return { stdout, stderr: '', exitCode: 0 };
  } catch (e: any) {
    return {
      stdout: e.stdout?.toString() ?? '',
      stderr: e.stderr?.toString() ?? '',
      exitCode: e.status ?? 1,
    };
  }
}

describe('audit-math-coverage — CLI shape', () => {
  it('exits 0 when run with no args (v2 default: all 5 passes)', () => {
    const r = runAudit();
    expect(r.exitCode).toBe(0);
  });

  it('exits 0 with --no-snap flag (v1 mode — LH pass only)', () => {
    const r = runAudit(['--no-snap']);
    expect(r.exitCode).toBe(0);
  });

  it('exits 0 with --log flag', () => {
    const r = runAudit(['--log']);
    expect(r.exitCode).toBe(0);
  });

  it('exits 0 with both --no-snap and --log', () => {
    const r = runAudit(['--no-snap', '--log']);
    expect(r.exitCode).toBe(0);
  });
});

describe('audit-math-coverage — output structure', () => {
  it('prints the v4.3 title banner', () => {
    const r = runAudit();
    expect(r.stdout).toContain('SmartBILL');
    expect(r.stdout).toContain('Auto-Math Engine v4.3 Coverage Audit');
  });

  it('prints the mode line (v4.3 snap passes incl. rem + layout primitives + skin check)', () => {
    const r = runAudit();
    expect(r.stdout).toContain('Mode:');
    expect(r.stdout).toContain('LH + spacing (px + rem) + calc + radius + font + layout primitives + retro skin integrity');
  });

  it('reports that the REAL engine is imported (zero drift)', () => {
    const r = runAudit();
    expect(r.stdout).toContain('Engine:');
    expect(r.stdout).toContain('postcss-math-engine.mjs');
    expect(r.stdout).toContain('imported');
  });

  it('lists the CSS files in the pipeline', () => {
    const r = runAudit();
    expect(r.stdout).toContain('app/globals.css');
    expect(r.stdout).toContain('styles/design-tokens.css');
  });

  it('prints the COVERAGE SUMMARY banner', () => {
    const r = runAudit();
    expect(r.stdout).toContain('COVERAGE SUMMARY');
  });

  it('prints per-file stats with the v2 per-pass columns', () => {
    const r = runAudit();
    expect(r.stdout).toMatch(/app\/globals\.css\s+\d+\s+\d+\s+\d+\s+\d+\s+\d+\s+\d+\s+\d+\s+\d+/);
    expect(r.stdout).toMatch(/styles\/design-tokens\.css\s+\d+\s+\d+\s+\d+\s+\d+\s+\d+\s+\d+\s+\d+\s+\d+/);
  });

  it('prints the TOTAL line', () => {
    const r = runAudit();
    expect(r.stdout).toMatch(/TOTAL\s+\d+\s+\d+/);
  });

  it('prints the VERDICT line asserting ENTIRE CSS surface coverage', () => {
    const r = runAudit();
    expect(r.stdout).toContain('VERDICT:');
    expect(r.stdout).toContain('ENTIRE CSS surface');
    expect(r.stdout).toMatch(/\d+ declarations across \d+ source files/);
  });

  it('prints the NOTE about Tailwind v4 fractional-utility rewrites at runtime', () => {
    const r = runAudit();
    expect(r.stdout).toContain('NOTE:');
    expect(r.stdout).toContain('Tailwind v4');
    expect(r.stdout).toContain('calc-pass');
    expect(r.stdout).toContain('gap-1.5');
  });
});

describe('audit-math-coverage — mode behavior', () => {
  it('default mode runs the v2 snap passes + v4 layout primitives', () => {
    const r = runAudit();
    expect(r.stdout).toContain('v4.3 snap passes: LH + spacing (px + rem) + calc + radius + font + layout primitives + retro skin integrity');
  });

  it('--no-snap falls back to v1 mode (LH pass only)', () => {
    const r = runAudit(['--no-snap']);
    expect(r.stdout).toContain('v1 (line-height pass only)');
  });

  it('--log flag streams individual rewrite decisions without breaking', () => {
    const r = runAudit(['--log']);
    expect(r.exitCode).toBe(0);
  });
});

describe('audit-math-coverage — content correctness', () => {
  it('globals.css has more than 100 rules (real-world CSS surface)', () => {
    const r = runAudit();
    const match = r.stdout.match(/app\/globals\.css\s+(\d+)\s+\d+/);
    expect(match).not.toBeNull();
    expect(Number(match![1])).toBeGreaterThan(100);
  });

  it('globals.css has more than 1000 declarations', () => {
    const r = runAudit();
    const match = r.stdout.match(/app\/globals\.css\s+\d+\s+(\d+)\s+\d+/);
    expect(match).not.toBeNull();
    expect(Number(match![1])).toBeGreaterThan(1000);
  });

  it('design-tokens.css has at least 1 rule (the :root block)', () => {
    const r = runAudit();
    const match = r.stdout.match(/styles\/design-tokens\.css\s+(\d+)\s+\d+/);
    expect(match).not.toBeNull();
    expect(Number(match![1])).toBeGreaterThanOrEqual(1);
  });

  it('TOTAL rules count is the sum of per-file rule counts', () => {
    const r = runAudit();
    const globalsMatch = r.stdout.match(/app\/globals\.css\s+(\d+)\s+\d+/);
    const tokensMatch = r.stdout.match(/styles\/design-tokens\.css\s+(\d+)\s+\d+/);
    const totalMatch = r.stdout.match(/TOTAL\s+(\d+)\s+\d+/);
    expect(globalsMatch).not.toBeNull();
    expect(tokensMatch).not.toBeNull();
    expect(totalMatch).not.toBeNull();
    const sum = Number(globalsMatch![1]) + Number(tokensMatch![1]);
    expect(Number(totalMatch![1])).toBe(sum);
  });

  it('TOTAL declarations count is the sum of per-file decl counts', () => {
    const r = runAudit();
    const globalsMatch = r.stdout.match(/app\/globals\.css\s+\d+\s+(\d+)\s+\d+/);
    const tokensMatch = r.stdout.match(/styles\/design-tokens\.css\s+\d+\s+(\d+)\s+\d+/);
    const totalMatch = r.stdout.match(/TOTAL\s+\d+\s+(\d+)\s+\d+/);
    expect(globalsMatch).not.toBeNull();
    expect(tokensMatch).not.toBeNull();
    expect(totalMatch).not.toBeNull();
    const sum = Number(globalsMatch![1]) + Number(tokensMatch![1]);
    expect(Number(totalMatch![1])).toBe(sum);
  });

  it('the math-perfect source shows 0 build-time rewrites (guards regressions)', () => {
    const r = runAudit();
    const match = r.stdout.match(/app\/globals\.css\s+\d+\s+\d+\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)/);
    expect(match).not.toBeNull();
    expect(Number(match![1])).toBe(0); 
  });
});

describe('audit-math-coverage — §Layout Primitives pass (v3)', () => {
  it('prints the LAYOUT PRIMITIVES banner naming the runtime engine', () => {
    const r = runAudit();
    expect(r.stdout).toContain('LAYOUT PRIMITIVES (Math Engine v4.3 — runtime half)');
  });

  it('verifies every on-grid token (field widths, gap, button heights)', () => {
    const r = runAudit();
    for (const token of [
      'token --field-w-sm: 128px',
      'token --field-w-md: 152px',
      'token --field-w-lg: 184px',
      'token --gap-row: 8px',
      'token --btn-h-sm: 32px',
      'token --btn-h-md: 36px',
      'token --btn-h-lg: 40px',
    ]) {
      expect(r.stdout).toContain(`✓ ${token}`);
    }
  });

  it('verifies the Sibling Box Equality grid math for both row primitives', () => {
    const r = runAudit();
    expect(r.stdout).toContain('✓ .eq-row grid math');
    expect(r.stdout).toContain('✓ .eq-row-fill grid math');
    expect(r.stdout).toContain('inline-grid + column 1fr + stretch + var(--gap-row)');
    expect(r.stdout).toContain('grid + column 1fr + stretch + var(--gap-row)');
  });

  it('verifies the dropdown width floor', () => {
    const r = runAudit();
    expect(r.stdout).toContain('✓ dropdown width floor (--field-w-md)');
  });

  it('verifies the v4.2 Form Label Line Lock with all 6 selector shapes', () => {
    const r = runAudit();
    expect(r.stdout).toContain('✓ Form Label Line Lock (v4.2)');
    expect(r.stdout).toContain('locked 24px line, 6 selectors');
  });

  it('verifies label icon pinning and the legacy-rule deletion guard', () => {
    const r = runAudit();
    expect(r.stdout).toContain('✓ label icon pinning (flex-shrink: 0)');
    expect(r.stdout).toContain('✓ legacy label+control margin-top deleted');
  });

  it('verifies the app-wide .eq-row rollout across panel files', () => {
    const r = runAudit();
    expect(r.stdout).toMatch(/✓ app-wide \.eq-row rollout\s+\d+\/\d+ panel files adopt \.eq-row/);
  });

  it('enforces the Badge No-Wrap Law (v23) — every badge surface rule is pinned to one line', () => {
    const r = runAudit();
    expect(r.stdout).toMatch(/✓ Badge No-Wrap Law \(v23\)\s+\d+ badge surface rules pinned to one line/);
  });

  it('enforces the Win98 skin bevel integrity (§26e–§26j, v4) — all families present + scoped', () => {
    const r = runAudit();
    expect(r.stdout).toMatch(/✓ Win98 skin bevels \(§26e–§26j\)\s+11\/11 bevel families present \+ scoped/);
  });

  it('prints the LAYOUT PRIMITIVES VERDICT with all checks passing', () => {
    const r = runAudit();
    expect(r.stdout).toMatch(/LAYOUT PRIMITIVES VERDICT: 18\/18 present — engine intact ✓/);
  });

  it('verifies the v4.3 rem-literal parity primitive (all spacing rems on the 0.25rem grid)', () => {
    const r = runAudit();
    expect(r.stdout).toContain('✓ rem-literal parity (v4.3)');
    expect(r.stdout).toContain('all spacing rems on the 0.25rem grid');
  });

  it('verifies the v4.3 tselect trigger padding parity (the 12/12 symmetry fix)', () => {
    const r = runAudit();
    expect(r.stdout).toContain('✓ tselect trigger padding parity (12/12)');
    expect(r.stdout).toContain('padding-right 0.75rem = on-grid, symmetric with 12px left');
  });

  it('no primitive check reports ✗ (a missing primitive fails loudly)', () => {
    const r = runAudit();
    const failedLines = r.stdout
      .split('\n')
      .filter((l) => l.trim().startsWith('✗'));
    expect(failedLines).toEqual([]);
  });
});
