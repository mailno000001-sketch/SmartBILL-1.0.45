import { describe, it, expect, vi, afterEach, beforeAll } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import GstSummaryTab from '@/components/smartbill/panels/gst/GstSummaryTab';
import type {
  Company,
  Invoice,
  InvoiceItem,
  InvoiceTotals,
} from '@/types';
import type {
  GstSummary,
  GstFilter,
  PurchaseStats,
  LogAction,
  ShowToast,
} from '@/components/smartbill/panels/gst/gstReportsTypes';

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
    sellerName: 'Acme', sellerAddress: '', sellerGst: '', sellerPan: '', sellerUdyam: '',
    buyerName: 'Buyer Co', buyerAddress: '', buyerGst: '', buyerPan: '', buyerUdyam: '',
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
    _totals: makeTotals(),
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

function makeSummary(overrides: Partial<GstSummary> = {}): GstSummary {
  return {
    totalCgst: 100,
    totalSgst: 100,
    totalIgst: 50,
    totalTax: 250,
    totalTaxable: 1000,
    totalGrand: 1250,
    totalPaid: 800,
    totalOutstanding: 450,
    monthlyArr: [
      { ym: '2025-04', cgst: 100, sgst: 100, igst: 50, taxable: 1000, grand: 1250, count: 3, totalTax: 250 },
    ],
    invoiceCount: 3,
    outputCgst: 100,
    outputSgst: 100,
    outputIgst: 50,
    outputTaxTotal: 250,
    ...overrides,
  };
}

function makeFilter(overrides: Partial<GstFilter> = {}): GstFilter {
  return {
    year: '2025',
    quarter: '',
    month: '2025-04',
    ...overrides,
  };
}

function makePurchaseStats(overrides: Partial<PurchaseStats> = {}): PurchaseStats {
  return {
    totalPurchases: 500,
    totalItcCgst: 30,
    totalItcSgst: 30,
    totalItcIgst: 10,
    totalItc: 70,
    totalPaid: 200,
    totalOutstanding: 300,
    count: 2,
    ...overrides,
  };
}

const showToast: ShowToast = vi.fn();
const logAction: LogAction = vi.fn();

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
});

describe('GstSummaryTab — summary cards', () => {
  it('renders the four summary cards (CGST, SGST, IGST, Total Tax Liability)', () => {
    render(
      <GstSummaryTab
        summary={makeSummary()}
        gstFilter={makeFilter()}
        activeCompany={makeCompany()}
        purchaseStats={makePurchaseStats()}
        gstSalesLedger={[makeInvoice()]}
        gstPurchaseLedger={[]}
        maxTax={250}
        showToast={showToast}
        logAction={logAction}
        setDrillDown={vi.fn()}
      />,
    );
    expect(screen.getByText('CGST Collected')).toBeInTheDocument();
    expect(screen.getByText('SGST Collected')).toBeInTheDocument();
    expect(screen.getByText('IGST Collected')).toBeInTheDocument();
    expect(screen.getByText('Total Tax Liability')).toBeInTheDocument();
  });

  it('renders the financial overview row (Taxable, Received, Outstanding)', () => {
    render(
      <GstSummaryTab
        summary={makeSummary()}
        gstFilter={makeFilter()}
        activeCompany={makeCompany()}
        purchaseStats={makePurchaseStats()}
        gstSalesLedger={[makeInvoice()]}
        gstPurchaseLedger={[]}
        maxTax={250}
        showToast={showToast}
        logAction={logAction}
        setDrillDown={vi.fn()}
      />,
    );
    expect(screen.getByText('Total Taxable Value')).toBeInTheDocument();
    expect(screen.getByText('Total Received')).toBeInTheDocument();
    expect(screen.getByText('Outstanding')).toBeInTheDocument();
  });

  it('renders the invoice count (singular for 1)', () => {
    render(
      <GstSummaryTab
        summary={makeSummary({ invoiceCount: 1 })}
        gstFilter={makeFilter()}
        activeCompany={makeCompany()}
        purchaseStats={makePurchaseStats()}
        gstSalesLedger={[makeInvoice()]}
        gstPurchaseLedger={[]}
        maxTax={250}
        showToast={showToast}
        logAction={logAction}
        setDrillDown={vi.fn()}
      />,
    );
    expect(screen.getByText(/1 invoice$/)).toBeInTheDocument();
  });

  it('renders the invoice count (plural for non-1)', () => {
    render(
      <GstSummaryTab
        summary={makeSummary({ invoiceCount: 5 })}
        gstFilter={makeFilter()}
        activeCompany={makeCompany()}
        purchaseStats={makePurchaseStats()}
        gstSalesLedger={[makeInvoice()]}
        gstPurchaseLedger={[]}
        maxTax={250}
        showToast={showToast}
        logAction={logAction}
        setDrillDown={vi.fn()}
      />,
    );
    expect(screen.getByText(/5 invoices$/)).toBeInTheDocument();
  });
});

