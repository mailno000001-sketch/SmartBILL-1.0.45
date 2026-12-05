import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import {
  useStockMovementOnSave,
  reverseStockMovement,
} from '@/components/smartbill/panels/editor/useStockMovementOnSave';
import {
  applyStockMovementForInvoice,
  applyStockMovementDeltaForInvoice,
  reverseStockMovementForInvoice,
} from '@/components/smartbill/editorHandlers';
import type { Invoice, InvoiceItem, Product } from '@/types';
import type { EditorCompany } from '@/components/smartbill/panels/editor/editorTypes';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function makeItem(overrides: Partial<InvoiceItem> = {}): InvoiceItem {
  return {
    id: 'i1', description: 'Widget', hsn: '998314', quantity: 2, unit: 'Nos',
    price: 100, cgst: 0, sgst: 0, igst: 0,
    ...overrides,
  } as unknown as InvoiceItem;
}

function makeInvoice(overrides: Partial<Invoice> = {}): Invoice {
  return {
    id: 'inv-1',
    transactionType: 'sale',
    invoiceNumber: 'INV-001',
    sellerGst: '', sellerName: 'Acme', sellerAddress: '', sellerPan: '', sellerUdyam: '',
    buyerName: 'Buyer', buyerAddress: '', buyerGst: '', buyerPan: '', buyerUdyam: '',
    poNumber: '', placeOfSupply: '', modeOfTransport: '', vehicleNo: '', ewayBillNo: '',
    reverseCharge: 'No', currency: 'INR', date: '2025-04-15', dueDate: '',
    items: [makeItem()],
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

function makeProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: 'p1', description: 'Widget', hsn: '998314', price: 100,
    cgst: 0, sgst: 0, igst: 0, openingStock: 10,
    category: 'goods', wastagePercent: 0, baseUnit: 'Nos', conversionFactor: 1,
    ...overrides,
  } as unknown as Product;
}

function makeCompany(products: Product[], ledger: Invoice[] = []): EditorCompany {
  return {
    id: 'c1', name: 'Acme', gstNo: '', panNo: '', udyogAadhaar: '',
    address: '', bankDetails: '', defaultNotes: '', terms: '',
    logo: null, ledger, parties: [], products, templates: [],
  } as unknown as EditorCompany;
}

