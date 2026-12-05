'use client';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Icons, DateInput, EmptyTableState } from '@/components/Common';
import { safeNum, round2, formatCurrency, formatDate, uuid, todayISO, GST_RATE_CONFIG, defaultGstFilingPeriod, csvCell, downloadCsv } from '@/utils';
import { calculateGstr3b, computeLateFee } from '@/utils/gst-returns';
import type { AuditAction, Invoice, Company } from '@/types';
import { idb } from '@/services';
import { persistIdbQuiet } from '@/services/persist';
import { useFocusTrap } from '@/hooks';
import ThemedSelect from '@/components/Common/ThemedSelect';

type LogActionFn = (_action: AuditAction, _entity: string, _entityId: string, _entityName: string, _details?: string) => void;

type ShowToastFn = (_msg: string, _type?: string, _opts?: { undoAction?: () => void; undoLabel?: string }) => void;

export interface GstPaymentPanelProps {
  salesLedger: Invoice[];
  purchaseLedger: Invoice[];
  activeCompany: Company;
  showToast: ShowToastFn;
  logAction?: LogActionFn;
}

const TAX_HEADS = ['CGST', 'SGST', 'IGST', 'CESS'] as const;
type TaxHead = typeof TAX_HEADS[number];

interface GstPaymentChallan {
  id: string;
  challanNo: string;
  cpin?: string;
  date: string;
  amount: number;
  taxHead: TaxHead;
  notes?: string;
  createdAt: number;
  filingPeriod?: string;
  gstin?: string;
}

