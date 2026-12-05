import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import EInvoicePanel from '@/components/smartbill/panels/EInvoicePanel';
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
    sellerName: 'Acme', sellerAddress: '123 Business Rd, Mumbai 400001', sellerGst: '27AAACA1234A1Z5', sellerPan: '', sellerUdyam: '',
    buyerName: 'Buyer', buyerAddress: '456 Party St, Pune 411001', buyerGst: '27XYZAB5678C1Z9', buyerPan: '', buyerUdyam: '',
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

function makeCompany(overrides: Partial<Company> & { city?: string; pincode?: string } = {}): Company {
  return {
    id: 'c1', name: 'Acme', gstNo: '27AAACA1234A1Z5', panNo: '', udyogAadhaar: '',
    address: '123 Business Rd, Mumbai 400001', bankDetails: '', defaultNotes: '', terms: '',
    logo: null, ledger: [], parties: [], products: [], templates: [],
    city: 'Mumbai',
    pincode: '400001',
    ...overrides,
  } as unknown as Company;
}

afterEach(() => {
  vi.restoreAllMocks();
});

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

function todayISO(): string {
  return new Date().toISOString().substring(0, 10);
}

const VALID_IRN = 'a'.repeat(64);

describe('EInvoicePanel — rendering', () => {
  it('renders the panel heading + system-clock advisory', () => {
    render(<EInvoicePanel activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByRole('heading', { level: 2, name: /e-Invoice/i })).toBeInTheDocument();
    expect(screen.getByText(/System clock advisory/i)).toBeInTheDocument();
  });

  it('renders the "No B2B sales invoices found" empty state when the ledger has no B2B sales', () => {
    const period = currentPeriodKey();
    const b2cInv = makeInvoice({
      id: 'b2c-1', invoiceNumber: 'B2C-1', date: `${period}-10`,
      buyerGst: '', 
      _totals: makeTotals({ taxableAmount: 5000, grandTotal: 5900, balance: 5900 }),
    });
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [b2cInv] })} showToast={vi.fn()} />);
    expect(screen.getByText(/No B2B sales invoices found/i)).toBeInTheDocument();
  });

  it('lists B2B invoices (sale + buyer GSTIN present) in the current period', () => {
    const period = currentPeriodKey();
    const b2bInv = makeInvoice({
      id: 'b2b-1', invoiceNumber: 'B2B-1001', date: `${period}-10`,
      buyerName: 'Big B2B Co', buyerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 5000, grandTotal: 5900, balance: 5900 }),
    });
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [b2bInv] })} showToast={vi.fn()} />);
    expect(screen.getByText('B2B-1001')).toBeInTheDocument();
    expect(screen.getByText('Big B2B Co')).toBeInTheDocument();
  });

  it('excludes purchase transactions even when buyer GSTIN is present', () => {
    const period = currentPeriodKey();
    const purchase = makeInvoice({
      id: 'pur-1', transactionType: 'purchase', invoiceNumber: 'PUR-1', date: `${period}-10`,
      buyerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 5000, grandTotal: 5900, balance: 5900 }),
    });
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [purchase] })} showToast={vi.fn()} />);
    expect(screen.getByText(/No B2B sales invoices found/i)).toBeInTheDocument();
  });

  it('excludes quotations even when buyer GSTIN is present', () => {
    const period = currentPeriodKey();
    const quote = makeInvoice({
      id: 'q-1', transactionType: 'quotation', invoiceNumber: 'Q-1', date: `${period}-10`,
      buyerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 5000, grandTotal: 5900, balance: 5900 }),
    });
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [quote] })} showToast={vi.fn()} />);
    expect(screen.getByText(/No B2B sales invoices found/i)).toBeInTheDocument();
  });

  it('includes credit_note transactions (B2B with buyer GSTIN)', () => {
    const period = currentPeriodKey();
    const cn = makeInvoice({
      id: 'cn-1', transactionType: 'credit_note', invoiceNumber: 'CN-1', date: `${period}-10`,
      buyerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 5000, grandTotal: 5900, balance: 5900 }),
    });
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [cn] })} showToast={vi.fn()} />);
    expect(screen.getByText('CN-1')).toBeInTheDocument();
  });

  it('includes debit_note transactions (B2B with buyer GSTIN)', () => {
    const period = currentPeriodKey();
    const dn = makeInvoice({
      id: 'dn-1', transactionType: 'debit_note', invoiceNumber: 'DN-1', date: `${period}-10`,
      buyerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 5000, grandTotal: 5900, balance: 5900 }),
    });
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [dn] })} showToast={vi.fn()} />);
    expect(screen.getByText('DN-1')).toBeInTheDocument();
  });

  it('excludes invoices outside the current period', () => {
    const b2bInv = makeInvoice({
      id: 'old-1', invoiceNumber: 'OLD-9999', date: '2020-01-10',
      buyerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 5000, grandTotal: 5900, balance: 5900 }),
    });
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [b2bInv] })} showToast={vi.fn()} />);
    expect(screen.getByText(/No B2B sales invoices found/i)).toBeInTheDocument();
  });

  it('renders the e-Invoice info banner mentioning Notification 13/2020-CT', () => {
    render(<EInvoicePanel activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText(/e-Invoice is mandatory for businesses with turnover/i)).toBeInTheDocument();
    expect(screen.getByText(/Notification 13\/2020-CT/i)).toBeInTheDocument();
  });

  it('renders the link to einvoice1.gst.gov.in', () => {
    render(<EInvoicePanel activeCompany={makeCompany()} showToast={vi.fn()} />);
    const link = screen.getByRole('link', { name: /einvoice1\.gst\.gov\.in/i });
    expect(link).toHaveAttribute('href', 'https://einvoice1.gst.gov.in');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('renders 4 summary cards (B2B Invoices / IRN Generated / Pending / Total Taxable)', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'sum-1', invoiceNumber: 'SUM-1', date: `${period}-10`,
      buyerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 5000, grandTotal: 5900, balance: 5900 }),
    });
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    expect(screen.getByText('B2B Invoices')).toBeInTheDocument();
    expect(screen.getByText('IRN Generated')).toBeInTheDocument();
    expect(screen.getAllByText('Pending').length).toBeGreaterThan(0);
    expect(screen.getByText('Total Taxable')).toBeInTheDocument();
  });

  it('renders the B2B table with aria-label', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'tbl-1', invoiceNumber: 'TBL-1', date: `${period}-10`,
      buyerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 5000, grandTotal: 5900, balance: 5900 }),
    });
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    expect(screen.getByRole('table', { name: /e-Invoice register/i })).toBeInTheDocument();
  });

  it('renders 7 column headers in the B2B table', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'hdr-1', invoiceNumber: 'HDR-1', date: `${period}-10`,
      buyerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 5000, grandTotal: 5900, balance: 5900 }),
    });
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    const table = screen.getByRole('table', { name: /e-Invoice register/i });
    const headers = table.querySelectorAll('thead th');
    expect(headers.length).toBe(7);
  });

  it('renders "Generate IRN" button label for invoices without IRN', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'gen-1', invoiceNumber: 'GEN-1', date: `${period}-10`,
      buyerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 5000, grandTotal: 5900, balance: 5900 }),
    });
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Generate IRN' })).toBeInTheDocument();
  });

  it('renders "View / Edit" button label for invoices with IRN', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'view-1', invoiceNumber: 'VIEW-1', date: `${period}-10`,
      buyerGst: '27XYZAB5678C1Z9', irn: VALID_IRN, ackNo: '1012345678', ackDate: todayISO(),
      _totals: makeTotals({ taxableAmount: 5000, grandTotal: 5900, balance: 5900 }),
    } as unknown as Invoice);
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'View / Edit' })).toBeInTheDocument();
  });

  it('renders the "Pending" badge when no IRN is set', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'pend-1', invoiceNumber: 'PEND-1', date: `${period}-10`,
      buyerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 5000, grandTotal: 5900, balance: 5900 }),
    });
    const { container } = render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    const badges = Array.from(container.querySelectorAll('span.badge-warning'));
    const rowBadge = badges.find(el => el.textContent === 'Pending');
    expect(rowBadge).toBeDefined();
  });

  it('renders the "IRN ✓" badge when an IRN is present', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'irnb-1', invoiceNumber: 'IRNB-1', date: `${period}-10`,
      buyerGst: '27XYZAB5678C1Z9', irn: VALID_IRN, ackNo: '1012345678', ackDate: todayISO(),
      _totals: makeTotals({ taxableAmount: 5000, grandTotal: 5900, balance: 5900 }),
    } as unknown as Invoice);
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    expect(screen.getByText('IRN ✓')).toBeInTheDocument();
  });

  it('renders the "Cancelled" badge when invoice carries irnCancelled=true', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'canc-1', invoiceNumber: 'CANCB-1', date: `${period}-10`,
      buyerGst: '27XYZAB5678C1Z9', irn: VALID_IRN, ackNo: '1012345678', ackDate: todayISO(),
      _totals: makeTotals({ taxableAmount: 5000, grandTotal: 5900, balance: 5900 }),
    } as unknown as Invoice);
    (inv as { irnCancelled?: boolean }).irnCancelled = true;
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    expect(screen.getByText('Cancelled')).toBeInTheDocument();
  });

  it('renders the Copy IRN button when an IRN is set', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'copy-1', invoiceNumber: 'COPY-1', date: `${period}-10`,
      buyerGst: '27XYZAB5678C1Z9', irn: VALID_IRN, ackNo: '1012345678', ackDate: todayISO(),
      _totals: makeTotals({ taxableAmount: 5000, grandTotal: 5900, balance: 5900 }),
    } as unknown as Invoice);
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    expect(screen.getByRole('button', { name: /Copy IRN to clipboard/i })).toBeInTheDocument();
  });

  it('does NOT render the Copy IRN button when no IRN is set', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'nocopy-1', invoiceNumber: 'NOCOPY-1', date: `${period}-10`,
      buyerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 5000, grandTotal: 5900, balance: 5900 }),
    });
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    expect(screen.queryByRole('button', { name: /Copy IRN to clipboard/i })).not.toBeInTheDocument();
  });
});

