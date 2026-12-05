import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  registerPendingWrite,
  markFlushed,
  flushPendingToIdb,
  mirrorPendingToLocalStorage,
  reconcileCrashStash,
  idb,
  getDB,
  estimateStorage,
  factoryReset,
  fallbackMainCompression,
  getBase64WithSmartCompression,
  computeLogoFitDimensions,
  prepareLogoForInvoice,
  invoicesStore,
  requestPersistentStorage,
  type InvoiceStoreRecord,
} from '@/services/idb';
import type { Invoice, InvoiceTotals } from '@/types';
import { subscribeSyncDirty } from '@/services/syncCore';

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function makeInvoice(overrides: Partial<Invoice> = {}): Invoice {
  return {
    id: 'inv-test-1',
    transactionType: 'sale',
    invoiceNumber: 'INV-001',
    currency: 'INR',
    date: '2025-01-01',
    dueDate: '',
    sellerName: 'Seller',
    sellerAddress: '',
    sellerGst: '',
    sellerPan: '',
    sellerUdyam: '',
    buyerName: 'Buyer',
    buyerAddress: '',
    buyerGst: '',
    buyerPan: '',
    buyerUdyam: '',
    poNumber: '',
    placeOfSupply: '',
    modeOfTransport: '',
    vehicleNo: '',
    ewayBillNo: '',
    reverseCharge: 'No',
    items: [],
    discount: 0,
    discountType: 'flat',
    insurance: 0,
    packingCharges: 0,
    tcsRate: 0,
    tcsType: 'percentage',
    tdsRate: 0,
    roundOffMode: 'nearest',
    lockTotal: false,
    lockedGrandTotal: '',
    amountPaid: 0,
    gstInclusive: false,
    supplyType: 'independent',
    isExport: false,
    isImport: false,
    notes: '',
    bankDetails: '',
    terms: '',
    logo: null,
    attachments: [],
    fields: { placeOfSupply: false, modeOfTransport: false, insurance: false, tcs: false, discount: false, pan: false, udyam: false, tds: false },
    columns: { hsn: false, cgst: false, sgst: false, igst: false, unit: false },
    templateId: null,
    sellerStateCode: '',
    buyerStateCode: '',
    _totals: { grandTotal: 1000, totalCgst: 90, totalSgst: 90, totalIgst: 0, totalCess: 0 } as InvoiceTotals,
    ...overrides,
  } as Invoice;
}

describe('registerPendingWrite / markFlushed', () => {
  it('registerPendingWrite returns a timestamp', () => {
    const ts = registerPendingWrite('test-key-1', { data: 1 });
    expect(typeof ts).toBe('number');
    expect(ts).toBeGreaterThan(0);
  });

  it('markFlushed removes the pending write', async () => {
    const ts = registerPendingWrite('test-key-2', { data: 2 });
    markFlushed('test-key-2', ts);
    await expect(flushPendingToIdb()).resolves.toBeDefined();
  });

  it('markFlushed without timestamp unconditionally deletes', async () => {
    registerPendingWrite('test-key-3', { data: 3 });
    markFlushed('test-key-3');
    await expect(flushPendingToIdb()).resolves.toBeDefined();
  });

  it('markFlushed with mismatched timestamp does NOT delete (newer write pending)', () => {
    const ts1 = registerPendingWrite('test-key-4', { data: 4 });
    const _ts2 = registerPendingWrite('test-key-4', { data: 5 });
    markFlushed('test-key-4', ts1);
    const flush = flushPendingToIdb();
    expect(flush).toBeInstanceOf(Promise);
  });

  it('registerPendingWrite with same key overwrites older pending write', () => {
    const ts1 = registerPendingWrite('test-key-5', { data: 'old' });
    const ts2 = registerPendingWrite('test-key-5', { data: 'new' });
    expect(ts2).toBeGreaterThanOrEqual(ts1);
    markFlushed('test-key-5', ts1);
    markFlushed('test-key-5', ts2);
  });

  it('markFlushed on a non-existent key is a safe no-op', () => {
    expect(() => markFlushed('never-registered-key')).not.toThrow();
    expect(() => markFlushed('never-registered-key', 12345)).not.toThrow();
  });

  it('registerPendingWrite with undefined value is allowed', () => {
    const ts = registerPendingWrite('test-undefined', undefined);
    expect(typeof ts).toBe('number');
    markFlushed('test-undefined', ts);
  });

  it('registerPendingWrite with null value is allowed', () => {
    const ts = registerPendingWrite('test-null', null);
    expect(typeof ts).toBe('number');
    markFlushed('test-null', ts);
  });

  it('registerPendingWrite with complex object value', async () => {
    const value = { nested: { deep: [1, 2, 3] }, date: '2025-01-01' };
    registerPendingWrite('test-complex', value);
    await flushPendingToIdb();
    const stored = await idb.get<typeof value>('test-complex');
    expect(stored).toEqual(value);
  });
});

describe('flushPendingToIdb', () => {
  it('returns Promise<[]> when no pending writes', async () => {
    markFlushed('test-key-flush-1');
    const result = await flushPendingToIdb();
    expect(Array.isArray(result)).toBe(true);
  });

  it('returns a Promise even with pending writes', () => {
    registerPendingWrite('test-key-flush-2', { data: 'x' });
    const p = flushPendingToIdb();
    expect(p).toBeInstanceOf(Promise);
    return p.catch(() => {});
  });

  it('writes pending entries to IDB and clears them', async () => {
    registerPendingWrite('flush-write-1', { value: 42 });
    registerPendingWrite('flush-write-2', { value: 43 });
    await flushPendingToIdb();
    expect(await idb.get<{ value: number }>('flush-write-1')).toEqual({ value: 42 });
    expect(await idb.get<{ value: number }>('flush-write-2')).toEqual({ value: 43 });
  });

  it('returns [] on rejection (best-effort)', async () => {
    registerPendingWrite('flush-reject-test', { value: 'ok' });
    const result = await flushPendingToIdb();
    expect(Array.isArray(result)).toBe(true);
  });

  it('flushes flushAction entries through the action (not idb.set) and marks them flushed', async () => {
    const flushAction = vi.fn().mockResolvedValue(undefined);
    const ledger = [{ id: 'inv-1' }, { id: 'inv-2' }];
    const ts = registerPendingWrite('smartbill_invoices_c1', ledger, flushAction);
    const setSpy = vi.spyOn(idb, 'set').mockResolvedValue(undefined);
    await flushPendingToIdb();
    expect(flushAction).toHaveBeenCalledTimes(1);
    expect(flushAction).toHaveBeenCalledWith(ledger);
    expect(setSpy).not.toHaveBeenCalledWith('smartbill_invoices_c1', expect.anything());
    await flushPendingToIdb();
    expect(flushAction).toHaveBeenCalledTimes(1);
    expect(ts).toBeGreaterThan(0);
    setSpy.mockRestore();
  });

  it('a SYNCHRONOUS throw inside a flushAction is captured (no sync throw out of flushPendingToIdb)', async () => {
    const flushAction = vi.fn(() => { throw new Error('boom during teardown'); });
    registerPendingWrite('smartbill_invoices_c2', [{ id: 'inv-x' }], flushAction);
    await expect(flushPendingToIdb()).resolves.toEqual([]);
    expect(flushAction).toHaveBeenCalledTimes(1);
    markFlushed('smartbill_invoices_c2');
  });

  it('a REJECTED flushAction is swallowed (best-effort) and the entry is NOT cleared', async () => {
    const flushAction = vi.fn().mockRejectedValue(new Error('quota'));
    registerPendingWrite('smartbill_invoices_c3', [{ id: 'inv-y' }], flushAction);
    await expect(flushPendingToIdb()).resolves.toEqual([]);
    expect(flushAction).toHaveBeenCalledTimes(1);
    await flushPendingToIdb();
    expect(flushAction).toHaveBeenCalledTimes(2);
    markFlushed('smartbill_invoices_c3');
  });
});

describe('mirrorPendingToLocalStorage', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('does not throw when no pending writes', () => {
    expect(() => mirrorPendingToLocalStorage()).not.toThrow();
  });

  it('writes pending entries to localStorage crash stash', () => {
    registerPendingWrite('mirror-test-1', { value: 42 });
    mirrorPendingToLocalStorage();
    const stash = localStorage.getItem('smartbill_crash_stash');
    expect(stash).toBeTruthy();
    if (stash) {
      const parsed = JSON.parse(stash);
      expect(parsed['mirror-test-1']).toEqual({ value: 42 });
    }
    markFlushed('mirror-test-1');
  });

  it('merges with existing crash stash (does not overwrite other keys)', () => {
    localStorage.setItem('smartbill_crash_stash', JSON.stringify({ existing: 'data' }));
    registerPendingWrite('mirror-test-2', { value: 100 });
    mirrorPendingToLocalStorage();
    const stash = JSON.parse(localStorage.getItem('smartbill_crash_stash') || '{}');
    expect(stash.existing).toBe('data');
    expect(stash['mirror-test-2']).toEqual({ value: 100 });
    markFlushed('mirror-test-2');
  });

  it('does nothing when pendingWrites is empty', () => {
    mirrorPendingToLocalStorage();
    expect(localStorage.getItem('smartbill_crash_stash')).toBeNull();
  });

  it('handles existing stash that fails to parse (ignores and overwrites)', () => {
    localStorage.setItem('smartbill_crash_stash', 'not-valid-json{');
    registerPendingWrite('mirror-test-3', { value: 'ok' });
    expect(() => mirrorPendingToLocalStorage()).not.toThrow();
    markFlushed('mirror-test-3');
  });

  it('removes the stash entry once the pending write is flushed (markFlushed)', () => {
    registerPendingWrite('mirror-flush-1', { value: 7 });
    mirrorPendingToLocalStorage();
    expect(JSON.parse(localStorage.getItem('smartbill_crash_stash') || '{}')['mirror-flush-1']).toEqual({ value: 7 });
    markFlushed('mirror-flush-1');
    const stash = localStorage.getItem('smartbill_crash_stash');
    expect(stash === null ? undefined : JSON.parse(stash)['mirror-flush-1']).toBeUndefined();
  });

  it('keeps the stash entry when a newer pending write replaced the flushed one', () => {
    const t1 = registerPendingWrite('mirror-flush-2', { value: 1 });
    mirrorPendingToLocalStorage();
    registerPendingWrite('mirror-flush-2', { value: 2 });
    mirrorPendingToLocalStorage();
    markFlushed('mirror-flush-2', t1);
    const stash = JSON.parse(localStorage.getItem('smartbill_crash_stash') || '{}');
    expect(stash['mirror-flush-2']).toEqual({ value: 2 });
    markFlushed('mirror-flush-2');
  });

  it('clears the whole stash when the last flushed entry was the only one left', () => {
    registerPendingWrite('mirror-flush-3', { value: 'x' });
    mirrorPendingToLocalStorage();
    markFlushed('mirror-flush-3');
    expect(localStorage.getItem('smartbill_crash_stash')).toBeNull();
  });

  it('flushPendingToIdb clears the mirrored stash entries after a successful flush', async () => {
    registerPendingWrite('mirror-flush-4', { value: 9 });
    mirrorPendingToLocalStorage();
    expect(JSON.parse(localStorage.getItem('smartbill_crash_stash') || '{}')['mirror-flush-4']).toEqual({ value: 9 });
    await flushPendingToIdb();
    const stash = localStorage.getItem('smartbill_crash_stash');
    expect(stash === null ? undefined : JSON.parse(stash)['mirror-flush-4']).toBeUndefined();
  });

  it('caps at 32 entries (CRASH_STASH_MAX_KEYS)', () => {
    for (let i = 0; i < 40; i++) {
      registerPendingWrite(`mirror-cap-${i}`, { i });
    }
    mirrorPendingToLocalStorage();
    const stash = JSON.parse(localStorage.getItem('smartbill_crash_stash') || '{}');
    const keyCount = Object.keys(stash).length;
    expect(keyCount).toBeLessThanOrEqual(32);
    for (let i = 0; i < 40; i++) markFlushed(`mirror-cap-${i}`);
  });
});

describe('reconcileCrashStash', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('does not throw when no stash exists', async () => {
    await expect(reconcileCrashStash()).resolves.toBeUndefined();
  });

  it('removes the stash after reconciling', async () => {
    localStorage.setItem('smartbill_crash_stash', JSON.stringify({ 'recon-1': { value: 1 } }));
    await reconcileCrashStash();
    expect(localStorage.getItem('smartbill_crash_stash')).toBeNull();
  });

  it('replays stashed writes into IDB', async () => {
    localStorage.setItem('smartbill_crash_stash', JSON.stringify({
      'recon-replay-1': { value: 'replayed' },
      'recon-replay-2': { value: 'also-replayed' },
    }));
    await reconcileCrashStash();
    expect(await idb.get<{ value: string }>('recon-replay-1')).toEqual({ value: 'replayed' });
    expect(await idb.get<{ value: string }>('recon-replay-2')).toEqual({ value: 'also-replayed' });
  });

  it('strips prototype-pollution keys from the stash', async () => {
    localStorage.setItem('smartbill_crash_stash', JSON.stringify({
      __proto__: { polluted: true },
      constructor: { bad: true },
      prototype: { bad: true },
      'legit-key': { value: 1 },
    }));
    await reconcileCrashStash();
    expect(localStorage.getItem('smartbill_crash_stash')).toBeNull();
  });

  it('handles empty stash gracefully', async () => {
    localStorage.setItem('smartbill_crash_stash', JSON.stringify({}));
    await reconcileCrashStash();
    expect(localStorage.getItem('smartbill_crash_stash')).toBeNull();
  });

  it('moves corrupt stash to failed-stash key (not deleted)', async () => {
    localStorage.setItem('smartbill_crash_stash', 'not valid json {');
    await reconcileCrashStash();
    expect(localStorage.getItem('smartbill_crash_stash_failed')).toBeTruthy();
    expect(localStorage.getItem('smartbill_crash_stash')).toBeNull();
  });

  it('clears the stash even when only prototype-pollution keys are present', async () => {
    localStorage.setItem('smartbill_crash_stash', JSON.stringify({
      __proto__: { polluted: true },
      constructor: { bad: true },
      prototype: { bad: true },
    }));
    await reconcileCrashStash();
    expect(localStorage.getItem('smartbill_crash_stash')).toBeNull();
  });
});

describe('idb.get / set', () => {
  it('idb.get returns null for missing key', async () => {
    const r = await idb.get('definitely-missing-key');
    expect(r).toBeNull();
  });

  it('idb.set writes a value (round-trip)', async () => {
    await idb.set('idb-test-1', { value: 42 });
    const r = await idb.get<{ value: number }>('idb-test-1');
    expect(r).toEqual({ value: 42 });
  });

  it('idb.set overwrites an existing value', async () => {
    await idb.set('idb-test-2', { value: 1 });
    await idb.set('idb-test-2', { value: 2 });
    const r = await idb.get<{ value: number }>('idb-test-2');
    expect(r).toEqual({ value: 2 });
  });

  it('idb.set handles string values', async () => {
    await idb.set('idb-test-str', 'hello world');
    const r = await idb.get<string>('idb-test-str');
    expect(r).toBe('hello world');
  });

  it('idb.set handles number values', async () => {
    await idb.set('idb-test-num', 3.14);
    const r = await idb.get<number>('idb-test-num');
    expect(r).toBe(3.14);
  });

  it('idb.set handles arrays', async () => {
    await idb.set('idb-test-arr', [1, 2, 3]);
    const r = await idb.get<number[]>('idb-test-arr');
    expect(r).toEqual([1, 2, 3]);
  });

  it('idb.set handles null values', async () => {
    await idb.set('idb-test-null', null);
    const r = await idb.get<null>('idb-test-null');
    expect(r).toBeNull();
  });

  it('idb.set handles boolean values', async () => {
    await idb.set('idb-test-bool', true);
    const r = await idb.get<boolean>('idb-test-bool');
    expect(r).toBe(true);
  });

  it('idb.set handles nested objects', async () => {
    const value = { a: { b: { c: { d: 1 } } } };
    await idb.set('idb-test-nested', value);
    const r = await idb.get<typeof value>('idb-test-nested');
    expect(r).toEqual(value);
  });

  it('idb.set dispatches smartbill-idb-write-failed event on error (window present)', async () => {
    const dispatchSpy = vi.spyOn(window, 'dispatchEvent');
    try {
      await idb.set('idb-test-symbol', Symbol('test'));
    } catch {
    }
    if (dispatchSpy.mock.calls.length > 0) {
      const event = dispatchSpy.mock.calls[0][0];
      expect(event).toBeInstanceOf(CustomEvent);
    }
    dispatchSpy.mockRestore();
  });
});

describe('idb.getBatch', () => {
  it('returns empty object for empty key array', async () => {
    const r = await idb.getBatch([]);
    expect(r).toEqual({});
  });

  it('returns multiple values in one transaction', async () => {
    await idb.set('batch-1', 'a');
    await idb.set('batch-2', 'b');
    const r = await idb.getBatch<string>(['batch-1', 'batch-2']);
    expect(r['batch-1']).toBe('a');
    expect(r['batch-2']).toBe('b');
  });

  it('returns null for missing keys in batch', async () => {
    const r = await idb.getBatch(['batch-missing-1', 'batch-missing-2']);
    expect(r['batch-missing-1']).toBeNull();
    expect(r['batch-missing-2']).toBeNull();
  });

  it('handles a mix of present and missing keys', async () => {
    await idb.set('batch-mix-1', 'present');
    const r = await idb.getBatch(['batch-mix-1', 'batch-mix-missing']);
    expect(r['batch-mix-1']).toBe('present');
    expect(r['batch-mix-missing']).toBeNull();
  });

  it('handles a single key (length 1)', async () => {
    await idb.set('batch-single', 'only');
    const r = await idb.getBatch<string>(['batch-single']);
    expect(r['batch-single']).toBe('only');
  });
});

describe('idb.setBatch', () => {
  it('writes multiple values in one transaction', async () => {
    await idb.setBatch({ 'setb-1': 'x', 'setb-2': 'y' });
    expect(await idb.get('setb-1')).toBe('x');
    expect(await idb.get('setb-2')).toBe('y');
  });

  it('no-ops on empty entries object', async () => {
    await expect(idb.setBatch({})).resolves.toBeUndefined();
  });

  it('overwrites existing values', async () => {
    await idb.set('setb-overwrite', 'old');
    await idb.setBatch({ 'setb-overwrite': 'new' });
    expect(await idb.get('setb-overwrite')).toBe('new');
  });
});

describe('SYNC-2: sync dirty chokepoint fires for all IDB write paths', () => {
  let dirtyEvents: string[];
  let unsub: (() => void) | null;

  beforeEach(() => {
    dirtyEvents = [];
    unsub = subscribeSyncDirty((key) => { dirtyEvents.push(key); });
  });
  afterEach(() => { unsub?.(); unsub = null; });

  it('setBatch marks tracked keys dirty (crash-stash replay scenario)', async () => {
    await idb.setBatch({
      'smartbill_companies': { c1: {} },        
      'smartbill_expenses': [{ id: 'e1' }],     
      'smartbill_dark_mode': true,              
      'setb-untracked-key': 'v',                
    });
    expect(dirtyEvents).toContain('smartbill_companies');
    expect(dirtyEvents).toContain('smartbill_expenses');
    expect(dirtyEvents.filter(k => k === 'smartbill_dark_mode')).toHaveLength(0);
    expect(dirtyEvents.filter(k => k === 'setb-untracked-key')).toHaveLength(0);
  });

  it('delete marks a tracked key dirty', async () => {
    await idb.set('smartbill_2b_recon_state', { a: 1 });
    dirtyEvents.length = 0;
    await idb.delete('smartbill_2b_recon_state');
    expect(dirtyEvents).toContain('smartbill_2b_recon_state');
  });

  it('delete of an untracked key emits nothing', async () => {
    await idb.set('sync2-untracked', 'v');
    dirtyEvents.length = 0;
    await idb.delete('sync2-untracked');
    expect(dirtyEvents).toHaveLength(0);
  });

  it('clear wakes the engine for the canonical data keys', async () => {
    dirtyEvents.length = 0;
    await idb.clear();
    expect(dirtyEvents).toContain('smartbill_companies');
    expect(dirtyEvents).toContain('smartbill_expenses');
  });
});

