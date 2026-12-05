import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useLedgerAggregations, type LedgerAggregatesInput } from '@/components/smartbill/useLedgerAggregations';
import type { Company, Invoice, Product } from '@/types';
import { getInvoiceTotals } from '@/utils';

function makeInvoice(overrides: Partial<Invoice> = {}): Invoice {
  const base: Invoice = {
    id: 'inv-1', transactionType: 'sale', invoiceNumber: 'INV-001', currency: 'INR',
    date: '2025-04-15', dueDate: '', sellerName: 'Seller', sellerAddress: '',
    sellerGst: '', sellerPan: '', sellerUdyam: '',
    buyerName: 'Buyer', buyerAddress: '', buyerGst: '', buyerPan: '', buyerUdyam: '',
    poNumber: '', placeOfSupply: '27-Maharashtra', modeOfTransport: '', vehicleNo: '', ewayBillNo: '',
    reverseCharge: 'No', items: [{ id: 'i1', description: 'Widget', hsn: '998314', quantity: 2, unit: 'Nos', price: 100, cgst: 9, sgst: 9, igst: 0 }],
    discount: 0, discountType: 'flat', insurance: 0, tcsRate: 0, tcsType: 'percentage',
    tdsRate: 0, roundOffMode: 'nearest', lockTotal: false, lockedGrandTotal: '', amountPaid: 0,
    gstInclusive: false, supplyType: 'independent', isExport: false, isImport: false,
    notes: '', bankDetails: '', terms: '', logo: null, attachments: [],
    fields: { placeOfSupply: true, modeOfTransport: false, insurance: true, tcs: true, discount: true, pan: true, udyam: false, tds: true },
    columns: { hsn: true, cgst: true, sgst: true, igst: true, unit: true },
    ...overrides,
  } as unknown as Invoice;
  (base as Invoice & { _totals?: ReturnType<typeof getInvoiceTotals> })._totals = getInvoiceTotals(base);
  return base;
}

function makeProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: 'p1', description: 'Widget', hsn: '998314', price: 100, unit: 'Nos',
    openingStock: 10, baseUnit: 'Nos', conversionFactor: 1,
    ...overrides,
  } as unknown as Product;
}

function makeInput(overrides: Partial<LedgerAggregatesInput> = {}): LedgerAggregatesInput {
  return {
    activeCompany: { ledger: [], parties: [], products: [] } as unknown as Company,
    debouncedLedgerQuery: '',
    ledgerFilter: { query: '', year: '', month: '', status: '' },
    ledgerSort: 'date_desc',
    selectedStatementParty: '',
    showQuotationsOnly: false,
    gstFilter: { year: '', month: '', quarter: '' },
    ...overrides,
  };
}

const NOW = new Date('2025-06-15T12:00:00');

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  localStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
});

describe('useLedgerAggregations — ledgerSig (content signature)', () => {
  it('returns "0" for an empty ledger', () => {
    const { result } = renderHook(() => useLedgerAggregations(makeInput()));
    expect(result.current.ledgerSig).toBe('0');
  });

  it('returns a non-zero signature for a non-empty ledger', () => {
    const inv = makeInvoice();
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [inv], parties: [], products: [] } as unknown as Company,
    })));
    expect(result.current.ledgerSig).not.toBe('0');
    expect(typeof result.current.ledgerSig).toBe('string');
  });

  it('signature includes ledger length as the first token', () => {
    const inv = makeInvoice();
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [inv, inv, inv], parties: [], products: [] } as unknown as Company,
    })));
    expect(result.current.ledgerSig.startsWith('3:')).toBe(true);
  });

  it('signature is stable across re-renders when ledger is unchanged', () => {
    const inv = makeInvoice();
    const { result, rerender } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [inv], parties: [], products: [] } as unknown as Company,
    })));
    const first = result.current.ledgerSig;
    rerender();
    expect(result.current.ledgerSig).toBe(first);
  });

  it('signature changes when ledger content changes', () => {
    const inv1 = makeInvoice({ id: 'inv-1' });
    const inv2 = makeInvoice({ id: 'inv-2' });
    const { result, rerender } = renderHook(
      (props: { ledger: Invoice[] }) => useLedgerAggregations(makeInput({
        activeCompany: { ledger: props.ledger, parties: [], products: [] } as unknown as Company,
      })),
      { initialProps: { ledger: [inv1] } },
    );
    const sig1 = result.current.ledgerSig;
    rerender({ ledger: [inv1, inv2] });
    expect(result.current.ledgerSig).not.toBe(sig1);
  });

  it('signature uses _rev when available (number)', () => {
    const inv = makeInvoice();
    (inv as Invoice & { _rev?: number })._rev = 42;
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [inv], parties: [], products: [] } as unknown as Company,
    })));
    expect(result.current.ledgerSig).toContain('42');
  });

  it('signature uses _rev string length when _rev is a string', () => {
    const inv = makeInvoice();
    (inv as unknown as { _rev?: string })._rev = 'abc123'; 
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [inv], parties: [], products: [] } as unknown as Company,
    })));
    expect(result.current.ledgerSig).toContain('6:');
  });

  it('signature falls back to updatedAt when _rev is missing', () => {
    const inv = makeInvoice();
    (inv as Invoice & { _rev?: number; updatedAt?: number })._rev = undefined;
    (inv as Invoice & { updatedAt?: number }).updatedAt = 99;
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [inv], parties: [], products: [] } as unknown as Company,
    })));
    expect(result.current.ledgerSig).toContain('99');
  });

  it('signature handles undefined _totals (safeNum fallback)', () => {
    const inv = makeInvoice();
    (inv as Invoice & { _totals?: unknown })._totals = undefined;
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [inv], parties: [], products: [] } as unknown as Company,
    })));
    expect(result.current.ledgerSig).not.toBe('0');
  });
});

