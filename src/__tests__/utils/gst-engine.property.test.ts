import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { getInvoiceTotals, getCachedTotals } from '@/utils/gst-engine';
import { round2, safeNum } from '@/utils/validation';
import type { Invoice, InvoiceItem } from '@/types';

const arbRate = fc.constantFrom(0, 5, 12, 18, 28);

const arbPrice = fc.integer({ min: 1, max: 100000 });

const arbQty = fc.integer({ min: 1, max: 1000 });

const arbTaxHead = fc.oneof(
  arbRate.map((r) => ({ cgst: r, sgst: r, igst: 0 })),  
  fc.record({ cgst: fc.constant(0), sgst: fc.constant(0), igst: arbRate }),  
);

const arbItem = fc.record({
  id: fc.string({ minLength: 1, maxLength: 12 }),
  description: fc.string({ minLength: 1, maxLength: 20 }),
  hsn: fc.string({ minLength: 4, maxLength: 8 }),
  quantity: arbQty,
  unit: fc.constant('Nos'),
  price: arbPrice,
  cessRate: fc.constantFrom(0, 0, 0, 5, 12), 
}).chain((base) => arbTaxHead.map((head) => ({ ...base, ...head } as InvoiceItem)));

const arbItems = fc.array(arbItem, { minLength: 1, maxLength: 8 });

const STATE_CODE = fc.constantFrom('27', '29', '07', '33', '24');

function locPair(inter: boolean) {
  return STATE_CODE.chain((sellerState) => {
    const posState = inter
      ? STATE_CODE.filter((s) => s !== sellerState) 
      : fc.constant(sellerState);                    
    return posState.map((p) => ({
      sellerGst: `${sellerState}ABCDE1234F1Z5`,
      placeOfSupply: `${p}-State${p}`,
    }));
  });
}

const arbInvoiceBase = (inter: boolean) =>
  fc.record({
    items: arbItems,
    loc: locPair(inter),
    discount: fc.integer({ min: 0, max: 5000 }),
    discountType: fc.constantFrom('flat', 'percentage') as fc.Arbitrary<'flat' | 'percentage'>,
    insurance: fc.integer({ min: 0, max: 2000 }),
    packingCharges: fc.integer({ min: 0, max: 2000 }),
    tcsRate: fc.integer({ min: 0, max: 1 }),
    tcsType: fc.constantFrom('percentage', 'flat') as fc.Arbitrary<'percentage' | 'flat'>,
    tdsRate: fc.integer({ min: 0, max: 2 }),
    roundOffMode: fc.constantFrom('nearest', 'up', 'down', 'none') as fc.Arbitrary<'nearest' | 'up' | 'down' | 'none'>,
  });

function buildInvoice(base: {
  items: InvoiceItem[];
  loc: { sellerGst: string; placeOfSupply: string };
  discount: number;
  discountType: 'flat' | 'percentage';
  insurance: number;
  packingCharges: number;
  tcsRate: number;
  tcsType: 'percentage' | 'flat';
  tdsRate: number;
  roundOffMode: 'nearest' | 'up' | 'down' | 'none';
}): Invoice {
  return {
    id: 'prop-inv',
    transactionType: 'sale',
    invoiceNumber: 'PROP-001',
    currency: 'INR',
    date: '2025-01-15',
    dueDate: '',
    sellerName: 'Seller',
    sellerAddress: 'Mumbai',
    sellerGst: base.loc.sellerGst,
    sellerPan: 'ABCDE1234F',
    sellerUdyam: '',
    buyerName: 'Buyer',
    buyerAddress: 'Pune',
    buyerGst: '',
    buyerPan: '',
    buyerUdyam: '',
    poNumber: '',
    placeOfSupply: base.loc.placeOfSupply,
    modeOfTransport: '',
    vehicleNo: '',
    ewayBillNo: '',
    reverseCharge: 'No',
    items: base.items,
    discount: base.discount,
    discountType: base.discountType,
    insurance: base.insurance,
    packingCharges: base.packingCharges,
    tcsRate: base.tcsRate,
    tcsType: base.tcsType,
    tdsRate: base.tdsRate,
    roundOffMode: base.roundOffMode,
    lockTotal: false,
    lockedGrandTotal: '',
    amountPaid: 0,
    gstInclusive: false,
    supplyType: 'independent',
    isExport: false,
    isImport: false,
    notes: '',
    fields: {
      discount: true,
      insurance: true,
      packingCharges: true,
      tcs: true,
      tds: true,
    },
  } as unknown as Invoice;
}

