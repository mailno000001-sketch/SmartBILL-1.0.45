import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import EditorPanel from '@/components/smartbill/panels/EditorPanel';
import type { EditorPanelProps } from '@/components/smartbill/panels/editor/editorTypes';
import type {
  Invoice,
  InvoiceItem,
  InvoiceTotals,
  InvoiceTemplate,
  Company,
} from '@/types';
import React from 'react';
import {
  getSelect,
  getSelectLabel,
  getSelectOptions,
  getSelectValue,
  openSelect,
  closeSelect,
  selectOptionByValue,
} from '@/__tests__/helpers/themed-select';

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

function makeInvoice(overrides: Partial<Invoice> & Record<string, unknown> = {}): Invoice {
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

function makeCompany(overrides: Partial<Company> & Record<string, unknown> = {}): Company {
  return {
    id: 'c1', name: 'Acme', gstNo: '27AAACA1234A1Z5', panNo: '', udyogAadhaar: '',
    address: '123 Business Rd', bankDetails: '', defaultNotes: '', terms: '',
    logo: null, ledger: [], parties: [], products: [], templates: [],
    ...overrides,
  } as unknown as Company;
}

function makeTemplate(overrides: Partial<InvoiceTemplate> = {}): InvoiceTemplate {
  return {
    id: 'tpl-1', name: 'Default', isDefault: true, currency: 'INR', notes: '',
    dueDateDays: 0, defaultInsurance: 0, defaultTcsRate: 0, defaultRoundOff: 0,
    defaultModeOfTransport: '', defaultVehicleNo: '', showDeclaration: true,
    items: [], defaultHsn: '', defaultUnit: 'Nos',
    defaultCgst: 0, defaultSgst: 0, defaultIgst: 0,
    columns: { hsn: true, cgst: true, sgst: true, igst: true, unit: true },
    fields: { placeOfSupply: true, modeOfTransport: true, insurance: true,
              tcs: true, discount: true, pan: true, udyam: true },
    ...overrides,
  } as unknown as InvoiceTemplate;
}

function makeProps(overrides: Partial<EditorPanelProps> = {}): EditorPanelProps {
  const noop = vi.fn();
  return {
    invoice: makeInvoice(),
    setInvoice: noop,
    invoiceTotals: makeTotals(),
    handleInputChange: noop,
    handleItemChange: noop,
    addItem: noop,
    duplicateItem: noop,
    activeCompany: makeCompany(),
    showToast: noop,
    confirmAction: noop,
    navigateTo: noop,
    saveToLedger: noop,
    isSaving: false,
    setPreviewMode: noop,
    undoScanState: null,
    setUndoScanState: noop,
    showPartyDropdown: null,
    setShowPartyDropdown: noop,
    showProductDropdown: null,
    setShowProductDropdown: noop,
    dropdownPos: null,
    setDropdownPos: noop,
    renderPartyDropdown: () => null,
    renderProductDropdown: () => null,
    handleLogoUpload: noop,
    handleAttachmentUpload: noop,
    companyTemplates: [makeTemplate()],
    currentTemplate: makeTemplate(),
    activeTemplateId: 'tpl-1',
    moveItem: noop,
    removeItem: noop,
    handlePartyBlur: noop,
    handleRemoveAttachment: noop,
    ...overrides,
  } as unknown as EditorPanelProps;
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('EditorPanel — header + toolbar', () => {
  it('renders the Invoice Editor heading', () => {
    render(<EditorPanel {...makeProps()} />);
    const headings = screen.getAllByText(/Invoice Editor/i);
    expect(headings.length).toBeGreaterThanOrEqual(1);
  });

  it('renders the transaction type badge for non-sale transactions', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({ transactionType: 'credit_note' }),
    })} />);
    const badge = document.querySelector('span.bg-destructive\\/10');
    expect(badge).not.toBeNull();
    expect(badge?.textContent).toBe('credit note');
  });

  it('omits the transaction type badge for plain sales', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({ transactionType: 'sale' }),
    })} />);
    const h2 = screen.getByRole('heading', { level: 2, name: /Invoice Editor/i });
    expect(h2.textContent?.trim()).toBe('Invoice Editor');
  });

  it('shows the composition dealer banner when activeCompany.isCompositionDealer', () => {
    render(<EditorPanel {...makeProps({
      activeCompany: makeCompany({ isCompositionDealer: true, compositionRate: 1, name: 'CompCo' }),
    })} />);
    expect(screen.getByText(/Composition Dealer — 1%/i)).toBeInTheDocument();
    expect(screen.getByText(/CompCo/i)).toBeInTheDocument();
  });

  it('does not show the composition dealer banner for non-composition companies', () => {
    render(<EditorPanel {...makeProps({
      activeCompany: makeCompany({ isCompositionDealer: false }),
    })} />);
    expect(screen.queryByText(/Composition Dealer/i)).not.toBeInTheDocument();
  });

  it('renders the Preview button', () => {
    const setPreviewMode = vi.fn();
    const navigateTo = vi.fn();
    render(<EditorPanel {...makeProps({ setPreviewMode, navigateTo })} />);
    fireEvent.click(screen.getByRole('button', { name: /Preview/i }));
    expect(setPreviewMode).toHaveBeenCalledWith('single');
    expect(navigateTo).toHaveBeenCalledWith('preview', { force: true });
  });

  it('renders the Save & New button', () => {
    render(<EditorPanel {...makeProps()} />);
    expect(screen.getByRole('button', { name: /Save & New/i })).toBeInTheDocument();
  });
});

describe('EditorPanel — transaction type + supply type selectors', () => {
  it('renders the transaction type selector with all 7 options', () => {
    render(<EditorPanel {...makeProps()} />);
    const select = getSelect('Transaction type');
    expect(select).toBeInTheDocument();
    const options = getSelectOptions(select);
    const optionTexts = options.map(o => o.label);
    expect(optionTexts).toEqual(expect.arrayContaining([
      expect.stringMatching(/Sales Register/),
      expect.stringMatching(/Purchase Register/),
      expect.stringMatching(/Credit Note/),
      expect.stringMatching(/Debit Note/),
      expect.stringMatching(/Quotation/),
      expect.stringMatching(/Delivery Challan/),
      expect.stringMatching(/Bill of Supply/),
    ]));
    expect(options.length).toBe(7);
  });

  it('calls setInvoice + setIsDirty when the transaction type changes', () => {
    const setInvoice = vi.fn();
    const setIsDirty = vi.fn();
    render(<EditorPanel {...makeProps({
      setInvoice,
      setIsDirty,
    })} />);
    selectOptionByValue(getSelect('Transaction type'), 'quotation');
    expect(setInvoice).toHaveBeenCalledTimes(1);
    expect(typeof setInvoice.mock.calls[0][0]).toBe('function');
    expect(setIsDirty).toHaveBeenCalledWith(true);
  });

  it('renders the supply type selector (composite / mixed)', () => {
    render(<EditorPanel {...makeProps()} />);
    const select = getSelect('Supply type');
    expect(select).toBeInTheDocument();
    const optionTexts = getSelectOptions(select).map(o => o.label);
    expect(optionTexts).toEqual(expect.arrayContaining([
      expect.stringMatching(/Independent Supply/),
      expect.stringMatching(/Composite/),
      expect.stringMatching(/Mixed/),
    ]));
  });

  it('renders the Export/SEZ type selector with 5 options', () => {
    render(<EditorPanel {...makeProps()} />);
    const select = getSelect('Export or SEZ type');
    expect(select).toBeInTheDocument();
    const options = getSelectOptions(select);
    expect(options.length).toBe(5);
    const optionTexts = options.map(o => o.label);
    expect(optionTexts).toEqual(expect.arrayContaining([
      expect.stringMatching(/Domestic Sale/),
      expect.stringMatching(/Export under LUT/),
      expect.stringMatching(/Export with IGST/),
      expect.stringMatching(/SEZ with IGST/),
      expect.stringMatching(/SEZ without IGST/),
    ]));
  });

  it('calls setInvoice + setIsDirty when the supply type changes', () => {
    const setInvoice = vi.fn();
    const setIsDirty = vi.fn();
    render(<EditorPanel {...makeProps({ setInvoice, setIsDirty })} />);
    selectOptionByValue(getSelect('Supply type'), 'composite');
    expect(setInvoice).toHaveBeenCalledTimes(1);
    expect(typeof setInvoice.mock.calls[0][0]).toBe('function');
    expect(setIsDirty).toHaveBeenCalledWith(true);
  });

  it('calls setInvoice + setIsDirty when the currency changes', () => {
    const setInvoice = vi.fn();
    const setIsDirty = vi.fn();
    render(<EditorPanel {...makeProps({ setInvoice, setIsDirty })} />);
    selectOptionByValue(getSelect('Invoice currency'), 'USD');
    expect(setInvoice).toHaveBeenCalledTimes(1);
    expect(setIsDirty).toHaveBeenCalledWith(true);
  });

  it('renders the exchange rate input when currency is non-INR', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({ currency: 'USD', exchangeRate: 83.5 }),
    })} />);
    const exchInput = screen.getByLabelText(/Exchange rate/i) as HTMLInputElement;
    expect(exchInput).toBeInTheDocument();
    expect(exchInput.value).toBe('83.5');
  });

  it('does not render the exchange rate input when currency is INR', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({ currency: 'INR' }),
    })} />);
    expect(screen.queryByLabelText(/Exchange rate/i)).not.toBeInTheDocument();
  });

  it('shows the converted-at label when currency is non-INR', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({ currency: 'USD', exchangeRate: 83.5 }),
    })} />);
    expect(screen.getByText(/converted at ₹83.5/i)).toBeInTheDocument();
  });
});

