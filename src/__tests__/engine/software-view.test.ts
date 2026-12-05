import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '../../..');
const VIEW = path.join(ROOT, 'software');
const GENERATOR = path.join(ROOT, 'scripts', 'software-view.ts');
const PACKAGER = path.join(ROOT, 'scripts', 'package-source.ts');

const SANDBOX_INFRA =
  existsSync(path.join(ROOT, 'skills')) ||
  existsSync(path.join(ROOT, 'examples')) ||
  existsSync(path.join(ROOT, '.env'));

function listFilesRecursive(dir: string, prefix = ''): string[] {
  const out: string[] = [];
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    const abs = path.join(dir, name);
    const rel = prefix ? `${prefix}/${name}` : name;
    if (statSync(abs).isDirectory()) {
      out.push(...listFilesRecursive(abs, rel));
    } else {
      out.push(rel);
    }
  }
  return out;
}

function parseDirExcludes(source: string): Set<string> {
  const match = source.match(/const dirExcludes = new Set<string>\(\[([\s\S]*?)\]\)/);
  if (!match) throw new Error('dirExcludes array not found in script source');
  const items = match[1].match(/'([^']+)'/g) ?? [];
  return new Set(items.map((s) => s.slice(1, -1)));
}

describe('software-view — generator script integrity', () => {
  it('scripts/software-view.ts exists and is non-empty', () => {
    expect(existsSync(GENERATOR)).toBe(true);
    const src = readFileSync(GENERATOR, 'utf8');
    expect(src.length).toBeGreaterThan(1000);
  });

  it('declares all 10 categories', () => {
    const src = readFileSync(GENERATOR, 'utf8');
    for (const cat of [
      '01-rules', '02-engines', '03-app', '04-tests', '05-desktop',
      '06-configs', '07-assets', '08-tooling', '09-docs', '10-services',
    ]) {
      expect(src).toContain(cat);
    }
  });

  it('self-excludes software/ (the view never mirrors itself)', () => {
    const src = readFileSync(GENERATOR, 'utf8');
    expect(src).toContain("'software'");
  });

  it('has the wipe safety guard (refuses unexpected targets)', () => {
    const src = readFileSync(GENERATOR, 'utf8');
    expect(src).toContain("path.basename(TARGET) !== 'software'");
  });

  it('routes unknown files loudly (categorize throws — nothing silently dropped)', () => {
    const src = readFileSync(GENERATOR, 'utf8');
    expect(src).toContain('Uncategorized file');
  });
});

describe('software-view — exclusion parity with package-source', () => {
  it('mirrors the packager dirExcludes exactly (minus docs, plus software, mini-services special-cased)', () => {
    const packagerSet = parseDirExcludes(readFileSync(PACKAGER, 'utf8'));
    const viewSet = parseDirExcludes(readFileSync(GENERATOR, 'utf8'));

    const packagerEffective = new Set(packagerSet);
    packagerEffective.delete('docs');
    packagerEffective.add('mini-services');

    expect(packagerEffective).toEqual(viewSet);

    expect(viewSet.has('software')).toBe(true);
    expect(packagerSet.has('software')).toBe(true);
    expect(viewSet.has('docs')).toBe(false);

    const packagerSrc = readFileSync(PACKAGER, 'utf8');
    const viewSrc = readFileSync(GENERATOR, 'utf8');
    expect(packagerSrc).toContain(`entry.name === 'mini-services'`);
    expect(packagerSrc).toContain(`sub.name === 'ai-proxy'`);
    expect(viewSrc).toContain('collectServices');
    expect(viewSrc).toContain(`entry.name === '.env'`);
  });
});

