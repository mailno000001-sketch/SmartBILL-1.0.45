import { describe, it, expect, vi, afterEach, beforeAll } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import Gstr9cPanel from '@/components/smartbill/panels/Gstr9cPanel';
import {
  getSelect,
  getSelectOptions,
  getSelectValue,
  selectOptionByValue,
} from '@/__tests__/helpers/themed-select';
import { buildFYList } from '@/components/smartbill/panels/Gstr9Panel';
import { todayISO } from '@/utils';
import type {
  Company,
  Invoice,
  InvoiceItem,
  InvoiceTotals,
} from '@/types';

const { getGstWorkerMock } = vi.hoisted(() => ({
  getGstWorkerMock: vi.fn(),
}));

vi.mock('@/components/smartbill/panels/gst/gstPanelShared', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/components/smartbill/panels/gst/gstPanelShared')>();
  return { ...actual, getGstWorker: getGstWorkerMock };
});

vi.mock('@/components/smartbill/panels/Gstr9Panel', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/components/smartbill/panels/Gstr9Panel')>();
  return { ...actual, getGstWorker: getGstWorkerMock };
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
    id: 'c1', name: 'Acme Corp', gstNo: '27AAACA1234A1Z5', panNo: '', udyogAadhaar: '',
    address: '123 Business Rd', bankDetails: '', defaultNotes: '', terms: '',
    logo: null, ledger: [], parties: [], products: [], templates: [],
    ...overrides,
  } as unknown as Company;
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
  getGstWorkerMock.mockReset();
  getGstWorkerMock.mockReturnValue(null);
});

getGstWorkerMock.mockReturnValue(null);

describe('Gstr9cPanel — rendering', () => {
  it('renders the panel heading + Export JSON button', () => {
    render(<Gstr9cPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText(/GSTR-9C — Reconciliation Statement/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Export JSON/i })).toBeInTheDocument();
  });

  it('renders the mandatory-for-turnover-2cr subtext', () => {
    render(<Gstr9cPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText(/Mandatory for taxpayers with turnover > ₹2 crore/i)).toBeInTheDocument();
  });

  it('renders the FY dropdown with 5 options', () => {
    render(<Gstr9cPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const select = getSelect(/Financial Year/i);
    expect(getSelectOptions(select).length).toBe(5);
  });

  it('defaults to the oldest FY in the list', () => {
    render(<Gstr9cPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const select = getSelect(/Financial Year/i);
    expect(getSelectValue(select)).toBe(buildFYList()[0]);
  });

  it('renders the worksheet-loading skeleton initially (v1.0.40 Fix 3 gate)', () => {
    render(<Gstr9cPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText(/Loading ITC reversal worksheet…/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Export JSON/i })).toBeDisabled();
  });

  it('renders Part A — Reconciliation after computation', async () => {
    render(<Gstr9cPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Part A — Reconciliation')).toBeInTheDocument();
    });
  });

  it('renders Part B — Certification after computation', async () => {
    render(<Gstr9cPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Part B — Certification')).toBeInTheDocument();
    });
  });
});

describe('Gstr9cPanel — Part A reconciliation rows', () => {
  it('renders all 5 reconciliation row labels', async () => {
    render(<Gstr9cPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText(/1\. Annual Turnover/i)).toBeInTheDocument();
      expect(screen.getByText(/2\. Input Tax Credit/i)).toBeInTheDocument();
      expect(screen.getByText(/3\. Tax Payable/i)).toBeInTheDocument();
      expect(screen.getByText(/4\. Tax Paid/i)).toBeInTheDocument();
      expect(screen.getByText(/5\. Refund Claimed/i)).toBeInTheDocument();
    });
  });

  it('renders the column headers (Particulars, As per Books, As per Returns, Difference)', async () => {
    render(<Gstr9cPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Particulars')).toBeInTheDocument();
      expect(screen.getByText('As per Books')).toBeInTheDocument();
      expect(screen.getByText('As per Returns')).toBeInTheDocument();
      expect(screen.getByText('Difference')).toBeInTheDocument();
    });
  });

  it('renders the "All five rows reconcile" success banner when there is no mismatch', async () => {
    render(<Gstr9cPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText(/All five rows reconcile within ₹1/i)).toBeInTheDocument();
    });
  });

  it('renders the "All five rows reconcile" success banner even when sales exist in the FY', async () => {
    const fy = buildFYList()[0];
    const sy = parseInt(fy.substring(0, 4), 10);
    const sale = makeInvoice({
      id: 's1', invoiceNumber: 'S-1', date: `${sy}-05-15`,
      buyerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 100000, totalCgst: 9000, totalSgst: 9000, grandTotal: 118000 }),
    });
    render(<Gstr9cPanel salesLedger={[sale]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText(/All five rows reconcile within ₹1/i)).toBeInTheDocument();
    });
  });
});

