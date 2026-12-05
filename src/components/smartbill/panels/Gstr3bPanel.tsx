'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Icons } from '@/components/Common';
import {
  round2,
  safeNum,
  calculateGstr3b,
  buildGstr1Json,
  buildNilReturnJson,
  escapeHtml,
  calculateRule42Reversal,
  check180DayRule,
  getCachedTotals,
  type ItcReversalAmounts,
} from '@/utils';
import type { Invoice, Company } from '@/types';
import { idb } from '@/services';
import { SectionTitle, AnnualTable } from './gst/gstPanelShared';
import ThemedSelect from '@/components/Common/ThemedSelect';

export interface Gstr3bPanelProps {
  salesLedger: Invoice[];
  purchaseLedger: Invoice[];
  activeCompany: Company;
  showToast: (_msg: string, _type?: string, _opts?: { retryAction?: () => void; retryLabel?: string; persistent?: boolean; undoAction?: () => void; undoLabel?: string }) => void;
}

const MONTHS = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'];
const MONTH_LABELS: Record<string, string> = MONTHS.reduce((acc, m) => {
  acc[m] = new Date(2000, parseInt(m, 10) - 1, 1).toLocaleString('en-IN', { month: 'long' });
  return acc;
}, {} as Record<string, string>);

interface Rule42WorksheetState {
  commonInputs: { cgst: number; sgst: number; igst: number; cess: number };
  exemptTurnover: number;
  totalTurnover: number;
}
interface BlockedItcWorksheetEntry {
  id: string;
  categoryId: string;
  label: string;
  section: string;
  amount: number;
  taxHead: 'auto' | 'cgst' | 'sgst' | 'igst' | 'cess';
}
interface CapGoodWorksheetEntry {
  id: string;
  description: string;
  value: number;
  gstRate: number;
  dateOfPurchase: string;
  monthsUsed: number;
  remainingMonths: number;
  totalItc: number;
  exemptPct: number;
  reversal: number;
  taxType: 'intra' | 'inter';
}

export function computeItcReversalTotals(
  purchaseLedger: Invoice[],
  worksheet: {
    rule42?: Rule42WorksheetState | null;
    blocked?: BlockedItcWorksheetEntry[] | null;
    capGoods?: CapGoodWorksheetEntry[] | null;
  } | null,
): ItcReversalAmounts {
  let cgst = 0, sgst = 0, igst = 0, cess = 0;
  const r42Inputs = worksheet?.rule42;
  const r42 = calculateRule42Reversal(
    r42Inputs?.commonInputs || { cgst: 0, sgst: 0, igst: 0, cess: 0 },
    safeNum(r42Inputs?.exemptTurnover),
    safeNum(r42Inputs?.totalTurnover),
  );
  cgst += r42.cgst; sgst += r42.sgst; igst += r42.igst; cess += r42.cess;
  const r37 = check180DayRule(purchaseLedger || []);
  r37.forEach(x => {
    cgst += x.itcToReverse.cgst;
    sgst += x.itcToReverse.sgst;
    igst += x.itcToReverse.igst;
    cess += x.itcToReverse.cess;
  });
  const claimed = { cgst: 0, sgst: 0, igst: 0, cess: 0 };
  (purchaseLedger || []).forEach(inv => {
    const tType = String(inv.transactionType || 'purchase');
    if (tType !== 'purchase' && tType !== 'purchase_debit_note') return;
    const sign = tType === 'purchase_debit_note' ? -1 : 1;
    const t = inv._totals || getCachedTotals(inv);
    claimed.cgst += safeNum(t?.totalCgst) * sign;
    claimed.sgst += safeNum(t?.totalSgst) * sign;
    claimed.igst += safeNum(t?.totalIgst) * sign;
    claimed.cess += safeNum(t?.totalCess) * sign;
  });
  const claimedTotal = claimed.cgst + claimed.sgst + claimed.igst + claimed.cess;
  (worksheet?.blocked || []).forEach(e => {
    const amount = safeNum(e.amount);
    if (amount <= 0) return;
    if (e.taxHead && e.taxHead !== 'auto') {
      if (e.taxHead === 'cgst') cgst += round2(amount);
      else if (e.taxHead === 'sgst') sgst += round2(amount);
      else if (e.taxHead === 'igst') igst += round2(amount);
      else cess += round2(amount);
    } else if (claimedTotal > 0) {
      cgst += round2(amount * (claimed.cgst / claimedTotal));
      sgst += round2(amount * (claimed.sgst / claimedTotal));
      igst += round2(amount * (claimed.igst / claimedTotal));
      cess += round2(amount * (claimed.cess / claimedTotal));
    } else {
      cgst += round2(amount / 2);
      sgst += round2(amount / 2);
    }
  });
  (worksheet?.capGoods || []).forEach(e => {
    const amount = safeNum(e.reversal);
    if (amount <= 0) return;
    if (e.taxType === 'inter') igst += round2(amount);
    else { cgst += round2(amount / 2); sgst += round2(amount / 2); }
  });
  return { cgst: round2(cgst), sgst: round2(sgst), igst: round2(igst), cess: round2(cess) };
}