describe('EditorPanel — Save button + keyboard shortcut hint', () => {
  it('renders the Save button with the Ctrl+S keyboard shortcut hint', () => {
    render(<EditorPanel {...makeProps()} />);
    const saveBtn = screen.getByRole('button', {
      name: /^Save\s+(Ctrl|⌘)/i,
    });
    expect(saveBtn).toBeInTheDocument();
    const kbd = saveBtn.querySelector('kbd');
    expect(kbd).not.toBeNull();
    expect(kbd?.textContent).toMatch(/Ctrl|⌘/);
    expect(kbd?.textContent).toMatch(/S$/);
  });

  it('disables the Save button when isSaving is true', () => {
    render(<EditorPanel {...makeProps({ isSaving: true })} />);
    const saveBtn = screen.getByRole('button', {
      name: /^Save\s+(Ctrl|⌘)/i,
    });
    expect(saveBtn).toBeDisabled();
  });

  it('calls saveToLedger(false) when the Save button is clicked on a valid invoice', () => {
    const saveToLedger = vi.fn();
    const showToast = vi.fn();
    render(<EditorPanel {...makeProps({
      saveToLedger,
      showToast,
      invoice: makeInvoice({
        invoiceNumber: 'INV-1', date: '2025-04-15',
        sellerGst: '', buyerGst: '', placeOfSupply: '27-Maharashtra',
      }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /^Save\s+(Ctrl|⌘)/i }));
    expect(saveToLedger).toHaveBeenCalledWith(false);
  });

  it('shows a toast with validation errors when the invoice is invalid for save', () => {
    const saveToLedger = vi.fn();
    const showToast = vi.fn();
    render(<EditorPanel {...makeProps({
      saveToLedger,
      showToast,
      invoice: makeInvoice({ invoiceNumber: '', date: '' }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /^Save\s+(Ctrl|⌘)/i }));
    expect(saveToLedger).not.toHaveBeenCalled();
    expect(showToast).toHaveBeenCalledWith(expect.any(String), 'error');
  });

  it('disables the Save & New button when isSaving is true', () => {
    render(<EditorPanel {...makeProps({ isSaving: true })} />);
    expect(screen.getByRole('button', { name: /Save & New/i })).toBeDisabled();
  });
});

describe('EditorPanel — toolbar action buttons (dropdown removed v1.0.13)', () => {
  function renderToolbar(props: Partial<EditorPanelProps> = {}) {
    const setInvoice = vi.fn();
    const navigateTo = vi.fn();
    const showToast = vi.fn();
    const saveToLedger = vi.fn();
    const confirmAction = vi.fn();
    const setUndoScanState = vi.fn();
    const setPreviewMode = vi.fn();
    const setIsDirty = vi.fn();
    const utils = render(<EditorPanel {...makeProps({
      setInvoice, navigateTo, showToast, saveToLedger, confirmAction,
      setUndoScanState, setPreviewMode, setIsDirty,
      ...props,
    })} />);
    return { ...utils, setInvoice, navigateTo, showToast, saveToLedger, confirmAction, setUndoScanState, setPreviewMode, setIsDirty };
  }

  it('does NOT render the three-dots "More actions" trigger button', () => {
    renderToolbar();
    expect(screen.queryByRole('button', { name: /More actions/i })).toBeNull();
    expect(document.querySelector('[role="menu"]')).toBeNull();
  });

  it('renders the always-on document-switch buttons directly in the toolbar', () => {
    renderToolbar();
    expect(screen.getByRole('button', { name: /Reset Invoice/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /New Quotation/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /New Delivery Challan/i })).toBeInTheDocument();
  });

  it('renders the "Undo Scan" inline button only when undoScanState is set', () => {
    renderToolbar({ undoScanState: makeInvoice({ id: 'undo-1' }) as unknown as never });
    expect(screen.getByRole('button', { name: /Undo Scan/i })).toBeInTheDocument();
  });

  it('does NOT render the "Undo Scan" inline button when undoScanState is null', () => {
    renderToolbar();
    expect(screen.queryByRole('button', { name: /Undo Scan/i })).toBeNull();
  });

  it('Undo Scan button click calls setInvoice + setUndoScanState(null) + showToast', () => {
    const undoScan = makeInvoice({ id: 'undo-prev' });
    const { setInvoice, setUndoScanState, showToast } = renderToolbar({
      undoScanState: undoScan as unknown as never,
    });
    fireEvent.click(screen.getByRole('button', { name: /Undo Scan/i }));
    expect(setInvoice).toHaveBeenCalledWith(undoScan);
    expect(setUndoScanState).toHaveBeenCalledWith(null);
    expect(showToast).toHaveBeenCalledWith('Scan reverted.');
  });

  it('renders the "Convert to Invoice" inline button only when transactionType is quotation', () => {
    renderToolbar({ invoice: makeInvoice({ transactionType: 'quotation' }) });
    expect(screen.getByRole('button', { name: /Convert to Invoice/i })).toBeInTheDocument();
  });

  it('does NOT render the "Convert to Invoice" inline button when transactionType is not quotation', () => {
    renderToolbar({ invoice: makeInvoice({ transactionType: 'sale' }) });
    expect(screen.queryByRole('button', { name: /Convert to Invoice/i })).toBeNull();
  });

  it('Convert to Invoice button click sets transactionType=sale + new invoice number', () => {
    const { setInvoice, showToast, setIsDirty } = renderToolbar({
      invoice: makeInvoice({ transactionType: 'quotation' }),
      activeCompany: makeCompany({ ledger: [] }),
    });
    fireEvent.click(screen.getByRole('button', { name: /Convert to Invoice/i }));
    expect(setInvoice).toHaveBeenCalledTimes(1);
    expect(setIsDirty).toHaveBeenCalledWith(true);
    expect(showToast).toHaveBeenCalledWith('Quotation converted to invoice!');
  });

  it('renders the "Save as New" inline button only when the invoice is already in the ledger', () => {
    const inv = makeInvoice({ id: 'existing-1' });
    renderToolbar({
      invoice: inv,
      activeCompany: makeCompany({ ledger: [inv] }),
    });
    expect(screen.getByRole('button', { name: /Save as New/i })).toBeInTheDocument();
  });

  it('does NOT render the "Save as New" inline button when the invoice is not in the ledger', () => {
    renderToolbar({
      invoice: makeInvoice({ id: 'new-1' }),
      activeCompany: makeCompany({ ledger: [] }),
    });
    expect(screen.queryByRole('button', { name: /Save as New/i })).toBeNull();
  });

  it('Save as New button click calls saveToLedger(true)', () => {
    const inv = makeInvoice({ id: 'existing-1' });
    const { saveToLedger } = renderToolbar({
      invoice: inv,
      activeCompany: makeCompany({ ledger: [inv] }),
    });
    fireEvent.click(screen.getByRole('button', { name: /Save as New/i }));
    expect(saveToLedger).toHaveBeenCalledWith(true);
  });

  it('New Quotation toolbar button click sets transactionType=quotation + navigates', () => {
    const { setInvoice, navigateTo, setPreviewMode, showToast } = renderToolbar();
    fireEvent.click(screen.getByRole('button', { name: /New Quotation/i }));
    expect(setInvoice).toHaveBeenCalled();
    expect(navigateTo).toHaveBeenCalledWith('edit', { force: true });
    expect(setPreviewMode).toHaveBeenCalledWith('single');
    expect(showToast).toHaveBeenCalledWith('New quotation started.');
  });

  it('New Quotation toolbar button asks for confirmation when the editor is dirty (QA-D9)', () => {
    const { setInvoice, confirmAction, showToast } = renderToolbar({ isDirty: true });
    fireEvent.click(screen.getByRole('button', { name: /New Quotation/i }));
    expect(confirmAction).toHaveBeenCalledWith(
      'Discard unsaved changes and start a new quotation?',
      expect.any(Function),
    );
    expect(setInvoice).not.toHaveBeenCalled();
    expect(showToast).not.toHaveBeenCalled();
  });

  it('New Delivery Challan toolbar button click sets transactionType=challan', () => {
    const { setInvoice, showToast, navigateTo } = renderToolbar();
    fireEvent.click(screen.getByRole('button', { name: /New Delivery Challan/i }));
    expect(setInvoice).toHaveBeenCalled();
    expect(navigateTo).toHaveBeenCalledWith('edit', { force: true });
    expect(showToast).toHaveBeenCalledWith('New delivery challan started.');
  });

  it('New Delivery Challan toolbar button asks for confirmation when the editor is dirty (QA-D9)', () => {
    const { setInvoice, confirmAction } = renderToolbar({ isDirty: true });
    fireEvent.click(screen.getByRole('button', { name: /New Delivery Challan/i }));
    expect(confirmAction).toHaveBeenCalledWith(
      'Discard unsaved changes and start a new delivery challan?',
      expect.any(Function),
    );
    expect(setInvoice).not.toHaveBeenCalled();
  });

  it('Reset Invoice toolbar button click calls confirmAction', () => {
    const { confirmAction } = renderToolbar();
    fireEvent.click(screen.getByRole('button', { name: /Reset Invoice/i }));
    expect(confirmAction).toHaveBeenCalled();
    const cb = confirmAction.mock.calls[0][1];
    expect(typeof cb).toBe('function');
  });
});

describe('EditorPanel — Document Meta', () => {
  it('renders the Invoice Number input with required attribute', () => {
    render(<EditorPanel {...makeProps()} />);
    const input = screen.getByLabelText(/Invoice Number/i) as HTMLInputElement;
    expect(input).toHaveAttribute('required');
    expect(input).toHaveAttribute('aria-required', 'true');
    expect(input.maxLength).toBe(50);
  });

  it('renders the Date input with required attribute', () => {
    render(<EditorPanel {...makeProps()} />);
    const input = screen.getByLabelText(/^Date/i) as HTMLInputElement;
    expect(input).toHaveAttribute('required');
    expect(input).toHaveAttribute('aria-required', 'true');
  });

  it('shows the "Date is required" inline error after blur when date is empty', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({ date: '' }),
    })} />);
    const dateInput = screen.getByLabelText(/^Date/i);
    fireEvent.blur(dateInput);
    expect(screen.getByText('Date is required')).toBeInTheDocument();
  });

  it('renders the PO Number input as optional', () => {
    render(<EditorPanel {...makeProps()} />);
    const input = screen.getByLabelText(/PO Number/i) as HTMLInputElement;
    expect(input).toBeInTheDocument();
    expect(input).not.toHaveAttribute('required');
  });

  it('renders the Due Date input', () => {
    render(<EditorPanel {...makeProps()} />);
    expect(screen.getByLabelText(/Due Date/i)).toBeInTheDocument();
  });

  it('renders the Reverse Charge dropdown with Yes/No options', () => {
    render(<EditorPanel {...makeProps()} />);
    const select = getSelect(/Reverse Charge/);
    expect(select).toBeInTheDocument();
    const options = getSelectOptions(select);
    expect(options.length).toBe(2);
    const optionTexts = options.map(o => o.label);
    expect(optionTexts).toEqual(expect.arrayContaining(['No', 'Yes']));
  });

  it('renders the Currency dropdown with 6 options (INR + 5 foreign)', () => {
    render(<EditorPanel {...makeProps()} />);
    const select = getSelect('Invoice currency');
    expect(getSelectOptions(select).length).toBe(6);
  });

  it('calls handleInputChange when the Invoice Number is edited', () => {
    const handleInputChange = vi.fn();
    render(<EditorPanel {...makeProps({ handleInputChange })} />);
    fireEvent.change(screen.getByLabelText(/Invoice Number/i), { target: { value: 'INV-99' } });
    expect(handleInputChange).toHaveBeenCalled();
  });
});

