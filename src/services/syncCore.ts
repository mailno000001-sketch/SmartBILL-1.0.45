
import type { Company, Invoice, AuditLogEntry } from '@/types';
import { mergeArraysById } from '@/utils';
import { computeAuditEntryHash, AUDIT_GENESIS_PREV_HASH, normalizeAuditLogToAppendOrder, type AuditChainEntry } from '@/utils/scan-audit';

export type SyncStatus =
  | 'disabled'   
  | 'idle'       
  | 'syncing'    
  | 'offline'    
  | 'error';     

export interface SyncBookkeeping {
  deviceId: string;
  localRev: number;
  lastPushAt: number | null;
  lastPullAt: number | null;
  lastRemoteFileId: string | null;
  lastRemoteVersion: string | null;
  lastRemoteChecksum: string | null;
  lastSyncedContentChecksum: string | null;
  pendingChanges: boolean;
}

export interface RemoteSyncFileMeta {
  id: string;
  name: string;
  version: string;
  modifiedTime: string;
  md5Checksum: string;
  size: string;
}

type SyncDecision =
  | 'push-initial'  
  | 'push'          
  | 'pull-apply'    
  | 'merge-push'    
  | 'up-to-date';   

export type SyncOutcome =
  | 'pushed'
  | 'pulled'
  | 'merged'
  | 'up-to-date'
  | 'offline'
  | 'disabled'
  | 'busy'
  | 'error';

export type SyncEvent =
  | { type: 'pushed'; at: number; rev: number; reason: SyncReason }
  | { type: 'pulled'; at: number; companies: number; reason: SyncReason }
  | { type: 'merged'; at: number; companies: number; reason: SyncReason }
  | { type: 'up-to-date'; at: number; reason: SyncReason }
  | { type: 'error'; at: number; phase: 'auth' | 'network' | 'data' | 'unknown'; message: string }
  | { type: 'offline'; at: number };

export type SyncReason = 'launch' | 'manual' | 'poll' | 'local-change' | 'online' | 'focus';

const SYNC_TRACKED_KEYS: ReadonlySet<string> = new Set([
  'smartbill_companies',
  'smartbill_expenses',
  'smartbill_audit_log',
  'smartbill_fy_archive_index',
  'smartbill_2b_recon_state',
]);
const SYNC_TRACKED_PREFIXES: readonly string[] = [
  'smartbill_vouchers_',
  'smartbill_gst_payments_',
  'smartbill_rcm_',
  'smartbill_custom_fields_',
  'smartbill_itc_',
  'smartbill_advance_receipts_',
  'smartbill_fy_archive_',
  'smartbill_irn_',
  'smartbill_eway_',
];

export const INVOICES_STORE_PSEUDO_KEY = 'smartbill:invoices-store';

export function isSyncTrackedKey(key: string): boolean {
  if (typeof key !== 'string' || key.length === 0) return false;
  if (SYNC_TRACKED_KEYS.has(key)) return true;
  for (const p of SYNC_TRACKED_PREFIXES) {
    if (key.startsWith(p)) return true;
  }
  return key === INVOICES_STORE_PSEUDO_KEY;
}

type DirtyListener = (_source: string) => void;
const dirtyListeners = new Set<DirtyListener>();

let remoteApplyDepth = 0;
let pendingDirtyOutsideWindow: string | null = null;

export function beginRemoteApplyWindow(): void {
  remoteApplyDepth++;
}
export function endRemoteApplyWindow(): void {
  remoteApplyDepth = Math.max(0, remoteApplyDepth - 1);
  if (remoteApplyDepth === 0) reEmitPendingDirty();
}
export function isRemoteApplyWindowActive(): boolean {
  return remoteApplyDepth > 0;
}

export function markSyncDataDirtyIfTracked(key: string): void {
  try {
    if (!isSyncTrackedKey(key)) return;
    if (remoteApplyDepth > 0) {
      pendingDirtyOutsideWindow = key;
      return;
    }
    for (const fn of dirtyListeners) {
      try { fn(key); } catch {  }
    }
  } catch {  }
}

export function noteInvoiceStoreWrite(): void {
  markSyncDataDirtyIfTracked(INVOICES_STORE_PSEUDO_KEY);
}

export function subscribeSyncDirty(fn: DirtyListener): () => void {
  dirtyListeners.add(fn);
  return () => { dirtyListeners.delete(fn); };
}

function reEmitPendingDirty(): void {
  if (pendingDirtyOutsideWindow) {
    const k = pendingDirtyOutsideWindow;
    pendingDirtyOutsideWindow = null;
    for (const fn of dirtyListeners) {
      try { fn(k); } catch {  }
    }
  }
}

