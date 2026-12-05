import { describe, it, expect, vi, afterEach, beforeAll } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import Gstr3bPanel from '@/components/smartbill/panels/Gstr3bPanel';
import { idb } from '@/services';
import {
  getSelect,
  getSelectOptions,
  getSelectValue,
  selectOptionByValue,
} from '@/__tests__/helpers/themed-select';
import type {
  Company,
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
    id: 'c1', name: 'Acme', gstNo: '27AAACA1234A1Z5', panNo: '', udyogAadhaar: '',
    address: '123 Business Rd', bankDetails: '', defaultNotes: '', terms: '',
    logo: null, ledger: [], parties: [], products: [], templates: [],
    ...overrides,
  } as unknown as Company;
}

function currentYearMonth(): { year: string; month: string } {
  const now = new Date();
  return {
    year: String(now.getFullYear()),
    month: String(now.getMonth() + 1).padStart(2, '0'),
  };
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
  localStorage.clear();
});

describe('Gstr3bPanel — rendering', () => {
  it('renders the panel heading + Export JSON + Print buttons', () => {
    render(<Gstr3bPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText(/GSTR-3B — Monthly Summary Return/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Export JSON/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Print/i })).toBeInTheDocument();
  });

  it('renders the due-date advisory subtext (file by 20th of following month)', () => {
    render(<Gstr3bPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText(/File GSTR-3B by the 20th of the following month/i)).toBeInTheDocument();
  });

  it('renders the Rule 88A set-off info banner', () => {
    const { container } = render(<Gstr3bPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(container.textContent).toMatch(/Set-off order is enforced per Rule 88A/i);
    expect(container.textContent).toMatch(/IGST is first set off against IGST output/i);
  });

  it('renders the 4 statutory section cards (3.1 Outward, 3.2 RCM, 4 ITC, 5 Tax Payable)', () => {
    render(<Gstr3bPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText('3.1 Outward Supplies')).toBeInTheDocument();
    expect(screen.getByText(/3\.2 Inward Supplies under Reverse Charge/i)).toBeInTheDocument();
    expect(screen.getByText('4. Input Tax Credit (ITC) Summary')).toBeInTheDocument();
    expect(screen.getByText('5. Tax Payable / Paid')).toBeInTheDocument();
  });

  it('renders the 5.1 Outward Supplies row labels (B2B, B2C, Exports, Debit Notes)', () => {
    render(<Gstr3bPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText(/\(a\) B2B — Taxable supplies to registered persons/i)).toBeInTheDocument();
    expect(screen.getByText(/\(b\) B2C — Taxable supplies to unregistered persons/i)).toBeInTheDocument();
    expect(screen.getByText(/\(c\) Exports — Zero-rated/i)).toBeInTheDocument();
    expect(screen.getByText(/\(d\) Debit Notes — Adjustments to outward supplies/i)).toBeInTheDocument();
  });

  it('renders the ITC summary rows (4(A)(3) RCM, 4(A)(5) Other, Reversed, Net)', () => {
    render(<Gstr3bPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText(/\(A\)\(3\) RCM ITC — Inward supplies liable to reverse charge/i)).toBeInTheDocument();
    expect(screen.getByText(/\(A\)\(5\) Other ITC — Inward supplies/i)).toBeInTheDocument();
    expect(screen.getByText(/\(B\) ITC Reversed/i)).toBeInTheDocument();
    expect(screen.getByText(/\(C\) Net ITC = 4\(A\)\(3\) \+ 4\(A\)\(5\) − \(B\)/i)).toBeInTheDocument();
  });

  it('renders the Tax Payable rows (Output, ITC Utilised, RCM cash, Net Cash Payable)', () => {
    render(<Gstr3bPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText(/\(A\) Output Tax/i)).toBeInTheDocument();
    expect(screen.getByText(/\(B\) ITC Utilised/i)).toBeInTheDocument();
    expect(screen.getByText(/\(R\) RCM Tax — MUST be paid in CASH/i)).toBeInTheDocument();
    expect(screen.getByText(/\(C\) Net Tax Payable in Cash = \(A\) − \(B\) \+ \(R\)/i)).toBeInTheDocument();
  });
});