describe('useLedgerAggregations — dashboardStats', () => {
  it('returns zero counts for an empty ledger', () => {
    const { result } = renderHook(() => useLedgerAggregations(makeInput()));
    expect(result.current.dashboardStats.totalInvoices).toBe(0);
    expect(result.current.dashboardStats.totalRevenue).toBe(0);
    expect(result.current.dashboardStats.totalOutstanding).toBe(0);
    expect(result.current.dashboardStats.paidCount).toBe(0);
  });

  it('counts totalInvoices from the ledger length', () => {
    const inv = makeInvoice();
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [inv], parties: [], products: [] } as unknown as Company,
    })));
    expect(result.current.dashboardStats.totalInvoices).toBe(1);
  });

  it('sums totalRevenue from sale invoices', () => {
    const inv = makeInvoice();
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [inv], parties: [], products: [] } as unknown as Company,
    })));
    expect(result.current.dashboardStats.totalRevenue).toBeGreaterThan(0);
  });

  it('subtracts credit notes from revenue', () => {
    const sale = makeInvoice({ id: 's1', transactionType: 'sale' });
    const credit = makeInvoice({ id: 'c1', transactionType: 'credit_note' });
    const { result: onlySale } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [sale], parties: [], products: [] } as unknown as Company,
    })));
    const { result: withCredit } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [sale, credit], parties: [], products: [] } as unknown as Company,
    })));
    expect(withCredit.current.dashboardStats.totalRevenue).toBeLessThan(onlySale.current.dashboardStats.totalRevenue);
  });

  it('adds debit notes to revenue (sales-side supplementary)', () => {
    const sale = makeInvoice({ id: 's1', transactionType: 'sale' });
    const debit = makeInvoice({ id: 'd1', transactionType: 'debit_note' });
    const { result: onlySale } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [sale], parties: [], products: [] } as unknown as Company,
    })));
    const { result: withDebit } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [sale, debit], parties: [], products: [] } as unknown as Company,
    })));
    expect(withDebit.current.dashboardStats.totalRevenue).toBeGreaterThan(onlySale.current.dashboardStats.totalRevenue);
  });

  it('excludes purchases from totalRevenue', () => {
    const sale = makeInvoice({ id: 's1', transactionType: 'sale' });
    const purchase = makeInvoice({ id: 'p1', transactionType: 'purchase' });
    const { result: onlySale } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [sale], parties: [], products: [] } as unknown as Company,
    })));
    const { result: withPurchase } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [sale, purchase], parties: [], products: [] } as unknown as Company,
    })));
    expect(withPurchase.current.dashboardStats.totalRevenue).toBe(onlySale.current.dashboardStats.totalRevenue);
  });

  it('excludes quotations from totalRevenue', () => {
    const sale = makeInvoice({ id: 's1', transactionType: 'sale' });
    const quote = makeInvoice({ id: 'q1', transactionType: 'quotation' });
    const { result: onlySale } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [sale], parties: [], products: [] } as unknown as Company,
    })));
    const { result: withQuote } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [sale, quote], parties: [], products: [] } as unknown as Company,
    })));
    expect(withQuote.current.dashboardStats.totalRevenue).toBe(onlySale.current.dashboardStats.totalRevenue);
  });

  it('counts paid invoices correctly', () => {
    const inv = makeInvoice({ amountPaid: 1000 } as Partial<Invoice>);
    (inv._totals as { status: string; balance: number }).status = 'Paid';
    (inv._totals as { balance: number }).balance = 0;
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [inv], parties: [], products: [] } as unknown as Company,
    })));
    expect(result.current.dashboardStats.paidCount).toBe(1);
  });

  it('does NOT count paid credit notes in paidCount (sign < 0)', () => {
    const credit = makeInvoice({ id: 'c1', transactionType: 'credit_note', amountPaid: 1000 });
    (credit._totals as { status: string; balance: number }).status = 'Paid';
    (credit._totals as { balance: number }).balance = 0;
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [credit], parties: [], products: [] } as unknown as Company,
    })));
    expect(result.current.dashboardStats.paidCount).toBe(0);
  });

  it('counts paid debit notes in paidCount (sign > 0)', () => {
    const debit = makeInvoice({ id: 'd1', transactionType: 'debit_note', amountPaid: 1000 });
    (debit._totals as { status: string; balance: number }).status = 'Paid';
    (debit._totals as { balance: number }).balance = 0;
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [debit], parties: [], products: [] } as unknown as Company,
    })));
    expect(result.current.dashboardStats.paidCount).toBe(1);
  });

  it('subtracts credit note outstanding from totalOutstanding', () => {
    const sale = makeInvoice({ id: 's1', amountPaid: 0 });
    const credit = makeInvoice({ id: 'c1', transactionType: 'credit_note', amountPaid: 0 });
    const { result: onlySale } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [sale], parties: [], products: [] } as unknown as Company,
    })));
    const { result: withCredit } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [sale, credit], parties: [], products: [] } as unknown as Company,
    })));
    expect(withCredit.current.dashboardStats.totalOutstanding).toBeLessThan(onlySale.current.dashboardStats.totalOutstanding);
  });

  it('includes all transaction types in totalInvoices count', () => {
    const sale = makeInvoice({ id: 's1', transactionType: 'sale' });
    const purchase = makeInvoice({ id: 'p1', transactionType: 'purchase' });
    const quote = makeInvoice({ id: 'q1', transactionType: 'quotation' });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [sale, purchase, quote], parties: [], products: [] } as unknown as Company,
    })));
    expect(result.current.dashboardStats.totalInvoices).toBe(3);
  });
});

describe('useLedgerAggregations — dashboardChartData', () => {
  it('returns 6 months of chart data', () => {
    const { result } = renderHook(() => useLedgerAggregations(makeInput()));
    expect(result.current.dashboardChartData.chartData).toHaveLength(6);
  });

  it('maxRev is at least 1 (avoids division by zero)', () => {
    const { result } = renderHook(() => useLedgerAggregations(makeInput()));
    expect(result.current.dashboardChartData.maxRev).toBeGreaterThanOrEqual(1);
  });

  it('includes the current month in the chart', () => {
    const inv = makeInvoice({ date: '2025-06-15' }); 
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [inv], parties: [], products: [] } as unknown as Company,
    })));
    const june = result.current.dashboardChartData.chartData.find(d => d.month === 'Jun');
    expect(june).toBeDefined();
    expect(june!.total).toBeGreaterThan(0);
  });

  it('includes 5 months before the current month', () => {
    const { result } = renderHook(() => useLedgerAggregations(makeInput()));
    const months = result.current.dashboardChartData.chartData.map(d => d.month);
    expect(months).toEqual(['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun']);
  });

  it('accumulates revenue for sales in the chart', () => {
    const inv1 = makeInvoice({ id: 's1', date: '2025-04-15' });
    const inv2 = makeInvoice({ id: 's2', date: '2025-04-20' });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [inv1, inv2], parties: [], products: [] } as unknown as Company,
    })));
    const apr = result.current.dashboardChartData.chartData.find(d => d.month === 'Apr');
    expect(apr).toBeDefined();
    expect(apr!.total).toBeGreaterThan(0);
  });

  it('subtracts credit notes from the chart total', () => {
    const sale = makeInvoice({ id: 's1', date: '2025-04-15', transactionType: 'sale' });
    const credit = makeInvoice({ id: 'c1', date: '2025-04-16', transactionType: 'credit_note' });
    const { result: onlySale } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [sale], parties: [], products: [] } as unknown as Company,
    })));
    const { result: withCredit } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [sale, credit], parties: [], products: [] } as unknown as Company,
    })));
    const aprOnly = onlySale.current.dashboardChartData.chartData.find(d => d.month === 'Apr')!;
    const aprWith = withCredit.current.dashboardChartData.chartData.find(d => d.month === 'Apr')!;
    expect(aprWith.total).toBeLessThan(aprOnly.total);
  });

  it('does NOT add purchase revenue to the chart', () => {
    const sale = makeInvoice({ id: 's1', date: '2025-04-15' });
    const purchase = makeInvoice({ id: 'p1', date: '2025-04-16', transactionType: 'purchase' });
    const { result: onlySale } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [sale], parties: [], products: [] } as unknown as Company,
    })));
    const { result: withPurchase } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [sale, purchase], parties: [], products: [] } as unknown as Company,
    })));
    const aprOnly = onlySale.current.dashboardChartData.chartData.find(d => d.month === 'Apr')!;
    const aprWith = withPurchase.current.dashboardChartData.chartData.find(d => d.month === 'Apr')!;
    expect(aprWith.total).toBe(aprOnly.total);
  });

  it('does NOT chart invoices with dates outside the 6-month window', () => {
    const oldInv = makeInvoice({ id: 'old', date: '2024-06-15' }); 
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [oldInv], parties: [], products: [] } as unknown as Company,
    })));
    const totalChart = result.current.dashboardChartData.chartData.reduce((s, d) => s + d.total, 0);
    expect(totalChart).toBe(0);
  });

  it('does NOT chart invoices with no date', () => {
    const noDate = makeInvoice({ id: 'nd', date: '' });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [noDate], parties: [], products: [] } as unknown as Company,
    })));
    const totalChart = result.current.dashboardChartData.chartData.reduce((s, d) => s + d.total, 0);
    expect(totalChart).toBe(0);
  });

  it('maxRev equals the highest month total when there is revenue', () => {
    const inv = makeInvoice({ id: 's1', date: '2025-06-15' });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [inv], parties: [], products: [] } as unknown as Company,
    })));
    const maxTotal = Math.max(...result.current.dashboardChartData.chartData.map(d => d.total));
    expect(result.current.dashboardChartData.maxRev).toBe(maxTotal);
  });
});

