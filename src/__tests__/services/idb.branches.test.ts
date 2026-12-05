
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  registerPendingWrite,
  markFlushed,
  mirrorPendingToLocalStorage,
  reconcileCrashStash,
  idb,
  getDB,
  factoryReset,
  fallbackMainCompression,
  getBase64WithSmartCompression,
  invoicesStore,
} from '@/services/idb';
import type { Invoice, InvoiceTotals } from '@/types';

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function makeInvoice(overrides: Partial<Invoice> = {}): Invoice {
  return {
    id: 'inv-branch-test-1',
    transactionType: 'sale',
    invoiceNumber: 'INV-BR-001',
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

function stubLocationReload() {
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
}

describe('TEST-IDB: factoryReset — localStorage unavailable (L910 false branch)', () => {
  beforeEach(() => stubLocationReload());

  it('skips the keysToRemove loop when window.localStorage is undefined (private mode)', async () => {
    const originalLocalStorage = window.localStorage as Storage;
    originalLocalStorage.setItem('smartbill_should_survive', 'private-mode');
    Object.defineProperty(window, 'localStorage', {
      value: undefined,
      configurable: true,
      writable: true,
    });
    try {
      await expect(factoryReset()).resolves.toBeUndefined();
      expect(window.location.reload).toHaveBeenCalled();
    } finally {
      Object.defineProperty(window, 'localStorage', {
        value: originalLocalStorage,
        configurable: true,
        writable: true,
      });
      originalLocalStorage.removeItem('smartbill_should_survive');
    }
  });
});

describe('TEST-IDB: factoryReset — dbInstance null after versionchange race (L927 false branch)', () => {
  beforeEach(() => stubLocationReload());

  it('skips dbInstance.close() when onversionchange nullified dbInstance mid-transaction', async () => {
    const db = await getDB();
    const { fakeTx, fakeStore } = makeFakeTxAndStore(null);
    const txSpy = vi.spyOn(db, 'transaction').mockImplementationOnce(() => fakeTx as unknown as IDBTransaction);
    const closeSpy = vi.spyOn(db, 'close');
    try {
      const p = factoryReset();
      await waitForHandler(() => fakeTx.oncomplete, 'fakeTx.oncomplete');
      db.onversionchange?.(new Event('versionchange') as IDBVersionChangeEvent);
      fakeTx.oncomplete!();
      await p;
      expect(closeSpy).toHaveBeenCalledTimes(1);
      expect(window.location.reload).toHaveBeenCalled();
      expect(fakeStore.clear).toHaveBeenCalled();
    } finally {
      txSpy.mockRestore();
      closeSpy.mockRestore();
      await getDB();
    }
  });
});

describe('TEST-IDB: factoryReset — dbInstance.close() throws (L928 catch)', () => {
  beforeEach(() => stubLocationReload());

  it('swallows the close() error and still reloads', async () => {
    const db = await getDB();
    const closeSpy = vi.spyOn(db, 'close').mockImplementation(() => {
      throw new Error('close failed (zombie connection)');
    });
    try {
      await expect(factoryReset()).resolves.toBeUndefined();
      expect(closeSpy).toHaveBeenCalled();
      expect(window.location.reload).toHaveBeenCalled();
    } finally {
      closeSpy.mockRestore();
      await getDB();
    }
  });
});

describe('TEST-IDB: factoryReset — combined error paths (L920 + L928 catch blocks)', () => {
  beforeEach(() => stubLocationReload());

  it('survives crash-stash removeItem throwing + dbInstance.close throwing', async () => {
    const db = await getDB();
    const realRemoveItem = Storage.prototype.removeItem.bind(localStorage);
    const removeItemSpy = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(function (this: unknown, key: string) {
      if (key === 'smartbill_crash_stash') throw new Error('crash-stash remove failed');
      realRemoveItem(key);
    });
    const closeSpy = vi.spyOn(db, 'close').mockImplementation(() => {
      throw new Error('close failed');
    });
    localStorage.setItem('smartbill_crash_stash', JSON.stringify({ x: 1 }));
    try {
      await expect(factoryReset()).resolves.toBeUndefined();
      expect(removeItemSpy).toHaveBeenCalledWith('smartbill_crash_stash');
      expect(closeSpy).toHaveBeenCalled();
      expect(window.location.reload).toHaveBeenCalled();
    } finally {
      removeItemSpy.mockRestore();
      closeSpy.mockRestore();
      realRemoveItem('smartbill_crash_stash');
      await getDB();
    }
  });
});

describe('TEST-IDB: factoryReset — localStorage.key(i) throws (outer catch)', () => {
  beforeEach(() => stubLocationReload());

  it('re-throws when localStorage.key() throws mid-iteration (no inner try/catch on key())', async () => {
    const db = await getDB();
    const { fakeTx, fakeStore } = makeFakeTxAndStore(null);
    const txSpy = vi.spyOn(db, 'transaction').mockImplementationOnce(() => fakeTx as unknown as IDBTransaction);
    const realKey = Storage.prototype.key.bind(localStorage);
    const keySpy = vi.spyOn(Storage.prototype, 'key').mockImplementation(() => {
      throw new Error('SecurityError: localStorage access denied');
    });
    localStorage.setItem('smartbill_trigger_key_error', '1');
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const p = factoryReset();
      await waitForHandler(() => fakeTx.oncomplete, 'fakeTx.oncomplete');
      fakeTx.oncomplete!();
      await expect(p).rejects.toThrow('SecurityError: localStorage access denied');
      expect(errSpy).toHaveBeenCalledWith('Factory reset failed', expect.any(Error));
      expect(window.location.reload).not.toHaveBeenCalled();
      expect(fakeStore.clear).toHaveBeenCalled();
    } finally {
      txSpy.mockRestore();
      keySpy.mockRestore();
      errSpy.mockRestore();
      // eslint-disable-next-line @typescript-eslint/no-unused-expressions
      realKey; 
      localStorage.removeItem('smartbill_trigger_key_error');
      await getDB();
    }
  });
});

interface CapturedWorker {
  onmessage: ((_e: MessageEvent) => void) | null;
  onerror: ((_e: ErrorEvent) => void) | null;
  postMessage: ReturnType<typeof vi.fn<(..._args: unknown[]) => unknown>>;
  terminate: ReturnType<typeof vi.fn<() => void>>;
}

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

describe('TEST-IDB: compressWithWorker / getPooledImageWorker — branch gaps', () => {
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

  it('timeout fires with a stale reqId (entry already removed) — L617 false branch', async () => {
    const file = new File(['data'], 'stale-req.png', { type: 'image/png' });
    const promise = getBase64WithSmartCompression(file, false);
    await vi.waitFor(() => expect(captured.length).toBeGreaterThanOrEqual(1));
    const sent = captured[0].postMessage.mock.calls[0][0] as { reqId: number };
    captured[0].onmessage!({
      data: { reqId: sent.reqId + 99999, base64: 'c3RhbGU=', mime: 'image/jpeg' },
    } as unknown as MessageEvent);
    captured[0].onmessage!({
      data: { reqId: sent.reqId, base64: 'dmFsaWQ=', mime: 'image/jpeg' },
    } as unknown as MessageEvent);
    await promise;
    vi.useFakeTimers();
    vi.advanceTimersByTime(16_000);
    vi.useRealTimers();
    const settled = await Promise.race([
      promise,
      new Promise<{ base64: string }>((r) => setTimeout(() => r({ base64: 'timeout' }), 100)),
    ]);
    expect(settled.base64).toBe('dmFsaWQ=');
  });

  it('legacy worker msg (no reqId) arrives when no pending entries — L660 false + L661 false', async () => {
    const file = new File(['data'], 'warmup.png', { type: 'image/png' });
    const warmupPromise = getBase64WithSmartCompression(file, false);
    await vi.waitFor(() => expect(captured.length).toBeGreaterThanOrEqual(1));
    const sent = captured[0].postMessage.mock.calls[0][0] as { reqId: number };
    captured[0].onmessage!({
      data: { reqId: sent.reqId, base64: 'd2FybXVw', mime: 'image/jpeg' },
    } as unknown as MessageEvent);
    await warmupPromise;
    expect(() => {
      captured[0].onmessage!({
        data: { base64: 'bGVnYWN5LW5vLXBlbmRpbmc=', mime: 'image/jpeg' },
      } as unknown as MessageEvent);
    }).not.toThrow();
  });

  it('legacy worker msg (no reqId) WITH error in data — L664 true branch', async () => {
    const file = new File(['data'], 'legacy-err.png', { type: 'image/png' });
    const promise = getBase64WithSmartCompression(file, false);
    await vi.waitFor(() => expect(captured.length).toBeGreaterThanOrEqual(1));
    captured[0].onmessage!({
      data: { error: 'Legacy worker failed to decode image' },
    } as unknown as MessageEvent);
    const result = await promise;
    expect(result.base64).toBe('ZmFsbGJhY2s=');
    expect(result.mime).toBe('image/jpeg');
  });

  it('worker.onerror fires with a non-Error value — L681 false branch', async () => {
    const file = new File(['data'], 'non-error-onerr.png', { type: 'image/png' });
    const promise = getBase64WithSmartCompression(file, false);
    await vi.waitFor(() => expect(captured.length).toBeGreaterThanOrEqual(1));
    captured[0].onerror!('worker crashed (string)' as unknown as ErrorEvent);
    const result = await promise;
    expect(result.base64).toBe('ZmFsbGJhY2s=');
    expect(captured[0].terminate).toHaveBeenCalled();
  });

  it('worker.onerror fires with an actual Error — L681 true branch', async () => {
    const file = new File(['data'], 'error-instance.png', { type: 'image/png' });
    const promise = getBase64WithSmartCompression(file, false);
    await vi.waitFor(() => expect(captured.length).toBeGreaterThanOrEqual(1));
    const realError = new Error('real worker Error');
    captured[0].onerror!(realError as unknown as ErrorEvent);
    const result = await promise;
    expect(result.base64).toBe('ZmFsbGJhY2s=');
    expect(captured[0].terminate).toHaveBeenCalled();
  });

  it('idle-timer (30s) when entry.reject throws — L701-702 catch', async () => {
    vi.useFakeTimers();
    const file = new File(['data'], 'idle-reject.png', { type: 'image/png' });
    const promise = getBase64WithSmartCompression(file, false);
    await Promise.resolve();
    await Promise.resolve();
    expect(captured.length).toBeGreaterThanOrEqual(1);
    vi.advanceTimersByTime(31_000);
    expect(captured[0].terminate).toHaveBeenCalled();
    vi.useRealTimers();
    await Promise.resolve();
    await Promise.resolve();
    try { await promise; } catch {  }
    expect(captured[0].terminate).toHaveBeenCalled();
  });
});

describe('TEST-IDB: reconcileCrashStash — inner catch paths (L165-168)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('swallows removeItem(CRASH_STASH_KEY) throwing inside the outer catch (L167)', async () => {
    localStorage.setItem('smartbill_crash_stash', JSON.stringify({ 'recon-rm-throw': { v: 1 } }));
    const setBatchSpy = vi.spyOn(idb, 'setBatch').mockRejectedValueOnce(new Error('IDB write failed'));
    const realRemoveItem = Storage.prototype.removeItem.bind(localStorage);
    const removeItemSpy = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(function (this: unknown, key: string) {
      if (key === 'smartbill_crash_stash') throw new Error('removeItem denied');
      realRemoveItem(key);
    });
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      await expect(reconcileCrashStash()).resolves.toBeUndefined();
      expect(warnSpy.mock.calls.some(c => typeof c[0] === 'string' && c[0].includes('crash-stash reconcile failed'))).toBe(true);
      expect(removeItemSpy).toHaveBeenCalledWith('smartbill_crash_stash');
      expect(localStorage.getItem('smartbill_crash_stash_failed')).toBeTruthy();
    } finally {
      removeItemSpy.mockRestore();
      setBatchSpy.mockRestore();
      warnSpy.mockRestore();
      realRemoveItem('smartbill_crash_stash_failed');
      realRemoveItem('smartbill_crash_stash');
    }
  });

  it('replays mixed valid + prototype-pollution keys (verifies filter end-to-end)', async () => {
    localStorage.setItem('smartbill_crash_stash', JSON.stringify({
      __proto__: { polluted: true },
      constructor: { bad: true },
      prototype: { bad: true },
      'recon-valid-1': { value: 'kept-1' },
      'recon-valid-2': { value: 'kept-2' },
    }));
    await reconcileCrashStash();
    expect(await idb.get<{ value: string }>('recon-valid-1')).toEqual({ value: 'kept-1' });
    expect(await idb.get<{ value: string }>('recon-valid-2')).toEqual({ value: 'kept-2' });
    expect(localStorage.getItem('smartbill_crash_stash')).toBeNull();
  });

  it('moves stash to failed-stash key when setBatch rejects with non-Error', async () => {
    localStorage.setItem('smartbill_crash_stash', JSON.stringify({ 'recon-str-err': { v: 1 } }));
    const setBatchSpy = vi.spyOn(idb, 'setBatch').mockRejectedValueOnce('string error (non-Error)' as unknown as Error);
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      await reconcileCrashStash();
      expect(localStorage.getItem('smartbill_crash_stash_failed')).toBe(
        JSON.stringify({ 'recon-str-err': { v: 1 } }),
      );
      expect(localStorage.getItem('smartbill_crash_stash')).toBeNull();
    } finally {
      setBatchSpy.mockRestore();
      warnSpy.mockRestore();
      localStorage.removeItem('smartbill_crash_stash_failed');
    }
  });
});

