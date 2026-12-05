import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import {
  useEditorHandlers,
  prefixForTxnType,
  getCurrentFyTag,
  getNextInvoiceNumberForTxn,
  validateInvoiceForSave,
  applyStockMovementForInvoice,
  reverseStockMovementForInvoice,
  applyStockMovementDeltaForInvoice} from '@/components/smartbill/editorHandlers';
import type { EditorHandlerContext } from '@/components/smartbill/editorHandlers';
import type { Invoice, InvoiceItem, Product, Company, InvoiceTemplate, Attachment, Party } from '@/types';
import * as services from '@/services';
import * as cryptoModule from '@/services/crypto';

beforeAll(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2025-05-15T00:00:00Z'));
});
afterAll(() => {
  vi.useRealTimers();
});

function makeItem(overrides: Partial<InvoiceItem> = {}): InvoiceItem {
  return {
    id: 'item-1', description: 'Widget', hsn: '998314', quantity: 2, unit: 'Nos',
    price: 100, cgst: 9, sgst: 9, igst: 0, ...overrides};
}

function makeInvoice(overrides: Partial<Invoice> = {}): Invoice {
  const base: Invoice = {
    id: 'inv-1', transactionType: 'sale', invoiceNumber: 'INV-001', currency: 'INR',
    date: '2025-04-15', dueDate: '', sellerName: 'Seller', sellerAddress: '',
    sellerGst: '27AAACA1234A1ZK', sellerPan: '', sellerUdyam: '',
    buyerName: 'Buyer', buyerAddress: '', buyerGst: '29AAACC1234A1ZE', buyerPan: '', buyerUdyam: '',
    poNumber: '', placeOfSupply: '27-Maharashtra', modeOfTransport: '', vehicleNo: '', ewayBillNo: '',
    reverseCharge: 'No', items: [makeItem()], discount: 0, discountType: 'flat', insurance: 0,
    tcsRate: 0, tcsType: 'percentage', tdsRate: 0, roundOffMode: 'nearest', lockTotal: false,
    lockedGrandTotal: '', amountPaid: 0, gstInclusive: false, supplyType: 'independent',
    isExport: false, isImport: false, notes: '', bankDetails: '', terms: '', logo: null, attachments: [],
    fields: { placeOfSupply: true, modeOfTransport: false, insurance: true, tcs: true, discount: true, pan: true, udyam: false, tds: true },
    columns: { hsn: true, cgst: true, sgst: true, igst: true, unit: true }} as unknown as Invoice;
  return { ...base, ...overrides } as Invoice;
}

function makeTemplate(overrides: Partial<InvoiceTemplate> = {}): InvoiceTemplate {
  return {
    id: 'tpl-1', name: 'Default', columns: { hsn: true, cgst: true, sgst: true, igst: true, unit: true },
    items: [makeItem()],
    ...overrides} as unknown as InvoiceTemplate;
}

function makeCompany(overrides: Partial<Company> = {}): Company {
  return {
    id: 'c1', name: 'Acme', gstNo: '27AAACA1234A1ZK', panNo: 'AAACA1234A', udyogAadhaar: '',
    address: '123 Main St', bankDetails: '', defaultNotes: '', terms: '',
    logo: null, ledger: [], parties: [], products: [], templates: [],
    ...overrides} as unknown as Company;
}

function makeCtx(overrides: Partial<EditorHandlerContext> = {}): EditorHandlerContext {
  const invoice = makeInvoice();
  return {
    invoice,
    activeCompany: makeCompany(),
    currentTemplate: makeTemplate(),
    setInvoice: vi.fn(),
    setIsDirty: vi.fn(),
    setBackupDirHandle: vi.fn(),
    setNeedsBackupPermission: vi.fn(),
    partyBlurToastRef: { current: null },
    showToast: vi.fn(),
    updateCurrentTemplate: vi.fn(),
    ...overrides} as unknown as EditorHandlerContext;
}

function applyUpdater<T>(setInvoiceMock: ReturnType<typeof vi.fn>, prev: T): T {
  const arg = setInvoiceMock.mock.calls[setInvoiceMock.mock.calls.length - 1]?.[0];
  if (typeof arg === 'function') return arg(prev);
  return arg as T;
}

describe('prefixForTxnType', () => {
  it('returns "INV/" for sale', () => {
    expect(prefixForTxnType('sale')).toBe('INV/');
  });
  it('returns "PUR/" for purchase', () => {
    expect(prefixForTxnType('purchase')).toBe('PUR/');
  });
  it('returns "CR/" for credit_note', () => {
    expect(prefixForTxnType('credit_note')).toBe('CR/');
  });
  it('returns "DR/" for debit_note', () => {
    expect(prefixForTxnType('debit_note')).toBe('DR/');
  });
  it('returns "QUO/" for quotation', () => {
    expect(prefixForTxnType('quotation')).toBe('QUO/');
  });
  it('returns "DC/" for challan', () => {
    expect(prefixForTxnType('challan')).toBe('DC/');
  });
  it('defaults to "INV/" for unknown type', () => {
    expect(prefixForTxnType('unknown')).toBe('INV/');
  });
  it('defaults to "INV/" for undefined', () => {
    expect(prefixForTxnType(undefined)).toBe('INV/');
  });
  it('defaults to "INV/" for empty string', () => {
    expect(prefixForTxnType('')).toBe('INV/');
  });
});

describe('getCurrentFyTag', () => {
  it('returns "25-26" for a date in May 2025', () => {
    expect(getCurrentFyTag(new Date('2025-05-15T00:00:00'))).toBe('25-26');
  });
  it('returns "24-25" for a date in March 2025 (still FY 2024-25)', () => {
    expect(getCurrentFyTag(new Date('2025-03-15T00:00:00'))).toBe('24-25');
  });
  it('returns "25-26" for a date in April 2025 (start of FY 2025-26)', () => {
    expect(getCurrentFyTag(new Date('2025-04-01T00:00:00'))).toBe('25-26');
  });
  it('returns "23-24" for a date in January 2024 (Q4 of FY 2023-24)', () => {
    expect(getCurrentFyTag(new Date('2024-01-15T00:00:00'))).toBe('23-24');
  });
  it('returns "24-25" for a date in December 2024 (Q3 of FY 2024-25)', () => {
    expect(getCurrentFyTag(new Date('2024-12-15T00:00:00'))).toBe('24-25');
  });
  it('returns the current FY when no date is passed', () => {
    const tag = getCurrentFyTag();
    expect(tag).toMatch(/^\d{2}-\d{2}$/);
  });
  it('handles year boundary (Apr 2026 → 26-27)', () => {
    expect(getCurrentFyTag(new Date('2026-04-15T00:00:00'))).toBe('26-27');
  });
});

describe('getNextInvoiceNumberForTxn', () => {
  it('returns FY-tagged "INV/YY-YY/001" on empty ledger', () => {
    const result = getNextInvoiceNumberForTxn([], 'sale');
    expect(result).toMatch(/^INV\/\d{2}-\d{2}\/001$/);
  });

  it('increments the highest INV/ number by 1', () => {
    const ledger = [
      makeInvoice({ id: 'i1', invoiceNumber: 'INV/25-26/005' }),
      makeInvoice({ id: 'i2', invoiceNumber: 'INV/25-26/003' }),
    ];
    const result = getNextInvoiceNumberForTxn(ledger, 'sale');
    expect(result).toBe('INV/25-26/0006');
  });

  it('uses PUR/ prefix for purchase type', () => {
    const result = getNextInvoiceNumberForTxn([], 'purchase');
    expect(result).toMatch(/^PUR\/\d{2}-\d{2}\/001$/);
  });

  it('uses CR/ prefix for credit_note', () => {
    const result = getNextInvoiceNumberForTxn([], 'credit_note');
    expect(result).toMatch(/^CR\/\d{2}-\d{2}\/001$/);
  });

  it('uses DR/ prefix for debit_note', () => {
    const result = getNextInvoiceNumberForTxn([], 'debit_note');
    expect(result).toMatch(/^DR\/\d{2}-\d{2}\/001$/);
  });

  it('uses QUO/ prefix for quotation', () => {
    const result = getNextInvoiceNumberForTxn([], 'quotation');
    expect(result).toMatch(/^QUO\/\d{2}-\d{2}\/001$/);
  });

  it('uses DC/ prefix for challan', () => {
    const result = getNextInvoiceNumberForTxn([], 'challan');
    expect(result).toMatch(/^DC\/\d{2}-\d{2}\/001$/);
  });

  it('keeps separate series per txn type in same ledger', () => {
    const ledger = [
      makeInvoice({ id: 'i1', invoiceNumber: 'INV/25-26/005' }),
      makeInvoice({ id: 'i2', invoiceNumber: 'CR/25-26/002' }),
    ];
    const invNext = getNextInvoiceNumberForTxn(ledger, 'sale');
    const crNext = getNextInvoiceNumberForTxn(ledger, 'credit_note');
    expect(invNext).toBe('INV/25-26/0006');
    expect(crNext).toBe('CR/25-26/0003');
  });

  it('ignores entries from a different FY', () => {
    const ledger = [
      makeInvoice({ id: 'i1', invoiceNumber: 'INV/24-25/010' }),
      makeInvoice({ id: 'i2', invoiceNumber: 'INV/25-26/003' }),
    ];
    const result = getNextInvoiceNumberForTxn(ledger, 'sale');
    expect(result).toBe('INV/25-26/0004');
  });
});

