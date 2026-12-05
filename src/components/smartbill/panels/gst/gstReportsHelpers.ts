import type React from 'react';
import { csvCell, downloadCsv, getCachedTotals, safeNum, type Gstr4Result } from '@/utils';
import type { Invoice } from '@/types';
import { PRIMARY_GST_TABS } from './gstReportsConstants';
import type { GstSummary, GstFilter, ShowToast } from './gstReportsTypes';

export function isInvoiceInGstPeriod(date: string | null | undefined, filter: Pick<GstFilter, 'year' | 'quarter' | 'month'>): boolean {
  const dt = (date || '').trim();
  if (!dt) return !filter.year && !filter.month && !filter.quarter;
  const y = dt.substring(0, 4);
  const m = parseInt(dt.substring(5, 7), 10);
  if (!y || Number.isNaN(m) || m < 1 || m > 12) return true; 
  if (filter.year) {
    const fyStart = m >= 4 ? y : String(parseInt(y, 10) - 1);
    if (fyStart !== filter.year) return false;
  }
  if (filter.month && dt.substring(0, 7) !== filter.month) return false;
  if (filter.quarter) {
    const fyQuarter = Math.floor(((m + 8) % 12) / 3) + 1;
    if (String(fyQuarter) !== filter.quarter) return false;
  }
  return true;
}

export function exportGstCsv(summary: GstSummary, filter: GstFilter, showToast: ShowToast) {
  const rows = [
    ['Month', 'Doc Count (all types)', 'Taxable Amount (incl. input)', 'CGST (incl. input)', 'SGST (incl. input)', 'IGST (incl. input)', 'Total Tax (incl. input)', 'Grand Total (incl. input)'],
  ];
  summary.monthlyArr.forEach(m => { rows.push([m.ym, String(m.count), m.taxable.toFixed(2), m.cgst.toFixed(2), m.sgst.toFixed(2), m.igst.toFixed(2), m.totalTax.toFixed(2), m.grand.toFixed(2)]); });
  rows.push([]);
  rows.push([
    'TOTAL (outward supplies)',
    String(summary.outputInvoiceCount ?? summary.invoiceCount),
    (summary.outputTaxable ?? summary.totalTaxable).toFixed(2),
    (summary.outputCgst ?? summary.totalCgst).toFixed(2),
    (summary.outputSgst ?? summary.totalSgst).toFixed(2),
    (summary.outputIgst ?? summary.totalIgst).toFixed(2),
    (summary.outputTaxTotal ?? summary.totalTax).toFixed(2),
    (summary.outputGrand ?? summary.totalGrand).toFixed(2),
  ]);
  const csvRows = rows.map(r => r.map(c => csvCell(c)).join(','));
  downloadCsv(`gst_report_${filter.year || 'all'}_${new Date().toISOString().split('T')[0]}.csv`, csvRows);
  showToast('GST report exported to CSV.');
}

export function handleExportGstr4Json(gstr4Result: Gstr4Result | null, gstr4Fy: string, gstNo: string, showToast: ShowToast) {
  if (!gstr4Result) return;
  const blob = new Blob([JSON.stringify(gstr4Result, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = `gstr4_${gstr4Fy}_${gstNo || 'export'}.json`; document.body.appendChild(a); a.click(); document.body.removeChild(a); URL.revokeObjectURL(url);
  showToast(`GSTR-4 JSON exported for FY ${gstr4Fy}`, 'success');
}

export function handleGstTabKeyDown(
  e: React.KeyboardEvent<HTMLButtonElement>,
  gstTab: string,
  setGstTab: (_t: string) => void,
) {
  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
    e.preventDefault();
    const idx = PRIMARY_GST_TABS.findIndex(t => t.id === gstTab);
    const next = e.key === 'ArrowRight'
      ? (idx + 1) % PRIMARY_GST_TABS.length
      : (idx - 1 + PRIMARY_GST_TABS.length) % PRIMARY_GST_TABS.length;
    setGstTab(PRIMARY_GST_TABS[next].id);
    const tablist = e.currentTarget.parentElement;
    const buttons = tablist?.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    buttons?.[next]?.focus();
  } else if (e.key === 'Home') {
    e.preventDefault();
    setGstTab(PRIMARY_GST_TABS[0].id);
    const tablist = e.currentTarget.parentElement;
    const buttons = tablist?.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    buttons?.[0]?.focus();
  } else if (e.key === 'End') {
    e.preventDefault();
    setGstTab(PRIMARY_GST_TABS[PRIMARY_GST_TABS.length - 1].id);
    const tablist = e.currentTarget.parentElement;
    const buttons = tablist?.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    buttons?.[buttons.length - 1]?.focus();
  }
}

export function buildDrillDownInvoices(
  ledger: Invoice[],
  taxHead: 'cgst' | 'sgst' | 'igst' | '',
  gstFilter?: Pick<GstFilter, 'year' | 'quarter' | 'month'>,
): Invoice[] {
  if (!taxHead) return [];
  return (ledger || []).filter(inv => {
    const t = inv._totals || getCachedTotals(inv);
    const tt = inv.transactionType || 'sale';
    if (tt !== 'sale' && tt !== 'credit_note' && tt !== 'debit_note') return false;
    if (gstFilter && !isInvoiceInGstPeriod(inv.date, gstFilter)) return false;
    if (taxHead === 'cgst' && safeNum(t.totalCgst) > 0) return true;
    if (taxHead === 'sgst' && safeNum(t.totalSgst) > 0) return true;
    if (taxHead === 'igst' && safeNum(t.totalIgst) > 0) return true;
    return false;
  }).slice(0, 100); 
}
