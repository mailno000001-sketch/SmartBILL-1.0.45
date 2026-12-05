import { describe, it, expect, vi, afterEach, beforeAll } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import ItcTab from '@/components/smartbill/panels/gst/ItcTab';
import type { Company, Invoice, InvoiceItem, InvoiceTotals } from '@/types';
import type { GstFilter, PurchaseStats, ShowToast } from '@/components/smartbill/panels/gst/gstReportsTypes';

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
    id: 'inv-1', transactionType: 'purchase', invoiceNumber: 'PUR-001', currency: 'INR',
    date: '2025-04-15', dueDate: '',
    sellerName: 'Vendor Co', sellerAddress: '', sellerGst: '27XYZAB5678C1Z9', sellerPan: '', sellerUdyam: '',
    buyerName: 'Acme', buyerAddress: '', buyerGst: '', buyerPan: '', buyerUdyam: '',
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
    totalPurchases: 500,
    totalItcCgst: 30,
    totalItcSgst: 30,
    totalItcIgst: 10,
    totalItc: 70,
    totalPaid: 200,
    totalOutstanding: 300,
    count: 2,
    ...overrides,
  };
}

const showToast: ShowToast = vi.fn();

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

describe('ItcTab — composition dealer', () => {
  it('renders the Composition Scheme banner when activeCompany.isCompositionDealer', () => {
    render(
      <ItcTab
        activeCompany={makeCompany({ isCompositionDealer: true, compositionRate: 1, name: 'Acme' })}
        gstFilter={makeFilter()}
        purchaseStats={makePurchaseStats()}
        showToast={showToast}
        handleToggleItcVerified={vi.fn()}
      />,
    );
    expect(screen.getByText('Composition Scheme — No ITC')).toBeInTheDocument();
  });

  it('mentions the composition rate in the warning text', () => {
    render(
      <ItcTab
        activeCompany={makeCompany({ isCompositionDealer: true, compositionRate: 6, name: 'Acme' })}
        gstFilter={makeFilter()}
        purchaseStats={makePurchaseStats()}
        showToast={showToast}
        handleToggleItcVerified={vi.fn()}
      />,
    );
    expect(screen.getByText(/rate 6%/)).toBeInTheDocument();
  });

  it('does NOT render the ITC Summary heading when composition dealer', () => {
    render(
      <ItcTab
        activeCompany={makeCompany({ isCompositionDealer: true, compositionRate: 1 })}
        gstFilter={makeFilter()}
        purchaseStats={makePurchaseStats()}
        showToast={showToast}
        handleToggleItcVerified={vi.fn()}
      />,
    );
    expect(screen.queryByText('Input Tax Credit (ITC) Summary')).not.toBeInTheDocument();
  });
});

