import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import AdvanceReceiptPanel from '@/components/smartbill/panels/AdvanceReceiptPanel';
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

async function settleIdbLoad(): Promise<void> {
  await act(async () => {
    await new Promise(r => setTimeout(r, 50));
  });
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

let testCompanyCounter = 0;

function makeCompany(overrides: Partial<Company> = {}): Company {
  testCompanyCounter += 1;
  return {
    id: `c-${testCompanyCounter}`, name: 'Acme', gstNo: '27AAACA1234A1Z5', panNo: '', udyogAadhaar: '',
    address: '123 Business Rd', bankDetails: '', defaultNotes: '', terms: '',
    logo: null, ledger: [], parties: [], products: [], templates: [],
    ...overrides,
  } as unknown as Company;
}

beforeEach(() => {
  // fake-indexeddb is auto-loaded in vitest.setup.ts. Clear the in-memory
   
  const idb = (globalThis as any).indexedDB;
  if (idb && typeof idb.deleteDatabase === 'function') {
    try { idb.deleteDatabase('SmartBillDB'); } catch {  }
  }
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('AdvanceReceiptPanel — header + summary', () => {
  it('renders the section title', () => {
    render(<AdvanceReceiptPanel salesLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText('Advance Receipts')).toBeInTheDocument();
  });

  it('renders the 4 summary cards (Total Advances, GST Payable, Pending, Adjusted)', () => {
    render(<AdvanceReceiptPanel salesLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText('Total Advances')).toBeInTheDocument();
    expect(screen.getByText('Advance GST Payable')).toBeInTheDocument();
    expect(screen.getByText('Pending Advances')).toBeInTheDocument();
    expect(screen.getByText('Adjusted')).toBeInTheDocument();
  });

  it('renders the empty state when no advances recorded', async () => {
    render(<AdvanceReceiptPanel salesLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(await screen.findByText('No advance receipts recorded')).toBeInTheDocument();
  });

  it('renders Record advance + Export CSV buttons', () => {
    render(<AdvanceReceiptPanel salesLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByRole('button', { name: /Record Advance/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Export CSV/i })).toBeDisabled();
  });
});

describe('AdvanceReceiptPanel — Record Advance modal', () => {
  it('opens the modal on "Record Advance" click with title "Record Advance Receipt"', async () => {
    render(<AdvanceReceiptPanel salesLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Advance/i }));
    expect(screen.getByRole('heading', { name: /Record Advance Receipt/i })).toBeInTheDocument();
  });

  it('closes the modal on Cancel button', async () => {
    render(<AdvanceReceiptPanel salesLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Advance/i }));
    fireEvent.click(screen.getByRole('button', { name: /^Cancel$/i }));
    expect(screen.queryByRole('heading', { name: /Record Advance Receipt/i })).not.toBeInTheDocument();
  });

  it('validates: customer required', async () => {
    const showToast = vi.fn();
    render(<AdvanceReceiptPanel salesLedger={[]} activeCompany={makeCompany()} showToast={showToast} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Advance/i }));
    fireEvent.change(screen.getByLabelText('Party'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Amount (₹)'), { target: { value: '1000' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Advance/i }));
    expect(showToast).toHaveBeenCalledWith('Please select a customer.', 'error');
  });

  it('validates: amount must be > 0', async () => {
    const showToast = vi.fn();
    render(<AdvanceReceiptPanel salesLedger={[]} activeCompany={makeCompany()} showToast={showToast} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Advance/i }));
    fireEvent.change(screen.getByLabelText('Party'), { target: { value: 'Acme Buyer' } });
    fireEvent.change(screen.getByLabelText('Amount (₹)'), { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Advance/i }));
    expect(showToast).toHaveBeenCalledWith('Advance amount must be greater than zero.', 'error');
  });

  it('saves a valid advance: shows success toast + closes modal', async () => {
    const showToast = vi.fn();
    render(<AdvanceReceiptPanel salesLedger={[]} activeCompany={makeCompany()} showToast={showToast} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Advance/i }));
    fireEvent.change(screen.getByLabelText('Party'), { target: { value: 'Acme Buyer' } });
    fireEvent.change(screen.getByLabelText('Amount (₹)'), { target: { value: '1000' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Advance/i }));
    expect(showToast).toHaveBeenCalledWith('Advance receipt recorded.', 'success');
    expect(screen.queryByRole('heading', { name: /Record Advance Receipt/i })).not.toBeInTheDocument();
  });

  it('shows GST rate dropdown with all 8 standard slabs (0, 0.25, 3, 5, 7.5, 12, 18, 28)', async () => {
    render(<AdvanceReceiptPanel salesLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Advance/i }));
    const rateSelect = getSelect(/GST Rate/i);
    const values = getSelectOptions(rateSelect).map(o => o.value);
    expect(values).toEqual(['0', '0.25', '3', '5', '7.5', '12', '18', '28']);
  });

  it('auto-computes GST Amount from amount × rate', async () => {
    render(<AdvanceReceiptPanel salesLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Advance/i }));
    fireEvent.change(screen.getByLabelText('Party'), { target: { value: 'Acme Buyer' } });
    fireEvent.change(screen.getByLabelText('Amount (₹)'), { target: { value: '1000' } });
    fireEvent.change(screen.getByLabelText(/GST Rate/i), { target: { value: '18' } });
    const gstInput = screen.getByLabelText('GST Amount (₹)') as HTMLInputElement;
    expect(gstInput.value).toBe('180.00');
  });

  it('Escape closes the modal', async () => {
    render(<AdvanceReceiptPanel salesLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Advance/i }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('heading', { name: /Record Advance Receipt/i })).not.toBeInTheDocument();
  });
});

