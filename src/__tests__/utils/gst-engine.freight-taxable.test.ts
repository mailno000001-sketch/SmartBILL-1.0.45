import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import {
  getInvoiceTotals,
  getCachedTotals,
  isFreightTaxableInvoice,
  FREIGHT_TAXABLE_CALC_VERSION,
} from '@/utils/gst-engine';
import { buildGstr1Json } from '@/utils/gst-returns';
import { generateJournalEntries } from '@/utils/accounting';
import type { Invoice, InvoiceItem, Company } from '@/types';

function makeItem(overrides: Partial<InvoiceItem> = {}): InvoiceItem {
  return {
    id: 'item-1',
    description: 'Widget',
    hsn: '8479',
    quantity: 2,
    unit: 'NOS',
    price: 1000,
    cgst: 9,
    sgst: 9,
    igst: 0,
    ...overrides,
  };
}

function makeInvoice(overrides: Partial<Invoice> = {}): Invoice {
  return {
    id: 'inv-1',
    transactionType: 'sale',
    invoiceNumber: 'INV-001',
    currency: 'INR',
    date: '2025-01-15',
    dueDate: '',
    sellerName: 'Test Seller',
    sellerAddress: 'Mumbai',
    sellerGst: '27ABCDE1234F1Z5',
    sellerPan: '',
    sellerUdyam: '',
    buyerName: 'Test Buyer',
    buyerAddress: 'Pune',
    buyerGst: '27XYZAB5678C1Z9',
    buyerPan: '',
    buyerUdyam: '',
    poNumber: '',
    placeOfSupply: '27-Maharashtra',
    modeOfTransport: '',
    vehicleNo: '',
    ewayBillNo: '',
    reverseCharge: 'No',
    items: [makeItem()],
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
    fields: {
      placeOfSupply: true,
      modeOfTransport: false,
      insurance: true,
      tcs: true,
      discount: true,
      pan: true,
      udyam: false,
      tds: true,
    },
    columns: { hsn: true, cgst: true, sgst: true, igst: true, unit: true },
    templateId: null,
    sellerStateCode: '27',
    buyerStateCode: '27',
    ...overrides,
  } as Invoice;
}

const FREIGHT = 500;
const twoItems = (): InvoiceItem[] => [
  makeItem({ id: 'a', hsn: '8479', quantity: 1, price: 1000 }),
  makeItem({ id: 'b', hsn: '8481', quantity: 1, price: 1000 }),
];

describe('isFreightTaxableInvoice / FREIGHT_TAXABLE_CALC_VERSION', () => {
  it('exports version 2 and treats undefined / 1 as legacy, 2+ as taxable', () => {
    expect(FREIGHT_TAXABLE_CALC_VERSION).toBe(2);
    expect(isFreightTaxableInvoice({})).toBe(false);
    expect(isFreightTaxableInvoice({ _calcVersion: undefined })).toBe(false);
    expect(isFreightTaxableInvoice({ _calcVersion: 1 })).toBe(false);
    expect(isFreightTaxableInvoice({ _calcVersion: 2 })).toBe(true);
    expect(isFreightTaxableInvoice({ _calcVersion: 3 })).toBe(true);
  });
});

describe('getInvoiceTotals — legacy (unstamped) freight stays non-taxable', () => {
  it('keeps the pre-v1.0.42 totals exactly (freight excluded from the GST base)', () => {
    const inv = makeInvoice({ items: twoItems(), insurance: FREIGHT });
    const t = getInvoiceTotals(inv);
    expect(t.subTotal).toBe(2000);
    expect(t.taxableAmount).toBe(2000);
    expect(t.totalCgst).toBe(180);
    expect(t.totalSgst).toBe(180);
    expect(t.totalIgst).toBe(0);
    expect(t.insurance).toBe(500);
    expect(t.grandTotal).toBe(2860);
    expect(t.roundOff).toBe(0);
  });

  it('treats _calcVersion 1 exactly like unstamped (legacy)', () => {
    const inv = makeInvoice({ items: twoItems(), insurance: FREIGHT, _calcVersion: 1 });
    const t = getInvoiceTotals(inv);
    expect(t.taxableAmount).toBe(2000);
    expect(t.totalCgst).toBe(180);
    expect(t.grandTotal).toBe(2860);
  });

  it('TDS base still includes legacy freight as a separate add-back', () => {
    const inv = makeInvoice({ items: twoItems(), insurance: FREIGHT, tdsRate: 2 });
    const t = getInvoiceTotals(inv);
    expect(t.tdsAmount).toBe(57.2);
  });
});