describe('useStockMovementOnSave — applyStockMovementForInvoice (CREATE)', () => {
  it('decrements stock on a sale invoice', () => {
    const updateFn = vi.fn((cb: (_cur: { products: Product[] }) => Partial<{ products: Product[] }> | null) => cb({ products: [makeProduct({ openingStock: 10 })] }));
    const showToast = vi.fn();
    const invoice = makeInvoice({
      transactionType: 'sale',
      items: [makeItem({ description: 'Widget', quantity: 3 })],
    });
    applyStockMovementForInvoice(invoice, [makeProduct({ openingStock: 10 })], updateFn, showToast);
    const cb = updateFn.mock.calls[0][0];
    const result = cb({ products: [makeProduct({ openingStock: 10 })] }) as { products: Product[] } | null;
    expect(result?.products?.[0]).toBeDefined();
    expect((result!.products[0] as Product & { currentStock?: number }).currentStock).toBe(7);
  });

  it('increments stock on a purchase invoice', () => {
    const updateFn = vi.fn();
    const showToast = vi.fn();
    const invoice = makeInvoice({
      transactionType: 'purchase',
      items: [makeItem({ description: 'Widget', quantity: 5 })],
    });
    applyStockMovementForInvoice(invoice, [makeProduct({ openingStock: 10 })], updateFn, showToast);
    const cb = updateFn.mock.calls[0][0];
    const result = cb({ products: [makeProduct({ openingStock: 10 })] });
    expect((result.products[0] as Product & { currentStock?: number }).currentStock).toBe(15);
  });

  it('is a no-op when transactionType is non-stock-bearing (quotation)', () => {
    const updateFn = vi.fn();
    const showToast = vi.fn();
    const invoice = makeInvoice({
      transactionType: 'quotation',
      items: [makeItem({ description: 'Widget', quantity: 5 })],
    });
    applyStockMovementForInvoice(invoice, [makeProduct({ openingStock: 10 })], updateFn, showToast);
    expect(updateFn).not.toHaveBeenCalled();
  });

  it('is a no-op when items is empty', () => {
    const updateFn = vi.fn();
    const showToast = vi.fn();
    const invoice = makeInvoice({ items: [] });
    applyStockMovementForInvoice(invoice, [makeProduct({ openingStock: 10 })], updateFn, showToast);
    expect(updateFn).not.toHaveBeenCalled();
  });

  it('is a no-op when products is empty', () => {
    const updateFn = vi.fn();
    const showToast = vi.fn();
    const invoice = makeInvoice({ items: [makeItem({ quantity: 5 })] });
    applyStockMovementForInvoice(invoice, [], updateFn, showToast);
    expect(updateFn).not.toHaveBeenCalled();
  });

  it('warns on low stock but still applies the decrement', () => {
    const product = makeProduct({ openingStock: 5 });
    const updateFn = vi.fn((cb: (_cur: { products: Product[] }) => Partial<{ products: Product[] }> | null) => cb({ products: [product] }));
    const showToast = vi.fn();
    const invoice = makeInvoice({
      transactionType: 'sale',
      items: [makeItem({ description: 'Widget', quantity: 20 })],
    });
    applyStockMovementForInvoice(invoice, [product], updateFn, showToast);
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('Stock warning'), 'warning');
    const result = updateFn.mock.results[0].value as { products: Product[] };
    expect((result.products[0] as Product & { currentStock?: number }).currentStock).toBe(-15);
  });

  it('matches products case-insensitively by description (trimmed)', () => {
    const updateFn = vi.fn();
    const showToast = vi.fn();
    const invoice = makeInvoice({
      transactionType: 'sale',
      items: [makeItem({ description: '  widget  ', quantity: 3 })],
    });
    applyStockMovementForInvoice(invoice, [makeProduct({ description: 'Widget', openingStock: 10 })], updateFn, showToast);
    const cb = updateFn.mock.calls[0][0];
    const result = cb({ products: [makeProduct({ description: 'Widget', openingStock: 10 })] });
    expect((result.products[0] as Product & { currentStock?: number }).currentStock).toBe(7);
  });
});

describe('useStockMovementOnSave — reverseStockMovementForInvoice (DELETE)', () => {
  it('increments stock when reversing a sale (decrement reversal)', () => {
    const updateFn = vi.fn();
    const showToast = vi.fn();
    const invoice = makeInvoice({
      transactionType: 'sale',
      items: [makeItem({ description: 'Widget', quantity: 3 })],
    });
    reverseStockMovementForInvoice(invoice, [makeProduct({ openingStock: 7 })], updateFn, showToast);
    const cb = updateFn.mock.calls[0][0];
    const result = cb({ products: [makeProduct({ openingStock: 7 })] });
    expect((result.products[0] as Product & { currentStock?: number }).currentStock).toBe(10);
  });

  it('decrements stock when reversing a purchase (increment reversal)', () => {
    const updateFn = vi.fn();
    const showToast = vi.fn();
    const invoice = makeInvoice({
      transactionType: 'purchase',
      items: [makeItem({ description: 'Widget', quantity: 5 })],
    });
    reverseStockMovementForInvoice(invoice, [makeProduct({ openingStock: 15 })], updateFn, showToast);
    const cb = updateFn.mock.calls[0][0];
    const result = cb({ products: [makeProduct({ openingStock: 15 })] });
    expect((result.products[0] as Product & { currentStock?: number }).currentStock).toBe(10);
  });

  it('is a no-op for non-stock transactionTypes', () => {
    const updateFn = vi.fn();
    const showToast = vi.fn();
    const invoice = makeInvoice({
      transactionType: 'quotation',
      items: [makeItem({ description: 'Widget', quantity: 3 })],
    });
    reverseStockMovementForInvoice(invoice, [makeProduct({ openingStock: 10 })], updateFn, showToast);
    expect(updateFn).not.toHaveBeenCalled();
  });

  it('uses currentStock when present (prefers over openingStock)', () => {
    const updateFn = vi.fn();
    const showToast = vi.fn();
    const invoice = makeInvoice({
      transactionType: 'sale',
      items: [makeItem({ description: 'Widget', quantity: 3 })],
    });
    const product = makeProduct({ openingStock: 100, currentStock: 5 } as Partial<Product>);
    reverseStockMovementForInvoice(invoice, [product], updateFn, showToast);
    const cb = updateFn.mock.calls[0][0];
    const result = cb({ products: [product] });
    expect((result.products[0] as Product & { currentStock?: number }).currentStock).toBe(8); 
  });
});