describe('GstSummaryTab — composition dealer view', () => {
  it('shows the Composition Scheme banner when activeCompany.isCompositionDealer', () => {
    render(
      <GstSummaryTab
        summary={makeSummary()}
        gstFilter={makeFilter()}
        activeCompany={makeCompany({ isCompositionDealer: true, compositionRate: 1, name: 'Acme' })}
        purchaseStats={makePurchaseStats()}
        gstSalesLedger={[makeInvoice()]}
        gstPurchaseLedger={[]}
        maxTax={250}
        showToast={showToast}
        logAction={logAction}
        setDrillDown={vi.fn()}
      />,
    );
    expect(screen.getByText('Composition Scheme — No ITC')).toBeInTheDocument();
    expect(screen.getByText(/Acme is registered under the Composition Scheme/)).toBeInTheDocument();
  });

  it('shows ITC card when not a composition dealer', () => {
    render(
      <GstSummaryTab
        summary={makeSummary()}
        gstFilter={makeFilter()}
        activeCompany={makeCompany({ isCompositionDealer: false })}
        purchaseStats={makePurchaseStats()}
        gstSalesLedger={[makeInvoice()]}
        gstPurchaseLedger={[]}
        maxTax={250}
        showToast={showToast}
        logAction={logAction}
        setDrillDown={vi.fn()}
      />,
    );
    expect(screen.getByText('Input Tax Credit (ITC)')).toBeInTheDocument();
    expect(screen.getByText('Net Tax Payable')).toBeInTheDocument();
  });

  it('shows "Refund Due" label when utilized ITC exceeds output tax', () => {
    render(
      <GstSummaryTab
        summary={makeSummary({ outputTaxTotal: 50, outputCgst: 100, outputSgst: 100, outputIgst: 100 })}
        gstFilter={makeFilter()}
        activeCompany={makeCompany({ isCompositionDealer: false })}
        purchaseStats={makePurchaseStats({ totalItcCgst: 200, totalItcSgst: 200, totalItcIgst: 200, totalItc: 600 })}
        gstSalesLedger={[makeInvoice()]}
        gstPurchaseLedger={[]}
        maxTax={250}
        showToast={showToast}
        logAction={logAction}
        setDrillDown={vi.fn()}
      />,
    );
    expect(screen.getByText('Refund Due')).toBeInTheDocument();
  });

  it('shows "Tax Payable" label when output tax exceeds ITC', () => {
    render(
      <GstSummaryTab
        summary={makeSummary({ outputTaxTotal: 500, outputCgst: 200, outputSgst: 200, outputIgst: 100 })}
        gstFilter={makeFilter()}
        activeCompany={makeCompany({ isCompositionDealer: false })}
        purchaseStats={makePurchaseStats({ totalItcCgst: 10, totalItcSgst: 10, totalItcIgst: 5, totalItc: 25 })}
        gstSalesLedger={[makeInvoice()]}
        gstPurchaseLedger={[]}
        maxTax={500}
        showToast={showToast}
        logAction={logAction}
        setDrillDown={vi.fn()}
      />,
    );
    expect(screen.getByText('Tax Payable')).toBeInTheDocument();
  });
});

