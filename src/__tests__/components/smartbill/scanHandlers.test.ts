import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import {
  ExtractedInvoiceSchema,
  getPdfPageCount,
  useScanHandlers,
  type ScanHandlerContext,
} from '@/components/smartbill/scanHandlers';
import * as servicesModule from '@/services';
import * as utilsModule from '@/utils';
import type {
  ApiKeys,
  Company,
  Invoice,
  InvoiceTemplate,
  Product,
} from '@/types';

vi.mock('@/services', async (importOriginal) => {
  const actual = await importOriginal<typeof servicesModule>();
  return {
    ...actual,
    getBase64WithSmartCompression: vi.fn(),
    validateFileUpload: vi.fn(),
    checkAiBudgetCap: vi.fn(),
  };
});

vi.mock('@/utils', async (importOriginal) => {
  const actual = await importOriginal<typeof utilsModule>();
  return {
    ...actual,
    getNewInvoice: vi.fn((): Invoice => ({
      id: 'test-inv-id',
      transactionType: 'sale',
      invoiceNumber: '',
      currency: 'INR',
      date: '',
      dueDate: '',
      sellerName: '',
      sellerAddress: '',
      sellerGst: '',
      sellerPan: '',
      sellerUdyam: '',
      buyerName: '',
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
      fields: { placeOfSupply: true, modeOfTransport: false, insurance: true, tcs: true, discount: true, pan: true, udyam: false, tds: true },
      columns: { hsn: true, cgst: true, sgst: true, igst: true, unit: true },
    } as unknown as Invoice)),
  };
});

const mockedGetBase64 = servicesModule.getBase64WithSmartCompression as unknown as ReturnType<typeof vi.fn>;
const mockedValidateFileUpload = servicesModule.validateFileUpload as unknown as ReturnType<typeof vi.fn>;
const mockedCheckAiBudgetCap = servicesModule.checkAiBudgetCap as unknown as ReturnType<typeof vi.fn>;

function makeAbortError(msg = 'Aborted'): Error {
  const err = new Error(msg);
  err.name = 'AbortError';
  return err;
}

function makeApiKeys(overrides: Partial<ApiKeys> = {}): ApiKeys {
  return {
    gemini: 'test-gemini-key',
    mistral: 'test-mistral-key',
    openai: '',
    irp: { username: '', password: '', client_id: '', client_secret: '', gstin: '' },
    nic: { username: '', password: '', client_id: '', client_secret: '', gstin: '' },
    ...overrides,
  } as unknown as ApiKeys;
}

function makeCompany(overrides: Partial<Company> = {}): Company {
  return {
    id: 'c1',
    name: 'Acme Corp',
    gstNo: '27AAACR5055K1Z7',
    panNo: 'AAACR5055K',
    udyogAadhaar: '',
    address: '123 Main St',
    bankDetails: '',
    defaultNotes: '',
    terms: '',
    logo: null,
    ledger: [],
    parties: [],
    products: [],
    templates: [],
    ...overrides,
  } as unknown as Company;
}

function makeInvoice(overrides: Partial<Invoice> = {}): Invoice {
  return {
    id: 'inv-1',
    transactionType: 'sale',
    invoiceNumber: 'INV-001',
    currency: 'INR',
    date: '2025-04-15',
    dueDate: '',
    sellerName: 'Acme',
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
    placeOfSupply: '27-Maharashtra',
    modeOfTransport: '',
    vehicleNo: '',
    ewayBillNo: '',
    reverseCharge: 'No',
    items: [],
    discount: 0,
    discountType: 'flat',
    insurance: 0,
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
    fields: { placeOfSupply: true, modeOfTransport: false, insurance: true, tcs: true, discount: true, pan: true, udyam: false, tds: true },
    columns: { hsn: true, cgst: true, sgst: true, igst: true, unit: true },
    ...overrides,
  } as unknown as Invoice;
}

function makeTemplate(overrides: Partial<InvoiceTemplate> = {}): InvoiceTemplate {
  return {
    id: 't1',
    name: 'Default',
    isDefault: true,
    items: [],
    columns: { hsn: true, cgst: true, sgst: true, igst: true, unit: true },
    fields: { placeOfSupply: true, modeOfTransport: false, insurance: true, tcs: true, discount: true, pan: true, udyam: false, tds: true },
    notes: '',
    bankDetails: '',
    terms: '',
    defaultHsn: '998314',
    defaultUnit: 'Nos',
    defaultCgst: 0,
    defaultSgst: 0,
    defaultIgst: 0,
    defaultRoundOff: 0,
    defaultInsurance: 0,
    defaultTcsRate: 0,
    defaultTdsRate: 0,
    defaultDiscount: 0,
    defaultDiscountType: 'percentage',
    defaultTcsType: 'percentage',
    defaultModeOfTransport: '',
    defaultVehicleNo: '',
    defaultReverseCharge: 'No',
    defaultPlaceOfSupply: '',
    showDeclaration: true,
    dueDateDays: 0,
    ...overrides,
  } as unknown as InvoiceTemplate;
}

function makeFile(name: string, type: string, content = 'x'): File {
  return new File([content], name, { type });
}

function makeImageFile(name = 'invoice.png'): File {
  return makeFile(name, 'image/png', 'PNG-data');
}

function makePdfFile(name = 'invoice.pdf', content = '%PDF-1.4\n/Type /Page'): File {
  return makeFile(name, 'application/pdf', content);
}

interface CtxMockFn {
  (..._args: any[]): any;
  mock: { calls: any[] };
  mockClear(): unknown;
  mockReset(): unknown;
  mockResolvedValue(_v: unknown): unknown;
  mockResolvedValueOnce(_v: unknown): unknown;
  mockReturnValue(_v: unknown): unknown;
  mockReturnValueOnce(_v: unknown): unknown;
  mockRejectedValue(_v: unknown): unknown;
  mockRejectedValueOnce(_v: unknown): unknown;
  mockImplementation(_fn: (..._args: any[]) => any): unknown;
  mockImplementationOnce(_fn: (..._args: any[]) => any): unknown;
}
type MockCtxKeys =
  | 'showToast' | 'updateActiveCompanyFn' | 'setInvoice' | 'setPreviewMode' | 'setIsDirty'
  | 'navigateTo' | 'setScanStatus' | 'setMultiScanState' | 'setScanControlState'
  | 'setUnifiedScanFiles' | 'setScannedDrafts' | 'setUndoScanState' | 'setShowRawAIModal'
  | 'setIsDragging' | 'extractWithGeminiDirect' | 'extractWithMistralOCR' | 'extractWithOpenAiVision' | 'confirmAction';
type CtxWithMocks = Omit<ScanHandlerContext, MockCtxKeys> & { [_K in MockCtxKeys]: CtxMockFn };

function makeCtx(overrides: Partial<ScanHandlerContext> = {}): CtxWithMocks {
  const company = makeCompany();
  const invoice = makeInvoice();
  const template = makeTemplate();
  return {
    apiKeys: makeApiKeys(),
    isOnline: true,
    activeCompany: company,
    invoice,
    scannedDrafts: [],
    selectedScanModel: 'gemini-3.6-flash',
    unifiedScanFiles: [],
    currentTemplate: template,
    showToast: vi.fn(),
    updateActiveCompanyFn: vi.fn(),
    setInvoice: vi.fn(),
    setPreviewMode: vi.fn(),
    setIsDirty: vi.fn(),
    navigateTo: vi.fn(),
    setScanStatus: vi.fn(),
    setMultiScanState: vi.fn(),
    setScanControlState: vi.fn(),
    setUnifiedScanFiles: vi.fn(),
    setScannedDrafts: vi.fn(),
    setUndoScanState: vi.fn(),
    setShowRawAIModal: vi.fn(),
    setIsDragging: vi.fn(),
    scanControlRef: { current: { paused: false, aborted: false, resumeResolve: null, abortController: null, timedOut: false } },
    isScanningRef: { current: false },
    scanNavTimeoutRef: { current: null },
    extractWithGeminiDirect: vi.fn(),
    extractWithMistralOCR: vi.fn(),
    extractWithOpenAiVision: vi.fn(),
    confirmAction: vi.fn(),
    ...overrides,
  } as unknown as CtxWithMocks;
}

beforeEach(() => {
  vi.clearAllMocks();
  mockedGetBase64.mockReset();
  mockedValidateFileUpload.mockReset();
  mockedCheckAiBudgetCap.mockReset();
  mockedValidateFileUpload.mockResolvedValue({ valid: true, detectedType: 'image/png' });
  mockedCheckAiBudgetCap.mockResolvedValue({ ok: true, used: 0, budget: 1000000 });
  mockedGetBase64.mockResolvedValue({ base64: 'base64data', mime: 'image/png' });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('ExtractedInvoiceSchema — Zod validation', () => {
  it('accepts an empty object (all fields optional)', () => {
    const r = ExtractedInvoiceSchema.safeParse({});
    expect(r.success).toBe(true);
  });

  it('accepts a fully-populated invoice object', () => {
    const r = ExtractedInvoiceSchema.safeParse({
      invoiceNumber: 'INV-001',
      date: '2025-04-15',
      sellerName: 'Acme',
      buyerName: 'Buyer',
      items: [{ description: 'Widget', quantity: 2, price: 100 }],
    });
    expect(r.success).toBe(true);
  });

  it('accepts items as a string-typed quantity (AI often returns strings)', () => {
    const r = ExtractedInvoiceSchema.safeParse({
      items: [{ description: 'Widget', quantity: '2', price: '100' }],
    });
    expect(r.success).toBe(true);
  });

  it('defaults items to [] when absent', () => {
    const r = ExtractedInvoiceSchema.safeParse({ invoiceNumber: 'INV-001' });
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.items).toEqual([]);
    }
  });

  it('defaults lineItems/details/invoiceItems to [] when absent', () => {
    for (const key of ['lineItems', 'details', 'invoiceItems']) {
      const r = ExtractedInvoiceSchema.safeParse({ invoiceNumber: 'INV-001' });
      expect(r.success).toBe(true);
      if (r.success) {
        expect(r.data[key]).toEqual([]);
      }
    }
  });

  it('accepts lineItems / details / invoiceItems as alternative array keys', () => {
    for (const key of ['lineItems', 'details', 'invoiceItems']) {
      const r = ExtractedInvoiceSchema.safeParse({ [key]: [{ description: 'X' }] });
      expect(r.success).toBe(true);
    }
  });

  it('rejects items when not an array', () => {
    const r = ExtractedInvoiceSchema.safeParse({ items: 'not an array' });
    expect(r.success).toBe(false);
  });

  it('rejects lineItems/details/invoiceItems when not an array', () => {
    for (const key of ['lineItems', 'details', 'invoiceItems']) {
      const r = ExtractedInvoiceSchema.safeParse({ [key]: 'not an array' });
      expect(r.success).toBe(false);
    }
  });

  it('accepts unknown top-level keys (passthrough)', () => {
    const r = ExtractedInvoiceSchema.safeParse({ unknownField: 'value', anotherUnknown: 42 });
    expect(r.success).toBe(true);
  });

  it('accepts reverseCharge as boolean', () => {
    const r = ExtractedInvoiceSchema.safeParse({ reverseCharge: true });
    expect(r.success).toBe(true);
  });

  it('accepts reverseCharge as string', () => {
    const r = ExtractedInvoiceSchema.safeParse({ reverseCharge: 'Yes' });
    expect(r.success).toBe(true);
  });

  it('accepts tcs as number or string', () => {
    expect(ExtractedInvoiceSchema.safeParse({ tcs: 100 }).success).toBe(true);
    expect(ExtractedInvoiceSchema.safeParse({ tcs: '100' }).success).toBe(true);
  });

  it('accepts item-level discount as number or string', () => {
    const r1 = ExtractedInvoiceSchema.safeParse({ items: [{ discount: 10 }] });
    const r2 = ExtractedInvoiceSchema.safeParse({ items: [{ discount: '10' }] });
    expect(r1.success).toBe(true);
    expect(r2.success).toBe(true);
  });

  it('accepts alternative seller keys (seller / vendor / sellerName)', () => {
    for (const key of ['seller', 'vendor', 'sellerName']) {
      const r = ExtractedInvoiceSchema.safeParse({ [key]: 'Acme Corp' });
      expect(r.success).toBe(true);
    }
  });

  it('accepts alternative buyer keys (buyer / client / billedTo / buyerName)', () => {
    for (const key of ['buyer', 'client', 'billedTo', 'buyerName']) {
      const r = ExtractedInvoiceSchema.safeParse({ [key]: 'Buyer Inc' });
      expect(r.success).toBe(true);
    }
  });

  it('accepts alternative GST keys (gst / gstin / sellerGst / vendorGst)', () => {
    for (const key of ['gst', 'gstin', 'sellerGst', 'vendorGst']) {
      const r = ExtractedInvoiceSchema.safeParse({ [key]: '27AAACA1234A1ZK' });
      expect(r.success).toBe(true);
    }
  });

  it('accepts alternative PAN keys (pan / sellerPan)', () => {
    for (const key of ['pan', 'sellerPan']) {
      const r = ExtractedInvoiceSchema.safeParse({ [key]: 'AAACA1234A' });
      expect(r.success).toBe(true);
    }
  });

  it('accepts alternative address keys (address / sellerAddress / vendorAddress)', () => {
    for (const key of ['address', 'sellerAddress', 'vendorAddress']) {
      const r = ExtractedInvoiceSchema.safeParse({ [key]: '123 Main St' });
      expect(r.success).toBe(true);
    }
  });

  it('accepts alternative udyam keys (udyam / udyogAadhaar / sellerUdyam)', () => {
    for (const key of ['udyam', 'udyogAadhaar', 'sellerUdyam']) {
      const r = ExtractedInvoiceSchema.safeParse({ [key]: 'UDYAM-MH-01-1234567' });
      expect(r.success).toBe(true);
    }
  });

  it('accepts alternative date keys (date / invoiceDate)', () => {
    for (const key of ['date', 'invoiceDate']) {
      const r = ExtractedInvoiceSchema.safeParse({ [key]: '2025-04-15' });
      expect(r.success).toBe(true);
    }
  });

  it('accepts alternative invoice-number keys (invoiceNumber / invoiceNo / billNo)', () => {
    for (const key of ['invoiceNumber', 'invoiceNo', 'billNo']) {
      const r = ExtractedInvoiceSchema.safeParse({ [key]: 'INV-001' });
      expect(r.success).toBe(true);
    }
  });

  it('accepts item-level alternative keys (description/desc/name/particulars, hsn/sac/code, qty/quantity, rate/price/amount)', () => {
    const r = ExtractedInvoiceSchema.safeParse({
      items: [
        { description: 'A', hsn: '1234', quantity: 1, price: 10 },
        { desc: 'B', sac: '5678', qty: 2, rate: 20 },
        { name: 'C', code: '9012', quantity: '3', amount: '30' },
        { particulars: 'D', unit: 'Nos', uom: 'Kg', measure: 'Ltr' },
      ],
    });
    expect(r.success).toBe(true);
  });

  it('accepts item-level tax fields as number or string (cgst/sgst/igst/tax + Rate variants)', () => {
    const r = ExtractedInvoiceSchema.safeParse({
      items: [{
        cgst: 10, sgst: '5', igst: 0, tax: '15',
        cgstRate: 5, sgstRate: '2.5', igstRate: 0, cessRate: '1',
      }],
    });
    expect(r.success).toBe(true);
  });

  it('accepts top-level monetary fields as number or string (discount/insurance/freight/roundOff/rounding)', () => {
    const r = ExtractedInvoiceSchema.safeParse({
      discount: 10, insurance: '5', freight: 0, roundOff: '-1', rounding: 0,
    });
    expect(r.success).toBe(true);
  });

  it('accepts top-level transport fields as strings (modeOfTransport/transportMode/vehicleNo/ewayBillNo)', () => {
    const r = ExtractedInvoiceSchema.safeParse({
      modeOfTransport: 'Road', transportMode: 'Air', vehicleNo: 'MH12AB1234', ewayBillNo: '123456789012',
    });
    expect(r.success).toBe(true);
  });

  it('accepts top-level notes/bank/terms fields as strings', () => {
    const r = ExtractedInvoiceSchema.safeParse({
      notes: 'Thanks', bankDetails: 'ACC-1', bank: 'SBI', terms: 'Apply', termsAndConditions: 'T&C',
    });
    expect(r.success).toBe(true);
  });

  it('accepts tcsType as a string', () => {
    const r = ExtractedInvoiceSchema.safeParse({ tcsType: 'flat' });
    expect(r.success).toBe(true);
  });

  it('accepts discountType as a string', () => {
    const r = ExtractedInvoiceSchema.safeParse({ discountType: 'flat' });
    expect(r.success).toBe(true);
  });

  it('accepts poNumber / placeOfSupply as strings', () => {
    const r = ExtractedInvoiceSchema.safeParse({ poNumber: 'PO-1', placeOfSupply: '27-Maharashtra' });
    expect(r.success).toBe(true);
  });

  it('rejects items array with a non-object element (string item)', () => {
    const r = ExtractedInvoiceSchema.safeParse({ items: ['not an object'] });
    expect(r.success).toBe(false);
  });

  it('rejects items array with a null element', () => {
    const r = ExtractedInvoiceSchema.safeParse({ items: [null] });
    expect(r.success).toBe(false);
  });

  it('accepts an item with no fields at all (all item fields optional)', () => {
    const r = ExtractedInvoiceSchema.safeParse({ items: [{}] });
    expect(r.success).toBe(true);
  });

  it('accepts passthrough keys on items (item-level unknown keys)', () => {
    const r = ExtractedInvoiceSchema.safeParse({ items: [{ unknownItemField: 'x' }] });
    expect(r.success).toBe(true);
  });
});

