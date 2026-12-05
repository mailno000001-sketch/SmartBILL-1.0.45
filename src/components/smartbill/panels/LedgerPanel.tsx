'use client';
// SmartBillApp so the ~219-line render path splits into a separate Webpack
import React, { useRef, useState, useEffect, useCallback } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Icons, Highlight, EmptyState, EmptyTableState, DateInput } from '@/components/Common';
import { useAppShellStore } from '../useAppShellStore';
import {
  formatCurrency,
  formatDate,
  uuid,
  generateNextInvoiceNumber,
  deepClone,
  getCachedTotals,
  getInvoiceTotals,
  safeNum,
  getPaginatedItems,
  getNewInvoice,
  escapeHtml,
  todayISO,
  dateToLocalISO,
  MS_PER_DAY,
  isInvoiceOverdue,
} from '@/utils';
import type { Invoice, Product } from '@/types';
import type {
  LedgerStats,
  RecurringModalState,
  PrintPageCtx,
  LedgerPanelProps,
  LedgerColumnKey,
} from './ledger/LedgerPanel.types';
import {
  COL_WIDTHS_KEY,
  DEFAULT_COL_WIDTHS,
  ALL_LEDGER_COLUMNS,
  LEDGER_COLUMNS_KEY,
} from './ledger/LedgerPanel.constants';
import { ariaSortFor, sortIndicator, toggleColumn } from './ledger/LedgerPanel.helpers';
import LedgerDetailModal from './ledger/LedgerDetailModal';
import { LedgerTableRow } from './ledger/LedgerTableRow';
import { reverseStockMovement } from './editor/useStockMovementOnSave';
import { applyStockMovementForInvoice } from '../editorHandlers';
import ThemedSelect from '@/components/Common/ThemedSelect';

export type {
  LedgerStats,
  RecurringModalState,
  PrintPageCtx,
  LedgerPanelProps,
  LedgerColumnKey,
};

const MemoizedLedgerTableRow = React.memo(LedgerTableRow);