describe('useLedgerAggregations — monthly bucketing', () => {
  it('returns no monthly buckets for an empty ledger', () => {
    const { result } = renderHook(() => useLedgerAggregations(makeInput()));
    expect(result.current.gstSummary.monthlyArr).toEqual([]);
  });

  it('groups invoices by YYYY-MM key', () => {
    const inv1 = makeInvoice({ id: 's1', date: '2025-04-15' });
    const inv2 = makeInvoice({ id: 's2', date: '2025-05-10' });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [inv1, inv2], parties: [], products: [] } as unknown as Company,
    })));
    const yms = result.current.gstSummary.monthlyArr.map(m => m.ym);
    expect(yms).toEqual(expect.arrayContaining(['2025-04', '2025-05']));
    expect(result.current.gstSummary.monthlyArr.find(m => m.ym === '2025-04')?.count).toBe(1);
    expect(result.current.gstSummary.monthlyArr.find(m => m.ym === '2025-05')?.count).toBe(1);
  });

  it('groups multiple invoices in the same month', () => {
    const inv1 = makeInvoice({ id: 's1', date: '2025-04-15' });
    const inv2 = makeInvoice({ id: 's2', date: '2025-04-20' });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [inv1, inv2], parties: [], products: [] } as unknown as Company,
    })));
    expect(result.current.gstSummary.monthlyArr.find(m => m.ym === '2025-04')?.count).toBe(2);
  });

  it('skips invoices with no date', () => {
    const inv = makeInvoice({ id: 's1', date: '' });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [inv], parties: [], products: [] } as unknown as Company,
    })));
    expect(result.current.gstSummary.monthlyArr).toHaveLength(0);
  });

  it('includes ALL transaction types (sale + purchase + quotation + credit_note + debit_note)', () => {
    const sale = makeInvoice({ id: 's1', date: '2025-04-15', transactionType: 'sale' });
    const purchase = makeInvoice({ id: 'p1', date: '2025-04-16', transactionType: 'purchase' });
    const quote = makeInvoice({ id: 'q1', date: '2025-04-17', transactionType: 'quotation' });
    const credit = makeInvoice({ id: 'c1', date: '2025-04-18', transactionType: 'credit_note' });
    const debit = makeInvoice({ id: 'd1', date: '2025-04-19', transactionType: 'debit_note' });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [sale, purchase, quote, credit, debit], parties: [], products: [] } as unknown as Company,
    })));
    expect(result.current.gstSummary.monthlyArr.find(m => m.ym === '2025-04')?.count).toBe(5);
  });
});

describe('useLedgerAggregations — ledgerStats', () => {
  it('returns empty partiesInLedger for an empty ledger', () => {
    const { result } = renderHook(() => useLedgerAggregations(makeInput()));
    expect(result.current.ledgerStats.partiesInLedger).toEqual([]);
    expect(result.current.ledgerStats.chipCounts).toEqual({ all: 0, paid: 0, unpaid: 0, partial: 0, overdue: 0 });
  });

  it('collects unique buyerNames into partiesInLedger', () => {
    const inv1 = makeInvoice({ id: 's1', buyerName: 'Alice' });
    const inv2 = makeInvoice({ id: 's2', buyerName: 'Bob' });
    const inv3 = makeInvoice({ id: 's3', buyerName: 'Alice' }); 
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [inv1, inv2, inv3], parties: [], products: [] } as unknown as Company,
    })));
    expect(result.current.ledgerStats.partiesInLedger).toEqual(expect.arrayContaining(['Alice', 'Bob']));
    expect(result.current.ledgerStats.partiesInLedger).toHaveLength(2);
  });

  it('skips empty/whitespace buyerNames', () => {
    const inv1 = makeInvoice({ id: 's1', buyerName: 'Alice' });
    const inv2 = makeInvoice({ id: 's2', buyerName: '   ' });
    const inv3 = makeInvoice({ id: 's3', buyerName: '' });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [inv1, inv2, inv3], parties: [], products: [] } as unknown as Company,
    })));
    expect(result.current.ledgerStats.partiesInLedger).toEqual(['Alice']);
  });

  it('chipCounts.all counts sales-side transactions (sale + credit_note + debit_note)', () => {
    const sale = makeInvoice({ id: 's1', transactionType: 'sale' });
    const credit = makeInvoice({ id: 'c1', transactionType: 'credit_note' });
    const debit = makeInvoice({ id: 'd1', transactionType: 'debit_note' });
    const purchase = makeInvoice({ id: 'p1', transactionType: 'purchase' });
    const quote = makeInvoice({ id: 'q1', transactionType: 'quotation' });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [sale, credit, debit, purchase, quote], parties: [], products: [] } as unknown as Company,
    })));
    expect(result.current.ledgerStats.chipCounts.all).toBe(3); 
  });

  it('chipCounts.all counts only quotations when showQuotationsOnly=true', () => {
    const sale = makeInvoice({ id: 's1', transactionType: 'sale' });
    const quote = makeInvoice({ id: 'q1', transactionType: 'quotation' });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [sale, quote], parties: [], products: [] } as unknown as Company,
      showQuotationsOnly: true,
    })));
    expect(result.current.ledgerStats.chipCounts.all).toBe(1);
  });

  it('chipCounts.paid counts sales-side Paid invoices', () => {
    const paid = makeInvoice({ id: 'p1' });
    (paid._totals as { status: string }).status = 'Paid';
    const unpaid = makeInvoice({ id: 'u1' });
    (unpaid._totals as { status: string }).status = 'Unpaid';
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [paid, unpaid], parties: [], products: [] } as unknown as Company,
    })));
    expect(result.current.ledgerStats.chipCounts.paid).toBe(1);
    expect(result.current.ledgerStats.chipCounts.unpaid).toBe(1);
  });

  it('chipCounts.partial counts Partial status', () => {
    const partial = makeInvoice({ id: 'p1' });
    (partial._totals as { status: string; balance: number }).status = 'Partial';
    (partial._totals as { balance: number }).balance = 50;
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [partial], parties: [], products: [] } as unknown as Company,
    })));
    expect(result.current.ledgerStats.chipCounts.partial).toBe(1);
  });

  it('chipCounts.overdue counts invoices past due date with balance > 0', () => {
    const overdue = makeInvoice({ id: 'o1', date: '2025-01-15', dueDate: '2025-02-01' });
    (overdue._totals as { status: string; balance: number }).status = 'Unpaid';
    (overdue._totals as { balance: number }).balance = 100;
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [overdue], parties: [], products: [] } as unknown as Company,
    })));
    expect(result.current.ledgerStats.chipCounts.overdue).toBe(1);
  });

  it('chipCounts.overdue does NOT count invoices due TODAY (date-only comparison)', () => {
    const dueToday = makeInvoice({ id: 'dt1', date: '2025-05-15', dueDate: '2025-06-15' });
    (dueToday._totals as { status: string; balance: number }).status = 'Unpaid';
    (dueToday._totals as { balance: number }).balance = 100;
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [dueToday], parties: [], products: [] } as unknown as Company,
    })));
    expect(result.current.ledgerStats.chipCounts.overdue).toBe(0);
  });

  it('chipCounts.overdue uses date+30days fallback when dueDate is empty', () => {
    const noDue = makeInvoice({ id: 'nd1', date: '2025-01-15', dueDate: '' });
    (noDue._totals as { status: string; balance: number }).status = 'Unpaid';
    (noDue._totals as { balance: number }).balance = 100;
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [noDue], parties: [], products: [] } as unknown as Company,
    })));
    expect(result.current.ledgerStats.chipCounts.overdue).toBe(1);
  });

  it('chipCounts.overdue skips invoices with balance = 0', () => {
    const paid = makeInvoice({ id: 'pd1', date: '2025-01-15', dueDate: '2025-02-01' });
    (paid._totals as { status: string; balance: number }).status = 'Paid';
    (paid._totals as { balance: number }).balance = 0;
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [paid], parties: [], products: [] } as unknown as Company,
    })));
    expect(result.current.ledgerStats.chipCounts.overdue).toBe(0);
  });
});

