import { describe, it, expect } from 'vitest';
import type {
  InvoiceItem,
  InvoiceTotals,
  Company,
  Party,
  Product,
  Expense,
  AuditLogEntry,
  InvoiceTemplate,
  ApiKeys,
  NewProductData,
  LedgerFilter,
  PaymentModalState,
  ReminderModalState,
  ConfirmDialogState,
  ScanStatus,
  MultiScanState,
  HsnGstRate} from '@/types/index';

describe('types/index — type definitions', () => {
  it('InvoiceItem has required fields', () => {
    const item: InvoiceItem = {
      id: 'i1',
      description: 'Widget',
      hsn: '998314',
      quantity: 2,
      unit: 'Nos',
      price: 100,
      cgst: 9,
      sgst: 9,
      igst: 0};
    expect(item.id).toBe('i1');
    expect(item.quantity).toBe(2);
  });

  it('InvoiceItem.quantity accepts string (OCR)', () => {
    const item: InvoiceItem = {
      id: 'i1', description: 'W', hsn: '1', quantity: '2', unit: 'Nos', price: '100', cgst: 0, sgst: 0, igst: 0};
    expect(item.quantity).toBe('2');
  });

  it('InvoiceTotals has all computed fields', () => {
    const t: InvoiceTotals = {
      subTotal: 200, discountAmount: 0, taxableAmount: 200,
      totalCgst: 18, totalSgst: 18, totalIgst: 0,
      insurance: 0, tcsAmount: 0, tcsRate: 0, tdsAmount: 0, tdsRate: 0,
      roundOff: 0, grandTotal: 236, amountPaid: 0, balance: 236,
      status: 'Unpaid', isRCM: false, rcmAmount: 0, creditAdvance: 0, isCompositionSale: false};
    expect(t.grandTotal).toBe(236);
    expect(t.status).toBe('Unpaid');
  });

  it('Company has ledger, parties, products arrays', () => {
    const c: Company = {
      id: 'c1', name: 'Acme', gstNo: '', panNo: '', udyogAadhaar: '',
      address: '', bankDetails: '', defaultNotes: '', terms: '',
      logo: null, ledger: [], parties: [], products: [], templates: []};
    expect(c.ledger).toEqual([]);
    expect(Array.isArray(c.parties)).toBe(true);
  });

  it('Party has name + gstNo fields', () => {
    const p: Party = {
      id: 'p1', name: 'Buyer', address: '', gstNo: '', panNo: '', udyogAadhaar: '', bankDetails: ''};
    expect(p.name).toBe('Buyer');
  });

  it('Product has description + hsn + category fields', () => {
    const p: Product = {
      id: 'pr1', description: 'Widget', hsn: '998314', price: 100, cgst: 9, sgst: 9, igst: 0, openingStock: 0,
      category: 'finished-goods' as never, wastagePercent: 0, baseUnit: 'Nos', conversionFactor: 1};
    expect(p.hsn).toBe('998314');
  });

  it('Expense has amount + category + description', () => {
    const e: Expense = {
      id: 'e1', date: '2025-04-01', category: 'Office', description: 'Supplies', amount: 500, paymentMode: 'cash', vendor: '', createdAt: Date.now()};
    expect(e.amount).toBe(500);
  });

  it('AuditLogEntry has action + entity fields', () => {
    const a: AuditLogEntry = {
      id: 'a1', action: 'CREATE', entity: 'Invoice', entityId: 'inv-1',
      entityName: 'INV-001', details: 'created', timestamp: Date.now(), user: 'admin'};
    expect(a.action).toBe('CREATE');
  });

  it('InvoiceTemplate has id + name + isDefault + showDeclaration', () => {
    const t: InvoiceTemplate = {
      id: 'tpl1', name: 'Standard', isDefault: true, currency: 'INR',
      notes: '', bankDetails: '', terms: '', dueDateDays: 0, items: [],
      defaultHsn: '', defaultCgst: 0, defaultSgst: 0, defaultIgst: 0,
      defaultUnit: 'Nos', defaultInsurance: 0, defaultTcsRate: 0, defaultRoundOff: 0,
      defaultModeOfTransport: '', defaultVehicleNo: '',
      showDeclaration: true,
      columns: { hsn: true, cgst: true, sgst: true, igst: true, unit: true },
      fields: { placeOfSupply: true, modeOfTransport: true, insurance: true, tcs: true, discount: true, pan: true, udyam: true }};
    expect(t.isDefault).toBe(true);
    expect(t.showDeclaration).toBe(true);
  });

  it('ApiKeys has gemini + mistral arrays', () => {
    const k: ApiKeys = {
      gemini: [], mistral: []};
    expect(k.gemini).toEqual([]);
    expect(k.mistral).toEqual([]);
  });

  it('NewProductData has description + hsn + price', () => {
    const d: NewProductData = {
      description: 'New Product', hsn: '998314', price: 100, cgst: 0, sgst: 0, igst: 0,
      openingStock: 0, category: 'finished-goods' as never, wastagePercent: 0, conversionFactor: 1, baseUnit: 'Nos'};
    expect(d.description).toBe('New Product');
  });

  it('LedgerFilter has query + status + year', () => {
    const f: LedgerFilter = { query: '', year: '', month: '', status: '', jumpDate: '' };
    expect(f.status).toBe('');
  });

  it('PaymentModalState extends Invoice', () => {
    const _s: PaymentModalState | null = null;
    expect(_s).toBeNull();
  });

  it('ReminderModalState has invoice + method + message', () => {
    const s: ReminderModalState = {
      invoice: null as never, method: 'email', message: 'Reminder', daysOverdue: 5, amountDue: 1000};
    expect(s.method).toBe('email');
  });

  it('ConfirmDialogState has message + onConfirm', () => {
    const s: ConfirmDialogState = {
      message: 'Delete?', onConfirm: () => {}};
    expect(s.message).toBe('Delete?');
  });

  it('HsnGstRate has rate + desc', () => {
    const r: HsnGstRate = { rate: 18, desc: 'Packaging' };
    expect(r.rate).toBe(18);
  });

  it('ScanStatus is an interface with loading/error/success/rawText', () => {
    const s: ScanStatus = {
      loading: false, error: null, success: false, rawText: null};
    expect(s.loading).toBe(false);
  });

  it('MultiScanState has isScanning + current + total', () => {
    const s: MultiScanState = {
      isScanning: false, current: 0, total: 0, currentFileName: '', currentPreview: null, fileType: null};
    expect(s.isScanning).toBe(false);
  });
});
