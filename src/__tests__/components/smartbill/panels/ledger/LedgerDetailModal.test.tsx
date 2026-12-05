import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import LedgerDetailModal from '@/components/smartbill/panels/ledger/LedgerDetailModal';
import type { Invoice, InvoiceItem, InvoiceTotals } from '@/types';

function makeItem(overrides: Partial<InvoiceItem> = {}): InvoiceItem {
  return {
    id: 'i1',
    description: 'Widget',
    hsn: '998314',
    quantity: 2,
    unit: 'Nos',
    price: 100,
    cgst: 9,
    sgst: 9,
    igst: 0,
    originalIndex: 1,
    ...overrides,
  } as unknown as InvoiceItem;
}

function makeTotals(overrides: Partial<InvoiceTotals> = {}): InvoiceTotals {
  return {
    subTotal: 200,
    discountAmount: 0,
    taxableAmount: 200,
    totalCgst: 18,
    totalSgst: 18,
    totalIgst: 0,
    totalCess: 0,
    insurance: 0,
    tcsAmount: 0,
    tcsRate: 0,
    tdsAmount: 0,
    tdsRate: 0,
    roundOff: 0,
    grandTotal: 236,
    amountPaid: 0,
    balance: 236,
    status: 'Unpaid',
    isRCM: false,
    isCompositionSale: false,
    rcmAmount: 0,
    creditAdvance: 0,
    ...overrides,
  } as unknown as InvoiceTotals;
}

interface InvoiceWithPayments extends Invoice {
  payments?: Array<{ date: string; amount: number; mode?: string }>;
}

function makeInvoice(overrides: Partial<InvoiceWithPayments> = {}): InvoiceWithPayments {
  return {
    id: 'inv-1',
    transactionType: 'sale',
    invoiceNumber: 'INV-001',
    currency: 'INR',
    date: '2025-04-15',
    dueDate: '2025-05-15',
    sellerName: 'Acme',
    sellerAddress: '123 Business Rd',
    sellerGst: '27AAACA1234A1Z5',
    sellerPan: '',
    sellerUdyam: '',
    buyerName: 'Acme Buyer Co',
    buyerAddress: '456 Party St',
    buyerGst: '27XYZAB5678C1Z9',
    buyerPan: '',
    buyerUdyam: '',
    poNumber: '',
    placeOfSupply: '',
    modeOfTransport: '',
    vehicleNo: '',
    ewayBillNo: '',
    reverseCharge: 'No',
    items: [makeItem()],
    discount: 0,
    discountType: 'flat',
    insurance: 0,
    tcsRate: 0,
    tcsType: 'percentage',
    tdsRate: 0,
    roundOffMode: 'nearest',
    lockTotal: false,
    lockedGrandTotal: '',
    amountPaid: 0,
    gstInclusive: false,
    supplyType: 'independent',
    isExport: false,
    isImport: false,
    notes: '',
    bankDetails: '',
    terms: '',
    logo: null,
    attachments: [],
    dispatchStatus: 'Dispatched',
    reminderLog: [],
    fields: {
      placeOfSupply: true,
      modeOfTransport: false,
      insurance: true,
      tcs: true,
      discount: true,
      pan: true,
      udyam: false,
      tds: true,
    } as never,
    columns: { hsn: true, cgst: true, sgst: true, igst: true, unit: true },
    _totals: makeTotals(),
    ...overrides,
  } as unknown as InvoiceWithPayments;
}