function LedgerPanel(props: LedgerPanelProps) {
  const {
    filteredLedger, filteredLedgerTotal, filteredLedgerBalance,
    selectedInvoiceIds, setSelectedInvoiceIds,
    ledgerFilter, setLedgerFilter,
    ledgerSort, setLedgerSort,
    selectedStatementParty, setSelectedStatementParty,
    ledgerStats, showQuotationsOnly, setShowQuotationsOnly,
    activeCompany, showToast, confirmAction, navigateTo,
    handleExportLedgerToCSV, isExporting, exportBulkToExcel,
    setInvoice, setPreviewMode,
    handleUpdateDispatchStatus,
    setPaymentModal, setRecurringModal,
    updateActiveCompanyFn, logAction,
    openReminderModal, renderSingleInvoicePageMarkup,
    companies, previewMode,
    isDirty, setIsDirty,
  } = props;

const ledgerScrollRef = useRef<HTMLDivElement>(null);

const [colWidths, setColWidths] = useState<number[]>(() => {
  try {
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem(COL_WIDTHS_KEY) : null;
    if (saved) { const parsed = JSON.parse(saved); if (Array.isArray(parsed) && parsed.length === 9) return parsed.map((w: unknown) => typeof w === 'number' ? w : 0); }
  } catch {  }
  return DEFAULT_COL_WIDTHS;
});
const colWidthsRef = useRef(colWidths);
colWidthsRef.current = colWidths;
useEffect(() => {
  try { window.localStorage.setItem(COL_WIDTHS_KEY, JSON.stringify(colWidths)); } catch {  }
}, [colWidths]);
const persistColWidths = () => {
  const cols = ledgerScrollRef.current?.querySelectorAll('colgroup col');
  if (!cols || cols.length !== 9) return;
  const newWidths = Array.from(cols).map(c => {
    const w = (c as HTMLElement).style.width || (c as HTMLElement).getAttribute('width') || '';
    const px = parseInt(w, 10);
    return isNaN(px) ? 0 : px;
  });
  setColWidths(newWidths);
};

// eslint-disable-next-line react-hooks/incompatible-library -- advisory only: no React Compiler in this build
const ledgerVirtualizer = useVirtualizer({
  count: filteredLedger.length,
  getScrollElement: () => ledgerScrollRef.current,
  estimateSize: () => 60,
  overscan: 10,
  measureElement: (el) => el.getBoundingClientRect().height,
});

const mobileVirtualizer = useVirtualizer({
  count: filteredLedger.length,
  getScrollElement: () => ledgerScrollRef.current,
  estimateSize: () => 160,
  overscan: 5,
  measureElement: (el) => el.getBoundingClientRect().height,
});

const isAllSelected = filteredLedger.length > 0 && filteredLedger.every(inv => selectedInvoiceIds.includes(inv.id));

const currentYear = new Date().getFullYear(); const years = [currentYear - 2, currentYear - 1, currentYear, currentYear + 1, currentYear + 2];
const hasActiveFilters = ledgerFilter.query || ledgerFilter.year || ledgerFilter.month || ledgerFilter.status || ledgerFilter.jumpDate;

const [savedViews, setSavedViews] = useState<Array<{ name: string; filter: typeof ledgerFilter; sort: string; showQuotations: boolean }>>([]);
const [viewName, setViewName] = useState('');
const [showSaveView, setShowSaveView] = useState(false);
useEffect(() => { try { const s = localStorage.getItem('smartbill_saved_views'); if (s) setSavedViews(JSON.parse(s)); } catch {  } }, []);
const saveView = () => { if (!viewName.trim()) return; const next = [...savedViews.filter(v => v.name !== viewName.trim()), { name: viewName.trim(), filter: { ...ledgerFilter }, sort: ledgerSort, showQuotations: showQuotationsOnly }]; setSavedViews(next); try { localStorage.setItem('smartbill_saved_views', JSON.stringify(next)); } catch {  } setViewName(''); setShowSaveView(false); showToast(`View "${viewName.trim()}" saved.`, 'success'); };
const loadView = (name: string) => { const v = savedViews.find(v => v.name === name); if (!v) return; setLedgerFilter({ ...v.filter }); setLedgerSort(v.sort); setShowQuotationsOnly(v.showQuotations); showToast(`View "${name}" loaded.`, 'info'); };

const [hiddenColumns, setHiddenColumns] = useState<Set<LedgerColumnKey>>(() => {
  try {
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem(LEDGER_COLUMNS_KEY) : null;
    if (saved) { const arr = JSON.parse(saved); if (Array.isArray(arr)) return new Set(arr as LedgerColumnKey[]); }
  } catch {  }
  return new Set();
});
useEffect(() => { try { window.localStorage.setItem(LEDGER_COLUMNS_KEY, JSON.stringify(Array.from(hiddenColumns))); } catch {  } }, [hiddenColumns]);
const [showColumnsDropdown, setShowColumnsDropdown] = useState(false);
const columnsMenuRef = useRef<HTMLDivElement>(null);
useEffect(() => {
  if (!showColumnsDropdown) return;
  const onMouseDown = (e: MouseEvent) => {
    if (columnsMenuRef.current && !columnsMenuRef.current.contains(e.target as Node)) {
      setShowColumnsDropdown(false);
    }
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') setShowColumnsDropdown(false);
  };
  document.addEventListener('mousedown', onMouseDown);
  document.addEventListener('keydown', onKey);
  return () => {
    document.removeEventListener('mousedown', onMouseDown);
    document.removeEventListener('keydown', onKey);
  };
}, [showColumnsDropdown]);

const toggleSort = useCallback((col: 'date' | 'invNo' | 'total' | 'balance') => {
  const map: Record<string, string> = { date: 'date', invNo: 'bill', total: 'total', balance: 'balance' };
  const prefix = map[col];
  setLedgerSort(prev => {
    if (prev === `${prefix}_desc`) return `${prefix}_asc`;
    if (prev === `${prefix}_asc`) return `${prefix}_desc`;
    return `${prefix}_desc`;
  });
}, [setLedgerSort]);

const [moreMenuRowId, setMoreMenuRowId] = useState<string | null>(null);

const [detailModalInv, setDetailModalInv] = useState<Invoice | null>(null);
const openDetailModal = useCallback((inv: Invoice) => setDetailModalInv(inv), []);
const closeDetailModal = useCallback(() => setDetailModalInv(null), []);

const handleRowToggleSelect = useCallback((id: string) => setSelectedInvoiceIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]), [setSelectedInvoiceIds]);
const handleRowPreview = useCallback((inv: Invoice) => {
  const t = inv._totals || getCachedTotals(inv);
  useAppShellStore.getState().recordOpened({ id: inv.id, invoiceNumber: inv.invoiceNumber || 'Draft', buyerName: inv.buyerName || '—', date: inv.date || '', grandTotal: t.grandTotal, status: t.status, openedAt: Date.now(), openCount: 0 });
  const doPreview = () => { setInvoice(inv); setIsDirty?.(false); setPreviewMode('single'); navigateTo('preview', { force: true }); };
  if (isDirty) confirmAction('Open this invoice in preview? Unsaved changes to the current invoice will be lost.', doPreview);
  else doPreview();
}, [isDirty, setInvoice, setIsDirty, setPreviewMode, navigateTo, confirmAction]);
const handleRowPayment = useCallback((inv: Invoice) => setPaymentModal({ ...inv, amountPaid: 0, prevAmountPaid: inv.amountPaid ?? 0 }), [setPaymentModal]);
const handleRowEdit = useCallback((inv: Invoice) => {
  const doEdit = () => { setInvoice(inv); setIsDirty?.(false); setPreviewMode('single'); navigateTo('edit', { force: true }); showToast('Invoice loaded into editor'); };
  if (isDirty) confirmAction('Load this invoice into the editor? Unsaved changes to the current invoice will be lost.', doEdit);
  else doEdit();
}, [isDirty, setInvoice, setIsDirty, setPreviewMode, navigateTo, showToast, confirmAction]);
const handleRowDelete = useCallback((inv: Invoice) => {
  confirmAction(`Delete ${inv.invoiceNumber || "this invoice"} permanently?`, () => {
    try {
      reverseStockMovement(inv, activeCompany, updateActiveCompanyFn, showToast);
    } catch (reversalErr) {
      console.error('[handleRowDelete] stock reversal failed — aborting delete:', reversalErr instanceof Error ? reversalErr.message : String(reversalErr));
      showToast('Could not reverse stock movement for this invoice. Delete aborted.', 'error');
      return;
    }
    const invId = inv.id; const deletedInvoice = deepClone(inv); delete deletedInvoice._totals;
    updateActiveCompanyFn(cur => ({ ledger: (cur.ledger || []).filter(i => i.id !== invId) }));
    setSelectedInvoiceIds(prev => prev.filter(x => x !== inv.id));
    logAction('DELETE', 'Invoice', inv.id, inv.invoiceNumber, 'Invoice deleted (stock reversed)');
    showToast(`Invoice ${inv.invoiceNumber || 'Draft'} deleted.`, 'success', { undoLabel: 'Undo', undoAction: () => {
      try {
        applyStockMovementForInvoice(deletedInvoice, (activeCompany.products || []) as Product[], updateActiveCompanyFn as unknown as (_fn: (_cur: { products: Product[] }) => Partial<{ products: Product[] }> | null) => void, showToast);
      } catch (e) { console.error('[LedgerPanel] undo stock re-application failed:', e instanceof Error ? e.message : String(e)); }
      updateActiveCompanyFn(cur => ({ ledger: [deletedInvoice, ...(cur.ledger || [])] })); logAction('UPDATE', 'Invoice', deletedInvoice.id, deletedInvoice.invoiceNumber, 'Invoice restored after delete'); showToast('Invoice restored.', 'success'); } });
  });
}, [showToast, confirmAction, updateActiveCompanyFn, setSelectedInvoiceIds, logAction, activeCompany]);
const handleRowDuplicate = useCallback((inv: Invoice) => {
  const txn = inv.transactionType || 'sale';
  const pref = txn === 'credit_note' ? 'CR-'
    : txn === 'debit_note' ? 'DR-'
    : txn === 'purchase' ? 'PUR-'
    : txn === 'quotation' ? 'QUO-'
    : txn === 'challan' ? 'DC-'
    : 'INV-';
  const doDuplicate = () => { setInvoice({...inv, id: uuid(), invoiceNumber: generateNextInvoiceNumber(activeCompany.ledger, { preferredPrefix: pref }), date: todayISO(), dueDate: '', amountPaid: 0, irn: undefined, ewayBillNo: '', ackNo: undefined, ackDate: undefined, dispatchStatus: 'Not Dispatched'}); setIsDirty?.(false); navigateTo('edit', { force: true }); showToast('Invoice duplicated! IRN and e-Way Bill number cleared for the new copy.'); };
  if (isDirty) confirmAction('Duplicate this invoice into the editor? Unsaved changes to the current invoice will be lost.', doDuplicate);
  else doDuplicate();
}, [isDirty, setInvoice, setIsDirty, navigateTo, showToast, confirmAction, activeCompany]);
const handleRowCreditNote = useCallback((inv: Invoice) => {
  const clonedInv = deepClone(inv) as Invoice & { isPostSupplyDiscount?: boolean; agreementRef?: string; linkedInvoice?: string };
  clonedInv.id = uuid(); clonedInv.transactionType = 'credit_note'; clonedInv.invoiceNumber = generateNextInvoiceNumber(activeCompany.ledger, { preferredPrefix: 'CR-' }); clonedInv.date = todayISO(); clonedInv.dueDate = ''; clonedInv.amountPaid = 0; clonedInv.isPostSupplyDiscount = true; clonedInv.agreementRef = ''; clonedInv.linkedInvoice = inv.invoiceNumber;
  const doCreditNote = () => { setInvoice(clonedInv); setIsDirty?.(false); setPreviewMode('single'); navigateTo('edit', { force: true }); showToast('Post-supply discount credit note created. Recipient must reverse ITC u/s 15(3)(b). Add agreement reference in the editor. (Circular 140/10/2022-GST)'); };
  if (isDirty) confirmAction('Create a credit note in the editor? Unsaved changes to the current invoice will be lost.', doCreditNote);
  else doCreditNote();
}, [isDirty, setInvoice, setIsDirty, setPreviewMode, navigateTo, showToast, confirmAction, activeCompany]);
const handleRowRecurring = useCallback((inv: Invoice) => {
  setRecurringModal({ open: true, invoice: inv, frequency: 'monthly', count: 6, startDate: todayISO() });
}, [setRecurringModal]);
const handleRowReminder = useCallback((inv: Invoice) => openReminderModal(inv), [openReminderModal]);
const handleRowMoreMenuToggle = useCallback((id: string | null) => setMoreMenuRowId(id), [setMoreMenuRowId]);

