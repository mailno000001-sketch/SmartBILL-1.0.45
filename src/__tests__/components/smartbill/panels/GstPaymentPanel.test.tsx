import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import GstPaymentPanel from '@/components/smartbill/panels/GstPaymentPanel';
import {
  getSelect,
  getSelectOptions,
  getSelectValue,
  selectOptionByValue,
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

let testCompanyCounter = 0;

function makeCompany(overrides: Partial<Company> = {}): Company {
  testCompanyCounter += 1;
  return {
    id: `c-${testCompanyCounter}`, name: 'Acme', gstNo: '27AAACA1234A1Z5', panNo: '', udyogAadhaar: '',
    address: '123 Business Rd', bankDetails: '', defaultNotes: '', terms: '',
    logo: null, ledger: [], parties: [], products: [], templates: [],
    ...overrides,
  } as unknown as Company;
}

beforeEach(() => {
   
  const db = (globalThis as any).indexedDB;
  if (db && typeof db.deleteDatabase === 'function') {
    try { db.deleteDatabase('SmartBillDB'); } catch {  }
  }
});

afterEach(() => {
  vi.restoreAllMocks();
});

async function settleIdbLoad(): Promise<void> {
  await act(async () => {
    await new Promise(r => setTimeout(r, 10));
  });
}

function currentPeriodKey(): string {
  const now = new Date();
  const day = now.getDate();
  let m = now.getMonth();
  let y = now.getFullYear();
  if (day <= 20) {
    m = m - 1;
    if (m < 0) { m = 11; y = y - 1; }
  }
  return `${y}-${String(m + 1).padStart(2, '0')}`;
}

describe('GstPaymentPanel — rendering', () => {
  it('renders the panel heading + "Record Payment" button', () => {
    render(<GstPaymentPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText('GST Payments')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Record Payment/i })).toBeInTheDocument();
  });

  it('renders the period filter with the current period key', () => {
    const period = currentPeriodKey();
    render(<GstPaymentPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText(period)).toBeInTheDocument();
  });

  it('renders the 5 dashboard summary cards (Output Tax, ITC Used, Net Payable, Tax Paid, Balance)', () => {
    const period = currentPeriodKey();
    const sales = [
      makeInvoice({
        id: 's1', transactionType: 'sale', date: `${period}-10`,
        _totals: makeTotals({ taxableAmount: 10000, totalCgst: 900, totalSgst: 900, grandTotal: 11800, balance: 11800 }),
      }),
    ];
    render(<GstPaymentPanel salesLedger={sales} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText(new RegExp(`Output Tax \\(${period}\\)`))).toBeInTheDocument();
    expect(screen.getByText(new RegExp(`ITC Used \\(${period}\\)`))).toBeInTheDocument();
    expect(screen.getByText(new RegExp(`Net Payable \\(${period}\\)`))).toBeInTheDocument();
    expect(screen.getByText(new RegExp(`Tax Paid \\(${period}\\)`))).toBeInTheDocument();
    expect(screen.getByText(new RegExp(`Balance \\(${period}\\)`))).toBeInTheDocument();
  });
});

