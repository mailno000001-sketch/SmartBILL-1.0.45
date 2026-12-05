import { describe, it, expect, vi, afterEach, beforeAll } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import GstReportsPanel from '@/components/smartbill/panels/GstReportsPanel';
import {
  getSelect,
  getSelectOptions,
  selectOptionByValue,
} from '@/__tests__/helpers/themed-select';
import type {
  Company,
  Invoice,
  InvoiceItem,
} from '@/types';
import React from 'react';

vi.mock('@tanstack/react-virtual', () => ({
  useVirtualizer: ({ count }: { count: number }) => ({
    getVirtualItems: () =>
      Array.from({ length: count }, (_, i) => ({
        index: i,
        start: i * 36,
        size: 36,
        key: i,
      })),
    getTotalSize: () => count * 36,
  }),
}));

vi.mock('@/components/smartbill/panels/Gstr3bPanel', () => ({
  __esModule: true,
  default: ({ salesLedger }: { salesLedger: Invoice[] }) => (
    <div data-testid="gstr3b-panel">GSTR-3B ({salesLedger.length} sales)</div>
  ),
}));
vi.mock('@/components/smartbill/panels/Gstr2bReconPanel', () => ({
  __esModule: true,
  default: () => <div data-testid="gstr2b-panel">GSTR-2B Reconciliation</div>,
}));
vi.mock('@/components/smartbill/panels/Gstr9Panel', () => ({
  __esModule: true,
  default: () => <div data-testid="gstr9-panel">GSTR-9 Annual Return</div>,
}));
vi.mock('@/components/smartbill/panels/Gstr9cPanel', () => ({
  __esModule: true,
  default: () => <div data-testid="gstr9c-panel">GSTR-9C Reconciliation</div>,
}));

function makeItem(overrides: Partial<InvoiceItem> = {}): InvoiceItem {
  return {
    id: 'i1', description: 'Widget', hsn: '998314', quantity: 2, unit: 'Nos',
    price: 100, cgst: 9, sgst: 9, igst: 0, originalIndex: 1,
    ...overrides,
  } as unknown as InvoiceItem;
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
  const noop = vi.fn();
  return {
    gstSummary: {
      totalCgst: 0, totalSgst: 0, totalIgst: 0, totalTax: 0,
      totalTaxable: 0, totalGrand: 0, totalPaid: 0, totalOutstanding: 0,
      monthlyArr: [], invoiceCount: 0,
      outputCgst: 0, outputSgst: 0, outputIgst: 0, outputTaxTotal: 0,
      outputPaid: 0, outputOutstanding: 0, inputPaid: 0, inputOutstanding: 0,
    },
    gstFilter: { year: '', quarter: '', month: '' },
    setGstFilter: noop,
    gstTab: 'summary',
    setGstTab: noop,
    purchaseStats: {
      totalPurchases: 0, totalItcCgst: 0, totalItcSgst: 0, totalItcIgst: 0,
      totalItc: 0, totalPaid: 0, totalOutstanding: 0, count: 0,
    },
    handleToggleItcVerified: noop,
    activeCompany: makeCompany(),
    showToast: noop,
    navigateTo: noop,
    pageLoading: false,
    logAction: noop,
    ...overrides,
  };
}

