import { describe, it, expect, vi, afterEach, beforeAll, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import DashboardPanel from '@/components/smartbill/panels/DashboardPanel';
import type {
  AuditLogEntry,
  Company,
  Invoice,
  InvoiceItem,
  InvoiceTotals,
} from '@/types';
import React from 'react';

const { downloadCsvSpy } = vi.hoisted(() => ({ downloadCsvSpy: vi.fn() }));
vi.mock('@/utils', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils')>();
  return { ...actual, downloadCsv: downloadCsvSpy };
});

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
    sellerName: 'Acme', sellerAddress: '123 Business Rd', sellerGst: '27AAACA1234A1Z5', sellerPan: '', sellerUdyam: '',
    buyerName: 'Buyer', buyerAddress: '456 Party St', buyerGst: '27XYZAB5678C1Z9', buyerPan: '', buyerUdyam: '',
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
    ...overrides,
  } as unknown as Invoice;
}

function makeCompany(overrides: Partial<Company> = {}): Company {
  return {
    id: 'c1', name: 'Acme', gstNo: '27AAACA1234A1Z5', panNo: '', udyogAadhaar: '',
    address: '123 Business Rd', bankDetails: '', defaultNotes: '', terms: '',
    logo: null, ledger: [], parties: [], products: [], templates: [],
    ...overrides,
  } as unknown as Company;
}

function makeProps(overrides: Record<string, unknown> = {}): any {
  return {
    activeCompany: makeCompany(),
    runtimeSnapshot: {},
    dashboardChartData: { chartData: [], maxRev: 0 },
    ledgerStats: {},
    gstSummary: { outputTaxTotal: 18000, inputTaxTotal: 5000 },
    stockSummary: {},
    showToast: vi.fn(),
    confirmAction: vi.fn(),
    navigateTo: vi.fn(),
    setInvoice: vi.fn(),
    setPreviewMode: vi.fn(),
    setSelectedStatementParty: vi.fn(),
    setSelectedInvoiceIds: vi.fn(),
    isAppLoading: false,
    pageLoading: false,
    quickActionsOpen: false,
    setQuickActionsOpen: vi.fn(),
    dashboardStats: { totalInvoices: 0, totalRevenue: 0, totalOutstanding: 0, paidCount: 0 },
    purchaseStats: { totalPurchases: 0, totalItcCgst: 0, totalItcSgst: 0, totalItcIgst: 0, totalItc: 0, totalPaid: 0, totalOutstanding: 0, count: 0 },
    auditLog: [],
    ...overrides,
  };
}

beforeAll(() => {
  if (typeof globalThis.ResizeObserver === 'undefined') {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } 
  }
});

afterEach(() => {
  vi.restoreAllMocks();
  downloadCsvSpy.mockClear();
});

describe('DashboardPanel — stat cards', () => {
  it('renders the 4 hero KPI stat cards (v12: removed the 4 redundant tier-2 mini chips — ITC Available, Net GST Payable, Parties, Products — which duplicated the GST Summary card / were setup metrics)', () => {
    render(<DashboardPanel {...makeProps({
      dashboardStats: { totalInvoices: 5, totalRevenue: 100000, totalOutstanding: 25000, paidCount: 2 },
      gstSummary: { outputTaxTotal: 18000, inputTaxTotal: 5000 },
      purchaseStats: { totalPurchases: 0, totalItcCgst: 0, totalItcSgst: 0, totalItcIgst: 0, totalItc: 5000, totalPaid: 0, totalOutstanding: 0, count: 3 },
      activeCompany: makeCompany({ parties: [{ id: 'p1' } as never], products: [{ id: 'pr1' } as never] }),
    })} />);
    expect(screen.getByText('Total Invoices')).toBeInTheDocument();
    expect(screen.getByText('Total Revenue')).toBeInTheDocument();
    expect(screen.getByText('Outstanding')).toBeInTheDocument();
    expect(screen.getByText('Tax Liability')).toBeInTheDocument();
    expect(screen.queryByText('ITC Available')).not.toBeInTheDocument();
    expect(screen.queryByText('Net GST Payable')).not.toBeInTheDocument();
    expect(screen.queryByText('Parties')).not.toBeInTheDocument();
    expect(screen.queryByText('Products')).not.toBeInTheDocument();
  });

  it('shows the total invoice count from dashboardStats', () => {
    render(<DashboardPanel {...makeProps({
      dashboardStats: { totalInvoices: 42, totalRevenue: 0, totalOutstanding: 0, paidCount: 0 },
    })} />);
    expect(screen.getByText('42')).toBeInTheDocument();
  });

  it('shows the "Create your first invoice" subtext when totalInvoices === 0', () => {
    render(<DashboardPanel {...makeProps({
      dashboardStats: { totalInvoices: 0, totalRevenue: 0, totalOutstanding: 0, paidCount: 0 },
    })} />);
    expect(screen.getByText('Create your first invoice')).toBeInTheDocument();
  });

  it('shows the paid-count subtext when totalInvoices > 0', () => {
    render(<DashboardPanel {...makeProps({
      dashboardStats: { totalInvoices: 10, totalRevenue: 0, totalOutstanding: 0, paidCount: 7 },
    })} />);
    expect(screen.getByText('7 fully paid')).toBeInTheDocument();
  });
});

describe('DashboardPanel — GST summary', () => {
  it('renders the GST Summary card with Output Tax, ITC, and Net Payable', () => {
    render(<DashboardPanel {...makeProps({
      gstSummary: { outputTaxTotal: 18000, inputTaxTotal: 5000 },
    })} />);
    expect(screen.getByText('GST Summary')).toBeInTheDocument();
    expect(screen.getByText('Output Tax')).toBeInTheDocument();
    expect(screen.getByText('Input Tax (ITC)')).toBeInTheDocument();
    expect(screen.getByText('Net Payable')).toBeInTheDocument();
  });

  it('computes Net Payable = Output Tax − ITC Available', () => {
    const { container } = render(<DashboardPanel {...makeProps({
      gstSummary: { outputTaxTotal: 18000, inputTaxTotal: 5000 },
    })} />);
    expect(container.textContent).toContain('13,000.00');
  });

  it('shows a NEGATIVE Net Payable when ITC exceeds Output Tax (flat subtraction, no clamp)', () => {
    const { container } = render(<DashboardPanel {...makeProps({
      gstSummary: { outputTaxTotal: 5000, inputTaxTotal: 18000 },
    })} />);
    expect(container.textContent).toContain('-₹13,000.00');
  });
});