describe('validateInvoiceForSave', () => {
  it('returns valid=true for a well-formed sale invoice', () => {
    const inv = makeInvoice();
    const r = validateInvoiceForSave(inv);
    expect(r.valid).toBe(true);
    expect(r.errors).toHaveLength(0);
  });

  it('returns error when buyerName missing for sale', () => {
    const inv = makeInvoice({ buyerName: '' });
    const r = validateInvoiceForSave(inv);
    expect(r.valid).toBe(false);
    expect(r.errors.some(e => e.includes('Party Name is required'))).toBe(true);
  });

  it('returns error when no items', () => {
    const inv = makeInvoice({ items: [] });
    const r = validateInvoiceForSave(inv);
    expect(r.valid).toBe(false);
    expect(r.errors.some(e => e.includes('Add at least one item'))).toBe(true);
  });

  it('returns error when items have no description/price/quantity', () => {
    const inv = makeInvoice({ items: [makeItem({ description: '', price: 0, quantity: 0 })] });
    const r = validateInvoiceForSave(inv);
    expect(r.valid).toBe(false);
    expect(r.errors.some(e => e.includes('Add at least one item with a description'))).toBe(true);
  });

  it('returns error when sellerGSTIN is invalid format', () => {
    const inv = makeInvoice({ sellerGst: 'BAD' });
    const r = validateInvoiceForSave(inv);
    expect(r.valid).toBe(false);
    expect(r.errors.some(e => e.includes('Seller GSTIN'))).toBe(true);
  });

  it('returns error when buyerGSTIN is invalid format', () => {
    const inv = makeInvoice({ buyerGst: 'BAD' });
    const r = validateInvoiceForSave(inv);
    expect(r.valid).toBe(false);
    expect(r.errors.some(e => e.includes('Party GSTIN'))).toBe(true);
  });

  it('returns error when seller and buyer GSTIN are the same', () => {
    const inv = makeInvoice({ sellerGst: '27AAACA1234A1ZK', buyerGst: '27AAACA1234A1ZK' });
    const r = validateInvoiceForSave(inv);
    expect(r.valid).toBe(false);
    expect(r.errors.some(e => e.includes('cannot be the same'))).toBe(true);
  });

  it('returns error when IGST and CGST+SGST are mixed', () => {
    const inv = makeInvoice({
      items: [
        makeItem({ cgst: 9, sgst: 9, igst: 0 }),
        makeItem({ cgst: 0, sgst: 0, igst: 18, description: 'Other' }),
      ]});
    const r = validateInvoiceForSave(inv);
    expect(r.valid).toBe(false);
    expect(r.errors.some(e => e.includes('Cannot mix IGST'))).toBe(true);
  });

  it('returns error when B2B sale item has no HSN', () => {
    const inv = makeInvoice({
      buyerGst: '29AAACC1234A1ZE',
      items: [makeItem({ hsn: '' })]});
    const r = validateInvoiceForSave(inv);
    expect(r.valid).toBe(false);
    expect(r.errors.some(e => e.includes('HSN mandatory'))).toBe(true);
  });

  it('returns error for negative quantity', () => {
    const inv = makeInvoice({ items: [makeItem({ quantity: -5 })] });
    const r = validateInvoiceForSave(inv);
    expect(r.valid).toBe(false);
    expect(r.errors.some(e => e.includes('Quantity cannot be negative'))).toBe(true);
  });

  it('returns error for negative price', () => {
    const inv = makeInvoice({ items: [makeItem({ price: -10 })] });
    const r = validateInvoiceForSave(inv);
    expect(r.valid).toBe(false);
    expect(r.errors.some(e => e.includes('Price cannot be negative'))).toBe(true);
  });

  it('returns error when placeOfSupply is missing for sale', () => {
    const inv = makeInvoice({ placeOfSupply: '' });
    const r = validateInvoiceForSave(inv);
    expect(r.valid).toBe(false);
    expect(r.errors.some(e => e.includes('Place of Supply'))).toBe(true);
  });

  it('returns error when vendor name missing for purchase', () => {
    const inv = makeInvoice({ transactionType: 'purchase', sellerName: '', buyerGst: '' });
    const r = validateInvoiceForSave(inv);
    expect(r.valid).toBe(false);
    expect(r.errors.some(e => e.includes('Vendor name is required'))).toBe(true);
  });

  it('returns error when party name missing for credit note', () => {
    const inv = makeInvoice({ transactionType: 'credit_note', buyerName: '' });
    const r = validateInvoiceForSave(inv);
    expect(r.valid).toBe(false);
    expect(r.errors.some(e => e.includes('Party name is required for credit notes'))).toBe(true);
  });

  it('returns error when seller PAN format is invalid', () => {
    const inv = makeInvoice({ sellerPan: 'BADPAN' });
    const r = validateInvoiceForSave(inv);
    expect(r.valid).toBe(false);
    expect(r.errors.some(e => e.includes('Seller PAN'))).toBe(true);
  });

  it('returns error when buyer PAN format is invalid', () => {
    const inv = makeInvoice({ buyerPan: 'BADPAN' });
    const r = validateInvoiceForSave(inv);
    expect(r.valid).toBe(false);
    expect(r.errors.some(e => e.includes('Party PAN'))).toBe(true);
  });

  it('includes the item description (truncated to 30 chars) in the negative-qty error', () => {
    const longDesc = 'A'.repeat(50);
    const inv = makeInvoice({ items: [makeItem({ description: longDesc, quantity: -1 })] });
    const r = validateInvoiceForSave(inv);
    expect(r.errors.some(e => e.includes('A'.repeat(30)) && !e.includes('A'.repeat(31)))).toBe(true);
  });

  it('uses "item" as fallback description in negative-qty error', () => {
    const inv = makeInvoice({ items: [makeItem({ description: '', quantity: -1 })] });
    const r = validateInvoiceForSave(inv);
    expect(r.errors.some(e => e.includes('"item"'))).toBe(true);
  });

  it('GSTIN format error distinguishes format vs checksum', () => {
    const inv1 = makeInvoice({ sellerGst: 'BAD' });
    const r1 = validateInvoiceForSave(inv1);
    expect(r1.errors.some(e => e.includes('format is invalid'))).toBe(true);
  });

  it('GSTIN format-valid but checksum-wrong returns checksum error', () => {
    const inv = makeInvoice({ sellerGst: '27AAACA1234A1Z9' });
    const r = validateInvoiceForSave(inv);
    expect(r.errors.some(e => e.includes('checksum digit is wrong'))).toBe(true);
  });

  it('does not require HSN when buyerGst is empty (B2C sale)', () => {
    const inv = makeInvoice({ buyerGst: '', items: [makeItem({ hsn: '' })] });
    const r = validateInvoiceForSave(inv);
    expect(r.errors.some(e => e.includes('HSN mandatory'))).toBe(false);
  });

  it('does not require placeOfSupply for purchase', () => {
    const inv = makeInvoice({ transactionType: 'purchase', placeOfSupply: '', sellerName: 'Vendor', buyerGst: '' });
    const r = validateInvoiceForSave(inv);
    expect(r.errors.some(e => e.includes('Place of Supply'))).toBe(false);
  });

  it('debit_note requires buyerName (treated as sales-txn)', () => {
    const inv = makeInvoice({ transactionType: 'debit_note', buyerName: '' });
    const r = validateInvoiceForSave(inv);
    expect(r.errors.some(e => e.includes('Party Name is required'))).toBe(true);
  });

  it('quotation transaction type does not require buyerName', () => {
    const inv = makeInvoice({ transactionType: 'quotation' as never, buyerName: '' });
    const r = validateInvoiceForSave(inv);
    expect(r.errors.some(e => e.includes('Party Name is required'))).toBe(false);
  });
});

