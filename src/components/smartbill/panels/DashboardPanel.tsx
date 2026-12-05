'use client';

import React, { Suspense, useMemo, useState, useEffect } from 'react';
import { ResponsiveContainer, BarChart, Bar, Cell, XAxis, YAxis, Tooltip } from 'recharts';
import { Icons } from '@/components/Common';
import { useAppShellStore } from '../useAppShellStore';
import {
  formatCurrency,
  formatDate,
  safeNum,
  round2,
  getCachedTotals,

  downloadCsv,
  csvCell,
  todayISO,
  getNewInvoice,
  MS_PER_DAY, formatDateTime, buildGstr1Json, downloadJson, isInvoiceOverdue } from '@/utils';
import type { AuditLogEntry, Company, Invoice } from '@/types';

interface LazyChartProps {
  chartData: Array<{ month: string; total: number }>;
  maxRev: number;
  formatCurrency: (_amount: number, _currency?: string) => string;
}
const LazyChart = React.memo(({ chartData, maxRev, formatCurrency }: LazyChartProps) => {
const chartSummary = chartData.length > 0
  ? `Bar chart of monthly revenue for the last ${chartData.length} months. ` +
    chartData.map(d => `${d.month}: ${formatCurrency(d.total)}`).join(', ') +
    `. Peak month: ${chartData.reduce((max, d) => d.total > max.total ? d : max, chartData[0]).month} at ${formatCurrency(maxRev)}.`
  : 'Revenue chart: no data available.';
return (
<figure role="group" aria-label="Revenue chart">
<figcaption className="sr-only">{chartSummary}</figcaption>
<Suspense fallback={<div style={{ height: 180, minHeight: 180 }} role="status" aria-label="Loading revenue chart" />}>
<div role="img" aria-label={`Bar chart of monthly revenue, peak ${formatCurrency(maxRev)}`}>
<ResponsiveContainer width="100%" height={180} minHeight={180}>
<BarChart data={chartData} margin={{ top: 8, right: 4, left: -18, bottom: 0 }}>
<defs>
<linearGradient id="revBar" x1="0" y1="0" x2="0" y2="1">

<stop offset="0%" stopColor="var(--chart-1)" />
<stop offset="100%" stopColor="var(--win-accent-strong)" />
</linearGradient>
</defs>
<XAxis dataKey="month" interval="preserveStartEnd" minTickGap={16} tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }} axisLine={false} tickLine={false} />
<YAxis tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }} axisLine={false} tickLine={false} tickFormatter={(v) => v >= 1000 ? (v / 1000).toFixed(0) + 'k' : v} width={40} />
<Tooltip cursor={{ fill: 'color-mix(in oklch, var(--primary) 10%, transparent)' }} contentStyle={{ borderRadius: 12, border: '1px solid var(--border)', fontSize: 12, boxShadow: 'var(--sb-shadow-md)', background: 'var(--card)', color: 'var(--foreground)' }} formatter={(v) => [formatCurrency(safeNum(v)), 'Revenue']} />
<Bar dataKey="total" radius={[4, 4, 0, 0]} maxBarSize={42}>
{chartData.map((d, i) => <Cell key={i} fill={d.total === maxRev ? 'var(--win-accent-strong)' : 'url(#revBar)'} />)}
</Bar>
</BarChart>
</ResponsiveContainer>
</div>
</Suspense>
</figure>
);
});

export interface DashboardPanelProps {
  activeCompany: Company | null;
  runtimeSnapshot: unknown;
  dashboardChartData: { chartData: Array<{ month: string; total: number }>; maxRev: number };
  ledgerStats: unknown;
  gstSummary: unknown;
  stockSummary: unknown;
  showToast: (_msg: string, _type?: string, _opts?: { retryAction?: () => void; retryLabel?: string; persistent?: boolean; undoAction?: () => void; undoLabel?: string }) => void;
  confirmAction: (_msg: string, _onConfirm: () => void, _extraData?: unknown, _requireText?: string | null) => void;
  navigateTo: (_tab: string, _opts?: { force?: boolean }) => void;
  setInvoice: React.Dispatch<React.SetStateAction<Invoice>>;
  setPreviewMode: React.Dispatch<React.SetStateAction<string>>;
  isDirty?: boolean;
  setIsDirty?: (_value: boolean) => void;
  setSelectedStatementParty: React.Dispatch<React.SetStateAction<string>>;
  setSelectedInvoiceIds: React.Dispatch<React.SetStateAction<string[]>>;
  isAppLoading: boolean;
  quickActionsOpen: boolean;
  setQuickActionsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  dashboardStats: { totalInvoices: number; totalRevenue: number; totalOutstanding: number; paidCount: number };
  purchaseStats: { totalPurchases: number; totalItcCgst: number; totalItcSgst: number; totalItcIgst: number; totalItc: number; totalPaid: number; totalOutstanding: number; count: number };
  auditLog: AuditLogEntry[];
}

