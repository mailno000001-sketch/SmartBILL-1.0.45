'use client';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Icons, DateInput, EmptyTableState } from '@/components/Common';
import { safeNum, round2, formatCurrency, formatDate, uuid, csvCell, downloadCsv, todayISO } from '@/utils';
import { idb } from '@/services';
import { persistIdbQuiet } from '@/services/persist';
import type { Company, Invoice, InvoiceTotals } from '@/types';
import { useFocusTrap } from '@/hooks';
import ThemedSelect from '@/components/Common/ThemedSelect';

export interface AdvanceReceiptPanelProps {
  salesLedger: Invoice[];
  activeCompany: Company;
  showToast: (_msg: string, _type?: string, _opts?: { retryAction?: () => void; retryLabel?: string; persistent?: boolean; undoAction?: () => void; undoLabel?: string }) => void;
  updateActiveCompanyFn?: (_fn: (_cur: Company) => Partial<Company> | null) => void;
}

function unappliedAdvanceRemainder(a: { amount: number; adjustedInvoice: string | null; adjustedAmount?: number }): number {
  return a.adjustedInvoice && a.adjustedAmount !== undefined
    ? Math.max(0, round2(safeNum(a.amount) - safeNum(a.adjustedAmount)))
    : 0;
}

function AdvanceReceiptPanel(props: AdvanceReceiptPanelProps) {
  const { salesLedger, activeCompany, showToast, updateActiveCompanyFn } = props;

  interface AdvanceRecord {
    id: string;
    customer: string;
    date: string;
    amount: number;
    gstRate: number;
    gstAmount: number;
    notes: string;
    adjustedInvoice: string | null;
    adjustedDate: string | null;
    adjustedAmount?: number;
  }
  type AdvanceModal = Omit<AdvanceRecord, 'id' | 'adjustedInvoice' | 'adjustedDate' | 'adjustedAmount'> & { id?: string | null; adjustedInvoice?: string | null; adjustedDate?: string | null; adjustedAmount?: number };

  const [advances, setAdvances] = useState<AdvanceRecord[]>([]);
  const [modal, setModal] = useState<AdvanceModal | null>(null);
  const [adjustingId, setAdjustingId] = useState<string | null>(null);
  const [adjustInvoiceNumber, setAdjustInvoiceNumber] = useState('');
  const advanceModalRef = useRef<HTMLDivElement>(null);
  const adjustModalRef = useRef<HTMLDivElement>(null);
  useFocusTrap(advanceModalRef, !!modal);
  useFocusTrap(adjustModalRef, !!adjustingId);

  const companyKey = activeCompany?.id || 'default';
  const ADVANCE_IDB_KEY = `smartbill_advance_receipts_${companyKey}`;
  const [loadedCompanyId, setLoadedCompanyId] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    idb.get<AdvanceRecord[]>(ADVANCE_IDB_KEY).then(stored => {
      if (cancelled) return;
      setAdvances(Array.isArray(stored) ? stored : []);
      setLoadedCompanyId(companyKey);
    }).catch(() => { if (!cancelled) { setAdvances([]); setLoadedCompanyId(companyKey); } });
    return () => { cancelled = true; };
  }, [ADVANCE_IDB_KEY, companyKey]);
  useEffect(() => {
    if (loadedCompanyId !== companyKey) return;
    const t = setTimeout(() => {
      persistIdbQuiet(ADVANCE_IDB_KEY, advances, showToast, 'Advance receipts');
    }, 400);
    return () => clearTimeout(t);
  }, [advances, ADVANCE_IDB_KEY, companyKey, loadedCompanyId, showToast]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (adjustingId) { setAdjustingId(null); setAdjustInvoiceNumber(''); e.preventDefault(); return; }
      if (modal) { setModal(null); e.preventDefault(); }
    };
    document.addEventListener('keydown', handler, true);
    return () => document.removeEventListener('keydown', handler, true);
  }, [modal, adjustingId]);

  const customerOptions = useMemo(() => {
    const set = new Set<string>();
    salesLedger.forEach(inv => { if (inv.buyerName) set.add(inv.buyerName); });
    return Array.from(set).sort();
  }, [salesLedger]);

  const invoiceOptions = useMemo(() => {
    return salesLedger
      .filter(inv => {
        const t: Partial<InvoiceTotals> = inv._totals || {};
        return safeNum(t.grandTotal) > 0 && safeNum(t.amountPaid) < safeNum(t.grandTotal);
      })
      .map(inv => ({ invoiceNumber: inv.invoiceNumber || '—', buyerName: inv.buyerName || '—', date: inv.date || '—', grandTotal: safeNum(inv._totals?.grandTotal) }))
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [salesLedger]);

  const customerInvoiceOptions = useMemo(() => {
    if (!adjustingId) return invoiceOptions;
    const advance = advances.find(a => a.id === adjustingId);
    if (!advance) return invoiceOptions;
    return invoiceOptions.filter(inv => inv.buyerName === advance.customer);
  }, [invoiceOptions, adjustingId, advances]);

  const summary = useMemo(() => {
    const totalAdvance = advances.reduce((s, a) => s + safeNum(a.amount), 0);
    const totalGst = advances.reduce((s, a) => s + safeNum(a.gstAmount), 0);
    const pendingAdvances = advances.filter(a => !a.adjustedInvoice);
    const totalPending = pendingAdvances.reduce((s, a) => s + safeNum(a.amount), 0)
      + advances.reduce((s, a) => s + unappliedAdvanceRemainder(a), 0);
    const adjustedCount = advances.length - pendingAdvances.length;
    return {
      totalAdvance: round2(totalAdvance),
      totalGst: round2(totalGst),
      totalPending: round2(totalPending),
      pendingCount: pendingAdvances.length,
      adjustedCount,
      count: advances.length,
    };
  }, [advances]);

  const openNewModal = () => {
    const today = todayISO();
    setModal({
      id: null,
      customer: customerOptions[0] || '',
      date: today,
      amount: 0,
      gstRate: 18,
      gstAmount: 0,
      notes: '',
    });
  };

  const computeGst = (amount: number, rate: number) => round2(safeNum(amount) * safeNum(rate) / 100);

  const saveAdvance = () => {
    if (!modal) return;
    if (!modal.customer) { showToast('Please select a customer.', 'error'); return; }
    if (safeNum(modal.amount) <= 0) { showToast('Advance amount must be greater than zero.', 'error'); return; }
    const gstAmount = computeGst(modal.amount, modal.gstRate);
    if (modal.id) {
      setAdvances(prev => prev.map(a => a.id === modal.id ? { ...a, customer: modal.customer, date: modal.date, amount: safeNum(modal.amount), gstRate: safeNum(modal.gstRate), gstAmount, notes: modal.notes } : a));
      showToast('Advance receipt updated.');
    } else {
      setAdvances(prev => [...prev, { id: uuid(), customer: modal.customer, date: modal.date, amount: safeNum(modal.amount), gstRate: safeNum(modal.gstRate), gstAmount, notes: modal.notes, adjustedInvoice: null, adjustedDate: null }]);
      showToast('Advance receipt recorded.', 'success');
    }
    setModal(null);
  };

  const deleteAdvance = (id: string) => {
    const deleted = advances.find(a => a.id === id) || null;
    setAdvances(prev => prev.filter(a => a.id !== id));
    showToast('Advance receipt deleted.', 'success', deleted ? {
      undoLabel: 'Undo',
      undoAction: () => { setAdvances(prev => [...prev, deleted as AdvanceRecord]); showToast('Advance restored.', 'success'); },
    } : undefined);
  };

  const confirmAdjust = () => {
    if (!adjustingId) return;
    if (!adjustInvoiceNumber) { showToast('Select an invoice to adjust against.', 'error'); return; }
    const advance = advances.find(a => a.id === adjustingId);
    if (!advance) { showToast('Advance not found.', 'error'); return; }
    const inv = invoiceOptions.find(i => i.invoiceNumber === adjustInvoiceNumber && i.buyerName === advance.customer);
    if (!inv) { showToast('Selected invoice does not belong to this advance\'s customer.', 'error'); return; }
    if (advance.adjustedInvoice) {
      showToast(`This advance was already adjusted against ${advance.adjustedInvoice}. Reverse that adjustment first.`, 'error');
      return;
    }
    const fullInv = salesLedger.find(s => s.invoiceNumber === inv.invoiceNumber && s.buyerName === advance.customer);
    if (!fullInv) { showToast('Linked invoice not found in the ledger.', 'error'); return; }
    const advanceAmount = safeNum(advance.amount);
    const invTotals = fullInv._totals || ({} as Partial<InvoiceTotals>);
    const invPaid = invTotals.amountPaid !== undefined ? safeNum(invTotals.amountPaid) : safeNum(fullInv.amountPaid);
    const invBalance = safeNum(invTotals.grandTotal) - invPaid;
    const appliedAmount = Math.min(advanceAmount, Math.max(0, invBalance));
    if (appliedAmount <= 0) {
      showToast(`Invoice ${inv.invoiceNumber} has no outstanding balance to adjust against.`, 'error');
      return;
    }
    if (updateActiveCompanyFn) {
      updateActiveCompanyFn(cur => {
        const ledger = (cur.ledger as Invoice[]) || [];
        let changed = false;
        const newLedger = ledger.map(lInv => {
          if (lInv.id !== fullInv.id) return lInv;
          changed = true;
          const updatedInv: Invoice = { ...lInv, amountPaid: round2(safeNum(lInv.amountPaid) + appliedAmount) };
          if (updatedInv._totals) {
            const t = { ...updatedInv._totals };
            t.amountPaid = updatedInv.amountPaid;
            t.balance = round2(safeNum(t.grandTotal) - safeNum(updatedInv.amountPaid));
            updatedInv._totals = t;
          }
          return updatedInv;
        });
        if (!changed) return null;
        return { ledger: newLedger } as Partial<Company>;
      });
    }
    setAdvances(prev => prev.map(a => a.id === adjustingId ? { ...a, adjustedInvoice: inv.invoiceNumber, adjustedDate: todayISO(), adjustedAmount: appliedAmount } : a));
    showToast(
      `Advance adjusted against invoice ${inv.invoiceNumber}. Invoice balance reduced by ${formatCurrency(appliedAmount)}.` +
      (updateActiveCompanyFn ? '' : ' (Invoice ledger not updated — updateActiveCompanyFn prop is not wired by the parent.)') +
      ` Note: GST on the advance still needs to be reversed in GSTR-3B.`,
      'success',
    );
    setAdjustingId(null);
    setAdjustInvoiceNumber('');
  };

  const exportAdvancesCsv = () => {
    const rows: string[][] = [
      ['SmartBILL — Advance Receipts Register'],
      [`Company: ${activeCompany?.name || '—'}`],
      [],
      ['Customer', 'Date', 'Amount', 'GST Rate %', 'GST Amount', 'Adjusted Invoice', 'Adjusted Date', 'Notes'],
      ...advances.map(a => [a.customer, formatDate(a.date), a.amount.toFixed(2), String(a.gstRate), a.gstAmount.toFixed(2), a.adjustedInvoice || '', formatDate(a.adjustedDate || ''), a.notes || '']),
      [],
      ['SUMMARY', '', '', '', '', '', '', ''],
      ['Total Advances', summary.totalAdvance.toFixed(2)],
      ['Total GST', summary.totalGst.toFixed(2)],
      ['Pending Advances', summary.totalPending.toFixed(2)],
    ];
    const csvRows = rows.map(r => r.map(csvCell).join(','));
    downloadCsv(`Advance_Receipts_${todayISO()}.csv`, csvRows);
    showToast('Advance receipts exported to CSV.');
  };

  const sortedAdvances = useMemo(() => [...advances].sort((a, b) => (b.date || '').localeCompare(a.date || '')), [advances]);

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="flex items-center justify-between pb-2 border-b border-border">
        <h2 className="section-title"><Icons.MoneyBill className="mr-3 text-primary" /> Advance Receipts</h2>

        <div className="eq-row">
          <button type="button" onClick={exportAdvancesCsv} disabled={advances.length === 0} className="btn-secondary text-sm py-2 px-4 disabled:opacity-50 disabled:cursor-not-allowed"><Icons.FileCsv size={16} className="mr-2" /> Export CSV</button>
          <button type="button" onClick={openNewModal} className="btn-primary px-4 py-2 rounded-lg text-sm font-semibold transition-colors flex items-center shadow-sm"><Icons.Plus size={16} className="mr-2" /> Record Advance</button>
        </div>
      </div>
      <p className="text-muted-foreground text-sm font-medium">GST on advance receipts is payable at the time of receipt for SERVICES only — since Notification 66/2017-Central Tax, no GST is payable on advances received for GOODS (set the GST rate to 0% for goods advances; the tax falls due on the invoice under Section 12(2)). When the final invoice is issued, the GST paid on the advance is offset against the invoice&apos;s output tax liability. Use this register to track advances + adjustments for your GSTR-3B.</p>

      <div className="stat-grid">
        <div className="card p-5 flex items-center gap-4">
          <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl badge-info shrink-0"><Icons.MoneyBill /></span>
          <div><span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Total Advances</span><span className="text-lg font-bold text-foreground tabular-nums">{formatCurrency(summary.totalAdvance)}</span></div>
        </div>
        <div className="card p-5 flex items-center gap-4">
          <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl badge-danger shrink-0"><Icons.Shield /></span>
          <div><span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Advance GST Payable</span><span className="text-lg font-bold text-destructive tabular-nums">{formatCurrency(summary.totalGst)}</span></div>
        </div>
        <div className="card p-5 flex items-center gap-4">
          <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl badge-warning shrink-0"><Icons.AlertCircle /></span>
          <div><span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Pending Advances</span><span className="text-lg font-bold text-[var(--sb-warning-ink)] tabular-nums">{formatCurrency(summary.totalPending)}</span><span className="block text-xs text-muted-foreground mt-0.5">{summary.pendingCount} unadjusted</span></div>
        </div>
        <div className="card p-5 flex items-center gap-4">
          <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl badge-success shrink-0"><Icons.ListCheck /></span>
          <div><span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Adjusted</span><span className="text-lg font-bold text-primary tabular-nums">{summary.adjustedCount}</span></div>
        </div>
      </div>

      <div className="card p-0 overflow-hidden">
        <div className="overflow-x-auto scrollbar-thin">
          <table className="sb-col-rules w-full text-left" aria-label="AdvanceReceipt register">
            <thead className="bg-muted">
              <tr>
                <th scope="col" className="table-header border-none pl-5">Party</th>
                <th scope="col" className="table-header border-none">Date</th>
                <th scope="col" className="table-header text-right border-none">Amount</th>
                <th scope="col" className="table-header text-center border-none">GST Rate</th>
                <th scope="col" className="table-header text-right border-none">GST Amount</th>
                <th scope="col" className="table-header border-none">Adjusted Against</th>
                <th scope="col" className="table-header text-center border-none pr-5">Actions</th>
              </tr>
            </thead>
            <tbody>
              {sortedAdvances.length === 0 ? (
                <EmptyTableState cols={7}>
                  <div className="flex flex-col items-center">
                    <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[var(--sb-info-soft)] to-card flex items-center justify-center mb-4 ring-1 ring-[color-mix(in_oklch,var(--sb-info)_20%,transparent)]"><Icons.MoneyBill size={26} className="text-[var(--sb-info-ink)]" /></div>
                    <p className="text-base font-bold text-muted-foreground mb-1">No advance receipts recorded</p>
                    <p className="text-sm text-muted-foreground font-medium mb-4 max-w-sm">Record customer advances received before the final invoice to track GST payable on advances.</p>
                    <button type="button" onClick={openNewModal} className="btn-primary px-5 py-2 rounded-lg text-sm font-semibold transition-colors flex items-center shadow-sm"><Icons.Plus size={14} className="mr-2" /> Record First Advance</button>
                  </div>
                </EmptyTableState>
              ) : (
                sortedAdvances.map(a => (
                  <tr key={a.id} className="border-b border-border hover:bg-muted/50 transition-colors">
                    <td className="table-cell pl-5 font-semibold text-foreground">{a.customer}</td>
                    <td className="table-cell text-muted-foreground font-mono text-sm">{formatDate(a.date)}</td>
                    <td className="table-cell text-right font-mono font-bold text-foreground">{formatCurrency(a.amount)}</td>
                    <td className="table-cell text-center tabular-nums"><span className="px-2 py-1 rounded text-xs font-bold uppercase tracking-wider bg-secondary text-muted-foreground border border-border">{a.gstRate}%</span></td>
                    <td className="table-cell text-right font-mono font-bold text-destructive">{formatCurrency(a.gstAmount)}</td>
                    <td className="table-cell text-muted-foreground">
                      {a.adjustedInvoice ? (
                        <div><span className="font-mono font-semibold text-primary">{a.adjustedInvoice}</span>{a.adjustedDate && <span className="block text-xs text-muted-foreground font-mono">{formatDate(a.adjustedDate)}</span>}

                          {unappliedAdvanceRemainder(a) > 0 && <span className="block text-xs font-bold uppercase tracking-wider text-[var(--sb-warning-ink)]">Partially Adjusted · {formatCurrency(unappliedAdvanceRemainder(a))} unapplied</span>}
                        </div>
                      ) : (
                        <span className="text-[var(--sb-warning-ink)] text-xs font-bold uppercase tracking-wider">Pending</span>
                      )}
                    </td>
                    <td className="table-cell text-center pr-5">
                      <div className="flex justify-center space-x-1.5">
                        {!a.adjustedInvoice && <button type="button" onClick={() => { setAdjustingId(a.id); setAdjustInvoiceNumber(''); }} title="Adjust Against Invoice" className="text-xs uppercase tracking-wider btn-primary px-3 py-1.5 rounded hover:bg-primary/90 font-bold transition-colors shadow-sm">Adjust</button>}

                        <button type="button" onClick={() => setModal({ ...a })} disabled={!!a.adjustedInvoice} title={a.adjustedInvoice ? `Already adjusted against ${a.adjustedInvoice} — reverse the adjustment before editing` : 'Edit'} className="text-xs uppercase tracking-wider bg-card text-muted-foreground px-3 py-2 min-h-[40px] inline-flex items-center rounded hover:bg-muted font-bold transition-colors border border-border shadow-sm disabled:opacity-50 disabled:cursor-not-allowed">Edit</button>
                        <button type="button" onClick={() => deleteAdvance(a.id)} title="Delete" className="text-xs uppercase tracking-wider bg-transparent text-destructive hover:text-destructive/80 font-semibold px-3 py-2 min-h-[40px] inline-flex items-center rounded font-bold transition-colors">Delete</button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {adjustingId && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-[var(--z-modal)] p-4 modal-backdrop animate-fade-in" role="dialog" aria-modal="true" aria-labelledby="advance-adjust-modal-title" onClick={() => { setAdjustingId(null); setAdjustInvoiceNumber(''); }}>
          <div ref={adjustModalRef} className="bg-card rounded-2xl shadow-xl w-full max-w-lg overflow-hidden max-h-[90vh] flex flex-col" onClick={e => e.stopPropagation()}>
            <div className="p-5 border-b border-border flex justify-between items-center bg-muted/50">
              <h3 id="advance-adjust-modal-title" className="font-bold text-foreground text-lg flex items-center"><Icons.ListCheck className="mr-2 text-primary" /> Adjust Against Invoice</h3>
              <button type="button" onClick={() => { setAdjustingId(null); setAdjustInvoiceNumber(''); }} className="text-muted-foreground hover:text-muted-foreground transition-colors inline-flex items-center justify-center min-w-[44px] min-h-[44px]" aria-label="Close"><Icons.Times size={20} /></button>
            </div>
            <div className="p-6 space-y-4 overflow-y-auto scrollbar-thin">
              <p className="text-sm text-muted-foreground font-medium">Select the final invoice this advance should be adjusted against. The GST paid on the advance will be offset against the invoice&apos;s output tax liability.</p>
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="advrec-invoice">Invoice</label>
                <ThemedSelect id="advrec-invoice" value={adjustInvoiceNumber} onChange={e => setAdjustInvoiceNumber(e.target.value)} className="input-field cursor-pointer">
                  <option value="">— Select Invoice —</option>

                  {customerInvoiceOptions.map(inv => <option key={inv.invoiceNumber} value={inv.invoiceNumber}>{inv.invoiceNumber} · {inv.buyerName} · {formatDate(inv.date)} · {formatCurrency(inv.grandTotal)}</option>)}
                  {customerInvoiceOptions.length === 0 && <option value="" disabled>— No outstanding invoices for this customer —</option>}
                </ThemedSelect>
              </div>
            </div>

            <div className="p-4 border-t border-border bg-muted/50 flex space-x-3 justify-end">
              <div className="eq-row">
                <button type="button" onClick={() => { setAdjustingId(null); setAdjustInvoiceNumber(''); }} className="btn-secondary px-6">Cancel</button>
                <button type="button" onClick={confirmAdjust} className="btn-primary px-6"><Icons.ListCheck size={16} className="mr-2" /> Confirm Adjustment</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {modal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-[var(--z-modal)] p-4 modal-backdrop animate-fade-in" role="dialog" aria-modal="true" aria-labelledby="advance-modal-title" onClick={() => setModal(null)}>
          <div ref={advanceModalRef} className="bg-card rounded-2xl shadow-xl w-full max-w-lg overflow-hidden max-h-[90vh] flex flex-col" onClick={e => e.stopPropagation()}>
            <div className="p-5 border-b border-border flex justify-between items-center bg-muted/50">
              <h3 id="advance-modal-title" className="font-bold text-foreground text-lg flex items-center"><Icons.MoneyBill className="mr-2 text-[var(--sb-info-ink)]" /> {modal.id ? 'Edit Advance' : 'Record Advance Receipt'}</h3>
              <button type="button" onClick={() => setModal(null)} className="text-muted-foreground hover:text-muted-foreground transition-colors inline-flex items-center justify-center min-w-[44px] min-h-[44px]" aria-label="Close"><Icons.Times size={20} /></button>
            </div>
            <div className="p-6 space-y-4 overflow-y-auto scrollbar-thin">
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="advrec-customer">Party</label>
                <input id="advrec-customer" type="text" list="advance-customer-list" value={modal.customer || ''} onChange={e => setModal(prev => prev ? ({ ...prev, customer: e.target.value }) : prev)} className="input-field" placeholder="Party name" />
                <datalist id="advance-customer-list">{customerOptions.map(c => <option key={c} value={c} />)}</datalist>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="advrec-date">Date</label><DateInput id="advrec-date" max={todayISO()} value={modal.date || ''} onChange={(iso) => setModal(prev => prev ? ({ ...prev, date: iso }) : prev)} /></div>
                <div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="advrec-gstRate">GST Rate (%) — services only; 0 for goods</label>
                  <ThemedSelect id="advrec-gstRate" value={modal.gstRate ?? 18} onChange={e => setModal(prev => prev ? ({ ...prev, gstRate: safeNum(e.target.value) }) : prev)} className="input-field cursor-pointer">

                    {[0, 0.25, 3, 5, 7.5, 12, 18, 28].map(r => <option key={r} value={r}>{r}%</option>)}
                  </ThemedSelect>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="advrec-amount">Amount (₹)</label><input id="advrec-amount" type="number" min="0" step="0.01" value={modal.amount ?? ''} onChange={e => setModal(prev => prev ? ({ ...prev, amount: safeNum(e.target.value) }) : prev)} className="input-field text-right font-mono font-semibold" placeholder="0.00" /></div>
                <div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="advrec-gstAmount">GST Amount (₹)</label><input id="advrec-gstAmount" type="number" readOnly value={computeGst(modal.amount, modal.gstRate).toFixed(2)} className="input-field text-right font-mono font-semibold bg-muted text-destructive" /></div>
              </div>
              <div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="advrec-notes">Notes</label><input id="advrec-notes" type="text" value={modal.notes || ''} onChange={e => setModal(prev => prev ? ({ ...prev, notes: e.target.value }) : prev)} className="input-field" placeholder="Optional notes..." /></div>
            </div>

            <div className="p-4 border-t border-border bg-muted/50 flex space-x-3 justify-end">
              <div className="eq-row">
                <button type="button" onClick={() => setModal(null)} className="btn-secondary px-6">Cancel</button>
                <button type="button" onClick={saveAdvance} className="btn-primary px-6 py-2 rounded-lg text-sm font-semibold transition-colors flex items-center shadow-sm"><Icons.ListCheck size={16} className="mr-2" /> Save Advance</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default React.memo(AdvanceReceiptPanel);
