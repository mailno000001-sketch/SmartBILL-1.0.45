import { describe, it, expect } from 'vitest';
import {
  calculateGstr3b,
  buildGstr1Json,
  buildNilReturnJson,
  calculateGstr9,
  calculateGstr9c,
  calculateGstr4,
  calculateRefund,
  reconcileWithPurchases,
  applyRule88aSetoff,
  computeLateFee,
  parseFy,
  parseGstr2bJson,
  type TaxRow} from '@/utils/gst-returns';
import { getInvoiceTotals } from '@/utils/gst-engine';
import type { Invoice, InvoiceItem, Company } from '@/types';
function makeItem(overrides: Partial<InvoiceItem> = {}): InvoiceItem {
  return {
    id: 'item-1', description: 'Test Product', hsn: '998314',
    quantity: 1, unit: 'Nos', price: 1000, cgst: 0, sgst: 0, igst: 0,
    ...overrides};
}

function makeInvoice(overrides: Partial<Invoice> = {}): Invoice {
  const base: Invoice = {
    id: 'inv-1', transactionType: 'sale', invoiceNumber: 'INV-001', currency: 'INR',
    date: '2025-01-15', dueDate: '', sellerName: 'Seller', sellerAddress: '',
    sellerGst: '27ABCDE1234F1Z5', sellerPan: '', sellerUdyam: '',
    buyerName: 'Buyer', buyerAddress: '', buyerGst: '27XYZAB5678C1Z9', buyerPan: '', buyerUdyam: '',
    poNumber: '', placeOfSupply: '27-Maharashtra', modeOfTransport: '', vehicleNo: '', ewayBillNo: '',
    reverseCharge: 'No', items: [], discount: 0, discountType: 'flat', insurance: 0, packingCharges: 0,
    tcsRate: 0, tcsType: 'percentage', tdsRate: 0, roundOffMode: 'nearest', lockTotal: false,
    lockedGrandTotal: '', amountPaid: 0, gstInclusive: false, supplyType: 'independent',
    isExport: false, isImport: false, notes: '', bankDetails: '', terms: '', logo: null, attachments: [],
    fields: { placeOfSupply: true, modeOfTransport: false, insurance: true, tcs: true, discount: true, pan: true, udyam: false, tds: true },
    columns: { hsn: true, cgst: true, sgst: true, igst: true, unit: true },
    templateId: null, sellerStateCode: '27', buyerStateCode: '27'} as unknown as Invoice;
  const merged = { ...base, ...overrides } as Invoice;
  merged._totals = getInvoiceTotals(merged);
  return merged;
}

describe('parseFy', () => {
  it('parses 2-digit end year', () => {
    expect(parseFy('2024-25')).toEqual({ sy: 2024, ey: 2025, syFull: 2024, eyFull: 2025 });
  });
  it('parses 4-digit end year', () => {
    expect(parseFy('2024-2025')).toEqual({ sy: 2024, ey: 2025, syFull: 2024, eyFull: 2025 });
  });
  it('returns null for invalid format', () => {
    expect(parseFy('2024')).toBeNull();
    expect(parseFy('')).toBeNull();
    expect(parseFy(null)).toBeNull();
  });
  it('returns null when ey !== sy + 1', () => {
    expect(parseFy('2024-26')).toBeNull();
  });
  it('trims whitespace', () => {
    expect(parseFy('2024-25 ')).toEqual({ sy: 2024, ey: 2025, syFull: 2024, eyFull: 2025 });
  });
});

describe('applyRule88aSetoff', () => {
  const Z: TaxRow = { taxable: 0, cgst: 0, sgst: 0, igst: 0, cess: 0 };

  it('IGST credit → IGST output first', () => {
    const r = applyRule88aSetoff({ ...Z, igst: 100 }, { ...Z, igst: 80 });
    expect(r.itcUsed.igst).toBe(80);
    expect(r.netPayable.igst).toBe(20);
    expect(r.closingItc.igst).toBe(0);
  });

  it('IGST overflow → CGST output (cross-head)', () => {
    const r = applyRule88aSetoff({ ...Z, igst: 50, cgst: 100 }, { ...Z, igst: 200 });
    expect(r.itcUsed.igst).toBe(50);
    expect(r.itcUsed.cgst).toBe(100);
    expect(r.closingItc.igst).toBe(50);
    expect(r.netPayable.cgst).toBe(0);
  });

  it('CGST credit cannot offset SGST output (cross-head restricted)', () => {
    const r = applyRule88aSetoff({ ...Z, cgst: 0, sgst: 100 }, { ...Z, cgst: 100 });
    expect(r.itcUsed.sgst).toBe(0);
    expect(r.netPayable.sgst).toBe(100);
    expect(r.closingItc.cgst).toBe(100);
  });

  it('cess: same-head only, no cross-head setoff', () => {
    const r = applyRule88aSetoff({ ...Z, cess: 50 }, { ...Z, cess: 30, igst: 100 });
    expect(r.itcUsed.cess).toBe(30);
    expect(r.netPayable.cess).toBe(20);
    expect(r.closingItc.igst).toBe(100); 
  });

  it('excess input credit carries forward as closing ITC', () => {
    const r = applyRule88aSetoff({ ...Z, cgst: 100 }, { ...Z, cgst: 300 });
    expect(r.itcUsed.cgst).toBe(100);
    expect(r.closingItc.cgst).toBe(200);
    expect(r.netPayable.cgst).toBe(0);
  });

  it('zero output → all ITC closes', () => {
    const r = applyRule88aSetoff({ ...Z }, { ...Z, cgst: 50, sgst: 50, igst: 50, cess: 10 });
    expect(r.itcUsed).toEqual({ ...Z });
    expect(r.closingItc).toEqual({ taxable: 0, cgst: 50, sgst: 50, igst: 50, cess: 10 });
  });
});

describe('calculateGstr3b', () => {
  const period = { year: '2025', month: '01' };

  it('sale is bucketed into B2B when buyer has GSTIN', () => {
    const sales = [makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r = calculateGstr3b(sales, [], period);
    expect(r.outward.b2b.taxable).toBe(1000);
    expect(r.outward.b2b.cgst).toBe(90);
    expect(r.outward.b2c.taxable).toBe(0);
  });

  it('sale is bucketed into B2C when buyer has no GSTIN', () => {
    const sales = [makeInvoice({
      buyerGst: '',
      items: [makeItem({ quantity: 1, price: 500, cgst: 9, sgst: 9 })]})];
    const r = calculateGstr3b(sales, [], period);
    expect(r.outward.b2c.taxable).toBe(500);
    expect(r.outward.b2b.taxable).toBe(0);
  });

  it('exports go to outward.exports bucket', () => {
    const sales = [makeInvoice({
      isExport: true,
      exportType: 'igst',
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '96-Other Territory',
      items: [makeItem({ quantity: 1, price: 5000, igst: 18 })]})];
    const r = calculateGstr3b(sales, [], period);
    expect(r.outward.exports.taxable).toBe(5000);
    expect(r.outward.exports.igst).toBe(900);
  });

  it('credit note subtracts from B2B bucket', () => {
    const sales = [
      makeInvoice({ id: 's1', invoiceNumber: 'INV-001', items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })] }),
      makeInvoice({ id: 'cn1', invoiceNumber: 'CN-001', transactionType: 'credit_note', items: [makeItem({ quantity: 1, price: 200, cgst: 9, sgst: 9 })] }),
    ];
    const r = calculateGstr3b(sales, [], period);
    expect(r.outward.b2b.taxable).toBe(800); 
    expect(r.outward.b2b.cgst).toBe(72); 
  });

  it('RCM purchase: self-charges output tax + splits ITC into 4(A)(3) itcRcm', () => {
    const purchases = [makeInvoice({
      transactionType: 'purchase',
      reverseCharge: 'Yes',
      sellerGst: '27ABCDE1234F1Z5',
      buyerGst: '',
      placeOfSupply: '27-Maharashtra',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r = calculateGstr3b([], purchases, period);
    expect(r.rcmInward.taxable).toBe(1000);
    expect(r.itcRcm.cgst).toBe(90);
    expect(r.itcRcm.sgst).toBe(90);
    expect(r.itc.available.cgst).toBe(0);
    expect(r.itc.available.sgst).toBe(0);
    expect(r.itc.net.cgst).toBe(90);
    expect(r.taxPayable.output.cgst).toBe(90); 
    expect(r.taxPayable.rcmCash.cgst).toBe(90);
    expect(r.taxPayable.itcUsed.cgst).toBe(0);
    expect(r.taxPayable.netPayable.cgst).toBe(90);
    expect(r.taxPayable.netPayable.sgst).toBe(90);
    expect(r.taxPayable.netPayable.igst).toBe(0);
  });

  it('RCM purchase + equal regular ITC: netPayable stays at the RCM amount (cash mandate)', () => {
    const purchases = [
      makeInvoice({
        id: 'p-rcm', invoiceNumber: 'PUR-RCM',
        transactionType: 'purchase', reverseCharge: 'Yes',
        sellerGst: '27ABCDE1234F1Z5', buyerGst: '', placeOfSupply: '27-Maharashtra',
        items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]}),
      makeInvoice({
        id: 'p-reg', invoiceNumber: 'PUR-REG',
        transactionType: 'purchase', reverseCharge: 'No',
        sellerGst: '27ABCDE1234F1Z5', buyerGst: '', placeOfSupply: '27-Maharashtra',
        items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]}),
    ];
    const r = calculateGstr3b([], purchases, period);
    expect(r.itc.available.cgst).toBe(90);   
    expect(r.itcRcm.cgst).toBe(90);          
    expect(r.taxPayable.itcUsed.cgst).toBe(0); 
    expect(r.taxPayable.netPayable.cgst).toBe(90); 
    expect(r.taxPayable.netPayable.sgst).toBe(90);
    expect(r.itc.closing.cgst).toBe(180); 
  });

  it('quotation is excluded from outward supplies', () => {
    const sales = [makeInvoice({
      transactionType: 'quotation',
      items: [makeItem({ quantity: 1, price: 5000, cgst: 9, sgst: 9 })]})];
    const r = calculateGstr3b(sales, [], period);
    expect(r.outward.b2b.taxable).toBe(0);
    expect(r.outward.b2c.taxable).toBe(0);
  });

  it('nil return: no sales + no purchases → all zeros', () => {
    const r = calculateGstr3b([], [], period);
    expect(r.outward.b2b.taxable).toBe(0);
    expect(r.taxPayable.output.cgst).toBe(0);
    expect(r.itc.available.cgst).toBe(0);
    expect(r.lateFee.total).toBe(0);
  });

  it('excludes invoices outside the period', () => {
    const sales = [makeInvoice({
      date: '2025-02-15', 
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r = calculateGstr3b(sales, [], period);
    expect(r.outward.b2b.taxable).toBe(0);
  });

  it('debit notes add to outward.debitNotes bucket', () => {
    const sales = [makeInvoice({
      transactionType: 'debit_note',
      items: [makeItem({ quantity: 1, price: 500, cgst: 9, sgst: 9 })]})];
    const r = calculateGstr3b(sales, [], period);
    expect(r.outward.debitNotes.taxable).toBe(500);
    expect(r.outward.debitNotes.cgst).toBe(45);
  });
});

describe('buildGstr1Json', () => {
  const period = { year: '2025', month: '01' };

  it('B2B invoice goes to b2b array with buyer ctin', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'INV-001',
      buyerGst: '27XYZAB5678C1Z9',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r = buildGstr1Json(sales, '27ABCDE1234F1Z5', period);
    expect(r.b2b.length).toBe(1);
    expect((r.b2b[0] as { ctin: string }).ctin).toBe('27XYZAB5678C1Z9');
  });

  it('B2CL: inter-state unregistered > ₹2.5L goes to b2cl', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'INV-LARGE',
      buyerGst: '', 
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka', 
      items: [makeItem({ quantity: 1, price: 300000, igst: 18 })]})];
    const r = buildGstr1Json(sales, '27ABCDE1234F1Z5', period);
    expect(r.b2cl.length).toBe(1);
    expect(r.b2cs.length).toBe(0);
  });

  it('B2CS: intra-state unregistered goes to b2cs regardless of value', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'INV-B2CS',
      buyerGst: '',
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '27-Maharashtra', 
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r = buildGstr1Json(sales, '27ABCDE1234F1Z5', period);
    expect(r.b2cs.length).toBe(1);
    expect(r.b2cl.length).toBe(0);
  });

  it('CDNR: credit note to B2B buyer goes to cdnr array with typ=C', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'CN-001',
      transactionType: 'credit_note',
      buyerGst: '27XYZAB5678C1Z9',
      items: [makeItem({ quantity: 1, price: 500, cgst: 9, sgst: 9 })]})];
    const r = buildGstr1Json(sales, '27ABCDE1234F1Z5', period);
    expect(r.cdnr.length).toBe(1);
    expect((r.cdnr[0] as { typ: string }).typ).toBe('C');
  });

  it('RCM flag in B2B reflected as rchrg=Y', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'INV-RCM',
      buyerGst: '27XYZAB5678C1Z9',
      reverseCharge: 'Yes',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r = buildGstr1Json(sales, '27ABCDE1234F1Z5', period);
    const inv = (r.b2b[0] as { inv: Array<{ rchrg: string }> }).inv[0];
    expect(inv.rchrg).toBe('Y');
  });

  it('AUDIT FIX (F4 RCM unification): rchrg=Y for all truthy raw variants (y/true/1/boolean), with and without _totals', () => {
    const variants: unknown[] = ['y', 'Y', 'true', 'TRUE', '1', true, 1];
    for (const rc of variants) {
      for (const stripTotals of [false, true]) {
        const inv = makeInvoice({
          invoiceNumber: 'INV-RCM-VAR',
          buyerGst: '27XYZAB5678C1Z9',
          reverseCharge: rc as unknown as Invoice['reverseCharge'],
          items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]});
        if (stripTotals) delete (inv as { _totals?: unknown })._totals;
        const r = buildGstr1Json([inv], '27ABCDE1234F1Z5', period);
        const row = (r.b2b[0] as { inv: Array<{ rchrg: string }> }).inv[0];
        expect(row.rchrg, `reverseCharge=${String(rc)} stripTotals=${stripTotals}`).toBe('Y');
      }
    }
  });

  it('rchrg=N for non-RCM raw values (no/n/0/false/undefined)', () => {
    const variants: unknown[] = ['No', 'n', '0', false, 0, undefined, null, ''];
    for (const rc of variants) {
      const inv = makeInvoice({
        invoiceNumber: 'INV-NON-RCM-VAR',
        buyerGst: '27XYZAB5678C1Z9',
        reverseCharge: rc as unknown as Invoice['reverseCharge'],
        items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]});
      const r = buildGstr1Json([inv], '27ABCDE1234F1Z5', period);
      const row = (r.b2b[0] as { inv: Array<{ rchrg: string }> }).inv[0];
      expect(row.rchrg, `reverseCharge=${String(rc)}`).toBe('N');
    }
  });

  it('HSN summary aggregates per-item tax by HSN code', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'INV-HSN',
      buyerGst: '27XYZAB5678C1Z9',
      items: [
        makeItem({ id: 'i1', hsn: '4804', quantity: 2, price: 100, cgst: 2.5, sgst: 2.5 }),
        makeItem({ id: 'i2', hsn: '4804', quantity: 1, price: 200, cgst: 2.5, sgst: 2.5 }),
      ]})];
    const r = buildGstr1Json(sales, '27ABCDE1234F1Z5', period);
    expect(r.hsn.data.length).toBe(1);
    const hsn = r.hsn.data[0] as { num: string; qty: number; txval: number; camt: number };
    expect(hsn.num).toBe('4804');
    expect(hsn.qty).toBe(3);
    expect(hsn.txval).toBe(400);
    expect(hsn.camt).toBe(10);
  });

  it('nil-rated supplies counted in the nil table ONLY (no double count)', () => {
    const sales = [
      makeInvoice({
        id: 'nil-unreg', invoiceNumber: 'NIL-U',
        buyerGst: '',
        items: [makeItem({ quantity: 1, price: 1000, cgst: 0, sgst: 0 })]}),
      makeInvoice({
        id: 'nil-reg', invoiceNumber: 'NIL-R',
        buyerGst: '27XYZAB5678C1Z9',
        items: [makeItem({ quantity: 1, price: 1000, cgst: 0, sgst: 0 })]}),
    ];
    const r = buildGstr1Json(sales, '27ABCDE1234F1Z5', period);
    expect(r.nil.inv.unreg).toBe(1000);
    expect(r.nil.inv.reg).toBe(1000);
    expect(r.b2b.length).toBe(0);
    expect(r.b2cs.length).toBe(0);
    expect(r.b2cl.length).toBe(0);
  });

  it('zero-tax credit notes NET against nil-rated sales (no gross sum)', () => {
    const sales = [
      makeInvoice({
        id: 'nil-sale-1', invoiceNumber: 'NIL-S1', buyerGst: '',
        items: [makeItem({ quantity: 1, price: 5000, cgst: 0, sgst: 0 })],
      }),
      makeInvoice({
        id: 'nil-cn-1', invoiceNumber: 'NIL-CN', transactionType: 'credit_note', buyerGst: '',
        items: [makeItem({ quantity: 1, price: 1000, cgst: 0, sgst: 0 })],
      }),
    ];
    const r = buildGstr1Json(sales, '27ABCDE1234F1Z5', period);
    expect(r.nil.inv.unreg).toBe(4000);
    expect(r.nil.inv.reg).toBe(0);
  });

  it('missing HSN surfaces a warning', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'INV-NOHSN',
      buyerGst: '27XYZAB5678C1Z9',
      items: [makeItem({ hsn: '', quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r = buildGstr1Json(sales, '27ABCDE1234F1Z5', period);
    expect(r.warnings.length).toBeGreaterThanOrEqual(1);
  });
});

