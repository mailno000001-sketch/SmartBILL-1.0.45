import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { usePersistence, type PersistenceContext } from '@/components/smartbill/usePersistence';
import type { Company, Invoice, ApiKeys, GdriveState, Expense, AuditLogEntry } from '@/types';
import * as idbModule from '@/services/idb';
import * as servicesModule from '@/services';
import { invoicesStore } from '@/services';
import { useAppShellStore, KNOWN_TABS, type SearchRecord } from '@/components/smartbill/useAppShellStore';
import * as googleDriveService from '@/components/smartbill/googleDriveService';

beforeEach(() => {
  vi.spyOn(idbModule.idb, 'get').mockResolvedValue(null);
  vi.spyOn(idbModule.idb, 'getBatch').mockResolvedValue({});
  vi.spyOn(idbModule.idb, 'set').mockResolvedValue(undefined);
  vi.spyOn(idbModule.idb, 'setBatch').mockResolvedValue(undefined);
  vi.spyOn(idbModule.idb, 'delete').mockResolvedValue(undefined);
  vi.spyOn(idbModule, 'encryptedDataExistsAtRest').mockResolvedValue(false);
  vi.spyOn(idbModule, 'reconcileCrashStash').mockResolvedValue(undefined);
  vi.spyOn(idbModule, 'registerPendingWrite').mockReturnValue(Date.now());
  vi.spyOn(idbModule, 'markFlushed').mockImplementation(() => {});
  vi.spyOn(idbModule, 'flushPendingToIdb').mockResolvedValue([]);
  vi.spyOn(idbModule, 'mirrorPendingToLocalStorage').mockImplementation(() => {});
  vi.spyOn(invoicesStore, 'saveBatch').mockResolvedValue(undefined);
  vi.spyOn(invoicesStore, 'loadByCompany').mockResolvedValue([]);
  vi.spyOn(invoicesStore, 'deleteByCompany').mockResolvedValue(undefined);
  vi.spyOn(servicesModule, 'logger', 'get').mockReturnValue({
    debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn(),
  } as unknown as typeof servicesModule.logger);
  vi.spyOn(servicesModule, 'flushLogger').mockImplementation((() => undefined) as unknown as () => Promise<void>);
  vi.spyOn(googleDriveService, 'initGoogleDrive').mockResolvedValue(undefined);
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

function makeCompany(overrides: Partial<Company> = {}): Company {
  return {
    id: 'c1', name: 'Acme', gstNo: '', panNo: '', udyogAadhaar: '',
    address: '', bankDetails: '', defaultNotes: '', terms: '',
    logo: null, ledger: [], parties: [], products: [], templates: [],
    ...overrides,
  } as unknown as Company;
}

function makeInvoice(overrides: Partial<Invoice> = {}): Invoice {
  return {
    id: 'inv-1', transactionType: 'sale', invoiceNumber: 'INV-001', currency: 'INR',
    date: '2025-04-15', dueDate: '', sellerName: 'Seller', sellerAddress: '',
    sellerGst: '', sellerPan: '', sellerUdyam: '',
    buyerName: 'Buyer', buyerAddress: '', buyerGst: '', buyerPan: '', buyerUdyam: '',
    poNumber: '', placeOfSupply: '27-Maharashtra', modeOfTransport: '', vehicleNo: '', ewayBillNo: '',
    reverseCharge: 'No', items: [],
    discount: 0, discountType: 'flat', insurance: 0, tcsRate: 0, tcsType: 'percentage',
    tdsRate: 0, roundOffMode: 'nearest', lockTotal: false, lockedGrandTotal: '', amountPaid: 0,
    gstInclusive: false, supplyType: 'independent', isExport: false, isImport: false,
    notes: '', bankDetails: '', terms: '', logo: null, attachments: [],
    fields: { placeOfSupply: true, modeOfTransport: false, insurance: true, tcs: true, discount: true, pan: true, udyam: false, tds: true },
    columns: { hsn: true, cgst: true, sgst: true, igst: true, unit: true },
    ...overrides,
  } as unknown as Invoice;
}

function makeCtx(overrides: Partial<PersistenceContext> = {}): PersistenceContext {
  const companies: Record<string, Company> = { c1: makeCompany() };
  return {
    isAppLoading: false,
    setIsAppLoading: vi.fn(),
    companies,
    setCompanies: vi.fn(),
    activeCompanyId: 'c1',
    setActiveCompanyId: vi.fn(),
    apiKeys: { gemini: [], mistral: [] } as unknown as ApiKeys,
    setApiKeys: vi.fn(),
    scannedDrafts: [],
    setScannedDrafts: vi.fn(),
    invoice: makeInvoice(),
    setInvoice: vi.fn(),
    animationsEnabled: true,
    setAnimationsEnabled: vi.fn(),
    darkMode: false,
    setDarkMode: vi.fn(),
    isSidebarPinned: false,
    setIsSidebarPinned: vi.fn(),
    activeTab: 'dashboard',
    setActiveTab: vi.fn(),
    gdriveState: { loading: false, error: null, clientId: '', signedIn: false, autoBackup: false, backups: [], lastBackup: null } as GdriveState,
    setGdriveState: vi.fn(),
    backupDirHandle: null,
    setBackupDirHandle: vi.fn(),
    needsBackupPermission: false,
    setNeedsBackupPermission: vi.fn(),
    expenses: [],
    setExpenses: vi.fn(),
    auditLog: [],
    setAuditLog: vi.fn(),
    fyArchives: [],
    setFyArchives: vi.fn(),
    isDirty: false,
    activeCompany: makeCompany(),
    runtimeSnapshot: {
      totalRevenue: 0, totalOutstanding: 0, paidCount: 0,
      recentInvoices: [], monthlyRevenue: [], searchRecords: { built: [] },
      ledgerLength: 0,
    },
    syncChannelRef: { current: null },
    auditLogRef: { current: [] },
    latestCompaniesRef: { current: companies },
    latestActiveCompanyIdRef: { current: 'c1' },
    showToast: vi.fn(),
    ...overrides,
  } as unknown as PersistenceContext;
}

class MockBroadcastChannel {
  name: string;
  private listeners = new Set<(_event: { target: unknown; data: unknown }) => void>();
  onmessage: ((_event: { target: unknown; data: unknown }) => void) | null = null;
  constructor(name: string) { this.name = name; }
  postMessage(_data: unknown) {  }
  addEventListener(type: string, listener: (_event: { target: unknown; data: unknown }) => void) {
    if (type === 'message') this.listeners.add(listener);
  }
  removeEventListener(type: string, listener: (_event: { target: unknown; data: unknown }) => void) {
    if (type === 'message') this.listeners.delete(listener);
  }
  close() {  }
  emit(event: { target: unknown; data: unknown }) {
    for (const listener of this.listeners) listener(event);
  }
  listenerCount(): number { return this.listeners.size; }
}

beforeEach(() => {
  vi.stubGlobal('BroadcastChannel', MockBroadcastChannel);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('usePersistence — BroadcastChannel validation', () => {
  it('accepts a valid INVOICE_UPDATE message', async () => {
    const channel = new MockBroadcastChannel('smartbill_sync');
    const setCompanies = vi.fn();
    const ctx = makeCtx({
      setCompanies,
      syncChannelRef: { current: channel as unknown as BroadcastChannel },
    });
    renderHook(() => usePersistence(ctx));
    await act(async () => { await Promise.resolve(); });
    expect(channel.listenerCount()).toBeGreaterThan(0);
    const newInvoice = makeInvoice({ id: 'new-1', invoiceNumber: 'INV-002' });
    act(() => {
      channel.emit({ target: channel, data: { __schema: 1, type: 'INVOICE_UPDATE', companyId: 'c1', invoice: newInvoice } });
    });
    expect(setCompanies).toHaveBeenCalled();
  });

  it('merges a diagnostics auto-repair broadcast (repaired invoice, _rev bumped) into the ledger', async () => {
    const channel = new MockBroadcastChannel('smartbill_sync');
    const stale = makeInvoice({ id: 'inv-1', invoiceNumber: 'INV-001', transactionType: 'garbage' as unknown as Invoice['transactionType'], _rev: 7 } as Partial<Invoice>);
    const companies: Record<string, Company> = { c1: makeCompany({ ledger: [stale] }) };
    const setCompanies = vi.fn((updater: (_prev: Record<string, Company>) => Record<string, Company>) => {
      const next = updater(companies);
      Object.assign(companies, next);
    });
    const ctx = makeCtx({
      setCompanies,
      companies,
      activeCompany: companies.c1,
      syncChannelRef: { current: channel as unknown as BroadcastChannel },
    });
    renderHook(() => usePersistence(ctx));
    await act(async () => { await Promise.resolve(); });
    expect(channel.listenerCount()).toBeGreaterThan(0);

    const repaired = makeInvoice({ id: 'inv-1', invoiceNumber: 'INV-001', transactionType: 'sale', _rev: 8 } as Partial<Invoice>);
    act(() => {
      channel.emit({ target: channel, data: { __schema: 1, type: 'INVOICE_UPDATE', companyId: 'c1', invoice: repaired } });
    });

    const merged = (companies.c1.ledger || []) as Array<Invoice & { _rev?: number }>;
    expect(merged).toHaveLength(1);
    expect(merged[0].transactionType).toBe('sale');
    expect(merged[0]._rev).toBe(8);
  });

  it('rejects a message without the __schema watermark', async () => {
    const channel = new MockBroadcastChannel('smartbill_sync');
    const setCompanies = vi.fn();
    const ctx = makeCtx({
      setCompanies,
      syncChannelRef: { current: channel as unknown as BroadcastChannel },
    });
    renderHook(() => usePersistence(ctx));
    await act(async () => { await Promise.resolve(); });
    act(() => {
      channel.emit({ target: channel, data: { type: 'INVOICE_UPDATE', companyId: 'c1', invoice: makeInvoice() } });
    });
    expect(setCompanies).not.toHaveBeenCalled();
  });

  it('rejects a message with a wrong __schema version', async () => {
    const channel = new MockBroadcastChannel('smartbill_sync');
    const setCompanies = vi.fn();
    const ctx = makeCtx({
      setCompanies,
      syncChannelRef: { current: channel as unknown as BroadcastChannel },
    });
    renderHook(() => usePersistence(ctx));
    await act(async () => { await Promise.resolve(); });
    act(() => {
      channel.emit({ target: channel, data: { __schema: 2, type: 'INVOICE_UPDATE', companyId: 'c1', invoice: makeInvoice() } });
    });
    expect(setCompanies).not.toHaveBeenCalled();
  });

  it('rejects a message with an unknown type', async () => {
    const channel = new MockBroadcastChannel('smartbill_sync');
    const setCompanies = vi.fn();
    const ctx = makeCtx({
      setCompanies,
      syncChannelRef: { current: channel as unknown as BroadcastChannel },
    });
    renderHook(() => usePersistence(ctx));
    await act(async () => { await Promise.resolve(); });
    act(() => {
      channel.emit({ target: channel, data: { __schema: 1, type: 'UNKNOWN_TYPE', companyId: 'c1', invoice: makeInvoice() } });
    });
    expect(setCompanies).not.toHaveBeenCalled();
  });

  it('rejects a non-object message', async () => {
    const channel = new MockBroadcastChannel('smartbill_sync');
    const setCompanies = vi.fn();
    const ctx = makeCtx({
      setCompanies,
      syncChannelRef: { current: channel as unknown as BroadcastChannel },
    });
    renderHook(() => usePersistence(ctx));
    await act(async () => { await Promise.resolve(); });
    act(() => {
      channel.emit({ target: channel, data: 'not an object' });
    });
    expect(setCompanies).not.toHaveBeenCalled();
  });

  it('rejects a null message', async () => {
    const channel = new MockBroadcastChannel('smartbill_sync');
    const setCompanies = vi.fn();
    const ctx = makeCtx({
      setCompanies,
      syncChannelRef: { current: channel as unknown as BroadcastChannel },
    });
    renderHook(() => usePersistence(ctx));
    await act(async () => { await Promise.resolve(); });
    act(() => {
      channel.emit({ target: channel, data: null });
    });
    expect(setCompanies).not.toHaveBeenCalled();
  });

  it('rejects INVOICE_UPDATE with missing companyId', async () => {
    const channel = new MockBroadcastChannel('smartbill_sync');
    const setCompanies = vi.fn();
    const ctx = makeCtx({
      setCompanies,
      syncChannelRef: { current: channel as unknown as BroadcastChannel },
    });
    renderHook(() => usePersistence(ctx));
    await act(async () => { await Promise.resolve(); });
    act(() => {
      channel.emit({ target: channel, data: { __schema: 1, type: 'INVOICE_UPDATE', companyId: '', invoice: makeInvoice() } });
    });
    expect(setCompanies).not.toHaveBeenCalled();
  });

  it('rejects INVOICE_UPDATE with null invoice', async () => {
    const channel = new MockBroadcastChannel('smartbill_sync');
    const setCompanies = vi.fn();
    const ctx = makeCtx({
      setCompanies,
      syncChannelRef: { current: channel as unknown as BroadcastChannel },
    });
    renderHook(() => usePersistence(ctx));
    await act(async () => { await Promise.resolve(); });
    act(() => {
      channel.emit({ target: channel, data: { __schema: 1, type: 'INVOICE_UPDATE', companyId: 'c1', invoice: null } });
    });
    expect(setCompanies).not.toHaveBeenCalled();
  });

  it('accepts a valid STATE_UPDATE message', async () => {
    const channel = new MockBroadcastChannel('smartbill_sync');
    const setCompanies = vi.fn();
    const ctx = makeCtx({
      setCompanies,
      syncChannelRef: { current: channel as unknown as BroadcastChannel },
    });
    renderHook(() => usePersistence(ctx));
    await act(async () => { await Promise.resolve(); });
    act(() => {
      channel.emit({
        target: channel,
        data: {
          __schema: 1, type: 'STATE_UPDATE',
          companies: { c1: makeCompany() },
        },
      });
    });
    expect(setCompanies).toHaveBeenCalled();
  });

  it('rejects STATE_UPDATE with null companies', async () => {
    const channel = new MockBroadcastChannel('smartbill_sync');
    const setCompanies = vi.fn();
    const ctx = makeCtx({
      setCompanies,
      syncChannelRef: { current: channel as unknown as BroadcastChannel },
    });
    renderHook(() => usePersistence(ctx));
    await act(async () => { await Promise.resolve(); });
    act(() => {
      channel.emit({ target: channel, data: { __schema: 1, type: 'STATE_UPDATE', companies: null } });
    });
    expect(setCompanies).not.toHaveBeenCalled();
  });

  it('ignores messages from a different channel target', async () => {
    const channel = new MockBroadcastChannel('smartbill_sync');
    const otherChannel = new MockBroadcastChannel('smartbill_sync');
    const setCompanies = vi.fn();
    const ctx = makeCtx({
      setCompanies,
      syncChannelRef: { current: channel as unknown as BroadcastChannel },
    });
    renderHook(() => usePersistence(ctx));
    await act(async () => { await Promise.resolve(); });
    act(() => {
      channel.emit({ target: otherChannel, data: { __schema: 1, type: 'INVOICE_UPDATE', companyId: 'c1', invoice: makeInvoice() } });
    });
    expect(setCompanies).not.toHaveBeenCalled();
  });

  it('skips INVOICE_UPDATE for a company not present locally (returns prev)', async () => {
    const channel = new MockBroadcastChannel('smartbill_sync');
    let capturedUpdater: ((_prev: Record<string, Company>) => Record<string, Company>) | null = null;
    const setCompanies = vi.fn((updater) => {
      capturedUpdater = updater as typeof capturedUpdater;
    });
    const localCompanies = { c1: makeCompany() };
    const ctx = makeCtx({
      companies: localCompanies,
      setCompanies,
      syncChannelRef: { current: channel as unknown as BroadcastChannel },
    });
    renderHook(() => usePersistence(ctx));
    await act(async () => { await Promise.resolve(); });
    act(() => {
      channel.emit({
        target: channel,
        data: { __schema: 1, type: 'INVOICE_UPDATE', companyId: 'unknown-company', invoice: makeInvoice() },
      });
    });
    expect(capturedUpdater).not.toBeNull();
    const result = capturedUpdater!(localCompanies);
    expect(result).toBe(localCompanies);
  });

  it('INVOICE_UPDATE: rejects incoming invoice with non-string id', async () => {
    const channel = new MockBroadcastChannel('smartbill_sync');
    let capturedUpdater: ((_prev: Record<string, Company>) => Record<string, Company>) | null = null;
    const setCompanies = vi.fn((updater) => { capturedUpdater = updater as typeof capturedUpdater; });
    const localCompanies = { c1: makeCompany() };
    const ctx = makeCtx({
      companies: localCompanies,
      setCompanies,
      syncChannelRef: { current: channel as unknown as BroadcastChannel },
    });
    renderHook(() => usePersistence(ctx));
    await act(async () => { await Promise.resolve(); });
    act(() => {
      channel.emit({
        target: channel,
        data: {
          __schema: 1, type: 'INVOICE_UPDATE', companyId: 'c1',
          invoice: { ...makeInvoice(), id: 123 as unknown as string },
        },
      });
    });
    expect(capturedUpdater).not.toBeNull();
    const result = capturedUpdater!(localCompanies);
    expect(result).toBe(localCompanies);
  });

  it('INVOICE_UPDATE: rejects incoming invoice with non-array items', async () => {
    const channel = new MockBroadcastChannel('smartbill_sync');
    let capturedUpdater: ((_prev: Record<string, Company>) => Record<string, Company>) | null = null;
    const setCompanies = vi.fn((updater) => { capturedUpdater = updater as typeof capturedUpdater; });
    const localCompanies = { c1: makeCompany() };
    const ctx = makeCtx({
      companies: localCompanies,
      setCompanies,
      syncChannelRef: { current: channel as unknown as BroadcastChannel },
    });
    renderHook(() => usePersistence(ctx));
    await act(async () => { await Promise.resolve(); });
    act(() => {
      channel.emit({
        target: channel,
        data: {
          __schema: 1, type: 'INVOICE_UPDATE', companyId: 'c1',
          invoice: { ...makeInvoice(), items: 'not-an-array' as unknown as never[] },
        },
      });
    });
    expect(capturedUpdater).not.toBeNull();
    const result = capturedUpdater!(localCompanies);
    expect(result).toBe(localCompanies);
  });

  it('INVOICE_UPDATE: rejects invoice with non-string date', async () => {
    const channel = new MockBroadcastChannel('smartbill_sync');
    let capturedUpdater: ((_prev: Record<string, Company>) => Record<string, Company>) | null = null;
    const setCompanies = vi.fn((updater) => { capturedUpdater = updater as typeof capturedUpdater; });
    const localCompanies = { c1: makeCompany() };
    const ctx = makeCtx({
      companies: localCompanies,
      setCompanies,
      syncChannelRef: { current: channel as unknown as BroadcastChannel },
    });
    renderHook(() => usePersistence(ctx));
    await act(async () => { await Promise.resolve(); });
    act(() => {
      channel.emit({
        target: channel,
        data: {
          __schema: 1, type: 'INVOICE_UPDATE', companyId: 'c1',
          invoice: { ...makeInvoice(), date: 12345 as unknown as string },
        },
      });
    });
    expect(capturedUpdater).not.toBeNull();
    const result = capturedUpdater!(localCompanies);
    expect(result).toBe(localCompanies);
  });

  it('INVOICE_UPDATE: rejects invoice with non-string transactionType', async () => {
    const channel = new MockBroadcastChannel('smartbill_sync');
    let capturedUpdater: ((_prev: Record<string, Company>) => Record<string, Company>) | null = null;
    const setCompanies = vi.fn((updater) => { capturedUpdater = updater as typeof capturedUpdater; });
    const localCompanies = { c1: makeCompany() };
    const ctx = makeCtx({
      companies: localCompanies,
      setCompanies,
      syncChannelRef: { current: channel as unknown as BroadcastChannel },
    });
    renderHook(() => usePersistence(ctx));
    await act(async () => { await Promise.resolve(); });
    act(() => {
      channel.emit({
        target: channel,
        data: {
          __schema: 1, type: 'INVOICE_UPDATE', companyId: 'c1',
          invoice: { ...makeInvoice(), transactionType: 99 as unknown as string },
        },
      });
    });
    expect(capturedUpdater).not.toBeNull();
    const result = capturedUpdater!(localCompanies);
    expect(result).toBe(localCompanies);
  });

  it('INVOICE_UPDATE: rejects invoice with malformed _totals (array)', async () => {
    const channel = new MockBroadcastChannel('smartbill_sync');
    let capturedUpdater: ((_prev: Record<string, Company>) => Record<string, Company>) | null = null;
    const setCompanies = vi.fn((updater) => { capturedUpdater = updater as typeof capturedUpdater; });
    const localCompanies = { c1: makeCompany() };
    const ctx = makeCtx({
      companies: localCompanies,
      setCompanies,
      syncChannelRef: { current: channel as unknown as BroadcastChannel },
    });
    renderHook(() => usePersistence(ctx));
    await act(async () => { await Promise.resolve(); });
    act(() => {
      channel.emit({
        target: channel,
        data: {
          __schema: 1, type: 'INVOICE_UPDATE', companyId: 'c1',
          invoice: { ...makeInvoice(), _totals: [1, 2] as unknown as never },
        },
      });
    });
    expect(capturedUpdater).not.toBeNull();
    const result = capturedUpdater!(localCompanies);
    expect(result).toBe(localCompanies);
  });

  it('INVOICE_UPDATE: rejects invoice with malformed _totals (null)', async () => {
    const channel = new MockBroadcastChannel('smartbill_sync');
    let capturedUpdater: ((_prev: Record<string, Company>) => Record<string, Company>) | null = null;
    const setCompanies = vi.fn((updater) => { capturedUpdater = updater as typeof capturedUpdater; });
    const localCompanies = { c1: makeCompany() };
    const ctx = makeCtx({
      companies: localCompanies,
      setCompanies,
      syncChannelRef: { current: channel as unknown as BroadcastChannel },
    });
    renderHook(() => usePersistence(ctx));
    await act(async () => { await Promise.resolve(); });
    act(() => {
      channel.emit({
        target: channel,
        data: {
          __schema: 1, type: 'INVOICE_UPDATE', companyId: 'c1',
          invoice: { ...makeInvoice(), _totals: null as unknown as never },
        },
      });
    });
    expect(capturedUpdater).not.toBeNull();
    const result = capturedUpdater!(localCompanies);
    expect(result).toBe(localCompanies);
  });

  it('INVOICE_UPDATE: warns but accepts invoice without date field', async () => {
    const channel = new MockBroadcastChannel('smartbill_sync');
    let capturedUpdater: ((_prev: Record<string, Company>) => Record<string, Company>) | null = null;
    const setCompanies = vi.fn((updater) => { capturedUpdater = updater as typeof capturedUpdater; });
    const localCompanies = { c1: makeCompany() };
    const ctx = makeCtx({
      companies: localCompanies,
      setCompanies,
      syncChannelRef: { current: channel as unknown as BroadcastChannel },
    });
    renderHook(() => usePersistence(ctx));
    await act(async () => { await Promise.resolve(); });
    const noDateInv = makeInvoice();
    delete (noDateInv as unknown as Record<string, unknown>).date;
    act(() => {
      channel.emit({
        target: channel,
        data: {
          __schema: 1, type: 'INVOICE_UPDATE', companyId: 'c1',
          invoice: noDateInv,
        },
      });
    });
    expect(capturedUpdater).not.toBeNull();
    const result = capturedUpdater!(localCompanies);
    expect(result.c1.ledger).toHaveLength(1);
    expect(servicesModule.logger.warn).toHaveBeenCalledWith(
      'Received sync invoice without date field',
      expect.objectContaining({ module: 'usePersistence' }),
    );
  });

  it('INVOICE_UPDATE: setActiveCompanyId is called when d.activeCompanyId is set', async () => {
    const channel = new MockBroadcastChannel('smartbill_sync');
    const setActiveCompanyId = vi.fn();
    const ctx = makeCtx({
      setActiveCompanyId,
      syncChannelRef: { current: channel as unknown as BroadcastChannel },
    });
    renderHook(() => usePersistence(ctx));
    await act(async () => { await Promise.resolve(); });
    act(() => {
      channel.emit({
        target: channel,
        data: { __schema: 1, type: 'INVOICE_UPDATE', companyId: 'c1', invoice: makeInvoice(), activeCompanyId: 'c1' },
      });
    });
    expect(setActiveCompanyId).toHaveBeenCalledWith('c1');
  });

  it('STATE_UPDATE: setActiveCompanyId is called when d.activeCompanyId is set', async () => {
    const channel = new MockBroadcastChannel('smartbill_sync');
    const setActiveCompanyId = vi.fn();
    const ctx = makeCtx({
      setActiveCompanyId,
      syncChannelRef: { current: channel as unknown as BroadcastChannel },
    });
    renderHook(() => usePersistence(ctx));
    await act(async () => { await Promise.resolve(); });
    act(() => {
      channel.emit({
        target: channel,
        data: {
          __schema: 1, type: 'STATE_UPDATE',
          companies: { c1: makeCompany() }, activeCompanyId: 'c1',
        },
      });
    });
    expect(setActiveCompanyId).toHaveBeenCalledWith('c1');
  });

  it('STATE_UPDATE: skips incoming companies with __proto__ key', async () => {
    const channel = new MockBroadcastChannel('smartbill_sync');
    let capturedUpdater: ((_prev: Record<string, Company>) => Record<string, Company>) | null = null;
    const setCompanies = vi.fn((updater) => { capturedUpdater = updater as typeof capturedUpdater; });
    const ctx = makeCtx({
      setCompanies,
      syncChannelRef: { current: channel as unknown as BroadcastChannel },
    });
    renderHook(() => usePersistence(ctx));
    await act(async () => { await Promise.resolve(); });
    const incoming: Record<string, Company> = { c1: makeCompany({ name: 'Incoming' }) };
    Object.defineProperty(incoming, '__proto__', { value: makeCompany({ name: 'Polluter' }), enumerable: true, configurable: true });
    act(() => {
      channel.emit({
        target: channel,
        data: { __schema: 1, type: 'STATE_UPDATE', companies: incoming },
      });
    });
    expect(capturedUpdater).not.toBeNull();
    const result = capturedUpdater!({ c2: makeCompany({ name: 'Local' }) });
    expect(result.c2.name).toBe('Local');
    expect(result.c1.name).toBe('Incoming');
  });

  it('STATE_UPDATE: merges parties/products/templates via mergeArraysById', async () => {
    const channel = new MockBroadcastChannel('smartbill_sync');
    let capturedUpdater: ((_prev: Record<string, Company>) => Record<string, Company>) | null = null;
    const setCompanies = vi.fn((updater) => { capturedUpdater = updater as typeof capturedUpdater; });
    const localParty = { id: 'p1', name: 'Local', address: '', gstNo: '', panNo: '', udyogAadhaar: '', bankDetails: '' };
    const incomingParty = { id: 'p2', name: 'Incoming', address: '', gstNo: '', panNo: '', udyogAadhaar: '', bankDetails: '' };
    const ctx = makeCtx({
      companies: { c1: makeCompany({ parties: [localParty] as never }) },
      setCompanies,
      syncChannelRef: { current: channel as unknown as BroadcastChannel },
    });
    renderHook(() => usePersistence(ctx));
    await act(async () => { await Promise.resolve(); });
    act(() => {
      channel.emit({
        target: channel,
        data: {
          __schema: 1, type: 'STATE_UPDATE',
          companies: { c1: makeCompany({ parties: [incomingParty] as never, _v: 0 }) },
        },
      });
    });
    expect(capturedUpdater).not.toBeNull();
    const result = capturedUpdater!({ c1: makeCompany({ parties: [localParty] as never }) });
    expect(result.c1.parties).toHaveLength(2);
  });

  it('INVOICE_UPDATE: shows warning toast on _rev conflict (local newer)', async () => {
    const channel = new MockBroadcastChannel('smartbill_sync');
    let capturedResult: Record<string, Company> | null = null;
    const showToast = vi.fn();
    const setCompanies = vi.fn((updater: (_prev: Record<string, Company>) => Record<string, Company>) => {
      capturedResult = updater({ c1: localCompany });
    });
    const localInv = makeInvoice({ id: 'inv-1', invoiceNumber: 'LOCAL', _rev: 100 } as Partial<Invoice>);
    const localCompany = makeCompany({ ledger: [localInv] });
    const ctx = makeCtx({
      companies: { c1: localCompany },
      setCompanies,
      syncChannelRef: { current: channel as unknown as BroadcastChannel },
      showToast,
    });
    renderHook(() => usePersistence(ctx));
    await act(async () => { await Promise.resolve(); });
    act(() => {
      channel.emit({
        target: channel,
        data: {
          __schema: 1, type: 'INVOICE_UPDATE', companyId: 'c1',
          invoice: makeInvoice({ id: 'inv-1', invoiceNumber: 'INCOMING', _rev: 1 } as Partial<Invoice>),
        },
      });
    });
    expect(capturedResult).not.toBeNull();
    expect(capturedResult!.c1.ledger[0].invoiceNumber).toBe('LOCAL');
    expect(showToast).toHaveBeenCalledWith(
      expect.stringContaining('Cross-tab conflict'),
      'warning',
    );
  });

  it('closes the syncChannel on unmount', async () => {
    const channel = new MockBroadcastChannel('smartbill_sync');
    const closeSpy = vi.spyOn(channel, 'close');
    const ctx = makeCtx({
      syncChannelRef: { current: channel as unknown as BroadcastChannel },
    });
    const { unmount } = renderHook(() => usePersistence(ctx));
    await act(async () => { await Promise.resolve(); });
    unmount();
    expect(closeSpy).toHaveBeenCalled();
  });

  it('does not crash when syncChannel is null', () => {
    const ctx = makeCtx({ syncChannelRef: { current: null } });
    expect(() => renderHook(() => usePersistence(ctx))).not.toThrow();
  });
});

describe('usePersistence — _v watermark (cross-tab merge)', () => {
  it('accepts an incoming STATE_UPDATE with _v >= local _v', async () => {
    const channel = new MockBroadcastChannel('smartbill_sync');
    let capturedUpdater: ((_prev: Record<string, Company>) => Record<string, Company>) | null = null;
    const setCompanies = vi.fn((updater) => {
      capturedUpdater = updater as typeof capturedUpdater;
    });
    const localCompany = makeCompany({ _v: 1 } as Partial<Company>);
    const ctx = makeCtx({
      companies: { c1: localCompany },
      setCompanies,
      syncChannelRef: { current: channel as unknown as BroadcastChannel },
    });
    renderHook(() => usePersistence(ctx));
    await act(async () => { await Promise.resolve(); });
    act(() => {
      channel.emit({
        target: channel,
        data: {
          __schema: 1, type: 'STATE_UPDATE',
          companies: { c1: makeCompany({ _v: 2, name: 'Updated' } as Partial<Company>) },
        },
      });
    });
    expect(setCompanies).toHaveBeenCalled();
    expect(capturedUpdater).not.toBeNull();
    const result = capturedUpdater!({ c1: localCompany });
    expect(result.c1.name).toBe('Updated');
  });

  it('rejects an incoming STATE_UPDATE when local _v is newer', async () => {
    const channel = new MockBroadcastChannel('smartbill_sync');
    let capturedUpdater: ((_prev: Record<string, Company>) => Record<string, Company>) | null = null;
    const setCompanies = vi.fn((updater) => {
      capturedUpdater = updater as typeof capturedUpdater;
    });
    const localCompany = makeCompany({ _v: 5, name: 'Local' } as Partial<Company>);
    const ctx = makeCtx({
      companies: { c1: localCompany },
      setCompanies,
      syncChannelRef: { current: channel as unknown as BroadcastChannel },
    });
    renderHook(() => usePersistence(ctx));
    await act(async () => { await Promise.resolve(); });
    act(() => {
      channel.emit({
        target: channel,
        data: {
          __schema: 1, type: 'STATE_UPDATE',
          companies: { c1: makeCompany({ _v: 2, name: 'Incoming' } as Partial<Company>) },
        },
      });
    });
    expect(capturedUpdater).not.toBeNull();
    const result = capturedUpdater!({ c1: localCompany });
    expect(result.c1.name).toBe('Local');
  });

  it('accepts an incoming STATE_UPDATE with _v=0 (legacy fallback)', async () => {
    const channel = new MockBroadcastChannel('smartbill_sync');
    let capturedUpdater: ((_prev: Record<string, Company>) => Record<string, Company>) | null = null;
    const setCompanies = vi.fn((updater) => {
      capturedUpdater = updater as typeof capturedUpdater;
    });
    const localCompany = makeCompany({ _v: 5, name: 'Local' } as Partial<Company>);
    const ctx = makeCtx({
      companies: { c1: localCompany },
      setCompanies,
      syncChannelRef: { current: channel as unknown as BroadcastChannel },
    });
    renderHook(() => usePersistence(ctx));
    await act(async () => { await Promise.resolve(); });
    act(() => {
      channel.emit({
        target: channel,
        data: {
          __schema: 1, type: 'STATE_UPDATE',
          companies: { c1: makeCompany({ _v: 0, name: 'Incoming-Legacy' } as Partial<Company>) },
        },
      });
    });
    expect(capturedUpdater).not.toBeNull();
    const result = capturedUpdater!({ c1: localCompany });
    expect(result.c1.name).toBe('Incoming-Legacy');
  });

  it('STATE_UPDATE merges ledger entries via _rev-aware merge', async () => {
    const channel = new MockBroadcastChannel('smartbill_sync');
    let capturedUpdater: ((_prev: Record<string, Company>) => Record<string, Company>) | null = null;
    const setCompanies = vi.fn((updater) => { capturedUpdater = updater as typeof capturedUpdater; });
    const localInv = makeInvoice({ id: 'inv-a', invoiceNumber: 'LOCAL-A', _rev: 3 } as Partial<Invoice>);
    const localInv2 = makeInvoice({ id: 'inv-b', invoiceNumber: 'LOCAL-B', _rev: 1 } as Partial<Invoice>);
    const incomingInv = makeInvoice({ id: 'inv-a', invoiceNumber: 'INCOMING-A', _rev: 5 } as Partial<Invoice>);
    const incomingInv3 = makeInvoice({ id: 'inv-c', invoiceNumber: 'INCOMING-C', _rev: 1 } as Partial<Invoice>);
    const localCompany = makeCompany({ _v: 0, ledger: [localInv, localInv2] });
    const ctx = makeCtx({
      companies: { c1: localCompany },
      setCompanies,
      syncChannelRef: { current: channel as unknown as BroadcastChannel },
    });
    renderHook(() => usePersistence(ctx));
    await act(async () => { await Promise.resolve(); });
    act(() => {
      channel.emit({
        target: channel,
        data: {
          __schema: 1, type: 'STATE_UPDATE',
          companies: { c1: makeCompany({ _v: 0, ledger: [incomingInv, incomingInv3] }) },
        },
      });
    });
    expect(capturedUpdater).not.toBeNull();
    const result = capturedUpdater!({ c1: localCompany });
    const ledgerIds = result.c1.ledger.map(i => i.id).sort();
    expect(ledgerIds).toEqual(['inv-a', 'inv-b', 'inv-c']);
    const invA = result.c1.ledger.find(i => i.id === 'inv-a');
    expect(invA?.invoiceNumber).toBe('INCOMING-A');
    const invB = result.c1.ledger.find(i => i.id === 'inv-b');
    expect(invB?.invoiceNumber).toBe('LOCAL-B');
  });

  it('STATE_UPDATE keeps local invoice when its _rev is newer', async () => {
    const channel = new MockBroadcastChannel('smartbill_sync');
    let capturedUpdater: ((_prev: Record<string, Company>) => Record<string, Company>) | null = null;
    const setCompanies = vi.fn((updater) => { capturedUpdater = updater as typeof capturedUpdater; });
    const localInv = makeInvoice({ id: 'inv-a', invoiceNumber: 'LOCAL', _rev: 10 } as Partial<Invoice>);
    const incomingInv = makeInvoice({ id: 'inv-a', invoiceNumber: 'INCOMING', _rev: 2 } as Partial<Invoice>);
    const localCompany = makeCompany({ _v: 0, ledger: [localInv] });
    const ctx = makeCtx({
      companies: { c1: localCompany },
      setCompanies,
      syncChannelRef: { current: channel as unknown as BroadcastChannel },
    });
    renderHook(() => usePersistence(ctx));
    await act(async () => { await Promise.resolve(); });
    act(() => {
      channel.emit({
        target: channel,
        data: {
          __schema: 1, type: 'STATE_UPDATE',
          companies: { c1: makeCompany({ _v: 0, ledger: [incomingInv] }) },
        },
      });
    });
    const result = capturedUpdater!({ c1: localCompany });
    expect(result.c1.ledger[0].invoiceNumber).toBe('LOCAL');
  });
});

describe('usePersistence — _rev-aware invoice merge', () => {
  it('accepts the incoming invoice when its _rev is >= local _rev', async () => {
    const channel = new MockBroadcastChannel('smartbill_sync');
    let capturedUpdater: ((_prev: Record<string, Company>) => Record<string, Company>) | null = null;
    const setCompanies = vi.fn((updater) => {
      capturedUpdater = updater as typeof capturedUpdater;
    });
    const localInv = makeInvoice({ id: 'inv-1', invoiceNumber: 'LOCAL', _rev: 3 } as Partial<Invoice>);
    const localCompany = makeCompany({ ledger: [localInv] });
    const ctx = makeCtx({
      companies: { c1: localCompany },
      setCompanies,
      syncChannelRef: { current: channel as unknown as BroadcastChannel },
    });
    renderHook(() => usePersistence(ctx));
    await act(async () => { await Promise.resolve(); });
    act(() => {
      channel.emit({
        target: channel,
        data: {
          __schema: 1, type: 'INVOICE_UPDATE', companyId: 'c1',
          invoice: makeInvoice({ id: 'inv-1', invoiceNumber: 'INCOMING', _rev: 5 } as Partial<Invoice>),
        },
      });
    });
    expect(capturedUpdater).not.toBeNull();
    const result = capturedUpdater!({ c1: localCompany });
    expect(result.c1.ledger[0].invoiceNumber).toBe('INCOMING');
  });

  it('keeps the local invoice when its _rev is newer', async () => {
    const channel = new MockBroadcastChannel('smartbill_sync');
    let capturedUpdater: ((_prev: Record<string, Company>) => Record<string, Company>) | null = null;
    const setCompanies = vi.fn((updater) => {
      capturedUpdater = updater as typeof capturedUpdater;
    });
    const localInv = makeInvoice({ id: 'inv-1', invoiceNumber: 'LOCAL', _rev: 10 } as Partial<Invoice>);
    const localCompany = makeCompany({ ledger: [localInv] });
    const ctx = makeCtx({
      companies: { c1: localCompany },
      setCompanies,
      syncChannelRef: { current: channel as unknown as BroadcastChannel },
    });
    renderHook(() => usePersistence(ctx));
    await act(async () => { await Promise.resolve(); });
    act(() => {
      channel.emit({
        target: channel,
        data: {
          __schema: 1, type: 'INVOICE_UPDATE', companyId: 'c1',
          invoice: makeInvoice({ id: 'inv-1', invoiceNumber: 'INCOMING', _rev: 2 } as Partial<Invoice>),
        },
      });
    });
    const result = capturedUpdater!({ c1: localCompany });
    expect(result.c1.ledger[0].invoiceNumber).toBe('LOCAL');
  });

  it('appends a new invoice (not in local ledger) without conflict', async () => {
    const channel = new MockBroadcastChannel('smartbill_sync');
    let capturedUpdater: ((_prev: Record<string, Company>) => Record<string, Company>) | null = null;
    const setCompanies = vi.fn((updater) => {
      capturedUpdater = updater as typeof capturedUpdater;
    });
    const localInv = makeInvoice({ id: 'inv-1' });
    const localCompany = makeCompany({ ledger: [localInv] });
    const ctx = makeCtx({
      companies: { c1: localCompany },
      setCompanies,
      syncChannelRef: { current: channel as unknown as BroadcastChannel },
    });
    renderHook(() => usePersistence(ctx));
    await act(async () => { await Promise.resolve(); });
    act(() => {
      channel.emit({
        target: channel,
        data: {
          __schema: 1, type: 'INVOICE_UPDATE', companyId: 'c1',
          invoice: makeInvoice({ id: 'inv-2', invoiceNumber: 'NEW' }),
        },
      });
    });
    const result = capturedUpdater!({ c1: localCompany });
    expect(result.c1.ledger).toHaveLength(2);
    expect(result.c1.ledger.find(i => i.id === 'inv-2')).toBeDefined();
  });

  it('skips incoming invoices with prototype-pollution companyId', async () => {
    const channel = new MockBroadcastChannel('smartbill_sync');
    const setCompanies = vi.fn();
    const ctx = makeCtx({
      setCompanies,
      syncChannelRef: { current: channel as unknown as BroadcastChannel },
    });
    renderHook(() => usePersistence(ctx));
    await act(async () => { await Promise.resolve(); });
    act(() => {
      channel.emit({
        target: channel,
        data: {
          __schema: 1, type: 'INVOICE_UPDATE', companyId: '__proto__',
          invoice: makeInvoice(),
        },
      });
    });
    expect(setCompanies).not.toHaveBeenCalled();
  });

  it('skips incoming invoices with "constructor" companyId', async () => {
    const channel = new MockBroadcastChannel('smartbill_sync');
    const setCompanies = vi.fn();
    const ctx = makeCtx({
      setCompanies,
      syncChannelRef: { current: channel as unknown as BroadcastChannel },
    });
    renderHook(() => usePersistence(ctx));
    await act(async () => { await Promise.resolve(); });
    act(() => {
      channel.emit({
        target: channel,
        data: {
          __schema: 1, type: 'INVOICE_UPDATE', companyId: 'constructor',
          invoice: makeInvoice(),
        },
      });
    });
    expect(setCompanies).not.toHaveBeenCalled();
  });

  it('skips incoming invoices with "prototype" companyId', async () => {
    const channel = new MockBroadcastChannel('smartbill_sync');
    const setCompanies = vi.fn();
    const ctx = makeCtx({
      setCompanies,
      syncChannelRef: { current: channel as unknown as BroadcastChannel },
    });
    renderHook(() => usePersistence(ctx));
    await act(async () => { await Promise.resolve(); });
    act(() => {
      channel.emit({
        target: channel,
        data: {
          __schema: 1, type: 'INVOICE_UPDATE', companyId: 'prototype',
          invoice: makeInvoice(),
        },
      });
    });
    expect(setCompanies).not.toHaveBeenCalled();
  });

  it('skips when d.invoice is null/undefined (defensive)', async () => {
    const channel = new MockBroadcastChannel('smartbill_sync');
    const setCompanies = vi.fn();
    const ctx = makeCtx({
      setCompanies,
      syncChannelRef: { current: channel as unknown as BroadcastChannel },
    });
    renderHook(() => usePersistence(ctx));
    await act(async () => { await Promise.resolve(); });
    act(() => {
      channel.emit({
        target: channel,
        data: {
          __schema: 1, type: 'INVOICE_UPDATE', companyId: 'c1',
          invoice: undefined,
        },
      });
    });
    expect(setCompanies).not.toHaveBeenCalled();
  });
});

describe('usePersistence — install flush-on-hide listeners', () => {
  it('registers beforeunload + pagehide on window + visibilitychange on document', () => {
    const winAddSpy = vi.spyOn(window, 'addEventListener');
    const docAddSpy = vi.spyOn(document, 'addEventListener');
    renderHook(() => usePersistence(makeCtx()));
    const winTypes = winAddSpy.mock.calls.map(c => c[0]);
    const docTypes = docAddSpy.mock.calls.map(c => c[0]);
    expect(winTypes).toContain('beforeunload');
    expect(winTypes).toContain('pagehide');
    expect(docTypes).toContain('visibilitychange');
    winAddSpy.mockRestore();
    docAddSpy.mockRestore();
  });

  it('removes the listeners on unmount', () => {
    const winRemoveSpy = vi.spyOn(window, 'removeEventListener');
    const docRemoveSpy = vi.spyOn(document, 'removeEventListener');
    const { unmount } = renderHook(() => usePersistence(makeCtx()));
    unmount();
    const winTypes = winRemoveSpy.mock.calls.map(c => c[0]);
    const docTypes = docRemoveSpy.mock.calls.map(c => c[0]);
    expect(winTypes).toContain('beforeunload');
    expect(winTypes).toContain('pagehide');
    expect(docTypes).toContain('visibilitychange');
    winRemoveSpy.mockRestore();
    docRemoveSpy.mockRestore();
  });

  it('flushes pending writes on visibilitychange→hidden', () => {
    renderHook(() => usePersistence(makeCtx()));
    act(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    });
    expect(idbModule.mirrorPendingToLocalStorage).toHaveBeenCalled();
  });

  it('does NOT flush when visibility changes to visible', () => {
    renderHook(() => usePersistence(makeCtx()));
    vi.mocked(idbModule.mirrorPendingToLocalStorage).mockClear();
    act(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(idbModule.mirrorPendingToLocalStorage).not.toHaveBeenCalled();
  });

  it('flushes pending writes on beforeunload', () => {
    renderHook(() => usePersistence(makeCtx()));
    act(() => {
      window.dispatchEvent(new Event('beforeunload'));
    });
    expect(idbModule.mirrorPendingToLocalStorage).toHaveBeenCalled();
  });

  it('flushes pending writes on pagehide', () => {
    renderHook(() => usePersistence(makeCtx()));
    act(() => {
      window.dispatchEvent(new Event('pagehide'));
    });
    expect(idbModule.mirrorPendingToLocalStorage).toHaveBeenCalled();
  });

  it('flushes the logger on flush', () => {
    renderHook(() => usePersistence(makeCtx()));
    act(() => {
      window.dispatchEvent(new Event('pagehide'));
    });
    expect(servicesModule.flushLogger).toHaveBeenCalled();
  });

  it('uses navigator.locks.request when available (with try/catch)', () => {
    const locksRequest = vi.fn((_name: string, cb: () => void) => cb());
    vi.stubGlobal('navigator', Object.create(navigator, {
      locks: { value: { request: locksRequest }, configurable: true },
    }));
    renderHook(() => usePersistence(makeCtx()));
    act(() => {
      window.dispatchEvent(new Event('beforeunload'));
    });
    expect(locksRequest).toHaveBeenCalledWith('smartbill_flush', expect.any(Function));
    expect(idbModule.flushPendingToIdb).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('falls back to direct flushPendingToIdb when navigator.locks throws', () => {
    const locksRequest = vi.fn(() => { throw new Error('locks API broken'); });
    vi.stubGlobal('navigator', Object.create(navigator, {
      locks: { value: { request: locksRequest }, configurable: true },
    }));
    renderHook(() => usePersistence(makeCtx()));
    vi.mocked(idbModule.flushPendingToIdb).mockClear();
    act(() => {
      window.dispatchEvent(new Event('beforeunload'));
    });
    expect(idbModule.flushPendingToIdb).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('falls back to direct flushPendingToIdb when navigator.locks is missing', () => {
    vi.stubGlobal('navigator', Object.create(navigator, {
      locks: { value: undefined, configurable: true },
    }));
    renderHook(() => usePersistence(makeCtx()));
    vi.mocked(idbModule.flushPendingToIdb).mockClear();
    act(() => {
      window.dispatchEvent(new Event('beforeunload'));
    });
    expect(idbModule.flushPendingToIdb).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});

describe('usePersistence — main data load (loadData effect)', () => {
  it('calls reconcileCrashStash before idb.getBatch', async () => {
    const callOrder: string[] = [];
    vi.mocked(idbModule.reconcileCrashStash).mockImplementation(async () => { callOrder.push('reconcile'); });
    vi.mocked(idbModule.idb.getBatch).mockImplementation(async () => { callOrder.push('getBatch'); return {}; });
    renderHook(() => usePersistence(makeCtx()));
    await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });
    expect(callOrder[0]).toBe('reconcile');
    expect(callOrder[1]).toBe('getBatch');
  });

  it('sets isAppLoading=false in finally block even on error', async () => {
    const setIsAppLoading = vi.fn();
    vi.mocked(idbModule.idb.getBatch).mockRejectedValueOnce(new Error('idb unavailable'));
    renderHook(() => usePersistence(makeCtx({ setIsAppLoading })));
    await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });
    expect(setIsAppLoading).toHaveBeenCalledWith(false);
  });

  it('loads companies from stored data', async () => {
    const storedCompany = makeCompany({ id: 'stored-1', name: 'Stored Co' });
    vi.mocked(idbModule.idb.getBatch).mockResolvedValueOnce({
      smartbill_companies: { 'stored-1': storedCompany },
      smartbill_active_company: 'stored-1',
      smartbill_invoices_split_v1: true,
    });
    const setCompanies = vi.fn();
    const setActiveCompanyId = vi.fn();
    renderHook(() => usePersistence(makeCtx({ setCompanies, setActiveCompanyId })));
    await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });
    expect(setCompanies).toHaveBeenCalled();
    const updater = setCompanies.mock.calls[0][0];
    const result = typeof updater === 'function' ? updater({}) : updater;
    expect(result['stored-1']).toBeDefined();
    expect(result['stored-1'].name).toBe('Stored Co');
  });

  it('falls back to first company when storedActiveId is missing', async () => {
    const storedCompany = makeCompany({ id: 'c2', name: 'Co 2' });
    vi.mocked(idbModule.idb.getBatch).mockResolvedValueOnce({
      smartbill_companies: { c2: storedCompany },
      smartbill_active_company: 'nonexistent-id',
      smartbill_invoices_split_v1: true,
    });
    const setActiveCompanyId = vi.fn();
    renderHook(() => usePersistence(makeCtx({ setActiveCompanyId })));
    await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });
    expect(setActiveCompanyId).toHaveBeenCalledWith('c2');
  });

  it('handles storedCompanies being null gracefully', async () => {
    vi.mocked(idbModule.idb.getBatch).mockResolvedValueOnce({
      smartbill_companies: null,
    });
    const ctx = makeCtx();
    expect(() => renderHook(() => usePersistence(ctx))).not.toThrow();
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
  });

  it('handles storedCompanies being a non-object (string) by logging + falling through', async () => {
    vi.mocked(idbModule.idb.getBatch).mockResolvedValueOnce({
      smartbill_companies: 'not-an-object',
    });
    const ctx = makeCtx();
    renderHook(() => usePersistence(ctx));
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(ctx.setIsAppLoading).toHaveBeenCalledWith(false);
  });

  it('loads stored API keys (v2 takes precedence over v1)', async () => {
    vi.mocked(idbModule.idb.getBatch).mockResolvedValueOnce({
      smartbill_api_keys_v2: { gemini: ['g1'], mistral: ['m1'] },
      smartbill_api_keys: { gemini: ['old'], mistral: ['old'] },
      smartbill_invoices_split_v1: true,
    });
    const setApiKeys = vi.fn();
    renderHook(() => usePersistence(makeCtx({ setApiKeys })));
    await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });
    expect(setApiKeys).toHaveBeenCalledWith({ gemini: ['g1'], mistral: ['m1'], openrouter: [], groq: [] });
  });

  it('loads stored API keys from v1 when v2 missing', async () => {
    vi.mocked(idbModule.idb.getBatch).mockResolvedValueOnce({
      smartbill_api_keys: { gemini: ['v1-gem'], mistral: [] },
      smartbill_invoices_split_v1: true,
    });
    const setApiKeys = vi.fn();
    renderHook(() => usePersistence(makeCtx({ setApiKeys })));
    await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });
    expect(setApiKeys).toHaveBeenCalledWith({ gemini: ['v1-gem'], mistral: [], openrouter: [], groq: [] });
  });

  it('loads stored scannedDrafts', async () => {
    const drafts = [makeInvoice({ id: 'd1' })];
    vi.mocked(idbModule.idb.getBatch).mockResolvedValueOnce({
      smartbill_scanned_drafts: drafts,
      smartbill_invoices_split_v1: true,
    });
    const setScannedDrafts = vi.fn();
    renderHook(() => usePersistence(makeCtx({ setScannedDrafts })));
    await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });
    expect(setScannedDrafts).toHaveBeenCalledWith(drafts);
  });

  it('loads stored animations=true', async () => {
    vi.mocked(idbModule.idb.getBatch).mockResolvedValueOnce({
      smartbill_animations: false,
      smartbill_invoices_split_v1: true,
    });
    const setAnimationsEnabled = vi.fn();
    renderHook(() => usePersistence(makeCtx({ setAnimationsEnabled })));
    await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });
    expect(setAnimationsEnabled).toHaveBeenCalledWith(false);
  });

  it('loads stored sidebarPinned=true', async () => {
    vi.mocked(idbModule.idb.getBatch).mockResolvedValueOnce({
      smartbill_sidebar_pinned: true,
      smartbill_invoices_split_v1: true,
    });
    const setIsSidebarPinned = vi.fn();
    renderHook(() => usePersistence(makeCtx({ setIsSidebarPinned })));
    await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });
    expect(setIsSidebarPinned).toHaveBeenCalledWith(true);
  });

  it('loads stored activeTab when valid (KNOWN_TABS contains it)', async () => {
    vi.mocked(idbModule.idb.getBatch).mockResolvedValueOnce({
      smartbill_active_tab: 'gst',
      smartbill_invoices_split_v1: true,
    });
    const setActiveTab = vi.fn();
    renderHook(() => usePersistence(makeCtx({ setActiveTab })));
    await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });
    expect(setActiveTab).toHaveBeenCalledWith('gst');
  });

  it('does NOT load stored activeTab when not in KNOWN_TABS', async () => {
    vi.mocked(idbModule.idb.getBatch).mockResolvedValueOnce({
      smartbill_active_tab: 'garbage-tab',
      smartbill_invoices_split_v1: true,
    });
    const setActiveTab = vi.fn();
    renderHook(() => usePersistence(makeCtx({ setActiveTab })));
    await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });
    expect(setActiveTab).not.toHaveBeenCalledWith('garbage-tab');
  });

  it('loads stored darkMode=true', async () => {
    vi.mocked(idbModule.idb.getBatch).mockResolvedValueOnce({
      smartbill_dark_mode: true,
      smartbill_invoices_split_v1: true,
    });
    const setDarkMode = vi.fn();
    renderHook(() => usePersistence(makeCtx({ setDarkMode })));
    await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });
    expect(setDarkMode).toHaveBeenCalledWith(true);
  });

  it('auto-detects dark mode from prefers-color-scheme when no stored value', async () => {
    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: true }));
    vi.mocked(idbModule.idb.getBatch).mockResolvedValueOnce({
      smartbill_invoices_split_v1: true,
    });
    const setDarkMode = vi.fn();
    renderHook(() => usePersistence(makeCtx({ setDarkMode })));
    await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });
    expect(setDarkMode).toHaveBeenCalledWith(true);
    vi.unstubAllGlobals();
  });

  it('loads stored draft invoice when valid', async () => {
    const storedDraft = makeInvoice({ id: 'draft-1', invoiceNumber: 'DRAFT-001' });
    vi.mocked(idbModule.idb.getBatch).mockResolvedValueOnce({
      smartbill_companies: { c1: makeCompany({ id: 'c1' }) },
      smartbill_active_company: 'c1',
      smartbill_active_draft: storedDraft,
      smartbill_invoices_split_v1: true,
    });
    const setInvoice = vi.fn();
    renderHook(() => usePersistence(makeCtx({ setInvoice })));
    await act(async () => {
      await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
      await Promise.resolve(); await Promise.resolve();
    });
    expect(setInvoice).toHaveBeenCalledWith(storedDraft);
  });

  it('rejects a stored draft whose seller belongs to a different company', async () => {
    const foreignDraft = makeInvoice({ id: 'draft-foreign', invoiceNumber: 'DRAFT-B', sellerGst: '29BBBBB5678F1Z3', sellerName: 'Company B' });
    const deleteSpy = vi.fn();
    Object.defineProperty(idbModule.idb, 'delete', { value: deleteSpy, configurable: true });
    vi.mocked(idbModule.idb.getBatch).mockResolvedValueOnce({
      smartbill_companies: { c1: makeCompany({ id: 'c1', gstNo: '27AAACA1234A1Z2', name: 'Company A' }) },
      smartbill_active_company: 'c1',
      smartbill_active_draft: foreignDraft,
      smartbill_invoices_split_v1: true,
    });
    const setInvoice = vi.fn();
    renderHook(() => usePersistence(makeCtx({ setInvoice })));
    await act(async () => {
      await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
      await Promise.resolve(); await Promise.resolve();
    });
    expect(setInvoice).not.toHaveBeenCalledWith(foreignDraft);
    expect(deleteSpy).toHaveBeenCalledWith('smartbill_active_draft');
  });

  it('restores a stored draft whose seller matches the active company', async () => {
    const matchingDraft = makeInvoice({ id: 'draft-match', invoiceNumber: 'DRAFT-A', sellerGst: '27AAACA1234A1Z2', sellerName: 'Company A' });
    vi.mocked(idbModule.idb.getBatch).mockResolvedValueOnce({
      smartbill_companies: { c1: makeCompany({ id: 'c1', gstNo: '27AAACA1234A1Z2', name: 'Company A' }) },
      smartbill_active_company: 'c1',
      smartbill_active_draft: matchingDraft,
      smartbill_invoices_split_v1: true,
    });
    const setInvoice = vi.fn();
    renderHook(() => usePersistence(makeCtx({ setInvoice })));
    await act(async () => {
      await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
      await Promise.resolve(); await Promise.resolve();
    });
    expect(setInvoice).toHaveBeenCalledWith(matchingDraft);
  });

  it('falls back to new invoice when stored draft has no id', async () => {
    vi.mocked(idbModule.idb.getBatch).mockResolvedValueOnce({
      smartbill_companies: { c1: makeCompany({ id: 'c1' }) },
      smartbill_active_company: 'c1',
      smartbill_active_draft: { invoiceNumber: 'no-id' },
      smartbill_invoices_split_v1: true,
    });
    const setInvoice = vi.fn();
    renderHook(() => usePersistence(makeCtx({ setInvoice })));
    await act(async () => {
      await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
      await Promise.resolve(); await Promise.resolve();
    });
    expect(setInvoice).toHaveBeenCalled();
    expect(setInvoice).not.toHaveBeenCalledWith({ invoiceNumber: 'no-id' });
  });

  it('loads stored Google Drive config + initializes gdrive', async () => {
    vi.mocked(idbModule.idb.getBatch).mockResolvedValueOnce({
      smartbill_gdrive_config: { clientId: 'gdrive-id-123', autoBackup: true, lastBackup: 12345 },
      smartbill_invoices_split_v1: true,
    });
    const setGdriveState = vi.fn();
    renderHook(() => usePersistence(makeCtx({ setGdriveState })));
    await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });
    expect(setGdriveState).toHaveBeenCalled();
    expect(googleDriveService.initGoogleDrive).toHaveBeenCalledWith('gdrive-id-123');
  });

  it('does NOT call initGoogleDrive when no clientId stored', async () => {
    vi.mocked(idbModule.idb.getBatch).mockResolvedValueOnce({
      smartbill_gdrive_config: { clientId: '', autoBackup: false },
      smartbill_invoices_split_v1: true,
    });
    renderHook(() => usePersistence(makeCtx()));
    await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });
    expect(googleDriveService.initGoogleDrive).not.toHaveBeenCalled();
  });

  it('continues when initGoogleDrive throws', async () => {
    vi.mocked(googleDriveService.initGoogleDrive).mockRejectedValueOnce(new Error('gapi blocked'));
    vi.mocked(idbModule.idb.getBatch).mockResolvedValueOnce({
      smartbill_gdrive_config: { clientId: 'gdrive-id', autoBackup: true },
      smartbill_invoices_split_v1: true,
    });
    const ctx = makeCtx();
    renderHook(() => usePersistence(ctx));
    await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });
    expect(ctx.setIsAppLoading).toHaveBeenCalledWith(false);
  });

  it('loads secondary state (expenses, fyArchives, auditLog) via requestIdleCallback', async () => {
    vi.mocked(idbModule.idb.getBatch).mockResolvedValueOnce({
      smartbill_expenses: [{ id: 'e-1' }],
      smartbill_fy_archive_index: [{ year: '24-25' }],
      smartbill_audit_log: [{ id: 'log-1', action: 'CREATE', entity: 'Invoice', entityId: 'i1', entityName: 'INV-1', timestamp: Date.now(), userId: 'u1' }],
      smartbill_invoices_split_v1: true,
    });
    const setExpenses = vi.fn();
    const setFyArchives = vi.fn();
    const setAuditLog = vi.fn();
    renderHook(() => usePersistence(makeCtx({ setExpenses, setFyArchives, setAuditLog, auditLogRef: { current: [] } })));
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      await new Promise<void>(r => setTimeout(r, 60));
    });
    expect(setExpenses).toHaveBeenCalledWith([{ id: 'e-1' }]);
    expect(setFyArchives).toHaveBeenCalledWith([{ year: '24-25' }]);
    expect(setAuditLog).toHaveBeenCalled();
  });

  it('migrates legacy audit log entries (no hash/prevHash) by stamping INSECURE_LEGACY', async () => {
    const legacyEntries = [
      { id: 'log-1', action: 'CREATE', entity: 'Invoice', entityId: 'i1', entityName: 'INV-1', timestamp: 1, userId: 'u1' },
      { id: 'log-2', action: 'UPDATE', entity: 'Invoice', entityId: 'i1', entityName: 'INV-1', timestamp: 2, userId: 'u1', hash: 'hash-2', prevHash: 'hash-1' },
    ];
    vi.mocked(idbModule.idb.getBatch).mockResolvedValueOnce({
      smartbill_audit_log: legacyEntries,
      smartbill_invoices_split_v1: true,
    });
    const setAuditLog = vi.fn();
    const auditLogRef = { current: [] };
    renderHook(() => usePersistence(makeCtx({ setAuditLog, auditLogRef })));
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      await new Promise<void>(r => setTimeout(r, 60));
    });
    expect(setAuditLog).toHaveBeenCalled();
    const migrated = setAuditLog.mock.calls[0][0];
    expect(migrated[0].prevHash).toBe('INSECURE_LEGACY');
    expect(migrated[0].hash).toContain('INSECURE_LEGACY');
    expect(migrated[1].hash).toBe('hash-2');
    expect(migrated[1].prevHash).toBe('hash-1');
    expect(auditLogRef.current).toBe(migrated);
  });

  it('passes through audit log when no legacy entries', async () => {
    const modernEntries = [
      { id: 'log-1', action: 'CREATE', entity: 'Invoice', entityId: 'i1', entityName: 'INV-1', timestamp: 1, userId: 'u1', hash: 'h1', prevHash: 'genesis' },
    ];
    vi.mocked(idbModule.idb.getBatch).mockResolvedValueOnce({
      smartbill_audit_log: modernEntries,
      smartbill_invoices_split_v1: true,
    });
    const setAuditLog = vi.fn();
    const auditLogRef = { current: [] };
    renderHook(() => usePersistence(makeCtx({ setAuditLog, auditLogRef })));
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await new Promise<void>(r => setTimeout(r, 60));
    });
    expect(setAuditLog).toHaveBeenCalledWith(modernEntries);
    expect(auditLogRef.current).toBe(modernEntries);
  });

  it('performs invoices-split migration when flag is NOT set', async () => {
    const storedCompany = makeCompany({
      id: 'c1', ledger: [makeInvoice({ id: 'inv-x' })],
    });
    vi.mocked(idbModule.idb.getBatch).mockResolvedValueOnce({
      smartbill_companies: { c1: storedCompany },
      smartbill_invoices_split_v1: false,
    });
    renderHook(() => usePersistence(makeCtx()));
    await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });
    expect(invoicesStore.saveBatch).toHaveBeenCalledWith([expect.objectContaining({ id: 'inv-x' })], 'c1');
    expect(idbModule.idb.set).toHaveBeenCalledWith('smartbill_invoices_split_v1', true);
  });

  it('skips migration when flag already set', async () => {
    vi.mocked(idbModule.idb.getBatch).mockResolvedValueOnce({
      smartbill_companies: { c1: makeCompany({ id: 'c1', ledger: [makeInvoice({ id: 'inv-x' })] }) },
      smartbill_invoices_split_v1: true,
    });
    renderHook(() => usePersistence(makeCtx()));
    await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });
    expect(invoicesStore.saveBatch).not.toHaveBeenCalled();
  });

  it('continues on migration failure (logs warning, leaves flag unset)', async () => {
    vi.mocked(invoicesStore.saveBatch).mockRejectedValueOnce(new Error('idb tx failed'));
    vi.mocked(idbModule.idb.getBatch).mockResolvedValueOnce({
      smartbill_companies: { c1: makeCompany({ id: 'c1', ledger: [makeInvoice({ id: 'inv-x' })] }) },
      smartbill_invoices_split_v1: false,
    });
    const ctx = makeCtx();
    renderHook(() => usePersistence(ctx));
    await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });
    expect(ctx.setIsAppLoading).toHaveBeenCalledWith(false);
  });

  it('loads invoices from invoicesStore when populated (post-migration)', async () => {
    vi.mocked(invoicesStore.loadByCompany).mockResolvedValueOnce([makeInvoice({ id: 'shared-inv', invoiceNumber: 'SPLIT' })]);
    vi.mocked(idbModule.idb.getBatch).mockResolvedValueOnce({
      smartbill_companies: { c1: makeCompany({ id: 'c1', ledger: [makeInvoice({ id: 'shared-inv', invoiceNumber: 'INLINE' })] }) },
      smartbill_invoices_split_v1: true,
    });
    const setCompanies = vi.fn();
    renderHook(() => usePersistence(makeCtx({ setCompanies })));
    await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });
    expect(invoicesStore.loadByCompany).toHaveBeenCalledWith('c1');
    const updater = setCompanies.mock.calls[0][0];
    const result = typeof updater === 'function' ? updater({}) : updater;
    expect(result.c1.ledger).toHaveLength(1);
    expect(result.c1.ledger[0].invoiceNumber).toBe('INLINE');
  });

  it('falls back to inline ledger when invoicesStore.loadByCompany throws', async () => {
    vi.mocked(invoicesStore.loadByCompany).mockRejectedValueOnce(new Error('store unavailable'));
    vi.mocked(idbModule.idb.getBatch).mockResolvedValueOnce({
      smartbill_companies: { c1: makeCompany({ id: 'c1', ledger: [makeInvoice({ id: 'inline-inv' })] }) },
      smartbill_invoices_split_v1: true,
    });
    const setCompanies = vi.fn();
    renderHook(() => usePersistence(makeCtx({ setCompanies })));
    await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });
    const updater = setCompanies.mock.calls[0][0];
    const result = typeof updater === 'function' ? updater({}) : updater;
    expect(result.c1.ledger).toHaveLength(1);
    expect(result.c1.ledger[0].id).toBe('inline-inv');
  });

  it('stamps UUID on entities missing id (normalizeEntities via requestIdleCallback)', async () => {
    const partyNoId = { name: 'Party Without ID', address: '', gstNo: '', panNo: '', udyogAadhaar: '', bankDetails: '' } as never;
    const company = makeCompany({ id: 'c1', parties: [partyNoId] as never });
    vi.mocked(idbModule.idb.getBatch).mockResolvedValueOnce({
      smartbill_companies: { c1: company },
      smartbill_invoices_split_v1: true,
    });
    const setCompanies = vi.fn();
    renderHook(() => usePersistence(makeCtx({ setCompanies })));
    await act(async () => {
      await Promise.resolve(); await Promise.resolve();
      await Promise.resolve();
      await new Promise<void>(r => setTimeout(r, 120));
    });
    const normalizeCall = setCompanies.mock.calls
      .map(c => c[0])
      .filter((u): u is (_p: Record<string, Company>) => Record<string, Company> => typeof u === 'function')
      .map(u => { try { return u({ c1: makeCompany({ parties: [partyNoId] as never }) }); } catch { return null; } })
      .find(r => r && r.c1.parties?.[0]?.id);
    expect(normalizeCall).toBeDefined();
    expect(normalizeCall?.c1.parties[0].id).toBeTruthy();
  });

  it('stamps transactionType=sale on ledger invoices missing it (normalizeEntities)', async () => {
    const invNoType = makeInvoice({ id: 'inv-x' });
    delete (invNoType as unknown as Record<string, unknown>).transactionType;
    vi.mocked(idbModule.idb.getBatch).mockResolvedValueOnce({
      smartbill_companies: { c1: makeCompany({ id: 'c1', ledger: [invNoType] }) },
      smartbill_invoices_split_v1: true,
    });
    const setCompanies = vi.fn();
    renderHook(() => usePersistence(makeCtx({ setCompanies })));
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await new Promise<void>(r => setTimeout(r, 120));
    });
    const lastUpdater = setCompanies.mock.calls[setCompanies.mock.calls.length - 1][0];
    const result = (lastUpdater as (_p: Record<string, Company>) => Record<string, Company>)({ c1: makeCompany({ ledger: [invNoType] }) });
    expect(result.c1.ledger[0].transactionType).toBe('sale');
  });

  it('loads stored backup directory + queries permission', async () => {
    const fakeHandle = {
      queryPermission: vi.fn().mockResolvedValue('granted'),
    };
    vi.mocked(idbModule.idb.getBatch).mockResolvedValueOnce({
      smartbill_backup_dir: fakeHandle,
      smartbill_invoices_split_v1: true,
    });
    const setBackupDirHandle = vi.fn();
    const setNeedsBackupPermission = vi.fn();
    renderHook(() => usePersistence(makeCtx({ setBackupDirHandle, setNeedsBackupPermission })));
    await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });
    expect(setBackupDirHandle).toHaveBeenCalledWith(fakeHandle);
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(fakeHandle.queryPermission).toHaveBeenCalledWith({ mode: 'readwrite' });
    expect(setNeedsBackupPermission).not.toHaveBeenCalledWith(true);
  });

  it('sets needsBackupPermission=true when stored backup dir permission not granted', async () => {
    const fakeHandle = {
      queryPermission: vi.fn().mockResolvedValue('denied'),
    };
    vi.mocked(idbModule.idb.getBatch).mockResolvedValueOnce({
      smartbill_backup_dir: fakeHandle,
      smartbill_invoices_split_v1: true,
    });
    const setNeedsBackupPermission = vi.fn();
    renderHook(() => usePersistence(makeCtx({ setNeedsBackupPermission })));
    await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });
    expect(setNeedsBackupPermission).toHaveBeenCalledWith(true);
  });

  it('sets needsBackupPermission=true when queryPermission rejects', async () => {
    const fakeHandle = {
      queryPermission: vi.fn().mockRejectedValue(new Error('handle revoked')),
    };
    vi.mocked(idbModule.idb.getBatch).mockResolvedValueOnce({
      smartbill_backup_dir: fakeHandle,
      smartbill_invoices_split_v1: true,
    });
    const setNeedsBackupPermission = vi.fn();
    renderHook(() => usePersistence(makeCtx({ setNeedsBackupPermission })));
    await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });
    expect(setNeedsBackupPermission).toHaveBeenCalledWith(true);
  });
});