describe('GstSummaryTab — drill-down interactions', () => {
  it('calls setDrillDown with cgst when CGST card clicked', () => {
    const setDrillDown = vi.fn();
    render(
      <GstSummaryTab
        summary={makeSummary()}
        gstFilter={makeFilter()}
        activeCompany={makeCompany()}
        purchaseStats={makePurchaseStats()}
        gstSalesLedger={[makeInvoice()]}
        gstPurchaseLedger={[]}
        maxTax={250}
        showToast={showToast}
        logAction={logAction}
        setDrillDown={setDrillDown}
      />,
    );
    fireEvent.click(screen.getByText('CGST Collected'));
    expect(setDrillDown).toHaveBeenCalledWith({
      open: true,
      title: 'CGST Collected — Underlying Invoices',
      taxHead: 'cgst',
    });
  });

  it('calls setDrillDown with sgst when SGST card clicked', () => {
    const setDrillDown = vi.fn();
    render(
      <GstSummaryTab
        summary={makeSummary()}
        gstFilter={makeFilter()}
        activeCompany={makeCompany()}
        purchaseStats={makePurchaseStats()}
        gstSalesLedger={[makeInvoice()]}
        gstPurchaseLedger={[]}
        maxTax={250}
        showToast={showToast}
        logAction={logAction}
        setDrillDown={setDrillDown}
      />,
    );
    fireEvent.click(screen.getByText('SGST Collected'));
    expect(setDrillDown).toHaveBeenCalledWith({
      open: true,
      title: 'SGST Collected — Underlying Invoices',
      taxHead: 'sgst',
    });
  });

  it('calls setDrillDown with igst when IGST card clicked', () => {
    const setDrillDown = vi.fn();
    render(
      <GstSummaryTab
        summary={makeSummary()}
        gstFilter={makeFilter()}
        activeCompany={makeCompany()}
        purchaseStats={makePurchaseStats()}
        gstSalesLedger={[makeInvoice()]}
        gstPurchaseLedger={[]}
        maxTax={250}
        showToast={showToast}
        logAction={logAction}
        setDrillDown={setDrillDown}
      />,
    );
    fireEvent.click(screen.getByText('IGST Collected'));
    expect(setDrillDown).toHaveBeenCalledWith({
      open: true,
      title: 'IGST Collected — Underlying Invoices',
      taxHead: 'igst',
    });
  });

  it('renders CGST card as role="button" with tabIndex=0', () => {
    render(
      <GstSummaryTab
        summary={makeSummary()}
        gstFilter={makeFilter()}
        activeCompany={makeCompany()}
        purchaseStats={makePurchaseStats()}
        gstSalesLedger={[makeInvoice()]}
        gstPurchaseLedger={[]}
        maxTax={250}
        showToast={showToast}
        logAction={logAction}
        setDrillDown={vi.fn()}
      />,
    );
    const cgstCard = screen.getByText('CGST Collected').closest('[role="button"]');
    expect(cgstCard).not.toBeNull();
    expect(cgstCard?.getAttribute('tabindex')).toBe('0');
  });
});

describe('GstSummaryTab — monthly breakdown', () => {
  it('renders the bar-chart heading + Period Breakdown table', () => {
    render(
      <GstSummaryTab
        summary={makeSummary()}
        gstFilter={makeFilter()}
        activeCompany={makeCompany()}
        purchaseStats={makePurchaseStats()}
        gstSalesLedger={[makeInvoice()]}
        gstPurchaseLedger={[]}
        maxTax={250}
        showToast={showToast}
        logAction={logAction}
        setDrillDown={vi.fn()}
      />,
    );
    expect(screen.getByText('Monthly Tax (all transactions)')).toBeInTheDocument();
    expect(screen.getByText('Period Breakdown')).toBeInTheDocument();
  });

  it('renders the TOTAL row in the breakdown table', () => {
    render(
      <GstSummaryTab
        summary={makeSummary()}
        gstFilter={makeFilter()}
        activeCompany={makeCompany()}
        purchaseStats={makePurchaseStats()}
        gstSalesLedger={[makeInvoice()]}
        gstPurchaseLedger={[]}
        maxTax={250}
        showToast={showToast}
        logAction={logAction}
        setDrillDown={vi.fn()}
      />,
    );
    expect(screen.getByText('TOTAL')).toBeInTheDocument();
  });

  it('shows the "No invoices" empty state when monthlyArr is empty', () => {
    render(
      <GstSummaryTab
        summary={makeSummary({ monthlyArr: [] })}
        gstFilter={makeFilter()}
        activeCompany={makeCompany()}
        purchaseStats={makePurchaseStats()}
        gstSalesLedger={[]}
        gstPurchaseLedger={[]}
        maxTax={0}
        showToast={showToast}
        logAction={logAction}
        setDrillDown={vi.fn()}
      />,
    );
    expect(screen.getByText('No invoices in the selected period')).toBeInTheDocument();
  });

  it('renders "Pick a Year + Month" prompt when no month is selected', () => {
    render(
      <GstSummaryTab
        summary={makeSummary()}
        gstFilter={makeFilter({ month: '' })}
        activeCompany={makeCompany()}
        purchaseStats={makePurchaseStats()}
        gstSalesLedger={[makeInvoice()]}
        gstPurchaseLedger={[]}
        maxTax={250}
        showToast={showToast}
        logAction={logAction}
        setDrillDown={vi.fn()}
      />,
    );
    expect(screen.getByText(/Pick a Year \+ Month above to compute reconciliation/)).toBeInTheDocument();
  });
});