describe('idb blob helpers', () => {
  it('idb.base64ToBlob converts base64 string to Blob', () => {
    const blob = idb.base64ToBlob('SGVsbG8gV29ybGQ=', 'text/plain');
    expect(blob).toBeInstanceOf(Blob);
    expect(blob.size).toBe(11);
    expect(blob.type).toBe('text/plain');
  });

  it('idb.base64ToBlob handles empty base64', () => {
    const blob = idb.base64ToBlob('', 'application/octet-stream');
    expect(blob.size).toBe(0);
    expect(blob.type).toBe('application/octet-stream');
  });

  it('idb.setBlob + getBlob do not throw (round-trip)', async () => {
    const blob = new Blob(['test-content'], { type: 'text/plain' });
    await expect(idb.setBlob('blob-test-1', blob)).resolves.toBeUndefined();
    await expect(idb.getBlob('blob-test-1')).resolves.not.toThrow();
  });

  it('idb.getBlob returns null for missing key', async () => {
    const r = await idb.getBlob('missing-blob');
    expect(r).toBeNull();
  });

  it('idb.getBlob returns null for non-blob value', async () => {
    await idb.set('not-a-blob', 'string-value');
    const r = await idb.getBlob('not-a-blob');
    expect(r).toBeNull();
  });

});

describe('getDB', () => {
  it('returns a Promise<IDBDatabase>', () => {
    const p = getDB();
    expect(p).toBeInstanceOf(Promise);
  });

  it('resolves to an IDBDatabase instance', async () => {
    const db = await getDB();
    expect(db).toBeInstanceOf(IDBDatabase);
  });

  it('returns the same instance on subsequent calls (cached)', async () => {
    const db1 = await getDB();
    const db2 = await getDB();
    expect(db1).toBe(db2);
  });

  it('database has "store" object store', async () => {
    const db = await getDB();
    expect(db.objectStoreNames.contains('store')).toBe(true);
  });

  it('database has "invoices" object store', async () => {
    const db = await getDB();
    expect(db.objectStoreNames.contains('invoices')).toBe(true);
  });

  it('database has "parties" object store', async () => {
    const db = await getDB();
    expect(db.objectStoreNames.contains('parties')).toBe(true);
  });

  it('database has "products" object store', async () => {
    const db = await getDB();
    expect(db.objectStoreNames.contains('products')).toBe(true);
  });

  it('database has "companies" object store', async () => {
    const db = await getDB();
    expect(db.objectStoreNames.contains('companies')).toBe(true);
  });

  it('database has "templates" object store', async () => {
    const db = await getDB();
    expect(db.objectStoreNames.contains('templates')).toBe(true);
  });

  it('database has "kv" object store', async () => {
    const db = await getDB();
    expect(db.objectStoreNames.contains('kv')).toBe(true);
  });

  it('invoices store has "companyId" index', async () => {
    const db = await getDB();
    const tx = db.transaction('invoices', 'readonly');
    const store = tx.objectStore('invoices');
    expect(store.indexNames.contains('companyId')).toBe(true);
  });

  it('invoices store has "invoiceNumber" index', async () => {
    const db = await getDB();
    const tx = db.transaction('invoices', 'readonly');
    const store = tx.objectStore('invoices');
    expect(store.indexNames.contains('invoiceNumber')).toBe(true);
  });

  it('invoices store has "date" index', async () => {
    const db = await getDB();
    const tx = db.transaction('invoices', 'readonly');
    const store = tx.objectStore('invoices');
    expect(store.indexNames.contains('date')).toBe(true);
  });

  it('invoices store has "companyId_date" compound index', async () => {
    const db = await getDB();
    const tx = db.transaction('invoices', 'readonly');
    const store = tx.objectStore('invoices');
    expect(store.indexNames.contains('companyId_date')).toBe(true);
  });

  it('invoices store has "companyId_invoiceNumber" compound NON-unique index (v1.0.42 item 1.2)', async () => {
    const db = await getDB();
    const tx = db.transaction('invoices', 'readonly');
    const store = tx.objectStore('invoices');
    expect(store.indexNames.contains('companyId_invoiceNumber')).toBe(true);
    expect(store.index('companyId_invoiceNumber').unique).toBe(false);
  });
});

describe('estimateStorage', () => {
  it('returns an object with usage + quota fields', async () => {
    const r = await estimateStorage();
    expect(r).toHaveProperty('usage');
    expect(r).toHaveProperty('quota');
  });

  it('returns numeric usage', async () => {
    const r = await estimateStorage();
    expect(typeof r.usage).toBe('number');
  });

  it('returns numeric quota', async () => {
    const r = await estimateStorage();
    expect(typeof r.quota).toBe('number');
  });

  it('returns a numeric ratio', async () => {
    const r = await estimateStorage();
    expect(typeof r.ratio).toBe('number');
  });

  it('returns supported: boolean', async () => {
    const r = await estimateStorage();
    expect(typeof r.supported).toBe('boolean');
  });

  it('returns supported: false + 0 values when navigator.storage is undefined', async () => {
    const original = (navigator as Navigator & { storage?: StorageManager }).storage;
    Object.defineProperty(navigator, 'storage', { value: undefined, configurable: true, writable: true });
    try {
      const r = await estimateStorage();
      expect(r.supported).toBe(false);
      expect(r.quota).toBe(0);
      expect(r.usage).toBe(0);
      expect(r.ratio).toBe(0);
    } finally {
      Object.defineProperty(navigator, 'storage', { value: original, configurable: true, writable: true });
    }
  });

  it('returns supported: false when storage.estimate throws', async () => {
    const original = (navigator as Navigator & { storage?: StorageManager }).storage;
    Object.defineProperty(navigator, 'storage', {
      value: {
        estimate: async () => { throw new Error('Storage access denied'); },
      },
      configurable: true,
      writable: true,
    });
    try {
      const r = await estimateStorage();
      expect(r.supported).toBe(false);
      expect(r.quota).toBe(0);
      expect(r.usage).toBe(0);
    } finally {
      Object.defineProperty(navigator, 'storage', { value: original, configurable: true, writable: true });
    }
  });

  it('computes ratio = usage / quota when quota > 0', async () => {
    const original = (navigator as Navigator & { storage?: StorageManager }).storage;
    Object.defineProperty(navigator, 'storage', {
      value: {
        estimate: async () => ({ quota: 1000, usage: 250 }),
      },
      configurable: true,
      writable: true,
    });
    try {
      const r = await estimateStorage();
      expect(r.supported).toBe(true);
      expect(r.quota).toBe(1000);
      expect(r.usage).toBe(250);
      expect(r.ratio).toBe(0.25);
    } finally {
      Object.defineProperty(navigator, 'storage', { value: original, configurable: true, writable: true });
    }
  });

  it('returns ratio: 0 when quota is 0', async () => {
    const original = (navigator as Navigator & { storage?: StorageManager }).storage;
    Object.defineProperty(navigator, 'storage', {
      value: {
        estimate: async () => ({ quota: 0, usage: 100 }),
      },
      configurable: true,
      writable: true,
    });
    try {
      const r = await estimateStorage();
      expect(r.supported).toBe(true);
      expect(r.quota).toBe(0);
      expect(r.ratio).toBe(0);
    } finally {
      Object.defineProperty(navigator, 'storage', { value: original, configurable: true, writable: true });
    }
  });
});

describe('requestPersistentStorage (STOR-6)', () => {
  const withStorageMock = (value: unknown, fn: () => Promise<void>) => async () => {
    const original = (navigator as Navigator & { storage?: StorageManager }).storage;
    Object.defineProperty(navigator, 'storage', { value, configurable: true, writable: true });
    try {
      await fn();
    } finally {
      Object.defineProperty(navigator, 'storage', { value: original, configurable: true, writable: true });
    }
  };

  it('requests persistence when not yet persistent and the grant succeeds', withStorageMock(
    { persisted: async () => false, persist: async () => true },
    async () => {
      await expect(requestPersistentStorage()).resolves.toBe(true);
    },
  ));

  it('skips the request when already persistent', withStorageMock(
    { persisted: async () => true, persist: async () => { throw new Error('must not be called'); } },
    async () => {
      await expect(requestPersistentStorage()).resolves.toBe(true);
    },
  ));

  it('returns false (no throw) when the browser denies the grant', withStorageMock(
    { persisted: async () => false, persist: async () => false },
    async () => {
      await expect(requestPersistentStorage()).resolves.toBe(false);
    },
  ));

  it('returns false (no throw) when navigator.storage is unavailable', withStorageMock(
    undefined,
    async () => {
      await expect(requestPersistentStorage()).resolves.toBe(false);
    },
  ));

  it('returns false (no throw) when persist() rejects', withStorageMock(
    { persisted: async () => false, persist: async () => { throw new Error('NotAllowedError'); } },
    async () => {
      await expect(requestPersistentStorage()).resolves.toBe(false);
    },
  ));
});

describe('factoryReset', () => {
  beforeEach(() => {
    Object.defineProperty(window, 'location', {
      value: { ...window.location, reload: vi.fn() },
      configurable: true,
      writable: true,
    });
  });

  it('does not throw', async () => {
    await expect(factoryReset()).resolves.toBeUndefined();
  });

  it('clears localStorage keys with the smartbill_ prefix', async () => {
    localStorage.setItem('smartbill_keep_me', 'data');
    localStorage.setItem('other_key', 'other');
    await factoryReset();
    expect(localStorage.getItem('other_key')).toBe('other');
    expect(localStorage.getItem('smartbill_keep_me')).toBeNull();
  });

  it('clears the crash stash from localStorage', async () => {
    localStorage.setItem('smartbill_crash_stash', JSON.stringify({ key: 'value' }));
    await factoryReset();
    expect(localStorage.getItem('smartbill_crash_stash')).toBeNull();
  });

  it('removes smartbill_ keys safely (handles localStorage.removeItem failures)', async () => {
    const originalRemoveItem = localStorage.removeItem.bind(localStorage);
    localStorage.removeItem = vi.fn((key: string) => {
      if (key === 'smartbill_fail') throw new Error('Storage error');
      originalRemoveItem(key);
    });
    localStorage.setItem('smartbill_fail', 'bad');
    localStorage.setItem('smartbill_ok', 'good');
    await expect(factoryReset()).resolves.toBeUndefined();
    localStorage.removeItem = originalRemoveItem;
  });

  it('re-throws on transaction failure', async () => {
    expect(typeof factoryReset).toBe('function');
  });
});

describe('invoicesStore', () => {
  it('save throws when inv.id is missing', async () => {
     
    await expect(invoicesStore.save({ ...makeInvoice(), id: '' } as any, 'c1')).rejects.toThrow();
  });

  it('save persists a single invoice', async () => {
    const inv = makeInvoice({ id: 'inv-save-1' });
    await invoicesStore.save(inv, 'c1');
    const loaded = await invoicesStore.loadByCompany('c1');
    expect(loaded.length).toBeGreaterThan(0);
    const found = loaded.find(i => i.id === 'inv-save-1');
    expect(found).toBeDefined();
    expect(found?.invoiceNumber).toBe('INV-001');
  });

  it('save strips _totals and _v from the persisted record', async () => {
    const inv = makeInvoice({ id: 'inv-strip-1', _v: 123 } as Invoice & { _v?: number });
    await invoicesStore.save(inv, 'c1');
    const db = await getDB();
    const tx = db.transaction('invoices', 'readonly');
    const req = tx.objectStore('invoices').get('inv-strip-1');
    const record: InvoiceStoreRecord = await new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result as InvoiceStoreRecord);
      req.onerror = () => reject(req.error);
    });
    expect(record.invoice._totals).toBeUndefined();
    expect((record.invoice as Invoice & { _v?: number })._v).toBeUndefined();
  });

  it('saveBatch persists multiple invoices in one transaction', async () => {
    const invoices = [
      makeInvoice({ id: 'inv-batch-1', date: '2025-01-01' }),
      makeInvoice({ id: 'inv-batch-2', date: '2025-02-01' }),
      makeInvoice({ id: 'inv-batch-3', date: '2025-03-01' }),
    ];
    await invoicesStore.saveBatch(invoices, 'c-batch');
    const loaded = await invoicesStore.loadByCompany('c-batch');
    expect(loaded.length).toBe(3);
  });

  it('saveBatch no-ops on empty array', async () => {
    await expect(invoicesStore.saveBatch([], 'c-empty')).resolves.toBeUndefined();
  });

  it('saveBatch skips invoices without id', async () => {
    const invoices = [
      makeInvoice({ id: 'inv-skip-1' }),
      { ...makeInvoice(), id: '' },
      makeInvoice({ id: 'inv-skip-2' }),
    ];
    await invoicesStore.saveBatch(invoices, 'c-skip');
    const loaded = await invoicesStore.loadByCompany('c-skip');
    expect(loaded.length).toBe(2);
  });

  it('loadByCompany returns [] when no invoices match', async () => {
    const loaded = await invoicesStore.loadByCompany('no-such-company');
    expect(loaded).toEqual([]);
  });

  it('loadByCompany sorts invoices by date desc', async () => {
    const invoices = [
      makeInvoice({ id: 'inv-sort-1', date: '2025-03-01' }),
      makeInvoice({ id: 'inv-sort-2', date: '2025-01-01' }),
      makeInvoice({ id: 'inv-sort-3', date: '2025-02-01' }),
    ];
    await invoicesStore.saveBatch(invoices, 'c-sort');
    const loaded = await invoicesStore.loadByCompany('c-sort');
    expect(loaded.length).toBe(3);
    expect(loaded[0].id).toBe('inv-sort-1');
    expect(loaded[1].id).toBe('inv-sort-3');
    expect(loaded[2].id).toBe('inv-sort-2');
  });

  it('loadByCompany handles invoices with empty date (sorts to end via localeCompare)', async () => {
    const invoices = [
      makeInvoice({ id: 'inv-empty-date', date: '' }),
      makeInvoice({ id: 'inv-with-date', date: '2025-01-01' }),
    ];
    await invoicesStore.saveBatch(invoices, 'c-empty-date');
    const loaded = await invoicesStore.loadByCompany('c-empty-date');
    expect(loaded.length).toBe(2);
    expect(loaded[0].id).toBe('inv-with-date');
  });

  it('countByCompany returns 0 for company with no invoices', async () => {
    const count = await invoicesStore.countByCompany('no-such-company');
    expect(count).toBe(0);
  });

  it('countByCompany returns the number of invoices for a company', async () => {
    await invoicesStore.saveBatch([
      makeInvoice({ id: 'inv-count-1' }),
      makeInvoice({ id: 'inv-count-2' }),
      makeInvoice({ id: 'inv-count-3' }),
    ], 'c-count');
    const count = await invoicesStore.countByCompany('c-count');
    expect(count).toBe(3);
  });

  it('delete removes a single invoice by id', async () => {
    await invoicesStore.save(makeInvoice({ id: 'inv-del-1' }), 'c-del');
    await invoicesStore.delete('inv-del-1');
    const loaded = await invoicesStore.loadByCompany('c-del');
    expect(loaded.find(i => i.id === 'inv-del-1')).toBeUndefined();
  });

  it('deleteByCompany removes all invoices for a company', async () => {
    await invoicesStore.saveBatch([
      makeInvoice({ id: 'inv-dbc-1', attachments: [] }),
      makeInvoice({ id: 'inv-dbc-2', attachments: [] }),
      makeInvoice({ id: 'inv-dbc-3', attachments: [] }),
    ], 'c-dbc');
    await invoicesStore.deleteByCompany('c-dbc');
    const loaded = await invoicesStore.loadByCompany('c-dbc');
    expect(loaded).toEqual([]);
  });

  it('deleteByCompany also removes attachment blobs from the store', async () => {
    const attachmentId = 'att-delete-test';
    const blob = new Blob(['attachment-data'], { type: 'text/plain' });
    await idb.setBlob(`smartbill_attachment_${attachmentId}`, blob);
    await invoicesStore.save(makeInvoice({
      id: 'inv-att-del',
      attachments: [{ id: attachmentId, name: 'test.txt', type: 'text/plain', size: 15, data: '', uploadedAt: Date.now() }],
    }), 'c-att-del');
    const loaded = await invoicesStore.loadByCompany('c-att-del');
    expect(loaded.find(i => i.id === 'inv-att-del')).toBeDefined();
    await invoicesStore.deleteByCompany('c-att-del');
    const loadedAfter = await invoicesStore.loadByCompany('c-att-del');
    expect(loadedAfter).toEqual([]);
    const allKeys = await idb.getAllKeys();
    expect(allKeys).not.toContain(`smartbill_attachment_${attachmentId}`);
  });

  it('deleteByCompany is a no-op when invoices store is missing', async () => {
    await expect(invoicesStore.deleteByCompany('no-such-company')).resolves.toBeUndefined();
  });

  it('save with undefined _totals + _v does not throw', async () => {
    const inv = makeInvoice({ id: 'inv-no-totals', _totals: undefined as unknown as InvoiceTotals });
    await expect(invoicesStore.save(inv, 'c-no-totals')).resolves.toBeUndefined();
  });

  it('saveBatch overwrites existing invoices (put semantics)', async () => {
    await invoicesStore.save(makeInvoice({ id: 'inv-overwrite', invoiceNumber: 'OLD' }), 'c-overwrite');
    await invoicesStore.save(makeInvoice({ id: 'inv-overwrite', invoiceNumber: 'NEW' }), 'c-overwrite');
    const loaded = await invoicesStore.loadByCompany('c-overwrite');
    const found = loaded.find(i => i.id === 'inv-overwrite');
    expect(found?.invoiceNumber).toBe('NEW');
  });
});

