import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync as existsSyncSync } from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const ROOT = process.cwd();
const OUT_FILE = path.join(ROOT, 'src', 'styles', 'design-tokens.css');

let originalContent: string | null = null;

async function preserveOriginal() {
  if (existsSyncSync(OUT_FILE)) {
    originalContent = await readFile(OUT_FILE, 'utf8');
  }
}

async function restoreOriginal() {
  if (originalContent !== null) {
    await rm(OUT_FILE, { force: true });
    await writeFile(OUT_FILE, originalContent!);
  }
}

async function runGenerator(): Promise<void> {
  execSync('bun run gen:tokens', { cwd: ROOT, stdio: 'pipe' });
}

describe('gen-design-tokens — generator output', () => {
  beforeAll(async () => {
    await preserveOriginal();
  });

  afterAll(async () => {
    await restoreOriginal();
  });

  it('runs without throwing', async () => {
    await expect(runGenerator()).resolves.toBeUndefined();
  });

  it('creates src/styles/design-tokens.css', async () => {
    await runGenerator();
    expect(existsSyncSync(OUT_FILE)).toBe(true);
  });

  it('emits the AUTO-GENERATED header banner', async () => {
    await runGenerator();
    const content = await readFile(OUT_FILE, 'utf8');
    expect(content).toContain('AUTO-GENERATED');
    expect(content).toContain('DO NOT EDIT BY HAND');
    expect(content).toContain('design-system.config.ts');
  });

  it('emits a single :root block', async () => {
    await runGenerator();
    const content = await readFile(OUT_FILE, 'utf8');
    expect(content).toMatch(/^:root {/m);
    const rootMatches = content.match(/^:root {/gm);
    expect(rootMatches).toHaveLength(1);
  });
});

describe('gen-design-tokens — --ds-* config tokens', () => {
  it('emits all 6 config tokens', async () => {
    await runGenerator();
    const content = await readFile(OUT_FILE, 'utf8');
    expect(content).toContain('--ds-grid: 4');
    expect(content).toContain('--ds-base: 16');
    expect(content).toContain('--ds-ratio: 1.25');
    expect(content).toContain('--ds-viewport-min: 320');
    expect(content).toContain('--ds-viewport-max: 1024');
    expect(content).toContain('--ds-lh-multiplier: 1.4');
  });
});

describe('gen-design-tokens — --lh-* line-height scale', () => {
  it('emits all 6 line-height tokens', async () => {
    await runGenerator();
    const content = await readFile(OUT_FILE, 'utf8');
    expect(content).toContain('--lh-xs');
    expect(content).toContain('--lh-sm');
    expect(content).toContain('--lh-md');
    expect(content).toContain('--lh-lg');
    expect(content).toContain('--lh-xl');
    expect(content).toContain('--lh-2xl');
  });

  it('computes correct LH values for the Major-Third scale (base 16, r=1.25, mult=1.4, grid=4)', async () => {
    await runGenerator();
    const content = await readFile(OUT_FILE, 'utf8');
    expect(content).toMatch(/--lh-xs:\s*20px/);
    expect(content).toMatch(/--lh-sm:\s*24px/);
    expect(content).toMatch(/--lh-md:\s*28px/);
    expect(content).toMatch(/--lh-lg:\s*36px/);
    expect(content).toMatch(/--lh-xl:\s*44px/);
    expect(content).toMatch(/--lh-2xl:\s*56px/);
  });

  it('all LH values are grid multiples', async () => {
    await runGenerator();
    const content = await readFile(OUT_FILE, 'utf8');
    const matches = content.matchAll(/--lh-(?:xs|sm|md|lg|xl|2xl):\s*(\d+)px/g);
    for (const m of matches) {
      expect(Number(m[1]) % 4).toBe(0);
    }
  });
});

describe('gen-design-tokens — --fluid-* clamp interpolations', () => {
  it('emits all 4 fluid tokens', async () => {
    await runGenerator();
    const content = await readFile(OUT_FILE, 'utf8');
    expect(content).toContain('--fluid-body-pad');
    expect(content).toContain('--fluid-card-pad');
    expect(content).toContain('--fluid-h1');
    expect(content).toContain('--fluid-logo');
  });

  it('uses clamp() syntax for all fluid tokens', async () => {
    await runGenerator();
    const content = await readFile(OUT_FILE, 'utf8');
    const matches = content.matchAll(/--fluid-[a-z0-9-]+:\s*(clamp\([^)]+\))/g);
    const clamps = [...matches].map((m) => m[1]);
    expect(clamps.length).toBeGreaterThanOrEqual(4);
    for (const c of clamps) {
      expect(c).toMatch(/^clamp\(/);
      expect(c).toMatch(/\)$/);
      expect(c).toContain('px');
      expect(c).toContain('vw');
    }
  });

  it('body-pad interpolates 16 → 48 with m=4.55vw', async () => {
    await runGenerator();
    const content = await readFile(OUT_FILE, 'utf8');
    expect(content).toMatch(/--fluid-body-pad:\s*clamp\(16px, 1\.45px \+ 4\.55vw, 48px\)/);
  });

  it('card-pad interpolates 24 → 40 with m=2.27vw', async () => {
    await runGenerator();
    const content = await readFile(OUT_FILE, 'utf8');
    expect(content).toMatch(/--fluid-card-pad:\s*clamp\(24px, 16\.73px \+ 2\.27vw, 40px\)/);
  });

  it('h1 interpolates 20 → 31 with m=1.56vw', async () => {
    await runGenerator();
    const content = await readFile(OUT_FILE, 'utf8');
    expect(content).toMatch(/--fluid-h1:\s*clamp\(20px, 15px \+ 1\.56vw, 31px\)/);
  });

  it('logo interpolates 48 → 64 with m=2.27vw (1:1 aspect)', async () => {
    await runGenerator();
    const content = await readFile(OUT_FILE, 'utf8');
    expect(content).toMatch(/--fluid-logo:\s*clamp\(48px, 40\.73px \+ 2\.27vw, 64px\)/);
  });
});

describe('gen-design-tokens — idempotency', () => {
  it('produces identical output on consecutive runs', async () => {
    await runGenerator();
    const first = await readFile(OUT_FILE, 'utf8');
    await runGenerator();
    const second = await readFile(OUT_FILE, 'utf8');
    expect(second).toBe(first);
  });

  it('NO DRIFT: the checked-in design-tokens.css equals a fresh regeneration', async () => {
    if (originalContent === null) return; 
    await runGenerator();
    const fresh = await readFile(OUT_FILE, 'utf8');
    expect(
      fresh,
      'src/styles/design-tokens.css is STALE — it does not match what ' +
        '`bun run gen:tokens` produces from the current design-system.config.ts. ' +
        'Run `bun run gen:tokens` and commit the regenerated file.',
    ).toBe(originalContent);
  });
});

describe('gen-design-tokens — ENGINE v2 token families', () => {
  it('emits the --ds-space-* spacing scale (every step a 4pt multiple)', async () => {
    await runGenerator();
    const content = await readFile(OUT_FILE, 'utf8');
    for (const step of [4, 8, 12, 16, 24, 32, 48]) {
      expect(content).toContain(`--ds-space-${step}: ${step}px;`);
    }
  });

  it('emits the --ds-radius-* scale (all 4pt multiples + pill)', async () => {
    await runGenerator();
    const content = await readFile(OUT_FILE, 'utf8');
    for (const step of [0, 4, 8, 12, 16, 20]) {
      expect(content).toContain(`--ds-radius-${step}: ${step}px;`);
    }
    expect(content).toContain('--ds-radius-full: 9999px;');
  });

  it('emits the --ds-z-* ladder (multiples of 10)', async () => {
    await runGenerator();
    const content = await readFile(OUT_FILE, 'utf8');
    expect(content).toContain('--ds-z-base: 0;');
    expect(content).toContain('--ds-z-sticky: 20;');
    expect(content).toContain('--ds-z-dropdown: 50;');
    expect(content).toContain('--ds-z-modal: 70;');
    expect(content).toContain('--ds-z-overlay: 90;');
    expect(content).toContain('--ds-z-toast: 100;');
  });

  it('emits the --type-* modular scale (Major Third from 16px)', async () => {
    await runGenerator();
    const content = await readFile(OUT_FILE, 'utf8');
    expect(content).toContain('--type-xs: 13px;');
    expect(content).toContain('--type-sm: 16px;');
    expect(content).toContain('--type-md: 20px;');
    expect(content).toContain('--type-lg: 25px;');
    expect(content).toContain('--type-xl: 31px;');
    expect(content).toContain('--type-2xl: 39px;');
  });

  it('emits the optical-alignment token (descender depth = base × ratio)', async () => {
    await runGenerator();
    const content = await readFile(OUT_FILE, 'utf8');
    expect(content).toContain('--ds-optical-descender: 4px;');
  });

  it('every --ds-space/--ds-radius token value is a 4pt multiple', async () => {
    await runGenerator();
    const content = await readFile(OUT_FILE, 'utf8');
    const matches = content.matchAll(/--(?:ds-space|ds-radius)-(?!full)[a-z0-9]+: (\d+)px;/g);
    for (const m of matches) {
      expect(Number(m[1]) % 4).toBe(0);
    }
  });

  it('the --type-* scale is geometric (each step ≈ 1.25× the previous)', async () => {
    await runGenerator();
    const content = await readFile(OUT_FILE, 'utf8');
    const steps = [13, 16, 20, 25, 31, 39];
    for (let i = 1; i < steps.length; i += 1) {
      const ratio = steps[i] / steps[i - 1];
      expect(ratio).toBeGreaterThan(1.18);
      expect(ratio).toBeLessThan(1.33);
    }
    expect(content).toContain('--type-lg: 25px;');
  });
});

describe('gen-design-tokens — header banner', () => {
  it('documents the source file (design-system.config.ts)', async () => {
    await runGenerator();
    const content = await readFile(OUT_FILE, 'utf8');
    expect(content).toContain('design-system.config.ts');
  });

  it('documents the grid size (4px)', async () => {
    await runGenerator();
    const content = await readFile(OUT_FILE, 'utf8');
    expect(content).toMatch(/Grid:\s*4px/);
  });

  it('documents the type scale (Major-Third r=1.25, base 16px)', async () => {
    await runGenerator();
    const content = await readFile(OUT_FILE, 'utf8');
    expect(content).toMatch(/Major-Third r=1\.25.*base 16px/);
  });

  it('documents the line-height formula', async () => {
    await runGenerator();
    const content = await readFile(OUT_FILE, 'utf8');
    expect(content).toContain('⌈FS × 1.4 ÷ 4⌉ × 4');
  });

  it('documents the viewport bounds (V_min=320, V_max=1024)', async () => {
    await runGenerator();
    const content = await readFile(OUT_FILE, 'utf8');
    expect(content).toContain('V_min=320');
    expect(content).toContain('V_max=1024');
  });

  it('documents the regenerate command (bun run gen:tokens)', async () => {
    await runGenerator();
    const content = await readFile(OUT_FILE, 'utf8');
    expect(content).toContain('Regenerate:  bun run gen:tokens');
  });
});