const handleDetailOpenPreview = useCallback((inv: Invoice) => {
  const doPreview = () => { setInvoice(inv); setIsDirty?.(false); setPreviewMode('single'); navigateTo('preview', { force: true }); };
  if (isDirty) confirmAction('Open this invoice in preview? Unsaved changes to the current invoice will be lost.', doPreview);
  else doPreview();
}, [isDirty, setInvoice, setIsDirty, setPreviewMode, navigateTo, confirmAction]);

const handleBulkDeleteSelected = useCallback(() => {
  confirmAction(
    `Delete ${selectedInvoiceIds.length} selected invoices permanently?`,
    () => {
      const ids = [...selectedInvoiceIds];
      const deletedInvoices = (activeCompany.ledger || [])
        .filter((i) => ids.includes(i.id))
        .map((i) => {
          const c = deepClone(i);
          delete c._totals;
          return c;
        });
      try {
        deletedInvoices.forEach((inv) =>
          reverseStockMovement(inv, activeCompany, updateActiveCompanyFn, showToast),
        );
      } catch (reversalErr) {
        console.error('[bulk delete] stock reversal failed — aborting:', reversalErr);
        showToast('Could not reverse stock for some invoices. Delete aborted.', 'error');
        return;
      }
      updateActiveCompanyFn((cur) => ({
        ledger: (cur.ledger || []).filter((i) => !ids.includes(i.id)),
      }));
      setSelectedInvoiceIds([]);
      showToast(
        `${deletedInvoices.length} invoice${deletedInvoices.length === 1 ? '' : 's'} deleted.`,
        'success',
        {
          undoLabel: 'Undo',
          undoAction: () => {
            try {
              deletedInvoices.forEach((inv) =>
                applyStockMovementForInvoice(inv, (activeCompany.products || []) as Product[], updateActiveCompanyFn as unknown as (_fn: (_cur: { products: Product[] }) => Partial<{ products: Product[] }> | null) => void, showToast),
              );
            } catch (e) {
              console.error('[LedgerPanel] bulk-undo stock re-application failed:', e instanceof Error ? e.message : String(e));
            }
            updateActiveCompanyFn((cur) => ({
              ledger: [...deletedInvoices, ...(cur.ledger || [])],
            }));
            deletedInvoices.forEach((d) =>
              logAction('UPDATE', 'Invoice', d.id, d.invoiceNumber, 'Invoice restored after bulk delete'),
            );
            showToast('Invoices restored.', 'success');
          },
        },
      );
    },
  );
}, [showToast, confirmAction, selectedInvoiceIds, activeCompany, updateActiveCompanyFn, setSelectedInvoiceIds, logAction]);

const handleBulkMarkPaidSelected = useCallback(() => {
  const ids = [...selectedInvoiceIds];
  const prevSnapshot: Record<string, number> = {};
  let alreadyPaidCount = 0;
  const targetIds: string[] = [];
  (activeCompany.ledger || []).forEach((inv) => {
    if (ids.includes(inv.id)) {
      prevSnapshot[inv.id] = inv.amountPaid ?? 0;
      const t = inv._totals || getCachedTotals(inv);
      if (t.balance > 0) targetIds.push(inv.id);
      else alreadyPaidCount++;
    }
  });
  if (targetIds.length === 0) {
    showToast(
      `All ${ids.length} invoice${ids.length === 1 ? '' : 's'} were already fully paid — skipped.`,
      'info',
    );
    setSelectedInvoiceIds([]);
    return;
  }
  const targetSet = new Set(targetIds);
  updateActiveCompanyFn((cur) => ({
    ledger: (cur.ledger || []).map((inv) => {
      if (!targetSet.has(inv.id)) return inv;
      const t = inv._totals || getCachedTotals(inv);
      const updated = { ...inv, amountPaid: t.grandTotal, _rev: safeNum((inv as Invoice & { _rev?: number })._rev) + 1, updatedAt: Date.now() } as Invoice & { _rev?: number; _totals?: typeof inv._totals };
      updated._totals = getInvoiceTotals(updated);
      return updated;
    }),
  }));
  logAction(
    'UPDATE',
    'Invoice',
    'bulk',
    `${targetIds.length} invoices`,
    `Bulk marked as paid (${alreadyPaidCount} already paid — skipped)`,
  );
  showToast(
    `${targetIds.length} invoice${targetIds.length === 1 ? '' : 's'} marked as paid.${alreadyPaidCount > 0 ? ` ${alreadyPaidCount} were already paid — skipped.` : ''}`,
    'success',
    {
      undoLabel: 'Undo',
      undoAction: () => {
        updateActiveCompanyFn((cur) => ({
          ledger: (cur.ledger || []).map((inv) => {
            if (!targetSet.has(inv.id)) return inv;
            const prev = prevSnapshot[inv.id] ?? 0;
            const updated = { ...inv, amountPaid: prev, _rev: safeNum((inv as Invoice & { _rev?: number })._rev) + 1, updatedAt: Date.now() } as Invoice & { _rev?: number; _totals?: typeof inv._totals };
            updated._totals = getInvoiceTotals(updated);
            return updated;
          }),
        }));
        showToast(
          `${targetIds.length} invoice${targetIds.length === 1 ? '' : 's'} payment reverted.`,
          'success',
        );
      },
    },
  );
  setSelectedInvoiceIds([]);
}, [selectedInvoiceIds, activeCompany, updateActiveCompanyFn, showToast, setSelectedInvoiceIds, logAction]);