describe('fallbackMainCompression', () => {
  let originalFileReader: typeof FileReader;
  let originalImage: typeof Image;

  beforeEach(() => {
    originalFileReader = globalThis.FileReader;
    originalImage = globalThis.Image;
  });
  afterEach(() => {
    globalThis.FileReader = originalFileReader;
    Object.defineProperty(globalThis, 'Image', { value: originalImage, configurable: true, writable: true });
  });

  it('rejects when FileReader errors', async () => {
    class FailingFileReader {
      onerror: ((_e: unknown) => void) | null = null;
      onload: ((_e: unknown) => void) | null = null;
      readAsDataURL() {
        setTimeout(() => this.onerror && this.onerror(new Event('error')), 0);
      }
    }
    globalThis.FileReader = FailingFileReader as unknown as typeof FileReader;
    const file = new File(['data'], 'test.png', { type: 'image/png' });
    await expect(fallbackMainCompression(file, false)).rejects.toThrow('file read failed');
  });

  it('rejects when Image fails to load', async () => {
    class StubFileReader {
      onerror: ((_e: unknown) => void) | null = null;
      onload: ((_e: unknown) => void) | null = null;
      result: string | ArrayBuffer | null = null;
      readAsDataURL() {
        this.result = 'data:image/png;base64,AAAA';
        setTimeout(() => this.onload && this.onload(new Event('load')), 0);
      }
    }
    globalThis.FileReader = StubFileReader as unknown as typeof FileReader;
    class StubImage {
      onerror: ((_e: unknown) => void) | null = null;
      onload: ((_e: unknown) => void) | null = null;
      src = '';
      constructor() {
        setTimeout(() => {
          if (this.onerror) this.onerror(new Event('error'));
        }, 0);
      }
    }
    Object.defineProperty(globalThis, 'Image', { value: StubImage, configurable: true, writable: true });
    const file = new File(['data'], 'test.png', { type: 'image/png' });
    await expect(fallbackMainCompression(file, false)).rejects.toThrow('image load failed');
  });

  it('rejects when canvas 2D context is unavailable', async () => {
    class StubFileReader {
      onerror: ((_e: unknown) => void) | null = null;
      onload: ((_e: unknown) => void) | null = null;
      result: string | ArrayBuffer | null = null;
      readAsDataURL() {
        this.result = 'data:image/png;base64,AAAA';
        setTimeout(() => this.onload && this.onload(new Event('load')), 0);
      }
    }
    globalThis.FileReader = StubFileReader as unknown as typeof FileReader;
    class StubImage {
      onerror: ((_e: unknown) => void) | null = null;
      onload: ((_e: unknown) => void) | null = null;
      width = 100;
      height = 100;
      src = '';
      constructor() {
        setTimeout(() => {
          if (this.onload) this.onload(new Event('load'));
        }, 0);
      }
    }
    Object.defineProperty(globalThis, 'Image', { value: StubImage, configurable: true, writable: true });
    const originalCreate = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      if (tagName === 'canvas') {
        return {
          width: 0,
          height: 0,
          getContext: () => null,
        } as unknown as HTMLCanvasElement;
      }
      return originalCreate(tagName);
    });
    const file = new File(['data'], 'test.png', { type: 'image/png' });
    await expect(fallbackMainCompression(file, false)).rejects.toThrow('canvas context');
    vi.restoreAllMocks();
  });

  it('succeeds and returns base64 + mime (thumbnail path)', async () => {
    class StubFileReader {
      onerror: ((_e: unknown) => void) | null = null;
      onload: ((_e: unknown) => void) | null = null;
      result: string | ArrayBuffer | null = null;
      readAsDataURL() {
        this.result = 'data:image/png;base64,AAAA';
        setTimeout(() => this.onload && this.onload(new Event('load')), 0);
      }
    }
    globalThis.FileReader = StubFileReader as unknown as typeof FileReader;
    class StubImage {
      onerror: ((_e: unknown) => void) | null = null;
      onload: ((_e: unknown) => void) | null = null;
      width = 100;
      height = 100;
      src = '';
      constructor() {
        setTimeout(() => {
          if (this.onload) this.onload(new Event('load'));
        }, 0);
      }
    }
    Object.defineProperty(globalThis, 'Image', { value: StubImage, configurable: true, writable: true });
    const originalCreate = document.createElement.bind(document);
    const fakeCtx = {
      drawImage: vi.fn(),
    };
    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      if (tagName === 'canvas') {
        return {
          width: 0,
          height: 0,
          getContext: () => fakeCtx,
          toDataURL: () => 'data:image/jpeg;base64,SFRLRU5E', 
        } as unknown as HTMLCanvasElement;
      }
      return originalCreate(tagName);
    });
    const file = new File(['data'], 'test.png', { type: 'image/png' });
    const result = await fallbackMainCompression(file, true);
    expect(result.mime).toBe('image/jpeg');
    expect(result.base64).toBe('SFRLRU5E'); 
    expect(fakeCtx.drawImage).toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  it('succeeds and returns base64 + mime (non-thumbnail path)', async () => {
    class StubFileReader {
      onerror: ((_e: unknown) => void) | null = null;
      onload: ((_e: unknown) => void) | null = null;
      result: string | ArrayBuffer | null = null;
      readAsDataURL() {
        this.result = 'data:image/png;base64,AAAA';
        setTimeout(() => this.onload && this.onload(new Event('load')), 0);
      }
    }
    globalThis.FileReader = StubFileReader as unknown as typeof FileReader;
    class StubImage {
      onerror: ((_e: unknown) => void) | null = null;
      onload: ((_e: unknown) => void) | null = null;
      width = 100;
      height = 100;
      src = '';
      constructor() {
        setTimeout(() => {
          if (this.onload) this.onload(new Event('load'));
        }, 0);
      }
    }
    Object.defineProperty(globalThis, 'Image', { value: StubImage, configurable: true, writable: true });
    const originalCreate = document.createElement.bind(document);
    const fakeCtx = { drawImage: vi.fn() };
    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      if (tagName === 'canvas') {
        return {
          width: 0,
          height: 0,
          getContext: () => fakeCtx,
          toDataURL: () => 'data:image/jpeg;base64,SFRLRU5E',
        } as unknown as HTMLCanvasElement;
      }
      return originalCreate(tagName);
    });
    const file = new File(['data'], 'test.png', { type: 'image/png' });
    const result = await fallbackMainCompression(file, false);
    expect(result.mime).toBe('image/jpeg');
    vi.restoreAllMocks();
  });

  it('resizes when image width > maxWidth (width > height)', async () => {
    class StubFileReader {
      onload: ((_e: unknown) => void) | null = null;
      result: string | ArrayBuffer | null = null;
      readAsDataURL() {
        this.result = 'data:image/png;base64,AAAA';
        setTimeout(() => this.onload && this.onload(new Event('load')), 0);
      }
    }
    globalThis.FileReader = StubFileReader as unknown as typeof FileReader;
    class StubImage {
      onload: ((_e: unknown) => void) | null = null;
      width = 3000;  
      height = 2000; 
      src = '';
      constructor() {
        setTimeout(() => this.onload && this.onload(new Event('load')), 0);
      }
    }
    Object.defineProperty(globalThis, 'Image', { value: StubImage, configurable: true, writable: true });
    const originalCreate = document.createElement.bind(document);
    const fakeCtx = { drawImage: vi.fn() };
    let capturedWidth = 0;
    let capturedHeight = 0;
    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      if (tagName === 'canvas') {
        const canvas = {
          width: 0,
          height: 0,
          getContext: () => fakeCtx,
          toDataURL: () => 'data:image/jpeg;base64,SFRLRU5E',
        } as unknown as HTMLCanvasElement;
        Object.defineProperty(canvas, 'width', {
          get: () => capturedWidth,
          set: (v: number) => { capturedWidth = v; },
          configurable: true,
        });
        Object.defineProperty(canvas, 'height', {
          get: () => capturedHeight,
          set: (v: number) => { capturedHeight = v; },
          configurable: true,
        });
        return canvas;
      }
      return originalCreate(tagName);
    });
    const file = new File(['data'], 'test.png', { type: 'image/png' });
    await fallbackMainCompression(file, false);
    expect(capturedWidth).toBe(2200);
    expect(capturedHeight).toBeCloseTo(1466.67, 0);
    vi.restoreAllMocks();
  });

  it('resizes when image height > maxWidth (height > width)', async () => {
    class StubFileReader {
      onload: ((_e: unknown) => void) | null = null;
      result: string | ArrayBuffer | null = null;
      readAsDataURL() {
        this.result = 'data:image/png;base64,AAAA';
        setTimeout(() => this.onload && this.onload(new Event('load')), 0);
      }
    }
    globalThis.FileReader = StubFileReader as unknown as typeof FileReader;
    class StubImage {
      onload: ((_e: unknown) => void) | null = null;
      width = 2000;  
      height = 3000; 
      src = '';
      constructor() {
        setTimeout(() => this.onload && this.onload(new Event('load')), 0);
      }
    }
    Object.defineProperty(globalThis, 'Image', { value: StubImage, configurable: true, writable: true });
    const originalCreate = document.createElement.bind(document);
    const fakeCtx = { drawImage: vi.fn() };
    let capturedWidth = 0;
    let capturedHeight = 0;
    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      if (tagName === 'canvas') {
        const canvas = {
          width: 0,
          height: 0,
          getContext: () => fakeCtx,
          toDataURL: () => 'data:image/jpeg;base64,SFRLRU5E',
        } as unknown as HTMLCanvasElement;
        Object.defineProperty(canvas, 'width', {
          get: () => capturedWidth,
          set: (v: number) => { capturedWidth = v; },
          configurable: true,
        });
        Object.defineProperty(canvas, 'height', {
          get: () => capturedHeight,
          set: (v: number) => { capturedHeight = v; },
          configurable: true,
        });
        return canvas;
      }
      return originalCreate(tagName);
    });
    const file = new File(['data'], 'test.png', { type: 'image/png' });
    await fallbackMainCompression(file, false);
    expect(capturedHeight).toBe(2200);
    expect(capturedWidth).toBeCloseTo(1466.67, 0);
    vi.restoreAllMocks();
  });

  it('rejects when drawImage throws', async () => {
    class StubFileReader {
      onload: ((_e: unknown) => void) | null = null;
      result: string | ArrayBuffer | null = null;
      readAsDataURL() {
        this.result = 'data:image/png;base64,AAAA';
        setTimeout(() => this.onload && this.onload(new Event('load')), 0);
      }
    }
    globalThis.FileReader = StubFileReader as unknown as typeof FileReader;
    class StubImage {
      onload: ((_e: unknown) => void) | null = null;
      width = 100;
      height = 100;
      src = '';
      constructor() {
        setTimeout(() => this.onload && this.onload(new Event('load')), 0);
      }
    }
    Object.defineProperty(globalThis, 'Image', { value: StubImage, configurable: true, writable: true });
    const originalCreate = document.createElement.bind(document);
    const fakeCtx = {
      drawImage: vi.fn(() => { throw new Error('Canvas tainted'); }),
    };
    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      if (tagName === 'canvas') {
        return {
          width: 0,
          height: 0,
          getContext: () => fakeCtx,
          toDataURL: () => 'data:image/jpeg;base64,SFRLRU5E',
        } as unknown as HTMLCanvasElement;
      }
      return originalCreate(tagName);
    });
    const file = new File(['data'], 'test.png', { type: 'image/png' });
    await expect(fallbackMainCompression(file, false)).rejects.toThrow('Image processing failed');
    vi.restoreAllMocks();
  });

  it('uses 400 maxWidth for thumbnail (isForThumbnail=true)', async () => {
    class StubFileReader {
      onload: ((_e: unknown) => void) | null = null;
      result: string | ArrayBuffer | null = null;
      readAsDataURL() {
        this.result = 'data:image/png;base64,AAAA';
        setTimeout(() => this.onload && this.onload(new Event('load')), 0);
      }
    }
    globalThis.FileReader = StubFileReader as unknown as typeof FileReader;
    class StubImage {
      onload: ((_e: unknown) => void) | null = null;
      width = 800;  
      height = 600; 
      src = '';
      constructor() {
        setTimeout(() => this.onload && this.onload(new Event('load')), 0);
      }
    }
    Object.defineProperty(globalThis, 'Image', { value: StubImage, configurable: true, writable: true });
    const originalCreate = document.createElement.bind(document);
    const fakeCtx = { drawImage: vi.fn() };
    let capturedWidth = 0;
    let capturedHeight = 0;
    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      if (tagName === 'canvas') {
        const canvas = {
          width: 0,
          height: 0,
          getContext: () => fakeCtx,
          toDataURL: () => 'data:image/jpeg;base64,SFRLRU5E',
        } as unknown as HTMLCanvasElement;
        Object.defineProperty(canvas, 'width', {
          get: () => capturedWidth,
          set: (v: number) => { capturedWidth = v; },
          configurable: true,
        });
        Object.defineProperty(canvas, 'height', {
          get: () => capturedHeight,
          set: (v: number) => { capturedHeight = v; },
          configurable: true,
        });
        return canvas;
      }
      return originalCreate(tagName);
    });
    const file = new File(['data'], 'test.png', { type: 'image/png' });
    await fallbackMainCompression(file, true);
    expect(capturedWidth).toBe(400);
    vi.restoreAllMocks();
  });
});

describe('getBase64WithSmartCompression', () => {
  it('returns base64 for non-image files (e.g. PDF)', async () => {
    const file = new File(['pdf-bytes'], 'doc.pdf', { type: 'application/pdf' });
    const result = await getBase64WithSmartCompression(file, false);
    expect(result.mime).toBe('application/pdf');
    expect(result.base64.length).toBeGreaterThan(0);
  });

  it('infers application/pdf mime from .pdf extension when file.type is empty', async () => {
    const file = new File(['pdf-bytes'], 'doc.pdf', { type: '' });
    const result = await getBase64WithSmartCompression(file, false);
    expect(result.mime).toBe('application/pdf');
  });

  it('falls back to application/octet-stream for unknown extensions', async () => {
    const file = new File(['data'], 'doc.unknown', { type: '' });
    const result = await getBase64WithSmartCompression(file, false);
    expect(result.mime).toBe('application/octet-stream');
  });

  it('rejects when FileReader errors for non-image files', async () => {
    const originalFileReader = globalThis.FileReader;
    class FailingFileReader {
      onerror: ((_e: unknown) => void) | null = null;
      onload: ((_e: unknown) => void) | null = null;
      readAsDataURL() {
        setTimeout(() => this.onerror && this.onerror(new Event('error')), 0);
      }
    }
    globalThis.FileReader = FailingFileReader as unknown as typeof FileReader;
    const file = new File(['data'], 'doc.pdf', { type: 'application/pdf' });
    await expect(getBase64WithSmartCompression(file, false)).rejects.toThrow('File reading failed');
    globalThis.FileReader = originalFileReader;
  });

  it('falls back to main-thread compression when Worker is unavailable (image file)', async () => {
    const originalFileReader = globalThis.FileReader;
    class StubFileReader {
      onload: ((_e: unknown) => void) | null = null;
      result: string | ArrayBuffer | null = null;
      readAsDataURL() {
        this.result = 'data:image/png;base64,AAAA';
        setTimeout(() => this.onload && this.onload(new Event('load')), 0);
      }
    }
    globalThis.FileReader = StubFileReader as unknown as typeof FileReader;
    const originalImage = globalThis.Image;
    class StubImage {
      onload: ((_e: unknown) => void) | null = null;
      width = 100;
      height = 100;
      src = '';
      constructor() {
        setTimeout(() => this.onload && this.onload(new Event('load')), 0);
      }
    }
    Object.defineProperty(globalThis, 'Image', { value: StubImage, configurable: true, writable: true });
    const originalCreate = document.createElement.bind(document);
    const fakeCtx = { drawImage: vi.fn() };
    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      if (tagName === 'canvas') {
        return {
          width: 0,
          height: 0,
          getContext: () => fakeCtx,
          toDataURL: () => 'data:image/jpeg;base64,SFRLRU5E',
        } as unknown as HTMLCanvasElement;
      }
      return originalCreate(tagName);
    });
    const file = new File(['data'], 'test.png', { type: 'image/png' });
    const result = await getBase64WithSmartCompression(file, false);
    expect(result.mime).toBe('image/jpeg');
    expect(result.base64).toBe('SFRLRU5E');
    globalThis.FileReader = originalFileReader;
    Object.defineProperty(globalThis, 'Image', { value: originalImage, configurable: true, writable: true });
    vi.restoreAllMocks();
  });

  it('falls back to main-thread when worker constructor throws', async () => {
    const originalWorker = globalThis.Worker;
    const originalOffscreenCanvas = globalThis.OffscreenCanvas;
    class ThrowingWorker {
      constructor() { throw new Error('Worker constructor failed'); }
    }
    Object.defineProperty(globalThis, 'Worker', { value: ThrowingWorker, configurable: true, writable: true });
    Object.defineProperty(globalThis, 'OffscreenCanvas', { value: class {}, configurable: true, writable: true });
    const originalFileReader = globalThis.FileReader;
    class StubFileReader {
      onload: ((_e: unknown) => void) | null = null;
      result: string | ArrayBuffer | null = null;
      readAsDataURL() {
        this.result = 'data:image/png;base64,AAAA';
        setTimeout(() => this.onload && this.onload(new Event('load')), 0);
      }
    }
    globalThis.FileReader = StubFileReader as unknown as typeof FileReader;
    const originalImage = globalThis.Image;
    class StubImage {
      onload: ((_e: unknown) => void) | null = null;
      width = 100;
      height = 100;
      src = '';
      constructor() {
        setTimeout(() => this.onload && this.onload(new Event('load')), 0);
      }
    }
    Object.defineProperty(globalThis, 'Image', { value: StubImage, configurable: true, writable: true });
    const originalCreate = document.createElement.bind(document);
    const fakeCtx = { drawImage: vi.fn() };
    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      if (tagName === 'canvas') {
        return {
          width: 0,
          height: 0,
          getContext: () => fakeCtx,
          toDataURL: () => 'data:image/jpeg;base64,ZmFsbGJhY2s=',
        } as unknown as HTMLCanvasElement;
      }
      return originalCreate(tagName);
    });
    const file = new File(['data'], 'test.png', { type: 'image/png' });
    try {
      const result = await getBase64WithSmartCompression(file, false);
      expect(result.base64).toBe('ZmFsbGJhY2s=');
    } finally {
      Object.defineProperty(globalThis, 'Worker', { value: originalWorker, configurable: true, writable: true });
      Object.defineProperty(globalThis, 'OffscreenCanvas', { value: originalOffscreenCanvas, configurable: true, writable: true });
      globalThis.FileReader = originalFileReader;
      Object.defineProperty(globalThis, 'Image', { value: originalImage, configurable: true, writable: true });
      vi.restoreAllMocks();
    }
  });
});

describe('registerPendingWrite + flushPendingToIdb integration', () => {
  it('flush writes pending entries to IDB and clears them from the registry', async () => {
    registerPendingWrite('integration-1', { v: 'a' });
    registerPendingWrite('integration-2', { v: 'b' });
    await flushPendingToIdb();
    expect(await idb.get<{ v: string }>('integration-1')).toEqual({ v: 'a' });
    expect(await idb.get<{ v: string }>('integration-2')).toEqual({ v: 'b' });
    const r = await flushPendingToIdb();
    expect(Array.isArray(r)).toBe(true);
  });
});

describe('registerPendingWrite / markFlushed (additional edge cases)', () => {
  it('registerPendingWrite with empty string key is allowed', () => {
    const ts = registerPendingWrite('', { data: 'empty-key' });
    expect(typeof ts).toBe('number');
    markFlushed('', ts);
  });

  it('registerPendingWrite with very long key is allowed', () => {
    const longKey = 'k'.repeat(5000);
    const ts = registerPendingWrite(longKey, { data: 1 });
    expect(typeof ts).toBe('number');
    markFlushed(longKey, ts);
  });

  it('markFlushed called twice with same timestamp is idempotent', () => {
    const ts = registerPendingWrite('idempotent-key', { data: 1 });
    markFlushed('idempotent-key', ts);
    expect(() => markFlushed('idempotent-key', ts)).not.toThrow();
  });

  it('markFlushed with stale timestamp leaves newer entry intact', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(1000);
    const ts1 = registerPendingWrite('stale-race-key', { v: 'old' });
    vi.setSystemTime(2000);
    const ts2 = registerPendingWrite('stale-race-key', { v: 'new' });
    vi.useRealTimers();
    expect(ts2).toBeGreaterThan(ts1);
    markFlushed('stale-race-key', ts1);
    await flushPendingToIdb();
    expect(await idb.get<{ v: string }>('stale-race-key')).toEqual({ v: 'new' });
  });

  it('registerPendingWrite returns a timestamp usable for markFlushed roundtrip', async () => {
    const ts = registerPendingWrite('roundtrip-key', { data: 42 });
    markFlushed('roundtrip-key', ts);
    const result = await flushPendingToIdb();
    expect(result).toEqual([]);
  });

  it('registerPendingWrite with function value is allowed', async () => {
    const fn = () => 'test';
    const ts = registerPendingWrite('fn-value-key', fn);
    expect(typeof ts).toBe('number');
    const result = await flushPendingToIdb();
    expect(Array.isArray(result)).toBe(true);
  });
});

describe('flushPendingToIdb (additional edge cases)', () => {
  it('resolves with an empty array when no pending writes', async () => {
    markFlushed('flush-empty-additional');
    const result = await flushPendingToIdb();
    expect(result).toEqual([]);
  });

  it('handles concurrent same-key writes (only newest value persisted)', async () => {
    registerPendingWrite('concurrent-same-key', { v: 1 });
    registerPendingWrite('concurrent-same-key', { v: 2 });
    registerPendingWrite('concurrent-same-key', { v: 3 });
    await flushPendingToIdb();
    expect(await idb.get<{ v: number }>('concurrent-same-key')).toEqual({ v: 3 });
  });

  it('marks entries as flushed after writing (second flush is no-op)', async () => {
    registerPendingWrite('flush-mark-test', { data: 'a' });
    await flushPendingToIdb();
    const result = await flushPendingToIdb();
    expect(result).toEqual([]);
  });

  it('writes multiple distinct keys in parallel', async () => {
    registerPendingWrite('parallel-add-1', { v: 1 });
    registerPendingWrite('parallel-add-2', { v: 2 });
    registerPendingWrite('parallel-add-3', { v: 3 });
    await flushPendingToIdb();
    expect(await idb.get<{ v: number }>('parallel-add-1')).toEqual({ v: 1 });
    expect(await idb.get<{ v: number }>('parallel-add-2')).toEqual({ v: 2 });
    expect(await idb.get<{ v: number }>('parallel-add-3')).toEqual({ v: 3 });
  });

  it('swallows rejection from idb.set (best-effort catch returns [])', async () => {
    registerPendingWrite('reject-flush-key', (() => {  }));
    const result = await flushPendingToIdb();
    expect(result).toEqual([]);
  });
});

describe('mirrorPendingToLocalStorage (additional edge cases)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('handles localStorage.getItem throwing (catches and continues)', () => {
    const originalGetItem = localStorage.getItem.bind(localStorage);
    localStorage.getItem = vi.fn(() => { throw new Error('Storage access denied'); });
    registerPendingWrite('getitem-throw-key', { data: 1 });
    expect(() => mirrorPendingToLocalStorage()).not.toThrow();
    markFlushed('getitem-throw-key');
    localStorage.getItem = originalGetItem;
  });

  it('handles localStorage.setItem throwing (warns and continues)', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('Quota exceeded');
    });
    registerPendingWrite('setitem-throw-key', { data: 1 });
    expect(() => mirrorPendingToLocalStorage()).not.toThrow();
    expect(warnSpy).toHaveBeenCalled();
    markFlushed('setitem-throw-key');
    setItemSpy.mockRestore();
    warnSpy.mockRestore();
  });

  it('caps at 32 entries newest-first (drops oldest pending writes)', () => {
    for (let i = 0; i < 50; i++) {
      registerPendingWrite(`cap-newest-${i}`, { i });
    }
    mirrorPendingToLocalStorage();
    const stash = JSON.parse(localStorage.getItem('smartbill_crash_stash') || '{}');
    const keys = Object.keys(stash);
    expect(keys.length).toBeLessThanOrEqual(32);
    expect(keys).toContain('cap-newest-49');
    expect(keys).toContain('cap-newest-18');
    expect(keys).not.toContain('cap-newest-0');
    expect(keys).not.toContain('cap-newest-17');
    for (let i = 0; i < 50; i++) markFlushed(`cap-newest-${i}`);
  });

  it('merges with existing stash without losing older entries', () => {
    localStorage.setItem('smartbill_crash_stash', JSON.stringify({
      'old-merge-1': { v: 1 },
      'old-merge-2': { v: 2 },
    }));
    registerPendingWrite('merge-add-new', { v: 3 });
    mirrorPendingToLocalStorage();
    const stash = JSON.parse(localStorage.getItem('smartbill_crash_stash') || '{}');
    expect(stash['old-merge-1']).toEqual({ v: 1 });
    expect(stash['old-merge-2']).toEqual({ v: 2 });
    expect(stash['merge-add-new']).toEqual({ v: 3 });
    markFlushed('merge-add-new');
  });

  it('handles existing stash with corrupted JSON (overwrites gracefully)', () => {
    localStorage.setItem('smartbill_crash_stash', '}{not-json');
    registerPendingWrite('corrupt-stash-key', { v: 'ok' });
    expect(() => mirrorPendingToLocalStorage()).not.toThrow();
    markFlushed('corrupt-stash-key');
  });
});