describe('useLedgerAggregations — gstSummary', () => {
  it('returns zero totals for an empty ledger', () => {
    const { result } = renderHook(() => useLedgerAggregations(makeInput()));
    expect(result.current.gstSummary.totalCgst).toBe(0);
    expect(result.current.gstSummary.totalSgst).toBe(0);
    expect(result.current.gstSummary.totalIgst).toBe(0);
    expect(result.current.gstSummary.totalTax).toBe(0);
  });

  it('sums CGST + SGST + IGST into totalTax', () => {
    const inv = makeInvoice();
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [inv], parties: [], products: [] } as unknown as Company,
    })));
    expect(result.current.gstSummary.totalTax).toBe(
      result.current.gstSummary.totalCgst +
      result.current.gstSummary.totalSgst +
      result.current.gstSummary.totalIgst,
    );
  });

  it('splits output and input tax correctly', () => {
    const sale = makeInvoice({ id: 's1', transactionType: 'sale' });
    const purchase = makeInvoice({ id: 'p1', transactionType: 'purchase' });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [sale, purchase], parties: [], products: [] } as unknown as Company,
    })));
    expect(result.current.gstSummary.outputTaxTotal).toBeGreaterThan(0);
    expect(result.current.gstSummary.inputTaxTotal).toBeGreaterThan(0);
  });

  it('computes netPayable as output - input', () => {
    const sale = makeInvoice({ id: 's1', transactionType: 'sale' });
    const purchase = makeInvoice({ id: 'p1', transactionType: 'purchase' });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [sale, purchase], parties: [], products: [] } as unknown as Company,
    })));
    expect(result.current.gstSummary.netPayableCgst).toBeCloseTo(
      result.current.gstSummary.outputCgst - result.current.gstSummary.inputCgst, 1,
    );
  });

  it('includes monthlyArr entries for invoices with dates', () => {
    const inv = makeInvoice({ date: '2025-04-15' });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [inv], parties: [], products: [] } as unknown as Company,
    })));
    expect(result.current.gstSummary.monthlyArr.length).toBeGreaterThan(0);
    expect(result.current.gstSummary.monthlyArr.some(m => m.ym === '2025-04')).toBe(true);
  });

  it('monthlyArr is sorted by ym DESC', () => {
    const inv1 = makeInvoice({ id: 's1', date: '2025-04-15' });
    const inv2 = makeInvoice({ id: 's2', date: '2025-06-10' });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [inv1, inv2], parties: [], products: [] } as unknown as Company,
    })));
    const yms = result.current.gstSummary.monthlyArr.map(m => m.ym);
    expect(yms[0]).toBe('2025-06');
    expect(yms[1]).toBe('2025-04');
  });

  it('monthlyArr.totalTax includes cess', () => {
    const inv = makeInvoice({ id: 's1', date: '2025-04-15' });
    (inv._totals as { totalCess?: number }).totalCess = 10;
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [inv], parties: [], products: [] } as unknown as Company,
    })));
    const apr = result.current.gstSummary.monthlyArr.find(m => m.ym === '2025-04')!;
    expect(apr.cess).toBe(10);
    expect(apr.totalTax).toBe(apr.cgst + apr.sgst + apr.igst + apr.cess);
  });

  it('credit_note subtracts from output tax (sign -1)', () => {
    const sale = makeInvoice({ id: 's1', transactionType: 'sale' });
    const credit = makeInvoice({ id: 'c1', transactionType: 'credit_note' });
    const { result: onlySale } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [sale], parties: [], products: [] } as unknown as Company,
    })));
    const { result: withCredit } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [sale, credit], parties: [], products: [] } as unknown as Company,
    })));
    expect(withCredit.current.gstSummary.outputCgst).toBeLessThan(onlySale.current.gstSummary.outputCgst);
  });

  it('debit_note adds to output tax (sign +1, sales-side supplementary)', () => {
    const sale = makeInvoice({ id: 's1', transactionType: 'sale' });
    const debit = makeInvoice({ id: 'd1', transactionType: 'debit_note' });
    const { result: onlySale } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [sale], parties: [], products: [] } as unknown as Company,
    })));
    const { result: withDebit } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [sale, debit], parties: [], products: [] } as unknown as Company,
    })));
    expect(withDebit.current.gstSummary.outputCgst).toBeGreaterThan(onlySale.current.gstSummary.outputCgst);
  });

  it('purchase_debit_note subtracts from input tax (sign -1)', () => {
    const purchase = makeInvoice({ id: 'p1', transactionType: 'purchase' });
    const pDebit = makeInvoice({ id: 'pd1', transactionType: 'purchase_debit_note' });
    const { result: onlyPurchase } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [purchase], parties: [], products: [] } as unknown as Company,
    })));
    const { result: withPDebit } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [purchase, pDebit], parties: [], products: [] } as unknown as Company,
    })));
    expect(withPDebit.current.gstSummary.inputCgst).toBeLessThan(onlyPurchase.current.gstSummary.inputCgst);
  });

  it('filters by Indian FY year (Apr-Dec = same calendar year, Jan-Mar = previous calendar year)', () => {
    const apr2024 = makeInvoice({ id: 'a1', date: '2024-04-15' });
    const jan2025 = makeInvoice({ id: 'j1', date: '2025-01-15' });
    const apr2025 = makeInvoice({ id: 'a2', date: '2025-04-15' }); 
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [apr2024, jan2025, apr2025], parties: [], products: [] } as unknown as Company,
      gstFilter: { year: '2024', month: '', quarter: '' },
    })));
    expect(result.current.gstSummary.invoiceCount).toBe(2);
  });

  it('filters by calendar month (YYYY-MM)', () => {
    const apr = makeInvoice({ id: 'a1', date: '2025-04-15' });
    const may = makeInvoice({ id: 'm1', date: '2025-05-15' });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [apr, may], parties: [], products: [] } as unknown as Company,
      gstFilter: { year: '', month: '2025-04', quarter: '' },
    })));
    expect(result.current.gstSummary.invoiceCount).toBe(1);
  });

  it('filters by Indian FY quarter (Q1=Apr-Jun, Q2=Jul-Sep, Q3=Oct-Dec, Q4=Jan-Mar)', () => {
    const apr = makeInvoice({ id: 'a1', date: '2025-04-15' }); 
    const jul = makeInvoice({ id: 'j1', date: '2025-07-15' }); 
    const oct = makeInvoice({ id: 'o1', date: '2025-10-15' }); 
    const jan = makeInvoice({ id: 'j2', date: '2026-01-15' }); 
    const { result: q1 } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [apr, jul, oct, jan], parties: [], products: [] } as unknown as Company,
      gstFilter: { year: '2025', month: '', quarter: '1' },
    })));
    expect(q1.current.gstSummary.invoiceCount).toBe(1); 
    const { result: q4 } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [apr, jul, oct, jan], parties: [], products: [] } as unknown as Company,
      gstFilter: { year: '2025', month: '', quarter: '4' },
    })));
    expect(q4.current.gstSummary.invoiceCount).toBe(1); 
  });

  it('exposes outputPaid + outputOutstanding separately from inputPaid + inputOutstanding', () => {
    const sale = makeInvoice({ id: 's1', transactionType: 'sale', amountPaid: 50 });
    const purchase = makeInvoice({ id: 'p1', transactionType: 'purchase', amountPaid: 30 });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [sale, purchase], parties: [], products: [] } as unknown as Company,
    })));
    expect((result.current.gstSummary as unknown as { outputPaid: number; inputPaid: number }).outputPaid).toBeGreaterThan(0);
    expect((result.current.gstSummary as unknown as { outputPaid: number; inputPaid: number }).inputPaid).toBeGreaterThan(0);
  });

  it('outputTaxTotal = output CGST + SGST + IGST + Cess (rounded)', () => {
    const sale = makeInvoice({ id: 's1', transactionType: 'sale' });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [sale], parties: [], products: [] } as unknown as Company,
    })));
    const s = result.current.gstSummary;
    expect(s.outputTaxTotal).toBe(Math.round((s.outputCgst + s.outputSgst + s.outputIgst + s.outputCess) * 100) / 100);
  });

  it('inputTaxTotal = input CGST + SGST + IGST + Cess (rounded)', () => {
    const purchase = makeInvoice({ id: 'p1', transactionType: 'purchase' });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [purchase], parties: [], products: [] } as unknown as Company,
    })));
    const s = result.current.gstSummary;
    expect(s.inputTaxTotal).toBe(Math.round((s.inputCgst + s.inputSgst + s.inputIgst + s.inputCess) * 100) / 100);
  });
});