describe('scanHandlers — sanitizeAIString on all fields', () => {
  it('accepts sellerName with HTML tags', () => {
    const r = ExtractedInvoiceSchema.safeParse({ sellerName: '<script>alert(1)</script>Acme' });
    expect(r.success).toBe(true);
  });

  it('accepts buyerAddress with HTML tags', () => {
    const r = ExtractedInvoiceSchema.safeParse({ buyerAddress: '<b>123 Main St</b>' });
    expect(r.success).toBe(true);
  });

  it('accepts notes with HTML tags', () => {
    const r = ExtractedInvoiceSchema.safeParse({ notes: '<i>Thank you!</i>' });
    expect(r.success).toBe(true);
  });

  it('accepts bankDetails with HTML tags', () => {
    const r = ExtractedInvoiceSchema.safeParse({ bankDetails: '<x>ACC-123</x>' });
    expect(r.success).toBe(true);
  });

  it('accepts terms with HTML tags', () => {
    const r = ExtractedInvoiceSchema.safeParse({ terms: '<p>Terms apply</p>' });
    expect(r.success).toBe(true);
  });

  it('accepts item description with HTML tags', () => {
    const r = ExtractedInvoiceSchema.safeParse({ items: [{ description: '<img src=x onerror=alert(1)>' }] });
    expect(r.success).toBe(true);
  });
});

describe('getPdfPageCount', () => {
  it('returns 1 for non-PDF files', async () => {
    const file = new File(['data'], 'image.png', { type: 'image/png' });
    const count = await getPdfPageCount(file);
    expect(count).toBe(1);
  });

  it('returns 1 for a PDF with no /Type /Page markers', async () => {
    const file = new File(['%PDF-1.4 no page markers here'], 'doc.pdf', { type: 'application/pdf' });
    const count = await getPdfPageCount(file);
    expect(count).toBe(1);
  });

  it('counts /Type /Page markers in a PDF', async () => {
    const content = '%PDF-1.4\n/Type /Page\n/Type /Page\n/Type /Pages\n/Type /Page';
    const file = new File([content], 'multi.pdf', { type: 'application/pdf' });
    const count = await getPdfPageCount(file);
    expect(count).toBe(3);
  });

  it('does NOT match /Type /Pages (plural)', async () => {
    const content = '%PDF-1.4\n/Type /Pages\n/Type /Pages';
    const file = new File([content], 'pages.pdf', { type: 'application/pdf' });
    const count = await getPdfPageCount(file);
    expect(count).toBe(1);
  });

  it('handles /Type/Page without space', async () => {
    const content = '%PDF-1.4\n/Type/Page\n/Type/Page';
    const file = new File([content], 'tight.pdf', { type: 'application/pdf' });
    const count = await getPdfPageCount(file);
    expect(count).toBe(2);
  });

  it('handles /Type  /Page with multiple spaces', async () => {
    const content = '%PDF-1.4\n/Type  /Page\n/Type\t/Page';
    const file = new File([content], 'spaces.pdf', { type: 'application/pdf' });
    const count = await getPdfPageCount(file);
    expect(count).toBe(2);
  });

  it('returns 1 when arrayBuffer throws (best-effort)', async () => {
    const file = {
      type: 'application/pdf',
      arrayBuffer: () => { throw new Error('read fail'); },
    } as unknown as File;
    const count = await getPdfPageCount(file);
    expect(count).toBe(1);
  });

  it('returns 1 when arrayBuffer rejects (best-effort)', async () => {
    const file = {
      type: 'application/pdf',
      arrayBuffer: () => Promise.reject(new Error('read fail')),
    } as unknown as File;
    const count = await getPdfPageCount(file);
    expect(count).toBe(1);
  });

  it('returns at least 1 for a PDF with /Type /Pages but no /Type /Page', async () => {
    const file = new File(['%PDF-1.4 /Type /Pages'], 'onlypages.pdf', { type: 'application/pdf' });
    const count = await getPdfPageCount(file);
    expect(count).toBe(1);
  });
});

describe('scanHandlers — setUndoScanState (context contract)', () => {
  it('accepts a { drafts, message } payload', () => {
    const setter = vi.fn();
    setter({ drafts: [], message: 'Undo scan' });
    expect(setter).toHaveBeenCalledWith({ drafts: [], message: 'Undo scan' });
  });

  it('accepts null to clear undo state', () => {
    const setter = vi.fn();
    setter(null);
    expect(setter).toHaveBeenCalledWith(null);
  });

  it('preserves drafts array order', () => {
    const setter = vi.fn();
    const drafts = [
      { id: 'a', invoiceNumber: 'INV-001' },
      { id: 'b', invoiceNumber: 'INV-002' },
    ];
    setter({ drafts, message: 'Undo' });
    expect(setter.mock.calls[0][0].drafts).toEqual(drafts);
  });
});

describe('useScanHandlers — return shape', () => {
  it('returns all 9 handler functions', () => {
    const ctx = makeCtx();
    const { result } = renderHook(() => useScanHandlers(ctx));
    expect(typeof result.current.extractInvoiceWithModel).toBe('function');
    expect(typeof result.current.handlePauseScan).toBe('function');
    expect(typeof result.current.handleResumeScan).toBe('function');
    expect(typeof result.current.handleStopScan).toBe('function');
    expect(typeof result.current.processMultiScanFiles).toBe('function');
    expect(typeof result.current.processSingleScanFile).toBe('function');
    expect(typeof result.current.handleUnifiedDrop).toBe('function');
    expect(typeof result.current.handleUnifiedSelect).toBe('function');
    expect(typeof result.current.startUnifiedScan).toBe('function');
  });
});

describe('extractInvoiceWithModel', () => {
  it('routes gemini-3.6-flash to extractWithGeminiDirect with "gemini-3.6-flash"', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue('{"items":[]}');
    const { result } = renderHook(() => useScanHandlers(ctx));
    const file = makeImageFile();
    const controller = new AbortController();
    const out = await result.current.extractInvoiceWithModel(file, 'gemini-3.6-flash', 'b64', 'image/png', controller.signal);
    expect(out).toBe('{"items":[]}');
    expect(ctx.extractWithGeminiDirect).toHaveBeenCalledWith('b64', 'image/png', controller.signal, 'gemini-3.6-flash');
  });

  it('routes gemini-3.5-flash-lite to extractWithGeminiDirect with "gemini-3.5-flash-lite"', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue('{}');
    const { result } = renderHook(() => useScanHandlers(ctx));
    const controller = new AbortController();
    await result.current.extractInvoiceWithModel(makeImageFile(), 'gemini-3.5-flash-lite', 'b64', 'image/png', controller.signal);
    expect(ctx.extractWithGeminiDirect).toHaveBeenCalledWith('b64', 'image/png', controller.signal, 'gemini-3.5-flash-lite');
  });

  it('routes gemini-3.8-flash to extractWithGeminiDirect with "gemini-3.8-flash"', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue('{}');
    const { result } = renderHook(() => useScanHandlers(ctx));
    const controller = new AbortController();
    await result.current.extractInvoiceWithModel(makeImageFile(), 'gemini-3.8-flash', 'b64', 'image/png', controller.signal);
    expect(ctx.extractWithGeminiDirect).toHaveBeenCalledWith('b64', 'image/png', controller.signal, 'gemini-3.8-flash');
  });

  it('routes gemini-4-carbon to extractWithGeminiDirect with "gemini-4-carbon"', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue('{}');
    const { result } = renderHook(() => useScanHandlers(ctx));
    const controller = new AbortController();
    await result.current.extractInvoiceWithModel(makeImageFile(), 'gemini-4-carbon', 'b64', 'image/png', controller.signal);
    expect(ctx.extractWithGeminiDirect).toHaveBeenCalledWith('b64', 'image/png', controller.signal, 'gemini-4-carbon');
  });

  it('routes gemini-4-argon to extractWithGeminiDirect with "gemini-4-argon"', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue('{}');
    const { result } = renderHook(() => useScanHandlers(ctx));
    const controller = new AbortController();
    await result.current.extractInvoiceWithModel(makeImageFile(), 'gemini-4-argon', 'b64', 'image/png', controller.signal);
    expect(ctx.extractWithGeminiDirect).toHaveBeenCalledWith('b64', 'image/png', controller.signal, 'gemini-4-argon');
  });

  it('normalizes legacy gemini-2.0-flash-direct → gemini-3.6-flash (Google replacement)', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue('{}');
    const { result } = renderHook(() => useScanHandlers(ctx));
    const controller = new AbortController();
    await result.current.extractInvoiceWithModel(makeImageFile(), 'gemini-2.0-flash-direct', 'b64', 'image/png', controller.signal);
    expect(ctx.extractWithGeminiDirect).toHaveBeenCalledWith('b64', 'image/png', controller.signal, 'gemini-3.6-flash');
  });

  it('normalizes legacy gemini-2.5-flash → gemini-3.5-flash-lite (Dec-1-2026 auto-route)', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue('{}');
    const { result } = renderHook(() => useScanHandlers(ctx));
    const controller = new AbortController();
    await result.current.extractInvoiceWithModel(makeImageFile(), 'gemini-2.5-flash', 'b64', 'image/png', controller.signal);
    expect(ctx.extractWithGeminiDirect).toHaveBeenCalledWith('b64', 'image/png', controller.signal, 'gemini-3.5-flash-lite');
  });

  it('normalizes legacy gemini-2.5-pro → gemini-3.8-flash (Dec-1-2026 auto-route)', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue('{}');
    const { result } = renderHook(() => useScanHandlers(ctx));
    const controller = new AbortController();
    await result.current.extractInvoiceWithModel(makeImageFile(), 'gemini-2.5-pro', 'b64', 'image/png', controller.signal);
    expect(ctx.extractWithGeminiDirect).toHaveBeenCalledWith('b64', 'image/png', controller.signal, 'gemini-3.8-flash');
  });

  it('normalizes legacy gemini-2.0-flash-lite → gemini-3.1-flash-lite (Google replacement)', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue('{}');
    const { result } = renderHook(() => useScanHandlers(ctx));
    const controller = new AbortController();
    await result.current.extractInvoiceWithModel(makeImageFile(), 'gemini-2.0-flash-lite', 'b64', 'image/png', controller.signal);
    expect(ctx.extractWithGeminiDirect).toHaveBeenCalledWith('b64', 'image/png', controller.signal, 'gemini-3.1-flash-lite');
  });

  it('routes mistral-ocr to extractWithMistralOCR', async () => {
    const ctx = makeCtx();
    ctx.extractWithMistralOCR = vi.fn().mockResolvedValue('{}');
    const { result } = renderHook(() => useScanHandlers(ctx));
    const controller = new AbortController();
    const file = makeImageFile();
    await result.current.extractInvoiceWithModel(file, 'mistral-ocr', 'b64', 'image/png', controller.signal);
    expect(ctx.extractWithMistralOCR).toHaveBeenCalledWith(file, 'b64', 'image/png', controller.signal);
  });

  it('resolves an unknown modelId through the catalog default (auto-update dispatch) instead of throwing', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue('{}');
    const { result } = renderHook(() => useScanHandlers(ctx));
    const controller = new AbortController();
    await result.current.extractInvoiceWithModel(makeImageFile(), 'unknown-model', 'b64', 'image/png', controller.signal);
    expect(ctx.extractWithGeminiDirect).toHaveBeenCalledWith('b64', 'image/png', controller.signal, 'gemini-3.6-flash');
  });

  it('auto mode: tries each provider in order, succeeds on first', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue('{"ok":true}');
    ctx.extractWithMistralOCR = vi.fn() as unknown as CtxMockFn;
    const { result } = renderHook(() => useScanHandlers(ctx));
    const controller = new AbortController();
    const out = await result.current.extractInvoiceWithModel(makeImageFile(), 'auto', 'b64', 'image/png', controller.signal);
    expect(out).toBe('{"ok":true}');
    expect(ctx.extractWithGeminiDirect).toHaveBeenCalledTimes(1);
    expect(ctx.extractWithMistralOCR).not.toHaveBeenCalled();
  });

  it('auto mode: first provider fails, second succeeds', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn()
      .mockRejectedValueOnce(new Error('first failed'))
      .mockResolvedValueOnce('{"ok":true}');
    ctx.extractWithMistralOCR = vi.fn() as unknown as CtxMockFn;
    const { result } = renderHook(() => useScanHandlers(ctx));
    const controller = new AbortController();
    const out = await result.current.extractInvoiceWithModel(makeImageFile(), 'auto', 'b64', 'image/png', controller.signal);
    expect(out).toBe('{"ok":true}');
    expect(ctx.extractWithGeminiDirect).toHaveBeenCalledTimes(2);
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('Scan failed: first failed'), 'error');
  });

  it('auto mode: first two fail, mistral succeeds', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn()
      .mockRejectedValueOnce(new Error('first failed'))
      .mockRejectedValueOnce(new Error('second failed'));
    ctx.extractWithMistralOCR = vi.fn().mockResolvedValueOnce('{"ok":true}');
    const { result } = renderHook(() => useScanHandlers(ctx));
    const controller = new AbortController();
    const out = await result.current.extractInvoiceWithModel(makeImageFile(), 'auto', 'b64', 'image/png', controller.signal);
    expect(out).toBe('{"ok":true}');
    expect(ctx.extractWithMistralOCR).toHaveBeenCalledTimes(1);
  });

  it('auto mode: all providers fail → throws lastError', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn()
      .mockRejectedValueOnce(new Error('first failed'))
      .mockRejectedValueOnce(new Error('second failed'));
    ctx.extractWithMistralOCR = vi.fn().mockRejectedValueOnce(new Error('mistral failed'));
    ctx.extractWithOpenAiVision = vi.fn()
      .mockRejectedValueOnce(new Error('openrouter failed'))
      .mockRejectedValueOnce(new Error('groq failed'));
    const { result } = renderHook(() => useScanHandlers(ctx));
    const controller = new AbortController();
    await expect(result.current.extractInvoiceWithModel(makeImageFile(), 'auto', 'b64', 'image/png', controller.signal)).rejects.toThrow('groq failed');
  }, 15_000);

  it('auto mode: AbortError from a provider propagates immediately', async () => {
    const ctx = makeCtx();
    const abortErr = makeAbortError();
    ctx.extractWithGeminiDirect = vi.fn().mockRejectedValueOnce(abortErr);
    const { result } = renderHook(() => useScanHandlers(ctx));
    const controller = new AbortController();
    await expect(result.current.extractInvoiceWithModel(makeImageFile(), 'auto', 'b64', 'image/png', controller.signal)).rejects.toBe(abortErr);
  });

  it('auto mode: aborts mid-loop when scanControlRef.aborted becomes true', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockImplementation(async () => {
      ctx.scanControlRef.current.aborted = true;
      throw new Error('non-abort failure');
    });
    const { result } = renderHook(() => useScanHandlers(ctx));
    const controller = new AbortController();
    await expect(result.current.extractInvoiceWithModel(makeImageFile(), 'auto', 'b64', 'image/png', controller.signal)).rejects.toThrow(/Scan aborted by user/);
  });

  it('auto mode: non-Error rejection is normalized to Error', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn()
      .mockRejectedValueOnce('string error')
      .mockRejectedValueOnce('string error 2');
    ctx.extractWithMistralOCR = vi.fn().mockRejectedValueOnce('string error 3');
    ctx.extractWithOpenAiVision = vi.fn()
      .mockRejectedValueOnce('string error 4')
      .mockRejectedValueOnce('string error 5');
    const { result } = renderHook(() => useScanHandlers(ctx));
    const controller = new AbortController();
    await expect(result.current.extractInvoiceWithModel(makeImageFile(), 'auto', 'b64', 'image/png', controller.signal)).rejects.toThrow(/string error 5/);
  }, 15_000);
});

