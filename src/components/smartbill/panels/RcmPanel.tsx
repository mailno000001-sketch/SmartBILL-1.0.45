'use client';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Icons, EmptyTableState } from '@/components/Common';
import { safeNum, round2, formatCurrency, formatDate, uuid, getCachedTotals, csvCell, downloadCsv, todayISO, defaultGstFilingPeriod } from '@/utils';
import type { AuditAction, Company, Invoice, InvoiceItem } from '@/types';
import { idb } from '@/services';
import { persistIdbQuiet } from '@/services/persist';
import ThemedSelect from '@/components/Common/ThemedSelect';

type LogActionFn = (_action: AuditAction, _entity: string, _entityId: string, _entityName: string, _details?: string) => void;
type ShowToastFn = (_msg: string, _type?: string, _opts?: { undoAction?: () => void; undoLabel?: string }) => void;
type ConfirmFn = (_msg: string, _onConfirm: () => void, _extraData?: unknown, _requireText?: string | null) => void;

export interface RcmPanelProps {
  purchaseLedger: Invoice[];
  showToast: ShowToastFn;
  activeCompany?: Company;
  logAction?: LogActionFn;
  confirmAction?: ConfirmFn;
}

type RcmPurchase = Invoice & { sellerGstin?: string };

interface RcmEntry {
  id: string;
  invoiceNumber: string;
  sellerName: string;
  sellerGstin: string;
  date: string;
  taxable: number;
  rcmTax: number;
  isPaid: boolean;
  isUnregistered: boolean;
  hasSelfInvoice: boolean;
  originalInvoice: Invoice;
}

interface SelfInvoiceItem {
  description: string;
  hsn: string;
  quantity: number;
  price: number;
  cgst: number;
  sgst: number;
  igst: number;
}

interface SelfInvoice {
  id: string;
  sourcePurchaseId: string;
  selfInvoiceNumber: string;
  date: string;
  sellerName: string;
  sellerGst: string;
  sellerAddress: string;
  buyerName: string;
  buyerGst: string;
  buyerAddress: string;
  transactionType: 'sale';
  reverseCharge: 'Yes';
  reference: string;
  taxable: number;
  rcmTax: number;
  items: SelfInvoiceItem[];
  createdAt: number;
}

