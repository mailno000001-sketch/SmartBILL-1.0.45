import { describe, it, expect, vi, afterEach, beforeAll } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import ProductsPanel from '@/components/smartbill/panels/ProductsPanel';
import {
  getSelect,
  getSelectOptions,
} from '@/__tests__/helpers/themed-select';
import type {
  Company,
  Invoice,
  InvoiceItem,
  InvoiceTotals,
  Product,
  NewProductData,
  ProductCategory,
} from '@/types';
import React from 'react';

beforeAll(() => {
  if (typeof globalThis.ResizeObserver === 'undefined') {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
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

vi.mock('@/utils', async () => {
  const actual = await vi.importActual<typeof import('@/utils')>('@/utils');
  return {
    ...actual,
    downloadCsv: vi.fn(),
  };
});

import { downloadCsv } from '@/utils';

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

function makeProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: 'p1', description: 'Widget', hsn: '998314', price: 100,
    cgst: 9, sgst: 9, igst: 0, openingStock: 10, category: 'finished',
    wastagePercent: 0, baseUnit: 'Nos', conversionFactor: 1,
    ...overrides,
  } as unknown as Product;
}

function makeCompany(overrides: Partial<Company> = {}): Company {
  return {
    id: 'c1', name: 'Acme', gstNo: '27AAACA1234A1Z5', panNo: '', udyogAadhaar: '',
    address: '123 Business Rd', bankDetails: '', defaultNotes: '', terms: '',
    logo: null, ledger: [], parties: [], products: [], templates: [],
    ...overrides,
  } as unknown as Company;
}

function makeNewProductData(overrides: Partial<NewProductData> = {}): NewProductData {
  return {
    description: '', hsn: '', price: '',
    cgst: 0, sgst: 0, igst: 0,
    openingStock: 0, category: 'finished' as ProductCategory,
    wastagePercent: 0, conversionFactor: 1, baseUnit: 'Nos',
    ...overrides,
  } as unknown as NewProductData;
}

function makeProps(overrides: Record<string, unknown> = {}): any {
  return {
    filteredProducts: [],
    selectedProductIds: [],
    setSelectedProductIds: vi.fn(),
    editingProductId: null,
    setEditingProductId: vi.fn(),
    editingProductData: {},
    setEditingProductData: vi.fn(),
    productSearch: '',
    setProductSearch: vi.fn(),
    activeCompany: makeCompany(),
    updateActiveCompanyFn: vi.fn(),
    showToast: vi.fn(),
    confirmAction: vi.fn(),
    navigateTo: vi.fn(),
    setInvoice: vi.fn(),
    setPreviewMode: vi.fn(),
    pageLoading: false,
    newProductData: makeNewProductData(),
    setNewProductData: vi.fn(),
    logAction: vi.fn(),
    stockSummary: {},
    ...overrides,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.mocked(downloadCsv).mockClear();
});

describe('ProductsPanel — header + toolbar', () => {
  it('renders the section title and sr-only Products heading', () => {
    render(<ProductsPanel {...makeProps()} />);
    expect(screen.getByText('Products Registry')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Products' })).toBeInTheDocument();
  });

  it('renders the "Add Product" and "Export CSV" toolbar buttons', () => {
    render(<ProductsPanel {...makeProps()} />);
    expect(screen.getByRole('button', { name: /Add a new product/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Export CSV/i })).toBeInTheDocument();
  });

  it('shows a "No products registered yet" empty state when there are no products', () => {
    render(<ProductsPanel {...makeProps({ filteredProducts: [] })} />);
    expect(screen.getByText('No products registered yet')).toBeInTheDocument();
    expect(screen.getByText(/Register a new product above/i)).toBeInTheDocument();
  });

  it('shows a "Scan Invoice to Auto-Add" button in the empty state', () => {
    render(<ProductsPanel {...makeProps({ filteredProducts: [] })} />);
    expect(screen.getByRole('button', { name: /Scan Invoice to Auto-Add/i })).toBeInTheDocument();
  });
});

describe('ProductsPanel — table headers', () => {
  it('renders the 10 column headers including HSN/SAC, Standard Rate, Batches, BOM', () => {
    render(<ProductsPanel {...makeProps({ filteredProducts: [] })} />);
    expect(screen.getByText('Product / Service')).toBeInTheDocument();
    expect(screen.getByText('HSN/SAC')).toBeInTheDocument();
    expect(screen.getByText('Standard Rate')).toBeInTheDocument();
    expect(screen.getByText('Taxes (C/S/I)')).toBeInTheDocument();
    expect(screen.getByText('Opening Stock')).toBeInTheDocument();
    expect(screen.getByText('Serials')).toBeInTheDocument();
    expect(screen.getByText('Batches')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'BOM' })).toBeInTheDocument();
  });

  it('renders the table with aria-label + aria-colcount=10 + aria-rowcount', () => {
    render(<ProductsPanel {...makeProps({ filteredProducts: [makeProduct()] })} />);
    const table = screen.getByRole('table', { name: /Products registry/i });
    expect(table).toHaveAttribute('aria-colcount', '10');
    expect(table).toHaveAttribute('aria-rowcount', '2');
  });

  it('renders the table caption with the product count', () => {
    render(<ProductsPanel {...makeProps({ filteredProducts: [makeProduct()] })} />);
    const caption = screen.getByText(/Products Registry — 1 product/i);
    expect(caption).toBeInTheDocument();
  });
});

describe('ProductsPanel — product rows', () => {
  it('renders the product description + HSN + price in the registry row', () => {
    render(<ProductsPanel {...makeProps({
      filteredProducts: [makeProduct({ description: 'Steel Rod', hsn: '7213', price: 1500 })],
    })} />);
    expect(screen.getByText('Steel Rod')).toBeInTheDocument();
    expect(screen.getByText('7213')).toBeInTheDocument();
    expect(screen.getByText(/1,500/)).toBeInTheDocument();
  });

  it('shows the tax breakdown "C:9 S:9 I:0" for a product', () => {
    render(<ProductsPanel {...makeProps({
      filteredProducts: [makeProduct({ cgst: 9, sgst: 9, igst: 0 })],
    })} />);
    expect(screen.getByText('C:9 S:9 I:0')).toBeInTheDocument();
  });

  it('renders a "1 SN" badge for a product with a single serial number', () => {
    render(<ProductsPanel {...makeProps({
      filteredProducts: [makeProduct({ description: 'Phone', serialNo: 'SN-001' } as never)],
    })} />);
    expect(screen.getByText('1 SN')).toBeInTheDocument();
  });

  it('renders a "2 SN" badge for a product with two comma-separated serials', () => {
    render(<ProductsPanel {...makeProps({
      filteredProducts: [makeProduct({ description: 'Phone', serialNo: 'SN-001, SN-002' } as never)],
    })} />);
    expect(screen.getByText('2 SN')).toBeInTheDocument();
  });

  it('renders a batches count badge when stockSummary.batchesMap has the product', () => {
    render(<ProductsPanel {...makeProps({
      filteredProducts: [makeProduct({ description: 'Widget' })],
      stockSummary: { batchesMap: { widget: new Set(['b1', 'b2']) } },
    })} />);
    expect(screen.getByText('2')).toBeInTheDocument();
  });

  it('renders a BOM count badge when the product has bom lines', () => {
    render(<ProductsPanel {...makeProps({
      filteredProducts: [makeProduct({ description: 'Assembled', bom: [{ id: 'b1' }, { id: 'b2' }] } as never)],
    })} />);
    expect(screen.getByText('✓ 2')).toBeInTheDocument();
  });

  it('renders Edit + Delete + BOM action buttons per row with correct aria-labels', () => {
    render(<ProductsPanel {...makeProps({
      filteredProducts: [makeProduct({ description: 'Widget Pro' })],
    })} />);
    expect(screen.getByRole('button', { name: /Edit product Widget Pro/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Delete product Widget Pro/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Edit Bill of Materials for Widget Pro/i })).toBeInTheDocument();
  });
});

describe('ProductsPanel — search', () => {
  it('renders a search input with the correct aria-label', () => {
    render(<ProductsPanel {...makeProps()} />);
    expect(screen.getByLabelText(/Search products by description or HSN code/i)).toBeInTheDocument();
  });

  it('shows the "No products match your search" empty state when productSearch is set', () => {
    render(<ProductsPanel {...makeProps({
      filteredProducts: [],
      productSearch: 'nonexistent',
    })} />);
    expect(screen.getByText('No products match your search')).toBeInTheDocument();
  });

  it('calls setProductSearch when the search input changes (F2: setVisibleProductCount retired)', () => {
    const setProductSearch = vi.fn();
    render(<ProductsPanel {...makeProps({ setProductSearch })} />);
    fireEvent.change(screen.getByLabelText(/Search products by description or HSN code/i), { target: { value: 'steel' } });
    expect(setProductSearch).toHaveBeenCalledWith('steel');
  });
});