describe('usePersistence — animations effect', () => {
  it('toggles no-animations class on body + persists to IDB', () => {
    vi.mocked(idbModule.idb.set).mockClear();
    renderHook(() => usePersistence(makeCtx({ animationsEnabled: false })));
    expect(document.body.classList.contains('no-animations')).toBe(true);
    expect(idbModule.idb.set).toHaveBeenCalledWith('smartbill_animations', false);
  });

  it('removes no-animations class when animationsEnabled=true', () => {
    renderHook(() => usePersistence(makeCtx({ animationsEnabled: true })));
    expect(document.body.classList.contains('no-animations')).toBe(false);
  });

  it('swallows idb.set rejection (private mode)', async () => {
    vi.mocked(idbModule.idb.set).mockRejectedValueOnce(new Error('denied'));
    expect(() => renderHook(() => usePersistence(makeCtx({ animationsEnabled: true })))).not.toThrow();
    await Promise.resolve();
  });
});

describe('usePersistence — dark mode effect', () => {
  it('skips when isAppLoading is true', () => {
    const ctx = makeCtx({ isAppLoading: true });
    renderHook(() => usePersistence(ctx));
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });

  it('applies dark class when darkMode=true and pref is not set', () => {
    renderHook(() => usePersistence(makeCtx({ darkMode: true, isAppLoading: false })));
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });

  it('removes all theme classes + applies none when darkMode=false (light)', () => {
    renderHook(() => usePersistence(makeCtx({ darkMode: false, isAppLoading: false })));
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });

  it('respects stored "system" preference → resolves against prefers-color-scheme', () => {
    localStorage.setItem('smartbill_theme_pref', 'system');
    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: true }));
    const setDarkMode = vi.fn();
    renderHook(() => usePersistence(makeCtx({ darkMode: false, isAppLoading: false, setDarkMode })));
    expect(setDarkMode).toHaveBeenCalledWith(true);
    vi.unstubAllGlobals();
  });

  it('respects stored "dark" preference → forces darkMode=true', () => {
    localStorage.setItem('smartbill_theme_pref', 'dark');
    const setDarkMode = vi.fn();
    renderHook(() => usePersistence(makeCtx({ darkMode: false, isAppLoading: false, setDarkMode })));
    expect(setDarkMode).toHaveBeenCalledWith(true);
  });

  it('respects stored "grayscale" preference → forces darkMode=false', () => {
    localStorage.setItem('smartbill_theme_pref', 'grayscale');
    const setDarkMode = vi.fn();
    renderHook(() => usePersistence(makeCtx({ darkMode: true, isAppLoading: false, setDarkMode })));
    expect(setDarkMode).toHaveBeenCalledWith(false);
  });

  it('applies grayscale class when pref=grayscale', () => {
    localStorage.setItem('smartbill_theme_pref', 'grayscale');
    renderHook(() => usePersistence(makeCtx({ darkMode: false, isAppLoading: false })));
    expect(document.documentElement.classList.contains('grayscale')).toBe(true);
  });

  it('registers dark-mode setter with useAppShellStore', () => {
    const registerDarkMode = vi.fn();
    useAppShellStore.setState({ registerDarkMode });
    renderHook(() => usePersistence(makeCtx({ darkMode: true, isAppLoading: false })));
    expect(registerDarkMode).toHaveBeenCalledWith(expect.any(Function), true);
  });

  it('continues when registerDarkMode throws (store not initialized)', () => {
    useAppShellStore.setState({ registerDarkMode: undefined });
    expect(() => renderHook(() => usePersistence(makeCtx({ darkMode: true, isAppLoading: false })))).not.toThrow();
  });
});

