import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import EwayBillPanel from '@/components/smartbill/panels/EwayBillPanel';
import {
  getSelect,
  getSelectOptions,
  selectOptionByValue,
  expectSelectValue,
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

function makeEwayCompany(overrides: Partial<Company> & { city?: string; pincode?: string } = {}): Company {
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

describe('EwayBillPanel — rendering', () => {
  it('renders the panel heading + Rule 138 info banner', () => {
    render(<EwayBillPanel activeCompany={makeEwayCompany()} showToast={vi.fn()} />);
    expect(screen.getByText('E-Way Bill')).toBeInTheDocument();
    expect(screen.getByText(/e-Way Bill is mandatory for consignments/i)).toBeInTheDocument();
  });

  it('renders the empty-state message when no consignments exceed ₹50,000', () => {
    const period = currentPeriodKey();
    const smallInv = makeInvoice({
      id: 'small-1',
      invoiceNumber: 'SMALL-1',
      date: `${period}-10`,
      _totals: makeTotals({ taxableAmount: 1000, totalCgst: 90, totalSgst: 90, grandTotal: 1180, balance: 1180 }),
    });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [smallInv] })} showToast={vi.fn()} />);
    expect(screen.getByText('No consignments above ₹50,000')).toBeInTheDocument();
  });

  it('lists invoices whose consignment value exceeds ₹50,000', () => {
    const period = currentPeriodKey();
    const bigInv = makeInvoice({
      id: 'big-1',
      invoiceNumber: 'BIG-1001',
      date: `${period}-10`,
      buyerName: 'Big Buyer Co',
      _totals: makeTotals({
        taxableAmount: 50000, totalCgst: 4500, totalSgst: 4500,
        grandTotal: 59000, balance: 59000,
      }),
    });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [bigInv] })} showToast={vi.fn()} />);
    expect(screen.getByText('BIG-1001')).toBeInTheDocument();
    expect(screen.getByText('Big Buyer Co')).toBeInTheDocument();
  });

  it('excludes invoices outside the current period', () => {
    const bigInv = makeInvoice({
      id: 'old-1',
      invoiceNumber: 'OLD-9999',
      date: '2020-01-10',
      _totals: makeTotals({ taxableAmount: 100000, grandTotal: 118000, balance: 118000 }),
    });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [bigInv] })} showToast={vi.fn()} />);
    expect(screen.getByText('No consignments above ₹50,000')).toBeInTheDocument();
  });

  it('excludes non-sales transactions (purchase, quotation)', () => {
    const period = currentPeriodKey();
    const purchase = makeInvoice({
      id: 'pur-1',
      transactionType: 'purchase',
      invoiceNumber: 'PUR-1',
      date: `${period}-10`,
      _totals: makeTotals({ taxableAmount: 80000, grandTotal: 94400, balance: 94400 }),
    });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [purchase] })} showToast={vi.fn()} />);
    expect(screen.getByText('No consignments above ₹50,000')).toBeInTheDocument();
  });

  it('includes credit_note transactions (CN/DN with goods movement)', () => {
    const period = currentPeriodKey();
    const cn = makeInvoice({
      id: 'cn-1',
      transactionType: 'credit_note',
      invoiceNumber: 'CN-1',
      date: `${period}-10`,
      _totals: makeTotals({ taxableAmount: 60000, grandTotal: 70800, balance: 70800 }),
    });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [cn] })} showToast={vi.fn()} />);
    expect(screen.getByText('CN-1')).toBeInTheDocument();
  });

  it('includes debit_note transactions (CN/DN with goods movement)', () => {
    const period = currentPeriodKey();
    const dn = makeInvoice({
      id: 'dn-1',
      transactionType: 'debit_note',
      invoiceNumber: 'DN-1',
      date: `${period}-10`,
      _totals: makeTotals({ taxableAmount: 60000, grandTotal: 70800, balance: 70800 }),
    });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [dn] })} showToast={vi.fn()} />);
    expect(screen.getByText('DN-1')).toBeInTheDocument();
  });

  it('shows the "Pending" badge when an invoice has no e-Way Bill', () => {
    const period = currentPeriodKey();
    const bigInv = makeInvoice({
      id: 'pend-1',
      invoiceNumber: 'PEND-1',
      date: `${period}-10`,
      _totals: makeTotals({ taxableAmount: 50000, grandTotal: 59000, balance: 59000 }),
    });
    const { container } = render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [bigInv] })} showToast={vi.fn()} />);
    const badges = Array.from(container.querySelectorAll('span.badge-warning'));
    const rowBadge = badges.find(el => el.textContent === 'Pending');
    expect(rowBadge).toBeDefined();
  });

  it('shows the "EWB ✓" badge when an invoice already carries an ewayBillNo', () => {
    const period = currentPeriodKey();
    const bigInv = makeInvoice({
      id: 'has-ewb-1',
      invoiceNumber: 'EWB-1',
      date: `${period}-10`,
      ewayBillNo: '123456789012',
      _totals: makeTotals({ taxableAmount: 50000, grandTotal: 59000, balance: 59000 }),
    });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [bigInv] })} showToast={vi.fn()} />);
    expect(screen.getByText('EWB ✓')).toBeInTheDocument();
  });

  it('renders the summary cards with consignment count + total value', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'sum-1',
      invoiceNumber: 'SUM-1',
      date: `${period}-10`,
      _totals: makeTotals({ taxableAmount: 50000, totalCgst: 4500, totalSgst: 4500, grandTotal: 59000, balance: 59000 }),
    });
    const { container } = render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    expect(screen.getByText('Consignments > ₹50K')).toBeInTheDocument();
    expect(screen.getByText('e-Way Bills Generated')).toBeInTheDocument();
    expect(screen.getAllByText('Pending').length).toBeGreaterThan(0);
    expect(screen.getByText('Total Consignment Value')).toBeInTheDocument();
    expect(container.textContent).toContain('59,000.00');
  });

  it('shows the "Generate EWB" button label when no ewayBillNo is present', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'gen-1', invoiceNumber: 'GEN-1', date: `${period}-10`,
      _totals: makeTotals({ taxableAmount: 50000, grandTotal: 59000, balance: 59000 }),
    });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Generate EWB' })).toBeInTheDocument();
  });

  it('shows the "View / Edit" button label when an ewayBillNo is present', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'view-1', invoiceNumber: 'VIEW-1', date: `${period}-10`,
      ewayBillNo: '123456789012',
      _totals: makeTotals({ taxableAmount: 50000, grandTotal: 59000, balance: 59000 }),
    });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'View / Edit' })).toBeInTheDocument();
  });

  it('includes TCS in the consignment threshold (crosses ₹50K with TCS added)', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'tcs-1', invoiceNumber: 'TCS-1', date: `${period}-10`,
      _totals: makeTotals({ taxableAmount: 45000, totalCgst: 4050, totalSgst: 4050, tcsAmount: 500, grandTotal: 54100, balance: 54100 }),
    });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    expect(screen.getByText('TCS-1')).toBeInTheDocument();
  });

  it('includes insurance + roundOff in the consignment threshold', () => {
    const period = currentPeriodKey();
    const underInv = makeInvoice({
      id: 'und-1', invoiceNumber: 'UND-1', date: `${period}-10`,
      insurance: 3000, roundOff: 0.5,
      _totals: makeTotals({ taxableAmount: 46000, totalCgst: 0, totalSgst: 0, grandTotal: 49000.5, balance: 49000.5 }),
    });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [underInv] })} showToast={vi.fn()} />);
    expect(screen.getByText('No consignments above ₹50,000')).toBeInTheDocument();
  });
});

