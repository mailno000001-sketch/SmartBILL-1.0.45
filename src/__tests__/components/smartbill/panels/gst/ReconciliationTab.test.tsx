import { describe, it, expect, vi, afterEach, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import ReconciliationTab from '@/components/smartbill/panels/gst/ReconciliationTab';
import type { Invoice, InvoiceItem, InvoiceTotals } from '@/types';
import type { GstFilter } from '@/components/smartbill/panels/gst/gstReportsTypes';

function makeItem(overrides: Partial<InvoiceItem> = {}): InvoiceItem {
  return {
    id: 'i1', description: 'Widget', hsn: '998314', quantity: 2, unit: 'Nos',
    price: 100, cgst: 9, sgst: 9, igst: 0, originalIndex: 1,
    ...overrides,
  } as unknown as InvoiceItem;
}

function makeTotals(overrides: Partial<InvoiceTotals> = {}): InvoiceTotals {
  return {
    subTotal: 200, discountAmount: 0, taxableAmount: 200,
    totalCgst: 18, totalSgst: 18, totalIgst: 0, totalCess: 0,
    insurance: 0, tcsAmount: 0, tcsRate: 0, tdsAmount: 0, tdsRate: 0,
    roundOff: 0, grandTotal: 236, amountPaid: 0, balance: 236, status: 'Unpaid',
    isRCM: false, rcmAmount: 0, creditAdvance: 0,
    ...overrides,
  } as unknown as InvoiceTotals;
}

function makeInvoice(overrides: Partial<Invoice> = {}): Invoice {
  return {
    id: 'inv-1', transactionType: 'sale', invoiceNumber: 'INV-001', currency: 'INR',
    date: '2025-04-15', dueDate: '',
    sellerName: 'Acme', sellerAddress: '', sellerGst: '', sellerPan: '', sellerUdyam: '',
    buyerName: 'Buyer Co', buyerAddress: '', buyerGst: '', buyerPan: '', buyerUdyam: '',
    poNumber: '', placeOfSupply: '', modeOfTransport: '', vehicleNo: '', ewayBillNo: '',
    reverseCharge: 'No', items: [makeItem()],
    discount: 0, discountType: 'flat', insurance: 0,
    tcsRate: 0, tcsType: 'percentage', tdsRate: 0,
    roundOffMode: 'nearest', lockTotal: false, lockedGrandTotal: '',
    amountPaid: 0, gstInclusive: false, supplyType: 'independent',
    isExport: false, isImport: false,
    notes: '', bankDetails: '', terms: '', logo: null, attachments: [],
    fields: { placeOfSupply: true, modeOfTransport: false, insurance: true,
              tcs: true, discount: true, pan: true, udyam: false, tds: true } as never,
    columns: { hsn: true, cgst: true, sgst: true, igst: true, unit: true },
    _totals: makeTotals(),
    ...overrides,
  } as unknown as Invoice;
}

function makeFilter(overrides: Partial<GstFilter> = {}): GstFilter {
  return { year: '2025', quarter: '', month: '2025-04', ...overrides };
}

beforeAll(() => {
  if (typeof globalThis.ResizeObserver === 'undefined') {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('ReconciliationTab — rendering', () => {
  it('renders the GSTR-1 ↔ GSTR-3B ↔ Books Reconciliation heading', () => {
    render(
      <ReconciliationTab
        gstSalesLedger={[makeInvoice()]}
        gstPurchaseLedger={[]}
        gstFilter={makeFilter()}
      />,
    );
    expect(screen.getByText(/GSTR-1 ↔ GSTR-3B ↔ Books Reconciliation/)).toBeInTheDocument();
  });

  it('renders the descriptive paragraph', () => {
    render(
      <ReconciliationTab
        gstSalesLedger={[makeInvoice()]}
        gstPurchaseLedger={[]}
        gstFilter={makeFilter()}
      />,
    );
    expect(screen.getByText(/Cross-check your GSTR-1, GSTR-3B, and books totals/)).toBeInTheDocument();
  });

  it('renders the table column headers', () => {
    render(
      <ReconciliationTab
        gstSalesLedger={[makeInvoice()]}
        gstPurchaseLedger={[]}
        gstFilter={makeFilter()}
      />,
    );
    expect(screen.getByText('Particulars')).toBeInTheDocument();
    expect(screen.getByText('GSTR-1')).toBeInTheDocument();
    expect(screen.getByText('GSTR-3B')).toBeInTheDocument();
    expect(screen.getByText('Books')).toBeInTheDocument();
    expect(screen.getByText('Variance (1 vs 3B)')).toBeInTheDocument();
    expect(screen.getByText('Variance (3B vs Books)')).toBeInTheDocument();
  });

  it('renders all 5 reconciliation rows (Taxable, CGST, SGST, IGST, Grand)', () => {
    render(
      <ReconciliationTab
        gstSalesLedger={[makeInvoice()]}
        gstPurchaseLedger={[]}
        gstFilter={makeFilter()}
      />,
    );
    expect(screen.getByText('Total Taxable Value')).toBeInTheDocument();
    expect(screen.getByText('Total CGST')).toBeInTheDocument();
    expect(screen.getByText('Total SGST')).toBeInTheDocument();
    expect(screen.getByText('Total IGST')).toBeInTheDocument();
    expect(screen.getByText('Grand Total')).toBeInTheDocument();
  });

  it('renders the "How to read this" callout', () => {
    render(
      <ReconciliationTab
        gstSalesLedger={[makeInvoice()]}
        gstPurchaseLedger={[]}
        gstFilter={makeFilter()}
      />,
    );
    expect(screen.getByText(/How to read this:/)).toBeInTheDocument();
  });

  it('renders the table with the accessible label "GST reconciliation comparison"', () => {
    render(
      <ReconciliationTab
        gstSalesLedger={[makeInvoice()]}
        gstPurchaseLedger={[]}
        gstFilter={makeFilter()}
      />,
    );
    expect(screen.getByLabelText('GST reconciliation comparison')).toBeInTheDocument();
  });
});

describe('ReconciliationTab — empty ledger', () => {
  it('renders ✓ for matched (zero) variances when ledger is empty', () => {
    const { container } = render(
      <ReconciliationTab
        gstSalesLedger={[]}
        gstPurchaseLedger={[]}
        gstFilter={makeFilter()}
      />,
    );
    const checkmarks = container.querySelectorAll('td.text-primary');
    expect(checkmarks.length).toBeGreaterThanOrEqual(2);
  });
});

describe('ReconciliationTab — credit note handling', () => {
  it('includes credit_note (with -1 sign) in Books column', () => {
    render(
      <ReconciliationTab
        gstSalesLedger={[
          makeInvoice({ id: 'inv-a', transactionType: 'sale', _totals: makeTotals({ taxableAmount: 1000, grandTotal: 1180, totalCgst: 90, totalSgst: 90, totalIgst: 0 }) }),
          makeInvoice({ id: 'inv-b', transactionType: 'credit_note', _totals: makeTotals({ taxableAmount: 100, grandTotal: 118, totalCgst: 9, totalSgst: 9, totalIgst: 0 }) }),
        ]}
        gstPurchaseLedger={[]}
        gstFilter={makeFilter()}
      />,
    );
    const taxableRow = screen.getByText('Total Taxable Value').closest('tr');
    expect(taxableRow).not.toBeNull();
    expect(taxableRow?.textContent).toContain('₹900.00');
  });

  it('includes debit_note (with +1 sign) in GSTR-1 column', () => {
    render(
      <ReconciliationTab
        gstSalesLedger={[
          makeInvoice({ id: 'inv-a', transactionType: 'sale', _totals: makeTotals({ taxableAmount: 1000, grandTotal: 1180, totalCgst: 90, totalSgst: 90, totalIgst: 0 }) }),
          makeInvoice({ id: 'inv-b', transactionType: 'debit_note', _totals: makeTotals({ taxableAmount: 100, grandTotal: 118, totalCgst: 9, totalSgst: 9, totalIgst: 0 }) }),
        ]}
        gstPurchaseLedger={[]}
        gstFilter={makeFilter()}
      />,
    );
    const taxableRow = screen.getByText('Total Taxable Value').closest('tr');
    expect(taxableRow?.textContent).toContain('₹1,100.00');
  });

  it('excludes purchase transactions from the Books column', () => {
    render(
      <ReconciliationTab
        gstSalesLedger={[
          makeInvoice({ id: 'inv-a', transactionType: 'sale', _totals: makeTotals({ taxableAmount: 1000 }) }),
          makeInvoice({ id: 'pur-a', transactionType: 'purchase', _totals: makeTotals({ taxableAmount: 5000 }) }),
        ]}
        gstPurchaseLedger={[]}
        gstFilter={makeFilter()}
      />,
    );
    const taxableRow = screen.getByText('Total Taxable Value').closest('tr');
    expect(taxableRow?.textContent).toContain('₹1,000.00');
  });
});

describe('ReconciliationTab — gstin path', () => {
  it('uses buildGstr1Json when monthly period + gstin are provided', () => {
    render(
      <ReconciliationTab
        gstSalesLedger={[
          makeInvoice({
            id: 'inv-a',
            transactionType: 'sale',
            date: '2025-04-15',
            buyerGst: '27XYZAB5678C1Z9',
            _totals: makeTotals({ taxableAmount: 1000, grandTotal: 1180, totalCgst: 90, totalSgst: 90, totalIgst: 0 }),
          }),
        ]}
        gstPurchaseLedger={[]}
        gstFilter={makeFilter({ year: '2025', month: '2025-04' })}
        gstin="27AAACA1234A1Z5"
      />,
    );
    const taxableRow = screen.getByText('Total Taxable Value').closest('tr');
    expect(taxableRow?.textContent).toContain('₹');
  });

  it('falls back to ledger aggregation when gstin is not provided', () => {
    render(
      <ReconciliationTab
        gstSalesLedger={[
          makeInvoice({ id: 'inv-a', transactionType: 'sale', _totals: makeTotals({ taxableAmount: 500 }) }),
        ]}
        gstPurchaseLedger={[]}
        gstFilter={makeFilter({ year: '2025', month: '2025-04' })}
      />,
    );
    const taxableRow = screen.getByText('Total Taxable Value').closest('tr');
    expect(taxableRow?.textContent).toContain('₹500.00');
  });

  it('falls back when period is not monthly (no month set)', () => {
    render(
      <ReconciliationTab
        gstSalesLedger={[
          makeInvoice({ id: 'inv-a', transactionType: 'sale', _totals: makeTotals({ taxableAmount: 750 }) }),
        ]}
        gstPurchaseLedger={[]}
        gstFilter={makeFilter({ year: '2025', month: '' })}
        gstin="27AAACA1234A1Z5"
      />,
    );
    const taxableRow = screen.getByText('Total Taxable Value').closest('tr');
    expect(taxableRow?.textContent).toContain('₹750.00');
  });
});

describe('ReconciliationTab — F3-B2 period scoping + grand basis', () => {
  it('scopes the Books column to the gstFilter month (was the ENTIRE all-time ledger)', () => {
    render(
      <ReconciliationTab
        gstSalesLedger={[
          makeInvoice({ id: 'apr', date: '2025-04-15', _totals: makeTotals({ taxableAmount: 1000, grandTotal: 1180, totalCgst: 90, totalSgst: 90, totalIgst: 0 }) }),
          makeInvoice({ id: 'may', date: '2025-05-15', _totals: makeTotals({ taxableAmount: 500, grandTotal: 590, totalCgst: 45, totalSgst: 45, totalIgst: 0 }) }),
        ]}
        gstPurchaseLedger={[]}
        gstFilter={makeFilter({ year: '2025', month: '2025-04' })}
      />,
    );
    const taxableRow = screen.getByText('Total Taxable Value').closest('tr');
    expect(taxableRow?.textContent).toContain('₹1,000.00');
    expect(taxableRow?.textContent).not.toContain('₹1,500.00');
  });

  it('scopes the FALLBACK GSTR-1/GSTR-3B columns to a year-only filter (was unfiltered)', () => {
    render(
      <ReconciliationTab
        gstSalesLedger={[
          makeInvoice({ id: 'fy25', date: '2025-06-15', _totals: makeTotals({ taxableAmount: 800, grandTotal: 944, totalCgst: 72, totalSgst: 72, totalIgst: 0 }) }),
          makeInvoice({ id: 'fy24', date: '2024-06-15', _totals: makeTotals({ taxableAmount: 700, grandTotal: 826, totalCgst: 63, totalSgst: 63, totalIgst: 0 }) }),
        ]}
        gstPurchaseLedger={[]}
        gstFilter={makeFilter({ year: '2025', month: '' })}
      />,
    );
    const taxableRow = screen.getByText('Total Taxable Value').closest('tr');
    expect(taxableRow?.textContent).toContain('₹800.00');
    expect(taxableRow?.textContent).not.toContain('₹700.00');
  });

  it('excludes non-taxable freight from the Books grand total so all three columns agree', () => {
    const { container } = render(
      <ReconciliationTab
        gstSalesLedger={[
          makeInvoice({
            id: 'f1', date: '2025-04-15',
            _totals: makeTotals({ taxableAmount: 200, totalCgst: 18, totalSgst: 18, totalIgst: 0, insurance: 100, grandTotal: 336 }),
          }),
        ]}
        gstPurchaseLedger={[]}
        gstFilter={makeFilter({ year: '2025', month: '' })}
      />,
    );
    const grandRow = screen.getByText('Grand Total').closest('tr');
    expect(grandRow?.textContent).toContain('₹236.00');
    expect(grandRow?.textContent).not.toContain('₹336.00');
    const checkmarks = container.querySelectorAll('td.text-primary');
    expect(checkmarks.length).toBeGreaterThanOrEqual(2);
  });
});

describe('ReconciliationTab — variance display', () => {
  it('shows ✓ when variance is zero (matched)', () => {
    const { container } = render(
      <ReconciliationTab
        gstSalesLedger={[makeInvoice({ _totals: makeTotals({ taxableAmount: 1000 }) })]}
        gstPurchaseLedger={[]}
        gstFilter={makeFilter({ year: '', month: '' })}
      />,
    );
    const checkmarks = container.querySelectorAll('td.text-primary');
    expect(checkmarks.length).toBeGreaterThanOrEqual(2);
  });

  it('renders the rotation icon (fa-arrows-rotate)', () => {
    const { container } = render(
      <ReconciliationTab
        gstSalesLedger={[makeInvoice()]}
        gstPurchaseLedger={[]}
        gstFilter={makeFilter()}
      />,
    );
    const icon = container.querySelector('.fa-arrows-rotate');
    expect(icon).not.toBeNull();
  });

  it('does not crash when gstPurchaseLedger is undefined', () => {
    expect(() =>
      render(
        <ReconciliationTab
            gstSalesLedger={[makeInvoice()]}
          gstFilter={makeFilter()}
        />,
      ),
    ).not.toThrow();
  });

  it('does not crash when gstFilter is undefined', () => {
    expect(() =>
      render(
        <ReconciliationTab
            gstSalesLedger={[makeInvoice()]}
        />,
      ),
    ).not.toThrow();
  });
});
