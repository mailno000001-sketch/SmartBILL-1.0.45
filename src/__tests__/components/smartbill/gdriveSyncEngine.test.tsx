import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Company } from '@/types';
import { idb } from '@/services';
import { buildBackupPayload } from '@/services/backup';

vi.mock('@/components/smartbill/googleDriveService', () => ({
  ensureToken: vi.fn(async () => 'ya29.test-token'),
  isSignedIn: vi.fn(() => true),
  getSyncFileMeta: vi.fn(async () => null),
  downloadFileById: vi.fn(async () => '{}'),
  uploadSyncFile: vi.fn(async () => ({
    id: 'sync-file-1',
    name: 'smartbill_sync_current.json',
    version: '1',
    modifiedTime: '2026-01-01T00:00:00Z',
    md5Checksum: 'md5-after-upload',
    size: '1234',
  })),
  initGoogleDrive: vi.fn(async () => undefined),
}));

import {
  ensureToken,
  getSyncFileMeta,
  downloadFileById,
  uploadSyncFile,
  initGoogleDrive,
} from '@/components/smartbill/googleDriveService';
import { gdriveSyncEngine, type ApplyRemoteResult } from '@/components/smartbill/gdriveSyncEngine';
import { markSyncDataDirtyIfTracked, mergeCompaniesForSync } from '@/services/syncCore';
import type { BackupPayload } from '@/components/smartbill/panels/settings/backupValidation';

const driveMocks = {
  ensureToken: vi.mocked(ensureToken),
  getSyncFileMeta: vi.mocked(getSyncFileMeta),
  downloadFileById: vi.mocked(downloadFileById),
  uploadSyncFile: vi.mocked(uploadSyncFile),
  initGoogleDrive: vi.mocked(initGoogleDrive),
};

const seedCompanies = (names: string[]): Record<string, Company> => {
  const out: Record<string, Company> = {};
  for (const n of names) {
    const cid = 'c-' + n.toLowerCase().replace(/\s+/g, '-');
    out[cid] = { id: cid, name: n, ledger: [], parties: [], products: [], templates: [] } as Company;
  }
  return out;
};

const seedLocalDatabase = async (names = ['Home PC Co']) => {
  await idb.set('smartbill_companies', seedCompanies(names));
};

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