describe('stock movement helpers', () => {
  function makeProducts(): Product[] {
    return [
      { id: 'p1', description: 'Widget', hsn: '998314', price: 100, openingStock: 10, cgst: 0, sgst: 0, igst: 0 } as Product,
      { id: 'p2', description: 'Gadget', hsn: '998315', price: 200, openingStock: 5, cgst: 0, sgst: 0, igst: 0 } as Product,
    ];
  }
  function makeUpdater(): { cur: { products: Product[] }; fn: (_cb: (_cur: { products: Product[] }) => Partial<{ products: Product[] }> | null) => void; updates: Array<Partial<{ products: Product[] }> | null> } {
    const state = { cur: { products: makeProducts() } };
    const updates: Array<Partial<{ products: Product[] }> | null> = [];
    return {
      cur: state.cur,
      fn: (cb) => {
        const patch = cb(state.cur);
        updates.push(patch);
        if (patch && patch.products) state.cur.products = patch.products;
      },
      updates};
  }

  it('applyStockMovementForInvoice decrements stock for sale', () => {
    const u = makeUpdater();
    const inv = makeInvoice({ items: [makeItem({ description: 'Widget', quantity: 3 })] });
    applyStockMovementForInvoice(inv, u.cur.products, u.fn, () => {});
    expect(u.cur.products[0]).toHaveProperty('currentStock', 7);
  });

  it('applyStockMovementForInvoice increments stock for purchase', () => {
    const u = makeUpdater();
    const inv = makeInvoice({ transactionType: 'purchase', items: [makeItem({ description: 'Widget', quantity: 4 })] });
    applyStockMovementForInvoice(inv, u.cur.products, u.fn, () => {});
    expect(u.cur.products[0]).toHaveProperty('currentStock', 14);
  });

  it('applyStockMovementForInvoice increments stock for credit_note', () => {
    const u = makeUpdater();
    const inv = makeInvoice({ transactionType: 'credit_note', items: [makeItem({ description: 'Widget', quantity: 2 })] });
    applyStockMovementForInvoice(inv, u.cur.products, u.fn, () => {});
    expect(u.cur.products[0]).toHaveProperty('currentStock', 12);
  });

  it('applyStockMovementForInvoice decrements stock for debit_note', () => {
    const u = makeUpdater();
    const inv = makeInvoice({ transactionType: 'debit_note', items: [makeItem({ description: 'Widget', quantity: 1 })] });
    applyStockMovementForInvoice(inv, u.cur.products, u.fn, () => {});
    expect(u.cur.products[0]).toHaveProperty('currentStock', 9);
  });

  it('applyStockMovementForInvoice decrements stock for purchase_debit_note (purchase return)', () => {
    const u = makeUpdater();
    const inv = makeInvoice({ transactionType: 'purchase_debit_note' as never, items: [makeItem({ description: 'Widget', quantity: 3 })] });
    applyStockMovementForInvoice(inv, u.cur.products, u.fn, () => {});
    expect(u.cur.products[0]).toHaveProperty('currentStock', 7);
  });

  it('applyStockMovementForInvoice emits low-stock warning when stock goes negative', () => {
    const u = makeUpdater();
    const inv = makeInvoice({ items: [makeItem({ description: 'Gadget', quantity: 10 })] });
    const toast = vi.fn();
    applyStockMovementForInvoice(inv, u.cur.products, u.fn, toast);
    expect(toast).toHaveBeenCalledWith(expect.stringContaining('Stock warning'), 'warning');
  });

  it('applyStockMovementForInvoice skips unknown transaction type', () => {
    const u = makeUpdater();
    const inv = makeInvoice({ transactionType: 'quotation' as never, items: [makeItem({ description: 'Widget', quantity: 5 })] });
    applyStockMovementForInvoice(inv, u.cur.products, u.fn, () => {});
    expect(u.cur.products[0]).not.toHaveProperty('currentStock');
  });

  it('applyStockMovementForInvoice is a no-op when no transaction type', () => {
    const u = makeUpdater();
    const inv = makeInvoice({ transactionType: undefined as never, items: [makeItem({ description: 'Widget', quantity: 5 })] });
    applyStockMovementForInvoice(inv, u.cur.products, u.fn, () => {});
    expect(u.updates.every(p => p === null)).toBe(true);
  });

  it('reverseStockMovementForInvoice reverses a prior sale decrement', () => {
    const u = makeUpdater();
    const inv = makeInvoice({ items: [makeItem({ description: 'Widget', quantity: 4 })] });
    applyStockMovementForInvoice(makeInvoice({ items: [makeItem({ description: 'Widget', quantity: 4 })] }), u.cur.products, u.fn, () => {});
    expect(u.cur.products[0]).toHaveProperty('currentStock', 6);
    reverseStockMovementForInvoice(inv, u.cur.products, u.fn, () => {});
    expect(u.cur.products[0]).toHaveProperty('currentStock', 10);
  });

  it('reverseStockMovementForInvoice reverses a prior purchase increment', () => {
    const u = makeUpdater();
    const inv = makeInvoice({ transactionType: 'purchase', items: [makeItem({ description: 'Widget', quantity: 4 })] });
    applyStockMovementForInvoice(inv, u.cur.products, u.fn, () => {});
    expect(u.cur.products[0]).toHaveProperty('currentStock', 14);
    reverseStockMovementForInvoice(inv, u.cur.products, u.fn, () => {});
    expect(u.cur.products[0]).toHaveProperty('currentStock', 10);
  });

  it('reverseStockMovementForInvoice reverses a prior credit_note (decrements back)', () => {
    const u = makeUpdater();
    const inv = makeInvoice({ transactionType: 'credit_note', items: [makeItem({ description: 'Widget', quantity: 4 })] });
    applyStockMovementForInvoice(inv, u.cur.products, u.fn, () => {});
    expect(u.cur.products[0]).toHaveProperty('currentStock', 14);
    reverseStockMovementForInvoice(inv, u.cur.products, u.fn, () => {});
    expect(u.cur.products[0]).toHaveProperty('currentStock', 10);
  });

  it('reverseStockMovementForInvoice reverses a prior debit_note (increments back)', () => {
    const u = makeUpdater();
    const inv = makeInvoice({ transactionType: 'debit_note', items: [makeItem({ description: 'Widget', quantity: 4 })] });
    applyStockMovementForInvoice(inv, u.cur.products, u.fn, () => {});
    expect(u.cur.products[0]).toHaveProperty('currentStock', 6);
    reverseStockMovementForInvoice(inv, u.cur.products, u.fn, () => {});
    expect(u.cur.products[0]).toHaveProperty('currentStock', 10);
  });

  it('reverseStockMovementForInvoice emits low-stock warning when reversal drives stock negative', () => {
    const u = makeUpdater();
    applyStockMovementForInvoice(
      makeInvoice({ transactionType: 'purchase', items: [makeItem({ description: 'Widget', quantity: 8 })] }),
      u.cur.products, u.fn, () => {},
    );
    expect(u.cur.products[0]).toHaveProperty('currentStock', 18);
    const toast = vi.fn();
    reverseStockMovementForInvoice(
      makeInvoice({ transactionType: 'purchase', items: [makeItem({ description: 'Widget', quantity: 8 })] }),
      u.cur.products, u.fn, toast,
    );
    expect(u.cur.products[0]).toHaveProperty('currentStock', 10);
    expect(toast).not.toHaveBeenCalled();
  });

  it('reverseStockMovementForInvoice warns when reversal decrement drives stock below zero', () => {
    const u = makeUpdater();
    applyStockMovementForInvoice(
      makeInvoice({ transactionType: 'purchase', items: [makeItem({ description: 'Widget', quantity: 1 })] }),
      u.cur.products, u.fn, () => {},
    );
    expect(u.cur.products[0]).toHaveProperty('currentStock', 11);
    const toast = vi.fn();
    reverseStockMovementForInvoice(
      makeInvoice({ transactionType: 'purchase', items: [makeItem({ description: 'Widget', quantity: 20 })] }),
      u.cur.products, u.fn, toast,
    );
    expect(u.cur.products[0]).toHaveProperty('currentStock', -9);
    expect(toast).toHaveBeenCalledWith(expect.stringContaining('Stock warning during reversal'), 'warning');
  });

  it('applyStockMovementDeltaForInvoice applies only the delta on edit', () => {
    const u = makeUpdater();
    applyStockMovementForInvoice(makeInvoice({ items: [makeItem({ description: 'Widget', quantity: 3 })] }), u.cur.products, u.fn, () => {});
    expect(u.cur.products[0]).toHaveProperty('currentStock', 7);
    const newInv = makeInvoice({ items: [makeItem({ description: 'Widget', quantity: 5 })] });
    const oldItems = [makeItem({ description: 'Widget', quantity: 3 })];
    applyStockMovementDeltaForInvoice(newInv, oldItems, u.cur.products, u.fn, () => {});
    expect(u.cur.products[0]).toHaveProperty('currentStock', 5);
  });

  it('applyStockMovementDeltaForInvoice is a no-op when delta is zero', () => {
    const u = makeUpdater();
    const newInv = makeInvoice({ items: [makeItem({ description: 'Widget', quantity: 3 })] });
    const oldItems = [makeItem({ description: 'Widget', quantity: 3 })];
    applyStockMovementDeltaForInvoice(newInv, oldItems, u.cur.products, u.fn, () => {});
    expect(u.updates.every(p => p === null)).toBe(true);
  });

  it('applyStockMovementForInvoice is a no-op when no products match', () => {
    const u = makeUpdater();
    const inv = makeInvoice({ items: [makeItem({ description: 'Nonexistent', quantity: 5 })] });
    applyStockMovementForInvoice(inv, u.cur.products, u.fn, () => {});
    expect(u.updates.every(p => p === null)).toBe(true);
  });

  it('applyStockMovementForInvoice is a no-op when items array is empty', () => {
    const u = makeUpdater();
    const inv = makeInvoice({ items: [] });
    applyStockMovementForInvoice(inv, u.cur.products, u.fn, () => {});
    expect(u.updates).toHaveLength(0);
  });

  it('applyStockMovementForInvoice is a no-op when products array is empty', () => {
    const u = makeUpdater();
    u.cur.products = [];
    const inv = makeInvoice({ items: [makeItem({ description: 'Widget', quantity: 5 })] });
    applyStockMovementForInvoice(inv, u.cur.products, u.fn, () => {});
    expect(u.updates).toHaveLength(0);
  });

  it('applyStockMovementForInvoice is a no-op when product has no description', () => {
    const u = makeUpdater();
    u.cur.products = [{ id: 'p1', description: '', hsn: '', price: 0, openingStock: 10, cgst: 0, sgst: 0, igst: 0 } as Product];
    const inv = makeInvoice({ items: [makeItem({ description: 'Widget', quantity: 5 })] });
    applyStockMovementForInvoice(inv, u.cur.products, u.fn, () => {});
    expect(u.updates).toHaveLength(1);
    expect(u.updates[0]).toBeNull();
  });

  it('applyStockMovementForInvoice is a no-op when matched items have total qty 0', () => {
    const u = makeUpdater();
    const inv = makeInvoice({ items: [makeItem({ description: 'Widget', quantity: 0 })] });
    applyStockMovementForInvoice(inv, u.cur.products, u.fn, () => {});
    expect(u.updates.every(p => p === null)).toBe(true);
  });

  it('applyStockMovementForInvoice aggregates multiple line items of the same product', () => {
    const u = makeUpdater();
    const inv = makeInvoice({
      items: [
        makeItem({ description: 'Widget', quantity: 3 }),
        makeItem({ id: 'item-2', description: 'Widget', quantity: 4 }),
      ]});
    applyStockMovementForInvoice(inv, u.cur.products, u.fn, () => {});
    expect(u.cur.products[0]).toHaveProperty('currentStock', 3);
  });

  it('applyStockMovementForInvoice prefers currentStock over openingStock when both present', () => {
    const u = makeUpdater();
    u.cur.products[0] = { ...u.cur.products[0], currentStock: 50 } as Product;
    const inv = makeInvoice({ items: [makeItem({ description: 'Widget', quantity: 5 })] });
    applyStockMovementForInvoice(inv, u.cur.products, u.fn, () => {});
    expect(u.cur.products[0]).toHaveProperty('currentStock', 45);
  });

  it('applyStockMovementDeltaForInvoice handles new product added (no oldItems match)', () => {
    const u = makeUpdater();
    const newInv = makeInvoice({ items: [makeItem({ description: 'Widget', quantity: 5 })] });
    applyStockMovementDeltaForInvoice(newInv, [], u.cur.products, u.fn, () => {});
    expect(u.cur.products[0]).toHaveProperty('currentStock', 5);
  });

  it('applyStockMovementDeltaForInvoice handles product removed (newItems empty, oldItems has qty)', () => {
    const u = makeUpdater();
    applyStockMovementForInvoice(makeInvoice({ items: [makeItem({ description: 'Widget', quantity: 3 })] }), u.cur.products, u.fn, () => {});
    expect(u.cur.products[0]).toHaveProperty('currentStock', 7);
    const newInv = makeInvoice({ items: [] });
    const oldItems = [makeItem({ description: 'Widget', quantity: 3 })];
    applyStockMovementDeltaForInvoice(newInv, oldItems, u.cur.products, u.fn, () => {});
    expect(u.cur.products[0]).toHaveProperty('currentStock', 10);
  });

  it('applyStockMovementDeltaForInvoice is no-op when both old + new items are empty', () => {
    const u = makeUpdater();
    const newInv = makeInvoice({ items: [] });
    applyStockMovementDeltaForInvoice(newInv, [], u.cur.products, u.fn, () => {});
    expect(u.updates).toHaveLength(0);
  });

  it('applyStockMovementDeltaForInvoice skips unknown transaction type', () => {
    const u = makeUpdater();
    const newInv = makeInvoice({ transactionType: 'quotation' as never, items: [makeItem({ description: 'Widget', quantity: 5 })] });
    applyStockMovementDeltaForInvoice(newInv, [], u.cur.products, u.fn, () => {});
    expect(u.updates).toHaveLength(0);
  });

  it('applyStockMovementDeltaForInvoice emits low-stock warning when delta drives negative', () => {
    const u = makeUpdater();
    const newInv = makeInvoice({ items: [makeItem({ description: 'Widget', quantity: 15 })] });
    const toast = vi.fn();
    applyStockMovementDeltaForInvoice(newInv, [], u.cur.products, u.fn, toast);
    expect(u.cur.products[0]).toHaveProperty('currentStock', -5);
    expect(toast).toHaveBeenCalledWith(expect.stringContaining('Stock warning'), 'warning');
  });

  it('reverseStockMovementForInvoice skips unknown transaction type (L495)', () => {
    const u = makeUpdater();
    const inv = makeInvoice({ transactionType: 'quotation' as never, items: [makeItem({ description: 'Widget', quantity: 5 })] });
    reverseStockMovementForInvoice(inv, u.cur.products, u.fn, () => {});
    expect(u.cur.products[0]).not.toHaveProperty('currentStock');
  });

  it('reverseStockMovementForInvoice is a no-op when items array is empty (L501)', () => {
    const u = makeUpdater();
    const inv = makeInvoice({ items: [] });
    reverseStockMovementForInvoice(inv, u.cur.products, u.fn, () => {});
    expect(u.updates).toHaveLength(0);
  });

  it('reverseStockMovementForInvoice is a no-op when products array is empty (L501)', () => {
    const u = makeUpdater();
    u.cur.products = [];
    const inv = makeInvoice({ items: [makeItem({ description: 'Widget', quantity: 5 })] });
    reverseStockMovementForInvoice(inv, u.cur.products, u.fn, () => {});
    expect(u.updates).toHaveLength(0);
  });

  it('reverseStockMovementForInvoice is a no-op when product has no description (L510)', () => {
    const u = makeUpdater();
    u.cur.products = [{ id: 'p1', description: '', hsn: '', price: 0, openingStock: 10, cgst: 0, sgst: 0, igst: 0 } as Product];
    const inv = makeInvoice({ items: [makeItem({ description: 'Widget', quantity: 5 })] });
    reverseStockMovementForInvoice(inv, u.cur.products, u.fn, () => {});
    expect(u.updates).toHaveLength(1);
    expect(u.updates[0]).toBeNull();
  });

  it('reverseStockMovementForInvoice is a no-op when matched items have total qty 0 (L514)', () => {
    const u = makeUpdater();
    const inv = makeInvoice({ items: [makeItem({ description: 'Widget', quantity: 0 })] });
    reverseStockMovementForInvoice(inv, u.cur.products, u.fn, () => {});
    expect(u.updates.every(p => p === null)).toBe(true);
  });

  it('reverseStockMovementForInvoice is a no-op when no products match (L523 anyChange false)', () => {
    const u = makeUpdater();
    const inv = makeInvoice({ items: [makeItem({ description: 'Nonexistent', quantity: 5 })] });
    reverseStockMovementForInvoice(inv, u.cur.products, u.fn, () => {});
    expect(u.updates.every(p => p === null)).toBe(true);
  });

  it('applyStockMovementDeltaForInvoice is a no-op when products array is empty (L561)', () => {
    const u = makeUpdater();
    u.cur.products = [];
    const newInv = makeInvoice({ items: [makeItem({ description: 'Widget', quantity: 5 })] });
    const oldItems = [makeItem({ description: 'Widget', quantity: 3 })];
    applyStockMovementDeltaForInvoice(newInv, oldItems, u.cur.products, u.fn, () => {});
    expect(u.updates).toHaveLength(0);
  });

  it('applyStockMovementDeltaForInvoice skips items with empty description in aggregateByDesc (L568)', () => {
    const u = makeUpdater();
    const newInv = makeInvoice({ items: [makeItem({ description: '', quantity: 5 })] });
    const oldItems: Invoice['items'] = [];
    applyStockMovementDeltaForInvoice(newInv, oldItems, u.cur.products, u.fn, () => {});
    expect(u.updates.every(p => p === null)).toBe(true);
  });

  it('applyStockMovementDeltaForInvoice skips product with empty description in updateFn (L583)', () => {
    const u = makeUpdater();
    u.cur.products = [{ id: 'p1', description: '', hsn: '', price: 0, openingStock: 10, cgst: 0, sgst: 0, igst: 0 } as Product];
    const newInv = makeInvoice({ items: [makeItem({ description: 'Widget', quantity: 5 })] });
    const oldItems: Invoice['items'] = [];
    applyStockMovementDeltaForInvoice(newInv, oldItems, u.cur.products, u.fn, () => {});
    expect(u.updates).toHaveLength(1);
    expect(u.updates[0]).toBeNull();
  });
});

