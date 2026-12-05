import { describe, it, expect } from 'vitest';
import { generateNextInvoiceNumber, checkDuplicateInvoice } from '@/utils/invoice-numbering';
import { getInvoiceTotals } from '@/utils/gst-engine';
import type { Invoice } from '@/types';

function makeInvoice(overrides: Partial<Invoice> = {}): Invoice {
  const base: Invoice = {
    id: 'inv-1', transactionType: 'sale', invoiceNumber: 'INV-001', currency: 'INR',
    date: '2025-01-15', dueDate: '', sellerName: 'Seller', sellerAddress: '',
    sellerGst: '27ABCDE1234F1Z5', sellerPan: '', sellerUdyam: '',
    buyerName: 'Buyer', buyerAddress: '', buyerGst: '27XYZAB5678C1Z9', buyerPan: '', buyerUdyam: '',
    poNumber: '', placeOfSupply: '27-Maharashtra', modeOfTransport: '', vehicleNo: '', ewayBillNo: '',
    reverseCharge: 'No', items: [], discount: 0, discountType: 'flat', insurance: 0, packingCharges: 0,
    tcsRate: 0, tcsType: 'percentage', tdsRate: 0, roundOffMode: 'nearest', lockTotal: false,
    lockedGrandTotal: '', amountPaid: 0, gstInclusive: false, supplyType: 'independent',
    isExport: false, isImport: false, notes: '', bankDetails: '', terms: '', logo: null, attachments: [],
    fields: { placeOfSupply: true, modeOfTransport: false, insurance: true, tcs: true, discount: true, pan: true, udyam: false, tds: true },
    columns: { hsn: true, cgst: true, sgst: true, igst: true, unit: true },
    templateId: null, sellerStateCode: '27', buyerStateCode: '27',
  } as unknown as Invoice;
  const merged = { ...base, ...overrides } as Invoice;
  return merged;
}

describe('generateNextInvoiceNumber', () => {
  it('returns INV-1001 for empty ledger', () => {
    expect(generateNextInvoiceNumber([])).toBe('INV-1001');
  });

  it('returns INV-1001 for null/undefined ledger', () => {
    expect(generateNextInvoiceNumber(null as unknown as Invoice[])).toBe('INV-1001');
    expect(generateNextInvoiceNumber(undefined as unknown as Invoice[])).toBe('INV-1001');
  });

  it('increments highest INV- number by 1', () => {
    const ledger = [
      makeInvoice({ id: 'i1', invoiceNumber: 'INV-1001' }),
      makeInvoice({ id: 'i2', invoiceNumber: 'INV-1005' }),
      makeInvoice({ id: 'i3', invoiceNumber: 'INV-1003' }),
    ];
    expect(generateNextInvoiceNumber(ledger)).toBe('INV-1006');
  });

  it('preferredPrefix filters other families (PO- should not pollute INV-)', () => {
    const ledger = [
      makeInvoice({ id: 'i1', invoiceNumber: 'INV-1001' }),
      makeInvoice({ id: 'p1', invoiceNumber: 'PO-2001' }),
      makeInvoice({ id: 'p2', invoiceNumber: 'PO-2005' }),
    ];
    expect(generateNextInvoiceNumber(ledger, { preferredPrefix: 'PO-' })).toBe('PO-2006');
    expect(generateNextInvoiceNumber(ledger, { preferredPrefix: 'INV-' })).toBe('INV-1002');
  });

  it('AUDIT FIX (F4): letter-continuation prefixes no longer pollute the series (INV- excludes INVW-/INVOICE-)', () => {
    const ledger = [
      makeInvoice({ id: 'w1', invoiceNumber: 'INVW-9001' }),
      makeInvoice({ id: 'v1', invoiceNumber: 'INVOICE-1002' }),
    ];
    expect(generateNextInvoiceNumber(ledger, { preferredPrefix: 'INV-' })).toBe('INV-1001');
  });

  it('AUDIT FIX (F4): separator-insensitive exact family still matches (INV/ and INV- are one family)', () => {
    const ledger = [
      makeInvoice({ id: 's1', invoiceNumber: 'INV/1001' }),
      makeInvoice({ id: 's2', invoiceNumber: 'INV-1005' }),
      makeInvoice({ id: 'b1', invoiceNumber: 'INVX-9001' }),
    ];
    expect(generateNextInvoiceNumber(ledger, { preferredPrefix: 'INV-' })).toBe('INV-1006');
  });

  it('AUDIT FIX (F4): FY-tagged numeric sub-series still counts toward the series max', () => {
    const ledger = [makeInvoice({ id: 'f1', invoiceNumber: 'INV/25-26/004' })];
    expect(generateNextInvoiceNumber(ledger, { fyAware: true, fyTag: '25-26' })).toBe('INV/25-26/0005');
    expect(generateNextInvoiceNumber(ledger, { preferredPrefix: 'INV-' })).toBe('INV/25-26/0005');
  });

  it('FY-aware mode produces FY-tagged prefix on empty ledger', () => {
    expect(generateNextInvoiceNumber([], { fyAware: true, fyTag: '25-26' })).toBe('INV/25-26/001');
  });

  it('FY-aware mode filters out non-matching FY tags', () => {
    const ledger = [
      makeInvoice({ id: 'i1', invoiceNumber: 'INV/25-26/005' }),
      makeInvoice({ id: 'i2', invoiceNumber: 'INV/26-27/001' }), 
    ];
    const result = generateNextInvoiceNumber(ledger, { fyAware: true, fyTag: '25-26' });
    expect(result).toBe('INV/25-26/0006');
  });

  it('returns preferredPrefix + 1001 when no matching prefix exists in ledger', () => {
    const ledger = [makeInvoice({ id: 'i1', invoiceNumber: 'PO-2001' })];
    expect(generateNextInvoiceNumber(ledger, { preferredPrefix: 'CN-' })).toBe('CN-1001');
  });

  it('lines 102-103: FY-aware returns FY-tagged prefix when ledger has only other-FY entries', () => {
    const ledger = [
      makeInvoice({ id: 'i1', invoiceNumber: 'INV/26-27/005' }), 
    ];
    const result = generateNextInvoiceNumber(ledger, { fyAware: true, fyTag: '25-26' });
    expect(result).toBe('INV/25-26/001');
  });

  it('lines 102-103: normalizes trailing dash to slash in FY-aware prefix', () => {
    const ledger = [
      makeInvoice({ id: 'i1', invoiceNumber: 'PO/26-27/010' }), 
    ];
    const result = generateNextInvoiceNumber(ledger, {
      fyAware: true, fyTag: '25-26', preferredPrefix: 'PO-',
    });
    expect(result).toBe('PO/25-26/001');
  });
});