describe('GstPaymentPanel — payment calculation (output − ITC = net payable)', () => {
  it('computes Net Payable = Output Tax − ITC Used (per tax head, floored at 0)', () => {
    const period = currentPeriodKey();
    const sales = [
      makeInvoice({
        id: 's1', transactionType: 'sale', date: `${period}-10`,
        _totals: makeTotals({ taxableAmount: 10000, totalCgst: 900, totalSgst: 900, totalIgst: 0, grandTotal: 11800, balance: 11800 }),
      }),
    ];
    const purchases = [
      makeInvoice({
        id: 'p1', transactionType: 'purchase', date: `${period}-05`,
        _totals: makeTotals({ taxableAmount: 5000, totalCgst: 450, totalSgst: 450, totalIgst: 0, grandTotal: 5900, balance: 5900 }),
      }),
    ];
    const { container } = render(<GstPaymentPanel salesLedger={sales} purchaseLedger={purchases} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(container.textContent).toContain('900.00');
  });

  it('clamps Net Payable to 0 when ITC exceeds Output Tax (per head)', () => {
    const period = currentPeriodKey();
    const sales = [
      makeInvoice({
        id: 's1', transactionType: 'sale', date: `${period}-10`,
        _totals: makeTotals({ taxableAmount: 1000, totalCgst: 90, totalSgst: 90, totalIgst: 0, grandTotal: 1180, balance: 1180 }),
      }),
    ];
    const purchases = [
      makeInvoice({
        id: 'p1', transactionType: 'purchase', date: `${period}-05`,
        _totals: makeTotals({ taxableAmount: 10000, totalCgst: 900, totalSgst: 900, totalIgst: 0, grandTotal: 11800, balance: 11800 }),
      }),
    ];
    const { container } = render(<GstPaymentPanel salesLedger={sales} purchaseLedger={purchases} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(container.textContent).toContain('0.00');
  });

  it('includes IGST in inter-state sales (output tax)', () => {
    const period = currentPeriodKey();
    const sales = [
      makeInvoice({
        id: 's1', transactionType: 'sale', date: `${period}-10`,
        _totals: makeTotals({ taxableAmount: 10000, totalCgst: 0, totalSgst: 0, totalIgst: 1800, grandTotal: 11800, balance: 11800 }),
      }),
    ];
    const { container } = render(<GstPaymentPanel salesLedger={sales} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(container.textContent).toContain('1,800.00');
  });

  it('subtracts credit notes from output tax (negative sign)', () => {
    const period = currentPeriodKey();
    const sales = [
      makeInvoice({
        id: 's1', transactionType: 'sale', date: `${period}-10`,
        _totals: makeTotals({ taxableAmount: 10000, totalCgst: 900, totalSgst: 900, grandTotal: 11800, balance: 11800 }),
      }),
      makeInvoice({
        id: 'cn1', transactionType: 'credit_note', date: `${period}-15`,
        _totals: makeTotals({ taxableAmount: 1000, totalCgst: 90, totalSgst: 90, grandTotal: 1180, balance: 1180 }),
      }),
    ];
    const { container } = render(<GstPaymentPanel salesLedger={sales} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(container.textContent).toContain('1,620.00');
  });

  it('excludes invoices outside the current period from output tax', () => {
    const period = currentPeriodKey();
    const sales = [
      makeInvoice({
        id: 's1', transactionType: 'sale', date: `${period}-10`,
        _totals: makeTotals({ taxableAmount: 10000, totalCgst: 900, totalSgst: 900, grandTotal: 11800, balance: 11800 }),
      }),
      makeInvoice({
        id: 'old1', transactionType: 'sale', date: '2020-01-10',
        _totals: makeTotals({ taxableAmount: 99999, totalCgst: 9999, totalSgst: 9999, grandTotal: 119997, balance: 119997 }),
      }),
    ];
    const { container } = render(<GstPaymentPanel salesLedger={sales} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(container.textContent).toContain('1,800.00');
    expect(container.textContent).not.toContain('19,998.00');
  });
});

describe('GstPaymentPanel — interest calculation', () => {
  function renderAndSetDates(dueDate: string, actualDate: string) {
    const utils = render(<GstPaymentPanel
      salesLedger={[makeInvoice({
        id: 's1', transactionType: 'sale', date: `${currentPeriodKey()}-10`,
        _totals: makeTotals({ taxableAmount: 10000, totalCgst: 900, totalSgst: 900, grandTotal: 11800, balance: 11800 }),
      })]}
      purchaseLedger={[]}
      activeCompany={makeCompany()}
      showToast={vi.fn()}
    />);
    fireEvent.change(utils.container.querySelector('#gstp-filingDueDate') as HTMLInputElement, { target: { value: dueDate } });
    fireEvent.change(utils.container.querySelector('#gstp-actualFilingDate') as HTMLInputElement, { target: { value: actualDate } });
    return utils;
  }

  it('renders the interest calculator with due-date + actual-filing-date inputs', () => {
    render(<GstPaymentPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText(/Interest Calculator/i)).toBeInTheDocument();
    expect(document.getElementById('gstp-filingDueDate')).not.toBeNull();
    expect(document.getElementById('gstp-actualFilingDate')).not.toBeNull();
  });

  it('shows "No interest applicable" when actual ≤ due date', () => {
    renderAndSetDates('2025-04-20', '2025-04-15');
    expect(screen.getByText(/No interest applicable/i)).toBeInTheDocument();
  });

  it('shows the interest amount (18% p.a.) when actual > due date', () => {
    const { container } = renderAndSetDates('2025-04-20', '2025-05-20'); 
    expect(container.textContent).toContain('26.64');
  });

  it('renders the "Enter both dates" prompt when only one date is set', () => {
    render(<GstPaymentPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    fireEvent.change(document.getElementById('gstp-filingDueDate') as HTMLInputElement, { target: { value: '2025-04-20' } });
    expect(screen.getAllByText(/Enter both dates to compute/i).length).toBeGreaterThan(0);
  });
});

describe('GstPaymentPanel — late fee (Section 47 + Notification 19/2021-CT)', () => {
  function renderForLateFee(taxAmount: number, isNilReturn: boolean, daysLate: number, interStateOutput = false) {
    const period = currentPeriodKey();
    const sales = taxAmount > 0 ? [makeInvoice({
      id: 's1', transactionType: 'sale', date: `${period}-10`,
      _totals: makeTotals({
        taxableAmount: 10000,
        totalCgst: interStateOutput ? 0 : taxAmount / 2,
        totalSgst: interStateOutput ? 0 : taxAmount / 2,
        totalIgst: interStateOutput ? taxAmount : 0,
        grandTotal: 10000 + taxAmount, balance: 10000 + taxAmount,
      }),
    })] : [];
    const utils = render(<GstPaymentPanel
      salesLedger={sales}
      purchaseLedger={[]}
      activeCompany={makeCompany()}
      showToast={vi.fn()}
    />);
    const due = new Date(Date.now() - (daysLate + 1) * 86400000);
    const actual = new Date(Date.now() - 1 * 86400000);
    fireEvent.change(utils.container.querySelector('#gstp-filingDueDate') as HTMLInputElement, {
      target: { value: due.toISOString().substring(0, 10) },
    });
    fireEvent.change(utils.container.querySelector('#gstp-actualFilingDate') as HTMLInputElement, {
      target: { value: actual.toISOString().substring(0, 10) },
    });
    if (isNilReturn) {
      const nilLabel = Array.from(utils.container.querySelectorAll('label'))
        .find(l => /Nil Return/i.test(l.textContent || ''));
      fireEvent.click(nilLabel!.querySelector('input')!);
    }
    return utils;
  }

  it('renders the late fee calculator with the nil-return toggle (NO inter-state option — fee is never IGST)', () => {
    render(<GstPaymentPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText(/Late Fee Calculator/i)).toBeInTheDocument();
    const labels = Array.from(document.querySelectorAll('label'));
    expect(labels.some(l => /Nil Return/i.test(l.textContent || ''))).toBe(true);
    expect(labels.some(l => /Inter-state/i.test(l.textContent || ''))).toBe(false);
  });

  it('charges ₹10/day per Act for a NIL return below the cap (4 days nil = ₹40/Act, ₹80 combined) — QA-D6 1.0.22', () => {
    const { container } = renderForLateFee(0, true, 4);
    expect(container.textContent).toContain('40.00');
    expect(container.textContent).toContain('80.00');
  });

  it('caps the nil-return late fee at ₹250 per Act (₹500 combined) — Notification 19/2021-CT', () => {
    const { container } = renderForLateFee(0, true, 100);
    expect(container.textContent).toContain('250.00');
    expect(container.textContent).toContain('500.00');
  });

  it('applies the ₹2,500/Act default middle-tier cap for non-nil returns (prev-FY turnover unknown)', () => {
    const { container } = renderForLateFee(10000, false, 200);
    expect(container.textContent).toContain('2,500.00');
  });

  it('never charges the late fee as IGST — inter-state (IGST-only) output still pays CGST+SGST late fee', () => {
    const { container } = renderForLateFee(1800, false, 4, true);
    expect(container.textContent).not.toContain('IGST Late Fee');
    expect(container.textContent).toContain('SGST Late Fee');
    expect(container.textContent).toContain('CGST Late Fee');
  });
});

describe('GstPaymentPanel — payment challan modal', () => {
  it('opens the challan modal when "Record Payment" is clicked', () => {
    render(<GstPaymentPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Record Payment/i }));
    expect(screen.getByRole('heading', { name: /Record Payment Challan/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/Challan No/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Amount/i)).toBeInTheDocument();
  });

  it('rejects an empty challan number', () => {
    const showToast = vi.fn();
    render(<GstPaymentPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={showToast} />);
    fireEvent.click(screen.getByRole('button', { name: /Record Payment/i }));
    fireEvent.click(screen.getByRole('button', { name: /Save/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/Challan number is required/i), 'error');
  });

  it('rejects a non-positive amount', () => {
    const showToast = vi.fn();
    render(<GstPaymentPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={showToast} />);
    fireEvent.click(screen.getByRole('button', { name: /Record Payment/i }));
    fireEvent.change(screen.getByLabelText(/Challan No/i), { target: { value: 'CH-001' } });
    fireEvent.click(screen.getByRole('button', { name: /Save/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/Amount must be greater than zero/i), 'error');
  });

  it('rejects an invalid CPIN (must be 14-digit numeric)', () => {
    const showToast = vi.fn();
    render(<GstPaymentPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={showToast} />);
    fireEvent.click(screen.getByRole('button', { name: /Record Payment/i }));
    fireEvent.change(screen.getByLabelText(/Challan No/i), { target: { value: 'CH-001' } });
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '1000' } });
    fireEvent.change(screen.getByLabelText(/CPIN/i), { target: { value: '12345' } }); 
    fireEvent.click(screen.getByRole('button', { name: /Save/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/14-digit numeric/i), 'error');
  });
});

describe('GstPaymentPanel — challan modal fields + close interactions', () => {
  it('Tax Head dropdown contains all 4 tax heads (CGST, SGST, IGST, CESS)', async () => {
    render(<GstPaymentPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Payment/i }));
    const taxHeadSelect = getSelect('Tax Head');
    const values = getSelectOptions(taxHeadSelect).map(o => o.value);
    expect(values).toEqual(['CGST', 'SGST', 'IGST', 'CESS']);
  });

  it('opens the modal with default values (today date, CGST head, current period)', async () => {
    const period = currentPeriodKey();
    render(<GstPaymentPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Payment/i }));
    const taxHeadSelect = getSelect('Tax Head');
    expect(getSelectValue(taxHeadSelect)).toBe('CGST');
    const modalDate = screen.getByLabelText('Date', { selector: 'input' }) as HTMLInputElement;
    expect(modalDate.value).toMatch(/^\d{2}\/\d{2}\/\d{4}$/);
    const filingPeriodInput = screen.getByLabelText('Filing Period (YYYY-MM)') as HTMLInputElement;
    expect(filingPeriodInput.value).toBe(period);
  });

  it('GSTIN input uppercases the typed value', async () => {
    render(<GstPaymentPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Payment/i }));
    const gstinInput = screen.getByLabelText(/GSTIN/i) as HTMLInputElement;
    fireEvent.change(gstinInput, { target: { value: '27abcd1234e1z5' } });
    expect(gstinInput.value).toBe('27ABCD1234E1Z5');
  });

  it('closes the modal on Cancel button', async () => {
    render(<GstPaymentPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Payment/i }));
    fireEvent.click(screen.getByRole('button', { name: /^Cancel$/i }));
    expect(screen.queryByRole('heading', { name: /Record Payment Challan/i })).not.toBeInTheDocument();
  });

  it('closes the modal on close (×) button', async () => {
    render(<GstPaymentPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Payment/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('heading', { name: /Record Payment Challan/i })).not.toBeInTheDocument();
  });

  it('closes the modal on Escape key', async () => {
    render(<GstPaymentPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Payment/i }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('heading', { name: /Record Payment Challan/i })).not.toBeInTheDocument();
  });

  it('closes the modal on backdrop click', async () => {
    render(<GstPaymentPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Payment/i }));
    const dialog = screen.getByRole('dialog');
    fireEvent.click(dialog); 
    expect(screen.queryByRole('heading', { name: /Record Payment Challan/i })).not.toBeInTheDocument();
  });

  it('does not close the modal when clicking inside the panel (stopPropagation)', async () => {
    render(<GstPaymentPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Payment/i }));
    fireEvent.click(screen.getByLabelText(/Challan No/i));
    expect(screen.getByRole('heading', { name: /Record Payment Challan/i })).toBeInTheDocument();
  });

  it('amount input is a number field with step 0.01', async () => {
    render(<GstPaymentPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Payment/i }));
    const amountInput = screen.getByLabelText(/Amount/i) as HTMLInputElement;
    expect(amountInput.type).toBe('number');
    expect(amountInput.step).toBe('0.01');
  });

  it('filingPeriod input is a month-type input', async () => {
    render(<GstPaymentPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Payment/i }));
    const filingPeriodInput = screen.getByLabelText('Filing Period (YYYY-MM)') as HTMLInputElement;
    expect(filingPeriodInput.type).toBe('month');
  });
});

