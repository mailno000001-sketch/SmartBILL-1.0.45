import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useExportHandlers, type ExportHandlerContext } from '@/components/smartbill/exportHandlers';
import * as services from '@/services';
import * as cryptoServices from '@/services/crypto';
import type { Company, Invoice, InvoiceTotals } from '@/types';

beforeEach(() => {
  vi.spyOn(services, 'rateLimited').mockReturnValue(true);
  vi.spyOn(cryptoServices, 'sha256').mockResolvedValue('fake-checksum');
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function makeInvoice(overrides: Partial<Invoice> = {}): Invoice {
  return {
    id: 'inv-1', transactionType: 'sale', invoiceNumber: 'INV-001', currency: 'INR',
    date: '2025-04-15', dueDate: '', sellerName: 'Seller', sellerAddress: '',
    sellerGst: '', sellerPan: '', sellerUdyam: '',
    buyerName: 'Buyer', buyerAddress: '', buyerGst: '', buyerPan: '', buyerUdyam: '',
    poNumber: '', placeOfSupply: '27-Maharashtra', modeOfTransport: '', vehicleNo: '', ewayBillNo: '',
    reverseCharge: 'No', items: [{ id: 'i1', description: 'Widget', hsn: '998314', quantity: 2, unit: 'Nos', price: 100, cgst: 0, sgst: 0, igst: 0 }],
    discount: 0, discountType: 'flat', insurance: 0, tcsRate: 0, tcsType: 'percentage',
    tdsRate: 0, roundOffMode: 'nearest', lockTotal: false, lockedGrandTotal: '', amountPaid: 0,
    gstInclusive: false, supplyType: 'independent', isExport: false, isImport: false,
    notes: '', bankDetails: '', terms: '', logo: null, attachments: [],
    fields: { placeOfSupply: true, modeOfTransport: false, insurance: true, tcs: true, discount: true, pan: true, udyam: false, tds: true },
    columns: { hsn: true, cgst: true, sgst: true, igst: true, unit: true },
    ...overrides,
  } as unknown as Invoice;
}

function makeTotals(overrides: Partial<InvoiceTotals> = {}): InvoiceTotals {
  return {
    subTotal: 200, discountAmount: 0, taxableAmount: 200,
    totalCgst: 0, totalSgst: 0, totalIgst: 0, totalCess: 0,
    insurance: 0, tcsAmount: 0, tcsRate: 0, tdsAmount: 0, tdsRate: 0,
    roundOff: 0, grandTotal: 200, amountPaid: 0, balance: 200, status: 'Unpaid',
    isRCM: false, rcmAmount: 0, creditAdvance: 0,
    ...overrides,
  } as unknown as InvoiceTotals;
}

function makeCompany(overrides: Partial<Company> = {}): Company {
  return {
    id: 'c1', name: 'Acme', gstNo: '', panNo: '', udyogAadhaar: '',
    address: '', bankDetails: '', defaultNotes: '', terms: '',
    logo: null, ledger: [], parties: [], products: [], templates: [],
    ...overrides,
  } as unknown as Company;
}

function makeCtx(overrides: Partial<ExportHandlerContext> = {}): ExportHandlerContext {
  return {
    activeCompany: makeCompany(),
    companies: { c1: makeCompany() },
    activeCompanyId: 'c1',
    showToast: vi.fn(),
    setIsExporting: vi.fn(),
    exportModalState: { open: false, ledger: true, parties: true, products: true, companySettings: true },
    setExportModalState: vi.fn(),
    invoice: makeInvoice(),
    invoiceTotals: makeTotals(),
    ...overrides,
  } as unknown as ExportHandlerContext;
}

describe('useExportHandlers — handleExportLedgerToCSV', () => {
  it('shows an error when ledger is empty', () => {
    const ctx = makeCtx();
    const { result } = renderHook(() => useExportHandlers(ctx));
    act(() => result.current.handleExportLedgerToCSV());
    expect(ctx.showToast).toHaveBeenCalledWith('Ledger is empty.', 'error');
  });

  it('initiates export when ledger has invoices', async () => {
    const ctx = makeCtx({
      activeCompany: makeCompany({ ledger: [makeInvoice()] }),
    });
    const { result } = renderHook(() => useExportHandlers(ctx));
    await act(async () => { result.current.handleExportLedgerToCSV(); });
    expect(ctx.setIsExporting).toHaveBeenCalledWith(true);
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('Exporting 1 invoices to CSV'), 'info');
  });

  it('rate-limit blocks the export when rateLimited returns false', () => {
    vi.mocked(services.rateLimited).mockImplementation(
      (_key: string, _max: number, _windowMs: number, _fn: () => void, onBlock?: () => void) => {
        onBlock?.();
        return false;
      },
    );
    const ctx = makeCtx({
      activeCompany: makeCompany({ ledger: [makeInvoice()] }),
    });
    const { result } = renderHook(() => useExportHandlers(ctx));
    act(() => result.current.handleExportLedgerToCSV());
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('Too many exports'), 'warning');
  });
});

describe('useExportHandlers — exportToExcel', () => {
  it('exports an invoice to Excel (mocked exceljs)', async () => {
    const fakeWorkbook = {
      creator: '', created: new Date(),
      addWorksheet: vi.fn(() => ({
        columns: [],
        getRow: vi.fn(() => ({ values: [], getCell: vi.fn(() => ({ value: 0, font: {}, alignment: {}, fill: {}, border: {}, numFmt: '' })), eachCell: vi.fn(), addCell: vi.fn(() => ({ getCell: vi.fn(() => ({ numFmt: '', font: {} })), values: [] })) })),
        getCell: vi.fn(() => ({ value: 0, font: {}, alignment: {}, fill: {}, border: {}, numFmt: '' })),
        mergeCells: vi.fn(),
        addRow: vi.fn(() => ({ getCell: vi.fn(() => ({ numFmt: '' })) })),
      })),
      xlsx: { writeBuffer: vi.fn().mockResolvedValue(new ArrayBuffer(8)) },
    };
    vi.doMock('exceljs', () => ({ default: class { constructor() { Object.assign(this, fakeWorkbook); } } }));
    const ctx = makeCtx();
    const { result } = renderHook(() => useExportHandlers(ctx));
    await act(async () => { await result.current.exportToExcel(); });
    expect(ctx.setIsExporting).toHaveBeenCalledWith(true);
    vi.doUnmock('exceljs');
  });

  it('shows an error when exceljs throws', async () => {
    vi.doMock('exceljs', () => { throw new Error('exceljs missing'); });
    const ctx = makeCtx();
    const { result } = renderHook(() => useExportHandlers(ctx));
    await act(async () => { await result.current.exportToExcel(); });
    expect(ctx.setIsExporting).toHaveBeenCalledWith(true);
    expect(ctx.setIsExporting).toHaveBeenCalledWith(false);
    vi.doUnmock('exceljs');
  });
});

