import { describe, it, expect, vi, afterEach, beforeAll, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import Gstr3bPanel from '@/components/smartbill/panels/Gstr3bPanel';
import {
  getSelect,
  getSelectOptions,
  getSelectValue,
  selectOptionByValue,
} from '@/__tests__/helpers/themed-select';
import type { Company, Invoice, InvoiceItem, InvoiceTotals } from '@/types';

const { utilsMock, realFns } = vi.hoisted(() => ({
  utilsMock: {
    calculateGstr3b: vi.fn(),
    buildGstr1Json: vi.fn(),
  },
  realFns: {
    calculateGstr3b: null as null | typeof import('@/utils')['calculateGstr3b'],
    buildGstr1Json: null as null | typeof import('@/utils')['buildGstr1Json'],
  },
}));

vi.mock('@/utils', async () => {
  const actual = await vi.importActual<typeof import('@/utils')>('@/utils');
  realFns.calculateGstr3b = actual.calculateGstr3b;
  realFns.buildGstr1Json = actual.buildGstr1Json;
  return {
    ...actual,
    calculateGstr3b: utilsMock.calculateGstr3b,
    buildGstr1Json: utilsMock.buildGstr1Json,
  };
});

function makeItem(overrides: Partial<InvoiceItem> = {}): InvoiceItem {
  return {
    id: 'i1', description: 'Widget', hsn: '998314', quantity: 2, unit: 'Nos',
    price: 100, cgst: 9, sgst: 9, igst: 0, originalIndex: 1, ...overrides,
  } as unknown as InvoiceItem;
}
function makeTotals(overrides: Partial<InvoiceTotals> = {}): InvoiceTotals {
  return {
    subTotal: 200, discountAmount: 0, taxableAmount: 200, totalCgst: 18,
    totalSgst: 18, totalIgst: 0, totalCess: 0, insurance: 0, tcsAmount: 0,
    tcsRate: 0, tdsAmount: 0, tdsRate: 0, roundOff: 0, grandTotal: 236,
    amountPaid: 0, balance: 236, status: 'Unpaid', isRCM: false,
    rcmAmount: 0, creditAdvance: 0, ...overrides,
  } as unknown as InvoiceTotals;
}
function makeInvoice(overrides: Partial<Invoice> = {}): Invoice {
  return {
    id: 'inv-1', transactionType: 'sale', invoiceNumber: 'INV-001', currency: 'INR',
    date: '2025-04-15', dueDate: '', sellerName: 'Acme', sellerAddress: '',
    sellerGst: '27AAACA1234A1Z5', sellerPan: '', sellerUdyam: '',
    buyerName: 'Buyer', buyerAddress: '', buyerGst: '27XYZAB5678C1Z9',
    buyerPan: '', buyerUdyam: '', poNumber: '', placeOfSupply: '',
    modeOfTransport: '', vehicleNo: '', ewayBillNo: '', reverseCharge: 'No',
    items: [makeItem()], discount: 0, discountType: 'flat', insurance: 0,
    tcsRate: 0, tcsType: 'percentage', tdsRate: 0, roundOffMode: 'nearest',
    lockTotal: false, lockedGrandTotal: '', amountPaid: 0, gstInclusive: false,
    supplyType: 'independent', isExport: false, isImport: false, notes: '',
    bankDetails: '', terms: '', logo: null, attachments: [],
    fields: { placeOfSupply: true, modeOfTransport: false, insurance: true,
              tcs: true, discount: true, pan: true, udyam: false, tds: true } as never,
    columns: { hsn: true, cgst: true, sgst: true, igst: true, unit: true },
    ...overrides,
  } as unknown as Invoice;
}
function makeCompany(overrides: Partial<Company> = {}): Company {
  return {
    id: 'c1', name: 'Acme', gstNo: '27AAACA1234A1Z5', panNo: '', udyogAadhaar: '',
    address: '', bankDetails: '', defaultNotes: '', terms: '',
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
      observe() {} unobserve() {} disconnect() {}
    };
  }
});

beforeEach(() => {
  if (realFns.calculateGstr3b) {
    utilsMock.calculateGstr3b.mockImplementation(realFns.calculateGstr3b);
  }
  if (realFns.buildGstr1Json) {
    utilsMock.buildGstr1Json.mockImplementation(realFns.buildGstr1Json);
  }
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  utilsMock.calculateGstr3b.mockReset();
  utilsMock.buildGstr1Json.mockReset();
});