describe('getInvoiceTotals — stamped (_calcVersion 2) freight is taxable', () => {
  it('apportions freight across items at the item rates (intra-state)', () => {
    const inv = makeInvoice({ items: twoItems(), insurance: FREIGHT, _calcVersion: 2 });
    const t = getInvoiceTotals(inv);
    expect(t.taxableAmount).toBe(2500);
    expect(t.totalCgst).toBe(225);
    expect(t.totalSgst).toBe(225);
    expect(t.totalIgst).toBe(0);
    expect(t.insurance).toBe(500); 
    expect(t.grandTotal).toBe(2950);
    expect(t.roundOff).toBe(0);
  });

  it('taxes freight at the item rate (inter-state IGST)', () => {
    const inv = makeInvoice({
      items: twoItems().map(i => ({ ...i, cgst: 0, sgst: 0, igst: 18 })),
      insurance: FREIGHT,
      _calcVersion: 2,
      placeOfSupply: '29-Karnataka',
    });
    const t = getInvoiceTotals(inv);
    expect(t.taxableAmount).toBe(2500);
    expect(t.totalIgst).toBe(450);
    expect(t.grandTotal).toBe(2950);
  });

  it('mixed-rate items: freight share of each item is taxed at that item\'s rate', () => {
    const inv = makeInvoice({
      items: [
        makeItem({ id: 'a', hsn: '8479', quantity: 1, price: 1000, cgst: 2.5, sgst: 2.5 }),
        makeItem({ id: 'b', hsn: '8481', quantity: 1, price: 1000, cgst: 9, sgst: 9 }),
      ],
      insurance: 200,
      _calcVersion: 2,
    });
    const t = getInvoiceTotals(inv);
    expect(t.taxableAmount).toBe(2200);
    expect(t.totalCgst).toBe(126.5);
    expect(t.totalSgst).toBe(126.5);
    expect(t.grandTotal).toBe(2453);
  });

  it('packing + freight both join the add-on pool', () => {
    const inv = makeInvoice({
      items: twoItems(),
      insurance: FREIGHT,
      packingCharges: 100,
      _calcVersion: 2,
    });
    const t = getInvoiceTotals(inv);
    expect(t.taxableAmount).toBe(2600);
    expect(t.totalCgst).toBe(234); 
    expect(t.grandTotal).toBe(3068);
  });

  it('fields.insurance=false zeroes the freight even when stamped', () => {
    const inv = makeInvoice({
      items: twoItems(),
      insurance: FREIGHT,
      _calcVersion: 2,
      fields: { ...makeInvoice().fields, insurance: false },
    });
    const t = getInvoiceTotals(inv);
    expect(t.taxableAmount).toBe(2000);
    expect(t.totalCgst).toBe(180);
    expect(t.grandTotal).toBe(2360);
  });

  it('free-items fallback taxes the add-on base (freight only) at the highest item rate', () => {
    const inv = makeInvoice({
      items: [
        makeItem({ id: 'a', quantity: 1, price: 0, cgst: 0, sgst: 0, igst: 18 }),
        makeItem({ id: 'b', quantity: 1, price: 0, cgst: 0, sgst: 0, igst: 5 }),
      ],
      insurance: 100,
      _calcVersion: 2,
      placeOfSupply: '29-Karnataka',
    });
    const t = getInvoiceTotals(inv);
    expect(t.taxableAmount).toBe(100);
    expect(t.totalIgst).toBe(18);
    expect(t.grandTotal).toBe(118);
  });

  it('GST-inclusive stamped invoice extracts freight into the taxable net', () => {
    const inv = makeInvoice({
      items: [makeItem({ id: 'a', quantity: 1, price: 1000 })],
      insurance: 100,
      gstInclusive: true,
      _calcVersion: 2,
    });
    const t = getInvoiceTotals(inv);
    expect(t.grandTotal).toBe(1100);
    expect(t.totalCgst).toBe(83.9);
    expect(t.totalSgst).toBe(83.9);
    expect(t.taxableAmount).toBe(932.2);
    expect(t.roundOff).toBe(0);
  });

  it('TDS base includes stamped freight ONCE (inside taxable), not twice', () => {
    const inv = makeInvoice({
      items: twoItems().map(i => ({ ...i, cgst: 0, sgst: 0, igst: 18 })),
      insurance: FREIGHT,
      tdsRate: 2,
      _calcVersion: 2,
      placeOfSupply: '29-Karnataka',
    });
    const t = getInvoiceTotals(inv);
    expect(t.taxableAmount).toBe(2500);
    expect(t.totalIgst).toBe(450);
    expect(t.tdsAmount).toBe(59);
  });

  it('locked totals stay honoured as-is for stamped invoices', () => {
    const inv = makeInvoice({
      items: twoItems(),
      insurance: FREIGHT,
      _calcVersion: 2,
      lockTotal: true,
      lockedGrandTotal: '3000',
    });
    const t = getInvoiceTotals(inv);
    expect(t.grandTotal).toBe(3000);
    expect(t.roundOff).toBe(50); 
  });

  it('RCM: freight joins the taxable base the self-charge is computed on', () => {
    const inv = makeInvoice({
      items: twoItems().map(i => ({ ...i, cgst: 0, sgst: 0, igst: 18 })),
      insurance: FREIGHT,
      reverseCharge: 'Yes',
      _calcVersion: 2,
      placeOfSupply: '29-Karnataka',
    });
    const t = getInvoiceTotals(inv);
    expect(t.isRCM).toBe(true);
    expect(t.rcmAmount).toBe(450);
    expect(t.grandTotal).toBe(2500);
  });
});

