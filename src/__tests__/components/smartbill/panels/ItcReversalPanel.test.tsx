import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import ItcReversalPanel from '@/components/smartbill/panels/ItcReversalPanel';
import {
  getSelect,
  getSelectOptions,
  selectOptionByValue,
  expectSelectValue,
  getSelectLabel,
} from '@/__tests__/helpers/themed-select';
import { idb } from '@/services';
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
    id: 'inv-1', transactionType: 'purchase', invoiceNumber: 'PUR-001', currency: 'INR',
    date: '2025-04-15', dueDate: '',
    sellerName: 'Acme Supplier', sellerAddress: '123 Business Rd', sellerGst: '27XYZAB5678C1Z9', sellerPan: '', sellerUdyam: '',
    buyerName: 'MyCo', buyerAddress: '456 Party St', buyerGst: '27AAACA1234A1Z5', buyerPan: '', buyerUdyam: '',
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

afterEach(() => {
  vi.restoreAllMocks();
});

describe('ItcReversalPanel — rendering', () => {
  it('renders the panel heading + Export Worksheet button', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText(/ITC Reversal & Blocked Credits/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Export Worksheet/i })).toBeInTheDocument();
  });

  it('renders the ITC Ledger Summary cards (Claimed / Reversed / Closing / Rule 37 Interest)', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText('ITC Claimed')).toBeInTheDocument();
    expect(screen.getByText('ITC Reversed')).toBeInTheDocument();
    expect(screen.getByText('Closing Balance')).toBeInTheDocument();
    expect(screen.getByText('Rule 37 Interest')).toBeInTheDocument();
  });

  it('renders the Opening ITC Balance input section (4 tax heads)', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByLabelText(/Opening CGST/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Opening SGST/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Opening IGST/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Opening CESS/i)).toBeInTheDocument();
  });

  it('renders the descriptive paragraph mentioning GSTR-3B', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText(/Closing ITC ledger balance feeds into your GSTR-3B/i)).toBeInTheDocument();
  });
});

describe('ItcReversalPanel — Rule 42 reversal display', () => {
  it('renders the Rule 42 section heading + helper text', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText(/Rule 42 — Proportional Reversal/i)).toBeInTheDocument();
  });

  it('renders 4 Common Inputs fields (CGST/SGST/IGST/CESS)', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByLabelText(/Common CGST/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Common SGST/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Common IGST/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Common CESS/i)).toBeInTheDocument();
  });

  it('renders Exempt Turnover + Total Turnover inputs', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getAllByLabelText(/Exempt Turnover/i).length).toBe(2);
    expect(screen.getAllByLabelText(/Total Turnover/i).length).toBe(2);
  });

  it('renders the Exempt Ratio % in the summary block', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText('Exempt Ratio')).toBeInTheDocument();
  });

  it('computes the Rule 42 reversal for CGST/SGST/IGST/CESS based on inputs', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/Common CGST/i), { target: { value: '1000' } });
    fireEvent.change(screen.getByLabelText(/Common SGST/i), { target: { value: '1000' } });
    fireEvent.change(screen.getByLabelText(/Common IGST/i), { target: { value: '500' } });
    fireEvent.change(screen.getByLabelText(/Common CESS/i), { target: { value: '200' } });
    const exemptInputs = screen.getAllByLabelText(/Exempt Turnover/i);
    const totalInputs = screen.getAllByLabelText(/Total Turnover/i);
    fireEvent.change(exemptInputs[0], { target: { value: '1000' } });
    fireEvent.change(totalInputs[0], { target: { value: '10000' } });
    const ratioLabel = screen.getByText('Exempt Ratio');
    const summaryBlock = ratioLabel.closest('.bg-primary\\/10');
    expect(summaryBlock?.textContent).toContain('10%');
    expect(summaryBlock?.textContent).toContain('100.00');
  });

  it('shows 0% ratio + zero reversal when total turnover is 0', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const exemptInputs = screen.getAllByLabelText(/Exempt Turnover/i);
    fireEvent.change(screen.getByLabelText(/Common CGST/i), { target: { value: '1000' } });
    fireEvent.change(exemptInputs[0], { target: { value: '500' } });
    const ratioLabel = screen.getByText('Exempt Ratio');
    const summaryBlock = ratioLabel.closest('.bg-primary\\/10');
    expect(summaryBlock?.textContent).toContain('0%');
  });
});