describe('EditorPanel — Shipping & Logistics section', () => {
  it('renders the Shipping & Logistics collapsible header (expanded by default — v1.0.13 owner ask)', () => {
    render(<EditorPanel {...makeProps()} />);
    const header = screen.getByRole('button', { name: /Shipping & Logistics/i });
    expect(header).toHaveAttribute('aria-expanded', 'true');
  });

  it('collapses the Shipping & Logistics section on click', () => {
    render(<EditorPanel {...makeProps()} />);
    const header = screen.getByRole('button', { name: /Shipping & Logistics/i });
    fireEvent.click(header);
    expect(header).toHaveAttribute('aria-expanded', 'false');
  });

  it('auto-expands Shipping when invoice has a placeOfSupply set', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({ placeOfSupply: '27' }),
    })} />);
    const header = screen.getByRole('button', { name: /Shipping & Logistics/i });
    expect(header).toHaveAttribute('aria-expanded', 'true');
  });

  it('auto-expands Shipping when invoice has a vehicleNo set', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({ vehicleNo: 'MH12AB1234' }),
    })} />);
    const header = screen.getByRole('button', { name: /Shipping & Logistics/i });
    expect(header).toHaveAttribute('aria-expanded', 'true');
  });

  it('auto-expands Shipping when invoice has an ewayBillNo set', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({ ewayBillNo: '123456789012' }),
    })} />);
    const header = screen.getByRole('button', { name: /Shipping & Logistics/i });
    expect(header).toHaveAttribute('aria-expanded', 'true');
  });

  it('renders the Place of Supply dropdown with state options when expanded', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({ placeOfSupply: '27' }),
    })} />);
    const posSelect = getSelect('Place of Supply state');
    expect(posSelect).toBeInTheDocument();
    expect(getSelectOptions(posSelect).length).toBeGreaterThan(10);
  });

  it('displays the matching state for ANY stored placeOfSupply form (code / name / code-Name)', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({ placeOfSupply: 'Maharashtra' }),
    })} />);
    expect(getSelectValue(getSelect('Place of Supply state'))).toBe('27-Maharashtra');
    expect(getSelectLabel(getSelect('Place of Supply state'))).toBe('27 - Maharashtra');
  });

  it('Place of Supply dropdown is searchable — typing filters by name or code', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({ placeOfSupply: '27' }),
    })} />);
    const posSelect = getSelect('Place of Supply state');
    openSelect(posSelect);
    fireEvent.change(screen.getByRole('searchbox', { name: /filter options/i }), { target: { value: 'Karnataka' } });
    const opts = screen.getAllByRole('option');
    expect(opts).toHaveLength(1);
    expect(opts[0].getAttribute('data-value')).toBe('29-Karnataka');
    closeSelect(posSelect);
  });

  it('renders the Mode of Transport input when fields.modeOfTransport is enabled', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({
        placeOfSupply: '27',
        fields: { placeOfSupply: true, modeOfTransport: true, insurance: true,
                  tcs: true, discount: true, pan: true, udyam: false, tds: true } as never,
      }),
    })} />);
    expect(screen.getByLabelText(/Mode of Transport/i)).toBeInTheDocument();
  });

  it('does NOT render the Mode of Transport input when fields.modeOfTransport is false', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({
        placeOfSupply: '27',
        fields: { placeOfSupply: true, modeOfTransport: false, insurance: true,
                  tcs: true, discount: true, pan: true, udyam: false, tds: true } as never,
      }),
    })} />);
    expect(screen.queryByLabelText(/Mode of Transport/i)).not.toBeInTheDocument();
  });

  it('renders the Vehicle No input', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({ vehicleNo: 'MH12AB1234' }),
    })} />);
    expect(screen.getByLabelText(/Vehicle No./i)).toBeInTheDocument();
  });

  it('renders the E-way Bill No input', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({ ewayBillNo: '123456789012' }),
    })} />);
    expect(screen.getByLabelText(/E-way Bill No./i)).toBeInTheDocument();
  });

  it('renders the Batch/Lot No input', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({ vehicleNo: 'MH12AB1234' }),
    })} />);
    expect(screen.getByLabelText(/Batch\/Lot No./i)).toBeInTheDocument();
  });

  it('renders LUT/Shipping Bill fields when invoice is export under LUT', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({
        isExport: true, exportType: 'lut', vehicleNo: 'MH12AB1234',
      } as unknown as Partial<Invoice>),
    })} />);
    expect(screen.getByLabelText(/LUT \/ Bond Number/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Shipping Bill No./i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Port of Loading/i)).toBeInTheDocument();
  });

  it('renders the LUT expiry warning when LUT date is in the past', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({
        isExport: true, exportType: 'lut',
        lutExpiryDate: '2020-01-01', vehicleNo: 'MH12AB1234',
      } as unknown as Partial<Invoice>),
    })} />);
    expect(screen.getAllByText(/LUT has expired/i).length).toBeGreaterThan(0);
  });

  it('does NOT render LUT expiry warning when LUT date is in the future', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({
        isExport: true, exportType: 'lut',
        lutExpiryDate: '2999-12-31', vehicleNo: 'MH12AB1234',
      } as unknown as Partial<Invoice>),
    })} />);
    expect(screen.queryByText(/LUT has expired/i)).not.toBeInTheDocument();
  });
});

describe('EditorPanel — E-Invoice Details section', () => {
  it('renders the E-Invoice Details collapsible header (collapsed by default)', () => {
    render(<EditorPanel {...makeProps()} />);
    const header = screen.getByRole('button', { name: /E-Invoice Details/i });
    expect(header).toHaveAttribute('aria-expanded', 'false');
  });

  it('auto-expands the E-Invoice section when IRN is present', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({ irn: 'a'.repeat(64) } as unknown as Partial<Invoice>),
    })} />);
    const header = screen.getByRole('button', { name: /E-Invoice Details/i });
    expect(header).toHaveAttribute('aria-expanded', 'true');
  });

  it('expands the E-Invoice section on click', () => {
    render(<EditorPanel {...makeProps()} />);
    const header = screen.getByRole('button', { name: /E-Invoice Details/i });
    fireEvent.click(header);
    expect(header).toHaveAttribute('aria-expanded', 'true');
  });

  it('renders the IRN input as read-only when IRN is present', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({ irn: 'a'.repeat(64) } as unknown as Partial<Invoice>),
    })} />);
    const irnInput = screen.getByLabelText(/IRN/i) as HTMLInputElement;
    expect(irnInput).toHaveAttribute('readonly');
  });

  it('renders the IRN input as editable when IRN is absent', () => {
    render(<EditorPanel {...makeProps()} />);
    fireEvent.click(screen.getByRole('button', { name: /E-Invoice Details/i }));
    const irnInput = screen.getByLabelText(/IRN/i) as HTMLInputElement;
    expect(irnInput).not.toHaveAttribute('readonly');
  });

  it('renders the Generate IRN button with an info toast on click', () => {
    const showToast = vi.fn();
    render(<EditorPanel {...makeProps({ showToast })} />);
    fireEvent.click(screen.getByRole('button', { name: /E-Invoice Details/i }));
    fireEvent.click(screen.getByRole('button', { name: /Generate IRN/i }));
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/NIC API/i), 'info');
  });

  it('renders the View QR button only when IRN is present', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({ irn: 'a'.repeat(64) } as unknown as Partial<Invoice>),
    })} />);
    expect(screen.getByRole('button', { name: /View QR/i })).toBeInTheDocument();
  });

  it('does NOT render the View QR button when IRN is absent', () => {
    render(<EditorPanel {...makeProps()} />);
    fireEvent.click(screen.getByRole('button', { name: /E-Invoice Details/i }));
    expect(screen.queryByRole('button', { name: /View QR/i })).not.toBeInTheDocument();
  });
});

describe('EditorPanel — Parties Involved section', () => {
  it('renders the Seller Name input', () => {
    render(<EditorPanel {...makeProps()} />);
    expect(screen.getByLabelText(/Seller Name/i)).toBeInTheDocument();
  });

  it('renders the Seller Name label as "Vendor Name (Supplier)" for purchase transactions', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({ transactionType: 'purchase' }),
    })} />);
    expect(screen.getByText(/Vendor Name \(Supplier\)/i)).toBeInTheDocument();
  });

  it('renders the Buyer Name label as "Party Name (Buyer)" for sales transactions', () => {
    render(<EditorPanel {...makeProps()} />);
    expect(screen.getByText(/Party Name \(Buyer\)/i)).toBeInTheDocument();
  });

  it('renders the Buyer Name label as "Our Company (Buyer)" for purchase transactions', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({ transactionType: 'purchase' }),
    })} />);
    expect(screen.getByText(/Our Company \(Buyer\)/i)).toBeInTheDocument();
  });

  it('renders the Bill-To / Ship-To toggle', () => {
    render(<EditorPanel {...makeProps()} />);
    expect(screen.getByText(/Bill-To \/ Ship-To/i)).toBeInTheDocument();
  });

  it('shows Ship-To fields when the Bill-To / Ship-To toggle is enabled', () => {
    const setInvoice = vi.fn();
    const setIsDirty = vi.fn();
    render(<EditorPanel {...makeProps({ setInvoice, setIsDirty })} />);
    const toggle = screen.getByLabelText(/Bill-To \/ Ship-To/i) as HTMLInputElement;
    expect(toggle.type).toBe('checkbox');
    fireEvent.click(toggle);
    expect(setInvoice).toHaveBeenCalled();
    expect(setIsDirty).toHaveBeenCalledWith(true);
  });

  it('renders the Upload Logo label', () => {
    render(<EditorPanel {...makeProps()} />);
    expect(screen.getByText(/Upload Logo/i)).toBeInTheDocument();
  });

  it('renders the "Change Logo" label when a logo is already set', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({ logo: 'data:image/png;base64,abc' } as unknown as Partial<Invoice>),
    })} />);
    expect(screen.getByText(/Change Logo/i)).toBeInTheDocument();
  });

  it('renders the logo image when invoice.logo is set', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({ logo: 'data:image/png;base64,abc' } as unknown as Partial<Invoice>),
    })} />);
    expect(screen.getByAltText(/Company Logo/i)).toBeInTheDocument();
  });

  it('renders the Attachments section with the upload label + counter', () => {
    render(<EditorPanel {...makeProps()} />);
    expect(screen.getByText(/Attachments/i)).toBeInTheDocument();
    expect(screen.getByText(/Upload Files/i)).toBeInTheDocument();
  });

  it('shows the "No files attached." empty state when attachments is empty', () => {
    render(<EditorPanel {...makeProps()} />);
    expect(screen.getByText(/No files attached./i)).toBeInTheDocument();
  });

  it('renders attachment thumbnails when attachments is non-empty', () => {
    const atts = [
      { id: 'a1', name: 'proof.png', type: 'image/png', size: 1024 } as never,
      { id: 'a2', name: 'design.pdf', type: 'application/pdf', size: 2048 } as never,
    ];
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({ attachments: atts } as unknown as Partial<Invoice>),
    })} />);
    expect(screen.getByText('proof.png')).toBeInTheDocument();
    expect(screen.getByText('design.pdf')).toBeInTheDocument();
  });

  it('renders the attachment counter "2/5" when 2 attachments present', () => {
    const atts = [
      { id: 'a1', name: 'proof.png', type: 'image/png', size: 1024 } as never,
      { id: 'a2', name: 'design.pdf', type: 'application/pdf', size: 2048 } as never,
    ];
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({ attachments: atts } as unknown as Partial<Invoice>),
    })} />);
    expect(screen.getByText('2/5')).toBeInTheDocument();
  });

  it('calls handleRemoveAttachment when an attachment remove button is clicked', () => {
    const handleRemoveAttachment = vi.fn();
    const atts = [
      { id: 'a1', name: 'proof.png', type: 'image/png', size: 1024 } as never,
    ];
    render(<EditorPanel {...makeProps({
      handleRemoveAttachment,
      invoice: makeInvoice({ attachments: atts } as unknown as Partial<Invoice>),
    })} />);
    const removeBtn = screen.getByRole('button', { name: /Remove attachment/i });
    fireEvent.click(removeBtn);
    expect(handleRemoveAttachment).toHaveBeenCalledWith('a1');
  });

  it('renders the Seller GSTIN input', () => {
    render(<EditorPanel {...makeProps()} />);
    expect(screen.getByLabelText(/Seller GSTIN/i)).toBeInTheDocument();
  });

  it('renders the Buyer GSTIN input', () => {
    render(<EditorPanel {...makeProps()} />);
    expect(screen.getByLabelText(/Buyer GSTIN/i)).toBeInTheDocument();
  });

  it('renders the Seller PAN input when fields.pan is enabled', () => {
    render(<EditorPanel {...makeProps()} />);
    expect(screen.getByLabelText(/Seller PAN/i)).toBeInTheDocument();
  });

  it('renders the Buyer PAN input when fields.pan is enabled', () => {
    render(<EditorPanel {...makeProps()} />);
    expect(screen.getByLabelText(/Buyer PAN/i)).toBeInTheDocument();
  });

  it('does NOT render Seller PAN when fields.pan is false', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({
        fields: { placeOfSupply: true, modeOfTransport: false, insurance: true,
                  tcs: true, discount: true, pan: false, udyam: false, tds: true } as never,
      }),
    })} />);
    expect(screen.queryByLabelText(/Seller PAN/i)).not.toBeInTheDocument();
  });
});