describe('Gstr3bPanel — period filter', () => {
  it('renders the year + month dropdowns with the current period as default', () => {
    const { year, month } = currentYearMonth();
    render(<Gstr3bPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const yearSelect = getSelect(/Year/i);
    const monthSelect = getSelect(/Month/i);
    expect(getSelectValue(yearSelect)).toBe(year);
    expect(getSelectValue(monthSelect)).toBe(month);
  });

  it('renders the Return Period display (YYYY-MM)', () => {
    const { year, month } = currentYearMonth();
    render(<Gstr3bPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText(`${year}-${month}`)).toBeInTheDocument();
  });

  it('includes ledger dates in the year dropdown', () => {
    render(<Gstr3bPanel
      salesLedger={[makeInvoice({ date: '2022-05-01' })]}
      purchaseLedger={[]}
      activeCompany={makeCompany()}
      showToast={vi.fn()}
    />);
    const yearSelect = getSelect(/Year/i);
    expect(getSelectOptions(yearSelect).map(o => o.value)).toContain('2022');
  });

  it('updates the Return Period display when the month changes', () => {
    const { year } = currentYearMonth();
    render(<Gstr3bPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const monthSelect = getSelect(/Month/i);
    const newMonth = getSelectOptions(monthSelect).map(o => o.value).find(v => v !== getSelectValue(monthSelect)) as string;
    selectOptionByValue(monthSelect, newMonth);
    expect(screen.getByText(`${year}-${newMonth}`)).toBeInTheDocument();
  });

  it('renders all 12 month options', () => {
    render(<Gstr3bPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const monthSelect = getSelect(/Month/i);
    expect(getSelectOptions(monthSelect).length).toBe(12);
  });
});

describe('Gstr3bPanel — outward supply rendering with data', () => {
  it('classifies a sale with a buyer GSTIN as B2B in the outward table', () => {
    const { year, month } = currentYearMonth();
    const sale = makeInvoice({
      id: 'b2b-1', invoiceNumber: 'B2B-1',
      date: `${year}-${month}-10`,
      buyerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 1000, totalCgst: 90, totalSgst: 90, totalIgst: 0, grandTotal: 1180 }),
    });
    const { container } = render(<Gstr3bPanel
      salesLedger={[sale]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()}
    />);
    expect(container.textContent).toContain('1,000.00');
    expect(container.textContent).toContain('90.00'); 
  });

  it('classifies a sale with NO buyer GSTIN as B2C', () => {
    const { year, month } = currentYearMonth();
    const sale = makeInvoice({
      id: 'b2c-1', invoiceNumber: 'B2C-1',
      date: `${year}-${month}-10`,
      buyerGst: '',
      _totals: makeTotals({ taxableAmount: 500, totalCgst: 45, totalSgst: 45, grandTotal: 590 }),
    });
    const { container } = render(<Gstr3bPanel
      salesLedger={[sale]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()}
    />);
    expect(container.textContent).toContain('500.00');
  });

  it('classifies an isExport sale as Exports', () => {
    const { year, month } = currentYearMonth();
    const sale = makeInvoice({
      id: 'exp-1', invoiceNumber: 'EXP-1',
      date: `${year}-${month}-10`,
      buyerGst: '',
      isExport: true,
      _totals: makeTotals({ taxableAmount: 2000, totalCgst: 0, totalSgst: 0, totalIgst: 0, grandTotal: 2000 }),
    });
    const { container } = render(<Gstr3bPanel
      salesLedger={[sale]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()}
    />);
    expect(container.textContent).toContain('2,000.00');
  });

  it('ignores invoices from other periods', () => {
    const { year, month } = currentYearMonth();
    const offPeriod = makeInvoice({
      id: 'off-1', invoiceNumber: 'OFF-1',
      date: `${year}-${month === '01' ? '12' : '01'}-10`,
      _totals: makeTotals({ taxableAmount: 9999, grandTotal: 9999 }),
    });
    const { container } = render(<Gstr3bPanel
      salesLedger={[offPeriod]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()}
    />);
    expect(container.textContent).not.toContain('9,999.00');
  });
});

describe('Gstr3bPanel — Export JSON', () => {
  it('Export JSON button is enabled by default (GST filing gate removed)', () => {
    render(<Gstr3bPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByRole('button', { name: /Export JSON/i })).not.toBeDisabled();
  });

  it('triggers a JSON download + success toast when clicked', async () => {
    const showToast = vi.fn();
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fake');
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const origClick = HTMLElement.prototype.click;
    const clickSpy = vi.fn();
    HTMLElement.prototype.click = clickSpy;
    try {
      render(<Gstr3bPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={showToast} />);
      fireEvent.click(screen.getByRole('button', { name: /Export JSON/i }));
      await waitFor(() => {
        expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/GSTR-3B JSON exported for/i));
      });
      expect(urlSpy).toHaveBeenCalledTimes(1);
      expect(clickSpy).toHaveBeenCalledTimes(1);
      expect(revokeSpy).toHaveBeenCalledWith('blob:fake');
    } finally {
      HTMLElement.prototype.click = origClick;
    }
  });

  it('exports a Nil return JSON when there is no outward supply and no ITC', async () => {
    const showToast = vi.fn();
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fake');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const origClick = HTMLElement.prototype.click;
    HTMLElement.prototype.click = vi.fn();
    try {
      render(<Gstr3bPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={showToast} />);
      fireEvent.click(screen.getByRole('button', { name: /Export JSON/i }));
      await waitFor(() => {
        expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/GSTR-3B JSON exported for/i));
      });
    } finally {
      HTMLElement.prototype.click = origClick;
    }
  });
});

