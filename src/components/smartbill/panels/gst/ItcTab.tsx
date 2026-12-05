'use client';
import { useMemo, useRef } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Icons, EmptyTableState } from '@/components/Common';
import { formatDate, formatCurrency, csvCell, downloadCsv, getCachedTotals, safeNum, todayISO } from '@/utils';
import type { Invoice, Company } from '@/types';
import { isInvoiceInGstPeriod } from './gstReportsHelpers';
import type { GstFilter, PurchaseStats, ShowToast } from './gstReportsTypes';

interface ItcTabProps {
  activeCompany: Company;
  gstFilter: GstFilter;
  purchaseStats: PurchaseStats;
  showToast: ShowToast;
  handleToggleItcVerified: (_invId: string, _current: boolean) => void;
}

export default function ItcTab(props: ItcTabProps) {
  const { activeCompany, gstFilter, purchaseStats, showToast, handleToggleItcVerified } = props;

  const itcPurInvoices = useMemo(() => (activeCompany?.ledger || []).filter((inv: Invoice) => {
    const t = inv.transactionType || 'sale';
    if (t !== 'purchase' && t !== 'purchase_debit_note') return false;
    return isInvoiceInGstPeriod(inv.date, gstFilter);
  }), [activeCompany, gstFilter]);

  const itcScrollRef = useRef<HTMLDivElement>(null);
  // eslint-disable-next-line react-hooks/incompatible-library -- advisory only: no React Compiler in this build
  const itcVirtualizer = useVirtualizer({
    count: itcPurInvoices.length,
    getScrollElement: () => itcScrollRef.current,
    estimateSize: () => 36,
    overscan: 5,
    measureElement: (el) => el.getBoundingClientRect().height,
  });

  const totalTaxable = useMemo(() => itcPurInvoices.reduce((s, i) => {
    const t = i._totals || getCachedTotals(i);
    return s + safeNum(t.taxableAmount) * (i.transactionType === 'purchase_debit_note' ? -1 : 1);
  }, 0), [itcPurInvoices]);

  return (
    <>
      {activeCompany?.isCompositionDealer ? (
        <div className="bg-[var(--sb-warning-soft)] border border-[color-mix(in_oklch,var(--sb-warning)_30%,transparent)] rounded-2xl p-8 text-center shadow-sm">
          <div className="w-14 h-14 rounded-2xl bg-[color-mix(in_oklch,var(--sb-warning)_20%,transparent)] text-[var(--sb-warning-ink)] flex items-center justify-center mx-auto mb-4"><i className="fa-solid fa-percent text-xl" aria-hidden="true"></i></div>
          <h3 className="text-base font-bold text-[var(--sb-warning-ink)] mb-1.5">Composition Scheme — No ITC</h3>
          <p className="text-sm text-[var(--sb-warning-ink)] font-medium max-w-md mx-auto">{activeCompany.name} is registered under the Composition Scheme (rate {activeCompany.compositionRate || 1}%). Composition dealers are <strong>not eligible to claim Input Tax Credit</strong> under Section 10 of the CGST Act, 2017.</p>
          <p className="text-xs text-[var(--sb-warning-ink)] font-medium mt-3">Switch to a regular (non-composition) company profile to view the ITC summary.</p>
        </div>
      ) : (
        <>

          <div className="bg-card p-6 rounded-2xl border border-border shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-foreground flex items-center tracking-tight"><Icons.Receipt size={18} className="mr-2 text-[var(--sb-warning-ink)]" /> Input Tax Credit (ITC) Summary</h3>
              <button type="button" onClick={() => {
                const purInvoices = (activeCompany.ledger || []).filter((inv: Invoice) => { const t = inv.transactionType || 'sale'; if (t !== 'purchase' && t !== 'purchase_debit_note') return false; return isInvoiceInGstPeriod(inv.date, gstFilter); });
                if (!purInvoices.length) return showToast('No purchase invoices for the selected period.', 'error');
                const rows = [['Vendor GSTIN', 'Inv No', 'Date', 'Taxable', 'CGST (ITC)', 'SGST (ITC)', 'IGST (ITC)', 'Total ITC', 'ITC Eligible', 'GSTR-2B Verified']];
                purInvoices.forEach(inv => { const t = inv._totals || getCachedTotals(inv); const sign = inv.transactionType === 'purchase_debit_note' ? -1 : 1; const eligible = inv.sellerGst ? 'Yes' : 'No (no vendor GSTIN)';  rows.push([inv.sellerGst || '', inv.invoiceNumber || '', formatDate(inv.date), String((t.taxableAmount * sign).toFixed(2)), String((t.totalCgst*sign).toFixed(2)), String((t.totalSgst*sign).toFixed(2)), String((t.totalIgst*sign).toFixed(2)), String(((t.totalCgst+t.totalSgst+t.totalIgst)*sign).toFixed(2)), eligible, inv.itcVerified ? 'Yes' : 'No']); });
                const csvRows = rows.map(r => r.map(c => csvCell(c)).join(','));
                downloadCsv(`GSTR-2_ITC_${gstFilter.year || 'all'}_${todayISO()}.csv`, csvRows);
                showToast(`ITC register exported: ${purInvoices.length} bills.`);
              }} disabled={purchaseStats.count === 0} className="btn-secondary text-sm py-2 px-4 shadow-none disabled:opacity-50"><Icons.FileCsv size={14} className="mr-1.5" /> Export ITC CSV</button>
            </div>
            <p className="text-xs text-muted-foreground font-medium mb-4">Input Tax Credit from purchase bills + debit notes. ITC is eligible only when the vendor's GSTIN is present.</p>

            <div className="mb-4 flex items-start gap-3 bg-[var(--sb-warning-soft)] border border-[color-mix(in_oklch,var(--sb-warning)_30%,transparent)] rounded-xl p-3">
              <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-[color-mix(in_oklch,var(--sb-warning)_20%,transparent)] text-[var(--sb-warning-ink)] shrink-0"><i className="fa-solid fa-triangle-exclamation text-sm" aria-hidden="true"></i></span>
              <div>
                <p className="text-xs font-bold text-[var(--sb-warning-ink)] uppercase tracking-wider">ITC Eligibility Check</p>
                <p className="text-xs text-[var(--sb-warning-ink)] font-medium leading-5 mt-0.5">As per GST rules, ITC can only be claimed if the supplier's invoice appears in your <strong>GSTR-2B</strong> (auto-populated from suppliers' GSTR-1 filings). The eligibility badges above are based on vendor GSTIN presence only. For full compliance, cross-verify with GSTR-2B on the GST portal.</p>
              </div>
            </div>

            <div ref={itcScrollRef} className="overflow-auto scrollbar-thin max-h-96 -mx-2">

                  <table className="sb-col-rules w-full text-left text-xs" aria-label="GstReports register">
                    <thead><tr className="border-b border-border bg-card sticky top-0 z-[var(--z-sticky)]">
                      <th scope="col" className="px-2 py-2 font-semibold text-muted-foreground uppercase tracking-wider">Date</th>
                      <th scope="col" className="px-2 py-2 font-semibold text-muted-foreground uppercase tracking-wider">Vendor</th>
                      <th scope="col" className="px-2 py-2 font-semibold text-muted-foreground uppercase tracking-wider">Inv No</th>
                      <th scope="col" className="px-2 py-2 font-semibold text-muted-foreground text-right uppercase tracking-wider">Taxable</th>
                      <th scope="col" className="px-2 py-2 font-semibold text-muted-foreground text-right uppercase tracking-wider">CGST</th>
                      <th scope="col" className="px-2 py-2 font-semibold text-muted-foreground text-right uppercase tracking-wider">SGST</th>
                      <th scope="col" className="px-2 py-2 font-semibold text-muted-foreground text-right uppercase tracking-wider">IGST</th>
                      <th scope="col" className="px-2 py-2 font-semibold text-muted-foreground text-center uppercase tracking-wider">ITC</th>
                      <th scope="col" className="px-2 py-2 font-semibold text-muted-foreground text-center uppercase tracking-wider">GSTR-2B</th>
                    </tr></thead>
                    <tbody>
                      {itcPurInvoices.length === 0 ? (
                        <EmptyTableState cols={9}><div className="py-2 text-center text-muted-foreground text-sm font-medium">No purchase bills for this period.</div></EmptyTableState>
                      ) : (<>
                      {itcVirtualizer.getVirtualItems()[0]?.start > 0 && (
                        <tr aria-hidden="true" style={{ background: 'transparent', height: itcVirtualizer.getVirtualItems()[0].start }}><td colSpan={9} style={{ height: itcVirtualizer.getVirtualItems()[0].start, padding: 0, border: 0, background: 'transparent' }} /></tr>
                      )}
                      {itcVirtualizer.getVirtualItems().map((virtualRow) => {
                        const inv = itcPurInvoices[virtualRow.index];
                        const t = inv._totals || getCachedTotals(inv); const sign = inv.transactionType === 'purchase_debit_note' ? -1 : 1; const eligible = !!(inv.sellerGst); return (
                          <tr key={inv.id} data-index={virtualRow.index} ref={itcVirtualizer.measureElement} className="border-b border-border">
                            <td className="px-2 py-2 font-mono text-muted-foreground whitespace-nowrap">{formatDate(inv.date)}</td>
                            <td className="px-2 py-2 text-muted-foreground font-medium truncate max-w-[120px]">{inv.sellerName || '—'}</td>
                            <td className="px-2 py-2 font-mono text-muted-foreground">{inv.invoiceNumber || '—'}</td>
                            <td className="px-2 py-2 text-right text-muted-foreground tabular-nums">{formatCurrency(t.taxableAmount)}</td>
                            <td className="px-2 py-2 text-right text-muted-foreground tabular-nums">{formatCurrency(t.totalCgst * sign)}</td>
                            <td className="px-2 py-2 text-right text-muted-foreground tabular-nums">{formatCurrency(t.totalSgst * sign)}</td>
                            <td className="px-2 py-2 text-right text-muted-foreground tabular-nums">{formatCurrency(t.totalIgst * sign)}</td>
                            <td className="px-2 py-2 text-center"><span className={`px-1.5 py-0.5 rounded text-xs font-bold uppercase ${eligible ? 'badge-success' : 'badge-warning'}`}>{eligible ? 'Yes' : 'No GST'}</span></td>
                            <td className="px-2 py-2 text-center">{inv.itcVerified ? <button type="button" aria-label="Unverify GSTR-2B verification for this invoice" aria-pressed={inv.itcVerified} onClick={() => handleToggleItcVerified(inv.id, true)} className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-bold uppercase btn-primary hover:bg-primary/80 transition-colors" title="Click to remove GSTR-2B verification"><i className="fa-solid fa-check text-xs" aria-hidden="true"></i>Verified</button> : <label className="inline-flex items-center gap-1 cursor-pointer text-xs text-muted-foreground hover:text-primary font-semibold uppercase tracking-wider" title="Mark as GSTR-2B verified"><input type="checkbox" checked={false} onChange={() => handleToggleItcVerified(inv.id, false)} className="w-3 h-3 rounded border-border text-primary focus:ring-ring cursor-pointer" />Verify</label>}</td>
                          </tr>
                        ); })}
                      {(() => { const vi = itcVirtualizer.getVirtualItems(); const pad = vi.length ? itcVirtualizer.getTotalSize() - vi[vi.length - 1].end : 0; return pad > 0 ? (<tr aria-hidden="true" style={{ background: 'transparent', height: pad }}><td colSpan={9} style={{ height: pad, padding: 0, border: 0, background: 'transparent' }} /></tr>) : null; })()}
                      </>)}
                    </tbody>
                    <tfoot><tr className="border-t-2 border-border bg-muted sticky bottom-0 z-[var(--z-sticky)]">
                      <td colSpan={3} className="px-2 py-2.5 font-bold text-foreground">TOTAL ITC</td>

                      <td className="px-2 py-2.5 text-right font-bold text-foreground tabular-nums">{formatCurrency(totalTaxable)}</td>
                      <td className="px-2 py-2.5 text-right font-bold text-foreground tabular-nums">{formatCurrency(purchaseStats.totalItcCgst)}</td>
                      <td className="px-2 py-2.5 text-right font-bold text-foreground tabular-nums">{formatCurrency(purchaseStats.totalItcSgst)}</td>
                      <td className="px-2 py-2.5 text-right font-bold text-foreground tabular-nums">{formatCurrency(purchaseStats.totalItcIgst)}</td>
                      <td className="px-2 py-2.5"></td>
                      <td className="px-2 py-2.5 text-center font-bold text-primary tabular-nums">{itcPurInvoices.filter(i => i.itcVerified).length} ✓</td>
                    </tr></tfoot>
                  </table>
              </div>
          </div>
        </>
      )}
    </>
  );
}