describe('useLedgerAggregations — filteredLedger', () => {
  it('returns empty array for an empty ledger', () => {
    const { result } = renderHook(() => useLedgerAggregations(makeInput()));
    expect(result.current.filteredLedger).toEqual([]);
  });

  it('includes sale invoices by default', () => {
    const inv = makeInvoice({ id: 's1', transactionType: 'sale' });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [inv], parties: [], products: [] } as unknown as Company,
    })));
    expect(result.current.filteredLedger).toHaveLength(1);
  });

  it('includes credit_note invoices by default', () => {
    const credit = makeInvoice({ id: 'c1', transactionType: 'credit_note' });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [credit], parties: [], products: [] } as unknown as Company,
    })));
    expect(result.current.filteredLedger).toHaveLength(1);
  });

  it('includes debit_note invoices by default', () => {
    const debit = makeInvoice({ id: 'd1', transactionType: 'debit_note' });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [debit], parties: [], products: [] } as unknown as Company,
    })));
    expect(result.current.filteredLedger).toHaveLength(1);
  });

  it('excludes purchase invoices by default', () => {
    const purchase = makeInvoice({ id: 'p1', transactionType: 'purchase' });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [purchase], parties: [], products: [] } as unknown as Company,
    })));
    expect(result.current.filteredLedger).toHaveLength(0);
  });

  it('excludes quotation invoices by default', () => {
    const quote = makeInvoice({ id: 'q1', transactionType: 'quotation' });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [quote], parties: [], products: [] } as unknown as Company,
    })));
    expect(result.current.filteredLedger).toHaveLength(0);
  });

  it('includes ONLY quotations when showQuotationsOnly=true', () => {
    const sale = makeInvoice({ id: 's1', transactionType: 'sale' });
    const quote = makeInvoice({ id: 'q1', transactionType: 'quotation' });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [sale, quote], parties: [], products: [] } as unknown as Company,
      showQuotationsOnly: true,
    })));
    expect(result.current.filteredLedger).toHaveLength(1);
    expect(result.current.filteredLedger[0].id).toBe('q1');
  });

  it('filters by year (substring match on date)', () => {
    const inv1 = makeInvoice({ id: 's1', date: '2024-04-15' });
    const inv2 = makeInvoice({ id: 's2', date: '2025-04-15' });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [inv1, inv2], parties: [], products: [] } as unknown as Company,
      ledgerFilter: { query: '', year: '2025', month: '', status: '' },
    })));
    expect(result.current.filteredLedger).toHaveLength(1);
    expect(result.current.filteredLedger[0].id).toBe('s2');
  });

  it('filters by month (YYYY-MM substring match on date)', () => {
    const inv1 = makeInvoice({ id: 's1', date: '2025-04-15' });
    const inv2 = makeInvoice({ id: 's2', date: '2025-05-15' });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [inv1, inv2], parties: [], products: [] } as unknown as Company,
      ledgerFilter: { query: '', year: '', month: '04', status: '' },
    })));
    expect(result.current.filteredLedger).toHaveLength(1);
    expect(result.current.filteredLedger[0].id).toBe('s1');
  });

  it('filters by query (invoice number)', () => {
    const inv1 = makeInvoice({ id: 's1', invoiceNumber: 'INV-001' });
    const inv2 = makeInvoice({ id: 's2', invoiceNumber: 'INV-002' });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [inv1, inv2], parties: [], products: [] } as unknown as Company,
      debouncedLedgerQuery: 'INV-001',
    })));
    expect(result.current.filteredLedger).toHaveLength(1);
    expect(result.current.filteredLedger[0].id).toBe('s1');
  });

  it('filters by query (buyerName)', () => {
    const inv1 = makeInvoice({ id: 's1', buyerName: 'Alice' });
    const inv2 = makeInvoice({ id: 's2', buyerName: 'Bob' });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [inv1, inv2], parties: [], products: [] } as unknown as Company,
      debouncedLedgerQuery: 'alice',
    })));
    expect(result.current.filteredLedger).toHaveLength(1);
    expect(result.current.filteredLedger[0].id).toBe('s1');
  });

  it('filters by query (item description)', () => {
    const inv1 = makeInvoice({ id: 's1', items: [{ id: 'i1', description: 'Widget', hsn: '998314', quantity: 2, unit: 'Nos', price: 100, cgst: 9, sgst: 9, igst: 0 }] });
    const inv2 = makeInvoice({ id: 's2', items: [{ id: 'i2', description: 'Gadget', hsn: '998314', quantity: 1, unit: 'Nos', price: 200, cgst: 18, sgst: 18, igst: 0 }] });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [inv1, inv2], parties: [], products: [] } as unknown as Company,
      debouncedLedgerQuery: 'widget',
    })));
    expect(result.current.filteredLedger).toHaveLength(1);
    expect(result.current.filteredLedger[0].id).toBe('s1');
  });

  it('filters by query (sellerName)', () => {
    const inv1 = makeInvoice({ id: 's1', sellerName: 'Acme Corp' });
    const inv2 = makeInvoice({ id: 's2', sellerName: 'Beta LLC' });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [inv1, inv2], parties: [], products: [] } as unknown as Company,
      debouncedLedgerQuery: 'acme',
    })));
    expect(result.current.filteredLedger).toHaveLength(1);
    expect(result.current.filteredLedger[0].id).toBe('s1');
  });

  it('returns empty when query matches nothing', () => {
    const inv = makeInvoice({ id: 's1' });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [inv], parties: [], products: [] } as unknown as Company,
      debouncedLedgerQuery: 'zzznomatch',
    })));
    expect(result.current.filteredLedger).toHaveLength(0);
  });

  it('filters by status (Paid)', () => {
    const paid = makeInvoice({ id: 'p1' });
    (paid._totals as { status: string }).status = 'Paid';
    const unpaid = makeInvoice({ id: 'u1' });
    (unpaid._totals as { status: string }).status = 'Unpaid';
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [paid, unpaid], parties: [], products: [] } as unknown as Company,
      ledgerFilter: { query: '', year: '', month: '', status: 'Paid' },
    })));
    expect(result.current.filteredLedger).toHaveLength(1);
    expect(result.current.filteredLedger[0].id).toBe('p1');
  });

  it('filters by status (Unpaid)', () => {
    const paid = makeInvoice({ id: 'p1' });
    (paid._totals as { status: string }).status = 'Paid';
    const unpaid = makeInvoice({ id: 'u1' });
    (unpaid._totals as { status: string }).status = 'Unpaid';
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [paid, unpaid], parties: [], products: [] } as unknown as Company,
      ledgerFilter: { query: '', year: '', month: '', status: 'Unpaid' },
    })));
    expect(result.current.filteredLedger).toHaveLength(1);
    expect(result.current.filteredLedger[0].id).toBe('u1');
  });

  it('filters by status (overdue) using isInvoiceOverdue', () => {
    const overdue = makeInvoice({ id: 'o1', date: '2025-01-15', dueDate: '2025-02-01' });
    (overdue._totals as { status: string; balance: number }).status = 'Unpaid';
    (overdue._totals as { balance: number }).balance = 100;
    const notOverdue = makeInvoice({ id: 'n1', date: '2025-06-15', dueDate: '2025-12-31' });
    (notOverdue._totals as { status: string; balance: number }).status = 'Unpaid';
    (notOverdue._totals as { balance: number }).balance = 100;
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [overdue, notOverdue], parties: [], products: [] } as unknown as Company,
      ledgerFilter: { query: '', year: '', month: '', status: 'overdue' },
    })));
    expect(result.current.filteredLedger).toHaveLength(1);
    expect(result.current.filteredLedger[0].id).toBe('o1');
  });

  it('filters by selectedStatementParty (case-insensitive buyerName match)', () => {
    const inv1 = makeInvoice({ id: 's1', buyerName: 'Alice' });
    const inv2 = makeInvoice({ id: 's2', buyerName: 'Bob' });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [inv1, inv2], parties: [], products: [] } as unknown as Company,
      selectedStatementParty: 'alice',
    })));
    expect(result.current.filteredLedger).toHaveLength(1);
    expect(result.current.filteredLedger[0].id).toBe('s1');
  });

  it('sorts by date_desc when ledgerSort is "date_desc"', () => {
    const older = makeInvoice({ id: 'o1', date: '2025-01-15' });
    const newer = makeInvoice({ id: 'n1', date: '2025-05-15' });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [older, newer], parties: [], products: [] } as unknown as Company,
      ledgerSort: 'date_desc',
    })));
    expect(result.current.filteredLedger[0].id).toBe('n1');
    expect(result.current.filteredLedger[1].id).toBe('o1');
  });

  it('sorts by date_asc when ledgerSort is "date_asc"', () => {
    const older = makeInvoice({ id: 'o1', date: '2025-01-15' });
    const newer = makeInvoice({ id: 'n1', date: '2025-05-15' });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [older, newer], parties: [], products: [] } as unknown as Company,
      ledgerSort: 'date_asc',
    })));
    expect(result.current.filteredLedger[0].id).toBe('o1');
    expect(result.current.filteredLedger[1].id).toBe('n1');
  });

  it('sorts by bill_asc when ledgerSort is "bill_asc" (numeric)', () => {
    const inv1 = makeInvoice({ id: 'a', invoiceNumber: 'INV-002' });
    const inv2 = makeInvoice({ id: 'b', invoiceNumber: 'INV-001' });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [inv1, inv2], parties: [], products: [] } as unknown as Company,
      ledgerSort: 'bill_asc',
    })));
    expect(result.current.filteredLedger[0].id).toBe('b');
    expect(result.current.filteredLedger[1].id).toBe('a');
  });

  it('sorts by bill_desc when ledgerSort is "bill_desc" (numeric)', () => {
    const inv1 = makeInvoice({ id: 'a', invoiceNumber: 'INV-001' });
    const inv2 = makeInvoice({ id: 'b', invoiceNumber: 'INV-002' });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [inv1, inv2], parties: [], products: [] } as unknown as Company,
      ledgerSort: 'bill_desc',
    })));
    expect(result.current.filteredLedger[0].id).toBe('b');
    expect(result.current.filteredLedger[1].id).toBe('a');
  });

  it('uses LRU cache for repeated filter calls (same result reference)', () => {
    const inv = makeInvoice({ id: 's1' });
    const input = makeInput({
      activeCompany: { ledger: [inv], parties: [], products: [] } as unknown as Company,
    });
    const { result, rerender } = renderHook(() => useLedgerAggregations(input));
    const first = result.current.filteredLedger;
    rerender();
    expect(result.current.filteredLedger).toBe(first);
  });

  it('computes filteredLedgerTotal + filteredLedgerBalance from the filtered set', () => {
    const inv1 = makeInvoice({ id: 's1' });
    const inv2 = makeInvoice({ id: 's2' });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [inv1, inv2], parties: [], products: [] } as unknown as Company,
    })));
    expect(result.current.filteredLedgerTotal).toBeGreaterThan(0);
    expect(result.current.filteredLedgerBalance).toBeGreaterThanOrEqual(0);
  });

  it('filteredLedgerTotal = 0 for empty ledger', () => {
    const { result } = renderHook(() => useLedgerAggregations(makeInput()));
    expect(result.current.filteredLedgerTotal).toBe(0);
    expect(result.current.filteredLedgerBalance).toBe(0);
  });
});

