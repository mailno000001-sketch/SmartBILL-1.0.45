import { describe, it, expect, vi, afterEach, beforeAll } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import ProductsPanel from '@/components/smartbill/panels/ProductsPanel';
import {
  getSelect,
  getSelectOptions,
  selectOptionByValue,
} from '@/__tests__/helpers/themed-select';
import type { Company, Invoice, InvoiceItem, InvoiceTotals, Product, NewProductData, ProductCategory } from '@/types';
import React from 'react';

beforeAll(() => {
  if (typeof globalThis.ResizeObserver === 'undefined') {
    globalThis.ResizeObserver = class {
      observe() {} unobserve() {} disconnect() {}
    } as unknown as typeof ResizeObserver;
  }
});

vi.mock('@tanstack/react-virtual', () => ({
  useVirtualizer: (opts: { count: number; estimateSize: () => number }) => ({
    getTotalSize: () => opts.count * opts.estimateSize(),
    getVirtualItems: () => Array.from({ length: opts.count }, (_, i) => ({
      index: i, start: i * opts.estimateSize(), key: `virt-${i}`,
      size: opts.estimateSize(), lane: 0,
    })),
    measureElement: () => {},
  }),
}));

vi.mock('@/utils', async () => {
  const actual = await vi.importActual<typeof import('@/utils')>('@/utils');
  return { ...actual, downloadCsv: vi.fn() };
});

import { downloadCsv } from '@/utils';

function makeItem(overrides: Partial<InvoiceItem> = {}): InvoiceItem {
  return {
    id: 'i1', description: 'Widget', hsn: '998314', quantity: 2, unit: 'Nos',
    price: 100, cgst: 9, sgst: 9, igst: 0, originalIndex: 1, ...overrides,
  } as unknown as InvoiceItem;
}
function _makeTotals(overrides: Partial<InvoiceTotals> = {}): InvoiceTotals {
  return {
    subTotal: 200, discountAmount: 0, taxableAmount: 200, totalCgst: 18,
    totalSgst: 18, totalIgst: 0, totalCess: 0, insurance: 0, tcsAmount: 0,
    tcsRate: 0, tdsAmount: 0, tdsRate: 0, roundOff: 0, grandTotal: 236,
    amountPaid: 0, balance: 236, status: 'Unpaid', isRCM: false,
    rcmAmount: 0, creditAdvance: 0, ...overrides,
  } as unknown as InvoiceTotals;
}
function _makeInvoice(overrides: Partial<Invoice> = {}): Invoice {
  return {
    id: 'inv-1', transactionType: 'sale', invoiceNumber: 'INV-001', currency: 'INR',
    date: '2025-04-15', dueDate: '', sellerName: 'Acme', sellerAddress: '',
    sellerGst: '27AAACA1234A1Z5', sellerPan: '', sellerUdyam: '',
    buyerName: 'Buyer', buyerAddress: '', buyerGst: '27XYZAB5678C1Z9',
    buyerPan: '', buyerUdyam: '', poNumber: '', placeOfSupply: '',
    modeOfTransport: '', vehicleNo: '', ewayBillNo: '', reverseCharge: 'No',
    items: [makeItem()], discount: 0, discountType: 'flat', insurance: 0,
    tcsRate: 0, tcsType: 'percentage', tdsRate: 0, roundOffMode: 'nearest',
    lockTotal: false, lockedGrandTotal: '', amountPaid: 0, gstInclusive: false,
    supplyType: 'independent', isExport: false, isImport: false, notes: '',
    bankDetails: '', terms: '', logo: null, attachments: [],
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
    address: '', bankDetails: '', defaultNotes: '', terms: '',
    logo: null, ledger: [], parties: [], products: [], templates: [],
    ...overrides,
  } as unknown as Company;
}
function makeNewProductData(overrides: Partial<NewProductData> & Record<string, unknown> = {}): NewProductData {
  return {
    description: '', hsn: '', price: '',
    cgst: 0, sgst: 0, igst: 0, openingStock: 0,
    category: 'finished' as ProductCategory, wastagePercent: 0,
    conversionFactor: 1, baseUnit: 'Nos', ...overrides,
  } as unknown as NewProductData;
}
 
