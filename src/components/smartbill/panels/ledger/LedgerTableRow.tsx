'use client';
import { Icons, Highlight } from '@/components/Common';
import { dateToLocalISO, MS_PER_DAY , isInvoiceOverdue } from '@/utils';
import type { Invoice, InvoiceTotals, DispatchStatus } from '@/types';
import type { LedgerColumnKey } from './LedgerPanel.types';

export interface LedgerTableRowProps {
  inv: Invoice;
  index: number;
  isSelected: boolean;
  onToggleSelect: (_id: string) => void;
  hiddenColumns: Set<LedgerColumnKey>;
  onPreview: (_inv: Invoice) => void;
  onPayment: (_inv: Invoice) => void;
  onEdit: (_inv: Invoice) => void;
  onDelete: (_inv: Invoice) => void;
  onDuplicate: (_inv: Invoice) => void;
  onCreditNote: (_inv: Invoice) => void;
  onRecurring: (_inv: Invoice) => void;
  onReminder: (_inv: Invoice) => void;
  onOpenDetail: (_inv: Invoice) => void;
  onUpdateDispatchStatus: (_id: string, _status: DispatchStatus) => void;
  moreMenuOpen: boolean;
  onMoreMenuToggle: (_id: string | null) => void;
  formatCurrency: (_n: number) => string;
  formatDate: (_d: string) => string;
  getCachedTotals: (_inv: Invoice) => InvoiceTotals;
  searchQuery: string;
  measureElement: (_el: Element | null) => void;
}