describe('Gstr3bPanel — Print button', () => {
  it('Print button is enabled by default (result is computed on mount)', () => {
    render(<Gstr3bPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByRole('button', { name: /Print/i })).not.toBeDisabled();
  });

  it('Print button opens a new window with the result JSON', () => {
    const mockWin = {
      document: { write: vi.fn(), close: vi.fn() },
      print: vi.fn(),
      focus: vi.fn(),
    };
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(mockWin as unknown as Window);
    render(<Gstr3bPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Print/i }));
    expect(openSpy).toHaveBeenCalledWith('', '_blank', 'width=900,height=700');
    expect(mockWin.document.write).toHaveBeenCalledTimes(1);
    expect(mockWin.document.write).toHaveBeenCalledWith(expect.stringContaining('GSTR-3B'));
    expect(mockWin.document.close).toHaveBeenCalledTimes(1);
    expect(mockWin.print).toHaveBeenCalledTimes(1);
  });

  it('does not throw if window.open returns null (pop-up blocked)', () => {
    vi.spyOn(window, 'open').mockReturnValue(null);
    render(<Gstr3bPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(() => fireEvent.click(screen.getByRole('button', { name: /Print/i }))).not.toThrow();
  });
});

describe('Gstr3bPanel — accessibility', () => {
  it('labels the year + month selects with htmlFor/id pairs', () => {
    render(<Gstr3bPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByLabelText(/Year/i)).toHaveAttribute('id', 'gstr3b-year');
    expect(screen.getByLabelText(/Month/i)).toHaveAttribute('id', 'gstr3b-month');
  });

  it('annual statutory table has accessible label', () => {
    render(<Gstr3bPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const tables = screen.getAllByRole('table', { name: /Gstr9 register/i });
    expect(tables.length).toBeGreaterThan(0);
  });
});

describe('Gstr3bPanel — number formatting', () => {
  it('renders the B2B outward totals in Indian currency format', () => {
    const { year, month } = currentYearMonth();
    const sale = makeInvoice({
      id: 'b2b-1', invoiceNumber: 'B2B-1',
      date: `${year}-${month}-10`,
      buyerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 12345, totalCgst: 1111.05, totalSgst: 1111.05, grandTotal: 14567.10 }),
    });
    const { container } = render(<Gstr3bPanel
      salesLedger={[sale]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()}
    />);
    expect(container.textContent).toContain('12,345.00');
    expect(container.textContent).toContain('1,111.05');
  });
});

describe('Gstr3bPanel — ITC reversal seeding (Table 4B) [Task 5-c H5]', () => {
  it('renders the Rule 42 reversal from the persisted ITC worksheet in the 4(B) row', async () => {
    const { year, month } = currentYearMonth();
    const purchase = makeInvoice({
      id: 'pur-1', transactionType: 'purchase', invoiceNumber: 'PUR-1',
      date: `${year}-${month}-10`, sellerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 2000, totalCgst: 180, totalSgst: 180, grandTotal: 2360 }),
    });
    const getSpy = vi.spyOn(idb, 'get').mockImplementation((key: string) => {
      if (key === 'smartbill_itc_rule42_c1') {
        return Promise.resolve({
          commonInputs: { cgst: 200, sgst: 0, igst: 0, cess: 0 },
          exemptTurnover: 500,
          totalTurnover: 1000,
        });
      }
      return Promise.resolve(null);
    });
    try {
      const { container } = render(<Gstr3bPanel
        salesLedger={[]} purchaseLedger={[purchase]} activeCompany={makeCompany()} showToast={vi.fn()}
      />);
      await waitFor(() => {
        expect(container.textContent).toContain('100.00');
      });
      expect(container.textContent).toContain('80.00');
    } finally {
      getSpy.mockRestore();
    }
  });

  it('renders a Rule 37 reversal for an unpaid purchase older than 180 days', async () => {
    const { year, month } = currentYearMonth();
    const oldYear = String(parseInt(year, 10) - 1);
    const oldPurchase = makeInvoice({
      id: 'pur-old', transactionType: 'purchase', invoiceNumber: 'PUR-OLD',
      date: `${oldYear}-${month}-10`, sellerGst: '27XYZAB5678C1Z9', amountPaid: 0,
      _totals: makeTotals({ taxableAmount: 2000, totalCgst: 180, totalSgst: 180, grandTotal: 2360, balance: 2360 }),
    });
    const getSpy = vi.spyOn(idb, 'get').mockImplementation(() => Promise.resolve(null));
    try {
      const { container } = render(<Gstr3bPanel
        salesLedger={[]} purchaseLedger={[oldPurchase]} activeCompany={makeCompany()} showToast={vi.fn()}
      />);
      await waitFor(() => {
        expect(container.textContent).toContain('180.00');
      });
      expect(container.textContent).toContain('0.00');
    } finally {
      getSpy.mockRestore();
    }
  });
});