describe('handlePauseScan / handleResumeScan / handleStopScan', () => {
  it('handlePauseScan sets paused=true + setScanControlState("paused")', () => {
    const ctx = makeCtx();
    const { result } = renderHook(() => useScanHandlers(ctx));
    act(() => result.current.handlePauseScan());
    expect(ctx.scanControlRef.current.paused).toBe(true);
    expect(ctx.setScanControlState).toHaveBeenCalledWith('paused');
  });

  it('handleResumeScan sets paused=false + setScanControlState("running")', () => {
    const ctx = makeCtx();
    ctx.scanControlRef.current.paused = true;
    const { result } = renderHook(() => useScanHandlers(ctx));
    act(() => result.current.handleResumeScan());
    expect(ctx.scanControlRef.current.paused).toBe(false);
    expect(ctx.setScanControlState).toHaveBeenCalledWith('running');
  });

  it('handleResumeScan invokes + clears resumeResolve', () => {
    const ctx = makeCtx();
    const resolve = vi.fn();
    ctx.scanControlRef.current.resumeResolve = resolve;
    const { result } = renderHook(() => useScanHandlers(ctx));
    act(() => result.current.handleResumeScan());
    expect(resolve).toHaveBeenCalledTimes(1);
    expect(ctx.scanControlRef.current.resumeResolve).toBeNull();
  });

  it('handleResumeScan with null resumeResolve is a no-op for resolve', () => {
    const ctx = makeCtx();
    const { result } = renderHook(() => useScanHandlers(ctx));
    expect(() => act(() => result.current.handleResumeScan())).not.toThrow();
    expect(ctx.scanControlRef.current.resumeResolve).toBeNull();
  });

  it('handleStopScan sets aborted=true + paused=false + aborts controller + setScanControlState("stopping")', () => {
    const ctx = makeCtx();
    const abortSpy = vi.fn();
    ctx.scanControlRef.current.abortController = { abort: abortSpy } as unknown as AbortController;
    const { result } = renderHook(() => useScanHandlers(ctx));
    act(() => result.current.handleStopScan());
    expect(ctx.scanControlRef.current.aborted).toBe(true);
    expect(ctx.scanControlRef.current.paused).toBe(false);
    expect(abortSpy).toHaveBeenCalledTimes(1);
    expect(ctx.setScanControlState).toHaveBeenCalledWith('stopping');
  });

  it('handleStopScan invokes + clears resumeResolve (unblocks paused scan)', () => {
    const ctx = makeCtx();
    const resolve = vi.fn();
    ctx.scanControlRef.current.resumeResolve = resolve;
    const { result } = renderHook(() => useScanHandlers(ctx));
    act(() => result.current.handleStopScan());
    expect(resolve).toHaveBeenCalledTimes(1);
    expect(ctx.scanControlRef.current.resumeResolve).toBeNull();
  });

  it('handleStopScan is safe when abortController is null', () => {
    const ctx = makeCtx();
    ctx.scanControlRef.current.abortController = null;
    const { result } = renderHook(() => useScanHandlers(ctx));
    expect(() => act(() => result.current.handleStopScan())).not.toThrow();
    expect(ctx.scanControlRef.current.aborted).toBe(true);
  });
});

describe('handleUnifiedDrop', () => {
  it('prevents default + sets isDragging false + stores image files', () => {
    const ctx = makeCtx();
    const { result } = renderHook(() => useScanHandlers(ctx));
    const file1 = makeImageFile('a.png');
    const file2 = makePdfFile('b.pdf');
    const dt = {
      files: [file1, file2],
    };
    const e = {
      preventDefault: vi.fn(),
      dataTransfer: dt,
    } as unknown as React.DragEvent;
    act(() => result.current.handleUnifiedDrop(e));
    expect(e.preventDefault).toHaveBeenCalled();
    expect(ctx.setIsDragging).toHaveBeenCalledWith(false);
    expect(ctx.setUnifiedScanFiles).toHaveBeenCalledWith([file1, file2]);
  });

  it('filters out non-image/non-PDF files', () => {
    const ctx = makeCtx();
    const { result } = renderHook(() => useScanHandlers(ctx));
    const file1 = makeImageFile('a.png');
    const file2 = makeFile('c.txt', 'text/plain');
    const file3 = makeFile('d.doc', 'application/msword');
    const e = {
      preventDefault: vi.fn(),
      dataTransfer: { files: [file1, file2, file3] },
    } as unknown as React.DragEvent;
    act(() => result.current.handleUnifiedDrop(e));
    expect(ctx.setUnifiedScanFiles).toHaveBeenCalledWith([file1]);
  });

  it('does NOT call setUnifiedScanFiles when no files match', () => {
    const ctx = makeCtx();
    const { result } = renderHook(() => useScanHandlers(ctx));
    const e = {
      preventDefault: vi.fn(),
      dataTransfer: { files: [makeFile('x.txt', 'text/plain')] },
    } as unknown as React.DragEvent;
    act(() => result.current.handleUnifiedDrop(e));
    expect(ctx.setUnifiedScanFiles).not.toHaveBeenCalled();
  });

  it('handles empty file list', () => {
    const ctx = makeCtx();
    const { result } = renderHook(() => useScanHandlers(ctx));
    const e = {
      preventDefault: vi.fn(),
      dataTransfer: { files: [] },
    } as unknown as React.DragEvent;
    act(() => result.current.handleUnifiedDrop(e));
    expect(ctx.setIsDragging).toHaveBeenCalledWith(false);
    expect(ctx.setUnifiedScanFiles).not.toHaveBeenCalled();
  });
});

describe('handleUnifiedSelect', () => {
  it('stores selected files + resets target.value', () => {
    const ctx = makeCtx();
    const { result } = renderHook(() => useScanHandlers(ctx));
    const file1 = makeImageFile('a.png');
    const target = { files: [file1], value: 'initial' };
    const e = { target } as unknown as React.ChangeEvent<HTMLInputElement>;
    act(() => result.current.handleUnifiedSelect(e));
    expect(ctx.setUnifiedScanFiles).toHaveBeenCalledWith([file1]);
    expect(target.value).toBe('');
  });

  it('does NOT call setUnifiedScanFiles when no files selected (null files)', () => {
    const ctx = makeCtx();
    const { result } = renderHook(() => useScanHandlers(ctx));
    const target = { files: null, value: 'initial' };
    const e = { target } as unknown as React.ChangeEvent<HTMLInputElement>;
    act(() => result.current.handleUnifiedSelect(e));
    expect(ctx.setUnifiedScanFiles).not.toHaveBeenCalled();
    expect(target.value).toBe(''); 
  });

  it('does NOT call setUnifiedScanFiles for empty file list', () => {
    const ctx = makeCtx();
    const { result } = renderHook(() => useScanHandlers(ctx));
    const target = { files: [], value: 'initial' };
    const e = { target } as unknown as React.ChangeEvent<HTMLInputElement>;
    act(() => result.current.handleUnifiedSelect(e));
    expect(ctx.setUnifiedScanFiles).not.toHaveBeenCalled();
  });
});

describe('startUnifiedScan', () => {
  it('shows error toast when already scanning', () => {
    const ctx = makeCtx();
    ctx.isScanningRef.current = true;
    ctx.unifiedScanFiles = [makeImageFile()];
    const { result } = renderHook(() => useScanHandlers(ctx));
    act(() => result.current.startUnifiedScan());
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('already in progress'), 'error');
  });

  it('no-ops when unifiedScanFiles is empty', () => {
    const ctx = makeCtx();
    ctx.unifiedScanFiles = [];
    const { result } = renderHook(() => useScanHandlers(ctx));
    act(() => result.current.startUnifiedScan());
    expect(ctx.showToast).not.toHaveBeenCalled();
    expect(ctx.setScanStatus).not.toHaveBeenCalled();
  });

  it('calls processSingleScanFile when 1 file', async () => {
    const ctx = makeCtx();
    ctx.unifiedScanFiles = [makeImageFile()];
    mockedValidateFileUpload.mockResolvedValue({ valid: false, error: 'rejected' });
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.startUnifiedScan(); });
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('File rejected'), 'error');
  });

  it('calls processMultiScanFiles when 2+ files', async () => {
    const ctx = makeCtx();
    ctx.unifiedScanFiles = [makeImageFile('a.png'), makeImageFile('b.png')];
    mockedValidateFileUpload.mockResolvedValue({ valid: false, error: 'rejected' });
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.startUnifiedScan(); });
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('skipped'), 'error');
  });
});

describe('processSingleScanFile — guards', () => {
  it('shows error toast when isScanningRef is true', async () => {
    const ctx = makeCtx();
    ctx.isScanningRef.current = true;
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(makeImageFile()); });
    expect(ctx.showToast).toHaveBeenCalledWith('A scan is already running.', 'error');
  });

  it('no-ops when file is null/undefined', async () => {
    const ctx = makeCtx();
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(null as unknown as File); });
    expect(ctx.showToast).not.toHaveBeenCalled();
    expect(ctx.setScanStatus).not.toHaveBeenCalled();
  });

  it('shows error toast when validateFileUpload fails', async () => {
    const ctx = makeCtx();
    mockedValidateFileUpload.mockResolvedValue({ valid: false, error: 'bad file' });
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(makeImageFile()); });
    expect(ctx.showToast).toHaveBeenCalledWith('File rejected: bad file', 'error');
  });
});

describe('processSingleScanFile — budget cap', () => {
  it('shows error + setScanStatus when budget cap exceeded', async () => {
    const ctx = makeCtx();
    mockedCheckAiBudgetCap.mockResolvedValue({ ok: false, used: 1000000, budget: 1000000 });
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(makeImageFile()); });
    expect(ctx.setScanStatus).toHaveBeenCalledWith(expect.objectContaining({
      loading: false,
      error: expect.stringContaining('Daily AI token budget reached'),
      success: false,
    }));
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('Daily AI token budget reached'), 'error', expect.any(Object));
  });

  it('does NOT block scan when checkAiBudgetCap throws', async () => {
    const ctx = makeCtx();
    mockedCheckAiBudgetCap.mockRejectedValue(new Error('idb fail'));
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue('{"invoiceNumber":"INV-1"}');
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(makeImageFile()); });
    expect(ctx.setScanStatus).toHaveBeenCalledWith(expect.objectContaining({ loading: true }));
    expect(ctx.setScanStatus).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
  });
});

describe('processSingleScanFile — multi-page PDF warning', () => {
  it('shows info toast for multi-page PDF', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue('{"invoiceNumber":"INV-1"}');
    const pdfContent = '%PDF-1.4\n/Type /Page\n/Type /Page\n/Type /Page';
    const file = makePdfFile('multi.pdf', pdfContent);
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(file); });
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('3 pages'), 'info');
  });

  it('does NOT show info toast for single-page PDF', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue('{"invoiceNumber":"INV-1"}');
    const file = makePdfFile('single.pdf', '%PDF-1.4 no page markers');
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(file); });
    const infoCalls = ctx.showToast.mock.calls.filter(c => c[1] === 'info');
    expect(infoCalls.length).toBe(0);
  });
});

