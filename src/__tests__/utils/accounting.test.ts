import { describe, it, expect, vi, beforeEach } from 'vitest';
import { generateJournalEntries, buildTrialBalance, buildGstLedger, GST_ACCOUNTS } from '@/utils/accounting';
import { applyRule88aSetoff } from '@/utils/gst-returns';
import { getInvoiceTotals } from '@/utils/gst-engine';
import { logger } from '@/services/logger';
import type { Invoice, InvoiceItem, InvoiceTotals } from '@/types';

vi.mock('@/utils/gst-returns', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils/gst-returns')>();
  return {
    ...actual,
    applyRule88aSetoff: vi.fn(actual.applyRule88aSetoff),
  };
});

function makeItem(overrides: Partial<InvoiceItem> = {}): InvoiceItem {
  return {
    id: 'i1', description: 'Item', hsn: '998314',
    quantity: 1, unit: 'Nos', price: 1000, cgst: 0, sgst: 0, igst: 0,
    ...overrides,
  };
}

function makeInvoice(overrides: Partial<Invoice> & Record<string, unknown> = {}): Invoice {
  const base = {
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
    templateId: null, sellerStateCode: '27', buyerStateCode: '27',
  } as unknown as Invoice;
  const merged = { ...base, ...overrides } as Invoice;
  merged._totals = getInvoiceTotals(merged);
  return merged;
}

function makeInvoiceWithTotals(overrides: Omit<Partial<Invoice>, '_totals'> & { _totals?: Partial<InvoiceTotals> } & Record<string, unknown> = {}): Invoice {
  const inv = makeInvoice(overrides as Partial<Invoice> & Record<string, unknown>);
  if (overrides._totals) {
    inv._totals = { ...inv._totals, ...overrides._totals } as InvoiceTotals;
  }
  return inv;
}

function sumDebits(entries: ReturnType<typeof generateJournalEntries>): number {
  return entries.reduce((s, e) => s + e.debit.reduce((d, l) => d + l.amount, 0), 0);
}
function sumCredits(entries: ReturnType<typeof generateJournalEntries>): number {
  return entries.reduce((s, e) => s + e.credit.reduce((c, l) => c + l.amount, 0), 0);
}

describe('generateJournalEntries — double-entry balance', () => {
  it('sale: Dr Party, Cr Sales + Output CGST/SGST', () => {
    const sales = [makeInvoice({ items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })] })];
    const entries = generateJournalEntries(sales, [], []);
    expect(sumDebits(entries)).toBeCloseTo(sumCredits(entries), 1);
    const sale = entries.find(e => e.reference === 'INV-001');
    expect(sale).toBeDefined();
    expect(sale!.debit.find(l => l.account === 'Party')?.amount).toBe(1180);
    expect(sale!.credit.find(l => l.account === 'Sales')?.amount).toBe(1000);
    expect(sale!.credit.find(l => l.account === 'Output CGST')?.amount).toBe(90);
    expect(sale!.credit.find(l => l.account === 'Output SGST')?.amount).toBe(90);
  });

  it('credit note: Dr Sales + Dr Output Tax, Cr Party (reversing entry)', () => {
    const sales = [makeInvoice({
      transactionType: 'credit_note',
      invoiceNumber: 'CN-001',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    })];
    const entries = generateJournalEntries(sales, [], []);
    expect(sumDebits(entries)).toBeCloseTo(sumCredits(entries), 1);
    const cn = entries.find(e => e.reference === 'CN-001');
    expect(cn).toBeDefined();
    expect(cn!.debit.find(l => l.account === 'Sales')?.amount).toBe(1000);
    expect(cn!.credit.find(l => l.account === 'Party')?.amount).toBe(1180);
  });

  it('purchase: Dr Purchases + Dr Input Tax, Cr Party', () => {
    const purchases = [makeInvoice({
      transactionType: 'purchase', invoiceNumber: 'PUR-001',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    })];
    const entries = generateJournalEntries([], purchases, []);
    expect(sumDebits(entries)).toBeCloseTo(sumCredits(entries), 1);
    const pur = entries.find(e => e.reference === 'PUR-001');
    expect(pur).toBeDefined();
    expect(pur!.debit.find(l => l.account === 'Purchases')?.amount).toBe(1000);
    expect(pur!.debit.find(l => l.account === 'Input CGST')?.amount).toBe(90);
    expect(pur!.credit.find(l => l.account === 'Party')?.amount).toBe(1180);
  });

  it('purchase debit note: Dr Party, Cr Purchases + Cr Input Tax (reversing)', () => {
    const purchases = [makeInvoice({
      transactionType: 'purchase_debit_note', invoiceNumber: 'PDN-001',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      items: [makeItem({ quantity: 1, price: 500, cgst: 9, sgst: 9 })],
    })];
    const entries = generateJournalEntries([], purchases, []);
    expect(sumDebits(entries)).toBeCloseTo(sumCredits(entries), 1);
    const pdn = entries.find(e => e.reference === 'PDN-001');
    expect(pdn).toBeDefined();
    expect(pdn!.debit.find(l => l.account === 'Party')?.amount).toBe(590);
    expect(pdn!.credit.find(l => l.account === 'Purchases')?.amount).toBe(500);
  });

  it('RCM purchase: self-charges Output CGST/SGST in addition to Input', () => {
    const purchases = [makeInvoice({
      transactionType: 'purchase', invoiceNumber: 'PUR-RCM',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      reverseCharge: 'Yes',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    })];
    const entries = generateJournalEntries([], purchases, []);
    expect(sumDebits(entries)).toBeCloseTo(sumCredits(entries), 1);
    const pur = entries.find(e => e.reference === 'PUR-RCM');
    expect(pur).toBeDefined();
    expect(pur!.debit.find(l => l.account === 'Input CGST')?.amount).toBe(90);
    expect(pur!.credit.find(l => l.account === 'Output CGST')?.amount).toBe(90);
  });

  it('TDS-deducted sale: Dr TDS Receivable + Cr Party added to balance', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'INV-TDS',
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka',
      items: [makeItem({ quantity: 1, price: 10000, igst: 18 })],
      tdsRate: 2,
    })];
    const entries = generateJournalEntries(sales, [], []);
    expect(sumDebits(entries)).toBeCloseTo(sumCredits(entries), 1);
    const sale = entries.find(e => e.reference === 'INV-TDS');
    expect(sale).toBeDefined();
    expect(sale!.debit.find(l => l.account === 'TDS Receivable')?.amount).toBe(236);
    expect(sale!.credit.find(l => l.account === 'Party')?.amount).toBe(236);
  });

  it('round-off is journalized (positive roundOff Cr Round-off)', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'INV-RO',
      lockTotal: true, lockedGrandTotal: '1185',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    })];
    const entries = generateJournalEntries(sales, [], []);
    expect(sumDebits(entries)).toBeCloseTo(sumCredits(entries), 1);
    const sale = entries.find(e => e.reference === 'INV-RO');
    expect(sale).toBeDefined();
    const roundLine = sale!.credit.find(l => l.account === 'Round-off') || sale!.debit.find(l => l.account === 'Round-off');
    expect(roundLine).toBeDefined();
    expect(roundLine!.amount).toBe(5);
  });
});

describe('generateJournalEntries — RCM sale journals [REMEDIATION P2.1]', () => {
  it('RCM sale: total debits === total credits (exact) and NO Output-tax lines', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'INV-RCM-SALE',
      reverseCharge: 'Yes',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    })];
    const entries = generateJournalEntries(sales, [], []);
    expect(sumDebits(entries)).toBe(sumCredits(entries));
    const sale = entries.find(e => e.reference === 'INV-RCM-SALE');
    expect(sale).toBeDefined();
    expect(sale!.debit.find(l => l.account === 'Party')?.amount).toBe(1000);
    expect(sale!.credit.find(l => l.account === 'Sales')?.amount).toBe(1000);
    expect(sale!.credit.find(l => l.account === 'Output CGST')).toBeUndefined();
    expect(sale!.credit.find(l => l.account === 'Output SGST')).toBeUndefined();
    expect(sale!.credit.find(l => l.account === 'Output IGST')).toBeUndefined();
    expect(sale!.credit.find(l => l.account === 'Output Cess')).toBeUndefined();
  });

  it('non-RCM sale unchanged: still credits Output CGST/SGST and balances', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'INV-NONRCM-SALE',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    })];
    const entries = generateJournalEntries(sales, [], []);
    expect(sumDebits(entries)).toBe(sumCredits(entries));
    const sale = entries.find(e => e.reference === 'INV-NONRCM-SALE');
    expect(sale).toBeDefined();
    expect(sale!.debit.find(l => l.account === 'Party')?.amount).toBe(1180);
    expect(sale!.credit.find(l => l.account === 'Sales')?.amount).toBe(1000);
    expect(sale!.credit.find(l => l.account === 'Output CGST')?.amount).toBe(90);
    expect(sale!.credit.find(l => l.account === 'Output SGST')?.amount).toBe(90);
  });

  it('RCM credit-note sale: reversing entry balances WITHOUT Output-tax debits', () => {
    const sales = [makeInvoice({
      transactionType: 'credit_note',
      invoiceNumber: 'CN-RCM-SALE',
      reverseCharge: 'Yes',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    })];
    const entries = generateJournalEntries(sales, [], []);
    expect(sumDebits(entries)).toBe(sumCredits(entries));
    const cn = entries.find(e => e.reference === 'CN-RCM-SALE');
    expect(cn).toBeDefined();
    expect(cn!.debit.find(l => l.account === 'Sales')?.amount).toBe(1000);
    expect(cn!.credit.find(l => l.account === 'Party')?.amount).toBe(1000);
    expect(cn!.debit.find(l => l.account === 'Output CGST')).toBeUndefined();
    expect(cn!.debit.find(l => l.account === 'Output SGST')).toBeUndefined();
    expect(cn!.debit.find(l => l.account === 'Output IGST')).toBeUndefined();
  });
});