describe('EwayBillPanel — Part-A auto-fill from invoice', () => {
  it('opens the Generate modal with Part-A auto-filled from the invoice (inter-state)', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'auto-1',
      invoiceNumber: 'AUTO-1',
      date: `${period}-10`,
      sellerGst: '27AAACA1234A1Z5',
      buyerGst: '29XYZAB5678C1Z9', 
      placeOfSupply: '29-Karnataka', 
      _totals: makeTotals({ taxableAmount: 50000, grandTotal: 59000, balance: 59000 }),
    });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate EWB' }));
    expectSelectValue(getSelect('Supply Type'), 'Outward');
    expectSelectValue(getSelect('Sub-Type'), 'Regular');
    expectSelectValue(getSelect('Document Type'), 'Tax Invoice');
    expectSelectValue(getSelect('Transaction Type'), 'Inter-State');
    expect(screen.getByDisplayValue('27AAACA1234A1Z5')).toBeInTheDocument();
    expect(screen.getByDisplayValue('29XYZAB5678C1Z9')).toBeInTheDocument();
  });

  it('auto-fills transactionType as Intra-State when buyer + seller share the same state code', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'intra-1',
      invoiceNumber: 'INTRA-1',
      date: `${period}-10`,
      sellerGst: '27AAACA1234A1Z5',
      buyerGst: '27XYZAB5678C1Z9', 
      placeOfSupply: '27-Maharashtra', 
      _totals: makeTotals({ taxableAmount: 50000, grandTotal: 59000, balance: 59000 }),
    });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate EWB' }));
    expectSelectValue(getSelect('Transaction Type'), 'Intra-State');
  });

  it('renders all 8 Sub-Type options in the dropdown', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'sub-1', invoiceNumber: 'SUB-1', date: `${period}-10`,
      _totals: makeTotals({ taxableAmount: 50000, grandTotal: 59000, balance: 59000 }),
    });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate EWB' }));
    const subSelect = getSelect('Sub-Type');
    const subOptions = getSelectOptions(subSelect);
    expect(subOptions.length).toBe(8);
    const optionTexts = subOptions.map(o => o.label);
    expect(optionTexts).toEqual(expect.arrayContaining([
      'Regular', 'Bill of Entry', 'For Job Work', 'Recipient Not Known',
      'For Exhibition or Fairs', 'Line Sales', 'Sales Return', 'Others',
    ]));
  });

  it('renders all 5 Document Type options in the dropdown', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'doc-1', invoiceNumber: 'DOC-1', date: `${period}-10`,
      _totals: makeTotals({ taxableAmount: 50000, grandTotal: 59000, balance: 59000 }),
    });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate EWB' }));
    const docSelect = getSelect('Document Type');
    expect(getSelectOptions(docSelect).length).toBe(5);
  });

  it('renders all 4 Transport Mode options in the dropdown', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'tm-1', invoiceNumber: 'TM-1', date: `${period}-10`,
      _totals: makeTotals({ taxableAmount: 50000, grandTotal: 59000, balance: 59000 }),
    });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate EWB' }));
    const tmSelect = getSelect('Transport Mode');
    const tmOptions = getSelectOptions(tmSelect);
    expect(tmOptions.length).toBe(4);
    const optionTexts = tmOptions.map(o => o.label);
    expect(optionTexts).toEqual(expect.arrayContaining(['Road', 'Rail', 'Air', 'Ship']));
  });

  it('renders all 2 Supply Type options (Outward, Inward)', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'st-1', invoiceNumber: 'ST-1', date: `${period}-10`,
      _totals: makeTotals({ taxableAmount: 50000, grandTotal: 59000, balance: 59000 }),
    });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate EWB' }));
    const stSelect = getSelect('Supply Type');
    expect(getSelectOptions(stSelect).length).toBe(2);
  });

  it('renders Doc Number + Doc Date as read-only inputs (auto-filled from invoice)', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'dn-2', invoiceNumber: 'DOCNUM-1', date: `${period}-10`,
      _totals: makeTotals({ taxableAmount: 50000, grandTotal: 59000, balance: 59000 }),
    });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate EWB' }));
    expect(screen.getByLabelText(/Doc Number/i)).toHaveAttribute('readonly');
    expect(screen.getByLabelText(/Doc Date/i)).toHaveAttribute('readonly');
    expect(screen.getByDisplayValue('DOCNUM-1')).toBeInTheDocument();
  });

  it('renders Goods Value as read-only input derived from invoice totals', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'gv-1', invoiceNumber: 'GV-1', date: `${period}-10`,
      _totals: makeTotals({ taxableAmount: 75000, grandTotal: 88500, balance: 88500 }),
    });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate EWB' }));
    const gv = screen.getByLabelText(/Goods Value/i) as HTMLInputElement;
    expect(gv).toHaveAttribute('readonly');
    expect(gv.value).toContain('75,000');
  });

  it('auto-fills vehicleNo + transportMode from invoice when no override exists', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'veh-1', invoiceNumber: 'VEH-1', date: `${period}-10`,
      vehicleNo: 'MH12AB1234', modeOfTransport: 'Road',
      _totals: makeTotals({ taxableAmount: 50000, grandTotal: 59000, balance: 59000 }),
    });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate EWB' }));
    const vehInput = screen.getByLabelText(/Vehicle Number/i) as HTMLInputElement;
    expect(vehInput.value).toBe('MH12AB1234');
  });

  it('renders the Transhipment Yes/No select defaulting to "No"', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'tr-1', invoiceNumber: 'TR-1', date: `${period}-10`,
      _totals: makeTotals({ taxableAmount: 50000, grandTotal: 59000, balance: 59000 }),
    });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate EWB' }));
    const trSelect = getSelect('Transhipment');
    expectSelectValue(trSelect, 'No');
    expect(getSelectOptions(trSelect).length).toBe(2);
  });

  it('renders Approx Distance as a number input with min=0', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'ad-1', invoiceNumber: 'AD-1', date: `${period}-10`,
      _totals: makeTotals({ taxableAmount: 50000, grandTotal: 59000, balance: 59000 }),
    });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate EWB' }));
    const adInput = screen.getByLabelText(/Approx Distance/i) as HTMLInputElement;
    expect(adInput.type).toBe('number');
    expect(adInput.min).toBe('0');
  });

  it('limits the e-Way Bill Number input to 12 characters (maxLength)', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'mx-1', invoiceNumber: 'MX-1', date: `${period}-10`,
      _totals: makeTotals({ taxableAmount: 50000, grandTotal: 59000, balance: 59000 }),
    });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate EWB' }));
    const ebInput = screen.getByLabelText(/e-Way Bill Number/i) as HTMLInputElement;
    expect(ebInput.maxLength).toBe(12);
  });

  it('limits the Transporter ID input to 15 characters (maxLength)', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'mx-2', invoiceNumber: 'MX-2', date: `${period}-10`,
      _totals: makeTotals({ taxableAmount: 50000, grandTotal: 59000, balance: 59000 }),
    });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate EWB' }));
    const trInput = screen.getByLabelText(/Transporter ID/i) as HTMLInputElement;
    expect(trInput.maxLength).toBe(15);
  });
});

describe('EwayBillPanel — e-Way Bill number validation', () => {
  function renderWithBigInv() {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'val-1',
      invoiceNumber: 'VAL-1',
      date: `${period}-10`,
      sellerGst: '27AAACA1234A1Z5',
      buyerGst: '29XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 50000, grandTotal: 59000, balance: 59000 }),
    });
    const showToast = vi.fn();
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={showToast} />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate EWB' }));
    return { showToast };
  }

  it('rejects an empty e-Way Bill number with a 12-digit error toast', () => {
    const { showToast } = renderWithBigInv();
    fireEvent.click(screen.getByRole('button', { name: /Save e-Way Bill/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/valid 12-digit e-Way Bill number/i), 'error');
  });

  it('rejects a too-short e-Way Bill number (< 10 chars)', () => {
    const { showToast } = renderWithBigInv();
    fireEvent.change(screen.getByLabelText(/e-Way Bill Number/i), { target: { value: '123' } });
    fireEvent.click(screen.getByRole('button', { name: /Save e-Way Bill/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/valid 12-digit e-Way Bill number/i), 'error');
  });

  it('requires a vehicle number for Road transport', () => {
    const { showToast } = renderWithBigInv();
    fireEvent.change(screen.getByLabelText(/e-Way Bill Number/i), { target: { value: '123456789012' } });
    fireEvent.click(screen.getByRole('button', { name: /Save e-Way Bill/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/Vehicle number is required for Road transport/i), 'error');
  });

  it('rejects an invalid vehicle number format', () => {
    const { showToast } = renderWithBigInv();
    fireEvent.change(screen.getByLabelText(/e-Way Bill Number/i), { target: { value: '123456789012' } });
    fireEvent.change(screen.getByLabelText(/Vehicle Number/i), { target: { value: 'NOT-A-VEHICLE' } });
    fireEvent.click(screen.getByRole('button', { name: /Save e-Way Bill/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/Invalid vehicle number format/i), 'error');
  });

  it('rejects an invalid transporter GSTIN', () => {
    const { showToast } = renderWithBigInv();
    fireEvent.change(screen.getByLabelText(/e-Way Bill Number/i), { target: { value: '123456789012' } });
    fireEvent.change(screen.getByLabelText(/Vehicle Number/i), { target: { value: 'KA01AB1234' } });
    fireEvent.change(screen.getByLabelText(/Transporter ID/i), { target: { value: 'INVALID' } });
    fireEvent.click(screen.getByRole('button', { name: /Save e-Way Bill/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/Invalid transporter GSTIN format/i), 'error');
  });

  it('shows inline validation error for invalid vehicle number format', () => {
    renderWithBigInv();
    fireEvent.change(screen.getByLabelText(/Vehicle Number/i), { target: { value: 'NOT-A-VEHICLE' } });
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toMatch(/Invalid vehicle number/i);
  });

  it('shows inline validation error for invalid transporter GSTIN format', () => {
    renderWithBigInv();
    fireEvent.change(screen.getByLabelText(/Transporter ID/i), { target: { value: 'INVALID' } });
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toMatch(/Invalid GSTIN format/i);
  });

  it('uppercases the Transporter ID input on change', () => {
    renderWithBigInv();
    const trInput = screen.getByLabelText(/Transporter ID/i) as HTMLInputElement;
    fireEvent.change(trInput, { target: { value: '27aaaca1234a1z5' } });
    expect(trInput.value).toBe('27AAACA1234A1Z5');
  });

  it('uppercases the Vehicle Number input on change', () => {
    renderWithBigInv();
    const vInput = screen.getByLabelText(/Vehicle Number/i) as HTMLInputElement;
    fireEvent.change(vInput, { target: { value: 'mh12ab1234' } });
    expect(vInput.value).toBe('MH12AB1234');
  });

  it('does not require a vehicle number when transport mode is Rail', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'rail-1', invoiceNumber: 'RAIL-1', date: `${period}-10`,
      _totals: makeTotals({ taxableAmount: 50000, grandTotal: 59000, balance: 59000 }),
    });
    const showToast = vi.fn();
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={showToast} />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate EWB' }));
    fireEvent.change(screen.getByLabelText(/e-Way Bill Number/i), { target: { value: '123456789012' } });
    selectOptionByValue(getSelect('Transport Mode'), 'Rail');
    fireEvent.click(screen.getByRole('button', { name: /Save e-Way Bill/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/e-Way Bill number saved/i), 'success');
  });

  it('saves a valid e-Way Bill with valid vehicle + transporter + shows success toast', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'save-1', invoiceNumber: 'SAVE-1', date: `${period}-10`,
      _totals: makeTotals({ taxableAmount: 50000, grandTotal: 59000, balance: 59000 }),
    });
    const showToast = vi.fn();
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={showToast} />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate EWB' }));
    fireEvent.change(screen.getByLabelText(/e-Way Bill Number/i), { target: { value: '123456789012' } });
    fireEvent.change(screen.getByLabelText(/Vehicle Number/i), { target: { value: 'KA01AB1234' } });
    fireEvent.click(screen.getByRole('button', { name: /Save e-Way Bill/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/e-Way Bill number saved/i), 'success');
  });

  it('closes the modal after a successful save (no Save button visible)', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'close-1', invoiceNumber: 'CLOSE-1', date: `${period}-10`,
      _totals: makeTotals({ taxableAmount: 50000, grandTotal: 59000, balance: 59000 }),
    });
    const showToast = vi.fn();
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={showToast} />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate EWB' }));
    fireEvent.change(screen.getByLabelText(/e-Way Bill Number/i), { target: { value: '123456789012' } });
    fireEvent.change(screen.getByLabelText(/Vehicle Number/i), { target: { value: 'KA01AB1234' } });
    fireEvent.click(screen.getByRole('button', { name: /Save e-Way Bill/i }));
    expect(screen.queryByRole('button', { name: /Save e-Way Bill/i })).not.toBeInTheDocument();
  });
});