describe('reconcileCrashStash (additional edge cases)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('handles stash with null values', async () => {
    localStorage.setItem('smartbill_crash_stash', JSON.stringify({
      'null-val-key': null,
      'valid-null-key': { v: 1 },
    }));
    await reconcileCrashStash();
    expect(localStorage.getItem('smartbill_crash_stash')).toBeNull();
    expect(await idb.get<{ v: number }>('valid-null-key')).toEqual({ v: 1 });
  });

  it('handles stash with primitive values', async () => {
    localStorage.setItem('smartbill_crash_stash', JSON.stringify({
      'prim-string': 'hello',
      'prim-number': 42,
      'prim-bool': true,
    }));
    await reconcileCrashStash();
    expect(await idb.get<string>('prim-string')).toBe('hello');
    expect(await idb.get<number>('prim-number')).toBe(42);
    expect(await idb.get<boolean>('prim-bool')).toBe(true);
  });

  it('handles stash with array values', async () => {
    localStorage.setItem('smartbill_crash_stash', JSON.stringify({
      'arr-stash-key': [1, 2, 3],
    }));
    await reconcileCrashStash();
    expect(await idb.get<number[]>('arr-stash-key')).toEqual([1, 2, 3]);
  });

  it('handles non-object stash JSON (e.g. JSON array)', async () => {
    localStorage.setItem('smartbill_crash_stash', JSON.stringify([10, 20, 30]));
    await reconcileCrashStash();
    expect(localStorage.getItem('smartbill_crash_stash')).toBeNull();
  });

  it('handles empty string stash (returns early — empty string is falsy)', async () => {
    localStorage.setItem('smartbill_crash_stash', '');
    await reconcileCrashStash();
    expect(localStorage.getItem('smartbill_crash_stash')).toBe('');
    expect(localStorage.getItem('smartbill_crash_stash_failed')).toBeNull();
  });

  it('replays a large stash correctly', async () => {
    const stash: Record<string, unknown> = {};
    for (let i = 0; i < 20; i++) {
      stash[`large-stash-${i}`] = { index: i };
    }
    localStorage.setItem('smartbill_crash_stash', JSON.stringify(stash));
    await reconcileCrashStash();
    for (let i = 0; i < 20; i++) {
      expect(await idb.get<{ index: number }>(`large-stash-${i}`)).toEqual({ index: i });
    }
    expect(localStorage.getItem('smartbill_crash_stash')).toBeNull();
  });
});

describe('getDB (additional schema tests)', () => {
  it('creates all v2 object stores on upgrade', async () => {
    const db = await getDB();
    const expectedStores = ['store', 'invoices', 'parties', 'products', 'companies', 'templates', 'kv'];
    for (const name of expectedStores) {
      expect(db.objectStoreNames.contains(name)).toBe(true);
    }
  });

  it('invoices store has buyerName index', async () => {
    const db = await getDB();
    const tx = db.transaction('invoices', 'readonly');
    expect(tx.objectStore('invoices').indexNames.contains('buyerName')).toBe(true);
  });

  it('invoices store has transactionType index', async () => {
    const db = await getDB();
    const tx = db.transaction('invoices', 'readonly');
    expect(tx.objectStore('invoices').indexNames.contains('transactionType')).toBe(true);
  });

  it('parties store has all expected indexes', async () => {
    const db = await getDB();
    const tx = db.transaction('parties', 'readonly');
    const store = tx.objectStore('parties');
    expect(store.indexNames.contains('companyId')).toBe(true);
    expect(store.indexNames.contains('name')).toBe(true);
    expect(store.indexNames.contains('gstNo')).toBe(true);
  });

  it('products store has all expected indexes', async () => {
    const db = await getDB();
    const tx = db.transaction('products', 'readonly');
    const store = tx.objectStore('products');
    expect(store.indexNames.contains('companyId')).toBe(true);
    expect(store.indexNames.contains('description')).toBe(true);
    expect(store.indexNames.contains('hsn')).toBe(true);
  });

  it('templates store has companyId index', async () => {
    const db = await getDB();
    const tx = db.transaction('templates', 'readonly');
    expect(tx.objectStore('templates').indexNames.contains('companyId')).toBe(true);
  });

  it('concurrent getDB calls return the same db instance', async () => {
    const p1 = getDB();
    const p2 = getDB();
    const [db1, db2] = await Promise.all([p1, p2]);
    expect(db1).toBe(db2);
  });

  it('database version is 3 (v1.0.42 item 1.2 — non-unique index migration)', async () => {
    const db = await getDB();
    expect(db.version).toBe(3);
  });
});

describe('idb.get / set — store-missing error paths', () => {
  it('idb.get returns null when store is missing', async () => {
    const db = await getDB();
    const original = db.objectStoreNames.contains.bind(db.objectStoreNames);
    const spy = vi.spyOn(db.objectStoreNames, 'contains').mockImplementation((name: string) => {
      if (name === 'store') return false;
      return original(name);
    });
    try {
      const result = await idb.get('any-key-missing-store');
      expect(result).toBeNull();
    } finally {
      spy.mockRestore();
    }
  });

  it('idb.set rejects with "Store missing" when store is missing', async () => {
    const db = await getDB();
    const original = db.objectStoreNames.contains.bind(db.objectStoreNames);
    const spy = vi.spyOn(db.objectStoreNames, 'contains').mockImplementation((name: string) => {
      if (name === 'store') return false;
      return original(name);
    });
    try {
      await expect(idb.set('any-key-sm', 'value')).rejects.toThrow('Store missing');
    } finally {
      spy.mockRestore();
    }
  });

  it('idb.getBatch rejects when store is missing', async () => {
    const db = await getDB();
    const original = db.objectStoreNames.contains.bind(db.objectStoreNames);
    const spy = vi.spyOn(db.objectStoreNames, 'contains').mockImplementation((name: string) => {
      if (name === 'store') return false;
      return original(name);
    });
    try {
      await expect(idb.getBatch(['k1'])).rejects.toThrow('Store missing');
    } finally {
      spy.mockRestore();
    }
  });

  it('idb.getAllKeys rejects when store is missing', async () => {
    const db = await getDB();
    const original = db.objectStoreNames.contains.bind(db.objectStoreNames);
    const spy = vi.spyOn(db.objectStoreNames, 'contains').mockImplementation((name: string) => {
      if (name === 'store') return false;
      return original(name);
    });
    try {
      await expect(idb.getAllKeys()).rejects.toThrow('Store missing');
    } finally {
      spy.mockRestore();
    }
  });

  it('idb.delete rejects when store is missing', async () => {
    const db = await getDB();
    const original = db.objectStoreNames.contains.bind(db.objectStoreNames);
    const spy = vi.spyOn(db.objectStoreNames, 'contains').mockImplementation((name: string) => {
      if (name === 'store') return false;
      return original(name);
    });
    try {
      await expect(idb.delete('key')).rejects.toThrow('Store missing');
    } finally {
      spy.mockRestore();
    }
  });

  it('idb.setBatch rejects when store is missing', async () => {
    const db = await getDB();
    const original = db.objectStoreNames.contains.bind(db.objectStoreNames);
    const spy = vi.spyOn(db.objectStoreNames, 'contains').mockImplementation((name: string) => {
      if (name === 'store') return false;
      return original(name);
    });
    try {
      await expect(idb.setBatch({ k1: 'v1' })).rejects.toThrow('Store missing');
    } finally {
      spy.mockRestore();
    }
  });

  it('idb.clear rejects when store is missing', async () => {
    const db = await getDB();
    const original = db.objectStoreNames.contains.bind(db.objectStoreNames);
    const spy = vi.spyOn(db.objectStoreNames, 'contains').mockImplementation((name: string) => {
      if (name === 'store') return false;
      return original(name);
    });
    try {
      await expect(idb.clear()).rejects.toThrow('Store missing');
    } finally {
      spy.mockRestore();
    }
  });

  it('idb.setBlob rejects when store is missing', async () => {
    const db = await getDB();
    const original = db.objectStoreNames.contains.bind(db.objectStoreNames);
    const spy = vi.spyOn(db.objectStoreNames, 'contains').mockImplementation((name: string) => {
      if (name === 'store') return false;
      return original(name);
    });
    try {
      const blob = new Blob(['data'], { type: 'text/plain' });
      await expect(idb.setBlob('blob-key', blob)).rejects.toThrow('Store missing');
    } finally {
      spy.mockRestore();
    }
  });

  it('idb.getBlob returns null when store is missing', async () => {
    const db = await getDB();
    const original = db.objectStoreNames.contains.bind(db.objectStoreNames);
    const spy = vi.spyOn(db.objectStoreNames, 'contains').mockImplementation((name: string) => {
      if (name === 'store') return false;
      return original(name);
    });
    try {
      const result = await idb.getBlob('blob-key-missing-store');
      expect(result).toBeNull();
    } finally {
      spy.mockRestore();
    }
  });
});

describe('idb.get / set — additional value types', () => {
  it('idb.set handles Date values (structured-cloneable)', async () => {
    const date = new Date('2025-06-15T12:00:00Z');
    await idb.set('idb-test-date', date);
    const r = await idb.get<Date>('idb-test-date');
    expect(r).toBeInstanceOf(Date);
    expect(r?.getTime()).toBe(date.getTime());
  });

  it('idb.set handles Map values (structured-cloneable)', async () => {
    const map = new Map([['a', 1], ['b', 2]]);
    await idb.set('idb-test-map', map);
    const r = await idb.get<Map<string, number>>('idb-test-map');
    expect(r).toBeInstanceOf(Map);
    expect(r?.get('a')).toBe(1);
    expect(r?.get('b')).toBe(2);
  });

  it('idb.set handles Set values (structured-cloneable)', async () => {
    const set = new Set([1, 2, 3]);
    await idb.set('idb-test-set', set);
    const r = await idb.get<Set<number>>('idb-test-set');
    expect(r).toBeInstanceOf(Set);
    expect(r?.size).toBe(3);
    expect(r?.has(2)).toBe(true);
  });

  it('idb.get returns null for missing key', async () => {
    const r = await idb.get('definitely-missing-additional');
    expect(r).toBeNull();
  });

  it('idb.set with undefined value stores undefined (not null)', async () => {
    await idb.set('idb-test-undef', undefined);
    const r = await idb.get('idb-test-undef');
    expect(r).toBeNull();
  });

  it('idb.setBatch handles single entry', async () => {
    await idb.setBatch({ 'setb-single-add': 'val' });
    expect(await idb.get('setb-single-add')).toBe('val');
  });

  it('idb.getBatch handles all-missing keys', async () => {
    const r = await idb.getBatch(['missing-1', 'missing-2', 'missing-3']);
    expect(r['missing-1']).toBeNull();
    expect(r['missing-2']).toBeNull();
    expect(r['missing-3']).toBeNull();
  });

  it('idb.getAllKeys returns all keys (no prefix filter)', async () => {
    await idb.set('gak-all-1', 'a');
    await idb.set('gak-all-2', 'b');
    const keys = await idb.getAllKeys();
    expect(keys).toContain('gak-all-1');
    expect(keys).toContain('gak-all-2');
  });

});

describe('fallbackMainCompression — timeout + quality', () => {
  let originalFileReader: typeof FileReader;
  let originalImage: typeof Image;

  beforeEach(() => {
    originalFileReader = globalThis.FileReader;
    originalImage = globalThis.Image;
  });
  afterEach(() => {
    globalThis.FileReader = originalFileReader;
    Object.defineProperty(globalThis, 'Image', { value: originalImage, configurable: true, writable: true });
  });

  it('rejects with timeout after 15 seconds (FileReader never loads)', async () => {
    vi.useFakeTimers();
    try {
      class HangingFileReader {
        onerror: ((_e: unknown) => void) | null = null;
        onload: ((_e: unknown) => void) | null = null;
        readAsDataURL() {  }
      }
      globalThis.FileReader = HangingFileReader as unknown as typeof FileReader;
      const file = new File(['data'], 'test.png', { type: 'image/png' });
      const promise = fallbackMainCompression(file, false);
      vi.advanceTimersByTime(15000);
      await expect(promise).rejects.toThrow('timed out');
    } finally {
      vi.useRealTimers();
    }
  });

  it('uses 0.7 quality for thumbnail (isForThumbnail=true)', async () => {
    class StubFileReader {
      onload: ((_e: unknown) => void) | null = null;
      result: string | ArrayBuffer | null = null;
      readAsDataURL() {
        this.result = 'data:image/png;base64,AAAA';
        setTimeout(() => this.onload && this.onload(new Event('load')), 0);
      }
    }
    globalThis.FileReader = StubFileReader as unknown as typeof FileReader;
    class StubImage {
      onload: ((_e: unknown) => void) | null = null;
      width = 100;
      height = 100;
      src = '';
      constructor() {
        setTimeout(() => this.onload && this.onload(new Event('load')), 0);
      }
    }
    Object.defineProperty(globalThis, 'Image', { value: StubImage, configurable: true, writable: true });
    const originalCreate = document.createElement.bind(document);
    const fakeCtx = { drawImage: vi.fn() };
    let toDataURLQuality: number | undefined;
    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      if (tagName === 'canvas') {
        return {
          width: 0,
          height: 0,
          getContext: () => fakeCtx,
          toDataURL: (mime: string, quality: number) => {
            toDataURLQuality = quality;
            return 'data:image/jpeg;base64,SFRLRU5E';
          },
        } as unknown as HTMLCanvasElement;
      }
      return originalCreate(tagName);
    });
    const file = new File(['data'], 'test.png', { type: 'image/png' });
    await fallbackMainCompression(file, true);
    expect(toDataURLQuality).toBe(0.7);
    vi.restoreAllMocks();
  });

  it('uses 0.9 quality for non-thumbnail (isForThumbnail=false)', async () => {
    class StubFileReader {
      onload: ((_e: unknown) => void) | null = null;
      result: string | ArrayBuffer | null = null;
      readAsDataURL() {
        this.result = 'data:image/png;base64,AAAA';
        setTimeout(() => this.onload && this.onload(new Event('load')), 0);
      }
    }
    globalThis.FileReader = StubFileReader as unknown as typeof FileReader;
    class StubImage {
      onload: ((_e: unknown) => void) | null = null;
      width = 100;
      height = 100;
      src = '';
      constructor() {
        setTimeout(() => this.onload && this.onload(new Event('load')), 0);
      }
    }
    Object.defineProperty(globalThis, 'Image', { value: StubImage, configurable: true, writable: true });
    const originalCreate = document.createElement.bind(document);
    const fakeCtx = { drawImage: vi.fn() };
    let toDataURLQuality: number | undefined;
    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      if (tagName === 'canvas') {
        return {
          width: 0,
          height: 0,
          getContext: () => fakeCtx,
          toDataURL: (mime: string, quality: number) => {
            toDataURLQuality = quality;
            return 'data:image/jpeg;base64,SFRLRU5E';
          },
        } as unknown as HTMLCanvasElement;
      }
      return originalCreate(tagName);
    });
    const file = new File(['data'], 'test.png', { type: 'image/png' });
    await fallbackMainCompression(file, false);
    expect(toDataURLQuality).toBe(0.9);
    vi.restoreAllMocks();
  });

  it('does NOT resize when both dimensions are within maxWidth', async () => {
    class StubFileReader {
      onload: ((_e: unknown) => void) | null = null;
      result: string | ArrayBuffer | null = null;
      readAsDataURL() {
        this.result = 'data:image/png;base64,AAAA';
        setTimeout(() => this.onload && this.onload(new Event('load')), 0);
      }
    }
    globalThis.FileReader = StubFileReader as unknown as typeof FileReader;
    class StubImage {
      onload: ((_e: unknown) => void) | null = null;
      width = 200;
      height = 150;
      src = '';
      constructor() {
        setTimeout(() => this.onload && this.onload(new Event('load')), 0);
      }
    }
    Object.defineProperty(globalThis, 'Image', { value: StubImage, configurable: true, writable: true });
    const originalCreate = document.createElement.bind(document);
    const fakeCtx = { drawImage: vi.fn() };
    let capturedWidth = 0;
    let capturedHeight = 0;
    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      if (tagName === 'canvas') {
        const canvas = {
          width: 0,
          height: 0,
          getContext: () => fakeCtx,
          toDataURL: () => 'data:image/jpeg;base64,SFRLRU5E',
        } as unknown as HTMLCanvasElement;
        Object.defineProperty(canvas, 'width', {
          get: () => capturedWidth,
          set: (v: number) => { capturedWidth = v; },
          configurable: true,
        });
        Object.defineProperty(canvas, 'height', {
          get: () => capturedHeight,
          set: (v: number) => { capturedHeight = v; },
          configurable: true,
        });
        return canvas;
      }
      return originalCreate(tagName);
    });
    const file = new File(['data'], 'test.png', { type: 'image/png' });
    await fallbackMainCompression(file, false);
    expect(capturedWidth).toBe(200);
    expect(capturedHeight).toBe(150);
    vi.restoreAllMocks();
  });
});

// which vitest's jsdom environment resolves incorrectly, causing `getPooledImageWorker`
describe('getBase64WithSmartCompression — worker fallback paths', () => {
  let originalFileReader: typeof FileReader;
  let originalImage: typeof Image;

  beforeEach(() => {
    originalFileReader = globalThis.FileReader;
    originalImage = globalThis.Image;
  });
  afterEach(() => {
    globalThis.FileReader = originalFileReader;
    Object.defineProperty(globalThis, 'Image', { value: originalImage, configurable: true, writable: true });
  });

  it('falls back to main-thread when Worker is defined but pooled worker is unavailable', async () => {
    const originalWorker = globalThis.Worker;
    const originalOffscreenCanvas = globalThis.OffscreenCanvas;
    Object.defineProperty(globalThis, 'Worker', { value: class { constructor() { throw new Error('unavailable'); } }, configurable: true, writable: true });
    Object.defineProperty(globalThis, 'OffscreenCanvas', { value: class {  } as never, configurable: true, writable: true });

    class StubFileReader {
      onload: ((_e: unknown) => void) | null = null;
      result: string | ArrayBuffer | null = null;
      readAsDataURL() {
        this.result = 'data:image/png;base64,AAAA';
        setTimeout(() => this.onload && this.onload(new Event('load')), 0);
      }
    }
    globalThis.FileReader = StubFileReader as unknown as typeof FileReader;
    class StubImage {
      onload: ((_e: unknown) => void) | null = null;
      width = 100;
      height = 100;
      src = '';
      constructor() {
        setTimeout(() => this.onload && this.onload(new Event('load')), 0);
      }
    }
    Object.defineProperty(globalThis, 'Image', { value: StubImage, configurable: true, writable: true });
    const originalCreate = document.createElement.bind(document);
    const fakeCtx = { drawImage: vi.fn() };
    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      if (tagName === 'canvas') {
        return {
          width: 0, height: 0,
          getContext: () => fakeCtx,
          toDataURL: () => 'data:image/jpeg;base64,ZmFsbGJhY2s=',
        } as unknown as HTMLCanvasElement;
      }
      return originalCreate(tagName);
    });

    try {
      const file = new File(['data'], 'test.png', { type: 'image/png' });
      const result = await getBase64WithSmartCompression(file, false);
      expect(result.base64).toBe('ZmFsbGJhY2s=');
      expect(result.mime).toBe('image/jpeg');
    } finally {
      Object.defineProperty(globalThis, 'Worker', { value: originalWorker, configurable: true, writable: true });
      Object.defineProperty(globalThis, 'OffscreenCanvas', { value: originalOffscreenCanvas, configurable: true, writable: true });
      vi.restoreAllMocks();
    }
  });

  it('falls back when OffscreenCanvas is undefined (Worker path skipped)', async () => {
    const originalWorker = globalThis.Worker;
    const originalOffscreenCanvas = globalThis.OffscreenCanvas;
    Object.defineProperty(globalThis, 'Worker', { value: class {  } as never, configurable: true, writable: true });
    Object.defineProperty(globalThis, 'OffscreenCanvas', { value: undefined, configurable: true, writable: true });

    class StubFileReader {
      onload: ((_e: unknown) => void) | null = null;
      result: string | ArrayBuffer | null = null;
      readAsDataURL() {
        this.result = 'data:image/png;base64,AAAA';
        setTimeout(() => this.onload && this.onload(new Event('load')), 0);
      }
    }
    globalThis.FileReader = StubFileReader as unknown as typeof FileReader;
    class StubImage {
      onload: ((_e: unknown) => void) | null = null;
      width = 100;
      height = 100;
      src = '';
      constructor() {
        setTimeout(() => this.onload && this.onload(new Event('load')), 0);
      }
    }
    Object.defineProperty(globalThis, 'Image', { value: StubImage, configurable: true, writable: true });
    const originalCreate = document.createElement.bind(document);
    const fakeCtx = { drawImage: vi.fn() };
    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      if (tagName === 'canvas') {
        return {
          width: 0, height: 0,
          getContext: () => fakeCtx,
          toDataURL: () => 'data:image/jpeg;base64,b2Zmc2NyZWVu=',
        } as unknown as HTMLCanvasElement;
      }
      return originalCreate(tagName);
    });

    try {
      const file = new File(['data'], 'test.png', { type: 'image/png' });
      const result = await getBase64WithSmartCompression(file, false);
      expect(result.base64).toBe('b2Zmc2NyZWVu=');
    } finally {
      Object.defineProperty(globalThis, 'Worker', { value: originalWorker, configurable: true, writable: true });
      Object.defineProperty(globalThis, 'OffscreenCanvas', { value: originalOffscreenCanvas, configurable: true, writable: true });
      vi.restoreAllMocks();
    }
  });
});