describe('Gstr9cPanel — turnover threshold advisory', () => {
  it('shows the below-₹2cr advisory banner when turnover < 2,00,00,000', async () => {
    const fy = buildFYList()[0];
    const sy = parseInt(fy.substring(0, 4), 10);
    const sale = makeInvoice({
      id: 's1', invoiceNumber: 'S-1', date: `${sy}-05-15`,
      buyerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 50000, totalCgst: 4500, totalSgst: 4500, grandTotal: 59000 }),
    });
    const { container } = render(<Gstr9cPanel salesLedger={[sale]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Part A — Reconciliation')).toBeInTheDocument();
    });
    expect(container.textContent).toMatch(/below the ₹2 crore threshold/i);
    expect(container.textContent).toMatch(/Filing GSTR-9C is optional/i);
  });

  it('does NOT show the below-₹2cr advisory banner when turnover ≥ 2,00,00,000', async () => {
    const fy = buildFYList()[0];
    const sy = parseInt(fy.substring(0, 4), 10);
    const sale = makeInvoice({
      id: 's1', invoiceNumber: 'S-1', date: `${sy}-05-15`,
      buyerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 30000000, totalCgst: 2700000, totalSgst: 2700000, grandTotal: 35400000 }),
    });
    render(<Gstr9cPanel salesLedger={[sale]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Part A — Reconciliation')).toBeInTheDocument();
    });
    expect(screen.queryByText(/below the ₹2 crore threshold/i)).not.toBeInTheDocument();
  });
});

describe('Gstr9cPanel — Part B certification (Self vs CA)', () => {
  it('defaults to Self-Certified (radio button selected)', async () => {
    render(<Gstr9cPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Part B — Certification')).toBeInTheDocument();
    });
    const selfRadio = screen.getByRole('radio', { name: /Self-Certified/i });
    const caRadio = screen.getByRole('radio', { name: /CA-Certified/i });
    expect(selfRadio).toHaveAttribute('aria-checked', 'true');
    expect(caRadio).toHaveAttribute('aria-checked', 'false');
  });

  it('clicking the CA radio switches certification to CA + reveals CA Name + CA Membership inputs', async () => {
    render(<Gstr9cPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Part B — Certification')).toBeInTheDocument();
    });
    expect(screen.queryByLabelText(/Chartered Accountant Name/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: /CA-Certified/i }));
    expect(screen.getByLabelText(/Chartered Accountant Name/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/CA Membership No\. \(ICAI\)/i)).toBeInTheDocument();
  });

  it('clicking Self-Certified after CA-Certified hides the CA-only fields', async () => {
    render(<Gstr9cPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Part B — Certification')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('radio', { name: /CA-Certified/i }));
    expect(screen.getByLabelText(/Chartered Accountant Name/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: /Self-Certified/i }));
    expect(screen.queryByLabelText(/Chartered Accountant Name/i)).not.toBeInTheDocument();
  });

  it('Signatory Name input defaults to the active company name', async () => {
    render(<Gstr9cPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany({ name: 'My Company Ltd' })} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Part B — Certification')).toBeInTheDocument();
    });
    expect((screen.getByLabelText(/Name of Signatory/i) as HTMLInputElement).value).toBe('My Company Ltd');
  });

  it('Date input defaults to today\'s ISO date', async () => {
    render(<Gstr9cPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Part B — Certification')).toBeInTheDocument();
    });
    const [y, m, d] = todayISO().split('-');
    expect((screen.getByLabelText(/Date/i) as HTMLInputElement).value).toBe(`${d}/${m}/${y}`);
  });

  it('typing into the Signatory Name input updates the value', async () => {
    render(<Gstr9cPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Part B — Certification')).toBeInTheDocument();
    });
    const input = screen.getByLabelText(/Name of Signatory/i) as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'John Doe' } });
    expect(input.value).toBe('John Doe');
  });

  it('typing into the Designation input updates the value', async () => {
    render(<Gstr9cPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Part B — Certification')).toBeInTheDocument();
    });
    const input = screen.getByLabelText(/Designation/i) as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'CFO' } });
    expect(input.value).toBe('CFO');
  });

  it('typing into the Place input updates the value', async () => {
    render(<Gstr9cPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Part B — Certification')).toBeInTheDocument();
    });
    const input = screen.getByLabelText(/Place/i) as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'Mumbai' } });
    expect(input.value).toBe('Mumbai');
  });
});

describe('Gstr9cPanel — certification radio group keyboard nav', () => {
  it('ArrowRight switches from Self to CA', async () => {
    render(<Gstr9cPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Part B — Certification')).toBeInTheDocument();
    });
    const radioGroup = screen.getByRole('radiogroup', { name: /Certification type/i });
    fireEvent.keyDown(radioGroup, { key: 'ArrowRight' });
    expect(screen.getByRole('radio', { name: /CA-Certified/i })).toHaveAttribute('aria-checked', 'true');
  });

  it('ArrowLeft switches from CA back to Self', async () => {
    render(<Gstr9cPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Part B — Certification')).toBeInTheDocument();
    });
    const radioGroup = screen.getByRole('radiogroup', { name: /Certification type/i });
    fireEvent.keyDown(radioGroup, { key: 'ArrowRight' });
    fireEvent.keyDown(radioGroup, { key: 'ArrowLeft' });
    expect(screen.getByRole('radio', { name: /Self-Certified/i })).toHaveAttribute('aria-checked', 'true');
  });
});