describe('getCachedTotals — _calcVersion in the cache key', () => {
  it('invalidates a cached legacy total when the stamp is added to the same object', () => {
    const inv: Invoice & { _calcVersion?: number } = makeInvoice({ items: twoItems(), insurance: FREIGHT });
    const legacy = getCachedTotals(inv);
    expect(legacy.taxableAmount).toBe(2000);
    inv._calcVersion = 2;
    const stamped = getCachedTotals(inv);
    expect(stamped.taxableAmount).toBe(2500);
    expect(stamped.totalCgst).toBe(225);
  });
});

describe('freight-taxable property tests', () => {
  const arbMoney = fc.integer({ min: 0, max: 50000 });
  const arbItems = fc.array(
    fc.record({
      qty: fc.integer({ min: 1, max: 20 }),
      price: fc.integer({ min: 1, max: 5000 }),
      rate: fc.constantFrom(0, 5, 12, 18, 28),
    }),
    { minLength: 1, maxLength: 6 },
  );

  it('stamped: grandTotal = taxable + tax exactly (freight inside taxable, none left over)', () => {
    fc.assert(
      fc.property(arbItems, arbMoney, arbMoney, (items, freight, packing) => {
        const inv = makeInvoice({
          items: items.map((it, i) => makeItem({
            id: `i${i}`,
            quantity: it.qty,
            price: it.price,
            cgst: it.rate / 2,
            sgst: it.rate / 2,
            igst: 0,
          })),
          insurance: freight,
          packingCharges: packing,
          _calcVersion: 2,
        });
        const t = getInvoiceTotals(inv);
        const raw = t.taxableAmount + t.totalCgst + t.totalSgst + t.totalIgst;
        expect(Math.abs(t.grandTotal - raw)).toBeLessThanOrEqual(0.51);
        expect(t.grandTotal - raw).toBeLessThanOrEqual(0.51 + 0.001);
      }),
      { numRuns: 120 },
    );
  });

  it('stamped: taxable = sub − discount + packing + freight (exclusive pricing)', () => {
    fc.assert(
      fc.property(arbItems, arbMoney, arbMoney, fc.integer({ min: 0, max: 200 }), (items, freight, packing, discount) => {
        const inv = makeInvoice({
          items: items.map((it, i) => makeItem({
            id: `i${i}`,
            quantity: it.qty,
            price: it.price,
            cgst: it.rate / 2,
            sgst: it.rate / 2,
          })),
          insurance: freight,
          packingCharges: packing,
          discount,
          _calcVersion: 2,
        });
        const t = getInvoiceTotals(inv);
        const sub = items.reduce((s, it) => s + it.qty * it.price, 0);
        const expectedTaxable = Math.max(0, sub - Math.min(discount, sub) + packing + freight);
        expect(t.taxableAmount).toBeCloseTo(expectedTaxable, 1);
      }),
      { numRuns: 120 },
    );
  });

  it('legacy: taxable never includes freight, whatever the amounts', () => {
    fc.assert(
      fc.property(arbItems, arbMoney, arbMoney, (items, freight, packing) => {
        const inv = makeInvoice({
          items: items.map((it, i) => makeItem({
            id: `i${i}`,
            quantity: it.qty,
            price: it.price,
            cgst: it.rate / 2,
            sgst: it.rate / 2,
          })),
          insurance: freight,
          packingCharges: packing,
        });
        const t = getInvoiceTotals(inv);
        const sub = items.reduce((s, it) => s + it.qty * it.price, 0);
        expect(t.subTotal).toBeCloseTo(sub, 1);
        expect(t.taxableAmount).toBeLessThanOrEqual(Math.max(0, sub) + packing + 0.02);
        expect(t.grandTotal).toBeGreaterThanOrEqual(t.taxableAmount + freight - 0.51);
      }),
      { numRuns: 120 },
    );
  });
});

