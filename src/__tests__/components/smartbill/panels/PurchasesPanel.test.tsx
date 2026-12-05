import { describe, it, expect, vi, afterEach, beforeAll } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import PurchasesPanel from '@/components/smartbill/panels/PurchasesPanel';
import {
  getSelect,
  getSelectOptions,
  selectOptionByValue,
  expectSelectValue,
} from '@/__tests__/helpers/themed-select';
import type {
  Company,
  Invoice,
  InvoiceItem,
  InvoiceTotals,
  LedgerFilter,
} from '@/types';
import React from 'react';

beforeAll(() => {
  if (typeof globalThis.ResizeObserver === 'undefined') {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
  }
});

vi.mock('@tanstack/react-virtual', () => ({
  useVirtualizer: (opts: {
    count: number;
    estimateSize: () => number;
    getScrollElement: () => HTMLElement | null;
    measureElement: (_el: HTMLElement) => number;
  }) => {
    try { opts.getScrollElement?.(); } catch {  }
    try { opts.measureElement?.(document.createElement('div')); } catch {  }
    return {
      getTotalSize: () => opts.count * opts.estimateSize(),
      getVirtualItems: () =>
        Array.from({ length: opts.count }, (_, i) => ({
          index: i,
          start: i * opts.estimateSize(),
          key: `virt-${i}`,
          size: opts.estimateSize(),
          lane: 0,
        })),
      measureElement: () => {},
    };
  },
}));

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

function makePurchase(overrides: Partial<Invoice> = {}): Invoice {
  return {
    id: 'pur-1', transactionType: 'purchase', invoiceNumber: 'PUR-001', currency: 'INR',
    date: '2025-04-15', dueDate: '',
    sellerName: 'Vendor Co', sellerAddress: '123 Vendor St', sellerGst: '27VENDO1234A1Z5', sellerPan: '', sellerUdyam: '',
    buyerName: 'MyCo', buyerAddress: '456 Buyer St', buyerGst: '27AAACA1234A1Z5', buyerPan: '', buyerUdyam: '',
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
    _totals: makeTotals({ taxableAmount: 200, totalCgst: 18, totalSgst: 18, totalIgst: 0, grandTotal: 236, balance: 236, status: 'Unpaid' }),
    ...overrides,
  } as unknown as Invoice;
}

function makeCompany(overrides: Partial<Company> = {}): Company {
  return {
    id: 'c1', name: 'Acme', gstNo: '27AAACA1234A1Z5', panNo: 'AAACA1234A', udyogAadhaar: 'UDYAM-1234',
    address: '123 Business Rd', bankDetails: 'HDFC', defaultNotes: 'Thanks', terms: 'T&C',
    logo: null, ledger: [], parties: [], products: [], templates: [],
    ...overrides,
  } as unknown as Company;
}

function makeLedgerFilter(overrides: Partial<LedgerFilter> = {}): LedgerFilter {
  return {
    query: '', year: '', month: '', status: '',
    ...overrides,
  };
}

function makePurchaseStats(overrides: Partial<{
  totalPurchases: number;
  totalItcCgst: number;
  totalItcSgst: number;
  totalItcIgst: number;
  totalItc: number;
  totalPaid: number;
  totalOutstanding: number;
  count: number;
}> = {}) {
  return {
    totalPurchases: 50000,
    totalItcCgst: 4500,
    totalItcSgst: 4500,
    totalItcIgst: 0,
    totalItc: 9000,
    totalPaid: 30000,
    totalOutstanding: 20000,
    count: 5,
    ...overrides,
  };
}

