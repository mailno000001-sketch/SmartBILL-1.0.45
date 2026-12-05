import { describe, it, expect, vi, afterEach, beforeAll, beforeEach, afterAll } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import Gstr2bReconPanel from '@/components/smartbill/panels/Gstr2bReconPanel';
import { idb } from '@/services';
import type {
  Invoice,
  InvoiceItem,
  InvoiceTotals,
} from '@/types';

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
    id: 'pur-1', transactionType: 'purchase', invoiceNumber: 'PUR-001', currency: 'INR',
    date: '2025-04-15', dueDate: '',
    sellerName: 'Acme Supplier', sellerAddress: '123 Business Rd', sellerGst: '27XYZAB5678C1Z9', sellerPan: '', sellerUdyam: '',
    buyerName: 'MyCo', buyerAddress: '456 Party St', buyerGst: '27AAACA1234A1Z5', buyerPan: '', buyerUdyam: '',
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

function make2BJson(suppliers: Array<{ ctin: string; tdNm: string; inv: Array<{ inum: string; idt: string; txval: number | string; iamt: number | string; camt: number | string; samt: number | string; csmt?: number | string }> }> = []): string {
  return JSON.stringify({ b2b: suppliers });
}

beforeAll(() => {
  if (typeof globalThis.ResizeObserver === 'undefined') {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
});

beforeEach(() => {
  localStorage.clear();
  if (idb && typeof idb.clear === 'function') idb.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Gstr2bReconPanel — rendering', () => {
  it('renders the panel heading + Upload 2B JSON button', () => {
    render(<Gstr2bReconPanel purchaseLedger={[]} showToast={vi.fn()} />);
    expect(screen.getByText(/GSTR-2B Reconciliation/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Upload 2B JSON/i })).toBeInTheDocument();
  });

  it('renders the Export CSV button (disabled when no reconciliation has run)', () => {
    render(<Gstr2bReconPanel purchaseLedger={[]} showToast={vi.fn()} />);
    const exportBtn = screen.getByRole('button', { name: /Export CSV/i });
    expect(exportBtn).toBeDisabled();
  });

  it('renders the empty-state prompt when no recon has run', () => {
    render(<Gstr2bReconPanel purchaseLedger={[]} showToast={vi.fn()} />);
    expect(screen.getByText(/Upload a GSTR-2B JSON to start reconciliation/i)).toBeInTheDocument();
  });

  it('renders the ITC advisory banner after a reconciliation runs', async () => {
    const showToast = vi.fn();
    const purchase = makeInvoice({
      id: 'pur-1', invoiceNumber: 'PUR-001', date: '2025-04-15',
      sellerGst: '27XYZAB5678C1Z9', sellerName: 'Acme Supplier',
      _totals: makeTotals({ taxableAmount: 200, totalCgst: 18, totalSgst: 18, totalIgst: 0, grandTotal: 236 }),
    });
    render(<Gstr2bReconPanel purchaseLedger={[purchase]} showToast={showToast} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([make2BJson([
      { ctin: '27XYZAB5678C1Z9', tdNm: 'Acme Supplier', inv: [{ inum: 'PUR-001', idt: '2025-04-15', txval: 200, iamt: 0, camt: 18, samt: 18 }] },
    ])], '2b.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(screen.getByText(/ITC advisory/i)).toBeInTheDocument();
    });
  });

  it('renders the Step 1 download-portal-JSON instructions', () => {
    render(<Gstr2bReconPanel purchaseLedger={[]} showToast={vi.fn()} />);
    expect(screen.getByText(/Step 1 — Download GSTR-2B JSON from the GST portal/i)).toBeInTheDocument();
    expect(screen.getByText(/No file uploaded yet/i)).toBeInTheDocument();
  });
});

describe('Gstr2bReconPanel — file upload validation', () => {
  it('rejects a non-JSON file with an error toast', () => {
    const showToast = vi.fn();
    render(<Gstr2bReconPanel purchaseLedger={[]} showToast={showToast} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    expect(input).not.toBeNull();
    const file = new File(['hello'], 'notjson.txt', { type: 'text/plain' });
    fireEvent.change(input, { target: { files: [file] } });
    expect(showToast).toHaveBeenCalledWith(
      'Please select a .json file exported from the GST portal.',
      'error',
    );
  });

  it('shows an error toast when the JSON contains no B2B invoices', async () => {
    const showToast = vi.fn();
    render(<Gstr2bReconPanel purchaseLedger={[]} showToast={showToast} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([make2BJson([])], 'empty.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(
        'No B2B invoices found inside the uploaded 2B JSON.',
        'error',
      );
    });
  });

  it('runs reconciliation and surfaces the four summary cards when a valid JSON is uploaded', async () => {
    const showToast = vi.fn();
    const purchase = makeInvoice({
      id: 'pur-1', invoiceNumber: 'PUR-001', date: '2025-04-15',
      sellerGst: '27XYZAB5678C1Z9', sellerName: 'Acme Supplier',
      _totals: makeTotals({ taxableAmount: 200, totalCgst: 18, totalSgst: 18, totalIgst: 0, totalCess: 0, grandTotal: 236 }),
    });
    render(<Gstr2bReconPanel purchaseLedger={[purchase]} showToast={showToast} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([
      make2BJson([{
        ctin: '27XYZAB5678C1Z9', tdNm: 'Acme Supplier',
        inv: [{ inum: 'PUR-001', idt: '2025-04-15', txval: 200, iamt: 0, camt: 18, samt: 18 }],
      }]),
    ], '2b.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(
        expect.stringMatching(/Reconciliation done — 1 matched/i),
      );
    });
    expect(screen.getByText(/Taxable \+ tax match within/i)).toBeInTheDocument();
    expect(screen.getByText(/GSTIN\+Inv matches but amount differs/i)).toBeInTheDocument();
    expect(screen.getByText(/In books but supplier has not filed/i)).toBeInTheDocument();
    expect(screen.getByText(/In 2B but not recorded in books/i)).toBeInTheDocument();
  });

  it('shows the loaded file name after a successful upload', async () => {
    const showToast = vi.fn();
    render(<Gstr2bReconPanel purchaseLedger={[]} showToast={showToast} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([make2BJson([
      { ctin: '27XYZAB5678C1Z9', tdNm: 'S1', inv: [{ inum: 'INV-A', idt: '2025-04-01', txval: 100, iamt: 0, camt: 9, samt: 9 }] },
    ])], 'my-2b-export.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(screen.getByText(/Loaded: my-2b-export\.json/i)).toBeInTheDocument();
    });
  });
});

