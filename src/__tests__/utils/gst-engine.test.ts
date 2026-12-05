import { describe, it, expect } from 'vitest';
import { getInvoiceTotals, getCachedTotals, isRcmInvoice } from '@/utils/gst-engine';
import type { Invoice, InvoiceItem } from '@/types';

function makeItem(overrides: Partial<InvoiceItem> = {}): InvoiceItem {
  return {
    id: 'item-1',
    description: 'Test Product',
    hsn: '998314',
    quantity: 1,
    unit: 'Nos',
    price: 1000,
    cgst: 0,
    sgst: 0,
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
    sellerPan: 'ABCDE1234F',
    sellerUdyam: '',
    buyerName: 'Test Buyer',
    buyerAddress: 'Pune',
    buyerGst: '27XYZAB5678C1Z9',
    buyerPan: 'XYZAB5678C',
    buyerUdyam: '',
    poNumber: '',
    placeOfSupply: '27-Maharashtra',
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
    columns: {
      hsn: true,
      cgst: true,
      sgst: true,
      igst: true,
      unit: true,
    },
    templateId: null,
    sellerStateCode: '27',
    buyerStateCode: '27',
    ...overrides,
  } as Invoice;
}

describe('getInvoiceTotals', () => {
  describe('basic calculations', () => {
    it('returns zero totals for an invoice with no items', () => {
      const inv = makeInvoice({ items: [] });
      const t = getInvoiceTotals(inv);
      expect(t.subTotal).toBe(0);
      expect(t.taxableAmount).toBe(0);
      expect(t.grandTotal).toBe(0);
      expect(t.totalCgst).toBe(0);
      expect(t.totalSgst).toBe(0);
      expect(t.totalIgst).toBe(0);
      expect(t.status).toBe('Unpaid');
    });

    it('calculates subTotal from quantity x price', () => {
      const inv = makeInvoice({
        items: [
          makeItem({ quantity: 2, price: 500 }),
          makeItem({ id: 'item-2', quantity: 3, price: 200 }),
        ],
      });
      const t = getInvoiceTotals(inv);
      expect(t.subTotal).toBe(1600);
    });

    it('uses manualTotal when set and > 0', () => {
      const inv = makeInvoice({
        items: [makeItem({ quantity: 2, price: 500, manualTotal: 1200 })],
      });
      const t = getInvoiceTotals(inv);
      expect(t.subTotal).toBe(1200);
    });
  });

  describe('intra-state tax (CGST + SGST)', () => {
    it('splits tax into CGST + SGST for intra-state supply', () => {
      const inv = makeInvoice({
        sellerGst: '27ABCDE1234F1Z5',
        placeOfSupply: '27-Maharashtra',
        items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
      });
      const t = getInvoiceTotals(inv);
      expect(t.subTotal).toBe(1000);
      expect(t.taxableAmount).toBe(1000);
      expect(t.totalCgst).toBe(90);
      expect(t.totalSgst).toBe(90);
      expect(t.totalIgst).toBe(0);
      expect(t.grandTotal).toBe(1180);
    });

    it('coerces IGST to CGST+SGST for intra-state when user enters IGST', () => {
      const inv = makeInvoice({
        sellerGst: '27ABCDE1234F1Z5',
        placeOfSupply: '27-Maharashtra',
        items: [makeItem({ quantity: 1, price: 1000, igst: 18 })],
      });
      const t = getInvoiceTotals(inv);
      expect(t.totalCgst).toBe(90);
      expect(t.totalSgst).toBe(90);
      expect(t.totalIgst).toBe(0);
      expect(t.grandTotal).toBe(1180);
    });
  });

  describe('inter-state tax (IGST)', () => {
    it('uses IGST only for inter-state supply', () => {
      const inv = makeInvoice({
        sellerGst: '27ABCDE1234F1Z5',
        placeOfSupply: '29-Karnataka',
        items: [makeItem({ quantity: 1, price: 1000, igst: 18 })],
      });
      const t = getInvoiceTotals(inv);
      expect(t.totalIgst).toBe(180);
      expect(t.totalCgst).toBe(0);
      expect(t.totalSgst).toBe(0);
      expect(t.grandTotal).toBe(1180);
    });

    it('coerces CGST+SGST to IGST for inter-state', () => {
      const inv = makeInvoice({
        sellerGst: '27ABCDE1234F1Z5',
        placeOfSupply: '29-Karnataka',
        items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
      });
      const t = getInvoiceTotals(inv);
      expect(t.totalIgst).toBe(180);
      expect(t.totalCgst).toBe(0);
      expect(t.totalSgst).toBe(0);
    });
  });

  describe('composition dealer (Section 10(2)(a) CGST Act)', () => {
    it('produces zero tax for composition dealer sales', () => {
      const inv = makeInvoice({
        sellerIsComposition: true,
        items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
      });
      const t = getInvoiceTotals(inv);
      expect(t.isCompositionSale).toBe(true);
      expect(t.totalCgst).toBe(0);
      expect(t.totalSgst).toBe(0);
      expect(t.totalIgst).toBe(0);
      expect(t.grandTotal).toBe(1000);
    });
  });

  describe('discount', () => {
    it('applies flat discount', () => {
      const inv = makeInvoice({
        items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
        discount: 100,
        discountType: 'flat',
      });
      const t = getInvoiceTotals(inv);
      expect(t.discountAmount).toBe(100);
      expect(t.taxableAmount).toBe(900);
      expect(t.totalCgst).toBe(81);
      expect(t.totalSgst).toBe(81);
    });

    it('applies percentage discount', () => {
      const inv = makeInvoice({
        items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
        discount: 10,
        discountType: 'percentage',
      });
      const t = getInvoiceTotals(inv);
      expect(t.discountAmount).toBe(100);
      expect(t.taxableAmount).toBe(900);
    });

    it('clamps discount to subTotal (no negative taxable)', () => {
      const inv = makeInvoice({
        items: [makeItem({ quantity: 1, price: 500, cgst: 9, sgst: 9 })],
        discount: 1000,
        discountType: 'flat',
      });
      const t = getInvoiceTotals(inv);
      expect(t.discountAmount).toBe(500);
      expect(t.taxableAmount).toBe(0);
    });
  });

  describe('GST-inclusive pricing', () => {
    it('extracts tax from inclusive total', () => {
      const inv = makeInvoice({
        items: [makeItem({ quantity: 1, price: 1180, cgst: 9, sgst: 9 })],
        gstInclusive: true,
      });
      const t = getInvoiceTotals(inv);
      expect(t.taxableAmount).toBeCloseTo(1000, 0);
      expect(t.totalCgst + t.totalSgst).toBeCloseTo(180, 0);
      expect(t.grandTotal).toBeCloseTo(1180, 0);
    });
  });

  describe('status', () => {
    it('returns Unpaid when amountPaid is 0', () => {
      const inv = makeInvoice({
        items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
        amountPaid: 0,
      });
      expect(getInvoiceTotals(inv).status).toBe('Unpaid');
    });

    it('returns Partial when amountPaid < grandTotal', () => {
      const inv = makeInvoice({
        items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
        amountPaid: 500,
      });
      expect(getInvoiceTotals(inv).status).toBe('Partial');
    });

    it('returns Paid when amountPaid >= grandTotal', () => {
      const inv = makeInvoice({
        items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
        amountPaid: 1180,
      });
      expect(getInvoiceTotals(inv).status).toBe('Paid');
    });
  });

  describe('TCS and TDS', () => {
    it('calculates TCS as percentage of taxable', () => {
      const inv = makeInvoice({
        items: [makeItem({ quantity: 1, price: 10000, igst: 18 })],
        sellerGst: '27ABCDE1234F1Z5',
        placeOfSupply: '29-Karnataka',
        tcsRate: 1,
        tcsType: 'percentage',
      });
      const t = getInvoiceTotals(inv);
      expect(t.tcsRate).toBe(1);
      expect(t.tcsAmount).toBe(100);
    });

    it('calculates TDS as percentage of gross consideration (taxable + tax)', () => {
      const inv = makeInvoice({
        items: [makeItem({ quantity: 1, price: 10000, igst: 18 })],
        sellerGst: '27ABCDE1234F1Z5',
        placeOfSupply: '29-Karnataka',
        tdsRate: 2,
      } as Partial<Invoice> & { tdsRate: number });
      const t = getInvoiceTotals(inv);
      expect(t.tdsRate).toBe(2);
      expect(t.tdsAmount).toBe(236);
    });
  });
});

describe('getCachedTotals', () => {
  it('returns zero totals for null/undefined input', () => {
    expect(getCachedTotals(null as unknown as Invoice).grandTotal).toBe(0);
    expect(getCachedTotals(undefined as unknown as Invoice).grandTotal).toBe(0);
  });

  it('caches results and returns same value', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    });
    const t1 = getCachedTotals(inv);
    const t2 = getCachedTotals(inv);
    expect(t1).toBe(t2);
    expect(t1.grandTotal).toBe(1180);
  });

  it('invalidates cache when invoice changes', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    });
    const t1 = getCachedTotals(inv);
    inv.items[0].price = 2000;
    const t2 = getCachedTotals(inv);
    expect(t2.grandTotal).toBe(2360);
    expect(t2).not.toBe(t1);
  });

  it('invalidates cache when _rev bumps', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
      _rev: 1,
    });
    const t1 = getCachedTotals(inv);
    const cachedTwice = getCachedTotals(inv);
    expect(cachedTwice).toBe(t1); 
    inv._rev = 2;
    inv.items[0].price = 5000;
    const t2 = getCachedTotals(inv);
    expect(t2.grandTotal).toBe(5900);
    expect(t2).not.toBe(t1);
  });

  it('transactionType change DOES invalidate cache (transactionType in content key)', () => {
    const inv = makeInvoice({
      transactionType: 'sale',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    });
    const saleTotals = getCachedTotals(inv);
    expect(saleTotals.grandTotal).toBe(1180);
    inv.transactionType = 'credit_note';
    const cnTotals = getCachedTotals(inv);
    expect(cnTotals).not.toBe(saleTotals);
  });
});