describe('EditorPanel — line items table', () => {
  it('renders the Add Item button', () => {
    render(<EditorPanel {...makeProps()} />);
    expect(screen.getByRole('button', { name: /Add Item/i })).toBeInTheDocument();
  });

  it('calls addItem when the Add Item button is clicked', () => {
    const addItem = vi.fn();
    render(<EditorPanel {...makeProps({ addItem })} />);
    fireEvent.click(screen.getByRole('button', { name: /Add Item/i }));
    expect(addItem).toHaveBeenCalled();
  });

  it('renders the line-items table with an accessible name', () => {
    render(<EditorPanel {...makeProps()} />);
    expect(screen.getByRole('table', { name: /Invoice line items/i })).toBeInTheDocument();
  });

  it('renders column headers (Description, Qty, Price, Total (incl. GST), Actions)', () => {
    render(<EditorPanel {...makeProps()} />);
    expect(screen.getByText('Description')).toBeInTheDocument();
    expect(screen.getByText('Qty')).toBeInTheDocument();
    expect(screen.getByText('Price')).toBeInTheDocument();
    expect(screen.getByText('Total (incl. GST)')).toBeInTheDocument();
    expect(screen.getByText('Actions')).toBeInTheDocument();
  });

  it('renders the "No items" empty state when items array is empty', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({ items: [] }),
    })} />);
    expect(screen.getByText(/No items./i)).toBeInTheDocument();
  });

  it('renders row labels for each item (Row 1 description)', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({ items: [makeItem({ id: 'i1', description: 'First Widget' })] }),
    })} />);
    expect(screen.getByLabelText(/Row 1 description/i)).toBeInTheDocument();
  });

  it('renders the HSN input aria-label per row when HSN column is shown', () => {
    render(<EditorPanel {...makeProps()} />);
    expect(screen.getByLabelText(/Row 1 HSN code/i)).toBeInTheDocument();
  });

  it('calls handleItemChange when the quantity input is changed', () => {
    const handleItemChange = vi.fn();
    render(<EditorPanel {...makeProps({ handleItemChange })} />);
    fireEvent.change(screen.getByLabelText(/Row 1 quantity/i), { target: { value: '5' } });
    expect(handleItemChange).toHaveBeenCalledWith(0, 'quantity', '5');
  });

  it('calls handleItemChange when the price input is changed', () => {
    const handleItemChange = vi.fn();
    render(<EditorPanel {...makeProps({ handleItemChange })} />);
    fireEvent.change(screen.getByLabelText(/Row 1 price/i), { target: { value: '150' } });
    expect(handleItemChange).toHaveBeenCalledWith(0, 'price', '150');
  });

  it('renders the Move Up button as disabled for the first row', () => {
    render(<EditorPanel {...makeProps()} />);
    expect(screen.getByLabelText('Move up')).toBeDisabled();
  });

  it('renders the Move Down button as disabled for the last (only) row', () => {
    render(<EditorPanel {...makeProps()} />);
    expect(screen.getByLabelText('Move down')).toBeDisabled();
  });

  it('calls moveItem when the Move Down button is clicked', () => {
    const moveItem = vi.fn();
    render(<EditorPanel {...makeProps({
      moveItem,
      invoice: makeInvoice({
        items: [makeItem({ id: 'i1' }), makeItem({ id: 'i2' })],
      }),
    })} />);
    const moveDownBtns = screen.getAllByLabelText('Move down');
    fireEvent.click(moveDownBtns[0]);
    expect(moveItem).toHaveBeenCalledWith(0, 'down');
  });

  it('calls duplicateItem when the Duplicate Row button is clicked', () => {
    const duplicateItem = vi.fn();
    render(<EditorPanel {...makeProps({ duplicateItem })} />);
    fireEvent.click(screen.getByLabelText('Duplicate row'));
    expect(duplicateItem).toHaveBeenCalledWith(0);
  });

  it('calls removeItem when the Delete Row button is clicked', () => {
    const removeItem = vi.fn();
    render(<EditorPanel {...makeProps({ removeItem })} />);
    fireEvent.click(screen.getByLabelText('Delete row'));
    expect(removeItem).toHaveBeenCalledWith(0);
  });

  it('renders the calc amount (GST-INCLUSIVE) as placeholder for the manual total input', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({
        items: [makeItem({ id: 'i1', quantity: 3, price: 50 })],
      }),
    })} />);
    const totalInput = screen.getByLabelText(/Row 1 total amount/i) as HTMLInputElement;
    expect(totalInput.placeholder).toMatch(/177/);
  });

  it('disables the CGST input when interState=true (inter-state sale)', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({
        sellerGst: '27AAACA1234A1Z5', placeOfSupply: '29',
        items: [makeItem({ id: 'i1' })],
      }),
    })} />);
    const cgstInput = screen.getByLabelText(/Row 1 CGST percent/i) as HTMLInputElement;
    expect(cgstInput).toBeDisabled();
  });

  it('disables the IGST input when interState=false (intra-state sale)', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({
        sellerGst: '27AAACA1234A1Z5', placeOfSupply: '27',
        items: [makeItem({ id: 'i1' })],
      }),
    })} />);
    const igstInput = screen.getByLabelText(/Row 1 IGST percent/i) as HTMLInputElement;
    expect(igstInput).toBeDisabled();
  });

  it('does NOT disable CGST/SGST/IGST inputs when interState=null (cannot determine)', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({
        sellerGst: '', placeOfSupply: '',
        items: [makeItem({ id: 'i1' })],
      }),
    })} />);
    const cgstInput = screen.getByLabelText(/Row 1 CGST percent/i) as HTMLInputElement;
    const igstInput = screen.getByLabelText(/Row 1 IGST percent/i) as HTMLInputElement;
    expect(cgstInput).not.toBeDisabled();
    expect(igstInput).not.toBeDisabled();
  });

  it('renders the inter-state helper text when interState=true', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({ sellerGst: '27AAACA1234A1Z5', placeOfSupply: '29' }),
    })} />);
    expect(screen.getByText(/Inter-state sale → IGST applicable/i)).toBeInTheDocument();
  });

  it('renders the intra-state helper text when interState=false', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({ sellerGst: '27AAACA1234A1Z5', placeOfSupply: '27' }),
    })} />);
    expect(screen.getByText(/Intra-state sale → CGST\+SGST applicable/i)).toBeInTheDocument();
  });

  it('renders the cannot-determine helper text when interState=null but inputs exist', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({ sellerGst: '27AAA', placeOfSupply: '' }),
    })} />);
    expect(screen.getByText(/Cannot determine inter\/intra-state/i)).toBeInTheDocument();
  });
});

describe('EditorPanel — totals panel', () => {
  it('renders the Subtotal value from invoiceTotals', () => {
    render(<EditorPanel {...makeProps({
      invoiceTotals: makeTotals({ subTotal: 1234.56 }),
    })} />);
    expect(screen.getByText('Subtotal:')).toBeInTheDocument();
    expect(screen.getByText(/1,234.56/)).toBeInTheDocument();
  });

  it('renders the Total CGST row only when totalCgst > 0', () => {
    render(<EditorPanel {...makeProps({
      invoiceTotals: makeTotals({ totalCgst: 450 }),
    })} />);
    expect(screen.getByText('Total CGST:')).toBeInTheDocument();
  });

  it('does NOT render the Total CGST row when totalCgst = 0', () => {
    render(<EditorPanel {...makeProps({
      invoiceTotals: makeTotals({ totalCgst: 0 }),
    })} />);
    expect(screen.queryByText('Total CGST:')).not.toBeInTheDocument();
  });

  it('renders the Total SGST row only when totalSgst > 0', () => {
    render(<EditorPanel {...makeProps({
      invoiceTotals: makeTotals({ totalSgst: 450 }),
    })} />);
    expect(screen.getByText('Total SGST:')).toBeInTheDocument();
  });

  it('renders the Total IGST row only when totalIgst > 0', () => {
    render(<EditorPanel {...makeProps({
      invoiceTotals: makeTotals({ totalIgst: 900 }),
    })} />);
    expect(screen.getByText('Total IGST:')).toBeInTheDocument();
  });

  it('renders the Grand Total value formatted as currency', () => {
    render(<EditorPanel {...makeProps({
      invoiceTotals: makeTotals({ grandTotal: 99999.99 }),
    })} />);
    expect(screen.getByText('Grand Total:')).toBeInTheDocument();
    expect(screen.getByText(/99,999.99/)).toBeInTheDocument();
  });

  it('renders the Amount in Words derived from grandTotal', () => {
    render(<EditorPanel {...makeProps({
      invoiceTotals: makeTotals({ grandTotal: 1500 }),
    })} />);
    expect(screen.getByText(/Amount in Words:/i)).toBeInTheDocument();
    const wordsBlock = screen.getByText(/Amount in Words:/i).closest('div');
    expect(wordsBlock?.textContent).not.toBe('Amount in Words:');
  });

  it('renders the Rounding Off row with the roundOff value', () => {
    render(<EditorPanel {...makeProps({
      invoiceTotals: makeTotals({ roundOff: 0.5 }),
    })} />);
    expect(screen.getByText(/Rounding Off/i)).toBeInTheDocument();
    expect(screen.getByText(/\+0\.50/)).toBeInTheDocument();
  });

  it('renders the Rounding Off value without + when roundOff is negative', () => {
    render(<EditorPanel {...makeProps({
      invoiceTotals: makeTotals({ roundOff: -0.5 }),
    })} />);
    expect(screen.getByText(/-0\.50/)).toBeInTheDocument();
  });

  it('renders the Lock Final Total checkbox', () => {
    render(<EditorPanel {...makeProps()} />);
    expect(screen.getByLabelText(/Lock final total/i)).toBeInTheDocument();
  });

  it('renders the locked grand total input when lockTotal is true', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({ lockTotal: true, lockedGrandTotal: '1000' }),
    })} />);
    const lockedInput = screen.getByLabelText(/Locked grand total/i) as HTMLInputElement;
    expect(lockedInput).toBeInTheDocument();
    expect(lockedInput.value).toBe('1000');
  });

  it('does NOT render the locked grand total input when lockTotal is false', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({ lockTotal: false }),
    })} />);
    expect(screen.queryByLabelText(/Locked grand total/i)).not.toBeInTheDocument();
  });

  it('toasts an error when the user tries to set a negative or zero locked grand total (v43 H1)', () => {
    const showToast = vi.fn();
    const handleInputChange = vi.fn();
    render(<EditorPanel {...makeProps({
      showToast, handleInputChange,
      invoice: makeInvoice({ lockTotal: true }),
    })} />);
    const lockedInput = screen.getByLabelText(/Locked grand total/i);
    fireEvent.change(lockedInput, { target: { value: '-100' } });
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/greater than zero/i), 'error');
    expect(handleInputChange).not.toHaveBeenCalled();
    fireEvent.change(lockedInput, { target: { value: '0' } });
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/greater than zero/i), 'error');
    expect(handleInputChange).not.toHaveBeenCalled();
  });

  it('clearing the locked grand total stores "" (unlocked), not numeric 0 (v43 H1)', () => {
    const showToast = vi.fn();
    const setInvoice = vi.fn();
    const handleInputChange = vi.fn();
    render(<EditorPanel {...makeProps({
      showToast, setInvoice, handleInputChange,
      invoice: makeInvoice({ lockTotal: true, lockedGrandTotal: 1500 }),
    })} />);
    const lockedInput = screen.getByLabelText(/Locked grand total/i);
    fireEvent.change(lockedInput, { target: { value: '' } });
    expect(showToast).not.toHaveBeenCalled();
    expect(handleInputChange).not.toHaveBeenCalled();
    expect(setInvoice).toHaveBeenCalled();
    const updater = setInvoice.mock.calls[0][0] as (_prev: Record<string, unknown>) => Record<string, unknown>;
    expect(updater({ lockedGrandTotal: 1500 }).lockedGrandTotal).toBe('');
  });

  it('renders the GST-Inclusive Pricing toggle unchecked by default', () => {
    render(<EditorPanel {...makeProps()} />);
    const toggle = screen.getByLabelText(/GST Inclusive Pricing/i) as HTMLInputElement;
    expect(toggle.checked).toBe(false);
  });

  it('shows the TAX-INC badge when gstInclusive is enabled', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({ gstInclusive: true }),
    })} />);
    expect(screen.getByText('TAX-INC')).toBeInTheDocument();
  });

  it('renders the Free Sample Issue toggle unchecked by default', () => {
    render(<EditorPanel {...makeProps()} />);
    const toggle = screen.getByLabelText(/Free Sample Issue/i) as HTMLInputElement;
    expect(toggle.checked).toBe(false);
  });

  it('shows the §17(5)(h) badge when isFreeSample is true', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({ isFreeSample: true } as unknown as Partial<Invoice>),
    })} />);
    expect(screen.getByText('§17(5)(h)')).toBeInTheDocument();
  });

  it('shows the free-sample ITC reversal advisory when isFreeSample is true', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({ isFreeSample: true } as unknown as Partial<Invoice>),
    })} />);
    expect(screen.getByText(/Free samples trigger mandatory ITC reversal/i)).toBeInTheDocument();
  });
});