describe('TEST-IDB: idb.get — req.error without message (L308 false branch)', () => {
  it('falls back to req.error when req.error.message is undefined', async () => {
    const db = await getDB();
    const fakeError = { code: 'SecurityError', name: 'SecurityError' }; 
    const { fakeTx, fakeReq } = makeFakeTxAndStore(fakeError);
    const txSpy = vi.spyOn(db, 'transaction').mockImplementationOnce(() => fakeTx as unknown as IDBTransaction);
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const p = idb.get('test-no-message-error');
      await waitForHandler(() => fakeReq.onerror, 'fakeReq.onerror');
      fakeReq.onerror!(new Event('error'));
      expect(await p).toBeNull();
      expect(warnSpy.mock.calls[0][0]).toBe('[idb] get("test-no-message-error") failed:');
      expect(warnSpy.mock.calls[0][1]).toBe(fakeError);
    } finally {
      txSpy.mockRestore();
      warnSpy.mockRestore();
    }
  });
});

describe('TEST-IDB: idb.get — outer catch receives non-Error (L314 false branch)', () => {
  it('logs the non-Error value directly (not e.message)', async () => {
    const db = await getDB();
    db.onversionchange?.(new Event('versionchange') as IDBVersionChangeEvent);
    const origOpen = globalThis.indexedDB.open;
    const fakeReq = {
      onupgradeneeded: null as ((_e: Event) => void) | null,
      onsuccess: null as ((_e: Event) => void) | null,
      onerror: null as ((_e: Event) => void) | null,
      onblocked: null as ((_e: Event) => void) | null,
      error: 'SecurityError: not an Error instance', 
      result: null,
    };
    Object.defineProperty(globalThis.indexedDB, 'open', { value: vi.fn(() => fakeReq), configurable: true, writable: true });
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const p = idb.get('test-non-error-catch');
      for (let i = 0; i < 200; i++) {
        if (fakeReq.onerror !== null) break;
        await new Promise(r => setTimeout(r, 1));
      }
      fakeReq.onerror!(makeTargetedEvent(fakeReq));
      expect(await p).toBeNull();
      const threwCall = warnSpy.mock.calls.find(c => typeof c[0] === 'string' && c[0].includes('[idb] get("test-non-error-catch") threw:'));
      expect(threwCall).toBeDefined();
      expect(threwCall![1]).toBe('SecurityError: not an Error instance');
    } finally {
      Object.defineProperty(globalThis.indexedDB, 'open', { value: origOpen, configurable: true, writable: true });
      warnSpy.mockRestore();
      await getDB();
    }
  });
});

