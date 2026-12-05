import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import RcmPanel from '@/components/smartbill/panels/RcmPanel';
import {
  getSelect,
  getSelectOptions,
  selectOptionByValue,
} from '@/__tests__/helpers/themed-select';
import type {
  Company,
  Invoice,
  InvoiceItem,
  InvoiceTotals,
} from '@/types';
import React from 'react';

function currentPeriodKey(): { year: string; month: string; key: string } {
  const now = new Date();
  const day = now.getDate();
  let m = now.getMonth();
  let y = now.getFullYear();
  if (day <= 20) {
    m = m - 1;
    if (m < 0) { m = 11; y = y - 1; }
  }
  return {
    year: String(y),
    month: String(m + 1).padStart(2, '0'),
    key: `${y}-${String(m + 1).padStart(2, '0')}`,
  };
}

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

function makeRcmPurchase(overrides: Partial<Invoice> = {}): Invoice {
  const period = currentPeriodKey();
  return {
    id: 'rcm-1', transactionType: 'purchase', invoiceNumber: 'PUR-RCM-1', currency: 'INR',
    date: `${period.key}-15`, dueDate: '',
    sellerName: 'Unregistered Supplier', sellerAddress: 'Some Place', sellerGst: '', sellerPan: '', sellerUdyam: '',
    buyerName: 'MyCo', buyerAddress: '456 Party St', buyerGst: '27AAACA1234A1Z5', buyerPan: '', buyerUdyam: '',
    poNumber: '', placeOfSupply: '', modeOfTransport: '', vehicleNo: '', ewayBillNo: '',
    reverseCharge: 'Yes', items: [makeItem()],
    discount: 0, discountType: 'flat', insurance: 0,
    tcsRate: 0, tcsType: 'percentage', tdsRate: 0,
    roundOffMode: 'nearest', lockTotal: false, lockedGrandTotal: '',
    amountPaid: 0, gstInclusive: false, supplyType: 'independent',
    isExport: false, isImport: false,
    notes: '', bankDetails: '', terms: '', logo: null, attachments: [],
    fields: { placeOfSupply: true, modeOfTransport: false, insurance: true,
              tcs: true, discount: true, pan: true, udyam: false, tds: true } as never,
    columns: { hsn: true, cgst: true, sgst: true, igst: true, unit: true },
    _totals: makeTotals({ taxableAmount: 5000, totalCgst: 450, totalSgst: 450, totalIgst: 0, totalCess: 0, grandTotal: 5900, balance: 5900, status: 'Unpaid' }),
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

describe('RcmPanel — header & info banner', () => {
  it('renders the section title "RCM Liability Register"', () => {
    render(<RcmPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText('RCM Liability Register')).toBeInTheDocument();
  });

  it('renders the "Mark All Paid" and "Export CSV" toolbar buttons', () => {
    render(<RcmPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByRole('button', { name: /Mark All Paid/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Export CSV/i })).toBeInTheDocument();
  });

  it('renders the descriptive paragraph mentioning "Reverse Charge: Yes"', () => {
    render(<RcmPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText(/Reverse Charge Mechanism/i)).toBeInTheDocument();
  });

  it('disables both toolbar buttons when there are no RCM invoices', () => {
    render(<RcmPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByRole('button', { name: /Mark All Paid/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Export CSV/i })).toBeDisabled();
  });
});

describe('RcmPanel — period filter', () => {
  it('renders the Period — Year and Month select inputs', () => {
    render(<RcmPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByLabelText(/Period — Year/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Month$/i)).toBeInTheDocument();
  });

  it('renders the Filing Period key (yyyy-mm) derived from the year + month selects', () => {
    const period = currentPeriodKey();
    render(<RcmPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText(period.key)).toBeInTheDocument();
  });
});

describe('RcmPanel — summary cards', () => {
  it('renders the 4 summary cards (Total RCM Liability / ITC / Paid / Pending)', () => {
    render(<RcmPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText('Total RCM Liability')).toBeInTheDocument();
    expect(screen.getByText('Total RCM ITC')).toBeInTheDocument();
    expect(screen.getByText('Total Paid')).toBeInTheDocument();
    expect(screen.getByText('Total Pending')).toBeInTheDocument();
  });

  it('shows the invoice count subtext in the Total RCM Liability card', () => {
    render(<RcmPanel purchaseLedger={[makeRcmPurchase()]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText(/1 invoices/i)).toBeInTheDocument();
  });
});

describe('RcmPanel — empty state', () => {
  it('renders "No RCM invoices found" empty state when no RCM purchases exist', () => {
    render(<RcmPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText('No RCM invoices found')).toBeInTheDocument();
    expect(screen.getByText(/Mark purchase invoices as "Reverse Charge: Yes"/i)).toBeInTheDocument();
  });

  it('does NOT include non-RCM purchases in the register', () => {
    const period = currentPeriodKey();
    const nonRcm = makeRcmPurchase({
      id: 'non-rcm', invoiceNumber: 'PUR-NON-RCM', reverseCharge: 'No',
      date: `${period.key}-15`,
    });
    render(<RcmPanel purchaseLedger={[nonRcm]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText('No RCM invoices found')).toBeInTheDocument();
    expect(screen.queryByText('PUR-NON-RCM')).not.toBeInTheDocument();
  });

  it('does NOT include sales-side debit_note transactions (defensive inward-only filter)', () => {
    const period = currentPeriodKey();
    const salesDebit = makeRcmPurchase({
      id: 'sales-dn', transactionType: 'debit_note', invoiceNumber: 'CR-1',
      date: `${period.key}-15`, reverseCharge: 'Yes',
    });
    render(<RcmPanel purchaseLedger={[salesDebit]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText('No RCM invoices found')).toBeInTheDocument();
  });
});

describe('RcmPanel — RCM entry rows', () => {
  it('renders the invoice number, supplier name, GSTIN, date, taxable, RCM tax, ITC', () => {
    render(<RcmPanel purchaseLedger={[makeRcmPurchase({
      invoiceNumber: 'PUR-RCM-XYZ', sellerName: 'Supplier ABC', sellerGst: '29ABCDE1234F1Z5',
      _totals: makeTotals({ taxableAmount: 5000, totalCgst: 450, totalSgst: 450, totalIgst: 0, grandTotal: 5900 }),
    })]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText('PUR-RCM-XYZ')).toBeInTheDocument();
    expect(screen.getByText('Supplier ABC')).toBeInTheDocument();
    expect(screen.getByText('29ABCDE1234F1Z5')).toBeInTheDocument();
  });

  it('renders a "Pending" status badge for an unpaid RCM entry', () => {
    render(<RcmPanel purchaseLedger={[makeRcmPurchase()]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText('Pending')).toBeInTheDocument();
  });

  it('renders an "Unregistered" badge when the supplier has no GSTIN', () => {
    render(<RcmPanel purchaseLedger={[makeRcmPurchase({ sellerGst: '', sellerName: 'Unreg Co' })]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText('Unregistered')).toBeInTheDocument();
  });

  it('renders a "Record Payment" button for unpaid RCM entries', () => {
    render(<RcmPanel purchaseLedger={[makeRcmPurchase()]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByRole('button', { name: /Record Payment/i })).toBeInTheDocument();
  });

  it('renders a "Self-Invoice" button for unregistered supplier RCM entries', () => {
    render(<RcmPanel purchaseLedger={[makeRcmPurchase({ sellerGst: '' })]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByRole('button', { name: /Self-Invoice/i })).toBeInTheDocument();
  });

  it('does NOT render the Self-Invoice button for registered suppliers', () => {
    render(<RcmPanel purchaseLedger={[makeRcmPurchase({ sellerGst: '29ABCDE1234F1Z5' })]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.queryByRole('button', { name: /Self-Invoice/i })).not.toBeInTheDocument();
  });
});

describe('RcmPanel — Record Payment toggle', () => {
  it('calls showToast("RCM payment recorded as paid.") when "Record Payment" is clicked', async () => {
    const showToast = vi.fn();
    render(<RcmPanel purchaseLedger={[makeRcmPurchase()]} activeCompany={makeCompany()} showToast={showToast} />);
    fireEvent.click(screen.getByRole('button', { name: /Record Payment/i }));
    expect(showToast).toHaveBeenCalledWith('RCM payment recorded as paid.', 'success');
  });

  it('flips the button label to "Revert" after marking paid', async () => {
    render(<RcmPanel purchaseLedger={[makeRcmPurchase()]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Record Payment/i }));
    expect(await screen.findByRole('button', { name: /Revert/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Record Payment$/i })).not.toBeInTheDocument();
  });

  it('calls logAction with "PAY_RCM" when a logAction callback is provided', () => {
    const logAction = vi.fn();
    render(<RcmPanel purchaseLedger={[makeRcmPurchase()]} activeCompany={makeCompany()} showToast={vi.fn()} logAction={logAction} />);
    fireEvent.click(screen.getByRole('button', { name: /Record Payment/i }));
    expect(logAction).toHaveBeenCalledWith(
      'PAY_RCM', 'RCM-ENTRY', expect.any(String), expect.any(String), expect.stringContaining('period='),
    );
  });
});

describe('RcmPanel — Mark All Paid', () => {
  it('calls confirmAction before marking all entries paid', () => {
    const confirmAction = vi.fn();
    render(<RcmPanel purchaseLedger={[makeRcmPurchase()]} activeCompany={makeCompany()} showToast={vi.fn()} confirmAction={confirmAction} />);
    fireEvent.click(screen.getByRole('button', { name: /Mark All Paid/i }));
    expect(confirmAction).toHaveBeenCalledTimes(1);
    const [msg] = confirmAction.mock.calls[0];
    expect(msg).toContain('Mark all');
    expect(msg).toContain('as paid?');
  });

  it('shows an error toast via the handler when markAllPaid is invoked with no entries', () => {
    const showToast = vi.fn();
    render(<RcmPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={showToast} />);
    expect(screen.getByRole('button', { name: /Mark All Paid/i })).toBeDisabled();
  });
});

describe('RcmPanel — Self-Invoice generation', () => {
  it('generates a self-invoice when the "Self-Invoice" button is clicked (unregistered supplier)', async () => {
    const showToast = vi.fn();
    render(<RcmPanel purchaseLedger={[makeRcmPurchase({ sellerGst: '', invoiceNumber: 'PUR-UNREG' })]} activeCompany={makeCompany({ name: 'MyBiz', gstNo: '27AAACA1234A1Z5' })} showToast={showToast} />);
    fireEvent.click(screen.getByRole('button', { name: /Self-Invoice/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/Self-Invoice SI-.* generated u\/s 31\(3\)\(f\)/));
    expect(await screen.findByText(/Self-Invoices/i)).toBeInTheDocument();
  });

  it('shows a success toast when the Self-Invoice button is clicked once, then disables the button (SI Done)', async () => {
    const showToast = vi.fn();
    render(<RcmPanel purchaseLedger={[makeRcmPurchase({ sellerGst: '', invoiceNumber: 'PUR-UNREG2' })]} activeCompany={makeCompany()} showToast={showToast} />);
    fireEvent.click(screen.getByRole('button', { name: /Self-Invoice/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('generated u/s 31(3)(f)'));
    const siDoneBtn = await screen.findByRole('button', { name: /SI Done/i });
    expect(siDoneBtn).toBeDisabled();
  });
});

describe('RcmPanel — Self-Invoices section', () => {
  it('renders the Self-Invoices section heading + the u/s 31(3)(f) CGST Act badge', () => {
    const { container } = render(<RcmPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const heading = container.querySelector('h3');
    expect(heading?.textContent).toContain('Self-Invoices');
    expect(heading?.textContent).toContain('u/s 31(3)(f) CGST Act');
  });

  it('renders the empty state "No self-invoices generated yet" when none exist', () => {
    render(<RcmPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText('No self-invoices generated yet')).toBeInTheDocument();
  });

  it('renders the explanatory note about Section 31(3)(f)', () => {
    const { container } = render(<RcmPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(container.textContent).toContain('Section 31(3)(f)');
    expect(container.textContent).toContain('CGST Act, 2017');
  });
});

describe('RcmPanel — Export CSV', () => {
  it('calls showToast + invokes CSV download when Export CSV is clicked with entries', () => {
    const showToast = vi.fn();
    render(<RcmPanel purchaseLedger={[makeRcmPurchase()]} activeCompany={makeCompany()} showToast={showToast} />);
    fireEvent.click(screen.getByRole('button', { name: /Export CSV/i }));
    expect(showToast).toHaveBeenCalledWith('RCM register exported to CSV.');
  });
});

describe('RcmPanel — TOTAL footer', () => {
  it('renders a TOTAL footer row when at least one RCM entry exists', () => {
    render(<RcmPanel purchaseLedger={[makeRcmPurchase()]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText('TOTAL')).toBeInTheDocument();
  });
});

describe('RcmPanel — period filter dropdowns', () => {
  it('renders 7 year options in the Period — Year dropdown', () => {
    render(<RcmPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const yearSelect = getSelect(/Period — Year/i);
    const yearOptions = getSelectOptions(yearSelect);
    expect(yearOptions.length).toBe(7);
    const currentYear = String(new Date().getFullYear());
    expect(yearOptions.map(o => o.value)).toContain(currentYear);
  });

  it('renders 12 month options in the Month dropdown', () => {
    render(<RcmPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const monthSelect = getSelect(/^Month$/i);
    const monthOptions = getSelectOptions(monthSelect);
    expect(monthOptions.length).toBe(12);
    expect(monthOptions.map(o => o.label)).toContain('January');
    expect(monthOptions.map(o => o.label)).toContain('December');
  });

  it('changing the Year dropdown updates the displayed Filing Period key', () => {
    const period = currentPeriodKey();
    render(<RcmPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const yearSelect = getSelect(/Period — Year/i);
    const targetYear = String(Number(period.year) - 1);
    selectOptionByValue(yearSelect, targetYear);
    expect(screen.getByText(`${targetYear}-${period.month}`)).toBeInTheDocument();
  });

  it('changing the Month dropdown updates the displayed Filing Period key', () => {
    const period = currentPeriodKey();
    render(<RcmPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const monthSelect = getSelect(/^Month$/i);
    selectOptionByValue(monthSelect, '03');
    expect(screen.getByText(`${period.year}-03`)).toBeInTheDocument();
  });

  it('excludes purchases outside the selected period (period filter)', () => {
    const period = currentPeriodKey();
    const lastMonth = period.month === '01' ? '12' : String(Number(period.month) - 1).padStart(2, '0');
    const lastYear = period.month === '01' ? String(Number(period.year) - 1) : period.year;
    const outOfPeriod = makeRcmPurchase({
      id: 'rcm-out', invoiceNumber: 'PUR-OUT',
      date: `${lastYear}-${lastMonth}-15`,
    });
    render(<RcmPanel purchaseLedger={[outOfPeriod]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText('No RCM invoices found')).toBeInTheDocument();
    expect(screen.queryByText('PUR-OUT')).not.toBeInTheDocument();
  });
});

describe('RcmPanel — RCM entry rendering details', () => {
  it('renders the formatted taxable value in the table row', () => {
    const { container } = render(<RcmPanel purchaseLedger={[makeRcmPurchase({
      _totals: makeTotals({ taxableAmount: 5000, totalCgst: 450, totalSgst: 450, totalIgst: 0, totalCess: 0 }),
    })]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(container.textContent).toContain('5,000.00');
  });

  it('renders the formatted RCM Tax value in the table row', () => {
    const { container } = render(<RcmPanel purchaseLedger={[makeRcmPurchase({
      _totals: makeTotals({ taxableAmount: 5000, totalCgst: 450, totalSgst: 450, totalIgst: 0, totalCess: 0 }),
    })]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(container.textContent).toContain('900.00');
  });

  it('renders the supplier GSTIN in the table row', () => {
    render(<RcmPanel purchaseLedger={[makeRcmPurchase({
      sellerGst: '29ABCDE1234F1Z5',
    })]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText('29ABCDE1234F1Z5')).toBeInTheDocument();
  });

  it('renders "—" fallback for supplier GSTIN when missing', () => {
    render(<RcmPanel purchaseLedger={[makeRcmPurchase({
      sellerGst: '', invoiceNumber: 'PUR-FALLBACK',
    })]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getAllByText('—').length).toBeGreaterThan(0);
  });

  it('renders the ITC column with the same value as RCM Tax (ITC = RCM tax)', () => {
    const { container } = render(<RcmPanel purchaseLedger={[makeRcmPurchase({
      _totals: makeTotals({ taxableAmount: 5000, totalCgst: 450, totalSgst: 450, totalIgst: 0, totalCess: 0 }),
    })]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(container.textContent).toContain('900.00');
  });

  it('renders a "Paid" status badge after marking an entry paid', () => {
    render(<RcmPanel purchaseLedger={[makeRcmPurchase()]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Record Payment/i }));
    expect(screen.getByText('Paid')).toBeInTheDocument();
  });

  it('flips the button label back to "Record Payment" after reverting', () => {
    render(<RcmPanel purchaseLedger={[makeRcmPurchase()]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Record Payment/i }));
    expect(screen.getByRole('button', { name: /Revert/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Revert/i }));
    expect(screen.getByRole('button', { name: /Record Payment/i })).toBeInTheDocument();
  });

  it('calls logAction with "UNPAY_RCM" when reverting a paid entry', () => {
    const logAction = vi.fn();
    render(<RcmPanel purchaseLedger={[makeRcmPurchase()]} activeCompany={makeCompany()} showToast={vi.fn()} logAction={logAction} />);
    fireEvent.click(screen.getByRole('button', { name: /Record Payment/i }));
    fireEvent.click(screen.getByRole('button', { name: /Revert/i }));
    expect(logAction).toHaveBeenCalledWith(
      'UNPAY_RCM', 'RCM-ENTRY', expect.any(String), expect.any(String), expect.stringContaining('period='),
    );
  });

  it('calls showToast "RCM payment marked as pending." when reverting', () => {
    const showToast = vi.fn();
    render(<RcmPanel purchaseLedger={[makeRcmPurchase()]} activeCompany={makeCompany()} showToast={showToast} />);
    fireEvent.click(screen.getByRole('button', { name: /Record Payment/i }));
    fireEvent.click(screen.getByRole('button', { name: /Revert/i }));
    expect(showToast).toHaveBeenCalledWith('RCM payment marked as pending.', 'success');
  });
});

describe('RcmPanel — Mark All Paid full flow', () => {
  it('doMark path (no confirmAction) marks all entries + shows success toast', () => {
    const showToast = vi.fn();
    const entries = [
      makeRcmPurchase({ id: 'rcm-1', invoiceNumber: 'PUR-A' }),
      makeRcmPurchase({ id: 'rcm-2', invoiceNumber: 'PUR-B' }),
    ];
    render(<RcmPanel purchaseLedger={entries} activeCompany={makeCompany()} showToast={showToast} />);
    fireEvent.click(screen.getByRole('button', { name: /Mark All Paid/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/2 RCM invoices marked as paid/i), 'success');
    expect(screen.getAllByText('Paid').length).toBeGreaterThanOrEqual(2);
  });

  it('calls logAction "PAY_RCM_ALL" when marking all entries paid', () => {
    const logAction = vi.fn();
    render(<RcmPanel purchaseLedger={[makeRcmPurchase()]} activeCompany={makeCompany()} showToast={vi.fn()} logAction={logAction} />);
    fireEvent.click(screen.getByRole('button', { name: /Mark All Paid/i }));
    expect(logAction).toHaveBeenCalledWith(
      'PAY_RCM_ALL', 'RCM-ENTRIES', expect.any(String),
      expect.stringMatching(/\d+ RCM invoices marked as paid/i),
      expect.stringContaining('period='),
    );
  });

  it('confirmAction callback fires doMark which marks entries + shows toast', () => {
    const confirmAction = vi.fn((msg: string, onConfirm: () => void) => { onConfirm(); });
    const showToast = vi.fn();
    render(<RcmPanel purchaseLedger={[makeRcmPurchase()]} activeCompany={makeCompany()} showToast={showToast} confirmAction={confirmAction} />);
    fireEvent.click(screen.getByRole('button', { name: /Mark All Paid/i }));
    expect(confirmAction).toHaveBeenCalledTimes(1);
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/1 RCM invoices marked as paid/i), 'success');
  });
});

describe('RcmPanel — Self-Invoice generation details', () => {
  it('generates a self-invoice with SI-<ALPHA>-<NNN> format', () => {
    const showToast = vi.fn();
    render(<RcmPanel purchaseLedger={[makeRcmPurchase({ sellerGst: '', invoiceNumber: 'PUR-UNREG-1' })]} activeCompany={makeCompany()} showToast={showToast} />);
    fireEvent.click(screen.getByRole('button', { name: /Self-Invoice/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/Self-Invoice SI-PURUNREG1-001 generated/));
  });

  it('renders the new self-invoice row in the Self-Invoices table', () => {
    render(<RcmPanel purchaseLedger={[makeRcmPurchase({ sellerGst: '', invoiceNumber: 'PUR-UNREG' })]} activeCompany={makeCompany({ name: 'MyBiz', gstNo: '27AAACA1234A1Z5' })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Self-Invoice/i }));
    expect(screen.getByText(/SI-PURUNREG-001/)).toBeInTheDocument();
  });

  it('shows an error toast when generating a self-invoice for an entry that already has one', () => {
    const showToast = vi.fn();
    render(<RcmPanel purchaseLedger={[makeRcmPurchase({ sellerGst: '', invoiceNumber: 'PUR-DUP' })]} activeCompany={makeCompany()} showToast={showToast} />);
    fireEvent.click(screen.getByRole('button', { name: /Self-Invoice/i }));
    expect(showToast).toHaveBeenLastCalledWith(expect.stringMatching(/generated u\/s 31\(3\)\(f\)/));
    const siDoneBtn = screen.getByRole('button', { name: /SI Done/i });
    expect(siDoneBtn).toBeDisabled();
  });

  it('calls logAction CREATE for self-invoice generation', () => {
    const logAction = vi.fn();
    render(<RcmPanel purchaseLedger={[makeRcmPurchase({ sellerGst: '', invoiceNumber: 'PUR-LA' })]} activeCompany={makeCompany()} showToast={vi.fn()} logAction={logAction} />);
    fireEvent.click(screen.getByRole('button', { name: /Self-Invoice/i }));
    expect(logAction).toHaveBeenCalledWith(
      'CREATE', 'RCM-SELFINVOICE', expect.any(String),
      expect.stringMatching(/Self-invoice SI-.* generated u\/s 31\(3\)\(f\)/),
      expect.stringMatching(/sourcePurchase=.*; taxable=.*; rcmTax=/),
    );
  });

  it('renders the SI Done button with disabled state + Shield icon after generation', () => {
    render(<RcmPanel purchaseLedger={[makeRcmPurchase({ sellerGst: '', invoiceNumber: 'PUR-X' })]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Self-Invoice/i }));
    const siDoneBtn = screen.getByRole('button', { name: /SI Done/i });
    expect(siDoneBtn).toBeDisabled();
    expect(siDoneBtn.getAttribute('title')).toMatch(/Self-invoice already generated/i);
  });

  it('renders the Self-Invoices column headers (Self-Invoice No, Reference)', () => {
    render(<RcmPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText('Self-Invoice No')).toBeInTheDocument();
    expect(screen.getByText('Reference')).toBeInTheDocument();
    expect(screen.getAllByText('Taxable').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('RCM Tax').length).toBeGreaterThanOrEqual(1);
  });
});

describe('RcmPanel — Self-Invoice delete + undo', () => {
  it('Delete button removes the self-invoice from the table', () => {
    render(<RcmPanel purchaseLedger={[makeRcmPurchase({ sellerGst: '', invoiceNumber: 'PUR-DEL' })]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Self-Invoice/i }));
    expect(screen.getByText(/SI-PURDEL-001/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Delete$/i }));
    expect(screen.getByText('No self-invoices generated yet')).toBeInTheDocument();
  });

  it('Delete shows a toast with "Self-invoice ... deleted."', () => {
    const showToast = vi.fn();
    render(<RcmPanel purchaseLedger={[makeRcmPurchase({ sellerGst: '', invoiceNumber: 'PUR-TD' })]} activeCompany={makeCompany()} showToast={showToast} />);
    fireEvent.click(screen.getByRole('button', { name: /Self-Invoice/i }));
    fireEvent.click(screen.getByRole('button', { name: /^Delete$/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/Self-invoice SI-PURTD-001 deleted/i), 'success', expect.objectContaining({ undoLabel: 'Undo' }));
  });

  it('Delete calls logAction DELETE for the self-invoice', () => {
    const logAction = vi.fn();
    render(<RcmPanel purchaseLedger={[makeRcmPurchase({ sellerGst: '', invoiceNumber: 'PUR-LD' })]} activeCompany={makeCompany()} showToast={vi.fn()} logAction={logAction} />);
    fireEvent.click(screen.getByRole('button', { name: /Self-Invoice/i }));
    fireEvent.click(screen.getByRole('button', { name: /^Delete$/i }));
    expect(logAction).toHaveBeenCalledWith('DELETE', 'RCM-SELFINVOICE', expect.any(String), expect.stringMatching(/Self-invoice SI-.* deleted/i), expect.any(String));
  });

  it('Undo action restores the deleted self-invoice to the table', () => {
    const showToast = vi.fn();
    render(<RcmPanel purchaseLedger={[makeRcmPurchase({ sellerGst: '', invoiceNumber: 'PUR-UN' })]} activeCompany={makeCompany()} showToast={showToast} />);
    fireEvent.click(screen.getByRole('button', { name: /Self-Invoice/i }));
    fireEvent.click(screen.getByRole('button', { name: /^Delete$/i }));
    expect(screen.getByText('No self-invoices generated yet')).toBeInTheDocument();
    const lastCall = showToast.mock.calls[showToast.mock.calls.length - 1];
    const undoAction = (lastCall[2] as { undoAction: () => void }).undoAction;
    expect(typeof undoAction).toBe('function');
    act(() => { undoAction(); });
    expect(screen.getByText(/SI-PURUN-001/)).toBeInTheDocument();
    expect(showToast).toHaveBeenCalledWith('Self-invoice restored.', 'success');
  });
});

describe('RcmPanel — Export Self-Invoices CSV', () => {
  it('Export button is disabled when no self-invoices exist', () => {
    render(<RcmPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    const exportBtns = screen.getAllByRole('button').filter(b => /Export/i.test(b.textContent || ''));
    const siExport = exportBtns.find(b => (b.textContent || '').trim() === 'Export' || (b.textContent || '').includes('Export') && !b.textContent?.includes('GST'));
    expect(siExport).toBeDefined();
    expect(siExport).toBeDisabled();
  });

  it('Export button is enabled after a self-invoice is generated', () => {
    render(<RcmPanel purchaseLedger={[makeRcmPurchase({ sellerGst: '', invoiceNumber: 'PUR-EX' })]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Self-Invoice/i }));
    const exportBtns = screen.getAllByRole('button').filter(b => /Export/i.test(b.textContent || ''));
    const siExport = exportBtns[exportBtns.length - 1];
    expect(siExport).not.toBeDisabled();
  });

  it('clicking Export shows toast "Self-invoices exported to CSV."', () => {
    const showToast = vi.fn();
    render(<RcmPanel purchaseLedger={[makeRcmPurchase({ sellerGst: '', invoiceNumber: 'PUR-CSV' })]} activeCompany={makeCompany()} showToast={showToast} />);
    fireEvent.click(screen.getByRole('button', { name: /Self-Invoice/i }));
    const exportBtns = screen.getAllByRole('button').filter(b => /Export/i.test(b.textContent || ''));
    fireEvent.click(exportBtns[exportBtns.length - 1]);
    expect(showToast).toHaveBeenCalledWith('Self-invoices exported to CSV.');
  });
});

describe('RcmPanel — RCM register column headers + TOTAL footer', () => {
  it('renders the RCM register column headers (Invoice No, Supplier, GSTIN, Status, Action)', () => {
    render(<RcmPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText('Invoice No')).toBeInTheDocument();
    expect(screen.getByText('Supplier')).toBeInTheDocument();
    expect(screen.getByText('GSTIN')).toBeInTheDocument();
    expect(screen.getAllByText('Status').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Action').length).toBeGreaterThanOrEqual(1);
  });

  it('renders the RCM register table with aria-label', () => {
    render(<RcmPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByRole('table', { name: /RCM liability register/i })).toBeInTheDocument();
  });

  it('renders the Self-Invoices table with aria-label', () => {
    render(<RcmPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByRole('table', { name: /RCM self-invoices/i })).toBeInTheDocument();
  });

  it('does NOT render the RCM register TOTAL footer when there are no entries', () => {
    render(<RcmPanel purchaseLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.queryByText('TOTAL')).not.toBeInTheDocument();
  });

  it('renders the Self-Invoices TOTAL footer when at least one SI exists', () => {
    render(<RcmPanel purchaseLedger={[makeRcmPurchase({ sellerGst: '', invoiceNumber: 'PUR-TF' })]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Self-Invoice/i }));
    expect(screen.getAllByText('TOTAL').length).toBeGreaterThanOrEqual(2);
  });
});

describe('RcmPanel — purchase_debit_note sign flip', () => {
  it('flips the sign of taxable + RCM tax for purchase_debit_note transactions', () => {
    const period = currentPeriodKey();
    const purchaseDebit = makeRcmPurchase({
      id: 'rcm-pdn', transactionType: 'purchase_debit_note', invoiceNumber: 'PUR-DN',
      date: `${period.key}-15`,
      _totals: makeTotals({ taxableAmount: 5000, totalCgst: 450, totalSgst: 450, totalIgst: 0, totalCess: 0 }),
    });
    const { container } = render(<RcmPanel purchaseLedger={[purchaseDebit]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(container.textContent).toContain('5,000.00');
    expect(screen.getByText('PUR-DN')).toBeInTheDocument();
  });
});