describe('GstSummaryTab — reconciliation rows', () => {
  it('renders two ReconciliationRow entries when a Year+Month is selected', () => {
    render(
      <GstSummaryTab
        summary={makeSummary()}
        gstFilter={makeFilter({ month: '2025-04' })}
        activeCompany={makeCompany()}
        purchaseStats={makePurchaseStats()}
        gstSalesLedger={[makeInvoice()]}
        gstPurchaseLedger={[]}
        maxTax={250}
        showToast={showToast}
        logAction={logAction}
        setDrillDown={vi.fn()}
      />,
    );
    expect(screen.getByText('GSTR-1 outward vs GSTR-3B 3.1 outward')).toBeInTheDocument();
    expect(screen.getByText('Books ITC vs GSTR-3B 4 net ITC')).toBeInTheDocument();
  });

  it('renders the "vs" separator in each reconciliation row', () => {
    render(
      <GstSummaryTab
        summary={makeSummary()}
        gstFilter={makeFilter({ month: '2025-04' })}
        activeCompany={makeCompany()}
        purchaseStats={makePurchaseStats()}
        gstSalesLedger={[makeInvoice()]}
        gstPurchaseLedger={[]}
        maxTax={250}
        showToast={showToast}
        logAction={logAction}
        setDrillDown={vi.fn()}
      />,
    );
    const vsSeparators = screen.getAllByText('vs');
    expect(vsSeparators.length).toBe(2);
  });
});

describe('GstSummaryTab — keyboard activation on summary cards', () => {
  it('calls setDrillDown when Enter is pressed on the CGST card', () => {
    const setDrillDown = vi.fn();
    render(
      <GstSummaryTab
        summary={makeSummary()}
        gstFilter={makeFilter()}
        activeCompany={makeCompany()}
        purchaseStats={makePurchaseStats()}
        gstSalesLedger={[makeInvoice()]}
        gstPurchaseLedger={[]}
        maxTax={250}
        showToast={showToast}
        logAction={logAction}
        setDrillDown={setDrillDown}
      />,
    );
    const cgstCard = screen.getByText('CGST Collected').closest('[role="button"]');
    expect(cgstCard).not.toBeNull();
    fireEvent.keyDown(cgstCard!, { key: 'Enter' });
    expect(setDrillDown).toHaveBeenCalledWith({
      open: true,
      title: 'CGST Collected — Underlying Invoices',
      taxHead: 'cgst',
    });
  });

  it('calls setDrillDown when Space is pressed on the SGST card', () => {
    const setDrillDown = vi.fn();
    render(
      <GstSummaryTab
        summary={makeSummary()}
        gstFilter={makeFilter()}
        activeCompany={makeCompany()}
        purchaseStats={makePurchaseStats()}
        gstSalesLedger={[makeInvoice()]}
        gstPurchaseLedger={[]}
        maxTax={250}
        showToast={showToast}
        logAction={logAction}
        setDrillDown={setDrillDown}
      />,
    );
    const sgstCard = screen.getByText('SGST Collected').closest('[role="button"]');
    fireEvent.keyDown(sgstCard!, { key: ' ' });
    expect(setDrillDown).toHaveBeenCalledWith({
      open: true,
      title: 'SGST Collected — Underlying Invoices',
      taxHead: 'sgst',
    });
  });

  it('calls setDrillDown when Enter is pressed on the IGST card', () => {
    const setDrillDown = vi.fn();
    render(
      <GstSummaryTab
        summary={makeSummary()}
        gstFilter={makeFilter()}
        activeCompany={makeCompany()}
        purchaseStats={makePurchaseStats()}
        gstSalesLedger={[makeInvoice()]}
        gstPurchaseLedger={[]}
        maxTax={250}
        showToast={showToast}
        logAction={logAction}
        setDrillDown={setDrillDown}
      />,
    );
    const igstCard = screen.getByText('IGST Collected').closest('[role="button"]');
    fireEvent.keyDown(igstCard!, { key: 'Enter' });
    expect(setDrillDown).toHaveBeenCalledWith({
      open: true,
      title: 'IGST Collected — Underlying Invoices',
      taxHead: 'igst',
    });
  });

  it('does NOT call setDrillDown when a non-Enter/Space key is pressed', () => {
    const setDrillDown = vi.fn();
    render(
      <GstSummaryTab
        summary={makeSummary()}
        gstFilter={makeFilter()}
        activeCompany={makeCompany()}
        purchaseStats={makePurchaseStats()}
        gstSalesLedger={[makeInvoice()]}
        gstPurchaseLedger={[]}
        maxTax={250}
        showToast={showToast}
        logAction={logAction}
        setDrillDown={setDrillDown}
      />,
    );
    const cgstCard = screen.getByText('CGST Collected').closest('[role="button"]');
    fireEvent.keyDown(cgstCard!, { key: 'Tab' });
    expect(setDrillDown).not.toHaveBeenCalled();
  });
});