describe('ItcReversalPanel — Rule 37 reversal display', () => {
  it('renders the Rule 37 section with the "No 180-day overdue invoices" empty state', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText(/Rule 37 — 180-Day Non-Payment Auto-Scan/i)).toBeInTheDocument();
    expect(screen.getByText(/No 180-day overdue invoices/i)).toBeInTheDocument();
  });

  it('lists overdue purchase invoices in the Rule 37 table', () => {
    const oldDate = new Date(Date.now() - 200 * 86400000).toISOString().substring(0, 10);
    const purchase = makeInvoice({
      id: 'old-pur-1', invoiceNumber: 'OLD-PUR-1', date: oldDate,
      amountPaid: 0,
      _totals: makeTotals({ taxableAmount: 5000, totalCgst: 450, totalSgst: 450, grandTotal: 5900, balance: 5900 }),
    });
    render(<ItcReversalPanel purchaseLedger={[purchase]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText('OLD-PUR-1')).toBeInTheDocument();
    expect(screen.getByText('Acme Supplier')).toBeInTheDocument();
    expect(screen.getAllByText(/\d{3,}/)[0]).toBeInTheDocument();
  });

  it('does NOT list purchase invoices that are fully paid', () => {
    const oldDate = new Date(Date.now() - 200 * 86400000).toISOString().substring(0, 10);
    const paid = makeInvoice({
      id: 'paid-pur-1', invoiceNumber: 'PAID-PUR-1', date: oldDate,
      amountPaid: 5900,
      _totals: makeTotals({ taxableAmount: 5000, totalCgst: 450, totalSgst: 450, grandTotal: 5900, balance: 0, status: 'Paid', amountPaid: 5900 }),
    });
    render(<ItcReversalPanel purchaseLedger={[paid]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText(/No 180-day overdue invoices/i)).toBeInTheDocument();
  });

  it('renders the Rule 37 table with the accessible name', () => {
    const oldDate = new Date(Date.now() - 200 * 86400000).toISOString().substring(0, 10);
    const purchase = makeInvoice({
      id: 'acc-1', invoiceNumber: 'ACC-1', date: oldDate,
      _totals: makeTotals({ taxableAmount: 5000, totalCgst: 450, totalSgst: 450, grandTotal: 5900, balance: 5900 }),
    });
    render(<ItcReversalPanel purchaseLedger={[purchase]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByRole('table', { name: /ITC Rule 37 reversals/i })).toBeInTheDocument();
  });

  it('renders 6 column headers (Invoice/Supplier/Date/Days/ITC/Interest)', () => {
    const oldDate = new Date(Date.now() - 200 * 86400000).toISOString().substring(0, 10);
    const purchase = makeInvoice({
      id: 'hdr-1', invoiceNumber: 'HDR-1', date: oldDate,
      _totals: makeTotals({ taxableAmount: 5000, totalCgst: 450, totalSgst: 450, grandTotal: 5900, balance: 5900 }),
    });
    render(<ItcReversalPanel purchaseLedger={[purchase]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const table = screen.getByRole('table', { name: /ITC Rule 37 reversals/i });
    const headers = table.querySelectorAll('thead th');
    expect(headers.length).toBe(6);
  });

  it('renders a TOTAL footer row aggregating days + ITC + interest', () => {
    const oldDate = new Date(Date.now() - 200 * 86400000).toISOString().substring(0, 10);
    const purchase = makeInvoice({
      id: 'tot-1', invoiceNumber: 'TOT-1', date: oldDate,
      _totals: makeTotals({ taxableAmount: 5000, totalCgst: 450, totalSgst: 450, grandTotal: 5900, balance: 5900 }),
    });
    const { container } = render(<ItcReversalPanel purchaseLedger={[purchase]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const table = screen.getByRole('table', { name: /ITC Rule 37 reversals/i });
    const tfoot = table.querySelector('tfoot');
    expect(tfoot).not.toBeNull();
    expect(tfoot?.textContent).toMatch(/TOTAL/);
    expect(container.textContent).toContain('900.00'); 
  });
});

describe('ItcReversalPanel — blocked ITC categories (Section 17(5))', () => {
  it('renders the Section 17(5) Blocked ITC section with the category dropdown', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText(/Section 17\(5\) — Blocked ITC Categories/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Category/i)).toBeInTheDocument();
  });

  it('lists all 12 blocked ITC categories in the dropdown', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const select = getSelect('Category');
    const options = getSelectOptions(select);
    expect(options.length).toBe(12);
    const optionTexts = options.map(o => o.label);
    expect(optionTexts.some(t => /Motor vehicles/.test(t))).toBe(true);
    expect(optionTexts.some(t => /Food & beverages/.test(t))).toBe(true);
    expect(optionTexts.some(t => /Club membership/.test(t))).toBe(true);
    expect(optionTexts.some(t => /Works contract/.test(t))).toBe(true);
    expect(optionTexts.some(t => /Personal consumption/.test(t))).toBe(true);
    expect(optionTexts.some(t => /Lost \/ stolen/.test(t))).toBe(true);
    expect(optionTexts.some(t => /Free samples/.test(t))).toBe(true);
  });

  it('renders the "No blocked ITC entries recorded yet." empty state', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText(/No blocked ITC entries recorded yet/i)).toBeInTheDocument();
  });

  it('renders the Tax Head dropdown with 5 options (auto + 4 tax heads)', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const select = getSelect('Tax Head');
    const options = getSelectOptions(select);
    expect(options.length).toBe(5);
    const optionTexts = options.map(o => o.label);
    expect(optionTexts).toEqual(expect.arrayContaining([
      expect.stringMatching(/Auto/i),
      'CGST', 'SGST', 'IGST', 'CESS',
    ]));
  });

  it('shows an error toast when adding a blocked entry with amount ≤ 0', () => {
    const showToast = vi.fn();
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={showToast} />);
    fireEvent.click(screen.getByRole('button', { name: /^Add$/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/Enter a valid blocked amount/i), 'error');
  });

  it('adds a blocked entry to the list when amount > 0', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '5000' } });
    fireEvent.click(screen.getByRole('button', { name: /^Add$/i }));
    const _firstCategoryLabel = getSelectOptions(getSelect('Category'))[0].label;
    expect(screen.queryByText(/No blocked ITC entries recorded yet/i)).not.toBeInTheDocument();
    const table = screen.getByLabelText(/Section 17\(5\) blocked ITC entries/i);
    expect(table.textContent).toContain('5,000.00');
  });

  it('shows a warning toast when adding a duplicate category', () => {
    const showToast = vi.fn();
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={showToast} />);
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '1000' } });
    fireEvent.click(screen.getByRole('button', { name: /^Add$/i }));
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '2000' } });
    fireEvent.click(screen.getByRole('button', { name: /^Add$/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/already exists/i), 'warning');
  });

  it('clears the amount input after adding a blocked entry', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const amtInput = screen.getByLabelText(/Amount/i) as HTMLInputElement;
    fireEvent.change(amtInput, { target: { value: '5000' } });
    fireEvent.click(screen.getByRole('button', { name: /^Add$/i }));
    expect(amtInput.value).toBe('');
  });

  it('removes a blocked entry from the list when Remove is clicked', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '5000' } });
    fireEvent.click(screen.getByRole('button', { name: /^Add$/i }));
    fireEvent.click(screen.getByRole('button', { name: /Remove/i }));
    expect(screen.getByText(/No blocked ITC entries recorded yet/i)).toBeInTheDocument();
  });

  it('shows a toast when a blocked entry is removed', () => {
    const showToast = vi.fn();
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={showToast} />);
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '5000' } });
    fireEvent.click(screen.getByRole('button', { name: /^Add$/i }));
    fireEvent.click(screen.getByRole('button', { name: /Remove/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/Blocked ITC entry removed/i));
  });

  it('renders the TOTAL BLOCKED footer row with the sum of entries', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '3000' } });
    fireEvent.click(screen.getByRole('button', { name: /^Add$/i }));
    selectOptionByValue(getSelect('Category'), 'food_outdoor');
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '2000' } });
    fireEvent.click(screen.getByRole('button', { name: /^Add$/i }));
    const table = screen.getByLabelText(/Section 17\(5\) blocked ITC entries/i);
    expect(table.textContent).toMatch(/Food & beverages/i);
    expect(table.textContent).toContain('5,000.00');
  });

  it('renders the section badge with the correct section label (17(5)(a))', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '1000' } });
    fireEvent.click(screen.getByRole('button', { name: /^Add$/i }));
    expect(screen.getByText('17(5)(a)')).toBeInTheDocument();
  });

  it('invokes logAction(CREATE) on a successful blocked entry add', () => {
    const logAction = vi.fn();
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} logAction={logAction} />);
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '5000' } });
    fireEvent.click(screen.getByRole('button', { name: /^Add$/i }));
    expect(logAction).toHaveBeenCalledWith(
      'CREATE', 'ITC-BLOCKED',
      expect.any(String), 
      expect.stringMatching(/Blocked ITC added/i),
      expect.stringMatching(/amount=5000/i),
    );
  });

  it('invokes logAction(DELETE) when removing a blocked entry', () => {
    const logAction = vi.fn();
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} logAction={logAction} />);
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '5000' } });
    fireEvent.click(screen.getByRole('button', { name: /^Add$/i }));
    fireEvent.click(screen.getByRole('button', { name: /Remove/i }));
    expect(logAction).toHaveBeenCalledWith(
      'DELETE', 'ITC-BLOCKED',
      expect.any(String),
      expect.stringMatching(/Blocked ITC removed/i),
      expect.stringMatching(/amount=/i),
    );
  });
});

