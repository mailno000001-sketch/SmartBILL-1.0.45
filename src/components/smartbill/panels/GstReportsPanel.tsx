'use client';

import React, { Suspense, lazy, useMemo } from 'react';
import { Icons, Skeleton } from '@/components/Common';
import { safeNum, escapeHtml, calculateGstr4, type Gstr4Result } from '@/utils';
import { PanelErrorBoundary } from '../PanelErrorBoundary';

// Lazy-loaded GSTR return panels — each splits into its own Webpack chunk.
const Gstr3bPanel = lazy(() => import('./Gstr3bPanel'));
const Gstr2bReconPanel = lazy(() => import('./Gstr2bReconPanel'));
const Gstr9Panel = lazy(() => import('./Gstr9Panel'));
const Gstr9cPanel = lazy(() => import('./Gstr9cPanel'));

import { PRIMARY_GST_TABS } from './gst/gstReportsConstants';
import { exportGstCsv, handleGstTabKeyDown, buildDrillDownInvoices } from './gst/gstReportsHelpers';
import type { GstReportsPanelProps } from './gst/gstReportsTypes';
import GstSummaryTab from './gst/GstSummaryTab';
import Gstr1Tab from './gst/Gstr1Tab';
import Gstr4Tab from './gst/Gstr4Tab';
import HsnSacTab from './gst/HsnSacTab';
import ItcTab from './gst/ItcTab';
import ReconciliationTab from './gst/ReconciliationTab';
import FilingChecklistTab from './gst/FilingChecklistTab';
import RefundTab from './gst/RefundTab';
import ComingSoonTab from './gst/ComingSoonTab';
import DrillDownModal from './gst/DrillDownModal';
import ThemedSelect from '@/components/Common/ThemedSelect';

