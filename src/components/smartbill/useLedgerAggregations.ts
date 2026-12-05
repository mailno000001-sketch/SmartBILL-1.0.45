'use client';
 
import { useMemo } from 'react';
import {
  getCachedTotals,
  getInvoiceTotals,
  createLruCache,
  safeNum,
  round2,
  isInvoiceOverdue,
  createTrigramIndex,
  GST_RATE_CONFIG,
  dateToLocalISO,
  MS_PER_DAY,
  type SearchIndex,
} from '@/utils';
import { applyRule88aSetoff } from '@/utils/gst-returns';
import type { Company, Invoice, Product } from '@/types';

const DEFAULT_REORDER_LEVEL = GST_RATE_CONFIG.DEFAULT_REORDER_LEVEL;

function ledgerSignature(ledger: readonly Invoice[]): string {
  if (!ledger || ledger.length === 0) return '0';
  let revSum = 0;
  let totalSum = 0;
  for (let i = 0; i < ledger.length; i++) {
    const inv = ledger[i];
    const rev: string | number = (inv as Invoice & { _rev?: string | number })?._rev || (inv as Invoice & { updatedAt?: number })?.updatedAt || 0;
    revSum += typeof rev === 'number' ? rev : String(rev).length;
    totalSum += safeNum(inv?._totals?.grandTotal);
  }
  return `${ledger.length}:${revSum}:${Math.round(totalSum * 100)}`;
}

export interface LedgerAggregatesInput {
  activeCompany: Company | Record<string, unknown>;
  debouncedLedgerQuery: string;
  ledgerFilter: { query: string; year: string; month: string; status: string };
  ledgerSort: string;
  selectedStatementParty: string;
  showQuotationsOnly: boolean;
  gstFilter: { year: string; month: string; quarter: string };
}

export interface LedgerAggregatesResult {
  dashboardStats: { totalInvoices: number; totalRevenue: number; totalOutstanding: number; paidCount: number };
  dashboardChartData: { chartData: { month: string; total: number }[]; maxRev: number };
  ledgerStats: { partiesInLedger: string[]; chipCounts: { all: number; paid: number; unpaid: number; partial: number; overdue: number } };
  gstSummary: {
    totalCgst: number; totalSgst: number; totalIgst: number; totalTax: number;
    totalTaxable: number; totalGrand: number; totalPaid: number; totalOutstanding: number;
    outputCgst: number; outputSgst: number; outputIgst: number; outputCess: number;
    inputCgst: number; inputSgst: number; inputIgst: number; inputCess: number;
    netPayableCgst: number; netPayableSgst: number; netPayableIgst: number; netPayableCess: number;
    outputTaxTotal: number; inputTaxTotal: number;
    monthlyArr: Array<{ ym: string; cgst: number; sgst: number; igst: number; cess: number; taxable: number; grand: number; count: number; totalTax: number }>;
    invoiceCount: number;
  };
  filteredLedger: Invoice[];
  filteredLedgerTotal: number;
  filteredLedgerBalance: number;
  filteredPurchases: Invoice[];
  purchaseStats: {
    totalPurchases: number; totalItcCgst: number; totalItcSgst: number;
    totalItcIgst: number; totalItc: number; totalPaid: number; totalOutstanding: number; count: number;
  };
  stockSummary: {
    rows: Array<{ id: string; description: string; hsn: string; opening: number; purchased: number; sold: number; current: number; price: number; value: number; lowStock: boolean; batchCount: number; branches: Record<string, { purchased: number; sold: number; current: number }> }>;
    totalProducts: number;
    totalStockValue: number;
    lowStockCount: number;
    batchesMap: Record<string, Set<string>>;
    branchIds: string[];
  };
  ledgerSig: string;
}

