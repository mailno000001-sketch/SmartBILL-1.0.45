'use client';

import type { Company, Invoice } from '@/types';
import {
  ensureToken,
  getSyncFileMeta,
  downloadFileById,
  uploadSyncFile,
  initGoogleDrive,
  isSignedIn,
  hasTokenClient,
} from './googleDriveService';
import { validateAndSanitizeBackup, type BackupPayload } from './panels/settings/backupValidation';
import {
  idb,
  invoicesStore,
  logger,
  buildBackupPayload,
  collectBackupKv,
} from '@/services';
import { sha256 } from '@/services/crypto';
import {
  type SyncBookkeeping,
  type SyncEvent,
  type SyncOutcome,
  type SyncReason,
  type SyncStatus,
  beginRemoteApplyWindow,
  createInitialBookkeeping,
  decideSyncAction,
  endRemoteApplyWindow,
  newDeviceId,
  subscribeSyncDirty,
} from '@/services/syncCore';

const PUSH_DEBOUNCE_MS = 4000;
const SYNC_STATE_KEY = 'smartbill_sync_state';
export const SYNC_POLL_INTERVAL_MS = 2 * 60 * 1000;
const ENSURE_TOKEN_TIMEOUT_MS = 45_000;
let ensureTokenTimeoutMs = ENSURE_TOKEN_TIMEOUT_MS;

function ensureTokenWithTimeout(): Promise<string> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('Google Drive sign-in timed out (no response from Google). If this keeps happening, check your internet connection or sign in again from Settings.'));
    }, ensureTokenTimeoutMs);
    ensureToken().then(
      token => { clearTimeout(timer); resolve(token); },
      err => { clearTimeout(timer); reject(err instanceof Error ? err : new Error(String(err))); },
    );
  });
}

export type ApplyRemoteResult = {
  companies: number;
  replaced: boolean;
  contentChecksum: string;
};

export interface SyncEngineCallbacks {
  applyRemote: (_payload: BackupPayload, _mode: 'replace' | 'merge') => Promise<ApplyRemoteResult>;
  onEvent: (_event: SyncEvent) => void;
}

export interface BuiltSnapshot {
  json: string;
  payload: Record<string, unknown>;
  contentChecksum: string;
  hasLocalData: boolean;
}

async function buildSnapshotFromIdb(rev: number, deviceId: string): Promise<BuiltSnapshot> {
  const blob = await idb.get<Record<string, Partial<Company>> | null>('smartbill_companies');
  const companyIds = blob && typeof blob === 'object' ? Object.keys(blob).filter(k => !['__proto__', 'constructor', 'prototype'].includes(k)) : [];
  const hasLocalData = companyIds.length > 0;
  const companies: Record<string, Company> = {};
  await Promise.all(companyIds.map(async cid => {
    const src = blob![cid] || {};
    let ledger: Invoice[] = Array.isArray(src.ledger) ? (src.ledger as Invoice[]) : [];
    try {
      const splitInvoices = await invoicesStore.loadByCompany(cid);
      if (splitInvoices.length > 0) {
        const map = new Map(splitInvoices.map(inv => [inv.id, inv]));
        for (const inv of ledger) {
          if (inv?.id) map.set(inv.id, inv);
        }
        ledger = Array.from(map.values());
      }
    } catch (err) {
      logger.warn('Sync snapshot: invoicesStore load failed, using inline ledger', {
        module: 'gdriveSyncEngine',
        extra: { cid, error: err instanceof Error ? err.message : String(err) },
      });
    }
    companies[cid] = {
      ...src,
      ledger,
      parties: Array.isArray(src.parties) ? src.parties : [],
      products: Array.isArray(src.products) ? src.products : [],
      templates: Array.isArray(src.templates) ? src.templates : [],
    } as Company;
  }));
  const storedActive = await idb.get<string | null>('smartbill_active_company');
  const activeCompanyId = storedActive && companies[storedActive] ? storedActive : companyIds[0] || '';
  const extras = await collectBackupKv({ forSync: true });
  const payload = await buildBackupPayload(companies, activeCompanyId, {
    kv: extras.kv,
    warnings: extras.warnings,
    syncMeta: { deviceId, rev, pushedAt: new Date().toISOString() },
  });
  const contentChecksum = await computeContentChecksum(payload);
  return { json: JSON.stringify(payload), payload, contentChecksum, hasLocalData };
}

export async function computeContentChecksum(payload: { companies?: unknown; kv?: unknown }): Promise<string> {
  return sha256(JSON.stringify({
    companies: (payload as Record<string, unknown>).companies || {},
    kv: (payload as Record<string, unknown>).kv || {},
  }));
}