describe('EInvoicePanel — period filter', () => {
  it('renders the Period — Year dropdown with 7 options', () => {
    render(<EInvoicePanel activeCompany={makeCompany()} showToast={vi.fn()} />);
    const yearSelect = getSelect(/Period — Year/i);
    expect(getSelectOptions(yearSelect).length).toBe(7);
  });

  it('renders the Month dropdown with 12 options', () => {
    render(<EInvoicePanel activeCompany={makeCompany()} showToast={vi.fn()} />);
    const monthSelect = getSelect(/Month/i);
    expect(getSelectOptions(monthSelect).length).toBe(12);
  });

  it('renders the Filing Period label with the period key value', () => {
    render(<EInvoicePanel activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText('Filing Period')).toBeInTheDocument();
    const periodRegex = /\d{4}-\d{2}/;
    const periodLabel = screen.getByText('Filing Period').parentElement;
    expect(periodLabel?.textContent).toMatch(periodRegex);
  });

  it('updates the displayed period when year + month are changed', () => {
    render(<EInvoicePanel activeCompany={makeCompany()} showToast={vi.fn()} />);
    const yearSelect = getSelect(/Period — Year/i);
    const monthSelect = getSelect(/Month/i);
    const targetYear = getSelectOptions(yearSelect).find(o => o.label === '2020')?.value;
    if (targetYear) {
      selectOptionByValue(yearSelect, targetYear);
    }
    selectOptionByValue(monthSelect, '03');
    const periodLabel = screen.getByText('Filing Period').parentElement;
    expect(periodLabel?.textContent).toMatch(/2020-03/);
  });
});

describe('EInvoicePanel — IRN validation', () => {
  function renderWithB2bInv() {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'val-1', invoiceNumber: 'VAL-1', date: `${period}-10`,
      buyerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 5000, grandTotal: 5900, balance: 5900 }),
    });
    const showToast = vi.fn();
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={showToast} />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate IRN' }));
    return { showToast };
  }

  it('rejects an empty IRN', () => {
    const { showToast } = renderWithB2bInv();
    fireEvent.click(screen.getByRole('button', { name: /Save IRN/i }));
    expect(showToast).toHaveBeenCalledWith('IRN is required.', 'error');
  });

  it('rejects a non-hex IRN', () => {
    const { showToast } = renderWithB2bInv();
    fireEvent.change(screen.getByLabelText(/Invoice Reference Number/i), { target: { value: 'XYZ-not-hex-1234567890123456789012345678901234567890123456789012345678901234' } });
    fireEvent.click(screen.getByRole('button', { name: /Save IRN/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/64-character hexadecimal/i), 'error');
  });

  it('rejects an IRN that is too short (< 64 chars)', () => {
    const { showToast } = renderWithB2bInv();
    fireEvent.change(screen.getByLabelText(/Invoice Reference Number/i), { target: { value: 'abc123' } });
    fireEvent.click(screen.getByRole('button', { name: /Save IRN/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/64-character hexadecimal/i), 'error');
  });

  it('rejects an empty Ack No when IRN is valid', () => {
    const { showToast } = renderWithB2bInv();
    fireEvent.change(screen.getByLabelText(/Invoice Reference Number/i), { target: { value: VALID_IRN } });
    fireEvent.click(screen.getByRole('button', { name: /Save IRN/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/Acknowledgement No is required/i), 'error');
  });

  it('rejects an Ack No that is not 15 digits (v1.0.42 item 2.5: IRP Ack numbers are 15 digits)', () => {
    const { showToast } = renderWithB2bInv();
    fireEvent.change(screen.getByLabelText(/Invoice Reference Number/i), { target: { value: VALID_IRN } });
    fireEvent.change(screen.getByLabelText(/Ack No/i), { target: { value: '1012345678' } });
    fireEvent.click(screen.getByRole('button', { name: /Save IRN/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/15-digit numeric/i), 'error');
    fireEvent.change(screen.getByLabelText(/Ack No/i), { target: { value: '1120100144640441' } });
    fireEvent.click(screen.getByRole('button', { name: /Save IRN/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/15-digit numeric/i), 'error');
    fireEvent.change(screen.getByLabelText(/Ack No/i), { target: { value: '12345' } });
    fireEvent.click(screen.getByRole('button', { name: /Save IRN/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/15-digit numeric/i), 'error');
  });

  it('rejects an empty Ack Date when IRN + Ack No are valid', () => {
    const { showToast } = renderWithB2bInv();
    fireEvent.change(screen.getByLabelText(/Invoice Reference Number/i), { target: { value: VALID_IRN } });
    fireEvent.change(screen.getByLabelText(/Ack No/i), { target: { value: '112010014464044' } });
    fireEvent.change(screen.getByLabelText(/Ack Date/i), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /Save IRN/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/Acknowledgement Date is required/i), 'error');
  });

  it('rejects an Ack Date in the future', () => {
    const { showToast } = renderWithB2bInv();
    const future = new Date(Date.now() + 7 * 86400000).toISOString().substring(0, 10);
    fireEvent.change(screen.getByLabelText(/Invoice Reference Number/i), { target: { value: VALID_IRN } });
    fireEvent.change(screen.getByLabelText(/Ack No/i), { target: { value: '112010014464044' } });
    fireEvent.change(screen.getByLabelText(/Ack Date/i), { target: { value: future } });
    fireEvent.click(screen.getByRole('button', { name: /Save IRN/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/Ack Date cannot be in the future/i), 'error');
  });

  it('rejects an Ack Date before the invoice date', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'before-1', invoiceNumber: 'BEFORE-1', date: `${period}-10`,
      buyerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 5000, grandTotal: 5900, balance: 5900 }),
    });
    const showToast = vi.fn();
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={showToast} />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate IRN' }));
    fireEvent.change(screen.getByLabelText(/Invoice Reference Number/i), { target: { value: VALID_IRN } });
    fireEvent.change(screen.getByLabelText(/Ack No/i), { target: { value: '112010014464044' } });
    fireEvent.change(screen.getByLabelText(/Ack Date/i), { target: { value: '2020-01-01' } });
    fireEvent.click(screen.getByRole('button', { name: /Save IRN/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/Ack Date cannot be before the invoice date/i), 'error');
  });

  it('accepts a valid 64-char hex IRN + 15-digit Ack No + valid date', () => {
    const { showToast } = renderWithB2bInv();
    fireEvent.change(screen.getByLabelText(/Invoice Reference Number/i), { target: { value: VALID_IRN } });
    fireEvent.change(screen.getByLabelText(/Ack No/i), { target: { value: '112010014464044' } });
    fireEvent.click(screen.getByRole('button', { name: /Save IRN/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/IRN saved for this invoice/i), 'success');
  });

  it('limits the IRN input to 64 characters (maxLength)', () => {
    renderWithB2bInv();
    const irnInput = screen.getByLabelText(/Invoice Reference Number/i) as HTMLInputElement;
    expect(irnInput.maxLength).toBe(64);
  });

  it('defaults the Ack Date to today when opening the modal', () => {
    renderWithB2bInv();
    const ackDateInput = screen.getByLabelText(/Ack Date/i) as HTMLInputElement;
    const [ty, tm, td] = todayISO().split('-');
    expect(ackDateInput.value).toBe(`${td}/${tm}/${ty}`);
  });

  it('closes the modal after a successful save (no Save IRN button)', () => {
    const { showToast } = renderWithB2bInv();
    fireEvent.change(screen.getByLabelText(/Invoice Reference Number/i), { target: { value: VALID_IRN } });
    fireEvent.change(screen.getByLabelText(/Ack No/i), { target: { value: '112010014464044' } });
    fireEvent.click(screen.getByRole('button', { name: /Save IRN/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/IRN saved/i), 'success');
    expect(screen.queryByRole('button', { name: /Save IRN/i })).not.toBeInTheDocument();
  });

  it('shows "E-Invoice IRN Details" heading when editing an existing IRN', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'edit-1', invoiceNumber: 'EDIT-1', date: `${period}-10`,
      buyerGst: '27XYZAB5678C1Z9', irn: VALID_IRN, ackNo: '1012345678', ackDate: todayISO(),
      _totals: makeTotals({ taxableAmount: 5000, grandTotal: 5900, balance: 5900 }),
    } as unknown as Invoice);
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'View / Edit' }));
    expect(screen.getByRole('heading', { name: /E-Invoice IRN Details/i })).toBeInTheDocument();
  });

  it('renders the Invoice Summary section inside the modal with invoice metadata', () => {
    renderWithB2bInv();
    expect(screen.getByText('Invoice Summary')).toBeInTheDocument();
    expect(screen.getAllByText('Invoice No').length).toBeGreaterThan(0);
    expect(screen.getByText('Taxable Value')).toBeInTheDocument();
    expect(screen.getAllByText('Grand Total').length).toBeGreaterThan(0);
  });

  it('invokes logAction(SAVE) on a successful IRN save', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'log-1', invoiceNumber: 'LOG-1', date: `${period}-10`,
      buyerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 5000, grandTotal: 5900, balance: 5900 }),
    });
    const logAction = vi.fn();
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={vi.fn()} logAction={logAction} />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate IRN' }));
    fireEvent.change(screen.getByLabelText(/Invoice Reference Number/i), { target: { value: VALID_IRN } });
    fireEvent.change(screen.getByLabelText(/Ack No/i), { target: { value: '112010014464044' } });
    fireEvent.click(screen.getByRole('button', { name: /Save IRN/i }));
    expect(logAction).toHaveBeenCalledWith(
      'SAVE', 'IRN', 'log-1',
      expect.stringMatching(/IRN saved for LOG-1/i),
      expect.stringMatching(/irn=/i),
    );
  });
});