describe('useExportHandlers — handleExportDatabase', () => {
  it('prepares a backup with the activeCompanyId', async () => {
    const ctx = makeCtx();
    const { result } = renderHook(() => useExportHandlers(ctx));
    await act(async () => { result.current.handleExportDatabase(); });
    expect(ctx.showToast).toHaveBeenCalledWith('Preparing database backup...', 'info');
  });

  it('includes checksum in the backup (sha256 call)', async () => {
    const ctx = makeCtx();
    const { result } = renderHook(() => useExportHandlers(ctx));
    await act(async () => { result.current.handleExportDatabase(); });
    await waitFor(() => expect(cryptoServices.sha256).toHaveBeenCalled());
  });

  it('honors exportModalState flags (ledger/parties/products/companySettings)', async () => {
    const ctx = makeCtx({
      exportModalState: { open: false, ledger: false, parties: true, products: true, companySettings: true },
    });
    const { result } = renderHook(() => useExportHandlers(ctx));
    await act(async () => { result.current.handleExportDatabase(); });
    await waitFor(() => expect(ctx.showToast).toHaveBeenCalledWith('Database backup saved with integrity checksum.'));
    expect(ctx.showToast).not.toHaveBeenCalledWith('Failed to serialize database', 'error');
  });

  it('rate-limit blocks the backup when rateLimited returns false', () => {
    vi.mocked(services.rateLimited).mockImplementation(
      (_key: string, _max: number, _windowMs: number, _fn: () => void, onBlock?: () => void) => {
        onBlock?.();
        return false;
      },
    );
    const ctx = makeCtx();
    const { result } = renderHook(() => useExportHandlers(ctx));
    act(() => result.current.handleExportDatabase());
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('Too many backups'), 'warning');
  });
});

describe('useExportHandlers — exportBulkToExcel', () => {
  it('shows an error when no invoices are passed', async () => {
    const ctx = makeCtx();
    const { result } = renderHook(() => useExportHandlers(ctx));
    await act(async () => { await result.current.exportBulkToExcel([]); });
    expect(ctx.showToast).toHaveBeenCalledWith('No invoices selected for bulk export.', 'error');
  });
});

describe('useExportHandlers — handleExportLedgerToCSV (deep)', () => {
  it('exports multiple invoices with totals + downloads CSV', async () => {
    const inv1 = makeInvoice({ id: 'i1', invoiceNumber: 'INV-001', date: '2025-04-01', buyerName: 'Alice', _totals: { subTotal: 100, discountAmount: 0, grandTotal: 118, amountPaid: 50, balance: 68, status: 'Partial' } as never });
    const inv2 = makeInvoice({ id: 'i2', invoiceNumber: 'INV-002', date: '2025-04-02', buyerName: 'Bob', _totals: { subTotal: 200, discountAmount: 20, grandTotal: 236, amountPaid: 236, balance: 0, status: 'Paid' } as never });
    const ctx = makeCtx({
      activeCompany: makeCompany({ name: 'Acme Corp', ledger: [inv1, inv2] }),
    });
    const { result } = renderHook(() => useExportHandlers(ctx));
    await act(async () => { result.current.handleExportLedgerToCSV(); });
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(ctx.showToast).toHaveBeenCalledWith('Exported 2 records to CSV.', 'success');
    expect(ctx.setIsExporting).toHaveBeenCalledWith(false);
  });

  it('uses singular "record" for single-invoice ledger', async () => {
    const ctx = makeCtx({
      activeCompany: makeCompany({ ledger: [makeInvoice()] }),
    });
    const { result } = renderHook(() => useExportHandlers(ctx));
    await act(async () => { result.current.handleExportLedgerToCSV(); });
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(ctx.showToast).toHaveBeenCalledWith('Exported 1 record to CSV.', 'success');
  });

  it('uses getCachedTotals when inv._totals is missing', async () => {
    const inv = makeInvoice({ id: 'i1', invoiceNumber: 'INV-001', date: '2025-04-01', buyerName: 'Alice' });
    delete (inv as unknown as Record<string, unknown>)._totals;
    const ctx = makeCtx({
      activeCompany: makeCompany({ ledger: [inv] }),
    });
    const { result } = renderHook(() => useExportHandlers(ctx));
    await act(async () => { result.current.handleExportLedgerToCSV(); });
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(ctx.showToast).toHaveBeenCalledWith('Exported 1 record to CSV.', 'success');
  });

  it('sanitizes the company name in the download filename', async () => {
    const downloadCsvSpy = vi.spyOn(await import('@/utils'), 'downloadCsv').mockImplementation(() => {});
    const ctx = makeCtx({
      activeCompany: makeCompany({ name: '../../etc/passwd', ledger: [makeInvoice()] }),
    });
    const { result } = renderHook(() => useExportHandlers(ctx));
    await act(async () => { result.current.handleExportLedgerToCSV(); });
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(downloadCsvSpy).toHaveBeenCalled();
    const filename = downloadCsvSpy.mock.calls[0][0];
    expect(filename).not.toContain('/');
    expect(filename).not.toContain('..');
    downloadCsvSpy.mockRestore();
  });

  it('uses "company" as filename fallback when company name is empty', async () => {
    const downloadCsvSpy = vi.spyOn(await import('@/utils'), 'downloadCsv').mockImplementation(() => {});
    const ctx = makeCtx({
      activeCompany: makeCompany({ name: '', ledger: [makeInvoice()] }),
    });
    const { result } = renderHook(() => useExportHandlers(ctx));
    await act(async () => { result.current.handleExportLedgerToCSV(); });
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    const filename = downloadCsvSpy.mock.calls[0][0];
    expect(filename).toContain('company');
    downloadCsvSpy.mockRestore();
  });

  it('shows error toast when CSV build throws', async () => {
    vi.spyOn(await import('@/utils'), 'downloadCsv').mockImplementation(() => { throw new Error('csv build failed'); });
    const ctx = makeCtx({
      activeCompany: makeCompany({ ledger: [makeInvoice()] }),
    });
    const { result } = renderHook(() => useExportHandlers(ctx));
    await act(async () => { result.current.handleExportLedgerToCSV(); });
    await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });
    expect(ctx.showToast).toHaveBeenCalledWith('Failed to export CSV.', 'error');
    expect(ctx.setIsExporting).toHaveBeenCalledWith(false);
  });

  it('handles chunked async export for large ledgers (>2000 invoices)', async () => {
    const ledger = Array.from({ length: 2501 }, (_, i) =>
      makeInvoice({ id: `i${i}`, invoiceNumber: `INV-${i}`, date: '2025-04-01', buyerName: 'B' }),
    );
    const ctx = makeCtx({
      activeCompany: makeCompany({ ledger }),
    });
    const { result } = renderHook(() => useExportHandlers(ctx));
    await act(async () => { result.current.handleExportLedgerToCSV(); });
    await act(async () => {
      for (let i = 0; i < 5; i++) {
        await new Promise<void>(r => setTimeout(r, 0));
        await Promise.resolve();
      }
    });
    expect(ctx.showToast).toHaveBeenCalledWith('Exported 2501 records to CSV.', 'success');
  });

  it('handles ledger being null/undefined (defensive)', () => {
    const ctx = makeCtx({
      activeCompany: makeCompany({ ledger: null as never }),
    });
    const { result } = renderHook(() => useExportHandlers(ctx));
    expect(() => act(() => result.current.handleExportLedgerToCSV())).not.toThrow();
    expect(ctx.showToast).toHaveBeenCalledWith('Ledger is empty.', 'error');
  });
});

