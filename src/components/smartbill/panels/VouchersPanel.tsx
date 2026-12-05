'use client';
import React, { useMemo, useRef, useState, useEffect } from 'react';
import { Icons, DateInput, EmptyTableState } from '@/components/Common';
import { safeNum, round2, uuid, formatDate, formatCurrency, csvCell, downloadCsv, todayISO } from '@/utils';
import { idb } from '@/services';
import { persistIdbQuiet } from '@/services/persist';
import type { Company } from '@/types';
import ThemedSelect from '@/components/Common/ThemedSelect';

export interface VouchersPanelProps {
  activeCompany: Company;
  showToast: (_msg: string, _type?: string, _opts?: { retryAction?: () => void; retryLabel?: string; persistent?: boolean; undoAction?: () => void; undoLabel?: string }) => void;
}

type VoucherType = 'receipt' | 'payment' | 'refund';

export interface Voucher {
  id: string | null;
  type: VoucherType;
  date: string;
  party: string;
  amount: number | string;
  mode: string;
  reference: string;
  notes: string;
  createdAt: number;
}

const VOUCHER_TABS: { id: VoucherType; label: string; icon: string; rule: string; color: 'primary' | 'warning' | 'info' }[] = [
  { id: 'receipt', label: 'Receipt Voucher', icon: 'arrow-down-long', rule: 'Rule 50 CGST Rules', color: 'primary' },
  { id: 'payment', label: 'Payment Voucher', icon: 'arrow-up-long', rule: 'Rule 52 CGST Rules', color: 'warning' },
  { id: 'refund', label: 'Refund Voucher', icon: 'rotate-left', rule: 'Rule 51 CGST Rules', color: 'info' },
];

const PAYMENT_MODES = ['Cash', 'Bank Transfer (NEFT/RTGS/IMPS)', 'UPI', 'Cheque', 'Demand Draft', 'Other'];

function emptyDraft(type: VoucherType) {
  return {
    id: null,
    type,
    date: todayISO(),
    party: '',
    amount: '',
    mode: 'Bank Transfer (NEFT/RTGS/IMPS)',
    reference: '',
    notes: '',
    createdAt: Date.now(),
  };
}