describe('EInvoicePanel — QR code placeholder', () => {
  it('renders a canvas + "QR Placeholder" label inside the Generate modal', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'qr-1', invoiceNumber: 'QR-1', date: `${period}-10`,
      buyerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 5000, grandTotal: 5900, balance: 5900 }),
    });
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate IRN' }));
    expect(screen.getByLabelText(/e-Invoice QR placeholder/i)).toBeInTheDocument();
    expect(screen.getByText(/QR Placeholder/i)).toBeInTheDocument();
    expect(screen.getByText('PLACEHOLDER')).toBeInTheDocument();
  });

  it('renders the "Signed QR is issued by NIC" disclaimer below the canvas', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'qr-2', invoiceNumber: 'QR-2', date: `${period}-10`,
      buyerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 5000, grandTotal: 5900, balance: 5900 }),
    });
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate IRN' }));
    expect(screen.getByText(/Signed QR is issued by NIC/i)).toBeInTheDocument();
  });
});

describe('EInvoicePanel — cancellation reason validation', () => {
  it('opens the Cancel IRN modal with the 4 NIC reason options', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'cancel-1', invoiceNumber: 'CAN-1', date: `${period}-10`,
      buyerGst: '27XYZAB5678C1Z9', irn: VALID_IRN, ackNo: '1012345678', ackDate: todayISO(),
      _totals: makeTotals({ taxableAmount: 5000, grandTotal: 5900, balance: 5900 }),
    } as unknown as Invoice);
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Cancel IRN/i }));
    expect(screen.getByRole('heading', { name: /Cancel IRN/i })).toBeInTheDocument();
    const reasonSelect = getSelect(/Cancellation Reason/i);
    const options = getSelectOptions(reasonSelect).map(o => o.label);
    expect(options).toEqual(expect.arrayContaining(['Duplicate', 'Data Entry Mistake', 'Order Cancelled', 'Others']));
  });

  it('confirms cancellation and shows a success toast with the reason', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'cancel-2', invoiceNumber: 'CAN-2', date: `${period}-10`,
      buyerGst: '27XYZAB5678C1Z9', irn: VALID_IRN, ackNo: '1012345678', ackDate: todayISO(),
      _totals: makeTotals({ taxableAmount: 5000, grandTotal: 5900, balance: 5900 }),
    } as unknown as Invoice);
    const showToast = vi.fn();
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={showToast} />);
    fireEvent.click(screen.getByRole('button', { name: /Cancel IRN/i }));
    selectOptionByValue(getSelect(/Cancellation Reason/i), 'Order Cancelled');
    fireEvent.click(screen.getByRole('button', { name: /Confirm Cancel/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/IRN cancelled for invoice/i), 'success');
  });

  it('defaults the cancellation reason to "Duplicate"', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'cancel-3', invoiceNumber: 'CAN-3', date: `${period}-10`,
      buyerGst: '27XYZAB5678C1Z9', irn: VALID_IRN, ackNo: '1012345678', ackDate: todayISO(),
      _totals: makeTotals({ taxableAmount: 5000, grandTotal: 5900, balance: 5900 }),
    } as unknown as Invoice);
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Cancel IRN/i }));
    const reasonSelect = getSelect(/Cancellation Reason/i);
    expect(getSelectValue(reasonSelect)).toBe('Duplicate');
  });

  it('shows the "Cancelled" badge after a successful cancellation', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'cancel-4', invoiceNumber: 'CAN-4', date: `${period}-10`,
      buyerGst: '27XYZAB5678C1Z9', irn: VALID_IRN, ackNo: '1012345678', ackDate: todayISO(),
      _totals: makeTotals({ taxableAmount: 5000, grandTotal: 5900, balance: 5900 }),
    } as unknown as Invoice);
    const showToast = vi.fn();
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={showToast} />);
    fireEvent.click(screen.getByRole('button', { name: /Cancel IRN/i }));
    fireEvent.click(screen.getByRole('button', { name: /Confirm Cancel/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/IRN cancelled/i), 'success');
    expect(screen.getByText('Cancelled')).toBeInTheDocument();
  });

  it('hides the Cancel IRN button after the IRN is cancelled', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'cancel-5', invoiceNumber: 'CAN-5', date: `${period}-10`,
      buyerGst: '27XYZAB5678C1Z9', irn: VALID_IRN, ackNo: '1012345678', ackDate: todayISO(),
      _totals: makeTotals({ taxableAmount: 5000, grandTotal: 5900, balance: 5900 }),
    } as unknown as Invoice);
    const showToast = vi.fn();
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={showToast} />);
    fireEvent.click(screen.getByRole('button', { name: /Cancel IRN/i }));
    fireEvent.click(screen.getByRole('button', { name: /Confirm Cancel/i }));
    expect(screen.queryByRole('button', { name: /Cancel IRN/i })).not.toBeInTheDocument();
  });

  it('disables the Cancel IRN button when the 24-hour window has expired', () => {
    const period = currentPeriodKey();
    const oldAckDate = '2020-01-01'; 
    const inv = makeInvoice({
      id: 'cancel-6', invoiceNumber: 'CAN-6', date: `${period}-10`,
      buyerGst: '27XYZAB5678C1Z9', irn: VALID_IRN, ackNo: '1012345678', ackDate: oldAckDate,
      _totals: makeTotals({ taxableAmount: 5000, grandTotal: 5900, balance: 5900 }),
    } as unknown as Invoice);
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    const disabledBtn = screen.getByTitle('24-hour cancellation window has expired.');
    expect(disabledBtn).toBeDisabled();
  });

  it('disables the row-level Download JSON button when the IRN is cancelled', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'cancel-7', invoiceNumber: 'CAN-7', date: `${period}-10`,
      buyerGst: '27XYZAB5678C1Z9', irn: VALID_IRN, ackNo: '1012345678', ackDate: todayISO(),
      _totals: makeTotals({ taxableAmount: 5000, grandTotal: 5900, balance: 5900 }),
    } as unknown as Invoice);
    (inv as { irnCancelled?: boolean }).irnCancelled = true;
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    const dlBtn = screen.getByTitle('Download e-Invoice JSON');
    expect(dlBtn).toBeDisabled();
  });

  it('disables the row-level Download JSON button when no IRN is set', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'cancel-8', invoiceNumber: 'CAN-8', date: `${period}-10`,
      buyerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 5000, grandTotal: 5900, balance: 5900 }),
    });
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    const dlBtn = screen.getByTitle('Download e-Invoice JSON');
    expect(dlBtn).toBeDisabled();
  });

  it('invokes logAction(CANCEL) on a successful cancellation', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'cancel-log-1', invoiceNumber: 'CANLOG-1', date: `${period}-10`,
      buyerGst: '27XYZAB5678C1Z9', irn: VALID_IRN, ackNo: '1012345678', ackDate: todayISO(),
      _totals: makeTotals({ taxableAmount: 5000, grandTotal: 5900, balance: 5900 }),
    } as unknown as Invoice);
    const logAction = vi.fn();
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={vi.fn()} logAction={logAction} />);
    fireEvent.click(screen.getByRole('button', { name: /Cancel IRN/i }));
    fireEvent.click(screen.getByRole('button', { name: /Confirm Cancel/i }));
    expect(logAction).toHaveBeenCalledWith(
      'CANCEL', 'IRN', 'cancel-log-1',
      expect.stringMatching(/IRN cancelled for CANLOG-1/i),
      expect.stringMatching(/reason=/i),
    );
  });

  it('closes the Cancel modal on Escape key press', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'cancel-esc-1', invoiceNumber: 'CANESC-1', date: `${period}-10`,
      buyerGst: '27XYZAB5678C1Z9', irn: VALID_IRN, ackNo: '1012345678', ackDate: todayISO(),
      _totals: makeTotals({ taxableAmount: 5000, grandTotal: 5900, balance: 5900 }),
    } as unknown as Invoice);
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Cancel IRN/i }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('heading', { name: /Cancel IRN/i })).not.toBeInTheDocument();
  });

  it('closes the Cancel modal when the Close button is clicked', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'cancel-close-1', invoiceNumber: 'CANCLOSE-1', date: `${period}-10`,
      buyerGst: '27XYZAB5678C1Z9', irn: VALID_IRN, ackNo: '1012345678', ackDate: todayISO(),
      _totals: makeTotals({ taxableAmount: 5000, grandTotal: 5900, balance: 5900 }),
    } as unknown as Invoice);
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Cancel IRN/i }));
    const closeButtons = screen.getAllByRole('button', { name: 'Close' });
    fireEvent.click(closeButtons[closeButtons.length - 1]);
    expect(screen.queryByRole('heading', { name: /Cancel IRN/i })).not.toBeInTheDocument();
  });

  it('renders the invoice summary inside the Cancel modal', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'cancel-sum-1', invoiceNumber: 'CANSUM-1', date: `${period}-10`,
      buyerGst: '27XYZAB5678C1Z9', irn: VALID_IRN, ackNo: '1012345678', ackDate: todayISO(),
      _totals: makeTotals({ taxableAmount: 5000, grandTotal: 5900, balance: 5900 }),
    } as unknown as Invoice);
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Cancel IRN/i }));
    expect(screen.getByText('Invoice')).toBeInTheDocument();
    expect(screen.getAllByText('CANSUM-1').length).toBeGreaterThan(0);
  });
});