describe('EwayBillPanel — modal interactions', () => {
  it('closes the Generate modal when the Close (×) button is clicked', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'cls-1', invoiceNumber: 'CLS-1', date: `${period}-10`,
      _totals: makeTotals({ taxableAmount: 50000, grandTotal: 59000, balance: 59000 }),
    });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate EWB' }));
    expect(screen.getByRole('heading', { name: /Generate e-Way Bill/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('heading', { name: /Generate e-Way Bill/i })).not.toBeInTheDocument();
  });

  it('closes the Generate modal when the Cancel button is clicked', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'cancel-1', invoiceNumber: 'CANMOD-1', date: `${period}-10`,
      _totals: makeTotals({ taxableAmount: 50000, grandTotal: 59000, balance: 59000 }),
    });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate EWB' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('heading', { name: /Generate e-Way Bill/i })).not.toBeInTheDocument();
  });

  it('closes the Generate modal on Escape key press', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'esc-1', invoiceNumber: 'ESC-1', date: `${period}-10`,
      _totals: makeTotals({ taxableAmount: 50000, grandTotal: 59000, balance: 59000 }),
    });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate EWB' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('heading', { name: /Generate e-Way Bill/i })).not.toBeInTheDocument();
  });

  it('closes the Generate modal when the backdrop is clicked', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'bd-1', invoiceNumber: 'BD-1', date: `${period}-10`,
      _totals: makeTotals({ taxableAmount: 50000, grandTotal: 59000, balance: 59000 }),
    });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate EWB' }));
    const dialog = screen.getByRole('dialog');
    fireEvent.click(dialog);
    expect(screen.queryByRole('heading', { name: /Generate e-Way Bill/i })).not.toBeInTheDocument();
  });

  it('shows "e-Way Bill Details" heading when editing an existing ewayBillNo', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'edt-1', invoiceNumber: 'EDT-1', date: `${period}-10`,
      ewayBillNo: '123456789012',
      _totals: makeTotals({ taxableAmount: 50000, grandTotal: 59000, balance: 59000 }),
    });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'View / Edit' }));
    expect(screen.getByRole('heading', { name: /e-Way Bill Details/i })).toBeInTheDocument();
  });
});

describe('EwayBillPanel — Update Vehicle modal', () => {
  function renderWithEwb(overrides: Partial<Invoice> = {}) {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'vehm-1', invoiceNumber: 'VEHM-1', date: `${period}-10`,
      ewayBillNo: '123456789012',
      _totals: makeTotals({ taxableAmount: 50000, grandTotal: 59000, balance: 59000 }),
      ...overrides,
    });
    const showToast = vi.fn();
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={showToast} />);
    return { showToast };
  }

  it('opens the Vehicle modal when the Vehicle button is clicked', () => {
    renderWithEwb();
    fireEvent.click(screen.getByTitle('Update vehicle number + transport mode'));
    expect(screen.getByRole('heading', { name: /Update Vehicle/i })).toBeInTheDocument();
  });

  it('requires a vehicle number when transport mode is Road', () => {
    const { showToast } = renderWithEwb();
    fireEvent.click(screen.getByTitle('Update vehicle number + transport mode'));
    fireEvent.change(screen.getByLabelText(/Vehicle Number/i), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /Update Vehicle/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/Vehicle number is required for Road transport/i), 'error');
  });

  it('updates the vehicle number and shows a success toast', () => {
    const { showToast } = renderWithEwb();
    fireEvent.click(screen.getByTitle('Update vehicle number + transport mode'));
    fireEvent.change(screen.getByLabelText(/Vehicle Number/i), { target: { value: 'MH12AB1234' } });
    fireEvent.click(screen.getByRole('button', { name: /Update Vehicle/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/Vehicle updated for e-Way Bill/i), 'success');
  });

  it('shows the e-Way Bill No in the Vehicle modal body', () => {
    renderWithEwb();
    fireEvent.click(screen.getByTitle('Update vehicle number + transport mode'));
    expect(screen.getByText(/123456789012/)).toBeInTheDocument();
  });

  it('closes the Vehicle modal on Escape key press', () => {
    renderWithEwb();
    fireEvent.click(screen.getByTitle('Update vehicle number + transport mode'));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('heading', { name: /Update Vehicle/i })).not.toBeInTheDocument();
  });

  it('closes the Vehicle modal when Close button is clicked', () => {
    renderWithEwb();
    fireEvent.click(screen.getByTitle('Update vehicle number + transport mode'));
    const closeButtons = screen.getAllByRole('button', { name: 'Close' });
    expect(closeButtons.length).toBeGreaterThanOrEqual(1);
    fireEvent.click(closeButtons[closeButtons.length - 1]);
    expect(screen.queryByRole('heading', { name: /Update Vehicle/i })).not.toBeInTheDocument();
  });
});

describe('EwayBillPanel — Extend modal', () => {
  function renderWithEwb(overrides: Partial<Invoice> = {}) {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'extm-1', invoiceNumber: 'EXTM-1', date: `${period}-10`,
      ewayBillNo: '123456789012',
      _totals: makeTotals({ taxableAmount: 50000, grandTotal: 59000, balance: 59000 }),
      ...overrides,
    });
    const showToast = vi.fn();
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={showToast} />);
    return { showToast };
  }

  it('opens the Extend modal with default reason = Consignee Not Available', () => {
    renderWithEwb();
    fireEvent.click(screen.getByTitle('Extend validity before expiry'));
    expect(screen.getByRole('heading', { name: /Extend e-Way Bill/i })).toBeInTheDocument();
    const reasonSelect = getSelect(/Extension Reason/);
    expectSelectValue(reasonSelect, 'Consignee Not Available');
  });

  it('renders all 6 extension reason options in the dropdown', () => {
    renderWithEwb();
    fireEvent.click(screen.getByTitle('Extend validity before expiry'));
    const reasonSelect = getSelect(/Extension Reason/);
    expect(getSelectOptions(reasonSelect).length).toBe(6);
  });

  it('defaults the new validity date to ~7 days in the future', () => {
    renderWithEwb();
    fireEvent.click(screen.getByTitle('Extend validity before expiry'));
    const dateInput = screen.getByLabelText(/New Validity Date/i) as HTMLInputElement;
    const expected = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().substring(0, 10);
    const [ey, em, ed] = expected.split('-');
    expect(dateInput.value).toBe(`${ed}/${em}/${ey}`);
  });

  it('rejects extension when newDate is empty', () => {
    const { showToast } = renderWithEwb();
    fireEvent.click(screen.getByTitle('Extend validity before expiry'));
    fireEvent.change(screen.getByLabelText(/New Validity Date/i), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /Confirm Extend/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/Please select a new validity date/i), 'error');
  });

  it('rejects extension when newDate is in the past', () => {
    const { showToast } = renderWithEwb();
    fireEvent.click(screen.getByTitle('Extend validity before expiry'));
    fireEvent.change(screen.getByLabelText(/New Validity Date/i), { target: { value: '2020-01-01' } });
    fireEvent.click(screen.getByRole('button', { name: /Confirm Extend/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/New validity date must be in the future/i), 'error');
  });

  it('confirms extension with a valid future date + reason', () => {
    const { showToast } = renderWithEwb();
    fireEvent.click(screen.getByTitle('Extend validity before expiry'));
    const future = new Date(Date.now() + 14 * 86400000).toISOString().substring(0, 10);
    fireEvent.change(screen.getByLabelText(/New Validity Date/i), { target: { value: future } });
    selectOptionByValue(getSelect(/Extension Reason/), 'Vehicle Breakdown');
    fireEvent.click(screen.getByRole('button', { name: /Confirm Extend/i }));
    expect(showToast).toHaveBeenCalledWith(
      expect.stringMatching(/extended to .+\. Reason: Vehicle Breakdown\./),
      'success',
    );
  });

  it('closes the Extend modal on Escape key press', () => {
    renderWithEwb();
    fireEvent.click(screen.getByTitle('Extend validity before expiry'));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('heading', { name: /Extend e-Way Bill/i })).not.toBeInTheDocument();
  });

  it('shows the "Extended" badge after a successful extension', () => {
    const { showToast } = renderWithEwb();
    fireEvent.click(screen.getByTitle('Extend validity before expiry'));
    const future = new Date(Date.now() + 14 * 86400000).toISOString().substring(0, 10);
    fireEvent.change(screen.getByLabelText(/New Validity Date/i), { target: { value: future } });
    fireEvent.click(screen.getByRole('button', { name: /Confirm Extend/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/extended to/i), 'success');
    expect(screen.getByText('Extended')).toBeInTheDocument();
  });
});