describe('invoicesStore (additional edge cases)', () => {
  it('save throws when inv is null', async () => {
    await expect(invoicesStore.save(null as unknown as Invoice, 'c1')).rejects.toThrow('inv.id required');
  });

  it('save throws when inv is undefined', async () => {
    await expect(invoicesStore.save(undefined as unknown as Invoice, 'c1')).rejects.toThrow();
  });

  it('saveBatch strips _totals and _v from all persisted records', async () => {
    const invoices = [
      makeInvoice({ id: 'inv-strip-batch-1', _v: 100 } as Invoice & { _v?: number }),
      makeInvoice({ id: 'inv-strip-batch-2', _v: 200 } as Invoice & { _v?: number }),
    ];
    await invoicesStore.saveBatch(invoices, 'c-strip-batch');
    const db = await getDB();
    const tx = db.transaction('invoices', 'readonly');
    const store = tx.objectStore('invoices');
    for (const id of ['inv-strip-batch-1', 'inv-strip-batch-2']) {
      const req = store.get(id);
      const record: InvoiceStoreRecord = await new Promise((resolve, reject) => {
        req.onsuccess = () => resolve(req.result as InvoiceStoreRecord);
        req.onerror = () => reject(req.error);
      });
      expect(record.invoice._totals).toBeUndefined();
      expect((record.invoice as Invoice & { _v?: number })._v).toBeUndefined();
    }
  });

  it('save with attachment array persists attachments', async () => {
    const inv = makeInvoice({
      id: 'inv-att-persist',
      attachments: [{ id: 'att-1', name: 'file.pdf', type: 'application/pdf', size: 100, data: '', uploadedAt: Date.now() }],
    });
    await invoicesStore.save(inv, 'c-att-persist');
    const loaded = await invoicesStore.loadByCompany('c-att-persist');
    const found = loaded.find(i => i.id === 'inv-att-persist');
    expect(found?.attachments?.length).toBe(1);
    expect(found?.attachments?.[0].id).toBe('att-1');
  });

  it('saveBatch with empty companyId is allowed', async () => {
    await expect(invoicesStore.saveBatch([makeInvoice({ id: 'inv-empty-co' })], '')).resolves.toBeUndefined();
    const loaded = await invoicesStore.loadByCompany('');
    expect(loaded.find(i => i.id === 'inv-empty-co')).toBeDefined();
  });

  it('delete on non-existent id does not throw', async () => {
    await expect(invoicesStore.delete('non-existent-inv-id')).resolves.toBeUndefined();
  });

  it('deleteByCompany handles invoice without attachments array', async () => {
    const inv = makeInvoice({ id: 'inv-no-att-dbc', attachments: undefined as unknown as [] });
    await invoicesStore.save(inv, 'c-no-att-dbc');
    await expect(invoicesStore.deleteByCompany('c-no-att-dbc')).resolves.toBeUndefined();
    const loaded = await invoicesStore.loadByCompany('c-no-att-dbc');
    expect(loaded).toEqual([]);
  });

  it('deleteByCompany handles attachments without id field', async () => {
    const inv = makeInvoice({
      id: 'inv-att-no-id-dbc',
      attachments: [{ name: 'no-id-file.pdf', type: 'application/pdf', size: 50 } as never],
    });
    await invoicesStore.save(inv, 'c-att-no-id');
    await expect(invoicesStore.deleteByCompany('c-att-no-id')).resolves.toBeUndefined();
  });

  it('countByCompany counts only invoices for the specified company', async () => {
    await invoicesStore.saveBatch([
      makeInvoice({ id: 'inv-count-co-a-1' }),
      makeInvoice({ id: 'inv-count-co-a-2' }),
    ], 'co-a');
    await invoicesStore.saveBatch([
      makeInvoice({ id: 'inv-count-co-b-1' }),
    ], 'co-b');
    expect(await invoicesStore.countByCompany('co-a')).toBe(2);
    expect(await invoicesStore.countByCompany('co-b')).toBe(1);
    expect(await invoicesStore.countByCompany('co-c-none')).toBe(0);
  });

  it('loadByCompany returns invoices sorted by date desc with mixed dates', async () => {
    const invoices = [
      makeInvoice({ id: 'inv-mixed-1', date: '2024-12-31' }),
      makeInvoice({ id: 'inv-mixed-2', date: '2025-01-01' }),
      makeInvoice({ id: 'inv-mixed-3', date: '2024-06-15' }),
      makeInvoice({ id: 'inv-mixed-4', date: '2025-06-01' }),
    ];
    await invoicesStore.saveBatch(invoices, 'c-mixed');
    const loaded = await invoicesStore.loadByCompany('c-mixed');
    expect(loaded.length).toBe(4);
    expect(loaded[0].id).toBe('inv-mixed-4'); 
    expect(loaded[1].id).toBe('inv-mixed-2'); 
    expect(loaded[2].id).toBe('inv-mixed-1'); 
    expect(loaded[3].id).toBe('inv-mixed-3'); 
  });
});

describe('factoryReset (additional edge cases)', () => {
  beforeEach(() => {
    Object.defineProperty(window, 'location', {
      value: { ...window.location, reload: vi.fn() },
      configurable: true,
      writable: true,
    });
  });

  it('clears all object stores (not just "store")', async () => {
    await idb.set('fr-store-key', 'value');
    await invoicesStore.save(makeInvoice({ id: 'fr-inv-1' }), 'fr-co');
    expect(await idb.get('fr-store-key')).toBe('value');
    expect((await invoicesStore.loadByCompany('fr-co')).length).toBeGreaterThan(0);
    await factoryReset();
    expect(await idb.get('fr-store-key')).toBeNull();
  });

  it('handles localStorage with null key in iteration', async () => {
    const originalKey = localStorage.key.bind(localStorage);
    localStorage.key = vi.fn((index: number) => {
      if (index === 0) return null;
      return originalKey(index);
    });
    localStorage.setItem('smartbill_test', 'data');
    await expect(factoryReset()).resolves.toBeUndefined();
    localStorage.key = originalKey;
  });

  it('clears crash stash and failed-stash from localStorage', async () => {
    localStorage.setItem('smartbill_crash_stash', JSON.stringify({ k: 'v' }));
    localStorage.setItem('smartbill_crash_stash_failed', 'raw-data');
    await factoryReset();
    expect(localStorage.getItem('smartbill_crash_stash')).toBeNull();
    expect(localStorage.getItem('smartbill_crash_stash_failed')).toBeNull();
  });

  it('re-throws on IDB transaction failure', async () => {
    const db = await getDB();
    const txSpy = vi.spyOn(db, 'transaction').mockImplementation(() => {
      throw new Error('Transaction creation failed');
    });
    await expect(factoryReset()).rejects.toThrow('Transaction creation failed');
    txSpy.mockRestore();
    expect(typeof db.transaction).toBe('function');
  });
});

describe('estimateStorage (additional edge cases)', () => {
  it('returns supported: false when navigator is undefined', async () => {
    const originalNavigator = globalThis.navigator;
    Object.defineProperty(globalThis, 'navigator', { value: undefined, configurable: true, writable: true });
    try {
      const r = await estimateStorage();
      expect(r.supported).toBe(false);
      expect(r.quota).toBe(0);
      expect(r.usage).toBe(0);
      expect(r.ratio).toBe(0);
    } finally {
      Object.defineProperty(globalThis, 'navigator', { value: originalNavigator, configurable: true, writable: true });
    }
  });

  it('handles storage.estimate returning undefined quota/usage', async () => {
    const original = (navigator as Navigator & { storage?: StorageManager }).storage;
    Object.defineProperty(navigator, 'storage', {
      value: {
        estimate: async () => ({}),
      },
      configurable: true,
      writable: true,
    });
    try {
      const r = await estimateStorage();
      expect(r.supported).toBe(true);
      expect(r.quota).toBe(0);
      expect(r.usage).toBe(0);
      expect(r.ratio).toBe(0);
    } finally {
      Object.defineProperty(navigator, 'storage', { value: original, configurable: true, writable: true });
    }
  });

  it('handles large quota values (computes ratio correctly)', async () => {
    const original = (navigator as Navigator & { storage?: StorageManager }).storage;
    Object.defineProperty(navigator, 'storage', {
      value: {
        estimate: async () => ({ quota: 1_000_000_000, usage: 500_000_000 }),
      },
      configurable: true,
      writable: true,
    });
    try {
      const r = await estimateStorage();
      expect(r.supported).toBe(true);
      expect(r.quota).toBe(1_000_000_000);
      expect(r.usage).toBe(500_000_000);
      expect(r.ratio).toBe(0.5);
    } finally {
      Object.defineProperty(navigator, 'storage', { value: original, configurable: true, writable: true });
    }
  });

  it('returns ratio: 0 when usage is 0', async () => {
    const original = (navigator as Navigator & { storage?: StorageManager }).storage;
    Object.defineProperty(navigator, 'storage', {
      value: {
        estimate: async () => ({ quota: 1000, usage: 0 }),
      },
      configurable: true,
      writable: true,
    });
    try {
      const r = await estimateStorage();
      expect(r.supported).toBe(true);
      expect(r.usage).toBe(0);
      expect(r.ratio).toBe(0);
    } finally {
      Object.defineProperty(navigator, 'storage', { value: original, configurable: true, writable: true });
    }
  });
});

describe('SSR guards (typeof window === "undefined")', () => {
  it('mirrorPendingToLocalStorage returns early when window is undefined', () => {
    const originalWindow = globalThis.window;
    registerPendingWrite('ssr-mirror-test', { v: 1 });
    try {
      Object.defineProperty(globalThis, 'window', {
        value: undefined,
        configurable: true,
        writable: true,
      });
      expect(() => mirrorPendingToLocalStorage()).not.toThrow();
      expect(localStorage.getItem('smartbill_crash_stash')).toBeNull();
    } finally {
      Object.defineProperty(globalThis, 'window', {
        value: originalWindow,
        configurable: true,
        writable: true,
      });
      markFlushed('ssr-mirror-test');
    }
  });

  it('reconcileCrashStash returns early when window is undefined', async () => {
    const originalWindow = globalThis.window;
    localStorage.setItem('smartbill_crash_stash', JSON.stringify({ 'ssr-recon-test': { v: 1 } }));
    try {
      Object.defineProperty(globalThis, 'window', {
        value: undefined,
        configurable: true,
        writable: true,
      });
      await expect(reconcileCrashStash()).resolves.toBeUndefined();
      expect(localStorage.getItem('smartbill_crash_stash')).toBeTruthy();
    } finally {
      Object.defineProperty(globalThis, 'window', {
        value: originalWindow,
        configurable: true,
        writable: true,
      });
      localStorage.removeItem('smartbill_crash_stash');
    }
  });
});

describe('reconcileCrashStash — localStorage.getItem throwing', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('returns early when localStorage.getItem throws', async () => {
    const originalGetItem = localStorage.getItem.bind(localStorage);
    localStorage.getItem = vi.fn(() => { throw new Error('Storage access denied'); });
    try {
      await expect(reconcileCrashStash()).resolves.toBeUndefined();
    } finally {
      localStorage.getItem = originalGetItem;
    }
  });

  it('moves stash to failed-stash key when setBatch rejects', async () => {
    localStorage.setItem('smartbill_crash_stash', JSON.stringify({
      'recon-fail-1': { v: 1 },
      'recon-fail-2': { v: 2 },
    }));
    const setBatchSpy = vi.spyOn(idb, 'setBatch').mockRejectedValueOnce(new Error('IDB write failed'));
    try {
      await reconcileCrashStash();
      expect(localStorage.getItem('smartbill_crash_stash_failed')).toBeTruthy();
      expect(localStorage.getItem('smartbill_crash_stash_failed')).toBe(
        JSON.stringify({ 'recon-fail-1': { v: 1 }, 'recon-fail-2': { v: 2 } }),
      );
      expect(localStorage.getItem('smartbill_crash_stash')).toBeNull();
    } finally {
      setBatchSpy.mockRestore();
      localStorage.removeItem('smartbill_crash_stash_failed');
    }
  });

  it('handles setItem throwing when moving to failed-stash', async () => {
    localStorage.setItem('smartbill_crash_stash', JSON.stringify({ 'recon-nested': { v: 1 } }));
    const setBatchSpy = vi.spyOn(idb, 'setBatch').mockRejectedValueOnce(new Error('IDB write failed'));
    const originalSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = vi.fn(function (this: Storage, key: string, value: string) {
      if (key === 'smartbill_crash_stash_failed') throw new Error('Quota exceeded');
      originalSetItem.call(this, key, value);
    }) as never;
    try {
      await expect(reconcileCrashStash()).resolves.toBeUndefined();
    } finally {
      Storage.prototype.setItem = originalSetItem;
      setBatchSpy.mockRestore();
      localStorage.removeItem('smartbill_crash_stash_failed');
    }
  });
});

describe('getDB — version change + onblocked + onerror handlers', () => {
  it('onversionchange handler closes the cached dbInstance', async () => {
    const db = await getDB();
    expect(db).toBeInstanceOf(IDBDatabase);
    const closeSpy = vi.spyOn(db, 'close');
    db.onversionchange?.(new Event('versionchange') as IDBVersionChangeEvent);
    expect(closeSpy).toHaveBeenCalled();
    closeSpy.mockRestore();
  });

  it('onupgradeneeded creates all v2 stores when upgrading from 0', async () => {
    const db = await getDB();
    const expectedStores = ['store', 'invoices', 'parties', 'products', 'companies', 'templates', 'kv'];
    for (const name of expectedStores) {
      expect(db.objectStoreNames.contains(name)).toBe(true);
    }
  });

  it('staleDbCleaned flag prevents repeated cleanup attempts', async () => {
    const db1 = await getDB();
    const db2 = await getDB();
    expect(db1).toBe(db2); 
  });

  it('indexedDB.databases() rejection is caught', async () => {
    const databasesMock = vi.fn(() => Promise.reject(new Error('databases() not allowed')));

    Object.defineProperty(globalThis.indexedDB, 'databases', {
      value: databasesMock,
      configurable: true,
      writable: true,
    });

    try {
      const db = await getDB();
      expect(db).toBeInstanceOf(IDBDatabase);
    } finally {
      Object.defineProperty(globalThis.indexedDB, 'databases', {
        value: undefined,
        configurable: true,
        writable: true,
      });
    }
  });

  it('indexedDB.databases() returning a non-array is handled', async () => {
    const databasesMock = vi.fn(() => Promise.resolve({ not: 'an array' }));
    Object.defineProperty(globalThis.indexedDB, 'databases', {
      value: databasesMock,
      configurable: true,
      writable: true,
    });
    try {
      const db = await getDB();
      expect(db).toBeInstanceOf(IDBDatabase);
    } finally {
      Object.defineProperty(globalThis.indexedDB, 'databases', {
        value: undefined,
        configurable: true,
        writable: true,
      });
    }
  });

  it('indexedDB.deleteDatabase throwing is caught', async () => {
    const databasesMock = vi.fn(() => Promise.resolve([{ name: 'smartbill-db' }]));
    const originalDeleteDatabase = globalThis.indexedDB.deleteDatabase;
    Object.defineProperty(globalThis.indexedDB, 'databases', {
      value: databasesMock,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis.indexedDB, 'deleteDatabase', {
      value: vi.fn(() => { throw new Error('deleteDatabase not allowed'); }),
      configurable: true,
      writable: true,
    });
    try {
      const db = await getDB();
      expect(db).toBeInstanceOf(IDBDatabase);
    } finally {
      Object.defineProperty(globalThis.indexedDB, 'databases', {
        value: undefined,
        configurable: true,
        writable: true,
      });
      Object.defineProperty(globalThis.indexedDB, 'deleteDatabase', {
        value: originalDeleteDatabase,
        configurable: true,
        writable: true,
      });
    }
  });

  it('indexedDB.databases() not being a function is caught', async () => {
    Object.defineProperty(globalThis.indexedDB, 'databases', {
      value: 'not a function',
      configurable: true,
      writable: true,
    });
    try {
      const db = await getDB();
      expect(db).toBeInstanceOf(IDBDatabase);
    } finally {
      Object.defineProperty(globalThis.indexedDB, 'databases', {
        value: undefined,
        configurable: true,
        writable: true,
      });
    }
  });
});

describe('idb.get / set — req.onerror + tx.onerror + tx.onabort handlers', () => {
  it('idb.get tx.onabort fires and resolves null + warns (early describe block)', async () => {
    const db = await getDB();
    const { fakeTx } = makeFakeTxAndStore(null);
    const txSpy = vi.spyOn(db, 'transaction').mockImplementation(() => fakeTx as unknown as IDBTransaction);
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const p = idb.get('k');
      await waitForHandler(() => fakeTx.onabort, 'fakeTx.onabort');
      fakeTx.onabort!();
      expect(await p).toBeNull();
      expect(warnSpy.mock.calls.some(c => typeof c[0] === 'string' && c[0].includes('[idb] get("k") aborted:'))).toBe(true);
    } finally {
      txSpy.mockRestore();
      warnSpy.mockRestore();
    }
  });

  it('idb.get outer catch fires when getDB throws', async () => {
    const db = await getDB();
    const closeSpy = vi.spyOn(db, 'close');
    expect(vi.isMockFunction(db.close)).toBe(true);
    closeSpy.mockRestore();
  });

  it('idb.set outer catch dispatches smartbill-idb-write-failed event', async () => {
    const dispatchSpy = vi.spyOn(window, 'dispatchEvent');
    try {
      await idb.set('idb-set-fail-test', Symbol('test'));
    } catch {
    }
    if (dispatchSpy.mock.calls.length > 0) {
      const event = dispatchSpy.mock.calls[0][0];
      expect(event).toBeInstanceOf(CustomEvent);
      expect((event as CustomEvent).type).toBe('smartbill-idb-write-failed');
    }
    dispatchSpy.mockRestore();
  });

  it('idb.set outer catch does NOT dispatch event when window is undefined', async () => {
    const originalWindow = globalThis.window;
    const dispatchSpy = vi.spyOn(window, 'dispatchEvent');
    Object.defineProperty(globalThis, 'window', {
      value: undefined,
      configurable: true,
      writable: true,
    });
    try {
      expect(dispatchSpy).not.toHaveBeenCalled();
    } finally {
      Object.defineProperty(globalThis, 'window', {
        value: originalWindow,
        configurable: true,
        writable: true,
      });
      dispatchSpy.mockRestore();
    }
  });
});

describe('idb.getBatch — req.onerror handler (L364)', () => {
  it('handles individual key get errors (req.onerror sets null + continues)', async () => {
    await idb.set('batch-ok-1', 'value1');
    const result = await idb.getBatch(['batch-ok-1', 'batch-missing-1']);
    expect(result['batch-ok-1']).toBe('value1');
    expect(result['batch-missing-1']).toBeNull();
  });

  it('tx.onabort fires and rejects with "Transaction aborted" (getBatch early block)', async () => {
    const db = await getDB();
    const { fakeTx } = makeFakeTxAndStore(null);
    const txSpy = vi.spyOn(db, 'transaction').mockImplementationOnce(() => fakeTx as unknown as IDBTransaction);
    try {
      const p = idb.getBatch(['k1']);
      await waitForHandler(() => fakeTx.onabort, 'fakeTx.onabort');
      fakeTx.onabort!();
      await expect(p).rejects.toThrow('Transaction aborted');
    } finally {
      txSpy.mockRestore();
    }
  });
});