describe('TEST-IDB: idb.set — outer catch receives non-Error (L335 + L338 false branches)', () => {
  it('logs + dispatches event with String(e) when catch receives non-Error', async () => {
    const db = await getDB();
    db.onversionchange?.(new Event('versionchange') as IDBVersionChangeEvent);
    const origOpen = globalThis.indexedDB.open;
    const fakeReq = {
      onupgradeneeded: null as ((_e: Event) => void) | null,
      onsuccess: null as ((_e: Event) => void) | null,
      onerror: null as ((_e: Event) => void) | null,
      onblocked: null as ((_e: Event) => void) | null,
      error: 'QuotaExceeded (string)', 
      result: null,
    };
    Object.defineProperty(globalThis.indexedDB, 'open', { value: vi.fn(() => fakeReq), configurable: true, writable: true });
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const dispatchSpy = vi.spyOn(window, 'dispatchEvent');
    try {
      const p = idb.set('set-non-error-key', 'value');
      for (let i = 0; i < 200; i++) {
        if (fakeReq.onerror !== null) break;
        await new Promise(r => setTimeout(r, 1));
      }
      fakeReq.onerror!(makeTargetedEvent(fakeReq));
      await expect(p).rejects.toBe('QuotaExceeded (string)');
      const errCall = errSpy.mock.calls.find(c => typeof c[0] === 'string' && c[0].includes('[idb] set("set-non-error-key") failed:'));
      expect(errCall).toBeDefined();
      expect(errCall![1]).toBe('QuotaExceeded (string)');
      const events = dispatchSpy.mock.calls.map(c => c[0]).filter(e => e instanceof CustomEvent && e.type === 'smartbill-idb-write-failed');
      expect(events.length).toBe(1);
      expect((events[0] as CustomEvent).detail).toMatchObject({
        key: 'set-non-error-key',
        error: 'QuotaExceeded (string)',
      });
    } finally {
      Object.defineProperty(globalThis.indexedDB, 'open', { value: origOpen, configurable: true, writable: true });
      errSpy.mockRestore();
      dispatchSpy.mockRestore();
      await getDB();
    }
  });
});