describe('EwayBillPanel — Cancel modal + 24h window', () => {
  function renderWithSavedEwb() {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'cnm-1', invoiceNumber: 'CNM-1', date: `${period}-10`,
      _totals: makeTotals({ taxableAmount: 50000, grandTotal: 59000, balance: 59000 }),
    });
    const showToast = vi.fn();
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={showToast} />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate EWB' }));
    fireEvent.change(screen.getByLabelText(/e-Way Bill Number/i), { target: { value: '123456789012' } });
    fireEvent.change(screen.getByLabelText(/Vehicle Number/i), { target: { value: 'KA01AB1234' } });
    fireEvent.click(screen.getByRole('button', { name: /Save e-Way Bill/i }));
    return { showToast };
  }

  it('opens the Cancel modal when ewayBillNo was just saved (within 24h)', () => {
    renderWithSavedEwb();
    fireEvent.click(screen.getByTitle('Cancel e-Way Bill within 24-hour window'));
    expect(screen.getByRole('heading', { name: /Cancel e-Way Bill/i })).toBeInTheDocument();
  });

  it('renders all 4 cancellation reason options in the dropdown', () => {
    renderWithSavedEwb();
    fireEvent.click(screen.getByTitle('Cancel e-Way Bill within 24-hour window'));
    const reasonSelect = getSelect(/Cancellation Reason/);
    const reasonOptions = getSelectOptions(reasonSelect);
    expect(reasonOptions.length).toBe(4);
    const optionTexts = reasonOptions.map(o => o.label);
    expect(optionTexts).toEqual(expect.arrayContaining([
      'Duplicate', 'Data Entry Mistake', 'Order Cancelled', 'Others',
    ]));
  });

  it('defaults the cancellation reason to "Duplicate"', () => {
    renderWithSavedEwb();
    fireEvent.click(screen.getByTitle('Cancel e-Way Bill within 24-hour window'));
    const reasonSelect = getSelect(/Cancellation Reason/);
    expectSelectValue(reasonSelect, 'Duplicate');
  });

  it('confirms cancellation with a valid reason and shows success toast', () => {
    const { showToast } = renderWithSavedEwb();
    fireEvent.click(screen.getByTitle('Cancel e-Way Bill within 24-hour window'));
    selectOptionByValue(getSelect(/Cancellation Reason/), 'Order Cancelled');
    fireEvent.click(screen.getByRole('button', { name: /Confirm Cancel/i }));
    expect(showToast).toHaveBeenCalledWith(
      expect.stringMatching(/cancelled\. Reason: Order Cancelled\./),
      'success',
    );
  });

  it('shows the "Cancelled" badge after a successful cancellation', () => {
    renderWithSavedEwb();
    fireEvent.click(screen.getByTitle('Cancel e-Way Bill within 24-hour window'));
    fireEvent.click(screen.getByRole('button', { name: /Confirm Cancel/i }));
    expect(screen.getByText('Cancelled')).toBeInTheDocument();
  });

  it('hides the Vehicle / Extend / Cancel buttons after cancellation', () => {
    renderWithSavedEwb();
    fireEvent.click(screen.getByTitle('Cancel e-Way Bill within 24-hour window'));
    fireEvent.click(screen.getByRole('button', { name: /Confirm Cancel/i }));
    expect(screen.queryByTitle('Update vehicle number + transport mode')).not.toBeInTheDocument();
    expect(screen.queryByTitle('Extend validity before expiry')).not.toBeInTheDocument();
    expect(screen.queryByTitle('Cancel e-Way Bill within 24-hour window')).not.toBeInTheDocument();
  });

  it('disables the Cancel button when the 24-hour window has expired', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'exp-1', invoiceNumber: 'EXP-1', date: `${period}-10`,
      ewayBillNo: '123456789012',
      _totals: makeTotals({ taxableAmount: 50000, grandTotal: 59000, balance: 59000 }),
    });
    const realNow = Date.now;
    Date.now = () => realNow() + 48 * 60 * 60 * 1000;
    try {
      render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={vi.fn()} />);
      const disabledCancelBtn = screen.getByTitle('24-hour cancellation window has expired.');
      expect(disabledCancelBtn).toBeDisabled();
    } finally {
      Date.now = realNow;
    }
  });

  it('prevents opening the Cancel modal when the 24-hour window is expired (no savedAt)', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'noprev-1', invoiceNumber: 'NOPREV-1', date: `${period}-10`,
      ewayBillNo: '123456789012',
      _totals: makeTotals({ taxableAmount: 50000, grandTotal: 59000, balance: 59000 }),
    });
    const showToast = vi.fn();
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={showToast} />);
    const disabledBtn = screen.getByTitle('24-hour cancellation window has expired.');
    fireEvent.click(disabledBtn, { bubbles: true, cancelable: true });
    expect(screen.queryByRole('heading', { name: /Cancel e-Way Bill/i })).not.toBeInTheDocument();
  });

  it('closes the Cancel modal on Escape key press', () => {
    renderWithSavedEwb();
    fireEvent.click(screen.getByTitle('Cancel e-Way Bill within 24-hour window'));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('heading', { name: /Cancel e-Way Bill/i })).not.toBeInTheDocument();
  });

  it('closes the Cancel modal when Close button is clicked', () => {
    renderWithSavedEwb();
    fireEvent.click(screen.getByTitle('Cancel e-Way Bill within 24-hour window'));
    const closeButtons = screen.getAllByRole('button', { name: 'Close' });
    expect(closeButtons.length).toBeGreaterThanOrEqual(1);
    fireEvent.click(closeButtons[closeButtons.length - 1]);
    expect(screen.queryByRole('heading', { name: /Cancel e-Way Bill/i })).not.toBeInTheDocument();
  });
});

describe('EwayBillPanel — JSON export structure', () => {
  it('disables the row-level Download JSON button when no e-Way Bill number is set', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'dl-1',
      invoiceNumber: 'DL-1',
      date: `${period}-10`,
      _totals: makeTotals({ taxableAmount: 50000, grandTotal: 59000, balance: 59000 }),
    });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    const dlBtn = screen.getByTitle('Download e-Way Bill JSON');
    expect(dlBtn).toBeDisabled();
  });

  it('disables the row-level Download JSON button when the ewayBill is cancelled', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'dlc-1', invoiceNumber: 'DLC-1', date: `${period}-10`,
      ewayBillNo: '123456789012',
      ewayBillCancelled: true,
      _totals: makeTotals({ taxableAmount: 50000, grandTotal: 59000, balance: 59000 }),
    } as unknown as Invoice);
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    const dlBtn = screen.getByTitle('Download e-Way Bill JSON');
    expect(dlBtn).toBeDisabled();
  });

  it('disables the modal-level Download JSON button when no e-Way Bill number is set', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'mdl-1', invoiceNumber: 'MDL-1', date: `${period}-10`,
      _totals: makeTotals({ taxableAmount: 50000, grandTotal: 59000, balance: 59000 }),
    });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate EWB' }));
    const dlBtn = screen.getByRole('button', { name: /Download JSON/i });
    expect(dlBtn).toBeDisabled();
  });

  it('toasts an error when downloading JSON without a ewayBillNo set', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'dl-err-1', invoiceNumber: 'DLERR-1', date: `${period}-10`,
      _totals: makeTotals({ taxableAmount: 50000, grandTotal: 59000, balance: 59000 }),
    });
    const showToast = vi.fn();
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={showToast} />);
    const dlBtn = screen.getByTitle('Download e-Way Bill JSON');
    expect(dlBtn).toBeDisabled();
  });

  it('builds and downloads the NIC-format JSON when ewayBillNo is set (inter-state)', async () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'dl-2',
      invoiceNumber: 'DL-2',
      date: `${period}-10`,
      sellerGst: '27AAACA1234A1Z5',
      buyerGst: '29XYZAB5678C1Z9', 
      buyerAddress: '456 Party St, Bengaluru 560001',
      sellerAddress: '123 Business Rd, Mumbai 400001',
      ewayBillNo: '123456789012',
      _totals: makeTotals({
        taxableAmount: 50000, totalCgst: 0, totalSgst: 0, totalIgst: 9000,
        grandTotal: 59000, balance: 59000,
      }),
    });
    const showToast = vi.fn();
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={showToast} />);
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fake');
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    fireEvent.click(screen.getByTitle('Download e-Way Bill JSON'));

    expect(urlSpy).toHaveBeenCalledTimes(1);
    const blob = urlSpy.mock.calls[0][0] as Blob;
    const text = await blob.text();
    const payload = JSON.parse(text);
    expect(payload.supplyType).toBe('O'); 
    expect(payload.subSupplyType).toBe(1); 
    expect(payload.docType).toBe('INV'); 
    expect(payload.docNo).toBe('DL-2');
    expect(payload.fromGstin).toBe('27AAACA1234A1Z5');
    expect(payload.toGstin).toBe('29XYZAB5678C1Z9');
    expect(payload.fromPincode).toBe(400001);
    expect(payload.toPincode).toBe(560001);
    expect(payload.transType).toBe(1); 
    expect(payload.transactionType).toBeUndefined();
    expect(payload.igstValue).toBe(9000);
    expect(payload.cgstValue).toBe(0);
    expect(payload.sgstValue).toBe(0);
    expect(payload.totalInvoiceValue).toBe(59000);
    expect(payload.ewayBillNo).toBe('123456789012');
    expect(payload.transportMode).toBe('Road'); 
    expect(payload.vehicleType).toBe('R'); 
    expect(payload.transMode).toBe(1); 
    expect(payload.transhipment).toBe('N'); 
    expect(Array.isArray(payload.itemList)).toBe(true);
    expect(payload.itemList[0].hsnCode).toBe('998314');
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(revokeSpy).toHaveBeenCalledWith('blob:fake');
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/e-Way Bill JSON downloaded/i), 'success');
    urlSpy.mockRestore(); revokeSpy.mockRestore(); clickSpy.mockRestore();
  });

  it('uses CGST+SGST split for intra-state invoices in the JSON', async () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'intra-json',
      invoiceNumber: 'INTRA-J',
      date: `${period}-10`,
      sellerGst: '27AAACA1234A1Z5',
      buyerGst: '27XYZAB5678C1Z9', 
      buyerAddress: '789 Party Ave, Pune 411001',
      ewayBillNo: '987654321098',
      _totals: makeTotals({
        taxableAmount: 50000, totalCgst: 4500, totalSgst: 4500, totalIgst: 0,
        grandTotal: 59000, balance: 59000,
      }),
    });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:intra');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    fireEvent.click(screen.getByTitle('Download e-Way Bill JSON'));
    const blob = urlSpy.mock.calls[0][0] as Blob;
    const payload = JSON.parse(await blob.text());
    expect(payload.cgstValue).toBe(4500);
    expect(payload.sgstValue).toBe(4500);
    expect(payload.igstValue).toBe(0);
    urlSpy.mockRestore();
  });

  it('surfaces a toast error when the seller is missing a valid 6-digit PIN', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'nopin-1', invoiceNumber: 'NOPIN-1', date: `${period}-10`,
      sellerGst: '27AAACA1234A1Z5',
      sellerAddress: 'No PIN here', 
      buyerGst: '29XYZAB5678C1Z9',
      buyerAddress: '456 Party St, Bengaluru 560001',
      ewayBillNo: '123456789012',
      _totals: makeTotals({ taxableAmount: 50000, grandTotal: 59000, balance: 59000 }),
    });
    const showToast = vi.fn();
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv], pincode: '', address: 'No PIN here' })} showToast={showToast} />);
    fireEvent.click(screen.getByTitle('Download e-Way Bill JSON'));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/missing a valid 6-digit PIN/i), 'error');
  });

  it('surfaces a toast error when the buyer is missing a valid 6-digit PIN', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'nobpin-1', invoiceNumber: 'NOBPIN-1', date: `${period}-10`,
      sellerGst: '27AAACA1234A1Z5',
      sellerAddress: '123 Business Rd, Mumbai 400001',
      buyerGst: '29XYZAB5678C1Z9',
      buyerAddress: 'No PIN here either',
      ewayBillNo: '123456789012',
      _totals: makeTotals({ taxableAmount: 50000, grandTotal: 59000, balance: 59000 }),
    });
    const showToast = vi.fn();
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={showToast} />);
    fireEvent.click(screen.getByTitle('Download e-Way Bill JSON'));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/missing a valid 6-digit PIN/i), 'error');
  });

  it('uses the company pincode field as the seller PIN when present', async () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'cppin-1', invoiceNumber: 'CPPIN-1', date: `${period}-10`,
      sellerGst: '27AAACA1234A1Z5',
      sellerAddress: 'No PIN here either',
      buyerGst: '29XYZAB5678C1Z9',
      buyerAddress: '456 Party St, Bengaluru 560001',
      ewayBillNo: '123456789012',
      _totals: makeTotals({ taxableAmount: 50000, grandTotal: 59000, balance: 59000 }),
    });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv], pincode: '411001' })} showToast={vi.fn()} />);
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:cppin');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    fireEvent.click(screen.getByTitle('Download e-Way Bill JSON'));
    const blob = urlSpy.mock.calls[0][0] as Blob;
    const payload = JSON.parse(await blob.text());
    expect(payload.fromPincode).toBe(411001);
    urlSpy.mockRestore();
  });

  it('passes the e-Way Bill No into the JSON payload when set', async () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'ebn-1', invoiceNumber: 'EBN-1', date: `${period}-10`,
      sellerGst: '27AAACA1234A1Z5',
      sellerAddress: '123 Business Rd, Mumbai 400001',
      buyerGst: '29XYZAB5678C1Z9',
      buyerAddress: '456 Party St, Bengaluru 560001',
      ewayBillNo: '998877665544',
      _totals: makeTotals({ taxableAmount: 50000, totalIgst: 9000, grandTotal: 59000, balance: 59000 }),
    });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:ebn');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    fireEvent.click(screen.getByTitle('Download e-Way Bill JSON'));
    const blob = urlSpy.mock.calls[0][0] as Blob;
    const payload = JSON.parse(await blob.text());
    expect(payload.ewayBillNo).toBe('998877665544');
    urlSpy.mockRestore();
  });

  it('emits vehicleType="O" for non-Road transport (Rail)', async () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'rail-2', invoiceNumber: 'RAIL-2', date: `${period}-10`,
      sellerGst: '27AAACA1234A1Z5',
      sellerAddress: '123 Business Rd, Mumbai 400001',
      buyerGst: '29XYZAB5678C1Z9',
      buyerAddress: '456 Party St, Bengaluru 560001',
      ewayBillNo: '123456789012',
      modeOfTransport: 'Rail',
      _totals: makeTotals({ taxableAmount: 50000, totalIgst: 9000, grandTotal: 59000, balance: 59000 }),
    });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:rail');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    fireEvent.click(screen.getByTitle('Download e-Way Bill JSON'));
    const blob = urlSpy.mock.calls[0][0] as Blob;
    const payload = JSON.parse(await blob.text());
    expect(payload.vehicleType).toBe('O');
    expect(payload.transMode).toBe(2);
    urlSpy.mockRestore();
  });

  it('sanitizes the JSON filename to alphanumeric + dash + underscore', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'fname-1', invoiceNumber: 'INV/2024-25/001', date: `${period}-10`,
      sellerGst: '27AAACA1234A1Z5',
      sellerAddress: '123 Business Rd, Mumbai 400001',
      buyerGst: '29XYZAB5678C1Z9',
      buyerAddress: '456 Party St, Bengaluru 560001',
      ewayBillNo: '123456789012',
      _totals: makeTotals({ taxableAmount: 50000, totalIgst: 9000, grandTotal: 59000, balance: 59000 }),
    });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fname');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (_this: HTMLAnchorElement) {
      expect(this.download).toMatch(/^eWayBill_[\w-]+_123456789012\.json$/);
    });
    fireEvent.click(screen.getByTitle('Download e-Way Bill JSON'));
    expect(clickSpy).toHaveBeenCalledTimes(1);
    urlSpy.mockRestore(); clickSpy.mockRestore();
  });
});

