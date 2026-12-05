'use client';
 
import React, { useEffect, useRef } from 'react';
import { idb, invoicesStore, registerPendingWrite, markFlushed, flushPendingToIdb, mirrorPendingToLocalStorage, reconcileCrashStash, requestPersistentStorage, logger, flushLogger, buildBackupPayload, collectBackupKv, getLastAutoBackupAt, getBackupPassphrase, saveAutoBackup, isDataEncryptionActive, getDataEncryptionKey, encryptString } from '@/services';
import { encryptedDataExistsAtRest, engageOrphanedCiphertextGuard } from '@/services/idb';
import { readLockConfig } from '@/services/appLock';
import { loadReminderWebhookConfig } from '@/services/reminders';
import type { BackupDirHandle } from '@/services';
import { useDebouncedIdb } from '@/hooks';
import { uuid, getNewInvoice, mergeArraysById } from '@/utils';
import { normalizeAuditLogToAppendOrder } from '@/utils/scan-audit';
import { THEME_ORDER, ALL_THEME_CLASSES, type ThemePref } from '@/utils/theme';
import { LOCAL_STORAGE_KEYS } from '@/constants';
import { SCANNED_DRAFTS_CAP } from '@/constants/scannedDraftsCap';
import { useAppShellStore, KNOWN_TABS } from './useAppShellStore';
import { useAppLockStore } from './useAppLockStore';
import { initGoogleDrive } from './googleDriveService';
import type {
  Company,
  Invoice,
  Party,
  Product,
  ApiKeys,
  GdriveState,
  Expense,
  AuditLogEntry,
} from '@/types';
import type { RecentInvoice, MonthlyRevenue, SearchRecord } from './useAppShellStore';

const SYNC_SCHEMA_VERSION = 1 as const;
const ALLOWED_SYNC_TYPES: ReadonlySet<string> = new Set(['INVOICE_UPDATE', 'STATE_UPDATE']);

type SyncMessage =
  | { __schema: typeof SYNC_SCHEMA_VERSION; type: 'INVOICE_UPDATE'; companyId: string; invoice: unknown; activeCompanyId?: string }
  | { __schema: typeof SYNC_SCHEMA_VERSION; type: 'STATE_UPDATE'; companies: Record<string, unknown>; activeCompanyId?: string };

const isSyncMessage = (d: unknown): d is SyncMessage => {
  if (d === null || typeof d !== 'object') return false;
  const m = d as Record<string, unknown>;
  if (m.__schema !== SYNC_SCHEMA_VERSION) return false;
  if (typeof m.type !== 'string' || !ALLOWED_SYNC_TYPES.has(m.type)) return false;
  if (m.type === 'INVOICE_UPDATE') {
    if (typeof m.companyId !== 'string' || m.companyId.length === 0) return false;
    if (m.invoice === null || typeof m.invoice !== 'object') return false;
    if (m.activeCompanyId !== undefined && typeof m.activeCompanyId !== 'string') return false;
    return true;
  }
  if (m.type === 'STATE_UPDATE') {
    if (m.companies === null || typeof m.companies !== 'object') return false;
    if (m.activeCompanyId !== undefined && typeof m.activeCompanyId !== 'string') return false;
    return true;
  }
  return false;
};

const stampUpdatedAt = (current: Record<string, Company>) => {
  const c2Now = Date.now();
  for (const cid of Object.keys(current)) {
    const comp = current[cid];
    if (!comp) continue;
    if (Array.isArray(comp.parties)) {
      for (const p of comp.parties) if (p && typeof p.updatedAt !== 'number') p.updatedAt = c2Now;
    }
    if (Array.isArray(comp.products)) {
      for (const p of comp.products) if (p && typeof p.updatedAt !== 'number') p.updatedAt = c2Now;
    }
    if (Array.isArray(comp.templates)) {
      for (const t of comp.templates) if (t && typeof t.updatedAt !== 'number') t.updatedAt = c2Now;
    }
  }
};

const downloadEmergencyBackup = async (
  companies: Record<string, Company>,
  activeCompanyId: string,
  showToast?: (_msg: string, _type?: string) => void,
): Promise<void> => {
  if (isDataEncryptionActive() && !getDataEncryptionKey()) {
    console.warn('[usePersistence] emergency backup skipped — the app is locked (sensitive reads unavailable). It re-runs after unlock.');
    showToast?.('The app is locked — unlock it first, then download the emergency backup.', 'warning');
    return;
  }
  try {
    const extras = await collectBackupKv({ includeHeavy: true, includeAttachments: true }).catch(() => undefined);
    const payload = await buildBackupPayload(companies || {}, activeCompanyId, extras);
    const lockOn = isDataEncryptionActive();
    const passphrase = lockOn ? await getBackupPassphrase().catch(() => undefined) : undefined;
    if (lockOn && !passphrase) {
      showToast?.('Backups and the Drive sync file are unencrypted — no backup passphrase is set (Settings → Google Drive).', 'warning');
    }
    const serialized = JSON.stringify(payload);
    const dataToDownload = passphrase ? await encryptString(serialized, passphrase) : serialized;
    const blob = new Blob([dataToDownload], { type: passphrase ? 'application/octet-stream' : 'application/json' });
    const url = URL.createObjectURL(blob);
    const dlNode = document.createElement('a');
    dlNode.setAttribute('href', url);
    dlNode.setAttribute('download', `SmartBILL_Emergency_Backup_${new Date().toISOString().split('T')[0]}.${passphrase ? 'enc' : 'json'}`);
    document.body.appendChild(dlNode); dlNode.click(); dlNode.remove();
    setTimeout(() => URL.revokeObjectURL(url), 200);
  } catch (e) {
    console.error('Emergency backup download failed:', e);
    showToast?.(`Emergency backup download failed: ${e instanceof Error ? e.message : String(e)}`, 'error');
  }
};