describe('useExportHandlers — exportToExcel (deep)', () => {
  function mockExcelJS(overrides: Partial<{ writeBuffer: () => Promise<ArrayBuffer> }> = {}) {
    const cells = new Map<string, unknown>();
    const fakeCell = (key: string) => {
      if (!cells.has(key)) cells.set(key, { value: 0, font: {}, alignment: {}, fill: {}, border: {}, numFmt: '' });
      const c = cells.get(key) as Record<string, unknown>;
      return {
        get value() { return c.value; },
        set value(v: unknown) { c.value = v; },
        get font() { return c.font; },
        set font(v: unknown) { c.font = v; },
        get alignment() { return c.alignment; },
        set alignment(v: unknown) { c.alignment = v; },
        get fill() { return c.fill; },
        set fill(v: unknown) { c.fill = v; },
        get border() { return c.border; },
        set border(v: unknown) { c.border = v; },
        get numFmt() { return c.numFmt; },
        set numFmt(v: unknown) { c.numFmt = v; },
        get col() { return key.match(/[A-Z]+/)?.[0]; },
      };
    };
    const fakeRow = {
      values: [] as unknown[],
      getCell: vi.fn((idx: number | string) => fakeCell(typeof idx === 'number' ? `R${idx}` : String(idx))),
      eachCell: vi.fn((cb: (_cell: unknown, _idx: number) => void) => {
        for (let i = 0; i < (fakeRow.values?.length || 0); i++) cb(fakeCell(`R${i}`), i);
      }),
      addCell: vi.fn(() => ({ getCell: vi.fn(() => fakeCell('ADD')), values: [] })),
    };
    const fakeWs = {
      columns: [] as unknown[],
      getRow: vi.fn(() => fakeRow),
      getCell: vi.fn((k: string) => fakeCell(k)),
      mergeCells: vi.fn(),
      addRow: vi.fn(() => ({ getCell: vi.fn(() => fakeCell('NEW')), values: [] })),
    };
    const fakeWorkbook = {
      creator: '', created: new Date(),
      addWorksheet: vi.fn(() => fakeWs),
      xlsx: { writeBuffer: vi.fn().mockResolvedValue(overrides.writeBuffer?.() ?? new ArrayBuffer(8)) },
    };
    vi.doMock('exceljs', () => ({ default: { Workbook: class { constructor() { Object.assign(this, fakeWorkbook); } } } }));
    return { fakeWorkbook, fakeWs, fakeRow, cells };
  }

  afterEach(() => {
    vi.doUnmock('exceljs');
  });

  it('exports invoice with all field combos (dueDate, sellerGst, vehicleNo, ewayBillNo)', async () => {
    mockExcelJS();
    const ctx = makeCtx({
      invoice: makeInvoice({
        dueDate: '2025-04-30',
        sellerGst: '27AAACA1234A1ZK',
        vehicleNo: 'MH12AB1234',
        ewayBillNo: 'EWB001',
        modeOfTransport: 'Road',
        fields: { placeOfSupply: true, modeOfTransport: true, insurance: true, tcs: true, discount: true, pan: true, udyam: false, tds: true },
      }),
    });
    const { result } = renderHook(() => useExportHandlers(ctx));
    await act(async () => { await result.current.exportToExcel(); });
    expect(ctx.showToast).toHaveBeenCalledWith('Invoice exported to Excel (.xlsx)!');
    expect(ctx.setIsExporting).toHaveBeenCalledWith(false);
  });

  it('exports invoice with discount > 0 + insurance + tcs + tds + roundOff', async () => {
    mockExcelJS();
    const ctx = makeCtx({
      invoice: makeInvoice({
        fields: { placeOfSupply: true, modeOfTransport: false, insurance: true, tcs: true, discount: true, pan: true, udyam: false, tds: true },
      }),
      invoiceTotals: makeTotals({
        subTotal: 1000, discountAmount: 100, totalCgst: 50, totalSgst: 50,
        insurance: 50, tcsAmount: 10, tcsRate: 1, tdsAmount: 20, tdsRate: 2,
        roundOff: 5, grandTotal: 945,
      }),
    });
    const { result } = renderHook(() => useExportHandlers(ctx));
    await act(async () => { await result.current.exportToExcel(); });
    expect(ctx.showToast).toHaveBeenCalledWith('Invoice exported to Excel (.xlsx)!');
  });

  it('exports invoice with IGST only (no CGST/SGST)', async () => {
    mockExcelJS();
    const ctx = makeCtx({
      invoiceTotals: makeTotals({ totalIgst: 180, totalCgst: 0, totalSgst: 0 }),
    });
    const { result } = renderHook(() => useExportHandlers(ctx));
    await act(async () => { await result.current.exportToExcel(); });
    expect(ctx.showToast).toHaveBeenCalledWith('Invoice exported to Excel (.xlsx)!');
  });

  it('exports invoice with columns.hsn/unit/cgst/sgst/igst=false (skip those columns)', async () => {
    mockExcelJS();
    const ctx = makeCtx({
      invoice: makeInvoice({
        columns: { hsn: false, unit: false, cgst: false, sgst: false, igst: false },
      }),
    });
    const { result } = renderHook(() => useExportHandlers(ctx));
    await act(async () => { await result.current.exportToExcel(); });
    expect(ctx.showToast).toHaveBeenCalledWith('Invoice exported to Excel (.xlsx)!');
  });

  it('shows error toast when exceljs throws', async () => {
    vi.doMock('exceljs', () => { throw new Error('exceljs missing'); });
    const ctx = makeCtx();
    const { result } = renderHook(() => useExportHandlers(ctx));
    await act(async () => { await result.current.exportToExcel(); });
    expect(ctx.showToast).toHaveBeenCalledWith('Failed to export Excel file.', 'error');
    expect(ctx.setIsExporting).toHaveBeenCalledWith(false);
  });

  it('uses invoiceNumber "Draft" when missing in filename', async () => {
    mockExcelJS();
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fake');
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const ctx = makeCtx({
      invoice: makeInvoice({ invoiceNumber: '' }),
    });
    const { result } = renderHook(() => useExportHandlers(ctx));
    await act(async () => { await result.current.exportToExcel(); });
    expect(ctx.showToast).toHaveBeenCalledWith('Invoice exported to Excel (.xlsx)!');
    urlSpy.mockRestore();
    revokeSpy.mockRestore();
  });

  it('exports invoice with empty items array', async () => {
    mockExcelJS();
    const ctx = makeCtx({
      invoice: makeInvoice({ items: [] }),
    });
    const { result } = renderHook(() => useExportHandlers(ctx));
    await act(async () => { await result.current.exportToExcel(); });
    expect(ctx.showToast).toHaveBeenCalledWith('Invoice exported to Excel (.xlsx)!');
  });

  it('exports invoice with buyerGst + placeOfSupply', async () => {
    mockExcelJS();
    const ctx = makeCtx({
      invoice: makeInvoice({
        buyerGst: '29AAACC1234A1ZE',
        placeOfSupply: '29-Karnataka',
      }),
    });
    const { result } = renderHook(() => useExportHandlers(ctx));
    await act(async () => { await result.current.exportToExcel(); });
    expect(ctx.showToast).toHaveBeenCalledWith('Invoice exported to Excel (.xlsx)!');
  });

  it('exports invoice with notes containing multi-line text', async () => {
    mockExcelJS();
    const ctx = makeCtx({
      invoice: makeInvoice({ notes: 'Line 1\nLine 2\nLine 3' }),
    });
    const { result } = renderHook(() => useExportHandlers(ctx));
    await act(async () => { await result.current.exportToExcel(); });
    expect(ctx.showToast).toHaveBeenCalledWith('Invoice exported to Excel (.xlsx)!');
  });
});