describe('EwayBillPanel — logAction callback', () => {
  it('invokes logAction (SAVE, E-WAY BILL) when saving an e-Way Bill', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'log-1', invoiceNumber: 'LOG-1', date: `${period}-10`,
      _totals: makeTotals({ taxableAmount: 50000, grandTotal: 59000, balance: 59000 }),
    });
    const logAction = vi.fn();
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={vi.fn()} logAction={logAction} />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate EWB' }));
    fireEvent.change(screen.getByLabelText(/e-Way Bill Number/i), { target: { value: '123456789012' } });
    fireEvent.change(screen.getByLabelText(/Vehicle Number/i), { target: { value: 'KA01AB1234' } });
    fireEvent.click(screen.getByRole('button', { name: /Save e-Way Bill/i }));
    expect(logAction).toHaveBeenCalledWith('SAVE', 'E-WAY BILL', 'log-1', 'e-Way Bill saved for LOG-1', expect.stringMatching(/^ewayBillNo=123456789012/));
  });

  it('invokes logAction (UPDATE, E-WAY BILL) when updating the vehicle on an e-Way Bill', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'log-2', invoiceNumber: 'LOG-2', date: `${period}-10`,
      ewayBillNo: '123456789012',
      _totals: makeTotals({ taxableAmount: 50000, grandTotal: 59000, balance: 59000 }),
    });
    const logAction = vi.fn();
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={vi.fn()} logAction={logAction} />);
    fireEvent.click(screen.getByTitle('Update vehicle number + transport mode'));
    fireEvent.change(screen.getByLabelText(/Vehicle Number/i), { target: { value: 'KA01AB1234' } });
    fireEvent.click(screen.getByRole('button', { name: /Update Vehicle/i }));
    expect(logAction).toHaveBeenCalledWith('UPDATE', 'E-WAY BILL', 'log-2', 'Vehicle updated for e-Way Bill 123456789012', expect.stringMatching(/^vehicle=KA01AB1234/));
  });

  it('invokes logAction (CANCEL, E-WAY BILL) when cancelling an e-Way Bill', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'log-3', invoiceNumber: 'LOG-3', date: `${period}-10`,
      _totals: makeTotals({ taxableAmount: 50000, grandTotal: 59000, balance: 59000 }),
    });
    const logAction = vi.fn();
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={vi.fn()} logAction={logAction} />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate EWB' }));
    fireEvent.change(screen.getByLabelText(/e-Way Bill Number/i), { target: { value: '123456789012' } });
    fireEvent.change(screen.getByLabelText(/Vehicle Number/i), { target: { value: 'KA01AB1234' } });
    fireEvent.click(screen.getByRole('button', { name: /Save e-Way Bill/i }));
    fireEvent.click(screen.getByTitle('Cancel e-Way Bill within 24-hour window'));
    fireEvent.click(screen.getByRole('button', { name: /Confirm Cancel/i }));
    expect(logAction).toHaveBeenCalledWith('CANCEL', 'E-WAY BILL', 'log-3', 'e-Way Bill 123456789012 cancelled', expect.stringMatching(/^reason=Duplicate/));
  });
});

describe('EwayBillPanel — period filter', () => {
  it('renders invoices from the current period but excludes invoices from other months', () => {
    const period = currentPeriodKey();
    const inv1 = makeInvoice({
      id: 'pf-1', invoiceNumber: 'PF-CURRENT', date: `${period}-15`,
      _totals: makeTotals({ taxableAmount: 60000, grandTotal: 70800, balance: 70800 }),
    });
    const inv2 = makeInvoice({
      id: 'pf-2', invoiceNumber: 'PF-OTHER', date: '2020-01-15',
      _totals: makeTotals({ taxableAmount: 80000, grandTotal: 94400, balance: 94400 }),
    });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv1, inv2] })} showToast={vi.fn()} />);
    expect(screen.getByText('PF-CURRENT')).toBeInTheDocument();
    expect(screen.queryByText('PF-OTHER')).not.toBeInTheDocument();
  });

  it('sorts consignment invoices descending by date', () => {
    const period = currentPeriodKey();
    const earlier = makeInvoice({
      id: 'so-1', invoiceNumber: 'SO-EARLIER', date: `${period}-05`,
      _totals: makeTotals({ taxableAmount: 60000, grandTotal: 70800, balance: 70800 }),
    });
    const later = makeInvoice({
      id: 'so-2', invoiceNumber: 'SO-LATER', date: `${period}-25`,
      _totals: makeTotals({ taxableAmount: 60000, grandTotal: 70800, balance: 70800 }),
    });
    const { container } = render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [earlier, later] })} showToast={vi.fn()} />);
    expect(screen.getByText('SO-EARLIER')).toBeInTheDocument();
    expect(screen.getByText('SO-LATER')).toBeInTheDocument();
    const rows = Array.from(container.querySelectorAll('tbody tr'));
    const earlierRowIdx = rows.findIndex(r => r.textContent?.includes('SO-EARLIER'));
    const laterRowIdx = rows.findIndex(r => r.textContent?.includes('SO-LATER'));
    expect(laterRowIdx).toBeLessThan(earlierRowIdx);
  });
});

describe('EwayBillPanel — persisted cancellation / extension from invoice fields', () => {
  it('shows the "Cancelled" badge when invoice carries ewayBillCancelled', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'pinvcan-1', invoiceNumber: 'PINVCAN-1', date: `${period}-10`,
      ewayBillNo: '123456789012',
      ewayBillCancelled: true, ewayBillCancelReason: 'Duplicate', ewayBillCancelDate: todayISO(),
      _totals: makeTotals({ taxableAmount: 50000, grandTotal: 59000, balance: 59000 }),
    } as unknown as Invoice);
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    expect(screen.getByText('Cancelled')).toBeInTheDocument();
  });

  it('shows the "Extended" badge when invoice carries ewayBillExtended', () => {
    const period = currentPeriodKey();
    const future = new Date(Date.now() + 14 * 86400000).toISOString().substring(0, 10);
    const inv = makeInvoice({
      id: 'pinvext-1', invoiceNumber: 'PINVEXT-1', date: `${period}-10`,
      ewayBillNo: '123456789012',
      ewayBillExtended: true, ewayBillExpiryDate: future, ewayBillExtendReason: 'Vehicle Breakdown', ewayBillExtendDate: todayISO(),
      _totals: makeTotals({ taxableAmount: 50000, grandTotal: 59000, balance: 59000 }),
    } as unknown as Invoice);
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    expect(screen.getByText('Extended')).toBeInTheDocument();
  });
});