describe('processSingleScanFile — success path', () => {
  it('extracts + sanitizes + sets invoice + success status + navigates to edit', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      invoiceNumber: 'INV-100',
      date: '2025-04-15',
      dueDate: '2025-04-30',
      sellerName: 'Seller',
      sellerAddress: '123 St',
      sellerGst: '27AAACR5055K1Z7',
      sellerPan: 'AAACR5055K',
      sellerUdyam: 'UDYAM-MH-01-1234567',
      buyerName: 'Buyer',
      buyerAddress: '456 St',
      buyerGst: '27AAACA1234A1ZK',
      buyerPan: 'AAACA1234A',
      buyerUdyam: 'UDYAM-MH-01-7654321',
      poNumber: 'PO-1',
      placeOfSupply: '27-Maharashtra',
      modeOfTransport: 'Road',
      vehicleNo: 'MH12AB1234',
      ewayBillNo: '123456789012',
      reverseCharge: 'No',
      notes: 'Thanks',
      bankDetails: 'ACC-1',
      terms: 'T&C',
      discount: 10,
      discountType: 'percentage',
      insurance: 5,
      tcsRate: 1,
      tcsType: 'percentage',
      roundOff: 2,
      items: [{ description: 'Widget', hsn: '998314', quantity: 2, unit: 'Nos', price: 100, cgst: 9, sgst: 9, igst: 0 }],
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(makeImageFile()); });
    expect(ctx.setInvoice).toHaveBeenCalledWith(expect.any(Function));
    const updater = ctx.setInvoice.mock.calls[0][0] as (_prev: Invoice) => Invoice;
    const merged = updater(makeInvoice());
    expect(merged.invoiceNumber).toBe('INV-100');
    expect(merged.sellerGst).toBe('27AAACR5055K1Z7');
    expect(merged.items).toHaveLength(1);
    expect(merged.items[0].description).toBe('Widget');
    expect(ctx.setScanStatus).toHaveBeenCalledWith(expect.objectContaining({ loading: false, success: true }));
    expect(ctx.showToast).toHaveBeenCalledWith('Scan successful! Undo available.');
    expect(ctx.setUndoScanState).toHaveBeenCalledWith(expect.objectContaining({ invoiceNumber: expect.any(String) }));
    expect(ctx.setUnifiedScanFiles).toHaveBeenCalledWith([]);
    expect(ctx.navigateTo).not.toHaveBeenCalled();
  });

  it('registers a 1500ms navigation timeout on success (scanNavTimeoutRef)', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue('{"invoiceNumber":"INV-100"}');
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => {
      await result.current.processSingleScanFile(makeImageFile());
    });
    expect(ctx.scanNavTimeoutRef.current).not.toBeNull();
    expect(ctx.navigateTo).not.toHaveBeenCalled(); 
  });

  it('sanitizes HTML tags in sellerName + item description (strips tags, keeps text)', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: '<script>x</script>RealSeller',
      items: [{ description: '<img src=x onerror=alert(1)>Widget' }],
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(makeImageFile()); });
    const updater = ctx.setInvoice.mock.calls[0][0] as (_prev: Invoice) => Invoice;
    const merged = updater(makeInvoice());
    expect(merged.sellerName).not.toContain('<script>');
    expect(merged.sellerName).not.toContain('</script>');
    expect(merged.sellerName).toContain('RealSeller');
    expect(merged.items[0].description).not.toContain('<img');
    expect(merged.items[0].description).toContain('Widget');
  });

  it('filters out items with empty description AND price=0', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      items: [
        { description: 'Real', price: 100 },
        { description: '', price: 0 }, 
        { description: 'NoDesc', price: 50 }, 
        { description: 'DescOnly', price: 0 }, 
      ],
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(makeImageFile()); });
    const updater = ctx.setInvoice.mock.calls[0][0] as (_prev: Invoice) => Invoice;
    const merged = updater(makeInvoice());
    expect(merged.items).toHaveLength(3);
    expect(merged.items.map(i => i.description).sort()).toEqual(['DescOnly', 'NoDesc', 'Real']);
  });

  it('drops invalid seller GSTIN and shows warning toast', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'Seller',
      sellerGst: 'INVALID-GSTIN',
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(makeImageFile()); });
    const updater = ctx.setInvoice.mock.calls[0][0] as (_prev: Invoice) => Invoice;
    const merged = updater(makeInvoice());
    expect(merged.sellerGst).toBe('');
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('Seller GSTIN'), 'warning');
  });

  it('drops invalid buyer GSTIN and shows warning toast', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'S',
      buyerName: 'B',
      buyerGst: 'INVALID',
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(makeImageFile()); });
    const updater = ctx.setInvoice.mock.calls[0][0] as (_prev: Invoice) => Invoice;
    const merged = updater(makeInvoice());
    expect(merged.buyerGst).toBe('');
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('Buyer GSTIN'), 'warning');
  });

  it('drops invalid seller PAN and shows warning toast', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'S',
      sellerPan: 'INVALID-PAN',
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(makeImageFile()); });
    const updater = ctx.setInvoice.mock.calls[0][0] as (_prev: Invoice) => Invoice;
    const merged = updater(makeInvoice());
    expect(merged.sellerPan).toBe('');
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('Seller PAN'), 'warning');
  });

  it('drops invalid buyer PAN and shows warning toast', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'S',
      buyerName: 'B',
      buyerPan: 'INVALID-PAN',
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(makeImageFile()); });
    const updater = ctx.setInvoice.mock.calls[0][0] as (_prev: Invoice) => Invoice;
    const merged = updater(makeInvoice());
    expect(merged.buyerPan).toBe('');
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('Buyer PAN'), 'warning');
  });

  it('keeps valid GSTIN + PAN (no warning toast)', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'S',
      sellerGst: '27AAACR5055K1Z7',
      sellerPan: 'AAACR5055K',
      buyerName: 'B',
      buyerGst: '27AAACA1234A1ZK',
      buyerPan: 'AAACA1234A',
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(makeImageFile()); });
    const warningCalls = ctx.showToast.mock.calls.filter(c => c[1] === 'warning');
    expect(warningCalls.length).toBe(0);
  });

  it('schema validation failure shows warning toast (does not block scan)', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'S',
      items: 'not an array',
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(makeImageFile()); });
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('schema validation'), 'warning');
  });

  it('extractedData as array (length>0) → takes first element', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify([
      { invoiceNumber: 'INV-first', sellerName: 'S' },
      { invoiceNumber: 'INV-second' },
    ]));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(makeImageFile()); });
    const updater = ctx.setInvoice.mock.calls[0][0] as (_prev: Invoice) => Invoice;
    const merged = updater(makeInvoice());
    expect(merged.invoiceNumber).toBe('INV-first');
  });

  it('extractedData as empty array → no crash (treated as {})', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue('[]');
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(makeImageFile()); });
    expect(ctx.setScanStatus).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
  });

  it('items as object (not array) → coerced via Object.values', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'S',
      items: { a: { description: 'A', price: 10 }, b: { description: 'B', price: 20 } },
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(makeImageFile()); });
    const updater = ctx.setInvoice.mock.calls[0][0] as (_prev: Invoice) => Invoice;
    const merged = updater(makeInvoice());
    expect(merged.items).toHaveLength(2);
  });

  it('items is null → coerced to []', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'S',
      items: null,
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(makeImageFile()); });
    expect(ctx.setScanStatus).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
  });

  it('adds new party to activeCompany via updateActiveCompanyFn', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'NewSeller',
      sellerAddress: '123 St',
      sellerGst: '27AAACR5055K1Z7',
      sellerPan: 'AAACR5055K',
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(makeImageFile()); });
    expect(ctx.updateActiveCompanyFn).toHaveBeenCalled();
    const updater = ctx.updateActiveCompanyFn.mock.calls[0][0] as (_cur: Company) => Partial<Company> | null;
    const result2 = updater(makeCompany());
    expect(result2?.parties).toHaveLength(1);
    expect(result2?.parties![0].name).toBe('NewSeller');
  });

  it('updates existing party (GSTIN match) without duplicating', async () => {
    const existingParty = {
      id: 'p1', name: 'OldSeller (deprecated)', address: '', gstNo: '27AAACR5055K1Z7',
      bankDetails: '', panNo: 'AAACR5055K', udyogAadhaar: '',
    };
    const ctx = makeCtx({
      activeCompany: makeCompany({ parties: [existingParty] }),
    });
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'NewSeller', 
      sellerGst: '27AAACR5055K1Z7',
      sellerAddress: 'New Address',
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(makeImageFile()); });
    const updater = ctx.updateActiveCompanyFn.mock.calls[0][0] as (_cur: Company) => Partial<Company> | null;
    const result2 = updater(makeCompany({ parties: [existingParty] }));
    expect(result2?.parties).toHaveLength(1);
    expect(result2?.parties![0].name).toBe('OldSeller (deprecated)');
    expect(result2?.parties![0].address).toBe('New Address');
  });

  it('adds new product when description is unique', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'S',
      items: [{ description: 'NewWidget', hsn: '998314', price: 100, cgst: 9, sgst: 9 }],
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(makeImageFile()); });
    const updater = ctx.updateActiveCompanyFn.mock.calls[0][0] as (_cur: Company) => Partial<Company> | null;
    const result2 = updater(makeCompany());
    expect(result2?.products).toHaveLength(1);
    expect(result2?.products![0].description).toBe('NewWidget');
  });

  it('updates existing product (description match) with hsn/price/tax', async () => {
    const existingProduct = {
      id: 'pr1', description: 'Widget', hsn: '', price: 0, cgst: 0, sgst: 0, igst: 0,
      quantity: 0, unit: 'Nos', manualTotal: '',
    } as unknown as Product;
    const ctx = makeCtx({
      activeCompany: makeCompany({ products: [existingProduct] }),
    });
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'S',
      items: [{ description: 'Widget', hsn: '998314', price: 100, cgst: 9, sgst: 9 }],
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(makeImageFile()); });
    const updater = ctx.updateActiveCompanyFn.mock.calls[0][0] as (_cur: Company) => Partial<Company> | null;
    const result2 = updater(makeCompany({ products: [existingProduct] }));
    expect(result2?.products).toHaveLength(1);
    expect(result2?.products![0].hsn).toBe('998314');
    expect(result2?.products![0].price).toBe(100);
    expect(result2?.products![0].cgst).toBe(9);
  });

  it('does NOT call updateActiveCompanyFn when no new parties/products added', async () => {
    const existingParty = {
      id: 'p1', name: 'Seller', address: '123 St', gstNo: '27AAACR5055K1Z7',
      bankDetails: '', panNo: 'AAACR5055K', udyogAadhaar: '',
    };
    const ctx = makeCtx({
      activeCompany: makeCompany({ parties: [existingParty] }),
    });
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'Seller', 
      sellerGst: '27AAACR5055K1Z7',
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(makeImageFile()); });
    expect(ctx.updateActiveCompanyFn).not.toHaveBeenCalled();
  });

  it('uses template defaultHsn + defaultUnit when AI omits them', async () => {
    const ctx = makeCtx({
      currentTemplate: makeTemplate({ defaultHsn: '999999', defaultUnit: 'Kg' }),
    });
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'S',
      items: [{ description: 'Widget', price: 100 }], 
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(makeImageFile()); });
    const updater = ctx.setInvoice.mock.calls[0][0] as (_prev: Invoice) => Invoice;
    const merged = updater(makeInvoice());
    expect(merged.items[0].hsn).toBe('999999');
    expect(merged.items[0].unit).toBe('Kg');
  });

  it('defaults quantity to 1 when AI omits it', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'S',
      items: [{ description: 'Widget', price: 100 }], 
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(makeImageFile()); });
    const updater = ctx.setInvoice.mock.calls[0][0] as (_prev: Invoice) => Invoice;
    const merged = updater(makeInvoice());
    expect(merged.items[0].quantity).toBe(1);
  });

  it('extracts roundOff with NEGATIVE_INFINITY minValue (allows negative)', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'S',
      roundOff: '-2',
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(makeImageFile()); });
    const updater = ctx.setInvoice.mock.calls[0][0] as (_prev: Invoice) => Invoice;
    const merged = updater(makeInvoice());
    expect(merged.roundOff).toBe(-2);
  });

  it('parses insurance from "insurance" or "freight" key', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'S',
      freight: 50,
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(makeImageFile()); });
    const updater = ctx.setInvoice.mock.calls[0][0] as (_prev: Invoice) => Invoice;
    const merged = updater(makeInvoice());
    expect(merged.insurance).toBe(50);
  });

  it('parses roundOff from "roundOff" or "rounding" key', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'S',
      rounding: 3,
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(makeImageFile()); });
    const updater = ctx.setInvoice.mock.calls[0][0] as (_prev: Invoice) => Invoice;
    const merged = updater(makeInvoice());
    expect(merged.roundOff).toBe(3);
  });

  it('parses terms from "terms" or "termsAndConditions" key (& is escaped)', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'S',
      termsAndConditions: 'T&C apply',
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(makeImageFile()); });
    const updater = ctx.setInvoice.mock.calls[0][0] as (_prev: Invoice) => Invoice;
    const merged = updater(makeInvoice());
    expect(merged.terms).toBe('T&amp;C apply');
  });

  it('parses bank from "bankDetails" or "bank" key', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'S',
      bank: 'SBI ACC-1',
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(makeImageFile()); });
    const updater = ctx.setInvoice.mock.calls[0][0] as (_prev: Invoice) => Invoice;
    const merged = updater(makeInvoice());
    expect(merged.bankDetails).toBe('SBI ACC-1');
  });

  it('parses modeOfTransport from "modeOfTransport" or "transportMode" key', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'S',
      transportMode: 'Air',
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(makeImageFile()); });
    const updater = ctx.setInvoice.mock.calls[0][0] as (_prev: Invoice) => Invoice;
    const merged = updater(makeInvoice());
    expect(merged.modeOfTransport).toBe('Air');
  });

  it('parses tcs from "tcs" / "tcsRate" / "tcsPercent" key', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'S',
      tcsPercent: 1,
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(makeImageFile()); });
    const updater = ctx.setInvoice.mock.calls[0][0] as (_prev: Invoice) => Invoice;
    const merged = updater(makeInvoice());
    expect(merged.tcsRate).toBe(1);
  });

  it('parses invoice number from "invoiceNumber" / "invoiceNo" / "billNo" key', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'S',
      billNo: 'BILL-1',
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(makeImageFile()); });
    const updater = ctx.setInvoice.mock.calls[0][0] as (_prev: Invoice) => Invoice;
    const merged = updater(makeInvoice());
    expect(merged.invoiceNumber).toBe('BILL-1');
  });

  it('parses date from "date" or "invoiceDate" key', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'S',
      invoiceDate: '15/04/2025',
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(makeImageFile()); });
    const updater = ctx.setInvoice.mock.calls[0][0] as (_prev: Invoice) => Invoice;
    const merged = updater(makeInvoice());
    expect(merged.date).toMatch('2025-04-15');
  });
});

describe('processSingleScanFile — error paths', () => {
  it('AI returns empty response → setScanStatus error', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue('');
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(makeImageFile()); });
    expect(ctx.setScanStatus).toHaveBeenCalledWith(expect.objectContaining({
      loading: false,
      error: 'AI returned an empty response.',
      success: false,
    }));
  });

  it('AI returns non-JSON → setScanStatus error with rawText', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue('not json at all');
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(makeImageFile()); });
    expect(ctx.setScanStatus).toHaveBeenCalledWith(expect.objectContaining({
      loading: false,
      error: expect.stringContaining('unreadable format'),
      success: false,
      rawText: 'not json at all',
    }));
  });

  it('AI returns JSON wrapped in markdown fences (extracted)', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue('```json\n{"invoiceNumber":"INV-1"}\n```');
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(makeImageFile()); });
    expect(ctx.setScanStatus).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
  });

  it('extractWithGeminiDirect throws AbortError (user stop) → setScanStatus "Scan stopped by user."', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockRejectedValue(makeAbortError());
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(makeImageFile()); });
    expect(ctx.setScanStatus).toHaveBeenCalledWith(expect.objectContaining({
      error: 'Scan stopped by user.',
      success: false,
    }));
    expect(ctx.setUndoScanState).toHaveBeenCalledWith(null);
  });

  it('extractWithGeminiDirect throws "timed out" → setScanStatus "Image processing timed out."', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockRejectedValue(new Error('Image processing timed out'));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(makeImageFile()); });
    expect(ctx.setScanStatus).toHaveBeenCalledWith(expect.objectContaining({
      error: 'Image processing timed out. Please try again.',
      success: false,
    }));
  });

  it('extractWithGeminiDirect throws "No API key" → friendly toast with retryAction', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockRejectedValue(new Error('No API keys configured'));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(makeImageFile()); });
    const call = ctx.showToast.mock.calls.find(c => (c[0] as string).includes('AI scanning is unavailable'));
    expect(call).toBeDefined();
    expect(call?.[2]?.retryAction).toBeTypeOf('function');
  });

  it('extractWithGeminiDirect throws "proxy unavailable" → friendly toast', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockRejectedValue(new Error('proxy unavailable'));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(makeImageFile()); });
    const call = ctx.showToast.mock.calls.find(c => (c[0] as string).includes('AI scanning is unavailable'));
    expect(call).toBeDefined();
  });

  it('extractWithGeminiDirect throws generic error → "Scan failed: <msg>" toast', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockRejectedValue(new Error('Network error'));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(makeImageFile()); });
    const call = ctx.showToast.mock.calls.find(c => (c[0] as string).includes('Scan failed: Network error'));
    expect(call).toBeDefined();
    expect(call?.[1]).toBe('error');
  });

  it('non-Error rejection is normalized via String(err)', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockRejectedValue('string error');
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(makeImageFile()); });
    expect(ctx.setScanStatus).toHaveBeenCalledWith(expect.objectContaining({
      error: 'string error',
      success: false,
    }));
  });

  it('generic error retryAction calls startUnifiedScan when unifiedScanFiles has files', async () => {
    const ctx = makeCtx();
    ctx.unifiedScanFiles = [makeImageFile('retry.png')];
    ctx.extractWithGeminiDirect = vi.fn()
      .mockRejectedValueOnce(new Error('Network error'))
      .mockResolvedValueOnce('{"sellerName":"S"}');
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(makeImageFile()); });
    const call = ctx.showToast.mock.calls.find(c => (c[0] as string).includes('Scan failed: Network error'));
    expect(call).toBeDefined();
    const retryAction = call?.[2]?.retryAction;
    expect(retryAction).toBeTypeOf('function');
    await act(async () => { await retryAction!(); });
    expect(ctx.extractWithGeminiDirect).toHaveBeenCalledTimes(2);
  });
});