interface PersistenceRuntimeSnapshot {
  totalRevenue: number;
  totalOutstanding: number;
  paidCount: number;
  recentInvoices: RecentInvoice[];
  monthlyRevenue: MonthlyRevenue[];
  searchRecords: { built: SearchRecord[] };
  ledgerLength: number;
}

export interface PersistenceContext {
  isAppLoading: boolean;
  setIsAppLoading: React.Dispatch<React.SetStateAction<boolean>>;
  companies: Record<string, Company>;
  setCompanies: React.Dispatch<React.SetStateAction<Record<string, Company>>>;
  activeCompanyId: string;
  setActiveCompanyId: React.Dispatch<React.SetStateAction<string>>;
  apiKeys: ApiKeys;
  setApiKeys: React.Dispatch<React.SetStateAction<ApiKeys>>;
  scannedDrafts: Invoice[];
  setScannedDrafts: React.Dispatch<React.SetStateAction<Invoice[]>>;
  invoice: Invoice;
  setInvoice: React.Dispatch<React.SetStateAction<Invoice>>;
  animationsEnabled: boolean;
  setAnimationsEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  darkMode: boolean;
  setDarkMode: React.Dispatch<React.SetStateAction<boolean>>;
  isSidebarPinned: boolean;
  setIsSidebarPinned: React.Dispatch<React.SetStateAction<boolean>>;
  activeTab: string;
  setActiveTab: React.Dispatch<React.SetStateAction<string>>;
  gdriveState: GdriveState;
  setGdriveState: React.Dispatch<React.SetStateAction<GdriveState>>;
  backupDirHandle: FileSystemDirectoryHandle | null;
  setBackupDirHandle: React.Dispatch<React.SetStateAction<FileSystemDirectoryHandle | null>>;
  needsBackupPermission: boolean;
  setNeedsBackupPermission: React.Dispatch<React.SetStateAction<boolean>>;
  expenses: Expense[];
  setExpenses: React.Dispatch<React.SetStateAction<Expense[]>>;
  auditLog: AuditLogEntry[];
  setAuditLog: React.Dispatch<React.SetStateAction<AuditLogEntry[]>>;
  fyArchives: Array<{ year: string; ledger?: Invoice[]; closedAt?: string; archivedAt?: number; counts?: { invoices: number; expenses: number } }>;
  setFyArchives: React.Dispatch<React.SetStateAction<Array<{ year: string; ledger?: Invoice[]; closedAt?: string; archivedAt?: number; counts?: { invoices: number; expenses: number } }>>>;
  isDirty: boolean;
  activeCompany: Company | undefined;
  runtimeSnapshot: PersistenceRuntimeSnapshot;
  syncChannelRef: React.MutableRefObject<BroadcastChannel | null>;
  auditLogRef: React.MutableRefObject<AuditLogEntry[]>;
  latestCompaniesRef: React.MutableRefObject<Record<string, Company>>;
  latestActiveCompanyIdRef: React.MutableRefObject<string>;
  showToast: (_msg: string, _type?: string, _opts?: { retryAction?: () => void; persistent?: boolean }) => void;
}

