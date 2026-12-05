'use client';
import React, { useMemo } from 'react';
import { Icons } from '@/components/Common';
import { safeNum, formatCurrency, csvCell, getCachedTotals, downloadCsv, todayISO } from '@/utils';
import type { Company, Expense } from '@/types';
import ThemedSelect from '@/components/Common/ThemedSelect';

const SectionRow = ({ label, amount, indent = false, bold = false, color = '' }: {
  label: string;
  amount: number;
  indent?: boolean;
  bold?: boolean;
  color?: string;
}) => (
  <div className={`flex items-center justify-between py-1.5 ${indent ? 'pl-6' : ''} ${bold ? 'border-t border-border mt-1 pt-2.5' : ''}`}>
    <span className={`text-sm ${bold ? 'font-bold text-foreground' : 'text-muted-foreground'}`}>{label}</span>

    <span className={`font-mono text-sm tabular-nums ${bold ? 'font-bold' : 'font-medium'} ${color || (amount < 0 ? 'text-destructive' : 'text-muted-foreground')}`}>{amount < 0 ? `(${formatCurrency(Math.abs(amount))})` : formatCurrency(amount)}</span>
  </div>
);

interface GstFilter {
  year: string;
  quarter: string;
  month: string;
}

const FY_MONTHS = ['04', '05', '06', '07', '08', '09', '10', '11', '12', '01', '02', '03'] as const;
const fyCalendarYear = (fyStartYear: string, m: string) =>
  parseInt(m, 10) <= 3 ? String(parseInt(fyStartYear, 10) + 1) : fyStartYear;
const fyQuarterOf = (m: number) => Math.floor(((m + 8) % 12) / 3) + 1;
const QUARTER_LABELS: Record<string, string> = { '1': 'Q1 (Apr–Jun)', '2': 'Q2 (Jul–Sep)', '3': 'Q3 (Oct–Dec)', '4': 'Q4 (Jan–Mar)' };

export interface PnLPanelProps {
  activeCompany: Company;
  gstFilter: GstFilter;
  setGstFilter: React.Dispatch<React.SetStateAction<GstFilter>>;
  expenses: Expense[];
  showToast: (_msg: string, _type?: string, _opts?: { retryAction?: () => void; retryLabel?: string; persistent?: boolean; undoAction?: () => void; undoLabel?: string }) => void;
  navigateTo: (_tab: string) => void;
}