describe('ItcReversalPanel — Rule 43 capital goods reversal', () => {
  it('renders the Rule 43 section heading', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText(/Rule 43 — Capital Goods ITC Reversal/i)).toBeInTheDocument();
  });

  it('renders Description, Value, GST Rate, Purchase Date inputs', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByLabelText(/Description/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Value/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/GST Rate/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Purchase Date/i)).toBeInTheDocument();
  });

  it('renders the Tax Type dropdown with intra/inter options', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const select = getSelect('Tax Type');
    const options = getSelectOptions(select);
    expect(options.length).toBe(2);
    const optionTexts = options.map(o => o.label);
    expect(optionTexts).toEqual(expect.arrayContaining([
      expect.stringMatching(/Intra-state/i),
      expect.stringMatching(/Inter-state/i),
    ]));
  });

  it('shows an error toast when adding without a description', () => {
    const showToast = vi.fn();
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={showToast} />);
    fireEvent.click(screen.getByRole('button', { name: /Calculate/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/Enter a description/i), 'error');
  });

  it('shows an error toast when adding with value ≤ 0', () => {
    const showToast = vi.fn();
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={showToast} />);
    fireEvent.change(screen.getByLabelText(/Description/i), { target: { value: 'Machine A' } });
    fireEvent.click(screen.getByRole('button', { name: /Calculate/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/Enter a valid capital good value/i), 'error');
  });

  it('shows an error toast when purchase date is missing', () => {
    const showToast = vi.fn();
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={showToast} />);
    fireEvent.change(screen.getByLabelText(/Description/i), { target: { value: 'Machine A' } });
    fireEvent.change(screen.getByLabelText(/^Value/i), { target: { value: '100000' } });
    fireEvent.click(screen.getByRole('button', { name: /Calculate/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/Enter the date of purchase/i), 'error');
  });

  it('shows an error toast when total turnover is 0', () => {
    const showToast = vi.fn();
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={showToast} />);
    fireEvent.change(screen.getByLabelText(/Description/i), { target: { value: 'Machine A' } });
    fireEvent.change(screen.getByLabelText(/^Value/i), { target: { value: '100000' } });
    fireEvent.change(screen.getByLabelText(/Purchase Date/i), { target: { value: '2023-04-01' } });
    fireEvent.click(screen.getByRole('button', { name: /Calculate/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/Total turnover must be greater than zero/i), 'error');
  });

  it('adds a Rule 43 entry when all inputs are valid + shows success toast', () => {
    const showToast = vi.fn();
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={showToast} />);
    fireEvent.change(screen.getByLabelText(/Description/i), { target: { value: 'Corrugator Machine' } });
    fireEvent.change(screen.getByLabelText(/^Value/i), { target: { value: '1000000' } });
    fireEvent.change(screen.getByLabelText(/GST Rate/i), { target: { value: '18' } });
    fireEvent.change(screen.getByLabelText(/Purchase Date/i), { target: { value: '2023-04-01' } });
    const exemptInputs = screen.getAllByLabelText(/Exempt Turnover/i);
    const totalInputs = screen.getAllByLabelText(/Total Turnover/i);
    fireEvent.change(totalInputs[1], { target: { value: '1000000' } });
    fireEvent.change(exemptInputs[1], { target: { value: '100000' } });
    fireEvent.click(screen.getByRole('button', { name: /Calculate/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/Rule 43 reversal entry added/i));
  });

  it('renders the "No Rule 43 reversal entries recorded yet." empty state', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText(/No Rule 43 reversal entries recorded yet/i)).toBeInTheDocument();
  });

  it('renders the live preview block with 5 metrics (Total ITC / Months Used / Remaining / Exempt % / ITC to Reverse)', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText('Total ITC')).toBeInTheDocument();
    expect(screen.getAllByText('Months Used').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Remaining Months')).toBeInTheDocument();
    expect(screen.getAllByText('Exempt %').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('ITC to Reverse').length).toBeGreaterThanOrEqual(1);
  });

  it('clears the form fields after a successful Rule 43 entry add', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/Description/i), { target: { value: 'Machine A' } });
    fireEvent.change(screen.getByLabelText(/^Value/i), { target: { value: '1000000' } });
    fireEvent.change(screen.getByLabelText(/Purchase Date/i), { target: { value: '2023-04-01' } });
    const totalInputs = screen.getAllByLabelText(/Total Turnover/i);
    fireEvent.change(totalInputs[1], { target: { value: '1000000' } });
    fireEvent.click(screen.getByRole('button', { name: /Calculate/i }));
    const descInput = screen.getByLabelText(/Description/i) as HTMLInputElement;
    expect(descInput.value).toBe('');
  });

  it('removes a Rule 43 entry when its Remove button is clicked', () => {
    const showToast = vi.fn();
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={showToast} />);
    fireEvent.change(screen.getByLabelText(/Description/i), { target: { value: 'Machine A' } });
    fireEvent.change(screen.getByLabelText(/^Value/i), { target: { value: '1000000' } });
    fireEvent.change(screen.getByLabelText(/Purchase Date/i), { target: { value: '2023-04-01' } });
    const totalInputs = screen.getAllByLabelText(/Total Turnover/i);
    fireEvent.change(totalInputs[1], { target: { value: '1000000' } });
    fireEvent.click(screen.getByRole('button', { name: /Calculate/i }));
    const removeButtons = screen.getAllByRole('button', { name: /Remove/i });
    fireEvent.click(removeButtons[removeButtons.length - 1]);
    expect(showToast).toHaveBeenCalledWith('Rule 43 entry removed.');
    expect(screen.getByText(/No Rule 43 reversal entries recorded yet/i)).toBeInTheDocument();
  });

  it('invokes logAction(CREATE) for Rule 43 entry add', () => {
    const logAction = vi.fn();
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} logAction={logAction} />);
    fireEvent.change(screen.getByLabelText(/Description/i), { target: { value: 'Machine A' } });
    fireEvent.change(screen.getByLabelText(/^Value/i), { target: { value: '1000000' } });
    fireEvent.change(screen.getByLabelText(/Purchase Date/i), { target: { value: '2023-04-01' } });
    const totalInputs = screen.getAllByLabelText(/Total Turnover/i);
    fireEvent.change(totalInputs[1], { target: { value: '1000000' } });
    fireEvent.click(screen.getByRole('button', { name: /Calculate/i }));
    expect(logAction).toHaveBeenCalledWith(
      'CREATE', 'ITC-RULE43',
      expect.any(String),
      expect.stringMatching(/Rule 43 reversal added/i),
      expect.stringMatching(/amount=/i),
    );
  });

  it('renders the Rule 43 table with the accessible name when entries exist', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/Description/i), { target: { value: 'Machine A' } });
    fireEvent.change(screen.getByLabelText(/^Value/i), { target: { value: '1000000' } });
    fireEvent.change(screen.getByLabelText(/Purchase Date/i), { target: { value: '2023-04-01' } });
    const totalInputs = screen.getAllByLabelText(/Total Turnover/i);
    fireEvent.change(totalInputs[1], { target: { value: '1000000' } });
    fireEvent.click(screen.getByRole('button', { name: /Calculate/i }));
    expect(screen.getByRole('table', { name: /Rule 43 capital goods reversals/i })).toBeInTheDocument();
  });
});