export function usePersistence(ctx: PersistenceContext) {
const {
isAppLoading, setIsAppLoading,
companies, setCompanies, activeCompanyId, setActiveCompanyId,
apiKeys, setApiKeys, scannedDrafts, setScannedDrafts, invoice, setInvoice,
animationsEnabled, setAnimationsEnabled, darkMode, setDarkMode,
isSidebarPinned, setIsSidebarPinned, activeTab, setActiveTab,
setGdriveState, setBackupDirHandle,
setNeedsBackupPermission,
backupDirHandle,
expenses, setExpenses,
auditLog, setAuditLog,
fyArchives, setFyArchives, isDirty, activeCompany, runtimeSnapshot, syncChannelRef,
auditLogRef, latestCompaniesRef, latestActiveCompanyIdRef, showToast,
} = ctx;

const appLockStatus = useAppLockStore((s) => s.status);
const appLockVault = useAppLockStore((s) => s.vault);
const dataReadyForLoad = appLockStatus === 'disabled' || (appLockStatus === 'unlocked' && appLockVault === 'open');

useEffect(() => {
  const flush = () => {
    mirrorPendingToLocalStorage();
    if (typeof navigator !== 'undefined' && navigator.locks?.request) {
      try {
        navigator.locks.request('smartbill_flush', () => { void flushPendingToIdb(); });
      } catch {
        void flushPendingToIdb();
      }
    } else {
      void flushPendingToIdb();
    }
    try { void flushLogger(); } catch {  }
  };
  const onVisibilityChange = () => {
    if (document.visibilityState === 'hidden') flush();
  };
  window.addEventListener('beforeunload', flush);
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', onVisibilityChange);
  return () => {
    window.removeEventListener('beforeunload', flush);
    window.removeEventListener('pagehide', flush);
    document.removeEventListener('visibilitychange', onVisibilityChange);
  };
}, []);

useEffect(() => {
const channel = syncChannelRef.current;
if (!channel) return;
try {
const onSyncMessage = (event: MessageEvent) => {
if (event.target !== channel) return;
const d = event.data as unknown;
if (!isSyncMessage(d)) {
logger.warn('Rejected malformed cross-tab sync message', {
module: 'usePersistence',
extra: { type: (d as Record<string, unknown> | null)?.type },
});
return;
}
if (d.type === 'INVOICE_UPDATE') {
if (d.invoice == null) return;
const cId = d.companyId;
if (['__proto__', 'constructor', 'prototype'].includes(cId)) return;
const incomingInvoice = d.invoice as Invoice & { _rev?: number };
const crossTabConflicts: string[] = [];
setCompanies(prev => {
const cur = prev[cId];
if (!cur) {
  logger.warn('Cross-tab INVOICE_UPDATE for unknown company — skipping', { module: 'usePersistence', extra: { cId, invId: incomingInvoice?.id } });
  return prev;
}
      const incInv = incomingInvoice as unknown;
      if (!incInv || typeof incInv !== 'object' || typeof incomingInvoice.id !== 'string' || !Array.isArray(incomingInvoice.items)) {
        logger.warn('Rejected malformed invoice in sync message', { module: 'usePersistence', extra: { id: incomingInvoice?.id } });
        return prev;
      }
      const invRecord = incomingInvoice as unknown as Record<string, unknown>;
      if ('date' in invRecord && typeof invRecord.date !== 'string') {
        logger.warn('Rejected invoice with non-string date in sync message', { module: 'usePersistence', extra: { id: incomingInvoice.id } });
        return prev;
      }
      if (!('date' in invRecord)) {
        logger.warn('Received sync invoice without date field', { module: 'usePersistence', extra: { id: incomingInvoice.id } });
      }
      if ('transactionType' in invRecord && typeof invRecord.transactionType !== 'string') {
        logger.warn('Rejected invoice with non-string transactionType in sync message', { module: 'usePersistence', extra: { id: incomingInvoice.id } });
        return prev;
      }
      if ('_totals' in invRecord) {
        const t = invRecord._totals;
        if (t === null || Array.isArray(t) || typeof t !== 'object') {
          logger.warn('Rejected invoice with malformed _totals in sync message', { module: 'usePersistence', extra: { id: incomingInvoice.id } });
          return prev;
        }
      }
      const ledger = (cur.ledger || []).map((inv: Invoice & { _rev?: number }) => {
  if (inv.id === incomingInvoice.id) {
    const localRev = inv._rev || 0;
    const incomingRev = incomingInvoice._rev || 0;
    if (incomingRev >= localRev) return incomingInvoice;
    crossTabConflicts.push(inv.invoiceNumber || '');
    return inv;
  }
  return inv;
});
if (!ledger.some(inv => inv.id === incomingInvoice.id)) {
  let insertAt = ledger.length;
  for (let i = 0; i < ledger.length; i++) {
    if ((ledger[i].date || '') <= (incomingInvoice.date || '')) { insertAt = i; break; }
  }
  ledger.splice(insertAt, 0, incomingInvoice);
}
return { ...prev, [cId]: { ...cur, ledger, _updatedAt: Date.now() } };
});
if (crossTabConflicts.length > 0) {
  showToast(`Cross-tab conflict: invoice ${crossTabConflicts[0]} was edited in another tab too. Your version was kept.`, 'warning');
}
if (d.activeCompanyId) {
  if (!useAppShellStore.getState().isDirty && latestCompaniesRef.current[d.activeCompanyId]) {
    setActiveCompanyId(d.activeCompanyId);
  }
}
return;
}
if (d.type === 'STATE_UPDATE') {
if (d.companies == null) return;
const incomingCompanies = d.companies as Record<string, Company>;
setCompanies(prev => {
const merged: Record<string, Company> = { ...prev };
Object.keys(incomingCompanies).forEach(cId => {
if (['__proto__', 'constructor', 'prototype'].includes(cId)) return;
if (!merged[cId]) { merged[cId] = incomingCompanies[cId]; }
else {
  const localV = merged[cId]?._v || 0;
  const incomingV = incomingCompanies[cId]?._v || 0;
  if (incomingV >= localV || incomingV === 0) {
    const localLedger = (merged[cId].ledger || []) as Array<Invoice & { _rev?: number }>;
    const incomingLedger = (incomingCompanies[cId].ledger || []) as Array<Invoice & { _rev?: number }>;
    const mergedLedger = [...localLedger];
    incomingLedger.forEach((incInv) => {
      const idx = mergedLedger.findIndex(li => li.id === incInv.id);
      if (idx === -1) {
        mergedLedger.push(incInv);
      } else {
        const localRev = mergedLedger[idx]._rev || 0;
        const incomingRev = incInv._rev || 0;
        if (incomingRev >= localRev) mergedLedger[idx] = incInv;
      }
    });
    merged[cId] = {
      ...merged[cId],
      ...incomingCompanies[cId],
      ledger: mergedLedger,
      parties: mergeArraysById(merged[cId].parties, incomingCompanies[cId].parties),
      products: mergeArraysById(merged[cId].products, incomingCompanies[cId].products),
      templates: mergeArraysById(merged[cId].templates, incomingCompanies[cId].templates),
      _updatedAt: Date.now(),
    };
  }
}
}); return merged;
});
if (d.activeCompanyId) {
  if (!useAppShellStore.getState().isDirty && latestCompaniesRef.current[d.activeCompanyId]) {
    setActiveCompanyId(d.activeCompanyId);
  }
}
}
};
channel.addEventListener('message', onSyncMessage);
return () => {
  channel.removeEventListener('message', onSyncMessage);
  try { channel.close(); } catch {  }
};
} catch (e) {
logger.warn('Failed to register BroadcastChannel message handler', {
module: 'usePersistence',
extra: { error: String(e) },
});
return;
}
}, [syncChannelRef, setActiveCompanyId, setCompanies, showToast, latestCompaniesRef]);

const _invoicesSplitMigratedRef = useRef(false);
const hasLoadedOnceRef = useRef(false);
useEffect(() => {
if (!dataReadyForLoad) return;
if (hasLoadedOnceRef.current) return;
let cancelled = false;
const idleHandles: number[] = [];
const loadData = async () => {
try {
{
  const lockConfig = readLockConfig();
  if (!lockConfig || !lockConfig.enabled) {
    if (await encryptedDataExistsAtRest()) {
      engageOrphanedCiphertextGuard();
      useAppLockStore.getState().setIntegrityBlocked(true);
      setIsAppLoading(false);
      return;
    }
  }
}
await reconcileCrashStash();
if (cancelled) return;
void requestPersistentStorage();
void loadReminderWebhookConfig();
const batch = await idb.getBatch([
'smartbill_companies', 'smartbill_active_company',
'smartbill_api_keys_v2', 'smartbill_api_keys',
'smartbill_scanned_drafts', 'smartbill_active_draft',
'smartbill_animations', 'smartbill_sidebar_pinned',
'smartbill_active_tab', 'smartbill_backup_dir',
'smartbill_expenses',
'smartbill_fy_archive_index',
'smartbill_audit_log',
'smartbill_dark_mode', 'smartbill_gdrive_config',
'smartbill_invoices_split_v1',
]);
if (cancelled) return;
const storedCompanies = batch['smartbill_companies'];
const storedActiveId = batch['smartbill_active_company'] as string | null;
const storedKeysV2 = batch['smartbill_api_keys_v2'] as ApiKeys | null;
const storedKeysV1 = batch['smartbill_api_keys'] as ApiKeys | null;
const storedDrafts = batch['smartbill_scanned_drafts'] as unknown[] | null;
const storedDraft = batch['smartbill_active_draft'] as Partial<Invoice> | null;
const storedAnimations = batch['smartbill_animations'] as boolean | null;
const storedSidebarPinned = batch['smartbill_sidebar_pinned'] as boolean | null;
const storedActiveTab = batch['smartbill_active_tab'] as string | null;
const storedBackupDir = batch['smartbill_backup_dir'] as FileSystemDirectoryHandle | null;
const storedExpenses = batch['smartbill_expenses'] as Expense[] | null;
const storedFyArchives = batch['smartbill_fy_archive_index'] as Array<{ year: string; ledger?: Invoice[]; closedAt?: string; archivedAt?: number; counts?: { invoices: number; expenses: number } }> | null;
const storedAuditLog = batch['smartbill_audit_log'] as AuditLogEntry[] | null;
const storedDarkMode = batch['smartbill_dark_mode'] as boolean | null;
const storedGdrive = batch['smartbill_gdrive_config'] as Partial<GdriveState> | null;
const invoicesSplitMigrated = batch['smartbill_invoices_split_v1'] === true;
const storedKeys = storedKeysV2 || storedKeysV1;
const setSecondaryState = () => {
if (Array.isArray(storedExpenses)) setExpenses(storedExpenses);
if (Array.isArray(storedFyArchives)) setFyArchives(storedFyArchives);
if (Array.isArray(storedAuditLog)) {
  const orderedAuditLog = normalizeAuditLogToAppendOrder(storedAuditLog);
  const hasLegacy = orderedAuditLog.some((e: unknown) => e && typeof e === 'object' && (!(e as AuditLogEntry).hash || !(e as AuditLogEntry).prevHash));
  if (hasLegacy) {
    const migrated = orderedAuditLog.map((e: unknown, idx: number) => {
      if (e && typeof e === 'object' && (!(e as AuditLogEntry).hash || !(e as AuditLogEntry).prevHash)) {
        return { ...(e as AuditLogEntry), hash: (e as AuditLogEntry).hash || `INSECURE_LEGACY_${idx}`, prevHash: (e as AuditLogEntry).prevHash || 'INSECURE_LEGACY' };
      }
      return e as AuditLogEntry;
    });
    setAuditLog(migrated);
    auditLogRef.current = migrated;
  } else {
    setAuditLog(orderedAuditLog);
    auditLogRef.current = orderedAuditLog;
  }
}
};
setSecondaryState();
if (storedCompanies && typeof storedCompanies === 'object' && !Array.isArray(storedCompanies)) {
const storedCompaniesMap = storedCompanies as Record<string, Partial<Company>>;
if (!invoicesSplitMigrated) {
  try {
    const companyIds = Object.keys(storedCompaniesMap);
    for (const cid of companyIds) {
      const src = storedCompaniesMap[cid] || {};
      const inlineLedger = Array.isArray(src.ledger) ? src.ledger : [];
      if (inlineLedger.length > 0) {
        await invoicesStore.saveBatch(inlineLedger as Invoice[], cid);
      }
    }
    await idb.set('smartbill_invoices_split_v1', true);
    _invoicesSplitMigratedRef.current = true;
    console.info(`[idb] invoices split migration complete — ${companyIds.length} companies migrated to the invoices store.`);
  } catch (err) {
    console.warn('[idb] invoices split migration failed (will retry next load):', err);
  }
} else {
  _invoicesSplitMigratedRef.current = true;
}
if (cancelled) return;
const normalizedCompanies: Record<string, Company> = {};
const companyIds = Object.keys(storedCompaniesMap);
const ledgerLoads = await Promise.all(
  companyIds.map(async (cid) => {
    const src = storedCompaniesMap[cid] || {};
    const inlineLedger = Array.isArray(src.ledger) ? src.ledger : [];
    let ledger = inlineLedger;
    try {
      const splitInvoices = await invoicesStore.loadByCompany(cid);
      if (splitInvoices.length > 0) {
        const splitMap = new Map(splitInvoices.map(inv => [inv.id, inv]));
        for (const inv of inlineLedger) {
          if (inv?.id) splitMap.set(inv.id, inv);
        }
        ledger = Array.from(splitMap.values());
      }
    } catch (err) {
      console.warn(`[idb] loadByCompany("${cid}") failed, using inline ledger:`, err);
    }
    return { cid, ledger };
  }),
);
for (const { cid, ledger } of ledgerLoads) {
  const src = storedCompaniesMap[cid] || {};
  normalizedCompanies[cid] = {
    ...src,
    parties: Array.isArray(src.parties) ? src.parties : [],
    products: Array.isArray(src.products) ? src.products : [],
    templates: Array.isArray(src.templates) ? src.templates : [],
    ledger,
    defaultNotes: src.defaultNotes ?? src.bankDetails ?? '',
  } as Company;
}
if (cancelled) return;
setCompanies(normalizedCompanies);
{
  const loadedKeys = Object.keys(normalizedCompanies);
  const validActiveId = (storedActiveId && normalizedCompanies[storedActiveId]) ? storedActiveId : loadedKeys[0];
  setActiveCompanyId(validActiveId);
  if (storedActiveId && !normalizedCompanies[storedActiveId] && loadedKeys.length > 0) {
    console.warn(`[usePersistence] stored active company id "${storedActiveId}" not found in loaded companies — falling back to "${loadedKeys[0]}".`);
  }
}
const draftActiveCompany = normalizedCompanies[storedActiveId as string] || Object.values(normalizedCompanies)[0];
const draftSellerMatchesCompany = (draft: Partial<Invoice>): boolean => {
  const c = draftActiveCompany;
  if (!c) return true; 
  const draftGst = String(draft.sellerGst || '').trim();
  const companyGst = String(c.gstNo || '').trim();
  if (draftGst && companyGst) return draftGst === companyGst;
  if (!draftGst && !companyGst) return true; 
  const draftName = String(draft.sellerName || '').trim();
  const companyName = String(c.name || '').trim();
  if (draftName && companyName) return draftName === companyName;
  return true; 
};
if (storedDraft && typeof storedDraft === 'object' && storedDraft.id && (storedDraft.invoiceNumber || '').length <= 50 && draftSellerMatchesCompany(storedDraft)) {
  setInvoice(storedDraft as Invoice);
} else {
  if (storedDraft && typeof storedDraft === 'object' && storedDraft.id) {
    void idb.delete('smartbill_active_draft'); 
  }
  setInvoice(getNewInvoice(draftActiveCompany));
}
const normalizeEntities = () => {
if (cancelled) return;
setCompanies(prev => {
  const next: Record<string, Company> = {};
  Object.keys(prev).forEach(k => {
    const comp = prev[k];
    if (!comp) { next[k] = comp; return; }
    next[k] = {
      ...comp,
      parties: (comp.parties || []).map((p: Party) => p.id ? p : { ...p, id: uuid() }),
      products: (comp.products || []).map((p: Product) => p.id ? p : { ...p, id: uuid() }),
      ledger: (comp.ledger || []).map((inv: Invoice) => inv.transactionType ? inv : { ...inv, transactionType: 'sale' }),
    };
  });
  return next;
});
};
if (typeof requestIdleCallback === 'function') {
idleHandles.push(requestIdleCallback(normalizeEntities, { timeout: 2000 }));
} else {
setTimeout(normalizeEntities, 100);
}
} else if (storedCompanies !== undefined && storedCompanies !== null) {
  console.warn('[usePersistence] storedCompanies is not an object — resetting to empty. Got:', typeof storedCompanies);
}
if (storedKeys) setApiKeys({
  gemini: Array.isArray(storedKeys.gemini) ? storedKeys.gemini : [],
  mistral: Array.isArray(storedKeys.mistral) ? storedKeys.mistral : [],
  openrouter: Array.isArray((storedKeys as Partial<ApiKeys>).openrouter) ? ((storedKeys as Partial<ApiKeys>).openrouter as string[]) : [],
  groq: Array.isArray((storedKeys as Partial<ApiKeys>).groq) ? ((storedKeys as Partial<ApiKeys>).groq as string[]) : [],
});
if (storedDrafts) setScannedDrafts(storedDrafts as Invoice[]);
if (storedAnimations !== null && storedAnimations !== undefined) setAnimationsEnabled(storedAnimations === true);
if (storedDarkMode !== null && storedDarkMode !== undefined) {
setDarkMode(storedDarkMode === true);
} else {
try { if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) setDarkMode(true); } catch(_e) {  }
}
if (storedGdrive && storedGdrive.clientId) {
const gdriveClientId = storedGdrive.clientId;
setGdriveState((prev: GdriveState) => ({
  ...prev,
  clientId: gdriveClientId,
  autoBackup: storedGdrive.autoBackup || false,
  lastBackup: storedGdrive.lastBackup || null,
  syncEnabled: storedGdrive.syncEnabled === true,
  lastSyncAt: storedGdrive.lastSyncAt ?? null,
  syncStatus: 'disabled',
}));
try { 
 } catch {  }
initGoogleDrive(gdriveClientId).catch((e) => { console.warn('Google Drive init failed:', e instanceof Error ? e.message : String(e)); });
}
if (cancelled) return;
if (storedSidebarPinned !== null && storedSidebarPinned !== undefined) setIsSidebarPinned(storedSidebarPinned === true);
if (storedActiveTab && typeof storedActiveTab === 'string' && KNOWN_TABS.has(storedActiveTab)) { setActiveTab(storedActiveTab); }
if (storedBackupDir) {
  setBackupDirHandle(storedBackupDir);
  const backupDirWithPerms = storedBackupDir as FileSystemDirectoryHandle & {
    queryPermission: (_opts: { mode: string }) => Promise<PermissionState>;
  };
  try {
    backupDirWithPerms.queryPermission({ mode: 'readwrite' }).then((perm: PermissionState) => { if (perm !== 'granted') setNeedsBackupPermission(true); }).catch(() => {  setNeedsBackupPermission(true); });
  } catch(_e) {  }
}
hasLoadedOnceRef.current = true;
} catch (e) { console.error("Failed to load from IndexedDB", e); } finally { setIsAppLoading(false); }
};
loadData();
return () => {
  cancelled = true;
  idleHandles.forEach(h => { try { cancelIdleCallback(h); } catch {  } });
};
}, [auditLogRef, dataReadyForLoad, setActiveCompanyId, setActiveTab, setAnimationsEnabled, setApiKeys, setAuditLog, setBackupDirHandle, setCompanies, setDarkMode, setExpenses, setFyArchives, setGdriveState, setInvoice, setIsAppLoading, setIsSidebarPinned, setNeedsBackupPermission, setScannedDrafts]);