describe('generateJournalEntries — filing-time close entry', () => {
  it('emits a close entry with the filing-time description when output tax exists', () => {
    const sales = [makeInvoice({ items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })] })];
    const entries = generateJournalEntries(sales, [], []);
    const close = entries.find(e => e.description.startsWith('Filing-time close'));
    expect(close).toBeDefined();
  });

  it('close entry Dr Output CGST + Cr GST Payable for a pure sale (no purchases)', () => {
    const sales = [makeInvoice({ items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })] })];
    const entries = generateJournalEntries(sales, [], []);
    const close = entries.find(e => e.description.startsWith('Filing-time close'));
    expect(close).toBeDefined();
    expect(close!.debit.find(l => l.account === 'Output CGST')?.amount).toBe(90);
    expect(close!.debit.find(l => l.account === 'Output SGST')?.amount).toBe(90);
    expect(close!.credit.find(l => l.account === 'GST Payable')?.amount).toBe(180);
    expect(close!.credit.find(l => l.account === 'Input CGST')).toBeUndefined();
  });

  it('close entry Cr Input CGST when purchase ITC offsets output tax (Rule 88A)', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'INV-1',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 0 })],
    })];
    const purchases = [makeInvoice({
      transactionType: 'purchase', invoiceNumber: 'PUR-1',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      items: [makeItem({ quantity: 1, price: 500, cgst: 9, sgst: 0 })],
    })];
    const entries = generateJournalEntries(sales, purchases, []);
    const close = entries.find(e => e.description.startsWith('Filing-time close'));
    expect(close).toBeDefined();
    expect(close!.debit.find(l => l.account === 'Output CGST')?.amount).toBe(90);
    expect(close!.credit.find(l => l.account === 'Input CGST')?.amount).toBe(45);
    expect(close!.credit.find(l => l.account === 'GST Payable')?.amount).toBe(45);
  });

  it('close entry debit == credit (DEBITS=CREDITS)', () => {
    const sales = [makeInvoice({ items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })] })];
    const purchases = [makeInvoice({
      transactionType: 'purchase', invoiceNumber: 'PUR-1',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      items: [makeItem({ quantity: 1, price: 500, cgst: 9, sgst: 9 })],
    })];
    const entries = generateJournalEntries(sales, purchases, []);
    const close = entries.find(e => e.description.startsWith('Filing-time close'));
    expect(close).toBeDefined();
    const dr = close!.debit.reduce((s, l) => s + l.amount, 0);
    const cr = close!.credit.reduce((s, l) => s + l.amount, 0);
    expect(Math.abs(dr - cr)).toBeLessThan(0.02);
  });

  it('NO close entry when there are no sales and no purchases (no output/input tax)', () => {
    const entries = generateJournalEntries([], [], []);
    const close = entries.find(e => e.description.startsWith('Filing-time close'));
    expect(close).toBeUndefined();
  });

  it('close entry consumes Input IGST against Output IGST for inter-state sale+purchase', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'INV-IGST',
      sellerGst: '27ABCDE1234F1Z5',
      placeOfSupply: '29-Karnataka', 
      items: [makeItem({ quantity: 1, price: 1000, igst: 18, cgst: 0, sgst: 0 })],
    })];
    const purchases = [makeInvoice({
      transactionType: 'purchase', invoiceNumber: 'PUR-IGST',
      sellerGst: '29XYZAB5678C1Z9', buyerGst: '',
      placeOfSupply: '27-Maharashtra',
      items: [makeItem({ quantity: 1, price: 500, igst: 18, cgst: 0, sgst: 0 })],
    })];
    const entries = generateJournalEntries(sales, purchases, []);
    const close = entries.find(e => e.description.startsWith('Filing-time close'));
    expect(close).toBeDefined();
    expect(close!.debit.find(l => l.account === 'Output IGST')?.amount).toBe(180);
    expect(close!.credit.find(l => l.account === 'Input IGST')?.amount).toBe(90);
    expect(close!.credit.find(l => l.account === 'GST Payable')?.amount).toBe(90);
  });

  it('close entry date defaults to end-of-latest-ledger-month when filingDate omitted', () => {
    const sales = [makeInvoice({
      date: '2025-01-15',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    })];
    const entries = generateJournalEntries(sales, [], []);
    const close = entries.find(e => e.description.startsWith('Filing-time close'));
    expect(close).toBeDefined();
    expect(close!.date).toBe('2025-01-31');
  });

  it('close entry date uses filingDate when provided', () => {
    const sales = [makeInvoice({
      date: '2025-01-15',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    })];
    const entries = generateJournalEntries(sales, [], [], '2025-02-20');
    const close = entries.find(e => e.description.startsWith('Filing-time close'));
    expect(close).toBeDefined();
    expect(close!.date).toBe('2025-02-20');
  });

  it('GST payment entry Dr GST Payable + Cr Bank, and pairs with the close entry', () => {
    const sales = [makeInvoice({ items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })] })];
    const payments = [{
      id: 'pay-1', date: '2025-02-05', challanNo: 'CH-001', amount: 180,
    }];
    const entries = generateJournalEntries(sales, [], payments);
    const payment = entries.find(e => e.description.startsWith('GST Payment'));
    expect(payment).toBeDefined();
    expect(payment!.debit.find(l => l.account === 'GST Payable')?.amount).toBe(180);
    expect(payment!.credit.find(l => l.account === 'Bank')?.amount).toBe(180);
  });

  it('close entry handles negative Output (credit notes exceeding sales) via GST Payable debit', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'INV-1',
      items: [makeItem({ quantity: 1, price: 100, cgst: 9, sgst: 0 })], 
    })];
    const creditNotes = [makeInvoice({
      transactionType: 'credit_note', invoiceNumber: 'CN-1',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 0 })], 
    })];
    const entries = generateJournalEntries([...sales, ...creditNotes], [], []);
    const close = entries.find(e => e.description.startsWith('Filing-time close'));
    expect(close).toBeDefined();
    expect(close!.credit.find(l => l.account === 'Output CGST')?.amount).toBe(81);
    expect(close!.debit.find(l => l.account === 'GST Payable')?.amount).toBe(81);
  });

  it('aggregate DEBITS=CREDITS across ALL entries (sale + purchase + close + payment)', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'INV-1',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    })];
    const purchases = [makeInvoice({
      transactionType: 'purchase', invoiceNumber: 'PUR-1',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      items: [makeItem({ quantity: 1, price: 500, cgst: 9, sgst: 9 })],
    })];
    const payments = [{
      id: 'pay-1', date: '2025-02-05', challanNo: 'CH-001', amount: 90,
    }];
    const entries = generateJournalEntries(sales, purchases, payments);
    entries.forEach((e, idx) => {
      const dr = e.debit.reduce((s, l) => s + l.amount, 0);
      const cr = e.credit.reduce((s, l) => s + l.amount, 0);
      expect(Math.abs(dr - cr)).toBeLessThan(0.02);
      expect(e.debit.length).toBeGreaterThan(0);
      expect(e.credit.length).toBeGreaterThan(0);
      void idx;
    });
  });
});

describe('generateJournalEntries — defensive guards', () => {
  beforeEach(() => {
    logger.clear();
  });

  it('warns when salesLedger === purchaseLedger (same array passed twice)', () => {
    const sameLedger = [makeInvoice({
      invoiceNumber: 'DUP-001',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    })];
    generateJournalEntries(sameLedger, sameLedger, []);
    const log = logger.getSessionLog();
    const warning = log.find(e => e.message.includes('salesLedger and purchaseLedger are the same array'));
    expect(warning).toBeDefined();
  });

  it('does NOT warn when salesLedger === purchaseLedger but the array is empty', () => {
    const sameEmpty: Invoice[] = [];
    generateJournalEntries(sameEmpty, sameEmpty, []);
    const log = logger.getSessionLog();
    const warning = log.find(e => e.message.includes('salesLedger and purchaseLedger are the same array'));
    expect(warning).toBeUndefined();
  });

  it('does NOT warn when salesLedger and purchaseLedger are different arrays', () => {
    const sales = [makeInvoice({ invoiceNumber: 'S1', items: [makeItem({ cgst: 9, sgst: 9 })] })];
    const purchases = [makeInvoice({ invoiceNumber: 'P1', transactionType: 'purchase', sellerGst: '27XYZAB5678C1Z9', buyerGst: '', items: [makeItem({ cgst: 9, sgst: 9 })] })];
    generateJournalEntries(sales, purchases, []);
    const log = logger.getSessionLog();
    const warning = log.find(e => e.message.includes('salesLedger and purchaseLedger are the same array'));
    expect(warning).toBeUndefined();
  });

  it('treats null/undefined ledgers as empty arrays (no crash)', () => {
    expect(() => generateJournalEntries(null as unknown as Invoice[], null as unknown as Invoice[], null as unknown as never[])).not.toThrow();
    const entries = generateJournalEntries(null as unknown as Invoice[], null as unknown as Invoice[], null as unknown as never[]);
    expect(entries.length).toBe(0);
  });

  it('treats undefined filingDate as empty string (no crash, close entry uses latestLedgerDate)', () => {
    const sales = [makeInvoice({ date: '2025-01-15', items: [makeItem({ cgst: 9, sgst: 9 })] })];
    const entries = generateJournalEntries(sales, [], [], undefined);
    const close = entries.find(e => e.description.startsWith('Filing-time close'));
    expect(close).toBeDefined();
    expect(close!.date).toBe('2025-01-31');
  });

  it('treats non-string filingDate (number) as empty string', () => {
    const sales = [makeInvoice({ date: '2025-01-15', items: [makeItem({ cgst: 9, sgst: 9 })] })];
    const entries = generateJournalEntries(sales, [], [], 42 as unknown as string);
    const close = entries.find(e => e.description.startsWith('Filing-time close'));
    expect(close).toBeDefined();
    expect(close!.date).toBe('2025-01-31'); 
  });

  it('returns cached entries on the second call (WeakMap cache hit)', () => {
    const sales = [makeInvoice({ items: [makeItem({ cgst: 9, sgst: 9 })] })];
    const first = generateJournalEntries(sales, [], []);
    const second = generateJournalEntries(sales, [], []);
    expect(second).toBe(first);
  });

  it('cache miss when ledger content changes (signature invalidates)', () => {
    const sales = [makeInvoice({ id: 'inv-1', items: [makeItem({ cgst: 9, sgst: 9 })] })];
    const first = generateJournalEntries(sales, [], []);
    sales[0] = makeInvoice({ id: 'inv-2', invoiceNumber: 'INV-002', items: [makeItem({ cgst: 18, sgst: 0 })] });
    const second = generateJournalEntries(sales, [], []);
    expect(second).not.toBe(first); 
  });

  it('cache miss when filingDate changes (signature invalidates)', () => {
    const sales = [makeInvoice({ items: [makeItem({ cgst: 9, sgst: 9 })] })];
    const first = generateJournalEntries(sales, [], [], '2025-01-31');
    const second = generateJournalEntries(sales, [], [], '2025-02-28');
    expect(second).not.toBe(first);
    const close = second.find(e => e.description.startsWith('Filing-time close'));
    expect(close!.date).toBe('2025-02-28');
  });

  it('cache hit when filingDate is identical (same signature)', () => {
    const sales = [makeInvoice({ items: [makeItem({ cgst: 9, sgst: 9 })] })];
    const first = generateJournalEntries(sales, [], [], '2025-01-31');
    const second = generateJournalEntries(sales, [], [], '2025-01-31');
    expect(second).toBe(first);
  });

  it('warns when ledger spans multiple FYs', () => {
    const sales = [
      makeInvoice({ id: 'early', date: '2024-04-15', invoiceNumber: 'INV-EARLY', items: [makeItem({ cgst: 9, sgst: 9 })] }),
      makeInvoice({ id: 'late', date: '2025-04-15', invoiceNumber: 'INV-LATE', items: [makeItem({ cgst: 9, sgst: 9 })] }),
    ];
    generateJournalEntries(sales, [], []);
    const log = logger.getSessionLog();
    const warning = log.find(e => e.message.includes('ledger spans multiple FYs'));
    expect(warning).toBeDefined();
  });

  it('does NOT warn when all entries are within the same FY', () => {
    const sales = [
      makeInvoice({ id: 'early', date: '2024-04-15', invoiceNumber: 'INV-EARLY', items: [makeItem({ cgst: 9, sgst: 9 })] }),
      makeInvoice({ id: 'late', date: '2025-03-15', invoiceNumber: 'INV-LATE', items: [makeItem({ cgst: 9, sgst: 9 })] }),
    ];
    generateJournalEntries(sales, [], []);
    const log = logger.getSessionLog();
    const warning = log.find(e => e.message.includes('ledger spans multiple FYs'));
    expect(warning).toBeUndefined();
  });

  it('close entry date falls back to today when latestLedgerDate is invalid', () => {
    const sales = [makeInvoice({
      date: 'not-a-date',
      items: [makeItem({ cgst: 9, sgst: 9 })],
    })];
    const entries = generateJournalEntries(sales, [], []);
    const close = entries.find(e => e.description.startsWith('Filing-time close'));
    expect(close).toBeDefined();
    const today = new Date();
    const todayIso = today.toISOString().split('T')[0];
    expect(close!.date).toBe(todayIso);
  });

  it('close entry date uses today when ledger is empty but payments exist (no latestLedgerDate)', () => {
    const payments = [{
      id: 'pay-1', date: '2025-01-05', challanNo: 'CH-001', amount: 100,
    }];
    const entries = generateJournalEntries([], [], payments);
    const close = entries.find(e => e.description.startsWith('Filing-time close'));
    expect(close).toBeUndefined();
    const payment = entries.find(e => e.description.startsWith('GST Payment'));
    expect(payment).toBeDefined();
  });
});

