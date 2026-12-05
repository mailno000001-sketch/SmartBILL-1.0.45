'use client';
import type React from 'react';
import { idb, invoicesStore, flushPendingToIdb } from '@/services/idb';
import { savePreRestoreSnapshot } from '@/services/backup';
import type { Company, Invoice, AuditAction } from '@/types';
import type { BackupPayload } from './backupValidation';

type ShowToast = (_msg: string, _type?: string, _opts?: { retryAction?: () => void; retryLabel?: string; persistent?: boolean; undoAction?: () => void; undoLabel?: string }) => void;
type ConfirmAction = (_msg: string, _onConfirm: () => void, _extraData?: unknown, _requireText?: string | null) => void;
type LogAction = (_action: AuditAction, _entity: string, _entityId: string, _entityName: string, _details?: string) => void;

export interface BackupRestoreArgs {
  parsed: BackupPayload;
  sourceLabel: string;
  companies: Record<string, Company>;
  setCompanies: React.Dispatch<React.SetStateAction<Record<string, Company>>>;
  setActiveCompanyId: React.Dispatch<React.SetStateAction<string>>;
  showToast: ShowToast;
  confirmAction?: ConfirmAction;
  logAction?: LogAction;
  onApplied?: (_result: AppliedRestoreResult) => void;
}

export type BackupRestoreResult =
  | {
      status: 'applied';
      overwriteNames: string[];
      snapshotSaved: boolean;
      kvRestored: number;
      kvFailed: string[];
    }
  | { status: 'deferred-confirm' }
  | { status: 'aborted'; reason: 'snapshot-unavailable' };

export type AppliedRestoreResult = Extract<BackupRestoreResult, { status: 'applied' }>;

function companiesFingerprint(companies: Record<string, Company> | null | undefined): string {
  if (!companies || typeof companies !== 'object') return '<none>';
  const ids = Object.keys(companies).filter(k => !['__proto__', 'constructor', 'prototype'].includes(k)).sort();
  return ids.map(id => `${id}::${JSON.stringify((companies as Record<string, unknown>)[id])}`).join('|');
}

async function readPersistedCompanies(): Promise<Record<string, Company> | null> {
  try {
    const stored = await idb.get<Record<string, Company>>('smartbill_companies');
    return stored ?? null;
  } catch {
    return null;
  }
}

const RESTORE_KV_DENYLIST: ReadonlySet<string> = new Set([
  'smartbill_prerestore_snapshot',
  'smartbill_api_keys_v2',
  'smartbill_api_keys',
  'smartbill_backup_passphrase',
  'smartbill_gdrive_token',
  'smartbill_gdrive_token_expiry',
  'smartbill_gdrive_config',
  'smartbill_backup_dir',
  'smartbill_companies',
  'smartbill_active_company',
  'smartbill_animations',
  'smartbill_dark_mode',
  'smartbill_sidebar_pinned',
  'smartbill_active_tab',
  'smartbill_invoices_split_v1',
  'smartbill_last_auto_backup',
  'smartbill_diagnostics_v1',
  'smartbill_log_buffer',
  'smartbill_ai_daily_budget',
  'smartbill_ai_monthly_budget',
]);

export async function restoreBackupKv(kv: Record<string, unknown>): Promise<{ restored: number; failed: string[] }> {
  let restored = 0;
  const failed: string[] = [];
  for (const [key, value] of Object.entries(kv)) {
    if (['__proto__', 'constructor', 'prototype'].includes(key)) continue;
    if (RESTORE_KV_DENYLIST.has(key)) continue;
    try {
      if (
        typeof key === 'string' && key.startsWith('smartbill_attachment_') &&
        value !== null && typeof value === 'object' &&
        typeof (value as Record<string, unknown>).dataB64 === 'string'
      ) {
        const desc = value as { dataB64: string; type?: unknown };
        const mime = typeof desc.type === 'string' && desc.type ? desc.type : 'application/octet-stream';
        const blob = idb.base64ToBlob(desc.dataB64, mime);
        await idb.set(key, blob);
      } else {
        await idb.set(key, value);
      }
      restored++;
    } catch {
      failed.push(key);
    }
  }
  return { restored, failed };
}