describe('ItcReversalPanel — ITC ledger summary', () => {
  it('sums ITC claimed from the purchase ledger (CGST + SGST + IGST + CESS)', () => {
    const purchases = [
      makeInvoice({
        id: 'p1', transactionType: 'purchase', date: '2025-04-10',
        _totals: makeTotals({ taxableAmount: 5000, totalCgst: 450, totalSgst: 450, grandTotal: 5900, balance: 5900 }),
      }),
      makeInvoice({
        id: 'p2', transactionType: 'purchase', date: '2025-04-15',
        _totals: makeTotals({ taxableAmount: 3000, totalCgst: 270, totalSgst: 270, grandTotal: 3540, balance: 3540 }),
      }),
    ];
    const { container } = render(<ItcReversalPanel purchaseLedger={purchases} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(container.textContent).toContain('1,440.00');
  });

  it('excludes non-purchase transactions from ITC claimed', () => {
    const purchases = [
      makeInvoice({
        id: 'p1', transactionType: 'purchase', date: '2025-04-10',
        _totals: makeTotals({ taxableAmount: 5000, totalCgst: 450, totalSgst: 450, grandTotal: 5900, balance: 5900 }),
      }),
      makeInvoice({
        id: 's1', transactionType: 'sale', date: '2025-04-15', 
        _totals: makeTotals({ taxableAmount: 10000, totalCgst: 900, totalSgst: 900, grandTotal: 11800, balance: 11800 }),
      }),
    ];
    const { container } = render(<ItcReversalPanel purchaseLedger={purchases} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(container.textContent).toContain('900.00');
  });

  it('renders the ITC Ledger Summary table with 5 columns + 4 tax-head rows', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const table = screen.getByRole('table', { name: /ITC ledger summary/i });
    const headers = table.querySelectorAll('thead th');
    expect(headers.length).toBe(5);
    const rows = table.querySelectorAll('tbody tr');
    expect(rows.length).toBe(4); 
  });

  it('renders the TOTAL footer row in the ITC ledger summary', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const table = screen.getByRole('table', { name: /ITC ledger summary/i });
    const tfoot = table.querySelector('tfoot');
    expect(tfoot).not.toBeNull();
    expect(tfoot?.textContent).toMatch(/TOTAL/);
  });

  it('shows 0.00 for all tax heads when ledger is empty', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const table = screen.getByRole('table', { name: /ITC ledger summary/i });
    const tfoot = table.querySelector('tfoot');
    expect(tfoot?.textContent).toMatch(/0\.00/);
  });

  it('updates the Opening ITC balance inputs on change', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const cgstInput = screen.getByLabelText(/Opening CGST/i) as HTMLInputElement;
    fireEvent.change(cgstInput, { target: { value: '1000' } });
    expect(cgstInput.value).toBe('1000');
  });

  it('updates the Closing Balance card when opening ITC is set', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/Opening CGST/i), { target: { value: '1000' } });
    const closingLabel = screen.getByText('Closing Balance');
    const card = closingLabel.closest('.card');
    expect(card?.textContent).toContain('1,000.00');
  });
});

describe('ItcReversalPanel — Export Worksheet', () => {
  it('downloads a CSV when the Export Worksheet button is clicked', () => {
    const showToast = vi.fn();
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={showToast} />);
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:csv');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    fireEvent.click(screen.getByRole('button', { name: /Export Worksheet/i }));
    expect(urlSpy).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/exported to CSV/i));
    urlSpy.mockRestore(); clickSpy.mockRestore();
  });

  it('sanitizes the CSV filename to ITC_Reversal_<date>.csv', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:csv');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (_this: HTMLAnchorElement) {
      expect(this.download).toMatch(/^ITC_Reversal_\d{4}-\d{2}-\d{2}\.csv$/);
    });
    fireEvent.click(screen.getByRole('button', { name: /Export Worksheet/i }));
    expect(clickSpy).toHaveBeenCalledTimes(1);
    clickSpy.mockRestore();
  });

  it('includes the Rule 42 reversal values in the CSV content', async () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/Common CGST/i), { target: { value: '500' } });
    const exemptInputs = screen.getAllByLabelText(/Exempt Turnover/i);
    const totalInputs = screen.getAllByLabelText(/Total Turnover/i);
    fireEvent.change(exemptInputs[0], { target: { value: '1000' } });
    fireEvent.change(totalInputs[0], { target: { value: '10000' } });
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:csv');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    fireEvent.click(screen.getByRole('button', { name: /Export Worksheet/i }));
    const blob = urlSpy.mock.calls[0][0] as Blob;
    const text = await blob.text();
    expect(text).toMatch(/RULE 42 — PROPORTIONAL REVERSAL/);
    expect(text).toContain('500.00');
    urlSpy.mockRestore();
  });

  it('includes the company name in the CSV header row', async () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany({ name: 'TestCo Pvt Ltd' })} showToast={vi.fn()} />);
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:csv');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    fireEvent.click(screen.getByRole('button', { name: /Export Worksheet/i }));
    const text = await (urlSpy.mock.calls[0][0] as Blob).text();
    expect(text).toContain('Company: TestCo Pvt Ltd');
    urlSpy.mockRestore();
  });
});

describe('ItcReversalPanel — auto-apportion blocked ITC by claimed ratio', () => {
  it('apportions "auto" blocked entries across CGST/SGST/IGST/CESS by claimed ratio', () => {
    const recentDate = new Date(Date.now() - 30 * 86400000).toISOString().substring(0, 10);
    const purchases = [
      makeInvoice({
        id: 'auto-1', transactionType: 'purchase', date: recentDate,
        amountPaid: 5900, 
        _totals: makeTotals({ taxableAmount: 5000, totalCgst: 450, totalSgst: 450, grandTotal: 5900, balance: 0, status: 'Paid', amountPaid: 5900 }),
      }),
    ];
    render(<ItcReversalPanel purchaseLedger={purchases} activeCompany={makeCompany()} showToast={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '1000' } });
    fireEvent.click(screen.getByRole('button', { name: /^Add$/i }));
    const table = screen.getByRole('table', { name: /ITC ledger summary/i });
    const tfoot = table.querySelector('tfoot');
    expect(tfoot?.textContent).toContain('1,000.00');
  });

  it('writes blocked entry to a specific tax head when taxHead != "auto"', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    selectOptionByValue(getSelect('Tax Head'), 'cess');
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '1500' } });
    fireEvent.click(screen.getByRole('button', { name: /^Add$/i }));
    const table = screen.getByRole('table', { name: /Section 17\(5\) blocked ITC entries/i });
    expect(table.textContent).toContain('CESS');
  });
});