return (
<>
<div className="space-y-4 animate-fade-in">
<h1 className="sr-only">Sales Register</h1>
<div className="flex items-center justify-between pb-2 border-b border-border"><h2 className="section-title"><Icons.BookOpen className="mr-3 text-primary" /> Sales Register</h2></div>
<div className="card">
<div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-4 gap-3 border-b border-border pb-3">
<div>
<h3 className="text-lg font-bold text-foreground mb-1 flex items-center"><Icons.Receipt className="text-primary mr-2" /> Party Account Ledger</h3>
<p className="text-xs text-muted-foreground font-medium">Compile and print cumulative bills, payments received, and outstanding statement balances.</p>
</div>
<button type="button" onClick={handleExportLedgerToCSV} disabled={isExporting} className="bg-card border border-border text-muted-foreground hover:bg-muted hover:text-primary px-4 py-2 rounded-lg text-sm font-semibold transition-all shadow-sm flex items-center shrink-0 disabled:opacity-70">
{isExporting ? <Icons.Loader size={16} className="mr-2 animate-spin" /> : <Icons.FileCsv className="mr-2" />} Export to CSV
</button>
</div>
<div className="flex flex-col md:flex-row gap-3 items-stretch md:items-end">
<div className="flex-1 w-full relative dropdown-container">
<label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="ledger-searchParty">Search Party</label>
<input id="ledger-searchParty" type="text" aria-label="Search party for statement" value={selectedStatementParty} onChange={(e) => setSelectedStatementParty(e.target.value)} placeholder="Type to filter parties..." className="input-field shadow-none w-full"
onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); const firstOption = document.querySelector('.dropdown-option'); if (firstOption instanceof HTMLElement) firstOption.focus(); } }} />
{selectedStatementParty && ledgerStats.partiesInLedger.filter(p => p.toLowerCase().includes(selectedStatementParty.toLowerCase())).length > 0 && (
<div className="absolute z-[var(--z-dropdown)] left-0 right-0 top-full mt-1 bg-card border border-border rounded-xl shadow-xl max-h-48 overflow-y-auto" role="listbox">

{ledgerStats.partiesInLedger.filter(p => p.toLowerCase().includes(selectedStatementParty.toLowerCase())).map((party) => (
<div key={party} role="option" aria-selected="false" tabIndex={-1} className="dropdown-option p-3 hover:bg-muted cursor-pointer border-b border-border last:border-0 transition-colors focus:bg-secondary outline-none"
onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.click(); } else if (e.key === 'ArrowDown') { e.preventDefault(); const next = e.currentTarget.nextElementSibling; if (next instanceof HTMLElement) next.focus(); } else if (e.key === 'ArrowUp') { e.preventDefault(); const prev = e.currentTarget.previousElementSibling; if (prev instanceof HTMLElement) prev.focus(); } }}
onMouseDown={(e) => { e.preventDefault(); setSelectedStatementParty(party); }}
onClick={() => setSelectedStatementParty(party)}>
<div className="font-bold text-foreground text-sm">{party}</div>
</div>
))}
</div>
)}
</div>
<button type="button" onClick={() => {
  const typed = selectedStatementParty.trim();
  if (!typed) return showToast("Select a party.", "error");
  const realParties = Array.from(new Set<string>([
    ...ledgerStats.partiesInLedger,
    ...(activeCompany.parties || []).map((p) => p.name),
  ]));
  const needle = typed.toLowerCase();
  const exact = realParties.find((p) => p.toLowerCase() === needle);
  if (exact) {
    if (exact !== selectedStatementParty) setSelectedStatementParty(exact);
  } else {
    const partial = realParties.filter((p) => p.toLowerCase().includes(needle));
    if (partial.length === 1) {
      setSelectedStatementParty(partial[0]);
    } else {
      return showToast(
        partial.length === 0
          ? `No party matches "${typed}". Pick one from the list.`
          : `"${typed}" matches ${partial.length} parties — pick one from the list.`,
        "error",
      );
    }
  }
  setPreviewMode('statement'); navigateTo('preview', { force: true });
}} className="btn-primary text-sm flex items-center justify-center shrink-0 w-full md:w-auto"><Icons.FileText className="mr-2" /> Generate Statement</button>
</div>
</div>
<div className="card p-0 overflow-hidden">
{selectedInvoiceIds.length > 0 && (
<div className="m-4 bg-primary/5 border border-primary/20 p-3 rounded-xl flex flex-col md:flex-row justify-between items-center gap-3 animate-fade-in">
<div className="flex items-center space-x-3 text-primary font-semibold text-sm">
<span className="inline-flex items-center justify-center rounded-full h-6 min-w-[24px] px-1 text-xs font-bold bg-primary text-primary-foreground shadow-sm tabular-nums">{selectedInvoiceIds.length}</span>
<span className="tracking-tight">Invoice{selectedInvoiceIds.length > 1 ? 's' : ''} Selected</span>
</div>
<div className="flex items-center gap-3 flex-wrap">
<button type="button" onClick={() => {  setPreviewMode('consolidated'); navigateTo('preview', { force: true }); }} className="bg-card text-primary border border-border font-semibold px-4 py-2 rounded-lg text-xs transition-colors shadow-sm flex items-center hover:bg-primary/10 hover:border-primary/20"><Icons.BookOpen size={12} className="mr-1.5" /> View Combined Statement</button>

<button type="button" onClick={async () => {
const selected = (activeCompany.ledger || []).filter(inv => selectedInvoiceIds.includes(inv.id));
if (selected.length === 0) return showToast('No invoices selected.', 'error');
showToast(`Preparing ${selected.length} invoice${selected.length > 1 ? 's' : ''} for PDF export...`);
const printWin = window.open('', '_blank', 'width=900,height=700');
if (!printWin) { showToast('Pop-up blocked. Please allow pop-ups for SmartBILL.', 'error'); return; }
const { renderToStaticMarkup } = await import('react-dom/server');
const stylesheets = Array.from(document.querySelectorAll('link[rel="stylesheet"], style')).map(el => el.outerHTML).join('\n');
const allHtml = selected.map(inv => {
const t = inv._totals || getCachedTotals(inv);
const pages = getPaginatedItems(inv.items);
return pages.map((pageItems, pageIdx) => renderSingleInvoicePageMarkup(inv, t, pageItems, pageIdx, pages.length, { companies, activeCompany, previewMode })).filter(Boolean).map(el => renderToStaticMarkup(el)).join('\n');
}).join('\n');
const title = selected.length === 1 ? `${escapeHtml(selected[0].invoiceNumber || 'Invoice')} — Print` : `${selected.length} Invoices — Print`;
printWin.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${title}</title>${stylesheets}<style>.a4-page { width: 210mm; max-width: 210mm; min-height: 297mm; margin: 0 auto; background: white; padding: 8mm 10mm; box-sizing: border-box; } body { margin: 0; padding: 0; background: white; } .no-print { display: none; } .a4-page { page-break-after: always; } .a4-page:last-child { page-break-after: auto; } @page { size: A4; margin: 0; }</style></head><body>${allHtml}</body></html>`);
printWin.document.close(); printWin.focus();
let triggered = false;
const trigger = () => { if (triggered) return; triggered = true; try { printWin.print(); } catch(_e) {  } };
try { printWin.onload = trigger; } catch(_e) {  }
setTimeout(trigger, 2500);
}} className="bg-card text-primary border border-border font-semibold px-4 py-2 rounded-lg text-xs transition-colors shadow-sm flex items-center hover:bg-primary/10 hover:border-primary/20" title="Export selected invoices to PDF"><i className="fa-solid fa-file-pdf mr-1.5 text-xs" aria-hidden="true"></i> Export to PDF</button>
<button type="button" onClick={handleBulkDeleteSelected} className="btn-danger text-xs flex items-center disabled:opacity-50 disabled:cursor-not-allowed"><Icons.Trash size={12} className="mr-1.5" /> Delete Selected</button>
<button type="button" onClick={() => setSelectedInvoiceIds([])} className="text-muted-foreground hover:text-muted-foreground text-xs font-semibold px-2 py-2 transition-colors">Clear Selection</button>
</div>
</div>
)}
<div className="flex flex-col lg:flex-row flex-wrap gap-2 px-4 py-3 border-b border-border bg-card">
<div className="flex-1 relative min-w-[200px]">
<span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"><Icons.Search size={16} /></span>
<input type="text" aria-label="Search invoices by party, product, or invoice number" placeholder="Search Party, Product, or Inv No..." value={ledgerFilter.query} onChange={(e) => { setLedgerFilter({ ...ledgerFilter, query: e.target.value }); }} className="input-field h-9 pl-10 shadow-none border-border w-full" />
</div>

<div className="eq-row">
<ThemedSelect value={ledgerSort} aria-label="Sort invoices" onChange={(e) => setLedgerSort(e.target.value)} className="input-field h-9 w-full cursor-pointer shadow-none border-border">

<option value="date_desc">Sort: Date (Newest)</option><option value="date_asc">Sort: Date (Oldest)</option><option value="bill_asc">Sort: Inv No (Asc)</option><option value="bill_desc">Sort: Inv No (Desc)</option><option value="total_asc">Sort: Amount (Low→High)</option><option value="total_desc">Sort: Amount (High→Low)</option><option value="balance_asc">Sort: Balance (Low→High)</option><option value="balance_desc">Sort: Balance (High→Low)</option>
</ThemedSelect>
<ThemedSelect value={ledgerFilter.status} aria-label="Filter by invoice status" onChange={(e) => { setLedgerFilter({ ...ledgerFilter, status: e.target.value }); }} className="input-field h-9 w-full cursor-pointer shadow-none border-border"><option value="">All Statuses</option><option value="Unpaid">Unpaid</option><option value="Partial">Partial</option><option value="Paid">Paid</option><option value="overdue">Overdue</option></ThemedSelect>
<ThemedSelect value={ledgerFilter.year} aria-label="Filter by year" onChange={(e) => { setLedgerFilter({ ...ledgerFilter, year: e.target.value }); }} className="input-field h-9 w-full cursor-pointer shadow-none border-border"><option value="">All Years</option>{years.map(y => <option key={y} value={y}>{y}</option>)}</ThemedSelect>
<ThemedSelect value={ledgerFilter.month} aria-label="Filter by month" onChange={(e) => { setLedgerFilter({ ...ledgerFilter, month: e.target.value }); }} className="input-field h-9 w-full cursor-pointer shadow-none border-border"><option value="">All Months</option>{['01','02','03','04','05','06','07','08','09','10','11','12'].map(m => (<option key={m} value={m}>{new Date(2000, Number(m) - 1, 1).toLocaleString('default', { month: 'short' })}</option>))}</ThemedSelect>
</div>

<DateInput aria-label="Jump to date" value={ledgerFilter.jumpDate || ''} onChange={(iso) => { if (iso) { setLedgerFilter({ ...ledgerFilter, year: iso.substring(0, 4), month: iso.substring(5, 7), jumpDate: iso }); } else { setLedgerFilter({ ...ledgerFilter, jumpDate: '' }); } }} className="h-9 w-[172px] cursor-pointer shadow-none border-border" title="Jump to a specific date" />
{hasActiveFilters && <button type="button" onClick={() => { setLedgerFilter({ query: '', year: '', month: '', status: '', jumpDate: '' }); }} className="btn-secondary h-9 text-destructive hover:bg-destructive/10 hover:border-destructive/30 text-sm px-4 whitespace-nowrap"><Icons.Times size={14} className="mr-1.5" /> Clear</button>}

<div className="eq-row">
  <div className="relative" ref={columnsMenuRef}>
  <button type="button" onClick={() => setShowColumnsDropdown(v => !v)} aria-label="Toggle column visibility" aria-expanded={showColumnsDropdown} aria-controls="ledger-columns-menu" className="btn-secondary h-9 text-sm px-4 whitespace-nowrap flex items-center gap-1.5 w-full"><i className="fa-solid fa-table-columns" aria-hidden="true"></i> Columns <span className="text-xs text-muted-foreground tabular-nums">({ALL_LEDGER_COLUMNS.length - hiddenColumns.size}/{ALL_LEDGER_COLUMNS.length})</span></button>
  {showColumnsDropdown && (
    <div id="ledger-columns-menu" className="absolute right-0 top-full mt-1 z-[var(--z-dropdown)] bg-card border border-border rounded-xl shadow-xl p-2 min-w-[180px]" role="group" aria-label="Column visibility">
      <div className="text-xs font-bold text-muted-foreground uppercase tracking-wider px-2 py-1 mb-1 border-b border-border">Toggle Columns</div>
      {ALL_LEDGER_COLUMNS.map(col => (
        <label key={col.key} className="flex items-center gap-2 px-2 py-1.5 hover:bg-muted rounded cursor-pointer text-sm">
          <input type="checkbox" checked={!hiddenColumns.has(col.key)} onChange={() => setHiddenColumns(prev => toggleColumn(prev, col.key))} className="w-4 h-4 text-primary border-border rounded focus:ring-ring" />
          <span className="text-foreground">{col.label}</span>
        </label>
      ))}
      <div className="flex items-center justify-between gap-2 mt-2 pt-2 border-t border-border">
        <button type="button" onClick={() => setHiddenColumns(new Set())} className="text-xs text-primary hover:text-primary/80 font-semibold px-2 py-1">Show All</button>
        <button type="button" onClick={() => setShowColumnsDropdown(false)} className="text-xs text-muted-foreground hover:text-foreground font-semibold px-2 py-1">Done</button>
      </div>
    </div>
  )}
  </div>

<div className="relative inline-flex items-center">
<Icons.Bookmark size={14} className="absolute left-2.5 text-muted-foreground pointer-events-none" />
<ThemedSelect onChange={(e) => { if (e.target.value) loadView(e.target.value); e.target.value = ''; }} aria-label="Load saved view" disabled={savedViews.length === 0} className="input-field h-9 w-full cursor-pointer shadow-none border-border text-sm pl-8 appearance-none disabled:opacity-50 disabled:cursor-not-allowed" defaultValue="">
<option value="">{savedViews.length === 0 ? 'No saved views' : `Views (${savedViews.length})`}</option>
{savedViews.map(v => <option key={v.name} value={v.name}>{v.name}</option>)}
</ThemedSelect>
</div>
<button type="button" onClick={() => setShowSaveView(!showSaveView)} className="btn-secondary h-9 text-sm px-4 whitespace-nowrap" title="Save current filter + sort + columns combination"><Icons.Bookmark size={14} className="mr-1.5" /> Save View</button>
</div>
{showSaveView && (
<span className="inline-flex items-center gap-1">
<input type="text" aria-label="Saved view name" value={viewName} onChange={(e) => setViewName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') saveView(); if (e.key === 'Escape') setShowSaveView(false); }} placeholder="View name..." className="input-field h-9 text-sm px-3 w-32" autoFocus />
<button type="button" onClick={saveView} className="btn-primary h-9 text-sm px-4">Save</button>
<button type="button" onClick={() => setShowSaveView(false)} aria-label="Cancel save view" className="btn-secondary h-9 text-sm px-3"><Icons.Times size={14} /></button>
</span>
)}
</div>
</div>

{(() => {
const counts = ledgerStats.chipCounts;
const chips = [
{ key: '', label: 'All', count: counts.all, color: 'slate', icon: 'list' },
{ key: 'Paid', label: 'Paid', count: counts.paid, color: 'emerald', icon: 'circle-check' },
{ key: 'Unpaid', label: 'Unpaid', count: counts.unpaid, color: 'rose', icon: 'circle-exclamation' },
{ key: 'Partial', label: 'Partial', count: counts.partial, color: 'amber', icon: 'circle-half-stroke' },
{ key: 'overdue', label: 'Overdue', count: counts.overdue, color: 'red', icon: 'clock-rotate-left' },
];
const colorMap = {
slate: { active: 'bg-primary text-primary-foreground border-primary', idle: 'bg-card text-muted-foreground border-border hover:bg-muted hover:border-primary/40 hover:text-foreground' },
emerald: { active: 'bg-primary text-primary-foreground border-primary', idle: 'bg-card text-muted-foreground border-border hover:bg-primary/5 hover:border-primary/40 hover:text-primary' },
rose: { active: 'bg-destructive text-destructive-foreground border-destructive', idle: 'bg-card text-muted-foreground border-border hover:bg-destructive/5 hover:border-destructive/40 hover:text-destructive' },
amber: { active: 'bg-primary text-primary-foreground border-primary', idle: 'bg-card text-muted-foreground border-border hover:bg-primary/5 hover:border-primary/40 hover:text-primary' },
red: { active: 'bg-destructive text-destructive-foreground border-destructive', idle: 'bg-card text-muted-foreground border-border hover:bg-destructive/5 hover:border-destructive/40 hover:text-destructive' },
};
const activeChip = ledgerFilter.status === 'overdue' ? 'overdue' : ledgerFilter.status;
return (
<div className="flex flex-wrap items-center gap-2 px-4 py-2 bg-card border-b border-border" role="radiogroup" aria-label="Status filter" onKeyDown={(e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); const chips_arr = chips; const currentIdx = chips_arr.findIndex(c => c.key === activeChip); const dir = e.key === 'ArrowRight' ? 1 : -1; const nextIdx = (currentIdx + dir + chips_arr.length) % chips_arr.length; const nextChip = chips_arr[nextIdx]; setLedgerFilter(prev => ({ ...prev, status: nextChip.key })); const buttons = e.currentTarget.querySelectorAll('button[role="radio"]'); (buttons[nextIdx] as HTMLElement)?.focus(); } }}>
<span className="text-xs font-bold text-muted-foreground uppercase tracking-widest mr-1">Quick Filter:</span>
{chips.map(chip => {
const isActive = activeChip === chip.key;
const c = colorMap[chip.color as keyof typeof colorMap];
return (
<button key={chip.key} type="button" role="radio" aria-checked={isActive} tabIndex={isActive ? 0 : -1} onClick={() => { setLedgerFilter(prev => ({ ...prev, status: chip.key })); }} className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border transition-colors ${isActive ? c.active : c.idle}`}>
<i className={`fa-solid fa-${chip.icon} text-xs`} aria-hidden="true"></i>
{chip.label}
<span className={`inline-flex items-center justify-center w-[20px] h-[20px] px-1 rounded-full text-xs font-extrabold leading-none tabular-nums ${isActive ? 'bg-primary-foreground/25' : 'bg-secondary text-muted-foreground'}`}>{chip.count}</span>
</button>
);
})}
</div>
);
})()}

