'use client';
import React, { useEffect, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Icons, Highlight, EmptyState, EmptyTableState } from '@/components/Common';
import {
  formatCurrency,
  formatDate,
  getCachedTotals,
  round2,
  uuid,
  generateNextInvoiceNumber,
  deepClone,
  getNewInvoice,
  todayISO,
  dateToLocalISO,
  MS_PER_DAY,
  isInvoiceOverdue,
} from '@/utils';
import type { AuditAction, Company, Invoice, LedgerFilter, PaymentModalState, Product } from '@/types';
import { reverseStockMovement } from './editor/useStockMovementOnSave';
import { applyStockMovementForInvoice } from '../editorHandlers';

function reapplyStockMovement(
  invoice: Invoice,
  activeCompany: Company | undefined,
  updateActiveCompanyFn: PurchasesPanelProps['updateActiveCompanyFn'],
  showToast: PurchasesPanelProps['showToast'],
): void {
  if (!updateActiveCompanyFn || !activeCompany) return;
  const products = (activeCompany as Company & { products?: Product[] }).products || [];
  applyStockMovementForInvoice(
    invoice,
    products,
    updateActiveCompanyFn as unknown as (_fn: (_cur: { products: Product[] }) => Partial<{ products: Product[] }> | null) => void,
    showToast,
  );
}
import ThemedSelect from '@/components/Common/ThemedSelect';

interface PurchaseStats {
  totalPurchases: number;
  totalItcCgst: number;
  totalItcSgst: number;
  totalItcIgst: number;
  totalItc: number;
  totalPaid: number;
  totalOutstanding: number;
  count: number;
}

export interface PurchasesPanelProps {
  filteredPurchases: Invoice[];
  purchaseStats: PurchaseStats;
  ledgerFilter: LedgerFilter;
  setLedgerFilter: React.Dispatch<React.SetStateAction<LedgerFilter>>;
  activeCompany: Company;
  showToast: (_msg: string, _type?: string, _opts?: { retryAction?: () => void; retryLabel?: string; persistent?: boolean; undoAction?: () => void; undoLabel?: string }) => void;
  confirmAction: (_msg: string, _onConfirm: () => void, _extraData?: unknown, _requireText?: string | null) => void;
  navigateTo: (_tab: string, _opts?: { force?: boolean }) => void;
  setInvoice: React.Dispatch<React.SetStateAction<Invoice>>;
  setPreviewMode: React.Dispatch<React.SetStateAction<string>>;
  setPaymentModal: React.Dispatch<React.SetStateAction<PaymentModalState | null>>;
  updateActiveCompanyFn: (_fn: (_cur: Company) => Partial<Company> | null) => void;
  logAction: (_action: AuditAction, _entity: string, _entityId: string, _entityName: string, _details: string) => void;
  isDirty?: boolean;
  setIsDirty?: (_value: boolean) => void;
}

