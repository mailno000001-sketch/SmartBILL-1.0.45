'use client';

import { useMemo } from 'react';
import type { Company } from '@/types';
import { getCachedTotals, formatDate, formatCurrency } from '@/utils';
import type { RecentInvoice, SearchRecord } from './useAppShellStore';

export interface RuntimeSnapshotDeps {
  dashboardStats: { totalInvoices: number; totalRevenue: number; totalOutstanding: number; paidCount: number };
  dashboardChartData: { chartData: { month: string; total: number }[]; maxRev: number };
}

export interface RuntimeSnapshot {
  totalRevenue: number;
  totalOutstanding: number;
  paidCount: number;
  recentInvoices: RecentInvoice[];
  monthlyRevenue: { month: string; total: number }[];
  searchRecords: { _built: SearchRecord[] | null; built: SearchRecord[] };
  ledgerLength: number;
}

const SEARCH_RECORDS_LEDGER_CAP = 500;

export function useRuntimeSnapshot(
  activeCompany: Company | Record<string, never>,
  deps: RuntimeSnapshotDeps,
): RuntimeSnapshot {
  const { dashboardStats, dashboardChartData } = deps;
  const rawLedger = (activeCompany as Company)?.ledger;
  const rawParties = (activeCompany as Company)?.parties;
  const rawProducts = (activeCompany as Company)?.products;
  return useMemo(() => {
    const ledger = rawLedger || [];
    const parties = rawParties || [];
    const products = rawProducts || [];
    const { totalRevenue, totalOutstanding, paidCount } = dashboardStats;
    const recentTop6: RecentInvoice[] = [];
    for (let i = 0; i < ledger.length; i++) {
      const inv = ledger[i];
      const totals = inv._totals || getCachedTotals(inv);
      const entry = { id: inv.id, invoiceNumber: inv.invoiceNumber || 'Draft', buyerName: inv.buyerName || '—', date: inv.date || '', grandTotal: totals.grandTotal, status: totals.status };
      if (recentTop6.length < 6) {
        recentTop6.push(entry);
        recentTop6.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
      } else if (entry.date > recentTop6[5].date) {
        recentTop6[5] = entry;
        recentTop6.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
      }
    }
    const monthlyRevenue = dashboardChartData.chartData;

    const ledger_ = ledger;
    const parties_ = parties;
    const products_ = products;
    const searchRecords = {
      _built: null as (SearchRecord[] | null),
      get built(): SearchRecord[] {
        if (this._built) return this._built;
        const records: SearchRecord[] = [];
        const recentLedger = ledger_.length > SEARCH_RECORDS_LEDGER_CAP
          ? ledger_.slice().sort((a, b) => (b.date || '').localeCompare(a.date || '')).slice(0, SEARCH_RECORDS_LEDGER_CAP)
          : ledger_;
        recentLedger.forEach(inv => { const totals = inv._totals || getCachedTotals(inv); records.push({ id: 'inv:' + inv.id, kind: 'invoice', title: inv.invoiceNumber || 'Draft', subtitle: inv.buyerName || '—', meta: formatDate(inv.date) + ' · ' + formatCurrency(totals.grandTotal) + ' · ' + totals.status, raw: inv }); });
        parties_.forEach(p => { if (!p.id && !p.name) return; records.push({ id: 'pty:' + (p.id || p.name), kind: 'party', title: p.name || 'Unnamed', subtitle: p.address ? (String(p.address).split('\n')[0] || '') : '', meta: [p.gstNo && 'GST ' + p.gstNo, p.panNo && 'PAN ' + p.panNo].filter(Boolean).join(' · ') || 'No compliance on file', raw: p }); });
        products_.forEach(p => { if (!p.id && !p.description) return; records.push({ id: 'prd:' + (p.id || p.description), kind: 'product', title: p.description || 'Untitled product', subtitle: p.hsn ? 'HSN ' + p.hsn : 'No HSN', meta: 'Rate ' + formatCurrency(p.price || 0) + ' · ' + [p.cgst && p.cgst + '% CGST', p.sgst && p.sgst + '% SGST', p.igst && p.igst + '% IGST'].filter(Boolean).join(', '), raw: p }); });
        this._built = records;
        return records;
      }
    };

    return { totalRevenue, totalOutstanding, paidCount, recentInvoices: recentTop6, monthlyRevenue, searchRecords, ledgerLength: ledger.length };
  }, [rawLedger, rawParties, rawProducts, dashboardStats, dashboardChartData]);
}