function DashboardPanel(props: DashboardPanelProps) {
  const {
    activeCompany,
    dashboardChartData,
    gstSummary,
    showToast,
    confirmAction,
    navigateTo,
    setInvoice, setPreviewMode,
    isDirty, setIsDirty,
    dashboardStats, purchaseStats, auditLog,
  } = props;

const ledger = useMemo(() => activeCompany?.ledger || [], [activeCompany?.ledger]);
const recentRaw = useMemo(() => {
  const arr = ledger.map(inv => ({ inv, totals: inv._totals || getCachedTotals(inv), _date: inv.date || '' }));
  arr.sort((a, b) => (a._date < b._date ? 1 : a._date > b._date ? -1 : 0));
  return arr;
}, [ledger]);
const recentInvoices = useMemo(() => recentRaw.slice(0, 8), [recentRaw]);
const [todayKey, setTodayKey] = useState(todayISO());
useEffect(() => {
  const id = window.setInterval(() => {
    const t = todayISO();
    setTodayKey(prev => (prev === t ? prev : t));
  }, 60_000);
  return () => window.clearInterval(id);
}, []);
const now = new Date();
const aging = useMemo(() => {
  void todayKey;
  const a = { fresh: 0, overdue30: 0, overdue60: 0, count: 0 };
  const now = new Date();
  recentRaw.forEach(({ inv, totals }) => {
    if (totals.balance <= 0 || !inv.date) return;
    const days = Math.floor((now.getTime() - new Date(inv.date).getTime()) / MS_PER_DAY);
    if (days <= 30) a.fresh += totals.balance;
    else if (days <= 60) a.overdue30 += totals.balance;
    else a.overdue60 += totals.balance;
    a.count += 1;
  });
  return a;
}, [recentRaw, todayKey]);
const agingTotal = aging.fresh + aging.overdue30 + aging.overdue60;

const overdueCount = useMemo(() => {
  let count = 0;
  recentRaw.forEach(({ inv, totals }) => {
    if (isInvoiceOverdue((totals.status as string) || 'Unpaid', totals.balance, inv.dueDate, inv.date)) count += 1;
  });
  return count;
}, [recentRaw]);

const { topCustomers, topProducts, maxCustomerRevenue, maxProductQty } = useMemo(() => {
  const customerMap = new Map();
  const productQtyMap = new Map();
  ledger.forEach(inv => {
    const tType = inv.transactionType || 'sale';
    if (tType !== 'sale' && tType !== 'credit_note' && tType !== 'debit_note') return;
    const sign = tType === 'credit_note' ? -1 : 1;
    const t = inv._totals || getCachedTotals(inv);
    const partyKey = (inv.buyerName || '').trim() || '—';
    const cur = customerMap.get(partyKey) || { name: partyKey, revenue: 0, count: 0 };
    cur.revenue += t.grandTotal * sign; cur.count += 1;
    customerMap.set(partyKey, cur);
    (inv.items || []).forEach(it => {
      const desc = (it.description || '').trim(); if (!desc) return;
      const qty = safeNum(it.quantity) * sign;
      const lineRev = qty * safeNum(it.price);
      const q = productQtyMap.get(desc) || { description: desc, qty: 0, revenue: 0, hsn: it.hsn || '' };
      q.qty += qty; q.revenue += lineRev; if (!q.hsn && it.hsn) q.hsn = it.hsn;
      productQtyMap.set(desc, q);
    });
  });
  const topCustomers = Array.from(customerMap.values()).sort((a, b) => b.revenue - a.revenue).slice(0, 5);
  const topProducts = Array.from(productQtyMap.values()).sort((a, b) => b.qty - a.qty).slice(0, 5);
  const maxCustomerRevenue = topCustomers.length > 0 ? topCustomers[0].revenue : 0;
  const maxProductQty = topProducts.length > 0 ? topProducts[0].qty : 0;
  return { topCustomers, topProducts, maxCustomerRevenue, maxProductQty };
}, [ledger]);

const { chartData, maxRev } = dashboardChartData;

const dataHealth = useMemo(() => {
  const issues: Array<{ severity: string; icon: string; text: string; action: string }> = [];
  const salesInvoices = ledger.filter(inv => { const t = inv.transactionType || 'sale'; return t === 'sale' || t === 'credit_note'; });
  const missingBuyerGst = salesInvoices.filter(inv => !inv.buyerGst && (inv._totals?.grandTotal ?? 0) > 0).length;
  if (missingBuyerGst > 0) issues.push({ severity: 'warning', icon: 'id-card', text: `${missingBuyerGst} invoice${missingBuyerGst > 1 ? 's' : ''} missing buyer GSTIN`, action: 'ledger' });
  const noItems = salesInvoices.filter(inv => !inv.items || inv.items.length === 0).length;
  if (noItems > 0) issues.push({ severity: 'error', icon: 'box-open', text: `${noItems} invoice${noItems > 1 ? 's' : ''} with no line items`, action: 'ledger' });
  const partiesNoAddr = (activeCompany?.parties || []).filter(p => !p.address || p.address.trim() === '').length;
  if (partiesNoAddr > 0) issues.push({ severity: 'info', icon: 'location-dot', text: `${partiesNoAddr} part${partiesNoAddr > 1 ? 'ies' : 'y'} missing address`, action: 'parties' });
  const productsNoHsn = (activeCompany?.products || []).filter(p => !p.hsn || p.hsn.trim() === '').length;
  if (productsNoHsn > 0) issues.push({ severity: 'info', icon: 'tag', text: `${productsNoHsn} product${productsNoHsn > 1 ? 's' : ''} missing HSN code`, action: 'products' });
  void todayKey;
  const nowFresh = new Date();
  const futureDated = salesInvoices.filter(inv => inv.date && new Date(inv.date) > new Date(nowFresh.getTime() + MS_PER_DAY)).length;
  if (futureDated > 0) issues.push({ severity: 'warning', icon: 'calendar-day', text: `${futureDated} invoice${futureDated > 1 ? 's' : ''} with future date`, action: 'ledger' });
  return issues;
}, [ledger, activeCompany?.parties, activeCompany?.products, todayKey]);
const healthScore = dataHealth.length === 0 ? 100 : Math.max(0, 100 - (dataHealth.filter(i => i.severity === 'error').length * 25) - (dataHealth.filter(i => i.severity === 'warning').length * 10) - (dataHealth.filter(i => i.severity === 'info').length * 5));
const _todayD = new Date(); const todayStr = `${_todayD.toLocaleDateString('en-IN', { weekday: 'long' })}, ${String(_todayD.getDate()).padStart(2, '0')}/${String(_todayD.getMonth() + 1).padStart(2, '0')}/${_todayD.getFullYear()}`;
const openInv = (inv: Invoice) => { const t = inv._totals || getCachedTotals(inv); useAppShellStore.getState().recordOpened({ id: inv.id, invoiceNumber: inv.invoiceNumber || 'Draft', buyerName: inv.buyerName || '—', date: inv.date || '', grandTotal: t.grandTotal, status: t.status, openedAt: Date.now(), openCount: 0 }); const doOpen = () => { setInvoice(inv); setIsDirty?.(false); setPreviewMode('single'); navigateTo('preview', { force: true }); }; if (isDirty) confirmAction('Open this invoice? Unsaved changes will be lost.', doOpen); else doOpen(); };
const _partiesCount = (activeCompany?.parties || []).length;
const _productsCount = (activeCompany?.products || []).length;
void _partiesCount; void _productsCount;
const _outputTaxCanonical = (gstSummary as { outputTaxTotal?: number })?.outputTaxTotal;
const _outputTax = _outputTaxCanonical !== undefined ? safeNum(_outputTaxCanonical) : (safeNum((gstSummary as { totalTax?: number })?.totalTax) || 0);
const _itcCanonical = (gstSummary as { inputTaxTotal?: number })?.inputTaxTotal;
const _itcAvailable = _itcCanonical !== undefined ? safeNum(_itcCanonical) : (safeNum((purchaseStats as { totalItc?: number })?.totalItc) || 0);
const _rule88aNetPayableCanonical = (gstSummary as { rule88aNetPayable?: number })?.rule88aNetPayable;
const _netGstPayable = useMemo(() => {
  if (_rule88aNetPayableCanonical !== undefined) return round2(safeNum(_rule88aNetPayableCanonical));
  return round2(_outputTax - _itcAvailable);
}, [_rule88aNetPayableCanonical, _outputTax, _itcAvailable]);

const duplicateInvoices = useMemo(() => {
  const fullLedger = (activeCompany?.ledger || []).filter(inv => (inv.transactionType || 'sale') === 'sale');
  const buckets = new Map<string, typeof fullLedger>();
  for (const inv of fullLedger) {
    const key = (inv.buyerName || '').toLowerCase();
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key)!.push(inv);
  }
  const dupes: Array<{ inv: Invoice; match: Invoice; daysApart: number }> = [];
  for (const bucket of buckets.values()) {
    if (bucket.length < 2) continue;
    const slice = bucket.length > 500 ? bucket.slice(0, 500) : bucket;
    for (let i = 0; i < slice.length; i++) {
      for (let j = i + 1; j < slice.length; j++) {
        const a = slice[i], b = slice[j];
        const ta = (a._totals || getCachedTotals(a)).grandTotal;
        const tb = (b._totals || getCachedTotals(b)).grandTotal;
        if (Math.abs(ta - tb) / Math.max(ta, 1) > 0.02) continue;
        const daysApart = Math.abs(new Date(a.date || '').getTime() - new Date(b.date || '').getTime()) / MS_PER_DAY;
        if (daysApart > 7) continue;
        dupes.push({ inv: a, match: b, daysApart: Math.round(daysApart) });
      }
    }
  }
  return dupes;
}, [activeCompany?.ledger]);

const forecastMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
const revenueForecast = useMemo(() => {
  if (!chartData.some(d => d.total > 0)) return null;
  const n = chartData.length;
  const sumX = chartData.reduce((s, _, i) => s + i, 0);
  const sumY = chartData.reduce((s, d) => s + d.total, 0);
  const sumXY = chartData.reduce((s, d, i) => s + i * d.total, 0);
  const sumX2 = chartData.reduce((s, _, i) => s + i * i, 0);
  const slope = n * sumXY - sumX * sumY !== 0 ? (n * sumXY - sumX * sumY) / (n * sumX2 - sumX * sumX) : 0;
  const intercept = (sumY - slope * sumX) / n;
  const nextMonthIdx = n;
  const projected = Math.max(0, Math.round(slope * nextMonthIdx + intercept));
  const avgRevenue = Math.round(sumY / n);
  const trendUp = slope > 0;
  const trendFlat = Math.abs(slope) < avgRevenue * 0.01;
  const maxVal = Math.max(...chartData.map(d => d.total), projected);
  const sparkPoints = chartData.map((d, i) => {
    const x = (i / n) * 100;
    const y = 100 - (d.total / maxVal) * 80 - 10;
    return `${x},${y}`;
  }).join(' ');
  const lastSpark = sparkPoints.split(' ').slice(-1)[0].split(',');
  const projectedX = 100;
  const projectedY = 100 - (projected / maxVal) * 80 - 10;
  void forecastMonthKey;
  const nowM = new Date();
  const nextMonthLabel = new Date(nowM.getFullYear(), nowM.getMonth() + 1, 1).toLocaleString('en-IN', { month: 'short' });
  return { projected, avgRevenue, trendUp, trendFlat, sparkPoints, lastSparkX: lastSpark[0], lastSparkY: lastSpark[1], projectedX, projectedY, nextMonthLabel };
}, [chartData, forecastMonthKey]);

