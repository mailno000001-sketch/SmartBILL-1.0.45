import { describe, it, expect } from 'vitest';
import { unzipSync } from 'fflate';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import {
  computeInstallerVersion,
  stampTauriConf,
  stampCargoToml,
  stampLoadingPageTag,
} from '../../../scripts/package-source';

const ROOT = process.cwd();

function detectBuildVersion(): string {
  const text = readFileSync(path.join(ROOT, 'BUILD-VERSION.txt'), 'utf8').trim();
  const semver = text.match(/v?(\d+\.\d+\.\d+)/i);
  if (semver) return semver[1];
  const legacy = text.match(/v(\d+)/i);
  if (!legacy) throw new Error(`Could not parse version from BUILD-VERSION.txt`);
  return legacy[1];
}

const VERSION = detectBuildVersion();
const IS_SEMVER = /^\d+\.\d+\.\d+$/.test(VERSION);
const ZIP_NAME = IS_SEMVER ? `SmartBILL ${VERSION}.zip` : `smartbill-source-v${VERSION}.zip`;
const STAGING = IS_SEMVER ? `SmartBILL-${VERSION}` : `smartbill-v${VERSION}`;
const PUBLIC_ZIP = path.join(ROOT, 'public', ZIP_NAME);
const UPLOAD_ZIP = path.join(ROOT, 'upload', ZIP_NAME);

const ZIP_PRESENT = existsSync(PUBLIC_ZIP);
if (!ZIP_PRESENT) {
  console.warn(
    `[package-source.test] ${ZIP_NAME} not found — packaging-artifact suites SKIPPED ` +
      `(run \`bun run package:source\` to generate the zip and enable them).`,
  );
}

let zipEntries: Record<string, Uint8Array> | null = null;
function getZip(): Record<string, Uint8Array> {
  if (zipEntries) return zipEntries;
  const buf = readFileSync(PUBLIC_ZIP);
  zipEntries = unzipSync(new Uint8Array(buf));
  return zipEntries;
}

function hasEntry(suffix: string): boolean {
  const zip = getZip();
  return Object.keys(zip).some((n) => n.endsWith(suffix));
}

function hasPathFragment(fragment: string): boolean {
  const zip = getZip();
  return Object.keys(zip).some((n) => n.includes(fragment));
}

function readEntry(suffix: string): string {
  const zip = getZip();
  const exact = Object.keys(zip).find((n) => n === `${STAGING}/${suffix}`);
  const name = exact ?? Object.keys(zip).find((n) => n.endsWith(suffix));
  if (!name) throw new Error(`entry not found: ${suffix}`);
  const bytes = zip[name];
  return new TextDecoder().decode(bytes);
}

describe.skipIf(!ZIP_PRESENT)('package-source — zip existence', () => {
  it('BUILD-VERSION.txt is parseable (semver since 1.0.0, legacy build number before)', () => {
    expect(VERSION).toMatch(/^\d+(\.\d+\.\d+)?$/);
  });

  it('public/{zip} exists', () => {
    expect(existsSync(PUBLIC_ZIP)).toBe(true);
  });

  it('upload/{zip} exists (backup archive)', () => {
    expect(existsSync(UPLOAD_ZIP)).toBe(true);
  });

  it('public + upload zips are byte-identical', () => {
    const pub = readFileSync(PUBLIC_ZIP);
    const up = readFileSync(UPLOAD_ZIP);
    expect(pub.length).toBe(up.length);
    let same = true;
    for (let i = 0; i < pub.length; i++) {
      if (pub[i] !== up[i]) { same = false; break; }
    }
    expect(same).toBe(true);
  });
});

describe.skipIf(!ZIP_PRESENT)('package-source — zip is a valid ZIP archive', () => {
  it('unzips without throwing', () => {
    expect(() => getZip()).not.toThrow();
  });

  it('contains more than 100 files', () => {
    const zip = getZip();
    expect(Object.keys(zip).length).toBeGreaterThan(100);
  });

  it('all entries are prefixed with the staging directory name', () => {
    const zip = getZip();
    const names = Object.keys(zip);
    for (const n of names) {
      expect(n.startsWith(`${STAGING}/`)).toBe(true);
    }
  });
});