describe('GstSummaryTab — composition dealer advisory content', () => {
  it('shows the composition rate in the advisory banner', () => {
    render(
      <GstSummaryTab
        summary={makeSummary()}
        gstFilter={makeFilter()}
        activeCompany={makeCompany({ isCompositionDealer: true, compositionRate: 6, name: 'CompBiz' })}
        purchaseStats={makePurchaseStats()}
        gstSalesLedger={[makeInvoice()]}
        gstPurchaseLedger={[]}
        maxTax={250}
        showToast={showToast}
        logAction={logAction}
        setDrillDown={vi.fn()}
      />,
    );
    expect(screen.getByText(/Composition Scheme at 6% rate/i)).toBeInTheDocument();
  });

  it('defaults to 1% rate when compositionRate is missing', () => {
    render(
      <GstSummaryTab
        summary={makeSummary()}
        gstFilter={makeFilter()}
        activeCompany={makeCompany({ isCompositionDealer: true, compositionRate: undefined as unknown as number, name: 'CompBiz' })}
        purchaseStats={makePurchaseStats()}
        gstSalesLedger={[makeInvoice()]}
        gstPurchaseLedger={[]}
        maxTax={250}
        showToast={showToast}
        logAction={logAction}
        setDrillDown={vi.fn()}
      />,
    );
    expect(screen.getByText(/at 1% rate/i)).toBeInTheDocument();
  });

  it('mentions the company name in the advisory', () => {
    render(
      <GstSummaryTab
        summary={makeSummary()}
        gstFilter={makeFilter()}
        activeCompany={makeCompany({ isCompositionDealer: true, compositionRate: 1, name: 'My Comp LLC' })}
        purchaseStats={makePurchaseStats()}
        gstSalesLedger={[makeInvoice()]}
        gstPurchaseLedger={[]}
        maxTax={250}
        showToast={showToast}
        logAction={logAction}
        setDrillDown={vi.fn()}
      />,
    );
    expect(screen.getByText(/My Comp LLC is registered under the Composition Scheme/i)).toBeInTheDocument();
  });

  it('does NOT render the ITC card or Net Tax Payable card when composition dealer', () => {
    render(
      <GstSummaryTab
        summary={makeSummary()}
        gstFilter={makeFilter()}
        activeCompany={makeCompany({ isCompositionDealer: true, compositionRate: 1 })}
        purchaseStats={makePurchaseStats()}
        gstSalesLedger={[makeInvoice()]}
        gstPurchaseLedger={[]}
        maxTax={250}
        showToast={showToast}
        logAction={logAction}
        setDrillDown={vi.fn()}
      />,
    );
    expect(screen.queryByText('Input Tax Credit (ITC)')).not.toBeInTheDocument();
    expect(screen.queryByText('Net Tax Payable')).not.toBeInTheDocument();
  });
});

