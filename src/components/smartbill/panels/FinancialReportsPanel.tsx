'use client';

import React, { useState, useMemo } from 'react';
import { Icons, EmptyState } from '@/components/Common';
import { downloadCsv, csvCell, safeNum, round2, getCachedTotals, fyRange } from '@/utils';
import { generateJournalEntries, buildTrialBalance, GST_ACCOUNTS, type TrialBalanceRow } from '@/utils/accounting';
import type { Company, Expense, Invoice } from '@/types';
import ThemedSelect from '@/components/Common/ThemedSelect';

interface FinancialReportsPanelProps {
  activeCompany: Company;
  showToast: (_msg: string, _type?: string, _opts?: { retryAction?: () => void; retryLabel?: string; persistent?: boolean; undoAction?: () => void; undoLabel?: string }) => void;
  expenses?: Expense[];
}

type BsSection = 'asset' | 'liability' | 'equity' | 'income' | 'expense';
const ACCOUNT_TYPE_BY_NAME: Record<string, BsSection> = (() => {
  const map: Record<string, BsSection> = {};
  Object.values(GST_ACCOUNTS).forEach(a => {
    map[a.name.toLowerCase()] = a.type as BsSection;
  });
  map['output cgst'] = 'liability';
  map['output sgst'] = 'liability';
  map['output igst'] = 'liability';
  map['output cess'] = 'liability';
  map['input cgst'] = 'asset';
  map['input sgst'] = 'asset';
  map['input igst'] = 'asset';
  map['gst payable'] = 'liability';
  map['sales'] = 'income';
  map['purchases'] = 'expense';
  map['bank'] = 'asset';
  map['cash'] = 'asset';
  map['round-off'] = 'income';
  map['suspense'] = 'asset';
  map['party'] = 'asset';
  map['party (sundry)'] = 'asset';
  map['retained earnings'] = 'equity';
  return map;
})();

function classifyAccount(name: string): BsSection {
  const key = (name || '').toLowerCase().trim();
  if (ACCOUNT_TYPE_BY_NAME[key]) return ACCOUNT_TYPE_BY_NAME[key];
  if (key.includes('payable') || key.includes('gst') || key.includes('tax') || key.includes('loan') || key.includes('creditor')) return 'liability';
  if (key.includes('capital') || key.includes('equity') || key.includes('reserve') || key.includes('retained')) return 'equity';
  if (key.includes('bank') || key.includes('cash') || key.includes('debtor') || key.includes('receivable') || key.includes('party') || key.includes('sundry') || key.includes('asset') || key.includes('inventory') || key.includes('stock') || key.includes('input')) return 'asset';
  if (key.includes('sales') || key.includes('revenue') || key.includes('income') || key.includes('round')) return 'income';
  if (key.includes('purchase') || key.includes('expense') || key.includes('cost')) return 'expense';
  return 'asset';
}

const FIXED_ASSET_ACCOUNT_PATTERN = /fixed asset|furniture|equipment|machinery|vehicle|building|land/i;
const LOAN_ACCOUNT_PATTERN = /loan|borrowing/i;
function computeCashFlowInvestFin(
  journalEntries: readonly import('@/utils/accounting').JournalEntry[],
  periodStart: string,
  asOfDate: string,
): { netCashFromInv: number; netCashFromFin: number } {
  const inPeriod = (date: string): boolean =>
    (!periodStart || !date || date >= periodStart) && (!asOfDate || !date || date <= asOfDate);
  const netDebitMovementFor = (pattern: RegExp): number =>
    round2(journalEntries.reduce((sum, e) => {
      if (!inPeriod(e.date)) return sum;
      let m = 0;
      e.debit.forEach(d => { if (pattern.test(d.account)) m += round2(d.amount); });
      e.credit.forEach(c => { if (pattern.test(c.account)) m -= round2(c.amount); });
      return sum + round2(m);
    }, 0));
  const fixedAssetMovement = netDebitMovementFor(FIXED_ASSET_ACCOUNT_PATTERN);
  const loanMovement = netDebitMovementFor(LOAN_ACCOUNT_PATTERN);
  return { netCashFromInv: round2(-fixedAssetMovement), netCashFromFin: round2(-loanMovement) };
}

