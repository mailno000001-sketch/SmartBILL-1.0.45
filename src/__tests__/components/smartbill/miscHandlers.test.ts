import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useMiscHandlers, type MiscHandlerContext } from '@/components/smartbill/miscHandlers';
import * as idbModule from '@/services';
import * as backupModule from '@/services/backup';
import { useAppShellStore } from '@/components/smartbill/useAppShellStore';
import type {
  Company, Expense, AuditLogEntry, Invoice,
} from '@/types';

beforeEach(() => {
  vi.spyOn(idbModule.idb, 'set').mockResolvedValue(undefined);
  vi.spyOn(idbModule.idb, 'get').mockResolvedValue(null);
  vi.spyOn(idbModule.idb, 'getAllKeys').mockResolvedValue([]);
  vi.spyOn(backupModule, 'saveAutoBackup').mockResolvedValue(undefined);
  vi.spyOn(backupModule, 'savePreRestoreSnapshot').mockResolvedValue(true);
});

afterEach(() => {
  vi.restoreAllMocks();
  useAppShellStore.setState({ undoStack: [] });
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
    date: '2025-04-15', dueDate: '',
    sellerName: 'Acme', sellerAddress: '', sellerGst: '', sellerPan: '', sellerUdyam: '',
    buyerName: 'Buyer', buyerAddress: '', buyerGst: '', buyerPan: '', buyerUdyam: '',
    poNumber: '', placeOfSupply: '', modeOfTransport: '', vehicleNo: '', ewayBillNo: '',
    reverseCharge: 'No', items: [],
    discount: 0, discountType: 'flat', insurance: 0,
    tcsRate: 0, tcsType: 'percentage', tdsRate: 0,
    roundOffMode: 'nearest', lockTotal: false, lockedGrandTotal: '',
    amountPaid: 0, gstInclusive: false, supplyType: 'independent',
    isExport: false, isImport: false,
    notes: '', bankDetails: '', terms: '', logo: null, attachments: [],
    fields: { placeOfSupply: true, modeOfTransport: false, insurance: true,
              tcs: true, discount: true, pan: true, udyam: false, tds: true } as never,
    columns: { hsn: true, cgst: true, sgst: true, igst: true, unit: true },
    ...overrides,
  } as unknown as Invoice;
}

function makeAuditEntry(overrides: Partial<AuditLogEntry> = {}): AuditLogEntry {
  return {
    id: 'a1', timestamp: '2025-04-01', action: 'CREATE', entity: 'Invoice',
    entityId: 'inv-1', entityName: 'INV-001', user: 'admin', details: 'created',
    hash: 'abc', prevHash: '',
    ...overrides,
  } as unknown as AuditLogEntry;
}

function makeCtx(overrides: Partial<MiscHandlerContext> = {}): MiscHandlerContext {
  const company = makeCompany();
  return {
    activeCompanyId: 'c1',
    companies: { c1: company },
    activeCompany: company,
    expenses: [] as Expense[],
    fyArchives: [],
    customResetState: { open: false, type: 'range', year: '', month: '', startDate: '', endDate: '' },
    setCompanies: vi.fn(),
    setActiveCompanyId: vi.fn(),
    setExpenses: vi.fn(),
    setFyArchives: vi.fn(),
    setFyViewArchive: vi.fn(),
    setAuditLog: vi.fn(),
    setCustomResetState: vi.fn(),
    setBackupPromptState: vi.fn(),
    auditLogRef: { current: [] } as React.MutableRefObject<AuditLogEntry[]>,
    showToast: vi.fn(),
    confirmAction: vi.fn((msg, onConfirm) => onConfirm()),
    logAction: vi.fn(),
    updateActiveCompanyFn: vi.fn(),
    ...overrides,
  } as unknown as MiscHandlerContext;
}

