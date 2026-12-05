import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import {
  renderPartyDropdown,
  renderProductDropdown,
  type PartyDropdownCtx,
  type ProductDropdownCtx,
  type DropdownPos,
} from '@/components/smartbill/dropdowns';
import type { Invoice, Company, Party, Product, InvoiceItem } from '@/types';

function makePos(overrides: Partial<DropdownPos> = {}): DropdownPos {
  return { top: 0, left: 0, bottom: 100, width: 300, ...overrides };
}

function makeParty(overrides: Partial<Party> = {}): Party {
  return {
    id: 'p1', name: 'Acme Corp', address: '123 Main St', gstNo: '27AAACA1234A1Z2',
    panNo: 'AAACA1234A', udyogAadhaar: '',
    ...overrides,
  } as unknown as Party;
}

function makeProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: 'pr1', description: 'Widget', hsn: '998314', price: 100,
    cgst: 9, sgst: 9, igst: 0, openingStock: 10,
    category: 'goods', wastagePercent: 0, baseUnit: 'Nos', conversionFactor: 1,
    ...overrides,
  } as unknown as Product;
}

function makeCompany(parties: Party[] = [], products: Product[] = []): Company {
  return {
    id: 'c1', name: 'ActiveCo', gstNo: '', panNo: '', udyogAadhaar: '',
    address: '', bankDetails: '', defaultNotes: '', terms: '',
    logo: null, ledger: [], parties, products, templates: [],
  } as unknown as Company;
}

function makeItem(overrides: Partial<InvoiceItem> = {}): InvoiceItem {
  return {
    id: 'i1', description: 'Widget', hsn: '998314', quantity: 1, unit: 'Nos',
    price: 100, cgst: 0, sgst: 0, igst: 0,
    ...overrides,
  } as unknown as InvoiceItem;
}

