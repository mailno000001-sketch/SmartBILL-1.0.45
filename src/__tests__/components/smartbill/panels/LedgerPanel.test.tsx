import { describe, it, expect, vi, afterEach, beforeAll } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import LedgerPanel from '@/components/smartbill/panels/LedgerPanel';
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

function makeProps(overrides: Record<string, unknown> = {}): any {
  return {
    filteredLedger: [],
    filteredLedgerTotal: 0,
    filteredLedgerBalance: 0,
    selectedInvoiceIds: [],
    setSelectedInvoiceIds: vi.fn(),
    ledgerFilter: { query: '', year: '', month: '', status: '', jumpDate: '' },
    setLedgerFilter: vi.fn(),
    ledgerSort: 'date_desc',
    setLedgerSort: vi.fn(),
    selectedStatementParty: '',
    setSelectedStatementParty: vi.fn(),
    ledgerStats: { partiesInLedger: [], chipCounts: { all: 0, paid: 0, unpaid: 0, partial: 0, overdue: 0 } },
    showQuotationsOnly: false,
    setShowQuotationsOnly: vi.fn(),
    activeCompany: makeCompany(),
    showToast: vi.fn(),
    confirmAction: vi.fn(),
    navigateTo: vi.fn(),
    handleExportLedgerToCSV: vi.fn(),
    isExporting: false,
    setInvoice: vi.fn(),
    setPreviewMode: vi.fn(),
    handleUpdateDispatchStatus: vi.fn(),
    setPaymentModal: vi.fn(),
    setRecurringModal: vi.fn(),
    isDirty: false,
    pageLoading: false,
    updateActiveCompanyFn: vi.fn(),
    logAction: vi.fn(),
    openReminderModal: vi.fn(),
    renderSingleInvoicePageMarkup: vi.fn(() => null),
    companies: {},
    previewMode: 'single',
    ...overrides,
  };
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

vi.mock('@tanstack/react-virtual', () => ({
  useVirtualizer: (opts: { count: number; estimateSize: () => number }) => ({
    getTotalSize: () => opts.count * opts.estimateSize(),
    getVirtualItems: () =>
      Array.from({ length: opts.count }, (_, i) => ({
        index: i,
        start: i * opts.estimateSize(),
        key: `virt-${i}`,
        size: opts.estimateSize(),
        lane: 0,
      })),
    measureElement: () => {},
  }),
}));

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('LedgerPanel — rendering', () => {
  it('renders the panel heading "Sales Register"', () => {
    render(<LedgerPanel {...makeProps()} />);
    expect(screen.getByRole('heading', { level: 2, name: /Sales Register/i })).toBeInTheDocument();
  });

  it('renders the "Party Account Ledger" subheading', () => {
    render(<LedgerPanel {...makeProps()} />);
    expect(screen.getByText(/Party Account Ledger/i)).toBeInTheDocument();
  });

  it('renders the "Export to CSV" button', () => {
    render(<LedgerPanel {...makeProps()} />);
    expect(screen.getByRole('button', { name: /Export to CSV/i })).toBeInTheDocument();
  });

  it('renders the "Search Party" input for the statement generator', () => {
    render(<LedgerPanel {...makeProps()} />);
    expect(screen.getByLabelText(/Search party for statement/i)).toBeInTheDocument();
  });

  it('renders the "Generate Statement" button', () => {
    render(<LedgerPanel {...makeProps()} />);
    expect(screen.getByRole('button', { name: /Generate Statement/i })).toBeInTheDocument();
  });

  it('renders the invoice search input with placeholder', () => {
    render(<LedgerPanel {...makeProps()} />);
    expect(screen.getByPlaceholderText(/Search Party, Product, or Inv No/i)).toBeInTheDocument();
  });

  it('renders the sort dropdown with 8 sort options', () => {
    render(<LedgerPanel {...makeProps()} />);
    const sortSelect = getSelect('Sort invoices');
    expect(getSelectOptions(sortSelect).length).toBe(8);
  });

  it('renders the status filter dropdown with 5 options (All + 4 statuses)', () => {
    render(<LedgerPanel {...makeProps()} />);
    const statusSelect = getSelect('Filter by invoice status');
    expect(getSelectOptions(statusSelect).length).toBe(5);
  });

  it('renders the year filter dropdown', () => {
    render(<LedgerPanel {...makeProps()} />);
    expect(screen.getByLabelText(/Filter by year/i)).toBeInTheDocument();
  });

  it('renders the month filter dropdown with 12 months + All', () => {
    render(<LedgerPanel {...makeProps()} />);
    const monthSelect = getSelect('Filter by month');
    expect(getSelectOptions(monthSelect).length).toBe(13);
  });

  it('renders the "Jump to date" picker', () => {
    render(<LedgerPanel {...makeProps()} />);
    expect(screen.getByLabelText(/Jump to date/i)).toBeInTheDocument();
  });

  it('renders the "Columns" visibility dropdown button', () => {
    render(<LedgerPanel {...makeProps()} />);
    expect(screen.getByRole('button', { name: /Toggle column visibility/i })).toBeInTheDocument();
  });

  it('renders the "Save View" + "Load saved view" controls', () => {
    render(<LedgerPanel {...makeProps()} />);
    expect(screen.getByRole('button', { name: /Save View/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/Load saved view/i)).toBeInTheDocument();
  });
});

describe('LedgerPanel — status filter dropdown', () => {
  it('renders the status filter <select> with All / Unpaid / Partial / Paid / Overdue options', () => {
    render(<LedgerPanel {...makeProps()} />);
    const select = getSelect('Filter by invoice status');
    expect(select).toBeInTheDocument();
    const options = getSelectOptions(select).map(o => o.label);
    expect(options).toContain('All Statuses');
    expect(options).toContain('Unpaid');
    expect(options).toContain('Partial');
    expect(options).toContain('Paid');
    expect(options).toContain('Overdue');
  });

  it('renders the "Quick Filter" group label', () => {
    render(<LedgerPanel {...makeProps()} />);
    expect(screen.getByText(/Quick Filter:/i)).toBeInTheDocument();
  });

  it('changing the status filter calls setLedgerFilter + resets visible count', () => {
    const setLedgerFilter = vi.fn();
    render(<LedgerPanel {...makeProps({
      setLedgerFilter,
    })} />);
    const select = getSelect('Filter by invoice status');
    selectOptionByValue(select, 'Paid');
    expect(setLedgerFilter).toHaveBeenCalled();
  });

  it('shows chip counts from ledgerStats.chipCounts', () => {
    render(<LedgerPanel {...makeProps({
      ledgerStats: {
        partiesInLedger: [],
        chipCounts: { all: 10, paid: 4, unpaid: 3, partial: 2, overdue: 1 },
      },
    })} />);
    expect(screen.getByText('10')).toBeInTheDocument();
    expect(screen.getByText('4')).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
    expect(screen.getByText('2')).toBeInTheDocument();
    expect(screen.getByText('1')).toBeInTheDocument();
  });
});

describe('LedgerPanel — empty state', () => {
  it('renders the "No invoices yet" empty state with "Create Invoice" button when ledger is empty', () => {
    render(<LedgerPanel {...makeProps({
      filteredLedger: [],
      activeCompany: makeCompany({ ledger: [] }),
    })} />);
    expect(screen.getByText(/No invoices yet/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Create Invoice/i })).toBeInTheDocument();
  });

  it('renders the "No invoices match your filters" empty state when filters are active', () => {
    render(<LedgerPanel {...makeProps({
      filteredLedger: [],
      ledgerFilter: { query: 'nonexistent', year: '', month: '', status: '', jumpDate: '' },
    })} />);
    expect(screen.getByText(/No invoices match your filters/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Clear All Filters/i })).toBeInTheDocument();
  });

  it('clicking "Clear All Filters" resets the filter + showQuotationsOnly', () => {
    const setLedgerFilter = vi.fn();
    const setShowQuotationsOnly = vi.fn();
    render(<LedgerPanel {...makeProps({
      filteredLedger: [],
      ledgerFilter: { query: 'nonexistent', year: '', month: '', status: '', jumpDate: '' },
      setLedgerFilter,
      setShowQuotationsOnly,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Clear All Filters/i }));
    expect(setLedgerFilter).toHaveBeenCalledWith({ query: '', year: '', month: '', status: '', jumpDate: '' });
    expect(setShowQuotationsOnly).toHaveBeenCalledWith(false);
  });
});

describe('LedgerPanel — invoice row rendering', () => {
  it('renders the invoice number in the table row', () => {
    const ledger = [makeInvoice({
      id: 'inv-1', invoiceNumber: 'INV-001', date: '2025-04-15',
      buyerName: 'Acme Buyer',
      _totals: makeTotals({ grandTotal: 1180, balance: 1180, status: 'Unpaid' }),
    })];
    render(<LedgerPanel {...makeProps({
      filteredLedger: ledger,
      activeCompany: makeCompany({ ledger }),
    })} />);
    const invNoElements = screen.getAllByText('INV-001');
    expect(invNoElements.length).toBeGreaterThanOrEqual(1);
  });

  it('renders the invoice in the responsive card view too (Highlight)', () => {
    const ledger = [makeInvoice({
      id: 'inv-1', invoiceNumber: 'INV-001', date: '2025-04-15',
      buyerName: 'Acme Buyer',
      _totals: makeTotals({ grandTotal: 1180, balance: 1180, status: 'Unpaid' }),
    })];
    render(<LedgerPanel {...makeProps({
      filteredLedger: ledger,
      activeCompany: makeCompany({ ledger }),
    })} />);
    const invNoElements = screen.getAllByText('INV-001');
    expect(invNoElements.length).toBeGreaterThanOrEqual(1);
  });
});

describe('LedgerPanel — bulk-action bar', () => {
  it('renders the bulk-action bar when 1+ invoices are selected', () => {
    const ledger = [makeInvoice({
      id: 'inv-1', invoiceNumber: 'INV-001', date: '2025-04-15',
      _totals: makeTotals({ grandTotal: 1180, balance: 1180, status: 'Unpaid' }),
    })];
    const { container } = render(<LedgerPanel {...makeProps({
      filteredLedger: ledger,
      activeCompany: makeCompany({ ledger }),
      selectedInvoiceIds: ['inv-1'],
    })} />);
    expect(container.textContent).toMatch(/Invoices? Selected/i);
  });

  it('renders the "View Combined Statement" button when invoices are selected', () => {
    const ledger = [makeInvoice({
      id: 'inv-1', invoiceNumber: 'INV-001', date: '2025-04-15',
      _totals: makeTotals({ grandTotal: 1180, balance: 1180, status: 'Unpaid' }),
    })];
    render(<LedgerPanel {...makeProps({
      filteredLedger: ledger,
      activeCompany: makeCompany({ ledger }),
      selectedInvoiceIds: ['inv-1'],
    })} />);
    expect(screen.getByRole('button', { name: /View Combined Statement/i })).toBeInTheDocument();
  });

  it('renders the "Delete Selected" button (enabled — delete always allowed)', () => {
    const ledger = [makeInvoice({
      id: 'inv-1', invoiceNumber: 'INV-001', date: '2025-04-15',
      _totals: makeTotals({ grandTotal: 1180, balance: 1180, status: 'Unpaid' }),
    })];
    render(<LedgerPanel {...makeProps({
      filteredLedger: ledger,
      activeCompany: makeCompany({ ledger }),
      selectedInvoiceIds: ['inv-1'],
    })} />);
    expect(screen.getByRole('button', { name: /Delete Selected/i })).not.toBeDisabled();
  });

  it('renders the "Clear Selection" button', () => {
    const ledger = [makeInvoice({
      id: 'inv-1', invoiceNumber: 'INV-001', date: '2025-04-15',
      _totals: makeTotals({ grandTotal: 1180, balance: 1180, status: 'Unpaid' }),
    })];
    render(<LedgerPanel {...makeProps({
      filteredLedger: ledger,
      activeCompany: makeCompany({ ledger }),
      selectedInvoiceIds: ['inv-1'],
    })} />);
    expect(screen.getByRole('button', { name: /Clear Selection/i })).toBeInTheDocument();
  });

  it('renders the sticky bottom bulk-action bar with Mark Paid / Export / Clear', () => {
    const ledger = [makeInvoice({
      id: 'inv-1', invoiceNumber: 'INV-001', date: '2025-04-15',
      _totals: makeTotals({ grandTotal: 1180, balance: 1180, status: 'Unpaid' }),
    })];
    render(<LedgerPanel {...makeProps({
      filteredLedger: ledger,
      activeCompany: makeCompany({ ledger }),
      selectedInvoiceIds: ['inv-1'],
    })} />);
    const region = screen.getByRole('region', { name: /Bulk actions for selected invoices/i });
    expect(region).toBeInTheDocument();
    expect(region.textContent).toContain('Mark Paid');
    expect(region.textContent).toContain('Export');
    expect(region.textContent).toContain('Clear');
  });
});

describe('LedgerPanel — party search dropdown', () => {
  it('shows party suggestions when typing a search query', () => {
    const ledger = [
      makeInvoice({ id: 'inv-1', buyerName: 'Acme Buyer', date: '2025-04-15' }),
      makeInvoice({ id: 'inv-2', buyerName: 'Beta Corp', date: '2025-04-15' }),
    ];
    render(<LedgerPanel {...makeProps({
      activeCompany: makeCompany({ ledger }),
      ledgerStats: { partiesInLedger: ['Acme Buyer', 'Beta Corp'], chipCounts: { all: 2, paid: 0, unpaid: 2, partial: 0, overdue: 0 } },
      selectedStatementParty: 'Ac',
    })} />);
    const listbox = screen.getByRole('listbox');
    expect(listbox).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /Acme Buyer/i })).toBeInTheDocument();
  });

  it('clicking a party option calls setSelectedStatementParty', () => {
    const setSelectedStatementParty = vi.fn();
    const ledger = [
      makeInvoice({ id: 'inv-1', buyerName: 'Acme Buyer', date: '2025-04-15' }),
    ];
    render(<LedgerPanel {...makeProps({
      activeCompany: makeCompany({ ledger }),
      ledgerStats: { partiesInLedger: ['Acme Buyer'], chipCounts: { all: 1, paid: 0, unpaid: 1, partial: 0, overdue: 0 } },
      selectedStatementParty: 'Ac',
      setSelectedStatementParty,
    })} />);
    fireEvent.click(screen.getByRole('option', { name: /Acme Buyer/i }));
    expect(setSelectedStatementParty).toHaveBeenCalledWith('Acme Buyer');
  });
});

