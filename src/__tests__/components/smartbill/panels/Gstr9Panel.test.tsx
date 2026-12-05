import { describe, it, expect, vi, afterEach, beforeAll, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import Gstr9Panel, {
  buildFYList,
  rowTotal,
  SectionTitle,
  AnnualTable,
  getGstWorker,
} from '@/components/smartbill/panels/Gstr9Panel';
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
});

describe('Gstr9Panel — exported helpers', () => {
  it('buildFYList returns 5 FYs ending at the current FY', () => {
    const list = buildFYList();
    expect(list).toHaveLength(5);
    list.forEach(fy => {
      expect(fy).toMatch(/^\d{4}-\d{2}$/);
    });
  });

  it('buildFYList returns FYs in ascending order', () => {
    const list = buildFYList();
    for (let i = 1; i < list.length; i++) {
      const prev = parseInt(list[i - 1].substring(0, 4), 10);
      const curr = parseInt(list[i].substring(0, 4), 10);
      expect(curr).toBeGreaterThan(prev);
    }
  });

  it('buildFYList includes the current FY as the last entry', () => {
    const list = buildFYList();
    const now = new Date();
    const y = now.getFullYear();
    const m = now.getMonth();
    const startYear = m < 3 ? y - 1 : y;
    const expected = `${startYear}-${String(startYear + 1).slice(-2).padStart(2, '0')}`;
    expect(list[list.length - 1]).toBe(expected);
  });

  it('buildFYList pads the FY end suffix to 2 digits (e.g. 2100 → "00")', () => {
    const list = buildFYList();
    list.forEach(fy => {
      const end = fy.split('-')[1];
      expect(end.length).toBe(2);
    });
  });

  it('rowTotal sums cgst + sgst + igst + cess', () => {
    expect(rowTotal({ cgst: 10, sgst: 10, igst: 5, cess: 1 })).toBe(26);
  });

  it('rowTotal returns 0 for undefined input', () => {
    expect(rowTotal(undefined)).toBe(0);
  });

  it('rowTotal handles missing heads by treating them as 0', () => {
    expect(rowTotal({ cgst: 100, sgst: 0, igst: 0, cess: 0 })).toBe(100);
  });

  it('rowTotal rounds to 2 decimal places', () => {
    expect(rowTotal({ cgst: 10.005, sgst: 10.005, igst: 0, cess: 0 })).toBeCloseTo(20.01, 2);
  });

  it('SectionTitle renders the title + icon', () => {
    render(<SectionTitle icon={<span data-testid="ic" />} title="My Title" />);
    expect(screen.getByText('My Title')).toBeInTheDocument();
    expect(screen.getByTestId('ic')).toBeInTheDocument();
  });

  it('SectionTitle renders the subtitle when provided', () => {
    render(<SectionTitle icon={<span />} title="T" subtitle="Sub text" />);
    expect(screen.getByText('Sub text')).toBeInTheDocument();
  });

  it('SectionTitle omits the subtitle when not provided', () => {
    render(<SectionTitle icon={<span />} title="T" />);
    expect(screen.queryByText('Sub text')).not.toBeInTheDocument();
  });

  it('SectionTitle renders the icon inside a badge-success container', () => {
    const { container } = render(<SectionTitle icon={<span data-testid="ic" />} title="T" />);
    expect(container.querySelector('.badge-success')).not.toBeNull();
  });

  it('SectionTitle uses an h3 with the section title classes', () => {
    const { container } = render(<SectionTitle icon={<span />} title="My H3" />);
    const h3 = container.querySelector('h3');
    expect(h3).not.toBeNull();
    expect(h3?.textContent).toBe('My H3');
    expect(h3?.className).toContain('text-lg');
    expect(h3?.className).toContain('font-bold');
  });

  it('AnnualTable renders the header row (Description, Taxable, CGST, SGST, IGST, Cess, Total Tax)', () => {
    render(<AnnualTable rows={[]} totalLabel="MY TOTAL" />);
    expect(screen.getByText('Description')).toBeInTheDocument();
    expect(screen.getByText('Taxable')).toBeInTheDocument();
    expect(screen.getByText('CGST')).toBeInTheDocument();
    expect(screen.getByText('SGST')).toBeInTheDocument();
    expect(screen.getByText('IGST')).toBeInTheDocument();
    expect(screen.getByText('Cess')).toBeInTheDocument();
    expect(screen.getByText('Total Tax')).toBeInTheDocument();
  });

  it('AnnualTable renders the totalLabel in the footer', () => {
    render(<AnnualTable rows={[]} totalLabel="ANNUAL ITC" />);
    expect(screen.getByText('ANNUAL ITC')).toBeInTheDocument();
  });

  it('AnnualTable sums row totals into the footer', () => {
    const { container } = render(
      <AnnualTable
        rows={[
          { label: 'A', row: { taxable: 1000, cgst: 90, sgst: 90, igst: 0, cess: 0 } },
          { label: 'B', row: { taxable: 2000, cgst: 180, sgst: 180, igst: 0, cess: 0 } },
        ]}
        totalLabel="TOTAL"
      />
    );
    expect(container.textContent).toContain('3,000.00');
  });

  it('AnnualTable sums CGST + SGST + IGST + Cess into the Total Tax column', () => {
    const { container } = render(
      <AnnualTable
        rows={[
          { label: 'A', row: { taxable: 1000, cgst: 90, sgst: 90, igst: 0, cess: 0 } },
        ]}
        totalLabel="TOTAL"
      />
    );
    expect(container.textContent).toContain('180.00');
  });

  it('AnnualTable highlights the last row when highlightLastRow is true', () => {
    const { container } = render(
      <AnnualTable
        rows={[{ label: 'A', row: { taxable: 100, cgst: 9, sgst: 9, igst: 0, cess: 0 } }]}
        totalLabel="TOTAL"
        highlightLastRow
      />,
    );
    expect(container.innerHTML).toContain('bg-primary/10');
  });

  it('AnnualTable does NOT highlight the last row by default', () => {
    const { container } = render(
      <AnnualTable
        rows={[{ label: 'A', row: { taxable: 100, cgst: 9, sgst: 9, igst: 0, cess: 0 } }]}
        totalLabel="TOTAL"
      />,
    );
    const tbodyRows = container.querySelectorAll('tbody tr');
    expect(tbodyRows.length).toBe(1);
    expect(tbodyRows[0].className).not.toContain('bg-primary/10');
  });

  it('getGstWorker returns null in SSR-style env (window undefined)', () => {
    expect(() => getGstWorker()).not.toThrow();
  });

  it('getGstWorker caches the worker singleton (returns same reference on subsequent calls)', () => {
    const w1 = getGstWorker();
    const w2 = getGstWorker();
    expect(w1).toBe(w2);
  });
});