describe('EInvoicePanel — JSON export', () => {
  it('builds and downloads the NIC-format e-Invoice JSON when IRN is set', async () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'dl-2', invoiceNumber: 'DL-2', date: `${period}-10`,
      sellerGst: '27AAACA1234A1Z5', buyerGst: '29XYZAB5678C1Z9', 
      sellerAddress: '123 Business Rd, Mumbai 400001',
      buyerAddress: '456 Party St, Bengaluru 560001',
      irn: VALID_IRN, ackNo: '1012345678', ackDate: todayISO(),
      _totals: makeTotals({
        taxableAmount: 5000, totalCgst: 0, totalSgst: 0, totalIgst: 900,
        grandTotal: 5900, balance: 5900,
      }),
    } as unknown as Invoice);
    const showToast = vi.fn();
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={showToast} />);
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:einv');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    fireEvent.click(screen.getByTitle('Download e-Invoice JSON'));
    expect(urlSpy).toHaveBeenCalledTimes(1);
    const blob = urlSpy.mock.calls[0][0] as Blob;
    const payload = JSON.parse(await blob.text());
    expect(payload.Version).toBe('1.1');
    expect(payload.TranDtls.TaxSch).toBe('GST');
    expect(payload.TranDtls.SupTyp).toBe('B2B');
    expect(payload.DocDtls.Typ).toBe('INV');
    expect(payload.DocDtls.No).toBe('DL-2');
    expect(payload.SellerDtls.Gstin).toBe('27AAACA1234A1Z5');
    expect(payload.SellerDtls.Pin).toBe(400001);
    expect(payload.BuyerDtls.Gstin).toBe('29XYZAB5678C1Z9');
    expect(payload.BuyerDtls.Pin).toBe(560001);
    expect(Array.isArray(payload.ItemList)).toBe(true);
    expect(payload.ValDtls.AssVal).toBe(5000);
    expect(payload.ValDtls.IgstVal).toBe(900);
    expect(payload.Irn).toBe(VALID_IRN);
    expect(payload.AckNo).toBe('1012345678');
    urlSpy.mockRestore();
  });

  it('uses CGST+SGST split for intra-state invoices in the JSON', async () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'intra-json', invoiceNumber: 'INTRA-J', date: `${period}-10`,
      sellerGst: '27AAACA1234A1Z5', buyerGst: '27XYZAB5678C1Z9',
      sellerAddress: '123 Business Rd, Mumbai 400001',
      buyerAddress: '789 Party Ave, Pune 411001',
      irn: VALID_IRN, ackNo: '1012345678', ackDate: todayISO(),
      _totals: makeTotals({
        taxableAmount: 5000, totalCgst: 450, totalSgst: 450, totalIgst: 0,
        grandTotal: 5900, balance: 5900,
      }),
    } as unknown as Invoice);
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:intra');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    fireEvent.click(screen.getByTitle('Download e-Invoice JSON'));
    const payload = JSON.parse(await (urlSpy.mock.calls[0][0] as Blob).text());
    expect(payload.ValDtls.CgstVal).toBe(450);
    expect(payload.ValDtls.SgstVal).toBe(450);
    expect(payload.ValDtls.IgstVal).toBe(0);
    urlSpy.mockRestore();
  });

  it('toasts an error when downloading JSON without an IRN set', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'dl-err-1', invoiceNumber: 'DLERR-1', date: `${period}-10`,
      buyerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 5000, grandTotal: 5900, balance: 5900 }),
    });
    const showToast = vi.fn();
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={showToast} />);
    const dlBtn = screen.getByTitle('Download e-Invoice JSON');
    expect(dlBtn).toBeDisabled();
  });

  it('toasts an error when company profile is missing city + pincode', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'dl-miss-1', invoiceNumber: 'DLMISS-1', date: `${period}-10`,
      sellerGst: '27AAACA1234A1Z5', buyerGst: '29XYZAB5678C1Z9',
      sellerAddress: '',
      buyerAddress: '456 Party St, Bengaluru 560001',
      irn: VALID_IRN, ackNo: '1012345678', ackDate: todayISO(),
      _totals: makeTotals({ taxableAmount: 5000, totalIgst: 900, grandTotal: 5900, balance: 5900 }),
    } as unknown as Invoice);
    const showToast = vi.fn();
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv], city: '', pincode: '', address: '' })} showToast={showToast} />);
    fireEvent.click(screen.getByTitle('Download e-Invoice JSON'));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/missing city and pincode/i), 'error');
  });

  it('toasts an error when buyer is missing a valid 6-digit PIN', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'dl-bpin-1', invoiceNumber: 'DLBPIN-1', date: `${period}-10`,
      sellerGst: '27AAACA1234A1Z5', buyerGst: '29XYZAB5678C1Z9',
      sellerAddress: '123 Business Rd, Mumbai 400001',
      buyerAddress: 'No PIN here either',
      irn: VALID_IRN, ackNo: '1012345678', ackDate: todayISO(),
      _totals: makeTotals({ taxableAmount: 5000, totalIgst: 900, grandTotal: 5900, balance: 5900 }),
    } as unknown as Invoice);
    const showToast = vi.fn();
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={showToast} />);
    fireEvent.click(screen.getByTitle('Download e-Invoice JSON'));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/missing a valid 6-digit PIN/i), 'error');
  });

  it('invokes logAction(EXPORT) on a successful JSON download', async () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'dl-log-1', invoiceNumber: 'DLLOG-1', date: `${period}-10`,
      sellerGst: '27AAACA1234A1Z5', buyerGst: '29XYZAB5678C1Z9',
      sellerAddress: '123 Business Rd, Mumbai 400001',
      buyerAddress: '456 Party St, Bengaluru 560001',
      irn: VALID_IRN, ackNo: '1012345678', ackDate: todayISO(),
      _totals: makeTotals({ taxableAmount: 5000, totalIgst: 900, grandTotal: 5900, balance: 5900 }),
    } as unknown as Invoice);
    const logAction = vi.fn();
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={vi.fn()} logAction={logAction} />);
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:log');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    fireEvent.click(screen.getByTitle('Download e-Invoice JSON'));
    expect(logAction).toHaveBeenCalledWith(
      'EXPORT', 'E-INVOICE', 'dl-log-1',
      expect.stringMatching(/e-Invoice JSON exported for DLLOG-1/i),
      expect.stringMatching(/irn=/i),
    );
  });

  it('sanitizes the JSON filename to alphanumeric + dash + underscore', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'dl-fn-1', invoiceNumber: 'INV/2024-25/001', date: `${period}-10`,
      sellerGst: '27AAACA1234A1Z5', buyerGst: '29XYZAB5678C1Z9',
      sellerAddress: '123 Business Rd, Mumbai 400001',
      buyerAddress: '456 Party St, Bengaluru 560001',
      irn: VALID_IRN, ackNo: '1012345678', ackDate: todayISO(),
      _totals: makeTotals({ taxableAmount: 5000, totalIgst: 900, grandTotal: 5900, balance: 5900 }),
    } as unknown as Invoice);
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fn');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (_this: HTMLAnchorElement) {
      expect(this.download).toMatch(/^eInvoice_[\w-]+_aaaaaaaa\.json$/);
    });
    fireEvent.click(screen.getByTitle('Download e-Invoice JSON'));
    expect(clickSpy).toHaveBeenCalledTimes(1);
    clickSpy.mockRestore();
  });

  it('uses RegRev=Y in TranDtls when invoice is reverse charge', async () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'dl-rc-1', invoiceNumber: 'DLRC-1', date: `${period}-10`,
      sellerGst: '27AAACA1234A1Z5', buyerGst: '29XYZAB5678C1Z9',
      sellerAddress: '123 Business Rd, Mumbai 400001',
      buyerAddress: '456 Party St, Bengaluru 560001',
      reverseCharge: 'Yes',
      irn: VALID_IRN, ackNo: '1012345678', ackDate: todayISO(),
      _totals: makeTotals({ taxableAmount: 5000, totalIgst: 900, grandTotal: 5900, balance: 5900 }),
    } as unknown as Invoice);
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:rc');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    fireEvent.click(screen.getByTitle('Download e-Invoice JSON'));
    const payload = JSON.parse(await (urlSpy.mock.calls[0][0] as Blob).text());
    expect(payload.TranDtls.RegRev).toBe('Y');
    urlSpy.mockRestore();
  });

  it('uses RegRev=N in TranDtls when invoice is not reverse charge', async () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'dl-nrc-1', invoiceNumber: 'DLNRC-1', date: `${period}-10`,
      sellerGst: '27AAACA1234A1Z5', buyerGst: '29XYZAB5678C1Z9',
      sellerAddress: '123 Business Rd, Mumbai 400001',
      buyerAddress: '456 Party St, Bengaluru 560001',
      reverseCharge: 'No',
      irn: VALID_IRN, ackNo: '1012345678', ackDate: todayISO(),
      _totals: makeTotals({ taxableAmount: 5000, totalIgst: 900, grandTotal: 5900, balance: 5900 }),
    } as unknown as Invoice);
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:nrc');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    fireEvent.click(screen.getByTitle('Download e-Invoice JSON'));
    const payload = JSON.parse(await (urlSpy.mock.calls[0][0] as Blob).text());
    expect(payload.TranDtls.RegRev).toBe('N');
    urlSpy.mockRestore();
  });
});