describe('checkDuplicateInvoice', () => {
  it('returns isDuplicate=false for empty ledger', () => {
    const inv = makeInvoice({ invoiceNumber: 'INV-001' });
    const r = checkDuplicateInvoice(inv, []);
    expect(r.isDuplicate).toBe(false);
  });

  it('hard-blocks on duplicate invoice number', () => {
    const inv = makeInvoice({ id: 'new', invoiceNumber: 'INV-001' });
    const ledger = [makeInvoice({ id: 'existing', invoiceNumber: 'INV-001' })];
    const r = checkDuplicateInvoice(inv, ledger);
    expect(r.isDuplicate).toBe(true);
    expect(r.hardBlock).toBe(true);
    expect(r.reason).toContain('Invoice number already exists');
  });

  it('does not flag self (same id) as duplicate', () => {
    const inv = makeInvoice({ id: 'self', invoiceNumber: 'INV-001' });
    const ledger = [makeInvoice({ id: 'self', invoiceNumber: 'INV-001' })];
    const r = checkDuplicateInvoice(inv, ledger);
    expect(r.isDuplicate).toBe(false);
  });

  it('ignoreId parameter excludes a specific id from duplicate check', () => {
    const inv = makeInvoice({ id: 'new', invoiceNumber: 'INV-001' });
    const ledger = [makeInvoice({ id: 'existing', invoiceNumber: 'INV-001' })];
    const r = checkDuplicateInvoice(inv, ledger, 'existing');
    expect(r.isDuplicate).toBe(false);
  });

  it('soft-matches on same party + items + amount', () => {
    const items = [{ id: 'i1', description: 'Widget', hsn: '998314', quantity: 1, unit: 'Nos', price: 1000, cgst: 0, sgst: 0, igst: 0 }];
    const inv = makeInvoice({
      id: 'new', invoiceNumber: 'INV-NEW', buyerName: 'Acme Corp',
      items: [...items],
    });
    inv._totals = getInvoiceTotals(inv);
    const ledgerInv = makeInvoice({
      id: 'existing', invoiceNumber: 'INV-EXISTING', buyerName: 'Acme Corp',
      items: [{ id: 'i1', description: 'Widget', hsn: '998314', quantity: 1, unit: 'Nos', price: 1000, cgst: 0, sgst: 0, igst: 0 }],
    });
    ledgerInv._totals = getInvoiceTotals(ledgerInv);
    const r = checkDuplicateInvoice(inv, [ledgerInv]);
    expect(r.isDuplicate).toBe(true);
    expect(r.hardBlock).toBe(false);
  });

  it('does NOT soft-match when party is the same but amount differs significantly', () => {
    const inv = makeInvoice({
      id: 'new', invoiceNumber: 'INV-NEW', buyerName: 'Acme Corp',
      items: [{ id: 'i1', description: 'Widget', hsn: '998314', quantity: 1, unit: 'Nos', price: 100000, cgst: 0, sgst: 0, igst: 0 }],
    });
    inv._totals = getInvoiceTotals(inv);
    const ledgerInv = makeInvoice({
      id: 'existing', invoiceNumber: 'INV-EXISTING', buyerName: 'Acme Corp',
      items: [{ id: 'i1', description: 'Widget', hsn: '998314', quantity: 1, unit: 'Nos', price: 1000, cgst: 0, sgst: 0, igst: 0 }],
    });
    ledgerInv._totals = getInvoiceTotals(ledgerInv);
    const r = checkDuplicateInvoice(inv, [ledgerInv]);
    expect(r.isDuplicate).toBe(false);
  });
});