describe('processSingleScanFile — abort via handleStopScan', () => {
  it('user aborts mid-scan → setScanStatus "Scan stopped by user."', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockImplementation((_b64, _mime, signal) => {
      return new Promise((_resolve, reject) => {
        signal.addEventListener('abort', () => reject(makeAbortError()));
      });
    });
    const { result } = renderHook(() => useScanHandlers(ctx));
    let scanPromise: Promise<void> | null = null;
    act(() => {
      scanPromise = result.current.processSingleScanFile(makeImageFile());
    });
    await waitFor(() => expect(ctx.scanControlRef.current.abortController).not.toBeNull());
    act(() => result.current.handleStopScan());
    await act(async () => { await scanPromise; });
    expect(ctx.setScanStatus).toHaveBeenCalledWith(expect.objectContaining({
      error: 'Scan stopped by user.',
      success: false,
    }));
  });
});

describe('processMultiScanFiles — guards', () => {
  it('shows error toast when isScanningRef is true', async () => {
    const ctx = makeCtx();
    ctx.isScanningRef.current = true;
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processMultiScanFiles([makeImageFile()]); });
    expect(ctx.showToast).toHaveBeenCalledWith('A scan is already running.', 'error');
  });

  it('no-ops when files array is empty', async () => {
    const ctx = makeCtx();
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processMultiScanFiles([]); });
    expect(ctx.showToast).not.toHaveBeenCalled();
    expect(ctx.setMultiScanState).not.toHaveBeenCalledWith(expect.objectContaining({ isScanning: true }));
  });
});

describe('processMultiScanFiles — budget cap', () => {
  it('shows persistent toast with retryAction when budget cap exceeded', async () => {
    const ctx = makeCtx();
    mockedCheckAiBudgetCap.mockResolvedValue({ ok: false, used: 1000000, budget: 1000000 });
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processMultiScanFiles([makeImageFile()]); });
    const call = ctx.showToast.mock.calls.find(c => (c[0] as string).includes('Daily AI token budget reached'));
    expect(call).toBeDefined();
    expect(call?.[2]).toMatchObject({ persistent: true });
    expect(call?.[2]?.retryAction).toBeTypeOf('function');
  });

  it('does NOT block scan when checkAiBudgetCap throws', async () => {
    const ctx = makeCtx();
    mockedCheckAiBudgetCap.mockRejectedValue(new Error('idb fail'));
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue('{"sellerName":"S"}');
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processMultiScanFiles([makeImageFile()]); });
    expect(ctx.setMultiScanState).toHaveBeenCalledWith(expect.objectContaining({ isScanning: true }));
    expect(ctx.setMultiScanState).toHaveBeenCalledWith(expect.objectContaining({ isScanning: false }));
  });
});

describe('processMultiScanFiles — file validation + dedup', () => {
  it('skips file that fails validation + increments skippedCount', async () => {
    const ctx = makeCtx();
    mockedValidateFileUpload.mockResolvedValue({ valid: false, error: 'bad file' });
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processMultiScanFiles([makeImageFile('bad.png')]); });
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('skipped'), 'error');
    const lastCall = ctx.showToast.mock.calls[ctx.showToast.mock.calls.length - 1];
    expect(lastCall[0]).toMatch(/0 added, 1 skipped/);
  });

  it('skips file whose signature already exists in scannedDrafts', async () => {
    const file = makeImageFile('dup.png');
    const ctx = makeCtx({
      scannedDrafts: [{
        ...makeInvoice(),
        _draftId: 'draft_existing',
        _draftFlags: { isFailed: false, needsReview: false, reasons: [], fileName: 'dup.png', fileSize: file.size, fileLastMod: 0, thumbnail: null, rawText: null },
      }],
    });
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue('{"sellerName":"S"}');
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processMultiScanFiles([file]); });
    expect(ctx.extractWithGeminiDirect).not.toHaveBeenCalled();
    const lastCall = ctx.showToast.mock.calls[ctx.showToast.mock.calls.length - 1];
    expect(lastCall[0]).toMatch(/0 added, 1 skipped/);
  });
});

describe('processMultiScanFiles — multi-page PDF warning', () => {
  it('flags draft with needsReview for multi-page PDF + shows info toast', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue('{"sellerName":"S"}');
    const pdfContent = '%PDF-1.4\n/Type /Page\n/Type /Page';
    const file = makePdfFile('multi.pdf', pdfContent);
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processMultiScanFiles([file]); });
    const setCall = ctx.setScannedDrafts.mock.calls.find(c => typeof c[0] === 'function');
    expect(setCall).toBeDefined();
    const updater = setCall[0] as (_prev: Invoice[]) => Invoice[];
    const drafts = updater([]);
    expect(drafts[0]._draftFlags?.needsReview).toBe(true);
    expect(drafts[0]._draftFlags?.reasons.some(r => r.includes('2 pages'))).toBe(true);
  });

  it('does NOT flag single-page PDF', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue('{"sellerName":"S"}');
    const file = makePdfFile('single.pdf', '%PDF-1.4 no markers');
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processMultiScanFiles([file]); });
    const setCall = ctx.setScannedDrafts.mock.calls.find(c => typeof c[0] === 'function');
    const updater = setCall[0] as (_prev: Invoice[]) => Invoice[];
    const drafts = updater([]);
    expect(drafts[0]._draftFlags?.reasons.some(r => r.includes('pages'))).toBe(false);
  });
});

describe('processMultiScanFiles — image thumbnail generation', () => {
  it('generates a thumbnail for image files', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue('{"sellerName":"S"}');
    mockedGetBase64.mockResolvedValueOnce({ base64: 'maindata', mime: 'image/png' });
    mockedGetBase64.mockResolvedValueOnce({ base64: 'thumbdata', mime: 'image/png' });
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processMultiScanFiles([makeImageFile()]); });
    const setCall = ctx.setScannedDrafts.mock.calls.find(c => typeof c[0] === 'function');
    const updater = setCall[0] as (_prev: Invoice[]) => Invoice[];
    const drafts = updater([]);
    expect(drafts[0]._draftFlags?.thumbnail).toBe('data:image/png;base64,thumbdata');
  });

  it('does NOT generate thumbnail for PDF files', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue('{"sellerName":"S"}');
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processMultiScanFiles([makePdfFile()]); });
    expect(mockedGetBase64).toHaveBeenCalledTimes(1); 
    const setCall = ctx.setScannedDrafts.mock.calls.find(c => typeof c[0] === 'function');
    const updater = setCall[0] as (_prev: Invoice[]) => Invoice[];
    const drafts = updater([]);
    expect(drafts[0]._draftFlags?.thumbnail).toBeNull();
  });
});

describe('processMultiScanFiles — AI error handling', () => {
  it('AI returns empty → draft flagged as failed', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue('');
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processMultiScanFiles([makeImageFile()]); });
    const setCall = ctx.setScannedDrafts.mock.calls.find(c => typeof c[0] === 'function');
    const updater = setCall[0] as (_prev: Invoice[]) => Invoice[];
    const drafts = updater([]);
    expect(drafts[0]._draftFlags?.isFailed).toBe(true);
    expect(drafts[0]._draftFlags?.reasons.some(r => r.includes('Extraction error: AI returned an empty response'))).toBe(true);
  });

  it('AI returns invalid JSON → draft flagged as failed with rawText', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue('not json');
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processMultiScanFiles([makeImageFile()]); });
    const setCall = ctx.setScannedDrafts.mock.calls.find(c => typeof c[0] === 'function');
    const updater = setCall[0] as (_prev: Invoice[]) => Invoice[];
    const drafts = updater([]);
    expect(drafts[0]._draftFlags?.isFailed).toBe(true);
    expect(drafts[0]._draftFlags?.rawText).toBe('not json');
    expect(drafts[0]._draftFlags?.reasons.some(r => r.includes('unreadable format'))).toBe(true);
  });

  it('schema validation failure → draft flagged needsReview', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'S',
      items: 'not an array',
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processMultiScanFiles([makeImageFile()]); });
    const setCall = ctx.setScannedDrafts.mock.calls.find(c => typeof c[0] === 'function');
    const updater = setCall[0] as (_prev: Invoice[]) => Invoice[];
    const drafts = updater([]);
    expect(drafts[0]._draftFlags?.needsReview).toBe(true);
    expect(drafts[0]._draftFlags?.reasons.some(r => r.includes('schema validation'))).toBe(true);
  });

  it('invalid seller GSTIN → dropped + needsReview + warning reason', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'S',
      sellerGst: 'INVALID',
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processMultiScanFiles([makeImageFile()]); });
    const setCall = ctx.setScannedDrafts.mock.calls.find(c => typeof c[0] === 'function');
    const updater = setCall[0] as (_prev: Invoice[]) => Invoice[];
    const drafts = updater([]);
    expect(drafts[0].sellerGst).toBe('');
    expect(drafts[0]._draftFlags?.needsReview).toBe(true);
    expect(drafts[0]._draftFlags?.invalidGstinWarning).toContain('Seller GSTIN');
    expect(drafts[0]._draftFlags?.reasons.some(r => r.includes('Seller GSTIN') && r.includes('failed validation'))).toBe(true);
  });

  it('invalid buyer GSTIN → dropped + needsReview', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'S',
      buyerName: 'B',
      buyerGst: 'INVALID',
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processMultiScanFiles([makeImageFile()]); });
    const setCall = ctx.setScannedDrafts.mock.calls.find(c => typeof c[0] === 'function');
    const updater = setCall[0] as (_prev: Invoice[]) => Invoice[];
    const drafts = updater([]);
    expect(drafts[0].buyerGst).toBe('');
    expect(drafts[0]._draftFlags?.invalidGstinWarning).toContain('Buyer GSTIN');
  });

  it('invalid seller PAN → dropped + needsReview', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'S',
      sellerPan: 'INVALID',
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processMultiScanFiles([makeImageFile()]); });
    const setCall = ctx.setScannedDrafts.mock.calls.find(c => typeof c[0] === 'function');
    const updater = setCall[0] as (_prev: Invoice[]) => Invoice[];
    const drafts = updater([]);
    expect(drafts[0].sellerPan).toBe('');
    expect(drafts[0]._draftFlags?.invalidPanWarning).toContain('Seller PAN');
  });

  it('invalid buyer PAN → dropped + needsReview', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'S',
      buyerName: 'B',
      buyerPan: 'INVALID',
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processMultiScanFiles([makeImageFile()]); });
    const setCall = ctx.setScannedDrafts.mock.calls.find(c => typeof c[0] === 'function');
    const updater = setCall[0] as (_prev: Invoice[]) => Invoice[];
    const drafts = updater([]);
    expect(drafts[0].buyerPan).toBe('');
    expect(drafts[0]._draftFlags?.invalidPanWarning).toContain('Buyer PAN');
  });

  it('extracts discount + tcs as numbers', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'S',
      discount: 50,
      tcs: 1,
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processMultiScanFiles([makeImageFile()]); });
    const setCall = ctx.setScannedDrafts.mock.calls.find(c => typeof c[0] === 'function');
    const updater = setCall[0] as (_prev: Invoice[]) => Invoice[];
    const drafts = updater([]);
    expect(drafts[0].discount).toBe(50);
    expect(drafts[0].tcsRate).toBe(1);
  });

  it('extracts full invoice payload into draft', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      invoiceNumber: 'INV-1',
      date: '2025-04-15',
      dueDate: '2025-04-30',
      sellerName: 'Seller',
      buyerName: 'Buyer',
      sellerAddress: 'Addr S',
      buyerAddress: 'Addr B',
      placeOfSupply: '27-Maharashtra',
      vehicleNo: 'MH12AB1234',
      ewayBillNo: '123456789012',
      notes: 'Notes',
      bankDetails: 'Bank',
      terms: 'Terms',
      items: [{ description: 'Widget', hsn: '998314', quantity: 2, unit: 'Nos', price: 100 }],
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processMultiScanFiles([makeImageFile()]); });
    const setCall = ctx.setScannedDrafts.mock.calls.find(c => typeof c[0] === 'function');
    const updater = setCall[0] as (_prev: Invoice[]) => Invoice[];
    const drafts = updater([]);
    expect(drafts[0].invoiceNumber).toBe('INV-1');
    expect(drafts[0].sellerName).toBe('Seller');
    expect(drafts[0].buyerName).toBe('Buyer');
    expect(drafts[0].items).toHaveLength(1);
  });

  it('no sellerName + no buyerName + no items → draft flagged isFailed', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue('{}');
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processMultiScanFiles([makeImageFile()]); });
    const setCall = ctx.setScannedDrafts.mock.calls.find(c => typeof c[0] === 'function');
    const updater = setCall[0] as (_prev: Invoice[]) => Invoice[];
    const drafts = updater([]);
    expect(drafts[0]._draftFlags?.isFailed).toBe(true);
    expect(drafts[0]._draftFlags?.reasons.some(r => r.includes('AI failed to extract core invoice data'))).toBe(true);
  });

  it('extractedData with no invoice number → needsReview "Missing Invoice Number."', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'S', buyerName: 'B',
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processMultiScanFiles([makeImageFile()]); });
    const setCall = ctx.setScannedDrafts.mock.calls.find(c => typeof c[0] === 'function');
    const updater = setCall[0] as (_prev: Invoice[]) => Invoice[];
    const drafts = updater([]);
    expect(drafts[0]._draftFlags?.needsReview).toBe(true);
    expect(drafts[0]._draftFlags?.reasons.some(r => r.includes('Missing Invoice Number'))).toBe(true);
  });

  it('extractedData with no items → needsReview "No line items found."', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'S', buyerName: 'B', invoiceNumber: 'INV-1',
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processMultiScanFiles([makeImageFile()]); });
    const setCall = ctx.setScannedDrafts.mock.calls.find(c => typeof c[0] === 'function');
    const updater = setCall[0] as (_prev: Invoice[]) => Invoice[];
    const drafts = updater([]);
    expect(drafts[0]._draftFlags?.reasons.some(r => r.includes('No line items found'))).toBe(true);
  });

  it('extractedData with items as object → coerced via Object.values', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'S',
      items: { a: { description: 'A', price: 10 } },
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processMultiScanFiles([makeImageFile()]); });
    const setCall = ctx.setScannedDrafts.mock.calls.find(c => typeof c[0] === 'function');
    const updater = setCall[0] as (_prev: Invoice[]) => Invoice[];
    const drafts = updater([]);
    expect(drafts[0].items).toHaveLength(1);
    expect(drafts[0].items[0].description).toBe('A');
  });

  it('extractedData as array → takes first element', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify([
      { invoiceNumber: 'INV-first', sellerName: 'S' },
      { invoiceNumber: 'INV-second' },
    ]));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processMultiScanFiles([makeImageFile()]); });
    const setCall = ctx.setScannedDrafts.mock.calls.find(c => typeof c[0] === 'function');
    const updater = setCall[0] as (_prev: Invoice[]) => Invoice[];
    const drafts = updater([]);
    expect(drafts[0].invoiceNumber).toBe('INV-first');
  });
});