useEffect(() => {
  document.body.classList.toggle('no-animations', !animationsEnabled);
  if (isAppLoading) return;
  idb.set('smartbill_animations', animationsEnabled).catch(() => {  });
}, [animationsEnabled, isAppLoading]);

useEffect(() => {
  if (isAppLoading) return;
  let pref: string | null = null;
  try { pref = localStorage.getItem(LOCAL_STORAGE_KEYS.THEME_PREF); } catch {  }
  if (pref === 'system' && typeof window !== 'undefined' && window.matchMedia) {
    const osDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    if (osDark !== darkMode) { setDarkMode(osDark); return;  }
  }
  if (pref === 'dark' && !darkMode) { setDarkMode(true); return;  }
  if ((pref === 'light' || pref === 'grayscale' || pref === 'ocean' || pref === 'sunset' || pref === 'berry' || pref === 'win98' || pref === 'winxp') && darkMode) {
    setDarkMode(false); return; 
  }
  if (pref !== null && pref !== '' && !THEME_ORDER.includes(pref as ThemePref)) {
    try {
      localStorage.setItem(LOCAL_STORAGE_KEYS.THEME_PREF, 'light');
      pref = 'light';
    } catch {  }
  }
  const html = document.documentElement;
  html.classList.remove(...ALL_THEME_CLASSES, 'theme-colorful', 'theme-ocean', 'theme-sunset', 'theme-berry');
  const classesToAdd: string[] = [];
  if (pref === 'grayscale') classesToAdd.push('grayscale');
  else if (pref === 'win98') classesToAdd.push('theme-win98');
  else if (pref === 'winxp') classesToAdd.push('theme-winxp');
  else if (darkMode) classesToAdd.push('dark');
  html.classList.add(...classesToAdd);
  idb.set('smartbill_dark_mode', darkMode).catch(() => {  });
  try {
    useAppShellStore.getState().registerDarkMode((v) => setDarkMode(v), darkMode);
  } catch (e) {
    console.warn('[usePersistence] registerDarkMode failed (store not yet initialized):', e instanceof Error ? e.message : String(e));
  }
}, [darkMode, isAppLoading, setDarkMode]);

