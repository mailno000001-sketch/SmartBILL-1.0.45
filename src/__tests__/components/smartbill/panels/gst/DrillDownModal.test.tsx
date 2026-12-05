import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import DrillDownModal from '@/components/smartbill/panels/gst/DrillDownModal';
import type { Invoice, InvoiceItem, InvoiceTotals } from '@/types';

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
    sellerName: 'Acme', sellerAddress: '', sellerGst: '', sellerPan: '', sellerUdyam: '',
    buyerName: 'Buyer Co', buyerAddress: '', buyerGst: '', buyerPan: '', buyerUdyam: '',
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
    _totals: makeTotals(),
    ...overrides,
  } as unknown as Invoice;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('DrillDownModal — closed state', () => {
  it('renders nothing when drillDown.open is false', () => {
    const { container } = render(
      <DrillDownModal
        drillDown={{ open: false, title: 'Closed', taxHead: '' }}
        drillDownInvoices={[makeInvoice()]}
        onClose={vi.fn()}
      />,
    );
    expect(container.firstChild).toBeNull();
  });
});

describe('DrillDownModal — open state with invoices', () => {
  it('renders the dialog title from drillDown.title', () => {
    render(
      <DrillDownModal
        drillDown={{ open: true, title: 'CGST Collected — Underlying Invoices', taxHead: 'cgst' }}
        drillDownInvoices={[makeInvoice()]}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByText('CGST Collected — Underlying Invoices')).toBeInTheDocument();
  });

  it('renders role="dialog" with aria-modal="true"', () => {
    render(
      <DrillDownModal
        drillDown={{ open: true, title: 'CGST', taxHead: 'cgst' }}
        drillDownInvoices={[makeInvoice()]}
        onClose={vi.fn()}
      />,
    );
    const dialog = screen.getByRole('dialog');
    expect(dialog).toBeInTheDocument();
    expect(dialog.getAttribute('aria-modal')).toBe('true');
  });

  it('renders aria-labelledby pointing at the title heading', () => {
    render(
      <DrillDownModal
        drillDown={{ open: true, title: 'SGST', taxHead: 'sgst' }}
        drillDownInvoices={[makeInvoice()]}
        onClose={vi.fn()}
      />,
    );
    const dialog = screen.getByRole('dialog');
    expect(dialog.getAttribute('aria-labelledby')).toBe('drill-down-title');
    expect(document.getElementById('drill-down-title')).not.toBeNull();
  });

  it('renders the close button with an accessible label', () => {
    render(
      <DrillDownModal
        drillDown={{ open: true, title: 'CGST', taxHead: 'cgst' }}
        drillDownInvoices={[makeInvoice()]}
        onClose={vi.fn()}
      />,
    );
    const closeBtn = screen.getByLabelText('Close');
    expect(closeBtn).toBeInTheDocument();
  });

  it('calls onClose when close button clicked', () => {
    const onClose = vi.fn();
    render(
      <DrillDownModal
        drillDown={{ open: true, title: 'CGST', taxHead: 'cgst' }}
        drillDownInvoices={[makeInvoice()]}
        onClose={onClose}
      />,
    );
    fireEvent.click(screen.getByLabelText('Close'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('calls onClose when backdrop clicked', () => {
    const onClose = vi.fn();
    const { container } = render(
      <DrillDownModal
        drillDown={{ open: true, title: 'CGST', taxHead: 'cgst' }}
        drillDownInvoices={[makeInvoice()]}
        onClose={onClose}
      />,
    );
    const backdrop = container.querySelector('.modal-backdrop') as HTMLElement;
    fireEvent.click(backdrop);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('does NOT call onClose when inner modal clicked (stopPropagation)', () => {
    const onClose = vi.fn();
    render(
      <DrillDownModal
        drillDown={{ open: true, title: 'CGST', taxHead: 'cgst' }}
        drillDownInvoices={[makeInvoice()]}
        onClose={onClose}
      />,
    );
    const table = screen.getByLabelText('Drill-down invoices');
    fireEvent.click(table);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('renders the table headers', () => {
    render(
      <DrillDownModal
        drillDown={{ open: true, title: 'CGST', taxHead: 'cgst' }}
        drillDownInvoices={[makeInvoice()]}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByText('Date')).toBeInTheDocument();
    expect(screen.getByText('Inv No.')).toBeInTheDocument();
    expect(screen.getByText('Party')).toBeInTheDocument();
    expect(screen.getByText('Taxable')).toBeInTheDocument();
  });

  it('renders invoice row with invoice number + party name', () => {
    render(
      <DrillDownModal
        drillDown={{ open: true, title: 'CGST', taxHead: 'cgst' }}
        drillDownInvoices={[makeInvoice()]}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByText('INV-001')).toBeInTheDocument();
    expect(screen.getByText('Buyer Co')).toBeInTheDocument();
  });

  it('renders Draft placeholder when invoice has no number', () => {
    render(
      <DrillDownModal
        drillDown={{ open: true, title: 'CGST', taxHead: 'cgst' }}
        drillDownInvoices={[makeInvoice({ invoiceNumber: '' })]}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByText('Draft')).toBeInTheDocument();
  });

  it('renders em-dash for missing party name', () => {
    render(
      <DrillDownModal
        drillDown={{ open: true, title: 'CGST', taxHead: 'cgst' }}
        drillDownInvoices={[makeInvoice({ buyerName: '' })]}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByText('—')).toBeInTheDocument();
  });

  it('shows the invoice count + 100-cap footnote (plural)', () => {
    render(
      <DrillDownModal
        drillDown={{ open: true, title: 'CGST', taxHead: 'cgst' }}
        drillDownInvoices={[makeInvoice({ id: 'a' }), makeInvoice({ id: 'b', invoiceNumber: 'INV-002' })]}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByText(/Showing 2 invoices/)).toBeInTheDocument();
    expect(screen.getByText(/capped at 100/)).toBeInTheDocument();
  });

  it('uses singular "invoice" when only one present', () => {
    render(
      <DrillDownModal
        drillDown={{ open: true, title: 'CGST', taxHead: 'cgst' }}
        drillDownInvoices={[makeInvoice()]}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByText(/Showing 1 invoice\b/)).toBeInTheDocument();
  });
});

describe('DrillDownModal — empty state', () => {
  it('renders the empty-state message when drillDownInvoices is empty', () => {
    render(
      <DrillDownModal
        drillDown={{ open: true, title: 'CGST', taxHead: 'cgst' }}
        drillDownInvoices={[]}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByText('No invoices found for this tax head')).toBeInTheDocument();
  });

  it('renders the Search icon in the empty state', () => {
    const { container } = render(
      <DrillDownModal
        drillDown={{ open: true, title: 'CGST', taxHead: 'cgst' }}
        drillDownInvoices={[]}
        onClose={vi.fn()}
      />,
    );
    const searchIcon = container.querySelector('.fa-magnifying-glass');
    expect(searchIcon).not.toBeNull();
  });

  it('does not render the invoices table when empty', () => {
    render(
      <DrillDownModal
        drillDown={{ open: true, title: 'CGST', taxHead: 'cgst' }}
        drillDownInvoices={[]}
        onClose={vi.fn()}
      />,
    );
    expect(screen.queryByLabelText('Drill-down invoices')).not.toBeInTheDocument();
  });

  it('still shows the "0 invoices" count in the footer', () => {
    render(
      <DrillDownModal
        drillDown={{ open: true, title: 'CGST', taxHead: 'cgst' }}
        drillDownInvoices={[]}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByText(/Showing 0 invoices/)).toBeInTheDocument();
  });
});
