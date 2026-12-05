import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { buildGstr1Json } from '@/utils/gst-returns';
import { getInvoiceTotals } from '@/utils/gst-engine';
import { calculateRule42Reversal } from '@/utils/itc-reversal';
import { round2 } from '@/utils/validation';
import type { Invoice, InvoiceItem } from '@/types';

const arbRate = fc.constantFrom(0, 5, 12, 18, 28);

const arbPrice = fc.integer({ min: 1, max: 100000 });

const arbQty = fc.integer({ min: 1, max: 500 });

const arbB2bInvoice = fc
  .tuple(
    fc.boolean(),          
    fc.integer({ min: 1, max: 5 }), 
  )
  .chain(([interState, itemCount]) =>
    fc
      .array(fc.tuple(arbRate, arbPrice, arbQty), { minLength: itemCount, maxLength: itemCount })
      .map((specs): Invoice => {
        const buyerGst = interState ? '29PQRSX5678J1ZK' : '27XYZAB5678C1Z9';
        const pos = interState ? '29-Karnataka' : '27-Maharashtra';
        const items: InvoiceItem[] = specs.map(([rate, price, qty], i) => ({
          id: `item-${i}`,
          description: 'Property Product',
          hsn: '998314',
          quantity: qty,
          unit: 'Nos',
          price,
          cgst: interState ? 0 : rate / 2,
          sgst: interState ? 0 : rate / 2,
          igst: interState ? rate : 0,
        }));
        const inv = {
          id: `inv-${interState ? 'x' : 'a'}-${specs.length}`,
          transactionType: 'sale',
          invoiceNumber: `INV-P${interState ? 'X' : 'A'}-${specs.map(s => s[1]).join('_')}`,
          currency: 'INR',
          date: '2025-01-15',
          dueDate: '',
          sellerName: 'Seller', sellerAddress: '',
          sellerGst: '27ABCDE1234F1Z5', sellerPan: '', sellerUdyam: '',
          buyerName: 'Buyer', buyerAddress: '', buyerGst, buyerPan: '', buyerUdyam: '',
          poNumber: '', placeOfSupply: pos, modeOfTransport: '', vehicleNo: '', ewayBillNo: '',
          reverseCharge: 'No', items, discount: 0, discountType: 'flat',
          insurance: 0, packingCharges: 0, tcsRate: 0, tcsType: 'percentage',
          tdsRate: 0, roundOffMode: 'nearest', lockTotal: false, lockedGrandTotal: '',
          amountPaid: 0, gstInclusive: false, supplyType: 'independent',
          isExport: false, isImport: false, notes: '', bankDetails: '', terms: '',
          logo: null, attachments: [],
          fields: { placeOfSupply: true, modeOfTransport: false, insurance: true, tcs: true, discount: true, pan: true, udyam: false, tds: true },
          columns: { hsn: true, cgst: true, sgst: true, igst: true, unit: true },
          templateId: null, sellerStateCode: '27',
          buyerStateCode: interState ? '29' : '27',
        } as unknown as Invoice;
        (inv as Invoice & { _totals?: unknown })._totals = getInvoiceTotals(inv);
        return inv;
      }),
  );

const arbLedger = fc
  .array(arbB2bInvoice, { minLength: 1, maxLength: 4 })
  .map((invs) =>
    invs.map((inv, i) => ({
      ...inv,
      id: `${inv.id}#${i}`,
      invoiceNumber: `${inv.invoiceNumber}#${i}`,
    })),
  );

const PERIOD = { year: '2025', month: '01' };

