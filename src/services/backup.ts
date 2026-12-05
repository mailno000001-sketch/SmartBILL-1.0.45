import { encryptString, sha256 } from './crypto';
import { idb } from './idb';
import { logger } from './logger';
import type { Company } from '@/types';

export interface BackupDirHandle {
  name: string;
  queryPermission: (_opts: { mode: string }) => Promise<string>;
  requestPermission: (_opts: { mode: string }) => Promise<string>;
  getDirectoryHandle: (
    _name: string,
    _opts?: { create?: boolean }
  ) => Promise<BackupDirHandle>;
  values: () => AsyncIterable<BackupEntry>;
  removeEntry: (_name: string) => Promise<void>;
  getFileHandle: (
    _name: string,
    _opts?: { create?: boolean }
  ) => Promise<FileHandleLike>;
}

interface BackupEntry {
  kind: string;
  name: string;
  getFile: () => Promise<{ lastModified: number }>;
}

interface FileHandleLike {
  createWritable: () => Promise<{
    write: (_data: string) => Promise<void>;
    close: () => Promise<void>;
  }>;
}

export interface BackupPayloadExtras {
  kv?: Record<string, unknown>;
  warnings?: string[];
  syncMeta?: { deviceId: string; rev: number; pushedAt: string };
}

export async function buildBackupPayload(
  companies: Record<string, unknown>,
  activeCompanyId: string,
  extras?: BackupPayloadExtras,
): Promise<Record<string, unknown>> {
  const payload: Record<string, unknown> = {
    activeCompanyId,
    version: '2.1',
    companies: companies || {},
    timestamp: new Date().toISOString(),
  };
  if (extras?.kv && Object.keys(extras.kv).length > 0) payload.kv = extras.kv;
  if (extras?.warnings && extras.warnings.length > 0) payload.warnings = extras.warnings;
  if (extras?.syncMeta) payload.syncMeta = extras.syncMeta;
  const checksum = await sha256(JSON.stringify(payload));
  return { checksum, ...payload };
}

export interface CollectKvOptions {
  includeHeavy?: boolean;
  includeAttachments?: boolean;
  forSync?: boolean;
}

export interface CollectedKv {
  kv: Record<string, unknown>;
  warnings: string[];
}

const ATTACHMENTS_B64_CAP_BYTES = 20 * 1024 * 1024;

function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  const CHUNK = 8192;
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, Math.min(i + CHUNK, bytes.length)) as unknown as number[]);
  }
  return btoa(binary);
}

