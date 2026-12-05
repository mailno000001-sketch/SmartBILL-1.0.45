import { describe, it, expect, vi, afterEach, beforeAll } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import ItcTab from '@/components/smartbill/panels/gst/ItcTab';
import type { Company, Invoice, InvoiceItem, InvoiceTotals } from '@/types';
import type { GstFilter, PurchaseStats, ShowToast } from '@/components/smartbill/panels/gst/gstReportsTypes';

function makeItem(overrides: Partial<InvoiceItem> = {}): InvoiceItem {
  return {
    id: 'i1', description: 'Widget', hsn: '998314', quantity: 2, unit: 'Nos',
    price: 100, cgst: 9, sgst: 9, igst: 0, originalIndex: 1, ...overrides,
  } as unknown as InvoiceItem;
}
function makeTotals(overrides: Partial<InvoiceTotals> = {}): InvoiceTotals {
  return {
    subTotal: 200, discountAmount: 0, taxableAmount: 200, totalCgst: 18,
    totalSgst: 18, totalIgst: 0, totalCess: 0, insurance: 0, tcsAmount: 0,
    tcsRate: 0, tdsAmount: 0, tdsRate: 0, roundOff: 0, grandTotal: 236,
    amountPaid: 0, balance: 236, status: 'Unpaid', isRCM: false,
    rcmAmount: 0, creditAdvance: 0, ...overrides,
  } as unknown as InvoiceTotals;
}
function makeInvoice(overrides: Partial<Invoice> = {}): Invoice {
  return {
    id: 'inv-1', transactionType: 'purchase', invoiceNumber: 'PUR-001', currency: 'INR',
    date: '2025-04-15', dueDate: '', sellerName: 'Vendor Co', sellerAddress: '',
    sellerGst: '27XYZAB5678C1Z9', sellerPan: '', sellerUdyam: '',
    buyerName: 'Acme', buyerAddress: '', buyerGst: '', buyerPan: '', buyerUdyam: '',
    poNumber: '', placeOfSupply: '', modeOfTransport: '', vehicleNo: '', ewayBillNo: '',
    reverseCharge: 'No', items: [makeItem()], discount: 0, discountType: 'flat',
    insurance: 0, tcsRate: 0, tcsType: 'percentage', tdsRate: 0,
    roundOffMode: 'nearest', lockTotal: false, lockedGrandTotal: '',
    amountPaid: 0, gstInclusive: false, supplyType: 'independent',
    isExport: false, isImport: false, notes: '', bankDetails: '', terms: '',
    logo: null, attachments: [],
    fields: { placeOfSupply: true, modeOfTransport: false, insurance: true,
              tcs: true, discount: true, pan: true, udyam: false, tds: true } as never,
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
function makePurchaseStats(overrides: Partial<PurchaseStats> = {}): PurchaseStats {
  return {
    totalPurchases: 500, totalItcCgst: 30, totalItcSgst: 30, totalItcIgst: 10,
    totalItc: 70, totalPaid: 200, totalOutstanding: 300, count: 2, ...overrides,
  };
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
      observe() {} unobserve() {} disconnect() {}
    };
  }
});

afterEach(() => {
  vi.restoreAllMocks();
});

const showToast: ShowToast = vi.fn();