useEffect(() => { if (!isAppLoading) idb.set('smartbill_sidebar_pinned', isSidebarPinned).catch(() => {}); }, [isSidebarPinned, isAppLoading]);

useEffect(() => { if (!isAppLoading) idb.set('smartbill_active_tab', activeTab).catch(() => {}); }, [activeTab, isAppLoading]);

useDebouncedIdb('smartbill_expenses', expenses, isAppLoading, [expenses, isAppLoading], showToast);
useDebouncedIdb('smartbill_fy_archive_index', fyArchives, isAppLoading, [fyArchives, isAppLoading], showToast);
useDebouncedIdb('smartbill_audit_log', auditLog, isAppLoading, [auditLog, isAppLoading], showToast);

useEffect(() => {
useAppShellStore.getState().setRuntime({
activeTab,
companyName: activeCompany?.name || 'My Business',
invoiceCount: runtimeSnapshot.ledgerLength,
totalRevenue: runtimeSnapshot.totalRevenue,
totalOutstanding: runtimeSnapshot.totalOutstanding,
paidCount: runtimeSnapshot.paidCount,
recentInvoices: runtimeSnapshot.recentInvoices,
monthlyRevenue: runtimeSnapshot.monthlyRevenue,
});
}, [runtimeSnapshot.ledgerLength, runtimeSnapshot.totalRevenue, runtimeSnapshot.totalOutstanding, runtimeSnapshot.paidCount, runtimeSnapshot.recentInvoices, runtimeSnapshot.monthlyRevenue, activeTab, activeCompany?.name]);