describe('GstPaymentPanel — challan save + edit + delete flows', () => {
  async function createChallan(label: string, amount: string, taxHead: string = 'CGST') {
    const showToast = vi.fn();
    render(<GstPaymentPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={showToast} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Payment/i }));
    fireEvent.change(screen.getByLabelText(/Challan No/i), { target: { value: label } });
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: amount } });
    selectOptionByValue(getSelect('Tax Head'), taxHead);
    fireEvent.click(screen.getByRole('button', { name: /Save/i }));
    return { showToast };
  }

  it('creates a new challan and shows a success toast', async () => {
    const { showToast } = await createChallan('CHL-001', '5000');
    expect(showToast).toHaveBeenCalledWith('Payment challan recorded.', 'success');
  });

  it('renders the saved challan in the Payment History table', async () => {
    await createChallan('CHL-001', '5000');
    expect(await screen.findByText('CHL-001')).toBeInTheDocument();
  });

  it('shows the challan\'s tax head badge in the history table', async () => {
    await createChallan('CHL-001', '5000', 'CESS');
    await waitFor(() => {
      const matches = screen.getAllByText('CESS');
      expect(matches.length).toBeGreaterThanOrEqual(2);
    });
  });

  it('shows the challan count next to the Payment History header', async () => {
    await createChallan('CHL-001', '5000');
    expect(await screen.findByText(/1 challans/i)).toBeInTheDocument();
  });

  it('opens the Edit modal pre-filled with the existing challan', async () => {
    await createChallan('CHL-001', '5000');
    const editBtn = await screen.findByRole('button', { name: /^Edit$/i });
    fireEvent.click(editBtn);
    expect(screen.getByRole('heading', { name: /Edit Payment Challan/i })).toBeInTheDocument();
    expect((screen.getByLabelText(/Challan No/i) as HTMLInputElement).value).toBe('CHL-001');
    expect((screen.getByLabelText(/Amount/i) as HTMLInputElement).value).toBe('5000');
  });

  it('saves the edited challan with an updated toast message', async () => {
    const { showToast } = await createChallan('CHL-001', '5000');
    const editBtn = await screen.findByRole('button', { name: /^Edit$/i });
    fireEvent.click(editBtn);
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '6000' } });
    fireEvent.click(screen.getByRole('button', { name: /Save/i }));
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith('Payment challan updated.');
    });
  });

  it('deletes a challan + shows delete toast with undo option', async () => {
    const { showToast } = await createChallan('CHL-001', '5000');
    const deleteBtn = await screen.findByRole('button', { name: /^Delete$/i });
    fireEvent.click(deleteBtn);
    expect(showToast).toHaveBeenCalledWith('Payment challan deleted.', 'success', expect.objectContaining({ undoLabel: 'Undo' }));
  });

  it('Undo restores the deleted challan to the history table', async () => {
    const { showToast } = await createChallan('CHL-001', '5000');
    await screen.findByText('CHL-001');
    const deleteBtn = screen.getByRole('button', { name: /^Delete$/i });
    fireEvent.click(deleteBtn);
    const undoOpts = showToast.mock.calls.find(c => c[0] === 'Payment challan deleted.')?.[2];
    expect(undoOpts?.undoAction).toBeDefined();
    await act(async () => {
      undoOpts!.undoAction!();
    });
    expect(await screen.findByText('CHL-001')).toBeInTheDocument();
  });

  it('accepts a valid 14-digit CPIN on save (no error toast)', async () => {
    const showToast = vi.fn();
    render(<GstPaymentPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={showToast} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Payment/i }));
    fireEvent.change(screen.getByLabelText(/Challan No/i), { target: { value: 'CHL-001' } });
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '5000' } });
    fireEvent.change(screen.getByLabelText(/CPIN/i), { target: { value: '12345678901234' } });
    fireEvent.click(screen.getByRole('button', { name: /Save/i }));
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith('Payment challan recorded.', 'success');
    });
  });
});