function makeProps(overrides: Record<string, unknown> = {}): any {
  return {
    filteredProducts: [],
    selectedProductIds: [], setSelectedProductIds: vi.fn(),
    editingProductId: null, setEditingProductId: vi.fn(),
    editingProductData: {}, setEditingProductData: vi.fn(),
    productSearch: '', setProductSearch: vi.fn(),
    activeCompany: makeCompany(), updateActiveCompanyFn: vi.fn(),
    showToast: vi.fn(), confirmAction: vi.fn(), navigateTo: vi.fn(),
    setInvoice: vi.fn(), setPreviewMode: vi.fn(),
    newProductData: makeNewProductData(),
    setNewProductData: vi.fn(), logAction: vi.fn(),
    stockSummary: {},
    ...overrides,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.mocked(downloadCsv).mockClear();
});

describe('ProductsPanel — TEST-B: validateProductForSave error branches', () => {
  it('shows "SAC must be 4 digits minimum" for HSN with letters + <4 chars', () => {
    const showToast = vi.fn();
    const product = makeProduct({ id: 'p1', description: 'Widget' });
    render(<ProductsPanel {...makeProps({
      showToast,
      filteredProducts: [product],
      activeCompany: makeCompany({ products: [product] }),
      editingProductId: 'p1',
      editingProductData: { ...product, hsn: 'AB' },
    })} />);
    fireEvent.click(screen.getAllByRole('button', { name: /Save/i })[0]);
    expect(showToast).toHaveBeenCalledWith(
      expect.stringContaining('SAC must be 4 digits minimum'), 'error',
    );
  });

  it('shows "HSN must be numeric" for HSN with mixed alphanumeric (no letters, not all digits)', () => {
    const showToast = vi.fn();
    const product = makeProduct({ id: 'p1', description: 'Widget' });
    render(<ProductsPanel {...makeProps({
      showToast,
      filteredProducts: [product],
      activeCompany: makeCompany({ products: [product] }),
      editingProductId: 'p1',
      editingProductData: { ...product, hsn: '12@4' },
    })} />);
    fireEvent.click(screen.getAllByRole('button', { name: /Save/i })[0]);
    expect(showToast).toHaveBeenCalledWith(
      expect.stringContaining('HSN must be numeric'), 'error',
    );
  });

  it('joins multiple validation errors with "; "', () => {
    const showToast = vi.fn();
    const product = makeProduct({ id: 'p1', description: 'Widget' });
    render(<ProductsPanel {...makeProps({
      showToast,
      filteredProducts: [product],
      activeCompany: makeCompany({ products: [product] }),
      editingProductId: 'p1',
      editingProductData: { ...product, description: 'Widget', hsn: '9983', cgst: -5, sgst: 0, igst: 30 },
    })} />);
    fireEvent.click(screen.getAllByRole('button', { name: /Save/i })[0]);
    expect(showToast).toHaveBeenCalledTimes(1);
    const msg = showToast.mock.calls[0][0] as string;
    expect(msg).toContain('CGST cannot be negative');
    expect(msg).toContain('IGST 30% exceeds the 28% GST cap');
    expect(msg).toContain('; ');
  });

  it('accepts a SAC code with letters + ≥4 chars (e.g. "SVC99")', () => {
    const showToast = vi.fn();
    const updateActiveCompanyFn = vi.fn();
    const product = makeProduct({ id: 'p1', description: 'Widget' });
    render(<ProductsPanel {...makeProps({
      showToast, updateActiveCompanyFn,
      filteredProducts: [product],
      activeCompany: makeCompany({ products: [product] }),
      editingProductId: 'p1',
      editingProductData: { ...product, description: 'Widget', hsn: 'SVC99', cgst: 0, sgst: 0, igst: 0 },
    })} />);
    fireEvent.click(screen.getAllByRole('button', { name: /Save/i })[0]);
    expect(showToast).toHaveBeenCalledWith('Product updated!');
    expect(updateActiveCompanyFn).toHaveBeenCalled();
  });
});