function makeProps(overrides: Record<string, unknown> = {}): any {
  return {
    filteredPurchases: [],
    purchaseStats: makePurchaseStats(),
    ledgerFilter: makeLedgerFilter(),
    setLedgerFilter: vi.fn(),
    activeCompany: makeCompany(),
    showToast: vi.fn(),
    confirmAction: vi.fn(),
    navigateTo: vi.fn(),
    setInvoice: vi.fn(),
    setPreviewMode: vi.fn(),
    setPaymentModal: vi.fn(),
    updateActiveCompanyFn: vi.fn(),
    logAction: vi.fn(),
    ...overrides,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('PurchasesPanel — header & sr-only heading', () => {
  it('renders the Purchase Register section title + sr-only Purchases h1', () => {
    render(<PurchasesPanel {...makeProps()} />);
    expect(screen.getByText('Purchase Register')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Purchases' })).toBeInTheDocument();
  });

  it('renders the "New Purchase" toolbar button', () => {
    render(<PurchasesPanel {...makeProps()} />);
    expect(screen.getByRole('button', { name: /New Purchase/i })).toBeInTheDocument();
  });
});

describe('PurchasesPanel — summary stat cards', () => {
  it('renders the Total Purchases / ITC / Outstanding to Vendors stat cards', () => {
    render(<PurchasesPanel {...makeProps()} />);
    expect(screen.getByText('Total Purchases')).toBeInTheDocument();
    expect(screen.getByText('Input Tax Credit (ITC)')).toBeInTheDocument();
    expect(screen.getByText('Outstanding to Vendors')).toBeInTheDocument();
  });

  it('renders the ITC breakdown (CGST / SGST / IGST) in the ITC card', () => {
    const { container } = render(<PurchasesPanel {...makeProps({
      purchaseStats: makePurchaseStats({ totalItcCgst: 4500, totalItcSgst: 4500, totalItcIgst: 0 }),
    })} />);
    expect(container.textContent).toContain('CGST');
    expect(container.textContent).toContain('SGST');
    expect(container.textContent).toContain('IGST');
  });

  it('renders the bill-count subtext in the Total Purchases card', () => {
    render(<PurchasesPanel {...makeProps({
      purchaseStats: makePurchaseStats({ count: 7 }),
    })} />);
    expect(screen.getByText(/7 bills/i)).toBeInTheDocument();
  });

  it('renders the bill-count subtext with singular "bill" when count is 1', () => {
    render(<PurchasesPanel {...makeProps({
      purchaseStats: makePurchaseStats({ count: 1 }),
    })} />);
    expect(screen.getByText(/1 bill/i)).toBeInTheDocument();
  });

  it('formats the Total Purchases stat value via formatCurrency', () => {
    const { container } = render(<PurchasesPanel {...makeProps({
      purchaseStats: makePurchaseStats({ totalPurchases: 123456.78, totalItc: 0, totalOutstanding: 0 }),
    })} />);
    expect(container.textContent).toContain('₹1,23,456.78');
  });

  it('formats the Outstanding stat value via formatCurrency (in destructive color)', () => {
    const { container } = render(<PurchasesPanel {...makeProps({
      purchaseStats: makePurchaseStats({ totalOutstanding: 4200 }),
    })} />);
    expect(container.textContent).toContain('₹4,200.00');
  });

  it('formats the Total ITC stat value via formatCurrency', () => {
    const { container } = render(<PurchasesPanel {...makeProps({
      purchaseStats: makePurchaseStats({ totalItc: 18750, totalPurchases: 0, totalOutstanding: 0 }),
    })} />);
    expect(container.textContent).toContain('₹18,750.00');
  });

  it('renders the CGST / SGST / IGST breakdown values in the ITC card', () => {
    const { container } = render(<PurchasesPanel {...makeProps({
      purchaseStats: makePurchaseStats({ totalItcCgst: 100, totalItcSgst: 200, totalItcIgst: 300 }),
    })} />);
    expect(container.textContent).toContain('₹100.00');
    expect(container.textContent).toContain('₹200.00');
    expect(container.textContent).toContain('₹300.00');
  });
});

describe('PurchasesPanel — empty state', () => {
  it('shows the "No purchase bills yet" empty state when no purchases exist', () => {
    render(<PurchasesPanel {...makeProps({ filteredPurchases: [] })} />);
    expect(screen.getByText('No purchase bills yet')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Create First Purchase/i })).toBeInTheDocument();
  });

  it('shows the "No purchases match your filters" empty state when filters are active', () => {
    render(<PurchasesPanel {...makeProps({
      filteredPurchases: [],
      ledgerFilter: makeLedgerFilter({ query: 'foo' }),
    })} />);
    expect(screen.getByText('No purchases match your filters')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Clear All Filters/i })).toBeInTheDocument();
  });

  it('shows the empty-state hint copy "Try adjusting the search..." when filters active', () => {
    render(<PurchasesPanel {...makeProps({
      filteredPurchases: [],
      ledgerFilter: makeLedgerFilter({ year: '2025' }),
    })} />);
    expect(screen.getByText(/Try adjusting the search or filter criteria above/i)).toBeInTheDocument();
  });

  it('shows the empty-state hint copy "Scan a vendor bill..." when no filters active', () => {
    render(<PurchasesPanel {...makeProps({ filteredPurchases: [] })} />);
    expect(screen.getByText(/Scan a vendor bill or create one manually/i)).toBeInTheDocument();
  });

  it('"Create First Purchase" button calls handleNewPurchase flow', () => {
    const setInvoice = vi.fn();
    const setPreviewMode = vi.fn();
    const navigateTo = vi.fn();
    render(<PurchasesPanel {...makeProps({
      filteredPurchases: [],
      setInvoice, setPreviewMode, navigateTo,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Create First Purchase/i }));
    expect(setInvoice).toHaveBeenCalledTimes(1);
    expect(setPreviewMode).toHaveBeenCalledWith('single');
    expect(navigateTo).toHaveBeenCalledWith('edit', { force: true }); 
  });

  it('"Clear All Filters" button resets query/year/month but preserves status', () => {
    const setLedgerFilter = vi.fn();
    render(<PurchasesPanel {...makeProps({
      filteredPurchases: [],
      ledgerFilter: makeLedgerFilter({ query: 'foo', year: '2025', month: '04', status: 'Paid' }),
      setLedgerFilter,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Clear All Filters/i }));
    expect(setLedgerFilter).toHaveBeenCalledWith(expect.any(Function));
    const updater = setLedgerFilter.mock.calls[0][0] as (_prev: LedgerFilter) => LedgerFilter;
    const next = updater({ query: 'foo', year: '2025', month: '04', status: 'Paid' });
    expect(next).toEqual({ query: '', year: '', month: '', status: 'Paid' });
  });
});

describe('PurchasesPanel — purchase rows', () => {
  it('renders the invoice number, vendor name, and taxable amount per row', () => {
    render(<PurchasesPanel {...makeProps({
      filteredPurchases: [makePurchase({ invoiceNumber: 'PUR-42', sellerName: 'Acme Vendor' })],
    })} />);
    expect(screen.getByText('PUR-42')).toBeInTheDocument();
    expect(screen.getByText('Acme Vendor')).toBeInTheDocument();
  });

  it('renders the status badge (Paid / Partial / Unpaid)', () => {
    const { container } = render(<PurchasesPanel {...makeProps({
      filteredPurchases: [makePurchase({
        _totals: makeTotals({ status: 'Paid', grandTotal: 236, balance: 0 }),
      })],
    })} />);
    const tbody = container.querySelector('tbody');
    expect(tbody?.textContent).toContain('Paid');
  });

  it('renders a "DN" badge next to the invoice number for debit-note purchases', () => {
    render(<PurchasesPanel {...makeProps({
      filteredPurchases: [makePurchase({ transactionType: 'purchase_debit_note', invoiceNumber: 'DN-1' })],
    })} />);
    expect(screen.getByText('DN')).toBeInTheDocument();
    expect(screen.getByText('DN-1')).toBeInTheDocument();
  });

  it('does NOT render a "DN" badge for normal purchases', () => {
    const { container } = render(<PurchasesPanel {...makeProps({
      filteredPurchases: [makePurchase({ transactionType: 'purchase', invoiceNumber: 'PUR-1' })],
    })} />);
    expect(container.querySelector('tbody')?.textContent).not.toMatch(/\bDN\b/);
  });

  it('treats missing transactionType as a sale (no DN badge)', () => {
    const { container } = render(<PurchasesPanel {...makeProps({
      filteredPurchases: [makePurchase({ transactionType: undefined as unknown as Invoice['transactionType'], invoiceNumber: 'PUR-X' })],
    })} />);
    expect(screen.queryByText('DN')).not.toBeInTheDocument();
    expect(container.querySelector('tbody')?.textContent).not.toMatch(/\bDN\b/);
  });

  it('does NOT render a "DN" badge for sales-side "debit_note" transactions (only purchase_debit_note matches)', () => {
    const { container } = render(<PurchasesPanel {...makeProps({
      filteredPurchases: [makePurchase({ transactionType: 'debit_note', invoiceNumber: 'PDR-1' })],
    })} />);
    expect(screen.queryByText('DN')).not.toBeInTheDocument();
    expect(container.querySelector('tbody')?.textContent).not.toMatch(/\bDN\b/);
  });

  it('renders per-row action buttons: Preview, Pay Vendor, Edit, Delete, More', () => {
    render(<PurchasesPanel {...makeProps({
      filteredPurchases: [makePurchase({ invoiceNumber: 'PUR-42' })],
    })} />);
    expect(screen.getByRole('button', { name: /Preview purchase PUR-42/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Pay vendor for PUR-42/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Edit purchase PUR-42/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Delete purchase PUR-42/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /More actions for PUR-42/i })).toBeInTheDocument();
  });

  it('falls back to "Draft" when invoiceNumber is empty', () => {
    render(<PurchasesPanel {...makeProps({
      filteredPurchases: [makePurchase({ invoiceNumber: '' })],
    })} />);
    expect(screen.getByRole('button', { name: /Preview purchase Draft/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Delete purchase Draft/i })).toBeInTheDocument();
    expect(screen.getByText('Draft')).toBeInTheDocument();
  });

  it('falls back to "Unknown Vendor" when sellerName is empty', () => {
    render(<PurchasesPanel {...makeProps({
      filteredPurchases: [makePurchase({ sellerName: '' })],
    })} />);
    expect(screen.getByText('Unknown Vendor')).toBeInTheDocument();
  });

  it('renders the formatted date in the Date column (dd MMM yyyy)', () => {
    render(<PurchasesPanel {...makeProps({
      filteredPurchases: [makePurchase({ date: '2025-04-15' })],
    })} />);
    expect(screen.getByText('15/04/2025')).toBeInTheDocument();
  });

  it('renders the formatted taxable / ITC / grand total / balance amounts per row', () => {
    const { container } = render(<PurchasesPanel {...makeProps({
      filteredPurchases: [makePurchase({
        _totals: makeTotals({
          taxableAmount: 1000, totalCgst: 90, totalSgst: 90, totalIgst: 0,
          grandTotal: 1180, balance: 500, status: 'Partial',
        }),
      })],
    })} />);
    const tbody = container.querySelector('tbody');
    expect(tbody?.textContent).toContain('₹1,000.00');
    expect(tbody?.textContent).toContain('₹180.00'); 
    expect(tbody?.textContent).toContain('₹1,180.00');
    expect(tbody?.textContent).toContain('₹500.00');
  });

  it('computes ITC = round2(totalCgst + totalSgst + totalIgst) per row', () => {
    const { container } = render(<PurchasesPanel {...makeProps({
      filteredPurchases: [makePurchase({
        _totals: makeTotals({
          taxableAmount: 100, totalCgst: 11.11, totalSgst: 11.11, totalIgst: 22.22,
          grandTotal: 144.44, balance: 0, status: 'Paid',
        }),
      })],
    })} />);
    const tbody = container.querySelector('tbody');
    expect(tbody?.textContent).toContain('₹44.44');
  });

  it('uses getCachedTotals when inv._totals is missing', () => {
    const { container } = render(<PurchasesPanel {...makeProps({
      filteredPurchases: [makePurchase({
        invoiceNumber: 'PUR-NOT',
        items: [makeItem({ quantity: 1, price: 100, cgst: 9, sgst: 9, igst: 0 })],
        _totals: undefined,
      })],
    })} />);
    const tbody = container.querySelector('tbody');
    expect(tbody?.textContent).toContain('PUR-NOT');
    expect(tbody?.textContent).toContain('₹100.00');
    expect(tbody?.textContent).toContain('₹18.00');
  });

  it('assigns badge-success class when status is Paid', () => {
    const { container } = render(<PurchasesPanel {...makeProps({
      filteredPurchases: [makePurchase({
        _totals: makeTotals({ status: 'Paid', grandTotal: 100, balance: 0 }),
      })],
    })} />);
    const badge = container.querySelector('tbody span.badge-success');
    expect(badge?.textContent).toBe('Paid');
  });

  it('assigns badge-warning class when status is Partial', () => {
    const { container } = render(<PurchasesPanel {...makeProps({
      filteredPurchases: [makePurchase({
        _totals: makeTotals({ status: 'Partial', grandTotal: 100, balance: 50 }),
      })],
    })} />);
    const badge = container.querySelector('tbody span.badge-warning');
    expect(badge?.textContent).toBe('Partial');
  });

  it('assigns badge-danger class when status is Unpaid', () => {
    const { container } = render(<PurchasesPanel {...makeProps({
      filteredPurchases: [makePurchase({
        _totals: makeTotals({ status: 'Unpaid', grandTotal: 100, balance: 100 }),
      })],
    })} />);
    const badge = container.querySelector('tbody span.badge-danger');
    expect(badge?.textContent).toBe('Unpaid');
  });

  it('renders an aria-label="Purchases register" table with aria-rowcount + aria-colcount', () => {
    render(<PurchasesPanel {...makeProps({
      filteredPurchases: [makePurchase()],
    })} />);
    const table = screen.getByLabelText('Purchases register');
    expect(table.tagName).toBe('TABLE');
    expect(table.getAttribute('aria-rowcount')).toBe('2');
    expect(table.getAttribute('aria-colcount')).toBe('10');
  });

  it('sets aria-rowindex on each body row (virtualRow.index + 2)', () => {
    render(<PurchasesPanel {...makeProps({
      filteredPurchases: [
        makePurchase({ id: 'p1', invoiceNumber: 'PUR-1' }),
        makePurchase({ id: 'p2', invoiceNumber: 'PUR-2' }),
      ],
    })} />);
    const rows = screen.getAllByRole('row');
    expect(rows[1].getAttribute('aria-rowindex')).toBe('2');
    expect(rows[2].getAttribute('aria-rowindex')).toBe('3');
  });
});

describe('PurchasesPanel — filters & sort', () => {
  it('renders search input + year/month/status/sort dropdowns', () => {
    render(<PurchasesPanel {...makeProps()} />);
    expect(screen.getByLabelText(/Search purchases by vendor or bill number/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Filter by year/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Filter by month/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Filter by purchase status/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Sort purchases/i)).toBeInTheDocument();
  });

  it('shows the "Clear Filters" button when filters are active', () => {
    render(<PurchasesPanel {...makeProps({
      ledgerFilter: makeLedgerFilter({ query: 'foo' }),
    })} />);
    expect(screen.getByRole('button', { name: /Clear Filters/i })).toBeInTheDocument();
  });

  it('shows the "Clear Filters" button when only `year` is set', () => {
    render(<PurchasesPanel {...makeProps({
      ledgerFilter: makeLedgerFilter({ year: '2025' }),
    })} />);
    expect(screen.getByRole('button', { name: /Clear Filters/i })).toBeInTheDocument();
  });

  it('shows the "Clear Filters" button when only `month` is set', () => {
    render(<PurchasesPanel {...makeProps({
      ledgerFilter: makeLedgerFilter({ month: '04' }),
    })} />);
    expect(screen.getByRole('button', { name: /Clear Filters/i })).toBeInTheDocument();
  });

  it('shows the "Clear Filters" button when only `status` is set', () => {
    render(<PurchasesPanel {...makeProps({
      ledgerFilter: makeLedgerFilter({ status: 'Paid' }),
    })} />);
    expect(screen.getByRole('button', { name: /Clear Filters/i })).toBeInTheDocument();
  });

  it('does not show the "Clear Filters" button when no filters are active', () => {
    render(<PurchasesPanel {...makeProps({
      ledgerFilter: makeLedgerFilter({ query: '', year: '', month: '', status: '' }),
    })} />);
    expect(screen.queryByRole('button', { name: /Clear Filters/i })).not.toBeInTheDocument();
  });

  it('updates the search query via setLedgerFilter when typing in the search box', () => {
    const setLedgerFilter = vi.fn();
    render(<PurchasesPanel {...makeProps({ setLedgerFilter })} />);
    fireEvent.change(screen.getByLabelText(/Search purchases by vendor or bill number/i), { target: { value: 'acme' } });
    expect(setLedgerFilter).toHaveBeenCalledWith(expect.objectContaining({ query: 'acme' }));
  });

  it('calls setLedgerFilter when the search query changes', () => {
    render(<PurchasesPanel {...makeProps()} />);
    fireEvent.change(screen.getByLabelText(/Search purchases by vendor or bill number/i), { target: { value: 'acme' } });
  });

  it('updates year filter via setLedgerFilter', () => {
    const setLedgerFilter = vi.fn();
    render(<PurchasesPanel {...makeProps({ setLedgerFilter })} />);
    selectOptionByValue(getSelect('Filter by year'), '2025');
    expect(setLedgerFilter).toHaveBeenCalledWith(expect.objectContaining({ year: '2025' }));
  });

  it('updates month filter via setLedgerFilter', () => {
    const setLedgerFilter = vi.fn();
    render(<PurchasesPanel {...makeProps({ setLedgerFilter })} />);
    selectOptionByValue(getSelect('Filter by month'), '04');
    expect(setLedgerFilter).toHaveBeenCalledWith(expect.objectContaining({ month: '04' }));
  });

  it('updates status filter via setLedgerFilter', () => {
    const setLedgerFilter = vi.fn();
    render(<PurchasesPanel {...makeProps({ setLedgerFilter })} />);
    selectOptionByValue(getSelect('Filter by purchase status'), 'Paid');
    expect(setLedgerFilter).toHaveBeenCalledWith(expect.objectContaining({ status: 'Paid' }));
  });

  it('renders the 5-year window around the current year in the year filter', () => {
    render(<PurchasesPanel {...makeProps()} />);
    const values = getSelectOptions(getSelect('Filter by year')).map(o => o.value);
    const currentYear = new Date().getFullYear();
    expect(values).toEqual(['', String(currentYear - 2), String(currentYear - 1), String(currentYear), String(currentYear + 1), String(currentYear + 2)]);
  });

  it('renders "All Years" as the first option in the year filter', () => {
    render(<PurchasesPanel {...makeProps()} />);
    const options = getSelectOptions(getSelect('Filter by year'));
    expect(options[0].label).toBe('All Years');
    expect(options[0].value).toBe('');
  });

  it('renders the month filter with 12 month abbreviations + "All Months"', () => {
    render(<PurchasesPanel {...makeProps()} />);
    const options = getSelectOptions(getSelect('Filter by month'));
    const labels = options.map(o => o.label);
    expect(labels[0]).toBe('All Months');
    expect(labels).toEqual(['All Months', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']);
    expect(options.length).toBe(13);
  });

  it('renders status filter options (Unpaid, Partial, Paid, Overdue)', () => {
    render(<PurchasesPanel {...makeProps()} />);
    const optionTexts = getSelectOptions(getSelect('Filter by purchase status')).map(o => o.label);
    expect(optionTexts).toEqual(expect.arrayContaining(['All Statuses', 'Unpaid', 'Partial', 'Paid', 'Overdue']));
  });

  it('renders the sort dropdown with 4 sort options', () => {
    render(<PurchasesPanel {...makeProps()} />);
    const options = getSelectOptions(getSelect('Sort purchases'));
    expect(options.length).toBe(4);
    const texts = options.map(o => o.label);
    expect(texts).toEqual(['Date (Newest)', 'Date (Oldest)', 'Bill No (↑)', 'Bill No (↓)']);
  });

  it('defaults the sort dropdown to "date_desc"', () => {
    render(<PurchasesPanel {...makeProps()} />);
    expectSelectValue(getSelect('Sort purchases'), 'date_desc');
  });

  it('Clear Filters button resets query/year/month but preserves status', () => {
    const setLedgerFilter = vi.fn();
    render(<PurchasesPanel {...makeProps({
      ledgerFilter: makeLedgerFilter({ query: 'foo', year: '2025', month: '04', status: 'Paid' }),
      setLedgerFilter,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Clear Filters/i }));
    expect(setLedgerFilter).toHaveBeenCalledWith(expect.any(Function));
    const updater = setLedgerFilter.mock.calls[0][0] as (_prev: LedgerFilter) => LedgerFilter;
    const next = updater({ query: 'foo', year: '2025', month: '04', status: 'Paid' });
    expect(next).toEqual({ query: '', year: '', month: '', status: 'Paid' });
  });
});

describe('PurchasesPanel — sorting behavior', () => {
  it('sorts by date_desc (default): newer dates first', () => {
    render(<PurchasesPanel {...makeProps({
      filteredPurchases: [
        makePurchase({ id: 'p1', invoiceNumber: 'PUR-OLD', date: '2025-01-01' }),
        makePurchase({ id: 'p2', invoiceNumber: 'PUR-NEW', date: '2025-12-31' }),
      ],
    })} />);
    const rows = screen.getAllByRole('row');
    expect(rows[1].textContent).toContain('PUR-NEW');
    expect(rows[2].textContent).toContain('PUR-OLD');
  });

  it('sorts by date_asc: older dates first', () => {
    render(<PurchasesPanel {...makeProps({
      filteredPurchases: [
        makePurchase({ id: 'p1', invoiceNumber: 'PUR-OLD', date: '2025-01-01' }),
        makePurchase({ id: 'p2', invoiceNumber: 'PUR-NEW', date: '2025-12-31' }),
      ],
    })} />);
    selectOptionByValue(getSelect('Sort purchases'), 'date_asc');
    const rows = screen.getAllByRole('row');
    expect(rows[1].textContent).toContain('PUR-OLD');
    expect(rows[2].textContent).toContain('PUR-NEW');
  });

  it('sorts by bill_asc (numeric ascending)', () => {
    render(<PurchasesPanel {...makeProps({
      filteredPurchases: [
        makePurchase({ id: 'p1', invoiceNumber: 'PUR-100', date: '2025-04-01' }),
        makePurchase({ id: 'p2', invoiceNumber: 'PUR-9', date: '2025-04-02' }),
      ],
    })} />);
    selectOptionByValue(getSelect('Sort purchases'), 'bill_asc');
    const rows = screen.getAllByRole('row');
    expect(rows[1].textContent).toContain('PUR-9');
    expect(rows[2].textContent).toContain('PUR-100');
  });

  it('sorts by bill_desc (numeric descending)', () => {
    render(<PurchasesPanel {...makeProps({
      filteredPurchases: [
        makePurchase({ id: 'p1', invoiceNumber: 'PUR-9', date: '2025-04-01' }),
        makePurchase({ id: 'p2', invoiceNumber: 'PUR-100', date: '2025-04-02' }),
      ],
    })} />);
    selectOptionByValue(getSelect('Sort purchases'), 'bill_desc');
    const rows = screen.getAllByRole('row');
    expect(rows[1].textContent).toContain('PUR-100');
    expect(rows[2].textContent).toContain('PUR-9');
  });
});

describe('PurchasesPanel — status filter behavior (local)', () => {
  it('filters to "Paid" status when ledgerFilter.status is "Paid"', () => {
    render(<PurchasesPanel {...makeProps({
      filteredPurchases: [
        makePurchase({ id: 'p1', invoiceNumber: 'PUR-PAID', _totals: makeTotals({ status: 'Paid' }) }),
        makePurchase({ id: 'p2', invoiceNumber: 'PUR-UNPD', _totals: makeTotals({ status: 'Unpaid' }) }),
      ],
      ledgerFilter: makeLedgerFilter({ status: 'Paid' }),
    })} />);
    expect(screen.getByText('PUR-PAID')).toBeInTheDocument();
    expect(screen.queryByText('PUR-UNPD')).not.toBeInTheDocument();
  });

  it('filters to "Unpaid" status when ledgerFilter.status is "Unpaid"', () => {
    render(<PurchasesPanel {...makeProps({
      filteredPurchases: [
        makePurchase({ id: 'p1', invoiceNumber: 'PUR-PAID', _totals: makeTotals({ status: 'Paid' }) }),
        makePurchase({ id: 'p2', invoiceNumber: 'PUR-UNPD', _totals: makeTotals({ status: 'Unpaid' }) }),
      ],
      ledgerFilter: makeLedgerFilter({ status: 'Unpaid' }),
    })} />);
    expect(screen.getByText('PUR-UNPD')).toBeInTheDocument();
    expect(screen.queryByText('PUR-PAID')).not.toBeInTheDocument();
  });

  it('filters to "Partial" status when ledgerFilter.status is "Partial"', () => {
    render(<PurchasesPanel {...makeProps({
      filteredPurchases: [
        makePurchase({ id: 'p1', invoiceNumber: 'PUR-PAR', _totals: makeTotals({ status: 'Partial' }) }),
        makePurchase({ id: 'p2', invoiceNumber: 'PUR-PAID', _totals: makeTotals({ status: 'Paid' }) }),
      ],
      ledgerFilter: makeLedgerFilter({ status: 'Partial' }),
    })} />);
    expect(screen.getByText('PUR-PAR')).toBeInTheDocument();
    expect(screen.queryByText('PUR-PAID')).not.toBeInTheDocument();
  });

  it('"overdue" filter shows unpaid/partial rows with past dueDate + balance > 0', () => {
    render(<PurchasesPanel {...makeProps({
      filteredPurchases: [
        makePurchase({ id: 'p1', invoiceNumber: 'PUR-OVD', dueDate: '2020-01-01', _totals: makeTotals({ status: 'Unpaid', balance: 100 }) }),
        makePurchase({ id: 'p2', invoiceNumber: 'PUR-PAID', _totals: makeTotals({ status: 'Paid', balance: 0 }) }),
        makePurchase({ id: 'p3', invoiceNumber: 'PUR-FUTURE', dueDate: '2099-12-31', _totals: makeTotals({ status: 'Unpaid', balance: 100 }) }),
      ],
      ledgerFilter: makeLedgerFilter({ status: 'overdue' }),
    })} />);
    expect(screen.getByText('PUR-OVD')).toBeInTheDocument();
    expect(screen.queryByText('PUR-PAID')).not.toBeInTheDocument();
    expect(screen.queryByText('PUR-FUTURE')).not.toBeInTheDocument();
  });

  it('"overdue" filter computes dueDate from invoice date+30 days when dueDate is empty', () => {
    render(<PurchasesPanel {...makeProps({
      filteredPurchases: [
        makePurchase({ id: 'p1', invoiceNumber: 'PUR-OVD-NO-DUE', dueDate: '', date: '2020-01-01', _totals: makeTotals({ status: 'Unpaid', balance: 100 }) }),
      ],
      ledgerFilter: makeLedgerFilter({ status: 'overdue' }),
    })} />);
    expect(screen.getByText('PUR-OVD-NO-DUE')).toBeInTheDocument();
  });

  it('"overdue" filter excludes rows with no date AND no dueDate', () => {
    const { container } = render(<PurchasesPanel {...makeProps({
      filteredPurchases: [
        makePurchase({ id: 'p1', invoiceNumber: 'PUR-NODATE', dueDate: '', date: '', _totals: makeTotals({ status: 'Unpaid', balance: 100 }) }),
      ],
      ledgerFilter: makeLedgerFilter({ status: 'overdue' }),
    })} />);
    expect(screen.queryByText('PUR-NODATE')).not.toBeInTheDocument();
    const tbody = container.querySelector('tbody');
    expect(tbody?.querySelectorAll('tr').length).toBe(0);
  });

  it('"overdue" filter falls back to "Unpaid" when totals.status is missing (|| "Unpaid")', () => {
    render(<PurchasesPanel {...makeProps({
      filteredPurchases: [
        makePurchase({
          id: 'p1', invoiceNumber: 'PUR-OVD-NOSTATUS', dueDate: '2020-01-01',
          _totals: makeTotals({ status: undefined as unknown as InvoiceTotals['status'], balance: 100 }),
        }),
      ],
      ledgerFilter: makeLedgerFilter({ status: 'overdue' }),
    })} />);
    expect(screen.getByText('PUR-OVD-NOSTATUS')).toBeInTheDocument();
  });

  it('"overdue" filter excludes rows where balance is 0 (regardless of status)', () => {
    render(<PurchasesPanel {...makeProps({
      filteredPurchases: [
        makePurchase({
          id: 'p1', invoiceNumber: 'PUR-ZERO-BAL', dueDate: '2020-01-01',
          _totals: makeTotals({ status: 'Unpaid', balance: 0 }),
        }),
      ],
      ledgerFilter: makeLedgerFilter({ status: 'overdue' }),
    })} />);
    expect(screen.queryByText('PUR-ZERO-BAL')).not.toBeInTheDocument();
  });

  it('"overdue" filter excludes Paid rows (s !== \'Paid\' branch)', () => {
    render(<PurchasesPanel {...makeProps({
      filteredPurchases: [
        makePurchase({
          id: 'p1', invoiceNumber: 'PUR-PAID-OVD', dueDate: '2020-01-01',
          _totals: makeTotals({ status: 'Paid', balance: 100 }),
        }),
      ],
      ledgerFilter: makeLedgerFilter({ status: 'overdue' }),
    })} />);
    expect(screen.queryByText('PUR-PAID-OVD')).not.toBeInTheDocument();
  });

  it('"overdue" filter excludes rows with a future dueDate', () => {
    render(<PurchasesPanel {...makeProps({
      filteredPurchases: [
        makePurchase({
          id: 'p1', invoiceNumber: 'PUR-FUTURE-OVD', dueDate: '2099-12-31',
          _totals: makeTotals({ status: 'Unpaid', balance: 100 }),
        }),
      ],
      ledgerFilter: makeLedgerFilter({ status: 'overdue' }),
    })} />);
    expect(screen.queryByText('PUR-FUTURE-OVD')).not.toBeInTheDocument();
  });

  it('"overdue" filter excludes rows whose computed dueDate (date+30d) is in the future', () => {
    render(<PurchasesPanel {...makeProps({
      filteredPurchases: [
        makePurchase({
          id: 'p1', invoiceNumber: 'PUR-FUTURE-COMPUTED', dueDate: '', date: '2099-01-01',
          _totals: makeTotals({ status: 'Unpaid', balance: 100 }),
        }),
      ],
      ledgerFilter: makeLedgerFilter({ status: 'overdue' }),
    })} />);
    expect(screen.queryByText('PUR-FUTURE-COMPUTED')).not.toBeInTheDocument();
  });
});

describe('PurchasesPanel — New Purchase action', () => {
  it('calls setInvoice + setPreviewMode("single") + navigateTo("edit") when New Purchase is clicked', () => {
    const setInvoice = vi.fn();
    const setPreviewMode = vi.fn();
    const navigateTo = vi.fn();
    render(<PurchasesPanel {...makeProps({
      setInvoice, setPreviewMode, navigateTo,
      activeCompany: makeCompany({ name: 'MyCo', gstNo: '27AAACA1234A1Z5' }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /New Purchase/i }));
    expect(setInvoice).toHaveBeenCalledTimes(1);
    expect(setPreviewMode).toHaveBeenCalledWith('single');
    expect(navigateTo).toHaveBeenCalledWith('edit', { force: true }); 
    const newInv = setInvoice.mock.calls[0][0];
    expect(newInv.transactionType).toBe('purchase');
    expect(newInv.buyerName).toBe('MyCo');
    expect(newInv.buyerGst).toBe('27AAACA1234A1Z5');
  });

  it('New Purchase: copies all buyer fields from activeCompany', () => {
    const setInvoice = vi.fn();
    render(<PurchasesPanel {...makeProps({
      setInvoice,
      activeCompany: makeCompany({
        name: 'MyCo', address: 'My Addr', gstNo: '27AAACA1234A1Z5',
        panNo: 'AAACA1234A', udyogAadhaar: 'UDYAM-9999',
      }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /New Purchase/i }));
    const newInv = setInvoice.mock.calls[0][0];
    expect(newInv.buyerAddress).toBe('My Addr');
    expect(newInv.buyerPan).toBe('AAACA1234A');
    expect(newInv.buyerUdyam).toBe('UDYAM-9999');
  });

  it('New Purchase: clears all seller fields (vendor = blank to fill)', () => {
    const setInvoice = vi.fn();
    render(<PurchasesPanel {...makeProps({
      setInvoice,
      activeCompany: makeCompany({
        name: 'MyCo', address: 'My Addr', gstNo: '27AAACA1234A1Z5',
      }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /New Purchase/i }));
    const newInv = setInvoice.mock.calls[0][0];
    expect(newInv.sellerName).toBe('');
    expect(newInv.sellerAddress).toBe('');
    expect(newInv.sellerGst).toBe('');
    expect(newInv.sellerPan).toBe('');
    expect(newInv.sellerUdyam).toBe('');
  });

  it('New Purchase: falls back to empty strings when activeCompany fields are missing', () => {
    const setInvoice = vi.fn();
    render(<PurchasesPanel {...makeProps({
      setInvoice,
      activeCompany: makeCompany({
        name: '', address: '', gstNo: '', panNo: '', udyogAadhaar: '',
      }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /New Purchase/i }));
    const newInv = setInvoice.mock.calls[0][0];
    expect(newInv.buyerName).toBe('');
    expect(newInv.buyerAddress).toBe('');
    expect(newInv.buyerGst).toBe('');
    expect(newInv.buyerPan).toBe('');
    expect(newInv.buyerUdyam).toBe('');
  });
});

describe('PurchasesPanel — per-row actions', () => {
  it('Preview button: calls setInvoice + setPreviewMode + navigateTo("preview")', () => {
    const setInvoice = vi.fn();
    const setPreviewMode = vi.fn();
    const navigateTo = vi.fn();
    const purchase = makePurchase({ id: 'pur-prev', invoiceNumber: 'PUR-P' });
    render(<PurchasesPanel {...makeProps({
      filteredPurchases: [purchase],
      setInvoice, setPreviewMode, navigateTo,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Preview purchase PUR-P/i }));
    expect(setInvoice).toHaveBeenCalledWith(purchase);
    expect(setPreviewMode).toHaveBeenCalledWith('single');
    expect(navigateTo).toHaveBeenCalledWith('preview', { force: true }); 
  });

  it('Pay Vendor button: calls setPaymentModal with the purchase invoice', () => {
    const setPaymentModal = vi.fn();
    const purchase = makePurchase({ id: 'pur-pay', invoiceNumber: 'PUR-PAY' });
    render(<PurchasesPanel {...makeProps({
      filteredPurchases: [purchase],
      setPaymentModal,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Pay vendor for PUR-PAY/i }));
    expect(setPaymentModal).toHaveBeenCalledWith(expect.objectContaining({
      id: 'pur-pay',
      amountPaid: 0,
      prevAmountPaid: purchase.amountPaid ?? 0,
    }));
  });

  it('Edit button: calls setInvoice + setPreviewMode + navigateTo("edit") + showToast', () => {
    const setInvoice = vi.fn();
    const setPreviewMode = vi.fn();
    const navigateTo = vi.fn();
    const showToast = vi.fn();
    const purchase = makePurchase({ id: 'pur-edit', invoiceNumber: 'PUR-EDIT' });
    render(<PurchasesPanel {...makeProps({
      filteredPurchases: [purchase],
      setInvoice, setPreviewMode, navigateTo, showToast,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Edit purchase PUR-EDIT/i }));
    expect(setInvoice).toHaveBeenCalledWith(purchase);
    expect(setPreviewMode).toHaveBeenCalledWith('single');
    expect(navigateTo).toHaveBeenCalledWith('edit', { force: true }); 
    expect(showToast).toHaveBeenCalledWith('Purchase loaded into editor');
  });

  it('Delete button: calls confirmAction with the invoice number', () => {
    const confirmAction = vi.fn();
    render(<PurchasesPanel {...makeProps({
      filteredPurchases: [makePurchase({ id: 'pur-del', invoiceNumber: 'PUR-DEL' })],
      confirmAction,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Delete purchase PUR-DEL/i }));
    expect(confirmAction).toHaveBeenCalledWith('Delete PUR-DEL permanently?', expect.any(Function));
  });

  it('Delete confirm callback: calls updateActiveCompanyFn to filter the invoice + logAction + showToast with undo', () => {
    const confirmAction = vi.fn();
    const updateActiveCompanyFn = vi.fn();
    const logAction = vi.fn();
    const showToast = vi.fn();
    const purchase = makePurchase({ id: 'pur-del', invoiceNumber: 'PUR-DEL' });
    render(<PurchasesPanel {...makeProps({
      filteredPurchases: [purchase],
      confirmAction, updateActiveCompanyFn, logAction, showToast,
      activeCompany: makeCompany({ ledger: [purchase] }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Delete purchase PUR-DEL/i }));
    const onConfirm = confirmAction.mock.calls[0][1] as () => void;
    onConfirm();
    expect(updateActiveCompanyFn).toHaveBeenCalledTimes(1);
    const updater = updateActiveCompanyFn.mock.calls[0][0] as (_cur: Company) => Partial<Company> | null;
    const next = updater({ ledger: [purchase] } as Company);
    expect(next!.ledger).toEqual([]);
    expect(logAction).toHaveBeenCalledWith('DELETE', 'Invoice', 'pur-del', 'PUR-DEL', 'Invoice deleted');
    expect(showToast).toHaveBeenCalledWith('Deleted.', 'success', expect.objectContaining({ undoLabel: 'Undo' }));
  });

  it('Delete undo action restores the deleted purchase', () => {
    const confirmAction = vi.fn();
    const updateActiveCompanyFn = vi.fn();
    const showToast = vi.fn();
    const purchase = makePurchase({ id: 'pur-del', invoiceNumber: 'PUR-DEL' });
    render(<PurchasesPanel {...makeProps({
      filteredPurchases: [purchase],
      confirmAction, updateActiveCompanyFn, showToast,
      activeCompany: makeCompany({ ledger: [purchase] }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Delete purchase PUR-DEL/i }));
    const onConfirm = confirmAction.mock.calls[0][1] as () => void;
    onConfirm();
    const undoAction = showToast.mock.calls[0][2].undoAction as () => void;
    updateActiveCompanyFn.mockClear();
    showToast.mockClear();
    undoAction();
    expect(updateActiveCompanyFn).toHaveBeenCalledTimes(1);
    const restoreUpdater = updateActiveCompanyFn.mock.calls[0][0] as (_cur: Company) => Partial<Company>;
    const restored = restoreUpdater({ ledger: [] } as unknown as Company);
    expect(restored.ledger).toEqual([purchase]);
    expect(showToast).toHaveBeenCalledWith('Purchase restored.', 'success');
  });

  it('Delete undo handles missing cur.ledger (|| [] fallback)', () => {
    const confirmAction = vi.fn();
    const updateActiveCompanyFn = vi.fn();
    const showToast = vi.fn();
    const purchase = makePurchase({ id: 'pur-del', invoiceNumber: 'PUR-DEL' });
    render(<PurchasesPanel {...makeProps({
      filteredPurchases: [purchase],
      confirmAction, updateActiveCompanyFn, showToast,
      activeCompany: makeCompany({ ledger: [purchase] }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Delete purchase PUR-DEL/i }));
    const onConfirm = confirmAction.mock.calls[0][1] as () => void;
    onConfirm();
    const undoAction = showToast.mock.calls[0][2].undoAction as () => void;
    undoAction();
    const restoreUpdater = updateActiveCompanyFn.mock.calls[1][0] as (_cur: Company) => Partial<Company>;
    const next = restoreUpdater({} as Company);
    expect(next.ledger).toEqual([purchase]);
  });

  it('Delete confirm: handles missing invoiceNumber (falls back to "this invoice")', () => {
    const confirmAction = vi.fn();
    render(<PurchasesPanel {...makeProps({
      filteredPurchases: [makePurchase({ id: 'pur-del', invoiceNumber: '' })],
      confirmAction,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Delete purchase Draft/i }));
    expect(confirmAction).toHaveBeenCalledWith('Delete this invoice permanently?', expect.any(Function));
  });

  it('Delete confirm updater handles missing cur.ledger (|| [] fallback)', () => {
    const confirmAction = vi.fn();
    const updateActiveCompanyFn = vi.fn();
    const purchase = makePurchase({ id: 'pur-del', invoiceNumber: 'PUR-DEL' });
    render(<PurchasesPanel {...makeProps({
      filteredPurchases: [purchase],
      confirmAction, updateActiveCompanyFn,
      activeCompany: makeCompany({ ledger: [purchase] }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Delete purchase PUR-DEL/i }));
    const onConfirm = confirmAction.mock.calls[0][1] as () => void;
    onConfirm();
    const updater = updateActiveCompanyFn.mock.calls[0][0] as (_cur: Company) => Partial<Company>;
    const next = updater({} as Company);
    expect(next.ledger).toEqual([]);
  });
});

describe('PurchasesPanel — bulk select', () => {
  it('renders a "Select all purchases" checkbox in the header', () => {
    render(<PurchasesPanel {...makeProps({
      filteredPurchases: [makePurchase()],
    })} />);
    expect(screen.getByLabelText(/Select all purchases/i)).toBeInTheDocument();
  });

  it('renders the bulk-action bar when 1+ purchases are selected', () => {
    render(<PurchasesPanel {...makeProps({
      filteredPurchases: [makePurchase({ id: 'p1' })],
    })} />);
    fireEvent.click(screen.getByLabelText(/Select purchase PUR-001/i));
    expect(screen.getByText(/1 purchase selected/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Delete Selected/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Clear$/i })).toBeInTheDocument();
  });

  it('renders plural "purchases selected" when more than 1 selected', () => {
    render(<PurchasesPanel {...makeProps({
      filteredPurchases: [
        makePurchase({ id: 'p1' }),
        makePurchase({ id: 'p2' }),
      ],
    })} />);
    const checkboxes = screen.getAllByLabelText(/Select purchase PUR-001/i);
    fireEvent.click(checkboxes[0]);
    fireEvent.click(checkboxes[1]);
    expect(screen.getByText(/2 purchases selected/i)).toBeInTheDocument();
  });

  it('"Clear" button empties the selection and hides the bulk-action bar', () => {
    render(<PurchasesPanel {...makeProps({
      filteredPurchases: [makePurchase({ id: 'p1' })],
    })} />);
    fireEvent.click(screen.getByLabelText(/Select purchase PUR-001/i));
    fireEvent.click(screen.getByRole('button', { name: /^Clear$/i }));
    expect(screen.queryByText(/purchase selected/i)).not.toBeInTheDocument();
  });

  it('Select-all checkbox selects all purchases when none selected', () => {
    render(<PurchasesPanel {...makeProps({
      filteredPurchases: [
        makePurchase({ id: 'p1' }),
        makePurchase({ id: 'p2' }),
      ],
    })} />);
    const selectAll = screen.getByLabelText(/Select all purchases/i);
    expect(selectAll).not.toBeChecked();
    fireEvent.click(selectAll);
    const rowChecks = screen.getAllByLabelText(/Select purchase PUR-001/i);
    expect(rowChecks[0]).toBeChecked();
    expect(rowChecks[1]).toBeChecked();
    expect(screen.getByText(/2 purchases selected/i)).toBeInTheDocument();
  });

  it('Select-all checkbox de-selects all when already all-selected', () => {
    render(<PurchasesPanel {...makeProps({
      filteredPurchases: [makePurchase({ id: 'p1' })],
    })} />);
    const selectAll = screen.getByLabelText(/Select all purchases/i);
    fireEvent.click(selectAll);
    expect(screen.getByText(/1 purchase selected/i)).toBeInTheDocument();
    fireEvent.click(selectAll);
    expect(screen.queryByText(/purchase selected/i)).not.toBeInTheDocument();
  });

  it('Select-all checkbox shows unchecked when only some purchases are selected', () => {
    render(<PurchasesPanel {...makeProps({
      filteredPurchases: [
        makePurchase({ id: 'p1' }),
        makePurchase({ id: 'p2' }),
      ],
    })} />);
    const rowChecks = screen.getAllByLabelText(/Select purchase PUR-001/i);
    fireEvent.click(rowChecks[0]);
    const selectAll = screen.getByLabelText(/Select all purchases/i);
    expect(selectAll).not.toBeChecked();
  });

  it('per-row checkbox toggles selection state', () => {
    render(<PurchasesPanel {...makeProps({
      filteredPurchases: [makePurchase({ id: 'p1' })],
    })} />);
    const rowCheck = screen.getByLabelText(/Select purchase PUR-001/i);
    expect(rowCheck).not.toBeChecked();
    fireEvent.click(rowCheck);
    expect(rowCheck).toBeChecked();
    fireEvent.click(rowCheck);
    expect(rowCheck).not.toBeChecked();
  });

  it('Delete Selected button calls confirmAction with N purchases message', () => {
    const confirmAction = vi.fn();
    render(<PurchasesPanel {...makeProps({
      filteredPurchases: [
        makePurchase({ id: 'p1' }),
        makePurchase({ id: 'p2' }),
      ],
      confirmAction,
    })} />);
    fireEvent.click(screen.getByLabelText(/Select all purchases/i));
    fireEvent.click(screen.getByRole('button', { name: /Delete Selected/i }));
    expect(confirmAction).toHaveBeenCalledWith(
      'Delete 2 selected purchases permanently?',
      expect.any(Function),
    );
  });

  it('Delete Selected confirm: filters out selected invoices + restores on undo', () => {
    const confirmAction = vi.fn();
    const updateActiveCompanyFn = vi.fn();
    const showToast = vi.fn();
    const p1 = makePurchase({ id: 'p1' });
    const p2 = makePurchase({ id: 'p2' });
    render(<PurchasesPanel {...makeProps({
      filteredPurchases: [p1, p2],
      confirmAction, updateActiveCompanyFn, showToast,
      activeCompany: makeCompany({ ledger: [p1, p2] }),
    })} />);
    fireEvent.click(screen.getByLabelText(/Select all purchases/i));
    fireEvent.click(screen.getByRole('button', { name: /Delete Selected/i }));
    const onConfirm = confirmAction.mock.calls[0][1] as () => void;
    onConfirm();
    expect(updateActiveCompanyFn).toHaveBeenCalledTimes(1);
    const updater = updateActiveCompanyFn.mock.calls[0][0] as (_cur: Company) => Partial<Company>;
    const next = updater({ ledger: [p1, p2] } as Company);
    expect(next.ledger).toEqual([]);
    expect(showToast).toHaveBeenCalledWith('2 purchases deleted.', 'success', expect.objectContaining({ undoLabel: 'Undo' }));
    const undoAction = showToast.mock.calls[0][2].undoAction as () => void;
    updateActiveCompanyFn.mockClear();
    undoAction();
    const restoreUpdater = updateActiveCompanyFn.mock.calls[0][0] as (_cur: Company) => Partial<Company>;
    const restored = restoreUpdater({ ledger: [] } as unknown as Company);
    expect(restored.ledger).toEqual([p1, p2]);
  });

  it('Delete Selected confirm: uses singular "purchase deleted" when only 1 selected', () => {
    const confirmAction = vi.fn();
    const updateActiveCompanyFn = vi.fn();
    const showToast = vi.fn();
    const p1 = makePurchase({ id: 'p1' });
    render(<PurchasesPanel {...makeProps({
      filteredPurchases: [p1],
      confirmAction, updateActiveCompanyFn, showToast,
      activeCompany: makeCompany({ ledger: [p1] }),
    })} />);
    fireEvent.click(screen.getByLabelText(/Select purchase PUR-001/i));
    fireEvent.click(screen.getByRole('button', { name: /Delete Selected/i }));
    const onConfirm = confirmAction.mock.calls[0][1] as () => void;
    onConfirm();
    expect(showToast).toHaveBeenCalledWith('1 purchase deleted.', 'success', expect.any(Object));
  });

  it('Delete Selected confirm: handles missing activeCompany.ledger (|| [] fallback)', () => {
    const confirmAction = vi.fn();
    const updateActiveCompanyFn = vi.fn();
    const showToast = vi.fn();
    const p1 = makePurchase({ id: 'p1' });
    render(<PurchasesPanel {...makeProps({
      filteredPurchases: [p1],
      confirmAction, updateActiveCompanyFn, showToast,
      activeCompany: makeCompany({ ledger: undefined as unknown as Invoice[] }),
    })} />);
    fireEvent.click(screen.getByLabelText(/Select all purchases/i));
    fireEvent.click(screen.getByRole('button', { name: /Delete Selected/i }));
    const onConfirm = confirmAction.mock.calls[0][1] as () => void;
    onConfirm();
    expect(showToast).toHaveBeenCalledWith('0 purchases deleted.', 'success', expect.any(Object));
    const updater = updateActiveCompanyFn.mock.calls[0][0] as (_cur: Company) => Partial<Company>;
    const next = updater({} as Company);
    expect(next.ledger).toEqual([]);
  });

  it('Delete Selected undo: handles missing cur.ledger (|| [] fallback)', () => {
    const confirmAction = vi.fn();
    const updateActiveCompanyFn = vi.fn();
    const showToast = vi.fn();
    const p1 = makePurchase({ id: 'p1' });
    render(<PurchasesPanel {...makeProps({
      filteredPurchases: [p1],
      confirmAction, updateActiveCompanyFn, showToast,
      activeCompany: makeCompany({ ledger: [p1] }),
    })} />);
    fireEvent.click(screen.getByLabelText(/Select all purchases/i));
    fireEvent.click(screen.getByRole('button', { name: /Delete Selected/i }));
    const onConfirm = confirmAction.mock.calls[0][1] as () => void;
    onConfirm();
    updateActiveCompanyFn.mockClear();
    const undoAction = showToast.mock.calls[0][2].undoAction as () => void;
    act(() => { undoAction(); });
    expect(updateActiveCompanyFn).toHaveBeenCalledTimes(1);
    const restoreUpdater = updateActiveCompanyFn.mock.calls[0][0] as (_cur: Company) => Partial<Company>;
    const next = restoreUpdater({} as Company);
    expect(next.ledger).toEqual([p1]);
  });
});

describe('PurchasesPanel — totals footer', () => {
  it('renders the Total Purchases / Total ITC / Outstanding footer totals', () => {
    render(<PurchasesPanel {...makeProps({
      purchaseStats: makePurchaseStats({ totalPurchases: 123456, totalItc: 12345, totalOutstanding: 5000 }),
    })} />);
    expect(screen.getByText('Total Purchases:')).toBeInTheDocument();
    expect(screen.getByText('Total ITC:')).toBeInTheDocument();
    expect(screen.getByText('Outstanding:')).toBeInTheDocument();
  });

  it('formats the footer Total Purchases / Total ITC / Outstanding values via formatCurrency', () => {
    const { container } = render(<PurchasesPanel {...makeProps({
      purchaseStats: makePurchaseStats({ totalPurchases: 99000, totalItc: 1234.5, totalOutstanding: 567.25 }),
    })} />);
    expect(container.textContent).toContain('₹99,000.00');
    expect(container.textContent).toContain('₹1,234.50');
    expect(container.textContent).toContain('₹567.25');
  });
});

describe('PurchasesPanel — More actions dropdown', () => {
  it('opens the More actions dropdown when clicked (Duplicate / Debit Note menu items)', () => {
    render(<PurchasesPanel {...makeProps({
      filteredPurchases: [makePurchase({ id: 'p-more', invoiceNumber: 'PUR-MORE' })],
    })} />);
    const moreBtn = screen.getByRole('button', { name: /More actions for PUR-MORE/i });
    expect(moreBtn).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(moreBtn);
    expect(moreBtn).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('menuitem', { name: /Duplicate/i })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /Debit Note/i })).toBeInTheDocument();
  });

  it('closes the More actions dropdown when clicked again (toggle)', () => {
    render(<PurchasesPanel {...makeProps({
      filteredPurchases: [makePurchase({ id: 'p-more', invoiceNumber: 'PUR-MORE' })],
    })} />);
    const moreBtn = screen.getByRole('button', { name: /More actions for PUR-MORE/i });
    fireEvent.click(moreBtn);
    expect(moreBtn).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(moreBtn);
    expect(moreBtn).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('menuitem', { name: /Duplicate/i })).not.toBeInTheDocument();
  });

  it('only one More dropdown is open at a time (clicking another row\'s More closes the first)', () => {
    render(<PurchasesPanel {...makeProps({
      filteredPurchases: [
        makePurchase({ id: 'p1', invoiceNumber: 'PUR-1' }),
        makePurchase({ id: 'p2', invoiceNumber: 'PUR-2' }),
      ],
    })} />);
    const more1 = screen.getByRole('button', { name: /More actions for PUR-1/i });
    const more2 = screen.getByRole('button', { name: /More actions for PUR-2/i });
    fireEvent.click(more1);
    expect(more1).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(more2);
    expect(more1).toHaveAttribute('aria-expanded', 'false');
    expect(more2).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getAllByRole('menuitem', { name: /Duplicate/i }).length).toBe(1);
  });

  it('Duplicate menu item: creates a new invoice with PUR- prefix + new uuid + todayISO + empty dueDate + amountPaid=0', () => {
    const setInvoice = vi.fn();
    const navigateTo = vi.fn();
    const showToast = vi.fn();
    const orig = makePurchase({ id: 'p-more', invoiceNumber: 'PUR-MORE', date: '2024-01-01', dueDate: '2024-12-31', amountPaid: 100 });
    render(<PurchasesPanel {...makeProps({
      filteredPurchases: [orig],
      setInvoice, navigateTo, showToast,
      activeCompany: makeCompany({ ledger: [orig] }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /More actions for PUR-MORE/i }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Duplicate/i }));
    expect(setInvoice).toHaveBeenCalledTimes(1);
    const newInv = setInvoice.mock.calls[0][0];
    expect(newInv.id).not.toBe('p-more');
    expect(newInv.invoiceNumber).toMatch(/^PUR-\d+-\d{4}$/);
    const today = new Date();
    const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    expect(newInv.date).toBe(todayStr);
    expect(newInv.dueDate).toBe('');
    expect(newInv.amountPaid).toBe(0);
    expect(navigateTo).toHaveBeenCalledWith('edit', { force: true }); 
    expect(showToast).toHaveBeenCalledWith('Purchase duplicated!');
  });

  it('Duplicate menu item: handles missing activeCompany.ledger (|| [] fallback)', () => {
    const setInvoice = vi.fn();
    const orig = makePurchase({ id: 'p-more', invoiceNumber: 'PUR-MORE' });
    render(<PurchasesPanel {...makeProps({
      filteredPurchases: [orig],
      setInvoice,
      activeCompany: makeCompany({ ledger: undefined as unknown as Invoice[] }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /More actions for PUR-MORE/i }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Duplicate/i }));
    const newInv = setInvoice.mock.calls[0][0];
    expect(newInv.invoiceNumber).toMatch(/^PUR-1-\d{4}$/);
  });

  it('Duplicate menu item: counts only purchase-type entries (filters out sales/CN/DN)', () => {
    const setInvoice = vi.fn();
    const orig = makePurchase({ id: 'p-more', invoiceNumber: 'PUR-MORE' });
    const mixed = [
      makePurchase({ id: 'sale-1', invoiceNumber: 'INV-1', transactionType: 'sale' }),
      makePurchase({ id: 'cn-1', invoiceNumber: 'CN-1', transactionType: 'credit_note' }),
      makePurchase({ id: 'dn-1', invoiceNumber: 'DN-1', transactionType: 'debit_note' }),
      makePurchase({ id: 'pdn-1', invoiceNumber: 'PDR-1', transactionType: 'purchase_debit_note' }),
    ];
    render(<PurchasesPanel {...makeProps({
      filteredPurchases: [orig],
      setInvoice,
      activeCompany: makeCompany({ ledger: mixed }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /More actions for PUR-MORE/i }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Duplicate/i }));
    const newInv = setInvoice.mock.calls[0][0];
    expect(newInv.invoiceNumber).toMatch(/^PUR-1-\d{4}$/);
  });

  it('Duplicate menu item: handles ledger entries with missing transactionType (|| \'sale\' fallback)', () => {
    const setInvoice = vi.fn();
    const orig = makePurchase({ id: 'p-more', invoiceNumber: 'PUR-MORE' });
    const untyped = { ...makePurchase({ id: 'untyped-1', invoiceNumber: 'PUR-001' }), transactionType: undefined };
    render(<PurchasesPanel {...makeProps({
      filteredPurchases: [orig],
      setInvoice,
      activeCompany: makeCompany({ ledger: [untyped] as unknown as Invoice[] }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /More actions for PUR-MORE/i }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Duplicate/i }));
    const newInv = setInvoice.mock.calls[0][0];
    expect(newInv.invoiceNumber).toMatch(/^PUR-1-\d{4}$/);
  });

  it('Debit Note menu item: creates a new purchase_debit_note with PDR- prefix + new id + deepCloned items', () => {
    const setInvoice = vi.fn();
    const setPreviewMode = vi.fn();
    const navigateTo = vi.fn();
    const showToast = vi.fn();
    const orig = makePurchase({
      id: 'p-more', invoiceNumber: 'PUR-MORE', date: '2024-01-01', dueDate: '2024-12-31', amountPaid: 100,
    });
    render(<PurchasesPanel {...makeProps({
      filteredPurchases: [orig],
      setInvoice, setPreviewMode, navigateTo, showToast,
      activeCompany: makeCompany({ ledger: [orig] }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /More actions for PUR-MORE/i }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Debit Note/i }));
    expect(setInvoice).toHaveBeenCalledTimes(1);
    const dn = setInvoice.mock.calls[0][0];
    expect(dn.id).not.toBe('p-more');
    expect(dn.transactionType).toBe('purchase_debit_note');
    expect(dn.invoiceNumber).toMatch(/^PDR-/);
    expect(dn.dueDate).toBe('');
    expect(dn.amountPaid).toBe(0);
    expect(dn.items).not.toBe(orig.items);
    expect(dn.items[0].description).toBe(orig.items[0].description);
    expect(setPreviewMode).toHaveBeenCalledWith('single');
    expect(navigateTo).toHaveBeenCalledWith('edit', { force: true }); 
    expect(showToast).toHaveBeenCalledWith('Debit Note created from purchase.');
  });

  it('More menu closes itself after Duplicate is clicked', () => {
    render(<PurchasesPanel {...makeProps({
      filteredPurchases: [makePurchase({ id: 'p-more', invoiceNumber: 'PUR-MORE' })],
    })} />);
    const moreBtn = screen.getByRole('button', { name: /More actions for PUR-MORE/i });
    fireEvent.click(moreBtn);
    fireEvent.click(screen.getByRole('menuitem', { name: /Duplicate/i }));
    expect(moreBtn).toHaveAttribute('aria-expanded', 'false');
  });

  it('More menu closes itself after Debit Note is clicked', () => {
    render(<PurchasesPanel {...makeProps({
      filteredPurchases: [makePurchase({ id: 'p-more', invoiceNumber: 'PUR-MORE' })],
    })} />);
    const moreBtn = screen.getByRole('button', { name: /More actions for PUR-MORE/i });
    fireEvent.click(moreBtn);
    fireEvent.click(screen.getByRole('menuitem', { name: /Debit Note/i }));
    expect(moreBtn).toHaveAttribute('aria-expanded', 'false');
  });
});

describe('PurchasesPanel — Highlight (search query matching)', () => {
  it('wraps matched query substring in invoice number with <mark>', () => {
    const { container } = render(<PurchasesPanel {...makeProps({
      filteredPurchases: [makePurchase({ invoiceNumber: 'PUR-ACME-001', sellerName: 'Acme' })],
      ledgerFilter: makeLedgerFilter({ query: 'acme' }),
    })} />);
    const marks = container.querySelectorAll('tbody mark');
    expect(marks.length).toBeGreaterThan(0);
    expect(marks[0].textContent?.toLowerCase()).toBe('acme');
  });

  it('wraps matched query substring in vendor name with <mark>', () => {
    const { container } = render(<PurchasesPanel {...makeProps({
      filteredPurchases: [makePurchase({ invoiceNumber: 'PUR-1', sellerName: 'Acme Corp Pvt Ltd' })],
      ledgerFilter: makeLedgerFilter({ query: 'acme' }),
    })} />);
    const marks = container.querySelectorAll('tbody mark');
    expect(marks.length).toBeGreaterThan(0);
  });

  it('does not wrap any substring in <mark> when query is empty', () => {
    const { container } = render(<PurchasesPanel {...makeProps({
      filteredPurchases: [makePurchase({ invoiceNumber: 'PUR-1', sellerName: 'Acme' })],
      ledgerFilter: makeLedgerFilter({ query: '' }),
    })} />);
    expect(container.querySelectorAll('tbody mark').length).toBe(0);
  });
});