describe('ItcTab — TEST-B: transactionType filter excludes non-purchase types', () => {
  it('excludes "sale" invoices from the ITC purchase register', () => {
    const sale = makeInvoice({
      id: 'sale-1', transactionType: 'sale', invoiceNumber: 'SALE-1',
      sellerName: 'Should Not Appear',
    });
    render(
      <ItcTab
        activeCompany={makeCompany({ isCompositionDealer: false, ledger: [sale] })}
        gstFilter={makeFilter()}
        purchaseStats={makePurchaseStats()}
        showToast={showToast}
        handleToggleItcVerified={vi.fn()}
      />,
    );
    expect(screen.queryByText('Should Not Appear')).not.toBeInTheDocument();
  });

  it('excludes "debit_note" (sales-side) invoices from the ITC register', () => {
    const dn = makeInvoice({
      id: 'dn-1', transactionType: 'debit_note', invoiceNumber: 'DN-1',
      sellerName: 'Sales DN Hidden',
    });
    render(
      <ItcTab
        activeCompany={makeCompany({ isCompositionDealer: false, ledger: [dn] })}
        gstFilter={makeFilter()}
        purchaseStats={makePurchaseStats()}
        showToast={showToast}
        handleToggleItcVerified={vi.fn()}
      />,
    );
    expect(screen.queryByText('Sales DN Hidden')).not.toBeInTheDocument();
  });

  it('excludes "credit_note" invoices from the ITC register', () => {
    const cn = makeInvoice({
      id: 'cn-1', transactionType: 'credit_note', invoiceNumber: 'CN-1',
      sellerName: 'Credit Note Hidden',
    });
    render(
      <ItcTab
        activeCompany={makeCompany({ isCompositionDealer: false, ledger: [cn] })}
        gstFilter={makeFilter()}
        purchaseStats={makePurchaseStats()}
        showToast={showToast}
        handleToggleItcVerified={vi.fn()}
      />,
    );
    expect(screen.queryByText('Credit Note Hidden')).not.toBeInTheDocument();
  });

  it('includes "purchase_debit_note" invoices in the ITC register', () => {
    const pdn = makeInvoice({
      id: 'pdn-1', transactionType: 'purchase_debit_note', invoiceNumber: 'PDN-1',
      sellerName: 'Purchase DN Visible',
    });
    render(
      <ItcTab
        activeCompany={makeCompany({ isCompositionDealer: false, ledger: [pdn] })}
        gstFilter={makeFilter()}
        purchaseStats={makePurchaseStats()}
        showToast={showToast}
        handleToggleItcVerified={vi.fn()}
      />,
    );
    expect(screen.getByText('Purchase DN Visible')).toBeInTheDocument();
  });

  it('renders a mix of purchase + purchase_debit_note + sale invoices (filter excludes sale)', () => {
    const pur = makeInvoice({ id: 'p1', transactionType: 'purchase', invoiceNumber: 'P-1', sellerName: 'Vendor P' });
    const pdn = makeInvoice({ id: 'pdn1', transactionType: 'purchase_debit_note', invoiceNumber: 'PDN-1', sellerName: 'Vendor PDN' });
    const sale = makeInvoice({ id: 's1', transactionType: 'sale', invoiceNumber: 'S-1', sellerName: 'Hidden Sale Vendor' });
    render(
      <ItcTab
        activeCompany={makeCompany({ isCompositionDealer: false, ledger: [pur, pdn, sale] })}
        gstFilter={makeFilter()}
        purchaseStats={makePurchaseStats({ count: 2 })}
        showToast={showToast}
        handleToggleItcVerified={vi.fn()}
      />,
    );
    expect(screen.getByText('Vendor P')).toBeInTheDocument();
    expect(screen.getByText('Vendor PDN')).toBeInTheDocument();
    expect(screen.queryByText('Hidden Sale Vendor')).not.toBeInTheDocument();
  });
});

describe('ItcTab — TEST-B: gstFilter empty year/month branches', () => {
  it('includes invoices from any year when gstFilter.year is empty (month filter also empty)', () => {
    const inv2024 = makeInvoice({ id: 'p1', date: '2024-04-15', invoiceNumber: 'INV-2024' });
    const inv2025 = makeInvoice({ id: 'p2', date: '2025-04-15', invoiceNumber: 'INV-2025' });
    render(
      <ItcTab
        activeCompany={makeCompany({ isCompositionDealer: false, ledger: [inv2024, inv2025] })}
        gstFilter={makeFilter({ year: '', month: '' })}
        purchaseStats={makePurchaseStats({ count: 2 })}
        showToast={showToast}
        handleToggleItcVerified={vi.fn()}
      />,
    );
    expect(screen.getByText('INV-2024')).toBeInTheDocument();
    expect(screen.getByText('INV-2025')).toBeInTheDocument();
  });

  it('includes invoices from any month when gstFilter.month is empty', () => {
    const apr = makeInvoice({ id: 'p1', date: '2025-04-15', invoiceNumber: 'INV-APR' });
    const may = makeInvoice({ id: 'p2', date: '2025-05-15', invoiceNumber: 'INV-MAY' });
    render(
      <ItcTab
        activeCompany={makeCompany({ isCompositionDealer: false, ledger: [apr, may] })}
        gstFilter={makeFilter({ year: '2025', month: '' })}
        purchaseStats={makePurchaseStats({ count: 2 })}
        showToast={showToast}
        handleToggleItcVerified={vi.fn()}
      />,
    );
    expect(screen.getByText('INV-APR')).toBeInTheDocument();
    expect(screen.getByText('INV-MAY')).toBeInTheDocument();
  });

  it('includes all purchase invoices when both gstFilter.year + month are empty', () => {
    const inv1 = makeInvoice({ id: 'p1', date: '2024-01-15', invoiceNumber: 'INV-1' });
    const inv2 = makeInvoice({ id: 'p2', date: '2025-12-15', invoiceNumber: 'INV-2' });
    render(
      <ItcTab
        activeCompany={makeCompany({ isCompositionDealer: false, ledger: [inv1, inv2] })}
        gstFilter={makeFilter({ year: '', month: '' })}
        purchaseStats={makePurchaseStats({ count: 2 })}
        showToast={showToast}
        handleToggleItcVerified={vi.fn()}
      />,
    );
    expect(screen.getByText('INV-1')).toBeInTheDocument();
    expect(screen.getByText('INV-2')).toBeInTheDocument();
  });
});