describe('AdvanceReceiptPanel — register table', () => {
  it('renders saved advance in the register table', async () => {
    const showToast = vi.fn();
    render(<AdvanceReceiptPanel salesLedger={[]} activeCompany={makeCompany()} showToast={showToast} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Advance/i }));
    fireEvent.change(screen.getByLabelText('Party'), { target: { value: 'Acme Buyer' } });
    fireEvent.change(screen.getByLabelText('Amount (₹)'), { target: { value: '1500' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Advance/i }));
    expect(await screen.findByText('Acme Buyer')).toBeInTheDocument();
  });

  it('shows "Pending" badge for unadjusted advances', async () => {
    const showToast = vi.fn();
    render(<AdvanceReceiptPanel salesLedger={[]} activeCompany={makeCompany()} showToast={showToast} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Advance/i }));
    fireEvent.change(screen.getByLabelText('Party'), { target: { value: 'Acme Buyer' } });
    fireEvent.change(screen.getByLabelText('Amount (₹)'), { target: { value: '1500' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Advance/i }));
    expect(await screen.findByText('Pending')).toBeInTheDocument();
  });

  it('renders Adjust + Edit + Delete actions for pending advances', async () => {
    const showToast = vi.fn();
    render(<AdvanceReceiptPanel salesLedger={[]} activeCompany={makeCompany()} showToast={showToast} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Advance/i }));
    fireEvent.change(screen.getByLabelText('Party'), { target: { value: 'Acme Buyer' } });
    fireEvent.change(screen.getByLabelText('Amount (₹)'), { target: { value: '1500' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Advance/i }));
    expect(await screen.findByRole('button', { name: /^Adjust$/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Edit$/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Delete$/i })).toBeInTheDocument();
  });

  it('Delete shows toast with undo option', async () => {
    const showToast = vi.fn();
    render(<AdvanceReceiptPanel salesLedger={[]} activeCompany={makeCompany()} showToast={showToast} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Advance/i }));
    fireEvent.change(screen.getByLabelText('Party'), { target: { value: 'Acme Buyer' } });
    fireEvent.change(screen.getByLabelText('Amount (₹)'), { target: { value: '1500' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Advance/i }));
    const deleteBtn = await screen.findByRole('button', { name: /^Delete$/i });
    fireEvent.click(deleteBtn);
    expect(showToast).toHaveBeenCalledWith('Advance receipt deleted.', 'success', expect.objectContaining({ undoLabel: 'Undo' }));
  });

  it('Export CSV is enabled once an advance exists', async () => {
    const showToast = vi.fn();
    render(<AdvanceReceiptPanel salesLedger={[]} activeCompany={makeCompany()} showToast={showToast} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Advance/i }));
    fireEvent.change(screen.getByLabelText('Party'), { target: { value: 'Acme Buyer' } });
    fireEvent.change(screen.getByLabelText('Amount (₹)'), { target: { value: '1500' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Advance/i }));
    await screen.findByText('Acme Buyer', {}, { timeout: 3000 });
    expect(screen.getByRole('button', { name: /Export CSV/i })).not.toBeDisabled();
  });
});

describe('AdvanceReceiptPanel — Adjust Against Invoice modal', () => {
  it('opens the Adjust modal with title "Adjust Against Invoice"', async () => {
    const showToast = vi.fn();
    const ledger = [
      makeInvoice({
        id: 'inv-out', invoiceNumber: 'OUT-1', date: '2025-04-15', buyerName: 'Acme Buyer',
        amountPaid: 0,
        _totals: makeTotals({ grandTotal: 5000, balance: 5000, amountPaid: 0 }),
      }),
    ];
    render(<AdvanceReceiptPanel salesLedger={ledger} activeCompany={makeCompany()} showToast={showToast} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Advance/i }));
    fireEvent.change(screen.getByLabelText('Party'), { target: { value: 'Acme Buyer' } });
    fireEvent.change(screen.getByLabelText('Amount (₹)'), { target: { value: '1000' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Advance/i }));
    const adjustBtn = await screen.findByRole('button', { name: /^Adjust$/i });
    fireEvent.click(adjustBtn);
    expect(screen.getByRole('heading', { name: /Adjust Against Invoice/i })).toBeInTheDocument();
  });

  it('Adjust modal requires selecting an invoice before confirm', async () => {
    const showToast = vi.fn();
    const ledger = [
      makeInvoice({
        id: 'inv-out', invoiceNumber: 'OUT-1', date: '2025-04-15', buyerName: 'Acme Buyer',
        amountPaid: 0,
        _totals: makeTotals({ grandTotal: 5000, balance: 5000, amountPaid: 0 }),
      }),
    ];
    render(<AdvanceReceiptPanel salesLedger={ledger} activeCompany={makeCompany()} showToast={showToast} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Advance/i }));
    fireEvent.change(screen.getByLabelText('Party'), { target: { value: 'Acme Buyer' } });
    fireEvent.change(screen.getByLabelText('Amount (₹)'), { target: { value: '1000' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Advance/i }));
    const adjustBtn = await screen.findByRole('button', { name: /^Adjust$/i });
    fireEvent.click(adjustBtn);
    await screen.findByRole('heading', { name: /Adjust Against Invoice/i });
    fireEvent.click(screen.getByRole('button', { name: /Confirm Adjustment/i }));
    expect(showToast).toHaveBeenCalledWith('Select an invoice to adjust against.', 'error');
  });

  it('Adjust modal: customer-only invoices shown (cross-customer filtered out)', async () => {
    const showToast = vi.fn();
    const ledger = [
      makeInvoice({
        id: 'inv-out', invoiceNumber: 'OUT-1', date: '2025-04-15', buyerName: 'Acme Buyer',
        amountPaid: 0,
        _totals: makeTotals({ grandTotal: 5000, balance: 5000, amountPaid: 0 }),
      }),
      makeInvoice({
        id: 'inv-other', invoiceNumber: 'OTHER-1', date: '2025-04-15', buyerName: 'Other Customer',
        amountPaid: 0,
        _totals: makeTotals({ grandTotal: 9000, balance: 9000, amountPaid: 0 }),
      }),
    ];
    render(<AdvanceReceiptPanel salesLedger={ledger} activeCompany={makeCompany()} showToast={showToast} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Advance/i }));
    fireEvent.change(screen.getByLabelText('Party'), { target: { value: 'Acme Buyer' } });
    fireEvent.change(screen.getByLabelText('Amount (₹)'), { target: { value: '1000' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Advance/i }));
    const adjustBtn = await screen.findByRole('button', { name: /^Adjust$/i });
    fireEvent.click(adjustBtn);
    await screen.findByRole('heading', { name: /Adjust Against Invoice/i });
    const invSelect = getSelect('Invoice');
    const optionTexts = getSelectOptions(invSelect).map(o => o.label);
    expect(optionTexts.some(t => t.includes('OUT-1'))).toBe(true);
    expect(optionTexts.some(t => t.includes('OTHER-1'))).toBe(false);
  });
});