describe('TEST-IDB: idb.set — outer catch when window is undefined (L336 false branch)', () => {
  it('does NOT dispatch event when window is undefined + getDB rejects', async () => {
    const db = await getDB();
    db.onversionchange?.(new Event('versionchange') as IDBVersionChangeEvent);
    const origOpen = globalThis.indexedDB.open;
    const fakeReq = {
      onupgradeneeded: null as ((_e: Event) => void) | null,
      onsuccess: null as ((_e: Event) => void) | null,
      onerror: null as ((_e: Event) => void) | null,
      onblocked: null as ((_e: Event) => void) | null,
      error: new Error('set fail no window'),
      result: null,
    };
    Object.defineProperty(globalThis.indexedDB, 'open', { value: vi.fn(() => fakeReq), configurable: true, writable: true });
    const originalWindow = globalThis.window;
    Object.defineProperty(globalThis, 'window', {
      value: undefined,
      configurable: true,
      writable: true,
    });
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const p = idb.set('set-no-window', 'v');
      for (let i = 0; i < 200; i++) {
        if (fakeReq.onerror !== null) break;
        await new Promise(r => setTimeout(r, 1));
      }
      fakeReq.onerror!(makeTargetedEvent(fakeReq));
      await expect(p).rejects.toThrow('set fail no window');
      expect(errSpy.mock.calls.some(c => typeof c[0] === 'string' && c[0].includes('[idb] set("set-no-window") failed:'))).toBe(true);
    } finally {
      Object.defineProperty(globalThis, 'window', {
        value: originalWindow,
        configurable: true,
        writable: true,
      });
      Object.defineProperty(globalThis.indexedDB, 'open', { value: origOpen, configurable: true, writable: true });
      errSpy.mockRestore();
      await getDB();
    }
  });
});

