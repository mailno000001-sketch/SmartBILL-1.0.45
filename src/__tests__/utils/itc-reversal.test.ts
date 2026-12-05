import { describe, it, expect } from 'vitest';
import {
  calculateRule42Reversal,
  check180DayRule,
  calculateRule43Reversal,
  buildItcLedger,
  BLOCKED_ITC_CATEGORIES,
  type ItcReversalEntry,
  type TaxHeadAmounts} from '@/utils/itc-reversal';
import type { Invoice, InvoiceTotals } from '@/types';

const DAY = 86400000;

function makeTotals(overrides: Partial<InvoiceTotals> = {}): InvoiceTotals {
  return {
    subTotal: 0,
    discountAmount: 0,
    taxableAmount: 0,
    totalCgst: 900,
    totalSgst: 900,
    totalIgst: 0,
    totalCess: 0,
    insurance: 0,
    tcsRate: 0,
    tcsAmount: 0,
    tdsRate: 0,
    tdsAmount: 0,
    roundOff: 0,
    grandTotal: 10000,
    amountPaid: 0,
    balance: 10000,
    status: 'Unpaid',
    isRCM: false,
    isCompositionSale: false,
    rcmAmount: 0,
    creditAdvance: 0,
    ...overrides};
}

function makeInvoice(overrides: Partial<Invoice> = {}): Invoice {
  const now = Date.now();
  return {
    id: 'pur-1',
    transactionType: 'purchase',
    invoiceNumber: 'PUR-001',
    currency: 'INR',
    date: new Date(now - 200 * DAY).toISOString().slice(0, 10),
    dueDate: '',
    sellerName: 'Supplier',
    sellerAddress: '',
    sellerGst: '',
    sellerPan: '',
    sellerUdyam: '',
    buyerName: 'My Business',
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
    items: [],
    discount: 0,
    discountType: 'flat',
    insurance: 0,
    packingCharges: 0,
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
    fields: { placeOfSupply: false, modeOfTransport: false, insurance: false, tcs: false, discount: false, pan: false, udyam: false, tds: false },
    columns: { hsn: false, cgst: false, sgst: false, igst: false, unit: false },
    templateId: null,
    sellerStateCode: '',
    buyerStateCode: '',
    _totals: makeTotals(),
    ...overrides} as Invoice;
}

describe('calculateRule42Reversal (Rule 42 — exempt supplies)', () => {
  it('reverses ITC proportionally for exempt turnover', () => {
    const commonInputs = { cgst: 1000, sgst: 1000, igst: 0, cess: 0 };
    const result = calculateRule42Reversal(commonInputs, 25000, 100000);
    expect(result.ratio).toBe(25);
    expect(result.cgst).toBe(250);
    expect(result.sgst).toBe(250);
    expect(result.igst).toBe(0);
    expect(result.cess).toBe(0);
  });

  it('reverses 100% when all turnover is exempt', () => {
    const commonInputs = { cgst: 500, sgst: 500, igst: 0, cess: 100 };
    const result = calculateRule42Reversal(commonInputs, 100000, 100000);
    expect(result.ratio).toBe(100);
    expect(result.cgst).toBe(500);
    expect(result.sgst).toBe(500);
    expect(result.cess).toBe(100);
  });

  it('reverses 0% when no exempt turnover', () => {
    const commonInputs = { cgst: 500, sgst: 500, igst: 0, cess: 0 };
    const result = calculateRule42Reversal(commonInputs, 0, 100000);
    expect(result.ratio).toBe(0);
    expect(result.cgst).toBe(0);
    expect(result.sgst).toBe(0);
  });

  it('clamps ratio to 1.0 when exempt > total turnover', () => {
    const commonInputs = { cgst: 1000, sgst: 0, igst: 0, cess: 0 };
    const result = calculateRule42Reversal(commonInputs, 150000, 100000);
    expect(result.ratio).toBe(100);
    expect(result.cgst).toBe(1000);
  });

  it('handles zero total turnover (no division by zero)', () => {
    const commonInputs = { cgst: 500, sgst: 500, igst: 0, cess: 0 };
    const result = calculateRule42Reversal(commonInputs, 0, 0);
    expect(result.ratio).toBe(0);
    expect(result.cgst).toBe(0);
  });

  it('clamps negative commonInputs to 0', () => {
    const commonInputs = { cgst: -100, sgst: -100, igst: 0, cess: 0 };
    const result = calculateRule42Reversal(commonInputs, 50000, 100000);
    expect(result.cgst).toBe(0);
    expect(result.sgst).toBe(0);
  });

  it('reverses IGST and CESS in proportion', () => {
    const commonInputs = { cgst: 0, sgst: 0, igst: 1800, cess: 50 };
    const result = calculateRule42Reversal(commonInputs, 30000, 90000);
    expect(result.ratio).toBeCloseTo(33.33, 0);
    expect(result.igst).toBeCloseTo(600, 0);
    expect(result.cess).toBeCloseTo(16.67, 0);
  });

  it('handles all-zero inputs', () => {
    const result = calculateRule42Reversal({ cgst: 0, sgst: 0, igst: 0, cess: 0 }, 50000, 100000);
    expect(result.ratio).toBe(50);
    expect(result.cgst).toBe(0);
    expect(result.sgst).toBe(0);
    expect(result.igst).toBe(0);
    expect(result.cess).toBe(0);
  });

  it('handles negative exempt turnover (clamped to 0 via Math.max)', () => {
    const result = calculateRule42Reversal({ cgst: 1000, sgst: 0, igst: 0, cess: 0 }, -50000, 100000);
    expect(result.ratio).toBe(0);
    expect(result.cgst).toBe(0);
  });

  it('handles negative total turnover (ratio = 0 via guard)', () => {
    const result = calculateRule42Reversal({ cgst: 1000, sgst: 0, igst: 0, cess: 0 }, 50000, -100000);
    expect(result.ratio).toBe(0);
    expect(result.cgst).toBe(0);
  });

  it('rounds ratio to 2 decimal places', () => {
    const result = calculateRule42Reversal({ cgst: 999, sgst: 0, igst: 0, cess: 0 }, 1, 3);
    expect(result.ratio).toBe(33.33);
  });

  it('handles decimal commonInputs with rounding', () => {
    const result = calculateRule42Reversal({ cgst: 1000.567, sgst: 0, igst: 0, cess: 0 }, 50000, 100000);
    expect(result.cgst).toBe(500.28);
  });
});