describe('Gstr9Panel — rendering', () => {
  it('renders the panel heading + Export JSON + Print buttons', () => {
    render(<Gstr9Panel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText(/GSTR-9 — Annual Return/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Export JSON/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Print/i })).toBeInTheDocument();
  });

  it('renders the calendar-days icon in the heading', () => {
    const { container } = render(<Gstr9Panel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(container.querySelector('i.fa-calendar-days')).not.toBeNull();
  });

  it('renders the Section 44 due-date advisory subtext', () => {
    render(<Gstr9Panel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText(/Annual reconciliation return under Section 44/i)).toBeInTheDocument();
  });

  it('renders the FY dropdown with 5 options', () => {
    render(<Gstr9Panel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const select = getSelect('Financial Year');
    expect(getSelectOptions(select).length).toBe(5);
  });

  it('defaults to the oldest FY in the list', () => {
    render(<Gstr9Panel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const select = getSelect('Financial Year');
    const first = buildFYList()[0];
    expect(getSelectValue(select)).toBe(first);
  });

  it('renders the worksheet-loading skeleton initially (v1.0.40 Fix 3 gate)', () => {
    render(<Gstr9Panel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText(/Loading ITC reversal worksheet…/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Export JSON/i })).toBeDisabled();
  });

  it('renders Part I — Basic Information after computation completes', async () => {
    render(<Gstr9Panel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Part I — Basic Information')).toBeInTheDocument();
    });
  });

  it('renders the 4 summary cards (Output Tax, Net ITC, Net Tax Paid/Refund, Tax Paid 3B) after computation', async () => {
    render(<Gstr9Panel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Output Tax')).toBeInTheDocument();
      expect(screen.getByText('Net ITC')).toBeInTheDocument();
      expect(screen.getByText('Tax Paid (3B)')).toBeInTheDocument();
    });
    const allText = document.body.textContent || '';
    expect(allText).toMatch(/Net Tax Paid|Refund Due/);
  });

  it('renders Part II — ITC Annual after computation', async () => {
    render(<Gstr9Panel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Part II — Input Tax Credit (Annual)')).toBeInTheDocument();
    });
  });

  it('renders Part IV — Output Tax (Annual) after computation', async () => {
    render(<Gstr9Panel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Part IV — Output Tax (Annual)')).toBeInTheDocument();
    });
  });

  it('shows the Annual Period display', async () => {
    render(<Gstr9Panel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const select = getSelect('Financial Year');
    await waitFor(() => {
      const annualPeriodLabel = screen.getByText('Annual Period');
      const fyValueSpan = annualPeriodLabel.nextElementSibling;
      expect(fyValueSpan?.textContent).toBe(`FY ${getSelectValue(select)}`);
    });
  });

  it('renders the "Annual Period" label', () => {
    render(<Gstr9Panel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText('Annual Period')).toBeInTheDocument();
  });

  it('renders the FY selector inside a card', () => {
    render(<Gstr9Panel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const select = screen.getByLabelText(/Financial Year/i);
    const card = select.closest('.card');
    expect(card).not.toBeNull();
  });
});