describe('GdriveSyncEngine', () => {
  let applyRemote: ReturnType<typeof vi.fn>;
  let onEvent: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    vi.clearAllMocks();
    gdriveSyncEngine.reset();
    gdriveSyncEngine.clearCallbacks();
    await idb.delete('smartbill_sync_state').catch(() => {  });
    await idb.delete('smartbill_companies').catch(() => {  });
    driveMocks.ensureToken.mockClear();
    driveMocks.getSyncFileMeta.mockResolvedValue(null);
    driveMocks.uploadSyncFile.mockResolvedValue({
      id: 'sync-file-1', name: 'smartbill_sync_current.json', version: '1',
      modifiedTime: '2026-01-01T00:00:00Z', md5Checksum: 'md5-1', size: '1000',
    });
    applyRemote = vi.fn(async (): Promise<ApplyRemoteResult> => ({ companies: 1, replaced: true, contentChecksum: 'post-apply' }));
    onEvent = vi.fn();
    gdriveSyncEngine.setCallbacks({ applyRemote, onEvent });
  });

  afterEach(async () => {
    gdriveSyncEngine.reset();
    gdriveSyncEngine.clearCallbacks();
  });

  it('1a. returns "disabled" without touching Drive when the engine is off', async () => {
    await seedLocalDatabase();
    const outcome = await gdriveSyncEngine.syncNow('manual');
    expect(outcome).toBe('disabled');
    expect(driveMocks.getSyncFileMeta).not.toHaveBeenCalled();
    expect(driveMocks.uploadSyncFile).not.toHaveBeenCalled();
  });

  it('1b. returns "offline" (and emits) when the browser is offline', async () => {
    gdriveSyncEngine.configure(true);
    const onLineSpy = vi.spyOn(Navigator.prototype, 'onLine', 'get').mockReturnValue(false);
    try {
      const outcome = await gdriveSyncEngine.syncNow('launch');
      expect(outcome).toBe('offline');
      expect(onEvent).toHaveBeenCalledWith(expect.objectContaining({ type: 'offline' }));
      expect(driveMocks.ensureToken).not.toHaveBeenCalled();
    } finally {
      onLineSpy.mockRestore();
    }
  });

  it('2. first push: creates the remote sync file + records bookkeeping + emits "pushed"', async () => {
    await seedLocalDatabase(['Home PC Co']);
    gdriveSyncEngine.configure(true);
    const outcome = await gdriveSyncEngine.syncNow('launch');
    expect(outcome).toBe('pushed');
    expect(driveMocks.uploadSyncFile).toHaveBeenCalledTimes(1);
    const [uploadedJson] = driveMocks.uploadSyncFile.mock.calls[0];
    const uploaded = JSON.parse(uploadedJson as string) as Record<string, unknown>;
    expect(uploaded.version).toBe('2.1');
    expect(typeof uploaded.checksum).toBe('string');
    expect(uploaded.syncMeta).toMatchObject({ rev: 1 });
    expect(uploaded.companies).toMatchObject({ 'c-home-pc-co': { name: 'Home PC Co' } });
    const bk = await gdriveSyncEngine.getBookkeeping();
    expect(bk.localRev).toBe(1);
    expect(bk.pendingChanges).toBe(false);
    expect(bk.lastRemoteFileId).toBe('sync-file-1');
    expect(bk.lastRemoteVersion).toBe('1');
    expect(bk.lastSyncedContentChecksum).toBeTruthy();
    expect(onEvent).toHaveBeenCalledWith(expect.objectContaining({ type: 'pushed', rev: 1 }));
  });

  it('3. auto-push: ANY tracked data change schedules a debounced background push', async () => {
    await seedLocalDatabase(['Home PC Co']);
    gdriveSyncEngine.configure(true);
    await gdriveSyncEngine.syncNow('launch');
    expect(driveMocks.uploadSyncFile).toHaveBeenCalledTimes(1);
    gdriveSyncEngine.setPushDebounceForTests(40);
    const changed = seedCompanies(['Home PC Co', 'Second Company']);
    await idb.set('smartbill_companies', changed);
    markSyncDataDirtyIfTracked('smartbill_companies');
    await sleep(400);
    expect(driveMocks.uploadSyncFile).toHaveBeenCalledTimes(2);
    const [secondJson] = driveMocks.uploadSyncFile.mock.calls[1];
    const second = JSON.parse(secondJson as string) as { companies: Record<string, Company>; syncMeta: { rev: number } };
    expect(Object.keys(second.companies)).toHaveLength(2);
    expect(second.syncMeta.rev).toBe(2); 
    const bk = await gdriveSyncEngine.getBookkeeping();
    expect(bk.pendingChanges).toBe(false);
  });

  it('4. echo guard: re-writing identical content does NOT re-upload', async () => {
    await seedLocalDatabase(['Home PC Co']);
    gdriveSyncEngine.configure(true);
    await gdriveSyncEngine.syncNow('launch');
    expect(driveMocks.uploadSyncFile).toHaveBeenCalledTimes(1);
    const bkBefore = await gdriveSyncEngine.getBookkeeping();
    expect(bkBefore.pendingChanges).toBe(false);
    gdriveSyncEngine.setPushDebounceForTests(40);
    markSyncDataDirtyIfTracked('smartbill_companies');
    await sleep(400);
    expect(driveMocks.uploadSyncFile).toHaveBeenCalledTimes(1); 
    const bkAfter = await gdriveSyncEngine.getBookkeeping();
    expect(bkAfter.pendingChanges).toBe(false);
    expect(bkAfter.lastSyncedContentChecksum).toBe(bkBefore.lastSyncedContentChecksum);
  });

  it('5. launch pull: remote newer + clean local → remote REPLACES local (applyRemote "replace"), no upload', async () => {
    await seedLocalDatabase(['Home PC Co']);
    gdriveSyncEngine.configure(true);
    await gdriveSyncEngine.syncNow('launch');
    driveMocks.getSyncFileMeta.mockResolvedValue({
      id: 'sync-file-1', name: 'smartbill_sync_current.json', version: '2',
      modifiedTime: '2026-01-02T00:00:00Z', md5Checksum: 'md5-2', size: '2000',
    });
    const remoteCompanies = seedCompanies(['Office PC Co']);
    const remotePayload = await buildBackupPayload(remoteCompanies, 'c-office-pc-co', {
      syncMeta: { deviceId: 'device-B', rev: 5, pushedAt: '2026-01-02T00:00:00Z' },
    });
    driveMocks.downloadFileById.mockResolvedValue(JSON.stringify(remotePayload));
    const outcome = await gdriveSyncEngine.syncNow('launch');
    expect(outcome).toBe('pulled');
    expect(driveMocks.downloadFileById).toHaveBeenCalledWith('sync-file-1');
    expect(applyRemote).toHaveBeenCalledTimes(1);
    const [appliedPayload, mode] = applyRemote.mock.calls[0];
    expect(mode).toBe('replace');
    expect(appliedPayload.companies).toMatchObject({ 'c-office-pc-co': { name: 'Office PC Co' } });
    expect(driveMocks.uploadSyncFile).toHaveBeenCalledTimes(1); 
    const bk = await gdriveSyncEngine.getBookkeeping();
    expect(bk.localRev).toBe(5);
    expect(bk.lastRemoteVersion).toBe('2');
    expect(bk.pendingChanges).toBe(false);
    expect(onEvent).toHaveBeenCalledWith(expect.objectContaining({ type: 'pulled' }));
  });

  it('6. both sides changed → merge (applyRemote "merge") + merged re-push', async () => {
    await seedLocalDatabase(['Home PC Co']);
    gdriveSyncEngine.configure(true);
    await gdriveSyncEngine.syncNow('launch');
    await idb.set('smartbill_companies', seedCompanies(['Home PC Co', 'Local New Co']));
    markSyncDataDirtyIfTracked('smartbill_companies');
    driveMocks.getSyncFileMeta.mockResolvedValue({
      id: 'sync-file-1', name: 'smartbill_sync_current.json', version: '2',
      modifiedTime: '2026-01-02T00:00:00Z', md5Checksum: 'md5-2', size: '2000',
    });
    const remotePayload = await buildBackupPayload(seedCompanies(['Office PC Co']), 'c-office-pc-co', {
      syncMeta: { deviceId: 'device-B', rev: 5, pushedAt: '2026-01-02T00:00:00Z' },
    });
    driveMocks.downloadFileById.mockResolvedValue(JSON.stringify(remotePayload));
    driveMocks.uploadSyncFile.mockResolvedValue({
      id: 'sync-file-1', name: 'smartbill_sync_current.json', version: '3',
      modifiedTime: '2026-01-02T00:10:00Z', md5Checksum: 'md5-3', size: '3000',
    });
    applyRemote.mockImplementationOnce(async (payload: BackupPayload, mode: 'replace' | 'merge'): Promise<ApplyRemoteResult> => {
      expect(mode).toBe('merge');
      const localBlob = (await idb.get<Record<string, Company>>('smartbill_companies')) || {};
      const { merged } = mergeCompaniesForSync(localBlob, payload.companies as Record<string, Company>);
      await idb.set('smartbill_companies', merged);
      return { companies: Object.keys(merged).length, replaced: false, contentChecksum: 'post-merge' };
    });
    const outcome = await gdriveSyncEngine.syncNow('poll');
    expect(outcome).toBe('merged');
    expect(applyRemote).toHaveBeenCalledTimes(1);
    expect(applyRemote.mock.calls[0][1]).toBe('merge');
    const [mergedJson] = driveMocks.uploadSyncFile.mock.calls.at(-1) as [string];
    const merged = JSON.parse(mergedJson) as { syncMeta: { rev: number }; companies: Record<string, Company> };
    expect(merged.syncMeta.rev).toBe(6);
    expect(Object.keys(merged.companies).sort()).toEqual(['c-home-pc-co', 'c-local-new-co', 'c-office-pc-co']);
    const bk = await gdriveSyncEngine.getBookkeeping();
    expect(bk.localRev).toBe(6);
    expect(bk.pendingChanges).toBe(false);
    expect(onEvent).toHaveBeenCalledWith(expect.objectContaining({ type: 'merged' }));
  });

  it('7. auth failure → "error" outcome + auth-phase event so the UI can prompt re-connect', async () => {
    await seedLocalDatabase(['Home PC Co']);
    gdriveSyncEngine.configure(true);
    markSyncDataDirtyIfTracked('smartbill_companies');
    await sleep(30);
    driveMocks.ensureToken.mockRejectedValueOnce(new Error('Could not sign in automatically. Please click sign-in again.'));
    const outcome = await gdriveSyncEngine.syncNow('launch');
    expect(outcome).toBe('error');
    expect(onEvent).toHaveBeenCalledWith(expect.objectContaining({
      type: 'error',
      phase: 'auth',
    }));
    const bk = await gdriveSyncEngine.getBookkeeping();
    expect(bk.pendingChanges).toBe(true);
    expect(gdriveSyncEngine.currentStatus).toBe('error');
  });

  it('7b. auth SELF-HEAL: a missing GIS token client re-inits and retries (app loaded offline)', async () => {
    await seedLocalDatabase(['Home PC Co']);
    gdriveSyncEngine.configure(true, 'mock-test.apps.googleusercontent.com');
    driveMocks.ensureToken.mockRejectedValueOnce(new Error('Google Drive not initialized. Set your Client ID first.'));
    const outcome = await gdriveSyncEngine.syncNow('launch');
    expect(outcome).toBe('pushed');
    expect(driveMocks.initGoogleDrive).toHaveBeenCalledWith('mock-test.apps.googleusercontent.com');
    expect(driveMocks.ensureToken).toHaveBeenCalledTimes(2);
    expect(onEvent).toHaveBeenCalledWith(expect.objectContaining({ type: 'pushed' }));
  });

  it('8. run serialization: a second concurrent call answers "busy" + queues a re-run', async () => {
    await seedLocalDatabase(['Home PC Co']);
    gdriveSyncEngine.configure(true);
    let releaseUpload: (() => void) | null = null;
    const uploadGate = new Promise<void>(resolve => { releaseUpload = resolve; });
    driveMocks.uploadSyncFile.mockImplementationOnce(async () => {
      await uploadGate;
      return { id: 'sync-file-1', name: 'smartbill_sync_current.json', version: '1', modifiedTime: '2026-01-01T00:00:00Z', md5Checksum: 'md5-1', size: '1000' };
    });
    const first = gdriveSyncEngine.syncNow('manual');
    await sleep(30);
    const second = await gdriveSyncEngine.syncNow('poll');
    expect(second).toBe('busy');
    releaseUpload?.();
    const firstOutcome = await first;
    expect(firstOutcome).toBe('pushed');
    await sleep(50);
    expect(driveMocks.getSyncFileMeta.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it('GDRV-5: a HUNG silent token refresh times out → engine recovers instead of wedging at "syncing" forever', async () => {
    await seedLocalDatabase(['Home PC Co']);
    gdriveSyncEngine.configure(true);
    gdriveSyncEngine.setEnsureTokenTimeoutForTests(50);
    driveMocks.ensureToken.mockImplementationOnce(() => new Promise<string>(() => {  }));
    const first = gdriveSyncEngine.syncNow('launch');
    const outcome = await first;
    expect(outcome).toBe('error');
    expect(onEvent).toHaveBeenCalledWith(expect.objectContaining({ type: 'error', phase: 'auth' }));
    const auto = await gdriveSyncEngine.syncNow('poll');
    expect(auto).toBe('error'); 
    const second = await gdriveSyncEngine.syncNow('manual');
    expect(second).not.toBe('busy');
    expect(second).toBe('pushed');
    expect(driveMocks.uploadSyncFile).toHaveBeenCalledTimes(1);
    gdriveSyncEngine.setEnsureTokenTimeoutForTests(45_000);
  });

  it('AUTH-BACKOFF: after an auth failure, automatic triggers skip (no popup spam) but manual/launch retry', async () => {
    await seedLocalDatabase(['Home PC Co']);
    gdriveSyncEngine.configure(true);
    driveMocks.ensureToken.mockRejectedValueOnce(new Error('Could not sign in automatically. Please click sign-in again.'));
    expect(await gdriveSyncEngine.syncNow('launch')).toBe('error');
    driveMocks.ensureToken.mockClear();
    expect(await gdriveSyncEngine.syncNow('poll')).toBe('error');
    expect(await gdriveSyncEngine.syncNow('local-change')).toBe('error');
    expect(driveMocks.ensureToken).not.toHaveBeenCalled();
    expect(await gdriveSyncEngine.syncNow('manual')).not.toBe('busy');
    expect(driveMocks.ensureToken).toHaveBeenCalledTimes(1);
    expect(await gdriveSyncEngine.syncNow('poll')).not.toBe('error');
    expect(driveMocks.uploadSyncFile).toHaveBeenCalledTimes(1);
  });

  it('bookkeeping persists across an engine reset (crash-safe pending flag)', async () => {
    await seedLocalDatabase(['Home PC Co']);
    gdriveSyncEngine.configure(true);
    await gdriveSyncEngine.syncNow('launch');
    gdriveSyncEngine.setPushDebounceForTests(60_000); 
    markSyncDataDirtyIfTracked('smartbill_companies');
    await sleep(50); 
    gdriveSyncEngine.reset(); 
    const bk = await gdriveSyncEngine.getBookkeeping();
    expect(bk.pendingChanges).toBe(true); 
    expect(bk.localRev).toBe(1);
  });
});