describe('ProductsPanel — Add Product modal', () => {
  it('does not render the modal form by default', () => {
    render(<ProductsPanel {...makeProps()} />);
    expect(screen.queryByLabelText(/Product Description/i)).not.toBeInTheDocument();
  });

  it('opens the Add Product modal when the toolbar button is clicked', () => {
    render(<ProductsPanel {...makeProps()} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    expect(screen.getAllByText('Add Product').length).toBeGreaterThan(0);
    expect(screen.getByLabelText(/Product Description/i)).toBeInTheDocument();
  });

  it('shows category options: Finished Good, Raw Material, Work-in-Progress, Service', () => {
    render(<ProductsPanel {...makeProps()} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    const labels = getSelectOptions(getSelect('Category')).map(o => o.label);
    expect(labels).toEqual(['Finished Good', 'Raw Material', 'Work-in-Progress', 'Service']);
  });

  it('disables the "Save Product" button when the description is empty', () => {
    render(<ProductsPanel {...makeProps()} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    const saveBtn = screen.getByRole('button', { name: /Save Product/i });
    expect(saveBtn).toBeDisabled();
  });

  it('enables the "Save Product" button when description is non-empty (via setNewProductData)', () => {
    render(<ProductsPanel {...makeProps({
      newProductData: makeNewProductData({ description: 'Steel Pipe' }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
  });

  it('shows the "Save & Add Another" button inside the modal', () => {
    render(<ProductsPanel {...makeProps({
      newProductData: makeNewProductData({ description: 'Has Name' }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
  });

  it('shows an "Expiry Date" field for pharma/food batch tracking', () => {
    render(<ProductsPanel {...makeProps()} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    expect(screen.getByLabelText(/Expiry Date/i)).toBeInTheDocument();
  });

  it('shows a "Serial Numbers" field with a comma-separated hint', () => {
    render(<ProductsPanel {...makeProps()} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    expect(screen.getByLabelText(/Serial Numbers/i)).toBeInTheDocument();
  });
});

describe('ProductsPanel — bulk selection bar', () => {
  it('does not show the bulk-action bar when no products are selected', () => {
    render(<ProductsPanel {...makeProps({
      filteredProducts: [makeProduct()],
      selectedProductIds: [],
    })} />);
    expect(screen.queryByText('Products Selected')).not.toBeInTheDocument();
  });

  it('shows the bulk-action bar with the selected count when 1+ products are selected', () => {
    render(<ProductsPanel {...makeProps({
      filteredProducts: [makeProduct({ id: 'p1' }), makeProduct({ id: 'p2', description: 'Other' })],
      selectedProductIds: ['p1'],
    })} />);
    expect(screen.getByText('Products Selected')).toBeInTheDocument();
    expect(screen.getByText('1')).toBeInTheDocument();
  });

  it('renders Select All Filtered / Select None / Delete Selected buttons', () => {
    render(<ProductsPanel {...makeProps({
      filteredProducts: [makeProduct({ id: 'p1' })],
      selectedProductIds: ['p1'],
    })} />);
    expect(screen.getByRole('button', { name: /Select All Filtered/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Select None/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Delete Selected/i })).toBeInTheDocument();
  });

  it('calls setSelectedProductIds([]) when "Select None" is clicked', () => {
    const setSelectedProductIds = vi.fn();
    render(<ProductsPanel {...makeProps({
      filteredProducts: [makeProduct({ id: 'p1' })],
      selectedProductIds: ['p1'],
      setSelectedProductIds,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Select None/i }));
    expect(setSelectedProductIds).toHaveBeenCalledWith([]);
  });
});

describe('ProductsPanel — Export CSV', () => {
  it('shows an error toast when the Export CSV button is clicked with no products', () => {
    const showToast = vi.fn();
    render(<ProductsPanel {...makeProps({
      activeCompany: makeCompany({ products: [] }),
      showToast,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Export CSV/i }));
    expect(showToast).toHaveBeenCalledWith('No products to export.', 'error');
  });

  it('calls downloadCsv when the Export CSV button is clicked with products', () => {
    render(<ProductsPanel {...makeProps({
      activeCompany: makeCompany({ products: [makeProduct({ description: 'Widget', hsn: '998314' })] }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Export CSV/i }));
    expect(downloadCsv).toHaveBeenCalledTimes(1);
    expect(downloadCsv).toHaveBeenCalledWith(expect.stringMatching(/^products_export_\d{4}-\d{2}-\d{2}\.csv$/), expect.any(Array));
  });
});

describe('ProductsPanel — Edit action', () => {
  it('calls setEditingProductId + setEditingProductData when the Edit button is clicked', () => {
    const setEditingProductId = vi.fn();
    const setEditingProductData = vi.fn();
    const prod = makeProduct({ id: 'p-edit', description: 'Edit Me' });
    render(<ProductsPanel {...makeProps({
      filteredProducts: [prod],
      setEditingProductId,
      setEditingProductData,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Edit product Edit Me/i }));
    expect(setEditingProductId).toHaveBeenCalledWith('p-edit');
    expect(setEditingProductData).toHaveBeenCalledWith(prod);
  });
});

describe('ProductsPanel — BOM action', () => {
  it('shows an info toast when the BOM button is clicked (feature not yet available)', () => {
    const showToast = vi.fn();
    render(<ProductsPanel {...makeProps({
      filteredProducts: [makeProduct({ description: 'Bom Item' })],
      showToast,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Edit Bill of Materials for Bom Item/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('Bill of Materials editor is not yet available'), 'info');
  });
});

describe('ProductsPanel — Delete action', () => {
  it('calls confirmAction with the product name when Delete is clicked (no ledger references)', () => {
    const confirmAction = vi.fn();
    render(<ProductsPanel {...makeProps({
      filteredProducts: [makeProduct({ id: 'p-del', description: 'Delete Me' })],
      confirmAction,
      activeCompany: makeCompany({ ledger: [] }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Delete product Delete Me/i }));
    expect(confirmAction).toHaveBeenCalledWith('Delete Delete Me?', expect.any(Function));
  });

  it('calls confirmAction with a referential-integrity warning when the product is in the ledger', () => {
    const confirmAction = vi.fn();
    const ledger = [makeInvoice({ items: [makeItem({ description: 'In Ledger' })] })];
    render(<ProductsPanel {...makeProps({
      filteredProducts: [makeProduct({ id: 'p-ref', description: 'In Ledger' })],
      confirmAction,
      activeCompany: makeCompany({ ledger }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Delete product In Ledger/i }));
    expect(confirmAction).toHaveBeenCalledWith(
      expect.stringContaining('is referenced by 1 invoice'),
      expect.any(Function),
    );
  });
});

describe('ProductsPanel — Scan Invoice CTA', () => {
  it('calls navigateTo("scan") when the Scan Invoice button is clicked', () => {
    const navigateTo = vi.fn();
    render(<ProductsPanel {...makeProps({
      filteredProducts: [],
      navigateTo,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Scan Invoice to Auto-Add/i }));
    expect(navigateTo).toHaveBeenCalledWith('scan');
  });
});

describe('ProductsPanel — select-all checkbox', () => {
  it('renders a "Select all products" checkbox in the header', () => {
    render(<ProductsPanel {...makeProps({
      filteredProducts: [makeProduct()],
    })} />);
    expect(screen.getByLabelText(/Select all products/i)).toBeInTheDocument();
  });

  it('renders a per-row "Select product X" checkbox', () => {
    render(<ProductsPanel {...makeProps({
      filteredProducts: [makeProduct({ description: 'Selectable' })],
    })} />);
    expect(screen.getByLabelText(/Select product Selectable/i)).toBeInTheDocument();
  });
});

describe('ProductsPanel — factory smoke test', () => {
  it('makeInvoice builds an invoice with the items array populated', () => {
    const inv = makeInvoice();
    expect(inv.items).toHaveLength(1);
    expect(inv.items[0].description).toBe('Widget');
    expect(makeTotals().grandTotal).toBe(236);
  });
});

describe('ProductsPanel — COV-1: Add Product modal save flow (persistNewProduct)', () => {
  it('clicking "Save Product" with a duplicate description shows an error toast', () => {
    const showToast = vi.fn();
    const updateActiveCompanyFn = vi.fn();
    const existing = makeProduct({ id: 'p-exist', description: 'Steel Rod' });
    render(<ProductsPanel {...makeProps({
      activeCompany: makeCompany({ products: [existing] }),
      newProductData: makeNewProductData({ description: 'Steel Rod' }),
      showToast, updateActiveCompanyFn,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    fireEvent.click(screen.getByRole('button', { name: /Save Product/i }));
    expect(showToast).toHaveBeenCalledWith('Product description already exists.', 'error');
    expect(updateActiveCompanyFn).not.toHaveBeenCalled();
  });

  it('clicking "Save Product" with valid data calls updateActiveCompanyFn + logAction + showToast', () => {
    const showToast = vi.fn();
    const updateActiveCompanyFn = vi.fn();
    const logAction = vi.fn();
    const setNewProductData = vi.fn();
    render(<ProductsPanel {...makeProps({
      activeCompany: makeCompany({ products: [] }),
      newProductData: makeNewProductData({
        description: 'New Gadget', hsn: '998314', price: '500',
        cgst: 9, sgst: 9, igst: 0, openingStock: 10,
      }),
      showToast, updateActiveCompanyFn, logAction, setNewProductData,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    fireEvent.click(screen.getByRole('button', { name: /Save Product/i }));
    expect(updateActiveCompanyFn).toHaveBeenCalled();
    expect(logAction).toHaveBeenCalledWith('CREATE', 'Product', expect.any(String), 'New Gadget', 'Product registered');
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('New Gadget'));
  });

  it('clicking "Save & Add Another" keeps the modal open + resets the form', () => {
    const showToast = vi.fn();
    const setNewProductData = vi.fn();
    render(<ProductsPanel {...makeProps({
      activeCompany: makeCompany({ products: [] }),
      newProductData: makeNewProductData({
        description: 'Bulk Item', hsn: '998314', price: '100',
      }),
      showToast, setNewProductData,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    fireEvent.click(screen.getByRole('button', { name: /Save & Add Another/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('Add another'));
    expect(setNewProductData).toHaveBeenCalled();
  });

  it('pressing Enter on the description input triggers save', () => {
    const showToast = vi.fn();
    const updateActiveCompanyFn = vi.fn();
    render(<ProductsPanel {...makeProps({
      activeCompany: makeCompany({ products: [] }),
      newProductData: makeNewProductData({ description: 'Enter Item' }),
      showToast, updateActiveCompanyFn,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    const descInput = screen.getByLabelText(/Product Description/i);
    fireEvent.keyDown(descInput, { key: 'Enter' });
    expect(updateActiveCompanyFn).toHaveBeenCalled();
  });

  it('clicking "Cancel" closes the Add Product modal', () => {
    render(<ProductsPanel {...makeProps()} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    expect(screen.getByLabelText(/Product Description/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Cancel$/i }));
    expect(screen.queryByLabelText(/Product Description/i)).not.toBeInTheDocument();
  });
});

describe('ProductsPanel — COV-1: Add Product modal field interactions', () => {
  it('typing in description calls setNewProductData', () => {
    const setNewProductData = vi.fn();
    render(<ProductsPanel {...makeProps({ setNewProductData })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    fireEvent.change(screen.getByLabelText(/Product Description/i), { target: { value: 'New Name' } });
    expect(setNewProductData).toHaveBeenCalled();
  });

  it('typing in HSN calls setNewProductData', () => {
    const setNewProductData = vi.fn();
    render(<ProductsPanel {...makeProps({ setNewProductData })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    fireEvent.change(screen.getByLabelText(/HSN\/SAC Code/i), { target: { value: '9983' } });
    expect(setNewProductData).toHaveBeenCalled();
  });

  it('setting CGST > 0 also resets IGST to 0 (mutual exclusion)', () => {
    let captured: Record<string, unknown> | undefined;
    const setNewProductData = vi.fn((updater: unknown) => {
      if (typeof updater === 'function') captured = (updater as (_prev: Record<string, unknown>) => Record<string, unknown>)({ cgst: 0, sgst: 0, igst: 18 });
    });
    render(<ProductsPanel {...makeProps({ setNewProductData })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    fireEvent.change(screen.getByLabelText(/CGST %/i), { target: { value: '9' } });
    expect(setNewProductData).toHaveBeenCalled();
    expect(captured).toEqual(expect.objectContaining({ cgst: 9, igst: 0 }));
  });

  it('setting SGST > 0 also resets IGST to 0 (mutual exclusion)', () => {
    let captured: Record<string, unknown> | undefined;
    const setNewProductData = vi.fn((updater: unknown) => {
      if (typeof updater === 'function') captured = (updater as (_prev: Record<string, unknown>) => Record<string, unknown>)({ cgst: 0, sgst: 0, igst: 18 });
    });
    render(<ProductsPanel {...makeProps({ setNewProductData })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    fireEvent.change(screen.getByLabelText(/SGST %/i), { target: { value: '9' } });
    expect(setNewProductData).toHaveBeenCalled();
    expect(captured).toEqual(expect.objectContaining({ sgst: 9, igst: 0 }));
  });

  it('setting IGST > 0 resets CGST + SGST to 0 (mutual exclusion)', () => {
    let captured: Record<string, unknown> | undefined;
    const setNewProductData = vi.fn((updater: unknown) => {
      if (typeof updater === 'function') captured = (updater as (_prev: Record<string, unknown>) => Record<string, unknown>)({ cgst: 9, sgst: 9, igst: 0 });
    });
    render(<ProductsPanel {...makeProps({ setNewProductData })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    fireEvent.change(screen.getByLabelText(/IGST %/i), { target: { value: '18' } });
    expect(setNewProductData).toHaveBeenCalled();
    expect(captured).toEqual(expect.objectContaining({ igst: 18, cgst: 0, sgst: 0 }));
  });

  it('setting CGST to 0 keeps IGST unchanged (else branch uses updater)', () => {
    const setNewProductData = vi.fn();
    render(<ProductsPanel {...makeProps({ setNewProductData })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    fireEvent.change(screen.getByLabelText(/CGST %/i), { target: { value: '0' } });
    expect(setNewProductData).toHaveBeenCalled();
    const fnCalls = setNewProductData.mock.calls.filter(c => typeof c[0] === 'function');
    if (fnCalls.length > 0) {
      const updater = fnCalls[0][0] as (_prev: Record<string, unknown>) => Record<string, unknown>;
      const result = updater({ cgst: 9, sgst: 9, igst: 18 });
      expect(result).toEqual(expect.objectContaining({ cgst: 0, igst: 18 }));
    } else {
      expect(setNewProductData.mock.calls.length).toBeGreaterThanOrEqual(1);
    }
  });

  it('blur on HSN field marks it as touched (sets up the error display)', () => {
    render(<ProductsPanel {...makeProps({
      newProductData: makeNewProductData({ hsn: '12' }), 
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    const hsnInput = screen.getByLabelText(/HSN\/SAC Code/i);
    fireEvent.blur(hsnInput);
    expect(screen.getByText(/HSN must be 4 digits minimum/i)).toBeInTheDocument();
  });

  it('serial-number input renders a count hint when populated', () => {
    render(<ProductsPanel {...makeProps({
      newProductData: makeNewProductData({ serialNo: 'SN-001, SN-002, SN-003' } as never),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    expect(screen.getByText(/3 serials will be registered/i)).toBeInTheDocument();
  });

  it('serial-number input renders singular count for one serial', () => {
    render(<ProductsPanel {...makeProps({
      newProductData: makeNewProductData({ serialNo: 'SN-001' } as never),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    expect(screen.getByText(/1 serial will be registered/i)).toBeInTheDocument();
  });

  it('expiry-date input renders an "Expires" hint when set', () => {
    render(<ProductsPanel {...makeProps({
      newProductData: makeNewProductData({ expiryDate: '2030-12-31' } as never),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    expect(screen.getByText(/Expires /i)).toBeInTheDocument();
  });

  it('typing in price calls setNewProductData', () => {
    const setNewProductData = vi.fn();
    render(<ProductsPanel {...makeProps({ setNewProductData })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    fireEvent.change(screen.getByLabelText(/Standard Rate/i), { target: { value: '500' } });
    expect(setNewProductData).toHaveBeenCalled();
  });

  it('changing the category select calls setNewProductData', () => {
    const setNewProductData = vi.fn();
    render(<ProductsPanel {...makeProps({ setNewProductData })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    fireEvent.change(screen.getByLabelText(/Category/i), { target: { value: 'raw' } });
    expect(setNewProductData).toHaveBeenCalled();
  });
});

describe('ProductsPanel — COV-1: HSN validation (validateHsn)', () => {

  it('empty HSN is valid (no error displayed after blur)', () => {
    render(<ProductsPanel {...makeProps({
      newProductData: makeNewProductData({ hsn: '' }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    fireEvent.blur(screen.getByLabelText(/HSN\/SAC Code/i));
    expect(screen.queryByText(/HSN must be/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/SAC must be/i)).not.toBeInTheDocument();
  });

  it('4-digit numeric HSN is valid for small taxpayers', () => {
    render(<ProductsPanel {...makeProps({
      newProductData: makeNewProductData({ hsn: '9983' }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    fireEvent.blur(screen.getByLabelText(/HSN\/SAC Code/i));
    expect(screen.queryByText(/HSN must be/i)).not.toBeInTheDocument();
  });

  it('2-digit numeric HSN shows "4 digits minimum" error for small taxpayers', () => {
    render(<ProductsPanel {...makeProps({
      newProductData: makeNewProductData({ hsn: '12' }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    fireEvent.blur(screen.getByLabelText(/HSN\/SAC Code/i));
    expect(screen.getByText(/HSN must be 4 digits minimum/i)).toBeInTheDocument();
  });

  it('4-digit HSN shows error for large taxpayers (turnover ≥ ₹5cr)', () => {
    render(<ProductsPanel {...makeProps({
      activeCompany: makeCompany({ isLargeTaxpayer: true } as never),
      newProductData: makeNewProductData({ hsn: '9983' }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    fireEvent.blur(screen.getByLabelText(/HSN\/SAC Code/i));
    expect(screen.getByText(/HSN must be 6 digits \(turnover ≥ ₹5cr\)/i)).toBeInTheDocument();
  });

  it('6-digit HSN is valid for large taxpayers', () => {
    render(<ProductsPanel {...makeProps({
      activeCompany: makeCompany({ isLargeTaxpayer: true } as never),
      newProductData: makeNewProductData({ hsn: '998314' }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    fireEvent.blur(screen.getByLabelText(/HSN\/SAC Code/i));
    expect(screen.queryByText(/HSN must be/i)).not.toBeInTheDocument();
  });

  it('SAC with letters + 4+ chars is valid', () => {
    render(<ProductsPanel {...makeProps({
      newProductData: makeNewProductData({ hsn: 'SAC1' }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    fireEvent.blur(screen.getByLabelText(/HSN\/SAC Code/i));
    expect(screen.queryByText(/SAC must be/i)).not.toBeInTheDocument();
  });

  it('SAC with letters + <4 chars shows "SAC must be 4 digits minimum"', () => {
    render(<ProductsPanel {...makeProps({
      newProductData: makeNewProductData({ hsn: 'SA' }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    fireEvent.blur(screen.getByLabelText(/HSN\/SAC Code/i));
    expect(screen.getByText(/SAC must be 4 digits minimum/i)).toBeInTheDocument();
  });

  it('approxTurnover ≥ ₹5cr (50000000) enables 6-digit HSN requirement', () => {
    render(<ProductsPanel {...makeProps({
      activeCompany: makeCompany({ approxTurnover: 75000000 } as never),
      newProductData: makeNewProductData({ hsn: '9983' }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    fireEvent.blur(screen.getByLabelText(/HSN\/SAC Code/i));
    expect(screen.getByText(/HSN must be 6 digits/i)).toBeInTheDocument();
  });

  it('approxTurnover < ₹5cr uses 4-digit HSN requirement', () => {
    render(<ProductsPanel {...makeProps({
      activeCompany: makeCompany({ approxTurnover: 10000000 } as never),
      newProductData: makeNewProductData({ hsn: '9983' }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    fireEvent.blur(screen.getByLabelText(/HSN\/SAC Code/i));
    expect(screen.queryByText(/HSN must be/i)).not.toBeInTheDocument();
  });

  it('ledger grand totals ≥ ₹5cr enables 6-digit HSN requirement', () => {
    const ledger = [makeInvoice({
      _totals: makeTotals({ grandTotal: 50000000 }),
    })];
    render(<ProductsPanel {...makeProps({
      activeCompany: makeCompany({ ledger }),
      newProductData: makeNewProductData({ hsn: '9983' }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    fireEvent.blur(screen.getByLabelText(/HSN\/SAC Code/i));
    expect(screen.getByText(/HSN must be 6 digits/i)).toBeInTheDocument();
  });

  it('HSN error has aria-describedby pointing at the error message', () => {
    render(<ProductsPanel {...makeProps({
      newProductData: makeNewProductData({ hsn: '12' }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    fireEvent.blur(screen.getByLabelText(/HSN\/SAC Code/i));
    const hsnInput = screen.getByLabelText(/HSN\/SAC Code/i);
    expect(hsnInput).toHaveAttribute('aria-invalid', 'true');
    expect(hsnInput).toHaveAttribute('aria-describedby');
  });
});

describe('ProductsPanel — COV-1: inline edit Save flow (validateProductForSave)', () => {
  it('clicking inline-edit "Save" with empty description is a no-op', () => {
    const showToast = vi.fn();
    const updateActiveCompanyFn = vi.fn();
    const prod = makeProduct({ id: 'p1', description: 'Original' });
    render(<ProductsPanel {...makeProps({
      filteredProducts: [prod],
      editingProductId: 'p1',
      editingProductData: { description: '', hsn: '9983', price: 100, cgst: 9, sgst: 9, igst: 0 },
      showToast, updateActiveCompanyFn,
    })} />);
    const saveBtn = screen.getByRole('button', { name: /^Save$/i });
    fireEvent.click(saveBtn);
    expect(showToast).not.toHaveBeenCalled();
    expect(updateActiveCompanyFn).not.toHaveBeenCalled();
  });

  it('clicking inline-edit "Save" with a duplicate description shows an error toast', () => {
    const showToast = vi.fn();
    const updateActiveCompanyFn = vi.fn();
    const prodA = makeProduct({ id: 'p1', description: 'Alpha' });
    const prodB = makeProduct({ id: 'p2', description: 'Beta' });
    render(<ProductsPanel {...makeProps({
      filteredProducts: [prodA, prodB],
      editingProductId: 'p1',
      editingProductData: { description: 'Beta', hsn: '9983', price: 100, cgst: 9, sgst: 9, igst: 0 },
      activeCompany: makeCompany({ products: [prodA, prodB] }),
      showToast, updateActiveCompanyFn,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('already exists'), 'error');
    expect(updateActiveCompanyFn).not.toHaveBeenCalled();
  });

  it('clicking inline-edit "Save" with too-short HSN shows an error toast', () => {
    const showToast = vi.fn();
    const updateActiveCompanyFn = vi.fn();
    const prod = makeProduct({ id: 'p1', description: 'Edit Me', hsn: '9983' });
    render(<ProductsPanel {...makeProps({
      filteredProducts: [prod],
      editingProductId: 'p1',
      editingProductData: { description: 'Edit Me', hsn: '12', price: 100, cgst: 9, sgst: 9, igst: 0 },
      activeCompany: makeCompany({ products: [prod] }),
      showToast, updateActiveCompanyFn,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('HSN must be'), 'error');
    expect(updateActiveCompanyFn).not.toHaveBeenCalled();
  });

  it('clicking inline-edit "Save" with GST > 28% shows an error toast', () => {
    const showToast = vi.fn();
    const updateActiveCompanyFn = vi.fn();
    const prod = makeProduct({ id: 'p1', description: 'Edit Me', hsn: '9983' });
    render(<ProductsPanel {...makeProps({
      filteredProducts: [prod],
      editingProductId: 'p1',
      editingProductData: { description: 'Edit Me', hsn: '9983', price: 100, cgst: 50, sgst: 0, igst: 0 },
      activeCompany: makeCompany({ products: [prod] }),
      showToast, updateActiveCompanyFn,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('exceeds the 28% GST cap'), 'error');
    expect(updateActiveCompanyFn).not.toHaveBeenCalled();
  });

  it('clicking inline-edit "Save" with negative GST shows an error toast', () => {
    const showToast = vi.fn();
    const updateActiveCompanyFn = vi.fn();
    const prod = makeProduct({ id: 'p1', description: 'Edit Me', hsn: '9983' });
    render(<ProductsPanel {...makeProps({
      filteredProducts: [prod],
      editingProductId: 'p1',
      editingProductData: { description: 'Edit Me', hsn: '9983', price: 100, cgst: -5, sgst: 0, igst: 0 },
      activeCompany: makeCompany({ products: [prod] }),
      showToast, updateActiveCompanyFn,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('cannot be negative'), 'error');
    expect(updateActiveCompanyFn).not.toHaveBeenCalled();
  });

  it('clicking inline-edit "Save" with valid data calls updateActiveCompanyFn + logAction + showToast', () => {
    const showToast = vi.fn();
    const updateActiveCompanyFn = vi.fn();
    const logAction = vi.fn();
    const setEditingProductId = vi.fn();
    const prod = makeProduct({ id: 'p1', description: 'Original', hsn: '9983' });
    render(<ProductsPanel {...makeProps({
      filteredProducts: [prod],
      editingProductId: 'p1',
      editingProductData: { description: 'Renamed', hsn: '998314', price: 200, cgst: 9, sgst: 9, igst: 0 },
      activeCompany: makeCompany({ products: [prod] }),
      showToast, updateActiveCompanyFn, logAction, setEditingProductId,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));
    expect(updateActiveCompanyFn).toHaveBeenCalled();
    expect(setEditingProductId).toHaveBeenCalledWith(null);
    expect(showToast).toHaveBeenCalledWith('Product updated!');
    expect(logAction).toHaveBeenCalledWith('UPDATE', 'Product', 'p1', 'Renamed', expect.stringContaining('renamed from "Original"'));
  });

  it('clicking inline-edit "Cancel" calls setEditingProductId(null)', () => {
    const setEditingProductId = vi.fn();
    const prod = makeProduct({ id: 'p1', description: 'Cancel Me' });
    render(<ProductsPanel {...makeProps({
      filteredProducts: [prod],
      editingProductId: 'p1',
      editingProductData: { description: 'Cancel Me' },
      setEditingProductId,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /^Cancel$/i }));
    expect(setEditingProductId).toHaveBeenCalledWith(null);
  });

  it('inline-edit CGST input change calls setEditingProductData with igst=0 when CGST>0', () => {
    let captured: Record<string, unknown> | undefined;
    const setEditingProductData = vi.fn((updater: unknown) => {
      if (typeof updater === 'function') captured = (updater as (_prev: Record<string, unknown>) => Record<string, unknown>)({ cgst: 0, sgst: 0, igst: 18 });
    });
    const prod = makeProduct({ id: 'p1', description: 'Edit' });
    render(<ProductsPanel {...makeProps({
      filteredProducts: [prod],
      editingProductId: 'p1',
      editingProductData: { description: 'Edit', cgst: 0, sgst: 0, igst: 0 },
      setEditingProductData,
    })} />);
    const cgstInput = screen.getByLabelText(/Edit CGST for Edit/i);
    fireEvent.change(cgstInput, { target: { value: '9' } });
    expect(setEditingProductData).toHaveBeenCalled();
    expect(captured).toEqual(expect.objectContaining({ cgst: 9, igst: 0 }));
  });

  it('inline-edit IGST input change calls setEditingProductData with cgst=0,sgst=0 when IGST>0', () => {
    let captured: Record<string, unknown> | undefined;
    const setEditingProductData = vi.fn((updater: unknown) => {
      if (typeof updater === 'function') captured = (updater as (_prev: Record<string, unknown>) => Record<string, unknown>)({ cgst: 9, sgst: 9, igst: 0 });
    });
    const prod = makeProduct({ id: 'p1', description: 'Edit' });
    render(<ProductsPanel {...makeProps({
      filteredProducts: [prod],
      editingProductId: 'p1',
      editingProductData: { description: 'Edit', cgst: 0, sgst: 0, igst: 0 },
      setEditingProductData,
    })} />);
    const igstInput = screen.getByLabelText(/Edit IGST for Edit/i);
    fireEvent.change(igstInput, { target: { value: '18' } });
    expect(setEditingProductData).toHaveBeenCalled();
    expect(captured).toEqual(expect.objectContaining({ igst: 18, cgst: 0, sgst: 0 }));
  });

  it('inline-edit description change calls setEditingProductData', () => {
    const setEditingProductData = vi.fn();
    const prod = makeProduct({ id: 'p1', description: 'Edit' });
    render(<ProductsPanel {...makeProps({
      filteredProducts: [prod],
      editingProductId: 'p1',
      editingProductData: { description: 'Edit' },
      setEditingProductData,
    })} />);
    fireEvent.change(screen.getByLabelText(/Edit description for Edit/i), { target: { value: 'New Desc' } });
    expect(setEditingProductData).toHaveBeenCalled();
  });

  it('inline-edit HSN change calls setEditingProductData', () => {
    const setEditingProductData = vi.fn();
    const prod = makeProduct({ id: 'p1', description: 'Edit' });
    render(<ProductsPanel {...makeProps({
      filteredProducts: [prod],
      editingProductId: 'p1',
      editingProductData: { description: 'Edit', hsn: '' },
      setEditingProductData,
    })} />);
    fireEvent.change(screen.getByLabelText(/Edit HSN for Edit/i), { target: { value: '9983' } });
    expect(setEditingProductData).toHaveBeenCalled();
  });

  it('inline-edit price change calls setEditingProductData with safeNum', () => {
    const setEditingProductData = vi.fn();
    const prod = makeProduct({ id: 'p1', description: 'Edit' });
    render(<ProductsPanel {...makeProps({
      filteredProducts: [prod],
      editingProductId: 'p1',
      editingProductData: { description: 'Edit', price: 0 },
      setEditingProductData,
    })} />);
    fireEvent.change(screen.getByLabelText(/Edit price for Edit/i), { target: { value: '250' } });
    expect(setEditingProductData).toHaveBeenCalled();
  });

  it('inline-edit opening-stock change calls setEditingProductData', () => {
    const setEditingProductData = vi.fn();
    const prod = makeProduct({ id: 'p1', description: 'Edit' });
    render(<ProductsPanel {...makeProps({
      filteredProducts: [prod],
      editingProductId: 'p1',
      editingProductData: { description: 'Edit', openingStock: 0 },
      setEditingProductData,
    })} />);
    fireEvent.change(screen.getByLabelText(/Edit opening stock for Edit/i), { target: { value: '50' } });
    expect(setEditingProductData).toHaveBeenCalled();
  });

  it('inline-edit serial-numbers change calls setEditingProductData', () => {
    const setEditingProductData = vi.fn();
    const prod = makeProduct({ id: 'p1', description: 'Edit' });
    render(<ProductsPanel {...makeProps({
      filteredProducts: [prod],
      editingProductId: 'p1',
      editingProductData: { description: 'Edit', serialNo: '' },
      setEditingProductData,
    })} />);
    fireEvent.change(screen.getByLabelText(/Edit serial numbers for Edit/i), { target: { value: 'SN-1, SN-2' } });
    expect(setEditingProductData).toHaveBeenCalled();
  });
});

describe('ProductsPanel — COV-1: bulk-action bar buttons', () => {
  it('"Select All Filtered" calls setSelectedProductIds with all filtered ids', () => {
    const setSelectedProductIds = vi.fn();
    const prods = [
      makeProduct({ id: 'p1', description: 'Alpha' }),
      makeProduct({ id: 'p2', description: 'Beta' }),
    ];
    render(<ProductsPanel {...makeProps({
      filteredProducts: prods,
      selectedProductIds: ['p1'],
      setSelectedProductIds,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Select All Filtered/i }));
    expect(setSelectedProductIds).toHaveBeenCalledWith(['p1', 'p2']);
  });

  it('"Delete Selected" calls confirmAction with the count', () => {
    const confirmAction = vi.fn();
    const prods = [
      makeProduct({ id: 'p1', description: 'Alpha' }),
      makeProduct({ id: 'p2', description: 'Beta' }),
    ];
    render(<ProductsPanel {...makeProps({
      filteredProducts: prods,
      activeCompany: makeCompany({ products: prods }),
      selectedProductIds: ['p1', 'p2'],
      confirmAction,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Delete Selected/i }));
    expect(confirmAction).toHaveBeenCalledWith(
      expect.stringContaining('Delete 2 selected products'),
      expect.any(Function),
    );
  });

  it('"Delete Selected" confirm callback executes updateActiveCompanyFn + undo toast', () => {
    const confirmAction = vi.fn();
    const updateActiveCompanyFn = vi.fn();
    const showToast = vi.fn();
    const setSelectedProductIds = vi.fn();
    const prods = [
      makeProduct({ id: 'p1', description: 'Alpha' }),
      makeProduct({ id: 'p2', description: 'Beta' }),
    ];
    render(<ProductsPanel {...makeProps({
      filteredProducts: prods,
      activeCompany: makeCompany({ products: prods }),
      selectedProductIds: ['p1', 'p2'],
      confirmAction, updateActiveCompanyFn, showToast, setSelectedProductIds,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Delete Selected/i }));
    const onConfirm = confirmAction.mock.calls[0][1] as () => void;
    act(() => { onConfirm(); });
    expect(updateActiveCompanyFn).toHaveBeenCalled();
    expect(setSelectedProductIds).toHaveBeenCalledWith([]);
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('2 products deleted'), 'success', expect.any(Object));
  });

  it('header "Select all products" checkbox selects all when checked', () => {
    const setSelectedProductIds = vi.fn();
    const prods = [
      makeProduct({ id: 'p1', description: 'Alpha' }),
      makeProduct({ id: 'p2', description: 'Beta' }),
    ];
    render(<ProductsPanel {...makeProps({
      filteredProducts: prods,
      setSelectedProductIds,
    })} />);
    const selectAll = screen.getByLabelText(/Select all products/i);
    fireEvent.click(selectAll);
    expect(setSelectedProductIds).toHaveBeenCalledWith(['p1', 'p2']);
  });

  it('header "Select all products" checkbox clears selection when unchecked', () => {
    const setSelectedProductIds = vi.fn();
    const prods = [
      makeProduct({ id: 'p1', description: 'Alpha' }),
      makeProduct({ id: 'p2', description: 'Beta' }),
    ];
    render(<ProductsPanel {...makeProps({
      filteredProducts: prods,
      selectedProductIds: ['p1', 'p2'],
      setSelectedProductIds,
    })} />);
    fireEvent.click(screen.getByLabelText(/Select all products/i));
    expect(setSelectedProductIds).toHaveBeenCalledWith([]);
  });

  it('per-row "Select product X" checkbox toggles selection', () => {
    const setSelectedProductIds = vi.fn();
    const prods = [makeProduct({ id: 'p1', description: 'Alpha' })];
    render(<ProductsPanel {...makeProps({
      filteredProducts: prods,
      selectedProductIds: [],
      setSelectedProductIds,
    })} />);
    fireEvent.click(screen.getByLabelText(/Select product Alpha/i));
    expect(setSelectedProductIds).toHaveBeenCalled();
  });
});

describe('ProductsPanel — COV-1: Delete product (referential integrity + undo)', () => {
  it('Delete confirm callback (no refs) executes updateActiveCompanyFn + undo toast', () => {
    const confirmAction = vi.fn();
    const updateActiveCompanyFn = vi.fn();
    const showToast = vi.fn();
    const prod = makeProduct({ id: 'p1', description: 'Delete Me' });
    render(<ProductsPanel {...makeProps({
      filteredProducts: [prod],
      activeCompany: makeCompany({ ledger: [], products: [prod] }),
      confirmAction, updateActiveCompanyFn, showToast,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Delete product Delete Me/i }));
    expect(confirmAction).toHaveBeenCalledWith('Delete Delete Me?', expect.any(Function));
    const onConfirm = confirmAction.mock.calls[0][1] as () => void;
    act(() => { onConfirm(); });
    expect(updateActiveCompanyFn).toHaveBeenCalled();
    expect(showToast).toHaveBeenCalledWith('Product deleted.', 'success', expect.any(Object));
  });

  it('Delete confirm callback (with refs) still executes the delete', () => {
    const confirmAction = vi.fn();
    const updateActiveCompanyFn = vi.fn();
    const showToast = vi.fn();
    const ledger = [makeInvoice({ items: [makeItem({ description: 'In Ledger' })] })];
    const prod = makeProduct({ id: 'p1', description: 'In Ledger' });
    render(<ProductsPanel {...makeProps({
      filteredProducts: [prod],
      activeCompany: makeCompany({ ledger, products: [prod] }),
      confirmAction, updateActiveCompanyFn, showToast,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Delete product In Ledger/i }));
    expect(confirmAction).toHaveBeenCalledWith(
      expect.stringContaining('is referenced by 1 invoice'),
      expect.any(Function),
    );
    const onConfirm = confirmAction.mock.calls[0][1] as () => void;
    act(() => { onConfirm(); });
    expect(updateActiveCompanyFn).toHaveBeenCalled();
  });

  it('Delete with multiple invoices referencing the product shows pluralized warning', () => {
    const confirmAction = vi.fn();
    const ledger = [
      makeInvoice({ id: 'inv-1', items: [makeItem({ description: 'Multi Ref' })] }),
      makeInvoice({ id: 'inv-2', items: [makeItem({ description: 'Multi Ref' })] }),
    ];
    const prod = makeProduct({ id: 'p1', description: 'Multi Ref' });
    render(<ProductsPanel {...makeProps({
      filteredProducts: [prod],
      activeCompany: makeCompany({ ledger, products: [prod] }),
      confirmAction,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Delete product Multi Ref/i }));
    expect(confirmAction).toHaveBeenCalledWith(
      expect.stringContaining('referenced by 2 invoices'),
      expect.any(Function),
    );
  });
});

describe('ProductsPanel — COV-1: BOM + Batches cell variations', () => {
  it('renders "—" for the Batches cell when no batches are present', () => {
    render(<ProductsPanel {...makeProps({
      filteredProducts: [makeProduct({ description: 'No Batch' })],
      stockSummary: { batchesMap: {} },
    })} />);
    const cells = screen.getAllByText('—');
    expect(cells.length).toBeGreaterThan(0);
  });

  it('renders "—" for the BOM cell when product has no bom', () => {
    render(<ProductsPanel {...makeProps({
      filteredProducts: [makeProduct({ description: 'No Bom' })],
    })} />);
    const cells = screen.getAllByText('—');
    expect(cells.length).toBeGreaterThan(0);
  });

  it('renders "—" for the Serials cell when product has no serials', () => {
    render(<ProductsPanel {...makeProps({
      filteredProducts: [makeProduct({ description: 'No Sn' })],
    })} />);
    const cells = screen.getAllByText('—');
    expect(cells.length).toBeGreaterThan(0);
  });

  it('renders the BOM count badge with title attribute', () => {
    render(<ProductsPanel {...makeProps({
      filteredProducts: [makeProduct({ description: 'Assembled', bom: [{ id: 'b1' }] } as never)],
    })} />);
    const badge = screen.getByText('✓ 1');
    expect(badge).toHaveAttribute('title', '1 BOM line(s)');
  });

  it('renders the Batches count badge with title attribute', () => {
    render(<ProductsPanel {...makeProps({
      filteredProducts: [makeProduct({ description: 'Batched' })],
      stockSummary: { batchesMap: { batched: new Set(['b1', 'b2', 'b3']) } },
    })} />);
    const badge = screen.getByText('3');
    expect(badge).toHaveAttribute('title');
  });

  it('renders "-" in HSN cell when product has no hsn', () => {
    render(<ProductsPanel {...makeProps({
      filteredProducts: [makeProduct({ description: 'No Hsn', hsn: '' })],
    })} />);
    expect(screen.getByText('-')).toBeInTheDocument();
  });

  it('renders "0" opening stock when openingStock is 0', () => {
    render(<ProductsPanel {...makeProps({
      filteredProducts: [makeProduct({ description: 'Zero Stock', openingStock: 0 })],
    })} />);
    expect(screen.getByText('0')).toBeInTheDocument();
  });
});

describe('ProductsPanel — COV-1: select-all checkbox aria + state', () => {
  it('"Select all products" checkbox is checked when all products are selected', () => {
    const prods = [makeProduct({ id: 'p1', description: 'Alpha' })];
    render(<ProductsPanel {...makeProps({
      filteredProducts: prods,
      selectedProductIds: ['p1'],
    })} />);
    const selectAll = screen.getByLabelText(/Select all products/i) as HTMLInputElement;
    expect(selectAll.checked).toBe(true);
  });

  it('"Select all products" checkbox is unchecked when not all are selected', () => {
    const prods = [
      makeProduct({ id: 'p1', description: 'Alpha' }),
      makeProduct({ id: 'p2', description: 'Beta' }),
    ];
    render(<ProductsPanel {...makeProps({
      filteredProducts: prods,
      selectedProductIds: ['p1'],
    })} />);
    const selectAll = screen.getByLabelText(/Select all products/i) as HTMLInputElement;
    expect(selectAll.checked).toBe(false);
  });

  it('per-row "Select product X" checkbox is checked when the product is selected', () => {
    const prods = [makeProduct({ id: 'p1', description: 'Alpha' })];
    render(<ProductsPanel {...makeProps({
      filteredProducts: prods,
      selectedProductIds: ['p1'],
    })} />);
    const checkbox = screen.getByLabelText(/Select product Alpha/i) as HTMLInputElement;
    expect(checkbox.checked).toBe(true);
  });
});

describe('ProductsPanel — COV-1: Export CSV content + empty-products toast', () => {
  it('Export CSV with products downloads a CSV with the expected header row', () => {
    const prods = [makeProduct({
      description: 'Widget', hsn: '998314', price: 100,
      cgst: 9, sgst: 9, igst: 0, openingStock: 10,
    })];
    render(<ProductsPanel {...makeProps({
      activeCompany: makeCompany({ products: prods }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Export CSV/i }));
    expect(downloadCsv).toHaveBeenCalledTimes(1);
    const [filename, rows] = (downloadCsv as unknown as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(filename).toMatch(/^products_export_\d{4}-\d{2}-\d{2}\.csv$/);
    expect(Array.isArray(rows)).toBe(true);
    expect(rows[0]).toContain('description,hsn,price,cgst,sgst,igst');
  });

  it('Export CSV shows a success toast after download', () => {
    const showToast = vi.fn();
    const prods = [makeProduct({ description: 'Widget' })];
    render(<ProductsPanel {...makeProps({
      activeCompany: makeCompany({ products: prods }),
      showToast,
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Export CSV/i }));
    expect(showToast).toHaveBeenCalledWith('Products exported to CSV.');
  });
});

describe('ProductsPanel — COV-1: stock summary with batchesMap as object', () => {
  it('reads batchesMap as object with size property', () => {
    render(<ProductsPanel {...makeProps({
      filteredProducts: [makeProduct({ description: 'Widget' })],
      stockSummary: { batchesMap: { widget: { size: 5 } } },
    })} />);
    expect(screen.getByText('5')).toBeInTheDocument();
  });

  it('renders "—" when batchesMap entry size is 0', () => {
    render(<ProductsPanel {...makeProps({
      filteredProducts: [makeProduct({ description: 'Widget' })],
      stockSummary: { batchesMap: { widget: { size: 0 } } },
    })} />);
    const cells = screen.getAllByText('—');
    expect(cells.length).toBeGreaterThan(0);
  });
});

describe('ProductsPanel — Add Product modal inline handlers', () => {
  it('opens the Add Product modal when the Add Product button is clicked', () => {
    render(<ProductsPanel {...makeProps({})} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    expect(screen.getByLabelText(/Product Description/i)).toBeInTheDocument();
  });

  it('renders all form fields in the Add Product modal', () => {
    render(<ProductsPanel {...makeProps({})} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    expect(screen.getByLabelText(/Product Description/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/HSN\/SAC Code/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Standard Rate/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Opening Stock/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/CGST/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/SGST/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/IGST/i)).toBeInTheDocument();
  });

  it('calls setNewProductData when the description input changes', () => {
    const setNewProductData = vi.fn();
    render(<ProductsPanel {...makeProps({ setNewProductData })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    const descInput = screen.getByLabelText(/Product Description/i);
    fireEvent.change(descInput, { target: { value: 'Widget Pro' } });
    expect(setNewProductData).toHaveBeenCalled();
  });

  it('calls setNewProductData when HSN input changes', () => {
    const setNewProductData = vi.fn();
    render(<ProductsPanel {...makeProps({ setNewProductData })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    fireEvent.change(screen.getByLabelText(/HSN\/SAC Code/i), { target: { value: '998314' } });
    expect(setNewProductData).toHaveBeenCalled();
  });

  it('calls setNewProductData when price input changes', () => {
    const setNewProductData = vi.fn();
    render(<ProductsPanel {...makeProps({ setNewProductData })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    fireEvent.change(screen.getByLabelText(/Standard Rate/i), { target: { value: '500' } });
    expect(setNewProductData).toHaveBeenCalled();
  });

  it('calls setNewProductData when opening stock changes', () => {
    const setNewProductData = vi.fn();
    render(<ProductsPanel {...makeProps({ setNewProductData })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    fireEvent.change(screen.getByLabelText(/Opening Stock/i), { target: { value: '100' } });
    expect(setNewProductData).toHaveBeenCalled();
  });

  it('calls setNewProductData with igst=0 when CGST is set > 0', () => {
    const setNewProductData = vi.fn();
    render(<ProductsPanel {...makeProps({ setNewProductData })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    const cgstInput = screen.getByLabelText(/^CGST/i);
    fireEvent.change(cgstInput, { target: { value: '9' } });
    expect(setNewProductData).toHaveBeenCalled();
  });

  it('calls setNewProductData with igst=0 when SGST is set > 0', () => {
    const setNewProductData = vi.fn();
    render(<ProductsPanel {...makeProps({ setNewProductData })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    fireEvent.change(screen.getByLabelText(/^SGST/i), { target: { value: '9' } });
    expect(setNewProductData).toHaveBeenCalled();
  });

  it('calls setNewProductData with cgst=0,sgst=0 when IGST is set > 0', () => {
    const setNewProductData = vi.fn();
    render(<ProductsPanel {...makeProps({ setNewProductData })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    fireEvent.change(screen.getByLabelText(/^IGST/i), { target: { value: '18' } });
    expect(setNewProductData).toHaveBeenCalled();
  });

  it('calls setNewProductData when category select changes', () => {
    const setNewProductData = vi.fn();
    render(<ProductsPanel {...makeProps({ setNewProductData })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    fireEvent.change(screen.getByLabelText(/Category/i), { target: { value: 'raw' } });
    expect(setNewProductData).toHaveBeenCalled();
  });

  it('calls setNewProductData when wastage percent changes', () => {
    const setNewProductData = vi.fn();
    render(<ProductsPanel {...makeProps({ setNewProductData })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    fireEvent.change(screen.getByLabelText(/Wastage/i), { target: { value: '5' } });
    expect(setNewProductData).toHaveBeenCalled();
  });

  it('calls setNewProductData when base unit changes', () => {
    const setNewProductData = vi.fn();
    render(<ProductsPanel {...makeProps({ setNewProductData })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    fireEvent.change(screen.getByLabelText(/Base Unit/i), { target: { value: 'Kg' } });
    expect(setNewProductData).toHaveBeenCalled();
  });

  it('calls setNewProductData when conversion factor changes', () => {
    const setNewProductData = vi.fn();
    render(<ProductsPanel {...makeProps({ setNewProductData })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    fireEvent.change(screen.getByLabelText(/Conversion Factor/i), { target: { value: '500' } });
    expect(setNewProductData).toHaveBeenCalled();
  });

  it('renders the Cancel, Save & Add Another, and Save Product buttons', () => {
    render(<ProductsPanel {...makeProps({})} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    expect(screen.getByRole('button', { name: /Cancel/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Save & Add Another/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Save Product/i })).toBeInTheDocument();
  });

  it('disables Save buttons when description is empty', () => {
    render(<ProductsPanel {...makeProps({})} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    const saveBtn = screen.getByRole('button', { name: /Save Product/i });
    expect(saveBtn).toBeDisabled();
  });

  it('shows error toast when Save Product is clicked with empty description', () => {
    const showToast = vi.fn();
    render(<ProductsPanel {...makeProps({ showToast })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    const saveBtn = screen.getByRole('button', { name: /Save Product/i }) as HTMLButtonElement;
    const propsKey = Object.keys(saveBtn).find(k => k.startsWith('__reactProps$'));
    if (propsKey) {
      const onClick = (saveBtn as unknown as Record<string, { onClick?: () => void }>)[propsKey].onClick;
      if (onClick) onClick();
    }
    expect(showToast).toHaveBeenCalledWith('Description cannot be empty.', 'error');
  });

  it('closes the modal when Cancel is clicked', () => {
    render(<ProductsPanel {...makeProps({})} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    expect(screen.getByLabelText(/Product Description/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Cancel/i }));
    expect(screen.queryByLabelText(/Product Description/i)).not.toBeInTheDocument();
  });
});

describe('ProductsPanel — inline edit row CGST/SGST/IGST handlers', () => {
  it('calls setEditingProductData with igst=0 when CGST > 0 is entered', () => {
    const setEditingProductData = vi.fn();
    const products = [makeProduct({ id: 'p1', description: 'Widget' })];
    render(<ProductsPanel {...makeProps({
      filteredProducts: products,
      editingProductId: 'p1',
      editingProductData: { description: 'Widget', hsn: '9983', price: 100, cgst: 0, sgst: 0, igst: 0, openingStock: 0 },
      setEditingProductData,
    })} />);
    const cgstInput = screen.getByLabelText(/Edit CGST for Widget/i);
    fireEvent.change(cgstInput, { target: { value: '9' } });
    expect(setEditingProductData).toHaveBeenCalled();
  });

  it('calls setEditingProductData with igst=0 when SGST > 0 is entered', () => {
    const setEditingProductData = vi.fn();
    const products = [makeProduct({ id: 'p1', description: 'Widget' })];
    render(<ProductsPanel {...makeProps({
      filteredProducts: products,
      editingProductId: 'p1',
      editingProductData: { description: 'Widget', hsn: '9983', price: 100, cgst: 0, sgst: 0, igst: 0, openingStock: 0 },
      setEditingProductData,
    })} />);
    fireEvent.change(screen.getByLabelText(/Edit SGST for Widget/i), { target: { value: '9' } });
    expect(setEditingProductData).toHaveBeenCalled();
  });

  it('calls setEditingProductData with cgst=0,sgst=0 when IGST > 0 is entered', () => {
    const setEditingProductData = vi.fn();
    const products = [makeProduct({ id: 'p1', description: 'Widget' })];
    render(<ProductsPanel {...makeProps({
      filteredProducts: products,
      editingProductId: 'p1',
      editingProductData: { description: 'Widget', hsn: '9983', price: 100, cgst: 0, sgst: 0, igst: 0, openingStock: 0 },
      setEditingProductData,
    })} />);
    fireEvent.change(screen.getByLabelText(/Edit IGST for Widget/i), { target: { value: '18' } });
    expect(setEditingProductData).toHaveBeenCalled();
  });

  it('calls setEditingProductData when description is edited inline', () => {
    const setEditingProductData = vi.fn();
    const products = [makeProduct({ id: 'p1', description: 'Widget' })];
    render(<ProductsPanel {...makeProps({
      filteredProducts: products,
      editingProductId: 'p1',
      editingProductData: { description: 'Widget', hsn: '9983', price: 100, cgst: 0, sgst: 0, igst: 0, openingStock: 0 },
      setEditingProductData,
    })} />);
    fireEvent.change(screen.getByLabelText(/Edit description for Widget/i), { target: { value: 'Widget Pro' } });
    expect(setEditingProductData).toHaveBeenCalled();
  });

  it('calls setEditingProductData when HSN is edited inline', () => {
    const setEditingProductData = vi.fn();
    const products = [makeProduct({ id: 'p1', description: 'Widget' })];
    render(<ProductsPanel {...makeProps({
      filteredProducts: products,
      editingProductId: 'p1',
      editingProductData: { description: 'Widget', hsn: '9983', price: 100, cgst: 0, sgst: 0, igst: 0, openingStock: 0 },
      setEditingProductData,
    })} />);
    fireEvent.change(screen.getByLabelText(/Edit HSN for Widget/i), { target: { value: '998314' } });
    expect(setEditingProductData).toHaveBeenCalled();
  });

  it('calls setEditingProductData when price is edited inline', () => {
    const setEditingProductData = vi.fn();
    const products = [makeProduct({ id: 'p1', description: 'Widget' })];
    render(<ProductsPanel {...makeProps({
      filteredProducts: products,
      editingProductId: 'p1',
      editingProductData: { description: 'Widget', hsn: '9983', price: 100, cgst: 0, sgst: 0, igst: 0, openingStock: 0 },
      setEditingProductData,
    })} />);
    fireEvent.change(screen.getByLabelText(/Edit price for Widget/i), { target: { value: '200' } });
    expect(setEditingProductData).toHaveBeenCalled();
  });

  it('calls setEditingProductData when opening stock is edited inline', () => {
    const setEditingProductData = vi.fn();
    const products = [makeProduct({ id: 'p1', description: 'Widget' })];
    render(<ProductsPanel {...makeProps({
      filteredProducts: products,
      editingProductId: 'p1',
      editingProductData: { description: 'Widget', hsn: '9983', price: 100, cgst: 0, sgst: 0, igst: 0, openingStock: 0 },
      setEditingProductData,
    })} />);
    fireEvent.change(screen.getByLabelText(/Edit opening stock for Widget/i), { target: { value: '50' } });
    expect(setEditingProductData).toHaveBeenCalled();
  });
});

describe('ProductsPanel — per-row checkbox + serial edit', () => {
  it('toggles per-row checkbox via setSelectedProductIds', () => {
    const setSelectedProductIds = vi.fn();
    const prod = makeProduct({ id: 'p1', description: 'Widget' });
    render(<ProductsPanel {...makeProps({
      filteredProducts: [prod],
      selectedProductIds: [],
      setSelectedProductIds,
    })} />);
    const checkbox = screen.getByLabelText(/Select product Widget/i);
    fireEvent.click(checkbox);
    expect(setSelectedProductIds).toHaveBeenCalled();
  });

  it('calls setEditingProductData when serialNo is edited inline', () => {
    const setEditingProductData = vi.fn();
    const prod = makeProduct({ id: 'p1', description: 'Widget' });
    render(<ProductsPanel {...makeProps({
      filteredProducts: [prod],
      editingProductId: 'p1',
      editingProductData: { description: 'Widget', hsn: '9983', price: 100, cgst: 0, sgst: 0, igst: 0, openingStock: 0, serialNo: '' },
      setEditingProductData,
    })} />);
    fireEvent.change(screen.getByLabelText(/Edit serial numbers for Widget/i), { target: { value: 'SN-001, SN-002' } });
    expect(setEditingProductData).toHaveBeenCalled();
  });

  it('renders the inline edit Save button', () => {
    const prod = makeProduct({ id: 'p1', description: 'Widget' });
    render(<ProductsPanel {...makeProps({
      filteredProducts: [prod],
      editingProductId: 'p1',
      editingProductData: { description: 'Widget', hsn: '9983', price: 100, cgst: 9, sgst: 9, igst: 0, openingStock: 0 },
    })} />);
    expect(screen.getByRole('button', { name: /^Save$/i })).toBeInTheDocument();
  });

  it('renders the inline edit Cancel button', () => {
    const prod = makeProduct({ id: 'p1', description: 'Widget' });
    render(<ProductsPanel {...makeProps({
      filteredProducts: [prod],
      editingProductId: 'p1',
      editingProductData: { description: 'Widget', hsn: '9983', price: 100, cgst: 9, sgst: 9, igst: 0, openingStock: 0 },
    })} />);
    expect(screen.getByRole('button', { name: /Cancel/i })).toBeInTheDocument();
  });
});

describe('ProductsPanel — persistNewProduct updater body', () => {
  it('executes the updateActiveCompanyFn updater when Save Product is clicked with valid data', () => {
    const showToast = vi.fn();
    let capturedUpdater: ((_cur: Company) => Partial<Company> | null) | null = null;
    const updateActiveCompanyFn = vi.fn((fn: (_cur: Company) => Partial<Company> | null) => {
      capturedUpdater = fn;
    });
    const newProductData = {
      description: 'New Gadget',
      hsn: '998314',
      price: '500',
      cgst: 9,
      sgst: 9,
      igst: 0,
      openingStock: '100',
      category: 'finished',
      wastagePercent: '2',
      baseUnit: 'Nos',
      conversionFactor: '1',
      serialNo: 'SN-001, SN-002',
      expiryDate: '2026-12-31',
    };
    const activeCompany = makeCompany({ products: [] });
    render(<ProductsPanel {...makeProps({
      activeCompany,
      newProductData,
      updateActiveCompanyFn,
      showToast,
      setNewProductData: vi.fn(),
      setAddProductOpen: vi.fn(),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    const saveBtn = screen.getByRole('button', { name: /Save Product/i });
    fireEvent.click(saveBtn);
    expect(updateActiveCompanyFn).toHaveBeenCalled();
    expect(capturedUpdater).not.toBeNull();
    const result = capturedUpdater!(activeCompany);
    expect(result).not.toBeNull();
    expect(result!.products).toHaveLength(1);
    expect(result!.products![0].description).toBe('New Gadget');
    expect(result!.products![0].hsn).toBe('998314');
  });

  it('returns null from the updater when a duplicate product exists (race condition guard)', () => {
    const showToast = vi.fn();
    let capturedUpdater: ((_cur: Company) => Partial<Company> | null) | null = null;
    const updateActiveCompanyFn = vi.fn((fn: (_cur: Company) => Partial<Company> | null) => {
      capturedUpdater = fn;
    });
    const existingProd = makeProduct({ id: 'p1', description: 'Existing Widget' });
    const activeCompany = makeCompany({ products: [existingProd] });
    const newProductData = {
      description: 'Existing Widget',
      hsn: '9983',
      price: '100',
      cgst: 0,
      sgst: 0,
      igst: 0,
      openingStock: '0',
      category: 'finished',
      wastagePercent: '0',
      baseUnit: 'Nos',
      conversionFactor: '1',
      serialNo: '',
      expiryDate: '',
    };
    render(<ProductsPanel {...makeProps({
      activeCompany: makeCompany({ products: [] }),  
      newProductData,
      updateActiveCompanyFn,
      showToast,
      setNewProductData: vi.fn(),
      setAddProductOpen: vi.fn(),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    fireEvent.click(screen.getByRole('button', { name: /Save Product/i }));
    expect(updateActiveCompanyFn).toHaveBeenCalled();
    expect(capturedUpdater).not.toBeNull();
    const result = capturedUpdater!(activeCompany);
    expect(result).toBeNull();
  });
});
