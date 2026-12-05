import { promises as fs, existsSync } from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const TARGET = path.join(ROOT, 'software');

if (!existsSync(path.join(ROOT, 'package.json'))) {
  throw new Error('Run from the SmartBILL project root (package.json not found in cwd).');
}
if (path.basename(TARGET) !== 'software' || path.dirname(TARGET) !== ROOT || ROOT === '/') {
  throw new Error(`Refusing to wipe unexpected target: ${TARGET}`);
}

const dirExcludes = new Set<string>([
  'node_modules',
  '.next',
  '.git',
  '.zscripts',
  'mini-services',
  'mini-services-install',
  'tool-results',
  'tests',
  'examples',
  'skills',
  'upload',
  'db',           
  'tmp-shots',
  'screenshots',  
  'agent-ctx',    
  'software',     
]);
const srcTauriBuildSubdirs = new Set<string>(['target', 'gen', 'resources', 'binaries']);
const fileBasenameExcludes = new Set<string>([
  'worklog.md',
  'dev.log',
  'dev.out.log',
  'server.log',
  'prompt',
  'test',
  'Caddyfile',
  'build.sh',
  'dev.sh',
  'start.sh',
  'database-runtime-build.sh',
  'python-runtime-build.sh',
  'mini-services-install.sh',
  'mini-services-build.sh',
  'mini-services-start.sh',
  '.claude',
  '.z-ai-config',
  '.vercel',
]);
const fileBasenameRegexExcludes: RegExp[] = [
  /^SmartBill \d+\.\d+\.\d+\.zip$/i,  
  /^smartbill-source-v\d+\.zip$/i,
  /\.log$/i,
  /\.pid$/i,
  /^local-.*$/,
  /\.tsbuildinfo$/,
  /^next-env\.d\.ts$/,
];

const ENGINE_SCRIPTS = new Set<string>([
  'postcss-math-engine.mjs',   
  'gen-design-tokens.ts',      
  'audit-math-coverage.ts',    
  'audit-theme-contrast.ts',   
]);
const CONFIG_FILES = new Set<string>([
  'package.json',
  'bun.lock',
  'tsconfig.json',
  'next.config.ts',
  'postcss.config.mjs',
  'eslint.config.mjs',
  'vitest.config.ts',
  'components.json',
  'BUILD-VERSION.txt',
]);

function categorize(rel: string): string {
  if (rel === 'AGENTS.md' || rel === 'CLAUDE.md' || rel === '.gitignore') {
    return `01-rules/${rel}`;
  }

  if (rel === 'design-system.config.ts') return '02-engines/design-system.config.ts';
  if (rel.startsWith('scripts/') && ENGINE_SCRIPTS.has(rel.slice('scripts/'.length))) {
    return `02-engines/${rel.slice('scripts/'.length)}`;
  }
  if (rel === 'docs/MATH-ENGINE.md') return '02-engines/MATH-ENGINE.md';

  if (rel.startsWith('src/__tests__/')) {
    return `04-tests/${rel.slice('src/__tests__/'.length)}`;
  }

  if (rel.startsWith('src/')) return `03-app/${rel.slice('src/'.length)}`;

  if (rel.startsWith('src-tauri/')) return `05-desktop/${rel.slice('src-tauri/'.length)}`;

  if (CONFIG_FILES.has(rel)) return `06-configs/${rel}`;

  if (rel.startsWith('public/')) return `07-assets/${rel.slice('public/'.length)}`;

  if (rel.startsWith('scripts/')) return `08-tooling/${rel.slice('scripts/'.length)}`;
  if (rel.startsWith('.github/workflows/')) {
    return `08-tooling/ci-workflows/${rel.slice('.github/workflows/'.length)}`;
  }
  if (rel.startsWith('.github/')) return `08-tooling/github/${rel.slice('.github/'.length)}`;

  if (rel === 'README.md') return '09-docs/README.md'; 
  if (rel === 'PROJECT-STRUCTURE.md') return '09-docs/PROJECT-STRUCTURE.md';
  if (rel.startsWith('docs/')) return `09-docs/${rel.slice('docs/'.length)}`;
  if (rel.startsWith('download/')) return `09-docs/download-${rel.slice('download/'.length)}`;

  throw new Error(
    `Uncategorized file — add a routing rule in scripts/software-view.ts: ${rel}`,
  );
}

async function walk(dir: string, relPrefix: string, out: string[]): Promise<void> {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
    const abs = path.join(dir, entry.name);

    if (entry.isDirectory()) {
      if (dirExcludes.has(entry.name)) continue;
      if (relPrefix === 'src-tauri' && srcTauriBuildSubdirs.has(entry.name)) continue;
      await walk(abs, rel, out);
      continue;
    }

    if (!entry.isFile()) continue;
    if (fileBasenameExcludes.has(entry.name)) continue;
    if (fileBasenameRegexExcludes.some((re) => re.test(entry.name))) continue;

    if (!relPrefix && /\.(png|jpe?g|webp|gif)$/i.test(entry.name)) continue;

    if (entry.name.startsWith('.') && entry.name !== '.gitignore') continue;

    out.push(rel);
  }
}

