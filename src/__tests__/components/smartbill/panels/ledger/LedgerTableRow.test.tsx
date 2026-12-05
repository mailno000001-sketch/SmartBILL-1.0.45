import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import LedgerTableRow from '@/components/smartbill/panels/ledger/LedgerTableRow';
import type { Invoice, InvoiceItem, InvoiceTotals } from '@/types';
import type { LedgerColumnKey } from '@/components/smartbill/panels/ledger/LedgerPanel.types';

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

function makeInvoice(overrides: Partial<Invoice> = {}): Invoice {
  return {
    id: 'inv-1',
    transactionType: 'sale',
    invoiceNumber: 'INV-001',
    currency: 'INR',
    date: '2099-04-15',
    dueDate: '2099-05-15',
    sellerName: 'Acme',
    sellerAddress: '',
    sellerGst: '',
    sellerPan: '',
    sellerUdyam: '',
    buyerName: 'Buyer',
    buyerAddress: '',
    buyerGst: '',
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
  } as unknown as Invoice;
}

function makeProps(overrides: Partial<Parameters<typeof LedgerTableRow>[0]> = {}) {
  return {
    inv: makeInvoice(),
    index: 0,
    isSelected: false,
    onToggleSelect: vi.fn(),
    hiddenColumns: new Set<LedgerColumnKey>(),
    onPreview: vi.fn(),
    onPayment: vi.fn(),
    onEdit: vi.fn(),
    onDelete: vi.fn(),
    onDuplicate: vi.fn(),
    onCreditNote: vi.fn(),
    onRecurring: vi.fn(),
    onReminder: vi.fn(),
    onOpenDetail: vi.fn(),
    onUpdateDispatchStatus: vi.fn(),
    moreMenuOpen: false,
    onMoreMenuToggle: vi.fn(),
    formatCurrency: (n: number) => `₹${n.toFixed(2)}`,
    formatDate: (d: string) => d || '',
    getCachedTotals: vi.fn(() => makeTotals()),
    searchQuery: '',
    measureElement: vi.fn(),
    ...overrides,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('LedgerTableRow — basic rendering', () => {
  it('renders a <tr> with the invoice id as the row key', () => {
    const { container } = render(<table><tbody><LedgerTableRow {...makeProps()} /></tbody></table>);
    const tr = container.querySelector('tr');
    expect(tr).not.toBeNull();
  });

  it('sets data-index + aria-rowindex on the row', () => {
    const { container } = render(
      <table><tbody><LedgerTableRow {...makeProps({ index: 3 })} /></tbody></table>,
    );
    const tr = container.querySelector('tr');
    expect(tr?.getAttribute('data-index')).toBe('3');
    expect(tr?.getAttribute('aria-rowindex')).toBe('5');
  });

  it('renders as an in-flow table row (spacer-row virtualization — MATH ENGINE v3)', () => {
    const { container } = render(
      <table><tbody><LedgerTableRow {...makeProps()} /></tbody></table>,
    );
    const tr = container.querySelector('tr') as HTMLElement;
    expect(tr.style.transform).toBe('');
    expect(tr.style.position).toBe('');
    expect(tr.className).not.toContain('absolute');
  });

  it('renders the formatted issue date in the date cell', () => {
    render(<table><tbody><LedgerTableRow {...makeProps()} /></tbody></table>);
    expect(screen.getByText('2099-04-15')).toBeInTheDocument();
  });

  it('renders the invoice number with a Highlight wrapper', () => {
    render(<table><tbody><LedgerTableRow {...makeProps()} /></tbody></table>);
    expect(screen.getByText('INV-001')).toBeInTheDocument();
  });

  it('falls back to "Draft" when invoiceNumber is empty', () => {
    render(
      <table><tbody><LedgerTableRow {...makeProps({ inv: makeInvoice({ invoiceNumber: '' }) })} /></tbody></table>,
    );
    expect(screen.getByText('Draft')).toBeInTheDocument();
  });

  it('renders the buyer name', () => {
    render(<table><tbody><LedgerTableRow {...makeProps()} /></tbody></table>);
    expect(screen.getByText('Buyer')).toBeInTheDocument();
  });

  it('renders "Unknown" when buyerName is empty', () => {
    render(
      <table><tbody><LedgerTableRow {...makeProps({ inv: makeInvoice({ buyerName: '' }) })} /></tbody></table>,
    );
    expect(screen.getByText('Unknown')).toBeInTheDocument();
  });

  it('formats the grand total using formatCurrency', () => {
    render(<table><tbody><LedgerTableRow {...makeProps()} /></tbody></table>);
    expect(screen.getAllByText('₹236.00').length).toBeGreaterThanOrEqual(1);
  });

  it('renders the balance with destructive class when balance > 0', () => {
    const { container } = render(<table><tbody><LedgerTableRow {...makeProps()} /></tbody></table>);
    const cells = container.querySelectorAll('td.text-right.font-semibold.font-mono');
    const balanceCell = Array.from(cells).find(c => c.className.includes('text-destructive'));
    expect(balanceCell).toBeDefined();
    expect(balanceCell?.textContent).toBe('₹236.00');
  });

  it('renders the balance with muted-foreground class when balance is 0', () => {
    const { container } = render(
      <table>
        <tbody>
          <LedgerTableRow
            {...makeProps({ inv: makeInvoice({ _totals: makeTotals({ balance: 0, status: 'Paid' }) }) })}
          />
        </tbody>
      </table>,
    );
    const cells = container.querySelectorAll('td.text-right.font-semibold.font-mono');
    const balanceCell = Array.from(cells).find(c => c.className.includes('text-muted-foreground'));
    expect(balanceCell).toBeDefined();
    expect(balanceCell?.textContent).toBe('₹0.00');
  });
});

describe('LedgerTableRow — attachments + IRN badges', () => {
  it('shows a paperclip icon when attachments are present', () => {
    render(
      <table>
        <tbody>
          <LedgerTableRow
            {...makeProps({
              inv: makeInvoice({
                attachments: [{ id: 'a1' }, { id: 'a2' }] as never,
              }),
            })}
          />
        </tbody>
      </table>,
    );
    const paperclip = document.querySelector('.fa-paperclip');
    expect(paperclip).not.toBeNull();
  });

  it('shows a qrcode icon when irn is set', () => {
    render(
      <table>
        <tbody>
          <LedgerTableRow
            {...makeProps({ inv: makeInvoice({ irn: 'ABC123' } as never) })}
          />
        </tbody>
      </table>,
    );
    const qrcode = document.querySelector('.fa-qrcode');
    expect(qrcode).not.toBeNull();
  });

  it('omits both icons when attachments is empty and irn is unset', () => {
    render(<table><tbody><LedgerTableRow {...makeProps()} /></tbody></table>);
    expect(document.querySelector('.fa-paperclip')).toBeNull();
    expect(document.querySelector('.fa-qrcode')).toBeNull();
  });
});

describe('LedgerTableRow — status cell', () => {
  it('renders a Paid badge for paid invoices', () => {
    render(
      <table>
        <tbody>
          <LedgerTableRow
            {...makeProps({ inv: makeInvoice({ _totals: makeTotals({ status: 'Paid', balance: 0 }) }) })}
          />
        </tbody>
      </table>,
    );
    expect(screen.getByText('Paid')).toBeInTheDocument();
  });

  it('renders a Partial badge for partial invoices', () => {
    render(
      <table>
        <tbody>
          <LedgerTableRow
            {...makeProps({
              inv: makeInvoice({
                date: '2099-04-15',
                dueDate: '2099-05-15',
                _totals: makeTotals({ status: 'Partial', balance: 100, amountPaid: 136 }),
              }),
            })}
          />
        </tbody>
      </table>,
    );
    expect(screen.getByText('Partial')).toBeInTheDocument();
  });

  it('renders "Overdue" when the invoice is unpaid, balance > 0, and due date is past', () => {
    render(
      <table>
        <tbody>
          <LedgerTableRow
            {...makeProps({
              inv: makeInvoice({
                date: '2020-01-01',
                dueDate: '2020-02-01',
                _totals: makeTotals({ status: 'Unpaid', balance: 100 }),
              }),
            })}
          />
        </tbody>
      </table>,
    );
    expect(screen.getByText('Overdue')).toBeInTheDocument();
  });

});

describe('LedgerTableRow — dispatch cell', () => {
  it('renders the dispatch status badge', () => {
    render(<table><tbody><LedgerTableRow {...makeProps()} /></tbody></table>);
    expect(screen.getByText('Dispatched')).toBeInTheDocument();
  });

  it('shows the "Mark Dispatched" button when status is "Not Dispatched"', () => {
    render(
      <table>
        <tbody>
          <LedgerTableRow
            {...makeProps({ inv: makeInvoice({ dispatchStatus: 'Not Dispatched' }) })}
          />
        </tbody>
      </table>,
    );
    expect(screen.getByText('Mark Dispatched')).toBeInTheDocument();
  });

  it('shows the "Mark Dispatched" button when dispatchStatus is empty', () => {
    render(
      <table>
        <tbody>
          <LedgerTableRow
            {...makeProps({ inv: makeInvoice({ dispatchStatus: undefined }) })}
          />
        </tbody>
      </table>,
    );
    expect(screen.getByText('Mark Dispatched')).toBeInTheDocument();
  });

  it('shows the "Mark Delivered" button when status is "Dispatched"', () => {
    render(<table><tbody><LedgerTableRow {...makeProps()} /></tbody></table>);
    expect(screen.getByText('Mark Delivered')).toBeInTheDocument();
  });

  it('shows the "Reset" button when status is "Delivered"', () => {
    render(
      <table>
        <tbody>
          <LedgerTableRow
            {...makeProps({ inv: makeInvoice({ dispatchStatus: 'Delivered' }) })}
          />
        </tbody>
      </table>,
    );
    expect(screen.getByText('Reset')).toBeInTheDocument();
  });

  it('calls onUpdateDispatchStatus(inv.id, "Dispatched") when Mark Dispatched clicked', () => {
    const onUpdateDispatchStatus = vi.fn();
    render(
      <table>
        <tbody>
          <LedgerTableRow
            {...makeProps({
              inv: makeInvoice({ id: 'inv-x', dispatchStatus: 'Not Dispatched' }),
              onUpdateDispatchStatus,
            })}
          />
        </tbody>
      </table>,
    );
    fireEvent.click(screen.getByText('Mark Dispatched'));
    expect(onUpdateDispatchStatus).toHaveBeenCalledWith('inv-x', 'Dispatched');
  });

  it('calls onUpdateDispatchStatus(inv.id, "Delivered") when Mark Delivered clicked', () => {
    const onUpdateDispatchStatus = vi.fn();
    render(
      <table>
        <tbody>
          <LedgerTableRow
            {...makeProps({ inv: makeInvoice({ id: 'inv-y' }), onUpdateDispatchStatus })}
          />
        </tbody>
      </table>,
    );
    fireEvent.click(screen.getByText('Mark Delivered'));
    expect(onUpdateDispatchStatus).toHaveBeenCalledWith('inv-y', 'Delivered');
  });

  it('calls onUpdateDispatchStatus(inv.id, "Not Dispatched") when Reset clicked', () => {
    const onUpdateDispatchStatus = vi.fn();
    render(
      <table>
        <tbody>
          <LedgerTableRow
            {...makeProps({
              inv: makeInvoice({ id: 'inv-z', dispatchStatus: 'Delivered' }),
              onUpdateDispatchStatus,
            })}
          />
        </tbody>
      </table>,
    );
    fireEvent.click(screen.getByText('Reset'));
    expect(onUpdateDispatchStatus).toHaveBeenCalledWith('inv-z', 'Not Dispatched');
  });

  it('does NOT call onOpenDetail when a dispatch action button is clicked (stopPropagation)', () => {
    const onOpenDetail = vi.fn();
    render(
      <table>
        <tbody>
          <LedgerTableRow
            {...makeProps({ inv: makeInvoice({ dispatchStatus: 'Not Dispatched' }), onOpenDetail })}
          />
        </tbody>
      </table>,
    );
    fireEvent.click(screen.getByText('Mark Dispatched'));
    expect(onOpenDetail).not.toHaveBeenCalled();
  });
});

describe('LedgerTableRow — checkbox + row click', () => {
  it('renders the selection checkbox with an aria-label referencing the invoice number', () => {
    render(<table><tbody><LedgerTableRow {...makeProps()} /></tbody></table>);
    expect(screen.getByRole('checkbox', { name: /Select invoice INV-001/i })).toBeInTheDocument();
  });

  it('checkbox reflects the isSelected prop', () => {
    render(<table><tbody><LedgerTableRow {...makeProps({ isSelected: true })} /></tbody></table>);
    const cb = screen.getByRole('checkbox') as HTMLInputElement;
    expect(cb.checked).toBe(true);
  });

  it('calls onToggleSelect(inv.id) when checkbox is toggled', () => {
    const onToggleSelect = vi.fn();
    render(
      <table>
        <tbody>
          <LedgerTableRow
            {...makeProps({ inv: makeInvoice({ id: 'inv-9' }), onToggleSelect })}
          />
        </tbody>
      </table>,
    );
    fireEvent.click(screen.getByRole('checkbox'));
    expect(onToggleSelect).toHaveBeenCalledWith('inv-9');
  });

  it('calls onOpenDetail(inv) when the row is clicked', () => {
    const onOpenDetail = vi.fn();
    const { container } = render(
      <table><tbody><LedgerTableRow {...makeProps({ onOpenDetail })} /></tbody></table>,
    );
    fireEvent.click(container.querySelector('tr') as HTMLElement);
    expect(onOpenDetail).toHaveBeenCalledTimes(1);
    expect(onOpenDetail).toHaveBeenCalledWith(expect.objectContaining({ id: 'inv-1' }));
  });

  it('does NOT call onOpenDetail when the checkbox cell is clicked (stopPropagation)', () => {
    const onOpenDetail = vi.fn();
    render(<table><tbody><LedgerTableRow {...makeProps({ onOpenDetail })} /></tbody></table>);
    fireEvent.click(screen.getByRole('checkbox'));
    expect(onOpenDetail).not.toHaveBeenCalled();
  });
});

describe('LedgerTableRow — primary action buttons', () => {
  it('renders Preview / Payment / Edit / Delete buttons with accessible labels', () => {
    render(<table><tbody><LedgerTableRow {...makeProps()} /></tbody></table>);
    expect(screen.getByRole('button', { name: /Preview INV-001/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Record payment for INV-001/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Edit INV-001/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Delete INV-001/i })).toBeInTheDocument();
  });

  it('calls onPreview(inv) when the Preview button is clicked', () => {
    const onPreview = vi.fn();
    render(<table><tbody><LedgerTableRow {...makeProps({ onPreview })} /></tbody></table>);
    fireEvent.click(screen.getByRole('button', { name: /Preview INV-001/i }));
    expect(onPreview).toHaveBeenCalledTimes(1);
  });

  it('calls onPayment(inv) when the Payment button is clicked', () => {
    const onPayment = vi.fn();
    render(<table><tbody><LedgerTableRow {...makeProps({ onPayment })} /></tbody></table>);
    fireEvent.click(screen.getByRole('button', { name: /Record payment for INV-001/i }));
    expect(onPayment).toHaveBeenCalledTimes(1);
  });

  it('calls onEdit(inv) when the Edit button is clicked', () => {
    const onEdit = vi.fn();
    render(<table><tbody><LedgerTableRow {...makeProps({ onEdit })} /></tbody></table>);
    fireEvent.click(screen.getByRole('button', { name: /Edit INV-001/i }));
    expect(onEdit).toHaveBeenCalledTimes(1);
  });

  it('calls onDelete(inv) when the Delete button is clicked', () => {
    const onDelete = vi.fn();
    render(<table><tbody><LedgerTableRow {...makeProps({ onDelete })} /></tbody></table>);
    fireEvent.click(screen.getByRole('button', { name: /Delete INV-001/i }));
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it('uses "Draft" in aria-labels when invoiceNumber is empty', () => {
    render(
      <table>
        <tbody>
          <LedgerTableRow {...makeProps({ inv: makeInvoice({ invoiceNumber: '' }) })} />
        </tbody>
      </table>,
    );
    expect(screen.getByRole('button', { name: /Preview Draft/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Delete Draft/i })).toBeInTheDocument();
  });
});

describe('LedgerTableRow — more menu', () => {
  it('renders the More-actions button with aria-expanded=false when closed', () => {
    render(<table><tbody><LedgerTableRow {...makeProps()} /></tbody></table>);
    const more = screen.getByRole('button', { name: /More actions for INV-001/i });
    expect(more.getAttribute('aria-expanded')).toBe('false');
  });

  it('toggles the menu open via onMoreMenuToggle(inv.id) when clicked', () => {
    const onMoreMenuToggle = vi.fn();
    render(<table><tbody><LedgerTableRow {...makeProps({ onMoreMenuToggle })} /></tbody></table>);
    fireEvent.click(screen.getByRole('button', { name: /More actions for INV-001/i }));
    expect(onMoreMenuToggle).toHaveBeenCalledWith('inv-1');
  });

  it('toggles the menu closed via onMoreMenuToggle(null) when already open', () => {
    const onMoreMenuToggle = vi.fn();
    render(
      <table>
        <tbody>
          <LedgerTableRow {...makeProps({ moreMenuOpen: true, onMoreMenuToggle })} />
        </tbody>
      </table>,
    );
    fireEvent.click(screen.getByRole('button', { name: /More actions for INV-001/i }));
    expect(onMoreMenuToggle).toHaveBeenCalledWith(null);
  });

  it('renders Duplicate / Credit Note / Recurring menu items when open', () => {
    render(
      <table>
        <tbody>
          <LedgerTableRow {...makeProps({ moreMenuOpen: true })} />
        </tbody>
      </table>,
    );
    expect(screen.getByRole('menuitem', { name: /Duplicate/i })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /Credit Note/i })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /Recurring/i })).toBeInTheDocument();
  });

  it('calls onDuplicate + closes menu when Duplicate is clicked', () => {
    const onDuplicate = vi.fn();
    const onMoreMenuToggle = vi.fn();
    render(
      <table>
        <tbody>
          <LedgerTableRow
            {...makeProps({ moreMenuOpen: true, onDuplicate, onMoreMenuToggle })}
          />
        </tbody>
      </table>,
    );
    fireEvent.click(screen.getByRole('menuitem', { name: /Duplicate/i }));
    expect(onDuplicate).toHaveBeenCalledTimes(1);
    expect(onMoreMenuToggle).toHaveBeenCalledWith(null);
  });

  it('calls onCreditNote when Credit Note is clicked', () => {
    const onCreditNote = vi.fn();
    render(
      <table>
        <tbody>
          <LedgerTableRow
            {...makeProps({ moreMenuOpen: true, onCreditNote })}
          />
        </tbody>
      </table>,
    );
    fireEvent.click(screen.getByRole('menuitem', { name: /Credit Note/i }));
    expect(onCreditNote).toHaveBeenCalledTimes(1);
  });

  it('calls onRecurring when Recurring is clicked', () => {
    const onRecurring = vi.fn();
    render(
      <table>
        <tbody>
          <LedgerTableRow
            {...makeProps({ moreMenuOpen: true, onRecurring })}
          />
        </tbody>
      </table>,
    );
    fireEvent.click(screen.getByRole('menuitem', { name: /Recurring/i }));
    expect(onRecurring).toHaveBeenCalledTimes(1);
  });

  it('shows the Send Reminder menu item only when balance > 0', () => {
    const { rerender } = render(
      <table>
        <tbody>
          <LedgerTableRow
            {...makeProps({
              moreMenuOpen: true,
              inv: makeInvoice({ _totals: makeTotals({ balance: 100 }) }),
            })}
          />
        </tbody>
      </table>,
    );
    expect(screen.getByRole('menuitem', { name: /Send Reminder/i })).toBeInTheDocument();
    rerender(
      <table>
        <tbody>
          <LedgerTableRow
            {...makeProps({
              moreMenuOpen: true,
              inv: makeInvoice({ _totals: makeTotals({ balance: 0, status: 'Paid' }) }),
            })}
          />
        </tbody>
      </table>,
    );
    expect(screen.queryByRole('menuitem', { name: /Send Reminder/i })).not.toBeInTheDocument();
  });

  it('shows the reminder count footer when reminderLog is non-empty', () => {
    render(
      <table>
        <tbody>
          <LedgerTableRow
            {...makeProps({
              moreMenuOpen: true,
              inv: makeInvoice({
                reminderLog: [{ date: '2025-04-25' }] as never,
              }),
            })}
          />
        </tbody>
      </table>,
    );
    expect(screen.getByText(/1 reminder\(s\) sent/)).toBeInTheDocument();
  });

  it('calls onReminder + closes menu when Send Reminder is clicked', () => {
    const onReminder = vi.fn();
    const onMoreMenuToggle = vi.fn();
    render(
      <table>
        <tbody>
          <LedgerTableRow
            {...makeProps({
              moreMenuOpen: true,
              onReminder,
              onMoreMenuToggle,
              inv: makeInvoice({ _totals: makeTotals({ balance: 100 }) }),
            })}
          />
        </tbody>
      </table>,
    );
    fireEvent.click(screen.getByRole('menuitem', { name: /Send Reminder/i }));
    expect(onReminder).toHaveBeenCalledTimes(1);
    expect(onMoreMenuToggle).toHaveBeenCalledWith(null);
  });
});