const statCards = [
{ label: 'Total Invoices', value: String(dashboardStats.totalInvoices), sub: dashboardStats.totalInvoices === 0 ? 'Create your first invoice' : `${dashboardStats.paidCount} fully paid`, icon: 'file-invoice', chip: 'bg-gradient-to-br from-[var(--chart-1)] to-[var(--chart-2)]', chipText: 'text-[var(--sb-success-foreground)]', tint: 'sb-tint-emerald', accent: 'text-foreground', bar: 'bg-primary/70', onClick: () => navigateTo('ledger') },
{ label: 'Total Revenue', value: formatCurrency(dashboardStats.totalRevenue), sub: dashboardStats.totalRevenue === 0 ? 'No sales recorded yet' : 'Across all ledgers', icon: 'indian-rupee-sign', chip: 'bg-gradient-to-br from-[var(--chart-2)] to-[var(--chart-1)]', chipText: 'text-[var(--sb-info-foreground)]', tint: 'sb-tint-teal', accent: 'text-foreground', bar: 'bg-primary/70', big: true, onClick: () => navigateTo('ledger') },
{ label: 'Outstanding', value: formatCurrency(dashboardStats.totalOutstanding), sub: dashboardStats.totalOutstanding === 0 ? 'No pending payments' : 'Pending payments', icon: 'circle-exclamation', chip: 'bg-gradient-to-br from-[var(--sb-danger)] to-[var(--chart-5)]', chipText: 'text-[var(--sb-danger-foreground)]', tint: 'sb-tint-rose', accent: 'text-foreground', bar: 'bg-primary/70', onClick: () => navigateTo('ledger') },
{ label: 'Tax Liability', value: formatCurrency(_outputTax), sub: _outputTax === 0 ? 'No output tax yet' : 'Output tax to pay', icon: 'percent', chip: 'bg-gradient-to-br from-[var(--sb-warning)] to-[var(--chart-4)]', chipText: 'text-[var(--sb-warning-foreground)]', tint: 'sb-tint-amber', accent: 'text-foreground', bar: 'bg-[color-mix(in_oklch,var(--sb-warning)_70%,transparent)]', onClick: () => navigateTo('gst') },
];
return (
<div className="space-y-4 animate-fade-in compact:space-y-3">
<h1 className="sr-only">Dashboard</h1>

{(() => {
  const now = new Date();
  const day = now.getDate();
  const gstr1Due = day <= 11;
  const gstr3bDue = day <= 20;
  if (!gstr1Due && !gstr3bDue) return null;
  const dueType = gstr1Due ? 'GSTR-1' : 'GSTR-3B';
  const dueDay = gstr1Due ? 11 : 20;
  const daysLeft = dueDay - day;
  return (
    <div className={`rounded-xl border p-4 compact:p-3 compact:gap-2 flex items-center gap-3 ${daysLeft <= 2 ? 'bg-destructive/10 border-destructive/20 text-destructive' : 'bg-[var(--sb-warning-soft)] border-[color-mix(in_oklch,var(--sb-warning)_30%,transparent)] text-[var(--sb-warning-ink)]'}`} role="alert">
      <i className="fa-solid fa-triangle-exclamation text-lg shrink-0" aria-hidden="true"></i>
      <div className="flex-1">
        <p className="font-bold text-sm">{dueType} filing due in {daysLeft} day{daysLeft === 1 ? '' : 's'} (due on the {dueDay}th)</p>
        <p className="text-xs font-medium">Late filing incurs ₹50/day penalty + 18% p.a. interest. File now to avoid charges.</p>
      </div>
      <button type="button" onClick={() => {
        try {
          const now = new Date();
          const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
          const period = `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}`;
          const [yr, mo] = period.split('-');
          const ledger = (activeCompany?.ledger || []).filter(inv => {
            const t = inv.transactionType || 'sale';
            if (t !== 'sale' && t !== 'credit_note' && t !== 'debit_note') return false;
            const invDate = inv.date || '';
            return invDate.substring(0, 7) === period;
          });
          const payload = buildGstr1Json(ledger, activeCompany?.gstNo || '', { year: yr, month: mo });
          downloadJson(`GSTR1_${period}.json`, payload);
          window.open('https://www.gst.gov.in/', '_blank', 'noopener,noreferrer');
          showToast(`GSTR-1 JSON for ${period} downloaded (${ledger.length} documents). Upload it to the GST portal.`, 'success');
        } catch (e) {
          console.error('GSTR-1 JSON generation failed:', e);
          showToast(`Failed to generate GSTR-1 JSON: ${e instanceof Error ? e.message : 'unknown error'}`, 'error');
          navigateTo('gst');
        }
      }} className="shrink-0 inline-flex items-center gap-1.5 text-xs font-bold uppercase px-3 py-2 rounded-lg bg-[var(--btn-primary-bg)] text-primary-foreground border-2 border-primary shadow-lg hover:bg-primary hover:opacity-100 transition-opacity min-h-[40px] touch-target-sm"><span>File Now</span><span aria-hidden="true">→</span></button>
    </div>
  );
})()}

<div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-1 max-md:gap-3 compact:gap-2 compact:pb-0">
<div className="min-w-0">
<h2 className="text-2xl font-extrabold tracking-tight truncate text-foreground gradient-text">{(activeCompany || {}).name || 'Dashboard'}</h2>
<p className="text-muted-foreground text-xs font-medium mt-1 tabular-nums">{todayStr}</p>
</div>

<div className="eq-row shrink-0">
<button type="button" onClick={() => navigateTo('scan')} className="btn-secondary text-sm py-2 touch-target-sm"><Icons.Upload size={14} className="mr-1.5" /> Scan</button>
<button type="button" onClick={() => { const doNew = () => { setInvoice(getNewInvoice(activeCompany)); setIsDirty?.(false); setPreviewMode('single'); navigateTo('edit', { force: true }); }; if (isDirty) confirmAction('Start a new invoice? Unsaved changes to the current invoice will be lost.', doNew); else doNew(); }} className="btn-primary text-sm py-2 touch-target-sm"><Icons.Plus size={14} className="mr-1.5" /> New Invoice</button>
</div>
</div>

<div className="stat-grid auto-rows-fr compact:gap-3">
{statCards.slice(0, 4).map((s) => (
<div key={s.label} onClick={s.onClick} role="button" tabIndex={0} aria-label={`${s.label}: ${s.value}${s.sub ? `, ${s.sub}` : ''}`} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); s.onClick(); } }} className={`sb-elevate bg-card ${s.tint || ''} p-6 max-md:p-4 compact:p-3 rounded-lg border border-border flex flex-col gap-3 compact:gap-2 min-h-36 compact:min-h-24 transition-all duration-[var(--transition-fast)] hover:border-primary/40 hover:shadow-lg hover:-translate-y-0.5 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-ring`}>
<div className="flex items-center justify-between">
<span className="text-muted-foreground text-sm compact:text-xs font-medium leading-none">{s.label}</span>
<span className={`inline-flex items-center justify-center w-10 h-10 compact:w-7 compact:h-7 rounded-md shrink-0 shadow-sm ${s.chip} ${s.chipText || 'text-primary-foreground'}`}><i className={`fa-solid fa-${s.icon} text-base compact:text-xs leading-none`} aria-hidden="true"></i></span>
</div>
<span className="text-3xl compact:text-lg font-bold text-foreground tabular-nums tracking-tight leading-8">{s.value}</span>
<span className="text-xs text-muted-foreground font-medium">{s.sub}</span>
</div>
))}

</div>

<div className="sb-elevate bg-card border border-border rounded-lg p-6 compact:p-4 transition-all duration-[var(--transition-fast)] hover:border-primary/30">
<div className="flex items-center justify-between mb-4">
<h3 className="text-sm font-bold text-foreground">GST Summary</h3>
<button type="button" onClick={() => navigateTo('gst')} className="text-xs font-semibold text-primary hover:text-primary/80">View Reports →</button>
</div>

<div className="stat-grid compact:gap-4">
<div>
<p className="text-xs text-muted-foreground font-medium mb-1.5">Output Tax</p>
<p className="text-2xl compact:text-xl font-bold text-primary tabular-nums">{formatCurrency(_outputTax)}</p>
</div>
<div>
<p className="text-xs text-muted-foreground font-medium mb-1.5">Input Tax (ITC)</p>
<p className="text-2xl compact:text-xl font-bold text-[var(--chart-3)] tabular-nums">{formatCurrency(_itcAvailable)}</p>
</div>
<div>
<p className="text-xs text-muted-foreground font-medium mb-1.5">Net Payable</p>
<p className="text-2xl compact:text-xl font-bold text-[var(--sb-warning-ink)] tabular-nums">{formatCurrency(_netGstPayable)}</p>
</div>
</div>
</div>

{duplicateInvoices.length > 0 && (
<div className="rounded-xl border border-[color-mix(in_oklch,var(--sb-warning)_30%,transparent)] bg-[var(--sb-warning-soft)] p-4" role="alert">
<div className="flex items-center gap-2 mb-2">
<Icons.Clone size={14} className="text-[var(--sb-warning-ink)]" />
<h3 className="text-sm font-bold text-[var(--sb-warning-ink)] uppercase tracking-wider">AI Insight: Possible Duplicate Invoices ({duplicateInvoices.length})</h3>
</div>
<div className="space-y-1.5">
{duplicateInvoices.slice(0, 5).map((d, i) => (
<div key={i} className="flex items-center justify-between text-xs">
<span className="text-[var(--sb-warning-ink)] font-medium">{d.inv.buyerName || '—'}: #{d.inv.invoiceNumber || 'Draft'} ↔ #{d.match.invoiceNumber || 'Draft'}</span>
<span className="text-[var(--sb-warning-ink)] font-mono">{formatCurrency((d.inv._totals || getCachedTotals(d.inv)).grandTotal)} · {d.daysApart}d apart</span>
</div>
))}
{duplicateInvoices.length > 5 && <p className="text-xs text-[var(--sb-warning-ink)] font-medium">+ {duplicateInvoices.length - 5} more potential duplicates...</p>}
</div>
<p className="text-xs text-[var(--sb-warning-ink)] mt-2 font-medium">Same party, similar amount (±2%), within 7 days. Verify these aren't duplicates before filing.</p>
</div>
)}