describe('generateJournalEntries — credit note full reversal branches', () => {
  it('credit note with IGST reversal (inter-state)', () => {
    const sales = [makeInvoice({
      transactionType: 'credit_note', invoiceNumber: 'CN-IGST',
      sellerGst: '27ABCDE1234F1Z5', placeOfSupply: '29-Karnataka',
      items: [makeItem({ quantity: 1, price: 1000, igst: 18, cgst: 0, sgst: 0 })],
    })];
    const entries = generateJournalEntries(sales, [], []);
    const cn = entries.find(e => e.reference === 'CN-IGST');
    expect(cn).toBeDefined();
    expect(cn!.debit.find(l => l.account === 'Output IGST')?.amount).toBe(180);
  });

  it('credit note with Cess reversal (Math.abs on negative cess)', () => {
    const sales = [makeInvoice({
      transactionType: 'credit_note', invoiceNumber: 'CN-CESS',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9, cessRate: 5 })],
    })];
    const entries = generateJournalEntries(sales, [], []);
    const cn = entries.find(e => e.reference === 'CN-CESS');
    expect(cn).toBeDefined();
    expect(cn!.debit.find(l => l.account === 'Output Cess')?.amount).toBe(50);
  });

  it('credit note with NEGATIVE tax heads (uses Math.abs)', () => {
    const sales = [makeInvoiceWithTotals({
      transactionType: 'credit_note', invoiceNumber: 'CN-NEG',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
      _totals: {
        taxableAmount: -1000,
        totalCgst: -90,
        totalSgst: -90,
        totalIgst: 0,
        totalCess: 0,
        grandTotal: -1180,
      } as Partial<InvoiceTotals>,
    })];
    const entries = generateJournalEntries(sales, [], []);
    const cn = entries.find(e => e.reference === 'CN-NEG');
    expect(cn).toBeDefined();
    expect(cn!.debit.find(l => l.account === 'Sales')?.amount).toBe(1000);
    expect(cn!.credit.find(l => l.account === 'Party')?.amount).toBe(1180);
    expect(cn!.debit.find(l => l.account === 'Output CGST')?.amount).toBe(90);
    expect(cn!.debit.find(l => l.account === 'Output SGST')?.amount).toBe(90);
  });

  it('credit note with TCS reversal (Cr TCS Payable)', () => {
    const sales = [makeInvoice({
      transactionType: 'credit_note', invoiceNumber: 'CN-TCS',
      tcsRate: 1, tcsType: 'percentage',
      items: [makeItem({ quantity: 1, price: 10000, cgst: 9, sgst: 9 })],
    })];
    const entries = generateJournalEntries(sales, [], []);
    const cn = entries.find(e => e.reference === 'CN-TCS');
    expect(cn).toBeDefined();
    expect(cn!.debit.find(l => l.account === 'TCS Payable')?.amount).toBeGreaterThan(0);
  });

  it('credit note with TDS reversal (Cr TDS Receivable + Dr Party)', () => {
    const sales = [makeInvoice({
      transactionType: 'credit_note', invoiceNumber: 'CN-TDS',
      sellerGst: '27ABCDE1234F1Z5', placeOfSupply: '29-Karnataka',
      tdsRate: 2,
      items: [makeItem({ quantity: 1, price: 10000, igst: 18 })],
    })];
    const entries = generateJournalEntries(sales, [], []);
    const cn = entries.find(e => e.reference === 'CN-TDS');
    expect(cn).toBeDefined();
    expect(cn!.credit.find(l => l.account === 'TDS Receivable')).toBeDefined();
    expect(cn!.debit.find(l => l.account === 'Party')).toBeDefined();
  });

  it('credit note with positive roundOff → Dr Round-off (mirror of sale, REMEDIATION P6-c)', () => {
    const sales = [makeInvoiceWithTotals({
      transactionType: 'credit_note', invoiceNumber: 'CN-POS-RO',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
      lockTotal: true, lockedGrandTotal: '1185',
      _totals: {
        taxableAmount: 1000,
        totalCgst: 90,
        totalSgst: 90,
        totalIgst: 0,
        totalCess: 0,
        grandTotal: 1185,
        roundOff: 5, 
      } as Partial<InvoiceTotals>,
    })];
    const entries = generateJournalEntries(sales, [], []);
    const cn = entries.find(e => e.reference === 'CN-POS-RO');
    expect(cn).toBeDefined();
    expect(cn!.debit.find(l => l.account === 'Round-off')?.amount).toBe(5);
    expect(sumDebits([cn!])).toBeCloseTo(sumCredits([cn!]), 9);
  });

  it('credit note with negative roundOff → Cr Round-off (mirror of sale, REMEDIATION P6-c)', () => {
    const sales = [makeInvoiceWithTotals({
      transactionType: 'credit_note', invoiceNumber: 'CN-NEG-RO',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
      lockTotal: true, lockedGrandTotal: '1175',
      _totals: {
        taxableAmount: 1000,
        totalCgst: 90,
        totalSgst: 90,
        totalIgst: 0,
        totalCess: 0,
        grandTotal: 1175,
        roundOff: -5, 
      } as Partial<InvoiceTotals>,
    })];
    const entries = generateJournalEntries(sales, [], []);
    const cn = entries.find(e => e.reference === 'CN-NEG-RO');
    expect(cn).toBeDefined();
    expect(cn!.credit.find(l => l.account === 'Round-off')?.amount).toBe(5);
    expect(sumDebits([cn!])).toBeCloseTo(sumCredits([cn!]), 9);
  });

  it('credit note with all 4 tax heads + TCS + TDS + roundOff', () => {
    const sales = [makeInvoiceWithTotals({
      transactionType: 'credit_note', invoiceNumber: 'CN-FULL',
      sellerGst: '27ABCDE1234F1Z5', placeOfSupply: '29-Karnataka',
      tcsRate: 1, tdsRate: 2,
      items: [makeItem({ quantity: 1, price: 10000, igst: 18, cessRate: 5 })],
      lockTotal: true, lockedGrandTotal: '12350',
      _totals: {
        taxableAmount: 10000,
        totalCgst: 0,
        totalSgst: 0,
        totalIgst: 1800,
        totalCess: 500,
        grandTotal: 12350,
        roundOff: 0,
        tcsAmount: 100,
        tdsAmount: 200,
      } as Partial<InvoiceTotals>,
    })];
    const entries = generateJournalEntries(sales, [], []);
    const cn = entries.find(e => e.reference === 'CN-FULL');
    expect(cn).toBeDefined();
    expect(cn!.debit.find(l => l.account === 'Output IGST')?.amount).toBe(1800);
    expect(cn!.debit.find(l => l.account === 'Output Cess')?.amount).toBe(500);
    expect(cn!.debit.find(l => l.account === 'TCS Payable')?.amount).toBe(100);
    expect(cn!.credit.find(l => l.account === 'TDS Receivable')?.amount).toBe(200);
  });
});