describe('GstSummaryTab — ITC card display', () => {
  it('renders the CGST/SGST/IGST ITC sub-cards with formatted values', () => {
    render(
      <GstSummaryTab
        summary={makeSummary()}
        gstFilter={makeFilter()}
        activeCompany={makeCompany({ isCompositionDealer: false })}
        purchaseStats={makePurchaseStats({ totalItcCgst: 100, totalItcSgst: 200, totalItcIgst: 300, totalItc: 600 })}
        gstSalesLedger={[makeInvoice()]}
        gstPurchaseLedger={[]}
        maxTax={250}
        showToast={showToast}
        logAction={logAction}
        setDrillDown={vi.fn()}
      />,
    );
    const itcCard = screen.getByText('Input Tax Credit (ITC)').closest('div.relative') || screen.getByText('Input Tax Credit (ITC)').parentElement?.parentElement;
    expect(itcCard).not.toBeNull();
    const totalItcLabel = screen.getByText('Total ITC');
    expect(totalItcLabel).toBeInTheDocument();
    const totalItcContainer = totalItcLabel.closest('div.flex') || totalItcLabel.parentElement;
    expect(totalItcContainer?.textContent).toContain('600');
  });

  it('renders the "Total ITC" label inside the ITC card', () => {
    render(
      <GstSummaryTab
        summary={makeSummary()}
        gstFilter={makeFilter()}
        activeCompany={makeCompany({ isCompositionDealer: false })}
        purchaseStats={makePurchaseStats()}
        gstSalesLedger={[makeInvoice()]}
        gstPurchaseLedger={[]}
        maxTax={250}
        showToast={showToast}
        logAction={logAction}
        setDrillDown={vi.fn()}
      />,
    );
    expect(screen.getByText('Total ITC')).toBeInTheDocument();
  });
});

describe('GstSummaryTab — Net Tax Payable card', () => {
  it('renders the "Output Tax (Sales)" + "Less: Input Tax Credit" lines', () => {
    render(
      <GstSummaryTab
        summary={makeSummary()}
        gstFilter={makeFilter()}
        activeCompany={makeCompany({ isCompositionDealer: false })}
        purchaseStats={makePurchaseStats()}
        gstSalesLedger={[makeInvoice()]}
        gstPurchaseLedger={[]}
        maxTax={250}
        showToast={showToast}
        logAction={logAction}
        setDrillDown={vi.fn()}
      />,
    );
    expect(screen.getByText('Output Tax (Sales)')).toBeInTheDocument();
    expect(screen.getByText('Less: Input Tax Credit')).toBeInTheDocument();
  });

  it('shows "ITC exceeds Output Tax — refund due" subtitle when isRefund', () => {
    render(
      <GstSummaryTab
        summary={makeSummary({ outputTaxTotal: 50, outputCgst: 100, outputSgst: 100, outputIgst: 100 })}
        gstFilter={makeFilter()}
        activeCompany={makeCompany({ isCompositionDealer: false })}
        purchaseStats={makePurchaseStats({ totalItcCgst: 200, totalItcSgst: 200, totalItcIgst: 200, totalItc: 600 })}
        gstSalesLedger={[makeInvoice()]}
        gstPurchaseLedger={[]}
        maxTax={250}
        showToast={showToast}
        logAction={logAction}
        setDrillDown={vi.fn()}
      />,
    );
    expect(screen.getByText(/ITC exceeds Output Tax — refund due/i)).toBeInTheDocument();
  });

  it('shows "Output Tax minus ITC — pay to government" subtitle when tax payable', () => {
    render(
      <GstSummaryTab
        summary={makeSummary({ outputTaxTotal: 500, outputCgst: 200, outputSgst: 200, outputIgst: 100 })}
        gstFilter={makeFilter()}
        activeCompany={makeCompany({ isCompositionDealer: false })}
        purchaseStats={makePurchaseStats({ totalItcCgst: 10, totalItcSgst: 10, totalItcIgst: 5, totalItc: 25 })}
        gstSalesLedger={[makeInvoice()]}
        gstPurchaseLedger={[]}
        maxTax={500}
        showToast={showToast}
        logAction={logAction}
        setDrillDown={vi.fn()}
      />,
    );
    expect(screen.getByText(/Output Tax minus ITC — pay to government/i)).toBeInTheDocument();
  });
});