describe('useStockMovementOnSave — applyStockMovementDeltaForInvoice (EDIT)', () => {
  it('applies only the delta (newQty − oldQty) on edit', () => {
    const updateFn = vi.fn();
    const showToast = vi.fn();
    const oldItems = [makeItem({ description: 'Widget', quantity: 5 })];
    const newInvoice = makeInvoice({
      transactionType: 'sale',
      items: [makeItem({ description: 'Widget', quantity: 8 })],
    });
    applyStockMovementDeltaForInvoice(newInvoice, oldItems, [makeProduct({ openingStock: 10 })], updateFn, showToast);
    const cb = updateFn.mock.calls[0][0];
    const result = cb({ products: [makeProduct({ openingStock: 10 })] });
    expect((result.products[0] as Product & { currentStock?: number }).currentStock).toBe(7);
  });

  it('no-op when newItems and oldItems are both empty', () => {
    const updateFn = vi.fn();
    const showToast = vi.fn();
    const newInvoice = makeInvoice({ items: [] });
    applyStockMovementDeltaForInvoice(newInvoice, [], [makeProduct({ openingStock: 10 })], updateFn, showToast);
    expect(updateFn).not.toHaveBeenCalled();
  });

  it('handles qty decrease (delta negative → sale increments stock)', () => {
    const updateFn = vi.fn();
    const showToast = vi.fn();
    const oldItems = [makeItem({ description: 'Widget', quantity: 8 })];
    const newInvoice = makeInvoice({
      transactionType: 'sale',
      items: [makeItem({ description: 'Widget', quantity: 3 })],
    });
    applyStockMovementDeltaForInvoice(newInvoice, oldItems, [makeProduct({ openingStock: 2 })], updateFn, showToast);
    const cb = updateFn.mock.calls[0][0];
    const result = cb({ products: [makeProduct({ openingStock: 2 })] });
    expect((result.products[0] as Product & { currentStock?: number }).currentStock).toBe(7);
  });

  it('treats added items as full decrement', () => {
    const updateFn = vi.fn();
    const showToast = vi.fn();
    const newInvoice = makeInvoice({
      transactionType: 'sale',
      items: [makeItem({ description: 'Widget', quantity: 4 })],
    });
    applyStockMovementDeltaForInvoice(newInvoice, [], [makeProduct({ openingStock: 10 })], updateFn, showToast);
    const cb = updateFn.mock.calls[0][0];
    const result = cb({ products: [makeProduct({ openingStock: 10 })] });
    expect((result.products[0] as Product & { currentStock?: number }).currentStock).toBe(6); 
  });

  it('treats removed items as full increment', () => {
    const updateFn = vi.fn();
    const showToast = vi.fn();
    const oldItems = [makeItem({ description: 'Widget', quantity: 4 })];
    const newInvoice = makeInvoice({
      transactionType: 'sale',
      items: [],
    });
    applyStockMovementDeltaForInvoice(newInvoice, oldItems, [makeProduct({ openingStock: 6 })], updateFn, showToast);
    const cb = updateFn.mock.calls[0][0];
    const result = cb({ products: [makeProduct({ openingStock: 6 })] });
    expect((result.products[0] as Product & { currentStock?: number }).currentStock).toBe(10);
  });
});

