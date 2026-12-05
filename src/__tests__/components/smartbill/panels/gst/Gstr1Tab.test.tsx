import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import Gstr1Tab from '@/components/smartbill/panels/gst/Gstr1Tab';
import type { Company, Invoice, InvoiceItem, InvoiceTotals } from '@/types';
import type { GstSummary, GstFilter, ShowToast } from '@/components/smartbill/panels/gst/gstReportsTypes';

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
    buyerName: 'Buyer Co', buyerAddress: '', buyerGst: '27XYZAB5678C1Z9', buyerPan: '', buyerUdyam: '',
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
    totalCgst: 18, totalSgst: 18, totalIgst: 0, totalTax: 36,
    totalTaxable: 200, totalGrand: 236, totalPaid: 0, totalOutstanding: 236,
    monthlyArr: [], invoiceCount: 1,
    outputCgst: 18, outputSgst: 18, outputIgst: 0, outputTaxTotal: 36,
    ...overrides,
  };
}

function makeFilter(overrides: Partial<GstFilter> = {}): GstFilter {
  return { year: '2025', quarter: '', month: '2025-04', ...overrides };
}

const showToast: ShowToast = vi.fn();

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Gstr1Tab — rendering', () => {
  it('renders the GSTR-1 Export heading', () => {
    render(
      <Gstr1Tab
        summary={makeSummary()}
        gstFilter={makeFilter()}
        activeCompany={makeCompany()}
        showToast={showToast}
      />,
    );
    expect(screen.getByText('GSTR-1 Export')).toBeInTheDocument();
  });

  it('renders the descriptive intro paragraph', () => {
    render(
      <Gstr1Tab
        summary={makeSummary()}
        gstFilter={makeFilter()}
        activeCompany={makeCompany()}
        showToast={showToast}
      />,
    );
    expect(screen.getByText(/Export outward supplies.*in GSTR-1 format/)).toBeInTheDocument();
  });

  it('renders the three export buttons', () => {
    render(
      <Gstr1Tab
        summary={makeSummary()}
        gstFilter={makeFilter()}
        activeCompany={makeCompany()}
        showToast={showToast}
      />,
    );
    expect(screen.getByRole('button', { name: /Export GSTR-1 JSON/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Download GSTR-1 CSV/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Nil Return JSON/ })).toBeInTheDocument();
  });

  it('renders the info callout about B2B invoice-wise details', () => {
    render(
      <Gstr1Tab
        summary={makeSummary()}
        gstFilter={makeFilter()}
        activeCompany={makeCompany()}
        showToast={showToast}
      />,
    );
    expect(screen.getByText(/Contains B2B invoice-wise details/)).toBeInTheDocument();
  });

  it('disables the JSON + CSV buttons when summary.invoiceCount is 0', () => {
    render(
      <Gstr1Tab
        summary={makeSummary({ invoiceCount: 0 })}
        gstFilter={makeFilter()}
        activeCompany={makeCompany()}
        showToast={showToast}
      />,
    );
    expect(screen.getByRole('button', { name: /Export GSTR-1 JSON/ }).hasAttribute('disabled')).toBe(true);
    expect(screen.getByRole('button', { name: /Download GSTR-1 CSV/ }).hasAttribute('disabled')).toBe(true);
  });

  it('does NOT disable the Nil Return button (always enabled)', () => {
    render(
      <Gstr1Tab
        summary={makeSummary({ invoiceCount: 0 })}
        gstFilter={makeFilter()}
        activeCompany={makeCompany()}
        showToast={showToast}
      />,
    );
    expect(screen.getByRole('button', { name: /Nil Return JSON/ }).hasAttribute('disabled')).toBe(false);
  });
});

describe('Gstr1Tab — JSON export', () => {
  it('shows error toast if no Year+Month is selected', () => {
    render(
      <Gstr1Tab
        summary={makeSummary()}
        gstFilter={makeFilter({ year: '', month: '' })}
        activeCompany={makeCompany({ ledger: [makeInvoice({ date: '2025-04-15' })] })}
        showToast={showToast}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Export GSTR-1 JSON/ }));
    expect(showToast).toHaveBeenCalledWith('Pick a Month first to export GSTR-1 JSON (GSTR-1 is a monthly return).', 'error');
  });

  it('disables the JSON button when the period has no sales invoices (purchases-only period)', () => {
    render(
      <Gstr1Tab
        summary={makeSummary()}
        gstFilter={makeFilter({ year: '2025', month: '2025-12' })}
        activeCompany={makeCompany({ ledger: [makeInvoice({ date: '2025-04-15' })] })}
        showToast={showToast}
      />,
    );
    const btn = screen.getByRole('button', { name: /Export GSTR-1 JSON/ });
    expect(btn.hasAttribute('disabled')).toBe(true);
    fireEvent.click(btn);
    expect(showToast).not.toHaveBeenCalledWith('No sales invoices for the selected period.', 'error');
  });

  it('shows success toast when JSON exported', () => {
    render(
      <Gstr1Tab
        summary={makeSummary()}
        gstFilter={makeFilter({ year: '2025', month: '2025-04' })}
        activeCompany={makeCompany({ ledger: [makeInvoice({ date: '2025-04-15' })] })}
        showToast={showToast}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Export GSTR-1 JSON/ }));
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('GSTR-1 JSON exported: 1 invoices.'));
  });
});