<div aria-live="polite" className="sr-only">
  {hasActiveFilters || ledgerFilter.status
    ? `Showing ${filteredLedger.length} of ${(activeCompany.ledger || []).length} invoices.`
    : ''}
</div>
<div ref={ledgerScrollRef} className="overflow-auto scrollbar-thin bg-card max-h-[70vh]">

<div className="hidden xl:block">

<table className="sb-col-rules ledger-compact virtualized-table w-full text-left hidden xl:table" aria-label="Ledger register" aria-rowcount={filteredLedger.length + 1} aria-colcount={9}>
<caption className="sr-only">Sales Register — {filteredLedger.length} invoice{filteredLedger.length === 1 ? '' : 's'}{hasActiveFilters ? ' (filtered)' : ''}</caption>

<colgroup>
<col style={{ width: colWidths[0] ? `${colWidths[0]}px` : '48px' }} />
<col style={{ width: colWidths[1] ? `${colWidths[1]}px` : '100px' }} />
<col style={{ width: colWidths[2] ? `${colWidths[2]}px` : '120px' }} />
<col style={{ width: colWidths[3] ? `${colWidths[3]}px` : 'auto' }} />
<col style={{ width: colWidths[4] ? `${colWidths[4]}px` : '130px' }} />
<col style={{ width: colWidths[5] ? `${colWidths[5]}px` : '120px' }} />
<col style={{ width: colWidths[6] ? `${colWidths[6]}px` : '100px' }} />
<col style={{ width: colWidths[7] ? `${colWidths[7]}px` : '110px' }} />
<col style={{ width: colWidths[8] ? `${colWidths[8]}px` : '120px' }} />
</colgroup>
<thead className="sticky top-0 bg-card z-[var(--z-sticky)]" onMouseUp={persistColWidths}>
<tr>
<th scope="col" className="table-header text-center w-12 border-none pl-4 resize-x overflow-hidden"><input type="checkbox" aria-label="Select all invoices" checked={isAllSelected} onChange={() => { if (isAllSelected) setSelectedInvoiceIds([]); else setSelectedInvoiceIds(filteredLedger.map(inv => inv.id)); }} className="w-4 h-4 text-primary border-border rounded focus:ring-ring cursor-pointer" /></th>