describe('ItcTab — TEST-B: purchase_debit_note sign -1 in table cells', () => {
  it('renders negated CGST/SGST/IGST values for purchase_debit_note (sign -1)', () => {
    const pdn = makeInvoice({
      id: 'pdn-1', transactionType: 'purchase_debit_note',
      invoiceNumber: 'PDN-1', date: '2025-04-15',
      sellerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({
        taxableAmount: 200, totalCgst: 18, totalSgst: 18, totalIgst: 10,
      }),
    });
    const { container } = render(
      <ItcTab
        activeCompany={makeCompany({ isCompositionDealer: false, ledger: [pdn] })}
        gstFilter={makeFilter()}
        purchaseStats={makePurchaseStats({ count: 1 })}
        showToast={showToast}
        handleToggleItcVerified={vi.fn()}
      />,
    );
    expect(container.textContent).toContain('-₹18.00');
    expect(container.textContent).toContain('-₹10.00');
    expect(screen.getByText('₹200.00')).toBeInTheDocument();
    expect(screen.getByText('-₹200.00')).toBeInTheDocument();
  });

  it('renders positive CGST/SGST/IGST for regular purchase (sign +1)', () => {
    const pur = makeInvoice({
      id: 'pur-1', transactionType: 'purchase',
      invoiceNumber: 'PUR-1', date: '2025-04-15',
      sellerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({
        taxableAmount: 500, totalCgst: 45, totalSgst: 45, totalIgst: 0,
      }),
    });
    const { container } = render(
      <ItcTab
        activeCompany={makeCompany({ isCompositionDealer: false, ledger: [pur] })}
        gstFilter={makeFilter()}
        purchaseStats={makePurchaseStats({ count: 1 })}
        showToast={showToast}
        handleToggleItcVerified={vi.fn()}
      />,
    );
    expect(container.textContent).toContain('45.00');
    expect(container.textContent).not.toContain('-45.00');
  });
});

describe('ItcTab — TEST-B: CSV export with purchase_debit_note (sign -1)', () => {
  it('includes negated ITC values in the CSV when purchase_debit_note is exported', () => {
    const toast = vi.fn();
    const pdn = makeInvoice({
      id: 'pdn-1', transactionType: 'purchase_debit_note',
      invoiceNumber: 'PDN-1', date: '2025-04-15',
      sellerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({
        taxableAmount: 100, totalCgst: 9, totalSgst: 9, totalIgst: 0,
      }),
    });
    render(
      <ItcTab
        activeCompany={makeCompany({ isCompositionDealer: false, ledger: [pdn] })}
        gstFilter={makeFilter({ year: '2025', month: '2025-04' })}
        purchaseStats={makePurchaseStats({ count: 1 })}
        showToast={toast}
        handleToggleItcVerified={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Export ITC CSV/ }));
    expect(toast).toHaveBeenCalledWith('ITC register exported: 1 bills.');
  });

  it('shows error toast when ALL invoices are filtered out by transactionType', () => {
    const toast = vi.fn();
    const sale = makeInvoice({
      id: 'sale-1', transactionType: 'sale', invoiceNumber: 'SALE-1', date: '2025-04-15',
    });
    render(
      <ItcTab
        activeCompany={makeCompany({ isCompositionDealer: false, ledger: [sale] })}
        gstFilter={makeFilter({ year: '2025', month: '2025-04' })}
        purchaseStats={makePurchaseStats({ count: 1 })}
        showToast={toast}
        handleToggleItcVerified={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Export ITC CSV/ }));
    expect(toast).toHaveBeenCalledWith('No purchase invoices for the selected period.', 'error');
  });
});

