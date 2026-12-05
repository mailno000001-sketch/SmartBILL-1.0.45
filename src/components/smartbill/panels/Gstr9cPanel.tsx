'use client';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Icons, DateInput } from '@/components/Common';
import { formatCurrency, calculateGstr9c, todayISO } from '@/utils';
import { computeItcReversalTotals, loadItcReversalWorksheet } from './Gstr3bPanel';
import type { Gstr9cResult } from '@/utils/gst-returns';
import type { Invoice, Company } from '@/types';
import { buildFYList, SectionTitle, getGstWorker } from './gst/gstPanelShared';
import ThemedSelect from '@/components/Common/ThemedSelect';

export interface Gstr9cPanelProps {
  salesLedger: Invoice[];
  purchaseLedger: Invoice[];
  activeCompany: Company;
  showToast: (_msg: string, _type?: string, _opts?: { retryAction?: () => void; retryLabel?: string; persistent?: boolean; undoAction?: () => void; undoLabel?: string }) => void;
}

interface Gstr9cComputed {
  turnoverBooks: number;
  turnoverReturns: number;
  turnoverDiff: number;
  itcBooks: number;
  itcReturns: number;
  itcDiff: number;
  taxPayableBooks: number;
  taxPayableReturns: number;
  taxPayableDiff: number;
  taxPaidBooks: number;
  taxPaidReturns: number;
  taxPaidDiff: number;
  refundBooks: number;
  refundReturns: number;
  refundDiff: number;
}

const ReconRow: React.FC<{ label: string; books: number; returns: number; diff: number }> = ({ label, books, returns, diff }) => {
  const isMismatch = Math.abs(diff) > 1;
  return (
    <tr className={`border-b border-border hover:bg-muted/50 transition-colors ${isMismatch ? 'bg-[color-mix(in_oklch,var(--sb-warning)_10%,transparent)]' : ''}`}>
      <td className="px-2 py-2 font-medium text-muted-foreground">{label}</td>
      <td className="px-2 py-2 text-right text-muted-foreground font-medium tabular-nums">{formatCurrency(books)}</td>
      <td className="px-2 py-2 text-right text-muted-foreground font-medium tabular-nums">{formatCurrency(returns)}</td>
      <td className={`px-2 py-2 text-right font-bold tabular-nums ${isMismatch ? 'text-[var(--sb-warning-ink)]' : 'text-primary'}`}>
        {diff >= 0 ? '+' : ''}{formatCurrency(diff)}
      </td>
    </tr>
  );
};

function mapReconToComputed(recon: Gstr9cResult | null | undefined): Gstr9cComputed | null {
  if (!recon || !recon.partA) return null;
  return {
    turnoverBooks: recon.partA.turnover.books,
    turnoverReturns: recon.partA.turnover.returns,
    turnoverDiff: recon.partA.turnover.diff,
    itcBooks: recon.partA.itc.books,
    itcReturns: recon.partA.itc.returns,
    itcDiff: recon.partA.itc.diff,
    taxPayableBooks: recon.partA.taxPayable.books,
    taxPayableReturns: recon.partA.taxPayable.returns,
    taxPayableDiff: recon.partA.taxPayable.diff,
    taxPaidBooks: recon.partA.taxPaid.books,
    taxPaidReturns: recon.partA.taxPaid.returns,
    taxPaidDiff: recon.partA.taxPaid.diff,
    refundBooks: recon.partA.refundClaimed.books,
    refundReturns: recon.partA.refundClaimed.returns,
    refundDiff: recon.partA.refundClaimed.diff,
  };
}

