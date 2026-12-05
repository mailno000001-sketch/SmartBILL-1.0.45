import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import PnLPanel from '@/components/smartbill/panels/PnLPanel';
import {
  getSelect,
  getSelectOptions,
} from '@/__tests__/helpers/themed-select';
import type {
  Company,
  Expense,
  Invoice,
  InvoiceItem,
  InvoiceTotals,
} from '@/types';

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
    id: 'c1', name: 'Acme Corp', gstNo: '27AAACA1234A1Z5', panNo: '', udyogAadhaar: '',
    address: '123 Business Rd', bankDetails: '', defaultNotes: '', terms: '',
    logo: null, ledger: [], parties: [], products: [], templates: [],
    openingStock: 0,
    ...overrides,
  } as unknown as Company;
}

function makeExpense(overrides: Partial<Expense> = {}): Expense {
  return {
    id: 'e1', date: '2025-04-15', category: 'Rent', description: 'Office rent',
    amount: 5000, paymentMode: 'Bank', vendor: 'Landlord', createdAt: Date.now(),
    ...overrides,
  } as unknown as Expense;
}

function makeProps(overrides: Record<string, unknown> = {}) {
  return {
    activeCompany: makeCompany(),
    gstFilter: { year: '', quarter: '', month: '' },
    setGstFilter: vi.fn(),
    expenses: [] as Expense[],
    showToast: vi.fn(),
    navigateTo: vi.fn(),
    pageLoading: false,
    ...overrides,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('PnLPanel — rendering', () => {
  it('renders the panel heading + Export CSV button', () => {
    render(<PnLPanel {...makeProps()} />);
    expect(screen.getByText(/Profit & Loss Statement/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Export CSV/i })).toBeInTheDocument();
  });

  it('renders the descriptive subtext (Net Profit = Gross Profit − Expenses)', () => {
    render(<PnLPanel {...makeProps()} />);
    expect(screen.getByText(/Net Profit = Gross Profit − Expenses/i)).toBeInTheDocument();
  });

  it('renders the 4 P&L statement section headers (Revenue, COGS, Operating Expenses, Net Profit)', () => {
    render(<PnLPanel {...makeProps()} />);
    expect(screen.getByText('Revenue')).toBeInTheDocument();
    expect(screen.getByText('Cost of Goods Sold')).toBeInTheDocument();
    expect(screen.getByText('Operating Expenses')).toBeInTheDocument();
    expect(screen.getByText('Net Profit')).toBeInTheDocument();
  });

  it('renders the Gross Profit highlighted card', () => {
    render(<PnLPanel {...makeProps()} />);
    expect(screen.getByText('Gross Profit')).toBeInTheDocument();
    expect(screen.getByText(/Net Revenue − COGS/i)).toBeInTheDocument();
  });

  it('renders the Revenue rows (Total Sales, Sales Returns, Net Revenue)', () => {
    render(<PnLPanel {...makeProps()} />);
    expect(screen.getByText('Total Sales (Gross)')).toBeInTheDocument();
    expect(screen.getByText('Less: Sales Returns (Credit Notes)')).toBeInTheDocument();
    expect(screen.getByText('Net Revenue')).toBeInTheDocument();
  });

  it('renders the COGS rows (Opening Stock, Purchases, Returns, Net Purchases, Closing Stock, COGS)', () => {
    render(<PnLPanel {...makeProps()} />);
    expect(screen.getByText('Opening Stock')).toBeInTheDocument();
    expect(screen.getByText('Add: Total Purchases (Gross)')).toBeInTheDocument();
    expect(screen.getByText('Less: Purchase Returns (Debit Notes)')).toBeInTheDocument();
    expect(screen.getByText('Net Purchases')).toBeInTheDocument();
    expect(screen.getByText('Less: Closing Stock')).toBeInTheDocument();
    expect(screen.getByText(/COGS \(Opening \+ Net Purchases − Closing\)/i)).toBeInTheDocument();
  });

  it('renders the "No expenses recorded" empty state when expenses is empty', () => {
    render(<PnLPanel {...makeProps()} />);
    expect(screen.getByText(/No expenses recorded in this period/i)).toBeInTheDocument();
  });
});

describe('PnLPanel — period filter', () => {
  it('renders the Year + Month dropdowns with All Years / All Months defaults', () => {
    render(<PnLPanel {...makeProps()} />);
    const yearSelect = screen.getByLabelText(/Year/i) as HTMLSelectElement;
    const monthSelect = screen.getByLabelText(/Month/i) as HTMLSelectElement;
    expect(yearSelect.value).toBe('');
    expect(monthSelect.value).toBe('');
  });

  it('shows "All Time" as the period label when no year/month is selected', () => {
    render(<PnLPanel {...makeProps()} />);
    expect(screen.getByText(/Period:/i).parentElement?.textContent).toContain('All Time');
  });

  it('shows "FY YYYY" as the period label when only year is selected', () => {
    render(<PnLPanel {...makeProps({ gstFilter: { year: '2024', quarter: '', month: '' } })} />);
    expect(screen.getByText(/Period:/i).parentElement?.textContent).toContain('FY 2024');
  });

  it('shows the month name + year when month is selected', () => {
    render(<PnLPanel {...makeProps({ gstFilter: { year: '2024', quarter: '', month: '2024-04' } })} />);
    expect(screen.getByText(/Period:/i).parentElement?.textContent).toContain('April 2024');
  });

  it('disables the Month dropdown when no year is selected', () => {
    render(<PnLPanel {...makeProps()} />);
    expect(screen.getByLabelText(/Month/i)).toBeDisabled();
  });

  it('enables the Month dropdown when a year is selected', () => {
    const { container } = render(<PnLPanel {...makeProps({ gstFilter: { year: '2024', quarter: '', month: '' } })} />);
    const monthSelect = container.querySelector('#pnl-month') as HTMLSelectElement;
    expect(monthSelect).not.toBeDisabled();
  });

  it('includes ledger + expense + current years in the Year dropdown', () => {
    const ledger = [makeInvoice({ date: '2022-06-01' })];
    const expenses = [makeExpense({ date: '2023-06-01' })];
    render(<PnLPanel {...makeProps({ activeCompany: makeCompany({ ledger }), expenses })} />);
    const years = getSelectOptions(getSelect('Year')).map(o => o.value);
    expect(years).toContain('2022');
    expect(years).toContain('2023');
    expect(years).toContain(String(new Date().getFullYear()));
  });

  it('renders 12 month options in the Month dropdown (when year is selected)', () => {
    render(<PnLPanel {...makeProps({ gstFilter: { year: '2024', quarter: '', month: '' } })} />);
    expect(getSelectOptions(getSelect('Month')).length).toBe(13);
  });
});

describe('PnLPanel — monthly trend chart', () => {
  it('does NOT render the monthly trend chart when no year is selected', () => {
    render(<PnLPanel {...makeProps()} />);
    expect(screen.queryByText(/Monthly Net Profit Trend/i)).not.toBeInTheDocument();
  });

  it('renders the monthly trend chart when a year is selected', () => {
    render(<PnLPanel {...makeProps({ gstFilter: { year: '2024', quarter: '', month: '' } })} />);
    expect(screen.getByText(/Monthly Net Profit Trend — FY 2024/i)).toBeInTheDocument();
  });

  it('renders the "Green = profit, Red = loss" caption below the chart', () => {
    render(<PnLPanel {...makeProps({ gstFilter: { year: '2024', quarter: '', month: '' } })} />);
    expect(screen.getByText(/Green = profit, Red = loss/i)).toBeInTheDocument();
  });

  it('renders 12 month bars with accessible labels', () => {
    render(<PnLPanel {...makeProps({ gstFilter: { year: '2024', quarter: '', month: '' } })} />);
    const bars = screen.getAllByRole('img');
    expect(bars.length).toBe(12);
  });
});

describe('PnLPanel — revenue classification', () => {
  it('classifies a sale as Total Sales', () => {
    const ledger = [makeInvoice({
      id: 's1', transactionType: 'sale', date: '2024-05-15',
      _totals: makeTotals({ taxableAmount: 1000, grandTotal: 1180 }),
    })];
    const { container } = render(<PnLPanel {...makeProps({
      activeCompany: makeCompany({ ledger }),
      gstFilter: { year: '2024', quarter: '', month: '' },
    })} />);
    expect(container.textContent).toContain('1,180.00');
  });

  it('classifies a credit_note as Sales Returns (subtracted from revenue)', () => {
    const ledger = [
      makeInvoice({
        id: 's1', transactionType: 'sale', date: '2024-05-15',
        _totals: makeTotals({ taxableAmount: 1000, grandTotal: 1180 }),
      }),
      makeInvoice({
        id: 'cn1', transactionType: 'credit_note', date: '2024-05-20',
        _totals: makeTotals({ taxableAmount: 200, grandTotal: 236 }),
      }),
    ];
    const { container } = render(<PnLPanel {...makeProps({
      activeCompany: makeCompany({ ledger }),
      gstFilter: { year: '2024', quarter: '', month: '' },
    })} />);
    expect(container.textContent).toContain('944.00');
  });

  it('classifies a purchase as Total Purchases (COGS component)', () => {
    const ledger = [makeInvoice({
      id: 'p1', transactionType: 'purchase', date: '2024-05-15',
      _totals: makeTotals({ taxableAmount: 500, grandTotal: 590 }),
    })];
    const { container } = render(<PnLPanel {...makeProps({
      activeCompany: makeCompany({ ledger }),
      gstFilter: { year: '2024', quarter: '', month: '' },
    })} />);
    expect(container.textContent).toContain('590.00');
  });

  it('classifies a purchase_debit_note as Purchase Returns (subtracted from purchases)', () => {
    const ledger = [
      makeInvoice({
        id: 'p1', transactionType: 'purchase', date: '2024-05-15',
        _totals: makeTotals({ taxableAmount: 500, grandTotal: 590 }),
      }),
      makeInvoice({
        id: 'pdn1', transactionType: 'purchase_debit_note', date: '2024-05-20',
        _totals: makeTotals({ taxableAmount: 100, grandTotal: 118 }),
      }),
    ];
    const { container } = render(<PnLPanel {...makeProps({
      activeCompany: makeCompany({ ledger }),
      gstFilter: { year: '2024', quarter: '', month: '' },
    })} />);
    expect(container.textContent).toContain('472.00');
  });

  it('classifies a debit_note as Total Sales (supplementary charge per Section 34)', () => {
    const ledger = [
      makeInvoice({
        id: 's1', transactionType: 'sale', date: '2024-05-15',
        _totals: makeTotals({ taxableAmount: 1000, grandTotal: 1180 }),
      }),
      makeInvoice({
        id: 'dn1', transactionType: 'debit_note', date: '2024-05-20',
        _totals: makeTotals({ taxableAmount: 100, grandTotal: 118 }),
      }),
    ];
    const { container } = render(<PnLPanel {...makeProps({
      activeCompany: makeCompany({ ledger }),
      gstFilter: { year: '2024', quarter: '', month: '' },
    })} />);
    expect(container.textContent).toContain('1,298.00');
  });
});

describe('PnLPanel — COGS calculation', () => {
  it('COGS = Opening Stock + Net Purchases − Closing Stock', () => {
    const ledger = [makeInvoice({
      id: 'p1', transactionType: 'purchase', date: '2024-05-15',
      _totals: makeTotals({ taxableAmount: 1000, grandTotal: 1000 }),
    })];
    const { container } = render(<PnLPanel {...makeProps({
      activeCompany: makeCompany({ ledger, openingStock: 500, closingStock: 300 }),
      gstFilter: { year: '2024', quarter: '', month: '' },
    })} />);
    expect(container.textContent).toContain('1,200.00');
  });

  it('Gross Profit = Net Revenue − COGS', () => {
    const ledger = [
      makeInvoice({ id: 's1', transactionType: 'sale', date: '2024-05-15', _totals: makeTotals({ taxableAmount: 2000, grandTotal: 2000 }) }),
      makeInvoice({ id: 'p1', transactionType: 'purchase', date: '2024-05-15', _totals: makeTotals({ taxableAmount: 1000, grandTotal: 1000 }) }),
    ];
    const { container } = render(<PnLPanel {...makeProps({
      activeCompany: makeCompany({ ledger, openingStock: 0, closingStock: 0 }),
      gstFilter: { year: '2024', quarter: '', month: '' },
    })} />);
    expect(container.textContent).toContain('1,000.00');
  });
});

describe('PnLPanel — operating expenses', () => {
  it('aggregates expenses by category', () => {
    const expenses = [
      makeExpense({ id: 'e1', date: '2024-05-10', category: 'Rent', amount: 5000 }),
      makeExpense({ id: 'e2', date: '2024-05-15', category: 'Rent', amount: 3000 }),
      makeExpense({ id: 'e3', date: '2024-05-20', category: 'Salaries', amount: 20000 }),
    ];
    const { container } = render(<PnLPanel {...makeProps({
      expenses,
      gstFilter: { year: '2024', quarter: '', month: '' },
    })} />);
    expect(container.textContent).toContain('8,000.00');
    expect(container.textContent).toContain('20,000.00');
    expect(container.textContent).toContain('28,000.00');
  });

  it('excludes expenses outside the selected period', () => {
    const expenses = [
      makeExpense({ id: 'e1', date: '2024-05-10', category: 'Rent', amount: 5000 }),
      makeExpense({ id: 'e2', date: '2023-05-10', category: 'Rent', amount: 9999 }),
    ];
    const { container } = render(<PnLPanel {...makeProps({
      expenses,
      gstFilter: { year: '2024', quarter: '', month: '' },
    })} />);
    expect(container.textContent).toContain('5,000.00');
    expect(container.textContent).not.toContain('9,999.00');
  });
});

describe('PnLPanel — Export CSV', () => {
  it('triggers a CSV download + success toast when clicked', async () => {
    const showToast = vi.fn();
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fake');
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const origClick = HTMLElement.prototype.click;
    const clickSpy = vi.fn();
    HTMLElement.prototype.click = clickSpy;
    try {
      render(<PnLPanel {...makeProps({ showToast })} />);
      fireEvent.click(screen.getByRole('button', { name: /Export CSV/i }));
      await waitFor(() => {
        expect(showToast).toHaveBeenCalledWith('P&L statement exported to CSV.');
      });
      expect(urlSpy).toHaveBeenCalledTimes(1);
      expect(clickSpy).toHaveBeenCalledTimes(1);
      expect(revokeSpy).toHaveBeenCalledWith('blob:fake');
    } finally {
      HTMLElement.prototype.click = origClick;
    }
  });
});

describe('PnLPanel — number formatting', () => {
  it('renders amounts in Indian currency format (lakh/crore comma grouping)', () => {
    const ledger = [makeInvoice({
      id: 's1', transactionType: 'sale', date: '2024-05-15',
      _totals: makeTotals({ taxableAmount: 123456, grandTotal: 123456 }),
    })];
    const { container } = render(<PnLPanel {...makeProps({
      activeCompany: makeCompany({ ledger }),
      gstFilter: { year: '2024', quarter: '', month: '' },
    })} />);
    expect(container.textContent).toContain('1,23,456.00');
  });

  it('parenthesizes negative amounts (accountant convention)', () => {
    const ledger = [
      makeInvoice({ id: 's1', transactionType: 'sale', date: '2024-05-15', _totals: makeTotals({ taxableAmount: 100, grandTotal: 100 }) }),
      makeInvoice({ id: 'p1', transactionType: 'purchase', date: '2024-05-15', _totals: makeTotals({ taxableAmount: 500, grandTotal: 500 }) }),
    ];
    const expenses = [makeExpense({ id: 'e1', date: '2024-05-10', category: 'Rent', amount: 1000 })];
    const { container } = render(<PnLPanel {...makeProps({
      activeCompany: makeCompany({ ledger }),
      expenses,
      gstFilter: { year: '2024', quarter: '', month: '' },
    })} />);
    expect(container.textContent).toContain('(₹1,000.00)');
  });
});

describe('PnLPanel — accessibility', () => {
  it('labels the Year + Month selects with htmlFor/id pairs', () => {
    render(<PnLPanel {...makeProps()} />);
    expect(screen.getByLabelText(/Year/i)).toHaveAttribute('id', 'pnl-year');
    expect(screen.getByLabelText(/Month/i)).toHaveAttribute('id', 'pnl-month');
  });

  it('month bars have role="img" with descriptive aria-labels', () => {
    render(<PnLPanel {...makeProps({ gstFilter: { year: '2024', quarter: '', month: '' } })} />);
    const bars = screen.getAllByRole('img');
    bars.forEach(bar => {
      expect(bar).toHaveAttribute('aria-label');
      expect(bar.getAttribute('aria-label')).toMatch(/Month:/i);
      expect(bar.getAttribute('aria-label')).toMatch(/Amount:/i);
    });
  });
});