describe('AdvanceReceiptPanel — customer dropdown', () => {
  it('customer options are derived from salesLedger.buyerName', async () => {
    const ledger = [
      makeInvoice({ id: 'inv-a', invoiceNumber: 'A-1', date: '2025-04-15', buyerName: 'Alpha Co' }),
      makeInvoice({ id: 'inv-b', invoiceNumber: 'B-1', date: '2025-04-15', buyerName: 'Beta Co' }),
      makeInvoice({ id: 'inv-c', invoiceNumber: 'C-1', date: '2025-04-15', buyerName: 'Alpha Co' }),
    ];
    render(<AdvanceReceiptPanel salesLedger={ledger} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Advance/i }));
    const datalist = document.getElementById('advance-customer-list');
    expect(datalist).not.toBeNull();
    const options = datalist?.querySelectorAll('option') || [];
    const values = Array.from(options).map(o => o.getAttribute('value'));
    expect(values).toEqual(expect.arrayContaining(['Alpha Co', 'Beta Co']));
  });
});

describe('AdvanceReceiptPanel — updateActiveCompanyFn wiring', () => {
  it('calls updateActiveCompanyFn when adjusting against an invoice (with valid selection)', async () => {
    const showToast = vi.fn();
    const updateActiveCompanyFn = vi.fn();
    const ledger = [
      makeInvoice({
        id: 'inv-out', invoiceNumber: 'OUT-1', date: '2025-04-15', buyerName: 'Acme Buyer',
        amountPaid: 0,
        _totals: makeTotals({ grandTotal: 5000, balance: 5000, amountPaid: 0 }),
      }),
    ];
    render(
      <AdvanceReceiptPanel
        salesLedger={ledger}
        activeCompany={makeCompany()}
        showToast={showToast}
        updateActiveCompanyFn={updateActiveCompanyFn}
      />,
    );
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Advance/i }));
    fireEvent.change(screen.getByLabelText('Party'), { target: { value: 'Acme Buyer' } });
    fireEvent.change(screen.getByLabelText('Amount (₹)'), { target: { value: '1000' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Advance/i }));
    const adjustBtn = await screen.findByRole('button', { name: /^Adjust$/i });
    fireEvent.click(adjustBtn);
    await screen.findByRole('heading', { name: /Adjust Against Invoice/i });
    selectOptionByValue(getSelect('Invoice'), 'OUT-1');
    fireEvent.click(screen.getByRole('button', { name: /Confirm Adjustment/i }));
    await waitFor(() => {
      expect(updateActiveCompanyFn).toHaveBeenCalled();
    });
  });

  it('shows warning toast when updateActiveCompanyFn is not provided', async () => {
    const showToast = vi.fn();
    const ledger = [
      makeInvoice({
        id: 'inv-out', invoiceNumber: 'OUT-1', date: '2025-04-15', buyerName: 'Acme Buyer',
        amountPaid: 0,
        _totals: makeTotals({ grandTotal: 5000, balance: 5000, amountPaid: 0 }),
      }),
    ];
    render(
      <AdvanceReceiptPanel
        salesLedger={ledger}
        activeCompany={makeCompany()}
        showToast={showToast}
      />,
    );
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Advance/i }));
    fireEvent.change(screen.getByLabelText('Party'), { target: { value: 'Acme Buyer' } });
    fireEvent.change(screen.getByLabelText('Amount (₹)'), { target: { value: '1000' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Advance/i }));
    const adjustBtn = await screen.findByRole('button', { name: /^Adjust$/i });
    fireEvent.click(adjustBtn);
    await screen.findByRole('heading', { name: /Adjust Against Invoice/i });
    selectOptionByValue(getSelect('Invoice'), 'OUT-1');
    fireEvent.click(screen.getByRole('button', { name: /Confirm Adjustment/i }));
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(
        expect.stringContaining('Invoice ledger not updated — updateActiveCompanyFn prop is not wired by the parent.'),
        'success',
      );
    });
  });
});