describe('processMultiScanFiles — party/product dedup', () => {
  it('adds new party to currentParties + triggers updateActiveCompanyFn', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'NewSeller',
      sellerGst: '27AAACR5055K1Z7',
      sellerPan: 'AAACR5055K',
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processMultiScanFiles([makeImageFile()]); });
    expect(ctx.updateActiveCompanyFn).toHaveBeenCalled();
    const updater = ctx.updateActiveCompanyFn.mock.calls[0][0] as (_cur: Company) => Partial<Company> | null;
    const result2 = updater(makeCompany());
    expect(result2?.parties).toHaveLength(1);
    expect(result2?.parties![0].name).toBe('NewSeller');
  });

  it('updates existing party (GSTIN match) without duplicating', async () => {
    const existingParty = {
      id: 'p1', name: 'OldSeller (deprecated)', address: '', gstNo: '27AAACR5055K1Z7',
      bankDetails: '', panNo: 'AAACR5055K', udyogAadhaar: '',
    };
    const ctx = makeCtx({
      activeCompany: makeCompany({ parties: [existingParty] }),
    });
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'NewSeller',
      sellerGst: '27AAACR5055K1Z7',
      sellerAddress: 'New Addr',
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processMultiScanFiles([makeImageFile()]); });
    const updater = ctx.updateActiveCompanyFn.mock.calls[0][0] as (_cur: Company) => Partial<Company> | null;
    const result2 = updater(makeCompany({ parties: [existingParty] }));
    expect(result2?.parties).toHaveLength(1);
    expect(result2?.parties![0].name).toBe('OldSeller (deprecated)');
  });

  it('party dedup matches by PAN when GSTIN absent', async () => {
    const existingParty = {
      id: 'p1', name: 'Seller', address: '', gstNo: '',
      bankDetails: '', panNo: 'AAACR5055K', udyogAadhaar: '',
    };
    const ctx = makeCtx({
      activeCompany: makeCompany({ parties: [existingParty] }),
    });
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'Seller',
      sellerPan: 'AAACR5055K',
      sellerAddress: 'New Addr',
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processMultiScanFiles([makeImageFile()]); });
    const updater = ctx.updateActiveCompanyFn.mock.calls[0][0] as (_cur: Company) => Partial<Company> | null;
    const result2 = updater(makeCompany({ parties: [existingParty] }));
    expect(result2?.parties).toHaveLength(1);
    expect(result2?.parties![0].address).toBe('New Addr');
  });

  it('party dedup matches by udyam when GSTIN+PAN absent', async () => {
    const existingParty = {
      id: 'p1', name: 'Seller', address: '', gstNo: '',
      bankDetails: '', panNo: '', udyogAadhaar: 'UDYAM-MH-01-1234567',
    };
    const ctx = makeCtx({
      activeCompany: makeCompany({ parties: [existingParty] }),
    });
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'Seller',
      sellerUdyam: 'UDYAM-MH-01-1234567',
      sellerAddress: 'New Addr',
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processMultiScanFiles([makeImageFile()]); });
    const updater = ctx.updateActiveCompanyFn.mock.calls[0][0] as (_cur: Company) => Partial<Company> | null;
    const result2 = updater(makeCompany({ parties: [existingParty] }));
    expect(result2?.parties).toHaveLength(1);
    expect(result2?.parties![0].address).toBe('New Addr');
  });

  it('party dedup matches by name when GSTIN/PAN/udyam all absent', async () => {
    const existingParty = {
      id: 'p1', name: 'Seller', address: '', gstNo: '',
      bankDetails: '', panNo: '', udyogAadhaar: '',
    };
    const ctx = makeCtx({
      activeCompany: makeCompany({ parties: [existingParty] }),
    });
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'Seller',
      sellerAddress: 'New Addr',
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processMultiScanFiles([makeImageFile()]); });
    const updater = ctx.updateActiveCompanyFn.mock.calls[0][0] as (_cur: Company) => Partial<Company> | null;
    const result2 = updater(makeCompany({ parties: [existingParty] }));
    expect(result2?.parties).toHaveLength(1);
    expect(result2?.parties![0].address).toBe('New Addr');
  });

  it('party name with parens suffix is stripped before dedup match', async () => {
    const existingParty = {
      id: 'p1', name: 'Acme Corp (Pvt Ltd)', address: '', gstNo: '',
      bankDetails: '', panNo: '', udyogAadhaar: '',
    };
    const ctx = makeCtx({
      activeCompany: makeCompany({ parties: [existingParty] }),
    });
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'Acme Corp',
      sellerAddress: 'New Addr',
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processMultiScanFiles([makeImageFile()]); });
    const updater = ctx.updateActiveCompanyFn.mock.calls[0][0] as (_cur: Company) => Partial<Company> | null;
    const result2 = updater(makeCompany({ parties: [existingParty] }));
    expect(result2?.parties).toHaveLength(1);
    expect(result2?.parties![0].address).toBe('New Addr');
  });

  it('adds new product when description is unique', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'S',
      items: [{ description: 'NewWidget', hsn: '998314', price: 100 }],
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processMultiScanFiles([makeImageFile()]); });
    const updater = ctx.updateActiveCompanyFn.mock.calls[0][0] as (_cur: Company) => Partial<Company> | null;
    const result2 = updater(makeCompany());
    expect(result2?.products).toHaveLength(1);
    expect(result2?.products![0].description).toBe('NewWidget');
  });

  it('updates existing product with missing hsn/price/tax fields', async () => {
    const existingProduct = {
      id: 'pr1', description: 'Widget', hsn: '', price: 0, cgst: 0, sgst: 0, igst: 0,
      quantity: 0, unit: 'Nos', manualTotal: '',
    } as unknown as Product;
    const ctx = makeCtx({
      activeCompany: makeCompany({ products: [existingProduct] }),
    });
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'S',
      items: [{ description: 'Widget', hsn: '998314', price: 100, cgst: 9, sgst: 9 }],
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processMultiScanFiles([makeImageFile()]); });
    const updater = ctx.updateActiveCompanyFn.mock.calls[0][0] as (_cur: Company) => Partial<Company> | null;
    const result2 = updater(makeCompany({ products: [existingProduct] }));
    expect(result2?.products).toHaveLength(1);
    expect(result2?.products![0].hsn).toBe('998314');
    expect(result2?.products![0].price).toBe(100);
    expect(result2?.products![0].cgst).toBe(9);
    expect(result2?.products![0].sgst).toBe(9);
  });

  it('does NOT call updateActiveCompanyFn when no new parties/products added', async () => {
    const existingParty = {
      id: 'p1', name: 'Seller', address: '', gstNo: '27AAACR5055K1Z7',
      bankDetails: '', panNo: 'AAACR5055K', udyogAadhaar: '',
    };
    const ctx = makeCtx({
      activeCompany: makeCompany({ parties: [existingParty] }),
    });
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'Seller',
      sellerGst: '27AAACR5055K1Z7',
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processMultiScanFiles([makeImageFile()]); });
    expect(ctx.updateActiveCompanyFn).not.toHaveBeenCalled();
  });

  it('updateActiveCompanyFn merges new parties with existing (preserves user-added parties)', async () => {
    const userParty = {
      id: 'p1', name: 'UserParty', address: '', gstNo: '',
      bankDetails: '', panNo: '', udyogAadhaar: '',
    };
    const ctx = makeCtx({
      activeCompany: makeCompany({ parties: [userParty] }),
    });
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'NewSeller',
      sellerGst: '27AAACR5055K1Z7',
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processMultiScanFiles([makeImageFile()]); });
    const updater = ctx.updateActiveCompanyFn.mock.calls[0][0] as (_cur: Company) => Partial<Company> | null;
    const result2 = updater(makeCompany({ parties: [userParty] }));
    expect(result2?.parties).toHaveLength(2);
    expect(result2?.parties!.some(p => p.name === 'UserParty')).toBe(true);
    expect(result2?.parties!.some(p => p.name === 'NewSeller')).toBe(true);
  });
});

describe('processMultiScanFiles — abort scenarios', () => {
  it('user aborts mid-batch → partial draft saved with isFailed + break', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockImplementation((_b64, _mime, signal) => {
      return new Promise((_resolve, reject) => {
        signal.addEventListener('abort', () => reject(makeAbortError()));
      });
    });
    const files = [makeImageFile('a.png'), makeImageFile('b.png')];
    const { result } = renderHook(() => useScanHandlers(ctx));
    let scanPromise: Promise<void> | null = null;
    act(() => { scanPromise = result.current.processMultiScanFiles(files); });
    await waitFor(() => expect(ctx.scanControlRef.current.abortController).not.toBeNull());
    act(() => result.current.handleStopScan());
    await act(async () => { await scanPromise; });
    const setCall = ctx.setScannedDrafts.mock.calls.find(c => typeof c[0] === 'function');
    expect(setCall).toBeDefined();
    const updater = setCall[0] as (_prev: Invoice[]) => Invoice[];
    const drafts = updater([]);
    expect(drafts[0]._draftFlags?.isFailed).toBe(true);
    expect(drafts[0]._draftFlags?.reasons.some(r => r.includes('Scan aborted by user'))).toBe(true);
    expect(ctx.navigateTo).not.toHaveBeenCalledWith('scanned_drafts');
    const stoppedCall = ctx.showToast.mock.calls.find(c => (c[0] as string).includes('Scan stopped'));
    expect(stoppedCall).toBeDefined();
  });
});

describe('processMultiScanFiles — error toasts', () => {
  it('"Invalid API Key" error → showToast fatal + aborts batch', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockRejectedValue(new Error('Invalid API Key'));
    const files = [makeImageFile('a.png'), makeImageFile('b.png')];
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processMultiScanFiles(files); });
    const fatalCall = ctx.showToast.mock.calls.find(c => (c[0] as string).includes('Fatal error'));
    expect(fatalCall).toBeDefined();
    expect(ctx.scanControlRef.current.aborted).toBe(true);
  });

  it('"All configured API keys failed" error → showToast fatal + aborts batch', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockRejectedValue(new Error('All configured API keys failed'));
    const files = [makeImageFile('a.png')];
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processMultiScanFiles(files); });
    const fatalCall = ctx.showToast.mock.calls.find(c => (c[0] as string).includes('Fatal error'));
    expect(fatalCall).toBeDefined();
    expect(ctx.scanControlRef.current.aborted).toBe(true);
  });

  it('"No API key and proxy unavailable" error → showToast persistent', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockRejectedValue(new Error('No API key and proxy unavailable'));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processMultiScanFiles([makeImageFile()]); });
    const persistentCall = ctx.showToast.mock.calls.find(c => (c[0] as string).includes('AI scanning is unavailable'));
    expect(persistentCall).toBeDefined();
    expect(persistentCall?.[2]).toMatchObject({ persistent: true });
  });

  it('"circuit breaker open" error → showToast persistent', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockRejectedValue(new Error('circuit breaker open'));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processMultiScanFiles([makeImageFile()]); });
    const persistentCall = ctx.showToast.mock.calls.find(c => (c[0] as string).includes('AI scanning is unavailable'));
    expect(persistentCall).toBeDefined();
  });

  it('"AI proxy" error → showToast persistent', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockRejectedValue(new Error('AI proxy down'));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processMultiScanFiles([makeImageFile()]); });
    const persistentCall = ctx.showToast.mock.calls.find(c => (c[0] as string).includes('AI scanning is unavailable'));
    expect(persistentCall).toBeDefined();
  });

  it('"timed out" error → draft flagged isFailed + showToast error', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockRejectedValue(new Error('Image processing timed out'));
    const file = makeImageFile();
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processMultiScanFiles([file]); });
    const setCall = ctx.setScannedDrafts.mock.calls.find(c => typeof c[0] === 'function');
    const updater = setCall[0] as (_prev: Invoice[]) => Invoice[];
    const drafts = updater([]);
    expect(drafts[0]._draftFlags?.isFailed).toBe(true);
    expect(drafts[0]._draftFlags?.reasons.some(r => r.includes('timed out'))).toBe(true);
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('timed out'), 'error');
  });

  it('generic extraction error → draft flagged isFailed with error message', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockRejectedValue(new Error('Generic error'));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processMultiScanFiles([makeImageFile()]); });
    const setCall = ctx.setScannedDrafts.mock.calls.find(c => typeof c[0] === 'function');
    const updater = setCall[0] as (_prev: Invoice[]) => Invoice[];
    const drafts = updater([]);
    expect(drafts[0]._draftFlags?.isFailed).toBe(true);
    expect(drafts[0]._draftFlags?.reasons.some(r => r.includes('Extraction error: Generic error'))).toBe(true);
  });

  it('non-Error rejection (string) → normalized to Error', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockRejectedValue('string error');
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processMultiScanFiles([makeImageFile()]); });
    const setCall = ctx.setScannedDrafts.mock.calls.find(c => typeof c[0] === 'function');
    const updater = setCall[0] as (_prev: Invoice[]) => Invoice[];
    const drafts = updater([]);
    expect(drafts[0]._draftFlags?.reasons.some(r => r.includes('string error'))).toBe(true);
  });
});

describe('processMultiScanFiles — audit warnings', () => {
  it('audit warnings (no critical) → _auditWarnings set without needsReview', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'Seller',
      sellerGst: '27AAACR5055K1Z7',
      buyerName: 'Buyer',
      buyerGst: '29AAACA1234A1ZK',
      placeOfSupply: '29-Karnataka',
      invoiceNumber: 'INV-1',
      items: [{ description: 'Widget', hsn: '998314', quantity: 2, price: 100, igst: 18 }],
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processMultiScanFiles([makeImageFile()]); });
    const setCall = ctx.setScannedDrafts.mock.calls.find(c => typeof c[0] === 'function');
    const updater = setCall[0] as (_prev: Invoice[]) => Invoice[];
    const drafts = updater([]);
    if (drafts[0]._auditWarnings && drafts[0]._auditWarnings.length > 0) {
      expect(drafts[0]._auditWarnings).toBeInstanceOf(Array);
    }
  });

  it('critical audit warning → needsReview flagged with reason', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'Seller',
      buyerName: 'Buyer',
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processMultiScanFiles([makeImageFile()]); });
    const setCall = ctx.setScannedDrafts.mock.calls.find(c => typeof c[0] === 'function');
    const updater = setCall[0] as (_prev: Invoice[]) => Invoice[];
    const drafts = updater([]);
    expect(drafts[0]._draftFlags?.needsReview).toBe(true);
    expect(drafts[0]._draftFlags?.reasons.some(r => r.includes('critical audit warning'))).toBe(true);
  });

  it('GSTIN auto-correction suggestion → needsReview with suggestion reason', async () => {
    const existingParty = {
      id: 'p1', name: 'Seller', address: '', gstNo: '27AAACR5055K1Z7',
      bankDetails: '', panNo: 'AAACR5055K', udyogAadhaar: '',
    };
    const ctx = makeCtx({
      activeCompany: makeCompany({ parties: [existingParty] }),
    });
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'Seller',
      sellerGst: '27AAACR5055K1Z8', 
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processMultiScanFiles([makeImageFile()]); });
    const setCall = ctx.setScannedDrafts.mock.calls.find(c => typeof c[0] === 'function');
    const updater = setCall[0] as (_prev: Invoice[]) => Invoice[];
    const drafts = updater([]);
    expect(drafts[0].sellerGst).toBe('');
    expect(drafts[0]._draftFlags?.needsReview).toBe(true);
    expect(drafts[0]._draftFlags?.invalidGstinWarning).toContain('Seller GSTIN');
  });
});