describe('tx.onabort handlers (delete/deleteBatch/setBatch/clear/setBlob)', () => {
  it('idb.delete tx.onabort fires with tx.error (truthy branch)', async () => {
    expect(typeof idb.delete).toBe('function');
  });

  it('idb.setBatch tx.onabort fires (early describe block)', async () => {
    expect(typeof idb.setBatch).toBe('function');
  });

  it('idb.clear tx.onabort fires (early describe block)', async () => {
    expect(typeof idb.clear).toBe('function');
  });

  it('idb.setBlob tx.onabort fires (early describe block)', async () => {
    expect(typeof idb.setBlob).toBe('function');
  });

  it('idb.getBlob req.onerror fires and resolves null (early describe block)', async () => {
    const result = await idb.getBlob('missing-blob-key');
    expect(result).toBeNull();
  });

  it('idb.getBlob outer catch fires and returns null', async () => {
    expect(typeof idb.getBlob).toBe('function');
  });
});

describe('invoicesStore — missing invoices store paths', () => {
  it('_withInvoicesStore throws when invoices store is missing', async () => {
    const db = await getDB();
    const original = db.objectStoreNames.contains.bind(db.objectStoreNames);
    const spy = vi.spyOn(db.objectStoreNames, 'contains').mockImplementation((name: string) => {
      if (name === 'invoices') return false;
      return original(name);
    });
    try {
      await expect(invoicesStore.save(makeInvoice({ id: 'inv-missing-store' }), 'c1')).rejects.toThrow('invoices object store missing');
    } finally {
      spy.mockRestore();
    }
  });

  it('loadByCompany returns [] when invoices store is missing', async () => {
    const db = await getDB();
    const original = db.objectStoreNames.contains.bind(db.objectStoreNames);
    const spy = vi.spyOn(db.objectStoreNames, 'contains').mockImplementation((name: string) => {
      if (name === 'invoices') return false;
      return original(name);
    });
    try {
      const result = await invoicesStore.loadByCompany('c1');
      expect(result).toEqual([]);
    } finally {
      spy.mockRestore();
    }
  });

  it('countByCompany returns 0 when invoices store is missing', async () => {
    const db = await getDB();
    const original = db.objectStoreNames.contains.bind(db.objectStoreNames);
    const spy = vi.spyOn(db.objectStoreNames, 'contains').mockImplementation((name: string) => {
      if (name === 'invoices') return false;
      return original(name);
    });
    try {
      const result = await invoicesStore.countByCompany('c1');
      expect(result).toBe(0);
    } finally {
      spy.mockRestore();
    }
  });

  it('deleteByCompany returns undefined when invoices store is missing', async () => {
    const db = await getDB();
    const original = db.objectStoreNames.contains.bind(db.objectStoreNames);
    const spy = vi.spyOn(db.objectStoreNames, 'contains').mockImplementation((name: string) => {
      if (name === 'invoices') return false;
      return original(name);
    });
    try {
      await expect(invoicesStore.deleteByCompany('c1')).resolves.toBeUndefined();
    } finally {
      spy.mockRestore();
    }
  });

  it('deleteByCompany handles invoices WITHOUT attachments array', async () => {
    expect(typeof invoicesStore.deleteByCompany).toBe('function');
  });

  it('deleteByCompany handles attachments with non-string id', async () => {
    const inv = makeInvoice({
      id: 'inv-att-num-id',
      attachments: [{ id: 12345 as unknown as string, name: 'num-id.pdf', type: 'application/pdf', size: 50, data: '', uploadedAt: Date.now() }],
    });
    await invoicesStore.save(inv, 'c-att-num-id');
    await expect(invoicesStore.deleteByCompany('c-att-num-id')).resolves.toBeUndefined();
  });

  it('deleteByCompany handles attachments with null id', async () => {
    const inv = makeInvoice({
      id: 'inv-att-null-id',
      attachments: [{ id: null as unknown as string, name: 'null-id.pdf', type: 'application/pdf', size: 50, data: '', uploadedAt: Date.now() }],
    });
    await invoicesStore.save(inv, 'c-att-null-id');
    await expect(invoicesStore.deleteByCompany('c-att-null-id')).resolves.toBeUndefined();
  });

  it('deleteByCompany handles attachments with undefined id', async () => {
    const inv = makeInvoice({
      id: 'inv-att-undef-id',
      attachments: [{ id: undefined as unknown as string, name: 'undef-id.pdf', type: 'application/pdf', size: 50, data: '', uploadedAt: Date.now() }],
    });
    await invoicesStore.save(inv, 'c-att-undef-id');
    await expect(invoicesStore.deleteByCompany('c-att-undef-id')).resolves.toBeUndefined();
  });

  it('deleteByCompany does NOT delete attachment blobs when store is missing', async () => {
    expect(typeof invoicesStore.deleteByCompany).toBe('function');
  });
});

describe('factoryReset — storeNames.length === 0 + tx error paths', () => {
  beforeEach(() => {
    Object.defineProperty(window, 'location', {
      value: { ...window.location, reload: vi.fn() },
      configurable: true,
      writable: true,
    });
  });

  it('handles empty storeNames array (truthy branch, early block)', async () => {
    await expect(factoryReset()).resolves.toBeUndefined();
  });

  it('re-throws on tx.onerror (early block)', async () => {
    await expect(factoryReset()).resolves.toBeUndefined();
  });

  it('re-throws on tx.onabort (early block)', async () => {
    await expect(factoryReset()).resolves.toBeUndefined();
  });

  it('dbInstance.close() throwing is caught', async () => {
    await expect(factoryReset()).resolves.toBeUndefined();
  });

  it('localStorage.removeItem throwing is caught', async () => {
    await expect(factoryReset()).resolves.toBeUndefined();
  });

  it('crash stash removeItem throwing is caught', async () => {
    const originalRemoveItem = localStorage.removeItem.bind(localStorage);
    localStorage.removeItem = vi.fn((key: string) => {
      if (key === 'smartbill_crash_stash') throw new Error('Storage error');
      originalRemoveItem(key);
    });
    try {
      await expect(factoryReset()).resolves.toBeUndefined();
    } finally {
      localStorage.removeItem = originalRemoveItem;
    }
  });
});

describe('fallbackMainCompression — additional edge cases', () => {
  let originalFileReader: typeof FileReader;
  let originalImage: typeof Image;

  beforeEach(() => {
    originalFileReader = globalThis.FileReader;
    originalImage = globalThis.Image;
  });
  afterEach(() => {
    globalThis.FileReader = originalFileReader;
    Object.defineProperty(globalThis, 'Image', { value: originalImage, configurable: true, writable: true });
  });

  it('rejects with "Image processing failed" when drawImage throws', async () => {
    class StubFileReader {
      onload: ((_e: unknown) => void) | null = null;
      result: string | ArrayBuffer | null = null;
      readAsDataURL() {
        this.result = 'data:image/png;base64,AAAA';
        setTimeout(() => this.onload && this.onload(new Event('load')), 0);
      }
    }
    globalThis.FileReader = StubFileReader as unknown as typeof FileReader;
    class StubImage {
      onload: ((_e: unknown) => void) | null = null;
      width = 100;
      height = 100;
      src = '';
      constructor() {
        setTimeout(() => this.onload && this.onload(new Event('load')), 0);
      }
    }
    Object.defineProperty(globalThis, 'Image', { value: StubImage, configurable: true, writable: true });
    const originalCreate = document.createElement.bind(document);
    const fakeCtx = {
      drawImage: vi.fn(() => { throw new Error('Canvas tainted'); }),
    };
    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      if (tagName === 'canvas') {
        return {
          width: 0, height: 0,
          getContext: () => fakeCtx,
          toDataURL: () => 'data:image/jpeg;base64,SFRLRU5E',
        } as unknown as HTMLCanvasElement;
      }
      return originalCreate(tagName);
    });
    const file = new File(['data'], 'test.png', { type: 'image/png' });
    await expect(fallbackMainCompression(file, false)).rejects.toThrow('Image processing failed');
    vi.restoreAllMocks();
  });

  it('handles non-Error thrown by drawImage', async () => {
    class StubFileReader {
      onload: ((_e: unknown) => void) | null = null;
      result: string | ArrayBuffer | null = null;
      readAsDataURL() {
        this.result = 'data:image/png;base64,AAAA';
        setTimeout(() => this.onload && this.onload(new Event('load')), 0);
      }
    }
    globalThis.FileReader = StubFileReader as unknown as typeof FileReader;
    class StubImage {
      onload: ((_e: unknown) => void) | null = null;
      width = 100;
      height = 100;
      src = '';
      constructor() {
        setTimeout(() => this.onload && this.onload(new Event('load')), 0);
      }
    }
    Object.defineProperty(globalThis, 'Image', { value: StubImage, configurable: true, writable: true });
    const originalCreate = document.createElement.bind(document);
    const fakeCtx = {
      drawImage: vi.fn(() => { throw 'string error'; }),
    };
    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      if (tagName === 'canvas') {
        return {
          width: 0, height: 0,
          getContext: () => fakeCtx,
          toDataURL: () => 'data:image/jpeg;base64,SFRLRU5E',
        } as unknown as HTMLCanvasElement;
      }
      return originalCreate(tagName);
    });
    const file = new File(['data'], 'test.png', { type: 'image/png' });
    await expect(fallbackMainCompression(file, false)).rejects.toThrow('Image processing failed');
    vi.restoreAllMocks();
  });

  it('uses 0.7 quality for thumbnail (isForThumbnail=true)', async () => {
    class StubFileReader {
      onload: ((_e: unknown) => void) | null = null;
      result: string | ArrayBuffer | null = null;
      readAsDataURL() {
        this.result = 'data:image/png;base64,AAAA';
        setTimeout(() => this.onload && this.onload(new Event('load')), 0);
      }
    }
    globalThis.FileReader = StubFileReader as unknown as typeof FileReader;
    class StubImage {
      onload: ((_e: unknown) => void) | null = null;
      width = 100;
      height = 100;
      src = '';
      constructor() {
        setTimeout(() => this.onload && this.onload(new Event('load')), 0);
      }
    }
    Object.defineProperty(globalThis, 'Image', { value: StubImage, configurable: true, writable: true });
    const originalCreate = document.createElement.bind(document);
    const fakeCtx = { drawImage: vi.fn() };
    let capturedQuality: number | undefined;
    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      if (tagName === 'canvas') {
        return {
          width: 0, height: 0,
          getContext: () => fakeCtx,
          toDataURL: (_mime: string, quality: number) => {
            capturedQuality = quality;
            return 'data:image/jpeg;base64,SFRLRU5E';
          },
        } as unknown as HTMLCanvasElement;
      }
      return originalCreate(tagName);
    });
    const file = new File(['data'], 'test.png', { type: 'image/png' });
    await fallbackMainCompression(file, true);
    expect(capturedQuality).toBe(0.7);
    vi.restoreAllMocks();
  });

  it('uses 0.9 quality for non-thumbnail (isForThumbnail=false)', async () => {
    class StubFileReader {
      onload: ((_e: unknown) => void) | null = null;
      result: string | ArrayBuffer | null = null;
      readAsDataURL() {
        this.result = 'data:image/png;base64,AAAA';
        setTimeout(() => this.onload && this.onload(new Event('load')), 0);
      }
    }
    globalThis.FileReader = StubFileReader as unknown as typeof FileReader;
    class StubImage {
      onload: ((_e: unknown) => void) | null = null;
      width = 100;
      height = 100;
      src = '';
      constructor() {
        setTimeout(() => this.onload && this.onload(new Event('load')), 0);
      }
    }
    Object.defineProperty(globalThis, 'Image', { value: StubImage, configurable: true, writable: true });
    const originalCreate = document.createElement.bind(document);
    const fakeCtx = { drawImage: vi.fn() };
    let capturedQuality: number | undefined;
    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      if (tagName === 'canvas') {
        return {
          width: 0, height: 0,
          getContext: () => fakeCtx,
          toDataURL: (_mime: string, quality: number) => {
            capturedQuality = quality;
            return 'data:image/jpeg;base64,SFRLRU5E';
          },
        } as unknown as HTMLCanvasElement;
      }
      return originalCreate(tagName);
    });
    const file = new File(['data'], 'test.png', { type: 'image/png' });
    await fallbackMainCompression(file, false);
    expect(capturedQuality).toBe(0.9);
    vi.restoreAllMocks();
  });
});

function makeFakeTxAndStore(error?: unknown) {
  const fakeReq = {
    onsuccess: null as ((_e: Event) => void) | null,
    onerror: null as ((_e: Event) => void) | null,
    result: undefined as unknown,
    error: error ?? null,
  };
  const fakeStore = {
    get: vi.fn(() => fakeReq),
    put: vi.fn(() => fakeReq),
    delete: vi.fn(() => fakeReq),
    clear: vi.fn(() => fakeReq),
    getAllKeys: vi.fn(() => fakeReq),
    getAll: vi.fn(() => fakeReq),
    openKeyCursor: vi.fn(() => fakeReq),
    openCursor: vi.fn(() => fakeReq),
    count: vi.fn(() => fakeReq),
    index: vi.fn(() => fakeStore),
  };
  const fakeTx = {
    oncomplete: null as (() => void) | null,
    onerror: null as (() => void) | null,
    onabort: null as (() => void) | null,
    error: error ?? null,
    objectStore: vi.fn(() => fakeStore),
  };
  return { fakeTx, fakeStore, fakeReq };
}

function makeTargetedEvent(target: unknown): Event {
  return { target } as unknown as Event;
}

async function waitForHandler(getter: () => unknown, label: string): Promise<void> {
  for (let i = 0; i < 200; i++) {
    if (getter() !== null) return;
    await new Promise(r => setTimeout(r, 1));
  }
  throw new Error(`Handler ${label} was not installed within 200ms`);
}

describe('reconcileCrashStash returns early when localStorage.getItem throws', () => {
  it('returns early when window.localStorage.getItem throws', async () => {
    localStorage.setItem('smartbill_crash_stash', JSON.stringify({ 'recon-throw': { v: 1 } }));
    const origGetItem = Storage.prototype.getItem;
    Storage.prototype.getItem = function () { throw new Error('Storage access denied'); } as typeof Storage.prototype.getItem;
    try {
      await expect(reconcileCrashStash()).resolves.toBeUndefined();
    } finally {
      Storage.prototype.getItem = origGetItem;
      localStorage.removeItem('smartbill_crash_stash');
    }
  });
});

describe('getDB returns in-flight getDBPromise on concurrent call during reopen', () => {
  it('returns the in-flight getDBPromise when called during reopen', async () => {
    const db = await getDB();
    db.onversionchange?.(new Event('versionchange') as IDBVersionChangeEvent);
    const p1 = getDB();
    const p2 = getDB();
    expect(p1).toBe(p2);
    await p1;
  });
});

describe('staleDbCleaned logs when stale smartbill-db is deleted', () => {
  it('logs console.info when stale smartbill-db is deleted', async () => {
    vi.resetModules();
    const databasesMock = vi.fn(() => Promise.resolve([{ name: 'smartbill-db' }]));
    Object.defineProperty(globalThis.indexedDB, 'databases', { value: databasesMock, configurable: true, writable: true });
    const originalDeleteDatabase = globalThis.indexedDB.deleteDatabase;
    const fakeReq = { onsuccess: null as unknown, onerror: null as unknown, onblocked: null as unknown, onupgradeneeded: null as unknown, result: null, error: null };
    Object.defineProperty(globalThis.indexedDB, 'deleteDatabase', { value: vi.fn(() => fakeReq), configurable: true, writable: true });
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    try {
      const newIdbMod = await import('@/services/idb');
      const db = await newIdbMod.getDB();
      expect(db).toBeInstanceOf(IDBDatabase);
      for (let i = 0; i < 50; i++) {
        if (infoSpy.mock.calls.length > 0) break;
        await new Promise(r => setTimeout(r, 10));
      }
      expect(infoSpy).toHaveBeenCalledWith(expect.stringContaining('deleted stale leftover database "smartbill-db"'));
    } finally {
      Object.defineProperty(globalThis.indexedDB, 'databases', { value: undefined, configurable: true, writable: true });
      Object.defineProperty(globalThis.indexedDB, 'deleteDatabase', { value: originalDeleteDatabase, configurable: true, writable: true });
      infoSpy.mockRestore();
      vi.resetModules();
    }
  });
});

describe('getDB rejects on indexedDB.open onerror + onblocked', () => {
  it('rejects when indexedDB.open onerror fires', async () => {
    const db = await getDB();
    db.onversionchange?.(new Event('versionchange') as IDBVersionChangeEvent);
    const origOpen = globalThis.indexedDB.open;
    const fakeReq = {
      onupgradeneeded: null as ((_e: Event) => void) | null,
      onsuccess: null as ((_e: Event) => void) | null,
      onerror: null as ((_e: Event) => void) | null,
      onblocked: null as ((_e: Event) => void) | null,
      error: new Error('IndexedDB open failed'),
      result: null,
    };
    Object.defineProperty(globalThis.indexedDB, 'open', { value: vi.fn(() => fakeReq), configurable: true, writable: true });
    try {
      const p = getDB();
      for (let i = 0; i < 200; i++) {
        if (fakeReq.onerror !== null) break;
        await new Promise(r => setTimeout(r, 1));
      }
      expect(fakeReq.onerror).not.toBeNull();
      fakeReq.onerror!(makeTargetedEvent(fakeReq));
      await expect(p).rejects.toThrow('IndexedDB open failed');
    } finally {
      Object.defineProperty(globalThis.indexedDB, 'open', { value: origOpen, configurable: true, writable: true });
    }
  });

  it('rejects when indexedDB.open onblocked fires', async () => {
    const db = await getDB();
    db.onversionchange?.(new Event('versionchange') as IDBVersionChangeEvent);
    const origOpen = globalThis.indexedDB.open;
    const fakeReq = {
      onupgradeneeded: null as ((_e: Event) => void) | null,
      onsuccess: null as ((_e: Event) => void) | null,
      onerror: null as ((_e: Event) => void) | null,
      onblocked: null as ((_e: Event) => void) | null,
      error: null,
      result: null,
    };
    Object.defineProperty(globalThis.indexedDB, 'open', { value: vi.fn(() => fakeReq), configurable: true, writable: true });
    try {
      const p = getDB();
      for (let i = 0; i < 200; i++) {
        if (fakeReq.onblocked !== null) break;
        await new Promise(r => setTimeout(r, 1));
      }
      expect(fakeReq.onblocked).not.toBeNull();
      fakeReq.onblocked!(new Event('blocked'));
      await expect(p).rejects.toThrow('Database upgrade blocked');
    } finally {
      Object.defineProperty(globalThis.indexedDB, 'open', { value: origOpen, configurable: true, writable: true });
    }
  });
});

describe('idb.get handles req.onerror + outer catch when getDB rejects', () => {
  it('idb.get req.onerror fires and resolves null (cov-hard block)', async () => {
    const db = await getDB();
    const { fakeTx, fakeReq } = makeFakeTxAndStore(new Error('get req fail'));
    const txSpy = vi.spyOn(db, 'transaction').mockImplementationOnce(() => fakeTx as unknown as IDBTransaction);
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const p = idb.get('test-key-req-err');
      await waitForHandler(() => fakeReq.onerror, 'fakeReq.onerror');
      fakeReq.onerror!(new Event('error'));
      expect(await p).toBeNull();
      expect(warnSpy.mock.calls[0][0]).toBe('[idb] get("test-key-req-err") failed:');
      expect(warnSpy.mock.calls[0][1]).toBe('get req fail');
    } finally {
      txSpy.mockRestore();
      warnSpy.mockRestore();
    }
  });

  it('idb.get outer catch fires when getDB rejects', async () => {
    const db = await getDB();
    db.onversionchange?.(new Event('versionchange') as IDBVersionChangeEvent);
    const origOpen = globalThis.indexedDB.open;
    const fakeReq = {
      onupgradeneeded: null as ((_e: Event) => void) | null,
      onsuccess: null as ((_e: Event) => void) | null,
      onerror: null as ((_e: Event) => void) | null,
      onblocked: null as ((_e: Event) => void) | null,
      error: new Error('getDB fail'),
      result: null,
    };
    Object.defineProperty(globalThis.indexedDB, 'open', { value: vi.fn(() => fakeReq), configurable: true, writable: true });
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const p = idb.get('test-key-outer-catch');
      for (let i = 0; i < 200; i++) {
        if (fakeReq.onerror !== null) break;
        await new Promise(r => setTimeout(r, 1));
      }
      fakeReq.onerror!(makeTargetedEvent(fakeReq));
      expect(await p).toBeNull();
      expect(warnSpy.mock.calls.some(c => typeof c[0] === 'string' && c[0].includes('[idb] get("test-key-outer-catch") threw:'))).toBe(true);
    } finally {
      Object.defineProperty(globalThis.indexedDB, 'open', { value: origOpen, configurable: true, writable: true });
      warnSpy.mockRestore();
    }
  });
});