<th scope="col" tabIndex={0} aria-sort={ariaSortFor(ledgerSort, 'date')} aria-label="Sort by Date" onClick={() => toggleSort('date')} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.currentTarget.click(); } }} className="table-header border-none resize-x overflow-hidden cursor-col-resize cursor-pointer select-none" style={{ display: hiddenColumns.has('date') ? 'none' : undefined }}>Date{sortIndicator(ariaSortFor(ledgerSort, 'date'))}</th>
<th scope="col" tabIndex={0} aria-sort={ariaSortFor(ledgerSort, 'invNo')} aria-label="Sort by Invoice Number" onClick={() => toggleSort('invNo')} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.currentTarget.click(); } }} className="table-header border-none resize-x overflow-hidden cursor-col-resize cursor-pointer select-none" style={{ display: hiddenColumns.has('invNo') ? 'none' : undefined }}>Inv No.{sortIndicator(ariaSortFor(ledgerSort, 'invNo'))}</th>
<th scope="col" className="table-header border-none resize-x overflow-hidden cursor-col-resize" style={{ display: hiddenColumns.has('party') ? 'none' : undefined }}>Party Name</th>
<th scope="col" tabIndex={0} aria-sort={ariaSortFor(ledgerSort, 'total')} aria-label="Sort by Total Amount" onClick={() => toggleSort('total')} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.currentTarget.click(); } }} className="table-header text-right border-none resize-x overflow-hidden cursor-col-resize cursor-pointer select-none" style={{ display: hiddenColumns.has('total') ? 'none' : undefined }}>Total Amount{sortIndicator(ariaSortFor(ledgerSort, 'total'))}</th>
<th scope="col" tabIndex={0} aria-sort={ariaSortFor(ledgerSort, 'balance')} aria-label="Sort by Balance" onClick={() => toggleSort('balance')} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.currentTarget.click(); } }} className="table-header text-right border-none resize-x overflow-hidden cursor-col-resize cursor-pointer select-none" style={{ display: hiddenColumns.has('balance') ? 'none' : undefined }}>Balance{sortIndicator(ariaSortFor(ledgerSort, 'balance'))}</th>
<th scope="col" className="table-header text-center border-none resize-x overflow-hidden cursor-col-resize" style={{ display: hiddenColumns.has('status') ? 'none' : undefined }}>Status</th>
<th scope="col" className="table-header text-center border-none resize-x overflow-hidden cursor-col-resize" style={{ display: hiddenColumns.has('dispatch') ? 'none' : undefined }}>Dispatch</th>
<th scope="col" className="table-header text-center border-none pr-4">Actions</th>
</tr>
</thead>
<tbody>
{filteredLedger.length === 0 ? (<EmptyTableState cols={9}><EmptyState
  className="!p-0"
  icon={<Icons.FileText size={48} className="text-muted-foreground mb-4" />}
  title={(hasActiveFilters || showQuotationsOnly) ? 'No invoices match your filters' : 'No invoices yet'}
  description={(hasActiveFilters || showQuotationsOnly) ? 'Try adjusting the search or filter criteria above.' : 'Create your first invoice to get started.'}
  action={(hasActiveFilters || showQuotationsOnly) ? <button type="button" onClick={() => { setLedgerFilter({ query: '', year: '', month: '', status: '', jumpDate: '' }); setShowQuotationsOnly(false); }} className="px-4 py-2 bg-secondary text-muted-foreground rounded-lg hover:bg-accent transition-colors">Clear All Filters</button> : <button type="button" onClick={() => {  const doCreate = () => { setInvoice(getNewInvoice(activeCompany)); setIsDirty?.(false); setPreviewMode('single'); navigateTo('edit', { force: true }); }; if (isDirty) confirmAction('Create a new invoice? Unsaved changes to the current invoice will be lost.', doCreate); else doCreate(); }} className="px-4 py-2 btn-primary rounded-lg hover:bg-primary transition-colors">Create Invoice</button>}
/></EmptyTableState>) : (
<>

{ledgerVirtualizer.getVirtualItems()[0]?.start > 0 && (
  <tr aria-hidden="true" style={{ background: 'transparent', height: ledgerVirtualizer.getVirtualItems()[0].start }}><td colSpan={9} style={{ height: ledgerVirtualizer.getVirtualItems()[0].start, padding: 0, border: 0, background: 'transparent' }} /></tr>
)}
{ledgerVirtualizer.getVirtualItems().map((virtualRow) => (
<MemoizedLedgerTableRow
  key={filteredLedger[virtualRow.index].id}
  inv={filteredLedger[virtualRow.index]}
  index={virtualRow.index}
  measureElement={ledgerVirtualizer.measureElement}
  isSelected={selectedInvoiceIds.includes(filteredLedger[virtualRow.index].id)}
  onToggleSelect={handleRowToggleSelect}
  hiddenColumns={hiddenColumns}
  onPreview={handleRowPreview}
  onPayment={handleRowPayment}
  onEdit={handleRowEdit}
  onDelete={handleRowDelete}
  onDuplicate={handleRowDuplicate}
  onCreditNote={handleRowCreditNote}
  onRecurring={handleRowRecurring}
  onReminder={handleRowReminder}
  onOpenDetail={openDetailModal}
  onUpdateDispatchStatus={handleUpdateDispatchStatus}
  moreMenuOpen={moreMenuRowId === filteredLedger[virtualRow.index].id}
  onMoreMenuToggle={handleRowMoreMenuToggle}
  formatCurrency={formatCurrency}
  formatDate={formatDate}
  getCachedTotals={getCachedTotals}
  searchQuery={ledgerFilter.query}
/>
))}
{(() => { const vi = ledgerVirtualizer.getVirtualItems(); const pad = vi.length ? ledgerVirtualizer.getTotalSize() - vi[vi.length - 1].end : 0; return pad > 0 ? (<tr aria-hidden="true" style={{ background: 'transparent', height: pad }}><td colSpan={9} style={{ height: pad, padding: 0, border: 0, background: 'transparent' }} /></tr>) : null; })()}
</>
)}
</tbody>
</table>
</div>