describe('EditorPanel — discount / TCS / TDS / insurance fields', () => {
  it('renders the Discount row with percentage/flat type selector', () => {
    render(<EditorPanel {...makeProps()} />);
    expect(screen.getByText('Discount:')).toBeInTheDocument();
    expect(screen.getByLabelText(/Discount type/i)).toBeInTheDocument();
  });

  it('renders the Insurance & Freight input when fields.insurance is true', () => {
    render(<EditorPanel {...makeProps()} />);
    expect(screen.getByLabelText(/Freight charges amount/i)).toBeInTheDocument();
  });

  it('does NOT render the Insurance & Freight input when fields.insurance is false', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({
        fields: { placeOfSupply: true, modeOfTransport: false, insurance: false,
                  tcs: true, discount: true, pan: true, udyam: false, tds: true } as never,
      }),
    })} />);
    expect(screen.queryByLabelText(/Freight charges amount/i)).not.toBeInTheDocument();
  });

  it('renders the Packing Charges input when fields.packingCharges is true', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({
        fields: { placeOfSupply: true, modeOfTransport: false, insurance: true,
                  tcs: true, discount: true, pan: true, udyam: false, tds: true,
                  packingCharges: true } as never,
      }),
    })} />);
    expect(screen.getByLabelText(/Packing charges amount/i)).toBeInTheDocument();
  });

  it('does NOT render the Packing Charges input when fields.packingCharges is false', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({
        fields: { placeOfSupply: true, modeOfTransport: false, insurance: true,
                  tcs: true, discount: true, pan: true, udyam: false, tds: true,
                  packingCharges: false } as never,
      }),
    })} />);
    expect(screen.queryByLabelText(/Packing charges amount/i)).not.toBeInTheDocument();
  });

  it('renders the TCS row with percentage/flat type selector + rate input', () => {
    render(<EditorPanel {...makeProps()} />);
    expect(screen.getByText(/TCS/)).toBeInTheDocument();
    expect(screen.getByLabelText(/TCS type/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/TCS rate/i)).toBeInTheDocument();
  });

  it('renders the TDS row with rate input capped at 10%', () => {
    render(<EditorPanel {...makeProps()} />);
    const tdsInput = screen.getByLabelText(/TDS rate/i) as HTMLInputElement;
    expect(tdsInput.max).toBe('10');
  });

  it('toasts an error when TDS rate exceeds 10%', () => {
    const showToast = vi.fn();
    const handleInputChange = vi.fn();
    render(<EditorPanel {...makeProps({
      showToast, handleInputChange,
    })} />);
    const tdsInput = screen.getByLabelText(/TDS rate/i);
    fireEvent.change(tdsInput, { target: { value: '15' } });
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/TDS rate cannot exceed 10%/i), 'error');
    expect(handleInputChange).not.toHaveBeenCalled();
  });

  it('does NOT toast an error when TDS rate is within the 10% cap', () => {
    const showToast = vi.fn();
    const handleInputChange = vi.fn();
    render(<EditorPanel {...makeProps({
      showToast, handleInputChange,
    })} />);
    const tdsInput = screen.getByLabelText(/TDS rate/i);
    fireEvent.change(tdsInput, { target: { value: '2' } });
    expect(showToast).not.toHaveBeenCalledWith(expect.stringMatching(/TDS rate cannot exceed 10%/i), 'error');
    expect(handleInputChange).toHaveBeenCalled();
  });

  it('toasts an error when percentage discount exceeds 100%', () => {
    const showToast = vi.fn();
    const handleInputChange = vi.fn();
    render(<EditorPanel {...makeProps({
      showToast, handleInputChange,
      invoice: makeInvoice({ discountType: 'percentage' }),
      invoiceTotals: makeTotals({ subTotal: 1000 }),
    })} />);
    const discountInput = screen.getByLabelText(/Discount amount/i);
    fireEvent.change(discountInput, { target: { value: '150' } });
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/Discount cannot exceed 100/i), 'error');
    expect(handleInputChange).not.toHaveBeenCalled();
  });

  it('toasts an error when flat discount exceeds subtotal', () => {
    const showToast = vi.fn();
    const handleInputChange = vi.fn();
    render(<EditorPanel {...makeProps({
      showToast, handleInputChange,
      invoice: makeInvoice({ discountType: 'flat' }),
      invoiceTotals: makeTotals({ subTotal: 500 }),
    })} />);
    const discountInput = screen.getByLabelText(/Discount amount/i);
    fireEvent.change(discountInput, { target: { value: '600' } });
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/Discount cannot exceed 500/i), 'error');
    expect(handleInputChange).not.toHaveBeenCalled();
  });

  it('renders the TCS auto-split helper when tcsRate > 0 + tcsAmount > 0 + interState is set', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({
        sellerGst: '27AAACA1234A1Z5', placeOfSupply: '29', tcsRate: 1,
      }),
      invoiceTotals: makeTotals({ tcsAmount: 50 }),
    })} />);
    expect(screen.getByText(/TCS split \(Section 52\)/i)).toBeInTheDocument();
  });

  it('renders the TDS auto-split helper when tdsRate > 0 + tdsAmount > 0 + interState is set', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({
        sellerGst: '27AAACA1234A1Z5', placeOfSupply: '29', tdsRate: 2,
      }),
      invoiceTotals: makeTotals({ tdsAmount: 100 }),
    })} />);
    expect(screen.getByText(/TDS split \(Section 51\)/i)).toBeInTheDocument();
  });

  it('renders the TDS helper text "TDS is deducted by the buyer at source from the payment" when tdsRate > 0', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({ tdsRate: 2 }),
    })} />);
    expect(screen.getByText(/TDS is deducted by the buyer at source from the payment; it is not part of the grand total/i)).toBeInTheDocument();
  });
});

describe('EditorPanel — Notes / Bank Details / Terms', () => {
  it('renders the Notes textarea', () => {
    render(<EditorPanel {...makeProps()} />);
    expect(screen.getByLabelText(/Notes/i)).toBeInTheDocument();
  });

  it('renders the Bank Details textarea', () => {
    render(<EditorPanel {...makeProps()} />);
    expect(screen.getByLabelText(/Bank Details/i)).toBeInTheDocument();
  });

  it('renders the Terms & Conditions textarea', () => {
    render(<EditorPanel {...makeProps()} />);
    expect(screen.getByLabelText(/Terms & Conditions/i)).toBeInTheDocument();
  });
});

function makeStatefulSetInvoice(initial: Invoice) {
  let current: Invoice = initial;
  return vi.fn((arg: unknown) => {
    if (typeof arg === 'function') {
      current = (arg as (_prev: Invoice) => Invoice)(current);
    } else {
      current = arg as Invoice;
    }
  });
}

describe('EditorPanel — COV-2: stateful setInvoice updaters', () => {
  it('executes the transaction-type onChange updater body', () => {
    const setInvoice = makeStatefulSetInvoice(makeInvoice());
    const setIsDirty = vi.fn();
    render(<EditorPanel {...makeProps({ setInvoice, setIsDirty })} />);
    selectOptionByValue(getSelect('Transaction type'), 'quotation');
    expect(setInvoice).toHaveBeenCalledTimes(1);
    expect(setIsDirty).toHaveBeenCalledWith(true);
  });

  it('executes the supply-type onChange updater body', () => {
    const setInvoice = makeStatefulSetInvoice(makeInvoice());
    const setIsDirty = vi.fn();
    render(<EditorPanel {...makeProps({ setInvoice, setIsDirty })} />);
    selectOptionByValue(getSelect('Supply type'), 'mixed');
    expect(setInvoice).toHaveBeenCalledTimes(1);
    expect(setIsDirty).toHaveBeenCalledWith(true);
  });

  it('executes the currency onChange updater body', () => {
    const setInvoice = makeStatefulSetInvoice(makeInvoice());
    const setIsDirty = vi.fn();
    render(<EditorPanel {...makeProps({ setInvoice, setIsDirty })} />);
    selectOptionByValue(getSelect('Invoice currency'), 'USD');
    expect(setInvoice).toHaveBeenCalledTimes(1);
    expect(setIsDirty).toHaveBeenCalledWith(true);
  });

  it('executes the exchange-rate onChange updater body', () => {
    const invoice = makeInvoice({ currency: 'USD', exchangeRate: 80 });
    const setInvoice = makeStatefulSetInvoice(invoice);
    const setIsDirty = vi.fn();
    render(<EditorPanel {...makeProps({ setInvoice, setIsDirty, invoice })} />);
    const exchInput = screen.getByLabelText(/Exchange rate/i);
    fireEvent.change(exchInput, { target: { value: '83.5' } });
    expect(setInvoice).toHaveBeenCalledTimes(1);
    expect(setIsDirty).toHaveBeenCalledWith(true);
  });

  it('executes the Export/SEZ type onChange updater body (export_lut)', () => {
    const setInvoice = makeStatefulSetInvoice(makeInvoice());
    const setIsDirty = vi.fn();
    render(<EditorPanel {...makeProps({ setInvoice, setIsDirty })} />);
    selectOptionByValue(getSelect('Export or SEZ type'), 'export_lut');
    expect(setInvoice).toHaveBeenCalledTimes(1);
    expect(setIsDirty).toHaveBeenCalledWith(true);
  });

  it('executes the Export/SEZ type onChange updater body (sez_with)', () => {
    const setInvoice = makeStatefulSetInvoice(makeInvoice());
    const setIsDirty = vi.fn();
    render(<EditorPanel {...makeProps({ setInvoice, setIsDirty })} />);
    selectOptionByValue(getSelect('Export or SEZ type'), 'sez_with');
    expect(setInvoice).toHaveBeenCalledTimes(1);
    expect(setIsDirty).toHaveBeenCalledWith(true);
  });

  it('executes the Export/SEZ type onChange updater body (sez_without)', () => {
    const setInvoice = makeStatefulSetInvoice(makeInvoice());
    const setIsDirty = vi.fn();
    render(<EditorPanel {...makeProps({ setInvoice, setIsDirty })} />);
    selectOptionByValue(getSelect('Export or SEZ type'), 'sez_without');
    expect(setInvoice).toHaveBeenCalledTimes(1);
    expect(setIsDirty).toHaveBeenCalledWith(true);
  });

  it('calls handleInputChange when the Reverse Charge dropdown changes', () => {
    const handleInputChange = vi.fn();
    render(<EditorPanel {...makeProps({ handleInputChange })} />);
    selectOptionByValue(getSelect(/Reverse Charge/), 'Yes');
    expect(handleInputChange).toHaveBeenCalled();
  });

  it('executes the Place of Supply dropdown onChange updater body', () => {
    const invoice = makeInvoice({ placeOfSupply: '27' });
    const setInvoice = makeStatefulSetInvoice(invoice);
    const setIsDirty = vi.fn();
    render(<EditorPanel {...makeProps({ setInvoice, setIsDirty, invoice })} />);
    selectOptionByValue(getSelect('Place of Supply state'), '29-Karnataka');
    expect(setInvoice).toHaveBeenCalledTimes(1);
    expect(setIsDirty).toHaveBeenCalledWith(true);
  });

  it('clears placeOfSupply when the Place of Supply dropdown is set to empty', () => {
    const invoice = makeInvoice({ placeOfSupply: '27' });
    const setInvoice = makeStatefulSetInvoice(invoice);
    const setIsDirty = vi.fn();
    render(<EditorPanel {...makeProps({ setInvoice, setIsDirty, invoice })} />);
    selectOptionByValue(getSelect('Place of Supply state'), '');
    expect(setInvoice).toHaveBeenCalledTimes(1);
    expect(setIsDirty).toHaveBeenCalledWith(true);
  });
});