async function filterDanglingFyArchiveIndexEntries(payloadKv: Record<string, unknown>): Promise<number> {
  if (!Object.prototype.hasOwnProperty.call(payloadKv, 'smartbill_fy_archive_index')) return 0;
  const index = payloadKv['smartbill_fy_archive_index'];
  if (!Array.isArray(index)) return 0;
  const kept: unknown[] = [];
  let dropped = 0;
  for (const entry of index) {
    const year = (entry && typeof entry === 'object' && !Array.isArray(entry))
      ? (entry as { year?: unknown }).year
      : undefined;
    if (typeof year !== 'string' || year === '') {
      dropped++; 
      continue;
    }
    try {
      const keys = await idb.getAllKeys(`smartbill_fy_archive_${year}`);
      const hasArchive = keys.some(k => k !== 'smartbill_fy_archive_index');
      if (hasArchive) {
        kept.push(entry);
      } else {
        dropped++;
      }
    } catch {
      kept.push(entry);
    }
  }
  if (dropped > 0) {
    try {
      await idb.set('smartbill_fy_archive_index', kept);
    } catch {  }
  }
  return dropped;
}

export async function persistRestoredCompaniesImmediately(merged: Record<string, Company>, safeKeys: string[]): Promise<void> {
  try { await flushPendingToIdb(); } catch {  }
  const splitMigrated = await idb.get('smartbill_invoices_split_v1') === true;
  const cleaned: Record<string, Partial<Company>> = {};
  for (const k of Object.keys(merged)) {
    const { _v, _totals, ledger, ...rest } = (merged[k] || {}) as Company & { _v?: number; _totals?: unknown };
    void _v; void _totals; void ledger;
    cleaned[k] = splitMigrated ? rest : { ...rest, ledger };
  }
  for (const cId of safeKeys) {
    const ledger = Array.isArray(merged[cId]?.ledger) ? merged[cId].ledger : [];
    await invoicesStore.saveBatch(ledger as Invoice[], cId);
  }
  await idb.set('smartbill_companies', cleaned);
  try { window.localStorage.removeItem('smartbill_crash_stash'); } catch {  }
}