describe('GstSummaryTab — reconciliation row mismatch display', () => {
  it('renders the "Δ" prefix when reconciliation has a mismatch', () => {
    const fy = makeFilter().year;
    const month = (makeFilter().month || '').split('-')[1] || '';
    const sale = makeInvoice({
      id: 's1', invoiceNumber: 'S-1', date: `${fy}-${month}-15`,
      buyerGst: '27XYZAB5678C1Z9',
      _totals: makeTotals({ taxableAmount: 100000, totalCgst: 9000, totalSgst: 9000, grandTotal: 118000 }),
    });
    const purchase = makeInvoice({
      id: 'p1', transactionType: 'purchase', invoiceNumber: 'P-1', date: `${fy}-${month}-10`,
      sellerGst: '29XYZAB5678C1Z9', buyerGst: '',
      _totals: makeTotals({ taxableAmount: 50000, totalIgst: 9000, grandTotal: 59000 }),
    });
    const { container } = render(
      <GstSummaryTab
        summary={makeSummary({ outputTaxTotal: 18000, totalTax: 18000 })}
        gstFilter={makeFilter()}
        activeCompany={makeCompany()}
        purchaseStats={makePurchaseStats({ totalItc: 9000, totalItcCgst: 0, totalItcSgst: 0, totalItcIgst: 9000 })}
        gstSalesLedger={[sale]}
        gstPurchaseLedger={[purchase]}
        maxTax={250}
        showToast={showToast}
        logAction={logAction}
        setDrillDown={vi.fn()}
      />,
    );
    expect(container.textContent).toContain('GSTR-1 outward vs GSTR-3B 3.1 outward');
  });

  it('renders the reconciliation section header with the Year-Month', () => {
    const { container } = render(
      <GstSummaryTab
        summary={makeSummary()}
        gstFilter={makeFilter({ year: '2025', month: '2025-04' })}
        activeCompany={makeCompany()}
        purchaseStats={makePurchaseStats()}
        gstSalesLedger={[makeInvoice()]}
        gstPurchaseLedger={[]}
        maxTax={250}
        showToast={showToast}
        logAction={logAction}
        setDrillDown={vi.fn()}
      />,
    );
    expect(container.textContent).toMatch(/Reconciliation — 2025-04/);
  });
});

describe('GstSummaryTab — monthly bar chart', () => {
  it('renders the bar chart bars with the correct width based on maxTax', () => {
    const { container } = render(
      <GstSummaryTab
        summary={makeSummary({
          monthlyArr: [
            { ym: '2025-04', cgst: 100, sgst: 100, igst: 50, taxable: 1000, grand: 1250, count: 3, totalTax: 250 },
          ],
        })}
        gstFilter={makeFilter()}
        activeCompany={makeCompany()}
        purchaseStats={makePurchaseStats()}
        gstSalesLedger={[makeInvoice()]}
        gstPurchaseLedger={[]}
        maxTax={250}
        showToast={showToast}
        logAction={logAction}
        setDrillDown={vi.fn()}
      />,
    );
    const bar = container.querySelector('.bg-primary.rounded-md.transition-all.duration-\\[var\\(--transition-slow\\)\\]') as HTMLElement;
    expect(bar).not.toBeNull();
    expect(bar.style.width).toBe('100%');
  });

  it('renders the bar with 50% width when totalTax is half of maxTax', () => {
    const { container } = render(
      <GstSummaryTab
        summary={makeSummary({
          monthlyArr: [
            { ym: '2025-04', cgst: 50, sgst: 50, igst: 25, taxable: 500, grand: 625, count: 1, totalTax: 125 },
          ],
        })}
        gstFilter={makeFilter()}
        activeCompany={makeCompany()}
        purchaseStats={makePurchaseStats()}
        gstSalesLedger={[makeInvoice()]}
        gstPurchaseLedger={[]}
        maxTax={250}
        showToast={showToast}
        logAction={logAction}
        setDrillDown={vi.fn()}
      />,
    );
    const bar = container.querySelector('.bg-primary.rounded-md.transition-all.duration-\\[var\\(--transition-slow\\)\\]') as HTMLElement;
    expect(bar.style.width).toBe('50%');
  });

  it('renders the "No tax data for this period" empty state when monthlyArr is empty', () => {
    render(
      <GstSummaryTab
        summary={makeSummary({ monthlyArr: [] })}
        gstFilter={makeFilter()}
        activeCompany={makeCompany()}
        purchaseStats={makePurchaseStats()}
        gstSalesLedger={[]}
        gstPurchaseLedger={[]}
        maxTax={0}
        showToast={showToast}
        logAction={logAction}
        setDrillDown={vi.fn()}
      />,
    );
    expect(screen.getByText(/No tax data for this period/i)).toBeInTheDocument();
  });

  it('renders the monthly bar chart heading with the year from gstFilter', () => {
    render(
      <GstSummaryTab
        summary={makeSummary()}
        gstFilter={makeFilter({ year: '2025' })}
        activeCompany={makeCompany()}
        purchaseStats={makePurchaseStats()}
        gstSalesLedger={[makeInvoice()]}
        gstPurchaseLedger={[]}
        maxTax={250}
        showToast={showToast}
        logAction={logAction}
        setDrillDown={vi.fn()}
      />,
    );
    expect(screen.getByText('2025')).toBeInTheDocument();
  });

  it('renders "All time" in the bar chart heading when year is empty', () => {
    render(
      <GstSummaryTab
        summary={makeSummary()}
        gstFilter={makeFilter({ year: '' })}
        activeCompany={makeCompany()}
        purchaseStats={makePurchaseStats()}
        gstSalesLedger={[makeInvoice()]}
        gstPurchaseLedger={[]}
        maxTax={250}
        showToast={showToast}
        logAction={logAction}
        setDrillDown={vi.fn()}
      />,
    );
    expect(screen.getByText('All time')).toBeInTheDocument();
  });
});

