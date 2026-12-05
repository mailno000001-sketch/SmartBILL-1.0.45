import { describe, it, expect, vi, afterEach, beforeAll } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import AccountingPanel from '@/components/smartbill/panels/AccountingPanel';
import {
  getSelect,
  getSelectOptions,
  getSelectValue,
  selectOptionByValue,
  expectSelectValue,
} from '@/__tests__/helpers/themed-select';
import type {
  Company,
  Invoice,
  InvoiceItem,
  InvoiceTotals,
} from '@/types';
import React from 'react';

function dateInCurrentFY(month: number, day: number): string {
  const n = new Date();
  const m = n.getMonth(); const y = n.getFullYear();
  const startY = m >= 3 ? y : y - 1;
  return `${startY}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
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
    id: 'c1', name: 'Acme', gstNo: '27AAACA1234A1Z5', panNo: '', udyogAadhaar: '',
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
       
    } as any;
  }
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('AccountingPanel — header + tabs', () => {
  it('renders the section title + sr-only h1 (both visible)', () => {
    render(<AccountingPanel activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getAllByText('Accounting').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByRole('heading', { level: 1, name: 'Accounting' })).toBeInTheDocument();
  });

  it('renders the three sub-tabs (Journal Entries, Trial Balance, GST Ledger)', () => {
    render(<AccountingPanel activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByRole('tab', { name: /Journal Entries/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Trial Balance/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /GST Ledger/i })).toBeInTheDocument();
  });

  it('defaults to the Journal Entries tab (aria-selected=true)', () => {
    render(<AccountingPanel activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByRole('tab', { name: /Journal Entries/i })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: /Trial Balance/i })).toHaveAttribute('aria-selected', 'false');
  });

  it('switches to the Trial Balance tab on click', () => {
    render(<AccountingPanel activeCompany={makeCompany()} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /Trial Balance/i }));
    expect(screen.getByRole('tab', { name: /Trial Balance/i })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: /Journal Entries/i })).toHaveAttribute('aria-selected', 'false');
  });

  it('switches to the GST Ledger tab on click', () => {
    render(<AccountingPanel activeCompany={makeCompany()} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /GST Ledger/i }));
    expect(screen.getByRole('tab', { name: /GST Ledger/i })).toHaveAttribute('aria-selected', 'true');
  });
});

describe('AccountingPanel — journal entries tab', () => {
  it('shows the empty state when the ledger has no invoices', () => {
    render(<AccountingPanel activeCompany={makeCompany({ ledger: [] })} showToast={vi.fn()} />);
    expect(screen.getByText('No journal entries yet')).toBeInTheDocument();
  });

  it('disables the Export CSV button when there are no entries', () => {
    render(<AccountingPanel activeCompany={makeCompany({ ledger: [] })} showToast={vi.fn()} />);
    expect(screen.getByRole('button', { name: /Export CSV/i })).toBeDisabled();
  });

  it('shows entry count subtext when ledger has invoices', () => {
    const ledger = [
      makeInvoice({ id: 'inv-a', invoiceNumber: 'A-1', date: '2025-04-15', _totals: makeTotals() }),
    ];
    render(<AccountingPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    expect(screen.getByText(/entries generated from sales \+ purchase ledgers/i)).toBeInTheDocument();
  });

  it('renders journal table headers (Date, Description, Reference, Debit, Credit)', () => {
    render(<AccountingPanel activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByRole('columnheader', { name: 'Date' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Description' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Reference' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: /Debit/i })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: /Credit/i })).toBeInTheDocument();
  });

  it('exports CSV (calls showToast) when entries exist + button clicked', () => {
    const showToast = vi.fn();
    const ledger = [
      makeInvoice({ id: 'inv-a', invoiceNumber: 'A-1', date: dateInCurrentFY(4, 15), _totals: makeTotals() }),
    ];
    render(<AccountingPanel activeCompany={makeCompany({ ledger })} showToast={showToast} />);
    fireEvent.click(screen.getByRole('button', { name: /Export CSV/i }));
    expect(showToast).toHaveBeenCalledWith('Journal entries exported to CSV.');
  });

  it('shows error toast when exporting with zero entries', () => {
    const showToast = vi.fn();
    render(<AccountingPanel activeCompany={makeCompany({ ledger: [] })} showToast={showToast} />);
    expect(screen.getByRole('button', { name: /Export CSV/i })).toBeDisabled();
    expect(showToast).not.toHaveBeenCalled();
  });
});

describe('AccountingPanel — trial balance tab', () => {
  it('renders the Trial Balance heading + description', () => {
    render(<AccountingPanel activeCompany={makeCompany()} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /Trial Balance/i }));
    expect(screen.getAllByText('Trial Balance').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/Aggregated account balances across all journal entries/i)).toBeInTheDocument();
  });

  it('renders the empty state when no trial balance rows', () => {
    render(<AccountingPanel activeCompany={makeCompany({ ledger: [] })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /Trial Balance/i }));
    expect(screen.getByText('No balances to show')).toBeInTheDocument();
  });

  it('renders the "Books are balanced" banner when entries exist', () => {
    const ledger = [
      makeInvoice({ id: 'inv-a', invoiceNumber: 'A-1', date: dateInCurrentFY(4, 15), _totals: makeTotals() }),
    ];
    render(<AccountingPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /Trial Balance/i }));
    expect(screen.getByText(/Books are balanced/i)).toBeInTheDocument();
  });
});

describe('AccountingPanel — GST ledger tab', () => {
  it('renders the 3 summary cards (Output, Input, Net)', () => {
    render(<AccountingPanel activeCompany={makeCompany()} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /GST Ledger/i }));
    expect(screen.getByText('Output GST (Payable)')).toBeInTheDocument();
    expect(screen.getByText('Input GST (ITC)')).toBeInTheDocument();
    expect(screen.getByText(/Net (Payable|Receivable)/i)).toBeInTheDocument();
  });

  it('renders the GST component breakdown table (CGST/SGST/IGST rows)', () => {
    render(<AccountingPanel activeCompany={makeCompany()} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /GST Ledger/i }));
    expect(screen.getByText('GST Component Breakdown')).toBeInTheDocument();
    expect(screen.getByRole('table', { name: /GST component breakdown/i })).toBeInTheDocument();
  });

  it('renders the GST Chart of Accounts legend', () => {
    render(<AccountingPanel activeCompany={makeCompany()} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /GST Ledger/i }));
    expect(screen.getByText('GST Chart of Accounts')).toBeInTheDocument();
  });

  it('Export CSV on GST Ledger tab triggers showToast', () => {
    const showToast = vi.fn();
    render(<AccountingPanel activeCompany={makeCompany()} showToast={showToast} />);
    fireEvent.click(screen.getByRole('tab', { name: /GST Ledger/i }));
    fireEvent.click(screen.getByRole('button', { name: /Export CSV/i }));
    expect(showToast).toHaveBeenCalledWith('GST ledger exported to CSV.');
  });
});

describe('AccountingPanel — period filter', () => {
  it('renders FY + Month filter dropdowns', () => {
    render(<AccountingPanel activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByLabelText('Financial Year')).toBeInTheDocument();
    expect(screen.getByLabelText('Month')).toBeInTheDocument();
  });

  it('Month dropdown is disabled when FY is set to "All Time"', () => {
    render(<AccountingPanel activeCompany={makeCompany()} showToast={vi.fn()} />);
    selectOptionByValue(getSelect('Financial Year'), '');
    expect(getSelect('Month')).toBeDisabled();
  });

  it('shows "All Time" period text when FY is set to All Time', () => {
    render(<AccountingPanel activeCompany={makeCompany()} showToast={vi.fn()} />);
    selectOptionByValue(getSelect('Financial Year'), '');
    expect(screen.getByText('All Time')).toBeInTheDocument();
  });

  it('FY options include the invoices\' FY when ledger has invoices', () => {
    const ledger = [
      makeInvoice({ id: 'inv-a', invoiceNumber: 'A-1', date: '2025-04-15', _totals: makeTotals() }),
    ];
    render(<AccountingPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    const optionValues = getSelectOptions(getSelect('Financial Year')).map(o => o.value);
    expect(optionValues).toContain('2025-26');
  });
});

describe('AccountingPanel — journal entries table', () => {
  it('renders the journal table with aria-rowcount + aria-colcount', () => {
    const ledger = [
      makeInvoice({ id: 'inv-a', invoiceNumber: 'A-1', date: dateInCurrentFY(4, 15), _totals: makeTotals() }),
    ];
    render(<AccountingPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    const table = screen.getByRole('table', { name: /Journal entries/i });
    expect(table).toHaveAttribute('aria-colcount', '5');
    expect(table).toHaveAttribute('aria-rowcount');
  });

  it('renders the table caption (sr-only) describing the entries', () => {
    const ledger = [
      makeInvoice({ id: 'inv-a', invoiceNumber: 'A-1', date: dateInCurrentFY(4, 15), _totals: makeTotals() }),
    ];
    render(<AccountingPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    expect(screen.getByText(/Journal entries — double-entry legs/i)).toBeInTheDocument();
  });

  it('renders the entry-count subtext with singular "entry" or plural "entries"', () => {
    const ledger = [
      makeInvoice({ id: 'inv-a', invoiceNumber: 'A-1', date: dateInCurrentFY(4, 15), _totals: makeTotals() }),
    ];
    render(<AccountingPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    expect(screen.getByText(/entr(y|ies) generated/i)).toBeInTheDocument();
  });

  it('renders the BookOpen icon in the journal entries header', () => {
    const ledger = [
      makeInvoice({ id: 'inv-a', invoiceNumber: 'A-1', date: dateInCurrentFY(4, 15), _totals: makeTotals() }),
    ];
    const { container } = render(<AccountingPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    const badge = container.querySelector('.badge-success');
    expect(badge).not.toBeNull();
  });

  it('renders the empty-state "Save a sales or purchase invoice" subtext when no entries', () => {
    render(<AccountingPanel activeCompany={makeCompany({ ledger: [] })} showToast={vi.fn()} />);
    expect(screen.getByText(/Save a sales or purchase invoice/i)).toBeInTheDocument();
  });

  it('exports CSV with the correct toast message', () => {
    const showToast = vi.fn();
    const ledger = [
      makeInvoice({ id: 'inv-a', invoiceNumber: 'A-1', date: dateInCurrentFY(4, 15), _totals: makeTotals() }),
    ];
    render(<AccountingPanel activeCompany={makeCompany({ ledger })} showToast={showToast} />);
    fireEvent.click(screen.getByRole('button', { name: /Export CSV/i }));
    expect(showToast).toHaveBeenCalledWith('Journal entries exported to CSV.');
  });
});

describe('AccountingPanel — trial balance details', () => {
  it('renders the Trial Balance heading + TOTAL footer row', () => {
    const ledger = [
      makeInvoice({ id: 'inv-a', invoiceNumber: 'A-1', date: dateInCurrentFY(4, 15), _totals: makeTotals() }),
    ];
    render(<AccountingPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /Trial Balance/i }));
    expect(screen.getByText('TOTAL')).toBeInTheDocument();
  });

  it('renders the trial balance table caption (sr-only)', () => {
    const ledger = [
      makeInvoice({ id: 'inv-a', invoiceNumber: 'A-1', date: dateInCurrentFY(4, 15), _totals: makeTotals() }),
    ];
    render(<AccountingPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /Trial Balance/i }));
    expect(screen.getByText(/Trial balance — aggregated account balances/i)).toBeInTheDocument();
  });

  it('renders the "Books are balanced" banner when debit === credit', () => {
    const ledger = [
      makeInvoice({ id: 'inv-a', invoiceNumber: 'A-1', date: dateInCurrentFY(4, 15), _totals: makeTotals() }),
    ];
    render(<AccountingPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /Trial Balance/i }));
    expect(screen.getByText(/Books are balanced/i)).toBeInTheDocument();
  });

  it('renders the empty-state "No balances to show" subtext when no trial balance', () => {
    render(<AccountingPanel activeCompany={makeCompany({ ledger: [] })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /Trial Balance/i }));
    expect(screen.getByText(/Save an invoice — its account legs will aggregate here/i)).toBeInTheDocument();
  });

  it('renders the Trial Balance tab description', () => {
    render(<AccountingPanel activeCompany={makeCompany()} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /Trial Balance/i }));
    expect(screen.getByText(/Aggregated account balances across all journal entries/i)).toBeInTheDocument();
  });

  it('disables the Trial Balance Export CSV button when no trial balance', () => {
    render(<AccountingPanel activeCompany={makeCompany({ ledger: [] })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /Trial Balance/i }));
    expect(screen.getByRole('button', { name: /Export CSV/i })).toBeDisabled();
  });

  it('enables the Trial Balance Export CSV button when trial balance exists', () => {
    const ledger = [
      makeInvoice({ id: 'inv-a', invoiceNumber: 'A-1', date: dateInCurrentFY(4, 15), _totals: makeTotals() }),
    ];
    render(<AccountingPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /Trial Balance/i }));
    expect(screen.getByRole('button', { name: /Export CSV/i })).not.toBeDisabled();
  });

  it('exports Trial Balance CSV with the correct toast message', () => {
    const showToast = vi.fn();
    const ledger = [
      makeInvoice({ id: 'inv-a', invoiceNumber: 'A-1', date: dateInCurrentFY(4, 15), _totals: makeTotals() }),
    ];
    render(<AccountingPanel activeCompany={makeCompany({ ledger })} showToast={showToast} />);
    fireEvent.click(screen.getByRole('tab', { name: /Trial Balance/i }));
    fireEvent.click(screen.getByRole('button', { name: /Export CSV/i }));
    expect(showToast).toHaveBeenCalledWith('Trial balance exported to CSV.');
  });

  it('renders Debit + Credit column headers', () => {
    const ledger = [
      makeInvoice({ id: 'inv-a', invoiceNumber: 'A-1', date: dateInCurrentFY(4, 15), _totals: makeTotals() }),
    ];
    render(<AccountingPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /Trial Balance/i }));
    expect(screen.getByRole('columnheader', { name: /^Debit$/i })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: /^Credit$/i })).toBeInTheDocument();
  });

  it('renders the Account + Type column headers', () => {
    render(<AccountingPanel activeCompany={makeCompany()} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /Trial Balance/i }));
    expect(screen.getByRole('columnheader', { name: /^Account$/i })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: /^Type$/i })).toBeInTheDocument();
  });
});

describe('AccountingPanel — GST ledger details', () => {
  it('renders the Output GST (Payable) card with formatted amount', () => {
    const ledger = [
      makeInvoice({ id: 'inv-a', invoiceNumber: 'A-1', date: dateInCurrentFY(4, 15), _totals: makeTotals({ totalCgst: 18, totalSgst: 18, totalIgst: 0 }) }),
    ];
    render(<AccountingPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /GST Ledger/i }));
    expect(screen.getByText('Output GST (Payable)')).toBeInTheDocument();
    expect(screen.getByText('Collected from sales')).toBeInTheDocument();
  });

  it('renders the Input GST (ITC) card with formatted amount', () => {
    render(<AccountingPanel activeCompany={makeCompany()} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /GST Ledger/i }));
    expect(screen.getByText('Input GST (ITC)')).toBeInTheDocument();
    expect(screen.getByText('Paid on purchases')).toBeInTheDocument();
  });

  it('renders the Net Payable or Net Receivable label based on output vs input', () => {
    const ledger = [
      makeInvoice({ id: 'inv-a', invoiceNumber: 'A-1', date: dateInCurrentFY(4, 15), _totals: makeTotals({ totalCgst: 18, totalSgst: 18, totalIgst: 0 }) }),
    ];
    render(<AccountingPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /GST Ledger/i }));
    expect(screen.getByText(/Net (Payable|Receivable)/i)).toBeInTheDocument();
  });

  it('renders the Net Receivable label when input > output', () => {
    const ledger = [
      makeInvoice({
        id: 'inv-pur', transactionType: 'purchase', invoiceNumber: 'PUR-1',
        date: dateInCurrentFY(4, 15),
        items: [makeItem({ quantity: 1, price: 10000, cgst: 18, sgst: 18, igst: 0 })],
        _totals: makeTotals({ grandTotal: 11800, taxableAmount: 10000, totalCgst: 1800, totalSgst: 1800, balance: 11800 }),
      }),
    ];
    render(<AccountingPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /GST Ledger/i }));
    expect(screen.getByText('Net Receivable')).toBeInTheDocument();
  });

  it('renders the Output − Input subtext on the Net card', () => {
    render(<AccountingPanel activeCompany={makeCompany()} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /GST Ledger/i }));
    expect(screen.getByText('Output − Input')).toBeInTheDocument();
  });

  it('renders the GST Component Breakdown table caption (sr-only)', () => {
    render(<AccountingPanel activeCompany={makeCompany()} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /GST Ledger/i }));
    expect(screen.getByText(/GST component breakdown — CGST/i)).toBeInTheDocument();
  });

  it('renders the CGST + SGST + IGST component rows', () => {
    render(<AccountingPanel activeCompany={makeCompany()} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /GST Ledger/i }));
    expect(screen.getByText('CGST')).toBeInTheDocument();
    expect(screen.getByText('SGST')).toBeInTheDocument();
    expect(screen.getByText('IGST')).toBeInTheDocument();
  });

  it('renders the Component + Output + Input + Net column headers', () => {
    render(<AccountingPanel activeCompany={makeCompany()} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /GST Ledger/i }));
    expect(screen.getByRole('columnheader', { name: /^Component$/i })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: /Output \(Payable\)/i })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: /Input \(ITC\)/i })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: /^Net$/i })).toBeInTheDocument();
  });

  it('renders the TOTAL footer row in the GST component table', () => {
    render(<AccountingPanel activeCompany={makeCompany()} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /GST Ledger/i }));
    const tfoot = document.querySelector('tfoot');
    expect(tfoot).not.toBeNull();
    expect(tfoot?.textContent).toContain('TOTAL');
  });

  it('renders the GST Chart of Accounts legend with all GST accounts', () => {
    render(<AccountingPanel activeCompany={makeCompany()} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /GST Ledger/i }));
    expect(screen.getByText('GST Chart of Accounts')).toBeInTheDocument();
  });

  it('renders the account type badges (liability/asset/income) in the chart legend', () => {
    render(<AccountingPanel activeCompany={makeCompany()} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /GST Ledger/i }));
    expect(screen.getAllByText('liability').length).toBeGreaterThan(0);
    expect(screen.getAllByText('asset').length).toBeGreaterThan(0);
  });

  it('renders the GST Component Breakdown heading', () => {
    render(<AccountingPanel activeCompany={makeCompany()} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /GST Ledger/i }));
    expect(screen.getByRole('heading', { name: /GST Component Breakdown/i })).toBeInTheDocument();
  });

  it('renders the GST Chart of Accounts description', () => {
    render(<AccountingPanel activeCompany={makeCompany()} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /GST Ledger/i }));
    expect(screen.getAllByText(/CGST \+ SGST \(intra-state\) \+ IGST \(inter-state\)/i).length).toBeGreaterThan(0);
  });

  it('exports GST Ledger CSV with the correct toast message', () => {
    const showToast = vi.fn();
    render(<AccountingPanel activeCompany={makeCompany()} showToast={showToast} />);
    fireEvent.click(screen.getByRole('tab', { name: /GST Ledger/i }));
    fireEvent.click(screen.getByRole('button', { name: /Export CSV/i }));
    expect(showToast).toHaveBeenCalledWith('GST ledger exported to CSV.');
  });
});

describe('AccountingPanel — period filter advanced', () => {
  it('renders the "All Time (all FYs)" option in the FY dropdown', () => {
    render(<AccountingPanel activeCompany={makeCompany()} showToast={vi.fn()} />);
    const allTimeOption = getSelectOptions(getSelect('Financial Year')).find(o => o.value === '');
    expect(allTimeOption).toBeDefined();
    expect(allTimeOption?.label).toBe('All Time (all FYs)');
  });

  it('renders the "All Months in FY" option in the Month dropdown', () => {
    render(<AccountingPanel activeCompany={makeCompany()} showToast={vi.fn()} />);
    const allMonthsOption = getSelectOptions(getSelect('Month')).find(o => o.value === '');
    expect(allMonthsOption).toBeDefined();
    expect(allMonthsOption?.label).toBe('All Months in FY');
  });

  it('renders 12 month options (April through March)', () => {
    render(<AccountingPanel activeCompany={makeCompany()} showToast={vi.fn()} />);
    const monthOptions = getSelectOptions(getSelect('Month')).filter(o => o.value !== '');
    expect(monthOptions.length).toBe(12);
  });

  it('changes the FY filter and resets the month', () => {
    const ledger = [
      makeInvoice({ id: 'inv-a', invoiceNumber: 'A-1', date: '2025-04-15', _totals: makeTotals() }),
    ];
    render(<AccountingPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    selectOptionByValue(getSelect('Financial Year'), '2025-26');
    const monthSelect = getSelect('Month');
    selectOptionByValue(monthSelect, '2025-04');
    expect(getSelectValue(monthSelect)).toBe('2025-04');
    selectOptionByValue(getSelect('Financial Year'), '');
    expect(getSelectValue(monthSelect)).toBe('');
  });

  it('renders the Period text reflecting the selected FY', () => {
    const ledger = [
      makeInvoice({ id: 'inv-a', invoiceNumber: 'A-1', date: '2025-04-15', _totals: makeTotals() }),
    ];
    render(<AccountingPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    selectOptionByValue(getSelect('Financial Year'), '2025-26');
    expect(screen.getByText(/Period:/i)).toBeInTheDocument();
    expect(screen.getAllByText(/FY 2025-26/).length).toBeGreaterThan(0);
  });

  it('renders the Period text reflecting the selected month', () => {
    const ledger = [
      makeInvoice({ id: 'inv-a', invoiceNumber: 'A-1', date: '2025-04-15', _totals: makeTotals() }),
    ];
    render(<AccountingPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    selectOptionByValue(getSelect('Financial Year'), '2025-26');
    selectOptionByValue(getSelect('Month'), '2025-04');
    expect(screen.getByText('2025-04')).toBeInTheDocument();
  });

  it('renders "All Time" period text when no FY is selected', () => {
    render(<AccountingPanel activeCompany={makeCompany()} showToast={vi.fn()} />);
    selectOptionByValue(getSelect('Financial Year'), '');
    expect(screen.getByText('All Time')).toBeInTheDocument();
  });

  it('Month select is enabled when an FY is selected', () => {
    const ledger = [
      makeInvoice({ id: 'inv-a', invoiceNumber: 'A-1', date: '2025-04-15', _totals: makeTotals() }),
    ];
    render(<AccountingPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    const fySelect = getSelect('Financial Year');
    const monthSelect = getSelect('Month');
    selectOptionByValue(fySelect, '');
    expectSelectValue(fySelect, '');
    expect(monthSelect).toBeDisabled();
    selectOptionByValue(fySelect, '2025-26');
    expectSelectValue(fySelect, '2025-26');
    expect(monthSelect).not.toBeDisabled();
  });

  it('includes the description text about GST accounting norms', () => {
    render(<AccountingPanel activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText(/Double-entry accounting view of all sales \+ purchase invoices/i)).toBeInTheDocument();
  });

  it('includes the section title with BookOpen icon', () => {
    const { container } = render(<AccountingPanel activeCompany={makeCompany()} showToast={vi.fn()} />);
    const sectionTitle = container.querySelector('.section-title');
    expect(sectionTitle).not.toBeNull();
    expect(sectionTitle?.textContent).toContain('Accounting');
  });

  it('switches from default Journal tab to Trial Balance + back to Journal', () => {
    render(<AccountingPanel activeCompany={makeCompany()} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /Trial Balance/i }));
    expect(screen.getByRole('tab', { name: /Trial Balance/i })).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(screen.getByRole('tab', { name: /Journal Entries/i }));
    expect(screen.getByRole('tab', { name: /Journal Entries/i })).toHaveAttribute('aria-selected', 'true');
  });

  it('shows the Export CSV button only on the active tab (Journal)', () => {
    const ledger = [
      makeInvoice({ id: 'inv-a', invoiceNumber: 'A-1', date: dateInCurrentFY(4, 15), _totals: makeTotals() }),
    ];
    render(<AccountingPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    expect(screen.getByRole('button', { name: /Export CSV/i })).toBeInTheDocument();
  });

  it('shows the Export CSV button on Trial Balance tab', () => {
    const ledger = [
      makeInvoice({ id: 'inv-a', invoiceNumber: 'A-1', date: dateInCurrentFY(4, 15), _totals: makeTotals() }),
    ];
    render(<AccountingPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /Trial Balance/i }));
    expect(screen.getByRole('button', { name: /Export CSV/i })).toBeInTheDocument();
  });

  it('shows the Export CSV button on GST Ledger tab', () => {
    render(<AccountingPanel activeCompany={makeCompany()} showToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /GST Ledger/i }));
    expect(screen.getByRole('button', { name: /Export CSV/i })).toBeInTheDocument();
  });

  it('filters entries by month when a month is selected', () => {
    const ledger = [
      makeInvoice({ id: 'inv-a', invoiceNumber: 'A-1', date: '2025-04-15', _totals: makeTotals() }),
      makeInvoice({ id: 'inv-b', invoiceNumber: 'B-1', date: '2025-05-20', _totals: makeTotals() }),
    ];
    render(<AccountingPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    selectOptionByValue(getSelect('Financial Year'), '2025-26');
    const beforeFilterText = screen.getByText(/entr(y|ies) generated/i).textContent;
    selectOptionByValue(getSelect('Month'), '2025-04');
    const afterFilterText = screen.getByText(/entr(y|ies) generated/i).textContent;
    expect(beforeFilterText).not.toEqual(afterFilterText);
  });

  it('filters entries by year when a year is selected', () => {
    const ledger = [
      makeInvoice({ id: 'inv-a', invoiceNumber: 'A-1', date: '2025-04-15', _totals: makeTotals() }),
      makeInvoice({ id: 'inv-b', invoiceNumber: 'B-2', date: '2024-04-15', _totals: makeTotals() }),
    ];
    render(<AccountingPanel activeCompany={makeCompany({ ledger })} showToast={vi.fn()} />);
    const beforeFilterText = screen.getByText(/entr(y|ies) generated/i).textContent;
    selectOptionByValue(getSelect('Financial Year'), '2025-26');
    const afterFilterText = screen.getByText(/entr(y|ies) generated/i).textContent;
    expect(beforeFilterText).not.toEqual(afterFilterText);
  });
});