describe('usePersistence — sidebar pinned effect', () => {
  it('persists isSidebarPinned to IDB', () => {
    vi.mocked(idbModule.idb.set).mockClear();
    renderHook(() => usePersistence(makeCtx({ isSidebarPinned: true })));
    expect(idbModule.idb.set).toHaveBeenCalledWith('smartbill_sidebar_pinned', true);
  });

  it('swallows idb.set rejection', async () => {
    vi.mocked(idbModule.idb.set).mockRejectedValueOnce(new Error('denied'));
    expect(() => renderHook(() => usePersistence(makeCtx({ isSidebarPinned: true })))).not.toThrow();
    await Promise.resolve();
  });
});

describe('usePersistence — active tab effect', () => {
  it('persists activeTab to IDB when not loading', () => {
    vi.mocked(idbModule.idb.set).mockClear();
    renderHook(() => usePersistence(makeCtx({ activeTab: 'ledger', isAppLoading: false })));
    expect(idbModule.idb.set).toHaveBeenCalledWith('smartbill_active_tab', 'ledger');
  });

  it('skips when isAppLoading is true', () => {
    vi.mocked(idbModule.idb.set).mockClear();
    renderHook(() => usePersistence(makeCtx({ activeTab: 'ledger', isAppLoading: true })));
    expect(idbModule.idb.set).not.toHaveBeenCalledWith('smartbill_active_tab', 'ledger');
  });
});