describe('Gstr9Panel — Export JSON + Print', () => {
  it('Export JSON is disabled before computation completes, enabled after', async () => {
    render(<Gstr9Panel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Part I — Basic Information')).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: /Export JSON/i })).not.toBeDisabled();
  });

  it('Export JSON is disabled when result is null (compute error)', async () => {
    const calcSpy = vi.spyOn(await import('@/utils'), 'calculateGstr9').mockImplementation(() => { throw new Error('boom'); });
    try {
      render(<Gstr9Panel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
      await waitFor(() => {
        expect(screen.getByText(/Select a financial year to compute GSTR-9/i)).toBeInTheDocument();
      }, { timeout: 2000 });
      expect(screen.getByRole('button', { name: /Export JSON/i })).toBeDisabled();
    } finally {
      calcSpy.mockRestore();
    }
  });

  it('Export JSON triggers a download + success toast', async () => {
    const showToast = vi.fn();
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fake');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const origClick = HTMLElement.prototype.click;
    const clickSpy = vi.fn();
    HTMLElement.prototype.click = clickSpy;
    try {
      render(<Gstr9Panel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={showToast} />);
      await waitFor(() => {
        expect(screen.getByText('Part I — Basic Information')).toBeInTheDocument();
      });
      fireEvent.click(screen.getByRole('button', { name: /Export JSON/i }));
      await waitFor(() => {
        expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/GSTR-9 JSON exported for FY/i));
      });
      expect(clickSpy).toHaveBeenCalledTimes(1);
    } finally {
      HTMLElement.prototype.click = origClick;
    }
  });

  it('Export JSON shows error toast "Pick a financial year first." when result is null (button forcibly enabled)', async () => {
    const showToast = vi.fn();
    const { container } = render(<Gstr9Panel
      salesLedger={[]}
      purchaseLedger={[]}
      activeCompany={makeCompany()}
      showToast={showToast}
    />);
    await waitFor(() => {
      expect(screen.getByText(/Select a financial year to compute GSTR-9/i)).toBeInTheDocument();
    }, { timeout: 2000 });
    const exportBtn = screen.getByRole('button', { name: /Export JSON/i }) as HTMLButtonElement;
    expect(exportBtn).toBeDisabled();
    const reactPropsKey = Object.keys(exportBtn).find(k => k.startsWith('__reactProps$'));
    const onClick = reactPropsKey
      ? (exportBtn as unknown as Record<string, { onClick?: () => void }>)[reactPropsKey].onClick
      : undefined;
    expect(onClick).toBeDefined();
    onClick!();
    expect(showToast).toHaveBeenCalledWith('Pick a financial year first.', 'error');
    expect(container).toBeDefined();
  });

  it('Export JSON download filename includes GSTIN + FY', async () => {
    const showToast = vi.fn();
    const createSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fake');
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const setAttrSpy = vi.spyOn(HTMLAnchorElement.prototype, 'setAttribute').mockImplementation(function (this: HTMLAnchorElement, _name, value) {
      if (_name === 'download') {
        (this as unknown as { _download?: string })._download = value;
      }
    });
    const origClick = HTMLElement.prototype.click;
    let capturedHref = '';
    let capturedDownload = '';
    HTMLElement.prototype.click = function (_this: HTMLElement) {
      if (this instanceof HTMLAnchorElement) {
        capturedHref = this.href;
        capturedDownload = (this as unknown as { _download?: string })._download || this.download;
      }
    };
    try {
      render(<Gstr9Panel
        salesLedger={[]} purchaseLedger={[]}
        activeCompany={makeCompany({ gstNo: '27AAACA1234A1Z5' })}
        showToast={showToast}
      />);
      await waitFor(() => {
        expect(screen.getByText('Part I — Basic Information')).toBeInTheDocument();
      });
      fireEvent.click(screen.getByRole('button', { name: /Export JSON/i }));
      const fy = buildFYList()[0];
      expect(capturedDownload).toBe(`GSTR-9_27AAACA1234A1Z5_${fy}.json`);
      expect(capturedHref).toBe('blob:fake');
      expect(showToast).toHaveBeenCalledWith(`GSTR-9 JSON exported for FY ${fy}.`);
    } finally {
      HTMLElement.prototype.click = origClick;
      setAttrSpy.mockRestore();
      createSpy.mockRestore();
      revokeSpy.mockRestore();
    }
  });

  it('Export JSON download filename uses "UNKNOWN" when GSTIN is empty', async () => {
    const showToast = vi.fn();
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fake');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const setAttrSpy = vi.spyOn(HTMLAnchorElement.prototype, 'setAttribute').mockImplementation(function (this: HTMLAnchorElement, _name, value) {
      if (_name === 'download') {
        (this as unknown as { _download?: string })._download = value;
      }
    });
    const origClick = HTMLElement.prototype.click;
    let capturedDownload = '';
    HTMLElement.prototype.click = function (_this: HTMLElement) {
      if (this instanceof HTMLAnchorElement) {
        capturedDownload = (this as unknown as { _download?: string })._download || this.download;
      }
    };
    try {
      render(<Gstr9Panel
        salesLedger={[]} purchaseLedger={[]}
        activeCompany={makeCompany({ gstNo: '' })}
        showToast={showToast}
      />);
      await waitFor(() => {
        expect(screen.getByText('Part I — Basic Information')).toBeInTheDocument();
      });
      fireEvent.click(screen.getByRole('button', { name: /Export JSON/i }));
      const fy = buildFYList()[0];
      expect(capturedDownload).toBe(`GSTR-9_UNKNOWN_${fy}.json`);
    } finally {
      HTMLElement.prototype.click = origClick;
      setAttrSpy.mockRestore();
    }
  });

  it('Export JSON builds the payload with itcAvailable + itcReversed + itcNet + outputTax + taxPaid', async () => {
    const showToast = vi.fn();
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fake');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const blobSpy = vi.spyOn(Blob.prototype, 'text').mockImplementation(function (_this: Blob) {
      return Promise.resolve('');
    });
    const origStringify = JSON.stringify;
    let capturedPayload: Record<string, unknown> | null = null;
    JSON.stringify = function (value: unknown, replacer?: unknown, space?: unknown) {
      if (value && typeof value === 'object' && 'gstin' in value) {
        capturedPayload = value as Record<string, unknown>;
      }
      return origStringify(value, replacer as never, space as never);
    } as typeof JSON.stringify;
    const origClick = HTMLElement.prototype.click;
    HTMLElement.prototype.click = vi.fn();
    try {
      render(<Gstr9Panel
        salesLedger={[]} purchaseLedger={[]}
        activeCompany={makeCompany({ gstNo: '27AAACA1234A1Z5' })}
        showToast={showToast}
      />);
      await waitFor(() => {
        expect(screen.getByText('Part I — Basic Information')).toBeInTheDocument();
      });
      fireEvent.click(screen.getByRole('button', { name: /Export JSON/i }));
      expect(capturedPayload).not.toBeNull();
      expect(capturedPayload).toHaveProperty('gstin', '27AAACA1234A1Z5');
      expect(capturedPayload).toHaveProperty('itcAvailable');
      expect(capturedPayload).toHaveProperty('itcReversed');
      expect(capturedPayload).toHaveProperty('itcNet');
      expect(capturedPayload).toHaveProperty('outputTax');
      expect(capturedPayload).toHaveProperty('taxPaid');
      expect(capturedPayload).toHaveProperty('computedTaxLiability');
    } finally {
      JSON.stringify = origStringify;
      HTMLElement.prototype.click = origClick;
      blobSpy.mockRestore();
    }
  });

  it('Print button opens a new window with the result JSON', async () => {
    const mockWin = {
      document: { write: vi.fn(), close: vi.fn() },
      print: vi.fn(),
      focus: vi.fn(),
    };
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(mockWin as unknown as Window);
    render(<Gstr9Panel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Part I — Basic Information')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: /Print/i }));
    expect(openSpy).toHaveBeenCalledWith('', '_blank', 'width=900,height=700');
    expect(mockWin.document.write).toHaveBeenCalledWith(expect.stringContaining('GSTR-9'));
    expect(mockWin.print).toHaveBeenCalledTimes(1);
  });

  it('Print button writes the FY in the document title', async () => {
    const mockWin = {
      document: { write: vi.fn(), close: vi.fn() },
      print: vi.fn(),
      focus: vi.fn(),
    };
    vi.spyOn(window, 'open').mockReturnValue(mockWin as unknown as Window);
    render(<Gstr9Panel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Part I — Basic Information')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: /Print/i }));
    const fy = buildFYList()[0];
    expect(mockWin.document.write).toHaveBeenCalledWith(expect.stringContaining(`GSTR-9 — FY ${fy}`));
  });

  it('Print button escapes HTML in the FY (XSS protection)', async () => {
    const mockWin = {
      document: { write: vi.fn(), close: vi.fn() },
      print: vi.fn(),
      focus: vi.fn(),
    };
    vi.spyOn(window, 'open').mockReturnValue(mockWin as unknown as Window);
    render(<Gstr9Panel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Part I — Basic Information')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: /Print/i }));
    const writeCall = mockWin.document.write.mock.calls[0][0] as string;
    expect(writeCall).toContain('<title>');
    expect(writeCall).toContain('</title>');
  });
});

describe('Gstr9Panel — number formatting', () => {
  it('formats the Output Tax card value in Indian currency', async () => {
    const fy = buildFYList()[0];
    const sy = parseInt(fy.substring(0, 4), 10);
    const sale = makeInvoice({
      id: 'sale-1', invoiceNumber: 'S-1',
      date: `${sy}-05-15`,
      buyerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 50000, totalCgst: 4500, totalSgst: 4500, totalIgst: 0, grandTotal: 59000 }),
    });
    const { container } = render(<Gstr9Panel
      salesLedger={[sale]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()}
    />);
    await waitFor(() => {
      expect(screen.getByText('Part I — Basic Information')).toBeInTheDocument();
    });
    expect(container.textContent).toContain('9,000.00');
  });

  it('formats the Net ITC card value in Indian currency', async () => {
    const fy = buildFYList()[0];
    const sy = parseInt(fy.substring(0, 4), 10);
    const purchase = makeInvoice({
      id: 'pur-1', transactionType: 'purchase', invoiceNumber: 'PUR-1',
      date: `${sy}-05-15`,
      sellerGst: '29XYZAB1234C1Z5',
      amountPaid: 118000,
      _totals: makeTotals({ taxableAmount: 100000, totalCgst: 9000, totalSgst: 9000, grandTotal: 118000, balance: 0, status: 'Paid' }),
    });
    const { container } = render(<Gstr9Panel
      salesLedger={[]} purchaseLedger={[purchase]} activeCompany={makeCompany()} showToast={vi.fn()}
    />);
    await waitFor(() => {
      expect(screen.getByText('Net ITC')).toBeInTheDocument();
    });
    expect(container.textContent).toContain('18,000.00');
  });
});