describe.skipIf(!ZIP_PRESENT)('package-source — required files present', () => {
  it('contains BUILD-VERSION.txt', () => {
    expect(hasEntry('BUILD-VERSION.txt')).toBe(true);
  });

  it('does NOT ship a prisma schema (SmartBILL is IndexedDB-only)', () => {
    expect(hasPathFragment('prisma/')).toBe(false);
    expect(hasEntry('prisma/schema.prisma')).toBe(false);
  });

  it('contains src/app/page.tsx (the only user-visible route)', () => {
    expect(hasEntry('src/app/page.tsx')).toBe(true);
  });

  it('contains src/app/layout.tsx (loads design-tokens.css)', () => {
    expect(hasEntry('src/app/layout.tsx')).toBe(true);
  });

  it('contains src/app/globals.css (themes + base styles)', () => {
    expect(hasEntry('src/app/globals.css')).toBe(true);
  });

  it('contains src/styles/design-tokens.css (auto-generated tokens)', () => {
    expect(hasEntry('src/styles/design-tokens.css')).toBe(true);
  });

  it('contains design-system.config.ts (single source of truth)', () => {
    expect(hasEntry('design-system.config.ts')).toBe(true);
  });

  it('contains scripts/postcss-math-engine.mjs (the engine)', () => {
    expect(hasEntry('scripts/postcss-math-engine.mjs')).toBe(true);
  });

  it('contains scripts/gen-design-tokens.ts (token generator)', () => {
    expect(hasEntry('scripts/gen-design-tokens.ts')).toBe(true);
  });

  it('contains scripts/audit-math-coverage.ts (coverage audit)', () => {
    expect(hasEntry('scripts/audit-math-coverage.ts')).toBe(true);
  });

  it('contains scripts/package-source.ts (this packager — self-shipping)', () => {
    expect(hasEntry('scripts/package-source.ts')).toBe(true);
  });

  it('contains scripts/software-view.ts (the software/ view generator — v22)', () => {
    expect(hasEntry('scripts/software-view.ts')).toBe(true);
  });

  it('contains postcss.config.mjs (engine wired here)', () => {
    expect(hasEntry('postcss.config.mjs')).toBe(true);
  });

  it('contains package.json (scripts + deps for CI)', () => {
    expect(hasEntry('package.json')).toBe(true);
  });

  it('contains .github/workflows/build-windows.yml (Windows installer workflow)', () => {
    expect(hasEntry('.github/workflows/build-windows.yml')).toBe(true);
  });

  it('contains .gitattributes (v27 Windows LF→CRLF warning fix)', () => {
    expect(hasEntry('.gitattributes')).toBe(true);
  });

  it('contains .editorconfig (editor-level LF policy, pairs with .gitattributes)', () => {
    expect(hasEntry('.editorconfig')).toBe(true);
  });
});