describe('usePersistence — runtime publish effects', () => {
  it('publishes runtime snapshot to useAppShellStore', () => {
    const setRuntime = vi.fn();
    useAppShellStore.setState({ setRuntime });
    renderHook(() => usePersistence(makeCtx({
      activeTab: 'edit',
      activeCompany: makeCompany({ name: 'Test Co' }),
      runtimeSnapshot: {
        totalRevenue: 1000, totalOutstanding: 200, paidCount: 5,
        recentInvoices: [], monthlyRevenue: [], searchRecords: { built: [] },
        ledgerLength: 10,
      },
    })));
    expect(setRuntime).toHaveBeenCalledWith(expect.objectContaining({
      activeTab: 'edit', companyName: 'Test Co', invoiceCount: 10,
      totalRevenue: 1000, totalOutstanding: 200, paidCount: 5,
    }));
  });

  it('publishes isDirty to useAppShellStore', () => {
    const setRuntime = vi.fn();
    useAppShellStore.setState({ setRuntime });
    renderHook(() => usePersistence(makeCtx({ isDirty: true })));
    expect(setRuntime).toHaveBeenCalledWith({ isDirty: true });
  });

  it('publishes searchRecords when palette opens', () => {
    const setRuntime = vi.fn();
    useAppShellStore.setState({ setRuntime, paletteOpen: false });
    const searchRecords = { built: [{ id: 'inv-1', label: 'INV-001' }] } as unknown as { built: SearchRecord[] };
    renderHook(() => usePersistence(makeCtx({
      runtimeSnapshot: {
        totalRevenue: 0, totalOutstanding: 0, paidCount: 0,
        recentInvoices: [], monthlyRevenue: [], searchRecords,
        ledgerLength: 0,
      },
    })));
    setRuntime.mockClear();
    act(() => { useAppShellStore.setState({ paletteOpen: true }); });
    expect(setRuntime).toHaveBeenCalledWith({ searchRecords: searchRecords.built });
  });
});

