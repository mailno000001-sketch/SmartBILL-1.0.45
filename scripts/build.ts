import { spawnSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

async function copyDir(src: string, dest: string): Promise<void> {
  await fs.cp(src, dest, { recursive: true, force: true });
}

async function main(): Promise<void> {
  console.log('→ Building Next.js (standalone output)...');
  const result = spawnSync('bunx', ['next', 'build'], {
    cwd: ROOT,
    stdio: 'inherit',
    env: { ...process.env, NODE_ENV: 'production' },
    shell: process.platform === 'win32', 
  });
  if (result.status !== 0) {
    console.error('Next.js build failed.');
    process.exit(result.status ?? 1);
  }

  const standaloneDir = path.join(ROOT, '.next', 'standalone');
  const staticSrc = path.join(ROOT, '.next', 'static');
  const staticDest = path.join(standaloneDir, '.next', 'static');
  const publicSrc = path.join(ROOT, 'public');
  const publicDest = path.join(standaloneDir, 'public');

  console.log('→ Staging .next/static into the standalone server...');
  await fs.mkdir(path.join(standaloneDir, '.next'), { recursive: true });
  await copyDir(staticSrc, staticDest);

  console.log('→ Staging public/ into the standalone server...');
  await copyDir(publicSrc, publicDest);

  await fs.rm(path.join(publicDest, 'download.html'), { force: true });
  await fs.rm(path.join(publicDest, 'desktop-loading.html'), { force: true });
  try {
    const stagedPublic = await fs.readdir(publicDest);
    for (const name of stagedPublic) {
      if (/^smartbill-source(-v\d+)?\.zip$/i.test(name) || /^SmartBill \d+\.\d+\.\d+\.zip$/i.test(name)) {
        await fs.rm(path.join(publicDest, name), { force: true });
        console.log(`  → removed delivery artifact from standalone: ${name}`);
      }
    }
  } catch {}

  console.log('\n\u{2713} Build complete. Standalone server at .next/standalone/server.js');
}

main().catch((err) => {
  console.error('Build failed:', err);
  process.exit(1);
});