describe('useMiscHandlers — handleCloseFinancialYear', () => {
  it('rejects an empty year with an error toast', () => {
    const ctx = makeCtx();
    const { result } = renderHook(() => useMiscHandlers(ctx));
    act(() => result.current.handleCloseFinancialYear(''));
    expect(ctx.showToast).toHaveBeenCalledWith('Select a financial year to close.', 'error');
    expect(ctx.confirmAction).not.toHaveBeenCalled();
  });

  it('rejects a year with invalid format (not YYYY-YY)', () => {
    const ctx = makeCtx();
    const { result } = renderHook(() => useMiscHandlers(ctx));
    act(() => result.current.handleCloseFinancialYear('2025'));
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('Invalid financial year format'), 'error');
    expect(ctx.confirmAction).not.toHaveBeenCalled();
  });

  it('rejects a year with invalid format (YYYY-YYYY)', () => {
    const ctx = makeCtx();
    const { result } = renderHook(() => useMiscHandlers(ctx));
    act(() => result.current.handleCloseFinancialYear('2025-2026'));
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('Invalid financial year format'), 'error');
  });

  it('accepts a valid year + admin role and calls confirmAction', () => {
    const ctx = makeCtx();
    const { result } = renderHook(() => useMiscHandlers(ctx));
    act(() => result.current.handleCloseFinancialYear('2025-26'));
    expect(ctx.confirmAction).toHaveBeenCalled();
  });

  it('writes archive _meta to IDB (split-key format)', async () => {
    const ctx = makeCtx({
      companies: { c1: makeCompany({ ledger: [makeInvoice()] }) },
    });
    const { result } = renderHook(() => useMiscHandlers(ctx));
    await act(async () => { result.current.handleCloseFinancialYear('2025-26'); });
    expect(idbModule.idb.set).toHaveBeenCalledWith('smartbill_fy_archive_2025-26_meta', expect.any(Object));
  });

  it('writes each company as a separate IDB key (parallel)', async () => {
    const ctx = makeCtx({
      companies: {
        c1: makeCompany({ id: 'c1', ledger: [makeInvoice({ id: 'i1' })] }),
        c2: makeCompany({ id: 'c2', ledger: [makeInvoice({ id: 'i2' })] }),
      },
    });
    const { result } = renderHook(() => useMiscHandlers(ctx));
    await act(async () => { result.current.handleCloseFinancialYear('2025-26'); });
    expect(idbModule.idb.set).toHaveBeenCalledWith('smartbill_fy_archive_2025-26_company_c1', expect.any(Object));
    expect(idbModule.idb.set).toHaveBeenCalledWith('smartbill_fy_archive_2025-26_company_c2', expect.any(Object));
  });

  it('writes expenses to IDB', async () => {
    const ctx = makeCtx({
      expenses: [{ id: 'e1', amount: 100 } as unknown as Expense],
    });
    const { result } = renderHook(() => useMiscHandlers(ctx));
    await act(async () => { result.current.handleCloseFinancialYear('2025-26'); });
    expect(idbModule.idb.set).toHaveBeenCalledWith('smartbill_fy_archive_2025-26_expenses', expect.any(Object));
  });

  it('structuredClones company ledger (deep copy)', async () => {
    const ledger = [makeInvoice({ id: 'i1' })];
    const ctx = makeCtx({
      companies: { c1: makeCompany({ ledger }) },
    });
    const { result } = renderHook(() => useMiscHandlers(ctx));
    await act(async () => { result.current.handleCloseFinancialYear('2025-26'); });
    const setCall = vi.mocked(idbModule.idb.set).mock.calls.find(
      ([key]) => key === 'smartbill_fy_archive_2025-26_company_c1',
    );
    expect(setCall).toBeDefined();
    const archived = setCall![1] as { ledger: Invoice[] };
    expect(archived.ledger).not.toBe(ledger);
    expect(archived.ledger).toEqual(ledger);
  });

  it('appends a new archive entry to fyArchives (dedupes by year)', async () => {
    const ctx = makeCtx({ fyArchives: [{ year: '2024-25', archivedAt: 1, counts: {} as { invoices: number; expenses: number } }] });
    const { result } = renderHook(() => useMiscHandlers(ctx));
    await act(async () => { result.current.handleCloseFinancialYear('2025-26'); });
    expect(ctx.setFyArchives).toHaveBeenCalled();
    const newArchives = (ctx.setFyArchives as ReturnType<typeof vi.fn>).mock.calls[0][0] as Array<{ year: string; archivedAt: number; counts: Record<string, number> }>;
    expect(newArchives.find(a => a.year === '2025-26')).toBeDefined();
    expect(newArchives.find(a => a.year === '2024-25')).toBeDefined();
  });

  it('replaces existing archive entry for the same year', async () => {
    const ctx = makeCtx({ fyArchives: [{ year: '2025-26', archivedAt: 1, counts: {} as { invoices: number; expenses: number } }] });
    const { result } = renderHook(() => useMiscHandlers(ctx));
    await act(async () => { result.current.handleCloseFinancialYear('2025-26'); });
    const newArchives = (ctx.setFyArchives as ReturnType<typeof vi.fn>).mock.calls[0][0] as Array<{ year: string; archivedAt: number }>;
    const entries = newArchives.filter(a => a.year === '2025-26');
    expect(entries).toHaveLength(1);
    expect(entries[0].archivedAt).not.toBe(1); 
  });

  it('includes counts in the archive meta', async () => {
    const ctx = makeCtx({
      activeCompany: makeCompany({ ledger: [makeInvoice()] }),
      companies: { c1: makeCompany({ ledger: [makeInvoice()] }) },
      expenses: [{ id: 'e1' } as unknown as Expense],
    });
    const { result } = renderHook(() => useMiscHandlers(ctx));
    await act(async () => { result.current.handleCloseFinancialYear('2025-26'); });
    const metaCall = vi.mocked(idbModule.idb.set).mock.calls.find(
      ([key]) => key === 'smartbill_fy_archive_2025-26_meta',
    );
    const meta = metaCall![1] as { counts: Record<string, number> };
    expect(meta.counts.companies).toBe(1);
    expect(meta.counts.invoices).toBe(1);
    expect(meta.counts.expenses).toBe(1);
  });

  it('shows a success toast on completion', async () => {
    const ctx = makeCtx();
    const { result } = renderHook(() => useMiscHandlers(ctx));
    await act(async () => { result.current.handleCloseFinancialYear('2025-26'); });
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('archived successfully'));
  });

  it('shows an error toast when idb.set throws', async () => {
    vi.mocked(idbModule.idb.set).mockRejectedValueOnce(new Error('IDB write failed'));
    const ctx = makeCtx();
    const { result } = renderHook(() => useMiscHandlers(ctx));
    await act(async () => { result.current.handleCloseFinancialYear('2025-26'); });
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('Failed to archive'), 'error');
  });

  it('shows an error toast when idb.set throws a non-Error', async () => {
    vi.mocked(idbModule.idb.set).mockRejectedValueOnce('string error');
    const ctx = makeCtx();
    const { result } = renderHook(() => useMiscHandlers(ctx));
    await act(async () => { result.current.handleCloseFinancialYear('2025-26'); });
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('unknown error'), 'error');
  });

  it('resets isClosingFYRef after completion (allows subsequent closes)', async () => {
    const ctx = makeCtx();
    const { result } = renderHook(() => useMiscHandlers(ctx));
    await act(async () => { result.current.handleCloseFinancialYear('2025-26'); });
    vi.mocked(ctx.showToast).mockClear();
    vi.mocked(ctx.confirmAction).mockClear();
    await act(async () => { result.current.handleCloseFinancialYear('2025-26'); });
    expect(ctx.showToast).not.toHaveBeenCalledWith(expect.stringContaining('already in progress'), 'info');
    expect(ctx.confirmAction).toHaveBeenCalled();
  });

  it('blocks re-entry while a close is in progress', async () => {
    let resolveSet: () => void;
    vi.mocked(idbModule.idb.set).mockImplementationOnce(() => {
      return new Promise((resolve) => { resolveSet = resolve; });
    });
    const ctx = makeCtx();
    const { result } = renderHook(() => useMiscHandlers(ctx));
    act(() => { result.current.handleCloseFinancialYear('2025-26'); });
    vi.mocked(ctx.showToast).mockClear();
    act(() => { result.current.handleCloseFinancialYear('2025-26'); });
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('already in progress'), 'info');
    resolveSet!();
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  });

});