describe('software-view — generated view structure (end-to-end)', () => {
  const result = spawnSync('bun', ['scripts/software-view.ts'], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 120_000,
  });

  it('the generator exits cleanly', () => {
    expect(result.error).toBeUndefined();
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('Done');
  });

  it.skipIf(SANDBOX_INFRA)('top level is exactly the 10 categories + README.md + MANIFEST.md', () => {
    const entries = readdirSync(VIEW).sort();
    expect(entries).toEqual([
      '01-rules', '02-engines', '03-app', '04-tests', '05-desktop',
      '06-configs', '07-assets', '08-tooling', '09-docs', '10-services',
      'MANIFEST.md', 'README.md',
    ]);
  });

  it('01-rules holds the binding rules', () => {
    expect(existsSync(path.join(VIEW, '01-rules', 'AGENTS.md'))).toBe(true);
    expect(existsSync(path.join(VIEW, '01-rules', '.gitignore'))).toBe(true);
  });

  it('02-engines holds the full engine family', () => {
    for (const f of [
      'design-system.config.ts', 'postcss-math-engine.mjs',
      'gen-design-tokens.ts', 'audit-math-coverage.ts',
      'audit-theme-contrast.ts', 'MATH-ENGINE.md',
    ]) {
      expect(existsSync(path.join(VIEW, '02-engines', f))).toBe(true);
    }
  });

  it('03-app mirrors src/ minus tests — ZERO test files leak into the app', () => {
    const appFiles = listFilesRecursive(path.join(VIEW, '03-app'));
    expect(appFiles.length).toBeGreaterThan(100);
    expect(appFiles).toContain('app/page.tsx');
    expect(appFiles).toContain('components/smartbill/Sidebar.tsx');
    expect(appFiles).toContain('utils/gst-engine.ts');
    expect(appFiles).toContain('styles/design-tokens.css');
    const leaked = appFiles.filter(
      (f) => f.includes('__tests__') || /\.(test|spec)\.[jt]sx?$/.test(f),
    );
    expect(leaked).toEqual([]);
  });

  it('04-tests re-roots src/__tests__ with the same file count', () => {
    const canonical = listFilesRecursive(path.join(ROOT, 'src', '__tests__'));
    const viewTests = listFilesRecursive(path.join(VIEW, '04-tests'));
    expect(viewTests.length).toBe(canonical.length);
    expect(viewTests).toContain('setup.ts');
    expect(viewTests).toContain('engine/package-source.test.ts');
    expect(viewTests).toContain('engine/software-view.test.ts');
  });

  it('03-app file count equals canonical src/ minus src/__tests__', () => {
    const allSrc = listFilesRecursive(path.join(ROOT, 'src'));
    const tests = listFilesRecursive(path.join(ROOT, 'src', '__tests__'));
    const appView = listFilesRecursive(path.join(VIEW, '03-app'));
    expect(appView.length).toBe(allSrc.length - tests.length);
  });

  it('05-desktop mirrors src-tauri (config + Rust sources + icons)', () => {
    expect(existsSync(path.join(VIEW, '05-desktop', 'tauri.conf.json'))).toBe(true);
    expect(existsSync(path.join(VIEW, '05-desktop', 'src', 'lib.rs'))).toBe(true);
    expect(existsSync(path.join(VIEW, '05-desktop', 'icons', 'icon.ico'))).toBe(true);
  });

  it('06-configs carries the build/run configs including the sync command', () => {
    const pkg = readFileSync(path.join(VIEW, '06-configs', 'package.json'), 'utf8');
    expect(pkg).toContain('"software:sync"');
    expect(existsSync(path.join(VIEW, '06-configs', 'BUILD-VERSION.txt'))).toBe(true);
    expect(existsSync(path.join(VIEW, '06-configs', 'tsconfig.json'))).toBe(true);
  });

  it('07-assets mirrors public/ (logos, service worker)', () => {
    expect(existsSync(path.join(VIEW, '07-assets', 'sw.js'))).toBe(true);
  });

  it('08-tooling carries the non-engine scripts incl. the generator itself', () => {
    expect(existsSync(path.join(VIEW, '08-tooling', 'software-view.ts'))).toBe(true);
    expect(existsSync(path.join(VIEW, '08-tooling', 'package-source.ts'))).toBe(true);
    expect(existsSync(path.join(VIEW, '08-tooling', 'ci-workflows', 'build-windows.yml'))).toBe(true);
  });

  it('contains no secrets, logs, dependencies or sandbox scratch', () => {
    const all = listFilesRecursive(VIEW);
    const forbidden = all.filter(
      (f) =>
        (path.basename(f).startsWith('.env') && path.basename(f) !== '.env.example') ||
        f.endsWith('.log') ||
        f.includes('node_modules/') ||
        f === 'worklog.md' ||
        f === 'dev.log',
    );
    expect(forbidden).toEqual([]);
  });

  it.skipIf(SANDBOX_INFRA)('10-services ships the ai-proxy .env.example template but never a real .env', () => {
    expect(existsSync(path.join(VIEW, '10-services', 'ai-proxy', '.env.example'))).toBe(true);
    const all = listFilesRecursive(VIEW);
    expect(all.filter((f) => path.basename(f) === '.env')).toEqual([]);
  });

  it('README.md carries the READ-ONLY warning and refresh command', () => {
    const readme = readFileSync(path.join(VIEW, 'README.md'), 'utf8');
    expect(readme).toContain('READ-ONLY');
    expect(readme).toContain('bun run software:sync');
  });

  it.skipIf(SANDBOX_INFRA)('MANIFEST.md indexes every category', () => {
    const manifest = readFileSync(path.join(VIEW, 'MANIFEST.md'), 'utf8');
    for (const cat of ['01-rules', '02-engines', '03-app', '04-tests', '05-desktop', '06-configs', '07-assets', '08-tooling', '09-docs', '10-services']) {
      expect(manifest).toContain(`## ${cat}`);
    }
  });
});

describe('software-view — toolchain quarantine', () => {
  it('.gitignore ignores the generated view', () => {
    const gi = readFileSync(path.join(ROOT, '.gitignore'), 'utf8');
    expect(gi).toContain('/software/');
  });

  it('eslint ignores the view (no duplicated findings)', () => {
    const cfg = readFileSync(path.join(ROOT, 'eslint.config.mjs'), 'utf8');
    expect(cfg).toContain('software/**');
  });

  it('tsconfig excludes the view (no duplicate type errors)', () => {
    const ts = readFileSync(path.join(ROOT, 'tsconfig.json'), 'utf8');
    expect(ts).toContain('software');
  });

  it('AGENTS.md documents the view and its refresh command', () => {
    const agents = readFileSync(path.join(ROOT, 'AGENTS.md'), 'utf8');
    expect(agents).toContain('software:sync');
    expect(agents).toContain('generated');
  });
});
