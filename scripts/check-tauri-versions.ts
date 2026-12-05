
import { readFileSync } from 'node:fs';
const ROOT = process.cwd();

export interface TauriVersionPair {
  crate: string;
  npmPackage: string;
}

export const TAURI_VERSION_PAIRS: readonly TauriVersionPair[] = [
  { crate: 'tauri', npmPackage: '@tauri-apps/api' },
  { crate: 'tauri-plugin-fs', npmPackage: '@tauri-apps/plugin-fs' },
  { crate: 'tauri-plugin-dialog', npmPackage: '@tauri-apps/plugin-dialog' },
  { crate: 'tauri-plugin-shell', npmPackage: '@tauri-apps/plugin-shell' },
] as const;

export interface TauriVersionFinding {
  crate: string;
  npmPackage: string;
  crateVersion: string | null;
  npmVersion: string | null;
  reason: string;
}

export function parseCargoLockVersion(cargoLockText: string, crateName: string): string | null {
  const re = new RegExp(
    `^name = ${JSON.stringify(crateName)}$\\nversion = "(\\d+\\.\\d+\\.\\d+[^"]*)"`,
    'm',
  );
  const m = cargoLockText.match(re);
  return m ? m[1] : null;
}

function escapeRegExp(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function parseBunLockVersion(bunLockText: string, npmName: string): string | null {
  const esc = escapeRegExp(npmName);
  const re = new RegExp(
    `^\\s*"${esc}":\\s*\\["${esc}@(\\d+\\.\\d+\\.\\d+[^"]*)"`,
    'm',
  );
  const m = bunLockText.match(re);
  return m ? m[1] : null;
}

function majorMinor(version: string): string {
  const parts = version.split('.');
  return `${parts[0]}.${parts[1]}`;
}

export function findTauriVersionMismatches(
  cargoLockText: string,
  bunLockText: string,
): TauriVersionFinding[] {
  const findings: TauriVersionFinding[] = [];
  for (const { crate, npmPackage } of TAURI_VERSION_PAIRS) {
    const crateVersion = parseCargoLockVersion(cargoLockText, crate);
    const npmVersion = parseBunLockVersion(bunLockText, npmPackage);
    if (!crateVersion) {
      findings.push({
        crate,
        npmPackage,
        crateVersion,
        npmVersion,
        reason: `${crate} not found in src-tauri/Cargo.lock — the crate was removed or renamed`,
      });
      continue;
    }
    if (!npmVersion) {
      findings.push({
        crate,
        npmPackage,
        crateVersion,
        npmVersion,
        reason: `${npmPackage} not found in bun.lock (package-table entry) — the npm dependency was removed or renamed`,
      });
      continue;
    }
    if (majorMinor(crateVersion) !== majorMinor(npmVersion)) {
      findings.push({
        crate,
        npmPackage,
        crateVersion,
        npmVersion,
        reason: `minor mismatch: crate ${crateVersion} vs package ${npmVersion} — the Tauri CLI errors ("different minor versions") when these majors/minors diverge`,
      });
    }
  }
  return findings;
}

if (import.meta.main) {
  const cargoLockPath = `${ROOT}/src-tauri/Cargo.lock`;
  const bunLockPath = `${ROOT}/bun.lock`;

  let cargoLockText: string;
  let bunLockText: string;
  try {
    cargoLockText = readFileSync(cargoLockPath, 'utf8');
  } catch {
    console.error(`[check-tauri] FATAL: ${cargoLockPath} not found — no Cargo.lock to align.`);
    process.exit(1);
  }
  try {
    bunLockText = readFileSync(bunLockPath, 'utf8');
  } catch {
    console.error(`[check-tauri] FATAL: ${bunLockPath} not found — run \`bun install\` first.`);
    process.exit(1);
  }

  console.log('[check-tauri] Tauri crate ↔ npm package version alignment:');
  const findings = findTauriVersionMismatches(cargoLockText, bunLockText);
  for (const { crate, npmPackage } of TAURI_VERSION_PAIRS) {
    const cv = parseCargoLockVersion(cargoLockText, crate) ?? 'NOT FOUND';
    const nv = parseBunLockVersion(bunLockText, npmPackage) ?? 'NOT FOUND';
    const ok = cv !== 'NOT FOUND' && nv !== 'NOT FOUND' && majorMinor(cv) === majorMinor(nv);
    console.log(`  ${ok ? '\u{2713}' : '\u{2717}'} ${crate.padEnd(22)} ${cv.padEnd(10)} \u{2194} ${npmPackage.padEnd(26)} ${nv}`);
  }

  if (findings.length > 0) {
    console.error(`\n[check-tauri] ${findings.length} misaligned pair(s):`);
    for (const f of findings) {
      console.error(`  \u{2717} ${f.crate} ${f.crateVersion ?? '?'} vs ${f.npmPackage} ${f.npmVersion ?? '?'}`);
      console.error(`      ${f.reason}`);
    }
    console.error(
      '\nREMEDIATION — align the Rust crates to the npm packages\' minors (pick the latest\n' +
        'patch of each npm package\'s minor from https://crates.io):\n' +
        '  cd src-tauri\n' +
        '  cargo update -p tauri --precise <latest 2.x matching @tauri-apps/api minor>\n' +
        '  cargo update -p tauri-plugin-fs --precise <matching minor>\n' +
        '  cargo update -p tauri-plugin-dialog --precise <matching minor>\n' +
        '  cargo update -p tauri-plugin-shell --precise <matching minor>\n' +
        '  cargo update -p tauri-build --precise <latest>\n' +
        'then re-run: bun run check:tauri',
    );
    process.exit(1);
  }
  console.log('[check-tauri] PASS — all Tauri crates aligned with their npm packages.');
}