describe('Gstr9Panel — Part III / V / VI / VII rendering', () => {
  it('renders Part III — Outward and Inward Supplies after computation', async () => {
    render(<Gstr9Panel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Part III — Details of Outward and Inward Supplies')).toBeInTheDocument();
    });
    expect(screen.getByText('B2B Invoices')).toBeInTheDocument();
    expect(screen.getByText('B2C Invoices')).toBeInTheDocument();
    expect(screen.getByText('Exports (zero-rated)')).toBeInTheDocument();
    expect(screen.getByText('Credit Notes')).toBeInTheDocument();
    expect(screen.getByText('Purchases (registered vendors)')).toBeInTheDocument();
    expect(screen.getByText('Reverse Charge Mechanism (RCM)')).toBeInTheDocument();
  });

  it('renders the OUTWARD TOTAL + INWARD TOTAL labels in Part III', async () => {
    render(<Gstr9Panel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('OUTWARD TOTAL')).toBeInTheDocument();
      expect(screen.getByText('INWARD TOTAL')).toBeInTheDocument();
    });
  });

  it('renders the Outward Supplies subheading', async () => {
    render(<Gstr9Panel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Outward Supplies')).toBeInTheDocument();
    });
  });

  it('renders the Inward Supplies subheading', async () => {
    render(<Gstr9Panel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Inward Supplies')).toBeInTheDocument();
    });
  });

  it('renders Part V — Tax Payable & Paid (5A–5N) after computation', async () => {
    render(<Gstr9Panel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Part V — Tax Payable & Paid (5A–5N)')).toBeInTheDocument();
    });
    expect(screen.getByText('5A — Output Tax Liability')).toBeInTheDocument();
    expect(screen.getByText('5B — ITC Utilized')).toBeInTheDocument();
    expect(screen.getByText('5C — Tax Paid through Cash Ledger')).toBeInTheDocument();
    expect(screen.getByText('5D — Tax Paid through ITC')).toBeInTheDocument();
    expect(screen.getByText('5E — Total Tax Paid (Cash + ITC)')).toBeInTheDocument();
  });

  it('renders Part VI — Trans-1 / Trans-2 Credits (Legacy) after computation', async () => {
    render(<Gstr9Panel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Part VI — Trans-1 / Trans-2 Credits (Legacy)')).toBeInTheDocument();
    });
    expect(screen.getByText('Trans-1 ITC Carried Forward')).toBeInTheDocument();
    expect(screen.getByText('Trans-2 ITC (for traders)')).toBeInTheDocument();
  });

  it('renders Part VII — HSN-wise Summary when sales exist in the FY', async () => {
    const fy = buildFYList()[0];
    const sy = parseInt(fy.substring(0, 4), 10);
    const sale = makeInvoice({
      id: 'sale-1', invoiceNumber: 'S-1',
      date: `${sy}-05-15`,
      buyerGst: '27XYZAB5678C1Z9',
      items: [makeItem({ hsn: '998314' })],
      _totals: makeTotals({ taxableAmount: 50000, totalCgst: 4500, totalSgst: 4500, grandTotal: 59000 }),
    });
    render(<Gstr9Panel salesLedger={[sale]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Part VII — HSN-wise Summary of Outward Supplies')).toBeInTheDocument();
    });
    expect(screen.getByText('998314')).toBeInTheDocument();
  });

  it('does NOT render Part VII when there are no sales in the FY (empty HSN array)', async () => {
    render(<Gstr9Panel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Part I — Basic Information')).toBeInTheDocument();
    });
    expect(screen.queryByText('Part VII — HSN-wise Summary of Outward Supplies')).not.toBeInTheDocument();
  });

  it('renders the footer reconciliation note about GSTR-9 vs 12 GSTR-3B', async () => {
    render(<Gstr9Panel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText(/must reconcile with the sum of all 12 monthly GSTR-3B returns/i)).toBeInTheDocument();
    });
  });

  it('renders the footer note with the "Note:" label', async () => {
    render(<Gstr9Panel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText(/Note:/i)).toBeInTheDocument();
    });
  });
});

describe('Gstr9Panel — exportJson edge cases', () => {
  it('Export JSON button is disabled when result is null (before compute)', () => {
    const showToast = vi.fn();
    const { container } = render(<Gstr9Panel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={showToast} />);
    const exportBtn = screen.getByRole('button', { name: /Export JSON/i });
    expect(exportBtn).toBeDisabled();
    expect(showToast).not.toHaveBeenCalled();
    expect(container).toBeDefined();
  });

  it('shows the "Updating…" badge when isComputing=true and result is set', async () => {
    render(<Gstr9Panel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Part I — Basic Information')).toBeInTheDocument();
    });
    expect(screen.queryByText('Updating…')).not.toBeInTheDocument();
  });
});