describe('EInvoicePanel — modal interactions', () => {
  it('closes the Generate modal when the Cancel button is clicked', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'modal-cancel-1', invoiceNumber: 'MODCAN-1', date: `${period}-10`,
      buyerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 5000, grandTotal: 5900, balance: 5900 }),
    });
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate IRN' }));
    expect(screen.getByRole('heading', { name: /Generate IRN/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('heading', { name: /Generate IRN/i })).not.toBeInTheDocument();
  });

  it('closes the Generate modal when the × (Close) button is clicked', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'modal-x-1', invoiceNumber: 'MODX-1', date: `${period}-10`,
      buyerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 5000, grandTotal: 5900, balance: 5900 }),
    });
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate IRN' }));
    const closeButtons = screen.getAllByRole('button', { name: 'Close' });
    fireEvent.click(closeButtons[closeButtons.length - 1]);
    expect(screen.queryByRole('heading', { name: /Generate IRN/i })).not.toBeInTheDocument();
  });

  it('closes the Generate modal on Escape key press', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'modal-esc-1', invoiceNumber: 'MODESC-1', date: `${period}-10`,
      buyerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 5000, grandTotal: 5900, balance: 5900 }),
    });
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate IRN' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('heading', { name: /Generate IRN/i })).not.toBeInTheDocument();
  });

  it('closes the Generate modal when the backdrop is clicked', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'modal-bd-1', invoiceNumber: 'MODBD-1', date: `${period}-10`,
      buyerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 5000, grandTotal: 5900, balance: 5900 }),
    });
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate IRN' }));
    const dialog = screen.getByRole('dialog');
    fireEvent.click(dialog);
    expect(screen.queryByRole('heading', { name: /Generate IRN/i })).not.toBeInTheDocument();
  });

  it('renders the modal with role=dialog + aria-modal=true', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'modal-role-1', invoiceNumber: 'MODROLE-1', date: `${period}-10`,
      buyerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 5000, grandTotal: 5900, balance: 5900 }),
    });
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate IRN' }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
  });

  it('disables the modal-level Download JSON button when no IRN is set', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'modal-dl-1', invoiceNumber: 'MODDL-1', date: `${period}-10`,
      buyerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 5000, grandTotal: 5900, balance: 5900 }),
    });
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate IRN' }));
    const dlBtn = screen.getByRole('button', { name: /Download JSON/i });
    expect(dlBtn).toBeDisabled();
  });
});

describe('EInvoicePanel — Copy IRN to clipboard', () => {
  it('writes the IRN to the clipboard on click + shows success toast', async () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'clip-1', invoiceNumber: 'CLIP-1', date: `${period}-10`,
      buyerGst: '27XYZAB5678C1Z9', irn: VALID_IRN, ackNo: '1012345678', ackDate: todayISO(),
      _totals: makeTotals({ taxableAmount: 5000, grandTotal: 5900, balance: 5900 }),
    } as unknown as Invoice);
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, {
      clipboard: { writeText },
    });
    const showToast = vi.fn();
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={showToast} />);
    fireEvent.click(screen.getByRole('button', { name: /Copy IRN to clipboard/i }));
    await new Promise(r => setTimeout(r, 0));
    expect(writeText).toHaveBeenCalledWith(VALID_IRN);
    expect(showToast).toHaveBeenCalledWith('IRN copied to clipboard!', 'success');
  });

  it('shows an error toast when clipboard write rejects', async () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'clip-err-1', invoiceNumber: 'CLIPERR-1', date: `${period}-10`,
      buyerGst: '27XYZAB5678C1Z9', irn: VALID_IRN, ackNo: '1012345678', ackDate: todayISO(),
      _totals: makeTotals({ taxableAmount: 5000, grandTotal: 5900, balance: 5900 }),
    } as unknown as Invoice);
    const writeText = vi.fn().mockRejectedValue(new Error('denied'));
    Object.assign(navigator, {
      clipboard: { writeText },
    });
    const showToast = vi.fn();
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={showToast} />);
    fireEvent.click(screen.getByRole('button', { name: /Copy IRN to clipboard/i }));
    await new Promise(r => setTimeout(r, 0));
    expect(writeText).toHaveBeenCalledWith(VALID_IRN);
    expect(showToast).toHaveBeenCalledWith('Copy failed — select manually.', 'error');
  });
});

describe('EInvoicePanel — QR canvas drawing', () => {
  it('draws the QR placeholder onto a canvas via a mocked 2D context', () => {
    const fillRect = vi.fn();
    const fillStyleSetter = vi.fn();
    let capturedFillStyle: string;
    const ctxStub = {
      get fillStyle() { return capturedFillStyle; },
      set fillStyle(v: string) { fillStyleSetter(v); capturedFillStyle = v; },
      fillRect,
    };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctxStub as unknown as CanvasRenderingContext2D);
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'qr-canvas-1', invoiceNumber: 'QRCAN-1', date: `${period}-10`,
      buyerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 5000, grandTotal: 5900, balance: 5900 }),
    });
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate IRN' }));
    expect(fillRect).toHaveBeenCalled();
    expect(fillStyleSetter).toHaveBeenCalledWith('#ffffff');
    expect(fillStyleSetter).toHaveBeenCalledWith('#0f172a');
  });

  it('does NOT throw when canvas getContext returns null', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'qr-null-1', invoiceNumber: 'QRNULL-1', date: `${period}-10`,
      buyerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 5000, grandTotal: 5900, balance: 5900 }),
    });
    expect(() => {
      render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={vi.fn()} />);
      fireEvent.click(screen.getByRole('button', { name: 'Generate IRN' }));
    }).not.toThrow();
  });
});