<div className="grid grid-cols-3 gap-6 compact:gap-4">

<div className="col-span-2 card sm:col-span-2">
<div className="flex items-center justify-between gap-3 mb-4 min-w-0">
<h3 className="text-lg font-bold text-foreground flex items-center tracking-tight whitespace-nowrap shrink-0"><Icons.ListCheck size={18} className="mr-2 text-primary" /> Recent Invoices</h3>
<button type="button" onClick={() => navigateTo('ledger')} className="text-xs font-semibold text-primary hover:text-primary/80 flex items-center shrink-0">View all <Icons.ChevronRight size={12} className="ml-0.5" /></button>
</div>
{recentInvoices.length === 0 ? (
<div className="py-12 text-center text-muted-foreground">
<div className="relative w-16 h-16 mx-auto mb-4 pointer-events-none"><div className="absolute inset-0 rounded-2xl bg-primary/5 border border-primary/20"></div><div className="absolute inset-0 flex items-center justify-center"><Icons.FileText size={26} className="text-primary" /></div></div>
<p className="text-sm font-semibold text-muted-foreground mb-1">No invoices yet</p>
<p className="text-xs text-muted-foreground font-medium">Create your first invoice to see it here.</p>
<button type="button" onClick={() => { const doNew = () => { setInvoice(getNewInvoice(activeCompany)); setIsDirty?.(false); setPreviewMode('single'); navigateTo('edit', { force: true }); }; if (isDirty) confirmAction('Create your first invoice? Unsaved changes to the current invoice will be lost.', doNew); else doNew(); }} className="mt-4 inline-flex items-center gap-1.5 text-xs font-bold text-primary hover:text-primary/80 bg-primary/10 hover:bg-primary/20 border border-primary/20 rounded-lg px-3 py-1.5 transition-colors"><Icons.Plus size={12} /> New Invoice</button>
</div>
) : (
<div className="divide-y divide-border">
{recentInvoices.map(({ inv, totals }) => (
<button type="button" key={inv.id} onClick={() => openInv(inv)} className="w-full flex items-center justify-between gap-3 py-3 group text-left hover:bg-muted/70 -mx-2 px-2 rounded-lg transition-colors">
<div className="min-w-0 flex-1">
<div className="flex items-center gap-2">
<span className="font-mono text-sm font-bold text-foreground truncate">{inv.invoiceNumber || 'Draft'}</span>
<span className={`px-1.5 py-0.5 rounded text-xs font-bold uppercase tracking-wider border ${totals.status === 'Paid' ? 'badge-success-strong border-primary/20' : totals.status === 'Partial' ? 'badge-warning-strong border-[color-mix(in_oklch,var(--sb-warning)_20%,transparent)]' : 'badge-danger-strong'}`}>{totals.status}</span>
</div>
<p className="text-xs text-muted-foreground font-medium truncate mt-0.5">{inv.buyerName || '—'} · {formatDate(inv.date) || 'No date'}</p>
</div>
<div className="text-right shrink-0">
<p className="text-sm font-bold text-foreground tabular-nums">{formatCurrency(totals.grandTotal)}</p>
{totals.balance > 0 && <p className="text-xs text-destructive font-semibold tabular-nums">Due {formatCurrency(totals.balance)}</p>}
</div>
<i className="fa-solid fa-chevron-right text-muted-foreground text-xs ml-1 group-hover:text-foreground transition-colors" aria-hidden="true"></i>
</button>
))}
</div>
)}
</div>

<div className="card flex flex-col">

<div className="flex items-center justify-between gap-3 mb-4 min-w-0">
<h3 className="text-lg font-bold text-foreground flex items-center tracking-tight whitespace-nowrap shrink-0"><Icons.MoneyBill size={18} className="mr-2 text-primary" /> Revenue</h3>
<span className="text-xs text-muted-foreground font-semibold uppercase tracking-wider text-right truncate min-w-0">Last 6 months</span>
</div>
{chartData.every(d => d.total === 0) ? (
<div className="flex-1 flex flex-col items-center justify-center text-center text-muted-foreground py-8">
<div className="relative w-16 h-16 mb-4 pointer-events-none"><div className="absolute inset-0 rounded-2xl bg-primary/5 border border-primary/20"></div><div className="absolute inset-0 flex items-center justify-center"><Icons.MoneyBill size={26} className="text-primary" /></div></div>
<p className="text-sm font-semibold text-muted-foreground mb-1">No revenue yet</p>
<p className="text-xs text-muted-foreground font-medium max-w-[200px]">Your last 6 months of sales will appear here as a bar chart.</p>
</div>
) : (
<div className="flex-1 min-h-[180px]" style={{ minHeight: 180 }}>

<LazyChart chartData={chartData} maxRev={maxRev} formatCurrency={formatCurrency} />
</div>
)}
</div>
</div>

