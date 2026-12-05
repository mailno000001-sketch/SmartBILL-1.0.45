import { describe, it, expect, vi, afterEach, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import HsnSacTab from '@/components/smartbill/panels/gst/HsnSacTab';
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

vi.mock('@tanstack/react-virtual', () => ({
  useVirtualizer: (opts: { count: number }) => ({
    getVirtualItems: () =>
      Array.from({ length: opts.count }, (_, i) => ({ index: i, start: i * 36 })),
    getTotalSize: () => opts.count * 36,
    measureElement: () => {},
  }),
}));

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

describe('HsnSacTab — rendering', () => {
  it('renders the HSN/SAC Summary heading', () => {
    render(<HsnSacTab ledger={[]} gstFilter={makeFilter()} />);
    expect(screen.getByText('HSN/SAC Summary')).toBeInTheDocument();
  });

  it('renders the empty-state message when ledger is empty', () => {
    render(<HsnSacTab ledger={[]} gstFilter={makeFilter()} />);
    expect(screen.getByText('No HSN data for this period.')).toBeInTheDocument();
  });

  it('renders the table headers when ledger has invoices', () => {
    render(<HsnSacTab ledger={[makeInvoice()]} gstFilter={makeFilter()} />);
    expect(screen.getByText('HSN/SAC')).toBeInTheDocument();
    expect(screen.getByText('UQC')).toBeInTheDocument();
    expect(screen.getByText('Qty')).toBeInTheDocument();
    expect(screen.getByText('Taxable')).toBeInTheDocument();
    expect(screen.getByText('CGST')).toBeInTheDocument();
    expect(screen.getByText('SGST')).toBeInTheDocument();
    expect(screen.getByText('IGST')).toBeInTheDocument();
    expect(screen.getByText('Cess')).toBeInTheDocument();
  });

  it('accumulates item cessRate into the Cess column (GSTR-1 Table 12 parity)', () => {
    render(
      <HsnSacTab
        ledger={[makeInvoice({ items: [makeItem({ hsn: '998314', cessRate: 1 })] })]}
        gstFilter={makeFilter()}
      />,
    );
    expect(screen.getByText('₹2.00')).toBeInTheDocument();
  });

  it('renders the HSN code from item', () => {
    render(<HsnSacTab ledger={[makeInvoice()]} gstFilter={makeFilter()} />);
    expect(screen.getByText('998314')).toBeInTheDocument();
  });

  it('renders the UQC value from item.unit', () => {
    render(<HsnSacTab ledger={[makeInvoice()]} gstFilter={makeFilter()} />);
    expect(screen.getByText('Nos')).toBeInTheDocument();
  });

  it('falls back to "N/A" for missing HSN', () => {
    render(
      <HsnSacTab
        ledger={[makeInvoice({ items: [makeItem({ hsn: '' })] })]}
        gstFilter={makeFilter()}
      />,
    );
    expect(screen.getByText('N/A')).toBeInTheDocument();
  });

  it('falls back to "OTH" UQC when item.unit is blank', () => {
    render(
      <HsnSacTab
        ledger={[makeInvoice({ items: [makeItem({ unit: '' })] })]}
        gstFilter={makeFilter()}
      />,
    );
    expect(screen.getByText('OTH')).toBeInTheDocument();
  });

  it('falls back to "OTH" UQC when item.unit is whitespace-only', () => {
    render(
      <HsnSacTab
        ledger={[makeInvoice({ items: [makeItem({ unit: '   ' })] })]}
        gstFilter={makeFilter()}
      />,
    );
    expect(screen.getByText('OTH')).toBeInTheDocument();
  });

  it('filters out invoices whose date is outside the selected year', () => {
    render(
      <HsnSacTab
        ledger={[makeInvoice({ date: '2024-04-15' })]}
        gstFilter={makeFilter({ year: '2025' })}
      />,
    );
    expect(screen.getByText('No HSN data for this period.')).toBeInTheDocument();
  });

  it('filters out invoices whose date is outside the selected month', () => {
    render(
      <HsnSacTab
        ledger={[makeInvoice({ date: '2025-05-15' })]}
        gstFilter={makeFilter({ year: '2025', month: '2025-04' })}
      />,
    );
    expect(screen.getByText('No HSN data for this period.')).toBeInTheDocument();
  });

  it('filters out purchase-type invoices', () => {
    render(
      <HsnSacTab
        ledger={[makeInvoice({ transactionType: 'purchase' })]}
        gstFilter={makeFilter()}
      />,
    );
    expect(screen.getByText('No HSN data for this period.')).toBeInTheDocument();
  });

  it('includes sale + credit_note + debit_note transactions', () => {
    render(
      <HsnSacTab
        ledger={[
          makeInvoice({ id: 's1', transactionType: 'sale', items: [makeItem({ hsn: '998314' })] }),
          makeInvoice({ id: 'c1', transactionType: 'credit_note', items: [makeItem({ hsn: '998314' })] }),
          makeInvoice({ id: 'd1', transactionType: 'debit_note', items: [makeItem({ hsn: '998314' })] }),
        ]}
        gstFilter={makeFilter()}
      />,
    );
    expect(screen.getByText('998314')).toBeInTheDocument();
  });

  it('groups items by HSN+UQC combination', () => {
    render(
      <HsnSacTab
        ledger={[
          makeInvoice({
            id: 'inv-a',
            items: [
              makeItem({ id: 'i1', hsn: '998314', unit: 'Nos' }),
              makeItem({ id: 'i2', hsn: '998314', unit: 'Kg' }),
            ],
          }),
        ]}
        gstFilter={makeFilter()}
      />,
    );
    const uqcCells = screen.getAllByText('Nos').length + screen.getAllByText('Kg').length;
    expect(uqcCells).toBeGreaterThanOrEqual(2);
  });

  it('renders the HSN code in a sortable order (localeCompare)', () => {
    render(
      <HsnSacTab
        ledger={[
          makeInvoice({ id: 'inv-b', items: [makeItem({ id: 'i1', hsn: '9999' })] }),
          makeInvoice({ id: 'inv-a', items: [makeItem({ id: 'i2', hsn: '1111' })] }),
        ]}
        gstFilter={makeFilter()}
      />,
    );
    expect(screen.getByText('1111')).toBeInTheDocument();
    expect(screen.getByText('9999')).toBeInTheDocument();
  });

  it('renders with the icon (Tag)', () => {
    const { container } = render(<HsnSacTab ledger={[]} gstFilter={makeFilter()} />);
    const tagIcon = container.querySelector('.fa-tag');
    expect(tagIcon).not.toBeNull();
  });

  it('renders all invoices when no year filter is set', () => {
    render(
      <HsnSacTab
        ledger={[makeInvoice({ date: '2025-04-15' })]}
        gstFilter={makeFilter({ year: '', month: '' })}
      />,
    );
    expect(screen.getByText('998314')).toBeInTheDocument();
  });

  it('shows two distinct HSN buckets when two different HSNs are present', () => {
    render(
      <HsnSacTab
        ledger={[
          makeInvoice({ id: 'inv-a', items: [makeItem({ id: 'i1', hsn: '998314' })] }),
          makeInvoice({ id: 'inv-b', items: [makeItem({ id: 'i2', hsn: '998315' })] }),
        ]}
        gstFilter={makeFilter()}
      />,
    );
    expect(screen.getByText('998314')).toBeInTheDocument();
    expect(screen.getByText('998315')).toBeInTheDocument();
  });
});