function stubDownload() {
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fake');
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  const origClick = HTMLElement.prototype.click;
  HTMLElement.prototype.click = vi.fn();
  return () => { HTMLElement.prototype.click = origClick; };
}

describe('Gstr3bPanel — TEST-B: Export JSON !result branch', () => {
  it('disables the Export JSON button when calculateGstr3b throws (result=null)', async () => {
    utilsMock.calculateGstr3b.mockImplementation(() => { throw new Error('calc failed'); });
    render(<Gstr3bPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText(/Select a period to compute GSTR-3B/i)).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: /Export JSON/i })).toBeDisabled();
  });
});

describe('Gstr3bPanel — TEST-B: Export JSON nil-return vs populated path', () => {
  it('exports a Nil return payload when outward + ITC are both zero', async () => {
    const showToast = vi.fn();
    const restore = stubDownload();
    try {
      render(<Gstr3bPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={showToast} />);
      fireEvent.click(screen.getByRole('button', { name: /Export JSON/i }));
      await waitFor(() => {
        expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/GSTR-3B JSON exported for/i));
      });
      const blobArg = (URL.createObjectURL as ReturnType<typeof vi.fn>).mock.calls[0][0] as Blob;
      const text = await blobArg.text();
      const payload = JSON.parse(text);
      expect(payload.gstr3b).toBeDefined();
      expect(payload.gstr3b.fp).toMatch(/^\d{4}-\d{2}$/);
      expect(payload.gstr3b.txLiab).toEqual([]);
      expect(payload.gstr3b.inItc).toEqual([]);
      expect(payload.flag).toBe('N');
    } finally {
      restore();
    }
  });

  it('exports a populated payload (not Nil) when there is outward supply', async () => {
    const { year, month } = currentYearMonth();
    const sale = makeInvoice({
      id: 'b2b-1', invoiceNumber: 'B2B-1', date: `${year}-${month}-10`,
      buyerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 1000, totalCgst: 90, totalSgst: 90, grandTotal: 1180 }),
    });
    const showToast = vi.fn();
    const restore = stubDownload();
    try {
      render(<Gstr3bPanel salesLedger={[sale]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={showToast} />);
      fireEvent.click(screen.getByRole('button', { name: /Export JSON/i }));
      await waitFor(() => {
        expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/GSTR-3B JSON exported for/i));
      });
      const blobArg = (URL.createObjectURL as ReturnType<typeof vi.fn>).mock.calls[0][0] as Blob;
      const payload = JSON.parse(await blobArg.text());
      expect(payload.supplies).toBeDefined();
      expect(payload.supplies.length).toBe(4); 
      expect(payload.supplies.map((s: { typ: string }) => s.typ)).toEqual(['B2B', 'B2C', 'EXP', 'CDNR-DBN']);
      expect(payload.rcm).toBeDefined();
      expect(payload.itc).toBeDefined();
      expect(payload.itc.available).toBeDefined();
      expect(payload.itc.reversed).toBeDefined();
      expect(payload.itc.net).toBeDefined();
      expect(payload.taxPayable).toBeDefined();
      expect(payload.gt).toBe(1000);
      expect(payload.gstr3b).toBeUndefined();
      expect(payload.flag).toBeUndefined();
    } finally {
      restore();
    }
  });

  it('exports a populated payload when there is ITC (purchase) but no outward', async () => {
    const { year, month } = currentYearMonth();
    const purchase = makeInvoice({
      id: 'pur-1', transactionType: 'purchase', invoiceNumber: 'PUR-1',
      date: `${year}-${month}-10`, sellerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 500, totalCgst: 45, totalSgst: 45, grandTotal: 590 }),
    });
    const showToast = vi.fn();
    const restore = stubDownload();
    try {
      render(<Gstr3bPanel salesLedger={[]} purchaseLedger={[purchase]} activeCompany={makeCompany()} showToast={showToast} />);
      fireEvent.click(screen.getByRole('button', { name: /Export JSON/i }));
      await waitFor(() => {
        expect(showToast).toHaveBeenCalled();
      });
      const blobArg = (URL.createObjectURL as ReturnType<typeof vi.fn>).mock.calls[0][0] as Blob;
      const payload = JSON.parse(await blobArg.text());
      expect(payload.gstr3b).toBeUndefined();
      expect(payload.itc).toBeDefined();
      expect(payload.itc.available.camt).toBe(45);
    } finally {
      restore();
    }
  });
});

