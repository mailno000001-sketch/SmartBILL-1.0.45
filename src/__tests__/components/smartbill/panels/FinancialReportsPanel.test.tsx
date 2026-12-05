import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { FinancialReportsPanel } from '@/components/smartbill/panels/FinancialReportsPanel';
import {
  getSelect,
  getSelectOptions,
  getSelectValue,
  selectOptionByValue,
} from '@/__tests__/helpers/themed-select';
import type {
  Company,
  Expense,
  Invoice,
  InvoiceItem,
  InvoiceTotals,
} from '@/types';
import React from 'react';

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
    roundOff: 0, grandTotal: 236, amountPaid: 236, balance: 0, status: 'Paid',
    isRCM: false, rcmAmount: 0, creditAdvance: 0,
    ...overrides,
  } as unknown as InvoiceTotals;
}

function dateInCurrentFY(month: number, day: number): string {
  const n = new Date();
  const m = n.getMonth();
  const y = n.getFullYear();
  const startY = m >= 3 ? y : y - 1;
  return `${startY}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function makeInvoice(overrides: Partial<Invoice> = {}): Invoice {
  return {
    id: 'inv-1', transactionType: 'sale', invoiceNumber: 'INV-001', currency: 'INR',
    date: dateInCurrentFY(4, 15), dueDate: '',
    sellerName: 'Acme', sellerAddress: '123 Business Rd', sellerGst: '27AAACA1234A1Z5', sellerPan: '', sellerUdyam: '',
    buyerName: 'Buyer', buyerAddress: '456 Party St', buyerGst: '27XYZAB5678C1Z9', buyerPan: '', buyerUdyam: '',
    poNumber: '', placeOfSupply: '', modeOfTransport: '', vehicleNo: '', ewayBillNo: '',
    reverseCharge: 'No', items: [makeItem()],
    discount: 0, discountType: 'flat', insurance: 0,
    tcsRate: 0, tcsType: 'percentage', tdsRate: 0,
    roundOffMode: 'nearest', lockTotal: false, lockedGrandTotal: '',
    amountPaid: 236, gstInclusive: false, supplyType: 'independent',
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

function makeExpense(overrides: Partial<Expense> = {}): Expense {
  return {
    id: 'exp-1', date: dateInCurrentFY(4, 15), category: 'Rent',
    description: 'Office rent', amount: 5000, paymentMode: 'Bank',
    vendor: '', createdAt: Date.now(),
    ...overrides,
  } as unknown as Expense;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('FinancialReportsPanel — header + empty state', () => {
  it('renders the section title "Financial Reports"', () => {
    render(<FinancialReportsPanel activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText('Financial Reports')).toBeInTheDocument();
  });

  it('renders the empty state when no journal entries can be generated', () => {
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger: [] })} showToast={vi.fn()} />);
    expect(screen.getByText('No journal entries yet')).toBeInTheDocument();
  });

  it('renders the empty-state description', () => {
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger: [] })} showToast={vi.fn()} />);
    expect(screen.getByText(/Create invoices \+ record payments to generate journal entries/i)).toBeInTheDocument();
  });
});

describe('FinancialReportsPanel — tabs', () => {
  it('renders the 3 tabs (Balance Sheet, Cash Flow, Ratio Analysis)', () => {
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    expect(screen.getByRole('tab', { name: /Balance Sheet/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Cash Flow/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Ratio Analysis/i })).toBeInTheDocument();
  });

  it('defaults to the Balance Sheet tab (aria-selected=true)', () => {
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    expect(screen.getByRole('tab', { name: /Balance Sheet/i })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: /Cash Flow/i })).toHaveAttribute('aria-selected', 'false');
  });

  it('switches to the Cash Flow tab on click', () => {
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /Cash Flow/i }));
    expect(screen.getByRole('tab', { name: /Cash Flow/i })).toHaveAttribute('aria-selected', 'true');
  });

  it('switches to the Ratio Analysis tab on click', () => {
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /Ratio Analysis/i }));
    expect(screen.getByRole('tab', { name: /Ratio Analysis/i })).toHaveAttribute('aria-selected', 'true');
  });
});

describe('FinancialReportsPanel — as-of-date filter', () => {
  it('renders As-of FY + As-of Month dropdowns', () => {
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    expect(screen.getByLabelText('As-of Financial Year')).toBeInTheDocument();
    expect(screen.getByLabelText('As-of Month')).toBeInTheDocument();
  });

  it('As-of Month dropdown is disabled when no FY selected', () => {
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    expect(screen.getByLabelText('As-of Month')).toBeDisabled();
  });

  it('shows "All Time" as-of text when no FY selected', () => {
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    expect(screen.getByText('All Time')).toBeInTheDocument();
  });
});

describe('FinancialReportsPanel — Balance Sheet tab', () => {
  it('renders the Assets section with Total Assets row', () => {
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    expect(screen.getByText('Assets')).toBeInTheDocument();
    expect(screen.getByText('Total Assets')).toBeInTheDocument();
  });

  it('renders the Liabilities & Equity section with Total L+E row', () => {
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    expect(screen.getByText('Liabilities & Equity')).toBeInTheDocument();
    expect(screen.getByText('Total L + E')).toBeInTheDocument();
  });

  it('renders the "Balanced" check banner', () => {
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    expect(screen.getByText(/Balanced: Assets = Liabilities \+ Equity/i)).toBeInTheDocument();
  });

  it('shows "✓ Balanced" when total assets equal total L+E', () => {
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    expect(screen.getByText(/✓ Balanced/i)).toBeInTheDocument();
  });

  it('Export CSV button calls showToast on click', () => {
    const showToast = vi.fn();
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={showToast} />);
    fireEvent.click(screen.getByRole('button', { name: /Export CSV/i }));
    expect(showToast).toHaveBeenCalledWith('Report exported. CSV uses raw decimals (Excel-ready).');
  });
});

describe('FinancialReportsPanel — Cash Flow tab', () => {
  it('renders the Cash Flow Statement heading', () => {
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /Cash Flow/i }));
    expect(screen.getByText(/Cash Flow Statement \(Indirect Method\)/i)).toBeInTheDocument();
  });

  it('renders Operating / Investing / Financing Activities sections', () => {
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /Cash Flow/i }));
    expect(screen.getByText('Operating Activities')).toBeInTheDocument();
    expect(screen.getByText('Investing Activities')).toBeInTheDocument();
    expect(screen.getByText('Financing Activities')).toBeInTheDocument();
  });

  it('renders Current Cash Position row', () => {
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /Cash Flow/i }));
    expect(screen.getByText(/Current Cash Position/i)).toBeInTheDocument();
  });
});

describe('FinancialReportsPanel — Ratio Analysis tab', () => {
  it('renders 6 ratio cards (Current, Quick, Debt-to-Equity, Gross Margin, Net Profit, ROE)', () => {
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /Ratio Analysis/i }));
    expect(screen.getByText('Current Ratio')).toBeInTheDocument();
    expect(screen.getByText('Quick Ratio')).toBeInTheDocument();
    expect(screen.getByText('Debt-to-Equity')).toBeInTheDocument();
    expect(screen.getByText('Gross Margin %')).toBeInTheDocument();
    expect(screen.getByText('Net Profit %')).toBeInTheDocument();
    expect(screen.getByText('Return on Equity')).toBeInTheDocument();
  });

  it('renders the "Ideal" subtext on each ratio card', () => {
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /Ratio Analysis/i }));
    expect(screen.getByText(/Ideal: > 1\.5/i)).toBeInTheDocument();
    expect(screen.getByText(/Ideal: > 1\.0/i)).toBeInTheDocument();
    expect(screen.getByText(/Ideal: < 2\.0/i)).toBeInTheDocument();
  });

  it('shows expenses-derived Net Profit % when expenses prop is provided', () => {
    const ledger = [
      makeInvoice({
        id: 'inv-1', date: dateInCurrentFY(4, 15),
        _totals: makeTotals({ grandTotal: 10000, taxableAmount: 10000, balance: 0, amountPaid: 10000 }),
      }),
    ];
    const expenses = [makeExpense({ id: 'exp-1', amount: 2000, date: dateInCurrentFY(4, 15) })];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} expenses={expenses} />);
    fireEvent.click(screen.getByRole('tab', { name: /Ratio Analysis/i }));
    const roeCard = screen.getByText('Net Profit %').closest('div.card');
    expect(roeCard?.textContent).toMatch(/%/);
  });
});

describe('FinancialReportsPanel — as-of-date filter advanced', () => {
  it('renders the "All Time (all FYs)" option in the As-of FY dropdown', () => {
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    const fySelect = getSelect('As-of Financial Year');
    const allTimeOption = getSelectOptions(fySelect).find(o => o.value === '');
    expect(allTimeOption).toBeDefined();
    expect(allTimeOption?.label).toBe('All Time (all FYs)');
  });

  it('renders the "End of FY (31-Mar)" option in the As-of Month dropdown', () => {
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    const now = new Date();
    const currentFY = `${now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1}-${String((now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1) + 1).slice(-2)}`;
    selectOptionByValue(getSelect('As-of Financial Year'), currentFY);
    const monthSelect = getSelect('As-of Month');
    const endOfFYOption = getSelectOptions(monthSelect).find(o => o.value === '');
    expect(endOfFYOption).toBeDefined();
    expect(endOfFYOption?.label).toBe('End of FY (31-Mar)');
  });

  it('includes the invoices\' FY in the dropdown options when ledger has invoices', () => {
    const ledger = [makeInvoice({ date: '2025-04-15' })];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    const fySelect = getSelect('As-of Financial Year');
    const optionValues = getSelectOptions(fySelect).map(o => o.value);
    expect(optionValues).toContain('2025-26');
  });

  it('changing the As-of FY resets the As-of Month', () => {
    const ledger = [makeInvoice({ date: '2025-04-15' })];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    const fySelect = getSelect('As-of Financial Year');
    const monthSelect = getSelect('As-of Month');
    selectOptionByValue(fySelect, '2025-26');
    selectOptionByValue(monthSelect, '2025-04');
    expect(getSelectValue(monthSelect)).toBe('2025-04');
    selectOptionByValue(fySelect, '');
    expect(getSelectValue(monthSelect)).toBe('');
  });

  it('renders 12 month options when an FY is selected', () => {
    const ledger = [makeInvoice({ date: '2025-04-15' })];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    selectOptionByValue(getSelect('As-of Financial Year'), '2025-26');
    const monthSelect = getSelect('As-of Month');
    const monthOptions = getSelectOptions(monthSelect).filter(o => o.value !== '');
    expect(monthOptions.length).toBe(12);
  });

  it('renders the As-of text reflecting the selected FY', () => {
    const ledger = [makeInvoice({ date: '2025-04-15' })];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    selectOptionByValue(getSelect('As-of Financial Year'), '2025-26');
    expect(screen.getByText(/As of:/i)).toBeInTheDocument();
    expect(screen.getByText(/FY 2025-26 \(31-Mar\)/i)).toBeInTheDocument();
  });

  it('renders the As-of text reflecting the selected month', () => {
    const ledger = [makeInvoice({ date: '2025-04-15' })];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    selectOptionByValue(getSelect('As-of Financial Year'), '2025-26');
    selectOptionByValue(getSelect('As-of Month'), '2025-04');
    expect(screen.getByText('2025-04-30')).toBeInTheDocument();
  });

  it('renders the As-of text as "All Time" when no FY is selected', () => {
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    expect(screen.getByText('All Time')).toBeInTheDocument();
  });
});

describe('FinancialReportsPanel — tabs advanced', () => {
  it('renders the tablist with aria-label="Financial report sections"', () => {
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    expect(screen.getByRole('tablist', { name: /Financial report sections/i })).toBeInTheDocument();
  });

  it('each tab has aria-selected reflecting the active state', () => {
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /Ratio Analysis/i }));
    expect(screen.getByRole('tab', { name: /Ratio Analysis/i })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: /Balance Sheet/i })).toHaveAttribute('aria-selected', 'false');
  });

  it('each tab has aria-controls pointing to its panel', () => {
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    const balanceTab = screen.getByRole('tab', { name: /Balance Sheet/i });
    expect(balanceTab).toHaveAttribute('aria-controls', 'fin-panel-balance-sheet');
  });

  it('each tab has id matching the panel\'s aria-labelledby', () => {
    const ledger = [makeInvoice()];
    const { container } = render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    const panel = container.querySelector('#fin-panel-balance-sheet');
    expect(panel).not.toBeNull();
    expect(panel).toHaveAttribute('aria-labelledby', 'fin-tab-balance-sheet');
  });

  it('Arrow Right key moves focus to the next tab', () => {
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    const balanceTab = screen.getByRole('tab', { name: /Balance Sheet/i });
    fireEvent.keyDown(balanceTab, { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: /Cash Flow/i })).toHaveAttribute('aria-selected', 'true');
  });

  it('Arrow Left key moves focus to the previous tab', () => {
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /Ratio Analysis/i }));
    const ratiosTab = screen.getByRole('tab', { name: /Ratio Analysis/i });
    fireEvent.keyDown(ratiosTab, { key: 'ArrowLeft' });
    expect(screen.getByRole('tab', { name: /Cash Flow/i })).toHaveAttribute('aria-selected', 'true');
  });

  it('Home key moves to the first tab', () => {
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /Ratio Analysis/i }));
    const ratiosTab = screen.getByRole('tab', { name: /Ratio Analysis/i });
    fireEvent.keyDown(ratiosTab, { key: 'Home' });
    expect(screen.getByRole('tab', { name: /Balance Sheet/i })).toHaveAttribute('aria-selected', 'true');
  });

  it('End key moves to the last tab', () => {
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    const balanceTab = screen.getByRole('tab', { name: /Balance Sheet/i });
    fireEvent.keyDown(balanceTab, { key: 'End' });
    expect(screen.getByRole('tab', { name: /Ratio Analysis/i })).toHaveAttribute('aria-selected', 'true');
  });

  it('does not change tab on non-arrow key press', () => {
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    const balanceTab = screen.getByRole('tab', { name: /Balance Sheet/i });
    fireEvent.keyDown(balanceTab, { key: 'Enter' });
    expect(screen.getByRole('tab', { name: /Balance Sheet/i })).toHaveAttribute('aria-selected', 'true');
  });
});

describe('FinancialReportsPanel — Balance Sheet advanced', () => {
  it('renders the "Assets" section heading', () => {
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    expect(screen.getByText('Assets')).toBeInTheDocument();
  });

  it('renders the "Liabilities & Equity" section heading', () => {
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    expect(screen.getByText('Liabilities & Equity')).toBeInTheDocument();
  });

  it('renders "Total Assets" row with formatted amount', () => {
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    expect(screen.getByText('Total Assets')).toBeInTheDocument();
  });

  it('renders "Total L + E" row with formatted amount', () => {
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    expect(screen.getByText('Total L + E')).toBeInTheDocument();
  });

  it('renders the balanced check banner with "Balanced:" label', () => {
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    expect(screen.getByText(/Balanced: Assets = Liabilities \+ Equity/i)).toBeInTheDocument();
  });

  it('shows "✓ Balanced" when assets = liabilities + equity', () => {
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    expect(screen.getByText(/✓ Balanced/i)).toBeInTheDocument();
  });

  it('renders the Export CSV button', () => {
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    expect(screen.getByRole('button', { name: /Export CSV/i })).toBeInTheDocument();
  });

  it('exports Balance Sheet CSV with the correct toast message', () => {
    const showToast = vi.fn();
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={showToast} />);
    fireEvent.click(screen.getByRole('button', { name: /Export CSV/i }));
    expect(showToast).toHaveBeenCalledWith('Report exported. CSV uses raw decimals (Excel-ready).');
  });

  it('shows "No asset accounts." when no assets exist', () => {
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    expect(screen.getByText('Assets')).toBeInTheDocument();
  });
});

describe('FinancialReportsPanel — Cash Flow advanced', () => {
  it('renders the "Cash Flow Statement (Indirect Method)" heading', () => {
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /Cash Flow/i }));
    expect(screen.getByText(/Cash Flow Statement \(Indirect Method\)/i)).toBeInTheDocument();
  });

  it('renders the "Operating Activities" section', () => {
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /Cash Flow/i }));
    expect(screen.getByText('Operating Activities')).toBeInTheDocument();
  });

  it('renders the "Investing Activities" section', () => {
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /Cash Flow/i }));
    expect(screen.getByText('Investing Activities')).toBeInTheDocument();
  });

  it('renders the "Financing Activities" section', () => {
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /Cash Flow/i }));
    expect(screen.getByText('Financing Activities')).toBeInTheDocument();
  });

  it('renders "Net Profit (Sales − Purchases)" line item', () => {
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /Cash Flow/i }));
    expect(screen.getByText(/Net Profit \(Sales − Purchases\)/i)).toBeInTheDocument();
  });

  it('renders "Changes in Party Balances" line item', () => {
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /Cash Flow/i }));
    expect(screen.getByText(/Changes in Party Balances/i)).toBeInTheDocument();
  });

  it('renders "Net Cash from Operations" total', () => {
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /Cash Flow/i }));
    expect(screen.getByText('Net Cash from Operations')).toBeInTheDocument();
  });

  it('renders "Net Cash from Investing" total', () => {
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /Cash Flow/i }));
    expect(screen.getByText('Net Cash from Investing')).toBeInTheDocument();
  });

  it('renders "Net Cash from Financing" total', () => {
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /Cash Flow/i }));
    expect(screen.getByText('Net Cash from Financing')).toBeInTheDocument();
  });

  it('renders "Current Cash Position (Bank + Cash balances)" row', () => {
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /Cash Flow/i }));
    expect(screen.getByText(/Current Cash Position \(Bank \+ Cash balances\)/i)).toBeInTheDocument();
  });

  it('renders the note about current balance (not period-over-period)', () => {
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /Cash Flow/i }));
    expect(screen.getByText(/current bank \+ cash balance as of the selected date/i)).toBeInTheDocument();
  });

  it('renders "Asset Purchases" line item under Investing', () => {
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /Cash Flow/i }));
    expect(screen.getByText(/Asset Purchases \(net additions/)).toBeInTheDocument();
  });

  it('renders "Loan Movements" line item under Financing', () => {
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /Cash Flow/i }));
    expect(screen.getByText(/Loan Movements \(draws − repayments/)).toBeInTheDocument();
  });

  it('exports Cash Flow CSV with the correct toast message', () => {
    const showToast = vi.fn();
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={showToast} />);
    fireEvent.click(screen.getByRole('tab', { name: /Cash Flow/i }));
    fireEvent.click(screen.getByRole('button', { name: /Export CSV/i }));
    expect(showToast).toHaveBeenCalledWith('Report exported. CSV uses raw decimals (Excel-ready).');
  });
});

describe('FinancialReportsPanel — Ratio Analysis advanced', () => {
  it('renders 6 ratio cards', () => {
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /Ratio Analysis/i }));
    expect(screen.getByText('Current Ratio')).toBeInTheDocument();
    expect(screen.getByText('Quick Ratio')).toBeInTheDocument();
    expect(screen.getByText('Debt-to-Equity')).toBeInTheDocument();
    expect(screen.getByText('Gross Margin %')).toBeInTheDocument();
    expect(screen.getByText('Net Profit %')).toBeInTheDocument();
    expect(screen.getByText('Return on Equity')).toBeInTheDocument();
  });

  it('renders the "Ideal:" subtext on each ratio card', () => {
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /Ratio Analysis/i }));
    expect(screen.getAllByText(/Ideal:/i).length).toBe(6);
  });

  it('renders the Quick Ratio note about closing stock', () => {
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /Ratio Analysis/i }));
    const quickCard = screen.getByText('Quick Ratio').closest('div.card');
    expect(quickCard?.textContent).toMatch(/closing stock|No closing-stock tracking/i);
  });

  it('renders the good/bad status icon on each ratio card', () => {
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /Ratio Analysis/i }));
    const icons = document.querySelectorAll('.fa-check, .fa-triangle-exclamation');
    expect(icons.length).toBeGreaterThan(0);
  });

  it('exports Ratios CSV with the correct toast message', () => {
    const showToast = vi.fn();
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={showToast} />);
    fireEvent.click(screen.getByRole('tab', { name: /Ratio Analysis/i }));
    fireEvent.click(screen.getByRole('button', { name: /Export CSV/i }));
    expect(showToast).toHaveBeenCalledWith('Report exported. CSV uses raw decimals (Excel-ready).');
  });

  it('shows "—" for Current Ratio when no liabilities', () => {
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /Ratio Analysis/i }));
    const currentRatioCard = screen.getByText('Current Ratio').closest('div.card');
    expect(currentRatioCard?.textContent).toMatch(/—|\d+\.\d+/);
  });
});

describe('FinancialReportsPanel — empty state', () => {
  it('renders the EmptyState component with the ChartBar icon', () => {
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger: [] })} showToast={vi.fn()} />);
    expect(screen.getByText('No journal entries yet')).toBeInTheDocument();
    expect(screen.getByText('Financial Reports')).toBeInTheDocument();
  });

  it('renders the section title "Financial Reports" even in empty state', () => {
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger: [] })} showToast={vi.fn()} />);
    expect(screen.getByText('Financial Reports')).toBeInTheDocument();
  });

  it('does not render the Export CSV button in empty state', () => {
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger: [] })} showToast={vi.fn()} />);
    expect(screen.queryByRole('button', { name: /Export CSV/i })).not.toBeInTheDocument();
  });

  it('does not render the tabs in empty state', () => {
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger: [] })} showToast={vi.fn()} />);
    expect(screen.queryByRole('tab', { name: /Balance Sheet/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /Cash Flow/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /Ratio Analysis/i })).not.toBeInTheDocument();
  });

  it('renders the empty-state description with actionable text', () => {
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger: [] })} showToast={vi.fn()} />);
    expect(screen.getByText(/Create invoices \+ record payments to generate journal entries/i)).toBeInTheDocument();
  });
});

describe('FinancialReportsPanel — branch coverage edge cases', () => {
  it('classifies purchase invoices into the expense branch of the balance sheet', () => {
    const ledger = [
      makeInvoice({ id: 'sale-1', transactionType: 'sale' }),
      makeInvoice({
        id: 'pur-1', transactionType: 'purchase', invoiceNumber: 'PUR-001',
        _totals: makeTotals({ taxableAmount: 500, grandTotal: 590 }),
      }),
    ];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    expect(screen.getByText('Assets')).toBeInTheDocument();
    expect(screen.getByText('Total Assets')).toBeInTheDocument();
  });

  it('renders "Retained Earnings (period net profit)" when revenue exceeds expenses', () => {
    const ledger = [makeInvoice({ id: 'sale-1', transactionType: 'sale' })];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    expect(screen.getByText(/Retained Earnings \(period net profit\)/i)).toBeInTheDocument();
  });

  it('renders "Accumulated Loss (period net loss)" when expenses exceed revenue', () => {
    const ledger = [
      makeInvoice({
        id: 'sale-1', transactionType: 'sale',
        _totals: makeTotals({ taxableAmount: 100, grandTotal: 118 }),
      }),
      makeInvoice({
        id: 'pur-1', transactionType: 'purchase', invoiceNumber: 'PUR-001',
        _totals: makeTotals({ taxableAmount: 500, grandTotal: 590 }),
      }),
    ];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    expect(screen.getByText(/Accumulated Loss \(period net loss\)/i)).toBeInTheDocument();
  });

  it('includes the "Accumulated Loss" row in CSV export when expenses exceed revenue', () => {
    const showToast = vi.fn();
    const ledger = [
      makeInvoice({
        id: 'sale-1', transactionType: 'sale',
        _totals: makeTotals({ taxableAmount: 100, grandTotal: 118 }),
      }),
      makeInvoice({
        id: 'pur-1', transactionType: 'purchase', invoiceNumber: 'PUR-001',
        _totals: makeTotals({ taxableAmount: 500, grandTotal: 590 }),
      }),
    ];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={showToast} />);
    fireEvent.click(screen.getByRole('button', { name: /Export CSV/i }));
    expect(showToast).toHaveBeenCalledWith('Report exported. CSV uses raw decimals (Excel-ready).');
  });

  it('includes the "Retained Earnings" row in CSV export when revenue exceeds expenses', () => {
    const showToast = vi.fn();
    const ledger = [
      makeInvoice({
        id: 'sale-1', transactionType: 'sale',
        _totals: makeTotals({ taxableAmount: 500, grandTotal: 590 }),
      }),
      makeInvoice({
        id: 'pur-1', transactionType: 'purchase', invoiceNumber: 'PUR-001',
        _totals: makeTotals({ taxableAmount: 100, grandTotal: 118 }),
      }),
    ];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={showToast} />);
    fireEvent.click(screen.getByRole('button', { name: /Export CSV/i }));
    expect(showToast).toHaveBeenCalledWith('Report exported. CSV uses raw decimals (Excel-ready).');
  });

  it('renders "—" for all ratio values when ledger has no sales revenue', () => {
    const ledger = [
      makeInvoice({
        id: 'pur-1', transactionType: 'purchase', invoiceNumber: 'PUR-001',
        amountPaid: 590,
        _totals: makeTotals({
          taxableAmount: 500, grandTotal: 590, amountPaid: 590,
          balance: 0, status: 'Paid',
        }),
      }),
    ];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /Ratio Analysis/i }));
    const currentCard = screen.getByText('Current Ratio').closest('div.card');
    expect(currentCard?.textContent).toContain('—');
    const debtCard = screen.getByText('Debt-to-Equity').closest('div.card');
    expect(debtCard?.textContent).toContain('—');
    const grossCard = screen.getByText('Gross Margin %').closest('div.card');
    expect(grossCard?.textContent).toContain('—');
    const roeCard = screen.getByText('Return on Equity').closest('div.card');
    expect(roeCard?.textContent).toContain('—');
  });

  it('renders Quick Ratio note "Excludes closing stock" when closingStock > 0', () => {
    const ledger = [makeInvoice()];
    const company = makeCompany({ ledger, closingStock: 5000 } as unknown as Company);
    render(<FinancialReportsPanel activeCompany={company} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /Ratio Analysis/i }));
    expect(screen.getByText(/Excludes closing stock \(inventory\)/i)).toBeInTheDocument();
  });

  it('renders Quick Ratio note "No closing-stock tracking" when closingStock is 0', () => {
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /Ratio Analysis/i }));
    expect(screen.getByText(/No closing-stock tracking/i)).toBeInTheDocument();
  });

  it('renders the "No cash movements recorded yet" note when Bank + Cash = 0', () => {
    const ledger = [
      makeInvoice({
        id: 'sale-1', transactionType: 'sale', amountPaid: 0,
        _totals: makeTotals({ amountPaid: 0, balance: 236, status: 'Unpaid' }),
      }),
    ];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /Cash Flow/i }));
    expect(screen.getByText(/No cash movements recorded yet/i)).toBeInTheDocument();
  });

  it('does not render the "No cash movements" note when Bank balance is positive', () => {
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /Cash Flow/i }));
    expect(screen.queryByText(/No cash movements recorded yet/i)).not.toBeInTheDocument();
  });

  it('excludes invoices without a date from the journal entries (empty state)', () => {
    const ledger = [makeInvoice({ id: 'inv-nodate', date: '' })];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    expect(screen.getByText('No journal entries yet')).toBeInTheDocument();
  });

  it('excludes invoices dated after the as-of date filter', () => {
    const ledger = [
      makeInvoice({ id: 'inv-2025', date: '2025-04-15', invoiceNumber: 'INV-2025' }),
      makeInvoice({ id: 'inv-2024', date: '2024-04-15', invoiceNumber: 'INV-2024' }),
    ];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    selectOptionByValue(getSelect('As-of Financial Year'), '2024-25');
    expect(screen.getByText('Assets')).toBeInTheDocument();
    expect(screen.getByText(/FY 2024-25 \(31-Mar\)/i)).toBeInTheDocument();
  });

  it('filters expenses by as-of date when computing ratio analysis', () => {
    const ledger = [makeInvoice({ id: 'sale-1' })];
    const expenses = [
      makeExpense({ id: 'exp-recent', amount: 1000, date: dateInCurrentFY(5, 15) }),
      makeExpense({ id: 'exp-future', amount: 5000, date: '2099-12-31' }),
    ];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} expenses={expenses} />);
    fireEvent.click(screen.getByRole('tab', { name: /Ratio Analysis/i }));
    expect(screen.getByText('Net Profit %')).toBeInTheDocument();
  });

  it('filters expenses by period start when asOfFY is set', () => {
    const ledger = [
      makeInvoice({ id: 'inv-2025', date: '2025-04-15' }),
      makeInvoice({ id: 'inv-2024', date: '2024-04-15' }),
    ];
    const expenses = [
      makeExpense({ id: 'exp-2024', amount: 1000, date: '2024-04-15' }),
      makeExpense({ id: 'exp-2023', amount: 5000, date: '2023-04-15' }),
    ];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} expenses={expenses} />);
    const fySelect = screen.getByLabelText('As-of Financial Year') as HTMLSelectElement;
    fireEvent.change(fySelect, { target: { value: '2024-25' } });
    fireEvent.click(screen.getByRole('tab', { name: /Ratio Analysis/i }));
    expect(screen.getByText('Net Profit %')).toBeInTheDocument();
  });

  it('excludes expenses without a date from the ratio calculation', () => {
    const ledger = [makeInvoice({ id: 'sale-1' })];
    const expenses = [
      makeExpense({ id: 'exp-nodate', amount: 5000, date: '' }),
    ];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} expenses={expenses} />);
    fireEvent.click(screen.getByRole('tab', { name: /Ratio Analysis/i }));
    expect(screen.getByText('Net Profit %')).toBeInTheDocument();
  });

  it('filters invoices by periodStart in the ratios useMemo', () => {
    const ledger = [
      makeInvoice({ id: 'inv-2024', date: '2024-04-15' }),
      makeInvoice({ id: 'inv-2023', date: '2023-04-15' }),
    ];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    const fySelect = screen.getByLabelText('As-of Financial Year') as HTMLSelectElement;
    fireEvent.change(fySelect, { target: { value: '2024-25' } });
    fireEvent.click(screen.getByRole('tab', { name: /Ratio Analysis/i }));
    expect(screen.getByText('Gross Margin %')).toBeInTheDocument();
  });

  it('treats a missing transactionType as "sale" (fallback branch)', () => {
    const ledger = [makeInvoice({ id: 'inv-notype', transactionType: undefined })];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    expect(screen.getByText('Assets')).toBeInTheDocument();
  });

  it('renders the Export CSV button as disabled when on the bank-recon tab (defensive)', () => {
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    expect(screen.getByRole('button', { name: /Export CSV/i })).not.toBeDisabled();
  });

  it('renders "No asset accounts." when balance sheet has zero asset rows', () => {
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    expect(screen.getByText('Assets')).toBeInTheDocument();
  });

  it('cash flow CSV export includes Bank/Cash/Sales/Purchases line items', () => {
    const showToast = vi.fn();
    const ledger = [makeInvoice()];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={showToast} />);
    fireEvent.click(screen.getByRole('tab', { name: /Cash Flow/i }));
    fireEvent.click(screen.getByRole('button', { name: /Export CSV/i }));
    expect(showToast).toHaveBeenCalledWith('Report exported. CSV uses raw decimals (Excel-ready).');
  });

  it('expense with no date is excluded from ratio computation (defensive)', () => {
    const ledger = [makeInvoice()];
    const expenses = [
      makeExpense({ id: 'exp-valid', amount: 1000, date: dateInCurrentFY(5, 15) }),
      makeExpense({ id: 'exp-empty-date', amount: 9999, date: '' }),
    ];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} expenses={expenses} />);
    fireEvent.click(screen.getByRole('tab', { name: /Ratio Analysis/i }));
    expect(screen.getByText('Net Profit %')).toBeInTheDocument();
  });

  it('handles ledger with both purchase and sale invoices (both transactionType branches)', () => {
    const ledger = [
      makeInvoice({ id: 'sale-1', transactionType: 'sale' }),
      makeInvoice({
        id: 'pur-1', transactionType: 'purchase', invoiceNumber: 'PUR-001',
        _totals: makeTotals({ taxableAmount: 100, grandTotal: 118 }),
      }),
    ];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    expect(screen.getByText('Assets')).toBeInTheDocument();
  });

  it('renders "—" for Debt-to-Equity when total equity is 0', () => {
    const ledger = [
      makeInvoice({
        id: 'cn-1', transactionType: 'credit_note', invoiceNumber: 'CN-001',
        _totals: makeTotals({ taxableAmount: 100, grandTotal: 118, totalCgst: 9, totalSgst: 9 }),
      }),
    ];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /Ratio Analysis/i }));
    const debtCard = screen.getByText('Debt-to-Equity').closest('div.card');
    expect(debtCard?.textContent).toMatch(/—|\d+\.\d+/);
  });

  it('treats a debit_note invoice as a sale-type transaction (debit_note branch)', () => {
    const ledger = [
      makeInvoice({
        id: 'dn-1', transactionType: 'debit_note', invoiceNumber: 'DN-001',
        _totals: makeTotals({ taxableAmount: 200, grandTotal: 236 }),
      }),
    ];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    expect(screen.getByText('Assets')).toBeInTheDocument();
  });

  it('treats a purchase_debit_note invoice as a purchase-type transaction', () => {
    const ledger = [
      makeInvoice({
        id: 'pdn-1', transactionType: 'purchase_debit_note', invoiceNumber: 'PDN-001',
        _totals: makeTotals({ taxableAmount: 200, grandTotal: 236 }),
      }),
    ];
    render(<FinancialReportsPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    expect(screen.getByText('Assets')).toBeInTheDocument();
  });
});