describe('LedgerTableRow — hidden columns', () => {
  it('hides the party cell when party is in hiddenColumns', () => {
    const { container } = render(
      <table>
        <tbody>
          <LedgerTableRow
            {...makeProps({ hiddenColumns: new Set<LedgerColumnKey>(['party']) })}
          />
        </tbody>
      </table>,
    );
    const partyCell = Array.from(container.querySelectorAll('td')).find(td => td.textContent === 'Buyer');
    expect(partyCell).toBeDefined();
    expect(partyCell?.style.display).toBe('none');
  });

  it('hides the total cell when total is in hiddenColumns', () => {
    const { container } = render(
      <table>
        <tbody>
          <LedgerTableRow
            {...makeProps({ hiddenColumns: new Set<LedgerColumnKey>(['total']) })}
          />
        </tbody>
      </table>,
    );
    const totalCell = Array.from(container.querySelectorAll('td')).find(td => td.textContent === '₹236.00');
    expect(totalCell).toBeDefined();
    expect(totalCell?.style.display).toBe('none');
  });

  it('hides the balance cell when balance is in hiddenColumns', () => {
    const { container } = render(
      <table>
        <tbody>
          <LedgerTableRow
            {...makeProps({ hiddenColumns: new Set<LedgerColumnKey>(['balance']) })}
          />
        </tbody>
      </table>,
    );
    const balanceCells = Array.from(container.querySelectorAll('td')).filter(td => td.textContent === '₹236.00');
    const hidden = balanceCells.some(td => td.style.display === 'none');
    expect(hidden).toBe(true);
  });

  it('hides the status cell when status is in hiddenColumns', () => {
    const { container } = render(
      <table>
        <tbody>
          <LedgerTableRow
            {...makeProps({ hiddenColumns: new Set<LedgerColumnKey>(['status']) })}
          />
        </tbody>
      </table>,
    );
    const statusCell = Array.from(container.querySelectorAll('td')).find(td => td.textContent === 'Unpaid');
    expect(statusCell).toBeDefined();
    expect(statusCell?.style.display).toBe('none');
  });

  it('hides the dispatch cell when dispatch is in hiddenColumns', () => {
    const { container } = render(
      <table>
        <tbody>
          <LedgerTableRow
            {...makeProps({ hiddenColumns: new Set<LedgerColumnKey>(['dispatch']) })}
          />
        </tbody>
      </table>,
    );
    const dispatchCell = Array.from(container.querySelectorAll('td')).find(td =>
      td.textContent?.includes('Dispatched'),
    );
    expect(dispatchCell).toBeDefined();
    expect(dispatchCell?.style.display).toBe('none');
  });

  it('does NOT hide any cell when hiddenColumns is empty', () => {
    const { container } = render(<table><tbody><LedgerTableRow {...makeProps()} /></tbody></table>);
    const hiddenCells = Array.from(container.querySelectorAll('td')).filter(td => td.style.display === 'none');
    expect(hiddenCells).toHaveLength(0);
  });
});