function GstPaymentPanel(props: GstPaymentPanelProps) {
  const { salesLedger, purchaseLedger, activeCompany, showToast, logAction } = props;

  const [payments, setPayments] = useState<GstPaymentChallan[]>([]);
  const [modal, setModal] = useState<Partial<GstPaymentChallan> | null>(null);
  const paymentModalRef = useRef<HTMLDivElement>(null);
  useFocusTrap(paymentModalRef, !!modal);
  const [loadedCompanyId, setLoadedCompanyId] = useState<string | null>(null);

  const now = new Date();
  const defaultPeriod = defaultGstFilingPeriod(now);
  const [periodYear, setPeriodYear] = useState<string>(defaultPeriod.year);
  const [periodMonth, setPeriodMonth] = useState<string>(defaultPeriod.month);
  const periodKey = `${periodYear}-${periodMonth}`;

  const seenCompanyIdRef = useRef<string | null>(null);
  const gCid = activeCompany?.id || 'default';
  if (seenCompanyIdRef.current !== gCid) {
    seenCompanyIdRef.current = gCid;
    setPayments([]);
    setLoadedCompanyId(null);
  }
  useEffect(() => {
    const key = `smartbill_gst_payments_${gCid}`;
    let cancelled = false;
    idb.get<GstPaymentChallan[]>(key).then(stored => {
      if (!cancelled && Array.isArray(stored)) setPayments(stored);
      if (!cancelled) setLoadedCompanyId(gCid);
    }).catch(() => { if (!cancelled) setLoadedCompanyId(gCid); });
    return () => { cancelled = true; };
  }, [gCid]);

  useEffect(() => {
    if (loadedCompanyId !== (activeCompany?.id || 'default')) return;
    const key = `smartbill_gst_payments_${activeCompany?.id || 'default'}`;
    const t = setTimeout(() => {
      persistIdbQuiet(key, payments, showToast, 'GST payment challans');
    }, 400);
    return () => clearTimeout(t);
  }, [payments, activeCompany?.id, loadedCompanyId, showToast]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (modal) { setModal(null); e.preventDefault(); }
    };
    document.addEventListener('keydown', handler, true);
    return () => document.removeEventListener('keydown', handler, true);
  }, [modal]);

  const [filingDueDate, setFilingDueDate] = useState<string>('');
  const [actualFilingDate, setActualFilingDate] = useState<string>('');
  const [isNilReturn, setIsNilReturn] = useState<boolean>(false);

  const gstr3b = useMemo(
    () => calculateGstr3b(salesLedger || [], purchaseLedger || [], { year: periodYear, month: periodMonth }),
    [salesLedger, purchaseLedger, periodYear, periodMonth],
  );

  const outputTax = gstr3b.taxPayable.output;

  const itcUsed = gstr3b.taxPayable.itcUsed;

  const netPayable = useMemo((): Record<TaxHead, number> => ({
    CGST: gstr3b.taxPayable.netPayable.cgst,
    SGST: gstr3b.taxPayable.netPayable.sgst,
    IGST: gstr3b.taxPayable.netPayable.igst,
    CESS: gstr3b.taxPayable.netPayable.cess,
  }), [gstr3b]);

  const rcmCash = gstr3b.taxPayable.rcmCash;
  const totalRcmCash = round2(rcmCash.cgst + rcmCash.sgst + rcmCash.igst + rcmCash.cess);

  const excessItc = useMemo((): Record<TaxHead, number> => ({
    CGST: gstr3b.itc.closing.cgst,
    SGST: gstr3b.itc.closing.sgst,
    IGST: gstr3b.itc.closing.igst,
    CESS: gstr3b.itc.closing.cess,
  }), [gstr3b]);

  const taxPaid = useMemo(() => {
    const agg: Record<TaxHead, number> = { CGST: 0, SGST: 0, IGST: 0, CESS: 0 };
    payments.forEach(p => {
      const pp = p.filingPeriod || (p.date || '').substring(0, 7);
      if (pp !== periodKey) return;
      const head = (String(p.taxHead).toUpperCase() as TaxHead);
      if (agg[head] !== undefined) agg[head] += safeNum(p.amount);
    });
    return agg;
  }, [payments, periodKey]);

  const balance = useMemo(() => {
    const agg: Record<TaxHead, number> = { CGST: 0, SGST: 0, IGST: 0, CESS: 0 };
    TAX_HEADS.forEach(h => { agg[h] = round2(netPayable[h] - taxPaid[h]); });
    return agg;
  }, [netPayable, taxPaid]);

  const totals = useMemo(() => {
    const out = gstr3b.taxPayable.output;
    const used = gstr3b.taxPayable.itcUsed;
    const totalOutput = round2(out.cgst + out.sgst + out.igst + out.cess);
    const totalItc = round2(used.cgst + used.sgst + used.igst + used.cess);
    const totalNet = round2(netPayable.CGST + netPayable.SGST + netPayable.IGST + netPayable.CESS);
    const totalPaid = round2(taxPaid.CGST + taxPaid.SGST + taxPaid.IGST + taxPaid.CESS);
    const totalBalance = round2(totalNet - totalPaid);
    return { totalOutput, totalItc, totalNet, totalPaid, totalBalance };
  }, [gstr3b, netPayable, taxPaid]);

  const lateFee = useMemo(
    () => computeLateFee(actualFilingDate, filingDueDate, isNilReturn),
    [actualFilingDate, filingDueDate, isNilReturn],
  );
  const daysLate = lateFee.daysLate;

  const interestCalc = useMemo(() => {
    const rate = GST_RATE_CONFIG.INTEREST_RATE_LATE_TAX;
    const perHead = (amt: number) => round2(amt * rate * (daysLate / 365));
    const cgst = perHead(netPayable.CGST);
    const sgst = perHead(netPayable.SGST);
    const igst = perHead(netPayable.IGST);
    const cess = perHead(netPayable.CESS);
    return { cgst, sgst, igst, cess, total: round2(cgst + sgst + igst + cess) };
  }, [netPayable, daysLate]);

  const totalPayableWithPenalties = useMemo(() => {
    return round2(totals.totalNet + interestCalc.total + lateFee.total);
  }, [totals.totalNet, interestCalc.total, lateFee.total]);

  const openNewModal = () => {
    const today = todayISO();
    setModal({
      challanNo: '',
      cpin: '',
      date: today,
      amount: 0,
      taxHead: 'CGST',
      notes: '',
      filingPeriod: periodKey,
      gstin: activeCompany?.gstNo || '',
    });
  };

  const savePayment = () => {
    if (!modal) return;
    if (!modal.challanNo) { showToast('Challan number is required.', 'error'); return; }
    if (safeNum(modal.amount) <= 0) { showToast('Amount must be greater than zero.', 'error'); return; }
    if (modal.cpin && !/^\d{14}$/.test(String(modal.cpin).trim())) { showToast('CPIN must be a 14-digit numeric string from the GST portal.', 'error'); return; }
    if (modal.id) {
      setPayments(prev => prev.map(p => p.id === modal.id ? { ...p, challanNo: modal.challanNo || '', cpin: modal.cpin, date: modal.date || '', amount: safeNum(modal.amount), taxHead: modal.taxHead || 'CGST', notes: modal.notes, filingPeriod: modal.filingPeriod || periodKey, gstin: modal.gstin } : p));
      if (logAction) logAction('UPDATE', 'GST-CHALLAN', modal.id, `Challan ${modal.challanNo} updated`, `period=${modal.filingPeriod || periodKey}; head=${modal.taxHead}; amount=${safeNum(modal.amount).toFixed(2)}`);
      showToast('Payment challan updated.');
    } else {
      const newId = uuid();
      setPayments(prev => [...prev, { id: newId, challanNo: modal.challanNo || '', cpin: modal.cpin, date: modal.date || '', amount: safeNum(modal.amount), taxHead: modal.taxHead || 'CGST', notes: modal.notes, filingPeriod: modal.filingPeriod || periodKey, gstin: modal.gstin, createdAt: Date.now() }]);
      if (logAction) logAction('CREATE', 'GST-CHALLAN', newId, `Challan ${modal.challanNo} recorded`, `period=${modal.filingPeriod || periodKey}; head=${modal.taxHead}; amount=${safeNum(modal.amount).toFixed(2)}`);
      showToast('Payment challan recorded.', 'success');
    }
    setModal(null);
  };

  const deletePayment = (id: string) => {
    const deleted = payments.find(p => p.id === id);
    setPayments(prev => prev.filter(p => p.id !== id));
    if (logAction) logAction('DELETE', 'GST-CHALLAN', id, `Challan ${deleted?.challanNo || ''} deleted`, `period=${deleted?.filingPeriod || ''}; amount=${safeNum(deleted?.amount).toFixed(2)}`);
    showToast('Payment challan deleted.', 'success', {
      undoLabel: 'Undo',
      undoAction: () => {
        if (deleted) {
          setPayments(prev => [...prev, deleted]);
          persistIdbQuiet(`smartbill_gst_payments_${activeCompany?.id || 'default'}`, payments, showToast, 'GST payment challans');
          if (logAction) logAction('RESTORE', 'GST-CHALLAN', id, `Challan ${deleted.challanNo} restored (undo)`, '');
          showToast('Payment challan restored.', 'success');
        }
      },
    });
  };

  const exportPaymentsCsv = () => {
    const rows: string[][] = [
      ['SmartBILL — GST Payment Challan Register'],
      [`Company: ${activeCompany?.name || '—'}`],
      [`Period: ${periodKey}`],
      [],
      ['Challan No', 'CPIN', 'Date', 'Filing Period', 'GSTIN', 'Tax Head', 'Amount', 'Notes'],
      ...payments.map(p => [p.challanNo, p.cpin || '', formatDate(p.date), p.filingPeriod || '', p.gstin || '', p.taxHead, p.amount.toFixed(2), p.notes || '']),
      [],
      ['TAX LIABILITY DASHBOARD (period-scoped, GSTR-3B engine — Rule 88A setoff applied)'],
      ['Head', 'Output Tax', 'ITC Used', 'Net Payable', 'Tax Paid', 'Balance', 'Closing ITC (carry-forward)'],
      ...TAX_HEADS.map(h => [h, outputTax[h.toLowerCase() as 'cgst'].toFixed(2), itcUsed[h.toLowerCase() as 'cgst'].toFixed(2), netPayable[h].toFixed(2), taxPaid[h].toFixed(2), balance[h].toFixed(2), excessItc[h].toFixed(2)]),
      ['TOTAL', totals.totalOutput.toFixed(2), totals.totalItc.toFixed(2), totals.totalNet.toFixed(2), totals.totalPaid.toFixed(2), totals.totalBalance.toFixed(2), (excessItc.CGST + excessItc.SGST + excessItc.IGST + excessItc.CESS).toFixed(2)],
      ...(totalRcmCash > 0 ? [['RCM CASH LIABILITY (S.49(5) — included in Net Payable, payable from the CASH ledger only)', rcmCash.cgst.toFixed(2), rcmCash.sgst.toFixed(2), rcmCash.igst.toFixed(2), rcmCash.cess.toFixed(2), totalRcmCash.toFixed(2)]] : []),
    ];
    downloadCsv(`GST_Payments_${periodKey}.csv`, rows.map(r => r.map(c => csvCell(c)).join(',')));
    if (logAction) logAction('EXPORT', 'GST-PAYMENTS', periodKey, `GST payment register CSV exported for ${periodKey}`, `${payments.length} challans`);
    showToast('GST payment register exported to CSV.');
  };

  const sortedPayments = useMemo(() => [...payments].sort((a, b) => (b.date || '').localeCompare(a.date || '')), [payments]);

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="flex items-center justify-between pb-2 border-b border-border">
        <h2 className="section-title"><Icons.MoneyBill className="mr-3 text-primary" /> GST Payments</h2>

        <div className="eq-row">
          <button type="button" onClick={exportPaymentsCsv} disabled={payments.length === 0} className="btn-secondary text-sm py-2 px-4 disabled:opacity-50 disabled:cursor-not-allowed"><Icons.FileCsv size={16} className="mr-2" /> Export CSV</button>
          <button type="button" onClick={openNewModal} className="btn-primary text-sm py-2 px-4"><Icons.Plus size={16} className="mr-2" /> Record Payment</button>
        </div>
      </div>
      <p className="text-muted-foreground text-sm font-medium">Track GST payment challans (challan no, CPIN, date, amount, tax head) and view your tax liability dashboard. Figures come from the same GSTR-3B engine as the returns (Rule 88A cross-head setoff, RCM cash mandate S.49(5)); Net Payable = Output Tax − ITC (Rule 88A order) + RCM cash; Balance = Net Payable − Tax Paid. All figures are period-scoped.</p>

      <div className="card p-4">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1" htmlFor="gstp-periodYear">Filing Period — Year</label>
            <ThemedSelect id="gstp-periodYear" value={periodYear} onChange={e => setPeriodYear(e.target.value)} className="input-field cursor-pointer text-sm py-2">
              {Array.from({ length: 7 }, (_, i) => String(now.getFullYear() - i)).map(y => <option key={y} value={y}>{y}</option>)}
            </ThemedSelect>
          </div>
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1" htmlFor="gstp-periodMonth">Month</label>
            <ThemedSelect id="gstp-periodMonth" value={periodMonth} onChange={e => setPeriodMonth(e.target.value)} className="input-field cursor-pointer text-sm py-2">
              {['01','02','03','04','05','06','07','08','09','10','11','12'].map(m => <option key={m} value={m}>{new Date(2000, parseInt(m, 10) - 1, 1).toLocaleString('en-IN', { month: 'long' })}</option>)}
            </ThemedSelect>
          </div>
        </div>
        <div className="text-right">
          <span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Filing Period</span>
          <span className="text-lg font-bold text-foreground font-mono">{periodKey}</span>
        </div>
      </div>

      <div className="stat-grid">
        <div className="card p-5 flex items-center gap-4">
          <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl badge-danger shrink-0"><Icons.ArrowUp /></span>
          <div><span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Output Tax ({periodKey})</span><span className="text-lg font-bold text-destructive tabular-nums">{formatCurrency(totals.totalOutput)}</span></div>
        </div>
        <div className="card p-5 flex items-center gap-4">
          <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl badge-success shrink-0"><Icons.Shield /></span>
          <div><span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">ITC Used ({periodKey})</span><span className="text-lg font-bold text-primary tabular-nums">{formatCurrency(totals.totalItc)}</span></div>
        </div>
        <div className="card p-5 flex items-center gap-4">
          <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl badge-warning shrink-0"><Icons.AlertCircle /></span>
          <div><span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Net Payable ({periodKey})</span><span className="text-lg font-bold text-[var(--sb-warning-ink)] tabular-nums">{formatCurrency(totals.totalNet)}</span></div>
        </div>
        <div className="card p-5 flex items-center gap-4">
          <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl badge-success shrink-0"><Icons.MoneyBill /></span>
          <div><span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Tax Paid ({periodKey})</span><span className="text-lg font-bold text-primary tabular-nums">{formatCurrency(totals.totalPaid)}</span></div>
        </div>
        <div className={`p-5 rounded-2xl border shadow-sm flex items-center gap-4 ${totals.totalBalance > 0 ? 'bg-destructive/10 border-destructive/20' : 'bg-primary/10 border-primary/20'}`}>
          <span className={`inline-flex items-center justify-center w-10 h-10 rounded-xl shrink-0 ${totals.totalBalance > 0 ? 'bg-destructive/20 text-destructive' : 'bg-primary/20 text-primary'}`}><Icons.Database /></span>
          <div><span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Balance ({periodKey})</span><span className={`text-lg font-bold tabular-nums ${totals.totalBalance > 0 ? 'text-destructive' : 'text-primary'}`}>{formatCurrency(totals.totalBalance)}</span></div>
        </div>
      </div>

      {totalRcmCash > 0.005 && (
        <div className="p-4 rounded-2xl border border-[color-mix(in_oklch,var(--sb-warning)_30%,transparent)] bg-[var(--sb-warning-soft)] shadow-sm">
          <div className="flex items-start gap-3">
            <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-[var(--sb-warning)] text-[var(--sb-warning-ink)] shrink-0"><Icons.AlertCircle /></span>
            <div className="flex-1">
              <h3 className="text-sm font-bold text-[var(--sb-warning-ink)] uppercase tracking-wider mb-1">Reverse-Charge Cash Liability ({periodKey}) — ₹{totalRcmCash.toFixed(2)}</h3>
              <p className="text-xs text-[var(--sb-warning-ink)] font-medium mb-2 leading-5">Included in Net Payable above, but Section 49(5) requires this slice to be paid from the electronic CASH ledger — input tax credit cannot offset it. CGST ₹{rcmCash.cgst.toFixed(2)} · SGST ₹{rcmCash.sgst.toFixed(2)} · IGST ₹{rcmCash.igst.toFixed(2)} · Cess ₹{rcmCash.cess.toFixed(2)}.</p>
            </div>
          </div>
        </div>
      )}

      {(excessItc.CGST + excessItc.SGST + excessItc.IGST + excessItc.CESS) > 1 && (
        <div className="p-4 rounded-2xl border border-primary/20 bg-primary/5 shadow-sm">
          <div className="flex items-start gap-3">
            <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-primary/20 text-primary shrink-0"><Icons.Shield /></span>
            <div className="flex-1">
              <h3 className="text-sm font-bold text-primary uppercase tracking-wider mb-1">Excess ITC — Refund Due / Carry Forward ({periodKey})</h3>
              <p className="text-xs text-primary font-medium mb-3 leading-5">ITC exceeds output tax for this period. The excess is refundable under Section 54 (with conditions) or carries forward to the next period.</p>

              <div className="stat-grid">
                <div className="p-2.5 rounded-lg bg-card border border-primary/20"><div className="text-xs font-bold uppercase tracking-wider text-muted-foreground">CGST Excess</div><div className="font-mono font-bold text-primary">{formatCurrency(excessItc.CGST)}</div></div>
                <div className="p-2.5 rounded-lg bg-card border border-primary/20"><div className="text-xs font-bold uppercase tracking-wider text-muted-foreground">SGST Excess</div><div className="font-mono font-bold text-primary">{formatCurrency(excessItc.SGST)}</div></div>
                <div className="p-2.5 rounded-lg bg-card border border-primary/20"><div className="text-xs font-bold uppercase tracking-wider text-muted-foreground">IGST Excess</div><div className="font-mono font-bold text-primary">{formatCurrency(excessItc.IGST)}</div></div>
                <div className="p-2.5 rounded-lg bg-card border border-primary/20"><div className="text-xs font-bold uppercase tracking-wider text-muted-foreground">CESS Excess</div><div className="font-mono font-bold text-primary">{formatCurrency(excessItc.CESS)}</div></div>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="card p-0 overflow-hidden">
        <div className="p-4 border-b border-border bg-card"><h3 className="text-xs font-bold text-muted-foreground uppercase tracking-widest">Per-Head Tax Breakdown</h3></div>
        <div className="overflow-x-auto scrollbar-thin">
          <table className="sb-col-rules w-full text-left" aria-label="GstPayment register">
            <thead className="bg-muted">
              <tr>
                <th scope="col" className="table-header border-none pl-5">Tax Head</th>
                <th scope="col" className="table-header text-right border-none">Output Tax</th>
                <th scope="col" className="table-header text-right border-none">ITC Used</th>
                <th scope="col" className="table-header text-right border-none">Net Payable</th>
                <th scope="col" className="table-header text-right border-none">Tax Paid</th>
                <th scope="col" className="table-header text-right border-none pr-5">Balance</th>
              </tr>
            </thead>
            <tbody>
              {TAX_HEADS.map(h => (
                <tr key={h} className="border-b border-border hover:bg-muted/50 transition-colors">
                  <td className="table-cell pl-5 font-bold text-foreground uppercase">{h}</td>
                  <td className="table-cell text-right font-mono text-destructive">{formatCurrency(outputTax[h.toLowerCase() as 'cgst'])}</td>
                  <td className="table-cell text-right font-mono text-primary">{formatCurrency(itcUsed[h.toLowerCase() as 'cgst'])}</td>
                  <td className="table-cell text-right font-mono text-[var(--sb-warning-ink)] font-semibold">{formatCurrency(netPayable[h])}</td>
                  <td className="table-cell text-right font-mono text-primary">{formatCurrency(taxPaid[h])}</td>
                  <td className={`table-cell text-right font-mono font-bold pr-5 ${balance[h] > 0 ? 'text-destructive' : 'text-primary'}`}>{formatCurrency(balance[h])}</td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr className="border-t-2 border-border bg-muted">
              <td className="table-cell font-bold text-foreground pl-5">TOTAL</td>
              <td className="table-cell text-right font-mono font-bold text-destructive">{formatCurrency(totals.totalOutput)}</td>
              <td className="table-cell text-right font-mono font-bold text-primary">{formatCurrency(totals.totalItc)}</td>
              <td className="table-cell text-right font-mono font-bold text-[var(--sb-warning-ink)]">{formatCurrency(totals.totalNet)}</td>
              <td className="table-cell text-right font-mono font-bold text-primary">{formatCurrency(totals.totalPaid)}</td>
              <td className={`table-cell text-right font-mono font-bold pr-5 ${totals.totalBalance > 0 ? 'text-destructive' : 'text-primary'}`}>{formatCurrency(totals.totalBalance)}</td>
            </tr></tfoot>
          </table>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">

        <div className="card p-6">
          <div className="flex items-center gap-2 mb-3 pb-2 border-b border-border">
            <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg badge-warning shrink-0"><i className="fa-solid fa-percent text-xs" aria-hidden="true"></i></span>
            <div>
              <h3 className="text-xs font-bold text-muted-foreground uppercase tracking-widest">Interest Calculator</h3>
              <p className="text-xs text-muted-foreground font-medium">Section 50 CGST Act — 18% p.a. on delayed net cash tax</p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 mb-4">
            <div><label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1" htmlFor="gstp-filingDueDate">Filing Due Date</label><DateInput id="gstp-filingDueDate" value={filingDueDate} onChange={(iso) => setFilingDueDate(iso)} className="text-sm" title="Usually the 20th of the month following the tax period" /></div>
            <div><label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1" htmlFor="gstp-actualFilingDate">Actual Filing Date</label><DateInput id="gstp-actualFilingDate" value={actualFilingDate} onChange={(iso) => setActualFilingDate(iso)} className="text-sm" /></div>
          </div>
          {(!filingDueDate || !actualFilingDate) ? (
            <div className="p-3 rounded-lg bg-muted border border-border text-xs text-muted-foreground font-medium text-center">Enter both dates to compute interest.</div>
          ) : daysLate === 0 ? (
            <div className="p-3 rounded-lg bg-primary/10 border border-primary/20 text-xs text-primary font-medium text-center"><i className="fa-solid fa-circle-check mr-1" aria-hidden="true"></i>No interest applicable — filed on or before the due date.</div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-sm mb-3">
                <div className="p-2.5 rounded-lg bg-[color-mix(in_oklch,var(--sb-warning-soft)_50%,transparent)] border-[color-mix(in_oklch,var(--sb-warning)_20%,transparent)]">
                  <div className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Days Late</div>
                  <div className="font-mono font-bold text-[var(--sb-warning-ink)] text-base">{daysLate}</div>
                </div>
                <div className="p-2.5 rounded-lg bg-destructive/10 border-destructive/20">
                  <div className="text-xs font-bold uppercase tracking-wider text-muted-foreground">CGST Interest</div>
                  <div className="font-mono font-bold text-destructive">{formatCurrency(interestCalc.cgst)}</div>
                </div>
                <div className="p-2.5 rounded-lg bg-destructive/10 border-destructive/20">
                  <div className="text-xs font-bold uppercase tracking-wider text-muted-foreground">SGST Interest</div>
                  <div className="font-mono font-bold text-destructive">{formatCurrency(interestCalc.sgst)}</div>
                </div>
                <div className="p-2.5 rounded-lg bg-destructive/10 border-destructive/20">
                  <div className="text-xs font-bold uppercase tracking-wider text-muted-foreground">IGST Interest</div>
                  <div className="font-mono font-bold text-destructive">{formatCurrency(interestCalc.igst)}</div>
                </div>
              </div>
              <div className="flex items-center justify-between p-3 rounded-lg bg-destructive/20 border-destructive/30">
                <span className="text-xs font-bold text-destructive uppercase tracking-wider">Total Interest @ 18% p.a.</span>
                <span className="text-lg font-extrabold text-destructive font-mono">{formatCurrency(interestCalc.total)}</span>
              </div>
              <p className="text-xs text-muted-foreground font-medium mt-2 leading-5">Formula: Net Cash Tax × 18% × (Days Late / 365). Applies only to the net cash tax payable after ITC utilization, per the 01-Jul-2021 amendment.</p>
            </>
          )}
        </div>

        <div className="card p-6">
          <div className="flex items-center gap-2 mb-3 pb-2 border-b border-border">
            <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg badge-danger shrink-0"><i className="fa-solid fa-clock text-xs" aria-hidden="true"></i></span>
            <div>
              <h3 className="text-xs font-bold text-muted-foreground uppercase tracking-widest">Late Fee Calculator</h3>
              <p className="text-xs text-muted-foreground font-medium">Section 47 + Notification 19/2021-CT — nil ₹10/day per Act, non-nil ₹25/day per Act, capped per Act</p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 mb-3">
            <div><label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1" htmlFor="gstp-filingDueDate-2">Filing Due Date</label><DateInput id="gstp-filingDueDate-2" value={filingDueDate} onChange={(iso) => setFilingDueDate(iso)} className="text-sm" title="Usually the 20th of the month following the tax period" /></div>
            <div><label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1" htmlFor="gstp-actualFilingDate-2">Actual Filing Date</label><DateInput id="gstp-actualFilingDate-2" value={actualFilingDate} onChange={(iso) => setActualFilingDate(iso)} className="text-sm" /></div>
          </div>
          <div className="grid grid-cols-1 gap-3 mb-4">
            <label className="flex items-center gap-2 text-xs font-semibold text-muted-foreground bg-muted border border-border rounded-lg px-3 py-2 cursor-pointer hover:bg-secondary transition-colors">
              <input type="checkbox" checked={isNilReturn} onChange={e => setIsNilReturn(e.target.checked)} className="w-4 h-4 rounded border-border text-primary focus:ring-ring cursor-pointer" />
              Nil Return (₹10/day per Act, cap ₹250 per Act)
            </label>
          </div>
          {(!filingDueDate || !actualFilingDate) ? (
            <div className="p-3 rounded-lg bg-muted border border-border text-xs text-muted-foreground font-medium text-center">Enter both dates to compute late fee.</div>
          ) : daysLate === 0 ? (
            <div className="p-3 rounded-lg bg-primary/10 border border-primary/20 text-xs text-primary font-medium text-center"><i className="fa-solid fa-circle-check mr-1" aria-hidden="true"></i>No late fee — filed on or before the due date.</div>
          ) : (
            <>
              <div className="grid grid-cols-3 gap-2 text-sm mb-3">
                <div className="p-2.5 rounded-lg bg-muted border border-border">
                  <div className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Days Late</div>
                  <div className="font-mono font-bold text-foreground text-base">{daysLate}</div>
                </div>
                <div className="p-2.5 rounded-lg bg-[color-mix(in_oklch,var(--sb-warning-soft)_50%,transparent)] border-[color-mix(in_oklch,var(--sb-warning)_20%,transparent)]">
                  <div className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Rate / Day</div>

                  <div className="font-mono font-bold text-[var(--sb-warning-ink)] text-base">{isNilReturn ? '₹10/Act (₹20)' : '₹25/Act (₹50)'}</div>
                </div>
                <div className="p-2.5 rounded-lg bg-[color-mix(in_oklch,var(--sb-warning-soft)_50%,transparent)] border-[color-mix(in_oklch,var(--sb-warning)_20%,transparent)]">
                  <div className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Cap / Act</div>
                  <div className="font-mono font-bold text-[var(--sb-warning-ink)] text-base">{isNilReturn ? '₹250' : '₹1,000–₹5,000*'}</div>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2 mb-3">
                <div className="p-2.5 rounded-lg bg-destructive/10 border-destructive/20">
                  <div className="text-xs font-bold uppercase tracking-wider text-muted-foreground">CGST Late Fee</div>
                  <div className="font-mono font-bold text-destructive">{formatCurrency(lateFee.cgst)}</div>
                </div>
                <div className="p-2.5 rounded-lg bg-destructive/10 border-destructive/20">
                  <div className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{lateFee.igst > 0 ? 'UGST Late Fee' : 'SGST Late Fee'}</div>
                  <div className="font-mono font-bold text-destructive">{formatCurrency(lateFee.igst > 0 ? lateFee.igst : lateFee.sgst)}</div>
                </div>
                <div className="p-2.5 rounded-lg bg-destructive/20 border-destructive/30 flex flex-col justify-center">
                  <div className="text-xs font-bold uppercase tracking-wider text-destructive">Total</div>
                  <div className="font-mono font-bold text-destructive">{formatCurrency(lateFee.total)}</div>
                </div>
              </div>
              <p className="text-xs text-muted-foreground font-medium leading-5">Late fee is levied under the CGST and SGST/UGST Acts — never as IGST. *Non-nil caps are tiered by previous-FY aggregate turnover (Notification 19/2021-CT); the figures above come from the same engine GSTR-3B uses (prev-FY turnover unknown → the ₹2,500/Act middle tier applies by default).</p>
            </>
          )}
        </div>
      </div>

      {(filingDueDate && actualFilingDate && daysLate > 0) && (
        <div className="card p-6 bg-card border-destructive/20">
          <h3 className="text-xs font-bold text-destructive uppercase tracking-widest mb-3 pb-2 border-b border-destructive/20">Total Payable Summary (Net Tax + Interest + Late Fee)</h3>

          <div className="stat-grid">
            <div className="p-3 rounded-lg bg-card border border-border">
              <div className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Net Tax Payable</div>
              <div className="font-mono font-bold text-[var(--sb-warning-ink)] text-lg">{formatCurrency(totals.totalNet)}</div>
            </div>
            <div className="p-3 rounded-lg bg-card border border-border">
              <div className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Interest u/s 50</div>
              <div className="font-mono font-bold text-[var(--sb-warning-ink)] text-lg">{formatCurrency(interestCalc.total)}</div>
            </div>
            <div className="p-3 rounded-lg bg-card border border-border">
              <div className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Late Fee u/s 47</div>
              <div className="font-mono font-bold text-destructive text-lg">{formatCurrency(lateFee.total)}</div>
            </div>
          </div>
          <div className="flex items-center justify-between mt-4 p-3 rounded-lg bg-destructive border border-destructive">
            <span className="text-xs font-bold text-[var(--sb-danger-foreground)] uppercase tracking-wider">Grand Total Payable</span>
            <span className="text-2xl font-extrabold text-[var(--sb-danger-foreground)] font-mono">{formatCurrency(totalPayableWithPenalties)}</span>
          </div>
        </div>
      )}

      <div className="card p-0 overflow-hidden">
        <div className="p-4 border-b border-border bg-card flex items-center justify-between">
          <h3 className="text-xs font-bold text-muted-foreground uppercase tracking-widest">Payment History <span className="ml-2 text-muted-foreground">(all periods — use the period filter above to scope the dashboard)</span></h3>
          <span className="text-xs font-semibold text-muted-foreground tabular-nums">{payments.length} challans</span>
        </div>
        <div className="overflow-x-auto scrollbar-thin">
          <table className="sb-col-rules w-full text-left" aria-label="GstPayment register">
            <thead className="bg-muted">
              <tr>
                <th scope="col" className="table-header border-none pl-5">Challan No</th>
                <th scope="col" className="table-header border-none">CPIN</th>
                <th scope="col" className="table-header border-none">Date</th>
                <th scope="col" className="table-header text-center border-none">Tax Head</th>
                <th scope="col" className="table-header text-right border-none">Amount</th>
                <th scope="col" className="table-header border-none">Notes</th>
                <th scope="col" className="table-header text-center border-none pr-5">Action</th>
              </tr>
            </thead>
            <tbody>
              {sortedPayments.length === 0 ? (
                <EmptyTableState cols={7}>
                  <div className="flex flex-col items-center">
                    <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-primary/10 to-card flex items-center justify-center mb-4 ring-1 ring-primary/20"><Icons.MoneyBill size={26} className="text-primary" /></div>
                    <p className="text-base font-bold text-muted-foreground mb-1">No payment challans recorded</p>
                    <p className="text-sm text-muted-foreground font-medium mb-4 max-w-sm">Record your GST payment challans to track tax paid and balance against net payable.</p>
                    <button type="button" onClick={openNewModal} className="btn-primary text-sm py-2 px-4"><Icons.Plus size={14} className="mr-2" /> Record First Payment</button>
                  </div>
                </EmptyTableState>
              ) : (
                sortedPayments.map(p => (
                  <tr key={p.id} className="border-b border-border hover:bg-muted/50 transition-colors">
                    <td className="table-cell pl-5 font-semibold text-foreground font-mono">{p.challanNo}</td>
                    <td className="table-cell text-muted-foreground font-mono text-sm">{p.cpin || '—'}</td>
                    <td className="table-cell text-muted-foreground font-mono text-sm">{formatDate(p.date)}</td>
                    <td className="table-cell text-center"><span className="px-2 py-1 rounded text-xs font-bold uppercase tracking-wider bg-secondary text-muted-foreground border border-border">{p.taxHead}</span></td>
                    <td className="table-cell text-right font-mono font-bold text-primary">{formatCurrency(p.amount)}</td>
                    <td className="table-cell text-muted-foreground text-sm">{p.notes || '—'}</td>
                    <td className="table-cell text-center pr-5">
                      <div className="flex justify-center space-x-1.5">
                        <button type="button" onClick={() => setModal({ ...p })} title="Edit" className="text-xs uppercase tracking-wider bg-card text-muted-foreground px-3 py-2 min-h-[40px] inline-flex items-center rounded hover:bg-muted font-bold transition-colors border border-border shadow-sm">Edit</button>
                        <button type="button" onClick={() => deletePayment(p.id)} title="Delete" className="text-xs uppercase tracking-wider bg-transparent text-destructive hover:text-destructive font-semibold px-3 py-2 min-h-[40px] inline-flex items-center rounded font-bold transition-colors">Delete</button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {modal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-[var(--z-modal)] p-4 modal-backdrop animate-fade-in" role="dialog" aria-modal="true" aria-labelledby="gst-payment-modal-title" onClick={() => setModal(null)}>
          <div ref={paymentModalRef} className="bg-card rounded-2xl shadow-xl w-full max-w-lg overflow-hidden max-h-[90vh] flex flex-col" onClick={e => e.stopPropagation()}>
            <div className="p-5 border-b border-border flex justify-between items-center bg-muted/50">
              <h3 id="gst-payment-modal-title" className="font-bold text-foreground text-lg flex items-center"><Icons.MoneyBill className="mr-2 text-primary" /> {modal.id ? 'Edit Payment Challan' : 'Record Payment Challan'}</h3>
              <button type="button" onClick={() => setModal(null)} className="text-muted-foreground hover:text-muted-foreground transition-colors inline-flex items-center justify-center min-w-[44px] min-h-[44px]" aria-label="Close"><Icons.Times size={20} /></button>
            </div>
            <div className="p-6 space-y-4 overflow-y-auto scrollbar-thin">
              <div className="grid grid-cols-2 gap-4">
                <div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="gstp-challanNo">Challan No</label><input id="gstp-challanNo" type="text" value={modal.challanNo || ''} onChange={e => setModal(prev => prev ? ({ ...prev, challanNo: e.target.value }) : prev)} className="input-field font-mono" placeholder="e.g. CHL-001" /></div>
                <div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="gstp-cpin">CPIN</label><input id="gstp-cpin" type="text" value={modal.cpin || ''} onChange={e => setModal(prev => prev ? ({ ...prev, cpin: e.target.value }) : prev)} className="input-field font-mono" placeholder="CPIN from GST portal" /></div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="gstp-date">Date</label><DateInput id="gstp-date" value={modal.date || ''} onChange={(iso) => setModal(prev => prev ? ({ ...prev, date: iso }) : prev)} /></div>
                <div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="gstp-taxHead">Tax Head</label>
                  <ThemedSelect id="gstp-taxHead" value={modal.taxHead || 'CGST'} onChange={e => setModal(prev => prev ? ({ ...prev, taxHead: e.target.value as TaxHead }) : prev)} className="input-field cursor-pointer">
                    {TAX_HEADS.map(h => <option key={h} value={h}>{h}</option>)}
                  </ThemedSelect>
                </div>
              </div>
              <div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="gstp-amount">Amount (₹)</label><input id="gstp-amount" type="number" min="0" step="0.01" value={modal.amount ?? ''} onChange={e => setModal(prev => prev ? ({ ...prev, amount: safeNum(e.target.value) }) : prev)} className="input-field text-right font-mono font-semibold" placeholder="0.00" /></div>

              <div className="grid grid-cols-2 gap-4">
                <div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="gstp-filingPeriod">Filing Period (YYYY-MM)</label><input id="gstp-filingPeriod" type="month" value={modal.filingPeriod || periodKey} onChange={e => setModal(prev => prev ? ({ ...prev, filingPeriod: e.target.value }) : prev)} className="input-field font-mono" /></div>
                <div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="gstp-gstin">GSTIN (optional)</label><input id="gstp-gstin" type="text" value={modal.gstin || ''} onChange={e => setModal(prev => prev ? ({ ...prev, gstin: e.target.value.toUpperCase() }) : prev)} className="input-field font-mono" placeholder={activeCompany?.gstNo || 'State-GSTIN'} maxLength={15} /></div>
              </div>
              <div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="gstp-notes">Notes</label><input id="gstp-notes" type="text" value={modal.notes || ''} onChange={e => setModal(prev => prev ? ({ ...prev, notes: e.target.value }) : prev)} className="input-field" placeholder="Optional notes..." /></div>
            </div>

            <div className="p-4 border-t border-border bg-muted/50 flex space-x-3 justify-end">
              <div className="eq-row">
                <button type="button" onClick={() => setModal(null)} className="btn-secondary px-6">Cancel</button>
                <button type="button" onClick={savePayment} className="btn-primary px-6"><Icons.ListCheck size={16} className="mr-2" /> Save Challan</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default React.memo(GstPaymentPanel);