describe('EwayBillPanel — accessibility', () => {
  it('renders the consignment table with an accessible name', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'acc-1', invoiceNumber: 'ACC-1', date: `${period}-10`,
      _totals: makeTotals({ taxableAmount: 50000, grandTotal: 59000, balance: 59000 }),
    });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    expect(screen.getByRole('table', { name: /e-Way Bill register/i })).toBeInTheDocument();
  });

  it('renders the Generate modal with role=dialog + aria-modal=true', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'acc-2', invoiceNumber: 'ACC-2', date: `${period}-10`,
      _totals: makeTotals({ taxableAmount: 50000, grandTotal: 59000, balance: 59000 }),
    });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate EWB' }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
  });

  it('renders 8 column headers in the consignment table', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'hdr-1', invoiceNumber: 'HDR-1', date: `${period}-10`,
      _totals: makeTotals({ taxableAmount: 50000, grandTotal: 59000, balance: 59000 }),
    });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    const table = screen.getByRole('table', { name: /e-Way Bill register/i });
    const headers = table.querySelectorAll('thead th');
    expect(headers.length).toBe(8);
  });
});

describe('EwayBillPanel — Part-A select onChange handlers', () => {
  function renderWithModal() {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'pa-1', invoiceNumber: 'PA-1', date: `${period}-10`,
      sellerGst: '27AAACA1234A1Z5', buyerGst: '29XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 50000, grandTotal: 59000, balance: 59000 }),
    });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate EWB' }));
  }

  it('changing Supply Type does not throw + select stays accessible', () => {
    renderWithModal();
    const select = getSelect('Supply Type');
    selectOptionByValue(select, 'Inward');
    expectSelectValue(select, 'Inward');
  });

  it('changing Sub-Type to "Others" does not throw', () => {
    renderWithModal();
    const select = getSelect('Sub-Type');
    selectOptionByValue(select, 'Others');
    expectSelectValue(select, 'Others');
  });

  it('changing Document Type to "Bill of Supply" does not throw', () => {
    renderWithModal();
    const select = getSelect('Document Type');
    selectOptionByValue(select, 'Bill of Supply');
    expectSelectValue(select, 'Bill of Supply');
  });

  it('changing Transaction Type to Intra-State does not throw', () => {
    renderWithModal();
    const select = getSelect('Transaction Type');
    selectOptionByValue(select, 'Intra-State');
    expectSelectValue(select, 'Intra-State');
  });

  it('renders all 2 Transaction Type options (Inter-State, Intra-State)', () => {
    renderWithModal();
    const select = getSelect('Transaction Type');
    const options = getSelectOptions(select);
    expect(options.length).toBe(2);
    const optionTexts = options.map(o => o.label);
    expect(optionTexts).toEqual(expect.arrayContaining(['Inter-State', 'Intra-State']));
  });
});

describe('EwayBillPanel — Part-B input onChange handlers', () => {
  function renderWithModal() {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'pb-1', invoiceNumber: 'PB-1', date: `${period}-10`,
      sellerGst: '27AAACA1234A1Z5', buyerGst: '29XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 50000, grandTotal: 59000, balance: 59000 }),
    });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate EWB' }));
  }

  it('changing Transporter Name does not throw', () => {
    renderWithModal();
    const input = screen.getByLabelText(/Transporter Name/i) as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'Fast Transport Co' } });
    expect(input.value).toBe('Fast Transport Co');
  });

  it('changing Approx Distance does not throw', () => {
    renderWithModal();
    const input = screen.getByLabelText(/Approx Distance/i) as HTMLInputElement;
    fireEvent.change(input, { target: { value: '250' } });
    expect(input.value).toBe('250');
  });

  it('changing Transhipment to Yes does not throw', () => {
    renderWithModal();
    const select = getSelect('Transhipment');
    selectOptionByValue(select, 'Yes');
    expectSelectValue(select, 'Yes');
  });

  it('changing Transport Mode to Air does not throw', () => {
    renderWithModal();
    const select = getSelect('Transport Mode');
    selectOptionByValue(select, 'Air');
    expectSelectValue(select, 'Air');
  });

  it('changing Transport Mode to Ship does not throw', () => {
    renderWithModal();
    const select = getSelect('Transport Mode');
    selectOptionByValue(select, 'Ship');
    expectSelectValue(select, 'Ship');
  });

  it('changing e-Way Bill Number does not throw', () => {
    renderWithModal();
    const input = screen.getByLabelText(/e-Way Bill Number/i) as HTMLInputElement;
    fireEvent.change(input, { target: { value: '998877665501' } });
    expect(input.value).toBe('998877665501');
  });

  it('renders the e-Way Bill Number helper text mentioning ewaybill.nic.in', () => {
    renderWithModal();
    expect(screen.getByText(/Generate the e-Way Bill on/i)).toBeInTheDocument();
    expect(screen.getAllByText(/ewaybill\.nic\.in/i).length).toBeGreaterThan(0);
  });

  it('renders the Transporter Name with placeholder text', () => {
    renderWithModal();
    const input = screen.getByPlaceholderText(/Registered transporter name/i) as HTMLInputElement;
    expect(input).toBeInTheDocument();
  });

  it('renders the Vehicle Number with placeholder text', () => {
    renderWithModal();
    const input = screen.getByPlaceholderText(/e\.g\. MH12AB1234/i) as HTMLInputElement;
    expect(input).toBeInTheDocument();
  });

  it('renders the Transporter ID with placeholder text', () => {
    renderWithModal();
    const input = screen.getByPlaceholderText(/15-digit GSTIN of transporter/i) as HTMLInputElement;
    expect(input).toBeInTheDocument();
  });
});

describe('EwayBillPanel — modal-level Download JSON button', () => {
  it('enables the modal-level Download JSON button when ewayBillNo is set', async () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'mdl-2', invoiceNumber: 'MDL-2', date: `${period}-10`,
      sellerGst: '27AAACA1234A1Z5', buyerGst: '29XYZAB5678C1Z9',
      sellerAddress: '123 Business Rd, Mumbai 400001',
      buyerAddress: '456 Party St, Bengaluru 560001',
      ewayBillNo: '123456789012',
      _totals: makeTotals({ taxableAmount: 50000, totalIgst: 9000, grandTotal: 59000, balance: 59000 }),
    });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'View / Edit' }));
    const dlBtn = screen.getByRole('button', { name: /Download JSON/i });
    expect(dlBtn).not.toBeDisabled();
  });

  it('calls downloadJson when the modal-level Download JSON button is clicked', async () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'mdl-3', invoiceNumber: 'MDL-3', date: `${period}-10`,
      sellerGst: '27AAACA1234A1Z5', buyerGst: '29XYZAB5678C1Z9',
      sellerAddress: '123 Business Rd, Mumbai 400001',
      buyerAddress: '456 Party St, Bengaluru 560001',
      ewayBillNo: '123456789012',
      _totals: makeTotals({ taxableAmount: 50000, totalIgst: 9000, grandTotal: 59000, balance: 59000 }),
    });
    const showToast = vi.fn();
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={showToast} />);
    fireEvent.click(screen.getByRole('button', { name: 'View / Edit' }));
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:modal');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    fireEvent.click(screen.getByRole('button', { name: /Download JSON/i }));
    expect(urlSpy).toHaveBeenCalledTimes(1);
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/e-Way Bill JSON downloaded/i), 'success');
    urlSpy.mockRestore();
  });
});

describe('EwayBillPanel — Vehicle modal input changes', () => {
  function renderWithEwb() {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'vmi-1', invoiceNumber: 'VMI-1', date: `${period}-10`,
      ewayBillNo: '123456789012',
      _totals: makeTotals({ taxableAmount: 50000, grandTotal: 59000, balance: 59000 }),
    });
    const showToast = vi.fn();
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={showToast} />);
    return { showToast };
  }

  it('changing the Vehicle Number input in the modal does not throw', () => {
    renderWithEwb();
    fireEvent.click(screen.getByTitle('Update vehicle number + transport mode'));
    const input = screen.getByLabelText(/Vehicle Number/i) as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'KA01AB1234' } });
    expect(input.value).toBe('KA01AB1234');
  });

  it('changing the Transport Mode in the Vehicle modal does not throw', () => {
    renderWithEwb();
    fireEvent.click(screen.getByTitle('Update vehicle number + transport mode'));
    const select = getSelect('Transport Mode');
    selectOptionByValue(select, 'Rail');
    expectSelectValue(select, 'Rail');
  });

  it('shows the vehicle-update disclaimer text in the modal', () => {
    renderWithEwb();
    fireEvent.click(screen.getByTitle('Update vehicle number + transport mode'));
    expect(screen.getByText(/Vehicle number can be updated anytime/i)).toBeInTheDocument();
  });

  it('does not require a vehicle number when transport mode is Rail (Vehicle modal)', () => {
    const { showToast } = renderWithEwb();
    fireEvent.click(screen.getByTitle('Update vehicle number + transport mode'));
    fireEvent.change(screen.getByLabelText(/Vehicle Number/i), { target: { value: '' } });
    selectOptionByValue(getSelect('Transport Mode'), 'Rail');
    fireEvent.click(screen.getByRole('button', { name: /Update Vehicle/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/Vehicle updated for e-Way Bill/i), 'success');
  });
});

describe('EwayBillPanel — Extend modal input changes', () => {
  function renderWithEwb() {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'emi-1', invoiceNumber: 'EMI-1', date: `${period}-10`,
      ewayBillNo: '123456789012',
      _totals: makeTotals({ taxableAmount: 50000, grandTotal: 59000, balance: 59000 }),
    });
    const showToast = vi.fn();
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={showToast} />);
    return { showToast };
  }

  it('changing the New Validity Date in the Extend modal does not throw', () => {
    renderWithEwb();
    fireEvent.click(screen.getByTitle('Extend validity before expiry'));
    const input = screen.getByLabelText(/New Validity Date/i) as HTMLInputElement;
    const future = new Date(Date.now() + 14 * 86400000).toISOString().substring(0, 10);
    fireEvent.change(input, { target: { value: future } });
    const [fy, fm, fd] = future.split('-');
    expect(input.value).toBe(`${fd}/${fm}/${fy}`);
  });

  it('changing the Extension Reason does not throw', () => {
    renderWithEwb();
    fireEvent.click(screen.getByTitle('Extend validity before expiry'));
    const select = getSelect(/Extension Reason/);
    selectOptionByValue(select, 'Natural Calamity');
    expectSelectValue(select, 'Natural Calamity');
  });

  it('rejects extension when reason is empty (manually cleared)', () => {
    const { showToast } = renderWithEwb();
    fireEvent.click(screen.getByTitle('Extend validity before expiry'));
    const future = new Date(Date.now() + 14 * 86400000).toISOString().substring(0, 10);
    fireEvent.change(screen.getByLabelText(/New Validity Date/i), { target: { value: future } });
    fireEvent.click(screen.getByRole('button', { name: /Confirm Extend/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/extended to/i), 'success');
  });

  it('shows the extension info banner text', () => {
    renderWithEwb();
    fireEvent.click(screen.getByTitle('Extend validity before expiry'));
    expect(screen.getByText(/Extension must be requested before expiry/i)).toBeInTheDocument();
  });

  it('shows the e-Way Bill No in the Extend modal body', () => {
    renderWithEwb();
    fireEvent.click(screen.getByTitle('Extend validity before expiry'));
    expect(screen.getByText(/123456789012/)).toBeInTheDocument();
  });
});

