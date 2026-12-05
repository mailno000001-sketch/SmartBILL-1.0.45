'use client';
import { Icons } from '@/components/Common';
import { round2, formatCurrency, calculateGstr3b, applyRule88aSetoff } from '@/utils';
import type { Invoice } from '@/types';
import FilingStatusTracker from './FilingStatusTracker';
import type { GstSummary, GstFilter, PurchaseStats, Company, LogAction, ShowToast } from './gstReportsTypes';
import { useMemo } from 'react';

interface GstSummaryTabProps {
  summary: GstSummary;
  gstFilter: GstFilter;
  activeCompany: Company;
  purchaseStats: PurchaseStats;
  gstSalesLedger: Invoice[];
  gstPurchaseLedger: Invoice[];
  maxTax: number;
  showToast: ShowToast;
  logAction?: LogAction;
  setDrillDown: (_s: { open: boolean; title: string; taxHead: 'cgst' | 'sgst' | 'igst' | '' }) => void;
}

function ReconciliationRow({ label, a, b, delta }: { label: string; a: number; b: number; delta: number }) {
  const ok = Math.abs(delta) < 1;
  return (
    <div className={`grid grid-cols-12 gap-2 items-center px-3 py-2 rounded-lg ${ok ? 'bg-primary/10' : 'bg-[color-mix(in_oklch,var(--sb-warning-soft)_60%,transparent)]'} border ${ok ? 'border-primary/20' : 'border-[color-mix(in_oklch,var(--sb-warning)_30%,transparent)]'}`}>
      <div className="col-span-4 text-xs font-bold text-muted-foreground">{label}</div>
      <div className="col-span-3 text-right font-mono text-xs text-muted-foreground">{formatCurrency(a)}</div>
      <div className="col-span-1 text-center text-muted-foreground text-xs">vs</div>
      <div className="col-span-3 text-right font-mono text-xs text-muted-foreground">{formatCurrency(b)}</div>
      <div className={`col-span-1 text-right font-mono text-xs font-bold ${ok ? 'text-primary' : 'text-[var(--sb-warning-ink)]'}`} title={ok ? 'Matched' : `Difference of ${formatCurrency(Math.abs(delta))}`}>{ok ? '✓' : `Δ ${formatCurrency(Math.abs(delta))}`}</div>
    </div>
  );
}