describe('useStockMovementOnSave — hook integration', () => {
  it('applies full stock movement on a CREATE (isSaving false→true→false with new id)', () => {
    const showToast = vi.fn();
    const product = makeProduct({ openingStock: 10 });
    const company = makeCompany([product]);
    const updateActiveCompanyFn = vi.fn((cb: (_cur: EditorCompany) => Partial<EditorCompany> | null) => {
      return cb(company);
    });
    const invoiceId = 'inv-new-1';
    const { rerender } = renderHook(
      ({ isSaving, ledger }) =>
        useStockMovementOnSave(isSaving, invoiceId, { ...company, ledger }, updateActiveCompanyFn as never, showToast),
      { initialProps: { isSaving: false, ledger: [] as Invoice[] } },
    );
    rerender({ isSaving: true, ledger: [] });
    const savedInvoice = makeInvoice({ id: 'inv-new-1', transactionType: 'sale', items: [makeItem({ description: 'Widget', quantity: 3 })] });
    rerender({ isSaving: false, ledger: [savedInvoice] });
    expect(updateActiveCompanyFn).toHaveBeenCalled();
    const cb = updateActiveCompanyFn.mock.calls[0][0];
    const result = cb(company) as { products: Product[] };
    expect((result.products[0] as Product & { currentStock?: number }).currentStock).toBe(7);
  });

  it('applies only delta on EDIT (existing invoice id already in ledger)', () => {
    const showToast = vi.fn();
    const product = makeProduct({ openingStock: 10 });
    const existingInv = makeInvoice({
      id: 'inv-exist-1', transactionType: 'sale',
      items: [makeItem({ description: 'Widget', quantity: 5 })],
    });
    const company = makeCompany([product], [existingInv]);
    const updateActiveCompanyFn = vi.fn((cb: (_cur: EditorCompany) => Partial<EditorCompany> | null) => cb(company));
    const { rerender } = renderHook(
      ({ isSaving, ledger }) =>
        useStockMovementOnSave(isSaving, 'inv-exist-1', { ...company, ledger }, updateActiveCompanyFn as never, showToast),
      { initialProps: { isSaving: false, ledger: [existingInv] } },
    );
    rerender({ isSaving: true, ledger: [existingInv] });
    const updatedInv = { ...existingInv, items: [makeItem({ description: 'Widget', quantity: 8 })] };
    rerender({ isSaving: false, ledger: [updatedInv] });
    expect(updateActiveCompanyFn).toHaveBeenCalled();
    const cb = updateActiveCompanyFn.mock.calls[0][0];
    const result = cb(company) as { products: Product[] };
    expect((result.products[0] as Product & { currentStock?: number }).currentStock).toBe(7);
  });

  it('does not apply stock movement if transactionType is non-stock-bearing', () => {
    const showToast = vi.fn();
    const product = makeProduct({ openingStock: 10 });
    const company = makeCompany([product]);
    const updateActiveCompanyFn = vi.fn();
    const { rerender } = renderHook(
      ({ isSaving, ledger }) =>
        useStockMovementOnSave(isSaving, 'inv-q1', { ...company, ledger }, updateActiveCompanyFn as never, showToast),
      { initialProps: { isSaving: false, ledger: [] as Invoice[] } },
    );
    rerender({ isSaving: true, ledger: [] });
    const quotationInv = makeInvoice({
      id: 'inv-q1', transactionType: 'quotation',
      items: [makeItem({ description: 'Widget', quantity: 3 })],
    });
    rerender({ isSaving: false, ledger: [quotationInv] });
    expect(updateActiveCompanyFn).not.toHaveBeenCalled();
  });

  it('does not double-apply on re-render when appliedStockForInvoiceIdRef matches', () => {
    const showToast = vi.fn();
    const product = makeProduct({ openingStock: 10 });
    const savedInvoice = makeInvoice({
      id: 'inv-once', transactionType: 'sale',
      items: [makeItem({ description: 'Widget', quantity: 3 })],
    });
    const company = makeCompany([product], [savedInvoice]);
    const updateActiveCompanyFn = vi.fn((cb: (_cur: EditorCompany) => Partial<EditorCompany> | null) => cb(company));
    const { rerender } = renderHook(
      ({ isSaving, ledger }) =>
        useStockMovementOnSave(isSaving, 'inv-once', { ...company, ledger }, updateActiveCompanyFn as never, showToast),
      { initialProps: { isSaving: false, ledger: [] as Invoice[] } },
    );
    rerender({ isSaving: true, ledger: [] });
    rerender({ isSaving: false, ledger: [savedInvoice] });
    const firstCallCount = updateActiveCompanyFn.mock.calls.length;
    rerender({ isSaving: false, ledger: [savedInvoice] });
    expect(updateActiveCompanyFn.mock.calls.length).toBe(firstCallCount);
  });

  it('resets the applied-tracking ref when invoiceId changes', () => {
    const showToast = vi.fn();
    const product = makeProduct({ openingStock: 10 });
    const company = makeCompany([product]);
    const updateActiveCompanyFn = vi.fn((cb: (_cur: EditorCompany) => Partial<EditorCompany> | null) => cb(company));
    const { rerender } = renderHook(
      ({ isSaving, invoiceId, ledger }) =>
        useStockMovementOnSave(isSaving, invoiceId, { ...company, ledger }, updateActiveCompanyFn as never, showToast),
      {
        initialProps: {
          isSaving: false,
          invoiceId: 'inv-A',
          ledger: [] as Invoice[],
        },
      },
    );
    rerender({ isSaving: true, invoiceId: 'inv-A', ledger: [] });
    const invA = makeInvoice({ id: 'inv-A', transactionType: 'sale', items: [makeItem({ description: 'Widget', quantity: 2 })] });
    rerender({ isSaving: false, invoiceId: 'inv-A', ledger: [invA] });
    const callsAfterA = updateActiveCompanyFn.mock.calls.length;
    const invB = makeInvoice({ id: 'inv-B', transactionType: 'sale', items: [makeItem({ description: 'Widget', quantity: 4 })] });
    rerender({ isSaving: true, invoiceId: 'inv-B', ledger: [invB] });
    rerender({ isSaving: false, invoiceId: 'inv-B', ledger: [invB] });
    expect(updateActiveCompanyFn.mock.calls.length).toBeGreaterThan(callsAfterA);
  });
});