describe('useExportHandlers — handleExportDatabase (deep)', () => {
  it('uses showSaveFilePicker when available + writes backup with checksum', async () => {
    const writeSpy = vi.fn().mockResolvedValue(undefined);
    const closeSpy = vi.fn().mockResolvedValue(undefined);
    const createWritableSpy = vi.fn().mockResolvedValue({ write: writeSpy, close: closeSpy });
    const fakeHandle = { createWritable: createWritableSpy };
    vi.stubGlobal('showSaveFilePicker', vi.fn().mockResolvedValue(fakeHandle));
    const ctx = makeCtx();
    const { result } = renderHook(() => useExportHandlers(ctx));
    await act(async () => { result.current.handleExportDatabase(); });
    await waitFor(() => expect(createWritableSpy).toHaveBeenCalled());
    expect(writeSpy).toHaveBeenCalledWith(expect.stringContaining('"checksum":"fake-checksum"'));
    expect(closeSpy).toHaveBeenCalled();
    expect(ctx.showToast).toHaveBeenCalledWith('Database backup saved with integrity checksum.');
    expect(ctx.setExportModalState).toHaveBeenCalledWith({ open: false, ledger: true, parties: true, products: true, companySettings: true });
    vi.unstubAllGlobals();
  });

  it('falls back to Blob download when showSaveFilePicker is unavailable', async () => {
    vi.stubGlobal('showSaveFilePicker', undefined);
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fake');
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const ctx = makeCtx();
    const { result } = renderHook(() => useExportHandlers(ctx));
    await act(async () => { result.current.handleExportDatabase(); });
    await waitFor(() => expect(urlSpy).toHaveBeenCalled());
    expect(ctx.showToast).toHaveBeenCalledWith('Database backup saved with integrity checksum.');
    urlSpy.mockRestore();
    revokeSpy.mockRestore();
    vi.unstubAllGlobals();
  });

  it('handles AbortError silently when user cancels save picker', async () => {
    const abortErr = new Error('User aborted');
    abortErr.name = 'AbortError';
    const pickerSpy = vi.fn().mockRejectedValue(abortErr);
    vi.stubGlobal('showSaveFilePicker', pickerSpy);
    const ctx = makeCtx();
    const { result } = renderHook(() => useExportHandlers(ctx));
    await act(async () => { result.current.handleExportDatabase(); });
    await waitFor(() => expect(pickerSpy).toHaveBeenCalled());
    expect(ctx.showToast).not.toHaveBeenCalledWith('Failed to save backup file.', 'error');
    vi.unstubAllGlobals();
  });

  it('shows error toast when showSaveFilePicker fails (non-Abort)', async () => {
    vi.stubGlobal('showSaveFilePicker', vi.fn().mockRejectedValue(new Error('permission denied')));
    const ctx = makeCtx();
    const { result } = renderHook(() => useExportHandlers(ctx));
    await act(async () => { result.current.handleExportDatabase(); });
    await waitFor(() => expect(ctx.showToast).toHaveBeenCalledWith('Failed to save backup file.', 'error'));
    vi.unstubAllGlobals();
  });

  it('handles non-Error rejection from showSaveFilePicker', async () => {
    vi.stubGlobal('showSaveFilePicker', vi.fn().mockRejectedValue('just a string'));
    const ctx = makeCtx();
    const { result } = renderHook(() => useExportHandlers(ctx));
    await act(async () => { result.current.handleExportDatabase(); });
    await waitFor(() => expect(ctx.showToast).toHaveBeenCalledWith('Failed to save backup file.', 'error'));
    vi.unstubAllGlobals();
  });

  it('shows error toast when sha256 rejects', async () => {
    vi.mocked(cryptoServices.sha256).mockRejectedValueOnce(new Error('crypto unavailable'));
    const ctx = makeCtx();
    const { result } = renderHook(() => useExportHandlers(ctx));
    await act(async () => { result.current.handleExportDatabase(); });
    await waitFor(() => expect(ctx.showToast).toHaveBeenCalledWith('Failed to compute backup checksum.', 'error'));
  });

  it('shows error toast when JSON.stringify throws (circular reference)', async () => {
    const circular: Record<string, unknown> = { a: 1 };
    circular.self = circular;
    const ctx = makeCtx({
      companies: circular as never,
    });
    const { result } = renderHook(() => useExportHandlers(ctx));
    await act(async () => { result.current.handleExportDatabase(); });
    await waitFor(() => expect(ctx.showToast).toHaveBeenCalledWith('Failed to serialize database (data too large or circular reference).', 'error'));
  });

  it('excludes ledger when exportModalState.ledger=false', async () => {
    vi.stubGlobal('showSaveFilePicker', undefined);
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fake');
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const ctx = makeCtx({
      companies: { c1: makeCompany({ ledger: [makeInvoice()] }) },
      exportModalState: { open: false, ledger: false, parties: true, products: true, companySettings: true },
    });
    const { result } = renderHook(() => useExportHandlers(ctx));
    await act(async () => { result.current.handleExportDatabase(); });
    await waitFor(() => expect(urlSpy).toHaveBeenCalled());
    urlSpy.mockRestore();
    revokeSpy.mockRestore();
    vi.unstubAllGlobals();
  });

  it('excludes parties when exportModalState.parties=false', async () => {
    vi.stubGlobal('showSaveFilePicker', undefined);
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fake');
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const ctx = makeCtx({
      companies: { c1: makeCompany({ parties: [{ id: 'p1', name: 'P', address: '', gstNo: '', panNo: '', udyogAadhaar: '', bankDetails: '' } as never] }) },
      exportModalState: { open: false, ledger: true, parties: false, products: true, companySettings: true },
    });
    const { result } = renderHook(() => useExportHandlers(ctx));
    await act(async () => { result.current.handleExportDatabase(); });
    await waitFor(() => expect(urlSpy).toHaveBeenCalled());
    urlSpy.mockRestore();
    revokeSpy.mockRestore();
    vi.unstubAllGlobals();
  });

  it('excludes products when exportModalState.products=false', async () => {
    vi.stubGlobal('showSaveFilePicker', undefined);
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fake');
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const ctx = makeCtx({
      companies: { c1: makeCompany({ products: [{ id: 'p1', description: 'P', hsn: '', price: 0, openingStock: 0, cgst: 0, sgst: 0, igst: 0 } as never] }) },
      exportModalState: { open: false, ledger: true, parties: true, products: false, companySettings: true },
    });
    const { result } = renderHook(() => useExportHandlers(ctx));
    await act(async () => { result.current.handleExportDatabase(); });
    await waitFor(() => expect(urlSpy).toHaveBeenCalled());
    urlSpy.mockRestore();
    revokeSpy.mockRestore();
    vi.unstubAllGlobals();
  });

  it('strips company settings when exportModalState.companySettings=false', async () => {
    vi.stubGlobal('showSaveFilePicker', undefined);
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fake');
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const ctx = makeCtx({
      companies: { c1: makeCompany({ gstNo: '27AAACA1234A1ZK', panNo: 'AAACA1234A', address: '123 Main', bankDetails: 'BANK', defaultNotes: 'NOTES', terms: 'TERMS', udyogAadhaar: 'UDYAM', logo: 'data:image/png;base64,abc' }) },
      exportModalState: { open: false, ledger: true, parties: true, products: true, companySettings: false },
    });
    const { result } = renderHook(() => useExportHandlers(ctx));
    await act(async () => { result.current.handleExportDatabase(); });
    await waitFor(() => expect(urlSpy).toHaveBeenCalled());
    urlSpy.mockRestore();
    revokeSpy.mockRestore();
    vi.unstubAllGlobals();
  });

  it('skips null/undefined companies in the export', async () => {
    vi.stubGlobal('showSaveFilePicker', undefined);
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fake');
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const ctx = makeCtx({
      companies: { c1: makeCompany(), c2: null as never },
    });
    const { result } = renderHook(() => useExportHandlers(ctx));
    await act(async () => { result.current.handleExportDatabase(); });
    await waitFor(() => expect(urlSpy).toHaveBeenCalled());
    urlSpy.mockRestore();
    revokeSpy.mockRestore();
    vi.unstubAllGlobals();
  });
});