describe('buildGstr1Json — freight-aware HSN mirror', () => {
  it('Table 12 HSN per-item taxable includes the freight share for stamped invoices', () => {
    const inv = makeInvoice({
      id: 'hsn-stamped',
      invoiceNumber: 'HSN-STAMPED',
      date: '2025-01-15',
      items: twoItems(),
      insurance: FREIGHT,
      _calcVersion: 2,
    });
    const json = buildGstr1Json([inv], '27ABCDE1234F1Z5', { year: '2025', month: '01' });
    const total = (json.hsn.data || []).reduce(
      (s: number, r: { txval?: number }) => s + (r.txval || 0), 0,
    );
    expect(total).toBeCloseTo(2500, 1);
    const taxTotal = (json.hsn.data || []).reduce(
      (s: number, r: { camt?: number; samt?: number; iamt?: number }) => s + (r.camt || 0) + (r.samt || 0) + (r.iamt || 0), 0,
    );
    expect(taxTotal).toBeCloseTo(450, 1);
  });

  it('Table 12 HSN keeps legacy freight out of the per-item taxable', () => {
    const inv = makeInvoice({
      id: 'hsn-legacy',
      invoiceNumber: 'HSN-LEGACY',
      date: '2025-01-15',
      items: twoItems(),
      insurance: FREIGHT,
    });
    const json = buildGstr1Json([inv], '27ABCDE1234F1Z5', { year: '2025', month: '01' });
    const total = (json.hsn.data || []).reduce(
      (s: number, r: { txval?: number }) => s + (r.txval || 0), 0,
    );
    expect(total).toBeCloseTo(2000, 1);
  });
});

describe('generateJournalEntries — freight booking follows the calc version', () => {
  function makeCompany(ledger: Invoice[]): Company {
    return {
      id: 'comp-1',
      name: 'Test Co',
      ledger,
      parties: [],
      products: [],
      templates: [],
    } as unknown as Company;
  }

  it('legacy sale books Freight Income separately (grand total includes post-tax freight)', () => {
    const inv = makeInvoice({
      items: twoItems(),
      insurance: FREIGHT,
    });
    const entries = generateJournalEntries([inv], [], [], { company: makeCompany([inv]) });
    const sale = entries.find(e => e.description.includes('INV-001'));
    expect(sale).toBeTruthy();
    const freightLine = sale!.credit.find(l => l.account === 'Freight Income');
    expect(freightLine?.amount).toBe(500);
    expect(sale!.debit.find(l => l.account === 'Party')?.amount).toBe(2860);
    expect(sale!.credit.find(l => l.account === 'Sales')?.amount).toBe(2000);
  });

  it('stamped sale carries freight inside the Sales line (no Freight Income double-booking)', () => {
    const inv = makeInvoice({
      items: twoItems(),
      insurance: FREIGHT,
      _calcVersion: 2,
    });
    const entries = generateJournalEntries([inv], [], [], { company: makeCompany([inv]) });
    const sale = entries.find(e => e.description.includes('INV-001'));
    expect(sale).toBeTruthy();
    expect(sale!.credit.find(l => l.account === 'Freight Income')).toBeUndefined();
    expect(sale!.debit.find(l => l.account === 'Party')?.amount).toBe(2950);
    expect(sale!.credit.find(l => l.account === 'Sales')?.amount).toBe(2500);
    expect(sale!.credit.find(l => l.account === 'Output CGST')?.amount).toBe(225);
    expect(sale!.credit.find(l => l.account === 'Output SGST')?.amount).toBe(225);
  });

  it('stamped purchase books freight through Purchases (no Freight Expense double-booking)', () => {
    const inv = makeInvoice({
      transactionType: 'purchase',
      items: twoItems(),
      insurance: FREIGHT,
      _calcVersion: 2,
    });
    const entries = generateJournalEntries([], [inv], [], { company: makeCompany([inv]) });
    const purchase = entries.find(e => e.description.includes('INV-001'));
    expect(purchase).toBeTruthy();
    expect(purchase!.debit.find(l => l.account === 'Freight Expense')).toBeUndefined();
    expect(purchase!.debit.find(l => l.account === 'Purchases')?.amount).toBe(2500);
    expect(purchase!.credit.find(l => l.account === 'Party')?.amount).toBe(2950);
  });

  it('both sides balance for stamped invoices with freight', () => {
    const inv = makeInvoice({
      items: twoItems(),
      insurance: FREIGHT,
      _calcVersion: 2,
    });
    const entries = generateJournalEntries([inv], [], [], { company: makeCompany([inv]) });
    for (const e of entries) {
      const dr = e.debit.reduce((s, l) => s + l.amount, 0);
      const cr = e.credit.reduce((s, l) => s + l.amount, 0);
      expect(Math.abs(dr - cr)).toBeLessThanOrEqual(0.01);
    }
  });
});