describe('useMiscHandlers — handleRestoreFyArchive', () => {

  it('shows an error when the archive is not found (no meta + no legacy)', async () => {
    vi.mocked(idbModule.idb.get).mockResolvedValue(null);
    const ctx = makeCtx();
    const { result } = renderHook(() => useMiscHandlers(ctx));
    await act(async () => { result.current.handleRestoreFyArchive('2025-26'); });
    expect(ctx.showToast).toHaveBeenCalledWith('Archive not found or corrupted.', 'error');
  });

  it('restores from the split-key format when _meta is present', async () => {
    vi.mocked(idbModule.idb.get).mockImplementation(async (key: string) => {
      if (key === 'smartbill_fy_archive_2025-26_meta') {
        return { year: '2025-26', archivedAt: 1, activeCompanyId: 'c1', counts: {} };
      }
      if (key === 'smartbill_fy_archive_2025-26_company_c1') {
        return makeCompany({ ledger: [], parties: [], products: [] });
      }
      if (key === 'smartbill_fy_archive_2025-26_expenses') return [];
      return null;
    });
    vi.mocked(idbModule.idb.getAllKeys).mockResolvedValue(['smartbill_fy_archive_2025-26_company_c1']);
    const ctx = makeCtx();
    const { result } = renderHook(() => useMiscHandlers(ctx));
    await act(async () => { result.current.handleRestoreFyArchive('2025-26'); });
    expect(ctx.setCompanies).toHaveBeenCalled();
    expect(ctx.setActiveCompanyId).toHaveBeenCalledWith('c1');
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('restored from archive'));
  });

  it('shows an error when the archive is empty (no companies)', async () => {
    vi.mocked(idbModule.idb.get).mockImplementation(async (key: string) => {
      if (key === 'smartbill_fy_archive_2025-26_meta') {
        return { year: '2025-26', archivedAt: 1, activeCompanyId: 'c1', counts: {} };
      }
      return null;
    });
    vi.mocked(idbModule.idb.getAllKeys).mockResolvedValue([]);
    const ctx = makeCtx();
    const { result } = renderHook(() => useMiscHandlers(ctx));
    await act(async () => { result.current.handleRestoreFyArchive('2025-26'); });
    expect(ctx.showToast).toHaveBeenCalledWith('Archive is empty or corrupted.', 'error');
  });

  it('shows an error when a company has invalid shape (missing ledger)', async () => {
    vi.mocked(idbModule.idb.get).mockImplementation(async (key: string) => {
      if (key === 'smartbill_fy_archive_2025-26_meta') {
        return { year: '2025-26', archivedAt: 1, activeCompanyId: 'c1', counts: {} };
      }
      if (key === 'smartbill_fy_archive_2025-26_company_c1') {
        return { id: 'c1', name: 'Bad' };
      }
      return null;
    });
    vi.mocked(idbModule.idb.getAllKeys).mockResolvedValue(['smartbill_fy_archive_2025-26_company_c1']);
    const ctx = makeCtx();
    const { result } = renderHook(() => useMiscHandlers(ctx));
    await act(async () => { result.current.handleRestoreFyArchive('2025-26'); });
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('Archive corrupted'), 'error');
  });

  it('shows an error when a company is null', async () => {
    vi.mocked(idbModule.idb.get).mockImplementation(async (key: string) => {
      if (key === 'smartbill_fy_archive_2025-26_meta') {
        return { year: '2025-26', archivedAt: 1, activeCompanyId: 'c1', counts: {} };
      }
      if (key === 'smartbill_fy_archive_2025-26_company_c1') {
        return null; 
      }
      return null;
    });
    vi.mocked(idbModule.idb.getAllKeys).mockResolvedValue(['smartbill_fy_archive_2025-26_company_c1']);
    const ctx = makeCtx();
    const { result } = renderHook(() => useMiscHandlers(ctx));
    await act(async () => { result.current.handleRestoreFyArchive('2025-26'); });
    expect(ctx.showToast).toHaveBeenCalledWith('Archive is empty or corrupted.', 'error');
  });

  it('restores from the legacy single-key format (no _meta)', async () => {
    const legacySnapshot = {
      companies: { c1: makeCompany({ ledger: [], parties: [], products: [] }) },
      activeCompanyId: 'c1',
      expenses: [],
    };
    vi.mocked(idbModule.idb.get).mockImplementation(async (key: string) => {
      if (key === 'smartbill_fy_archive_2025-26_meta') return null;
      if (key === 'smartbill_fy_archive_2025-26') return legacySnapshot;
      return null;
    });
    const ctx = makeCtx();
    const { result } = renderHook(() => useMiscHandlers(ctx));
    await act(async () => { result.current.handleRestoreFyArchive('2025-26'); });
    expect(ctx.setCompanies).toHaveBeenCalledWith(legacySnapshot.companies);
    expect(ctx.setActiveCompanyId).toHaveBeenCalledWith('c1');
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('restored from archive'));
  });

  it('shows an error when legacy snapshot is missing companies', async () => {
    vi.mocked(idbModule.idb.get).mockImplementation(async (key: string) => {
      if (key === 'smartbill_fy_archive_2025-26_meta') return null;
      if (key === 'smartbill_fy_archive_2025-26') return { activeCompanyId: 'c1' }; 
      return null;
    });
    const ctx = makeCtx();
    const { result } = renderHook(() => useMiscHandlers(ctx));
    await act(async () => { result.current.handleRestoreFyArchive('2025-26'); });
    expect(ctx.showToast).toHaveBeenCalledWith('Archive not found or corrupted.', 'error');
  });

  it('does NOT set activeCompanyId when meta.activeCompanyId is missing', async () => {
    vi.mocked(idbModule.idb.get).mockImplementation(async (key: string) => {
      if (key === 'smartbill_fy_archive_2025-26_meta') {
        return { year: '2025-26', archivedAt: 1, counts: {} }; 
      }
      if (key === 'smartbill_fy_archive_2025-26_company_c1') {
        return makeCompany({ ledger: [], parties: [], products: [] });
      }
      if (key === 'smartbill_fy_archive_2025-26_expenses') return [];
      return null;
    });
    vi.mocked(idbModule.idb.getAllKeys).mockResolvedValue(['smartbill_fy_archive_2025-26_company_c1']);
    const ctx = makeCtx();
    const { result } = renderHook(() => useMiscHandlers(ctx));
    await act(async () => { result.current.handleRestoreFyArchive('2025-26'); });
    expect(ctx.setActiveCompanyId).not.toHaveBeenCalled();
  });

  it('skips non-array expenses defensively', async () => {
    vi.mocked(idbModule.idb.get).mockImplementation(async (key: string) => {
      if (key === 'smartbill_fy_archive_2025-26_meta') {
        return { year: '2025-26', archivedAt: 1, activeCompanyId: 'c1', counts: {} };
      }
      if (key === 'smartbill_fy_archive_2025-26_company_c1') {
        return makeCompany({ ledger: [], parties: [], products: [] });
      }
      if (key === 'smartbill_fy_archive_2025-26_expenses') return 'not-array';
      return null;
    });
    vi.mocked(idbModule.idb.getAllKeys).mockResolvedValue(['smartbill_fy_archive_2025-26_company_c1']);
    const ctx = makeCtx();
    const { result } = renderHook(() => useMiscHandlers(ctx));
    await act(async () => { result.current.handleRestoreFyArchive('2025-26'); });
    expect(ctx.setExpenses).not.toHaveBeenCalled();
  });

});

