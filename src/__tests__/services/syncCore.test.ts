import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  INVOICES_STORE_PSEUDO_KEY,
  beginRemoteApplyWindow,
  createInitialBookkeeping,
  decideSyncAction,
  endRemoteApplyWindow,
  isRemoteApplyWindowActive,
  isSyncTrackedKey,
  markSyncDataDirtyIfTracked,
  mergeCompaniesForSync,
  mergeKvForSync,
  mergeLedgersForSync,
  noteInvoiceStoreWrite,
  subscribeSyncDirty,
  type RemoteSyncFileMeta,
  type SyncBookkeeping,
} from '@/services/syncCore';
import type { Company, Invoice } from '@/types';

const meta = (over: Partial<RemoteSyncFileMeta> = {}): RemoteSyncFileMeta => ({
  id: 'sync-file-1',
  name: 'smartbill_sync_current.json',
  version: '8',
  modifiedTime: '2026-01-01T00:00:00Z',
  md5Checksum: 'md5-8',
  size: '1000',
  ...over,
});

const bk = (over: Partial<SyncBookkeeping> = {}): SyncBookkeeping => ({
  ...createInitialBookkeeping('device-A'),
  lastRemoteVersion: '8',
  lastRemoteChecksum: 'md5-8',
  ...over,
});

const invoice = (over: Partial<Invoice> & { id: string; _rev?: number; updatedAt?: number } = {} as Partial<Invoice> & { id: string }): Invoice & { _rev?: number; updatedAt?: number } =>
  ({ id: 'inv-1', date: '2026-01-01', items: [], transactionType: 'sale', ...over } as Invoice & { _rev?: number; updatedAt?: number });

const company = (over: Partial<Company> = {}): Company =>
  ({ id: 'c1', name: 'Test Co', ledger: [], parties: [], products: [], templates: [], ...over } as Company);

describe('isSyncTrackedKey — the "any change anywhere" allowlist', () => {
  it('tracks the core data keys that ride in the sync snapshot', () => {
    expect(isSyncTrackedKey('smartbill_companies')).toBe(true);
    expect(isSyncTrackedKey('smartbill_expenses')).toBe(true);
    expect(isSyncTrackedKey('smartbill_audit_log')).toBe(true);
    expect(isSyncTrackedKey('smartbill_fy_archive_index')).toBe(true);
    expect(isSyncTrackedKey('smartbill_2b_recon_state')).toBe(true);
  });

  it('tracks the per-company prefixes (vouchers, GST payments, RCM, custom fields)', () => {
    expect(isSyncTrackedKey('smartbill_vouchers_c1')).toBe(true);
    expect(isSyncTrackedKey('smartbill_gst_payments_c1')).toBe(true);
    expect(isSyncTrackedKey('smartbill_rcm_paid_ids_c1')).toBe(true);
    expect(isSyncTrackedKey('smartbill_custom_fields_c1')).toBe(true);
  });

  it('tracks the invoices-object-store pseudo key', () => {
    expect(isSyncTrackedKey(INVOICES_STORE_PSEUDO_KEY)).toBe(true);
  });

  it('does NOT track UI prefs, secrets, heavy-only sections or bookkeeping', () => {
    expect(isSyncTrackedKey('smartbill_animations')).toBe(false);
    expect(isSyncTrackedKey('smartbill_dark_mode')).toBe(false);
    expect(isSyncTrackedKey('smartbill_api_keys_v2')).toBe(false);
    expect(isSyncTrackedKey('smartbill_gdrive_config')).toBe(false);
    expect(isSyncTrackedKey('smartbill_sync_state')).toBe(false); 
    expect(isSyncTrackedKey('smartbill_scanned_drafts')).toBe(false); 
    expect(isSyncTrackedKey('smartbill_fy_archive_2025-26')).toBe(true);
    expect(isSyncTrackedKey('smartbill_attachment_x')).toBe(false);
    expect(isSyncTrackedKey('smartbill_active_company')).toBe(false); 
    expect(isSyncTrackedKey('')).toBe(false);
    expect(isSyncTrackedKey('__proto__')).toBe(false);
  });
});