export function useLedgerAggregations(input: LedgerAggregatesInput): LedgerAggregatesResult {
  const {
    activeCompany,
    debouncedLedgerQuery,
    ledgerFilter,
    ledgerSort,
    selectedStatementParty,
    showQuotationsOnly,
    gstFilter,
  } = input;

  const companyLedger = useMemo(
    () => (activeCompany.ledger || []) as Invoice[],
    [activeCompany],
  );
  const companyProducts = useMemo(
    () => (activeCompany.products || []) as Product[],
    [activeCompany],
  );

  const _ledgerAggregates = useMemo(() => {
    let totalRevenue = 0, totalOutstanding = 0, paidCount = 0;
    let salesPaid = 0, salesUnpaid = 0, salesPartial = 0, salesOverdue = 0, salesAll = 0;
    const monthlyBuckets: Record<string, Invoice[]> = {};
    const partiesSet = new Set<string>();
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const chartMonths: { key: string; label: string; total: number }[] = [];
    for (let i = 5; i >= 0; i--) { const d = new Date(now.getFullYear(), now.getMonth() - i, 1); chartMonths.push({ key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, label: d.toLocaleString('en-IN', { month: 'short' }), total: 0 }); }
    const chartMonthMap = new Map(chartMonths.map(m => [m.key, m]));
    for (let i = 0; i < companyLedger.length; i++) {
      const inv = companyLedger[i];
      const totals = inv._totals || getCachedTotals(inv);
      const tType = inv.transactionType || 'sale';
      const isSalesSide = tType === 'sale' || tType === 'credit_note' || tType === 'debit_note';
      if (isSalesSide) {
        const sign = tType === 'credit_note' ? -1 : 1;
        totalRevenue += totals.grandTotal * sign;
        totalOutstanding += totals.balance * sign;
        if (totals.status === 'Paid' && sign > 0) paidCount++;
      }
      if (inv.date) {
        const ym = inv.date.substring(0, 7);
        if (!monthlyBuckets[ym]) monthlyBuckets[ym] = [];
        monthlyBuckets[ym].push(inv);
        if (isSalesSide) {
          const cm = chartMonthMap.get(ym);
          if (cm) cm.total += totals.grandTotal * (tType === 'credit_note' ? -1 : 1);
        }
      }
      if (inv.buyerName && inv.buyerName.trim()) partiesSet.add(inv.buyerName);
      const inSalesScope = showQuotationsOnly ? tType === 'quotation' : (tType === 'sale' || tType === 'credit_note' || tType === 'debit_note');
      if (inSalesScope) {
        salesAll++;
        if (totals.status === 'Paid') salesPaid++;
        else if (totals.status === 'Unpaid') salesUnpaid++;
        else if (totals.status === 'Partial') salesPartial++;
        if (totals.balance > 0) {
          const dd = inv.dueDate || (inv.date ? dateToLocalISO(new Date(new Date(inv.date).getTime() + 30 * MS_PER_DAY)) : '');
          if (dd) {
            const dueMs = new Date(dd + 'T00:00:00').getTime();
            if (!isNaN(dueMs) && dueMs < startOfToday.getTime()) salesOverdue++;
          }
        }
      }
    }
    const chartData = chartMonths.map(m => ({ month: m.label, total: Math.round(m.total) }));
    const maxRev = Math.max(1, ...chartData.map(d => d.total));
    return {
      dashboardStats: { totalInvoices: companyLedger.length, totalRevenue, totalOutstanding, paidCount },
      ledgerByMonth: monthlyBuckets,
      dashboardChartData: { chartData, maxRev },
      ledgerStats: { partiesInLedger: Array.from(partiesSet), chipCounts: { all: salesAll, paid: salesPaid, unpaid: salesUnpaid, partial: salesPartial, overdue: salesOverdue } },
    };
  }, [companyLedger, showQuotationsOnly]);

  const dashboardStats = _ledgerAggregates.dashboardStats;
  const ledgerByMonth = _ledgerAggregates.ledgerByMonth;

  const ledgerSig = useMemo(() => ledgerSignature(companyLedger), [companyLedger]);

  const gstSummary = useMemo(() => {
    let totalCgst = 0, totalSgst = 0, totalIgst = 0, totalCess = 0, totalTaxable = 0, totalGrand = 0, totalPaid = 0, totalOutstanding = 0;
    let outputCgst = 0, outputSgst = 0, outputIgst = 0, outputCess = 0;
    let inputCgst = 0, inputSgst = 0, inputIgst = 0, inputCess = 0;
    let outputPaid = 0, outputOutstanding = 0, inputPaid = 0, inputOutstanding = 0;
    let outputTaxable = 0, outputGrand = 0, outputInvoiceCount = 0;
    const monthly: Record<string, { cgst: number; sgst: number; igst: number; cess: number; taxable: number; grand: number; count: number }> = {};
    const ymEntries = Object.entries(ledgerByMonth);
    ymEntries.forEach(([ym, invs]) => {
      if (gstFilter.year) {
        const yr = ym.substring(0, 4);
        const m = parseInt(ym.substring(5, 7), 10);
        const fyStart = m >= 4 ? yr : String(parseInt(yr, 10) - 1);
        if (fyStart !== gstFilter.year) return;
      }
      if (gstFilter.month && ym !== gstFilter.month) return;
      if (gstFilter.quarter) { const m = parseInt(ym.substring(5, 7), 10); const fyQuarter = Math.floor(((m + 8) % 12) / 3) + 1; if (String(fyQuarter) !== gstFilter.quarter) return; }
      invs.forEach(inv => {
        const t = inv._totals || getCachedTotals(inv);
        const tt = inv.transactionType || 'sale';
        const isSalesSide = tt === 'sale' || tt === 'credit_note' || tt === 'debit_note';
        const isPurchaseSide = tt === 'purchase' || tt === 'purchase_debit_note';
        const sign = tt === 'credit_note' ? -1 : 1;
        totalCgst += t.totalCgst; totalSgst += t.totalSgst; totalIgst += t.totalIgst; totalCess += (t.totalCess || 0);
        totalTaxable += t.taxableAmount; totalGrand += t.grandTotal; totalPaid += t.amountPaid; totalOutstanding += t.balance;
        if (isSalesSide) {
          outputCgst += t.totalCgst * sign; outputSgst += t.totalSgst * sign;
          outputIgst += t.totalIgst * sign; outputCess += (t.totalCess || 0) * sign;
          outputPaid += t.amountPaid * sign; outputOutstanding += t.balance * sign;
          outputTaxable += t.taxableAmount * sign;
          outputGrand += t.grandTotal * sign;
          outputInvoiceCount += 1;
        } else if (isPurchaseSide) {
          const pSign = tt === 'purchase_debit_note' ? -1 : 1;
          inputCgst += t.totalCgst * pSign; inputSgst += t.totalSgst * pSign;
          inputIgst += t.totalIgst * pSign; inputCess += (t.totalCess || 0) * pSign;
          inputPaid += t.amountPaid * pSign; inputOutstanding += t.balance * pSign;
        }
        if (!monthly[ym]) monthly[ym] = { cgst: 0, sgst: 0, igst: 0, cess: 0, taxable: 0, grand: 0, count: 0 };
        monthly[ym].cgst += t.totalCgst; monthly[ym].sgst += t.totalSgst; monthly[ym].igst += t.totalIgst;
        monthly[ym].cess += (t.totalCess || 0); monthly[ym].taxable += t.taxableAmount; monthly[ym].grand += t.grandTotal; monthly[ym].count += 1;
      });
    });
    const monthlyArr = Object.entries(monthly).sort((a, b) => a[0] < b[0] ? 1 : -1).map(([ym, v]) => ({ ym, ...v, totalTax: v.cgst + v.sgst + v.igst + v.cess }));
    return {
      totalCgst, totalSgst, totalIgst, totalTax: totalCgst + totalSgst + totalIgst + totalCess,
      totalTaxable, totalGrand, totalPaid, totalOutstanding,
      outputCgst, outputSgst, outputIgst, outputCess,
      inputCgst, inputSgst, inputIgst, inputCess,
      outputPaid, outputOutstanding, inputPaid, inputOutstanding,
      outputTaxable, outputGrand, outputInvoiceCount,
      outputTaxTotal: round2(outputCgst + outputSgst + outputIgst + outputCess),
      inputTaxTotal: round2(inputCgst + inputSgst + inputIgst + inputCess),
      netPayableCgst: round2(outputCgst - inputCgst),
      netPayableSgst: round2(outputSgst - inputSgst),
      netPayableIgst: round2(outputIgst - inputIgst),
      netPayableCess: round2(outputCess - inputCess),
      rule88aNetPayable: (() => {
        const setoff = applyRule88aSetoff(
          { taxable: 0, cgst: outputCgst, sgst: outputSgst, igst: outputIgst, cess: outputCess },
          { taxable: 0, cgst: inputCgst, sgst: inputSgst, igst: inputIgst, cess: inputCess },
          { period: gstFilter.month || undefined },
        );
        return round2(setoff.netPayable.cgst + setoff.netPayable.sgst + setoff.netPayable.igst + setoff.netPayable.cess);
      })(),
      monthlyArr, invoiceCount: monthlyArr.reduce((s, m) => s + m.count, 0),
    };
  }, [ledgerByMonth, gstFilter]);

  const _ledgerFilterCache = useMemo(() => createLruCache<string, Invoice[]>(20), []);
  const ledgerSearchIndex: SearchIndex<Invoice> = useMemo(() => {
    const idx = createTrigramIndex<Invoice>([], () => []);
    idx.rebuild(
      companyLedger,
      (inv) => {
        const fields: string[] = [
          inv.invoiceNumber || '',
          inv.buyerName || '',
          inv.sellerName || '',
          (inv.buyerGst || '') as string,
          (inv.sellerGst || '') as string,
        ];
        const items = inv.items || [];
        for (let i = 0; i < items.length; i++) {
          const d = items[i]?.description;
          if (d) fields.push(d);
        }
        return fields;
      },
    );
    return idx;
  }, [companyLedger]);
  const filteredLedger = useMemo(() => {
    const cacheKey = `${ledgerSig}|${debouncedLedgerQuery}|${ledgerFilter.year}|${ledgerFilter.month}|${ledgerFilter.status}|${selectedStatementParty}|${ledgerSort}|${showQuotationsOnly}`;
    const cached = _ledgerFilterCache.get(cacheKey);
    if (cached) return cached;
    const _now = new Date();
    const _startOfToday = new Date(_now.getFullYear(), _now.getMonth(), _now.getDate()).getTime();
    let candidates: Invoice[] = companyLedger;
    const q = debouncedLedgerQuery.trim();
    if (q) {
      const hits = ledgerSearchIndex.search(q.toLowerCase());
      const hitIds = new Set(hits.map(h => h.id));
      candidates = companyLedger.filter(inv => hitIds.has(inv.id));
    }
    const result = candidates.filter(inv => {
      const totals = inv._totals || getCachedTotals(inv);
      const tType = inv.transactionType || 'sale';
      if (showQuotationsOnly) { if (tType !== 'quotation') return false; }
      else { if (tType !== 'sale' && tType !== 'credit_note' && tType !== 'debit_note') return false; }
      const dt = inv.date || '';
      const matchParty = !selectedStatementParty || (inv.buyerName || '').toLowerCase() === selectedStatementParty.toLowerCase();
      return matchParty && (!ledgerFilter.year || (dt.substring(0, 4) === ledgerFilter.year)) && (!ledgerFilter.month || (dt.substring(5, 7) === ledgerFilter.month)) && (!ledgerFilter.status || (ledgerFilter.status === 'overdue' ? isInvoiceOverdue(totals.status, totals.balance, inv.dueDate, inv.date) : totals.status === ledgerFilter.status));
    });
    if (ledgerSort === 'date_asc') result.sort((a, b) => (a.date || '').localeCompare(b.date || ''));
    else if (ledgerSort === 'date_desc') result.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    else if (ledgerSort === 'bill_asc') result.sort((a, b) => (a.invoiceNumber || '').localeCompare(b.invoiceNumber || '', undefined, { numeric: true }));
    else if (ledgerSort === 'bill_desc') result.sort((a, b) => (b.invoiceNumber || '').localeCompare(a.invoiceNumber || '', undefined, { numeric: true }));
    else if (ledgerSort === 'total_asc') result.sort((a, b) => (a._totals || getCachedTotals(a)).grandTotal - (b._totals || getCachedTotals(b)).grandTotal);
    else if (ledgerSort === 'total_desc') result.sort((a, b) => (b._totals || getCachedTotals(b)).grandTotal - (a._totals || getCachedTotals(a)).grandTotal);
    else if (ledgerSort === 'balance_asc') result.sort((a, b) => (a._totals || getCachedTotals(a)).balance - (b._totals || getCachedTotals(b)).balance);
    else if (ledgerSort === 'balance_desc') result.sort((a, b) => (b._totals || getCachedTotals(b)).balance - (a._totals || getCachedTotals(a)).balance);
    _ledgerFilterCache.set(cacheKey, result);
    return result;
  }, [companyLedger, ledgerSig, debouncedLedgerQuery, ledgerFilter.year, ledgerFilter.month, ledgerFilter.status, selectedStatementParty, ledgerSort, showQuotationsOnly, _ledgerFilterCache, ledgerSearchIndex]);

  const _filteredLedgerSums = useMemo(() => {
    let total = 0, balance = 0;
    filteredLedger.forEach(inv => { const t = inv._totals || getCachedTotals(inv); total += t.grandTotal; balance += t.balance; });
    return { total, balance };
  }, [filteredLedger]);

  const filteredPurchases = useMemo(() => {
    const result = companyLedger.map(inv => {
      const baseInv = inv._totals ? inv : { ...inv, _totals: getInvoiceTotals(inv) };
      const tType = inv.transactionType || 'sale';
      if (tType !== 'purchase_debit_note') return baseInv;
      const t = baseInv._totals!;
      return {
        ...baseInv,
        _totals: {
          ...t,
          subTotal: -t.subTotal,
          discountAmount: -t.discountAmount,
          taxableAmount: -t.taxableAmount,
          totalCgst: -t.totalCgst,
          totalSgst: -t.totalSgst,
          totalIgst: -t.totalIgst,
          totalCess: t.totalCess != null ? -t.totalCess : undefined,
          insurance: -t.insurance,
          tcsAmount: -t.tcsAmount,
          tdsAmount: -t.tdsAmount,
          roundOff: -t.roundOff,
          grandTotal: -t.grandTotal,
          balance: -t.balance,
          rcmAmount: -t.rcmAmount,
          creditAdvance: -t.creditAdvance,
        } as Invoice['_totals'],
      };
    }).filter(inv => {
      const tType = inv.transactionType || 'sale';
      if (tType !== 'purchase' && tType !== 'purchase_debit_note') return false;
      const q = debouncedLedgerQuery.toLowerCase(), dt = inv.date || '';
      const matchQ = !q || (inv.sellerName || '').toLowerCase().includes(q) || (inv.buyerName || '').toLowerCase().includes(q) || (inv.invoiceNumber || '').toLowerCase().includes(q);
      return matchQ && (!ledgerFilter.year || (dt.substring(0, 4) === ledgerFilter.year)) && (!ledgerFilter.month || (dt.substring(5, 7) === ledgerFilter.month));
    });
    result.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    return result;
  }, [companyLedger, debouncedLedgerQuery, ledgerFilter.year, ledgerFilter.month]);

  const purchaseStats = useMemo(() => {
    let totalPurchases = 0, totalItcCgst = 0, totalItcSgst = 0, totalItcIgst = 0, totalPaid = 0, totalOutstanding = 0, purchaseCount = 0;
    companyLedger.forEach(inv => {
      const tType = inv.transactionType || 'sale';
      if (tType !== 'purchase' && tType !== 'purchase_debit_note') return;
      const dt = inv.date || '';
      const ym = dt.substring(0, 7);
      if (gstFilter.year) {
        const yr = ym.substring(0, 4);
        const m = parseInt(ym.substring(5, 7), 10);
        const fyStart = m >= 4 ? yr : String(parseInt(yr, 10) - 1);
        if (fyStart !== gstFilter.year) return;
      }
      if (gstFilter.month && ym !== gstFilter.month) return;
      if (gstFilter.quarter) { const m = parseInt(ym.substring(5, 7), 10); const fyQuarter = Math.floor(((m + 8) % 12) / 3) + 1; if (String(fyQuarter) !== gstFilter.quarter) return; }
      purchaseCount++;
      const t = inv._totals || getCachedTotals(inv);
      const sign = tType === 'purchase_debit_note' ? -1 : 1;
      totalPurchases += t.grandTotal * sign;
      totalItcCgst += t.totalCgst * sign;
      totalItcSgst += t.totalSgst * sign;
      totalItcIgst += t.totalIgst * sign;
      totalPaid += t.amountPaid * sign;
      totalOutstanding += t.balance * sign;
    });
    return { totalPurchases, totalItcCgst, totalItcSgst, totalItcIgst, totalItc: totalItcCgst + totalItcSgst + totalItcIgst, totalPaid, totalOutstanding, count: purchaseCount };
  }, [companyLedger, gstFilter.year, gstFilter.month, gstFilter.quarter]);

  const stockSummary = useMemo(() => {
    const purchasedMap: Record<string, number> = {}; const soldMap: Record<string, number> = {};
    const batchesMap: Record<string, Set<string>> = {};
    const branchIds = new Set<string>();
    const productById = new Map<string, Product>();
    const productByDescKey = new Map<string, Product>();
    companyProducts.forEach(p => {
      productById.set(p.id, p);
      const key = (p.description || '').toLowerCase().trim();
      if (key && !productByDescKey.has(key)) productByDescKey.set(key, p);
    });
    companyLedger.forEach(inv => {
      const tType = inv.transactionType || 'sale';
      if (tType !== 'purchase' && tType !== 'sale' && tType !== 'credit_note' && tType !== 'debit_note' && tType !== 'purchase_debit_note') return;
      const invBatch = ((inv as Invoice & { batchNo?: string }).batchNo || '').trim();
      const bId = inv.branchId || 'main';
      branchIds.add(bId);
      (inv.items || []).forEach(item => {
        const key = (item.description || '').toLowerCase().trim();
        if (!key) return;
        const qty = safeNum(item.quantity);
        const product = productByDescKey.get(key);
        let qtyInBase = qty;
        if (product) {
          const baseUnit = (product.baseUnit || 'nos').toLowerCase().trim();
          const itemUnit = (item.unit || '').toLowerCase().trim();
          if (baseUnit && itemUnit && baseUnit !== itemUnit) {
            const factor = safeNum(product.conversionFactor) || 1;
            qtyInBase = qty * factor;
          }
        }
        const branchKey = `${bId}|${key}`;
        if (tType === 'purchase' || tType === 'credit_note') purchasedMap[branchKey] = (purchasedMap[branchKey] || 0) + qtyInBase;
        else soldMap[branchKey] = (soldMap[branchKey] || 0) + qtyInBase; 
        if (invBatch) { if (!batchesMap[key]) batchesMap[key] = new Set(); batchesMap[key].add(invBatch); }
      });
    });
    const getReorderLevel = (p: Product): number => {
      const cf = p.customFields as Record<string, string> | undefined;
      const fromCf = cf && cf.reorderLevel ? parseFloat(cf.reorderLevel) : NaN;
      return !isNaN(fromCf) && fromCf >= 0 ? fromCf : DEFAULT_REORDER_LEVEL;
    };
    const rows = companyProducts.map(p => {
      const key = (p.description || '').toLowerCase().trim();
      const opening = safeNum(p.openingStock);
      let purchased = 0, sold = 0;
      const branches: Record<string, { purchased: number; sold: number; current: number }> = {};
      branchIds.forEach(bId => { const branchKey = `${bId}|${key}`; const bPurchased = purchasedMap[branchKey] || 0; const bSold = soldMap[branchKey] || 0; purchased += bPurchased; sold += bSold; branches[bId] = { purchased: bPurchased, sold: bSold, current: round2(opening + bPurchased - bSold) }; });
      const current = round2(opening + purchased - sold);
      const price = safeNum(p.price);
      const value = round2(current * price);
      const batchCount = batchesMap[key] ? batchesMap[key].size : 0;
      const reorderLevel = getReorderLevel(p);
      return { id: p.id, description: p.description, hsn: p.hsn || '', opening, purchased, sold, current, price, value, lowStock: current <= reorderLevel, batchCount, branches };
    });
    const totalStockValue = round2(rows.reduce((s, r) => s + r.value, 0));
    const lowStockCount = rows.filter(r => r.lowStock).length;
    return { rows, totalProducts: companyProducts.length, totalStockValue, lowStockCount, batchesMap, branchIds: Array.from(branchIds) };
  }, [companyLedger, companyProducts]);

  return {
    dashboardStats,
    dashboardChartData: _ledgerAggregates.dashboardChartData,
    ledgerStats: _ledgerAggregates.ledgerStats,
    gstSummary,
    filteredLedger,
    filteredLedgerTotal: _filteredLedgerSums.total,
    filteredLedgerBalance: _filteredLedgerSums.balance,
    filteredPurchases,
    purchaseStats,
    stockSummary,
    ledgerSig,
  };
}