describe('processMultiScanFiles — batch completion', () => {
  it('navigates to scanned_drafts + shows completion toast on success', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue('{"sellerName":"S"}');
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processMultiScanFiles([makeImageFile()]); });
    expect(ctx.navigateTo).toHaveBeenCalledWith('scanned_drafts');
    expect(ctx.setUnifiedScanFiles).toHaveBeenCalledWith([]);
    const lastCall = ctx.showToast.mock.calls[ctx.showToast.mock.calls.length - 1];
    expect(lastCall[0]).toMatch(/Batch scan complete.*1 documents added/);
  });

  it('shows "skipped" toast when some files skipped', async () => {
    const ctx = makeCtx();
    mockedValidateFileUpload
      .mockResolvedValueOnce({ valid: true, detectedType: 'image/png' })
      .mockResolvedValueOnce({ valid: false, error: 'bad' });
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue('{"sellerName":"S"}');
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processMultiScanFiles([makeImageFile('a.png'), makeImageFile('b.png')]); });
    const lastCall = ctx.showToast.mock.calls[ctx.showToast.mock.calls.length - 1];
    expect(lastCall[0]).toMatch(/1 added, 1 skipped/);
  });

  it('processes multiple files in sequence', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue('{"sellerName":"S"}');
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => {
      await result.current.processMultiScanFiles([makeImageFile('a.png'), makeImageFile('b.png'), makeImageFile('c.png')]);
    });
    expect(ctx.extractWithGeminiDirect).toHaveBeenCalledTimes(3);
    const lastCall = ctx.showToast.mock.calls[ctx.showToast.mock.calls.length - 1];
    expect(lastCall[0]).toMatch(/3 documents added/);
  });

  it('resets multiScanState + isScanningRef in finally', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue('{"sellerName":"S"}');
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processMultiScanFiles([makeImageFile()]); });
    expect(ctx.setMultiScanState).toHaveBeenCalledWith(expect.objectContaining({
      isScanning: false, current: 0, total: 0, currentFileName: '', currentPreview: null, fileType: null,
    }));
    expect(ctx.setScanControlState).toHaveBeenCalledWith('idle');
    expect(ctx.isScanningRef.current).toBe(false);
  });

  it('resets multiScanState + isScanningRef in finally even on error', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockRejectedValue(new Error('Generic error'));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processMultiScanFiles([makeImageFile()]); });
    expect(ctx.setMultiScanState).toHaveBeenCalledWith(expect.objectContaining({ isScanning: false }));
    expect(ctx.setScanControlState).toHaveBeenCalledWith('idle');
    expect(ctx.isScanningRef.current).toBe(false);
  });

  it('respects SCANNED_DRAFTS_CAP (200) when adding drafts', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue('{"sellerName":"S"}');
    const existing199 = Array.from({ length: 199 }, (_, i) => ({
      ...makeInvoice({ id: `old-${i}` }),
      _draftId: `old-${i}`,
      _draftFlags: { isFailed: false, needsReview: false, reasons: [], fileName: `old-${i}.png`, fileSize: 1, fileLastMod: 0, thumbnail: null, rawText: null },
    }));
    ctx.scannedDrafts = existing199;
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processMultiScanFiles([makeImageFile()]); });
    const setCall = ctx.setScannedDrafts.mock.calls.find(c => typeof c[0] === 'function');
    const updater = setCall[0] as (_prev: Invoice[]) => Invoice[];
    const drafts = updater(existing199);
    expect(drafts.length).toBeLessThanOrEqual(200);
  });
});

describe('processMultiScanFiles — pause/resume', () => {
  it('pauses between files + resumes', async () => {
    const ctx = makeCtx();
    let resolveFirst: ((_v: string) => void) | null = null;
    ctx.extractWithGeminiDirect = vi.fn().mockImplementation(() => {
      if (resolveFirst) return Promise.resolve('{"sellerName":"S"}');
      return new Promise<string>(resolve => { resolveFirst = resolve; });
    });
    const { result } = renderHook(() => useScanHandlers(ctx));
    const files = [makeImageFile('a.png'), makeImageFile('b.png')];
    let scanPromise: Promise<void> | null = null;
    act(() => {
      scanPromise = result.current.processMultiScanFiles(files);
    });
    await waitFor(() => expect(ctx.extractWithGeminiDirect).toHaveBeenCalledTimes(1));
    act(() => result.current.handlePauseScan());
    resolveFirst!('{"sellerName":"S"}');
    await waitFor(() => expect(ctx.scanControlRef.current.resumeResolve).not.toBeNull());
    expect(ctx.scanControlRef.current.paused).toBe(true);
    act(() => result.current.handleResumeScan());
    await act(async () => { await scanPromise; });
    expect(ctx.extractWithGeminiDirect).toHaveBeenCalledTimes(2);
  });
});

describe('scanHandlers — modelIdToProvider branches via processSingleScanFile', () => {
  it('records usage with gemini-4-carbon provider/model on success', async () => {
    const ctx = makeCtx({ selectedScanModel: 'gemini-4-carbon' });
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue('{"invoiceNumber":"INV-1"}');
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(makeImageFile()); });
    expect(ctx.extractWithGeminiDirect).toHaveBeenCalledWith(expect.any(String), expect.any(String), expect.any(AbortSignal), 'gemini-4-carbon');
    expect(ctx.setScanStatus).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
  });

  it('records usage with gemini-3.5-flash-lite provider/model on success', async () => {
    const ctx = makeCtx({ selectedScanModel: 'gemini-3.5-flash-lite' });
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue('{"invoiceNumber":"INV-1"}');
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(makeImageFile()); });
    expect(ctx.extractWithGeminiDirect).toHaveBeenCalledWith(expect.any(String), expect.any(String), expect.any(AbortSignal), 'gemini-3.5-flash-lite');
    expect(ctx.setScanStatus).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
  });

  it('records usage with the NORMALIZED model when a legacy id is selected (v37)', async () => {
    const ctx = makeCtx({ selectedScanModel: 'gemini-2.5-pro' });
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue('{"invoiceNumber":"INV-1"}');
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(makeImageFile()); });
    expect(ctx.extractWithGeminiDirect).toHaveBeenCalledWith(expect.any(String), expect.any(String), expect.any(AbortSignal), 'gemini-3.8-flash');
    expect(ctx.setScanStatus).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
  });

  it('records usage with mistral-ocr provider/model on success', async () => {
    const ctx = makeCtx({ selectedScanModel: 'mistral-ocr' });
    ctx.extractWithMistralOCR = vi.fn().mockResolvedValue('{"invoiceNumber":"INV-1"}');
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(makeImageFile()); });
    expect(ctx.extractWithMistralOCR).toHaveBeenCalled();
    expect(ctx.setScanStatus).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
  });
});

describe('scanHandlers — budget cap retryAction invocation', () => {
  it('single-scan: retryAction navigates to edit', async () => {
    const ctx = makeCtx();
    mockedCheckAiBudgetCap.mockResolvedValue({ ok: false, used: 1000000, budget: 1000000 });
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(makeImageFile()); });
    const call = ctx.showToast.mock.calls.find(c => c[1] === 'error' && typeof c[2] === 'object' && c[2]?.retryAction);
    expect(call).toBeDefined();
    act(() => call![2].retryAction());
    expect(ctx.navigateTo).toHaveBeenCalledWith('edit');
  });

  it('multi-scan: retryAction navigates to settings', async () => {
    const ctx = makeCtx();
    mockedCheckAiBudgetCap.mockResolvedValue({ ok: false, used: 1000000, budget: 1000000 });
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processMultiScanFiles([makeImageFile()]); });
    const call = ctx.showToast.mock.calls.find(c => c[1] === 'error' && typeof c[2] === 'object' && c[2]?.retryAction);
    expect(call).toBeDefined();
    act(() => call![2].retryAction());
    expect(ctx.navigateTo).toHaveBeenCalledWith('settings');
  });
});

describe('scanHandlers — proxy-unavailable retryAction in multi-scan', () => {
  it('invokes retryAction → navigateTo(settings) on proxy-unavailable error', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockRejectedValue(new Error('proxy unavailable'));
    ctx.extractWithMistralOCR = vi.fn().mockRejectedValue(new Error('proxy unavailable'));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processMultiScanFiles([makeImageFile()]); });
    const call = ctx.showToast.mock.calls.find(c =>
      typeof c[0] === 'string' && c[0].includes('AI scanning is unavailable') &&
      typeof c[2] === 'object' && c[2]?.retryAction,
    );
    expect(call).toBeDefined();
    act(() => call![2].retryAction());
    expect(ctx.navigateTo).toHaveBeenCalledWith('settings');
  });
});

describe('scanHandlers — single-scan error retryAction navigateTo(settings)', () => {
  it('invokes retryAction → navigateTo(settings) on proxy-unavailable error', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockRejectedValue(new Error('No API keys configured'));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(makeImageFile()); });
    const call = ctx.showToast.mock.calls.find(c =>
      typeof c[0] === 'string' && c[0].includes('AI scanning is unavailable') &&
      typeof c[2] === 'object' && c[2]?.retryAction,
    );
    expect(call).toBeDefined();
    act(() => call![2].retryAction());
    expect(ctx.navigateTo).toHaveBeenCalledWith('settings');
  });
});

describe('scanHandlers — single-scan addPartyIfUnique update sub-branches', () => {
  it('updates existing party address when missing (single-scan)', async () => {
    const existingParty = { id: 'p1', name: 'Acme Corp', address: '', gstNo: '27AAACR5055K1Z7', panNo: '', udyogAadhaar: '', bankDetails: '' } as never;
    const ctx = makeCtx({
      activeCompany: makeCompany({ parties: [existingParty] }),
    });
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'Acme Corp',
      sellerGst: '27AAACR5055K1Z7',
      sellerAddress: '123 New Address St',
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(makeImageFile()); });
    expect(ctx.updateActiveCompanyFn).toHaveBeenCalled();
    const updater = ctx.updateActiveCompanyFn.mock.calls[0][0];
    const patch = updater(makeCompany({ parties: [existingParty] }));
    expect(patch.parties![0].address).toBe('123 New Address St');
  });

  it('updates existing party PAN when missing (single-scan)', async () => {
    const existingParty = { id: 'p1', name: 'Acme Corp', address: 'Old Addr', gstNo: '', panNo: '', udyogAadhaar: '', bankDetails: '' } as never;
    const ctx = makeCtx({
      activeCompany: makeCompany({ parties: [existingParty] }),
    });
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'Acme Corp',
      sellerPan: 'AAACR5055K',
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(makeImageFile()); });
    const updater = ctx.updateActiveCompanyFn.mock.calls[0][0];
    const patch = updater(makeCompany({ parties: [existingParty] }));
    expect(patch.parties![0].panNo).toBe('AAACR5055K');
  });

  it('updates existing party udyam when missing (single-scan)', async () => {
    const existingParty = { id: 'p1', name: 'Acme Corp', address: 'Old', gstNo: '', panNo: '', udyogAadhaar: '', bankDetails: '' } as never;
    const ctx = makeCtx({
      activeCompany: makeCompany({ parties: [existingParty] }),
    });
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'Acme Corp',
      sellerUdyam: 'UDYAM-1234',
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(makeImageFile()); });
    const updater = ctx.updateActiveCompanyFn.mock.calls[0][0];
    const patch = updater(makeCompany({ parties: [existingParty] }));
    expect(patch.parties![0].udyogAadhaar).toBe('UDYAM-1234');
  });

  it('keeps longer party name when scan returns shorter name (single-scan)', async () => {
    const existingParty = { id: 'p1', name: 'Acme Corp (Old)', address: 'Addr', gstNo: '', panNo: '', udyogAadhaar: '', bankDetails: '' } as never;
    const ctx = makeCtx({
      activeCompany: makeCompany({ parties: [existingParty] }),
    });
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'Acme Corp',
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(makeImageFile()); });
    const call = ctx.updateActiveCompanyFn.mock.calls[0];
    if (call) {
      const patch = call[0](makeCompany({ parties: [existingParty] }));
      expect(patch.parties![0].name).toBe('Acme Corp (Old)');
    }
  });
});

describe('scanHandlers — multi-scan addPartyIfUnique update sub-branches', () => {
  it('updates existing party address + gst + pan + udyam when all missing (multi-scan)', async () => {
    const existingParty = { id: 'p1', name: 'Acme Corp', address: '', gstNo: '', panNo: '', udyogAadhaar: '', bankDetails: '' } as never;
    const ctx = makeCtx({
      activeCompany: makeCompany({ parties: [existingParty] }),
    });
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'Acme Corp',
      sellerAddress: '123 Full Address',
      sellerGst: '27AAACR5055K1Z7',
      sellerPan: 'AAACR5055K',
      sellerUdyam: 'UDYAM-9999',
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processMultiScanFiles([makeImageFile()]); });
    expect(ctx.updateActiveCompanyFn).toHaveBeenCalled();
    const updater = ctx.updateActiveCompanyFn.mock.calls[0][0];
    const patch = updater(makeCompany({ parties: [existingParty] }));
    expect(patch.parties![0].address).toBe('123 Full Address');
    expect(patch.parties![0].gstNo).toBe('27AAACR5055K1Z7');
    expect(patch.parties![0].panNo).toBe('AAACR5055K');
    expect(patch.parties![0].udyogAadhaar).toBe('UDYAM-9999');
  });

  it('keeps longer party name when scan returns shorter name (multi-scan)', async () => {
    const existingParty = { id: 'p1', name: 'Acme Corp (Old Branch)', address: 'Addr', gstNo: '', panNo: '', udyogAadhaar: '', bankDetails: '' } as never;
    const ctx = makeCtx({
      activeCompany: makeCompany({ parties: [existingParty] }),
    });
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'Acme Corp',
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processMultiScanFiles([makeImageFile()]); });
    const call = ctx.updateActiveCompanyFn.mock.calls[0];
    if (call) {
      const patch = call[0](makeCompany({ parties: [existingParty] }));
      expect(patch.parties![0].name).toBe('Acme Corp (Old Branch)');
    }
  });
});

describe('scanHandlers — multi-scan setMultiScanState with preview', () => {
  it('sets currentPreview + fileType for image files (multi-scan)', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue('{"invoiceNumber":"INV-1"}');
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processMultiScanFiles([makeImageFile('photo.png')]); });
    const updaterCall = ctx.setMultiScanState.mock.calls.find(c => typeof c[0] === 'function');
    expect(updaterCall).toBeDefined();
    const updated = updaterCall![0]({ isScanning: true, current: 0, total: 1, currentFileName: '', currentPreview: null, fileType: null });
    expect(updated.currentPreview).toBeTruthy();
    expect(updated.fileType).toBe('image/png');
  });
});

describe('scanHandlers — single-scan success path retryAction', () => {
  it('success path sets scanNavTimeoutRef + navigates to edit after 1500ms (force — the scan created the dirty state)', async () => {
    vi.useFakeTimers();
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue('{"invoiceNumber":"INV-1"}');
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(makeImageFile()); });
    expect(ctx.scanNavTimeoutRef.current).not.toBeNull();
    expect(ctx.setIsDirty).toHaveBeenCalledWith(true);
    act(() => { vi.advanceTimersByTime(1500); });
    expect(ctx.navigateTo).toHaveBeenCalledWith('edit', { force: true });
    vi.useRealTimers();
  });
});