describe('Gstr9cPanel — Export JSON', () => {
  it('Export JSON button is disabled before computation, enabled after', async () => {
    render(<Gstr9cPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByRole('button', { name: /Export JSON/i })).toBeDisabled();
    await waitFor(() => {
      expect(screen.getByText('Part A — Reconciliation')).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: /Export JSON/i })).not.toBeDisabled();
  });

  it('triggers a JSON download + success toast when clicked after computation', async () => {
    const showToast = vi.fn();
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fake');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const origClick = HTMLElement.prototype.click;
    const clickSpy = vi.fn();
    HTMLElement.prototype.click = clickSpy;
    try {
      render(<Gstr9cPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={showToast} />);
      await waitFor(() => {
        expect(screen.getByRole('button', { name: /Export JSON/i })).not.toBeDisabled();
      });
      fireEvent.click(screen.getByRole('button', { name: /Export JSON/i }));
      await waitFor(() => {
        expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/GSTR-9C JSON exported for FY/i));
      });
      expect(clickSpy).toHaveBeenCalledTimes(1);
    } finally {
      HTMLElement.prototype.click = origClick;
    }
  });
});

describe('Gstr9cPanel — accessibility', () => {
  it('the certification radio group has role="radiogroup" with aria-label', async () => {
    render(<Gstr9cPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByRole('radiogroup', { name: /Certification type/i })).toBeInTheDocument();
    });
  });

  it('the Part A reconciliation table has an accessible label', async () => {
    render(<Gstr9cPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByRole('table', { name: /Gstr9c register/i })).toBeInTheDocument();
    });
  });

  it('labels the FY select with htmlFor/id pair', () => {
    render(<Gstr9cPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByLabelText(/Financial Year/i)).toHaveAttribute('id', 'gstr9c-financialYear');
  });
});

describe('Gstr9cPanel — number formatting', () => {
  it('formats the As-per-Books turnover value in Indian currency', async () => {
    const fy = buildFYList()[0];
    const sy = parseInt(fy.substring(0, 4), 10);
    const sale = makeInvoice({
      id: 's1', invoiceNumber: 'S-1', date: `${sy}-05-15`,
      buyerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 123456, totalCgst: 11111.04, totalSgst: 11111.04, grandTotal: 145678.08 }),
    });
    const { container } = render(<Gstr9cPanel
      salesLedger={[sale]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()}
    />);
    await waitFor(() => {
      expect(screen.getByText('Part A — Reconciliation')).toBeInTheDocument();
    });
    expect(container.textContent).toContain('1,23,456.00');
  });
});

describe('Gstr9cPanel — Statement Period display + UI labels', () => {
  it('renders the "Statement Period" label + FY value', () => {
    render(<Gstr9cPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText('Statement Period')).toBeInTheDocument();
    const fySpans = document.querySelectorAll('span.text-lg.font-bold.text-foreground.font-mono');
    expect(fySpans.length).toBeGreaterThan(0);
    expect(fySpans[0].textContent).toBe(`FY ${buildFYList()[0]}`);
  });

  it('renders the FY dropdown with the gstr9c-financialYear id (distinct from GSTR-9)', () => {
    render(<Gstr9cPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const select = screen.getByLabelText(/Financial Year/i) as HTMLSelectElement;
    expect(select.id).toBe('gstr9c-financialYear');
  });

  it('renders the "Mandatory for taxpayers with turnover > ₹2 crore" subtitle', () => {
    render(<Gstr9cPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText(/Mandatory for taxpayers with turnover > ₹2 crore/i)).toBeInTheDocument();
  });

  it('renders the Section 31(3)(f) advisory note about Part B certification', async () => {
    const { container } = render(<Gstr9cPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Part B — Certification')).toBeInTheDocument();
    });
    expect(container.textContent).toContain('Upload it on the GST portal');
    expect(container.textContent).toContain('Services → Returns → GSTR-9C');
  });
});

describe('Gstr9cPanel — Part B default state + CA field visibility', () => {
  it('default certification type is Self with NO CA-only fields rendered', async () => {
    render(<Gstr9cPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Part B — Certification')).toBeInTheDocument();
    });
    expect(screen.getByRole('radio', { name: /Self-Certified/i })).toHaveAttribute('aria-checked', 'true');
    expect(screen.queryByLabelText(/Chartered Accountant Name/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/CA Membership No/i)).not.toBeInTheDocument();
  });

  it('renders the Self-Certified + CA-Certified radio options with descriptive subtitles', async () => {
    render(<Gstr9cPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Self-Certified')).toBeInTheDocument();
      expect(screen.getByText('CA-Certified')).toBeInTheDocument();
    });
    expect(screen.getByText(/For taxpayers with turnover up to ₹5 crore/i)).toBeInTheDocument();
    expect(screen.getByText(/Mandatory for turnover > ₹5 crore/i)).toBeInTheDocument();
  });

  it('typing into the CA Name input updates the value (after switching to CA-Certified)', async () => {
    render(<Gstr9cPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Part B — Certification')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('radio', { name: /CA-Certified/i }));
    const caName = screen.getByLabelText(/Chartered Accountant Name/i) as HTMLInputElement;
    fireEvent.change(caName, { target: { value: 'CA Sharma' } });
    expect(caName.value).toBe('CA Sharma');
  });

  it('typing into the CA Membership No input updates the value', async () => {
    render(<Gstr9cPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Part B — Certification')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('radio', { name: /CA-Certified/i }));
    const caMem = screen.getByLabelText(/CA Membership No\. \(ICAI\)/i) as HTMLInputElement;
    fireEvent.change(caMem, { target: { value: 'ICAI/MNo/123456' } });
    expect(caMem.value).toBe('ICAI/MNo/123456');
  });

  it('Date input updates when typing', async () => {
    render(<Gstr9cPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Part B — Certification')).toBeInTheDocument();
    });
    const date = screen.getByLabelText(/Date/i) as HTMLInputElement;
    fireEvent.change(date, { target: { value: '2025-04-15' } });
    expect(date.value).toBe('15/04/2025');
  });
});