describe('Gstr1Tab — CSV export', () => {
  it('shows error toast when CSV has no sales invoices for the period', () => {
    render(
      <Gstr1Tab
        summary={makeSummary()}
        gstFilter={makeFilter({ year: '2025', month: '2025-12' })}
        activeCompany={makeCompany({ ledger: [makeInvoice({ date: '2025-04-15' })] })}
        showToast={showToast}
      />,
    );
    expect(screen.getByRole('button', { name: /Download GSTR-1 CSV/ }).hasAttribute('disabled')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: /Download GSTR-1 CSV/ }));
    expect(showToast).not.toHaveBeenCalledWith('No sales invoices for the selected period.', 'error');
  });

  it('enables the buttons in a period with sales even when purchases dominate the mixed count', () => {
    render(
      <Gstr1Tab
        summary={makeSummary({ invoiceCount: 0 })}
        gstFilter={makeFilter({ year: '2025', month: '2025-04' })}
        activeCompany={makeCompany({ ledger: [makeInvoice({ date: '2025-04-15' })] })}
        showToast={showToast}
      />,
    );
    expect(screen.getByRole('button', { name: /Export GSTR-1 JSON/ }).hasAttribute('disabled')).toBe(false);
    expect(screen.getByRole('button', { name: /Download GSTR-1 CSV/ }).hasAttribute('disabled')).toBe(false);
  });

  it('shows success toast when CSV exported', () => {
    render(
      <Gstr1Tab
        summary={makeSummary()}
        gstFilter={makeFilter({ year: '2025', month: '2025-04' })}
        activeCompany={makeCompany({ ledger: [makeInvoice({ date: '2025-04-15' })] })}
        showToast={showToast}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Download GSTR-1 CSV/ }));
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('GSTR-1 exported: 1 invoices.'));
  });

  it('filters out purchase-type invoices (only sales + credit/debit notes)', () => {
    const toast = vi.fn();
    render(
      <Gstr1Tab
        summary={makeSummary()}
        gstFilter={makeFilter({ year: '2025', month: '2025-04' })}
        activeCompany={makeCompany({
          ledger: [
            makeInvoice({ id: 'p1', date: '2025-04-10', transactionType: 'purchase' }),
          ],
        })}
        showToast={toast}
      />,
    );
    expect(screen.getByRole('button', { name: /Download GSTR-1 CSV/ }).hasAttribute('disabled')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: /Download GSTR-1 CSV/ }));
    expect(toast).not.toHaveBeenCalledWith('No sales invoices for the selected period.', 'error');
  });
});

describe('Gstr1Tab — HSN Summary Preview (Table 12 B2B/B2C split)', () => {

  it('renders the HSN Summary Preview inside the GSTR-1 Export card when the ledger matches the period', () => {
    render(
      <Gstr1Tab
        summary={makeSummary()}
        gstFilter={makeFilter({ year: '2025', month: '2025-04' })}
        activeCompany={makeCompany({ ledger: [makeInvoice({ date: '2025-04-15' })] })}
        showToast={showToast}
      />,
    );
    expect(screen.getByText(/HSN Summary Preview — Table 12/i)).toBeInTheDocument();
    expect(screen.getByText('B2B (registered)')).toBeInTheDocument();
    expect(screen.getByText('B2C (unregistered)')).toBeInTheDocument();
  });

  it('does NOT render the HSN Summary Preview when no sales invoices match the period', () => {
    render(
      <Gstr1Tab
        summary={makeSummary()}
        gstFilter={makeFilter({ year: '2025', month: '2025-04' })}
        activeCompany={makeCompany({ ledger: [makeInvoice({ date: '2025-02-15' })] })}
        showToast={showToast}
      />,
    );
    expect(screen.queryByText(/HSN Summary Preview — Table 12/i)).not.toBeInTheDocument();
  });
});

describe('Gstr1Tab — Nil Return', () => {
  it('shows error toast when no period selected for Nil Return', () => {
    render(
      <Gstr1Tab
        summary={makeSummary()}
        gstFilter={makeFilter({ year: '', month: '' })}
        activeCompany={makeCompany()}
        showToast={showToast}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Nil Return JSON/ }));
    expect(showToast).toHaveBeenCalledWith('Pick a Month first to file a Nil Return.', 'error');
  });

  it('shows success toast when Nil Return exported', () => {
    render(
      <Gstr1Tab
        summary={makeSummary()}
        gstFilter={makeFilter({ year: '2025', month: '2025-04' })}
        activeCompany={makeCompany({ gstNo: '27AAACA1234A1Z5' })}
        showToast={showToast}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Nil Return JSON/ }));
    expect(showToast).toHaveBeenCalledWith('Nil Return JSON exported for 2025-04.');
  });
});