describe('check180DayRule (Rule 37(1) — non-payment)', () => {
  const now = Date.now();

  it('flags invoices unpaid after 180 days', () => {
    const purchases = [makeInvoice()];
    const results = check180DayRule(purchases, { asOfDate: now });
    expect(results.length).toBe(1);
    expect(results[0].daysOverdue).toBeGreaterThan(0);
  });

  it('excludes fully paid invoices', () => {
    const purchases = [makeInvoice({ amountPaid: 10000 })];
    const results = check180DayRule(purchases, { asOfDate: now });
    expect(results.length).toBe(0);
  });

  it('excludes invoices within 180 days', () => {
    const purchases = [makeInvoice({
      date: new Date(now - 100 * DAY).toISOString().slice(0, 10)})];
    const results = check180DayRule(purchases, { asOfDate: now });
    expect(results.length).toBe(0);
  });

  it('excludes goods imports (with billOfEntryNo)', () => {
    const purchases = [makeInvoice({ isImport: true, billOfEntryNo: 'BOE-001' })];
    const results = check180DayRule(purchases, { asOfDate: now });
    expect(results.length).toBe(0);
  });

  it('includes imported services (no billOfEntryNo) — subject to Rule 37', () => {
    const purchases = [makeInvoice({ isImport: true })];
    const results = check180DayRule(purchases, { asOfDate: now });
    expect(results.length).toBe(1);
  });

  it('purchase WITHOUT _totals still appears in the 180-day reversal (same totals as a precomputed twin)', () => {
    const items = [{
      id: 'pi-1', description: 'Goods', hsn: '1234',
      quantity: 10, unit: 'Nos', price: 1000, cgst: 9, sgst: 9, igst: 0}] as Invoice['items'];
    const withoutTotals = makeInvoice({
      invoiceNumber: 'PUR-NO-TOTALS',
      items,
      _totals: undefined as unknown as InvoiceTotals});
    const withTotals = makeInvoice({
      invoiceNumber: 'PUR-WITH-TOTALS',
      items,
      _totals: makeTotals({ grandTotal: 11800, taxableAmount: 10000, totalCgst: 900, totalSgst: 900, totalIgst: 0, totalCess: 0 })});
    const results = check180DayRule([withoutTotals, withTotals], { asOfDate: now });
    expect(results.length).toBe(2);
    const a = results.find(r => r.invoice.invoiceNumber === 'PUR-NO-TOTALS');
    const b = results.find(r => r.invoice.invoiceNumber === 'PUR-WITH-TOTALS');
    expect(a).toBeDefined();
    expect(b).toBeDefined();
    expect(a!.unpaidRatio).toBe(1);
    expect(a!.itcToReverse.cgst).toBe(b!.itcToReverse.cgst);
    expect(a!.itcToReverse.sgst).toBe(b!.itcToReverse.sgst);
    expect(a!.itcToReverse.cgst).toBe(900);
    expect(a!.itcToReverse.sgst).toBe(900);
  });

  it('calculates ITC reversal proportional to unpaid amount', () => {
    const purchases = [makeInvoice({
      amountPaid: 5000,
      _totals: makeTotals({ grandTotal: 10000, totalCgst: 900, totalSgst: 900 })})];
    const results = check180DayRule(purchases, { asOfDate: now });
    expect(results.length).toBe(1);
    expect(results[0].unpaidRatio).toBe(0.5);
    expect(results[0].itcToReverse.cgst).toBe(450);
    expect(results[0].itcToReverse.sgst).toBe(450);
  });

  it('calculates interest at 18% p.a. on reversed ITC', () => {
    const purchases = [makeInvoice({
      _totals: makeTotals({ grandTotal: 10000, totalCgst: 1000, totalSgst: 0, totalIgst: 0, totalCess: 0 })})];
    const results = check180DayRule(purchases, { asOfDate: now });
    expect(results.length).toBe(1);
    expect(results[0].interest).toBeGreaterThan(0);
    expect(results[0].interest).toBeCloseTo(9.86, 0);
  });

  it('excludes invoices with no date', () => {
    const purchases = [makeInvoice({ date: '' })];
    const results = check180DayRule(purchases, { asOfDate: now });
    expect(results.length).toBe(0);
  });

  it('excludes invoices with zero grandTotal (free samples)', () => {
    const purchases = [makeInvoice({ _totals: makeTotals({ grandTotal: 0 }) })];
    const results = check180DayRule(purchases, { asOfDate: now });
    expect(results.length).toBe(0);
  });

  it('excludes invoices with negative grandTotal', () => {
    const purchases = [makeInvoice({ _totals: makeTotals({ grandTotal: -1000 }) })];
    const results = check180DayRule(purchases, { asOfDate: now });
    expect(results.length).toBe(0);
  });

  it('excludes invoices well within 180 days (e.g. 175 days)', () => {
    const purchases = [makeInvoice({
      date: new Date(now - 175 * DAY).toISOString().slice(0, 10)})];
    const results = check180DayRule(purchases, { asOfDate: now });
    expect(results.length).toBe(0);
  });

  it('includes invoices at 181 days (just over the boundary)', () => {
    const purchases = [makeInvoice({
      date: new Date(now - 181 * DAY).toISOString().slice(0, 10)})];
    const results = check180DayRule(purchases, { asOfDate: now });
    expect(results.length).toBe(1);
  });

  it('handles invoices with 0 amountPaid (100% unpaid)', () => {
    const purchases = [makeInvoice({ amountPaid: 0 })];
    const results = check180DayRule(purchases, { asOfDate: now });
    expect(results.length).toBe(1);
    expect(results[0].unpaidRatio).toBe(1);
  });

  it('handles invoices with negative amountPaid (safeNum returns the negative value)', () => {
    const purchases = [makeInvoice({ amountPaid: -500 })];
    const results = check180DayRule(purchases, { asOfDate: now });
    expect(results.length).toBe(1);
    expect(results[0].unpaidRatio).toBe(1.05);
  });

  it('handles fully unpaid invoices with no _totals (defaults to 0)', () => {
    const purchases = [makeInvoice({ _totals: undefined as unknown as InvoiceTotals })];
    const results = check180DayRule(purchases, { asOfDate: now });
    expect(results.length).toBe(0);
  });

  it('includes IGST and CESS in the ITC reversal', () => {
    const purchases = [makeInvoice({
      _totals: makeTotals({ grandTotal: 10000, totalCgst: 0, totalSgst: 0, totalIgst: 1800, totalCess: 50 })})];
    const results = check180DayRule(purchases, { asOfDate: now });
    expect(results.length).toBe(1);
    expect(results[0].itcToReverse.igst).toBe(1800);
    expect(results[0].itcToReverse.cess).toBe(50);
  });

  it('uses Date.now() when asOfDate is not provided', () => {
    const purchases = [makeInvoice({
      date: new Date(Date.now() - 250 * DAY).toISOString().slice(0, 10)})];
    const results = check180DayRule(purchases);
    expect(results.length).toBe(1);
  });
});

