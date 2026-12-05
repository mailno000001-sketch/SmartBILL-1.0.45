import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import PreviewPanel from '@/components/smartbill/panels/PreviewPanel';
import type {
  Company,
  Invoice,
  InvoiceItem,
  InvoiceTotals,
} from '@/types';
import React from 'react';

vi.mock('@/components/smartbill/panels/PrintEnginePanel', () => ({
  renderSingleInvoicePageMarkup: vi.fn(
    () => <div data-testid="mock-invoice-page">invoice-page</div>,
  ),
  renderAccountLedgerStatementMarkup: vi.fn(
    () => <div data-testid="mock-statement">statement</div>,
  ),
}));

import { renderSingleInvoicePageMarkup, renderAccountLedgerStatementMarkup } from '@/components/smartbill/panels/PrintEnginePanel';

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

function makeProps(overrides: Record<string, unknown> = {}): any {
  return {
    previewMode: 'single',
    invoice: makeInvoice(),
    invoiceTotals: makeTotals(),
    paginatedItems: [[makeItem()]],
    consolidatedInvoiceData: null,
    consolidatedTotals: null,
    consolidatedPaginatedItems: [],
    partyStatementData: null,
    activeCompany: makeCompany(),
    companies: { c1: makeCompany() },
    handlePrint: vi.fn(),
    exportToExcel: vi.fn(),
    isExporting: false,
    saveToLedger: vi.fn(),
    isSaving: false,
    navigateTo: vi.fn(),
    setInvoice: vi.fn(),
    showToast: vi.fn(),
    ...overrides,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

beforeEach(() => {
  vi.mocked(renderSingleInvoicePageMarkup).mockClear();
  vi.mocked(renderAccountLedgerStatementMarkup).mockClear();
});

describe('PreviewPanel — header & mode badge', () => {
  it('renders the "Preview Engine" header label and current preview mode', () => {
    render(<PreviewPanel {...makeProps({ previewMode: 'single' })} />);
    expect(screen.getByText('Preview Engine')).toBeInTheDocument();
    expect(screen.getByText('Mode: single')).toBeInTheDocument();
  });

  it('capitalizes the mode badge (e.g. consolidated)', () => {
    render(<PreviewPanel {...makeProps({ previewMode: 'consolidated' })} />);
    expect(screen.getByText('Mode: consolidated')).toBeInTheDocument();
  });

  it('renders the "Print / PDF" toolbar button and invokes handlePrint on click', () => {
    const handlePrint = vi.fn();
    render(<PreviewPanel {...makeProps({ handlePrint })} />);
    const btn = screen.getByRole('button', { name: /Print \/ PDF/i });
    fireEvent.click(btn);
    expect(handlePrint).toHaveBeenCalledTimes(1);
  });
});

describe('PreviewPanel — zoom controls', () => {
  it('starts the zoom display at 100%', () => {
    render(<PreviewPanel {...makeProps()} />);
    expect(screen.getByText('100%')).toBeInTheDocument();
  });

  it('zooms in by 10% when the zoom-in button is clicked', () => {
    render(<PreviewPanel {...makeProps()} />);
    fireEvent.click(screen.getByLabelText('Zoom in'));
    expect(screen.getByText('110%')).toBeInTheDocument();
  });

  it('zooms out by 10% when the zoom-out button is clicked', () => {
    render(<PreviewPanel {...makeProps()} />);
    fireEvent.click(screen.getByLabelText('Zoom out'));
    expect(screen.getByText('90%')).toBeInTheDocument();
  });

  it('resets the zoom to 100% after zooming in', () => {
    render(<PreviewPanel {...makeProps()} />);
    fireEvent.click(screen.getByLabelText('Zoom in'));
    expect(screen.getByText('110%')).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Reset zoom'));
    expect(screen.getByText('100%')).toBeInTheDocument();
  });

  it('clamps the minimum zoom at 50% (5 zoom-outs from 100%)', () => {
    render(<PreviewPanel {...makeProps()} />);
    for (let i = 0; i < 6; i++) fireEvent.click(screen.getByLabelText('Zoom out'));
    expect(screen.getByText('50%')).toBeInTheDocument();
  });

  it('clamps the maximum zoom at 200% (10 zoom-ins from 100%)', () => {
    render(<PreviewPanel {...makeProps()} />);
    for (let i = 0; i < 11; i++) fireEvent.click(screen.getByLabelText('Zoom in'));
    expect(screen.getByText('200%')).toBeInTheDocument();
  });
});

describe('PreviewPanel — single mode toolbar buttons', () => {
  it('shows the Save Excel button in single mode', () => {
    render(<PreviewPanel {...makeProps({ previewMode: 'single' })} />);
    expect(screen.getByRole('button', { name: /Save Excel/i })).toBeInTheDocument();
  });

  it('shows the Duplicate button in single mode', () => {
    render(<PreviewPanel {...makeProps({ previewMode: 'single' })} />);
    expect(screen.getByRole('button', { name: /Duplicate/i })).toBeInTheDocument();
  });

  it('shows the Save button with the platform kbd hint in single mode', () => {
    render(<PreviewPanel {...makeProps({ previewMode: 'single' })} />);
    const isApple =
      typeof navigator !== 'undefined' &&
      /Mac|iPod|iPhone|iPad/.test(navigator.userAgent);
    const hint = isApple ? '⌘S' : 'CtrlS';
    expect(screen.getByRole('button', { name: new RegExp(`Save ${hint}`, 'i') })).toBeInTheDocument();
    expect(screen.getByText(isApple ? '⌘S' : 'CtrlS')).toBeInTheDocument();
  });

  it('hides the Save Excel / Duplicate / Save buttons when previewMode is not single', () => {
    render(<PreviewPanel {...makeProps({ previewMode: 'consolidated', consolidatedInvoiceData: makeInvoice() })} />);
    expect(screen.queryByRole('button', { name: /Save Excel/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Duplicate$/i })).not.toBeInTheDocument();
  });

  it('invokes exportToExcel when the Save Excel button is clicked', () => {
    const exportToExcel = vi.fn();
    render(<PreviewPanel {...makeProps({ previewMode: 'single', exportToExcel, isExporting: false })} />);
    fireEvent.click(screen.getByRole('button', { name: /Save Excel/i }));
    expect(exportToExcel).toHaveBeenCalledTimes(1);
  });

  it('invokes saveToLedger(false) when the Save button is clicked', () => {
    const saveToLedger = vi.fn();
    render(<PreviewPanel {...makeProps({ previewMode: 'single', saveToLedger, isSaving: false })} />);
    const saveBtn = screen.getByRole('button', { name: /Save (⌘|Ctrl)S/i });
    fireEvent.click(saveBtn);
    expect(saveToLedger).toHaveBeenCalledWith(false);
  });

  it('disables the Save Excel button and shows the loader while exporting', () => {
    render(<PreviewPanel {...makeProps({ previewMode: 'single', isExporting: true })} />);
    const btn = screen.getByRole('button', { name: /Save Excel/i });
    expect(btn).toBeDisabled();
  });

  it('disables the Save button while saving', () => {
    render(<PreviewPanel {...makeProps({ previewMode: 'single', isSaving: true })} />);
    const saveBtn = screen.getByRole('button', { name: /Save (⌘|Ctrl)S/i });
    expect(saveBtn).toBeDisabled();
  });
});

describe('PreviewPanel — Duplicate action', () => {
  it('calls setInvoice, navigateTo, and showToast when Duplicate is clicked', () => {
    const setInvoice = vi.fn();
    const navigateTo = vi.fn();
    const showToast = vi.fn();
    render(<PreviewPanel {...makeProps({
      previewMode: 'single',
      setInvoice, navigateTo, showToast,
      activeCompany: makeCompany({ ledger: [makeInvoice({ id: 'l1', invoiceNumber: 'INV-100' })] }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Duplicate/i }));
    expect(setInvoice).toHaveBeenCalledTimes(1);
    expect(navigateTo).toHaveBeenCalledWith('edit', { force: true }); 
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('Invoice duplicated'));
  });
});

describe('PreviewPanel — preview body dispatch', () => {
  it('renders the statement markup when previewMode is statement and partyStatementData is provided', () => {
    render(<PreviewPanel {...makeProps({
      previewMode: 'statement',
      partyStatementData: { party: { name: 'X' }, transactions: [], totals: { grandTotal: 0, amountPaid: 0, balance: 0 } },
    })} />);
    expect(screen.getByTestId('mock-statement')).toBeInTheDocument();
    expect(renderAccountLedgerStatementMarkup).toHaveBeenCalledTimes(1);
  });

  it('shows the consolidated-empty CTA when previewMode is consolidated and consolidatedInvoiceData is null', () => {
    render(<PreviewPanel {...makeProps({
      previewMode: 'consolidated', consolidatedInvoiceData: null,
    })} />);
    expect(screen.getByText(/Please select invoices from the Ledger to generate a consolidated statement/i)).toBeInTheDocument();
  });

  it('renders the single-invoice page markup when previewMode is single', () => {
    render(<PreviewPanel {...makeProps({ previewMode: 'single' })} />);
    expect(screen.getByTestId('mock-invoice-page')).toBeInTheDocument();
    expect(renderSingleInvoicePageMarkup).toHaveBeenCalled();
  });

  it('renders the statement-empty CTA when previewMode is statement but no partyStatementData', () => {
    render(<PreviewPanel {...makeProps({
      previewMode: 'statement', partyStatementData: null,
    })} />);
    expect(screen.getByText(/Please select a party from the Ledger to generate a statement/i)).toBeInTheDocument();
  });
});
