import { promises as fs, existsSync } from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { unzipSync } from 'fflate';

const ROOT = process.cwd();
const SRC_TAURI = path.join(ROOT, 'src-tauri');
const RESOURCES_DIR = path.join(SRC_TAURI, 'resources', 'server');
const BINARIES_DIR = path.join(SRC_TAURI, 'binaries');

const BUN_VERSION = '1.3.14';

interface TargetMap {
  [triple: string]: {
    bunAsset: string;        
    binaryName: string;     
    outputName: string;     
  };
}

const TARGETS: TargetMap = {
  'x86_64-pc-windows-msvc': {
    bunAsset: 'bun-windows-x64.zip',
    binaryName: 'bun.exe',
    outputName: 'smartbill-server-x86_64-pc-windows-msvc.exe',
  },
  'aarch64-pc-windows-msvc': {
    bunAsset: 'bun-windows-x64.zip',
    binaryName: 'bun.exe',
    outputName: 'smartbill-server-aarch64-pc-windows-msvc.exe',
  },
  'x86_64-apple-darwin': {
    bunAsset: 'bun-darwin-x64.zip',
    binaryName: 'bun',
    outputName: 'smartbill-server-x86_64-apple-darwin',
  },
  'aarch64-apple-darwin': {
    bunAsset: 'bun-darwin-aarch64.zip',
    binaryName: 'bun',
    outputName: 'smartbill-server-aarch64-apple-darwin',
  },
  'x86_64-unknown-linux-gnu': {
    bunAsset: 'bun-linux-x64.zip',
    binaryName: 'bun',
    outputName: 'smartbill-server-x86_64-unknown-linux-gnu',
  },
};

function log(msg: string): void {
  console.log(`  \u{2713} ${msg}`);
}

async function copyDir(src: string, dest: string): Promise<void> {
  await fs.mkdir(dest, { recursive: true });
  const entries = await fs.readdir(src, { withFileTypes: true });
  for (const entry of entries) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      await copyDir(s, d);
    } else {
      await fs.copyFile(s, d);
    }
  }
}

async function rmrf(p: string): Promise<void> {
  await fs.rm(p, { recursive: true, force: true });
}

async function download(url: string): Promise<Buffer> {
  const res = await fetch(url);
  if (!res.ok || !res.body) {
    throw new Error(`Download failed (${res.status} ${res.statusText}): ${url}`);
  }
  return Buffer.from(await res.arrayBuffer());
}

async function main(): Promise<void> {
  const targetArg = process.argv.includes('--target')
    ? process.argv[process.argv.indexOf('--target') + 1]
    : 'x86_64-pc-windows-msvc';
  const target = TARGETS[targetArg];
  if (!target) {
    console.error(`Unknown target: ${targetArg}`);
    console.error(`Known targets: ${Object.keys(TARGETS).join(', ')}`);
    process.exit(1);
  }

  console.log(`\nSmartBILL sidecar packager — target: ${targetArg}\n`);

  console.log('Step 1/3: Building Next.js standalone server...');
  const buildResult = spawnSync('bun', ['run', 'build'], {
    cwd: ROOT,
    stdio: 'inherit',
    env: { ...process.env, NODE_ENV: 'production' },
  });
  if (buildResult.status !== 0) {
    console.error('Next.js build failed. Aborting.');
    process.exit(buildResult.status ?? 1);
  }
  log('Next.js build complete');

  const standaloneDir = path.join(ROOT, '.next', 'standalone');
  const staticDir = path.join(ROOT, '.next', 'static');
  const publicDir = path.join(ROOT, 'public');
  if (!existsSync(standaloneDir) || !existsSync(path.join(standaloneDir, 'server.js'))) {
    console.error('Standalone build missing .next/standalone/server.js');
    console.error('Did next.config.ts have `output: \'standalone\'`?');
    process.exit(1);
  }

  console.log('\nStep 2/3: Staging standalone build into src-tauri/resources/server/...');
  await rmrf(RESOURCES_DIR);
  await fs.mkdir(RESOURCES_DIR, { recursive: true });

  await copyDir(standaloneDir, RESOURCES_DIR);
  log('Copied .next/standalone/ → resources/server/');

  const nextStaticDest = path.join(RESOURCES_DIR, '.next', 'static');
  await fs.mkdir(path.join(RESOURCES_DIR, '.next'), { recursive: true });
  await copyDir(staticDir, nextStaticDest);
  log('Copied .next/static/ → resources/server/.next/static/');

  const publicDest = path.join(RESOURCES_DIR, 'public');
  await fs.mkdir(publicDest, { recursive: true });
  const publicEntries = await fs.readdir(publicDir, { withFileTypes: true });
  const isDeliveryArtifact = (name: string): boolean =>
    name === 'desktop-loading.html' || name === 'download.html' || name.endsWith('.zip');
  for (const entry of publicEntries) {
    if (isDeliveryArtifact(entry.name)) continue; 
    const s = path.join(publicDir, entry.name);
    const d = path.join(publicDest, entry.name);
    if (entry.isDirectory()) {
      await copyDir(s, d);
    } else {
      await fs.copyFile(s, d);
    }
  }
  log('Copied public/ → resources/server/public/ (excluding desktop-loading.html + delivery artifacts)');

  console.log('\nStep 3/3: Downloading Bun runtime for the target platform...');
  await fs.mkdir(BINARIES_DIR, { recursive: true });
  const outPath = path.join(BINARIES_DIR, target.outputName);

  const versionMarker = path.join(BINARIES_DIR, `.bun-version-${target.outputName}`);
  if (existsSync(outPath) && existsSync(versionMarker)) {
    const marker = (await fs.readFile(versionMarker, 'utf8')).trim();
    if (marker === BUN_VERSION) {
      log(`Bun ${BUN_VERSION} already staged at binaries/${target.outputName} (skipping download)`);
      console.log('\n\u{2713} Sidecar packaging complete. Run `bunx tauri build` next.\n');
      return;
    }
  }

  const url = `https://github.com/oven-sh/bun/releases/download/bun-v${BUN_VERSION}/${target.bunAsset}`;
  console.log(`  Downloading ${url}`);
  const zipBuffer = await download(url);
  log(`Downloaded ${target.bunAsset} (${(zipBuffer.length / 1024 / 1024).toFixed(1)} MB)`);

  const entries = unzipSync(new Uint8Array(zipBuffer));
  const wanted = target.binaryName;
  let binPath: string | null = null;
  for (const [entryPath, data] of Object.entries(entries)) {
    const base = entryPath.split('/').pop() ?? entryPath;
    if (base === wanted && data.length > 0) {
      binPath = entryPath;
      break;
    }
  }
  if (!binPath) {
    throw new Error(`Could not find ${wanted} inside ${target.bunAsset}`);
  }
  await fs.writeFile(outPath, entries[binPath]);
  if (!target.outputName.endsWith('.exe')) {
    await fs.chmod(outPath, 0o755);
  }
  await fs.writeFile(versionMarker, BUN_VERSION);
  log(`Staged binaries/${target.outputName}`);

  console.log('\n\u{2713} Sidecar packaging complete. Run `bunx tauri build` next.\n');
  console.log('  The resulting installer (in src-tauri/target/release/bundle/) will');
  console.log('  be a self-contained Windows app: double-click to run, no browser');
  console.log('  or Node.js required on the target machine.\n');
}

main().catch((err) => {
  console.error('\nSidecar packaging failed:');
  console.error(err);
  process.exit(1);
});