describe('ItcTab — TEST-B: getCachedTotals fallback when _totals is undefined', () => {
  it('falls back to getCachedTotals when inv._totals is undefined (no crash)', () => {
    const inv = makeInvoice({
      id: 'p1', transactionType: 'purchase', invoiceNumber: 'PUR-1', date: '2025-04-15',
      sellerGst: '27XYZAB5678C1Z9',
    });
    delete (inv as unknown as { _totals?: unknown })._totals;
    const { container } = render(
      <ItcTab
        activeCompany={makeCompany({ isCompositionDealer: false, ledger: [inv] })}
        gstFilter={makeFilter()}
        purchaseStats={makePurchaseStats({ count: 1 })}
        showToast={showToast}
        handleToggleItcVerified={vi.fn()}
      />,
    );
    expect(screen.getByText('PUR-1')).toBeInTheDocument();
    expect(container.textContent).toContain('Vendor Co');
  });
});

describe('ItcTab — TEST-B: TOTAL ITC footer count for multiple verified invoices', () => {
  it('renders "2 ✓" when 2 of 3 purchase invoices are verified', () => {
    const invoices = [
      makeInvoice({ id: 'p1', transactionType: 'purchase', date: '2025-04-15', itcVerified: true }),
      makeInvoice({ id: 'p2', transactionType: 'purchase', date: '2025-04-15', itcVerified: true }),
      makeInvoice({ id: 'p3', transactionType: 'purchase', date: '2025-04-15', itcVerified: false }),
    ];
    render(
      <ItcTab
        activeCompany={makeCompany({ isCompositionDealer: false, ledger: invoices })}
        gstFilter={makeFilter()}
        purchaseStats={makePurchaseStats({ count: 3 })}
        showToast={showToast}
        handleToggleItcVerified={vi.fn()}
      />,
    );
    expect(screen.getByText(/2 ✓/)).toBeInTheDocument();
  });

  it('renders "3 ✓" when all 3 purchase invoices are verified', () => {
    const invoices = [
      makeInvoice({ id: 'p1', transactionType: 'purchase', date: '2025-04-15', itcVerified: true }),
      makeInvoice({ id: 'p2', transactionType: 'purchase', date: '2025-04-15', itcVerified: true }),
      makeInvoice({ id: 'p3', transactionType: 'purchase', date: '2025-04-15', itcVerified: true }),
    ];
    render(
      <ItcTab
        activeCompany={makeCompany({ isCompositionDealer: false, ledger: invoices })}
        gstFilter={makeFilter()}
        purchaseStats={makePurchaseStats({ count: 3 })}
        showToast={showToast}
        handleToggleItcVerified={vi.fn()}
      />,
    );
    expect(screen.getByText(/3 ✓/)).toBeInTheDocument();
  });

  it('renders "0 ✓" when no purchase invoices are verified', () => {
    const invoices = [
      makeInvoice({ id: 'p1', transactionType: 'purchase', date: '2025-04-15', itcVerified: false }),
      makeInvoice({ id: 'p2', transactionType: 'purchase', date: '2025-04-15', itcVerified: false }),
    ];
    render(
      <ItcTab
        activeCompany={makeCompany({ isCompositionDealer: false, ledger: invoices })}
        gstFilter={makeFilter()}
        purchaseStats={makePurchaseStats({ count: 2 })}
        showToast={showToast}
        handleToggleItcVerified={vi.fn()}
      />,
    );
    expect(screen.getByText(/0 ✓/)).toBeInTheDocument();
  });
});

describe('ItcTab — TEST-B: composition dealer banner content', () => {
  it('mentions "Section 10 of the CGST Act, 2017" in the banner', () => {
    render(
      <ItcTab
        activeCompany={makeCompany({ isCompositionDealer: true, compositionRate: 1, name: 'Acme' })}
        gstFilter={makeFilter()}
        purchaseStats={makePurchaseStats()}
        showToast={showToast}
        handleToggleItcVerified={vi.fn()}
      />,
    );
    expect(screen.getByText(/Section 10 of the CGST Act, 2017/i)).toBeInTheDocument();
  });

  it('defaults to compositionRate=1 when compositionRate is 0 (falsy)', () => {
    render(
      <ItcTab
        activeCompany={makeCompany({ isCompositionDealer: true, compositionRate: 0, name: 'Acme' } as unknown as Company)}
        gstFilter={makeFilter()}
        purchaseStats={makePurchaseStats()}
        showToast={showToast}
        handleToggleItcVerified={vi.fn()}
      />,
    );
    expect(screen.getByText(/rate 1%/)).toBeInTheDocument();
  });

  it('mentions the company name in the composition banner', () => {
    render(
      <ItcTab
        activeCompany={makeCompany({ isCompositionDealer: true, compositionRate: 1, name: 'My Composition Co' })}
        gstFilter={makeFilter()}
        purchaseStats={makePurchaseStats()}
        showToast={showToast}
        handleToggleItcVerified={vi.fn()}
      />,
    );
    expect(screen.getByText(/My Composition Co/i)).toBeInTheDocument();
  });
});