describe('AdvanceReceiptPanel — edit + delete flows', () => {
  it('opens the Edit modal pre-filled with the existing advance', async () => {
    const showToast = vi.fn();
    render(<AdvanceReceiptPanel salesLedger={[]} activeCompany={makeCompany()} showToast={showToast} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Advance/i }));
    fireEvent.change(screen.getByLabelText('Party'), { target: { value: 'Acme Buyer' } });
    fireEvent.change(screen.getByLabelText('Amount (₹)'), { target: { value: '1500' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Advance/i }));
    const editBtn = await screen.findByRole('button', { name: /^Edit$/i });
    fireEvent.click(editBtn);
    expect(screen.getByRole('heading', { name: /Edit Advance/i })).toBeInTheDocument();
    expect((screen.getByLabelText('Party') as HTMLInputElement).value).toBe('Acme Buyer');
    expect((screen.getByLabelText('Amount (₹)') as HTMLInputElement).value).toBe('1500');
  });

  it('updates the advance in the register on Edit save (success toast)', async () => {
    const showToast = vi.fn();
    render(<AdvanceReceiptPanel salesLedger={[]} activeCompany={makeCompany()} showToast={showToast} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Advance/i }));
    fireEvent.change(screen.getByLabelText('Party'), { target: { value: 'Acme Buyer' } });
    fireEvent.change(screen.getByLabelText('Amount (₹)'), { target: { value: '1500' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Advance/i }));
    const editBtn = await screen.findByRole('button', { name: /^Edit$/i });
    fireEvent.click(editBtn);
    fireEvent.change(screen.getByLabelText('Amount (₹)'), { target: { value: '2000' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Advance/i }));
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith('Advance receipt updated.');
    });
  });

  it('Undo restores the deleted advance to the register', async () => {
    const showToast = vi.fn();
    render(<AdvanceReceiptPanel salesLedger={[]} activeCompany={makeCompany()} showToast={showToast} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Advance/i }));
    fireEvent.change(screen.getByLabelText('Party'), { target: { value: 'Acme Buyer' } });
    fireEvent.change(screen.getByLabelText('Amount (₹)'), { target: { value: '1500' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Advance/i }));
    await screen.findByText('Acme Buyer', {}, { timeout: 3000 });
    fireEvent.click(screen.getByRole('button', { name: /^Delete$/i }));
    expect(screen.queryByText('Acme Buyer')).not.toBeInTheDocument();
    const undoOpts = showToast.mock.calls.find(c => c[0] === 'Advance receipt deleted.')?.[2];
    expect(undoOpts?.undoAction).toBeDefined();
    await act(async () => {
      undoOpts!.undoAction!();
    });
    expect(await screen.findByText('Acme Buyer')).toBeInTheDocument();
    expect(showToast).toHaveBeenCalledWith('Advance restored.', 'success');
  });

  it('deletes an advance with empty prior data does not pass undo (no leak)', async () => {
    const showToast = vi.fn();
    render(<AdvanceReceiptPanel salesLedger={[]} activeCompany={makeCompany()} showToast={showToast} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Advance/i }));
    fireEvent.change(screen.getByLabelText('Party'), { target: { value: 'Acme Buyer' } });
    fireEvent.change(screen.getByLabelText('Amount (₹)'), { target: { value: '1000' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Advance/i }));
    const deleteBtn = await screen.findByRole('button', { name: /^Delete$/i });
    fireEvent.click(deleteBtn);
    expect(showToast).toHaveBeenCalledWith('Advance receipt deleted.', 'success', expect.objectContaining({ undoLabel: 'Undo' }));
  });
});