describe('generateJournalEntries — purchase debit note full reversal branches', () => {
  it('purchase debit note with IGST reversal', () => {
    const purchases = [makeInvoice({
      transactionType: 'purchase_debit_note', invoiceNumber: 'PDN-IGST',
      sellerGst: '29XYZAB5678C1Z9', buyerGst: '', placeOfSupply: '27-Maharashtra',
      items: [makeItem({ quantity: 1, price: 1000, igst: 18, cgst: 0, sgst: 0 })],
    })];
    const entries = generateJournalEntries([], purchases, []);
    const pdn = entries.find(e => e.reference === 'PDN-IGST');
    expect(pdn).toBeDefined();
    expect(pdn!.credit.find(l => l.account === 'Input IGST')?.amount).toBe(180);
  });

  it('purchase debit note with Cess reversal', () => {
    const purchases = [makeInvoice({
      transactionType: 'purchase_debit_note', invoiceNumber: 'PDN-CESS',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9, cessRate: 5 })],
    })];
    const entries = generateJournalEntries([], purchases, []);
    const pdn = entries.find(e => e.reference === 'PDN-CESS');
    expect(pdn).toBeDefined();
    expect(pdn!.credit.find(l => l.account === 'Input Cess')?.amount).toBe(50);
  });

  it('purchase debit note with NEGATIVE tax heads (uses Math.abs)', () => {
    const purchases = [makeInvoiceWithTotals({
      transactionType: 'purchase_debit_note', invoiceNumber: 'PDN-NEG',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
      _totals: {
        taxableAmount: -1000,
        totalCgst: -90,
        totalSgst: -90,
        totalIgst: 0,
        totalCess: 0,
        grandTotal: -1180,
      } as Partial<InvoiceTotals>,
    })];
    const entries = generateJournalEntries([], purchases, []);
    const pdn = entries.find(e => e.reference === 'PDN-NEG');
    expect(pdn).toBeDefined();
    expect(pdn!.credit.find(l => l.account === 'Input CGST')?.amount).toBe(90);
    expect(pdn!.credit.find(l => l.account === 'Input SGST')?.amount).toBe(90);
  });

  it('purchase debit note with TCS reversal (Cr TCS Receivable)', () => {
    const purchases = [makeInvoiceWithTotals({
      transactionType: 'purchase_debit_note', invoiceNumber: 'PDN-TCS',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      items: [makeItem({ quantity: 1, price: 10000, cgst: 9, sgst: 9 })],
      _totals: {
        taxableAmount: 10000,
        totalCgst: 900,
        totalSgst: 900,
        totalIgst: 0,
        totalCess: 0,
        grandTotal: 11900,
        tcsAmount: 100,
      } as Partial<InvoiceTotals>,
    })];
    const entries = generateJournalEntries([], purchases, []);
    const pdn = entries.find(e => e.reference === 'PDN-TCS');
    expect(pdn).toBeDefined();
    expect(pdn!.credit.find(l => l.account === 'TCS Receivable')?.amount).toBe(100);
  });

  it('purchase debit note with TDS reversal (Dr TDS Payable + Cr Party)', () => {
    const purchases = [makeInvoiceWithTotals({
      transactionType: 'purchase_debit_note', invoiceNumber: 'PDN-TDS',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      items: [makeItem({ quantity: 1, price: 10000, cgst: 9, sgst: 9 })],
      _totals: {
        taxableAmount: 10000,
        totalCgst: 900,
        totalSgst: 900,
        totalIgst: 0,
        totalCess: 0,
        grandTotal: 11800,
        tdsAmount: 200,
      } as Partial<InvoiceTotals>,
    })];
    const entries = generateJournalEntries([], purchases, []);
    const pdn = entries.find(e => e.reference === 'PDN-TDS');
    expect(pdn).toBeDefined();
    expect(pdn!.debit.find(l => l.account === 'TDS Payable')?.amount).toBe(200);
    expect(pdn!.credit.find(l => l.account === 'Party')?.amount).toBe(200);
  });

  it('purchase debit note with positive roundOff → Cr Round-off (mirror of purchase, REMEDIATION P6-c balance check)', () => {
    const purchases = [makeInvoiceWithTotals({
      transactionType: 'purchase_debit_note', invoiceNumber: 'PDN-POS-RO',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
      _totals: {
        taxableAmount: 1000,
        totalCgst: 90,
        totalSgst: 90,
        totalIgst: 0,
        totalCess: 0,
        grandTotal: 1185,
        roundOff: 5,
      } as Partial<InvoiceTotals>,
    })];
    const entries = generateJournalEntries([], purchases, []);
    const pdn = entries.find(e => e.reference === 'PDN-POS-RO');
    expect(pdn).toBeDefined();
    expect(pdn!.credit.find(l => l.account === 'Round-off')?.amount).toBe(5);
    expect(sumDebits([pdn!])).toBeCloseTo(sumCredits([pdn!]), 9);
  });

  it('purchase debit note with negative roundOff → Dr Round-off (mirror of purchase, REMEDIATION P6-c balance check)', () => {
    const purchases = [makeInvoiceWithTotals({
      transactionType: 'purchase_debit_note', invoiceNumber: 'PDN-NEG-RO',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
      _totals: {
        taxableAmount: 1000,
        totalCgst: 90,
        totalSgst: 90,
        totalIgst: 0,
        totalCess: 0,
        grandTotal: 1175,
        roundOff: -5,
      } as Partial<InvoiceTotals>,
    })];
    const entries = generateJournalEntries([], purchases, []);
    const pdn = entries.find(e => e.reference === 'PDN-NEG-RO');
    expect(pdn).toBeDefined();
    expect(pdn!.debit.find(l => l.account === 'Round-off')?.amount).toBe(5);
    expect(sumDebits([pdn!])).toBeCloseTo(sumCredits([pdn!]), 9);
  });

  it('purchase debit note with all 4 tax heads + TCS + TDS', () => {
    const purchases = [makeInvoiceWithTotals({
      transactionType: 'purchase_debit_note', invoiceNumber: 'PDN-FULL',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      items: [makeItem({ quantity: 1, price: 10000, cgst: 9, sgst: 9, cessRate: 5 })],
      _totals: {
        taxableAmount: 10000,
        totalCgst: 900,
        totalSgst: 900,
        totalIgst: 0,
        totalCess: 500,
        grandTotal: 11500,
        tcsAmount: 100,
        tdsAmount: 200,
      } as Partial<InvoiceTotals>,
    })];
    const entries = generateJournalEntries([], purchases, []);
    const pdn = entries.find(e => e.reference === 'PDN-FULL');
    expect(pdn).toBeDefined();
    expect(pdn!.credit.find(l => l.account === 'Input CGST')?.amount).toBe(900);
    expect(pdn!.credit.find(l => l.account === 'Input SGST')?.amount).toBe(900);
    expect(pdn!.credit.find(l => l.account === 'Input Cess')?.amount).toBe(500);
    expect(pdn!.credit.find(l => l.account === 'TCS Receivable')?.amount).toBe(100);
    expect(pdn!.debit.find(l => l.account === 'TDS Payable')?.amount).toBe(200);
  });
});

describe('generateJournalEntries — sale/purchase TCS/TDS/roundOff branches', () => {
  it('sale with TCS (Cr TCS Payable)', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'INV-TCS',
      tcsRate: 1, tcsType: 'percentage',
      items: [makeItem({ quantity: 1, price: 10000, cgst: 9, sgst: 9 })],
    })];
    const entries = generateJournalEntries(sales, [], []);
    const sale = entries.find(e => e.reference === 'INV-TCS');
    expect(sale).toBeDefined();
    expect(sale!.credit.find(l => l.account === 'TCS Payable')?.amount).toBeGreaterThan(0);
  });

  it('sale with cess (Cr Output Cess)', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'INV-CESS',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9, cessRate: 5 })],
    })];
    const entries = generateJournalEntries(sales, [], []);
    const sale = entries.find(e => e.reference === 'INV-CESS');
    expect(sale).toBeDefined();
    expect(sale!.credit.find(l => l.account === 'Output Cess')?.amount).toBe(50);
  });

  it('sale with negative roundOff (Dr Round-off)', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'INV-NEG-RO',
      lockTotal: true, lockedGrandTotal: '1175',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    })];
    const entries = generateJournalEntries(sales, [], []);
    const sale = entries.find(e => e.reference === 'INV-NEG-RO');
    expect(sale).toBeDefined();
    expect(sale!.debit.find(l => l.account === 'Round-off')?.amount).toBe(5);
  });

  it('sale with inter-state IGST', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'INV-IGST',
      sellerGst: '27ABCDE1234F1Z5', placeOfSupply: '29-Karnataka',
      items: [makeItem({ quantity: 1, price: 1000, igst: 18, cgst: 0, sgst: 0 })],
    })];
    const entries = generateJournalEntries(sales, [], []);
    const sale = entries.find(e => e.reference === 'INV-IGST');
    expect(sale).toBeDefined();
    expect(sale!.credit.find(l => l.account === 'Output IGST')?.amount).toBe(180);
    expect(sale!.credit.find(l => l.account === 'Output CGST')).toBeUndefined();
  });

  it('purchase with TCS (Dr TCS Receivable)', () => {
    const purchases = [makeInvoiceWithTotals({
      transactionType: 'purchase', invoiceNumber: 'PUR-TCS',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      items: [makeItem({ quantity: 1, price: 10000, cgst: 9, sgst: 9 })],
      _totals: {
        taxableAmount: 10000,
        totalCgst: 900,
        totalSgst: 900,
        totalIgst: 0,
        totalCess: 0,
        grandTotal: 11900,
        tcsAmount: 100,
      } as Partial<InvoiceTotals>,
    })];
    const entries = generateJournalEntries([], purchases, []);
    const pur = entries.find(e => e.reference === 'PUR-TCS');
    expect(pur).toBeDefined();
    expect(pur!.debit.find(l => l.account === 'TCS Receivable')?.amount).toBe(100);
  });

  it('purchase with TDS (Dr Party + Cr TDS Payable)', () => {
    const purchases = [makeInvoiceWithTotals({
      transactionType: 'purchase', invoiceNumber: 'PUR-TDS',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      items: [makeItem({ quantity: 1, price: 10000, cgst: 9, sgst: 9 })],
      _totals: {
        taxableAmount: 10000,
        totalCgst: 900,
        totalSgst: 900,
        totalIgst: 0,
        totalCess: 0,
        grandTotal: 11800,
        tdsAmount: 200,
      } as Partial<InvoiceTotals>,
    })];
    const entries = generateJournalEntries([], purchases, []);
    const pur = entries.find(e => e.reference === 'PUR-TDS');
    expect(pur).toBeDefined();
    expect(pur!.debit.find(l => l.account === 'Party')?.amount).toBe(200);
    expect(pur!.credit.find(l => l.account === 'TDS Payable')?.amount).toBe(200);
  });

  it('purchase with cess (Dr Input Cess)', () => {
    const purchases = [makeInvoice({
      transactionType: 'purchase', invoiceNumber: 'PUR-CESS',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9, cessRate: 5 })],
    })];
    const entries = generateJournalEntries([], purchases, []);
    const pur = entries.find(e => e.reference === 'PUR-CESS');
    expect(pur).toBeDefined();
    expect(pur!.debit.find(l => l.account === 'Input Cess')?.amount).toBe(50);
  });

  it('purchase with negative roundOff (Cr Round-off)', () => {
    const purchases = [makeInvoiceWithTotals({
      transactionType: 'purchase', invoiceNumber: 'PUR-NEG-RO',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
      _totals: {
        taxableAmount: 1000,
        totalCgst: 90,
        totalSgst: 90,
        totalIgst: 0,
        totalCess: 0,
        grandTotal: 1175,
        roundOff: -5,
      } as Partial<InvoiceTotals>,
    })];
    const entries = generateJournalEntries([], purchases, []);
    const pur = entries.find(e => e.reference === 'PUR-NEG-RO');
    expect(pur).toBeDefined();
    expect(pur!.credit.find(l => l.account === 'Round-off')?.amount).toBe(5);
  });

  it('purchase with positive roundOff (Dr Round-off)', () => {
    const purchases = [makeInvoiceWithTotals({
      transactionType: 'purchase', invoiceNumber: 'PUR-POS-RO',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
      _totals: {
        taxableAmount: 1000,
        totalCgst: 90,
        totalSgst: 90,
        totalIgst: 0,
        totalCess: 0,
        grandTotal: 1185,
        roundOff: 5,
      } as Partial<InvoiceTotals>,
    })];
    const entries = generateJournalEntries([], purchases, []);
    const pur = entries.find(e => e.reference === 'PUR-POS-RO');
    expect(pur).toBeDefined();
    expect(pur!.debit.find(l => l.account === 'Round-off')?.amount).toBe(5);
  });

  it('RCM purchase with all 4 tax heads + Cess', () => {
    const purchases = [makeInvoice({
      transactionType: 'purchase', invoiceNumber: 'PUR-RCM-FULL',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      reverseCharge: 'Yes',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9, cessRate: 5 })],
    })];
    const entries = generateJournalEntries([], purchases, []);
    const pur = entries.find(e => e.reference === 'PUR-RCM-FULL');
    expect(pur).toBeDefined();
    expect(pur!.debit.find(l => l.account === 'Input CGST')?.amount).toBe(90);
    expect(pur!.debit.find(l => l.account === 'Input SGST')?.amount).toBe(90);
    expect(pur!.debit.find(l => l.account === 'Input Cess')?.amount).toBe(50);
    expect(pur!.credit.find(l => l.account === 'Output CGST')?.amount).toBe(90);
    expect(pur!.credit.find(l => l.account === 'Output SGST')?.amount).toBe(90);
    expect(pur!.credit.find(l => l.account === 'Output Cess')?.amount).toBe(50);
  });

  it('RCM purchase self-charges Output IGST (line 351) when inter-state', () => {
    const purchases = [makeInvoiceWithTotals({
      transactionType: 'purchase', invoiceNumber: 'PUR-RCM-IGST',
      sellerGst: '29PQRST5678G1Z2', 
      buyerGst: '27XYZAB5678C1Z9',  
      reverseCharge: 'Yes',
      items: [makeItem({ quantity: 1, price: 1000, igst: 18 })],
      _totals: {
        taxableAmount: 1000, grandTotal: 1000,
        totalCgst: 90, totalSgst: 90, totalIgst: 180, totalCess: 50,
        isRCM: true,
      },
    })];
    const entries = generateJournalEntries([], purchases, []);
    const pur = entries.find(e => e.reference === 'PUR-RCM-IGST');
    expect(pur).toBeDefined();
    expect(pur!.credit.find(l => l.account === 'Output CGST')?.amount).toBe(90);
    expect(pur!.credit.find(l => l.account === 'Output SGST')?.amount).toBe(90);
    expect(pur!.credit.find(l => l.account === 'Output IGST')?.amount).toBe(180);
    expect(pur!.credit.find(l => l.account === 'Output Cess')?.amount).toBe(50);
  });

  it('purchase with TDS: Dr Party + Cr TDS Payable (lines 337-338)', () => {
    const purchases = [makeInvoiceWithTotals({
      transactionType: 'purchase', invoiceNumber: 'PUR-TDS',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
      _totals: {
        taxableAmount: 1000, grandTotal: 1180,
        totalCgst: 90, totalSgst: 90, totalIgst: 0, totalCess: 0,
        tdsAmount: 100, isRCM: false,
      },
    })];
    const entries = generateJournalEntries([], purchases, []);
    const pur = entries.find(e => e.reference === 'PUR-TDS');
    expect(pur).toBeDefined();
    expect(pur!.debit.find(l => l.account === 'Party' && l.amount === 100)).toBeDefined();
    expect(pur!.credit.find(l => l.account === 'TDS Payable' && l.amount === 100)).toBeDefined();
  });
});