function Gstr9cPanel(props: Gstr9cPanelProps) {
  const { salesLedger, purchaseLedger, activeCompany, showToast } = props;
  const fyList = useMemo(() => buildFYList(), []);
  const [fy, setFy] = useState<string>(fyList[0] || '');

  const [certifiedBy, setCertifiedBy] = useState<'self' | 'ca'>('self');
  const [signatorySeed, setSignatorySeed] = useState(activeCompany?.name || '');
  const [signatoryName, setSignatoryName] = useState(activeCompany?.name || '');
  const companyName = activeCompany?.name || '';
  if (companyName !== signatorySeed) {
    setSignatorySeed(companyName);
    setSignatoryName(companyName);
  }
  const [signatoryDesignation, setSignatoryDesignation] = useState<string>('');
  const [caMembershipNo, setCaMembershipNo] = useState<string>('');
  const [caName, setCaName] = useState<string>('');
  const [place, setPlace] = useState<string>('');
  const [date, setDate] = useState<string>(todayISO());

  const [computed, setComputed] = useState<Gstr9cComputed | null>(null);
  const [isComputing, setIsComputing] = useState<boolean>(false);
  const reqIdRef = useRef(0);
  const latestReqIdRef = useRef(0);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [itcWorksheet, setItcWorksheet] = useState<Awaited<ReturnType<typeof loadItcReversalWorksheet>> | null>(null);
  useEffect(() => {
    let cancelled = false;
    loadItcReversalWorksheet(activeCompany?.id).then(ws => {
      if (!cancelled) setItcWorksheet(ws);
    });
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
      setComputed(null);
      setIsComputing(false);
    }
  }

  useEffect(() => {
    const worker = getGstWorker();
    if (!worker) return;
    const onMessage = (e: MessageEvent) => {
      const { type, reqId, result: r, error } = e.data || {};
      if (type !== 'gstr9c' || reqId !== latestReqIdRef.current) return;
      setIsComputing(false);
      if (error) {
        console.error('[Gstr9cPanel] worker error, falling back to sync:', error);
        try {
          const { salesLedger: s, purchaseLedger: p, fy: f, activeCompany: ac, itcReversals: rev } = inputsRef.current;
          const recon = calculateGstr9c(s || [], p || [], f, ac, { itcReversals: rev });
          setComputed(mapReconToComputed(recon));
        } catch (err2) {
          console.error('calculateGstr9c sync fallback failed:', err2);
          setComputed(null);
        }
      } else {
        setComputed(mapReconToComputed(r));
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
          const recon = calculateGstr9c(salesLedger || [], purchaseLedger || [], fy, activeCompany, { itcReversals });
          setComputed(mapReconToComputed(recon));
        } catch (err) {
          console.error('calculateGstr9c sync fallback failed:', err);
          setComputed(null);
        }
        setIsComputing(false);
        return;
      }
      setIsComputing(true);
      worker.postMessage({
        type: 'gstr9c',
        reqId: myReqId,
        payload: {
          salesLedger: salesLedger || [],
          purchaseLedger: purchaseLedger || [],
          fy,
          activeCompany,
          options: { itcReversals },
        },
      });
    }, 300);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [salesLedger, purchaseLedger, fy, activeCompany, itcReversals, itcWorksheet]);

  const gstin = activeCompany?.gstNo || '';

  const exportJson = () => {
    if (!computed) {
      showToast('Pick a financial year first.', 'error');
      return;
    }
    if (isComputing || reversalsPending) {
      showToast('GSTR-9C is still being computed — export once the figures finish updating.', 'error');
      return;
    }
    const payload = {
      gstin,
      fy,
      ret_period: fy,
      partA: {
        turnover: {
          asPerBooks: computed.turnoverBooks,
          asPerReturns: computed.turnoverReturns,
          difference: computed.turnoverDiff,
        },
        itc: {
          asPerBooks: computed.itcBooks,
          asPerReturns: computed.itcReturns,
          difference: computed.itcDiff,
        },
        taxPayable: {
          asPerBooks: computed.taxPayableBooks,
          asPerReturns: computed.taxPayableReturns,
          difference: computed.taxPayableDiff,
        },
        taxPaid: {
          asPerBooks: computed.taxPaidBooks,
          asPerReturns: computed.taxPaidReturns,
          difference: computed.taxPaidDiff,
        },
        refundClaimed: {
          asPerBooks: computed.refundBooks,
          asPerReturns: computed.refundReturns,
          difference: computed.refundDiff,
        },
      },
      partB: {
        certifiedBy,
        signatoryName,
        signatoryDesignation,
        caName: certifiedBy === 'ca' ? caName : '',
        caMembershipNo: certifiedBy === 'ca' ? caMembershipNo : '',
        place,
        date,
      },
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `GSTR-9C_${gstin || 'UNKNOWN'}_${fy}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast(`GSTR-9C JSON exported for FY ${fy}.`);
  };

  return (
    <div className="space-y-4 animate-fade-in">

      <div className="flex items-center justify-between pb-2 border-b border-border">
        <h2 className="section-title">
          <i className="fa-solid fa-clipboard-check mr-3 text-primary" aria-hidden="true" /> GSTR-9C — Reconciliation Statement
        </h2>
        <button
          type="button"
          onClick={exportJson}
          disabled={!computed || isComputing || reversalsPending}
          className="btn-primary text-sm py-2 px-4 disabled:opacity-50 disabled:cursor-not-allowed"
          title="Download portal-format GSTR-9C JSON"
        >
          <Icons.FileCode size={16} className="mr-2" /> Export JSON
        </button>
      </div>
      <p className="text-muted-foreground text-sm font-medium">
        Reconciliation statement certifying that the values reported in GSTR-9 match the audited financials. Mandatory for taxpayers with turnover &gt; ₹2 crore.
      </p>

      {computed && computed.turnoverBooks > 0 && computed.turnoverBooks < 2_00_00_000 && (
        <div className="p-3 bg-[var(--sb-info-soft)] rounded-lg border border-[color-mix(in_oklch,var(--sb-info)_20%,transparent)] flex items-start gap-2">
          <i className="fa-solid fa-circle-info text-[var(--sb-info-ink)] text-sm mt-0.5" aria-hidden="true"></i>
          <p className="text-xs text-[var(--sb-info-ink)] font-medium leading-5">
            Your annual turnover as per books is <strong>{formatCurrency(computed.turnoverBooks)}</strong>, which is below the ₹2 crore threshold. Filing GSTR-9C is <strong>optional</strong> for you — the reconciliation statement below is generated for your records but is not statutorily required to be filed on the portal.
          </p>
        </div>
      )}

      <div className="card p-6">
        <div className="flex-1">
          <label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="gstr9c-financialYear">Financial Year</label>
          <ThemedSelect id="gstr9c-financialYear" value={fy} onChange={(e) => setFy(e.target.value)} className="input-field cursor-pointer text-sm py-2">
            {fyList.map((f) => <option key={f} value={f}>FY {f}</option>)}
          </ThemedSelect>
        </div>
        <div className="text-right">
          <span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Statement Period</span>
          <span className="text-lg font-bold text-foreground font-mono">FY {fy}</span>

          {(isComputing || reversalsPending) && computed && (
            <span className="inline-flex items-center gap-1 mt-1 text-xs font-medium text-primary">
              <i className="fa-solid fa-circle-notch fa-spin" aria-hidden="true"></i> Updating…
            </span>
          )}
        </div>
      </div>

      {(isComputing || reversalsPending) && !computed ? (
        <div className="card p-6 text-center text-muted-foreground text-sm font-medium flex items-center justify-center gap-2">
          <i className="fa-solid fa-circle-notch fa-spin text-primary" aria-hidden="true"></i>
          {reversalsPending ? 'Loading ITC reversal worksheet…' : 'Computing GSTR-9C in background…'}
        </div>
      ) : !computed ? (
        <div className="card p-6 text-center text-muted-foreground text-sm font-medium">Select a financial year to compute GSTR-9C.</div>
      ) : (
        <>

          <div className="card p-6">
            <SectionTitle
              icon={<Icons.ListCheck size={18} />}
              title="Part A — Reconciliation"
              subtitle="Books vs. GST returns — any row with a difference > ₹1 needs an explanation"
            />
            <div className="overflow-x-auto -mx-2">
              <table className="sb-col-rules w-full text-left text-xs" aria-label="Gstr9c register">
                <thead>
                  <tr className="border-b border-border">
                    <th scope="col" className="px-2 py-2 font-semibold text-muted-foreground uppercase tracking-wider">Particulars</th>
                    <th scope="col" className="px-2 py-2 font-semibold text-muted-foreground text-right uppercase tracking-wider">As per Books</th>
                    <th scope="col" className="px-2 py-2 font-semibold text-muted-foreground text-right uppercase tracking-wider">As per Returns</th>
                    <th scope="col" className="px-2 py-2 font-semibold text-muted-foreground text-right uppercase tracking-wider">Difference</th>
                  </tr>
                </thead>
                <tbody>
                  <ReconRow
                    label="1. Annual Turnover (Taxable value)"
                    books={computed.turnoverBooks}
                    returns={computed.turnoverReturns}
                    diff={computed.turnoverDiff}
                  />
                  <ReconRow
                    label="2. Input Tax Credit (Net)"
                    books={computed.itcBooks}
                    returns={computed.itcReturns}
                    diff={computed.itcDiff}
                  />
                  <ReconRow
                    label="3. Tax Payable (Output tax liability)"
                    books={computed.taxPayableBooks}
                    returns={computed.taxPayableReturns}
                    diff={computed.taxPayableDiff}
                  />
                  <ReconRow
                    label="4. Tax Paid (Cash ledger)"
                    books={computed.taxPaidBooks}
                    returns={computed.taxPaidReturns}
                    diff={computed.taxPaidDiff}
                  />
                  <ReconRow
                    label="5. Refund Claimed"
                    books={computed.refundBooks}
                    returns={computed.refundReturns}
                    diff={computed.refundDiff}
                  />
                </tbody>
              </table>
            </div>
            {(() => {
              const totalMismatch =
                Math.abs(computed.turnoverDiff) +
                Math.abs(computed.itcDiff) +
                Math.abs(computed.taxPayableDiff) +
                Math.abs(computed.taxPaidDiff) +
                Math.abs(computed.refundDiff);
              if (totalMismatch <= 1) {
                return (
                  <div className="mt-4 p-3 bg-primary/10 rounded-lg border border-primary/20 flex items-start gap-2">
                    <i className="fa-solid fa-circle-check text-primary text-sm mt-0.5" aria-hidden="true"></i>
                    <p className="text-xs text-primary font-medium leading-5">
                      All five rows reconcile within ₹1 — no further explanation required. You can proceed to Part B.
                    </p>
                  </div>
                );
              }
              return (
                <div className="mt-4 p-3 bg-[var(--sb-warning-soft)] rounded-lg border border-[color-mix(in_oklch,var(--sb-warning)_20%,transparent)] flex items-start gap-2">
                  <i className="fa-solid fa-triangle-exclamation text-[var(--sb-warning-ink)] text-sm mt-0.5" aria-hidden="true"></i>
                  <p className="text-xs text-[var(--sb-warning-ink)] font-medium leading-5">
                    Reconciliation differences detected across the 5 rows (Rule 80(3)). Provide reasons (e.g. unfiled invoices, RCM adjustments, credit-note timing differences, refund timing) in the certification notes when filing on the portal.
                  </p>
                </div>
              );
            })()}
          </div>

          <div className="card p-6">
            <SectionTitle
              icon={<Icons.Shield size={18} />}
              title="Part B — Certification"
              subtitle="Statement certified by Self or by a Chartered Accountant"
            />

            <div role="radiogroup" aria-label="Certification type" className="grid grid-cols-2 gap-3 mb-5" onKeyDown={(e) => {
              if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); setCertifiedBy('ca'); }
              else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); setCertifiedBy('self'); }
            }}>
              <button
                type="button"
                role="radio"
                aria-checked={certifiedBy === 'self'}
                tabIndex={certifiedBy === 'self' ? 0 : -1}
                onClick={() => setCertifiedBy('self')}
                className={`p-4 rounded-xl border-2 text-left transition-all ${certifiedBy === 'self' ? 'border-primary bg-primary/10' : 'border-border bg-card hover:border-border'}`}
              >
                <div className="flex items-center gap-2">
                  <span className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${certifiedBy === 'self' ? 'border-primary' : 'border-border'}`}>
                    {certifiedBy === 'self' && <span className="w-2 h-2 rounded-full bg-primary"></span>}
                  </span>
                  <span className="text-sm font-bold text-foreground">Self-Certified</span>
                </div>
                <p className="text-xs text-muted-foreground font-medium mt-2 ml-6 leading-5">For taxpayers with turnover up to ₹5 crore</p>
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={certifiedBy === 'ca'}
                tabIndex={certifiedBy === 'ca' ? 0 : -1}
                onClick={() => setCertifiedBy('ca')}
                className={`p-4 rounded-xl border-2 text-left transition-all ${certifiedBy === 'ca' ? 'border-primary bg-primary/10' : 'border-border bg-card hover:border-border'}`}
              >
                <div className="flex items-center gap-2">
                  <span className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${certifiedBy === 'ca' ? 'border-primary' : 'border-border'}`}>
                    {certifiedBy === 'ca' && <span className="w-2 h-2 rounded-full bg-primary"></span>}
                  </span>
                  <span className="text-sm font-bold text-foreground">CA-Certified</span>
                </div>
                <p className="text-xs text-muted-foreground font-medium mt-2 ml-6 leading-5">Mandatory for turnover &gt; ₹5 crore</p>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="gstr9c-nameOfSignatory">Name of Signatory</label>
                <input id="gstr9c-nameOfSignatory"
                  type="text"
                  value={signatoryName}
                  onChange={(e) => setSignatoryName(e.target.value)}
                  placeholder="Enter full name"
                  className="input-field text-sm py-2"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="gstr9c-designation">Designation</label>
                <input id="gstr9c-designation"
                  type="text"
                  value={signatoryDesignation}
                  onChange={(e) => setSignatoryDesignation(e.target.value)}
                  placeholder="e.g. Director / Proprietor"
                  className="input-field text-sm py-2"
                />
              </div>
              {certifiedBy === 'ca' && (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="gstr9c-charteredAccountantName">Chartered Accountant Name</label>
                    <input id="gstr9c-charteredAccountantName"
                      type="text"
                      value={caName}
                      onChange={(e) => setCaName(e.target.value)}
                      placeholder="CA full name"
                      className="input-field text-sm py-2"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="gstr9c-caMembershipNoICAI">CA Membership No. (ICAI)</label>
                    <input id="gstr9c-caMembershipNoICAI"
                      type="text"
                      value={caMembershipNo}
                      onChange={(e) => setCaMembershipNo(e.target.value)}
                      placeholder="e.g. ICAI/MNo/000000"
                      className="input-field text-sm py-2"
                    />
                  </div>
                </>
              )}
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="gstr9c-place">Place</label>
                <input id="gstr9c-place"
                  type="text"
                  value={place}
                  onChange={(e) => setPlace(e.target.value)}
                  placeholder="City of signing"
                  className="input-field text-sm py-2"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="gstr9c-date">Date</label>
                <DateInput id="gstr9c-date"
                  value={date}
                  onChange={(iso) => setDate(iso)}
                  className="text-sm py-2"
                />
              </div>
            </div>

            <div className="mt-4 p-3 bg-muted rounded-lg border border-border flex items-start gap-2">
              <i className="fa-solid fa-circle-info text-muted-foreground text-sm mt-0.5" aria-hidden="true"></i>
              <p className="text-xs text-muted-foreground font-medium leading-5">
                The exported JSON contains Part A reconciliation + Part B certification metadata. Upload it on the GST portal under <strong>Services → Returns → GSTR-9C</strong>.
              </p>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export default React.memo(Gstr9cPanel);
