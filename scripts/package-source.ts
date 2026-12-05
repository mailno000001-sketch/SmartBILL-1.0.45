import { promises as fs, existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { zipSync } from 'fflate';
import { findTauriVersionMismatches } from './check-tauri-versions';

const ROOT = process.cwd();

async function detectBuildVersion(): Promise<string> {
  const versionFile = path.join(ROOT, 'BUILD-VERSION.txt');
  if (!existsSync(versionFile)) {
    throw new Error('BUILD-VERSION.txt not found — run from project root.');
  }
  const text = (await fs.readFile(versionFile, 'utf8')).trim();
  const semver = text.match(/v?(\d+\.\d+\.\d+)/i);
  if (semver) return semver[1];
  const legacy = text.match(/v(\d+)/i);
  if (legacy) return legacy[1];
  throw new Error(`Could not parse version from BUILD-VERSION.txt (got: "${text}") — expected a semver like "1.0.0"`);
}

const dirExcludes = new Set<string>([
  'node_modules',
  '.next',
  '.git',
  '.zscripts',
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
  'docs',          
]);
dirExcludes.delete('docs');

const srcTauriBuildSubdirs = new Set<string>([
  'target',
  'gen',
  'resources',
  'binaries',
]);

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

const shippableDotfiles = new Set<string>([
  '.gitignore',
  '.env.example',
  '.gitattributes',
  '.editorconfig',
  '.lint-ratchet.json', 
]);

async function walk(dir: string, relPrefix: string, out: Array<[string, Buffer]>) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
    const abs = path.join(dir, entry.name);

    if (entry.isDirectory()) {
      if (dirExcludes.has(entry.name)) continue;
      if (relPrefix === '' && entry.name === 'mini-services') {
        const subEntries = await fs.readdir(abs, { withFileTypes: true });
        for (const sub of subEntries) {
          if (sub.name === 'ai-proxy' && sub.isDirectory()) {
            await walk(path.join(abs, sub.name), `mini-services/${sub.name}`, out);
            console.log('  ✓ shipping mini-services/ai-proxy (companion AI proxy service)');
          }
        }
        continue;
      }
      if (relPrefix === 'src-tauri' && srcTauriBuildSubdirs.has(entry.name)) {
        continue;
      }
      await walk(abs, rel, out);
      continue;
    }

    if (!entry.isFile()) continue;

    if (fileBasenameExcludes.has(entry.name)) continue;

    if (fileBasenameRegexExcludes.some((re) => re.test(entry.name))) continue;

    if (!relPrefix && /\.(png|jpe?g|webp|gif)$/i.test(entry.name)) continue;

    if (entry.name.startsWith('.') && !shippableDotfiles.has(entry.name)) {
      continue;
    }

    const data = await fs.readFile(abs);
    out.push([rel, data]);
  }
}

export function computeInstallerVersion(currentVersion: string, buildNumber: string): string {
  if (/^\d+\.\d+\.\d+$/.test(buildNumber)) return buildNumber;
  const match = currentVersion.match(/^(\d+\.\d+)\./);
  const prefix = match ? match[1] : '0.4';
  return `${prefix}.${buildNumber}`;
}

export function stampTauriConf(confText: string, installerVersion: string): string {
  const conf = JSON.parse(confText) as Record<string, unknown>;
  conf.version = installerVersion;
  return `${JSON.stringify(conf, null, 2)}\n`;
}

export function stampCargoToml(cargoText: string, installerVersion: string): string {
  return cargoText.replace(/^version\s*=\s*"[^"]*"\s*$/m, `version = "${installerVersion}"`);
}