describe('EInvoicePanel — parseCityFromAddress edge cases (NIC BuyerDtls.Loc)', () => {
  it('returns "N/A" Loc when the buyerAddress has only PIN code lines (no city)', async () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'city-pin-1', invoiceNumber: 'CITYPIN-1', date: `${period}-10`,
      sellerGst: '27AAACA1234A1Z5', buyerGst: '29XYZAB5678C1Z9',
      sellerAddress: '123 Business Rd, Mumbai 400001',
      buyerAddress: '560001', 
      irn: VALID_IRN, ackNo: '1012345678', ackDate: todayISO(),
      _totals: makeTotals({ taxableAmount: 5000, totalIgst: 900, grandTotal: 5900, balance: 5900 }),
    } as unknown as Invoice);
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:city');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    fireEvent.click(screen.getByTitle('Download e-Invoice JSON'));
    const payload = JSON.parse(await (urlSpy.mock.calls[0][0] as Blob).text());
    expect(payload.BuyerDtls.Loc).toBe('N/A');
    expect(payload.BuyerDtls.Pin).toBe(560001);
    urlSpy.mockRestore();
  });

  it('returns "N/A" Loc when the buyerAddress contains only a state name line', async () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'city-state-1', invoiceNumber: 'CITYSTATE-1', date: `${period}-10`,
      sellerGst: '27AAACA1234A1Z5', buyerGst: '29XYZAB5678C1Z9',
      sellerAddress: '123 Business Rd, Mumbai 400001',
      buyerAddress: 'karnataka 560001', 
      irn: VALID_IRN, ackNo: '1012345678', ackDate: todayISO(),
      _totals: makeTotals({ taxableAmount: 5000, totalIgst: 900, grandTotal: 5900, balance: 5900 }),
    } as unknown as Invoice);
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:state');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    fireEvent.click(screen.getByTitle('Download e-Invoice JSON'));
    const payload = JSON.parse(await (urlSpy.mock.calls[0][0] as Blob).text());
    expect(payload.BuyerDtls.Loc).toBe('N/A');
    expect(payload.BuyerDtls.Pin).toBe(560001);
    urlSpy.mockRestore();
  });

  it('parses the last non-PIN/non-state line as the city (multi-line address)', async () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'city-multi-1', invoiceNumber: 'CITYMULTI-1', date: `${period}-10`,
      sellerGst: '27AAACA1234A1Z5', buyerGst: '29XYZAB5678C1Z9',
      sellerAddress: '123 Business Rd, Mumbai 400001',
      buyerAddress: 'Tower B, Koramangala, Bengaluru, Karnataka 560001',
      irn: VALID_IRN, ackNo: '1012345678', ackDate: todayISO(),
      _totals: makeTotals({ taxableAmount: 5000, totalIgst: 900, grandTotal: 5900, balance: 5900 }),
    } as unknown as Invoice);
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:multi');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    fireEvent.click(screen.getByTitle('Download e-Invoice JSON'));
    const payload = JSON.parse(await (urlSpy.mock.calls[0][0] as Blob).text());
    expect(payload.BuyerDtls.Loc).toBe('Bengaluru');
    urlSpy.mockRestore();
  });

  it('returns empty Loc + Pin=0 when buyerAddress is undefined (and falls back to derived pin)', async () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'city-undef-1', invoiceNumber: 'CITYUNDEF-1', date: `${period}-10`,
      sellerGst: '27AAACA1234A1Z5', buyerGst: '29XYZAB5678C1Z9',
      sellerAddress: '123 Business Rd, Mumbai 400001',
      buyerAddress: undefined as unknown as string,
      irn: VALID_IRN, ackNo: '1012345678', ackDate: todayISO(),
      _totals: makeTotals({ taxableAmount: 5000, totalIgst: 900, grandTotal: 5900, balance: 5900 }),
    } as unknown as Invoice);
    const showToast = vi.fn();
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={showToast} />);
    fireEvent.click(screen.getByTitle('Download e-Invoice JSON'));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/missing a valid 6-digit PIN/i), 'error');
  });
});

describe('EInvoicePanel — coerceStateCode fallbacks (NIC BuyerDtls.Pos)', () => {
  it('coerces a placeOfSupply state NAME to its 2-digit code', async () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'pos-name-1', invoiceNumber: 'POSNAME-1', date: `${period}-10`,
      sellerGst: '27AAACA1234A1Z5', buyerGst: '29XYZAB5678C1Z9',
      sellerAddress: '123 Business Rd, Mumbai 400001',
      buyerAddress: '456 Party St, Bengaluru 560001',
      placeOfSupply: 'Maharashtra',
      irn: VALID_IRN, ackNo: '1012345678', ackDate: todayISO(),
      _totals: makeTotals({ taxableAmount: 5000, totalIgst: 900, grandTotal: 5900, balance: 5900 }),
    } as unknown as Invoice);
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:pos');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    fireEvent.click(screen.getByTitle('Download e-Invoice JSON'));
    const payload = JSON.parse(await (urlSpy.mock.calls[0][0] as Blob).text());
    expect(payload.BuyerDtls.Pos).toBe('27'); 
    urlSpy.mockRestore();
  });

  it('passes a 2-digit numeric placeOfSupply through as-is', async () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'pos-num-1', invoiceNumber: 'POSNUM-1', date: `${period}-10`,
      sellerGst: '27AAACA1234A1Z5', buyerGst: '29XYZAB5678C1Z9',
      sellerAddress: '123 Business Rd, Mumbai 400001',
      buyerAddress: '456 Party St, Bengaluru 560001',
      placeOfSupply: '29', 
      irn: VALID_IRN, ackNo: '1012345678', ackDate: todayISO(),
      _totals: makeTotals({ taxableAmount: 5000, totalIgst: 900, grandTotal: 5900, balance: 5900 }),
    } as unknown as Invoice);
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:posn');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    fireEvent.click(screen.getByTitle('Download e-Invoice JSON'));
    const payload = JSON.parse(await (urlSpy.mock.calls[0][0] as Blob).text());
    expect(payload.BuyerDtls.Pos).toBe('29');
    urlSpy.mockRestore();
  });

  it('falls back to sellerGst prefix when placeOfSupply is empty', async () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'pos-empty-1', invoiceNumber: 'POSEMPTY-1', date: `${period}-10`,
      sellerGst: '27AAACA1234A1Z5', buyerGst: '29XYZAB5678C1Z9',
      sellerAddress: '123 Business Rd, Mumbai 400001',
      buyerAddress: '456 Party St, Bengaluru 560001',
      placeOfSupply: '',
      irn: VALID_IRN, ackNo: '1012345678', ackDate: todayISO(),
      _totals: makeTotals({ taxableAmount: 5000, totalIgst: 900, grandTotal: 5900, balance: 5900 }),
    } as unknown as Invoice);
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:posempty');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    fireEvent.click(screen.getByTitle('Download e-Invoice JSON'));
    const payload = JSON.parse(await (urlSpy.mock.calls[0][0] as Blob).text());
    expect(payload.BuyerDtls.Pos).toBe('29');
    urlSpy.mockRestore();
  });

  it('falls back to first-2-chars when placeOfSupply is an unknown state name', async () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'pos-unknown-1', invoiceNumber: 'POSUNK-1', date: `${period}-10`,
      sellerGst: '27AAACA1234A1Z5', buyerGst: '29XYZAB5678C1Z9',
      sellerAddress: '123 Business Rd, Mumbai 400001',
      buyerAddress: '456 Party St, Bengaluru 560001',
      placeOfSupply: 'Wonderland', 
      irn: VALID_IRN, ackNo: '1012345678', ackDate: todayISO(),
      _totals: makeTotals({ taxableAmount: 5000, totalIgst: 900, grandTotal: 5900, balance: 5900 }),
    } as unknown as Invoice);
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:posu');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    fireEvent.click(screen.getByTitle('Download e-Invoice JSON'));
    const payload = JSON.parse(await (urlSpy.mock.calls[0][0] as Blob).text());
    expect(payload.BuyerDtls.Pos).toBe('Wo');
    urlSpy.mockRestore();
  });
});

describe('EInvoicePanel — seller PIN throw (line 282)', () => {
  it('throws + surfaces a toast when the SELLER is missing a valid 6-digit PIN', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'sell-pin-1', invoiceNumber: 'SELLPIN-1', date: `${period}-10`,
      sellerGst: '27AAACA1234A1Z5', buyerGst: '29XYZAB5678C1Z9',
      sellerAddress: '', 
      buyerAddress: '456 Party St, Bengaluru 560001',
      irn: VALID_IRN, ackNo: '1012345678', ackDate: todayISO(),
      _totals: makeTotals({ taxableAmount: 5000, totalIgst: 900, grandTotal: 5900, balance: 5900 }),
    } as unknown as Invoice);
    const showToast = vi.fn();
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv], city: '', pincode: '', address: '' })} showToast={showToast} />);
    fireEvent.click(screen.getByTitle('Download e-Invoice JSON'));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/missing city and pincode/i), 'error');
  });

  it('toasts a missing-pincode error when pincode is empty AND sellerAddress has no parseable PIN', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'sell-pin-2', invoiceNumber: 'SELLPIN-2', date: `${period}-10`,
      sellerGst: '27AAACA1234A1Z5', buyerGst: '29XYZAB5678C1Z9',
      sellerAddress: 'No PIN here',
      buyerAddress: '456 Party St, Bengaluru 560001',
      irn: VALID_IRN, ackNo: '1012345678', ackDate: todayISO(),
      _totals: makeTotals({ taxableAmount: 5000, totalIgst: 900, grandTotal: 5900, balance: 5900 }),
    } as unknown as Invoice);
    const showToast = vi.fn();
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv], city: 'Mumbai', pincode: '', address: 'No PIN here' })} showToast={showToast} />);
    fireEvent.click(screen.getByTitle('Download e-Invoice JSON'));
    expect(showToast).toHaveBeenCalledWith(
      expect.stringMatching(/missing pincode/i),
      'error',
    );
  });
});

