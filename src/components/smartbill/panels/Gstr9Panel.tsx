'use client';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Icons } from '@/components/Common';
import { formatCurrency, round2, calculateGstr9, escapeHtml } from '@/utils';
import type { Gstr9Result } from '@/utils/gst-returns';
import type { Company, Invoice } from '@/types';
import {
  getGstWorker,
  buildFYList,
  rowTotal,
  SectionTitle,
  AnnualTable,
} from './gst/gstPanelShared';
import { computeItcReversalTotals, loadItcReversalWorksheet } from './Gstr3bPanel';
import ThemedSelect from '@/components/Common/ThemedSelect';

export { getGstWorker, buildFYList, rowTotal, SectionTitle, AnnualTable } from './gst/gstPanelShared';
export type { AnnualTableRow } from './gst/gstPanelShared';

interface Gstr9HsnRow {
  hsn: string;
  qty: number;
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
  cess: number;
}

export interface Gstr9PanelProps {
  salesLedger: Invoice[];
  purchaseLedger: Invoice[];
  activeCompany: Company;
  showToast: (_msg: string, _type?: string, _opts?: { retryAction?: () => void; retryLabel?: string; persistent?: boolean; undoAction?: () => void; undoLabel?: string }) => void;
}

function Gstr9Panel(props: Gstr9PanelProps) {
  const { salesLedger, purchaseLedger, activeCompany, showToast } = props;
  const fyList = useMemo(() => buildFYList(), []);
  const [fy, setFy] = useState<string>(fyList[0] || '');

  const [result, setResult] = useState<Gstr9Result | null>(null);
  const [isComputing, setIsComputing] = useState<boolean>(false);
  const reqIdRef = useRef(0);
  const latestReqIdRef = useRef(0);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [itcWorksheet, setItcWorksheet] = useState<Awaited<ReturnType<typeof loadItcReversalWorksheet>> | null>(null);
  useEffect(() => {
    let cancelled = false;
    loadItcReversalWorksheet(activeCompany?.id).then(ws => {
      if (!cancelled) setItcWorksheet(ws);
    }).catch(() => {  });
    return () => { cancelled = true; };
  }, [activeCompany?.id]);
  const itcReversals = useMemo(
    () => computeItcReversalTotals(purchaseLedger || [], itcWorksheet),
    [purchaseLedger, itcWorksheet],
  );
  const reversalsPending = itcWorksheet === null;

  const inputsRef = useRef({ salesLedger, purchaseLedger, fy, activeCompany, itcReversals });
  useEffect(() => {
    inputsRef.current = { salesLedger, purchaseLedger, fy, activeCompany, itcReversals };
  });

  const [prevFy, setPrevFy] = useState(fy);
  if (fy !== prevFy) {
    setPrevFy(fy);
    if (!fy) {
      setResult(null);
      setIsComputing(false);
    }
  }

  useEffect(() => {
    const worker = getGstWorker();
    if (!worker) return;
    const onMessage = (e: MessageEvent) => {
      const { type, reqId, result: r, error } = e.data || {};
      if (type !== 'gstr9' || reqId !== latestReqIdRef.current) return;
      setIsComputing(false);
      if (error) {
        console.error('[Gstr9Panel] worker error, falling back to sync:', error);
        try {
          const { salesLedger: s, purchaseLedger: p, fy: f, activeCompany: ac, itcReversals: ir } = inputsRef.current;
          setResult(calculateGstr9(s || [], p || [], f, ac, ir || undefined));
        } catch (err2) {
          console.error('calculateGstr9 sync fallback failed:', err2);
          setResult(null);
        }
      } else {
        setResult(r);
      }
    };
    worker.addEventListener('message', onMessage);
    return () => {
      worker.removeEventListener('message', onMessage);
    };
  }, []);

  useEffect(() => {
    if (!fy || itcWorksheet === null) return;
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      const worker = getGstWorker();
      const myReqId = ++reqIdRef.current;
      latestReqIdRef.current = myReqId;
      if (!worker) {
        try {
          setResult(calculateGstr9(salesLedger || [], purchaseLedger || [], fy, activeCompany, itcReversals));
        } catch (err) {
          console.error('calculateGstr9 sync fallback failed:', err);
          setResult(null);
        }
        setIsComputing(false);
        return;
      }
      setIsComputing(true);
      worker.postMessage({
        type: 'gstr9',
        reqId: myReqId,
        payload: {
          salesLedger: salesLedger || [],
          purchaseLedger: purchaseLedger || [],
          fy,
          activeCompany,
          itcReversals,
        },
      });
    }, 300);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [salesLedger, purchaseLedger, fy, activeCompany, itcReversals, itcWorksheet]);

  const gstin = activeCompany?.gstNo || '';

  const exportJson = () => {
    if (!result) {
      showToast('Pick a financial year first.', 'error');
      return;
    }
    if (isComputing || reversalsPending) {
      showToast('GSTR-9 is still being computed — export once the figures finish updating.', 'error');
      return;
    }
    const payload = {
      gstin,
      fy,
      ret_period: fy,
      itcAvailable: {
        txval: round2(result.itcAvailable.taxable),
        camt: round2(result.itcAvailable.cgst),
        samt: round2(result.itcAvailable.sgst),
        iamt: round2(result.itcAvailable.igst),
        csmt: round2(result.itcAvailable.cess),
      },
      itcReversed: {
        txval: round2(result.itcReversed.taxable),
        camt: round2(result.itcReversed.cgst),
        samt: round2(result.itcReversed.sgst),
        iamt: round2(result.itcReversed.igst),
        csmt: round2(result.itcReversed.cess),
      },
      itcNet: {
        txval: round2(result.itcNet.taxable),
        camt: round2(result.itcNet.cgst),
        samt: round2(result.itcNet.sgst),
        iamt: round2(result.itcNet.igst),
        csmt: round2(result.itcNet.cess),
      },
      outputTax: {
        txval: round2(result.outputTax.taxable),
        camt: round2(result.outputTax.cgst),
        samt: round2(result.outputTax.sgst),
        iamt: round2(result.outputTax.igst),
        csmt: round2(result.outputTax.cess),
      },
      taxPaid: {
        txval: round2(result.taxPaid.taxable),
        camt: round2(result.taxPaid.cgst),
        samt: round2(result.taxPaid.sgst),
        iamt: round2(result.taxPaid.igst),
        csmt: round2(result.taxPaid.cess),
      },
      computedTaxLiability: round2(rowTotal(result.outputTax) - rowTotal(result.itcNet)),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `GSTR-9_${gstin || 'UNKNOWN'}_${fy}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast(`GSTR-9 JSON exported for FY ${fy}.`);
  };

  const netLiability = result ? round2(rowTotal(result.outputTax) - rowTotal(result.itcNet)) : 0;

  return (
    <div className="space-y-4 animate-fade-in">

      <div className="flex items-center justify-between pb-2 border-b border-border">
        <h2 className="section-title">
          <i className="fa-solid fa-calendar-days mr-3 text-primary" aria-hidden="true" /> GSTR-9 — Annual Return
        </h2>

        <div className="eq-row">
        <button
          type="button"
          onClick={exportJson}
          disabled={!result || isComputing || reversalsPending}
          className="btn-primary text-sm py-2 px-4 disabled:opacity-50 disabled:cursor-not-allowed"
          title="Download portal-format GSTR-9 JSON"
        >
          <Icons.FileCode size={16} className="mr-2" /> Export JSON
        </button>

        <button type="button" onClick={() => { const w = window.open('', '_blank', 'width=900,height=700'); if (!w) return; const safeFy = escapeHtml(fy); const safeJson = JSON.stringify(result, null, 2).replace(/</g, '\\u003c'); w.document.write(`<html><head><title>GSTR-9 — FY ${safeFy}</title><style>body{font-family:Arial,sans-serif;padding:20px}h1{font-size:18px}pre{font-size:11px}</style></head><body><h1>GSTR-9 — Financial Year ${safeFy}</h1><pre>${safeJson}</pre></body></html>`); w.document.close(); w.print(); }} disabled={!result || isComputing || reversalsPending} className="btn-secondary text-sm py-2 px-4 disabled:opacity-50 disabled:cursor-not-allowed" title="Print GSTR-9"><i className="fa-solid fa-print mr-2" aria-hidden="true"></i> Print</button>
        </div>
      </div>
      <p className="text-muted-foreground text-sm font-medium">
        Annual reconciliation return under Section 44 of the CGST Act. Due by 31st December following the financial year. Aggregates all 12 monthly GSTR-3B filings.
      </p>

      <div className="card p-6">
        <div className="flex-1">
          <label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="gstr9-financialYear">Financial Year</label>
          <ThemedSelect id="gstr9-financialYear" value={fy} onChange={(e) => setFy(e.target.value)} className="input-field cursor-pointer text-sm py-2">
            {fyList.map((f) => <option key={f} value={f}>FY {f}</option>)}
          </ThemedSelect>
        </div>
        <div className="text-right">
          <span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Annual Period</span>
          <span className="text-lg font-bold text-foreground font-mono">FY {fy}</span>

          {(isComputing || reversalsPending) && result && (
            <span className="inline-flex items-center gap-1 mt-1 text-xs font-medium text-primary">
              <i className="fa-solid fa-circle-notch fa-spin" aria-hidden="true"></i> Updating…
            </span>
          )}
        </div>
      </div>

      {(isComputing || reversalsPending) && !result ? (
        <div className="card p-6 text-center text-muted-foreground text-sm font-medium flex items-center justify-center gap-2">
          <i className="fa-solid fa-circle-notch fa-spin text-primary" aria-hidden="true"></i>
          {reversalsPending ? 'Loading ITC reversal worksheet…' : 'Computing GSTR-9 in background…'}
        </div>
      ) : !result ? (
        <div className="card p-6 text-center text-muted-foreground text-sm font-medium">Select a financial year to compute GSTR-9.</div>
      ) : (
        <>

          <div className="card p-6">
            <SectionTitle
              icon={<Icons.FileText size={18} />}
              title="Part I — Basic Information"
              subtitle="Taxpayer identification — portal pre-fills, ERP provides data"
            />

            <div className="stat-grid">
              <div><span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">GSTIN</span><span className="font-mono font-semibold text-foreground text-sm break-all">{result.partI?.gstin || '—'}</span></div>
              <div><span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Financial Year</span><span className="font-mono font-semibold text-foreground">FY {result.partI?.fy || fy}</span></div>
              <div><span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Legal Name</span><span className="font-semibold text-foreground text-sm">{result.partI?.legalName || '—'}</span></div>
              <div><span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Trade Name</span><span className="font-semibold text-foreground text-sm">{result.partI?.tradeName || '—'}</span></div>
            </div>
          </div>

          <div className="stat-grid">
            <div className="relative overflow-hidden bg-gradient-to-br from-primary/10 to-card p-5 rounded-2xl border border-border shadow-sm">
              <div className="flex items-start justify-between mb-3">
                <span className="text-muted-foreground text-xs font-bold uppercase tracking-wider">Output Tax</span>
                <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg btn-primary shadow-sm"><i className="fa-solid fa-percent text-xs" aria-hidden="true"></i></span>
              </div>
              <span className="text-2xl font-extrabold text-foreground tracking-tight leading-none tabular-nums">{formatCurrency(rowTotal(result.outputTax))}</span>
              <span className="text-xs text-muted-foreground mt-2 font-medium">Annual sales liability</span>
            </div>
            <div className="relative overflow-hidden bg-gradient-to-br from-[var(--sb-info-soft)] to-card p-5 rounded-2xl border border-border shadow-sm">
              <div className="flex items-start justify-between mb-3">
                <span className="text-muted-foreground text-xs font-bold uppercase tracking-wider">Net ITC</span>
                <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-[var(--sb-info)] text-[var(--sb-info-foreground)] shadow-sm"><Icons.Receipt size={14} /></span>
              </div>
              <span className="text-2xl font-extrabold text-foreground tracking-tight leading-none tabular-nums">{formatCurrency(rowTotal(result.itcNet))}</span>
              <span className="text-xs text-muted-foreground mt-2 font-medium">Annual eligible credit</span>
            </div>
            <div className={`relative overflow-hidden bg-gradient-to-br ${netLiability < 0 ? 'from-primary/10 to-card border-primary/20' : 'from-destructive/10 to-card border-destructive/20'} p-5 rounded-2xl border shadow-sm`}>
              <div className="flex items-start justify-between mb-3">
                <span className="text-muted-foreground text-xs font-bold uppercase tracking-wider">{netLiability < 0 ? 'Refund Due' : 'Net Tax Paid'}</span>
                <span className={`inline-flex items-center justify-center w-8 h-8 rounded-lg text-primary-foreground shadow-sm ${netLiability < 0 ? 'bg-primary' : 'bg-destructive'}`}><i className="fa-solid fa-indian-rupee-sign text-xs" aria-hidden="true"></i></span>
              </div>
              <span className={`text-2xl font-extrabold tracking-tight leading-none tabular-nums ${netLiability < 0 ? 'text-primary' : 'text-destructive'}`}>{formatCurrency(Math.abs(netLiability))}</span>
              <span className="text-xs text-muted-foreground mt-2 font-medium">Output − Net ITC</span>
            </div>
            <div className="relative overflow-hidden bg-gradient-to-br from-[var(--sb-info-soft)] to-card p-5 rounded-2xl border border-border shadow-sm">
              <div className="flex items-start justify-between mb-3">
                <span className="text-muted-foreground text-xs font-bold uppercase tracking-wider">Tax Paid (3B)</span>
                <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-[var(--sb-info)] text-[var(--sb-info-foreground)] shadow-sm"><Icons.MoneyBill size={14} /></span>
              </div>
              <span className="text-2xl font-extrabold text-foreground tracking-tight leading-none tabular-nums">{formatCurrency(rowTotal(result.taxPaid))}</span>
              <span className="text-xs text-muted-foreground mt-2 font-medium">Sum of monthly net payable</span>
            </div>
          </div>

          <div className="card p-6">
            <SectionTitle
              icon={<Icons.Receipt size={18} />}
              title="Part II — Input Tax Credit (Annual)"
              subtitle="Aggregated from 12 months of GSTR-3B Section 4"
            />
            <AnnualTable
              rows={[
                { label: 'ITC Available — Total eligible from purchases + RCM', row: result.itcAvailable },
                { label: 'ITC Reversed — Rule 37/42/43 & Sec 17(5) (ITC Reversal worksheet)', row: result.itcReversed },
                { label: 'Net ITC = Available − Reversed', row: result.itcNet },
              ]}
              totalLabel="ANNUAL ITC"
              highlightLastRow
            />
          </div>

          {result.partIII && (
            <div className="card p-6">
              <SectionTitle
                icon={<Icons.ListCheck size={18} />}
                title="Part III — Details of Outward and Inward Supplies"
                subtitle="Annual outward (B2B / B2C / exports / credit notes) and inward (purchases / RCM) supplies"
              />
              <h4 className="text-xs font-bold text-muted-foreground uppercase tracking-wider mt-4 mb-2">Outward Supplies</h4>
              <AnnualTable
                rows={[
                  { label: 'B2B Invoices', row: result.partIII.outwardSupplies.b2b },
                  { label: 'B2C Invoices', row: result.partIII.outwardSupplies.b2c },
                  { label: 'Exports (zero-rated)', row: result.partIII.outwardSupplies.exports },
                  { label: 'Credit Notes', row: result.partIII.outwardSupplies.creditNotes },
                ]}
                totalLabel="OUTWARD TOTAL"
              />
              <h4 className="text-xs font-bold text-muted-foreground uppercase tracking-wider mt-6 mb-2">Inward Supplies</h4>
              <AnnualTable
                rows={[
                  { label: 'Purchases (registered vendors)', row: result.partIII.inwardSupplies.purchases },
                  { label: 'Reverse Charge Mechanism (RCM)', row: result.partIII.inwardSupplies.rcm },
                ]}
                totalLabel="INWARD TOTAL"
              />
            </div>
          )}

          <div className="card p-6">
            <SectionTitle
              icon={<Icons.MoneyBill size={18} />}
              title="Part IV — Output Tax (Annual)"
              subtitle="Aggregated from 12 months of GSTR-3B Section 5"
            />
            <AnnualTable
              rows={[
                { label: 'Output Tax Liability — Total annual', row: result.outputTax },
                { label: 'Tax Paid through GSTR-3B (cash + ITC)', row: result.taxPaid },
              ]}
              totalLabel="ANNUAL TAX"
              highlightLastRow
            />
          </div>

          {result.partV && (
            <div className="card p-6">
              <SectionTitle
                icon={<Icons.MoneyBill size={18} />}
                title="Part V — Tax Payable & Paid (5A–5N)"
                subtitle="Output tax liability, ITC utilized, tax paid through cash + ITC ledger"
              />
              <div className="overflow-x-auto -mx-2">
                <table className="sb-col-rules w-full text-left text-xs" aria-label="Gstr9 register">
                  <thead>
                    <tr className="border-b border-border">
                      <th scope="col" className="px-2 py-2 font-semibold text-muted-foreground uppercase tracking-wider">Description</th>
                      <th scope="col" className="px-2 py-2 font-semibold text-muted-foreground text-right uppercase tracking-wider">CGST</th>
                      <th scope="col" className="px-2 py-2 font-semibold text-muted-foreground text-right uppercase tracking-wider">SGST</th>
                      <th scope="col" className="px-2 py-2 font-semibold text-muted-foreground text-right uppercase tracking-wider">IGST</th>
                      <th scope="col" className="px-2 py-2 font-semibold text-muted-foreground text-right uppercase tracking-wider">Cess</th>
                      <th scope="col" className="px-2 py-2 font-semibold text-muted-foreground text-right uppercase tracking-wider">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="border-b border-border">
                      <td className="px-2 py-2 font-medium text-muted-foreground">5A — Output Tax Liability</td>
                      <td className="px-2 py-2 text-right text-muted-foreground tabular-nums">{formatCurrency(result.partV.outputTaxLiability.cgst)}</td>
                      <td className="px-2 py-2 text-right text-muted-foreground tabular-nums">{formatCurrency(result.partV.outputTaxLiability.sgst)}</td>
                      <td className="px-2 py-2 text-right text-muted-foreground tabular-nums">{formatCurrency(result.partV.outputTaxLiability.igst)}</td>
                      <td className="px-2 py-2 text-right text-muted-foreground tabular-nums">{formatCurrency(result.partV.outputTaxLiability.cess)}</td>
                      <td className="px-2 py-2 text-right font-bold text-foreground tabular-nums">{formatCurrency(rowTotal(result.partV.outputTaxLiability))}</td>
                    </tr>
                    <tr className="border-b border-border">
                      <td className="px-2 py-2 font-medium text-muted-foreground">5B — ITC Utilized</td>
                      <td className="px-2 py-2 text-right text-primary tabular-nums">{formatCurrency(result.partV.itcUtilized.cgst)}</td>
                      <td className="px-2 py-2 text-right text-primary tabular-nums">{formatCurrency(result.partV.itcUtilized.sgst)}</td>
                      <td className="px-2 py-2 text-right text-primary tabular-nums">{formatCurrency(result.partV.itcUtilized.igst)}</td>
                      <td className="px-2 py-2 text-right text-primary tabular-nums">{formatCurrency(result.partV.itcUtilized.cess)}</td>
                      <td className="px-2 py-2 text-right font-bold text-primary tabular-nums">{formatCurrency(rowTotal(result.partV.itcUtilized))}</td>
                    </tr>
                    <tr className="border-b border-border">
                      <td className="px-2 py-2 font-medium text-muted-foreground">5C — Tax Paid through Cash Ledger</td>
                      <td className="px-2 py-2 text-right text-destructive tabular-nums">{formatCurrency(result.partV.taxPaidCash.cgst)}</td>
                      <td className="px-2 py-2 text-right text-destructive tabular-nums">{formatCurrency(result.partV.taxPaidCash.sgst)}</td>
                      <td className="px-2 py-2 text-right text-destructive tabular-nums">{formatCurrency(result.partV.taxPaidCash.igst)}</td>
                      <td className="px-2 py-2 text-right text-destructive tabular-nums">{formatCurrency(result.partV.taxPaidCash.cess)}</td>
                      <td className="px-2 py-2 text-right font-bold text-destructive tabular-nums">{formatCurrency(rowTotal(result.partV.taxPaidCash))}</td>
                    </tr>
                    <tr className="border-b border-border">
                      <td className="px-2 py-2 font-medium text-muted-foreground">5D — Tax Paid through ITC</td>
                      <td className="px-2 py-2 text-right text-[var(--sb-info-ink)] tabular-nums">{formatCurrency(result.partV.taxPaidItc.cgst)}</td>
                      <td className="px-2 py-2 text-right text-[var(--sb-info-ink)] tabular-nums">{formatCurrency(result.partV.taxPaidItc.sgst)}</td>
                      <td className="px-2 py-2 text-right text-[var(--sb-info-ink)] tabular-nums">{formatCurrency(result.partV.taxPaidItc.igst)}</td>
                      <td className="px-2 py-2 text-right text-[var(--sb-info-ink)] tabular-nums">{formatCurrency(result.partV.taxPaidItc.cess)}</td>
                      <td className="px-2 py-2 text-right font-bold text-[var(--sb-info-ink)] tabular-nums">{formatCurrency(rowTotal(result.partV.taxPaidItc))}</td>
                    </tr>
                    <tr className="bg-primary/10 border-b border-border">
                      <td className="px-2 py-2 font-bold text-primary">5E — Total Tax Paid (Cash + ITC)</td>
                      <td className="px-2 py-2 text-right font-bold text-foreground tabular-nums">{formatCurrency(result.partV.totalTaxPaid.cgst)}</td>
                      <td className="px-2 py-2 text-right font-bold text-foreground tabular-nums">{formatCurrency(result.partV.totalTaxPaid.sgst)}</td>
                      <td className="px-2 py-2 text-right font-bold text-foreground tabular-nums">{formatCurrency(result.partV.totalTaxPaid.igst)}</td>
                      <td className="px-2 py-2 text-right font-bold text-foreground tabular-nums">{formatCurrency(result.partV.totalTaxPaid.cess)}</td>
                      <td className="px-2 py-2 text-right font-bold text-primary tabular-nums">{formatCurrency(rowTotal(result.partV.totalTaxPaid))}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {result.partVI && (
            <div className="card p-6">
              <SectionTitle
                icon={<Icons.Shield size={18} />}
                title="Part VI — Trans-1 / Trans-2 Credits (Legacy)"
                subtitle="Credits carried forward from the pre-GST regime (VAT/CENVAT/Service Tax). Defaults to 0 for taxpayers registered after GST rollout."
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl bg-muted border border-border">
                  <span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Trans-1 ITC Carried Forward</span>
                  <span className="text-lg font-bold text-foreground font-mono">{formatCurrency(result.partVI.trans1Itc)}</span>
                </div>
                <div className="p-4 rounded-xl bg-muted border border-border">
                  <span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Trans-2 ITC (for traders)</span>
                  <span className="text-lg font-bold text-foreground font-mono">{formatCurrency(result.partVI.trans2Itc)}</span>
                </div>
              </div>
            </div>
          )}

          {Array.isArray(result.partVII) && result.partVII.length > 0 && (
            <div className="card p-6">
              <SectionTitle
                icon={<Icons.Tag size={18} />}
                title="Part VII — HSN-wise Summary of Outward Supplies"
                subtitle="Annual outward supplies grouped by HSN/SAC code"
              />
              <div className="overflow-x-auto -mx-2">
                <table className="sb-col-rules w-full text-left text-xs" aria-label="Gstr9 register">
                  <thead>
                    <tr className="border-b border-border">
                      <th scope="col" className="px-2 py-2 font-semibold text-muted-foreground uppercase tracking-wider">HSN/SAC</th>
                      <th scope="col" className="px-2 py-2 font-semibold text-muted-foreground text-right uppercase tracking-wider">Qty</th>
                      <th scope="col" className="px-2 py-2 font-semibold text-muted-foreground text-right uppercase tracking-wider">Taxable</th>
                      <th scope="col" className="px-2 py-2 font-semibold text-muted-foreground text-right uppercase tracking-wider">CGST</th>
                      <th scope="col" className="px-2 py-2 font-semibold text-muted-foreground text-right uppercase tracking-wider">SGST</th>
                      <th scope="col" className="px-2 py-2 font-semibold text-muted-foreground text-right uppercase tracking-wider">IGST</th>
                      <th scope="col" className="px-2 py-2 font-semibold text-muted-foreground text-right uppercase tracking-wider">Cess</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.partVII.map((r: Gstr9HsnRow) => (
                      <tr key={r.hsn} className="border-b border-border hover:bg-muted/50 transition-colors">
                        <td className="px-2 py-2 font-mono font-bold text-muted-foreground">{r.hsn}</td>
                        <td className="px-2 py-2 text-right text-muted-foreground font-mono">{r.qty}</td>
                        <td className="px-2 py-2 text-right text-muted-foreground font-medium tabular-nums">{formatCurrency(r.taxable)}</td>
                        <td className="px-2 py-2 text-right text-muted-foreground tabular-nums">{formatCurrency(r.cgst)}</td>
                        <td className="px-2 py-2 text-right text-muted-foreground tabular-nums">{formatCurrency(r.sgst)}</td>
                        <td className="px-2 py-2 text-right text-muted-foreground tabular-nums">{formatCurrency(r.igst)}</td>
                        <td className="px-2 py-2 text-right text-muted-foreground tabular-nums">{formatCurrency(r.cess)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-border bg-muted/50">
                      <td className="px-2 py-2.5 font-bold text-foreground" colSpan={2}>TOTAL</td>
                      <td className="px-2 py-2.5 text-right font-bold text-foreground tabular-nums">{formatCurrency(result.partVII.reduce((s: number, r: Gstr9HsnRow) => s + (r.taxable || 0), 0))}</td>
                      <td className="px-2 py-2.5 text-right font-bold text-foreground tabular-nums">{formatCurrency(result.partVII.reduce((s: number, r: Gstr9HsnRow) => s + (r.cgst || 0), 0))}</td>
                      <td className="px-2 py-2.5 text-right font-bold text-foreground tabular-nums">{formatCurrency(result.partVII.reduce((s: number, r: Gstr9HsnRow) => s + (r.sgst || 0), 0))}</td>
                      <td className="px-2 py-2.5 text-right font-bold text-foreground tabular-nums">{formatCurrency(result.partVII.reduce((s: number, r: Gstr9HsnRow) => s + (r.igst || 0), 0))}</td>
                      <td className="px-2 py-2.5 text-right font-bold text-foreground tabular-nums">{formatCurrency(result.partVII.reduce((s: number, r: Gstr9HsnRow) => s + (r.cess || 0), 0))}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          )}

          <div className="p-3 bg-primary/10 rounded-lg border border-primary/20 flex items-start gap-2">
            <i className="fa-solid fa-circle-info text-primary text-sm mt-0.5" aria-hidden="true"></i>
            <p className="text-xs text-primary font-medium leading-5">
              <strong>Note:</strong> GSTR-9 must reconcile with the sum of all 12 monthly GSTR-3B returns. If the Net Tax Paid above doesn&apos;t match your cash ledger, re-verify each month&apos;s 3B before filing.
            </p>
          </div>
        </>
      )}
    </div>
  );
}

export default React.memo(Gstr9Panel);