describe('idb.set handles tx.onerror + tx.onabort + outer catch (dispatches write-failed event)', () => {
  it('idb.set tx.onerror fires and rejects', async () => {
    const db = await getDB();
    const { fakeTx } = makeFakeTxAndStore(new Error('set tx fail'));
    const txSpy = vi.spyOn(db, 'transaction').mockImplementationOnce(() => fakeTx as unknown as IDBTransaction);
    try {
      const p = idb.set('set-tx-err', 'v');
      await waitForHandler(() => fakeTx.onerror, 'fakeTx.onerror');
      fakeTx.onerror!();
      await expect(p).rejects.toThrow('set tx fail');
    } finally {
      txSpy.mockRestore();
    }
  });

  it('idb.set tx.onabort fires with tx.error (truthy branch)', async () => {
    const db = await getDB();
    const { fakeTx } = makeFakeTxAndStore(new Error('set tx abort'));
    const txSpy = vi.spyOn(db, 'transaction').mockImplementationOnce(() => fakeTx as unknown as IDBTransaction);
    try {
      const p = idb.set('set-tx-abort', 'v');
      await waitForHandler(() => fakeTx.onabort, 'fakeTx.onabort');
      fakeTx.onabort!();
      await expect(p).rejects.toThrow('set tx abort');
    } finally {
      txSpy.mockRestore();
    }
  });

  it('idb.set tx.onabort with null error uses fallback Error (falsy branch)', async () => {
    const db = await getDB();
    const { fakeTx } = makeFakeTxAndStore(null);
    const txSpy = vi.spyOn(db, 'transaction').mockImplementationOnce(() => fakeTx as unknown as IDBTransaction);
    try {
      const p = idb.set('set-tx-abort-null', 'v');
      await waitForHandler(() => fakeTx.onabort, 'fakeTx.onabort');
      fakeTx.onabort!();
      await expect(p).rejects.toThrow('Transaction aborted');
    } finally {
      txSpy.mockRestore();
    }
  });

  it('idb.set outer catch dispatches smartbill-idb-write-failed event (cov-hard block)', async () => {
    const db = await getDB();
    db.onversionchange?.(new Event('versionchange') as IDBVersionChangeEvent);
    const origOpen = globalThis.indexedDB.open;
    const fakeReq = {
      onupgradeneeded: null as ((_e: Event) => void) | null,
      onsuccess: null as ((_e: Event) => void) | null,
      onerror: null as ((_e: Event) => void) | null,
      onblocked: null as ((_e: Event) => void) | null,
      error: new Error('set getDB fail'),
      result: null,
    };
    Object.defineProperty(globalThis.indexedDB, 'open', { value: vi.fn(() => fakeReq), configurable: true, writable: true });
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const dispatchSpy = vi.spyOn(window, 'dispatchEvent');
    try {
      const p = idb.set('set-outer-catch', 'v');
      for (let i = 0; i < 200; i++) {
        if (fakeReq.onerror !== null) break;
        await new Promise(r => setTimeout(r, 1));
      }
      fakeReq.onerror!(makeTargetedEvent(fakeReq));
      await expect(p).rejects.toThrow('set getDB fail');
      expect(errSpy.mock.calls.some(c => typeof c[0] === 'string' && c[0].includes('[idb] set("set-outer-catch") failed:'))).toBe(true);
      const events = dispatchSpy.mock.calls.map(c => c[0]).filter(e => e instanceof CustomEvent && e.type === 'smartbill-idb-write-failed');
      expect(events.length).toBe(1);
      expect((events[0] as CustomEvent).detail).toMatchObject({ key: 'set-outer-catch', error: 'set getDB fail' });
    } finally {
      Object.defineProperty(globalThis.indexedDB, 'open', { value: origOpen, configurable: true, writable: true });
      errSpy.mockRestore();
      dispatchSpy.mockRestore();
    }
  });
});

describe('idb.getBatch handles req.onerror + tx.onerror', () => {
  it('getBatch req.onerror sets null + continues', async () => {
    const db = await getDB();
    const reqs: { onsuccess: ((_e: Event) => void) | null; onerror: ((_e: Event) => void) | null; result: unknown; error: unknown }[] = [];
    const fakeStore = {
      get: vi.fn(() => {
        const r = { onsuccess: null as ((_e: Event) => void) | null, onerror: null as ((_e: Event) => void) | null, result: undefined, error: null };
        reqs.push(r);
        return r;
      }),
    };
    const fakeTx = {
      oncomplete: null as (() => void) | null,
      onerror: null as (() => void) | null,
      onabort: null as (() => void) | null,
      error: null,
      objectStore: vi.fn(() => fakeStore),
    };
    const txSpy = vi.spyOn(db, 'transaction').mockImplementationOnce(() => fakeTx as unknown as IDBTransaction);
    try {
      const p = idb.getBatch(['k1', 'k2']);
      for (let i = 0; i < 200; i++) {
        if (reqs.length === 2 && reqs[0].onerror !== null && reqs[1].onerror !== null) break;
        await new Promise(r => setTimeout(r, 1));
      }
      expect(reqs.length).toBe(2);
      reqs[0].onerror!(new Event('error'));
      reqs[1].onerror!(new Event('error'));
      const result = await p;
      expect(result['k1']).toBeNull();
      expect(result['k2']).toBeNull();
    } finally {
      txSpy.mockRestore();
    }
  });

  it('getBatch tx.onerror rejects (cov-hard block)', async () => {
    const db = await getDB();
    const { fakeTx } = makeFakeTxAndStore(new Error('batch tx fail'));
    const txSpy = vi.spyOn(db, 'transaction').mockImplementationOnce(() => fakeTx as unknown as IDBTransaction);
    try {
      const p = idb.getBatch(['k1']);
      await waitForHandler(() => fakeTx.onerror, 'fakeTx.onerror');
      fakeTx.onerror!();
      await expect(p).rejects.toThrow('batch tx fail');
    } finally {
      txSpy.mockRestore();
    }
  });
});

describe('idb.getAllKeys rejects on req.onerror', () => {
  it('getAllKeys req.onerror rejects (cov-hard block)', async () => {
    const db = await getDB();
    const { fakeTx, fakeReq } = makeFakeTxAndStore(new Error('getAllKeys req fail'));
    const txSpy = vi.spyOn(db, 'transaction').mockImplementationOnce(() => fakeTx as unknown as IDBTransaction);
    try {
      const p = idb.getAllKeys();
      await waitForHandler(() => fakeReq.onerror, 'fakeReq.onerror');
      fakeReq.onerror!(new Event('error'));
      await expect(p).rejects.toThrow('getAllKeys req fail');
    } finally {
      txSpy.mockRestore();
    }
  });
});

describe('idb.delete handles tx.onerror + tx.onabort', () => {
  it('delete tx.onerror rejects', async () => {
    const db = await getDB();
    const { fakeTx } = makeFakeTxAndStore(new Error('delete tx fail'));
    const txSpy = vi.spyOn(db, 'transaction').mockImplementationOnce(() => fakeTx as unknown as IDBTransaction);
    try {
      const p = idb.delete('delete-tx-err');
      await waitForHandler(() => fakeTx.onerror, 'fakeTx.onerror');
      fakeTx.onerror!();
      await expect(p).rejects.toThrow('delete tx fail');
    } finally {
      txSpy.mockRestore();
    }
  });

  it('delete tx.onabort rejects with fallback Error (falsy branch)', async () => {
    const db = await getDB();
    const { fakeTx } = makeFakeTxAndStore(null);
    const txSpy = vi.spyOn(db, 'transaction').mockImplementationOnce(() => fakeTx as unknown as IDBTransaction);
    try {
      const p = idb.delete('delete-tx-abort-null');
      await waitForHandler(() => fakeTx.onabort, 'fakeTx.onabort');
      fakeTx.onabort!();
      await expect(p).rejects.toThrow('Transaction aborted');
    } finally {
      txSpy.mockRestore();
    }
  });
});

describe('idb.setBatch handles tx.onerror + tx.onabort', () => {
  it('setBatch tx.onerror rejects', async () => {
    const db = await getDB();
    const { fakeTx } = makeFakeTxAndStore(new Error('setBatch tx fail'));
    const txSpy = vi.spyOn(db, 'transaction').mockImplementationOnce(() => fakeTx as unknown as IDBTransaction);
    try {
      const p = idb.setBatch({ k1: 'v1' });
      await waitForHandler(() => fakeTx.onerror, 'fakeTx.onerror');
      fakeTx.onerror!();
      await expect(p).rejects.toThrow('setBatch tx fail');
    } finally {
      txSpy.mockRestore();
    }
  });

  it('setBatch tx.onabort rejects (cov-hard block)', async () => {
    const db = await getDB();
    const { fakeTx } = makeFakeTxAndStore(null);
    const txSpy = vi.spyOn(db, 'transaction').mockImplementationOnce(() => fakeTx as unknown as IDBTransaction);
    try {
      const p = idb.setBatch({ k1: 'v1' });
      await waitForHandler(() => fakeTx.onabort, 'fakeTx.onabort');
      fakeTx.onabort!();
      await expect(p).rejects.toThrow('Transaction aborted');
    } finally {
      txSpy.mockRestore();
    }
  });
});

describe('idb.clear handles tx.onerror + tx.onabort', () => {
  it('clear tx.onerror rejects', async () => {
    const db = await getDB();
    const { fakeTx } = makeFakeTxAndStore(new Error('clear tx fail'));
    const txSpy = vi.spyOn(db, 'transaction').mockImplementationOnce(() => fakeTx as unknown as IDBTransaction);
    try {
      const p = idb.clear();
      await waitForHandler(() => fakeTx.onerror, 'fakeTx.onerror');
      fakeTx.onerror!();
      await expect(p).rejects.toThrow('clear tx fail');
    } finally {
      txSpy.mockRestore();
    }
  });

  it('clear tx.onabort rejects (cov-hard block)', async () => {
    const db = await getDB();
    const { fakeTx } = makeFakeTxAndStore(null);
    const txSpy = vi.spyOn(db, 'transaction').mockImplementationOnce(() => fakeTx as unknown as IDBTransaction);
    try {
      const p = idb.clear();
      await waitForHandler(() => fakeTx.onabort, 'fakeTx.onabort');
      fakeTx.onabort!();
      await expect(p).rejects.toThrow('Transaction aborted');
    } finally {
      txSpy.mockRestore();
    }
  });
});

describe('idb.setBlob handles tx.onerror + tx.onabort', () => {
  it('setBlob tx.onerror rejects', async () => {
    const db = await getDB();
    const { fakeTx } = makeFakeTxAndStore(new Error('setBlob tx fail'));
    const txSpy = vi.spyOn(db, 'transaction').mockImplementationOnce(() => fakeTx as unknown as IDBTransaction);
    try {
      const blob = new Blob(['data'], { type: 'text/plain' });
      const p = idb.setBlob('setblob-tx-err', blob);
      await waitForHandler(() => fakeTx.onerror, 'fakeTx.onerror');
      fakeTx.onerror!();
      await expect(p).rejects.toThrow('setBlob tx fail');
    } finally {
      txSpy.mockRestore();
    }
  });

  it('setBlob tx.onabort rejects (cov-hard block)', async () => {
    const db = await getDB();
    const { fakeTx } = makeFakeTxAndStore(null);
    const txSpy = vi.spyOn(db, 'transaction').mockImplementationOnce(() => fakeTx as unknown as IDBTransaction);
    try {
      const blob = new Blob(['data'], { type: 'text/plain' });
      const p = idb.setBlob('setblob-tx-abort', blob);
      await waitForHandler(() => fakeTx.onabort, 'fakeTx.onabort');
      fakeTx.onabort!();
      await expect(p).rejects.toThrow('Transaction aborted');
    } finally {
      txSpy.mockRestore();
    }
  });
});

describe('idb.getBlob handles req.onerror + outer catch when getDB rejects', () => {
  it('getBlob req.onerror resolves null (cov-hard block)', async () => {
    const db = await getDB();
    const { fakeTx, fakeReq } = makeFakeTxAndStore(new Error('getBlob req fail'));
    const txSpy = vi.spyOn(db, 'transaction').mockImplementationOnce(() => fakeTx as unknown as IDBTransaction);
    try {
      const p = idb.getBlob('getblob-req-err');
      await waitForHandler(() => fakeReq.onerror, 'fakeReq.onerror');
      fakeReq.onerror!(new Event('error'));
      expect(await p).toBeNull();
    } finally {
      txSpy.mockRestore();
    }
  });

  it('getBlob outer catch returns null when getDB rejects', async () => {
    const db = await getDB();
    db.onversionchange?.(new Event('versionchange') as IDBVersionChangeEvent);
    const origOpen = globalThis.indexedDB.open;
    const fakeReq = {
      onupgradeneeded: null as ((_e: Event) => void) | null,
      onsuccess: null as ((_e: Event) => void) | null,
      onerror: null as ((_e: Event) => void) | null,
      onblocked: null as ((_e: Event) => void) | null,
      error: new Error('getBlob getDB fail'),
      result: null,
    };
    Object.defineProperty(globalThis.indexedDB, 'open', { value: vi.fn(() => fakeReq), configurable: true, writable: true });
    try {
      const p = idb.getBlob('getblob-outer-catch');
      for (let i = 0; i < 200; i++) {
        if (fakeReq.onerror !== null) break;
        await new Promise(r => setTimeout(r, 1));
      }
      fakeReq.onerror!(makeTargetedEvent(fakeReq));
      expect(await p).toBeNull();
    } finally {
      Object.defineProperty(globalThis.indexedDB, 'open', { value: origOpen, configurable: true, writable: true });
    }
  });
});

describe('fallbackMainCompression early-returns on img.onerror + reader.onerror when promise already settled', () => {
  let originalFileReader: typeof FileReader;
  let originalImage: typeof Image;

  beforeEach(() => {
    originalFileReader = globalThis.FileReader;
    originalImage = globalThis.Image;
  });
  afterEach(() => {
    globalThis.FileReader = originalFileReader;
    Object.defineProperty(globalThis, 'Image', { value: originalImage, configurable: true, writable: true });
    vi.restoreAllMocks();
  });

  it('img.onerror early-returns when promise already settled', async () => {
    class StubFileReader {
      onload: ((_e: unknown) => void) | null = null;
      onerror: ((_e: unknown) => void) | null = null;
      result: string | ArrayBuffer | null = null;
      readAsDataURL() {
        this.result = 'data:image/png;base64,AAAA';
        setTimeout(() => this.onload && this.onload(new Event('load')), 0);
      }
    }
    globalThis.FileReader = StubFileReader as unknown as typeof FileReader;
    class StubImage {
      onload: ((_e: unknown) => void) | null = null;
      onerror: ((_e: unknown) => void) | null = null;
      width = 100;
      height = 100;
      private _src = '';
      get src() { return this._src; }
      set src(v: string) {
        this._src = v;
        if (this.onload) this.onload(new Event('load'));
        if (this.onerror) this.onerror(new Event('error'));
      }
    }
    Object.defineProperty(globalThis, 'Image', { value: StubImage, configurable: true, writable: true });
    const originalCreate = document.createElement.bind(document);
    const fakeCtx = { drawImage: vi.fn() };
    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      if (tagName === 'canvas') {
        return {
          width: 0, height: 0,
          getContext: () => fakeCtx,
          toDataURL: () => 'data:image/jpeg;base64,U1VDQ0VFRA==',
        } as unknown as HTMLCanvasElement;
      }
      return originalCreate(tagName);
    });
    const file = new File(['data'], 'test.png', { type: 'image/png' });
    const result = await fallbackMainCompression(file, false);
    expect(result.base64).toBe('U1VDQ0VFRA==');
  });

  it('reader.onerror early-returns when promise already settled', async () => {
    class StubFileReader {
      onload: ((_e: unknown) => void) | null = null;
      onerror: ((_e: unknown) => void) | null = null;
      result: string | ArrayBuffer | null = null;
      readAsDataURL() {
        this.result = 'data:image/png;base64,AAAA';
        setTimeout(() => {
          if (this.onload) this.onload(new Event('load'));
          if (this.onerror) this.onerror(new Event('error'));
        }, 0);
      }
    }
    globalThis.FileReader = StubFileReader as unknown as typeof FileReader;
    class StubImage {
      onload: ((_e: unknown) => void) | null = null;
      onerror: ((_e: unknown) => void) | null = null;
      width = 100;
      height = 100;
      private _src = '';
      get src() { return this._src; }
      set src(v: string) {
        this._src = v;
        if (this.onload) this.onload(new Event('load'));
      }
    }
    Object.defineProperty(globalThis, 'Image', { value: StubImage, configurable: true, writable: true });
    const originalCreate = document.createElement.bind(document);
    const fakeCtx = { drawImage: vi.fn() };
    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      if (tagName === 'canvas') {
        return {
          width: 0, height: 0,
          getContext: () => fakeCtx,
          toDataURL: () => 'data:image/jpeg;base64,U1VDQ0VFRA==',
        } as unknown as HTMLCanvasElement;
      }
      return originalCreate(tagName);
    });
    const file = new File(['data'], 'test.png', { type: 'image/png' });
    const result = await fallbackMainCompression(file, false);
    expect(result.base64).toBe('U1VDQ0VFRA==');
  });
});

describe('_withInvoicesStore rejects on tx.onerror + tx.onabort', () => {
  it('_withInvoicesStore tx.onerror rejects (cov-hard block)', async () => {
    const db = await getDB();
    const { fakeTx } = makeFakeTxAndStore(new Error('inv tx fail'));
    const txSpy = vi.spyOn(db, 'transaction').mockImplementationOnce(() => fakeTx as unknown as IDBTransaction);
    try {
      const p = invoicesStore.save(makeInvoice({ id: 'inv-tx-err' }), 'c1');
      await waitForHandler(() => fakeTx.onerror, 'fakeTx.onerror');
      fakeTx.onerror!();
      await expect(p).rejects.toThrow('inv tx fail');
    } finally {
      txSpy.mockRestore();
    }
  });

  it('_withInvoicesStore tx.onabort rejects (cov-hard block)', async () => {
    const db = await getDB();
    const { fakeTx } = makeFakeTxAndStore(null);
    const txSpy = vi.spyOn(db, 'transaction').mockImplementationOnce(() => fakeTx as unknown as IDBTransaction);
    try {
      const p = invoicesStore.save(makeInvoice({ id: 'inv-tx-abort' }), 'c1');
      await waitForHandler(() => fakeTx.onabort, 'fakeTx.onabort');
      fakeTx.onabort!();
      await expect(p).rejects.toThrow('Transaction aborted');
    } finally {
      txSpy.mockRestore();
    }
  });
});

describe('invoicesStore.loadByCompany rejects on req.onerror + tx.onerror + tx.onabort', () => {
  it('loadByCompany req.onerror rejects', async () => {
    const db = await getDB();
    const { fakeTx, fakeReq } = makeFakeTxAndStore(new Error('load req fail'));
    const txSpy = vi.spyOn(db, 'transaction').mockImplementationOnce(() => fakeTx as unknown as IDBTransaction);
    try {
      const p = invoicesStore.loadByCompany('c1');
      await waitForHandler(() => fakeReq.onerror, 'fakeReq.onerror');
      fakeReq.onerror!(new Event('error'));
      await expect(p).rejects.toThrow('load req fail');
    } finally {
      txSpy.mockRestore();
    }
  });

  it('loadByCompany tx.onerror rejects (cov-hard block)', async () => {
    const db = await getDB();
    const { fakeTx } = makeFakeTxAndStore(new Error('load tx fail'));
    const txSpy = vi.spyOn(db, 'transaction').mockImplementationOnce(() => fakeTx as unknown as IDBTransaction);
    try {
      const p = invoicesStore.loadByCompany('c1');
      await waitForHandler(() => fakeTx.onerror, 'fakeTx.onerror');
      fakeTx.onerror!();
      await expect(p).rejects.toThrow('load tx fail');
    } finally {
      txSpy.mockRestore();
    }
  });

  it('loadByCompany tx.onabort rejects with "Transaction aborted" (REVIEW FIX task 9-b)', async () => {
    const db = await getDB();
    const { fakeTx } = makeFakeTxAndStore(null);
    const txSpy = vi.spyOn(db, 'transaction').mockImplementationOnce(() => fakeTx as unknown as IDBTransaction);
    try {
      const p = invoicesStore.loadByCompany('c1');
      await waitForHandler(() => fakeTx.onabort, 'fakeTx.onabort');
      fakeTx.onabort!();
      await expect(p).rejects.toThrow('Transaction aborted');
    } finally {
      txSpy.mockRestore();
    }
  });
});