{revenueForecast && (
<div className="bg-card text-card-foreground p-6 rounded-xl border border-border shadow-sm stagger-in relative overflow-hidden">
<div className="relative">
<div className="flex items-center justify-between gap-3 mb-4 min-w-0">
<h3 className="text-base font-bold flex items-center tracking-tight whitespace-nowrap shrink-0">
<span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-primary/10 text-primary mr-2"><i className="fa-solid fa-chart-line text-xs" aria-hidden="true"></i></span>
Revenue Forecast
</h3>
<span className="text-xs text-muted-foreground font-semibold uppercase tracking-wider text-right truncate min-w-0">Linear projection</span>
</div>
<div className="grid grid-cols-2 gap-4 mb-4">
<div>
<p className="text-xs text-muted-foreground font-bold uppercase tracking-wider mb-1">Projected for {revenueForecast.nextMonthLabel}</p>
<p className="text-2xl font-extrabold text-primary tabular-nums leading-none">{formatCurrency(revenueForecast.projected)}</p>
<p className="text-xs text-muted-foreground font-medium mt-1.5">Based on 6-month trend</p>
</div>
<div>
<p className="text-xs text-muted-foreground font-bold uppercase tracking-wider mb-1">Monthly Average</p>
<p className="text-2xl font-extrabold text-foreground tabular-nums leading-none">{formatCurrency(revenueForecast.avgRevenue)}</p>
<p className="text-xs text-muted-foreground font-medium mt-1.5">{revenueForecast.trendFlat ? 'Stable trend' : (revenueForecast.trendUp ? '↗ Trending up' : '↘ Trending down')}</p>
</div>
</div>

<div className="relative h-20 bg-muted/50 rounded-lg p-2 overflow-hidden flex flex-col">
<div className="relative flex-1 min-h-0">
<svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 w-full h-full" role="img" aria-label={`Revenue trend sparkline. ${revenueForecast.trendFlat ? 'Stable trend' : (revenueForecast.trendUp ? 'Trending up' : 'Trending down')}. Projected ${formatCurrency(revenueForecast.projected)} for ${revenueForecast.nextMonthLabel}.`}>
<defs>
<linearGradient id="sparkGrad" x1="0" y1="0" x2="0" y2="1">

<stop offset="0%" stopColor="color-mix(in oklch, var(--chart-1) 30%, transparent)" />
<stop offset="100%" stopColor="color-mix(in oklch, var(--chart-1) 0%, transparent)" />
</linearGradient>
</defs>

<polygon points={`0,100 ${revenueForecast.sparkPoints} ${revenueForecast.lastSparkX},100`} fill="url(#sparkGrad)" />

<polyline points={revenueForecast.sparkPoints} fill="none" stroke="var(--chart-1)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />

<line x1={revenueForecast.lastSparkX} y1={revenueForecast.lastSparkY} x2={revenueForecast.projectedX} y2={revenueForecast.projectedY} stroke="var(--chart-1)" strokeWidth="1.5" strokeDasharray="3,3" vectorEffect="non-scaling-stroke" />
<circle cx={revenueForecast.projectedX} cy={revenueForecast.projectedY} r="3" fill="var(--chart-1)" vectorEffect="non-scaling-stroke" />
</svg>
</div>

<div className="relative h-3 shrink-0 select-none" aria-hidden="true">
{chartData.map((d, i) => (
<span key={i} className="absolute top-0 text-xs leading-3 text-muted-foreground" style={{ left: `${(i / chartData.length) * 100}%`, transform: i > 0 ? 'translateX(-50%)' : undefined }}>{d.month}</span>
))}
<span className="absolute top-0 right-0 text-xs leading-3 font-semibold" style={{ color: 'var(--chart-1)' }}>{revenueForecast.nextMonthLabel}*</span>
</div>
</div>
<p className="text-xs text-muted-foreground font-medium mt-2 italic">* Projected value based on linear regression of last 6 months. Not financial advice.</p>
</div>
</div>
)}

<div className="grid grid-cols-1 gap-6">