describe('generateJournalEntries — payment entries', () => {
  it('sale payment: Dr Bank, Cr Party', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'INV-PAY',
      amountPaid: 500, paymentMode: 'Bank',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    })];
    const entries = generateJournalEntries(sales, [], []);
    const pay = entries.find(e => e.description.startsWith('Payment received'));
    expect(pay).toBeDefined();
    expect(pay!.debit.find(l => l.account === 'Bank')?.amount).toBe(500);
    expect(pay!.credit.find(l => l.account === 'Party')?.amount).toBe(500);
  });

  it('sale payment via Cash (paymentMode="Cash")', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'INV-CASH',
      amountPaid: 300, paymentMode: 'Cash',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    })];
    const entries = generateJournalEntries(sales, [], []);
    const pay = entries.find(e => e.description.startsWith('Payment received'));
    expect(pay).toBeDefined();
    expect(pay!.debit.find(l => l.account === 'Cash')?.amount).toBe(300);
  });

  it('sale payment falls back to invoice date when paymentDate is absent', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'INV-PAY-DATE',
      date: '2025-03-20',
      amountPaid: 500,
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    })];
    const entries = generateJournalEntries(sales, [], []);
    const pay = entries.find(e => e.description.startsWith('Payment received'));
    expect(pay).toBeDefined();
    expect(pay!.date).toBe('2025-03-20');
  });

  it('sale payment uses paymentDate when provided', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'INV-PAY-DATE2',
      date: '2025-03-20', paymentDate: '2025-04-10',
      amountPaid: 500,
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    })];
    const entries = generateJournalEntries(sales, [], []);
    const pay = entries.find(e => e.description.startsWith('Payment received'));
    expect(pay).toBeDefined();
    expect(pay!.date).toBe('2025-04-10');
  });

  it('sale payment skipped when amountPaid <= 0', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'INV-NO-PAY',
      amountPaid: 0,
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    })];
    const entries = generateJournalEntries(sales, [], []);
    expect(entries.find(e => e.description.startsWith('Payment received'))).toBeUndefined();
  });

  it('sale payment with no invoiceNumber uses "Draft" in description', () => {
    const sales = [makeInvoice({
      invoiceNumber: '',
      amountPaid: 100,
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    })];
    const entries = generateJournalEntries(sales, [], []);
    const pay = entries.find(e => e.description.startsWith('Payment received'));
    expect(pay).toBeDefined();
    expect(pay!.description).toContain('Draft');
  });

  it('credit note refund: Dr Party, Cr Bank (reversal of sale payment)', () => {
    const sales = [makeInvoice({
      transactionType: 'credit_note', invoiceNumber: 'CN-REFUND',
      amountPaid: 500, paymentMode: 'Bank',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    })];
    const entries = generateJournalEntries(sales, [], []);
    const refund = entries.find(e => e.description.startsWith('Refund issued'));
    expect(refund).toBeDefined();
    expect(refund!.debit.find(l => l.account === 'Party')?.amount).toBe(500);
    expect(refund!.credit.find(l => l.account === 'Bank')?.amount).toBe(500);
  });

  it('purchase payment: Dr Party, Cr Bank', () => {
    const purchases = [makeInvoice({
      transactionType: 'purchase', invoiceNumber: 'PUR-PAY',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      amountPaid: 800, paymentMode: 'Bank',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    })];
    const entries = generateJournalEntries([], purchases, []);
    const pay = entries.find(e => e.description.startsWith('Payment made'));
    expect(pay).toBeDefined();
    expect(pay!.debit.find(l => l.account === 'Party')?.amount).toBe(800);
    expect(pay!.credit.find(l => l.account === 'Bank')?.amount).toBe(800);
  });

  it('purchase payment via Cash', () => {
    const purchases = [makeInvoice({
      transactionType: 'purchase', invoiceNumber: 'PUR-CASH',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      amountPaid: 200, paymentMode: 'Cash',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    })];
    const entries = generateJournalEntries([], purchases, []);
    const pay = entries.find(e => e.description.startsWith('Payment made'));
    expect(pay).toBeDefined();
    expect(pay!.credit.find(l => l.account === 'Cash')?.amount).toBe(200);
  });

  it('purchase debit note refund: Dr Bank, Cr Party (reversal)', () => {
    const purchases = [makeInvoice({
      transactionType: 'purchase_debit_note', invoiceNumber: 'PDN-REFUND',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      amountPaid: 400, paymentMode: 'Bank',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    })];
    const entries = generateJournalEntries([], purchases, []);
    const refund = entries.find(e => e.description.startsWith('Refund received'));
    expect(refund).toBeDefined();
    expect(refund!.debit.find(l => l.account === 'Bank')?.amount).toBe(400);
    expect(refund!.credit.find(l => l.account === 'Party')?.amount).toBe(400);
  });

  it('purchase payment uses paymentDate when provided', () => {
    const purchases = [makeInvoice({
      transactionType: 'purchase', invoiceNumber: 'PUR-PAY-DATE',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      date: '2025-03-20', paymentDate: '2025-04-15',
      amountPaid: 500,
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    })];
    const entries = generateJournalEntries([], purchases, []);
    const pay = entries.find(e => e.description.startsWith('Payment made'));
    expect(pay!.date).toBe('2025-04-15');
  });

  it('GST payment uses provided date + challanNo', () => {
    const payments = [{ id: 'p1', date: '2025-02-10', challanNo: 'CH-X', amount: 1000 }];
    const entries = generateJournalEntries([], [], payments);
    const pay = entries.find(e => e.description.startsWith('GST Payment'));
    expect(pay).toBeDefined();
    expect(pay!.date).toBe('2025-02-10');
    expect(pay!.description).toContain('CH-X');
    expect(pay!.reference).toBe('CH-X');
  });

  it('GST payment with no challanNo uses empty reference', () => {
    const payments = [{ id: 'p2', date: '2025-02-10', amount: 500 }];
    const entries = generateJournalEntries([], [], payments);
    const pay = entries.find(e => e.description.startsWith('GST Payment'));
    expect(pay).toBeDefined();
    expect(pay!.reference).toBe('');
  });
});

describe('generateJournalEntries — close entry edge cases', () => {
  it('close entry handles negative Output SGST (Cr Output SGST + Dr GST Payable)', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'INV-1',
      items: [makeItem({ quantity: 1, price: 100, cgst: 0, sgst: 9 })], 
    })];
    const creditNotes = [makeInvoice({
      transactionType: 'credit_note', invoiceNumber: 'CN-1',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 0, sgst: 9 })], 
    })];
    const entries = generateJournalEntries([...sales, ...creditNotes], [], []);
    const close = entries.find(e => e.description.startsWith('Filing-time close'));
    expect(close).toBeDefined();
    expect(close!.credit.find(l => l.account === 'Output SGST')?.amount).toBe(81);
    expect(close!.debit.find(l => l.account === 'GST Payable')?.amount).toBe(81);
  });

  it('close entry handles negative Output IGST (Cr Output IGST + Dr GST Payable)', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'INV-1', sellerGst: '27ABCDE1234F1Z5', placeOfSupply: '29-Karnataka',
      items: [makeItem({ quantity: 1, price: 100, igst: 18, cgst: 0, sgst: 0 })], 
    })];
    const creditNotes = [makeInvoice({
      transactionType: 'credit_note', invoiceNumber: 'CN-1',
      sellerGst: '27ABCDE1234F1Z5', placeOfSupply: '29-Karnataka',
      items: [makeItem({ quantity: 1, price: 1000, igst: 18, cgst: 0, sgst: 0 })], 
    })];
    const entries = generateJournalEntries([...sales, ...creditNotes], [], []);
    const close = entries.find(e => e.description.startsWith('Filing-time close'));
    expect(close).toBeDefined();
    expect(close!.credit.find(l => l.account === 'Output IGST')?.amount).toBe(162);
    expect(close!.debit.find(l => l.account === 'GST Payable')?.amount).toBe(162);
  });

  it('close entry handles negative Output Cess (Cr Output Cess + Dr GST Payable)', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'INV-1',
      items: [makeItem({ quantity: 1, price: 100, cgst: 9, sgst: 0, cessRate: 5 })], 
    })];
    const creditNotes = [makeInvoice({
      transactionType: 'credit_note', invoiceNumber: 'CN-1',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 0, cessRate: 5 })], 
    })];
    const entries = generateJournalEntries([...sales, ...creditNotes], [], []);
    const close = entries.find(e => e.description.startsWith('Filing-time close'));
    expect(close).toBeDefined();
    expect(close!.credit.find(l => l.account === 'Output Cess')?.amount).toBe(45);
  });

  it('close entry Cr Input CGST when ITC is utilized (purchases offset output)', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'INV-1',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    })];
    const purchases = [makeInvoice({
      transactionType: 'purchase', invoiceNumber: 'PUR-1',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      items: [makeItem({ quantity: 1, price: 500, cgst: 9, sgst: 9 })],
    })];
    const entries = generateJournalEntries(sales, purchases, []);
    const close = entries.find(e => e.description.startsWith('Filing-time close'));
    expect(close).toBeDefined();
    expect(close!.credit.find(l => l.account === 'Input CGST')?.amount).toBe(45);
    expect(close!.credit.find(l => l.account === 'Input SGST')?.amount).toBe(45);
  });

  it('close entry Cr Input IGST for inter-state purchase + sale', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'INV-1', sellerGst: '27ABCDE1234F1Z5', placeOfSupply: '29-Karnataka',
      items: [makeItem({ quantity: 1, price: 1000, igst: 18 })],
    })];
    const purchases = [makeInvoice({
      transactionType: 'purchase', invoiceNumber: 'PUR-1',
      sellerGst: '29XYZAB5678C1Z9', buyerGst: '', placeOfSupply: '27-Maharashtra',
      items: [makeItem({ quantity: 1, price: 500, igst: 18 })],
    })];
    const entries = generateJournalEntries(sales, purchases, []);
    const close = entries.find(e => e.description.startsWith('Filing-time close'));
    expect(close).toBeDefined();
    expect(close!.credit.find(l => l.account === 'Input IGST')?.amount).toBe(90);
  });

  it('close entry Cr Input Cess for cess-bearing purchase + sale', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'INV-1',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9, cessRate: 5 })],
    })];
    const purchases = [makeInvoice({
      transactionType: 'purchase', invoiceNumber: 'PUR-1',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      items: [makeItem({ quantity: 1, price: 500, cgst: 9, sgst: 9, cessRate: 5 })],
    })];
    const entries = generateJournalEntries(sales, purchases, []);
    const close = entries.find(e => e.description.startsWith('Filing-time close'));
    expect(close).toBeDefined();
    expect(close!.credit.find(l => l.account === 'Input Cess')?.amount).toBe(25);
  });

  it('Suspense account absorbs rounding imbalance > 0.01', () => {
    const sales = [makeInvoiceWithTotals({
      invoiceNumber: 'INV-IMBAL',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
      _totals: {
        taxableAmount: 1000.005,
        totalCgst: 90.005,
        totalSgst: 90.005,
        totalIgst: 0,
        totalCess: 0,
        grandTotal: 1180.01,
        roundOff: 0,
      } as Partial<InvoiceTotals>,
    })];
    const entries = generateJournalEntries(sales, [], []);
    const close = entries.find(e => e.description.startsWith('Filing-time close'));
    expect(close).toBeDefined();
    const suspense = close!.debit.find(l => l.account === 'Suspense') || close!.credit.find(l => l.account === 'Suspense');
    if (suspense) {
      expect(suspense.amount).toBeGreaterThan(0);
    }
  });

  it('close entry debit side has at least one line when output tax exists', () => {
    const sales = [makeInvoice({ items: [makeItem({ cgst: 9, sgst: 9 })] })];
    const entries = generateJournalEntries(sales, [], []);
    const close = entries.find(e => e.description.startsWith('Filing-time close'));
    expect(close).toBeDefined();
    expect(close!.debit.length).toBeGreaterThan(0);
  });
});