describe('reverseStockMovement — wrapper', () => {
  it('is a no-op when updateActiveCompanyFn is undefined', () => {
    const showToast = vi.fn();
    const invoice = makeInvoice({ transactionType: 'sale', items: [makeItem({ quantity: 3 })] });
    const company = makeCompany([makeProduct({ openingStock: 10 })]);
    reverseStockMovement(invoice, company, undefined as never, showToast);
    expect(showToast).not.toHaveBeenCalled();
  });

  it('is a no-op when activeCompany is undefined', () => {
    const showToast = vi.fn();
    const updateFn = vi.fn();
    const invoice = makeInvoice({ transactionType: 'sale', items: [makeItem({ quantity: 3 })] });
    reverseStockMovement(invoice, undefined, updateFn as never, showToast);
    expect(updateFn).not.toHaveBeenCalled();
  });

  it('delegates to reverseStockMovementForInvoice for a sale', () => {
    const showToast = vi.fn();
    const spy = vi.spyOn({ reverseStockMovementForInvoice }, 'reverseStockMovementForInvoice');
    spy.mockRestore();
    const updateActiveCompanyFn = vi.fn((cb: (_cur: { products: Product[] }) => Partial<{ products: Product[] }> | null) => cb({ products: [makeProduct({ openingStock: 7 })] }));
    const invoice = makeInvoice({ transactionType: 'sale', items: [makeItem({ description: 'Widget', quantity: 3 })] });
    const company = makeCompany([makeProduct({ openingStock: 7 })]);
    reverseStockMovement(invoice, company, updateActiveCompanyFn as never, showToast);
    expect(updateActiveCompanyFn).toHaveBeenCalled();
  });
});