<div className="card">
<div className="flex items-center justify-between mb-4">
<h3 className="text-lg font-bold text-foreground flex items-center tracking-tight"><Icons.MoneyBill size={18} className="mr-2 text-destructive" /> Outstanding by Aging</h3>
<div className="flex items-center gap-3">
{overdueCount > 0 ? <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md badge-danger text-xs font-bold uppercase tracking-wider tabular-nums" title={`${overdueCount} invoice(s) overdue > 0 days`}><i className="fa-solid fa-bell text-xs" aria-hidden="true"></i> {overdueCount} Overdue</span> : null}
<span className="text-xs text-muted-foreground font-semibold uppercase tracking-wider tabular-nums">{aging.count} unpaid</span>
</div>
</div>
{agingTotal === 0 ? (
<div className="flex flex-col items-center justify-center py-6 text-muted-foreground">
<div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center mb-3"><i className="fa-solid fa-circle-check text-primary text-xl" aria-hidden="true"></i></div>
<p className="text-sm font-medium text-primary">All caught up! No outstanding invoices.</p>
</div>
) : (
<div className="space-y-3">
<div className="flex items-center gap-3">
<span className="inline-flex items-center justify-center w-9 h-9 rounded-lg badge-success shrink-0"><i className="fa-solid fa-clock text-sm" aria-hidden="true"></i></span>
<div className="flex-1 min-w-0">
<div className="flex items-center justify-between mb-1"><span className="text-xs font-bold text-muted-foreground">Current (0–30 days)</span><span className="text-sm font-bold text-foreground tabular-nums">{formatCurrency(aging.fresh)}</span></div>
<div className="h-2 bg-secondary rounded-full overflow-hidden" role="progressbar" aria-valuenow={agingTotal > 0 ? Math.round((aging.fresh / agingTotal) * 100) : 0} aria-valuemin={0} aria-valuemax={100} aria-label={`Current (0–30 days): ${formatCurrency(aging.fresh)} of ${formatCurrency(agingTotal)} outstanding`}><div className="h-full bg-primary rounded-full transition-all duration-[var(--transition-slow)]" style={{ width: agingTotal > 0 ? `${(aging.fresh / agingTotal) * 100}%` : '0%' }}></div></div>
</div>
</div>
<div className="flex items-center gap-3">
<span className="inline-flex items-center justify-center w-9 h-9 rounded-lg badge-warning shrink-0"><i className="fa-solid fa-hourglass-half text-sm" aria-hidden="true"></i></span>
<div className="flex-1 min-w-0">
<div className="flex items-center justify-between mb-1"><span className="text-xs font-bold text-muted-foreground">Overdue (31–60 days)</span><span className="text-sm font-bold text-[var(--sb-warning-ink)] tabular-nums">{formatCurrency(aging.overdue30)}</span></div>
<div className="h-2 bg-secondary rounded-full overflow-hidden" role="progressbar" aria-valuenow={agingTotal > 0 ? Math.round((aging.overdue30 / agingTotal) * 100) : 0} aria-valuemin={0} aria-valuemax={100} aria-label={`Overdue (31–60 days): ${formatCurrency(aging.overdue30)} of ${formatCurrency(agingTotal)} outstanding`}><div className="h-full bg-[var(--sb-warning)] rounded-full transition-all duration-[var(--transition-slow)]" style={{ width: agingTotal > 0 ? `${(aging.overdue30 / agingTotal) * 100}%` : '0%' }}></div></div>
</div>
</div>
<div className="flex items-center gap-3">
<span className="inline-flex items-center justify-center w-9 h-9 rounded-lg badge-danger shrink-0"><i className="fa-solid fa-triangle-exclamation text-sm" aria-hidden="true"></i></span>
<div className="flex-1 min-w-0">
<div className="flex items-center justify-between mb-1"><span className="text-xs font-bold text-muted-foreground">Critically Overdue (60+ days)</span><span className="text-sm font-bold text-destructive tabular-nums">{formatCurrency(aging.overdue60)}</span></div>
<div className="h-2 bg-secondary rounded-full overflow-hidden" role="progressbar" aria-valuenow={agingTotal > 0 ? Math.round((aging.overdue60 / agingTotal) * 100) : 0} aria-valuemin={0} aria-valuemax={100} aria-label={`Critically Overdue (60+ days): ${formatCurrency(aging.overdue60)} of ${formatCurrency(agingTotal)} outstanding`}><div className="h-full bg-destructive rounded-full transition-all duration-[var(--transition-slow)]" style={{ width: agingTotal > 0 ? `${(aging.overdue60 / agingTotal) * 100}%` : '0%' }}></div></div>
</div>
</div>
<div className="flex items-center justify-between pt-3 mt-3 border-t border-border">
<span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Total Outstanding</span>
<span className="text-lg font-extrabold text-foreground tabular-nums">{formatCurrency(agingTotal)}</span>
</div>
</div>
)}
</div>

</div>

{ledger.length > 0 && (
<div className="card stagger-in cv-auto">
<div className="flex items-center justify-between mb-4">
<h3 className="text-lg font-bold text-foreground flex items-center tracking-tight">
<span className={`inline-flex items-center justify-center w-7 h-7 rounded-lg mr-2 ${healthScore >= 80 ? 'badge-success' : healthScore >= 50 ? 'badge-warning' : 'badge-danger'}`}><i className="fa-solid fa-heart-pulse text-xs" aria-hidden="true"></i></span>
Data Health
</h3>
<div className="flex items-center gap-2">
<span className="text-xs text-muted-foreground font-semibold uppercase tracking-wider">Score</span>
<span className={`text-lg font-extrabold tabular-nums ${healthScore >= 80 ? 'text-primary' : healthScore >= 50 ? 'text-[var(--sb-warning-ink)]' : 'text-destructive'}`}>{healthScore}</span>
<span className="text-xs text-muted-foreground font-medium">/100</span>
</div>
</div>

<div className="mb-4">
<div className="h-2 bg-secondary rounded-full overflow-hidden" role="progressbar" aria-valuenow={healthScore} aria-valuemin={0} aria-valuemax={100} aria-label={`Business health score: ${healthScore} out of 100`}>
<div className={`h-full rounded-full transition-all duration-[var(--transition-slow)] ${healthScore >= 80 ? 'bg-primary' : healthScore >= 50 ? 'bg-[var(--sb-warning)]' : 'bg-destructive'}`} style={{ width: `${healthScore}%` }}></div>
</div>
</div>
{dataHealth.length === 0 ? (
<div className="flex items-center gap-3 p-3 rounded-xl bg-primary/5 border border-primary/20">
<span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-primary/10 text-primary"><i className="fa-solid fa-circle-check text-sm" aria-hidden="true"></i></span>
<div>
<p className="text-sm font-bold text-primary">All data looks great!</p>
<p className="text-xs text-primary font-medium">No data-quality issues detected.</p>
</div>
</div>
) : (
<div className="space-y-2">
{dataHealth.map((issue, idx) => {
const sevConfig: Record<string, { bg: string; icon: string; label: string }> = {
error: { bg: 'bg-destructive/10 border-destructive/20', icon: 'bg-destructive/10 text-destructive', label: 'bg-destructive/10 text-destructive' },
warning: { bg: 'bg-[var(--sb-warning-soft)] border-[color-mix(in_oklch,var(--sb-warning)_20%,transparent)]', icon: 'bg-[var(--sb-warning-soft)] text-[var(--sb-warning-ink)]', label: 'bg-[var(--sb-warning-soft)] text-[var(--sb-warning-ink)]' },
info: { bg: 'bg-muted/50 border-border', icon: 'bg-secondary text-muted-foreground', label: 'bg-secondary text-muted-foreground' },
};
const s = sevConfig[issue.severity];
return (
<button key={idx} type="button" onClick={() => navigateTo(issue.action)} className={`w-full flex items-center gap-3 p-3 rounded-xl border ${s.bg} hover:shadow-sm transition-all text-left group`}>
<span className={`inline-flex items-center justify-center w-8 h-8 rounded-lg ${s.icon} shrink-0`}><i className={`fa-solid fa-${issue.icon} text-sm`} aria-hidden="true"></i></span>
<div className="flex-1 min-w-0">
<p className="text-xs font-bold text-muted-foreground">{issue.text}</p>
<p className="text-xs text-muted-foreground font-medium">Click to review →</p>
</div>
<span className={`px-2 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider ${s.label}`}>{issue.severity}</span>
<i className="fa-solid fa-arrow-right text-xs text-muted-foreground group-hover:text-muted-foreground group-hover:translate-x-0.5 transition-all" aria-hidden="true"></i>
</button>
);
})}
</div>
)}
</div>
)}

{(topCustomers.length > 0 || topProducts.length > 0) && (
<div className="grid grid-cols-1 sm:grid-cols-2 gap-6 mt-2">

<div className="card">
<div className="flex items-center justify-between mb-4">
<h3 className="text-lg font-bold text-foreground flex items-center tracking-tight">
<span className="inline-flex items-center justify-center w-7 h-7 rounded-lg badge-success mr-2"><i className="fa-solid fa-crown text-xs" aria-hidden="true"></i></span>
Top Customers by Revenue
</h3>
<div className="flex items-center gap-2">
<span className="text-xs text-muted-foreground font-semibold uppercase tracking-wider">{topCustomers.length} ranked</span>
<button type="button" onClick={() => {
  const rows = [
    ['Rank', 'Customer Name', 'Revenue', 'Invoice Count'],
    ...topCustomers.map((c, i) => [String(i + 1), c.name, String(c.revenue.toFixed(2)), String(c.count)]),
  ].map(r => r.map(csvCell).join(','));
  downloadCsv('top_customers.csv', rows);
}} title="Export to CSV" aria-label="Export top customers to CSV" className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-muted hover:bg-primary/10 text-muted-foreground hover:text-primary border border-border hover:border-primary/20 transition-all"><Icons.Download size={12} /></button>
</div>
</div>
<ol className="space-y-3 list-none p-0 m-0" aria-label="Top customers by revenue">
{topCustomers.map((c, idx) => {
const pct = maxCustomerRevenue > 0 ? Math.max(2, Math.round((c.revenue / maxCustomerRevenue) * 100)) : 0;
const medal = idx === 0 ? 'text-[var(--sb-warning-ink)]' : idx === 1 ? 'text-muted-foreground' : idx === 2 ? 'text-muted-foreground/70' : 'text-muted-foreground/50';
return (
<li key={c.name + idx} className="group">
<div className="flex items-center justify-between mb-1">
<div className="flex items-center gap-2 min-w-0">
<span className={`text-sm font-bold tabular-nums ${medal} w-4 shrink-0`}>{idx + 1}</span>
<span className="text-xs font-bold text-muted-foreground truncate" title={c.name}>{c.name}</span>
{idx === 0 && <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-xs font-bold uppercase tracking-wider badge-warning" title="Top customer"><i className="fa-solid fa-star text-xs" aria-hidden="true"></i>Top</span>}
</div>
<div className="flex items-center gap-2 shrink-0">
<span className="text-xs text-muted-foreground font-semibold tabular-nums">{c.count} inv</span>
<span className="text-sm font-bold text-foreground tabular-nums">{formatCurrency(c.revenue)}</span>
</div>
</div>
<div className="h-1.5 bg-secondary rounded-full overflow-hidden" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`Rank ${idx + 1}: ${c.name}, ${formatCurrency(c.revenue)} revenue, ${c.count} invoices`}>
<div className="h-full bg-primary rounded-full transition-all duration-[var(--transition-slow)] group-hover:bg-primary/90" style={{ width: `${pct}%` }}></div>
</div>
</li>
);
})}
</ol>
</div>

<div className="card">
<div className="flex items-center justify-between mb-4">
<h3 className="text-lg font-bold text-foreground flex items-center tracking-tight">
<span className="inline-flex items-center justify-center w-7 h-7 rounded-lg badge-danger mr-2"><i className="fa-solid fa-fire text-xs" aria-hidden="true"></i></span>
Most-sold Products
</h3>
<div className="flex items-center gap-2">
<span className="text-xs text-muted-foreground font-semibold uppercase tracking-wider">by quantity</span>
<button type="button" onClick={() => {
  const rows = [
    ['Rank', 'Product Description', 'HSN', 'Quantity Sold', 'Revenue'],
    ...topProducts.map((p, i) => [String(i + 1), p.description, p.hsn || '', String(round2(p.qty)), String(p.revenue.toFixed(2))]),
  ].map(r => r.map(csvCell).join(','));
  downloadCsv('top_products.csv', rows);
}} title="Export to CSV" aria-label="Export top products to CSV" className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-muted hover:bg-destructive/10 text-muted-foreground hover:text-destructive border border-border hover:border-destructive/20 transition-all"><Icons.Download size={12} /></button>
</div>
</div>
<ol className="space-y-3 list-none p-0 m-0" aria-label="Most-sold products by quantity">
{topProducts.map((p, idx) => {
const pct = maxProductQty > 0 ? Math.max(2, Math.round((p.qty / maxProductQty) * 100)) : 0;
const medal = idx === 0 ? 'text-[var(--sb-warning-ink)]' : idx === 1 ? 'text-muted-foreground' : idx === 2 ? 'text-muted-foreground/70' : 'text-muted-foreground/50';
return (
<li key={p.description + idx} className="group">
<div className="flex items-center justify-between mb-1">
<div className="flex items-center gap-2 min-w-0">
<span className={`text-sm font-bold tabular-nums ${medal} w-4 shrink-0`}>{idx + 1}</span>
<span className="text-xs font-bold text-muted-foreground truncate" title={p.description}>{p.description}</span>
{p.hsn && <span className="px-1.5 py-0.5 rounded text-xs font-mono font-semibold bg-secondary text-muted-foreground" title="HSN code">HSN {p.hsn}</span>}
</div>
<div className="flex items-center gap-2 shrink-0">
<span className="text-xs text-muted-foreground font-semibold tabular-nums">{formatCurrency(p.revenue)}</span>
<span className="text-sm font-bold text-destructive tabular-nums">{round2(p.qty)} pcs</span>
</div>
</div>
<div className="h-1.5 bg-secondary rounded-full overflow-hidden" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`Rank ${idx + 1}: ${p.description}, ${round2(p.qty)} units, ${formatCurrency(p.revenue)} revenue`}>
<div className="h-full bg-destructive rounded-full transition-all duration-[var(--transition-slow)] group-hover:bg-destructive/90" style={{ width: `${pct}%` }}></div>
</div>
</li>
);
})}
</ol>
</div>
</div>
)}