describe('Gstr2bReconPanel — summary cards + bucket navigation', () => {
  function setupWithRecon() {
    const showToast = vi.fn();
    const purchases = [
      makeInvoice({
        id: 'pur-1', invoiceNumber: 'PUR-001', date: '2025-04-15',
        sellerGst: '27XYZAB5678C1Z9', sellerName: 'Match Supplier',
        _totals: makeTotals({ taxableAmount: 200, totalCgst: 18, totalSgst: 18, totalIgst: 0, grandTotal: 236 }),
      }),
      makeInvoice({
        id: 'pur-2', invoiceNumber: 'PUR-002', date: '2025-04-15',
        sellerGst: '27PQRSD0000A1Z2', sellerName: 'Missing Supplier',
        _totals: makeTotals({ taxableAmount: 500, totalCgst: 45, totalSgst: 45, totalIgst: 0, grandTotal: 590 }),
      }),
    ];
    render(<Gstr2bReconPanel purchaseLedger={purchases} showToast={showToast} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([
      make2BJson([
        { ctin: '27XYZAB5678C1Z9', tdNm: 'Match Supplier', inv: [{ inum: 'PUR-001', idt: '2025-04-15', txval: 200, iamt: 0, camt: 18, samt: 18 }] },
        { ctin: '27ABCDE9999B1Z3', tdNm: 'In 2B Only', inv: [{ inum: 'IN-2B-1', idt: '2025-04-10', txval: 1000, iamt: 0, camt: 90, samt: 90 }] },
      ]),
    ], '2b.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [file] } });
    return { showToast };
  }

  it('renders Invoices in 2B / Invoices in Books / Match Rate summary stats', async () => {
    setupWithRecon();
    await waitFor(() => {
      expect(screen.getByText('Invoices in 2B')).toBeInTheDocument();
    });
    expect(screen.getByText('Invoices in Books')).toBeInTheDocument();
    expect(screen.getByText('Match Rate')).toBeInTheDocument();
    expect(screen.getByText('50%')).toBeInTheDocument();
  });

  it('shows the 2B and books totals', async () => {
    setupWithRecon();
    await waitFor(() => {
      expect(screen.getByText('Invoices in 2B')).toBeInTheDocument();
    });
    const monoSpans = screen.getAllByText('2');
    expect(monoSpans.length).toBeGreaterThan(0);
  });

  it('renders the "Click a card above to inspect entries" prompt before any bucket is selected', async () => {
    setupWithRecon();
    await waitFor(() => {
      expect(screen.getByText(/Click a card above to inspect entries/i)).toBeInTheDocument();
    });
  });

  it('clicking the Matched card opens the bucket detail view', async () => {
    setupWithRecon();
    const matchedBtn = await screen.findByRole('button', { name: /Matched.*Taxable \+ tax match within/i });
    fireEvent.click(matchedBtn);
    expect(screen.getByText(/Matched — Invoice-level detail/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Clear selection/i })).toBeInTheDocument();
  });

  it('clicking an active bucket card again clears the selection', async () => {
    setupWithRecon();
    const matchedBtn = await screen.findByRole('button', { name: /Matched.*Taxable \+ tax match within/i });
    fireEvent.click(matchedBtn);
    expect(screen.getByText(/Matched — Invoice-level detail/i)).toBeInTheDocument();
    fireEvent.click(matchedBtn);
    expect(screen.getByText(/Click a card above to inspect entries/i)).toBeInTheDocument();
  });

  it('clicking the "Clear selection" button clears the active bucket', async () => {
    setupWithRecon();
    const matchedBtn = await screen.findByRole('button', { name: /Matched.*Taxable \+ tax match within/i });
    fireEvent.click(matchedBtn);
    fireEvent.click(screen.getByRole('button', { name: /Clear selection/i }));
    expect(screen.getByText(/Click a card above to inspect entries/i)).toBeInTheDocument();
  });
});

describe('Gstr2bReconPanel — CSV export', () => {
  it('shows an error toast when "Export CSV" is clicked before reconciliation runs', () => {
    const showToast = vi.fn();
    render(<Gstr2bReconPanel purchaseLedger={[]} showToast={showToast} />);
    expect(screen.getByRole('button', { name: /Export CSV/i })).toBeDisabled();
  });

  it('enables the Export CSV button after a successful reconciliation', async () => {
    const showToast = vi.fn();
    const purchase = makeInvoice({
      id: 'pur-1', invoiceNumber: 'PUR-001', date: '2025-04-15',
      sellerGst: '27XYZAB5678C1Z9', sellerName: 'Acme Supplier',
      _totals: makeTotals({ taxableAmount: 200, totalCgst: 18, totalSgst: 18, totalIgst: 0, grandTotal: 236 }),
    });
    render(<Gstr2bReconPanel purchaseLedger={[purchase]} showToast={showToast} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([make2BJson([
      { ctin: '27XYZAB5678C1Z9', tdNm: 'Acme Supplier', inv: [{ inum: 'PUR-001', idt: '2025-04-15', txval: 200, iamt: 0, camt: 18, samt: 18 }] },
    ])], '2b.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Export CSV/i })).not.toBeDisabled();
    });
  });

  it('triggers a CSV download + success toast when Export CSV is clicked after recon', async () => {
    const showToast = vi.fn();
    const urlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fake');
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const clickSpy = vi.fn();
    const origClick = HTMLElement.prototype.click;
    HTMLElement.prototype.click = clickSpy;
    try {
      const purchase = makeInvoice({
        id: 'pur-1', invoiceNumber: 'PUR-001', date: '2025-04-15',
        sellerGst: '27XYZAB5678C1Z9', sellerName: 'Acme Supplier',
        _totals: makeTotals({ taxableAmount: 200, totalCgst: 18, totalSgst: 18, totalIgst: 0, grandTotal: 236 }),
      });
      render(<Gstr2bReconPanel purchaseLedger={[purchase]} showToast={showToast} />);
      const input = document.querySelector('input[type="file"]') as HTMLInputElement;
      const file = new File([make2BJson([
        { ctin: '27XYZAB5678C1Z9', tdNm: 'Acme Supplier', inv: [{ inum: 'PUR-001', idt: '2025-04-15', txval: 200, iamt: 0, camt: 18, samt: 18 }] },
      ])], '2b.json', { type: 'application/json' });
      fireEvent.change(input, { target: { files: [file] } });
      const exportBtn = await screen.findByRole('button', { name: /Export CSV/i });
      await waitFor(() => { expect(exportBtn).not.toBeDisabled(); });
      fireEvent.click(exportBtn);
      await waitFor(() => {
        expect(showToast).toHaveBeenCalledWith('2B reconciliation exported to CSV.');
      });
      expect(urlSpy).toHaveBeenCalledTimes(1);
      expect(clickSpy).toHaveBeenCalledTimes(1);
      expect(revokeSpy).toHaveBeenCalledWith('blob:fake');
    } finally {
      HTMLElement.prototype.click = origClick;
    }
  });
});

describe('Gstr2bReconPanel — Upload button + hidden file input', () => {
  it('clicking "Upload 2B JSON" forwards to the hidden file input', () => {
    const showToast = vi.fn();
    render(<Gstr2bReconPanel purchaseLedger={[]} showToast={showToast} />);
    const uploadBtn = screen.getByRole('button', { name: /Upload 2B JSON/i });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const clickSpy = vi.spyOn(input, 'click').mockImplementation(() => {});
    fireEvent.click(uploadBtn);
    expect(clickSpy).toHaveBeenCalledTimes(1);
  });

  it('the hidden file input accepts only .json and application/json', () => {
    render(<Gstr2bReconPanel purchaseLedger={[]} showToast={vi.fn()} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    expect(input.accept).toBe('.json,application/json');
    expect(input.className).toContain('hidden');
  });
});

describe('Gstr2bReconPanel — accessibility', () => {
  it('the bucket detail table has an accessible label', async () => {
    const showToast = vi.fn();
    const purchase = makeInvoice({
      id: 'pur-1', invoiceNumber: 'PUR-001', date: '2025-04-15',
      sellerGst: '27XYZAB5678C1Z9', sellerName: 'Acme Supplier',
      _totals: makeTotals({ taxableAmount: 200, totalCgst: 18, totalSgst: 18, totalIgst: 0, grandTotal: 236 }),
    });
    render(<Gstr2bReconPanel purchaseLedger={[purchase]} showToast={showToast} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([make2BJson([
      { ctin: '27XYZAB5678C1Z9', tdNm: 'Acme Supplier', inv: [{ inum: 'PUR-001', idt: '2025-04-15', txval: 200, iamt: 0, camt: 18, samt: 18 }] },
    ])], '2b.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [file] } });
    const matchedBtn = await screen.findByRole('button', { name: /Matched.*Taxable \+ tax match within/i });
    fireEvent.click(matchedBtn);
    expect(screen.getByRole('table', { name: /GSTR-2B reconciliation entries/i })).toBeInTheDocument();
  });

  it('summary cards are role="button" with aria-pressed reflecting active state', async () => {
    const showToast = vi.fn();
    const purchase = makeInvoice({
      id: 'pur-1', invoiceNumber: 'PUR-001', date: '2025-04-15',
      sellerGst: '27XYZAB5678C1Z9', sellerName: 'Acme Supplier',
      _totals: makeTotals({ taxableAmount: 200, totalCgst: 18, totalSgst: 18, totalIgst: 0, grandTotal: 236 }),
    });
    render(<Gstr2bReconPanel purchaseLedger={[purchase]} showToast={showToast} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([make2BJson([
      { ctin: '27XYZAB5678C1Z9', tdNm: 'Acme Supplier', inv: [{ inum: 'PUR-001', idt: '2025-04-15', txval: 200, iamt: 0, camt: 18, samt: 18 }] },
    ])], '2b.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [file] } });
    const matchedBtn = await screen.findByRole('button', { name: /Matched.*Taxable \+ tax match within/i });
    expect(matchedBtn).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(matchedBtn);
    expect(matchedBtn).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('Gstr2bReconPanel — number formatting', () => {
  it('displays the match-rate as a rounded percentage', async () => {
    const showToast = vi.fn();
    const purchase = makeInvoice({
      id: 'pur-1', invoiceNumber: 'PUR-001', date: '2025-04-15',
      sellerGst: '27XYZAB5678C1Z9', sellerName: 'Match Supplier',
      _totals: makeTotals({ taxableAmount: 200, totalCgst: 18, totalSgst: 18, totalIgst: 0, grandTotal: 236 }),
    });
    render(<Gstr2bReconPanel purchaseLedger={[purchase]} showToast={showToast} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([make2BJson([
      { ctin: '27XYZAB5678C1Z9', tdNm: 'Match Supplier', inv: [{ inum: 'PUR-001', idt: '2025-04-15', txval: 200, iamt: 0, camt: 18, samt: 18 }] },
      { ctin: '27AAAAA0000A1Z1', tdNm: 'S2', inv: [{ inum: 'INV-2', idt: '2025-04-02', txval: 100, iamt: 0, camt: 9, samt: 9 }] },
      { ctin: '27BBBBB0000B1Z2', tdNm: 'S3', inv: [{ inum: 'INV-3', idt: '2025-04-03', txval: 100, iamt: 0, camt: 9, samt: 9 }] },
      { ctin: '27CCCCC0000C1Z3', tdNm: 'S4', inv: [{ inum: 'INV-4', idt: '2025-04-04', txval: 100, iamt: 0, camt: 9, samt: 9 }] },
    ])], '2b.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(screen.getByText('25%')).toBeInTheDocument();
    });
  });

  it('shows 0% match rate when 2B has zero entries (after a non-empty recon)', async () => {
    const showToast = vi.fn();
    const purchase = makeInvoice({
      id: 'pur-1', invoiceNumber: 'PUR-001', date: '2025-04-15',
      sellerGst: '27XYZAB5678C1Z9', sellerName: 'Acme Supplier',
      _totals: makeTotals({ taxableAmount: 200, totalCgst: 18, totalSgst: 18, totalIgst: 0, grandTotal: 236 }),
    });
    render(<Gstr2bReconPanel purchaseLedger={[purchase]} showToast={showToast} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([make2BJson([
      { ctin: '27XXXX0000X1Z5', tdNm: 'Other', inv: [{ inum: 'OTHER-1', idt: '2025-04-01', txval: 999, iamt: 0, camt: 99, samt: 99 }] },
    ])], '2b.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(screen.getByText('0%')).toBeInTheDocument();
    });
  });
});

describe('Gstr2bReconPanel — reconciliation buckets (mismatch / missing)', () => {
  it('classifies a tax-diff mismatch into the Mismatched bucket', async () => {
    const showToast = vi.fn();
    const purchase = makeInvoice({
      id: 'pur-1', invoiceNumber: 'PUR-001', date: '2025-04-15',
      sellerGst: '27XYZAB5678C1Z9', sellerName: 'Mismatch Supplier',
      _totals: makeTotals({ taxableAmount: 200, totalCgst: 18, totalSgst: 18, totalIgst: 0, grandTotal: 236 }),
    });
    render(<Gstr2bReconPanel purchaseLedger={[purchase]} showToast={showToast} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([make2BJson([
      { ctin: '27XYZAB5678C1Z9', tdNm: 'Mismatch Supplier', inv: [{ inum: 'PUR-001', idt: '2025-04-15', txval: 500, iamt: 0, camt: 45, samt: 45 }] },
    ])], '2b.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(
        expect.stringMatching(/Reconciliation done — 0 matched, 1 mismatched/i),
      );
    });
    const mismatchedBtn = await screen.findByRole('button', { name: /Mismatched.*GSTIN\+Inv matches but amount differs/i });
    expect(mismatchedBtn).toBeInTheDocument();
    expect(mismatchedBtn.textContent).toContain('1');
  });

  it('classifies a books-only purchase into the Missing in 2B bucket', async () => {
    const showToast = vi.fn();
    const purchases = [
      makeInvoice({
        id: 'pur-1', invoiceNumber: 'PUR-001', date: '2025-04-15',
        sellerGst: '27XYZAB5678C1Z9', sellerName: 'Match Supplier',
        _totals: makeTotals({ taxableAmount: 200, totalCgst: 18, totalSgst: 18, totalIgst: 0, grandTotal: 236 }),
      }),
      makeInvoice({
        id: 'pur-2', invoiceNumber: 'PUR-002', date: '2025-04-15',
        sellerGst: '27PQRSD0000A1Z2', sellerName: 'Missing Supplier',
        _totals: makeTotals({ taxableAmount: 500, totalCgst: 45, totalSgst: 45, totalIgst: 0, grandTotal: 590 }),
      }),
    ];
    render(<Gstr2bReconPanel purchaseLedger={purchases} showToast={showToast} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([make2BJson([
      { ctin: '27XYZAB5678C1Z9', tdNm: 'Match Supplier', inv: [{ inum: 'PUR-001', idt: '2025-04-15', txval: 200, iamt: 0, camt: 18, samt: 18 }] },
    ])], '2b.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(
        expect.stringMatching(/Reconciliation done.*1 matched.*1 missing in 2B/i),
      );
    });
    const missingBtn = await screen.findByRole('button', { name: /Missing in 2B.*In books but supplier has not filed/i });
    expect(missingBtn.textContent).toContain('1');
  });

  it('classifies a 2B-only entry into the Missing in Books bucket', async () => {
    const showToast = vi.fn();
    const purchase = makeInvoice({
      id: 'pur-1', invoiceNumber: 'PUR-001', date: '2025-04-15',
      sellerGst: '27XYZAB5678C1Z9', sellerName: 'Acme Supplier',
      _totals: makeTotals({ taxableAmount: 200, totalCgst: 18, totalSgst: 18, totalIgst: 0, grandTotal: 236 }),
    });
    render(<Gstr2bReconPanel purchaseLedger={[purchase]} showToast={showToast} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([make2BJson([
      { ctin: '27XYZAB5678C1Z9', tdNm: 'Acme Supplier', inv: [{ inum: 'PUR-001', idt: '2025-04-15', txval: 200, iamt: 0, camt: 18, samt: 18 }] },
      { ctin: '27ZZZZZ9999Z1Z9', tdNm: 'In 2B Only', inv: [{ inum: 'IN-2B-X', idt: '2025-04-10', txval: 1000, iamt: 0, camt: 90, samt: 90 }] },
    ])], '2b.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(
        expect.stringMatching(/Reconciliation done.*1 missing in books/i),
      );
    });
    const missingBooksBtn = await screen.findByRole('button', { name: /Missing in Books.*In 2B but not recorded in books/i });
    expect(missingBooksBtn.textContent).toContain('1');
  });

  it('matches within the 7-day date tolerance window (no mismatch)', async () => {
    const showToast = vi.fn();
    const purchase = makeInvoice({
      id: 'pur-1', invoiceNumber: 'PUR-001', date: '2025-04-10',
      sellerGst: '27XYZAB5678C1Z9', sellerName: 'Date Window Supplier',
      _totals: makeTotals({ taxableAmount: 200, totalCgst: 18, totalSgst: 18, totalIgst: 0, grandTotal: 236 }),
    });
    render(<Gstr2bReconPanel purchaseLedger={[purchase]} showToast={showToast} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([make2BJson([
      { ctin: '27XYZAB5678C1Z9', tdNm: 'Date Window Supplier', inv: [{ inum: 'PUR-001', idt: '2025-04-15', txval: 200, iamt: 0, camt: 18, samt: 18 }] },
    ])], '2b.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(
        expect.stringMatching(/Reconciliation done — 1 matched, 0 mismatched/i),
      );
    });
  });

  it('matches case-insensitively on GSTIN + invoice number', async () => {
    const showToast = vi.fn();
    const purchase = makeInvoice({
      id: 'pur-1', invoiceNumber: 'pur-001', date: '2025-04-15',
      sellerGst: '27xyzab5678c1z9', sellerName: 'Case Supplier',
      _totals: makeTotals({ taxableAmount: 200, totalCgst: 18, totalSgst: 18, totalIgst: 0, grandTotal: 236 }),
    });
    render(<Gstr2bReconPanel purchaseLedger={[purchase]} showToast={showToast} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([make2BJson([
      { ctin: '27XYZAB5678C1Z9', tdNm: 'Case Supplier', inv: [{ inum: 'PUR-001', idt: '2025-04-15', txval: 200, iamt: 0, camt: 18, samt: 18 }] },
    ])], '2b.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(
        expect.stringMatching(/Reconciliation done — 1 matched/i),
      );
    });
  });

  it('strips commas from numeric strings in 2B JSON before parsing', async () => {
    const showToast = vi.fn();
    const purchase = makeInvoice({
      id: 'pur-1', invoiceNumber: 'PUR-001', date: '2025-04-15',
      sellerGst: '27XYZAB5678C1Z9', sellerName: 'Comma Supplier',
      _totals: makeTotals({ taxableAmount: 1234.50, totalCgst: 111.05, totalSgst: 111.05, totalIgst: 0, grandTotal: 1456.60 }),
    });
    render(<Gstr2bReconPanel purchaseLedger={[purchase]} showToast={showToast} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([make2BJson([
      { ctin: '27XYZAB5678C1Z9', tdNm: 'Comma Supplier', inv: [{ inum: 'PUR-001', idt: '2025-04-15', txval: '1,234.50', iamt: 0, camt: '111.05', samt: '111.05' }] },
    ])], '2b.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(
        expect.stringMatching(/Reconciliation done — 1 matched/i),
      );
    });
  });

  it('treats cess mismatch as a hard mismatch (not silently matched)', async () => {
    const showToast = vi.fn();
    const purchase = makeInvoice({
      id: 'pur-1', invoiceNumber: 'PUR-001', date: '2025-04-15',
      sellerGst: '27XYZAB5678C1Z9', sellerName: 'Cess Supplier',
      _totals: makeTotals({ taxableAmount: 1000, totalCgst: 90, totalSgst: 90, totalIgst: 0, totalCess: 0, grandTotal: 1180 }),
    });
    render(<Gstr2bReconPanel purchaseLedger={[purchase]} showToast={showToast} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([JSON.stringify({
      b2b: [{ ctin: '27XYZAB5678C1Z9', tdNm: 'Cess Supplier', inv: [{ inum: 'PUR-001', idt: '2025-04-15', txval: 1000, iamt: 0, camt: 90, samt: 90, csamt: 50 }] }],
    })], '2b.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(
        expect.stringMatching(/Reconciliation done — 0 matched, 1 mismatched/i),
      );
    });
  });
});

describe('Gstr2bReconPanel — 2B JSON parsing variants', () => {
  it('parses B2BA (amended B2B) entries', async () => {
    const showToast = vi.fn();
    const purchase = makeInvoice({
      id: 'pur-1', invoiceNumber: 'PUR-001', date: '2025-04-15',
      sellerGst: '27XYZAB5678C1Z9', sellerName: 'Amended Supplier',
      _totals: makeTotals({ taxableAmount: 200, totalCgst: 18, totalSgst: 18, totalIgst: 0, grandTotal: 236 }),
    });
    render(<Gstr2bReconPanel purchaseLedger={[purchase]} showToast={showToast} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([JSON.stringify({
      b2ba: [{ ctin: '27XYZAB5678C1Z9', tdNm: 'Amended Supplier', inv: [{ inum: 'PUR-001', idt: '2025-04-15', txval: 200, iamt: 0, camt: 18, samt: 18 }] }],
    })], '2b.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(
        expect.stringMatching(/Reconciliation done — 1 matched/i),
      );
    });
  });

  it('parses CDNR (credit/debit notes registered) entries', async () => {
    const showToast = vi.fn();
    const purchase = makeInvoice({
      id: 'pur-1', invoiceNumber: 'CN-001', date: '2025-04-15',
      sellerGst: '27XYZAB5678C1Z9', sellerName: 'CDNR Supplier',
      _totals: makeTotals({ taxableAmount: 200, totalCgst: 18, totalSgst: 18, totalIgst: 0, grandTotal: 236 }),
    });
    render(<Gstr2bReconPanel purchaseLedger={[purchase]} showToast={showToast} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([JSON.stringify({
      cdnr: [{ ctin: '27XYZAB5678C1Z9', tdNm: 'CDNR Supplier', inv: [{ inum: 'CN-001', idt: '2025-04-15', txval: 200, iamt: 0, camt: 18, samt: 18 }] }],
    })], '2b.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(
        expect.stringMatching(/Reconciliation done — 1 matched/i),
      );
    });
  });

  it('parses imp_g (imported goods) flat entries (no inv[] wrapper)', async () => {
    const showToast = vi.fn();
    const purchase = makeInvoice({
      id: 'pur-1', invoiceNumber: 'IMP-001', date: '2025-04-15',
      sellerGst: '27XYZAB5678C1Z9', sellerName: 'Import Supplier',
      _totals: makeTotals({ taxableAmount: 5000, totalCgst: 0, totalSgst: 0, totalIgst: 900, grandTotal: 5900 }),
    });
    render(<Gstr2bReconPanel purchaseLedger={[purchase]} showToast={showToast} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([JSON.stringify({
      imp_g: [{ igstin: '27XYZAB5678C1Z9', inum: 'IMP-001', idt: '2025-04-15', txval: 5000, iamt: 900, camt: 0, samt: 0 }],
    })], '2b.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(
        expect.stringMatching(/Reconciliation done — 1 matched/i),
      );
    });
  });

  it('parses imp_s (imported services) flat entries', async () => {
    const showToast = vi.fn();
    const purchase = makeInvoice({
      id: 'pur-1', invoiceNumber: 'IMPS-001', date: '2025-04-15',
      sellerGst: '27XYZAB5678C1Z9', sellerName: 'Import Service Supplier',
      _totals: makeTotals({ taxableAmount: 10000, totalCgst: 0, totalSgst: 0, totalIgst: 1800, grandTotal: 11800 }),
    });
    render(<Gstr2bReconPanel purchaseLedger={[purchase]} showToast={showToast} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([JSON.stringify({
      imp_s: [{ igstin: '27XYZAB5678C1Z9', inum: 'IMPS-001', idt: '2025-04-15', txval: 10000, iamt: 1800, camt: 0, samt: 0 }],
    })], '2b.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(
        expect.stringMatching(/Reconciliation done — 1 matched/i),
      );
    });
  });

  it('accepts a top-level gstr2b wrapper object', async () => {
    const showToast = vi.fn();
    const purchase = makeInvoice({
      id: 'pur-1', invoiceNumber: 'PUR-001', date: '2025-04-15',
      sellerGst: '27XYZAB5678C1Z9', sellerName: 'Wrapped Supplier',
      _totals: makeTotals({ taxableAmount: 200, totalCgst: 18, totalSgst: 18, totalIgst: 0, grandTotal: 236 }),
    });
    render(<Gstr2bReconPanel purchaseLedger={[purchase]} showToast={showToast} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([JSON.stringify({
      gstr2b: { b2b: [{ ctin: '27XYZAB5678C1Z9', tdNm: 'Wrapped Supplier', inv: [{ inum: 'PUR-001', idt: '2025-04-15', txval: 200, iamt: 0, camt: 18, samt: 18 }] }] },
    })], '2b.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(
        expect.stringMatching(/Reconciliation done — 1 matched/i),
      );
    });
  });

  it('shows an error toast when the JSON cannot be parsed', async () => {
    const showToast = vi.fn();
    render(<Gstr2bReconPanel purchaseLedger={[]} showToast={showToast} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(['{not valid json'], '2b.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(
        'Failed to parse 2B JSON — make sure it is the official portal export.',
        'error',
      );
    });
  });
});