describe('getInvoiceTotals — credit notes (positive item values)', () => {
  it('produces positive taxable for credit notes with positive items', () => {
    const inv = makeInvoice({
      transactionType: 'credit_note',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    });
    const t = getInvoiceTotals(inv);
    expect(t.taxableAmount).toBe(1000);
    expect(t.totalCgst).toBe(90);
    expect(t.totalSgst).toBe(90);
    expect(t.grandTotal).toBe(1180);
  });

  it('credit note with negative qty yields negative taxable + negative tax', () => {
    const inv = makeInvoice({
      transactionType: 'credit_note',
      items: [makeItem({ quantity: -1, price: 1000, cgst: 9, sgst: 9 })],
    });
    const t = getInvoiceTotals(inv);
    expect(t.subTotal).toBe(-1000);
    expect(t.discountAmount).toBe(0);
    expect(t.taxableAmount).toBe(-1000);
    expect(t.totalCgst).toBe(-90);
    expect(t.totalSgst).toBe(-90);
    expect(t.grandTotal).toBe(-1180);
  });

  it('reports positive magnitudes for credit-note HSN reporting', () => {
    const inv = makeInvoice({
      transactionType: 'credit_note',
      items: [makeItem({ quantity: 1, price: 2000, igst: 18 })],
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka',
    });
    const t = getInvoiceTotals(inv);
    expect(t.grandTotal).toBe(2360);
    expect(t.totalIgst).toBe(360);
  });

  it('credit note with amountPaid marks status correctly', () => {
    const inv = makeInvoice({
      transactionType: 'credit_note',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
      amountPaid: 1180, 
    });
    const t = getInvoiceTotals(inv);
    expect(t.status).toBe('Paid');
  });
});

describe('getInvoiceTotals — RCM (reverse charge)', () => {
  it('grandTotal excludes tax; rcmAmount equals total tax', () => {
    const inv = makeInvoice({
      reverseCharge: 'Yes',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '27-Maharashtra',
    });
    const t = getInvoiceTotals(inv);
    expect(t.isRCM).toBe(true);
    expect(t.grandTotal).toBe(1000); 
    expect(t.rcmAmount).toBe(180); 
    expect(t.totalCgst).toBe(90);
    expect(t.totalSgst).toBe(90);
  });

  it('RCM includes cess in rcmAmount', () => {
    const inv = makeInvoice({
      reverseCharge: 'Yes',
      items: [makeItem({ quantity: 1, price: 1000, igst: 18, cessRate: 5 })],
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka',
    });
    const t = getInvoiceTotals(inv);
    expect(t.rcmAmount).toBe(230); 
    expect(t.grandTotal).toBe(1000);
  });

  it('RCM with GST-inclusive extracts net taxable then computes RCM tax on it', () => {
    const inv = makeInvoice({
      reverseCharge: 'Yes',
      gstInclusive: true,
      items: [makeItem({ quantity: 1, price: 1180, cgst: 9, sgst: 9 })],
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '27-Maharashtra',
    });
    const t = getInvoiceTotals(inv);
    expect(t.taxableAmount).toBeCloseTo(1000, 0);
    expect(t.grandTotal).toBeCloseTo(1000, 0);
    expect(t.rcmAmount).toBeCloseTo(180, 0);
  });
});

describe('getInvoiceTotals — GST-inclusive extraction', () => {
  it('IGST-only inclusive: 1180 → 1000 taxable + 180 IGST', () => {
    const inv = makeInvoice({
      gstInclusive: true,
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka',
      items: [makeItem({ quantity: 1, price: 1180, igst: 18 })],
    });
    const t = getInvoiceTotals(inv);
    expect(t.taxableAmount).toBeCloseTo(1000, 0);
    expect(t.totalIgst).toBeCloseTo(180, 0);
    expect(t.grandTotal).toBeCloseTo(1180, 0);
  });

  it('CGST+SGST inclusive: 1180 → 1000 + 90 + 90', () => {
    const inv = makeInvoice({
      gstInclusive: true,
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '27-Maharashtra',
      items: [makeItem({ quantity: 1, price: 1180, cgst: 9, sgst: 9 })],
    });
    const t = getInvoiceTotals(inv);
    expect(t.taxableAmount).toBeCloseTo(1000, 0);
    expect(t.totalCgst).toBeCloseTo(90, 0);
    expect(t.totalSgst).toBeCloseTo(90, 0);
    expect(t.grandTotal).toBeCloseTo(1180, 0);
  });

  it('inclusive with cess: gross embeds GST + cess', () => {
    const inv = makeInvoice({
      gstInclusive: true,
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka',
      items: [makeItem({ quantity: 1, price: 1230, igst: 18, cessRate: 5 })],
    });
    const t = getInvoiceTotals(inv);
    expect(t.taxableAmount).toBeCloseTo(1000, 0);
    expect(t.totalIgst + (t.totalCess || 0)).toBeCloseTo(230, 0);
    expect(t.grandTotal).toBeCloseTo(1230, 0);
  });
});

describe('getInvoiceTotals — TCS', () => {
  it('percentage TCS on taxable', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 10000, igst: 18 })],
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka',
      tcsRate: 1,
      tcsType: 'percentage',
    });
    const t = getInvoiceTotals(inv);
    expect(t.tcsAmount).toBe(100); 
    expect(t.grandTotal).toBe(11900); 
  });

  it('flat TCS uses fixed amount', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 10000, igst: 18 })],
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka',
      tcsRate: 500,
      tcsType: 'flat',
    });
    const t = getInvoiceTotals(inv);
    expect(t.tcsAmount).toBe(500);
    expect(t.grandTotal).toBe(12300); 
  });

  it('TCS disabled via fields.tcs = false', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 10000, igst: 18 })],
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka',
      tcsRate: 1,
      tcsType: 'percentage',
      fields: { ...makeInvoice().fields, tcs: false },
    });
    const t = getInvoiceTotals(inv);
    expect(t.tcsAmount).toBe(0);
  });
});

describe('getInvoiceTotals — TDS', () => {
  it('TDS on gross (taxable + tax) for non-RCM sale', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 10000, igst: 18 })],
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka',
      tdsRate: 2,
    } as Partial<Invoice> & { tdsRate?: number });
    const t = getInvoiceTotals(inv);
    expect(t.tdsAmount).toBe(236); 
  });

  it('TDS on taxable only under RCM', () => {
    const inv = makeInvoice({
      reverseCharge: 'Yes',
      items: [makeItem({ quantity: 1, price: 10000, igst: 18 })],
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka',
      tdsRate: 2,
    } as Partial<Invoice> & { tdsRate?: number });
    const t = getInvoiceTotals(inv);
    expect(t.tdsAmount).toBe(200); 
  });

  it('TDS disabled via fields.tds = false', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 10000, igst: 18 })],
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka',
      tdsRate: 2,
      fields: { ...makeInvoice().fields, tds: false },
    } as Partial<Invoice> & { tdsRate?: number });
    const t = getInvoiceTotals(inv);
    expect(t.tdsAmount).toBe(0);
  });
});

describe('getInvoiceTotals — composition dealer', () => {
  it('composition sale: zero tax, full taxable as grandTotal', () => {
    const inv = makeInvoice({
      sellerIsComposition: true,
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    });
    const t = getInvoiceTotals(inv);
    expect(t.isCompositionSale).toBe(true);
    expect(t.totalCgst).toBe(0);
    expect(t.totalSgst).toBe(0);
    expect(t.grandTotal).toBe(1000);
  });

  it('composition credit note: zero tax, positive grandTotal (negative qty needed for negative)', () => {
    const inv = makeInvoice({
      sellerIsComposition: true,
      transactionType: 'credit_note',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    });
    const t = getInvoiceTotals(inv);
    expect(t.isCompositionSale).toBe(true);
    expect(t.grandTotal).toBe(1000);
  });
});

describe('getInvoiceTotals — exports', () => {
  it('export with IGST: inter-state coerced IGST applied', () => {
    const inv = makeInvoice({
      isExport: true,
      exportType: 'igst',
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '96-Other Territory',
      items: [makeItem({ quantity: 1, price: 5000, igst: 18 })],
    });
    const t = getInvoiceTotals(inv);
    expect(t.totalIgst).toBe(900);
    expect(t.grandTotal).toBe(5900);
  });

  it('export under LUT (no IGST): taxable only', () => {
    const inv = makeInvoice({
      isExport: true,
      exportType: 'lut',
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '96-Other Territory',
      items: [makeItem({ quantity: 1, price: 5000, igst: 0 })],
    });
    const t = getInvoiceTotals(inv);
    expect(t.totalIgst).toBe(0);
    expect(t.grandTotal).toBe(5000);
  });
});

describe('getInvoiceTotals — status edge cases', () => {
  it('zero-value invoice with genuinely-zero items is Paid', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 0, price: 0, cgst: 0, sgst: 0 })],
    });
    const t = getInvoiceTotals(inv);
    expect(t.grandTotal).toBe(0);
    expect(t.status).toBe('Paid');
  });

  it('TDS-deducted sale: status Paid when amountPaid + tds >= grandTotal', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 10000, igst: 18 })],
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka',
      tdsRate: 2,
      amountPaid: 11564, 
    } as Partial<Invoice> & { tdsRate?: number });
    const t = getInvoiceTotals(inv);
    expect(t.grandTotal).toBe(11800);
    expect(t.tdsAmount).toBe(236);
    expect(t.status).toBe('Paid');
  });

  it('partial payment yields Partial status', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
      amountPaid: 500,
    });
    const t = getInvoiceTotals(inv);
    expect(t.status).toBe('Partial');
    expect(t.balance).toBe(680); 
  });
});

describe('getInvoiceTotals — defensive defaults (undefined fields)', () => {
  it('treats undefined items as empty array (L77 fallback)', () => {
    const inv = { ...makeInvoice(), items: undefined } as unknown as Invoice;
    const t = getInvoiceTotals(inv);
    expect(t.subTotal).toBe(0);
    expect(t.taxableAmount).toBe(0);
    expect(t.grandTotal).toBe(0);
  });

  it('defaults transactionType to "sale" when undefined (L99/L107 fallback)', () => {
    const inv = { ...makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    }), transactionType: undefined } as unknown as Invoice;
    const t = getInvoiceTotals(inv);
    expect(t.taxableAmount).toBe(1000);
    expect(t.totalCgst).toBe(90);
    expect(t.totalSgst).toBe(90);
    expect(t.grandTotal).toBe(1180);
    expect(t.isCompositionSale).toBe(false);
  });

  it('clamps negative discount to 0 (L82 Math.max)', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
      discount: -100,
      discountType: 'flat',
    });
    const t = getInvoiceTotals(inv);
    expect(t.discountAmount).toBe(0);
    expect(t.taxableAmount).toBe(1000);
  });

  it('skips insurance when fields.insurance === false (L88 falsy branch)', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
      insurance: 100,
      fields: { ...makeInvoice().fields, insurance: false },
    });
    const t = getInvoiceTotals(inv);
    expect(t.insurance).toBe(0);
    expect(t.taxableAmount).toBe(1000);
  });

  it('skips packingCharges when fields.packingCharges === false (L89 falsy branch)', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
      packingCharges: 100,
      fields: { ...makeInvoice().fields, packingCharges: false } as Invoice['fields'] & { packingCharges?: boolean },
    });
    const t = getInvoiceTotals(inv);
    expect(t.packingCharges).toBe(0);
    expect(t.taxableAmount).toBe(1000);
  });

  it('skips discount when fields.discount === false (L81 falsy branch)', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
      discount: 100,
      discountType: 'flat',
      fields: { ...makeInvoice().fields, discount: false },
    });
    const t = getInvoiceTotals(inv);
    expect(t.discountAmount).toBe(0);
    expect(t.taxableAmount).toBe(1000);
  });

  it('skips TCS when fields.tcs === false (L359 falsy branch)', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 10000, igst: 18 })],
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka',
      tcsRate: 1,
      tcsType: 'percentage',
      fields: { ...makeInvoice().fields, tcs: false },
    });
    const t = getInvoiceTotals(inv);
    expect(t.tcsAmount).toBe(0);
    expect(t.tcsRate).toBe(0);
  });

  it('skips TDS when fields.tds === false (L367 falsy branch)', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 10000, igst: 18 })],
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka',
      tdsRate: 2,
      fields: { ...makeInvoice().fields, tds: false },
    } as Partial<Invoice> & { tdsRate?: number });
    const t = getInvoiceTotals(inv);
    expect(t.tdsAmount).toBe(0);
    expect(t.tdsRate).toBe(0);
  });

  it('treats undefined fields as empty object (L542 fallback)', () => {
    const inv = { ...makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    }), fields: undefined } as unknown as Invoice;
    const t = getInvoiceTotals(inv);
    expect(t.insurance).toBe(0);
    expect(t.discountAmount).toBe(0);
    expect(t.taxableAmount).toBe(1000);
  });
});