describe('GstPaymentPanel — audit logAction callback', () => {
  it('calls logAction with CREATE on challan creation', async () => {
    const logAction = vi.fn();
    render(<GstPaymentPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} logAction={logAction} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Payment/i }));
    fireEvent.change(screen.getByLabelText(/Challan No/i), { target: { value: 'CHL-001' } });
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '5000' } });
    fireEvent.click(screen.getByRole('button', { name: /Save/i }));
    await waitFor(() => {
      expect(logAction).toHaveBeenCalledWith('CREATE', 'GST-CHALLAN', expect.any(String), expect.stringContaining('CHL-001'), expect.stringContaining('CGST'));
    });
  });

  it('calls logAction with UPDATE on challan edit', async () => {
    const logAction = vi.fn();
    render(<GstPaymentPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} logAction={logAction} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Payment/i }));
    fireEvent.change(screen.getByLabelText(/Challan No/i), { target: { value: 'CHL-001' } });
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '5000' } });
    fireEvent.click(screen.getByRole('button', { name: /Save/i }));
    const editBtn = await screen.findByRole('button', { name: /^Edit$/i });
    fireEvent.click(editBtn);
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '6000' } });
    fireEvent.click(screen.getByRole('button', { name: /Save/i }));
    await waitFor(() => {
      expect(logAction).toHaveBeenCalledWith('UPDATE', 'GST-CHALLAN', expect.any(String), expect.stringContaining('CHL-001'), expect.any(String));
    });
  });

  it('calls logAction with DELETE on challan deletion', async () => {
    const logAction = vi.fn();
    render(<GstPaymentPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} logAction={logAction} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Payment/i }));
    fireEvent.change(screen.getByLabelText(/Challan No/i), { target: { value: 'CHL-001' } });
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '5000' } });
    fireEvent.click(screen.getByRole('button', { name: /Save/i }));
    const deleteBtn = await screen.findByRole('button', { name: /^Delete$/i });
    fireEvent.click(deleteBtn);
    await waitFor(() => {
      expect(logAction).toHaveBeenCalledWith('DELETE', 'GST-CHALLAN', expect.any(String), expect.stringContaining('CHL-001'), expect.any(String));
    });
  });

  it('calls logAction with EXPORT on CSV export', async () => {
    const logAction = vi.fn();
    const clickSpy = vi.fn();
    const origClick = HTMLElement.prototype.click;
    HTMLElement.prototype.click = clickSpy;
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fake');
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    try {
      render(<GstPaymentPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} logAction={logAction} />);
      await settleIdbLoad();
      fireEvent.click(screen.getByRole('button', { name: /Record Payment/i }));
      fireEvent.change(screen.getByLabelText(/Challan No/i), { target: { value: 'CHL-001' } });
      fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '5000' } });
      fireEvent.click(screen.getByRole('button', { name: /Save/i }));
      await screen.findByText('CHL-001');
      fireEvent.click(screen.getByRole('button', { name: /Export CSV/i }));
      await waitFor(() => {
        expect(logAction).toHaveBeenCalledWith('EXPORT', 'GST-PAYMENTS', expect.any(String), expect.stringContaining('CSV exported'), expect.any(String));
      });
    } finally {
      HTMLElement.prototype.click = origClick;
      urlSpy.mockRestore();
      revokeSpy.mockRestore();
    }
  });
});