class GdriveSyncEngine {
  private enabled = false;
  private clientId = '';
  private status: SyncStatus = 'disabled';
  private running = false;
  private runQueued = false;
  private pushTimer: ReturnType<typeof setTimeout> | null = null;
  private pushDebounceMs = PUSH_DEBOUNCE_MS;
  private unsubscribeDirty: (() => void) | null = null;
  private callbacks: SyncEngineCallbacks | null = null;
  private bk: SyncBookkeeping | null = null;
  private bkLoaded = false;
  private loadPromise: Promise<SyncBookkeeping> | null = null;
  private statusListeners = new Set<(_s: SyncStatus) => void>();
  private authBackoff = false;

  configure(enabled: boolean, clientId?: string): void {
    const wasEnabled = this.enabled;
    this.enabled = enabled;
    if (clientId !== undefined) this.clientId = clientId;
    if (enabled && !wasEnabled) {
      this.authBackoff = false;
      this.start();
    } else if (!enabled && wasEnabled) {
      this.stop();
    }
    this.publishStatus();
  }

  setCallbacks(cb: SyncEngineCallbacks): void {
    this.callbacks = cb;
  }

  clearCallbacks(): void {
    this.callbacks = null;
  }

  subscribe(fn: (_s: SyncStatus) => void): () => void {
    this.statusListeners.add(fn);
    return () => { this.statusListeners.delete(fn); };
  }

  get currentStatus(): SyncStatus {
    return this.status;
  }

  get isEnabled(): boolean {
    return this.enabled;
  }

  canAuthenticate(): boolean {
    return isSignedIn() || hasTokenClient() || !!this.clientId;
  }

  async getBookkeeping(): Promise<SyncBookkeeping> {
    return this.ensureBookkeeping();
  }

  setPushDebounceForTests(ms: number): void {
    this.pushDebounceMs = ms;
  }

  setEnsureTokenTimeoutForTests(ms: number): void {
    ensureTokenTimeoutMs = ms;
  }

  private start(): void {
    if (this.unsubscribeDirty) return;
    this.unsubscribeDirty = subscribeSyncDirty(() => {
      void this.ensureBookkeeping().then(bk => {
        if (!bk.pendingChanges) {
          bk.pendingChanges = true;
          void this.saveBookkeeping();
        }
      }).catch(() => {  });
      this.schedulePush();
    });
    this.setStatus('idle');
  }

  private stop(): void {
    if (this.unsubscribeDirty) {
      this.unsubscribeDirty();
      this.unsubscribeDirty = null;
    }
    if (this.pushTimer) { clearTimeout(this.pushTimer); this.pushTimer = null; }
    this.runQueued = false;
    this.setStatus('disabled');
  }

  reset(): void {
    this.stop();
    this.enabled = false;
    this.bk = null;
    this.bkLoaded = false;
    this.loadPromise = null;
    this.authBackoff = false;
    this.publishStatus();
  }

  private setStatus(s: SyncStatus): void {
    if (this.status === s) return;
    this.status = s;
    this.publishStatus();
  }

  private publishStatus(): void {
    for (const fn of this.statusListeners) {
      try { fn(this.status); } catch {  }
    }
  }

  private async ensureBookkeeping(): Promise<SyncBookkeeping> {
    if (this.bkLoaded && this.bk) return this.bk;
    if (this.loadPromise) return this.loadPromise;
    this.loadPromise = (async () => {
      let stored: SyncBookkeeping | null = null;
      try {
        stored = await idb.get<SyncBookkeeping | null>(SYNC_STATE_KEY);
      } catch {
        stored = null; 
      }
      const bk =
        stored && typeof stored === 'object' && typeof stored.deviceId === 'string' && stored.deviceId
          ? { ...createInitialBookkeeping(stored.deviceId), ...stored }
          : createInitialBookkeeping(newDeviceId());
      this.bk = bk;
      this.bkLoaded = true;
      return bk;
    })();
    try {
      return await this.loadPromise;
    } finally {
      this.loadPromise = null;
    }
  }

  private async saveBookkeeping(): Promise<void> {
    if (!this.bk) return;
    try {
      await idb.set(SYNC_STATE_KEY, this.bk);
    } catch (err) {
      logger.warn('Sync bookkeeping persist failed', {
        module: 'gdriveSyncEngine',
        extra: { error: err instanceof Error ? err.message : String(err) },
      });
    }
  }

