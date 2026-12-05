import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  TAURI_VERSION_PAIRS,
  findTauriVersionMismatches,
  parseCargoLockVersion,
  parseBunLockVersion,
} from '../../../scripts/check-tauri-versions';

const CARGO_LOCK_ALIGNED = `
[[package]]
name = "serde"
version = "1.0.219"

[[package]]
name = "tauri"
version = "2.12.7"

[[package]]
name = "tauri-build"
version = "2.7.6"

[[package]]
name = "tauri-plugin-dialog"
version = "2.8.4"

[[package]]
name = "tauri-plugin-fs"
version = "2.7.1"

[[package]]
name = "tauri-plugin-shell"
version = "2.6.0"

[[package]]
name = "tauri-utils"
version = "2.10.4"
`.trim();

const CARGO_LOCK_DRIFTED = CARGO_LOCK_ALIGNED.replace('version = "2.12.7"', 'version = "2.11.5"')
  .replace('version = "2.7.1"', 'version = "2.5.1"')
  .replace('version = "2.8.4"', 'version = "2.7.2"')
  .replace('version = "2.6.0"', 'version = "2.3.5"');

const BUN_LOCK_ALIGNED = `
{
  "lockfileVersion": 1,
  "workspaces": {
    "": {
      "name": "smartbill",
      "dependencies": {
        "@tauri-apps/api": "^2.12.5",
        "@tauri-apps/plugin-dialog": "^2.8.4",
        "@tauri-apps/plugin-fs": "^2.7.1",
        "@tauri-apps/plugin-shell": "^2.6.0"
      }
    }
  },
  "packages": {
    "@tauri-apps/api": ["@tauri-apps/api@2.12.5", "", {}, "sha512-G9QIMt5fzED+aS4QhVK3w1HWLKpLIwH"],
    "@tauri-apps/plugin-dialog": ["@tauri-apps/plugin-dialog@2.8.4", "", { "dependencies": { "@tauri-apps/api": "^2.12.0" } }, "sha512-+6ZOiXenOaxXwb8qCb"],
    "@tauri-apps/plugin-fs": ["@tauri-apps/plugin-fs@2.7.1", "", { "dependencies": { "@tauri-apps/api": "^2.12.0" } }, "sha512-4TBVjpi/q8PuNzjpkAc2iBGX"],
    "@tauri-apps/plugin-shell": ["@tauri-apps/plugin-shell@2.6.0", "", { "dependencies": { "@tauri-apps/api": "^2.12.0" } }, "sha512-z9LZGSr8jfD0FWWJ+CdD99i2FQcmJ"],
    "tauri": ["tauri@0.0.0-placeholder-never-real", "", {}, "sha512-unused"]
  }
}
`.trim();

const BUN_LOCK_DRIFTED = BUN_LOCK_ALIGNED.replace('@tauri-apps/api@2.12.5', '@tauri-apps/api@2.13.0')
  .replace('@tauri-apps/plugin-dialog@2.8.4', '@tauri-apps/plugin-dialog@2.9.0')
  .replace('@tauri-apps/plugin-fs@2.7.1', '@tauri-apps/plugin-fs@2.8.0')
  .replace('@tauri-apps/plugin-shell@2.6.0', '@tauri-apps/plugin-shell@2.7.0');

describe('check-tauri-versions — parseCargoLockVersion', () => {
  it('extracts the resolved version of each Tauri crate', () => {
    expect(parseCargoLockVersion(CARGO_LOCK_ALIGNED, 'tauri')).toBe('2.12.7');
    expect(parseCargoLockVersion(CARGO_LOCK_ALIGNED, 'tauri-plugin-fs')).toBe('2.7.1');
    expect(parseCargoLockVersion(CARGO_LOCK_ALIGNED, 'tauri-plugin-dialog')).toBe('2.8.4');
    expect(parseCargoLockVersion(CARGO_LOCK_ALIGNED, 'tauri-plugin-shell')).toBe('2.6.0');
  });

  it('matches the crate name EXACTLY (tauri ≠ tauri-build / tauri-utils)', () => {
    expect(parseCargoLockVersion(CARGO_LOCK_ALIGNED, 'tauri')).not.toBe('2.7.6');
    expect(parseCargoLockVersion(CARGO_LOCK_ALIGNED, 'tauri')).toBe('2.12.7');
    expect(parseCargoLockVersion(CARGO_LOCK_ALIGNED, 'tauri-build')).toBe('2.7.6');
    expect(parseCargoLockVersion(CARGO_LOCK_ALIGNED, 'tauri-utils')).toBe('2.10.4');
  });

  it('returns null for a crate that is absent', () => {
    expect(parseCargoLockVersion(CARGO_LOCK_ALIGNED, 'tauri-plugin-http')).toBeNull();
    expect(parseCargoLockVersion('', 'tauri')).toBeNull();
  });

  it('does not confuse dependency-reference lines with package blocks', () => {
    const withDeps = CARGO_LOCK_ALIGNED.replace(
      '[[package]]\nname = "tauri"',
      'dependencies = [\n "windows 0.62.2 (registry+https://github.com/rust-lang/crates.io-index)",\n]\n\n[[package]]\nname = "tauri"',
    );
    expect(parseCargoLockVersion(withDeps, 'tauri')).toBe('2.12.7');
    expect(parseCargoLockVersion(withDeps, 'windows')).toBeNull();
  });
});