describe('calculateGstr9c', () => {
  it('returns zero rows for invalid FY', () => {
    const r = calculateGstr9c([], [], 'invalid');
    expect(r.partA.turnover.books).toBe(0);
    expect(r.partA.turnover.returns).toBe(0);
    expect(r.partA.turnover.diff).toBe(0);
  });

  it('books turnover matches sum of sale taxable', () => {
    const fy = '2024-25';
    const sales = [
      makeInvoice({ id: 's1', date: '2024-04-15', invoiceNumber: 'INV-001', items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })] }),
      makeInvoice({ id: 's2', date: '2025-02-15', invoiceNumber: 'INV-002', items: [makeItem({ quantity: 1, price: 2000, cgst: 9, sgst: 9 })] }),
    ];
    const r = calculateGstr9c(sales, [], fy);
    expect(r.partA.turnover.books).toBe(3000);
  });

  it('credit notes SUBTRACT from books turnover (books = sales + DN − CN)', () => {
    const fy = '2024-25';
    const sales = [
      makeInvoice({ id: 's1', date: '2024-04-15', invoiceNumber: 'INV-001', items: [makeItem({ quantity: 1, price: 2000, cgst: 9, sgst: 9 })] }),
      makeInvoice({ id: 'cn1', date: '2024-05-15', invoiceNumber: 'CN-001', transactionType: 'credit_note', items: [makeItem({ quantity: 1, price: 500, cgst: 9, sgst: 9 })] }),
    ];
    const r = calculateGstr9c(sales, [], fy);
    expect(r.partA.turnover.books).toBe(1500);
    expect(r.partA.turnover.returns).toBe(1500);
    expect(r.partA.turnover.diff).toBe(0);
  });

  it('blocked ITC subtracted from books-side ITC', () => {
    const fy = '2024-25';
    const purchases = [makeInvoice({
      id: 'p1', date: '2024-04-15', invoiceNumber: 'PUR-001', transactionType: 'purchase',
      buyerGst: '', sellerGst: '27XYZAB5678C1Z9',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r1 = calculateGstr9c([], purchases, fy);
    const r2 = calculateGstr9c([], purchases, fy, undefined, { blockedItc: 50 });
    expect(r1.partA.itc.books).toBe(180);
    expect(r2.partA.itc.books).toBe(130); 
  });
});

describe('reconcileWithPurchases', () => {
  it('matches GSTR-2B entry to a purchase by GSTIN + invoice number', () => {
    const gstr2b = [{
      supplierGstin: '27XYZAB5678C1Z9', supplierName: 'Supplier',
      invoiceNumber: 'PUR-001', invoiceDate: '2025-01-15',
      taxableValue: 1000, igst: 0, cgst: 90, sgst: 90, cess: 0}];
    const purchases = [makeInvoice({
      invoiceNumber: 'PUR-001', sellerGst: '27XYZAB5678C1Z9',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r = reconcileWithPurchases(gstr2b, purchases);
    expect(r.matched.length).toBe(1);
    expect(r.mismatched.length).toBe(0);
  });

  it('flags value mismatch when 2B taxable differs from books', () => {
    const gstr2b = [{
      supplierGstin: '27XYZAB5678C1Z9', supplierName: 'Supplier',
      invoiceNumber: 'PUR-001', invoiceDate: '2025-01-15',
      taxableValue: 2000, igst: 0, cgst: 90, sgst: 90, cess: 0}];
    const purchases = [makeInvoice({
      invoiceNumber: 'PUR-001', sellerGst: '27XYZAB5678C1Z9',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r = reconcileWithPurchases(gstr2b, purchases);
    expect(r.mismatched.length).toBe(1);
    expect(r.matched.length).toBe(0);
  });

  it('2B entry with no matching book goes to missingInBooks', () => {
    const gstr2b = [{
      supplierGstin: '27XYZAB5678C1Z9', supplierName: 'Supplier',
      invoiceNumber: 'NOT-IN-BOOKS', invoiceDate: '2025-01-15',
      taxableValue: 1000, igst: 0, cgst: 90, sgst: 90, cess: 0}];
    const r = reconcileWithPurchases(gstr2b, []);
    expect(r.missingInBooks.length).toBe(1);
  });

  it('purchase with no 2B match goes to missingIn2B', () => {
    const purchases = [makeInvoice({
      invoiceNumber: 'PUR-002', sellerGst: '27XYZAB5678C1Z9',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r = reconcileWithPurchases([], purchases);
    expect(r.missingIn2B.length).toBe(1);
  });
});

describe('parseGstr2bJson', () => {
  it('parses standard GSTR-2B JSON shape (b2b section)', () => {
    const json = JSON.stringify({
      gstr2b: {
        b2b: [
          { ctin: '27XYZAB5678C1Z9', tdNm: 'Supplier', inv: [
            { inum: 'PUR-001', idt: '2025-01-15', txval: '1000', camt: '90', samt: '90', iamt: '0', csamt: '0' },
          ] },
        ]}});
    const entries = parseGstr2bJson(json);
    expect(entries.length).toBe(1);
    expect(entries[0].supplierGstin).toBe('27XYZAB5678C1Z9');
    expect(entries[0].invoiceNumber).toBe('PUR-001');
    expect(entries[0].taxableValue).toBe(1000);
    expect(entries[0].cgst).toBe(90);
  });
});

describe('computeLateFee', () => {
  it('returns zero late fee when filingDate or dueDate is missing', () => {
    expect(computeLateFee(null, '2025-01-20', false)).toEqual({
      daysLate: 0, isNil: false, cgst: 0, sgst: 0, igst: 0, total: 0});
    expect(computeLateFee('2025-01-25', null, false)).toEqual({
      daysLate: 0, isNil: false, cgst: 0, sgst: 0, igst: 0, total: 0});
    expect(computeLateFee(undefined, undefined, false)).toEqual({
      daysLate: 0, isNil: false, cgst: 0, sgst: 0, igst: 0, total: 0});
  });

  it('returns zero late fee when dates are invalid', () => {
    expect(computeLateFee('not-a-date', '2025-01-20', false)).toEqual({
      daysLate: 0, isNil: false, cgst: 0, sgst: 0, igst: 0, total: 0});
    expect(computeLateFee('2025-01-25', 'not-a-date', false)).toEqual({
      daysLate: 0, isNil: false, cgst: 0, sgst: 0, igst: 0, total: 0});
  });

  it('returns zero late fee when filed ON the due date (0 days late)', () => {
    const r = computeLateFee('2025-01-20', '2025-01-20', false);
    expect(r.daysLate).toBe(0);
    expect(r.cgst).toBe(0);
    expect(r.sgst).toBe(0);
    expect(r.total).toBe(0);
  });

  it('returns zero late fee when filed BEFORE the due date', () => {
    const r = computeLateFee('2025-01-15', '2025-01-20', false);
    expect(r.daysLate).toBe(0);
    expect(r.total).toBe(0);
  });

  it('non-nil return: 5 days late at the flat ₹25 CGST/day rate', () => {
    const r = computeLateFee('2025-01-25', '2025-01-20', false);
    expect(r.daysLate).toBe(5);
    expect(r.isNil).toBe(false);
    expect(r.cgst).toBe(125);
    expect(r.sgst).toBe(125);
    expect(r.igst).toBe(0);
    expect(r.total).toBe(250);
  });

  it('non-nil return: 15 days late still uses the flat ₹25/act/day rate', () => {
    const r = computeLateFee('2025-02-04', '2025-01-20', false);
    expect(r.daysLate).toBe(15);
    expect(r.cgst).toBe(375);
    expect(r.total).toBe(750);
  });

  it('non-nil return: 16 days late (flat ₹25 CGST/day)', () => {
    const r = computeLateFee('2025-02-05', '2025-01-20', false);
    expect(r.daysLate).toBe(16);
    expect(r.cgst).toBe(400);
    expect(r.total).toBe(800);
  });

  it('non-nil return: 100 days late capped at ₹2500 CGST (default tier, no prevTurnover)', () => {
    const r = computeLateFee('2025-04-30', '2025-01-20', false);
    expect(r.daysLate).toBe(100);
    expect(r.cgst).toBe(2500);
    expect(r.sgst).toBe(2500);
    expect(r.total).toBe(5000);
  });

  it('non-nil return: cap tier selected by prevTurnover (₹1.5cr / ≤₹5cr / >₹5cr)', () => {
    const t15 = computeLateFee('2025-09-27', '2025-01-20', false, { prevTurnover: 10000000 });
    expect(t15.daysLate).toBe(250);
    expect(t15.cgst).toBe(1000); 
    const t5 = computeLateFee('2025-09-27', '2025-01-20', false, { prevTurnover: 20000000 });
    expect(t5.cgst).toBe(2500);  
    const gt5 = computeLateFee('2025-09-27', '2025-01-20', false, { prevTurnover: 60000000 });
    expect(gt5.cgst).toBe(5000); 
    const under = computeLateFee('2025-04-30', '2025-01-20', false, { prevTurnover: 60000000 });
    expect(under.cgst).toBe(2500);
  });

  it('nil return: 5 days late uses nil rate (₹10 CGST/day)', () => {
    const r = computeLateFee('2025-01-25', '2025-01-20', true);
    expect(r.daysLate).toBe(5);
    expect(r.isNil).toBe(true);
    expect(r.cgst).toBe(50);
    expect(r.sgst).toBe(50);
    expect(r.total).toBe(100);
  });

  it('nil return: 100 days late capped at ₹250 CGST', () => {
    const r = computeLateFee('2025-04-30', '2025-01-20', true);
    expect(r.daysLate).toBe(100);
    expect(r.cgst).toBe(250);
    expect(r.sgst).toBe(250);
    expect(r.total).toBe(500);
  });

  it('igst is always 0 (intra-state dealer)', () => {
    const r = computeLateFee('2025-02-05', '2025-01-20', false);
    expect(r.igst).toBe(0);
  });

  it('sgst mirrors cgst (dual-act structure)', () => {
    const r = computeLateFee('2025-02-05', '2025-01-20', false);
    expect(r.sgst).toBe(r.cgst);
  });

  it('handles cross-month delay (Jan 20 → Mar 5)', () => {
    const r = computeLateFee('2025-03-05', '2025-01-20', false);
    expect(r.daysLate).toBe(44);
    expect(r.cgst).toBe(44 * 25); 
  });
});

describe('calculateGstr3b — cache + late fee + edge cases', () => {
  const period = { year: '2025', month: '01' };

  it('returns cached result on second call with same ledger + period', () => {
    const sales = [makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r1 = calculateGstr3b(sales, [], period);
    const r2 = calculateGstr3b(sales, [], period);
    expect(r2).toBe(r1);
  });

  it('cache miss when ledger content changes (different invoice)', () => {
    const sales1 = [makeInvoice({
      id: 's1', invoiceNumber: 'INV-001',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r1 = calculateGstr3b(sales1, [], period);
    const sales2 = [makeInvoice({
      id: 's2', invoiceNumber: 'INV-002',
      items: [makeItem({ quantity: 1, price: 2000, cgst: 9, sgst: 9 })]})];
    const r2 = calculateGstr3b(sales2, [], period);
    expect(r2).not.toBe(r1);
    expect(r2.outward.b2b.taxable).toBe(2000);
  });

  it('cache miss when filingDate changes', () => {
    const sales = [makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r1 = calculateGstr3b(sales, [], period, { filingDate: '2025-02-20', dueDate: '2025-01-20' });
    const r2 = calculateGstr3b(sales, [], period, { filingDate: '2025-03-20', dueDate: '2025-01-20' });
    expect(r2).not.toBe(r1);
    expect(r2.lateFee.daysLate).toBeGreaterThan(r1.lateFee.daysLate);
  });

  it('late fee populated when filingDate + dueDate provided', () => {
    const sales = [makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r = calculateGstr3b(sales, [], period, { filingDate: '2025-02-05', dueDate: '2025-01-20' });
    expect(r.lateFee.daysLate).toBe(16);
    expect(r.lateFee.cgst).toBe(400);
    expect(r.lateFee.total).toBe(800);
  });

  it('nil return (no sales + no purchases) → isNil=true late fee rate', () => {
    const r = calculateGstr3b([], [], period, { filingDate: '2025-01-25', dueDate: '2025-01-20' });
    expect(r.lateFee.isNil).toBe(true);
    expect(r.lateFee.cgst).toBe(50);
  });

  it('credit note to unregistered buyer goes to B2C bucket (subtracts)', () => {
    const sales = [makeInvoice({
      transactionType: 'credit_note', invoiceNumber: 'CN-B2C',
      buyerGst: '',
      items: [makeItem({ quantity: 1, price: 500, cgst: 9, sgst: 9 })]})];
    const r = calculateGstr3b(sales, [], period);
    expect(r.outward.b2c.taxable).toBe(-500);
    expect(r.outward.b2c.cgst).toBe(-45);
  });

  it('credit note to registered buyer goes to B2B bucket (subtracts)', () => {
    const sales = [makeInvoice({
      transactionType: 'credit_note', invoiceNumber: 'CN-B2B',
      buyerGst: '27XYZAB5678C1Z9',
      items: [makeItem({ quantity: 1, price: 500, cgst: 9, sgst: 9 })]})];
    const r = calculateGstr3b(sales, [], period);
    expect(r.outward.b2b.taxable).toBe(-500);
  });

  it('credit note for export goes to exports bucket (subtracts)', () => {
    const sales = [makeInvoice({
      transactionType: 'credit_note', invoiceNumber: 'CN-EXP',
      isExport: true,
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '96-Other Territory',
      items: [makeItem({ quantity: 1, price: 5000, igst: 18 })]})];
    const r = calculateGstr3b(sales, [], period);
    expect(r.outward.exports.taxable).toBe(-5000);
  });

  it('purchase_debit_note reverses ITC (subtracts from itc.available)', () => {
    const purchases = [makeInvoice({
      transactionType: 'purchase_debit_note', invoiceNumber: 'PDN-1',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r = calculateGstr3b([], purchases, period);
    expect(r.itc.available.cgst).toBe(-90);
    expect(r.itc.available.sgst).toBe(-90);
  });

  it('non-RCM purchase adds to ITC available', () => {
    const purchases = [makeInvoice({
      transactionType: 'purchase', invoiceNumber: 'PUR-1',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r = calculateGstr3b([], purchases, period);
    expect(r.itc.available.cgst).toBe(90);
    expect(r.itc.available.sgst).toBe(90);
  });

  it('output tax includes debit notes + exports', () => {
    const sales = [
      makeInvoice({
        id: 's1', invoiceNumber: 'INV-1',
        items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]}),
      makeInvoice({
        id: 's2', invoiceNumber: 'INV-2', transactionType: 'debit_note',
        items: [makeItem({ quantity: 1, price: 500, cgst: 9, sgst: 9 })]}),
      makeInvoice({
        id: 's3', invoiceNumber: 'INV-3', isExport: true,
        exportType: 'igst',
        sellerGst: '27ABCDE1234F1Z5', placeOfSupply: '96-Other Territory',
        items: [makeItem({ quantity: 1, price: 5000, igst: 18 })]}),
    ];
    const r = calculateGstr3b(sales, [], period);
    expect(r.taxPayable.output.cgst).toBe(90 + 45); 
    expect(r.taxPayable.output.igst).toBe(900); 
    expect(r.taxPayable.output.taxable).toBe(1000 + 500 + 5000);
  });

  it('ITC closing carries forward excess credit', () => {
    const sales = [makeInvoice({
      items: [makeItem({ quantity: 1, price: 100, cgst: 9, sgst: 9 })]})];
    const purchases = [makeInvoice({
      transactionType: 'purchase', invoiceNumber: 'PUR-1',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r = calculateGstr3b(sales, purchases, period);
    expect(r.taxPayable.itcUsed.cgst).toBe(9);
    expect(r.itc.closing.cgst).toBe(81);
    expect(r.taxPayable.netPayable.cgst).toBe(0);
  });

  it('excludes invoices outside the period (date filter)', () => {
    const sales = [
      makeInvoice({ id: 's1', date: '2025-01-15', invoiceNumber: 'INV-1', items: [makeItem({ cgst: 9, sgst: 9 })] }),
      makeInvoice({ id: 's2', date: '2025-02-15', invoiceNumber: 'INV-2', items: [makeItem({ cgst: 9, sgst: 9 })] }),
    ];
    const r = calculateGstr3b(sales, [], period);
    expect(r.outward.b2b.taxable).toBe(1000); 
  });

  it('handles RCM purchase with reverseCharge="YES" (case-insensitive)', () => {
    const purchases = [makeInvoice({
      transactionType: 'purchase', invoiceNumber: 'PUR-RCM',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      reverseCharge: 'YES', 
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r = calculateGstr3b([], purchases, period);
    expect(r.rcmInward.taxable).toBe(1000);
    expect(r.itcRcm.cgst).toBe(90);
    expect(r.itc.available.cgst).toBe(0);
    expect(r.taxPayable.output.cgst).toBe(90); 
    expect(r.taxPayable.rcmCash.cgst).toBe(90);
    expect(r.taxPayable.netPayable.cgst).toBe(90);
  });

  it('AUDIT FIX (F4 RCM unification): truthy raw variants (y/true/1/boolean) are RCM purchases', () => {
    const variants: unknown[] = ['y', 'true', '1', true];
    for (const rc of variants) {
      for (const stripTotals of [false, true]) {
        const purchases = [makeInvoice({
          transactionType: 'purchase', invoiceNumber: 'PUR-RCM-VAR',
          sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
          reverseCharge: rc as unknown as Invoice['reverseCharge'],
          items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
        if (stripTotals) delete (purchases[0] as { _totals?: unknown })._totals;
        const r = calculateGstr3b([], purchases, period);
        expect(r.rcmInward.taxable, `reverseCharge=${String(rc)} stripTotals=${stripTotals}`).toBe(1000);
        expect(r.itcRcm.cgst, `reverseCharge=${String(rc)} stripTotals=${stripTotals}`).toBe(90);
        expect(r.itc.available.cgst, `reverseCharge=${String(rc)} stripTotals=${stripTotals}`).toBe(0);
        expect(r.taxPayable.rcmCash.cgst, `reverseCharge=${String(rc)} stripTotals=${stripTotals}`).toBe(90);
      }
    }
  });

  it('AUDIT FIX (F4 RCM unification): RCM sale variants strip output tax heads', () => {
    for (const rc of ['y', 'true', '1'] as unknown[]) {
      const sales = [makeInvoice({
        transactionType: 'sale', invoiceNumber: 'INV-RCM-SALE',
        reverseCharge: rc as unknown as Invoice['reverseCharge'],
        items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
      const r = calculateGstr3b(sales, [], period);
      expect(r.outward.b2b.taxable, `reverseCharge=${String(rc)}`).toBe(1000);
      expect(r.outward.b2b.cgst, `reverseCharge=${String(rc)}`).toBe(0);
      expect(r.outward.b2b.sgst, `reverseCharge=${String(rc)}`).toBe(0);
    }
  });
});

describe('buildGstr1Json — CDNUR + debit notes + exports', () => {
  const period = { year: '2025', month: '01' };

  it('CDNUR: credit note to unregistered inter-state > ₹2.5L goes to cdnur', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'CN-LARGE',
      transactionType: 'credit_note',
      buyerGst: '',
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka', 
      items: [makeItem({ quantity: 1, price: 300000, igst: 18 })]})];
    const r = buildGstr1Json(sales, '27ABCDE1234F1Z5', period);
    expect(r.cdnur.length).toBe(1);
    expect((r.cdnur[0] as { typ: string }).typ).toBe('C');
  });

  it('CDNUR: credit note to unregistered intra-state does NOT go to cdnur (intra-state)', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'CN-INTRA',
      transactionType: 'credit_note',
      buyerGst: '',
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '27-Maharashtra', 
      items: [makeItem({ quantity: 1, price: 300000, cgst: 9, sgst: 9 })]})];
    const r = buildGstr1Json(sales, '27ABCDE1234F1Z5', period);
    expect(r.cdnur.length).toBe(0);
  });

  it('CDNUR: credit note to unregistered inter-state < ₹2.5L does NOT go to cdnur', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'CN-SMALL',
      transactionType: 'credit_note',
      buyerGst: '',
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka',
      items: [makeItem({ quantity: 1, price: 50000, igst: 18 })]})];
    const r = buildGstr1Json(sales, '27ABCDE1234F1Z5', period);
    expect(r.cdnur.length).toBe(0);
  });

  it('CDNR: debit note to registered buyer goes to cdnr with typ=D', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'DN-1',
      transactionType: 'debit_note',
      buyerGst: '27XYZAB5678C1Z9',
      items: [makeItem({ quantity: 1, price: 500, cgst: 9, sgst: 9 })]})];
    const r = buildGstr1Json(sales, '27ABCDE1234F1Z5', period);
    expect(r.cdnr.length).toBe(1);
    expect((r.cdnr[0] as { typ: string }).typ).toBe('D');
  });

  it('CDNUR: debit note to unregistered inter-state > ₹2.5L goes to cdnur with typ=D', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'DN-LARGE',
      transactionType: 'debit_note',
      buyerGst: '',
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka',
      items: [makeItem({ quantity: 1, price: 300000, igst: 18 })]})];
    const r = buildGstr1Json(sales, '27ABCDE1234F1Z5', period);
    expect(r.cdnur.length).toBe(1);
    expect((r.cdnur[0] as { typ: string }).typ).toBe('D');
  });

  it('EXP: export with IGST goes to exp with typ=EXPWP', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'EXP-IGST',
      isExport: true, exportType: 'igst',
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '96-Other Territory',
      items: [makeItem({ quantity: 1, price: 5000, igst: 18 })]})];
    const r = buildGstr1Json(sales, '27ABCDE1234F1Z5', period);
    expect(r.exp.length).toBe(1);
    expect((r.exp[0] as { typ: string }).typ).toBe('EXPWP');
  });

  it('EXP: export under LUT (no IGST) goes to exp with typ=EXPWOP', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'EXP-LUT',
      isExport: true, exportType: 'lut',
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '96-Other Territory',
      items: [makeItem({ quantity: 1, price: 5000, igst: 0 })]})];
    const r = buildGstr1Json(sales, '27ABCDE1234F1Z5', period);
    expect(r.exp.length).toBe(1);
    expect((r.exp[0] as { typ: string }).typ).toBe('EXPWOP');
  });

  it('HSN summary aggregates items with different HSNs into separate rows', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'INV-MULTI',
      buyerGst: '27XYZAB5678C1Z9',
      items: [
        makeItem({ id: 'i1', hsn: '4804', quantity: 2, price: 100, cgst: 2.5, sgst: 2.5 }),
        makeItem({ id: 'i2', hsn: '4805', quantity: 1, price: 200, cgst: 2.5, sgst: 2.5 }),
      ]})];
    const r = buildGstr1Json(sales, '27ABCDE1234F1Z5', period);
    expect(r.hsn.data.length).toBe(2);
  });

  it('HSN summary aggregates items with same HSN but different UQC into separate rows', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'INV-UQC',
      buyerGst: '27XYZAB5678C1Z9',
      items: [
        makeItem({ id: 'i1', hsn: '4804', unit: 'Nos', quantity: 2, price: 100, cgst: 2.5, sgst: 2.5 }),
        makeItem({ id: 'i2', hsn: '4804', unit: 'KGS', quantity: 1, price: 200, cgst: 2.5, sgst: 2.5 }),
      ]})];
    const r = buildGstr1Json(sales, '27ABCDE1234F1Z5', period);
    expect(r.hsn.data.length).toBe(2);
    const uqcs = r.hsn.data.map(d => (d as { uqc: string }).uqc);
    expect(uqcs).toContain('NOS');
    expect(uqcs).toContain('KGS');
  });

  it('HSN summary with inter-state sale coerces CGST+SGST → IGST', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'INV-INTER',
      buyerGst: '27XYZAB5678C1Z9',
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka', 
      items: [makeItem({ hsn: '4804', quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r = buildGstr1Json(sales, '27ABCDE1234F1Z5', period);
    const hsn = r.hsn.data[0] as { num: string; camt: number; samt: number; iamt: number };
    expect(hsn.camt).toBe(0);
    expect(hsn.samt).toBe(0);
    expect(hsn.iamt).toBe(180);
  });

  it('HSN summary with intra-state sale keeps CGST+SGST (no coercion)', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'INV-INTRA',
      buyerGst: '27XYZAB5678C1Z9',
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '27-Maharashtra', 
      items: [makeItem({ hsn: '4804', quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r = buildGstr1Json(sales, '27ABCDE1234F1Z5', period);
    const hsn = r.hsn.data[0] as { num: string; camt: number; samt: number; iamt: number };
    expect(hsn.camt).toBe(90);
    expect(hsn.samt).toBe(90);
    expect(hsn.iamt).toBe(0);
  });

  it('nil-rated quotation is excluded from nil count', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'QUOT-1',
      transactionType: 'quotation',
      buyerGst: '',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 0, sgst: 0 })]})];
    const r = buildGstr1Json(sales, '27ABCDE1234F1Z5', period);
    expect(r.nil.inv.unreg).toBe(0);
    expect(r.nil.inv.reg).toBe(0);
  });

  it('nil-rated sale to unregistered buyer counted in nil.inv.unreg', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'NIL-U',
      buyerGst: '',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 0, sgst: 0 })]})];
    const r = buildGstr1Json(sales, '27ABCDE1234F1Z5', period);
    expect(r.nil.inv.unreg).toBe(1000);
  });

  it('nil-rated sale to registered buyer counted in nil.inv.reg', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'NIL-R',
      buyerGst: '27XYZAB5678C1Z9',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 0, sgst: 0 })]})];
    const r = buildGstr1Json(sales, '27ABCDE1234F1Z5', period);
    expect(r.nil.inv.reg).toBe(1000);
  });

  it('HSN with manualTotal (per-item override) uses manualTotal for apportionment', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'INV-MANUAL',
      buyerGst: '27XYZAB5678C1Z9',
      items: [makeItem({
        id: 'i1', hsn: '4804', quantity: 2, price: 100, cgst: 2.5, sgst: 2.5,
        manualTotal: 250, 
      })]})];
    const r = buildGstr1Json(sales, '27ABCDE1234F1Z5', period);
    const hsn = r.hsn.data[0] as { num: string; txval: number };
    expect(hsn.txval).toBe(250);
  });

  it('buildGstr1Json returns hsnB2b + hsnB2c arrays alongside the combined hsn', () => {
    const sales = [
      makeInvoice({
        invoiceNumber: 'INV-B2B',
        buyerGst: '27XYZAB5678C1Z9',
        items: [makeItem({ hsn: '4804', quantity: 1, price: 1000, cgst: 2.5, sgst: 2.5 })]}),
      makeInvoice({
        invoiceNumber: 'INV-B2C',
        buyerGst: '',
        items: [makeItem({ hsn: '4804', quantity: 1, price: 500, cgst: 2.5, sgst: 2.5 })]}),
    ];
    const r = buildGstr1Json(sales, '27ABCDE1234F1Z5', period);
    expect(Array.isArray(r.hsn.data)).toBe(true);
    expect(Array.isArray(r.hsnB2b.data)).toBe(true);
    expect(Array.isArray(r.hsnB2c.data)).toBe(true);
    expect(r.hsn.data.length).toBe(1);
    expect(r.hsnB2b.data.length).toBe(1);
    const b2bRow = r.hsnB2b.data[0] as { num: string; txval: number };
    expect(b2bRow.num).toBe('4804');
    expect(b2bRow.txval).toBe(1000);
    expect(r.hsnB2c.data.length).toBe(1);
    const b2cRow = r.hsnB2c.data[0] as { num: string; txval: number };
    expect(b2cRow.num).toBe('4804');
    expect(b2cRow.txval).toBe(500);
    const combinedRow = r.hsn.data[0] as { txval: number };
    expect(combinedRow.txval).toBe(1500);
  });

  it('buildGstr1Json excludes exports from both hsnB2b and hsnB2c (kept in combined hsn)', () => {
    const sales = [
      makeInvoice({
        invoiceNumber: 'INV-EXP',
        buyerGst: '', 
        isExport: true,
        items: [makeItem({ hsn: '4804', quantity: 1, price: 2000, igst: 5 })]}),
    ];
    const r = buildGstr1Json(sales, '27ABCDE1234F1Z5', period);
    expect(r.hsn.data.length).toBe(1);
    expect(r.hsnB2b.data.length).toBe(0);
    expect(r.hsnB2c.data.length).toBe(0);
  });

  it('buildGstr1Json hsnB2b captures credit notes to registered buyers (sign-reduced)', () => {
    const sales = [
      makeInvoice({
        invoiceNumber: 'INV-B2B-1',
        buyerGst: '27XYZAB5678C1Z9',
        items: [makeItem({ hsn: '4804', quantity: 1, price: 1000, cgst: 2.5, sgst: 2.5 })]}),
      makeInvoice({
        invoiceNumber: 'CN-B2B-1',
        transactionType: 'credit_note',
        buyerGst: '27XYZAB5678C1Z9',
        items: [makeItem({ hsn: '4804', quantity: 1, price: 200, cgst: 2.5, sgst: 2.5 })]}),
    ];
    const r = buildGstr1Json(sales, '27ABCDE1234F1Z5', period);
    expect(r.hsnB2b.data.length).toBe(1);
    const b2bRow = r.hsnB2b.data[0] as { num: string; txval: number };
    expect(b2bRow.num).toBe('4804');
    expect(b2bRow.txval).toBe(800);
    expect(r.hsnB2c.data.length).toBe(0);
  });

  it('buildNilReturnJson returns hsnB2b + hsnB2c empty arrays (shape parity)', () => {
    const r = buildNilReturnJson('27ABCDE1234F1Z5', { year: '2025', month: '04' });
    expect(r.hsnB2b).toBeDefined();
    expect(r.hsnB2c).toBeDefined();
    expect(r.hsnB2b.data).toEqual([]);
    expect(r.hsnB2c.data).toEqual([]);
  });

  it('UQC mapping: various unit names map to GSTN codes', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'INV-UQC-MAP',
      buyerGst: '27XYZAB5678C1Z9',
      items: [
        makeItem({ id: 'i1', hsn: '4804', unit: 'BOX', quantity: 1, price: 100, cgst: 0, sgst: 0 }),
        makeItem({ id: 'i2', hsn: '4805', unit: 'PCS', quantity: 1, price: 100, cgst: 0, sgst: 0 }),
        makeItem({ id: 'i3', hsn: '4806', unit: 'unknown-unit', quantity: 1, price: 100, cgst: 0, sgst: 0 }),
      ]})];
    const r = buildGstr1Json(sales, '27ABCDE1234F1Z5', period);
    const uqcs = r.hsn.data.map(d => (d as { uqc: string }).uqc);
    expect(uqcs).toContain('BOX');
    expect(uqcs).toContain('NOS'); 
    expect(uqcs).toContain('OTH'); 
  });

  it('B2CL: inter-state unregistered <= ₹2.5L goes to b2cs (not b2cl)', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'INV-SMALL',
      buyerGst: '',
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka', 
      items: [makeItem({ quantity: 1, price: 50000, igst: 18 })]})];
    const r = buildGstr1Json(sales, '27ABCDE1234F1Z5', period);
    expect(r.b2cl.length).toBe(0);
    expect(r.b2cs.length).toBe(1);
  });

  it('excludes invoices outside the period', () => {
    const sales = [makeInvoice({
      date: '2025-02-15', 
      invoiceNumber: 'INV-OUT',
      buyerGst: '27XYZAB5678C1Z9',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r = buildGstr1Json(sales, '27ABCDE1234F1Z5', period);
    expect(r.b2b.length).toBe(0);
    expect(r.b2cs.length).toBe(0);
  });

  it('fp field is period as MMYYYY (GSTN format)', () => {
    const r = buildGstr1Json([], '27ABCDE1234F1Z5', { year: '2025', month: '03' });
    expect(r.fp).toBe('032025');
  });

  it('fp zero-pads an unpadded month (month < 10) [REMEDIATION P2.10]', () => {
    const r = buildGstr1Json([], '27ABCDE1234F1Z5', { year: '2025', month: '3' });
    expect(r.fp).toBe('032025');
    const nil = buildNilReturnJson('27ABCDE1234F1Z5', { year: '2025', month: '7' });
    expect(nil.fp).toBe('072025');
  });

  it('missing POS + seller GSTIN → warning present, pos NOT fabricated as "00" [REMEDIATION P2.10]', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'INV-NOPOS',
      buyerGst: '27XYZAB5678C1Z9',
      sellerGst: '',
      placeOfSupply: '',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r = buildGstr1Json(sales, '27ABCDE1234F1Z5', period);
    const inv = (r.b2b[0] as { inv: Array<{ pos: string }> }).inv[0];
    expect(inv.pos).toBe('');
    expect(r.warnings.some(w => w.invoiceNumber === 'INV-NOPOS' && /place of supply/i.test(w.reason))).toBe(true);
  });

  it('POS present → derived normally with no warning (control for P2.10)', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'INV-POS',
      buyerGst: '27XYZAB5678C1Z9',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r = buildGstr1Json(sales, '27ABCDE1234F1Z5', period);
    const inv = (r.b2b[0] as { inv: Array<{ pos: string }> }).inv[0];
    expect(inv.pos).toBe('27');
    expect(r.warnings.some(w => /place of supply/i.test(w.reason))).toBe(false);
  });

  it('negative manualTotal credit-note line apportioned in HSN summary identically to engine totals [REMEDIATION P2.8]', () => {
    const inv = makeInvoice({
      invoiceNumber: 'CN-NEGTOTAL',
      transactionType: 'credit_note',
      buyerGst: '27XYZAB5678C1Z9',
      items: [makeItem({ hsn: '1234', quantity: 1, price: 1000, manualTotal: -1000, cgst: 9, sgst: 9 })]});
    const r = buildGstr1Json([inv], '27ABCDE1234F1Z5', period);
    expect(inv._totals!.taxableAmount).toBe(-1000);
    expect(inv._totals!.totalCgst).toBe(-90);
    expect(inv._totals!.totalSgst).toBe(-90);
    const row = r.hsn.data.find(d => d.num === '1234');
    expect(row).toBeDefined();
    expect(row!.txval).toBe(inv._totals!.taxableAmount);
    expect(row!.camt).toBe(inv._totals!.totalCgst);
    expect(row!.samt).toBe(inv._totals!.totalSgst);
  });

  it('gstin field echoes the input gstin', () => {
    const r = buildGstr1Json([], '27ABCDE1234F1Z5', period);
    expect(r.gstin).toBe('27ABCDE1234F1Z5');
  });

  it('empty ledger produces empty arrays + zero nil counts', () => {
    const r = buildGstr1Json([], '27ABCDE1234F1Z5', period);
    expect(r.b2b).toEqual([]);
    expect(r.b2cl).toEqual([]);
    expect(r.b2cs).toEqual([]);
    expect(r.cdnr).toEqual([]);
    expect(r.cdnur).toEqual([]);
    expect(r.exp).toEqual([]);
    expect(r.nil.inv.unreg).toBe(0);
    expect(r.nil.inv.reg).toBe(0);
    expect(r.hsn.data).toEqual([]);
    expect(r.warnings).toEqual([]);
  });

  it('RCM sale (reverseCharge=Yes) sets rchrg=Y in B2B', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'INV-RCM',
      buyerGst: '27XYZAB5678C1Z9',
      reverseCharge: 'Yes',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r = buildGstr1Json(sales, '27ABCDE1234F1Z5', period);
    const inv = (r.b2b[0] as { inv: Array<{ rchrg: string }> }).inv[0];
    expect(inv.rchrg).toBe('Y');
  });

  it('non-RCM sale sets rchrg=N in B2B', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'INV-NON-RCM',
      buyerGst: '27XYZAB5678C1Z9',
      reverseCharge: 'No',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r = buildGstr1Json(sales, '27ABCDE1234F1Z5', period);
    const inv = (r.b2b[0] as { inv: Array<{ rchrg: string }> }).inv[0];
    expect(inv.rchrg).toBe('N');
  });

  it('HSN data-loss guard: inter-state item with BOTH IGST AND CGST+SGST (data-entry error)', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'INV-DATA-LOSS',
      buyerGst: '27XYZAB5678C1Z9',
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka', 
      items: [makeItem({ hsn: '4804', quantity: 1, price: 1000, igst: 10, cgst: 9, sgst: 9 })]})];
    const r = buildGstr1Json(sales, '27ABCDE1234F1Z5', period);
    const hsn = r.hsn.data[0] as { num: string; iamt: number; camt: number; samt: number };
    expect(hsn.iamt).toBe(280);
    expect(hsn.camt).toBe(0);
    expect(hsn.samt).toBe(0);
  });

  it('HSN inter-state: intra-state item with IGST only → coerced to CGST+SGST', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'INV-INTRA-IGST',
      buyerGst: '27XYZAB5678C1Z9',
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '27-Maharashtra', 
      items: [makeItem({ hsn: '4804', quantity: 1, price: 1000, igst: 18, cgst: 0, sgst: 0 })]})];
    const r = buildGstr1Json(sales, '27ABCDE1234F1Z5', period);
    const hsn = r.hsn.data[0] as { num: string; iamt: number; camt: number; samt: number };
    expect(hsn.iamt).toBe(0);
    expect(hsn.camt).toBe(90);
    expect(hsn.samt).toBe(90);
  });
});