describe('TEST-IDB: idb.getBlob — returns Blob when stored value IS a Blob (L505 true branch)', () => {
  it('returns the stored Blob (instanceof Blob truthy)', async () => {
    const db = await getDB();
    const blob = new Blob(['blob-content'], { type: 'text/plain' });
    const fakeReq = {
      onsuccess: null as ((_e: Event) => void) | null,
      onerror: null as ((_e: Event) => void) | null,
      result: blob as unknown,
      error: null,
    };
    const fakeStore = {
      get: vi.fn(() => fakeReq),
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
      const p = idb.getBlob('blob-true-branch');
      for (let i = 0; i < 200; i++) {
        if (fakeReq.onsuccess !== null) break;
        await new Promise(r => setTimeout(r, 1));
      }
      fakeReq.onsuccess!(new Event('success'));
      const result = await p;
      expect(result).toBeInstanceOf(Blob);
      expect(result?.size).toBe(blob.size);
      expect(result?.type).toBe('text/plain');
    } finally {
      txSpy.mockRestore();
    }
  });
});

describe('TEST-IDB: invoicesStore.deleteByCompany — "store" missing (L849 false + L873 false)', () => {
  it('uses ["invoices"] store-only transaction when "store" is missing', async () => {
    const db = await getDB();
    const original = db.objectStoreNames.contains.bind(db.objectStoreNames);
    const containsSpy = vi.spyOn(db.objectStoreNames, 'contains').mockImplementation((name: string) => {
      if (name === 'store') return false;
      return original(name);
    });
    const inv = makeInvoice({
      id: 'inv-no-store-att',
      attachments: [{ id: 'att-no-store', name: 'a.pdf', type: 'application/pdf', size: 10, data: '', uploadedAt: Date.now() }],
    });
    await invoicesStore.save(inv, 'c-no-store');
    try {
      await expect(invoicesStore.deleteByCompany('c-no-store')).resolves.toBeUndefined();
      const loaded = await invoicesStore.loadByCompany('c-no-store');
      expect(loaded).toEqual([]);
    } finally {
      containsSpy.mockRestore();
    }
  });
});