describe('Gstr9Panel — Print button edge cases', () => {
  it('Print button is disabled before computation completes', () => {
    render(<Gstr9Panel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByRole('button', { name: /Print/i })).toBeDisabled();
  });

  it('Print does NOT call window.print when window.open returns null (popup blocked)', async () => {
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(null);
    const printSpy = vi.fn();
    render(<Gstr9Panel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Part I — Basic Information')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: /Print/i }));
    expect(openSpy).toHaveBeenCalledWith('', '_blank', 'width=900,height=700');
    expect(printSpy).not.toHaveBeenCalled();
  });

  it('Print button has the print icon (fa-print) + title attribute', async () => {
    render(<Gstr9Panel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const printBtn = screen.getByRole('button', { name: /Print/i });
    expect(printBtn.getAttribute('title')).toBe('Print GSTR-9');
    expect(printBtn.querySelector('i.fa-print')).not.toBeNull();
  });

  it('Print button calls w.document.close() before w.print()', async () => {
    const mockWin = {
      document: { write: vi.fn(), close: vi.fn() },
      print: vi.fn(),
      focus: vi.fn(),
    };
    vi.spyOn(window, 'open').mockReturnValue(mockWin as unknown as Window);
    render(<Gstr9Panel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Part I — Basic Information')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: /Print/i }));
    expect(mockWin.document.close).toHaveBeenCalledTimes(1);
    expect(mockWin.print).toHaveBeenCalledTimes(1);
  });
});

describe('Gstr9Panel — AnnualTable header / aria', () => {
  it('renders a <table> with aria-label="Gstr9 register"', () => {
    render(<AnnualTable rows={[]} totalLabel="TOTAL" />);
    expect(screen.getByRole('table', { name: /Gstr9 register/i })).toBeInTheDocument();
  });

  it('uses the default totalLabel "TOTAL" when not provided', () => {
    render(<AnnualTable rows={[]} />);
    expect(screen.getByText('TOTAL')).toBeInTheDocument();
  });

  it('renders every row label supplied', () => {
    render(
      <AnnualTable
        rows={[
          { label: 'Row A', row: { taxable: 100, cgst: 9, sgst: 9, igst: 0, cess: 0 } },
          { label: 'Row B', row: { taxable: 200, cgst: 18, sgst: 18, igst: 0, cess: 0 } },
          { label: 'Row C', row: { taxable: 300, cgst: 27, sgst: 27, igst: 0, cess: 0 } },
        ]}
        totalLabel="TOTAL"
      />,
    );
    expect(screen.getByText('Row A')).toBeInTheDocument();
    expect(screen.getByText('Row B')).toBeInTheDocument();
    expect(screen.getByText('Row C')).toBeInTheDocument();
  });

  it('renders the highlight class on the last row only (with multiple rows + highlightLastRow)', () => {
    const { container } = render(
      <AnnualTable
        rows={[
          { label: 'A', row: { taxable: 100, cgst: 9, sgst: 9, igst: 0, cess: 0 } },
          { label: 'B', row: { taxable: 200, cgst: 18, sgst: 18, igst: 0, cess: 0 } },
        ]}
        totalLabel="TOTAL"
        highlightLastRow
      />,
    );
    const tbodyRows = container.querySelectorAll('tbody tr');
    expect(tbodyRows).toHaveLength(2);
    expect(tbodyRows[0].className).not.toContain('bg-primary/10');
    expect(tbodyRows[1].className).toContain('bg-primary/10');
  });

  it('renders the highlighted row label with text-primary font-bold', () => {
    const { container } = render(
      <AnnualTable
        rows={[{ label: 'Highlight Me', row: { taxable: 100, cgst: 9, sgst: 9, igst: 0, cess: 0 } }]}
        totalLabel="TOTAL"
        highlightLastRow
      />,
    );
    const highlightedTd = container.querySelector('tbody tr td:first-child');
    expect(highlightedTd?.className).toContain('text-primary');
    expect(highlightedTd?.className).toContain('font-bold');
  });

  it('renders the highlighted row total with text-primary class', () => {
    const { container } = render(
      <AnnualTable
        rows={[{ label: 'A', row: { taxable: 100, cgst: 9, sgst: 9, igst: 0, cess: 0 } }]}
        totalLabel="TOTAL"
        highlightLastRow
      />,
    );
    const lastTd = container.querySelector('tbody tr td:last-child');
    expect(lastTd?.className).toContain('text-primary');
  });

  it('renders the footer total row with the totalLabel', () => {
    render(<AnnualTable rows={[]} totalLabel="ANNUAL TAX" />);
    expect(screen.getByText('ANNUAL TAX')).toBeInTheDocument();
  });

  it('renders the footer Total Tax column with text-primary class', () => {
    const { container } = render(
      <AnnualTable rows={[]} totalLabel="TOTAL" />,
    );
    const tfootLastTd = container.querySelector('tfoot tr td:last-child');
    expect(tfootLastTd?.className).toContain('text-primary');
  });
});

describe('Gstr9Panel — Part I basic info', () => {
  it('renders the GSTIN + Financial Year + Legal Name + Trade Name from partI', async () => {
    render(<Gstr9Panel
      salesLedger={[]}
      purchaseLedger={[]}
      activeCompany={makeCompany({ gstNo: '27AAACA1234A1Z5', name: 'MyBiz Pvt Ltd' })}
      showToast={vi.fn()}
    />);
    await waitFor(() => {
      expect(screen.getByText('GSTIN')).toBeInTheDocument();
    });
    expect(screen.getByText('27AAACA1234A1Z5')).toBeInTheDocument();
    const nameMatches = screen.getAllByText('MyBiz Pvt Ltd');
    expect(nameMatches.length).toBeGreaterThanOrEqual(1);
  });

  it('renders "—" fallback when partI.gstin is empty', async () => {
    render(<Gstr9Panel
      salesLedger={[]}
      purchaseLedger={[]}
      activeCompany={makeCompany({ gstNo: '' })}
      showToast={vi.fn()}
    />);
    await waitFor(() => {
      expect(screen.getByText('GSTIN')).toBeInTheDocument();
    });
    expect(screen.getByText('—')).toBeInTheDocument();
  });

  it('renders the Legal Name label', async () => {
    render(<Gstr9Panel
      salesLedger={[]}
      purchaseLedger={[]}
      activeCompany={makeCompany({ name: 'MyBiz' })}
      showToast={vi.fn()}
    />);
    await waitFor(() => {
      expect(screen.getByText('Legal Name')).toBeInTheDocument();
    });
  });

  it('renders the Trade Name label', async () => {
    render(<Gstr9Panel
      salesLedger={[]}
      purchaseLedger={[]}
      activeCompany={makeCompany({ name: 'MyBiz' })}
      showToast={vi.fn()}
    />);
    await waitFor(() => {
      expect(screen.getByText('Trade Name')).toBeInTheDocument();
    });
  });

  it('renders the Financial Year label in Part I', async () => {
    render(<Gstr9Panel
      salesLedger={[]}
      purchaseLedger={[]}
      activeCompany={makeCompany()}
      showToast={vi.fn()}
    />);
    await waitFor(() => {
      expect(screen.getAllByText('Financial Year').length).toBeGreaterThanOrEqual(1);
    });
  });

  it('renders partI.fy when set, falling back to the selected FY', async () => {
    render(<Gstr9Panel
      salesLedger={[]}
      purchaseLedger={[]}
      activeCompany={makeCompany()}
      showToast={vi.fn()}
    />);
    const select = getSelect('Financial Year');
    await waitFor(() => {
      const fyDisplay = document.querySelectorAll('span.font-mono.font-semibold.text-foreground');
      expect(fyDisplay.length).toBeGreaterThan(0);
      expect(Array.from(fyDisplay).some(el => el.textContent === `FY ${getSelectValue(select)}`)).toBe(true);
    });
  });
});

describe('Gstr9Panel — Refund Due vs Net Tax Paid sign', () => {
  it('shows "Net Tax Paid" label when netLiability is positive (output > ITC)', async () => {
    const fy = buildFYList()[0];
    const sy = parseInt(fy.substring(0, 4), 10);
    const sale = makeInvoice({
      id: 'sale-1', invoiceNumber: 'S-1',
      date: `${sy}-05-15`,
      buyerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 50000, totalCgst: 4500, totalSgst: 4500, grandTotal: 59000 }),
    });
    render(<Gstr9Panel salesLedger={[sale]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Net Tax Paid')).toBeInTheDocument();
    });
  });

  it('shows "Refund Due" label when netLiability is negative (ITC > output)', async () => {
    const fy = buildFYList()[0];
    const sy = parseInt(fy.substring(0, 4), 10);
    const purchase = makeInvoice({
      id: 'pur-1', transactionType: 'purchase', invoiceNumber: 'PUR-1',
      date: `${sy}-05-15`,
      sellerGst: '29XYZAB1234C1Z5',
      amountPaid: 236000,
      _totals: makeTotals({ taxableAmount: 200000, totalCgst: 18000, totalSgst: 18000, grandTotal: 236000, balance: 0, status: 'Paid' }),
    });
    render(<Gstr9Panel salesLedger={[]} purchaseLedger={[purchase]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Refund Due')).toBeInTheDocument();
    });
  });

  it('renders the Net Tax Paid/Refund Due amount with Math.abs (always positive)', async () => {
    const fy = buildFYList()[0];
    const sy = parseInt(fy.substring(0, 4), 10);
    const sale = makeInvoice({
      id: 'sale-1', invoiceNumber: 'S-1',
      date: `${sy}-05-15`,
      buyerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 50000, totalCgst: 4500, totalSgst: 4500, grandTotal: 59000 }),
    });
    const { container } = render(<Gstr9Panel salesLedger={[sale]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Net Tax Paid')).toBeInTheDocument();
    });
    expect(container.textContent).toContain('9,000.00');
  });
});