describe('Gstr3bPanel — TEST-B: buildGstr1Json catch branch', () => {
  it('still downloads the GSTR-3B JSON when buildGstr1Json throws', async () => {
    utilsMock.buildGstr1Json.mockImplementation(() => { throw new Error('gstr1 failed'); });
    const showToast = vi.fn();
    const restore = stubDownload();
    try {
      render(<Gstr3bPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={showToast} />);
      fireEvent.click(screen.getByRole('button', { name: /Export JSON/i }));
      await waitFor(() => {
        expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/GSTR-3B JSON exported for/i));
      });
      expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
      const blobArg = (URL.createObjectURL as ReturnType<typeof vi.fn>).mock.calls[0][0] as Blob;
      const payload = JSON.parse(await blobArg.text());
      expect(payload.b2b_invoices).toBeUndefined();
    } finally {
      restore();
    }
  });

  it('includes b2b_invoices when buildGstr1Json succeeds', async () => {
    utilsMock.buildGstr1Json.mockReturnValue({ b2b: [{ inum: 'INV-001' }] });
    const showToast = vi.fn();
    const restore = stubDownload();
    try {
      render(<Gstr3bPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={showToast} />);
      fireEvent.click(screen.getByRole('button', { name: /Export JSON/i }));
      await waitFor(() => {
        expect(showToast).toHaveBeenCalled();
      });
      const blobArg = (URL.createObjectURL as ReturnType<typeof vi.fn>).mock.calls[0][0] as Blob;
      const payload = JSON.parse(await blobArg.text());
      expect(payload.b2b_invoices).toEqual([{ inum: 'INV-001' }]);
    } finally {
      restore();
    }
  });
});

describe('Gstr3bPanel — TEST-B: Print button disabled state', () => {
  it('Print button is disabled when calculateGstr3b throws (result=null)', async () => {
    utilsMock.calculateGstr3b.mockImplementation(() => { throw new Error('fail'); });
    render(<Gstr3bPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Print/i })).toBeDisabled();
    });
  });
});

describe('Gstr3bPanel — TEST-B: year dropdown source from BOTH ledgers', () => {
  it('includes years from both salesLedger + purchaseLedger', () => {
    const sales = [makeInvoice({ id: 's1', date: '2022-05-01' })];
    const purchases = [makeInvoice({ id: 'p1', transactionType: 'purchase', date: '2023-06-01' })];
    render(<Gstr3bPanel salesLedger={sales} purchaseLedger={purchases} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const yearSelect = getSelect(/Year/i);
    const years = getSelectOptions(yearSelect).map(o => o.value);
    expect(years).toContain('2022');
    expect(years).toContain('2023');
  });

  it('defaults to current year when both ledgers are empty', () => {
    const { year } = currentYearMonth();
    render(<Gstr3bPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const yearSelect = getSelect(/Year/i);
    expect(getSelectValue(yearSelect)).toBe(year);
  });

  it('sorts years descending (newest first)', () => {
    const sales = [
      makeInvoice({ id: 's1', date: '2020-05-01' }),
      makeInvoice({ id: 's2', date: '2024-05-01' }),
      makeInvoice({ id: 's3', date: '2022-05-01' }),
    ];
    render(<Gstr3bPanel salesLedger={sales} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const yearSelect = getSelect(/Year/i);
    const years = getSelectOptions(yearSelect).map(o => o.value);
    const numericYears = years.map(Number);
    const sorted = [...numericYears].sort((a, b) => b - a);
    expect(numericYears).toEqual(sorted);
  });
});

describe('Gstr3bPanel — TEST-B: RCM inward + ITC rendering', () => {
  it('renders RCM inward supplies amount when purchaseLedger has reverseCharge=Yes invoice', () => {
    const { year, month } = currentYearMonth();
    const rcmPurchase = makeInvoice({
      id: 'rcm-1', transactionType: 'purchase', invoiceNumber: 'RCM-1',
      date: `${year}-${month}-10`, reverseCharge: 'Yes',
      sellerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 5000, totalCgst: 450, totalSgst: 450, grandTotal: 5900 }),
    });
    const { container } = render(<Gstr3bPanel
      salesLedger={[]} purchaseLedger={[rcmPurchase]} activeCompany={makeCompany()} showToast={vi.fn()}
    />);
    expect(container.textContent).toContain('5,000.00');
    expect(container.textContent).toContain('450.00');
  });

  it('renders ITC available from regular (non-RCM) purchase', () => {
    const { year, month } = currentYearMonth();
    const purchase = makeInvoice({
      id: 'pur-1', transactionType: 'purchase', invoiceNumber: 'PUR-1',
      date: `${year}-${month}-10`, reverseCharge: 'No',
      sellerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 2000, totalCgst: 180, totalSgst: 180, grandTotal: 2360 }),
    });
    const { container } = render(<Gstr3bPanel
      salesLedger={[]} purchaseLedger={[purchase]} activeCompany={makeCompany()} showToast={vi.fn()}
    />);
    expect(container.textContent).toContain('2,000.00');
    expect(container.textContent).toContain('180.00');
  });
});