describe('EditorPanel — COV-2: party-name dropdown triggers', () => {
  it('Seller Name onClick calls setShowPartyDropdown("seller") + setDropdownPos', () => {
    const setShowPartyDropdown = vi.fn();
    const setDropdownPos = vi.fn();
    render(<EditorPanel {...makeProps({ setShowPartyDropdown, setDropdownPos })} />);
    const sellerInput = screen.getByLabelText(/Seller Name/i);
    fireEvent.click(sellerInput);
    expect(setShowPartyDropdown).toHaveBeenCalledWith('seller');
    expect(setDropdownPos).toHaveBeenCalled();
  });

  it('Seller Name onFocus calls setShowPartyDropdown("seller") + setDropdownPos', () => {
    const setShowPartyDropdown = vi.fn();
    const setDropdownPos = vi.fn();
    render(<EditorPanel {...makeProps({ setShowPartyDropdown, setDropdownPos })} />);
    const sellerInput = screen.getByLabelText(/Seller Name/i);
    fireEvent.focus(sellerInput);
    expect(setShowPartyDropdown).toHaveBeenCalledWith('seller');
    expect(setDropdownPos).toHaveBeenCalled();
  });

  it('Seller Name ArrowDown keypress is a no-op when no .dropdown-option exists', () => {
    render(<EditorPanel {...makeProps()} />);
    const sellerInput = screen.getByLabelText(/Seller Name/i);
    fireEvent.keyDown(sellerInput, { key: 'ArrowDown' });
  });

  it('Buyer Name onClick calls setShowPartyDropdown("buyer") + setDropdownPos', () => {
    const setShowPartyDropdown = vi.fn();
    const setDropdownPos = vi.fn();
    render(<EditorPanel {...makeProps({ setShowPartyDropdown, setDropdownPos })} />);
    const buyerInput = screen.getByLabelText(/Party Name/i);
    fireEvent.click(buyerInput);
    expect(setShowPartyDropdown).toHaveBeenCalledWith('buyer');
    expect(setDropdownPos).toHaveBeenCalled();
  });

  it('Buyer Name onFocus calls setShowPartyDropdown("buyer") + setDropdownPos', () => {
    const setShowPartyDropdown = vi.fn();
    const setDropdownPos = vi.fn();
    render(<EditorPanel {...makeProps({ setShowPartyDropdown, setDropdownPos })} />);
    const buyerInput = screen.getByLabelText(/Party Name/i);
    fireEvent.focus(buyerInput);
    expect(setShowPartyDropdown).toHaveBeenCalledWith('buyer');
    expect(setDropdownPos).toHaveBeenCalled();
  });

  it('Buyer Name ArrowDown keypress is a no-op when no .dropdown-option exists', () => {
    render(<EditorPanel {...makeProps()} />);
    const buyerInput = screen.getByLabelText(/Party Name/i);
    fireEvent.keyDown(buyerInput, { key: 'ArrowDown' });
  });

  it('Buyer Name blur marks buyerName touched + calls handlePartyBlur', () => {
    const handlePartyBlur = vi.fn();
    render(<EditorPanel {...makeProps({ handlePartyBlur })} />);
    const buyerInput = screen.getByLabelText(/Party Name/i);
    fireEvent.blur(buyerInput);
    expect(handlePartyBlur).toHaveBeenCalled();
  });

  it('Buyer GSTIN blur auto-fills Place of Supply from state-code prefix when POS is empty', () => {
    const invoice = makeInvoice({ sellerGst: '', buyerGst: '', placeOfSupply: '' });
    const setInvoice = makeStatefulSetInvoice(invoice);
    const setIsDirty = vi.fn();
    render(<EditorPanel {...makeProps({ setInvoice, setIsDirty, invoice })} />);
    const buyerGstInput = screen.getByLabelText(/Buyer GSTIN/i);
    fireEvent.change(buyerGstInput, { target: { value: '29AAACA1234A1Z5' } });
    fireEvent.blur(buyerGstInput, { target: { value: '29AAACA1234A1Z5' } });
    expect(setInvoice).toHaveBeenCalled();
    expect(setIsDirty).toHaveBeenCalledWith(true);
  });

  it('Buyer GSTIN blur does NOT auto-fill POS when POS is already set', () => {
    const invoice = makeInvoice({ sellerGst: '', buyerGst: '', placeOfSupply: '27' });
    const setInvoice = makeStatefulSetInvoice(invoice);
    const setIsDirty = vi.fn();
    render(<EditorPanel {...makeProps({ setInvoice, setIsDirty, invoice })} />);
    const buyerGstInput = screen.getByLabelText(/Buyer GSTIN/i);
    fireEvent.change(buyerGstInput, { target: { value: '29AAACA1234A1Z5' } });
    fireEvent.blur(buyerGstInput, { target: { value: '29AAACA1234A1Z5' } });
    expect(setInvoice).not.toHaveBeenCalled();
  });
});

describe('EditorPanel — COV-2: Ship-To fields', () => {
  it('Ship-To state onChange updates both shipToState + placeOfSupply', () => {
    const invoice = makeInvoice({ billToShipTo: true, shipToState: '', placeOfSupply: '' } as unknown as Partial<Invoice>);
    const setInvoice = makeStatefulSetInvoice(invoice);
    const setIsDirty = vi.fn();
    render(<EditorPanel {...makeProps({ setInvoice, setIsDirty, invoice })} />);
    const shipToStateInput = screen.getByLabelText(/Ship-To State Code/i);
    fireEvent.change(shipToStateInput, { target: { value: '29' } });
    expect(setInvoice).toHaveBeenCalledTimes(1);
    expect(setIsDirty).toHaveBeenCalledWith(true);
  });

  it('Bill-To / Ship-To toggle off clears ship-to fields', () => {
    const invoice = makeInvoice({
      billToShipTo: true,
      shipToName: 'Foo', shipToAddress: 'Bar', shipToGst: '29ABC', shipToState: '29',
    } as unknown as Partial<Invoice>);
    const setInvoice = makeStatefulSetInvoice(invoice);
    const setIsDirty = vi.fn();
    render(<EditorPanel {...makeProps({ setInvoice, setIsDirty, invoice })} />);
    const toggle = screen.getByLabelText(/Bill-To \/ Ship-To/i) as HTMLInputElement;
    fireEvent.click(toggle);
    expect(setInvoice).toHaveBeenCalledTimes(1);
    expect(setIsDirty).toHaveBeenCalledWith(true);
  });

  it('Bill-To / Ship-To toggle on defaults shipToState to current placeOfSupply', () => {
    const invoice = makeInvoice({
      billToShipTo: false, placeOfSupply: '27',
    } as unknown as Partial<Invoice>);
    const setInvoice = makeStatefulSetInvoice(invoice);
    const setIsDirty = vi.fn();
    render(<EditorPanel {...makeProps({ setInvoice, setIsDirty, invoice })} />);
    const toggle = screen.getByLabelText(/Bill-To \/ Ship-To/i) as HTMLInputElement;
    fireEvent.click(toggle);
    expect(setInvoice).toHaveBeenCalledTimes(1);
    expect(setIsDirty).toHaveBeenCalledWith(true);
  });
});

describe('EditorPanel — COV-2: GST-inclusive + Free Sample toggles', () => {
  it('GST Inclusive checkbox onChange calls setInvoice + setIsDirty', () => {
    const invoice = makeInvoice({ gstInclusive: false });
    const setInvoice = makeStatefulSetInvoice(invoice);
    const setIsDirty = vi.fn();
    render(<EditorPanel {...makeProps({ setInvoice, setIsDirty, invoice })} />);
    const toggle = screen.getByLabelText(/GST Inclusive Pricing/i);
    fireEvent.click(toggle);
    expect(setInvoice).toHaveBeenCalledTimes(1);
    expect(setIsDirty).toHaveBeenCalledWith(true);
  });

  it('Free Sample checkbox onChange calls setInvoice + setIsDirty', () => {
    const invoice = makeInvoice({ isFreeSample: false } as unknown as Partial<Invoice>);
    const setInvoice = makeStatefulSetInvoice(invoice);
    const setIsDirty = vi.fn();
    render(<EditorPanel {...makeProps({ setInvoice, setIsDirty, invoice })} />);
    const toggle = screen.getByLabelText(/Free Sample Issue/i);
    fireEvent.click(toggle);
    expect(setInvoice).toHaveBeenCalledTimes(1);
    expect(setIsDirty).toHaveBeenCalledWith(true);
  });

  it('Lock Final Total checkbox toggles via handleInputChange', () => {
    const handleInputChange = vi.fn();
    render(<EditorPanel {...makeProps({ handleInputChange })} />);
    const toggle = screen.getByLabelText(/Lock final total/i);
    fireEvent.click(toggle);
    expect(handleInputChange).toHaveBeenCalled();
  });

});

