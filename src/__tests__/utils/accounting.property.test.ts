import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { generateJournalEntries, buildTrialBalance } from '@/utils/accounting';
import { getInvoiceTotals } from '@/utils/gst-engine';
import type { Invoice, InvoiceItem } from '@/types';

const arbRate = fc.constantFrom(0, 5, 12, 18, 28);
const arbPrice = fc.integer({ min: 1, max: 100000 });
const arbQty = fc.integer({ min: 1, max: 50 });

type SalesKind = 'sale' | 'credit_note';
type PurchaseKind = 'purchase' | 'purchase_debit_note';

interface DocSpec {
  kind: SalesKind | PurchaseKind;
  interState: boolean;
  rcm: boolean;
  tcs: boolean;
  tds: boolean;
  items: Array<[rate: number, price: number, qty: number]>;
}

const arbDocSpec = (kind: SalesKind | PurchaseKind) =>
  fc
    .tuple(
      fc.boolean(), 
      fc.boolean(), 
      fc.boolean(), 
      fc.boolean(), 
      fc.integer({ min: 1, max: 4 }), 
    )
    .chain(([interState, rcm, tcs, tds, itemCount]) =>
      fc
        .array(fc.tuple(arbRate, arbPrice, arbQty), { minLength: itemCount, maxLength: itemCount })
        .map((items): DocSpec => ({ kind, interState, rcm, tcs, tds, items })),
    );

let docCounter = 0;

function buildInvoice(spec: DocSpec): Invoice {
  const items: InvoiceItem[] = spec.items.map(([rate, price, qty], i) => ({
    id: `item-${i}`,
    description: 'Property Product',
    hsn: '998314',
    quantity: qty,
    unit: 'Nos',
    price,
    cgst: spec.interState ? 0 : rate / 2,
    sgst: spec.interState ? 0 : rate / 2,
    igst: spec.interState ? rate : 0,
  }));
  const inv = {
    id: `inv-${spec.kind}-${++docCounter}`,
    transactionType: spec.kind,
    invoiceNumber: `INV-${spec.kind.slice(0, 4).toUpperCase()}-${docCounter}`,
    currency: 'INR',
    date: '2025-01-15',
    dueDate: '',
    sellerName: 'Seller', sellerAddress: '',
    sellerGst: '27ABCDE1234F1Z5', sellerPan: '', sellerUdyam: '',
    buyerName: 'Buyer', buyerAddress: '',
    buyerGst: spec.interState ? '29PQRSX5678J1ZK' : '27XYZAB5678C1Z9',
    buyerPan: '', buyerUdyam: '',
    poNumber: '',
    placeOfSupply: spec.interState ? '29-Karnataka' : '27-Maharashtra',
    modeOfTransport: '', vehicleNo: '', ewayBillNo: '',
    reverseCharge: spec.rcm ? 'Yes' : 'No',
    items,
    discount: 0, discountType: 'flat',
    insurance: 0, packingCharges: 0,
    tcsRate: spec.tcs ? 1 : 0, tcsType: 'percentage',
    tdsRate: spec.tds ? 1 : 0,
    roundOffMode: 'nearest', lockTotal: false, lockedGrandTotal: '',
    amountPaid: 0, gstInclusive: false, supplyType: 'independent',
    isExport: false, isImport: false, notes: '', bankDetails: '', terms: '',
    logo: null, attachments: [],
    fields: { placeOfSupply: true, modeOfTransport: false, insurance: true, tcs: true, discount: true, pan: true, udyam: false, tds: true },
    columns: { hsn: true, cgst: true, sgst: true, igst: true, unit: true },
    templateId: null, sellerStateCode: '27',
    buyerStateCode: spec.interState ? '29' : '27',
  } as unknown as Invoice;
  inv._totals = getInvoiceTotals(inv);
  return inv;
}

const arbSalesLedger = fc
  .array(fc.oneof(arbDocSpec('sale'), arbDocSpec('credit_note')), { minLength: 0, maxLength: 4 })
  .map((specs) => specs.map(buildInvoice));

const arbPurchaseLedger = fc
  .array(fc.oneof(arbDocSpec('purchase'), arbDocSpec('purchase_debit_note')), { minLength: 0, maxLength: 4 })
  .map((specs) => specs.map(buildInvoice));

const arbGstPayments = fc.array(
  fc.record({
    date: fc.constant('2025-02-11'),
    challanNo: fc.integer({ min: 1, max: 9999 }).map((n) => `CH-${n}`),
    amount: fc.integer({ min: 1, max: 50000 }),
  }),
  { minLength: 0, maxLength: 2 },
);

function entryDebitTotal(e: { debit: Array<{ amount: number }> }): number {
  return e.debit.reduce((s, l) => s + l.amount, 0);
}
function entryCreditTotal(e: { credit: Array<{ amount: number }> }): number {
  return e.credit.reduce((s, l) => s + l.amount, 0);
}

function tbMap(entries: ReturnType<typeof generateJournalEntries>): Map<string, number> {
  return new Map(buildTrialBalance(entries).map((r) => [r.account, r.balance]));
}

const OUTPUT_ACCOUNTS = ['Output CGST', 'Output SGST', 'Output IGST', 'Output Cess'];
const INPUT_ACCOUNTS = ['Input CGST', 'Input SGST', 'Input IGST', 'Input Cess'];