<div className="xl:hidden" aria-label="Ledger register (card view)">
  {filteredLedger.length === 0 ? (
    <div className="card p-8 text-center text-sm text-muted-foreground">No invoices to display.</div>
  ) : (
    <div style={{ height: mobileVirtualizer.getTotalSize(), position: 'relative' }}>
      {mobileVirtualizer.getVirtualItems().map((vItem) => {
        const inv = filteredLedger[vItem.index];
        if (!inv) return null;
        const t = inv._totals || getCachedTotals(inv);
        const dueDateStr = inv.dueDate || (inv.date ? dateToLocalISO(new Date(new Date(inv.date).getTime() + 30 * MS_PER_DAY)) : '');
        const isOverdue = isInvoiceOverdue(t.status, t.balance, dueDateStr, inv.date);
        const statusDisplay = isOverdue ? 'Overdue' : t.status;
        return (
          <div key={inv.id} data-index={vItem.index} ref={mobileVirtualizer.measureElement} style={{ position: 'absolute', top: 0, left: 0, width: '100%', transform: `translateY(${vItem.start}px)` }}>
            <article className="table-row-card card p-4 space-y-2 mb-3">
              <header className="flex items-center justify-between gap-2">
                <span className="font-mono font-bold text-foreground text-sm"><Highlight text={inv.invoiceNumber || 'Draft'} query={ledgerFilter.query} /></span>
                <span className={`px-2 py-0.5 rounded text-xs font-bold uppercase tracking-wider border ${statusDisplay === 'Paid' ? 'badge-success' : statusDisplay === 'Partial' ? 'badge-warning' : statusDisplay === 'Overdue' ? 'badge-danger' : 'bg-secondary text-muted-foreground border-border'}`}>{statusDisplay}</span>
              </header>
              <div className="text-sm text-muted-foreground">
                <div><Highlight text={inv.buyerName || 'Unknown'} query={ledgerFilter.query} /></div>
                <div className="text-xs font-mono mt-0.5">{formatDate(inv.date)}</div>
              </div>
              <footer className="flex items-center justify-between gap-2 pt-1 border-t border-border">
                <div className="flex flex-col text-xs">
                  <span className="text-muted-foreground uppercase tracking-wider font-semibold">Total</span>
                  <span className="font-mono font-bold text-foreground">{formatCurrency(t.grandTotal)}</span>
                </div>
                <div className="flex flex-col text-xs">
                  <span className="text-muted-foreground uppercase tracking-wider font-semibold">Balance</span>
                  <span className={`font-mono font-bold ${t.balance > 0 ? 'text-destructive' : 'text-muted-foreground'}`}>{formatCurrency(t.balance)}</span>
                </div>
                <div className="flex items-center gap-1">
                  <button type="button" onClick={() => handleRowPreview(inv)} title="Preview" aria-label={`Preview ${inv.invoiceNumber || 'Draft'}`} className="text-muted-foreground hover:text-foreground p-1.5 rounded hover:bg-accent transition-colors min-w-[32px] min-h-[32px]"><Icons.FileText size={14} /></button>
                  <button type="button" onClick={() => handleRowPayment(inv)} title="Record Payment" aria-label={`Record payment for ${inv.invoiceNumber || 'Draft'}`} className="text-muted-foreground hover:text-primary p-1.5 rounded hover:bg-primary/10 transition-colors min-w-[32px] min-h-[32px]"><Icons.MoneyBill size={14} /></button>
                  <button type="button" onClick={() => handleRowEdit(inv)} title="Edit" aria-label={`Edit ${inv.invoiceNumber || 'Draft'}`} className="text-muted-foreground hover:text-primary p-1.5 rounded hover:bg-primary/10 transition-colors min-w-[32px] min-h-[32px]"><Icons.Pen size={14} /></button>
                  <button type="button" onClick={() => openDetailModal(inv)} title="View details" aria-label={`View details for ${inv.invoiceNumber || 'Draft'}`} className="text-muted-foreground hover:text-foreground p-1.5 rounded hover:bg-accent transition-colors min-w-[32px] min-h-[32px]"><Icons.CircleInfo size={14} /></button>
                </div>
              </footer>
            </article>
          </div>
        );
      })}
    </div>
  )}