export function FinancialReportsPanel({ activeCompany, showToast, expenses: expensesProp }: FinancialReportsPanelProps) {
  const [tab, setTab] = useState<'balance-sheet' | 'cash-flow' | 'ratios'>('balance-sheet');
  const [asOfFY, setAsOfFY] = useState('');
  const [asOfMonth, setAsOfMonth] = useState('');

  const fyOptions = useMemo(() => {
    const set = new Set<string>();
    (activeCompany?.ledger || []).forEach(inv => {
      if (!inv.date) return;
      const parts = inv.date.split('-');
      const y = parseInt(parts[0], 10); const m = (parseInt(parts[1], 10) || 1) - 1;
      if (isNaN(y) || isNaN(m)) return;
      const fy = m >= 3 ? `${y}-${String(y + 1).slice(-2).padStart(2, '0')}` : `${y - 1}-${String(y).slice(-2).padStart(2, '0')}`;
      set.add(fy);
    });
    return Array.from(set).sort();
  }, [activeCompany]);
  const asOfDate = useMemo(() => {
    if (asOfMonth) {
      const [yr, mo] = asOfMonth.split('-').map(Number);
      if (yr && mo) {
        const lastDay = new Date(yr, mo, 0).getDate();
        return `${asOfMonth}-${String(lastDay).padStart(2, '0')}`;
      }
      return asOfMonth + '-31';
    }
    if (asOfFY) return fyRange(asOfFY)?.[1] || '';
    return '';
  }, [asOfFY, asOfMonth]);
  const periodStart = useMemo(() => {
    if (asOfFY) return fyRange(asOfFY)?.[0] || '';
    return '';
  }, [asOfFY]);

  const expenses = useMemo(() => expensesProp || [], [expensesProp]);

  const journalEntries = useMemo(() => {
    const ledger = (activeCompany?.ledger || []) as Invoice[];
    const slice = ledger.filter(inv => {
      if (!inv.date) return false;
      if (asOfDate && inv.date > asOfDate) return false;
      return true;
    });
    const salesLedger = slice.filter((inv: Invoice) => {
      const t = (inv.transactionType || 'sale') as string;
      return t === 'sale' || t === 'credit_note' || t === 'debit_note';
    });
    const purchaseLedger = slice.filter((inv: Invoice) => {
      const t = (inv.transactionType || 'sale') as string;
      return t === 'purchase' || t === 'purchase_debit_note';
    });
    try {
      return generateJournalEntries(salesLedger, purchaseLedger, []);
    } catch (err) {
      console.error('[FinancialReportsPanel] generateJournalEntries threw:', err);
      return [];
    }
  }, [activeCompany, asOfDate]);

  const trialBalance = useMemo(() => buildTrialBalance(journalEntries), [journalEntries]);

  const balanceSheet = useMemo(() => {
    const assets: Array<{ account: string; balance: number }> = [];
    const liabilities: Array<{ account: string; balance: number }> = [];
    const equity: Array<{ account: string; balance: number }> = [];
    let incomeTotal = 0;
    let expenseTotal = 0;
    trialBalance.forEach((t: TrialBalanceRow) => {
      const cls = classifyAccount(t.account);
      const bal = t.balance;
      if (cls === 'asset') {
        assets.push({ account: t.account, balance: bal });
      } else if (cls === 'liability') {
        liabilities.push({ account: t.account, balance: bal });
      } else if (cls === 'equity') {
        equity.push({ account: t.account, balance: bal });
      } else if (cls === 'income') {
        incomeTotal += bal;
      } else if (cls === 'expense') {
        expenseTotal += bal;
      }
    });
    const totalAssets = round2(assets.reduce((s, a) => s + a.balance, 0));
    const totalLiabilities = round2(Math.abs(liabilities.reduce((s, a) => s + a.balance, 0)));
    const totalEquityRaw = round2(Math.abs(equity.reduce((s, a) => s + a.balance, 0)));
    const retainedEarnings = round2(-(incomeTotal + expenseTotal));
    const totalEquity = round2(totalEquityRaw + retainedEarnings);
    return { assets, liabilities, equity, totalAssets, totalLiabilities, totalEquity, retainedEarnings };
  }, [trialBalance]);

  const ratios = useMemo(() => {
    const currentAssets = balanceSheet.totalAssets;
    const currentLiabilities = balanceSheet.totalLiabilities;
    const periodLedger = (activeCompany?.ledger || []).filter(inv => {
      if (!inv.date) return false;
      if (periodStart && inv.date < periodStart) return false;
      if (asOfDate && inv.date > asOfDate) return false;
      return true;
    });
    const revenue = periodLedger.filter(inv => { const t = inv.transactionType || 'sale'; return t === 'sale'; }).reduce((s, inv) => s + safeNum((inv._totals || getCachedTotals(inv)).grandTotal), 0);
    const cogs = periodLedger.filter(inv => { const t = (inv.transactionType || 'sale') as string; return t === 'purchase' || t === 'purchase_debit_note'; }).reduce((s, inv) => s + safeNum((inv._totals || getCachedTotals(inv)).grandTotal), 0);
    const periodExpenses = expenses.filter(e => {
      if (!e.date) return false;
      if (periodStart && e.date < periodStart) return false;
      if (asOfDate && e.date > asOfDate) return false;
      return true;
    });
    const opEx = periodExpenses.reduce((s, e) => s + safeNum(e.amount), 0);
    const grossProfit = revenue - cogs;
    const netProfit = grossProfit - opEx;
    const inventoryBalance = safeNum((activeCompany as Company & { closingStock?: number }).closingStock);
    const quickAssets = Math.max(0, currentAssets - inventoryBalance);
    return [
      { name: 'Current Ratio', value: currentLiabilities > 0 ? (currentAssets / currentLiabilities).toFixed(2) : '—', ideal: '> 1.5', good: currentLiabilities > 0 ? currentAssets / currentLiabilities > 1.5 : false },
      { name: 'Quick Ratio', value: currentLiabilities > 0 ? (quickAssets / currentLiabilities).toFixed(2) : '—', ideal: '> 1.0', good: currentLiabilities > 0 ? quickAssets / currentLiabilities > 1.0 : false, note: inventoryBalance > 0 ? 'Excludes closing stock (inventory).' : 'No closing-stock tracking — Quick Ratio equals Current Ratio.' },
      { name: 'Debt-to-Equity', value: balanceSheet.totalEquity > 0 ? (balanceSheet.totalLiabilities / balanceSheet.totalEquity).toFixed(2) : '—', ideal: '< 2.0', good: balanceSheet.totalEquity > 0 ? balanceSheet.totalLiabilities / balanceSheet.totalEquity < 2.0 : false },
      { name: 'Gross Margin %', value: revenue > 0 ? ((grossProfit / revenue) * 100).toFixed(1) + '%' : '—', ideal: '> 20%', good: revenue > 0 ? (grossProfit / revenue) * 100 > 20 : false },
      { name: 'Net Profit %', value: revenue > 0 ? ((netProfit / revenue) * 100).toFixed(1) + '%' : '—', ideal: '> 5%', good: revenue > 0 ? (netProfit / revenue) * 100 > 5 : false },
      { name: 'Return on Equity', value: balanceSheet.totalEquity > 0 ? ((netProfit / balanceSheet.totalEquity) * 100).toFixed(1) + '%' : '—', ideal: '> 15%', good: balanceSheet.totalEquity > 0 ? (netProfit / balanceSheet.totalEquity) * 100 > 15 : false },
    ];
  }, [balanceSheet, activeCompany, expenses, periodStart, asOfDate]);

  const formatCurrency = (amt: number) => `₹${Math.abs(amt).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const formatRaw = (amt: number) => amt.toFixed(2);

  const handleExport = () => {
    let rows: string[][] = [];
    if (tab === 'balance-sheet') {
      rows = [['Section', 'Account', 'Amount']];
      balanceSheet.assets.forEach(a => rows.push(['Asset', a.account, formatRaw(a.balance)]));
      balanceSheet.liabilities.forEach(l => rows.push(['Liability', l.account, formatRaw(Math.abs(l.balance))]));
      balanceSheet.equity.forEach(e => rows.push(['Equity', e.account, formatRaw(Math.abs(e.balance))]));
      if (balanceSheet.retainedEarnings > 0) rows.push(['Equity', 'Retained Earnings (period net profit)', formatRaw(balanceSheet.retainedEarnings)]);
      else if (balanceSheet.retainedEarnings < 0) rows.push(['Equity', 'Accumulated Loss (period net loss)', formatRaw(Math.abs(balanceSheet.retainedEarnings))]);
      rows.push(['', 'Total Assets', formatRaw(balanceSheet.totalAssets)]);
      rows.push(['', 'Total Liabilities', formatRaw(balanceSheet.totalLiabilities)]);
      rows.push(['', 'Total Equity', formatRaw(balanceSheet.totalEquity)]);
    } else if (tab === 'ratios') {
      rows = [['Ratio', 'Value', 'Ideal', 'Status']];
      ratios.forEach(r => rows.push([r.name, r.value, r.ideal, r.good ? 'Good' : 'Needs attention']));
    } else if (tab === 'cash-flow') {
      rows = [['Line Item', 'Amount']];
      const bankBalance = trialBalance.find(t => t.account === 'Bank')?.balance || 0;
      const cashBalance = trialBalance.find(t => t.account === 'Cash')?.balance || 0;
      const sales = trialBalance.find(t => t.account === 'Sales')?.balance || 0;
      const purchases = trialBalance.find(t => t.account === 'Purchases')?.balance || 0;
      const partyMovements = trialBalance.find(t => t.account === 'Party (Sundry)')?.balance || 0;
      const { netCashFromInv, netCashFromFin } = computeCashFlowInvestFin(journalEntries, periodStart, asOfDate);
      rows.push(['Net Profit (Sales − Purchases)', formatRaw(sales - purchases)]);
      rows.push(['Changes in Party Balances', formatRaw(partyMovements)]);
      rows.push(['Net Cash from Investing (exact journal movements)', formatRaw(netCashFromInv)]);
      rows.push(['Net Cash from Financing (exact journal movements)', formatRaw(netCashFromFin)]);
      rows.push(['Current Bank Balance', formatRaw(bankBalance)]);
      rows.push(['Current Cash Balance', formatRaw(cashBalance)]);
    }
    downloadCsv(`${tab}.csv`, rows.map(r => r.map(csvCell).join(',')).join('\n').split('\n'));
    showToast('Report exported. CSV uses raw decimals (Excel-ready).');
  };

  if (journalEntries.length === 0) {
    return (
      <div className="space-y-4 animate-fade-in">
        <div className="flex justify-between items-center pb-2 border-b border-border">
          <h2 className="section-title text-lg"><Icons.ChartBar className="mr-3 text-primary" /> Financial Reports</h2>
        </div>
        <EmptyState
          icon={<Icons.ChartBar size={48} />}
          title="No journal entries yet"
          description="Create invoices + record payments to generate journal entries. Financial reports will appear here automatically."
        />
      </div>
    );
  }

  return (
    <div className="space-y-4 animate-fade-in">

      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 pb-2 border-b border-border">
        <h2 className="section-title text-lg"><Icons.ChartBar className="mr-3 text-primary" /> Financial Reports</h2>
        <button type="button" onClick={handleExport} className="btn-secondary text-sm">
          <Icons.FileCsv size={16} className="mr-2" /> Export CSV
        </button>
      </div>

      <div className="card p-4">
        <div className="flex flex-col sm:flex-row sm:items-end gap-3">
          <div className="flex-1">
            <label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="fr-asof-fy">As-of Financial Year</label>
            <ThemedSelect id="fr-asof-fy" value={asOfFY} onChange={e => { setAsOfFY(e.target.value); setAsOfMonth(''); }} className="input-field cursor-pointer text-sm py-2">
              <option value="">All Time (all FYs)</option>
              {fyOptions.map(y => <option key={y} value={y}>FY {y}</option>)}
            </ThemedSelect>
          </div>
          <div className="flex-1">
            <label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="fr-asof-month">As-of Month</label>
            <ThemedSelect id="fr-asof-month" value={asOfMonth} onChange={e => setAsOfMonth(e.target.value)} disabled={!asOfFY} className="input-field cursor-pointer text-sm py-2 disabled:opacity-50">
              <option value="">End of FY (31-Mar)</option>
              {['04','05','06','07','08','09','10','11','12','01','02','03'].map(m => {
                const yr = m >= '04' && m <= '12' ? asOfFY.split('-')[0] : '20' + (asOfFY.split('-')[1] || '');
                return <option key={m} value={`${yr}-${m}`}>{new Date(2000, parseInt(m, 10) - 1, 1).toLocaleString('en-IN', { month: 'long' })}</option>;
              })}
            </ThemedSelect>
          </div>
          <div className="text-right text-xs text-muted-foreground font-semibold uppercase tracking-wider self-end pb-2">
            As of: <span className="text-foreground">{asOfMonth ? asOfDate : asOfFY ? `FY ${asOfFY} (31-Mar)` : 'All Time'}</span>
          </div>
        </div>
      </div>

      <div role="tablist" aria-label="Financial report sections" className="flex gap-1.5 flex-wrap">
        {([
          { id: 'balance-sheet', label: 'Balance Sheet', icon: 'fa-scale-balanced' },
          { id: 'cash-flow', label: 'Cash Flow', icon: 'fa-money-bill-wave' },
          { id: 'ratios', label: 'Ratio Analysis', icon: 'fa-chart-pie' },
        ] as const).map(t => (
          <button key={t.id} type="button" role="tab" id={`fin-tab-${t.id}`} aria-selected={tab === t.id} aria-controls={`fin-panel-${t.id}`} tabIndex={tab === t.id ? 0 : -1} onClick={() => setTab(t.id)}
            onKeyDown={(e) => {
              if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft' && e.key !== 'Home' && e.key !== 'End') return;
              e.preventDefault();
              const tabs = (e.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]')) || [];
              if (tabs.length === 0) return;
              const cur = Array.from(tabs).findIndex(b => b === e.currentTarget);
              let nextIdx: number;
              if (e.key === 'ArrowRight') nextIdx = (cur + 1) % tabs.length;
              else if (e.key === 'ArrowLeft') nextIdx = (cur - 1 + tabs.length) % tabs.length;
              else if (e.key === 'Home') nextIdx = 0;
              else nextIdx = tabs.length - 1;
              const nextId = tabs[nextIdx]?.getAttribute('data-tab-id');
              if (nextId) setTab(nextId as typeof tab);
              tabs[nextIdx]?.focus();
            }}
            data-tab-id={t.id}
            className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all min-h-[40px] ${tab === t.id ? 'btn-primary' : 'text-muted-foreground hover:bg-muted'}`}>
            <i className={`fa-solid ${t.icon} mr-1.5 text-xs`} aria-hidden="true" /> {t.label}
          </button>
        ))}
      </div>

      {tab === 'balance-sheet' && (
        <div id="fin-panel-balance-sheet" role="tabpanel" aria-labelledby="fin-tab-balance-sheet" tabIndex={0} className="grid grid-cols-1 lg:grid-cols-2 gap-6 focus:outline-none">
          <div className="card p-6">
            <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground border-b border-border pb-3 mb-4">Assets</h3>
            <div className="space-y-2">
              {balanceSheet.assets.length === 0 ? <p className="text-sm text-muted-foreground">No asset accounts.</p> :
                balanceSheet.assets.map(a => (
                  <div key={a.account} className="flex justify-between text-sm">
                    <span className="text-foreground">{a.account}</span>
                    <span className="font-mono tabular-nums text-foreground">{formatCurrency(a.balance)}</span>
                  </div>
                ))}
              <div className="flex justify-between font-bold border-t border-border pt-2 mt-2">
                <span className="text-foreground">Total Assets</span>
                <span className="font-mono tabular-nums text-primary">{formatCurrency(balanceSheet.totalAssets)}</span>
              </div>
            </div>
          </div>
          <div className="card p-6">
            <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground border-b border-border pb-3 mb-4">Liabilities & Equity</h3>
            <div className="space-y-2">
              {balanceSheet.liabilities.map(l => (
                <div key={l.account} className="flex justify-between text-sm">
                  <span className="text-foreground">{l.account}</span>
                  <span className="font-mono tabular-nums text-foreground">{formatCurrency(Math.abs(l.balance))}</span>
                </div>
              ))}
              {balanceSheet.equity.map(e => (
                <div key={e.account} className="flex justify-between text-sm">
                  <span className="text-foreground">{e.account}</span>
                  <span className="font-mono tabular-nums text-foreground">{formatCurrency(Math.abs(e.balance))}</span>
                </div>
              ))}
              {balanceSheet.retainedEarnings > 0 && (
                <div className="flex justify-between text-sm">
                  <span className="text-foreground">Retained Earnings (period net profit)</span>
                  <span className="font-mono tabular-nums text-foreground">{formatCurrency(balanceSheet.retainedEarnings)}</span>
                </div>
              )}
              {balanceSheet.retainedEarnings < 0 && (
                <div className="flex justify-between text-sm">
                  <span className="text-foreground">Accumulated Loss (period net loss)</span>
                  <span className="font-mono tabular-nums text-destructive">{formatCurrency(Math.abs(balanceSheet.retainedEarnings))}</span>
                </div>
              )}
              <div className="flex justify-between font-bold border-t border-border pt-2 mt-2">
                <span className="text-foreground">Total L + E</span>
                <span className="font-mono tabular-nums text-primary">{formatCurrency(balanceSheet.totalLiabilities + balanceSheet.totalEquity)}</span>
              </div>
            </div>
          </div>
          <div className="card p-4 lg:col-span-2">
            <div className="flex justify-between items-center">
              <span className="text-sm font-semibold text-muted-foreground">Balanced: Assets = Liabilities + Equity</span>
              <span className={`text-sm font-bold tabular-nums ${Math.abs(balanceSheet.totalAssets - (balanceSheet.totalLiabilities + balanceSheet.totalEquity)) < 0.01 ? 'text-primary' : 'text-destructive'}`}>
                {Math.abs(balanceSheet.totalAssets - (balanceSheet.totalLiabilities + balanceSheet.totalEquity)) < 0.01 ? '✓ Balanced' : `Difference: ${formatCurrency(balanceSheet.totalAssets - balanceSheet.totalLiabilities - balanceSheet.totalEquity)}`}
              </span>
            </div>
          </div>
        </div>
      )}

      {tab === 'cash-flow' && (
        <div id="fin-panel-cash-flow" role="tabpanel" aria-labelledby="fin-tab-cash-flow" tabIndex={0} className="card p-6 focus:outline-none">
          <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground border-b border-border pb-3 mb-4">Cash Flow Statement (Indirect Method)</h3>
          {(() => {
            const bankBalance = trialBalance.find(t => t.account === 'Bank')?.balance || 0;
            const cashBalance = trialBalance.find(t => t.account === 'Cash')?.balance || 0;
            const sales = trialBalance.find(t => t.account === 'Sales')?.balance || 0;
            const purchases = trialBalance.find(t => t.account === 'Purchases')?.balance || 0;
            const netProfit = sales - purchases;
            const partyMovements = trialBalance.find(t => t.account === 'Party (Sundry)')?.balance || 0;
            const netCashFromOps = netProfit + partyMovements;
            const { netCashFromInv, netCashFromFin } = computeCashFlowInvestFin(journalEntries, periodStart, asOfDate);
            const currentCashPosition = bankBalance + cashBalance;
            return (
              <div className="space-y-3">
                <div className="flex justify-between text-sm"><span className="font-semibold text-foreground">Operating Activities</span></div>
                <div className="flex justify-between text-sm pl-4"><span className="text-muted-foreground">Net Profit (Sales − Purchases)</span><span className="font-mono tabular-nums">{formatCurrency(netProfit)}</span></div>
                <div className="flex justify-between text-sm pl-4"><span className="text-muted-foreground">Changes in Party Balances</span><span className="font-mono tabular-nums">{formatCurrency(partyMovements)}</span></div>
                <div className="flex justify-between text-sm font-bold border-t border-border pt-2"><span>Net Cash from Operations</span><span className="font-mono tabular-nums text-primary">{formatCurrency(netCashFromOps)}</span></div>
                <div className="flex justify-between text-sm mt-4"><span className="font-semibold text-foreground">Investing Activities</span><span className="text-xs text-muted-foreground italic ml-2">(exact — journal movements in the period)</span></div>
                <div className="flex justify-between text-sm pl-4"><span className="text-muted-foreground">Asset Purchases (net additions{asOfFY ? `, FY ${asOfFY}` : ', all-time'})</span><span className="font-mono tabular-nums">{formatCurrency(netCashFromInv)}</span></div>
                <div className="flex justify-between text-sm font-bold border-t border-border pt-2"><span>Net Cash from Investing</span><span className="font-mono tabular-nums text-destructive">{formatCurrency(netCashFromInv)}</span></div>
                <div className="flex justify-between text-sm mt-4"><span className="font-semibold text-foreground">Financing Activities</span><span className="text-xs text-muted-foreground italic ml-2">(exact — journal movements in the period)</span></div>
                <div className="flex justify-between text-sm pl-4"><span className="text-muted-foreground">Loan Movements (draws − repayments{asOfFY ? `, FY ${asOfFY}` : ', all-time'})</span><span className="font-mono tabular-nums">{formatCurrency(netCashFromFin)}</span></div>
                <div className="flex justify-between text-sm font-bold border-t border-border pt-2"><span>Net Cash from Financing</span><span className="font-mono tabular-nums text-destructive">{formatCurrency(netCashFromFin)}</span></div>
                <div className="flex justify-between text-lg font-bold border-t-2 border-border pt-3 mt-3"><span>Current Cash Position (Bank + Cash balances)</span><span className="font-mono tabular-nums text-primary">{formatCurrency(currentCashPosition)}</span></div>
                <p className="text-xs text-muted-foreground italic mt-2">Note: Investing/Financing are computed from the exact journal-entry account movements in the selected period{asOfFY ? '' : ' (no FY selected — all recorded transactions)'}. The current bank + cash balance as of the selected date is shown as the closing position, not a period-over-period change.</p>
                {Math.abs(currentCashPosition) < 0.01 && (
                  <p className="text-xs text-muted-foreground italic mt-2">No cash movements recorded yet. Record payments on invoices to populate the cash flow statement.</p>
                )}
              </div>
            );
          })()}
        </div>
      )}

      {tab === 'ratios' && (
        <div id="fin-panel-ratios" role="tabpanel" aria-labelledby="fin-tab-ratios" tabIndex={0} className="stat-grid focus:outline-none">
          {ratios.map(r => (
            <div key={r.name} className="card p-5">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{r.name}</span>
                <span className={`inline-flex items-center justify-center w-5 h-5 rounded-full text-xs ${r.good ? 'bg-primary/10 text-primary' : 'bg-[color-mix(in_oklch,var(--sb-warning)_20%,transparent)] text-[var(--sb-warning-ink)]'}`}>
                  <i className={`fa-solid ${r.good ? 'fa-check' : 'fa-triangle-exclamation'} text-xs`} aria-hidden="true" />
                </span>
              </div>
              <p className="text-2xl font-bold text-foreground tabular-nums">{r.value}</p>
              <p className="text-xs text-muted-foreground mt-1">Ideal: {r.ideal}</p>
              {('note' in r) && r.note && <p className="text-xs text-muted-foreground italic mt-1">{r.note}</p>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