describe('checkDuplicateInvoice — scoped hard duplicate (v1.0.42)', () => {
  it('two DIFFERENT suppliers may both issue purchase invoice "001"', () => {
    const ledger = [
      makeInvoice({ id: 'p1', transactionType: 'purchase', invoiceNumber: 'SUP/001', date: '2025-06-10', sellerName: 'Alpha Traders', sellerGst: '27AAAAA0000A1Z5', buyerName: 'Our Company' }),
    ];
    const inv = makeInvoice({ id: 'p2', transactionType: 'purchase', invoiceNumber: 'SUP/001', date: '2025-07-20', sellerName: 'Beta Industries', sellerGst: '29BBBBB0000B1Z2', buyerName: 'Our Company' });
    const r = checkDuplicateInvoice(inv, ledger);
    expect(r.isDuplicate).toBe(false);
  });

  it('same supplier + same number + same FY is STILL a hard duplicate', () => {
    const ledger = [
      makeInvoice({ id: 'p1', transactionType: 'purchase', invoiceNumber: 'SUP/001', date: '2025-06-10', sellerName: 'Alpha Traders', sellerGst: '27AAAAA0000A1Z5' }),
    ];
    const inv = makeInvoice({ id: 'p2', transactionType: 'purchase', invoiceNumber: 'SUP/001', date: '2025-09-20', sellerName: 'Alpha Traders', sellerGst: '27AAAAA0000A1Z5' });
    const r = checkDuplicateInvoice(inv, ledger);
    expect(r.isDuplicate).toBe(true);
    expect(r.hardBlock).toBe(true);
    expect(r.reason).toContain('Invoice number already exists');
  });

  it('purchase duplicate uses FY scoping: same supplier + same number in the NEXT FY is allowed', () => {
    const ledger = [
      makeInvoice({ id: 'p1', transactionType: 'purchase', invoiceNumber: 'SUP/001', date: '2025-06-10', sellerName: 'Alpha Traders', sellerGst: '27AAAAA0000A1Z5' }),
    ];
    const inv = makeInvoice({ id: 'p2', transactionType: 'purchase', invoiceNumber: 'SUP/001', date: '2026-04-05', sellerName: 'Alpha Traders', sellerGst: '27AAAAA0000A1Z5' });
    const r = checkDuplicateInvoice(inv, ledger);
    expect(r.isDuplicate).toBe(false);
  });

  it('unregistered suppliers (no GSTIN) key on the normalized party name', () => {
    const ledger = [
      makeInvoice({ id: 'p1', transactionType: 'purchase', invoiceNumber: '001', date: '2025-06-10', sellerName: 'Alpha Traders', sellerGst: '' }),
    ];
    const inv = makeInvoice({ id: 'p2', transactionType: 'purchase', invoiceNumber: '001', date: '2025-07-01', sellerName: 'Beta Industries', sellerGst: '' });
    expect(checkDuplicateInvoice(inv, ledger).isDuplicate).toBe(false);
    const inv2 = makeInvoice({ id: 'p3', transactionType: 'purchase', invoiceNumber: '001', date: '2025-08-01', sellerName: '  alpha traders ', sellerGst: '' });
    const r = checkDuplicateInvoice(inv2, ledger);
    expect(r.isDuplicate).toBe(true);
    expect(r.hardBlock).toBe(true);
  });

  it('purchase_debit_note joins the purchase family (same supplier + number + FY → duplicate)', () => {
    const ledger = [
      makeInvoice({ id: 'p1', transactionType: 'purchase', invoiceNumber: 'SUP/001', date: '2025-06-10', sellerName: 'Alpha Traders', sellerGst: '27AAAAA0000A1Z5' }),
    ];
    const inv = makeInvoice({ id: 'd1', transactionType: 'purchase_debit_note', invoiceNumber: 'SUP/001', date: '2025-07-10', sellerName: 'Alpha Traders', sellerGst: '27AAAAA0000A1Z5' });
    const r = checkDuplicateInvoice(inv, ledger);
    expect(r.isDuplicate).toBe(true);
    expect(r.hardBlock).toBe(true);
  });

  it('a purchase number never collides with a sales number (different families)', () => {
    const ledger = [
      makeInvoice({ id: 's1', transactionType: 'sale', invoiceNumber: 'INV-1001', date: '2025-06-10' }),
    ];
    const inv = makeInvoice({ id: 'p1', transactionType: 'purchase', invoiceNumber: 'INV-1001', date: '2025-07-10', sellerName: 'Alpha Traders', sellerGst: '27AAAAA0000A1Z5' });
    expect(checkDuplicateInvoice(inv, ledger).isDuplicate).toBe(false);
  });

  it('sales numbering may restart each FY when the prefix lacks an FY tag', () => {
    const ledger = [
      makeInvoice({ id: 's1', transactionType: 'sale', invoiceNumber: 'INV-1001', date: '2025-06-10' }), 
    ];
    const inv = makeInvoice({ id: 's2', transactionType: 'sale', invoiceNumber: 'INV-1001', date: '2026-04-05' }); 
    expect(checkDuplicateInvoice(inv, ledger).isDuplicate).toBe(false);
  });

  it('sales same number + same FY + DIFFERENT prefix family is allowed (multiple series, Rule 46(b))', () => {
    const ledger = [
      makeInvoice({ id: 's1', transactionType: 'sale', invoiceNumber: 'INV-1001', date: '2025-06-10' }),
    ];
    const inv = makeInvoice({ id: 's2', transactionType: 'sale', invoiceNumber: 'CN-1001', date: '2025-07-10' });
    expect(checkDuplicateInvoice(inv, ledger).isDuplicate).toBe(false);
    const inv2 = makeInvoice({ id: 's3', transactionType: 'sale', invoiceNumber: 'INV/25-26/1001', date: '2025-08-10' });
    expect(checkDuplicateInvoice(inv2, ledger).isDuplicate).toBe(false);
  });

  it('sales same number + same FY + SAME prefix family is a hard duplicate (separator-insensitive)', () => {
    const ledger = [
      makeInvoice({ id: 's1', transactionType: 'sale', invoiceNumber: 'INV-1001', date: '2025-06-10' }),
    ];
    const inv = makeInvoice({ id: 's2', transactionType: 'sale', invoiceNumber: 'INV1001', date: '2025-07-10' });
    const r = checkDuplicateInvoice(inv, ledger);
    expect(r.isDuplicate).toBe(true);
    expect(r.hardBlock).toBe(true);
  });

  it('ignoreId still works within the scoped key', () => {
    const ledger = [
      makeInvoice({ id: 'existing', transactionType: 'purchase', invoiceNumber: 'SUP/001', date: '2025-06-10', sellerName: 'Alpha Traders', sellerGst: '27AAAAA0000A1Z5' }),
    ];
    const inv = makeInvoice({ id: 'new', transactionType: 'purchase', invoiceNumber: 'SUP/001', date: '2025-07-10', sellerName: 'Alpha Traders', sellerGst: '27AAAAA0000A1Z5' });
    const r = checkDuplicateInvoice(inv, ledger, 'existing');
    expect(r.isDuplicate).toBe(false);
  });
});