describe('useLedgerAggregations — filteredPurchases', () => {
  it('returns empty array when there are no purchases', () => {
    const sale = makeInvoice({ id: 's1', transactionType: 'sale' });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [sale], parties: [], products: [] } as unknown as Company,
    })));
    expect(result.current.filteredPurchases).toEqual([]);
  });

  it('includes purchase invoices', () => {
    const purchase = makeInvoice({ id: 'p1', transactionType: 'purchase' });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [purchase], parties: [], products: [] } as unknown as Company,
    })));
    expect(result.current.filteredPurchases).toHaveLength(1);
  });

  it('includes purchase_debit_note invoices', () => {
    const pDebit = makeInvoice({ id: 'pd1', transactionType: 'purchase_debit_note' });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [pDebit], parties: [], products: [] } as unknown as Company,
    })));
    expect(result.current.filteredPurchases).toHaveLength(1);
  });

  it('sign-flips monetary fields for purchase_debit_note (negative display)', () => {
    const pDebit = makeInvoice({ id: 'pd1', transactionType: 'purchase_debit_note' });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [pDebit], parties: [], products: [] } as unknown as Company,
    })));
    const t = result.current.filteredPurchases[0]._totals!;
    expect(t.grandTotal).toBeLessThan(0);
    expect(t.subTotal).toBeLessThan(0);
    expect(t.totalCgst).toBeLessThan(0);
  });

  it('does NOT sign-flip regular purchase invoices', () => {
    const purchase = makeInvoice({ id: 'p1', transactionType: 'purchase' });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [purchase], parties: [], products: [] } as unknown as Company,
    })));
    const t = result.current.filteredPurchases[0]._totals!;
    expect(t.grandTotal).toBeGreaterThan(0);
  });

  it('filters by query (sellerName)', () => {
    const p1 = makeInvoice({ id: 'p1', transactionType: 'purchase', sellerName: 'Vendor A' });
    const p2 = makeInvoice({ id: 'p2', transactionType: 'purchase', sellerName: 'Vendor B' });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [p1, p2], parties: [], products: [] } as unknown as Company,
      debouncedLedgerQuery: 'vendor a',
    })));
    expect(result.current.filteredPurchases).toHaveLength(1);
    expect(result.current.filteredPurchases[0].id).toBe('p1');
  });

  it('filters by year', () => {
    const p1 = makeInvoice({ id: 'p1', transactionType: 'purchase', date: '2024-04-15' });
    const p2 = makeInvoice({ id: 'p2', transactionType: 'purchase', date: '2025-04-15' });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [p1, p2], parties: [], products: [] } as unknown as Company,
      ledgerFilter: { query: '', year: '2025', month: '', status: '' },
    })));
    expect(result.current.filteredPurchases).toHaveLength(1);
    expect(result.current.filteredPurchases[0].id).toBe('p2');
  });

  it('sorts by date DESC', () => {
    const older = makeInvoice({ id: 'o1', transactionType: 'purchase', date: '2025-01-15' });
    const newer = makeInvoice({ id: 'n1', transactionType: 'purchase', date: '2025-05-15' });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [older, newer], parties: [], products: [] } as unknown as Company,
    })));
    expect(result.current.filteredPurchases[0].id).toBe('n1');
    expect(result.current.filteredPurchases[1].id).toBe('o1');
  });
});