beforeAll(() => {
  if (typeof globalThis.ResizeObserver === 'undefined') {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
       
    } as any;
  }
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('GstReportsPanel — header + buttons', () => {
  it('renders the section title "GST Compliance Reports" (both sr-only h1 + section h2)', () => {
    render(<GstReportsPanel {...makeProps()} />);
    expect(screen.getAllByText('GST Compliance Reports').length).toBeGreaterThanOrEqual(2);
  });

  it('renders Export GST CSV button (disabled when invoiceCount is 0)', () => {
    render(<GstReportsPanel {...makeProps()} />);
    expect(screen.getByRole('button', { name: /Export GST CSV/i })).toBeDisabled();
  });

  it('Export GST CSV is enabled when summary.invoiceCount > 0', () => {
    render(<GstReportsPanel {...makeProps({
      gstSummary: { ...makeProps().gstSummary, invoiceCount: 5 },
    })} />);
    expect(screen.getByRole('button', { name: /Export GST CSV/i })).not.toBeDisabled();
  });

  it('renders the Print button', () => {
    render(<GstReportsPanel {...makeProps()} />);
    expect(screen.getByRole('button', { name: /^Print$/i })).toBeInTheDocument();
  });
});

describe('GstReportsPanel — filters', () => {
  it('renders Year, Quarter, Month filter dropdowns', () => {
    render(<GstReportsPanel {...makeProps()} />);
    expect(screen.getByLabelText('Year')).toBeInTheDocument();
    expect(screen.getByLabelText('Quarter')).toBeInTheDocument();
    expect(screen.getByLabelText('Month')).toBeInTheDocument();
  });

  it('Quarter + Month dropdowns are disabled when no Year selected', () => {
    render(<GstReportsPanel {...makeProps()} />);
    expect(screen.getByLabelText('Quarter')).toBeDisabled();
    expect(screen.getByLabelText('Month')).toBeDisabled();
  });

  it('Year change calls setGstFilter (clears quarter + month)', () => {
    const setGstFilter = vi.fn();
    const ledger = [makeInvoice({ id: 'inv-1', date: '2025-04-15' })];
    render(<GstReportsPanel {...makeProps({
      gstFilter: { year: '2024', quarter: '1', month: '2024-04' },
      setGstFilter,
      activeCompany: makeCompany({ ledger }),
    })} />);
    selectOptionByValue(getSelect('Year'), '2025');
    expect(setGstFilter).toHaveBeenCalledWith({ year: '2025', quarter: '', month: '' });
  });

  it('Quarter change calls setGstFilter (preserves year, clears month)', () => {
    const setGstFilter = vi.fn();
    render(<GstReportsPanel {...makeProps({
      gstFilter: { year: '2025', quarter: '', month: '2025-04' },
      setGstFilter,
    })} />);
    selectOptionByValue(getSelect('Quarter'), '1');
    expect(setGstFilter).toHaveBeenCalledWith({ year: '2025', quarter: '1', month: '' });
  });
});

describe('GstReportsPanel — flat tab bar (v1.0.15: no More dropdown)', () => {
  it('renders all 17 tabs directly in the tab bar (Summary … Refund)', () => {
    render(<GstReportsPanel {...makeProps()} />);
    expect(screen.getByRole('tab', { name: /Summary/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /^GSTR-1$/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /^GSTR-3B$/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /GSTR-2B Recon/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /^Reconciliation$/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /^GSTR-9$/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /^GSTR-9C$/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Filing Checklist/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /^GSTR-1A$/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /^GSTR-4$/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /^GSTR-6$/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /^GSTR-7$/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /^GSTR-8$/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /^GSTR-10$/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /HSN\/SAC/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /ITC Register/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Refund \(RFD-01\)/i })).toBeInTheDocument();
    expect(screen.getAllByRole('tab')).toHaveLength(17);
  });

  it('default tab is "summary" (aria-selected=true)', () => {
    render(<GstReportsPanel {...makeProps()} />);
    expect(screen.getByRole('tab', { name: /Summary/i })).toHaveAttribute('aria-selected', 'true');
  });

  it('clicking GSTR-1 calls setGstTab with "gstr1"', () => {
    const setGstTab = vi.fn();
    render(<GstReportsPanel {...makeProps({ setGstTab })} />);
    fireEvent.click(screen.getByRole('tab', { name: /^GSTR-1$/i }));
    expect(setGstTab).toHaveBeenCalledWith('gstr1');
  });

  it('does NOT render a "More" dropdown button (removed per user request)', () => {
    render(<GstReportsPanel {...makeProps()} />);
    expect(screen.queryByRole('button', { name: /^More$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(screen.queryByRole('menuitem')).not.toBeInTheDocument();
  });
});

describe('GstReportsPanel — former More-dropdown tabs (now flat)', () => {
  it('clicking GSTR-6 tab calls setGstTab with "gstr6"', () => {
    const setGstTab = vi.fn();
    render(<GstReportsPanel {...makeProps({ setGstTab })} />);
    fireEvent.click(screen.getByRole('tab', { name: /^GSTR-6$/i }));
    expect(setGstTab).toHaveBeenCalledWith('gstr6');
  });

  it('clicking the HSN/SAC tab calls setGstTab with "hsn"', () => {
    const setGstTab = vi.fn();
    render(<GstReportsPanel {...makeProps({ setGstTab })} />);
    fireEvent.click(screen.getByRole('tab', { name: /HSN\/SAC/i }));
    expect(setGstTab).toHaveBeenCalledWith('hsn');
  });

  it('a former secondary tab shows the active (btn-primary) state when selected', () => {
    render(<GstReportsPanel {...makeProps({ gstTab: 'gstr4' })} />);
    const gstr4Tab = screen.getByRole('tab', { name: /^GSTR-4$/i });
    expect(gstr4Tab.getAttribute('aria-selected')).toBe('true');
    expect(gstr4Tab.className).toContain('btn-primary');
  });
});

describe('GstReportsPanel — secondary tabs render ComingSoonTab', () => {
  it('GSTR-1A tab shows the ComingSoonTab content', () => {
    render(<GstReportsPanel {...makeProps({ gstTab: 'gstr1a' })} />);
    expect(screen.getByText(/GSTR-1A — Revised Inward Supplies/i)).toBeInTheDocument();
  });

  it('GSTR-6 tab shows the ComingSoonTab content', () => {
    render(<GstReportsPanel {...makeProps({ gstTab: 'gstr6' })} />);
    expect(screen.getByText(/GSTR-6 — Input Service Distributor/i)).toBeInTheDocument();
  });

  it('GSTR-7 tab shows the ComingSoonTab content', () => {
    render(<GstReportsPanel {...makeProps({ gstTab: 'gstr7' })} />);
    expect(screen.getByText(/GSTR-7 — TDS Return/i)).toBeInTheDocument();
  });

  it('GSTR-8 tab shows the ComingSoonTab content', () => {
    render(<GstReportsPanel {...makeProps({ gstTab: 'gstr8' })} />);
    expect(screen.getByText(/GSTR-8 — TCS Return/i)).toBeInTheDocument();
  });

  it('GSTR-10 tab shows the ComingSoonTab content', () => {
    render(<GstReportsPanel {...makeProps({ gstTab: 'gstr10' })} />);
    expect(screen.getByText(/GSTR-10 — Final Return/i)).toBeInTheDocument();
  });
});

describe('GstReportsPanel — HSN/SAC tab', () => {
  it('renders the HSN/SAC Summary heading when gstTab is "hsn"', () => {
    render(<GstReportsPanel {...makeProps({ gstTab: 'hsn' })} />);
    expect(screen.getByText(/HSN\/SAC Summary/i)).toBeInTheDocument();
  });

  it('renders an HSN row when ledger has a sale invoice with an item', () => {
    const ledger = [makeInvoice({ id: 'inv-1', items: [makeItem({ hsn: '998314' })] })];
    render(<GstReportsPanel {...makeProps({
      gstTab: 'hsn',
      activeCompany: makeCompany({ ledger }),
    })} />);
    expect(screen.getByText('998314')).toBeInTheDocument();
  });
});

describe('GstReportsPanel — ITC tab', () => {
  it('renders the ITC Summary heading when gstTab is "itc"', () => {
    render(<GstReportsPanel {...makeProps({ gstTab: 'itc' })} />);
    expect(screen.getByText(/Input Tax Credit \(ITC\) Summary/i)).toBeInTheDocument();
  });

  it('shows Composition Scheme warning when activeCompany.isCompositionDealer is true', () => {
    render(<GstReportsPanel {...makeProps({
      gstTab: 'itc',
      activeCompany: makeCompany({ isCompositionDealer: true, compositionRate: 1, name: 'Acme' }),
    })} />);
    expect(screen.getByText(/Composition Scheme — No ITC/i)).toBeInTheDocument();
  });
});

describe('GstReportsPanel — Filing Checklist tab', () => {
  it('renders the Filing Checklist heading when gstTab is "filing"', () => {
    render(<GstReportsPanel {...makeProps({ gstTab: 'filing' })} />);
    expect(screen.getByText(/GST Filing Checklist/i)).toBeInTheDocument();
  });

  it('renders 5 checklist items', () => {
    render(<GstReportsPanel {...makeProps({ gstTab: 'filing' })} />);
    expect(screen.getByText('Verify tax liability')).toBeInTheDocument();
    expect(screen.getByText('Export GST CSV report')).toBeInTheDocument();
    expect(screen.getByText('Reconcile with ledger')).toBeInTheDocument();
    expect(screen.getByText('Upload to GST portal')).toBeInTheDocument();
    expect(screen.getByText('Mark returns as filed')).toBeInTheDocument();
  });

  it('"Open Ledger" button calls navigateTo("ledger")', () => {
    const navigateTo = vi.fn();
    render(<GstReportsPanel {...makeProps({ gstTab: 'filing', navigateTo })} />);
    fireEvent.click(screen.getByRole('button', { name: /^Open Ledger$/i }));
    expect(navigateTo).toHaveBeenCalledWith('ledger');
  });
});

describe('GstReportsPanel — Refund tab', () => {
  it('renders the Refund Application heading when gstTab is "refund"', () => {
    render(<GstReportsPanel {...makeProps({ gstTab: 'refund' })} />);
    expect(screen.getByText(/Refund Application \(RFD-01\)/i)).toBeInTheDocument();
  });

  it('renders the Inverted Duty Refund calculator card', () => {
    render(<GstReportsPanel {...makeProps({ gstTab: 'refund' })} />);
    const matches = screen.getAllByText(/Inverted Duty Refund/i);
    expect(matches.length).toBeGreaterThanOrEqual(1);
  });

  it('Calculate Refund button calls showToast with the refund amount', () => {
    const showToast = vi.fn();
    render(<GstReportsPanel {...makeProps({ gstTab: 'refund', showToast })} />);
    fireEvent.change(screen.getByLabelText('Net ITC on inputs (CGST+SGST+IGST+CESS)'), { target: { value: '100000' } });
    fireEvent.change(screen.getByLabelText('Inverted-rated Turnover'), { target: { value: '500000' } });
    fireEvent.change(screen.getByLabelText('Total Turnover'), { target: { value: '1000000' } });
    fireEvent.change(screen.getByLabelText('Tax Paid on Inverted Supply'), { target: { value: '25000' } });
    fireEvent.change(screen.getByLabelText('Manual Input CGST'), { target: { value: '50000' } });
    fireEvent.change(screen.getByLabelText('Manual Input IGST'), { target: { value: '50000' } });
    fireEvent.change(screen.getByLabelText('Manual Output CGST'), { target: { value: '12500' } });
    fireEvent.change(screen.getByLabelText('Manual Output IGST'), { target: { value: '12500' } });
    fireEvent.click(screen.getByRole('button', { name: /Calculate Refund/i }));
    expect(showToast).toHaveBeenCalled();
    expect(showToast.mock.calls[0][0]).toMatch(/Refund amount/i);
    expect(showToast.mock.calls[0][1]).toBe('success');
  });

  it('REFUSES the refund calc with no head basis (v1.0.41 Fix 3 — 50/50 fallback removed)', () => {
    const showToast = vi.fn();
    render(<GstReportsPanel {...makeProps({ gstTab: 'refund', showToast })} />);
    fireEvent.change(screen.getByLabelText('Net ITC on inputs (CGST+SGST+IGST+CESS)'), { target: { value: '100000' } });
    fireEvent.change(screen.getByLabelText('Tax Paid on Inverted Supply'), { target: { value: '25000' } });
    fireEvent.click(screen.getByRole('button', { name: /Calculate Refund/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('Cannot compute the head split'), 'error');
  });
});

describe('GstReportsPanel — Reconciliation tab', () => {
  it('renders the Reconciliation tab panel when gstTab is "reconciliation"', () => {
    render(<GstReportsPanel {...makeProps({ gstTab: 'reconciliation' })} />);
    const panel = document.getElementById('gst-panel-reconciliation');
    expect(panel).not.toBeNull();
    expect(panel?.getAttribute('role')).toBe('tabpanel');
  });
});

describe('GstReportsPanel — Summary tab default', () => {
  it('renders the Filing Status Tracker heading on the Summary tab', () => {
    render(<GstReportsPanel {...makeProps({ gstTab: 'summary' })} />);
    expect(screen.getByText(/Filing Status/i)).toBeInTheDocument();
  });

  it('renders the 3 GST summary cards (CGST, SGST, IGST Collected)', () => {
    render(<GstReportsPanel {...makeProps({
      gstTab: 'summary',
      gstSummary: { ...makeProps().gstSummary, outputCgst: 18000, outputSgst: 18000, outputIgst: 5000, invoiceCount: 3 },
    })} />);
    expect(screen.getByText('CGST Collected')).toBeInTheDocument();
    expect(screen.getByText('SGST Collected')).toBeInTheDocument();
    expect(screen.getByText('IGST Collected')).toBeInTheDocument();
  });
});

describe('GstReportsPanel — lazy-loaded sub-panels', () => {
  it('renders the GSTR-3B panel when gstTab is "gstr3b"', async () => {
    const ledger = [makeInvoice()];
    render(<GstReportsPanel {...makeProps({
      gstTab: 'gstr3b',
      activeCompany: makeCompany({ ledger }),
    })} />);
    expect(await screen.findByTestId('gstr3b-panel')).toBeInTheDocument();
  });

  it('renders the GSTR-2B Reconciliation panel when gstTab is "gstr2b"', async () => {
    render(<GstReportsPanel {...makeProps({ gstTab: 'gstr2b' })} />);
    expect(await screen.findByTestId('gstr2b-panel')).toBeInTheDocument();
  });

  it('renders the GSTR-9 panel when gstTab is "gstr9"', async () => {
    render(<GstReportsPanel {...makeProps({ gstTab: 'gstr9' })} />);
    expect(await screen.findByTestId('gstr9-panel')).toBeInTheDocument();
  });

  it('renders the GSTR-9C panel when gstTab is "gstr9c"', async () => {
    render(<GstReportsPanel {...makeProps({ gstTab: 'gstr9c' })} />);
    expect(await screen.findByTestId('gstr9c-panel')).toBeInTheDocument();
  });
});

describe('GstReportsPanel — ARIA tablist', () => {
  it('has role="tablist" with aria-label', () => {
    render(<GstReportsPanel {...makeProps()} />);
    const tablist = screen.getByRole('tablist', { name: /GST report type/i });
    expect(tablist).toBeInTheDocument();
  });

  it('each tab has aria-controls pointing to its panel id', () => {
    render(<GstReportsPanel {...makeProps()} />);
    const summaryTab = screen.getByRole('tab', { name: /Summary/i });
    expect(summaryTab.getAttribute('aria-controls')).toBe('gst-panel-summary');
  });
});

describe('GstReportsPanel — Export CSV + Print details', () => {
  it('Export GST CSV calls showToast "GST report exported to CSV." when clicked (invoiceCount > 0)', () => {
    const showToast = vi.fn();
    render(<GstReportsPanel {...makeProps({
      gstSummary: { ...makeProps().gstSummary, invoiceCount: 5 },
      showToast,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Export GST CSV/i }));
    expect(showToast).toHaveBeenCalledWith('GST report exported to CSV.');
  });

  it('Export GST CSV button is enabled (GST filing gate removed)', () => {
    render(<GstReportsPanel {...makeProps({
      gstSummary: { ...makeProps().gstSummary, invoiceCount: 5 },
    })} />);
    expect(screen.getByRole('button', { name: /Export GST CSV/i })).not.toBeDisabled();
  });

  it('Print button: window.open returns null → "Pop-up blocked" error toast', () => {
    const showToast = vi.fn();
    vi.spyOn(window, 'open').mockReturnValue(null);
    render(<GstReportsPanel {...makeProps({ showToast })} />);
    fireEvent.click(screen.getByRole('button', { name: /^Print$/i }));
    expect(showToast).toHaveBeenCalledWith('Pop-up blocked. Please allow pop-ups for SmartBILL.', 'error');
  });

  it('Print button: success path shows "Opened print preview in a new window." toast', () => {
    const showToast = vi.fn();
    const mockWin = {
      document: { write: vi.fn(), close: vi.fn() },
      print: vi.fn(),
      focus: vi.fn(),
    };
    vi.spyOn(window, 'open').mockReturnValue(mockWin as unknown as Window);
    render(<GstReportsPanel {...makeProps({ showToast })} />);
    fireEvent.click(screen.getByRole('button', { name: /^Print$/i }));
    expect(showToast).toHaveBeenCalledWith('Opened print preview in a new window.', 'success');
  });

  it('Print button title is "Print this report (clean A4 layout)"', () => {
    render(<GstReportsPanel {...makeProps()} />);
    const printBtn = screen.getByRole('button', { name: /^Print$/i });
    expect(printBtn.getAttribute('title')).toBe('Print this report (clean A4 layout)');
  });
});

describe('GstReportsPanel — filter dropdowns full coverage', () => {
  it('Month change calls setGstFilter (preserves year, clears quarter)', () => {
    const setGstFilter = vi.fn();
    render(<GstReportsPanel {...makeProps({
      gstFilter: { year: '2025', quarter: '1', month: '' },
      setGstFilter,
    })} />);
    selectOptionByValue(getSelect('Month'), '2025-04');
    expect(setGstFilter).toHaveBeenCalledWith({ year: '2025', quarter: '', month: '2025-04' });
  });

  it('Year dropdown includes years from the ledger + the current year', () => {
    const ledger = [
      makeInvoice({ id: 'inv-1', date: '2024-04-15' }),
      makeInvoice({ id: 'inv-2', date: '2025-04-15' }),
    ];
    render(<GstReportsPanel {...makeProps({
      activeCompany: makeCompany({ ledger }),
    })} />);
    const yearSelect = getSelect('Year');
    const options = getSelectOptions(yearSelect).map(o => o.value);
    expect(options).toContain('2024');
    expect(options).toContain('2025');
    expect(options[0]).toBe(''); 
  });

  it('Quarter dropdown has 4 quarter options (Q1-Q4)', () => {
    render(<GstReportsPanel {...makeProps({
      gstFilter: { year: '2025', quarter: '', month: '' },
    })} />);
    const quarterSelect = getSelect('Quarter');
    const optionTexts = getSelectOptions(quarterSelect).map(o => o.label);
    expect(optionTexts).toContain('Q1 (Apr-Jun)');
    expect(optionTexts).toContain('Q2 (Jul-Sep)');
    expect(optionTexts).toContain('Q3 (Oct-Dec)');
    expect(optionTexts).toContain('Q4 (Jan-Mar)');
  });

  it('Quarter dropdown is enabled when Year is selected', () => {
    render(<GstReportsPanel {...makeProps({
      gstFilter: { year: '2025', quarter: '', month: '' },
    })} />);
    expect(screen.getByLabelText('Quarter')).not.toBeDisabled();
    expect(screen.getByLabelText('Month')).not.toBeDisabled();
  });

  it('Month dropdown has 12 month options (January-December)', () => {
    render(<GstReportsPanel {...makeProps({
      gstFilter: { year: '2025', quarter: '', month: '' },
    })} />);
    const monthSelect = getSelect('Month');
    const monthOptions = getSelectOptions(monthSelect);
    expect(monthOptions.length).toBe(13); 
    const optionTexts = monthOptions.map(o => o.label);
    expect(optionTexts).toContain('January');
    expect(optionTexts).toContain('December');
  });

  it('Month options carry FY-AWARE calendar years (Q4 months use year+1) — F3-A1', () => {
    render(<GstReportsPanel {...makeProps({
      gstFilter: { year: '2024', quarter: '', month: '' },
    })} />);
    const monthSelect = getSelect('Month');
    const values = getSelectOptions(monthSelect).map(o => o.value);
    expect(values).toEqual([
      '', '2025-01', '2025-02', '2025-03',
      '2024-04', '2024-05', '2024-06', '2024-07', '2024-08',
      '2024-09', '2024-10', '2024-11', '2024-12',
    ]);
  });

  it('selecting January under FY 2024-25 sets month to the CALENDAR value 2025-01', () => {
    const setGstFilter = vi.fn();
    render(<GstReportsPanel {...makeProps({
      gstFilter: { year: '2024', quarter: '', month: '' },
      setGstFilter,
    })} />);
    selectOptionByValue(getSelect('Month'), '2025-01');
    expect(setGstFilter).toHaveBeenCalledWith({ year: '2024', quarter: '', month: '2025-01' });
  });
});

describe('GstReportsPanel — tab bar ARIA + keyboard nav', () => {
  it('renders each tab with aria-controls pointing to its panel id', () => {
    render(<GstReportsPanel {...makeProps()} />);
    const gstr1Tab = screen.getByRole('tab', { name: /^GSTR-1$/i });
    expect(gstr1Tab.getAttribute('aria-controls')).toBe('gst-panel-gstr1');
    const gstr9Tab = screen.getByRole('tab', { name: /^GSTR-9$/i });
    expect(gstr9Tab.getAttribute('aria-controls')).toBe('gst-panel-gstr9');
  });

  it('inactive tabs have aria-selected="false"', () => {
    render(<GstReportsPanel {...makeProps({ gstTab: 'summary' })} />);
    expect(screen.getByRole('tab', { name: /^GSTR-1$/i })).toHaveAttribute('aria-selected', 'false');
    expect(screen.getByRole('tab', { name: /^GSTR-3B$/i })).toHaveAttribute('aria-selected', 'false');
  });

  it('ArrowRight on the Summary tab calls setGstTab with the next tab (gstr1)', () => {
    const setGstTab = vi.fn();
    render(<GstReportsPanel {...makeProps({ gstTab: 'summary', setGstTab })} />);
    const summaryTab = screen.getByRole('tab', { name: /Summary/i });
    fireEvent.keyDown(summaryTab, { key: 'ArrowRight' });
    expect(setGstTab).toHaveBeenCalledWith('gstr1');
  });

  it('ArrowLeft on the Summary tab wraps to the last tab (refund)', () => {
    const setGstTab = vi.fn();
    render(<GstReportsPanel {...makeProps({ gstTab: 'summary', setGstTab })} />);
    const summaryTab = screen.getByRole('tab', { name: /Summary/i });
    fireEvent.keyDown(summaryTab, { key: 'ArrowLeft' });
    expect(setGstTab).toHaveBeenCalledWith('refund');
  });

  it('Home key on the Summary tab calls setGstTab with the first tab (summary)', () => {
    const setGstTab = vi.fn();
    render(<GstReportsPanel {...makeProps({ gstTab: 'gstr3b', setGstTab })} />);
    const gstr3bTab = screen.getByRole('tab', { name: /^GSTR-3B$/i });
    fireEvent.keyDown(gstr3bTab, { key: 'Home' });
    expect(setGstTab).toHaveBeenCalledWith('summary');
  });

  it('End key calls setGstTab with the last tab (refund)', () => {
    const setGstTab = vi.fn();
    render(<GstReportsPanel {...makeProps({ gstTab: 'summary', setGstTab })} />);
    const summaryTab = screen.getByRole('tab', { name: /Summary/i });
    fireEvent.keyDown(summaryTab, { key: 'End' });
    expect(setGstTab).toHaveBeenCalledWith('refund');
  });
});

describe('GstReportsPanel — secondary tab content', () => {
  it('GSTR-4 tab renders the GSTR-4 FY heading when isCompositionDealer=true', () => {
    render(<GstReportsPanel {...makeProps({
      gstTab: 'gstr4',
      activeCompany: makeCompany({ isCompositionDealer: true, compositionRate: 1 }),
    })} />);
    expect(screen.getByText(/GSTR-4 — FY/i)).toBeInTheDocument();
  });

  it('GSTR-4 tab shows the "Not Applicable" warning when isCompositionDealer is false', () => {
    render(<GstReportsPanel {...makeProps({
      gstTab: 'gstr4',
      activeCompany: makeCompany({ isCompositionDealer: false }),
    })} />);
    expect(screen.getByText('Not Applicable')).toBeInTheDocument();
    expect(screen.getByText(/GSTR-4 is only applicable to composition dealers/i)).toBeInTheDocument();
    expect(screen.queryByText(/GSTR-4 — FY/i)).not.toBeInTheDocument();
  });

  it('GSTR-1 tab renders the GSTR-1 panel content', () => {
    render(<GstReportsPanel {...makeProps({ gstTab: 'gstr1' })} />);
    expect(screen.getByText(/GSTR-1 Export/i)).toBeInTheDocument();
  });

  it('renders the descriptive paragraph about CGST/SGST/IGST liability', () => {
    render(<GstReportsPanel {...makeProps()} />);
    expect(screen.getByText(/Track your CGST, SGST, and IGST tax liability across invoices/i)).toBeInTheDocument();
  });

  it('does NOT render a "More" button with the folder-tree icon (dropdown removed)', () => {
    render(<GstReportsPanel {...makeProps()} />);
    expect(screen.queryByRole('button', { name: /^More$/i })).not.toBeInTheDocument();
    expect(document.querySelector('i.fa-folder-tree')).toBeNull();
  });
});

describe('GstReportsPanel — Summary tab detailed content', () => {
  it('renders the Filing Status Tracker + CGST/SGST/IGST Collected cards', () => {
    render(<GstReportsPanel {...makeProps({
      gstTab: 'summary',
      gstSummary: {
        ...makeProps().gstSummary,
        outputCgst: 18000, outputSgst: 18000, outputIgst: 5000,
        invoiceCount: 3,
      },
    })} />);
    expect(screen.getByText(/Filing Status/i)).toBeInTheDocument();
    expect(screen.getByText('CGST Collected')).toBeInTheDocument();
    expect(screen.getByText('SGST Collected')).toBeInTheDocument();
    expect(screen.getByText('IGST Collected')).toBeInTheDocument();
  });

  it('renders the formatted CGST Collected value', () => {
    const { container } = render(<GstReportsPanel {...makeProps({
      gstTab: 'summary',
      gstSummary: {
        ...makeProps().gstSummary,
        outputCgst: 18000, outputSgst: 18000, outputIgst: 5000,
        invoiceCount: 3,
      },
    })} />);
    expect(container.textContent).toContain('18,000.00');
  });
});

describe('GstReportsPanel — Filing Checklist tab details', () => {
  it('renders the "Open Ledger" button when gstTab is "filing"', () => {
    const navigateTo = vi.fn();
    render(<GstReportsPanel {...makeProps({ gstTab: 'filing', navigateTo })} />);
    expect(screen.getByRole('button', { name: /^Open Ledger$/i })).toBeInTheDocument();
  });

  it('renders the GST Filing Checklist heading + 5 numbered checklist items', () => {
    render(<GstReportsPanel {...makeProps({ gstTab: 'filing' })} />);
    expect(screen.getByText(/GST Filing Checklist/i)).toBeInTheDocument();
    expect(screen.getByText('Verify tax liability')).toBeInTheDocument();
    expect(screen.getByText('Export GST CSV report')).toBeInTheDocument();
    expect(screen.getByText('Reconcile with ledger')).toBeInTheDocument();
    expect(screen.getByText('Upload to GST portal')).toBeInTheDocument();
    expect(screen.getByText('Mark returns as filed')).toBeInTheDocument();
  });
});

describe('GstReportsPanel — Refund tab details', () => {
  it('renders 4 input fields for the Inverted Duty Refund calculator', () => {
    render(<GstReportsPanel {...makeProps({ gstTab: 'refund' })} />);
    expect(screen.getByLabelText('Net ITC on inputs (CGST+SGST+IGST+CESS)')).toBeInTheDocument();
    expect(screen.getByLabelText('Inverted-rated Turnover')).toBeInTheDocument();
    expect(screen.getByLabelText('Total Turnover')).toBeInTheDocument();
    expect(screen.getByLabelText('Tax Paid on Inverted Supply')).toBeInTheDocument();
  });

  it('Calculate Refund button is present on the Refund tab', () => {
    render(<GstReportsPanel {...makeProps({ gstTab: 'refund' })} />);
    expect(screen.getByRole('button', { name: /Calculate Refund/i })).toBeInTheDocument();
  });
});

describe('GstReportsPanel — HSN/SAC tab details', () => {
  it('renders the HSN/SAC table column headers when ledger has a sale', () => {
    const ledger = [makeInvoice({ id: 'inv-1', items: [makeItem({ hsn: '998314' })] })];
    render(<GstReportsPanel {...makeProps({
      gstTab: 'hsn',
      activeCompany: makeCompany({ ledger }),
    })} />);
    expect(screen.getByText(/HSN\/SAC Summary/i)).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: /^HSN\/SAC$/i })).toBeInTheDocument();
  });

  it('does NOT render HSN table when the ledger is empty (shows "No HSN data")', () => {
    const { container } = render(<GstReportsPanel {...makeProps({
      gstTab: 'hsn',
      activeCompany: makeCompany({ ledger: [] }),
    })} />);
    expect(container.textContent).toMatch(/No HSN data/);
  });
});

describe('GstReportsPanel — default tab state', () => {
  it('Summary tab is active by default (aria-selected="true")', () => {
    render(<GstReportsPanel {...makeProps()} />);
    expect(screen.getByRole('tab', { name: /Summary/i })).toHaveAttribute('aria-selected', 'true');
  });

  it('Summary tab has tabindex=0, others have tabindex=-1 (roving tabindex)', () => {
    render(<GstReportsPanel {...makeProps()} />);
    const summaryTab = screen.getByRole('tab', { name: /Summary/i });
    const gstr1Tab = screen.getByRole('tab', { name: /^GSTR-1$/i });
    expect(summaryTab.getAttribute('tabindex')).toBe('0');
    expect(gstr1Tab.getAttribute('tabindex')).toBe('-1');
  });
});