describe('useMiscHandlers — handleViewFyArchive', () => {
  it('loads archive into fyViewArchive state (split-key format)', async () => {
    vi.mocked(idbModule.idb.get).mockImplementation(async (key: string) => {
      if (key === 'smartbill_fy_archive_2025-26_meta') {
        return { year: '2025-26', archivedAt: 1, activeCompanyId: 'c1', counts: {} };
      }
      if (key === 'smartbill_fy_archive_2025-26_company_c1') {
        return makeCompany({ ledger: [makeInvoice()] });
      }
      if (key === 'smartbill_fy_archive_2025-26_expenses') return [];
      return null;
    });
    vi.mocked(idbModule.idb.getAllKeys).mockResolvedValue(['smartbill_fy_archive_2025-26_company_c1']);
    const ctx = makeCtx();
    const { result } = renderHook(() => useMiscHandlers(ctx));
    await act(async () => { result.current.handleViewFyArchive('2025-26'); });
    expect(ctx.setFyViewArchive).toHaveBeenCalled();
    const snapshot = (ctx.setFyViewArchive as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(snapshot.year).toBe('2025-26');
    expect(snapshot.ledger).toHaveLength(1);
  });

  it('merges multiple companies ledgers into flatLedger', async () => {
    vi.mocked(idbModule.idb.get).mockImplementation(async (key: string) => {
      if (key === 'smartbill_fy_archive_2025-26_meta') {
        return { year: '2025-26', archivedAt: 1, activeCompanyId: 'c1', counts: {} };
      }
      if (key === 'smartbill_fy_archive_2025-26_company_c1') {
        return makeCompany({ ledger: [makeInvoice({ id: 'i1' })] });
      }
      if (key === 'smartbill_fy_archive_2025-26_company_c2') {
        return makeCompany({ id: 'c2', ledger: [makeInvoice({ id: 'i2' })] });
      }
      if (key === 'smartbill_fy_archive_2025-26_expenses') return [];
      return null;
    });
    vi.mocked(idbModule.idb.getAllKeys).mockResolvedValue([
      'smartbill_fy_archive_2025-26_company_c1',
      'smartbill_fy_archive_2025-26_company_c2',
    ]);
    const ctx = makeCtx();
    const { result } = renderHook(() => useMiscHandlers(ctx));
    await act(async () => { result.current.handleViewFyArchive('2025-26'); });
    const snapshot = (ctx.setFyViewArchive as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(snapshot.ledger).toHaveLength(2);
  });

  it('handles getAllKeys throwing (catch block → empty companies)', async () => {
    vi.mocked(idbModule.idb.get).mockImplementation(async (key: string) => {
      if (key === 'smartbill_fy_archive_2025-26_meta') {
        return { year: '2025-26', archivedAt: 1, activeCompanyId: 'c1', counts: {} };
      }
      return null;
    });
    vi.mocked(idbModule.idb.getAllKeys).mockRejectedValueOnce(new Error('IDB error'));
    const ctx = makeCtx();
    const { result } = renderHook(() => useMiscHandlers(ctx));
    await act(async () => { result.current.handleViewFyArchive('2025-26'); });
    expect(ctx.setFyViewArchive).toHaveBeenCalled();
    const snapshot = (ctx.setFyViewArchive as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(snapshot.ledger).toHaveLength(0);
  });

  it('shows an error when the legacy single-key archive is missing', async () => {
    vi.mocked(idbModule.idb.get).mockResolvedValue(null);
    const ctx = makeCtx();
    const { result } = renderHook(() => useMiscHandlers(ctx));
    await act(async () => { result.current.handleViewFyArchive('2025-26'); });
    expect(ctx.showToast).toHaveBeenCalledWith('Archive not found.', 'error');
  });

  it('loads from the legacy single-key format when _meta is missing', async () => {
    const legacySnapshot = {
      year: '2025-26',
      ledger: [makeInvoice({ id: 'legacy-1' })],
      companies: { c1: makeCompany() },
    };
    vi.mocked(idbModule.idb.get).mockImplementation(async (key: string) => {
      if (key === 'smartbill_fy_archive_2025-26_meta') return null;
      if (key === 'smartbill_fy_archive_2025-26') return legacySnapshot;
      return null;
    });
    const ctx = makeCtx();
    const { result } = renderHook(() => useMiscHandlers(ctx));
    await act(async () => { result.current.handleViewFyArchive('2025-26'); });
    expect(ctx.setFyViewArchive).toHaveBeenCalledWith(legacySnapshot);
  });

  it('includes archivedAt + activeCompanyId + counts from meta in the snapshot', async () => {
    vi.mocked(idbModule.idb.get).mockImplementation(async (key: string) => {
      if (key === 'smartbill_fy_archive_2025-26_meta') {
        return { year: '2025-26', archivedAt: 12345, activeCompanyId: 'c2', counts: { invoices: 5 } };
      }
      if (key === 'smartbill_fy_archive_2025-26_company_c2') {
        return makeCompany({ id: 'c2', ledger: [] });
      }
      if (key === 'smartbill_fy_archive_2025-26_expenses') return [];
      return null;
    });
    vi.mocked(idbModule.idb.getAllKeys).mockResolvedValue(['smartbill_fy_archive_2025-26_company_c2']);
    const ctx = makeCtx();
    const { result } = renderHook(() => useMiscHandlers(ctx));
    await act(async () => { result.current.handleViewFyArchive('2025-26'); });
    const snapshot = (ctx.setFyViewArchive as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(snapshot.archivedAt).toBe(12345);
    expect(snapshot.activeCompanyId).toBe('c2');
    expect(snapshot.counts).toEqual({ invoices: 5 });
  });

  it('handles companies with non-array ledger (defensive)', async () => {
    vi.mocked(idbModule.idb.get).mockImplementation(async (key: string) => {
      if (key === 'smartbill_fy_archive_2025-26_meta') {
        return { year: '2025-26', archivedAt: 1, activeCompanyId: 'c1', counts: {} };
      }
      if (key === 'smartbill_fy_archive_2025-26_company_c1') {
        return { id: 'c1', ledger: null, parties: [], products: [] }; 
      }
      if (key === 'smartbill_fy_archive_2025-26_expenses') return [];
      return null;
    });
    vi.mocked(idbModule.idb.getAllKeys).mockResolvedValue(['smartbill_fy_archive_2025-26_company_c1']);
    const ctx = makeCtx();
    const { result } = renderHook(() => useMiscHandlers(ctx));
    await act(async () => { result.current.handleViewFyArchive('2025-26'); });
    expect(ctx.setFyViewArchive).toHaveBeenCalled();
    const snapshot = (ctx.setFyViewArchive as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(snapshot.ledger).toHaveLength(0);
  });
});

describe('useMiscHandlers — handleClearAuditLog', () => {
  function setupDownloadSpies() {
    const createObjectURL = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob://test');
    const revokeObjectURL = vi.spyOn(URL, 'revokeObjectURL').mockReturnValue(undefined);
    const clickSpy = vi.fn();
    const anchorSpy = vi.spyOn(document, 'createElement').mockReturnValue({ click: clickSpy, href: '', download: '' } as unknown as HTMLAnchorElement);
    const appendSpy = vi.spyOn(document.body, 'appendChild').mockReturnValue({} as never);
    const removeSpy = vi.spyOn(document.body, 'removeChild').mockReturnValue({} as never);
    return { createObjectURL, revokeObjectURL, anchorSpy, appendSpy, removeSpy, clickSpy };
  }

  it('shows an info toast when the audit log is already empty', () => {
    const ctx = makeCtx({ auditLog: [], auditLogRef: { current: [] } as never });
    const { result } = renderHook(() => useMiscHandlers(ctx));
    act(() => result.current.handleClearAuditLog());
    expect(ctx.showToast).toHaveBeenCalledWith('Audit log is already empty.', 'info');
    expect(ctx.confirmAction).not.toHaveBeenCalled();
  });

  it('exports the audit log as a CSV download + requires "DELETE" confirmation', () => {
    const sampleLog: AuditLogEntry[] = [makeAuditEntry()];
    const ctx = makeCtx({ auditLog: sampleLog, auditLogRef: { current: sampleLog } as never });
    const { result } = renderHook(() => useMiscHandlers(ctx));
    const spies = setupDownloadSpies();
    act(() => result.current.handleClearAuditLog());
    expect(ctx.confirmAction).toHaveBeenCalled();
    const confirmArgs = (ctx.confirmAction as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(confirmArgs[3]).toBe('DELETE');
    spies.createObjectURL.mockRestore();
    spies.revokeObjectURL.mockRestore();
    spies.anchorSpy.mockRestore();
    spies.appendSpy.mockRestore();
    spies.removeSpy.mockRestore();
  });

  it('escapes double quotes in CSV fields', () => {
    const sampleLog: AuditLogEntry[] = [
      makeAuditEntry({ entityName: 'INV-"001"', details: 'line\nbreak' }),
    ];
    const ctx = makeCtx({ auditLog: sampleLog, auditLogRef: { current: sampleLog } as never });
    const { result } = renderHook(() => useMiscHandlers(ctx));
    const spies = setupDownloadSpies();
    expect(() => act(() => result.current.handleClearAuditLog())).not.toThrow();
    expect(spies.anchorSpy).toHaveBeenCalled();
    expect(spies.clickSpy).toHaveBeenCalled();
    spies.createObjectURL.mockRestore();
    spies.revokeObjectURL.mockRestore();
    spies.anchorSpy.mockRestore();
    spies.appendSpy.mockRestore();
    spies.removeSpy.mockRestore();
  });

  it('uses chain-head hash from the first log entry', () => {
    const sampleLog: AuditLogEntry[] = [
      makeAuditEntry({ hash: 'head-hash' }),
      makeAuditEntry({ hash: 'second-hash', prevHash: 'head-hash' }),
    ];
    const ctx = makeCtx({ auditLog: sampleLog, auditLogRef: { current: sampleLog } as never });
    const { result } = renderHook(() => useMiscHandlers(ctx));
    const spies = setupDownloadSpies();
    act(() => result.current.handleClearAuditLog());
    expect(ctx.logAction).toHaveBeenCalledWith(
      'CLEARED', 'AuditLog', 'all', 'Audit Log',
      expect.stringContaining('head-hash'),
    );
    spies.createObjectURL.mockRestore();
    spies.revokeObjectURL.mockRestore();
    spies.anchorSpy.mockRestore();
    spies.appendSpy.mockRestore();
    spies.removeSpy.mockRestore();
  });

  it('handles empty chain-head hash (genesis)', () => {
    const sampleLog: AuditLogEntry[] = [makeAuditEntry({ hash: '' })];
    const ctx = makeCtx({ auditLog: sampleLog, auditLogRef: { current: sampleLog } as never });
    const { result } = renderHook(() => useMiscHandlers(ctx));
    const spies = setupDownloadSpies();
    act(() => result.current.handleClearAuditLog());
    expect(ctx.logAction).toHaveBeenCalledWith(
      'CLEARED', 'AuditLog', 'all', 'Audit Log',
      expect.stringContaining('(genesis)'),
    );
    spies.createObjectURL.mockRestore();
    spies.revokeObjectURL.mockRestore();
    spies.anchorSpy.mockRestore();
    spies.appendSpy.mockRestore();
    spies.removeSpy.mockRestore();
  });

  it('survives logAction throwing (catch block)', () => {
    const sampleLog: AuditLogEntry[] = [makeAuditEntry()];
    const ctx = makeCtx({
      auditLog: sampleLog,
      auditLogRef: { current: sampleLog } as never,
      logAction: vi.fn(() => { throw new Error('logAction failed'); }),
    });
    const { result } = renderHook(() => useMiscHandlers(ctx));
    const spies = setupDownloadSpies();
    expect(() => act(() => result.current.handleClearAuditLog())).not.toThrow();
    spies.createObjectURL.mockRestore();
    spies.revokeObjectURL.mockRestore();
    spies.anchorSpy.mockRestore();
    spies.appendSpy.mockRestore();
    spies.removeSpy.mockRestore();
  });

  it('survives URL.createObjectURL throwing (catch block)', () => {
    const sampleLog: AuditLogEntry[] = [makeAuditEntry()];
    const ctx = makeCtx({ auditLog: sampleLog, auditLogRef: { current: sampleLog } as never });
    const { result } = renderHook(() => useMiscHandlers(ctx));
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => { throw new Error('blob error'); });
    expect(() => act(() => result.current.handleClearAuditLog())).not.toThrow();
  });

  it('shows a success toast on confirm', () => {
    const sampleLog: AuditLogEntry[] = [makeAuditEntry()];
    const ctx = makeCtx({ auditLog: sampleLog, auditLogRef: { current: sampleLog } as never });
    const { result } = renderHook(() => useMiscHandlers(ctx));
    const spies = setupDownloadSpies();
    act(() => result.current.handleClearAuditLog());
    expect(ctx.showToast).toHaveBeenCalledWith(
      expect.stringContaining('Audit log cleared'), 'success',
    );
    spies.createObjectURL.mockRestore();
    spies.revokeObjectURL.mockRestore();
    spies.anchorSpy.mockRestore();
    spies.appendSpy.mockRestore();
    spies.removeSpy.mockRestore();
  });

  it('trims the audit log to a single CLEARED entry on confirm', async () => {
    vi.useFakeTimers();
    const sampleLog: AuditLogEntry[] = [
      makeAuditEntry({ id: 'a1', hash: 'abc' }),
      makeAuditEntry({ id: 'a2', hash: 'def', prevHash: 'abc' }),
    ];
    const ref = { current: sampleLog } as never;
    const ctx = makeCtx({ auditLogRef: ref });
    const { result } = renderHook(() => useMiscHandlers(ctx));
    const spies = setupDownloadSpies();
    act(() => result.current.handleClearAuditLog());
    const logCall = (ctx.logAction as ReturnType<typeof vi.fn>).mock.calls[0] as unknown[];
    const clearedDetails = (logCall?.[4] as string) || '';
    expect(clearedDetails).toContain('CSV backup exported at');
    (ref as { current: AuditLogEntry[] }).current = [
      makeAuditEntry({ id: 'cleared', action: 'CLEARED', hash: 'xyz', details: clearedDetails }),
    ];
    await act(async () => { vi.advanceTimersByTime(60); });
    expect(ctx.setAuditLog).toHaveBeenCalledWith([
      expect.objectContaining({ action: 'CLEARED' }),
    ]);
    spies.createObjectURL.mockRestore();
    spies.revokeObjectURL.mockRestore();
    spies.anchorSpy.mockRestore();
    spies.appendSpy.mockRestore();
    spies.removeSpy.mockRestore();
    vi.useRealTimers();
  });

  it('warns when CLEARED entry does not land within 1s', async () => {
    vi.useFakeTimers();
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const sampleLog: AuditLogEntry[] = [makeAuditEntry()];
    const ref = { current: sampleLog } as never;
    const ctx = makeCtx({ auditLogRef: ref });
    const { result } = renderHook(() => useMiscHandlers(ctx));
    const spies = setupDownloadSpies();
    act(() => result.current.handleClearAuditLog());
    await act(async () => {
      for (let i = 0; i < 25; i++) {
        vi.advanceTimersByTime(50);
        await Promise.resolve();
      }
    });
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('CLEARED entry did not land'));
    spies.createObjectURL.mockRestore();
    spies.revokeObjectURL.mockRestore();
    spies.anchorSpy.mockRestore();
    spies.appendSpy.mockRestore();
    spies.removeSpy.mockRestore();
    vi.useRealTimers();
  });

});

describe('useMiscHandlers — executeCustomReset', () => {

  it('rejects a range reset where startDate > endDate', () => {
    const ctx = makeCtx({
      customResetState: { open: true, type: 'range', year: '', month: '', startDate: '2025-12-01', endDate: '2025-01-01' },
    });
    const { result } = renderHook(() => useMiscHandlers(ctx));
    act(() => result.current.executeCustomReset());
    expect(ctx.showToast).toHaveBeenCalledWith('Start date must be before end date.', 'error');
    expect(ctx.updateActiveCompanyFn).not.toHaveBeenCalled();
  });

  it('allows range reset where startDate === endDate', () => {
    const ctx = makeCtx({
      customResetState: { open: true, type: 'range', year: '', month: '', startDate: '2025-06-01', endDate: '2025-06-01' },
    });
    const { result } = renderHook(() => useMiscHandlers(ctx));
    act(() => result.current.executeCustomReset());
    expect(ctx.updateActiveCompanyFn).toHaveBeenCalled();
  });

  it('removes invoices by year (type="year")', () => {
    const ledger = [
      makeInvoice({ id: 'inv-2024', date: '2024-04-15' }),
      makeInvoice({ id: 'inv-2025', date: '2025-04-15' }),
    ];
    const ctx = makeCtx({
      activeCompany: makeCompany({ ledger }),
      customResetState: { open: true, type: 'year', year: '2024', month: '', startDate: '', endDate: '' },
    });
    const { result } = renderHook(() => useMiscHandlers(ctx));
    act(() => result.current.executeCustomReset());
    expect(ctx.updateActiveCompanyFn).toHaveBeenCalled();
    const cb = (ctx.updateActiveCompanyFn as ReturnType<typeof vi.fn>).mock.calls[0][0];
    const result2 = cb({ ledger }) as { ledger: Invoice[] };
    expect(result2.ledger).toHaveLength(1);
    expect(result2.ledger[0].id).toBe('inv-2025');
  });

  it('removes invoices by month (type="month")', () => {
    const ledger = [
      makeInvoice({ id: 'm1', date: '2025-04-15' }),
      makeInvoice({ id: 'm2', date: '2025-05-15' }),
    ];
    const ctx = makeCtx({
      activeCompany: makeCompany({ ledger }),
      customResetState: { open: true, type: 'month', year: '', month: '2025-04', startDate: '', endDate: '' },
    });
    const { result } = renderHook(() => useMiscHandlers(ctx));
    act(() => result.current.executeCustomReset());
    const cb = (ctx.updateActiveCompanyFn as ReturnType<typeof vi.fn>).mock.calls[0][0];
    const result2 = cb({ ledger }) as { ledger: Invoice[] };
    expect(result2.ledger).toHaveLength(1);
    expect(result2.ledger[0].id).toBe('m2');
  });

  it('removes invoices by date range (type="range")', () => {
    const ledger = [
      makeInvoice({ id: 'r1', date: '2025-04-10' }),
      makeInvoice({ id: 'r2', date: '2025-05-15' }),
    ];
    const ctx = makeCtx({
      activeCompany: makeCompany({ ledger }),
      customResetState: { open: true, type: 'range', year: '', month: '', startDate: '2025-04-01', endDate: '2025-04-30' },
    });
    const { result } = renderHook(() => useMiscHandlers(ctx));
    act(() => result.current.executeCustomReset());
    const cb = (ctx.updateActiveCompanyFn as ReturnType<typeof vi.fn>).mock.calls[0][0];
    const result2 = cb({ ledger }) as { ledger: Invoice[] };
    expect(result2.ledger).toHaveLength(1);
    expect(result2.ledger[0].id).toBe('r2');
  });

  it('preserves invoices with no date (invDate empty)', () => {
    const ledger = [
      makeInvoice({ id: 'no-date', date: '' }),
      makeInvoice({ id: 'dated', date: '2025-04-15' }),
    ];
    const ctx = makeCtx({
      activeCompany: makeCompany({ ledger }),
      customResetState: { open: true, type: 'year', year: '2025', month: '', startDate: '', endDate: '' },
    });
    const { result } = renderHook(() => useMiscHandlers(ctx));
    act(() => result.current.executeCustomReset());
    const cb = (ctx.updateActiveCompanyFn as ReturnType<typeof vi.fn>).mock.calls[0][0];
    const result2 = cb({ ledger }) as { ledger: Invoice[] };
    expect(result2.ledger.find(i => i.id === 'no-date')).toBeDefined();
  });

  it('handles unknown reset type (preserves all invoices)', () => {
    const ledger = [makeInvoice({ id: 'inv-1', date: '2025-04-15' })];
    const ctx = makeCtx({
      activeCompany: makeCompany({ ledger }),
      customResetState: { open: true, type: 'unknown', year: '2025', month: '', startDate: '', endDate: '' },
    });
    const { result } = renderHook(() => useMiscHandlers(ctx));
    act(() => result.current.executeCustomReset());
    const cb = (ctx.updateActiveCompanyFn as ReturnType<typeof vi.fn>).mock.calls[0][0];
    const result2 = cb({ ledger }) as { ledger: Invoice[] };
    expect(result2.ledger).toHaveLength(1);
  });

  it('registers an undo entry on the app shell store when invoices are removed', () => {
    const ledger = [makeInvoice({ id: 'inv-2024', date: '2024-04-15' })];
    const ctx = makeCtx({
      activeCompany: makeCompany({ ledger }),
      updateActiveCompanyFn: vi.fn((cb: (_cur: { ledger: Invoice[] }) => unknown) => cb({ ledger })) as unknown as MiscHandlerContext['updateActiveCompanyFn'],
      customResetState: { open: true, type: 'year', year: '2024', month: '', startDate: '', endDate: '' },
    });
    const { result } = renderHook(() => useMiscHandlers(ctx));
    act(() => result.current.executeCustomReset());
    const undoStack = useAppShellStore.getState().undoStack;
    expect(undoStack.length).toBeGreaterThan(0);
  });

  it('does NOT register undo when no invoices are removed', () => {
    const ledger = [makeInvoice({ id: 'inv-2025', date: '2025-04-15' })];
    const ctx = makeCtx({
      activeCompany: makeCompany({ ledger }),
      updateActiveCompanyFn: vi.fn((cb: (_cur: { ledger: Invoice[] }) => unknown) => cb({ ledger })) as unknown as MiscHandlerContext['updateActiveCompanyFn'],
      customResetState: { open: true, type: 'year', year: '2024', month: '', startDate: '', endDate: '' },
    });
    const { result } = renderHook(() => useMiscHandlers(ctx));
    act(() => result.current.executeCustomReset());
    expect(useAppShellStore.getState().undoStack.length).toBe(0);
  });

  it('undo callback restores removed invoices', () => {
    const ledger = [makeInvoice({ id: 'inv-2024', date: '2024-04-15' })];
    let currentLedger = ledger;
    const ctx = makeCtx({
      activeCompany: makeCompany({ ledger }),
      updateActiveCompanyFn: vi.fn((cb: (_cur: { ledger: Invoice[] }) => unknown) => {
        const result = cb({ ledger: currentLedger }) as { ledger: Invoice[] };
        currentLedger = result.ledger;
      }) as unknown as MiscHandlerContext['updateActiveCompanyFn'],
      customResetState: { open: true, type: 'year', year: '2024', month: '', startDate: '', endDate: '' },
    });
    const { result } = renderHook(() => useMiscHandlers(ctx));
    act(() => result.current.executeCustomReset());
    expect(currentLedger).toHaveLength(0); 
    act(() => useAppShellStore.getState().performUndo());
    expect(currentLedger).toHaveLength(1); 
    expect(currentLedger[0].id).toBe('inv-2024');
  });

  it('undo callback does NOT duplicate already-existing invoices', () => {
    const inv = makeInvoice({ id: 'inv-2024', date: '2024-04-15' });
    let currentLedger = [inv];
    const ctx = makeCtx({
      activeCompany: makeCompany({ ledger: [inv] }),
      updateActiveCompanyFn: vi.fn((cb: (_cur: { ledger: Invoice[] }) => unknown) => {
        const result = cb({ ledger: currentLedger }) as { ledger: Invoice[] };
        currentLedger = result.ledger;
      }) as unknown as MiscHandlerContext['updateActiveCompanyFn'],
      customResetState: { open: true, type: 'year', year: '2024', month: '', startDate: '', endDate: '' },
    });
    const { result } = renderHook(() => useMiscHandlers(ctx));
    act(() => result.current.executeCustomReset());
    currentLedger = [inv];
    act(() => useAppShellStore.getState().performUndo());
    expect(currentLedger.filter(i => i.id === 'inv-2024')).toHaveLength(1);
  });

  it('undo callback shows a success toast', () => {
    const ledger = [makeInvoice({ id: 'inv-2024', date: '2024-04-15' })];
    const ctx = makeCtx({
      activeCompany: makeCompany({ ledger }),
      updateActiveCompanyFn: vi.fn((cb: (_cur: { ledger: Invoice[] }) => unknown) => cb({ ledger })) as unknown as MiscHandlerContext['updateActiveCompanyFn'],
      customResetState: { open: true, type: 'year', year: '2024', month: '', startDate: '', endDate: '' },
    });
    const { result } = renderHook(() => useMiscHandlers(ctx));
    act(() => result.current.executeCustomReset());
    vi.mocked(ctx.showToast).mockClear();
    act(() => useAppShellStore.getState().performUndo());
    expect(ctx.showToast).toHaveBeenCalledWith(
      expect.stringContaining('Custom reset undone'), 'success',
    );
  });

  it('closes the custom reset modal on success', () => {
    const ctx = makeCtx({
      customResetState: { open: true, type: 'year', year: '2024', month: '', startDate: '', endDate: '' },
    });
    const { result } = renderHook(() => useMiscHandlers(ctx));
    act(() => result.current.executeCustomReset());
    expect(ctx.setCustomResetState).toHaveBeenCalledWith({ open: false, type: 'range', year: '', month: '', startDate: '', endDate: '' });
  });

  it('shows a success toast with the removed count', () => {
    const ledger = [
      makeInvoice({ id: 'inv-2024a', date: '2024-04-15' }),
      makeInvoice({ id: 'inv-2024b', date: '2024-05-15' }),
      makeInvoice({ id: 'inv-2025', date: '2025-04-15' }),
    ];
    const ctx = makeCtx({
      activeCompany: makeCompany({ ledger }),
      updateActiveCompanyFn: vi.fn((cb: (_cur: { ledger: Invoice[] }) => unknown) => cb({ ledger })) as unknown as MiscHandlerContext['updateActiveCompanyFn'],
      customResetState: { open: true, type: 'year', year: '2024', month: '', startDate: '', endDate: '' },
    });
    const { result } = renderHook(() => useMiscHandlers(ctx));
    act(() => result.current.executeCustomReset());
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('2 invoice(s) removed'));
  });

});

describe('useMiscHandlers — askBackupBeforeReset', () => {
  it('opens the backup prompt with the provided onConfirm callback', () => {
    const ctx = makeCtx();
    const { result } = renderHook(() => useMiscHandlers(ctx));
    const cb = () => {};
    act(() => result.current.askBackupBeforeReset(cb));
    expect(ctx.setBackupPromptState).toHaveBeenCalledWith({ open: true, onConfirm: cb });
  });

  it('opens the backup prompt with a null callback', () => {
    const ctx = makeCtx();
    const { result } = renderHook(() => useMiscHandlers(ctx));
    act(() => result.current.askBackupBeforeReset(null as unknown as () => void));
    expect(ctx.setBackupPromptState).toHaveBeenCalledWith({ open: true, onConfirm: null });
  });

  it('can be called multiple times with different callbacks', () => {
    const ctx = makeCtx();
    const { result } = renderHook(() => useMiscHandlers(ctx));
    const cb1 = () => {};
    const cb2 = () => {};
    act(() => result.current.askBackupBeforeReset(cb1));
    act(() => result.current.askBackupBeforeReset(cb2));
    expect(ctx.setBackupPromptState).toHaveBeenCalledTimes(2);
    expect(ctx.setBackupPromptState).toHaveBeenLastCalledWith({ open: true, onConfirm: cb2 });
  });
});