describe.skipIf(!ZIP_PRESENT)('package-source — excluded paths absent', () => {
  it('excludes node_modules/ (CI re-fetches via bun install)', () => {
    expect(hasPathFragment('node_modules/')).toBe(false);
  });

  it('excludes .next/ (regenerated by bun run build)', () => {
    expect(hasPathFragment('.next/')).toBe(false);
  });

  it('excludes .git/ (no sandbox-internal repo history leaks)', () => {
    expect(hasPathFragment('.git/')).toBe(false);
  });

  it('excludes non-ai-proxy mini-services/ (sandbox infrastructure) but SHIPS mini-services/ai-proxy (1.0.0)', () => {
    const names = Object.keys(getZip());
    const miniServiceEntries = names.filter((n) => n.includes('mini-services/'));
    expect(miniServiceEntries.length).toBeGreaterThan(0);
    for (const n of miniServiceEntries) {
      expect(n.includes('mini-services/ai-proxy/')).toBe(true);
    }
    expect(hasEntry('mini-services/ai-proxy/index.ts')).toBe(true);
    expect(hasEntry('mini-services/ai-proxy/package.json')).toBe(true);
    expect(hasEntry('mini-services/ai-proxy/README.md')).toBe(true);
    expect(hasEntry('mini-services/ai-proxy/.env.example')).toBe(true);
    expect(names.some((n) => n.includes('mini-services/ai-proxy/node_modules/'))).toBe(false);
    expect(names.some((n) => n.endsWith('mini-services/ai-proxy/.env'))).toBe(false);
  });

  it('ships .lint-ratchet.json (CI quality-gate baseline — 1.0.0)', () => {
    expect(hasEntry('.lint-ratchet.json')).toBe(true);
    const ratchet = readEntry('.lint-ratchet.json');
    expect(ratchet).toContain('warningCount');
  });

  it('excludes tests/ (the top-level bash-script dir — sandbox runtime builds)', () => {
    expect(hasPathFragment('tests/')).toBe(false);
  });

  it('excludes tool-results/ (sandbox runtime artifacts)', () => {
    expect(hasPathFragment('tool-results/')).toBe(false);
  });

  it('excludes upload/ (avoid zipping the zip-in-itself)', () => {
    expect(hasPathFragment('upload/')).toBe(false);
  });

  it('excludes software/ (generated source view — the copy never ships, v22)', () => {
    expect(hasPathFragment('software/')).toBe(false);
    expect(hasEntry('software/README.md')).toBe(false);
  });

  it('excludes worklog.md (sandbox-internal audit trail)', () => {
    expect(hasEntry('worklog.md')).toBe(false);
  });

  it('excludes dev.log', () => {
    expect(hasEntry('dev.log')).toBe(false);
  });

  it('excludes any prior delivery zips (no SmartBill X.Y.Z.zip or smartbill-source-vN.zip inside)', () => {
    const zip = getZip();
    const names = Object.keys(zip);
    expect(names.some((n) => n.match(/smartbill-source-v\d+\.zip$/))).toBe(false);
    expect(names.some((n) => n.match(/SmartBill \d+\.\d+\.\d+\.zip$/))).toBe(false);
  });

  it('excludes .env secrets from the zip', () => {
    const names = Object.keys(getZip());
    expect(names.some((n) => n.split('/').pop() === '.env')).toBe(false);
  });

  it('the packager keeps the dotfile allowlist tight (exactly .gitignore, .env.example, .gitattributes, .editorconfig, .lint-ratchet.json)', () => {
    const packager = readFileSync(path.join(ROOT, 'scripts', 'package-source.ts'), 'utf8');
    expect(packager).toContain('shippableDotfiles');
    for (const dotfile of ['.gitignore', '.env.example', '.gitattributes', '.editorconfig', '.lint-ratchet.json']) {
      expect(packager).toContain(`'${dotfile}'`);
    }
    expect(packager).toContain('!shippableDotfiles.has(entry.name)');
  });

  it('the on-disk .gitattributes carries the LF policy (guards the next zip generation)', () => {
    const attrs = readFileSync(path.join(ROOT, '.gitattributes'), 'utf8');
    expect(attrs).toContain('* text=auto eol=lf');
    expect(attrs).toContain('*.bat          text eol=crlf');
    expect(attrs).toContain('*.sh           text eol=lf');
    expect(attrs).toContain('*.png          binary');
  });

  it('the on-disk .editorconfig carries the LF policy (guards the next zip generation)', () => {
    const ec = readFileSync(path.join(ROOT, '.editorconfig'), 'utf8');
    expect(ec).toContain('end_of_line = lf');
    expect(ec).toContain('root = true');
  });

  it('excludes .pid / .log files (sandbox runtime)', () => {
    const zip = getZip();
    const names = Object.keys(zip);
    expect(names.some((n) => n.endsWith('.pid'))).toBe(false);
    expect(names.some((n) => n.endsWith('.log'))).toBe(false);
  });

  it('excludes tsconfig.tsbuildinfo (TS incremental cache)', () => {
    expect(hasEntry('tsconfig.tsbuildinfo')).toBe(false);
  });

  it('excludes next-env.d.ts (Next.js generated type)', () => {
    expect(hasEntry('next-env.d.ts')).toBe(false);
  });
});

