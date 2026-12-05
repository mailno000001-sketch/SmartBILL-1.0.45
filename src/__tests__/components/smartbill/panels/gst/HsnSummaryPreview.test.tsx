import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { HsnSummaryPreview } from '@/components/smartbill/panels/gst/HsnSummaryPreview';
import type { Company, Invoice, InvoiceItem, InvoiceTotals } from '@/types';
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
    buyerName: 'Buyer Co', buyerAddress: '', buyerGst: '27XYZAB5678C1Z9', buyerPan: '', buyerUdyam: '',
    poNumber: '', placeOfSupply: '', modeOfTransport: '', vehicleNo: '', ewayBillNo: '',
    reverseCharge: 'No', items: [makeItem()],
    discount: 0, discountType: 'flat', insurance: 0,
    tcsRate: 0, tcsType: 'percentage', tdsRate: 0,
    roundOffMode: 'nearest', lockTotal: false, lockedGrandTotal: '',
    amountPaid: 0, gstInclusive: false, supplyType: 'independent',
    isExport: false, isImport: false,
    notes: '', bankDetails: '', terms: '', logo: null, attachments: [],
    columns: { hsn: true, cgst: true, sgst: true, igst: true, unit: true },
    _totals: makeTotals(),
    ...overrides,
  } as unknown as Invoice;
}

function makeCompany(overrides: Partial<Company> = {}): Company {
  return {
    id: 'c1', name: 'Acme', gstNo: '27AAACA1234A1Z5', panNo: '', udyogAadhaar: '',
    address: '', bankDetails: '', defaultNotes: '', terms: '',
    logo: null, ledger: [], parties: [], products: [], templates: [],
    ...overrides,
  } as unknown as Company;
}