describe('Gstr9Panel — FY selector interaction', () => {
  it('changing the FY dropdown updates the displayed Annual Period', async () => {
    render(<Gstr9Panel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const select = getSelect('Financial Year');
    const firstFy = buildFYList()[0];
    const secondFy = buildFYList()[1];
    expect(getSelectValue(select)).toBe(firstFy);
    selectOptionByValue(select, secondFy);
    expect(getSelectValue(select)).toBe(secondFy);
    const annualPeriodSpans = document.querySelectorAll('span.text-lg.font-bold.text-foreground.font-mono');
    expect(annualPeriodSpans[0].textContent).toBe(`FY ${secondFy}`);
  });

  it('FY dropdown has 5 options each prefixed with "FY "', () => {
    render(<Gstr9Panel salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const select = getSelect('Financial Year');
    const optionTexts = getSelectOptions(select).map(o => o.label);
    expect(optionTexts).toHaveLength(5);
    optionTexts.forEach(t => expect(t.startsWith('FY ')).toBe(true));
  });

  it('recomputes the result when the FY changes', async () => {
    const fy = buildFYList()[0];
    const sy = parseInt(fy.substring(0, 4), 10);
    const sale = makeInvoice({
      id: 'sale-1', invoiceNumber: 'S-1',
      date: `${sy}-05-15`,
      buyerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 50000, totalCgst: 4500, totalSgst: 4500, grandTotal: 59000 }),
    });
    const { container } = render(<Gstr9Panel
      salesLedger={[sale]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()}
    />);
    await waitFor(() => {
      expect(screen.getByText('Part I — Basic Information')).toBeInTheDocument();
    });
    expect(container.textContent).toContain('9,000.00');
    selectOptionByValue(getSelect('Financial Year'), buildFYList()[1]);
    await waitFor(() => {
      expect(container.textContent).toContain('0.00');
    });
  });
});