describe.skipIf(!ZIP_PRESENT)('package-source — content fidelity (zip is a packaging-time snapshot)', () => {
  it('BUILD-VERSION.txt in the zip is a valid version string (semver since 1.0.0)', () => {
    const inZip = readEntry('BUILD-VERSION.txt').trim();
    expect(inZip).toMatch(/^\d+\.\d+\.\d+$/);
    expect(inZip).toBe(VERSION);
  });

  const coherenceChecks: Array<{ entry: string; mustContain: string[] }> = [
    {
      entry: 'design-system.config.ts',
      mustContain: ['designSystem', 'grid', 'type', 'lineHeight', 'viewport', 'space', 'radius', 'optical'],
    },
    {
      entry: 'scripts/postcss-math-engine.mjs',
      mustContain: ['smartbill-math-engine', 'postcssPlugin', 'snapPx', 'line-height'],
    },
    {
      entry: 'scripts/audit-math-coverage.ts',
      mustContain: ['COVERAGE SUMMARY', 'VERDICT'],
    },
    {
      entry: 'src/styles/design-tokens.css',
      mustContain: ['--lh-sm: 24px', '--fluid-body-pad', '--ds-grid: 4'],
    },
    {
      entry: 'postcss.config.mjs',
      mustContain: ['smartbillMathEngine', '@tailwindcss/postcss'],
    },
  ];

  for (const { entry, mustContain } of coherenceChecks) {
    it(`${entry} in zip is present, non-empty and internally coherent`, () => {
      const inZip = readEntry(entry);
      expect(inZip.length).toBeGreaterThan(0);
      for (const needle of mustContain) {
        expect(inZip).toContain(needle);
      }
    });
  }
});

describe.skipIf(!ZIP_PRESENT)('package-source — line-ending policy ships correctly (v27 LF fix)', () => {
  it('zip-bundled .gitattributes forces LF for text, CRLF only for .bat/.cmd/.ps1, binary for assets', () => {
    const attrs = readEntry('.gitattributes');
    expect(attrs.length).toBeGreaterThan(0);
    expect(attrs).toContain('* text=auto eol=lf');
    expect(attrs).toContain('*.bat          text eol=crlf');
    expect(attrs).toContain('*.cmd          text eol=crlf');
    expect(attrs).toContain('*.sh           text eol=lf');
    expect(attrs).toContain('*.png          binary');
    expect(attrs).toContain('*.ico          binary');
    expect(attrs).toContain('*.zip          binary');
  });

  it('zip-bundled .editorconfig enforces LF + UTF-8 + final newline', () => {
    const ec = readEntry('.editorconfig');
    expect(ec.length).toBeGreaterThan(0);
    expect(ec).toContain('root = true');
    expect(ec).toContain('end_of_line = lf');
    expect(ec).toContain('insert_final_newline = true');
  });

  it('zip-bundled policy files match the on-disk source (faithful snapshot)', () => {
    const attrs = readEntry('.gitattributes');
    const ec = readEntry('.editorconfig');
    expect(attrs).toBe(readFileSync(path.join(ROOT, '.gitattributes'), 'utf8'));
    expect(ec).toBe(readFileSync(path.join(ROOT, '.editorconfig'), 'utf8'));
  });

  it('the zip-bundled .gitattributes ships NO CRLF bytes of its own (practice what it preaches)', () => {
    const attrs = readEntry('.gitattributes');
    expect(attrs.includes('\r')).toBe(false);
    const ec = readEntry('.editorconfig');
    expect(ec.includes('\r')).toBe(false);
  });
});