function makeProps(overrides: Partial<Parameters<typeof LedgerDetailModal>[0]> = {}) {
  return {
    inv: makeInvoice(),
    onClose: vi.fn(),
    formatCurrency: (n: number) => `₹${n.toFixed(2)}`,
    formatDate: (d: string) => d || '',
    getCachedTotals: vi.fn(() => makeTotals()),
    onOpenPreview: vi.fn(),
    ...overrides,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('LedgerDetailModal — null state', () => {
  it('returns null when inv is null', () => {
    const { container } = render(<LedgerDetailModal {...makeProps({ inv: null })} />);
    expect(container.firstChild).toBeNull();
  });
});

describe('LedgerDetailModal — header summary', () => {
  it('renders the modal title with the invoice number', () => {
    render(<LedgerDetailModal {...makeProps()} />);
    expect(screen.getByText(/Invoice Details — INV-001/)).toBeInTheDocument();
  });

  it('falls back to "Draft" in the title when invoiceNumber is empty', () => {
    render(<LedgerDetailModal {...makeProps({ inv: makeInvoice({ invoiceNumber: '' }) })} />);
    expect(screen.getByText(/Invoice Details — Draft/)).toBeInTheDocument();
  });

  it('shows the formatted issue date', () => {
    render(<LedgerDetailModal {...makeProps()} />);
    expect(screen.getByText('2025-04-15')).toBeInTheDocument();
  });

  it('renders an em-dash when issue date is missing', () => {
    render(<LedgerDetailModal {...makeProps({ inv: makeInvoice({ date: '' }) })} />);
    expect(screen.getByText('—')).toBeInTheDocument();
  });

  it('shows the formatted due date', () => {
    render(<LedgerDetailModal {...makeProps()} />);
    expect(screen.getAllByText('2025-05-15').length).toBeGreaterThanOrEqual(1);
  });

  it('shows the status from the totals object', () => {
    render(<LedgerDetailModal {...makeProps()} />);
    expect(screen.getByText('Unpaid')).toBeInTheDocument();
  });

  it('shows the dispatch status', () => {
    render(<LedgerDetailModal {...makeProps()} />);
    expect(screen.getByText('Dispatched')).toBeInTheDocument();
  });

  it('falls back to "Not Dispatched" when dispatchStatus is empty', () => {
    render(<LedgerDetailModal {...makeProps({ inv: makeInvoice({ dispatchStatus: undefined }) })} />);
    expect(screen.getByText('Not Dispatched')).toBeInTheDocument();
  });

  it('shows the buyer name', () => {
    render(<LedgerDetailModal {...makeProps()} />);
    expect(screen.getByText('Acme Buyer Co')).toBeInTheDocument();
  });

  it('falls back to em-dash for buyer when buyerName is empty', () => {
    render(<LedgerDetailModal {...makeProps({ inv: makeInvoice({ buyerName: '' }) })} />);
    expect(screen.getAllByText('—').length).toBeGreaterThan(0);
  });

  it('uses getCachedTotals when inv._totals is missing', () => {
    const inv = makeInvoice();
    delete (inv as Partial<Invoice>)._totals;
    const getCachedTotals = vi.fn(() => makeTotals());
    render(<LedgerDetailModal {...makeProps({ inv, getCachedTotals })} />);
    expect(getCachedTotals).toHaveBeenCalledWith(inv);
  });

  it('formats grand total using formatCurrency', () => {
    render(<LedgerDetailModal {...makeProps()} />);
    expect(screen.getAllByText('₹236.00').length).toBeGreaterThanOrEqual(1);
  });

  it('applies the destructive class to balance when balance > 0', () => {
    render(<LedgerDetailModal {...makeProps()} />);
    const destructiveValues = screen.getAllByText('₹236.00');
    const destructive = destructiveValues.find(el =>
      el.className.includes('text-destructive'),
    );
    expect(destructive).toBeDefined();
  });

  it('applies the muted class to balance when balance is 0', () => {
    render(
      <LedgerDetailModal
        {...makeProps({
          inv: makeInvoice({ _totals: makeTotals({ balance: 0, status: 'Paid' }) }),
        })}
      />,
    );
    const balanceCells = screen.getAllByText('₹0.00');
    const muted = balanceCells.find(el =>
      el.className.includes('text-muted-foreground'),
    );
    expect(muted).toBeDefined();
  });
});

describe('LedgerDetailModal — line items', () => {
  it('renders the "Line Items (N)" heading with the item count', () => {
    render(<LedgerDetailModal {...makeProps()} />);
    expect(screen.getByText(/Line Items \(1\)/)).toBeInTheDocument();
  });

  it('renders the "No line items." placeholder when items array is empty', () => {
    render(<LedgerDetailModal {...makeProps({ inv: makeInvoice({ items: [] }) })} />);
    expect(screen.getByText('No line items.')).toBeInTheDocument();
  });

  it('renders the table headers (Description / HSN / Qty / Price / Total)', () => {
    render(<LedgerDetailModal {...makeProps()} />);
    expect(screen.getByRole('columnheader', { name: 'Description' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'HSN' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Qty' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Price' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Total' })).toBeInTheDocument();
  });

  it('the line-items table has aria-label "Invoice line items"', () => {
    render(<LedgerDetailModal {...makeProps()} />);
    expect(screen.getByRole('table', { name: 'Invoice line items' })).toBeInTheDocument();
  });

  it('shows item description, hsn, quantity, unit, price and total in the row', () => {
    render(
      <LedgerDetailModal
        {...makeProps({
          inv: makeInvoice({ items: [makeItem({ description: 'Sprocket', hsn: '1234', quantity: 3, unit: 'Pcs', price: 50 })] }),
        })}
      />,
    );
    expect(screen.getByText('Sprocket')).toBeInTheDocument();
    expect(screen.getByText('1234')).toBeInTheDocument();
    expect(screen.getByText(/3 Pcs/)).toBeInTheDocument();
    expect(screen.getByText('₹50.00')).toBeInTheDocument();
    expect(screen.getByText('₹150.00')).toBeInTheDocument();
  });

  it('falls back to em-dash for description/hsn when missing', () => {
    render(
      <LedgerDetailModal
        {...makeProps({ inv: makeInvoice({ items: [makeItem({ description: '', hsn: '' })] }) })}
      />,
    );
    expect(screen.getAllByText('—').length).toBeGreaterThan(0);
  });

  it('renders multiple line item rows', () => {
    render(
      <LedgerDetailModal
        {...makeProps({
          inv: makeInvoice({
            items: [
              makeItem({ id: 'i1', description: 'Item A', price: 10 }),
              makeItem({ id: 'i2', description: 'Item B', price: 20 }),
            ],
          }),
        })}
      />,
    );
    expect(screen.getByText('Item A')).toBeInTheDocument();
    expect(screen.getByText('Item B')).toBeInTheDocument();
    expect(screen.getByText(/Line Items \(2\)/)).toBeInTheDocument();
  });
});

describe('LedgerDetailModal — notes', () => {
  it('renders the Notes section when inv.notes is present', () => {
    render(<LedgerDetailModal {...makeProps({ inv: makeInvoice({ notes: 'Handle with care' }) })} />);
    expect(screen.getByText('Notes')).toBeInTheDocument();
    expect(screen.getByText('Handle with care')).toBeInTheDocument();
  });

  it('omits the Notes section when inv.notes is empty', () => {
    render(<LedgerDetailModal {...makeProps({ inv: makeInvoice({ notes: '' }) })} />);
    expect(screen.queryByText('Notes')).not.toBeInTheDocument();
  });
});

describe('LedgerDetailModal — payment history', () => {
  it('renders the Payment History heading always', () => {
    render(<LedgerDetailModal {...makeProps()} />);
    expect(screen.getByText('Payment History')).toBeInTheDocument();
  });

  it('renders the Grand Total / Amount Paid / Balance Due summary', () => {
    render(<LedgerDetailModal {...makeProps()} />);
    expect(screen.getAllByText('Grand Total').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Amount Paid')).toBeInTheDocument();
    expect(screen.getByText('Balance Due')).toBeInTheDocument();
  });

  it('lists payment entries when payments array is non-empty', () => {
    render(
      <LedgerDetailModal
        {...makeProps({
          inv: makeInvoice({
            amountPaid: 100,
            _totals: makeTotals({ grandTotal: 236, balance: 136, amountPaid: 100, status: 'Partial' }),
            payments: [
              { date: '2025-04-20', amount: 100, mode: 'Cash' },
              { date: '2025-05-01', amount: 36, mode: 'UPI' },
            ],
          }),
        })}
      />,
    );
    expect(screen.getByText('Cash')).toBeInTheDocument();
    expect(screen.getByText('UPI')).toBeInTheDocument();
    expect(screen.getAllByText('₹100.00').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('₹36.00')).toBeInTheDocument();
  });

  it('omits the payment list when payments array is empty', () => {
    render(<LedgerDetailModal {...makeProps({ inv: makeInvoice({ payments: [] }) })} />);
    expect(screen.queryByText('Cash')).not.toBeInTheDocument();
  });
});

describe('LedgerDetailModal — reminder history', () => {
  it('renders the Reminder History section when reminderLog is non-empty', () => {
    render(
      <LedgerDetailModal
        {...makeProps({
          inv: makeInvoice({
            reminderLog: [
              { date: '2025-04-25', method: 'email', sentBy: 'System' },
            ],
          } as never),
        })}
      />,
    );
    expect(screen.getByText(/Reminder History \(1\)/)).toBeInTheDocument();
    expect(screen.getByText('email — sent by System')).toBeInTheDocument();
  });

  it('omits the Reminder History section when reminderLog is empty', () => {
    render(<LedgerDetailModal {...makeProps({ inv: makeInvoice({ reminderLog: [] }) })} />);
    expect(screen.queryByText(/Reminder History/)).not.toBeInTheDocument();
  });
});

describe('LedgerDetailModal — footer actions', () => {
  it('renders the Close button', () => {
    render(<LedgerDetailModal {...makeProps()} />);
    expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument();
  });

  it('calls onClose when the Close button is clicked', () => {
    const onClose = vi.fn();
    render(<LedgerDetailModal {...makeProps({ onClose })} />);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('renders the "Open in Preview" button', () => {
    render(<LedgerDetailModal {...makeProps()} />);
    expect(screen.getByRole('button', { name: /Open in Preview/ })).toBeInTheDocument();
  });

  it('calls onOpenPreview then onClose when "Open in Preview" is clicked', () => {
    const onOpenPreview = vi.fn();
    const onClose = vi.fn();
    render(<LedgerDetailModal {...makeProps({ onOpenPreview, onClose })} />);
    fireEvent.click(screen.getByRole('button', { name: /Open in Preview/ }));
    expect(onOpenPreview).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