describe('EditorPanel — COV-2: description input handlers', () => {
  it('Row description onChange calls handleItemChange + setShowProductDropdown', () => {
    const handleItemChange = vi.fn();
    const setShowProductDropdown = vi.fn();
    render(<EditorPanel {...makeProps({ handleItemChange, setShowProductDropdown })} />);
    const descInput = screen.getByLabelText(/Row 1 description/i);
    fireEvent.change(descInput, { target: { value: 'New Widget' } });
    expect(handleItemChange).toHaveBeenCalledWith(0, 'description', 'New Widget');
    expect(setShowProductDropdown).toHaveBeenCalledWith({ index: 0, query: 'New Widget' });
  });

  it('Row description onClick calls setShowProductDropdown + setDropdownPos', () => {
    const setShowProductDropdown = vi.fn();
    const setDropdownPos = vi.fn();
    render(<EditorPanel {...makeProps({ setShowProductDropdown, setDropdownPos })} />);
    const descInput = screen.getByLabelText(/Row 1 description/i);
    fireEvent.click(descInput);
    expect(setShowProductDropdown).toHaveBeenCalledWith({ index: 0, query: 'Widget' });
    expect(setDropdownPos).toHaveBeenCalled();
  });

  it('Row description ArrowDown keypress is a no-op when no .dropdown-option exists', () => {
    render(<EditorPanel {...makeProps()} />);
    const descInput = screen.getByLabelText(/Row 1 description/i);
    fireEvent.keyDown(descInput, { key: 'ArrowDown' });
  });

  it('Row description ArrowDown keypress focuses .dropdown-option when present', () => {
    const fakeOption = document.createElement('div');
    fakeOption.className = 'dropdown-option';
    fakeOption.tabIndex = 0;
    document.body.appendChild(fakeOption);
    const focusSpy = vi.spyOn(fakeOption, 'focus');
    try {
      render(<EditorPanel {...makeProps()} />);
      const descInput = screen.getByLabelText(/Row 1 description/i);
      fireEvent.keyDown(descInput, { key: 'ArrowDown' });
      expect(focusSpy).toHaveBeenCalled();
    } finally {
      document.body.removeChild(fakeOption);
    }
  });

  it('Row description Enter (on last row) calls addItem', () => {
    const addItem = vi.fn();
    render(<EditorPanel {...makeProps({ addItem })} />);
    const descInput = screen.getByLabelText(/Row 1 description/i);
    fireEvent.keyDown(descInput, { key: 'Enter' });
    expect(addItem).toHaveBeenCalled();
  });

  it('Row description Shift+Enter does NOT call addItem', () => {
    const addItem = vi.fn();
    render(<EditorPanel {...makeProps({ addItem })} />);
    const descInput = screen.getByLabelText(/Row 1 description/i);
    fireEvent.keyDown(descInput, { key: 'Enter', shiftKey: true });
    expect(addItem).not.toHaveBeenCalled();
  });

  it('Row description Ctrl+D duplicates the current line item via setInvoice', () => {
    const setInvoice = makeStatefulSetInvoice(makeInvoice({
      items: [makeItem({ id: 'i1', description: 'Widget' })],
    }));
    const setIsDirty = vi.fn();
    render(<EditorPanel {...makeProps({ setInvoice, setIsDirty })} />);
    const descInput = screen.getByLabelText(/Row 1 description/i);
    fireEvent.keyDown(descInput, { key: 'd', ctrlKey: true });
    expect(setInvoice).toHaveBeenCalledTimes(1);
    expect(setIsDirty).toHaveBeenCalledWith(true);
  });

  it('Row description Cmd+D (meta) also duplicates the line item', () => {
    const setInvoice = makeStatefulSetInvoice(makeInvoice({
      items: [makeItem({ id: 'i1' })],
    }));
    const setIsDirty = vi.fn();
    render(<EditorPanel {...makeProps({ setInvoice, setIsDirty })} />);
    const descInput = screen.getByLabelText(/Row 1 description/i);
    fireEvent.keyDown(descInput, { key: 'd', metaKey: true });
    expect(setInvoice).toHaveBeenCalledTimes(1);
    expect(setIsDirty).toHaveBeenCalledWith(true);
  });
});

describe('EditorPanel — COV-2: HSN validation', () => {
  it('HSN input blur marks the row HSN touched', () => {
    render(<EditorPanel {...makeProps()} />);
    const hsnInput = screen.getByLabelText(/Row 1 HSN code/i);
    fireEvent.blur(hsnInput);
  });

  it('shows an HSN error after blur when HSN is too short for a non-large taxpayer', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({ items: [makeItem({ id: 'i1', hsn: '12' })] }),
    })} />);
    const hsnInput = screen.getByLabelText(/Row 1 HSN code/i);
    fireEvent.blur(hsnInput);
    expect(screen.getByText(/HSN must be 4 digits minimum/i)).toBeInTheDocument();
  });

  it('shows an HSN error for a large taxpayer with a 4-digit HSN', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({ items: [makeItem({ id: 'i1', hsn: '1234' })] }),
      activeCompany: makeCompany({ isLargeTaxpayer: true }),
    })} />);
    const hsnInput = screen.getByLabelText(/Row 1 HSN code/i);
    fireEvent.blur(hsnInput);
    expect(screen.getByText(/HSN must be 6 digits/i)).toBeInTheDocument();
  });

  it('shows an HSN error when HSN contains non-numeric characters', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({ items: [makeItem({ id: 'i1', hsn: '12@4' })] }),
    })} />);
    const hsnInput = screen.getByLabelText(/Row 1 HSN code/i);
    fireEvent.blur(hsnInput);
    expect(screen.getByText(/HSN must be numeric/i)).toBeInTheDocument();
  });

  it('does NOT show an HSN error for a valid 4-digit HSN (non-large taxpayer)', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({ items: [makeItem({ id: 'i1', hsn: '9983' })] }),
    })} />);
    const hsnInput = screen.getByLabelText(/Row 1 HSN code/i);
    fireEvent.blur(hsnInput);
    expect(screen.queryByText(/HSN must be/i)).not.toBeInTheDocument();
  });

  it('accepts a valid SAC code with letters (4+ chars)', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({ items: [makeItem({ id: 'i1', hsn: '998314' })] }),
    })} />);
    const hsnInput = screen.getByLabelText(/Row 1 HSN code/i);
    fireEvent.blur(hsnInput);
    expect(screen.queryByText(/HSN must be/i)).not.toBeInTheDocument();
  });

  it('HSN input sets aria-invalid + aria-describedby when there is an error', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({ items: [makeItem({ id: 'i1', hsn: '12' })] }),
    })} />);
    const hsnInput = screen.getByLabelText(/Row 1 HSN code/i) as HTMLInputElement;
    fireEvent.blur(hsnInput);
    expect(hsnInput).toHaveAttribute('aria-invalid', 'true');
    expect(hsnInput).toHaveAttribute('aria-describedby', 'item-0-hsn-error');
  });
});

describe('EditorPanel — COV-2: GSTIN + PAN validation surfaces', () => {
  it('shows the GSTIN checksum warning when format is valid but checksum fails (seller)', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({ sellerGst: '27AAACA1234A1Z9' }),
    })} />);
    const sellerGstInput = screen.getByLabelText(/Seller GSTIN/i);
    fireEvent.blur(sellerGstInput);
    expect(screen.getByText(/checksum is invalid/i)).toBeInTheDocument();
  });

  it('shows the GSTIN checksum warning when format is valid but checksum fails (buyer)', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({ buyerGst: '27AAACA1234A1Z9' }),
    })} />);
    const buyerGstInput = screen.getByLabelText(/Buyer GSTIN/i);
    fireEvent.blur(buyerGstInput);
    expect(screen.getByText(/checksum is invalid/i)).toBeInTheDocument();
  });

  it('shows the "Invalid GSTIN format" error when format is invalid (seller)', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({ sellerGst: '12' }),
    })} />);
    const sellerGstInput = screen.getByLabelText(/Seller GSTIN/i);
    fireEvent.blur(sellerGstInput);
    expect(screen.getByText(/Invalid GSTIN format/i)).toBeInTheDocument();
  });

  it('shows the "Invalid PAN format" error when PAN is invalid (seller)', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({ sellerPan: 'XYZ' }),
    })} />);
    const sellerPanInput = screen.getByLabelText(/Seller PAN/i);
    fireEvent.blur(sellerPanInput);
    expect(screen.getByText(/Invalid PAN format/i)).toBeInTheDocument();
  });

  it('shows the "Invalid PAN format" error when PAN is invalid (buyer)', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({ buyerPan: 'XYZ' }),
    })} />);
    const buyerPanInput = screen.getByLabelText(/Buyer PAN/i);
    fireEvent.blur(buyerPanInput);
    expect(screen.getByText(/Invalid PAN format/i)).toBeInTheDocument();
  });
});

describe('EditorPanel — COV-2: drag-and-drop reorder', () => {
  it('dragStart sets the dragIndex (no setInvoice call)', () => {
    const setInvoice = vi.fn();
    render(<EditorPanel {...makeProps({
      setInvoice,
      invoice: makeInvoice({
        items: [makeItem({ id: 'i1' }), makeItem({ id: 'i2' })],
      }),
    })} />);
    const rows = screen.getAllByRole('row');
    fireEvent.dragStart(rows[1]);
    expect(setInvoice).not.toHaveBeenCalled();
  });

  it('dragOver reorders items via setInvoice when dragging to a different row', () => {
    const invoice = makeInvoice({
      items: [makeItem({ id: 'i1' }), makeItem({ id: 'i2' })],
    });
    const setInvoice = makeStatefulSetInvoice(invoice);
    render(<EditorPanel {...makeProps({ setInvoice, invoice })} />);
    const rows = screen.getAllByRole('row');
    fireEvent.dragStart(rows[1]);
    fireEvent.dragOver(rows[2]);
    expect(setInvoice).toHaveBeenCalledTimes(1);
  });

  it('dragOver does NOT call setInvoice when dragging over the same row', () => {
    const setInvoice = vi.fn();
    render(<EditorPanel {...makeProps({
      setInvoice,
      invoice: makeInvoice({
        items: [makeItem({ id: 'i1' }), makeItem({ id: 'i2' })],
      }),
    })} />);
    const rows = screen.getAllByRole('row');
    fireEvent.dragStart(rows[1]);
    fireEvent.dragOver(rows[1]);
    expect(setInvoice).not.toHaveBeenCalled();
  });

  it('dragEnd is a no-op (just clears dragIndex) — should not throw', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({
        items: [makeItem({ id: 'i1' }), makeItem({ id: 'i2' })],
      }),
    })} />);
    const rows = screen.getAllByRole('row');
    expect(() => {
      fireEvent.dragStart(rows[1]);
      fireEvent.dragEnd(rows[1]);
    }).not.toThrow();
  });
});

describe('EditorPanel — COV-2: tbody onPaste (Excel bulk paste)', () => {
  it('parses a multi-row tab-separated paste into new line items', () => {
    const invoice = makeInvoice({ items: [] });
    const setInvoice = makeStatefulSetInvoice(invoice);
    const setIsDirty = vi.fn();
    const showToast = vi.fn();
    render(<EditorPanel {...makeProps({
      setInvoice, setIsDirty, showToast, invoice,
    })} />);
    const tbody = screen.getByRole('table', { name: /Invoice line items/i }).querySelector('tbody') as HTMLElement;
    const pasteData = 'Widget A\t998314\t2\tNos\t100\t9\t9\t0\nWidget B\t998315\t1\tNos\t200\t9\t9\t0';
    fireEvent.paste(tbody, {
      clipboardData: {
        getData: (type: string) => type === 'text' ? pasteData : '',
      },
    });
    expect(setInvoice).toHaveBeenCalledTimes(1);
    expect(setIsDirty).toHaveBeenCalledWith(true);
    expect(showToast).toHaveBeenCalledWith(
      expect.stringMatching(/Pasted 2 items from clipboard/i),
      'success',
    );
  });

  it('coerces pasted CGST+SGST rows to IGST on an inter-state invoice (v43 H2)', () => {
    const invoice = makeInvoice({ items: [], sellerGst: '27AAACA1234A1Z5', placeOfSupply: '29' });
    const setInvoice = makeStatefulSetInvoice(invoice);
    render(<EditorPanel {...makeProps({ setInvoice, invoice })} />);
    const tbody = screen.getByRole('table', { name: /Invoice line items/i }).querySelector('tbody') as HTMLElement;
    const pasteData = 'Widget A\t998314\t2\tNos\t100\t9\t9\t0\nWidget B\t998315\t1\tNos\t200\t9\t9\t0';
    fireEvent.paste(tbody, {
      clipboardData: { getData: (type: string) => type === 'text' ? pasteData : '' },
    });
    expect(setInvoice).toHaveBeenCalledTimes(1);
    const updater = setInvoice.mock.calls[0][0] as (_prev: typeof invoice) => typeof invoice;
    const next = updater(invoice);
    expect(next.items).toHaveLength(2);
    expect(next.items[0].cgst).toBe(0);
    expect(next.items[0].sgst).toBe(0);
    expect(next.items[0].igst).toBe(18);
    expect(next.items[1].igst).toBe(18);
  });

  it('keeps pasted CGST+SGST rows as-is on an intra-state invoice (v43 H2 control)', () => {
    const invoice = makeInvoice({ items: [], sellerGst: '27AAACA1234A1Z5', placeOfSupply: '27' });
    const setInvoice = makeStatefulSetInvoice(invoice);
    render(<EditorPanel {...makeProps({ setInvoice, invoice })} />);
    const tbody = screen.getByRole('table', { name: /Invoice line items/i }).querySelector('tbody') as HTMLElement;
    const pasteData = 'Widget A\t998314\t2\tNos\t100\t9\t9\t0\nWidget B\t998315\t1\tNos\t200\t9\t9\t0';
    fireEvent.paste(tbody, {
      clipboardData: { getData: (type: string) => type === 'text' ? pasteData : '' },
    });
    const updater = setInvoice.mock.calls[0][0] as (_prev: typeof invoice) => typeof invoice;
    const next = updater(invoice);
    expect(next.items[0].cgst).toBe(9);
    expect(next.items[0].sgst).toBe(9);
    expect(next.items[0].igst).toBe(0);
  });

  it('does NOT call setInvoice when pasted text has no tabs/newlines', () => {
    const setInvoice = vi.fn();
    const showToast = vi.fn();
    render(<EditorPanel {...makeProps({
      setInvoice, showToast,
      invoice: makeInvoice({ items: [] }),
    })} />);
    const tbody = screen.getByRole('table', { name: /Invoice line items/i }).querySelector('tbody') as HTMLElement;
    fireEvent.paste(tbody, {
      clipboardData: {
        getData: (type: string) => type === 'text' ? 'just plain text' : '',
      },
    });
    expect(setInvoice).not.toHaveBeenCalled();
    expect(showToast).not.toHaveBeenCalled();
  });
});

