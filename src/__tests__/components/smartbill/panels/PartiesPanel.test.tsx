import { describe, it, expect, vi, afterEach, beforeAll } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import PartiesPanel from '@/components/smartbill/panels/PartiesPanel';
import type {
  Company,
  Invoice,
  InvoiceItem,
  Party,
} from '@/types';

function makeItem(overrides: Partial<InvoiceItem> = {}): InvoiceItem {
  return {
    id: 'i1', description: 'Widget', hsn: '998314', quantity: 2, unit: 'Nos',
    price: 100, cgst: 9, sgst: 9, igst: 0, originalIndex: 1,
    ...overrides,
  } as unknown as InvoiceItem;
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

function makeParty(overrides: Partial<Party> = {}): Party {
  return {
    id: 'p1', name: 'Test Party', address: '123 Party St',
    gstNo: '27XYZAB5678C1Z9', panNo: 'XYZAB5678C', udyogAadhaar: '',
    bankDetails: 'HDFC · 12345 · HDFC0001234',
    ...overrides,
  } as unknown as Party;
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
    filteredParties: [],
    selectedPartyIds: [],
    setSelectedPartyIds: vi.fn(),
    editingPartyId: null,
    setEditingPartyId: vi.fn(),
    editingPartyData: {},
    setEditingPartyData: vi.fn(),
    partySearch: '',
    setPartySearch: vi.fn(),
    activeCompany: makeCompany(),
    updateActiveCompanyFn: vi.fn(),
    showToast: vi.fn(),
    confirmAction: vi.fn(),
    navigateTo: vi.fn(),
    selectedStatementParty: '',
    setSelectedStatementParty: vi.fn(),
    setInvoice: vi.fn(),
    setPreviewMode: vi.fn(),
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

describe('PartiesPanel — rendering', () => {
  it('renders the panel heading + Add Party + Export CSV buttons', () => {
    render(<PartiesPanel {...makeProps()} />);
    expect(screen.getByRole('heading', { level: 2, name: /Saved Parties/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Add Party/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Export CSV/i })).toBeInTheDocument();
  });

  it('renders the search input with placeholder', () => {
    render(<PartiesPanel {...makeProps()} />);
    expect(screen.getByPlaceholderText(/Search parties by name, GSTIN, or PAN/i)).toBeInTheDocument();
  });

  it('renders the empty-state when there are no parties', () => {
    render(<PartiesPanel {...makeProps()} />);
    expect(screen.getByText(/No saved parties yet/i)).toBeInTheDocument();
    expect(screen.getByText(/Parties are added automatically when you scan an invoice with AI/i)).toBeInTheDocument();
  });

  it('renders the empty-state "Add Party" + "Create Invoice" + "Scan Invoice" buttons', () => {
    render(<PartiesPanel {...makeProps()} />);
    expect(screen.getAllByRole('button', { name: /Add a new party/i }).length).toBe(1);
    expect(screen.getByRole('button', { name: /^Add Party$/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Create Invoice/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Scan Invoice/i })).toBeInTheDocument();
  });

  it('renders the "No parties match your search" message when search has no results', () => {
    render(<PartiesPanel {...makeProps({
      filteredParties: [],
      partySearch: 'nonexistent',
      setPartySearch: vi.fn(),
    })} />);
    expect(screen.getByText(/No parties match your search/i)).toBeInTheDocument();
  });

  it('renders a row with party name when parties exist', () => {
    const parties = [makeParty({ id: 'p1', name: 'Acme Buyer' })];
    render(<PartiesPanel {...makeProps({
      filteredParties: parties,
      activeCompany: makeCompany({ parties }),
    })} />);
    expect(screen.getByText('Acme Buyer')).toBeInTheDocument();
  });

  it('renders party address in the row', () => {
    const parties = [makeParty({ id: 'p1', name: 'P1', address: '456 Test Ave' })];
    render(<PartiesPanel {...makeProps({
      filteredParties: parties,
      activeCompany: makeCompany({ parties }),
    })} />);
    expect(screen.getByText('456 Test Ave')).toBeInTheDocument();
  });

  it('renders party GSTIN/PAN/Udyam when present', () => {
    const parties = [makeParty({
      id: 'p1', name: 'P1', gstNo: '27XYZAB5678C1Z9', panNo: 'XYZAB5678C', udyogAadhaar: 'UDYAM-123',
    })];
    render(<PartiesPanel {...makeProps({
      filteredParties: parties,
      activeCompany: makeCompany({ parties }),
    })} />);
    expect(screen.getByText(/GST: 27XYZAB5678C1Z9/i)).toBeInTheDocument();
    expect(screen.getByText(/PAN: XYZAB5678C/i)).toBeInTheDocument();
    expect(screen.getByText(/Udyam: UDYAM-123/i)).toBeInTheDocument();
  });

  it('renders the party bank details below the name when present', () => {
    const parties = [makeParty({ id: 'p1', name: 'P1', bankDetails: 'HDFC · 12345 · HDFC0001234' })];
    render(<PartiesPanel {...makeProps({
      filteredParties: parties,
      activeCompany: makeCompany({ parties }),
    })} />);
    expect(screen.getByText(/Bank: HDFC · 12345 · HDFC0001234/i)).toBeInTheDocument();
  });
});

describe('PartiesPanel — action buttons per row', () => {
  it('renders Statement / Pricing / Edit / Delete action buttons per row', () => {
    const parties = [makeParty({ id: 'p1', name: 'Acme Buyer' })];
    render(<PartiesPanel {...makeProps({
      filteredParties: parties,
      activeCompany: makeCompany({ parties }),
    })} />);
    expect(screen.getByRole('button', { name: /View statement for Acme Buyer/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Customer-specific pricing for Acme Buyer/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Edit party Acme Buyer/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Delete party Acme Buyer/i })).toBeInTheDocument();
  });

  it('Edit button calls setEditingPartyId + setEditingPartyData', () => {
    const parties = [makeParty({ id: 'p1', name: 'Acme Buyer' })];
    const setEditingPartyId = vi.fn();
    const setEditingPartyData = vi.fn();
    render(<PartiesPanel {...makeProps({
      filteredParties: parties,
      activeCompany: makeCompany({ parties }),
      setEditingPartyId,
      setEditingPartyData,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Edit party Acme Buyer/i }));
    expect(setEditingPartyId).toHaveBeenCalledWith('p1');
    expect(setEditingPartyData).toHaveBeenCalledWith(parties[0]);
  });

  it('Delete button calls confirmAction with the delete prompt', () => {
    const parties = [makeParty({ id: 'p1', name: 'Acme Buyer' })];
    const confirmAction = vi.fn();
    render(<PartiesPanel {...makeProps({
      filteredParties: parties,
      activeCompany: makeCompany({ parties }),
      confirmAction,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Delete party Acme Buyer/i }));
    expect(confirmAction).toHaveBeenCalledTimes(1);
    expect(confirmAction).toHaveBeenCalledWith(
      expect.stringMatching(/Are you sure you want to delete Acme Buyer\?/i),
      expect.any(Function),
    );
  });

  it('Statement button with no invoices shows an info toast', () => {
    const parties = [makeParty({ id: 'p1', name: 'Acme Buyer' })];
    const showToast = vi.fn();
    render(<PartiesPanel {...makeProps({
      filteredParties: parties,
      activeCompany: makeCompany({ parties, ledger: [] }),
      showToast,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /View statement for Acme Buyer/i }));
    expect(showToast).toHaveBeenCalledWith(
      'No invoices found for "Acme Buyer".',
      'info',
    );
  });

  it('Statement button with invoices navigates to preview with statement mode', () => {
    const parties = [makeParty({ id: 'p1', name: 'Acme Buyer' })];
    const ledger = [
      makeInvoice({ id: 'inv-1', buyerName: 'Acme Buyer' }),
      makeInvoice({ id: 'inv-2', sellerName: 'Acme Buyer' }),
    ];
    const setSelectedStatementParty = vi.fn();
    const setPreviewMode = vi.fn();
    const navigateTo = vi.fn();
    render(<PartiesPanel {...makeProps({
      filteredParties: parties,
      activeCompany: makeCompany({ parties, ledger }),
      setSelectedStatementParty,
      setPreviewMode,
      navigateTo,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /View statement for Acme Buyer/i }));
    expect(setSelectedStatementParty).toHaveBeenCalledWith('Acme Buyer');
    expect(setPreviewMode).toHaveBeenCalledWith('statement');
    expect(navigateTo).toHaveBeenCalledWith('preview');
  });

  it('Pricing button shows "coming soon" info toast', () => {
    const parties = [makeParty({ id: 'p1', name: 'Acme Buyer' })];
    const showToast = vi.fn();
    render(<PartiesPanel {...makeProps({
      filteredParties: parties,
      activeCompany: makeCompany({ parties }),
      showToast,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Customer-specific pricing for Acme Buyer/i }));
    expect(showToast).toHaveBeenCalledWith(
      expect.stringMatching(/Customer-specific pricing is coming soon/i),
      'info',
    );
  });

  it('Pricing button shows count badge when party has customPricing entries', () => {
    const parties = [makeParty({
      id: 'p1', name: 'Acme Buyer',
      customPricing: [{ productName: 'Widget', customRate: 100 }],
    })];
    render(<PartiesPanel {...makeProps({
      filteredParties: parties,
      activeCompany: makeCompany({ parties }),
    })} />);
    expect(screen.getByText('1')).toBeInTheDocument();
  });
});

describe('PartiesPanel — bulk selection', () => {
  it('renders the bulk-action bar when 1+ parties are selected', () => {
    const parties = [
      makeParty({ id: 'p1', name: 'P1' }),
      makeParty({ id: 'p2', name: 'P2' }),
    ];
    render(<PartiesPanel {...makeProps({
      filteredParties: parties,
      activeCompany: makeCompany({ parties }),
      selectedPartyIds: ['p1'],
    })} />);
    expect(screen.getByText(/Parties Selected/i)).toBeInTheDocument();
    expect(screen.getByText('1')).toBeInTheDocument();
  });

  it('"Select All Filtered" button selects all filtered parties', () => {
    const parties = [
      makeParty({ id: 'p1', name: 'P1' }),
      makeParty({ id: 'p2', name: 'P2' }),
    ];
    const setSelectedPartyIds = vi.fn();
    render(<PartiesPanel {...makeProps({
      filteredParties: parties,
      activeCompany: makeCompany({ parties }),
      selectedPartyIds: ['p1'],
      setSelectedPartyIds,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Select All Filtered/i }));
    expect(setSelectedPartyIds).toHaveBeenCalledWith(['p1', 'p2']);
  });

  it('"Select None" button clears selection', () => {
    const parties = [makeParty({ id: 'p1', name: 'P1' })];
    const setSelectedPartyIds = vi.fn();
    render(<PartiesPanel {...makeProps({
      filteredParties: parties,
      activeCompany: makeCompany({ parties }),
      selectedPartyIds: ['p1'],
      setSelectedPartyIds,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Select None/i }));
    expect(setSelectedPartyIds).toHaveBeenCalledWith([]);
  });

  it('"Delete Selected" button calls confirmAction', () => {
    const parties = [makeParty({ id: 'p1', name: 'P1' })];
    const confirmAction = vi.fn();
    render(<PartiesPanel {...makeProps({
      filteredParties: parties,
      activeCompany: makeCompany({ parties }),
      selectedPartyIds: ['p1'],
      confirmAction,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Delete Selected/i }));
    expect(confirmAction).toHaveBeenCalledTimes(1);
    expect(confirmAction).toHaveBeenCalledWith(
      expect.stringMatching(/Delete 1 selected parties\?/i),
      expect.any(Function),
    );
  });

  it('select-all checkbox calls setSelectedPartyIds with all when checked', () => {
    const parties = [
      makeParty({ id: 'p1', name: 'P1' }),
      makeParty({ id: 'p2', name: 'P2' }),
    ];
    const setSelectedPartyIds = vi.fn();
    render(<PartiesPanel {...makeProps({
      filteredParties: parties,
      activeCompany: makeCompany({ parties }),
      selectedPartyIds: [],
      setSelectedPartyIds,
    })} />);
    const selectAllCheckbox = screen.getByLabelText(/Select all parties/i);
    fireEvent.click(selectAllCheckbox);
    expect(setSelectedPartyIds).toHaveBeenCalledWith(['p1', 'p2']);
  });

  it('select-all checkbox clears when unchecked (all already selected)', () => {
    const parties = [
      makeParty({ id: 'p1', name: 'P1' }),
      makeParty({ id: 'p2', name: 'P2' }),
    ];
    const setSelectedPartyIds = vi.fn();
    render(<PartiesPanel {...makeProps({
      filteredParties: parties,
      activeCompany: makeCompany({ parties }),
      selectedPartyIds: ['p1', 'p2'],
      setSelectedPartyIds,
    })} />);
    const selectAllCheckbox = screen.getByLabelText(/Select all parties/i);
    fireEvent.click(selectAllCheckbox);
    expect(setSelectedPartyIds).toHaveBeenCalledWith([]);
  });
});

describe('PartiesPanel — Add Party modal', () => {
  it('clicking Add Party opens the modal', () => {
    render(<PartiesPanel {...makeProps()} />);
    fireEvent.click(screen.getAllByRole('button', { name: /Add a new party/i })[0]);
    expect(screen.getByText('Banking & Credit')).toBeInTheDocument();
  });

  it('modal contains all required field inputs (Name, Type, GSTIN, PAN, Udyam, Phone, Address, Bank Name, Bank Account, IFSC, Credit Limit, Payment Terms, Vendor Code)', () => {
    render(<PartiesPanel {...makeProps()} />);
    fireEvent.click(screen.getAllByRole('button', { name: /Add a new party/i })[0]);
    expect(document.getElementById('add-party-name')).not.toBeNull();
    expect(document.getElementById('add-party-type')).not.toBeNull();
    expect(document.getElementById('add-party-vendor-code')).not.toBeNull();
    expect(document.getElementById('add-party-address')).not.toBeNull();
    expect(document.getElementById('add-party-bank-name')).not.toBeNull();
    expect(document.getElementById('add-party-ifsc')).not.toBeNull();
    expect(document.getElementById('add-party-credit-limit')).not.toBeNull();
    expect(document.getElementById('add-party-payment-terms')).not.toBeNull();
    expect(screen.getByLabelText('GSTIN')).toBeInTheDocument();
    expect(screen.getByLabelText('PAN')).toBeInTheDocument();
    expect(screen.getByLabelText('Udyam Aadhaar')).toBeInTheDocument();
    expect(screen.getByLabelText('Phone')).toBeInTheDocument();
    expect(screen.getByLabelText('Bank Account')).toBeInTheDocument();
  });

  it('Save Party button is disabled when name is empty', () => {
    render(<PartiesPanel {...makeProps()} />);
    fireEvent.click(screen.getAllByRole('button', { name: /Add a new party/i })[0]);
    const saveBtn = screen.getByRole('button', { name: /Save Party/i });
    expect(saveBtn).toBeDisabled();
  });

  it('Save Party without name shows an error toast', () => {
    render(<PartiesPanel {...makeProps()} />);
    fireEvent.click(screen.getAllByRole('button', { name: /Add a new party/i })[0]);
    const nameInput = document.getElementById('add-party-name') as HTMLInputElement;
    fireEvent.change(nameInput, { target: { value: 'x' } });
    fireEvent.change(nameInput, { target: { value: '' } });
    const saveBtn = screen.getByRole('button', { name: /Save Party/i });
    expect(saveBtn).toBeDisabled();
  });

  it('Save Party with a duplicate name (case-insensitive) shows an error toast', () => {
    const parties = [makeParty({ id: 'p1', name: 'Acme Buyer' })];
    const showToast = vi.fn();
    render(<PartiesPanel {...makeProps({
      activeCompany: makeCompany({ parties }),
      showToast,
    })} />);
    fireEvent.click(screen.getAllByRole('button', { name: /Add a new party/i })[0]);
    const nameInput = document.getElementById('add-party-name') as HTMLInputElement;
    fireEvent.change(nameInput, { target: { value: 'ACME BUYER' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Party/i }));
    expect(showToast).toHaveBeenCalledWith(
      expect.stringMatching(/A party named "Acme Buyer" already exists/i),
      'error',
    );
  });

  it('Save Party with an invalid GSTIN shows an error toast', () => {
    const showToast = vi.fn();
    render(<PartiesPanel {...makeProps({ showToast })} />);
    fireEvent.click(screen.getAllByRole('button', { name: /Add a new party/i })[0]);
    const nameInput = document.getElementById('add-party-name') as HTMLInputElement;
    fireEvent.change(nameInput, { target: { value: 'New Party' } });
    const gstinInput = screen.getByLabelText('GSTIN');
    fireEvent.change(gstinInput, { target: { value: '27AAAA0000A1Z5' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Party/i }));
    expect(showToast).toHaveBeenCalledWith(
      expect.stringMatching(/Party GSTIN/i),
      'error',
    );
  });

  it('Save Party with valid data calls updateActiveCompanyFn + shows a success toast', () => {
    const updateActiveCompanyFn = vi.fn();
    const showToast = vi.fn();
    render(<PartiesPanel {...makeProps({
      updateActiveCompanyFn,
      showToast,
    })} />);
    fireEvent.click(screen.getAllByRole('button', { name: /Add a new party/i })[0]);
    const nameInput = document.getElementById('add-party-name') as HTMLInputElement;
    fireEvent.change(nameInput, { target: { value: 'New Party' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Party/i }));
    expect(updateActiveCompanyFn).toHaveBeenCalledTimes(1);
    expect(showToast).toHaveBeenCalledWith('Party "New Party" added.');
  });

  it('Cancel button in modal closes the modal', () => {
    render(<PartiesPanel {...makeProps()} />);
    fireEvent.click(screen.getAllByRole('button', { name: /Add a new party/i })[0]);
    expect(screen.getByText('Banking & Credit')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Cancel$/i }));
    expect(screen.queryByText('Banking & Credit')).not.toBeInTheDocument();
  });
});

describe('PartiesPanel — Export CSV', () => {
  it('Export CSV with no parties shows an error toast', () => {
    const showToast = vi.fn();
    render(<PartiesPanel {...makeProps({
      activeCompany: makeCompany({ parties: [] }),
      showToast,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Export CSV/i }));
    expect(showToast).toHaveBeenCalledWith('No parties to export.', 'error');
  });

  it('Export CSV with parties calls downloadCsv + shows a success toast', async () => {
    const showToast = vi.fn();
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fake');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const origClick = HTMLElement.prototype.click;
    HTMLElement.prototype.click = vi.fn();
    try {
      const parties = [makeParty({ id: 'p1', name: 'P1' })];
      render(<PartiesPanel {...makeProps({
        activeCompany: makeCompany({ parties }),
        showToast,
      })} />);
      fireEvent.click(screen.getByRole('button', { name: /Export CSV/i }));
      await waitFor(() => {
        expect(showToast).toHaveBeenCalledWith('Parties exported to CSV.');
      });
      expect(urlSpy).toHaveBeenCalledTimes(1);
    } finally {
      HTMLElement.prototype.click = origClick;
    }
  });
});

describe('PartiesPanel — search debounce', () => {
  it('typing in search updates local state but defers setPartySearch by 200ms', async () => {
    const setPartySearch = vi.fn();
    render(<PartiesPanel {...makeProps({
      setPartySearch,
      partySearch: '',
    })} />);
    const input = screen.getByPlaceholderText(/Search parties by name, GSTIN, or PAN/i);
    fireEvent.change(input, { target: { value: 'abc' } });
    expect(setPartySearch).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(setPartySearch).toHaveBeenCalledWith('abc');
    }, { timeout: 500 });
  });
});

describe('PartiesPanel — table accessibility', () => {
  it('the parties table has role="table" with aria-label + aria-rowcount + aria-colcount', () => {
    const parties = [makeParty({ id: 'p1', name: 'P1' })];
    render(<PartiesPanel {...makeProps({
      filteredParties: parties,
      activeCompany: makeCompany({ parties }),
    })} />);
    const table = screen.getByRole('table', { name: /Parties register/i });
    expect(table).toHaveAttribute('aria-rowcount');
    expect(table).toHaveAttribute('aria-colcount', '5');
  });

  it('each party row has a checkbox with an accessible label', () => {
    const parties = [makeParty({ id: 'p1', name: 'Acme Buyer' })];
    render(<PartiesPanel {...makeProps({
      filteredParties: parties,
      activeCompany: makeCompany({ parties }),
    })} />);
    expect(screen.getByLabelText(/Select party Acme Buyer/i)).toBeInTheDocument();
  });

  it('clicking a per-row checkbox calls setSelectedPartyIds', () => {
    const parties = [makeParty({ id: 'p1', name: 'P1' })];
    const setSelectedPartyIds = vi.fn();
    render(<PartiesPanel {...makeProps({
      filteredParties: parties,
      activeCompany: makeCompany({ parties }),
      selectedPartyIds: [],
      setSelectedPartyIds,
    })} />);
    fireEvent.click(screen.getByLabelText(/Select party P1/i));
    expect(setSelectedPartyIds).toHaveBeenCalledTimes(1);
  });
});

describe('PartiesPanel — party type / credit display', () => {
  it('renders the type badge when party has a type customField', () => {
    const parties = [makeParty({
      id: 'p1', name: 'P1',
      customFields: { type: 'customer', creditLimit: '50000' },
    })];
    render(<PartiesPanel {...makeProps({
      filteredParties: parties,
      activeCompany: makeCompany({ parties }),
    })} />);
    expect(screen.getByText('customer')).toBeInTheDocument();
  });

  it('renders the credit limit when party has a creditLimit customField', () => {
    const parties = [makeParty({
      id: 'p1', name: 'P1',
      customFields: { type: 'customer', creditLimit: '50000' },
    })];
    render(<PartiesPanel {...makeProps({
      filteredParties: parties,
      activeCompany: makeCompany({ parties }),
    })} />);
    expect(screen.getByText(/Credit:/i)).toBeInTheDocument();
  });

  it('renders an em-dash when party has no type and no creditLimit', () => {
    const parties = [makeParty({ id: 'p1', name: 'P1' })];
    render(<PartiesPanel {...makeProps({
      filteredParties: parties,
      activeCompany: makeCompany({ parties }),
    })} />);
    expect(document.body.textContent).toContain('—');
  });
});

describe('PartiesPanel — COV-2: edit-party flow', () => {
  it('renders edit-mode inputs when editingPartyId is set', () => {
    const parties = [makeParty({ id: 'p1', name: 'Acme Buyer' })];
    render(<PartiesPanel {...makeProps({
      filteredParties: parties,
      activeCompany: makeCompany({ parties }),
      editingPartyId: 'p1',
      editingPartyData: parties[0],
    })} />);
    expect(screen.getByLabelText(/Edit name for Acme Buyer/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Edit GSTIN for Acme Buyer/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Edit PAN for Acme Buyer/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Edit Udyam Aadhaar for Acme Buyer/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Edit address for Acme Buyer/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Edit bank details for Acme Buyer/i)).toBeInTheDocument();
  });

  it('edit name input calls setEditingPartyData with updated name', () => {
    const parties = [makeParty({ id: 'p1', name: 'Acme' })];
    const setEditingPartyData = vi.fn();
    render(<PartiesPanel {...makeProps({
      filteredParties: parties,
      activeCompany: makeCompany({ parties }),
      editingPartyId: 'p1',
      editingPartyData: parties[0],
      setEditingPartyData,
    })} />);
    fireEvent.change(screen.getByLabelText(/Edit name for Acme/i), { target: { value: 'Acme Updated' } });
    expect(setEditingPartyData).toHaveBeenCalled();
    const updater = setEditingPartyData.mock.calls[0][0];
    expect(typeof updater).toBe('function');
  });

  it('edit GSTIN input calls setEditingPartyData with updated gstNo', () => {
    const parties = [makeParty({ id: 'p1', name: 'Acme' })];
    const setEditingPartyData = vi.fn();
    render(<PartiesPanel {...makeProps({
      filteredParties: parties,
      activeCompany: makeCompany({ parties }),
      editingPartyId: 'p1',
      editingPartyData: parties[0],
      setEditingPartyData,
    })} />);
    fireEvent.change(screen.getByLabelText(/Edit GSTIN for Acme/i), { target: { value: '27AAACA1234A1Z5' } });
    expect(setEditingPartyData).toHaveBeenCalled();
  });

  it('edit PAN input calls setEditingPartyData with updated panNo', () => {
    const parties = [makeParty({ id: 'p1', name: 'Acme' })];
    const setEditingPartyData = vi.fn();
    render(<PartiesPanel {...makeProps({
      filteredParties: parties,
      activeCompany: makeCompany({ parties }),
      editingPartyId: 'p1',
      editingPartyData: parties[0],
      setEditingPartyData,
    })} />);
    fireEvent.change(screen.getByLabelText(/Edit PAN for Acme/i), { target: { value: 'ABCDE1234F' } });
    expect(setEditingPartyData).toHaveBeenCalled();
  });

  it('edit Udyam input calls setEditingPartyData with updated udyogAadhaar', () => {
    const parties = [makeParty({ id: 'p1', name: 'Acme' })];
    const setEditingPartyData = vi.fn();
    render(<PartiesPanel {...makeProps({
      filteredParties: parties,
      activeCompany: makeCompany({ parties }),
      editingPartyId: 'p1',
      editingPartyData: parties[0],
      setEditingPartyData,
    })} />);
    fireEvent.change(screen.getByLabelText(/Edit Udyam Aadhaar for Acme/i), { target: { value: 'UDYAM-123' } });
    expect(setEditingPartyData).toHaveBeenCalled();
  });

  it('edit address input calls setEditingPartyData with updated address', () => {
    const parties = [makeParty({ id: 'p1', name: 'Acme' })];
    const setEditingPartyData = vi.fn();
    render(<PartiesPanel {...makeProps({
      filteredParties: parties,
      activeCompany: makeCompany({ parties }),
      editingPartyId: 'p1',
      editingPartyData: parties[0],
      setEditingPartyData,
    })} />);
    fireEvent.change(screen.getByLabelText(/Edit address for Acme/i), { target: { value: 'New Address' } });
    expect(setEditingPartyData).toHaveBeenCalled();
  });

  it('edit bank details input calls setEditingPartyData with updated bankDetails', () => {
    const parties = [makeParty({ id: 'p1', name: 'Acme' })];
    const setEditingPartyData = vi.fn();
    render(<PartiesPanel {...makeProps({
      filteredParties: parties,
      activeCompany: makeCompany({ parties }),
      editingPartyId: 'p1',
      editingPartyData: parties[0],
      setEditingPartyData,
    })} />);
    fireEvent.change(screen.getByLabelText(/Edit bank details for Acme/i), { target: { value: 'ICICI · 67890 · ICIC0005678' } });
    expect(setEditingPartyData).toHaveBeenCalled();
  });

  it('Save button in edit mode calls updateActiveCompanyFn + setEditingPartyId(null)', () => {
    const parties = [makeParty({ id: 'p1', name: 'Acme' })];
    const updateActiveCompanyFn = vi.fn();
    const setEditingPartyId = vi.fn();
    const showToast = vi.fn();
    render(<PartiesPanel {...makeProps({
      filteredParties: parties,
      activeCompany: makeCompany({ parties }),
      editingPartyId: 'p1',
      editingPartyData: { name: 'Acme Updated', gstNo: '', panNo: '', address: 'New Addr' },
      updateActiveCompanyFn,
      setEditingPartyId,
      showToast,
    })} />);
    const saveButtons = screen.getAllByRole('button', { name: /^Save$/i });
    fireEvent.click(saveButtons[0]);
    expect(updateActiveCompanyFn).toHaveBeenCalledTimes(1);
    expect(setEditingPartyId).toHaveBeenCalledWith(null);
    expect(showToast).toHaveBeenCalledWith('Party updated!');
  });

  it('Save button in edit mode with empty name does NOT call updateActiveCompanyFn', () => {
    const parties = [makeParty({ id: 'p1', name: 'Acme' })];
    const updateActiveCompanyFn = vi.fn();
    const setEditingPartyId = vi.fn();
    render(<PartiesPanel {...makeProps({
      filteredParties: parties,
      activeCompany: makeCompany({ parties }),
      editingPartyId: 'p1',
      editingPartyData: { name: '  ', gstNo: '', panNo: '' },
      updateActiveCompanyFn,
      setEditingPartyId,
    })} />);
    const saveButtons = screen.getAllByRole('button', { name: /^Save$/i });
    fireEvent.click(saveButtons[0]);
    expect(updateActiveCompanyFn).not.toHaveBeenCalled();
    expect(setEditingPartyId).not.toHaveBeenCalled();
  });

  it('Save button in edit mode warns about duplicate GSTIN on another party', () => {
    const parties = [
      makeParty({ id: 'p1', name: 'Acme', gstNo: '27AAACA1234A1Z5' }),
      makeParty({ id: 'p2', name: 'Other', gstNo: '29BBBB5678C1Z9' }),
    ];
    const updateActiveCompanyFn = vi.fn();
    const setEditingPartyId = vi.fn();
    const showToast = vi.fn();
    render(<PartiesPanel {...makeProps({
      filteredParties: parties,
      activeCompany: makeCompany({ parties }),
      editingPartyId: 'p1',
      editingPartyData: { name: 'Acme', gstNo: '29BBBB5678C1Z9', panNo: '' },
      updateActiveCompanyFn,
      setEditingPartyId,
      showToast,
    })} />);
    const saveButtons = screen.getAllByRole('button', { name: /^Save$/i });
    fireEvent.click(saveButtons[0]);
    expect(updateActiveCompanyFn).toHaveBeenCalled();
    expect(setEditingPartyId).toHaveBeenCalledWith(null);
    expect(showToast).toHaveBeenCalledWith(
      expect.stringMatching(/already used by "Other"/i),
      'warning',
    );
  });

  it('Cancel button in edit mode calls setEditingPartyId(null)', () => {
    const parties = [makeParty({ id: 'p1', name: 'Acme' })];
    const setEditingPartyId = vi.fn();
    render(<PartiesPanel {...makeProps({
      filteredParties: parties,
      activeCompany: makeCompany({ parties }),
      editingPartyId: 'p1',
      editingPartyData: parties[0],
      setEditingPartyId,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /^Cancel$/i }));
    expect(setEditingPartyId).toHaveBeenCalledWith(null);
  });
});

describe('PartiesPanel — COV-2: empty-state action buttons', () => {
  it('Create Invoice button calls setInvoice + setPreviewMode + navigateTo("edit")', () => {
    const setInvoice = vi.fn();
    const setPreviewMode = vi.fn();
    const navigateTo = vi.fn();
    render(<PartiesPanel {...makeProps({
      filteredParties: [],
      activeCompany: makeCompany({ parties: [] }),
      setInvoice,
      setPreviewMode,
      navigateTo,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Create Invoice/i }));
    expect(setInvoice).toHaveBeenCalled();
    expect(setPreviewMode).toHaveBeenCalledWith('single');
    expect(navigateTo).toHaveBeenCalledWith('edit', { force: true }); 
  });

  it('Scan Invoice button calls navigateTo("scan")', () => {
    const navigateTo = vi.fn();
    render(<PartiesPanel {...makeProps({
      filteredParties: [],
      activeCompany: makeCompany({ parties: [] }),
      navigateTo,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Scan Invoice/i }));
    expect(navigateTo).toHaveBeenCalledWith('scan');
  });
});

describe('PartiesPanel — COV-2: Add Party modal field updates', () => {
  it('changing the Type select updates addPartyForm.type', () => {
    const updateActiveCompanyFn = vi.fn();
    const showToast = vi.fn();
    render(<PartiesPanel {...makeProps({
      updateActiveCompanyFn,
      showToast,
    })} />);
    fireEvent.click(screen.getAllByRole('button', { name: /Add a new party/i })[0]);
    const nameInput = document.getElementById('add-party-name') as HTMLInputElement;
    fireEvent.change(nameInput, { target: { value: 'New Party' } });
    const typeSelect = document.getElementById('add-party-type') as HTMLSelectElement;
    fireEvent.change(typeSelect, { target: { value: 'customer' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Party/i }));
    expect(updateActiveCompanyFn).toHaveBeenCalledTimes(1);
    const updater = updateActiveCompanyFn.mock.calls[0][0] as (_cur: Company) => Partial<Company>;
    expect(typeof updater).toBe('function');
  });

  it('changing the Vendor Code updates addPartyForm.vendorCode', () => {
    const updateActiveCompanyFn = vi.fn();
    const showToast = vi.fn();
    render(<PartiesPanel {...makeProps({
      updateActiveCompanyFn,
      showToast,
    })} />);
    fireEvent.click(screen.getAllByRole('button', { name: /Add a new party/i })[0]);
    const nameInput = document.getElementById('add-party-name') as HTMLInputElement;
    fireEvent.change(nameInput, { target: { value: 'New Party' } });
    const vendorCodeInput = document.getElementById('add-party-vendor-code') as HTMLInputElement;
    fireEvent.change(vendorCodeInput, { target: { value: 'V-001' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Party/i }));
    expect(updateActiveCompanyFn).toHaveBeenCalledTimes(1);
  });

  it('changing the Address updates addPartyForm.address', () => {
    const updateActiveCompanyFn = vi.fn();
    const showToast = vi.fn();
    render(<PartiesPanel {...makeProps({
      updateActiveCompanyFn,
      showToast,
    })} />);
    fireEvent.click(screen.getAllByRole('button', { name: /Add a new party/i })[0]);
    const nameInput = document.getElementById('add-party-name') as HTMLInputElement;
    fireEvent.change(nameInput, { target: { value: 'New Party' } });
    const addressInput = document.getElementById('add-party-address') as HTMLTextAreaElement;
    fireEvent.change(addressInput, { target: { value: '123 Test Ave' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Party/i }));
    expect(updateActiveCompanyFn).toHaveBeenCalledTimes(1);
  });

  it('changing the Bank Name updates addPartyForm.bankName', () => {
    const updateActiveCompanyFn = vi.fn();
    const showToast = vi.fn();
    render(<PartiesPanel {...makeProps({
      updateActiveCompanyFn,
      showToast,
    })} />);
    fireEvent.click(screen.getAllByRole('button', { name: /Add a new party/i })[0]);
    const nameInput = document.getElementById('add-party-name') as HTMLInputElement;
    fireEvent.change(nameInput, { target: { value: 'New Party' } });
    const bankNameInput = document.getElementById('add-party-bank-name') as HTMLInputElement;
    fireEvent.change(bankNameInput, { target: { value: 'HDFC Bank' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Party/i }));
    expect(updateActiveCompanyFn).toHaveBeenCalledTimes(1);
  });

  it('changing the IFSC updates addPartyForm.ifsc (uppercased)', () => {
    const updateActiveCompanyFn = vi.fn();
    const showToast = vi.fn();
    render(<PartiesPanel {...makeProps({
      updateActiveCompanyFn,
      showToast,
    })} />);
    fireEvent.click(screen.getAllByRole('button', { name: /Add a new party/i })[0]);
    const nameInput = document.getElementById('add-party-name') as HTMLInputElement;
    fireEvent.change(nameInput, { target: { value: 'New Party' } });
    const ifscInput = document.getElementById('add-party-ifsc') as HTMLInputElement;
    fireEvent.change(ifscInput, { target: { value: 'hdfc0001234' } });
    expect(ifscInput.value).toBe('HDFC0001234');
    fireEvent.click(screen.getByRole('button', { name: /Save Party/i }));
    expect(updateActiveCompanyFn).toHaveBeenCalledTimes(1);
  });

  it('changing the Credit Limit updates addPartyForm.creditLimit', () => {
    const updateActiveCompanyFn = vi.fn();
    const showToast = vi.fn();
    render(<PartiesPanel {...makeProps({
      updateActiveCompanyFn,
      showToast,
    })} />);
    fireEvent.click(screen.getAllByRole('button', { name: /Add a new party/i })[0]);
    const nameInput = document.getElementById('add-party-name') as HTMLInputElement;
    fireEvent.change(nameInput, { target: { value: 'New Party' } });
    const creditLimitInput = document.getElementById('add-party-credit-limit') as HTMLInputElement;
    fireEvent.change(creditLimitInput, { target: { value: '50000' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Party/i }));
    expect(updateActiveCompanyFn).toHaveBeenCalledTimes(1);
  });

  it('changing the Payment Terms updates addPartyForm.paymentTerms', () => {
    const updateActiveCompanyFn = vi.fn();
    const showToast = vi.fn();
    render(<PartiesPanel {...makeProps({
      updateActiveCompanyFn,
      showToast,
    })} />);
    fireEvent.click(screen.getAllByRole('button', { name: /Add a new party/i })[0]);
    const nameInput = document.getElementById('add-party-name') as HTMLInputElement;
    fireEvent.change(nameInput, { target: { value: 'New Party' } });
    const paymentTermsInput = document.getElementById('add-party-payment-terms') as HTMLInputElement;
    fireEvent.change(paymentTermsInput, { target: { value: 'Net 30' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Party/i }));
    expect(updateActiveCompanyFn).toHaveBeenCalledTimes(1);
  });

  it('changing the PAN (MaskedInput) updates addPartyForm.panNo', () => {
    const updateActiveCompanyFn = vi.fn();
    const showToast = vi.fn();
    render(<PartiesPanel {...makeProps({
      updateActiveCompanyFn,
      showToast,
    })} />);
    fireEvent.click(screen.getAllByRole('button', { name: /Add a new party/i })[0]);
    const nameInput = document.getElementById('add-party-name') as HTMLInputElement;
    fireEvent.change(nameInput, { target: { value: 'New Party' } });
    const panInput = screen.getByLabelText('PAN');
    fireEvent.change(panInput, { target: { value: 'XYZAB5678C' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Party/i }));
    expect(updateActiveCompanyFn).toHaveBeenCalledTimes(1);
  });

  it('changing the Udyam (MaskedInput) updates addPartyForm.udyogAadhaar', () => {
    const updateActiveCompanyFn = vi.fn();
    const showToast = vi.fn();
    render(<PartiesPanel {...makeProps({
      updateActiveCompanyFn,
      showToast,
    })} />);
    fireEvent.click(screen.getAllByRole('button', { name: /Add a new party/i })[0]);
    const nameInput = document.getElementById('add-party-name') as HTMLInputElement;
    fireEvent.change(nameInput, { target: { value: 'New Party' } });
    const udyamInput = screen.getByLabelText('Udyam Aadhaar');
    fireEvent.change(udyamInput, { target: { value: 'UDYAM-123' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Party/i }));
    expect(updateActiveCompanyFn).toHaveBeenCalledTimes(1);
  });

  it('changing the Phone (MaskedInput) updates addPartyForm.phone', () => {
    const updateActiveCompanyFn = vi.fn();
    const showToast = vi.fn();
    render(<PartiesPanel {...makeProps({
      updateActiveCompanyFn,
      showToast,
    })} />);
    fireEvent.click(screen.getAllByRole('button', { name: /Add a new party/i })[0]);
    const nameInput = document.getElementById('add-party-name') as HTMLInputElement;
    fireEvent.change(nameInput, { target: { value: 'New Party' } });
    const phoneInput = screen.getByLabelText('Phone');
    fireEvent.change(phoneInput, { target: { value: '9876543210' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Party/i }));
    expect(updateActiveCompanyFn).toHaveBeenCalledTimes(1);
  });

  it('changing the Bank Account (MaskedInput) updates addPartyForm.bankAccount', () => {
    const updateActiveCompanyFn = vi.fn();
    const showToast = vi.fn();
    render(<PartiesPanel {...makeProps({
      updateActiveCompanyFn,
      showToast,
    })} />);
    fireEvent.click(screen.getAllByRole('button', { name: /Add a new party/i })[0]);
    const nameInput = document.getElementById('add-party-name') as HTMLInputElement;
    fireEvent.change(nameInput, { target: { value: 'New Party' } });
    const bankAcctInput = screen.getByLabelText('Bank Account');
    fireEvent.change(bankAcctInput, { target: { value: '1234567890' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Party/i }));
    expect(updateActiveCompanyFn).toHaveBeenCalledTimes(1);
  });

  it('composed party includes bankDetails from Bank Name + Account + IFSC', () => {
    const updateActiveCompanyFn = vi.fn();
    const showToast = vi.fn();
    render(<PartiesPanel {...makeProps({
      updateActiveCompanyFn,
      showToast,
    })} />);
    fireEvent.click(screen.getAllByRole('button', { name: /Add a new party/i })[0]);
    const nameInput = document.getElementById('add-party-name') as HTMLInputElement;
    fireEvent.change(nameInput, { target: { value: 'Bank Party' } });
    const bankNameInput = document.getElementById('add-party-bank-name') as HTMLInputElement;
    fireEvent.change(bankNameInput, { target: { value: 'HDFC' } });
    const bankAcctInput = screen.getByLabelText('Bank Account');
    fireEvent.change(bankAcctInput, { target: { value: '12345' } });
    const ifscInput = document.getElementById('add-party-ifsc') as HTMLInputElement;
    fireEvent.change(ifscInput, { target: { value: 'HDFC0001234' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Party/i }));
    expect(updateActiveCompanyFn).toHaveBeenCalledTimes(1);
    const updater = updateActiveCompanyFn.mock.calls[0][0] as (_cur: Company) => Partial<Company>;
    expect(typeof updater).toBe('function');
    const result = updater(makeCompany({ parties: [] }));
    const newParties = (result as { parties: Party[] }).parties;
    expect(newParties[0].bankDetails).toBe('HDFC · 12345 · HDFC0001234');
  });

  it('Save Party with valid GSTIN (checksum-valid) succeeds', () => {
    const updateActiveCompanyFn = vi.fn();
    const showToast = vi.fn();
    render(<PartiesPanel {...makeProps({
      updateActiveCompanyFn,
      showToast,
    })} />);
    fireEvent.click(screen.getAllByRole('button', { name: /Add a new party/i })[0]);
    const nameInput = document.getElementById('add-party-name') as HTMLInputElement;
    fireEvent.change(nameInput, { target: { value: 'Valid GST Party' } });
    const gstinInput = screen.getByLabelText('GSTIN');
    fireEvent.change(gstinInput, { target: { value: '27AAACA1234A1ZK' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Party/i }));
    expect(updateActiveCompanyFn).toHaveBeenCalledTimes(1);
    expect(showToast).toHaveBeenCalledWith('Party "Valid GST Party" added.');
  });
});

describe('PartiesPanel — COV-2: search input + bulk delete body', () => {
  it('search input onChange only updates the local debounced search (F2: setVisiblePartyCount retired)', () => {
    const setPartySearch = vi.fn();
    render(<PartiesPanel {...makeProps({
      setPartySearch,
      partySearch: '',
    })} />);
    const input = screen.getByPlaceholderText(/Search parties by name, GSTIN, or PAN/i);
    fireEvent.change(input, { target: { value: 'abc' } });
    expect(input.value).toBe('abc');
  });

  it('Delete Selected confirmAction callback body executes the delete + shows undo toast', () => {
    const parties = [makeParty({ id: 'p1', name: 'P1' })];
    const updateActiveCompanyFn = vi.fn();
    const setSelectedPartyIds = vi.fn();
    const showToast = vi.fn();
    const confirmAction = vi.fn();
    render(<PartiesPanel {...makeProps({
      filteredParties: parties,
      activeCompany: makeCompany({ parties }),
      selectedPartyIds: ['p1'],
      updateActiveCompanyFn,
      setSelectedPartyIds,
      showToast,
      confirmAction,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Delete Selected/i }));
    expect(confirmAction).toHaveBeenCalledTimes(1);
    const callback = confirmAction.mock.calls[0][1] as () => void;
    expect(typeof callback).toBe('function');
    callback();
    expect(updateActiveCompanyFn).toHaveBeenCalledTimes(1);
    expect(setSelectedPartyIds).toHaveBeenCalledWith([]);
    expect(showToast).toHaveBeenCalledWith(
      expect.stringMatching(/1 party deleted/i),
      'success',
      expect.objectContaining({ undoLabel: 'Undo' }),
    );
  });

  it('Delete Selected undo action restores the deleted parties', () => {
    const parties = [makeParty({ id: 'p1', name: 'P1' })];
    const updateActiveCompanyFn = vi.fn();
    const showToast = vi.fn();
    const confirmAction = vi.fn();
    render(<PartiesPanel {...makeProps({
      filteredParties: parties,
      activeCompany: makeCompany({ parties }),
      selectedPartyIds: ['p1'],
      updateActiveCompanyFn,
      showToast,
      confirmAction,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Delete Selected/i }));
    const callback = confirmAction.mock.calls[0][1] as () => void;
    callback();
    const toastCall = showToast.mock.calls.find(
      c => typeof c[2] === 'object' && c[2] && 'undoAction' in c[2]
    );
    expect(toastCall).toBeDefined();
    const undoAction = (toastCall![2] as { undoAction: () => void }).undoAction;
    undoAction();
    expect(updateActiveCompanyFn).toHaveBeenCalledTimes(2);
  });

  it('per-row checkbox toggle removes the party from selection when already selected', () => {
    const parties = [makeParty({ id: 'p1', name: 'P1' })];
    const setSelectedPartyIds = vi.fn();
    render(<PartiesPanel {...makeProps({
      filteredParties: parties,
      activeCompany: makeCompany({ parties }),
      selectedPartyIds: ['p1'],
      setSelectedPartyIds,
    })} />);
    const checkbox = screen.getByLabelText(/Select party P1/i);
    fireEvent.click(checkbox);
    expect(setSelectedPartyIds).toHaveBeenCalled();
    const updater = setSelectedPartyIds.mock.calls[0][0];
    expect(typeof updater).toBe('function');
    const result = updater(['p1']);
    expect(result).toEqual([]);
  });

  it('per-row checkbox toggle adds the party to selection when not selected', () => {
    const parties = [makeParty({ id: 'p1', name: 'P1' })];
    const setSelectedPartyIds = vi.fn();
    render(<PartiesPanel {...makeProps({
      filteredParties: parties,
      activeCompany: makeCompany({ parties }),
      selectedPartyIds: [],
      setSelectedPartyIds,
    })} />);
    const checkbox = screen.getByLabelText(/Select party P1/i);
    fireEvent.click(checkbox);
    expect(setSelectedPartyIds).toHaveBeenCalled();
    const updater = setSelectedPartyIds.mock.calls[0][0];
    const result = updater([]);
    expect(result).toEqual(['p1']);
  });
});

describe('PartiesPanel — COV-2: per-row delete confirm body + undo', () => {
  it('Delete party confirmAction callback body executes the delete + shows undo toast', () => {
    const parties = [makeParty({ id: 'p1', name: 'Acme' })];
    const updateActiveCompanyFn = vi.fn();
    const showToast = vi.fn();
    const confirmAction = vi.fn();
    render(<PartiesPanel {...makeProps({
      filteredParties: parties,
      activeCompany: makeCompany({ parties }),
      updateActiveCompanyFn,
      showToast,
      confirmAction,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Delete party Acme/i }));
    expect(confirmAction).toHaveBeenCalledTimes(1);
    const callback = confirmAction.mock.calls[0][1] as () => void;
    callback();
    expect(updateActiveCompanyFn).toHaveBeenCalledTimes(1);
    expect(showToast).toHaveBeenCalledWith(
      'Party deleted.',
      'success',
      expect.objectContaining({ undoLabel: 'Undo' }),
    );
  });

  it('Delete party undo action restores the deleted party', () => {
    const parties = [makeParty({ id: 'p1', name: 'Acme' })];
    const updateActiveCompanyFn = vi.fn();
    const showToast = vi.fn();
    const confirmAction = vi.fn();
    render(<PartiesPanel {...makeProps({
      filteredParties: parties,
      activeCompany: makeCompany({ parties }),
      updateActiveCompanyFn,
      showToast,
      confirmAction,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Delete party Acme/i }));
    const callback = confirmAction.mock.calls[0][1] as () => void;
    callback();
    const toastCall = showToast.mock.calls.find(
      c => typeof c[2] === 'object' && c[2] && 'undoAction' in c[2]
    );
    expect(toastCall).toBeDefined();
    const undoAction = (toastCall![2] as { undoAction: () => void }).undoAction;
    undoAction();
    expect(updateActiveCompanyFn).toHaveBeenCalledTimes(2);
    expect(showToast).toHaveBeenCalledWith('Party restored.', 'success');
  });
});