const paletteOpen = useAppShellStore((s) => s.paletteOpen);
useEffect(() => {
if (!paletteOpen) return;
useAppShellStore.getState().setRuntime({ searchRecords: runtimeSnapshot.searchRecords.built });
}, [paletteOpen, runtimeSnapshot.searchRecords]);

useEffect(() => { useAppShellStore.getState().setRuntime({ isDirty }); }, [isDirty]);

useEffect(() => {
  useAppShellStore.getState().setRuntime({ editorDocType: invoice.transactionType });
}, [invoice.transactionType]);

const companyVersionsRef = useRef<Record<string, number>>({});
const companyRefsRef = useRef<Record<string, unknown>>({});
const migratedRef = useRef(false);
const dailyAutoBackupDoneRef = useRef(false);
useEffect(() => {
if (isAppLoading) return;
const stripLedgerForStorage = _invoicesSplitMigratedRef.current;
const cleanForStorage = (obj: Record<string, Company>) => {
  const out: Record<string, Partial<Company>> = {};
  for (const k of Object.keys(obj)) {
    const { _v, _totals, ledger, ...rest } = (obj[k] || {}) as Company & { _v?: number; _totals?: unknown };
    out[k] = stripLedgerForStorage ? rest : { ...rest, ledger };
  }
  return out;
};
const preCurrent = (latestCompaniesRef.current || {}) as Record<string, Company>;
stampUpdatedAt(preCurrent);
const preCompaniesStamp = registerPendingWrite('smartbill_companies', cleanForStorage(preCurrent));
void preCompaniesStamp; 
const preLedgerStamps: Record<string, number> = {};
if (_invoicesSplitMigratedRef.current) {
  Object.keys(preCurrent).forEach(cid => {
    const comp = preCurrent[cid];
    if (!comp) return;
    const ledger = Array.isArray(comp.ledger) ? comp.ledger : [];
    const lastRef = companyRefsRef.current[cid];
    const lastVer = companyVersionsRef.current[cid];
    const curVer = comp._v || 0;
    if (lastRef === comp && lastVer === curVer && curVer !== 0) return; 
    preLedgerStamps[cid] = registerPendingWrite(
      `smartbill_invoices_${cid}`,
      ledger,
      (payload) => invoicesStore.saveBatch(payload as Invoice[], cid),
    );
  });
}
const maybeRunDailyAutoBackup = () => {
  if (dailyAutoBackupDoneRef.current) return;
  dailyAutoBackupDoneRef.current = true;
  if (isDataEncryptionActive() && !getDataEncryptionKey()) {
    console.info('[usePersistence] 24h auto-backup catch-up skipped — the app is locked.');
    return;
  }
  void (async () => {
    try {
      if (!backupDirHandle) return; 
      const last = await getLastAutoBackupAt();
      const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;
      if (last !== null && Date.now() - last < TWENTY_FOUR_HOURS_MS) return;
      const passphrase = await getBackupPassphrase();
      await saveAutoBackup(backupDirHandle as unknown as BackupDirHandle, latestCompaniesRef.current, passphrase);
    } catch (e) {
      console.warn('[usePersistence] 24h auto-backup catch-up failed:', e instanceof Error ? e.message : String(e));
    }
  })();
};
const timer = setTimeout(() => {
const onQuota = () => showToast("Storage limit reached! Export your data and clear old records (e.g. via Settings → Year-End Archive).", 'error', { persistent: true, retryAction: () => { void downloadEmergencyBackup(latestCompaniesRef.current, latestActiveCompanyIdRef.current, showToast); } });
const current = (latestCompaniesRef.current || {}) as Record<string, Company>;
stampUpdatedAt(current);
const combinedPayload = cleanForStorage(current);
const companiesRegisteredAt = registerPendingWrite('smartbill_companies', combinedPayload);
idb.set('smartbill_companies', combinedPayload).then(() => { markFlushed('smartbill_companies', companiesRegisteredAt); maybeRunDailyAutoBackup(); }).catch(err => {
  if (err && err.name === 'QuotaExceededError') onQuota();
  else console.warn('[idb] companies save failed:', err);
});
if (_invoicesSplitMigratedRef.current) {
  Object.keys(current).forEach(cid => {
    const comp = current[cid];
    const ledger = Array.isArray(comp?.ledger) ? comp.ledger : [];
    const lastRef = companyRefsRef.current[cid];
    const lastVer = companyVersionsRef.current[cid];
    const curVer = comp?._v || 0;
    if (lastRef === comp && lastVer === curVer && curVer !== 0) return;
    comp._v = curVer + 1;
    const companyVersion = comp._v;
    const prevVersion = lastVer;
    const prevRef = lastRef;
    invoicesStore.saveBatch(ledger, cid).then(() => {
      companyVersionsRef.current[cid] = companyVersion;
      companyRefsRef.current[cid] = comp;
      if (preLedgerStamps[cid] !== undefined) {
        markFlushed(`smartbill_invoices_${cid}`, preLedgerStamps[cid]);
      }
    }).catch(err => {
      companyVersionsRef.current[cid] = prevVersion;
      companyRefsRef.current[cid] = prevRef;
      if (err && err.name === 'QuotaExceededError') onQuota();
      else console.warn(`[idb] invoicesStore.saveBatch("${cid}") failed:`, err);
    });
  });
}
if (!migratedRef.current) {
  Object.keys(current).forEach(cid => {
    companyVersionsRef.current[cid] = (current[cid]?._v || 0) + 1;
  });
  migratedRef.current = true;
} else {
  const currentIds = new Set(Object.keys(current));
  const lastIds = new Set(Object.keys(companyVersionsRef.current));
  currentIds.forEach(cid => {
    const companyVersion = current[cid]?._v || 0;
    if (companyVersionsRef.current[cid] === undefined || companyVersionsRef.current[cid] !== companyVersion) {
      companyVersionsRef.current[cid] = companyVersion;
    }
  });
  lastIds.forEach(cid => {
    if (!currentIds.has(cid)) {
      invoicesStore.deleteByCompany(cid).catch(err => { console.warn(`[idb] invoicesStore.deleteByCompany("${cid}") failed:`, err); });
      delete companyVersionsRef.current[cid];
      delete companyRefsRef.current[cid];
    }
  });
}
}, 500);
return () => clearTimeout(timer);
}, [companies, isAppLoading, showToast, latestActiveCompanyIdRef, latestCompaniesRef, backupDirHandle]);