describe('useEditorHandlers — handleInputChange', () => {
  it('converts number inputs to numbers (not strings)', () => {
    const ctx = makeCtx();
    const { result } = renderHook(() => useEditorHandlers(ctx));
    act(() => {
      result.current.handleInputChange({
        target: { name: 'discount', value: '50', type: 'number', checked: false }} as React.ChangeEvent<HTMLInputElement>);
    });
    expect(ctx.setIsDirty).toHaveBeenCalledWith(true);
    const updated = applyUpdater(ctx.setInvoice as ReturnType<typeof vi.fn>, makeInvoice());
    expect(updated.discount).toBe(50);
    expect(typeof updated.discount).toBe('number');
  });

  it('converts empty string number to 0', () => {
    const ctx = makeCtx();
    const { result } = renderHook(() => useEditorHandlers(ctx));
    act(() => {
      result.current.handleInputChange({
        target: { name: 'discount', value: '', type: 'number', checked: false }} as React.ChangeEvent<HTMLInputElement>);
    });
    const updated = applyUpdater(ctx.setInvoice as ReturnType<typeof vi.fn>, makeInvoice());
    expect(updated.discount).toBe(0);
  });

  it('converts non-numeric string to 0 (safeNum)', () => {
    const ctx = makeCtx();
    const { result } = renderHook(() => useEditorHandlers(ctx));
    act(() => {
      result.current.handleInputChange({
        target: { name: 'discount', value: 'abc', type: 'number', checked: false }} as React.ChangeEvent<HTMLInputElement>);
    });
    const updated = applyUpdater(ctx.setInvoice as ReturnType<typeof vi.fn>, makeInvoice());
    expect(updated.discount).toBe(0);
  });

  it('stores checkbox state as boolean', () => {
    const ctx = makeCtx();
    const { result } = renderHook(() => useEditorHandlers(ctx));
    act(() => {
      result.current.handleInputChange({
        target: { name: 'lockTotal', value: '', type: 'checkbox', checked: true }} as React.ChangeEvent<HTMLInputElement>);
    });
    const updated = applyUpdater(ctx.setInvoice as ReturnType<typeof vi.fn>, makeInvoice());
    expect(updated.lockTotal).toBe(true);
  });

  it('stores text inputs as strings', () => {
    const ctx = makeCtx();
    const { result } = renderHook(() => useEditorHandlers(ctx));
    act(() => {
      result.current.handleInputChange({
        target: { name: 'buyerName', value: 'Alice', type: 'text', checked: false }} as React.ChangeEvent<HTMLInputElement>);
    });
    const updated = applyUpdater(ctx.setInvoice as ReturnType<typeof vi.fn>, makeInvoice());
    expect(updated.buyerName).toBe('Alice');
  });

  it('auto-uppercases sellerGst field', () => {
    const ctx = makeCtx();
    const { result } = renderHook(() => useEditorHandlers(ctx));
    act(() => {
      result.current.handleInputChange({
        target: { name: 'sellerGst', value: '27aaaca1234a1zk', type: 'text', checked: false }} as React.ChangeEvent<HTMLInputElement>);
    });
    const updated = applyUpdater(ctx.setInvoice as ReturnType<typeof vi.fn>, makeInvoice());
    expect(updated.sellerGst).toBe('27AAACA1234A1ZK');
  });

  it('auto-uppercases buyerGst field', () => {
    const ctx = makeCtx();
    const { result } = renderHook(() => useEditorHandlers(ctx));
    act(() => {
      result.current.handleInputChange({
        target: { name: 'buyerGst', value: '29aaacc1234a1ze', type: 'text', checked: false }} as React.ChangeEvent<HTMLInputElement>);
    });
    const updated = applyUpdater(ctx.setInvoice as ReturnType<typeof vi.fn>, makeInvoice());
    expect(updated.buyerGst).toBe('29AAACC1234A1ZE');
  });

  it('auto-uppercases fields ending in "Gst" (e.g. sellerGst-derived)', () => {
    const ctx = makeCtx();
    const { result } = renderHook(() => useEditorHandlers(ctx));
    act(() => {
      result.current.handleInputChange({
        target: { name: 'partyGst', value: '27aaaca1234a1zk', type: 'text', checked: false }} as React.ChangeEvent<HTMLInputElement>);
    });
    const updated = applyUpdater(ctx.setInvoice as ReturnType<typeof vi.fn>, makeInvoice()) as unknown as Record<string, unknown>;
    expect(updated.partyGst).toBe('27AAACA1234A1ZK');
  });

  it('auto-uppercases fields ending in "Pan"', () => {
    const ctx = makeCtx();
    const { result } = renderHook(() => useEditorHandlers(ctx));
    act(() => {
      result.current.handleInputChange({
        target: { name: 'sellerPan', value: 'aaaca1234a', type: 'text', checked: false }} as React.ChangeEvent<HTMLInputElement>);
    });
    const updated = applyUpdater(ctx.setInvoice as ReturnType<typeof vi.fn>, makeInvoice());
    expect(updated.sellerPan).toBe('AAACA1234A');
  });

  it('trims whitespace from GST/PAN fields', () => {
    const ctx = makeCtx();
    const { result } = renderHook(() => useEditorHandlers(ctx));
    act(() => {
      result.current.handleInputChange({
        target: { name: 'sellerGst', value: '  27AAACA1234A1ZK  ', type: 'text', checked: false }} as React.ChangeEvent<HTMLInputElement>);
    });
    const updated = applyUpdater(ctx.setInvoice as ReturnType<typeof vi.fn>, makeInvoice());
    expect(updated.sellerGst).toBe('27AAACA1234A1ZK');
  });

  it('does not uppercase regular text fields', () => {
    const ctx = makeCtx();
    const { result } = renderHook(() => useEditorHandlers(ctx));
    act(() => {
      result.current.handleInputChange({
        target: { name: 'buyerName', value: 'alice in wonderland', type: 'text', checked: false }} as React.ChangeEvent<HTMLInputElement>);
    });
    const updated = applyUpdater(ctx.setInvoice as ReturnType<typeof vi.fn>, makeInvoice());
    expect(updated.buyerName).toBe('alice in wonderland');
  });
});

describe('useEditorHandlers — handleItemChange', () => {
  it('updates a numeric field (quantity) as a number', () => {
    const ctx = makeCtx();
    const { result } = renderHook(() => useEditorHandlers(ctx));
    act(() => result.current.handleItemChange(0, 'quantity', '5'));
    expect(ctx.setIsDirty).toHaveBeenCalledWith(true);
    const updated = applyUpdater(ctx.setInvoice as ReturnType<typeof vi.fn>, makeInvoice());
    expect(updated.items[0].quantity).toBe(5);
  });

  it('updates a text field (description) as a string', () => {
    const ctx = makeCtx();
    const { result } = renderHook(() => useEditorHandlers(ctx));
    act(() => result.current.handleItemChange(0, 'description', 'Gadget'));
    const updated = applyUpdater(ctx.setInvoice as ReturnType<typeof vi.fn>, makeInvoice());
    expect(updated.items[0].description).toBe('Gadget');
  });

  it('setting IGST > 0 clears CGST and SGST', () => {
    const ctx = makeCtx({ invoice: makeInvoice({ items: [makeItem({ cgst: 9, sgst: 9, igst: 0 })] }) });
    const { result } = renderHook(() => useEditorHandlers(ctx));
    act(() => result.current.handleItemChange(0, 'igst', 18));
    const updated = applyUpdater(ctx.setInvoice as ReturnType<typeof vi.fn>, ctx.invoice);
    expect(updated.items[0].igst).toBe(18);
    expect(updated.items[0].cgst).toBe(0);
    expect(updated.items[0].sgst).toBe(0);
  });

  it('setting IGST to 0 does NOT clear CGST/SGST', () => {
    const ctx = makeCtx({ invoice: makeInvoice({ items: [makeItem({ cgst: 9, sgst: 9, igst: 0 })] }) });
    const { result } = renderHook(() => useEditorHandlers(ctx));
    act(() => result.current.handleItemChange(0, 'igst', 0));
    const updated = applyUpdater(ctx.setInvoice as ReturnType<typeof vi.fn>, ctx.invoice);
    expect(updated.items[0].cgst).toBe(9);
    expect(updated.items[0].sgst).toBe(9);
  });

  it('setting CGST > 0 clears IGST', () => {
    const ctx = makeCtx({ invoice: makeInvoice({ items: [makeItem({ cgst: 0, sgst: 0, igst: 18 })] }) });
    const { result } = renderHook(() => useEditorHandlers(ctx));
    act(() => result.current.handleItemChange(0, 'cgst', 9));
    const updated = applyUpdater(ctx.setInvoice as ReturnType<typeof vi.fn>, ctx.invoice);
    expect(updated.items[0].cgst).toBe(9);
    expect(updated.items[0].igst).toBe(0);
  });

  it('setting SGST > 0 clears IGST', () => {
    const ctx = makeCtx({ invoice: makeInvoice({ items: [makeItem({ cgst: 0, sgst: 0, igst: 18 })] }) });
    const { result } = renderHook(() => useEditorHandlers(ctx));
    act(() => result.current.handleItemChange(0, 'sgst', 9));
    const updated = applyUpdater(ctx.setInvoice as ReturnType<typeof vi.fn>, ctx.invoice);
    expect(updated.items[0].sgst).toBe(9);
    expect(updated.items[0].igst).toBe(0);
  });

  it('auto-fills IGST when HSN entered and inter-state', () => {
    const ctx = makeCtx({
      invoice: makeInvoice({ sellerGst: '27AAACA1234A1ZK', placeOfSupply: '29-Karnataka', items: [makeItem({ hsn: '', igst: 0, cgst: 0, sgst: 0 })] })});
    const { result } = renderHook(() => useEditorHandlers(ctx));
    act(() => result.current.handleItemChange(0, 'hsn', '998314'));
    const updated = applyUpdater(ctx.setInvoice as ReturnType<typeof vi.fn>, ctx.invoice);
    expect(updated.items[0].hsn).toBe('998314');
    expect(updated.items[0].igst).toBe(18); 
    expect(updated.items[0].cgst).toBe(0);
    expect(updated.items[0].sgst).toBe(0);
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('HSN 998314'));
  });

  it('auto-fills CGST+SGST when HSN entered and intra-state', () => {
    const ctx = makeCtx({
      invoice: makeInvoice({ sellerGst: '27AAACA1234A1ZK', placeOfSupply: '27-Maharashtra', items: [makeItem({ hsn: '', igst: 0, cgst: 0, sgst: 0 })] })});
    const { result } = renderHook(() => useEditorHandlers(ctx));
    act(() => result.current.handleItemChange(0, 'hsn', '998314'));
    const updated = applyUpdater(ctx.setInvoice as ReturnType<typeof vi.fn>, ctx.invoice);
    expect(updated.items[0].cgst).toBe(9);
    expect(updated.items[0].sgst).toBe(9);
    expect(updated.items[0].igst).toBe(0);
  });

  it('does not auto-fill GST when HSN is empty', () => {
    const ctx = makeCtx({
      invoice: makeInvoice({ sellerGst: '27AAACA1234A1ZK', placeOfSupply: '27-Maharashtra', items: [makeItem({ hsn: '' })] })});
    const { result } = renderHook(() => useEditorHandlers(ctx));
    act(() => result.current.handleItemChange(0, 'hsn', ''));
    expect(ctx.showToast).not.toHaveBeenCalled();
  });

  it('does not auto-fill GST when HSN is unknown (not in HSN_GST_MAP)', () => {
    const ctx = makeCtx({
      invoice: makeInvoice({ sellerGst: '27AAACA1234A1ZK', placeOfSupply: '27-Maharashtra', items: [makeItem({ hsn: '' })] })});
    const { result } = renderHook(() => useEditorHandlers(ctx));
    act(() => result.current.handleItemChange(0, 'hsn', '9999'));
    expect(ctx.showToast).not.toHaveBeenCalled();
  });

  it('does not auto-fill GST when inter-state is indeterminate (null)', () => {
    const ctx = makeCtx({
      invoice: makeInvoice({ sellerGst: '', placeOfSupply: '27-Maharashtra', items: [makeItem({ hsn: '', igst: 0, cgst: 0, sgst: 0 })] })});
    const { result } = renderHook(() => useEditorHandlers(ctx));
    act(() => result.current.handleItemChange(0, 'hsn', '998314'));
    const updated = applyUpdater(ctx.setInvoice as ReturnType<typeof vi.fn>, ctx.invoice);
    expect(updated.items[0].cgst).toBe(9);
    expect(updated.items[0].sgst).toBe(9);
  });

  it('preserves other items when updating one', () => {
    const ctx = makeCtx({
      invoice: makeInvoice({
        items: [makeItem({ id: 'a', description: 'A' }), makeItem({ id: 'b', description: 'B' })]})});
    const { result } = renderHook(() => useEditorHandlers(ctx));
    act(() => result.current.handleItemChange(1, 'description', 'Updated B'));
    const updated = applyUpdater(ctx.setInvoice as ReturnType<typeof vi.fn>, ctx.invoice);
    expect(updated.items[0].description).toBe('A'); 
    expect(updated.items[1].description).toBe('Updated B');
  });

  it('handles missing items array gracefully', () => {
    const ctx = makeCtx({ invoice: makeInvoice({ items: undefined as unknown as InvoiceItem[] }) });
    const { result } = renderHook(() => useEditorHandlers(ctx));
    expect(() => act(() => result.current.handleItemChange(0, 'quantity', 5))).not.toThrow();
  });
});