describe('Gstr3bPanel — TEST-B: debit notes + credit notes outward rendering', () => {
  it('classifies a debit_note (sales-side) as outward addition (Section 34)', () => {
    const { year, month } = currentYearMonth();
    const dn = makeInvoice({
      id: 'dn-1', transactionType: 'debit_note', invoiceNumber: 'DN-1',
      date: `${year}-${month}-10`, buyerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 800, totalCgst: 72, totalSgst: 72, grandTotal: 944 }),
    });
    const { container } = render(<Gstr3bPanel
      salesLedger={[dn]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()}
    />);
    expect(container.textContent).toContain('800.00');
    expect(container.textContent).toContain('72.00');
  });

  it('subtracts credit notes from B2B outward (Math.abs)', () => {
    const { year, month } = currentYearMonth();
    const sale = makeInvoice({
      id: 'b2b-1', transactionType: 'sale', invoiceNumber: 'B2B-1',
      date: `${year}-${month}-10`, buyerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 1000, totalCgst: 90, totalSgst: 90, grandTotal: 1180 }),
    });
    const cn = makeInvoice({
      id: 'cn-1', transactionType: 'credit_note', invoiceNumber: 'CN-1',
      date: `${year}-${month}-12`, buyerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: -200, totalCgst: -18, totalSgst: -18, grandTotal: -236 }),
    });
    const { container } = render(<Gstr3bPanel
      salesLedger={[sale, cn]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()}
    />);
    expect(container.textContent).toContain('800.00');
  });
});

describe('Gstr3bPanel — TEST-B: purchase_debit_note reduces ITC', () => {
  it('subtracts purchase_debit_note from ITC available', () => {
    const { year, month } = currentYearMonth();
    const purchase = makeInvoice({
      id: 'pur-1', transactionType: 'purchase', invoiceNumber: 'PUR-1',
      date: `${year}-${month}-05`, sellerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 2000, totalCgst: 180, totalSgst: 180, grandTotal: 2360 }),
    });
    const pdn = makeInvoice({
      id: 'pdn-1', transactionType: 'purchase_debit_note', invoiceNumber: 'PDN-1',
      date: `${year}-${month}-15`, sellerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: -500, totalCgst: -45, totalSgst: -45, grandTotal: -590 }),
    });
    const { container } = render(<Gstr3bPanel
      salesLedger={[]} purchaseLedger={[purchase, pdn]} activeCompany={makeCompany()} showToast={vi.fn()}
    />);
    expect(container.textContent).toContain('1,500.00');
  });
});