describe('dirty-flag emitter + remote-apply suppression window', () => {
  const listener = vi.fn();
  let unsub: (() => void) | null = null;
  beforeEach(() => {
    listener.mockClear();
    unsub = subscribeSyncDirty(listener);
  });
  afterEach(() => { unsub?.(); });

  it('emits for a tracked key and stays silent for untracked keys', () => {
    markSyncDataDirtyIfTracked('smartbill_expenses');
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith('smartbill_expenses');
    markSyncDataDirtyIfTracked('smartbill_dark_mode');
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('noteInvoiceStoreWrite reports through the pseudo key', () => {
    noteInvoiceStoreWrite();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith(INVOICES_STORE_PSEUDO_KEY);
  });

  it('suppresses writes while the remote-apply window is open, then re-emits ONCE at window close (SYNC-1)', () => {
    beginRemoteApplyWindow();
    expect(isRemoteApplyWindowActive()).toBe(true);
    markSyncDataDirtyIfTracked('smartbill_companies');
    expect(listener).not.toHaveBeenCalled();
    endRemoteApplyWindow();
    expect(isRemoteApplyWindowActive()).toBe(false);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith('smartbill_companies');
    markSyncDataDirtyIfTracked('smartbill_companies');
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('nests the window correctly (depth counted) — suppressed write re-emits only at the OUTERMOST close', () => {
    beginRemoteApplyWindow();
    beginRemoteApplyWindow();
    endRemoteApplyWindow();
    expect(isRemoteApplyWindowActive()).toBe(true); 
    markSyncDataDirtyIfTracked('smartbill_expenses');
    expect(listener).not.toHaveBeenCalled();
    endRemoteApplyWindow();
    expect(isRemoteApplyWindowActive()).toBe(false);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith('smartbill_expenses');
  });

  it('SYNC-1 regression: a tracked write during the window is never silently dropped', () => {
    beginRemoteApplyWindow();
    markSyncDataDirtyIfTracked('smartbill_expenses');
    markSyncDataDirtyIfTracked('smartbill_companies');
    endRemoteApplyWindow();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(['smartbill_companies', 'smartbill_expenses']).toContain(listener.mock.calls[0][0]);
  });

  it('SYNC-1: no suppressed write → window close emits nothing', () => {
    beginRemoteApplyWindow();
    endRemoteApplyWindow();
    expect(listener).not.toHaveBeenCalled();
  });
});

describe('decideSyncAction — the version-check decision matrix', () => {
  it('no remote file: local data becomes the canon (push-initial)', () => {
    expect(decideSyncAction(null, bk(), true)).toBe('push-initial');
  });

  it('no remote file + no local data: nothing to do', () => {
    expect(decideSyncAction(null, bk(), false)).toBe('up-to-date');
  });

  it('empty local device takes whatever Drive has (pull-apply)', () => {
    expect(decideSyncAction(meta(), bk(), false)).toBe('pull-apply');
  });

  it('remote unchanged + clean local → up-to-date', () => {
    expect(decideSyncAction(meta({ version: '8', md5Checksum: 'md5-8' }), bk({ pendingChanges: false }), true)).toBe('up-to-date');
  });

  it('remote unchanged + pending local changes → push', () => {
    expect(decideSyncAction(meta({ version: '8', md5Checksum: 'md5-8' }), bk({ pendingChanges: true }), true)).toBe('push');
  });

  it('remote changed + clean local → pull-apply (local is outdated → adopt remote)', () => {
    expect(decideSyncAction(meta({ version: '9', md5Checksum: 'md5-9' }), bk({ pendingChanges: false }), true)).toBe('pull-apply');
  });

  it('remote changed + pending local → merge-push (both sides changed)', () => {
    expect(decideSyncAction(meta({ version: '9', md5Checksum: 'md5-9' }), bk({ pendingChanges: true }), true)).toBe('merge-push');
  });

  it('FIRST CONTACT: local data + never-synced bookkeeping + changed remote → merge-push, not pull-apply', () => {
    const firstContact = bk({ lastRemoteVersion: null, lastRemoteChecksum: null, pendingChanges: false });
    expect(decideSyncAction(meta({ version: '9', md5Checksum: 'md5-9' }), firstContact, true)).toBe('merge-push');
  });

  it('checksum match alone (version differs) still reads as unchanged', () => {
    expect(decideSyncAction(meta({ version: '99', md5Checksum: 'md5-8' }), bk(), true)).toBe('up-to-date');
  });
});

describe('mergeLedgersForSync — per-invoice union, newest-wins', () => {
  it('unions ledgers by invoice id (local-only + remote-only both survive)', () => {
    const local = [invoice({ id: 'a' }), invoice({ id: 'b' })];
    const remote = [invoice({ id: 'b', _rev: 5 }), invoice({ id: 'c' })];
    const merged = mergeLedgersForSync(local, remote);
    expect(merged.map(i => i.id).sort()).toEqual(['a', 'b', 'c']);
  });

  it('same invoice: higher watermark (updatedAt) wins', () => {
    const local = [invoice({ id: 'a', updatedAt: 100 })];
    const remote = [invoice({ id: 'a', updatedAt: 200 })];
    const merged = mergeLedgersForSync(local, remote);
    expect((merged[0] as { updatedAt?: number }).updatedAt).toBe(200);
  });

  it('same invoice: falls back to _rev when updatedAt is absent', () => {
    const local = [invoice({ id: 'a', _rev: 7 })];
    const remote = [invoice({ id: 'a', _rev: 3 })];
    const merged = mergeLedgersForSync(local, remote);
    expect((merged[0] as { _rev?: number })._rev).toBe(7);
  });

  it('exact tie → remote wins (it passed checksum validation + carries the pusher rev)', () => {
    const local = [invoice({ id: 'a', updatedAt: 100 })];
    const remote = [invoice({ id: 'a', updatedAt: 100 })];
    const merged = mergeLedgersForSync(local, remote);
    expect(merged).toHaveLength(1);
    expect(merged[0]).toBe(remote[0]);
  });

  it('sorts the merged ledger date-desc (matches app convention)', () => {
    const local = [invoice({ id: 'old', date: '2025-01-01' })];
    const remote = [invoice({ id: 'new', date: '2026-06-01' })];
    const merged = mergeLedgersForSync(local, remote);
    expect(merged[0].id).toBe('new');
    expect(merged[1].id).toBe('old');
  });

  it('tolerates null/undefined inputs', () => {
    expect(mergeLedgersForSync(null, undefined)).toEqual([]);
    expect(mergeLedgersForSync(undefined, [invoice({ id: 'a' })])).toHaveLength(1);
  });
});

describe('mergeCompaniesForSync — union by company id', () => {
  it('remote-only companies are added', () => {
    const local: Record<string, Company> = { c1: company() };
    const remote: Record<string, Company> = { c2: company({ id: 'c2', name: 'Remote Co' }) };
    const { merged, addedFromRemote, mergedInPlace } = mergeCompaniesForSync(local, remote);
    expect(Object.keys(merged).sort()).toEqual(['c1', 'c2']);
    expect(addedFromRemote).toEqual(['c2']);
    expect(mergedInPlace).toEqual([]);
  });

  it('company in both: entity arrays always merge (neither side loses additions)', () => {
    const local = { c1: company({ ledger: [invoice({ id: 'inv-local' })], parties: [{ id: 'p1', name: 'Local Party', updatedAt: 100 } as never] }) };
    const remote = { c1: company({ _updatedAt: 200, ledger: [invoice({ id: 'inv-remote' })], parties: [{ id: 'p2', name: 'Remote Party', updatedAt: 100 } as never] }) };
    const { merged } = mergeCompaniesForSync(local, remote);
    expect(merged.c1.ledger.map(i => i.id).sort()).toEqual(['inv-local', 'inv-remote']);
    expect(merged.c1.parties.map(p => p.id).sort()).toEqual(['p1', 'p2']);
  });

  it('company in both: newer _updatedAt wins the metadata fields', () => {
    const local = { c1: company({ _updatedAt: 500, name: 'LOCAL NEWER NAME', gstNo: '' }) };
    const remote = { c1: company({ _updatedAt: 100, name: 'REMOTE OLDER NAME' }) };
    const { merged } = mergeCompaniesForSync(local, remote);
    expect(merged.c1.name).toBe('LOCAL NEWER NAME');
  });

  it('rejects prototype-pollution keys from the remote tree', () => {
    const malicious = { __proto__: null } as unknown as Record<string, Company>;
    const remote = Object.assign(Object.create(null) as Record<string, Company>, { c1: company() });
    const raw: Record<string, Company> = JSON.parse('{"__proto__": {"id": "x"}, "c1": {"id": "c1", "name": "ok"}}');
    void malicious; void remote;
    const { merged } = mergeCompaniesForSync({}, raw);
    expect(Object.keys(merged)).toEqual(['c1']);
  });
});

describe('mergeKvForSync — light kv sections', () => {
  it('arrays of id-bearing objects union newest-wins (expenses)', () => {
    const local = { smartbill_expenses: [{ id: 'e1', amount: 100, updatedAt: 100 }, { id: 'e2', amount: 5 }] };
    const remote = { smartbill_expenses: [{ id: 'e1', amount: 999, updatedAt: 200 }, { id: 'e3', amount: 7 }] };
    const merged = mergeKvForSync(local, remote) as { smartbill_expenses: Array<{ id: string; amount: number }> };
    const byId = new Map(merged.smartbill_expenses.map(e => [e.id, e.amount]));
    expect(byId.get('e1')).toBe(999); 
    expect(byId.get('e2')).toBe(5);   
    expect(byId.get('e3')).toBe(7);   
    expect(merged.smartbill_expenses).toHaveLength(3);
  });

  it('keys missing locally are taken from remote (new sections flow in)', () => {
    const merged = mergeKvForSync({}, { smartbill_rcm_counters_c1: { next: 5 } });
    expect(merged).toEqual({ smartbill_rcm_counters_c1: { next: 5 } });
  });

  it('object values on both sides shallow-merge with LOCAL precedence (v1.0.42 item 1.5); scalars keep local', () => {
    const local = { smartbill_2b_recon_state: { local: true } };
    const remote = { smartbill_2b_recon_state: { remote: true } };
    const merged = mergeKvForSync(local, remote) as { smartbill_2b_recon_state: Record<string, unknown> };
    expect(merged.smartbill_2b_recon_state).toEqual({ local: true, remote: true });
    const conflict = mergeKvForSync(
      { smartbill_2b_recon_state: { k: 'local' } },
      { smartbill_2b_recon_state: { k: 'remote' } },
    ) as { smartbill_2b_recon_state: Record<string, unknown> };
    expect(conflict.smartbill_2b_recon_state.k).toBe('local');
    const scalar = mergeKvForSync({ some_flag: 'local' }, { some_flag: 'remote' }) as { some_flag: string };
    expect(scalar.some_flag).toBe('local');
  });

  it('rejects prototype-pollution keys', () => {
    const raw = JSON.parse('{"__proto__": {"evil": true}, "smartbill_expenses": []}');
    const merged = mergeKvForSync({ safe: 1 }, raw);
    expect(Object.keys(merged)).toContain('safe');
    expect(Object.keys(merged)).not.toContain('__proto__');
  });
});