{auditLog.length > 0 && (
<div className="mt-2 card">
<div className="flex items-center justify-between mb-4">
<h3 className="text-lg font-bold text-foreground flex items-center tracking-tight">
<span className="inline-flex items-center justify-center w-7 h-7 rounded-lg badge-success mr-2"><i className="fa-solid fa-clock-rotate-left text-xs" aria-hidden="true"></i></span>
Recent Activity
</h3>
<button type="button" onClick={() => navigateTo('audit')} className="text-xs font-bold text-primary hover:text-primary/80 transition-colors flex items-center gap-1 min-h-[32px] px-2 py-1 rounded-md">
View all <i className="fa-solid fa-arrow-right text-xs" aria-hidden="true"></i>
</button>
</div>
<div className="relative">

<div className="absolute left-4 top-2 bottom-2 w-px bg-accent"></div>
<div className="space-y-3">
{auditLog.slice(0, 8).map((entry, idx) => {
  const stableKey = entry.id || `legacy-${entry.timestamp || ''}-${idx}`;
const iconMap = { CREATE: { icon: 'plus', bg: 'bg-primary/10', text: 'text-primary' }, UPDATE: { icon: 'pen', bg: 'bg-[var(--sb-warning-soft)]', text: 'text-[var(--sb-warning-ink)]' }, DELETE: { icon: 'trash', bg: 'bg-destructive/10', text: 'text-destructive' }, PAYMENT: { icon: 'rupee-sign', bg: 'bg-primary/10', text: 'text-primary' }, SWITCH: { icon: 'shuffle', bg: 'bg-secondary', text: 'text-muted-foreground' }, REMINDER: { icon: 'bell', bg: 'bg-[var(--sb-info-soft)]', text: 'text-[var(--sb-info-ink)]' } };
const m = iconMap[entry.action as keyof typeof iconMap] || { icon: 'circle', bg: 'bg-secondary', text: 'text-muted-foreground' };
const timeStr = formatDateTime(entry.timestamp);
return (
<div key={stableKey} className="relative flex items-start gap-3 group">
<div className={`relative z-[var(--z-sticky)] shrink-0 w-8 h-8 rounded-full ${m.bg} ${m.text} flex items-center justify-center border-2 border-card shadow-sm group-hover:scale-110 transition-transform`}>
<i className={`fa-solid fa-${m.icon} text-xs`} aria-hidden="true"></i>
</div>
<div className="flex-1 min-w-0 pb-1">
<div className="flex items-center justify-between gap-2">
<span className="text-xs font-bold text-muted-foreground truncate">
<span className={`inline-block px-1.5 py-0.5 rounded text-xs font-bold uppercase tracking-wider mr-1.5 ${m.bg} ${m.text}`}>{entry.action}</span>
{entry.entityName || entry.entity}
</span>
<span className="text-xs text-muted-foreground font-medium shrink-0 tabular-nums">{timeStr}</span>
</div>
{entry.details && <p className="text-xs text-muted-foreground font-medium mt-0.5 truncate">{entry.details}</p>}
</div>
</div>
);
})}
</div>
</div>
</div>
)}
</div>
);

}

export default React.memo(DashboardPanel);