describe('useLedgerAggregations — purchaseStats', () => {
  it('returns zero stats for an empty ledger', () => {
    const { result } = renderHook(() => useLedgerAggregations(makeInput()));
    expect(result.current.purchaseStats.totalPurchases).toBe(0);
    expect(result.current.purchaseStats.totalItc).toBe(0);
    expect(result.current.purchaseStats.count).toBe(0);
  });

  it('sums totalPurchases from purchase invoices', () => {
    const purchase = makeInvoice({ id: 'p1', transactionType: 'purchase' });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [purchase], parties: [], products: [] } as unknown as Company,
    })));
    expect(result.current.purchaseStats.totalPurchases).toBeGreaterThan(0);
    expect(result.current.purchaseStats.count).toBe(1);
  });

  it('excludes sale invoices from purchaseStats', () => {
    const sale = makeInvoice({ id: 's1', transactionType: 'sale' });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [sale], parties: [], products: [] } as unknown as Company,
    })));
    expect(result.current.purchaseStats.totalPurchases).toBe(0);
    expect(result.current.purchaseStats.count).toBe(0);
  });

  it('subtracts purchase_debit_note from totalPurchases (sign -1)', () => {
    const purchase = makeInvoice({ id: 'p1', transactionType: 'purchase' });
    const pDebit = makeInvoice({ id: 'pd1', transactionType: 'purchase_debit_note' });
    const { result: onlyPurchase } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [purchase], parties: [], products: [] } as unknown as Company,
    })));
    const { result: withPDebit } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [purchase, pDebit], parties: [], products: [] } as unknown as Company,
    })));
    expect(withPDebit.current.purchaseStats.totalPurchases).toBeLessThan(onlyPurchase.current.purchaseStats.totalPurchases);
  });

  it('totalItc = totalItcCgst + totalItcSgst + totalItcIgst', () => {
    const purchase = makeInvoice({ id: 'p1', transactionType: 'purchase' });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [purchase], parties: [], products: [] } as unknown as Company,
    })));
    expect(result.current.purchaseStats.totalItc).toBe(
      result.current.purchaseStats.totalItcCgst +
      result.current.purchaseStats.totalItcSgst +
      result.current.purchaseStats.totalItcIgst,
    );
  });

  it('applies gstFilter.year (Indian FY)', () => {
    const apr2024 = makeInvoice({ id: 'a1', transactionType: 'purchase', date: '2024-04-15' });
    const apr2025 = makeInvoice({ id: 'a2', transactionType: 'purchase', date: '2025-04-15' });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [apr2024, apr2025], parties: [], products: [] } as unknown as Company,
      gstFilter: { year: '2024', month: '', quarter: '' },
    })));
    expect(result.current.purchaseStats.count).toBe(1);
  });

  it('applies gstFilter.month', () => {
    const apr = makeInvoice({ id: 'a1', transactionType: 'purchase', date: '2025-04-15' });
    const may = makeInvoice({ id: 'm1', transactionType: 'purchase', date: '2025-05-15' });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [apr, may], parties: [], products: [] } as unknown as Company,
      gstFilter: { year: '', month: '2025-04', quarter: '' },
    })));
    expect(result.current.purchaseStats.count).toBe(1);
  });

  it('applies gstFilter.quarter', () => {
    const apr = makeInvoice({ id: 'a1', transactionType: 'purchase', date: '2025-04-15' }); 
    const jul = makeInvoice({ id: 'j1', transactionType: 'purchase', date: '2025-07-15' }); 
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [apr, jul], parties: [], products: [] } as unknown as Company,
      gstFilter: { year: '2025', month: '', quarter: '1' },
    })));
    expect(result.current.purchaseStats.count).toBe(1);
  });

  it('sign-adjusts totalPaid + totalOutstanding for purchase_debit_note', () => {
    const purchase = makeInvoice({ id: 'p1', transactionType: 'purchase', amountPaid: 50 });
    const pDebit = makeInvoice({ id: 'pd1', transactionType: 'purchase_debit_note', amountPaid: 20 });
    const { result: onlyPurchase } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [purchase], parties: [], products: [] } as unknown as Company,
    })));
    const { result: withPDebit } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [purchase, pDebit], parties: [], products: [] } as unknown as Company,
    })));
    expect(withPDebit.current.purchaseStats.totalPaid).toBeLessThan(onlyPurchase.current.purchaseStats.totalPaid);
  });
});

describe('useLedgerAggregations — stockSummary', () => {
  it('returns empty rows for no products', () => {
    const { result } = renderHook(() => useLedgerAggregations(makeInput()));
    expect(result.current.stockSummary.rows).toEqual([]);
    expect(result.current.stockSummary.totalProducts).toBe(0);
    expect(result.current.stockSummary.totalStockValue).toBe(0);
    expect(result.current.stockSummary.lowStockCount).toBe(0);
  });

  it('counts totalProducts from companyProducts length', () => {
    const p1 = makeProduct({ id: 'p1' });
    const p2 = makeProduct({ id: 'p2' });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [], parties: [], products: [p1, p2] } as unknown as Company,
    })));
    expect(result.current.stockSummary.totalProducts).toBe(2);
  });

  it('opening stock comes from product.openingStock', () => {
    const p = makeProduct({ id: 'p1', openingStock: 50 });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [], parties: [], products: [p] } as unknown as Company,
    })));
    const row = result.current.stockSummary.rows[0];
    expect(row.opening).toBe(50);
    expect(row.current).toBe(50); 
  });

  it('sale decreases current stock', () => {
    const p = makeProduct({ id: 'p1', description: 'Widget', openingStock: 10 });
    const sale = makeInvoice({ id: 's1', transactionType: 'sale', items: [{ id: 'i1', description: 'Widget', hsn: '998314', quantity: 3, unit: 'Nos', price: 100, cgst: 9, sgst: 9, igst: 0 }] });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [sale], parties: [], products: [p] } as unknown as Company,
    })));
    const row = result.current.stockSummary.rows[0];
    expect(row.sold).toBe(3);
    expect(row.current).toBe(7); 
  });

  it('purchase increases current stock', () => {
    const p = makeProduct({ id: 'p1', description: 'Widget', openingStock: 10 });
    const purchase = makeInvoice({ id: 'p1', transactionType: 'purchase', items: [{ id: 'i1', description: 'Widget', hsn: '998314', quantity: 5, unit: 'Nos', price: 100, cgst: 9, sgst: 9, igst: 0 }] });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [purchase], parties: [], products: [p] } as unknown as Company,
    })));
    const row = result.current.stockSummary.rows[0];
    expect(row.purchased).toBe(5);
    expect(row.current).toBe(15); 
  });

  it('credit_note increases stock (customer return)', () => {
    const p = makeProduct({ id: 'p1', description: 'Widget', openingStock: 10 });
    const credit = makeInvoice({ id: 'c1', transactionType: 'credit_note', items: [{ id: 'i1', description: 'Widget', hsn: '998314', quantity: 2, unit: 'Nos', price: 100, cgst: 9, sgst: 9, igst: 0 }] });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [credit], parties: [], products: [p] } as unknown as Company,
    })));
    const row = result.current.stockSummary.rows[0];
    expect(row.purchased).toBe(2);
    expect(row.current).toBe(12); 
  });

  it('debit_note decreases stock (return to supplier)', () => {
    const p = makeProduct({ id: 'p1', description: 'Widget', openingStock: 10 });
    const debit = makeInvoice({ id: 'd1', transactionType: 'debit_note', items: [{ id: 'i1', description: 'Widget', hsn: '998314', quantity: 4, unit: 'Nos', price: 100, cgst: 9, sgst: 9, igst: 0 }] });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [debit], parties: [], products: [p] } as unknown as Company,
    })));
    const row = result.current.stockSummary.rows[0];
    expect(row.sold).toBe(4);
    expect(row.current).toBe(6); 
  });

  it('purchase_debit_note decreases stock (purchase return)', () => {
    const p = makeProduct({ id: 'p1', description: 'Widget', openingStock: 10 });
    const pDebit = makeInvoice({ id: 'pd1', transactionType: 'purchase_debit_note', items: [{ id: 'i1', description: 'Widget', hsn: '998314', quantity: 3, unit: 'Nos', price: 100, cgst: 9, sgst: 9, igst: 0 }] });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [pDebit], parties: [], products: [p] } as unknown as Company,
    })));
    const row = result.current.stockSummary.rows[0];
    expect(row.sold).toBe(3);
    expect(row.current).toBe(7); 
  });

  it('excludes quotation transactions from stock movements', () => {
    const p = makeProduct({ id: 'p1', description: 'Widget', openingStock: 10 });
    const quote = makeInvoice({ id: 'q1', transactionType: 'quotation', items: [{ id: 'i1', description: 'Widget', hsn: '998314', quantity: 5, unit: 'Nos', price: 100, cgst: 9, sgst: 9, igst: 0 }] });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [quote], parties: [], products: [p] } as unknown as Company,
    })));
    const row = result.current.stockSummary.rows[0];
    expect(row.sold).toBe(0);
    expect(row.purchased).toBe(0);
    expect(row.current).toBe(10);
  });

  it('converts quantity to baseUnit via conversionFactor', () => {
    const p = makeProduct({ id: 'p1', description: 'Widget', openingStock: 0, baseUnit: 'Nos', conversionFactor: 12 });
    const sale = makeInvoice({ id: 's1', transactionType: 'sale', items: [{ id: 'i1', description: 'Widget', hsn: '998314', quantity: 2, unit: 'Box', price: 100, cgst: 9, sgst: 9, igst: 0 }] });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [sale], parties: [], products: [p] } as unknown as Company,
    })));
    const row = result.current.stockSummary.rows[0];
    expect(row.sold).toBe(24); 
    expect(row.current).toBe(-24); 
  });

  it('defaults baseUnit to "nos" when product has no baseUnit', () => {
    const p = makeProduct({ id: 'p1', description: 'Widget', openingStock: 10, baseUnit: '' });
    const sale = makeInvoice({ id: 's1', transactionType: 'sale', items: [{ id: 'i1', description: 'Widget', hsn: '998314', quantity: 3, unit: 'Nos', price: 100, cgst: 9, sgst: 9, igst: 0 }] });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [sale], parties: [], products: [p] } as unknown as Company,
    })));
    const row = result.current.stockSummary.rows[0];
    expect(row.sold).toBe(3);
    expect(row.current).toBe(7);
  });

  it('lowStock=true when current <= reorderLevel (default 5)', () => {
    const p = makeProduct({ id: 'p1', description: 'Widget', openingStock: 3 });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [], parties: [], products: [p] } as unknown as Company,
    })));
    expect(result.current.stockSummary.rows[0].lowStock).toBe(true);
    expect(result.current.stockSummary.lowStockCount).toBe(1);
  });

  it('lowStock=false when current > reorderLevel', () => {
    const p = makeProduct({ id: 'p1', description: 'Widget', openingStock: 100 });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [], parties: [], products: [p] } as unknown as Company,
    })));
    expect(result.current.stockSummary.rows[0].lowStock).toBe(false);
    expect(result.current.stockSummary.lowStockCount).toBe(0);
  });

  it('per-product reorderLevel from customFields overrides default', () => {
    const p = makeProduct({ id: 'p1', description: 'Widget', openingStock: 8, customFields: { reorderLevel: '10' } as Record<string, string> });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [], parties: [], products: [p] } as unknown as Company,
    })));
    expect(result.current.stockSummary.rows[0].lowStock).toBe(true);
  });

  it('totalStockValue = sum of (current × price) for all products', () => {
    const p1 = makeProduct({ id: 'p1', description: 'A', openingStock: 10, price: 100 });
    const p2 = makeProduct({ id: 'p2', description: 'B', openingStock: 5, price: 50 });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [], parties: [], products: [p1, p2] } as unknown as Company,
    })));
    expect(result.current.stockSummary.totalStockValue).toBe(1250);
  });

  it('tracks branches from invoice.branchId', () => {
    const p = makeProduct({ id: 'p1', description: 'Widget', openingStock: 10 });
    const sale1 = makeInvoice({ id: 's1', transactionType: 'sale', branchId: 'main' } as Partial<Invoice>);
    const sale2 = makeInvoice({ id: 's2', transactionType: 'sale', branchId: 'mumbai' } as Partial<Invoice>);
    sale1.items = [{ id: 'i1', description: 'Widget', hsn: '998314', quantity: 1, unit: 'Nos', price: 100, cgst: 9, sgst: 9, igst: 0 }];
    sale2.items = [{ id: 'i2', description: 'Widget', hsn: '998314', quantity: 1, unit: 'Nos', price: 100, cgst: 9, sgst: 9, igst: 0 }];
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [sale1, sale2], parties: [], products: [p] } as unknown as Company,
    })));
    expect(result.current.stockSummary.branchIds).toEqual(expect.arrayContaining(['main', 'mumbai']));
  });

  it('defaults branchId to "main" when invoice has no branchId', () => {
    const p = makeProduct({ id: 'p1', description: 'Widget', openingStock: 10 });
    const sale = makeInvoice({ id: 's1', transactionType: 'sale' });
    sale.items = [{ id: 'i1', description: 'Widget', hsn: '998314', quantity: 1, unit: 'Nos', price: 100, cgst: 9, sgst: 9, igst: 0 }];
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [sale], parties: [], products: [p] } as unknown as Company,
    })));
    expect(result.current.stockSummary.branchIds).toContain('main');
  });

  it('tracks batch numbers from invoice.batchNo', () => {
    const p = makeProduct({ id: 'p1', description: 'Widget', openingStock: 10 });
    const sale = makeInvoice({ id: 's1', transactionType: 'sale' } as Partial<Invoice>);
    (sale as Invoice & { batchNo?: string }).batchNo = 'BATCH-001';
    sale.items = [{ id: 'i1', description: 'Widget', hsn: '998314', quantity: 1, unit: 'Nos', price: 100, cgst: 9, sgst: 9, igst: 0 }];
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [sale], parties: [], products: [p] } as unknown as Company,
    })));
    const row = result.current.stockSummary.rows[0];
    expect(row.batchCount).toBe(1);
  });

  it('skips items with empty description', () => {
    const p = makeProduct({ id: 'p1', description: 'Widget', openingStock: 10 });
    const sale = makeInvoice({ id: 's1', transactionType: 'sale', items: [{ id: 'i1', description: '', hsn: '998314', quantity: 5, unit: 'Nos', price: 100, cgst: 9, sgst: 9, igst: 0 }] });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [sale], parties: [], products: [p] } as unknown as Company,
    })));
    const row = result.current.stockSummary.rows[0];
    expect(row.sold).toBe(0); 
    expect(row.current).toBe(10);
  });

  it('computes per-branch stock breakdown', () => {
    const p = makeProduct({ id: 'p1', description: 'Widget', openingStock: 10 });
    const saleMain = makeInvoice({ id: 's1', transactionType: 'sale', branchId: 'main' } as Partial<Invoice>);
    saleMain.items = [{ id: 'i1', description: 'Widget', hsn: '998314', quantity: 3, unit: 'Nos', price: 100, cgst: 9, sgst: 9, igst: 0 }];
    const saleMumbai = makeInvoice({ id: 's2', transactionType: 'sale', branchId: 'mumbai' } as Partial<Invoice>);
    saleMumbai.items = [{ id: 'i2', description: 'Widget', hsn: '998314', quantity: 2, unit: 'Nos', price: 100, cgst: 9, sgst: 9, igst: 0 }];
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [saleMain, saleMumbai], parties: [], products: [p] } as unknown as Company,
    })));
    const row = result.current.stockSummary.rows[0];
    expect(row.branches['main'].sold).toBe(3);
    expect(row.branches['mumbai'].sold).toBe(2);
    expect(row.branches['main'].current).toBe(7); 
    expect(row.branches['mumbai'].current).toBe(8); 
  });
});