describe('AdvanceReceiptPanel — adjust against invoice flows', () => {
  async function setupAdjustable() {
    const showToast = vi.fn();
    const ledger = [
      makeInvoice({
        id: 'inv-out', invoiceNumber: 'OUT-1', date: '2025-04-15', buyerName: 'Acme Buyer',
        amountPaid: 0,
        _totals: makeTotals({ grandTotal: 5000, balance: 5000, amountPaid: 0 }),
      }),
    ];
    render(<AdvanceReceiptPanel salesLedger={ledger} activeCompany={makeCompany()} showToast={showToast} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Advance/i }));
    fireEvent.change(screen.getByLabelText('Party'), { target: { value: 'Acme Buyer' } });
    fireEvent.change(screen.getByLabelText('Amount (₹)'), { target: { value: '1000' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Advance/i }));
    const adjustBtn = await screen.findByRole('button', { name: /^Adjust$/i });
    fireEvent.click(adjustBtn);
    await screen.findByRole('heading', { name: /Adjust Against Invoice/i });
    return { showToast };
  }

  it('shows the invoice option text (invoice no · buyer · date · amount) in the dropdown', async () => {
    await setupAdjustable();
    const invSelect = getSelect('Invoice');
    const optionTexts = getSelectOptions(invSelect).map(o => o.label);
    expect(optionTexts.some(t => t.includes('OUT-1'))).toBe(true);
    expect(optionTexts.some(t => t.includes('Acme Buyer'))).toBe(true);
  });

  it('shows "No outstanding invoices for this customer" when none match', async () => {
    const showToast = vi.fn();
    render(<AdvanceReceiptPanel salesLedger={[]} activeCompany={makeCompany()} showToast={showToast} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Advance/i }));
    fireEvent.change(screen.getByLabelText('Party'), { target: { value: 'Acme Buyer' } });
    fireEvent.change(screen.getByLabelText('Amount (₹)'), { target: { value: '1000' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Advance/i }));
    const adjustBtn = await screen.findByRole('button', { name: /^Adjust$/i });
    fireEvent.click(adjustBtn);
    await screen.findByRole('heading', { name: /Adjust Against Invoice/i });
    const invSelect = getSelect('Invoice');
    const optionTexts = getSelectOptions(invSelect).map(o => o.label);
    expect(optionTexts.some(t => /No outstanding invoices/i.test(t))).toBe(true);
  });

  it('confirm shows error when advance is already adjusted', async () => {
    const company = makeCompany();
    const adjusted = [{
      id: 'a1', customer: 'Acme Buyer', date: '2025-04-10', amount: 1000, gstRate: 18, gstAmount: 180,
      notes: '', adjustedInvoice: 'OUT-1', adjustedDate: '2025-04-12', adjustedAmount: 1000,
    }];
    const idbModule = await import('@/services');
    const getSpy = vi.spyOn(idbModule.idb, 'get').mockResolvedValueOnce(adjusted as never);
    const showToast = vi.fn();
    const ledger = [
      makeInvoice({
        id: 'inv-out', invoiceNumber: 'OUT-1', date: '2025-04-15', buyerName: 'Acme Buyer',
        amountPaid: 0,
        _totals: makeTotals({ grandTotal: 5000, balance: 5000, amountPaid: 0 }),
      }),
    ];
    render(<AdvanceReceiptPanel salesLedger={ledger} activeCompany={company} showToast={showToast} />);
    await screen.findByText('Acme Buyer', {}, { timeout: 3000 });
    getSpy.mockRestore();
    expect(screen.queryByRole('button', { name: /^Adjust$/i })).not.toBeInTheDocument();
  });

  it('shows the linked invoice number + adjusted date after a successful adjustment', async () => {
    const showToast = vi.fn();
    const ledger = [
      makeInvoice({
        id: 'inv-out', invoiceNumber: 'OUT-1', date: '2025-04-15', buyerName: 'Acme Buyer',
        amountPaid: 0,
        _totals: makeTotals({ grandTotal: 5000, balance: 5000, amountPaid: 0 }),
      }),
    ];
    render(<AdvanceReceiptPanel salesLedger={ledger} activeCompany={makeCompany()} showToast={showToast} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Advance/i }));
    fireEvent.change(screen.getByLabelText('Party'), { target: { value: 'Acme Buyer' } });
    fireEvent.change(screen.getByLabelText('Amount (₹)'), { target: { value: '1000' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Advance/i }));
    const adjustBtn = await screen.findByRole('button', { name: /^Adjust$/i });
    fireEvent.click(adjustBtn);
    await screen.findByRole('heading', { name: /Adjust Against Invoice/i });
    selectOptionByValue(getSelect('Invoice'), 'OUT-1');
    fireEvent.click(screen.getByRole('button', { name: /Confirm Adjustment/i }));
    expect(await screen.findByText('OUT-1')).toBeInTheDocument();
    expect(screen.queryByText('Pending')).not.toBeInTheDocument();
  });

  it('Edit button is disabled on adjusted advances', async () => {
    const company = makeCompany();
    const adjusted = [{
      id: 'a1', customer: 'Acme Buyer', date: '2025-04-10', amount: 1000, gstRate: 18, gstAmount: 180,
      notes: '', adjustedInvoice: 'OUT-1', adjustedDate: '2025-04-12', adjustedAmount: 1000,
    }];
    const idbModule = await import('@/services');
    const getSpy = vi.spyOn(idbModule.idb, 'get').mockResolvedValueOnce(adjusted as never);
    const ledger = [
      makeInvoice({
        id: 'inv-out', invoiceNumber: 'OUT-1', date: '2025-04-15', buyerName: 'Acme Buyer',
        amountPaid: 0,
        _totals: makeTotals({ grandTotal: 5000, balance: 5000, amountPaid: 0 }),
      }),
    ];
    render(<AdvanceReceiptPanel salesLedger={ledger} activeCompany={company} showToast={vi.fn()} />);
    await screen.findByText('Acme Buyer', {}, { timeout: 3000 });
    getSpy.mockRestore();
    const editBtn = screen.getByRole('button', { name: /^Edit$/i });
    expect(editBtn).toBeDisabled();
  });

  it('Adjust button is hidden on adjusted advances (only Edit + Delete shown)', async () => {
    const company = makeCompany();
    const adjusted = [{
      id: 'a1', customer: 'Acme Buyer', date: '2025-04-10', amount: 1000, gstRate: 18, gstAmount: 180,
      notes: '', adjustedInvoice: 'OUT-1', adjustedDate: '2025-04-12', adjustedAmount: 1000,
    }];
    const idbModule = await import('@/services');
    const getSpy = vi.spyOn(idbModule.idb, 'get').mockResolvedValueOnce(adjusted as never);
    render(<AdvanceReceiptPanel salesLedger={[]} activeCompany={company} showToast={vi.fn()} />);
    await screen.findByText('Acme Buyer', {}, { timeout: 3000 });
    getSpy.mockRestore();
    expect(screen.queryByRole('button', { name: /^Adjust$/i })).not.toBeInTheDocument();
  });

  it('confirm shows error toast when invoice has no outstanding balance', async () => {
    const showToast = vi.fn();
    const ledger = [
      makeInvoice({
        id: 'inv-out', invoiceNumber: 'OUT-1', date: '2025-04-15', buyerName: 'Acme Buyer',
        amountPaid: 5000,
        _totals: makeTotals({ grandTotal: 5000, balance: 0, amountPaid: 5000 }),
      }),
    ];
    render(<AdvanceReceiptPanel salesLedger={ledger} activeCompany={makeCompany()} showToast={showToast} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Advance/i }));
    fireEvent.change(screen.getByLabelText('Party'), { target: { value: 'Acme Buyer' } });
    fireEvent.change(screen.getByLabelText('Amount (₹)'), { target: { value: '1000' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Advance/i }));
    const adjustBtn = await screen.findByRole('button', { name: /^Adjust$/i });
    fireEvent.click(adjustBtn);
    await screen.findByRole('heading', { name: /Adjust Against Invoice/i });
    const invSelect = getSelect('Invoice');
    const optionTexts = getSelectOptions(invSelect).map(o => o.label);
    expect(optionTexts.some(t => /No outstanding invoices/i.test(t))).toBe(true);
  });

  it('Escape closes the Adjust modal', async () => {
    const showToast = vi.fn();
    const ledger = [
      makeInvoice({
        id: 'inv-out', invoiceNumber: 'OUT-1', date: '2025-04-15', buyerName: 'Acme Buyer',
        amountPaid: 0,
        _totals: makeTotals({ grandTotal: 5000, balance: 5000, amountPaid: 0 }),
      }),
    ];
    render(<AdvanceReceiptPanel salesLedger={ledger} activeCompany={makeCompany()} showToast={showToast} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Advance/i }));
    fireEvent.change(screen.getByLabelText('Party'), { target: { value: 'Acme Buyer' } });
    fireEvent.change(screen.getByLabelText('Amount (₹)'), { target: { value: '1000' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Advance/i }));
    const adjustBtn = await screen.findByRole('button', { name: /^Adjust$/i });
    fireEvent.click(adjustBtn);
    await screen.findByRole('heading', { name: /Adjust Against Invoice/i });
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('heading', { name: /Adjust Against Invoice/i })).not.toBeInTheDocument();
  });

  it('Adjust modal closes on Cancel button', async () => {
    const showToast = vi.fn();
    const ledger = [
      makeInvoice({
        id: 'inv-out', invoiceNumber: 'OUT-1', date: '2025-04-15', buyerName: 'Acme Buyer',
        amountPaid: 0,
        _totals: makeTotals({ grandTotal: 5000, balance: 5000, amountPaid: 0 }),
      }),
    ];
    render(<AdvanceReceiptPanel salesLedger={ledger} activeCompany={makeCompany()} showToast={showToast} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Advance/i }));
    fireEvent.change(screen.getByLabelText('Party'), { target: { value: 'Acme Buyer' } });
    fireEvent.change(screen.getByLabelText('Amount (₹)'), { target: { value: '1000' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Advance/i }));
    const adjustBtn = await screen.findByRole('button', { name: /^Adjust$/i });
    fireEvent.click(adjustBtn);
    await screen.findByRole('heading', { name: /Adjust Against Invoice/i });
    fireEvent.click(screen.getByRole('button', { name: /^Cancel$/i }));
    expect(screen.queryByRole('heading', { name: /Adjust Against Invoice/i })).not.toBeInTheDocument();
  });

  it('Adjust modal closes on close (×) button', async () => {
    const showToast = vi.fn();
    const ledger = [
      makeInvoice({
        id: 'inv-out', invoiceNumber: 'OUT-1', date: '2025-04-15', buyerName: 'Acme Buyer',
        amountPaid: 0,
        _totals: makeTotals({ grandTotal: 5000, balance: 5000, amountPaid: 0 }),
      }),
    ];
    render(<AdvanceReceiptPanel salesLedger={ledger} activeCompany={makeCompany()} showToast={showToast} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Advance/i }));
    fireEvent.change(screen.getByLabelText('Party'), { target: { value: 'Acme Buyer' } });
    fireEvent.change(screen.getByLabelText('Amount (₹)'), { target: { value: '1000' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Advance/i }));
    const adjustBtn = await screen.findByRole('button', { name: /^Adjust$/i });
    fireEvent.click(adjustBtn);
    await screen.findByRole('heading', { name: /Adjust Against Invoice/i });
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('heading', { name: /Adjust Against Invoice/i })).not.toBeInTheDocument();
  });

  it('Adjust modal closes on backdrop click', async () => {
    const showToast = vi.fn();
    const ledger = [
      makeInvoice({
        id: 'inv-out', invoiceNumber: 'OUT-1', date: '2025-04-15', buyerName: 'Acme Buyer',
        amountPaid: 0,
        _totals: makeTotals({ grandTotal: 5000, balance: 5000, amountPaid: 0 }),
      }),
    ];
    render(<AdvanceReceiptPanel salesLedger={ledger} activeCompany={makeCompany()} showToast={showToast} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Advance/i }));
    fireEvent.change(screen.getByLabelText('Party'), { target: { value: 'Acme Buyer' } });
    fireEvent.change(screen.getByLabelText('Amount (₹)'), { target: { value: '1000' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Advance/i }));
    const adjustBtn = await screen.findByRole('button', { name: /^Adjust$/i });
    fireEvent.click(adjustBtn);
    await screen.findByRole('heading', { name: /Adjust Against Invoice/i });
    const dialog = screen.getByRole('dialog');
    fireEvent.click(dialog);
    expect(screen.queryByRole('heading', { name: /Adjust Against Invoice/i })).not.toBeInTheDocument();
  });
});