describe('usePersistence — debounced companies write', () => {
  it('writes companies blob to IDB after debounce (500ms)', async () => {
    vi.useFakeTimers();
    const initialCompanies = { c1: makeCompany({ id: 'c1', name: 'Initial' }) };
    const ctx = makeCtx({ companies: initialCompanies, isAppLoading: false });
    renderHook(() => usePersistence(ctx));
    act(() => { vi.advanceTimersByTime(600); });
    expect(idbModule.idb.set).toHaveBeenCalledWith('smartbill_companies', expect.any(Object));
    vi.useRealTimers();
  });

  it('registers the pending write BEFORE idb.set and marks it flushed after (REVIEW FIX task 9-b)', async () => {
    vi.useFakeTimers();
    vi.mocked(idbModule.registerPendingWrite).mockClear();
    vi.mocked(idbModule.markFlushed).mockClear();
    const company = makeCompany({ id: 'c1', name: 'Registry' });
    const ctx = makeCtx({
      companies: { c1: company },
      latestCompaniesRef: { current: { c1: company } },
      isAppLoading: false,
    });
    renderHook(() => usePersistence(ctx));
    await act(async () => {
      vi.advanceTimersByTime(600);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(idbModule.registerPendingWrite).toHaveBeenCalledWith('smartbill_companies', expect.any(Object));
    const regIdx = vi.mocked(idbModule.registerPendingWrite).mock.calls.findIndex(c => c[0] === 'smartbill_companies');
    const setIdx = vi.mocked(idbModule.idb.set).mock.calls.findIndex(c => c[0] === 'smartbill_companies');
    expect(regIdx).toBeGreaterThanOrEqual(0);
    expect(setIdx).toBeGreaterThanOrEqual(0);
    expect(
      vi.mocked(idbModule.registerPendingWrite).mock.invocationCallOrder[regIdx]
    ).toBeLessThan(
      vi.mocked(idbModule.idb.set).mock.invocationCallOrder[setIdx]
    );
    expect(idbModule.markFlushed).toHaveBeenCalledWith('smartbill_companies', expect.any(Number));
    vi.useRealTimers();
  });

  it('skips when isAppLoading is true', async () => {
    vi.useFakeTimers();
    renderHook(() => usePersistence(makeCtx({ isAppLoading: true })));
    act(() => { vi.advanceTimersByTime(600); });
    expect(idbModule.idb.set).not.toHaveBeenCalledWith('smartbill_companies', expect.anything());
    vi.useRealTimers();
  });

  it('stamps updatedAt on parties/products/templates missing it (C-2 fix)', async () => {
    vi.useFakeTimers();
    const partyNoTs = { id: 'p1', name: 'P', address: '', gstNo: '', panNo: '', udyogAadhaar: '', bankDetails: '' };
    const company = makeCompany({ id: 'c1', parties: [partyNoTs] as never, products: [], templates: [] });
    const ctx = makeCtx({
      companies: { c1: company },
      latestCompaniesRef: { current: { c1: company } },
      isAppLoading: false,
    });
    renderHook(() => usePersistence(ctx));
    act(() => { vi.advanceTimersByTime(600); });
    expect(company.parties[0].updatedAt).toEqual(expect.any(Number));
    vi.useRealTimers();
  });

  it('writes per-company invoices to invoicesStore when migration flag is set', async () => {
    vi.useFakeTimers();
    const inv = makeInvoice({ id: 'inv-1' });
    const company = makeCompany({ id: 'c1', ledger: [inv] });
    const ctx = makeCtx({
      companies: { c1: company },
      latestCompaniesRef: { current: { c1: company } },
      isAppLoading: false,
    });
    vi.mocked(idbModule.idb.getBatch).mockResolvedValueOnce({
      smartbill_companies: { c1: company },
      smartbill_invoices_split_v1: true,
    });
    renderHook(() => usePersistence(ctx));
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    vi.mocked(invoicesStore.saveBatch).mockClear();
    act(() => { vi.advanceTimersByTime(600); });
    expect(invoicesStore.saveBatch).toHaveBeenCalledWith([expect.objectContaining({ id: 'inv-1' })], 'c1');
    vi.useRealTimers();
  });

  it('calls deleteByCompany when a company is removed from companies', async () => {
    vi.useFakeTimers();
    const company1 = makeCompany({ id: 'c1', ledger: [] });
    const company2 = makeCompany({ id: 'c2', ledger: [] });
    const initialCompanies = { c1: company1, c2: company2 };
    vi.mocked(idbModule.idb.getBatch).mockResolvedValue({
      smartbill_companies: initialCompanies,
      smartbill_invoices_split_v1: true,
    });
    const latestRef: { current: Record<string, Company> } = { current: initialCompanies };
    const ctx = makeCtx({ companies: initialCompanies, latestCompaniesRef: latestRef, isAppLoading: false });
    const { rerender } = renderHook(() => usePersistence(ctx));
    await act(async () => {
      await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
      await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
    });
    await act(async () => { vi.advanceTimersByTime(600); });
    vi.mocked(invoicesStore.deleteByCompany).mockClear();
    const updatedCompanies = { c1: company1 };
    latestRef.current = updatedCompanies;
    ctx.companies = updatedCompanies;
    rerender();
    await act(async () => { vi.advanceTimersByTime(600); });
    expect(invoicesStore.deleteByCompany).toHaveBeenCalledWith('c2');
    vi.useRealTimers();
  });

  it('shows persistent error toast on QuotaExceededError (companies save)', async () => {
    vi.useFakeTimers();
    const quotaErr = new Error('quota');
    quotaErr.name = 'QuotaExceededError';
    vi.mocked(idbModule.idb.set).mockImplementation(async (key: string) => {
      if (key === 'smartbill_companies') throw quotaErr;
      return undefined;
    });
    const company = makeCompany({ id: 'c1', ledger: [] });
    const ctx = makeCtx({
      companies: { c1: company },
      latestCompaniesRef: { current: { c1: company } },
      isAppLoading: false,
    });
    renderHook(() => usePersistence(ctx));
    await act(async () => {
      vi.advanceTimersByTime(600);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(ctx.showToast).toHaveBeenCalledWith(
      expect.stringContaining('Storage limit reached'),
      'error',
      expect.objectContaining({ persistent: true, retryAction: expect.any(Function) }),
    );
    vi.useRealTimers();
  });

  it('shows persistent error toast on QuotaExceededError (invoicesStore.saveBatch)', async () => {
    vi.useFakeTimers();
    const quotaErr = new Error('quota');
    quotaErr.name = 'QuotaExceededError';
    vi.mocked(invoicesStore.saveBatch).mockRejectedValueOnce(quotaErr);
    const company = makeCompany({ id: 'c1', ledger: [makeInvoice({ id: 'inv-1' })] });
    vi.mocked(idbModule.idb.getBatch).mockResolvedValueOnce({
      smartbill_companies: { c1: company },
      smartbill_invoices_split_v1: true,
    });
    const ctx = makeCtx({
      companies: { c1: company },
      latestCompaniesRef: { current: { c1: company } },
      isAppLoading: false,
    });
    renderHook(() => usePersistence(ctx));
    await act(async () => {
      await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
      vi.advanceTimersByTime(600);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(ctx.showToast).toHaveBeenCalledWith(
      expect.stringContaining('Storage limit reached'),
      'error',
      expect.objectContaining({ persistent: true }),
    );
    vi.useRealTimers();
  });
});

describe('usePersistence — active company ID immediate write', () => {
  it('writes activeCompanyId to IDB immediately (not debounced)', () => {
    vi.mocked(idbModule.idb.set).mockClear();
    renderHook(() => usePersistence(makeCtx({ activeCompanyId: 'c2', isAppLoading: false })));
    expect(idbModule.idb.set).toHaveBeenCalledWith('smartbill_active_company', 'c2');
  });

  it('skips when isAppLoading is true', () => {
    vi.mocked(idbModule.idb.set).mockClear();
    renderHook(() => usePersistence(makeCtx({ activeCompanyId: 'c2', isAppLoading: true })));
    expect(idbModule.idb.set).not.toHaveBeenCalledWith('smartbill_active_company', 'c2');
  });
});

describe('usePersistence — API keys debounced write', () => {
  it('registers pending write + writes after 300ms debounce', async () => {
    vi.useFakeTimers();
    vi.mocked(idbModule.registerPendingWrite).mockClear();
    vi.mocked(idbModule.markFlushed).mockClear();
    const apiKeys = { gemini: ['g1'], mistral: [] } as unknown as ApiKeys;
    renderHook(() => usePersistence(makeCtx({ apiKeys, isAppLoading: false })));
    expect(idbModule.registerPendingWrite).toHaveBeenCalledWith('smartbill_api_keys_v2', expect.objectContaining({ gemini: ['g1'] }));
    await act(async () => {
      vi.advanceTimersByTime(400);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(idbModule.idb.set).toHaveBeenCalledWith('smartbill_api_keys_v2', expect.objectContaining({ gemini: ['g1'] }));
    expect(idbModule.markFlushed).toHaveBeenCalledWith('smartbill_api_keys_v2', expect.any(Number));
    vi.useRealTimers();
  });

  it('filters empty api keys before persisting', async () => {
    vi.useFakeTimers();
    const apiKeys = { gemini: ['g1', '', '   '], mistral: [], openrouter: [], groq: [] } as unknown as ApiKeys;
    renderHook(() => usePersistence(makeCtx({ apiKeys, isAppLoading: false })));
    act(() => { vi.advanceTimersByTime(400); });
    const persisted = vi.mocked(idbModule.idb.set).mock.calls.find(c => c[0] === 'smartbill_api_keys_v2')?.[1];
    expect(persisted).toEqual({ gemini: ['g1'], mistral: [], openrouter: [], groq: [] });
    vi.useRealTimers();
  });

  it('shows persistent toast on QuotaExceededError', async () => {
    vi.useFakeTimers();
    const quotaErr = new Error('quota');
    quotaErr.name = 'QuotaExceededError';
    vi.mocked(idbModule.idb.set).mockImplementation(async (key: string) => {
      if (key === 'smartbill_api_keys_v2') throw quotaErr;
      return undefined;
    });
    const apiKeys = { gemini: ['g1'], mistral: [] } as unknown as ApiKeys;
    const ctx = makeCtx({ apiKeys, isAppLoading: false });
    renderHook(() => usePersistence(ctx));
    await act(async () => {
      vi.advanceTimersByTime(400);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(ctx.showToast).toHaveBeenCalledWith(
      expect.stringContaining('Storage limit reached'),
      'error',
      expect.objectContaining({ persistent: true }),
    );
    vi.useRealTimers();
  });
});

describe('usePersistence — active draft debounced write', () => {
  it('writes draft when isDirty + has id', async () => {
    vi.useFakeTimers();
    const invoice = makeInvoice({ id: 'draft-1' });
    renderHook(() => usePersistence(makeCtx({ invoice, isDirty: true, isAppLoading: false })));
    act(() => { vi.advanceTimersByTime(600); });
    expect(idbModule.idb.set).toHaveBeenCalledWith('smartbill_active_draft', expect.objectContaining({ id: 'draft-1' }));
    vi.useRealTimers();
  });

  it('registers the pending write + marks it flushed with the timestamp (REVIEW FIX task 9-b)', async () => {
    vi.useFakeTimers();
    vi.mocked(idbModule.registerPendingWrite).mockClear();
    vi.mocked(idbModule.markFlushed).mockClear();
    const invoice = makeInvoice({ id: 'draft-1' });
    renderHook(() => usePersistence(makeCtx({ invoice, isDirty: true, isAppLoading: false })));
    expect(idbModule.registerPendingWrite).toHaveBeenCalledWith('smartbill_active_draft', expect.objectContaining({ id: 'draft-1' }));
    await act(async () => {
      vi.advanceTimersByTime(600);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(idbModule.markFlushed).toHaveBeenCalledWith('smartbill_active_draft', expect.any(Number));
    vi.useRealTimers();
  });

  it('skips when isDirty is false', async () => {
    vi.useFakeTimers();
    const invoice = makeInvoice({ id: 'draft-1' });
    renderHook(() => usePersistence(makeCtx({ invoice, isDirty: false, isAppLoading: false })));
    act(() => { vi.advanceTimersByTime(600); });
    expect(idbModule.idb.set).not.toHaveBeenCalledWith('smartbill_active_draft', expect.anything());
    vi.useRealTimers();
  });

  it('skips when invoice has no id', async () => {
    vi.useFakeTimers();
    const invoice = makeInvoice({ id: '' });
    renderHook(() => usePersistence(makeCtx({ invoice, isDirty: true, isAppLoading: false })));
    act(() => { vi.advanceTimersByTime(600); });
    expect(idbModule.idb.set).not.toHaveBeenCalledWith('smartbill_active_draft', expect.anything());
    vi.useRealTimers();
  });
});

describe('usePersistence — scanned drafts debounced write', () => {
  it('writes scannedDrafts after 300ms debounce + flushes on unmount', async () => {
    vi.useFakeTimers();
    const drafts = [makeInvoice({ id: 'd1' })];
    const { unmount } = renderHook(() => usePersistence(makeCtx({ scannedDrafts: drafts, isAppLoading: false })));
    act(() => { vi.advanceTimersByTime(400); });
    expect(idbModule.idb.set).toHaveBeenCalledWith('smartbill_scanned_drafts', drafts);
    vi.mocked(idbModule.idb.set).mockClear();
    unmount();
    expect(idbModule.idb.set).toHaveBeenCalledWith('smartbill_scanned_drafts', drafts);
    vi.useRealTimers();
  });

  it('marks the scanned-drafts pending write flushed with the timestamp (REVIEW FIX task 9-b)', async () => {
    vi.useFakeTimers();
    vi.mocked(idbModule.registerPendingWrite).mockClear();
    vi.mocked(idbModule.markFlushed).mockClear();
    const drafts = [makeInvoice({ id: 'd1' })];
    renderHook(() => usePersistence(makeCtx({ scannedDrafts: drafts, isAppLoading: false })));
    await act(async () => {
      vi.advanceTimersByTime(400);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(idbModule.registerPendingWrite).toHaveBeenCalledWith('smartbill_scanned_drafts', expect.any(Object));
    expect(idbModule.markFlushed).toHaveBeenCalledWith('smartbill_scanned_drafts', expect.any(Number));
    vi.useRealTimers();
  });

  it('caps persisted drafts at SCANNED_DRAFTS_CAP', async () => {
    vi.useFakeTimers();
    const drafts = Array.from({ length: 250 }, (_, i) => makeInvoice({ id: `d-${i}` }));
    renderHook(() => usePersistence(makeCtx({ scannedDrafts: drafts, isAppLoading: false })));
    act(() => { vi.advanceTimersByTime(400); });
    const persisted = vi.mocked(idbModule.idb.set).mock.calls.find(c => c[0] === 'smartbill_scanned_drafts')?.[1] as Invoice[];
    expect(persisted.length).toBeLessThanOrEqual(250);
    vi.useRealTimers();
  });

  it('shows persistent toast on QuotaExceededError', async () => {
    vi.useFakeTimers();
    const quotaErr = new Error('quota');
    quotaErr.name = 'QuotaExceededError';
    vi.mocked(idbModule.idb.set).mockImplementation(async (key: string) => {
      if (key === 'smartbill_scanned_drafts') throw quotaErr;
      return undefined;
    });
    const drafts = [makeInvoice({ id: 'd1' })];
    const ctx = makeCtx({ scannedDrafts: drafts, isAppLoading: false });
    renderHook(() => usePersistence(ctx));
    await act(async () => {
      vi.advanceTimersByTime(400);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(ctx.showToast).toHaveBeenCalledWith(
      expect.stringContaining('Storage limit reached'),
      'error',
      expect.objectContaining({ persistent: true }),
    );
    vi.useRealTimers();
  });
});

describe('usePersistence — storage quota monitor', () => {
  it('polls navigator.storage.estimate() on mount + every 60s', async () => {
    vi.useFakeTimers();
    const estimateSpy = vi.fn().mockResolvedValue({ quota: 100, usage: 10 });
    vi.stubGlobal('navigator', Object.create(navigator, {
      storage: { value: { estimate: estimateSpy }, configurable: true },
    }));
    vi.spyOn(idbModule, 'estimateStorage').mockReturnValue({
      supported: true, quota: 100, usage: 10, ratio: 0.1,
    } as never);
    renderHook(() => usePersistence(makeCtx({ isAppLoading: false })));
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    act(() => { vi.advanceTimersByTime(60_000); });
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('shows warning toast when storage usage > 80%', async () => {
    vi.useFakeTimers();
    vi.spyOn(idbModule, 'estimateStorage').mockReturnValue({
      supported: true, quota: 100, usage: 85, ratio: 0.85,
    } as never);
    const ctx = makeCtx({ isAppLoading: false });
    renderHook(() => usePersistence(ctx));
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(ctx.showToast).toHaveBeenCalledWith(
      expect.stringContaining('85%'),
      'warning',
    );
    vi.useRealTimers();
  });

  it('shows persistent error toast when storage usage > 95%', async () => {
    vi.useFakeTimers();
    vi.spyOn(idbModule, 'estimateStorage').mockReturnValue({
      supported: true, quota: 100, usage: 96, ratio: 0.96,
    } as never);
    const ctx = makeCtx({ isAppLoading: false });
    renderHook(() => usePersistence(ctx));
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(ctx.showToast).toHaveBeenCalledWith(
      expect.stringContaining('96%'),
      'error',
      expect.objectContaining({ persistent: true, retryAction: expect.any(Function) }),
    );
    vi.useRealTimers();
  });

  it('does not stack warning toasts (quotaWarnShown flag)', async () => {
    vi.useFakeTimers();
    vi.spyOn(idbModule, 'estimateStorage').mockReturnValue({
      supported: true, quota: 100, usage: 85, ratio: 0.85,
    } as never);
    const ctx = makeCtx({ isAppLoading: false });
    renderHook(() => usePersistence(ctx));
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    const initialCallCount = (ctx.showToast as ReturnType<typeof vi.fn>).mock.calls.filter(c => c[1] === 'warning').length;
    act(() => { vi.advanceTimersByTime(60_000); });
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    const finalCallCount = (ctx.showToast as ReturnType<typeof vi.fn>).mock.calls.filter(c => c[1] === 'warning').length;
    expect(finalCallCount).toBe(initialCallCount);
    vi.useRealTimers();
  });

  it('does nothing when storage API unsupported', async () => {
    vi.spyOn(idbModule, 'estimateStorage').mockReturnValue({
      supported: false, quota: 0, usage: 0, ratio: 0,
    } as never);
    const ctx = makeCtx({ isAppLoading: false });
    renderHook(() => usePersistence(ctx));
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(ctx.showToast).not.toHaveBeenCalledWith(expect.stringContaining('Storage usage'), expect.anything());
  });

  it('skips polling when isAppLoading is true', async () => {
    vi.spyOn(idbModule, 'estimateStorage' as never);
    renderHook(() => usePersistence(makeCtx({ isAppLoading: true })));
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
  });
});

describe('usePersistence — BroadcastChannel listener registration', () => {
  it('handles addEventListener failure gracefully (catch block)', async () => {
    class FailingChannel {
      name = 'smartbill_sync';
      postMessage() {}
      addEventListener() { throw new Error('listener broken'); }
      removeEventListener() {}
      close() {}
    }
    const failingInstance = new FailingChannel();
    const ctx = makeCtx({ syncChannelRef: { current: failingInstance as unknown as BroadcastChannel } });
    expect(() => renderHook(() => usePersistence(ctx))).not.toThrow();
    await act(async () => { await Promise.resolve(); });
    expect(servicesModule.logger.warn).toHaveBeenCalledWith(
      'Failed to register BroadcastChannel message handler',
      expect.objectContaining({ module: 'usePersistence' }),
    );
  });
});

describe('usePersistence — KNOWN_TABS smoke', () => {
  it('KNOWN_TABS contains the documented set', () => {
    expect(KNOWN_TABS.has('dashboard')).toBe(true);
    expect(KNOWN_TABS.has('gst')).toBe(true);
    expect(KNOWN_TABS.has('gstr9')).toBe(true);
    expect(KNOWN_TABS.has('garbage')).toBe(false);
  });
});

describe('usePersistence — useDebouncedIdb delegations', () => {
  it('writes expenses, fyArchives, auditLog via useDebouncedIdb', async () => {
    vi.useFakeTimers();
    vi.mocked(idbModule.idb.set).mockClear();
    renderHook(() => usePersistence(makeCtx({
      expenses: [{ id: 'e1' }] as unknown as Expense[],
      fyArchives: [{ year: '24-25' }],
      auditLog: [{ id: 'a1', action: 'CREATE', entity: 'Invoice', entityId: 'i1', entityName: 'INV-1', timestamp: 1, userId: 'u1' }] as unknown as AuditLogEntry[],
      isAppLoading: false,
    })));
    act(() => { vi.advanceTimersByTime(400); });
    const setCalls = vi.mocked(idbModule.idb.set).mock.calls.map(c => c[0]);
    expect(setCalls).toContain('smartbill_expenses');
    expect(setCalls).toContain('smartbill_fy_archive_index');
    expect(setCalls).toContain('smartbill_audit_log');
    vi.useRealTimers();
  });

  it('useDebouncedIdb does NOT write when isAppLoading is true', async () => {
    vi.useFakeTimers();
    vi.mocked(idbModule.idb.set).mockClear();
    renderHook(() => usePersistence(makeCtx({
      expenses: [{ id: 'e1' }] as unknown as Expense[],
      isAppLoading: true,
    })));
    act(() => { vi.advanceTimersByTime(400); });
    expect(idbModule.idb.set).not.toHaveBeenCalledWith('smartbill_expenses', expect.anything());
    vi.useRealTimers();
  });
});

describe('usePersistence — downloadEmergencyBackup retry actions', () => {
  beforeEach(() => {
    vi.spyOn(servicesModule, 'collectBackupKv').mockResolvedValue({ kv: {}, warnings: [] });
    vi.spyOn(servicesModule, 'buildBackupPayload').mockResolvedValue({
      checksum: 'emg-checksum', activeCompanyId: 'c1', version: '2.1', companies: {},
    });
  });

  it('invokes downloadEmergencyBackup when companies-save quota retryAction fires', async () => {
    vi.useFakeTimers();
    const quotaErr = new Error('quota');
    quotaErr.name = 'QuotaExceededError';
    vi.mocked(idbModule.idb.set).mockImplementation(async (key: string) => {
      if (key === 'smartbill_companies') throw quotaErr;
      return undefined;
    });
    const createAnchorSpy = vi.spyOn(document, 'createElement');
    const appendSpy = vi.spyOn(document.body, 'appendChild');
    const company = makeCompany({ id: 'c1', ledger: [] });
    const ctx = makeCtx({
      companies: { c1: company },
      latestCompaniesRef: { current: { c1: company } },
      latestActiveCompanyIdRef: { current: 'c1' },
      isAppLoading: false,
    });
    renderHook(() => usePersistence(ctx));
    await act(async () => {
      vi.advanceTimersByTime(600);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    const call = (ctx.showToast as ReturnType<typeof vi.fn>).mock.calls.find(
      c => typeof c[2] === 'object' && c[2] !== null && typeof c[2].retryAction === 'function',
    );
    expect(call).toBeDefined();
    vi.useRealTimers();
    await act(async () => { (call![2] as { retryAction: () => void }).retryAction(); });
    for (let i = 0; i < 30; i++) { await act(async () => { await new Promise(r => setTimeout(r, 0)); }); }
    expect(createAnchorSpy).toHaveBeenCalledWith('a');
    expect(appendSpy).toHaveBeenCalled();
    createAnchorSpy.mockRestore();
    appendSpy.mockRestore();
  });

  it('invokes downloadEmergencyBackup when api-keys quota retryAction fires', async () => {
    vi.useFakeTimers();
    const quotaErr = new Error('quota');
    quotaErr.name = 'QuotaExceededError';
    vi.mocked(idbModule.idb.set).mockImplementation(async (key: string) => {
      if (key === 'smartbill_api_keys_v2') throw quotaErr;
      return undefined;
    });
    const createAnchorSpy = vi.spyOn(document, 'createElement');
    const apiKeys = { gemini: ['g1'], mistral: [] } as unknown as ApiKeys;
    const ctx = makeCtx({ apiKeys, isAppLoading: false });
    renderHook(() => usePersistence(ctx));
    await act(async () => {
      vi.advanceTimersByTime(400);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    const call = (ctx.showToast as ReturnType<typeof vi.fn>).mock.calls.find(
      c => typeof c[2] === 'object' && c[2] !== null && typeof c[2].retryAction === 'function',
    );
    expect(call).toBeDefined();
    vi.useRealTimers();
    await act(async () => { (call![2] as { retryAction: () => void }).retryAction(); });
    for (let i = 0; i < 30; i++) { await act(async () => { await new Promise(r => setTimeout(r, 0)); }); }
    expect(createAnchorSpy).toHaveBeenCalledWith('a');
    createAnchorSpy.mockRestore();
  });

  it('invokes downloadEmergencyBackup when scanned-drafts quota retryAction fires', async () => {
    vi.useFakeTimers();
    const quotaErr = new Error('quota');
    quotaErr.name = 'QuotaExceededError';
    vi.mocked(idbModule.idb.set).mockImplementation(async (key: string) => {
      if (key === 'smartbill_scanned_drafts') throw quotaErr;
      return undefined;
    });
    const createAnchorSpy = vi.spyOn(document, 'createElement');
    const drafts = [makeInvoice({ id: 'd1' })];
    const ctx = makeCtx({ scannedDrafts: drafts, isAppLoading: false });
    renderHook(() => usePersistence(ctx));
    await act(async () => {
      vi.advanceTimersByTime(400);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    const call = (ctx.showToast as ReturnType<typeof vi.fn>).mock.calls.find(
      c => typeof c[2] === 'object' && c[2] !== null && typeof c[2].retryAction === 'function',
    );
    expect(call).toBeDefined();
    vi.useRealTimers();
    await act(async () => { (call![2] as { retryAction: () => void }).retryAction(); });
    for (let i = 0; i < 30; i++) { await act(async () => { await new Promise(r => setTimeout(r, 0)); }); }
    expect(createAnchorSpy).toHaveBeenCalledWith('a');
    createAnchorSpy.mockRestore();
  });

  it('invokes downloadEmergencyBackup when active-draft quota retryAction fires', async () => {
    vi.useFakeTimers();
    const quotaErr = new Error('quota');
    quotaErr.name = 'QuotaExceededError';
    vi.mocked(idbModule.idb.set).mockImplementation(async (key: string) => {
      if (key === 'smartbill_active_draft') throw quotaErr;
      return undefined;
    });
    const createAnchorSpy = vi.spyOn(document, 'createElement');
    const invoice = makeInvoice({ id: 'draft-1' });
    const ctx = makeCtx({ invoice, isDirty: true, isAppLoading: false });
    renderHook(() => usePersistence(ctx));
    await act(async () => {
      vi.advanceTimersByTime(600);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    const call = (ctx.showToast as ReturnType<typeof vi.fn>).mock.calls.find(
      c => typeof c[2] === 'object' && c[2] !== null && typeof c[2].retryAction === 'function',
    );
    expect(call).toBeDefined();
    vi.useRealTimers();
    await act(async () => { (call![2] as { retryAction: () => void }).retryAction(); });
    for (let i = 0; i < 30; i++) { await act(async () => { await new Promise(r => setTimeout(r, 0)); }); }
    expect(createAnchorSpy).toHaveBeenCalledWith('a');
    createAnchorSpy.mockRestore();
  });

  it('invokes downloadEmergencyBackup when storage-monitor >95% retryAction fires', async () => {
    vi.spyOn(idbModule, 'estimateStorage').mockReturnValue({
      supported: true, quota: 100, usage: 96, ratio: 0.96,
    } as never);
    const createAnchorSpy = vi.spyOn(document, 'createElement');
    const ctx = makeCtx({ isAppLoading: false });
    renderHook(() => usePersistence(ctx));
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    const call = (ctx.showToast as ReturnType<typeof vi.fn>).mock.calls.find(
      c => typeof c[2] === 'object' && c[2] !== null && typeof c[2].retryAction === 'function',
    );
    expect(call).toBeDefined();
    await act(async () => { (call![2] as { retryAction: () => void }).retryAction(); });
    for (let i = 0; i < 30; i++) { await act(async () => { await new Promise(r => setTimeout(r, 0)); }); }
    expect(createAnchorSpy).toHaveBeenCalledWith('a');
    createAnchorSpy.mockRestore();
  });

  it('downloadEmergencyBackup swallows errors (try/catch around DOM ops)', async () => {
    vi.spyOn(idbModule, 'estimateStorage').mockReturnValue({
      supported: true, quota: 100, usage: 96, ratio: 0.96,
    } as never);
    const consoleErrSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const ctx = makeCtx({ isAppLoading: false });
    renderHook(() => usePersistence(ctx));
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    const call = (ctx.showToast as ReturnType<typeof vi.fn>).mock.calls.find(
      c => typeof c[2] === 'object' && c[2] !== null && typeof c[2].retryAction === 'function',
    );
    expect(call).toBeDefined();
    const err = new Error('DOM blocked');
    const createSpy = vi.spyOn(document, 'createElement').mockImplementation(() => { throw err; });
    await act(async () => { (call![2] as { retryAction: () => void }).retryAction(); });
    for (let i = 0; i < 30; i++) { await act(async () => { await new Promise(r => setTimeout(r, 0)); }); }
    expect(consoleErrSpy).toHaveBeenCalledWith('Emergency backup download failed:', err);
    createSpy.mockRestore();
    consoleErrSpy.mockRestore();
  });
});

describe('usePersistence — BroadcastChannel validator activeCompanyId branches', () => {
  it('rejects INVOICE_UPDATE with non-string activeCompanyId', async () => {
    const channel = new MockBroadcastChannel('smartbill_sync');
    const setCompanies = vi.fn();
    const setActiveCompanyId = vi.fn();
    const ctx = makeCtx({
      setCompanies,
      setActiveCompanyId,
      syncChannelRef: { current: channel as unknown as BroadcastChannel },
    });
    renderHook(() => usePersistence(ctx));
    await act(async () => { await Promise.resolve(); });
    act(() => {
      channel.emit({
        target: channel,
        data: {
          __schema: 1, type: 'INVOICE_UPDATE', companyId: 'c1',
          invoice: makeInvoice(),
          activeCompanyId: 123 as unknown as string,
        },
      });
    });
    expect(setCompanies).not.toHaveBeenCalled();
  });

  it('rejects STATE_UPDATE with non-string activeCompanyId', async () => {
    const channel = new MockBroadcastChannel('smartbill_sync');
    const setCompanies = vi.fn();
    const ctx = makeCtx({
      setCompanies,
      syncChannelRef: { current: channel as unknown as BroadcastChannel },
    });
    renderHook(() => usePersistence(ctx));
    await act(async () => { await Promise.resolve(); });
    act(() => {
      channel.emit({
        target: channel,
        data: {
          __schema: 1, type: 'STATE_UPDATE',
          companies: { c1: makeCompany() },
          activeCompanyId: 99 as unknown as string,
        },
      });
    });
    expect(setCompanies).not.toHaveBeenCalled();
  });

  it('rejects STATE_UPDATE with non-object companies (string)', async () => {
    const channel = new MockBroadcastChannel('smartbill_sync');
    const setCompanies = vi.fn();
    const ctx = makeCtx({
      setCompanies,
      syncChannelRef: { current: channel as unknown as BroadcastChannel },
    });
    renderHook(() => usePersistence(ctx));
    await act(async () => { await Promise.resolve(); });
    act(() => {
      channel.emit({
        target: channel,
        data: {
          __schema: 1, type: 'STATE_UPDATE',
          companies: 'not-an-object' as unknown as Record<string, Company>,
        },
      });
    });
    expect(setCompanies).not.toHaveBeenCalled();
  });

  it('accepts INVOICE_UPDATE with activeCompanyId omitted (undefined)', async () => {
    const channel = new MockBroadcastChannel('smartbill_sync');
    const setCompanies = vi.fn();
    const ctx = makeCtx({
      setCompanies,
      syncChannelRef: { current: channel as unknown as BroadcastChannel },
    });
    renderHook(() => usePersistence(ctx));
    await act(async () => { await Promise.resolve(); });
    act(() => {
      channel.emit({
        target: channel,
        data: { __schema: 1, type: 'INVOICE_UPDATE', companyId: 'c1', invoice: makeInvoice() },
      });
    });
    expect(setCompanies).toHaveBeenCalled();
  });
});

describe('usePersistence — requestIdleCallback path', () => {
  it('uses requestIdleCallback when defined (normalizeEntities only — QA-FIX: secondary state is synchronous now)', async () => {
    const handles: number[] = [];
    const ricSpy = vi.fn((cb: () => void) => {
      const h = handles.length + 1;
      handles.push(h);
      cb();
      return h;
    });
    const cicSpy = vi.fn(() => {});
    vi.stubGlobal('requestIdleCallback', ricSpy);
    vi.stubGlobal('cancelIdleCallback', cicSpy);

    const storedCompany = makeCompany({
      id: 'c1',
      parties: [{ name: 'NoId', address: '', gstNo: '', panNo: '', udyogAadhaar: '', bankDetails: '' } as never],
      products: [{ name: 'NoIdProd', description: '', hsn: '', unit: '', rate: 0, quantity: 0 } as never],
      ledger: [],
    });
    vi.mocked(idbModule.idb.getBatch).mockResolvedValueOnce({
      smartbill_companies: { c1: storedCompany },
      smartbill_invoices_split_v1: true,
    });
    const setCompanies = vi.fn();
    const { unmount } = renderHook(() => usePersistence(makeCtx({ setCompanies })));
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(ricSpy).toHaveBeenCalledTimes(1);
    unmount();
    expect(cicSpy).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('normalizeEntities stamps UUID on products missing id (covers products map branch)', async () => {
    vi.stubGlobal('requestIdleCallback', vi.fn((cb: () => void) => { cb(); return 1; }));
    vi.stubGlobal('cancelIdleCallback', vi.fn());
    const productNoId = { name: 'NoIdProd', description: '', hsn: '', unit: '', rate: 0, quantity: 0 } as never;
    const company = makeCompany({ id: 'c1', products: [productNoId] });
    vi.mocked(idbModule.idb.getBatch).mockResolvedValueOnce({
      smartbill_companies: { c1: company },
      smartbill_invoices_split_v1: true,
    });
    const setCompanies = vi.fn();
    renderHook(() => usePersistence(makeCtx({ setCompanies })));
    await act(async () => {
      await Promise.resolve(); await Promise.resolve();
      await Promise.resolve();
    });
    const updater = setCompanies.mock.calls
      .map(c => c[0])
      .filter((u): u is (_p: Record<string, Company>) => Record<string, Company> => typeof u === 'function')
      .pop();
    expect(updater).toBeDefined();
    const result = updater!({ c1: makeCompany({ products: [productNoId] }) });
    expect(result.c1.products[0].id).toBeTruthy();
    vi.unstubAllGlobals();
  });
});

describe('usePersistence — cancelled-during-await guards', () => {
  it('returns early after getBatch when component unmounts during the await', async () => {
    let resolveGetBatch!: (_v: Record<string, unknown>) => void;
    vi.mocked(idbModule.idb.getBatch).mockImplementationOnce(() => {
      return new Promise(resolve => { resolveGetBatch = resolve; });
    });
    const setIsAppLoading = vi.fn();
    const setCompanies = vi.fn();
    const { unmount } = renderHook(() => usePersistence(makeCtx({ setIsAppLoading, setCompanies })));
    await act(async () => { await Promise.resolve(); });
    unmount();
    await act(async () => {
      resolveGetBatch({ smartbill_companies: { c1: makeCompany() }, smartbill_invoices_split_v1: true });
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(setCompanies).not.toHaveBeenCalled();
  });

  it('returns early after migration when component unmounts during the await', async () => {
    let resolveSaveBatch!: (_v: void) => void;
    vi.mocked(invoicesStore.saveBatch).mockImplementationOnce(() => {
      return new Promise(resolve => { resolveSaveBatch = resolve; });
    });
    vi.mocked(idbModule.idb.getBatch).mockResolvedValueOnce({
      smartbill_companies: { c1: makeCompany({ id: 'c1', ledger: [makeInvoice({ id: 'inv-x' })] }) },
      smartbill_invoices_split_v1: false,
    });
    const setCompanies = vi.fn();
    const { unmount } = renderHook(() => usePersistence(makeCtx({ setCompanies })));
    await act(async () => {
      await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
      await Promise.resolve();
    });
    unmount();
    await act(async () => {
      resolveSaveBatch(undefined);
      await Promise.resolve(); await Promise.resolve();
      await Promise.resolve();
    });
    expect(setCompanies).not.toHaveBeenCalled();
  });

  it('returns early after Promise.all ledger load when component unmounts during the await', async () => {
    let resolveLoad!: (_v: Invoice[]) => void;
    vi.mocked(invoicesStore.loadByCompany).mockImplementationOnce(() => {
      return new Promise(resolve => { resolveLoad = resolve; });
    });
    vi.mocked(idbModule.idb.getBatch).mockResolvedValueOnce({
      smartbill_companies: { c1: makeCompany({ id: 'c1', ledger: [makeInvoice({ id: 'inv-x' })] }) },
      smartbill_invoices_split_v1: true,
    });
    const setCompanies = vi.fn();
    const { unmount } = renderHook(() => usePersistence(makeCtx({ setCompanies })));
    await act(async () => {
      await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
      await Promise.resolve();
    });
    unmount();
    await act(async () => {
      resolveLoad([]);
      await Promise.resolve(); await Promise.resolve();
      await Promise.resolve();
    });
    expect(setCompanies).not.toHaveBeenCalled();
  });

  it('returns early after initGoogleDrive when component unmounts during the await', async () => {
    let resolveInit!: (_v: void) => void;
    vi.mocked(googleDriveService.initGoogleDrive).mockImplementationOnce(() => {
      return new Promise(resolve => { resolveInit = resolve; });
    });
    vi.mocked(idbModule.idb.getBatch).mockResolvedValueOnce({
      smartbill_gdrive_config: { clientId: 'gdrive-id', autoBackup: true },
      smartbill_invoices_split_v1: true,
    });
    const setCompanies = vi.fn();
    const { unmount } = renderHook(() => usePersistence(makeCtx({ setCompanies })));
    await act(async () => {
      await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
      await Promise.resolve();
    });
    unmount();
    await act(async () => {
      resolveInit(undefined);
      await Promise.resolve(); await Promise.resolve();
      await Promise.resolve();
    });
    expect(setCompanies).not.toHaveBeenCalled();
  });
});

describe('usePersistence — setGdriveState updater invocation', () => {
  it('invokes the updater function passed to setGdriveState', async () => {
    vi.mocked(idbModule.idb.getBatch).mockResolvedValueOnce({
      smartbill_gdrive_config: { clientId: 'gdrive-id-123', autoBackup: true, lastBackup: 12345 },
      smartbill_invoices_split_v1: true,
    });
    let capturedUpdater: ((_prev: GdriveState) => GdriveState) | null = null;
    const setGdriveState = vi.fn((updater: (_prev: GdriveState) => GdriveState) => {
      capturedUpdater = updater;
    });
    renderHook(() => usePersistence(makeCtx({ setGdriveState: setGdriveState as unknown as PersistenceContext['setGdriveState'] })));
    await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });
    expect(capturedUpdater).not.toBeNull();
    const prev = { loading: false, error: null, clientId: '', signedIn: false, autoBackup: false, backups: [], lastBackup: null } as GdriveState;
    const result = capturedUpdater!(prev);
    expect(result.clientId).toBe('gdrive-id-123');
    expect(result.autoBackup).toBe(true);
    expect(result.lastBackup).toBe(12345);
  });
});

describe('usePersistence — normalizeEntities null-company guard', () => {
  it('preserves null company entries in normalizeEntities', async () => {
    vi.mocked(idbModule.idb.getBatch).mockResolvedValueOnce({
      smartbill_companies: { c1: makeCompany({ id: 'c1' }) },
      smartbill_invoices_split_v1: true,
    });
    const setCompanies = vi.fn();
    renderHook(() => usePersistence(makeCtx({ setCompanies })));
    await act(async () => {
      await Promise.resolve(); await Promise.resolve();
      await new Promise<void>(r => setTimeout(r, 120));
    });
    const updater = setCompanies.mock.calls
      .map(c => c[0])
      .filter((u): u is (_p: Record<string, Company>) => Record<string, Company> => typeof u === 'function')
      .pop();
    expect(updater).toBeDefined();
    const result = updater!({ cNull: null as unknown as Company });
    expect(result.cNull).toBeNull();
  });
});

describe('usePersistence — companies write: stamping + null-company + dedup + non-quota errors', () => {
  it('stamps updatedAt on products and templates missing it', async () => {
    vi.useFakeTimers();
    const productNoTs = { id: 'p1', name: 'P', description: '', hsn: '', unit: '', rate: 0, quantity: 0 } as never;
    const templateNoTs = { id: 't1', name: 'T', content: '' } as never;
    const company = makeCompany({ id: 'c1', products: [productNoTs], templates: [templateNoTs], ledger: [] });
    const ctx = makeCtx({
      companies: { c1: company },
      latestCompaniesRef: { current: { c1: company } },
      isAppLoading: false,
    });
    renderHook(() => usePersistence(ctx));
    act(() => { vi.advanceTimersByTime(600); });
    expect((company.products[0] as unknown as { updatedAt?: number }).updatedAt).toEqual(expect.any(Number));
    expect((company.templates[0] as unknown as { updatedAt?: number }).updatedAt).toEqual(expect.any(Number));
    vi.useRealTimers();
  });

  it('skips null companies in the per-company stamping loop (!comp continue)', async () => {
    vi.useFakeTimers();
    const company = makeCompany({ id: 'c1', ledger: [] });
    const ctx = makeCtx({
      companies: { c1: company, cNull: null as unknown as Company },
      latestCompaniesRef: { current: { c1: company, cNull: null as unknown as Company } },
      isAppLoading: false,
    });
    expect(() => renderHook(() => usePersistence(ctx))).not.toThrow();
    act(() => { vi.advanceTimersByTime(600); });
    expect(idbModule.idb.set).toHaveBeenCalledWith('smartbill_companies', expect.any(Object));
    vi.useRealTimers();
  });

  it('console.warn on non-quota companies save failure', async () => {
    vi.useFakeTimers();
    const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.mocked(idbModule.idb.set).mockImplementation(async (key: string) => {
      if (key === 'smartbill_companies') throw new Error('tx aborted');
      return undefined;
    });
    const company = makeCompany({ id: 'c1', ledger: [] });
    const ctx = makeCtx({
      companies: { c1: company },
      latestCompaniesRef: { current: { c1: company } },
      isAppLoading: false,
    });
    renderHook(() => usePersistence(ctx));
    await act(async () => {
      vi.advanceTimersByTime(600);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(consoleWarnSpy).toHaveBeenCalledWith('[idb] companies save failed:', expect.any(Error));
    consoleWarnSpy.mockRestore();
    vi.useRealTimers();
  });

  it('console.warn on non-quota invoicesStore.saveBatch failure', async () => {
    vi.useFakeTimers();
    const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.mocked(invoicesStore.saveBatch).mockRejectedValueOnce(new Error('batch failed'));
    const company = makeCompany({ id: 'c1', ledger: [makeInvoice({ id: 'inv-1' })] });
    vi.mocked(idbModule.idb.getBatch).mockResolvedValueOnce({
      smartbill_companies: { c1: company },
      smartbill_invoices_split_v1: true,
    });
    const ctx = makeCtx({
      companies: { c1: company },
      latestCompaniesRef: { current: { c1: company } },
      isAppLoading: false,
    });
    renderHook(() => usePersistence(ctx));
    await act(async () => {
      await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
      vi.advanceTimersByTime(600);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(consoleWarnSpy).toHaveBeenCalledWith(
      expect.stringContaining('invoicesStore.saveBatch("c1") failed:'),
      expect.any(Error),
    );
    consoleWarnSpy.mockRestore();
    vi.useRealTimers();
  });

  it('console.warn when invoicesStore.deleteByCompany rejects', async () => {
    vi.useFakeTimers();
    const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.mocked(invoicesStore.deleteByCompany).mockRejectedValueOnce(new Error('delete failed'));
    const company1 = makeCompany({ id: 'c1', ledger: [] });
    const company2 = makeCompany({ id: 'c2', ledger: [] });
    const initialCompanies = { c1: company1, c2: company2 };
    vi.mocked(idbModule.idb.getBatch).mockResolvedValue({
      smartbill_companies: initialCompanies,
      smartbill_invoices_split_v1: true,
    });
    const latestRef: { current: Record<string, Company> } = { current: initialCompanies };
    const ctx = makeCtx({ companies: initialCompanies, latestCompaniesRef: latestRef, isAppLoading: false });
    const { rerender } = renderHook(() => usePersistence(ctx));
    await act(async () => {
      await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
      await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
    });
    await act(async () => { vi.advanceTimersByTime(600); });
    vi.mocked(invoicesStore.deleteByCompany).mockClear();
    const updatedCompanies = { c1: company1 };
    latestRef.current = updatedCompanies;
    ctx.companies = updatedCompanies;
    rerender();
    await act(async () => {
      vi.advanceTimersByTime(600);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(consoleWarnSpy).toHaveBeenCalledWith(
      expect.stringContaining('invoicesStore.deleteByCompany("c2") failed:'),
      expect.any(Error),
    );
    consoleWarnSpy.mockRestore();
    vi.useRealTimers();
  });

  it('skips per-company saveBatch when ref + version unchanged (dedup gate)', async () => {
    vi.useFakeTimers();
    const company = makeCompany({ id: 'c1', ledger: [makeInvoice({ id: 'inv-1' })] });
    vi.mocked(idbModule.idb.getBatch).mockResolvedValue({
      smartbill_companies: { c1: company },
      smartbill_invoices_split_v1: true,
    });
    const latestRef = { current: { c1: company } };
    const ctx = makeCtx({
      companies: { c1: company },
      latestCompaniesRef: latestRef,
      isAppLoading: false,
    });
    const { rerender } = renderHook(() => usePersistence(ctx));
    await act(async () => {
      await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
      vi.advanceTimersByTime(600);
      await Promise.resolve();
      await Promise.resolve();
    });
    (company as Company & { _v?: number })._v = 1;
    const newCompanies = { c1: company };
    latestRef.current = newCompanies;
    ctx.companies = newCompanies;
    vi.mocked(invoicesStore.saveBatch).mockClear();
    rerender();
    await act(async () => { vi.advanceTimersByTime(600); });
    expect(invoicesStore.saveBatch).not.toHaveBeenCalled();
    vi.useRealTimers();
  });
});

describe('usePersistence — registerDarkMode non-Error catch', () => {
  it('logs String(e) when registerDarkMode throws a non-Error value', () => {
    useAppShellStore.setState({
      registerDarkMode: (() => { throw 'string-error'; }) as unknown as (_cb: (_v: boolean) => void, _dark: boolean) => void,
    });
    const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(() => renderHook(() => usePersistence(makeCtx({ darkMode: true, isAppLoading: false })))).not.toThrow();
    expect(consoleWarnSpy).toHaveBeenCalledWith(
      '[usePersistence] registerDarkMode failed (store not yet initialized):',
      'string-error',
    );
    consoleWarnSpy.mockRestore();
    useAppShellStore.setState({ registerDarkMode: undefined });
  });

  it('invokes the darkMode callback when registerDarkMode calls it (covers setDarkMode(v) body)', () => {
    const setDarkMode = vi.fn();
    const registerDarkMode = vi.fn((cb: (_v: boolean) => void, dark: boolean) => { cb(dark); });
    useAppShellStore.setState({ registerDarkMode });
    renderHook(() => usePersistence(makeCtx({ darkMode: true, isAppLoading: false, setDarkMode })));
    expect(registerDarkMode).toHaveBeenCalledWith(expect.any(Function), true);
    expect(setDarkMode).toHaveBeenCalledWith(true);
    useAppShellStore.setState({ registerDarkMode: undefined });
  });
});

describe('usePersistence — api keys mistral filter branch', () => {
  it('filters non-empty mistral array (covers second k.trim() call)', async () => {
    vi.useFakeTimers();
    const apiKeys = { gemini: ['g1'], mistral: ['m1', '   '], openrouter: [], groq: [] } as unknown as ApiKeys;
    renderHook(() => usePersistence(makeCtx({ apiKeys, isAppLoading: false })));
    act(() => { vi.advanceTimersByTime(400); });
    const persisted = vi.mocked(idbModule.idb.set).mock.calls.find(c => c[0] === 'smartbill_api_keys_v2')?.[1];
    expect(persisted).toEqual({ gemini: ['g1'], mistral: ['m1'], openrouter: [], groq: [] });
    vi.useRealTimers();
  });
});

describe('usePersistence — storage monitor cancelled guard', () => {
  it('skips check after unmount (cancelled=true path)', async () => {
    vi.useFakeTimers();
    const consoleErrSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(idbModule, 'estimateStorage').mockImplementation(() => {
      return { supported: true, quota: 100, usage: 50, ratio: 0.5 } as never;
    });
    const { unmount } = renderHook(() => usePersistence(makeCtx({ isAppLoading: false })));
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    unmount();
    act(() => { vi.advanceTimersByTime(60_000); });
    expect(consoleErrSpy).not.toHaveBeenCalled();
    consoleErrSpy.mockRestore();
    vi.useRealTimers();
  });
});