describe('LedgerTableRow — search highlight', () => {
  it('renders Highlight with the search query', () => {
    const { container } = render(
      <table>
        <tbody>
          <LedgerTableRow
            {...makeProps({
              searchQuery: 'INV',
              inv: makeInvoice({ invoiceNumber: 'INV-001' }),
            })}
          />
        </tbody>
      </table>,
    );
    const mark = container.querySelector('mark');
    expect(mark).not.toBeNull();
    expect(mark?.textContent).toBe('INV');
  });

  it('does not highlight when search query does not match', () => {
    const { container } = render(
      <table>
        <tbody>
          <LedgerTableRow
            {...makeProps({
              searchQuery: 'xyz',
              inv: makeInvoice({ invoiceNumber: 'INV-001' }),
            })}
          />
        </tbody>
      </table>,
    );
    expect(container.querySelector('mark')).toBeNull();
  });
});

describe('LedgerTableRow — defensive totals lookup', () => {
  it('uses inv._totals when present (does not call getCachedTotals)', () => {
    const getCachedTotals = vi.fn();
    render(
      <table>
        <tbody>
          <LedgerTableRow
            {...makeProps({
              inv: makeInvoice({ _totals: makeTotals({ grandTotal: 999, balance: 0, status: 'Paid' }) }),
              getCachedTotals,
            })}
          />
        </tbody>
      </table>,
    );
    expect(getCachedTotals).not.toHaveBeenCalled();
    expect(screen.getByText('₹999.00')).toBeInTheDocument();
  });

  it('falls back to getCachedTotals when inv._totals is missing', () => {
    const inv = makeInvoice();
    delete (inv as Partial<Invoice>)._totals;
    const getCachedTotals = vi.fn(() => makeTotals());
    render(
      <table>
        <tbody>
          <LedgerTableRow {...makeProps({ inv, getCachedTotals })} />
        </tbody>
      </table>,
    );
    expect(getCachedTotals).toHaveBeenCalledWith(inv);
  });
});