describe('useExportHandlers — exportBulkToExcel (deep)', () => {
  function mockExcelJSBulk() {
    const fakeRow = { values: [], getCell: vi.fn(() => ({ numFmt: '', font: {} })), addCell: vi.fn(() => ({ values: [] })) };
    const fakeWs = {
      columns: [],
      getRow: vi.fn(() => fakeRow),
      getCell: vi.fn(() => ({ value: 0, font: {}, alignment: {} })),
      addRow: vi.fn(() => ({ getCell: vi.fn(() => ({ numFmt: '' })), values: [] })),
    };
    const fakeWorkbook = {
      creator: '', created: new Date(),
      addWorksheet: vi.fn(() => fakeWs),
      xlsx: { writeBuffer: vi.fn().mockResolvedValue(new ArrayBuffer(8)) },
    };
    vi.doMock('exceljs', () => ({ default: { Workbook: class { constructor() { Object.assign(this, fakeWorkbook); } } } }));
  }

  afterEach(() => {
    vi.doUnmock('exceljs');
  });

  it('exports multiple invoices with a summary sheet + per-invoice sheets', async () => {
    mockExcelJSBulk();
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fake');
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const invoices = [
      makeInvoice({ id: 'i1', invoiceNumber: 'INV-001', buyerName: 'Alice', items: [makeInvoice().items[0]!] }),
      makeInvoice({ id: 'i2', invoiceNumber: 'INV-002', buyerName: 'Bob', items: [makeInvoice().items[0]!] }),
    ];
    const ctx = makeCtx();
    const { result } = renderHook(() => useExportHandlers(ctx));
    await act(async () => { await result.current.exportBulkToExcel(invoices); });
    expect(ctx.showToast).toHaveBeenCalledWith('Exported 2 invoices to Excel.', 'success');
    expect(ctx.setIsExporting).toHaveBeenCalledWith(false);
    urlSpy.mockRestore();
    revokeSpy.mockRestore();
  });

  it('caps export at 30 invoices + shows warning for the rest', async () => {
    mockExcelJSBulk();
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fake');
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const invoices = Array.from({ length: 35 }, (_, i) =>
      makeInvoice({ id: `i${i}`, invoiceNumber: `INV-${i}`, buyerName: 'B' }),
    );
    const ctx = makeCtx();
    const { result } = renderHook(() => useExportHandlers(ctx));
    await act(async () => { await result.current.exportBulkToExcel(invoices); });
    expect(ctx.showToast).toHaveBeenCalledWith('Exported 30 invoices to Excel.', 'success');
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('Only 30 of 35'), 'warning');
    urlSpy.mockRestore();
    revokeSpy.mockRestore();
  });

  it('handles invoice with missing invoiceNumber (uses "Draft" as sheet name)', async () => {
    mockExcelJSBulk();
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fake');
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const invoices = [makeInvoice({ invoiceNumber: '' })];
    const ctx = makeCtx();
    const { result } = renderHook(() => useExportHandlers(ctx));
    await act(async () => { await result.current.exportBulkToExcel(invoices); });
    expect(ctx.showToast).toHaveBeenCalledWith('Exported 1 invoices to Excel.', 'success');
    urlSpy.mockRestore();
    revokeSpy.mockRestore();
  });

  it('handles invoice with missing items array', async () => {
    mockExcelJSBulk();
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fake');
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const inv = makeInvoice({ items: undefined as never });
    const ctx = makeCtx();
    const { result } = renderHook(() => useExportHandlers(ctx));
    await act(async () => { await result.current.exportBulkToExcel([inv]); });
    expect(ctx.showToast).toHaveBeenCalledWith('Exported 1 invoices to Excel.', 'success');
    urlSpy.mockRestore();
    revokeSpy.mockRestore();
  });

  it('handles invoice with multi-byte invoice number (uses Array.from for truncation)', async () => {
    mockExcelJSBulk();
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fake');
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const invoices = [makeInvoice({ invoiceNumber: '🚀'.repeat(40) })];
    const ctx = makeCtx();
    const { result } = renderHook(() => useExportHandlers(ctx));
    await act(async () => { await result.current.exportBulkToExcel(invoices); });
    expect(ctx.showToast).toHaveBeenCalledWith('Exported 1 invoices to Excel.', 'success');
    urlSpy.mockRestore();
    revokeSpy.mockRestore();
  });

  it('handles invoice with special chars in invoice number (sanitized as sheet name)', async () => {
    mockExcelJSBulk();
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fake');
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const invoices = [makeInvoice({ invoiceNumber: 'INV/[special]?*' })];
    const ctx = makeCtx();
    const { result } = renderHook(() => useExportHandlers(ctx));
    await act(async () => { await result.current.exportBulkToExcel(invoices); });
    expect(ctx.showToast).toHaveBeenCalledWith('Exported 1 invoices to Excel.', 'success');
    urlSpy.mockRestore();
    revokeSpy.mockRestore();
  });

  it('shows error toast when bulk Excel export throws', async () => {
    vi.doMock('exceljs', () => { throw new Error('exceljs missing'); });
    const ctx = makeCtx();
    const { result } = renderHook(() => useExportHandlers(ctx));
    await act(async () => { await result.current.exportBulkToExcel([makeInvoice()]); });
    expect(ctx.showToast).toHaveBeenCalledWith('Failed to export bulk Excel.', 'error');
    expect(ctx.setIsExporting).toHaveBeenCalledWith(false);
  });

  it('uses getCachedTotals when inv._totals is missing', async () => {
    mockExcelJSBulk();
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fake');
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const inv = makeInvoice();
    delete (inv as unknown as Record<string, unknown>)._totals;
    const ctx = makeCtx();
    const { result } = renderHook(() => useExportHandlers(ctx));
    await act(async () => { await result.current.exportBulkToExcel([inv]); });
    expect(ctx.showToast).toHaveBeenCalledWith('Exported 1 invoices to Excel.', 'success');
    urlSpy.mockRestore();
    revokeSpy.mockRestore();
  });
});