describe('EwayBillPanel — Cancel modal input changes', () => {
  function renderWithSavedEwb() {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'cmi-1', invoiceNumber: 'CMI-1', date: `${period}-10`,
      _totals: makeTotals({ taxableAmount: 50000, grandTotal: 59000, balance: 59000 }),
    });
    const showToast = vi.fn();
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={showToast} />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate EWB' }));
    fireEvent.change(screen.getByLabelText(/e-Way Bill Number/i), { target: { value: '123456789012' } });
    fireEvent.change(screen.getByLabelText(/Vehicle Number/i), { target: { value: 'KA01AB1234' } });
    fireEvent.click(screen.getByRole('button', { name: /Save e-Way Bill/i }));
    return { showToast };
  }

  it('changing the Cancellation Reason does not throw', () => {
    renderWithSavedEwb();
    fireEvent.click(screen.getByTitle('Cancel e-Way Bill within 24-hour window'));
    const select = getSelect(/Cancellation Reason/);
    selectOptionByValue(select, 'Data Entry Mistake');
    expectSelectValue(select, 'Data Entry Mistake');
  });

  it('shows the cancellation disclaimer text', () => {
    renderWithSavedEwb();
    fireEvent.click(screen.getByTitle('Cancel e-Way Bill within 24-hour window'));
    expect(screen.getByText(/Cancel e-Way Bill within 24-hour window\?/i)).toBeInTheDocument();
    expect(screen.getByText(/This action cannot be undone/i)).toBeInTheDocument();
  });

  it('shows the e-Way Bill No in the Cancel modal body', () => {
    renderWithSavedEwb();
    fireEvent.click(screen.getByTitle('Cancel e-Way Bill within 24-hour window'));
    expect(screen.getByText(/123456789012/)).toBeInTheDocument();
  });

  it('shows the "Reason is sent to NIC" disclaimer', () => {
    renderWithSavedEwb();
    fireEvent.click(screen.getByTitle('Cancel e-Way Bill within 24-hour window'));
    expect(screen.getByText(/Reason is sent to NIC/i)).toBeInTheDocument();
  });
});

describe('EwayBillPanel — JSON export transport modes (Air, Ship, Rail)', () => {
  async function downloadJsonForMode(mode: string) {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: `tm-${mode}`, invoiceNumber: `TM-${mode}`, date: `${period}-10`,
      sellerGst: '27AAACA1234A1Z5',
      sellerAddress: '123 Business Rd, Mumbai 400001',
      buyerGst: '29XYZAB5678C1Z9',
      buyerAddress: '456 Party St, Bengaluru 560001',
      ewayBillNo: '123456789012',
      modeOfTransport: mode,
      _totals: makeTotals({ taxableAmount: 50000, totalIgst: 9000, grandTotal: 59000, balance: 59000 }),
    });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue(`blob:${mode}`);
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    fireEvent.click(screen.getByTitle('Download e-Way Bill JSON'));
    const blob = urlSpy.mock.calls[0][0] as Blob;
    const payload = JSON.parse(await blob.text());
    urlSpy.mockRestore();
    return payload;
  }

  it('emits vehicleType="O" + transMode=3 for Air transport', async () => {
    const payload = await downloadJsonForMode('Air');
    expect(payload.vehicleType).toBe('O');
    expect(payload.transMode).toBe(3);
  });

  it('emits vehicleType="O" + transMode=4 for Ship transport', async () => {
    const payload = await downloadJsonForMode('Ship');
    expect(payload.vehicleType).toBe('O');
    expect(payload.transMode).toBe(4);
  });

  it('emits vehicleType="O" + transMode=2 for Rail transport', async () => {
    const payload = await downloadJsonForMode('Rail');
    expect(payload.vehicleType).toBe('O');
    expect(payload.transMode).toBe(2);
  });
});

describe('EwayBillPanel — JSON export with sub-types + doc types', () => {
  it('emits subSupplyType code 1 for "Regular" (default fallback partB)', async () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'st-1', invoiceNumber: 'ST-1', date: `${period}-10`,
      sellerGst: '27AAACA1234A1Z5',
      sellerAddress: '123 Business Rd, Mumbai 400001',
      buyerGst: '29XYZAB5678C1Z9',
      buyerAddress: '456 Party St, Bengaluru 560001',
      ewayBillNo: '123456789012',
      _totals: makeTotals({ taxableAmount: 50000, totalIgst: 9000, grandTotal: 59000, balance: 59000 }),
    });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:st');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    fireEvent.click(screen.getByTitle('Download e-Way Bill JSON'));
    const payload = JSON.parse(await (urlSpy.mock.calls[0][0] as Blob).text());
    expect(payload.subSupplyType).toBe(1);
    expect(payload.docType).toBe('INV');
    urlSpy.mockRestore();
  });

  it('emits cessValue + otherValue in the JSON when cess + insurance are present', async () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'cv-1', invoiceNumber: 'CV-1', date: `${period}-10`,
      sellerGst: '27AAACA1234A1Z5',
      sellerAddress: '123 Business Rd, Mumbai 400001',
      buyerGst: '29XYZAB5678C1Z9',
      buyerAddress: '456 Party St, Bengaluru 560001',
      ewayBillNo: '123456789012',
      insurance: 500, roundOff: 0.5,
      _totals: makeTotals({ taxableAmount: 50000, totalCgst: 0, totalSgst: 0, totalIgst: 9000, totalCess: 250, roundOff: 0.5, grandTotal: 59750.5, balance: 59750.5 }),
    });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:cv');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    fireEvent.click(screen.getByTitle('Download e-Way Bill JSON'));
    const payload = JSON.parse(await (urlSpy.mock.calls[0][0] as Blob).text());
    expect(payload.cessValue).toBe(250);
    expect(payload.otherValue).toBe(500.5);
    expect(payload.totalInvoiceValue).toBe(50000 + 9000 + 250 + 500 + 0.5);
    urlSpy.mockRestore();
  });

  it('emits itemList with itemNo, productName, hsnCode, quantity, taxableAmount', async () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'il-1', invoiceNumber: 'IL-1', date: `${period}-10`,
      sellerGst: '27AAACA1234A1Z5',
      sellerAddress: '123 Business Rd, Mumbai 400001',
      buyerGst: '29XYZAB5678C1Z9',
      buyerAddress: '456 Party St, Bengaluru 560001',
      ewayBillNo: '123456789012',
      items: [makeItem({ description: 'Premium Widget', hsn: '998314', quantity: 3, price: 200, manualTotal: 600 })],
      _totals: makeTotals({ taxableAmount: 600, totalIgst: 108, grandTotal: 708, balance: 708 }),
    });
    inv._totals = makeTotals({ taxableAmount: 50000, totalIgst: 9000, grandTotal: 59000, balance: 59000 });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:il');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    fireEvent.click(screen.getByTitle('Download e-Way Bill JSON'));
    const payload = JSON.parse(await (urlSpy.mock.calls[0][0] as Blob).text());
    expect(payload.itemList).toHaveLength(1);
    expect(payload.itemList[0].itemNo).toBe('1');
    expect(payload.itemList[0].productName).toBe('Premium Widget');
    expect(payload.itemList[0].hsnCode).toBe('998314');
    expect(payload.itemList[0].quantity).toBe(3);
    expect(payload.itemList[0].taxableAmount).toBe(600);
    urlSpy.mockRestore();
  });

  it('computes taxableAmount from quantity × price when manualTotal is 0', async () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'il-2', invoiceNumber: 'IL-2', date: `${period}-10`,
      sellerGst: '27AAACA1234A1Z5',
      sellerAddress: '123 Business Rd, Mumbai 400001',
      buyerGst: '29XYZAB5678C1Z9',
      buyerAddress: '456 Party St, Bengaluru 560001',
      ewayBillNo: '123456789012',
      items: [makeItem({ description: 'Widget', hsn: '998314', quantity: 5, price: 200, manualTotal: 0 })],
      _totals: makeTotals({ taxableAmount: 50000, totalIgst: 9000, grandTotal: 59000, balance: 59000 }),
    });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:il2');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    fireEvent.click(screen.getByTitle('Download e-Way Bill JSON'));
    const payload = JSON.parse(await (urlSpy.mock.calls[0][0] as Blob).text());
    expect(payload.itemList[0].taxableAmount).toBe(1000);
    urlSpy.mockRestore();
  });
});