describe('GstPaymentPanel — Export CSV button state', () => {
  it('Export CSV is disabled when no payments exist', () => {
    render(<GstPaymentPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByRole('button', { name: /Export CSV/i })).toBeDisabled();
  });

  it('Export CSV is enabled when at least one payment exists', async () => {
    render(<GstPaymentPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Payment/i }));
    fireEvent.change(screen.getByLabelText(/Challan No/i), { target: { value: 'CHL-001' } });
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '5000' } });
    fireEvent.click(screen.getByRole('button', { name: /Save/i }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Export CSV/i })).not.toBeDisabled();
    });
  });

  it('Export CSV triggers a download + success toast when payments exist', async () => {
    const showToast = vi.fn();
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fake');
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const clickSpy = vi.fn();
    const origClick = HTMLElement.prototype.click;
    HTMLElement.prototype.click = clickSpy;
    try {
      render(<GstPaymentPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={showToast} />);
      await settleIdbLoad();
      fireEvent.click(screen.getByRole('button', { name: /Record Payment/i }));
      fireEvent.change(screen.getByLabelText(/Challan No/i), { target: { value: 'CHL-001' } });
      fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '5000' } });
      fireEvent.click(screen.getByRole('button', { name: /Save/i }));
      await screen.findByText('CHL-001');
      fireEvent.click(screen.getByRole('button', { name: /Export CSV/i }));
      await waitFor(() => {
        expect(showToast).toHaveBeenCalledWith('GST payment register exported to CSV.');
      });
      expect(urlSpy).toHaveBeenCalledTimes(1);
      expect(clickSpy).toHaveBeenCalledTimes(1);
      expect(revokeSpy).toHaveBeenCalledWith('blob:fake');
    } finally {
      HTMLElement.prototype.click = origClick;
      urlSpy.mockRestore();
      revokeSpy.mockRestore();
    }
  });
});

describe('GstPaymentPanel — empty state', () => {
  it('shows the empty-state message + "Record First Payment" button when no payments exist', () => {
    render(<GstPaymentPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText(/No payment challans recorded/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Record First Payment/i })).toBeInTheDocument();
  });

  it('clicking "Record First Payment" opens the modal', async () => {
    render(<GstPaymentPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record First Payment/i }));
    expect(screen.getByRole('heading', { name: /Record Payment Challan/i })).toBeInTheDocument();
  });
});