describe('DashboardPanel — recent invoices list', () => {
  it('renders "No invoices yet" empty state when the ledger is empty', () => {
    render(<DashboardPanel {...makeProps({
      activeCompany: makeCompany({ ledger: [] }),
    })} />);
    expect(screen.getByText('No invoices yet')).toBeInTheDocument();
  });

  it('renders the 8 most-recent invoices sorted by date desc', () => {
    const ledger: Invoice[] = [];
    for (let i = 0; i < 10; i++) {
      ledger.push(makeInvoice({
        id: `inv-${i}`,
        invoiceNumber: `INV-${String(1000 + i).padStart(4, '0')}`,
        date: `2025-04-${String(10 + i).padStart(2, '0')}`,
        buyerName: `Buyer ${i}`,
        _totals: makeTotals({ grandTotal: 1000 + i, balance: 1000 + i, status: i % 3 === 0 ? 'Paid' : 'Unpaid' }),
      }));
    }
    const props = makeProps({ activeCompany: makeCompany({ ledger }) });
    render(<DashboardPanel {...props} />);
    expect(screen.getByText('INV-1009')).toBeInTheDocument(); 
    expect(screen.getByText('INV-1002')).toBeInTheDocument(); 
    expect(screen.queryByText('INV-1001')).not.toBeInTheDocument(); 
  });

  it('renders the invoice status badge (Paid / Unpaid / Partial)', () => {
    const ledger = [
      makeInvoice({ id: 'paid-1', invoiceNumber: 'PAID-1', date: '2025-04-15', _totals: makeTotals({ status: 'Paid', grandTotal: 1000, balance: 0 }) }),
    ];
    render(<DashboardPanel {...makeProps({
      activeCompany: makeCompany({ ledger }),
    })} />);
    expect(screen.getByText('Paid')).toBeInTheDocument();
  });
});

describe('DashboardPanel — revenue chart data', () => {
  it('renders the "No revenue yet" empty state when all chart data points are 0', () => {
    render(<DashboardPanel {...makeProps({
      dashboardChartData: {
        chartData: [
          { month: 'Apr', total: 0 }, { month: 'May', total: 0 },
          { month: 'Jun', total: 0 }, { month: 'Jul', total: 0 },
          { month: 'Aug', total: 0 }, { month: 'Sep', total: 0 },
        ],
        maxRev: 0,
      },
    })} />);
    expect(screen.getByText('No revenue yet')).toBeInTheDocument();
  });

  it('renders the revenue chart container when chart data has at least one non-zero month', () => {
    const { container } = render(<DashboardPanel {...makeProps({
      dashboardChartData: {
        chartData: [
          { month: 'Apr', total: 1000 }, { month: 'May', total: 2000 },
          { month: 'Jun', total: 0 }, { month: 'Jul', total: 0 },
          { month: 'Aug', total: 0 }, { month: 'Sep', total: 0 },
        ],
        maxRev: 2000,
      },
    })} />);
    expect(screen.getByText('Revenue')).toBeInTheDocument();
    expect(screen.getByText('Last 6 months')).toBeInTheDocument();
    const chartContainer = container.querySelector('[style*="min-height: 180px"]');
    expect(chartContainer).not.toBeNull();
  });
});

describe('DashboardPanel — aging buckets', () => {
  it('renders the aging section with three buckets (0–30, 31–60, 60+ days)', () => {
    const today = new Date();
    const dateStr = (offset: number) => {
      const d = new Date(today.getTime() - offset * 86400000);
      return d.toISOString().substring(0, 10);
    };
    const ledger = [
      makeInvoice({ id: 'fresh-1', invoiceNumber: 'FRESH-1', date: dateStr(10), _totals: makeTotals({ grandTotal: 1000, balance: 1000, status: 'Unpaid' }) }),
      makeInvoice({ id: 'o30-1', invoiceNumber: 'O30-1', date: dateStr(45), _totals: makeTotals({ grandTotal: 2000, balance: 2000, status: 'Unpaid' }) }),
      makeInvoice({ id: 'o60-1', invoiceNumber: 'O60-1', date: dateStr(90), _totals: makeTotals({ grandTotal: 3000, balance: 3000, status: 'Unpaid' }) }),
    ];
    render(<DashboardPanel {...makeProps({
      activeCompany: makeCompany({ ledger }),
    })} />);
    expect(screen.getByText(/Current \(0–30 days\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Overdue \(31–60 days\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Critically Overdue \(60\+ days\)/i)).toBeInTheDocument();
  });

  it('shows "No pending payments" subtext when outstanding = 0', () => {
    render(<DashboardPanel {...makeProps({
      dashboardStats: { totalInvoices: 0, totalRevenue: 0, totalOutstanding: 0, paidCount: 0 },
    })} />);
    expect(screen.getByText('No pending payments')).toBeInTheDocument();
  });
});

describe('DashboardPanel — quick actions (v12: removed)', () => {
  it('v12 removed the 4 quick-action tiles (New Invoice / Add Party / Add Product / Record Expense) — New Invoice is already in the hero header; the others live in the sidebar nav', () => {
    render(<DashboardPanel {...makeProps()} />);
    expect(screen.getAllByRole('button', { name: /New Invoice/i }).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: /^Scan$/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Add Party/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Add Product/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Record Expense/i })).not.toBeInTheDocument();
  });

  it('renders the "Scan" + "New Invoice" header buttons', () => {
    render(<DashboardPanel {...makeProps()} />);
    const newInvBtns = screen.getAllByRole('button', { name: /^New Invoice$/i });
    expect(newInvBtns.length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole('button', { name: /^Scan$/i })).toBeInTheDocument();
  });
});