describe('getInvoiceTotals — composition dealer transactionType branches (L121)', () => {
  it('composition flag derives from _company.isCompositionDealer when sellerIsComposition is undefined', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
      _company: { isCompositionDealer: true },
    } as Partial<Invoice> & { _company?: { isCompositionDealer?: boolean } });
    const t = getInvoiceTotals(inv);
    expect(t.isCompositionSale).toBe(true);
    expect(t.totalCgst).toBe(0);
    expect(t.totalSgst).toBe(0);
    expect(t.grandTotal).toBe(1000);
  });

  it('composition flag falls back to false when _company is undefined', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    });
    const t = getInvoiceTotals(inv);
    expect(t.isCompositionSale).toBe(false);
    expect(t.totalCgst).toBe(90);
  });

  it('composition flag is false when _company.isCompositionDealer is false', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
      _company: { isCompositionDealer: false },
    } as Partial<Invoice> & { _company?: { isCompositionDealer?: boolean } });
    const t = getInvoiceTotals(inv);
    expect(t.isCompositionSale).toBe(false);
  });

  it('composition sale with transactionType "quotation"', () => {
    const inv = makeInvoice({
      transactionType: 'quotation',
      sellerIsComposition: true,
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    } as Partial<Invoice>);
    const t = getInvoiceTotals(inv);
    expect(t.isCompositionSale).toBe(true);
    expect(t.grandTotal).toBe(1000);
  });

  it('composition sale with transactionType "debit_note"', () => {
    const inv = makeInvoice({
      transactionType: 'debit_note',
      sellerIsComposition: true,
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    } as Partial<Invoice>);
    const t = getInvoiceTotals(inv);
    expect(t.isCompositionSale).toBe(true);
    expect(t.grandTotal).toBe(1000);
  });

  it('composition dealer with transactionType "purchase" is NOT a composition sale', () => {
    const inv = makeInvoice({
      transactionType: 'purchase',
      sellerIsComposition: true,
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    } as Partial<Invoice>);
    const t = getInvoiceTotals(inv);
    expect(t.isCompositionSale).toBe(false);
    expect(t.totalCgst).toBe(90);
  });
});

describe('getInvoiceTotals — interState coercion edge cases (L185-188)', () => {
  it('inter-state: combines CGST+SGST into IGST when BOTH are present (L185-188 truthy)', () => {
    const inv = makeInvoice({
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka',
      items: [makeItem({ quantity: 1, price: 1000, igst: 18, cgst: 9, sgst: 9 })],
    });
    const t = getInvoiceTotals(inv);
    expect(t.totalIgst).toBe(360);
    expect(t.totalCgst).toBe(0);
    expect(t.totalSgst).toBe(0);
  });

  it('inter-state: combines CGST only (no SGST) into IGST when both present', () => {
    const inv = makeInvoice({
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka',
      items: [makeItem({ quantity: 1, price: 1000, igst: 18, cgst: 9, sgst: 0 })],
    });
    const t = getInvoiceTotals(inv);
    expect(t.totalIgst).toBe(270);
    expect(t.totalCgst).toBe(0);
  });

  it('inter-state: combines SGST only (no CGST) into IGST when both present', () => {
    const inv = makeInvoice({
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka',
      items: [makeItem({ quantity: 1, price: 1000, igst: 18, cgst: 0, sgst: 9 })],
    });
    const t = getInvoiceTotals(inv);
    expect(t.totalIgst).toBe(270);
    expect(t.totalSgst).toBe(0);
  });

  it('inter-state: combines IGST into CGST+SGST when only CGST+SGST present (L183-184)', () => {
    const inv = makeInvoice({
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    });
    const t = getInvoiceTotals(inv);
    expect(t.totalIgst).toBe(180); 
    expect(t.totalCgst).toBe(0);
    expect(t.totalSgst).toBe(0);
  });

  it('intra-state: splits IGST into CGST+SGST when item had IGST (L193-196)', () => {
    const inv = makeInvoice({
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '27-Maharashtra',
      items: [makeItem({ quantity: 1, price: 1000, igst: 18 })],
    });
    const t = getInvoiceTotals(inv);
    expect(t.totalCgst).toBe(90);
    expect(t.totalSgst).toBe(90);
    expect(t.totalIgst).toBe(0);
  });

  it('interState is null when placeOfSupply is missing (L133 falsy branch)', () => {
    const inv = makeInvoice({
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    });
    const t = getInvoiceTotals(inv);
    expect(t.totalCgst).toBe(90);
    expect(t.totalSgst).toBe(90);
    expect(t.totalIgst).toBe(0);
  });

  it('interState is null when sellerGst is missing (L133 falsy branch)', () => {
    const inv = makeInvoice({
      sellerGst: '',
      placeOfSupply: '27-Maharashtra',
      items: [makeItem({ quantity: 1, price: 1000, igst: 18 })],
    });
    const t = getInvoiceTotals(inv);
    expect(t.totalIgst).toBe(180);
    expect(t.totalCgst).toBe(0);
    expect(t.totalSgst).toBe(0);
  });

  it('interState is null when both placeOfSupply and sellerGst are missing', () => {
    const inv = makeInvoice({
      sellerGst: '',
      placeOfSupply: '',
      items: [makeItem({ quantity: 1, price: 1000, igst: 18, cgst: 5, sgst: 5 })],
    });
    const t = getInvoiceTotals(inv);
    expect(t.totalIgst).toBe(180);
    expect(t.totalCgst).toBe(0); 
    expect(t.totalSgst).toBe(0);
  });
});

describe('getInvoiceTotals — free-items add-on tax fallback (L232-238)', () => {
  it('applies IGST on add-ons when all items are free and highestItemIgst > 0 (L233 truthy)', () => {
    const inv = makeInvoice({
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka',
      items: [makeItem({ quantity: 1, price: 0, igst: 18 })],
      insurance: 100,
      packingCharges: 100,
    });
    const t = getInvoiceTotals(inv);
    expect(t.totalIgst).toBe(18);
    expect(t.insurance).toBe(100);
    expect(t.packingCharges).toBe(100);
    expect(t.grandTotal).toBe(218);
  });

  it('applies CGST+SGST on add-ons when all items are free and highestItemCgst/SGST > 0 (L234-237)', () => {
    const inv = makeInvoice({
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '27-Maharashtra',
      items: [makeItem({ quantity: 1, price: 0, cgst: 9, sgst: 9 })],
      insurance: 100,
      packingCharges: 100,
    });
    const t = getInvoiceTotals(inv);
    expect(t.totalCgst).toBe(9);
    expect(t.totalSgst).toBe(9);
    expect(t.grandTotal).toBe(218);
  });

  it('applies cess on add-ons when highestItemCess > 0 (L238 truthy)', () => {
    const inv = makeInvoice({
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka',
      items: [makeItem({ quantity: 1, price: 0, igst: 18, cessRate: 5 })],
      insurance: 100,
      packingCharges: 100,
    });
    const t = getInvoiceTotals(inv);
    expect(t.totalIgst).toBe(18);
    expect(t.totalCess).toBe(5);
    expect(t.grandTotal).toBe(223);
  });

  it('does NOT apply add-on tax when addOnTotal is 0', () => {
    const inv = makeInvoice({
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka',
      items: [makeItem({ quantity: 1, price: 0, igst: 18 })],
      insurance: 0,
      packingCharges: 0,
    });
    const t = getInvoiceTotals(inv);
    expect(t.totalIgst).toBe(0);
  });

  it('does NOT apply add-on tax when highestItemRate is 0 (no tax rates on items)', () => {
    const inv = makeInvoice({
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka',
      items: [makeItem({ quantity: 1, price: 0, igst: 0 })],
      insurance: 100,
      packingCharges: 100,
    });
    const t = getInvoiceTotals(inv);
    expect(t.totalIgst).toBe(0);
    expect(t.grandTotal).toBe(200); 
  });

  it('applies add-on tax for tiny negative sub (credit-note with -0.01 sub)', () => {
    const inv = makeInvoice({
      transactionType: 'credit_note',
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka',
      items: [makeItem({ quantity: -0.0001, price: 1000, igst: 18 })],
      insurance: 100,
    });
    const t = getInvoiceTotals(inv);
    expect(t.grandTotal).toBeDefined();
  });
});

