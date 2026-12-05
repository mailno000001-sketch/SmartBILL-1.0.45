import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  renderSingleInvoicePageMarkup,
  renderAccountLedgerStatementMarkup,
  type PrintEngineCtx,
  type AccountLedgerStatementData,
} from '@/components/smartbill/panels/PrintEnginePanel';
import type {
  Company,
  Invoice,
  InvoiceItem,
  InvoiceTotals,
} from '@/types';
import { derivePrintPalette, DEFAULT_PRINT_PALETTE } from '@/utils/print-palette';

afterEach(() => {
  vi.restoreAllMocks();
});

function makeItem(overrides: Partial<InvoiceItem> = {}): InvoiceItem {
  return {
    id: 'i1', description: 'Widget', hsn: '998314', quantity: 2, unit: 'Nos',
    price: 100, cgst: 9, sgst: 9, igst: 0, originalIndex: 1,
    ...overrides,
  } as unknown as InvoiceItem;
}

function makeInvoice(overrides: Partial<Invoice> = {}): Invoice {
  return {
    id: 'inv-1', transactionType: 'sale', invoiceNumber: 'INV-001', currency: 'INR',
    date: '2025-04-15', dueDate: '',
    sellerName: 'Acme', sellerAddress: '123 Business Rd', sellerGst: '', sellerPan: '', sellerUdyam: '',
    buyerName: 'Buyer', buyerAddress: 'Party Address', buyerGst: '', buyerPan: '', buyerUdyam: '',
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

function makeCompany(overrides: Partial<Company> = {}): Company {
  return {
    id: 'c1', name: 'Acme', gstNo: '', panNo: '', udyogAadhaar: '',
    address: '123 Business Rd', bankDetails: '', defaultNotes: '', terms: '',
    logo: null, ledger: [], parties: [], products: [], templates: [],
    ...overrides,
  } as unknown as Company;
}

function makeCtx(overrides: Partial<PrintEngineCtx> = {}): PrintEngineCtx {
  return {
    companies: { c1: makeCompany() },
    activeCompany: makeCompany(),
    previewMode: 'single',
    ...overrides,
  };
}

function renderStatic(inv: Invoice, totals: InvoiceTotals, items: InvoiceItem[], ctx: PrintEngineCtx, pageIndex = 0, totalPages = 1): string {
  const node = renderSingleInvoicePageMarkup(inv, totals, items, pageIndex, totalPages, ctx);
  if (node === null) return '';
  return renderToStaticMarkup(node);
}

describe('renderSingleInvoicePageMarkup — null guards', () => {
  it('returns null when activeInvoice is null', () => {
    expect(renderSingleInvoicePageMarkup(null as never, makeTotals(), [], 0, 1, makeCtx())).toBeNull();
  });

  it('returns null when totalsData is null', () => {
    expect(renderSingleInvoicePageMarkup(makeInvoice(), null as never, [], 0, 1, makeCtx())).toBeNull();
  });
});

describe('renderSingleInvoicePageMarkup — heading per transactionType', () => {
  it('renders INVOICE heading for a sale', () => {
    const html = renderStatic(makeInvoice({ transactionType: 'sale' }), makeTotals(), [makeItem()], makeCtx());
    expect(html).toContain('INVOICE');
    expect(html).not.toContain('PURCHASE BILL');
  });

  it('renders PURCHASE BILL heading for a purchase', () => {
    const html = renderStatic(makeInvoice({ transactionType: 'purchase' }), makeTotals(), [makeItem()], makeCtx());
    expect(html).toContain('PURCHASE BILL');
  });

  it('renders CREDIT NOTE heading for a credit note', () => {
    const html = renderStatic(makeInvoice({ transactionType: 'credit_note' }), makeTotals(), [makeItem()], makeCtx());
    expect(html).toContain('CREDIT NOTE');
  });

  it('renders DEBIT NOTE heading for a debit note', () => {
    const html = renderStatic(makeInvoice({ transactionType: 'debit_note' }), makeTotals(), [makeItem()], makeCtx());
    expect(html).toContain('DEBIT NOTE');
  });

  it('renders QUOTATION heading for a quotation', () => {
    const html = renderStatic(makeInvoice({ transactionType: 'quotation' }), makeTotals(), [makeItem()], makeCtx());
    expect(html).toContain('QUOTATION');
  });

  it('renders DELIVERY CHALLAN heading for a challan', () => {
    const html = renderStatic(makeInvoice({ transactionType: 'challan' }), makeTotals(), [makeItem()], makeCtx());
    expect(html).toContain('DELIVERY CHALLAN');
  });

  it('renders STATEMENT heading when previewMode=consolidated', () => {
    const html = renderStatic(makeInvoice({ transactionType: 'sale' }), makeTotals(), [makeItem()], makeCtx({ previewMode: 'consolidated' }));
    expect(html).toContain('STATEMENT');
  });

  it('renders "(Cont.)" suffix on non-first pages', () => {
    const html = renderStatic(makeInvoice({ transactionType: 'sale' }), makeTotals(), [makeItem()], makeCtx(), 1, 2);
    expect(html).toContain('INVOICE (Cont.)');
  });

  it('renders COMPOSITION TAX INVOICE when seller is a composition dealer', () => {
    const company = makeCompany({ isCompositionDealer: true });
    const ctx = makeCtx({ companies: { c1: company }, activeCompany: company });
    const html = renderStatic(makeInvoice({ transactionType: 'sale' }), makeTotals(), [makeItem()], ctx);
    expect(html).toContain('COMPOSITION TAX INVOICE');
  });

  it('renders the composition-dealer warning banner when seller is composition', () => {
    const company = makeCompany({ isCompositionDealer: true });
    const ctx = makeCtx({ companies: { c1: company }, activeCompany: company });
    const html = renderStatic(makeInvoice({ transactionType: 'sale' }), makeTotals(), [makeItem()], ctx);
    expect(html).toContain('Composition Dealer');
  });
});

describe('renderSingleInvoicePageMarkup — header / parties / totals', () => {
  it('renders the invoice number', () => {
    const html = renderStatic(makeInvoice({ invoiceNumber: 'INV-99' }), makeTotals(), [makeItem()], makeCtx());
    expect(html).toContain('INV-99');
  });

  it('renders "Draft" when invoiceNumber is empty', () => {
    const html = renderStatic(makeInvoice({ invoiceNumber: '' }), makeTotals(), [makeItem()], makeCtx());
    expect(html).toContain('Draft');
  });

  it('renders the seller name + address', () => {
    const html = renderStatic(makeInvoice({ sellerName: 'MyCo', sellerAddress: '456 Main St' }), makeTotals(), [makeItem()], makeCtx());
    expect(html).toContain('MyCo');
    expect(html).toContain('456 Main St');
  });

  it('renders the buyer name + address', () => {
    const html = renderStatic(makeInvoice({ buyerName: 'Buyer Co', buyerAddress: '789 Party St' }), makeTotals(), [makeItem()], makeCtx());
    expect(html).toContain('Buyer Co');
    expect(html).toContain('789 Party St');
  });

  it('renders "Reverse Charge: YES" when reverseCharge is yes', () => {
    const html = renderStatic(makeInvoice({ reverseCharge: 'Yes' }), makeTotals(), [makeItem()], makeCtx());
    expect(html).toContain('Reverse Charge: YES');
  });

  it('omits "Reverse Charge" when reverseCharge is No', () => {
    const html = renderStatic(makeInvoice({ reverseCharge: 'No' }), makeTotals(), [makeItem()], makeCtx());
    expect(html).not.toContain('Reverse Charge');
  });

  it('renders the buyer GSTIN when present', () => {
    const html = renderStatic(makeInvoice({ buyerGst: '27AAACA1234A1Z2' }), makeTotals(), [makeItem()], makeCtx());
    expect(html).toContain('GSTIN: 27AAACA1234A1Z2');
  });

  it('renders the seller GSTIN when present', () => {
    const html = renderStatic(makeInvoice({ sellerGst: '27AAACA1234A1Z2' }), makeTotals(), [makeItem()], makeCtx());
    expect(html).toContain('GSTIN: 27AAACA1234A1Z2');
  });

  it('renders "Billed To" header on page 0', () => {
    const html = renderStatic(makeInvoice(), makeTotals(), [makeItem()], makeCtx(), 0, 1);
    expect(html).toContain('Billed To');
  });

  it('omits "Billed To" header on subsequent pages', () => {
    const html = renderStatic(makeInvoice(), makeTotals(), [makeItem()], makeCtx(), 1, 2);
    expect(html).not.toContain('Billed To');
  });

  it('renders the Grand Total value', () => {
    const html = renderStatic(makeInvoice(), makeTotals({ grandTotal: 1234.56 }), [makeItem()], makeCtx());
    expect(html).toContain('1,234.56');
  });

  it('renders the Subtotal value', () => {
    const html = renderStatic(makeInvoice(), makeTotals({ subTotal: 500 }), [makeItem()], makeCtx());
    expect(html).toContain('500.00');
  });

  it('renders the Total CGST line when totalCgst > 0', () => {
    const html = renderStatic(makeInvoice(), makeTotals({ totalCgst: 18 }), [makeItem()], makeCtx());
    expect(html).toContain('Total CGST');
  });

  it('omits the Total CGST line when totalCgst === 0', () => {
    const html = renderStatic(makeInvoice(), makeTotals({ totalCgst: 0 }), [makeItem()], makeCtx());
    expect(html).not.toContain('Total CGST');
  });

  it('renders the Total IGST line when totalIgst > 0', () => {
    const html = renderStatic(makeInvoice(), makeTotals({ totalIgst: 36, totalCgst: 0, totalSgst: 0 }), [makeItem()], makeCtx());
    expect(html).toContain('Total IGST');
  });

  it('renders the Discount line when discountAmount > 0', () => {
    const html = renderStatic(makeInvoice({ discount: 10, discountType: 'flat' }), makeTotals({ discountAmount: 10 }), [makeItem()], makeCtx());
    expect(html).toContain('Discount');
  });

  it('renders the TDS line when tdsAmount > 0', () => {
    const html = renderStatic(makeInvoice(), makeTotals({ tdsAmount: 5, tdsRate: 1 }), [makeItem()], makeCtx());
    expect(html).toContain('TDS');
  });

  it('renders the RCM line when isRCM=true + rcmAmount > 0', () => {
    const html = renderStatic(makeInvoice(), makeTotals({ isRCM: true, rcmAmount: 18 }), [makeItem()], makeCtx());
    expect(html).toContain('Tax Payable by Recipient');
  });

  it('renders Amount Paid when amountPaid > 0', () => {
    const html = renderStatic(makeInvoice(), makeTotals({ amountPaid: 100 }), [makeItem()], makeCtx());
    expect(html).toContain('Amount Paid');
  });

  it('renders Amount in Words', () => {
    const html = renderStatic(makeInvoice(), makeTotals({ grandTotal: 100 }), [makeItem()], makeCtx());
    expect(html).toContain('Amount in Words');
  });

  it('replaces "Rupees" with the currency code for non-INR invoices', () => {
    const inv = makeInvoice({ currency: 'USD' } as Partial<Invoice>);
    const html = renderStatic(inv, makeTotals({ grandTotal: 100 }), [makeItem()], makeCtx());
    expect(html).toContain('USD');
    expect(html).not.toContain('Rupees');
  });
});

describe('renderSingleInvoicePageMarkup — logo placement + single-hue theme (v1.0.29)', () => {
  it('renders the logo on the right side, next to the seller name, at the larger letterhead size', () => {
    const inv = makeInvoice({ logo: 'data:image/png;base64,LOGODATA', logoMode: 'with', sellerName: 'MyCo' });
    const html = renderStatic(inv, makeTotals(), [makeItem()], makeCtx());
    expect(html).toContain('alt="Logo"');
    expect(html).toContain('h-16');
    const logoIdx = html.indexOf('alt="Logo"');
    const sellerIdx = html.indexOf('MyCo');
    expect(logoIdx).toBeGreaterThan(-1);
    expect(sellerIdx).toBeGreaterThan(-1);
    expect(logoIdx).toBeGreaterThan(sellerIdx);
  });

  it('omits the logo entirely in logoMode "without" (header re-flows, no leftover space)', () => {
    const inv = makeInvoice({ logo: 'data:image/png;base64,LOGODATA', logoMode: 'without' });
    const html = renderStatic(inv, makeTotals(), [makeItem()], makeCtx());
    expect(html).not.toContain('alt="Logo"');
  });

  it('renders the logo for legacy invoices (no logoMode) when logo is set', () => {
    const inv = makeInvoice({ logo: 'data:image/png;base64,LOGODATA' });
    const html = renderStatic(inv, makeTotals(), [makeItem()], makeCtx());
    expect(html).toContain('alt="Logo"');
  });

  it('renders the logo alone on the right when the seller block is empty', () => {
    const inv = makeInvoice({
      logo: 'data:image/png;base64,LOGODATA',
      sellerName: '', sellerAddress: '', sellerGst: '', sellerPan: '', sellerUdyam: '',
    });
    const html = renderStatic(inv, makeTotals(), [makeItem()], makeCtx());
    expect(html).toContain('alt="Logo"');
    expect(html).not.toContain('GSTIN:');
  });

  it('applies the single-hue print palette derived from the extracted logo color', () => {
    const inv = makeInvoice({ logoColor: '#d32f2f' });
    const html = renderStatic(inv, makeTotals(), [makeItem()], makeCtx());
    const red = derivePrintPalette('#d32f2f');
    expect(html).toContain(`--a4-ink:${red.ink}`);
    expect(html).toContain(`--a4-card-bg:${red.cardBg}`);
    expect(html).toContain(`--a4-total-bg:${red.totalBg}`);
    expect(html).toContain(`--a4-total-ink:${red.totalInk}`);
  });

  it('applies the built-in default palette when no logo color is stored', () => {
    const html = renderStatic(makeInvoice(), makeTotals(), [makeItem()], makeCtx());
    expect(html).toContain(`--a4-total-bg:${DEFAULT_PRINT_PALETTE.totalBg}`);
    expect(html).toContain(`--a4-ink:${DEFAULT_PRINT_PALETTE.ink}`);
  });
});

describe('renderSingleInvoicePageMarkup — items table', () => {
  it('renders "No items added." when items array is empty', () => {
    const html = renderStatic(makeInvoice(), makeTotals(), [], makeCtx());
    expect(html).toContain('No items added.');
  });

  it('renders each item description', () => {
    const items = [
      makeItem({ id: 'i1', description: 'Widget', originalIndex: 1 }),
      makeItem({ id: 'i2', description: 'Gadget', originalIndex: 2 }),
    ];
    const html = renderStatic(makeInvoice(), makeTotals(), items, makeCtx());
    expect(html).toContain('Widget');
    expect(html).toContain('Gadget');
  });

  it('renders the HSN column when columns.hsn is true', () => {
    const html = renderStatic(makeInvoice({ columns: { hsn: true, cgst: true, sgst: true, igst: true, unit: true } as never }), makeTotals(), [makeItem({ hsn: '998314' })], makeCtx());
    expect(html).toContain('HSN/SAC');
    expect(html).toContain('998314');
  });

  it('omits the HSN column when columns.hsn is false', () => {
    const html = renderStatic(makeInvoice({ columns: { hsn: false, cgst: true, sgst: true, igst: true, unit: true } as never }), makeTotals(), [makeItem({ hsn: '998314' })], makeCtx());
    expect(html).not.toContain('HSN/SAC');
  });

  it('omits the Unit column when columns.unit is false', () => {
    const html = renderStatic(makeInvoice({ columns: { hsn: true, cgst: true, sgst: true, igst: true, unit: false } as never }), makeTotals(), [makeItem({ unit: 'Nos' })], makeCtx());
    expect(html).not.toContain('>Unit<');
  });

  it('omits the CGST column when columns.cgst is false', () => {
    const html = renderStatic(makeInvoice({ columns: { hsn: true, cgst: false, sgst: true, igst: true, unit: true } as never }), makeTotals(), [makeItem({ cgst: 9 })], makeCtx());
    expect(html).not.toContain('CGST%');
  });

  it('renders the item quantity + price', () => {
    const html = renderStatic(makeInvoice(), makeTotals(), [makeItem({ quantity: 3, price: 50 })], makeCtx());
    expect(html).toContain('3');
    expect(html).toContain('50');
  });

  it('uses manualTotal when present and > 0', () => {
    const html = renderStatic(makeInvoice(), makeTotals(), [makeItem({ quantity: 1, price: 100, manualTotal: 250 })], makeCtx());
    expect(html).toContain('250');
  });
});

describe('renderSingleInvoicePageMarkup — footer / page indicator', () => {
  it('renders the page indicator on the last page', () => {
    const html = renderStatic(makeInvoice(), makeTotals(), [makeItem()], makeCtx(), 0, 3);
    expect(html).toContain('Page 1 of 3');
  });

  it('renders "Authorized Signatory" on the last page', () => {
    const html = renderStatic(makeInvoice(), makeTotals(), [makeItem()], makeCtx(), 0, 1);
    expect(html).toContain('Authorized Signatory');
  });

  it('omits "Authorized Signatory" on non-last pages', () => {
    const html = renderStatic(makeInvoice(), makeTotals(), [makeItem()], makeCtx(), 0, 2);
    expect(html).not.toContain('Authorized Signatory');
  });

  it('renders notes / bankDetails / terms on the last page', () => {
    const html = renderStatic(
      makeInvoice({ notes: 'My note', bankDetails: 'HDFC Bank', terms: 'T&C apply' }),
      makeTotals(),
      [makeItem()],
      makeCtx(),
      0,
      1,
    );
    expect(html).toContain('My note');
    expect(html).toContain('HDFC Bank');
    expect(html).toContain('T&amp;C apply');
  });

  it('omits notes/bankDetails/terms sections on non-last pages', () => {
    const html = renderStatic(
      makeInvoice({ notes: 'My note', bankDetails: 'HDFC Bank', terms: 'T&C apply' }),
      makeTotals(),
      [makeItem()],
      makeCtx(),
      0,
      2,
    );
    expect(html).not.toContain('My note');
    expect(html).not.toContain('HDFC Bank');
    expect(html).not.toContain('T&amp;C apply');
  });

  it('renders "Computer-generated document." when dispatchStatus is empty/Not Dispatched', () => {
    const html = renderStatic(makeInvoice({ dispatchStatus: '' } as unknown as Partial<Invoice>), makeTotals(), [makeItem()], makeCtx(), 0, 1);
    expect(html).toContain('Computer-generated document.');
  });

  it('renders the dispatch status when set', () => {
    const html = renderStatic(makeInvoice({ dispatchStatus: 'Shipped', dispatchedOn: '2025-04-15' } as unknown as Partial<Invoice>), makeTotals(), [makeItem()], makeCtx(), 0, 1);
    expect(html).toContain('Shipped');
  });
});

describe('renderSingleInvoicePageMarkup — IRN / e-invoice block', () => {
  it('renders the IRN when present', () => {
    const html = renderStatic(makeInvoice({ irn: 'ABC1234567890' } as Partial<Invoice>), makeTotals(), [makeItem()], makeCtx());
    expect(html).toContain('E-Invoice IRN');
    expect(html).toContain('ABC1234567890');
  });

  it('omits the IRN block when irn is empty', () => {
    const html = renderStatic(makeInvoice({ irn: '' } as Partial<Invoice>), makeTotals(), [makeItem()], makeCtx());
    expect(html).not.toContain('E-Invoice IRN');
  });
});

describe('renderAccountLedgerStatementMarkup', () => {
  function makeStatement(overrides: Partial<AccountLedgerStatementData> = {}): AccountLedgerStatementData {
    return {
      party: { name: 'Buyer Co', address: 'Party St' },
      transactions: [
        { id: 't1', date: '2025-04-01', invoiceNumber: 'INV-1', grandTotal: 1000, amountPaid: 500, balance: 500, status: 'Partial' },
        { id: 't2', date: '2025-04-10', invoiceNumber: 'INV-2', grandTotal: 2000, amountPaid: 2000, balance: 0, status: 'Paid' },
      ],
      totals: { grandTotal: 3000, amountPaid: 2500, balance: 500 },
      ...overrides,
    };
  }

  it('returns null when statementData is null', () => {
    expect(renderAccountLedgerStatementMarkup(null, makeCompany())).toBeNull();
  });

  it('renders "STATEMENT OF ACCOUNT" heading on the first page', () => {
    const node = renderAccountLedgerStatementMarkup(makeStatement(), makeCompany());
    const html = renderToStaticMarkup(node as unknown as React.ReactElement);
    expect(html).toContain('STATEMENT OF ACCOUNT');
  });

  it('renders the active company name', () => {
    const node = renderAccountLedgerStatementMarkup(makeStatement(), makeCompany({ name: 'MyCo' }));
    const html = renderToStaticMarkup(node as unknown as React.ReactElement);
    expect(html).toContain('MyCo');
  });

  it('renders the party name + address', () => {
    const node = renderAccountLedgerStatementMarkup(makeStatement({ party: { name: 'Acme Buyer', address: '123 Party St' } }), makeCompany());
    const html = renderToStaticMarkup(node as unknown as React.ReactElement);
    expect(html).toContain('Acme Buyer');
    expect(html).toContain('123 Party St');
  });

  it('renders the total outstanding due', () => {
    const node = renderAccountLedgerStatementMarkup(makeStatement({ totals: { grandTotal: 3000, amountPaid: 2500, balance: 500 } }), makeCompany());
    const html = renderToStaticMarkup(node as unknown as React.ReactElement);
    expect(html).toContain('Total Outstanding Due');
    expect(html).toContain('500');
  });

  it('renders each transaction row', () => {
    const node = renderAccountLedgerStatementMarkup(makeStatement(), makeCompany());
    const html = renderToStaticMarkup(node as unknown as React.ReactElement);
    expect(html).toContain('INV-1');
    expect(html).toContain('INV-2');
  });

  it('renders "No historical billing found" when transactions are empty', () => {
    const node = renderAccountLedgerStatementMarkup(makeStatement({ transactions: [] }), makeCompany());
    const html = renderToStaticMarkup(node as unknown as React.ReactElement);
    expect(html).toContain('No historical billing found');
  });

  it('paginates transactions (20 per page)', () => {
    const txns = Array.from({ length: 25 }, (_, i) => ({
      id: `t${i}`, date: '2025-04-01', invoiceNumber: `INV-${i}`,
      grandTotal: 100, amountPaid: 100, balance: 0, status: 'Paid',
    }));
    const node = renderAccountLedgerStatementMarkup(makeStatement({ transactions: txns }), makeCompany());
    expect(Array.isArray(node)).toBe(true);
    expect((node as React.ReactNode[]).length).toBe(2); 
  });
});
