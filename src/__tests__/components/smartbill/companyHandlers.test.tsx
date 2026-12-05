import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useCompanyHandlers, type CompanyHandlerContext } from '@/components/smartbill/companyHandlers';
import type { Company, Invoice, InvoiceTotals, EditingCompanyData } from '@/types';
import * as backupModule from '@/services/backup';
import * as idbModule from '@/services';

beforeEach(() => {
  vi.spyOn(backupModule, 'saveAutoBackup').mockResolvedValue(undefined);
  vi.spyOn(idbModule.idb, 'set').mockResolvedValue(undefined);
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
    date: '2025-04-15', dueDate: '', sellerName: 'Acme', sellerAddress: '',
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

function makeCtx(overrides: Partial<CompanyHandlerContext> = {}): CompanyHandlerContext {
  const company = makeCompany();
  const invoice = makeInvoice();
  const totals = makeTotals();
  return {
    activeCompanyId: 'c1',
    companies: { c1: company },
    activeCompany: company,
    invoice,
    invoiceTotals: totals,
    isDirty: false,
    isSaving: false,
    newCompanyName: '',
    editingCompanyData: { name: '', gstNo: '', panNo: '', udyogAadhaar: '', address: '', bankDetails: '', defaultNotes: '', terms: '', logo: null } as EditingCompanyData,
    reminderModal: null,
    gdriveState: { loading: false, error: null, clientId: '', signedIn: false, autoBackup: false, backups: [], lastBackup: null } as never,
    backupDirHandle: null,
    setActiveCompanyId: vi.fn(),
    setCompanies: vi.fn((updater) => {
      if (typeof updater === 'function') {
        const result = updater({ c1: company });
        return result as never;
      }
      return updater as never;
    }),
    setInvoice: vi.fn(),
    setIsDirty: vi.fn(),
    setIsSaving: vi.fn(),
    setNewCompanyName: vi.fn(),
    setEditingCompanyId: vi.fn(),
    setScannedDrafts: vi.fn(),
    setReminderModal: vi.fn(),
    setGdriveState: vi.fn(),
    setPaymentModal: vi.fn(),
    setConfirmDialog: vi.fn(),
    setSelectedInvoiceIds: vi.fn(),
    setSelectedStatementParty: vi.fn(),
    setActiveTemplateId: vi.fn(),
    setLedgerFilter: vi.fn(),
    setPartySearch: vi.fn(),
    setProductSearch: vi.fn(),
    setEditingPartyId: vi.fn(),
    setEditingProductId: vi.fn(),
    setPreviewMode: vi.fn(),
    setScanStatus: vi.fn(),
    setMultiScanState: vi.fn(),
    setActiveTab: vi.fn(),
    updateActiveCompanyFn: vi.fn(),
    syncChannelRef: { current: null },
    showToast: vi.fn(),
    confirmAction: vi.fn((msg, onConfirm) => onConfirm()),
    logAction: vi.fn(),
    ...overrides,
  } as unknown as CompanyHandlerContext;
}

describe('useCompanyHandlers — handleAddCompany', () => {
  it('no-ops when newCompanyName is empty', () => {
    const ctx = makeCtx({ newCompanyName: '' });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    act(() => result.current.handleAddCompany());
    expect(ctx.setCompanies).not.toHaveBeenCalled();
    expect(ctx.showToast).not.toHaveBeenCalledWith(expect.stringContaining('created'), expect.anything());
  });

  it('creates a new company when name is provided', () => {
    const ctx = makeCtx({ newCompanyName: 'NewCo' });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    act(() => result.current.handleAddCompany());
    expect(ctx.setCompanies).toHaveBeenCalled();
    expect(ctx.setNewCompanyName).toHaveBeenCalledWith('');
    expect(ctx.showToast).toHaveBeenCalledWith('New company created successfully!');
    expect(ctx.logAction).toHaveBeenCalledWith('CREATE', 'Company', expect.any(String), 'NewCo', 'New company created');
  });

  it('rejects names longer than 100 chars', () => {
    const ctx = makeCtx({ newCompanyName: 'x'.repeat(101) });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    act(() => result.current.handleAddCompany());
    expect(ctx.showToast).toHaveBeenCalledWith('Company name too long (max 100 chars).', 'error');
    expect(ctx.setCompanies).not.toHaveBeenCalled();
  });

  it('rejects duplicate names (case-insensitive)', () => {
    const ctx = makeCtx({
      newCompanyName: 'acme',
      companies: { c1: makeCompany({ name: 'Acme' }) },
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    act(() => result.current.handleAddCompany());
    expect(ctx.showToast).toHaveBeenCalledWith('A company with this name already exists.', 'error');
    expect(ctx.setCompanies).not.toHaveBeenCalled();
  });
});

describe('useCompanyHandlers — handleSaveCompanyEdit', () => {
  it('rejects when name is empty', () => {
    const ctx = makeCtx({
      editingCompanyData: { name: '', gstNo: '', panNo: '', udyogAadhaar: '', address: '', bankDetails: '', defaultNotes: '', terms: '', logo: null } as EditingCompanyData,
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    act(() => result.current.handleSaveCompanyEdit('c1'));
    expect(ctx.showToast).toHaveBeenCalledWith('Company name is required.', 'error');
    expect(ctx.setCompanies).not.toHaveBeenCalled();
  });

  it('rejects invalid GSTIN', () => {
    const ctx = makeCtx({
      editingCompanyData: { name: 'New', gstNo: 'BAD', panNo: '', udyogAadhaar: '', address: '', bankDetails: '', defaultNotes: '', terms: '', logo: null } as EditingCompanyData,
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    act(() => result.current.handleSaveCompanyEdit('c1'));
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('GSTIN'), 'error');
  });

  it('rejects invalid PAN', () => {
    const ctx = makeCtx({
      editingCompanyData: { name: 'New', gstNo: '', panNo: 'BADPAN', udyogAadhaar: '', address: '', bankDetails: '', defaultNotes: '', terms: '', logo: null } as EditingCompanyData,
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    act(() => result.current.handleSaveCompanyEdit('c1'));
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('PAN'), 'error');
  });

  it('rejects duplicate GSTIN across companies', () => {
    const ctx = makeCtx({
      companies: {
        c1: makeCompany({ name: 'A', gstNo: '27AAACA1234A1ZK' }),
        c2: makeCompany({ id: 'c2', name: 'B', gstNo: '27AAACA1234A1ZK' }),
      },
      editingCompanyData: { name: 'Updated', gstNo: '27AAACA1234A1ZK', panNo: '', udyogAadhaar: '', address: '', bankDetails: '', defaultNotes: '', terms: '', logo: null } as EditingCompanyData,
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    act(() => result.current.handleSaveCompanyEdit('c1'));
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('GSTIN already used'), 'error');
  });

  it('updates the company on valid input', () => {
    const ctx = makeCtx({
      editingCompanyData: { name: 'Updated Co', gstNo: '', panNo: '', udyogAadhaar: '', address: '', bankDetails: '', defaultNotes: '', terms: '', logo: null } as EditingCompanyData,
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    act(() => result.current.handleSaveCompanyEdit('c1'));
    expect(ctx.setCompanies).toHaveBeenCalled();
    expect(ctx.setEditingCompanyId).toHaveBeenCalledWith(null);
    expect(ctx.showToast).toHaveBeenCalledWith('Company details updated!');
    expect(ctx.logAction).toHaveBeenCalledWith('UPDATE', 'Company', 'c1', 'Updated Co', 'Company details updated');
  });
});

describe('useCompanyHandlers — handleDeleteCompany', () => {

  it('executes the deletion directly (v25 chained-confirm fix)', () => {
    const ctx = makeCtx();
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    act(() => result.current.handleDeleteCompany('c1', 'Acme'));
    expect(ctx.setCompanies).toHaveBeenCalled();
    expect(ctx.logAction).toHaveBeenCalledWith('DELETE', 'Company', 'c1', 'Acme', 'Company deleted');
    expect(ctx.confirmAction).not.toHaveBeenCalled();
  });
});

describe('useCompanyHandlers — saveToLedger', () => {

  it('blocks save when invoice has field-validation errors (summary toast)', async () => {
    const ctx = makeCtx({
      invoice: makeInvoice({ buyerName: '' }),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    let saved = true;
    await act(async () => { saved = await result.current.saveToLedger(false, true); });
    expect(saved).toBe(false);
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('Party Name is required'), 'error', expect.anything());
  });

  it('blocks save on duplicate invoice number (hard block)', async () => {
    const existing = makeInvoice({ id: 'existing-1', invoiceNumber: 'INV-001' });
    const ctx = makeCtx({
      activeCompany: makeCompany({ ledger: [existing] }),
      invoice: makeInvoice({ id: 'new-1', invoiceNumber: 'INV-001' }),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    let saved = true;
    await act(async () => { saved = await result.current.saveToLedger(false, false); });
    expect(saved).toBe(false);
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('Cannot save'), 'error');
  });

  it('saves successfully on valid new invoice', async () => {
    const ctx = makeCtx({
      invoice: makeInvoice({ id: 'new-inv' }),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    let saved = false;
    await act(async () => { saved = await result.current.saveToLedger(false, true); });
    expect(saved).toBe(true);
    expect(ctx.setCompanies).toHaveBeenCalled();
    expect(ctx.setInvoice).toHaveBeenCalled();
    expect(ctx.setIsDirty).toHaveBeenCalledWith(false);
    expect(ctx.logAction).toHaveBeenCalledWith('CREATE', 'Invoice', 'new-inv', 'INV-001', expect.any(String));
  });

  it('updates an existing invoice in the ledger', async () => {
    const existing = makeInvoice({ id: 'inv-1', invoiceNumber: 'INV-001' });
    const ctx = makeCtx({
      activeCompany: makeCompany({ ledger: [existing] }),
      invoice: { ...existing, notes: 'updated' },
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    let saved = false;
    await act(async () => { saved = await result.current.saveToLedger(false, true); });
    expect(saved).toBe(true);
    expect(ctx.logAction).toHaveBeenCalledWith('UPDATE', 'Invoice', 'inv-1', 'INV-001', expect.any(String));
  });

  it('uses CR- prefix when saving a new credit note (saveAsNew)', async () => {
    const ctx = makeCtx({
      invoice: makeInvoice({ id: 'cn-1', transactionType: 'credit_note' }),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    let saved = false;
    await act(async () => { saved = await result.current.saveToLedger(true, true); });
    expect(saved).toBe(true);
    const setInvoiceCall = (ctx.setInvoice as ReturnType<typeof vi.fn>).mock.calls[0][0];
    const newInvoice = typeof setInvoiceCall === 'function' ? setInvoiceCall(makeInvoice()) : setInvoiceCall;
    expect(newInvoice.invoiceNumber).toMatch(/^CR-/);
  });

  it('uses PUR- prefix when saving a new purchase invoice (saveAsNew)', async () => {
    const ctx = makeCtx({
      invoice: makeInvoice({ id: 'pur-1', transactionType: 'purchase', buyerName: '', sellerName: 'Vendor' }),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    let saved = false;
    await act(async () => { saved = await result.current.saveToLedger(true, true); });
    expect(saved).toBe(true);
    const setInvoiceCall = (ctx.setInvoice as ReturnType<typeof vi.fn>).mock.calls[0][0];
    const newInvoice = typeof setInvoiceCall === 'function' ? setInvoiceCall(makeInvoice()) : setInvoiceCall;
    expect(newInvoice.invoiceNumber).toMatch(/^PUR-/);
  });

  it('sanitizes HTML from text fields before saving', async () => {
    const ctx = makeCtx({
      invoice: makeInvoice({
        id: 'san-1',
        sellerName: 'Acme<script>alert(1)</script>',
        notes: '<b>bold</b>',
        items: [{ id: 'i1', description: 'Widget<img src=x onerror=alert(1)>', hsn: '998314', quantity: 1, unit: 'Nos', price: 100, cgst: 0, sgst: 0, igst: 0 }],
      }),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    await act(async () => { await result.current.saveToLedger(false, true); });
    expect(ctx.setCompanies).toHaveBeenCalled();
    const updater = (ctx.setCompanies as ReturnType<typeof vi.fn>).mock.calls[0][0];
    const next = typeof updater === 'function' ? updater({ c1: makeCompany() }) : updater;
    const saved = next.c1.ledger[0];
    expect(saved.sellerName).toBe('Acmealert(1)');
    expect(saved.notes).toBe('bold');
    expect(saved.items[0].description).toBe('Widget');
  });

  it('stamps sellerIsComposition from active company', async () => {
    const ctx = makeCtx({
      activeCompany: makeCompany({ isCompositionDealer: true }),
      invoice: makeInvoice({ id: 'comp-1' }),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    await act(async () => { await result.current.saveToLedger(false, true); });
    const updater = (ctx.setCompanies as ReturnType<typeof vi.fn>).mock.calls[0][0];
    const next = typeof updater === 'function' ? updater({ c1: makeCompany() }) : updater;
    expect(next.c1.ledger[0].sellerIsComposition).toBe(true);
  });

  it('increments _rev on each save', async () => {
    const existing = makeInvoice({ id: 'rev-1', invoiceNumber: 'INV-001', _rev: 5 } as Partial<Invoice>);
    const ctx = makeCtx({
      activeCompany: makeCompany({ ledger: [existing as Invoice] }),
      invoice: existing as Invoice,
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    await act(async () => { await result.current.saveToLedger(false, true); });
    const updater = (ctx.setCompanies as ReturnType<typeof vi.fn>).mock.calls[0][0];
    const next = typeof updater === 'function' ? updater({ c1: makeCompany() }) : updater;
    expect(next.c1.ledger[0]._rev).toBe(6);
  });

  it('stamps _calcVersion on save (legacy invoice → freight-taxable math)', async () => {
    const { FREIGHT_TAXABLE_CALC_VERSION } = await import('@/utils/gst-engine');
    const existing = makeInvoice({ id: 'cv-1', invoiceNumber: 'INV-CV' } as Partial<Invoice>);
    const ctx = makeCtx({
      activeCompany: makeCompany({ ledger: [existing as Invoice] }),
      invoice: existing as Invoice,
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    await act(async () => { await result.current.saveToLedger(false, true); });
    const updater = (ctx.setCompanies as ReturnType<typeof vi.fn>).mock.calls[0][0];
    const next = typeof updater === 'function' ? updater({ c1: makeCompany() }) : updater;
    const saved = next.c1.ledger[0] as Invoice & { _calcVersion?: number };
    expect(saved._calcVersion).toBe(FREIGHT_TAXABLE_CALC_VERSION);
    expect(saved._totals).toBeTruthy();
  });

  it('returns false when isSaving is already true (re-entrancy guard)', async () => {
    const ctx = makeCtx({ isSaving: true });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    let saved = true;
    await act(async () => { saved = await result.current.saveToLedger(false, true); });
    expect(saved).toBe(false);
  });
});

describe('useCompanyHandlers — handleToggleItcVerified', () => {
  it('toggles itcVerified from false to true + logs action', () => {
    const inv = makeInvoice({ id: 'inv-1', invoiceNumber: 'INV-001' });
    const ctx = makeCtx({
      activeCompany: makeCompany({ ledger: [inv] }),
      updateActiveCompanyFn: vi.fn((cb) => cb(makeCompany({ ledger: [inv] }))),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    act(() => result.current.handleToggleItcVerified('inv-1', false));
    expect(ctx.updateActiveCompanyFn).toHaveBeenCalled();
    expect(ctx.showToast).toHaveBeenCalledWith('Marked as GSTR-2B verified.');
    expect(ctx.logAction).toHaveBeenCalledWith('UPDATE', 'Invoice', 'inv-1', 'INV-001', 'ITC verification enabled');
  });

  it('toggles itcVerified from true to false', () => {
    const inv = makeInvoice({ id: 'inv-1', invoiceNumber: 'INV-001' });
    const ctx = makeCtx({
      activeCompany: makeCompany({ ledger: [inv] }),
      updateActiveCompanyFn: vi.fn((cb) => cb(makeCompany({ ledger: [inv] }))),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    act(() => result.current.handleToggleItcVerified('inv-1', true));
    expect(ctx.showToast).toHaveBeenCalledWith('Removed GSTR-2B verification.');
    expect(ctx.logAction).toHaveBeenCalledWith('UPDATE', 'Invoice', 'inv-1', 'INV-001', 'ITC verification disabled');
  });

  it('handles missing invoice (invNumber falls back to empty string)', () => {
    const ctx = makeCtx({
      activeCompany: makeCompany({ ledger: [] }),
      updateActiveCompanyFn: vi.fn((cb) => cb(makeCompany({ ledger: [] }))),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    expect(() => act(() => result.current.handleToggleItcVerified('nonexistent', false))).not.toThrow();
    expect(ctx.logAction).toHaveBeenCalledWith('UPDATE', 'Invoice', 'nonexistent', '', 'ITC verification enabled');
  });

  it('updater maps the targeted invoice + leaves others unchanged', () => {
    const inv1 = makeInvoice({ id: 'inv-1', invoiceNumber: 'INV-001', itcVerified: false });
    const inv2 = makeInvoice({ id: 'inv-2', invoiceNumber: 'INV-002', itcVerified: false });
    const localCompany = makeCompany({ ledger: [inv1, inv2] });
    let capturedUpdater: ((_cur: Company) => Partial<Company> | null) | null = null;
    const ctx = makeCtx({
      activeCompany: localCompany,
      updateActiveCompanyFn: vi.fn((cb) => { capturedUpdater = cb; }),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    act(() => result.current.handleToggleItcVerified('inv-1', false));
    expect(capturedUpdater).not.toBeNull();
    const patch = capturedUpdater!(localCompany);
    expect(patch).not.toBeNull();
    expect(patch!.ledger![0]).toHaveProperty('itcVerified', true);
    expect(patch!.ledger![1]).toHaveProperty('itcVerified', false);
  });

  it('handles activeCompany being an empty object (no ledger)', () => {
    const ctx = makeCtx({
      activeCompany: {} as Company,
      updateActiveCompanyFn: vi.fn((cb) => cb({} as Company)),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    expect(() => act(() => result.current.handleToggleItcVerified('inv-1', false))).not.toThrow();
  });
});

describe('useCompanyHandlers — handleCompanySwitch', () => {
  it('shows error when target company id does not exist', () => {
    const ctx = makeCtx({ companies: { c1: makeCompany() } });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    act(() => result.current.handleCompanySwitch('nonexistent'));
    expect(ctx.showToast).toHaveBeenCalledWith('Company not found', 'error');
    expect(ctx.setActiveCompanyId).not.toHaveBeenCalledWith('nonexistent');
  });

  it('switches immediately when isDirty is false', () => {
    const ctx = makeCtx({
      companies: { c1: makeCompany({ id: 'c1', name: 'A' }), c2: makeCompany({ id: 'c2', name: 'B' }) },
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    act(() => result.current.handleCompanySwitch('c2'));
    expect(ctx.setIsDirty).toHaveBeenCalledWith(false);
    expect(ctx.setActiveCompanyId).toHaveBeenCalledWith('c2');
    expect(ctx.setEditingCompanyId).toHaveBeenCalledWith(null);
    expect(ctx.setSelectedInvoiceIds).toHaveBeenCalledWith([]);
    expect(ctx.setActiveTab).toHaveBeenCalledWith('dashboard');
    expect(ctx.setScannedDrafts).toHaveBeenCalledWith([]);
    expect(ctx.showToast).toHaveBeenCalledWith('Switched context to B');
    expect(ctx.logAction).toHaveBeenCalledWith('SWITCH', 'Company', 'c2', 'B', 'Switched active company');
  });

  it('opens confirm dialog when isDirty is true', () => {
    const ctx = makeCtx({
      isDirty: true,
      companies: { c1: makeCompany({ id: 'c1', name: 'A' }), c2: makeCompany({ id: 'c2', name: 'B' }) },
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    act(() => result.current.handleCompanySwitch('c2'));
    expect(ctx.setConfirmDialog).toHaveBeenCalled();
    expect(ctx.setActiveCompanyId).not.toHaveBeenCalledWith('c2');
  });

  it('confirm dialog onConfirm triggers switchLogic', () => {
    const ctx = makeCtx({
      isDirty: true,
      companies: { c1: makeCompany({ id: 'c1', name: 'A' }), c2: makeCompany({ id: 'c2', name: 'B' }) },
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    act(() => result.current.handleCompanySwitch('c2'));
    const call = (ctx.setConfirmDialog as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(call.message).toContain('Switch company');
    expect(typeof call.onConfirm).toBe('function');
    act(() => call.onConfirm());
    expect(ctx.setActiveCompanyId).toHaveBeenCalledWith('c2');
    expect(ctx.showToast).toHaveBeenCalledWith('Switched context to B');
  });

  it('resets per-company UI state (party/product dropdowns)', () => {
    const setShowPartyDropdown = vi.fn();
    const setShowProductDropdown = vi.fn();
    const ctx = makeCtx({
      companies: { c1: makeCompany({ id: 'c1', name: 'A' }), c2: makeCompany({ id: 'c2', name: 'B' }) },
      setShowPartyDropdown,
      setShowProductDropdown,
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    act(() => result.current.handleCompanySwitch('c2'));
    expect(setShowPartyDropdown).toHaveBeenCalledWith(null);
    expect(setShowProductDropdown).toHaveBeenCalledWith(null);
  });

  it('does not crash when optional setters are undefined', () => {
    const ctx = makeCtx({
      companies: { c1: makeCompany({ id: 'c1', name: 'A' }), c2: makeCompany({ id: 'c2', name: 'B' }) },
      setShowPartyDropdown: undefined,
      setShowProductDropdown: undefined,
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    expect(() => act(() => result.current.handleCompanySwitch('c2'))).not.toThrow();
  });

  it('resets scan status + multi-scan state', () => {
    const ctx = makeCtx({
      companies: { c1: makeCompany({ id: 'c1', name: 'A' }), c2: makeCompany({ id: 'c2', name: 'B' }) },
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    act(() => result.current.handleCompanySwitch('c2'));
    expect(ctx.setScanStatus).toHaveBeenCalledWith({ loading: false, error: null, success: false, rawText: null });
    expect(ctx.setMultiScanState).toHaveBeenCalledWith({ isScanning: false, current: 0, total: 0, currentFileName: '', currentPreview: null, fileType: null });
  });
});

describe('useCompanyHandlers — handleAddCompany (additional)', () => {
  it('trims whitespace from company name before validation', () => {
    const ctx = makeCtx({ newCompanyName: '   NewCo   ' });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    act(() => result.current.handleAddCompany());
    expect(ctx.setCompanies).toHaveBeenCalled();
    const updater = (ctx.setCompanies as ReturnType<typeof vi.fn>).mock.calls[0][0];
    const next = typeof updater === 'function' ? updater({}) : updater;
    const newId = Object.keys(next)[0];
    expect(next[newId].name).toBe('NewCo');
  });

  it('uses a uuid as the company id', () => {
    const ctx = makeCtx({ newCompanyName: 'NewCo' });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    act(() => result.current.handleAddCompany());
    const updater = (ctx.setCompanies as ReturnType<typeof vi.fn>).mock.calls[0][0];
    const next = typeof updater === 'function' ? updater({}) : updater;
    const newId = Object.keys(next)[0];
    expect(newId).toBeTruthy();
    expect(typeof newId).toBe('string');
    expect(newId.length).toBeGreaterThan(8);
  });

  it('initializes the new company with empty arrays for ledger/parties/products/templates', () => {
    const ctx = makeCtx({ newCompanyName: 'NewCo' });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    act(() => result.current.handleAddCompany());
    const updater = (ctx.setCompanies as ReturnType<typeof vi.fn>).mock.calls[0][0];
    const next = typeof updater === 'function' ? updater({}) : updater;
    const newId = Object.keys(next).find(k => next[k].name === 'NewCo')!;
    expect(next[newId].ledger).toEqual([]);
    expect(next[newId].parties).toEqual([]);
    expect(next[newId].products).toEqual([]);
    expect(next[newId].templates).toEqual([]);
  });
});

describe('useCompanyHandlers — handleSaveCompanyEdit (additional)', () => {
  it('rejects when company no longer exists (defensive guard)', () => {
    const ctx = makeCtx({
      companies: { c2: makeCompany({ id: 'c2', name: 'B' }) }, 
      editingCompanyData: { name: 'Updated', gstNo: '', panNo: '', udyogAadhaar: '', address: '', bankDetails: '', defaultNotes: '', terms: '', logo: null } as never,
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    act(() => result.current.handleSaveCompanyEdit('c1'));
    expect(ctx.showToast).toHaveBeenCalledWith('This company no longer exists.', 'error');
    expect(ctx.setCompanies).not.toHaveBeenCalled();
  });

  it('updater defensively returns prev when prev[cId] is missing', () => {
    const ctx = makeCtx({
      companies: { c2: makeCompany({ id: 'c2', name: 'B' }) },
      editingCompanyData: { name: 'Updated', gstNo: '', panNo: '', udyogAadhaar: '', address: '', bankDetails: '', defaultNotes: '', terms: '', logo: null } as never,
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    act(() => result.current.handleSaveCompanyEdit('c2'));
    const updater = (ctx.setCompanies as ReturnType<typeof vi.fn>).mock.calls[0][0];
    const prev = { c3: makeCompany({ id: 'c3', name: 'C' }) };
    const next = updater(prev);
    expect(next).toBe(prev);
  });

  it('accepts valid GSTIN with correct checksum', () => {
    const ctx = makeCtx({
      editingCompanyData: { name: 'Updated', gstNo: '27AAACA1234A1ZK', panNo: '', udyogAadhaar: '', address: '', bankDetails: '', defaultNotes: '', terms: '', logo: null } as never,
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    act(() => result.current.handleSaveCompanyEdit('c1'));
    expect(ctx.showToast).toHaveBeenCalledWith('Company details updated!');
  });

  it('accepts valid PAN', () => {
    const ctx = makeCtx({
      editingCompanyData: { name: 'Updated', gstNo: '', panNo: 'AAACA1234A', udyogAadhaar: '', address: '', bankDetails: '', defaultNotes: '', terms: '', logo: null } as never,
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    act(() => result.current.handleSaveCompanyEdit('c1'));
    expect(ctx.showToast).toHaveBeenCalledWith('Company details updated!');
  });

  it('allows same-company GSTIN (skip duplicate check for self)', () => {
    const ctx = makeCtx({
      companies: { c1: makeCompany({ id: 'c1', name: 'A', gstNo: '27AAACA1234A1ZK' }) },
      editingCompanyData: { name: 'Updated', gstNo: '27AAACA1234A1ZK', panNo: '', udyogAadhaar: '', address: '', bankDetails: '', defaultNotes: '', terms: '', logo: null } as never,
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    act(() => result.current.handleSaveCompanyEdit('c1'));
    expect(ctx.showToast).toHaveBeenCalledWith('Company details updated!');
  });
});

describe('useCompanyHandlers — handleDeleteCompany (fallbacks)', () => {

  it('on confirm: deletes the company + logs action', () => {
    const ctx = makeCtx({
      companies: { c1: makeCompany({ id: 'c1', name: 'Acme' }), c2: makeCompany({ id: 'c2', name: 'Other' }) },
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    act(() => result.current.handleDeleteCompany('c1', 'Acme'));
    const updater = (ctx.setCompanies as ReturnType<typeof vi.fn>).mock.calls[0][0];
    const next = typeof updater === 'function' ? updater({ c1: makeCompany(), c2: makeCompany({ id: 'c2' }) }) : updater;
    expect(next.c1).toBeUndefined();
    expect(next.c2).toBeDefined();
    expect(ctx.logAction).toHaveBeenCalledWith('DELETE', 'Company', 'c1', 'Acme', 'Company deleted');
  });

  it('on confirm: creates default company when all companies deleted', () => {
    const ctx = makeCtx({
      companies: { c1: makeCompany({ id: 'c1', name: 'Acme' }) },
      activeCompanyId: 'c1',
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    act(() => result.current.handleDeleteCompany('c1', 'Acme'));
    const updater = (ctx.setCompanies as ReturnType<typeof vi.fn>).mock.calls[0][0];
    const next = typeof updater === 'function' ? updater({ c1: makeCompany() }) : updater;
    expect(Object.keys(next)).toEqual(['default']);
    expect(next['default'].name).toBe('My Business');
  });

  it('on confirm: switches to next company when active is deleted', () => {
    const ctx = makeCtx({
      companies: { c1: makeCompany({ id: 'c1', name: 'Acme' }), c2: makeCompany({ id: 'c2', name: 'Other' }) },
      activeCompanyId: 'c1',
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    act(() => result.current.handleDeleteCompany('c1', 'Acme'));
    expect(ctx.setActiveCompanyId).toHaveBeenCalledWith('c2');
  });

  it('on confirm: shows toast when deleting a non-active company', () => {
    const ctx = makeCtx({
      companies: { c1: makeCompany({ id: 'c1', name: 'Acme' }), c2: makeCompany({ id: 'c2', name: 'Other' }) },
      activeCompanyId: 'c1',
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    act(() => result.current.handleDeleteCompany('c2', 'Other'));
    expect(ctx.showToast).toHaveBeenCalledWith('Company deleted.');
  });
});

describe('useCompanyHandlers — handleUpdateDispatchStatus', () => {
  it('updates dispatch status to Dispatched + stamps dispatchedOn', () => {
    const inv = makeInvoice({ id: 'inv-1', invoiceNumber: 'INV-001' });
    const ctx = makeCtx({
      activeCompany: makeCompany({ ledger: [inv] }),
      updateActiveCompanyFn: vi.fn((cb) => cb(makeCompany({ ledger: [inv] }))),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    act(() => result.current.handleUpdateDispatchStatus('inv-1', 'Dispatched'));
    expect(ctx.showToast).toHaveBeenCalledWith('Marked as Dispatched.');
    expect(ctx.logAction).toHaveBeenCalledWith('UPDATE', 'Invoice', 'inv-1', 'INV-001', 'Dispatch status → Dispatched');
  });

  it('updates dispatch status to Delivered + stamps deliveredOn', () => {
    const inv = makeInvoice({ id: 'inv-1', invoiceNumber: 'INV-001' });
    const ctx = makeCtx({
      activeCompany: makeCompany({ ledger: [inv] }),
      updateActiveCompanyFn: vi.fn((cb) => cb(makeCompany({ ledger: [inv] }))),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    act(() => result.current.handleUpdateDispatchStatus('inv-1', 'Delivered'));
    expect(ctx.showToast).toHaveBeenCalledWith('Marked as Delivered.');
  });

  it('updates dispatch status to Not Dispatched (no date stamping)', () => {
    const inv = makeInvoice({ id: 'inv-1', invoiceNumber: 'INV-001' });
    const localCompany = makeCompany({ ledger: [inv] });
    let capturedUpdater: ((_cur: Company) => Partial<Company> | null) | null = null;
    const ctx = makeCtx({
      activeCompany: localCompany,
      updateActiveCompanyFn: vi.fn((cb) => { capturedUpdater = cb; }),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    act(() => result.current.handleUpdateDispatchStatus('inv-1', 'Not Dispatched'));
    expect(capturedUpdater).not.toBeNull();
    const patch = capturedUpdater!(localCompany);
    expect(patch!.ledger![0].dispatchStatus).toBe('Not Dispatched');
    expect(patch!.ledger![0].dispatchedOn).toBeUndefined();
    expect(patch!.ledger![0].deliveredOn).toBeUndefined();
  });

  it('preserves existing _totals when present (no recompute)', () => {
    const inv = makeInvoice({ id: 'inv-1', invoiceNumber: 'INV-001', _totals: { grandTotal: 999 } as never });
    const localCompany = makeCompany({ ledger: [inv] });
    let capturedUpdater: ((_cur: Company) => Partial<Company> | null) | null = null;
    const ctx = makeCtx({
      activeCompany: localCompany,
      updateActiveCompanyFn: vi.fn((cb) => { capturedUpdater = cb; }),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    act(() => result.current.handleUpdateDispatchStatus('inv-1', 'Dispatched'));
    const patch = capturedUpdater!(localCompany);
    expect(patch!.ledger![0]._totals).toEqual({ grandTotal: 999 });
  });

  it('handles missing invoice in ledger (invNumber falls back to empty)', () => {
    const ctx = makeCtx({
      activeCompany: makeCompany({ ledger: [] }),
      updateActiveCompanyFn: vi.fn((cb) => cb(makeCompany({ ledger: [] }))),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    expect(() => act(() => result.current.handleUpdateDispatchStatus('nonexistent', 'Dispatched'))).not.toThrow();
    expect(ctx.logAction).toHaveBeenCalledWith('UPDATE', 'Invoice', 'nonexistent', '', 'Dispatch status → Dispatched');
  });
});

describe('useCompanyHandlers — openReminderModal', () => {
  it('opens the reminder modal with a pre-filled template', () => {
    const inv = makeInvoice({
      id: 'inv-1', invoiceNumber: 'INV-001', buyerName: 'Alice',
      date: '2025-04-01',
      _totals: { grandTotal: 1000, balance: 500 } as never,
    });
    const ctx = makeCtx({
      activeCompanyId: 'c1',
      companies: { c1: makeCompany({ id: 'c1', name: 'Acme' }) },
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    act(() => result.current.openReminderModal(inv));
    expect(ctx.setReminderModal).toHaveBeenCalledWith(expect.objectContaining({
      invoice: inv,
      method: 'Email',
      amountDue: 500,
    }));
    const modalArg = (ctx.setReminderModal as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(modalArg.message).toContain('Alice');
    expect(modalArg.message).toContain('INV-001');
    expect(modalArg.message).toContain('Acme');
  });

  it('uses getCachedTotals when inv._totals is missing', () => {
    const inv = makeInvoice({ id: 'inv-1', invoiceNumber: 'INV-001', buyerName: 'Alice', date: '2025-04-01' });
    delete (inv as unknown as Record<string, unknown>)._totals;
    const ctx = makeCtx({
      activeCompanyId: 'c1',
      companies: { c1: makeCompany({ id: 'c1', name: 'Acme' }) },
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    expect(() => act(() => result.current.openReminderModal(inv))).not.toThrow();
    expect(ctx.setReminderModal).toHaveBeenCalled();
  });

  it('falls back to "SmartBILL" when active company has no name', () => {
    const inv = makeInvoice({ id: 'inv-1', invoiceNumber: 'INV-001', date: '2025-04-01' });
    const ctx = makeCtx({
      activeCompanyId: 'c-missing',
      companies: { c1: makeCompany({ id: 'c1', name: 'Acme' }) },
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    act(() => result.current.openReminderModal(inv));
    const modalArg = (ctx.setReminderModal as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(modalArg.message).toContain('SmartBILL');
  });

  it('handles missing inv.date (daysOverdue=0)', () => {
    const inv = makeInvoice({ id: 'inv-1', invoiceNumber: 'INV-001', buyerName: 'Alice', date: '' });
    const ctx = makeCtx({
      activeCompanyId: 'c1',
      companies: { c1: makeCompany({ id: 'c1', name: 'Acme' }) },
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    act(() => result.current.openReminderModal(inv));
    const modalArg = (ctx.setReminderModal as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(modalArg.daysOverdue).toBe(0);
  });
});

describe('useCompanyHandlers — handleSendReminder', () => {
  it('no-ops when reminderModal is null', () => {
    const ctx = makeCtx({ reminderModal: null });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    act(() => result.current.handleSendReminder());
    expect(ctx.updateActiveCompanyFn).not.toHaveBeenCalled();
    expect(ctx.showToast).not.toHaveBeenCalled();
  });

  it('no-ops when reminderModal has no invoice', () => {
    const ctx = makeCtx({
      reminderModal: { invoice: null, method: 'Email', message: '', daysOverdue: 0, amountDue: 0 } as never,
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    act(() => result.current.handleSendReminder());
    expect(ctx.updateActiveCompanyFn).not.toHaveBeenCalled();
  });

  it('appends a reminder log entry + closes the modal (no webhook → local log)', async () => {
    const inv = makeInvoice({ id: 'inv-1', invoiceNumber: 'INV-001', buyerName: 'Alice' });
    const localCompany = makeCompany({ ledger: [inv] });
    let capturedUpdater: ((_cur: Company) => Partial<Company> | null) | null = null;
    const ctx = makeCtx({
      reminderModal: { invoice: inv, method: 'SMS', message: 'Reminder', daysOverdue: 5, amountDue: 100 } as never,
      activeCompany: localCompany,
      updateActiveCompanyFn: vi.fn((cb) => { capturedUpdater = cb; }),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    await act(async () => { result.current.handleSendReminder(); });
    expect(capturedUpdater).not.toBeNull();
    const patch = capturedUpdater!(localCompany);
    expect(patch!.ledger![0].reminderLog).toHaveLength(1);
    expect(patch!.ledger![0].reminderLog![0].method).toBe('SMS');
    expect(patch!.ledger![0].reminderLog![0].delivery).toBe('skipped');
    expect(ctx.setReminderModal).toHaveBeenCalledWith(null);
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('logged locally'), 'info');
    expect(ctx.logAction).toHaveBeenCalledWith('REMINDER', 'Invoice', 'inv-1', 'INV-001', expect.stringContaining('delivery: skipped'));
  });

  it('appends to existing reminderLog', async () => {
    const inv = makeInvoice({
      id: 'inv-1', invoiceNumber: 'INV-001', buyerName: 'Alice',
      reminderLog: [{ date: '2025-04-01', method: 'Email', sentBy: 'Old', ts: 1 }] as never,
    });
    const localCompany = makeCompany({ ledger: [inv] });
    let capturedUpdater: ((_cur: Company) => Partial<Company> | null) | null = null;
    const ctx = makeCtx({
      reminderModal: { invoice: inv, method: 'Email', message: 'Reminder', daysOverdue: 0, amountDue: 0 } as never,
      activeCompany: localCompany,
      updateActiveCompanyFn: vi.fn((cb) => { capturedUpdater = cb; }),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    await act(async () => { result.current.handleSendReminder(); });
    const patch = capturedUpdater!(localCompany);
    expect(patch!.ledger![0].reminderLog).toHaveLength(2);
  });

  it('rejects an empty reminder message before dispatching', () => {
    const inv = makeInvoice({ id: 'inv-1', invoiceNumber: 'INV-001', buyerName: 'Alice' });
    const ctx = makeCtx({
      reminderModal: { invoice: inv, method: 'Email', message: '', daysOverdue: 0, amountDue: 0 } as never,
      activeCompany: makeCompany({ ledger: [inv] }),
      updateActiveCompanyFn: vi.fn((cb) => cb(makeCompany({ ledger: [inv] }))),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    act(() => result.current.handleSendReminder());
    expect(ctx.showToast).toHaveBeenCalledWith('Reminder message cannot be empty.', 'error');
    expect(ctx.updateActiveCompanyFn).not.toHaveBeenCalled();
  });

  it('uses buyerName in toast when invoiceNumber is missing', async () => {
    const inv = makeInvoice({ id: 'inv-1', invoiceNumber: '', buyerName: 'Alice' });
    const ctx = makeCtx({
      reminderModal: { invoice: inv, method: 'Email', message: 'Reminder', daysOverdue: 0, amountDue: 0 } as never,
      activeCompany: makeCompany({ ledger: [inv] }),
      updateActiveCompanyFn: vi.fn((cb) => cb(makeCompany({ ledger: [inv] }))),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    await act(async () => { result.current.handleSendReminder(); });
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('Alice'), 'info');
  });

  it('falls back to invoiceNumber in toast when buyerName is missing', async () => {
    const inv = makeInvoice({ id: 'inv-1', invoiceNumber: 'INV-001', buyerName: '' });
    const ctx = makeCtx({
      reminderModal: { invoice: inv, method: 'Email', message: 'Reminder', daysOverdue: 0, amountDue: 0 } as never,
      activeCompany: makeCompany({ ledger: [inv] }),
      updateActiveCompanyFn: vi.fn((cb) => cb(makeCompany({ ledger: [inv] }))),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    await act(async () => { result.current.handleSendReminder(); });
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('INV-001'), 'info');
  });
});

describe('useCompanyHandlers — saveToLedger (additional edge cases)', () => {
  it('blocks save when invoice date format is invalid', async () => {
    const ctx = makeCtx({
      invoice: makeInvoice({ date: '15-04-2025' as never }),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    let saved = true;
    await act(async () => { saved = await result.current.saveToLedger(false, true); });
    expect(saved).toBe(false);
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('YYYY-MM-DD'), 'error', expect.anything());
  });

  it('blocks save when invoice date is invalid (month 13)', async () => {
    const ctx = makeCtx({
      invoice: makeInvoice({ date: '2025-13-01' as never }),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    let saved = true;
    await act(async () => { saved = await result.current.saveToLedger(false, true); });
    expect(saved).toBe(false);
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('invalid'), 'error', expect.anything());
  });

  it('blocks save when discount > subtotal', async () => {
    const ctx = makeCtx({
      invoiceTotals: makeTotals({ subTotal: 100, discountAmount: 200 }),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    let saved = true;
    await act(async () => { saved = await result.current.saveToLedger(false, true); });
    expect(saved).toBe(false);
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('Discount cannot be greater'), 'error', expect.anything());
  });

  it('blocks save when seller name is too long', async () => {
    const ctx = makeCtx({
      invoice: makeInvoice({ sellerName: 'A'.repeat(201) }),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    let saved = true;
    await act(async () => { saved = await result.current.saveToLedger(false, true); });
    expect(saved).toBe(false);
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('Seller name too long'), 'error', expect.anything());
  });

  it('blocks save when item description is too long', async () => {
    const ctx = makeCtx({
      invoice: makeInvoice({
        items: [{ id: 'i1', description: 'A'.repeat(2001), hsn: '998314', quantity: 1, unit: 'Nos', price: 100, cgst: 0, sgst: 0, igst: 0 }],
      }),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    let saved = true;
    await act(async () => { saved = await result.current.saveToLedger(false, true); });
    expect(saved).toBe(false);
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('Item description too long'), 'error', expect.anything());
  });

  it('blocks save when HSN is < 6 digits for B2B > ₹5L', async () => {
    const ctx = makeCtx({
      invoice: makeInvoice({
        buyerGst: '29AAACC1234A1ZE',
        items: [{ id: 'i1', description: 'W', hsn: '9983', quantity: 100, unit: 'Nos', price: 6000, cgst: 0, sgst: 0, igst: 0 }],
      }),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    let saved = true;
    await act(async () => { saved = await result.current.saveToLedger(false, true); });
    expect(saved).toBe(false);
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('6 digits for B2B'), 'error', expect.anything());
  });

  it('uses QUO- prefix when saving a new quotation (saveAsNew)', async () => {
    const ctx = makeCtx({
      invoice: makeInvoice({ id: 'quo-1', transactionType: 'quotation' as never }),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    let saved = false;
    await act(async () => { saved = await result.current.saveToLedger(true, true); });
    expect(saved).toBe(true);
    const setInvoiceCall = (ctx.setInvoice as ReturnType<typeof vi.fn>).mock.calls[0][0];
    const newInvoice = typeof setInvoiceCall === 'function' ? setInvoiceCall(makeInvoice()) : setInvoiceCall;
    expect(newInvoice.invoiceNumber).toMatch(/^QUO-/);
  });

  it('uses DR- prefix when saving a new debit note (saveAsNew)', async () => {
    const ctx = makeCtx({
      invoice: makeInvoice({ id: 'dn-1', transactionType: 'debit_note' }),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    let saved = false;
    await act(async () => { saved = await result.current.saveToLedger(true, true); });
    expect(saved).toBe(true);
    const setInvoiceCall = (ctx.setInvoice as ReturnType<typeof vi.fn>).mock.calls[0][0];
    const newInvoice = typeof setInvoiceCall === 'function' ? setInvoiceCall(makeInvoice()) : setInvoiceCall;
    expect(newInvoice.invoiceNumber).toMatch(/^DR-/);
  });

  it('uses DC- prefix when saving a new challan (saveAsNew)', async () => {
    const ctx = makeCtx({
      invoice: makeInvoice({ id: 'dc-1', transactionType: 'challan' as never }),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    let saved = false;
    await act(async () => { saved = await result.current.saveToLedger(true, true); });
    expect(saved).toBe(true);
    const setInvoiceCall = (ctx.setInvoice as ReturnType<typeof vi.fn>).mock.calls[0][0];
    const newInvoice = typeof setInvoiceCall === 'function' ? setInvoiceCall(makeInvoice()) : setInvoiceCall;
    expect(newInvoice.invoiceNumber).toMatch(/^DC-/);
  });

  it('uses PDR- prefix when saving a new purchase_debit_note (saveAsNew)', async () => {
    const ctx = makeCtx({
      invoice: makeInvoice({ id: 'pdr-1', transactionType: 'purchase_debit_note' as never }),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    let saved = false;
    await act(async () => { saved = await result.current.saveToLedger(true, true); });
    expect(saved).toBe(true);
    const setInvoiceCall = (ctx.setInvoice as ReturnType<typeof vi.fn>).mock.calls[0][0];
    const newInvoice = typeof setInvoiceCall === 'function' ? setInvoiceCall(makeInvoice()) : setInvoiceCall;
    expect(newInvoice.invoiceNumber).toMatch(/^PDR-/);
  });

  it('clears _draftId on saveAsNew (deleted from saved invoice)', async () => {
    const ctx = makeCtx({
      invoice: makeInvoice({ id: 'inv-1', _draftId: 'draft-1' as never }),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    await act(async () => { await result.current.saveToLedger(true, true); });
    const updater = (ctx.setCompanies as ReturnType<typeof vi.fn>).mock.calls[0][0];
    const next = typeof updater === 'function' ? updater({ c1: makeCompany() }) : updater;
    expect(next.c1.ledger[0]._draftId).toBeUndefined();
  });

  it('removes scanned draft with matching _draftId after save', async () => {
    const ctx = makeCtx({
      invoice: makeInvoice({ id: 'inv-1', _draftId: 'draft-1' as never }),
      setScannedDrafts: vi.fn(),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    await act(async () => { await result.current.saveToLedger(false, true); });
    expect(ctx.setScannedDrafts).toHaveBeenCalled();
    const updater = (ctx.setScannedDrafts as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(typeof updater).toBe('function');
  });

  it('shows confirm dialog when invoice was modified elsewhere (_lastModified mismatch)', async () => {
    const existing = makeInvoice({ id: 'inv-1', invoiceNumber: 'INV-001', _lastModified: 1000 as never });
    const ctx = makeCtx({
      activeCompany: makeCompany({ ledger: [existing] }),
      invoice: { ...existing, notes: 'updated', _lastModified: 2000 as never } as never,
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    let saved = true;
    await act(async () => { saved = await result.current.saveToLedger(false, true); });
    expect(ctx.confirmAction).toHaveBeenCalledWith(
      expect.stringContaining('modified elsewhere'),
      expect.any(Function),
    );
    expect(saved).toBe(false);
  });

  it('saves without confirm when _lastModified matches', async () => {
    const existing = makeInvoice({ id: 'inv-1', invoiceNumber: 'INV-001', _lastModified: 1000 as never });
    const ctx = makeCtx({
      activeCompany: makeCompany({ ledger: [existing] }),
      invoice: { ...existing, notes: 'updated', _lastModified: 1000 as never } as never,
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    let saved = false;
    await act(async () => { saved = await result.current.saveToLedger(false, true); });
    expect(saved).toBe(true);
    const confirmCalls = (ctx.confirmAction as ReturnType<typeof vi.fn>).mock.calls.map(c => c[0]);
    expect(confirmCalls.some(msg => typeof msg === 'string' && msg.includes('modified elsewhere'))).toBe(false);
  });

  it('posts INVOICE_UPDATE to syncChannel on save', async () => {
    const postMessage = vi.fn();
    const ctx = makeCtx({
      invoice: makeInvoice({ id: 'new-inv' }),
      syncChannelRef: { current: { postMessage, close: vi.fn(), onmessage: null, name: 'sync' } as unknown as BroadcastChannel },
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    await act(async () => { await result.current.saveToLedger(false, true); });
    expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({
      __schema: 1,
      type: 'INVOICE_UPDATE',
      companyId: 'c1',
    }));
  });

  it('does not crash when syncChannel is null', async () => {
    const ctx = makeCtx({
      invoice: makeInvoice({ id: 'new-inv' }),
      syncChannelRef: { current: null },
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    await act(async () => { await result.current.saveToLedger(false, true); });
    expect(ctx.logAction).toHaveBeenCalled();
  });

  it('does not crash when syncChannel.postMessage throws', async () => {
    const ctx = makeCtx({
      invoice: makeInvoice({ id: 'new-inv' }),
      syncChannelRef: {
        current: {
          postMessage: () => { throw new Error('channel closed'); },
          close: vi.fn(),
          onmessage: null,
          name: 'sync',
        } as unknown as BroadcastChannel,
      } as React.MutableRefObject<BroadcastChannel | null>,
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    await act(async () => { await result.current.saveToLedger(false, true); });
    expect(ctx.logAction).toHaveBeenCalled();
  });

  it('uploads to Google Drive when autoBackup + signedIn are enabled', async () => {
    const uploadBackupSpy = vi.spyOn(await import('@/components/smartbill/googleDriveService'), 'uploadBackup').mockResolvedValue(undefined as unknown as string);
    const ctx = makeCtx({
      invoice: makeInvoice({ id: 'new-inv' }),
      gdriveState: { loading: false, error: null, clientId: 'gdrive-id', signedIn: true, autoBackup: true, backups: [], lastBackup: null } as never,
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    await act(async () => { await result.current.saveToLedger(false, true); });
    await waitFor(() => {
      expect(uploadBackupSpy).toHaveBeenCalled();
    });
    const jsonArg = uploadBackupSpy.mock.calls[0][0] as string;
    const parsed = JSON.parse(jsonArg);
    expect(parsed.version).toBe('2.1');
    expect(parsed.checksum).toMatch(/^[a-f0-9]{64}$/);
    expect(parsed.companies).toBeTruthy();
    expect(parsed.activeCompanyId).toBe('c1');
    uploadBackupSpy.mockRestore();
  });

  it('does not upload to Google Drive when autoBackup is false', async () => {
    const uploadBackupSpy = vi.spyOn(await import('@/components/smartbill/googleDriveService'), 'uploadBackup').mockResolvedValue(undefined as unknown as string);
    const ctx = makeCtx({
      invoice: makeInvoice({ id: 'new-inv' }),
      gdriveState: { loading: false, error: null, clientId: 'gdrive-id', signedIn: true, autoBackup: false, backups: [], lastBackup: null } as never,
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    await act(async () => { await result.current.saveToLedger(false, true); });
    expect(uploadBackupSpy).not.toHaveBeenCalled();
    uploadBackupSpy.mockRestore();
  });

  it('shows QuotaExceededError toast when save fails with quota error', async () => {
    vi.spyOn(backupModule, 'saveAutoBackup').mockRejectedValueOnce(new Error('backup failed'));
    const quotaErr = new Error('quota');
    quotaErr.name = 'QuotaExceededError';
    const ctx = makeCtx({
      invoice: makeInvoice({ id: 'new-inv' }),
      setCompanies: vi.fn(() => { throw quotaErr; }),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    let saved = true;
    await act(async () => { saved = await result.current.saveToLedger(false, true); });
    expect(saved).toBe(false);
    expect(ctx.showToast).toHaveBeenCalledWith(
      expect.stringContaining('Storage limit reached'),
      'error',
    );
  });

  it('shows generic error toast when save fails with non-quota error', async () => {
    const ctx = makeCtx({
      invoice: makeInvoice({ id: 'new-inv' }),
      setCompanies: vi.fn(() => { throw new Error('unexpected'); }),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    let saved = true;
    await act(async () => { saved = await result.current.saveToLedger(false, true); });
    expect(saved).toBe(false);
    expect(ctx.showToast).toHaveBeenCalledWith('An error occurred while saving.', 'error');
  });

  it('shows backup-failed warning toast when autoBackup fails (save itself succeeds)', async () => {
    vi.spyOn(backupModule, 'saveAutoBackup').mockRejectedValueOnce(new Error('disk full'));
    const ctx = makeCtx({
      invoice: makeInvoice({ id: 'new-inv' }),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    let saved = false;
    await act(async () => { saved = await result.current.saveToLedger(false, true); });
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(saved).toBe(true);
    expect(ctx.showToast).toHaveBeenCalledWith(
      expect.stringContaining('auto-backup to disk failed'),
      'warning',
    );
  });

  it('shows duplicate-confirm dialog (not hard-block) for soft-block duplicates', async () => {
    const existing = makeInvoice({
      id: 'existing-1', invoiceNumber: 'INV-001', date: '2025-04-15',
      buyerName: 'Same Buyer',
      items: [{ id: 'i1', description: 'Widget', hsn: '998314', quantity: 2, unit: 'Nos', price: 100, cgst: 0, sgst: 0, igst: 0 }],
    });
    const ctx = makeCtx({
      activeCompany: makeCompany({ ledger: [existing] }),
      invoice: makeInvoice({
        id: 'new-1', invoiceNumber: 'INV-999', date: '2025-04-15',
        buyerName: 'Same Buyer',
        items: [{ id: 'i1', description: 'Widget', hsn: '998314', quantity: 2, unit: 'Nos', price: 100, cgst: 0, sgst: 0, igst: 0 }],
      }),
      confirmAction: vi.fn((_msg, _onConfirm) => {  }),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    let saved = true;
    await act(async () => { saved = await result.current.saveToLedger(false, false); });
    expect(saved).toBe(false);
    expect(ctx.confirmAction).toHaveBeenCalled();
    const confirmMsg = (ctx.confirmAction as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(confirmMsg).toContain('Possible duplicate found');
  });

  it('stamps sellerIsComposition=false when active company is NOT composition dealer', async () => {
    const ctx = makeCtx({
      activeCompany: makeCompany({ isCompositionDealer: false }),
      invoice: makeInvoice({ id: 'comp-1' }),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    await act(async () => { await result.current.saveToLedger(false, true); });
    const updater = (ctx.setCompanies as ReturnType<typeof vi.fn>).mock.calls[0][0];
    const next = typeof updater === 'function' ? updater({ c1: makeCompany() }) : updater;
    expect(next.c1.ledger[0].sellerIsComposition).toBe(false);
  });

  it('clears the legacy pendingApproval flag when saving a credit note', async () => {
    const ctx = makeCtx({
      invoice: makeInvoice({ id: 'cn-1', transactionType: 'credit_note', pendingApproval: true as never }),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    await act(async () => { await result.current.saveToLedger(false, true); });
    const updater = (ctx.setCompanies as ReturnType<typeof vi.fn>).mock.calls[0][0];
    const next = typeof updater === 'function' ? updater({ c1: makeCompany() }) : updater;
    expect(next.c1.ledger[0].pendingApproval).toBeUndefined();
  });
});

describe('useCompanyHandlers — checkDuplicateInvoiceLocal (internal)', () => {
  it('hard-blocks when an exact duplicate invoice number + buyerName + grandTotal exists', async () => {
    const existing = makeInvoice({ id: 'existing-1', invoiceNumber: 'INV-001', buyerName: 'Buyer', _totals: { grandTotal: 200 } as never });
    const ctx = makeCtx({
      activeCompany: makeCompany({ ledger: [existing] }),
      invoice: makeInvoice({ id: 'new-1', invoiceNumber: 'INV-001', buyerName: 'Buyer', _totals: { grandTotal: 200 } as never }),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    let saved = true;
    await act(async () => { saved = await result.current.saveToLedger(false, false); });
    expect(saved).toBe(false);
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('Cannot save'), 'error');
  });
});

describe('useCompanyHandlers — saveToLedger validation error branches', () => {
  it('errors when items array is empty', async () => {
    const ctx = makeCtx({
      invoice: makeInvoice({ items: [] }),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    let saved = true;
    await act(async () => { saved = await result.current.saveToLedger(false, true); });
    expect(saved).toBe(false);
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('Add at least one item'), 'error', expect.anything());
  });

  it('errors when items have no description, quantity, or price', async () => {
    const ctx = makeCtx({
      invoice: makeInvoice({
        items: [{ id: 'i1', description: '', hsn: '998314', quantity: 0, unit: 'Nos', price: 0, cgst: 0, sgst: 0, igst: 0 }],
      }),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    let saved = true;
    await act(async () => { saved = await result.current.saveToLedger(false, true); });
    expect(saved).toBe(false);
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('Add at least one item with a description'), 'error', expect.anything());
  });

  it('errors on seller GSTIN format invalid', async () => {
    const ctx = makeCtx({
      invoice: makeInvoice({ sellerGst: 'BADFORMAT' }),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    let saved = true;
    await act(async () => { saved = await result.current.saveToLedger(false, true); });
    expect(saved).toBe(false);
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('Seller GSTIN'), 'error', expect.anything());
  });

  it('errors on buyer GSTIN checksum wrong (format valid, checksum invalid)', async () => {
    const ctx = makeCtx({
      invoice: makeInvoice({ buyerGst: '27AAACA1234A1Z9' }),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    let saved = true;
    await act(async () => { saved = await result.current.saveToLedger(false, true); });
    expect(saved).toBe(false);
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('Party GSTIN'), 'error', expect.anything());
  });

  it('errors on seller PAN format invalid', async () => {
    const ctx = makeCtx({
      invoice: makeInvoice({ sellerPan: 'BADPAN' }),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    let saved = true;
    await act(async () => { saved = await result.current.saveToLedger(false, true); });
    expect(saved).toBe(false);
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('Seller PAN'), 'error', expect.anything());
  });

  it('errors on buyer PAN format invalid', async () => {
    const ctx = makeCtx({
      invoice: makeInvoice({ buyerPan: 'BADPAN' }),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    let saved = true;
    await act(async () => { saved = await result.current.saveToLedger(false, true); });
    expect(saved).toBe(false);
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('Party PAN'), 'error', expect.anything());
  });

  it('errors on negative quantity', async () => {
    const ctx = makeCtx({
      invoice: makeInvoice({
        items: [{ id: 'i1', description: 'Widget', hsn: '998314', quantity: -5, unit: 'Nos', price: 100, cgst: 0, sgst: 0, igst: 0 }],
      }),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    let saved = true;
    await act(async () => { saved = await result.current.saveToLedger(false, true); });
    expect(saved).toBe(false);
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('Quantity cannot be negative'), 'error', expect.anything());
  });

  it('errors on negative price', async () => {
    const ctx = makeCtx({
      invoice: makeInvoice({
        items: [{ id: 'i1', description: 'Widget', hsn: '998314', quantity: 1, unit: 'Nos', price: -50, cgst: 0, sgst: 0, igst: 0 }],
      }),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    let saved = true;
    await act(async () => { saved = await result.current.saveToLedger(false, true); });
    expect(saved).toBe(false);
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('Price cannot be negative'), 'error', expect.anything());
  });

  it('errors when buyerName exceeds MAX_NAME (200 chars)', async () => {
    const ctx = makeCtx({
      invoice: makeInvoice({ buyerName: 'B'.repeat(201) }),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    let saved = true;
    await act(async () => { saved = await result.current.saveToLedger(false, true); });
    expect(saved).toBe(false);
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('Party name too long'), 'error', expect.anything());
  });

  it('errors when seller and buyer GSTIN are the same (Section 25(4))', async () => {
    const ctx = makeCtx({
      invoice: makeInvoice({ sellerGst: '27AAACA1234A1ZK', buyerGst: '27AAACA1234A1ZK' }),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    let saved = true;
    await act(async () => { saved = await result.current.saveToLedger(false, true); });
    expect(saved).toBe(false);
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('cannot be the same'), 'error', expect.anything());
  });

  it('errors when HSN missing for B2B sale', async () => {
    const ctx = makeCtx({
      invoice: makeInvoice({
        buyerGst: '27AAACA1234A1ZK',
        items: [{ id: 'i1', description: 'Widget', hsn: '', quantity: 1, unit: 'Nos', price: 100, cgst: 0, sgst: 0, igst: 0 }],
      }),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    let saved = true;
    await act(async () => { saved = await result.current.saveToLedger(false, true); });
    expect(saved).toBe(false);
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('HSN mandatory'), 'error', expect.anything());
  });

  it('errors when IGST + CGST/SGST are mixed on same invoice', async () => {
    const ctx = makeCtx({
      invoice: makeInvoice({
        items: [
          { id: 'i1', description: 'A', hsn: '998314', quantity: 1, unit: 'Nos', price: 100, cgst: 9, sgst: 9, igst: 0 },
          { id: 'i2', description: 'B', hsn: '998314', quantity: 1, unit: 'Nos', price: 100, cgst: 0, sgst: 0, igst: 18 },
        ],
      }),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    let saved = true;
    await act(async () => { saved = await result.current.saveToLedger(false, true); });
    expect(saved).toBe(false);
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('Cannot mix IGST'), 'error', expect.anything());
  });

  it('errors when placeOfSupply is missing on a sale', async () => {
    const ctx = makeCtx({
      invoice: makeInvoice({ placeOfSupply: '' }),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    let saved = true;
    await act(async () => { saved = await result.current.saveToLedger(false, true); });
    expect(saved).toBe(false);
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('Place of Supply is mandatory'), 'error', expect.anything());
  });

  it('errors when discount exceeds subtotal', async () => {
    const ctx = makeCtx({
      invoiceTotals: makeTotals({ subTotal: 100, discountAmount: 200 }),
      invoice: makeInvoice({ id: 'disc-1' }),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    let saved = true;
    await act(async () => { saved = await result.current.saveToLedger(false, true); });
    expect(saved).toBe(false);
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('Discount cannot be greater'), 'error', expect.anything());
  });

  it('errors when item description exceeds MAX_TEXT (2000 chars)', async () => {
    const ctx = makeCtx({
      invoice: makeInvoice({
        items: [{ id: 'i1', description: 'X'.repeat(2001), hsn: '998314', quantity: 1, unit: 'Nos', price: 100, cgst: 0, sgst: 0, igst: 0 }],
      }),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    let saved = true;
    await act(async () => { saved = await result.current.saveToLedger(false, true); });
    expect(saved).toBe(false);
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('Item description too long'), 'error', expect.anything());
  });

  it('errors when sellerName exceeds MAX_NAME (200 chars)', async () => {
    const ctx = makeCtx({
      invoice: makeInvoice({ sellerName: 'S'.repeat(201) }),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    let saved = true;
    await act(async () => { saved = await result.current.saveToLedger(false, true); });
    expect(saved).toBe(false);
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('Seller name too long'), 'error', expect.anything());
  });

  it('errors on 6-digit HSN requirement for B2B > ₹5L', async () => {
    const ctx = makeCtx({
      invoice: makeInvoice({
        buyerGst: '27AAACA1234A1ZK',
        items: [{ id: 'i1', description: 'Big', hsn: '1234', quantity: 100, unit: 'Nos', price: 10000, cgst: 0, sgst: 0, igst: 0 }],
      }),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    let saved = true;
    await act(async () => { saved = await result.current.saveToLedger(false, true); });
    expect(saved).toBe(false);
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('6 digits for B2B'), 'error', expect.anything());
  });

  it('errors on invalid invoice date format', async () => {
    const ctx = makeCtx({
      invoice: makeInvoice({ date: '15-04-2025' }),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    let saved = true;
    await act(async () => { saved = await result.current.saveToLedger(false, true); });
    expect(saved).toBe(false);
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('YYYY-MM-DD'), 'error', expect.anything());
  });

  it('errors on invalid invoice date (month 13)', async () => {
    const ctx = makeCtx({
      invoice: makeInvoice({ date: '2025-13-15' }),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    let saved = true;
    await act(async () => { saved = await result.current.saveToLedger(false, true); });
    expect(saved).toBe(false);
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('Invoice date is invalid'), 'error', expect.anything());
  });
});

describe('useCompanyHandlers — saveToLedger setCompanies fallback + idx branches', () => {
  it('uses closure fallback when setCompanies updater does not run synchronously', async () => {
    const existing = makeInvoice({ id: 'fallback-1', invoiceNumber: 'INV-001' });
    const localCompany = makeCompany({ ledger: [existing] });
    const ctx = makeCtx({
      activeCompany: localCompany,
      companies: { c1: localCompany },
      invoice: { ...existing, notes: 'updated' },
      setCompanies: vi.fn(() => {  }),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    let saved = false;
    await act(async () => { saved = await result.current.saveToLedger(false, true); });
    expect(saved).toBe(true);
    expect(backupModule.saveAutoBackup).toHaveBeenCalled();
  });

  it('uses unshift branch when invoice is new (idx === -1 in updater)', async () => {
    const existing = makeInvoice({ id: 'other-1', invoiceNumber: 'INV-OLD' });
    const localCompany = makeCompany({ ledger: [existing] });
    const ctx = makeCtx({
      activeCompany: localCompany,
      companies: { c1: localCompany },
      invoice: makeInvoice({ id: 'brand-new-1', invoiceNumber: 'INV-NEW' }),
      setCompanies: vi.fn((updater) => {
        if (typeof updater === 'function') {
          return updater({ c1: localCompany }) as never;
        }
        return updater as never;
      }),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    await act(async () => { await result.current.saveToLedger(false, true); });
    const updater = (ctx.setCompanies as ReturnType<typeof vi.fn>).mock.calls[0][0];
    const next = updater({ c1: localCompany });
    expect(next.c1.ledger).toHaveLength(2);
    expect(next.c1.ledger[0].id).toBe('brand-new-1');
  });

  it('uses update branch when invoice already exists in ledger (idx >= 0)', async () => {
    const existing = makeInvoice({ id: 'update-1', invoiceNumber: 'INV-001' });
    const localCompany = makeCompany({ ledger: [existing] });
    const ctx = makeCtx({
      activeCompany: localCompany,
      companies: { c1: localCompany },
      invoice: { ...existing, notes: 'updated' },
      setCompanies: vi.fn((updater) => {
        if (typeof updater === 'function') {
          return updater({ c1: localCompany }) as never;
        }
        return updater as never;
      }),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    await act(async () => { await result.current.saveToLedger(false, true); });
    const updater = (ctx.setCompanies as ReturnType<typeof vi.fn>).mock.calls[0][0];
    const next = updater({ c1: localCompany });
    expect(next.c1.ledger).toHaveLength(1);
    expect(next.c1.ledger[0].notes).toBe('updated');
  });
});

describe('useCompanyHandlers — saveToLedger _draftId removal', () => {
  it('removes the scanned draft with matching _draftId after save', async () => {
    const ctx = makeCtx({
      invoice: makeInvoice({ id: 'inv-with-draft', _draftId: 'draft-xyz' } as Partial<Invoice>),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    await act(async () => { await result.current.saveToLedger(false, true); });
    const draftCall = (ctx.setScannedDrafts as ReturnType<typeof vi.fn>).mock.calls.find(
      c => typeof c[0] === 'function',
    );
    expect(draftCall).toBeDefined();
    const filterFn = draftCall![0] as (_prev: Invoice[]) => Invoice[];
    const drafts = [
      { ...makeInvoice({ id: 'd1' }), _draftId: 'draft-xyz' } as Invoice,
      { ...makeInvoice({ id: 'd2' }), _draftId: 'other' } as Invoice,
    ];
    const remaining = filterFn(drafts);
    expect(remaining).toHaveLength(1);
    expect(remaining[0]._draftId).toBe('other');
  });
});

describe('useCompanyHandlers — saveToLedger plugin afterSave failure', () => {
  it('shows warning toast when afterSave plugin hook rejects', async () => {
    const { pluginRegistry } = await import('@/services');
    vi.spyOn(pluginRegistry, 'invokeHooks').mockRejectedValueOnce(new Error('plugin boom'));
    const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const ctx = makeCtx({ invoice: makeInvoice({ id: 'plugin-fail-1' }) });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    await act(async () => { await result.current.saveToLedger(false, true); });
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(consoleWarnSpy).toHaveBeenCalledWith('[plugin:afterSave] hook failed:', expect.any(Error));
    expect(ctx.showToast).toHaveBeenCalledWith('A plugin failed during save. See console for details.', 'warning');
    consoleWarnSpy.mockRestore();
  });
});

describe('useCompanyHandlers — saveToLedger GDrive success path', () => {
  it('calls setGdriveState + idb.set after successful uploadBackup', async () => {
    const uploadBackupSpy = vi.spyOn(await import('@/components/smartbill/googleDriveService'), 'uploadBackup').mockResolvedValue(undefined as unknown as string);
    const setGdriveState = vi.fn();
    const ctx = makeCtx({
      invoice: makeInvoice({ id: 'gdrive-success-1' }),
      gdriveState: { loading: false, error: null, clientId: 'gdrive-id', signedIn: true, autoBackup: true, backups: [], lastBackup: null } as never,
      setGdriveState,
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    await act(async () => { await result.current.saveToLedger(false, true); });
    await waitFor(() => {
      expect(uploadBackupSpy).toHaveBeenCalled();
    });
    await waitFor(() => {
      expect(setGdriveState).toHaveBeenCalled();
    });
    await waitFor(() => {
      expect(idbModule.idb.set).toHaveBeenCalledWith('smartbill_gdrive_config', expect.objectContaining({ clientId: 'gdrive-id', autoBackup: true }));
    });
    const updater = setGdriveState.mock.calls[0][0];
    const prev = { loading: false, error: null, clientId: 'gdrive-id', signedIn: true, autoBackup: true, backups: [], lastBackup: null } as never;
    const nextState = typeof updater === 'function' ? updater(prev) : updater;
    expect(nextState.lastBackup).toEqual(expect.any(Number));
    expect(idbModule.idb.set).toHaveBeenCalledWith('smartbill_gdrive_config', expect.objectContaining({ clientId: 'gdrive-id', autoBackup: true }));
    uploadBackupSpy.mockRestore();
  });

  it('logs warning + shows error toast when uploadBackup rejects (catch block)', async () => {
    vi.spyOn(await import('@/components/smartbill/googleDriveService'), 'uploadBackup').mockRejectedValueOnce(new Error('gdrive network error'));
    const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const ctx = makeCtx({
      invoice: makeInvoice({ id: 'gdrive-fail-1' }),
      gdriveState: { loading: false, error: null, clientId: 'gdrive-id', signedIn: true, autoBackup: true, backups: [], lastBackup: null } as never,
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    await act(async () => { await result.current.saveToLedger(false, true); });
    await waitFor(() => {
      expect(consoleWarnSpy).toHaveBeenCalledWith('Google Drive auto-backup failed:', 'gdrive network error');
    });
    await waitFor(() => {
      expect(ctx.showToast).toHaveBeenCalledWith(
        expect.stringContaining('Google Drive auto-backup failed: gdrive network error'),
        'error',
      );
    });
    consoleWarnSpy.mockRestore();
  });

  it('logs warning when uploadBackup rejects with non-Error value', async () => {
    vi.spyOn(await import('@/components/smartbill/googleDriveService'), 'uploadBackup').mockRejectedValueOnce('string-error');
    const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const ctx = makeCtx({
      invoice: makeInvoice({ id: 'gdrive-fail-2' }),
      gdriveState: { loading: false, error: null, clientId: 'gdrive-id', signedIn: true, autoBackup: true, backups: [], lastBackup: null } as never,
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    await act(async () => { await result.current.saveToLedger(false, true); });
    await waitFor(() => {
      expect(consoleWarnSpy).toHaveBeenCalledWith('Google Drive auto-backup failed:', 'string-error');
    });
    consoleWarnSpy.mockRestore();
  });
});

describe('useCompanyHandlers — handleUpdateDispatchStatus multi-invoice ledger', () => {
  it('skips non-matching invoices in the map (inv.id !== invId branch)', () => {
    const inv1 = makeInvoice({ id: 'inv-1', invoiceNumber: 'INV-001' });
    const inv2 = makeInvoice({ id: 'inv-2', invoiceNumber: 'INV-002' });
    const localCompany = makeCompany({ ledger: [inv1, inv2] });
    let capturedUpdater: ((_cur: Company) => Partial<Company> | null) | null = null;
    const ctx = makeCtx({
      activeCompany: localCompany,
      updateActiveCompanyFn: vi.fn((cb) => { capturedUpdater = cb; }),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    act(() => result.current.handleUpdateDispatchStatus('inv-1', 'Dispatched'));
    expect(capturedUpdater).not.toBeNull();
    const patch = capturedUpdater!(localCompany);
    expect(patch!.ledger![0].dispatchStatus).toBe('Dispatched');
    expect(patch!.ledger![1].dispatchStatus).toBeUndefined();
  });
});

describe('useCompanyHandlers — saveToLedger duplicate confirm callback + fallback unshift', () => {
  it('invokes the saveToLedger callback inside confirmAction (soft-block duplicate)', async () => {
    const existing = makeInvoice({
      id: 'existing-1', invoiceNumber: 'INV-001', date: '2025-04-15',
      buyerName: 'Same Buyer',
      items: [{ id: 'i1', description: 'Widget', hsn: '998314', quantity: 2, unit: 'Nos', price: 100, cgst: 0, sgst: 0, igst: 0 }],
    });
    const localCompany = makeCompany({ ledger: [existing] });
    const ctx = makeCtx({
      activeCompany: localCompany,
      companies: { c1: localCompany },
      invoice: makeInvoice({
        id: 'new-1', invoiceNumber: 'INV-999', date: '2025-04-15',
        buyerName: 'Same Buyer',
        items: [{ id: 'i1', description: 'Widget', hsn: '998314', quantity: 2, unit: 'Nos', price: 100, cgst: 0, sgst: 0, igst: 0 }],
      }),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    await act(async () => { await result.current.saveToLedger(false, false); });
    expect(ctx.confirmAction).toHaveBeenCalledWith(
      expect.stringContaining('Possible duplicate found'),
      expect.any(Function),
    );
    await waitFor(() => {
      expect(ctx.logAction).toHaveBeenCalled();
    });
  });

  it('uses unshift in closure-fallback when invoice is new (existingIndex === -1)', async () => {
    const localCompany = makeCompany({ ledger: [] });
    const ctx = makeCtx({
      activeCompany: localCompany,
      companies: { c1: localCompany },
      invoice: makeInvoice({ id: 'fallback-new-1', invoiceNumber: 'INV-NEW' }),
      setCompanies: vi.fn(() => {  }),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    let saved = false;
    await act(async () => { saved = await result.current.saveToLedger(false, true); });
    expect(saved).toBe(true);
    expect(backupModule.saveAutoBackup).toHaveBeenCalled();
  });
});

describe('useCompanyHandlers — QA 1.0.22 regression locks', () => {
  it('D1: saving a sale applies the stock movement DIRECTLY in performSave (full movement for a new invoice)', async () => {
    const product = { id: 'p1', name: 'QA Widget', description: 'QA Widget', hsn: '123456', price: 100, openingStock: 10, cgst: 9, sgst: 9, igst: 0, unit: 'Nos' } as never as import('@/types').Product;
    const localCompany = makeCompany({ ledger: [], products: [product] });
    const updateActiveCompanyFn = vi.fn();
    const ctx = makeCtx({
      activeCompany: localCompany,
      companies: { c1: localCompany },
      updateActiveCompanyFn,
      invoice: makeInvoice({ id: 'stock-sale-1', invoiceNumber: 'INV-100', items: [{ id: 'i1', description: 'QA Widget', hsn: '123456', quantity: 3, unit: 'Nos', price: 100, cgst: 9, sgst: 9, igst: 0 }] }),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    let saved = false;
    await act(async () => { saved = await result.current.saveToLedger(false, true); });
    expect(saved).toBe(true);
    expect(updateActiveCompanyFn).toHaveBeenCalled();
    const updater = updateActiveCompanyFn.mock.calls[0][0] as (_cur: { products: Array<{ currentStock?: number }> }) => { products: Array<{ currentStock?: number }> };
    const patch = updater({ products: [product] });
    expect(patch.products).toBeDefined();
    expect(patch.products[0].currentStock).toBe(7); 
  });

  it('D1: re-saving an EDITED invoice applies only the quantity DELTA (no double-count)', async () => {
    const product = { id: 'p1', name: 'QA Widget', description: 'QA Widget', hsn: '123456', price: 100, openingStock: 10, currentStock: 7, cgst: 9, sgst: 9, igst: 0, unit: 'Nos' } as never as import('@/types').Product;
    const existing = makeInvoice({ id: 'stock-sale-1', invoiceNumber: 'INV-100', items: [{ id: 'i1', description: 'QA Widget', hsn: '123456', quantity: 3, unit: 'Nos', price: 100, cgst: 9, sgst: 9, igst: 0 }] });
    const localCompany = makeCompany({ ledger: [existing], products: [product] });
    const updateActiveCompanyFn = vi.fn();
    const ctx = makeCtx({
      activeCompany: localCompany,
      companies: { c1: localCompany },
      updateActiveCompanyFn,
      invoice: makeInvoice({ id: 'stock-sale-1', invoiceNumber: 'INV-100', items: [{ id: 'i1', description: 'QA Widget', hsn: '123456', quantity: 5, unit: 'Nos', price: 100, cgst: 9, sgst: 9, igst: 0 }] }),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    let saved = false;
    await act(async () => { saved = await result.current.saveToLedger(false, true); });
    expect(saved).toBe(true);
    const updater = updateActiveCompanyFn.mock.calls[0][0] as (_cur: { products: Array<{ currentStock?: number }> }) => { products: Array<{ currentStock?: number }> };
    const patch = updater({ products: [product] });
    expect(patch.products[0].currentStock).toBe(5);
  });

  it('D3: an invoice with an EMPTY invoice number is blocked with a validation error (unique-index collision guard)', async () => {
    const ctx = makeCtx({
      invoice: makeInvoice({ id: 'no-number-1', invoiceNumber: '' }),
    });
    const { result } = renderHook(() => useCompanyHandlers(ctx));
    let saved = true;
    await act(async () => { saved = await result.current.saveToLedger(false, true); });
    expect(saved).toBe(false);
    expect(ctx.showToast).toHaveBeenCalledWith(
      expect.stringContaining('Invoice number is required'),
      'error',
      expect.anything(),
    );
    expect(ctx.logAction).not.toHaveBeenCalled();
  });
});