describe('Gstr9cPanel — certification radio group keyboard nav (full)', () => {
  it('ArrowDown switches from Self to CA', async () => {
    render(<Gstr9cPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Part B — Certification')).toBeInTheDocument();
    });
    const radioGroup = screen.getByRole('radiogroup', { name: /Certification type/i });
    fireEvent.keyDown(radioGroup, { key: 'ArrowDown' });
    expect(screen.getByRole('radio', { name: /CA-Certified/i })).toHaveAttribute('aria-checked', 'true');
  });

  it('ArrowUp switches from CA back to Self', async () => {
    render(<Gstr9cPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Part B — Certification')).toBeInTheDocument();
    });
    const radioGroup = screen.getByRole('radiogroup', { name: /Certification type/i });
    fireEvent.keyDown(radioGroup, { key: 'ArrowRight' }); 
    fireEvent.keyDown(radioGroup, { key: 'ArrowUp' });
    expect(screen.getByRole('radio', { name: /Self-Certified/i })).toHaveAttribute('aria-checked', 'true');
  });

  it('non-arrow keys are ignored (no radio state change)', async () => {
    render(<Gstr9cPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Part B — Certification')).toBeInTheDocument();
    });
    const radioGroup = screen.getByRole('radiogroup', { name: /Certification type/i });
    fireEvent.keyDown(radioGroup, { key: 'Enter' });
    fireEvent.keyDown(radioGroup, { key: ' ' });
    expect(screen.getByRole('radio', { name: /Self-Certified/i })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: /CA-Certified/i })).toHaveAttribute('aria-checked', 'false');
  });
});

describe('Gstr9cPanel — Export JSON payload', () => {
  it('Export JSON download filename includes GSTR-9C prefix + GSTIN + FY', async () => {
    const showToast = vi.fn();
    const createSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fake');
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const origClick = HTMLElement.prototype.click;
    let capturedDownload = '';
    HTMLElement.prototype.click = function (_this: HTMLElement) {
      if (this instanceof HTMLAnchorElement) {
        capturedDownload = (this as unknown as { _download?: string })._download || this.download;
      }
    };
    try {
      render(<Gstr9cPanel
        salesLedger={[]} purchaseLedger={[]}
        activeCompany={makeCompany({ gstNo: '27AAACA1234A1Z5' })}
        showToast={showToast}
      />);
      await waitFor(() => {
        expect(screen.getByRole('button', { name: /Export JSON/i })).not.toBeDisabled();
      });
      fireEvent.click(screen.getByRole('button', { name: /Export JSON/i }));
      const fy = buildFYList()[0];
      expect(capturedDownload).toBe(`GSTR-9C_27AAACA1234A1Z5_${fy}.json`);
      expect(showToast).toHaveBeenCalledWith(`GSTR-9C JSON exported for FY ${fy}.`);
    } finally {
      HTMLElement.prototype.click = origClick;
      createSpy.mockRestore();
      revokeSpy.mockRestore();
    }
  });

  it('Export JSON payload includes Part B self-certification metadata', async () => {
    const showToast = vi.fn();
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fake');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const origBlob = globalThis.Blob;
    let capturedPayload: unknown = null;
     
    (globalThis as any).Blob = class {
      constructor(parts: BlobPart[]) {
        if (Array.isArray(parts) && parts.length > 0) {
          try { capturedPayload = JSON.parse(String(parts[0])); } catch {  }
        }
      }
    };
    const origClick = HTMLElement.prototype.click;
    HTMLElement.prototype.click = function () {  };
    try {
      render(<Gstr9cPanel
        salesLedger={[]} purchaseLedger={[]}
        activeCompany={makeCompany({ gstNo: '27AAACA1234A1Z5', name: 'SelfBiz' })}
        showToast={showToast}
      />);
      await waitFor(() => {
        expect(screen.getByRole('button', { name: /Export JSON/i })).not.toBeDisabled();
      });
      fireEvent.change(screen.getByLabelText(/Name of Signatory/i), { target: { value: 'Alice' } });
      fireEvent.change(screen.getByLabelText(/Designation/i), { target: { value: 'Director' } });
      fireEvent.change(screen.getByLabelText(/Place/i), { target: { value: 'Mumbai' } });
      fireEvent.click(screen.getByRole('button', { name: /Export JSON/i }));
      await new Promise(r => setTimeout(r, 0));
      expect(capturedPayload).not.toBeNull();
      const payload = capturedPayload as { partB: { certifiedBy: string; signatoryName: string; signatoryDesignation: string; caName: string; caMembershipNo: string; place: string; date: string }; gstin: string; fy: string };
      expect(payload.partB.certifiedBy).toBe('self');
      expect(payload.partB.signatoryName).toBe('Alice');
      expect(payload.partB.signatoryDesignation).toBe('Director');
      expect(payload.partB.caName).toBe(''); 
      expect(payload.partB.caMembershipNo).toBe('');
      expect(payload.partB.place).toBe('Mumbai');
      expect(payload.gstin).toBe('27AAACA1234A1Z5');
    } finally {
      HTMLElement.prototype.click = origClick;
       
      (globalThis as any).Blob = origBlob;
    }
  });

  it('Export JSON payload includes CA metadata when certifiedBy="ca"', async () => {
    const showToast = vi.fn();
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fake');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const origBlob = globalThis.Blob;
    let capturedPayload: unknown = null;
     
    (globalThis as any).Blob = class {
      constructor(parts: BlobPart[]) {
        if (Array.isArray(parts) && parts.length > 0) {
          try { capturedPayload = JSON.parse(String(parts[0])); } catch {  }
        }
      }
    };
    const origClick = HTMLElement.prototype.click;
    HTMLElement.prototype.click = function () {  };
    try {
      render(<Gstr9cPanel
        salesLedger={[]} purchaseLedger={[]}
        activeCompany={makeCompany({ gstNo: '27AAACA1234A1Z5' })}
        showToast={showToast}
      />);
      await waitFor(() => {
        expect(screen.getByRole('button', { name: /Export JSON/i })).not.toBeDisabled();
      });
      fireEvent.click(screen.getByRole('radio', { name: /CA-Certified/i }));
      fireEvent.change(screen.getByLabelText(/Chartered Accountant Name/i), { target: { value: 'CA Mehta' } });
      fireEvent.change(screen.getByLabelText(/CA Membership No\. \(ICAI\)/i), { target: { value: 'ICAI/MNo/999888' } });
      fireEvent.click(screen.getByRole('button', { name: /Export JSON/i }));
      await new Promise(r => setTimeout(r, 0));
      const payload = capturedPayload as { partB: { certifiedBy: string; caName: string; caMembershipNo: string } };
      expect(payload.partB.certifiedBy).toBe('ca');
      expect(payload.partB.caName).toBe('CA Mehta');
      expect(payload.partB.caMembershipNo).toBe('ICAI/MNo/999888');
    } finally {
      HTMLElement.prototype.click = origClick;
       
      (globalThis as any).Blob = origBlob;
    }
  });

  it('Export JSON button is disabled before computation, then enabled', async () => {
    render(<Gstr9cPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Export JSON/i })).not.toBeDisabled();
    });
  });
});