useEffect(() => {
if (isAppLoading) return;
idb.set('smartbill_active_company', activeCompanyId).catch(() => {});
}, [activeCompanyId, isAppLoading]);

useEffect(() => { if (isAppLoading) return; const keysPayload = { gemini: (apiKeys.gemini || []).filter(k => k.trim()), mistral: (apiKeys.mistral || []).filter(k => k.trim()), openrouter: (apiKeys.openrouter || []).filter(k => k.trim()), groq: (apiKeys.groq || []).filter(k => k.trim()) }; const registeredAt = registerPendingWrite('smartbill_api_keys_v2', keysPayload); const timer = setTimeout(() => { idb.set('smartbill_api_keys_v2', keysPayload).then(() => markFlushed('smartbill_api_keys_v2', registeredAt)).catch(err => { if (err && err.name === 'QuotaExceededError') showToast("Storage limit reached! Export your data and clear old records.", 'error', { persistent: true, retryAction: () => { void downloadEmergencyBackup(latestCompaniesRef.current, latestActiveCompanyIdRef.current, showToast); } }); }); }, 300); return () => clearTimeout(timer); }, [apiKeys, isAppLoading, latestActiveCompanyIdRef, latestCompaniesRef, showToast]);

useEffect(() => { if (isAppLoading || !invoice || !invoice.id) return; if (!isDirty) { markFlushed('smartbill_active_draft'); return; }  const registeredAt = registerPendingWrite('smartbill_active_draft', invoice); const timer = setTimeout(() => { idb.set('smartbill_active_draft', invoice).then(() => markFlushed('smartbill_active_draft', registeredAt)).catch(err => { if (err && err.name === 'QuotaExceededError') showToast("Storage limit reached! Export your data and clear old records.", 'error', { persistent: true, retryAction: () => { void downloadEmergencyBackup(latestCompaniesRef.current, latestActiveCompanyIdRef.current, showToast); } }); }); }, 500); return () => clearTimeout(timer); }, [invoice, isAppLoading, isDirty, latestActiveCompanyIdRef, latestCompaniesRef, showToast]);