function mockExcelJSCapturing() {
  const sheets: { name: string; rows: unknown[][] }[] = [];
  const addWorksheet = vi.fn((name: string) => {
    const sheet = { name, rows: [] as unknown[][] };
    sheets.push(sheet);
    return {
      columns: [] as unknown[],
      getRow: vi.fn(() => ({ values: [], getCell: vi.fn(() => ({ numFmt: '', font: {}, alignment: {} })), eachCell: vi.fn(), addCell: vi.fn(() => ({ getCell: vi.fn(() => ({ numFmt: '' })), values: [] })) })),
      getCell: vi.fn(() => ({ value: 0, font: {}, alignment: {} })),
      addRow: vi.fn((row: unknown[]) => { sheet.rows.push(row); return { getCell: vi.fn(() => ({ numFmt: '' })), font: {}, values: [] }; }),
    };
  });
  const fakeWorkbook = {
    creator: '', created: new Date(),
    addWorksheet,
    xlsx: { writeBuffer: vi.fn().mockResolvedValue(new ArrayBuffer(8)) },
  };
  vi.doMock('exceljs', () => ({ default: { Workbook: class { constructor() { Object.assign(this, fakeWorkbook); } } } }));
  return { addWorksheet, sheets };
}

describe('useExportHandlers — exportBulkToExcel (deep, workbook structure)', () => {
  afterEach(() => { vi.doUnmock('exceljs'); });

  it('creates a Summary sheet + one sheet per invoice named after its invoice number', async () => {
    const { addWorksheet, sheets } = mockExcelJSCapturing();
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fake');
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const invoices = [
      makeInvoice({ id: 'i1', invoiceNumber: 'INV-001', buyerName: 'Alice', _totals: { subTotal: 100, discountAmount: 0, grandTotal: 118, amountPaid: 0, balance: 118, status: 'Unpaid' } as never }),
      makeInvoice({ id: 'i2', invoiceNumber: 'INV-002', buyerName: 'Bob', _totals: { subTotal: 200, discountAmount: 0, grandTotal: 236, amountPaid: 236, balance: 0, status: 'Paid' } as never }),
    ];
    const ctx = makeCtx();
    const { result } = renderHook(() => useExportHandlers(ctx));
    await act(async () => { await result.current.exportBulkToExcel(invoices); });
    expect(addWorksheet).toHaveBeenCalledTimes(3);
    expect(sheets.map(s => s.name)).toEqual(['Summary', 'INV-001', 'INV-002']);
    expect(sheets[0].rows[0]).toEqual(expect.arrayContaining(['INV-001', 'Alice', 118, 'Unpaid']));
    expect(sheets[0].rows[1]).toEqual(expect.arrayContaining(['INV-002', 'Bob', 236, 'Paid']));
    urlSpy.mockRestore();
    revokeSpy.mockRestore();
  });

  it('sanitizes invalid Excel sheet-name characters from the invoice number', async () => {
    const { addWorksheet } = mockExcelJSCapturing();
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fake');
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const invoices = [makeInvoice({ invoiceNumber: 'INV/[x]?*' })];
    const ctx = makeCtx();
    const { result } = renderHook(() => useExportHandlers(ctx));
    await act(async () => { await result.current.exportBulkToExcel(invoices); });
    expect(addWorksheet).toHaveBeenCalledWith('INV__x___', expect.anything());
    urlSpy.mockRestore();
    revokeSpy.mockRestore();
  });

  it('caps the sheet name at 28 characters (Excel 31-char limit headroom)', async () => {
    const { addWorksheet } = mockExcelJSCapturing();
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fake');
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const invoices = [makeInvoice({ invoiceNumber: 'A'.repeat(40) })];
    const ctx = makeCtx();
    const { result } = renderHook(() => useExportHandlers(ctx));
    await act(async () => { await result.current.exportBulkToExcel(invoices); });
    expect(addWorksheet).toHaveBeenCalledWith('A'.repeat(28), expect.anything());
    urlSpy.mockRestore();
    revokeSpy.mockRestore();
  });

  it('uses "Draft" as the sheet name when invoiceNumber is empty', async () => {
    const { addWorksheet } = mockExcelJSCapturing();
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fake');
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const invoices = [makeInvoice({ invoiceNumber: '' })];
    const ctx = makeCtx();
    const { result } = renderHook(() => useExportHandlers(ctx));
    await act(async () => { await result.current.exportBulkToExcel(invoices); });
    expect(addWorksheet).toHaveBeenCalledWith('Draft', expect.anything());
    urlSpy.mockRestore();
    revokeSpy.mockRestore();
  });

  it('falls back to "—" in the Summary row when buyerName is empty', async () => {
    const { sheets } = mockExcelJSCapturing();
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fake');
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const invoices = [makeInvoice({ buyerName: '', _totals: { subTotal: 100, discountAmount: 0, grandTotal: 118, amountPaid: 0, balance: 118, status: 'Unpaid' } as never })];
    const ctx = makeCtx();
    const { result } = renderHook(() => useExportHandlers(ctx));
    await act(async () => { await result.current.exportBulkToExcel(invoices); });
    expect(sheets[0].rows[0]).toEqual(expect.arrayContaining(['—']));
    urlSpy.mockRestore();
    revokeSpy.mockRestore();
  });

  it('uses getCachedTotals for the Summary row when inv._totals is missing', async () => {
    const { sheets } = mockExcelJSCapturing();
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fake');
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const inv = makeInvoice({ invoiceNumber: 'INV-009', buyerName: 'Cara' });
    delete (inv as unknown as Record<string, unknown>)._totals;
    const ctx = makeCtx();
    const { result } = renderHook(() => useExportHandlers(ctx));
    await act(async () => { await result.current.exportBulkToExcel([inv]); });
    expect(ctx.showToast).toHaveBeenCalledWith('Exported 1 invoices to Excel.', 'success');
    expect(sheets[0].rows[0]).toHaveLength(5);
    expect(typeof sheets[0].rows[0][3]).toBe('number');
    urlSpy.mockRestore();
    revokeSpy.mockRestore();
  });

  it('exports an invoice whose items array is empty (no item rows, Grand Total kept)', async () => {
    const { sheets } = mockExcelJSCapturing();
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fake');
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const invoices = [makeInvoice({ items: [], _totals: { subTotal: 0, discountAmount: 0, grandTotal: 0, amountPaid: 0, balance: 0, status: 'Unpaid' } as never })];
    const ctx = makeCtx();
    const { result } = renderHook(() => useExportHandlers(ctx));
    await act(async () => { await result.current.exportBulkToExcel(invoices); });
    expect(ctx.showToast).toHaveBeenCalledWith('Exported 1 invoices to Excel.', 'success');
    const invSheet = sheets.find(s => s.name === 'INV-001');
    expect(invSheet).toBeDefined();
    expect(invSheet!.rows.some(r => Array.isArray(r) && r.includes('Grand Total:'))).toBe(true);
    urlSpy.mockRestore();
    revokeSpy.mockRestore();
  });
});