function PurchasesPanel(props: PurchasesPanelProps) {
  const {
    filteredPurchases, purchaseStats,
    ledgerFilter, setLedgerFilter,
    activeCompany, showToast, confirmAction, navigateTo,
    setInvoice, setPreviewMode, setPaymentModal,
    updateActiveCompanyFn, logAction,
    isDirty, setIsDirty,
  } = props;
  const [selectedPurchaseIds, setSelectedPurchaseIds] = useState<string[]>([]);
  const [purchaseSort, setPurchaseSort] = useState('date_desc');
  const [moreMenuPurchaseId, setMoreMenuPurchaseId] = useState<string | null>(null);
  const openMoreMenuRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!moreMenuPurchaseId) return;
    const onMouseDown = (e: MouseEvent) => {
      if (openMoreMenuRef.current?.contains(e.target as Node)) return;
      setMoreMenuPurchaseId(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreMenuPurchaseId(null);
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [moreMenuPurchaseId]);
  const isAllPurchasesSelected = filteredPurchases.length > 0 && filteredPurchases.every(inv => selectedPurchaseIds.includes(inv.id));
  const sortedPurchases = React.useMemo(() => {
    const withStatus = ledgerFilter.status
      ? filteredPurchases.filter(inv => { const t = inv._totals || getCachedTotals(inv); const s = t.status || 'Unpaid'; if (ledgerFilter.status === 'overdue') { const due = inv.dueDate || (inv.date ? dateToLocalISO(new Date(new Date(inv.date).getTime() + 30 * MS_PER_DAY)) : ''); return isInvoiceOverdue(s, t.balance, due, inv.date); } return s === ledgerFilter.status; })
      : filteredPurchases;
    const sorted = [...withStatus];
    if (purchaseSort === 'date_asc') sorted.sort((a, b) => (a.date || '').localeCompare(b.date || ''));
    else if (purchaseSort === 'date_desc') sorted.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    else if (purchaseSort === 'bill_asc') sorted.sort((a, b) => (a.invoiceNumber || '').localeCompare(b.invoiceNumber || '', undefined, { numeric: true }));
    else if (purchaseSort === 'bill_desc') sorted.sort((a, b) => (b.invoiceNumber || '').localeCompare(a.invoiceNumber || '', undefined, { numeric: true }));
    return sorted;
  }, [filteredPurchases, purchaseSort, ledgerFilter.status]);

const currentYear = new Date().getFullYear();
const years = [currentYear - 2, currentYear - 1, currentYear, currentYear + 1, currentYear + 2];
const hasActiveFilters = ledgerFilter.query || ledgerFilter.year || ledgerFilter.month || ledgerFilter.status;

const purchaseScrollRef = useRef<HTMLDivElement>(null);
// eslint-disable-next-line react-hooks/incompatible-library -- advisory only: no React Compiler in this build
const purchaseVirtualizer = useVirtualizer({
  count: sortedPurchases.length,
  getScrollElement: () => purchaseScrollRef.current,
  estimateSize: () => 60,
  overscan: 5,
  measureElement: (el) => el.getBoundingClientRect().height,
});

const handleNewPurchase = () => {
const doNew = () => {
const inv = getNewInvoice(activeCompany);
inv.transactionType = 'purchase';
inv.buyerName = activeCompany?.name || '';
inv.buyerAddress = activeCompany?.address || '';
inv.buyerGst = activeCompany?.gstNo || '';
inv.buyerPan = activeCompany?.panNo || '';
inv.buyerUdyam = activeCompany?.udyogAadhaar || '';
inv.sellerName = ''; inv.sellerAddress = ''; inv.sellerGst = ''; inv.sellerPan = ''; inv.sellerUdyam = '';
setInvoice(inv);
setIsDirty?.(false);
setPreviewMode('single');
navigateTo('edit', { force: true });
};
if (isDirty) confirmAction('Start a new purchase? Unsaved changes to the current invoice will be lost.', doNew);
else doNew();
};

return (
<div className="space-y-4 animate-fade-in">
<h1 className="sr-only">Purchases</h1>
<div className="flex items-center justify-between pb-2 border-b border-border">
<h2 className="section-title"><Icons.Receipt className="mr-3 text-primary" /> Purchase Register</h2>
<button type="button" onClick={handleNewPurchase} className="btn-secondary px-4 py-2 rounded-lg text-sm font-semibold transition-colors flex items-center shadow-sm"><Icons.Plus size={16} className="mr-2" /> New Purchase</button>
</div>

<div className="stat-grid">
<div className="card p-5 flex items-center gap-4">
<span className="inline-flex items-center justify-center w-10 h-10 rounded-xl badge-warning shrink-0"><Icons.Receipt /></span>
<div>
<span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Total Purchases</span>
<span className="text-lg font-bold text-foreground tabular-nums">{formatCurrency(purchaseStats.totalPurchases)}</span>
<span className="block text-xs text-muted-foreground mt-0.5">{purchaseStats.count} bill{purchaseStats.count === 1 ? '' : 's'}</span>
</div>
</div>
<div className="card p-5 flex items-center gap-4">
<span className="inline-flex items-center justify-center w-10 h-10 rounded-xl badge-info shrink-0"><i className="fa-solid fa-percent" aria-hidden="true"></i></span>
<div>
<span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Input Tax Credit (ITC)</span>
<span className="text-lg font-bold text-foreground tabular-nums">{formatCurrency(purchaseStats.totalItc)}</span>
<span className="block text-xs text-muted-foreground mt-0.5">CGST {formatCurrency(purchaseStats.totalItcCgst)} · SGST {formatCurrency(purchaseStats.totalItcSgst)} · IGST {formatCurrency(purchaseStats.totalItcIgst)}</span>
</div>
</div>
<div className="card p-5 flex items-center gap-4">
<span className="inline-flex items-center justify-center w-10 h-10 rounded-xl badge-danger shrink-0"><i className="fa-solid fa-circle-exclamation" aria-hidden="true"></i></span>
<div>
<span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Outstanding to Vendors</span>
<span className="text-lg font-bold text-destructive tabular-nums">{formatCurrency(purchaseStats.totalOutstanding)}</span>
</div>
</div>
</div>

{selectedPurchaseIds.length > 0 && (
  <div className="card p-4 flex items-center justify-between gap-4 mb-4">
    <span className="text-sm font-semibold text-foreground">{selectedPurchaseIds.length} purchase{selectedPurchaseIds.length === 1 ? '' : 's'} selected</span>
    <div className="flex items-center gap-2">
      <button type="button" onClick={() => confirmAction(`Delete ${selectedPurchaseIds.length} selected purchases permanently?`, () => { const ids = [...selectedPurchaseIds]; const deletedPurchases = (activeCompany.ledger || []).filter(i => ids.includes(i.id));  deletedPurchases.forEach(p => reverseStockMovement(p, activeCompany, updateActiveCompanyFn, showToast)); updateActiveCompanyFn(cur => ({ ledger: (cur.ledger || []).filter(i => !ids.includes(i.id)) })); setSelectedPurchaseIds([]); showToast(`${deletedPurchases.length} purchase${deletedPurchases.length === 1 ? '' : 's'} deleted.`, 'success', { undoLabel: 'Undo', undoAction: () => {  deletedPurchases.forEach(p => reapplyStockMovement(p, activeCompany, updateActiveCompanyFn, showToast)); updateActiveCompanyFn(cur => ({ ledger: [...deletedPurchases, ...(cur.ledger || [])] })); showToast('Purchases restored.', 'success'); } }); })} className="btn-danger text-sm flex items-center"><Icons.Trash size={12} className="mr-1.5" /> Delete Selected</button>
      <button type="button" onClick={() => setSelectedPurchaseIds([])} className="btn-secondary text-sm">Clear</button>
    </div>
  </div>
)}

<div className="card p-0 overflow-hidden">
<div className="flex flex-row gap-4 p-5 border-b border-border bg-card">
<div className="flex-1 relative">
<span className="absolute left-3 top-2.5 text-muted-foreground"><Icons.Search size={16} /></span>
<input type="text" aria-label="Search purchases by vendor or bill number" placeholder="Search vendor or bill no..." value={ledgerFilter.query} onChange={(e) => { setLedgerFilter({ ...ledgerFilter, query: e.target.value }); }} className="input-field pl-10 shadow-none border-border" />
</div>

<div className="eq-row">
<ThemedSelect aria-label="Filter by year" value={ledgerFilter.year} onChange={(e) => { setLedgerFilter({ ...ledgerFilter, year: e.target.value }); }} className="input-field w-full cursor-pointer shadow-none border-border">
<option value="">All Years</option>
{years.map(y => <option key={y} value={y}>{y}</option>)}
</ThemedSelect>
<ThemedSelect aria-label="Filter by month" value={ledgerFilter.month} onChange={(e) => { setLedgerFilter({ ...ledgerFilter, month: e.target.value }); }} className="input-field w-full cursor-pointer shadow-none border-border">
<option value="">All Months</option>
{['01','02','03','04','05','06','07','08','09','10','11','12'].map(m => (<option key={m} value={m}>{new Date(2000, parseInt(m,10)-1, 1).toLocaleString('default', { month: 'short' })}</option>))}
</ThemedSelect>

<ThemedSelect value={ledgerFilter.status} aria-label="Filter by purchase status" onChange={(e) => { setLedgerFilter({ ...ledgerFilter, status: e.target.value }); }} className="input-field w-full cursor-pointer shadow-none border-border"><option value="">All Statuses</option><option value="Unpaid">Unpaid</option><option value="Partial">Partial</option><option value="Paid">Paid</option><option value="overdue">Overdue</option></ThemedSelect>
<ThemedSelect value={purchaseSort} onChange={(e) => setPurchaseSort(e.target.value)} aria-label="Sort purchases" className="input-field w-full cursor-pointer shadow-none border-border">
<option value="date_desc">Date (Newest)</option>
<option value="date_asc">Date (Oldest)</option>
<option value="bill_asc">Bill No (↑)</option>
<option value="bill_desc">Bill No (↓)</option>
</ThemedSelect>
</div>
{hasActiveFilters && <button type="button" onClick={() => {  setLedgerFilter(prev => ({ ...prev, query: '', year: '', month: '' })); }} className="btn-secondary text-destructive hover:bg-destructive/10 hover:border-destructive/20 hover:text-destructive text-sm px-4 py-2 whitespace-nowrap"><Icons.Times size={14} className="mr-1.5" /> Clear Filters</button>}
</div>

<div ref={purchaseScrollRef} className="overflow-auto scrollbar-thin bg-card max-h-[70vh]">

<table className="sb-col-rules virtualized-table w-full text-left" aria-label="Purchases register" aria-rowcount={sortedPurchases.length + 1} aria-colcount={10}>
<thead>
<tr>
<th scope="col" className="table-header border-none pl-5 w-12"><input type="checkbox" aria-label="Select all purchases" checked={isAllPurchasesSelected} onChange={() => { if (isAllPurchasesSelected) setSelectedPurchaseIds([]); else setSelectedPurchaseIds(filteredPurchases.map(inv => inv.id)); }} className="w-4 h-4 text-primary border-border rounded focus:ring-ring cursor-pointer" /></th>
<th scope="col" className="table-header border-none">Date</th>
<th scope="col" className="table-header border-none">Inv No.</th>
<th scope="col" className="table-header border-none">Vendor Name</th>
<th scope="col" className="table-header text-right border-none">Taxable</th>
<th scope="col" className="table-header text-right border-none">ITC</th>
<th scope="col" className="table-header text-right border-none">Grand Total</th>
<th scope="col" className="table-header text-right border-none">Balance</th>
<th scope="col" className="table-header text-center border-none">Status</th>
<th scope="col" className="table-header text-center border-none pr-5">Actions</th>
</tr>
</thead>
<tbody>
{filteredPurchases.length === 0 ? (
<EmptyTableState cols={10}>
<EmptyState
  className="!p-0"
  icon={<div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[var(--sb-warning-soft)] to-card flex items-center justify-center mb-4 ring-1 ring-[color-mix(in_oklch,var(--sb-warning)_20%,transparent)]"><Icons.Receipt size={26} className="text-[var(--sb-warning-ink)]" /></div>}
  title={hasActiveFilters ? 'No purchases match your filters' : 'No purchase bills yet'}
  description={hasActiveFilters ? 'Try adjusting the search or filter criteria above.' : 'Scan a vendor bill or create one manually.'}
  action={hasActiveFilters ? (<button type="button" onClick={() => {  setLedgerFilter(prev => ({ ...prev, query: '', year: '', month: '' })); }} className="btn-secondary text-sm py-2 px-4"><Icons.Times size={14} className="mr-2" /> Clear All Filters</button>) : <button type="button" onClick={handleNewPurchase} className="btn-secondary px-5 py-2 rounded-lg text-sm font-semibold transition-colors flex items-center shadow-sm"><Icons.Plus size={14} className="mr-2" /> Create First Purchase</button>}
/>
</EmptyTableState>
) : (
<>
{purchaseVirtualizer.getVirtualItems()[0]?.start > 0 && (
  <tr aria-hidden="true" style={{ background: 'transparent', height: purchaseVirtualizer.getVirtualItems()[0].start }}><td colSpan={10} style={{ height: purchaseVirtualizer.getVirtualItems()[0].start, padding: 0, border: 0, background: 'transparent' }} /></tr>
)}
{purchaseVirtualizer.getVirtualItems().map((virtualRow) => {
const inv = sortedPurchases[virtualRow.index];
const t = inv._totals || getCachedTotals(inv);
const itc = round2(t.totalCgst + t.totalSgst + t.totalIgst);
  const isDebitNote = (inv.transactionType || 'sale') === 'purchase_debit_note';
return (
<tr key={inv.id} data-index={virtualRow.index} ref={purchaseVirtualizer.measureElement} aria-rowindex={virtualRow.index + 2} className="border-b border-border hover:bg-muted/50 transition-colors">
<td className="table-cell text-center pl-5"><input type="checkbox" aria-label={`Select purchase ${inv.invoiceNumber || 'Draft'}`} checked={selectedPurchaseIds.includes(inv.id)} onChange={() => setSelectedPurchaseIds(prev => prev.includes(inv.id) ? prev.filter(x => x !== inv.id) : [...prev, inv.id])} className="w-4 h-4 text-primary border-border rounded focus:ring-ring cursor-pointer mt-0.5" /></td>
<td className="table-cell text-muted-foreground whitespace-nowrap font-mono text-sm pt-4">{formatDate(inv.date)}</td>

<td className="table-cell font-semibold text-foreground pt-3.5">
<Highlight text={inv.invoiceNumber || 'Draft'} query={ledgerFilter.query} />
{isDebitNote && <span className="ml-1.5 px-1.5 py-0.5 rounded text-xs font-bold uppercase tracking-wider bg-primary/10 text-primary border border-primary/20">DN</span>}
</td>
<td className="table-cell text-muted-foreground font-medium pt-3.5"><Highlight text={inv.sellerName || 'Unknown Vendor'} query={ledgerFilter.query} /></td>
<td className="table-cell text-right font-medium text-muted-foreground font-mono pt-4">{formatCurrency(t.taxableAmount)}</td>
<td className="table-cell text-right font-semibold text-primary font-mono pt-4">{formatCurrency(itc)}</td>
<td className="table-cell text-right font-semibold text-foreground font-mono pt-4">{formatCurrency(t.grandTotal)}</td>
<td className="table-cell text-right font-semibold text-muted-foreground font-mono pt-4">{formatCurrency(t.balance)}</td>
<td className="table-cell text-center pt-3.5"><span className={`px-2 py-1 rounded text-xs font-bold uppercase tracking-wider ${t.status === 'Paid' ? 'badge-success' : t.status === 'Partial' ? 'badge-warning' : 'badge-danger'}`}>{t.status}</span></td>
<td className="table-cell text-center pr-5 pt-3">

<div className="flex justify-end items-center space-x-1.5">
<button type="button" onClick={() => {  const doPreview = () => { setInvoice(inv); setIsDirty?.(false); setPreviewMode('single'); navigateTo('preview', { force: true }); }; if (isDirty) confirmAction('Preview this purchase? Unsaved changes will be lost.', doPreview); else doPreview(); }} title="Preview" aria-label={`Preview purchase ${inv.invoiceNumber || 'Draft'}`} className="text-muted-foreground hover:text-foreground p-1.5 rounded hover:bg-accent transition-colors inline-flex items-center justify-center min-w-[36px] min-h-[36px]"><Icons.FileText size={14} /></button>
<button type="button" onClick={() => setPaymentModal({ ...inv, amountPaid: 0, prevAmountPaid: inv.amountPaid ?? 0 })} title="Pay Vendor" aria-label={`Pay vendor for ${inv.invoiceNumber || 'Draft'}`} className="text-muted-foreground hover:text-primary p-1.5 rounded hover:bg-primary/10 transition-colors inline-flex items-center justify-center min-w-[36px] min-h-[36px]"><Icons.MoneyBill size={14} /></button>
<button type="button" onClick={() => {  const doEdit = () => { setInvoice(inv); setIsDirty?.(false); setPreviewMode('single'); navigateTo('edit', { force: true }); showToast('Purchase loaded into editor'); }; if (isDirty) confirmAction('Edit this purchase? Unsaved changes will be lost.', doEdit); else doEdit(); }} title="Edit" aria-label={`Edit purchase ${inv.invoiceNumber || 'Draft'}`} className="text-muted-foreground hover:text-primary p-1.5 rounded hover:bg-primary/10 transition-colors inline-flex items-center justify-center min-w-[36px] min-h-[36px]"><Icons.Pen size={14} /></button>
<button type="button" onClick={() => confirmAction(`Delete ${inv.invoiceNumber || "this invoice"} permanently?`, () => { const invId = inv.id; const deletedInv = inv;  reverseStockMovement(inv, activeCompany, updateActiveCompanyFn, showToast); updateActiveCompanyFn(cur => ({ ledger: (cur.ledger || []).filter(i => i.id !== invId) })); logAction('DELETE', 'Invoice', inv.id, inv.invoiceNumber, 'Invoice deleted'); showToast("Deleted.", "success", { undoLabel: 'Undo', undoAction: () => {  reapplyStockMovement(deletedInv, activeCompany, updateActiveCompanyFn, showToast); updateActiveCompanyFn(cur => ({ ledger: [...(cur.ledger || []), deletedInv] })); showToast('Purchase restored.', 'success'); } }); })} title="Delete" aria-label={`Delete purchase ${inv.invoiceNumber || 'Draft'}`} className="text-destructive hover:text-destructive font-semibold p-1.5 rounded hover:bg-destructive/10 transition-colors inline-flex items-center justify-center min-w-[36px] min-h-[36px]"><Icons.Trash size={14}/></button>
<div className="relative" ref={moreMenuPurchaseId === inv.id ? openMoreMenuRef : undefined}>
  <button type="button" onClick={() => setMoreMenuPurchaseId(prev => prev === inv.id ? null : inv.id)} title="More actions" aria-label={`More actions for ${inv.invoiceNumber || 'Draft'}`} aria-expanded={moreMenuPurchaseId === inv.id} className="text-muted-foreground hover:text-foreground p-1.5 rounded hover:bg-accent transition-colors inline-flex items-center justify-center min-w-[36px] min-h-[36px]"><Icons.EllipsisVertical size={14} /></button>
  {moreMenuPurchaseId === inv.id && (
    <div className="absolute right-0 top-full mt-1 z-[var(--z-dropdown)] bg-card border border-border rounded-xl shadow-xl py-1 min-w-[180px]" role="menu">
      <button type="button" onClick={() => { setMoreMenuPurchaseId(null);  const doDuplicate = () => { setInvoice({...inv, id: uuid(),  invoiceNumber: `PUR-${(activeCompany.ledger || []).filter(i => (i.transactionType || 'sale') === 'purchase').length + 1}-${Date.now().toString().slice(-4)}`, date: todayISO(), dueDate: '', amountPaid: 0}); setIsDirty?.(false); navigateTo('edit', { force: true }); showToast('Purchase duplicated!'); }; if (isDirty) confirmAction('Duplicate this purchase into the editor? Unsaved changes will be lost.', doDuplicate); else doDuplicate(); }} role="menuitem" className="w-full text-left px-3 py-2 text-sm text-foreground hover:bg-muted flex items-center gap-2"><Icons.Clone size={12} /> Duplicate</button>
      <button type="button" onClick={() => { setMoreMenuPurchaseId(null);  const doDebitNote = () => { const dn = deepClone(inv); dn.id = uuid(); dn.transactionType = 'purchase_debit_note'; dn.invoiceNumber = generateNextInvoiceNumber(activeCompany.ledger, { preferredPrefix: 'PDR-' }); dn.date = todayISO(); dn.dueDate = ''; dn.amountPaid = 0; setInvoice(dn); setIsDirty?.(false); setPreviewMode('single'); navigateTo('edit', { force: true }); showToast('Debit Note created from purchase.'); }; if (isDirty) confirmAction('Create a debit note in the editor? Unsaved changes will be lost.', doDebitNote); else doDebitNote(); }} role="menuitem" className="w-full text-left px-3 py-2 text-sm text-foreground hover:bg-muted flex items-center gap-2"><Icons.RotateLeft size={12} /> Debit Note</button>
    </div>
  )}
</div>
</div>
</td>
</tr>
);
})
}
{(() => { const vi = purchaseVirtualizer.getVirtualItems(); const pad = vi.length ? purchaseVirtualizer.getTotalSize() - vi[vi.length - 1].end : 0; return pad > 0 ? (<tr aria-hidden="true" style={{ background: 'transparent', height: pad }}><td colSpan={10} style={{ height: pad, padding: 0, border: 0, background: 'transparent' }} /></tr>) : null; })()}
</>
)}
</tbody>
</table>
</div>

<div className="p-6 bg-muted flex flex-row justify-end items-center gap-8 border-t border-border">
<div className="text-right"><span className="text-muted-foreground mr-2 font-semibold uppercase tracking-wider text-xs">Total Purchases:</span><span className="text-xl font-bold text-foreground font-mono tracking-tight">{formatCurrency(purchaseStats.totalPurchases)}</span></div>
<div className="text-right"><span className="text-muted-foreground mr-2 font-semibold uppercase tracking-wider text-xs">Total ITC:</span><span className="text-xl font-bold text-primary font-mono tracking-tight">{formatCurrency(purchaseStats.totalItc)}</span></div>
<div className="text-right"><span className="text-muted-foreground mr-2 font-semibold uppercase tracking-wider text-xs">Outstanding:</span><span className="text-xl font-bold text-destructive font-mono tracking-tight">{formatCurrency(purchaseStats.totalOutstanding)}</span></div>
</div>
</div>
</div>
);
}

export default React.memo(PurchasesPanel);