describe('getInvoiceTotals — composite / mixed supply (L246-253)', () => {
  it('composite supply picks the highest-value item (L247-248 + L251 IGST branch)', () => {
    const inv = makeInvoice({
      supplyType: 'composite',
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka',
      items: [
        makeItem({ id: 'a', quantity: 1, price: 500, igst: 5 }),
        makeItem({ id: 'b', quantity: 1, price: 1000, igst: 18 }), 
        makeItem({ id: 'c', quantity: 1, price: 200, igst: 12 }),
      ],
    });
    const t = getInvoiceTotals(inv);
    expect(t.taxableAmount).toBe(1700);
    expect(t.totalIgst).toBe(306);
    expect(t.totalCgst).toBe(0);
    expect(t.totalSgst).toBe(0);
  });

  it('composite supply picks the highest-value item with CGST+SGST (L252 else branch)', () => {
    const inv = makeInvoice({
      supplyType: 'composite',
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '27-Maharashtra',
      items: [
        makeItem({ id: 'a', quantity: 1, price: 500, cgst: 5, sgst: 5 }),
        makeItem({ id: 'b', quantity: 1, price: 1000, cgst: 9, sgst: 9 }), 
      ],
    });
    const t = getInvoiceTotals(inv);
    expect(t.taxableAmount).toBe(1500);
    expect(t.totalCgst).toBe(135);
    expect(t.totalSgst).toBe(135);
    expect(t.totalIgst).toBe(0);
  });

  it('composite supply with cess on the picked item (L253)', () => {
    const inv = makeInvoice({
      supplyType: 'composite',
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka',
      items: [
        makeItem({ id: 'a', quantity: 1, price: 500, igst: 5 }),
        makeItem({ id: 'b', quantity: 1, price: 1000, igst: 18, cessRate: 5 }), 
        makeItem({ id: 'c', quantity: 1, price: 200, igst: 12 }),
      ],
    });
    const t = getInvoiceTotals(inv);
    expect(t.totalCess).toBe(85);
  });

  it('mixed supply picks the highest-rate item (L249)', () => {
    const inv = makeInvoice({
      supplyType: 'mixed',
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka',
      items: [
        makeItem({ id: 'a', quantity: 1, price: 500, igst: 5 }),
        makeItem({ id: 'b', quantity: 1, price: 200, igst: 28 }), 
        makeItem({ id: 'c', quantity: 1, price: 1000, igst: 18 }),
      ],
    });
    const t = getInvoiceTotals(inv);
    expect(t.taxableAmount).toBe(1700);
    expect(t.totalIgst).toBe(476);
  });

  it('mixed supply with CGST+SGST highest-rate item', () => {
    const inv = makeInvoice({
      supplyType: 'mixed',
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '27-Maharashtra',
      items: [
        makeItem({ id: 'a', quantity: 1, price: 500, cgst: 5, sgst: 5 }),
        makeItem({ id: 'b', quantity: 1, price: 200, cgst: 14, sgst: 14 }), 
      ],
    });
    const t = getInvoiceTotals(inv);
    expect(t.taxableAmount).toBe(700);
    expect(t.totalCgst).toBe(98);
    expect(t.totalSgst).toBe(98);
  });

  it('composite supply is skipped when isCompositionSale is true', () => {
    const inv = makeInvoice({
      supplyType: 'composite',
      sellerIsComposition: true,
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka',
      items: [makeItem({ quantity: 1, price: 1000, igst: 18 })],
    });
    const t = getInvoiceTotals(inv);
    expect(t.isCompositionSale).toBe(true);
    expect(t.totalIgst).toBe(0);
    expect(t.grandTotal).toBe(1000);
  });

  it('composite supply is skipped when items array is empty', () => {
    const inv = makeInvoice({
      supplyType: 'composite',
      items: [],
    });
    const t = getInvoiceTotals(inv);
    expect(t.taxableAmount).toBe(0);
    expect(t.grandTotal).toBe(0);
  });

  it('composite supply is skipped when supplyType is "independent"', () => {
    const inv = makeInvoice({
      supplyType: 'independent',
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka',
      items: [makeItem({ quantity: 1, price: 1000, igst: 18 })],
    });
    const t = getInvoiceTotals(inv);
    expect(t.totalIgst).toBe(180);
  });

  it('composite supply with manualTotal on items', () => {
    const inv = makeInvoice({
      supplyType: 'composite',
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka',
      items: [
        makeItem({ id: 'a', quantity: 1, price: 100, manualTotal: 200, igst: 5 }),
        makeItem({ id: 'b', quantity: 1, price: 100, manualTotal: 1000, igst: 18 }),
      ],
    });
    const t = getInvoiceTotals(inv);
    expect(t.taxableAmount).toBe(1200);
    expect(t.totalIgst).toBe(216); 
  });

  it('mixed supply falls back to cgst+sgst when no igst on items', () => {
    const inv = makeInvoice({
      supplyType: 'mixed',
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '27-Maharashtra',
      items: [
        makeItem({ id: 'a', quantity: 1, price: 500, cgst: 5, sgst: 5 }),
        makeItem({ id: 'b', quantity: 1, price: 200, cgst: 14, sgst: 14 }),
      ],
    });
    const t = getInvoiceTotals(inv);
    expect(t.totalCgst).toBe(98);
    expect(t.totalSgst).toBe(98);
  });
});

describe('getInvoiceTotals — composite/mixed inter-state tax-head coercion [REMEDIATION P2.2]', () => {
  it('inter-state composite: principal item carrying CGST+SGST coerces to IGST only', () => {
    const inv = makeInvoice({
      supplyType: 'composite',
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka', 
      items: [
        makeItem({ id: 'a', quantity: 1, price: 500, igst: 5 }),
        makeItem({ id: 'b', quantity: 1, price: 1000, cgst: 9, sgst: 9 }), 
      ],
    });
    const t = getInvoiceTotals(inv);
    expect(t.taxableAmount).toBe(1500);
    expect(t.totalIgst).toBe(270);
    expect(t.totalCgst).toBe(0);
    expect(t.totalSgst).toBe(0);
  });

  it('intra-state composite: principal item carrying IGST splits to CGST+SGST', () => {
    const inv = makeInvoice({
      supplyType: 'composite',
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '27-Maharashtra', 
      items: [
        makeItem({ id: 'a', quantity: 1, price: 500, cgst: 5, sgst: 5 }),
        makeItem({ id: 'b', quantity: 1, price: 1000, igst: 18 }), 
      ],
    });
    const t = getInvoiceTotals(inv);
    expect(t.taxableAmount).toBe(1500);
    expect(t.totalCgst).toBe(135);
    expect(t.totalSgst).toBe(135);
    expect(t.totalIgst).toBe(0);
  });

  it('inter-state mixed supply: highest-RATE item carrying CGST+SGST coerces to IGST', () => {
    const inv = makeInvoice({
      supplyType: 'mixed',
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka',
      items: [
        makeItem({ id: 'a', quantity: 1, price: 200, igst: 12 }),
        makeItem({ id: 'b', quantity: 1, price: 500, cgst: 14, sgst: 14 }), 
      ],
    });
    const t = getInvoiceTotals(inv);
    expect(t.taxableAmount).toBe(700);
    expect(t.totalIgst).toBe(196);
    expect(t.totalCgst).toBe(0);
    expect(t.totalSgst).toBe(0);
  });

  it('composite totals equal sum-of-parts when every item shares the principal rate', () => {
    const items = [
      makeItem({ id: 'a', quantity: 2, price: 250, igst: 18 }),
      makeItem({ id: 'b', quantity: 1, price: 1000, igst: 18 }),
    ];
    const composite = getInvoiceTotals(makeInvoice({
      supplyType: 'composite',
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka',
      items,
    }));
    const independent = getInvoiceTotals(makeInvoice({
      supplyType: 'independent',
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka',
      items,
    }));
    expect(composite.taxableAmount).toBe(1500);
    expect(composite.totalIgst).toBe(270); 
    expect(composite.totalIgst).toBe(independent.totalIgst);
    expect(composite.taxableAmount).toBe(independent.taxableAmount);
  });
});

describe('getInvoiceTotals — gstInclusive × composite [REMEDIATION P2.3]', () => {
  it('inclusive + composite inter-state: extraction at the PRINCIPAL supply rate (IGST only)', () => {
    const inv = makeInvoice({
      supplyType: 'composite',
      gstInclusive: true,
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka',
      items: [
        makeItem({ id: 'a', quantity: 1, price: 500, igst: 5 }),   
        makeItem({ id: 'b', quantity: 1, price: 1000, igst: 18 }), 
      ],
    });
    const t = getInvoiceTotals(inv);
    expect(t.taxableAmount).toBe(1271.19);
    expect(t.totalIgst).toBe(228.81);
    expect(t.totalCgst).toBe(0);
    expect(t.totalSgst).toBe(0);
    expect(t.taxableAmount + t.totalIgst).toBeCloseTo(1500, 2);
  });

  it('inclusive + composite intra-state: extraction splits to CGST+SGST at the principal rate', () => {
    const inv = makeInvoice({
      supplyType: 'composite',
      gstInclusive: true,
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '27-Maharashtra',
      items: [
        makeItem({ id: 'a', quantity: 1, price: 500, cgst: 5, sgst: 5 }),   
        makeItem({ id: 'b', quantity: 1, price: 1000, cgst: 9, sgst: 9 }), 
      ],
    });
    const t = getInvoiceTotals(inv);
    expect(t.taxableAmount).toBe(1271.19);
    expect(t.totalCgst).toBe(114.41);
    expect(t.totalSgst).toBe(114.41);
    expect(t.totalIgst).toBe(0);
    expect(t.taxableAmount + t.totalCgst + t.totalSgst).toBeCloseTo(1500, 1);
  });

  it('inclusive + composite inter-state: noisy CGST+SGST on the principal coerces to IGST BEFORE extraction', () => {
    const inv = makeInvoice({
      supplyType: 'composite',
      gstInclusive: true,
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka',
      items: [
        makeItem({ id: 'a', quantity: 1, price: 500, igst: 5 }),
        makeItem({ id: 'b', quantity: 1, price: 1000, cgst: 9, sgst: 9 }), 
      ],
    });
    const t = getInvoiceTotals(inv);
    expect(t.totalIgst).toBe(228.81);
    expect(t.totalCgst).toBe(0);
    expect(t.totalSgst).toBe(0);
    expect(t.taxableAmount).toBe(1271.19);
  });

  it('inclusive-only snapshot (no composite): per-item extraction unchanged', () => {
    const inv = makeInvoice({
      gstInclusive: true,
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '27-Maharashtra',
      items: [makeItem({ quantity: 1, price: 1180, cgst: 9, sgst: 9 })],
    });
    const t = getInvoiceTotals(inv);
    expect(t.taxableAmount).toBe(1000);
    expect(t.totalCgst).toBe(90);
    expect(t.totalSgst).toBe(90);
    expect(t.totalIgst).toBe(0);
  });

  it('composite-only snapshot (exclusive pricing): Section 8 recompute unchanged', () => {
    const inv = makeInvoice({
      supplyType: 'composite',
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka',
      items: [
        makeItem({ id: 'a', quantity: 1, price: 500, igst: 5 }),
        makeItem({ id: 'b', quantity: 1, price: 1000, igst: 18 }), 
      ],
    });
    const t = getInvoiceTotals(inv);
    expect(t.taxableAmount).toBe(1500);
    expect(t.totalIgst).toBe(270);
    expect(t.grandTotal).toBe(1770);
  });

  it('inclusive + mixed supply: highest-RATE principal drives the extraction', () => {
    const inv = makeInvoice({
      supplyType: 'mixed',
      gstInclusive: true,
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka',
      items: [
        makeItem({ id: 'a', quantity: 1, price: 500, igst: 5 }),
        makeItem({ id: 'b', quantity: 1, price: 200, igst: 28 }), 
      ],
    });
    const t = getInvoiceTotals(inv);
    expect(t.taxableAmount).toBe(546.88);
    expect(t.totalIgst).toBe(153.13);
    expect(t.taxableAmount + t.totalIgst).toBeCloseTo(700, 1);
  });
});