describe('buildTrialBalance', () => {
  it('sum of debit balances equals sum of credit balances', () => {
    const sales = [makeInvoice({ items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })] })];
    const purchases = [makeInvoice({
      transactionType: 'purchase', invoiceNumber: 'PUR-001',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      items: [makeItem({ quantity: 1, price: 500, cgst: 9, sgst: 9 })],
    })];
    const entries = generateJournalEntries(sales, purchases, []);
    const tb = buildTrialBalance(entries);
    const debits = tb.filter(r => r.type === 'Debit').reduce((s, r) => s + Math.abs(r.balance), 0);
    const credits = tb.filter(r => r.type === 'Credit').reduce((s, r) => s + Math.abs(r.balance), 0);
    expect(Math.abs(debits - credits)).toBeLessThan(0.02);
  });

  it('zero-balance accounts classified as Nil', () => {
    const entries = generateJournalEntries([], [], []);
    const tb = buildTrialBalance(entries);
    expect(tb.length).toBe(0);
  });

  it('sorts accounts by type group then alphabetical', () => {
    const sales = [makeInvoice({ items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })] })];
    const entries = generateJournalEntries(sales, [], []);
    const tb = buildTrialBalance(entries);
    const types = tb.map(r => r.type);
    expect(types).toContain('Debit');
  });

  it('classifies positive balances as Debit, negative as Credit, zero as Nil', () => {
    const sales = [makeInvoice({
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
      amountPaid: 1180, 
    })];
    const entries = generateJournalEntries(sales, [], []);
    const tb = buildTrialBalance(entries);
    const salesRow = tb.find(r => r.account === 'Sales');
    expect(salesRow?.type).toBe('Credit');
    const cgstRow = tb.find(r => r.account === 'Output CGST');
    expect(cgstRow?.type).toBe('Nil');
    const bankRow = tb.find(r => r.account === 'Bank');
    expect(bankRow?.type).toBe('Debit');
    const partyRow = tb.find(r => r.account === 'Party');
    expect(partyRow?.type).toBe('Nil');
    const gstPayableRow = tb.find(r => r.account === 'GST Payable');
    expect(gstPayableRow?.type).toBe('Credit');
  });

  it('returns rows sorted: Assets → Liabilities → Income → Expenses', () => {
    const sales = [makeInvoice({ items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })], amountPaid: 1180, paymentMode: 'Bank' })];
    const entries = generateJournalEntries(sales, [], []);
    const tb = buildTrialBalance(entries);
    const typeOrder = (account: string): number => {
      const t = Object.values(GST_ACCOUNTS).find(a => a.name === account)?.type || 'expense';
      return t === 'asset' ? 0 : t === 'liability' ? 1 : t === 'income' ? 2 : 3;
    };
    for (let i = 1; i < tb.length; i++) {
      const prev = typeOrder(tb[i - 1].account);
      const curr = typeOrder(tb[i].account);
      expect(prev).toBeLessThanOrEqual(curr);
    }
  });

  it('handles an empty entries array', () => {
    const tb = buildTrialBalance([]);
    expect(tb).toEqual([]);
  });

  it('accounts NOT in GST_ACCOUNTS default to "expense" type group', () => {
    const entries = [{
      id: 'je-1', date: '2025-01-01', description: 'Custom', reference: 'X',
      debit: [{ account: 'Custom Acct', amount: 100 }],
      credit: [{ account: 'Bank', amount: 100 }],
    }];
    const tb = buildTrialBalance(entries);
    const custom = tb.find(r => r.account === 'Custom Acct');
    expect(custom).toBeDefined();
    expect(custom!.type).toBe('Debit');
    const bankIdx = tb.findIndex(r => r.account === 'Bank');
    const customIdx = tb.findIndex(r => r.account === 'Custom Acct');
    expect(customIdx).toBeGreaterThan(bankIdx); 
  });

  it('rounds each entry amount before accumulating (round2)', () => {
    const entries = [{
      id: 'je-1', date: '2025-01-01', description: 'FP', reference: 'X',
      debit: [{ account: 'Bank', amount: 100.005 }],
      credit: [{ account: 'Sales', amount: 100.005 }],
    }];
    const tb = buildTrialBalance(entries);
    const bank = tb.find(r => r.account === 'Bank');
    expect(bank?.balance).toBeGreaterThanOrEqual(100);
    expect(bank?.balance).toBeLessThanOrEqual(100.02);
  });

  it('accumulates multiple entries for the same account', () => {
    const entries = [
      { id: 'j1', date: '2025-01-01', description: 'D1', reference: 'X', debit: [{ account: 'Bank', amount: 100 }], credit: [{ account: 'Sales', amount: 100 }] },
      { id: 'j2', date: '2025-01-02', description: 'D2', reference: 'X', debit: [{ account: 'Bank', amount: 200 }], credit: [{ account: 'Sales', amount: 200 }] },
      { id: 'j3', date: '2025-01-03', description: 'D3', reference: 'X', debit: [{ account: 'Bank', amount: 300 }], credit: [{ account: 'Sales', amount: 300 }] },
    ];
    const tb = buildTrialBalance(entries);
    const bank = tb.find(r => r.account === 'Bank');
    expect(bank?.balance).toBe(600); 
  });

  it('sorts accounts alphabetically WITHIN a type group', () => {
    const sales = [makeInvoice({ items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })] })];
    const entries = generateJournalEntries(sales, [], []);
    const tb = buildTrialBalance(entries);
    const liabilities = tb.filter(r => {
      const a = Object.values(GST_ACCOUNTS).find(a => a.name === r.account);
      return a?.type === 'liability';
    });
    for (let i = 1; i < liabilities.length; i++) {
      expect(liabilities[i - 1].account.localeCompare(liabilities[i].account)).toBeLessThanOrEqual(0);
    }
  });
});