export async function applyValidatedBackupRestore(args: BackupRestoreArgs): Promise<BackupRestoreResult> {
  const { parsed, sourceLabel, companies, setCompanies, setActiveCompanyId, showToast, confirmAction, logAction, onApplied } = args;
  const safeKeys = Object.keys(parsed.companies).filter(k => typeof k === 'string' && !['__proto__', 'constructor', 'prototype'].includes(k));

  const mismatchNotes: string[] = [];
  for (const cId of safeKeys) {
    const payloadCompany = parsed.companies[cId] as Partial<Company> | undefined;
    const liveCompany = companies[cId];
    const liveCount = Array.isArray(liveCompany?.ledger) ? (liveCompany.ledger as InvoiceLike[]).length : 0;
    if (!payloadCompany || liveCount === 0) continue;
    const payloadLedger = (payloadCompany as Record<string, unknown>).ledger;
    if (!Array.isArray(payloadLedger)) {
      mismatchNotes.push(`"${payloadCompany.name || cId}" — the backup has no invoices for this company, but the live data has ${liveCount}. Restoring will KEEP the existing ${liveCount} live invoice${liveCount === 1 ? '' : 's'}.`);
    } else if (payloadLedger.length === 0) {
      mismatchNotes.push(`"${payloadCompany.name || cId}" — the backup's ledger for this company is EMPTY, but the live data has ${liveCount}. Restoring will DELETE the ${liveCount} live invoice${liveCount === 1 ? '' : 's'}.`);
    }
  }
  const overwriteNames: string[] = safeKeys
    .filter(cId => companies[cId])
    .map(cId => companies[cId].name);
  const isDestructive = overwriteNames.length > 0 || mismatchNotes.length > 0;

  const basisPersistedFp = companiesFingerprint(await readPersistedCompanies());
  const basisInMemoryFp = companiesFingerprint(companies);

  const guardDeferredConfirm = async (onConfirm: () => void): Promise<void> => {
    const nowFp = companiesFingerprint(await readPersistedCompanies());
    if (nowFp === basisPersistedFp || nowFp === basisInMemoryFp) {
      onConfirm();
      return;
    }
    const abortNote = 'Restore aborted: your live data changed while the confirmation dialog was open (edits from another tab/window would have been lost). Start the restore again to overwrite them.';
    showToast(abortNote, 'error');
    try {
      logAction?.('RESTORE', 'Backup', 'all', sourceLabel, 'Restore aborted by the stale-basis guard: live companies changed while the confirm dialog was open (F3-D24 fix).');
    } catch {  }
  };

  if (mismatchNotes.length > 0) {
    const msg = `Restore warning:\n• ${mismatchNotes.join('\n• ')}\n\nProceed with the restore?`;
    if (confirmAction) {
      confirmAction(msg, () => { void guardDeferredConfirm(() => { void actuallyApply(); }); });
      return { status: 'deferred-confirm' };
    }
    showToast(`Restore warning: ${mismatchNotes[0]}${mismatchNotes.length > 1 ? ` (+${mismatchNotes.length - 1} more)` : ''}`, 'warning');
  }
  return await actuallyApply();

  async function actuallyApply(snapshotConfirmed = false): Promise<BackupRestoreResult> {
    const snapshotSaved = await savePreRestoreSnapshot(companies, parsed.activeCompanyId || '');

    if (!snapshotSaved && isDestructive && !snapshotConfirmed) {
      const msg = 'WARNING: No pre-restore snapshot could be saved — if you continue there will be NO rollback point for this restore. Continue anyway?';
      if (confirmAction) {
        confirmAction(msg, () => { void guardDeferredConfirm(() => { void actuallyApply(true); }); });
        return { status: 'deferred-confirm' };
      }
      showToast('Restore aborted — no pre-restore snapshot could be saved, so a rollback point is impossible. Free up storage / check disk access and try again.', 'error');
      return { status: 'aborted', reason: 'snapshot-unavailable' };
    }

    const mergePayloadCompanies = (base: Record<string, Company>): Record<string, Company> => {
      const mergedFromBase: Record<string, Company> = { ...base };
      safeKeys.forEach(cId => {
        const payloadCompany = parsed.companies[cId] as unknown as Record<string, unknown>;
        const liveLedger = mergedFromBase[cId]?.ledger;
        if (!Array.isArray(payloadCompany.ledger) && Array.isArray(liveLedger)) {
          mergedFromBase[cId] = { ...(payloadCompany as unknown as Company), ledger: liveLedger };
        } else {
          mergedFromBase[cId] = payloadCompany as unknown as Company;
        }
      });
      return mergedFromBase;
    };
    const merged = mergePayloadCompanies(companies);
    setCompanies(prev => mergePayloadCompanies(prev));
    const validActiveId = parsed.activeCompanyId && merged[parsed.activeCompanyId]
      ? parsed.activeCompanyId
      : null;
    if (validActiveId) setActiveCompanyId(validActiveId);

    let kvRestored = 0;
    let kvFailed: string[] = [];
    let fyDropped = 0;
    if (parsed.kv && typeof parsed.kv === 'object') {
      const kvResult = await restoreBackupKv(parsed.kv);
      kvRestored = kvResult.restored;
      kvFailed = kvResult.failed;
      fyDropped = await filterDanglingFyArchiveIndexEntries(parsed.kv);
    }

    let immediatePersistOk = true;
    try {
      await persistRestoredCompaniesImmediately(merged, safeKeys);
    } catch (e) {
      immediatePersistOk = false;
      console.warn('[backupRestore] immediate post-restore persist failed (the debounced writer will retry):', e instanceof Error ? e.message : String(e));
    }

    try {
      if (typeof BroadcastChannel !== 'undefined') {
        const channel = new BroadcastChannel('smartbill_sync');
        channel.postMessage({
          __schema: 1,
          type: 'STATE_UPDATE',
          companies: merged,
          ...(validActiveId ? { activeCompanyId: validActiveId } : {}),
        });
        channel.close();
      }
    } catch {  }

    try {
      logAction?.('RESTORE', 'Backup', 'all', sourceLabel, `Backup restored from ${sourceLabel}${kvRestored > 0 ? ` (+${kvRestored} auxiliary data keys)` : ''}`);
    } catch {  }

    if (parsed.warnings && parsed.warnings.length > 0) {
      showToast(`Backup notes: ${parsed.warnings.join('; ')}`, 'info');
    }
    if (kvFailed.length > 0) {
      showToast(`Restore finished, but ${kvFailed.length} auxiliary data key${kvFailed.length === 1 ? '' : 's'} failed to restore: ${kvFailed.slice(0, 3).join(', ')}${kvFailed.length > 3 ? '…' : ''}`, 'warning');
    }
    if (kvRestored > 0) {
      showToast(`Restored ${kvRestored} auxiliary data key${kvRestored === 1 ? '' : 's'} (expenses, audit log, vouchers…). Reloading the app to refresh those views…`, 'info');
    }
    if (fyDropped > 0) {
      showToast(`Dropped ${fyDropped} financial-year archive index entr${fyDropped === 1 ? 'y' : 'ies'} whose archive data was not included in this backup.`, 'info');
    }
    const result: AppliedRestoreResult = { status: 'applied', overwriteNames, snapshotSaved, kvRestored, kvFailed };
    try { onApplied?.(result); } catch {  }

    if (immediatePersistOk) {
      setTimeout(() => {
        try { window.location.reload(); } catch {  }
      }, 600);
    } else {
      showToast('Restore applied, but saving to disk failed — do not close this tab until your data finishes saving.', 'warning');
    }
    return result;
  }
}

type InvoiceLike = { id?: string };