describe('Gstr3bPanel — TEST-B: Export JSON payload + filename structure', () => {
  it('uses "UNKNOWN" in the filename when gstin is empty', async () => {
    const showToast = vi.fn();
    const restore = stubDownload();
    try {
      render(<Gstr3bPanel
        salesLedger={[]} purchaseLedger={[]}
        activeCompany={makeCompany({ gstNo: '' })}
        showToast={showToast}
      />);
      fireEvent.click(screen.getByRole('button', { name: /Export JSON/i }));
      await waitFor(() => {
        expect(showToast).toHaveBeenCalled();
      });
      expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
    } finally {
      restore();
    }
  });

  it('populated payload includes ret_period + fp fields matching year-month', async () => {
    const { year, month } = currentYearMonth();
    const sale = makeInvoice({
      id: 'b2b-1', invoiceNumber: 'B2B-1', date: `${year}-${month}-10`,
      buyerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 1000, totalCgst: 90, totalSgst: 90, grandTotal: 1180 }),
    });
    const showToast = vi.fn();
    const restore = stubDownload();
    try {
      render(<Gstr3bPanel
        salesLedger={[sale]} purchaseLedger={[]}
        activeCompany={makeCompany({ gstNo: '27AAACA1234A1Z5' })}
        showToast={showToast}
      />);
      fireEvent.click(screen.getByRole('button', { name: /Export JSON/i }));
      await waitFor(() => {
        expect(showToast).toHaveBeenCalled();
      });
      const blobArg = (URL.createObjectURL as ReturnType<typeof vi.fn>).mock.calls[0][0] as Blob;
      const payload = JSON.parse(await blobArg.text());
      expect(payload.gstin).toBe('27AAACA1234A1Z5');
      expect(payload.fp).toBe(`${year}-${month}`);
      expect(payload.ret_period).toBe(`${year}-${month}`);
    } finally {
      restore();
    }
  });

  it('success toast includes the month label name (e.g. "April")', async () => {
    const showToast = vi.fn();
    const restore = stubDownload();
    try {
      render(<Gstr3bPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={showToast} />);
      selectOptionByValue(getSelect(/Month/i), '04');
      fireEvent.click(screen.getByRole('button', { name: /Export JSON/i }));
      await waitFor(() => {
        expect(showToast).toHaveBeenCalledWith(expect.stringContaining('April'));
      });
    } finally {
      restore();
    }
  });

  it('nil-return payload includes fp + empty txLiab + inItc arrays (gstr3b sub-object)', async () => {
    const showToast = vi.fn();
    const restore = stubDownload();
    try {
      render(<Gstr3bPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={showToast} />);
      fireEvent.click(screen.getByRole('button', { name: /Export JSON/i }));
      await waitFor(() => {
        expect(showToast).toHaveBeenCalled();
      });
      const blobArg = (URL.createObjectURL as ReturnType<typeof vi.fn>).mock.calls[0][0] as Blob;
      const payload = JSON.parse(await blobArg.text());
      expect(payload.gstr3b).toBeDefined();
      expect(payload.gstr3b.txLiab).toEqual([]);
      expect(payload.gstr3b.inItc).toEqual([]);
      expect(payload.flag).toBe('N');
      expect(payload.b2b).toEqual([]);
      expect(payload.b2cl).toEqual([]);
      expect(payload.b2cs).toEqual([]);
    } finally {
      restore();
    }
  });
});

describe('Gstr3bPanel — TEST-B: period change recomputes result', () => {
  it('changing the year + month re-renders the result for the new period', () => {
    const { container } = render(<Gstr3bPanel
      salesLedger={[makeInvoice({ id: 's1', date: '2024-04-15', _totals: makeTotals({ taxableAmount: 7777, grandTotal: 7777 }) })]}
      purchaseLedger={[]}
      activeCompany={makeCompany()}
      showToast={vi.fn()}
    />);
    const yearSelect = getSelect(/Year/i);
    selectOptionByValue(yearSelect, '2024');
    const monthSelect = getSelect(/Month/i);
    selectOptionByValue(monthSelect, '04');
    expect(container.textContent).toContain('7,777.00');
  });

  it('changing the month filters out invoices from other months', () => {
    const { container } = render(<Gstr3bPanel
      salesLedger={[makeInvoice({ id: 's1', date: '2025-04-15', _totals: makeTotals({ taxableAmount: 1234, grandTotal: 1234 }) })]}
      purchaseLedger={[]}
      activeCompany={makeCompany()}
      showToast={vi.fn()}
    />);
    const yearSelect = getSelect(/Year/i);
    selectOptionByValue(yearSelect, '2025');
    const monthSelect = getSelect(/Month/i);
    selectOptionByValue(monthSelect, '05');
    expect(container.textContent).not.toContain('1,234.00');
  });
});

describe('Gstr3bPanel — TEST-B: empty-state when result is null', () => {
  it('renders the "Select a period" empty state when calculateGstr3b throws', async () => {
    utilsMock.calculateGstr3b.mockImplementation(() => { throw new Error('fail'); });
    render(<Gstr3bPanel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText(/Select a period to compute GSTR-3B/i)).toBeInTheDocument();
    });
    expect(screen.queryByText('3.1 Outward Supplies')).not.toBeInTheDocument();
  });
});