describe('package-source — installer-version stamping (upgrade/replace fix)', () => {
  it('computeInstallerVersion: a semver build IS the installer version (1.0.0 scheme)', () => {
    expect(computeInstallerVersion('1.0.0', '1.0.0')).toBe('1.0.0');
    expect(computeInstallerVersion('0.4.9', '1.2.3')).toBe('1.2.3');
  });

  it('computeInstallerVersion keeps major.minor and sets patch = BUILD number (legacy trees)', () => {
    expect(computeInstallerVersion('0.4.9', '25')).toBe('0.4.25');
    expect(computeInstallerVersion('0.4.0', '26')).toBe('0.4.26');
    expect(computeInstallerVersion('1.2.99', '3')).toBe('1.2.3');
  });

  it('computeInstallerVersion falls back to the 0.4 prefix on non-semver input', () => {
    expect(computeInstallerVersion('nonsense', '7')).toBe('0.4.7');
    expect(computeInstallerVersion('', '7')).toBe('0.4.7');
  });

  it('stampTauriConf rewrites the version and keeps valid JSON + 2-space indent', () => {
    const input = '{"productName":"SmartBILL","version":"0.4.0"}';
    const out = stampTauriConf(input, '0.4.26');
    const parsed = JSON.parse(out) as Record<string, unknown>;
    expect(parsed.version).toBe('0.4.26');
    expect(parsed.productName).toBe('SmartBILL');
    expect(out).toBe(`${JSON.stringify(parsed, null, 2)}\n`);
  });

  it('stampTauriConf is idempotent (stamping twice yields identical text)', () => {
    const once = stampTauriConf('{"version":"0.4.1"}', '0.4.25');
    const twice = stampTauriConf(once, '0.4.25');
    expect(twice).toBe(once);
  });

  it('stampCargoToml rewrites ONLY the [package] version line', () => {
    const input = [
      '[package]',
      'name = "smartbill"',
      'version = "0.4.0"',
      '',
      '[dependencies]',
      'tauri = { version = "2" }',
      'serde = { version = "1" }',
      '',
      '[profile.release]',
      'lto = true',
    ].join('\n');
    const out = stampCargoToml(input, '0.4.26');
    expect(out).toContain('version = "0.4.26"');
    expect(out).toContain('tauri = { version = "2" }');
    expect(out).toContain('serde = { version = "1" }');
    expect(out).not.toContain('version = "0.4.0"');
  });

  it('the packager stamps BEFORE walking the tree (zip ships the stamped config)', () => {
    const packager = readFileSync(path.join(ROOT, 'scripts', 'package-source.ts'), 'utf8');
    const stampCall = packager.indexOf('await stampInstallerVersion(buildVersion)');
    const walkCall = packager.indexOf('await walk(ROOT');
    expect(stampCall).toBeGreaterThan(-1);
    expect(walkCall).toBeGreaterThan(-1);
    expect(stampCall).toBeLessThan(walkCall);
  });

  it('stampLoadingPageTag rewrites the Build tag (semver form, 1.0.0 scheme) and is idempotent', () => {
    const input = '<p class="hint">SmartBILL runs offline.<br />Build 0.9.7</p>';
    const out = stampLoadingPageTag(input, '1.0.0');
    expect(out).toContain('Build 1.0.0');
    expect(out).not.toContain('Build 0.9.7');
    expect(stampLoadingPageTag(out, '1.0.0')).toBe(out);
    expect(out).toContain('<p class="hint">SmartBILL runs offline.');
  });

  it('stampLoadingPageTag still rewrites the legacy "Build vNN" form (old trees)', () => {
    const input = '<p class="hint">SmartBILL runs offline.<br />Build v31</p>';
    const out = stampLoadingPageTag(input, '33');
    expect(out).toContain('Build 33');
    expect(out).not.toContain('Build v31');
    expect(stampLoadingPageTag(out, '33')).toBe(out);
  });

  it('stampLoadingPageTag leaves a tag-less page alone', () => {
    const input = '<p>No build tag here</p>';
    expect(stampLoadingPageTag(input, '33')).toBe(input);
  });

  it('main() is guarded by import.meta.main (importing the packager never packages)', () => {
    const packager = readFileSync(path.join(ROOT, 'scripts', 'package-source.ts'), 'utf8');
    expect(packager).toContain('if (import.meta.main)');
    expect(typeof computeInstallerVersion).toBe('function');
  });
});

describe.skipIf(!ZIP_PRESENT)('package-source — zip ships the upgrade/replace fix', () => {
  it('zip-bundled tauri.conf.json: installer version = source version (semver since 1.0.0) + NSIS-only + perMachine + no wix block', () => {
    const conf = JSON.parse(readEntry('src-tauri/tauri.conf.json')) as Record<string, unknown>;
    expect(conf.version).toBe(IS_SEMVER ? VERSION : `0.4.${VERSION}`);
    const bundle = conf.bundle as Record<string, unknown>;
    expect(bundle.targets).toEqual(['nsis']);
    const windows = bundle.windows as Record<string, unknown>;
    const nsis = windows.nsis as Record<string, unknown>;
    expect(nsis.installMode).toBe('perMachine');
    expect(windows.wix).toBeUndefined();
  });

  it('zip-bundled installer-hooks.nsh ships (legacy per-user install cleanup)', () => {
    expect(hasEntry('src-tauri/installer-hooks.nsh')).toBe(true);
    const hook = readEntry('src-tauri/installer-hooks.nsh');
    expect(hook).toContain('!macro NSIS_HOOK_PREINSTALL');
  });

  it('zip-bundled CI workflow builds the NSIS .exe only (no MSI artifact)', () => {
    const wf = readEntry('.github/workflows/build-windows.yml');
    expect(wf).toContain('--bundles nsis');
    expect(wf).not.toContain('name: SmartBILL-Windows-MSI-');
    expect(wf).toContain('name: SmartBILL-Windows-EXE-');
  });

  it('zip-bundled docs/BUILD-WINDOWS.md documents the replace-on-update flow', () => {
    const doc = readEntry('docs/BUILD-WINDOWS.md');
    expect(doc).toContain('## Updating to a new version (replaces the old one)');
    expect(doc).toContain('## I see TWO SmartBILLs in my Apps list (how to clean up)');
  });
});