function PnLPanel(props: PnLPanelProps) {
  const { activeCompany, gstFilter, setGstFilter, expenses, showToast } = props;

const ledger = useMemo(() => activeCompany?.ledger || [], [activeCompany]);
const now = new Date();
const yearsSet = new Set();
ledger.forEach(inv => { if (inv.date) yearsSet.add(inv.date.substring(0, 4)); });
expenses.forEach(e => { if (e.date) yearsSet.add(e.date.substring(0, 4)); });
yearsSet.add(String(now.getFullYear()));
const years = Array.from(yearsSet).sort().reverse() as string[];

const inPeriod = (dateStr: string) => {
if (!dateStr) return false;
const y = dateStr.substring(0, 4);
const m = parseInt(dateStr.substring(5, 7), 10);
if (gstFilter.year) {
  const fyStart = m >= 4 ? y : String(parseInt(y, 10) - 1);
  if (fyStart !== gstFilter.year) return false;
}
if (gstFilter.month && dateStr.substring(0, 7) !== gstFilter.month) return false;
if (gstFilter.quarter && String(fyQuarterOf(m)) !== gstFilter.quarter) return false;
return true;
};

let totalSales = 0, salesReturns = 0, totalPurchases = 0, purchaseReturns = 0;
ledger.forEach(inv => {
if (!inPeriod(inv.date)) return;
const tType = inv.transactionType || 'sale';
const t = inv._totals || getCachedTotals(inv);
if (tType === 'sale') totalSales += t.grandTotal;
else if (tType === 'debit_note') totalSales += t.grandTotal;
else if (tType === 'credit_note') salesReturns += t.grandTotal;
else if (tType === 'purchase') totalPurchases += t.grandTotal;
else if (tType === 'purchase_debit_note') purchaseReturns += t.grandTotal;
});
const netRevenue = totalSales - salesReturns;
const netPurchases = totalPurchases - purchaseReturns;
const openingStock = safeNum(activeCompany?.openingStock);
const closingStock = safeNum(activeCompany?.closingStock);
const cogs = openingStock + netPurchases - closingStock;
const grossProfit = netRevenue - cogs;
const periodExpenses = expenses.filter(e => inPeriod(e.date));
const totalExpenses = periodExpenses.reduce((s, e) => s + safeNum(e.amount), 0);
const netProfit = grossProfit - totalExpenses;

const periodLabel = gstFilter.month
  ? new Date(gstFilter.month + '-01').toLocaleString('en-IN', { month: 'long', year: 'numeric' })
  : gstFilter.quarter
    ? `FY ${gstFilter.year} ${QUARTER_LABELS[gstFilter.quarter] || `Q${gstFilter.quarter}`}`
    : gstFilter.year ? `FY ${gstFilter.year}` : 'All Time';

const monthlyProfitBuckets = useMemo(() => {
  const buckets = FY_MONTHS.map(m => {
    const calY = fyCalendarYear(gstFilter.year, m);
    const prefix = `${calY}-${m}`;
    const label = new Date(2000, parseInt(m, 10) - 1, 1).toLocaleString('en-IN', { month: 'short' });
    const mRev = ledger
      .filter(inv => inv.date?.startsWith(prefix) && ['sale', 'credit_note', 'debit_note'].includes(String(inv.transactionType || 'sale')))
      .reduce((s, inv) => { const t = inv._totals || getCachedTotals(inv); return s + safeNum(t.grandTotal) * (String(inv.transactionType || 'sale') === 'credit_note' ? -1 : 1); }, 0);
    const mPurch = ledger
      .filter(inv => inv.date?.startsWith(prefix) && ['purchase', 'purchase_debit_note'].includes(String(inv.transactionType || '')))
      .reduce((s, inv) => { const t = inv._totals || getCachedTotals(inv); return s + safeNum(t.grandTotal) * (String(inv.transactionType) === 'purchase_debit_note' ? -1 : 1); }, 0);
    const mExp = expenses.filter(e => e.date?.startsWith(prefix)).reduce((s, e) => s + safeNum(e.amount), 0);
    return { month: m, label, profit: mRev - mPurch - mExp };
  });
  const maxAbs = Math.max(1, ...buckets.map(b => Math.abs(b.profit)));
  return buckets.map(b => ({ ...b, barHeight: Math.max(2, Math.min(100, Math.abs(b.profit) / maxAbs * 100)) }));
}, [gstFilter.year, ledger, expenses]);

const exportPnlCsv = () => {
const dataRows = [
['SmartBILL — Profit & Loss Statement'],
[`Period: ${periodLabel}`],
[],
['REVENUE', 'Amount'],
['Total Sales (Gross)', totalSales.toFixed(2)],
['Less: Sales Returns (Credit Notes)', (-salesReturns).toFixed(2)],
['Net Revenue', netRevenue.toFixed(2)],
[],
['COST OF GOODS SOLD', 'Amount'],
['Total Purchases (Gross)', totalPurchases.toFixed(2)],
['Less: Purchase Returns (Debit Notes)', (-purchaseReturns).toFixed(2)],
['Net Purchases', netPurchases.toFixed(2)],
[],
['Gross Profit', grossProfit.toFixed(2)],
[],
['OPERATING EXPENSES', 'Amount'],
...Object.entries(periodExpenses.reduce<Record<string, number>>((acc, e) => { const c = e.category || 'Other'; acc[c] = (acc[c] || 0) + safeNum(e.amount); return acc; }, {})).map(([c, a]) => [c, (a as number).toFixed(2)]),
['Total Operating Expenses', (-totalExpenses).toFixed(2)],
[],
['NET PROFIT', netProfit.toFixed(2)],
];
const csvRows = dataRows.map(r => r.map(c => csvCell(c)).join(','));
downloadCsv(`PnL_${gstFilter.year || 'all'}_${todayISO()}.csv`, csvRows);
showToast('P&L statement exported to CSV.');
};

return (
<div className="space-y-4 animate-fade-in">
<div className="flex items-center justify-between pb-2 border-b border-border">
<h2 className="section-title"><Icons.MoneyBill className="mr-3 text-primary" /> Profit &amp; Loss Statement</h2>
<button type="button" onClick={exportPnlCsv} className="btn-primary text-sm py-2 px-4"><Icons.FileCsv size={16} className="mr-2" /> Export CSV</button>
</div>
<p className="text-muted-foreground text-sm font-medium">A summary of revenue, cost of goods sold, and operating expenses for the selected period. Net Profit = Gross Profit − Expenses.</p>

<div className="card p-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4 max-w-3xl xl:max-w-5xl 2xl:max-w-6xl min-[2560px]:max-w-7xl mx-auto w-full">
<div className="grid grid-cols-2 gap-3 w-full sm:max-w-md">
<div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="pnl-year">Year</label><ThemedSelect id="pnl-year" value={gstFilter.year} onChange={(e) => setGstFilter({ ...gstFilter, year: e.target.value, quarter: '', month: '' })} className="input-field cursor-pointer text-sm py-2"><option value="">All Years</option>{years.map(y => <option key={y} value={y}>{y}</option>)}</ThemedSelect></div>
<div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="pnl-month">Month</label><ThemedSelect id="pnl-month" value={gstFilter.month} onChange={(e) => setGstFilter({ ...gstFilter, month: e.target.value, quarter: '' })} disabled={!gstFilter.year} className="input-field cursor-pointer text-sm py-2 disabled:opacity-50"><option value="">All Months</option>{['01','02','03','04','05','06','07','08','09','10','11','12'].map(m => { const calY = fyCalendarYear(gstFilter.year, m); return <option key={m} value={`${calY}-${m}`}>{new Date(2000, parseInt(m, 10) - 1, 1).toLocaleString('en-IN', { month: 'long' })}</option>; })}</ThemedSelect></div>
</div>
<div className="text-right text-xs text-muted-foreground font-semibold uppercase tracking-wider pb-2.5 shrink-0">Period: <span className="text-foreground">{periodLabel}</span></div>
</div>

<div className="card p-6 max-w-3xl xl:max-w-5xl 2xl:max-w-6xl min-[2560px]:max-w-7xl mx-auto w-full">

<div className="mb-6">
<h3 className="text-xs font-bold text-muted-foreground uppercase tracking-widest mb-2 pb-1.5 border-b border-border">Revenue</h3>
<SectionRow label="Total Sales (Gross)" amount={totalSales} />
<SectionRow label="Less: Sales Returns (Credit Notes)" amount={-salesReturns} indent />
<SectionRow label="Net Revenue" amount={netRevenue} bold />
</div>

<div className="mb-6">
<h3 className="text-xs font-bold text-muted-foreground uppercase tracking-widest mb-2 pb-1.5 border-b border-border">Cost of Goods Sold</h3>
<SectionRow label="Opening Stock" amount={openingStock} />
<SectionRow label="Add: Total Purchases (Gross)" amount={totalPurchases} />
<SectionRow label="Less: Purchase Returns (Debit Notes)" amount={-purchaseReturns} indent />
<SectionRow label="Net Purchases" amount={netPurchases} bold />
<SectionRow label="Less: Closing Stock" amount={-closingStock} indent />
<SectionRow label="COGS (Opening + Net Purchases − Closing)" amount={cogs} bold />
</div>

<div className="mb-6 p-4 rounded-xl bg-[var(--sb-success-soft)] border border-[color-mix(in_oklch,var(--sb-success)_20%,transparent)]">
<div className="flex items-center justify-between">
<span className="text-sm font-bold uppercase tracking-wider" style={{ color: 'var(--sb-success)' }}>Gross Profit</span>
<span className={`font-mono text-lg font-bold`} style={{ color: grossProfit < 0 ? 'var(--sb-danger)' : 'var(--sb-success)' }}>{formatCurrency(grossProfit)}</span>
</div>
<p className="text-xs mt-1 font-medium" style={{ color: 'var(--sb-success)' }}>Net Revenue − COGS</p>
</div>

<div className="mb-6">
<h3 className="text-xs font-bold text-muted-foreground uppercase tracking-widest mb-2 pb-1.5 border-b border-border">Operating Expenses</h3>
{periodExpenses.length === 0 ? <p className="text-sm text-muted-foreground font-medium py-2">No expenses recorded in this period.</p> : (
<>
{Object.entries(periodExpenses.reduce<Record<string, number>>((acc, e) => { const c = e.category || 'Other'; acc[c] = (acc[c] || 0) + safeNum(e.amount); return acc; }, {})).map(([c, a]) => (
<SectionRow key={c} label={c} amount={-(a as number)} indent />
))}
<SectionRow label="Total Operating Expenses" amount={-totalExpenses} bold />
</>
)}
</div>

<div className="p-5 rounded-xl border tabular-nums" style={{
  background: netProfit < 0 ? 'var(--sb-danger-soft)' : 'var(--sb-success-soft)',
  borderColor: `color-mix(in oklch, ${netProfit < 0 ? 'var(--sb-danger)' : 'var(--sb-success)'} 25%, transparent)`,
}}>
<div className="flex items-center justify-between">
<span className="text-sm font-bold uppercase tracking-wider" style={{ color: netProfit < 0 ? 'var(--sb-danger-ink)' : 'var(--sb-success-ink)' }}>Net Profit</span>
<span className="font-mono text-2xl font-extrabold" style={{ color: netProfit < 0 ? 'var(--sb-danger)' : 'var(--sb-success)' }}>{formatCurrency(netProfit)}</span>
</div>
<p className="text-xs mt-1 font-medium" style={{ color: netProfit < 0 ? 'var(--sb-danger-ink)' : 'var(--sb-success-ink)' }}>Gross Profit − Total Operating Expenses</p>
</div>
</div>

{gstFilter.year && (
<div className="card p-6">
<h3 className="text-xs font-bold text-muted-foreground uppercase tracking-widest mb-4 pb-1.5 border-b border-border">Monthly Net Profit Trend — FY {gstFilter.year}</h3>
<div className="flex items-stretch gap-2 h-40">

{monthlyProfitBuckets.map(b => (
<div key={b.month} className="flex-1 min-w-0 flex flex-col items-center gap-1">
<div className="w-full flex-1 flex items-end justify-center">
<div role="img" aria-label={`Month: ${b.label}, Amount: ${formatCurrency(b.profit)}`} className={`w-full max-w-6 rounded-t ${b.profit >= 0 ? 'bg-[var(--sb-success)]' : 'bg-[var(--sb-danger)]'}`} style={{ height: `${b.barHeight}%`, minHeight: '2px' }}></div>
</div>
<span className="text-xs font-semibold text-muted-foreground">{b.label}</span>
</div>
))}
</div>
<p className="text-xs text-muted-foreground mt-3 font-medium">Green = profit, Red = loss. Each bar is labeled with its month and amount for screen readers.</p>
</div>
)}
</div>
);
}

export default React.memo(PnLPanel);