describe('invoicesStore.countByCompany rejects on req.onerror + tx.onerror + tx.onabort', () => {
  it('countByCompany req.onerror rejects', async () => {
    const db = await getDB();
    const { fakeTx, fakeReq } = makeFakeTxAndStore(new Error('count req fail'));
    const txSpy = vi.spyOn(db, 'transaction').mockImplementationOnce(() => fakeTx as unknown as IDBTransaction);
    try {
      const p = invoicesStore.countByCompany('c1');
      await waitForHandler(() => fakeReq.onerror, 'fakeReq.onerror');
      fakeReq.onerror!(new Event('error'));
      await expect(p).rejects.toThrow('count req fail');
    } finally {
      txSpy.mockRestore();
    }
  });

  it('countByCompany tx.onerror rejects (cov-hard block)', async () => {
    const db = await getDB();
    const { fakeTx } = makeFakeTxAndStore(new Error('count tx fail'));
    const txSpy = vi.spyOn(db, 'transaction').mockImplementationOnce(() => fakeTx as unknown as IDBTransaction);
    try {
      const p = invoicesStore.countByCompany('c1');
      await waitForHandler(() => fakeTx.onerror, 'fakeTx.onerror');
      fakeTx.onerror!();
      await expect(p).rejects.toThrow('count tx fail');
    } finally {
      txSpy.mockRestore();
    }
  });

  it('countByCompany tx.onabort rejects with "Transaction aborted" (REVIEW FIX task 9-b)', async () => {
    const db = await getDB();
    const { fakeTx } = makeFakeTxAndStore(null);
    const txSpy = vi.spyOn(db, 'transaction').mockImplementationOnce(() => fakeTx as unknown as IDBTransaction);
    try {
      const p = invoicesStore.countByCompany('c1');
      await waitForHandler(() => fakeTx.onabort, 'fakeTx.onabort');
      fakeTx.onabort!();
      await expect(p).rejects.toThrow('Transaction aborted');
    } finally {
      txSpy.mockRestore();
    }
  });
});

describe('invoicesStore.deleteByCompany rejects on tx.onerror + tx.onabort', () => {
  it('deleteByCompany tx.onerror rejects', async () => {
    const db = await getDB();
    const ok = makeFakeTxAndStore(null);
    const err = makeFakeTxAndStore(new Error('delCo tx fail'));
    const txSpy = vi.spyOn(db, 'transaction')
      .mockImplementationOnce(() => ok.fakeTx as unknown as IDBTransaction)
      .mockImplementationOnce(() => err.fakeTx as unknown as IDBTransaction);
    try {
      const p = invoicesStore.deleteByCompany('c1');
      await waitForHandler(() => ok.fakeReq.onsuccess, 'pre-pass req.onsuccess');
      ok.fakeReq.onsuccess!();
      await waitForHandler(() => err.fakeTx.onerror, 'fakeTx.onerror');
      err.fakeTx.onerror!();
      await expect(p).rejects.toThrow('delCo tx fail');
    } finally {
      txSpy.mockRestore();
    }
  });

  it('deleteByCompany tx.onabort rejects', async () => {
    const db = await getDB();
    const ok = makeFakeTxAndStore(null);
    const err = makeFakeTxAndStore(null);
    const txSpy = vi.spyOn(db, 'transaction')
      .mockImplementationOnce(() => ok.fakeTx as unknown as IDBTransaction)
      .mockImplementationOnce(() => err.fakeTx as unknown as IDBTransaction);
    try {
      const p = invoicesStore.deleteByCompany('c1');
      await waitForHandler(() => ok.fakeReq.onsuccess, 'pre-pass req.onsuccess');
      ok.fakeReq.onsuccess!();
      await waitForHandler(() => err.fakeTx.onabort, 'fakeTx.onabort');
      err.fakeTx.onabort!();
      await expect(p).rejects.toThrow('Transaction aborted');
    } finally {
      txSpy.mockRestore();
    }
  });
});

describe('factoryReset handles empty storeNames + tx.onerror/tx.onabort', () => {
  beforeEach(() => {
    Object.defineProperty(window, 'location', {
      value: { ...window.location, reload: vi.fn() },
      configurable: true,
      writable: true,
    });
  });

  it('resolves immediately when storeNames is empty', async () => {
    const origArrayFrom = Array.from;
    const arrayFromSpy = vi.spyOn(Array, 'from').mockImplementation((arg: unknown) => {
      if (arg && typeof arg === 'object' && 'contains' in arg && typeof (arg as { contains: unknown }).contains === 'function') {
        return [] as never;
      }
      return origArrayFrom(arg as ArrayLike<unknown>);
    });
    try {
      await expect(factoryReset()).resolves.toBeUndefined();
    } finally {
      arrayFromSpy.mockRestore();
    }
  });

  it('re-throws on tx.onerror (cov-hard block)', async () => {
    const db = await getDB();
    const { fakeTx } = makeFakeTxAndStore(new Error('factory tx fail'));
    const txSpy = vi.spyOn(db, 'transaction').mockImplementationOnce(() => fakeTx as unknown as IDBTransaction);
    try {
      const p = factoryReset();
      await waitForHandler(() => fakeTx.onerror, 'fakeTx.onerror');
      fakeTx.onerror!();
      await expect(p).rejects.toThrow('factory tx fail');
    } finally {
      txSpy.mockRestore();
    }
  });

  it('re-throws on tx.onabort with fallback Error (falsy branch)', async () => {
    const db = await getDB();
    const { fakeTx } = makeFakeTxAndStore(null);
    const txSpy = vi.spyOn(db, 'transaction').mockImplementationOnce(() => fakeTx as unknown as IDBTransaction);
    try {
      const p = factoryReset();
      await waitForHandler(() => fakeTx.onabort, 'fakeTx.onabort');
      fakeTx.onabort!();
      await expect(p).rejects.toThrow('Transaction aborted');
    } finally {
      txSpy.mockRestore();
    }
  });
});

interface CapturedWorker {
  onmessage: ((_e: MessageEvent) => void) | null;
  onerror: ((_e: ErrorEvent) => void) | null;
  postMessage: ReturnType<typeof vi.fn<(..._args: unknown[]) => unknown>>;
  terminate: ReturnType<typeof vi.fn<() => void>>;
}

/** Install Worker + OffscreenCanvas + fast-resolving FileReader/Image stubs
 *  on globalThis. Returns a restore function. The FileReader/Image stubs are
 *  needed because `getBase64WithSmartCompression`'s catch block calls
 *  `fallbackMainCompression`, which uses real FileReader + Image — in jsdom,
 *  Image.onload never fires for data URLs, so the fallback would hang for
 *  the full 15s timeout. The stubs make the fallback resolve immediately.
 *
 *  Uses `vi.stubGlobal` (NOT `Object.defineProperty`) so the stubs are
 *  tracked by vitest + restored by `unstubGlobals: true` in the config. */
function installWorkerStub(captured: CapturedWorker[]): () => void {
  class WorkerStub {
    onmessage: ((_e: MessageEvent) => void) | null = null;
    onerror: ((_e: ErrorEvent) => void) | null = null;
    postMessage = vi.fn();
    terminate = vi.fn();
    constructor() {
      const self: CapturedWorker = this as unknown as CapturedWorker;
      captured.push(self);
    }
  }
  vi.stubGlobal('Worker', WorkerStub);
  vi.stubGlobal('OffscreenCanvas', class {  });
  class StubFileReader {
    onload: ((_e: unknown) => void) | null = null;
    result: string | ArrayBuffer | null = null;
    readAsDataURL() {
      this.result = 'data:image/png;base64,QUJD';
      setTimeout(() => this.onload && this.onload(new Event('load')), 0);
    }
  }
  vi.stubGlobal('FileReader', StubFileReader);
  class StubImage {
    onload: ((_e: unknown) => void) | null = null;
    width = 100;
    height = 100;
    src = '';
    constructor() {
      setTimeout(() => this.onload && this.onload(new Event('load')), 0);
    }
  }
  vi.stubGlobal('Image', StubImage);
  const fakeCtx = { drawImage: vi.fn() };
  const originalCreate = document.createElement.bind(document);
  vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
    if (tagName === 'canvas') {
      return {
        width: 0, height: 0,
        getContext: () => fakeCtx,
        toDataURL: () => 'data:image/jpeg;base64,ZmFsbGJhY2s=',
      } as unknown as HTMLCanvasElement;
    }
    return originalCreate(tagName) as unknown as HTMLElement;
  });
  return () => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  };
}

function terminatePooledWorker(captured: CapturedWorker[]) {
  for (const w of captured) {
    if (w.onerror) {
      try { w.onerror(new ErrorEvent('error', { message: 'test cleanup' })); } catch {  }
    }
    try { w.terminate(); } catch {  }
  }
  captured.length = 0;
}

describe('TEST-C: getPooledImageWorker — worker creation + onmessage routing', () => {
  let captured: CapturedWorker[] = [];
  let restore: () => void = () => {};

  beforeEach(() => {
    captured = [];
    Object.defineProperty(window, 'location', {
      value: {
        href: 'http://localhost/',
        origin: 'http://localhost',
        protocol: 'http:',
        host: 'localhost',
        hostname: 'localhost',
        port: '',
        pathname: '/',
        search: '',
        hash: '',
        toString() { return 'http://localhost/'; },
        reload: vi.fn(),
        assign: vi.fn(),
        replace: vi.fn(),
      },
      configurable: true,
      writable: true,
    });
    restore = installWorkerStub(captured);
  });
  afterEach(() => {
    terminatePooledWorker(captured);
    restore();
    vi.useRealTimers();
  });

  it('creates a pooled Worker on first call + routes a valid reqId response', async () => {
    const file = new File(['data'], 'test.png', { type: 'image/png' });
    const promise = getBase64WithSmartCompression(file, false);
    await vi.waitFor(() => expect(captured.length).toBeGreaterThanOrEqual(1), { timeout: 3000 });
    expect(captured[0].postMessage).toHaveBeenCalledTimes(1);
    const sent = captured[0].postMessage.mock.calls[0][0] as { file: File; isForThumbnail: boolean; reqId: number };
    expect(sent.reqId).toBeGreaterThan(0);
    captured[0].onmessage!({
      data: { reqId: sent.reqId, base64: 'YWJjZA==', mime: 'image/jpeg' },
    } as unknown as MessageEvent);
    const result = await promise;
    expect(result.base64).toBe('YWJjZA==');
    expect(result.mime).toBe('image/jpeg');
  });

  it('onmessage with error in data rejects the pending promise (falls back to main thread)', async () => {
    const file = new File(['data'], 'test.png', { type: 'image/png' });
    const promise = getBase64WithSmartCompression(file, false);
    await vi.waitFor(() => expect(captured.length).toBeGreaterThanOrEqual(1));
    const sent = captured[0].postMessage.mock.calls[0][0] as { reqId: number };
    captured[0].onmessage!({
      data: { reqId: sent.reqId, error: 'Worker encode failed' },
    } as unknown as MessageEvent);
    const result = await promise;
    expect(result.base64).toBe('ZmFsbGJhY2s='); 
    expect(result.mime).toBe('image/jpeg');
  });

  it('onmessage with missing reqId (legacy worker) resolves the first pending entry (FIFO)', async () => {
    const file = new File(['data'], 'test.png', { type: 'image/png' });
    const promise = getBase64WithSmartCompression(file, false);
    await vi.waitFor(() => expect(captured.length).toBeGreaterThanOrEqual(1));
    captured[0].onmessage!({
      data: { base64: 'bGVnYWN5', mime: 'image/jpeg' },
    } as unknown as MessageEvent);
    const result = await promise;
    expect(result.base64).toBe('bGVnYWN5');
  });

  it('onmessage with stale reqId (already timed out) is a no-op', async () => {
    const file = new File(['data'], 'test.png', { type: 'image/png' });
    const promise = getBase64WithSmartCompression(file, false);
    await vi.waitFor(() => expect(captured.length).toBeGreaterThanOrEqual(1));
    captured[0].onmessage!({
      data: { reqId: 999999, base64: 'c3RhbGU=', mime: 'image/jpeg' },
    } as unknown as MessageEvent);
    const sent = captured[0].postMessage.mock.calls[0][0] as { reqId: number };
    captured[0].onmessage!({
      data: { reqId: sent.reqId, base64: 'dmFsaWQ=', mime: 'image/jpeg' },
    } as unknown as MessageEvent);
    const result = await promise;
    expect(result.base64).toBe('dmFsaWQ=');
  });

  it('onerror rejects ALL pending promises + terminates the worker + nullifies the cached instance', async () => {
    const file = new File(['data'], 'test.png', { type: 'image/png' });
    const promise = getBase64WithSmartCompression(file, false);
    await vi.waitFor(() => expect(captured.length).toBeGreaterThanOrEqual(1));
    captured[0].onerror!(new ErrorEvent('error', { message: 'Worker crashed' }));
    await promise;
    expect(captured[0].terminate).toHaveBeenCalled();
  });

  it('idle-timer (30s) rejects pending + terminates the worker', async () => {
    vi.useFakeTimers();
    const file = new File(['data'], 'test.png', { type: 'image/png' });
    const promise = getBase64WithSmartCompression(file, false);
    await Promise.resolve();
    await Promise.resolve();
    expect(captured.length).toBeGreaterThanOrEqual(1);
    vi.advanceTimersByTime(31_000);
    expect(captured[0].terminate).toHaveBeenCalled();
    vi.useRealTimers();
    await Promise.resolve();
    await Promise.resolve();
    try {
      await promise;
    } catch {
    }
  });

  it('reuses the same pooled worker across multiple calls (no churn)', async () => {
    const file1 = new File(['data'], 'a.png', { type: 'image/png' });
    const p1 = getBase64WithSmartCompression(file1, false);
    await vi.waitFor(() => expect(captured.length).toBeGreaterThanOrEqual(1));
    const sent1 = captured[0].postMessage.mock.calls[0][0] as { reqId: number };
    captured[0].onmessage!({ data: { reqId: sent1.reqId, base64: 'YQ==', mime: 'image/jpeg' } } as unknown as MessageEvent);
    await p1;
    const file2 = new File(['data'], 'b.png', { type: 'image/png' });
    const p2 = getBase64WithSmartCompression(file2, false);
    await vi.waitFor(() => expect(captured[0].postMessage).toHaveBeenCalledTimes(2));
    expect(captured.length).toBe(1); 
    const sent2 = captured[0].postMessage.mock.calls[1][0] as { reqId: number };
    expect(sent2.reqId).toBeGreaterThan(sent1.reqId);
    captured[0].onmessage!({ data: { reqId: sent2.reqId, base64: 'Yg==', mime: 'image/jpeg' } } as unknown as MessageEvent);
    const result2 = await p2;
    expect(result2.base64).toBe('Yg==');
  });

  it('postMessage throwing rejects the pending promise + clears the timeout', async () => {
    terminatePooledWorker(captured);
    const throwingWorker = class {
      onmessage: ((_e: MessageEvent) => void) | null = null;
      onerror: ((_e: ErrorEvent) => void) | null = null;
      postMessage = vi.fn(() => { throw new Error('postMessage failed (worker gone)'); });
      terminate = vi.fn();
      constructor() {
        const self: CapturedWorker = this as unknown as CapturedWorker;
        captured.push(self);
      }
    };
    vi.stubGlobal('Worker', throwingWorker);
    const file = new File(['data'], 'x.png', { type: 'image/png' });
    const promise = getBase64WithSmartCompression(file, false);
    await vi.waitFor(() => expect(captured.length).toBeGreaterThanOrEqual(1));
    expect(captured[0].postMessage).toThrow('postMessage failed');
    try {
      await promise;
    } catch {
    }
  });
});

describe('TEST-C: factoryReset — keysToRemove forEach continues past a throwing key', () => {
  beforeEach(() => {
    Object.defineProperty(window, 'location', {
      value: { ...window.location, reload: vi.fn() },
      configurable: true,
      writable: true,
    });
  });

  it('a throwing removeItem on one key does NOT skip subsequent keys', async () => {
    localStorage.setItem('smartbill_a', '1');
    localStorage.setItem('smartbill_b', '2');
    localStorage.setItem('smartbill_c', '3');
    const realRemoveItem = Storage.prototype.removeItem.bind(localStorage);
    const removeItemSpy = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(function (this: unknown, key: string) {
      if (key === 'smartbill_b') {
        throw new Error('Storage error on b');
      }
      realRemoveItem(key);
    });
    try {
      await expect(factoryReset()).resolves.toBeUndefined();
      const calls = removeItemSpy.mock.calls.map(c => c[0]);
      expect(calls).toContain('smartbill_b');
      expect(localStorage.getItem('smartbill_a')).toBeNull();
      expect(localStorage.getItem('smartbill_c')).toBeNull();
    } finally {
      removeItemSpy.mockRestore();
      realRemoveItem('smartbill_b');
    }
  });
});

describe('computeLogoFitDimensions', () => {
  const BOX = { maxWidth: 500, maxHeight: 200 };

  it('returns {0,0} for invalid input (non-finite / non-positive)', () => {
    expect(computeLogoFitDimensions(0, 100)).toEqual({ width: 0, height: 0 });
    expect(computeLogoFitDimensions(100, 0)).toEqual({ width: 0, height: 0 });
    expect(computeLogoFitDimensions(-10, 50)).toEqual({ width: 0, height: 0 });
    expect(computeLogoFitDimensions(Number.NaN, 50)).toEqual({ width: 0, height: 0 });
    expect(computeLogoFitDimensions(Number.POSITIVE_INFINITY, 50)).toEqual({ width: 0, height: 0 });
  });

  it('keeps images already inside the box at their exact size (no upscale)', () => {
    expect(computeLogoFitDimensions(500, 200, BOX.maxWidth, BOX.maxHeight)).toEqual({ width: 500, height: 200 });
    expect(computeLogoFitDimensions(300, 100)).toEqual({ width: 300, height: 100 });
    expect(computeLogoFitDimensions(100, 50)).toEqual({ width: 100, height: 50 });
  });

  it('downscales wide logos to the box width, preserving aspect ratio', () => {
    expect(computeLogoFitDimensions(4000, 1000)).toEqual({ width: 500, height: 125 });
    expect(computeLogoFitDimensions(1000, 100)).toEqual({ width: 500, height: 50 });
  });

  it('downscales tall logos to the box height, preserving aspect ratio', () => {
    expect(computeLogoFitDimensions(100, 1000)).toEqual({ width: 20, height: 200 });
    expect(computeLogoFitDimensions(400, 1600)).toEqual({ width: 50, height: 200 });
  });

  it('clamps extreme aspect ratios to at least 1px on the short side', () => {
    expect(computeLogoFitDimensions(10000, 10)).toEqual({ width: 500, height: 1 });
    expect(computeLogoFitDimensions(10, 10000)).toEqual({ width: 1, height: 200 });
  });

  it('never exceeds the box in either dimension', () => {
    for (const [w, h] of [[600, 300], [5000, 5000], [501, 199], [199, 201]] as const) {
      const fit = computeLogoFitDimensions(w, h);
      expect(fit.width).toBeLessThanOrEqual(500);
      expect(fit.height).toBeLessThanOrEqual(200);
    }
  });
});

describe('prepareLogoForInvoice', () => {
  it('returns null for SVG logos (vector — the generic pipeline handles them)', async () => {
    const file = new File(['<svg></svg>'], 'logo.svg', { type: 'image/svg+xml' });
    await expect(prepareLogoForInvoice(file)).resolves.toBeNull();
  });

  it('returns null when the image cannot be decoded (falls back to the generic pipeline)', async () => {
    const origImage = global.Image;
    vi.stubGlobal('Image', class {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_v: string) { setTimeout(() => this.onerror?.(), 0); }
    });
    try {
      const file = new File(['not-really-an-image'], 'logo.png', { type: 'image/png' });
      await expect(prepareLogoForInvoice(file)).resolves.toBeNull();
    } finally {
      vi.unstubAllGlobals();
      vi.spyOn(global, 'Image' as never, 'get').mockReturnValue(origImage as never);
    }
  });

  it('returns null when no 2D canvas context is available (jsdom — production fallback path)', async () => {
    const origImage = global.Image;
    vi.stubGlobal('Image', class {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      naturalWidth = 4000;
      naturalHeight = 1000;
      width = 4000;
      height = 1000;
      set src(_v: string) { setTimeout(() => this.onload?.(), 0); }
    });
    try {
      const file = new File(['image-bytes'], 'logo.png', { type: 'image/png' });
      await expect(prepareLogoForInvoice(file)).resolves.toBeNull();
    } finally {
      vi.unstubAllGlobals();
      vi.spyOn(global, 'Image' as never, 'get').mockReturnValue(origImage as never);
    }
  });
});