describe('check-tauri-versions — parseBunLockVersion', () => {
  it('extracts the RESOLVED version from package-table entries', () => {
    expect(parseBunLockVersion(BUN_LOCK_ALIGNED, '@tauri-apps/api')).toBe('2.12.5');
    expect(parseBunLockVersion(BUN_LOCK_ALIGNED, '@tauri-apps/plugin-fs')).toBe('2.7.1');
    expect(parseBunLockVersion(BUN_LOCK_ALIGNED, '@tauri-apps/plugin-dialog')).toBe('2.8.4');
    expect(parseBunLockVersion(BUN_LOCK_ALIGNED, '@tauri-apps/plugin-shell')).toBe('2.6.0');
  });

  it('reads the package-table entry, NOT the workspace range string', () => {
    const rangeOnly = `"@tauri-apps/api": "^2.12.5"`;
    expect(parseBunLockVersion(rangeOnly, '@tauri-apps/api')).toBeNull();
    expect(parseBunLockVersion(BUN_LOCK_ALIGNED, '@tauri-apps/api')).toBe('2.12.5');
  });

  it('is not fooled by an npm package literally named "tauri"', () => {
    expect(parseBunLockVersion(BUN_LOCK_ALIGNED, '@tauri-apps/api')).toBe('2.12.5');
  });

  it('returns null for a package that is absent', () => {
    expect(parseBunLockVersion(BUN_LOCK_ALIGNED, '@tauri-apps/plugin-http')).toBeNull();
    expect(parseBunLockVersion('', '@tauri-apps/api')).toBeNull();
  });
});

describe('check-tauri-versions — findTauriVersionMismatches', () => {
  it('returns NO findings when every pair shares major.minor (patch may differ)', () => {
    expect(findTauriVersionMismatches(CARGO_LOCK_ALIGNED, BUN_LOCK_ALIGNED)).toEqual([]);
  });

  it('catches the exact v42 CI failure (all four pairs drifted)', () => {
    const findings = findTauriVersionMismatches(CARGO_LOCK_DRIFTED, BUN_LOCK_ALIGNED);
    expect(findings).toHaveLength(4);
    const byCrate = new Map(findings.map((f) => [f.crate, f]));
    expect(byCrate.get('tauri')).toMatchObject({ crateVersion: '2.11.5', npmVersion: '2.12.5' });
    expect(byCrate.get('tauri-plugin-fs')).toMatchObject({ crateVersion: '2.5.1', npmVersion: '2.7.1' });
    expect(byCrate.get('tauri-plugin-dialog')).toMatchObject({ crateVersion: '2.7.2', npmVersion: '2.8.4' });
    expect(byCrate.get('tauri-plugin-shell')).toMatchObject({ crateVersion: '2.3.5', npmVersion: '2.6.0' });
    for (const f of findings) {
      expect(f.reason).toContain('minor mismatch');
    }
  });

  it('also catches the reverse drift (npm ahead of the crates)', () => {
    const findings = findTauriVersionMismatches(CARGO_LOCK_ALIGNED, BUN_LOCK_DRIFTED);
    expect(findings).toHaveLength(4);
    expect(findings.every((f) => f.npmVersion!.split('.').slice(0, 2).join('.') !== f.crateVersion!.split('.').slice(0, 2).join('.'))).toBe(true);
  });

  it('reports a missing crate as a finding (not a crash)', () => {
    const noTauri = CARGO_LOCK_ALIGNED.replace(
      /name = "tauri"\nversion = "[^"]+"\n/,
      '',
    );
    const findings = findTauriVersionMismatches(noTauri, BUN_LOCK_ALIGNED);
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ crate: 'tauri', crateVersion: null, npmVersion: '2.12.5' });
    expect(findings[0].reason).toContain('not found in src-tauri/Cargo.lock');
  });

  it('reports a missing npm package as a finding (not a crash)', () => {
    const noApi = BUN_LOCK_ALIGNED.replace(
      /"@tauri-apps\/api": \[[^\]]*\],\n/,
      '',
    );
    const findings = findTauriVersionMismatches(CARGO_LOCK_ALIGNED, noApi);
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ crate: 'tauri', crateVersion: '2.12.7', npmVersion: null });
    expect(findings[0].reason).toContain('not found in bun.lock');
  });

  it('checks exactly the four pairs the Tauri CLI version-checks', () => {
    expect(TAURI_VERSION_PAIRS.map((p) => p.crate).sort()).toEqual(
      ['tauri', 'tauri-plugin-dialog', 'tauri-plugin-fs', 'tauri-plugin-shell'],
    );
    expect(TAURI_VERSION_PAIRS.map((p) => p.npmPackage).sort()).toEqual(
      ['@tauri-apps/api', '@tauri-apps/plugin-dialog', '@tauri-apps/plugin-fs', '@tauri-apps/plugin-shell'],
    );
  });
});

describe('check-tauri-versions — the live tree', () => {
  it('src-tauri/Cargo.lock and bun.lock are aligned (v42 regression net)', () => {
    const cargo = readFileSync('src-tauri/Cargo.lock', 'utf8');
    const bunLock = readFileSync('bun.lock', 'utf8');
    expect(findTauriVersionMismatches(cargo, bunLock)).toEqual([]);
  });
});