function makeFilter(overrides: Partial<GstFilter> = {}): GstFilter {
  return { year: '2025', quarter: '', month: '2025-04', ...overrides };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('HsnSummaryPreview — null render guards', () => {
  it('renders nothing when no period is selected (no month + no year)', () => {
    const { container } = render(
      <HsnSummaryPreview
        activeCompany={makeCompany({ ledger: [makeInvoice()] })}
        gstFilter={makeFilter({ year: '', month: '' })}
      />,
    );
    expect(screen.queryByText(/HSN Summary Preview/i)).not.toBeInTheDocument();
    expect(container.textContent).toBe('');
  });

  it('renders nothing when the ledger has no sales invoices for the period', () => {
    render(
      <HsnSummaryPreview
        activeCompany={makeCompany({ ledger: [makeInvoice({ date: '2025-04-15' })] })}
        gstFilter={makeFilter({ year: '2025', month: '2025-05' })}
      />,
    );
    expect(screen.queryByText(/HSN Summary Preview/i)).not.toBeInTheDocument();
  });

  it('renders nothing when period-matching sales invoices carry no items (no HSN rows)', () => {
    render(
      <HsnSummaryPreview
        activeCompany={makeCompany({ ledger: [makeInvoice({ items: [] })] })}
        gstFilter={makeFilter()}
      />,
    );
    expect(screen.queryByText(/HSN Summary Preview/i)).not.toBeInTheDocument();
  });

  it('renders nothing when the ledger is empty', () => {
    render(
      <HsnSummaryPreview
        activeCompany={makeCompany({ ledger: [] })}
        gstFilter={makeFilter()}
      />,
    );
    expect(screen.queryByText(/HSN Summary Preview/i)).not.toBeInTheDocument();
  });
});

describe('HsnSummaryPreview — B2B / B2C split rendering', () => {
  it('renders the Table 12 heading + both tables for a B2B + B2C mix', () => {
    render(
      <HsnSummaryPreview
        activeCompany={makeCompany({
          ledger: [
            makeInvoice({ id: 'b2b-1', invoiceNumber: 'B2B-1', date: '2025-04-15', buyerGst: '27XYZAB5678C1Z9' }),
            makeInvoice({ id: 'b2c-1', invoiceNumber: 'B2C-1', date: '2025-04-20', buyerGst: '' }),
          ],
        })}
        gstFilter={makeFilter()}
      />,
    );
    expect(screen.getByText(/HSN Summary Preview — Table 12/i)).toBeInTheDocument();
    expect(screen.getByText(/B2B \/ B2C split, mandatory May 2025/i)).toBeInTheDocument();
    expect(screen.getByText('B2B (registered)')).toBeInTheDocument();
    expect(screen.getByText('B2C (unregistered)')).toBeInTheDocument();
    expect(screen.getAllByText('(1 HSN)')).toHaveLength(2);
  });

  it('shows the computed HSN row values in the B2B table (qty/taxable/CGST/SGST/IGST)', () => {
    render(
      <HsnSummaryPreview
        activeCompany={makeCompany({ ledger: [makeInvoice({ buyerGst: '27XYZAB5678C1Z9' })] })}
        gstFilter={makeFilter()}
      />,
    );
    const b2bTable = screen.getByRole('table', { name: 'HSN summary B2B (registered)' });
    expect(within(b2bTable).getByText('998314')).toBeInTheDocument();
    expect(within(b2bTable).getByText('2')).toBeInTheDocument();
    expect(within(b2bTable).getByText('200.00')).toBeInTheDocument();
    expect(within(b2bTable).getAllByText('18.00')).toHaveLength(2);
    expect(within(b2bTable).getByText('0.00')).toBeInTheDocument();
    ['HSN', 'Qty', 'Taxable', 'CGST', 'SGST', 'IGST'].forEach((h) => {
      expect(within(b2bTable).getByRole('columnheader', { name: h })).toBeInTheDocument();
    });
  });

  it('routes unregistered sales to the B2C table only (B2B shows the empty state)', () => {
    render(
      <HsnSummaryPreview
        activeCompany={makeCompany({ ledger: [makeInvoice({ buyerGst: '' })] })}
        gstFilter={makeFilter()}
      />,
    );
    expect(screen.getByText('B2B (registered)')).toBeInTheDocument();
    expect(screen.getByText('No HSN rows.')).toBeInTheDocument();
    const b2cTable = screen.getByRole('table', { name: 'HSN summary B2C (unregistered)' });
    expect(within(b2cTable).queryByText('No HSN rows.')).not.toBeInTheDocument();
    expect(within(b2cTable).getByText('998314')).toBeInTheDocument();
  });

  it('uses the plural "(2 HSNs)" label when a bucket holds two distinct HSN codes', () => {
    render(
      <HsnSummaryPreview
        activeCompany={makeCompany({
          ledger: [
            makeInvoice({
              id: 'b2b-2', invoiceNumber: 'B2B-2', buyerGst: '27XYZAB5678C1Z9',
              items: [
                makeItem({ hsn: '998314', quantity: 2, price: 100 }),
                makeItem({ hsn: '998315', quantity: 1, price: 50, cgst: 0, sgst: 0, igst: 18 }),
              ],
              _totals: makeTotals({
                subTotal: 250, taxableAmount: 250,
                totalCgst: 18, totalSgst: 18, totalIgst: 9, grandTotal: 295,
              }),
            }),
          ],
        })}
        gstFilter={makeFilter()}
      />,
    );
    expect(screen.getAllByText('(2 HSNs)')).toHaveLength(1);
    const b2bTable = screen.getByRole('table', { name: 'HSN summary B2B (registered)' });
    expect(within(b2bTable).getByText('998314')).toBeInTheDocument();
    expect(within(b2bTable).getByText('998315')).toBeInTheDocument();
  });
});

describe('HsnSummaryPreview — period + transaction-type filtering', () => {
  it('excludes invoices from other months (only April rows shown for 2025-04)', () => {
    render(
      <HsnSummaryPreview
        activeCompany={makeCompany({
          ledger: [
            makeInvoice({ id: 'apr', invoiceNumber: 'APR-1', date: '2025-04-15', items: [makeItem({ hsn: '998314' })] }),
            makeInvoice({ id: 'mar', invoiceNumber: 'MAR-1', date: '2025-03-20', items: [makeItem({ hsn: '998315' })] }),
          ],
        })}
        gstFilter={makeFilter()}
      />,
    );
    const b2bTable = screen.getByRole('table', { name: 'HSN summary B2B (registered)' });
    expect(within(b2bTable).getByText('998314')).toBeInTheDocument();
    expect(within(b2bTable).queryByText('998315')).not.toBeInTheDocument();
  });

  it('renders no tables when no explicit Month is selected (no silent January fallback)', () => {
    render(
      <HsnSummaryPreview
        activeCompany={makeCompany({
          ledger: [
            makeInvoice({ id: 'jan', invoiceNumber: 'JAN-1', date: '2025-01-10', items: [makeItem({ hsn: '998314' })] }),
          ],
        })}
        gstFilter={makeFilter({ month: '' })}
      />,
    );
    expect(screen.queryByRole('table', { name: 'HSN summary B2B (registered)' })).not.toBeInTheDocument();
  });

  it('excludes purchase-type invoices from the HSN summary', () => {
    render(
      <HsnSummaryPreview
        activeCompany={makeCompany({
          ledger: [
            makeInvoice({ id: 'pur', invoiceNumber: 'PUR-1', transactionType: 'purchase', buyerGst: '' }),
          ],
        })}
        gstFilter={makeFilter()}
      />,
    );
    expect(screen.queryByText(/HSN Summary Preview/i)).not.toBeInTheDocument();
  });

  it('includes credit notes (sales-side) with REVERSED quantities and amounts', () => {
    render(
      <HsnSummaryPreview
        activeCompany={makeCompany({
          ledger: [
            makeInvoice({ id: 'cn-1', invoiceNumber: 'CN-1', transactionType: 'credit_note', buyerGst: '27XYZAB5678C1Z9' }),
          ],
        })}
        gstFilter={makeFilter()}
      />,
    );
    const b2bTable = screen.getByRole('table', { name: 'HSN summary B2B (registered)' });
    expect(within(b2bTable).getByText('998314')).toBeInTheDocument();
    expect(within(b2bTable).getByText('-2')).toBeInTheDocument();
    expect(within(b2bTable).getByText('-200.00')).toBeInTheDocument();
    expect(within(b2bTable).getAllByText('-18.00')).toHaveLength(2);
  });
});