export default function GstSummaryTab(props: GstSummaryTabProps) {
  const {
    summary,
    gstFilter,
    activeCompany,
    purchaseStats,
    gstSalesLedger,
    gstPurchaseLedger,
    maxTax,
    showToast,
    logAction,
    setDrillDown,
  } = props;

  const reconciliation = useMemo(() => {
    const hasMonth = !!(gstFilter.year && gstFilter.month);
    if (!hasMonth) return null;
    const [yr = '', mo = ''] = (gstFilter.month || '').split('-');
    let gstr3b: ReturnType<typeof calculateGstr3b> | null = null;
    try { gstr3b = calculateGstr3b(gstSalesLedger, gstPurchaseLedger, { year: yr, month: mo }); } catch { gstr3b = null; }
    const gstr1Outward = summary.outputTaxTotal ?? summary.totalTax;
    const gstr3bOutward = gstr3b ? round2(gstr3b.outward.b2b.cgst + gstr3b.outward.b2b.sgst + gstr3b.outward.b2b.igst + gstr3b.outward.b2c.cgst + gstr3b.outward.b2c.sgst + gstr3b.outward.b2c.igst + gstr3b.outward.exports.cgst + gstr3b.outward.exports.sgst + gstr3b.outward.exports.igst + gstr3b.outward.debitNotes.cgst + gstr3b.outward.debitNotes.sgst + gstr3b.outward.debitNotes.igst) : 0;
    const booksItc = purchaseStats.totalItc;
    const gstr3bItc = gstr3b ? round2(gstr3b.itc.net.cgst + gstr3b.itc.net.sgst + gstr3b.itc.net.igst) : 0;
    const delta1 = round2(gstr1Outward - gstr3bOutward);
    const delta2 = round2(booksItc - gstr3bItc);
    return { yr, mo, gstr1Outward, gstr3bOutward, booksItc, gstr3bItc, delta1, delta2 };
  }, [gstFilter.year, gstFilter.month, gstSalesLedger, gstPurchaseLedger, summary.outputTaxTotal, summary.totalTax, purchaseStats.totalItc]);

  return (
    <>

      <FilingStatusTracker logAction={logAction} showToast={showToast} ledger={activeCompany?.ledger || []} />

      <div className="stat-grid">
        <div onClick={() => setDrillDown({ open: true, title: 'CGST Collected — Underlying Invoices', taxHead: 'cgst' })} role="button" tabIndex={0} onKeyDown={(e) => {  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setDrillDown({ open: true, title: 'CGST Collected — Underlying Invoices', taxHead: 'cgst' }); } }} className="relative overflow-hidden bg-primary/5 p-5 rounded-2xl border border-border shadow-sm cursor-pointer hover:shadow-md hover:border-primary/30 transition-all">
          <div className="flex items-center justify-between gap-2 mb-3"><span className="text-muted-foreground text-xs font-bold uppercase tracking-wider">CGST Collected</span><span className="inline-flex items-center justify-center w-9 h-9 rounded-lg btn-primary shadow-sm shrink-0"><i className="fa-solid fa-percent text-sm leading-none" aria-hidden="true"></i></span></div>
          <span className="block text-2xl font-extrabold text-foreground tracking-tight leading-none tabular-nums">{formatCurrency(summary.outputCgst ?? summary.totalCgst)}</span>
          <span className="block text-xs text-muted-foreground mt-2 font-medium">Central GST · Click for details</span>
        </div>
        <div onClick={() => setDrillDown({ open: true, title: 'SGST Collected — Underlying Invoices', taxHead: 'sgst' })} role="button" tabIndex={0} onKeyDown={(e) => {  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setDrillDown({ open: true, title: 'SGST Collected — Underlying Invoices', taxHead: 'sgst' }); } }} className="relative overflow-hidden bg-primary/5 p-5 rounded-2xl border border-border shadow-sm cursor-pointer hover:shadow-md hover:border-primary/30 transition-all">
          <div className="flex items-center justify-between gap-2 mb-3"><span className="text-muted-foreground text-xs font-bold uppercase tracking-wider">SGST Collected</span><span className="inline-flex items-center justify-center w-9 h-9 rounded-lg btn-primary shadow-sm shrink-0"><i className="fa-solid fa-percent text-sm leading-none" aria-hidden="true"></i></span></div>
          <span className="block text-2xl font-extrabold text-foreground tracking-tight leading-none tabular-nums">{formatCurrency(summary.outputSgst ?? summary.totalSgst)}</span>
          <span className="block text-xs text-muted-foreground mt-2 font-medium">State GST · Click for details</span>
        </div>
        <div onClick={() => setDrillDown({ open: true, title: 'IGST Collected — Underlying Invoices', taxHead: 'igst' })} role="button" tabIndex={0} onKeyDown={(e) => {  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setDrillDown({ open: true, title: 'IGST Collected — Underlying Invoices', taxHead: 'igst' }); } }} className="relative overflow-hidden bg-primary/5 p-5 rounded-2xl border border-border shadow-sm cursor-pointer hover:shadow-md hover:border-primary/30 transition-all">
          <div className="flex items-center justify-between gap-2 mb-3"><span className="text-muted-foreground text-xs font-bold uppercase tracking-wider">IGST Collected</span><span className="inline-flex items-center justify-center w-9 h-9 rounded-lg btn-primary shadow-sm shrink-0"><i className="fa-solid fa-percent text-sm leading-none" aria-hidden="true"></i></span></div>
          <span className="block text-2xl font-extrabold text-foreground tracking-tight leading-none tabular-nums">{formatCurrency(summary.outputIgst ?? summary.totalIgst)}</span>
          <span className="block text-xs text-muted-foreground mt-2 font-medium">Integrated GST · Click for details</span>
        </div>
        <div className="relative overflow-hidden bg-primary/5 p-5 rounded-2xl border border-border shadow-sm">
          <div className="flex items-center justify-between gap-2 mb-3"><span className="text-muted-foreground text-xs font-bold uppercase tracking-wider">Total Tax Liability</span><span className="inline-flex items-center justify-center w-9 h-9 rounded-lg btn-primary shadow-sm shrink-0"><i className="fa-solid fa-indian-rupee-sign text-sm leading-none" aria-hidden="true"></i></span></div>
          <span className="block text-2xl font-extrabold text-foreground tracking-tight leading-none tabular-nums">{formatCurrency(summary.outputTaxTotal ?? summary.totalTax)}</span>
          <span className="block text-xs text-muted-foreground mt-2 font-medium">CGST + SGST + IGST</span>
        </div>
      </div>

      <div className="stat-grid">
        <div className="card p-5 flex items-center gap-4">
          <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-secondary text-muted-foreground shrink-0"><i className="fa-solid fa-file-invoice-dollar" aria-hidden="true"></i></span>
          <div><span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Total Taxable Value</span><span className="block text-lg font-bold text-foreground tabular-nums">{formatCurrency(summary.outputTaxable ?? summary.totalTaxable)}</span><span className="block text-xs text-muted-foreground mt-0.5">{summary.outputInvoiceCount ?? summary.invoiceCount} invoice{(summary.outputInvoiceCount ?? summary.invoiceCount) === 1 ? '' : 's'}</span></div>
        </div>
        <div className="card p-5 flex items-center gap-4">
          <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl badge-success shrink-0"><i className="fa-solid fa-circle-check" aria-hidden="true"></i></span>
          <div><span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Total Received</span><span className="block text-lg font-bold text-primary tabular-nums">{formatCurrency(summary.outputPaid ?? summary.totalPaid)}</span></div>
        </div>
        <div className="card p-5 flex items-center gap-4">
          <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl badge-danger shrink-0"><i className="fa-solid fa-circle-exclamation" aria-hidden="true"></i></span>
          <div><span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Outstanding</span><span className="block text-lg font-bold text-destructive tabular-nums">{formatCurrency(summary.outputOutstanding ?? summary.totalOutstanding)}</span></div>
        </div>
      </div>

      {activeCompany?.isCompositionDealer ? (
        <div className="bg-[var(--sb-warning-soft)] border border-[color-mix(in_oklch,var(--sb-warning)_30%,transparent)] rounded-2xl p-5 shadow-sm">
          <div className="flex items-start gap-3">
            <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-[color-mix(in_oklch,var(--sb-warning)_20%,transparent)] text-[var(--sb-warning-ink)] shrink-0"><i className="fa-solid fa-percent" aria-hidden="true"></i></span>
            <div>
              <span className="block text-xs font-bold uppercase tracking-wider text-[var(--sb-warning-ink)]">Composition Scheme — No ITC</span>
              <p className="text-xs text-[var(--sb-warning-ink)] mt-1 font-medium leading-5">{activeCompany.name} is registered under the Composition Scheme at {activeCompany.compositionRate || 1}% rate. Composition dealers cannot collect GST on sales or claim Input Tax Credit. Tax payable is computed as <strong>{activeCompany.compositionRate || 1}% × total turnover</strong>.</p>
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">

          <div className="relative overflow-hidden bg-primary/5 p-5 rounded-2xl border border-border shadow-sm">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div>
                <span className="text-muted-foreground text-xs font-bold uppercase tracking-wider">Input Tax Credit (ITC)</span>
                <p className="text-xs text-muted-foreground mt-0.5 font-medium">GST paid on purchases — available as credit</p>
              </div>
              <span className="inline-flex items-center justify-center w-9 h-9 rounded-lg btn-primary shadow-sm shrink-0"><Icons.Receipt size={16} /></span>
            </div>
            <div className="grid grid-cols-3 gap-3 mt-3">
              <div className="bg-card/70 rounded-lg p-2.5 border border-border">
                <div className="text-xs font-bold uppercase tracking-wider text-muted-foreground">CGST</div>
                <div className="text-sm font-bold text-foreground font-mono mt-0.5">{formatCurrency(purchaseStats.totalItcCgst)}</div>
              </div>
              <div className="bg-card/70 rounded-lg p-2.5 border border-border">
                <div className="text-xs font-bold uppercase tracking-wider text-muted-foreground">SGST</div>
                <div className="text-sm font-bold text-foreground font-mono mt-0.5">{formatCurrency(purchaseStats.totalItcSgst)}</div>
              </div>
              <div className="bg-card/70 rounded-lg p-2.5 border border-border">
                <div className="text-xs font-bold uppercase tracking-wider text-muted-foreground">IGST</div>
                <div className="text-sm font-bold text-foreground font-mono mt-0.5">{formatCurrency(purchaseStats.totalItcIgst)}</div>
              </div>
            </div>
            <div className="flex items-center justify-between mt-4 pt-3 border-t border-border">
              <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Total ITC</span>
              <span className="text-xl font-extrabold text-foreground font-mono tracking-tight">{formatCurrency(purchaseStats.totalItc)}</span>
            </div>
          </div>

          {(() => {
            const outputTax = summary.outputTaxTotal ?? summary.totalTax;
            const outCgst = (summary.outputCgst ?? summary.totalCgst) || 0;
            const outSgst = (summary.outputSgst ?? summary.totalSgst) || 0;
            const outIgst = (summary.outputIgst ?? summary.totalIgst) || 0;
            const inCgst = purchaseStats.totalItcCgst || 0;
            const inSgst = purchaseStats.totalItcSgst || 0;
            const inIgst = purchaseStats.totalItcIgst || 0;
            const setoff = applyRule88aSetoff(
              { taxable: 0, cgst: round2(outCgst), sgst: round2(outSgst), igst: round2(outIgst), cess: 0 },
              { taxable: 0, cgst: round2(inCgst), sgst: round2(inSgst), igst: round2(inIgst), cess: 0 },
            );
            const itc = round2(setoff.itcUsed.cgst + setoff.itcUsed.sgst + setoff.itcUsed.igst);
            const netTax = round2(outputTax - itc);
            const isRefund = netTax < 0;
            const netAbs = Math.abs(netTax);
            return (
              <div className="relative overflow-hidden bg-primary/5 p-5 rounded-2xl border border-border shadow-sm">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div>
                    <span className="text-muted-foreground text-xs font-bold uppercase tracking-wider">Net Tax Payable</span>
                    <p className="text-xs text-muted-foreground mt-0.5 font-medium">{isRefund ? 'ITC exceeds Output Tax — refund due' : 'Output Tax minus ITC — pay to government'}</p>
                  </div>
                  <span className="inline-flex items-center justify-center w-9 h-9 rounded-lg btn-primary shadow-sm shrink-0"><i className="fa-solid fa-indian-rupee-sign text-sm leading-none" aria-hidden="true"></i></span>
                </div>
                <div className="space-y-1.5 mt-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-muted-foreground font-medium">Output Tax (Sales)</span>
                    <span className="font-bold text-foreground font-mono">+ {formatCurrency(outputTax)}</span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-muted-foreground font-medium">Less: Input Tax Credit</span>
                    <span className="font-bold text-foreground font-mono">− {formatCurrency(itc)}</span>
                  </div>
                </div>
                <div className="flex items-center justify-between mt-4 pt-3 border-t border-border">
                  <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider">{isRefund ? 'Refund Due' : 'Tax Payable'}</span>
                  <span className={`text-2xl font-extrabold font-mono tracking-tight ${isRefund ? 'text-primary' : 'text-destructive'}`}>{formatCurrency(netAbs)}</span>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {!reconciliation ? (
        <div className="card p-5">
          <h3 className="text-sm font-bold text-foreground uppercase tracking-wider flex items-center mb-2"><i className="fa-solid fa-scale-balanced text-primary mr-2" aria-hidden="true"></i> Reconciliation (GSTR-1 ↔ 3B ↔ Books)</h3>
          <p className="text-xs text-muted-foreground font-medium">Pick a Year + Month above to compute reconciliation deltas between GSTR-1 outward, GSTR-3B outward, and ITC books.</p>
        </div>
      ) : (
        <div className="card p-5">
          <h3 className="text-sm font-bold text-foreground uppercase tracking-wider flex items-center mb-3"><i className="fa-solid fa-scale-balanced text-primary mr-2" aria-hidden="true"></i> Reconciliation — {reconciliation.yr}-{reconciliation.mo}</h3>
          <div className="space-y-2">
            <ReconciliationRow label="GSTR-1 outward vs GSTR-3B 3.1 outward" a={reconciliation.gstr1Outward} b={reconciliation.gstr3bOutward} delta={reconciliation.delta1} />
            <ReconciliationRow label="Books ITC vs GSTR-3B 4 net ITC" a={reconciliation.booksItc} b={reconciliation.gstr3bItc} delta={reconciliation.delta2} />
          </div>
          <p className="text-xs text-muted-foreground font-medium mt-3 leading-5">Mismatches &gt; ₹1 are flagged in amber — investigate before filing. The most common cause is a credit note / debit note entered after the GSTR-1 was exported but before GSTR-3B was filed.</p>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">

        <div className="bg-card p-5 md:p-6 rounded-2xl border border-border shadow-sm">
          <div className="flex items-center justify-between mb-4"><h3 className="text-lg font-bold text-foreground flex items-center tracking-tight"><Icons.MoneyBill size={18} className="mr-2 text-primary" /> Monthly Tax (all transactions)</h3><span className="text-xs text-muted-foreground font-semibold uppercase tracking-wider">{gstFilter.year || 'All time'}</span></div>
          {summary.monthlyArr.length === 0 ? (
            <div className="h-[200px] flex flex-col items-center justify-center text-muted-foreground"><div className="w-12 h-12 rounded-xl bg-secondary flex items-center justify-center mb-3"><Icons.Shield size={20} /></div><p className="text-xs font-medium">No tax data for this period.</p></div>
          ) : (
            <div className="space-y-2.5">
              {summary.monthlyArr.slice(0, 12).map(m => (
                <div key={m.ym} className="flex items-center gap-3">
                  <span className="text-xs font-mono font-semibold text-muted-foreground w-16 shrink-0">{m.ym}</span>
                  <div className="flex-1 h-6 bg-muted rounded-md overflow-hidden relative">

                    <div className="h-full bg-primary rounded-md transition-all duration-[var(--transition-slow)]" style={{ width: `${(m.totalTax / maxTax) * 100}%` }}></div>
                  </div>
                  <span className="text-xs font-bold text-muted-foreground w-24 text-right shrink-0 tabular-nums">{formatCurrency(m.totalTax)}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-card p-5 md:p-6 rounded-2xl border border-border shadow-sm">
          <h3 className="text-lg font-bold text-foreground flex items-center tracking-tight mb-4"><Icons.ListCheck size={18} className="mr-2 text-primary" /> Period Breakdown</h3>
          {summary.monthlyArr.length === 0 ? (
            <div className="py-12 text-center flex flex-col items-center"><div className="w-12 h-12 rounded-xl bg-secondary flex items-center justify-center mb-3"><Icons.FileText size={22} className="text-muted-foreground" /></div><h4 className="text-sm font-semibold text-muted-foreground mb-1">No invoices in the selected period</h4><p className="text-xs text-muted-foreground max-w-xs">Try a different year or month, or create invoices dated in this period.</p></div>
          ) : (
            <div className="overflow-x-auto -mx-2">
              <table className="sb-col-rules w-full text-left text-xs" aria-label="GstReports register"><caption className="sr-only"></caption>
                <thead><tr className="border-b border-border">
                  <th scope="col" className="px-2 py-2 font-semibold text-muted-foreground uppercase tracking-wider">Month</th>
                  <th scope="col" className="px-2 py-2 font-semibold text-muted-foreground text-right uppercase tracking-wider">CGST (incl. input)</th>
                  <th scope="col" className="px-2 py-2 font-semibold text-muted-foreground text-right uppercase tracking-wider">SGST (incl. input)</th>
                  <th scope="col" className="px-2 py-2 font-semibold text-muted-foreground text-right uppercase tracking-wider">IGST (incl. input)</th>
                  <th scope="col" className="px-2 py-2 font-semibold text-muted-foreground text-right uppercase tracking-wider">Total Tax (incl. input)</th>
                </tr></thead>
                <tbody>
                  {summary.monthlyArr.slice(0, 12).map(m => (
                    <tr key={m.ym} className="border-b border-border hover:bg-muted/50 transition-colors">
                      <td className="px-2 py-2 font-mono font-semibold text-muted-foreground">{m.ym}</td>
                      <td className="px-2 py-2 text-right text-muted-foreground font-medium tabular-nums">{formatCurrency(m.cgst)}</td>
                      <td className="px-2 py-2 text-right text-muted-foreground font-medium tabular-nums">{formatCurrency(m.sgst)}</td>
                      <td className="px-2 py-2 text-right text-muted-foreground font-medium tabular-nums">{formatCurrency(m.igst)}</td>
                      <td className="px-2 py-2 text-right font-bold text-foreground tabular-nums">{formatCurrency(m.totalTax)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot><tr className="border-t-2 border-border bg-muted/50">

                  <td className="px-2 py-2.5 font-bold text-foreground">TOTAL</td>
                  <td className="px-2 py-2.5 text-right font-bold text-foreground tabular-nums">{formatCurrency(summary.outputCgst ?? summary.totalCgst)}</td>
                  <td className="px-2 py-2.5 text-right font-bold text-foreground tabular-nums">{formatCurrency(summary.outputSgst ?? summary.totalSgst)}</td>
                  <td className="px-2 py-2.5 text-right font-bold text-foreground tabular-nums">{formatCurrency(summary.outputIgst ?? summary.totalIgst)}</td>
                  <td className="px-2 py-2.5 text-right font-bold text-primary tabular-nums">{formatCurrency(summary.outputTaxTotal ?? summary.totalTax)}</td>
                </tr></tfoot>
              </table>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