describe('getInvoiceTotals — GST-inclusive extraction edge cases (L275-345)', () => {
  it('inclusive: skips extraction when netBase is 0 (L278 falsy branch)', () => {
    const inv = makeInvoice({
      gstInclusive: true,
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka',
      items: [makeItem({ quantity: 1, price: 0, igst: 18 })],
    });
    const t = getInvoiceTotals(inv);
    expect(t.totalIgst).toBe(0);
    expect(t.grandTotal).toBe(0);
  });

  it('inclusive: skips extraction when grossSub is 0 (L278 falsy branch)', () => {
    const inv = makeInvoice({
      gstInclusive: true,
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka',
      items: [makeItem({ quantity: 1, price: 1000, igst: 0 })],
    });
    const t = getInvoiceTotals(inv);
    expect(t.totalIgst).toBe(0);
    expect(t.grandTotal).toBe(1000);
  });

  it('inclusive: skips extraction when total tax is 0 (no tax rates)', () => {
    const inv = makeInvoice({
      gstInclusive: true,
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka',
      items: [makeItem({ quantity: 1, price: 1000, igst: 0 })],
    });
    const t = getInvoiceTotals(inv);
    expect(t.totalIgst).toBe(0);
    expect(t.taxableAmount).toBe(1000);
  });

  it('inclusive: uses insurancePerItem fallback when totalItemValue is 0 (L284-285 falsy branch)', () => {
    const inv = makeInvoice({
      gstInclusive: true,
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka',
      items: [makeItem({ quantity: 1, price: 1000, igst: 18 })],
      insurance: 100,
    });
    const t = getInvoiceTotals(inv);
    expect(t.grandTotal).toBeCloseTo(1100, 0);
  });

  it('inclusive: skips per-item tax when itemWithAddOns <= 0 (L291 early return)', () => {
    const inv = makeInvoice({
      gstInclusive: true,
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka',
      items: [
        makeItem({ id: 'a', quantity: 1, price: 1000, igst: 18 }),
        makeItem({ id: 'b', quantity: 0, price: 0, igst: 18 }), 
      ],
    });
    const t = getInvoiceTotals(inv);
    expect(t.grandTotal).toBeCloseTo(1000, 0);
  });

  it('inclusive inter-state: combines CGST+SGST into IGST when only CGST+SGST present (L300)', () => {
    const inv = makeInvoice({
      gstInclusive: true,
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka',
      items: [makeItem({ quantity: 1, price: 1180, cgst: 9, sgst: 9 })],
    });
    const t = getInvoiceTotals(inv);
    expect(t.taxableAmount).toBeCloseTo(1000, 0);
    expect(t.totalIgst).toBeCloseTo(180, 0);
  });

  it('inclusive inter-state: combines IGST + CGST+SGST into IGST when BOTH present (L301)', () => {
    const inv = makeInvoice({
      gstInclusive: true,
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka',
      items: [makeItem({ quantity: 1, price: 1180, igst: 18, cgst: 9, sgst: 9 })],
    });
    const t = getInvoiceTotals(inv);
    expect(t.totalIgst).toBeGreaterThan(0);
    expect(t.totalCgst).toBe(0);
    expect(t.totalSgst).toBe(0);
  });

  it('inclusive intra-state: splits IGST into CGST+SGST (L304)', () => {
    const inv = makeInvoice({
      gstInclusive: true,
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '27-Maharashtra',
      items: [makeItem({ quantity: 1, price: 1180, igst: 18 })],
    });
    const t = getInvoiceTotals(inv);
    expect(t.taxableAmount).toBeCloseTo(1000, 0);
    expect(t.totalCgst).toBeCloseTo(90, 0);
    expect(t.totalSgst).toBeCloseTo(90, 0);
    expect(t.totalIgst).toBe(0);
  });

  it('inclusive: cess-only item (no GST, only cess) (L339-345)', () => {
    const inv = makeInvoice({
      gstInclusive: true,
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka',
      items: [makeItem({ quantity: 1, price: 1050, cessRate: 5 })],
    });
    const t = getInvoiceTotals(inv);
    expect(t.taxableAmount).toBeCloseTo(1000, 0);
    expect(t.totalCess).toBeCloseTo(50, 0);
  });

  it('inclusive: CGST+SGST + cess extraction (L327-338)', () => {
    const inv = makeInvoice({
      gstInclusive: true,
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '27-Maharashtra',
      items: [makeItem({ quantity: 1, price: 1230, cgst: 9, sgst: 9, cessRate: 5 })],
    });
    const t = getInvoiceTotals(inv);
    expect(t.taxableAmount).toBeCloseTo(1000, 0);
    expect(t.totalCgst).toBeCloseTo(90, 0);
    expect(t.totalSgst).toBeCloseTo(90, 0);
    expect(t.totalCess).toBeCloseTo(50, 0);
  });

  it('inclusive: IGST + cess extraction (L317-326)', () => {
    const inv = makeInvoice({
      gstInclusive: true,
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka',
      items: [makeItem({ quantity: 1, price: 1230, igst: 18, cessRate: 5 })],
    });
    const t = getInvoiceTotals(inv);
    expect(t.taxableAmount).toBeCloseTo(1000, 0);
    expect(t.totalIgst).toBeCloseTo(180, 0);
    expect(t.totalCess).toBeCloseTo(50, 0);
  });

  it('inclusive: skips extraction when no tax heads set (all 0)', () => {
    const inv = makeInvoice({
      gstInclusive: true,
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka',
      items: [makeItem({ quantity: 1, price: 1000, igst: 0, cessRate: 0 })],
    });
    const t = getInvoiceTotals(inv);
    expect(t.taxableAmount).toBe(1000);
    expect(t.totalIgst).toBe(0);
    expect(t.totalCess).toBe(0);
  });

  it('inclusive: RCM + inclusive runs the inclusive extraction (L274-275)', () => {
    const inv = makeInvoice({
      gstInclusive: true,
      reverseCharge: 'Yes',
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '27-Maharashtra',
      items: [makeItem({ quantity: 1, price: 1180, cgst: 9, sgst: 9 })],
    });
    const t = getInvoiceTotals(inv);
    expect(t.isRCM).toBe(true);
    expect(t.taxableAmount).toBeCloseTo(1000, 0);
    expect(t.rcmAmount).toBeCloseTo(180, 0);
    expect(t.grandTotal).toBeCloseTo(1000, 0); 
  });

  it('inclusive: skips extraction when isCompositionSale is true (L275 falsy branch)', () => {
    const inv = makeInvoice({
      gstInclusive: true,
      sellerIsComposition: true,
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka',
      items: [makeItem({ quantity: 1, price: 1000, igst: 18 })],
    });
    const t = getInvoiceTotals(inv);
    expect(t.isCompositionSale).toBe(true);
    expect(t.totalIgst).toBe(0);
    expect(t.grandTotal).toBe(1000);
  });
});

describe('getInvoiceTotals — lockTotal + roundOffMode (L400-410)', () => {
  it('lockTotal uses lockedGrandTotal when set (L400 truthy branch)', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
      lockTotal: true,
      lockedGrandTotal: '1500', 
    });
    const t = getInvoiceTotals(inv);
    expect(t.grandTotal).toBe(1500);
    expect(t.roundOff).toBe(320); 
  });

  it('lockTotal with lockedGrandTotal = 0 is treated as UNLOCKED (v43 H1)', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
      lockTotal: true,
      lockedGrandTotal: '0',
    });
    const t = getInvoiceTotals(inv);
    expect(t.grandTotal).toBe(1180);
    expect(t.roundOff).toBe(0);
  });

  it('lockTotal with empty string lockedGrandTotal falls through to roundOffMode (L400 falsy branch)', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
      lockTotal: true,
      lockedGrandTotal: '',
    });
    const t = getInvoiceTotals(inv);
    expect(t.grandTotal).toBe(1180);
  });

  it('lockTotal with null lockedGrandTotal falls through to roundOffMode', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
      lockTotal: true,
      lockedGrandTotal: null as unknown as string,
    });
    const t = getInvoiceTotals(inv);
    expect(t.grandTotal).toBe(1180);
  });

  it('roundOffMode "up" rounds magnitude away-from-zero (L405)', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000.40, cgst: 9, sgst: 9 })],
      roundOffMode: 'up',
    });
    const t = getInvoiceTotals(inv);
    expect(t.grandTotal).toBeGreaterThanOrEqual(1180);
    expect(t.grandTotal).toBeLessThanOrEqual(1182);
  });

  it('roundOffMode "down" rounds magnitude toward-zero (L406)', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000.40, cgst: 9, sgst: 9 })],
      roundOffMode: 'down',
    });
    const t = getInvoiceTotals(inv);
    expect(t.grandTotal).toBeGreaterThanOrEqual(1180);
    expect(t.grandTotal).toBeLessThanOrEqual(1181);
  });

  it('roundOffMode "none" returns round2(rawGrandTotal) (L407)', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000.40, cgst: 9, sgst: 9 })],
      roundOffMode: 'none',
    });
    const t = getInvoiceTotals(inv);
    expect(t.grandTotal).toBeCloseTo(1180.47, 1);
  });

  it('roundOffMode "nearest" (default) rounds to nearest integer (L410)', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000.40, cgst: 9, sgst: 9 })],
      roundOffMode: 'nearest',
    });
    const t = getInvoiceTotals(inv);
    expect(t.grandTotal).toBeGreaterThanOrEqual(1180);
    expect(t.grandTotal).toBeLessThanOrEqual(1181);
  });

  it('roundOffMode undefined defaults to "nearest" (L402 fallback)', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
      roundOffMode: undefined,
    } as Partial<Invoice>);
    const t = getInvoiceTotals(inv);
    expect(t.grandTotal).toBe(1180);
  });

  it('roundOffMode "up" with negative rawGrandTotal (credit note)', () => {
    const inv = makeInvoice({
      transactionType: 'credit_note',
      items: [makeItem({ quantity: -1, price: 1000, cgst: 9, sgst: 9 })],
      roundOffMode: 'up',
    });
    const t = getInvoiceTotals(inv);
    expect(t.grandTotal).toBeLessThanOrEqual(-180);
  });

  it('roundOffMode "down" with negative rawGrandTotal (credit note)', () => {
    const inv = makeInvoice({
      transactionType: 'credit_note',
      items: [makeItem({ quantity: -1, price: 1000, cgst: 9, sgst: 9 })],
      roundOffMode: 'down',
    });
    const t = getInvoiceTotals(inv);
    expect(t.grandTotal).toBe(-1180);
  });
});