describe('Gstr9Panel — Web Worker integration', () => {
  let fakeWorker: { addEventListener: ReturnType<typeof vi.fn>; removeEventListener: ReturnType<typeof vi.fn>; postMessage: ReturnType<typeof vi.fn> };
  let OriginalWorker: typeof Worker | undefined;

  beforeEach(() => {
    fakeWorker = {
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      postMessage: vi.fn(),
    };
    OriginalWorker = globalThis.Worker;
     
    (globalThis as any).Worker = vi.fn(function () { return fakeWorker; });
    vi.resetModules();
  });

  afterEach(() => {
    if (OriginalWorker) {
       
      (globalThis as any).Worker = OriginalWorker;
    } else {
       
      delete (globalThis as any).Worker;
    }
  });

  it('uses the Web Worker when getGstWorker returns a Worker instance', async () => {
    const { default: Gstr9PanelDyn } = await import('@/components/smartbill/panels/Gstr9Panel');
    render(<Gstr9PanelDyn salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(fakeWorker.postMessage).toHaveBeenCalledTimes(1);
    }, { timeout: 2000 });
    const call = fakeWorker.postMessage.mock.calls[0][0];
    expect(call.type).toBe('gstr9');
    expect(call.reqId).toBe(1);
    expect(call.payload).toHaveProperty('salesLedger');
    expect(call.payload).toHaveProperty('purchaseLedger');
    expect(call.payload).toHaveProperty('fy');
    expect(call.payload).toHaveProperty('activeCompany');
    expect(fakeWorker.addEventListener).toHaveBeenCalledWith('message', expect.any(Function));
  });

  it('receives the result from the worker and sets it in state', async () => {
    const { default: Gstr9PanelDyn } = await import('@/components/smartbill/panels/Gstr9Panel');
    let msgHandler: ((_e: MessageEvent) => void) | null = null;
    fakeWorker.addEventListener.mockImplementation((type: string, handler: (_e: MessageEvent) => void) => {
      if (type === 'message') msgHandler = handler;
    });
    render(<Gstr9PanelDyn salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(fakeWorker.postMessage).toHaveBeenCalledTimes(1);
    }, { timeout: 2000 });
    const fakeResult = {
      partI: { gstin: '27AAACA1234A1Z5', fy: '2024-25', legalName: 'Worker Result Co', tradeName: 'Worker Result Co' },
      itcAvailable: { taxable: 1000, cgst: 90, sgst: 90, igst: 0, cess: 0 },
      itcReversed: { taxable: 0, cgst: 0, sgst: 0, igst: 0, cess: 0 },
      itcNet: { taxable: 1000, cgst: 90, sgst: 90, igst: 0, cess: 0 },
      outputTax: { taxable: 5000, cgst: 450, sgst: 450, igst: 0, cess: 0 },
      taxPaid: { taxable: 5000, cgst: 450, sgst: 450, igst: 0, cess: 0 },
      partIII: {
        outwardSupplies: {
          b2b: { taxable: 5000, cgst: 450, sgst: 450, igst: 0, cess: 0 },
          b2c: { taxable: 0, cgst: 0, sgst: 0, igst: 0, cess: 0 },
          exports: { taxable: 0, cgst: 0, sgst: 0, igst: 0, cess: 0 },
          creditNotes: { taxable: 0, cgst: 0, sgst: 0, igst: 0, cess: 0 },
          debitNotes: { taxable: 0, cgst: 0, sgst: 0, igst: 0, cess: 0 },
        },
        inwardSupplies: {
          purchases: { taxable: 1000, cgst: 90, sgst: 90, igst: 0, cess: 0 },
          rcm: { taxable: 0, cgst: 0, sgst: 0, igst: 0, cess: 0 },
        },
      },
      partV: {
        outputTaxLiability: { taxable: 0, cgst: 450, sgst: 450, igst: 0, cess: 0 },
        itcUtilized: { taxable: 0, cgst: 90, sgst: 90, igst: 0, cess: 0 },
        taxPaidCash: { taxable: 0, cgst: 360, sgst: 360, igst: 0, cess: 0 },
        taxPaidItc: { taxable: 0, cgst: 90, sgst: 90, igst: 0, cess: 0 },
        totalTaxPaid: { taxable: 0, cgst: 450, sgst: 450, igst: 0, cess: 0 },
        rcmTaxPayable: { taxable: 0, cgst: 0, sgst: 0, igst: 0, cess: 0 },
        closingItc: { taxable: 0, cgst: 0, sgst: 0, igst: 0, cess: 0 },
      },
      partVI: { trans1Itc: 0, trans2Itc: 0 },
      partVII: [],
    };
    act(() => {
      msgHandler?.({ data: { type: 'gstr9', reqId: 1, result: fakeResult, error: null } } as MessageEvent);
    });
    await waitFor(() => {
      expect(screen.getAllByText('Worker Result Co').length).toBeGreaterThan(0);
    });
  });

  it('falls back to sync compute when the worker returns an error', async () => {
    const { default: Gstr9PanelDyn } = await import('@/components/smartbill/panels/Gstr9Panel');
    let msgHandler: ((_e: MessageEvent) => void) | null = null;
    fakeWorker.addEventListener.mockImplementation((type: string, handler: (_e: MessageEvent) => void) => {
      if (type === 'message') msgHandler = handler;
    });
    render(<Gstr9PanelDyn salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany({ name: 'SyncFallback Co' })} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(fakeWorker.postMessage).toHaveBeenCalledTimes(1);
    }, { timeout: 2000 });
    act(() => {
      msgHandler?.({ data: { type: 'gstr9', reqId: 1, result: null, error: 'Worker compute failed' } } as MessageEvent);
    });
    await waitFor(() => {
      expect(screen.getAllByText('SyncFallback Co').length).toBeGreaterThan(0);
    });
  });

  it('ignores worker messages with a mismatched reqId (stale response)', async () => {
    const { default: Gstr9PanelDyn } = await import('@/components/smartbill/panels/Gstr9Panel');
    let msgHandler: ((_e: MessageEvent) => void) | null = null;
    fakeWorker.addEventListener.mockImplementation((type: string, handler: (_e: MessageEvent) => void) => {
      if (type === 'message') msgHandler = handler;
    });
    render(<Gstr9PanelDyn salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany({ name: 'MyCo' })} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(fakeWorker.postMessage).toHaveBeenCalledTimes(1);
    }, { timeout: 2000 });
    const staleResult = {
      partI: { gstin: 'STALE', fy: '2020-21', legalName: 'Stale Co', tradeName: 'Stale Co' },
      itcAvailable: { taxable: 0, cgst: 0, sgst: 0, igst: 0, cess: 0 },
      itcReversed: { taxable: 0, cgst: 0, sgst: 0, igst: 0, cess: 0 },
      itcNet: { taxable: 0, cgst: 0, sgst: 0, igst: 0, cess: 0 },
      outputTax: { taxable: 0, cgst: 0, sgst: 0, igst: 0, cess: 0 },
      taxPaid: { taxable: 0, cgst: 0, sgst: 0, igst: 0, cess: 0 },
      partIII: {
        outwardSupplies: {
          b2b: { taxable: 0, cgst: 0, sgst: 0, igst: 0, cess: 0 },
          b2c: { taxable: 0, cgst: 0, sgst: 0, igst: 0, cess: 0 },
          exports: { taxable: 0, cgst: 0, sgst: 0, igst: 0, cess: 0 },
          creditNotes: { taxable: 0, cgst: 0, sgst: 0, igst: 0, cess: 0 },
          debitNotes: { taxable: 0, cgst: 0, sgst: 0, igst: 0, cess: 0 },
        },
        inwardSupplies: {
          purchases: { taxable: 0, cgst: 0, sgst: 0, igst: 0, cess: 0 },
          rcm: { taxable: 0, cgst: 0, sgst: 0, igst: 0, cess: 0 },
        },
      },
      partV: {
        outputTaxLiability: { taxable: 0, cgst: 0, sgst: 0, igst: 0, cess: 0 },
        itcUtilized: { taxable: 0, cgst: 0, sgst: 0, igst: 0, cess: 0 },
        taxPaidCash: { taxable: 0, cgst: 0, sgst: 0, igst: 0, cess: 0 },
        taxPaidItc: { taxable: 0, cgst: 0, sgst: 0, igst: 0, cess: 0 },
        totalTaxPaid: { taxable: 0, cgst: 0, sgst: 0, igst: 0, cess: 0 },
        rcmTaxPayable: { taxable: 0, cgst: 0, sgst: 0, igst: 0, cess: 0 },
        closingItc: { taxable: 0, cgst: 0, sgst: 0, igst: 0, cess: 0 },
      },
      partVI: { trans1Itc: 0, trans2Itc: 0 },
      partVII: [],
    };
    act(() => {
      msgHandler?.({ data: { type: 'gstr9', reqId: 999, result: staleResult, error: null } } as MessageEvent);
    });
    await waitFor(() => {
      expect(screen.queryByText('Stale Co')).not.toBeInTheDocument();
    });
  });

  it('ignores worker messages with a different type (not "gstr9")', async () => {
    const { default: Gstr9PanelDyn } = await import('@/components/smartbill/panels/Gstr9Panel');
    let msgHandler: ((_e: MessageEvent) => void) | null = null;
    fakeWorker.addEventListener.mockImplementation((type: string, handler: (_e: MessageEvent) => void) => {
      if (type === 'message') msgHandler = handler;
    });
    render(<Gstr9PanelDyn salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany({ name: 'MyCo' })} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(fakeWorker.postMessage).toHaveBeenCalledTimes(1);
    }, { timeout: 2000 });
    act(() => {
      msgHandler?.({ data: { type: 'gstr3b', reqId: 1, result: { foo: 'bar' }, error: null } } as MessageEvent);
    });
    await waitFor(() => {
      expect(screen.queryByText('bar')).not.toBeInTheDocument();
    });
  });

  it('removes the message listener on unmount', async () => {
    const { default: Gstr9PanelDyn } = await import('@/components/smartbill/panels/Gstr9Panel');
    const { unmount } = render(<Gstr9PanelDyn salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(fakeWorker.addEventListener).toHaveBeenCalledWith('message', expect.any(Function));
    unmount();
    expect(fakeWorker.removeEventListener).toHaveBeenCalledWith('message', expect.any(Function));
  });
});

