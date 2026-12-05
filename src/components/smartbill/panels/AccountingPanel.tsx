'use client';
// trial-balance / GST-ledger render code splits into a separate Webpack chunk
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Icons, SubTabs, EmptyTableState, type SubTabItem } from '@/components/Common';
import {
  formatCurrency,
  formatDate,
  csvCell,
  downloadCsv,
  round2,
  todayISO,
  generateJournalEntries,
  buildTrialBalance,
  buildGstLedger,
  GST_ACCOUNTS,
  fyRange,
  type JournalEntry,
  type TrialBalanceRow,
} from '@/utils';
import type { Company, Invoice } from '@/types';
import ThemedSelect from '@/components/Common/ThemedSelect';

export interface AccountingPanelProps {
  activeCompany: Company;
  showToast: (_msg: string, _type?: string, _opts?: { retryAction?: () => void; retryLabel?: string; persistent?: boolean; undoAction?: () => void; undoLabel?: string }) => void;
}

type AccountingTab = 'journal' | 'trial_balance' | 'gst_ledger';

function AccountingPanel(props: AccountingPanelProps) {
  const { activeCompany, showToast } = props;
  const [activeTab, setActiveTab] = useState<AccountingTab>('journal');
  const [periodFilter, setPeriodFilter] = useState<{ fy: string; month: string }>(() => {
    const n = new Date(); const m = n.getMonth(); const y = n.getFullYear();
    const fy = m >= 3 ? `${y}-${String(y + 1).slice(-2).padStart(2, '0')}` : `${y - 1}-${String(y).slice(-2).padStart(2, '0')}`;
    return { fy, month: '' };
  });
  const fyOptions = useMemo(() => {
    const set = new Set<string>();
    (activeCompany?.ledger || []).forEach(inv => {
      if (!inv.date) return;
      const parts = inv.date.split('-');
      const yy = parseInt(parts[0], 10); const mm = (parseInt(parts[1], 10) || 1) - 1;
      if (isNaN(yy) || isNaN(mm)) return;
      const fy = mm >= 3 ? `${yy}-${String(yy + 1).slice(-2).padStart(2, '0')}` : `${yy - 1}-${String(yy).slice(-2).padStart(2, '0')}`;
      set.add(fy);
    });
    set.add(periodFilter.fy);
    return Array.from(set).sort();
  }, [activeCompany, periodFilter.fy]);
  const inPeriod = useCallback((dateStr: string): boolean => {
    if (!dateStr) return false;
    if (periodFilter.month) {
      if (!dateStr.startsWith(periodFilter.month)) return false;
    } else if (periodFilter.fy) {
      const r = fyRange(periodFilter.fy);
      if (!r) return false;
      if (dateStr < r[0] || dateStr > r[1]) return false;
    }
    return true;
  }, [periodFilter.month, periodFilter.fy]);

  const { entries, trialBalance, gstLedger, suspenseRow } = useMemo(() => {
    const ledger = activeCompany?.ledger || [];
    const periodLedger = ledger.filter(inv => inPeriod(inv.date || ''));
    const salesLedger = periodLedger.filter((inv: Invoice) => {
      const t = (inv.transactionType || 'sale') as string;
      return t === 'sale' || t === 'credit_note' || t === 'debit_note';
    });
    const purchaseLedger = periodLedger.filter((inv: Invoice) => {
      const t = (inv.transactionType || 'sale') as string;
      return t === 'purchase' || t === 'purchase_debit_note';
    });
    const rawGstPayments = ((activeCompany as Company & { gstPayments?: unknown })?.gstPayments || []) as unknown;
    const gstPayments = Array.isArray(rawGstPayments)
      ? rawGstPayments.filter((p): p is { date: string; amount: number } =>
          !!p && typeof p === 'object' &&
          typeof (p as { date?: unknown }).date === 'string' &&
          typeof (p as { amount?: unknown }).amount === 'number')
      : [];
    let j: JournalEntry[] = [];
    let tb: TrialBalanceRow[] = [];
    let gstLedgerBuilt: ReturnType<typeof buildGstLedger> | null = null;
    let suspense: TrialBalanceRow | null = null;
    try {
      j = generateJournalEntries(salesLedger, purchaseLedger, Array.isArray(gstPayments) ? gstPayments : []);
      tb = buildTrialBalance(j);
      gstLedgerBuilt = buildGstLedger(j);
      suspense = tb.find(r => r.account.toLowerCase() === 'suspense') || null;
    } catch (err) {
      console.error('[AccountingPanel] generateJournalEntries threw:', err);
      j = [];
      tb = [];
      gstLedgerBuilt = null;
      suspense = null;
    }
    return {
      entries: j,
      trialBalance: tb,
      gstLedger: gstLedgerBuilt ?? buildGstLedger([]),
      suspenseRow: suspense,
    };

  }, [activeCompany, inPeriod]);

  const journalScrollRef = useRef<HTMLDivElement>(null);
  // eslint-disable-next-line react-hooks/incompatible-library -- advisory only: no React Compiler in this build
  const journalVirtualizer = useVirtualizer({
    count: entries?.length || 0,
    getScrollElement: () => journalScrollRef.current,
    estimateSize: () => 60,
    overscan: 8,
  });

  const trialTotals = useMemo(() => {
    let debit = 0;
    let credit = 0;
    trialBalance.forEach((row: TrialBalanceRow) => {
      if (row.type === 'Debit') debit += row.balance;
      else credit += Math.abs(row.balance);
    });
    return { debit: round2(debit), credit: round2(credit) };
  }, [trialBalance]);

  const gstTotals = useMemo(() => {
    const totalOutput =
      gstLedger.outputCgst + gstLedger.outputSgst + gstLedger.outputIgst;
    const totalInput =
      gstLedger.inputCgst + gstLedger.inputSgst + gstLedger.inputIgst;
    const net = round2(totalOutput - totalInput);
    return {
      totalOutput: round2(totalOutput),
      totalInput: round2(totalInput),
      net,
      isPayable: net > 0,
    };
  }, [gstLedger]);

  const exportJournalCsv = () => {
    if (entries.length === 0) {
      showToast('No journal entries to export.', 'error');
      return;
    }
    const rows: string[][] = [
      ['Date', 'Description', 'Reference', 'Debit Account(s)', 'Debit Amount', 'Credit Account(s)', 'Credit Amount'],
    ];
    entries.forEach((e: JournalEntry) => {
      const debitAccts = e.debit.map(d => `${d.account}`).join('; ');
      const debitAmt = e.debit.reduce((s, d) => s + d.amount, 0).toFixed(2);
      const creditAccts = e.credit.map(c => `${c.account}`).join('; ');
      const creditAmt = e.credit.reduce((s, c) => s + c.amount, 0).toFixed(2);
      rows.push([
        formatDate(e.date),
        e.description,
        e.reference,
        debitAccts,
        debitAmt,
        creditAccts,
        creditAmt,
      ]);
    });
    const csvRows = rows.map(r => r.map(c => csvCell(c)).join(','));
    downloadCsv(`journal_entries_${todayISO()}.csv`, csvRows);
    showToast('Journal entries exported to CSV.');
  };

  const exportTrialBalanceCsv = () => {
    if (trialBalance.length === 0) {
      showToast('No trial balance to export.', 'error');
      return;
    }
    const rows: string[][] = [['Account', 'Type', 'Debit', 'Credit']];
    trialBalance.forEach((row: TrialBalanceRow) => {
      rows.push([
        row.account,
        row.type,
        row.type === 'Debit' ? row.balance.toFixed(2) : '',
        row.type === 'Credit' ? Math.abs(row.balance).toFixed(2) : '',
      ]);
    });
    rows.push([]);
    rows.push(['TOTAL', '', trialTotals.debit.toFixed(2), trialTotals.credit.toFixed(2)]);
    const csvRows = rows.map(r => r.map(c => csvCell(c)).join(','));
    downloadCsv(`trial_balance_${todayISO()}.csv`, csvRows);
    showToast('Trial balance exported to CSV.');
  };

  const exportGstLedgerCsv = () => {
    const rows: string[][] = [
      ['GST Component', 'Output (Payable)', 'Input (ITC)', 'Net'],
      ['CGST', gstLedger.outputCgst.toFixed(2), gstLedger.inputCgst.toFixed(2), gstLedger.netCgst.toFixed(2)],
      ['SGST', gstLedger.outputSgst.toFixed(2), gstLedger.inputSgst.toFixed(2), gstLedger.netSgst.toFixed(2)],
      ['IGST', gstLedger.outputIgst.toFixed(2), gstLedger.inputIgst.toFixed(2), gstLedger.netIgst.toFixed(2)],
      [],
      ['TOTAL', gstTotals.totalOutput.toFixed(2), gstTotals.totalInput.toFixed(2), gstTotals.net.toFixed(2)],
      [],
      ['Status', gstTotals.isPayable ? 'Net Payable' : 'Net Receivable', '', Math.abs(gstTotals.net).toFixed(2)],
    ];
    const csvRows = rows.map(r => r.map(c => csvCell(c)).join(','));
    downloadCsv(`gst_ledger_${todayISO()}.csv`, csvRows);
    showToast('GST ledger exported to CSV.');
  };

  const renderLegs = (legs: { account: string; amount: number }[], kind: 'dr' | 'cr') => (
    <div className="flex flex-col gap-0.5 py-1">
      {legs.map((leg, i) => (
        <div key={`${leg.account}-${i}`} className="flex items-center justify-between gap-3 text-xs">
          <span className="font-medium text-muted-foreground">
            {leg.account}
          </span>
          <span className="font-mono text-foreground">
            <span className="text-xs font-bold uppercase tracking-wider mr-1 text-muted-foreground">{kind === 'dr' ? 'Dr' : 'Cr'}</span>{formatCurrency(leg.amount)}
          </span>
        </div>
      ))}
    </div>
  );

  const subTabs: SubTabItem[] = [
    { id: 'journal', label: 'Journal Entries', icon: <i className="fa-solid fa-book-open text-xs" aria-hidden="true"></i> },
    { id: 'trial_balance', label: 'Trial Balance', icon: <i className="fa-solid fa-scale-balanced text-xs" aria-hidden="true"></i> },
    { id: 'gst_ledger', label: 'GST Ledger', icon: <i className="fa-solid fa-shield-halved text-xs" aria-hidden="true"></i> },
  ];

  return (
    <div className="space-y-4 animate-fade-in">
      <h1 className="sr-only">Accounting</h1>
      <div className="flex items-center justify-between pb-2 border-b border-border">
        <h2 className="section-title">
          <Icons.BookOpen className="mr-3 text-primary" /> Accounting
        </h2>
        {activeTab === 'journal' && (
          <button type="button" onClick={exportJournalCsv} disabled={entries.length === 0} className="btn-primary text-sm py-2 px-4 disabled:opacity-50 disabled:cursor-not-allowed">
            <Icons.FileCsv size={16} className="mr-2" /> Export CSV
          </button>
        )}
        {activeTab === 'trial_balance' && (
          <button type="button" onClick={exportTrialBalanceCsv} disabled={trialBalance.length === 0} className="btn-primary text-sm py-2 px-4 disabled:opacity-50 disabled:cursor-not-allowed">
            <Icons.FileCsv size={16} className="mr-2" /> Export CSV
          </button>
        )}
        {activeTab === 'gst_ledger' && (
          <button type="button" onClick={exportGstLedgerCsv} className="btn-primary text-sm py-2 px-4">
            <Icons.FileCsv size={16} className="mr-2" /> Export CSV
          </button>
        )}
      </div>
      <p className="text-muted-foreground text-sm font-medium">
        Double-entry accounting view of all sales + purchase invoices. Journal entries follow GST
        accounting norms ({Object.values(GST_ACCOUNTS).map(a => a.name).slice(0, 4).join(', ')}, …).
      </p>

      <div className="card p-4">
        <div className="flex flex-col sm:flex-row sm:items-end gap-3">
          <div className="flex-1">
            <label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="accounting-fy">Financial Year</label>
            <ThemedSelect id="accounting-fy" value={periodFilter.fy} onChange={e => setPeriodFilter(prev => ({ ...prev, fy: e.target.value, month: '' }))} className="input-field cursor-pointer text-sm py-2">
              <option value="">All Time (all FYs)</option>
              {fyOptions.map(y => <option key={y} value={y}>FY {y}</option>)}
            </ThemedSelect>
          </div>
          <div className="flex-1">
            <label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="accounting-month">Month</label>
            <ThemedSelect id="accounting-month" value={periodFilter.month} onChange={e => setPeriodFilter(prev => ({ ...prev, month: e.target.value }))} disabled={!periodFilter.fy} className="input-field cursor-pointer text-sm py-2 disabled:opacity-50">
              <option value="">All Months in FY</option>
              {['04','05','06','07','08','09','10','11','12','01','02','03'].map(m => {
                const fyYears = periodFilter.fy.split('-');
                const yr = m <= '03' ? '20' + (fyYears[1] || '') : fyYears[0];
                return <option key={m} value={`${yr}-${m}`}>{new Date(2000, parseInt(m, 10) - 1, 1).toLocaleString('en-IN', { month: 'long' })}</option>;
              })}
            </ThemedSelect>
          </div>
          <div className="text-right text-xs text-muted-foreground font-semibold uppercase tracking-wider self-end pb-2">
            Period: <span className="text-foreground">{periodFilter.month ? `${periodFilter.month}` : periodFilter.fy ? `FY ${periodFilter.fy}` : 'All Time'}</span>
          </div>
        </div>
      </div>

      <SubTabs
        tabs={subTabs}
        activeTab={activeTab}
        onChange={(id) => setActiveTab(id as AccountingTab)}
        ariaLabel="Accounting view"
      >

        {activeTab === 'journal' && (
        <div className="card p-0 overflow-hidden">
          <div className="p-4 border-b border-border bg-card flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-foreground">Journal Entries</h3>
              <p className="text-xs text-muted-foreground font-medium mt-0.5">
                {entries.length} entr{entries.length === 1 ? 'y' : 'ies'} generated from sales + purchase ledgers.
              </p>
            </div>
            <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg badge-success shrink-0">
              <Icons.BookOpen size={16} />
            </span>
          </div>
          <div ref={journalScrollRef} className="overflow-auto scrollbar-thin max-h-[60vh]">

            <table className="sb-col-rules w-full text-left" aria-label="Journal entries" aria-rowcount={(entries?.length || 0) + 1} aria-colcount={5}><caption className="sr-only">Journal entries — double-entry legs (debit + credit) generated from {entries?.length || 0} sales + purchase invoices for the selected period.</caption>
              <thead className="bg-muted sticky top-0 z-[var(--z-sticky)]">
                <tr>
                  <th scope="col" className="table-header border-none pl-5">Date</th>
                  <th scope="col" className="table-header border-none">Description</th>
                  <th scope="col" className="table-header border-none">Reference</th>
                  <th scope="col" className="table-header border-none">Debit (Dr)</th>
                  <th scope="col" className="table-header border-none pr-5">Credit (Cr)</th>
                </tr>
              </thead>
              <tbody>

                {entries.length === 0 ? (
                  <EmptyTableState cols={5}>
                    <div className="flex flex-col items-center">
                      <div className="w-16 h-16 rounded-2xl bg-muted flex items-center justify-center mb-4 ring-1 ring-border">
                        <Icons.BookOpen size={26} className="text-muted-foreground" />
                      </div>
                      <p className="text-base font-bold text-muted-foreground mb-1">No journal entries yet</p>
                      <p className="text-sm text-muted-foreground font-medium max-w-sm">
                        Save a sales or purchase invoice — its double-entry legs will appear here automatically.
                      </p>
                    </div>
                  </EmptyTableState>
                ) : (
                  <>
                  {journalVirtualizer.getVirtualItems()[0]?.start > 0 && (
                    <tr aria-hidden="true" style={{ background: 'transparent', height: journalVirtualizer.getVirtualItems()[0].start }}><td colSpan={5} style={{ height: journalVirtualizer.getVirtualItems()[0].start, padding: 0, border: 0, background: 'transparent' }} /></tr>
                  )}
                  {journalVirtualizer.getVirtualItems().map((virtualRow) => {
                    const e = entries[virtualRow.index];
                    return (
                      <tr key={e.id} aria-rowindex={virtualRow.index + 2} className="border-b border-border hover:bg-muted/50 transition-colors align-top" style={{ height: `${virtualRow.size}px` }}>
                        <td className="table-cell pl-5 text-muted-foreground font-mono whitespace-nowrap text-sm">{formatDate(e.date)}</td>
                        <td className="table-cell text-muted-foreground font-medium text-sm">{e.description}</td>
                        <td className="table-cell text-muted-foreground font-mono text-xs">{e.reference || '—'}</td>
                        <td className="table-cell">{renderLegs(e.debit, 'dr')}</td>
                        <td className="table-cell pr-5">{renderLegs(e.credit, 'cr')}</td>
                      </tr>
                    );
                  })
                  }
                  {(() => { const vi = journalVirtualizer.getVirtualItems(); const pad = vi.length ? journalVirtualizer.getTotalSize() - vi[vi.length - 1].end : 0; return pad > 0 ? (<tr aria-hidden="true" style={{ background: 'transparent', height: pad }}><td colSpan={5} style={{ height: pad, padding: 0, border: 0, background: 'transparent' }} /></tr>) : null; })()}
                  </>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

        {activeTab === 'trial_balance' && (
        <div className="card p-0 overflow-hidden">
          <div className="p-4 border-b border-border bg-card flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-foreground">Trial Balance</h3>
              <p className="text-xs text-muted-foreground font-medium mt-0.5">
                Aggregated account balances across all journal entries. Debit and Credit totals must match.
              </p>
            </div>
            <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg badge-info shrink-0">
              <i className="fa-solid fa-scale-balanced text-sm" aria-hidden="true"></i>
            </span>
          </div>
          <div className="overflow-x-auto scrollbar-thin max-h-[60vh]">
            <table className="sb-col-rules w-full text-left" aria-label="Trial balance"><caption className="sr-only">Trial balance — aggregated account balances across {entries?.length || 0} journal entries for the selected period. Debit and Credit totals must match.</caption>
              <thead className="bg-muted sticky top-0 z-[var(--z-sticky)]">
                <tr>
                  <th scope="col" className="table-header border-none pl-5">Account</th>
                  <th scope="col" className="table-header border-none">Type</th>
                  <th scope="col" className="table-header border-none text-right">Debit</th>
                  <th scope="col" className="table-header border-none pr-5 text-right">Credit</th>
                </tr>
              </thead>
              <tbody>
                {trialBalance.length === 0 ? (
                  <EmptyTableState cols={4}>
                    <div className="flex flex-col items-center">
                      <div className="w-16 h-16 rounded-2xl bg-muted flex items-center justify-center mb-4 ring-1 ring-border">
                        <i className="fa-solid fa-scale-balanced text-muted-foreground text-xl" aria-hidden="true"></i>
                      </div>
                      <p className="text-base font-bold text-muted-foreground mb-1">No balances to show</p>
                      <p className="text-sm text-muted-foreground font-medium max-w-sm">
                        Save an invoice — its account legs will aggregate here.
                      </p>
                    </div>
                  </EmptyTableState>
                ) : (
                  trialBalance.map((row: TrialBalanceRow) => (
                    <tr key={row.account} className="border-b border-border hover:bg-muted/50 transition-colors">
                      <td className="table-cell pl-5 text-muted-foreground font-medium text-sm">{row.account}</td>
                      <td className="table-cell">
                        <span className={`px-2 py-1 rounded text-xs font-bold uppercase tracking-wider border ${
                          row.type === 'Debit'
                            ? 'badge-success border-primary/20'
                            : 'badge-info border-[color-mix(in_oklch,var(--sb-info)_20%,transparent)]'
                        }`}>
                          {row.type}
                        </span>
                      </td>
                      <td className="table-cell text-right font-mono text-sm text-primary">
                        {row.type === 'Debit' ? formatCurrency(row.balance) : '—'}
                      </td>
                      <td className="table-cell pr-5 text-right font-mono text-sm text-[var(--sb-info-ink)]">
                        {row.type === 'Credit' ? formatCurrency(Math.abs(row.balance)) : '—'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {trialBalance.length > 0 && (
                <tfoot>
                  <tr className="bg-secondary font-bold text-foreground">
                    <td className="table-cell pl-5 text-sm" colSpan={2}>TOTAL</td>
                    <td className="table-cell text-right font-mono text-sm text-primary">{formatCurrency(trialTotals.debit)}</td>
                    <td className="table-cell pr-5 text-right font-mono text-sm text-[var(--sb-info-ink)]">{formatCurrency(trialTotals.credit)}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
          {trialBalance.length > 0 && (
            <div className={`px-4 py-3 text-xs font-semibold flex items-center gap-2 border-t ${
              Math.abs(trialTotals.debit - trialTotals.credit) < 0.01
                ? 'badge-success-strong border-primary/20'
                : 'badge-warning-strong border-[color-mix(in_oklch,var(--sb-warning)_20%,transparent)]'
            }`}>
              <i className={`fa-solid ${Math.abs(trialTotals.debit - trialTotals.credit) < 0.01 ? 'fa-circle-check' : 'fa-triangle-exclamation'}`} aria-hidden="true"></i>
              {Math.abs(trialTotals.debit - trialTotals.credit) < 0.01
                ? `Books are balanced — Debit and Credit totals match.`
                : `Books are out of balance by ${formatCurrency(Math.abs(trialTotals.debit - trialTotals.credit))}.`}
            </div>
          )}

          {suspenseRow && Math.abs(suspenseRow.balance) > 0.01 && (
            <div className="px-4 py-3 text-xs font-semibold flex items-center gap-2 border-t badge-warning-strong border-[color-mix(in_oklch,var(--sb-warning)_20%,transparent)]">
              <i className="fa-solid fa-triangle-exclamation" aria-hidden="true"></i>
              Suspense account has a non-zero balance of {formatCurrency(Math.abs(suspenseRow.balance))} — investigate the imbalance (rounding diff or journal-entry bug pushed to Suspense).
            </div>
          )}
        </div>
      )}

        {activeTab === 'gst_ledger' && (
        <div className="space-y-4">

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="relative overflow-hidden bg-card p-5 rounded-2xl border border-border shadow-sm">
              <div className="flex items-start justify-between mb-3">
                <span className="text-muted-foreground text-xs font-bold uppercase tracking-wider">Output GST (Payable)</span>
                <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg btn-danger shadow-sm">
                  <i className="fa-solid fa-arrow-up text-xs" aria-hidden="true"></i>
                </span>
              </div>
              <span className="text-2xl font-extrabold text-foreground tracking-tight leading-none tabular-nums">{formatCurrency(gstTotals.totalOutput)}</span>
              <span className="text-xs text-muted-foreground mt-2 font-medium">Collected from sales</span>
            </div>
            <div className="relative overflow-hidden bg-card p-5 rounded-2xl border border-border shadow-sm">
              <div className="flex items-start justify-between mb-3">
                <span className="text-muted-foreground text-xs font-bold uppercase tracking-wider">Input GST (ITC)</span>
                <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg btn-primary shadow-sm">
                  <i className="fa-solid fa-arrow-down text-xs" aria-hidden="true"></i>
                </span>
              </div>
              <span className="text-2xl font-extrabold text-foreground tracking-tight leading-none tabular-nums">{formatCurrency(gstTotals.totalInput)}</span>
              <span className="text-xs text-muted-foreground mt-2 font-medium">Paid on purchases</span>
            </div>
            <div className={`relative overflow-hidden p-5 rounded-2xl border shadow-sm ${
              gstTotals.isPayable
                ? 'bg-card border-[color-mix(in_oklch,var(--sb-warning)_20%,transparent)]'
                : 'bg-card border-primary/20'
            }`}>
              <div className="flex items-start justify-between mb-3">
                <span className="text-muted-foreground text-xs font-bold uppercase tracking-wider">
                  {gstTotals.isPayable ? 'Net Payable' : 'Net Receivable'}
                </span>
                <span className={`inline-flex items-center justify-center w-8 h-8 rounded-lg text-primary-foreground shadow-sm ${
                  gstTotals.isPayable ? 'bg-[var(--sb-warning)]' : 'bg-primary'
                }`}>
                  <i className={`fa-solid ${gstTotals.isPayable ? 'fa-money-bill-wave' : 'fa-rotate-left'} text-xs`} aria-hidden="true"></i>
                </span>
              </div>
              <span className={`text-2xl font-extrabold tracking-tight leading-none tabular-nums ${
                gstTotals.isPayable ? 'text-[var(--sb-warning-ink)]' : 'text-primary'
              }`}>{formatCurrency(Math.abs(gstTotals.net))}</span>
              <span className="text-xs text-muted-foreground mt-2 font-medium">Output − Input</span>
            </div>
          </div>

          <div className="card p-0 overflow-hidden">
            <div className="p-4 border-b border-border bg-card flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-foreground">GST Component Breakdown</h3>
                <p className="text-xs text-muted-foreground font-medium mt-0.5">
                  CGST + SGST (intra-state) + IGST (inter-state) — derived from journal entry legs.
                </p>
              </div>
              <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg badge-success shrink-0">
                <Icons.Shield size={16} />
              </span>
            </div>
            <div className="overflow-x-auto scrollbar-thin">
              <table className="sb-col-rules w-full text-left" aria-label="GST component breakdown"><caption className="sr-only">GST component breakdown — CGST + SGST (intra-state) + IGST (inter-state) derived from the journal entry legs for the selected period.</caption>
                <thead className="bg-muted">
                  <tr>
                    <th scope="col" className="table-header border-none pl-5">Component</th>
                    <th scope="col" className="table-header border-none text-right">Output (Payable)</th>
                    <th scope="col" className="table-header border-none text-right">Input (ITC)</th>
                    <th scope="col" className="table-header border-none pr-5 text-right">Net</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    { label: 'CGST', output: gstLedger.outputCgst, input: gstLedger.inputCgst, net: gstLedger.netCgst },
                    { label: 'SGST', output: gstLedger.outputSgst, input: gstLedger.inputSgst, net: gstLedger.netSgst },
                    { label: 'IGST', output: gstLedger.outputIgst, input: gstLedger.inputIgst, net: gstLedger.netIgst },
                  ].map(row => (
                    <tr key={row.label} className="border-b border-border hover:bg-muted/50 transition-colors">
                      <td className="table-cell pl-5 text-muted-foreground font-bold text-sm">{row.label}</td>
                      <td className="table-cell text-right font-mono text-sm text-destructive">{formatCurrency(row.output)}</td>
                      <td className="table-cell text-right font-mono text-sm text-primary">{formatCurrency(row.input)}</td>
                      <td className={`table-cell pr-5 text-right font-mono text-sm font-bold ${row.net >= 0 ? 'text-[var(--sb-warning-ink)]' : 'text-primary'}`}>
                        {formatCurrency(row.net)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-secondary font-bold text-foreground">
                    <td className="table-cell pl-5 text-sm">TOTAL</td>
                    <td className="table-cell text-right font-mono text-sm text-destructive">{formatCurrency(gstTotals.totalOutput)}</td>
                    <td className="table-cell text-right font-mono text-sm text-primary">{formatCurrency(gstTotals.totalInput)}</td>
                    <td className={`table-cell pr-5 text-right font-mono text-sm ${gstTotals.isPayable ? 'text-[var(--sb-warning-ink)]' : 'text-primary'}`}>
                      {formatCurrency(gstTotals.net)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          <div className="card p-6">
            <h4 className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-3">GST Chart of Accounts</h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {Object.values(GST_ACCOUNTS).map((acc: (typeof GST_ACCOUNTS)[keyof typeof GST_ACCOUNTS]) => (
                <div key={acc.code} className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-card border border-border text-xs">
                  <div className="min-w-0">
                    <span className="block font-bold text-muted-foreground truncate">{acc.name}</span>
                    <span className="block text-xs text-muted-foreground font-mono">{acc.code}</span>
                  </div>
                  <span className={`px-1.5 py-0.5 rounded text-xs font-bold uppercase tracking-wider shrink-0 ${
                    acc.type === 'liability'
                      ? 'badge-danger'
                      : acc.type === 'asset'
                      ? 'badge-success'
                      : acc.type === 'income'
                      ? 'badge-info'
                      : 'badge-warning'
                  }`}>
                    {acc.type}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
        )}
      </SubTabs>
    </div>
  );
}

export default React.memo(AccountingPanel);