function GstReportsPanel(props: GstReportsPanelProps) {
  const {
    gstSummary,
    gstFilter,
    setGstFilter,
    gstTab,
    setGstTab,
    purchaseStats,
    handleToggleItcVerified,
    activeCompany,
    showToast,
    navigateTo,
    logAction,
  } = props;

const ledger = useMemo(() => activeCompany?.ledger || [], [activeCompany?.ledger]);
const now = new Date();
const summary = gstSummary;

const [drillDown, setDrillDown] = React.useState<{ open: boolean; title: string; taxHead: 'cgst' | 'sgst' | 'igst' | '' }>({ open: false, title: '', taxHead: '' });
const drillDownInvoices = React.useMemo(() => {
  if (!drillDown.open || !drillDown.taxHead) return [];
  return buildDrillDownInvoices(ledger, drillDown.taxHead, gstFilter);
}, [drillDown, ledger, gstFilter]);

const gstSalesLedger = React.useMemo(() => ledger.filter(inv => ['sale','credit_note','debit_note'].includes(inv.transactionType || 'sale')), [ledger]);
const gstPurchaseLedger = React.useMemo(() => ledger.filter(inv => ['purchase','purchase_debit_note'].includes(inv.transactionType || 'sale')), [ledger]);

const [gstr4Fy, setGstr4Fy] = React.useState(() => {
  const m = now.getMonth(); const y = now.getFullYear();
  const sy = m >= 3 ? y : y - 1;
  return `${sy}-${String(sy + 1).slice(2)}`;
});
const gstr4FyOptions = [0, 1, 2, 3, 4].map(i => { const m = now.getMonth(); const y = now.getFullYear(); const sy2 = (m >= 3 ? y : y - 1) - i; return `${sy2}-${String(sy2 + 1).slice(2)}`; });
const gstr4SalesLedger = React.useMemo(() => ledger.filter(inv => ['sale','credit_note','debit_note','quotation','bill_of_supply'].includes(inv.transactionType || 'sale')), [ledger]);
const gstr4PurchaseLedger = React.useMemo(() => ledger.filter(inv => ['purchase','purchase_debit_note'].includes(inv.transactionType || 'sale')), [ledger]);
const gstr4CompRate = safeNum(activeCompany?.compositionRate) || 1;
const gstr4Result: Gstr4Result | null = React.useMemo(() => activeCompany?.isCompositionDealer ? calculateGstr4(gstr4SalesLedger, gstr4PurchaseLedger, gstr4Fy, gstr4CompRate, activeCompany) : null, [activeCompany, gstr4Fy, gstr4SalesLedger, gstr4PurchaseLedger, gstr4CompRate]);

const years = (() => {
const set = new Set<string>(); ledger.forEach(inv => { if (inv.date) set.add(inv.date.substring(0, 4)); });
set.add(String(now.getFullYear())); return Array.from(set).sort().reverse();
})();

const maxTax = Math.max(1, ...summary.monthlyArr.map(m => m.totalTax));

return (
<div className="space-y-4 animate-fade-in" data-gst-print-area>
<h1 className="sr-only">GST Compliance Reports</h1>
<div className="flex items-center justify-between pb-2 border-b border-border">
<h2 className="section-title"><Icons.Shield className="mr-3 text-primary" /> GST Compliance Reports</h2>

<div className="eq-row no-print">
<button type="button" onClick={() => exportGstCsv(summary, gstFilter, showToast)} disabled={summary.invoiceCount === 0} className="btn-primary text-sm py-2 px-4 disabled:opacity-50 disabled:cursor-not-allowed"><Icons.FileCsv size={16} className="mr-2" /> Export GST CSV</button>

<button type="button" onClick={() => { const node = document.querySelector('[data-gst-print-area]'); if (!node) { showToast('Nothing to print yet.', 'error'); return; } const printWin = window.open('', '_blank', 'width=900,height=700'); if (!printWin) { showToast('Pop-up blocked. Please allow pop-ups for SmartBILL.', 'error'); return; } const safeName = escapeHtml(activeCompany?.name || ''); const stylesheets = Array.from(document.querySelectorAll('link[rel="stylesheet"], style')).map(el => el.outerHTML).join('\n'); printWin.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${`GST Compliance Report — ${safeName}`}</title>${stylesheets}<style>body{margin:0;padding:16px;background:#fff;color:#000;font-family:Inter,system-ui,sans-serif;}.no-print{display:none!important;}@page{size:A4;margin:10mm;}</style></head><body>${(node as HTMLElement).innerHTML}</body></html>`); printWin.document.close(); printWin.focus(); setTimeout(() => { try { printWin.print(); } catch(_e) {  } }, 250);  showToast('Opened print preview in a new window.', 'success'); }} className="btn-secondary text-sm py-2 px-4" title="Print this report (clean A4 layout)"><i className="fa-solid fa-print mr-2" aria-hidden="true"></i> Print</button>
</div>
</div>
<p className="text-muted-foreground text-sm font-medium">Track your CGST, SGST, and IGST tax liability across invoices. Filter by period and export a CSV summary for tax filing.</p>

<div className="card p-6">
<div className="flex-1 grid grid-cols-3 gap-3">
<div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="gstr-year">Year</label><ThemedSelect id="gstr-year" value={gstFilter.year} onChange={(e) => setGstFilter({ ...gstFilter, year: e.target.value, quarter: '', month: '' })} className="input-field w-full min-w-[120px] cursor-pointer text-sm py-2"><option value="">All Years</option>{years.map(y => <option key={y} value={y}>{y}</option>)}</ThemedSelect></div>
<div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="gstr-quarter">Quarter</label><ThemedSelect id="gstr-quarter" value={gstFilter.quarter} onChange={(e) => setGstFilter({ ...gstFilter, quarter: e.target.value, month: '' })} disabled={!gstFilter.year} className="input-field w-full min-w-[120px] cursor-pointer text-sm py-2 disabled:opacity-50"><option value="">All Quarters</option><option value="1">Q1 (Apr-Jun)</option><option value="2">Q2 (Jul-Sep)</option><option value="3">Q3 (Oct-Dec)</option><option value="4">Q4 (Jan-Mar)</option></ThemedSelect></div>
<div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="gstr-month">Month</label><ThemedSelect id="gstr-month" value={gstFilter.month} onChange={(e) => setGstFilter({ ...gstFilter, month: e.target.value, quarter: '' })} disabled={!gstFilter.year} className="input-field w-full min-w-[120px] cursor-pointer text-sm py-2 disabled:opacity-50"><option value="">All Months</option>{['01','02','03','04','05','06','07','08','09','10','11','12'].map(m => { const calY = parseInt(m, 10) <= 3 ? String(parseInt(gstFilter.year, 10) + 1) : gstFilter.year; return <option key={m} value={`${calY}-${m}`}>{new Date(2000, parseInt(m, 10) - 1, 1).toLocaleString('en-IN', { month: 'long' })}</option>; })}</ThemedSelect></div>
</div>
</div>

<div className="card p-3 no-print">
<div role="tablist" aria-label="GST report type" className="flex gap-1.5 flex-wrap items-center">
{PRIMARY_GST_TABS.map(t => (
<button key={t.id} id={`gst-tab-${t.id}`} type="button" role="tab" aria-selected={gstTab === t.id} aria-controls={`gst-panel-${t.id}`} tabIndex={gstTab === t.id ? 0 : -1} onKeyDown={(e) => handleGstTabKeyDown(e, gstTab, setGstTab)} onClick={() => setGstTab(t.id)} className={`h-10 px-3.5 rounded-lg text-sm font-semibold whitespace-nowrap border transition-colors flex items-center gap-2 ${gstTab === t.id ? "btn-primary border-transparent shadow-sm" : "border-border text-muted-foreground hover:text-foreground hover:bg-muted"}`}><i className={`fa-solid fa-${t.icon} text-xs`} aria-hidden="true"></i>{t.label}</button>
))}
</div>
</div>

{gstTab === 'summary' && (
  <div id="gst-panel-summary" role="tabpanel" aria-labelledby="gst-tab-summary" className="outline-none space-y-4">
  <GstSummaryTab
    summary={summary}
    gstFilter={gstFilter}
    activeCompany={activeCompany}
    purchaseStats={purchaseStats}
    gstSalesLedger={gstSalesLedger}
    gstPurchaseLedger={gstPurchaseLedger}
    maxTax={maxTax}
    showToast={showToast}
    logAction={logAction}
    setDrillDown={setDrillDown}
  />
  </div>
)}

{gstTab === 'gstr1' && (
  <div id="gst-panel-gstr1" role="tabpanel" aria-labelledby="gst-tab-gstr1" className="outline-none space-y-4">
  <Gstr1Tab
    summary={summary}
    gstFilter={gstFilter}
    activeCompany={activeCompany}
    showToast={showToast}
  />
  </div>
)}

{gstTab === 'gstr1a' && (
  <ComingSoonTab
    iconBoxGradient="from-primary/10 to-card"
    iconBoxRing="ring-primary/20"
    iconName="file-pen"
    iconColor="text-primary"
    title="GSTR-1A — Revised Inward Supplies"
    description="Revised inward supplies — auto-populated from GSTR-1 amendments."
    footnote="This return is applicable for recipients whose suppliers amend their GSTR-1 filings. Coming soon."
  />
)}

{gstTab === 'gstr4' && (
  <Gstr4Tab
    gstr4Result={gstr4Result}
    gstr4Fy={gstr4Fy}
    setGstr4Fy={setGstr4Fy}
    gstr4FyOptions={gstr4FyOptions}
    gstr4CompRate={gstr4CompRate}
    activeCompany={activeCompany}
    showToast={showToast}
  />
)}

{gstTab === 'gstr6' && (
  <ComingSoonTab
    iconBoxGradient="from-[var(--sb-info-soft)] to-card"
    iconBoxRing="ring-[color-mix(in_oklch,var(--sb-info)_20%,transparent)]"
    iconName="sitemap"
    iconColor="text-[var(--sb-info-ink)]"
    title="GSTR-6 — Input Service Distributor (ISD) Return"
    description="ISD return — for Input Service Distributors (Section 26)."
    footnote="This return is applicable for ISDs who distribute input tax credit to their units. Coming soon."
  />
)}

{gstTab === 'gstr7' && (
  <ComingSoonTab
    iconBoxGradient="from-destructive/10 to-card"
    iconBoxRing="ring-destructive/20"
    iconName="file-invoice-dollar"
    iconColor="text-destructive"
    title="GSTR-7 — TDS Return"
    description="TDS return — for TDS deductors (Section 39)."
    footnote="This return is applicable for notified entities deducting tax at source under GST. Coming soon."
  />
)}

{gstTab === 'gstr8' && (
  <ComingSoonTab
    iconBoxGradient="from-[var(--sb-warning-soft)] to-card"
    iconBoxRing="ring-[color-mix(in_oklch,var(--sb-warning)_20%,transparent)]"
    iconName="cart-shopping"
    iconColor="text-[var(--sb-warning-ink)]"
    title="GSTR-8 — TCS Return (E-commerce Operators)"
    description="TCS return — for e-commerce operators (Section 52)."
    footnote="This return is applicable for e-commerce operators required to collect tax at source on supplies made through their platform. Coming soon."
  />
)}

{gstTab === 'gstr10' && (
  <ComingSoonTab
    iconBoxGradient="from-muted to-card"
    iconBoxRing="ring-border"
    iconName="file-circle-xmark"
    iconColor="text-muted-foreground"
    title="GSTR-10 — Final Return (Cancellation of Registration)"
    description="Final return — on cancellation of registration (Section 45)."
    footnote="This return is applicable for cancellation of GST registration. Coming soon."
  />
)}

{gstTab === 'gstr3b' && (<div id="gst-panel-gstr3b" role="tabpanel" aria-labelledby="gst-tab-gstr3b" className="outline-none space-y-4"><PanelErrorBoundary panelName="GSTR-3B" resetKey={gstTab}><Suspense fallback={<Skeleton rows={6} cols={4} />}><Gstr3bPanel salesLedger={gstSalesLedger} purchaseLedger={gstPurchaseLedger} activeCompany={activeCompany} showToast={showToast} /></Suspense></PanelErrorBoundary></div>)}

{gstTab === 'gstr2b' && (<div id="gst-panel-gstr2b" role="tabpanel" aria-labelledby="gst-tab-gstr2b" className="outline-none space-y-4"><PanelErrorBoundary panelName="GSTR-2B Reconciliation" resetKey={gstTab}><Suspense fallback={<Skeleton rows={6} cols={4} />}><Gstr2bReconPanel purchaseLedger={gstPurchaseLedger} showToast={showToast} /></Suspense></PanelErrorBoundary></div>)}

{gstTab === 'reconciliation' && (
  <div id="gst-panel-reconciliation" role="tabpanel" aria-labelledby="gst-tab-reconciliation" className="outline-none space-y-4">
  <ReconciliationTab
    gstSalesLedger={gstSalesLedger}
    gstPurchaseLedger={gstPurchaseLedger}
    gstFilter={gstFilter}
    gstin={activeCompany?.gstNo || ''}
  />
  </div>
)}

{gstTab === 'gstr9' && (<div id="gst-panel-gstr9" role="tabpanel" aria-labelledby="gst-tab-gstr9" className="outline-none space-y-4"><PanelErrorBoundary panelName="GSTR-9 Annual Return" resetKey={gstTab}><Suspense fallback={<Skeleton rows={6} cols={4} />}><Gstr9Panel salesLedger={gstSalesLedger} purchaseLedger={gstPurchaseLedger} activeCompany={activeCompany} showToast={showToast} /></Suspense></PanelErrorBoundary></div>)}

{gstTab === 'gstr9c' && (<div id="gst-panel-gstr9c" role="tabpanel" aria-labelledby="gst-tab-gstr9c" className="outline-none space-y-4"><PanelErrorBoundary panelName="GSTR-9C Reconciliation" resetKey={gstTab}><Suspense fallback={<Skeleton rows={6} cols={4} />}><Gstr9cPanel salesLedger={gstSalesLedger} purchaseLedger={gstPurchaseLedger} activeCompany={activeCompany} showToast={showToast} /></Suspense></PanelErrorBoundary></div>) }

{gstTab === 'hsn' && (
  <HsnSacTab
    ledger={ledger}
    gstFilter={gstFilter}
  />
)}

{gstTab === 'itc' && (
  <ItcTab
    activeCompany={activeCompany}
    gstFilter={gstFilter}
    purchaseStats={purchaseStats}
    showToast={showToast}
    handleToggleItcVerified={handleToggleItcVerified}
  />
)}

{gstTab === 'filing' && (
  <div id="gst-panel-filing" role="tabpanel" aria-labelledby="gst-tab-filing" className="outline-none space-y-4">
  <FilingChecklistTab
    summary={summary}
    gstFilter={gstFilter}
    showToast={showToast}
    navigateTo={navigateTo}
  />
  </div>
)}

{gstTab === 'refund' && (
  <RefundTab showToast={showToast} gstPurchaseLedger={gstPurchaseLedger} gstSalesLedger={gstSalesLedger} gstFilter={gstFilter} />
)}

<DrillDownModal
  drillDown={drillDown}
  drillDownInvoices={drillDownInvoices}
  onClose={() => setDrillDown({ open: false, title: '', taxHead: '' })}
/>
</div>
);
}

export default React.memo(GstReportsPanel);