</div>
</div>

<div className="px-4 py-2 text-xs text-muted-foreground border-t border-border bg-muted/50" aria-live="polite">Showing {filteredLedger.length} of {(activeCompany.ledger || []).length} invoice(s){hasActiveFilters ? ' (filtered)' : ''}</div>

<div className={`sticky ${selectedInvoiceIds.length > 0 ? 'bottom-16' : 'bottom-0'} z-[var(--z-sticky)] p-4 bg-card/95 backdrop-blur-sm flex flex-col md:flex-row justify-end items-end md:items-center gap-2 md:gap-0 md:space-x-8 border-t-2 border-border shadow-sm transition-all`}>
<div className="text-right"><span className="text-muted-foreground mr-2 font-semibold uppercase tracking-wider text-xs">Filtered Total:</span><span className="text-xl font-bold text-foreground font-mono tracking-tight" aria-live="polite" aria-atomic="true">{formatCurrency(filteredLedgerTotal)}</span></div>
<div className="text-right"><span className="text-muted-foreground mr-2 font-semibold uppercase tracking-wider text-xs">Outstanding Balance:</span><span className="text-xl font-bold text-destructive font-mono tracking-tight" aria-live="polite" aria-atomic="true">{formatCurrency(filteredLedgerBalance)}</span></div>
</div>
</div>

{selectedInvoiceIds.length > 0 && (
  <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[var(--z-chrome)] bg-foreground text-background px-6 py-3 rounded-xl shadow-lg flex items-center gap-4 animate-fade-in border border-border" role="region" aria-label="Bulk actions for selected invoices">
    <span className="text-sm font-medium tabular-nums">{selectedInvoiceIds.length} selected</span>
    <button type="button" onClick={handleBulkDeleteSelected} className="text-sm text-destructive hover:text-destructive/80 disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-destructive/30 rounded px-2 py-1">Delete</button>

    <button type="button" onClick={handleBulkMarkPaidSelected} className="text-sm text-primary hover:text-primary/80 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded px-2 py-1">Mark Paid</button>
    <button type="button" onClick={() => { void exportBulkToExcel(filteredLedger.filter(inv => selectedInvoiceIds.includes(inv.id))); }} className="text-sm text-primary hover:text-primary/80 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded px-2 py-1" title="Export the selected invoices to a multi-sheet Excel workbook">Export Selected</button>
    <button type="button" onClick={() => setSelectedInvoiceIds([])} className="text-sm text-muted-foreground hover:text-background focus:outline-none focus-visible:ring-2 focus-visible:ring-muted-foreground rounded px-2 py-1">Clear</button>
  </div>
)}

<LedgerDetailModal
  inv={detailModalInv}
  onClose={closeDetailModal}
  formatCurrency={formatCurrency}
  formatDate={formatDate}
  getCachedTotals={getCachedTotals}
  onOpenPreview={handleDetailOpenPreview}
/>
</>
);
}

export default React.memo(LedgerPanel);
