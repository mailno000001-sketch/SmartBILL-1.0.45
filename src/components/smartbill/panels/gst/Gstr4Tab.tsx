'use client';
import { formatDate, formatCurrency, type Gstr4Result } from '@/utils';
import type { Company } from '@/types';
import { handleExportGstr4Json } from './gstReportsHelpers';
import type { Gstr4OutwardDetail, ShowToast } from './gstReportsTypes';
import ThemedSelect from '@/components/Common/ThemedSelect';
import { EmptyTableState } from '@/components/Common';

interface Gstr4TabProps {
  gstr4Result: Gstr4Result | null;
  gstr4Fy: string;
  setGstr4Fy: (_fy: string) => void;
  gstr4FyOptions: string[];
  gstr4CompRate: number;
  activeCompany: Company;
  showToast: ShowToast;
}

export default function Gstr4Tab(props: Gstr4TabProps) {
  const {
    gstr4Result,
    gstr4Fy,
    setGstr4Fy,
    gstr4FyOptions,
    gstr4CompRate,
    activeCompany,
    showToast,
  } = props;

  const banner = (
    <div className="bg-primary/10 border border-primary/20 rounded-2xl p-4 mb-4 flex items-start gap-3">
      <span className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-primary/20 text-primary shrink-0"><i className="fa-solid fa-file-lines" aria-hidden="true"></i></span>
      <div>
        <h3 className="text-sm font-bold text-primary">GSTR-4 — Annual Return for Composition Dealers (Section 39(2) CGST Act)</h3>
        <p className="text-xs text-primary font-medium mt-1 leading-5">Filed by 30th April of following FY. Composition dealers pay tax at a flat rate on total turnover and cannot collect GST or claim ITC (except RCM on GTA etc.).</p>
      </div>
    </div>
  );
  if (!activeCompany?.isCompositionDealer) {
    return (
      <>
        {banner}
        <div className="bg-[var(--sb-warning-soft)] border border-[color-mix(in_oklch,var(--sb-warning)_30%,transparent)] rounded-2xl p-6 text-center">
          <div className="w-12 h-12 rounded-xl bg-[color-mix(in_oklch,var(--sb-warning)_20%,transparent)] text-[var(--sb-warning-ink)] flex items-center justify-center mx-auto mb-3"><i className="fa-solid fa-triangle-exclamation text-lg" aria-hidden="true"></i></div>
          <h3 className="text-base font-bold text-[var(--sb-warning-ink)] mb-1">Not Applicable</h3>
          <p className="text-sm text-[var(--sb-warning-ink)] font-medium max-w-md mx-auto">GSTR-4 is only applicable to composition dealers. Enable Composition Scheme in Manage Companies to use this return.</p>
        </div>
      </>
    );
  }
  if (!gstr4Result) {
    return (
      <>
        {banner}
        <div className="card p-6 text-center text-sm text-muted-foreground">No GSTR-4 result available for FY {gstr4Fy}.</div>
      </>
    );
  }

  return (
    <>
      {banner}
      <>
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-bold text-foreground flex items-center tracking-tight"><i className="fa-solid fa-file-lines text-primary mr-2" aria-hidden="true"></i> GSTR-4 — FY {gstr4Fy}</h3>
            <div className="flex items-center gap-2">
              <ThemedSelect aria-label="Select financial year" value={gstr4Fy} onChange={(e) => setGstr4Fy(e.target.value)} className="text-xs border border-border rounded-md px-2 py-1 bg-card font-medium cursor-pointer">
                {gstr4FyOptions.map(f => <option key={f} value={f}>FY {f}</option>)}
              </ThemedSelect>
              <button type="button" onClick={() => handleExportGstr4Json(gstr4Result, gstr4Fy, activeCompany?.gstNo || '', showToast)} className="text-xs font-bold px-3 py-1.5 rounded-md bg-[var(--btn-primary-bg)] text-primary-foreground hover:bg-primary transition-colors flex items-center gap-1.5"><i className="fa-solid fa-file-export" aria-hidden="true"></i> Export GSTR-4 JSON</button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 mb-5">
            <div className="card p-5">
              <div className="flex items-start justify-between mb-2"><span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Total Turnover</span><span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-secondary text-muted-foreground"><i className="fa-solid fa-indian-rupee-sign text-xs" aria-hidden="true"></i></span></div>
              <span className="text-xl font-extrabold text-foreground tracking-tight leading-none tabular-nums">{formatCurrency(gstr4Result.summary.totalTurnover)}</span>
              <span className="text-xs text-muted-foreground mt-1.5 font-medium block">Outward supplies (FY)</span>
            </div>
            <div className="bg-card p-5 rounded-2xl border border-primary/20 shadow-sm">
              <div className="flex items-start justify-between mb-2"><span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Composition Tax Payable</span><span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-primary text-primary-foreground"><i className="fa-solid fa-percent text-xs" aria-hidden="true"></i></span></div>
              <span className="text-xl font-extrabold text-primary tracking-tight leading-none tabular-nums">{formatCurrency(gstr4Result.summary.compositionTaxPayable)}</span>
              <span className="text-xs text-muted-foreground mt-1.5 font-medium block">At {gstr4CompRate}% composition rate</span>
            </div>
            <div className="bg-card p-5 rounded-2xl border border-[color-mix(in_oklch,var(--sb-warning)_20%,transparent)] shadow-sm">
              <div className="flex items-start justify-between mb-2"><span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">RCM Tax Payable</span><span className="inline-flex items-center justify-center w-8 h-8 rounded-lg btn-secondary"><i className="fa-solid fa-truck-fast text-xs" aria-hidden="true"></i></span></div>
              <span className="text-xl font-extrabold text-[var(--sb-warning-ink)] tracking-tight leading-none tabular-nums">{formatCurrency(gstr4Result.summary.rcmTaxPayable)}</span>
              <span className="text-xs text-muted-foreground mt-1.5 font-medium block">Reverse charge on inward</span>
            </div>
            <div className="bg-primary/5 p-5 rounded-2xl border border-primary/20 shadow-sm">
              <div className="flex items-start justify-between mb-2"><span className="text-xs font-bold uppercase tracking-wider text-primary">Total Tax Payable</span><span className="inline-flex items-center justify-center w-8 h-8 rounded-lg btn-primary"><i className="fa-solid fa-calculator text-xs" aria-hidden="true"></i></span></div>
              <span className="text-xl font-extrabold text-primary tracking-tight leading-none tabular-nums">{formatCurrency(gstr4Result.summary.totalTaxPayable)}</span>
              <span className="text-xs text-muted-foreground mt-1.5 font-medium block">Composition + RCM</span>
            </div>
          </div>

          <div className="card p-5">
            <h4 className="text-sm font-bold text-muted-foreground mb-3 flex items-center"><i className="fa-solid fa-list text-muted-foreground mr-2 text-xs" aria-hidden="true"></i> Outward Supplies (Composition Tax)</h4>
            <div className="overflow-x-auto scrollbar-thin">
              <table className="sb-col-rules w-full text-left" aria-label="GstReports register">
                <thead>
                  <tr className="border-b border-border">
                    <th scope="col" className="table-header">Invoice No</th>
                    <th scope="col" className="table-header">Date</th>
                    <th scope="col" className="table-header text-right">Taxable Value</th>
                    <th scope="col" className="table-header text-right">Rate (%)</th>
                    <th scope="col" className="table-header text-right">Tax</th>
                  </tr>
                </thead>
                <tbody>
                  {gstr4Result.partII.outwardSupplies.details.length === 0 ? (
                    <EmptyTableState cols={5}><span className="text-muted-foreground text-sm italic">No outward supplies in FY {gstr4Fy}</span></EmptyTableState>
                  ) : gstr4Result.partII.outwardSupplies.details.map((d: Gstr4OutwardDetail, i: number) => (
                    <tr key={d.inum || `row-${i}`} className="border-b border-border hover:bg-muted">
                      <td className="table-cell font-semibold text-muted-foreground">

                        {d.note && <span className={`inline-block mr-1.5 px-1 py-0.5 rounded text-[10px] font-extrabold align-middle ${d.note === 'C' ? 'bg-orange-500/10 text-orange-600' : 'bg-teal-500/10 text-teal-600'}`} title={d.note === 'C' ? 'Credit note (reduces outward supplies)' : 'Debit note (increases outward supplies)'} aria-label={d.note === 'C' ? 'credit note' : 'debit note'}>{d.note === 'C' ? 'CN' : 'DN'}</span>}
                        {d.inum || '—'}
                      </td>
                      <td className="table-cell text-muted-foreground text-sm tabular-nums">{d.idt ? formatDate(d.idt) : '—'}</td>
                      <td className="table-cell text-right font-mono text-muted-foreground">{formatCurrency(d.txval)}</td>
                      <td className="table-cell text-right text-muted-foreground tabular-nums">{d.rate}%</td>
                      <td className="table-cell text-right font-mono text-primary font-semibold">{formatCurrency(d.tax)}</td>
                    </tr>
                  ))}
                </tbody>
                {gstr4Result.partII.outwardSupplies.details.length > 0 && (
                  <tfoot>
                    <tr className="border-t-2 border-border bg-muted">
                      <td colSpan={2} className="table-cell font-bold text-muted-foreground">TOTAL</td>
                      <td className="table-cell text-right font-mono font-bold text-foreground">{formatCurrency(gstr4Result.partII.outwardSupplies.taxable)}</td>
                      <td className="table-cell"></td>
                      <td className="table-cell text-right font-mono font-bold text-primary">{formatCurrency(gstr4Result.partII.outwardSupplies.taxPayable)}</td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        </>
    </>
  );
}