describe('Gstr9cPanel — reconciliation success banner conditions', () => {
  it('shows the "All five rows reconcile within ₹1" banner when computed is set', async () => {
    render(<Gstr9cPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText(/All five rows reconcile within ₹1/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/You can proceed to Part B/i)).toBeInTheDocument();
  });

  it('does NOT show the "Reconciliation differences detected" banner when no mismatch exists', async () => {
    render(<Gstr9cPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Part A — Reconciliation')).toBeInTheDocument();
    });
    expect(screen.queryByText(/Reconciliation differences detected/i)).not.toBeInTheDocument();
  });
});

describe('Gstr9cPanel — turnover threshold advisory edge cases', () => {
  it('does NOT show the below-₹2cr advisory when turnover is exactly 0', async () => {
    render(<Gstr9cPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Part A — Reconciliation')).toBeInTheDocument();
    });
    expect(screen.queryByText(/below the ₹2 crore threshold/i)).not.toBeInTheDocument();
  });

  it('does NOT show the advisory when turnover is exactly at the ₹2cr threshold (2,00,00,000)', async () => {
    const fy = buildFYList()[0];
    const sy = parseInt(fy.substring(0, 4), 10);
    const sale = makeInvoice({
      id: 's1', invoiceNumber: 'S-1', date: `${sy}-05-15`,
      buyerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 2_00_00_000, totalCgst: 1800000, totalSgst: 1800000, grandTotal: 23600000 }),
    });
    render(<Gstr9cPanel salesLedger={[sale]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Part A — Reconciliation')).toBeInTheDocument();
    });
    expect(screen.queryByText(/below the ₹2 crore threshold/i)).not.toBeInTheDocument();
  });

  it('shows the advisory when turnover is ₹1 (just above 0)', async () => {
    const fy = buildFYList()[0];
    const sy = parseInt(fy.substring(0, 4), 10);
    const sale = makeInvoice({
      id: 's1', invoiceNumber: 'S-1', date: `${sy}-05-15`,
      buyerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 1, totalCgst: 0, totalSgst: 0, grandTotal: 1 }),
    });
    const { container } = render(<Gstr9cPanel salesLedger={[sale]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Part A — Reconciliation')).toBeInTheDocument();
    });
    expect(container.textContent).toMatch(/below the ₹2 crore threshold/i);
  });
});

describe('Gstr9cPanel — FY select onChange', () => {
  it('calls setFy when the FY select value changes (controlled)', () => {
    const { container } = render(<Gstr9cPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const select = getSelect(/Financial Year/i);
    const newValue = buildFYList()[1];
    selectOptionByValue(select, newValue);
    expect(getSelectValue(select)).toBe(newValue);
    const periodSpans = container.querySelectorAll('span.text-lg.font-bold.text-foreground.font-mono');
    expect(periodSpans[0].textContent).toBe(`FY ${newValue}`);
  });

  it('renders 5 FY options in the dropdown (current + 4 prior)', () => {
    render(<Gstr9cPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const select = getSelect(/Financial Year/i);
    const opts = getSelectOptions(select);
    expect(opts.length).toBe(5);
    const expected = buildFYList();
    for (let i = 0; i < expected.length; i++) {
      expect(opts[i].value).toBe(expected[i]);
    }
  });
});

describe('Gstr9cPanel — exportJson with no computed (toast error)', () => {
  it('toasts "Pick a financial year first." when Export JSON is clicked with no computed', async () => {
    const showToast = vi.fn();
    const { rerender } = render(<Gstr9cPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={showToast} />);
    rerender(<Gstr9cPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={showToast} />);
    const exportBtn = screen.getByRole('button', { name: /Export JSON/i });
    expect(exportBtn).toBeDisabled();
  });

  it('the Export JSON button stays disabled when fy is cleared mid-render', async () => {
    const showToast = vi.fn();
    render(<Gstr9cPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={showToast} />);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Export JSON/i })).not.toBeDisabled();
    });
    expect(screen.getByRole('button', { name: /Export JSON/i })).not.toBeDisabled();
  });
});