function VouchersPanel(props: VouchersPanelProps) {
  const { activeCompany, showToast } = props;
  const [activeType, setActiveType] = useState<VoucherType>('receipt');
  const [vouchers, setVouchers] = useState<Voucher[]>([]);
  const [draft, setDraft] = useState<Voucher>(emptyDraft('receipt'));

  const formRef = React.useRef<HTMLDivElement>(null);

  const [loadedCompanyId, setLoadedCompanyId] = useState<string | null>(null);
  const isLoading = loadedCompanyId !== (activeCompany?.id || 'default');
  const seenCompanyIdRef = useRef<string | null>(null);
  const vCid = activeCompany?.id || 'default';
  if (seenCompanyIdRef.current !== vCid) {
    seenCompanyIdRef.current = vCid;
    setVouchers([]);
    setLoadedCompanyId(null);
  }
  useEffect(() => {
    const key = `smartbill_vouchers_${vCid}`;
    let cancelled = false;
    idb.get<Voucher[]>(key).then(stored => {
      if (!cancelled && Array.isArray(stored)) setVouchers(stored);
      if (!cancelled) setLoadedCompanyId(vCid);
    }).catch(() => { if (!cancelled) setLoadedCompanyId(vCid); });
    return () => { cancelled = true; };
  }, [vCid]);

  useEffect(() => {
    const key = `smartbill_vouchers_${activeCompany?.id || 'default'}`;
    const flush = () => persistIdbQuiet(key, vouchers, showToast, 'Vouchers');
    const flushOnPageHide = () => { idb.set(key, vouchers).catch(() => {  }); };
    window.addEventListener('pagehide', flushOnPageHide);
    if (loadedCompanyId !== (activeCompany?.id || 'default')) {
      return () => { window.removeEventListener('pagehide', flushOnPageHide); };
    }
    const t = setTimeout(flush, 400);
    return () => { clearTimeout(t); window.removeEventListener('pagehide', flushOnPageHide); };
  }, [vouchers, activeCompany?.id, loadedCompanyId, showToast]);

  const setField = (key: string, value: string | number) => setDraft(prev => ({ ...prev, [key]: value }));

  const switchType = (t: VoucherType) => {
    setActiveType(t);
    setDraft(emptyDraft(t));
  };

  const saveVoucher = () => {
    if (!draft.party.trim()) return showToast('Party name is required.', 'error');
    if (safeNum(draft.amount) <= 0) return showToast('Amount must be greater than zero.', 'error');
    const saveType = draft.type;
    if (saveType !== activeType) {
      setActiveType(saveType);
    }
    const finalized = {
      ...draft,
      id: draft.id || uuid(),
      type: saveType,
      party: draft.party.trim(),
      amount: round2(safeNum(draft.amount)),
      reference: (draft.reference || '').trim(),
      notes: (draft.notes || '').trim(),
      mode: draft.mode || 'Cash',
      createdAt: draft.id ? draft.createdAt : Date.now(),
    };
    setVouchers(prev => {
      const idx = prev.findIndex(v => v.id === finalized.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = finalized;
        return next;
      }
      return [...prev, finalized];
    });
    setDraft(emptyDraft(saveType));
    showToast(`${saveType === 'receipt' ? 'Receipt' : saveType === 'payment' ? 'Payment' : 'Refund'} voucher saved.`);
  };

  const editVoucher = (v: Voucher) => {
    setActiveType(v.type);
    setDraft({ ...v });
    setTimeout(() => formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0);
  };

  const deleteVoucher = (v: Voucher) => {
    setVouchers(prev => prev.filter(x => x.id !== v.id));
    if (draft.id === v.id) setDraft(emptyDraft(v.type));
    showToast(`Voucher for ${v.party} deleted.`, 'success', { undoLabel: 'Undo', undoAction: () => { setVouchers(prev => [...prev, v]); showToast('Voucher restored.', 'success'); } });
  };

  const stats = useMemo(() => {
    const totalReceipt = vouchers.filter(v => v.type === 'receipt').reduce((s, v) => s + safeNum(v.amount), 0);
    const totalPayment = vouchers.filter(v => v.type === 'payment').reduce((s, v) => s + safeNum(v.amount), 0);
    const totalRefund = vouchers.filter(v => v.type === 'refund').reduce((s, v) => s + Math.abs(safeNum(v.amount)), 0);
    const counts = { receipt: 0, payment: 0, refund: 0 } as Record<VoucherType, number>;
    vouchers.forEach(v => { counts[v.type] = (counts[v.type] || 0) + 1; });
    return {
      totalReceipt: round2(totalReceipt),
      totalPayment: round2(totalPayment),
      totalRefund: round2(totalRefund),
      net: round2(totalReceipt - totalPayment - totalRefund),
      counts,
      total: vouchers.length,
    };
  }, [vouchers]);

  const currentList = useMemo(() => {
    return vouchers
      .filter(v => v.type === activeType)
      .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || 0) - (a.createdAt || 0));
  }, [vouchers, activeType]);

  const exportCsv = () => {
    if (vouchers.length === 0) return showToast('No vouchers to export.', 'error');
    const rows = [
      ['Type', 'Date', 'Party', 'Amount', 'Mode', 'Reference', 'Notes'].map(csvCell).join(','),
      ...vouchers
        .slice()
        .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
        .map(v => [
          v.type, formatDate(v.date), v.party, safeNum(v.amount), v.mode || '', v.reference || '', v.notes || '',
        ].map(csvCell).join(',')),
    ];
    downloadCsv(`vouchers-${todayISO()}.csv`, rows);
    showToast('Vouchers exported to CSV.');
  };

  const activeTabInfo = VOUCHER_TABS.find(t => t.id === activeType)!;
  const colorMap: Record<'primary' | 'warning' | 'info', { bg: string; text: string; ring: string; btn: string }> = {
    primary: { bg: 'bg-primary/10', text: 'text-primary', ring: 'ring-primary/20', btn: 'bg-[var(--btn-primary-bg)] hover:bg-primary border-primary text-primary-foreground' },
    warning: { bg: 'bg-[var(--sb-warning-soft)]', text: 'text-[var(--sb-warning-ink)]', ring: 'ring-[color-mix(in_oklch,var(--sb-warning)_20%,transparent)]', btn: 'bg-[var(--sb-warning)] hover:bg-[color-mix(in_oklch,var(--sb-warning)_90%,transparent)] border-[color-mix(in_oklch,var(--sb-warning)_100%,transparent)] text-[var(--sb-warning-foreground)]' },
    info:    { bg: 'bg-[var(--sb-info-soft)]', text: 'text-[var(--sb-info-ink)]', ring: 'ring-[color-mix(in_oklch,var(--sb-info)_20%,transparent)]', btn: 'bg-[var(--sb-info)] hover:bg-[color-mix(in_oklch,var(--sb-info)_90%,transparent)] border-[color-mix(in_oklch,var(--sb-info)_100%,transparent)] text-[var(--sb-info-foreground)]' },
  };
  const c = colorMap[activeTabInfo.color];

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="flex items-center justify-between pb-2 border-b border-border">
        <h2 className="section-title"><Icons.MoneyBill className="mr-3 text-primary" /> Vouchers (Receipt / Payment / Refund)</h2>
        <button type="button" onClick={exportCsv} disabled={vouchers.length === 0} className="btn-secondary text-sm py-2 px-4 shadow-none disabled:opacity-50 disabled:cursor-not-allowed"><Icons.FileCsv size={16} className="mr-2 text-primary" /> Export CSV</button>
      </div>
      <p className="text-muted-foreground text-sm font-medium">Issue Receipt Vouchers (Rule 50), Refund Vouchers (Rule 51) and Payment Vouchers (Rule 52 — RCM payment to supplier) under the CGST Rules, 2017. <span className="text-[var(--sb-warning-ink)] font-semibold">Note: this register is single-entry — it does NOT post double-entry journal entries or update party balances. For GL impact, use the Accounting panel.</span></p>

      <div className="stat-grid">
        <div className="card p-5 flex items-center gap-4">
          <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl badge-success shrink-0"><i className="fa-solid fa-arrow-down-long" aria-hidden="true"></i></span>
          <div>
            <span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Receipts</span>
            <span className="text-lg font-bold text-primary tabular-nums">{formatCurrency(stats.totalReceipt)}</span>
            <span className="block text-xs text-muted-foreground mt-0.5">{stats.counts.receipt || 0} vouchers</span>
          </div>
        </div>
        <div className="card p-5 flex items-center gap-4">
          <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl badge-warning shrink-0"><i className="fa-solid fa-arrow-up-long" aria-hidden="true"></i></span>
          <div>
            <span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Payments</span>
            <span className="text-lg font-bold text-[var(--sb-warning-ink)] tabular-nums">{formatCurrency(stats.totalPayment)}</span>
            <span className="block text-xs text-muted-foreground mt-0.5">{stats.counts.payment || 0} vouchers</span>
          </div>
        </div>
        <div className="card p-5 flex items-center gap-4">
          <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl badge-info shrink-0"><i className="fa-solid fa-rotate-left" aria-hidden="true"></i></span>
          <div>
            <span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Refunds</span>
            <span className="text-lg font-bold text-[var(--sb-info-ink)] tabular-nums">{formatCurrency(stats.totalRefund)}</span>
            <span className="block text-xs text-muted-foreground mt-0.5">{stats.counts.refund || 0} vouchers</span>
          </div>
        </div>
        <div className="card p-5 flex items-center gap-4">
          <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-secondary text-muted-foreground shrink-0"><Icons.MoneyBill /></span>
          <div>
            <span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Net Cash Flow</span>
            <span className={`text-lg font-bold tabular-nums ${stats.net >= 0 ? 'text-primary' : 'text-destructive'}`}>{formatCurrency(stats.net)}</span>
            <span className="block text-xs text-muted-foreground mt-0.5">Receipts − Payments − Refunds</span>
          </div>
        </div>
      </div>

      <div className="flex gap-1.5 overflow-x-auto scrollbar-thin">
        {VOUCHER_TABS.map(t => (
          <button key={t.id} type="button" onClick={() => switchType(t.id)} className={`px-4 py-2 rounded-lg text-sm font-semibold whitespace-nowrap transition-colors flex items-center gap-1.5 ${activeType === t.id ? 'btn-primary shadow-sm' : 'text-muted-foreground hover:bg-secondary'}`}>
            <i className={`fa-solid fa-${t.icon} text-xs`} aria-hidden="true"></i>{t.label}
          </button>
        ))}
      </div>

      <div ref={formRef} className="card border-border">
        <div className="flex items-center justify-between mb-4 pb-2 border-b border-border">
          <h3 className="text-sm font-semibold text-foreground uppercase tracking-wider flex items-center gap-2">
            <span className={`inline-flex items-center justify-center w-7 h-7 rounded-lg ${c.bg} ${c.text}`}><i className={`fa-solid fa-${activeTabInfo.icon} text-xs`} aria-hidden="true"></i></span>
            {draft.id ? 'Edit' : 'New'} {activeTabInfo.label}
          </h3>
          <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground bg-muted border border-border rounded px-2 py-0.5">{activeTabInfo.rule}</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="voucher-date">Date</label>

            <DateInput id="voucher-date" max={todayISO()} value={draft.date || ''} onChange={(iso) => setField('date', iso)} />
          </div>
          <div>
            <label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="voucher-partyName">Party Name</label>

            <input id="voucher-partyName" type="text" list="voucher-party-list" value={draft.party || ''} onChange={e => setField('party', e.target.value)} className="input-field" placeholder={activeType === 'receipt' ? 'Customer name' : activeType === 'payment' ? 'Supplier name' : 'Customer name'} />
            <datalist id="voucher-party-list">{((activeCompany?.parties as Array<{ id: string; name: string }>) || []).map(p => <option key={p.id} value={p.name} />)}</datalist>
          </div>
          <div>
            <label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="voucher-amount">Amount (₹)</label>
            <input id="voucher-amount" type="number" min="0" step="0.01" value={draft.amount ?? ''} onChange={e => setField('amount', e.target.value)} className="input-field text-right font-mono font-semibold" placeholder="0.00" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="voucher-paymentMode">Payment Mode</label>
            <ThemedSelect id="voucher-paymentMode" value={draft.mode || PAYMENT_MODES[1]} onChange={e => setField('mode', e.target.value)} className="input-field cursor-pointer">
              {PAYMENT_MODES.map(m => <option key={m} value={m}>{m}</option>)}
            </ThemedSelect>
          </div>
          <div>
            <label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="voucher-referenceChequeUPIBoE">Reference (Cheque/UPI/BoE)</label>
            <input id="voucher-referenceChequeUPIBoE" type="text" value={draft.reference || ''} onChange={e => setField('reference', e.target.value)} className="input-field font-mono" placeholder="e.g. UTR123456789 / CHEQUE-001" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="voucher-notes">Notes</label>
            <input id="voucher-notes" type="text" value={draft.notes || ''} onChange={e => setField('notes', e.target.value)} className="input-field" placeholder="Optional notes..." />
          </div>
        </div>
        <div className="flex items-center justify-end mt-5 pt-4 border-t border-border gap-2">
          {draft.id && (
            <button type="button" onClick={() => setDraft(emptyDraft(activeType))} className="btn-secondary text-sm py-2 px-4">Cancel Edit</button>
          )}
          <button type="button" onClick={saveVoucher} className={`px-5 py-2 rounded-lg text-sm font-semibold transition-colors flex items-center shadow-sm border ${c.btn}`}>
            <Icons.ListCheck size={16} className="mr-2" /> {draft.id ? 'Update Voucher' : 'Save Voucher'}
          </button>
        </div>
      </div>

      <div className="card p-0 overflow-hidden border border-border">
        <div className="px-5 py-3 border-b border-border bg-muted/50 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-foreground uppercase tracking-wider flex items-center gap-2">
            <i className={`fa-solid fa-${activeTabInfo.icon} ${c.text}`} aria-hidden="true"></i>
            {activeTabInfo.label} History
          </h3>
          <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{currentList.length} record{currentList.length === 1 ? '' : 's'}</span>
        </div>
        <div className="overflow-x-auto scrollbar-thin">
          <table className="sb-col-rules w-full text-left" aria-label="Vouchers">
            <thead className="bg-muted/50">
              <tr>
                <th scope="col" className="table-header border-none pl-5">Date</th>
                <th scope="col" className="table-header border-none">Party</th>
                <th scope="col" className="table-header text-right border-none">Amount</th>
                <th scope="col" className="table-header border-none">Mode</th>
                <th scope="col" className="table-header border-none">Reference</th>
                <th scope="col" className="table-header border-none">Notes</th>
                <th scope="col" className="table-header text-center border-none pr-5">Actions</th>
              </tr>
            </thead>
            <tbody>
              {currentList.length === 0 ? (
                <EmptyTableState cols={7}>
                  <div className="flex flex-col items-center">
                    <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-muted to-card flex items-center justify-center mb-4 ring-1 ring-border">{isLoading ? <Icons.Loader className="animate-spin text-muted-foreground text-xl" /> : <i className={`fa-solid fa-${activeTabInfo.icon} text-muted-foreground text-xl`} aria-hidden="true"></i>}</div>
                    <p className="text-base font-bold text-muted-foreground mb-1">{isLoading ? 'Loading vouchers…' : `No ${activeTabInfo.label.toLowerCase()}s recorded`}</p>
                    <p className="text-sm text-muted-foreground font-medium max-w-sm">{isLoading ? 'Reading saved vouchers from local storage.' : 'Fill the form above to record your first ' + activeTabInfo.label.toLowerCase() + '.'}</p>
                  </div>
                </EmptyTableState>
              ) : currentList.map(v => (
                <tr key={v.id} className="border-b border-border hover:bg-muted/50 transition-colors">
                  <td className="table-cell pl-5 text-muted-foreground font-mono whitespace-nowrap text-sm">{formatDate(v.date)}</td>
                  <td className="table-cell font-semibold text-foreground">{v.party}</td>
                  <td className={`table-cell text-right font-mono font-bold ${c.text}`}>{formatCurrency(safeNum(v.amount))}</td>
                  <td className="table-cell text-muted-foreground text-sm">{v.mode || '—'}</td>
                  <td className="table-cell text-muted-foreground text-sm font-mono">{v.reference || '—'}</td>
                  <td className="table-cell text-muted-foreground text-sm max-w-[260px] truncate" title={v.notes || ''}>{v.notes || '—'}</td>
                  <td className="table-cell text-center pr-5">
                    <div className="flex justify-center space-x-1.5">
                      <button type="button" onClick={() => editVoucher(v)} title="Edit" className="text-xs uppercase tracking-wider bg-card text-muted-foreground px-3 py-2 min-h-[40px] inline-flex items-center rounded hover:bg-muted font-bold transition-colors border border-border shadow-sm">Edit</button>
                      <button type="button" onClick={() => deleteVoucher(v)} title="Delete" className="text-xs uppercase tracking-wider bg-transparent text-destructive hover:text-destructive/80 font-semibold px-3 py-2 min-h-[40px] inline-flex items-center rounded font-bold transition-colors">Delete</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
            {currentList.length > 0 && (
              <tfoot><tr className="border-t-2 border-border bg-muted">
                <td className="table-cell font-bold text-foreground pl-5" colSpan={2}>TOTAL</td>
                <td className={`table-cell text-right font-mono font-bold ${c.text}`}>{formatCurrency(currentList.reduce((s, v) => s + safeNum(v.amount), 0))}</td>
                <td className="table-cell"></td>
                <td className="table-cell"></td>
                <td className="table-cell"></td>
                <td className="table-cell pr-5"></td>
              </tr></tfoot>
            )}
          </table>
        </div>
      </div>

      <div className="bg-muted border border-border rounded-xl p-4 flex items-start gap-3">
        <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-accent text-muted-foreground shrink-0"><Icons.Shield size={14} /></span>
        <div className="text-xs text-muted-foreground font-medium leading-5">
          <p className="font-bold text-muted-foreground mb-1">Statutory Reference</p>
          <p>Payment Voucher — <strong>Rule 52</strong> of CGST Rules, 2017 (issued by recipient when paying tax under RCM per Section 31(3)(f)).</p>

          <p>Receipt Voucher — <strong>Rule 50</strong> of CGST Rules, 2017 (issued on receipt of advance or supply payment).</p>
          <p>Refund Voucher — <strong>Rule 51</strong> of CGST Rules, 2017 (issued when refunding advance or excess payment).</p>
        </div>
      </div>

    </div>
  );
}

export default React.memo(VouchersPanel);