  schedulePush(delayMs?: number): void {
    if (!this.enabled) return;
    if (this.pushTimer) clearTimeout(this.pushTimer);
    this.pushTimer = setTimeout(() => {
      this.pushTimer = null;
      void this.syncNow('local-change');
    }, delayMs ?? this.pushDebounceMs);
  }

  async syncNow(reason: SyncReason): Promise<SyncOutcome> {
    if (!this.enabled) return 'disabled';
    if (this.running) {
      this.runQueued = true;
      return 'busy';
    }
    if (this.authBackoff && reason !== 'manual' && reason !== 'launch') {
      return 'error';
    }
    if (!this.canAuthenticate()) {
      this.setStatus('error');
      this.authBackoff = true;
      this.callbacks?.onEvent({
        type: 'error',
        at: Date.now(),
        phase: 'auth',
        message: 'Google Drive sync is not signed in and no sign-in path is available (no access token, no GIS client, no Client ID). Sign in from Settings → Google Drive to resume syncing.',
      });
      return 'error';
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      this.setStatus('offline');
      this.callbacks?.onEvent({ type: 'offline', at: Date.now() });
      return 'offline';
    }
    this.running = true;
    try {
      const outcome = await this.runOnce(reason);
      return outcome;
    } finally {
      this.running = false;
      if (this.runQueued) {
        this.runQueued = false;
        void this.syncNow(reason === 'local-change' ? 'local-change' : 'poll');
      }
    }
  }