export function LedgerTableRow({
  inv,
  index,
  isSelected,
  onToggleSelect,
  hiddenColumns,
  onPreview,
  onPayment,
  onEdit,
  onDelete,
  onDuplicate,
  onCreditNote,
  onRecurring,
  onReminder,
  onOpenDetail,
  onUpdateDispatchStatus,
  moreMenuOpen,
  onMoreMenuToggle,
  formatCurrency,
  formatDate,
  getCachedTotals,
  searchQuery,
  measureElement,
}: LedgerTableRowProps) {
  const t = inv._totals || getCachedTotals(inv);
  const dueDateStr = inv.dueDate || (inv.date ? dateToLocalISO(new Date(new Date(inv.date).getTime() + 30 * MS_PER_DAY)) : '');
  const isOverdueRow = isInvoiceOverdue(t.status, t.balance, dueDateStr, inv.date);
  return (
    <tr data-index={index} ref={measureElement} aria-rowindex={index + 2} onClick={() => onOpenDetail(inv)} className={`border-b border-border hover:bg-muted even:bg-muted/30 transition-colors duration-[var(--transition-fast)] group cursor-pointer ${isOverdueRow ? 'bg-destructive/5 hover:bg-destructive/10' : ''}`}>
      <td className="table-cell text-center pl-4" onClick={(e) => e.stopPropagation()}><input type="checkbox" aria-label={`Select invoice ${inv.invoiceNumber || 'Draft'}`} checked={isSelected} onChange={() => onToggleSelect(inv.id)} className="w-4 h-4 text-primary border-border rounded focus:ring-ring cursor-pointer mt-0.5" /></td>

      <td className="table-cell text-muted-foreground whitespace-nowrap font-mono text-sm" style={{ display: hiddenColumns.has('date') ? 'none' : undefined }}>{formatDate(inv.date)}</td>

      <td className="table-cell font-semibold text-foreground whitespace-nowrap group-hover:text-primary transition-colors" style={{ display: hiddenColumns.has('invNo') ? 'none' : undefined }}><Highlight text={inv.invoiceNumber || 'Draft'} query={searchQuery} />{(inv.attachments && inv.attachments.length > 0) && <span className="ml-1.5 text-muted-foreground" title={`${inv.attachments.length} attachment(s)`}><i className="fa-solid fa-paperclip text-xs" aria-hidden="true"></i></span>}{inv.irn && <span className="ml-1.5 text-primary" title="E-Invoice IRN generated"><i className="fa-solid fa-qrcode text-xs" aria-hidden="true"></i></span>}</td>
      <td className="table-cell text-muted-foreground font-medium" style={{ display: hiddenColumns.has('party') ? 'none' : undefined }}><div className="max-w-[240px] truncate" title={inv.buyerName || 'Unknown'}><Highlight text={inv.buyerName || 'Unknown'} query={searchQuery} /></div></td>
      <td className="table-cell text-right font-semibold text-foreground font-mono tabular-nums whitespace-nowrap" style={{ display: hiddenColumns.has('total') ? 'none' : undefined }}>{formatCurrency(t.grandTotal)}</td>
      <td className={`table-cell text-right font-semibold font-mono tabular-nums whitespace-nowrap ${t.balance > 0 ? 'text-destructive' : 'text-muted-foreground'}`} style={{ display: hiddenColumns.has('balance') ? 'none' : undefined }}>{formatCurrency(t.balance)}</td>
      <td className="table-cell text-center" style={{ display: hiddenColumns.has('status') ? 'none' : undefined }}>{(() => {  const statusDisplay = isOverdueRow ? 'Overdue' : t.status; const statusCfg = statusDisplay === 'Paid' ? { cls: 'badge-success', Icon: Icons.Check } : statusDisplay === 'Partial' ? { cls: 'badge-warning', Icon: Icons.CircleHalfStroke } : statusDisplay === 'Overdue' ? { cls: 'badge-danger', Icon: Icons.Clock } : { cls: 'bg-secondary text-muted-foreground border-border', Icon: Icons.Circle }; const StatusIcon = statusCfg.Icon; return (<div className="flex flex-col items-center gap-1"><span className={`inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-bold uppercase tracking-wide border whitespace-nowrap ${statusCfg.cls}`}><StatusIcon size={12} />{statusDisplay}</span></div>); })()}</td>
      <td className="table-cell text-center" style={{ display: hiddenColumns.has('dispatch') ? 'none' : undefined }}>
        <div className="flex flex-col items-center gap-1">
          <span className={`px-2 py-1 rounded text-xs font-bold uppercase tracking-wide border whitespace-nowrap ${(!inv.dispatchStatus || inv.dispatchStatus === 'Not Dispatched') ? 'bg-secondary text-muted-foreground border-border' : inv.dispatchStatus === 'Dispatched' ? 'badge-success border-primary/20' : 'badge-info'}`}>{inv.dispatchStatus || 'Not Dispatched'}</span>
          {(!inv.dispatchStatus || inv.dispatchStatus === 'Not Dispatched') && <button type="button" onClick={(e) => { e.stopPropagation(); onUpdateDispatchStatus(inv.id, 'Dispatched'); }} title="Mark as Dispatched" className="text-xs uppercase tracking-wide font-bold text-primary hover:text-primary/80 transition-colors">Mark Dispatched</button>}
          {inv.dispatchStatus === 'Dispatched' && <button type="button" onClick={(e) => { e.stopPropagation(); onUpdateDispatchStatus(inv.id, 'Delivered'); }} title="Mark as Delivered" className="text-xs uppercase tracking-wide font-bold text-primary hover:text-primary/80 transition-colors">Mark Delivered</button>}
          {inv.dispatchStatus === 'Delivered' && <button type="button" onClick={(e) => { e.stopPropagation(); onUpdateDispatchStatus(inv.id, 'Not Dispatched'); }} title="Reset dispatch status" className="text-xs uppercase tracking-wide font-bold text-muted-foreground hover:text-muted-foreground transition-colors">Reset</button>}
        </div>
      </td>

      <td className="table-cell text-center pr-3" onClick={(e) => e.stopPropagation()}>

        <div className="flex justify-end items-center space-x-1">
          <button type="button" onClick={() => onPreview(inv)} title="Preview" className="text-muted-foreground hover:text-foreground p-1 rounded hover:bg-accent transition-colors inline-flex items-center justify-center min-w-[32px] min-h-[32px]" aria-label={`Preview ${inv.invoiceNumber || 'Draft'}`}><Icons.FileText size={14} /></button>
          <button type="button" onClick={() => onPayment(inv)} title="Record Payment" className="text-muted-foreground hover:text-primary p-1 rounded hover:bg-primary/10 transition-colors inline-flex items-center justify-center min-w-[32px] min-h-[32px]" aria-label={`Record payment for ${inv.invoiceNumber || 'Draft'}`}><Icons.MoneyBill size={14} /></button>
          <button type="button" onClick={() => onEdit(inv)} title="Edit" className="text-muted-foreground hover:text-primary p-1 rounded hover:bg-primary/10 transition-colors inline-flex items-center justify-center min-w-[32px] min-h-[32px]" aria-label={`Edit ${inv.invoiceNumber || 'Draft'}`}><Icons.Pen size={14} /></button>
          <button type="button" onClick={() => onDelete(inv)} title="Delete" className="text-destructive hover:text-destructive font-semibold p-1 rounded hover:bg-destructive/10 transition-colors inline-flex items-center justify-center min-w-[32px] min-h-[32px] disabled:opacity-50 disabled:cursor-not-allowed" aria-label={`Delete ${inv.invoiceNumber || 'Draft'}`}><Icons.Trash size={14}/></button>
          <div className="relative">
            <button type="button" onClick={() => onMoreMenuToggle(moreMenuOpen ? null : inv.id)} title="More actions" aria-label={`More actions for ${inv.invoiceNumber || 'Draft'}`} aria-expanded={moreMenuOpen} className="text-muted-foreground hover:text-foreground p-1 rounded hover:bg-accent transition-colors inline-flex items-center justify-center min-w-[32px] min-h-[32px]"><Icons.EllipsisVertical size={14} /></button>
            {moreMenuOpen && (
              <div className="absolute right-0 top-full mt-1 z-[var(--z-dropdown)] bg-card border border-border rounded-xl shadow-xl py-1 min-w-[180px]" role="menu">
                <button type="button" onClick={() => { onMoreMenuToggle(null); onDuplicate(inv); }} role="menuitem" className="w-full text-left px-3 py-2 text-sm text-foreground hover:bg-muted flex items-center gap-2"><Icons.Clone size={12} /> Duplicate</button>
                <button type="button" onClick={() => { onMoreMenuToggle(null); onCreditNote(inv); }} role="menuitem" className="w-full text-left px-3 py-2 text-sm text-foreground hover:bg-muted flex items-center gap-2"><Icons.RotateLeft size={12} /> Credit Note</button>
                <button type="button" onClick={() => { onMoreMenuToggle(null); onRecurring(inv); }} role="menuitem" className="w-full text-left px-3 py-2 text-sm text-foreground hover:bg-muted flex items-center gap-2"><Icons.ArrowsRotate size={12} /> Recurring</button>
                {t.balance > 0 && (
                  <button type="button" onClick={() => { onMoreMenuToggle(null); onReminder(inv); }} role="menuitem" className="w-full text-left px-3 py-2 text-sm text-foreground hover:bg-muted flex items-center gap-2"><Icons.Bell size={12} /> Send Reminder</button>
                )}
                {Array.isArray(inv.reminderLog) && inv.reminderLog.length > 0 && (
                  <div className="px-3 py-1.5 text-xs text-muted-foreground border-t border-border mt-1">{inv.reminderLog.length} reminder(s) sent — last: {formatDate(inv.reminderLog[inv.reminderLog.length - 1].date)}</div>
                )}
              </div>
            )}
          </div>
        </div>
      </td>
    </tr>
  );
}

export default LedgerTableRow;