describe('buildNilReturnJson', () => {
  it('returns the nil-return JSON shape with flag=N', () => {
    const r = buildNilReturnJson('27ABCDE1234F1Z5', { year: '2025', month: '01' });
    expect(r.gstin).toBe('27ABCDE1234F1Z5');
    expect(r.fp).toBe('012025');
    expect(r.b2b).toEqual([]);
    expect(r.b2cl).toEqual([]);
    expect(r.b2cs).toEqual([]);
    expect(r.cdnr).toEqual([]);
    expect(r.exp).toEqual([]);
    expect(r.nil.inv.unreg).toBe(0);
    expect(r.hsn.data).toEqual([]);
    expect(r.flag).toBe('N');
  });
});

describe('calculateGstr9', () => {
  it('returns skeleton result for invalid FY', () => {
    const r = calculateGstr9([], [], 'invalid');
    expect(r.partI.gstin).toBe('');
    expect(r.partI.fy).toBe('invalid');
    expect(r.itcAvailable.cgst).toBe(0);
    expect(r.partIII.outwardSupplies.b2b.taxable).toBe(0);
    expect(r.partVII).toEqual([]);
  });

  it('returns skeleton result for null FY', () => {
    const r = calculateGstr9([], [], null as unknown as string);
    expect(r.partI.fy).toBeNull();
    expect(r.partVII).toEqual([]);
  });

  it('Part I: gstin + legalName from activeCompany', () => {
    const company: Company = {
      id: 'c1', name: 'Acme Corp', gstNo: '27ABCDE1234F1Z5',
      panNo: '', udyogAadhaar: '', address: '', bankDetails: '',
      defaultNotes: '', terms: '', logo: null,
      ledger: [], parties: [], products: [], templates: []} as Company;
    const r = calculateGstr9([], [], '2024-25', company);
    expect(r.partI.gstin).toBe('27ABCDE1234F1Z5');
    expect(r.partI.legalName).toBe('Acme Corp');
    expect(r.partI.tradeName).toBe('Acme Corp');
  });

  it('Part I: tradeName falls back to name when tradeName is absent', () => {
    const company: Company = {
      id: 'c1', name: 'Acme Corp', gstNo: '27ABCDE1234F1Z5',
      panNo: '', udyogAadhaar: '', address: '', bankDetails: '',
      defaultNotes: '', terms: '', logo: null,
      ledger: [], parties: [], products: [], templates: []} as Company;
    const r = calculateGstr9([], [], '2024-25', company);
    expect(r.partI.tradeName).toBe('Acme Corp');
  });

  it('Part I: tradeName uses custom tradeName when present', () => {
    const company: Company = {
      id: 'c1', name: 'Acme Corp', gstNo: '27ABCDE1234F1Z5',
      panNo: '', udyogAadhaar: '', address: '', bankDetails: '',
      defaultNotes: '', terms: '', logo: null,
      ledger: [], parties: [], products: [], templates: [],
      tradeName: 'Acme Trade Name'} as unknown as Company;
    const r = calculateGstr9([], [], '2024-25', company);
    expect(r.partI.tradeName).toBe('Acme Trade Name');
  });

  it('Part III: B2B sales aggregated across FY', () => {
    const sales = [
      makeInvoice({ id: 's1', date: '2024-04-15', invoiceNumber: 'INV-1', items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })] }),
      makeInvoice({ id: 's2', date: '2025-02-15', invoiceNumber: 'INV-2', items: [makeItem({ quantity: 1, price: 2000, cgst: 9, sgst: 9 })] }),
    ];
    const r = calculateGstr9(sales, [], '2024-25');
    expect(r.partIII.outwardSupplies.b2b.taxable).toBe(3000);
    expect(r.partIII.outwardSupplies.b2b.cgst).toBe(270);
  });

  it('Part III: B2C sales aggregated', () => {
    const sales = [makeInvoice({
      id: 's1', date: '2024-04-15', invoiceNumber: 'INV-1',
      buyerGst: '',
      items: [makeItem({ quantity: 1, price: 500, cgst: 9, sgst: 9 })]})];
    const r = calculateGstr9(sales, [], '2024-25');
    expect(r.partIII.outwardSupplies.b2c.taxable).toBe(500);
  });

  it('Part III: exports aggregated', () => {
    const sales = [makeInvoice({
      id: 's1', date: '2024-04-15', invoiceNumber: 'EXP-1',
      isExport: true,
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '96-Other Territory',
      items: [makeItem({ quantity: 1, price: 5000, igst: 18 })]})];
    const r = calculateGstr9(sales, [], '2024-25');
    expect(r.partIII.outwardSupplies.exports.taxable).toBe(5000);
  });

  it('Part III: credit notes aggregated (positive items ADD to bucket)', () => {
    const sales = [
      makeInvoice({ id: 's1', date: '2024-04-15', invoiceNumber: 'INV-1', items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })] }),
      makeInvoice({ id: 'cn1', date: '2024-05-15', invoiceNumber: 'CN-1', transactionType: 'credit_note', items: [makeItem({ quantity: 1, price: 200, cgst: 9, sgst: 9 })] }),
    ];
    const r = calculateGstr9(sales, [], '2024-25');
    expect(r.partIII.outwardSupplies.creditNotes.taxable).toBe(200);
  });

  it('Part III: debit notes aggregated into debitNotes bucket', () => {
    const sales = [makeInvoice({
      id: 'dn1', date: '2024-04-15', invoiceNumber: 'DN-1',
      transactionType: 'debit_note',
      items: [makeItem({ quantity: 1, price: 500, cgst: 9, sgst: 9 })]})];
    const r = calculateGstr9(sales, [], '2024-25');
    expect(r.partIII.outwardSupplies.debitNotes.taxable).toBe(500);
  });

  it('Part III: purchases aggregated (non-RCM)', () => {
    const purchases = [makeInvoice({
      id: 'p1', date: '2024-04-15', invoiceNumber: 'PUR-1',
      transactionType: 'purchase',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r = calculateGstr9([], purchases, '2024-25');
    expect(r.partIII.inwardSupplies.purchases.taxable).toBe(1000);
    expect(r.partIII.inwardSupplies.purchases.cgst).toBe(90);
  });

  it('Part III: RCM purchases aggregated into rcm bucket', () => {
    const purchases = [makeInvoice({
      id: 'p1', date: '2024-04-15', invoiceNumber: 'PUR-RCM',
      transactionType: 'purchase',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      reverseCharge: 'Yes',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r = calculateGstr9([], purchases, '2024-25');
    expect(r.partIII.inwardSupplies.rcm.taxable).toBe(1000);
  });

  it('AUDIT FIX (F4 RCM unification): Part III rcm bucket catches truthy raw variants (y/true/1/boolean)', () => {
    for (const rc of ['y', 'true', '1', true] as unknown[]) {
      const purchases = [makeInvoice({
        id: 'p1', date: '2024-04-15', invoiceNumber: 'PUR-RCM-VAR',
        transactionType: 'purchase',
        sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
        reverseCharge: rc as unknown as Invoice['reverseCharge'],
        items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
      const r = calculateGstr9([], purchases, '2024-25');
      expect(r.partIII.inwardSupplies.rcm.taxable, `reverseCharge=${String(rc)}`).toBe(1000);
      expect(r.partIII.inwardSupplies.purchases.taxable, `reverseCharge=${String(rc)}`).toBe(0);
    }
  });

  it('Part III: purchase debit note reverses purchases (subtracts)', () => {
    const purchases = [makeInvoice({
      id: 'pdn1', date: '2024-04-15', invoiceNumber: 'PDN-1',
      transactionType: 'purchase_debit_note',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      items: [makeItem({ quantity: 1, price: 500, cgst: 9, sgst: 9 })]})];
    const r = calculateGstr9([], purchases, '2024-25');
    expect(r.partIII.inwardSupplies.purchases.taxable).toBe(-500);
  });

  it('Part V: outputTaxLiability excludes RCM self-charge', () => {
    const sales = [makeInvoice({
      id: 's1', date: '2024-04-15', invoiceNumber: 'INV-1',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const purchases = [makeInvoice({
      id: 'p1', date: '2024-04-15', invoiceNumber: 'PUR-RCM',
      transactionType: 'purchase',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      reverseCharge: 'Yes',
      items: [makeItem({ quantity: 1, price: 500, cgst: 9, sgst: 9 })]})];
    const r = calculateGstr9(sales, purchases, '2024-25');
    expect(r.outputTax.cgst).toBe(90);
    expect(r.partV.rcmTaxPayable.cgst).toBe(45);
  });

  it('Part V: closingItc carries forward excess credit', () => {
    const sales = [makeInvoice({
      id: 's1', date: '2024-04-15', invoiceNumber: 'INV-1',
      items: [makeItem({ quantity: 1, price: 100, cgst: 9, sgst: 9 })]})];
    const purchases = [makeInvoice({
      id: 'p1', date: '2024-04-15', invoiceNumber: 'PUR-1',
      transactionType: 'purchase',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r = calculateGstr9(sales, purchases, '2024-25');
    expect(r.partV.closingItc.cgst).toBe(81);
  });

  it('Part VII: HSN summary aggregates outward supplies', () => {
    const sales = [makeInvoice({
      id: 's1', date: '2024-04-15', invoiceNumber: 'INV-1',
      buyerGst: '27XYZAB5678C1Z9',
      items: [makeItem({ hsn: '4804', quantity: 2, price: 100, cgst: 2.5, sgst: 2.5 })]})];
    const r = calculateGstr9(sales, [], '2024-25');
    expect(r.partVII.length).toBe(1);
    const hsn = r.partVII[0];
    expect(hsn.hsn).toBe('4804');
    expect(hsn.qty).toBe(2);
    expect(hsn.taxable).toBe(200);
    expect(hsn.cgst).toBe(5);
  });

  it('Part VII: excludes quotations from HSN summary', () => {
    const sales = [makeInvoice({
      id: 'q1', date: '2024-04-15', invoiceNumber: 'QUOT-1',
      transactionType: 'quotation',
      items: [makeItem({ hsn: '4804', quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r = calculateGstr9(sales, [], '2024-25');
    expect(r.partVII).toEqual([]);
  });

  it('Part VII: credit notes use sign=-1 (reduce HSN totals)', () => {
    const sales = [
      makeInvoice({ id: 's1', date: '2024-04-15', invoiceNumber: 'INV-1', buyerGst: '27XYZAB5678C1Z9', items: [makeItem({ hsn: '4804', quantity: 2, price: 100, cgst: 2.5, sgst: 2.5 })] }),
      makeInvoice({ id: 'cn1', date: '2024-05-15', invoiceNumber: 'CN-1', transactionType: 'credit_note', buyerGst: '27XYZAB5678C1Z9', items: [makeItem({ hsn: '4804', quantity: 1, price: 100, cgst: 2.5, sgst: 2.5 })] }),
    ];
    const r = calculateGstr9(sales, [], '2024-25');
    expect(r.partVII.length).toBe(1);
    expect(r.partVII[0].qty).toBe(1);
    expect(r.partVII[0].taxable).toBe(100);
  });

  it('Part VI: trans1Itc + trans2Itc default to 0', () => {
    const r = calculateGstr9([], [], '2024-25');
    expect(r.partVI.trans1Itc).toBe(0);
    expect(r.partVI.trans2Itc).toBe(0);
  });

  it('returns cached result on second call with same ledger + FY', () => {
    const sales = [makeInvoice({
      id: 's1', date: '2024-04-15', invoiceNumber: 'INV-1',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r1 = calculateGstr9(sales, [], '2024-25');
    const r2 = calculateGstr9(sales, [], '2024-25');
    expect(r2).toBe(r1);
  });

  it('cache miss when ledger content changes', () => {
    const sales1 = [makeInvoice({
      id: 's1', date: '2024-04-15', invoiceNumber: 'INV-1',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r1 = calculateGstr9(sales1, [], '2024-25');
    const sales2 = [makeInvoice({
      id: 's2', date: '2024-04-15', invoiceNumber: 'INV-2',
      items: [makeItem({ quantity: 1, price: 2000, cgst: 9, sgst: 9 })]})];
    const r2 = calculateGstr9(sales2, [], '2024-25');
    expect(r2).not.toBe(r1);
  });

  it('handles 4-digit end year FY format (2024-2025)', () => {
    const sales = [makeInvoice({
      id: 's1', date: '2024-04-15', invoiceNumber: 'INV-1',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r = calculateGstr9(sales, [], '2024-2025');
    expect(r.partIII.outwardSupplies.b2b.taxable).toBe(1000);
  });

  it('Part VII: HSN with inter-state coercion (CGST+SGST → IGST)', () => {
    const sales = [makeInvoice({
      id: 's1', date: '2024-04-15', invoiceNumber: 'INV-INTER',
      buyerGst: '27XYZAB5678C1Z9',
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka', 
      items: [makeItem({ hsn: '4804', quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r = calculateGstr9(sales, [], '2024-25');
    const hsn = r.partVII[0];
    expect(hsn.cgst).toBe(0);
    expect(hsn.sgst).toBe(0);
    expect(hsn.igst).toBe(180);
  });

  it('Part VII: HSN data-loss guard (both IGST AND CGST+SGST present on inter-state)', () => {
    const sales = [makeInvoice({
      id: 's1', date: '2024-04-15', invoiceNumber: 'INV-DATA-LOSS',
      buyerGst: '27XYZAB5678C1Z9',
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka', 
      items: [makeItem({ hsn: '4804', quantity: 1, price: 1000, igst: 10, cgst: 9, sgst: 9 })]})];
    const r = calculateGstr9(sales, [], '2024-25');
    const hsn = r.partVII[0];
    expect(hsn.igst).toBe(280);
    expect(hsn.cgst).toBe(0);
    expect(hsn.sgst).toBe(0);
  });
});

describe('calculateGstr9 — cache eviction', () => {
  it('evicts the oldest FY entry when periodMap grows past 10', () => {
    const sales = [makeInvoice({
      id: 's1', date: '2024-04-15', invoiceNumber: 'INV-1',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    for (let y = 2010; y <= 2025; y++) {
      const fy = `${y}-${String(y + 1).slice(2)}`;
      calculateGstr9(sales, [], fy);
    }
    const r1 = calculateGstr9(sales, [], '2024-25');
    const r2 = calculateGstr9(sales, [], '2024-25');
    expect(r2).toBe(r1);
  });
});

describe('calculateGstr9c — additional scenarios', () => {
  it('returns skeleton for invalid FY', () => {
    const r = calculateGstr9c([], [], 'invalid');
    expect(r.partA.turnover.books).toBe(0);
    expect(r.partA.turnover.returns).toBe(0);
    expect(r.partA.turnover.diff).toBe(0);
    expect(r.partA.itc.books).toBe(0);
    expect(r.partA.taxPayable.books).toBe(0);
    expect(r.partA.taxPaid.books).toBe(0);
    expect(r.partA.refundClaimed.books).toBe(0);
    expect(r.partB).toEqual({});
  });

  it('returns skeleton for null FY', () => {
    const r = calculateGstr9c([], [], null as unknown as string);
    expect(r.partA.turnover.books).toBe(0);
    expect(r.partB).toEqual({});
  });

  it('books turnover nets credit notes (sales + debit notes − credit notes)', () => {
    const fy = '2024-25';
    const sales = [
      makeInvoice({ id: 's1', date: '2024-04-15', invoiceNumber: 'INV-1', items: [makeItem({ quantity: 1, price: 2000, cgst: 9, sgst: 9 })] }),
      makeInvoice({ id: 'cn1', date: '2024-05-15', invoiceNumber: 'CN-1', transactionType: 'credit_note', items: [makeItem({ quantity: 1, price: 500, cgst: 9, sgst: 9 })] }),
    ];
    const r = calculateGstr9c(sales, [], fy);
    expect(r.partA.turnover.books).toBe(1500);
  });

  it('books tax payable = sum of all tax heads (signed)', () => {
    const fy = '2024-25';
    const sales = [makeInvoice({
      id: 's1', date: '2024-04-15', invoiceNumber: 'INV-1',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r = calculateGstr9c(sales, [], fy);
    expect(r.partA.taxPayable.books).toBe(180);
  });

  it('books ITC = sum of purchase tax heads (signed)', () => {
    const fy = '2024-25';
    const purchases = [makeInvoice({
      id: 'p1', date: '2024-04-15', invoiceNumber: 'PUR-1',
      transactionType: 'purchase',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r = calculateGstr9c([], purchases, fy);
    expect(r.partA.itc.books).toBe(180);
  });

  it('books ITC clamped to >= 0 (purchase debit notes with positive totals ADD, not subtract)', () => {
    const fy = '2024-25';
    const purchases = [makeInvoice({
      id: 'pdn1', date: '2024-04-15', invoiceNumber: 'PDN-1',
      transactionType: 'purchase_debit_note',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r = calculateGstr9c([], purchases, fy);
    expect(r.partA.itc.books).toBe(180);
  });

  it('refundClaimed returns-side uses refundsFiled option', () => {
    const fy = '2024-25';
    const r = calculateGstr9c([], [], fy, undefined, { refundsFiled: 5000 });
    expect(r.partA.refundClaimed.returns).toBe(5000);
  });

  it('refundClaimed defaults to 0 when refundsFiled not provided', () => {
    const fy = '2024-25';
    const r = calculateGstr9c([], [], fy);
    expect(r.partA.refundClaimed.returns).toBe(0);
    expect(r.partA.refundClaimed.books).toBe(0);
  });

  it('blocked ITC proportionally subtracted from each head', () => {
    const fy = '2024-25';
    const purchases = [makeInvoice({
      id: 'p1', date: '2024-04-15', invoiceNumber: 'PUR-1',
      transactionType: 'purchase',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r = calculateGstr9c([], purchases, fy, undefined, { blockedItc: 90 });
    expect(r.partA.itc.books).toBe(90);
  });

  it('returns-side turnover = GSTR-9 outputTax.taxable', () => {
    const fy = '2024-25';
    const sales = [makeInvoice({
      id: 's1', date: '2024-04-15', invoiceNumber: 'INV-1',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r = calculateGstr9c(sales, [], fy);
    expect(r.partA.turnover.returns).toBe(1000);
  });

  it('diff = books - returns for each row', () => {
    const fy = '2024-25';
    const sales = [makeInvoice({
      id: 's1', date: '2024-04-15', invoiceNumber: 'INV-1',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r = calculateGstr9c(sales, [], fy);
    expect(r.partA.turnover.diff).toBe(r.partA.turnover.books - r.partA.turnover.returns);
  });

  it('handles 4-digit end year FY format', () => {
    const fy = '2024-2025';
    const sales = [makeInvoice({
      id: 's1', date: '2024-04-15', invoiceNumber: 'INV-1',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r = calculateGstr9c(sales, [], fy);
    expect(r.partA.turnover.books).toBe(1000);
  });
});

describe('calculateGstr4', () => {
  it('returns skeleton for invalid FY', () => {
    const r = calculateGstr4([], [], 'invalid', 1);
    expect(r.partI.fy).toBe('invalid');
    expect(r.partII.outwardSupplies.turnover).toBe(0);
    expect(r.partIV.taxPayable.total).toBe(0);
    expect(r.summary.totalTaxPayable).toBe(0);
  });

  it('returns skeleton for null FY', () => {
    const r = calculateGstr4([], [], null as unknown as string, 1);
    expect(r.partI.fy).toBeNull();
    expect(r.summary.totalTaxPayable).toBe(0);
  });

  it('Part I: gstin + legalName + compositionRate from activeCompany', () => {
    const company: Company = {
      id: 'c1', name: 'Comp Dealer', gstNo: '27ABCDE1234F1Z5',
      panNo: '', udyogAadhaar: '', address: '', bankDetails: '',
      defaultNotes: '', terms: '', logo: null,
      ledger: [], parties: [], products: [], templates: []} as Company;
    const r = calculateGstr4([], [], '2024-25', 1, company);
    expect(r.partI.gstin).toBe('27ABCDE1234F1Z5');
    expect(r.partI.legalName).toBe('Comp Dealer');
    expect(r.partI.compositionRate).toBe(1);
  });

  it('Part II: turnover = sum of sale taxable', () => {
    const sales = [
      makeInvoice({ id: 's1', date: '2024-04-15', invoiceNumber: 'INV-1', items: [makeItem({ quantity: 1, price: 1000, cgst: 0, sgst: 0 })] }),
      makeInvoice({ id: 's2', date: '2025-02-15', invoiceNumber: 'INV-2', items: [makeItem({ quantity: 1, price: 2000, cgst: 0, sgst: 0 })] }),
    ];
    const r = calculateGstr4(sales, [], '2024-25', 1);
    expect(r.partII.outwardSupplies.turnover).toBe(3000);
    expect(r.partII.outwardSupplies.taxable).toBe(3000);
  });

  it('Part II: composition tax = taxable × rate%', () => {
    const sales = [makeInvoice({
      id: 's1', date: '2024-04-15', invoiceNumber: 'INV-1',
      items: [makeItem({ quantity: 1, price: 10000, cgst: 0, sgst: 0 })]})];
    const r = calculateGstr4(sales, [], '2024-25', 1); 
    expect(r.partII.outwardSupplies.taxPayable).toBe(100); 
    expect(r.partIV.taxPayable.compositionTax).toBe(100);
  });

  it('Part II: excludes quotations from turnover', () => {
    const sales = [makeInvoice({
      id: 'q1', date: '2024-04-15', invoiceNumber: 'QUOT-1',
      transactionType: 'quotation',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 0, sgst: 0 })]})];
    const r = calculateGstr4(sales, [], '2024-25', 1);
    expect(r.partII.outwardSupplies.turnover).toBe(0);
  });

  it('Part II: nets credit notes and debit notes (CMP-04 integration, v39)', () => {
    const sales = [
      makeInvoice({ id: 's1', date: '2024-04-15', invoiceNumber: 'INV-1', items: [makeItem({ quantity: 1, price: 1000, cgst: 0, sgst: 0 })] }),
      makeInvoice({ id: 'cn1', date: '2024-05-15', invoiceNumber: 'CN-1', transactionType: 'credit_note', items: [makeItem({ quantity: 1, price: 200, cgst: 0, sgst: 0 })] }),
      makeInvoice({ id: 'dn1', date: '2024-05-15', invoiceNumber: 'DN-1', transactionType: 'debit_note', items: [makeItem({ quantity: 1, price: 300, cgst: 0, sgst: 0 })] }),
    ];
    const r = calculateGstr4(sales, [], '2024-25', 1);
    expect(r.partII.outwardSupplies.turnover).toBe(1100);
    const cnRow = r.partII.outwardSupplies.details.find((d: { inum: string }) => d.inum === 'CN-1');
    expect(cnRow).toBeDefined();
    expect(cnRow!.note).toBe('C');
    expect(cnRow!.txval).toBe(-200);
    const dnRow = r.partII.outwardSupplies.details.find((d: { inum: string }) => d.inum === 'DN-1');
    expect(dnRow).toBeDefined();
    expect(dnRow!.note).toBe('D');
    expect(dnRow!.txval).toBe(300);
  });

  it('Part II: bill_of_supply transactions are included (forward-compat)', () => {
    const sales = [makeInvoice({
      id: 'bos1', date: '2024-04-15', invoiceNumber: 'BOS-1',
      transactionType: 'bill_of_supply' as Invoice['transactionType'],
      items: [makeItem({ quantity: 1, price: 1000, cgst: 0, sgst: 0 })]})];
    const r = calculateGstr4(sales, [], '2024-25', 1);
    expect(r.partII.outwardSupplies.turnover).toBe(1000);
  });

  it('Part III: RCM inward supplies aggregated', () => {
    const purchases = [makeInvoice({
      id: 'p1', date: '2024-04-15', invoiceNumber: 'PUR-RCM',
      transactionType: 'purchase',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      reverseCharge: 'Yes',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r = calculateGstr4([], purchases, '2024-25', 1);
    expect(r.partIII.inwardSuppliesRcm.taxable).toBe(1000);
    expect(r.partIII.inwardSuppliesRcm.tax).toBe(180);
  });

  it('AUDIT FIX (F4 RCM unification): RCM inward catches truthy raw variants (y/true/1/boolean)', () => {
    for (const rc of ['y', 'true', '1', true] as unknown[]) {
      const purchases = [makeInvoice({
        id: 'p1', date: '2024-04-15', invoiceNumber: 'PUR-RCM-VAR',
        transactionType: 'purchase',
        sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
        reverseCharge: rc as unknown as Invoice['reverseCharge'],
        items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
      const r = calculateGstr4([], purchases, '2024-25', 1);
      expect(r.partIII.inwardSuppliesRcm.taxable, `reverseCharge=${String(rc)}`).toBe(1000);
      expect(r.partIII.inwardSuppliesRcm.tax, `reverseCharge=${String(rc)}`).toBe(180);
    }
  });

  it('Part III: excludes non-RCM purchases', () => {
    const purchases = [makeInvoice({
      id: 'p1', date: '2024-04-15', invoiceNumber: 'PUR-1',
      transactionType: 'purchase',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      reverseCharge: 'No',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r = calculateGstr4([], purchases, '2024-25', 1);
    expect(r.partIII.inwardSuppliesRcm.taxable).toBe(0);
  });

  it('Part III: purchase debit note reverses RCM (sign=-1)', () => {
    const purchases = [makeInvoice({
      id: 'pdn1', date: '2024-04-15', invoiceNumber: 'PDN-RCM',
      transactionType: 'purchase_debit_note',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      reverseCharge: 'Yes',
      items: [makeItem({ quantity: 1, price: 500, cgst: 9, sgst: 9 })]})];
    const r = calculateGstr4([], purchases, '2024-25', 1);
    expect(r.partIII.inwardSuppliesRcm.taxable).toBe(-500);
    expect(r.partIII.inwardSuppliesRcm.tax).toBe(-90);
  });

  it('Part IV: total tax = composition tax + RCM tax', () => {
    const sales = [makeInvoice({
      id: 's1', date: '2024-04-15', invoiceNumber: 'INV-1',
      items: [makeItem({ quantity: 1, price: 10000, cgst: 0, sgst: 0 })]})];
    const purchases = [makeInvoice({
      id: 'p1', date: '2024-04-15', invoiceNumber: 'PUR-RCM',
      transactionType: 'purchase',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      reverseCharge: 'Yes',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r = calculateGstr4(sales, purchases, '2024-25', 1);
    expect(r.partIV.taxPayable.compositionTax).toBe(100);
    expect(r.partIV.taxPayable.rcmTax).toBe(180);
    expect(r.partIV.taxPayable.total).toBe(280);
  });

  it('Part V: interest + lateFee default to 0', () => {
    const r = calculateGstr4([], [], '2024-25', 1);
    expect(r.partV.interest).toBe(0);
    expect(r.partV.lateFee).toBe(0);
  });

  it('summary: totalTurnover, compositionTaxPayable, rcmTaxPayable, totalTaxPayable', () => {
    const sales = [makeInvoice({
      id: 's1', date: '2024-04-15', invoiceNumber: 'INV-1',
      items: [makeItem({ quantity: 1, price: 10000, cgst: 0, sgst: 0 })]})];
    const purchases = [makeInvoice({
      id: 'p1', date: '2024-04-15', invoiceNumber: 'PUR-RCM',
      transactionType: 'purchase',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      reverseCharge: 'Yes',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r = calculateGstr4(sales, purchases, '2024-25', 1);
    expect(r.summary.totalTurnover).toBe(10000);
    expect(r.summary.compositionTaxPayable).toBe(100);
    expect(r.summary.rcmTaxPayable).toBe(180);
    expect(r.summary.totalTaxPayable).toBe(280);
  });

  it('handles 4-digit end year FY format', () => {
    const sales = [makeInvoice({
      id: 's1', date: '2024-04-15', invoiceNumber: 'INV-1',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 0, sgst: 0 })]})];
    const r = calculateGstr4(sales, [], '2024-2025', 1);
    expect(r.partII.outwardSupplies.turnover).toBe(1000);
  });

  it('Part II: details array includes per-invoice breakdown', () => {
    const sales = [makeInvoice({
      id: 's1', date: '2024-04-15', invoiceNumber: 'INV-1',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 0, sgst: 0 })]})];
    const r = calculateGstr4(sales, [], '2024-25', 1);
    expect(r.partII.outwardSupplies.details.length).toBe(1);
    const detail = r.partII.outwardSupplies.details[0];
    expect(detail.inum).toBe('INV-1');
    expect(detail.txval).toBe(1000);
    expect(detail.rate).toBe(1);
    expect(detail.tax).toBe(10);
  });

  it('Part II: falls back to getCachedTotals when _totals is absent (line 1421)', () => {
    const sales = [makeInvoice({
      id: 's1', date: '2024-04-15', invoiceNumber: 'INV-1',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 0, sgst: 0 })]})];
    delete (sales[0] as Invoice & { _totals?: unknown })._totals;
    const r = calculateGstr4(sales, [], '2024-25', 1);
    expect(r.partII.outwardSupplies.turnover).toBe(1000);
  });

  it('Part III: falls back to getCachedTotals when _totals is absent (line 1441)', () => {
    const purchases = [makeInvoice({
      id: 'p1', date: '2024-04-15', invoiceNumber: 'PUR-RCM',
      transactionType: 'purchase',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      reverseCharge: 'Yes',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    delete (purchases[0] as Invoice & { _totals?: unknown })._totals;
    const r = calculateGstr4([], purchases, '2024-25', 1);
    expect(r.partIII.inwardSuppliesRcm.taxable).toBe(1000);
  });

  it('Part II: details with empty invoiceNumber (|| "" fallback)', () => {
    const sales = [makeInvoice({
      id: 's1', date: '2024-04-15', invoiceNumber: '',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 0, sgst: 0 })]})];
    const r = calculateGstr4(sales, [], '2024-25', 1);
    const detail = r.partII.outwardSupplies.details[0];
    expect(detail.inum).toBe('');
    expect(detail.idt).toBe('15/04/2024');
  });

  it('Part II: invoice with undefined transactionType defaults to "sale" (line 1409 fallback)', () => {
    const sales = [makeInvoice({
      id: 's1', date: '2024-04-15', invoiceNumber: 'INV-1',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 0, sgst: 0 })]})];
    delete (sales[0] as Partial<Invoice>).transactionType;
    const r = calculateGstr4(sales, [], '2024-25', 1);
    expect(r.partII.outwardSupplies.turnover).toBe(1000);
  });
});

describe('calculateRefund', () => {
  it('inverted duty (Rule 89(5)): (Inverted Turnover × Net ITC ÷ Adjusted Total Turnover) − Tax payable on inverted supply', () => {
    const r = calculateRefund('inverted', {
      netItc: { cgst: 1000, sgst: 0, igst: 0, cess: 0 },
      outputTax: { cgst: 100, sgst: 0, igst: 0, cess: 0 },
      invertedTurnover: 5000,
      totalTurnover: 10000});
    expect(r.refundAmount).toBe(400);
    expect(r.ratio).toBe(50); 
    expect(r.formula).toContain('Rule 89(5)');
    expect(r.note).toContain('INPUTS ONLY');
    expect(r.note).toContain('treated as 1');
  });

  it('inverted duty: returns error when totalTurnover <= 0', () => {
    const r = calculateRefund('inverted', {
      netItc: { cgst: 1000, sgst: 0, igst: 0, cess: 0 },
      outputTax: { cgst: 100, sgst: 0, igst: 0, cess: 0 },
      invertedTurnover: 5000,
      totalTurnover: 0});
    expect(r.refundAmount).toBe(0);
    expect(r.error).toContain('Total turnover must be > 0');
  });

  it('inverted duty: ratio clamped to [0, 1] when invertedTurnover > totalTurnover', () => {
    const r = calculateRefund('inverted', {
      netItc: { cgst: 1000, sgst: 0, igst: 0, cess: 0 },
      outputTax: { cgst: 100, sgst: 0, igst: 0, cess: 0 },
      invertedTurnover: 15000,
      totalTurnover: 10000});
    expect(r.ratio).toBe(100);
    expect(r.refundAmount).toBe(900);
  });

  it('inverted duty: refund clamped to >= 0 (tax paid exceeds ITC)', () => {
    const r = calculateRefund('inverted', {
      netItc: { cgst: 100, sgst: 0, igst: 0, cess: 0 },
      outputTax: { cgst: 200, sgst: 0, igst: 0, cess: 0 },
      invertedTurnover: 5000,
      totalTurnover: 10000});
    expect(r.refundAmount).toBe(0);
  });

  it('inverted duty: defaults netItc + outputTax to zeros when not provided', () => {
    const r = calculateRefund('inverted', {
      invertedTurnover: 5000,
      totalTurnover: 10000});
    expect(r.refundAmount).toBe(0);
  });

  it('export_lut (Rule 89(4)): refund = Net ITC × (Export Turnover ÷ Adjusted Total Turnover)', () => {
    const r = calculateRefund('export_lut', {
      netItc: { cgst: 1000, sgst: 500, igst: 0, cess: 0 },
      exportValue: 5000,
      totalTurnover: 10000});
    expect(r.refundAmount).toBe(750);
    expect(r.formula).toContain('Rule 89(4)');
    expect(r.formula).toContain('Section 54(3)');
  });

  it('export_lut: returns error when totalTurnover <= 0', () => {
    const r = calculateRefund('export_lut', {
      netItc: { cgst: 1000, sgst: 0, igst: 0, cess: 0 },
      exportValue: 5000,
      totalTurnover: 0});
    expect(r.refundAmount).toBe(0);
    expect(r.error).toContain('Total turnover must be > 0');
  });

  it('export_lut: ratio clamped to [0, 1]', () => {
    const r = calculateRefund('export_lut', {
      netItc: { cgst: 1000, sgst: 0, igst: 0, cess: 0 },
      exportValue: 15000,
      totalTurnover: 10000});
    expect(r.ratio).toBe(100);
    expect(r.refundAmount).toBe(1000);
  });

  it('export_lut: defaults netItc to zeros when not provided', () => {
    const r = calculateRefund('export_lut', {
      exportValue: 5000,
      totalTurnover: 10000});
    expect(r.refundAmount).toBe(0);
  });

  it('export_igst: refund = full IGST paid on export', () => {
    const r = calculateRefund('export_igst', {
      igstPaidOnExport: 1800});
    expect(r.refundAmount).toBe(1800);
    expect(r.formula).toContain('Section 54(1)');
  });

  it('export_igst: refund = 0 when igstPaidOnExport is 0 or undefined', () => {
    expect(calculateRefund('export_igst', {}).refundAmount).toBe(0);
    expect(calculateRefund('export_igst', { igstPaidOnExport: 0 }).refundAmount).toBe(0);
  });

  it('excess: refund = sum of excess credit heads', () => {
    const r = calculateRefund('excess', {
      excessCredit: { cgst: 100, sgst: 200, igst: 300, cess: 50 }});
    expect(r.refundAmount).toBe(650);
    expect(r.formula).toContain('Excess credit');
  });

  it('excess: defaults to zeros when excessCredit not provided', () => {
    const r = calculateRefund('excess', {});
    expect(r.refundAmount).toBe(0);
  });

  it('unknown refund type returns error', () => {
    const r = calculateRefund('unknown' as 'inverted', {});
    expect(r.refundAmount).toBe(0);
    expect(r.error).toContain('Unknown refund type');
  });
});

describe('parseGstr2bJson — all sections', () => {
  it('parses B2B section (regular)', () => {
    const json = JSON.stringify({
      b2b: [{ ctin: '27A1B2C3D4E5F6G7', tdNm: 'Supplier 1', inv: [
        { inum: 'INV-1', idt: '2025-01-15', txval: '1000', camt: '90', samt: '90', iamt: '0', csamt: '0' },
      ] }]});
    const entries = parseGstr2bJson(json);
    expect(entries.length).toBe(1);
    expect(entries[0].supplierGstin).toBe('27A1B2C3D4E5F6G7');
    expect(entries[0].supplierName).toBe('Supplier 1');
  });

  it('parses B2BA section (amended B2B)', () => {
    const json = JSON.stringify({
      b2ba: [{ ctin: '27A1B2C3D4E5F6G7', tdNm: 'Supplier B2BA', inv: [
        { inum: 'INV-B2BA', idt: '2025-01-15', txval: '2000', camt: '180', samt: '180', iamt: '0', csamt: '0' },
      ] }]});
    const entries = parseGstr2bJson(json);
    expect(entries.length).toBe(1);
    expect(entries[0].invoiceNumber).toBe('INV-B2BA');
    expect(entries[0].taxableValue).toBe(2000);
  });

  it('parses CDNR section (credit/debit notes registered)', () => {
    const json = JSON.stringify({
      cdnr: [{ ctin: '27A1B2C3D4E5F6G7', tdNm: 'CDNR Supplier', inv: [
        { inum: 'CDNR-1', idt: '2025-01-15', txval: '500', camt: '45', samt: '45', iamt: '0', csamt: '0' },
      ] }]});
    const entries = parseGstr2bJson(json);
    expect(entries.length).toBe(1);
    expect(entries[0].invoiceNumber).toBe('CDNR-1');
  });

  it('parses CDNRA section (amended CDNR)', () => {
    const json = JSON.stringify({
      cdnra: [{ ctin: '27A1B2C3D4E5F6G7', tdNm: 'CDNRA Supplier', inv: [
        { inum: 'CDNRA-1', idt: '2025-01-15', txval: '300', camt: '27', samt: '27', iamt: '0', csamt: '0' },
      ] }]});
    const entries = parseGstr2bJson(json);
    expect(entries.length).toBe(1);
    expect(entries[0].invoiceNumber).toBe('CDNRA-1');
  });

  it('parses imp_g section (imported goods — flat entry structure)', () => {
    const json = JSON.stringify({
      imp_g: [{ igstin: '27A1B2C3D4E5F6G7', inum: 'IMP-G-1', idt: '2025-01-15', txval: '5000', iamt: '900', camt: '0', samt: '0', csamt: '0' }]});
    const entries = parseGstr2bJson(json);
    expect(entries.length).toBe(1);
    expect(entries[0].supplierGstin).toBe('27A1B2C3D4E5F6G7');
    expect(entries[0].invoiceNumber).toBe('IMP-G-1');
    expect(entries[0].taxableValue).toBe(5000);
    expect(entries[0].igst).toBe(900);
  });

  it('parses imp_s section (imported services — flat entry structure)', () => {
    const json = JSON.stringify({
      imp_s: [{ igstin: '27A1B2C3D4E5F6G7', inum: 'IMP-S-1', idt: '2025-01-15', txval: '3000', iamt: '540', camt: '0', samt: '0', csamt: '0' }]});
    const entries = parseGstr2bJson(json);
    expect(entries.length).toBe(1);
    expect(entries[0].invoiceNumber).toBe('IMP-S-1');
    expect(entries[0].igst).toBe(540);
  });

  it('parses imp_g with gstin field (fallback to gstin when igstin is absent)', () => {
    const json = JSON.stringify({
      imp_g: [{ gstin: '27GSTINFALLBACK', inum: 'IMP-G-2', idt: '2025-01-15', txval: '1000', iamt: '180' }]});
    const entries = parseGstr2bJson(json);
    expect(entries[0].supplierGstin).toBe('27GSTINFALLBACK');
  });

  it('parses supplier with gstin field (fallback when ctin is absent)', () => {
    const json = JSON.stringify({
      b2b: [{ gstin: '27GSTINFALLBACK', tdNm: 'Supplier', inv: [
        { inum: 'INV-1', idt: '2025-01-15', txval: '1000', camt: '90', samt: '90' },
      ] }]});
    const entries = parseGstr2bJson(json);
    expect(entries[0].supplierGstin).toBe('27GSTINFALLBACK');
  });

  it('strips commas from numeric strings (e.g. "1,234.50")', () => {
    const json = JSON.stringify({
      b2b: [{ ctin: '27A1B2C3D4E5F6G7', inv: [
        { inum: 'INV-COMMA', idt: '2025-01-15', txval: '1,234.50', camt: '1,11.11', samt: '1,11.11', iamt: '0', csamt: '0' },
      ] }]});
    const entries = parseGstr2bJson(json);
    expect(entries[0].taxableValue).toBe(1234.50);
    expect(entries[0].cgst).toBe(111.11);
  });

  it('handles numeric (non-string) values in tax fields', () => {
    const json = JSON.stringify({
      b2b: [{ ctin: '27A1B2C3D4E5F6G7', inv: [
        { inum: 'INV-NUM', idt: '2025-01-15', txval: 1000, camt: 90, samt: 90, iamt: 0, csamt: 0 },
      ] }]});
    const entries = parseGstr2bJson(json);
    expect(entries[0].taxableValue).toBe(1000);
    expect(entries[0].cgst).toBe(90);
  });

  it('handles NaN numeric values (returns 0)', () => {
    const json = JSON.stringify({
      b2b: [{ ctin: '27A1B2C3D4E5F6G7', inv: [
        { inum: 'INV-NAN', idt: '2025-01-15', txval: NaN, camt: NaN, samt: NaN, iamt: NaN, csamt: NaN },
      ] }]});
    const entries = parseGstr2bJson(json);
    expect(entries[0].taxableValue).toBe(0);
    expect(entries[0].cgst).toBe(0);
  });

  it('handles undefined/null tax values (returns 0)', () => {
    const json = JSON.stringify({
      b2b: [{ ctin: '27A1B2C3D4E5F6G7', inv: [
        { inum: 'INV-UNDEF', idt: '2025-01-15', txval: undefined, camt: null, samt: undefined, iamt: null, csamt: undefined },
      ] }]});
    const entries = parseGstr2bJson(json);
    expect(entries[0].taxableValue).toBe(0);
    expect(entries[0].cgst).toBe(0);
  });

  it('parses multiple invoices from multiple sections', () => {
    const json = JSON.stringify({
      b2b: [{ ctin: '27A1B2C3D4E5F6G7', inv: [
        { inum: 'INV-B2B', idt: '2025-01-15', txval: '1000', camt: '90', samt: '90' },
      ] }],
      imp_g: [{ igstin: '27IMP', inum: 'IMP-G', idt: '2025-01-15', txval: '5000', iamt: '900' }]});
    const entries = parseGstr2bJson(json);
    expect(entries.length).toBe(2);
  });

  it('handles empty sections gracefully', () => {
    const json = JSON.stringify({
      b2b: [], b2ba: [], cdnr: [], cdnra: [], imp_g: [], imp_s: []});
    const entries = parseGstr2bJson(json);
    expect(entries).toEqual([]);
  });

  it('handles gstr2b wrapper object (data.gstr2b.b2b)', () => {
    const json = JSON.stringify({
      gstr2b: {
        b2b: [{ ctin: '27A1B2C3D4E5F6G7', inv: [
          { inum: 'INV-WRAP', idt: '2025-01-15', txval: '1000', camt: '90', samt: '90' },
        ] }]}});
    const entries = parseGstr2bJson(json);
    expect(entries.length).toBe(1);
    expect(entries[0].invoiceNumber).toBe('INV-WRAP');
  });

  it('handles supplier with no inv array (returns no entries)', () => {
    const json = JSON.stringify({
      b2b: [{ ctin: '27A1B2C3D4E5F6G7', tdNm: 'No Invoices' }]});
    const entries = parseGstr2bJson(json);
    expect(entries).toEqual([]);
  });

  it('handles flat entry with missing fields (defaults to 0/empty)', () => {
    const json = JSON.stringify({
      imp_g: [{ igstin: '27A1B2C3D4E5F6G7' }]});
    const entries = parseGstr2bJson(json);
    expect(entries.length).toBe(1);
    expect(entries[0].supplierGstin).toBe('27A1B2C3D4E5F6G7');
    expect(entries[0].invoiceNumber).toBe('');
    expect(entries[0].taxableValue).toBe(0);
  });

  it('handles invalid numeric string (returns 0)', () => {
    const json = JSON.stringify({
      b2b: [{ ctin: '27A1B2C3D4E5F6G7', inv: [
        { inum: 'INV-BAD', idt: '2025-01-15', txval: 'not-a-number', camt: 'also-bad' },
      ] }]});
    const entries = parseGstr2bJson(json);
    expect(entries[0].taxableValue).toBe(0);
    expect(entries[0].cgst).toBe(0);
  });
});

describe('reconcileWithPurchases — additional scenarios', () => {
  it('matches 2B entry with case-different GSTIN (uppercased)', () => {
    const gstr2b = [{
      supplierGstin: '27xyzab5678c1z9', 
      supplierName: 'S',
      invoiceNumber: 'pur-001', 
      invoiceDate: '2025-01-15',
      taxableValue: 1000, igst: 0, cgst: 90, sgst: 90, cess: 0}];
    const purchases = [makeInvoice({
      invoiceNumber: 'PUR-001', sellerGst: '27XYZAB5678C1Z9',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r = reconcileWithPurchases(gstr2b, purchases);
    expect(r.matched.length).toBe(1);
  });

  it('flags IGST mismatch (inter-state vs intra-state)', () => {
    const gstr2b = [{
      supplierGstin: '27XYZAB5678C1Z9', supplierName: 'S',
      invoiceNumber: 'PUR-001', invoiceDate: '2025-01-15',
      taxableValue: 1000, igst: 180, cgst: 0, sgst: 0, cess: 0}];
    const purchases = [makeInvoice({
      invoiceNumber: 'PUR-001', sellerGst: '27XYZAB5678C1Z9',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r = reconcileWithPurchases(gstr2b, purchases);
    expect(r.mismatched.length).toBe(1);
  });

  it('flags cess mismatch', () => {
    const gstr2b = [{
      supplierGstin: '27XYZAB5678C1Z9', supplierName: 'S',
      invoiceNumber: 'PUR-001', invoiceDate: '2025-01-15',
      taxableValue: 1000, igst: 0, cgst: 90, sgst: 90, cess: 50}];
    const purchases = [makeInvoice({
      invoiceNumber: 'PUR-001', sellerGst: '27XYZAB5678C1Z9',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9, cessRate: 0 })]})];
    const r = reconcileWithPurchases(gstr2b, purchases);
    expect(r.mismatched.length).toBe(1);
  });

  it('tolerance override (loose tolerance passes mismatches)', () => {
    const gstr2b = [{
      supplierGstin: '27XYZAB5678C1Z9', supplierName: 'S',
      invoiceNumber: 'PUR-001', invoiceDate: '2025-01-15',
      taxableValue: 1100, igst: 0, cgst: 90, sgst: 90, cess: 0}];
    const purchases = [makeInvoice({
      invoiceNumber: 'PUR-001', sellerGst: '27XYZAB5678C1Z9',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r1 = reconcileWithPurchases(gstr2b, purchases);
    expect(r1.mismatched.length).toBe(1);
    const r2 = reconcileWithPurchases(gstr2b, purchases, { tolerance: 200 });
    expect(r2.matched.length).toBe(1);
  });

  it('date mismatch > 7 days → dateMismatches array', () => {
    const gstr2b = [{
      supplierGstin: '27XYZAB5678C1Z9', supplierName: 'S',
      invoiceNumber: 'PUR-001', invoiceDate: '2025-01-25', 
      taxableValue: 1000, igst: 0, cgst: 90, sgst: 90, cess: 0}];
    const purchases = [makeInvoice({
      invoiceNumber: 'PUR-001', sellerGst: '27XYZAB5678C1Z9',
      date: '2025-01-15',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r = reconcileWithPurchases(gstr2b, purchases);
    expect(r.dateMismatches.length).toBe(1);
    expect(r.dateMismatches[0].daysDiff).toBe(10);
    expect(r.matched.length).toBe(1);
  });

  it('date mismatch <= 7 days → no dateMismatches entry', () => {
    const gstr2b = [{
      supplierGstin: '27XYZAB5678C1Z9', supplierName: 'S',
      invoiceNumber: 'PUR-001', invoiceDate: '2025-01-20', 
      taxableValue: 1000, igst: 0, cgst: 90, sgst: 90, cess: 0}];
    const purchases = [makeInvoice({
      invoiceNumber: 'PUR-001', sellerGst: '27XYZAB5678C1Z9',
      date: '2025-01-15',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r = reconcileWithPurchases(gstr2b, purchases);
    expect(r.dateMismatches.length).toBe(0);
    expect(r.matched.length).toBe(1);
  });

  it('dateToleranceDays override (0 = exact date match required)', () => {
    const gstr2b = [{
      supplierGstin: '27XYZAB5678C1Z9', supplierName: 'S',
      invoiceNumber: 'PUR-001', invoiceDate: '2025-01-16', 
      taxableValue: 1000, igst: 0, cgst: 90, sgst: 90, cess: 0}];
    const purchases = [makeInvoice({
      invoiceNumber: 'PUR-001', sellerGst: '27XYZAB5678C1Z9',
      date: '2025-01-15',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r = reconcileWithPurchases(gstr2b, purchases, { dateToleranceDays: 0 });
    expect(r.dateMismatches.length).toBe(1);
  });

  it('date mismatch with invalid books date → no dateMismatch entry', () => {
    const gstr2b = [{
      supplierGstin: '27XYZAB5678C1Z9', supplierName: 'S',
      invoiceNumber: 'PUR-001', invoiceDate: '2025-01-25',
      taxableValue: 1000, igst: 0, cgst: 90, sgst: 90, cess: 0}];
    const purchases = [makeInvoice({
      invoiceNumber: 'PUR-001', sellerGst: '27XYZAB5678C1Z9',
      date: 'not-a-date',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r = reconcileWithPurchases(gstr2b, purchases);
    expect(r.dateMismatches.length).toBe(0);
  });

  it('date mismatch with invalid 2B date → no dateMismatch entry', () => {
    const gstr2b = [{
      supplierGstin: '27XYZAB5678C1Z9', supplierName: 'S',
      invoiceNumber: 'PUR-001', invoiceDate: 'not-a-date',
      taxableValue: 1000, igst: 0, cgst: 90, sgst: 90, cess: 0}];
    const purchases = [makeInvoice({
      invoiceNumber: 'PUR-001', sellerGst: '27XYZAB5678C1Z9',
      date: '2025-01-15',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r = reconcileWithPurchases(gstr2b, purchases);
    expect(r.dateMismatches.length).toBe(0);
  });

  it('duplicate 2B entries match the same purchase (matchedPurchaseKeys Set)', () => {
    const gstr2b = [
      {
        supplierGstin: '27XYZAB5678C1Z9', supplierName: 'S',
        invoiceNumber: 'PUR-001', invoiceDate: '2025-01-15',
        taxableValue: 1000, igst: 0, cgst: 90, sgst: 90, cess: 0},
      {
        supplierGstin: '27XYZAB5678C1Z9', supplierName: 'S',
        invoiceNumber: 'PUR-001', invoiceDate: '2025-01-15',
        taxableValue: 1000, igst: 0, cgst: 90, sgst: 90, cess: 0},
    ];
    const purchases = [makeInvoice({
      invoiceNumber: 'PUR-001', sellerGst: '27XYZAB5678C1Z9',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r = reconcileWithPurchases(gstr2b, purchases);
    expect(r.matched.length).toBe(2);
    expect(r.missingIn2B.length).toBe(0);
  });

  it('summary object has correct counts', () => {
    const gstr2b = [
      {
        supplierGstin: '27XYZAB5678C1Z9', supplierName: 'S',
        invoiceNumber: 'PUR-001', invoiceDate: '2025-01-15',
        taxableValue: 1000, igst: 0, cgst: 90, sgst: 90, cess: 0},
      {
        supplierGstin: '27XYZAB5678C1Z9', supplierName: 'S',
        invoiceNumber: 'NOT-IN-BOOKS', invoiceDate: '2025-01-15',
        taxableValue: 1000, igst: 0, cgst: 90, sgst: 90, cess: 0},
    ];
    const purchases = [
      makeInvoice({
        invoiceNumber: 'PUR-001', sellerGst: '27XYZAB5678C1Z9',
        items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]}),
      makeInvoice({
        invoiceNumber: 'PUR-002', sellerGst: '27XYZAB5678C1Z9',
        items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]}),
    ];
    const r = reconcileWithPurchases(gstr2b, purchases);
    expect(r.summary.total2B).toBe(2);
    expect(r.summary.totalBooks).toBe(2);
    expect(r.summary.matched).toBe(1);
    expect(r.summary.missingInBooks).toBe(1);
    expect(r.summary.missingIn2B).toBe(1);
  });

  it('handles empty 2B + empty purchases', () => {
    const r = reconcileWithPurchases([], []);
    expect(r.matched).toEqual([]);
    expect(r.mismatched).toEqual([]);
    expect(r.missingIn2B).toEqual([]);
    expect(r.missingInBooks).toEqual([]);
    expect(r.summary.total2B).toBe(0);
    expect(r.summary.totalBooks).toBe(0);
  });

  it('handles purchase with no _totals (uses default 0 for missing fields)', () => {
    const gstr2b = [{
      supplierGstin: '27XYZAB5678C1Z9', supplierName: 'S',
      invoiceNumber: 'PUR-001', invoiceDate: '2025-01-15',
      taxableValue: 0, igst: 0, cgst: 0, sgst: 0, cess: 0}];
    const purchases = [makeInvoice({
      invoiceNumber: 'PUR-001', sellerGst: '27XYZAB5678C1Z9',
      items: [makeItem({ quantity: 1, price: 0, cgst: 0, sgst: 0 })]})];
    delete (purchases[0] as Invoice & { _totals?: unknown })._totals;
    const r = reconcileWithPurchases(gstr2b, purchases);
    expect(r.matched.length).toBe(1);
  });
});

describe('applyRule88aSetoff — additional cross-head scenarios', () => {
  const Z: TaxRow = { taxable: 0, cgst: 0, sgst: 0, igst: 0, cess: 0 };

  it('IGST overflow → CGST then SGST (sequential cross-head)', () => {
    const r = applyRule88aSetoff({ ...Z, cgst: 100, sgst: 100 }, { ...Z, igst: 300 });
    expect(r.itcUsed.cgst).toBe(100);
    expect(r.itcUsed.sgst).toBe(100);
    expect(r.itcUsed.igst).toBe(0);
    expect(r.closingItc.igst).toBe(100);
    expect(r.netPayable.cgst).toBe(0);
    expect(r.netPayable.sgst).toBe(0);
  });

  it('CGST overflow → IGST (CGST credit cannot offset SGST)', () => {
    const r = applyRule88aSetoff({ ...Z, igst: 100, sgst: 100 }, { ...Z, cgst: 200 });
    expect(r.itcUsed.igst).toBe(100);
    expect(r.itcUsed.cgst).toBe(0);
    expect(r.netPayable.igst).toBe(0);
    expect(r.netPayable.sgst).toBe(100); 
    expect(r.closingItc.cgst).toBe(100);
  });

  it('SGST overflow → IGST (SGST credit cannot offset CGST)', () => {
    const r = applyRule88aSetoff({ ...Z, igst: 100, cgst: 100 }, { ...Z, sgst: 200 });
    expect(r.itcUsed.igst).toBe(100);
    expect(r.netPayable.cgst).toBe(100); 
    expect(r.closingItc.sgst).toBe(100);
  });

  it('all three heads: IGST + CGST + SGST sequence', () => {
    const r = applyRule88aSetoff({ ...Z, igst: 100, cgst: 50, sgst: 50 }, { ...Z, igst: 200, cgst: 30, sgst: 30 });
    expect(r.itcUsed.igst).toBe(100); 
    expect(r.itcUsed.cgst).toBe(50); 
    expect(r.itcUsed.sgst).toBe(50); 
    expect(r.netPayable.igst).toBe(0);
    expect(r.netPayable.cgst).toBe(0);
    expect(r.netPayable.sgst).toBe(0);
    expect(r.closingItc.igst).toBe(0);
    expect(r.closingItc.cgst).toBe(30);
    expect(r.closingItc.sgst).toBe(30);
  });

  it('negative output clamped to 0 (no setoff against negative output)', () => {
    const r = applyRule88aSetoff({ ...Z, cgst: -100, igst: 50 }, { ...Z, igst: 100 });
    expect(r.itcUsed.igst).toBe(50);
    expect(r.netPayable.igst).toBe(0);
    expect(r.closingItc.igst).toBe(50);
  });

  it('negative ITC clamped to 0 (no setoff from negative ITC)', () => {
    const r = applyRule88aSetoff({ ...Z, cgst: 100 }, { ...Z, cgst: -50 });
    expect(r.itcUsed.cgst).toBe(0);
    expect(r.netPayable.cgst).toBe(100);
  });

  it('cess: excess cess credit carries forward', () => {
    const r = applyRule88aSetoff({ ...Z, cess: 50 }, { ...Z, cess: 100 });
    expect(r.itcUsed.cess).toBe(50);
    expect(r.netPayable.cess).toBe(0);
    expect(r.closingItc.cess).toBe(50);
  });

  it('cess: no cess output → all cess credit closes', () => {
    const r = applyRule88aSetoff({ ...Z }, { ...Z, cess: 100 });
    expect(r.itcUsed.cess).toBe(0);
    expect(r.closingItc.cess).toBe(100);
  });

  it('cess: no cess credit → cess output fully payable', () => {
    const r = applyRule88aSetoff({ ...Z, cess: 100 }, { ...Z });
    expect(r.itcUsed.cess).toBe(0);
    expect(r.netPayable.cess).toBe(100);
  });

  it('zero output + zero ITC → all zeros', () => {
    const r = applyRule88aSetoff({ ...Z }, { ...Z });
    expect(r.itcUsed).toEqual(Z);
    expect(r.netPayable).toEqual(Z);
    expect(r.closingItc).toEqual(Z);
  });

  it('IGST→IGST exactly matches output (no overflow)', () => {
    const r = applyRule88aSetoff({ ...Z, igst: 100 }, { ...Z, igst: 100 });
    expect(r.itcUsed.igst).toBe(100);
    expect(r.closingItc.igst).toBe(0);
    expect(r.netPayable.igst).toBe(0);
  });
});

describe('calculateGstr3b — purchase outside period (line 379)', () => {
  it('excludes purchases outside the period from ITC available', () => {
    const period = { year: '2025', month: '01' };
    const purchases = [makeInvoice({
      date: '2025-02-15', 
      transactionType: 'purchase',
      sellerGst: '27XYZAB5678C1Z9',
      buyerGst: '',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r = calculateGstr3b([], purchases, period);
    expect(r.itc.available.cgst).toBe(0);
    expect(r.itc.available.sgst).toBe(0);
  });
});

describe('buildGstr1Json — empty/whitespace unit → uqcForUnit returns OTH (line 463)', () => {
  const period = { year: '2025', month: '01' };

  it('item with empty unit string → UQC is "OTH"', () => {
    const sales = [makeInvoice({
      date: '2025-01-15',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9, unit: '' })]})];
    const r = buildGstr1Json(sales, '27ABCDE1234F1Z5', period);
    const hsnRow = r.hsn.data[0] as Record<string, unknown>;
    expect(hsnRow.uqc).toBe('OTH');
  });

  it('item with whitespace-only unit → UQC is "OTH"', () => {
    const sales = [makeInvoice({
      date: '2025-01-15',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9, unit: '   ' })]})];
    const r = buildGstr1Json(sales, '27ABCDE1234F1Z5', period);
    const hsnRow = r.hsn.data[0] as Record<string, unknown>;
    expect(hsnRow.uqc).toBe('OTH');
  });

  it('item with undefined unit → UQC is "OTH"', () => {
    const sales = [makeInvoice({
      date: '2025-01-15',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9, unit: undefined as unknown as string })]})];
    const r = buildGstr1Json(sales, '27ABCDE1234F1Z5', period);
    const hsnRow = r.hsn.data[0] as Record<string, unknown>;
    expect(hsnRow.uqc).toBe('OTH');
  });
});

describe('calculateGstr9 — inFY empty-date guard + out-of-FY filtering (lines 724, 732, 764, 794, 866, 922)', () => {
  it('inFY returns false for empty date (line 724)', () => {
    const sales = [makeInvoice({ id: 'empty-date', date: '' as string, items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })] })];
    const r = calculateGstr9(sales, [], '2024-25');
    expect(r.partIII.outwardSupplies.b2b.taxable).toBe(0);
    expect(r.partIII.outwardSupplies.b2c.taxable).toBe(0);
  });

  it('purchase outside FY is excluded from inwardSupplies (line 732)', () => {
    const fy = '2024-25'; 
    const purchases = [makeInvoice({
      id: 'p1', date: '2025-04-15', 
      transactionType: 'purchase',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r = calculateGstr9([], purchases, fy);
    expect(r.partIII.inwardSupplies.purchases.taxable).toBe(0);
  });

  it('redundant inFY re-checks in pre-filtered fySales/fyPurchases loops fire via date mutation (lines 764, 794, 866)', () => {
    const fy = '2024-25';
    let saleDateAccesses = 0;
    const mutatingSale = makeInvoice({
      id: 'mut-sale', date: '2024-04-15',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]});
    Object.defineProperty(mutatingSale, 'date', {
      get() {
        saleDateAccesses++;
        return saleDateAccesses <= 3 ? '2024-04-15' : '2025-06-15';
      },
      configurable: true});

    let purchDateAccesses = 0;
    const mutatingPurchase = makeInvoice({
      id: 'mut-purch', date: '2024-04-15',
      transactionType: 'purchase',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]});
    Object.defineProperty(mutatingPurchase, 'date', {
      get() {
        purchDateAccesses++;
        return purchDateAccesses <= 3 ? '2024-04-15' : '2025-06-15';
      },
      configurable: true});

    const r = calculateGstr9([mutatingSale], [mutatingPurchase], fy);
    expect(r.partIII.outwardSupplies.b2b.taxable).toBe(0);
    expect(r.partIII.inwardSupplies.purchases.taxable).toBe(0);
    expect(r.partVII.length).toBe(0);
    expect(saleDateAccesses).toBeGreaterThanOrEqual(5);
    expect(purchDateAccesses).toBeGreaterThanOrEqual(5);
  });

  it('HSN intra-state coercion: item with IGST > 0 splits into CGST+SGST (line 922)', () => {
    const fy = '2024-25';
    const sales = [makeInvoice({
      id: 's1', date: '2024-04-15', invoiceNumber: 'INV-1',
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '27-Maharashtra', 
      buyerGst: '27XYZAB5678C1Z9',
      items: [makeItem({ quantity: 1, price: 1000, igst: 18, cgst: 0, sgst: 0 })]})];
    const r = calculateGstr9(sales, [], fy);
    expect(r.partVII.length).toBe(1);
    const hsnRow = r.partVII[0];
    expect(hsnRow.cgst).toBe(90);
    expect(hsnRow.sgst).toBe(90);
    expect(hsnRow.igst).toBe(0);
  });
});

describe('calculateGstr9c — inFY empty-date guard + out-of-FY filtering (lines 1022, 1040, 1062)', () => {
  it('inFY returns false for empty date (line 1022)', () => {
    const fy = '2024-25';
    const sales = [makeInvoice({ id: 'empty-date', date: '' as string, items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })] })];
    const r = calculateGstr9c(sales, [], fy);
    expect(r.partA.turnover.books).toBe(0);
  });

  it('sale outside FY excluded from books turnover (line 1040)', () => {
    const fy = '2024-25';
    const sales = [makeInvoice({
      id: 's1', date: '2025-04-15', 
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r = calculateGstr9c(sales, [], fy);
    expect(r.partA.turnover.books).toBe(0);
  });

  it('purchase outside FY excluded from books ITC (line 1062)', () => {
    const fy = '2024-25';
    const purchases = [makeInvoice({
      id: 'p1', date: '2025-04-15',
      transactionType: 'purchase',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r = calculateGstr9c([], purchases, fy);
    expect(r.partA.itc.books).toBe(0);
  });
});

describe('calculateGstr4 — inFY empty-date guard + out-of-FY filtering (lines 1391, 1408, 1439)', () => {
  it('inFY returns false for empty date (line 1391)', () => {
    const sales = [makeInvoice({ id: 'empty-date', date: '' as string, items: [makeItem({ quantity: 1, price: 1000, cgst: 0, sgst: 0 })] })];
    const r = calculateGstr4(sales, [], '2024-25', 1);
    expect(r.partII.outwardSupplies.turnover).toBe(0);
  });

  it('sale outside FY excluded from turnover (line 1408)', () => {
    const sales = [makeInvoice({
      id: 's1', date: '2025-04-15', 
      items: [makeItem({ quantity: 1, price: 1000, cgst: 0, sgst: 0 })]})];
    const r = calculateGstr4(sales, [], '2024-25', 1);
    expect(r.partII.outwardSupplies.turnover).toBe(0);
  });

  it('purchase outside FY excluded from RCM inward (line 1439)', () => {
    const purchases = [makeInvoice({
      id: 'p1', date: '2025-04-15',
      transactionType: 'purchase',
      reverseCharge: 'Yes',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      placeOfSupply: '27-Maharashtra',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r = calculateGstr4([], purchases, '2024-25', 1);
    expect(r.partIII.inwardSuppliesRcm.taxable).toBe(0);
    expect(r.partIII.inwardSuppliesRcm.tax).toBe(0);
  });
});

describe('buildGstr1Json — HSN sign for debit notes [Task 5-c H1]', () => {
  const period = { year: '2025', month: '01' };

  it('H1: positive-qty debit note HSN row is POSITIVE while its CDNR row stays positive', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'DN-HSN',
      transactionType: 'debit_note',
      buyerGst: '27XYZAB5678C1Z9',
      items: [makeItem({ hsn: '4804', quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r = buildGstr1Json(sales, '27ABCDE1234F1Z5', period);
    expect(r.cdnr.length).toBe(1);
    const cdnrRow = r.cdnr[0] as { typ: string; txval: number; camt: number };
    expect(cdnrRow.typ).toBe('D');
    expect(cdnrRow.txval).toBe(1000);
    expect(cdnrRow.camt).toBe(90);
    const hsnRow = r.hsn.data.find(d => d.num === '4804');
    expect(hsnRow).toBeDefined();
    expect(hsnRow!.txval).toBe(1000);
    expect(hsnRow!.camt).toBe(90);
    expect(hsnRow!.samt).toBe(90);
  });

  it('H1: positive-qty credit note HSN row is NEGATIVE (existing reduction behavior preserved)', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'CN-HSN',
      transactionType: 'credit_note',
      buyerGst: '27XYZAB5678C1Z9',
      items: [makeItem({ hsn: '4804', quantity: 1, price: 200, cgst: 2.5, sgst: 2.5 })]})];
    const r = buildGstr1Json(sales, '27ABCDE1234F1Z5', period);
    expect(r.cdnr.length).toBe(1);
    expect((r.cdnr[0] as { txval: number }).txval).toBe(200);
    const hsnRow = r.hsn.data.find(d => d.num === '4804');
    expect(hsnRow).toBeDefined();
    expect(hsnRow!.txval).toBe(-200);
    expect(hsnRow!.camt).toBe(-5);
    expect(hsnRow!.samt).toBe(-5);
  });

  it('H1: net HSN row for a sale + debit note ADDS both (1000 + 500)', () => {
    const sales = [
      makeInvoice({ id: 's1', invoiceNumber: 'INV-1', buyerGst: '27XYZAB5678C1Z9', items: [makeItem({ hsn: '4804', quantity: 1, price: 1000, cgst: 2.5, sgst: 2.5 })] }),
      makeInvoice({ id: 'dn1', invoiceNumber: 'DN-1', transactionType: 'debit_note', buyerGst: '27XYZAB5678C1Z9', items: [makeItem({ hsn: '4804', quantity: 1, price: 500, cgst: 2.5, sgst: 2.5 })] }),
    ];
    const r = buildGstr1Json(sales, '27ABCDE1234F1Z5', period);
    const hsnRow = r.hsn.data.find(d => d.num === '4804');
    expect(hsnRow!.txval).toBe(1500); 
  });
});

describe('calculateGstr9 — Part VII HSN sign for debit notes [Task 5-c H1]', () => {
  it('H1: positive-qty debit note ADDS to Part VII totals', () => {
    const sales = [
      makeInvoice({ id: 's1', date: '2024-04-15', invoiceNumber: 'INV-1', buyerGst: '27XYZAB5678C1Z9', items: [makeItem({ hsn: '4804', quantity: 2, price: 100, cgst: 2.5, sgst: 2.5 })] }),
      makeInvoice({ id: 'dn1', date: '2024-05-15', invoiceNumber: 'DN-1', transactionType: 'debit_note', buyerGst: '27XYZAB5678C1Z9', items: [makeItem({ hsn: '4804', quantity: 1, price: 100, cgst: 2.5, sgst: 2.5 })] }),
    ];
    const r = calculateGstr9(sales, [], '2024-25');
    expect(r.partVII.length).toBe(1);
    expect(r.partVII[0].qty).toBe(3);
    expect(r.partVII[0].taxable).toBe(300);
  });
});

describe('buildGstr1Json — sub-threshold CDN to unregistered buyers [Task 5-c H3]', () => {
  const period = { year: '2025', month: '01' };

  it('H3: intra-state B2C credit note appears in b2cs with NEGATIVE txval/tax', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'CN-B2C-INTRA',
      transactionType: 'credit_note',
      buyerGst: '',
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '27-Maharashtra', 
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r = buildGstr1Json(sales, '27ABCDE1234F1Z5', period);
    expect(r.cdnur.length).toBe(0);
    expect(r.b2cs.length).toBe(1);
    const row = r.b2cs[0] as { pos: string; rt: number; txval: number; camt: number; samt: number; iamt: number };
    expect(row.pos).toBe('27');
    expect(row.rt).toBe(18);
    expect(row.txval).toBe(-1000);
    expect(row.camt).toBe(-90);
    expect(row.samt).toBe(-90);
    expect(row.iamt).toBe(0);
  });

  it('H3: inter-state CN > ₹2.5L still goes to CDNUR (not b2cs)', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'CN-B2C-LARGE',
      transactionType: 'credit_note',
      buyerGst: '',
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka', 
      items: [makeItem({ quantity: 1, price: 300000, igst: 18 })]})];
    const r = buildGstr1Json(sales, '27ABCDE1234F1Z5', period);
    expect(r.cdnur.length).toBe(1);
    expect((r.cdnur[0] as { typ: string }).typ).toBe('C');
    expect(r.b2cs.length).toBe(0); 
  });

  it('H3: sub-threshold unregistered DEBIT note appears in b2cs as a POSITIVE adjustment', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'DN-B2C-SMALL',
      transactionType: 'debit_note',
      buyerGst: '',
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '27-Maharashtra',
      items: [makeItem({ quantity: 1, price: 500, cgst: 9, sgst: 9 })]})];
    const r = buildGstr1Json(sales, '27ABCDE1234F1Z5', period);
    expect(r.cdnur.length).toBe(0);
    expect(r.b2cs.length).toBe(1);
    const row = r.b2cs[0] as { rt: number; txval: number; camt: number };
    expect(row.txval).toBe(500);
    expect(row.camt).toBe(45);
  });
});

describe('buildGstr1Json — B2CS rt field + pos+rate aggregation [Task 5-c M4]', () => {
  const period = { year: '2025', month: '01' };

  it('M4: b2cs rows carry rt (rate) on every row', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'INV-B2CS-RT',
      buyerGst: '',
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '27-Maharashtra',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r = buildGstr1Json(sales, '27ABCDE1234F1Z5', period);
    expect(r.b2cs.length).toBe(1);
    const row = r.b2cs[0] as { rt?: number };
    expect(row.rt).toBe(18);
  });

  it('M4: two same-pos same-rate B2C sales aggregate into ONE row', () => {
    const sales = [
      makeInvoice({ id: 's1', invoiceNumber: 'B2C-A', buyerGst: '', sellerGst: '27ABCDE1234F1Z5', placeOfSupply: '27-Maharashtra', items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })] }),
      makeInvoice({ id: 's2', invoiceNumber: 'B2C-B', buyerGst: '', sellerGst: '27ABCDE1234F1Z5', placeOfSupply: '27-Maharashtra', items: [makeItem({ quantity: 1, price: 500, cgst: 9, sgst: 9 })] }),
    ];
    const r = buildGstr1Json(sales, '27ABCDE1234F1Z5', period);
    expect(r.b2cs.length).toBe(1);
    const row = r.b2cs[0] as { pos: string; rt: number; txval: number; camt: number };
    expect(row.pos).toBe('27');
    expect(row.rt).toBe(18);
    expect(row.txval).toBe(1500); 
    expect(row.camt).toBe(135);
  });

  it('M4: different rates produce separate pos+rate rows', () => {
    const sales = [
      makeInvoice({ id: 's1', invoiceNumber: 'B2C-18', buyerGst: '', sellerGst: '27ABCDE1234F1Z5', placeOfSupply: '27-Maharashtra', items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })] }),
      makeInvoice({ id: 's2', invoiceNumber: 'B2C-5', buyerGst: '', sellerGst: '27ABCDE1234F1Z5', placeOfSupply: '27-Maharashtra', items: [makeItem({ quantity: 1, price: 1000, cgst: 2.5, sgst: 2.5 })] }),
    ];
    const r = buildGstr1Json(sales, '27ABCDE1234F1Z5', period);
    expect(r.b2cs.length).toBe(2);
    const rates = r.b2cs.map(x => (x as { rt: number }).rt).sort((a, b) => a - b);
    expect(rates).toEqual([5, 18]);
    const row18 = r.b2cs.find(x => (x as { rt: number }).rt === 18) as { txval: number };
    const row5 = r.b2cs.find(x => (x as { rt: number }).rt === 5) as { txval: number };
    expect(row18.txval).toBe(1000);
    expect(row5.txval).toBe(1000);
  });
});

describe('reconcileWithPurchases — date parsing + totals fallback + PDN sign [Task 5-c C1/M2]', () => {
  it('C1: numeric dd/mm/yyyy 2B date with day ≤ 12 parses day-first (no false date mismatch)', () => {
    const gstr2b = [{
      supplierGstin: '27XYZAB5678C1Z9', supplierName: 'S',
      invoiceNumber: 'PUR-DDMM', invoiceDate: '05/01/2025',
      taxableValue: 1000, igst: 0, cgst: 90, sgst: 90, cess: 0}];
    const purchases = [makeInvoice({
      invoiceNumber: 'PUR-DDMM', sellerGst: '27XYZAB5678C1Z9', date: '2025-01-05',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r = reconcileWithPurchases(gstr2b, purchases);
    expect(r.matched.length).toBe(1);
    expect(r.mismatched.length).toBe(0);
    expect(r.dateMismatches.length).toBe(0); 
  });

  it('C1: text-format 2B date (15-Jan-2025) still parses (control)', () => {
    const gstr2b = [{
      supplierGstin: '27XYZAB5678C1Z9', supplierName: 'S',
      invoiceNumber: 'PUR-TXT', invoiceDate: '15-Jan-2025',
      taxableValue: 1000, igst: 0, cgst: 90, sgst: 90, cess: 0}];
    const purchases = [makeInvoice({
      invoiceNumber: 'PUR-TXT', sellerGst: '27XYZAB5678C1Z9', date: '2025-01-15',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r = reconcileWithPurchases(gstr2b, purchases);
    expect(r.dateMismatches.length).toBe(0);
  });

  it('C1: an unparseable 2B date still produces NO dateMismatch entry (NaN semantics preserved)', () => {
    const gstr2b = [{
      supplierGstin: '27XYZAB5678C1Z9', supplierName: 'S',
      invoiceNumber: 'PUR-BAD', invoiceDate: 'not-a-date',
      taxableValue: 1000, igst: 0, cgst: 90, sgst: 90, cess: 0}];
    const purchases = [makeInvoice({
      invoiceNumber: 'PUR-BAD', sellerGst: '27XYZAB5678C1Z9', date: '2025-01-15',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const r = reconcileWithPurchases(gstr2b, purchases);
    expect(r.dateMismatches.length).toBe(0);
  });

  it('M2: purchase without _totals (recomputed via getCachedTotals) reconciles — no false mismatch', () => {
    const gstr2b = [{
      supplierGstin: '27XYZAB5678C1Z9', supplierName: 'S',
      invoiceNumber: 'PUR-NOTOTALS', invoiceDate: '2025-01-15',
      taxableValue: 1000, igst: 0, cgst: 90, sgst: 90, cess: 0}];
    const purchases = [makeInvoice({
      invoiceNumber: 'PUR-NOTOTALS', sellerGst: '27XYZAB5678C1Z9',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    delete (purchases[0] as Invoice & { _totals?: unknown })._totals;
    const r = reconcileWithPurchases(gstr2b, purchases);
    expect(r.matched.length).toBe(1);
    expect(r.mismatched.length).toBe(0);
  });

  it('M2: purchase debit note with NEGATIVE engine totals reconciles against a positive 2B CDNR entry', () => {
    const gstr2b = [{
      supplierGstin: '27XYZAB5678C1Z9', supplierName: 'S',
      invoiceNumber: 'PDN-1', invoiceDate: '2025-01-15',
      taxableValue: 1000, igst: 0, cgst: 90, sgst: 90, cess: 0}];
    const purchases = [makeInvoice({
      invoiceNumber: 'PDN-1', sellerGst: '27XYZAB5678C1Z9', transactionType: 'purchase_debit_note',
      items: [makeItem({ quantity: -1, price: 1000, cgst: 9, sgst: 9 })]})];
    expect(purchases[0]._totals!.taxableAmount).toBe(-1000);
    expect(purchases[0]._totals!.totalCgst).toBe(-90);
    const r = reconcileWithPurchases(gstr2b, purchases);
    expect(r.matched.length).toBe(1);
    expect(r.mismatched.length).toBe(0);
  });

  it('M2: pre-negated PDN display clone (positive totals) also reconciles', () => {
    const gstr2b = [{
      supplierGstin: '27XYZAB5678C1Z9', supplierName: 'S',
      invoiceNumber: 'PDN-CLONE', invoiceDate: '2025-01-15',
      taxableValue: 1000, igst: 0, cgst: 90, sgst: 90, cess: 0}];
    const purchases = [makeInvoice({
      invoiceNumber: 'PDN-CLONE', sellerGst: '27XYZAB5678C1Z9', transactionType: 'purchase_debit_note',
      items: [makeItem({ quantity: -1, price: 1000, cgst: 9, sgst: 9 })]})];
    const clone = {
      ...purchases[0],
      _totals: {
        ...purchases[0]._totals!,
        taxableAmount: -purchases[0]._totals!.taxableAmount,
        totalCgst: -purchases[0]._totals!.totalCgst,
        totalSgst: -purchases[0]._totals!.totalSgst,
        totalIgst: -purchases[0]._totals!.totalIgst,
      } as Invoice['_totals'],
    };
    const r = reconcileWithPurchases(gstr2b, [clone]);
    expect(r.matched.length).toBe(1);
    expect(r.mismatched.length).toBe(0);
  });
});

describe('calculateGstr3b — itcReversals seeding [Task 5-c H5]', () => {
  const period = { year: '2025', month: '01' };

  it('H5: itcReversals {cgst: 100} seeds 4(B), reduces net ITC by 100, and raises cash payable', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'INV-1', buyerGst: '27XYZAB5678C1Z9',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const purchases = [makeInvoice({
      invoiceNumber: 'PUR-1', transactionType: 'purchase',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      items: [makeItem({ quantity: 1, price: 2000, cgst: 9, sgst: 9 })]})];
    const r = calculateGstr3b(sales, purchases, period, { itcReversals: { cgst: 100 } });
    expect(r.itc.reversed.cgst).toBe(100);
    expect(r.itc.reversed.sgst).toBe(0);
    expect(r.itc.available.cgst).toBe(180);
    expect(r.itc.net.cgst).toBe(80);
    expect(r.taxPayable.itcUsed.cgst).toBe(80);
    expect(r.taxPayable.netPayable.cgst).toBe(10);
  });

  it('H5: without itcReversals the 4(B) row stays zero (pre-fix behavior when option omitted)', () => {
    const purchases = [makeInvoice({
      invoiceNumber: 'PUR-1', transactionType: 'purchase',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      items: [makeItem({ quantity: 1, price: 2000, cgst: 9, sgst: 9 })]})];
    const r = calculateGstr3b([], purchases, period);
    expect(r.itc.reversed.cgst).toBe(0);
    expect(r.itc.net.cgst).toBe(180);
  });

  it('H5: different itcReversals do not reuse a stale cached result', () => {
    const purchases = [makeInvoice({
      invoiceNumber: 'PUR-1', transactionType: 'purchase',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      items: [makeItem({ quantity: 1, price: 2000, cgst: 9, sgst: 9 })]})];
    const r1 = calculateGstr3b([], purchases, period, { itcReversals: { cgst: 50 } });
    const r2 = calculateGstr3b([], purchases, period, { itcReversals: { cgst: 100 } });
    expect(r1.itc.reversed.cgst).toBe(50);
    expect(r2.itc.reversed.cgst).toBe(100);
    expect(r2).not.toBe(r1);
  });

  it('H5: all four heads are seeded (igst example)', () => {
    const purchases = [makeInvoice({
      invoiceNumber: 'PUR-IGST', transactionType: 'purchase',
      sellerGst: '29XYZAB1234C1Z5', buyerGst: '',
      placeOfSupply: '27-Maharashtra', 
      items: [makeItem({ quantity: 1, price: 2000, igst: 18 })]})];
    const r = calculateGstr3b([], purchases, period, { itcReversals: { igst: 40 } });
    expect(r.itc.reversed.igst).toBe(40);
    expect(r.itc.net.igst).toBe(320); 
  });
});

describe('calculateGstr9 — itcReversals seeding (Table 8B/8C) [Task 5-c H5]', () => {
  it('H5: itcReversals seeds Table 8B and reduces Table 8C net ITC', () => {
    const purchases = [makeInvoice({
      id: 'p1', date: '2024-04-15', invoiceNumber: 'PUR-1', transactionType: 'purchase',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      items: [makeItem({ quantity: 1, price: 2000, cgst: 9, sgst: 9 })]})];
    const r = calculateGstr9([], purchases, '2024-25', undefined, { cgst: 100 });
    expect(r.itcReversed.cgst).toBe(100);
    expect(r.itcNet.cgst).toBe(80); 
    expect(r.itcAvailable.cgst).toBe(180); 
  });

  it('H5: without itcReversals Table 8B stays zero (default behavior preserved)', () => {
    const purchases = [makeInvoice({
      id: 'p1', date: '2024-04-15', invoiceNumber: 'PUR-1', transactionType: 'purchase',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      items: [makeItem({ quantity: 1, price: 2000, cgst: 9, sgst: 9 })]})];
    const r = calculateGstr9([], purchases, '2024-25');
    expect(r.itcReversed.cgst).toBe(0);
    expect(r.itcNet.cgst).toBe(180);
  });

  it('H5: reversal seed flows into Part V — higher cash payable / lower closing ITC', () => {
    const sales = [makeInvoice({
      id: 's1', date: '2024-04-15', invoiceNumber: 'INV-1', buyerGst: '27XYZAB5678C1Z9',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })]})];
    const purchases = [makeInvoice({
      id: 'p1', date: '2024-04-15', invoiceNumber: 'PUR-1', transactionType: 'purchase',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      items: [makeItem({ quantity: 1, price: 2000, cgst: 9, sgst: 9 })]})];
    const without = calculateGstr9(sales, purchases, '2024-25');
    const withRev = calculateGstr9(sales, purchases, '2024-25', undefined, { cgst: 100 });
    expect(without.partV.itcUtilized.cgst).toBe(90);
    expect(without.partV.taxPaidCash.cgst).toBe(0);
    expect(withRev.partV.itcUtilized.cgst).toBe(80);
    expect(withRev.partV.taxPaidCash.cgst).toBe(0);
  });
});

describe('QA 1.0.22 — D4: GSTR-1 Table 12 (HSN) export/SEZ treatment', () => {
  const mhSeller = { sellerGst: '27ABCDE1234F1Z5' };
  const period = { year: '2025', month: '01' };

  it('LUT export with home-state POS: Table 12 keeps txval but zeroes ALL tax heads (engine parity)', () => {
    const lutExport = makeInvoice({
      id: 'exp-lut', invoiceNumber: 'EXP-1', buyerGst: '',
      placeOfSupply: '27-Maharashtra', 
      isExport: true, exportType: 'lut',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
      ...mhSeller,
    });
    const totals = getInvoiceTotals(lutExport);
    expect(totals.totalCgst + totals.totalSgst + totals.totalIgst).toBe(0);
    expect(totals.taxableAmount).toBeCloseTo(1000, 2);
    const r = buildGstr1Json([lutExport], mhSeller.sellerGst, period);
    const row = r.hsn.data[0];
    expect(row.txval).toBeCloseTo(1000, 2);
    expect(row.camt).toBe(0);
    expect(row.samt).toBe(0);
    expect(row.iamt).toBe(0);
    expect(row.csmt).toBe(0);
  });

  it('export-with-IGST with home-state POS: Table 12 reports IGST (inter-state by statute), never a CGST+SGST split', () => {
    const igstExport = makeInvoice({
      id: 'exp-igst', invoiceNumber: 'EXP-2', buyerGst: '',
      placeOfSupply: '27-Maharashtra',
      isExport: true, exportType: 'igst',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
      ...mhSeller,
    });
    const r = buildGstr1Json([igstExport], mhSeller.sellerGst, period);
    const row = r.hsn.data[0];
    expect(row.txval).toBeCloseTo(1000, 2);
    expect(row.iamt).toBeCloseTo(180, 0); 
    expect(row.camt).toBe(0);
    expect(row.samt).toBe(0);
  });

  it('SEZ-without-IGST: zero-rated in Table 12 (taxable preserved)', () => {
    const sez = makeInvoice({
      id: 'sez-1', invoiceNumber: 'SEZ-1', buyerGst: '',
      placeOfSupply: '27-Maharashtra',
      isSez: true, sezType: 'without_igst',
      items: [makeItem({ quantity: 1, price: 500, cgst: 9, sgst: 9 })],
      ...mhSeller,
    });
    const r = buildGstr1Json([sez], mhSeller.sellerGst, period);
    const row = r.hsn.data[0];
    expect(row.txval).toBeCloseTo(500, 2);
    expect(row.camt).toBe(0);
    expect(row.samt).toBe(0);
    expect(row.iamt).toBe(0);
  });

  it('deemed export keeps POS-based (intra-state) treatment — Table 12 reports CGST+SGST', () => {
    const deemed = makeInvoice({
      id: 'exp-deemed', invoiceNumber: 'EXP-3', buyerGst: '',
      placeOfSupply: '27-Maharashtra',
      isExport: true, exportType: 'deemed',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
      ...mhSeller,
    });
    const r = buildGstr1Json([deemed], mhSeller.sellerGst, period);
    const row = r.hsn.data[0];
    expect(row.camt).toBeCloseTo(90, 1);
    expect(row.samt).toBeCloseTo(90, 1);
    expect(row.iamt).toBe(0);
  });

  it('GSTR-9 Part VII mirrors the same LUT zero-rating (reconciles with GSTR-1)', () => {
    const lutExport = makeInvoice({
      id: 'exp-lut-9', date: '2024-06-15', invoiceNumber: 'EXP-9', buyerGst: '',
      placeOfSupply: '27-Maharashtra',
      isExport: true, exportType: 'lut',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
      ...mhSeller,
    });
    const r9 = calculateGstr9([lutExport], [], '2024-25');
    const row = r9.partVII.find((d: { hsn: string }) => d.hsn === '998314');
    expect(row).toBeDefined();
    expect(row!.taxable).toBeCloseTo(1000, 2);
    expect(row!.cgst).toBe(0);
    expect(row!.sgst).toBe(0);
    expect(row!.igst).toBe(0);
  });
});

describe('QA 1.0.22 — D7: GSTR-3B RCM purchase return (purchase debit note under RCM)', () => {
  const period = { year: '2025', month: '01' };

  it('RCM purchase + RCM purchase return: 3.1(d), 4(A)(3) and output liability all net to zero', () => {
    const rcmPurchase = makeInvoice({
      id: 'rcm-p', invoiceNumber: 'PUR-RCM', transactionType: 'purchase',
      buyerGst: '', sellerGst: '27XYZAB5678C1Z9',
      reverseCharge: 'Yes',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    });
    const rcmReturn = makeInvoice({
      id: 'rcm-ret', invoiceNumber: 'PDR-RCM', transactionType: 'purchase_debit_note',
      buyerGst: '', sellerGst: '27XYZAB5678C1Z9',
      reverseCharge: 'Yes',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    });
    const r = calculateGstr3b([], [rcmPurchase, rcmReturn], period);
    expect(r.rcmInward.cgst).toBeCloseTo(0, 5);
    expect(r.rcmInward.sgst).toBeCloseTo(0, 5);
    expect(r.itcRcm.cgst).toBeCloseTo(0, 5);
    expect(r.itc.available.cgst).toBe(0);
    expect(r.taxPayable.rcmCash.cgst).toBe(0);
    expect(r.taxPayable.rcmCash.sgst).toBe(0);
  });

  it('NON-RCM purchase return still reverses the regular 4(A)(5) ITC bucket (unchanged behaviour)', () => {
    const purchase = makeInvoice({
      id: 'p-normal', invoiceNumber: 'PUR-N', transactionType: 'purchase',
      buyerGst: '', sellerGst: '27XYZAB5678C1Z9',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    });
    const ret = makeInvoice({
      id: 'p-normal-ret', invoiceNumber: 'PDR-N', transactionType: 'purchase_debit_note',
      buyerGst: '', sellerGst: '27XYZAB5678C1Z9',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    });
    const r = calculateGstr3b([], [purchase, ret], period);
    expect(r.itc.available.cgst).toBeCloseTo(0, 5);
    expect(r.rcmInward.cgst).toBe(0);
  });
});

describe('buildGstr1Json — date-aware B2CL threshold (v1.0.42 item 2.1)', () => {
  const sellerGst = '27ABCDE1234F1Z5';

  it('₹1.5L inter-state B2C invoice dated 2024-07-31 → B2CS (old ₹2.5L threshold)', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'INV-PRE',
      date: '2024-07-31',
      buyerGst: '',
      sellerGst,
      placeOfSupply: '29-Karnataka', 
      items: [makeItem({ quantity: 1, price: 150000, igst: 18 })],
    })];
    const r = buildGstr1Json(sales, sellerGst, { year: '2024', month: '07' });
    expect(r.b2cl.length).toBe(0);
    expect(r.b2cs.length).toBe(1);
  });

  it('₹1.5L inter-state B2C invoice dated 2024-08-01 → B2CL (new ₹1L threshold)', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'INV-POST',
      date: '2024-08-01',
      buyerGst: '',
      sellerGst,
      placeOfSupply: '29-Karnataka', 
      items: [makeItem({ quantity: 1, price: 150000, igst: 18 })],
    })];
    const r = buildGstr1Json(sales, sellerGst, { year: '2024', month: '08' });
    expect(r.b2cl.length).toBe(1);
    expect((r.b2cl[0] as { inum: string }).inum).toBe('INV-POST');
    expect(r.b2cs.length).toBe(0);
  });

  it('₹3L inter-state B2C invoice dated 2024-07-31 still goes to B2CL (above both thresholds)', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'INV-BIG-PRE',
      date: '2024-07-31',
      buyerGst: '',
      sellerGst,
      placeOfSupply: '29-Karnataka',
      items: [makeItem({ quantity: 1, price: 300000, igst: 18 })],
    })];
    const r = buildGstr1Json(sales, sellerGst, { year: '2024', month: '07' });
    expect(r.b2cl.length).toBe(1);
  });
});

describe('calculateGstr9 — Table 9 from monthly 3B sums (v1.0.42 item 2.3)', () => {
  it('the April/May example: April pays ₹100 CGST in cash, May brings the credit — cash stays ₹100', () => {
    const aprilSale = makeInvoice({
      id: 's-apr', date: '2024-04-10', invoiceNumber: 'INV-APR',
      sellerGst: '27ABCDE1234F1Z5', placeOfSupply: '27-Maharashtra',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 10, sgst: 10 })],
    });
    const mayPurchase = makeInvoice({
      id: 'p-may', date: '2024-05-15', invoiceNumber: 'PUR-MAY', transactionType: 'purchase',
      sellerGst: '27ABCDE1234F1Z5', placeOfSupply: '27-Maharashtra',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 10, sgst: 10 })],
    });
    const r = calculateGstr9([aprilSale], [mayPurchase], '2024-25');

    expect(r.partV.taxPaidCash.cgst).toBe(100);
    expect(r.partV.taxPaidItc.cgst).toBe(0);
    expect(r.partV.itcUtilized.cgst).toBe(100);
    expect(r.partV.totalTaxPaid.cgst).toBe(100);
  });
});

describe('computeLateFee — dual-act totals per tier (v1.0.42 item 2.6 verification)', () => {
  const due = '2025-01-20';
  const filed100 = '2025-04-30'; 

  it('nil return: ₹20/day TOTAL (₹10/act), capped ₹500 TOTAL (₹250/act)', () => {
    const short = computeLateFee('2025-01-25', due, true); 
    expect(short.cgst).toBe(50);   
    expect(short.sgst).toBe(50);
    expect(short.total).toBe(100); 
    const capped = computeLateFee(filed100, due, true);
    expect(capped.cgst).toBe(250); 
    expect(capped.sgst).toBe(250);
    expect(capped.total).toBe(500); 
  });

  it('non-nil tier 1 (AATO ≤ ₹1.5 cr): ₹50/day TOTAL, capped ₹2,000 TOTAL', () => {
    const short = computeLateFee('2025-01-25', due, false, { prevTurnover: 10000000 });
    expect(short.total).toBe(250); 
    const capped = computeLateFee(filed100, due, false, { prevTurnover: 10000000 });
    expect(capped.cgst).toBe(1000); 
    expect(capped.sgst).toBe(1000);
    expect(capped.total).toBe(2000); 
  });

  it('non-nil tier 2 (₹1.5–5 cr): capped ₹5,000 TOTAL', () => {
    const capped = computeLateFee(filed100, due, false, { prevTurnover: 30000000 });
    expect(capped.cgst).toBe(2500);
    expect(capped.sgst).toBe(2500);
    expect(capped.total).toBe(5000);
  });

  it('non-nil tier 3 (> ₹5 cr): capped ₹10,000 TOTAL', () => {
    const capped = computeLateFee('2025-08-08', due, false, { prevTurnover: 60000000 });
    expect(capped.cgst).toBe(5000);
    expect(capped.sgst).toBe(5000);
    expect(capped.total).toBe(10000);
  });
});