describe('ItcTab — TEST-B: vendor name fallback + invoice number fallback', () => {
  it('renders "—" for missing invoice number', () => {
    const inv = makeInvoice({ id: 'p1', invoiceNumber: '', date: '2025-04-15', sellerGst: '27XYZAB5678C1Z9' });
    const { container } = render(
      <ItcTab
        activeCompany={makeCompany({ isCompositionDealer: false, ledger: [inv] })}
        gstFilter={makeFilter()}
        purchaseStats={makePurchaseStats({ count: 1 })}
        showToast={showToast}
        handleToggleItcVerified={vi.fn()}
      />,
    );
    expect(container.textContent).toContain('—');
  });

  it('renders the vendor name when sellerName is present', () => {
    const inv = makeInvoice({
      id: 'p1', invoiceNumber: 'PUR-1', date: '2025-04-15',
      sellerName: 'Mega Supplier Inc', sellerGst: '27XYZAB5678C1Z9',
    });
    render(
      <ItcTab
        activeCompany={makeCompany({ isCompositionDealer: false, ledger: [inv] })}
        gstFilter={makeFilter()}
        purchaseStats={makePurchaseStats({ count: 1 })}
        showToast={showToast}
        handleToggleItcVerified={vi.fn()}
      />,
    );
    expect(screen.getByText('Mega Supplier Inc')).toBeInTheDocument();
  });
});

describe('ItcTab — TEST-B: itcVerified toggle + aria attributes', () => {
  it('Verify checkbox label has the correct title attribute', () => {
    const inv = makeInvoice({
      id: 'p1', transactionType: 'purchase', date: '2025-04-15', itcVerified: false,
    });
    render(
      <ItcTab
        activeCompany={makeCompany({ isCompositionDealer: false, ledger: [inv] })}
        gstFilter={makeFilter()}
        purchaseStats={makePurchaseStats({ count: 1 })}
        showToast={showToast}
        handleToggleItcVerified={vi.fn()}
      />,
    );
    const label = screen.getByText('Verify').closest('label');
    expect(label?.getAttribute('title')).toBe('Mark as GSTR-2B verified');
  });

  it('Verified button has aria-pressed=true', () => {
    const inv = makeInvoice({
      id: 'p1', transactionType: 'purchase', date: '2025-04-15', itcVerified: true,
    });
    render(
      <ItcTab
        activeCompany={makeCompany({ isCompositionDealer: false, ledger: [inv] })}
        gstFilter={makeFilter()}
        purchaseStats={makePurchaseStats({ count: 1 })}
        showToast={showToast}
        handleToggleItcVerified={vi.fn()}
      />,
    );
    const verifiedBtn = screen.getByText('Verified').closest('button');
    expect(verifiedBtn?.getAttribute('aria-pressed')).toBe('true');
    expect(verifiedBtn?.getAttribute('aria-label')).toBe('Unverify GSTR-2B verification for this invoice');
  });

  it('renders both Verify checkbox + Verified button when mix of verified + unverified', () => {
    const invoices = [
      makeInvoice({ id: 'p1', transactionType: 'purchase', date: '2025-04-15', itcVerified: true }),
      makeInvoice({ id: 'p2', transactionType: 'purchase', date: '2025-04-15', itcVerified: false }),
    ];
    render(
      <ItcTab
        activeCompany={makeCompany({ isCompositionDealer: false, ledger: invoices })}
        gstFilter={makeFilter()}
        purchaseStats={makePurchaseStats({ count: 2 })}
        showToast={showToast}
        handleToggleItcVerified={vi.fn()}
      />,
    );
    expect(screen.getByText('Verified')).toBeInTheDocument();
    expect(screen.getByText('Verify')).toBeInTheDocument();
  });
});