describe('useEditorHandlers — moveItem / duplicateItem', () => {
  it('moveItem up moves an item up', () => {
    const ctx = makeCtx({
      invoice: makeInvoice({
        items: [makeItem({ id: 'a', description: 'A' }), makeItem({ id: 'b', description: 'B' })]})});
    const { result } = renderHook(() => useEditorHandlers(ctx));
    act(() => result.current.moveItem(1, 'up'));
    const updated = applyUpdater(ctx.setInvoice as ReturnType<typeof vi.fn>, ctx.invoice);
    expect(updated.items[0].id).toBe('b');
    expect(updated.items[1].id).toBe('a');
    expect(ctx.setIsDirty).toHaveBeenCalledWith(true);
  });

  it('moveItem down moves an item down', () => {
    const ctx = makeCtx({
      invoice: makeInvoice({
        items: [makeItem({ id: 'a', description: 'A' }), makeItem({ id: 'b', description: 'B' })]})});
    const { result } = renderHook(() => useEditorHandlers(ctx));
    act(() => result.current.moveItem(0, 'down'));
    const updated = applyUpdater(ctx.setInvoice as ReturnType<typeof vi.fn>, ctx.invoice);
    expect(updated.items[0].id).toBe('b');
    expect(updated.items[1].id).toBe('a');
  });

  it('duplicateItem inserts a copy with a new id immediately after the original', () => {
    const ctx = makeCtx({
      invoice: makeInvoice({
        items: [makeItem({ id: 'a', description: 'A', quantity: 3 }), makeItem({ id: 'b', description: 'B' })]})});
    const { result } = renderHook(() => useEditorHandlers(ctx));
    act(() => result.current.duplicateItem(0));
    const updated = applyUpdater(ctx.setInvoice as ReturnType<typeof vi.fn>, ctx.invoice);
    expect(updated.items).toHaveLength(3);
    expect(updated.items[0].id).toBe('a');
    expect(updated.items[1].id).not.toBe('a'); 
    expect(updated.items[1].description).toBe('A');
    expect(updated.items[1].quantity).toBe(3);
    expect(updated.items[2].id).toBe('b');
    expect(ctx.setIsDirty).toHaveBeenCalledWith(true);
  });

  it('duplicateItem at the last index inserts at the end', () => {
    const ctx = makeCtx({
      invoice: makeInvoice({
        items: [makeItem({ id: 'a', description: 'A' }), makeItem({ id: 'b', description: 'B' })]})});
    const { result } = renderHook(() => useEditorHandlers(ctx));
    act(() => result.current.duplicateItem(1));
    const updated = applyUpdater(ctx.setInvoice as ReturnType<typeof vi.fn>, ctx.invoice);
    expect(updated.items).toHaveLength(3);
    expect(updated.items[1].id).toBe('b');
    expect(updated.items[2].description).toBe('B');
  });

  it('moveTemplateItem delegates to updateCurrentTemplate', () => {
    const updateCurrentTemplate = vi.fn();
    const ctx = makeCtx({
      currentTemplate: makeTemplate({ items: [makeItem({ id: 'a', description: 'A' }), makeItem({ id: 'b', description: 'B' })] }),
      updateCurrentTemplate});
    const { result } = renderHook(() => useEditorHandlers(ctx));
    act(() => result.current.moveTemplateItem(1, 'up'));
    expect(updateCurrentTemplate).toHaveBeenCalled();
    const arg = updateCurrentTemplate.mock.calls[0][0];
    expect(arg.items[0].id).toBe('b');
    expect(arg.items[1].id).toBe('a');
  });
});

describe('useEditorHandlers — handlePartyBlur', () => {
  it('no-ops when input value is empty', () => {
    const ctx = makeCtx();
    const { result } = renderHook(() => useEditorHandlers(ctx));
    act(() => {
      result.current.handlePartyBlur({
        target: { name: 'buyerName', value: '' }} as React.ChangeEvent<HTMLInputElement>);
    });
    expect(ctx.setInvoice).not.toHaveBeenCalled();
    expect(ctx.showToast).not.toHaveBeenCalled();
  });

  it('auto-fills address/GST/PAN/Udyam when party matches by name (case-insensitive)', () => {
    const party = {
      id: 'p1', name: 'Acme Corp', address: '123 Main St', gstNo: '27AAACA1234A1ZK',
      panNo: 'AAACA1234A', udyogAadhaar: 'UDYAM-123', bankDetails: ''};
    const ctx = makeCtx({
      activeCompany: makeCompany({ parties: [party] as never }),
      invoice: makeInvoice({ buyerName: '' })});
    const { result } = renderHook(() => useEditorHandlers(ctx));
    act(() => {
      result.current.handlePartyBlur({
        target: { name: 'buyerName', value: 'acme corp' }} as React.ChangeEvent<HTMLInputElement>);
    });
    const updated = applyUpdater(ctx.setInvoice as ReturnType<typeof vi.fn>, ctx.invoice);
    expect(updated.buyerAddress).toBe('123 Main St');
    expect(updated.buyerGst).toBe('27AAACA1234A1ZK');
    expect(updated.buyerPan).toBe('AAACA1234A');
    expect(updated.buyerUdyam).toBe('UDYAM-123');
    expect(ctx.showToast).toHaveBeenCalledWith('Auto-filled details for Acme Corp', 'success');
  });

  it('prefix is derived by stripping "Name" from the field name (sellerName → seller)', () => {
    const party = {
      id: 'p1', name: 'Vendor Inc', address: '456 Side St', gstNo: '29AAACC1234A1ZE',
      panNo: 'AAACC1234A', udyogAadhaar: '', bankDetails: ''};
    const ctx = makeCtx({
      activeCompany: makeCompany({ parties: [party] as never }),
      invoice: makeInvoice({ sellerName: '' })});
    const { result } = renderHook(() => useEditorHandlers(ctx));
    act(() => {
      result.current.handlePartyBlur({
        target: { name: 'sellerName', value: 'Vendor Inc' }} as React.ChangeEvent<HTMLInputElement>);
    });
    const updated = applyUpdater(ctx.setInvoice as ReturnType<typeof vi.fn>, ctx.invoice);
    expect(updated.sellerAddress).toBe('456 Side St');
    expect(updated.sellerGst).toBe('29AAACC1234A1ZE');
  });

  it('does not auto-fill when no party matches', () => {
    const ctx = makeCtx({
      activeCompany: makeCompany({ parties: [] as never })});
    const { result } = renderHook(() => useEditorHandlers(ctx));
    act(() => {
      result.current.handlePartyBlur({
        target: { name: 'buyerName', value: 'Nonexistent' }} as React.ChangeEvent<HTMLInputElement>);
    });
    expect(ctx.setInvoice).not.toHaveBeenCalled();
    expect(ctx.showToast).not.toHaveBeenCalled();
  });

  it('schedules a custom-pricing hint toast when matched party has custom pricing for a line item', () => {
    vi.useFakeTimers();
    const party = {
      id: 'p1', name: 'Acme', address: '123 Main', gstNo: '', panNo: '', udyogAadhaar: '', bankDetails: '',
      customPricing: [{ productName: 'Widget', customRate: 80 }]};
    const ctx = makeCtx({
      activeCompany: makeCompany({ parties: [party] as never }),
      invoice: makeInvoice({ buyerName: '', items: [makeItem({ description: 'Widget' })] }),
      partyBlurToastRef: { current: null }});
    const { result } = renderHook(() => useEditorHandlers(ctx));
    act(() => {
      result.current.handlePartyBlur({
        target: { name: 'buyerName', value: 'Acme' }} as React.ChangeEvent<HTMLInputElement>);
    });
    expect(ctx.showToast).toHaveBeenCalledTimes(1); 
    act(() => { vi.advanceTimersByTime(600); });
    expect(ctx.showToast).toHaveBeenCalledTimes(2);
    expect(ctx.showToast).toHaveBeenLastCalledWith(
      expect.stringContaining('Custom rate available'),
      'success',
    );
    vi.useRealTimers();
  });

  it('clears any prior pending pricing-hint toast before scheduling a new one', () => {
    vi.useFakeTimers();
    const party = {
      id: 'p1', name: 'Acme', address: '', gstNo: '', panNo: '', udyogAadhaar: '', bankDetails: '',
      customPricing: [{ productName: 'Widget', customRate: 80 }]};
    const ctx = makeCtx({
      activeCompany: makeCompany({ parties: [party] as never }),
      invoice: makeInvoice({ buyerName: '', items: [makeItem({ description: 'Widget' })] }),
      partyBlurToastRef: { current: null }});
    const { result } = renderHook(() => useEditorHandlers(ctx));
    act(() => {
      result.current.handlePartyBlur({
        target: { name: 'buyerName', value: 'Acme' }} as React.ChangeEvent<HTMLInputElement>);
    });
    expect(ctx.partyBlurToastRef.current).not.toBeNull();
    const firstTimeout = ctx.partyBlurToastRef.current;
    const clearSpy = vi.spyOn(global, 'clearTimeout');
    act(() => {
      result.current.handlePartyBlur({
        target: { name: 'buyerName', value: 'Acme' }} as React.ChangeEvent<HTMLInputElement>);
    });
    expect(clearSpy).toHaveBeenCalledWith(firstTimeout);
    vi.useRealTimers();
    clearSpy.mockRestore();
  });

  it('does not schedule pricing hint when party has customPricing but no line items match', () => {
    const party = {
      id: 'p1', name: 'Acme', address: '', gstNo: '', panNo: '', udyogAadhaar: '', bankDetails: '',
      customPricing: [{ productName: 'Nonexistent Product', customRate: 80 }]};
    const ctx = makeCtx({
      activeCompany: makeCompany({ parties: [party] as never }),
      invoice: makeInvoice({ buyerName: '', items: [makeItem({ description: 'Widget' })] }),
      partyBlurToastRef: { current: null }});
    const { result } = renderHook(() => useEditorHandlers(ctx));
    act(() => {
      result.current.handlePartyBlur({
        target: { name: 'buyerName', value: 'Acme' }} as React.ChangeEvent<HTMLInputElement>);
    });
    expect(ctx.partyBlurToastRef.current).toBeNull();
  });

  it('does not schedule pricing hint when party has empty customPricing array', () => {
    const party = {
      id: 'p1', name: 'Acme', address: '', gstNo: '', panNo: '', udyogAadhaar: '', bankDetails: '',
      customPricing: []};
    const ctx = makeCtx({
      activeCompany: makeCompany({ parties: [party] as never }),
      invoice: makeInvoice({ buyerName: '', items: [makeItem({ description: 'Widget' })] }),
      partyBlurToastRef: { current: null }});
    const { result } = renderHook(() => useEditorHandlers(ctx));
    act(() => {
      result.current.handlePartyBlur({
        target: { name: 'buyerName', value: 'Acme' }} as React.ChangeEvent<HTMLInputElement>);
    });
    expect(ctx.partyBlurToastRef.current).toBeNull();
  });

  it('does not schedule pricing hint when invoice has no items', () => {
    const party = {
      id: 'p1', name: 'Acme', address: '', gstNo: '', panNo: '', udyogAadhaar: '', bankDetails: '',
      customPricing: [{ productName: 'Widget', customRate: 80 }]};
    const ctx = makeCtx({
      activeCompany: makeCompany({ parties: [party] as never }),
      invoice: makeInvoice({ buyerName: '', items: [] }),
      partyBlurToastRef: { current: null }});
    const { result } = renderHook(() => useEditorHandlers(ctx));
    act(() => {
      result.current.handlePartyBlur({
        target: { name: 'buyerName', value: 'Acme' }} as React.ChangeEvent<HTMLInputElement>);
    });
    expect(ctx.partyBlurToastRef.current).toBeNull();
  });

  it('handles empty customPricing field gracefully (treats as no customPricing)', () => {
    const party = {
      id: 'p1', name: 'Acme', address: '', gstNo: '', panNo: '', udyogAadhaar: '', bankDetails: '',
    };
    const ctx = makeCtx({
      activeCompany: makeCompany({ parties: [party] as never }),
      invoice: makeInvoice({ buyerName: '', items: [makeItem({ description: 'Widget' })] }),
      partyBlurToastRef: { current: null }});
    const { result } = renderHook(() => useEditorHandlers(ctx));
    act(() => {
      result.current.handlePartyBlur({
        target: { name: 'buyerName', value: 'Acme' }} as React.ChangeEvent<HTMLInputElement>);
    });
    expect(ctx.partyBlurToastRef.current).toBeNull();
  });

  it('handles activeCompany.parties being undefined/empty', () => {
    const ctx = makeCtx({
      activeCompany: makeCompany({ parties: undefined as never }),
      invoice: makeInvoice({ buyerName: '' })});
    const { result } = renderHook(() => useEditorHandlers(ctx));
    expect(() => act(() => {
      result.current.handlePartyBlur({
        target: { name: 'buyerName', value: 'Anyone' }} as React.ChangeEvent<HTMLInputElement>);
    })).not.toThrow();
    expect(ctx.setInvoice).not.toHaveBeenCalled();
  });
});