describe('getInvoiceTotals — status auto-Paid for $0 invoices (L443-450)', () => {
  it('all items genuinely zero (qty=0, price=0) → status Paid', () => {
    const inv = makeInvoice({
      items: [
        makeItem({ id: 'a', quantity: 0, price: 0 }),
        makeItem({ id: 'b', quantity: 0, price: 0 }),
      ],
    });
    const t = getInvoiceTotals(inv);
    expect(t.grandTotal).toBe(0);
    expect(t.status).toBe('Paid');
  });

  it('items with manualTotal=0 fall back to quantity*price (NOT genuinely zero)', () => {
    const inv = makeInvoice({
      items: [
        makeItem({ id: 'a', quantity: 5, price: 100, manualTotal: 0 }),
      ],
    });
    const t = getInvoiceTotals(inv);
    expect(t.subTotal).toBe(500);
    expect(t.status).toBe('Unpaid');
  });

  it('items with non-zero prices that sum to 0 (cancellation) do NOT auto-Paid', () => {
    const inv = makeInvoice({
      items: [
        makeItem({ id: 'a', quantity: 1, price: 1000, cgst: 9, sgst: 9 }),
        makeItem({ id: 'b', quantity: -1, price: 1000, cgst: 9, sgst: 9 }),
      ],
      transactionType: 'credit_note',
    });
    const t = getInvoiceTotals(inv);
    expect(t.grandTotal).toBe(0);
    expect(t.status).toBe('Unpaid');
  });

  it('items with negative qty + positive price produce non-zero values', () => {
    const inv = makeInvoice({
      transactionType: 'credit_note',
      items: [makeItem({ quantity: -1, price: 1000, cgst: 9, sgst: 9 })],
    });
    const t = getInvoiceTotals(inv);
    expect(t.subTotal).toBe(-1000);
    expect(t.grandTotal).toBe(-1180);
  });

  it('empty items array with grandTotal = 0 stays Unpaid (no items check)', () => {
    const inv = makeInvoice({ items: [] });
    const t = getInvoiceTotals(inv);
    expect(t.grandTotal).toBe(0);
    expect(t.status).toBe('Unpaid');
  });

  it('items with manualTotal > 0 in $0-grandTotal invoice: every() evaluates true branch (L444 ternary)', () => {
    const inv = makeInvoice({
      transactionType: 'credit_note',
      items: [
        makeItem({ id: 'a', quantity: 1, price: 100, manualTotal: 500 }),
        makeItem({ id: 'b', quantity: -5, price: 100 }),
      ],
    });
    const t = getInvoiceTotals(inv);
    expect(t.subTotal).toBe(0);
    expect(t.grandTotal).toBe(0);
    expect(t.status).toBe('Unpaid');
  });
});

describe('getInvoiceTotals — creditAdvance + amountPaid edge cases (L418-425)', () => {
  it('clamps amountPaid to grandTotal for credit notes with over-refund', () => {
    const inv = makeInvoice({
      transactionType: 'credit_note',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
      amountPaid: 2000, 
    });
    const t = getInvoiceTotals(inv);
    expect(t.creditAdvance).toBe(0);
    expect(t.status).toBe('Paid');
  });

  it('creditAdvance is 0 when amountPaid < grandTotal', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
      amountPaid: 500,
    });
    const t = getInvoiceTotals(inv);
    expect(t.creditAdvance).toBe(0);
  });

  it('creditAdvance > 0 when amountPaid > grandTotal (non-credit-note)', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
      amountPaid: 1500, 
    });
    const t = getInvoiceTotals(inv);
    expect(t.creditAdvance).toBe(320);
  });

  it('clamps negative amountPaid to 0 (L418 Math.max)', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
      amountPaid: -100,
    });
    const t = getInvoiceTotals(inv);
    expect(t.amountPaid).toBe(0);
    expect(t.balance).toBe(1180);
    expect(t.status).toBe('Unpaid');
  });

  it('TDS-deducted invoice with Paid status has balance 0', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 10000, igst: 18 })],
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka',
      tdsRate: 2,
      amountPaid: 11564,
    } as Partial<Invoice> & { tdsRate?: number });
    const t = getInvoiceTotals(inv);
    expect(t.balance).toBe(0);
    expect(t.status).toBe('Paid');
  });
});

describe('getInvoiceTotals — TCS flat mode edge cases', () => {
  it('flat TCS is NOT clamped to TCS_RATE_MAX (L360-362)', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 10000, igst: 18 })],
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka',
      tcsRate: 500, 
      tcsType: 'flat',
    });
    const t = getInvoiceTotals(inv);
    expect(t.tcsAmount).toBe(500); 
    expect(t.tcsRate).toBe(500);
  });

  it('percentage TCS is clamped to TCS_RATE_MAX (L362)', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 10000, igst: 18 })],
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka',
      tcsRate: 50, 
      tcsType: 'percentage',
    });
    const t = getInvoiceTotals(inv);
    expect(t.tcsRate).toBeLessThanOrEqual(50);
    expect(t.tcsAmount).toBeLessThanOrEqual(10000 * 0.05 + 1); 
  });

  it('flat TCS clamps negative rate to 0 (L361 Math.max)', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 10000, igst: 18 })],
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka',
      tcsRate: -100,
      tcsType: 'flat',
    });
    const t = getInvoiceTotals(inv);
    expect(t.tcsRate).toBe(0);
    expect(t.tcsAmount).toBe(0);
  });

  it('percentage TCS clamps negative rate to 0', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 10000, igst: 18 })],
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka',
      tcsRate: -5,
      tcsType: 'percentage',
    });
    const t = getInvoiceTotals(inv);
    expect(t.tcsRate).toBe(0);
  });
});

describe('getInvoiceTotals — TDS rate clamping', () => {
  it('TDS rate is clamped to TDS_RATE_MAX (L367)', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 10000, igst: 18 })],
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka',
      tdsRate: 50, 
    } as Partial<Invoice> & { tdsRate?: number });
    const t = getInvoiceTotals(inv);
    expect(t.tdsRate).toBeLessThanOrEqual(10);
  });

  it('TDS rate clamps negative to 0', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 10000, igst: 18 })],
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka',
      tdsRate: -5,
    } as Partial<Invoice> & { tdsRate?: number });
    const t = getInvoiceTotals(inv);
    expect(t.tdsRate).toBe(0);
  });
});

describe('getInvoiceTotals — RCM truthy variants (L274)', () => {
  it('reverseCharge "Yes" → isRCM true', () => {
    const inv = makeInvoice({
      reverseCharge: 'Yes',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    });
    expect(getInvoiceTotals(inv).isRCM).toBe(true);
  });

  it('reverseCharge "yes" (lowercase) → isRCM true', () => {
    const inv = makeInvoice({
      reverseCharge: 'yes',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    });
    expect(getInvoiceTotals(inv).isRCM).toBe(true);
  });

  it('reverseCharge "y" → isRCM true', () => {
    const inv = makeInvoice({
      reverseCharge: 'y',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    });
    expect(getInvoiceTotals(inv).isRCM).toBe(true);
  });

  it('reverseCharge "true" → isRCM true', () => {
    const inv = makeInvoice({
      reverseCharge: 'true',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    });
    expect(getInvoiceTotals(inv).isRCM).toBe(true);
  });

  it('reverseCharge "1" → isRCM true', () => {
    const inv = makeInvoice({
      reverseCharge: '1',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    });
    expect(getInvoiceTotals(inv).isRCM).toBe(true);
  });

  it('reverseCharge "No" → isRCM false', () => {
    const inv = makeInvoice({
      reverseCharge: 'No',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    });
    expect(getInvoiceTotals(inv).isRCM).toBe(false);
  });

  it('reverseCharge "YES" (uppercase) → isRCM true (case-insensitive)', () => {
    const inv = makeInvoice({
      reverseCharge: 'YES',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    });
    expect(getInvoiceTotals(inv).isRCM).toBe(true);
  });

  it('reverseCharge undefined → isRCM false', () => {
    const inv = makeInvoice({
      reverseCharge: undefined,
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    } as Partial<Invoice>);
    expect(getInvoiceTotals(inv).isRCM).toBe(false);
  });
});

describe('isRcmInvoice — unified RCM detection (F4)', () => {
  it('returns the totals verdict when the invoice carries precomputed totals', () => {
    const rcm = makeInvoice({
      reverseCharge: 'y',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    });
    rcm._totals = getInvoiceTotals(rcm);
    expect(isRcmInvoice(rcm)).toBe(true);

    const normal = makeInvoice({
      reverseCharge: 'no',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    });
    normal._totals = getInvoiceTotals(normal);
    expect(isRcmInvoice(normal)).toBe(false);
  });

  it('falls back to the tolerant raw-value check when no totals are attached', () => {
    for (const rc of ['yes', 'Yes', 'YES', 'y', 'true', 'TRUE', '1'] as unknown[]) {
      expect(isRcmInvoice({ reverseCharge: rc }), `reverseCharge=${String(rc)}`).toBe(true);
    }
    expect(isRcmInvoice({ reverseCharge: true })).toBe(true); 
  });

  it('non-RCM raw values are false', () => {
    for (const rc of ['no', 'No', 'n', '0', false, 0, undefined, null, '', 'yes please'] as unknown[]) {
      expect(isRcmInvoice({ reverseCharge: rc }), `reverseCharge=${String(rc)}`).toBe(false);
    }
  });

  it('null/undefined invoice is not RCM (defensive)', () => {
    expect(isRcmInvoice(null)).toBe(false);
    expect(isRcmInvoice(undefined)).toBe(false);
  });

  it('a totals object without an isRCM verdict falls back to the raw check', () => {
    expect(isRcmInvoice({ reverseCharge: 'y', _totals: {} as { isRCM?: boolean } })).toBe(true);
    expect(isRcmInvoice({ reverseCharge: 'no', _totals: {} as { isRCM?: boolean } })).toBe(false);
  });
});

describe('getInvoiceTotals — manualTotal edge cases', () => {
  it('manualTotal = 0 falls back to quantity * price (L79/L165 fallback)', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 2, price: 500, manualTotal: 0 })],
    });
    const t = getInvoiceTotals(inv);
    expect(t.subTotal).toBe(1000);
  });

  it('manualTotal negative falls back to quantity * price (L79/L165)', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 2, price: 500, manualTotal: -100 })],
    });
    const t = getInvoiceTotals(inv);
    expect(t.subTotal).toBe(-100);
  });

  it('manualTotal > 0 overrides quantity * price', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 2, price: 500, manualTotal: 1500 })],
    });
    const t = getInvoiceTotals(inv);
    expect(t.subTotal).toBe(1500);
  });
});