async function stampInstallerVersion(buildVersion: string): Promise<string> {
  const confPath = path.join(ROOT, 'src-tauri', 'tauri.conf.json');
  const cargoPath = path.join(ROOT, 'src-tauri', 'Cargo.toml');

  const confText = await fs.readFile(confPath, 'utf8');
  const current = (JSON.parse(confText) as { version?: string }).version ?? '0.4.0';
  const installerVersion = computeInstallerVersion(current, buildVersion);

  const newConf = stampTauriConf(confText, installerVersion);
  if (newConf !== confText) {
    await fs.writeFile(confPath, newConf, 'utf8');
    console.log(`  ✓ stamped src-tauri/tauri.conf.json version → ${installerVersion}`);
  } else {
    console.log(`  ✓ src-tauri/tauri.conf.json already at version ${installerVersion}`);
  }

  const cargoText = await fs.readFile(cargoPath, 'utf8');
  const newCargo = stampCargoToml(cargoText, installerVersion);
  if (newCargo !== cargoText) {
    await fs.writeFile(cargoPath, newCargo, 'utf8');
    console.log(`  ✓ stamped src-tauri/Cargo.toml version → ${installerVersion}`);
  } else {
    console.log(`  ✓ src-tauri/Cargo.toml already at version ${installerVersion}`);
  }

  return installerVersion;
}

export function stampLoadingPageTag(html: string, buildVersion: string): string {
  return html.replace(/Build v?\d+(?:\.\d+){0,2}/g, `Build ${buildVersion}`);
}

async function patchLoadingPage(buildVersion: string): Promise<void> {
  const pagePath = path.join(ROOT, 'public', 'desktop-loading.html');
  if (!existsSync(pagePath)) {
    console.log('  ! public/desktop-loading.html not found — skipping loading-page patch');
    return;
  }
  let html = await fs.readFile(pagePath, 'utf8');
  const original = html;
  html = stampLoadingPageTag(html, buildVersion);
  if (html !== original) {
    await fs.writeFile(pagePath, html, 'utf8');
    console.log(`  ✓ patched public/desktop-loading.html → Build ${buildVersion}`);
  } else {
    console.log(`  ✓ public/desktop-loading.html already at Build ${buildVersion}`);
  }
}

export interface BuildScriptFinding {
  script: string;
  command: string;
  reason: string;
}

const UNIX_ONLY_BUILD_COMMANDS: ReadonlyArray<{ pattern: RegExp; reason: string }> = [
  {
    pattern: /\bcp\s+(?:-[a-zA-Z]+\s+)*-[a-zA-Z]*r/,
    reason: 'cp -r is Unix-only — windows-latest fails with "cp: illegal option -- r" (the v41 CI failure)',
  },
  {
    pattern: /\brm\s+(?:-[a-zA-Z]+\s+)*-[a-zA-Z]*[rf]/,
    reason: 'rm -r/-rf is Unix-only — use node:fs rm({recursive,force}) in a script',
  },
  {
    pattern: /\bln\s+(?:-[a-zA-Z]+\s+)*-[a-zA-Z]*s/,
    reason: 'ln -s is Unix-only',
  },
];

export function findNonCrossPlatformBuildScripts(
  pkg: Record<string, unknown>,
): BuildScriptFinding[] {
  const scripts = (pkg.scripts ?? {}) as Record<string, string | undefined>;
  const findings: BuildScriptFinding[] = [];
  const build = scripts.build?.trim();
  if (!build) {
    findings.push({
      script: 'build',
      command: '(missing)',
      reason: 'no "build" script — the Windows CI job (bun run package:sidecar → bun run build) cannot run',
    });
    return findings;
  }
  for (const { pattern, reason } of UNIX_ONLY_BUILD_COMMANDS) {
    if (pattern.test(build)) {
      findings.push({ script: 'build', command: build, reason });
    }
  }
  if (!/scripts\/build\.ts/.test(build)) {
    findings.push({
      script: 'build',
      command: build,
      reason: 'does not delegate to scripts/build.ts — the sanctioned cross-platform build (fs.cp-based staging)',
    });
  }
  return findings;
}