describe('ItcTab — regular dealer', () => {
  it('renders the ITC Summary heading', () => {
    render(
      <ItcTab
        activeCompany={makeCompany({ isCompositionDealer: false })}
        gstFilter={makeFilter()}
        purchaseStats={makePurchaseStats()}
        showToast={showToast}
        handleToggleItcVerified={vi.fn()}
      />,
    );
    expect(screen.getByText('Input Tax Credit (ITC) Summary')).toBeInTheDocument();
  });

  it('renders the GSTR-2B eligibility callout', () => {
    render(
      <ItcTab
        activeCompany={makeCompany({ isCompositionDealer: false })}
        gstFilter={makeFilter()}
        purchaseStats={makePurchaseStats()}
        showToast={showToast}
        handleToggleItcVerified={vi.fn()}
      />,
    );
    expect(screen.getByText('ITC Eligibility Check')).toBeInTheDocument();
  });

  it('renders the table headers', () => {
    render(
      <ItcTab
        activeCompany={makeCompany({
          isCompositionDealer: false,
          ledger: [makeInvoice()],
        })}
        gstFilter={makeFilter()}
        purchaseStats={makePurchaseStats()}
        showToast={showToast}
        handleToggleItcVerified={vi.fn()}
      />,
    );
    expect(screen.getByText('Date')).toBeInTheDocument();
    expect(screen.getByText('Vendor')).toBeInTheDocument();
    expect(screen.getByText('Inv No')).toBeInTheDocument();
    expect(screen.getByText('Taxable')).toBeInTheDocument();
    expect(screen.getByText('CGST')).toBeInTheDocument();
    expect(screen.getByText('SGST')).toBeInTheDocument();
    expect(screen.getByText('IGST')).toBeInTheDocument();
    expect(screen.getByText('ITC')).toBeInTheDocument();
    expect(screen.getAllByText('GSTR-2B').length).toBeGreaterThanOrEqual(1);
  });

  it('renders the TOTAL ITC footer row', () => {
    render(
      <ItcTab
        activeCompany={makeCompany({
          isCompositionDealer: false,
          ledger: [makeInvoice()],
        })}
        gstFilter={makeFilter()}
        purchaseStats={makePurchaseStats()}
        showToast={showToast}
        handleToggleItcVerified={vi.fn()}
      />,
    );
    expect(screen.getByText('TOTAL ITC')).toBeInTheDocument();
  });

  it('renders the empty-state message when there are no purchase invoices', () => {
    render(
      <ItcTab
        activeCompany={makeCompany({ isCompositionDealer: false })}
        gstFilter={makeFilter()}
        purchaseStats={makePurchaseStats({ count: 0 })}
        showToast={showToast}
        handleToggleItcVerified={vi.fn()}
      />,
    );
    expect(screen.getByText('No purchase bills for this period.')).toBeInTheDocument();
  });

  it('renders the vendor name from sellerName', () => {
    render(
      <ItcTab
        activeCompany={makeCompany({
          isCompositionDealer: false,
          ledger: [makeInvoice({ sellerName: 'Vendor Inc' })],
        })}
        gstFilter={makeFilter()}
        purchaseStats={makePurchaseStats()}
        showToast={showToast}
        handleToggleItcVerified={vi.fn()}
      />,
    );
    expect(screen.getByText('Vendor Inc')).toBeInTheDocument();
  });

  it('renders em-dash for missing vendor name', () => {
    render(
      <ItcTab
        activeCompany={makeCompany({
          isCompositionDealer: false,
          ledger: [makeInvoice({ sellerName: '' })],
        })}
        gstFilter={makeFilter()}
        purchaseStats={makePurchaseStats()}
        showToast={showToast}
        handleToggleItcVerified={vi.fn()}
      />,
    );
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(1);
  });

  it('renders "Yes" ITC badge when sellerGst is present', () => {
    render(
      <ItcTab
        activeCompany={makeCompany({
          isCompositionDealer: false,
          ledger: [makeInvoice({ sellerGst: '27XYZAB5678C1Z9' })],
        })}
        gstFilter={makeFilter()}
        purchaseStats={makePurchaseStats()}
        showToast={showToast}
        handleToggleItcVerified={vi.fn()}
      />,
    );
    expect(screen.getByText('Yes')).toBeInTheDocument();
  });

  it('renders "No GST" ITC badge when sellerGst is empty', () => {
    render(
      <ItcTab
        activeCompany={makeCompany({
          isCompositionDealer: false,
          ledger: [makeInvoice({ sellerGst: '' })],
        })}
        gstFilter={makeFilter()}
        purchaseStats={makePurchaseStats()}
        showToast={showToast}
        handleToggleItcVerified={vi.fn()}
      />,
    );
    expect(screen.getByText('No GST')).toBeInTheDocument();
  });

  it('renders the Export ITC CSV button', () => {
    render(
      <ItcTab
        activeCompany={makeCompany({ isCompositionDealer: false })}
        gstFilter={makeFilter()}
        purchaseStats={makePurchaseStats()}
        showToast={showToast}
        handleToggleItcVerified={vi.fn()}
      />,
    );
    expect(screen.getByRole('button', { name: /Export ITC CSV/ })).toBeInTheDocument();
  });

  it('disables the Export ITC CSV button when purchaseStats.count is 0', () => {
    render(
      <ItcTab
        activeCompany={makeCompany({ isCompositionDealer: false })}
        gstFilter={makeFilter()}
        purchaseStats={makePurchaseStats({ count: 0 })}
        showToast={showToast}
        handleToggleItcVerified={vi.fn()}
      />,
    );
    expect(screen.getByRole('button', { name: /Export ITC CSV/ }).hasAttribute('disabled')).toBe(true);
  });

  it('shows error toast when Export clicked with no purchase invoices', () => {
    const toast = vi.fn();
    render(
      <ItcTab
        activeCompany={makeCompany({
          isCompositionDealer: false,
          ledger: [makeInvoice({ id: 'p1', transactionType: 'purchase', date: '2025-12-15' })],
        })}
        gstFilter={makeFilter({ year: '2025', month: '2025-04' })}
        purchaseStats={makePurchaseStats({ count: 1 })}
        showToast={toast}
        handleToggleItcVerified={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Export ITC CSV/ }));
    expect(toast).toHaveBeenCalledWith('No purchase invoices for the selected period.', 'error');
  });

  it('shows success toast when Export clicked with matching invoices', () => {
    const toast = vi.fn();
    render(
      <ItcTab
        activeCompany={makeCompany({
          isCompositionDealer: false,
          ledger: [makeInvoice({ id: 'p1', transactionType: 'purchase', date: '2025-04-15' })],
        })}
        gstFilter={makeFilter({ year: '2025', month: '2025-04' })}
        purchaseStats={makePurchaseStats({ count: 1 })}
        showToast={toast}
        handleToggleItcVerified={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Export ITC CSV/ }));
    expect(toast).toHaveBeenCalledWith(expect.stringContaining('ITC register exported: 1 bills.'));
  });

  it('renders the Verify label when itcVerified is false', () => {
    render(
      <ItcTab
        activeCompany={makeCompany({
          isCompositionDealer: false,
          ledger: [makeInvoice({ itcVerified: false })],
        })}
        gstFilter={makeFilter()}
        purchaseStats={makePurchaseStats()}
        showToast={showToast}
        handleToggleItcVerified={vi.fn()}
      />,
    );
    expect(screen.getByText('Verify')).toBeInTheDocument();
  });

  it('renders the Verified button when itcVerified is true', () => {
    render(
      <ItcTab
        activeCompany={makeCompany({
          isCompositionDealer: false,
          ledger: [makeInvoice({ itcVerified: true })],
        })}
        gstFilter={makeFilter()}
        purchaseStats={makePurchaseStats()}
        showToast={showToast}
        handleToggleItcVerified={vi.fn()}
      />,
    );
    expect(screen.getByText('Verified')).toBeInTheDocument();
  });

  it('calls handleToggleItcVerified(inv.id, false) when Verify checkbox clicked', () => {
    const toggle = vi.fn();
    render(
      <ItcTab
        activeCompany={makeCompany({
          isCompositionDealer: false,
          ledger: [makeInvoice({ id: 'pur-1', itcVerified: false })],
        })}
        gstFilter={makeFilter()}
        purchaseStats={makePurchaseStats()}
        showToast={showToast}
        handleToggleItcVerified={toggle}
      />,
    );
    const checkbox = screen.getByRole('checkbox') as HTMLInputElement;
    fireEvent.click(checkbox);
    expect(toggle).toHaveBeenCalledWith('pur-1', false);
  });

  it('calls handleToggleItcVerified(inv.id, true) when Verified button clicked', () => {
    const toggle = vi.fn();
    render(
      <ItcTab
        activeCompany={makeCompany({
          isCompositionDealer: false,
          ledger: [makeInvoice({ id: 'pur-2', itcVerified: true })],
        })}
        gstFilter={makeFilter()}
        purchaseStats={makePurchaseStats()}
        showToast={showToast}
        handleToggleItcVerified={toggle}
      />,
    );
    fireEvent.click(screen.getByText('Verified'));
    expect(toggle).toHaveBeenCalledWith('pur-2', true);
  });

  it('counts verified invoices in the footer (1 ✓)', () => {
    render(
      <ItcTab
        activeCompany={makeCompany({
          isCompositionDealer: false,
          ledger: [
            makeInvoice({ id: 'p1', itcVerified: true }),
            makeInvoice({ id: 'p2', itcVerified: false }),
          ],
        })}
        gstFilter={makeFilter()}
        purchaseStats={makePurchaseStats()}
        showToast={showToast}
        handleToggleItcVerified={vi.fn()}
      />,
    );
    expect(screen.getByText(/1 ✓/)).toBeInTheDocument();
  });
});