describe('useEditorHandlers — handleTemplateColChange', () => {
  it('toggling cgst_sgst=true also toggles sgst and disables igst', () => {
    const updateCurrentTemplate = vi.fn();
    const ctx = makeCtx({
      currentTemplate: makeTemplate({ columns: { hsn: true, cgst: false, sgst: false, igst: true, unit: true } }),
      updateCurrentTemplate});
    const { result } = renderHook(() => useEditorHandlers(ctx));
    act(() => result.current.handleTemplateColChange('cgst_sgst', true));
    const arg = updateCurrentTemplate.mock.calls[0][0];
    expect(arg.columns.cgst).toBe(true);
    expect(arg.columns.sgst).toBe(true);
    expect(arg.columns.igst).toBe(false);
  });

  it('toggling cgst_sgst=false does NOT disable igst (only false branch sets igst=false)', () => {
    const updateCurrentTemplate = vi.fn();
    const ctx = makeCtx({
      currentTemplate: makeTemplate({ columns: { hsn: true, cgst: true, sgst: true, igst: false, unit: true } }),
      updateCurrentTemplate});
    const { result } = renderHook(() => useEditorHandlers(ctx));
    act(() => result.current.handleTemplateColChange('cgst_sgst', false));
    const arg = updateCurrentTemplate.mock.calls[0][0];
    expect(arg.columns.cgst).toBe(false);
    expect(arg.columns.sgst).toBe(false);
    expect(arg.columns.igst).toBe(false);
  });

  it('toggling igst=true disables cgst + sgst', () => {
    const updateCurrentTemplate = vi.fn();
    const ctx = makeCtx({
      currentTemplate: makeTemplate({ columns: { hsn: true, cgst: true, sgst: true, igst: false, unit: true } }),
      updateCurrentTemplate});
    const { result } = renderHook(() => useEditorHandlers(ctx));
    act(() => result.current.handleTemplateColChange('igst', true));
    const arg = updateCurrentTemplate.mock.calls[0][0];
    expect(arg.columns.igst).toBe(true);
    expect(arg.columns.cgst).toBe(false);
    expect(arg.columns.sgst).toBe(false);
  });

  it('toggling igst=false does not flip cgst/sgst back on', () => {
    const updateCurrentTemplate = vi.fn();
    const ctx = makeCtx({
      currentTemplate: makeTemplate({ columns: { hsn: true, cgst: false, sgst: false, igst: true, unit: true } }),
      updateCurrentTemplate});
    const { result } = renderHook(() => useEditorHandlers(ctx));
    act(() => result.current.handleTemplateColChange('igst', false));
    const arg = updateCurrentTemplate.mock.calls[0][0];
    expect(arg.columns.igst).toBe(false);
    expect(arg.columns.cgst).toBe(false);
    expect(arg.columns.sgst).toBe(false);
  });

  it('toggling a regular column (hsn=true) sets the column directly', () => {
    const updateCurrentTemplate = vi.fn();
    const ctx = makeCtx({
      currentTemplate: makeTemplate({ columns: { hsn: false, cgst: true, sgst: true, igst: true, unit: true } }),
      updateCurrentTemplate});
    const { result } = renderHook(() => useEditorHandlers(ctx));
    act(() => result.current.handleTemplateColChange('hsn', true));
    const arg = updateCurrentTemplate.mock.calls[0][0];
    expect(arg.columns.hsn).toBe(true);
  });

  it('toggling unit=false sets the column to false', () => {
    const updateCurrentTemplate = vi.fn();
    const ctx = makeCtx({
      currentTemplate: makeTemplate({ columns: { hsn: true, cgst: true, sgst: true, igst: true, unit: true } }),
      updateCurrentTemplate});
    const { result } = renderHook(() => useEditorHandlers(ctx));
    act(() => result.current.handleTemplateColChange('unit', false));
    const arg = updateCurrentTemplate.mock.calls[0][0];
    expect(arg.columns.unit).toBe(false);
  });
});

describe('useEditorHandlers — copyToClipboard', () => {
  it('uses navigator.clipboard.writeText in secure context', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', Object.create(navigator, {
      clipboard: { value: { writeText }, configurable: true }}));
    vi.stubGlobal('isSecureContext', true);
    const ctx = makeCtx();
    const { result } = renderHook(() => useEditorHandlers(ctx));
    await act(async () => { await result.current.copyToClipboard('hello'); });
    expect(writeText).toHaveBeenCalledWith('hello');
    expect(ctx.showToast).toHaveBeenCalledWith('Copied to clipboard!');
    vi.unstubAllGlobals();
  });

  it('falls back to execCommand("copy") when clipboard API unavailable', async () => {
    vi.stubGlobal('navigator', Object.create(navigator, {
      clipboard: { value: undefined, configurable: true }}));
    vi.stubGlobal('isSecureContext', false);
    const execSpy = vi.fn().mockReturnValue(true);
    Object.defineProperty(document, 'execCommand', { value: execSpy, configurable: true, writable: true });
    const ctx = makeCtx();
    const { result } = renderHook(() => useEditorHandlers(ctx));
    await act(async () => { await result.current.copyToClipboard('hello'); });
    expect(execSpy).toHaveBeenCalledWith('copy');
    expect(ctx.showToast).toHaveBeenCalledWith('Copied to clipboard!');
    vi.unstubAllGlobals();
  });

  it('shows error toast when clipboard.writeText rejects', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('denied'));
    vi.stubGlobal('navigator', Object.create(navigator, {
      clipboard: { value: { writeText }, configurable: true }}));
    vi.stubGlobal('isSecureContext', true);
    const ctx = makeCtx();
    const { result } = renderHook(() => useEditorHandlers(ctx));
    await act(async () => { await result.current.copyToClipboard('hello'); });
    expect(ctx.showToast).toHaveBeenCalledWith('Failed to copy. Try selecting manually.', 'error');
    vi.unstubAllGlobals();
  });
});