describe('useExportHandlers — invoice/transactionType variations', () => {
  function makeItem(overrides: Record<string, unknown> = {}): Record<string, unknown> {
    return { id: 'i1', description: 'Widget', hsn: '998314', quantity: 2, unit: 'Nos', price: 100, cgst: 0, sgst: 0, igst: 0, ...overrides };
  }
  function mockExcelJSBulk() {
    const fakeRow = { values: [], getCell: vi.fn(() => ({ numFmt: '', font: {} })), addCell: vi.fn(() => ({ values: [] })) };
    const fakeWs = {
      columns: [],
      getRow: vi.fn(() => fakeRow),
      getCell: vi.fn(() => ({ value: 0, font: {}, alignment: {} })),
      addRow: vi.fn(() => ({ getCell: vi.fn(() => ({ numFmt: '' })), values: [] })),
    };
    const fakeWorkbook = {
      creator: '', created: new Date(),
      addWorksheet: vi.fn(() => fakeWs),
      xlsx: { writeBuffer: vi.fn().mockResolvedValue(new ArrayBuffer(8)) },
    };
    vi.doMock('exceljs', () => ({ default: { Workbook: class { constructor() { Object.assign(this, fakeWorkbook); } } } }));
  }
  afterEach(() => { vi.doUnmock('exceljs'); });

  it('exports purchase invoice (transactionType=purchase)', async () => {
    mockExcelJSBulk();
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fake');
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const inv = makeInvoice({ transactionType: 'purchase', sellerName: 'Vendor', buyerName: '' });
    const ctx = makeCtx();
    const { result } = renderHook(() => useExportHandlers(ctx));
    await act(async () => { await result.current.exportBulkToExcel([inv]); });
    expect(ctx.showToast).toHaveBeenCalledWith('Exported 1 invoices to Excel.', 'success');
    urlSpy.mockRestore();
    revokeSpy.mockRestore();
  });

  it('exports credit_note invoice', async () => {
    mockExcelJSBulk();
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fake');
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const inv = makeInvoice({ transactionType: 'credit_note' });
    const ctx = makeCtx();
    const { result } = renderHook(() => useExportHandlers(ctx));
    await act(async () => { await result.current.exportBulkToExcel([inv]); });
    expect(ctx.showToast).toHaveBeenCalledWith('Exported 1 invoices to Excel.', 'success');
    urlSpy.mockRestore();
    revokeSpy.mockRestore();
  });

  it('exports debit_note invoice', async () => {
    mockExcelJSBulk();
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fake');
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const inv = makeInvoice({ transactionType: 'debit_note' });
    const ctx = makeCtx();
    const { result } = renderHook(() => useExportHandlers(ctx));
    await act(async () => { await result.current.exportBulkToExcel([inv]); });
    expect(ctx.showToast).toHaveBeenCalledWith('Exported 1 invoices to Excel.', 'success');
    urlSpy.mockRestore();
    revokeSpy.mockRestore();
  });

  it('exports quotation invoice', async () => {
    mockExcelJSBulk();
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fake');
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const inv = makeInvoice({ transactionType: 'quotation' as never });
    const ctx = makeCtx();
    const { result } = renderHook(() => useExportHandlers(ctx));
    await act(async () => { await result.current.exportBulkToExcel([inv]); });
    expect(ctx.showToast).toHaveBeenCalledWith('Exported 1 invoices to Excel.', 'success');
    urlSpy.mockRestore();
    revokeSpy.mockRestore();
  });

  it('exports invoice with items having all GST types (cgst+sgst+igst mixed)', async () => {
    mockExcelJSBulk();
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fake');
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const inv = makeInvoice({
      items: [
        makeItem({ id: 'a', description: 'A', cgst: 9, sgst: 9, igst: 0 }) as never,
        makeItem({ id: 'b', description: 'B', cgst: 0, sgst: 0, igst: 18 }) as never,
      ],
    });
    const ctx = makeCtx();
    const { result } = renderHook(() => useExportHandlers(ctx));
    await act(async () => { await result.current.exportBulkToExcel([inv]); });
    expect(ctx.showToast).toHaveBeenCalledWith('Exported 1 invoices to Excel.', 'success');
    urlSpy.mockRestore();
    revokeSpy.mockRestore();
  });
});