async function collectServices(): Promise<string[]> {
  const servicesRoot = path.join(ROOT, 'mini-services');
  if (!existsSync(servicesRoot)) return [];
  const out: string[] = [];

  async function walkService(dir: string, relPrefix: string): Promise<void> {
    for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules' || entry.name === '.git') continue;
        await walkService(path.join(dir, entry.name), `${relPrefix}/${entry.name}`);
      } else if (entry.isFile()) {
        if (/\.log$/i.test(entry.name)) continue;
        if (entry.name === '.env') continue;
        if (entry.name.startsWith('.') && !entry.name.startsWith('.env.example')) continue;
        out.push(`${relPrefix}/${entry.name}`);
      }
    }
  }

  const serviceDirs = (await fs.readdir(servicesRoot, { withFileTypes: true }))
    .filter((e) => e.isDirectory() && e.name !== 'node_modules');
  for (const sd of serviceDirs) {
    await walkService(path.join(servicesRoot, sd.name), sd.name);
  }
  return out;
}

function readmeText(testCount: number, servicesPresent: boolean): string {
  return `# SmartBILL — software/ (everything, in one folder)

This folder gathers **the entire SmartBILL project** — rules, engines, app
source, tests, desktop shell, configs, assets, tooling, docs and services —
sorted into numbered categories so anything is easy to identify and easy to
find. Start here, and you will never need to dig through the repo root.

## READ-ONLY — do not edit files here

software/ is a **generated view** (rebuilt by "bun run software:sync").
Editing a file here does NOT change the app — the change is silently lost
the next time the view is regenerated. The real (canonical) files live at
the project root; that is where all edits belong.

Refresh this view after any source change:

    bun run software:sync

## The categories

| Folder | What it holds | Canonical source |
| --- | --- | --- |
| 01-rules/ | The binding project rules for every AI agent + repo ignore rules | AGENTS.md, .gitignore |
| 02-engines/ | The Auto-Math design engine — the single source of truth (design-system.config.ts), the PostCSS snap engine, the token generator, the math-coverage and contrast auditors, and the engine documentation | design-system.config.ts, scripts/{postcss-math-engine.mjs, gen-design-tokens.ts, audit-math-coverage.ts, audit-theme-contrast.ts}, docs/MATH-ENGINE.md |
| 03-app/ | The SmartBILL application itself — all 30+ panels (Dashboard, Editor, GST, Ledger, Settings, ...), components, services, utils, hooks, styles, types and the Next.js app-router entry | src/** minus src/__tests__ (same layout, without the src/ prefix) |
| 04-tests/ | The complete vitest suite — ${testCount} test files: engine, app, components, services, utils, hooks, tauri | src/__tests__/** (same layout, re-rooted) |
| 05-desktop/ | The Tauri 2 Windows desktop shell — Rust sources, installer config, capabilities, icon set | src-tauri/** (same layout, without the src-tauri/ prefix) |
| 06-configs/ | Every config needed to build & run — package manifest + lockfile, TypeScript, Next.js, Tailwind, PostCSS, ESLint, vitest, shadcn components.json, and the build number | the corresponding root files |
| 07-assets/ | Static assets served by the app — logos, icons, PWA manifest, service worker | public/** |
| 08-tooling/ | Build, packaging and verification scripts (Windows build, source zip, sidecar, icon generators) and the CI workflow that builds the Windows installer | scripts/** (non-engine) + .github/workflows |
| 09-docs/ | Documentation — the repo landing page, the Windows installer build guide and the download-folder pointer | README.md (repo landing page), docs/**, download/README.md |
| 10-services/ | Companion AI proxy mini-service that feeds the AI Smart Scanner/OCR features${
    servicesPresent
      ? ''
      : ' (absent right now — no mini-services are installed in this workspace; recreate from the contract in 03-app/services/ai-proxy-client.ts)'
  } — ships in the source zip since 1.0.0 | mini-services/ai-proxy |

MANIFEST.md (next to this file) lists **every file** in every category.

## Find things fast

| Looking for | Go to |
| --- | --- |
| A panel's UI (e.g. Dashboard, GST, Settings) | 03-app/components/smartbill/panels/&lt;Name&gt;Panel.tsx |
| GST / tax math | 03-app/utils/gst-engine.ts (+ tests: 04-tests/utils/) |
| Windows 98 / XP theme skins | 03-app/app/globals.css |
| Text style feature | 03-app/utils/textStyles.ts |
| Sidebar / window chrome | 03-app/components/smartbill/Sidebar.tsx, WindowChrome.tsx |
| Data persistence (IndexedDB) | 03-app/services/idb.ts, persist.ts |
| Design spacing / typography math | 02-engines/design-system.config.ts |
| Generated design tokens (do not hand-edit) | 03-app/styles/design-tokens.css — regenerate: bun run gen:tokens |
| Add or change an npm command | 06-configs/package.json |
| Build the Windows installer | 09-docs/BUILD-WINDOWS.md + 08-tooling/ci-workflows/ |
| Current build number | 06-configs/BUILD-VERSION.txt |
| The AI proxy service | 10-services/ai-proxy/ |
| This folder's generator | 08-tooling/software-view.ts |

## What is intentionally NOT here

Secrets (.env — never copied), dependencies (node_modules — reinstall with
"bun install"), build output (.next, dist), logs (dev.log, ai-proxy.log),
agent scratch (skills/, worklog.md, upload/) and the .git internals. None of
these are needed to read, understand or rebuild the software — and secrets
must never be duplicated.

## Relationship to the download zip

Same file set as the "SmartBILL {semver}.zip" built by
"bun run package:source" (owner-initiated only) — but reorganized into the
categories above. The zip keeps the canonical repo layout because the
toolchain (Next.js, vitest, CI, Tauri) expects files at the repo root.
`;
}