async function main(): Promise<void> {
  const buildVersion = await detectBuildVersion();

  console.log('Pre-flight: verifying the build script is cross-platform (Windows CI safety)...');
  const pkgText = await fs.readFile(path.join(ROOT, 'package.json'), 'utf8');
  const buildFindings = findNonCrossPlatformBuildScripts(
    JSON.parse(pkgText) as Record<string, unknown>,
  );
  if (buildFindings.length > 0) {
    for (const finding of buildFindings) {
      console.error(`  \u{2717} scripts.${finding.script}: ${finding.reason}`);
      console.error(`    scripts.${finding.script} = ${finding.command}`);
    }
    throw new Error(
      'package.json "build" is not cross-platform — fix it before packaging. ' +
        'The zip is published to GitHub and built on a windows-latest runner; ' +
        'a Unix-only build script is a guaranteed CI failure (see the v41 addendum in docs/COMPREHENSIVE-REVIEW.md).',
    );
  }
  console.log('  \u{2713} scripts.build delegates to scripts/build.ts — cross-platform (Windows CI safe)');

  console.log('Pre-flight: verifying Tauri crate ↔ npm package version alignment...');
  const tauriFindings = findTauriVersionMismatches(
    readFileSync(path.join(ROOT, 'src-tauri', 'Cargo.lock'), 'utf8'),
    readFileSync(path.join(ROOT, 'bun.lock'), 'utf8'),
  );
  if (tauriFindings.length > 0) {
    for (const finding of tauriFindings) {
      console.error(`  \u{2717} ${finding.crate} ${finding.crateVersion ?? '?'} vs ${finding.npmPackage} ${finding.npmVersion ?? '?'}`);
      console.error(`      ${finding.reason}`);
    }
    throw new Error(
      'Tauri crates and npm packages are misaligned — fix before packaging. ' +
        'Align the Rust crates to the npm packages\' minors: cd src-tauri && cargo update -p tauri --precise <x.y.z> … ' +
        '(see `bun run check:tauri` for the exact remediation list).',
    );
  }
  console.log('  \u{2713} all Tauri crates share their npm packages\' major.minor (Windows CI safe)');
  const zipName = `SmartBILL ${buildVersion}.zip`;
  const stagingDir = `SmartBILL-${buildVersion}`;

  console.log(`\nSmartBILL source packager — version: ${buildVersion}\n`);
  console.log(`  Output zip:    ${zipName}`);
  console.log(`  Staging dir:  ${stagingDir}/\n`);

  console.log('Step 0/2: Stamping installer version + patching public pages...');
  await stampInstallerVersion(buildVersion);
  await patchLoadingPage(buildVersion);
  console.log('');

  console.log('Step 1/2: Collecting source files...');
  const files: Array<[string, Buffer]> = [];
  await walk(ROOT, '', files);

  console.log(`Step 2/2: Zipping ${files.length} files...`);
  const zipData: Record<string, Uint8Array> = {};
  for (const [rel, data] of files) {
    zipData[`${stagingDir}/${rel}`] = new Uint8Array(data);
  }
  const zipBuffer = zipSync(zipData, { level: 6 });
  const zipBytes = Buffer.from(zipBuffer);
  const sizeMB = (zipBytes.length / 1024 / 1024).toFixed(2);
  console.log(`  Zip size: ${sizeMB} MB`);

  console.log('Step 3: Writing zip to public/ + upload/...');
  const publicDir = path.join(ROOT, 'public');
  const uploadDir = path.join(ROOT, 'upload');
  await fs.mkdir(publicDir, { recursive: true });
  await fs.mkdir(uploadDir, { recursive: true });

  const publicZipPath = path.join(publicDir, zipName);
  const uploadZipPath = path.join(uploadDir, zipName);

  await fs.writeFile(publicZipPath, zipBytes);
  console.log(`  \u{2713} ${path.relative(ROOT, publicZipPath)}`);
  await fs.writeFile(uploadZipPath, zipBytes);
  console.log(`  \u{2713} ${path.relative(ROOT, uploadZipPath)}`);

  console.log('\n  Cleaning up old versioned zips in public/ + upload/...');
  const oldZipPatterns = [
    /^SmartBill \d+\.\d+\.\d+\.zip$/i,   
    /^smartbill-source-v\d+\.zip$/i,   
  ];
  for (const dir of [publicDir, uploadDir]) {
    const entries = await fs.readdir(dir);
    for (const name of entries) {
      if (oldZipPatterns.some((re) => re.test(name)) && name !== zipName) {
        await fs.rm(path.join(dir, name));
        console.log(`  \u{2713} removed ${path.relative(ROOT, path.join(dir, name))}`);
      }
    }
  }

  console.log(`\n\u{2713} Done. Zip written to: public/${zipName}`);
  console.log('           (download it directly from the public folder — no download page needed)\n');
}

if (import.meta.main) {
  main().catch((err) => {
    console.error('\nSource packaging failed:');
    console.error(err);
    process.exit(1);
  });
}