describe('gst-returns property — B2B row fidelity + money conservation', () => {
  it('every B2B row carries exactly the engine totals for its invoice (books ≡ return)', () => {
    fc.assert(
      fc.property(arbLedger, (ledger) => {
        const r = buildGstr1Json(ledger, '27ABCDE1234F1Z5', PERIOD);
        const totalsOf = (inv: Invoice) =>
          (inv as Invoice & { _totals: ReturnType<typeof getInvoiceTotals> })._totals;
        const isZeroTax = (inv: Invoice) => {
          const t = totalsOf(inv);
          return (t.totalCgst + t.totalSgst + t.totalIgst + (t.totalCess || 0)) === 0;
        };
        const taxable = ledger.filter(inv => !isZeroTax(inv));
        const zeroTax = ledger.filter(isZeroTax);
        const rows = r.b2b.flatMap(
          (b: Record<string, unknown>) => b.inv as Array<Record<string, unknown>>,
        );
        expect(rows.length).toBe(taxable.length);
        for (const inv of taxable) {
          const t = totalsOf(inv);
          const row = rows.find(
            (x) => String(x.inum) === inv.invoiceNumber,
          ) as Record<string, number> | undefined;
          expect(row).toBeDefined();
          expect(row!.txval).toBeCloseTo(round2(t.taxableAmount), 9);
          expect(row!.camt).toBeCloseTo(round2(t.totalCgst), 9);
          expect(row!.samt).toBeCloseTo(round2(t.totalSgst), 9);
          expect(row!.iamt).toBeCloseTo(round2(t.totalIgst), 9);
          expect(row!.csamt).toBeCloseTo(round2(t.totalCess || 0), 9);
          const expectedVal = round2(
            t.taxableAmount + (t.totalCgst + t.totalSgst + t.totalIgst) + (t.totalCess || 0),
          );
          expect(row!.val).toBeCloseTo(expectedVal, 9);
          const interState = (inv.placeOfSupply || '').startsWith('29');
          if (interState) {
            expect(row!.camt).toBe(0);
            expect(row!.samt).toBe(0);
          } else {
            expect(row!.iamt).toBe(0);
          }
        }
        for (const inv of zeroTax) {
          expect(rows.find((x) => String(x.inum) === inv.invoiceNumber)).toBeUndefined();
        }
      }),
      { numRuns: 100 },
    );
  });

  it('Σ row.val over B2B rows === Σ engine (taxable + tax + cess) — money is conserved', () => {
    fc.assert(
      fc.property(arbLedger, (ledger) => {
        const r = buildGstr1Json(ledger, '27ABCDE1234F1Z5', PERIOD);
        const totalsOf = (inv: Invoice) =>
          (inv as Invoice & { _totals: ReturnType<typeof getInvoiceTotals> })._totals;
        const isZeroTax = (inv: Invoice) => {
          const t = totalsOf(inv);
          return (t.totalCgst + t.totalSgst + t.totalIgst + (t.totalCess || 0)) === 0;
        };
        const taxable = ledger.filter(inv => !isZeroTax(inv));
        const zeroTax = ledger.filter(isZeroTax);
        const rows = r.b2b.flatMap(
          (b: Record<string, unknown>) => b.inv as Array<Record<string, unknown>>,
        );
        const sumRows = rows.reduce((s: number, x) => s + Number(x.val), 0);
        const sumEngine = taxable.reduce((s, inv) => {
          const t = totalsOf(inv);
          return (
            s + round2(t.taxableAmount + (t.totalCgst + t.totalSgst + t.totalIgst) + (t.totalCess || 0))
          );
        }, 0);
        expect(sumRows).toBeCloseTo(sumEngine, 6);
        const sumZeroTax = zeroTax.reduce((s, inv) => s + Math.abs(totalsOf(inv).taxableAmount), 0);
        expect(r.nil.inv.reg).toBeCloseTo(round2(sumZeroTax), 6);
        expect(r.nil.inv.unreg).toBe(0);
      }),
      { numRuns: 100 },
    );
  });
});

const arbAmount = fc.integer({ min: 0, max: 1000000 }); 
const arbCommon = fc.record({
  cgst: arbAmount,
  sgst: arbAmount,
  igst: arbAmount,
  cess: arbAmount,
});
const arbTurnoverPair = fc
  .integer({ min: 1, max: 10000000 }) 
  .chain((total) =>
    fc.integer({ min: 0, max: total }).map((exempt) => ({ exempt, total })),
  );

describe('itc-reversal property — Rule 42 apportionment (Section 17(5) read with Rule 42)', () => {
  it('reversal per head === round2(common × exempt/total), exactly the Rule 42 formula', () => {
    fc.assert(
      fc.property(arbCommon, arbTurnoverPair, (common, { exempt, total }) => {
        const r = calculateRule42Reversal(common, exempt, total);
        const ratio = exempt / total; 
        expect(r.ratio).toBeCloseTo(round2(ratio * 100), 9);
        expect(r.cgst).toBeCloseTo(round2(Math.max(0, common.cgst) * ratio), 9);
        expect(r.sgst).toBeCloseTo(round2(Math.max(0, common.sgst) * ratio), 9);
        expect(r.igst).toBeCloseTo(round2(Math.max(0, common.igst) * ratio), 9);
        expect(r.cess).toBeCloseTo(round2(Math.max(0, common.cess) * ratio), 9);
      }),
      { numRuns: 300 },
    );
  });

  it('bounds: 0 ≤ reversal ≤ common per head — an apportionment never reverses more than the common credit', () => {
    fc.assert(
      fc.property(arbCommon, arbTurnoverPair, (common, { exempt, total }) => {
        const r = calculateRule42Reversal(common, exempt, total);
        for (const head of ['cgst', 'sgst', 'igst', 'cess'] as const) {
          expect(r[head]).toBeGreaterThanOrEqual(0);
          expect(r[head]).toBeLessThanOrEqual(Math.max(0, common[head]) + 1e-9);
        }
      }),
      { numRuns: 300 },
    );
  });

  it('exempt > total (data error) clamps to FULL reversal — never over-reversal', () => {
    const arbClampPair = fc
      .integer({ min: 1, max: 1000000 }) 
      .chain((exempt) =>
        fc.integer({ min: 0, max: exempt - 1 }).map((extra) => ({ exempt, total: exempt - extra })),
      );
    fc.assert(
      fc.property(arbCommon, arbClampPair, (common, { exempt, total }) => {
        const r = calculateRule42Reversal(common, exempt, total);
        expect(r.ratio).toBe(100); 
        for (const head of ['cgst', 'sgst', 'igst', 'cess'] as const) {
          expect(r[head]).toBeCloseTo(round2(Math.max(0, common[head])), 9);
          expect(r[head]).toBeLessThanOrEqual(Math.max(0, common[head]) + 1e-9);
        }
      }),
      { numRuns: 300 },
    );
  });
});