export async function collectBackupKv(opts: CollectKvOptions = {}): Promise<CollectedKv> {
  const kv: Record<string, unknown> = {};
  const warnings: string[] = [];
  const fixedKeys = [
    'smartbill_expenses',
    'smartbill_audit_log',
    'smartbill_fy_archive_index',
    'smartbill_2b_recon_state',
    'smartbill_active_draft',
    ...(opts.includeHeavy ? ['smartbill_scanned_drafts'] : []),
  ];
  const prefixes = [
    'smartbill_vouchers_',
    'smartbill_gst_payments_',
    'smartbill_rcm_',
    'smartbill_custom_fields_',
    ...(opts.includeHeavy || opts.forSync ? ['smartbill_fy_archive_'] : []),
    ...(opts.forSync ? [
      'smartbill_itc_',
      'smartbill_advance_receipts_',
      'smartbill_irn_',
      'smartbill_eway_',
    ] : []),
  ];
  const keys = new Set<string>(fixedKeys);
  for (const prefix of prefixes) {
    try {
      const found = await idb.getAllKeys(prefix);
      for (const k of found) keys.add(k);
    } catch (e) {
      warnings.push(`Could not enumerate ${prefix}* keys: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  for (const key of keys) {
    try {
      const value = await idb.get(key);
      if (value === null || value === undefined) continue; 
      if (typeof Blob !== 'undefined' && value instanceof Blob) continue;
      JSON.stringify(value); 
      kv[key] = value;
    } catch (e) {
      warnings.push(`Skipped "${key}" (not JSON-serializable): ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  if (opts.includeAttachments) {
    try {
      const attKeys = await idb.getAllKeys('smartbill_attachment_');
      let used = 0;
      let excluded = 0;
      for (const key of attKeys) {
        try {
          const value = await idb.get(key);
          if (!(value instanceof Blob)) continue;
          const b64 = arrayBufferToBase64(await value.arrayBuffer());
          if (used + b64.length > ATTACHMENTS_B64_CAP_BYTES) {
            excluded++;
            continue;
          }
          used += b64.length;
          kv[key] = {
            name: key.replace('smartbill_attachment_', ''),
            type: value.type || 'application/octet-stream',
            size: value.size,
            dataB64: b64,
          };
        } catch {
          excluded++;
        }
      }
      if (excluded > 0) warnings.push(`${excluded} attachment${excluded === 1 ? '' : 's'} excluded (size cap)`);
    } catch (e) {
      warnings.push(`Could not enumerate attachments: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return { kv, warnings };
}

const BACKUP_PASSPHRASE_KEY = 'smartbill_backup_passphrase';

export async function getBackupPassphrase(): Promise<string | undefined> {
  try {
    const v = await idb.get(BACKUP_PASSPHRASE_KEY);
    return typeof v === 'string' && v.length > 0 ? v : undefined;
  } catch {
    return undefined;
  }
}

export async function setBackupPassphrase(passphrase: string): Promise<void> {
  await idb.set(BACKUP_PASSPHRASE_KEY, passphrase);
}

export const RETENTION_ANCHOR_DAYS = 7;

function localDateKey(epochMs: number): string {
  const d = new Date(epochMs);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function computeBackupRetentionKeep(
  files: Array<{ name: string; lastModified: number }>,
  keepNewest: number,
  now: number = Date.now(),
): Set<string> {
  const sorted = [...files].sort((a, b) => b.lastModified - a.lastModified); 
  const keep = new Set<string>();
  for (const f of sorted.slice(0, Math.max(0, keepNewest))) keep.add(f.name);
  const anchorDays = new Set<string>();
  const cursor = new Date(now);
  for (let i = 0; i < RETENTION_ANCHOR_DAYS; i++) {
    anchorDays.add(`${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(cursor.getDate()).padStart(2, '0')}`);
    cursor.setDate(cursor.getDate() - 1);
  }
  const newestPerDay = new Map<string, string>(); 
  for (const f of sorted) { 
    const day = localDateKey(f.lastModified);
    if (anchorDays.has(day) && !newestPerDay.has(day)) newestPerDay.set(day, f.name);
  }
  for (const name of newestPerDay.values()) keep.add(name);
  return keep;
}

const LAST_AUTO_BACKUP_KEY = 'smartbill_last_auto_backup';

export async function getLastAutoBackupAt(): Promise<number | null> {
  try {
    const v = await idb.get(LAST_AUTO_BACKUP_KEY);
    return typeof v === 'number' ? v : null;
  } catch {
    return null;
  }
}

async function markAutoBackupDone(): Promise<void> {
  try {
    await idb.set(LAST_AUTO_BACKUP_KEY, Date.now());
  } catch (e) {
    logger.warn('failed to stamp last-auto-backup timestamp', { module: 'backup', extra: { error: e instanceof Error ? e.message : String(e) } });
  }
}

export const PRERESTORE_SNAPSHOT_KEY = 'smartbill_prerestore_snapshot';

export interface PrerestoreSnapshot {
  savedAt: number;
  json: string;
}

export async function savePreRestoreSnapshot(
  companies: Record<string, unknown>,
  activeCompanyId: string,
): Promise<boolean> {
  try {
    const extras = await collectBackupKv({ includeHeavy: true, includeAttachments: true });
    const payload = await buildBackupPayload(companies, activeCompanyId, extras);
    const snapshot: PrerestoreSnapshot = { savedAt: Date.now(), json: JSON.stringify(payload) };
    await idb.set(PRERESTORE_SNAPSHOT_KEY, snapshot);
    return true;
  } catch (e) {
    logger.warn('pre-restore snapshot failed (restore proceeds without a rollback point)', {
      module: 'backup',
      extra: { error: e instanceof Error ? e.message : String(e) },
    });
    return false;
  }
}

export async function getPreRestoreSnapshot(): Promise<PrerestoreSnapshot | null> {
  try {
    const v = await idb.get(PRERESTORE_SNAPSHOT_KEY);
    if (v && typeof v === 'object' && typeof (v as PrerestoreSnapshot).json === 'string') {
      return v as PrerestoreSnapshot;
    }
    return null;
  } catch {
    return null;
  }
}

let autoBackupSlotBusy = false;
const autoBackupWaiters: Array<() => void> = [];

function acquireAutoBackupSlot(): Promise<void> | null {
  if (autoBackupSlotBusy) {
    return new Promise<void>(resolve => { autoBackupWaiters.push(resolve); });
  }
  autoBackupSlotBusy = true;
  return null; 
}

function releaseAutoBackupSlot(): void {
  const next = autoBackupWaiters.shift();
  if (next) {
    next();
  } else {
    autoBackupSlotBusy = false;
  }
}

export const saveAutoBackup = async (
  backupDirHandle: BackupDirHandle | null,
  companies: Record<string, unknown>,
  passphrase?: string
): Promise<void> => {
  const wait = acquireAutoBackupSlot();
  if (wait) await wait; 
  try {
    await runAutoBackup(backupDirHandle, companies, passphrase);
  } finally {
    releaseAutoBackupSlot();
  }
};

const runAutoBackup = async (
  backupDirHandle: BackupDirHandle | null,
  companies: Record<string, unknown>,
  passphrase?: string
): Promise<void> => {
  if (!backupDirHandle) return;
  const handleName = backupDirHandle.name;
  const ALLOWED_ROOT_NAMES = new Set([
    'SmartBill_Auto_Backups',
    'SmartBILL_Backups',
    'SmartBill Backups',
    'SmartBill_Backup',
  ]);
  if (typeof handleName === 'string' && handleName.trim() !== '' && !ALLOWED_ROOT_NAMES.has(handleName)) {
    const SUSPICIOUS = [/^\.cache/i, /^\.tmp/i, /^temp$/i, /^malicious/i, /^attacker/i];
    if (SUSPICIOUS.some(re => re.test(handleName))) {
      throw new Error(
        `Refusing to write backup to folder "${handleName}" — name looks suspicious. ` +
        `Re-select the backup folder in Settings → Google Drive.`
      );
    }
  }
  try {
    const perm = await backupDirHandle.queryPermission({ mode: 'readwrite' });
    if (perm !== 'granted') {
      const reqPerm = await backupDirHandle.requestPermission({
        mode: 'readwrite',
      });
      if (reqPerm !== 'granted') return;
    }
    const backupDir = await backupDirHandle.getDirectoryHandle(
      'SmartBill_Auto_Backups',
      { create: true }
    );
    const extrasPromise: Promise<CollectedKv> = collectBackupKv().catch(
      (): CollectedKv => ({ kv: {}, warnings: [] }),
    );
    let backupData: string;
    if (typeof Worker !== 'undefined') {
      backupData = await new Promise<string>((resolve, reject) => {
        const worker = new Worker(new URL('./backup-worker.ts', import.meta.url));
        const timeout = setTimeout(() => { worker.terminate(); reject(new Error('Backup serialization timed out after 120s — the database may be very large. Try again, or use Settings → Data Management → Export Entire Database to save a backup manually.')); }, 120000);
        worker.onmessage = (e: MessageEvent) => {
          clearTimeout(timeout);
          worker.terminate();
          if (e.data.error) reject(new Error(e.data.error));
          else resolve(e.data.backupData);
        };
        worker.onerror = (err) => { clearTimeout(timeout); worker.terminate(); reject(err); };
        worker.postMessage({ type: 'start', data: { timestamp: new Date().toISOString() } });
        const BATCH_SIZE = 100;
        const entries = Object.entries(companies);
        (async () => {
          for (let cIdx = 0; cIdx < entries.length; cIdx++) {
            const [id, company]: [string, Company] = entries[cIdx] as [string, Company];
            const ledger = company.ledger || [];
            const { ledger: _omit, ...companyMeta } = company;
            void _omit;
            worker.postMessage({ type: 'companyStart', data: { id, company: companyMeta } });
            for (let i = 0; i < ledger.length; i += BATCH_SIZE) {
              const end = Math.min(i + BATCH_SIZE, ledger.length);
              for (let j = i; j < end; j++) {
                worker.postMessage({ type: 'invoice', data: { invoice: ledger[j] } });
              }
              await new Promise<void>(r => setTimeout(r, 0));
            }
            worker.postMessage({ type: 'companyEnd', data: {} });
          }
          const extras = await extrasPromise;
          worker.postMessage({ type: 'extras', data: { kv: extras.kv, warnings: extras.warnings } });
          worker.postMessage({ type: 'end', data: {} });
        })().catch(err => { clearTimeout(timeout); try { worker.terminate(); } catch {  } reject(err); });
      });
    } else {
      const extras = await extrasPromise;
      const payload: Record<string, unknown> = {
        version: '2.1',
        companies: companies as Record<string, Company>,
        timestamp: new Date().toISOString(),
      };
      if (extras.kv && Object.keys(extras.kv).length > 0) payload.kv = extras.kv;
      if (extras.warnings && extras.warnings.length > 0) payload.warnings = extras.warnings;
      const checksum = await sha256(JSON.stringify(payload));
      backupData = JSON.stringify({ checksum, ...payload });
    }
    const existingFiles: { name: string; lastModified: number }[] = [];
    for await (const entry of backupDir.values()) {
      if (entry.kind === 'file') {
        const file = await entry.getFile();
        existingFiles.push({ name: entry.name, lastModified: file.lastModified });
      }
    }
    existingFiles.sort((a, b) => a.lastModified - b.lastModified);
    const keepNames = computeBackupRetentionKeep(existingFiles, 10);
    let cleanupCursor = 0;
    while (
      existingFiles.filter(f => keepNames.has(f.name)).length < existingFiles.length &&
      cleanupCursor < existingFiles.length
    ) {
      const oldest = existingFiles[cleanupCursor]!;
      if (keepNames.has(oldest.name)) {
        cleanupCursor++;
        continue;
      }
      let removed = false;
      try {
        await backupDir.removeEntry(oldest.name);
        removed = true;
      } catch (e) {
        logger.warn('failed to remove old backup (will retry on the next backup cycle)', { module: 'backup', extra: { name: oldest.name, error: e instanceof Error ? e.message : String(e) } });
      }
      if (removed) {
        existingFiles.splice(cleanupCursor, 1);
      } else {
        cleanupCursor++;
      }
    }
    const fileName = `backup_${new Date().toISOString().replace(/[:.]/g, '-')}-${Math.random().toString(36).slice(2, 8)}.${passphrase ? 'enc' : 'json'}`;
    const dataToWrite = passphrase
      ? await encryptString(backupData, passphrase)
      : backupData;
    const fileHandle = await backupDir.getFileHandle(fileName, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(dataToWrite);
    await writable.close();
    try {
      const verifyHandle = await backupDir.getFileHandle(fileName);
      const verifyFile = await (verifyHandle as unknown as { getFile: () => Promise<{ size: number; text: () => Promise<string>; slice: (_start: number, _end?: number) => { text: () => Promise<string> } }> }).getFile();
      if (!verifyFile || verifyFile.size === 0) {
        throw new Error('Backup verification failed — file is empty (disk full?)');
      }
      if (!passphrase) {
        const head = await verifyFile.slice(0, 12).text();
        if (!head.startsWith('{"checksum":')) {
          throw new Error('Backup verification failed — file content is malformed');
        }
      }
    } catch (verifyErr) {
      try { await backupDir.removeEntry(fileName); } catch {  }
      throw verifyErr;
    }
    await markAutoBackupDone();
  } catch (err) {
    console.error('Auto-backup failed:', err);
    throw err;
  }
};