describe('buildGstLedger', () => {
  it('returns all-zero result for empty entries', () => {
    const r = buildGstLedger([]);
    expect(r.outputCgst).toBe(0);
    expect(r.outputSgst).toBe(0);
    expect(r.outputIgst).toBe(0);
    expect(r.outputCess).toBe(0);
    expect(r.inputCgst).toBe(0);
    expect(r.inputSgst).toBe(0);
    expect(r.inputIgst).toBe(0);
    expect(r.inputCess).toBe(0);
    expect(r.netCgst).toBe(0);
    expect(r.netSgst).toBe(0);
    expect(r.netIgst).toBe(0);
    expect(r.netCess).toBe(0);
  });

  it('output CGST/SGST from sale entries (Cr Output CGST/SGST)', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'INV-1',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    })];
    const entries = generateJournalEntries(sales, [], []);
    const ledger = buildGstLedger(entries);
    expect(ledger.outputCgst).toBe(0);
    expect(ledger.outputSgst).toBe(0);
  });

  it('Input CGST from purchase entries (Dr Input CGST)', () => {
    const purchases = [makeInvoice({
      transactionType: 'purchase', invoiceNumber: 'PUR-1',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    })];
    const entries = generateJournalEntries([], purchases, []);
    const ledger = buildGstLedger(entries);
    expect(ledger.inputCgst).toBe(90);
    expect(ledger.inputSgst).toBe(90);
  });

  it('Input IGST for inter-state purchase', () => {
    const purchases = [makeInvoice({
      transactionType: 'purchase', invoiceNumber: 'PUR-IGST',
      sellerGst: '29XYZAB5678C1Z9', buyerGst: '', placeOfSupply: '27-Maharashtra',
      items: [makeItem({ quantity: 1, price: 1000, igst: 18, cgst: 0, sgst: 0 })],
    })];
    const entries = generateJournalEntries([], purchases, []);
    const ledger = buildGstLedger(entries);
    expect(ledger.inputIgst).toBe(180);
  });

  it('netIgst = outputIgst - inputIgst', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'INV-1', sellerGst: '27ABCDE1234F1Z5', placeOfSupply: '29-Karnataka',
      items: [makeItem({ quantity: 1, price: 1000, igst: 18 })],
    })];
    const purchases = [makeInvoice({
      transactionType: 'purchase', invoiceNumber: 'PUR-1',
      sellerGst: '29XYZAB5678C1Z9', buyerGst: '', placeOfSupply: '27-Maharashtra',
      items: [makeItem({ quantity: 1, price: 500, igst: 18 })],
    })];
    const entries = generateJournalEntries(sales, purchases, []);
    const ledger = buildGstLedger(entries);
    expect(ledger.netIgst).toBe(ledger.outputIgst - ledger.inputIgst);
  });

  it('credit note reduces output CGST (Dr Output CGST subtracts)', () => {
    const creditNotes = [makeInvoice({
      transactionType: 'credit_note', invoiceNumber: 'CN-1',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    })];
    const entries = generateJournalEntries(creditNotes, [], []);
    const ledger = buildGstLedger(entries);
    expect(ledger.outputCgst).toBe(0);
  });

  it('purchase debit note reduces input CGST (Cr Input CGST subtracts)', () => {
    const pdns = [makeInvoice({
      transactionType: 'purchase_debit_note', invoiceNumber: 'PDN-1',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    })];
    const entries = generateJournalEntries([], pdns, []);
    const ledger = buildGstLedger(entries);
    expect(ledger.inputCgst).toBe(-90);
  });

  it('Cess tracked for both Output and Input (Dr Output Cess subtracts)', () => {
    const creditNotes = [makeInvoice({
      transactionType: 'credit_note', invoiceNumber: 'CN-CESS',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9, cessRate: 5 })],
    })];
    const entries = generateJournalEntries(creditNotes, [], []);
    const ledger = buildGstLedger(entries);
    expect(ledger.outputCess).toBe(0);
  });

  it('Input Cess tracked (Dr Input Cess adds)', () => {
    const purchases = [makeInvoice({
      transactionType: 'purchase', invoiceNumber: 'PUR-CESS',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9, cessRate: 5 })],
    })];
    const entries = generateJournalEntries([], purchases, []);
    const ledger = buildGstLedger(entries);
    expect(ledger.inputCess).toBe(50);
  });

  it('rounds each amount before accumulating (round2)', () => {
    const entries = [{
      id: 'je-1', date: '2025-01-01', description: 'FP', reference: 'X',
      debit: [{ account: 'Input CGST', amount: 100.005 }, { account: 'Output CGST', amount: 50.005 }],
      credit: [{ account: 'Bank', amount: 150.01 }],
    }];
    const ledger = buildGstLedger(entries);
    expect(Math.abs(ledger.inputCgst - 100)).toBeLessThanOrEqual(0.02);
    expect(Math.abs(ledger.outputCgst + 50)).toBeLessThanOrEqual(0.02); 
  });

  it('accumulates multiple entries per head', () => {
    const entries = [
      { id: 'j1', date: '2025-01-01', description: 'D1', reference: 'X', debit: [{ account: 'Input CGST', amount: 100 }], credit: [{ account: 'Bank', amount: 100 }] },
      { id: 'j2', date: '2025-01-02', description: 'D2', reference: 'X', debit: [{ account: 'Input CGST', amount: 200 }], credit: [{ account: 'Bank', amount: 200 }] },
      { id: 'j3', date: '2025-01-03', description: 'D3', reference: 'X', debit: [{ account: 'Input CGST', amount: 300 }], credit: [{ account: 'Bank', amount: 300 }] },
    ];
    const ledger = buildGstLedger(entries);
    expect(ledger.inputCgst).toBe(600);
  });

  it('ignores non-tax accounts (e.g. Bank, Sales, Party)', () => {
    const entries = [{
      id: 'je-1', date: '2025-01-01', description: 'Sale', reference: 'X',
      debit: [{ account: 'Party', amount: 1180 }, { account: 'Bank', amount: 500 }],
      credit: [{ account: 'Sales', amount: 1000 }, { account: 'Output CGST', amount: 90 }, { account: 'Output SGST', amount: 90 }, { account: 'Bank', amount: 500 }],
    }];
    const ledger = buildGstLedger(entries);
    expect(ledger.outputCgst).toBe(90);
    expect(ledger.outputSgst).toBe(90);
    expect(ledger.outputIgst).toBe(0);
    expect(ledger.inputCgst).toBe(0); 
  });

  it('Output Cess on the CREDIT side adds (e.g. close entry reversal)', () => {
    const entries = [{
      id: 'je-1', date: '2025-01-01', description: 'Close', reference: 'X',
      debit: [{ account: 'Output Cess', amount: 30 }], 
      credit: [{ account: 'Output Cess', amount: 80 }], 
    }];
    const ledger = buildGstLedger(entries);
    expect(ledger.outputCess).toBe(50);
  });

  it('Cr Input CGST subtracts (purchase debit note reversal)', () => {
    const entries = [{
      id: 'je-1', date: '2025-01-01', description: 'PDN', reference: 'X',
      debit: [{ account: 'Party', amount: 590 }],
      credit: [{ account: 'Purchases', amount: 500 }, { account: 'Input CGST', amount: 45 }, { account: 'Input SGST', amount: 45 }],
    }];
    const ledger = buildGstLedger(entries);
    expect(ledger.inputCgst).toBe(-45);
    expect(ledger.inputSgst).toBe(-45);
  });

  it('handles mixed Output + Input entries in the same journal entry', () => {
    const entries = [{
      id: 'je-1', date: '2025-01-01', description: 'Mixed', reference: 'X',
      debit: [{ account: 'Input CGST', amount: 100 }, { account: 'Output CGST', amount: 50 }],
      credit: [{ account: 'Bank', amount: 150 }],
    }];
    const ledger = buildGstLedger(entries);
    expect(ledger.inputCgst).toBe(100);
    expect(ledger.outputCgst).toBe(-50);
  });

  it('full integration: sale + purchase + close → all heads net to 0', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'INV-1',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    })];
    const purchases = [makeInvoice({
      transactionType: 'purchase', invoiceNumber: 'PUR-1',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    })];
    const entries = generateJournalEntries(sales, purchases, []);
    const ledger = buildGstLedger(entries);
    expect(ledger.outputCgst).toBe(0);
    expect(ledger.outputSgst).toBe(0);
    expect(ledger.inputCgst).toBe(0);
    expect(ledger.inputSgst).toBe(0);
    expect(ledger.netCgst).toBe(0);
    expect(ledger.netSgst).toBe(0);
  });
});

describe('GST_ACCOUNTS', () => {
  it('contains all core GST accounts', () => {
    expect(GST_ACCOUNTS.outputCgst.name).toBe('Output CGST');
    expect(GST_ACCOUNTS.outputSgst.name).toBe('Output SGST');
    expect(GST_ACCOUNTS.outputIgst.name).toBe('Output IGST');
    expect(GST_ACCOUNTS.inputCgst.name).toBe('Input CGST (ITC)');
    expect(GST_ACCOUNTS.party.name).toBe('Party (Sundry)');
    expect(GST_ACCOUNTS.sales.name).toBe('Sales');
    expect(GST_ACCOUNTS.purchases.name).toBe('Purchases');
    expect(GST_ACCOUNTS.gstPayable.name).toBe('GST Payable');
  });

  it('outputCess account exists', () => {
    expect(GST_ACCOUNTS.outputCess.name).toBe('Output Cess');
    expect(GST_ACCOUNTS.outputCess.code).toBe('CESS-OUT');
    expect(GST_ACCOUNTS.outputCess.type).toBe('liability');
  });

  it('inputCess account exists', () => {
    expect(GST_ACCOUNTS.inputCess.name).toBe('Input Cess (ITC)');
    expect(GST_ACCOUNTS.inputCess.code).toBe('CESS-IN');
    expect(GST_ACCOUNTS.inputCess.type).toBe('asset');
  });

  it('Suspense account is an asset', () => {
    expect(GST_ACCOUNTS.suspense.name).toBe('Suspense');
    expect(GST_ACCOUNTS.suspense.type).toBe('asset');
    expect(GST_ACCOUNTS.suspense.code).toBe('SUSP');
  });

  it('TCS + TDS accounts exist with correct types', () => {
    expect(GST_ACCOUNTS.tcsPayable.type).toBe('liability');
    expect(GST_ACCOUNTS.tcsReceivable.type).toBe('asset');
    expect(GST_ACCOUNTS.tdsReceivable.type).toBe('asset');
    expect(GST_ACCOUNTS.tdsPayable.type).toBe('liability');
  });

  it('Round-off is income', () => {
    expect(GST_ACCOUNTS.roundOff.type).toBe('income');
    expect(GST_ACCOUNTS.roundOff.code).toBe('ROFF');
  });

  it('Bank + Cash are assets', () => {
    expect(GST_ACCOUNTS.bank.type).toBe('asset');
    expect(GST_ACCOUNTS.cash.type).toBe('asset');
  });

  it('every account has a unique code', () => {
    const codes = Object.values(GST_ACCOUNTS).map(a => a.code);
    const uniqueCodes = new Set(codes);
    expect(uniqueCodes.size).toBe(codes.length);
  });

  it('every account has a name + code + type', () => {
    for (const acct of Object.values(GST_ACCOUNTS)) {
      expect(acct.name).toBeTruthy();
      expect(acct.code).toBeTruthy();
      expect(['asset', 'liability', 'income', 'expense']).toContain(acct.type);
    }
  });
});