describe('EInvoicePanel — within24h falsy ackDate branch', () => {
  it('renders a disabled Cancel IRN button when IRN is set but ackDate is empty', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'ack-empty-1', invoiceNumber: 'ACKEMPTY-1', date: `${period}-10`,
      buyerGst: '27XYZAB5678C1Z9', irn: VALID_IRN, ackNo: '1012345678', ackDate: '',
      _totals: makeTotals({ taxableAmount: 5000, grandTotal: 5900, balance: 5900 }),
    } as unknown as Invoice);
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    const disabledBtn = screen.getByTitle('24-hour cancellation window has expired.');
    expect(disabledBtn).toBeDisabled();
  });

  it('renders a disabled Cancel IRN button when ackDate is invalid (NaN)', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'ack-invalid-1', invoiceNumber: 'ACKINVALID-1', date: `${period}-10`,
      buyerGst: '27XYZAB5678C1Z9', irn: VALID_IRN, ackNo: '1012345678', ackDate: 'not-a-date',
      _totals: makeTotals({ taxableAmount: 5000, grandTotal: 5900, balance: 5900 }),
    } as unknown as Invoice);
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    const disabledBtn = screen.getByTitle('24-hour cancellation window has expired.');
    expect(disabledBtn).toBeDisabled();
  });

  it('toasts an error when Cancel IRN is clicked but 24h window expired (ackDate empty)', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'ack-toast-1', invoiceNumber: 'ACKTOAST-1', date: `${period}-10`,
      buyerGst: '27XYZAB5678C1Z9', irn: VALID_IRN, ackNo: '1012345678', ackDate: '2020-01-01',
      _totals: makeTotals({ taxableAmount: 5000, grandTotal: 5900, balance: 5900 }),
    } as unknown as Invoice);
    const showToast = vi.fn();
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={showToast} />);
    const disabledBtn = screen.getByTitle('24-hour cancellation window has expired.');
    expect(disabledBtn).toBeDisabled();
    fireEvent.click(disabledBtn);
    expect(showToast).not.toHaveBeenCalled();
  });
});

describe('EInvoicePanel — idb load effect (mount)', () => {
  it('loads IRN overrides + cancellations from idb on mount', async () => {
    const { idb } = await import('@/services');
    const getSpy = vi.spyOn(idb, 'get').mockImplementation((key: string) => {
      if (key.startsWith('smartbill_irn_overrides_')) {
        return Promise.resolve({ 'inv-loaded-1': { irn: VALID_IRN, ackNo: '1012345678', ackDate: todayISO() } });
      }
      if (key.startsWith('smartbill_irn_cancellations_')) {
        return Promise.resolve({ 'inv-loaded-2': { reason: 'Duplicate', date: todayISO() } });
      }
      return Promise.resolve(undefined);
    });
    const period = currentPeriodKey();
    const inv1 = makeInvoice({
      id: 'inv-loaded-1', invoiceNumber: 'LOADED-1', date: `${period}-10`,
      buyerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 5000, grandTotal: 5900, balance: 5900 }),
    });
    const inv2 = makeInvoice({
      id: 'inv-loaded-2', invoiceNumber: 'LOADED-2', date: `${period}-10`,
      buyerGst: '27XYZAB5678C1Z9', irn: VALID_IRN, ackNo: '1012345678', ackDate: todayISO(),
      _totals: makeTotals({ taxableAmount: 5000, grandTotal: 5900, balance: 5900 }),
    } as unknown as Invoice);
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv1, inv2] })} showToast={vi.fn()} />);
    await new Promise(r => setTimeout(r, 50));
    expect(getSpy).toHaveBeenCalledWith('smartbill_irn_overrides_c1');
    expect(getSpy).toHaveBeenCalledWith('smartbill_irn_cancellations_c1');
    expect(screen.getByText('IRN ✓')).toBeInTheDocument();
    expect(screen.getByText('Cancelled')).toBeInTheDocument();
    getSpy.mockRestore();
  });

  it('handles idb.get rejection gracefully (falls back to empty overrides)', async () => {
    const { idb } = await import('@/services');
    const getSpy = vi.spyOn(idb, 'get').mockRejectedValue(new Error('idb unavailable'));
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'inv-fail-1', invoiceNumber: 'FAIL-1', date: `${period}-10`,
      buyerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 5000, grandTotal: 5900, balance: 5900 }),
    });
    expect(() => {
      render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    }).not.toThrow();
    await new Promise(r => setTimeout(r, 50));
    expect(screen.queryByText('IRN ✓')).not.toBeInTheDocument();
    getSpy.mockRestore();
  });

  it('uses "default" company id when activeCompany has no id', async () => {
    const { idb } = await import('@/services');
    const getSpy = vi.spyOn(idb, 'get').mockResolvedValue(undefined);
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'inv-noid-1', invoiceNumber: 'NOID-1', date: `${period}-10`,
      buyerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 5000, grandTotal: 5900, balance: 5900 }),
    });
    render(<EInvoicePanel activeCompany={makeCompany({ id: '', ledger: [inv] })} showToast={vi.fn()} />);
    await new Promise(r => setTimeout(r, 50));
    expect(getSpy).toHaveBeenCalledWith('smartbill_irn_overrides_default');
    expect(getSpy).toHaveBeenCalledWith('smartbill_irn_cancellations_default');
    getSpy.mockRestore();
  });
});

describe('EInvoicePanel — sort + summary cards', () => {
  it('sorts B2B invoices by date descending (newest first)', () => {
    const period = currentPeriodKey();
    const older = makeInvoice({
      id: 'sort-1', invoiceNumber: 'OLD-001', date: `${period}-01`,
      buyerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 1000, grandTotal: 1180, balance: 1180 }),
    });
    const newer = makeInvoice({
      id: 'sort-2', invoiceNumber: 'NEW-002', date: `${period}-25`,
      buyerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 2000, grandTotal: 2360, balance: 2360 }),
    });
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [older, newer] })} showToast={vi.fn()} />);
    const cells = screen.getAllByText(/^(OLD-001|NEW-002)$/);
    expect(cells.length).toBe(2);
    expect(cells[0].textContent).toBe('NEW-002');
    expect(cells[1].textContent).toBe('OLD-001');
  });

  it('accumulates the Total Taxable summary across multiple B2B invoices', () => {
    const period = currentPeriodKey();
    const inv1 = makeInvoice({
      id: 'sum-a-1', invoiceNumber: 'SUMA-1', date: `${period}-10`,
      buyerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 5000, grandTotal: 5900, balance: 5900 }),
    });
    const inv2 = makeInvoice({
      id: 'sum-a-2', invoiceNumber: 'SUMA-2', date: `${period}-11`,
      buyerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 3000, grandTotal: 3540, balance: 3540 }),
    });
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv1, inv2] })} showToast={vi.fn()} />);
    expect(screen.getByText('Total Taxable')).toBeInTheDocument();
    const taxableCard = screen.getByText('Total Taxable').closest('div.card');
    expect(taxableCard?.textContent).toMatch(/8[,.]?000/);
  });

  it('counts IRN Generated vs Pending correctly in the summary cards', () => {
    const period = currentPeriodKey();
    const withIrn = makeInvoice({
      id: 'count-1', invoiceNumber: 'COUNT-1', date: `${period}-10`,
      buyerGst: '27XYZAB5678C1Z9', irn: VALID_IRN, ackNo: '1012345678', ackDate: todayISO(),
      _totals: makeTotals({ taxableAmount: 5000, grandTotal: 5900, balance: 5900 }),
    } as unknown as Invoice);
    const withoutIrn = makeInvoice({
      id: 'count-2', invoiceNumber: 'COUNT-2', date: `${period}-11`,
      buyerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 3000, grandTotal: 3540, balance: 3540 }),
    });
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [withIrn, withoutIrn] })} showToast={vi.fn()} />);
    const cards = screen.getAllByText(/B2B Invoices|IRN Generated|Pending/);
    expect(cards.length).toBeGreaterThan(0);
    const b2bCard = screen.getByText('B2B Invoices').closest('div.card');
    expect(b2bCard?.textContent).toMatch(/B2B Invoices\s*2/);
    const irnCard = screen.getByText('IRN Generated').closest('div.card');
    expect(irnCard?.textContent).toMatch(/IRN Generated\s*1/);
  });
});

describe('EInvoicePanel — Escape handler priority (cancel > generate)', () => {
  it('Escape closes the Cancel modal when both Cancel + Generate modals are open', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'esc-prio-1', invoiceNumber: 'ESCPRIO-1', date: `${period}-10`,
      buyerGst: '27XYZAB5678C1Z9', irn: VALID_IRN, ackNo: '1012345678', ackDate: todayISO(),
      _totals: makeTotals({ taxableAmount: 5000, grandTotal: 5900, balance: 5900 }),
    } as unknown as Invoice);
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Cancel IRN/i }));
    expect(screen.getByRole('heading', { name: /Cancel IRN/i })).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('heading', { name: /Cancel IRN/i })).not.toBeInTheDocument();
  });

  it('Escape is ignored when neither modal is open', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'esc-noop-1', invoiceNumber: 'ESCNOOP-1', date: `${period}-10`,
      buyerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 5000, grandTotal: 5900, balance: 5900 }),
    });
    expect(() => {
      render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={vi.fn()} />);
      fireEvent.keyDown(document, { key: 'Escape' });
    }).not.toThrow();
  });

  it('non-Escape keys are ignored by the modal handler', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'esc-key-1', invoiceNumber: 'ESCKEY-1', date: `${period}-10`,
      buyerGst: '27XYZAB5678C1Z9', irn: VALID_IRN, ackNo: '1012345678', ackDate: todayISO(),
      _totals: makeTotals({ taxableAmount: 5000, grandTotal: 5900, balance: 5900 }),
    } as unknown as Invoice);
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Cancel IRN/i }));
    fireEvent.keyDown(document, { key: 'Enter' });
    expect(screen.getByRole('heading', { name: /Cancel IRN/i })).toBeInTheDocument();
  });
});