export async function loadItcReversalWorksheet(companyId: string | undefined): Promise<{
  rule42: Rule42WorksheetState | null;
  blocked: BlockedItcWorksheetEntry[] | null;
  capGoods: CapGoodWorksheetEntry[] | null;
}> {
  const cid = companyId || 'default';
  const [r42, blocked, capGoods] = await Promise.all([
    idb.get<Rule42WorksheetState>(`smartbill_itc_rule42_${cid}`).catch(() => null),
    idb.get<BlockedItcWorksheetEntry[]>(`smartbill_itc_blocked_${cid}`).catch(() => null),
    idb.get<CapGoodWorksheetEntry[]>(`smartbill_itc_rule43_${cid}`).catch(() => null),
  ]);
  return {
    rule42: r42 && typeof r42 === 'object' ? r42 : null,
    blocked: Array.isArray(blocked) ? blocked : null,
    capGoods: Array.isArray(capGoods) ? capGoods : null,
  };
}

function Gstr3bPanel(props: Gstr3bPanelProps) {
  const { salesLedger, purchaseLedger, activeCompany, showToast } = props;
  const now = new Date();
  const currentYear = now.getFullYear();
  const [year, setYear] = useState<string>(String(now.getFullYear()));
  const [month, setMonth] = useState<string>(String(now.getMonth() + 1).padStart(2, '0'));

  const years = useMemo(() => {
    const set = new Set<string>();
    [...(salesLedger || []), ...(purchaseLedger || [])].forEach((inv) => {
      if (inv?.date) set.add(inv.date.substring(0, 4));
    });
    set.add(String(currentYear));
    return Array.from(set).sort().reverse();
  }, [salesLedger, purchaseLedger, currentYear]);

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

  const result = useMemo(() => {
    if (!year || !month) return null;
    try {
      return calculateGstr3b(salesLedger || [], purchaseLedger || [], { year, month }, { itcReversals });
    } catch (err) {
      console.error('calculateGstr3b failed:', err);
      return null;
    }
  }, [salesLedger, purchaseLedger, year, month, itcReversals]);

  const gstin = activeCompany?.gstNo || '';

  const exportJson = () => {
    if (!result) {
      showToast('Nothing to export — pick a valid period first.', 'error');
      return;
    }
    const hasOutward =
      result.outward.b2b.taxable + result.outward.b2c.taxable +
      result.outward.exports.taxable + result.outward.debitNotes.taxable +
      result.exemptOutward.taxable > 0;
    const hasItc = result.itc.available.taxable + result.itcRcm.taxable > 0;
    const hasInwardDeclarations = result.rcmInward.taxable > 0 || result.exemptInward.taxable > 0;
    let payload: Record<string, unknown>;
    if (!hasOutward && !hasItc && !hasInwardDeclarations) {
      payload = buildNilReturnJson(gstin, { year, month });
      payload.gstr3b = { fp: `${year}-${month}`, txLiab: [], inItc: [] };
    } else {
      payload = {
        gstin,
        fp: `${year}-${month}`,
        gt: round2(result.outward.b2b.taxable + result.outward.b2c.taxable + result.outward.exports.taxable + result.outward.debitNotes.taxable + result.exemptOutward.taxable),
        cur_gt: 0,
        ret_period: `${year}-${month}`,
        supplies: [
          { typ: 'B2B', txval: round2(result.outward.b2b.taxable), camt: round2(result.outward.b2b.cgst), samt: round2(result.outward.b2b.sgst), iamt: round2(result.outward.b2b.igst), csmt: round2(result.outward.b2b.cess) },
          { typ: 'B2C', txval: round2(result.outward.b2c.taxable), camt: round2(result.outward.b2c.cgst), samt: round2(result.outward.b2c.sgst), iamt: round2(result.outward.b2c.igst), csmt: round2(result.outward.b2c.cess) },
          { typ: 'EXP', txval: round2(result.outward.exports.taxable), camt: round2(result.outward.exports.cgst), samt: round2(result.outward.exports.sgst), iamt: round2(result.outward.exports.igst), csmt: round2(result.outward.exports.cess) },
          { typ: 'CDNR-DBN', txval: round2(result.outward.debitNotes.taxable), camt: round2(result.outward.debitNotes.cgst), samt: round2(result.outward.debitNotes.sgst), iamt: round2(result.outward.debitNotes.igst), csmt: round2(result.outward.debitNotes.cess) },
        ],
        exemptOutward: { txval: round2(result.exemptOutward.taxable), camt: 0, samt: 0, iamt: 0, csmt: 0 },
        exemptInward: { txval: round2(result.exemptInward.taxable) },
        rcm: { txval: round2(result.rcmInward.taxable), camt: round2(result.rcmInward.cgst), samt: round2(result.rcmInward.sgst), iamt: round2(result.rcmInward.igst), csmt: round2(result.rcmInward.cess) },
        itc: {
          rcm: { camt: round2(result.itcRcm.cgst), samt: round2(result.itcRcm.sgst), iamt: round2(result.itcRcm.igst), csmt: round2(result.itcRcm.cess) },
          available: { camt: round2(result.itc.available.cgst), samt: round2(result.itc.available.sgst), iamt: round2(result.itc.available.igst), csmt: round2(result.itc.available.cess) },
          reversed: { camt: round2(result.itc.reversed.cgst), samt: round2(result.itc.reversed.sgst), iamt: round2(result.itc.reversed.igst), csmt: round2(result.itc.reversed.cess) },
          net: { camt: round2(result.itc.net.cgst), samt: round2(result.itc.net.sgst), iamt: round2(result.itc.net.igst), csmt: round2(result.itc.net.cess) },
        },
        taxPayable: {
          output: { camt: round2(result.taxPayable.output.cgst), samt: round2(result.taxPayable.output.sgst), iamt: round2(result.taxPayable.output.igst), csmt: round2(result.taxPayable.output.cess) },
          itcUsed: { camt: round2(result.taxPayable.itcUsed.cgst), samt: round2(result.taxPayable.itcUsed.sgst), iamt: round2(result.taxPayable.itcUsed.igst), csmt: round2(result.taxPayable.itcUsed.cess) },
          rcmCash: { camt: round2(result.taxPayable.rcmCash.cgst), samt: round2(result.taxPayable.rcmCash.sgst), iamt: round2(result.taxPayable.rcmCash.igst), csmt: round2(result.taxPayable.rcmCash.cess) },
          netPayable: { camt: round2(result.taxPayable.netPayable.cgst), samt: round2(result.taxPayable.netPayable.sgst), iamt: round2(result.taxPayable.netPayable.igst), csmt: round2(result.taxPayable.netPayable.cess) },
        },
      };
    }
    try {
      const gstr1 = buildGstr1Json(salesLedger || [], gstin, { year, month });
      payload.b2b_invoices = gstr1.b2b;
    } catch (err) {
      console.warn('buildGstr1Json failed:', err);
    }
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `GSTR-3B_${gstin || 'UNKNOWN'}_${year}-${month}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast(`GSTR-3B JSON exported for ${MONTH_LABELS[month]} ${year}.`);
  };

  return (
    <div className="space-y-4 animate-fade-in">

      <div className="flex items-center justify-between pb-2 border-b border-border">
        <h2 className="section-title">
          <i className="fa-solid fa-file-invoice mr-3 text-primary" aria-hidden="true" /> GSTR-3B — Monthly Summary Return
        </h2>

        <div className="eq-row">
          <button
            type="button"
            onClick={exportJson}
            disabled={!result}
            className="btn-primary text-sm py-2 px-4 disabled:opacity-50 disabled:cursor-not-allowed"
            title="Download portal-format GSTR-3B JSON"
          >
            <Icons.FileCode size={16} className="mr-2" /> Export JSON
          </button>

        <button
          type="button"
          onClick={() => { const w = window.open('', '_blank', 'width=900,height=700'); if (!w) return; const safeYear = escapeHtml(year); const safeMonth = escapeHtml(month); const safeJson = JSON.stringify(result, null, 2).replace(/</g, '\\u003c'); w.document.write(`<html><head><title>GSTR-3B — ${safeYear}-${safeMonth}</title><style>@media print{body{font-family:Arial,sans-serif;padding:20px}h1{font-size:18px}table{width:100%;border-collapse:collapse}td,th{border:1px solid #999;padding:4px 8px;font-size:12px;text-align:right}th{background:#f0f0f0}}</style></head><body><h1>GSTR-3B — ${safeYear}-${safeMonth}</h1><pre>${safeJson}</pre></body></html>`); w.document.close(); w.print(); }}
          disabled={!result}
          className="btn-secondary text-sm py-2 px-4 disabled:opacity-50 disabled:cursor-not-allowed"
          title="Print GSTR-3B"
        >
          <i className="fa-solid fa-print mr-2" aria-hidden="true"></i> Print
        </button>
        </div>
      </div>
      <p className="text-muted-foreground text-sm font-medium">
        File GSTR-3B by the 20th of the following month. Pick a year + month to compute Sections 3.1, 3.2, 4 and 5 from your sales + purchase ledgers.
      </p>

      <div className="card p-6">
        <div className="flex-1 grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="gstr3b-year">Year</label>
            <ThemedSelect id="gstr3b-year" value={year} onChange={(e) => setYear(e.target.value)} className="input-field cursor-pointer text-sm py-2">
              {years.map((y) => <option key={y} value={y}>{y}</option>)}
            </ThemedSelect>
          </div>
          <div>
            <label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="gstr3b-month">Month</label>
            <ThemedSelect id="gstr3b-month" value={month} onChange={(e) => setMonth(e.target.value)} className="input-field cursor-pointer text-sm py-2">
              {MONTHS.map((m) => <option key={m} value={m}>{MONTH_LABELS[m]}</option>)}
            </ThemedSelect>
          </div>
        </div>
        <div className="text-right">
          <span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Return Period</span>
          <span className="text-lg font-bold text-foreground font-mono">{year}-{month}</span>
        </div>
      </div>

      {!result ? (
        <div className="card p-12 text-center flex flex-col items-center">
          <div className="w-14 h-14 rounded-2xl bg-secondary flex items-center justify-center mb-4"><Icons.FileText size={28} className="text-muted-foreground" /></div>
          <h3 className="text-base font-semibold text-muted-foreground mb-1.5">Select a period to compute GSTR-3B</h3>
          <p className="text-sm text-muted-foreground max-w-md">Pick a financial year and month above. The 5 statutory tables (3.1 Outward, 3.2 RCM, 4 ITC, 5 Tax Payable) will auto-compute from your sales and purchase ledgers.</p>
        </div>
      ) : (
        <>

          <div className="card p-6">
            <SectionTitle
              icon={<Icons.FileText size={18} />}
              title="3.1 Outward Supplies"
              subtitle="B2B, B2C, Exports, Debit Notes and Nil-rated/Exempt supplies for the period"
            />
            <AnnualTable
              rows={[
                { label: '(a) B2B — Taxable supplies to registered persons', row: result.outward.b2b },
                { label: '(b) B2C — Taxable supplies to unregistered persons', row: result.outward.b2c },
                { label: '(c) Exports — Zero-rated (with/without payment)', row: result.outward.exports },
                { label: '(d) Debit Notes — Adjustments to outward supplies', row: result.outward.debitNotes },
                { label: '(e) Nil-rated / Exempt outward supplies — 3.1(c) (no tax)', row: result.exemptOutward },
              ]}
              totalLabel="3.1 TOTAL OUTWARD"
            />
          </div>

          <div className="card p-6">
            <SectionTitle
              icon={<Icons.Receipt size={18} />}
              title="3.2 Inward Supplies under Reverse Charge (RCM)"
              subtitle="Tax payable by the recipient on reverse-charge purchases"
            />
            <AnnualTable
              rows={[{ label: 'RCM — Reverse Charge inward supplies', row: result.rcmInward }]}
              totalLabel="3.2 TOTAL RCM"
            />
          </div>

          <div className="card p-6">
            <SectionTitle
              icon={<Icons.Receipt size={18} />}
              title="4. Input Tax Credit (ITC) Summary"
              subtitle="4(A)(3) RCM ITC, 4(A)(5) other ITC, reversed ITC (Rule 42/43), and net eligible ITC"
            />
            <AnnualTable
              rows={[
                { label: '(A)(3) RCM ITC — Inward supplies liable to reverse charge', row: result.itcRcm },
                { label: '(A)(5) Other ITC — Inward supplies (invoices, debit notes, imports)', row: result.itc.available },
                { label: '(B) ITC Reversed — Rule 37 / 42 / 43 & Sec 17(5) (ITC Reversal worksheet)', row: result.itc.reversed },
                { label: '(C) Net ITC = 4(A)(3) + 4(A)(5) − (B)', row: result.itc.net },
              ]}
              totalLabel="4 NET ITC"
            />
          </div>

          <div className="card p-6">
            <SectionTitle
              icon={<Icons.MoneyBill size={18} />}
              title="5. Tax Payable / Paid"
              subtitle="Output tax liability, ITC utilised under Rule 88A, RCM cash requirement, and net cash payable"
            />
            <AnnualTable
              rows={[
                { label: '(A) Output Tax — Total liability (3.1 incl. 3.1(d) RCM)', row: result.taxPayable.output },
                { label: '(B) ITC Utilised — Set off under Rule 88A (non-RCM liability only)', row: result.taxPayable.itcUsed },
                { label: '(R) RCM Tax — MUST be paid in CASH (Sec 49(5); cannot use ITC)', row: result.taxPayable.rcmCash },
                { label: '(C) Net Tax Payable in Cash = (A) − (B) + (R)', row: result.taxPayable.netPayable },
              ]}
              totalLabel="5 NET PAYABLE"
              highlightLastRow
            />
          </div>

          <div className="card p-6">
            <SectionTitle
              icon={<Icons.FileText size={18} />}
              title="Exempt / Non-GST Inward Supplies (Table 5)"
              subtitle="Value of exempt + non-GST inward supplies for the period (approximated from zero-tax RCM purchases)"
            />
            <AnnualTable
              rows={[{ label: 'Exempt + non-GST inward supplies (RCM purchases with zero tax)', row: result.exemptInward }]}
              totalLabel="TABLE 5 TOTAL"
            />
          </div>

          <div className="p-3 bg-primary/10 rounded-lg border border-primary/20 flex items-start gap-2">
            <i className="fa-solid fa-circle-info text-primary text-sm mt-0.5" aria-hidden="true"></i>
            <p className="text-xs text-primary font-medium leading-5">
              Set-off order is enforced per <strong>Rule 88A</strong>: IGST is first set off against IGST output, then any excess against CGST, finally against SGST output. CGST cannot be set off against SGST and vice-versa. <strong>RCM tax (3.1(d)) is always payable from the electronic cash ledger</strong> (Section 49(5)) — it is excluded from ITC set-off, and the 4(A)(3) RCM credit becomes usable only after the return is filed.
            </p>
          </div>
        </>
      )}
    </div>
  );
}

export default React.memo(Gstr3bPanel);