const scannedDraftsRef = useRef(scannedDrafts);
useEffect(() => { if (isAppLoading) return;
const latestDrafts = scannedDrafts;
scannedDraftsRef.current = latestDrafts;
const flush = () => {
  const toPersist = latestDrafts.length > SCANNED_DRAFTS_CAP ? latestDrafts.slice(-SCANNED_DRAFTS_CAP) : latestDrafts;
  const registeredAt = registerPendingWrite('smartbill_scanned_drafts', toPersist);
  idb.set('smartbill_scanned_drafts', toPersist).then(() => markFlushed('smartbill_scanned_drafts', registeredAt)).catch(err => { if (err && err.name === 'QuotaExceededError') showToast("Storage limit reached! Export your data and clear old records.", 'error', { persistent: true, retryAction: () => { void downloadEmergencyBackup(latestCompaniesRef.current, latestActiveCompanyIdRef.current, showToast); } }); });
};
const timer = setTimeout(flush, 300);
return () => { clearTimeout(timer); };
}, [scannedDrafts, isAppLoading, latestActiveCompanyIdRef, latestCompaniesRef, showToast]);
useEffect(() => () => {
  const latestDrafts = scannedDraftsRef.current;
  if (!latestDrafts || latestDrafts.length === 0) return;
  const toPersist = latestDrafts.length > SCANNED_DRAFTS_CAP ? latestDrafts.slice(-SCANNED_DRAFTS_CAP) : latestDrafts;
  const registeredAt = registerPendingWrite('smartbill_scanned_drafts', toPersist);
  idb.set('smartbill_scanned_drafts', toPersist).then(() => markFlushed('smartbill_scanned_drafts', registeredAt)).catch(() => {  });
}, []);

useEffect(() => {
  if (isAppLoading) return;
  let cancelled = false;
  let quotaWarnShown = false;
  const check = async () => {
    if (cancelled) return;
    try {
      const { estimateStorage } = await import('@/services/idb');
      const est = await estimateStorage();
      if (!est.supported) return; 
      if (est.ratio >= 0.95) {
        if (!quotaWarnShown) {
          showToast(`Storage almost full (${Math.floor(est.ratio * 100)}% of ${Math.floor(est.quota / 1024 / 1024)}MB used). Save may fail — download a backup and clear old records.`, 'error', { persistent: true, retryAction: () => { void downloadEmergencyBackup(latestCompaniesRef.current, latestActiveCompanyIdRef.current, showToast); } });
          quotaWarnShown = true;
        }
      } else if (est.ratio >= 0.80) {
        if (!quotaWarnShown) {
          showToast(`Storage usage at ${Math.floor(est.ratio * 100)}% — consider clearing old records soon.`, 'warning');
          quotaWarnShown = true;
        }
      } else {
        quotaWarnShown = false;
      }
    } catch {  }
  };
  check();
  const id = setInterval(check, 60_000);
  return () => { cancelled = true; clearInterval(id); };
}, [isAppLoading, latestActiveCompanyIdRef, latestCompaniesRef, showToast]);
}