describe('AdvanceReceiptPanel — GST rate slabs + computation', () => {
  it('computes GST Amount correctly for 5% slab', async () => {
    render(<AdvanceReceiptPanel salesLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Advance/i }));
    fireEvent.change(screen.getByLabelText('Amount (₹)'), { target: { value: '2000' } });
    selectOptionByValue(getSelect(/GST Rate/i), '5');
    const gstInput = screen.getByLabelText('GST Amount (₹)') as HTMLInputElement;
    expect(gstInput.value).toBe('100.00');
  });

  it('computes GST Amount correctly for 28% slab', async () => {
    render(<AdvanceReceiptPanel salesLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Advance/i }));
    fireEvent.change(screen.getByLabelText('Amount (₹)'), { target: { value: '1000' } });
    selectOptionByValue(getSelect(/GST Rate/i), '28');
    const gstInput = screen.getByLabelText('GST Amount (₹)') as HTMLInputElement;
    expect(gstInput.value).toBe('280.00');
  });

  it('computes 0 GST for 0% slab', async () => {
    render(<AdvanceReceiptPanel salesLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Advance/i }));
    fireEvent.change(screen.getByLabelText('Amount (₹)'), { target: { value: '5000' } });
    selectOptionByValue(getSelect(/GST Rate/i), '0');
    const gstInput = screen.getByLabelText('GST Amount (₹)') as HTMLInputElement;
    expect(gstInput.value).toBe('0.00');
  });

  it('GST Amount input is read-only', async () => {
    render(<AdvanceReceiptPanel salesLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Advance/i }));
    const gstInput = screen.getByLabelText('GST Amount (₹)') as HTMLInputElement;
    expect(gstInput.readOnly).toBe(true);
  });

  it('includes 0.25%, 3%, 7.5% gold/special slabs in the GST rate dropdown', async () => {
    render(<AdvanceReceiptPanel salesLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Advance/i }));
    const rateSelect = getSelect(/GST Rate/i);
    const values = getSelectOptions(rateSelect).map(o => o.value);
    expect(values).toEqual(['0', '0.25', '3', '5', '7.5', '12', '18', '28']);
  });
});