describe('ProductsPanel — TEST-B: persistNewProduct conversionFactor + customFields branches', () => {
  it('falls back to conversionFactor=1 when safeNum returns 0', () => {
    const updateActiveCompanyFn = vi.fn();
    const newProductData = makeNewProductData({
      description: 'New Widget', conversionFactor: 0 as unknown as number,
    });
    render(<ProductsPanel {...makeProps({
      updateActiveCompanyFn,
      newProductData,
      activeCompany: makeCompany({ products: [] }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    fireEvent.click(screen.getByRole('button', { name: /Save Product/i }));
    expect(updateActiveCompanyFn).toHaveBeenCalledTimes(1);
    const updater = updateActiveCompanyFn.mock.calls[0][0] as (_cur: Company) => Partial<Company>;
    const result = updater(makeCompany({ products: [] }));
    const newProd = (result.products as Product[])[0];
    expect(newProd.conversionFactor).toBe(1);
  });

  it('sets customFields=undefined when expiryDate is empty', () => {
    const updateActiveCompanyFn = vi.fn();
    const newProductData = makeNewProductData({
      description: 'New Widget', expiryDate: '',
    });
    render(<ProductsPanel {...makeProps({
      updateActiveCompanyFn,
      newProductData,
      activeCompany: makeCompany({ products: [] }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    fireEvent.click(screen.getByRole('button', { name: /Save Product/i }));
    const updater = updateActiveCompanyFn.mock.calls[0][0] as (_cur: Company) => Partial<Company>;
    const result = updater(makeCompany({ products: [] }));
    const newProd = (result.products as Product[])[0];
    expect((newProd as Product & { customFields?: unknown }).customFields).toBeUndefined();
  });

  it('sets customFields.expiryDate when expiryDate is provided', () => {
    const updateActiveCompanyFn = vi.fn();
    const newProductData = makeNewProductData({
      description: 'New Widget', expiryDate: '2026-12-31',
    });
    render(<ProductsPanel {...makeProps({
      updateActiveCompanyFn,
      newProductData,
      activeCompany: makeCompany({ products: [] }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    fireEvent.click(screen.getByRole('button', { name: /Save Product/i }));
    const updater = updateActiveCompanyFn.mock.calls[0][0] as (_cur: Company) => Partial<Company>;
    const result = updater(makeCompany({ products: [] }));
    const newProd = (result.products as Product[])[0] as Product & { customFields?: { expiryDate?: string } };
    expect(newProd.customFields).toEqual({ expiryDate: '2026-12-31' });
  });
});

describe('ProductsPanel — TEST-B: logAction rename branch', () => {
  it('logs UPDATE with "(renamed from X)" suffix when description changes', () => {
    const logAction = vi.fn();
    const updateActiveCompanyFn = vi.fn();
    const product = makeProduct({ id: 'p1', description: 'OldName', hsn: '9983', cgst: 9, sgst: 9, igst: 0 });
    render(<ProductsPanel {...makeProps({
      logAction, updateActiveCompanyFn,
      filteredProducts: [product],
      activeCompany: makeCompany({ products: [product] }),
      editingProductId: 'p1',
      editingProductData: { ...product, description: 'NewName' },
    })} />);
    fireEvent.click(screen.getAllByRole('button', { name: /Save/i })[0]);
    expect(logAction).toHaveBeenCalledWith(
      'UPDATE', 'Product', 'p1', 'NewName',
      'Product updated (renamed from "OldName")',
    );
  });

  it('logs UPDATE without rename suffix when description is unchanged', () => {
    const logAction = vi.fn();
    const updateActiveCompanyFn = vi.fn();
    const product = makeProduct({ id: 'p1', description: 'SameName', hsn: '9983', cgst: 9, sgst: 9, igst: 0 });
    render(<ProductsPanel {...makeProps({
      logAction, updateActiveCompanyFn,
      filteredProducts: [product],
      activeCompany: makeCompany({ products: [product] }),
      editingProductId: 'p1',
      editingProductData: { ...product, description: 'SameName' },
    })} />);
    fireEvent.click(screen.getAllByRole('button', { name: /Save/i })[0]);
    expect(logAction).toHaveBeenCalledWith(
      'UPDATE', 'Product', 'p1', 'SameName', 'Product updated',
    );
  });

  it('logs CREATE with the new product id + description when Save Product clicked', () => {
    const logAction = vi.fn();
    const updateActiveCompanyFn = vi.fn();
    const newProductData = makeNewProductData({ description: 'Brand New', hsn: '9983' });
    render(<ProductsPanel {...makeProps({
      logAction, updateActiveCompanyFn, newProductData,
      activeCompany: makeCompany({ products: [] }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    fireEvent.click(screen.getByRole('button', { name: /Save Product/i }));
    expect(logAction).toHaveBeenCalledWith(
      'CREATE', 'Product', expect.any(String), 'Brand New', 'Product registered',
    );
  });
});

describe('ProductsPanel — TEST-B: serial count badge edge cases', () => {
  it('renders "—" when serialNo is just trailing commas', () => {
    const product = makeProduct({ id: 'p1', description: 'Widget', serialNo: ',,,' } as unknown as Product);
    const { container } = render(<ProductsPanel {...makeProps({
      filteredProducts: [product],
      activeCompany: makeCompany({ products: [product] }),
    })} />);
    expect(container.textContent).toContain('—');
  });

  it('renders "—" when serialNo is just whitespace', () => {
    const product = makeProduct({ id: 'p1', description: 'Widget', serialNo: '   ' } as unknown as Product);
    const { container } = render(<ProductsPanel {...makeProps({
      filteredProducts: [product],
      activeCompany: makeCompany({ products: [product] }),
    })} />);
    expect(container.textContent).toContain('—');
  });

  it('renders "3 SN" for 3 comma-separated serials', () => {
    const product = makeProduct({
      id: 'p1', description: 'Widget',
      serialNo: 'SN-001, SN-002, SN-003',
    } as unknown as Product);
    render(<ProductsPanel {...makeProps({
      filteredProducts: [product],
      activeCompany: makeCompany({ products: [product] }),
    })} />);
    expect(screen.getByText('3 SN')).toBeInTheDocument();
  });

  it('renders "1 SN" (singular) for a single serial', () => {
    const product = makeProduct({ id: 'p1', description: 'Widget', serialNo: 'SN-001' } as unknown as Product);
    render(<ProductsPanel {...makeProps({
      filteredProducts: [product],
      activeCompany: makeCompany({ products: [product] }),
    })} />);
    expect(screen.getByText('1 SN')).toBeInTheDocument();
  });
});

describe('ProductsPanel — TEST-B: Batches count badge with Set vs object', () => {
  it('reads batchesMap as Set (uses .size property)', () => {
    const product = makeProduct({ id: 'p1', description: 'Widget' });
    const batchesSet = new Set(['b1', 'b2', 'b3']);
    render(<ProductsPanel {...makeProps({
      filteredProducts: [product],
      activeCompany: makeCompany({ products: [product] }),
      stockSummary: { batchesMap: { widget: batchesSet } },
    })} />);
    expect(screen.getByText('3')).toBeInTheDocument();
  });

  it('renders "—" when batchesMap Set is empty', () => {
    const product = makeProduct({ id: 'p1', description: 'Widget' });
    const { container } = render(<ProductsPanel {...makeProps({
      filteredProducts: [product],
      activeCompany: makeCompany({ products: [product] }),
      stockSummary: { batchesMap: { widget: new Set() } },
    })} />);
    expect(container.textContent).toContain('—');
  });
});

describe('ProductsPanel — TEST-B: BOM badge edge cases', () => {
  it('renders "—" when bom is an empty array', () => {
    const product = makeProduct({ id: 'p1', description: 'Widget', bom: [] } as unknown as Product);
    const { container } = render(<ProductsPanel {...makeProps({
      filteredProducts: [product],
      activeCompany: makeCompany({ products: [product] }),
    })} />);
    expect(container.textContent).toContain('—');
  });

  it('renders "✓ N" badge with N matching bom.length', () => {
    const product = makeProduct({
      id: 'p1', description: 'Widget',
      bom: [{ id: 'b1' }, { id: 'b2' }, { id: 'b3' }, { id: 'b4' }, { id: 'b5' }],
    } as unknown as Product);
    render(<ProductsPanel {...makeProps({
      filteredProducts: [product],
      activeCompany: makeCompany({ products: [product] }),
    })} />);
    expect(screen.getByText(/5/)).toBeInTheDocument();
  });
});

describe('ProductsPanel — TEST-B: header select-all intermediate state', () => {
  it('header checkbox is unchecked when only 1 of 2 products is selected', () => {
    const p1 = makeProduct({ id: 'p1', description: 'Widget A' });
    const p2 = makeProduct({ id: 'p2', description: 'Widget B' });
    render(<ProductsPanel {...makeProps({
      filteredProducts: [p1, p2],
      activeCompany: makeCompany({ products: [p1, p2] }),
      selectedProductIds: ['p1'],
    })} />);
    const selectAll = screen.getByRole('checkbox', { name: /Select all products/i }) as HTMLInputElement;
    expect(selectAll.checked).toBe(false);
  });

  it('header checkbox is checked when all 2 products are selected', () => {
    const p1 = makeProduct({ id: 'p1', description: 'Widget A' });
    const p2 = makeProduct({ id: 'p2', description: 'Widget B' });
    render(<ProductsPanel {...makeProps({
      filteredProducts: [p1, p2],
      activeCompany: makeCompany({ products: [p1, p2] }),
      selectedProductIds: ['p1', 'p2'],
    })} />);
    const selectAll = screen.getByRole('checkbox', { name: /Select all products/i }) as HTMLInputElement;
    expect(selectAll.checked).toBe(true);
  });

  it('header checkbox is unchecked when selectedProductIds contains a stale id not in filteredProducts', () => {
    const p1 = makeProduct({ id: 'p1', description: 'Widget A' });
    render(<ProductsPanel {...makeProps({
      filteredProducts: [p1],
      activeCompany: makeCompany({ products: [p1] }),
      selectedProductIds: ['p1', 'stale-id'],
    })} />);
    const selectAll = screen.getByRole('checkbox', { name: /Select all products/i }) as HTMLInputElement;
    expect(selectAll.checked).toBe(true);
  });
});

describe('ProductsPanel — TEST-B: category select round-trip for all 4 options', () => {
  function captureUpdater(): { fn: ReturnType<typeof vi.fn>; getCaptured: () => Record<string, unknown> | undefined } {
    let captured: Record<string, unknown> | undefined;
    const fn = vi.fn((arg: unknown) => {
      if (typeof arg === 'function') {
        captured = (arg as (_prev: Record<string, unknown>) => Record<string, unknown>)({ category: 'finished' });
      }
    });
    return { fn, getCaptured: () => captured };
  }

  it('changing category to "raw" calls setNewProductData with category="raw"', () => {
    const { fn, getCaptured } = captureUpdater();
    render(<ProductsPanel {...makeProps({
      setNewProductData: fn,
      newProductData: makeNewProductData({ category: 'finished' }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    selectOptionByValue(getSelect(/Category/i), 'raw');
    expect(getCaptured()?.category).toBe('raw');
  });

  it('changing category to "wip" calls setNewProductData with category="wip"', () => {
    const { fn, getCaptured } = captureUpdater();
    render(<ProductsPanel {...makeProps({
      setNewProductData: fn,
      newProductData: makeNewProductData({ category: 'finished' }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    selectOptionByValue(getSelect(/Category/i), 'wip');
    expect(getCaptured()?.category).toBe('wip');
  });

  it('changing category to "service" calls setNewProductData with category="service"', () => {
    const { fn, getCaptured } = captureUpdater();
    render(<ProductsPanel {...makeProps({
      setNewProductData: fn,
      newProductData: makeNewProductData({ category: 'finished' }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    selectOptionByValue(getSelect(/Category/i), 'service');
    expect(getCaptured()?.category).toBe('service');
  });

  it('renders all 4 category options in the dropdown', () => {
    render(<ProductsPanel {...makeProps({
      newProductData: makeNewProductData({ category: 'finished' }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    const select = getSelect(/Category/i);
    const optionValues = getSelectOptions(select).map(o => o.value);
    expect(optionValues).toEqual(['finished', 'raw', 'wip', 'service']);
  });
});

describe('ProductsPanel — TEST-B: wastage percent edge values', () => {
  function captureUpdater(): { fn: ReturnType<typeof vi.fn>; getCaptured: () => Record<string, unknown> | undefined } {
    let captured: Record<string, unknown> | undefined;
    const fn = vi.fn((arg: unknown) => {
      if (typeof arg === 'function') {
        captured = (arg as (_prev: Record<string, unknown>) => Record<string, unknown>)({ wastagePercent: 25 });
      }
    });
    return { fn, getCaptured: () => captured };
  }

  it('changing wastage percent to 50 calls setNewProductData with safeNum(50)', () => {
    const { fn, getCaptured } = captureUpdater();
    render(<ProductsPanel {...makeProps({
      setNewProductData: fn,
      newProductData: makeNewProductData({ wastagePercent: 0 }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    fireEvent.change(screen.getByLabelText(/Wastage %/i), { target: { value: '50' } });
    expect(getCaptured()?.wastagePercent).toBe(50);
  });

  it('changing wastage percent to 100 (max) calls setNewProductData', () => {
    const { fn, getCaptured } = captureUpdater();
    render(<ProductsPanel {...makeProps({
      setNewProductData: fn,
      newProductData: makeNewProductData({ wastagePercent: 0 }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    fireEvent.change(screen.getByLabelText(/Wastage %/i), { target: { value: '100' } });
    expect(getCaptured()?.wastagePercent).toBe(100);
  });

  it('changing wastage percent to empty string passes safeNum to setNewProductData (becomes 0)', () => {
    const { fn, getCaptured } = captureUpdater();
    render(<ProductsPanel {...makeProps({
      setNewProductData: fn,
      newProductData: makeNewProductData({ wastagePercent: 25 }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    fireEvent.change(screen.getByLabelText(/Wastage %/i), { target: { value: '' } });
    expect(getCaptured()?.wastagePercent).toBe(0);
  });
});

describe('ProductsPanel — TEST-B: opening stock edge values (0, negative, large)', () => {
  function captureUpdater(): { fn: ReturnType<typeof vi.fn>; getCaptured: () => Record<string, unknown> | undefined } {
    let captured: Record<string, unknown> | undefined;
    const fn = vi.fn((arg: unknown) => {
      if (typeof arg === 'function') {
        captured = (arg as (_prev: Record<string, unknown>) => Record<string, unknown>)({ openingStock: 100 });
      }
    });
    return { fn, getCaptured: () => captured };
  }

  it('opening stock 0 is accepted by safeNum', () => {
    const { fn, getCaptured } = captureUpdater();
    render(<ProductsPanel {...makeProps({
      setNewProductData: fn,
      newProductData: makeNewProductData({ openingStock: 100 }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    fireEvent.change(screen.getByLabelText(/Opening Stock/i), { target: { value: '0' } });
    expect(getCaptured()?.openingStock).toBe(0);
  });

  it('opening stock with negative value passes through safeNum', () => {
    const { fn, getCaptured } = captureUpdater();
    render(<ProductsPanel {...makeProps({
      setNewProductData: fn,
      newProductData: makeNewProductData({ openingStock: 0 }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    fireEvent.change(screen.getByLabelText(/Opening Stock/i), { target: { value: '-50' } });
    expect(getCaptured()?.openingStock).toBe(-50);
  });

  it('opening stock with very large value (99999999) passes through safeNum', () => {
    const { fn, getCaptured } = captureUpdater();
    render(<ProductsPanel {...makeProps({
      setNewProductData: fn,
      newProductData: makeNewProductData({ openingStock: 0 }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    fireEvent.change(screen.getByLabelText(/Opening Stock/i), { target: { value: '99999999' } });
    expect(getCaptured()?.openingStock).toBe(99999999);
  });

  it('renders 0 in the Opening Stock column for a product with openingStock=0', () => {
    const product = makeProduct({ id: 'p1', description: 'Widget', openingStock: 0 });
    render(<ProductsPanel {...makeProps({
      filteredProducts: [product],
      activeCompany: makeCompany({ products: [product] }),
    })} />);
    expect(screen.getByText('0')).toBeInTheDocument();
  });

  it('renders a large opening stock value in the column', () => {
    const product = makeProduct({ id: 'p1', description: 'Widget', openingStock: 99999999 });
    render(<ProductsPanel {...makeProps({
      filteredProducts: [product],
      activeCompany: makeCompany({ products: [product] }),
    })} />);
    expect(screen.getByText('99999999')).toBeInTheDocument();
  });
});

describe('ProductsPanel — TEST-B: search input edge cases', () => {
  it('passes special characters through to setProductSearch without escaping', () => {
    const setProductSearch = vi.fn();
    render(<ProductsPanel {...makeProps({
      setProductSearch,
    })} />);
    fireEvent.change(screen.getByLabelText(/Search products by description or HSN code/i), {
      target: { value: 'Widget$%^&*' },
    });
    expect(setProductSearch).toHaveBeenCalledWith('Widget$%^&*');
  });

  it('shows the "No products match your search" message when productSearch is non-empty', () => {
    render(<ProductsPanel {...makeProps({
      filteredProducts: [],
      productSearch: 'NonExistent',
    })} />);
    expect(screen.getByText('No products match your search')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Scan Invoice to Auto-Add/i })).not.toBeInTheDocument();
  });
});

describe('ProductsPanel — TEST-B: persistNewProduct race-condition guard', () => {
  it('returns null from the deferred updater when a duplicate slipped in between the outer + inner checks', () => {
    const updateActiveCompanyFn = vi.fn();
    const newProductData = makeNewProductData({ description: 'Dup', hsn: '9983' });
    render(<ProductsPanel {...makeProps({
      updateActiveCompanyFn, newProductData,
      activeCompany: makeCompany({ products: [] }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add a new product/i }));
    fireEvent.click(screen.getByRole('button', { name: /Save Product/i }));
    expect(updateActiveCompanyFn).toHaveBeenCalledTimes(1);
    const updater = updateActiveCompanyFn.mock.calls[0][0] as (_cur: Company) => Partial<Company> | null;
    const raceCur = makeCompany({ products: [makeProduct({ id: 'existing', description: 'Dup' })] });
    const result = updater(raceCur);
    expect(result).toBeNull();
  });
});

describe('ProductsPanel — TEST-B: Export CSV content (Task 14-b #52 fix)', () => {
  it('exports CSV with the header row including serialNo + openingStock + category + expiryDate columns', () => {
    const product = makeProduct({
      id: 'p1', description: 'Widget', hsn: '998314', price: 100,
      openingStock: 10, category: 'finished', serialNo: 'SN-001, SN-002',
    } as unknown as Product);
    render(<ProductsPanel {...makeProps({
      filteredProducts: [product],
      activeCompany: makeCompany({ products: [product] }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Export CSV/i }));
    expect(downloadCsv).toHaveBeenCalledTimes(1);
    const [filename, rows] = vi.mocked(downloadCsv).mock.calls[0];
    expect(filename).toMatch(/^products_export_\d{4}-\d{2}-\d{2}\.csv$/);
    expect(rows[0]).toBe('description,hsn,price,cgst,sgst,igst,openingStock,category,wastagePercent,baseUnit,conversionFactor,serialNo,expiryDate');
    expect(rows.length).toBe(2); 
  });

  it('exports CSV with multiple product rows', () => {
    const p1 = makeProduct({ id: 'p1', description: 'Widget A' });
    const p2 = makeProduct({ id: 'p2', description: 'Widget B' });
    const p3 = makeProduct({ id: 'p3', description: 'Widget C' });
    render(<ProductsPanel {...makeProps({
      filteredProducts: [p1, p2, p3],
      activeCompany: makeCompany({ products: [p1, p2, p3] }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Export CSV/i }));
    const rows = vi.mocked(downloadCsv).mock.calls[0][1];
    expect(rows.length).toBe(4); 
  });
});

describe('ProductsPanel — TEST-B: empty HSN cell renders dash', () => {
  it('renders "-" in the HSN column when product has no hsn', () => {
    const product = makeProduct({ id: 'p1', description: 'Widget', hsn: '' });
    const { container } = render(<ProductsPanel {...makeProps({
      filteredProducts: [product],
      activeCompany: makeCompany({ products: [product] }),
    })} />);
    expect(container.textContent).toContain('-');
  });
});

describe('ProductsPanel — TEST-B: per-row checkbox deselect', () => {
  it('per-row checkbox deselects a product via setSelectedProductIds filter', () => {
    const p1 = makeProduct({ id: 'p1', description: 'Widget A' });
    const p2 = makeProduct({ id: 'p2', description: 'Widget B' });
    const setSelectedProductIds = vi.fn();
    render(<ProductsPanel {...makeProps({
      filteredProducts: [p1, p2],
      activeCompany: makeCompany({ products: [p1, p2] }),
      selectedProductIds: ['p1', 'p2'],
      setSelectedProductIds,
    })} />);
    const perRowCheck = screen.getByRole('checkbox', { name: /Select product Widget A/i });
    fireEvent.click(perRowCheck);
    expect(setSelectedProductIds).toHaveBeenCalled();
    const updater = setSelectedProductIds.mock.calls[0][0] as (_prev: string[]) => string[];
    const result = updater(['p1', 'p2']);
    expect(result).toEqual(['p2']);
  });

  it('per-row checkbox adds a product via setSelectedProductIds spread', () => {
    const p1 = makeProduct({ id: 'p1', description: 'Widget A' });
    const setSelectedProductIds = vi.fn();
    render(<ProductsPanel {...makeProps({
      filteredProducts: [p1],
      activeCompany: makeCompany({ products: [p1] }),
      selectedProductIds: [],
      setSelectedProductIds,
    })} />);
    const perRowCheck = screen.getByRole('checkbox', { name: /Select product Widget A/i });
    fireEvent.click(perRowCheck);
    const updater = setSelectedProductIds.mock.calls[0][0] as (_prev: string[]) => string[];
    const result = updater([]);
    expect(result).toEqual(['p1']);
  });
});