describe.skipIf(!ZIP_PRESENT)('package-source — zip ships the v33 verified-navigation loading page', () => {
  it('zip-bundled desktop-loading.html implements the page side of the protocol', () => {
    const page = readEntry('public/desktop-loading.html');
    expect(page).toContain('window.__SB_STATUS__ = function');
    expect(page).toContain('window.__SB_BEAT__ = function');
    expect(page).toContain('window.__SB_STOP__ = function');
    expect(page).toContain('window.location.replace(target)');
    expect(page).toMatch(/Date\.now\(\) - lastBeat > 20000/);
  });

  it('zip-bundled desktop-loading.html carries the zips own build tag', () => {
    const page = readEntry('public/desktop-loading.html');
    expect(page).toContain(`Build ${IS_SEMVER ? '' : 'v'}${VERSION}`);
  });

  it('zip-bundled lib.rs ships the confirm-loop navigation (not fire-and-forget)', () => {
    const lib = readEntry('src-tauri/src/lib.rs');
    expect(lib).toContain('fn navigate_window_to_server');
    expect(lib).toMatch(/const NAV_CONFIRM_INTERVAL_MS: u64 = 1_000/);
    expect(lib).toMatch(/const NAV_CONFIRM_BUDGET_MS: u64 = 60_000/);
    expect(lib).toContain("window.location.replace('{target}')");
  });
});

describe.skipIf(!ZIP_PRESENT)('package-source — download page retired (public-folder delivery)', () => {
  it('public/download.html does not exist (the mechanism is retired)', () => {
    expect(existsSync(path.join(ROOT, 'public', 'download.html'))).toBe(false);
  });

  it('zip-bundled public/download.html does not exist', () => {
    expect(hasEntry('public/download.html')).toBe(false);
  });

  it('the packager carries no download-page patching logic', () => {
    const packager = readEntry('scripts/package-source.ts');
    expect(packager).not.toContain('patchDownloadPage');
    expect(packager).not.toContain('download.html');
    expect(packager).toContain('patchLoadingPage');
    expect(packager).toContain('stampLoadingPageTag');
  });
});

describe.skipIf(!ZIP_PRESENT)('package-source — engine wiring is intact in the shipped zip', () => {
  it('postcss.config.mjs in zip imports the math engine', () => {
    const cfg = readEntry('postcss.config.mjs');
    // v1.0.43: assert the real wiring (import from the engine script path + plugin
    // invocation), not a literal that only existed inside a comment stripped in v1.0.42.
    expect(cfg).toContain("'./scripts/postcss-math-engine.mjs'");
    expect(cfg).toMatch(/import\s+smartbillMathEngine\s+from\s+'\.\/scripts\/postcss-math-engine\.mjs'/);
    expect(cfg).toContain('smartbillMathEngine(');
  });

  it('package.json in zip has audit:math + gen:tokens scripts', () => {
    const pkg = readEntry('package.json');
    expect(pkg).toContain('"audit:math"');
    expect(pkg).toContain('"gen:tokens"');
    expect(pkg).toContain('"package:source"');
    expect(pkg).toContain('"software:sync"');
  });

  it('src/app/layout.tsx in zip imports design-tokens.css before globals.css', () => {
    const layout = readEntry('src/app/layout.tsx');
    const tokImportMatch = layout.match(/^import\s+["'][^"']*design-tokens\.css["']/m);
    const globImportMatch = layout.match(/^import\s+["'][^"']*globals\.css["']/m);
    expect(tokImportMatch).not.toBeNull();
    expect(globImportMatch).not.toBeNull();
    expect((globImportMatch!.index ?? -1) > (tokImportMatch!.index ?? -1)).toBe(true);
  });
});