describe('GST engine — property-based invariants', () => {
  const almostEq = (a: number, b: number) => Math.abs(a - b) < 0.01;

  it('round2 always yields a value with ≤ 2 decimal places', () => {
    fc.assert(
      fc.property(fc.double({ min: -1e9, max: 1e9, noDefaultInfinity: true, noNaN: true }), (n) => {
        const r = round2(n);
        const reparsed = Number(r.toFixed(2));
        const tol = Math.max(Number.EPSILON, Math.abs(r) * Number.EPSILON * 8);
        return Math.abs(r - reparsed) <= tol;
      }),
      { numRuns: 500 },
    );
  });

  it('safeNum always returns a finite number for any input type', () => {
    const weird = fc.oneof(
      fc.double({ noDefaultInfinity: false, noNaN: false }),
      fc.string(),
      fc.integer(),
      fc.boolean(),
      fc.constant(null),
      fc.constant(undefined),
      fc.constant(Symbol('s')),
      fc.constant(0n),
      fc.constant({}),
      fc.constant([]),
      fc.array(fc.anything()),
    );
    fc.assert(
      fc.property(weird, (val) => {
        const r = safeNum(val);
        return typeof r === 'number' && Number.isFinite(r);
      }),
      { numRuns: 500 },
    );
  });

  it('inter-state sale: IGST only (CGST=SGST=0) when tax applies', () => {
    fc.assert(
      fc.property(arbInvoiceBase(true), (base) => {
        const inv = buildInvoice(base);
        const t = getInvoiceTotals(inv as Parameters<typeof getInvoiceTotals>[0]);
        const hasTax = (t.totalCgst + t.totalSgst + t.totalIgst) > 0;
        if (hasTax) {
          expect(t.totalCgst).toBe(0);
          expect(t.totalSgst).toBe(0);
          expect(t.totalIgst).toBeGreaterThan(0);
        }
        return true;
      }),
      { numRuns: 100 },
    );
  });

  it('intra-state sale: CGST+SGST only (IGST=0) and CGST===SGST when tax applies', () => {
    fc.assert(
      fc.property(arbInvoiceBase(false), (base) => {
        const inv = buildInvoice(base);
        const t = getInvoiceTotals(inv as Parameters<typeof getInvoiceTotals>[0]);
        const hasTax = (t.totalCgst + t.totalSgst + t.totalIgst) > 0;
        if (hasTax) {
          expect(t.totalIgst).toBe(0);
          expect(t.totalCgst).toBe(t.totalSgst);
        }
        return true;
      }),
      { numRuns: 100 },
    );
  });

  it('conservation of money: grandTotal − roundOff === taxable + all tax + tcs + freight', () => {
    fc.assert(
      fc.property(fc.record({ inter: fc.boolean(), base: arbInvoiceBase(false).map((b) => b) }), ({ inter, base: b }) => {
        const base = inter
          ? { ...b, loc: { sellerGst: '27ABCDE1234F1Z5', placeOfSupply: '29-State29' } }
          : b;
        const inv = buildInvoice(base);
        const t = getInvoiceTotals(inv as Parameters<typeof getInvoiceTotals>[0]);
        const lhs = t.grandTotal - t.roundOff;
        const rhs = t.taxableAmount + t.totalCgst + t.totalSgst + t.totalIgst + (t.totalCess ?? 0) + t.tcsAmount + t.insurance;
        expect(almostEq(lhs, rhs)).toBe(true);
        return true;
      }),
      { numRuns: 100 },
    );
  });

  it('non-negativity: all standard-sale components are ≥ 0', () => {
    fc.assert(
      fc.property(arbInvoiceBase(false), (base) => {
        const inv = buildInvoice(base);
        const t = getInvoiceTotals(inv as Parameters<typeof getInvoiceTotals>[0]);
        for (const v of [t.subTotal, t.discountAmount, t.taxableAmount, t.grandTotal, t.totalCgst, t.totalSgst, t.totalIgst, t.tcsAmount]) {
          expect(v).toBeGreaterThanOrEqual(0);
        }
        return true;
      }),
      { numRuns: 100 },
    );
  });

  it('discount never exceeds subTotal', () => {
    fc.assert(
      fc.property(arbInvoiceBase(false), (base) => {
        const inv = buildInvoice(base);
        const t = getInvoiceTotals(inv as Parameters<typeof getInvoiceTotals>[0]);
        expect(t.discountAmount).toBeLessThanOrEqual(t.subTotal + 0.01);
        expect(t.discountAmount).toBeGreaterThanOrEqual(-0.01);
        return true;
      }),
      { numRuns: 100 },
    );
  });

  it('cache idempotency: getCachedTotals(inv) deep-equals getInvoiceTotals(inv)', () => {
    fc.assert(
      fc.property(arbInvoiceBase(false), (base) => {
        const inv = buildInvoice(base);
        const direct = getInvoiceTotals(inv as Parameters<typeof getInvoiceTotals>[0]);
        const cached = getCachedTotals(inv as Parameters<typeof getCachedTotals>[0]);
        expect(cached).toEqual(direct);
        return true;
      }),
      { numRuns: 50 },
    );
  });
});