async function main(): Promise<void> {
  console.log('\nSmartBILL software/ view generator (categorized layout)\n');

  console.log('Step 1/4: Collecting the shipped source set...');
  const relFiles: string[] = [];
  await walk(ROOT, '', relFiles);

  const categorized: Array<[string, string]> = relFiles.map((rel) => [rel, categorize(rel)]);
  const testCount = categorized.filter(([, cat]) => cat.startsWith('04-tests/')).length;
  console.log(`  ${relFiles.length} shipped files routed (${testCount} test files)`);

  console.log('Step 2/4: Collecting workspace services...');
  const services = await collectServices();
  if (services.length === 0) {
    console.log('  (no mini-services installed — 10-services/ will be empty)');
  } else {
    console.log(`  ${services.length} service source files (${services.map((s) => s.split('/')[0]).join(', ')})`);
  }

  console.log('Step 3/4: Rebuilding software/ ...');
  await fs.rm(TARGET, { recursive: true, force: true });
  await fs.mkdir(TARGET, { recursive: true });

  const byCategory = new Map<string, string[]>();
  for (const [rel, cat] of categorized) {
    const destAbs = path.join(TARGET, cat);
    await fs.mkdir(path.dirname(destAbs), { recursive: true });
    await fs.copyFile(path.join(ROOT, rel), destAbs);
    const root = cat.split('/')[0];
    byCategory.set(root, [...(byCategory.get(root) ?? []), cat]);
  }
  for (const rel of services) {
    const cat = `10-services/${rel}`;
    const destAbs = path.join(TARGET, cat);
    await fs.mkdir(path.dirname(destAbs), { recursive: true });
    await fs.copyFile(path.join(ROOT, 'mini-services', rel), destAbs);
    const root = cat.split('/')[0];
    byCategory.set(root, [...(byCategory.get(root) ?? []), cat]);
  }

  console.log('Step 4/4: Writing README.md + MANIFEST.md ...');
  await fs.writeFile(
    path.join(TARGET, 'README.md'),
    readmeText(testCount, services.length > 0),
    'utf8',
  );

  const manifestLines: string[] = [
    '# SmartBILL — software/ MANIFEST',
    '',
    'Auto-generated full index of this view. Do not edit — regenerate with',
    '"bun run software:sync".',
    '',
    `Files in the shipped set: ${relFiles.length}  |  workspace service files: ${services.length}`,
    '',
  ];
  for (const root of [...byCategory.keys()].sort()) {
    const files = (byCategory.get(root) ?? []).sort();
    manifestLines.push(`## ${root} (${files.length} files)`, '');
    for (const cat of files) manifestLines.push(`- ${cat.slice(root.length + 1)}`);
    manifestLines.push('');
  }
  await fs.writeFile(path.join(TARGET, 'MANIFEST.md'), manifestLines.join('\n'), 'utf8');

  console.log('\n  Per-category counts:');
  for (const root of [...byCategory.keys()].sort()) {
    console.log(`    ${root.padEnd(14)} ${String(byCategory.get(root)?.length ?? 0).padStart(3)} files`);
  }
  const total = relFiles.length + services.length;
  console.log(`\n\u{2713} Done. software/ holds ${total} files in one folder.`);
  console.log('  Remember: software/ is a generated view — never edit files inside it.');
  console.log('  Refresh it any time with:  bun run software:sync\n');
}

main().catch((err) => {
  console.error('\nsoftware/ view generation failed:');
  console.error(err);
  process.exit(1);
});