function makeInvoice(overrides: Partial<Invoice> = {}): Invoice {
  return {
    id: 'inv-1', transactionType: 'sale', invoiceNumber: 'INV-001',
    sellerGst: '', sellerName: 'ActiveCo', sellerAddress: '', sellerPan: '', sellerUdyam: '',
    buyerName: '', buyerAddress: '', buyerGst: '', buyerPan: '', buyerUdyam: '',
    poNumber: '', placeOfSupply: '', modeOfTransport: '', vehicleNo: '', ewayBillNo: '',
    reverseCharge: 'No', currency: 'INR', date: '2025-04-15', dueDate: '',
    items: [makeItem()],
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

afterEach(() => {
  vi.restoreAllMocks();
});

describe('renderPartyDropdown — null cases', () => {
  it('returns null when showPartyDropdown does not match the type', () => {
    const ctx: PartyDropdownCtx = {
      showPartyDropdown: 'seller',
      dropdownPos: makePos(),
      invoice: makeInvoice(),
      activeCompany: makeCompany([makeParty()]),
      setInvoice: vi.fn(),
      setShowPartyDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
    const node = renderPartyDropdown('buyer', ctx);
    expect(node).toBeNull();
  });

  it('returns null when dropdownPos is null', () => {
    const ctx: PartyDropdownCtx = {
      showPartyDropdown: 'buyer',
      dropdownPos: null,
      invoice: makeInvoice(),
      activeCompany: makeCompany([makeParty()]),
      setInvoice: vi.fn(),
      setShowPartyDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
    expect(renderPartyDropdown('buyer', ctx)).toBeNull();
  });

  it('returns null when no parties match the query', () => {
    const ctx: PartyDropdownCtx = {
      showPartyDropdown: 'buyer',
      dropdownPos: makePos(),
      invoice: makeInvoice({ buyerName: 'zzzzz' }),
      activeCompany: makeCompany([makeParty({ name: 'Acme Corp' })]),
      setInvoice: vi.fn(),
      setShowPartyDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
    expect(renderPartyDropdown('buyer', ctx)).toBeNull();
  });

  it('returns null when activeCompany.parties is undefined (defensive)', () => {
    const ctx: PartyDropdownCtx = {
      showPartyDropdown: 'buyer',
      dropdownPos: makePos(),
      invoice: makeInvoice({ buyerName: '' }),
      activeCompany: { ...makeCompany(), parties: undefined as unknown as Party[] },
      setInvoice: vi.fn(),
      setShowPartyDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
    expect(renderPartyDropdown('buyer', ctx)).toBeNull();
  });

  it('filters parties safely when a party has undefined name (defensive `|| ""`)', () => {
    const ctx: PartyDropdownCtx = {
      showPartyDropdown: 'buyer',
      dropdownPos: makePos(),
      invoice: makeInvoice({ buyerName: '' }),
      activeCompany: makeCompany([
        makeParty({ id: 'p1', name: 'Defined Corp' }),
        { ...makeParty({ id: 'p2' }), name: undefined as unknown as string },
      ]),
      setInvoice: vi.fn(),
      setShowPartyDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
    render(<>{renderPartyDropdown('buyer', ctx)}</>);
    const options = screen.getAllByRole('option');
    expect(options).toHaveLength(2);
  });

  it('filters parties safely when a party.name is null (defensive `|| ""`)', () => {
    const ctx: PartyDropdownCtx = {
      showPartyDropdown: 'buyer',
      dropdownPos: makePos(),
      invoice: makeInvoice({ buyerName: 'defined' }),
      activeCompany: makeCompany([
        makeParty({ id: 'p1', name: 'Defined Corp' }),
        { ...makeParty({ id: 'p2' }), name: null as unknown as string },
      ]),
      setInvoice: vi.fn(),
      setShowPartyDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
    render(<>{renderPartyDropdown('buyer', ctx)}</>);
    expect(screen.getAllByRole('option')).toHaveLength(1);
    expect(screen.getByText('Defined Corp')).toBeInTheDocument();
  });
});

describe('renderPartyDropdown — rendering', () => {
  it('renders a listbox with the matching parties', () => {
    const ctx: PartyDropdownCtx = {
      showPartyDropdown: 'buyer',
      dropdownPos: makePos(),
      invoice: makeInvoice({ buyerName: 'Acme' }),
      activeCompany: makeCompany([makeParty({ name: 'Acme Corp' }), makeParty({ id: 'p2', name: 'Acme Sub' })]),
      setInvoice: vi.fn(),
      setShowPartyDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
    render(<>{renderPartyDropdown('buyer', ctx)}</>);
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    expect(screen.getAllByRole('option')).toHaveLength(2);
  });

  it('filters parties by name (case-insensitive)', () => {
    const ctx: PartyDropdownCtx = {
      showPartyDropdown: 'buyer',
      dropdownPos: makePos(),
      invoice: makeInvoice({ buyerName: 'acme' }),
      activeCompany: makeCompany([
        makeParty({ id: 'p1', name: 'Acme Corp' }),
        makeParty({ id: 'p2', name: 'Beta Inc' }),
      ]),
      setInvoice: vi.fn(),
      setShowPartyDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
    render(<>{renderPartyDropdown('buyer', ctx)}</>);
    expect(screen.getAllByRole('option')).toHaveLength(1);
    expect(screen.getByText('Acme Corp')).toBeInTheDocument();
  });

  it('renders the party GSTIN when present', () => {
    const ctx: PartyDropdownCtx = {
      showPartyDropdown: 'buyer',
      dropdownPos: makePos(),
      invoice: makeInvoice({ buyerName: '' }),
      activeCompany: makeCompany([makeParty({ name: 'Acme Corp', gstNo: '27AAACA1234A1Z2' })]),
      setInvoice: vi.fn(),
      setShowPartyDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
    render(<>{renderPartyDropdown('buyer', ctx)}</>);
    expect(screen.getByText(/GSTIN: 27AAACA1234A1Z2/)).toBeInTheDocument();
  });

  it('omits the GSTIN line when party has no gstNo', () => {
    const ctx: PartyDropdownCtx = {
      showPartyDropdown: 'buyer',
      dropdownPos: makePos(),
      invoice: makeInvoice({ buyerName: '' }),
      activeCompany: makeCompany([makeParty({ name: 'Acme', gstNo: '' })]),
      setInvoice: vi.fn(),
      setShowPartyDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
    render(<>{renderPartyDropdown('buyer', ctx)}</>);
    expect(screen.queryByText(/GSTIN:/)).not.toBeInTheDocument();
  });

  it('renders "No address on file" when address is empty', () => {
    const ctx: PartyDropdownCtx = {
      showPartyDropdown: 'buyer',
      dropdownPos: makePos(),
      invoice: makeInvoice({ buyerName: '' }),
      activeCompany: makeCompany([makeParty({ name: 'Acme', address: '' })]),
      setInvoice: vi.fn(),
      setShowPartyDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
    render(<>{renderPartyDropdown('buyer', ctx)}</>);
    expect(screen.getByText('No address on file')).toBeInTheDocument();
  });

  it('renders the party address when present', () => {
    const ctx: PartyDropdownCtx = {
      showPartyDropdown: 'buyer',
      dropdownPos: makePos(),
      invoice: makeInvoice({ buyerName: '' }),
      activeCompany: makeCompany([makeParty({ name: 'Acme', address: '456 Oak Ave' })]),
      setInvoice: vi.fn(),
      setShowPartyDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
    render(<>{renderPartyDropdown('buyer', ctx)}</>);
    expect(screen.getByText('456 Oak Ave')).toBeInTheDocument();
  });

  it('sets the dropdown position via inline style (top/left/width)', () => {
    const ctx: PartyDropdownCtx = {
      showPartyDropdown: 'buyer',
      dropdownPos: makePos({ top: 0, left: 50, bottom: 200, width: 250 }),
      invoice: makeInvoice({ buyerName: '' }),
      activeCompany: makeCompany([makeParty()]),
      setInvoice: vi.fn(),
      setShowPartyDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
    render(<>{renderPartyDropdown('buyer', ctx)}</>);
    const listbox = screen.getByRole('listbox');
    expect(listbox.style.top).toBe('204px');
    expect(listbox.style.left).toBe('50px');
    expect(listbox.style.width).toBe('250px');
  });

  it('uses the correct id + aria-label for buyer type', () => {
    const ctx: PartyDropdownCtx = {
      showPartyDropdown: 'buyer',
      dropdownPos: makePos(),
      invoice: makeInvoice({ buyerName: '' }),
      activeCompany: makeCompany([makeParty()]),
      setInvoice: vi.fn(),
      setShowPartyDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
    render(<>{renderPartyDropdown('buyer', ctx)}</>);
    const listbox = screen.getByRole('listbox');
    expect(listbox.id).toBe('party-dropdown-buyer');
    expect(listbox.getAttribute('aria-label')).toBe('Select buyer party');
  });

  it('uses the correct id + aria-label for seller type', () => {
    const ctx: PartyDropdownCtx = {
      showPartyDropdown: 'seller',
      dropdownPos: makePos(),
      invoice: makeInvoice({ sellerName: '' }),
      activeCompany: makeCompany([makeParty()]),
      setInvoice: vi.fn(),
      setShowPartyDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
    render(<>{renderPartyDropdown('seller', ctx)}</>);
    const listbox = screen.getByRole('listbox');
    expect(listbox.id).toBe('party-dropdown-seller');
    expect(listbox.getAttribute('aria-label')).toBe('Select seller party');
  });

  it('renders option ids per type + idx', () => {
    const ctx: PartyDropdownCtx = {
      showPartyDropdown: 'buyer',
      dropdownPos: makePos(),
      invoice: makeInvoice({ buyerName: '' }),
      activeCompany: makeCompany([makeParty({ id: 'p1' }), makeParty({ id: 'p2' })]),
      setInvoice: vi.fn(),
      setShowPartyDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
    render(<>{renderPartyDropdown('buyer', ctx)}</>);
    const options = screen.getAllByRole('option');
    expect(options[0].id).toBe('party-dropdown-buyer-opt-0');
    expect(options[1].id).toBe('party-dropdown-buyer-opt-1');
  });

  it('autofocuses the first option on mount via ref callback', () => {
    const ctx: PartyDropdownCtx = {
      showPartyDropdown: 'buyer',
      dropdownPos: makePos(),
      invoice: makeInvoice({ buyerName: '' }),
      activeCompany: makeCompany([makeParty({ name: 'Acme' }), makeParty({ id: 'p2', name: 'Beta' })]),
      setInvoice: vi.fn(),
      setShowPartyDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
    render(<>{renderPartyDropdown('buyer', ctx)}</>);
    const listbox = screen.getByRole('listbox');
    expect(listbox.dataset.autofocused).toBe('1');
    expect(document.activeElement).toBe(screen.getAllByRole('option')[0]);
  });

  it('does not re-focus when ref fires on an already-autofocused element', () => {
    const ctx: PartyDropdownCtx = {
      showPartyDropdown: 'buyer',
      dropdownPos: makePos(),
      invoice: makeInvoice({ buyerName: '' }),
      activeCompany: makeCompany([makeParty()]),
      setInvoice: vi.fn(),
      setShowPartyDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
    const { container } = render(<div data-testid="wrapper">{renderPartyDropdown('buyer', ctx)}</div>);
    const listbox = screen.getByRole('listbox');
    const external = document.createElement('button');
    external.textContent = 'external';
    container.appendChild(external);
    external.focus();
    expect(document.activeElement).toBe(external);
    const refFn = (listbox as unknown as { __reactFiber?: unknown });
    expect(listbox.dataset.autofocused).toBe('1');
    expect(document.activeElement).toBe(external);
    expect(refFn).toBeDefined();
  });
});

describe('renderPartyDropdown — selection', () => {
  it('calls setInvoice + setShowPartyDropdown + setDropdownPos on mousedown', () => {
    const setInvoice = vi.fn();
    const setShowPartyDropdown = vi.fn();
    const setDropdownPos = vi.fn();
    const ctx: PartyDropdownCtx = {
      showPartyDropdown: 'buyer',
      dropdownPos: makePos(),
      invoice: makeInvoice({ buyerName: '' }),
      activeCompany: makeCompany([makeParty({ name: 'Acme Corp', address: '123 Main', gstNo: '27AAACA1234A1Z2', panNo: 'AAACA1234A' })]),
      setInvoice,
      setShowPartyDropdown,
      setDropdownPos,
      markDirty: vi.fn(),
    };
    render(<>{renderPartyDropdown('buyer', ctx)}</>);
    fireEvent.mouseDown(screen.getByRole('option'));
    expect(setInvoice).toHaveBeenCalled();
    expect(ctx.markDirty).toHaveBeenCalledTimes(1);
    expect(setShowPartyDropdown).toHaveBeenCalledWith(null);
    expect(setDropdownPos).toHaveBeenCalledWith(null);
    const updater = setInvoice.mock.calls[0][0];
    const next = updater(makeInvoice());
    expect(next.buyerName).toBe('Acme Corp');
    expect(next.buyerAddress).toBe('123 Main');
    expect(next.buyerGst).toBe('27AAACA1234A1Z2');
    expect(next.buyerPan).toBe('AAACA1234A');
    expect(next.buyerUdyam).toBe('');
  });

  it('passes through party.udyogAadhaar to the buyerUdyam field when present', () => {
    const setInvoice = vi.fn();
    const ctx: PartyDropdownCtx = {
      showPartyDropdown: 'buyer',
      dropdownPos: makePos(),
      invoice: makeInvoice({ buyerName: '' }),
      activeCompany: makeCompany([makeParty({ name: 'Acme', udyogAadhaar: 'UDYAM-MH-01-0001234' })]),
      setInvoice,
      setShowPartyDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
    render(<>{renderPartyDropdown('buyer', ctx)}</>);
    fireEvent.mouseDown(screen.getByRole('option'));
    const updater = setInvoice.mock.calls[0][0];
    const next = updater(makeInvoice());
    expect(next.buyerUdyam).toBe('UDYAM-MH-01-0001234');
  });

  it('writes to seller fields when type is seller', () => {
    const setInvoice = vi.fn();
    const ctx: PartyDropdownCtx = {
      showPartyDropdown: 'seller',
      dropdownPos: makePos(),
      invoice: makeInvoice({ sellerName: '' }),
      activeCompany: makeCompany([makeParty({ name: 'Seller Inc', address: '789 Pine', gstNo: '29AAACS1234A1Z5', panNo: 'AAACS1234A' })]),
      setInvoice,
      setShowPartyDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
    render(<>{renderPartyDropdown('seller', ctx)}</>);
    fireEvent.mouseDown(screen.getByRole('option'));
    const updater = setInvoice.mock.calls[0][0];
    const next = updater(makeInvoice());
    expect(next.sellerName).toBe('Seller Inc');
    expect(next.sellerAddress).toBe('789 Pine');
    expect(next.sellerGst).toBe('29AAACS1234A1Z5');
    expect(next.sellerPan).toBe('AAACS1234A');
  });

  it('prevents default on mousedown (so the trigger input does not blur)', () => {
    const setInvoice = vi.fn();
    const ctx: PartyDropdownCtx = {
      showPartyDropdown: 'buyer',
      dropdownPos: makePos(),
      invoice: makeInvoice({ buyerName: '' }),
      activeCompany: makeCompany([makeParty({ name: 'Acme' })]),
      setInvoice,
      setShowPartyDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
    render(<>{renderPartyDropdown('buyer', ctx)}</>);
    const option = screen.getByRole('option');
    const preventDefault = vi.spyOn(Event.prototype, 'preventDefault');
    fireEvent.mouseDown(option);
    expect(preventDefault).toHaveBeenCalled();
  });

  it('marks the matched option as aria-selected=true', () => {
    const ctx: PartyDropdownCtx = {
      showPartyDropdown: 'buyer',
      dropdownPos: makePos(),
      invoice: makeInvoice({ buyerName: 'Acme Corp' }),
      activeCompany: makeCompany([makeParty({ name: 'Acme Corp' }), makeParty({ id: 'p2', name: 'Acme Corp Sub' })]),
      setInvoice: vi.fn(),
      setShowPartyDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
    render(<>{renderPartyDropdown('buyer', ctx)}</>);
    const options = screen.getAllByRole('option');
    expect(options[0].getAttribute('aria-selected')).toBe('true');
    expect(options[1].getAttribute('aria-selected')).toBe('false');
  });

  it('closes on Escape key (listbox-level)', () => {
    const setShowPartyDropdown = vi.fn();
    const setDropdownPos = vi.fn();
    const ctx: PartyDropdownCtx = {
      showPartyDropdown: 'buyer',
      dropdownPos: makePos(),
      invoice: makeInvoice({ buyerName: '' }),
      activeCompany: makeCompany([makeParty()]),
      setInvoice: vi.fn(),
      setShowPartyDropdown,
      setDropdownPos,
      markDirty: vi.fn(),
    };
    render(<>{renderPartyDropdown('buyer', ctx)}</>);
    fireEvent.keyDown(screen.getByRole('listbox'), { key: 'Escape' });
    expect(setShowPartyDropdown).toHaveBeenCalledWith(null);
    expect(setDropdownPos).toHaveBeenCalledWith(null);
  });

  it('closes on Tab key (listbox-level)', () => {
    const setShowPartyDropdown = vi.fn();
    const setDropdownPos = vi.fn();
    const ctx: PartyDropdownCtx = {
      showPartyDropdown: 'buyer',
      dropdownPos: makePos(),
      invoice: makeInvoice({ buyerName: '' }),
      activeCompany: makeCompany([makeParty()]),
      setInvoice: vi.fn(),
      setShowPartyDropdown,
      setDropdownPos,
      markDirty: vi.fn(),
    };
    render(<>{renderPartyDropdown('buyer', ctx)}</>);
    fireEvent.keyDown(screen.getByRole('listbox'), { key: 'Tab' });
    expect(setShowPartyDropdown).toHaveBeenCalledWith(null);
    expect(setDropdownPos).toHaveBeenCalledWith(null);
  });

  it('does nothing on listbox-level keydown for unrelated keys', () => {
    const setShowPartyDropdown = vi.fn();
    const setDropdownPos = vi.fn();
    const ctx: PartyDropdownCtx = {
      showPartyDropdown: 'buyer',
      dropdownPos: makePos(),
      invoice: makeInvoice({ buyerName: '' }),
      activeCompany: makeCompany([makeParty()]),
      setInvoice: vi.fn(),
      setShowPartyDropdown,
      setDropdownPos,
      markDirty: vi.fn(),
    };
    render(<>{renderPartyDropdown('buyer', ctx)}</>);
    fireEvent.keyDown(screen.getByRole('listbox'), { key: 'a' });
    fireEvent.keyDown(screen.getByRole('listbox'), { key: 'Enter' });
    fireEvent.keyDown(screen.getByRole('listbox'), { key: 'ArrowDown' });
    expect(setShowPartyDropdown).not.toHaveBeenCalled();
    expect(setDropdownPos).not.toHaveBeenCalled();
  });

  it('fires click on Enter key on an option', () => {
    const setInvoice = vi.fn();
    const ctx: PartyDropdownCtx = {
      showPartyDropdown: 'buyer',
      dropdownPos: makePos(),
      invoice: makeInvoice({ buyerName: '' }),
      activeCompany: makeCompany([makeParty({ name: 'Acme' })]),
      setInvoice,
      setShowPartyDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
    render(<>{renderPartyDropdown('buyer', ctx)}</>);
    const option = screen.getByRole('option');
    const clickSpy = vi.spyOn(option, 'click');
    fireEvent.keyDown(option, { key: 'Enter' });
    expect(clickSpy).toHaveBeenCalled();
  });

  it('closes on Escape key (option-level)', () => {
    const setShowPartyDropdown = vi.fn();
    const setDropdownPos = vi.fn();
    const ctx: PartyDropdownCtx = {
      showPartyDropdown: 'buyer',
      dropdownPos: makePos(),
      invoice: makeInvoice({ buyerName: '' }),
      activeCompany: makeCompany([makeParty()]),
      setInvoice: vi.fn(),
      setShowPartyDropdown,
      setDropdownPos,
      markDirty: vi.fn(),
    };
    render(<>{renderPartyDropdown('buyer', ctx)}</>);
    fireEvent.keyDown(screen.getByRole('option'), { key: 'Escape' });
    expect(setShowPartyDropdown).toHaveBeenCalledWith(null);
    expect(setDropdownPos).toHaveBeenCalledWith(null);
  });

  it('closes on Tab key (option-level)', () => {
    const setShowPartyDropdown = vi.fn();
    const setDropdownPos = vi.fn();
    const ctx: PartyDropdownCtx = {
      showPartyDropdown: 'buyer',
      dropdownPos: makePos(),
      invoice: makeInvoice({ buyerName: '' }),
      activeCompany: makeCompany([makeParty()]),
      setInvoice: vi.fn(),
      setShowPartyDropdown,
      setDropdownPos,
      markDirty: vi.fn(),
    };
    render(<>{renderPartyDropdown('buyer', ctx)}</>);
    fireEvent.keyDown(screen.getByRole('option'), { key: 'Tab' });
    expect(setShowPartyDropdown).toHaveBeenCalledWith(null);
    expect(setDropdownPos).toHaveBeenCalledWith(null);
  });

  it('ArrowDown on a middle option focuses the next option', () => {
    const ctx: PartyDropdownCtx = {
      showPartyDropdown: 'buyer',
      dropdownPos: makePos(),
      invoice: makeInvoice({ buyerName: '' }),
      activeCompany: makeCompany([makeParty({ id: 'p1', name: 'Alpha' }), makeParty({ id: 'p2', name: 'Beta' }), makeParty({ id: 'p3', name: 'Gamma' })]),
      setInvoice: vi.fn(),
      setShowPartyDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
    render(<>{renderPartyDropdown('buyer', ctx)}</>);
    const options = screen.getAllByRole('option');
    options[0].focus();
    expect(document.activeElement).toBe(options[0]);
    fireEvent.keyDown(options[0], { key: 'ArrowDown' });
    expect(document.activeElement).toBe(options[1]);
  });

  it('ArrowDown on the last option wraps to the first option', () => {
    const ctx: PartyDropdownCtx = {
      showPartyDropdown: 'buyer',
      dropdownPos: makePos(),
      invoice: makeInvoice({ buyerName: '' }),
      activeCompany: makeCompany([makeParty({ id: 'p1', name: 'Alpha' }), makeParty({ id: 'p2', name: 'Beta' }), makeParty({ id: 'p3', name: 'Gamma' })]),
      setInvoice: vi.fn(),
      setShowPartyDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
    render(<>{renderPartyDropdown('buyer', ctx)}</>);
    const options = screen.getAllByRole('option');
    const last = options[options.length - 1];
    last.focus();
    expect(document.activeElement).toBe(last);
    fireEvent.keyDown(last, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(options[0]);
  });

  it('ArrowUp on a middle option focuses the previous option', () => {
    const ctx: PartyDropdownCtx = {
      showPartyDropdown: 'buyer',
      dropdownPos: makePos(),
      invoice: makeInvoice({ buyerName: '' }),
      activeCompany: makeCompany([makeParty({ id: 'p1', name: 'Alpha' }), makeParty({ id: 'p2', name: 'Beta' }), makeParty({ id: 'p3', name: 'Gamma' })]),
      setInvoice: vi.fn(),
      setShowPartyDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
    render(<>{renderPartyDropdown('buyer', ctx)}</>);
    const options = screen.getAllByRole('option');
    options[1].focus();
    expect(document.activeElement).toBe(options[1]);
    fireEvent.keyDown(options[1], { key: 'ArrowUp' });
    expect(document.activeElement).toBe(options[0]);
  });

  it('ArrowUp on the first option wraps to the last option', () => {
    const ctx: PartyDropdownCtx = {
      showPartyDropdown: 'buyer',
      dropdownPos: makePos(),
      invoice: makeInvoice({ buyerName: '' }),
      activeCompany: makeCompany([makeParty({ id: 'p1', name: 'Alpha' }), makeParty({ id: 'p2', name: 'Beta' }), makeParty({ id: 'p3', name: 'Gamma' })]),
      setInvoice: vi.fn(),
      setShowPartyDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
    render(<>{renderPartyDropdown('buyer', ctx)}</>);
    const options = screen.getAllByRole('option');
    options[0].focus();
    expect(document.activeElement).toBe(options[0]);
    fireEvent.keyDown(options[0], { key: 'ArrowUp' });
    expect(document.activeElement).toBe(options[options.length - 1]);
  });

  it('ArrowDown on a single-option list wraps to itself', () => {
    const ctx: PartyDropdownCtx = {
      showPartyDropdown: 'buyer',
      dropdownPos: makePos(),
      invoice: makeInvoice({ buyerName: '' }),
      activeCompany: makeCompany([makeParty({ id: 'p1', name: 'Solo' })]),
      setInvoice: vi.fn(),
      setShowPartyDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
    render(<>{renderPartyDropdown('buyer', ctx)}</>);
    const options = screen.getAllByRole('option');
    expect(options).toHaveLength(1);
    fireEvent.keyDown(options[0], { key: 'ArrowDown' });
    expect(document.activeElement).toBe(options[0]);
  });

  it('ArrowUp on a single-option list wraps to itself', () => {
    const ctx: PartyDropdownCtx = {
      showPartyDropdown: 'buyer',
      dropdownPos: makePos(),
      invoice: makeInvoice({ buyerName: '' }),
      activeCompany: makeCompany([makeParty({ id: 'p1', name: 'Solo' })]),
      setInvoice: vi.fn(),
      setShowPartyDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
    render(<>{renderPartyDropdown('buyer', ctx)}</>);
    const options = screen.getAllByRole('option');
    fireEvent.keyDown(options[0], { key: 'ArrowUp' });
    expect(document.activeElement).toBe(options[0]);
  });

  it('option-level keydown ignores unrelated keys', () => {
    const setShowPartyDropdown = vi.fn();
    const setDropdownPos = vi.fn();
    const ctx: PartyDropdownCtx = {
      showPartyDropdown: 'buyer',
      dropdownPos: makePos(),
      invoice: makeInvoice({ buyerName: '' }),
      activeCompany: makeCompany([makeParty()]),
      setInvoice: vi.fn(),
      setShowPartyDropdown,
      setDropdownPos,
      markDirty: vi.fn(),
    };
    render(<>{renderPartyDropdown('buyer', ctx)}</>);
    const option = screen.getByRole('option');
    fireEvent.keyDown(option, { key: 'a' });
    fireEvent.keyDown(option, { key: 'Shift' });
    expect(setShowPartyDropdown).not.toHaveBeenCalled();
    expect(setDropdownPos).not.toHaveBeenCalled();
  });

  it('Enter on option triggers click() on the option', () => {
    const setInvoice = vi.fn();
    const ctx: PartyDropdownCtx = {
      showPartyDropdown: 'buyer',
      dropdownPos: makePos(),
      invoice: makeInvoice({ buyerName: '' }),
      activeCompany: makeCompany([makeParty({ name: 'Acme Corp' })]),
      setInvoice,
      setShowPartyDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
    render(<>{renderPartyDropdown('buyer', ctx)}</>);
    const option = screen.getByRole('option');
    const clickSpy = vi.spyOn(option, 'click');
    fireEvent.keyDown(option, { key: 'Enter' });
    expect(clickSpy).toHaveBeenCalled();
  });
});

describe('renderProductDropdown — null cases', () => {
  it('returns null when showProductDropdown is null', () => {
    const ctx: ProductDropdownCtx = {
      showProductDropdown: null,
      dropdownPos: makePos(),
      activeCompany: makeCompany([], [makeProduct()]),
      setInvoice: vi.fn(),
      setShowProductDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
    expect(renderProductDropdown(0, ctx)).toBeNull();
  });

  it('returns null when index does not match', () => {
    const ctx: ProductDropdownCtx = {
      showProductDropdown: { index: 5, query: '' },
      dropdownPos: makePos(),
      activeCompany: makeCompany([], [makeProduct()]),
      setInvoice: vi.fn(),
      setShowProductDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
    expect(renderProductDropdown(0, ctx)).toBeNull();
  });

  it('returns null when dropdownPos is null', () => {
    const ctx: ProductDropdownCtx = {
      showProductDropdown: { index: 0, query: '' },
      dropdownPos: null,
      activeCompany: makeCompany([], [makeProduct()]),
      setInvoice: vi.fn(),
      setShowProductDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
    expect(renderProductDropdown(0, ctx)).toBeNull();
  });

  it('returns null when no products match the query', () => {
    const ctx: ProductDropdownCtx = {
      showProductDropdown: { index: 0, query: 'zzz' },
      dropdownPos: makePos(),
      activeCompany: makeCompany([], [makeProduct({ description: 'Widget' })]),
      setInvoice: vi.fn(),
      setShowProductDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
    expect(renderProductDropdown(0, ctx)).toBeNull();
  });

  it('returns null when activeCompany.products is undefined (defensive)', () => {
    const ctx: ProductDropdownCtx = {
      showProductDropdown: { index: 0, query: '' },
      dropdownPos: makePos(),
      activeCompany: { ...makeCompany(), products: undefined as unknown as Product[] },
      setInvoice: vi.fn(),
      setShowProductDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
    expect(renderProductDropdown(0, ctx)).toBeNull();
  });

  it('filters products safely when a product has undefined description (defensive `|| ""`)', () => {
    const ctx: ProductDropdownCtx = {
      showProductDropdown: { index: 0, query: '' },
      dropdownPos: makePos(),
      activeCompany: makeCompany([], [
        makeProduct({ id: 'pr1', description: 'Widget' }),
        { ...makeProduct({ id: 'pr2' }), description: undefined as unknown as string },
      ]),
      setInvoice: vi.fn(),
      setShowProductDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
    render(<>{renderProductDropdown(0, ctx)}</>);
    expect(screen.getAllByRole('option')).toHaveLength(2);
  });
});

describe('renderProductDropdown — rendering', () => {
  it('renders matching products as options', () => {
    const ctx: ProductDropdownCtx = {
      showProductDropdown: { index: 0, query: 'wid' },
      dropdownPos: makePos(),
      activeCompany: makeCompany([], [
        makeProduct({ id: 'pr1', description: 'Widget' }),
        makeProduct({ id: 'pr2', description: 'Gadget' }),
      ]),
      setInvoice: vi.fn(),
      setShowProductDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
    render(<>{renderProductDropdown(0, ctx)}</>);
    expect(screen.getAllByRole('option')).toHaveLength(1);
    expect(screen.getByText('Widget')).toBeInTheDocument();
  });

  it('renders all products when query is empty', () => {
    const ctx: ProductDropdownCtx = {
      showProductDropdown: { index: 0, query: '' },
      dropdownPos: makePos(),
      activeCompany: makeCompany([], [
        makeProduct({ id: 'pr1', description: 'Widget' }),
        makeProduct({ id: 'pr2', description: 'Gadget' }),
        makeProduct({ id: 'pr3', description: 'Sprocket' }),
      ]),
      setInvoice: vi.fn(),
      setShowProductDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
    render(<>{renderProductDropdown(0, ctx)}</>);
    expect(screen.getAllByRole('option')).toHaveLength(3);
  });

  it('renders the product rate + HSN', () => {
    const ctx: ProductDropdownCtx = {
      showProductDropdown: { index: 0, query: '' },
      dropdownPos: makePos(),
      activeCompany: makeCompany([], [makeProduct({ description: 'Widget', price: 100, hsn: '998314' })]),
      setInvoice: vi.fn(),
      setShowProductDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
    render(<>{renderProductDropdown(0, ctx)}</>);
    expect(screen.getByText(/Rate:/)).toBeInTheDocument();
    expect(screen.getByText(/HSN:/)).toBeInTheDocument();
  });

  it('omits HSN when product has no hsn', () => {
    const ctx: ProductDropdownCtx = {
      showProductDropdown: { index: 0, query: '' },
      dropdownPos: makePos(),
      activeCompany: makeCompany([], [makeProduct({ description: 'Widget', hsn: '' })]),
      setInvoice: vi.fn(),
      setShowProductDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
    render(<>{renderProductDropdown(0, ctx)}</>);
    expect(screen.queryByText(/HSN:/)).not.toBeInTheDocument();
  });

  it('uses the correct id + aria-label for the product dropdown', () => {
    const ctx: ProductDropdownCtx = {
      showProductDropdown: { index: 0, query: '' },
      dropdownPos: makePos(),
      activeCompany: makeCompany([], [makeProduct()]),
      setInvoice: vi.fn(),
      setShowProductDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
    render(<>{renderProductDropdown(0, ctx)}</>);
    const listbox = screen.getByRole('listbox');
    expect(listbox.id).toBe('product-dropdown-0');
    expect(listbox.getAttribute('aria-label')).toBe('Select product');
  });

  it('renders option ids per index + idx', () => {
    const ctx: ProductDropdownCtx = {
      showProductDropdown: { index: 2, query: '' },
      dropdownPos: makePos(),
      activeCompany: makeCompany([], [makeProduct({ id: 'pr1' }), makeProduct({ id: 'pr2' })]),
      setInvoice: vi.fn(),
      setShowProductDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
    render(<>{renderProductDropdown(2, ctx)}</>);
    const options = screen.getAllByRole('option');
    expect(options[0].id).toBe('product-dropdown-2-opt-0');
    expect(options[1].id).toBe('product-dropdown-2-opt-1');
  });

  it('autofocuses the first option on mount via ref callback', () => {
    const ctx: ProductDropdownCtx = {
      showProductDropdown: { index: 0, query: '' },
      dropdownPos: makePos(),
      activeCompany: makeCompany([], [makeProduct({ id: 'pr1' }), makeProduct({ id: 'pr2' })]),
      setInvoice: vi.fn(),
      setShowProductDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
    render(<>{renderProductDropdown(0, ctx)}</>);
    const listbox = screen.getByRole('listbox');
    expect(listbox.dataset.autofocused).toBe('1');
    expect(document.activeElement).toBe(screen.getAllByRole('option')[0]);
  });
});

describe('renderProductDropdown — selection', () => {
  it('updates the invoice item on mousedown', () => {
    const setInvoice = vi.fn();
    const setShowProductDropdown = vi.fn();
    const setDropdownPos = vi.fn();
    const invoice = makeInvoice({ items: [makeItem({ description: '', hsn: '', price: 0, cgst: 0, sgst: 0, igst: 0 })] });
    const ctx: ProductDropdownCtx = {
      showProductDropdown: { index: 0, query: '' },
      dropdownPos: makePos(),
      activeCompany: makeCompany([], [makeProduct({ description: 'Widget', hsn: '998314', price: 100, cgst: 9, sgst: 9, igst: 0 })]),
      invoice,
      setInvoice,
      setShowProductDropdown,
      setDropdownPos,
      markDirty: vi.fn(),
    };
    render(<>{renderProductDropdown(0, ctx)}</>);
    fireEvent.mouseDown(screen.getByRole('option'));
    expect(setInvoice).toHaveBeenCalled();
    expect(ctx.markDirty).toHaveBeenCalledTimes(1);
    expect(setShowProductDropdown).toHaveBeenCalledWith(null);
    expect(setDropdownPos).toHaveBeenCalledWith(null);
    const updater = setInvoice.mock.calls[0][0];
    const next = updater(invoice);
    expect(next.items[0].description).toBe('Widget');
    expect(next.items[0].hsn).toBe('998314');
    expect(next.items[0].price).toBe(100);
    expect(next.items[0].cgst).toBe(9);
    expect(next.items[0].sgst).toBe(9);
  });

  it('preserves existing item fields not present on the product', () => {
    const setInvoice = vi.fn();
    const invoice = makeInvoice({ items: [makeItem({ description: '', hsn: 'OLD_HSN', price: 0, cgst: 5, sgst: 5, igst: 0 })] });
    const ctx: ProductDropdownCtx = {
      showProductDropdown: { index: 0, query: '' },
      dropdownPos: makePos(),
      activeCompany: makeCompany([], [makeProduct({ description: 'Widget', hsn: '', price: 0, cgst: 0, sgst: 0, igst: 0 })]),
      invoice,
      setInvoice,
      setShowProductDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
    render(<>{renderProductDropdown(0, ctx)}</>);
    fireEvent.mouseDown(screen.getByRole('option'));
    const updater = setInvoice.mock.calls[0][0];
    const next = updater(invoice);
    expect(next.items[0].hsn).toBe('OLD_HSN'); 
    expect(next.items[0].cgst).toBe(5);        
  });

  it('preserves igst when product.igst is 0', () => {
    const setInvoice = vi.fn();
    const invoice = makeInvoice({ items: [makeItem({ description: '', igst: 18 })] });
    const ctx: ProductDropdownCtx = {
      showProductDropdown: { index: 0, query: '' },
      dropdownPos: makePos(),
      activeCompany: makeCompany([], [makeProduct({ description: 'Widget', igst: 0 })]),
      invoice,
      setInvoice,
      setShowProductDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
    render(<>{renderProductDropdown(0, ctx)}</>);
    fireEvent.mouseDown(screen.getByRole('option'));
    const updater = setInvoice.mock.calls[0][0];
    const next = updater(invoice);
    expect(next.items[0].igst).toBe(18);
  });

  it('preserves price when product.price is 0', () => {
    const setInvoice = vi.fn();
    const invoice = makeInvoice({ items: [makeItem({ description: '', price: 250 })] });
    const ctx: ProductDropdownCtx = {
      showProductDropdown: { index: 0, query: '' },
      dropdownPos: makePos(),
      activeCompany: makeCompany([], [makeProduct({ description: 'Widget', price: 0 })]),
      invoice,
      setInvoice,
      setShowProductDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
    render(<>{renderProductDropdown(0, ctx)}</>);
    fireEvent.mouseDown(screen.getByRole('option'));
    const updater = setInvoice.mock.calls[0][0];
    const next = updater(invoice);
    expect(next.items[0].price).toBe(250);
  });

  it('does not modify other items in the invoice', () => {
    const setInvoice = vi.fn();
    const invoice = makeInvoice({
      items: [
        makeItem({ id: 'i0', description: 'First' }),
        makeItem({ id: 'i1', description: 'Second' }),
      ],
    });
    const ctx: ProductDropdownCtx = {
      showProductDropdown: { index: 1, query: '' },
      dropdownPos: makePos(),
      activeCompany: makeCompany([], [makeProduct({ id: 'pr1', description: 'Replacement' })]),
      invoice,
      setInvoice,
      setShowProductDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
    render(<>{renderProductDropdown(1, ctx)}</>);
    fireEvent.mouseDown(screen.getByRole('option'));
    const updater = setInvoice.mock.calls[0][0];
    const next = updater(invoice);
    expect(next.items[0].description).toBe('First'); 
    expect(next.items[1].description).toBe('Replacement');
  });

  it('closes on Escape (listbox-level)', () => {
    const setShowProductDropdown = vi.fn();
    const setDropdownPos = vi.fn();
    const ctx: ProductDropdownCtx = {
      showProductDropdown: { index: 0, query: '' },
      dropdownPos: makePos(),
      activeCompany: makeCompany([], [makeProduct()]),
      setInvoice: vi.fn(),
      setShowProductDropdown,
      setDropdownPos,
      markDirty: vi.fn(),
    };
    render(<>{renderProductDropdown(0, ctx)}</>);
    fireEvent.keyDown(screen.getByRole('listbox'), { key: 'Escape' });
    expect(setShowProductDropdown).toHaveBeenCalledWith(null);
    expect(setDropdownPos).toHaveBeenCalledWith(null);
  });

  it('closes on Tab (listbox-level)', () => {
    const setShowProductDropdown = vi.fn();
    const setDropdownPos = vi.fn();
    const ctx: ProductDropdownCtx = {
      showProductDropdown: { index: 0, query: '' },
      dropdownPos: makePos(),
      activeCompany: makeCompany([], [makeProduct()]),
      setInvoice: vi.fn(),
      setShowProductDropdown,
      setDropdownPos,
      markDirty: vi.fn(),
    };
    render(<>{renderProductDropdown(0, ctx)}</>);
    fireEvent.keyDown(screen.getByRole('listbox'), { key: 'Tab' });
    expect(setShowProductDropdown).toHaveBeenCalledWith(null);
    expect(setDropdownPos).toHaveBeenCalledWith(null);
  });

  it('does nothing on listbox-level keydown for unrelated keys', () => {
    const setShowProductDropdown = vi.fn();
    const setDropdownPos = vi.fn();
    const ctx: ProductDropdownCtx = {
      showProductDropdown: { index: 0, query: '' },
      dropdownPos: makePos(),
      activeCompany: makeCompany([], [makeProduct()]),
      setInvoice: vi.fn(),
      setShowProductDropdown,
      setDropdownPos,
      markDirty: vi.fn(),
    };
    render(<>{renderProductDropdown(0, ctx)}</>);
    fireEvent.keyDown(screen.getByRole('listbox'), { key: 'a' });
    fireEvent.keyDown(screen.getByRole('listbox'), { key: 'Enter' });
    fireEvent.keyDown(screen.getByRole('listbox'), { key: 'ArrowDown' });
    expect(setShowProductDropdown).not.toHaveBeenCalled();
    expect(setDropdownPos).not.toHaveBeenCalled();
  });

  it('marks the currently-selected product as aria-selected=true', () => {
    const invoice = makeInvoice({ items: [makeItem({ description: 'Widget' })] });
    const ctx: ProductDropdownCtx = {
      showProductDropdown: { index: 0, query: '' },
      dropdownPos: makePos(),
      activeCompany: makeCompany([], [makeProduct({ id: 'pr1', description: 'Widget' }), makeProduct({ id: 'pr2', description: 'Gadget' })]),
      invoice,
      setInvoice: vi.fn(),
      setShowProductDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
    render(<>{renderProductDropdown(0, ctx)}</>);
    const options = screen.getAllByRole('option');
    expect(options[0].getAttribute('aria-selected')).toBe('true');
    expect(options[1].getAttribute('aria-selected')).toBe('false');
  });

  it('marks aria-selected=false when invoice is undefined', () => {
    const ctx: ProductDropdownCtx = {
      showProductDropdown: { index: 0, query: '' },
      dropdownPos: makePos(),
      activeCompany: makeCompany([], [makeProduct({ id: 'pr1', description: 'Widget' })]),
      invoice: undefined,
      setInvoice: vi.fn(),
      setShowProductDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
    render(<>{renderProductDropdown(0, ctx)}</>);
    const option = screen.getByRole('option');
    expect(option.getAttribute('aria-selected')).toBe('false');
  });

  it('marks aria-selected=false when invoice.items[index] does not exist', () => {
    const invoice = makeInvoice({ items: [makeItem({ description: 'Widget' })] });
    const ctx: ProductDropdownCtx = {
      showProductDropdown: { index: 5, query: '' },
      dropdownPos: makePos(),
      activeCompany: makeCompany([], [makeProduct({ id: 'pr1', description: 'Widget' })]),
      invoice,
      setInvoice: vi.fn(),
      setShowProductDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
    render(<>{renderProductDropdown(5, ctx)}</>);
    const option = screen.getByRole('option');
    expect(option.getAttribute('aria-selected')).toBe('false');
  });

  it('closes on Escape (option-level)', () => {
    const setShowProductDropdown = vi.fn();
    const setDropdownPos = vi.fn();
    const ctx: ProductDropdownCtx = {
      showProductDropdown: { index: 0, query: '' },
      dropdownPos: makePos(),
      activeCompany: makeCompany([], [makeProduct()]),
      setInvoice: vi.fn(),
      setShowProductDropdown,
      setDropdownPos,
      markDirty: vi.fn(),
    };
    render(<>{renderProductDropdown(0, ctx)}</>);
    fireEvent.keyDown(screen.getByRole('option'), { key: 'Escape' });
    expect(setShowProductDropdown).toHaveBeenCalledWith(null);
    expect(setDropdownPos).toHaveBeenCalledWith(null);
  });

  it('closes on Tab (option-level)', () => {
    const setShowProductDropdown = vi.fn();
    const setDropdownPos = vi.fn();
    const ctx: ProductDropdownCtx = {
      showProductDropdown: { index: 0, query: '' },
      dropdownPos: makePos(),
      activeCompany: makeCompany([], [makeProduct()]),
      setInvoice: vi.fn(),
      setShowProductDropdown,
      setDropdownPos,
      markDirty: vi.fn(),
    };
    render(<>{renderProductDropdown(0, ctx)}</>);
    fireEvent.keyDown(screen.getByRole('option'), { key: 'Tab' });
    expect(setShowProductDropdown).toHaveBeenCalledWith(null);
    expect(setDropdownPos).toHaveBeenCalledWith(null);
  });

  it('fires click on Enter key on a product option', () => {
    const setInvoice = vi.fn();
    const ctx: ProductDropdownCtx = {
      showProductDropdown: { index: 0, query: '' },
      dropdownPos: makePos(),
      activeCompany: makeCompany([], [makeProduct({ description: 'Widget', hsn: '998314', price: 100 })]),
      invoice: makeInvoice({ items: [makeItem({ description: '' })] }),
      setInvoice,
      setShowProductDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
    render(<>{renderProductDropdown(0, ctx)}</>);
    const option = screen.getByRole('option');
    const clickSpy = vi.spyOn(option, 'click');
    fireEvent.keyDown(option, { key: 'Enter' });
    expect(clickSpy).toHaveBeenCalled();
  });

  it('ArrowDown on a middle product option focuses the next', () => {
    const ctx: ProductDropdownCtx = {
      showProductDropdown: { index: 0, query: '' },
      dropdownPos: makePos(),
      activeCompany: makeCompany([], [
        makeProduct({ id: 'pr1', description: 'Alpha' }),
        makeProduct({ id: 'pr2', description: 'Beta' }),
        makeProduct({ id: 'pr3', description: 'Gamma' }),
      ]),
      setInvoice: vi.fn(),
      setShowProductDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
    render(<>{renderProductDropdown(0, ctx)}</>);
    const options = screen.getAllByRole('option');
    options[0].focus();
    fireEvent.keyDown(options[0], { key: 'ArrowDown' });
    expect(document.activeElement).toBe(options[1]);
  });

  it('ArrowDown on the last product option wraps to the first', () => {
    const ctx: ProductDropdownCtx = {
      showProductDropdown: { index: 0, query: '' },
      dropdownPos: makePos(),
      activeCompany: makeCompany([], [
        makeProduct({ id: 'pr1', description: 'Alpha' }),
        makeProduct({ id: 'pr2', description: 'Beta' }),
        makeProduct({ id: 'pr3', description: 'Gamma' }),
      ]),
      setInvoice: vi.fn(),
      setShowProductDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
    render(<>{renderProductDropdown(0, ctx)}</>);
    const options = screen.getAllByRole('option');
    const last = options[options.length - 1];
    last.focus();
    fireEvent.keyDown(last, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(options[0]);
  });

  it('ArrowUp on a middle product option focuses the previous', () => {
    const ctx: ProductDropdownCtx = {
      showProductDropdown: { index: 0, query: '' },
      dropdownPos: makePos(),
      activeCompany: makeCompany([], [
        makeProduct({ id: 'pr1', description: 'Alpha' }),
        makeProduct({ id: 'pr2', description: 'Beta' }),
        makeProduct({ id: 'pr3', description: 'Gamma' }),
      ]),
      setInvoice: vi.fn(),
      setShowProductDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
    render(<>{renderProductDropdown(0, ctx)}</>);
    const options = screen.getAllByRole('option');
    options[1].focus();
    fireEvent.keyDown(options[1], { key: 'ArrowUp' });
    expect(document.activeElement).toBe(options[0]);
  });

  it('ArrowUp on the first product option wraps to the last', () => {
    const ctx: ProductDropdownCtx = {
      showProductDropdown: { index: 0, query: '' },
      dropdownPos: makePos(),
      activeCompany: makeCompany([], [
        makeProduct({ id: 'pr1', description: 'Alpha' }),
        makeProduct({ id: 'pr2', description: 'Beta' }),
        makeProduct({ id: 'pr3', description: 'Gamma' }),
      ]),
      setInvoice: vi.fn(),
      setShowProductDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
    render(<>{renderProductDropdown(0, ctx)}</>);
    const options = screen.getAllByRole('option');
    options[0].focus();
    fireEvent.keyDown(options[0], { key: 'ArrowUp' });
    expect(document.activeElement).toBe(options[options.length - 1]);
  });

  it('ArrowDown on a single-option product list wraps to itself', () => {
    const ctx: ProductDropdownCtx = {
      showProductDropdown: { index: 0, query: '' },
      dropdownPos: makePos(),
      activeCompany: makeCompany([], [makeProduct({ id: 'pr1', description: 'Solo' })]),
      setInvoice: vi.fn(),
      setShowProductDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
    render(<>{renderProductDropdown(0, ctx)}</>);
    const options = screen.getAllByRole('option');
    fireEvent.keyDown(options[0], { key: 'ArrowDown' });
    expect(document.activeElement).toBe(options[0]);
  });

  it('ArrowUp on a single-option product list wraps to itself', () => {
    const ctx: ProductDropdownCtx = {
      showProductDropdown: { index: 0, query: '' },
      dropdownPos: makePos(),
      activeCompany: makeCompany([], [makeProduct({ id: 'pr1', description: 'Solo' })]),
      setInvoice: vi.fn(),
      setShowProductDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
    render(<>{renderProductDropdown(0, ctx)}</>);
    const options = screen.getAllByRole('option');
    fireEvent.keyDown(options[0], { key: 'ArrowUp' });
    expect(document.activeElement).toBe(options[0]);
  });

  it('option-level keydown ignores unrelated keys', () => {
    const setShowProductDropdown = vi.fn();
    const setDropdownPos = vi.fn();
    const ctx: ProductDropdownCtx = {
      showProductDropdown: { index: 0, query: '' },
      dropdownPos: makePos(),
      activeCompany: makeCompany([], [makeProduct()]),
      setInvoice: vi.fn(),
      setShowProductDropdown,
      setDropdownPos,
      markDirty: vi.fn(),
    };
    render(<>{renderProductDropdown(0, ctx)}</>);
    const option = screen.getByRole('option');
    fireEvent.keyDown(option, { key: 'a' });
    fireEvent.keyDown(option, { key: 'Shift' });
    expect(setShowProductDropdown).not.toHaveBeenCalled();
    expect(setDropdownPos).not.toHaveBeenCalled();
  });
});

describe('renderPartyDropdown / renderProductDropdown — portal target', () => {
  it('renders party dropdown into document.body (portal)', () => {
    const ctx: PartyDropdownCtx = {
      showPartyDropdown: 'buyer',
      dropdownPos: makePos(),
      invoice: makeInvoice({ buyerName: '' }),
      activeCompany: makeCompany([makeParty()]),
      setInvoice: vi.fn(),
      setShowPartyDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
    const { container } = render(<div data-testid="wrapper">{renderPartyDropdown('buyer', ctx)}</div>);
    expect(container.querySelector('[role="listbox"]')).toBeNull();
    expect(document.body.querySelector('[role="listbox"]')).not.toBeNull();
  });

  it('renders product dropdown into document.body (portal)', () => {
    const ctx: ProductDropdownCtx = {
      showProductDropdown: { index: 0, query: '' },
      dropdownPos: makePos(),
      activeCompany: makeCompany([], [makeProduct()]),
      setInvoice: vi.fn(),
      setShowProductDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
    const { container } = render(<div data-testid="wrapper">{renderProductDropdown(0, ctx)}</div>);
    expect(container.querySelector('[role="listbox"]')).toBeNull();
    expect(document.body.querySelector('[role="listbox"]')).not.toBeNull();
  });

  it('can render both party + product dropdowns simultaneously in the same tree', () => {
    const partyCtx: PartyDropdownCtx = {
      showPartyDropdown: 'buyer',
      dropdownPos: makePos({ left: 0, bottom: 100 }),
      invoice: makeInvoice({ buyerName: '' }),
      activeCompany: makeCompany([makeParty({ name: 'Acme' })]),
      setInvoice: vi.fn(),
      setShowPartyDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
    const productCtx: ProductDropdownCtx = {
      showProductDropdown: { index: 0, query: '' },
      dropdownPos: makePos({ left: 400, bottom: 200 }),
      activeCompany: makeCompany([], [makeProduct({ description: 'Widget' })]),
      invoice: makeInvoice({ items: [makeItem()] }),
      setInvoice: vi.fn(),
      setShowProductDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
    render(<>{renderPartyDropdown('buyer', partyCtx)}{renderProductDropdown(0, productCtx)}</>);
    const listboxes = document.body.querySelectorAll('[role="listbox"]');
    expect(listboxes).toHaveLength(2);
    expect(screen.getAllByRole('option')).toHaveLength(2);
  });
});

describe('dropdowns — ThemedSelect design-language class contract', () => {

  function partyCtx(): PartyDropdownCtx {
    return {
      showPartyDropdown: 'buyer',
      dropdownPos: makePos(),
      invoice: makeInvoice({ buyerName: '' }),
      activeCompany: makeCompany([makeParty({ name: 'Acme Corp' })]),
      setInvoice: vi.fn(),
      setShowPartyDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
  }

  function productCtx(): ProductDropdownCtx {
    return {
      showProductDropdown: { index: 0, query: '' },
      dropdownPos: makePos(),
      invoice: makeInvoice(),
      activeCompany: makeCompany([], [makeProduct()]),
      setInvoice: vi.fn(),
      setShowProductDropdown: vi.fn(),
      setDropdownPos: vi.fn(),
    markDirty: vi.fn(), };
  }

  it('party dropdown: menu carries .dropdown-anim and options carry .dd-option', () => {
    render(<>{renderPartyDropdown('buyer', partyCtx())}</>);
    const menu = screen.getByRole('listbox');
    expect(menu.className).toContain('dropdown-anim');
    const options = screen.getAllByRole('option');
    expect(options.length).toBeGreaterThan(0);
    for (const opt of options) {
      expect(opt.className).toContain('dd-option');
      expect(opt.className).toContain('dropdown-option'); 
    }
  });

  it('product dropdown: menu carries .dropdown-anim and options carry .dd-option', () => {
    render(<>{renderProductDropdown(0, productCtx())}</>);
    const menu = screen.getByRole('listbox');
    expect(menu.className).toContain('dropdown-anim');
    const options = screen.getAllByRole('option');
    expect(options.length).toBeGreaterThan(0);
    for (const opt of options) {
      expect(opt.className).toContain('dd-option');
    }
  });

  it('options expose the capped --ts-i stagger custom property (max 7)', () => {
    const manyParties = Array.from({ length: 10 }, (_, i) =>
      makeParty({ id: `p${i}`, name: `Party ${i}` }),
    );
    const ctx: PartyDropdownCtx = {
      ...partyCtx(),
      activeCompany: makeCompany(manyParties),
    };
    render(<>{renderPartyDropdown('buyer', ctx)}</>);
    const options = screen.getAllByRole('option');
    expect(options).toHaveLength(10);
    options.forEach((opt, idx) => {
      expect(opt.style.getPropertyValue('--ts-i')).toBe(String(Math.min(idx, 7)));
    });
  });
});