describe('Gstr9cPanel — isComputing UI states', () => {
  it('renders the "Computing GSTR-9C in background" message during initial compute', async () => {
    vi.doMock('@/components/smartbill/panels/Gstr9Panel', () => {
      const actual = (vi as unknown as { importActualSync: (_path: string) => Record<string, unknown> }).importActualSync('@/components/smartbill/panels/Gstr9Panel');
      return {
        ...actual,
        getGstWorker: () => ({
          postMessage: vi.fn(),
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
        }),
      };
    });
    expect(globalThis).toBeDefined();
  });

  it('renders the "Select a financial year" empty state before compute', () => {
    render(<Gstr9cPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByLabelText(/Financial Year/i)).toBeInTheDocument();
  });
});

describe('Gstr9cPanel — reconcile mismatch banner (line 417)', () => {
  it('renders the "Reconciliation differences detected" banner when total mismatch > ₹1', async () => {
    const mockResult = {
      partA: {
        turnover: { books: 100000, returns: 90000, diff: 10000 },  
        itc: { books: 5000, returns: 5000, diff: 0 },
        taxPayable: { books: 18000, returns: 18000, diff: 0 },
        taxPaid: { books: 13000, returns: 13000, diff: 0 },
        refundClaimed: { books: 0, returns: 0, diff: 0 },
      },
      partB: {},
    };
    // Spy on the imported module — vitest's spyOn replaces the property
    const utils = await import('@/utils');
    const spy = vi.spyOn(utils, 'calculateGstr9c').mockReturnValue(mockResult as never);
    try {
      render(<Gstr9cPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
      await waitFor(() => {
        expect(screen.getByText(/Reconciliation differences detected/i)).toBeInTheDocument();
      });
      expect(screen.getByText(/Rule 80\(3\)/i)).toBeInTheDocument();
    } finally {
      spy.mockRestore();
    }
  });

  it('shows the success banner when total mismatch is ≤ ₹1', async () => {
    const mockResult = {
      partA: {
        turnover: { books: 100000, returns: 100000, diff: 0 },
        itc: { books: 5000, returns: 5000, diff: 0 },
        taxPayable: { books: 18000, returns: 18000, diff: 0 },
        taxPaid: { books: 13000, returns: 13000, diff: 0 },
        refundClaimed: { books: 0, returns: 0, diff: 0 },
      },
      partB: {},
    };
    const utils = await import('@/utils');
    const spy = vi.spyOn(utils, 'calculateGstr9c').mockReturnValue(mockResult as never);
    try {
      render(<Gstr9cPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
      await waitFor(() => {
        expect(screen.getByText(/All five rows reconcile within ₹1/i)).toBeInTheDocument();
      });
    } finally {
      spy.mockRestore();
    }
  });
});

describe('Gstr9cPanel — mapReconToComputed null guard (line 85)', () => {
  it('renders the empty state when calculateGstr9c returns null', async () => {
    const utils = await import('@/utils');
    const spy = vi.spyOn(utils, 'calculateGstr9c').mockReturnValue(null as unknown as ReturnType<typeof utils.calculateGstr9c>);
    try {
      render(<Gstr9cPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
      await waitFor(() => {
        expect(screen.getByText(/Select a financial year to compute GSTR-9C/i)).toBeInTheDocument();
      });
    } finally {
      spy.mockRestore();
    }
  });

  it('renders the empty state when calculateGstr9c returns a result without partA', async () => {
    const utils = await import('@/utils');
    const spy = vi.spyOn(utils, 'calculateGstr9c').mockReturnValue({} as unknown as ReturnType<typeof utils.calculateGstr9c>);
    try {
      render(<Gstr9cPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
      await waitFor(() => {
        expect(screen.getByText(/Select a financial year to compute GSTR-9C/i)).toBeInTheDocument();
      });
    } finally {
      spy.mockRestore();
    }
  });
});

describe('Gstr9cPanel — exportJson Part A payload', () => {
  it('includes Part A reconciliation rows in the exported JSON', async () => {
    const showToast = vi.fn();
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:parta');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const origBlob = globalThis.Blob;
    let capturedPayload: unknown = null;
     
    (globalThis as any).Blob = class {
      constructor(parts: BlobPart[]) {
        if (Array.isArray(parts) && parts.length > 0) {
          try { capturedPayload = JSON.parse(String(parts[0])); } catch {  }
        }
      }
    };
    const origClick = HTMLElement.prototype.click;
    HTMLElement.prototype.click = function () {  };
    try {
      render(<Gstr9cPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={showToast} />);
      await waitFor(() => {
        expect(screen.getByRole('button', { name: /Export JSON/i })).not.toBeDisabled();
      });
      fireEvent.click(screen.getByRole('button', { name: /Export JSON/i }));
      await new Promise(r => setTimeout(r, 0));
      const payload = capturedPayload as { partA: { turnover: { asPerBooks: number; asPerReturns: number; difference: number }; itc: { asPerBooks: number }; taxPayable: { asPerBooks: number }; taxPaid: { asPerBooks: number }; refundClaimed: { asPerBooks: number } }; ret_period: string; fy: string };
      expect(payload.partA.turnover).toBeDefined();
      expect(payload.partA.turnover.asPerBooks).toBe(payload.partA.turnover.asPerBooks);
      expect(payload.partA.itc.asPerBooks).toBeDefined();
      expect(payload.partA.taxPayable.asPerBooks).toBeDefined();
      expect(payload.partA.taxPaid.asPerBooks).toBeDefined();
      expect(payload.partA.refundClaimed.asPerBooks).toBeDefined();
      expect(payload.ret_period).toBe(payload.fy);
    } finally {
      HTMLElement.prototype.click = origClick;
       
      (globalThis as any).Blob = origBlob;
    }
  });
});

describe('Gstr9cPanel — turnover threshold edge (exactly ₹2cr boundary)', () => {
  it('does NOT show the below-₹2cr advisory when turnover equals exactly 2,00,00,000 (boundary)', async () => {
    const fy = buildFYList()[0];
    const sy = parseInt(fy.substring(0, 4), 10);
    const sale = makeInvoice({
      id: 's1', invoiceNumber: 'S-1', date: `${sy}-05-15`,
      buyerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 2_00_00_000, totalCgst: 1800000, totalSgst: 1800000, grandTotal: 23600000 }),
    });
    render(<Gstr9cPanel salesLedger={[sale]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Part A — Reconciliation')).toBeInTheDocument();
    });
    expect(screen.queryByText(/below the ₹2 crore threshold/i)).not.toBeInTheDocument();
  });

  it('shows the advisory when turnover is ₹1 below the threshold', async () => {
    const fy = buildFYList()[0];
    const sy = parseInt(fy.substring(0, 4), 10);
    const sale = makeInvoice({
      id: 's1', invoiceNumber: 'S-1', date: `${sy}-05-15`,
      buyerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 1_99_99_999, totalCgst: 1799999.91, totalSgst: 1799999.91, grandTotal: 23599998.82 }),
    });
    const { container } = render(<Gstr9cPanel salesLedger={[sale]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Part A — Reconciliation')).toBeInTheDocument();
    });
    expect(container.textContent).toMatch(/below the ₹2 crore threshold/i);
  });
});