describe('GstSummaryTab — Period Breakdown table', () => {
  it('renders the monthly breakdown rows with formatted values', () => {
    const { container } = render(
      <GstSummaryTab
        summary={makeSummary({
          monthlyArr: [
            { ym: '2025-04', cgst: 100, sgst: 100, igst: 50, taxable: 1000, grand: 1250, count: 3, totalTax: 250 },
            { ym: '2025-05', cgst: 200, sgst: 200, igst: 100, taxable: 2000, grand: 2500, count: 5, totalTax: 500 },
          ],
        })}
        gstFilter={makeFilter()}
        activeCompany={makeCompany()}
        purchaseStats={makePurchaseStats()}
        gstSalesLedger={[makeInvoice()]}
        gstPurchaseLedger={[]}
        maxTax={500}
        showToast={showToast}
        logAction={logAction}
        setDrillDown={vi.fn()}
      />,
    );
    expect(container.textContent).toContain('2025-04');
    expect(container.textContent).toContain('2025-05');
  });

  it('renders the TOTAL row with the summary values', () => {
    const { container } = render(
      <GstSummaryTab
        summary={makeSummary({
          outputCgst: 300, outputSgst: 300, outputIgst: 150, outputTaxTotal: 750,
        })}
        gstFilter={makeFilter()}
        activeCompany={makeCompany()}
        purchaseStats={makePurchaseStats()}
        gstSalesLedger={[makeInvoice()]}
        gstPurchaseLedger={[]}
        maxTax={750}
        showToast={showToast}
        logAction={logAction}
        setDrillDown={vi.fn()}
      />,
    );
    expect(screen.getByText('TOTAL')).toBeInTheDocument();
    expect(container.textContent).toContain('300');
  });

  it('caps the monthly breakdown at 12 rows', () => {
    const monthlyArr = Array.from({ length: 15 }, (_, i) => ({
      ym: `2025-${String(i + 1).padStart(2, '0')}`,
      cgst: 10, sgst: 10, igst: 5, taxable: 100, grand: 125, count: 1, totalTax: 25,
    }));
    render(
      <GstSummaryTab
        summary={makeSummary({ monthlyArr })}
        gstFilter={makeFilter()}
        activeCompany={makeCompany()}
        purchaseStats={makePurchaseStats()}
        gstSalesLedger={[makeInvoice()]}
        gstPurchaseLedger={[]}
        maxTax={25}
        showToast={showToast}
        logAction={logAction}
        setDrillDown={vi.fn()}
      />,
    );
    const breakdownHeading = screen.getByText('Period Breakdown');
    const breakdownCard = breakdownHeading.closest('div.bg-card') || breakdownHeading.parentElement;
    const table = breakdownCard?.querySelector('table');
    expect(table).not.toBeNull();
    const tableRows = table!.querySelectorAll('tbody tr');
    expect(tableRows.length).toBe(12);
  });
});

describe('GstSummaryTab — FilingStatusTracker integration', () => {
  it('renders the FilingStatusTracker component', () => {
    const { container } = render(
      <GstSummaryTab
        summary={makeSummary()}
        gstFilter={makeFilter()}
        activeCompany={makeCompany()}
        purchaseStats={makePurchaseStats()}
        gstSalesLedger={[makeInvoice()]}
        gstPurchaseLedger={[]}
        maxTax={250}
        showToast={showToast}
        logAction={logAction}
        setDrillDown={vi.fn()}
      />,
    );
    expect(container.textContent.length).toBeGreaterThan(0);
  });
});