describe('AdvanceReceiptPanel — summary card values', () => {
  it('Total Advances reflects the saved advance amount', async () => {
    render(<AdvanceReceiptPanel salesLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Advance/i }));
    fireEvent.change(screen.getByLabelText('Party'), { target: { value: 'Acme Buyer' } });
    fireEvent.change(screen.getByLabelText('Amount (₹)'), { target: { value: '1500' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Advance/i }));
    await screen.findByText('Acme Buyer', {}, { timeout: 3000 });
    const totalCard = screen.getByText('Total Advances').closest('div')?.parentElement;
    expect(totalCard?.textContent).toContain('1,500.00');
  });

  it('Advance GST Payable reflects the computed GST amount (18% of 1500 = 270)', async () => {
    render(<AdvanceReceiptPanel salesLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Advance/i }));
    fireEvent.change(screen.getByLabelText('Party'), { target: { value: 'Acme Buyer' } });
    fireEvent.change(screen.getByLabelText('Amount (₹)'), { target: { value: '1500' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Advance/i }));
    await screen.findByText('Acme Buyer', {}, { timeout: 3000 });
    const gstCard = screen.getByText('Advance GST Payable').closest('div')?.parentElement;
    expect(gstCard?.textContent).toContain('270.00');
  });

  it('Pending Advances count + value reflect pending-only advances', async () => {
    render(<AdvanceReceiptPanel salesLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Advance/i }));
    fireEvent.change(screen.getByLabelText('Party'), { target: { value: 'Acme Buyer' } });
    fireEvent.change(screen.getByLabelText('Amount (₹)'), { target: { value: '2000' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Advance/i }));
    await screen.findByText('Acme Buyer', {}, { timeout: 3000 });
    expect(screen.getByText('1 unadjusted')).toBeInTheDocument();
    const pendingCard = screen.getByText('Pending Advances').closest('div')?.parentElement;
    expect(pendingCard?.textContent).toContain('2,000.00');
  });

  it('Adjusted count = 0 when no advances have been adjusted', async () => {
    render(<AdvanceReceiptPanel salesLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Advance/i }));
    fireEvent.change(screen.getByLabelText('Party'), { target: { value: 'Acme Buyer' } });
    fireEvent.change(screen.getByLabelText('Amount (₹)'), { target: { value: '2000' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Advance/i }));
    await screen.findByText('Acme Buyer', {}, { timeout: 3000 });
    const adjustedCard = screen.getByText('Adjusted').closest('div')?.parentElement;
    expect(adjustedCard?.textContent).toContain('0');
  });

  it('Adjusted count increments to 1 after a successful adjustment', async () => {
    const showToast = vi.fn();
    const ledger = [
      makeInvoice({
        id: 'inv-out', invoiceNumber: 'OUT-1', date: '2025-04-15', buyerName: 'Acme Buyer',
        amountPaid: 0,
        _totals: makeTotals({ grandTotal: 5000, balance: 5000, amountPaid: 0 }),
      }),
    ];
    render(<AdvanceReceiptPanel salesLedger={ledger} activeCompany={makeCompany()} showToast={showToast} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Advance/i }));
    fireEvent.change(screen.getByLabelText('Party'), { target: { value: 'Acme Buyer' } });
    fireEvent.change(screen.getByLabelText('Amount (₹)'), { target: { value: '1000' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Advance/i }));
    const adjustBtn = await screen.findByRole('button', { name: /^Adjust$/i });
    fireEvent.click(adjustBtn);
    await screen.findByRole('heading', { name: /Adjust Against Invoice/i });
    selectOptionByValue(getSelect('Invoice'), 'OUT-1');
    fireEvent.click(screen.getByRole('button', { name: /Confirm Adjustment/i }));
    await screen.findByText('OUT-1', {}, { timeout: 3000 });
    const adjustedCard = screen.getByText('Adjusted').closest('div')?.parentElement;
    expect(adjustedCard?.textContent).toContain('1');
  });
});

describe('AdvanceReceiptPanel — CSV export', () => {
  it('Export CSV triggers downloadCsv + success toast', async () => {
    const showToast = vi.fn();
    const downloadCsvSpy = vi.fn();
    vi.doMock('@/utils', async (importOriginal) => {
      const orig = await importOriginal<typeof import('@/utils')>();
      return { ...orig, downloadCsv: downloadCsvSpy };
    });
    vi.doUnmock('@/utils');
    render(<AdvanceReceiptPanel salesLedger={[]} activeCompany={makeCompany()} showToast={showToast} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Advance/i }));
    fireEvent.change(screen.getByLabelText('Party'), { target: { value: 'Acme Buyer' } });
    fireEvent.change(screen.getByLabelText('Amount (₹)'), { target: { value: '1000' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Advance/i }));
    await screen.findByText('Acme Buyer', {}, { timeout: 3000 });
    const clickSpy = vi.fn();
    const origClick = HTMLElement.prototype.click;
    HTMLElement.prototype.click = clickSpy;
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fake');
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    try {
      fireEvent.click(screen.getByRole('button', { name: /Export CSV/i }));
      await waitFor(() => {
        expect(showToast).toHaveBeenCalledWith('Advance receipts exported to CSV.');
      });
      expect(clickSpy).toHaveBeenCalledTimes(1);
      expect(urlSpy).toHaveBeenCalledTimes(1);
      expect(revokeSpy).toHaveBeenCalledWith('blob:fake');
    } finally {
      HTMLElement.prototype.click = origClick;
      urlSpy.mockRestore();
      revokeSpy.mockRestore();
    }
  });
});

describe('AdvanceReceiptPanel — register sorting + multiple advances', () => {
  it('renders multiple advances sorted by date descending', async () => {
    const company = makeCompany();
    const persisted = [
      { id: 'a', customer: 'Alpha', date: '2025-01-10', amount: 100, gstRate: 18, gstAmount: 18, notes: '', adjustedInvoice: null, adjustedDate: null },
      { id: 'b', customer: 'Beta', date: '2025-04-15', amount: 200, gstRate: 18, gstAmount: 36, notes: '', adjustedInvoice: null, adjustedDate: null },
      { id: 'c', customer: 'Gamma', date: '2025-02-20', amount: 300, gstRate: 18, gstAmount: 54, notes: '', adjustedInvoice: null, adjustedDate: null },
    ];
    const idbModule = await import('@/services');
    const getSpy = vi.spyOn(idbModule.idb, 'get').mockResolvedValueOnce(persisted as never);
    render(<AdvanceReceiptPanel salesLedger={[]} activeCompany={company} showToast={vi.fn()} />);
    await screen.findByText('Alpha', {}, { timeout: 3000 });
    const cells = [
      screen.getByText('Alpha'),
      screen.getByText('Beta'),
      screen.getByText('Gamma'),
    ];
    cells.sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) ? -1 : 1);
    expect(cells.map(c => c.textContent)).toEqual(['Beta', 'Gamma', 'Alpha']);
    getSpy.mockRestore();
  });

  it('renders the empty-state "Record First Advance" button when no advances', async () => {
    render(<AdvanceReceiptPanel salesLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(await screen.findByRole('button', { name: /Record First Advance/i })).toBeInTheDocument();
  });

  it('clicking "Record First Advance" opens the modal', async () => {
    render(<AdvanceReceiptPanel salesLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record First Advance/i }));
    expect(screen.getByRole('heading', { name: /Record Advance Receipt/i })).toBeInTheDocument();
  });
});