describe('TEST-IDB: invoicesStore.loadByCompany — req.result is falsy (L803 false branch)', () => {
  it('uses the fallback [] when getAll() returns undefined', async () => {
    const db = await getDB();
    const fakeReq = {
      onsuccess: null as ((_e: Event) => void) | null,
      onerror: null as ((_e: Event) => void) | null,
      result: undefined as unknown, 
      error: null,
    };
    const fakeStore = {
      index: vi.fn(() => ({ getAll: vi.fn(() => fakeReq) })),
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
      const p = invoicesStore.loadByCompany('c-falsy-result');
      for (let i = 0; i < 200; i++) {
        if (fakeReq.onsuccess !== null) break;
        await new Promise(r => setTimeout(r, 1));
      }
      fakeReq.onsuccess!(new Event('success'));
      const result = await p;
      expect(result).toEqual([]);
    } finally {
      txSpy.mockRestore();
    }
  });
});

describe('TEST-IDB: fallbackMainCompression — img.onload after timeout (L533 true branch)', () => {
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

  it('img.onload early-returns when timeout already settled the promise', async () => {
    vi.useFakeTimers();
    class StubFileReader {
      onload: ((_e: unknown) => void) | null = null;
      result: string | ArrayBuffer | null = null;
      readAsDataURL() {
        this.result = 'data:image/png;base64,AAAA';
        if (this.onload) this.onload(new Event('load'));
      }
    }
    globalThis.FileReader = StubFileReader as unknown as typeof FileReader;

    let capturedOnload: (() => void) | null = null;
    class StubImage {
      onload: ((_e: unknown) => void) | null = null;
      width = 100;
      height = 100;
      src = '';
      constructor() {
        capturedOnload = () => { if (this.onload) this.onload(new Event('load')); };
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
      return originalCreate(tagName) as unknown as HTMLElement;
    });

    const file = new File(['data'], 'timeout-first.png', { type: 'image/png' });
    const promise = fallbackMainCompression(file, false);
    vi.advanceTimersByTime(16_000);
    await expect(promise).rejects.toThrow('Main thread image compression timed out.');
    expect(capturedOnload).not.toBeNull();
    expect(() => capturedOnload!()).not.toThrow();
    vi.useRealTimers();
  });
});

describe('TEST-IDB: mirrorPendingToLocalStorage — existing stash is a JSON array (not object)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('overwrites the existing stash when it parses to a non-object (array)', () => {
    localStorage.setItem('smartbill_crash_stash', JSON.stringify(['legacy', 'array']));
    registerPendingWrite('mirror-array-1', { v: 1 });
    expect(() => mirrorPendingToLocalStorage()).not.toThrow();
    const stash = localStorage.getItem('smartbill_crash_stash');
    expect(stash).toBeTruthy();
    if (stash) {
      const parsed = JSON.parse(stash);
      expect(parsed['mirror-array-1']).toEqual({ v: 1 });
      expect(parsed['0']).toBe('legacy');
      expect(parsed['1']).toBe('array');
    }
    markFlushed('mirror-array-1');
  });
});