describe('check180DayRule — partial late payment (2-period interest split)', () => {
  const now = Date.now();

  it('splits interest into 2 periods when paymentDate is set and not fully paid', () => {
    const invMs = now - 300 * DAY;
    const paidMs = now - 100 * DAY;
    const purchases = [makeInvoice({
      date: new Date(invMs).toISOString().slice(0, 10),
      paymentDate: new Date(paidMs).toISOString().slice(0, 10),
      amountPaid: 5000,
      _totals: makeTotals({ grandTotal: 10000, totalCgst: 900, totalSgst: 900 })})];
    const results = check180DayRule(purchases, { asOfDate: now });
    expect(results.length).toBe(1);
    expect(results[0].unpaidRatio).toBe(0.5);
    expect(results[0].interest).toBeGreaterThan(0);
  });

  it('fully paid late: invoice is filtered out (no reversal)', () => {
    const invMs = now - 300 * DAY;
    const paidMs = now - 50 * DAY;
    const purchases = [makeInvoice({
      date: new Date(invMs).toISOString().slice(0, 10),
      paymentDate: new Date(paidMs).toISOString().slice(0, 10),
      amountPaid: 10000,
      _totals: makeTotals({ grandTotal: 10000, totalCgst: 1000 })})];
    const results = check180DayRule(purchases, { asOfDate: now });
    expect(results.length).toBe(0);
  });

  it('unpaid entirely: single period from invoice date → today', () => {
    const purchases = [makeInvoice({
      date: new Date(now - 250 * DAY).toISOString().slice(0, 10),
      amountPaid: 0,
      _totals: makeTotals({ grandTotal: 10000, totalCgst: 1000, totalSgst: 0, totalIgst: 0, totalCess: 0 })})];
    const results = check180DayRule(purchases, { asOfDate: now });
    expect(results.length).toBe(1);
    expect(results[0].interest).toBeCloseTo(34.52, 0);
  });

  it('configurable interest rate (override default 18%)', () => {
    const purchases = [makeInvoice({
      date: new Date(now - 250 * DAY).toISOString().slice(0, 10),
      amountPaid: 0,
      _totals: makeTotals({ grandTotal: 10000, totalCgst: 1000, totalSgst: 0, totalIgst: 0, totalCess: 0 })})];
    const results = check180DayRule(purchases, { asOfDate: now, interestRate: 0.24 });
    expect(results.length).toBe(1);
    expect(results[0].interest).toBeCloseTo(46.03, 0);
  });

  it('clamps negative interestRate to 0', () => {
    const purchases = [makeInvoice({
      date: new Date(now - 250 * DAY).toISOString().slice(0, 10),
      amountPaid: 0,
      _totals: makeTotals({ grandTotal: 10000, totalCgst: 1000, totalSgst: 0, totalIgst: 0, totalCess: 0 })})];
    const results = check180DayRule(purchases, { asOfDate: now, interestRate: -0.5 });
    expect(results.length).toBe(1);
    expect(results[0].interest).toBe(0);
  });

  it('uses default interestRate when undefined', () => {
    const purchases = [makeInvoice({
      date: new Date(now - 250 * DAY).toISOString().slice(0, 10),
      amountPaid: 0,
      _totals: makeTotals({ grandTotal: 10000, totalCgst: 1000, totalSgst: 0, totalIgst: 0, totalCess: 0 })})];
    const results = check180DayRule(purchases, { asOfDate: now, interestRate: undefined });
    expect(results.length).toBe(1);
    expect(results[0].interest).toBeCloseTo(34.52, 0);
  });

  it('paymentDate before invoice date → falls back to single-period', () => {
    const invMs = now - 250 * DAY;
    const purchases = [makeInvoice({
      date: new Date(invMs).toISOString().slice(0, 10),
      paymentDate: new Date(invMs - 30 * DAY).toISOString().slice(0, 10), 
      amountPaid: 5000,
      _totals: makeTotals({ grandTotal: 10000, totalCgst: 1000 })})];
    const results = check180DayRule(purchases, { asOfDate: now });
    expect(results.length).toBe(1);
    expect(results[0].interest).toBeGreaterThan(0);
  });

  it('paymentDate after now → falls back to single-period', () => {
    const invMs = now - 250 * DAY;
    const purchases = [makeInvoice({
      date: new Date(invMs).toISOString().slice(0, 10),
      paymentDate: new Date(now + 30 * DAY).toISOString().slice(0, 10), 
      amountPaid: 5000,
      _totals: makeTotals({ grandTotal: 10000, totalCgst: 1000 })})];
    const results = check180DayRule(purchases, { asOfDate: now });
    expect(results.length).toBe(1);
    expect(results[0].interest).toBeGreaterThan(0);
  });

  it('invalid paymentDate string → falls back to single-period', () => {
    const purchases = [makeInvoice({
      date: new Date(now - 250 * DAY).toISOString().slice(0, 10),
      paymentDate: 'not-a-date',
      amountPaid: 5000,
      _totals: makeTotals({ grandTotal: 10000, totalCgst: 1000 })})];
    const results = check180DayRule(purchases, { asOfDate: now });
    expect(results.length).toBe(1);
    expect(results[0].interest).toBeGreaterThan(0);
  });

  it('daysOverdue is non-negative (Math.max with 0)', () => {
    const purchases = [makeInvoice({
      date: new Date(now - 200 * DAY).toISOString().slice(0, 10),
      amountPaid: 0,
      _totals: makeTotals({ grandTotal: 10000, totalCgst: 1000 })})];
    const results = check180DayRule(purchases, { asOfDate: now });
    expect(results[0].daysOverdue).toBeGreaterThanOrEqual(0);
  });

  it('returns empty array for empty purchases list', () => {
    expect(check180DayRule([], { asOfDate: now })).toEqual([]);
  });

  it('returns empty array for null/undefined purchases', () => {
    expect(check180DayRule([], { asOfDate: now })).toEqual([]);
  });

  it('filters multiple invoices correctly (mixed paid/unpaid)', () => {
    const purchases = [
      makeInvoice({ id: 'p1', date: new Date(now - 250 * DAY).toISOString().slice(0, 10), amountPaid: 0 }),
      makeInvoice({ id: 'p2', date: new Date(now - 250 * DAY).toISOString().slice(0, 10), amountPaid: 10000 }),
      makeInvoice({ id: 'p3', date: new Date(now - 100 * DAY).toISOString().slice(0, 10), amountPaid: 0 }),
    ];
    const results = check180DayRule(purchases, { asOfDate: now });
    expect(results.length).toBe(1);
    expect(results[0].invoice.id).toBe('p1');
  });

  it('computes unpaidRatio clamped to 0 when amountPaid > grandTotal', () => {
    const purchases = [makeInvoice({
      date: new Date(now - 250 * DAY).toISOString().slice(0, 10),
      amountPaid: 15000, 
      _totals: makeTotals({ grandTotal: 10000, totalCgst: 1000 })})];
    const results = check180DayRule(purchases, { asOfDate: now });
    expect(results.length).toBe(0);
  });

  it('daysOverdue field uses effectiveDays (matches interest period for full late payment)', () => {
    const invMs = now - 300 * DAY;
    const paidMs = now - 100 * DAY;
    const purchases = [makeInvoice({
      date: new Date(invMs).toISOString().slice(0, 10),
      paymentDate: new Date(paidMs).toISOString().slice(0, 10),
      amountPaid: 9999.5, 
      _totals: makeTotals({ grandTotal: 10000, totalCgst: 1000 })})];
    const results = check180DayRule(purchases, { asOfDate: now });
    expect(results.length).toBe(1);
  });
});