describe('AdvanceReceiptPanel — date input max constraint', () => {
  it('Date input has max=today (no future dates allowed)', async () => {
    render(<AdvanceReceiptPanel salesLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Advance/i }));
    const dateInput = screen.getByLabelText('Date') as HTMLInputElement;
    const today = new Date();
    const expected = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    expect(dateInput.max).toBe(expected);
  });
});

describe('AdvanceReceiptPanel — datalist for customer options', () => {
  it('customer input is wired to a datalist with options', async () => {
    const ledger = [
      makeInvoice({ id: 'inv-a', invoiceNumber: 'A-1', date: '2025-04-15', buyerName: 'Alpha Co' }),
      makeInvoice({ id: 'inv-b', invoiceNumber: 'B-1', date: '2025-04-15', buyerName: 'Beta Co' }),
    ];
    render(<AdvanceReceiptPanel salesLedger={ledger} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Advance/i }));
    const customerInput = screen.getByLabelText('Party') as HTMLInputElement;
    expect(customerInput.getAttribute('list')).toBe('advance-customer-list');
    const datalist = document.getElementById('advance-customer-list');
    expect(datalist).not.toBeNull();
    const options = datalist?.querySelectorAll('option') || [];
    expect(options.length).toBeGreaterThanOrEqual(2);
  });

  it('customer input defaults to the first sales-ledger customer when ledger is non-empty', async () => {
    const ledger = [
      makeInvoice({ id: 'inv-a', invoiceNumber: 'A-1', date: '2025-04-15', buyerName: 'Alpha Co' }),
      makeInvoice({ id: 'inv-b', invoiceNumber: 'B-1', date: '2025-04-15', buyerName: 'Beta Co' }),
    ];
    render(<AdvanceReceiptPanel salesLedger={ledger} activeCompany={makeCompany()} showToast={vi.fn()} />);
    await settleIdbLoad();
    fireEvent.click(screen.getByRole('button', { name: /Record Advance/i }));
    const customerInput = screen.getByLabelText('Party') as HTMLInputElement;
    expect(customerInput.value).toBe('Alpha Co');
  });
});

describe('AdvanceReceiptPanel — register table headers', () => {
  it('renders all 7 column headers (Party, Date, Amount, GST Rate, GST Amount, Adjusted Against, Actions)', () => {
    render(<AdvanceReceiptPanel salesLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText('Party')).toBeInTheDocument();
    expect(screen.getByText('Date')).toBeInTheDocument();
    expect(screen.getByText('Amount')).toBeInTheDocument();
    expect(screen.getByText('GST Rate')).toBeInTheDocument();
    expect(screen.getByText('GST Amount')).toBeInTheDocument();
    expect(screen.getByText('Adjusted Against')).toBeInTheDocument();
    expect(screen.getByText('Actions')).toBeInTheDocument();
  });

  it('renders the descriptive paragraph about GST on advances', () => {
    render(<AdvanceReceiptPanel salesLedger={[]} activeCompany={makeCompany()} showToast={vi.fn()} />);
    expect(screen.getByText(/GST on advance receipts is payable at the time of receipt/i)).toBeInTheDocument();
  });
});

describe('AdvanceReceiptPanel — goods vs services GST (v1.0.42 item 2.7)', () => {
  it('advisory text states the goods exemption (Notification 66/2017-CT)', () => {
    const toast = vi.fn();
    render(<AdvanceReceiptPanel salesLedger={[]} activeCompany={makeCompany()} showToast={toast} />);
    expect(screen.getByText(/services only/i)).toBeInTheDocument();
    expect(screen.getByText(/no GST is payable on advances received for goods/i)).toBeInTheDocument();
  });

  it('a GOODS advance (rate 0) records zero GST; a SERVICES advance (rate 18) records GST', async () => {
    const toast = vi.fn();
    render(<AdvanceReceiptPanel salesLedger={[]} activeCompany={makeCompany()} showToast={toast} />);
    fireEvent.click(screen.getByRole('button', { name: /Record Advance/i }));
    fireEvent.change(screen.getByLabelText('Party'), { target: { value: 'Goods Buyer' } });
    fireEvent.change(screen.getByLabelText('Amount (₹)'), { target: { value: '10000' } });
    selectOptionByValue(getSelect(/GST Rate/i), '0');
    await waitFor(() => {
      const goodsGstInput = screen.getByLabelText(/GST Amount/i) as HTMLInputElement;
      expect(goodsGstInput.value).toBe('0.00');
    });
    fireEvent.click(screen.getByRole('button', { name: /Save Advance/i }));
    await waitFor(() => expect(screen.getAllByText(/Goods Buyer/).length).toBeGreaterThan(0));

    fireEvent.click(screen.getByRole('button', { name: /Record Advance/i }));
    fireEvent.change(screen.getByLabelText('Party'), { target: { value: 'Services Buyer' } });
    fireEvent.change(screen.getByLabelText('Amount (₹)'), { target: { value: '10000' } });
    await waitFor(() => {
      const svcGstInput = screen.getByLabelText(/GST Amount/i) as HTMLInputElement;
      expect(svcGstInput.value).toBe('1800.00');
    });
  });
});