describe('GstPaymentPanel — period filter', () => {
  it('renders 7 year options (current year + 6 prior)', () => {
    render(<GstPaymentPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const yearSelect = getSelect('Filing Period — Year');
    const yearOptions = getSelectOptions(yearSelect);
    expect(yearOptions.length).toBe(7);
    const currentYear = new Date().getFullYear();
    const expected = Array.from({ length: 7 }, (_, i) => String(currentYear - i));
    const actual = yearOptions.map(o => o.value);
    expect(actual).toEqual(expected);
  });

  it('renders 12 month options (Jan-Dec)', () => {
    render(<GstPaymentPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const monthSelect = getSelect('Month');
    expect(getSelectOptions(monthSelect).length).toBe(12);
  });

  it('changing the year updates the displayed period key', () => {
    render(<GstPaymentPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const yearSelect = getSelect('Filing Period — Year');
    const targetYear = String(new Date().getFullYear() - 1);
    selectOptionByValue(yearSelect, targetYear);
    const period = `${targetYear}-${currentPeriodKey().substring(5, 7)}`;
    expect(screen.getByText(period)).toBeInTheDocument();
  });

  it('changing the month updates the displayed period key', () => {
    render(<GstPaymentPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const monthSelect = getSelect('Month');
    selectOptionByValue(monthSelect, '03');
    const year = currentPeriodKey().substring(0, 4);
    expect(screen.getByText(`${year}-03`)).toBeInTheDocument();
  });
});

describe('GstPaymentPanel — excess ITC + per-head breakdown', () => {
  it('renders the Excess ITC card when ITC exceeds output tax by > ₹1', () => {
    const period = currentPeriodKey();
    const sales = [
      makeInvoice({
        id: 's1', transactionType: 'sale', date: `${period}-10`,
        _totals: makeTotals({ taxableAmount: 1000, totalCgst: 90, totalSgst: 90, grandTotal: 1180, balance: 1180 }),
      }),
    ];
    const purchases = [
      makeInvoice({
        id: 'p1', transactionType: 'purchase', date: `${period}-05`,
        _totals: makeTotals({ taxableAmount: 10000, totalCgst: 900, totalSgst: 900, grandTotal: 11800, balance: 11800 }),
      }),
    ];
    render(<GstPaymentPanel salesLedger={sales} purchaseLedger={purchases} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText(/Excess ITC — Refund Due \/ Carry Forward/i)).toBeInTheDocument();
  });

  it('does NOT render the Excess ITC card when ITC ≤ output tax', () => {
    const period = currentPeriodKey();
    const sales = [
      makeInvoice({
        id: 's1', transactionType: 'sale', date: `${period}-10`,
        _totals: makeTotals({ taxableAmount: 10000, totalCgst: 900, totalSgst: 900, grandTotal: 11800, balance: 11800 }),
      }),
    ];
    render(<GstPaymentPanel salesLedger={sales} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.queryByText(/Excess ITC — Refund Due \/ Carry Forward/i)).not.toBeInTheDocument();
  });

  it('renders the per-head breakdown table with all 4 tax heads + TOTAL row', () => {
    render(<GstPaymentPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText('Per-Head Tax Breakdown')).toBeInTheDocument();
    expect(screen.getByText('CGST')).toBeInTheDocument();
    expect(screen.getByText('SGST')).toBeInTheDocument();
    expect(screen.getByText('IGST')).toBeInTheDocument();
    expect(screen.getByText('CESS')).toBeInTheDocument();
    expect(screen.getByText('TOTAL')).toBeInTheDocument();
  });

  it('purchase debit notes reduce the carried-forward ITC (900 − 90 = 810 per head)', () => {
    const period = currentPeriodKey();
    const purchases = [
      makeInvoice({
        id: 'p1', transactionType: 'purchase', date: `${period}-05`,
        _totals: makeTotals({ taxableAmount: 10000, totalCgst: 900, totalSgst: 900, grandTotal: 11800, balance: 11800 }),
      }),
      makeInvoice({
        id: 'pd1', transactionType: 'purchase_debit_note', date: `${period}-06`,
        _totals: makeTotals({ taxableAmount: 1000, totalCgst: 90, totalSgst: 90, grandTotal: 1180, balance: 1180 }),
      }),
    ];
    const { container } = render(<GstPaymentPanel salesLedger={[]} purchaseLedger={purchases} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(container.textContent).toContain('810.00');
    expect(container.textContent).not.toContain('900.00');
  });

  it('excludes sales-side debit_note transactions from purchase ITC (defensive filter)', () => {
    const period = currentPeriodKey();
    const purchases = [
      makeInvoice({
        id: 'p1', transactionType: 'purchase', date: `${period}-05`,
        _totals: makeTotals({ taxableAmount: 10000, totalCgst: 900, totalSgst: 900, grandTotal: 11800, balance: 11800 }),
      }),
      makeInvoice({
        id: 'pd1', transactionType: 'debit_note', date: `${period}-06`,
        _totals: makeTotals({ taxableAmount: 5000, totalCgst: 500, totalSgst: 500, grandTotal: 6000, balance: 6000 }),
      }),
    ];
    const { container } = render(<GstPaymentPanel salesLedger={[]} purchaseLedger={purchases} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(container.textContent).toContain('900.00');
    expect(container.textContent).not.toContain('1,000.00');
  });

  it('adds sales-side debit_note to output tax (positive sign)', () => {
    const period = currentPeriodKey();
    const sales = [
      makeInvoice({
        id: 's1', transactionType: 'sale', date: `${period}-10`,
        _totals: makeTotals({ taxableAmount: 10000, totalCgst: 900, totalSgst: 900, grandTotal: 11800, balance: 11800 }),
      }),
      makeInvoice({
        id: 'dn1', transactionType: 'debit_note', date: `${period}-12`,
        _totals: makeTotals({ taxableAmount: 2000, totalCgst: 180, totalSgst: 180, grandTotal: 2360, balance: 2360 }),
      }),
    ];
    const { container } = render(<GstPaymentPanel salesLedger={sales} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(container.textContent).toContain('2,160.00');
  });

  it('includes CESS in output tax + ITC totals', () => {
    const period = currentPeriodKey();
    const sales = [
      makeInvoice({
        id: 's1', transactionType: 'sale', date: `${period}-10`,
        _totals: makeTotals({ taxableAmount: 1000, totalCgst: 0, totalSgst: 0, totalIgst: 0, totalCess: 100, grandTotal: 1100, balance: 1100 }),
      }),
    ];
    const { container } = render(<GstPaymentPanel salesLedger={sales} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(container.textContent).toContain('100.00');
  });
});

describe('GstPaymentPanel — late fee additional tiers + total payable summary', () => {
  function renderForLateFee(taxAmount: number, isNilReturn: boolean, daysLate: number, interStateOutput = false) {
    const period = currentPeriodKey();
    const sales = taxAmount > 0 ? [makeInvoice({
      id: 's1', transactionType: 'sale', date: `${period}-10`,
      _totals: makeTotals({
        taxableAmount: 10000,
        totalCgst: interStateOutput ? 0 : taxAmount / 2,
        totalSgst: interStateOutput ? 0 : taxAmount / 2,
        totalIgst: interStateOutput ? taxAmount : 0,
        grandTotal: 10000 + taxAmount, balance: 10000 + taxAmount,
      }),
    })] : [];
    const utils = render(<GstPaymentPanel
      salesLedger={sales}
      purchaseLedger={[]}
      activeCompany={makeCompany()}
      showToast={vi.fn()}
    />);
    const due = new Date(Date.now() - (daysLate + 1) * 86400000);
    const actual = new Date(Date.now() - 1 * 86400000);
    fireEvent.change(utils.container.querySelector('#gstp-filingDueDate') as HTMLInputElement, {
      target: { value: due.toISOString().substring(0, 10) },
    });
    fireEvent.change(utils.container.querySelector('#gstp-actualFilingDate') as HTMLInputElement, {
      target: { value: actual.toISOString().substring(0, 10) },
    });
    if (isNilReturn) {
      const nilLabel = Array.from(utils.container.querySelectorAll('label'))
        .find(l => /Nil Return/i.test(l.textContent || ''));
      fireEvent.click(nilLabel!.querySelector('input')!);
    }
    return utils;
  }

  it('caps even a ₹2cr-tax return at the ₹2,500/Act default tier (prev-FY turnover unknown)', () => {
    const { container } = renderForLateFee(2_00_00_000, false, 200, false);
    expect(container.textContent).toContain('2,500.00');
    expect(container.textContent).toContain('5,000.00');
  });

  it('renders the "Total Payable Summary" card when daysLate > 0', () => {
    const { container } = renderForLateFee(1000, false, 10, false);
    expect(container.textContent).toContain('Total Payable Summary (Net Tax + Interest + Late Fee)');
    expect(container.textContent).toContain('Grand Total Payable');
  });

  it('does NOT render the "Total Payable Summary" card when daysLate = 0', () => {
    const period = currentPeriodKey();
    const sales = [makeInvoice({
      id: 's1', transactionType: 'sale', date: `${period}-10`,
      _totals: makeTotals({ taxableAmount: 10000, totalCgst: 900, totalSgst: 900, grandTotal: 11800, balance: 11800 }),
    })];
    const { container } = render(<GstPaymentPanel salesLedger={sales} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const due = new Date(Date.now() - 5 * 86400000).toISOString().substring(0, 10);
    fireEvent.change(container.querySelector('#gstp-filingDueDate') as HTMLInputElement, { target: { value: due } });
    fireEvent.change(container.querySelector('#gstp-actualFilingDate') as HTMLInputElement, { target: { value: due } });
    expect(container.textContent).not.toContain('Total Payable Summary');
  });

  it('explains the Notification 19/2021-CT cap schedule in the late-fee card', () => {
    const { container } = renderForLateFee(0, true, 100, false);
    expect(container.textContent).toContain('Notification 19/2021-CT');
  });

  it('nil-return late fee shows the ₹10/Act rate — QA-D6 1.0.22', () => {
    const { container } = renderForLateFee(0, true, 5, false);
    expect(container.textContent).toContain('₹10/Act');
  });

  it('non-nil late fee shows ₹50/day rate', () => {
    const { container } = renderForLateFee(500, false, 5, false);
    expect(container.textContent).toContain('₹50');
  });

  it('intra-state late fee splits CGST + SGST (no IGST row)', () => {
    const { container } = renderForLateFee(500, false, 5, false);
    expect(container.textContent).toContain('CGST Late Fee');
    expect(container.textContent).toContain('SGST Late Fee');
  });

  it('inter-state (IGST-only) output still splits the late fee CGST + SGST (no IGST row)', () => {
    const { container } = renderForLateFee(500, false, 5, true);
    expect(container.textContent).not.toContain('IGST Late Fee');
    expect(container.textContent).toContain('CGST Late Fee');
    expect(container.textContent).toContain('SGST Late Fee');
  });

  it('renders "No late fee" message when filed on or before the due date', () => {
    const period = currentPeriodKey();
    const sales = [makeInvoice({
      id: 's1', transactionType: 'sale', date: `${period}-10`,
      _totals: makeTotals({ taxableAmount: 10000, totalCgst: 900, totalSgst: 900, grandTotal: 11800, balance: 11800 }),
    })];
    const { container } = render(<GstPaymentPanel salesLedger={sales} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    fireEvent.change(container.querySelector('#gstp-filingDueDate') as HTMLInputElement, { target: { value: '2025-04-20' } });
    fireEvent.change(container.querySelector('#gstp-actualFilingDate') as HTMLInputElement, { target: { value: '2025-04-15' } });
    expect(screen.getAllByText(/No late fee/i).length).toBeGreaterThan(0);
  });

  it('renders "Enter both dates" prompt for late fee when only one date is set', () => {
    const { container } = render(<GstPaymentPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    fireEvent.change(container.querySelector('#gstp-filingDueDate') as HTMLInputElement, { target: { value: '2025-04-20' } });
    expect(screen.getAllByText(/Enter both dates to compute/i).length).toBeGreaterThanOrEqual(2);
  });

  it('computes 0 days late when dates are invalid', () => {
    const { container } = render(<GstPaymentPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    fireEvent.change(container.querySelector('#gstp-filingDueDate') as HTMLInputElement, { target: { value: 'not-a-date' } });
    fireEvent.change(container.querySelector('#gstp-actualFilingDate') as HTMLInputElement, { target: { value: 'also-not-a-date' } });
    expect(container.textContent).not.toContain('Total Payable Summary');
  });
});

describe('GstPaymentPanel — IDB persistence', () => {
  it('loads challans from IDB on mount (keyed by company id)', async () => {
    const company = makeCompany();
    const persistedChallans = [{
      id: 'existing-1', challanNo: 'CHL-EXISTING', cpin: '', date: '2025-04-10', amount: 7500,
      taxHead: 'CGST' as const, notes: '', createdAt: Date.now(), filingPeriod: '2025-04', gstin: '',
    }];
    const getSpy = vi.spyOn(idb, 'get').mockResolvedValueOnce(persistedChallans as never);
    render(<GstPaymentPanel salesLedger={[]} purchaseLedger={[]} activeCompany={company} showToast={vi.fn()} />);
    expect(await screen.findByText('CHL-EXISTING')).toBeInTheDocument();
    getSpy.mockRestore();
  });

  it('persists new challans to IDB (debounced)', async () => {
    const company = makeCompany();
    const setSpy = vi.spyOn(idb, 'set').mockResolvedValue(undefined);
    render(<GstPaymentPanel salesLedger={[]} purchaseLedger={[]} activeCompany={company} showToast={vi.fn()} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Payment/i }));
    fireEvent.change(screen.getByLabelText(/Challan No/i), { target: { value: 'CHL-PERSIST' } });
    fireEvent.change(screen.getByLabelText(/Amount/i), { target: { value: '5000' } });
    fireEvent.click(screen.getByRole('button', { name: /Save/i }));
    await act(async () => {
      await new Promise(r => setTimeout(r, 500));
    });
    expect(setSpy).toHaveBeenCalledWith(
      `smartbill_gst_payments_${company.id}`,
      expect.arrayContaining([expect.objectContaining({ challanNo: 'CHL-PERSIST' })]),
    );
    setSpy.mockRestore();
  });

  it('handles IDB load error gracefully (fresh start)', async () => {
    const company = makeCompany();
    const getSpy = vi.spyOn(idb, 'get').mockRejectedValueOnce(new Error('idb fail'));
    expect(() => {
      render(<GstPaymentPanel salesLedger={[]} purchaseLedger={[]} activeCompany={company} showToast={vi.fn()} />);
    }).not.toThrow();
    getSpy.mockRestore();
  });
});

describe('GstPaymentPanel — payment history sorting', () => {
  it('sorts payment history by date descending', async () => {
    const company = makeCompany();
    const persistedChallans = [
      { id: 'a', challanNo: 'CHL-A', cpin: '', date: '2025-01-10', amount: 100, taxHead: 'CGST' as const, notes: '', createdAt: 1, filingPeriod: '2025-01' },
      { id: 'b', challanNo: 'CHL-B', cpin: '', date: '2025-04-15', amount: 200, taxHead: 'CGST' as const, notes: '', createdAt: 2, filingPeriod: '2025-04' },
      { id: 'c', challanNo: 'CHL-C', cpin: '', date: '2025-02-20', amount: 300, taxHead: 'CGST' as const, notes: '', createdAt: 3, filingPeriod: '2025-02' },
    ];
    const getSpy = vi.spyOn(idb, 'get').mockResolvedValueOnce(persistedChallans as never);
    render(<GstPaymentPanel salesLedger={[]} purchaseLedger={[]} activeCompany={company} showToast={vi.fn()} />);
    await screen.findByText('CHL-A');
    const cells = screen.getAllByText(/^CHL-[A-C]$/);
    const order = cells.map(c => c.textContent);
    expect(order).toEqual(['CHL-B', 'CHL-C', 'CHL-A']);
    getSpy.mockRestore();
  });
});

describe('GstPaymentPanel — dashboard balance coloring', () => {
  it('shows positive balance in destructive color when balance > 0', () => {
    const period = currentPeriodKey();
    const sales = [
      makeInvoice({
        id: 's1', transactionType: 'sale', date: `${period}-10`,
        _totals: makeTotals({ taxableAmount: 10000, totalCgst: 900, totalSgst: 900, grandTotal: 11800, balance: 11800 }),
      }),
    ];
    const { container } = render(<GstPaymentPanel salesLedger={sales} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const balanceCards = container.querySelectorAll('.bg-destructive\\/10');
    expect(balanceCards.length).toBeGreaterThan(0);
  });

  it('shows zero/negative balance in primary color when balance ≤ 0', () => {
    const { container } = render(<GstPaymentPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const primaryCards = container.querySelectorAll('.bg-primary\\/10');
    expect(primaryCards.length).toBeGreaterThan(0);
  });
});