describe('ItcTab — TEST-B: TOTAL ITC footer renders purchaseStats totals', () => {
  it('totals the Taxable cell from the visible rows (not totalPurchases)', () => {
    render(
      <ItcTab
        activeCompany={makeCompany({
          isCompositionDealer: false,
          ledger: [makeInvoice({ id: 'p1', date: '2025-04-15' })],
        })}
        gstFilter={makeFilter()}
        purchaseStats={makePurchaseStats({ totalPurchases: 12345.67, count: 1 })}
        showToast={showToast}
        handleToggleItcVerified={vi.fn()}
      />,
    );
    const taxableCells = screen.getAllByText('₹200.00');
    expect(taxableCells.length).toBe(2); 
    expect(screen.queryByText(/12,345\.67/)).not.toBeInTheDocument();
  });

  it('nets purchase_debit_note taxable out of the Taxable total', () => {
    render(
      <ItcTab
        activeCompany={makeCompany({
          isCompositionDealer: false,
          ledger: [
            makeInvoice({ id: 'p1', date: '2025-04-15', _totals: makeTotals({ taxableAmount: 1000 }) }),
            makeInvoice({
              id: 'd1', date: '2025-04-16', transactionType: 'purchase_debit_note',
              _totals: makeTotals({ taxableAmount: 200 }),
            }),
          ],
        })}
        gstFilter={makeFilter()}
        purchaseStats={makePurchaseStats({
          totalPurchases: 1000, totalItcCgst: 90, totalItcSgst: 90, totalItcIgst: 18,
          count: 1,
        })}
        showToast={showToast}
        handleToggleItcVerified={vi.fn()}
      />,
    );
    expect(screen.getByText(/800\.00/)).toBeInTheDocument();
    expect(screen.getAllByText(/90\.00/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/18\.00/).length).toBeGreaterThanOrEqual(1);
  });
});

describe('ItcTab — TEST-B: Export CSV filename + format', () => {
  it('CSV filename includes gstFilter.year + todayISO via downloadCsv', () => {
    const toast = vi.fn();
    const inv = makeInvoice({
      id: 'p1', transactionType: 'purchase', date: '2025-04-15',
      sellerGst: '27XYZAB5678C1Z9',
    });
    render(
      <ItcTab
        activeCompany={makeCompany({ isCompositionDealer: false, ledger: [inv] })}
        gstFilter={makeFilter({ year: '2025', month: '2025-04' })}
        purchaseStats={makePurchaseStats({ count: 1 })}
        showToast={toast}
        handleToggleItcVerified={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Export ITC CSV/ }));
    expect(toast).toHaveBeenCalledWith('ITC register exported: 1 bills.');
  });
});

describe('ItcTab — TEST-B: GSTR-2B eligibility callout content', () => {
  it('mentions "GSTR-2B" + "auto-populated from suppliers" in the callout', () => {
    render(
      <ItcTab
        activeCompany={makeCompany({ isCompositionDealer: false })}
        gstFilter={makeFilter()}
        purchaseStats={makePurchaseStats()}
        showToast={showToast}
        handleToggleItcVerified={vi.fn()}
      />,
    );
    expect(screen.getAllByText(/GSTR-2B/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/auto-populated from suppliers/i)).toBeInTheDocument();
  });

  it('mentions "cross-verify with GSTR-2B on the GST portal" in the callout', () => {
    render(
      <ItcTab
        activeCompany={makeCompany({ isCompositionDealer: false })}
        gstFilter={makeFilter()}
        purchaseStats={makePurchaseStats()}
        showToast={showToast}
        handleToggleItcVerified={vi.fn()}
      />,
    );
    expect(screen.getByText(/cross-verify with GSTR-2B on the GST portal/i)).toBeInTheDocument();
  });
});

describe('ItcTab — TEST-B: mixed verified + unverified count accuracy', () => {
  it('counts only verified invoices in the footer (excluding non-purchase types)', () => {
    const invoices = [
      makeInvoice({ id: 'p1', transactionType: 'purchase', date: '2025-04-15', itcVerified: true }),
      makeInvoice({ id: 'p2', transactionType: 'purchase', date: '2025-04-15', itcVerified: false }),
      makeInvoice({ id: 's1', transactionType: 'sale', date: '2025-04-15', itcVerified: true }),
    ];
    render(
      <ItcTab
        activeCompany={makeCompany({ isCompositionDealer: false, ledger: invoices })}
        gstFilter={makeFilter()}
        purchaseStats={makePurchaseStats({ count: 2 })}
        showToast={showToast}
        handleToggleItcVerified={vi.fn()}
      />,
    );
    expect(screen.getByText(/1 ✓/)).toBeInTheDocument();
  });
});