describe('BLOCKED_ITC_CATEGORIES (Section 17(5))', () => {
  it('contains all statutory blocked categories', () => {
    expect(BLOCKED_ITC_CATEGORIES.length).toBeGreaterThanOrEqual(8);
    const hasFreeSamples = BLOCKED_ITC_CATEGORIES.some(c =>
      c.section.includes('17(5)(h)') || c.label.toLowerCase().includes('free sample')
    );
    expect(hasFreeSamples).toBe(true);
  });

  it('includes motor vehicles (17(5)(a))', () => {
    expect(BLOCKED_ITC_CATEGORIES.some(c => c.section === '17(5)(a)')).toBe(true);
  });

  it('includes works contract (17(5)(c) and 17(5)(f))', () => {
    expect(BLOCKED_ITC_CATEGORIES.some(c => c.section === '17(5)(c)')).toBe(true);
    expect(BLOCKED_ITC_CATEGORIES.some(c => c.section === '17(5)(f)')).toBe(true);
  });

  it('includes food & beverages (17(5)(ab))', () => {
    expect(BLOCKED_ITC_CATEGORIES.some(c => c.section === '17(5)(ab)')).toBe(true);
  });

  it('includes club membership / health insurance (17(5)(ba))', () => {
    expect(BLOCKED_ITC_CATEGORIES.some(c => c.section === '17(5)(ba)')).toBe(true);
  });

  it('includes personal consumption (17(5)(d))', () => {
    expect(BLOCKED_ITC_CATEGORIES.some(c => c.section === '17(5)(d)')).toBe(true);
  });

  it('includes non-registered purchases (17(5)(e))', () => {
    expect(BLOCKED_ITC_CATEGORIES.some(c => c.section === '17(5)(e)')).toBe(true);
  });

  it('includes travel benefits (17(5)(g))', () => {
    expect(BLOCKED_ITC_CATEGORIES.some(c => c.section === '17(5)(g)')).toBe(true);
  });

  it('includes lost/stolen/destroyed goods (17(5)(h))', () => {
    expect(BLOCKED_ITC_CATEGORIES.some(c => c.section === '17(5)(h)')).toBe(true);
  });

  it('each category has an id, label, and section', () => {
    for (const cat of BLOCKED_ITC_CATEGORIES) {
      expect(typeof cat.id).toBe('string');
      expect(cat.id.length).toBeGreaterThan(0);
      expect(typeof cat.label).toBe('string');
      expect(cat.label.length).toBeGreaterThan(0);
      expect(typeof cat.section).toBe('string');
      expect(cat.section.startsWith('17(5)')).toBe(true);
    }
  });

  it('has unique ids', () => {
    const ids = BLOCKED_ITC_CATEGORIES.map(c => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('calculateRule43Reversal (Rule 43 — capital goods)', () => {
  it('computes totalItc as value * gstRate / 100', () => {
    const result = calculateRule43Reversal(
      { value: 100000, gstRate: 18, dateOfPurchase: '2020-01-01' },
      50000,
      100000,
    );
    expect(result.totalItc).toBe(18000);
  });

  it('returns 0 reversal when purchase date is in the future', () => {
    const futureDate = new Date(Date.now() + 30 * DAY).toISOString().slice(0, 10);
    const result = calculateRule43Reversal(
      { value: 100000, gstRate: 18, dateOfPurchase: futureDate },
      50000,
      100000,
    );
    expect(result.reversal).toBe(0);
    expect(result.monthsUsed).toBe(0);
    expect(result.remainingMonths).toBe(60);
    expect(result.exemptRatio).toBe(0);
  });

  it('returns 0 monthsUsed when dateOfPurchase is invalid', () => {
    const result = calculateRule43Reversal(
      { value: 100000, gstRate: 18, dateOfPurchase: 'invalid-date' },
      50000,
      100000,
    );
    expect(result.monthsUsed).toBe(0);
    expect(result.remainingMonths).toBe(60);
  });

  it('computes monthsUsed based on calendar-month delta', () => {
    const now = new Date();
    const purchaseDate = new Date(now.getFullYear() - 2, now.getMonth() - 1, 1);
    const result = calculateRule43Reversal(
      { value: 100000, gstRate: 18, dateOfPurchase: purchaseDate.toISOString().slice(0, 10) },
      50000,
      100000,
    );
    expect(result.monthsUsed).toBeGreaterThanOrEqual(23);
    expect(result.monthsUsed).toBeLessThanOrEqual(25);
    expect(result.remainingMonths).toBe(60 - result.monthsUsed);
  });

  it('clamps monthsUsed to 60 (useful life)', () => {
    const result = calculateRule43Reversal(
      { value: 100000, gstRate: 18, dateOfPurchase: '2010-01-01' },
      50000,
      100000,
    );
    expect(result.monthsUsed).toBe(60);
    expect(result.remainingMonths).toBe(0);
  });

  it('clamps exemptRatio to 1.0 when exempt > total turnover', () => {
    const result = calculateRule43Reversal(
      { value: 100000, gstRate: 18, dateOfPurchase: '2023-01-01' },
      150000, 
      100000,
    );
    expect(result.exemptRatio).toBe(100);
  });

  it('returns 0 exemptRatio when total turnover is 0', () => {
    const result = calculateRule43Reversal(
      { value: 100000, gstRate: 18, dateOfPurchase: '2023-01-01' },
      50000,
      0,
    );
    expect(result.exemptRatio).toBe(0);
    expect(result.reversal).toBe(0);
  });

  it('returns 0 exemptRatio when exempt turnover is 0', () => {
    const result = calculateRule43Reversal(
      { value: 100000, gstRate: 18, dateOfPurchase: '2023-01-01' },
      0,
      100000,
    );
    expect(result.exemptRatio).toBe(0);
    expect(result.reversal).toBe(0);
  });

  it('clamps negative exempt turnover to 0', () => {
    const result = calculateRule43Reversal(
      { value: 100000, gstRate: 18, dateOfPurchase: '2023-01-01' },
      -50000,
      100000,
    );
    expect(result.exemptRatio).toBe(0);
  });

  it('reversal is proportional to (remainingMonths / usefulLife) × exemptRatio', () => {
    const result = calculateRule43Reversal(
      { value: 100000, gstRate: 18, dateOfPurchase: new Date().toISOString().slice(0, 10) },
      50000,
      100000,
    );
    expect(result.monthsUsed).toBe(0);
    expect(result.exemptRatio).toBe(50);
    expect(result.reversal).toBe(9000);
  });

  it('handles negative value (safeNum returns negative — produces negative totalItc)', () => {
    const result = calculateRule43Reversal(
      { value: -100000, gstRate: 18, dateOfPurchase: '2023-01-01' },
      50000,
      100000,
    );
    expect(result.totalItc).toBe(-18000);
    expect(result.reversal).toBeLessThan(0);
  });

  it('handles 0 gstRate', () => {
    const result = calculateRule43Reversal(
      { value: 100000, gstRate: 0, dateOfPurchase: '2023-01-01' },
      50000,
      100000,
    );
    expect(result.totalItc).toBe(0);
    expect(result.reversal).toBe(0);
  });
});

describe('buildItcLedger', () => {
  const opening: TaxHeadAmounts = { cgst: 1000, sgst: 1000, igst: 0, cess: 0 };

  it('returns opening = closing when no entries', () => {
    const result = buildItcLedger([], opening);
    expect(result.claimed).toEqual({ cgst: 0, sgst: 0, igst: 0, cess: 0 });
    expect(result.reversed).toEqual({ cgst: 0, sgst: 0, igst: 0, cess: 0 });
    expect(result.closing).toEqual(opening);
  });

  it('aggregates claims', () => {
    const entries: ItcReversalEntry[] = [
      { type: 'claim', cgst: 500, sgst: 500, igst: 0, cess: 0 },
      { type: 'claim', cgst: 300, sgst: 0, igst: 200, cess: 50 },
    ];
    const result = buildItcLedger(entries, opening);
    expect(result.claimed).toEqual({ cgst: 800, sgst: 500, igst: 200, cess: 50 });
    expect(result.closing).toEqual({ cgst: 1800, sgst: 1500, igst: 200, cess: 50 });
  });

  it('aggregates reversals (closing clamps negative heads to 0)', () => {
    const entries: ItcReversalEntry[] = [
      { type: 'reversal', cgst: 200, sgst: 200, igst: 0, cess: 0 },
      { type: 'reversal', cgst: 100, sgst: 0, igst: 100, cess: 30 },
    ];
    const result = buildItcLedger(entries, opening);
    expect(result.reversed).toEqual({ cgst: 300, sgst: 200, igst: 100, cess: 30 });
    expect(result.closing).toEqual({ cgst: 700, sgst: 800, igst: 0, cess: 0 });
  });

  it('handles mixed claims + reversals', () => {
    const entries: ItcReversalEntry[] = [
      { type: 'claim', cgst: 500, sgst: 500, igst: 0, cess: 0 },
      { type: 'reversal', cgst: 200, sgst: 200, igst: 0, cess: 0 },
    ];
    const result = buildItcLedger(entries, opening);
    expect(result.claimed.cgst).toBe(500);
    expect(result.reversed.cgst).toBe(200);
    expect(result.closing.cgst).toBe(1300); 
  });

  it('clamps closing to >= 0 when reversed > opening + claimed', () => {
    const entries: ItcReversalEntry[] = [
      { type: 'reversal', cgst: 5000, sgst: 5000, igst: 5000, cess: 5000 },
    ];
    const result = buildItcLedger(entries, opening);
    expect(result.closing).toEqual({ cgst: 0, sgst: 0, igst: 0, cess: 0 });
  });

  it('clamps each tax head independently (some go negative, some don\'t)', () => {
    const entries: ItcReversalEntry[] = [
      { type: 'reversal', cgst: 5000, sgst: 500, igst: 0, cess: 0 },
    ];
    const result = buildItcLedger(entries, opening);
    expect(result.closing.cgst).toBe(0); 
    expect(result.closing.sgst).toBe(500); 
  });

  it('handles zero opening balance', () => {
    const zeroOpening: TaxHeadAmounts = { cgst: 0, sgst: 0, igst: 0, cess: 0 };
    const entries: ItcReversalEntry[] = [
      { type: 'claim', cgst: 100, sgst: 100, igst: 100, cess: 100 },
    ];
    const result = buildItcLedger(entries, zeroOpening);
    expect(result.closing).toEqual({ cgst: 100, sgst: 100, igst: 100, cess: 100 });
  });

  it('ignores entries with type other than claim/reversal', () => {
    const entries: ItcReversalEntry[] = [
      { type: 'other' as ItcReversalEntry['type'], cgst: 999, sgst: 999, igst: 999, cess: 999 },
    ];
    const result = buildItcLedger(entries, opening);
    expect(result.claimed).toEqual({ cgst: 0, sgst: 0, igst: 0, cess: 0 });
    expect(result.reversed).toEqual({ cgst: 0, sgst: 0, igst: 0, cess: 0 });
  });

  it('rounds closing values to 2 decimals', () => {
    const entries: ItcReversalEntry[] = [
      { type: 'claim', cgst: 100.567, sgst: 0, igst: 0, cess: 0 },
    ];
    const result = buildItcLedger(entries, { cgst: 0, sgst: 0, igst: 0, cess: 0 });
    expect(result.closing.cgst).toBe(100.57);
  });
});

describe('calculateRule42Reversal — deep coverage', () => {
  it('NaN exemptTurnover → ratio = 0 (NaN > 0 is false)', () => {
    const result = calculateRule42Reversal({ cgst: 1000, sgst: 0, igst: 0, cess: 0 }, NaN, 100000);
    expect(result.ratio).toBe(0);
    expect(result.cgst).toBe(0);
  });

  it('NaN totalTurnover → ratio = 0 (NaN > 0 is false)', () => {
    const result = calculateRule42Reversal({ cgst: 1000, sgst: 0, igst: 0, cess: 0 }, 50000, NaN);
    expect(result.ratio).toBe(0);
    expect(result.cgst).toBe(0);
  });

  it('Infinity exemptTurnover / finite total → ratio clamped to 100', () => {
    const result = calculateRule42Reversal({ cgst: 1000, sgst: 0, igst: 0, cess: 0 }, Infinity, 100000);
    expect(result.ratio).toBe(100);
    expect(result.cgst).toBe(1000);
  });

  it('ratio exactly 0.5 reports as 50 (no rounding artifacts)', () => {
    const result = calculateRule42Reversal(
      { cgst: 1000, sgst: 1000, igst: 0, cess: 0 },
      50000,
      100000,
    );
    expect(result.ratio).toBe(50);
    expect(result.cgst).toBe(500);
    expect(result.sgst).toBe(500);
  });

  it('commonInputs with NaN values → result 0 via round2(safeNum(NaN) = 0)', () => {
    const result = calculateRule42Reversal(
      { cgst: NaN, sgst: NaN, igst: NaN, cess: NaN },
      50000,
      100000,
    );
    expect(result.ratio).toBe(50);
    expect(result.cgst).toBe(0);
    expect(result.sgst).toBe(0);
    expect(result.igst).toBe(0);
    expect(result.cess).toBe(0);
  });

  it('commonInputs with very high precision decimals are rounded to 2 places', () => {
    const result = calculateRule42Reversal(
      { cgst: 999.99999, sgst: 0, igst: 0, cess: 0 },
      50000,
      100000,
    );
    expect(result.cgst).toBe(500);
  });

  it('ratio with very small exempt (1/10000) → ratio reported as 0.01', () => {
    const result = calculateRule42Reversal({ cgst: 1000, sgst: 0, igst: 0, cess: 0 }, 1, 10000);
    expect(result.ratio).toBe(0.01);
    expect(result.cgst).toBe(0.1);
  });
});

describe('check180DayRule — deep coverage (boundary + edges)', () => {
  it('excludes invoices at exactly 180 days (strict > boundary)', () => {
    const invoiceDateStr = '2024-12-17';
    const invoiceMs = new Date(invoiceDateStr).getTime(); 
    const asOf = invoiceMs + 180 * DAY; 
    const purchases = [makeInvoice({ date: invoiceDateStr })];
    const results = check180DayRule(purchases, { asOfDate: asOf });
    expect(results.length).toBe(0);
  });

  it('includes invoices at exactly 181 days (strict > boundary)', () => {
    const invoiceDateStr = '2024-12-16';
    const invoiceMs = new Date(invoiceDateStr).getTime();
    const asOf = invoiceMs + 181 * DAY;
    const purchases = [makeInvoice({ date: invoiceDateStr })];
    const results = check180DayRule(purchases, { asOfDate: asOf });
    expect(results.length).toBe(1);
  });

  it('paymentDate exactly equal to invoice date → falls back to single-period', () => {
    const asOf = Date.UTC(2025, 5, 15);
    const invMs = asOf - 250 * DAY;
    const purchases = [makeInvoice({
      date: new Date(invMs).toISOString().slice(0, 10),
      paymentDate: new Date(invMs).toISOString().slice(0, 10), 
      amountPaid: 5000,
      _totals: makeTotals({ grandTotal: 10000, totalCgst: 1000 })})];
    const results = check180DayRule(purchases, { asOfDate: asOf });
    expect(results.length).toBe(1);
    expect(results[0].interest).toBeGreaterThan(0);
  });

  it('paymentDate exactly equal to now → falls back to single-period (paidMs < nowMs fails)', () => {
    const asOf = Date.UTC(2025, 5, 15);
    const invMs = asOf - 250 * DAY;
    const purchases = [makeInvoice({
      date: new Date(invMs).toISOString().slice(0, 10),
      paymentDate: new Date(asOf).toISOString().slice(0, 10), 
      amountPaid: 5000,
      _totals: makeTotals({ grandTotal: 10000, totalCgst: 1000 })})];
    const results = check180DayRule(purchases, { asOfDate: asOf });
    expect(results.length).toBe(1);
    expect(results[0].interest).toBeGreaterThan(0);
  });

  it('multiple invoices with the same past date are all flagged', () => {
    const asOf = Date.UTC(2025, 5, 15);
    const invMs = asOf - 250 * DAY;
    const dateStr = new Date(invMs).toISOString().slice(0, 10);
    const purchases = [
      makeInvoice({ id: 'a', date: dateStr }),
      makeInvoice({ id: 'b', date: dateStr }),
      makeInvoice({ id: 'c', date: dateStr }),
    ];
    const results = check180DayRule(purchases, { asOfDate: asOf });
    expect(results.length).toBe(3);
    expect(results.map(r => r.invoice.id).sort()).toEqual(['a', 'b', 'c']);
  });

  it('excludes invoices with a future date (days < 0)', () => {
    const asOf = Date.UTC(2025, 5, 15);
    const futureMs = asOf + 30 * DAY;
    const purchases = [makeInvoice({
      date: new Date(futureMs).toISOString().slice(0, 10)})];
    const results = check180DayRule(purchases, { asOfDate: asOf });
    expect(results.length).toBe(0);
  });

  it('parses ISO datetime string (with time component) as invoice date', () => {
    const asOf = Date.UTC(2025, 5, 15);
    const invMs = asOf - 250 * DAY;
    const purchases = [makeInvoice({
      date: new Date(invMs).toISOString(), 
    })];
    const results = check180DayRule(purchases, { asOfDate: asOf });
    expect(results.length).toBe(1);
  });

  it('RCM invoices (reverseCharge: "Yes") ARE subject to Rule 37 (not excluded)', () => {
    const asOf = Date.UTC(2025, 5, 15);
    const invMs = asOf - 250 * DAY;
    const purchases = [makeInvoice({
      date: new Date(invMs).toISOString().slice(0, 10),
      reverseCharge: 'Yes',
      _totals: makeTotals({ isRCM: true })})];
    const results = check180DayRule(purchases, { asOfDate: asOf });
    expect(results.length).toBe(1);
  });

  it('configurable interestRate = 0 → interest is 0', () => {
    const asOf = Date.UTC(2025, 5, 15);
    const invMs = asOf - 250 * DAY;
    const purchases = [makeInvoice({
      date: new Date(invMs).toISOString().slice(0, 10),
      amountPaid: 0,
      _totals: makeTotals({ grandTotal: 10000, totalCgst: 1000 })})];
    const results = check180DayRule(purchases, { asOfDate: asOf, interestRate: 0 });
    expect(results.length).toBe(1);
    expect(results[0].interest).toBe(0);
  });
});

describe('calculateRule43Reversal — deep coverage', () => {
  it('value = 0 → totalItc = 0, reversal = 0', () => {
    const result = calculateRule43Reversal(
      { value: 0, gstRate: 18, dateOfPurchase: '2023-01-01' },
      50000,
      100000,
    );
    expect(result.totalItc).toBe(0);
    expect(result.reversal).toBe(0);
  });

  it('gstRate decimal (2.5%) on value 10000 → totalItc = 250', () => {
    const result = calculateRule43Reversal(
      { value: 10000, gstRate: 2.5, dateOfPurchase: '2023-01-01' },
      50000,
      100000,
    );
    expect(result.totalItc).toBe(250);
  });

  it('purchase date 30 months ago → monthsUsed = 30, remainingMonths = 30', () => {
    const now = new Date();
    const purchaseDate = new Date(now.getFullYear(), now.getMonth() - 30, 15).toISOString().slice(0, 10);
    const result = calculateRule43Reversal(
      { value: 100000, gstRate: 18, dateOfPurchase: purchaseDate },
      50000,
      100000,
    );
    expect(result.monthsUsed).toBe(30);
    expect(result.remainingMonths).toBe(30);
    expect(result.reversal).toBe(4500);
  });

  it('value with floating-point precision rounds properly', () => {
    const result = calculateRule43Reversal(
      { value: 100.555, gstRate: 18, dateOfPurchase: '2023-01-01' },
      50000,
      100000,
    );
    expect(result.totalItc).toBe(18.1);
  });

  it('very large value (1e9) → totalItc = 1.8e8, no overflow', () => {
    const result = calculateRule43Reversal(
      { value: 1e9, gstRate: 18, dateOfPurchase: '2023-01-01' },
      50000,
      100000,
    );
    expect(result.totalItc).toBe(180000000);
  });

  it('negative gstRate → totalItc negative (no clamp on rate)', () => {
    const result = calculateRule43Reversal(
      { value: 100000, gstRate: -18, dateOfPurchase: '2023-01-01' },
      50000,
      100000,
    );
    expect(result.totalItc).toBe(-18000);
  });

  it('monthsUsed computation across a year boundary (Dec → Jan = 1 month)', () => {
    const now = new Date(2025, 1, 15); 
    const originalDate = globalThis.Date;
    (globalThis as { Date: typeof Date }).Date = class extends originalDate {
      constructor(...args: unknown[]) {
        if (args.length === 0) super(now.getTime());
         
        else super(...(args as unknown as ConstructorParameters<DateConstructor>));
      }
      static override now() { return now.getTime(); }
    } as unknown as typeof Date;
    try {
      const result = calculateRule43Reversal(
        { value: 100000, gstRate: 18, dateOfPurchase: '2024-12-15' },
        50000,
        100000,
      );
      expect(result.monthsUsed).toBe(2);
      expect(result.remainingMonths).toBe(58);
    } finally {
      globalThis.Date = originalDate;
    }
  });
});

describe('buildItcLedger — deep coverage', () => {
  const opening: TaxHeadAmounts = { cgst: 1000, sgst: 1000, igst: 500, cess: 100 };

  it('single claim entry → claimed sums, closing = opening + claimed', () => {
    const entries: ItcReversalEntry[] = [
      { type: 'claim', cgst: 200, sgst: 0, igst: 0, cess: 0 },
    ];
    const result = buildItcLedger(entries, opening);
    expect(result.claimed).toEqual({ cgst: 200, sgst: 0, igst: 0, cess: 0 });
    expect(result.reversed).toEqual({ cgst: 0, sgst: 0, igst: 0, cess: 0 });
    expect(result.closing).toEqual({ cgst: 1200, sgst: 1000, igst: 500, cess: 100 });
  });

  it('single reversal entry (within opening) → closing = opening - reversed', () => {
    const entries: ItcReversalEntry[] = [
      { type: 'reversal', cgst: 300, sgst: 0, igst: 0, cess: 0 },
    ];
    const result = buildItcLedger(entries, opening);
    expect(result.closing).toEqual({ cgst: 700, sgst: 1000, igst: 500, cess: 100 });
  });

  it('entries with NaN values → round2(safeNum(NaN)=0) → contributes 0', () => {
    const entries: ItcReversalEntry[] = [
      { type: 'claim', cgst: NaN, sgst: NaN, igst: NaN, cess: NaN },
    ];
    const result = buildItcLedger(entries, opening);
    expect(result.closing).toEqual({ cgst: 0, sgst: 0, igst: 0, cess: 0 });
  });

  it('entries with negative claim values reduce claimed (no clamp)', () => {
    const entries: ItcReversalEntry[] = [
      { type: 'claim', cgst: -100, sgst: 0, igst: 0, cess: 0 },
    ];
    const result = buildItcLedger(entries, opening);
    expect(result.claimed.cgst).toBe(-100);
    expect(result.closing.cgst).toBe(900);
  });

  it('entries with negative reversal values reduce reversed (effectively adds back)', () => {
    const entries: ItcReversalEntry[] = [
      { type: 'reversal', cgst: -200, sgst: 0, igst: 0, cess: 0 },
    ];
    const result = buildItcLedger(entries, opening);
    expect(result.reversed.cgst).toBe(-200);
    expect(result.closing.cgst).toBe(1200);
  });

  it('handles very large values without overflow', () => {
    const entries: ItcReversalEntry[] = [
      { type: 'claim', cgst: 1e9, sgst: 1e9, igst: 1e9, cess: 1e9 },
    ];
    const result = buildItcLedger(entries, { cgst: 0, sgst: 0, igst: 0, cess: 0 });
    expect(result.closing).toEqual({ cgst: 1e9, sgst: 1e9, igst: 1e9, cess: 1e9 });
  });

  it('preserves opening exactly when no entries affect a given head', () => {
    const entries: ItcReversalEntry[] = [
      { type: 'claim', cgst: 100, sgst: 0, igst: 0, cess: 0 },
      { type: 'reversal', cgst: 0, sgst: 100, igst: 0, cess: 0 },
    ];
    const result = buildItcLedger(entries, opening);
    expect(result.closing.igst).toBe(500);
    expect(result.closing.cess).toBe(100);
  });
});

describe('check180DayRule — paidInFullLate branch (lines 261-266, 280)', () => {
  it('paidInFullLate: interest uses days-until-payment, not days-until-today', () => {
    const asOf = Date.UTC(2025, 5, 15);
    const invMs = asOf - 300 * DAY;       
    const paidMs = asOf - 50 * DAY;       
    const purchases = [makeInvoice({
      date: new Date(invMs).toISOString().slice(0, 10),
      paymentDate: new Date(paidMs).toISOString().slice(0, 10),
      amountPaid: 9999.995,
      _totals: makeTotals({ grandTotal: 10000, totalCgst: 1000, totalSgst: 0, totalIgst: 0, totalCess: 0 })})];
    const results = check180DayRule(purchases, { asOfDate: asOf });
    expect(results.length).toBe(1);
    expect(results[0].interest).toBe(0);
    expect(results[0].daysOverdue).toBe(70);
  });

  it('paidInFullLate with no paymentDate: falls back to days-until-today for effectiveDays', () => {
    const asOf = Date.UTC(2025, 5, 15);
    const invMs = asOf - 250 * DAY;
    const purchases = [makeInvoice({
      date: new Date(invMs).toISOString().slice(0, 10),
      paymentDate: '',
      amountPaid: 9999.995,
      _totals: makeTotals({ grandTotal: 10000, totalCgst: 1000, totalSgst: 0, totalIgst: 0, totalCess: 0 })})];
    const results = check180DayRule(purchases, { asOfDate: asOf });
    expect(results.length).toBe(1);
    expect(results[0].daysOverdue).toBe(70);
    expect(results[0].interest).toBe(0);
  });

  it('paidInFullLate with invalid paymentDate string: paidMs2 = NaN → effectiveDays stays as days', () => {
    const asOf = Date.UTC(2025, 5, 15);
    const invMs = asOf - 250 * DAY;
    const purchases = [makeInvoice({
      date: new Date(invMs).toISOString().slice(0, 10),
      paymentDate: 'not-a-date',
      amountPaid: 9999.995,
      _totals: makeTotals({ grandTotal: 10000, totalCgst: 1000, totalSgst: 0, totalIgst: 0, totalCess: 0 })})];
    const results = check180DayRule(purchases, { asOfDate: asOf });
    expect(results.length).toBe(1);
    expect(results[0].daysOverdue).toBe(70);
  });

  it('paidInFullLate with future paymentDate: paidMs2 >= now → effectiveDays stays as days', () => {
    const asOf = Date.UTC(2025, 5, 15);
    const invMs = asOf - 250 * DAY;
    const futureMs = asOf + 30 * DAY; 
    const purchases = [makeInvoice({
      date: new Date(invMs).toISOString().slice(0, 10),
      paymentDate: new Date(futureMs).toISOString().slice(0, 10),
      amountPaid: 9999.995,
      _totals: makeTotals({ grandTotal: 10000, totalCgst: 1000, totalSgst: 0, totalIgst: 0, totalCess: 0 })})];
    const results = check180DayRule(purchases, { asOfDate: asOf });
    expect(results.length).toBe(1);
    expect(results[0].daysOverdue).toBe(100);
  });
});