describe('accounting property — A. per-entry double-entry balance', () => {
  it('every journal entry balances for any sales × purchases × payments combo', () => {
    fc.assert(
      fc.property(arbSalesLedger, arbPurchaseLedger, arbGstPayments, (sales, purchases, payments) => {
        const entries = generateJournalEntries(sales, purchases, payments);
        if (sales.length + purchases.length + payments.length > 0) {
          expect(entries.length).toBeGreaterThan(0);
        }
        for (const e of entries) {
          const diff = Math.abs(entryDebitTotal(e) - entryCreditTotal(e));
          if (e.reference === 'GST-CLOSE') {
            expect(diff).toBeLessThanOrEqual(0.011);
          } else {
            expect(diff).toBeLessThan(0.005);
          }
        }
      }),
      { numRuns: 150 },
    );
  });
});

describe('accounting property — B. trial-balance equilibrium', () => {
  it('Σ(trial-balance balances) === 0 (money is conserved end to end)', () => {
    fc.assert(
      fc.property(arbSalesLedger, arbPurchaseLedger, arbGstPayments, (sales, purchases, payments) => {
        const entries = generateJournalEntries(sales, purchases, payments);
        const total = buildTrialBalance(entries).reduce((s, r) => s + r.balance, 0);
        expect(Math.abs(total)).toBeLessThanOrEqual(0.02);
      }),
      { numRuns: 150 },
    );
  });
});

describe('accounting property — C. filing closure (Output consumed, GST Payable nets out)', () => {
  it('after the close entry every Output* account is fully consumed (balance 0)', () => {
    fc.assert(
      fc.property(arbSalesLedger, arbPurchaseLedger, (sales, purchases) => {
        const entries = generateJournalEntries(sales, purchases, []);
        const tb = tbMap(entries);
        for (const acc of OUTPUT_ACCOUNTS) {
          const bal = tb.get(acc) ?? 0;
          expect(Math.abs(bal)).toBeLessThanOrEqual(0.011);
        }
      }),
      { numRuns: 150 },
    );
  });

  it('Input* accounts never go negative when there are no purchase reversals', () => {
    fc.assert(
      fc.property(
        arbSalesLedger,
        fc.array(arbDocSpec('purchase'), { minLength: 0, maxLength: 4 }),
        (sales, purchaseSpecs) => {
          const purchases = purchaseSpecs.map(buildInvoice);
          const entries = generateJournalEntries(sales, purchases, []);
          const tb = tbMap(entries);
          for (const acc of INPUT_ACCOUNTS) {
            const bal = tb.get(acc) ?? 0;
            expect(bal).toBeGreaterThanOrEqual(-0.011);
          }
        },
      ),
      { numRuns: 150 },
    );
  });

  it('paying exactly the net payable zeroes GST Payable (the filing loop closes)', () => {
    fc.assert(
      fc.property(arbSalesLedger, arbPurchaseLedger, (sales, purchases) => {
        const before = tbMap(generateJournalEntries(sales, purchases, []));
        const payableBal = before.get('GST Payable') ?? 0;
        const netPayable = round2(-payableBal); 
        if (netPayable <= 0) {
          return;
        }
        const after = tbMap(
          generateJournalEntries(sales, purchases, [{ date: '2025-02-20', challanNo: 'CH-CLOSE', amount: netPayable }]),
        );
        expect(Math.abs(after.get('GST Payable') ?? 0)).toBeLessThanOrEqual(0.02);
        for (const acc of OUTPUT_ACCOUNTS) {
          expect(Math.abs(after.get(acc) ?? 0)).toBeLessThanOrEqual(0.011);
        }
      }),
      { numRuns: 150 },
    );
  });
});

describe('REGRESSION P6-c — journal cache invalidates on journal-visible edits', () => {

  it('editing a GST payment amount (same count) recomputes journals', () => {
    const sales = [buildInvoice({ kind: 'sale', interState: false, rcm: false, tcs: false, tds: false, items: [[18, 1000, 1]] })];
    const run1 = generateJournalEntries(sales, [], [{ date: '2025-02-11', challanNo: 'CH-1', amount: 100 }]);
    const run2 = generateJournalEntries(sales, [], [{ date: '2025-02-11', challanNo: 'CH-1', amount: 250 }]);
    const bank = (entries: ReturnType<typeof generateJournalEntries>) =>
      entries
        .filter((e) => e.description.startsWith('GST Payment:'))
        .reduce((s, e) => s + e.credit.reduce((c, l) => c + (l.account === 'Bank' ? l.amount : 0), 0), 0);
    expect(bank(run1)).toBeCloseTo(100, 9);
    expect(bank(run2)).toBeCloseTo(250, 9); 
  });

  it('recording an invoice payment (amountPaid, in place) recomputes journals', () => {
    const sales = [buildInvoice({ kind: 'sale', interState: false, rcm: false, tcs: false, tds: false, items: [[18, 1000, 1]] })];
    const run1 = generateJournalEntries(sales, [], []);
    expect(run1.some((e) => e.description.startsWith('Payment received:'))).toBe(false);
    (sales[0] as Invoice & { amountPaid: number }).amountPaid = 500;
    const run2 = generateJournalEntries(sales, [], []);
    expect(run2.some((e) => e.description.startsWith('Payment received:'))).toBe(true); 
  });

  it('flipping transactionType (sale → credit_note, same totals) recomputes journals', () => {
    const sales = [buildInvoice({ kind: 'sale', interState: true, rcm: false, tcs: false, tds: false, items: [[18, 2000, 2]] })];
    const run1 = generateJournalEntries(sales, [], []);
    const saleEntry1 = run1.find((e) => e.reference === sales[0].invoiceNumber);
    expect(saleEntry1?.debit[0].account).toBe('Party');
    (sales[0] as Invoice & { transactionType: string }).transactionType = 'credit_note';
    const run2 = generateJournalEntries(sales, [], []);
    const cnEntry = run2.find((e) => e.reference === sales[0].invoiceNumber);
    expect(cnEntry?.debit[0].account).toBe('Sales'); 
  });
});

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}