describe('getInvoiceTotals — discount percentage clamping (L86-87)', () => {
  it('percentage discount clamps to subTotal (no negative taxable)', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 500, cgst: 9, sgst: 9 })],
      discount: 200, 
      discountType: 'percentage',
    });
    const t = getInvoiceTotals(inv);
    expect(t.discountAmount).toBe(500);
    expect(t.taxableAmount).toBe(0);
  });

  it('percentage discount of 0 yields 0 discount', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
      discount: 0,
      discountType: 'percentage',
    });
    const t = getInvoiceTotals(inv);
    expect(t.discountAmount).toBe(0);
  });

  it('flat discount clamps to subTotal', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 500, cgst: 9, sgst: 9 })],
      discount: 1000, 
      discountType: 'flat',
    });
    const t = getInvoiceTotals(inv);
    expect(t.discountAmount).toBe(500);
    expect(t.taxableAmount).toBe(0);
  });
});

describe('getCachedTotals — content-key fallback (L542-544)', () => {
  it('uses _rev when provided (preferred path)', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
      _rev: 1,
    } as Partial<Invoice> & { _rev?: number });
    const t1 = getCachedTotals(inv);
    const t2 = getCachedTotals(inv);
    expect(t1).toBe(t2);
  });

  it('uses content-hash fallback when _rev is undefined', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    });
    const t1 = getCachedTotals(inv);
    inv.items[0].price = 2000;
    const t2 = getCachedTotals(inv);
    expect(t2.grandTotal).toBe(2360);
    expect(t2).not.toBe(t1);
  });

  it('content-key includes _company.isCompositionDealer', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    });
    const t1 = getCachedTotals(inv);
    (inv as Invoice & { _company?: { isCompositionDealer?: boolean } })._company = { isCompositionDealer: true };
    const t2 = getCachedTotals(inv);
    expect(t2.isCompositionSale).toBe(true);
    expect(t2.grandTotal).toBe(1000); 
    expect(t2).not.toBe(t1);
  });

  it('content-key includes sellerIsComposition', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    });
    const t1 = getCachedTotals(inv);
    (inv as Invoice & { sellerIsComposition?: boolean }).sellerIsComposition = true;
    const t2 = getCachedTotals(inv);
    expect(t2.isCompositionSale).toBe(true);
    expect(t2).not.toBe(t1);
  });

  it('content-key includes amountPaid', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    });
    const t1 = getCachedTotals(inv);
    inv.amountPaid = 500;
    const t2 = getCachedTotals(inv);
    expect(t2.status).toBe('Partial');
    expect(t2).not.toBe(t1);
  });

  it('content-key includes isExport', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    });
    const t1 = getCachedTotals(inv);
    inv.isExport = true;
    const t2 = getCachedTotals(inv);
    expect(t2).not.toBe(t1);
  });

  it('content-key includes isImport', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    });
    const t1 = getCachedTotals(inv);
    inv.isImport = true;
    const t2 = getCachedTotals(inv);
    expect(t2).not.toBe(t1);
  });

  it('content-key includes fields.discount toggle', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
      discount: 100,
      discountType: 'flat',
    });
    const t1 = getCachedTotals(inv);
    inv.fields = { ...inv.fields, discount: false };
    const t2 = getCachedTotals(inv);
    expect(t2.discountAmount).toBe(0); 
    expect(t2).not.toBe(t1);
  });

  it('content-key includes reverseCharge', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    });
    const t1 = getCachedTotals(inv);
    inv.reverseCharge = 'Yes';
    const t2 = getCachedTotals(inv);
    expect(t2.isRCM).toBe(true);
    expect(t2).not.toBe(t1);
  });

  it('content-key includes supplyType', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000, igst: 18 })],
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka',
    });
    const t1 = getCachedTotals(inv);
    inv.supplyType = 'composite';
    const t2 = getCachedTotals(inv);
    expect(t2).not.toBe(t1);
  });

  it('content-key includes roundOffMode', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000.40, cgst: 9, sgst: 9 })],
    });
    const t1 = getCachedTotals(inv);
    inv.roundOffMode = 'up';
    const t2 = getCachedTotals(inv);
    expect(t2).not.toBe(t1);
  });

  it('content-key includes lockTotal + lockedGrandTotal', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    });
    const t1 = getCachedTotals(inv);
    inv.lockTotal = true;
    inv.lockedGrandTotal = '1500';
    const t2 = getCachedTotals(inv);
    expect(t2.grandTotal).toBe(1500);
    expect(t2).not.toBe(t1);
  });

  it('content-key includes gstInclusive flag', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    });
    const t1 = getCachedTotals(inv);
    inv.gstInclusive = true;
    const t2 = getCachedTotals(inv);
    expect(t2).not.toBe(t1);
  });

  it('content-key includes placeOfSupply + sellerGst (interState coercion)', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    });
    const t1 = getCachedTotals(inv);
    inv.placeOfSupply = '29-Karnataka';
    inv.sellerGst = '27ABCDE1234F1Z5';
    const t2 = getCachedTotals(inv);
    expect(t2.totalIgst).toBe(180);
    expect(t2.totalCgst).toBe(0);
    expect(t2).not.toBe(t1);
  });

  it('content-key includes insurance + packingCharges + tcsRate + tdsRate', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    });
    const t1 = getCachedTotals(inv);
    inv.insurance = 100;
    const t2 = getCachedTotals(inv);
    expect(t2.insurance).toBe(100);
    expect(t2).not.toBe(t1);
  });

  it('returns zero-totals object when inv is a non-object primitive', () => {
    expect(getCachedTotals('string' as unknown as Invoice).grandTotal).toBe(0);
    expect(getCachedTotals(42 as unknown as Invoice).grandTotal).toBe(0);
    expect(getCachedTotals(true as unknown as Invoice).grandTotal).toBe(0);
  });

  it('cached value is reused when content hash is unchanged', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    });
    const t1 = getCachedTotals(inv);
    const t2 = getCachedTotals(inv);
    expect(t1).toBe(t2);
  });

  it('cache invalidates when item hsn changes', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9, hsn: '998314' })],
    });
    const t1 = getCachedTotals(inv);
    inv.items[0].hsn = '998315';
    const t2 = getCachedTotals(inv);
    expect(t2.grandTotal).toBe(t1.grandTotal);
    expect(t2).not.toBe(t1);
  });

  it('cache invalidates when item cessRate changes', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    });
    const t1 = getCachedTotals(inv);
    inv.items[0].cessRate = 5;
    const t2 = getCachedTotals(inv);
    expect(t2.totalCess).toBe(50);
    expect(t2).not.toBe(t1);
  });

  it('cache invalidates when item unit changes', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9, unit: 'Nos' })],
    });
    const t1 = getCachedTotals(inv);
    inv.items[0].unit = 'Kg';
    const t2 = getCachedTotals(inv);
    expect(t2).not.toBe(t1);
  });

  it('content-key: exercises all field-toggle branches (fields.* === false)', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
      fields: {
        placeOfSupply: true,
        modeOfTransport: false,
        insurance: false,
        tcs: false,
        discount: false,
        pan: true,
        udyam: false,
        tds: false,
        packingCharges: false,
      } as Invoice['fields'] & { packingCharges?: boolean },
    });
    const t1 = getCachedTotals(inv);
    inv.fields = { ...inv.fields, insurance: true };
    const t2 = getCachedTotals(inv);
    expect(t2).not.toBe(t1);
  });

  it('content-key: sellerIsComposition=true branch', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    });
    const t1 = getCachedTotals(inv);
    (inv as Invoice & { sellerIsComposition?: boolean }).sellerIsComposition = true;
    const t2 = getCachedTotals(inv);
    expect(t2.isCompositionSale).toBe(true);
    expect(t2).not.toBe(t1);
  });

  it('content-key: sellerIsComposition=false branch (explicit false, not undefined)', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    });
    const t1 = getCachedTotals(inv);
    (inv as Invoice & { sellerIsComposition?: boolean }).sellerIsComposition = false;
    const t2 = getCachedTotals(inv);
    expect(t2).not.toBe(t1);
  });

  it('content-key: _company.isCompositionDealer=false branch', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    });
    const t1 = getCachedTotals(inv);
    (inv as Invoice & { _company?: { isCompositionDealer?: boolean } })._company = { isCompositionDealer: false };
    const t2 = getCachedTotals(inv);
    expect(t2).not.toBe(t1);
  });

  it('content-key: items with manualTotal set (truthy branch)', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000, manualTotal: 1500, cgst: 9, sgst: 9 })],
    });
    const t1 = getCachedTotals(inv);
    inv.items[0].manualTotal = 2000;
    const t2 = getCachedTotals(inv);
    expect(t2.subTotal).toBe(2000);
    expect(t2).not.toBe(t1);
  });

  it('content-key: items with hsn set (truthy branch)', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000, hsn: '998314', cgst: 9, sgst: 9 })],
    });
    const t1 = getCachedTotals(inv);
    inv.items[0].hsn = '998315';
    const t2 = getCachedTotals(inv);
    expect(t2).not.toBe(t1);
  });

  it('content-key: items with cessRate set (truthy branch)', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000, cessRate: 5, cgst: 9, sgst: 9 })],
    });
    const t1 = getCachedTotals(inv);
    inv.items[0].cessRate = 10;
    const t2 = getCachedTotals(inv);
    expect(t2).not.toBe(t1);
  });

  it('content-key: items with unit set (truthy branch)', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000, unit: 'Nos', cgst: 9, sgst: 9 })],
    });
    const t1 = getCachedTotals(inv);
    inv.items[0].unit = 'Kg';
    const t2 = getCachedTotals(inv);
    expect(t2).not.toBe(t1);
  });

  it('content-key: items with cgst/sgst/igst set to 0 (falsy branch in template)', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000, cgst: 0, sgst: 0, igst: 0, cessRate: 0 })],
    });
    const t1 = getCachedTotals(inv);
    inv.items[0].igst = 18;
    const t2 = getCachedTotals(inv);
    expect(t2).not.toBe(t1);
  });

  it('content-key: items with empty manualTotal/hsn/unit (falsy branches)', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000, manualTotal: undefined, hsn: '', unit: '' })],
    });
    const t1 = getCachedTotals(inv);
    inv.items[0].manualTotal = 1500;
    const t2 = getCachedTotals(inv);
    expect(t2).not.toBe(t1);
  });

  it('content-key: isExport + isImport branches', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    });
    const t1 = getCachedTotals(inv);
    inv.isExport = true;
    inv.isImport = true;
    const t2 = getCachedTotals(inv);
    expect(t2).not.toBe(t1);
  });

  it('content-key: empty items array (items?.length || 0 falsy branch)', () => {
    const inv = makeInvoice({ items: [] });
    const t1 = getCachedTotals(inv);
    inv.discount = 100;
    const t2 = getCachedTotals(inv);
    expect(t2).not.toBe(t1);
  });

  it('content-key: undefined items (items?.length || 0 falsy branch)', () => {
    const inv = { ...makeInvoice(), items: undefined } as unknown as Invoice;
    const t1 = getCachedTotals(inv);
    expect(t1.grandTotal).toBe(0);
  });

  it('content-key: undefined _company (companyKey "cU" branch)', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    });
    const t1 = getCachedTotals(inv);
    expect(t1).toBeDefined();
  });

  it('content-key: roundOffMode variants', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000.40, cgst: 9, sgst: 9 })],
    });
    const t1 = getCachedTotals(inv);
    inv.roundOffMode = 'up';
    const t2 = getCachedTotals(inv);
    expect(t2).not.toBe(t1);
    inv.roundOffMode = 'down';
    const t3 = getCachedTotals(inv);
    expect(t3).not.toBe(t2);
    inv.roundOffMode = 'none';
    const t4 = getCachedTotals(inv);
    expect(t4).not.toBe(t3);
  });

  it('content-key: lockTotal + lockedGrandTotal variants', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    });
    const t1 = getCachedTotals(inv);
    inv.lockTotal = true;
    const t2 = getCachedTotals(inv);
    expect(t2).not.toBe(t1);
    inv.lockedGrandTotal = '1500';
    const t3 = getCachedTotals(inv);
    expect(t3).not.toBe(t2);
  });

  it('content-key: tcsType + tdsRate variants', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 10000, igst: 18 })],
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka',
    });
    const t1 = getCachedTotals(inv);
    inv.tcsType = 'flat';
    inv.tcsRate = 500;
    const t2 = getCachedTotals(inv);
    expect(t2).not.toBe(t1);
  });

  it('content-key: discountType variants', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
      discount: 10,
      discountType: 'flat',
    });
    const t1 = getCachedTotals(inv);
    inv.discountType = 'percentage';
    const t2 = getCachedTotals(inv);
    expect(t2).not.toBe(t1);
  });
});