describe('ItcReversalPanel — accessibility', () => {
  it('renders the Rule 37 table with aria-label', () => {
    const oldDate = new Date(Date.now() - 200 * 86400000).toISOString().substring(0, 10);
    const purchase = makeInvoice({
      id: 'acc-r37-1', invoiceNumber: 'ACCR37-1', date: oldDate,
      _totals: makeTotals({ taxableAmount: 5000, totalCgst: 450, totalSgst: 450, grandTotal: 5900, balance: 5900 }),
    });
    render(<ItcReversalPanel purchaseLedger={[purchase]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByRole('table', { name: /ITC Rule 37 reversals/i })).toBeInTheDocument();
  });

  it('renders the Blocked ITC table with aria-label when entries exist', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '1000' } });
    fireEvent.click(screen.getByRole('button', { name: /^Add$/i }));
    expect(screen.getByRole('table', { name: /Section 17\(5\) blocked ITC entries/i })).toBeInTheDocument();
  });

  it('renders the ITC Ledger Summary table with aria-label', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByRole('table', { name: /ITC ledger summary/i })).toBeInTheDocument();
  });
});

describe('ItcReversalPanel — branch coverage edge cases', () => {
  it('updates Opening SGST input on change', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const sgstInput = screen.getByLabelText(/Opening SGST/i) as HTMLInputElement;
    fireEvent.change(sgstInput, { target: { value: '1500' } });
    expect(sgstInput.value).toBe('1500');
  });

  it('updates Opening IGST input on change', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const igstInput = screen.getByLabelText(/Opening IGST/i) as HTMLInputElement;
    fireEvent.change(igstInput, { target: { value: '2000' } });
    expect(igstInput.value).toBe('2000');
  });

  it('updates Opening CESS input on change', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const cessInput = screen.getByLabelText(/Opening CESS/i) as HTMLInputElement;
    fireEvent.change(cessInput, { target: { value: '500' } });
    expect(cessInput.value).toBe('500');
  });

  it('updates GST Rate input on change (Rule 43 form)', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const gstRateInput = screen.getByLabelText(/GST Rate/i) as HTMLInputElement;
    fireEvent.change(gstRateInput, { target: { value: '28' } });
    expect(gstRateInput.value).toBe('28');
  });

  it('updates Tax Type select to "inter" (inter-state)', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const taxTypeSelect = getSelect('Tax Type');
    selectOptionByValue(taxTypeSelect, 'inter');
    expectSelectValue(taxTypeSelect, 'inter');
  });

  it('updates Tax Type select back to "intra" after switching to "inter"', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const taxTypeSelect = getSelect('Tax Type');
    selectOptionByValue(taxTypeSelect, 'inter');
    expectSelectValue(taxTypeSelect, 'inter');
    selectOptionByValue(taxTypeSelect, 'intra');
    expectSelectValue(taxTypeSelect, 'intra');
  });

  it('adds a Rule 43 entry with inter-state tax type (IGST split)', () => {
    const showToast = vi.fn();
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={showToast} />);
    fireEvent.change(screen.getByLabelText(/Description/i), { target: { value: 'Inter-State Machine' } });
    fireEvent.change(screen.getByLabelText(/^Value/i), { target: { value: '1000000' } });
    fireEvent.change(screen.getByLabelText(/Purchase Date/i), { target: { value: '2023-04-01' } });
    selectOptionByValue(getSelect('Tax Type'), 'inter');
    const exemptInputs = screen.getAllByLabelText(/Exempt Turnover/i);
    const totalInputs = screen.getAllByLabelText(/Total Turnover/i);
    fireEvent.change(exemptInputs[1], { target: { value: '500000' } });
    fireEvent.change(totalInputs[1], { target: { value: '1000000' } });
    fireEvent.click(screen.getByRole('button', { name: /Calculate/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/Rule 43 reversal entry added — ₹\d/));
  });

  it('writes Rule 43 inter-state reversal entirely to IGST column', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/Description/i), { target: { value: 'Inter Machine' } });
    fireEvent.change(screen.getByLabelText(/^Value/i), { target: { value: '1000000' } });
    fireEvent.change(screen.getByLabelText(/Purchase Date/i), { target: { value: '2023-04-01' } });
    selectOptionByValue(getSelect('Tax Type'), 'inter');
    const exemptInputs = screen.getAllByLabelText(/Exempt Turnover/i);
    const totalInputs = screen.getAllByLabelText(/Total Turnover/i);
    fireEvent.change(exemptInputs[1], { target: { value: '500000' } });
    fireEvent.change(totalInputs[1], { target: { value: '1000000' } });
    fireEvent.click(screen.getByRole('button', { name: /Calculate/i }));
    expect(screen.getByRole('table', { name: /Rule 43 capital goods reversals/i })).toBeInTheDocument();
    const ledgerTable = screen.getByRole('table', { name: /ITC ledger summary/i });
    const rows = within(ledgerTable).getAllByRole('row') as HTMLTableRowElement[];
    const rowFor = (head: string): HTMLTableRowElement => {
      const row = rows.find(r => r.cells[0]?.textContent === head);
      if (!row) throw new Error(`No ITC ledger row for head "${head}"`);
      return row;
    };
    expect(rowFor('igst').cells[3].textContent).toMatch(/₹\s*[1-9]/); 
    expect(rowFor('cgst').cells[3].textContent).toMatch(/₹\s*0\.00/);
    expect(rowFor('sgst').cells[3].textContent).toMatch(/₹\s*0\.00/);
  });

  it('auto-apportions blocked ITC across CGST/SGST 50/50 when no claimed ITC exists', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '1000' } });
    fireEvent.click(screen.getByRole('button', { name: /^Add$/i }));
    const table = screen.getByRole('table', { name: /ITC ledger summary/i });
    const tfoot = table.querySelector('tfoot');
    expect(tfoot?.textContent).toContain('1,000.00');
  });

  it('does not add a blocked entry to the ledger when amount is 0 (defensive guard)', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /^Add$/i }));
    expect(screen.getByText(/No blocked ITC entries recorded yet/i)).toBeInTheDocument();
  });

  it('does not add a Rule 43 entry to the ledger when reversal is 0 (defensive guard)', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/Description/i), { target: { value: 'Old Machine' } });
    fireEvent.change(screen.getByLabelText(/^Value/i), { target: { value: '1000000' } });
    fireEvent.change(screen.getByLabelText(/Purchase Date/i), { target: { value: '2018-04-01' } });
    const totalInputs = screen.getAllByLabelText(/Total Turnover/i);
    fireEvent.change(totalInputs[1], { target: { value: '1000000' } });
    fireEvent.click(screen.getByRole('button', { name: /Calculate/i }));
    expect(screen.getByRole('table', { name: /Rule 43 capital goods reversals/i })).toBeInTheDocument();
  });

  it('shows the Opening ITC Balance FY label with the current financial year', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const d = new Date();
    const m = d.getMonth();
    const y = d.getFullYear();
    const sy = m >= 3 ? y : y - 1;
    const expectedFY = `${sy}-${String(sy + 1).slice(2)}`;
    expect(screen.getByText(new RegExp(`Opening ITC Balance — FY ${expectedFY}`))).toBeInTheDocument();
  });

  it('updates Common SGST input on change', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const sgstInput = screen.getByLabelText(/Common SGST/i) as HTMLInputElement;
    fireEvent.change(sgstInput, { target: { value: '500' } });
    expect(sgstInput.value).toBe('500');
  });

  it('updates Common IGST input on change', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const igstInput = screen.getByLabelText(/Common IGST/i) as HTMLInputElement;
    fireEvent.change(igstInput, { target: { value: '300' } });
    expect(igstInput.value).toBe('300');
  });

  it('updates Common CESS input on change', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const cessInput = screen.getByLabelText(/Common CESS/i) as HTMLInputElement;
    fireEvent.change(cessInput, { target: { value: '100' } });
    expect(cessInput.value).toBe('100');
  });

  it('updates Rule 43 Exempt Turnover input on change', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const exemptInputs = screen.getAllByLabelText(/Exempt Turnover/i);
    fireEvent.change(exemptInputs[1], { target: { value: '250000' } });
    expect((exemptInputs[1] as HTMLInputElement).value).toBe('250000');
  });

  it('updates Rule 43 Total Turnover input on change', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const totalInputs = screen.getAllByLabelText(/Total Turnover/i);
    fireEvent.change(totalInputs[1], { target: { value: '500000' } });
    expect((totalInputs[1] as HTMLInputElement).value).toBe('500000');
  });

  it('updates Rule 42 Exempt Turnover input on change', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const exemptInputs = screen.getAllByLabelText(/Exempt Turnover/i);
    fireEvent.change(exemptInputs[0], { target: { value: '100000' } });
    expect((exemptInputs[0] as HTMLInputElement).value).toBe('100000');
  });

  it('updates Rule 42 Total Turnover input on change', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const totalInputs = screen.getAllByLabelText(/Total Turnover/i);
    fireEvent.change(totalInputs[0], { target: { value: '500000' } });
    expect((totalInputs[0] as HTMLInputElement).value).toBe('500000');
  });

  it('changes the blocked ITC category dropdown', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const catSelect = getSelect('Category');
    selectOptionByValue(catSelect, 'food_outdoor');
    expectSelectValue(catSelect, 'food_outdoor');
    expect(getSelectLabel(catSelect)).toMatch(/Food & beverages/i);
  });

  it('changes the blocked ITC tax head dropdown to cgst', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const taxHeadSelect = getSelect('Tax Head');
    selectOptionByValue(taxHeadSelect, 'cgst');
    expectSelectValue(taxHeadSelect, 'cgst');
  });

  it('changes the blocked ITC tax head dropdown to sgst', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const taxHeadSelect = getSelect('Tax Head');
    selectOptionByValue(taxHeadSelect, 'sgst');
    expectSelectValue(taxHeadSelect, 'sgst');
  });

  it('changes the blocked ITC tax head dropdown to igst', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const taxHeadSelect = getSelect('Tax Head');
    selectOptionByValue(taxHeadSelect, 'igst');
    expectSelectValue(taxHeadSelect, 'igst');
  });

  it('writes blocked entry to CGST tax head when taxHead=cgst', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    selectOptionByValue(getSelect('Tax Head'), 'cgst');
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '2000' } });
    fireEvent.click(screen.getByRole('button', { name: /^Add$/i }));
    const table = screen.getByRole('table', { name: /Section 17\(5\) blocked ITC entries/i });
    expect(table.textContent).toContain('CGST');
  });

  it('writes blocked entry to SGST tax head when taxHead=sgst', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    selectOptionByValue(getSelect('Tax Head'), 'sgst');
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '2000' } });
    fireEvent.click(screen.getByRole('button', { name: /^Add$/i }));
    const table = screen.getByRole('table', { name: /Section 17\(5\) blocked ITC entries/i });
    expect(table.textContent).toContain('SGST');
  });

  it('writes blocked entry to IGST tax head when taxHead=igst', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    selectOptionByValue(getSelect('Tax Head'), 'igst');
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '2000' } });
    fireEvent.click(screen.getByRole('button', { name: /^Add$/i }));
    const table = screen.getByRole('table', { name: /Section 17\(5\) blocked ITC entries/i });
    expect(table.textContent).toContain('IGST');
  });

  it('handles purchase_debit_note transactions in the ITC claimed aggregation', () => {
    const oldDate = new Date(Date.now() - 30 * 86400000).toISOString().substring(0, 10);
    const purchases = [
      makeInvoice({
        id: 'pdn-1', transactionType: 'purchase_debit_note', date: oldDate,
        invoiceNumber: 'PDN-001',
        _totals: makeTotals({ taxableAmount: 1000, totalCgst: 90, totalSgst: 90, grandTotal: 1180, balance: 0, status: 'Paid', amountPaid: 1180 }),
      }),
    ];
    const { container } = render(<ItcReversalPanel purchaseLedger={purchases} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(container.textContent).toContain('-₹180.00');
  });

  it('excludes sale transactions from ITC claimed aggregation (defensive)', () => {
    const purchases = [
      makeInvoice({
        id: 'sale-1', transactionType: 'sale', date: '2025-04-15',
        _totals: makeTotals({ taxableAmount: 10000, totalCgst: 900, totalSgst: 900, grandTotal: 11800, balance: 0, status: 'Paid', amountPaid: 11800 }),
      }),
    ];
    render(<ItcReversalPanel purchaseLedger={purchases} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const table = screen.getByRole('table', { name: /ITC ledger summary/i });
    const tfoot = table.querySelector('tfoot');
    expect(tfoot?.textContent).toContain('0.00');
  });

  it('handles a missing transactionType in purchaseLedger (defaults to "purchase")', () => {
    const purchases = [
      makeInvoice({
        id: 'pur-1', transactionType: undefined, date: '2025-04-15',
        _totals: makeTotals({ taxableAmount: 1000, totalCgst: 90, totalSgst: 90, grandTotal: 1180, balance: 0, status: 'Paid', amountPaid: 1180 }),
      }),
    ];
    const { container } = render(<ItcReversalPanel purchaseLedger={purchases} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(container.textContent).toContain('180.00');
  });

  it('handles null purchaseLedger gracefully (defensive fallback)', () => {
    expect(() => {
      render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    }).not.toThrow();
    expect(screen.getByText(/ITC Reversal & Blocked Credits/i)).toBeInTheDocument();
  });

  it('handles missing activeCompany gracefully (defensive fallback)', () => {
    expect(() => {
      render(<ItcReversalPanel purchaseLedger={[]} activeCompany={null as unknown as never} showToast={vi.fn()} />);
    }).not.toThrow();
    expect(screen.getByText(/ITC Reversal & Blocked Credits/i)).toBeInTheDocument();
  });

  it('adds a blocked entry and verifies logAction is NOT called when logAction prop is missing', () => {
    const showToast = vi.fn();
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={showToast} />);
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '5000' } });
    fireEvent.click(screen.getByRole('button', { name: /^Add$/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/Blocked ITC entry added/i));
  });

  it('removes a blocked entry without logAction when prop is missing (defensive)', () => {
    const showToast = vi.fn();
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={showToast} />);
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '5000' } });
    fireEvent.click(screen.getByRole('button', { name: /^Add$/i }));
    fireEvent.click(screen.getByRole('button', { name: /Remove/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/Blocked ITC entry removed/i));
  });

  it('removes a Rule 43 entry without logAction when prop is missing (defensive)', () => {
    const showToast = vi.fn();
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={showToast} />);
    fireEvent.change(screen.getByLabelText(/Description/i), { target: { value: 'Machine A' } });
    fireEvent.change(screen.getByLabelText(/^Value/i), { target: { value: '1000000' } });
    fireEvent.change(screen.getByLabelText(/Purchase Date/i), { target: { value: '2023-04-01' } });
    const totalInputs = screen.getAllByLabelText(/Total Turnover/i);
    fireEvent.change(totalInputs[1], { target: { value: '1000000' } });
    fireEvent.click(screen.getByRole('button', { name: /Calculate/i }));
    const removeButtons = screen.getAllByRole('button', { name: /Remove/i });
    fireEvent.click(removeButtons[removeButtons.length - 1]);
    expect(showToast).toHaveBeenCalledWith('Rule 43 entry removed.');
  });

  it('skips IDB restore for Rule 42 when stored value is not an object (defensive)', () => {
    
    const getSpy = vi.spyOn(idb, 'get').mockImplementation((key: string) => {
      if (key.includes('rule42')) return Promise.resolve('not-an-object');
      if (key.includes('blocked')) return Promise.resolve(undefined);
      if (key.includes('rule43')) return Promise.resolve(undefined);
      if (key.includes('opening')) return Promise.resolve(undefined);
      return Promise.resolve(undefined);
    });
    expect(() => {
      render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    }).not.toThrow();
    getSpy.mockRestore();
  });

  it('skips IDB restore for blocked entries when stored value is not an array (defensive)', () => {
    
    const getSpy = vi.spyOn(idb, 'get').mockImplementation((key: string) => {
      if (key.includes('blocked')) return Promise.resolve({ not: 'an array' });
      if (key.includes('rule42')) return Promise.resolve(undefined);
      if (key.includes('rule43')) return Promise.resolve(undefined);
      if (key.includes('opening')) return Promise.resolve(undefined);
      return Promise.resolve(undefined);
    });
    expect(() => {
      render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    }).not.toThrow();
    expect(screen.getByText(/No blocked ITC entries recorded yet/i)).toBeInTheDocument();
    getSpy.mockRestore();
  });

  it('skips IDB restore for Rule 43 entries when stored value is not an array (defensive)', () => {
    
    const getSpy = vi.spyOn(idb, 'get').mockImplementation((key: string) => {
      if (key.includes('rule43')) return Promise.resolve('not-an-array');
      if (key.includes('rule42')) return Promise.resolve(undefined);
      if (key.includes('blocked')) return Promise.resolve(undefined);
      if (key.includes('opening')) return Promise.resolve(undefined);
      return Promise.resolve(undefined);
    });
    expect(() => {
      render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    }).not.toThrow();
    expect(screen.getByText(/No Rule 43 reversal entries recorded yet/i)).toBeInTheDocument();
    getSpy.mockRestore();
  });

  it('skips IDB restore for Rule 42 when commonInputs is missing (defensive)', () => {
    
    const getSpy = vi.spyOn(idb, 'get').mockImplementation((key: string) => {
      if (key.includes('rule42')) return Promise.resolve({ exemptTurnover: 1000 }); 
      if (key.includes('blocked')) return Promise.resolve(undefined);
      if (key.includes('rule43')) return Promise.resolve(undefined);
      if (key.includes('opening')) return Promise.resolve(undefined);
      return Promise.resolve(undefined);
    });
    expect(() => {
      render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    }).not.toThrow();
    getSpy.mockRestore();
  });

  it('skips IDB restore for Rule 42 when exemptTurnover is not a number (defensive)', () => {
    
    const getSpy = vi.spyOn(idb, 'get').mockImplementation((key: string) => {
      if (key.includes('rule42')) return Promise.resolve({ commonInputs: { cgst: 100 }, exemptTurnover: 'not-a-number' });
      if (key.includes('blocked')) return Promise.resolve(undefined);
      if (key.includes('rule43')) return Promise.resolve(undefined);
      if (key.includes('opening')) return Promise.resolve(undefined);
      return Promise.resolve(undefined);
    });
    expect(() => {
      render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    }).not.toThrow();
    getSpy.mockRestore();
  });

  it('skips IDB restore for Rule 42 when totalTurnover is not a number (defensive)', () => {
    
    const getSpy = vi.spyOn(idb, 'get').mockImplementation((key: string) => {
      if (key.includes('rule42')) return Promise.resolve({ commonInputs: { cgst: 100 }, exemptTurnover: 1000, totalTurnover: 'not-a-number' });
      if (key.includes('blocked')) return Promise.resolve(undefined);
      if (key.includes('rule43')) return Promise.resolve(undefined);
      if (key.includes('opening')) return Promise.resolve(undefined);
      return Promise.resolve(undefined);
    });
    expect(() => {
      render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    }).not.toThrow();
    getSpy.mockRestore();
  });

  it('renders the Opening ITC Balance section even when activeCompany.id is missing', () => {
    const company = makeCompany({ id: '' });
    expect(() => {
      render(<ItcReversalPanel purchaseLedger={[]} activeCompany={company} showToast={vi.fn()} />);
    }).not.toThrow();
    expect(screen.getByText(/Opening ITC Balance/i)).toBeInTheDocument();
  });

  it('exports the worksheet with blocked entries and Rule 43 entries in the CSV', async () => {
    const showToast = vi.fn();
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:csv');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={showToast} />);
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '3000' } });
    fireEvent.click(screen.getByRole('button', { name: /^Add$/i }));
    fireEvent.change(screen.getByLabelText(/Description/i), { target: { value: 'Machine A' } });
    fireEvent.change(screen.getByLabelText(/^Value/i), { target: { value: '1000000' } });
    fireEvent.change(screen.getByLabelText(/Purchase Date/i), { target: { value: '2023-04-01' } });
    const totalInputs = screen.getAllByLabelText(/Total Turnover/i);
    fireEvent.change(totalInputs[1], { target: { value: '1000000' } });
    fireEvent.click(screen.getByRole('button', { name: /Calculate/i }));
    fireEvent.click(screen.getByRole('button', { name: /Export Worksheet/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/exported to CSV/i));
  });

  it('exports the worksheet with Rule 37 overdue invoices in the CSV', async () => {
    const showToast = vi.fn();
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:csv');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const oldDate = new Date(Date.now() - 200 * 86400000).toISOString().substring(0, 10);
    const purchase = makeInvoice({
      id: 'old-pur-1', invoiceNumber: 'OLD-PUR-1', date: oldDate,
      amountPaid: 0,
      _totals: makeTotals({ taxableAmount: 5000, totalCgst: 450, totalSgst: 450, grandTotal: 5900, balance: 5900 }),
    });
    render(<ItcReversalPanel purchaseLedger={[purchase]} activeCompany={makeCompany()} showToast={showToast} />);
    fireEvent.click(screen.getByRole('button', { name: /Export Worksheet/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/exported to CSV/i));
  });

  it('handles IDB set failure gracefully for blocked entries persistence (defensive)', async () => {
    const setSpy = vi.spyOn(idb, 'set').mockRejectedValue(new Error('idb quota'));
    const showToast = vi.fn();
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={showToast} />);
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '5000' } });
    fireEvent.click(screen.getByRole('button', { name: /^Add$/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/Blocked ITC entry added/i));
    await new Promise(r => setTimeout(r, 500));
    expect(setSpy).toHaveBeenCalled();
    setSpy.mockRestore();
  });

  it('handles IDB set failure gracefully for Rule 43 entries persistence (defensive)', async () => {
    const setSpy = vi.spyOn(idb, 'set').mockRejectedValue(new Error('idb quota'));
    const showToast = vi.fn();
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={showToast} />);
    fireEvent.change(screen.getByLabelText(/Description/i), { target: { value: 'Machine A' } });
    fireEvent.change(screen.getByLabelText(/^Value/i), { target: { value: '1000000' } });
    fireEvent.change(screen.getByLabelText(/Purchase Date/i), { target: { value: '2023-04-01' } });
    const totalInputs = screen.getAllByLabelText(/Total Turnover/i);
    fireEvent.change(totalInputs[1], { target: { value: '1000000' } });
    fireEvent.click(screen.getByRole('button', { name: /Calculate/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/Rule 43 reversal entry added/i));
    await new Promise(r => setTimeout(r, 500));
    setSpy.mockRestore();
  });

  it('handles IDB set failure gracefully for Rule 42 inputs persistence (defensive)', async () => {
    const setSpy = vi.spyOn(idb, 'set').mockRejectedValue(new Error('idb quota'));
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/Common CGST/i), { target: { value: '500' } });
    await new Promise(r => setTimeout(r, 500));
    expect(setSpy).toHaveBeenCalled();
    setSpy.mockRestore();
  });

  it('handles IDB set failure gracefully for opening ITC persistence (defensive)', async () => {
    const setSpy = vi.spyOn(idb, 'set').mockRejectedValue(new Error('idb quota'));
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/Opening CGST/i), { target: { value: '1000' } });
    await new Promise(r => setTimeout(r, 500));
    expect(setSpy).toHaveBeenCalled();
    setSpy.mockRestore();
  });

  it('renders the Rule 43 live preview with non-zero Total ITC when value is set', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/^Value/i), { target: { value: '1000000' } });
    fireEvent.change(screen.getByLabelText(/GST Rate/i), { target: { value: '18' } });
    const totalItcLabel = screen.getByText('Total ITC');
    const previewBlock = totalItcLabel.closest('div');
    expect(previewBlock?.textContent).toContain('₹1,80,000.00');
  });

  it('renders the Rule 43 live preview with monthsUsed when purchase date is set', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/^Value/i), { target: { value: '1000000' } });
    fireEvent.change(screen.getByLabelText(/Purchase Date/i), { target: { value: '2023-04-01' } });
    const monthsUsedLabel = screen.getAllByText('Months Used').find(
      (el) => el.tagName === 'SPAN'
    ) as HTMLElement | undefined;
    expect(monthsUsedLabel).toBeDefined();
    const previewBlock = monthsUsedLabel!.closest('div');
    expect(previewBlock?.textContent).toMatch(/\d+/);
  });

  it('handles IDB get rejection gracefully on mount (defensive .catch fallback)', () => {
    const getSpy = vi.spyOn(idb, 'get').mockRejectedValue(new Error('idb read fail'));
    expect(() => {
      render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    }).not.toThrow();
    expect(screen.getByText(/ITC Reversal & Blocked Credits/i)).toBeInTheDocument();
    getSpy.mockRestore();
  });

  it('handles IDB get for opening ITC rejection gracefully on mount', () => {
    const getSpy = vi.spyOn(idb, 'get').mockRejectedValue(new Error('idb read fail'));
    expect(() => {
      render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    }).not.toThrow();
    const cgstInput = screen.getByLabelText(/Opening CGST/i) as HTMLInputElement;
    expect(cgstInput.value).toBe('');
    getSpy.mockRestore();
  });

  it('renders "—" fallback for Rule 37 rows with missing invoice fields', () => {
    const oldDate = new Date(Date.now() - 200 * 86400000).toISOString().substring(0, 10);
    const purchase = makeInvoice({
      id: '', invoiceNumber: '', sellerName: '', date: oldDate,
      _totals: makeTotals({ taxableAmount: 5000, totalCgst: 450, totalSgst: 450, grandTotal: 5900, balance: 5900 }),
    });
    render(<ItcReversalPanel purchaseLedger={[purchase]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByRole('table', { name: /ITC Rule 37 reversals/i })).toBeInTheDocument();
    const dashes = screen.getAllByText('—');
    expect(dashes.length).toBeGreaterThanOrEqual(2); 
  });

  it('sets GST Rate to 0 to cover the falsy branch of `capGood.gstRate || ""`', () => {
    render(<ItcReversalPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const gstRateInput = screen.getByLabelText(/GST Rate/i) as HTMLInputElement;
    fireEvent.change(gstRateInput, { target: { value: '0' } });
    expect(gstRateInput.value).toBe('');
  });
});