export function decideSyncAction(
  remoteMeta: RemoteSyncFileMeta | null,
  local: SyncBookkeeping,
  hasLocalData: boolean,
): SyncDecision {
  if (!remoteMeta) {
    return hasLocalData ? 'push-initial' : 'up-to-date';
  }
  if (!hasLocalData) {
    return 'pull-apply';
  }
  const remoteUnchanged =
    (local.lastRemoteVersion !== null && remoteMeta.version === local.lastRemoteVersion) ||
    (local.lastRemoteChecksum !== null && remoteMeta.md5Checksum === local.lastRemoteChecksum);
  const firstContact = local.lastRemoteVersion === null && local.lastRemoteChecksum === null;
  if (remoteUnchanged) {
    return local.pendingChanges ? 'push' : 'up-to-date';
  }
  if (firstContact) return 'merge-push';
  return local.pendingChanges ? 'merge-push' : 'pull-apply';
}

function invoiceWatermark(inv: Invoice & { _rev?: number }): number {
  const rec = inv as unknown as Record<string, unknown>;
  const updatedAt = typeof rec.updatedAt === 'number' ? rec.updatedAt : 0;
  const rev = typeof inv._rev === 'number' ? inv._rev : 0;
  return updatedAt || rev || 0;
}

function companyWatermark(comp: Company | Partial<Company>): number {
  const rec = comp as unknown as Record<string, unknown>;
  if (typeof rec._updatedAt === 'number') return rec._updatedAt;
  if (typeof rec.updatedAt === 'number') return rec.updatedAt;
  return 0;
}

export function mergeLedgersForSync(
  localLedger: Invoice[] | null | undefined,
  remoteLedger: Invoice[] | null | undefined,
  preferRemote = true,
): Invoice[] {
  const map = new Map<string, Invoice & { _rev?: number }>();
  for (const inv of localLedger || []) {
    if (inv && typeof inv.id === 'string' && inv.id) map.set(inv.id, inv as Invoice & { _rev?: number });
  }
  for (const inv of remoteLedger || []) {
    if (!inv || typeof inv.id !== 'string' || !inv.id) continue;
    const existing = map.get(inv.id);
    if (!existing) { map.set(inv.id, inv as Invoice & { _rev?: number }); continue; }
    const localWm = invoiceWatermark(existing);
    const remoteWm = invoiceWatermark(inv as Invoice & { _rev?: number });
    if (remoteWm > localWm || (remoteWm === localWm && preferRemote)) {
      map.set(inv.id, inv as Invoice & { _rev?: number });
    }
  }
  return Array.from(map.values()).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
}

interface MergedCompaniesResult {
  merged: Record<string, Company>;
  mergedInPlace: string[];
  addedFromRemote: string[];
}

export function mergeCompaniesForSync(
  local: Record<string, Company>,
  remote: Record<string, Company>,
): MergedCompaniesResult {
  const merged: Record<string, Company> = { ...local };
  const mergedInPlace: string[] = [];
  const addedFromRemote: string[] = [];
  for (const cId of Object.keys(remote)) {
    if (['__proto__', 'constructor', 'prototype'].includes(cId)) continue;
    const remoteComp = remote[cId];
    if (!remoteComp || typeof remoteComp !== 'object') continue;
    const localComp = merged[cId];
    if (!localComp) {
      merged[cId] = remoteComp;
      addedFromRemote.push(cId);
      continue;
    }
    const localWm = companyWatermark(localComp);
    const remoteWm = companyWatermark(remoteComp);
    const remoteWinsMeta = remoteWm >= localWm;
    const meta = remoteWinsMeta ? remoteComp : localComp;
    merged[cId] = {
      ...meta,
      ledger: mergeLedgersForSync(localComp.ledger, remoteComp.ledger,  true),
      parties: mergeArraysById(localComp.parties, remoteComp.parties) as Company['parties'],
      products: mergeArraysById(localComp.products, remoteComp.products) as Company['products'],
      templates: mergeArraysById(localComp.templates, remoteComp.templates) as Company['templates'],
      _updatedAt: Date.now(),
    } as Company;
    mergedInPlace.push(cId);
  }
  return { merged, mergedInPlace, addedFromRemote };
}