function RcmPanel(props: RcmPanelProps) {
  const { purchaseLedger, showToast, activeCompany, logAction, confirmAction } = props;

  const companyId = activeCompany?.id || 'default';
  const [paidIds, setPaidIds] = useState<Set<string>>(new Set());
  const [selfInvoices, setSelfInvoices] = useState<SelfInvoice[]>([]);
  const [siCounter, setSiCounter] = useState<number>(0);

  const [loadedCompanyId, setLoadedCompanyId] = useState<string | null>(null);
  const seenCompanyIdRef = useRef<string | null>(null);
  if (seenCompanyIdRef.current !== companyId) {
    seenCompanyIdRef.current = companyId;
    setPaidIds(new Set());
    setSelfInvoices([]);
    setSiCounter(0);
    setLoadedCompanyId(null);
  }
  useEffect(() => {
    let cancelled = false;
    Promise.all([
      idb.get<string[]>(`smartbill_rcm_paid_${companyId}`).catch(() => null),
      idb.get<SelfInvoice[]>(`smartbill_rcm_self_invoices_${companyId}`).catch(() => null),
      idb.get<number>(`smartbill_rcm_si_counter_${companyId}`).catch(() => null),
    ]).then(([p, s, c]) => {
      if (cancelled) return;
      if (Array.isArray(p)) setPaidIds(new Set(p));
      if (Array.isArray(s)) setSelfInvoices(s);
      if (typeof c === 'number') setSiCounter(c);
      setLoadedCompanyId(companyId);
    }).catch(() => { if (!cancelled) setLoadedCompanyId(companyId); });
    return () => { cancelled = true; };
  }, [companyId]);
  useEffect(() => {
    if (loadedCompanyId !== companyId) return;
    const t = setTimeout(() => persistIdbQuiet(`smartbill_rcm_paid_${companyId}`, Array.from(paidIds), showToast, 'RCM paid-ids list'), 400);
    return () => clearTimeout(t);
  }, [paidIds, companyId, loadedCompanyId, showToast]);
  useEffect(() => {
    if (loadedCompanyId !== companyId) return;
    const t = setTimeout(() => persistIdbQuiet(`smartbill_rcm_self_invoices_${companyId}`, selfInvoices, showToast, 'RCM self-invoices'), 400);
    return () => clearTimeout(t);
  }, [selfInvoices, companyId, loadedCompanyId, showToast]);
  useEffect(() => {
    if (loadedCompanyId !== companyId) return;
    const t = setTimeout(() => persistIdbQuiet(`smartbill_rcm_si_counter_${companyId}`, siCounter, showToast, 'RCM self-invoice counter'), 400);
    return () => clearTimeout(t);
  }, [siCounter, companyId, loadedCompanyId, showToast]);

  const now = new Date();
  const defaultPeriod = defaultGstFilingPeriod(now);
  const [periodYear, setPeriodYear] = useState<string>(defaultPeriod.year);
  const [periodMonth, setPeriodMonth] = useState<string>(defaultPeriod.month);
  const periodKey = `${periodYear}-${periodMonth}`;

  const rcmEntries = useMemo(() => {
    return (purchaseLedger || [])
      .filter(inv => {
        if ((inv.date || '').substring(0, 7) !== periodKey) return false;
        const tType = String(inv.transactionType || 'purchase');
        if (tType !== 'purchase' && tType !== 'purchase_debit_note') return false;
        const rc: unknown = inv.reverseCharge;
        return ['yes', 'y', 'true', '1'].includes(String(rc).toLowerCase());
      })
      .map(inv => {
        const tType = String(inv.transactionType || 'purchase');
        const sign = tType === 'purchase_debit_note' ? -1 : 1;
        const t = inv._totals || getCachedTotals(inv);
        const rcmTax = round2((safeNum(t.totalCgst) + safeNum(t.totalSgst) + safeNum(t.totalIgst) + safeNum(t.totalCess)) * sign);
        const entryId = inv.id || inv.invoiceNumber || '';
        const isUnregistered = !(inv.sellerGst && String(inv.sellerGst).trim());
        const hasSelfInvoice = selfInvoices.some(si => si.sourcePurchaseId === entryId);
        return {
          id: entryId,
          invoiceNumber: inv.invoiceNumber || '—',
          sellerName: inv.sellerName || '—',
          sellerGstin: inv.sellerGst || (inv as RcmPurchase).sellerGstin || '—',
          date: inv.date || '—',
          taxable: round2(safeNum(t.taxableAmount) * sign),
          rcmTax,
          isPaid: paidIds.has(entryId),
          isUnregistered,
          hasSelfInvoice,
          originalInvoice: inv,
        };
      });
  }, [purchaseLedger, paidIds, selfInvoices, periodKey]);

  const totals = useMemo(() => {
    const totalRcmLiability = rcmEntries.reduce((s, e) => s + e.rcmTax, 0);
    const totalRcmItc = totalRcmLiability;
    const totalPaid = rcmEntries.filter(e => e.isPaid).reduce((s, e) => s + e.rcmTax, 0);
    const totalPending = totalRcmLiability - totalPaid;
    return {
      totalRcmLiability: round2(totalRcmLiability),
      totalRcmItc: round2(totalRcmItc),
      totalPaid: round2(totalPaid),
      totalPending: round2(totalPending),
      count: rcmEntries.length,
    };
  }, [rcmEntries]);

  const togglePaid = (entryId: string, currentlyPaid: boolean) => {
    setPaidIds(prev => {
      const next = new Set(prev);
      if (currentlyPaid) next.delete(entryId);
      else next.add(entryId);
      return next;
    });
    if (logAction) logAction(currentlyPaid ? 'UNPAY_RCM' : 'PAY_RCM', 'RCM-ENTRY', entryId, currentlyPaid ? 'RCM payment reverted' : 'RCM payment recorded', `period=${periodKey}`);
    showToast(currentlyPaid ? 'RCM payment marked as pending.' : 'RCM payment recorded as paid.', 'success');
  };

  const markAllPaid = () => {
    if (rcmEntries.length === 0) { showToast('No RCM invoices to mark.', 'error'); return; }
    const doMark = () => {
      const newIds = new Set(rcmEntries.map(e => e.id));
      setPaidIds(prev => new Set([...prev, ...newIds]));
      if (logAction) logAction('PAY_RCM_ALL', 'RCM-ENTRIES', periodKey, `${rcmEntries.length} RCM invoices marked as paid`, `period=${periodKey}`);
      showToast(`${rcmEntries.length} RCM invoices marked as paid for ${periodKey}.`, 'success');
    };
    if (confirmAction) confirmAction(`Mark all ${rcmEntries.length} RCM invoices for ${periodKey} as paid? This is recorded in the audit log.`, doMark);
    else doMark();
  };

  const generateSelfInvoice = (entry: RcmEntry) => {
    if (entry.hasSelfInvoice) {
      showToast('Self-invoice already generated for this purchase.', 'error');
      return;
    }
    const inv = entry.originalInvoice || {};
    const newCounter = siCounter + 1;
    const selfInvNumber = `SI-${(inv.invoiceNumber || 'RCM').replace(/[^A-Z0-9]+/gi, '').toUpperCase()}-${String(newCounter).padStart(3, '0')}`;
    const selfInvoice: SelfInvoice = {
      id: uuid(),
      sourcePurchaseId: entry.id,
      selfInvoiceNumber: selfInvNumber,
      date: todayISO(),
      sellerName: activeCompany?.name || 'Self',
      sellerGst: activeCompany?.gstNo || '',
      sellerAddress: activeCompany?.address || '',
      buyerName: inv.sellerName || entry.sellerName,
      buyerGst: inv.sellerGst || '',
      buyerAddress: inv.sellerAddress || '',
      transactionType: 'sale',
      reverseCharge: 'Yes',
      reference: `Self-Invoice u/s 31(3)(f) CGST Act 2017 for RCM purchase ${inv.invoiceNumber || entry.invoiceNumber}`,
      taxable: entry.taxable,
      rcmTax: entry.rcmTax,
      items: (inv.items || []).map((it: InvoiceItem) => ({
        description: it.description || '',
        hsn: it.hsn || '',
        quantity: safeNum(it.quantity),
        price: safeNum(it.price),
        cgst: safeNum(it.cgst),
        sgst: safeNum(it.sgst),
        igst: safeNum(it.igst),
      })),
      createdAt: Date.now(),
    };
    setSelfInvoices(prev => [...prev, selfInvoice]);
    setSiCounter(newCounter);
    if (logAction) logAction('CREATE', 'RCM-SELFINVOICE', selfInvoice.id, `Self-invoice ${selfInvNumber} generated u/s 31(3)(f)`, `sourcePurchase=${entry.id}; taxable=${entry.taxable.toFixed(2)}; rcmTax=${entry.rcmTax.toFixed(2)}`);
    showToast(`Self-Invoice ${selfInvNumber} generated u/s 31(3)(f).`);
  };

  const deleteSelfInvoice = (si: SelfInvoice) => {
    setSelfInvoices(prev => prev.filter(x => x.id !== si.id));
    if (logAction) logAction('DELETE', 'RCM-SELFINVOICE', si.id, `Self-invoice ${si.selfInvoiceNumber} deleted`, `taxable=${si.taxable.toFixed(2)}`);
    showToast(`Self-invoice ${si.selfInvoiceNumber} deleted.`, 'success', { undoLabel: 'Undo', undoAction: () => { setSelfInvoices(prev => [...prev, si]);  persistIdbQuiet(`smartbill_rcm_self_invoices_${companyId}`, selfInvoices, showToast, 'RCM self-invoices (undo restore)'); if (logAction) logAction('RESTORE', 'RCM-SELFINVOICE', si.id, `Self-invoice ${si.selfInvoiceNumber} restored (undo)`, ''); showToast('Self-invoice restored.', 'success'); } });
  };

  const exportSelfInvoiceCsv = () => {
    if (selfInvoices.length === 0) return showToast('No self-invoices to export.', 'error');
    const rows: string[][] = [
      ['SmartBILL — RCM Self-Invoices u/s 31(3)(f) CGST Act, 2017'],
      [],
      ['Self-Invoice No', 'Date', 'Seller (Self)', 'Seller GSTIN', 'Buyer (Supplier)', 'Buyer GSTIN', 'Taxable', 'RCM Tax', 'Reference'],
      ...selfInvoices.map(si => [
        si.selfInvoiceNumber, formatDate(si.date),
        si.sellerName, si.sellerGst || '—',
        si.buyerName, si.buyerGst || '— (Unregistered)',
        si.taxable.toFixed(2), si.rcmTax.toFixed(2),
        si.reference,
      ]),
      [],
      ['TOTAL', '', '', '', '', '', selfInvoices.reduce((s, si) => s + si.taxable, 0).toFixed(2), selfInvoices.reduce((s, si) => s + si.rcmTax, 0).toFixed(2), ''],
    ];
    const csvRows = rows.map(r => r.map(csvCell).join(','));
    downloadCsv(`RCM_SelfInvoices_${todayISO()}.csv`, csvRows);
    showToast('Self-invoices exported to CSV.');
  };

  const exportRcmCsv = () => {
    const rows: string[][] = [
      ['SmartBILL — RCM Liability Register'],
      [],
      ['Invoice No', 'Supplier', 'Supplier GSTIN', 'Date', 'Taxable', 'RCM Tax', 'ITC Claimable', 'Payment Status'],
      ...rcmEntries.map(e => [e.invoiceNumber, e.sellerName, e.sellerGstin, formatDate(e.date), e.taxable.toFixed(2), e.rcmTax.toFixed(2), e.rcmTax.toFixed(2), e.isPaid ? 'Paid' : 'Pending']),
      [],
      ['SUMMARY'],
      ['Total RCM Liability', totals.totalRcmLiability.toFixed(2)],
      ['Total RCM ITC', totals.totalRcmItc.toFixed(2)],
      ['Total Paid', totals.totalPaid.toFixed(2)],
      ['Total Pending', totals.totalPending.toFixed(2)],
    ];
    const csvRows = rows.map(r => r.map(csvCell).join(','));
    downloadCsv(`RCM_Liability_${todayISO()}.csv`, csvRows);
    showToast('RCM register exported to CSV.');
  };

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="flex items-center justify-between pb-2 border-b border-border">
        <h2 className="section-title"><Icons.Receipt className="mr-3 text-primary" /> RCM Liability Register</h2>

        <div className="eq-row">
          <button type="button" onClick={markAllPaid} disabled={rcmEntries.length === 0} className="btn-secondary text-sm py-2 px-4 disabled:opacity-50 disabled:cursor-not-allowed"><Icons.ListCheck size={16} className="mr-2" /> Mark All Paid</button>
          <button type="button" onClick={exportRcmCsv} disabled={rcmEntries.length === 0} className="btn-primary text-sm py-2 px-4 disabled:opacity-50 disabled:cursor-not-allowed"><Icons.FileCsv size={16} className="mr-2" /> Export CSV</button>
        </div>
      </div>
      <p className="text-muted-foreground text-sm font-medium">Reverse Charge Mechanism (RCM) — recipient pays GST in cash to the government on notified supplies. The same amount becomes eligible ITC. Scan your purchase register for invoices marked &quot;Reverse Charge: Yes&quot;.</p>

      <div className="card p-4">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1" htmlFor="rcm-periodYear">Period — Year</label>
            <ThemedSelect id="rcm-periodYear" value={periodYear} onChange={e => setPeriodYear(e.target.value)} className="input-field cursor-pointer text-sm py-2">
              {Array.from({ length: 7 }, (_, i) => String(now.getFullYear() - i)).map(y => <option key={y} value={y}>{y}</option>)}
            </ThemedSelect>
          </div>
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1" htmlFor="rcm-periodMonth">Month</label>
            <ThemedSelect id="rcm-periodMonth" value={periodMonth} onChange={e => setPeriodMonth(e.target.value)} className="input-field cursor-pointer text-sm py-2">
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
          <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl badge-danger shrink-0"><Icons.Receipt /></span>
          <div><span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Total RCM Liability</span><span className="text-lg font-bold text-destructive tabular-nums">{formatCurrency(totals.totalRcmLiability)}</span><span className="block text-xs text-muted-foreground mt-0.5 tabular-nums">{totals.count} invoices</span></div>
        </div>
        <div className="card p-5 flex items-center gap-4">
          <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl badge-success shrink-0"><Icons.Shield /></span>
          <div><span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Total RCM ITC</span><span className="text-lg font-bold text-primary tabular-nums">{formatCurrency(totals.totalRcmItc)}</span><span className="block text-xs text-muted-foreground mt-0.5">Claimable after payment</span></div>
        </div>
        <div className="card p-5 flex items-center gap-4">
          <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl badge-success shrink-0"><Icons.MoneyBill /></span>
          <div><span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Total Paid</span><span className="text-lg font-bold text-primary tabular-nums">{formatCurrency(totals.totalPaid)}</span></div>
        </div>
        <div className="card p-5 flex items-center gap-4">
          <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl badge-warning shrink-0"><Icons.AlertCircle /></span>
          <div><span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Total Pending</span><span className="text-lg font-bold text-[var(--sb-warning-ink)] tabular-nums">{formatCurrency(totals.totalPending)}</span></div>
        </div>
      </div>

      <div className="card p-0 overflow-hidden">
        <div className="overflow-x-auto scrollbar-thin">
          <table className="sb-col-rules w-full text-left" aria-label="RCM liability register">
            <thead className="bg-muted">
              <tr>
                <th scope="col" className="table-header border-none pl-5">Invoice No</th>
                <th scope="col" className="table-header border-none">Supplier</th>
                <th scope="col" className="table-header border-none">GSTIN</th>
                <th scope="col" className="table-header border-none">Date</th>
                <th scope="col" className="table-header text-right border-none">Taxable</th>
                <th scope="col" className="table-header text-right border-none">RCM Tax</th>
                <th scope="col" className="table-header text-right border-none">ITC</th>
                <th scope="col" className="table-header text-center border-none">Status</th>
                <th scope="col" className="table-header text-center border-none pr-5">Action</th>
              </tr>
            </thead>
            <tbody>
              {rcmEntries.length === 0 ? (
                <EmptyTableState cols={9}>
                  <div className="flex flex-col items-center">
                    <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[var(--sb-warning-soft)] to-card flex items-center justify-center mb-4 ring-1 ring-[color-mix(in_oklch,var(--sb-warning)_20%,transparent)]"><Icons.Receipt size={26} className="text-[var(--sb-warning-ink)]" /></div>
                    <p className="text-base font-bold text-muted-foreground mb-1">No RCM invoices found</p>
                    <p className="text-sm text-muted-foreground font-medium max-w-sm">Mark purchase invoices as &quot;Reverse Charge: Yes&quot; in the Purchase Register to see them here.</p>
                  </div>
                </EmptyTableState>
              ) : (
                rcmEntries.map(e => (
                  <tr key={e.id} className="border-b border-border hover:bg-muted/50 transition-colors">
                    <td className="table-cell pl-5 font-semibold text-foreground">{e.invoiceNumber}</td>
                    <td className="table-cell text-muted-foreground">
                      {e.sellerName}
                      {e.isUnregistered && <span className="ml-2 px-1.5 py-0.5 rounded text-xs font-bold uppercase tracking-wider badge-warning" title="Supplier has no GSTIN — self-invoice required u/s 31(3)(f)">Unregistered</span>}
                    </td>
                    <td className="table-cell text-muted-foreground font-mono text-xs">{e.sellerGstin}</td>
                    <td className="table-cell text-muted-foreground font-mono text-sm">{formatDate(e.date)}</td>
                    <td className="table-cell text-right font-mono text-muted-foreground">{formatCurrency(e.taxable)}</td>
                    <td className="table-cell text-right font-mono font-bold text-destructive">{formatCurrency(e.rcmTax)}</td>
                    <td className="table-cell text-right font-mono font-bold text-primary">{formatCurrency(e.rcmTax)}</td>
                    <td className="table-cell text-center">
                      <span className={`px-2 py-1 rounded text-xs font-bold uppercase tracking-wider border ${e.isPaid ? 'badge-success border-primary/20' : 'badge-warning border-[color-mix(in_oklch,var(--sb-warning)_20%,transparent)]'}`}>{e.isPaid ? 'Paid' : 'Pending'}</span>
                    </td>
                    <td className="table-cell text-center pr-5">
                      <div className="flex justify-center items-center gap-1.5 flex-wrap">
                        <button type="button" onClick={() => togglePaid(e.id, e.isPaid)} className={`text-xs uppercase tracking-wider px-3 py-1.5 rounded font-bold transition-colors border shadow-sm ${e.isPaid ? 'bg-card text-muted-foreground hover:bg-muted border-border' : 'btn-primary hover:bg-primary/90 border-primary'}`}>
                          {e.isPaid ? 'Revert' : 'Record Payment'}
                        </button>
                        {e.isUnregistered && (
                          <button type="button" onClick={() => generateSelfInvoice(e)} disabled={e.hasSelfInvoice} title={e.hasSelfInvoice ? 'Self-invoice already generated u/s 31(3)(f)' : 'Generate self-invoice under Section 31(3)(f) CGST Act, 2017'} className={`text-xs uppercase tracking-wider px-3 py-1.5 rounded font-bold transition-colors border shadow-sm ${e.hasSelfInvoice ? 'badge-success border-primary/20 cursor-not-allowed' : 'bg-[var(--sb-info)] text-[var(--sb-info-foreground)] hover:bg-[color-mix(in_oklch,var(--sb-info)_90%,transparent)] border-[color-mix(in_oklch,var(--sb-info)_100%,transparent)]'}`}>
                            {e.hasSelfInvoice ? <span className="inline-flex items-center gap-1"><Icons.Shield size={12} /> SI Done</span> : <span className="inline-flex items-center gap-1"><Icons.FileText size={12} /> Self-Invoice</span>}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {rcmEntries.length > 0 && (
              <tfoot><tr className="border-t-2 border-border bg-muted">
                <td className="table-cell font-bold text-foreground pl-5" colSpan={4}>TOTAL</td>
                <td className="table-cell text-right font-mono font-bold text-muted-foreground">{formatCurrency(rcmEntries.reduce((s, e) => s + e.taxable, 0))}</td>
                <td className="table-cell text-right font-mono font-bold text-destructive">{formatCurrency(totals.totalRcmLiability)}</td>
                <td className="table-cell text-right font-mono font-bold text-primary">{formatCurrency(totals.totalRcmItc)}</td>
                <td className="table-cell"></td>
                <td className="table-cell pr-5"></td>
              </tr></tfoot>
            )}
          </table>
        </div>
      </div>

      <div className="card p-0 overflow-hidden border border-[color-mix(in_oklch,var(--sb-info)_20%,transparent)]">
        <div className="px-5 py-3 border-b border-[color-mix(in_oklch,var(--sb-info)_20%,transparent)] bg-[color-mix(in_oklch,var(--sb-info-soft)_50%,transparent)] flex items-center justify-between">
          <h3 className="text-sm font-semibold text-foreground uppercase tracking-wider flex items-center gap-2">
            <Icons.FileText size={14} className="text-[var(--sb-info-ink)]" />
            Self-Invoices <span className="text-xs font-bold uppercase tracking-wider text-[var(--sb-info-ink)] bg-[var(--sb-info-soft)] border border-[color-mix(in_oklch,var(--sb-info)_20%,transparent)] rounded px-1.5 py-0.5">u/s 31(3)(f) CGST Act</span>
          </h3>
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground tabular-nums">{selfInvoices.length} self-invoice{selfInvoices.length === 1 ? '' : 's'}</span>
            <button type="button" onClick={exportSelfInvoiceCsv} disabled={selfInvoices.length === 0} className="bg-card text-muted-foreground border border-border hover:bg-muted px-2.5 py-1.5 rounded text-xs font-semibold transition-colors flex items-center shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"><Icons.FileCsv size={12} className="mr-1.5" /> Export</button>
          </div>
        </div>
        <div className="p-4 bg-[color-mix(in_oklch,var(--sb-info-soft)_30%,transparent)] border-b border-[color-mix(in_oklch,var(--sb-info)_20%,transparent)]">
          <div className="flex items-start gap-2">
            <i className="fa-solid fa-circle-info text-[var(--sb-info-ink)] text-sm mt-0.5" aria-hidden="true"></i>
            <p className="text-xs text-[var(--sb-info-ink)] font-medium leading-5">Under <strong>Section 31(3)(f)</strong> of the CGST Act, 2017, when a registered recipient buys taxable supplies from an <strong>unregistered supplier</strong> under Reverse Charge, the recipient must issue a <strong>tax invoice to themselves</strong> on or before the payment date. Use the &quot;Self-Invoice&quot; button on each unregistered RCM entry above to generate one.</p>
          </div>
        </div>
        <div className="overflow-x-auto scrollbar-thin">
          <table className="sb-col-rules w-full text-left" aria-label="RCM self-invoices">
            <thead className="bg-muted/50">
              <tr>
                <th scope="col" className="table-header border-none pl-5">Self-Invoice No</th>
                <th scope="col" className="table-header border-none">Date</th>
                <th scope="col" className="table-header border-none">Supplier (Buyer on SI)</th>
                <th scope="col" className="table-header border-none">Reference</th>
                <th scope="col" className="table-header text-right border-none">Taxable</th>
                <th scope="col" className="table-header text-right border-none">RCM Tax</th>
                <th scope="col" className="table-header text-center border-none pr-5">Action</th>
              </tr>
            </thead>
            <tbody>
              {selfInvoices.length === 0 ? (
                <EmptyTableState cols={7}>
                  <div className="flex flex-col items-center">
                    <div className="w-12 h-12 rounded-xl bg-[var(--sb-info-soft)] flex items-center justify-center mb-3"><Icons.FileText size={18} className="text-[var(--sb-info-ink)]" /></div>
                    <p className="text-sm font-bold text-muted-foreground mb-0.5">No self-invoices generated yet</p>
                    <p className="text-xs text-muted-foreground font-medium max-w-md">RCM purchases from <strong>unregistered</strong> suppliers will show a &quot;Self-Invoice&quot; button above. Click it to generate a self-invoice u/s 31(3)(f).</p>
                  </div>
                </EmptyTableState>
              ) : selfInvoices.map(si => (
                <tr key={si.id} className="border-b border-border hover:bg-muted/50 transition-colors">
                  <td className="table-cell pl-5 font-bold text-[var(--sb-info-ink)] font-mono">{si.selfInvoiceNumber}</td>
                  <td className="table-cell text-muted-foreground font-mono text-sm whitespace-nowrap">{formatDate(si.date)}</td>
                  <td className="table-cell text-muted-foreground">
                    <span className="font-semibold">{si.buyerName}</span>
                    {si.buyerGst ? <span className="block text-xs text-muted-foreground font-mono mt-0.5">{si.buyerGst}</span> : <span className="ml-2 px-1.5 py-0.5 rounded text-xs font-bold uppercase tracking-wider badge-warning">Unregistered</span>}
                  </td>
                  <td className="table-cell text-muted-foreground text-xs max-w-[280px] truncate" title={si.reference}>{si.reference}</td>
                  <td className="table-cell text-right font-mono text-muted-foreground">{formatCurrency(si.taxable)}</td>
                  <td className="table-cell text-right font-mono font-bold text-destructive">{formatCurrency(si.rcmTax)}</td>
                  <td className="table-cell text-center pr-5">
                    <button type="button" onClick={() => deleteSelfInvoice(si)} title="Delete self-invoice" className="text-xs uppercase tracking-wider bg-transparent text-destructive hover:text-destructive/80 font-semibold px-3 py-2 min-h-[40px] inline-flex items-center rounded font-bold transition-colors">Delete</button>
                  </td>
                </tr>
              ))}
            </tbody>
            {selfInvoices.length > 0 && (
              <tfoot><tr className="border-t-2 border-border bg-muted">
                <td className="table-cell font-bold text-foreground pl-5" colSpan={4}>TOTAL</td>
                <td className="table-cell text-right font-mono font-bold text-muted-foreground">{formatCurrency(selfInvoices.reduce((s, si) => s + safeNum(si.taxable), 0))}</td>
                <td className="table-cell text-right font-mono font-bold text-destructive">{formatCurrency(selfInvoices.reduce((s, si) => s + safeNum(si.rcmTax), 0))}</td>
                <td className="table-cell pr-5"></td>
              </tr></tfoot>
            )}
          </table>
        </div>
      </div>
    </div>
  );
}

export default React.memo(RcmPanel);