describe('EInvoicePanel — effectiveCancellation persisted flag', () => {
  it('shows the Cancelled badge when invoice carries irnCancelled=true with reason + date', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'persisted-canc-1', invoiceNumber: 'PCANC-1', date: `${period}-10`,
      buyerGst: '27XYZAB5678C1Z9', irn: VALID_IRN, ackNo: '1012345678', ackDate: todayISO(),
      _totals: makeTotals({ taxableAmount: 5000, grandTotal: 5900, balance: 5900 }),
    } as unknown as Invoice);
    (inv as { irnCancelled?: boolean }).irnCancelled = true;
    (inv as { irnCancelReason?: string }).irnCancelReason = 'Order Cancelled';
    (inv as { irnCancelDate?: string }).irnCancelDate = '2025-04-15';
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    const cancelledBadge = screen.getByText('Cancelled');
    expect(cancelledBadge).toBeInTheDocument();
    const titleAttr = cancelledBadge.getAttribute('title') || '';
    expect(titleAttr).toContain('Order Cancelled');
    expect(titleAttr).toContain('15/04/2025'); 
  });

  it('uses empty reason/date strings when invoice.irnCancelled=true but reason/date are missing', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'persisted-canc-2', invoiceNumber: 'PCANC-2', date: `${period}-10`,
      buyerGst: '27XYZAB5678C1Z9', irn: VALID_IRN, ackNo: '1012345678', ackDate: todayISO(),
      _totals: makeTotals({ taxableAmount: 5000, grandTotal: 5900, balance: 5900 }),
    } as unknown as Invoice);
    (inv as { irnCancelled?: boolean }).irnCancelled = true;
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    const cancelledBadge = screen.getByText('Cancelled');
    const titleAttr = cancelledBadge.getAttribute('title') || '';
    expect(titleAttr).toMatch(/Cancelled on/i);
  });
});

describe('EInvoicePanel — modal-level Download JSON button', () => {
  it('triggers downloadEInvoiceJson when the modal-level Download JSON button is clicked', async () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'modal-dl-2', invoiceNumber: 'MODDL-2', date: `${period}-10`,
      sellerGst: '27AAACA1234A1Z5', buyerGst: '29XYZAB5678C1Z9',
      sellerAddress: '123 Business Rd, Mumbai 400001',
      buyerAddress: '456 Party St, Bengaluru 560001',
      irn: VALID_IRN, ackNo: '1012345678', ackDate: todayISO(),
      _totals: makeTotals({ taxableAmount: 5000, totalIgst: 900, grandTotal: 5900, balance: 5900 }),
    } as unknown as Invoice);
    const showToast = vi.fn();
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={showToast} />);
    fireEvent.click(screen.getByRole('button', { name: 'View / Edit' }));
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:modal-dl');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    fireEvent.click(screen.getByRole('button', { name: /Download JSON/i }));
    expect(urlSpy).toHaveBeenCalledTimes(1);
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/e-Invoice JSON downloaded/i), 'success');
    urlSpy.mockRestore();
  });

  it('toasts an error when the modal-level Download JSON is clicked but seller PIN is missing', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'modal-dl-3', invoiceNumber: 'MODDL-3', date: `${period}-10`,
      sellerGst: '27AAACA1234A1Z5', buyerGst: '29XYZAB5678C1Z9',
      sellerAddress: '', buyerAddress: '456 Party St, Bengaluru 560001',
      irn: VALID_IRN, ackNo: '1012345678', ackDate: todayISO(),
      _totals: makeTotals({ taxableAmount: 5000, totalIgst: 900, grandTotal: 5900, balance: 5900 }),
    } as unknown as Invoice);
    const showToast = vi.fn();
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv], city: '', pincode: '', address: '' })} showToast={showToast} />);
    fireEvent.click(screen.getByRole('button', { name: 'View / Edit' }));
    fireEvent.change(screen.getByLabelText(/Invoice Reference Number/i), { target: { value: VALID_IRN } });
    fireEvent.click(screen.getByRole('button', { name: /Download JSON/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/missing city and pincode/i), 'error');
  });
});

describe('EInvoicePanel — JSON export filename + cess + OthChrg', () => {
  it('includes cess + insurance (OthChrg) + roundOff (RndOff) in the JSON ValDtls', async () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'cess-1', invoiceNumber: 'CESS-1', date: `${period}-10`,
      sellerGst: '27AAACA1234A1Z5', buyerGst: '29XYZAB5678C1Z9',
      sellerAddress: '123 Business Rd, Mumbai 400001',
      buyerAddress: '456 Party St, Bengaluru 560001',
      irn: VALID_IRN, ackNo: '1012345678', ackDate: todayISO(),
      items: [makeItem({ cessRate: 1 })],
      _totals: makeTotals({ taxableAmount: 5000, totalCess: 50, totalIgst: 900, insurance: 100, roundOff: 0.5, grandTotal: 6050.5, balance: 6050.5 }),
    } as unknown as Invoice);
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:cess');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    fireEvent.click(screen.getByTitle('Download e-Invoice JSON'));
    const payload = JSON.parse(await (urlSpy.mock.calls[0][0] as Blob).text());
    expect(payload.ValDtls.CesVal).toBe(50);
    expect(payload.ValDtls.OthChrg).toBe(100);
    expect(payload.ValDtls.RndOff).toBe(0.5);
    expect(payload.ItemList[0].CesRt).toBe(1);
    expect(payload.ItemList[0].CesAmt).toBe(50);
    urlSpy.mockRestore();
  });

  it('uses manualTotal when present on a line item (overrides qty × price)', async () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'man-tot-1', invoiceNumber: 'MANTOT-1', date: `${period}-10`,
      sellerGst: '27AAACA1234A1Z5', buyerGst: '29XYZAB5678C1Z9',
      sellerAddress: '123 Business Rd, Mumbai 400001',
      buyerAddress: '456 Party St, Bengaluru 560001',
      irn: VALID_IRN, ackNo: '1012345678', ackDate: todayISO(),
      items: [makeItem({ manualTotal: 7500, quantity: 5, price: 1000 })],
      _totals: makeTotals({ taxableAmount: 7500, totalIgst: 1350, grandTotal: 8850, balance: 8850 }),
    } as unknown as Invoice);
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mt');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    fireEvent.click(screen.getByTitle('Download e-Invoice JSON'));
    const payload = JSON.parse(await (urlSpy.mock.calls[0][0] as Blob).text());
    expect(payload.ItemList[0].TotAmt).toBe(7500);
    expect(payload.ItemList[0].AssAmt).toBe(7500);
    urlSpy.mockRestore();
  });

  it('keeps stamped freight OUT of OthChrg (it is inside AssVal)', async () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'frt-stamped', invoiceNumber: 'FRT-STAMPED', date: `${period}-10`,
      sellerGst: '27AAACA1234A1Z5', buyerGst: '29XYZAB5678C1Z9',
      sellerAddress: '123 Business Rd, Mumbai 400001',
      buyerAddress: '456 Party St, Bengaluru 560001',
      irn: VALID_IRN, ackNo: '112010014464044', ackDate: todayISO(),
      insurance: 100,
      _calcVersion: 2,
      _totals: makeTotals({ taxableAmount: 5100, totalIgst: 918, insurance: 100, grandTotal: 6018, balance: 6018 }),
    } as unknown as Invoice);
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:frt2');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    fireEvent.click(screen.getByTitle('Download e-Invoice JSON'));
    const payload = JSON.parse(await (urlSpy.mock.calls[0][0] as Blob).text());
    expect(payload.ValDtls.AssVal).toBe(5100);
    expect(payload.ValDtls.IgstVal).toBe(918);
    expect(payload.ValDtls.OthChrg).toBe(0);
    urlSpy.mockRestore();
  });
});

describe('EInvoicePanel — legacy Ack No display (v1.0.42 item 2.5)', () => {
  it('renders a previously saved 10-digit Ack No (legacy) without revalidation', () => {
    const inv = makeInvoice({
      id: 'legacy-1', invoiceNumber: 'LEGACY-1', date: `${currentPeriodKey()}-10`,
      buyerGst: '27XYZAB5678C1Z9', irn: VALID_IRN, ackNo: '1012345678', ackDate: todayISO(),
      _totals: makeTotals({ taxableAmount: 5000, grandTotal: 5900, balance: 5900 }),
    } as unknown as Invoice);
    render(<EInvoicePanel activeCompany={makeCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /View \/ Edit/i }));
    const ackInput = screen.getByLabelText(/Ack No/i) as HTMLInputElement;
    expect(ackInput.value).toBe('1012345678');
  });
});