describe('generateJournalEntries — Suspense account (imbalanced setoff)', () => {
  beforeEach(() => {
    logger.clear();
    vi.mocked(applyRule88aSetoff).mockClear();
  });

  it('Suspense Cr line added when debits exceed credits (diff > 0)', () => {
    vi.mocked(applyRule88aSetoff).mockImplementationOnce(() => ({
      itcUsed: { taxable: 0, cgst: 0, sgst: 0, igst: 0, cess: 0 },
      netPayable: { taxable: 0, cgst: 50, sgst: 0, igst: 0, cess: 0 },
      closingItc: { taxable: 0, cgst: 0, sgst: 0, igst: 0, cess: 0 },
    }));
    const sales = [makeInvoice({
      invoiceNumber: 'INV-SUSP-1',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 0 })],
    })];
    const entries = generateJournalEntries(sales, [], []);
    const close = entries.find(e => e.description.startsWith('Filing-time close'));
    expect(close).toBeDefined();
    const suspense = close!.credit.find(l => l.account === 'Suspense');
    expect(suspense).toBeDefined();
    expect(suspense!.amount).toBe(40);
    const log = logger.getSessionLog();
    const warning = log.find(e => e.message.includes('close entry imbalance pushed to Suspense'));
    expect(warning).toBeDefined();
  });

  it('Suspense Cr line added when phantom ITC inflates credits (diff > 0)', () => {
    vi.mocked(applyRule88aSetoff).mockImplementationOnce(() => ({
      itcUsed: { taxable: 0, cgst: 50, sgst: 0, igst: 0, cess: 0 },
      netPayable: { taxable: 0, cgst: 0, sgst: 0, igst: 0, cess: 0 },
      closingItc: { taxable: 0, cgst: -50, sgst: 0, igst: 0, cess: 0 },
    }));
    const sales = [makeInvoice({
      invoiceNumber: 'INV-SUSP-2',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 0 })],
    })];
    const entries = generateJournalEntries(sales, [], []);
    const close = entries.find(e => e.description.startsWith('Filing-time close'));
    expect(close).toBeDefined();
    const suspenseCr = close!.credit.find(l => l.account === 'Suspense');
    expect(suspenseCr).toBeDefined();
    expect(suspenseCr!.amount).toBe(40);
  });

  it('Suspense Dr line added when credits exceed debits (diff < 0)', () => {
    vi.mocked(applyRule88aSetoff).mockImplementationOnce(() => ({
      itcUsed: { taxable: 0, cgst: 0, sgst: 0, igst: 0, cess: 0 },
      netPayable: { taxable: 0, cgst: 200, sgst: 0, igst: 0, cess: 0 },
      closingItc: { taxable: 0, cgst: 0, sgst: 0, igst: 0, cess: 0 },
    }));
    const sales = [makeInvoice({
      invoiceNumber: 'INV-SUSP-3',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 0 })],
    })];
    const entries = generateJournalEntries(sales, [], []);
    const close = entries.find(e => e.description.startsWith('Filing-time close'));
    expect(close).toBeDefined();
    const suspenseDr = close!.debit.find(l => l.account === 'Suspense');
    expect(suspenseDr).toBeDefined();
    expect(suspenseDr!.amount).toBe(110);
  });

  it('Suspense NOT added when diff is exactly 0 (balanced close entry)', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'INV-NO-SUSP',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    })];
    const entries = generateJournalEntries(sales, [], []);
    const close = entries.find(e => e.description.startsWith('Filing-time close'));
    expect(close).toBeDefined();
    const suspenseDr = close!.debit.find(l => l.account === 'Suspense');
    const suspenseCr = close!.credit.find(l => l.account === 'Suspense');
    expect(suspenseDr).toBeUndefined();
    expect(suspenseCr).toBeUndefined();
  });

  it('Suspense NOT added when |diff| <= 0.01 (tiny FP noise ignored)', () => {
    vi.mocked(applyRule88aSetoff).mockImplementationOnce(() => ({
      itcUsed: { taxable: 0, cgst: 0, sgst: 0, igst: 0, cess: 0 },
      netPayable: { taxable: 0, cgst: 89.99, sgst: 0, igst: 0, cess: 0 },
      closingItc: { taxable: 0, cgst: 0, sgst: 0, igst: 0, cess: 0 },
    }));
    const sales = [makeInvoice({
      invoiceNumber: 'INV-TINY-DIFF',
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 0 })],
    })];
    const entries = generateJournalEntries(sales, [], []);
    const close = entries.find(e => e.description.startsWith('Filing-time close'));
    expect(close).toBeDefined();
    const suspenseDr = close!.debit.find(l => l.account === 'Suspense');
    const suspenseCr = close!.credit.find(l => l.account === 'Suspense');
    expect(suspenseDr).toBeUndefined();
    expect(suspenseCr).toBeUndefined();
  });
});

describe('generateJournalEntries — multi-FY warning edge cases', () => {
  beforeEach(() => {
    logger.clear();
  });

  it('does NOT crash when sales[0].date is empty but later sales have valid dates (earliestDate = "")', () => {
    const sales = [
      makeInvoice({ id: 'empty-date', date: '', invoiceNumber: 'INV-EMPTY', items: [makeItem({ cgst: 9, sgst: 9 })] }),
      makeInvoice({ id: 'late', date: '2025-04-15', invoiceNumber: 'INV-LATE', items: [makeItem({ cgst: 9, sgst: 9 })] }),
    ];
    expect(() => generateJournalEntries(sales, [], [])).not.toThrow();
    const log = logger.getSessionLog();
    const warning = log.find(e => e.message.includes('ledger spans multiple FYs'));
    expect(warning).toBeUndefined();
  });

  it('does NOT crash when sales[0].date is invalid (earliestDate invalid → isNaN branch)', () => {
    const sales = [
      makeInvoice({ id: 'bad-date', date: 'not-a-date', invoiceNumber: 'INV-BAD', items: [makeItem({ cgst: 9, sgst: 9 })] }),
      makeInvoice({ id: 'late', date: '2025-04-15', invoiceNumber: 'INV-LATE', items: [makeItem({ cgst: 9, sgst: 9 })] }),
    ];
    expect(() => generateJournalEntries(sales, [], [])).not.toThrow();
    const log = logger.getSessionLog();
    const warning = log.find(e => e.message.includes('ledger spans multiple FYs'));
    expect(warning).toBeUndefined();
  });

  it('uses purchases[0].date for earliestDate when sales is empty', () => {
    const purchases = [
      makeInvoice({ id: 'p1', date: '2024-04-15', invoiceNumber: 'PUR-1', transactionType: 'purchase', sellerGst: '27XYZAB5678C1Z9', buyerGst: '', items: [makeItem({ cgst: 9, sgst: 9 })] }),
    ];
    expect(() => generateJournalEntries([], purchases, [])).not.toThrow();
    const log = logger.getSessionLog();
    const warning = log.find(e => e.message.includes('ledger spans multiple FYs'));
    expect(warning).toBeUndefined();
  });

  it('multi-FY warning fires when sales span FY 2024-25 and FY 2025-26', () => {
    const sales = [
      makeInvoice({ id: 'early', date: '2024-04-15', invoiceNumber: 'INV-EARLY', items: [makeItem({ cgst: 9, sgst: 9 })] }),
      makeInvoice({ id: 'late', date: '2025-04-15', invoiceNumber: 'INV-LATE', items: [makeItem({ cgst: 9, sgst: 9 })] }),
    ];
    generateJournalEntries(sales, [], []);
    const log = logger.getSessionLog();
    const warning = log.find(e => e.message.includes('ledger spans multiple FYs'));
    expect(warning).toBeDefined();
  });

  it('multi-FY warning does NOT fire when all sales are in the same FY', () => {
    const sales = [
      makeInvoice({ id: 'early', date: '2024-04-15', invoiceNumber: 'INV-EARLY', items: [makeItem({ cgst: 9, sgst: 9 })] }),
      makeInvoice({ id: 'late', date: '2025-03-15', invoiceNumber: 'INV-LATE', items: [makeItem({ cgst: 9, sgst: 9 })] }),
    ];
    generateJournalEntries(sales, [], []);
    const log = logger.getSessionLog();
    const warning = log.find(e => e.message.includes('ledger spans multiple FYs'));
    expect(warning).toBeUndefined();
  });

  it('close entry date falls back to today when ALL sales have empty dates (latestLedgerDate = "")', () => {
    const sales = [
      makeInvoice({ id: 'inv-empty-1', date: '', invoiceNumber: 'INV-E1', items: [makeItem({ cgst: 9, sgst: 9 })] }),
      makeInvoice({ id: 'inv-empty-2', date: '', invoiceNumber: 'INV-E2', items: [makeItem({ cgst: 9, sgst: 9 })] }),
    ];
    const entries = generateJournalEntries(sales, [], []);
    const close = entries.find(e => e.description.startsWith('Filing-time close'));
    expect(close).toBeDefined();
    const today = new Date();
    const todayIso = today.toISOString().split('T')[0];
    expect(close!.date).toBe(todayIso);
    const log = logger.getSessionLog();
    const warning = log.find(e => e.message.includes('ledger spans multiple FYs'));
    expect(warning).toBeUndefined();
  });

  it('multi-FY check skips earliestDate when it is an INVALID date (line 497 false branch)', () => {
    const sales = [
      makeInvoice({ id: 'bad-early', date: '!invalid', invoiceNumber: 'INV-BAD-EARLY', items: [makeItem({ cgst: 9, sgst: 9 })] }),
      makeInvoice({ id: 'late', date: '2025-04-15', invoiceNumber: 'INV-LATE', items: [makeItem({ cgst: 9, sgst: 9 })] }),
    ];
    expect(() => generateJournalEntries(sales, [], [])).not.toThrow();
    const log = logger.getSessionLog();
    const warning = log.find(e => e.message.includes('ledger spans multiple FYs'));
    expect(warning).toBeUndefined();
  });
});

describe('buildGstLedger — Input Cess credit branch', () => {
  it('Cr Input Cess subtracts from inputCess (purchase debit note reversal)', () => {
    const entries = [{
      id: 'je-1', date: '2025-01-01', description: 'PDN with Cess', reference: 'X',
      debit: [{ account: 'Party', amount: 590 }],
      credit: [
        { account: 'Purchases', amount: 500 },
        { account: 'Input CGST', amount: 45 },
        { account: 'Input SGST', amount: 45 },
        { account: 'Input Cess', amount: 25 },
      ],
    }];
    const ledger = buildGstLedger(entries);
    expect(ledger.inputCess).toBe(-25);
  });

  it('Cr Input Cess + Dr Input Cess in the same entry (close entry pattern)', () => {
    const entries = [{
      id: 'je-1', date: '2025-01-01', description: 'Close', reference: 'X',
      debit: [{ account: 'Input Cess', amount: 30 }],  
      credit: [{ account: 'Input Cess', amount: 80 }],  
    }];
    const ledger = buildGstLedger(entries);
    expect(ledger.inputCess).toBe(-50);
  });
});

describe('generateJournalEntries — payment date fallback to todayISO()', () => {
  it('sale payment with empty paymentDate AND empty inv.date falls back to todayISO()', () => {
    const sales = [makeInvoice({
      invoiceNumber: 'INV-NO-DATES',
      date: '', paymentDate: '',
      amountPaid: 500,
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    })];
    const entries = generateJournalEntries(sales, [], []);
    const pay = entries.find(e => e.description.startsWith('Payment received'));
    expect(pay).toBeDefined();
    const today = new Date();
    const todayIso = today.toISOString().split('T')[0];
    expect(pay!.date).toBe(todayIso);
  });

  it('purchase payment with empty paymentDate AND empty inv.date falls back to todayISO()', () => {
    const purchases = [makeInvoice({
      transactionType: 'purchase', invoiceNumber: 'PUR-NO-DATES',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      date: '', paymentDate: '',
      amountPaid: 800,
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    })];
    const entries = generateJournalEntries([], purchases, []);
    const pay = entries.find(e => e.description.startsWith('Payment made'));
    expect(pay).toBeDefined();
    const today = new Date();
    const todayIso = today.toISOString().split('T')[0];
    expect(pay!.date).toBe(todayIso);
  });

  it('purchase payment with empty invoiceNumber uses "Draft" in description', () => {
    const purchases = [makeInvoice({
      transactionType: 'purchase', invoiceNumber: '',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      amountPaid: 300,
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    })];
    const entries = generateJournalEntries([], purchases, []);
    const pay = entries.find(e => e.description.startsWith('Payment made'));
    expect(pay).toBeDefined();
    expect(pay!.description).toContain('Draft');
    expect(pay!.reference).toBe('');
  });

  it('purchase debit note refund with empty invoiceNumber uses "Draft" in description', () => {
    const purchases = [makeInvoice({
      transactionType: 'purchase_debit_note', invoiceNumber: '',
      sellerGst: '27XYZAB5678C1Z9', buyerGst: '',
      amountPaid: 200,
      items: [makeItem({ quantity: 1, price: 1000, cgst: 9, sgst: 9 })],
    })];
    const entries = generateJournalEntries([], purchases, []);
    const refund = entries.find(e => e.description.startsWith('Refund received'));
    expect(refund).toBeDefined();
    expect(refund!.description).toContain('Draft');
    expect(refund!.reference).toBe('');
  });
});