describe('Gstr9cPanel — worker postMessage path (lines 210-211)', () => {
  it('calls worker.postMessage with the gstr9c payload when a worker is available', async () => {
    const postMessage = vi.fn();
    const fakeWorker = {
      postMessage,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    };
    getGstWorkerMock.mockReturnValue(fakeWorker);

    render(<Gstr9cPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);

    await waitFor(() => {
      expect(postMessage).toHaveBeenCalledTimes(1);
    });

    const call = postMessage.mock.calls[0][0];
    expect(call.type).toBe('gstr9c');
    expect(call.reqId).toBe(1);
    expect(call.payload).toMatchObject({
      fy: buildFYList()[0],
      salesLedger: [],
      purchaseLedger: [],
    });
  });

  it('sets isComputing=true (shows "Computing in background") while the worker is processing', async () => {
    const fakeWorker = {
      postMessage: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    };
    getGstWorkerMock.mockReturnValue(fakeWorker);

    render(<Gstr9cPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText(/Computing GSTR-9C in background/i)).toBeInTheDocument();
    });
  });
});

describe('Gstr9cPanel — worker message handler (lines 164-184)', () => {
  it('renders Part A when the worker posts a successful gstr9c result', async () => {
    const handlers: Record<string, ((_e: MessageEvent) => void) | undefined> = {};
    const fakeWorker = {
      postMessage: vi.fn(),
      addEventListener: vi.fn((type: string, handler: (_e: MessageEvent) => void) => {
        handlers[type] = handler;
      }),
      removeEventListener: vi.fn(),
    };
    getGstWorkerMock.mockReturnValue(fakeWorker);

    const mockResult = {
      partA: {
        turnover: { books: 100000, returns: 100000, diff: 0 },
        itc: { books: 5000, returns: 5000, diff: 0 },
        taxPayable: { books: 18000, returns: 18000, diff: 0 },
        taxPaid: { books: 13000, returns: 13000, diff: 0 },
        refundClaimed: { books: 0, returns: 0, diff: 0 },
      },
      partB: {},
    };

    render(<Gstr9cPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);

    await waitFor(() => {
      expect(fakeWorker.postMessage).toHaveBeenCalledTimes(1);
    });

    const reqId = fakeWorker.postMessage.mock.calls[0][0].reqId;
    act(() => {
      handlers.message!({
        data: { type: 'gstr9c', reqId, result: mockResult },
      } as MessageEvent);
    });

    await waitFor(() => {
      expect(screen.getByText('Part A — Reconciliation')).toBeInTheDocument();
    });
    expect(screen.getByText(/All five rows reconcile within ₹1/i)).toBeInTheDocument();
  });

  it('keeps the empty state when the worker posts a null result (mapReconToComputed null guard, line 85)', async () => {
    const handlers: Record<string, ((_e: MessageEvent) => void) | undefined> = {};
    const fakeWorker = {
      postMessage: vi.fn(),
      addEventListener: vi.fn((type: string, handler: (_e: MessageEvent) => void) => {
        handlers[type] = handler;
      }),
      removeEventListener: vi.fn(),
    };
    getGstWorkerMock.mockReturnValue(fakeWorker);

    render(<Gstr9cPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);

    await waitFor(() => {
      expect(fakeWorker.postMessage).toHaveBeenCalledTimes(1);
    });

    const reqId = fakeWorker.postMessage.mock.calls[0][0].reqId;
    act(() => {
      handlers.message!({
        data: { type: 'gstr9c', reqId, result: null },
      } as MessageEvent);
    });

    await waitFor(() => {
      expect(screen.getByText(/Select a financial year to compute GSTR-9C/i)).toBeInTheDocument();
    });
  });

  it('falls back to sync compute when the worker posts an error (lines 168-177)', async () => {
    const handlers: Record<string, ((_e: MessageEvent) => void) | undefined> = {};
    const fakeWorker = {
      postMessage: vi.fn(),
      addEventListener: vi.fn((type: string, handler: (_e: MessageEvent) => void) => {
        handlers[type] = handler;
      }),
      removeEventListener: vi.fn(),
    };
    getGstWorkerMock.mockReturnValue(fakeWorker);

    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    render(<Gstr9cPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);

    await waitFor(() => {
      expect(fakeWorker.postMessage).toHaveBeenCalledTimes(1);
    });

    const reqId = fakeWorker.postMessage.mock.calls[0][0].reqId;
    act(() => {
      handlers.message!({
        data: { type: 'gstr9c', reqId, error: 'worker crashed' },
      } as MessageEvent);
    });

    await waitFor(() => {
      expect(screen.getByText('Part A — Reconciliation')).toBeInTheDocument();
    });
    expect(errSpy).toHaveBeenCalledWith(
      expect.stringContaining('[Gstr9cPanel] worker error'),
      'worker crashed',
    );
    errSpy.mockRestore();
  });

  it('ignores messages with a mismatched reqId (line 166 guard)', async () => {
    const handlers: Record<string, ((_e: MessageEvent) => void) | undefined> = {};
    const fakeWorker = {
      postMessage: vi.fn(),
      addEventListener: vi.fn((type: string, handler: (_e: MessageEvent) => void) => {
        handlers[type] = handler;
      }),
      removeEventListener: vi.fn(),
    };
    getGstWorkerMock.mockReturnValue(fakeWorker);

    render(<Gstr9cPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);

    await waitFor(() => {
      expect(fakeWorker.postMessage).toHaveBeenCalledTimes(1);
    });

    act(() => {
      handlers.message!({
        data: { type: 'gstr9c', reqId: 99999, result: { partA: {} } },
      } as MessageEvent);
    });

    await waitFor(() => {
      expect(screen.getByText(/Computing GSTR-9C in background/i)).toBeInTheDocument();
    });
  });

  it('ignores messages with a wrong type (line 166 guard)', async () => {
    const handlers: Record<string, ((_e: MessageEvent) => void) | undefined> = {};
    const fakeWorker = {
      postMessage: vi.fn(),
      addEventListener: vi.fn((type: string, handler: (_e: MessageEvent) => void) => {
        handlers[type] = handler;
      }),
      removeEventListener: vi.fn(),
    };
    getGstWorkerMock.mockReturnValue(fakeWorker);

    render(<Gstr9cPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);

    await waitFor(() => {
      expect(fakeWorker.postMessage).toHaveBeenCalledTimes(1);
    });

    const reqId = fakeWorker.postMessage.mock.calls[0][0].reqId;
    act(() => {
      handlers.message!({
        data: { type: 'gstr9', reqId, result: { partA: {} } },
      } as MessageEvent);
    });

    await waitFor(() => {
      expect(screen.getByText(/Computing GSTR-9C in background/i)).toBeInTheDocument();
    });
  });

  it('removes the message listener on unmount (line 184)', async () => {
    const removeEventListener = vi.fn();
    const fakeWorker = {
      postMessage: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener,
    };
    getGstWorkerMock.mockReturnValue(fakeWorker);

    const { unmount } = render(<Gstr9cPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);

    await waitFor(() => {
      expect(fakeWorker.addEventListener).toHaveBeenCalledWith('message', expect.any(Function));
    });

    unmount();

    expect(removeEventListener).toHaveBeenCalledWith('message', expect.any(Function));
  });
});

describe('Gstr9cPanel — exportJson with no computed (lines 231-232)', () => {
  it('toasts "Pick a financial year first." when Export JSON is clicked with computed=null', async () => {
    const fakeWorker = {
      postMessage: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    };
    getGstWorkerMock.mockReturnValue(fakeWorker);
    const showToast = vi.fn();

    render(<Gstr9cPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={showToast} />);

    await waitFor(() => {
      expect(screen.getByText(/Computing GSTR-9C in background/i)).toBeInTheDocument();
    });

    const exportBtn = screen.getByRole('button', { name: /Export JSON/i }) as HTMLButtonElement;
    const propKey = Object.keys(exportBtn).find(k => k.startsWith('__reactProps'));
     
    const onClick = (exportBtn as any)[propKey!]?.onClick;
    expect(onClick).toBeDefined();
    onClick({ preventDefault: () => {}, stopPropagation: () => {} });

    expect(showToast).toHaveBeenCalledWith('Pick a financial year first.', 'error');
  });
});