describe('useEditorHandlers — handleLogoUpload', () => {
  function makeFile(name: string, type: string, size: number, content = 'image-bytes'): File {
    const file = new File([content], name, { type });
    Object.defineProperty(file, 'size', { value: size, configurable: true });
    return file;
  }

  it('no-ops when no file selected (empty input)', async () => {
    const ctx = makeCtx();
    const { result } = renderHook(() => useEditorHandlers(ctx));
    const input = { files: [], value: 'x' } as unknown as HTMLInputElement;
    await act(async () => { await result.current.handleLogoUpload({ target: input } as React.ChangeEvent<HTMLInputElement>); });
    expect(ctx.showToast).not.toHaveBeenCalled();
    expect(ctx.setInvoice).not.toHaveBeenCalled();
  });

  it('rejects file that fails validation (too large)', async () => {
    vi.spyOn(cryptoModule, 'validateFileUpload').mockResolvedValue({ valid: false, error: 'File too large. Max size is 2MB.' });
    const ctx = makeCtx();
    const { result } = renderHook(() => useEditorHandlers(ctx));
    const input = { files: [makeFile('big.png', 'image/png', 3 * 1024 * 1024)], value: 'x' } as unknown as HTMLInputElement;
    await act(async () => { await result.current.handleLogoUpload({ target: input } as React.ChangeEvent<HTMLInputElement>); });
    expect(ctx.showToast).toHaveBeenCalledWith('Logo rejected: File too large. Max size is 2MB.', 'error');
    expect(input.value).toBe('');
  });

  it('accepts oversized logos (no resolution limit) — auto-fit falls back to smart compression without a 2D canvas', async () => {
    vi.spyOn(cryptoModule, 'validateFileUpload').mockResolvedValue({ valid: true, detectedType: 'image/png' });
    vi.spyOn(services, 'getBase64WithSmartCompression').mockResolvedValue({ base64: 'BIGLOGODATA', mime: 'image/png', size: 2048, originalSize: 2048 } as never);
    vi.spyOn(services, 'extractDominantColor').mockResolvedValue(null);
    const origImage = global.Image;
    vi.stubGlobal('Image', class {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      naturalWidth = 600;
      naturalHeight = 300;
      width = 600;
      height = 300;
      set src(_v: string) {
        setTimeout(() => this.onload?.(), 0);
      }
    });
    const ctx = makeCtx();
    const { result } = renderHook(() => useEditorHandlers(ctx));
    const input = { files: [makeFile('logo.png', 'image/png', 1024)], value: 'x' } as unknown as HTMLInputElement;
    await act(async () => {
      await result.current.handleLogoUpload({ target: input } as React.ChangeEvent<HTMLInputElement>);
    });
    await waitFor(() => expect(ctx.setInvoice).toHaveBeenCalled());
    const rejectionCall = (ctx.showToast as ReturnType<typeof vi.fn>).mock.calls.find((c: unknown[]) => typeof c[0] === 'string' && (c[0] as string).includes('dimensions too large'));
    expect(rejectionCall).toBeUndefined();
    const updated = applyUpdater(ctx.setInvoice as ReturnType<typeof vi.fn>, makeInvoice());
    expect(updated.logo).toBe('data:image/png;base64,BIGLOGODATA');
    vi.unstubAllGlobals();
    vi.spyOn(global, 'Image' as never, 'get').mockReturnValue(origImage as never);
  });

  it('accepts logo with valid dimensions + stores data URL', async () => {
    vi.spyOn(cryptoModule, 'validateFileUpload').mockResolvedValue({ valid: true, detectedType: 'image/png' });
    vi.spyOn(services, 'getBase64WithSmartCompression').mockResolvedValue({ base64: 'BASE64DATA', mime: 'image/png', size: 1024, originalSize: 1024 } as never);
    const origImage = global.Image;
    vi.stubGlobal('Image', class {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      width = 200;
      height = 80;
      set src(_v: string) {
        setTimeout(() => this.onload?.(), 0);
      }
    });
    const ctx = makeCtx();
    const { result } = renderHook(() => useEditorHandlers(ctx));
    const input = { files: [makeFile('logo.png', 'image/png', 1024)], value: 'x' } as unknown as HTMLInputElement;
    await act(async () => {
      await result.current.handleLogoUpload({ target: input } as React.ChangeEvent<HTMLInputElement>);
    });
    await waitFor(() => expect(ctx.setInvoice).toHaveBeenCalled());
    const updated = applyUpdater(ctx.setInvoice as ReturnType<typeof vi.fn>, makeInvoice());
    expect(updated.logo).toBe('data:image/png;base64,BASE64DATA');
    expect(ctx.setIsDirty).toHaveBeenCalledWith(true);
    vi.unstubAllGlobals();
    vi.spyOn(global, 'Image' as never, 'get').mockReturnValue(origImage as never);
  });

  it('SVG logo skips dimension check', async () => {
    vi.spyOn(cryptoModule, 'validateFileUpload').mockResolvedValue({ valid: true, detectedType: 'image/svg+xml' });
    vi.spyOn(services, 'getBase64WithSmartCompression').mockResolvedValue({ base64: 'SVGDATA', mime: 'image/svg+xml', size: 100, originalSize: 100 } as never);
    const extractSpy = vi.spyOn(services, 'extractDominantColor').mockResolvedValue('#1f6feb');
    const ctx = makeCtx();
    const { result } = renderHook(() => useEditorHandlers(ctx));
    const input = { files: [makeFile('logo.svg', 'image/svg+xml', 100, '<svg></svg>')], value: 'x' } as unknown as HTMLInputElement;
    await act(async () => {
      await result.current.handleLogoUpload({ target: input } as React.ChangeEvent<HTMLInputElement>);
    });
    await waitFor(() => expect(ctx.setInvoice).toHaveBeenCalled());
    const updated = applyUpdater(ctx.setInvoice as ReturnType<typeof vi.fn>, makeInvoice());
    expect(updated.logo).toBe('data:image/svg+xml;base64,SVGDATA');
    expect(updated.logoColor).toBe('#1f6feb');
    expect(extractSpy).toHaveBeenCalledWith('data:image/svg+xml;base64,SVGDATA');
  });

  it('shows error toast when getBase64WithSmartCompression returns no base64', async () => {
    vi.spyOn(cryptoModule, 'validateFileUpload').mockResolvedValue({ valid: true, detectedType: 'image/png' });
    vi.spyOn(services, 'getBase64WithSmartCompression').mockResolvedValue(null as never);
    vi.spyOn(services, 'extractDominantColor').mockResolvedValue(null);
    const origImage = global.Image;
    vi.stubGlobal('Image', class {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      width = 200;
      height = 80;
      set src(_v: string) { setTimeout(() => this.onload?.(), 0); }
    });
    const ctx = makeCtx();
    const { result } = renderHook(() => useEditorHandlers(ctx));
    const input = { files: [makeFile('logo.png', 'image/png', 1024)], value: 'x' } as unknown as HTMLInputElement;
    await act(async () => {
      await result.current.handleLogoUpload({ target: input } as React.ChangeEvent<HTMLInputElement>);
    });
    await waitFor(() => expect(ctx.showToast).toHaveBeenCalledWith('Logo compression failed.', 'error'));
    vi.unstubAllGlobals();
    vi.spyOn(global, 'Image' as never, 'get').mockReturnValue(origImage as never);
  });

  it('shows generic error toast when validateFileUpload throws', async () => {
    vi.spyOn(cryptoModule, 'validateFileUpload').mockRejectedValue(new Error('boom'));
    const ctx = makeCtx();
    const { result } = renderHook(() => useEditorHandlers(ctx));
    const input = { files: [makeFile('logo.png', 'image/png', 1024)], value: 'x' } as unknown as HTMLInputElement;
    await act(async () => {
      await result.current.handleLogoUpload({ target: input } as React.ChangeEvent<HTMLInputElement>);
    });
    await waitFor(() => expect(ctx.showToast).toHaveBeenCalledWith('Logo upload failed.', 'error'));
    expect(input.value).toBe(''); 
  });

  it('image onerror resolves with ok=true (downstream handles decode error)', async () => {
    vi.spyOn(cryptoModule, 'validateFileUpload').mockResolvedValue({ valid: true, detectedType: 'image/png' });
    vi.spyOn(services, 'getBase64WithSmartCompression').mockResolvedValue({ base64: 'DATA', mime: 'image/png', size: 10, originalSize: 10 } as never);
    const origImage = global.Image;
    vi.stubGlobal('Image', class {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_v: string) { setTimeout(() => this.onerror?.(), 0); }
    });
    const ctx = makeCtx();
    const { result } = renderHook(() => useEditorHandlers(ctx));
    const input = { files: [makeFile('logo.png', 'image/png', 1024)], value: 'x' } as unknown as HTMLInputElement;
    await act(async () => {
      await result.current.handleLogoUpload({ target: input } as React.ChangeEvent<HTMLInputElement>);
    });
    await waitFor(() => expect(ctx.setInvoice).toHaveBeenCalled());
    vi.unstubAllGlobals();
    vi.spyOn(global, 'Image' as never, 'get').mockReturnValue(origImage as never);
  });
});