describe('DashboardPanel — hero header', () => {
  it('shows the active company name as the h2 title', () => {
    render(<DashboardPanel {...makeProps({
      activeCompany: makeCompany({ name: 'Zeta Industries' }),
    })} />);
    expect(screen.getByRole('heading', { name: 'Zeta Industries' })).toBeInTheDocument();
  });

  it('falls back to "Dashboard" when no active company is set', () => {
    render(<DashboardPanel {...makeProps({ activeCompany: null })} />);
    expect(screen.getByRole('heading', { level: 2, name: 'Dashboard' })).toBeInTheDocument();
  });

  it('renders an sr-only h1 labeled "Dashboard"', () => {
    render(<DashboardPanel {...makeProps()} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeInTheDocument();
  });

  it('renders the today date string under the company name', () => {
    const { container } = render(<DashboardPanel {...makeProps()} />);
    const today = new Date();
    const expectedDate = `${String(today.getDate()).padStart(2, '0')}/${String(today.getMonth() + 1).padStart(2, '0')}/${today.getFullYear()}`;
    expect(container.textContent).toContain(expectedDate);
  });

  it('Scan header button calls navigateTo("scan")', () => {
    const navigateTo = vi.fn();
    render(<DashboardPanel {...makeProps({ navigateTo })} />);
    fireEvent.click(screen.getByRole('button', { name: /^Scan$/i }));
    expect(navigateTo).toHaveBeenCalledWith('scan');
  });

  it('New Invoice header button calls setInvoice + setPreviewMode + navigateTo("edit")', () => {
    const setInvoice = vi.fn();
    const setPreviewMode = vi.fn();
    const navigateTo = vi.fn();
    render(<DashboardPanel {...makeProps({
      setInvoice, setPreviewMode, navigateTo,
      activeCompany: makeCompany({ name: 'Acme' }),
    })} />);
    const headerNewInv = screen.getAllByRole('button', { name: /New Invoice/i })[0];
    fireEvent.click(headerNewInv);
    expect(setInvoice).toHaveBeenCalled();
    expect(setPreviewMode).toHaveBeenCalledWith('single');
    expect(navigateTo).toHaveBeenCalledWith('edit', { force: true }); 
  });
});

describe('DashboardPanel — KPI stat card navigation', () => {
  function renderWithStats() {
    const navigateTo = vi.fn();
    const props = makeProps({
      navigateTo,
      dashboardStats: { totalInvoices: 5, totalRevenue: 100000, totalOutstanding: 25000, paidCount: 2 },
      gstSummary: { outputTaxTotal: 18000, inputTaxTotal: 5000 },
      purchaseStats: { totalPurchases: 0, totalItcCgst: 0, totalItcSgst: 0, totalItcIgst: 0, totalItc: 5000, totalPaid: 0, totalOutstanding: 0, count: 3 },
      activeCompany: makeCompany({ parties: [{ id: 'p1' } as never], products: [{ id: 'pr1' } as never] }),
    });
    return { ...render(<DashboardPanel {...props} />), navigateTo };
  }

  it('Total Invoices KPI click navigates to ledger', () => {
    const { navigateTo } = renderWithStats();
    fireEvent.click(screen.getByRole('button', { name: /Total Invoices:/i }));
    expect(navigateTo).toHaveBeenCalledWith('ledger');
  });

  it('Total Revenue KPI click navigates to ledger', () => {
    const { navigateTo } = renderWithStats();
    fireEvent.click(screen.getByRole('button', { name: /Total Revenue:/i }));
    expect(navigateTo).toHaveBeenCalledWith('ledger');
  });

  it('Outstanding KPI click navigates to ledger', () => {
    const { navigateTo } = renderWithStats();
    fireEvent.click(screen.getByRole('button', { name: /Outstanding:/i }));
    expect(navigateTo).toHaveBeenCalledWith('ledger');
  });

  it('Tax Liability KPI click navigates to gst', () => {
    const { navigateTo } = renderWithStats();
    fireEvent.click(screen.getByRole('button', { name: /Tax Liability:/i }));
    expect(navigateTo).toHaveBeenCalledWith('gst');
  });

  it('Pressing Enter on a KPI card triggers navigation', () => {
    const { navigateTo } = renderWithStats();
    const card = screen.getByRole('button', { name: /Tax Liability:/i });
    fireEvent.keyDown(card, { key: 'Enter' });
    expect(navigateTo).toHaveBeenCalledWith('gst');
  });

  it('Pressing Space on a KPI card triggers navigation', () => {
    const { navigateTo } = renderWithStats();
    const card = screen.getByRole('button', { name: /Total Invoices:/i });
    fireEvent.keyDown(card, { key: ' ' });
    expect(navigateTo).toHaveBeenCalledWith('ledger');
  });
});

describe('DashboardPanel — KPI card subtext edge cases', () => {
  it('shows "No sales recorded yet" when totalRevenue === 0', () => {
    render(<DashboardPanel {...makeProps({
      dashboardStats: { totalInvoices: 0, totalRevenue: 0, totalOutstanding: 0, paidCount: 0 },
    })} />);
    expect(screen.getByText('No sales recorded yet')).toBeInTheDocument();
  });

  it('shows "Across all ledgers" subtext when totalRevenue > 0', () => {
    render(<DashboardPanel {...makeProps({
      dashboardStats: { totalInvoices: 5, totalRevenue: 1000, totalOutstanding: 0, paidCount: 5 },
    })} />);
    expect(screen.getByText('Across all ledgers')).toBeInTheDocument();
  });

  it('shows "Pending payments" subtext when outstanding > 0', () => {
    render(<DashboardPanel {...makeProps({
      dashboardStats: { totalInvoices: 5, totalRevenue: 1000, totalOutstanding: 200, paidCount: 3 },
    })} />);
    expect(screen.getByText('Pending payments')).toBeInTheDocument();
  });

  it('shows "No output tax yet" when _outputTax === 0', () => {
    render(<DashboardPanel {...makeProps({
      gstSummary: { outputTaxTotal: 0, inputTaxTotal: 0 },
    })} />);
    expect(screen.getByText('No output tax yet')).toBeInTheDocument();
  });

  it('shows "Output tax to pay" subtext when _outputTax > 0', () => {
    render(<DashboardPanel {...makeProps({
      gstSummary: { outputTaxTotal: 18000, inputTaxTotal: 0 },
    })} />);
    expect(screen.getByText('Output tax to pay')).toBeInTheDocument();
  });

});

describe('DashboardPanel — quick actions navigation (v12: removed)', () => {

  it('Quick action "New Invoice" calls setInvoice + setPreviewMode + navigateTo("edit")', () => {
    const setInvoice = vi.fn();
    const setPreviewMode = vi.fn();
    const navigateTo = vi.fn();
    const ledger = [
      makeInvoice({ id: 'inv-x', invoiceNumber: 'INV-X', date: '2025-04-15', _totals: makeTotals({ grandTotal: 1000, balance: 0, status: 'Paid' }) }),
    ];
    render(<DashboardPanel {...makeProps({
      setInvoice, setPreviewMode, navigateTo,
      activeCompany: makeCompany({ name: 'Acme', ledger }),
    })} />);
    const newInvBtns = screen.getAllByRole('button', { name: /New Invoice/i });
    fireEvent.click(newInvBtns[newInvBtns.length - 1]);
    expect(setInvoice).toHaveBeenCalled();
    expect(setPreviewMode).toHaveBeenCalledWith('single');
    expect(navigateTo).toHaveBeenCalledWith('edit', { force: true }); 
  });
});

describe('DashboardPanel — GST Summary card', () => {
  it('View Reports button navigates to gst', () => {
    const navigateTo = vi.fn();
    render(<DashboardPanel {...makeProps({ navigateTo })} />);
    fireEvent.click(screen.getByRole('button', { name: /View Reports/i }));
    expect(navigateTo).toHaveBeenCalledWith('gst');
  });

  it('falls back to totalTax when outputTaxTotal is missing', () => {
    const { container } = render(<DashboardPanel {...makeProps({
      gstSummary: { totalTax: 15000 },
      purchaseStats: { totalPurchases: 0, totalItcCgst: 0, totalItcSgst: 0, totalItcIgst: 0, totalItc: 3000, totalPaid: 0, totalOutstanding: 0, count: 0 },
    })} />);
    expect(container.textContent).toContain('12,000.00');
  });

  it('falls back to purchaseStats.totalItc when inputTaxTotal is missing', () => {
    const { container } = render(<DashboardPanel {...makeProps({
      gstSummary: { outputTaxTotal: 10000 },
      purchaseStats: { totalPurchases: 0, totalItcCgst: 0, totalItcSgst: 0, totalItcIgst: 0, totalItc: 4000, totalPaid: 0, totalOutstanding: 0, count: 0 },
    })} />);
    expect(container.textContent).toContain('6,000.00');
  });

  it('renders the GST Summary card heading', () => {
    render(<DashboardPanel {...makeProps()} />);
    expect(screen.getByRole('heading', { name: 'GST Summary' })).toBeInTheDocument();
  });
});

describe('DashboardPanel — recent invoices interactions', () => {
  it('clicking a recent invoice calls setInvoice + setPreviewMode("single") + navigateTo("preview")', () => {
    const setInvoice = vi.fn();
    const setPreviewMode = vi.fn();
    const navigateTo = vi.fn();
    const ledger = [
      makeInvoice({ id: 'rec-1', invoiceNumber: 'REC-1', date: '2025-04-15', _totals: makeTotals({ grandTotal: 1000, balance: 1000, status: 'Unpaid' }) }),
    ];
    render(<DashboardPanel {...makeProps({
      activeCompany: makeCompany({ ledger }),
      setInvoice, setPreviewMode, navigateTo,
    })} />);
    fireEvent.click(screen.getByText('REC-1'));
    expect(setInvoice).toHaveBeenCalled();
    expect(setPreviewMode).toHaveBeenCalledWith('single');
    expect(navigateTo).toHaveBeenCalledWith('preview', { force: true }); 
  });

  it('View all button navigates to ledger', () => {
    const navigateTo = vi.fn();
    const ledger = [
      makeInvoice({ id: 'rec-1', invoiceNumber: 'REC-1', date: '2025-04-15', _totals: makeTotals() }),
    ];
    render(<DashboardPanel {...makeProps({
      activeCompany: makeCompany({ ledger }),
      navigateTo,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /View all/i }));
    expect(navigateTo).toHaveBeenCalledWith('ledger');
  });

  it('empty-state New Invoice button calls setInvoice + setPreviewMode + navigateTo("edit")', () => {
    const setInvoice = vi.fn();
    const setPreviewMode = vi.fn();
    const navigateTo = vi.fn();
    render(<DashboardPanel {...makeProps({
      activeCompany: makeCompany({ ledger: [] }),
      setInvoice, setPreviewMode, navigateTo,
    })} />);
    const buttons = screen.getAllByRole('button', { name: /New Invoice/i });
    fireEvent.click(buttons[buttons.length - 1]);
    expect(setInvoice).toHaveBeenCalled();
    expect(setPreviewMode).toHaveBeenCalledWith('single');
    expect(navigateTo).toHaveBeenCalledWith('edit', { force: true }); 
  });

  it('shows "No date" placeholder when invoice date is empty', () => {
    const ledger = [
      makeInvoice({ id: 'no-date', invoiceNumber: 'NODATE-1', date: '', _totals: makeTotals({ grandTotal: 1000, balance: 1000, status: 'Unpaid' }) }),
    ];
    render(<DashboardPanel {...makeProps({
      activeCompany: makeCompany({ ledger }),
    })} />);
    expect(screen.getByText(/No date/)).toBeInTheDocument();
  });

  it('shows the Due balance text when balance > 0', () => {
    const ledger = [
      makeInvoice({ id: 'due-1', invoiceNumber: 'DUE-1', date: '2025-04-15', _totals: makeTotals({ grandTotal: 1000, balance: 500, status: 'Partial' }) }),
    ];
    render(<DashboardPanel {...makeProps({
      activeCompany: makeCompany({ ledger }),
    })} />);
    expect(screen.getByText(/Due ₹/)).toBeInTheDocument();
  });

  it('renders "Draft" placeholder when invoiceNumber is missing', () => {
    const ledger = [
      makeInvoice({ id: 'draft-1', invoiceNumber: '', date: '2025-04-15', _totals: makeTotals({ grandTotal: 1000, balance: 1000, status: 'Unpaid' }) }),
    ];
    render(<DashboardPanel {...makeProps({
      activeCompany: makeCompany({ ledger }),
    })} />);
    expect(screen.getAllByText('Draft').length).toBeGreaterThan(0);
  });
});

describe('DashboardPanel — revenue chart', () => {
  it('renders the chart figure with role="group" when chart data has non-zero values', () => {
    const { container } = render(<DashboardPanel {...makeProps({
      dashboardChartData: {
        chartData: [{ month: 'Apr', total: 1000 }, { month: 'May', total: 2000 }, { month: 'Jun', total: 0 }, { month: 'Jul', total: 0 }, { month: 'Aug', total: 0 }, { month: 'Sep', total: 0 }],
        maxRev: 2000,
      },
    })} />);
    const figure = container.querySelector('figure[role="group"][aria-label="Revenue chart"]');
    expect(figure).not.toBeNull();
  });

  it('renders the chart figcaption (sr-only) describing the chart', () => {
    render(<DashboardPanel {...makeProps({
      dashboardChartData: {
        chartData: [{ month: 'Apr', total: 1000 }, { month: 'May', total: 2000 }, { month: 'Jun', total: 0 }, { month: 'Jul', total: 0 }, { month: 'Aug', total: 0 }, { month: 'Sep', total: 0 }],
        maxRev: 2000,
      },
    })} />);
    expect(screen.getByText(/Bar chart of monthly revenue for the last 6 months/i)).toBeInTheDocument();
  });

  it('renders the empty-state caption when chartData is empty', () => {
    render(<DashboardPanel {...makeProps({
      dashboardChartData: { chartData: [], maxRev: 0 },
    })} />);
    expect(screen.getByText('No revenue yet')).toBeInTheDocument();
  });
});

describe('DashboardPanel — aging buckets computation', () => {
  function dateStr(offset: number) {
    const d = new Date(Date.now() - offset * 86400000);
    return d.toISOString().substring(0, 10);
  }

  it('counts an invoice in the 0–30 day bucket when 10 days old', () => {
    const ledger = [
      makeInvoice({ id: 'fresh-1', invoiceNumber: 'FRESH-1', date: dateStr(10), _totals: makeTotals({ grandTotal: 1000, balance: 1000, status: 'Unpaid' }) }),
    ];
    render(<DashboardPanel {...makeProps({ activeCompany: makeCompany({ ledger }) })} />);
    expect(screen.getByText(/Current \(0–30 days\)/i)).toBeInTheDocument();
  });

  it('excludes invoices with balance <= 0 from aging totals', () => {
    const ledger = [
      makeInvoice({ id: 'paid-1', invoiceNumber: 'PAID-1', date: dateStr(10), _totals: makeTotals({ grandTotal: 1000, balance: 0, status: 'Paid' }) }),
    ];
    render(<DashboardPanel {...makeProps({ activeCompany: makeCompany({ ledger }) })} />);
    expect(screen.getByText(/All caught up!/i)).toBeInTheDocument();
  });

  it('excludes invoices with empty date from aging totals', () => {
    const ledger = [
      makeInvoice({ id: 'no-date-1', invoiceNumber: 'NODATE-1', date: '', _totals: makeTotals({ grandTotal: 1000, balance: 1000, status: 'Unpaid' }) }),
    ];
    render(<DashboardPanel {...makeProps({ activeCompany: makeCompany({ ledger }) })} />);
    expect(screen.getByText(/All caught up!/i)).toBeInTheDocument();
  });

  it('renders the "All caught up!" empty state when aging total is 0', () => {
    render(<DashboardPanel {...makeProps({
      activeCompany: makeCompany({ ledger: [] }),
    })} />);
    expect(screen.getByText(/All caught up!/i)).toBeInTheDocument();
  });

  it('renders the "N Overdue" badge when any invoice is overdue', () => {
    const ledger = [
      makeInvoice({ id: 'od-1', invoiceNumber: 'OD-1', date: dateStr(45), _totals: makeTotals({ grandTotal: 1000, balance: 1000, status: 'Unpaid' }) }),
    ];
    render(<DashboardPanel {...makeProps({ activeCompany: makeCompany({ ledger }) })} />);
    expect(screen.getByText(/1 Overdue/i)).toBeInTheDocument();
  });

  it('renders the "N unpaid" count label', () => {
    const ledger = [
      makeInvoice({ id: 'unp-1', invoiceNumber: 'UNP-1', date: dateStr(10), _totals: makeTotals({ grandTotal: 1000, balance: 1000, status: 'Unpaid' }) }),
      makeInvoice({ id: 'unp-2', invoiceNumber: 'UNP-2', date: dateStr(45), _totals: makeTotals({ grandTotal: 1000, balance: 1000, status: 'Unpaid' }) }),
    ];
    render(<DashboardPanel {...makeProps({ activeCompany: makeCompany({ ledger }) })} />);
    expect(screen.getByText(/2 unpaid/i)).toBeInTheDocument();
  });

  it('renders the Total Outstanding footer row', () => {
    const ledger = [
      makeInvoice({ id: 'tot-1', invoiceNumber: 'TOT-1', date: dateStr(10), _totals: makeTotals({ grandTotal: 1000, balance: 1000, status: 'Unpaid' }) }),
    ];
    render(<DashboardPanel {...makeProps({ activeCompany: makeCompany({ ledger }) })} />);
    expect(screen.getByText('Total Outstanding')).toBeInTheDocument();
  });

  it('renders 3 progressbar elements with aria-labels for the 3 buckets', () => {
    const ledger = [
      makeInvoice({ id: 'fresh-1', invoiceNumber: 'F-1', date: dateStr(10), _totals: makeTotals({ grandTotal: 1000, balance: 1000, status: 'Unpaid' }) }),
      makeInvoice({ id: 'od30-1', invoiceNumber: 'O30-1', date: dateStr(45), _totals: makeTotals({ grandTotal: 2000, balance: 2000, status: 'Unpaid' }) }),
      makeInvoice({ id: 'od60-1', invoiceNumber: 'O60-1', date: dateStr(90), _totals: makeTotals({ grandTotal: 3000, balance: 3000, status: 'Unpaid' }) }),
    ];
    render(<DashboardPanel {...makeProps({ activeCompany: makeCompany({ ledger }) })} />);
    const bars = screen.getAllByRole('progressbar');
    expect(bars.length).toBeGreaterThanOrEqual(3);
  });
});

describe('DashboardPanel — data health', () => {
  it('hides the Data Health card when ledger is empty', () => {
    render(<DashboardPanel {...makeProps({ activeCompany: makeCompany({ ledger: [] }) })} />);
    expect(screen.queryByText('Data Health')).not.toBeInTheDocument();
  });

  it('shows health score 100 when there are no issues', () => {
    const ledger = [
      makeInvoice({ id: 'clean-1', invoiceNumber: 'CLEAN-1', date: '2025-04-15', _totals: makeTotals({ grandTotal: 1000, balance: 0, status: 'Paid' }), buyerGst: '27XYZAB5678C1Z9', items: [makeItem()] }),
    ];
    render(<DashboardPanel {...makeProps({
      activeCompany: makeCompany({ ledger, parties: [{ id: 'p1', address: '123 St' } as never], products: [{ id: 'pr1', hsn: '998314' } as never] }),
    })} />);
    expect(screen.getByText('100')).toBeInTheDocument();
    expect(screen.getByText(/All data looks great!/i)).toBeInTheDocument();
  });

  it('flags invoices missing buyer GSTIN', () => {
    const ledger = [
      makeInvoice({ id: 'no-gst-1', invoiceNumber: 'NOGST-1', date: '2025-04-15', _totals: makeTotals({ grandTotal: 1000, balance: 0, status: 'Paid' }), buyerGst: '' }),
    ];
    render(<DashboardPanel {...makeProps({
      activeCompany: makeCompany({ ledger, parties: [{ id: 'p1', address: '123 St' } as never], products: [{ id: 'pr1', hsn: '998314' } as never] }),
    })} />);
    expect(screen.getByText(/1 invoice missing buyer GSTIN/i)).toBeInTheDocument();
  });

  it('flags invoices with no items', () => {
    const ledger = [
      makeInvoice({ id: 'no-items-1', invoiceNumber: 'NOITEMS-1', date: '2025-04-15', _totals: makeTotals({ grandTotal: 1000, balance: 0, status: 'Paid' }), buyerGst: '27XYZAB5678C1Z9', items: [] }),
    ];
    render(<DashboardPanel {...makeProps({
      activeCompany: makeCompany({ ledger, parties: [{ id: 'p1', address: '123 St' } as never], products: [{ id: 'pr1', hsn: '998314' } as never] }),
    })} />);
    expect(screen.getByText(/1 invoice with no line items/i)).toBeInTheDocument();
  });

  it('flags parties missing addresses', () => {
    const ledger = [
      makeInvoice({ id: 'clean-1', invoiceNumber: 'CLEAN-1', date: '2025-04-15', _totals: makeTotals({ grandTotal: 1000, balance: 0, status: 'Paid' }), buyerGst: '27XYZAB5678C1Z9' }),
    ];
    render(<DashboardPanel {...makeProps({
      activeCompany: makeCompany({ ledger, parties: [{ id: 'p1', address: '' } as never], products: [{ id: 'pr1', hsn: '998314' } as never] }),
    })} />);
    expect(screen.getByText(/1 party missing address/i)).toBeInTheDocument();
  });

  it('flags products missing HSN', () => {
    const ledger = [
      makeInvoice({ id: 'clean-1', invoiceNumber: 'CLEAN-1', date: '2025-04-15', _totals: makeTotals({ grandTotal: 1000, balance: 0, status: 'Paid' }), buyerGst: '27XYZAB5678C1Z9' }),
    ];
    render(<DashboardPanel {...makeProps({
      activeCompany: makeCompany({ ledger, parties: [{ id: 'p1', address: '123 St' } as never], products: [{ id: 'pr1', hsn: '' } as never] }),
    })} />);
    expect(screen.getByText(/1 product missing HSN code/i)).toBeInTheDocument();
  });

  it('flags invoices with future dates', () => {
    const futureDate = new Date(Date.now() + 30 * 86400000).toISOString().substring(0, 10);
    const ledger = [
      makeInvoice({ id: 'future-1', invoiceNumber: 'FUTURE-1', date: futureDate, _totals: makeTotals({ grandTotal: 1000, balance: 0, status: 'Paid' }), buyerGst: '27XYZAB5678C1Z9' }),
    ];
    render(<DashboardPanel {...makeProps({
      activeCompany: makeCompany({ ledger, parties: [{ id: 'p1', address: '123 St' } as never], products: [{ id: 'pr1', hsn: '998314' } as never] }),
    })} />);
    expect(screen.getByText(/1 invoice with future date/i)).toBeInTheDocument();
  });

  it('clicking a data health issue navigates to the action tab', () => {
    const navigateTo = vi.fn();
    const ledger = [
      makeInvoice({ id: 'no-gst-1', invoiceNumber: 'NOGST-1', date: '2025-04-15', _totals: makeTotals({ grandTotal: 1000, balance: 0, status: 'Paid' }), buyerGst: '' }),
    ];
    render(<DashboardPanel {...makeProps({
      activeCompany: makeCompany({ ledger, parties: [{ id: 'p1', address: '123 St' } as never], products: [{ id: 'pr1', hsn: '998314' } as never] }),
      navigateTo,
    })} />);
    fireEvent.click(screen.getByText(/1 invoice missing buyer GSTIN/i));
    expect(navigateTo).toHaveBeenCalledWith('ledger');
  });

  it('reduces the health score for warning + error issues', () => {
    const ledger = [
      makeInvoice({ id: 'no-gst-1', invoiceNumber: 'NOGST-1', date: '2025-04-15', _totals: makeTotals({ grandTotal: 1000, balance: 0, status: 'Paid' }), buyerGst: '' }),
      makeInvoice({ id: 'no-items-1', invoiceNumber: 'NOITEMS-1', date: '2025-04-15', _totals: makeTotals({ grandTotal: 1000, balance: 0, status: 'Paid' }), buyerGst: '27XYZAB5678C1Z9', items: [] }),
    ];
    render(<DashboardPanel {...makeProps({
      activeCompany: makeCompany({ ledger, parties: [{ id: 'p1', address: '123 St' } as never], products: [{ id: 'pr1', hsn: '998314' } as never] }),
    })} />);
    expect(screen.getByText('65')).toBeInTheDocument();
  });
});

describe('DashboardPanel — AI duplicate detection', () => {
  function dateStr(offset: number) {
    const d = new Date(Date.now() - offset * 86400000);
    return d.toISOString().substring(0, 10);
  }

  it('flags two invoices with same party + similar amount (±2%) within 7 days', () => {
    const ledger = [
      makeInvoice({ id: 'dup-1', invoiceNumber: 'DUP-1', buyerName: 'Acme Corp', date: dateStr(2), _totals: makeTotals({ grandTotal: 1000, balance: 0, status: 'Paid' }) }),
      makeInvoice({ id: 'dup-2', invoiceNumber: 'DUP-2', buyerName: 'Acme Corp', date: dateStr(0), _totals: makeTotals({ grandTotal: 1000, balance: 0, status: 'Paid' }) }),
    ];
    render(<DashboardPanel {...makeProps({ activeCompany: makeCompany({ ledger }) })} />);
    expect(screen.getByText(/Possible Duplicate Invoices/i)).toBeInTheDocument();
    expect(screen.getByText(/#DUP-1 ↔ #DUP-2/)).toBeInTheDocument();
  });

  it('does not flag invoices 8+ days apart', () => {
    const ledger = [
      makeInvoice({ id: 'far-1', invoiceNumber: 'FAR-1', buyerName: 'Acme Corp', date: dateStr(10), _totals: makeTotals({ grandTotal: 1000, balance: 0, status: 'Paid' }) }),
      makeInvoice({ id: 'far-2', invoiceNumber: 'FAR-2', buyerName: 'Acme Corp', date: dateStr(0), _totals: makeTotals({ grandTotal: 1000, balance: 0, status: 'Paid' }) }),
    ];
    render(<DashboardPanel {...makeProps({ activeCompany: makeCompany({ ledger }) })} />);
    expect(screen.queryByText(/Possible Duplicate Invoices/i)).not.toBeInTheDocument();
  });

  it('does not flag invoices whose amounts differ by > 2%', () => {
    const ledger = [
      makeInvoice({ id: 'amt-1', invoiceNumber: 'AMT-1', buyerName: 'Acme Corp', date: dateStr(2), _totals: makeTotals({ grandTotal: 1000, balance: 0, status: 'Paid' }) }),
      makeInvoice({ id: 'amt-2', invoiceNumber: 'AMT-2', buyerName: 'Acme Corp', date: dateStr(0), _totals: makeTotals({ grandTotal: 1500, balance: 0, status: 'Paid' }) }),
    ];
    render(<DashboardPanel {...makeProps({ activeCompany: makeCompany({ ledger }) })} />);
    expect(screen.queryByText(/Possible Duplicate Invoices/i)).not.toBeInTheDocument();
  });

  it('does not flag non-sale transactions (purchases)', () => {
    const ledger = [
      makeInvoice({ id: 'pur-1', transactionType: 'purchase', invoiceNumber: 'PUR-1', buyerName: 'Acme Corp', date: dateStr(2), _totals: makeTotals({ grandTotal: 1000, balance: 0, status: 'Paid' }) }),
      makeInvoice({ id: 'pur-2', transactionType: 'purchase', invoiceNumber: 'PUR-2', buyerName: 'Acme Corp', date: dateStr(0), _totals: makeTotals({ grandTotal: 1000, balance: 0, status: 'Paid' }) }),
    ];
    render(<DashboardPanel {...makeProps({ activeCompany: makeCompany({ ledger }) })} />);
    expect(screen.queryByText(/Possible Duplicate Invoices/i)).not.toBeInTheDocument();
  });

  it('shows "+N more potential duplicates" message when > 5 duplicates exist', () => {
    const ledger: Invoice[] = [];
    for (let i = 0; i < 7; i++) {
      ledger.push(makeInvoice({
        id: `dup-${i}`, invoiceNumber: `DUP-${i}`, buyerName: 'Acme Corp',
        date: dateStr(i), _totals: makeTotals({ grandTotal: 1000, balance: 0, status: 'Paid' }),
      }));
    }
    render(<DashboardPanel {...makeProps({ activeCompany: makeCompany({ ledger }) })} />);
    expect(screen.getByText(/\+ \d+ more potential duplicates/i)).toBeInTheDocument();
  });

  it('shows the AI Insight alert role on duplicate detection', () => {
    const ledger = [
      makeInvoice({ id: 'dup-1', invoiceNumber: 'DUP-1', buyerName: 'Acme Corp', date: dateStr(2), _totals: makeTotals({ grandTotal: 1000, balance: 0, status: 'Paid' }) }),
      makeInvoice({ id: 'dup-2', invoiceNumber: 'DUP-2', buyerName: 'Acme Corp', date: dateStr(0), _totals: makeTotals({ grandTotal: 1000, balance: 0, status: 'Paid' }) }),
    ];
    render(<DashboardPanel {...makeProps({ activeCompany: makeCompany({ ledger }) })} />);
    const heading = screen.getByText(/Possible Duplicate Invoices/i);
    const alert = heading.closest('[role="alert"]');
    expect(alert).not.toBeNull();
  });
});

describe('DashboardPanel — filing deadline alert', () => {
  let originalCreateObjectURL: typeof URL.createObjectURL;
  let originalRevokeObjectURL: typeof URL.revokeObjectURL;
  let originalWindowOpen: typeof window.open;

  beforeEach(() => {
    vi.useFakeTimers();
    originalCreateObjectURL = URL.createObjectURL;
    originalRevokeObjectURL = URL.revokeObjectURL;
    originalWindowOpen = window.open;
  });

  afterEach(() => {
    vi.useRealTimers();
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
    window.open = originalWindowOpen;
  });

  it('shows the GSTR-1 alert banner when day of month <= 11', () => {
    vi.setSystemTime(new Date(2025, 3, 5)); 
    render(<DashboardPanel {...makeProps({
      activeCompany: makeCompany({ ledger: [] }),
    })} />);
    expect(screen.getByRole('alert')).toHaveTextContent(/GSTR-1 filing due/i);
  });

  it('shows the GSTR-3B alert banner when 11 < day <= 20', () => {
    vi.setSystemTime(new Date(2025, 3, 15)); 
    render(<DashboardPanel {...makeProps({
      activeCompany: makeCompany({ ledger: [] }),
    })} />);
    expect(screen.getByRole('alert')).toHaveTextContent(/GSTR-3B filing due/i);
  });

  it('hides the alert banner when day > 20', () => {
    vi.setSystemTime(new Date(2025, 3, 25)); 
    render(<DashboardPanel {...makeProps({
      activeCompany: makeCompany({ ledger: [] }),
    })} />);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('uses the warning (amber) styling when daysLeft > 2', () => {
    vi.setSystemTime(new Date(2025, 3, 1)); 
    render(<DashboardPanel {...makeProps({
      activeCompany: makeCompany({ ledger: [] }),
    })} />);
    const alert = screen.getByRole('alert');
    expect(alert.className).toContain('sb-warning-soft');
  });

  it('uses the destructive (red) styling when daysLeft <= 2', () => {
    vi.setSystemTime(new Date(2025, 3, 10)); 
    render(<DashboardPanel {...makeProps({
      activeCompany: makeCompany({ ledger: [] }),
    })} />);
    const alert = screen.getByRole('alert');
    expect(alert.className).toContain('destructive');
  });

  it('File Now button generates JSON download + opens portal + shows success toast', () => {
    vi.setSystemTime(new Date(2025, 3, 5)); 
    const showToast = vi.fn();
    URL.createObjectURL = vi.fn(() => 'blob:fake-url');
    URL.revokeObjectURL = vi.fn();
    const openSpy = vi.fn();
    window.open = openSpy;
    const ledger = [
      makeInvoice({ id: 'file-1', invoiceNumber: 'FILE-1', date: '2025-04-04', _totals: makeTotals({ grandTotal: 1000, balance: 0, status: 'Paid' }) }),
    ];
    render(<DashboardPanel {...makeProps({
      activeCompany: makeCompany({ ledger }),
      showToast,
    })} />);
    const fileBtn = screen.getByRole('button', { name: /File Now/i });
    fireEvent.click(fileBtn);
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/GSTR-1 JSON/i), 'success');
    expect(openSpy).toHaveBeenCalledWith('https://www.gst.gov.in/', '_blank', 'noopener,noreferrer');
  });

  it('File Now button shows error toast on failure', () => {
    vi.setSystemTime(new Date(2025, 3, 5));
    const showToast = vi.fn();
    const navigateTo = vi.fn();
    URL.createObjectURL = () => { throw new Error('boom'); };
    URL.revokeObjectURL = vi.fn();
    const ledger = [
      makeInvoice({ id: 'file-1', invoiceNumber: 'FILE-1', date: '2025-04-04', _totals: makeTotals({ grandTotal: 1000, balance: 0, status: 'Paid' }) }),
    ];
    render(<DashboardPanel {...makeProps({
      activeCompany: makeCompany({ ledger }),
      showToast, navigateTo,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /File Now/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/Failed to generate GSTR-1 JSON/i), 'error');
    expect(navigateTo).toHaveBeenCalledWith('gst');
  });
});

describe('DashboardPanel — revenue forecast', () => {
  it('renders the Revenue Forecast card when chartData has non-zero data', () => {
    render(<DashboardPanel {...makeProps({
      dashboardChartData: {
        chartData: [
          { month: 'Apr', total: 1000 }, { month: 'May', total: 2000 },
          { month: 'Jun', total: 3000 }, { month: 'Jul', total: 4000 },
          { month: 'Aug', total: 5000 }, { month: 'Sep', total: 6000 },
        ],
        maxRev: 6000,
      },
    })} />);
    expect(screen.getByText('Revenue Forecast')).toBeInTheDocument();
    expect(screen.getByText(/Linear projection/i)).toBeInTheDocument();
  });

  it('hides the Revenue Forecast card when all chartData is 0', () => {
    render(<DashboardPanel {...makeProps({
      dashboardChartData: {
        chartData: [
          { month: 'Apr', total: 0 }, { month: 'May', total: 0 },
          { month: 'Jun', total: 0 }, { month: 'Jul', total: 0 },
          { month: 'Aug', total: 0 }, { month: 'Sep', total: 0 },
        ],
        maxRev: 0,
      },
    })} />);
    expect(screen.queryByText('Revenue Forecast')).not.toBeInTheDocument();
  });

  it('renders the sparkline SVG with role="img" + aria-label', () => {
    const { container } = render(<DashboardPanel {...makeProps({
      dashboardChartData: {
        chartData: [
          { month: 'Apr', total: 1000 }, { month: 'May', total: 2000 },
          { month: 'Jun', total: 3000 }, { month: 'Jul', total: 4000 },
          { month: 'Aug', total: 5000 }, { month: 'Sep', total: 6000 },
        ],
        maxRev: 6000,
      },
    })} />);
    const svg = container.querySelector('svg[role="img"][aria-label*="Revenue trend sparkline"]');
    expect(svg).not.toBeNull();
  });

  it('renders the projected + monthly average figures', () => {
    render(<DashboardPanel {...makeProps({
      dashboardChartData: {
        chartData: [
          { month: 'Apr', total: 1000 }, { month: 'May', total: 2000 },
          { month: 'Jun', total: 3000 }, { month: 'Jul', total: 4000 },
          { month: 'Aug', total: 5000 }, { month: 'Sep', total: 6000 },
        ],
        maxRev: 6000,
      },
    })} />);
    expect(screen.getByText('Monthly Average')).toBeInTheDocument();
    expect(screen.getByText(/Based on 6-month trend/i)).toBeInTheDocument();
  });

  it('shows the trend direction (up/down/stable) label', () => {
    render(<DashboardPanel {...makeProps({
      dashboardChartData: {
        chartData: [
          { month: 'Apr', total: 1000 }, { month: 'May', total: 2000 },
          { month: 'Jun', total: 3000 }, { month: 'Jul', total: 4000 },
          { month: 'Aug', total: 5000 }, { month: 'Sep', total: 6000 },
        ],
        maxRev: 6000,
      },
    })} />);
    expect(screen.getByText(/↗ Trending up/i)).toBeInTheDocument();
  });
});

describe('DashboardPanel — top customers + top products', () => {
  it('renders the Top Customers list with rank + revenue', () => {
    const ledger = [
      makeInvoice({ id: 'tc-1', invoiceNumber: 'TC-1', buyerName: 'Acme Corp', date: '2025-04-15', _totals: makeTotals({ grandTotal: 5000, balance: 0, status: 'Paid' }) }),
      makeInvoice({ id: 'tc-2', invoiceNumber: 'TC-2', buyerName: 'Beta Inc', date: '2025-04-15', _totals: makeTotals({ grandTotal: 3000, balance: 0, status: 'Paid' }) }),
    ];
    render(<DashboardPanel {...makeProps({ activeCompany: makeCompany({ ledger }) })} />);
    expect(screen.getByText('Top Customers by Revenue')).toBeInTheDocument();
    expect(screen.getByText('Acme Corp')).toBeInTheDocument();
    expect(screen.getByText('Beta Inc')).toBeInTheDocument();
  });

  it('marks the top customer with a "Top" badge', () => {
    const ledger = [
      makeInvoice({ id: 'tc-1', invoiceNumber: 'TC-1', buyerName: 'Acme Corp', date: '2025-04-15', _totals: makeTotals({ grandTotal: 5000, balance: 0, status: 'Paid' }) }),
      makeInvoice({ id: 'tc-2', invoiceNumber: 'TC-2', buyerName: 'Beta Inc', date: '2025-04-15', _totals: makeTotals({ grandTotal: 3000, balance: 0, status: 'Paid' }) }),
    ];
    render(<DashboardPanel {...makeProps({ activeCompany: makeCompany({ ledger }) })} />);
    expect(screen.getByText('Top')).toBeInTheDocument();
  });

  it('excludes purchases from the Top Customers list', () => {
    const ledger = [
      makeInvoice({ id: 'pur-1', transactionType: 'purchase', invoiceNumber: 'PUR-1', buyerName: 'Supplier Co', date: '2025-04-15', _totals: makeTotals({ grandTotal: 9999, balance: 0, status: 'Paid' }) }),
    ];
    render(<DashboardPanel {...makeProps({ activeCompany: makeCompany({ ledger }) })} />);
    expect(screen.queryByText('Supplier Co')).not.toBeInTheDocument();
  });

  it('renders the Most-sold Products list with description + qty', () => {
    const ledger = [
      makeInvoice({
        id: 'mp-1', invoiceNumber: 'MP-1', date: '2025-04-15',
        items: [makeItem({ description: 'Widget A', quantity: 5, price: 100 })],
        _totals: makeTotals({ grandTotal: 500, balance: 0, status: 'Paid' }),
      }),
    ];
    render(<DashboardPanel {...makeProps({ activeCompany: makeCompany({ ledger }) })} />);
    expect(screen.getByText('Most-sold Products')).toBeInTheDocument();
    expect(screen.getByText('Widget A')).toBeInTheDocument();
  });

  it('Top Customers CSV export button calls downloadCsv with header + sanitized rows', () => {
    const ledger = [
      makeInvoice({ id: 'tc-1', invoiceNumber: 'TC-1', buyerName: '=SUM(A1)', date: '2025-04-15', _totals: makeTotals({ grandTotal: 5000, balance: 0, status: 'Paid' }) }),
    ];
    render(<DashboardPanel {...makeProps({ activeCompany: makeCompany({ ledger }) })} />);
    const btn = screen.getByRole('button', { name: /Export top customers to CSV/i });
    expect(btn).toBeInTheDocument();
    fireEvent.click(btn);
    expect(downloadCsvSpy).toHaveBeenCalledTimes(1);
    const [filename, rows] = downloadCsvSpy.mock.calls[0] as [string, string[]];
    expect(filename).toBe('top_customers.csv');
    expect(rows[0]).toBe('"Rank","Customer Name","Revenue","Invoice Count"');
    expect(rows[1]).toBe('"1","\t=SUM(A1)","5000.00","1"');
  });

  it('Top Products CSV export button calls downloadCsv with header + sanitized rows', () => {
    const ledger = [
      makeInvoice({
        id: 'mp-1', invoiceNumber: 'MP-1', date: '2025-04-15',
        items: [makeItem({ description: '@Cmd Widget', quantity: 5, price: 100, hsn: '998314' })],
        _totals: makeTotals({ grandTotal: 500, balance: 0, status: 'Paid' }),
      }),
    ];
    render(<DashboardPanel {...makeProps({ activeCompany: makeCompany({ ledger }) })} />);
    const btn = screen.getByRole('button', { name: /Export top products to CSV/i });
    expect(btn).toBeInTheDocument();
    fireEvent.click(btn);
    expect(downloadCsvSpy).toHaveBeenCalledTimes(1);
    const [filename, rows] = downloadCsvSpy.mock.calls[0] as [string, string[]];
    expect(filename).toBe('top_products.csv');
    expect(rows[0]).toBe('"Rank","Product Description","HSN","Quantity Sold","Revenue"');
    expect(rows[1]).toBe('"1","\t@Cmd Widget","998314","5","500.00"');
  });

  it('hides Top Customers + Top Products when both are empty', () => {
    render(<DashboardPanel {...makeProps({
      activeCompany: makeCompany({ ledger: [] }),
    })} />);
    expect(screen.queryByText('Top Customers by Revenue')).not.toBeInTheDocument();
    expect(screen.queryByText('Most-sold Products')).not.toBeInTheDocument();
  });
});

describe('DashboardPanel — recent activity timeline', () => {
  function makeAuditEntry(overrides: Partial<AuditLogEntry> = {}): AuditLogEntry {
    return {
      id: 'log-1', timestamp: Date.now(), action: 'CREATE', entity: 'Invoice',
      entityId: 'inv-1', entityName: 'INV-001', details: 'Created invoice', user: 'admin',
      ...overrides,
    };
  }

  it('hides the Recent Activity card when audit log is empty', () => {
    render(<DashboardPanel {...makeProps({ auditLog: [] })} />);
    expect(screen.queryByText('Recent Activity')).not.toBeInTheDocument();
  });

  it('renders the Recent Activity card with audit log entries', () => {
    render(<DashboardPanel {...makeProps({
      auditLog: [makeAuditEntry()],
    })} />);
    expect(screen.getByText('Recent Activity')).toBeInTheDocument();
    expect(screen.getByText('INV-001')).toBeInTheDocument();
  });

  it('renders at most 8 audit entries', () => {
    const auditLog: AuditLogEntry[] = [];
    for (let i = 0; i < 12; i++) {
      auditLog.push(makeAuditEntry({ id: `log-${i}`, entityName: `INV-${String(i).padStart(3, '0')}` }));
    }
    render(<DashboardPanel {...makeProps({ auditLog })} />);
    expect(screen.getByText('INV-000')).toBeInTheDocument();
    expect(screen.queryByText('INV-011')).not.toBeInTheDocument();
  });

  it('View all button navigates to audit', () => {
    const navigateTo = vi.fn();
    render(<DashboardPanel {...makeProps({
      auditLog: [makeAuditEntry()],
      navigateTo,
    })} />);
    const viewAllBtns = screen.getAllByRole('button', { name: /View all/i });
    fireEvent.click(viewAllBtns[viewAllBtns.length - 1]);
    expect(navigateTo).toHaveBeenCalledWith('audit');
  });

  it('renders the action badge (CREATE) per entry', () => {
    render(<DashboardPanel {...makeProps({
      auditLog: [makeAuditEntry({ action: 'CREATE' })],
    })} />);
    expect(screen.getByText('CREATE')).toBeInTheDocument();
  });

  it('renders the action badge (DELETE) per entry', () => {
    render(<DashboardPanel {...makeProps({
      auditLog: [makeAuditEntry({ action: 'DELETE', entityName: 'INV-DEL' })],
    })} />);
    expect(screen.getByText('DELETE')).toBeInTheDocument();
  });

  it('renders the action badge (PAYMENT) per entry', () => {
    render(<DashboardPanel {...makeProps({
      auditLog: [makeAuditEntry({ action: 'PAYMENT', entityName: 'INV-PAY' })],
    })} />);
    expect(screen.getByText('PAYMENT')).toBeInTheDocument();
  });

  it('renders the entry details text when present', () => {
    render(<DashboardPanel {...makeProps({
      auditLog: [makeAuditEntry({ details: 'Payment of ₹1000 recorded' })],
    })} />);
    expect(screen.getByText('Payment of ₹1000 recorded')).toBeInTheDocument();
  });
});
