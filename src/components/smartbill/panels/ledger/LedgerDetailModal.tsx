'use client';
import { Modal, Icons, EmptyTableState } from '@/components/Common';
import type { Invoice, InvoiceTotals } from '@/types';

export interface LedgerDetailModalProps {
  inv: Invoice | null;
  onClose: () => void;
  formatCurrency: (_n: number) => string;
  formatDate: (_d: string) => string;
  getCachedTotals: (_inv: Invoice) => InvoiceTotals;
  onOpenPreview: (_inv: Invoice) => void;
}

export default function LedgerDetailModal({
  inv,
  onClose,
  formatCurrency,
  formatDate,
  getCachedTotals,
  onOpenPreview,
}: LedgerDetailModalProps) {
  if (inv === null) return null;
  const items = Array.isArray(inv.items) ? inv.items : [];
  const t = inv._totals || getCachedTotals(inv);
  return (
    <Modal open={true} onClose={onClose} title={`Invoice Details — ${inv.invoiceNumber || 'Draft'}`} maxWidth="3xl">
      <div className="p-5 space-y-5">

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
          <div><div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Date</div><div className="font-mono text-foreground">{formatDate(inv.date) || '—'}</div></div>
          <div><div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Due Date</div><div className="font-mono text-foreground">{formatDate(inv.dueDate) || '—'}</div></div>
          <div><div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Status</div><div className="font-semibold text-foreground">{t.status}</div></div>
          <div><div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Dispatch</div><div className="text-foreground">{inv.dispatchStatus || 'Not Dispatched'}</div></div>
          <div className="sm:col-span-2"><div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Buyer</div><div className="text-foreground font-medium">{inv.buyerName || '—'}</div></div>
          <div><div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Grand Total</div><div className="font-mono font-bold text-foreground">{formatCurrency(t.grandTotal)}</div></div>
          <div><div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Balance</div><div className={`font-mono font-bold ${t.balance > 0 ? 'text-destructive' : 'text-muted-foreground'}`}>{formatCurrency(t.balance)}</div></div>
        </div>

        <div>
          <h4 className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-2">Line Items ({items.length})</h4>
          <div className="overflow-x-auto border border-border rounded-lg">
            <table className="sb-col-rules w-full text-left text-sm" aria-label="Invoice line items">
              <thead className="bg-muted">
                <tr>
                  <th scope="col" className="table-header border-none pl-3">Description</th>
                  <th scope="col" className="table-header border-none text-center">HSN</th>
                  <th scope="col" className="table-header border-none text-right">Qty</th>
                  <th scope="col" className="table-header border-none text-right">Price</th>
                  <th scope="col" className="table-header border-none text-right pr-3">Total</th>
                </tr>
              </thead>
              <tbody>
                {items.length === 0 ? (
                  <EmptyTableState cols={5}><span className="text-muted-foreground">No line items.</span></EmptyTableState>
                ) : items.map((item, i) => (
                  <tr key={item.id || i} className="border-t border-border">
                    <td className="table-cell pl-3 text-foreground font-medium">{item.description || '—'}</td>
                    <td className="table-cell text-center font-mono text-muted-foreground">{item.hsn || '—'}</td>
                    <td className="table-cell text-right font-mono text-muted-foreground">{String(item.quantity)} {item.unit}</td>
                    <td className="table-cell text-right font-mono text-muted-foreground">{formatCurrency(Number(item.price) || 0)}</td>
                    <td className="table-cell text-right pr-3 font-mono font-semibold text-foreground">{formatCurrency(item.manualTotal !== undefined && item.manualTotal !== null && String(item.manualTotal) !== '' ? Number(item.manualTotal) : (Number(item.quantity) || 0) * (Number(item.price) || 0))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {inv.notes && (
          <div>
            <h4 className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-1">Notes</h4>
            <div className="p-3 bg-muted/50 rounded-lg text-sm text-foreground whitespace-pre-wrap">{inv.notes}</div>
          </div>
        )}

        <div>
          <h4 className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-1">Payment History</h4>
          {Array.isArray((inv as Invoice & { payments?: Array<{ date: string; amount: number; mode?: string }> }).payments) && ((inv as Invoice & { payments?: Array<{ date: string; amount: number; mode?: string }> }).payments || []).length > 0 ? (
            <ul className="space-y-1 mb-2">
              {(inv as Invoice & { payments?: Array<{ date: string; amount: number; mode?: string }> }).payments!.map((p, i) => (
                <li key={`${p.date}-${p.amount}-${i}`} className="flex items-center justify-between text-xs p-2 bg-muted/30 rounded">
                  <span className="text-muted-foreground font-mono">{formatDate(p.date)}</span>
                  <span className="text-muted-foreground font-medium">{p.mode || '—'}</span>
                  <span className="font-mono font-semibold text-primary">{formatCurrency(p.amount)}</span>
                </li>
              ))}
            </ul>
          ) : null}
          <div className="p-3 bg-muted/50 rounded-lg text-sm space-y-1">
            <div className="flex justify-between"><span className="text-muted-foreground">Grand Total</span><span className="font-mono font-semibold text-foreground">{formatCurrency(t.grandTotal)}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Amount Paid</span><span className="font-mono font-semibold text-primary">{formatCurrency(inv.amountPaid || 0)}</span></div>
            <div className="flex justify-between border-t border-border pt-1 mt-1"><span className="text-muted-foreground font-semibold">Balance Due</span><span className="font-mono font-bold text-destructive">{formatCurrency(t.balance)}</span></div>
          </div>
        </div>

        {Array.isArray(inv.reminderLog) && inv.reminderLog.length > 0 && (
          <div>
            <h4 className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-1">Reminder History ({inv.reminderLog.length})</h4>
            <ul className="space-y-1 text-xs text-muted-foreground">
              {inv.reminderLog.map((r, i) => (
                <li key={`${r.date}-${i}`} className="flex items-center gap-2 p-2 bg-muted/30 rounded">
                  <i className="fa-solid fa-bell text-[var(--sb-warning-ink)]" aria-hidden="true"></i>
                  <span className="font-mono">{formatDate(r.date)}</span>
                  <span className="text-foreground">{r.method || 'reminder'} — sent by {r.sentBy || '—'}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="flex items-center justify-end gap-2 pt-3 border-t border-border">
          <button type="button" onClick={onClose} className="btn-secondary text-sm px-4 py-2 shadow-sm">Close</button>
          <button type="button" onClick={() => { onOpenPreview(inv); onClose(); }} className="btn-primary text-sm px-4 py-2 shadow-sm flex items-center"><Icons.FileText size={14} className="mr-2" /> Open in Preview</button>
        </div>
      </div>
    </Modal>
  );
}