  private async runOnce(reason: SyncReason): Promise<SyncOutcome> {
    const emit = (e: SyncEvent) => { try { this.callbacks?.onEvent(e); } catch {  } };
    this.setStatus('syncing');
    let bk: SyncBookkeeping;
    try {
      bk = await this.ensureBookkeeping();
    } catch {
      this.setStatus('error');
      emit({ type: 'error', at: Date.now(), phase: 'data', message: 'Could not read the local sync state (IndexedDB unavailable).' });
      return 'error';
    }
    try {
      await ensureTokenWithTimeout();
      this.authBackoff = false;
    } catch (tokenErr) {
      const msg = tokenErr instanceof Error ? tokenErr.message : String(tokenErr);
      if (/not initialized/i.test(msg) && this.clientId) {
        try {
          await initGoogleDrive(this.clientId);
          await ensureTokenWithTimeout();
          this.authBackoff = false;
        } catch (retryErr) {
          this.setStatus('error');
          this.authBackoff = true; 
          const retryMsg = retryErr instanceof Error ? retryErr.message : String(retryErr);
          emit({ type: 'error', at: Date.now(), phase: 'auth', message: `Google Drive sign-in required: ${retryMsg}` });
          return 'error';
        }
      } else {
        this.setStatus('error');
        this.authBackoff = true; 
        emit({ type: 'error', at: Date.now(), phase: 'auth', message: `Google Drive sign-in required: ${msg}` });
        return 'error';
      }
    }
    let snapshot: BuiltSnapshot;
    try {
      snapshot = await buildSnapshotFromIdb(bk.localRev, bk.deviceId);
    } catch (e) {
      this.setStatus('error');
      emit({ type: 'error', at: Date.now(), phase: 'data', message: `Could not build the local snapshot: ${e instanceof Error ? e.message : String(e)}` });
      return 'error';
    }
    let remoteMeta = null as Awaited<ReturnType<typeof getSyncFileMeta>>;
    try {
      remoteMeta = await getSyncFileMeta();
    } catch (e) {
      this.setStatus('error');
      emit({ type: 'error', at: Date.now(), phase: 'network', message: `Google Drive is unreachable: ${e instanceof Error ? e.message : String(e)}` });
      return 'error';
    }
    const decision = decideSyncAction(remoteMeta, bk, snapshot.hasLocalData);

    try {
      switch (decision) {
        case 'up-to-date': {
          bk.pendingChanges = false;
          await this.saveBookkeeping();
          this.setStatus('idle');
          emit({ type: 'up-to-date', at: Date.now(), reason });
          return 'up-to-date';
        }
        case 'push-initial':
        case 'push': {
          if (snapshot.contentChecksum === bk.lastSyncedContentChecksum) {
            bk.pendingChanges = false;
            await this.saveBookkeeping();
            this.setStatus('idle');
            emit({ type: 'up-to-date', at: Date.now(), reason });
            return 'up-to-date';
          }
          const newRev = bk.localRev + 1;
          const payload = await buildBackupPayload(
            (snapshot.payload.companies || {}) as Record<string, unknown>,
            typeof snapshot.payload.activeCompanyId === 'string' ? snapshot.payload.activeCompanyId : '',
            {
              kv: (snapshot.payload.kv || {}) as Record<string, unknown>,
              warnings: Array.isArray(snapshot.payload.warnings) ? snapshot.payload.warnings as string[] : undefined,
              syncMeta: { deviceId: bk.deviceId, rev: newRev, pushedAt: new Date().toISOString() },
            },
          );
          const uploaded = await uploadSyncFile(JSON.stringify(payload));
          bk.localRev = newRev;
          bk.pendingChanges = false;
          bk.lastPushAt = Date.now();
          bk.lastRemoteFileId = uploaded.id;
          bk.lastRemoteVersion = uploaded.version;
          bk.lastRemoteChecksum = uploaded.md5Checksum;
          bk.lastSyncedContentChecksum = await computeContentChecksum(payload);
          await this.saveBookkeeping();
          this.setStatus('idle');
          emit({ type: 'pushed', at: Date.now(), rev: newRev, reason });
          return 'pushed';
        }
        case 'pull-apply': {
          const raw = await downloadFileById(remoteMeta!.id);
          const payload = await validateAndSanitizeBackup(raw, 'Google Drive sync file');
          if (!this.callbacks) throw new Error('Sync engine has no applyRemote callback registered.');
          const result = await this.applyWithWindow(payload, 'replace');
          const remoteRev = (payload.syncMeta as { rev?: number } | undefined)?.rev;
          bk.localRev = typeof remoteRev === 'number' ? remoteRev : bk.localRev;
          bk.pendingChanges = false;
          bk.lastPullAt = Date.now();
          bk.lastRemoteFileId = remoteMeta!.id;
          bk.lastRemoteVersion = remoteMeta!.version;
          bk.lastRemoteChecksum = remoteMeta!.md5Checksum;
          const postApply = await buildSnapshotFromIdb(bk.localRev, bk.deviceId);
          bk.lastSyncedContentChecksum = postApply.contentChecksum;
          await this.saveBookkeeping();
          this.setStatus('idle');
          emit({ type: 'pulled', at: Date.now(), companies: result.companies, reason });
          return 'pulled';
        }
        case 'merge-push': {
          const raw = await downloadFileById(remoteMeta!.id);
          const payload = await validateAndSanitizeBackup(raw, 'Google Drive sync file');
          if (!this.callbacks) throw new Error('Sync engine has no applyRemote callback registered.');
          const result = await this.applyWithWindow(payload, 'merge');
          const mergedSnapshot = await buildSnapshotFromIdb(Math.max(bk.localRev, typeof (payload.syncMeta as { rev?: number } | undefined)?.rev === 'number' ? (payload.syncMeta as { rev: number }).rev : 0) + 1, bk.deviceId);
          const uploaded = await uploadSyncFile(mergedSnapshot.json);
          bk.localRev = mergedSnapshot.payload.syncMeta && typeof (mergedSnapshot.payload.syncMeta as { rev?: number }).rev === 'number'
            ? (mergedSnapshot.payload.syncMeta as { rev: number }).rev
            : bk.localRev + 1;
          bk.pendingChanges = false;
          bk.lastPushAt = Date.now();
          bk.lastRemoteFileId = uploaded.id;
          bk.lastRemoteVersion = uploaded.version;
          bk.lastRemoteChecksum = uploaded.md5Checksum;
          bk.lastSyncedContentChecksum = mergedSnapshot.contentChecksum;
          await this.saveBookkeeping();
          this.setStatus('idle');
          emit({ type: 'merged', at: Date.now(), companies: result.companies, reason });
          return 'merged';
        }
      }
    } catch (e) {
      bk.pendingChanges = true;
      await this.saveBookkeeping().catch(() => {  });
      this.setStatus('error');
      const msg = e instanceof Error ? e.message : String(e);
      const phase: 'auth' | 'network' | 'data' | 'unknown' =
        /sign-in|token|auth|401|403/i.test(msg) ? 'auth' :
        /network|fetch|timeout|offline|internet|unreachable|503|429/i.test(msg) ? 'network' :
        /checksum|JSON|version|snapshot/i.test(msg) ? 'data' : 'unknown';
      if (phase === 'auth') this.authBackoff = true; 
      emit({ type: 'error', at: Date.now(), phase, message: `Google Drive sync failed: ${msg}` });
      return 'error';
    }
    return 'up-to-date';
  }

  private async applyWithWindow(payload: BackupPayload, mode: 'replace' | 'merge'): Promise<ApplyRemoteResult> {
    beginRemoteApplyWindow();
    try {
      return await this.callbacks!.applyRemote(payload, mode);
    } finally {
      endRemoteApplyWindow();
    }
  }
}

export const gdriveSyncEngine = new GdriveSyncEngine();