describe('useLedgerAggregations — QA 1.0.22 outward-basis fields', () => {
  it('outputTaxable/outputGrand/outputInvoiceCount include ONLY sales-side docs with credit-note sign (GSTR-1 basis)', () => {
    const sale = makeInvoice({ id: 's1', date: '2025-04-15', transactionType: 'sale' });
    const credit = makeInvoice({ id: 'c1', date: '2025-04-16', transactionType: 'credit_note' });
    const debit = makeInvoice({ id: 'd1', date: '2025-04-17', transactionType: 'debit_note' });
    const purchase = makeInvoice({ id: 'p1', date: '2025-04-18', transactionType: 'purchase' });
    const quote = makeInvoice({ id: 'q1', date: '2025-04-19', transactionType: 'quotation' });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [sale, credit, debit, purchase, quote], parties: [], products: [] } as unknown as Company,
    })));
    const gs = result.current.gstSummary;
    expect(gs.outputInvoiceCount).toBe(3);
    const saleTx = (sale._totals as { taxableAmount: number }).taxableAmount;
    const creditTx = (credit._totals as { taxableAmount: number }).taxableAmount;
    const debitTx = (debit._totals as { taxableAmount: number }).taxableAmount;
    expect(gs.outputTaxable).toBeCloseTo(saleTx - creditTx + debitTx, 5);
    const purchaseTx = (purchase._totals as { taxableAmount: number }).taxableAmount;
    const quoteTx = (quote._totals as { taxableAmount: number }).taxableAmount;
    expect(gs.totalTaxable).toBeCloseTo(saleTx + creditTx + debitTx + purchaseTx + quoteTx, 5);
    expect(gs.invoiceCount).toBe(5);
  });

  it('a purchases-only period reports output figures of 0 (never input tax leaking into outward cards)', () => {
    const purchase = makeInvoice({ id: 'p1', date: '2025-04-15', transactionType: 'purchase' });
    const { result } = renderHook(() => useLedgerAggregations(makeInput({
      activeCompany: { ledger: [purchase], parties: [], products: [] } as unknown as Company,
    })));
    const gs = result.current.gstSummary;
    expect(gs.outputTaxable).toBe(0);
    expect(gs.outputGrand).toBe(0);
    expect(gs.outputInvoiceCount).toBe(0);
    expect(gs.inputTaxTotal).toBeGreaterThan(0); 
  });
});