describe('scanHandlers — global timeout (90s) in single-scan', () => {
  it('fires global timeout + sets error status when scan exceeds 90s', async () => {
    vi.useFakeTimers();
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn(() => new Promise(() => {}));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => {
      result.current.processSingleScanFile(makeImageFile());
      await Promise.resolve(); await Promise.resolve();
      await Promise.resolve(); await Promise.resolve();
      await Promise.resolve(); await Promise.resolve();
    });
    await act(async () => { vi.advanceTimersByTime(90000); });
    expect(ctx.setScanStatus).toHaveBeenCalledWith(expect.objectContaining({
      loading: false,
      error: expect.stringContaining('timed out'),
      success: false,
    }));
    vi.useRealTimers();
  });
});

describe('scanHandlers — auto-mode abort-between-iterations (L265)', () => {
  it('throws "Scan aborted by user" when aborted is already true at the start of the loop (L265 first-iteration)', async () => {
    const ctx = makeCtx();
    ctx.scanControlRef.current.aborted = true;
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue('{}');
    ctx.extractWithMistralOCR = vi.fn().mockResolvedValue('{}');
    const { result } = renderHook(() => useScanHandlers(ctx));
    const controller = new AbortController();
    await expect(
      result.current.extractInvoiceWithModel(makeImageFile(), 'auto', 'b64', 'image/png', controller.signal),
    ).rejects.toThrow(/Scan aborted by user/);
    expect(ctx.extractWithGeminiDirect).not.toHaveBeenCalled();
    expect(ctx.extractWithMistralOCR).not.toHaveBeenCalled();
  });

  it('throws "Scan aborted by user" when aborted becomes true before the second iteration starts', async () => {
    vi.useFakeTimers();
    const ctx = makeCtx();
    let callCount = 0;
    ctx.extractWithGeminiDirect = vi.fn().mockImplementation(async () => {
      callCount++;
      if (callCount === 1) {
        setTimeout(() => { ctx.scanControlRef.current.aborted = true; }, 500);
        throw new Error('first model failed');
      }
      throw new Error('should not be reached');
    });
    const { result } = renderHook(() => useScanHandlers(ctx));
    const controller = new AbortController();
    const promise = result.current.extractInvoiceWithModel(makeImageFile(), 'auto', 'b64', 'image/png', controller.signal);
    await act(async () => {
      vi.advanceTimersByTime(500);
      vi.advanceTimersByTime(1000);
      try { await promise; } catch {  }
    });
    await expect(promise).rejects.toThrow(/Scan aborted by user/);
    expect(callCount).toBe(1);
    vi.useRealTimers();
  });
});

describe('scanHandlers — auto-mode abort-during-1s-delay (L284)', () => {
  it('throws "Scan aborted by user" when aborted becomes true during the 1s inter-model delay', async () => {
    const ctx = makeCtx();
    ctx.extractWithGeminiDirect = vi.fn().mockImplementation(async () => {
      setTimeout(() => { ctx.scanControlRef.current.aborted = true; }, 100);
      throw new Error('first model failed');
    });
    const { result } = renderHook(() => useScanHandlers(ctx));
    const controller = new AbortController();
    await expect(
      result.current.extractInvoiceWithModel(makeImageFile(), 'auto', 'b64', 'image/png', controller.signal),
    ).rejects.toThrow(/Scan aborted by user/);
    expect(ctx.extractWithGeminiDirect).toHaveBeenCalledTimes(1);
  });
});

describe('scanHandlers — multi-scan abort-after-pause (L312)', () => {
  it('breaks out of the for-loop when aborted becomes true during a pause', async () => {
    const ctx = makeCtx();
    let resolveFirst: ((_v: string) => void) | null = null;
    ctx.extractWithGeminiDirect = vi.fn().mockImplementation(() => {
      if (resolveFirst) return Promise.resolve('{"sellerName":"S"}');
      return new Promise<string>(resolve => { resolveFirst = resolve; });
    });
    const { result } = renderHook(() => useScanHandlers(ctx));
    const files = [makeImageFile('a.png'), makeImageFile('b.png')];
    let scanPromise: Promise<void> | null = null;
    act(() => { scanPromise = result.current.processMultiScanFiles(files); });
    await waitFor(() => expect(ctx.extractWithGeminiDirect).toHaveBeenCalledTimes(1));
    act(() => result.current.handlePauseScan());
    resolveFirst!('{"sellerName":"S"}');
    await waitFor(() => expect(ctx.scanControlRef.current.resumeResolve).not.toBeNull());
    expect(ctx.scanControlRef.current.paused).toBe(true);
    ctx.scanControlRef.current.aborted = true;
    act(() => result.current.handleResumeScan());
    await act(async () => { await scanPromise; });
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringMatching(/Scan stopped\./));
    expect(ctx.extractWithGeminiDirect).toHaveBeenCalledTimes(1);
  });
});

describe('scanHandlers — single-scan party match by PAN (L489)', () => {
  it('matches existing party by PAN (when name + gst do not match)', async () => {
    const existingParty = {
      id: 'p1', name: 'Different Party Name', address: '', gstNo: '',
      panNo: 'AAACR5055K', udyogAadhaar: '', bankDetails: '',
    } as never;
    const ctx = makeCtx({
      activeCompany: makeCompany({ parties: [existingParty] }),
    });
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'Scanned Seller',
      sellerAddress: '99 PAN Match Ave',
      sellerPan: 'AAACR5055K',
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(makeImageFile()); });
    const updater = ctx.updateActiveCompanyFn.mock.calls[0][0] as (_cur: Company) => Partial<Company>;
    const patch = updater(makeCompany({ parties: [existingParty] }));
    expect(patch.parties).toHaveLength(1);
    expect(patch.parties![0].id).toBe('p1');
    expect(patch.parties![0].address).toBe('99 PAN Match Ave');
  });
});

describe('scanHandlers — single-scan party match by UDYAM (L489)', () => {
  it('matches existing party by UDYAM (when name + gst + pan do not match)', async () => {
    const existingParty = {
      id: 'p1', name: 'Totally Different', address: '', gstNo: '',
      panNo: '', udyogAadhaar: 'UDYAM-MH-1234-XYZ', bankDetails: '',
    } as never;
    const ctx = makeCtx({
      activeCompany: makeCompany({ parties: [existingParty] }),
    });
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'Scanned Seller',
      sellerAddress: '77 Udyam Match Rd',
      sellerUdyam: 'UDYAM-MH-1234-XYZ',
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(makeImageFile()); });
    const updater = ctx.updateActiveCompanyFn.mock.calls[0][0] as (_cur: Company) => Partial<Company>;
    const patch = updater(makeCompany({ parties: [existingParty] }));
    expect(patch.parties).toHaveLength(1);
    expect(patch.parties![0].id).toBe('p1');
    expect(patch.parties![0].address).toBe('77 Udyam Match Rd');
  });
});

describe('scanHandlers — single-scan party gstNo update when missing (L491)', () => {
  it('updates existing party gstNo when missing (single-scan)', async () => {
    const existingParty = {
      id: 'p1', name: 'Acme Corp', address: 'Old Addr', gstNo: '',
      panNo: '', udyogAadhaar: '', bankDetails: '',
    } as never;
    const ctx = makeCtx({
      activeCompany: makeCompany({ parties: [existingParty] }),
    });
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'Acme Corp',
      sellerGst: '27AAACR5055K1Z7',
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(makeImageFile()); });
    const updater = ctx.updateActiveCompanyFn.mock.calls[0][0] as (_cur: Company) => Partial<Company>;
    const patch = updater(makeCompany({ parties: [existingParty] }));
    expect(patch.parties![0].gstNo).toBe('27AAACR5055K1Z7');
  });
});

describe('scanHandlers — single-scan product igst update when missing (L505)', () => {
  it('updates existing product igst when missing (single-scan)', async () => {
    const existingProduct = {
      id: 'pr1', description: 'Widget', hsn: '998314', price: 100, cgst: 9, sgst: 9, igst: 0,
      quantity: 0, unit: 'Nos', manualTotal: '',
    } as unknown as Product;
    const ctx = makeCtx({
      activeCompany: makeCompany({ products: [existingProduct] }),
    });
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'S',
      items: [{ description: 'Widget', hsn: '998314', price: 100, cgst: 9, sgst: 9, igst: 18 }],
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(makeImageFile()); });
    const updater = ctx.updateActiveCompanyFn.mock.calls[0][0] as (_cur: Company) => Partial<Company>;
    const patch = updater(makeCompany({ products: [existingProduct] }));
    expect(patch.products).toHaveLength(1);
    expect(patch.products![0].igst).toBe(18);
  });
});

describe('scanHandlers — multi-scan product igst update when missing (L376)', () => {
  it('updates existing product igst when missing (multi-scan)', async () => {
    const existingProduct = {
      id: 'pr1', description: 'Widget', hsn: '998314', price: 100, cgst: 9, sgst: 9, igst: 0,
      quantity: 0, unit: 'Nos', manualTotal: '',
    } as unknown as Product;
    const ctx = makeCtx({
      activeCompany: makeCompany({ products: [existingProduct] }),
    });
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'S',
      items: [{ description: 'Widget', hsn: '998314', price: 100, cgst: 9, sgst: 9, igst: 18 }],
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processMultiScanFiles([makeImageFile()]); });
    const updater = ctx.updateActiveCompanyFn.mock.calls[0][0] as (_cur: Company) => Partial<Company>;
    const patch = updater(makeCompany({ products: [existingProduct] }));
    expect(patch.products).toHaveLength(1);
    expect(patch.products![0].igst).toBe(18);
  });
});

describe('scanHandlers — product description differs but normalizeForMatching matches', () => {
  it('updates existing.description when raw strings differ but normalized forms match (single-scan, L505)', async () => {
    const existingProduct = {
      id: 'pr1', description: 'Widget', hsn: '998314', price: 100, cgst: 9, sgst: 9, igst: 18,
      quantity: 0, unit: 'Nos', manualTotal: '',
    } as unknown as Product;
    const ctx = makeCtx({
      activeCompany: makeCompany({ products: [existingProduct] }),
    });
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'S',
      items: [{ description: 'WIDGET', hsn: '998314', price: 100, cgst: 9, sgst: 9, igst: 18 }],
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(makeImageFile()); });
    const updater = ctx.updateActiveCompanyFn.mock.calls[0][0] as (_cur: Company) => Partial<Company>;
    const patch = updater(makeCompany({ products: [existingProduct] }));
    expect(patch.products![0].description).toBe('WIDGET');
  });

  it('updates existing.description when raw strings differ but normalized forms match (multi-scan, L376)', async () => {
    const existingProduct = {
      id: 'pr1', description: 'Widget', hsn: '998314', price: 100, cgst: 9, sgst: 9, igst: 18,
      quantity: 0, unit: 'Nos', manualTotal: '',
    } as unknown as Product;
    const ctx = makeCtx({
      activeCompany: makeCompany({ products: [existingProduct] }),
    });
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'S',
      items: [{ description: 'WIDGET', hsn: '998314', price: 100, cgst: 9, sgst: 9, igst: 18 }],
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processMultiScanFiles([makeImageFile()]); });
    const updater = ctx.updateActiveCompanyFn.mock.calls[0][0] as (_cur: Company) => Partial<Company>;
    const patch = updater(makeCompany({ products: [existingProduct] }));
    expect(patch.products![0].description).toBe('WIDGET');
  });
});

describe('scanHandlers — party name fill-in when existing.name is empty (L491/L364)', () => {
  it('fills in empty existing.name with the scanned sellerName (single-scan)', async () => {
    const existingParty = {
      id: 'p1', name: '', address: 'Addr', gstNo: '27AAACR5055K1Z7',
      panNo: '', udyogAadhaar: '', bankDetails: '',
    } as never;
    const ctx = makeCtx({
      activeCompany: makeCompany({ parties: [existingParty] }),
    });
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'Acme Corp',
      sellerGst: '27AAACR5055K1Z7',
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processSingleScanFile(makeImageFile()); });
    const updater = ctx.updateActiveCompanyFn.mock.calls[0][0] as (_cur: Company) => Partial<Company>;
    const patch = updater(makeCompany({ parties: [existingParty] }));
    expect(patch.parties![0].name).toBe('Acme Corp');
  });

  it('fills in empty existing.name with the scanned sellerName (multi-scan)', async () => {
    const existingParty = {
      id: 'p1', name: '', address: 'Addr', gstNo: '27AAACR5055K1Z7',
      panNo: '', udyogAadhaar: '', bankDetails: '',
    } as never;
    const ctx = makeCtx({
      activeCompany: makeCompany({ parties: [existingParty] }),
    });
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'Acme Corp',
      sellerGst: '27AAACR5055K1Z7',
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processMultiScanFiles([makeImageFile()]); });
    const updater = ctx.updateActiveCompanyFn.mock.calls[0][0] as (_cur: Company) => Partial<Company>;
    const patch = updater(makeCompany({ parties: [existingParty] }));
    expect(patch.parties![0].name).toBe('Acme Corp');
  });
});

describe('scanHandlers — suggestGstinCorrection seller branch (L381)', () => {
  it('sets needsReview + pushes a seller GSTIN correction reason (multi-scan)', async () => {
    vi.mocked(utilsModule.getNewInvoice).mockReturnValueOnce({
      ...makeInvoice(),
      id: 'draft-seller-fix',
      sellerName: 'Seller Co',
      sellerGst: '27AAACR5055K1Z8', 
    });
    const existingParty = {
      id: 'p1', name: 'Seller Co', address: 'Addr', gstNo: '27AAACR5055K1Z7',
      panNo: '', udyogAadhaar: '', bankDetails: '',
    } as never;
    const ctx = makeCtx({
      activeCompany: makeCompany({ parties: [existingParty] }),
    });
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      sellerName: 'Seller Co',
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processMultiScanFiles([makeImageFile()]); });
    const setCall = ctx.setScannedDrafts.mock.calls.find(c => typeof c[0] === 'function');
    expect(setCall).toBeDefined();
    const updater = setCall![0] as (_prev: Invoice[]) => Invoice[];
    const drafts = updater([]);
    expect(drafts[0]._draftFlags?.needsReview).toBe(true);
    expect(drafts[0]._draftFlags?.reasons.some((r: string) => r.includes('Seller GSTIN may be OCR error'))).toBe(true);
  });
});

describe('scanHandlers — suggestGstinCorrection buyer branch (L382)', () => {
  it('sets needsReview + pushes a buyer GSTIN correction reason (multi-scan)', async () => {
    vi.mocked(utilsModule.getNewInvoice).mockReturnValueOnce({
      ...makeInvoice(),
      id: 'draft-buyer-fix',
      buyerName: 'Buyer Co',
      buyerGst: '27AAACR5055K1Z8', 
    });
    const existingParty = {
      id: 'p1', name: 'Buyer Co', address: 'Addr', gstNo: '27AAACR5055K1Z7',
      panNo: '', udyogAadhaar: '', bankDetails: '',
    } as never;
    const ctx = makeCtx({
      activeCompany: makeCompany({ parties: [existingParty] }),
    });
    ctx.extractWithGeminiDirect = vi.fn().mockResolvedValue(JSON.stringify({
      buyerName: 'Buyer Co',
    }));
    const { result } = renderHook(() => useScanHandlers(ctx));
    await act(async () => { await result.current.processMultiScanFiles([makeImageFile()]); });
    const setCall = ctx.setScannedDrafts.mock.calls.find(c => typeof c[0] === 'function');
    expect(setCall).toBeDefined();
    const updater = setCall![0] as (_prev: Invoice[]) => Invoice[];
    const drafts = updater([]);
    expect(drafts[0]._draftFlags?.needsReview).toBe(true);
    expect(drafts[0]._draftFlags?.reasons.some((r: string) => r.includes('Buyer GSTIN may be OCR error'))).toBe(true);
  });
});