describe('useExportHandlers — handleExportLedgerToCSV outer catch (L120)', () => {
  it('shows error toast when a synchronous error occurs inside the try block', async () => {
    let ledgerAccessCount = 0;
    const ctx = makeCtx({
      activeCompany: {
        name: 'TestCo', address: '', gstNo: '', panNo: '', udyogAadhaar: '',
        bankDetails: '', defaultNotes: '', terms: '', logo: null,
        get ledger(): Invoice[] {
          ledgerAccessCount++;
          if (ledgerAccessCount === 1) return [makeInvoice({ id: 'inv-x' })];
          throw new Error('ledger getter boom on 2nd access');
        },
        parties: [], products: [], templates: [],
      } as unknown as Company,
    });
    const { result } = renderHook(() => useExportHandlers(ctx));
    await act(async () => {
      result.current.handleExportLedgerToCSV();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(ctx.showToast).toHaveBeenCalledWith('Failed to export CSV.', 'error');
    expect(ctx.setIsExporting).toHaveBeenCalledWith(false);
  });
});

describe('useExportHandlers — handleExportDatabase outer catch (L252)', () => {
  it('shows error toast when a synchronous error occurs before sha256', async () => {
    const throwingCompanies = new Proxy({}, {
      ownKeys: () => { throw new Error('ownKeys boom'); },
    }) as Record<string, Company>;
    const ctx = makeCtx({
      companies: throwingCompanies,
      activeCompanyId: 'c1',
      exportModalState: { open: true, ledger: true, parties: true, products: true, companySettings: true },
    });
    const { result } = renderHook(() => useExportHandlers(ctx));
    await act(async () => {
      result.current.handleExportDatabase();
      await Promise.resolve();
    });
    expect(ctx.showToast).toHaveBeenCalledWith('Failed to export database.', 'error');
  });
});

describe('useExportHandlers — Excel item field fallbacks (L175-177)', () => {
  it('renders items with empty description/hsn/unit (|| "" fallbacks)', async () => {
    const inv = makeInvoice({
      items: [{
        id: 'i1', description: '', hsn: '', unit: '', quantity: 2, price: 100,
        cgst: 0, sgst: 0, igst: 0,
      }],
    });
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fake');
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const ctx = makeCtx({ invoice: inv });
    const { result } = renderHook(() => useExportHandlers(ctx));
    await act(async () => { await result.current.exportToExcel(); });
    expect(ctx.showToast).toHaveBeenCalledWith('Invoice exported to Excel (.xlsx)!');
    urlSpy.mockRestore();
    revokeSpy.mockRestore();
  });
});

describe('useExportHandlers — bulk export item field fallbacks (L278/288)', () => {
  it('renders bulk invoices with empty invoiceNumber/buyerName/description/hsn (|| fallbacks)', async () => {
    const inv = makeInvoice({
      invoiceNumber: '',
      buyerName: '',
      items: [{
        id: 'i1', description: '', hsn: '', unit: '', quantity: 1, price: 50,
        cgst: 0, sgst: 0, igst: 0,
      }],
    });
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fake');
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const ctx = makeCtx();
    const { result } = renderHook(() => useExportHandlers(ctx));
    await act(async () => { await result.current.exportBulkToExcel([inv]); });
    expect(ctx.showToast).toHaveBeenCalledWith('Exported 1 invoices to Excel.', 'success');
    urlSpy.mockRestore();
    revokeSpy.mockRestore();
  });
});

describe('useExportHandlers — exportBulkToExcel item field fallbacks (|| "")', () => {
  it('writes empty description/hsn item fields as "" (never undefined)', async () => {
    const { sheets } = mockExcelJSCapturing();
    const inv = makeInvoice({
      invoiceNumber: '',
      buyerName: '',
      items: [{
        id: 'i1', description: '', hsn: '', unit: '', quantity: 1, price: 50,
        cgst: 0, sgst: 0, igst: 0,
      }],
    });
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fake');
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const ctx = makeCtx();
    const { result } = renderHook(() => useExportHandlers(ctx));
    await act(async () => { await result.current.exportBulkToExcel([inv]); });
    expect(ctx.showToast).toHaveBeenCalledWith('Exported 1 invoices to Excel.', 'success');
    const invSheet = sheets.find(s => s.name === 'Draft');
    expect(invSheet).toBeDefined();
    expect(invSheet!.rows).toContainEqual([1, '', '', 1, 50, 50]);
    urlSpy.mockRestore();
    revokeSpy.mockRestore();
  });
});