export function mergeKvForSync(
  localKv: Record<string, unknown>,
  remoteKv: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...localKv };
  const RCM_SI_COUNTER_RE = /^smartbill_rcm_si_counter_(.+)$/;
  const RCM_SELF_INVOICES_RE = /^smartbill_rcm_self_invoices_(.+)$/;
  for (const key of Object.keys(remoteKv)) {
    if (['__proto__', 'constructor', 'prototype'].includes(key)) continue;
    const remoteVal = remoteKv[key];
    const localVal = out[key];
    if (RCM_SI_COUNTER_RE.test(key)) {
      const l = typeof localVal === 'number' && Number.isFinite(localVal) ? localVal : null;
      const r = typeof remoteVal === 'number' && Number.isFinite(remoteVal) ? remoteVal : null;
      if (l === null && r === null) continue;
      out[key] = Math.max(l ?? -Infinity, r ?? -Infinity);
      continue;
    }
    if (Array.isArray(remoteVal) && Array.isArray(localVal)) {
      type IdEntity = { id?: string; updatedAt?: number; _rev?: number };
      out[key] = mergeArraysById(localVal as IdEntity[], remoteVal as IdEntity[]);
      continue;
    }
    if (localVal === undefined || localVal === null) {
      out[key] = remoteVal;
      continue;
    }
    if (
      typeof remoteVal === 'object' && !Array.isArray(remoteVal) && remoteVal !== null &&
      typeof localVal === 'object' && !Array.isArray(localVal) && localVal !== null
    ) {
      out[key] = { ...(remoteVal as Record<string, unknown>), ...(localVal as Record<string, unknown>) };
      continue;
    }
  }
  for (const key of Object.keys(out)) {
    const m = RCM_SELF_INVOICES_RE.exec(key);
    if (!m) continue;
    const companyId = m[1];
    const arr = out[key];
    if (!Array.isArray(arr)) continue;
    let maxSeq = 0;
    for (const si of arr) {
      const num = (si as { selfInvoiceNumber?: unknown } | null)?.selfInvoiceNumber;
      if (typeof num !== 'string') continue;
      const seq = /-(\d+)$/.exec(num);
      if (seq) maxSeq = Math.max(maxSeq, parseInt(seq[1], 10));
    }
    if (maxSeq <= 0) continue;
    const counterKey = `smartbill_rcm_si_counter_${companyId}`;
    const current = out[counterKey];
    const cur = typeof current === 'number' && Number.isFinite(current) ? current : 0;
    if (maxSeq > cur) out[counterKey] = maxSeq;
  }
  return out;
}

export async function mergeAuditLogForSync(
  localLog: AuditLogEntry[] | null | undefined,
  remoteLog: AuditLogEntry[] | null | undefined,
): Promise<AuditLogEntry[]> {
  const local = normalizeAuditLogToAppendOrder(
    Array.isArray(localLog) ? (localLog as AuditChainEntry[]) : [],
  ) as AuditChainEntry[];
  const remote = normalizeAuditLogToAppendOrder(
    Array.isArray(remoteLog) ? (remoteLog as AuditChainEntry[]) : [],
  );
  const localIds = new Set(local.map((e) => e && typeof e.id === 'string' ? e.id : '').filter(Boolean));
  const remoteOnly = remote.filter((e) => e && typeof e.id === 'string' && e.id && !localIds.has(e.id));
  if (remoteOnly.length === 0) return local;
  remoteOnly.sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));

  let running = local.length > 0 && typeof local[local.length - 1].hash === 'string' && local[local.length - 1].hash!.length === 64
    ? local[local.length - 1].hash!
    : AUDIT_GENESIS_PREV_HASH;

  const stamp = Date.now();
  const marker: AuditChainEntry = {
    id: `sync-merge-${stamp}-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: stamp,
    action: 'SYNC_MERGE',
    entity: 'AuditLog',
    entityId: 'sync',
    entityName: 'Sync Merge',
    details: `Merged ${remoteOnly.length} audit ${remoteOnly.length === 1 ? 'entry' : 'entries'} from another device; the local chain is preserved and the merged entries were re-linked onto it.`,
    user: 'Owner',
    prevHash: running,
  };
  try {
    marker.hash = await computeAuditEntryHash(running, marker);
    running = marker.hash;
  } catch {
    marker.hash = `INSECURE:fallback:${stamp.toString(36)}:${marker.id.slice(0, 8)}`;
  }

  const appended: AuditChainEntry[] = [];
  for (const entry of remoteOnly) {
    const originalHash = typeof entry.hash === 'string' ? entry.hash : undefined;
    const originalPrevHash = typeof entry.prevHash === 'string' ? entry.prevHash : undefined;
    const relinked: AuditChainEntry = { ...entry, prevHash: running, originalHash, originalPrevHash };
    try {
      relinked.hash = await computeAuditEntryHash(running, relinked);
      running = relinked.hash;
    } catch {
      relinked.hash = `INSECURE:fallback:${stamp.toString(36)}:${(entry.id || '').slice(0, 8)}`;
    }
    appended.push(relinked);
  }

  return [...local, marker, ...appended];
}

export function newDeviceId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {  }
  return 'dev-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
}

export function createInitialBookkeeping(deviceId: string): SyncBookkeeping {
  return {
    deviceId,
    localRev: 0,
    lastPushAt: null,
    lastPullAt: null,
    lastRemoteFileId: null,
    lastRemoteVersion: null,
    lastRemoteChecksum: null,
    lastSyncedContentChecksum: null,
    pendingChanges: false,
  };
}
