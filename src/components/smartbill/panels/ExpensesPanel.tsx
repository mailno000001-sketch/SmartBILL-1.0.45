'use client';
import React, { useState, useRef } from 'react';
import { Icons, AutoTextarea, EmptyState, EmptyTableState, DateInput } from '@/components/Common';
import { useFocusTrap } from '@/hooks';
import { formatCurrency, formatDate, safeNum, downloadCsv, csvCell, todayISO } from '@/utils';
import type { Expense } from '@/types';
import ThemedSelect from '@/components/Common/ThemedSelect';

interface ExpenseModalState {
  id: string | null;
  date: string;
  category: string;
  description: string;
  amount: number | string;
  paymentMode: string;
  notes: string;
}

type ExpenseWithNotes = Expense & { notes?: string };

export interface ExpensesPanelProps {
  expenses: Expense[];
  setExpenses: React.Dispatch<React.SetStateAction<Expense[]>>;
  expenseModal: ExpenseModalState | null;
  setExpenseModal: React.Dispatch<React.SetStateAction<ExpenseModalState | null>>;
  openNewExpense: () => void;
  handleSaveExpense: () => void;
  handleDeleteExpense: (_exp: Expense) => void;
  openEditExpense: (_exp: Expense) => void;
}

function ExpensesPanel(props: ExpensesPanelProps) {
  const {
    expenses, expenseModal, setExpenseModal,
    openNewExpense, handleSaveExpense, handleDeleteExpense,
    openEditExpense,
  } = props;

  const [expenseSearch, setExpenseSearch] = useState('');
  const [expenseSort, setExpenseSort] = useState<'date_desc' | 'date_asc' | 'amount_desc' | 'amount_asc' | 'category'>('date_desc');

  const modalRef = useRef<HTMLDivElement>(null);
  useFocusTrap(modalRef, !!expenseModal);

  React.useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (expenseModal) { setExpenseModal(null); e.preventDefault(); }
    };
    document.addEventListener('keydown', handler, true);
    return () => document.removeEventListener('keydown', handler, true);
  }, [expenseModal, setExpenseModal]);

  const renderExpenses = () => {
const now = new Date();
const thisMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
const thisYear = String(now.getFullYear());
const totalThisMonth = expenses.filter(e => (e.date || '').startsWith(thisMonth)).reduce((s, e) => s + safeNum(e.amount), 0);
const totalThisYear = expenses.filter(e => (e.date || '').startsWith(thisYear)).reduce((s, e) => s + safeNum(e.amount), 0);
const expensesThisYear = expenses.filter(e => (e.date || '').startsWith(thisYear));
const categoryTotals: Record<string, number> = {};
expensesThisYear.forEach(e => { const c = e.category || 'Other'; categoryTotals[c] = (categoryTotals[c] || 0) + safeNum(e.amount); });
const topCategories = Object.entries(categoryTotals).sort((a, b) => (b[1] as number) - (a[1] as number)).slice(0, 3);
const q = expenseSearch.trim().toLowerCase();
const filteredExpenses = (() => {
  const out = q ? expenses.filter(e => [e.description, e.category, (e as ExpenseWithNotes).notes].some(v => (v || '').toLowerCase().includes(q))) : expenses;
  const sorted = [...out];
  switch (expenseSort) {
    case 'date_asc': sorted.sort((a, b) => (a.date || '').localeCompare(b.date || '')); break;
    case 'amount_desc': sorted.sort((a, b) => safeNum(b.amount) - safeNum(a.amount)); break;
    case 'amount_asc': sorted.sort((a, b) => safeNum(a.amount) - safeNum(b.amount)); break;
    case 'category': sorted.sort((a, b) => (a.category || '').localeCompare(b.category || '')); break;
    case 'date_desc':
    default: sorted.sort((a, b) => (b.date || '').localeCompare(a.date || '')); break;
  }
  return sorted;
})();
const handleExportExpensesCsv = () => {
  const rows = ['Date,Category,Description,Amount,Payment Mode,Notes'];
  filteredExpenses.forEach(e => {
    rows.push([csvCell(formatDate(e.date)), csvCell(e.category), csvCell(e.description), csvCell(e.amount), csvCell(e.paymentMode), csvCell((e as ExpenseWithNotes).notes || '')].join(','));
  });
  downloadCsv(`expenses_${todayISO()}.csv`, rows);
};
return (
<div className="space-y-4 animate-fade-in">
<div className="flex items-center justify-between pb-2 border-b border-border">
<h2 className="section-title"><Icons.MoneyBill className="mr-3 text-primary" /> Expense Tracker</h2>

<div className="eq-row">
<button type="button" onClick={openNewExpense} className="btn-secondary px-4 py-2 rounded-lg text-sm font-semibold transition-colors flex items-center shadow-sm"><Icons.Plus size={16} className="mr-2" /> Add Expense</button>
<button type="button" onClick={handleExportExpensesCsv} disabled={expenses.length === 0} className="btn-secondary px-4 py-2 rounded-lg text-sm font-semibold transition-colors flex items-center shadow-sm disabled:opacity-50 disabled:cursor-not-allowed" title="Export filtered expenses to CSV"><Icons.FileCsv size={16} className="mr-2" /> Export CSV</button>
</div>
</div>
<p className="text-muted-foreground text-sm font-medium">Record operating expenses (rent, electricity, salaries, etc.). Used by the P&L Statement to compute net profit.</p>

<div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
<div className="card p-5 flex items-center gap-4">
<span className="inline-flex items-center justify-center w-10 h-10 rounded-xl badge-warning shrink-0"><i className="fa-solid fa-calendar-days" aria-hidden="true"></i></span>
<div><span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Total This Month</span><span className="text-lg font-bold text-foreground tabular-nums">{formatCurrency(totalThisMonth)}</span></div>
</div>
<div className="card p-5 flex items-center gap-4">
<span className="inline-flex items-center justify-center w-10 h-10 rounded-xl badge-info shrink-0"><i className="fa-solid fa-calendar" aria-hidden="true"></i></span>
<div><span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Total This Year</span><span className="text-lg font-bold text-foreground tabular-nums">{formatCurrency(totalThisYear)}</span></div>
</div>
<div className="card p-5">
<span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2">Top Categories (this year)</span>
{topCategories.length === 0 ? <span className="text-sm text-muted-foreground font-medium">No expenses recorded yet. Add an expense above to see category breakdown.</span> : (
<div className="space-y-1.5">
{topCategories.map(([cat, amt]) => (
<div key={cat} className="flex items-center justify-between text-xs"><span className="font-semibold text-muted-foreground">{cat}</span><span className="font-mono font-bold text-foreground">{formatCurrency(amt as number)}</span></div>
))}
</div>
)}
</div>
</div>

<div className="card p-0 overflow-hidden">
<div className="p-3 border-b border-border bg-muted/50 flex flex-wrap items-center gap-3">
<input type="text" aria-label="Search expenses" placeholder="Search description, category, notes..." value={expenseSearch} onChange={e => setExpenseSearch(e.target.value)} className="input-field flex-1 min-w-[200px] shadow-none text-sm" />
<label className="text-xs font-bold text-muted-foreground uppercase tracking-wider" htmlFor="expense-sort">Sort by:</label>
<ThemedSelect id="expense-sort" value={expenseSort} onChange={e => setExpenseSort(e.target.value as typeof expenseSort)} className="input-field w-auto cursor-pointer shadow-none text-sm">
<option value="date_desc">Date (newest)</option>
<option value="date_asc">Date (oldest)</option>
<option value="amount_desc">Amount (high→low)</option>
<option value="amount_asc">Amount (low→high)</option>
<option value="category">Category (A→Z)</option>
</ThemedSelect>
</div>
<div className="overflow-x-auto scrollbar-thin">
<table className="sb-col-rules virtualized-table w-full text-left" aria-label="Expenses">
<thead className="bg-muted/50">
<tr>
<th scope="col" className="table-header border-none pl-5">Date</th>
<th scope="col" className="table-header border-none">Category</th>
<th scope="col" className="table-header border-none">Description</th>
<th scope="col" className="table-header text-right border-none">Amount</th>
<th scope="col" className="table-header text-center border-none">Payment Mode</th>
<th scope="col" className="table-header text-center border-none pr-5">Actions</th>
</tr>
</thead>
<tbody>
{filteredExpenses.length === 0 ? (
<EmptyTableState cols={6}>
<EmptyState
  className="!p-0"
  icon={<div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[var(--sb-warning-soft)] to-card flex items-center justify-center mb-4 ring-1 ring-[color-mix(in_oklch,var(--sb-warning)_20%,transparent)]"><Icons.MoneyBill size={26} className="text-[var(--sb-warning-ink)]" /></div>}
  title="No expenses recorded yet"
  description="Track rent, electricity, salaries and other operating costs."
  action={<button type="button" onClick={openNewExpense} className="btn-secondary px-5 py-2 rounded-lg text-sm font-semibold transition-colors flex items-center shadow-sm"><Icons.Plus size={14} className="mr-2" /> Add First Expense</button>}
/>
</EmptyTableState>
) : (
filteredExpenses.map(e => (
<tr key={e.id} className="border-b border-border hover:bg-muted/50 transition-colors">
<td className="table-cell pl-5 text-muted-foreground font-mono whitespace-nowrap text-sm">{formatDate(e.date)}</td>
<td className="table-cell"><span className="px-2 py-1 rounded text-xs font-bold uppercase tracking-wider bg-secondary text-muted-foreground border border-border">{e.category}</span></td>
<td className="table-cell font-semibold text-foreground">{e.description || '—'}{(e as ExpenseWithNotes).notes && <span className="block text-xs text-muted-foreground font-normal mt-0.5">{(e as ExpenseWithNotes).notes}</span>}</td>
<td className="table-cell text-right font-mono font-bold text-foreground">{formatCurrency(e.amount)}</td>
<td className="table-cell text-center text-muted-foreground text-sm">{e.paymentMode}</td>
<td className="table-cell text-center pr-5">
<div className="flex justify-center space-x-1.5">
<button type="button" onClick={() => openEditExpense(e)} title="Edit" className="text-xs uppercase tracking-wider bg-card text-muted-foreground px-3 py-1.5 rounded hover:bg-muted font-bold transition-colors border border-border shadow-sm">Edit</button>
<button type="button" onClick={() => handleDeleteExpense(e)} title="Delete" className="text-xs uppercase tracking-wider bg-transparent text-destructive hover:text-destructive/80 font-semibold px-2 py-1.5 rounded font-bold transition-colors">Delete</button>
</div>
</td>
</tr>
))
)}
</tbody>
</table>
</div>
</div>
</div>
);
  };

  const renderExpenseModal = () => {
if (!expenseModal) return null;
const m = expenseModal;
return (
<div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-[var(--z-modal)] p-4 modal-backdrop animate-fade-in" role="dialog" aria-modal="true" aria-labelledby="expense-modal-title" onClick={() => setExpenseModal(null)}>
<div ref={modalRef} className="bg-card rounded-2xl shadow-xl w-full max-w-lg overflow-hidden max-h-[90vh] flex flex-col" onClick={e => e.stopPropagation()}>
<div className="p-5 border-b border-border flex justify-between items-center bg-muted/50">
<h3 id="expense-modal-title" className="font-bold text-foreground text-lg flex items-center"><Icons.MoneyBill className="mr-2 text-[var(--sb-warning-ink)]" /> {m.id ? 'Edit Expense' : 'Add Expense'}</h3>
<button type="button" onClick={() => setExpenseModal(null)} className="text-muted-foreground hover:text-muted-foreground transition-colors inline-flex items-center justify-center min-w-[44px] min-h-[44px]" aria-label="Close"><Icons.Times size={20} /></button>
</div>
<div className="p-6 space-y-4 overflow-y-auto scrollbar-thin">
<div className="grid grid-cols-2 gap-4">
<div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="expense-date">Date</label><DateInput id="expense-date" max={todayISO()} value={m.date || ''} onChange={(iso) => setExpenseModal(prev => prev ? ({...prev, date: iso}) : prev)} /></div>
<div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="expense-category">Category</label>
<ThemedSelect id="expense-category" value={m.category || 'Rent'} onChange={e => setExpenseModal(prev => prev ? ({...prev, category: e.target.value}) : prev)} className="input-field cursor-pointer">
{['Rent', 'Electricity', 'Salaries', 'Transport', 'Office Supplies', 'Maintenance', 'Professional Fees', 'Other'].map(c => <option key={c} value={c}>{c}</option>)}
</ThemedSelect>
</div>
</div>
<div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="expense-description">Description</label><input id="expense-description" type="text" value={m.description || ''} onChange={e => setExpenseModal(prev => prev ? ({...prev, description: e.target.value}) : prev)} className="input-field" placeholder="What was this expense for?" /></div>
<div className="grid grid-cols-2 gap-4">
<div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="expense-amount">Amount (₹)</label><input id="expense-amount" type="number" min="0" step="0.01" value={m.amount ?? ''} onChange={e => setExpenseModal(prev => prev ? ({...prev, amount: safeNum(e.target.value)}) : prev)} className="input-field text-right font-mono font-semibold" placeholder="0.00" /></div>
<div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="expense-paymentMode">Payment Mode</label>
<ThemedSelect id="expense-paymentMode" value={m.paymentMode || 'Bank'} onChange={e => setExpenseModal(prev => prev ? ({...prev, paymentMode: e.target.value}) : prev)} className="input-field cursor-pointer">
{['Cash', 'Bank', 'UPI', 'Cheque'].map(p => <option key={p} value={p}>{p}</option>)}
</ThemedSelect>
</div>
</div>
<div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="expense-notes">Notes</label><AutoTextarea id="expense-notes" value={m.notes || ''} onChange={e => setExpenseModal(prev => prev ? ({...prev, notes: e.target.value}) : prev)} className="input-field resize-y" placeholder="Optional notes..." /></div>
</div>
<div className="p-4 border-t border-border bg-muted/50 flex space-x-3 justify-end">

<div className="eq-row">
<button type="button" onClick={() => setExpenseModal(null)} className="btn-secondary px-6">Cancel</button>
<button type="button" onClick={handleSaveExpense} className="btn-primary px-6"><Icons.ListCheck size={16} className="mr-2" /> Save Expense</button>
</div>
</div>
</div>
</div>
);
  };

  return (
    <>
      {renderExpenses()}
      {expenseModal && renderExpenseModal()}
    </>
  );
}

export default React.memo(ExpensesPanel);