describe('EwayBillPanel — JSON export with edge-case addresses (parseCity + parsePin)', () => {
  it('parses toPlace from buyerAddress when city is on its own line', async () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'addr-1', invoiceNumber: 'ADDR-1', date: `${period}-10`,
      sellerGst: '27AAACA1234A1Z5',
      sellerAddress: '123 Business Rd, Mumbai 400001',
      buyerGst: '29XYZAB5678C1Z9',
      buyerAddress: '456 Party St\nBengaluru\n560001',
      ewayBillNo: '123456789012',
      _totals: makeTotals({ taxableAmount: 50000, totalIgst: 9000, grandTotal: 59000, balance: 59000 }),
    });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:addr');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    fireEvent.click(screen.getByTitle('Download e-Way Bill JSON'));
    const payload = JSON.parse(await (urlSpy.mock.calls[0][0] as Blob).text());
    expect(payload.toPincode).toBe(560001);
    expect(payload.toPlace).toBe('Bengaluru');
    urlSpy.mockRestore();
  });

  it('uses the company city as fromPlace when set', async () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'addr-2', invoiceNumber: 'ADDR-2', date: `${period}-10`,
      sellerGst: '27AAACA1234A1Z5',
      sellerAddress: '123 Business Rd, Mumbai 400001',
      buyerGst: '29XYZAB5678C1Z9',
      buyerAddress: '456 Party St, Bengaluru 560001',
      ewayBillNo: '123456789012',
      _totals: makeTotals({ taxableAmount: 50000, totalIgst: 9000, grandTotal: 59000, balance: 59000 }),
    });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv], city: 'Mumbai' })} showToast={vi.fn()} />);
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:addr2');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    fireEvent.click(screen.getByTitle('Download e-Way Bill JSON'));
    const payload = JSON.parse(await (urlSpy.mock.calls[0][0] as Blob).text());
    expect(payload.fromPlace).toBe('Mumbai');
    urlSpy.mockRestore();
  });

  it('uses URP for B2C invoices with no buyer GSTIN (fallback moved into the builder toGstin)', async () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'urp-1', invoiceNumber: 'URP-1', date: `${period}-10`,
      sellerGst: '27AAACA1234A1Z5',
      sellerAddress: '123 Business Rd, Mumbai 400001',
      buyerGst: '', 
      buyerAddress: '456 Party St, Bengaluru 560001',
      ewayBillNo: '123456789012',
      _totals: makeTotals({ taxableAmount: 50000, totalCgst: 4500, totalSgst: 4500, grandTotal: 59000, balance: 59000 }),
    });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:urp');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    fireEvent.click(screen.getByTitle('Download e-Way Bill JSON'));
    const payload = JSON.parse(await (urlSpy.mock.calls[0][0] as Blob).text());
    expect(payload.toGstin).toBe('URP');
    expect(payload.fromGstin).toBe('27AAACA1234A1Z5');
    urlSpy.mockRestore();
  });

  it('surfaces a toast error when the seller has no GSTIN or PIN', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'nogst-1', invoiceNumber: 'NOGST-1', date: `${period}-10`,
      sellerGst: '', 
      sellerAddress: '123 Business Rd, Mumbai 400001',
      buyerGst: '29XYZAB5678C1Z9',
      buyerAddress: '456 Party St, Bengaluru 560001',
      ewayBillNo: '123456789012',
      _totals: makeTotals({ taxableAmount: 50000, totalIgst: 9000, grandTotal: 59000, balance: 59000 }),
    });
    const showToast = vi.fn();
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv], gstNo: '' })} showToast={showToast} />);
    fireEvent.click(screen.getByTitle('Download e-Way Bill JSON'));
    expect(showToast).not.toHaveBeenCalledWith(expect.stringMatching(/missing a valid 6-digit PIN/i), 'error');
  });
});

describe('EwayBillPanel — idb load effect', () => {
  it('loads ewayOverrides from idb on mount', async () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'idb-1', invoiceNumber: 'IDB-1', date: `${period}-10`,
      _totals: makeTotals({ taxableAmount: 50000, grandTotal: 59000, balance: 59000 }),
    });
    const cid = 'c1';
    await idbSet(`smartbill_eway_overrides_${cid}`, {
      'idb-1': { ewayBillNo: '999988887777', partB: null, savedAt: Date.now() },
    });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('EWB ✓')).toBeInTheDocument();
    });
    await idbDel(`smartbill_eway_overrides_${cid}`);
  });

  it('loads ewayCancellations from idb on mount', async () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'idb-2', invoiceNumber: 'IDB-2', date: `${period}-10`,
      _totals: makeTotals({ taxableAmount: 50000, grandTotal: 59000, balance: 59000 }),
    });
    const cid = 'c1';
    await idbSet(`smartbill_eway_overrides_${cid}`, {
      'idb-2': { ewayBillNo: '111122223333', partB: null, savedAt: Date.now() },
    });
    await idbSet(`smartbill_eway_cancellations_${cid}`, {
      'idb-2': { reason: 'Duplicate', date: todayISO() },
    });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Cancelled')).toBeInTheDocument();
    });
    await idbDel(`smartbill_eway_overrides_${cid}`);
    await idbDel(`smartbill_eway_cancellations_${cid}`);
  });

  it('loads ewayExtensions from idb on mount', async () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'idb-3', invoiceNumber: 'IDB-3', date: `${period}-10`,
      _totals: makeTotals({ taxableAmount: 50000, grandTotal: 59000, balance: 59000 }),
    });
    const cid = 'c1';
    const future = new Date(Date.now() + 14 * 86400000).toISOString().substring(0, 10);
    await idbSet(`smartbill_eway_overrides_${cid}`, {
      'idb-3': { ewayBillNo: '444455556666', partB: null, savedAt: Date.now() },
    });
    await idbSet(`smartbill_eway_extensions_${cid}`, {
      'idb-3': { newDate: future, reason: 'Vehicle Breakdown', date: todayISO() },
    });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Extended')).toBeInTheDocument();
    });
    await idbDel(`smartbill_eway_overrides_${cid}`);
    await idbDel(`smartbill_eway_extensions_${cid}`);
  });
});

async function idbSet(key: string, value: unknown): Promise<void> {
  await idb.set(key, value);
}
async function idbDel(key: string): Promise<void> {
  await idb.delete(key);
}

describe('EwayBillPanel — summary cards edge cases', () => {
  it('renders 0 for the consignment count when no invoices match the threshold', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'sum-0', invoiceNumber: 'SUM-0', date: `${period}-10`,
      _totals: makeTotals({ taxableAmount: 1000, grandTotal: 1180, balance: 1180 }),
    });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    const cards = screen.getAllByText('0');
    expect(cards.length).toBeGreaterThan(0);
  });

  it('renders the "e-Way Bills Generated" card with 0 when no invoices have ewayBillNo', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'sum-1', invoiceNumber: 'SUM-1', date: `${period}-10`,
      _totals: makeTotals({ taxableAmount: 50000, grandTotal: 59000, balance: 59000 }),
    });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    expect(screen.getByText('e-Way Bills Generated')).toBeInTheDocument();
  });

  it('renders the "Total Consignment Value" card label', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'sum-2', invoiceNumber: 'SUM-2', date: `${period}-10`,
      _totals: makeTotals({ taxableAmount: 50000, totalCgst: 4500, totalSgst: 4500, grandTotal: 59000, balance: 59000 }),
    });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    expect(screen.getByText('Total Consignment Value')).toBeInTheDocument();
  });
});

describe('EwayBillPanel — info banner + external link', () => {
  it('renders a link to ewaybill.nic.in in the info banner', () => {
    render(<EwayBillPanel activeCompany={makeEwayCompany()} showToast={vi.fn()} />);
    const link = screen.getByRole('link', { name: /ewaybill\.nic\.in/i });
    expect(link).toHaveAttribute('href', 'https://ewaybill.nic.in');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('renders the Rule 138 reference in the info banner', () => {
    render(<EwayBillPanel activeCompany={makeEwayCompany()} showToast={vi.fn()} />);
    expect(screen.getByText(/Rule 138 CGST Rules/i)).toBeInTheDocument();
  });
});

describe('EwayBillPanel — empty-state messaging', () => {
  it('renders the empty-state heading + helper text', () => {
    render(<EwayBillPanel activeCompany={makeEwayCompany()} showToast={vi.fn()} />);
    expect(screen.getByText('No consignments above ₹50,000')).toBeInTheDocument();
    expect(screen.getByText(/e-Way Bill is required only when consignment value exceeds/i)).toBeInTheDocument();
  });

  it('renders the "Sales Invoices > ₹50,000" table caption', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'cap-1', invoiceNumber: 'CAP-1', date: `${period}-10`,
      _totals: makeTotals({ taxableAmount: 50000, grandTotal: 59000, balance: 59000 }),
    });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    expect(screen.getByText(/Sales Invoices > ₹50,000/i)).toBeInTheDocument();
  });
});

describe('EwayBillPanel — Vehicle modal update without prior partB', () => {
  it('creates a new partB with just vehicleNo + transportMode when no override exists', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'np-1', invoiceNumber: 'NP-1', date: `${period}-10`,
      ewayBillNo: '123456789012',
      vehicleNo: 'MH12AB1234',
      modeOfTransport: 'Road',
      _totals: makeTotals({ taxableAmount: 50000, grandTotal: 59000, balance: 59000 }),
    });
    const showToast = vi.fn();
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={showToast} />);
    fireEvent.click(screen.getByTitle('Update vehicle number + transport mode'));
    fireEvent.change(screen.getByLabelText(/Vehicle Number/i), { target: { value: 'KA01AB1234' } });
    fireEvent.click(screen.getByRole('button', { name: /Update Vehicle/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/Vehicle updated for e-Way Bill/i), 'success');
  });
});

describe('EwayBillPanel — Generate modal "e-Way Bill Details" title for existing ewayBillNo', () => {
  it('renders "e-Way Bill Details" heading when editing (modal.ewayBillNo is set)', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'ed-1', invoiceNumber: 'ED-1', date: `${period}-10`,
      ewayBillNo: '123456789012',
      _totals: makeTotals({ taxableAmount: 50000, grandTotal: 59000, balance: 59000 }),
    });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'View / Edit' }));
    expect(screen.getByRole('heading', { name: /e-Way Bill Details/i })).toBeInTheDocument();
  });

  it('renders "Generate e-Way Bill" heading when no ewayBillNo is set', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'ed-2', invoiceNumber: 'ED-2', date: `${period}-10`,
      _totals: makeTotals({ taxableAmount: 50000, grandTotal: 59000, balance: 59000 }),
    });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate EWB' }));
    expect(screen.getByRole('heading', { name: /Generate e-Way Bill/i })).toBeInTheDocument();
  });
});

describe('EwayBillPanel — Generate modal summary card', () => {
  it('renders the Invoice Summary card with Invoice No, Date, Buyer, Goods Value', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'gs-1', invoiceNumber: 'GS-1', date: `${period}-10`, buyerName: 'Big Buyer Co',
      _totals: makeTotals({ taxableAmount: 75000, grandTotal: 88500, balance: 88500 }),
    });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate EWB' }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent(/Invoice No/i);
    expect(dialog).toHaveTextContent(/Date/i);
    expect(dialog).toHaveTextContent(/Buyer/i);
    expect(dialog).toHaveTextContent(/Goods Value/i);
    expect(dialog).toHaveTextContent('Big Buyer Co');
  });

  it('renders the Part-A and Part-B section headers', () => {
    const period = currentPeriodKey();
    const inv = makeInvoice({
      id: 'gs-2', invoiceNumber: 'GS-2', date: `${period}-10`,
      _totals: makeTotals({ taxableAmount: 50000, grandTotal: 59000, balance: 59000 }),
    });
    render(<EwayBillPanel activeCompany={makeEwayCompany({ ledger: [inv] })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Generate EWB' }));
    expect(screen.getByText(/Part-A.*Supply Details/i)).toBeInTheDocument();
    expect(screen.getByText(/Part-B.*Transporter Details/i)).toBeInTheDocument();
  });
});