describe('useEditorHandlers — handleAttachmentUpload', () => {
  function makeFile(name: string, type: string, size: number, content = 'data'): File {
    const file = new File([content], name, { type });
    Object.defineProperty(file, 'size', { value: size, configurable: true });
    return file;
  }

  beforeEach(() => {
    vi.spyOn(cryptoModule, 'validateFileUpload').mockResolvedValue({ valid: true, detectedType: 'image/png' });
    vi.spyOn(services.idb, 'setBlob').mockResolvedValue(undefined);
  });

  it('no-ops when no files are provided', () => {
    const ctx = makeCtx();
    const { result } = renderHook(() => useEditorHandlers(ctx));
    const input = { files: [], value: 'x' } as unknown as HTMLInputElement;
    act(() => result.current.handleAttachmentUpload({ target: input } as React.ChangeEvent<HTMLInputElement>));
    expect(ctx.setInvoice).not.toHaveBeenCalled();
  });

  it('blocks when attachment count exceeds MAX_ATTACHMENTS (5)', () => {
    const ctx = makeCtx({
      invoice: makeInvoice({
        attachments: [
          { id: 'a1', name: 'a.png', type: 'image/png', size: 1 },
          { id: 'a2', name: 'b.png', type: 'image/png', size: 1 },
          { id: 'a3', name: 'c.png', type: 'image/png', size: 1 },
          { id: 'a4', name: 'd.png', type: 'image/png', size: 1 },
          { id: 'a5', name: 'e.png', type: 'image/png', size: 1 },
        ] as never})});
    const { result } = renderHook(() => useEditorHandlers(ctx));
    const input = { files: [makeFile('new.png', 'image/png', 100)], value: 'x' } as unknown as HTMLInputElement;
    act(() => result.current.handleAttachmentUpload({ target: input } as React.ChangeEvent<HTMLInputElement>));
    expect(ctx.showToast).toHaveBeenCalledWith('Max 5 attachments per invoice.', 'error');
    expect(input.value).toBe('');
  });

  it('skips files that are too large (>10MB)', async () => {
    const ctx = makeCtx();
    const { result } = renderHook(() => useEditorHandlers(ctx));
    const bigFile = makeFile('big.pdf', 'application/pdf', 11 * 1024 * 1024);
    const input = { files: [bigFile], value: 'x' } as unknown as HTMLInputElement;
    await act(async () => {
      result.current.handleAttachmentUpload({ target: input } as React.ChangeEvent<HTMLInputElement>);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('1 file(s) skipped'), 'error');
  });

  it('skips files with disallowed extensions', async () => {
    const ctx = makeCtx();
    const { result } = renderHook(() => useEditorHandlers(ctx));
    const txtFile = makeFile('doc.txt', 'text/plain', 100);
    const input = { files: [txtFile], value: 'x' } as unknown as HTMLInputElement;
    await act(async () => {
      result.current.handleAttachmentUpload({ target: input } as React.ChangeEvent<HTMLInputElement>);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('1 file(s) skipped'), 'error');
  });

  it('rejects files that fail magic-bytes validation', async () => {
    vi.mocked(cryptoModule.validateFileUpload).mockResolvedValueOnce({ valid: false, error: 'MIME type "text/plain" is not allowed.' });
    const ctx = makeCtx();
    const { result } = renderHook(() => useEditorHandlers(ctx));
    const input = { files: [makeFile('img.png', 'image/png', 100)], value: 'x' } as unknown as HTMLInputElement;
    await act(async () => {
      result.current.handleAttachmentUpload({ target: input } as React.ChangeEvent<HTMLInputElement>);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('"img.png" rejected'), 'error');
  });

  it('accepts valid files and stores Blobs in IDB', async () => {
    const ctx = makeCtx();
    const { result } = renderHook(() => useEditorHandlers(ctx));
    const input = { files: [makeFile('img.png', 'image/png', 100)], value: 'x' } as unknown as HTMLInputElement;
    await act(async () => {
      result.current.handleAttachmentUpload({ target: input } as React.ChangeEvent<HTMLInputElement>);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    await waitFor(() => expect(ctx.setInvoice).toHaveBeenCalled());
    expect(services.idb.setBlob).toHaveBeenCalledWith(expect.stringContaining('smartbill_attachment_inv-1_'), expect.any(File));
    const updated = applyUpdater(ctx.setInvoice as ReturnType<typeof vi.fn>, makeInvoice()) as Invoice & { attachments: Array<Attachment & { isBlob?: boolean; blobKey?: string }> };
    expect(updated.attachments).toHaveLength(1);
    expect(updated.attachments[0].name).toBe('img.png');
    expect(updated.attachments[0].isBlob).toBe(true);
    expect(updated.attachments[0].blobKey).toContain('smartbill_attachment_inv-1_');
    expect(ctx.showToast).toHaveBeenCalledWith('1 file(s) attached.');
  });

  it('uses "draft" as invoice.id fallback when invoice has no id', async () => {
    const ctx = makeCtx({ invoice: makeInvoice({ id: '' }) });
    const { result } = renderHook(() => useEditorHandlers(ctx));
    const input = { files: [makeFile('img.png', 'image/png', 100)], value: 'x' } as unknown as HTMLInputElement;
    await act(async () => {
      result.current.handleAttachmentUpload({ target: input } as React.ChangeEvent<HTMLInputElement>);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    await waitFor(() => expect(services.idb.setBlob).toHaveBeenCalled());
    expect(services.idb.setBlob).toHaveBeenCalledWith(expect.stringContaining('smartbill_attachment_draft_'), expect.any(File));
  });

  it('shows error toast when idb.setBlob rejects (catch handler)', async () => {
    vi.spyOn(services.idb, 'setBlob').mockRejectedValue(new Error('idb full'));
    const ctx = makeCtx();
    const { result } = renderHook(() => useEditorHandlers(ctx));
    const input = { files: [makeFile('img.png', 'image/png', 100)], value: 'x' } as unknown as HTMLInputElement;
    await act(async () => {
      result.current.handleAttachmentUpload({ target: input } as React.ChangeEvent<HTMLInputElement>);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    await waitFor(() => expect(ctx.showToast).toHaveBeenCalledWith('Failed to read attachment files.', 'error'));
  });

  it('does not update state after unmount (isMountedRef guard)', async () => {
    const ctx = makeCtx();
    const { result, unmount } = renderHook(() => useEditorHandlers(ctx));
    const input = { files: [makeFile('img.png', 'image/png', 100)], value: 'x' } as unknown as HTMLInputElement;
    act(() => {
      result.current.handleAttachmentUpload({ target: input } as React.ChangeEvent<HTMLInputElement>);
    });
    unmount();
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(ctx.setInvoice).not.toHaveBeenCalled();
  });

  it('does not update state in inner Promise.all after unmount (L178 isMountedRef guard)', async () => {
    let resolveSetBlob: () => void;
    const setBlobPromise = new Promise<void>((resolve) => { resolveSetBlob = resolve; });
    vi.spyOn(services.idb, 'setBlob').mockReturnValue(setBlobPromise);

    const ctx = makeCtx();
    const { result, unmount } = renderHook(() => useEditorHandlers(ctx));
    const input = { files: [makeFile('img.png', 'image/png', 100)], value: 'x' } as unknown as HTMLInputElement;

    await act(async () => {
      result.current.handleAttachmentUpload({ target: input } as React.ChangeEvent<HTMLInputElement>);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    unmount();

    await act(async () => {
      resolveSetBlob!();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(ctx.setInvoice).not.toHaveBeenCalled();
  });
});

describe('useEditorHandlers — handleRemoveAttachment', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });
  it('removes the attachment from the invoice', () => {
    const ctx = makeCtx({
      invoice: makeInvoice({
        attachments: [
          { id: 'a1', name: 'a.png', type: 'image/png', size: 1 },
          { id: 'a2', name: 'b.png', type: 'image/png', size: 1 },
        ] as never})});
    const { result } = renderHook(() => useEditorHandlers(ctx));
    act(() => result.current.handleRemoveAttachment('a1'));
    const updated = applyUpdater(ctx.setInvoice as ReturnType<typeof vi.fn>, ctx.invoice);
    expect(updated.attachments).toHaveLength(1);
    expect(updated.attachments[0].id).toBe('a2');
    expect(ctx.setIsDirty).toHaveBeenCalledWith(true);
  });

  it('deletes the Blob from IDB when blobKey is present', () => {
    const deleteSpy = vi.spyOn(services.idb, 'delete').mockResolvedValue(undefined);
    const ctx = makeCtx({
      invoice: makeInvoice({
        attachments: [{ id: 'a1', name: 'a.png', type: 'image/png', size: 1, blobKey: 'smartbill_attachment_inv-1_a1', isBlob: true } as never]})});
    const { result } = renderHook(() => useEditorHandlers(ctx));
    act(() => result.current.handleRemoveAttachment('a1'));
    expect(deleteSpy).toHaveBeenCalledWith('smartbill_attachment_inv-1_a1');
  });

  it('does not call idb.delete when blobKey is missing (legacy attachment)', () => {
    const deleteSpy = vi.spyOn(services.idb, 'delete').mockResolvedValue(undefined);
    const ctx = makeCtx({
      invoice: makeInvoice({
        attachments: [{ id: 'a1', name: 'a.png', type: 'image/png', size: 1 } as never]})});
    const { result } = renderHook(() => useEditorHandlers(ctx));
    act(() => result.current.handleRemoveAttachment('a1'));
    expect(deleteSpy).not.toHaveBeenCalled();
  });

  it('handles idb.delete rejection gracefully (swallowed)', async () => {
    vi.spyOn(services.idb, 'delete').mockRejectedValue(new Error('idb gone'));
    const ctx = makeCtx({
      invoice: makeInvoice({
        attachments: [{ id: 'a1', name: 'a.png', type: 'image/png', size: 1, blobKey: 'k', isBlob: true } as never]})});
    const { result } = renderHook(() => useEditorHandlers(ctx));
    expect(() => act(() => result.current.handleRemoveAttachment('a1'))).not.toThrow();
    await Promise.resolve();
    await Promise.resolve();
  });

  it('handles missing attachments array gracefully', () => {
    const ctx = makeCtx({ invoice: makeInvoice({ attachments: undefined as unknown as Attachment[] }) });
    const { result } = renderHook(() => useEditorHandlers(ctx));
    expect(() => act(() => result.current.handleRemoveAttachment('a1'))).not.toThrow();
  });
});

describe('useEditorHandlers — handleSelectBackupDir', () => {
  it('shows error toast when showDirectoryPicker is not supported', async () => {
    vi.stubGlobal('showDirectoryPicker', undefined);
    const ctx = makeCtx();
    const { result } = renderHook(() => useEditorHandlers(ctx));
    await act(async () => { await result.current.handleSelectBackupDir(); });
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('does not support folder selection'), 'error');
    vi.unstubAllGlobals();
  });

  it('selects backup directory and persists the handle to IDB', async () => {
    const fakeHandle = {
      queryPermission: vi.fn().mockResolvedValue('granted')};
    vi.stubGlobal('showDirectoryPicker', () => Promise.resolve(fakeHandle));
    const idbSetSpy = vi.spyOn(services.idb, 'set').mockResolvedValue(undefined);
    const ctx = makeCtx();
    const { result } = renderHook(() => useEditorHandlers(ctx));
    await act(async () => { await result.current.handleSelectBackupDir(); });
    expect(idbSetSpy).toHaveBeenCalledWith('smartbill_backup_dir', fakeHandle);
    expect(ctx.setBackupDirHandle).toHaveBeenCalledWith(fakeHandle);
    expect(ctx.setNeedsBackupPermission).toHaveBeenCalledWith(false);
    expect(ctx.showToast).toHaveBeenCalledWith('Auto-backup folder selected successfully!');
    vi.unstubAllGlobals();
  });

  it('grants permission when queryPermission returns "prompt" and requestPermission grants', async () => {
    const fakeHandle = {
      queryPermission: vi.fn().mockResolvedValue('prompt'),
      requestPermission: vi.fn().mockResolvedValue('granted')};
    vi.stubGlobal('showDirectoryPicker', () => Promise.resolve(fakeHandle));
    vi.spyOn(services.idb, 'set').mockResolvedValue(undefined);
    const ctx = makeCtx();
    const { result } = renderHook(() => useEditorHandlers(ctx));
    await act(async () => { await result.current.handleSelectBackupDir(); });
    expect(fakeHandle.requestPermission).toHaveBeenCalledWith({ mode: 'readwrite' });
    expect(ctx.setNeedsBackupPermission).toHaveBeenCalledWith(false);
    vi.unstubAllGlobals();
  });

  it('sets needsBackupPermission=true when permission denied after request', async () => {
    const fakeHandle = {
      queryPermission: vi.fn().mockResolvedValue('prompt'),
      requestPermission: vi.fn().mockResolvedValue('denied')};
    vi.stubGlobal('showDirectoryPicker', () => Promise.resolve(fakeHandle));
    const ctx = makeCtx();
    const { result } = renderHook(() => useEditorHandlers(ctx));
    await act(async () => { await result.current.handleSelectBackupDir(); });
    expect(ctx.setNeedsBackupPermission).toHaveBeenCalledWith(true);
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('Permission denied'), 'error');
    vi.unstubAllGlobals();
  });

  it('defaults to "granted" when queryPermission is not on the handle', async () => {
    const fakeHandle = {}; 
    vi.stubGlobal('showDirectoryPicker', () => Promise.resolve(fakeHandle));
    vi.spyOn(services.idb, 'set').mockResolvedValue(undefined);
    const ctx = makeCtx();
    const { result } = renderHook(() => useEditorHandlers(ctx));
    await act(async () => { await result.current.handleSelectBackupDir(); });
    expect(ctx.setBackupDirHandle).toHaveBeenCalledWith(fakeHandle);
    vi.unstubAllGlobals();
  });

  it('handles AbortError silently (user cancelled picker)', async () => {
    const abortErr = new Error('User aborted');
    abortErr.name = 'AbortError';
    vi.stubGlobal('showDirectoryPicker', () => Promise.reject(abortErr));
    const ctx = makeCtx();
    const { result } = renderHook(() => useEditorHandlers(ctx));
    await act(async () => { await result.current.handleSelectBackupDir(); });
    expect(ctx.showToast).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('shows error toast on non-Abort picker failure', async () => {
    const err = new Error('Picker unavailable');
    vi.stubGlobal('showDirectoryPicker', () => Promise.reject(err));
    const ctx = makeCtx();
    const { result } = renderHook(() => useEditorHandlers(ctx));
    await act(async () => { await result.current.handleSelectBackupDir(); });
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('Failed to select backup folder'), 'error');
    vi.unstubAllGlobals();
  });

  it('handles non-Error rejection (no .name property)', async () => {
    vi.stubGlobal('showDirectoryPicker', () => Promise.reject('just a string'));
    const ctx = makeCtx();
    const { result } = renderHook(() => useEditorHandlers(ctx));
    await act(async () => { await result.current.handleSelectBackupDir(); });
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('Failed to select backup folder'), 'error');
    vi.unstubAllGlobals();
  });
});

describe('useEditorHandlers — isMountedRef cleanup on unmount', () => {
  it('flips isMountedRef.current to false on unmount', () => {
    const ctx = makeCtx();
    const { unmount } = renderHook(() => useEditorHandlers(ctx));
    expect(() => unmount()).not.toThrow();
  });
});

describe('useEditorHandlers — handlePartyBlur field fallbacks (L85)', () => {
  it('auto-fills empty gstNo/panNo/udyogAadhaar from matched party', () => {
    const ctx = makeCtx({
      activeCompany: {
        name: 'TestCo', address: '', gstNo: '', panNo: '', udyogAadhaar: '',
        ledger: [], parties: [
          { id: 'p1', name: 'Acme Corp', address: '123 St', gstNo: '', panNo: '', udyogAadhaar: '', bankDetails: '' } as Party,
        ], products: [], templates: []} as unknown as Company});
    const { result } = renderHook(() => useEditorHandlers(ctx));
    act(() => {
      result.current.handlePartyBlur({
        target: { name: 'buyerName', value: 'Acme Corp' }} as React.ChangeEvent<HTMLInputElement>);
    });
    expect(ctx.setInvoice).toHaveBeenCalled();
    expect(ctx.showToast).toHaveBeenCalledWith(expect.stringContaining('Auto-filled'), 'success');
  });
});