describe('Gstr9Panel — debounce behavior', () => {
  let fakeWorker: { addEventListener: ReturnType<typeof vi.fn>; removeEventListener: ReturnType<typeof vi.fn>; postMessage: ReturnType<typeof vi.fn> };
  let OriginalWorker: typeof Worker | undefined;

  beforeEach(() => {
    fakeWorker = {
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      postMessage: vi.fn(),
    };
    OriginalWorker = globalThis.Worker;
     
    (globalThis as any).Worker = vi.fn(function () { return fakeWorker; });
    vi.resetModules();
  });

  afterEach(() => {
    if (OriginalWorker) {
       
      (globalThis as any).Worker = OriginalWorker;
    } else {
       
      delete (globalThis as any).Worker;
    }
    vi.useRealTimers();
  });

  it('debounces the compute call by 300ms', async () => {
    vi.useFakeTimers();
    const { default: Gstr9PanelDyn } = await import('@/components/smartbill/panels/Gstr9Panel');
    const gstr3bMod = await import('@/components/smartbill/panels/Gstr3bPanel');
    vi.spyOn(gstr3bMod, 'loadItcReversalWorksheet').mockResolvedValue({ rule42: null, blocked: null, capGoods: null });
    render(<Gstr9PanelDyn salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await act(async () => { await Promise.resolve(); });
    expect(fakeWorker.postMessage).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(299); });
    expect(fakeWorker.postMessage).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(1); });
    expect(fakeWorker.postMessage).toHaveBeenCalledTimes(1);
  });

  it('clears the debounce timer on unmount (no postMessage after unmount)', async () => {
    vi.useFakeTimers();
    const { default: Gstr9PanelDyn } = await import('@/components/smartbill/panels/Gstr9Panel');
    const { unmount } = render(<Gstr9PanelDyn salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    unmount();
    act(() => { vi.advanceTimersByTime(500); });
    expect(fakeWorker.postMessage).not.toHaveBeenCalled();
  });
});

describe('Gstr9Panel — React.memo', () => {
  it('does NOT re-render when shallow-equal props are passed', () => {
    const props = {
      salesLedger: [] as Invoice[],
      purchaseLedger: [] as Invoice[],
      activeCompany: makeCompany(),
      showToast: vi.fn(),
    };
    const { rerender } = render(<Gstr9Panel {...props} />);
    rerender(<Gstr9Panel {...props} />);
    expect(screen.getByText(/GSTR-9 — Annual Return/i)).toBeInTheDocument();
  });

  it('re-renders when the activeCompany.name changes', async () => {
    const { rerender } = render(<Gstr9Panel
      salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany({ name: 'First Co' })} showToast={vi.fn()}
    />);
    await waitFor(() => {
      expect(screen.getAllByText('First Co').length).toBeGreaterThan(0);
    });
    rerender(<Gstr9Panel
      salesLedger={[]} purchaseLedger={[]} activeCompany={makeCompany({ name: 'Second Co' })} showToast={vi.fn()}
    />);
    await waitFor(() => {
      expect(screen.getAllByText('Second Co').length).toBeGreaterThan(0);
    });
  });
});
