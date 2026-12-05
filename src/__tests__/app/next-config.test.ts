import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

const versionText = readFileSync(path.join(ROOT, 'BUILD-VERSION.txt'), 'utf8').trim();
const semverMatch = versionText.match(/v?(\d+\.\d+\.\d+)/i);
const legacyMatch = versionText.match(/v(\d+)/i);
if (!semverMatch && !legacyMatch) throw new Error('Could not parse version from BUILD-VERSION.txt');
const IS_SEMVER = !!semverMatch;
const VERSION = semverMatch ? semverMatch[1] : legacyMatch![1];
const LIVE_ZIP = IS_SEMVER ? `/SmartBill%20${VERSION}.zip` : `/smartbill-source-v${VERSION}.zip`;

interface RedirectEntry {
  source: string;
  destination: string;
  permanent: boolean;
}

type NextConfigModule = {
  default: { redirects?: () => Promise<RedirectEntry[]> };
};

async function loadNextConfig(): Promise<NextConfigModule> {
  return (await import('../../../next.config')) as NextConfigModule;
}

beforeEach(() => {
  vi.resetModules();
});

afterEach(() => {
  vi.resetModules();
});

describe('next.config — liveZip redirect resolution (REVIEW FIX task 9-d)', () => {
  it('registers exactly 4 stale-zip redirects, all pointing at the LIVE versioned zip', async () => {
    const mod = await loadNextConfig();
    const redirects = await mod.default.redirects!();
    expect(redirects).toHaveLength(4);
    expect(redirects.map((r) => r.source)).toEqual([
      '/smartbill-source-v20.zip',
      '/smartbill-source-v21.zip',
      '/smartbill-source-v37.zip',
      '/smartbill-source.zip',
    ]);
    for (const r of redirects) {
      expect(r.destination).toBe(LIVE_ZIP);
      expect(r.permanent).toBe(false);
    }
  });

  it('fail-open: redirects() resolves [] when BUILD-VERSION.txt is unreadable', async () => {
    // `node:fs` cannot be vi.doMock'ed here (vitest externalizes Node
    const cwdSpy = vi.spyOn(process, 'cwd').mockReturnValue('/tmp');
    try {
      const mod = await loadNextConfig();
      await expect(mod.default.redirects!()).resolves.toEqual([]);
    } finally {
      cwdSpy.mockRestore();
    }
  });
});