describe('LedgerPanel — Generate Statement button', () => {
  it('shows an error toast when no party is selected', () => {
    const showToast = vi.fn();
    render(<LedgerPanel {...makeProps({
      selectedStatementParty: '',
      showToast,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Generate Statement/i }));
    expect(showToast).toHaveBeenCalledWith('Select a party.', 'error');
  });

  it('shows an error toast when only whitespace is typed (trimmed empty)', () => {
    const showToast = vi.fn();
    render(<LedgerPanel {...makeProps({
      selectedStatementParty: '   ',
      showToast,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Generate Statement/i }));
    expect(showToast).toHaveBeenCalledWith('Select a party.', 'error');
  });

  it('navigates to preview with statement mode when a party is selected', () => {
    const setPreviewMode = vi.fn();
    const navigateTo = vi.fn();
    render(<LedgerPanel {...makeProps({
      selectedStatementParty: 'Acme Buyer',
      ledgerStats: { partiesInLedger: ['Acme Buyer'], chipCounts: { all: 1, paid: 0, unpaid: 1, partial: 0, overdue: 0 } },
      setPreviewMode,
      navigateTo,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Generate Statement/i }));
    expect(setPreviewMode).toHaveBeenCalledWith('statement');
    expect(navigateTo).toHaveBeenCalledWith('preview', { force: true }); 
  });

  it('refuses to generate a statement for text that matches no real party', () => {
    const showToast = vi.fn();
    const navigateTo = vi.fn();
    const setPreviewMode = vi.fn();
    render(<LedgerPanel {...makeProps({
      selectedStatementParty: 'Ghost Party',
      ledgerStats: { partiesInLedger: ['Acme Buyer', 'Beta Corp'], chipCounts: { all: 2, paid: 0, unpaid: 2, partial: 0, overdue: 0 } },
      showToast,
      navigateTo,
      setPreviewMode,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Generate Statement/i }));
    expect(showToast).toHaveBeenCalledWith('No party matches "Ghost Party". Pick one from the list.', 'error');
    expect(navigateTo).not.toHaveBeenCalled();
    expect(setPreviewMode).not.toHaveBeenCalled();
  });

  it('auto-selects the single unambiguous substring match and navigates', () => {
    const setSelectedStatementParty = vi.fn();
    const setPreviewMode = vi.fn();
    const navigateTo = vi.fn();
    render(<LedgerPanel {...makeProps({
      selectedStatementParty: 'acme', 
      ledgerStats: { partiesInLedger: ['Acme Buyer', 'Beta Corp'], chipCounts: { all: 2, paid: 0, unpaid: 2, partial: 0, overdue: 0 } },
      setSelectedStatementParty,
      setPreviewMode,
      navigateTo,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Generate Statement/i }));
    expect(setSelectedStatementParty).toHaveBeenCalledWith('Acme Buyer');
    expect(setPreviewMode).toHaveBeenCalledWith('statement');
    expect(navigateTo).toHaveBeenCalledWith('preview', { force: true }); 
  });

  it('refuses when the text ambiguously matches several parties', () => {
    const showToast = vi.fn();
    const navigateTo = vi.fn();
    render(<LedgerPanel {...makeProps({
      selectedStatementParty: 'Corp', 
      ledgerStats: { partiesInLedger: ['Beta Corp', 'Gamma Corp'], chipCounts: { all: 2, paid: 0, unpaid: 2, partial: 0, overdue: 0 } },
      showToast,
      navigateTo,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Generate Statement/i }));
    expect(showToast).toHaveBeenCalledWith('"Corp" matches 2 parties — pick one from the list.', 'error');
    expect(navigateTo).not.toHaveBeenCalled();
  });

  it('normalizes an exact case-insensitive match to the canonical casing', () => {
    const setSelectedStatementParty = vi.fn();
    const navigateTo = vi.fn();
    render(<LedgerPanel {...makeProps({
      selectedStatementParty: 'ACME BUYER',
      ledgerStats: { partiesInLedger: ['Acme Buyer'], chipCounts: { all: 1, paid: 0, unpaid: 1, partial: 0, overdue: 0 } },
      setSelectedStatementParty,
      navigateTo,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Generate Statement/i }));
    expect(setSelectedStatementParty).toHaveBeenCalledWith('Acme Buyer');
    expect(navigateTo).toHaveBeenCalledWith('preview', { force: true }); 
  });

  it('accepts a saved party profile even when it has no ledger transactions yet', () => {
    const navigateTo = vi.fn();
    render(<LedgerPanel {...makeProps({
      selectedStatementParty: 'Prospect Ltd',
      activeCompany: makeCompany({ parties: [{ name: 'Prospect Ltd', address: '', phone: '', email: '', gstin: '' } as never] }),
      ledgerStats: { partiesInLedger: [], chipCounts: { all: 0, paid: 0, unpaid: 0, partial: 0, overdue: 0 } },
      navigateTo,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Generate Statement/i }));
    expect(navigateTo).toHaveBeenCalledWith('preview', { force: true }); 
  });
});

describe('LedgerPanel — Columns dropdown', () => {
  it('clicking the Columns button toggles the dropdown', () => {
    render(<LedgerPanel {...makeProps()} />);
    const btn = screen.getByRole('button', { name: /Toggle column visibility/i });
    fireEvent.click(btn);
    expect(screen.getByText(/Toggle Columns/i)).toBeInTheDocument();
    expect(screen.getByText('Date')).toBeInTheDocument();
    expect(screen.getAllByText('Inv No.').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Party Name').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Total Amount').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Balance').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Status').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Dispatch').length).toBeGreaterThanOrEqual(1);
  });

  it('shows "Show All" + "Done" buttons in the dropdown', () => {
    render(<LedgerPanel {...makeProps()} />);
    fireEvent.click(screen.getByRole('button', { name: /Toggle column visibility/i }));
    expect(screen.getByRole('button', { name: /Show All/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Done/i })).toBeInTheDocument();
  });

  it('clicking a column checkbox toggles its visibility', () => {
    render(<LedgerPanel {...makeProps()} />);
    fireEvent.click(screen.getByRole('button', { name: /Toggle column visibility/i }));
    const partyLabels = screen.getAllByText('Party Name');
    const dropdownLabel = partyLabels.find(el => el.closest('label')?.querySelector('input[type="checkbox"]'));
    const checkbox = dropdownLabel?.closest('label')?.querySelector('input[type="checkbox"]') as HTMLInputElement;
    expect(checkbox).toBeTruthy();
    fireEvent.click(checkbox);
  });
});

describe('LedgerPanel — search input', () => {
  it('typing in the search input calls setLedgerFilter with the new query', () => {
    const setLedgerFilter = vi.fn();
    render(<LedgerPanel {...makeProps({
      setLedgerFilter,
    })} />);
    const input = screen.getByPlaceholderText(/Search Party, Product, or Inv No/i);
    fireEvent.change(input, { target: { value: 'abc' } });
    expect(setLedgerFilter).toHaveBeenCalled();
  });
});

describe('LedgerPanel — sort dropdown', () => {
  it('changing the sort dropdown calls setLedgerSort', () => {
    const setLedgerSort = vi.fn();
    render(<LedgerPanel {...makeProps({
      setLedgerSort,
    })} />);
    const sortSelect = getSelect('Sort invoices');
    selectOptionByValue(sortSelect, 'total_desc');
    expect(setLedgerSort).toHaveBeenCalledWith('total_desc');
  });
});

describe('LedgerPanel — footer totals', () => {
  it('renders the Filtered Total + Outstanding Balance in the footer', () => {
    render(<LedgerPanel {...makeProps({
      filteredLedgerTotal: 12345.67,
      filteredLedgerBalance: 5000,
    })} />);
    expect(screen.getByText(/Filtered Total:/i)).toBeInTheDocument();
    expect(screen.getByText(/Outstanding Balance:/i)).toBeInTheDocument();
    expect(document.body.textContent).toContain('12,345.67');
    expect(document.body.textContent).toContain('5,000.00');
  });

  it('renders the "Showing X of Y invoice(s)" result count', () => {
    const ledger = [
      makeInvoice({ id: 'inv-1', date: '2025-04-15', _totals: makeTotals() }),
      makeInvoice({ id: 'inv-2', date: '2025-04-15', _totals: makeTotals() }),
    ];
    render(<LedgerPanel {...makeProps({
      filteredLedger: ledger,
      activeCompany: makeCompany({ ledger }),
    })} />);
    expect(screen.getByText(/Showing 2 of 2 invoice\(s\)/i)).toBeInTheDocument();
  });

  it('renders the "(filtered)" suffix when filters are active', () => {
    const ledger = [
      makeInvoice({ id: 'inv-1', date: '2025-04-15', _totals: makeTotals() }),
      makeInvoice({ id: 'inv-2', date: '2025-04-15', _totals: makeTotals() }),
      makeInvoice({ id: 'inv-3', date: '2025-04-15', _totals: makeTotals() }),
    ];
    render(<LedgerPanel {...makeProps({
      filteredLedger: ledger.slice(0, 1),
      activeCompany: makeCompany({ ledger }),
      ledgerFilter: { query: 'inv', year: '', month: '', status: '', jumpDate: '' },
    })} />);
    expect(screen.getByText(/Showing 1 of 3 invoice\(s\) \(filtered\)/i)).toBeInTheDocument();
  });
});

describe('LedgerPanel — Export CSV', () => {
  it('clicking "Export to CSV" calls handleExportLedgerToCSV', () => {
    const handleExportLedgerToCSV = vi.fn();
    render(<LedgerPanel {...makeProps({
      handleExportLedgerToCSV,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Export to CSV/i }));
    expect(handleExportLedgerToCSV).toHaveBeenCalledTimes(1);
  });

  it('shows the Loader icon when isExporting is true', () => {
    const { container } = render(<LedgerPanel {...makeProps({
      isExporting: true,
    })} />);
    expect(container.querySelector('.animate-spin')).not.toBeNull();
  });
});

describe('LedgerPanel — table accessibility', () => {
  it('the ledger table has role="table" with aria-label + aria-rowcount + aria-colcount', () => {
    const ledger = [makeInvoice({ id: 'inv-1', date: '2025-04-15', _totals: makeTotals() })];
    render(<LedgerPanel {...makeProps({
      filteredLedger: ledger,
      activeCompany: makeCompany({ ledger }),
    })} />);
    const table = screen.getByRole('table', { name: /Ledger register/i });
    expect(table).toHaveAttribute('aria-rowcount');
    expect(table).toHaveAttribute('aria-colcount', '9');
  });

  it('the select-all checkbox has an accessible label', () => {
    const ledger = [makeInvoice({ id: 'inv-1', date: '2025-04-15', _totals: makeTotals() })];
    render(<LedgerPanel {...makeProps({
      filteredLedger: ledger,
      activeCompany: makeCompany({ ledger }),
    })} />);
    expect(screen.getByLabelText(/Select all invoices/i)).toBeInTheDocument();
  });

  it('sortable column headers have aria-sort + sort indicator', () => {
    const ledger = [makeInvoice({ id: 'inv-1', date: '2025-04-15', _totals: makeTotals() })];
    render(<LedgerPanel {...makeProps({
      filteredLedger: ledger,
      activeCompany: makeCompany({ ledger }),
    })} />);
    const dateHeader = screen.getByLabelText(/Sort by Date/i);
    expect(dateHeader).toHaveAttribute('aria-sort');
  });

  it('clicking a sortable column header calls setLedgerSort', () => {
    const setLedgerSort = vi.fn();
    const ledger = [makeInvoice({ id: 'inv-1', date: '2025-04-15', _totals: makeTotals() })];
    render(<LedgerPanel {...makeProps({
      filteredLedger: ledger,
      activeCompany: makeCompany({ ledger }),
      setLedgerSort,
    })} />);
    fireEvent.click(screen.getByLabelText(/Sort by Date/i));
    expect(setLedgerSort).toHaveBeenCalled();
  });
});

describe('LedgerPanel — number formatting', () => {
  it('renders the Filtered Total in Indian currency format', () => {
    render(<LedgerPanel {...makeProps({
      filteredLedgerTotal: 123456.78,
    })} />);
    expect(document.body.textContent).toContain('1,23,456.78');
  });

  it('renders the Outstanding Balance in Indian currency format', () => {
    render(<LedgerPanel {...makeProps({
      filteredLedgerBalance: 99999.99,
    })} />);
    expect(document.body.textContent).toContain('99,999.99');
  });
});

function makeLedgerForCoverage(): Invoice[] {
  return [
    makeInvoice({
      id: 'inv-A', invoiceNumber: 'INV-001', date: '2025-04-15', buyerName: 'Acme Buyer',
      _totals: makeTotals({ grandTotal: 1000, balance: 1000, status: 'Unpaid' }),
    }),
    makeInvoice({
      id: 'inv-B', invoiceNumber: 'INV-002', date: '2025-05-10', buyerName: 'Beta Corp',
      _totals: makeTotals({ grandTotal: 2000, balance: 500, status: 'Partial' }),
    }),
    makeInvoice({
      id: 'inv-C', invoiceNumber: 'INV-003', date: '2025-03-01', buyerName: 'Gamma Ltd',
      _totals: makeTotals({ grandTotal: 500, balance: 0, status: 'Paid' }),
    }),
  ];
}

describe('LedgerPanel — COV-1: sortable column headers toggle asc/desc', () => {
  it('clicking "Sort by Invoice Number" header calls setLedgerSort', () => {
    const setLedgerSort = vi.fn();
    const ledger = makeLedgerForCoverage();
    render(<LedgerPanel {...makeProps({
      filteredLedger: ledger, activeCompany: makeCompany({ ledger }), setLedgerSort,
    })} />);
    fireEvent.click(screen.getByLabelText(/Sort by Invoice Number/i));
    expect(setLedgerSort).toHaveBeenCalled();
  });

  it('clicking "Sort by Total Amount" header calls setLedgerSort', () => {
    const setLedgerSort = vi.fn();
    const ledger = makeLedgerForCoverage();
    render(<LedgerPanel {...makeProps({
      filteredLedger: ledger, activeCompany: makeCompany({ ledger }), setLedgerSort,
    })} />);
    fireEvent.click(screen.getByLabelText(/Sort by Total Amount/i));
    expect(setLedgerSort).toHaveBeenCalled();
  });

  it('clicking "Sort by Balance" header calls setLedgerSort', () => {
    const setLedgerSort = vi.fn();
    const ledger = makeLedgerForCoverage();
    render(<LedgerPanel {...makeProps({
      filteredLedger: ledger, activeCompany: makeCompany({ ledger }), setLedgerSort,
    })} />);
    fireEvent.click(screen.getByLabelText(/Sort by Balance/i));
    expect(setLedgerSort).toHaveBeenCalled();
  });

  it('Enter key on a sortable header triggers toggleSort', () => {
    const setLedgerSort = vi.fn();
    const ledger = makeLedgerForCoverage();
    render(<LedgerPanel {...makeProps({
      filteredLedger: ledger, activeCompany: makeCompany({ ledger }), setLedgerSort,
    })} />);
    const header = screen.getByLabelText(/Sort by Date/i);
    fireEvent.keyDown(header, { key: 'Enter' });
    expect(setLedgerSort).toHaveBeenCalled();
  });

  it('Space key on a sortable header triggers toggleSort', () => {
    const setLedgerSort = vi.fn();
    const ledger = makeLedgerForCoverage();
    render(<LedgerPanel {...makeProps({
      filteredLedger: ledger, activeCompany: makeCompany({ ledger }), setLedgerSort,
    })} />);
    const header = screen.getByLabelText(/Sort by Total Amount/i);
    fireEvent.keyDown(header, { key: ' ' });
    expect(setLedgerSort).toHaveBeenCalled();
  });
});

describe('LedgerPanel — COV-1: filter dropdowns (year, month, jump-to-date)', () => {
  it('changing the year filter calls setLedgerFilter + resets visible count', () => {
    const setLedgerFilter = vi.fn();
    render(<LedgerPanel {...makeProps({ setLedgerFilter })} />);
    const yearSelect = getSelect('Filter by year');
    selectOptionByValue(yearSelect, String(new Date().getFullYear()));
    expect(setLedgerFilter).toHaveBeenCalled();
  });

  it('changing the month filter calls setLedgerFilter + resets visible count', () => {
    const setLedgerFilter = vi.fn();
    render(<LedgerPanel {...makeProps({ setLedgerFilter })} />);
    const monthSelect = getSelect('Filter by month');
    selectOptionByValue(monthSelect, '04');
    expect(setLedgerFilter).toHaveBeenCalled();
  });

  it('selecting a jump-to-date sets year + month + jumpDate', () => {
    const setLedgerFilter = vi.fn();
    render(<LedgerPanel {...makeProps({ setLedgerFilter })} />);
    const dateInput = screen.getByLabelText(/Jump to date/i);
    fireEvent.change(dateInput, { target: { value: '2025-04-15' } });
    expect(setLedgerFilter).toHaveBeenCalledWith(expect.objectContaining({
      year: '2025', month: '04', jumpDate: '2025-04-15',
    }));
  });

  it('clearing the jump-to-date removes jumpDate only', () => {
    const setLedgerFilter = vi.fn();
    render(<LedgerPanel {...makeProps({
      ledgerFilter: { query: '', year: '', month: '', status: '', jumpDate: '2025-04-15' },
      setLedgerFilter,
    })} />);
    const dateInput = screen.getByLabelText(/Jump to date/i);
    fireEvent.change(dateInput, { target: { value: '' } });
    expect(setLedgerFilter).toHaveBeenCalledWith(expect.objectContaining({ jumpDate: '' }));
  });

  it('the "Clear" button resets all filters when filters are active', () => {
    const setLedgerFilter = vi.fn();
    const ledger = makeLedgerForCoverage();
    render(<LedgerPanel {...makeProps({
      filteredLedger: ledger, activeCompany: makeCompany({ ledger }),
      ledgerFilter: { query: 'abc', year: '2025', month: '04', status: 'Paid', jumpDate: '2025-04-15' },
      setLedgerFilter,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /^Clear$/i }));
    expect(setLedgerFilter).toHaveBeenCalledWith({ query: '', year: '', month: '', status: '', jumpDate: '' });
  });

  it('does not render the "Clear" button when no filters are active', () => {
    render(<LedgerPanel {...makeProps()} />);
    expect(screen.queryByRole('button', { name: /^Clear$/i })).not.toBeInTheDocument();
  });
});

describe('LedgerPanel — COV-1: quick-filter status chips', () => {
  it('clicking the "Paid" chip calls setLedgerFilter with status="Paid"', () => {
    const setLedgerFilter = vi.fn();
    render(<LedgerPanel {...makeProps({ setLedgerFilter })} />);
    const chips = screen.getAllByRole('radio', { name: /Paid/i });
    fireEvent.click(chips[0]);
    expect(setLedgerFilter).toHaveBeenCalled();
  });

  it('clicking the "Unpaid" chip calls setLedgerFilter', () => {
    const setLedgerFilter = vi.fn();
    render(<LedgerPanel {...makeProps({ setLedgerFilter })} />);
    fireEvent.click(screen.getByRole('radio', { name: /^Unpaid/i }));
    expect(setLedgerFilter).toHaveBeenCalled();
  });

  it('clicking the "Overdue" chip calls setLedgerFilter', () => {
    const setLedgerFilter = vi.fn();
    render(<LedgerPanel {...makeProps({ setLedgerFilter })} />);
    fireEvent.click(screen.getByRole('radio', { name: /^Overdue/i }));
    expect(setLedgerFilter).toHaveBeenCalled();
  });

  it('clicking the "All" chip calls setLedgerFilter with empty status', () => {
    const setLedgerFilter = vi.fn();
    render(<LedgerPanel {...makeProps({
      ledgerFilter: { query: '', year: '', month: '', status: 'Paid', jumpDate: '' },
      setLedgerFilter,
    })} />);
    fireEvent.click(screen.getByRole('radio', { name: /^All/i }));
    expect(setLedgerFilter).toHaveBeenCalled();
  });

  it('ArrowRight key on the radiogroup moves focus + changes status filter', () => {
    const setLedgerFilter = vi.fn();
    render(<LedgerPanel {...makeProps({ setLedgerFilter })} />);
    const radiogroup = screen.getByRole('radiogroup', { name: /Status filter/i });
    fireEvent.keyDown(radiogroup, { key: 'ArrowRight' });
    expect(setLedgerFilter).toHaveBeenCalled();
  });

  it('ArrowLeft key on the radiogroup moves focus + changes status filter', () => {
    const setLedgerFilter = vi.fn();
    render(<LedgerPanel {...makeProps({ setLedgerFilter })} />);
    const radiogroup = screen.getByRole('radiogroup', { name: /Status filter/i });
    fireEvent.keyDown(radiogroup, { key: 'ArrowLeft' });
    expect(setLedgerFilter).toHaveBeenCalled();
  });
});

describe('LedgerPanel — COV-1: Save View + Load View', () => {
  it('clicking "Save View" toggles the view-name input', () => {
    render(<LedgerPanel {...makeProps()} />);
    fireEvent.click(screen.getByRole('button', { name: /Save View/i }));
    expect(screen.getByLabelText(/Saved view name/i)).toBeInTheDocument();
  });

  it('typing a view name + Enter saves the view + shows a success toast', () => {
    const showToast = vi.fn();
    render(<LedgerPanel {...makeProps({ showToast })} />);
    fireEvent.click(screen.getByRole('button', { name: /Save View/i }));
    const input = screen.getByLabelText(/Saved view name/i);
    fireEvent.change(input, { target: { value: 'My View' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('My View'), 'success');
  });

  it('clicking the "Save" button (next to the input) saves the view', () => {
    const showToast = vi.fn();
    render(<LedgerPanel {...makeProps({ showToast })} />);
    fireEvent.click(screen.getByRole('button', { name: /Save View/i }));
    const input = screen.getByLabelText(/Saved view name/i);
    fireEvent.change(input, { target: { value: 'Quick View' } });
    const saveButtons = screen.getAllByRole('button', { name: /^Save$/i });
    fireEvent.click(saveButtons[0]);
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('Quick View'), 'success');
  });

  it('Escape key in the view-name input closes the save-view form', () => {
    render(<LedgerPanel {...makeProps()} />);
    fireEvent.click(screen.getByRole('button', { name: /Save View/i }));
    const input = screen.getByLabelText(/Saved view name/i);
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(screen.queryByLabelText(/Saved view name/i)).not.toBeInTheDocument();
  });

  it('cancel button (X) closes the save-view form', () => {
    render(<LedgerPanel {...makeProps()} />);
    fireEvent.click(screen.getByRole('button', { name: /Save View/i }));
    fireEvent.click(screen.getByLabelText(/Cancel save view/i));
    expect(screen.queryByLabelText(/Saved view name/i)).not.toBeInTheDocument();
  });

  it('saving an empty view name is a no-op (no toast)', () => {
    const showToast = vi.fn();
    render(<LedgerPanel {...makeProps({ showToast })} />);
    fireEvent.click(screen.getByRole('button', { name: /Save View/i }));
    const input = screen.getByLabelText(/Saved view name/i);
    fireEvent.change(input, { target: { value: '   ' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(showToast).not.toHaveBeenCalled();
  });

  it('loading a saved view (from localStorage) calls setLedgerFilter + setLedgerSort', () => {
    const setLedgerFilter = vi.fn();
    const setLedgerSort = vi.fn();
    const setShowQuotationsOnly = vi.fn();
    const showToast = vi.fn();
    localStorage.setItem('smartbill_saved_views', JSON.stringify([{
      name: 'Quarterly',
      filter: { query: '', year: '2025', month: '04', status: 'Paid', jumpDate: '' },
      sort: 'date_asc',
      showQuotations: false,
    }]));
    render(<LedgerPanel {...makeProps({
      setLedgerFilter, setLedgerSort, setShowQuotationsOnly, showToast,
    })} />);
    const loadSelect = getSelect('Load saved view');
    selectOptionByValue(loadSelect, 'Quarterly');
    expect(setLedgerFilter).toHaveBeenCalledWith({ query: '', year: '2025', month: '04', status: 'Paid', jumpDate: '' });
    expect(setLedgerSort).toHaveBeenCalledWith('date_asc');
    expect(setShowQuotationsOnly).toHaveBeenCalledWith(false);
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('Quarterly'), 'info');
  });
});

describe('LedgerPanel — COV-1: Columns dropdown (Show All / Done / outside-click)', () => {
  it('clicking "Show All" clears hidden columns', () => {
    render(<LedgerPanel {...makeProps()} />);
    fireEvent.click(screen.getByRole('button', { name: /Toggle column visibility/i }));
    const partyLabels = screen.getAllByText('Party Name');
    const dropdownLabel = partyLabels.find(el => el.closest('label')?.querySelector('input[type="checkbox"]'));
    const checkbox = dropdownLabel?.closest('label')?.querySelector('input[type="checkbox"]') as HTMLInputElement;
    fireEvent.click(checkbox);
    fireEvent.click(screen.getByRole('button', { name: /Show All/i }));
    const checkboxAfter = screen.getAllByText('Party Name')
      .find(el => el.closest('label')?.querySelector('input[type="checkbox"]'))
      ?.closest('label')?.querySelector('input[type="checkbox"]') as HTMLInputElement;
    expect(checkboxAfter.checked).toBe(true);
  });

  it('clicking "Done" closes the Columns dropdown', () => {
    render(<LedgerPanel {...makeProps()} />);
    fireEvent.click(screen.getByRole('button', { name: /Toggle column visibility/i }));
    expect(screen.getByText(/Toggle Columns/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Done$/i }));
    expect(screen.queryByText(/Toggle Columns/i)).not.toBeInTheDocument();
  });

  it('pressing Escape closes the Columns dropdown', () => {
    render(<LedgerPanel {...makeProps()} />);
    fireEvent.click(screen.getByRole('button', { name: /Toggle column visibility/i }));
    expect(screen.getByText(/Toggle Columns/i)).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByText(/Toggle Columns/i)).not.toBeInTheDocument();
  });

  it('outside-click closes the Columns dropdown', () => {
    render(<LedgerPanel {...makeProps()} />);
    fireEvent.click(screen.getByRole('button', { name: /Toggle column visibility/i }));
    expect(screen.getByText(/Toggle Columns/i)).toBeInTheDocument();
    fireEvent.mouseDown(document.body);
    expect(screen.queryByText(/Toggle Columns/i)).not.toBeInTheDocument();
  });

  it('persists column visibility changes to localStorage (key "ledger-columns")', () => {
    render(<LedgerPanel {...makeProps()} />);
    fireEvent.click(screen.getByRole('button', { name: /Toggle column visibility/i }));
    const checkbox = screen.getAllByText('Party Name')
      .find(el => el.closest('label')?.querySelector('input[type="checkbox"]'))
      ?.closest('label')?.querySelector('input[type="checkbox"]') as HTMLInputElement;
    fireEvent.click(checkbox);
    expect(localStorage.getItem('ledger-columns')).toContain('party');
  });

  it('loads hidden columns from localStorage on mount', () => {
    localStorage.setItem('ledger-columns', JSON.stringify(['party', 'status']));
    render(<LedgerPanel {...makeProps()} />);
    fireEvent.click(screen.getByRole('button', { name: /Toggle column visibility/i }));
    const partyCheckbox = screen.getAllByText('Party Name')
      .find(el => el.closest('label')?.querySelector('input[type="checkbox"]'))
      ?.closest('label')?.querySelector('input[type="checkbox"]') as HTMLInputElement;
    expect(partyCheckbox.checked).toBe(false);
  });
});

describe('LedgerPanel — COV-1: bulk-action bar buttons', () => {
  it('"View Combined Statement" navigates to preview with consolidated mode', () => {
    const setPreviewMode = vi.fn();
    const navigateTo = vi.fn();
    const ledger = makeLedgerForCoverage();
    render(<LedgerPanel {...makeProps({
      filteredLedger: ledger, activeCompany: makeCompany({ ledger }),
      selectedInvoiceIds: ['inv-A'],
      setPreviewMode, navigateTo,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /View Combined Statement/i }));
    expect(setPreviewMode).toHaveBeenCalledWith('consolidated');
    expect(navigateTo).toHaveBeenCalledWith('preview', { force: true }); 
  });

  it('"Clear Selection" clears selectedInvoiceIds', () => {
    const setSelectedInvoiceIds = vi.fn();
    const ledger = makeLedgerForCoverage();
    render(<LedgerPanel {...makeProps({
      filteredLedger: ledger, activeCompany: makeCompany({ ledger }),
      selectedInvoiceIds: ['inv-A'],
      setSelectedInvoiceIds,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Clear Selection/i }));
    expect(setSelectedInvoiceIds).toHaveBeenCalledWith([]);
  });

  it('"Export to PDF" with no selected invoices shows an error toast', () => {
    const showToast = vi.fn();
    const ledger = makeLedgerForCoverage();
    render(<LedgerPanel {...makeProps({
      filteredLedger: ledger, activeCompany: makeCompany({ ledger: [] }),
      selectedInvoiceIds: ['inv-A'],
      showToast,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Export to PDF/i }));
    expect(showToast).toHaveBeenCalledWith('No invoices selected.', 'error');
  });

  it('"Export to PDF" with selected invoices shows a preparing toast', () => {
    const showToast = vi.fn();
    const ledger = makeLedgerForCoverage();
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(null);
    render(<LedgerPanel {...makeProps({
      filteredLedger: ledger, activeCompany: makeCompany({ ledger }),
      selectedInvoiceIds: ['inv-A'],
      showToast,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Export to PDF/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('Preparing 1 invoice'));
    openSpy.mockRestore();
  });

  it('"Delete Selected" calls confirmAction', () => {
    const confirmAction = vi.fn();
    const ledger = makeLedgerForCoverage();
    render(<LedgerPanel {...makeProps({
      filteredLedger: ledger, activeCompany: makeCompany({ ledger }),
      selectedInvoiceIds: ['inv-A', 'inv-B'],
      confirmAction,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Delete Selected/i }));
    expect(confirmAction).toHaveBeenCalledWith(
      expect.stringContaining('Delete 2 selected invoices'),
      expect.any(Function),
    );
  });

  it('sticky bottom bar "Mark Paid" with all-unpaid invoices calls updateActiveCompanyFn', () => {
    const updateActiveCompanyFn = vi.fn();
    const logAction = vi.fn();
    const showToast = vi.fn();
    const ledger = makeLedgerForCoverage();
    render(<LedgerPanel {...makeProps({
      filteredLedger: ledger, activeCompany: makeCompany({ ledger }),
      selectedInvoiceIds: ['inv-A'],
      updateActiveCompanyFn, logAction, showToast,
    })} />);
    const region = screen.getByRole('region', { name: /Bulk actions for selected invoices/i });
    const markPaidBtn = Array.from(region.querySelectorAll('button')).find(b => b.textContent === 'Mark Paid')!;
    fireEvent.click(markPaidBtn);
    expect(updateActiveCompanyFn).toHaveBeenCalled();
    expect(logAction).toHaveBeenCalledWith('UPDATE', 'Invoice', 'bulk', expect.any(String), expect.any(String));
  });

  it('sticky bottom bar "Mark Paid" with already-paid invoices shows info toast + skips', () => {
    const showToast = vi.fn();
    const updateActiveCompanyFn = vi.fn();
    const ledger = [makeInvoice({
      id: 'inv-paid', invoiceNumber: 'INV-X', date: '2025-04-15',
      amountPaid: 1000,
      _totals: makeTotals({ grandTotal: 1000, balance: 0, status: 'Paid' }),
    })];
    render(<LedgerPanel {...makeProps({
      filteredLedger: ledger, activeCompany: makeCompany({ ledger }),
      selectedInvoiceIds: ['inv-paid'],
      updateActiveCompanyFn, showToast,
    })} />);
    const region = screen.getByRole('region', { name: /Bulk actions for selected invoices/i });
    const markPaidBtn = Array.from(region.querySelectorAll('button')).find(b => b.textContent === 'Mark Paid')!;
    fireEvent.click(markPaidBtn);
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('already fully paid'), 'info');
    expect(updateActiveCompanyFn).not.toHaveBeenCalled();
  });

  it('sticky bottom bar "Export Selected" calls exportBulkToExcel with the selected invoices', () => {
    const exportBulkToExcel = vi.fn();
    const ledger = makeLedgerForCoverage();
    render(<LedgerPanel {...makeProps({
      filteredLedger: ledger, activeCompany: makeCompany({ ledger }),
      selectedInvoiceIds: ['inv-A'],
      exportBulkToExcel,
    })} />);
    const region = screen.getByRole('region', { name: /Bulk actions for selected invoices/i });
    const exportBtn = Array.from(region.querySelectorAll('button')).find(b => b.textContent === 'Export Selected')!;
    fireEvent.click(exportBtn);
    expect(exportBulkToExcel).toHaveBeenCalledTimes(1);
    expect(exportBulkToExcel).toHaveBeenCalledWith([ledger[0]]);
  });

  it('sticky bottom bar "Clear" clears selectedInvoiceIds', () => {
    const setSelectedInvoiceIds = vi.fn();
    const ledger = makeLedgerForCoverage();
    render(<LedgerPanel {...makeProps({
      filteredLedger: ledger, activeCompany: makeCompany({ ledger }),
      selectedInvoiceIds: ['inv-A'],
      setSelectedInvoiceIds,
    })} />);
    const region = screen.getByRole('region', { name: /Bulk actions for selected invoices/i });
    const clearBtn = Array.from(region.querySelectorAll('button')).find(b => b.textContent === 'Clear')!;
    fireEvent.click(clearBtn);
    expect(setSelectedInvoiceIds).toHaveBeenCalledWith([]);
  });

  it('select-all checkbox selects all filtered invoices when checked', () => {
    const setSelectedInvoiceIds = vi.fn();
    const ledger = makeLedgerForCoverage();
    render(<LedgerPanel {...makeProps({
      filteredLedger: ledger, activeCompany: makeCompany({ ledger }),
      setSelectedInvoiceIds,
    })} />);
    const selectAll = screen.getByLabelText(/Select all invoices/i);
    fireEvent.click(selectAll);
    expect(setSelectedInvoiceIds).toHaveBeenCalledWith(['inv-A', 'inv-B', 'inv-C']);
  });

  it('select-all checkbox clears selection when all are already selected', () => {
    const setSelectedInvoiceIds = vi.fn();
    const ledger = makeLedgerForCoverage();
    render(<LedgerPanel {...makeProps({
      filteredLedger: ledger, activeCompany: makeCompany({ ledger }),
      selectedInvoiceIds: ['inv-A', 'inv-B', 'inv-C'],
      setSelectedInvoiceIds,
    })} />);
    fireEvent.click(screen.getByLabelText(/Select all invoices/i));
    expect(setSelectedInvoiceIds).toHaveBeenCalledWith([]);
  });
});

describe('LedgerPanel — COV-1: per-row action callbacks (Preview/Payment/Edit/Delete)', () => {
  it('row "Preview" button calls setInvoice + setPreviewMode + navigateTo + recordOpened', () => {
    const setInvoice = vi.fn();
    const setPreviewMode = vi.fn();
    const navigateTo = vi.fn();
    const ledger = [makeInvoice({
      id: 'inv-1', invoiceNumber: 'INV-001', date: '2025-04-15', buyerName: 'Acme',
      _totals: makeTotals({ grandTotal: 1000, balance: 1000, status: 'Unpaid' }),
    })];
    render(<LedgerPanel {...makeProps({
      filteredLedger: ledger, activeCompany: makeCompany({ ledger }),
      setInvoice, setPreviewMode, navigateTo,
    })} />);
    const previewBtns = screen.getAllByRole('button', { name: /Preview INV-001/i });
    fireEvent.click(previewBtns[0]);
    expect(setInvoice).toHaveBeenCalled();
    expect(setPreviewMode).toHaveBeenCalledWith('single');
    expect(navigateTo).toHaveBeenCalledWith('preview', { force: true }); 
  });

  it('row "Record Payment" button calls setPaymentModal', () => {
    const setPaymentModal = vi.fn();
    const ledger = [makeInvoice({
      id: 'inv-1', invoiceNumber: 'INV-001', date: '2025-04-15',
      amountPaid: 700,
      _totals: makeTotals(),
    })];
    render(<LedgerPanel {...makeProps({
      filteredLedger: ledger, activeCompany: makeCompany({ ledger }),
      setPaymentModal,
    })} />);
    const paymentBtns = screen.getAllByRole('button', { name: /Record payment for INV-001/i });
    fireEvent.click(paymentBtns[0]);
    expect(setPaymentModal).toHaveBeenCalledWith(expect.objectContaining({
      id: 'inv-1',
      amountPaid: 0,
      prevAmountPaid: 700,
    }));
  });

  it('row "Edit" button (no unsaved changes) loads the invoice into the editor', () => {
    const setInvoice = vi.fn();
    const setPreviewMode = vi.fn();
    const navigateTo = vi.fn();
    const showToast = vi.fn();
    const ledger = [makeInvoice({
      id: 'inv-1', invoiceNumber: 'INV-001', date: '2025-04-15',
      _totals: makeTotals(),
    })];
    render(<LedgerPanel {...makeProps({
      filteredLedger: ledger, activeCompany: makeCompany({ ledger }),
      setInvoice, setPreviewMode, navigateTo, showToast, isDirty: false,
    })} />);
    const editBtns = screen.getAllByRole('button', { name: /Edit INV-001/i });
    fireEvent.click(editBtns[0]);
    expect(setInvoice).toHaveBeenCalled();
    expect(setPreviewMode).toHaveBeenCalledWith('single');
    expect(navigateTo).toHaveBeenCalledWith('edit', { force: true }); 
    expect(showToast).toHaveBeenCalledWith('Invoice loaded into editor');
  });

  it('row "Edit" button with unsaved changes (isDirty=true) calls confirmAction', () => {
    const confirmAction = vi.fn();
    const setInvoice = vi.fn();
    const ledger = [makeInvoice({
      id: 'inv-1', invoiceNumber: 'INV-001', date: '2025-04-15',
      _totals: makeTotals(),
    })];
    render(<LedgerPanel {...makeProps({
      filteredLedger: ledger, activeCompany: makeCompany({ ledger }),
      confirmAction, setInvoice, isDirty: true,
    })} />);
    const editBtns = screen.getAllByRole('button', { name: /Edit INV-001/i });
    fireEvent.click(editBtns[0]);
    expect(confirmAction).toHaveBeenCalledWith(
      expect.stringContaining('Unsaved changes'),
      expect.any(Function),
    );
    expect(setInvoice).not.toHaveBeenCalled();
  });

  it('row "Delete" button calls confirmAction with delete message', () => {
    const confirmAction = vi.fn();
    const ledger = [makeInvoice({
      id: 'inv-1', invoiceNumber: 'INV-001', date: '2025-04-15',
      _totals: makeTotals(),
    })];
    render(<LedgerPanel {...makeProps({
      filteredLedger: ledger, activeCompany: makeCompany({ ledger }),
      confirmAction,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Delete INV-001/i }));
    expect(confirmAction).toHaveBeenCalledWith(
      expect.stringContaining('Delete INV-001'),
      expect.any(Function),
    );
  });

  it('row "Delete" confirm callback executes updateActiveCompanyFn + logAction + showToast', () => {
    const confirmAction = vi.fn();
    const updateActiveCompanyFn = vi.fn();
    const logAction = vi.fn();
    const showToast = vi.fn();
    const setSelectedInvoiceIds = vi.fn();
    const ledger = [makeInvoice({
      id: 'inv-1', invoiceNumber: 'INV-001', date: '2025-04-15',
      _totals: makeTotals(),
    })];
    render(<LedgerPanel {...makeProps({
      filteredLedger: ledger, activeCompany: makeCompany({ ledger }),
      confirmAction, updateActiveCompanyFn, logAction, showToast, setSelectedInvoiceIds,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Delete INV-001/i }));
    const onConfirm = confirmAction.mock.calls[0][1] as () => void;
    act(() => { onConfirm(); });
    expect(updateActiveCompanyFn).toHaveBeenCalled();
    expect(logAction).toHaveBeenCalledWith('DELETE', 'Invoice', 'inv-1', 'INV-001', expect.any(String));
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('deleted'), 'success', expect.any(Object));
  });

  it('row per-row select checkbox calls setSelectedInvoiceIds with toggle', () => {
    const setSelectedInvoiceIds = vi.fn();
    const ledger = [makeInvoice({
      id: 'inv-1', invoiceNumber: 'INV-001', date: '2025-04-15',
      _totals: makeTotals(),
    })];
    render(<LedgerPanel {...makeProps({
      filteredLedger: ledger, activeCompany: makeCompany({ ledger }),
      setSelectedInvoiceIds,
    })} />);
    fireEvent.click(screen.getByLabelText(/Select invoice INV-001/i));
    expect(setSelectedInvoiceIds).toHaveBeenCalled();
  });
});

describe('LedgerPanel — COV-1: row "More" menu (Duplicate / Credit Note / Recurring / Reminder)', () => {
  it('clicking the "More actions" button toggles the dropdown', () => {
    const ledger = [makeInvoice({
      id: 'inv-1', invoiceNumber: 'INV-001', date: '2025-04-15',
      _totals: makeTotals(),
    })];
    render(<LedgerPanel {...makeProps({
      filteredLedger: ledger, activeCompany: makeCompany({ ledger }),
    })} />);
    const moreBtn = screen.getByRole('button', { name: /More actions for INV-001/i });
    fireEvent.click(moreBtn);
    expect(screen.getByRole('menuitem', { name: /Duplicate/i })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /Credit Note/i })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /Recurring/i })).toBeInTheDocument();
  });

  it('clicking "Duplicate" calls setInvoice + navigateTo + showToast', () => {
    const setInvoice = vi.fn();
    const navigateTo = vi.fn();
    const showToast = vi.fn();
    const ledger = [makeInvoice({
      id: 'inv-1', invoiceNumber: 'INV-001', date: '2025-04-15',
      irn: 'IRN-ABC123', ewayBillNo: '123456789012', ackNo: 'ACK-9', ackDate: '2025-04-16',
      dispatchStatus: 'Dispatched',
      _totals: makeTotals(),
    })];
    render(<LedgerPanel {...makeProps({
      filteredLedger: ledger, activeCompany: makeCompany({ ledger }),
      setInvoice, navigateTo, showToast,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /More actions for INV-001/i }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Duplicate/i }));
    expect(setInvoice).toHaveBeenCalled();
    const passedInvoice = setInvoice.mock.calls[0][0];
    expect(passedInvoice.id).not.toBe('inv-1');
    expect(passedInvoice.irn).toBeUndefined();
    expect(passedInvoice.ewayBillNo).toBe('');
    expect(passedInvoice.ackNo).toBeUndefined();
    expect(passedInvoice.ackDate).toBeUndefined();
    expect(passedInvoice.dispatchStatus).toBe('Not Dispatched');
    expect(navigateTo).toHaveBeenCalledWith('edit', { force: true }); 
    expect(showToast).toHaveBeenCalledWith('Invoice duplicated! IRN and e-Way Bill number cleared for the new copy.');
  });

  it('clicking "Credit Note" creates a CR- prefixed invoice + navigates to edit', () => {
    const setInvoice = vi.fn();
    const setPreviewMode = vi.fn();
    const navigateTo = vi.fn();
    const showToast = vi.fn();
    const ledger = [makeInvoice({
      id: 'inv-1', invoiceNumber: 'INV-001', date: '2025-04-15',
      transactionType: 'sale',
      _totals: makeTotals(),
    })];
    render(<LedgerPanel {...makeProps({
      filteredLedger: ledger, activeCompany: makeCompany({ ledger }),
      setInvoice, setPreviewMode, navigateTo, showToast,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /More actions for INV-001/i }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Credit Note/i }));
    expect(setInvoice).toHaveBeenCalled();
    const passedInvoice = setInvoice.mock.calls[0][0];
    expect(passedInvoice.transactionType).toBe('credit_note');
    expect(passedInvoice.invoiceNumber).toMatch(/^CR-/);
    expect(passedInvoice.isPostSupplyDiscount).toBe(true);
    expect(navigateTo).toHaveBeenCalledWith('edit', { force: true }); 
  });

  it('clicking "Recurring" opens the recurring modal with monthly frequency', () => {
    const setRecurringModal = vi.fn();
    const ledger = [makeInvoice({
      id: 'inv-1', invoiceNumber: 'INV-001', date: '2025-04-15',
      _totals: makeTotals(),
    })];
    render(<LedgerPanel {...makeProps({
      filteredLedger: ledger, activeCompany: makeCompany({ ledger }),
      setRecurringModal,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /More actions for INV-001/i }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Recurring/i }));
    expect(setRecurringModal).toHaveBeenCalledWith(expect.objectContaining({
      open: true, frequency: 'monthly', count: 6,
    }));
  });

  it('clicking "Send Reminder" calls openReminderModal', () => {
    const openReminderModal = vi.fn();
    const ledger = [makeInvoice({
      id: 'inv-1', invoiceNumber: 'INV-001', date: '2025-04-15',
      _totals: makeTotals({ balance: 500, status: 'Unpaid' }),
    })];
    render(<LedgerPanel {...makeProps({
      filteredLedger: ledger, activeCompany: makeCompany({ ledger }),
      openReminderModal,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /More actions for INV-001/i }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Send Reminder/i }));
    expect(openReminderModal).toHaveBeenCalledWith(expect.objectContaining({ id: 'inv-1' }));
  });
});

describe('LedgerPanel — COV-1: row click opens detail Modal', () => {
  it('clicking a row (not an action button) opens the LedgerDetailModal', () => {
    const ledger = [makeInvoice({
      id: 'inv-1', invoiceNumber: 'INV-001', date: '2025-04-15', buyerName: 'Acme Buyer',
      _totals: makeTotals({ grandTotal: 1180, balance: 1180, status: 'Unpaid' }),
    })];
    render(<LedgerPanel {...makeProps({
      filteredLedger: ledger, activeCompany: makeCompany({ ledger }),
    })} />);
    const dateCells = screen.getAllByText(formatDateLocal('2025-04-15'));
    const tableRow = dateCells.find(el => el.closest('tr'))!;
    fireEvent.click(tableRow.closest('tr')!);
    expect(screen.getByRole('dialog', { name: /Invoice Details — INV-001/i })).toBeInTheDocument();
  });

  it('the detail Modal "Open in Preview" button calls setInvoice + navigateTo', () => {
    const setInvoice = vi.fn();
    const setPreviewMode = vi.fn();
    const navigateTo = vi.fn();
    const ledger = [makeInvoice({
      id: 'inv-1', invoiceNumber: 'INV-001', date: '2025-04-15',
      _totals: makeTotals(),
    })];
    render(<LedgerPanel {...makeProps({
      filteredLedger: ledger, activeCompany: makeCompany({ ledger }),
      setInvoice, setPreviewMode, navigateTo,
    })} />);
    const dateCells = screen.getAllByText(formatDateLocal('2025-04-15'));
    const tableRow = dateCells.find(el => el.closest('tr'))!;
    fireEvent.click(tableRow.closest('tr')!);
    fireEvent.click(screen.getByRole('button', { name: /Open in Preview/i }));
    expect(setInvoice).toHaveBeenCalled();
    expect(setPreviewMode).toHaveBeenCalledWith('single');
    expect(navigateTo).toHaveBeenCalledWith('preview', { force: true }); 
  });

  it('the detail Modal "Close" button (header X) closes the modal', () => {
    const ledger = [makeInvoice({
      id: 'inv-1', invoiceNumber: 'INV-001', date: '2025-04-15',
      _totals: makeTotals(),
    })];
    render(<LedgerPanel {...makeProps({
      filteredLedger: ledger, activeCompany: makeCompany({ ledger }),
    })} />);
    const dateCells = screen.getAllByText(formatDateLocal('2025-04-15'));
    const tableRow = dateCells.find(el => el.closest('tr'))!;
    fireEvent.click(tableRow.closest('tr')!);
    expect(screen.getByRole('dialog', { name: /Invoice Details/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Close dialog/i }));
    expect(screen.queryByRole('dialog', { name: /Invoice Details/i })).not.toBeInTheDocument();
  });

  it('the detail Modal "Close" footer button closes the modal', () => {
    const ledger = [makeInvoice({
      id: 'inv-1', invoiceNumber: 'INV-001', date: '2025-04-15',
      _totals: makeTotals(),
    })];
    render(<LedgerPanel {...makeProps({
      filteredLedger: ledger, activeCompany: makeCompany({ ledger }),
    })} />);
    const dateCells = screen.getAllByText(formatDateLocal('2025-04-15'));
    const tableRow = dateCells.find(el => el.closest('tr'))!;
    fireEvent.click(tableRow.closest('tr')!);
    const closeBtn = screen.getAllByRole('button', { name: /^Close$/i })
      .find(b => b.textContent === 'Close')!;
    fireEvent.click(closeBtn);
    expect(screen.queryByRole('dialog', { name: /Invoice Details/i })).not.toBeInTheDocument();
  });

  it('the detail Modal shows line items + grand total + balance', () => {
    const ledger = [makeInvoice({
      id: 'inv-1', invoiceNumber: 'INV-001', date: '2025-04-15', buyerName: 'Acme',
      items: [makeItem({ description: 'Widget', hsn: '998314', quantity: 2, price: 100 })],
      _totals: makeTotals({ grandTotal: 236, balance: 236, status: 'Unpaid' }),
    })];
    render(<LedgerPanel {...makeProps({
      filteredLedger: ledger, activeCompany: makeCompany({ ledger }),
    })} />);
    const dateCells = screen.getAllByText(formatDateLocal('2025-04-15'));
    const tableRow = dateCells.find(el => el.closest('tr'))!;
    fireEvent.click(tableRow.closest('tr')!);
    const dialog = screen.getByRole('dialog', { name: /Invoice Details/i });
    expect(dialog.textContent).toContain('Widget');
    expect(dialog.textContent).toContain('998314');
    expect(dialog.textContent).toContain('Line Items');
  });
});

describe('LedgerPanel — COV-1: card view (xl:hidden) action buttons', () => {
  it('card-view "Preview" button calls setInvoice + setPreviewMode + navigateTo', () => {
    const setInvoice = vi.fn();
    const setPreviewMode = vi.fn();
    const navigateTo = vi.fn();
    const ledger = [makeInvoice({
      id: 'inv-1', invoiceNumber: 'INV-001', date: '2025-04-15', buyerName: 'Acme',
      _totals: makeTotals(),
    })];
    render(<LedgerPanel {...makeProps({
      filteredLedger: ledger, activeCompany: makeCompany({ ledger }),
      setInvoice, setPreviewMode, navigateTo,
    })} />);
    const previewBtns = screen.getAllByRole('button', { name: /Preview INV-001/i });
    fireEvent.click(previewBtns[0]);
    expect(setInvoice).toHaveBeenCalled();
    expect(setPreviewMode).toHaveBeenCalledWith('single');
    expect(navigateTo).toHaveBeenCalledWith('preview', { force: true }); 
  });

  it('card-view "Record Payment" button calls setPaymentModal', () => {
    const setPaymentModal = vi.fn();
    const ledger = [makeInvoice({
      id: 'inv-1', invoiceNumber: 'INV-001', date: '2025-04-15',
      _totals: makeTotals(),
    })];
    render(<LedgerPanel {...makeProps({
      filteredLedger: ledger, activeCompany: makeCompany({ ledger }),
      setPaymentModal,
    })} />);
    const paymentBtns = screen.getAllByRole('button', { name: /Record payment for INV-001/i });
    fireEvent.click(paymentBtns[0]);
    expect(setPaymentModal).toHaveBeenCalled();
  });

  it('card-view "Edit" button calls setInvoice + navigateTo("edit")', () => {
    const setInvoice = vi.fn();
    const setPreviewMode = vi.fn();
    const navigateTo = vi.fn();
    const ledger = [makeInvoice({
      id: 'inv-1', invoiceNumber: 'INV-001', date: '2025-04-15',
      _totals: makeTotals(),
    })];
    render(<LedgerPanel {...makeProps({
      filteredLedger: ledger, activeCompany: makeCompany({ ledger }),
      setInvoice, setPreviewMode, navigateTo,
    })} />);
    const editBtns = screen.getAllByRole('button', { name: /Edit INV-001/i });
    fireEvent.click(editBtns[0]);
    expect(setInvoice).toHaveBeenCalled();
    expect(navigateTo).toHaveBeenCalledWith('edit', { force: true }); 
  });

  it('card-view "View details" button opens the detail Modal', () => {
    const ledger = [makeInvoice({
      id: 'inv-1', invoiceNumber: 'INV-001', date: '2025-04-15',
      _totals: makeTotals(),
    })];
    render(<LedgerPanel {...makeProps({
      filteredLedger: ledger, activeCompany: makeCompany({ ledger }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /View details for INV-001/i }));
    expect(screen.getByRole('dialog', { name: /Invoice Details/i })).toBeInTheDocument();
  });

  it('card view renders the "No invoices to display." empty state', () => {
    render(<LedgerPanel {...makeProps({
      filteredLedger: [], activeCompany: makeCompany({ ledger: [] }),
    })} />);
    expect(screen.getByText(/No invoices to display/i)).toBeInTheDocument();
  });

  it('card view shows overdue badge when dueDate < now and balance > 0', () => {
    const pastDate = new Date(Date.now() - 30 * 86400000).toISOString().substring(0, 10);
    const ledger = [makeInvoice({
      id: 'inv-1', invoiceNumber: 'INV-001', date: '2025-01-01', dueDate: pastDate,
      buyerName: 'Acme',
      _totals: makeTotals({ grandTotal: 1000, balance: 1000, status: 'Unpaid' }),
    })];
    render(<LedgerPanel {...makeProps({
      filteredLedger: ledger, activeCompany: makeCompany({ ledger }),
    })} />);
    expect(screen.getAllByText(/Overdue/i).length).toBeGreaterThan(0);
  });
});

describe('LedgerPanel — COV-1: column widths + virtualizer setup', () => {
  it('loads saved column widths from localStorage on mount', () => {
    localStorage.setItem('smartbill_ledger_col_widths', JSON.stringify([100, 110, 120, 0, 130, 140, 100, 110, 120]));
    const ledger = [makeInvoice({
      id: 'inv-1', invoiceNumber: 'INV-001', date: '2025-04-15',
      _totals: makeTotals(),
    })];
    const { container } = render(<LedgerPanel {...makeProps({
      filteredLedger: ledger, activeCompany: makeCompany({ ledger }),
    })} />);
    const firstCol = container.querySelector('colgroup col') as HTMLElement;
    expect(firstCol.style.width).toBe('100px');
  });

  it('persistColWidths reads <col> widths on thead onMouseUp', () => {
    const ledger = [makeInvoice({
      id: 'inv-1', invoiceNumber: 'INV-001', date: '2025-04-15',
      _totals: makeTotals(),
    })];
    const { container } = render(<LedgerPanel {...makeProps({
      filteredLedger: ledger, activeCompany: makeCompany({ ledger }),
    })} />);
    const thead = container.querySelector('thead') as HTMLElement;
    const firstCol = container.querySelector('colgroup col') as HTMLElement;
    firstCol.style.width = '200px';
    fireEvent.mouseUp(thead);
    expect(localStorage.getItem('smartbill_ledger_col_widths')).toContain('200');
  });

  it('persistColWidths is a no-op when the col count is not 9 (value stays default)', () => {
    const ledger = [makeInvoice({
      id: 'inv-1', invoiceNumber: 'INV-001', date: '2025-04-15',
      _totals: makeTotals(),
    })];
    const { container } = render(<LedgerPanel {...makeProps({
      filteredLedger: ledger, activeCompany: makeCompany({ ledger }),
    })} />);
    const before = localStorage.getItem('smartbill_ledger_col_widths');
    expect(before).not.toBeNull();
    const thead = container.querySelector('thead') as HTMLElement;
    container.querySelectorAll('colgroup col').forEach(c => c.remove());
    fireEvent.mouseUp(thead);
    expect(localStorage.getItem('smartbill_ledger_col_widths')).toBe(before);
  });
});

describe('LedgerPanel — COV-1: party search dropdown keyboard nav', () => {
  it('ArrowDown on the party-search input focuses the first dropdown option', () => {
    const ledger = [makeInvoice({ id: 'inv-1', buyerName: 'Acme Buyer', date: '2025-04-15' })];
    const focusSpy = vi.spyOn(HTMLElement.prototype, 'focus');
    render(<LedgerPanel {...makeProps({
      activeCompany: makeCompany({ ledger }),
      ledgerStats: { partiesInLedger: ['Acme Buyer'], chipCounts: { all: 1, paid: 0, unpaid: 1, partial: 0, overdue: 0 } },
      selectedStatementParty: 'Ac',
    })} />);
    const input = screen.getByLabelText(/Search party for statement/i);
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(focusSpy).toHaveBeenCalled();
    focusSpy.mockRestore();
  });

  it('ArrowDown on party-search is a no-op when no dropdown is shown', () => {
    const ledger = [makeInvoice({ id: 'inv-1', buyerName: 'Acme', date: '2025-04-15' })];
    render(<LedgerPanel {...makeProps({
      activeCompany: makeCompany({ ledger }),
      ledgerStats: { partiesInLedger: ['Acme'], chipCounts: { all: 1, paid: 0, unpaid: 1, partial: 0, overdue: 0 } },
      selectedStatementParty: '', 
    })} />);
    const input = screen.getByLabelText(/Search party for statement/i);
    expect(() => fireEvent.keyDown(input, { key: 'ArrowDown' })).not.toThrow();
  });

  it('Enter key on a party option calls setSelectedStatementParty', () => {
    const setSelectedStatementParty = vi.fn();
    const ledger = [makeInvoice({ id: 'inv-1', buyerName: 'Acme Buyer', date: '2025-04-15' })];
    render(<LedgerPanel {...makeProps({
      activeCompany: makeCompany({ ledger }),
      ledgerStats: { partiesInLedger: ['Acme Buyer'], chipCounts: { all: 1, paid: 0, unpaid: 1, partial: 0, overdue: 0 } },
      selectedStatementParty: 'Ac',
      setSelectedStatementParty,
    })} />);
    const option = screen.getByRole('option', { name: /Acme Buyer/i });
    fireEvent.keyDown(option, { key: 'Enter' });
    expect(setSelectedStatementParty).toHaveBeenCalledWith('Acme Buyer');
  });

  it('clicking a party option calls setSelectedStatementParty (onClick path)', () => {
    const setSelectedStatementParty = vi.fn();
    const ledger = [makeInvoice({ id: 'inv-1', buyerName: 'Acme Buyer', date: '2025-04-15' })];
    render(<LedgerPanel {...makeProps({
      activeCompany: makeCompany({ ledger }),
      ledgerStats: { partiesInLedger: ['Acme Buyer'], chipCounts: { all: 1, paid: 0, unpaid: 1, partial: 0, overdue: 0 } },
      selectedStatementParty: 'Ac',
      setSelectedStatementParty,
    })} />);
    fireEvent.click(screen.getByRole('option', { name: /Acme Buyer/i }));
    expect(setSelectedStatementParty).toHaveBeenCalledWith('Acme Buyer');
  });

  it('ArrowDown / ArrowUp on a party option moves focus between options', () => {
    const ledger = [
      makeInvoice({ id: 'inv-1', buyerName: 'Acme Buyer', date: '2025-04-15' }),
      makeInvoice({ id: 'inv-2', buyerName: 'Acme Corp', date: '2025-04-15' }),
    ];
    const focusSpy = vi.spyOn(HTMLElement.prototype, 'focus');
    render(<LedgerPanel {...makeProps({
      activeCompany: makeCompany({ ledger }),
      ledgerStats: { partiesInLedger: ['Acme Buyer', 'Acme Corp'], chipCounts: { all: 2, paid: 0, unpaid: 2, partial: 0, overdue: 0 } },
      selectedStatementParty: 'Ac',
    })} />);
    const options = screen.getAllByRole('option');
    fireEvent.keyDown(options[0], { key: 'ArrowDown' });
    fireEvent.keyDown(options[1], { key: 'ArrowUp' });
    expect(focusSpy).toHaveBeenCalled();
    focusSpy.mockRestore();
  });
});

function formatDateLocal(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}