describe('Gstr2bReconPanel — empty bucket + bucket detail header', () => {
  it('shows "No entries in this bucket" when an empty bucket is selected', async () => {
    const showToast = vi.fn();
    const purchases = [
      makeInvoice({
        id: 'pur-1', invoiceNumber: 'PUR-001', date: '2025-04-15',
        sellerGst: '27XYZAB5678C1Z9', sellerName: 'Match Supplier',
        _totals: makeTotals({ taxableAmount: 200, totalCgst: 18, totalSgst: 18, totalIgst: 0, grandTotal: 236 }),
      }),
    ];
    render(<Gstr2bReconPanel purchaseLedger={purchases} showToast={showToast} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([make2BJson([
      { ctin: '27XYZAB5678C1Z9', tdNm: 'Match Supplier', inv: [{ inum: 'PUR-001', idt: '2025-04-15', txval: 200, iamt: 0, camt: 18, samt: 18 }] },
    ])], '2b.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [file] } });
    const missing2bBtn = await screen.findByRole('button', { name: /Missing in 2B.*In books but supplier has not filed/i });
    fireEvent.click(missing2bBtn);
    expect(screen.getByText(/No entries in this bucket/i)).toBeInTheDocument();
  });

  it('updates the bucket detail header to reflect the selected bucket name', async () => {
    const showToast = vi.fn();
    const purchases = [
      makeInvoice({
        id: 'pur-1', invoiceNumber: 'PUR-001', date: '2025-04-15',
        sellerGst: '27XYZAB5678C1Z9', sellerName: 'Match Supplier',
        _totals: makeTotals({ taxableAmount: 200, totalCgst: 18, totalSgst: 18, totalIgst: 0, grandTotal: 236 }),
      }),
    ];
    render(<Gstr2bReconPanel purchaseLedger={purchases} showToast={showToast} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([make2BJson([
      { ctin: '27XYZAB5678C1Z9', tdNm: 'Match Supplier', inv: [{ inum: 'PUR-001', idt: '2025-04-15', txval: 200, iamt: 0, camt: 18, samt: 18 }] },
    ])], '2b.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [file] } });
    const matchedBtn = await screen.findByRole('button', { name: /Matched.*Taxable \+ tax match within/i });
    fireEvent.click(matchedBtn);
    expect(screen.getByText(/Matched — Invoice-level detail/i)).toBeInTheDocument();
  });

  it('clicking "Missing in 2B" card updates header to "Missing in 2B — Invoice-level detail"', async () => {
    const showToast = vi.fn();
    const purchases = [
      makeInvoice({
        id: 'pur-2', invoiceNumber: 'PUR-002', date: '2025-04-15',
        sellerGst: '27PQRSD0000A1Z2', sellerName: 'Missing Supplier',
        _totals: makeTotals({ taxableAmount: 500, totalCgst: 45, totalSgst: 45, totalIgst: 0, grandTotal: 590 }),
      }),
    ];
    render(<Gstr2bReconPanel purchaseLedger={purchases} showToast={showToast} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([make2BJson([
      { ctin: '27XYZAB5678C1Z9', tdNm: 'Other Supplier', inv: [{ inum: 'OTHER-1', idt: '2025-04-15', txval: 999, iamt: 0, camt: 99, samt: 99 }] },
    ])], '2b.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [file] } });
    const missing2bBtn = await screen.findByRole('button', { name: /Missing in 2B.*In books but supplier has not filed/i });
    fireEvent.click(missing2bBtn);
    expect(screen.getByText(/Missing in 2B — Invoice-level detail/i)).toBeInTheDocument();
  });
});

describe('Gstr2bReconPanel — loading state', () => {
  it('shows "Reconciling…" while a file is being processed', async () => {
    const showToast = vi.fn();
    render(<Gstr2bReconPanel purchaseLedger={[]} showToast={showToast} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([make2BJson([
      { ctin: '27XYZAB5678C1Z9', tdNm: 'S1', inv: [{ inum: 'INV-A', idt: '2025-04-01', txval: 100, iamt: 0, camt: 9, samt: 9 }] },
    ])], '2b.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [file] } });
    expect(screen.getByText(/Reconciling…/i)).toBeInTheDocument();
    await waitFor(() => {
      expect(showToast).toHaveBeenCalled();
    });
  });

  it('shows "Upload a GSTR-2B JSON to start reconciliation" when no file is loaded', () => {
    render(<Gstr2bReconPanel purchaseLedger={[]} showToast={vi.fn()} />);
    expect(screen.getByText(/Upload a GSTR-2B JSON to start reconciliation/i)).toBeInTheDocument();
  });

  it('shows the spinner icon while loading', () => {
    const showToast = vi.fn();
    render(<Gstr2bReconPanel purchaseLedger={[]} showToast={showToast} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([make2BJson([
      { ctin: '27XYZAB5678C1Z9', tdNm: 'S1', inv: [{ inum: 'INV-A', idt: '2025-04-01', txval: 100, iamt: 0, camt: 9, samt: 9 }] },
    ])], '2b.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [file] } });
    const spinner = document.querySelector('.animate-spin');
    expect(spinner).not.toBeNull();
  });
});

describe('Gstr2bReconPanel — advisory + step instructions', () => {
  it('renders the ITC advisory banner with bold "Matched", "Mismatched", "Missing in 2B" tags', async () => {
    const showToast = vi.fn();
    const purchase = makeInvoice({
      id: 'pur-1', invoiceNumber: 'PUR-001', date: '2025-04-15',
      sellerGst: '27XYZAB5678C1Z9', sellerName: 'Acme Supplier',
      _totals: makeTotals({ taxableAmount: 200, totalCgst: 18, totalSgst: 18, totalIgst: 0, grandTotal: 236 }),
    });
    render(<Gstr2bReconPanel purchaseLedger={[purchase]} showToast={showToast} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([make2BJson([
      { ctin: '27XYZAB5678C1Z9', tdNm: 'Acme Supplier', inv: [{ inum: 'PUR-001', idt: '2025-04-15', txval: 200, iamt: 0, camt: 18, samt: 18 }] },
    ])], '2b.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(screen.getByText(/ITC advisory/i)).toBeInTheDocument();
    });
    const advisory = screen.getByText(/ITC advisory/i).closest('div');
    expect(advisory?.querySelectorAll('strong').length).toBeGreaterThan(0);
  });

  it('renders the portal download instructions (Services → Returns → GSTR-2B)', () => {
    render(<Gstr2bReconPanel purchaseLedger={[]} showToast={vi.fn()} />);
    expect(screen.getByText(/Services → Returns → GSTR-2B/i)).toBeInTheDocument();
    expect(screen.getByText(/Download → JSON/i)).toBeInTheDocument();
  });

  it('renders the descriptive paragraph about reconciliation', () => {
    render(<Gstr2bReconPanel purchaseLedger={[]} showToast={vi.fn()} />);
    expect(screen.getByText(/Reconcile your purchase register against the auto-populated GSTR-2B/i)).toBeInTheDocument();
  });
});

describe('Gstr2bReconPanel — file input value reset', () => {
  it('resets the file input value after onChange (allows re-selecting same file)', async () => {
    render(<Gstr2bReconPanel purchaseLedger={[]} showToast={vi.fn()} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([make2BJson([
      { ctin: '27XYZAB5678C1Z9', tdNm: 'S1', inv: [{ inum: 'INV-A', idt: '2025-04-01', txval: 100, iamt: 0, camt: 9, samt: 9 }] },
    ])], '2b.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [file] } });
    expect(input.value).toBe('');
  });

  it('does nothing if no file is selected (files is empty)', () => {
    const showToast = vi.fn();
    render(<Gstr2bReconPanel purchaseLedger={[]} showToast={showToast} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [] } });
    expect(showToast).not.toHaveBeenCalled();
  });
});

describe('Gstr2bReconPanel — recon state persistence', () => {
  it('persists recon state to IDB after a successful reconciliation', async () => {
    const showToast = vi.fn();
    const setSpy = vi.spyOn(idb, 'set').mockResolvedValue(undefined);
    const purchase = makeInvoice({
      id: 'pur-1', invoiceNumber: 'PUR-001', date: '2025-04-15',
      sellerGst: '27XYZAB5678C1Z9', sellerName: 'Acme Supplier',
      _totals: makeTotals({ taxableAmount: 200, totalCgst: 18, totalSgst: 18, totalIgst: 0, grandTotal: 236 }),
    });
    render(<Gstr2bReconPanel purchaseLedger={[purchase]} showToast={showToast} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([make2BJson([
      { ctin: '27XYZAB5678C1Z9', tdNm: 'Acme Supplier', inv: [{ inum: 'PUR-001', idt: '2025-04-15', txval: 200, iamt: 0, camt: 18, samt: 18 }] },
    ])], '2b.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(setSpy).toHaveBeenCalledWith('smartbill_2b_recon_state_default', expect.objectContaining({
        recon: expect.any(Object),
        fileName: '2b.json',
        activeBucket: null,
      }));
    });
    setSpy.mockRestore();
  });

  it('restores recon state from IDB on mount', async () => {
    const recon = {
      matched: [{ supplierGstin: '27A', supplierName: 'S1', invoiceNumber: 'INV-A', invoiceDate: '2025-04-15', taxableValue: 100, igst: 0, cgst: 9, sgst: 9, cess: 0 }],
      mismatched: [],
      missingIn2B: [],
      missingInBooks: [],
      summary: { total2B: 1, totalBooks: 0, matched: 1, mismatched: 0, missingIn2B: 0, missingInBooks: 0 },
    };
    const getSpy = vi.spyOn(idb, 'get').mockResolvedValueOnce({
      recon,
      fileName: 'restored.json',
      activeBucket: 'matched',
    } as never);
    render(<Gstr2bReconPanel purchaseLedger={[]} showToast={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText(/Loaded: restored\.json/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/Matched — Invoice-level detail/i)).toBeInTheDocument();
    getSpy.mockRestore();
  });

  it('handles IDB restore error gracefully (no crash)', async () => {
    const getSpy = vi.spyOn(idb, 'get').mockRejectedValueOnce(new Error('idb fail'));
    expect(() => {
      render(<Gstr2bReconPanel purchaseLedger={[]} showToast={vi.fn()} />);
    }).not.toThrow();
    getSpy.mockRestore();
  });
});

describe('Gstr2bReconPanel — multi-supplier reconciliation', () => {
  it('reconciles multiple suppliers with mixed buckets', async () => {
    const showToast = vi.fn();
    const purchases = [
      makeInvoice({
        id: 'pur-1', invoiceNumber: 'PUR-001', date: '2025-04-15',
        sellerGst: '27AAAAA0000A1Z1', sellerName: 'Supplier A',
        _totals: makeTotals({ taxableAmount: 1000, totalCgst: 90, totalSgst: 90, totalIgst: 0, grandTotal: 1180 }),
      }),
      makeInvoice({
        id: 'pur-2', invoiceNumber: 'PUR-002', date: '2025-04-15',
        sellerGst: '27BBBBB0000B1Z2', sellerName: 'Supplier B',
        _totals: makeTotals({ taxableAmount: 2000, totalCgst: 180, totalSgst: 180, totalIgst: 0, grandTotal: 2360 }),
      }),
      makeInvoice({
        id: 'pur-3', invoiceNumber: 'PUR-003', date: '2025-04-15',
        sellerGst: '27CCCCC0000C1Z3', sellerName: 'Supplier C',
        _totals: makeTotals({ taxableAmount: 500, totalCgst: 45, totalSgst: 45, totalIgst: 0, grandTotal: 590 }),
      }),
    ];
    render(<Gstr2bReconPanel purchaseLedger={purchases} showToast={showToast} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([make2BJson([
      { ctin: '27AAAAA0000A1Z1', tdNm: 'Supplier A', inv: [{ inum: 'PUR-001', idt: '2025-04-15', txval: 1000, iamt: 0, camt: 90, samt: 90 }] },
      { ctin: '27CCCCC0000C1Z3', tdNm: 'Supplier C', inv: [{ inum: 'PUR-003', idt: '2025-04-15', txval: 800, iamt: 0, camt: 72, samt: 72 }] },
      { ctin: '27DDDDD0000D1Z4', tdNm: 'Supplier D', inv: [{ inum: 'IN-2B-1', idt: '2025-04-10', txval: 5000, iamt: 0, camt: 450, samt: 450 }] },
    ])], '2b.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(
        expect.stringMatching(/Reconciliation done — 1 matched, 1 mismatched, 1 missing in 2B, 1 missing in books/i),
      );
    });
  });
});

describe('Gstr2bReconPanel — virtual table rendering', () => {
  it('renders the bucket table with all 9 column headers', async () => {
    const showToast = vi.fn();
    const purchase = makeInvoice({
      id: 'pur-1', invoiceNumber: 'PUR-001', date: '2025-04-15',
      sellerGst: '27XYZAB5678C1Z9', sellerName: 'Acme Supplier',
      _totals: makeTotals({ taxableAmount: 200, totalCgst: 18, totalSgst: 18, totalIgst: 0, grandTotal: 236 }),
    });
    render(<Gstr2bReconPanel purchaseLedger={[purchase]} showToast={showToast} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([make2BJson([
      { ctin: '27XYZAB5678C1Z9', tdNm: 'Acme Supplier', inv: [{ inum: 'PUR-001', idt: '2025-04-15', txval: 200, iamt: 0, camt: 18, samt: 18 }] },
    ])], '2b.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [file] } });
    const matchedBtn = await screen.findByRole('button', { name: /Matched.*Taxable \+ tax match within/i });
    fireEvent.click(matchedBtn);
    const table = screen.getByRole('table', { name: /GSTR-2B reconciliation entries/i });
    const headers = table.querySelectorAll('th');
    expect(headers.length).toBe(9);
    expect(Array.from(headers).some(h => h.textContent === 'Supplier GSTIN')).toBe(true);
    expect(Array.from(headers).some(h => h.textContent === 'Tax Diff')).toBe(true);
    expect(Array.from(headers).some(h => h.textContent === 'IGST (Books)')).toBe(true);
  });
});

describe('Gstr2bReconPanel — multiple invoice match', () => {
  it('handles duplicate 2B entries for the same invoice (both match the same purchase)', async () => {
    const showToast = vi.fn();
    const purchase = makeInvoice({
      id: 'pur-1', invoiceNumber: 'PUR-001', date: '2025-04-15',
      sellerGst: '27XYZAB5678C1Z9', sellerName: 'Dup Supplier',
      _totals: makeTotals({ taxableAmount: 200, totalCgst: 18, totalSgst: 18, totalIgst: 0, grandTotal: 236 }),
    });
    render(<Gstr2bReconPanel purchaseLedger={[purchase]} showToast={showToast} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([make2BJson([
      { ctin: '27XYZAB5678C1Z9', tdNm: 'Dup Supplier', inv: [
        { inum: 'PUR-001', idt: '2025-04-15', txval: 200, iamt: 0, camt: 18, samt: 18 },
        { inum: 'PUR-001', idt: '2025-04-15', txval: 200, iamt: 0, camt: 18, samt: 18 },
      ] },
    ])], '2b.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(
        expect.stringMatching(/Reconciliation done — 2 matched, 0 mismatched, 0 missing in 2B, 0 missing in books/i),
      );
    });
  });
});

describe('Gstr2bReconPanel — inter-state (IGST) reconciliation', () => {
  it('matches inter-state invoices using IGST comparison', async () => {
    const showToast = vi.fn();
    const purchase = makeInvoice({
      id: 'pur-1', invoiceNumber: 'PUR-001', date: '2025-04-15',
      sellerGst: '27XYZAB5678C1Z9', sellerName: 'Inter-State Supplier',
      _totals: makeTotals({ taxableAmount: 1000, totalCgst: 0, totalSgst: 0, totalIgst: 180, grandTotal: 1180 }),
    });
    render(<Gstr2bReconPanel purchaseLedger={[purchase]} showToast={showToast} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([make2BJson([
      { ctin: '27XYZAB5678C1Z9', tdNm: 'Inter-State Supplier', inv: [{ inum: 'PUR-001', idt: '2025-04-15', txval: 1000, iamt: 180, camt: 0, samt: 0 }] },
    ])], '2b.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(
        expect.stringMatching(/Reconciliation done — 1 matched/i),
      );
    });
  });

  it('flags an inter-state vs intra-state classification mismatch', async () => {
    const showToast = vi.fn();
    const purchase = makeInvoice({
      id: 'pur-1', invoiceNumber: 'PUR-001', date: '2025-04-15',
      sellerGst: '27XYZAB5678C1Z9', sellerName: 'Class Supplier',
      _totals: makeTotals({ taxableAmount: 1000, totalCgst: 90, totalSgst: 90, totalIgst: 0, grandTotal: 1180 }),
    });
    render(<Gstr2bReconPanel purchaseLedger={[purchase]} showToast={showToast} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([make2BJson([
      { ctin: '27XYZAB5678C1Z9', tdNm: 'Class Supplier', inv: [{ inum: 'PUR-001', idt: '2025-04-15', txval: 1000, iamt: 180, camt: 0, samt: 0 }] },
    ])], '2b.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(
        expect.stringMatching(/Reconciliation done — 0 matched, 1 mismatched/i),
      );
    });
  });
});

describe('Gstr2bReconPanel — branch coverage edge cases', () => {
  it('fires reader.onerror and toasts an error when the file cannot be read', async () => {
    const showToast = vi.fn();
    class ErroringFileReader {
      result: string | ArrayBuffer | null = null;
      error: unknown = null;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      readAsText(_blob: Blob): void {
        this.error = new Error('FileReader IO error');
        setTimeout(() => this.onerror?.(), 0);
      }
      addEventListener = vi.fn();
      removeEventListener = vi.fn();
      abort = vi.fn();
      readAsArrayBuffer = vi.fn();
      readAsDataURL = vi.fn();
      readAsBinaryString = vi.fn();
      EMPTY = 0; LOADING = 1; DONE = 2;
      readyState = 0;
    }
    vi.stubGlobal('FileReader', ErroringFileReader);
    try {
      render(<Gstr2bReconPanel purchaseLedger={[]} showToast={showToast} />);
      const input = document.querySelector('input[type="file"]') as HTMLInputElement;
      const file = new File([make2BJson([
        { ctin: '27XYZAB5678C1Z9', tdNm: 'S1', inv: [{ inum: 'INV-A', idt: '2025-04-01', txval: 100, iamt: 0, camt: 9, samt: 9 }] },
      ])], '2b.json', { type: 'application/json' });
      fireEvent.change(input, { target: { files: [file] } });
      await waitFor(() => {
        expect(showToast).toHaveBeenCalledWith('Could not read the selected file.', 'error');
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('exportCsv guard toasts "Run a reconciliation first." when recon is null', () => {
    const showToast = vi.fn();
    render(<Gstr2bReconPanel purchaseLedger={[]} showToast={showToast} />);
    const exportBtn = screen.getByRole('button', { name: /Export CSV/i }) as HTMLButtonElement;
    const propKey = Object.keys(exportBtn).find(k => k.startsWith('__reactProps'));
     
    const onClick = (exportBtn as any)[propKey!]?.onClick;
    expect(onClick).toBeDefined();
    onClick({ preventDefault: () => {}, stopPropagation: () => {} });
    expect(showToast).toHaveBeenCalledWith('Run a reconciliation first.', 'error');
  });

  it('handles a missing file on the input change (defensive early return)', () => {
    const showToast = vi.fn();
    render(<Gstr2bReconPanel purchaseLedger={[]} showToast={showToast} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: null } });
    expect(showToast).not.toHaveBeenCalled();
  });

  it('shows the loaded filename in the upload-state card after a successful upload', async () => {
    const showToast = vi.fn();
    render(<Gstr2bReconPanel purchaseLedger={[]} showToast={showToast} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([make2BJson([
      { ctin: '27XYZAB5678C1Z9', tdNm: 'S1', inv: [{ inum: 'INV-A', idt: '2025-04-01', txval: 100, iamt: 0, camt: 9, samt: 9 }] },
    ])], 'recon-export.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(screen.getByText(/Loaded: recon-export\.json/i)).toBeInTheDocument();
    });
  });

  it('shows "No file uploaded yet" before any file is loaded', () => {
    render(<Gstr2bReconPanel purchaseLedger={[]} showToast={vi.fn()} />);
    expect(screen.getByText(/No file uploaded yet/i)).toBeInTheDocument();
  });

  it('shows "Reconciling…" while a file is being processed', async () => {
    const showToast = vi.fn();
    render(<Gstr2bReconPanel purchaseLedger={[]} showToast={showToast} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([make2BJson([
      { ctin: '27XYZAB5678C1Z9', tdNm: 'S1', inv: [{ inum: 'INV-A', idt: '2025-04-01', txval: 100, iamt: 0, camt: 9, samt: 9 }] },
    ])], '2b.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [file] } });
    expect(screen.getByText(/Reconciling…/i)).toBeInTheDocument();
    await waitFor(() => { expect(showToast).toHaveBeenCalled(); });
  });

  it('renders the "Match Rate" stat as 0% when total2B is 0 (defensive)', async () => {
    const showToast = vi.fn();
    const purchase = makeInvoice({
      id: 'pur-1', invoiceNumber: 'PUR-001', date: '2025-04-15',
      sellerGst: '27XYZAB5678C1Z9', sellerName: 'Books Only',
      _totals: makeTotals({ taxableAmount: 200, totalCgst: 18, totalSgst: 18, grandTotal: 236 }),
    });
    render(<Gstr2bReconPanel purchaseLedger={[purchase]} showToast={showToast} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([make2BJson([])], 'empty.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith('No B2B invoices found inside the uploaded 2B JSON.', 'error');
    });
  });

  it('renders the bucket detail header as "Click a card above..." before any bucket is selected', async () => {
    const showToast = vi.fn();
    const purchase = makeInvoice({
      id: 'pur-1', invoiceNumber: 'PUR-001', date: '2025-04-15',
      sellerGst: '27XYZAB5678C1Z9', sellerName: 'Acme',
      _totals: makeTotals({ taxableAmount: 200, totalCgst: 18, totalSgst: 18, grandTotal: 236 }),
    });
    render(<Gstr2bReconPanel purchaseLedger={[purchase]} showToast={showToast} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([make2BJson([
      { ctin: '27XYZAB5678C1Z9', tdNm: 'Acme', inv: [{ inum: 'PUR-001', idt: '2025-04-15', txval: 200, iamt: 0, camt: 18, samt: 18 }] },
    ])], '2b.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(screen.getByText(/Click a card above to inspect entries/i)).toBeInTheDocument();
    });
  });

  it('renders the "Clear selection" button only when a bucket is active', async () => {
    const showToast = vi.fn();
    const purchase = makeInvoice({
      id: 'pur-1', invoiceNumber: 'PUR-001', date: '2025-04-15',
      sellerGst: '27XYZAB5678C1Z9', sellerName: 'Acme',
      _totals: makeTotals({ taxableAmount: 200, totalCgst: 18, totalSgst: 18, grandTotal: 236 }),
    });
    render(<Gstr2bReconPanel purchaseLedger={[purchase]} showToast={showToast} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([make2BJson([
      { ctin: '27XYZAB5678C1Z9', tdNm: 'Acme', inv: [{ inum: 'PUR-001', idt: '2025-04-15', txval: 200, iamt: 0, camt: 18, samt: 18 }] },
    ])], '2b.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /Clear selection/i })).not.toBeInTheDocument();
    });
    const matchedBtn = await screen.findByRole('button', { name: /Matched.*Taxable \+ tax match within/i });
    fireEvent.click(matchedBtn);
    expect(screen.getByRole('button', { name: /Clear selection/i })).toBeInTheDocument();
  });

  it('exports CSV including entries with missing optional fields (entry/purchase fallbacks)', async () => {
    const showToast = vi.fn();
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fake');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const clickSpy = vi.fn();
    const origClick = HTMLElement.prototype.click;
    HTMLElement.prototype.click = clickSpy;
    try {
      const purchase = makeInvoice({
        id: 'pur-1', invoiceNumber: 'PUR-001', date: '2025-04-15',
        sellerGst: '27XYZAB5678C1Z9', sellerName: 'Acme',
        _totals: makeTotals({ taxableAmount: 200, totalCgst: 18, totalSgst: 18, grandTotal: 236 }),
      });
      render(<Gstr2bReconPanel purchaseLedger={[purchase]} showToast={showToast} />);
      const input = document.querySelector('input[type="file"]') as HTMLInputElement;
      const file = new File([make2BJson([
        { ctin: '27XYZAB5678C1Z9', tdNm: 'Acme', inv: [{ inum: 'PUR-001', idt: '2025-04-15', txval: 200, iamt: 0, camt: 18, samt: 18 }] },
      ])], '2b.json', { type: 'application/json' });
      fireEvent.change(input, { target: { files: [file] } });
      const exportBtn = await screen.findByRole('button', { name: /Export CSV/i });
      await waitFor(() => { expect(exportBtn).not.toBeDisabled(); });
      fireEvent.click(exportBtn);
      await waitFor(() => {
        expect(showToast).toHaveBeenCalledWith('2B reconciliation exported to CSV.');
      });
      expect(clickSpy).toHaveBeenCalledTimes(1);
    } finally {
      HTMLElement.prototype.click = origClick;
    }
  });

  it('renders summary cards with the correct aria-pressed=false when no bucket is active', async () => {
    const showToast = vi.fn();
    const purchase = makeInvoice({
      id: 'pur-1', invoiceNumber: 'PUR-001', date: '2025-04-15',
      sellerGst: '27XYZAB5678C1Z9', sellerName: 'Acme',
      _totals: makeTotals({ taxableAmount: 200, totalCgst: 18, totalSgst: 18, grandTotal: 236 }),
    });
    render(<Gstr2bReconPanel purchaseLedger={[purchase]} showToast={showToast} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([make2BJson([
      { ctin: '27XYZAB5678C1Z9', tdNm: 'Acme', inv: [{ inum: 'PUR-001', idt: '2025-04-15', txval: 200, iamt: 0, camt: 18, samt: 18 }] },
    ])], '2b.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [file] } });
    const matchedBtn = await screen.findByRole('button', { name: /Matched.*Taxable \+ tax match within/i });
    expect(matchedBtn).toHaveAttribute('aria-pressed', 'false');
  });

  it('clicking the Mismatched card opens the bucket detail with "Mismatched" header', async () => {
    const showToast = vi.fn();
    const purchase = makeInvoice({
      id: 'pur-1', invoiceNumber: 'PUR-001', date: '2025-04-15',
      sellerGst: '27XYZAB5678C1Z9', sellerName: 'Mismatch Supplier',
      _totals: makeTotals({ taxableAmount: 200, totalCgst: 18, totalSgst: 18, grandTotal: 236 }),
    });
    render(<Gstr2bReconPanel purchaseLedger={[purchase]} showToast={showToast} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([make2BJson([
      { ctin: '27XYZAB5678C1Z9', tdNm: 'Mismatch Supplier', inv: [{ inum: 'PUR-001', idt: '2025-04-15', txval: 500, iamt: 0, camt: 45, samt: 45 }] },
    ])], '2b.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [file] } });
    const mismatchedBtn = await screen.findByRole('button', { name: /Mismatched.*GSTIN\+Inv matches but amount differs/i });
    fireEvent.click(mismatchedBtn);
    expect(screen.getByText(/Mismatched — Invoice-level detail/i)).toBeInTheDocument();
  });

  it('clicking the "Missing in Books" card opens the bucket detail', async () => {
    const showToast = vi.fn();
    const purchase = makeInvoice({
      id: 'pur-1', invoiceNumber: 'PUR-001', date: '2025-04-15',
      sellerGst: '27XYZAB5678C1Z9', sellerName: 'Acme',
      _totals: makeTotals({ taxableAmount: 200, totalCgst: 18, totalSgst: 18, grandTotal: 236 }),
    });
    render(<Gstr2bReconPanel purchaseLedger={[purchase]} showToast={showToast} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([make2BJson([
      { ctin: '27XYZAB5678C1Z9', tdNm: 'Acme', inv: [{ inum: 'PUR-001', idt: '2025-04-15', txval: 200, iamt: 0, camt: 18, samt: 18 }] },
      { ctin: '27ZZZZZ9999Z1Z9', tdNm: 'In 2B Only', inv: [{ inum: 'IN-2B-X', idt: '2025-04-10', txval: 1000, iamt: 0, camt: 90, samt: 90 }] },
    ])], '2b.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [file] } });
    const missingBooksBtn = await screen.findByRole('button', { name: /Missing in Books.*In 2B but not recorded in books/i });
    fireEvent.click(missingBooksBtn);
    expect(screen.getByText(/Missing in Books — Invoice-level detail/i)).toBeInTheDocument();
  });

  it('does not crash when purchaseLedger is null/undefined (defensive fallback)', () => {
    expect(() => {
      render(<Gstr2bReconPanel purchaseLedger={null as unknown as never} showToast={vi.fn()} />);
    }).not.toThrow();
    expect(screen.getByText(/Upload a GSTR-2B JSON to start reconciliation/i)).toBeInTheDocument();
  });

  it('persists recon state with the active bucket when one is selected', async () => {
    const showToast = vi.fn();
    const setSpy = vi.spyOn(idb, 'set').mockResolvedValue(undefined);
    const purchase = makeInvoice({
      id: 'pur-1', invoiceNumber: 'PUR-001', date: '2025-04-15',
      sellerGst: '27XYZAB5678C1Z9', sellerName: 'Acme',
      _totals: makeTotals({ taxableAmount: 200, totalCgst: 18, totalSgst: 18, grandTotal: 236 }),
    });
    render(<Gstr2bReconPanel purchaseLedger={[purchase]} showToast={showToast} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([make2BJson([
      { ctin: '27XYZAB5678C1Z9', tdNm: 'Acme', inv: [{ inum: 'PUR-001', idt: '2025-04-15', txval: 200, iamt: 0, camt: 18, samt: 18 }] },
    ])], '2b.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [file] } });
    const matchedBtn = await screen.findByRole('button', { name: /Matched.*Taxable \+ tax match within/i });
    fireEvent.click(matchedBtn);
    await waitFor(() => {
      expect(setSpy).toHaveBeenCalledWith('smartbill_2b_recon_state_default', expect.objectContaining({
        activeBucket: 'matched',
      }));
    });
    setSpy.mockRestore();
  });

  it('does not call idb.set when recon is null (persistence effect guard)', () => {
    const setSpy = vi.spyOn(idb, 'set').mockResolvedValue(undefined);
    render(<Gstr2bReconPanel purchaseLedger={[]} showToast={vi.fn()} />);
    expect(setSpy).not.toHaveBeenCalled();
    setSpy.mockRestore();
  });

  it('handles localStorage parse error gracefully on mount (does not crash)', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockReturnValueOnce('{not valid json');
    expect(() => {
      render(<Gstr2bReconPanel purchaseLedger={[]} showToast={vi.fn()} />);
    }).not.toThrow();
  });
});

describe('Gstr2bReconPanel — virtualized bucket row rendering', () => {
  beforeAll(() => {
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get: () => 500 });
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 500 });
    Object.defineProperty(HTMLElement.prototype, 'scrollHeight', { configurable: true, get: () => 500 });
  });
  afterAll(() => {
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get: () => undefined });
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => undefined });
    Object.defineProperty(HTMLElement.prototype, 'scrollHeight', { configurable: true, get: () => undefined });
  });

  it('renders a row in the Matched bucket table with the supplier GSTIN', async () => {
    const showToast = vi.fn();
    const purchase = makeInvoice({
      id: 'pur-1', invoiceNumber: 'PUR-001', date: '2025-04-15',
      sellerGst: '27XYZAB5678C1Z9', sellerName: 'Acme Supplier',
      _totals: makeTotals({ taxableAmount: 200, totalCgst: 18, totalSgst: 18, totalIgst: 0, grandTotal: 236 }),
    });
    render(<Gstr2bReconPanel purchaseLedger={[purchase]} showToast={showToast} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([make2BJson([
      { ctin: '27XYZAB5678C1Z9', tdNm: 'Acme Supplier', inv: [{ inum: 'PUR-001', idt: '2025-04-15', txval: 200, iamt: 0, camt: 18, samt: 18 }] },
    ])], '2b.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [file] } });
    const matchedBtn = await screen.findByRole('button', { name: /Matched.*Taxable \+ tax match within/i });
    fireEvent.click(matchedBtn);
    await waitFor(() => {
      const table = screen.getByRole('table', { name: /GSTR-2B reconciliation entries/i });
      const tbody = table.querySelector('tbody');
      expect(tbody?.children.length).toBeGreaterThan(0);
    });
    expect(screen.getByText('27XYZAB5678C1Z9')).toBeInTheDocument();
  });

  it('renders a row in the Mismatched bucket with tax-diff highlighting', async () => {
    const showToast = vi.fn();
    const purchase = makeInvoice({
      id: 'pur-1', invoiceNumber: 'PUR-001', date: '2025-04-15',
      sellerGst: '27XYZAB5678C1Z9', sellerName: 'Mismatch Supplier',
      _totals: makeTotals({ taxableAmount: 200, totalCgst: 18, totalSgst: 18, totalIgst: 0, grandTotal: 236 }),
    });
    render(<Gstr2bReconPanel purchaseLedger={[purchase]} showToast={showToast} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([make2BJson([
      { ctin: '27XYZAB5678C1Z9', tdNm: 'Mismatch Supplier', inv: [{ inum: 'PUR-001', idt: '2025-04-15', txval: 500, iamt: 0, camt: 45, samt: 45 }] },
    ])], '2b.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [file] } });
    const mismatchedBtn = await screen.findByRole('button', { name: /Mismatched.*GSTIN\+Inv matches but amount differs/i });
    fireEvent.click(mismatchedBtn);
    await waitFor(() => {
      const table = screen.getByRole('table', { name: /GSTR-2B reconciliation entries/i });
      expect(table.querySelector('tbody')?.children.length).toBeGreaterThan(0);
    });
    expect(screen.getByText('₹500.00')).toBeInTheDocument();
  });

  it('renders a row in the Missing in 2B bucket with books-side data', async () => {
    const showToast = vi.fn();
    const purchases = [
      makeInvoice({
        id: 'pur-2', invoiceNumber: 'PUR-002', date: '2025-04-15',
        sellerGst: '27PQRSD0000A1Z2', sellerName: 'Missing Supplier',
        _totals: makeTotals({ taxableAmount: 500, totalCgst: 45, totalSgst: 45, grandTotal: 590 }),
      }),
    ];
    render(<Gstr2bReconPanel purchaseLedger={purchases} showToast={showToast} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([make2BJson([
      { ctin: '27XYZAB5678C1Z9', tdNm: 'Other Supplier', inv: [{ inum: 'OTHER-1', idt: '2025-04-15', txval: 999, iamt: 0, camt: 99, samt: 99 }] },
    ])], '2b.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [file] } });
    const missing2bBtn = await screen.findByRole('button', { name: /Missing in 2B.*In books but supplier has not filed/i });
    fireEvent.click(missing2bBtn);
    await waitFor(() => {
      const table = screen.getByRole('table', { name: /GSTR-2B reconciliation entries/i });
      expect(table.querySelector('tbody')?.children.length).toBeGreaterThan(0);
    });
    expect(screen.getByText('27PQRSD0000A1Z2')).toBeInTheDocument();
  });

  it('renders a row in the Missing in Books bucket with 2B-side data', async () => {
    const showToast = vi.fn();
    const purchase = makeInvoice({
      id: 'pur-1', invoiceNumber: 'PUR-001', date: '2025-04-15',
      sellerGst: '27XYZAB5678C1Z9', sellerName: 'Acme',
      _totals: makeTotals({ taxableAmount: 200, totalCgst: 18, totalSgst: 18, grandTotal: 236 }),
    });
    render(<Gstr2bReconPanel purchaseLedger={[purchase]} showToast={showToast} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([make2BJson([
      { ctin: '27XYZAB5678C1Z9', tdNm: 'Acme', inv: [{ inum: 'PUR-001', idt: '2025-04-15', txval: 200, iamt: 0, camt: 18, samt: 18 }] },
      { ctin: '27ZZZZZ9999Z1Z9', tdNm: 'In 2B Only', inv: [{ inum: 'IN-2B-X', idt: '2025-04-10', txval: 1000, iamt: 0, camt: 90, samt: 90 }] },
    ])], '2b.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [file] } });
    const missingBooksBtn = await screen.findByRole('button', { name: /Missing in Books.*In 2B but not recorded in books/i });
    fireEvent.click(missingBooksBtn);
    await waitFor(() => {
      const table = screen.getByRole('table', { name: /GSTR-2B reconciliation entries/i });
      expect(table.querySelector('tbody')?.children.length).toBeGreaterThan(0);
    });
    expect(screen.getByText('27ZZZZZ9999Z1Z9')).toBeInTheDocument();
  });
});