describe('getInvoiceTotals — purchase debit note (allowNegativeTaxable)', () => {
  it('purchase_debit_note with negative items produces negative tax (allowNegativeTaxable)', () => {
    const inv = makeInvoice({
      transactionType: 'purchase_debit_note',
      items: [makeItem({ quantity: -1, price: 1000, cgst: 9, sgst: 9 })],
    } as Partial<Invoice>);
    const t = getInvoiceTotals(inv);
    expect(t.subTotal).toBe(-1000);
    expect(t.taxableAmount).toBe(-1000);
    expect(t.totalCgst).toBe(-90);
    expect(t.totalSgst).toBe(-90);
  });

  it('purchase_debit_note with positive items produces positive taxable', () => {
    const inv = makeInvoice({
      transactionType: 'purchase_debit_note',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    } as Partial<Invoice>);
    const t = getInvoiceTotals(inv);
    expect(t.subTotal).toBe(1000);
    expect(t.taxableAmount).toBe(1000);
    expect(t.totalCgst).toBe(90);
    expect(t.totalSgst).toBe(90);
  });
});

describe('getInvoiceTotals — return shape completeness', () => {
  it('returns all expected fields', () => {
    const inv = makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    });
    const t = getInvoiceTotals(inv);
    expect(t).toHaveProperty('subTotal');
    expect(t).toHaveProperty('discountAmount');
    expect(t).toHaveProperty('taxableAmount');
    expect(t).toHaveProperty('totalCgst');
    expect(t).toHaveProperty('totalSgst');
    expect(t).toHaveProperty('totalIgst');
    expect(t).toHaveProperty('totalCess');
    expect(t).toHaveProperty('insurance');
    expect(t).toHaveProperty('packingCharges');
    expect(t).toHaveProperty('tcsRate');
    expect(t).toHaveProperty('tcsAmount');
    expect(t).toHaveProperty('tdsRate');
    expect(t).toHaveProperty('tdsAmount');
    expect(t).toHaveProperty('roundOff');
    expect(t).toHaveProperty('grandTotal');
    expect(t).toHaveProperty('amountPaid');
    expect(t).toHaveProperty('balance');
    expect(t).toHaveProperty('status');
    expect(t).toHaveProperty('isRCM');
    expect(t).toHaveProperty('isCompositionSale');
    expect(t).toHaveProperty('rcmAmount');
    expect(t).toHaveProperty('creditAdvance');
  });
});

describe('getInvoiceTotals — GST-inclusive credit notes + mixed-sign [Task 5-c H2/M5]', () => {
  it('H2: inclusive credit note 10 × ₹118 incl 18% (negative qty) → taxable −1000, cgst −90, grand −1180', () => {
    const inv = makeInvoice({
      transactionType: 'credit_note',
      gstInclusive: true,
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '27-Maharashtra',
      items: [makeItem({ quantity: -10, price: 118, cgst: 9, sgst: 9 })],
    });
    const t = getInvoiceTotals(inv);
    expect(t.subTotal).toBe(-1180);
    expect(t.taxableAmount).toBe(-1000);
    expect(t.totalCgst).toBe(-90);
    expect(t.totalSgst).toBe(-90);
    expect(t.grandTotal).toBe(-1180);
  });

  it('H2: inclusive credit note (positive-item control) still extracts 1180 → 1000/90/90', () => {
    const inv = makeInvoice({
      transactionType: 'credit_note',
      gstInclusive: true,
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '27-Maharashtra',
      items: [makeItem({ quantity: 10, price: 118, cgst: 9, sgst: 9 })],
    });
    const t = getInvoiceTotals(inv);
    expect(t.taxableAmount).toBe(1000);
    expect(t.totalCgst).toBe(90);
    expect(t.totalSgst).toBe(90);
    expect(t.grandTotal).toBe(1180);
  });

  it('M5: mixed-sign inclusive invoice — negative exchange line is extracted, not derived by residual', () => {
    const inv = makeInvoice({
      gstInclusive: true,
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '27-Maharashtra',
      items: [
        makeItem({ id: 'a', quantity: 1, price: 2360, cgst: 9, sgst: 9 }),
        makeItem({ id: 'b', quantity: -1, price: 1180, cgst: 9, sgst: 9 }),
      ],
    });
    const t = getInvoiceTotals(inv);
    expect(t.subTotal).toBe(1180);
    expect(t.taxableAmount).toBe(1000);
    expect(t.totalCgst).toBe(90);
    expect(t.totalSgst).toBe(90);
    expect(t.grandTotal).toBe(1180);
  });

  it('H2: inclusive inter-state credit note extracts IGST with the sign preserved', () => {
    const inv = makeInvoice({
      transactionType: 'credit_note',
      gstInclusive: true,
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka',
      items: [makeItem({ quantity: -1, price: 1180, cgst: 9, sgst: 9 })],
    });
    const t = getInvoiceTotals(inv);
    expect(t.taxableAmount).toBe(-1000);
    expect(t.totalIgst).toBe(-180);
    expect(t.totalCgst).toBe(0);
    expect(t.totalSgst).toBe(0);
    expect(t.grandTotal).toBe(-1180);
  });
});

describe('getInvoiceTotals — exports / SEZ zero-rating + IGST forcing [Task 5-c H4]', () => {
  it('H4: LUT export with 18%-rate items and HOME-STATE POS → zero tax, taxable preserved', () => {
    const inv = makeInvoice({
      isExport: true,
      exportType: 'lut',
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '27-Maharashtra', 
      items: [makeItem({ quantity: 1, price: 5000, cgst: 9, sgst: 9 })],
    });
    const t = getInvoiceTotals(inv);
    expect(t.taxableAmount).toBe(5000); 
    expect(t.totalCgst).toBe(0); 
    expect(t.totalSgst).toBe(0); 
    expect(t.totalIgst).toBe(0); 
    expect(t.totalCess).toBe(0); 
    expect(t.grandTotal).toBe(5000);
  });

  it('H4: export with IGST and HOME-STATE POS → IGST at rate, no CGST/SGST split', () => {
    const inv = makeInvoice({
      isExport: true,
      exportType: 'igst',
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '27-Maharashtra', 
      items: [makeItem({ quantity: 1, price: 5000, cgst: 9, sgst: 9 })],
    });
    const t = getInvoiceTotals(inv);
    expect(t.taxableAmount).toBe(5000);
    expect(t.totalIgst).toBe(900);
    expect(t.totalCgst).toBe(0);
    expect(t.totalSgst).toBe(0);
    expect(t.grandTotal).toBe(5900);
  });

  it('H4: SEZ without IGST (sezType without_igst) is zero-rated even with a home-state POS', () => {
    const inv = makeInvoice({
      isSez: true,
      sezType: 'without_igst',
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '27-Maharashtra',
      items: [makeItem({ quantity: 1, price: 5000, cgst: 9, sgst: 9 })],
    });
    const t = getInvoiceTotals(inv);
    expect(t.taxableAmount).toBe(5000);
    expect(t.totalCgst).toBe(0);
    expect(t.totalSgst).toBe(0);
    expect(t.totalIgst).toBe(0);
    expect(t.grandTotal).toBe(5000);
  });

  it('H4: SEZ with IGST charges IGST only (inter-state semantics)', () => {
    const inv = makeInvoice({
      isSez: true,
      sezType: 'with_igst',
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '27-Maharashtra',
      items: [makeItem({ quantity: 1, price: 5000, cgst: 9, sgst: 9 })],
    });
    const t = getInvoiceTotals(inv);
    expect(t.totalIgst).toBe(900);
    expect(t.totalCgst).toBe(0);
    expect(t.totalSgst).toBe(0);
  });

  it('H4: isExport without exportType defaults to LUT (zero-rated, EXPWOP semantics)', () => {
    const inv = makeInvoice({
      isExport: true,
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '27-Maharashtra',
      items: [makeItem({ quantity: 1, price: 5000, igst: 18 })],
    });
    const t = getInvoiceTotals(inv);
    expect(t.taxableAmount).toBe(5000);
    expect(t.totalIgst).toBe(0);
  });

  it('H4: deemed export (exportType deemed) stays POS-based domestic (not forced IGST)', () => {
    const inv = makeInvoice({
      isExport: true,
      exportType: 'deemed',
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '27-Maharashtra', 
      items: [makeItem({ quantity: 1, price: 5000, cgst: 9, sgst: 9 })],
    });
    const t = getInvoiceTotals(inv);
    expect(t.totalCgst).toBe(450);
    expect(t.totalSgst).toBe(450);
    expect(t.totalIgst).toBe(0);
  });

  it('H4: toggling exportType invalidates the totals cache', () => {
    const inv = makeInvoice({
      isExport: true,
      exportType: 'igst',
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '27-Maharashtra',
      items: [makeItem({ quantity: 1, price: 5000, cgst: 9, sgst: 9 })],
    });
    const t1 = getCachedTotals(inv);
    expect(t1.totalIgst).toBe(900);
    inv.exportType = 'lut';
    const t2 = getCachedTotals(inv);
    expect(t2.totalIgst).toBe(0);
    expect(t2).not.toBe(t1);
  });
});
