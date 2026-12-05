import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { PurchaseOrdersPanel } from '@/components/smartbill/panels/PurchaseOrdersPanel';
import type {
  Company,
  Invoice,
  PurchaseOrder,
} from '@/types';
import React from 'react';

function makePurchaseOrder(overrides: Partial<PurchaseOrder> = {}): PurchaseOrder {
  return {
    id: 'po-1', poNumber: 'PO-0001', date: '2025-04-15',
    vendor: 'Acme Vendor', items: [], status: 'draft',
    ...overrides,
  } as PurchaseOrder;
}

function makeCompany(overrides: Partial<Company> = {}): Company {
  return {
    id: 'c1', name: 'Acme', gstNo: '27AAACA1234A1Z5', panNo: '', udyogAadhaar: '',
    address: '123 Business Rd', bankDetails: '', defaultNotes: '', terms: '',
    logo: null, ledger: [], parties: [], products: [], templates: [],
    purchaseOrders: [],
    ...overrides,
  } as unknown as Company;
}

function makeProps(overrides: Partial<{
  activeCompany: Company;
  updateActiveCompanyFn: (_fn: (_cur: Company) => Partial<Company> | null) => void;
  showToast: (_msg: string, _type?: string) => void;
  confirmAction: (_msg: string, _onConfirm: () => void) => void;
}> = {}) {
  return {
    activeCompany: makeCompany(),
    updateActiveCompanyFn: vi.fn(),
    showToast: vi.fn(),
    confirmAction: vi.fn(),
    ...overrides,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('PurchaseOrdersPanel — header & toolbar', () => {
  it('renders the section title "Purchase Orders & GRN"', () => {
    render(<PurchaseOrdersPanel {...makeProps()} />);
    expect(screen.getByText('Purchase Orders & GRN')).toBeInTheDocument();
  });

  it('renders "New Purchase Order" toolbar button', () => {
    render(<PurchaseOrdersPanel {...makeProps({
      activeCompany: makeCompany({ purchaseOrders: [makePurchaseOrder()] }),
    })} />);
    expect(screen.getAllByRole('button', { name: /^New Purchase Order$/i }).length).toBeGreaterThan(0);
  });

  it('renders the PO/GRN tabpanel with an accessible label', () => {
    render(<PurchaseOrdersPanel {...makeProps()} />);
    expect(screen.getByRole('tabpanel', { name: /Purchase orders and GRN/i })).toBeInTheDocument();
  });
});

describe('PurchaseOrdersPanel — PO table', () => {
  it('renders the "No purchase orders yet" empty state when purchaseOrders is empty', () => {
    render(<PurchaseOrdersPanel {...makeProps()} />);
    expect(screen.getByText('No purchase orders yet')).toBeInTheDocument();
  });

  it('renders the PO table headers when purchase orders exist', () => {
    render(<PurchaseOrdersPanel {...makeProps({
      activeCompany: makeCompany({ purchaseOrders: [makePurchaseOrder()] }),
    })} />);
    expect(screen.getByText('PO #')).toBeInTheDocument();
    expect(screen.getByText('Date')).toBeInTheDocument();
    expect(screen.getByText('Vendor')).toBeInTheDocument();
    expect(screen.getByText('GRN #')).toBeInTheDocument();
    expect(screen.getByText('Vendor Inv #')).toBeInTheDocument();
    expect(screen.getByText('Amount')).toBeInTheDocument();
  });

  it('renders the PO number + vendor + status badge per row', () => {
    render(<PurchaseOrdersPanel {...makeProps({
      activeCompany: makeCompany({ purchaseOrders: [makePurchaseOrder({ poNumber: 'PO-99', vendor: 'Vendor X', status: 'draft' })] }),
    })} />);
    expect(screen.getByText('PO-99')).toBeInTheDocument();
    expect(screen.getByText('Vendor X')).toBeInTheDocument();
    expect(screen.getByText('draft')).toBeInTheDocument();
  });

  it('renders the PO date in DD/MM/YYYY format', () => {
    render(<PurchaseOrdersPanel {...makeProps({
      activeCompany: makeCompany({ purchaseOrders: [makePurchaseOrder({ date: '2025-04-15' })] }),
    })} />);
    expect(screen.getByText('15/04/2025')).toBeInTheDocument();
  });

  it('renders the "Mark Sent" action button for a draft PO', () => {
    render(<PurchaseOrdersPanel {...makeProps({
      activeCompany: makeCompany({ purchaseOrders: [makePurchaseOrder({ status: 'draft' })] }),
    })} />);
    expect(screen.getByRole('button', { name: /Mark Sent/i })).toBeInTheDocument();
  });

  it('renders the "Record GRN" action button for a sent PO', () => {
    render(<PurchaseOrdersPanel {...makeProps({
      activeCompany: makeCompany({ purchaseOrders: [makePurchaseOrder({ status: 'sent' })] }),
    })} />);
    expect(screen.getByRole('button', { name: /Record GRN/i })).toBeInTheDocument();
  });

  it('renders the "Match Invoice" action button for a received PO', () => {
    render(<PurchaseOrdersPanel {...makeProps({
      activeCompany: makeCompany({ purchaseOrders: [makePurchaseOrder({ status: 'received', vendor: 'Acme Vendor' })] }),
    })} />);
    expect(screen.getByRole('button', { name: /Match Invoice/i })).toBeInTheDocument();
  });

  it('calls updateActiveCompanyFn when "Mark Sent" is clicked', () => {
    const updateActiveCompanyFn = vi.fn();
    render(<PurchaseOrdersPanel {...makeProps({
      activeCompany: makeCompany({ purchaseOrders: [makePurchaseOrder({ id: 'po-1', status: 'draft' })] }),
      updateActiveCompanyFn,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Mark Sent/i }));
    expect(updateActiveCompanyFn).toHaveBeenCalledTimes(1);
  });
});

describe('PurchaseOrdersPanel — New PO form', () => {
  it('opens the New Purchase Order form when the toolbar button is clicked', () => {
    render(<PurchaseOrdersPanel {...makeProps({
      activeCompany: makeCompany({ purchaseOrders: [makePurchaseOrder()] }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /^New Purchase Order$/i }));
    expect(screen.getByPlaceholderText(/Vendor name/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Create PO/i })).toBeInTheDocument();
  });

  it('shows an error toast when "Create PO" is clicked with an empty vendor', () => {
    const showToast = vi.fn();
    render(<PurchaseOrdersPanel {...makeProps({
      showToast,
      activeCompany: makeCompany({ purchaseOrders: [makePurchaseOrder()] }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /^New Purchase Order$/i }));
    fireEvent.click(screen.getByRole('button', { name: /Create PO/i }));
    expect(showToast).toHaveBeenCalledWith('Vendor name is required.', 'error');
  });

  it('creates a PO when a vendor is provided (calls updateActiveCompanyFn + showToast)', () => {
    const updateActiveCompanyFn = vi.fn();
    const showToast = vi.fn();
    render(<PurchaseOrdersPanel {...makeProps({
      activeCompany: makeCompany({ purchaseOrders: [makePurchaseOrder()] }),
      updateActiveCompanyFn, showToast,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /^New Purchase Order$/i }));
    fireEvent.change(screen.getByPlaceholderText(/Vendor name/i), { target: { value: 'New Vendor' } });
    fireEvent.click(screen.getByRole('button', { name: /Create PO/i }));
    expect(updateActiveCompanyFn).toHaveBeenCalledTimes(1);
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/Purchase Order PO-\d+ created/), 'success');
  });
});

describe('PurchaseOrdersPanel — Match Invoice action', () => {
  it('shows an error toast when no matching purchase invoice exists for the vendor', () => {
    const showToast = vi.fn();
    render(<PurchaseOrdersPanel {...makeProps({
      activeCompany: makeCompany({
        purchaseOrders: [makePurchaseOrder({ id: 'po-1', status: 'received', vendor: 'Acme Vendor' })],
        ledger: [],
      }),
      showToast,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Match Invoice/i }));
    expect(showToast).toHaveBeenCalledWith(
      expect.stringContaining('No purchase invoice found for vendor "Acme Vendor"'),
      'error',
    );
  });

  it('calls updateActiveCompanyFn + showToast with success when a matching invoice exists', () => {
    const updateActiveCompanyFn = vi.fn();
    const showToast = vi.fn();
    const matchingInvoice = {
      id: 'inv-1', transactionType: 'purchase', invoiceNumber: 'PUR-INV-1',
      sellerName: 'Acme Vendor', items: [],
    } as unknown as Invoice;
    render(<PurchaseOrdersPanel {...makeProps({
      activeCompany: makeCompany({
        purchaseOrders: [makePurchaseOrder({ id: 'po-1', poNumber: 'PO-0001', status: 'received', vendor: 'Acme Vendor' })],
        ledger: [matchingInvoice],
      }),
      updateActiveCompanyFn, showToast,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Match Invoice/i }));
    expect(updateActiveCompanyFn).toHaveBeenCalledTimes(1);
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('PO PO-0001 matched to invoice PUR-INV-1'), 'success');
  });
});

describe('PurchaseOrdersPanel — callback body execution (COV-5)', () => {
  it('executes the updateActiveCompanyFn callback body in handleCreatePO', () => {
    const activeCompany = makeCompany({ purchaseOrders: [] });
    const updateActiveCompanyFn = vi.fn((fn: (_cur: Company) => Partial<Company> | null) => {
      fn(activeCompany);
    });
    const showToast = vi.fn();
    render(<PurchaseOrdersPanel {...makeProps({
      activeCompany,
      updateActiveCompanyFn,
      showToast,
    })} />);
    const newPoButtons = screen.getAllByRole('button', { name: /^New Purchase Order$/i });
    fireEvent.click(newPoButtons[0]);
    fireEvent.change(screen.getByPlaceholderText(/Vendor name/i), { target: { value: 'New Vendor' } });
    fireEvent.click(screen.getByRole('button', { name: /Create PO/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/Purchase Order PO-\d+ created/), 'success');
  });

  it('executes the updateActiveCompanyFn callback body in handleUpdatePOStatus via Mark Sent', () => {
    const activeCompany = makeCompany({ purchaseOrders: [makePurchaseOrder({ id: 'po-1', status: 'draft' })] });
    const updateActiveCompanyFn = vi.fn((fn: (_cur: Company) => Partial<Company> | null) => {
      fn(activeCompany);
    });
    const showToast = vi.fn();
    render(<PurchaseOrdersPanel {...makeProps({
      activeCompany,
      updateActiveCompanyFn,
      showToast,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Mark Sent/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('PO status updated to: sent'));
  });

  it('executes the updateActiveCompanyFn callback body in handleUpdatePOStatus via Record GRN', () => {
    const activeCompany = makeCompany({ purchaseOrders: [makePurchaseOrder({ id: 'po-1', status: 'sent' })] });
    const updateActiveCompanyFn = vi.fn((fn: (_cur: Company) => Partial<Company> | null) => {
      fn(activeCompany);
    });
    const showToast = vi.fn();
    render(<PurchaseOrdersPanel {...makeProps({
      activeCompany,
      updateActiveCompanyFn,
      showToast,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Record GRN/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('PO status updated to: received'));
  });
});

describe('PurchaseOrdersPanel — New PO form interactions', () => {
  it('clicking "New Purchase Order" in the EmptyState opens the form', () => {
    render(<PurchaseOrdersPanel {...makeProps()} />);
    expect(screen.getByText('No purchase orders yet')).toBeInTheDocument();
    const newPoButtons = screen.getAllByRole('button', { name: /^New Purchase Order$/i });
    fireEvent.click(newPoButtons[1]);
    expect(screen.getByPlaceholderText(/Vendor name/i)).toBeInTheDocument();
  });

  it('typing into the PO Number input updates the value', () => {
    render(<PurchaseOrdersPanel {...makeProps({
      activeCompany: makeCompany({ purchaseOrders: [makePurchaseOrder()] }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /^New Purchase Order$/i }));
    const poInput = screen.getByPlaceholderText(/Auto-generated if blank/i) as HTMLInputElement;
    fireEvent.change(poInput, { target: { value: 'PO-CUSTOM-001' } });
    expect(poInput.value).toBe('PO-CUSTOM-001');
  });

  it('clicking Cancel closes the New PO form', () => {
    render(<PurchaseOrdersPanel {...makeProps({
      activeCompany: makeCompany({ purchaseOrders: [makePurchaseOrder()] }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /^New Purchase Order$/i }));
    expect(screen.getByPlaceholderText(/Vendor name/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Cancel/i }));
    expect(screen.queryByPlaceholderText(/Vendor name/i)).not.toBeInTheDocument();
  });
});

describe('PurchaseOrdersPanel — PO amount with non-empty items', () => {
  it('renders the PO amount as ₹X when items are non-empty (amt > 0 branch)', () => {
    const po = makePurchaseOrder({
      id: 'po-1',
      status: 'draft',
      items: [
        { description: 'Widget', qty: 10, price: 500 },
        { description: 'Gadget', qty: 5, price: 200 },
      ],
    });
    render(<PurchaseOrdersPanel {...makeProps({
      activeCompany: makeCompany({ purchaseOrders: [po] }),
    })} />);
    expect(screen.getByText('₹6,000')).toBeInTheDocument();
  });
});