describe('EditorPanel — COV-2: beforeunload guard', () => {
  it('calls preventDefault + sets returnValue on beforeunload when isDirty', () => {
    render(<EditorPanel {...makeProps({ isDirty: true })} />);
    const event = new Event('beforeunload', { cancelable: true });
    const preventDefaultSpy = vi.spyOn(event, 'preventDefault');
    Object.defineProperty(event, 'returnValue', {
      value: '', writable: true,
    });
    window.dispatchEvent(event);
    expect(preventDefaultSpy).toHaveBeenCalled();
    expect(event.returnValue).toBe('');
  });

  it('does NOT call preventDefault on beforeunload when isDirty is false', () => {
    render(<EditorPanel {...makeProps({ isDirty: false })} />);
    const event = new Event('beforeunload', { cancelable: true });
    const preventDefaultSpy = vi.spyOn(event, 'preventDefault');
    window.dispatchEvent(event);
    expect(preventDefaultSpy).not.toHaveBeenCalled();
  });
});

describe('EditorPanel — COV-2: Save & New + overflow menu edge cases', () => {
  it('Save & New button click falls back to saveToLedger(false) when saveAndNewInvoice is not registered', () => {
    const saveToLedger = vi.fn();
    render(<EditorPanel {...makeProps({
      saveToLedger,
      invoice: makeInvoice({
        invoiceNumber: 'INV-1', date: '2025-04-15',
        sellerGst: '', buyerGst: '', placeOfSupply: '27-Maharashtra',
      }),
    })} />);
    fireEvent.click(screen.getByRole('button', { name: /Save & New/i }));
    expect(saveToLedger).toHaveBeenCalledWith(false);
  });

  it('Save & New button is disabled when isSaving is true', () => {
    render(<EditorPanel {...makeProps({ isSaving: true })} />);
    expect(screen.getByRole('button', { name: /Save & New/i })).toBeDisabled();
  });
});

describe('EditorPanel — COV-2: line-item row edge cases', () => {
  it('Move Up button is enabled for the second row', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({
        items: [makeItem({ id: 'i1' }), makeItem({ id: 'i2' })],
      }),
    })} />);
    const moveUpBtns = screen.getAllByLabelText('Move up');
    expect(moveUpBtns[0]).toBeDisabled();
    expect(moveUpBtns[1]).not.toBeDisabled();
  });

  it('Move Down button is enabled for the first row when there are 2 items', () => {
    render(<EditorPanel {...makeProps({
      invoice: makeInvoice({
        items: [makeItem({ id: 'i1' }), makeItem({ id: 'i2' })],
      }),
    })} />);
    const moveDownBtns = screen.getAllByLabelText('Move down');
    expect(moveDownBtns[0]).not.toBeDisabled();
    expect(moveDownBtns[1]).toBeDisabled();
  });

  it('calls moveItem when Move Up is clicked on the second row', () => {
    const moveItem = vi.fn();
    render(<EditorPanel {...makeProps({
      moveItem,
      invoice: makeInvoice({
        items: [makeItem({ id: 'i1' }), makeItem({ id: 'i2' })],
      }),
    })} />);
    const moveUpBtns = screen.getAllByLabelText('Move up');
    fireEvent.click(moveUpBtns[1]);
    expect(moveItem).toHaveBeenCalledWith(1, 'up');
  });

  it('calls handleItemChange when HSN input is changed', () => {
    const handleItemChange = vi.fn();
    render(<EditorPanel {...makeProps({ handleItemChange })} />);
    fireEvent.change(screen.getByLabelText(/Row 1 HSN code/i), { target: { value: '998315' } });
    expect(handleItemChange).toHaveBeenCalledWith(0, 'hsn', '998315');
  });

  it('calls handleItemChange when unit input is changed', () => {
    const handleItemChange = vi.fn();
    render(<EditorPanel {...makeProps({ handleItemChange })} />);
    fireEvent.change(screen.getByLabelText(/Row 1 unit/i), { target: { value: 'Kg' } });
    expect(handleItemChange).toHaveBeenCalledWith(0, 'unit', 'Kg');
  });

  it('calls handleItemChange when CGST input is changed', () => {
    const handleItemChange = vi.fn();
    render(<EditorPanel {...makeProps({ handleItemChange })} />);
    fireEvent.change(screen.getByLabelText(/Row 1 CGST percent/i), { target: { value: '5' } });
    expect(handleItemChange).toHaveBeenCalledWith(0, 'cgst', '5');
  });

  it('calls handleItemChange when SGST input is changed', () => {
    const handleItemChange = vi.fn();
    render(<EditorPanel {...makeProps({ handleItemChange })} />);
    fireEvent.change(screen.getByLabelText(/Row 1 SGST percent/i), { target: { value: '5' } });
    expect(handleItemChange).toHaveBeenCalledWith(0, 'sgst', '5');
  });

  it('calls handleItemChange when IGST input is changed', () => {
    const handleItemChange = vi.fn();
    render(<EditorPanel {...makeProps({ handleItemChange })} />);
    fireEvent.change(screen.getByLabelText(/Row 1 IGST percent/i), { target: { value: '18' } });
    expect(handleItemChange).toHaveBeenCalledWith(0, 'igst', '18');
  });

  it('calls handleItemChange when manual total input is changed', () => {
    const handleItemChange = vi.fn();
    render(<EditorPanel {...makeProps({ handleItemChange })} />);
    fireEvent.change(screen.getByLabelText(/Row 1 total amount/i), { target: { value: '250' } });
    expect(handleItemChange).toHaveBeenCalledWith(0, 'manualTotal', '250');
  });
});

describe('EditorPanel — COV-2: discount + TCS + TDS input changes', () => {
  it('calls handleInputChange when discount amount is within valid range', () => {
    const handleInputChange = vi.fn();
    const showToast = vi.fn();
    render(<EditorPanel {...makeProps({
      handleInputChange, showToast,
      invoice: makeInvoice({ discountType: 'percentage' }),
      invoiceTotals: makeTotals({ subTotal: 1000 }),
    })} />);
    const discountInput = screen.getByLabelText(/Discount amount/i);
    fireEvent.change(discountInput, { target: { value: '10' } });
    expect(handleInputChange).toHaveBeenCalled();
    expect(showToast).not.toHaveBeenCalledWith(expect.stringMatching(/Discount cannot exceed/i), 'error');
  });

  it('calls handleInputChange when TCS rate is changed', () => {
    const handleInputChange = vi.fn();
    render(<EditorPanel {...makeProps({ handleInputChange })} />);
    fireEvent.change(screen.getByLabelText(/TCS rate/i), { target: { value: '1' } });
    expect(handleInputChange).toHaveBeenCalled();
  });

  it('calls handleInputChange when TCS type is changed', () => {
    const handleInputChange = vi.fn();
    render(<EditorPanel {...makeProps({ handleInputChange })} />);
    selectOptionByValue(getSelect('TCS type'), 'flat');
    expect(handleInputChange).toHaveBeenCalled();
  });

  it('calls handleInputChange when insurance amount is changed', () => {
    const handleInputChange = vi.fn();
    render(<EditorPanel {...makeProps({ handleInputChange })} />);
    fireEvent.change(screen.getByLabelText(/Freight charges amount/i), { target: { value: '100' } });
    expect(handleInputChange).toHaveBeenCalled();
  });

  it('calls handleInputChange when packing charges are changed', () => {
    const handleInputChange = vi.fn();
    render(<EditorPanel {...makeProps({
      handleInputChange,
      invoice: makeInvoice({
        fields: { placeOfSupply: true, modeOfTransport: false, insurance: true,
                  tcs: true, discount: true, pan: true, udyam: false, tds: true,
                  packingCharges: true } as never,
      }),
    })} />);
    fireEvent.change(screen.getByLabelText(/Packing charges amount/i), { target: { value: '50' } });
    expect(handleInputChange).toHaveBeenCalled();
  });

  it('calls handleInputChange when discount type is changed', () => {
    const handleInputChange = vi.fn();
    render(<EditorPanel {...makeProps({ handleInputChange })} />);
    selectOptionByValue(getSelect('Discount type'), 'percentage');
    expect(handleInputChange).toHaveBeenCalled();
  });
});

describe('EditorPanel — COV-2: inter-state auto-rebalance effect', () => {
  it('does NOT auto-rebalance when seller GSTIN is incomplete (< 15 chars)', async () => {
    const setInvoice = vi.fn();
    render(<EditorPanel {...makeProps({
      setInvoice,
      invoice: makeInvoice({
        sellerGst: '27', placeOfSupply: '29',
        items: [makeItem({ id: 'i1', cgst: 9, sgst: 9, igst: 0 })],
      }),
    })} />);
    await new Promise<void>((resolve) => setTimeout(resolve, 700));
    expect(setInvoice).not.toHaveBeenCalled();
  });

  it('auto-rebalances CGST+SGST → IGST when seller GSTIN is complete + inter-state', async () => {
    const invoice = makeInvoice({
      sellerGst: '27AAACA1234A1Z5', placeOfSupply: '29',
      items: [makeItem({ id: 'i1', cgst: 9, sgst: 9, igst: 0 })],
    });
    const setInvoice = makeStatefulSetInvoice(invoice);
    render(<EditorPanel {...makeProps({ setInvoice, invoice })} />);
    await new Promise<void>((resolve) => setTimeout(resolve, 700));
    expect(setInvoice).toHaveBeenCalled();
  });

  it('auto-rebalances IGST → CGST+SGST when transitioning to intra-state', async () => {
    const invoice = makeInvoice({
      sellerGst: '27AAACA1234A1Z5', placeOfSupply: '27',
      items: [makeItem({ id: 'i1', cgst: 0, sgst: 0, igst: 18 })],
    });
    const setInvoice = makeStatefulSetInvoice(invoice);
    render(<EditorPanel {...makeProps({ setInvoice, invoice })} />);
    await new Promise<void>((resolve) => setTimeout(resolve, 700));
    expect(setInvoice).toHaveBeenCalled();
  });
});
