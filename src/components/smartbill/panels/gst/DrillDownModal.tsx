'use client';
import React, { useRef } from 'react';
import { Icons } from '@/components/Common';
import { useFocusTrap } from '@/hooks';
import { formatCurrency, formatDate, getCachedTotals } from '@/utils';
import type { Invoice } from '@/types';

interface DrillDownModalProps {
  drillDown: { open: boolean; title: string; taxHead: 'cgst' | 'sgst' | 'igst' | '' };
  drillDownInvoices: Invoice[];
  onClose: () => void;
}

export default function DrillDownModal(props: DrillDownModalProps) {
  const { drillDown, drillDownInvoices, onClose } = props;
  const modalRef = useRef<HTMLDivElement>(null);
  useFocusTrap(modalRef, drillDown.open);
  if (!drillDown.open) return null;
  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-[var(--z-modal)] p-4 modal-backdrop animate-fade-in" role="dialog" aria-modal="true" aria-labelledby="drill-down-title" onClick={onClose}>
      <div ref={modalRef} className="bg-card rounded-2xl shadow-xl w-full max-w-4xl min-[1920px]:max-w-5xl min-[2560px]:max-w-6xl max-h-[80vh] flex flex-col" onClick={e => e.stopPropagation()} onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}>
        <div className="p-5 border-b border-border flex justify-between items-center bg-muted/50">
          <h3 id="drill-down-title" className="font-bold text-foreground text-base">{drillDown.title}</h3>
          <button type="button" onClick={onClose} className="text-muted-foreground hover:text-muted-foreground min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg hover:bg-secondary" aria-label="Close"><i className="fa-solid fa-xmark" aria-hidden="true"></i></button>
        </div>
        <div className="flex-1 overflow-auto p-4">
          {drillDownInvoices.length === 0 ? (
            <div className="py-12 text-center flex flex-col items-center"><div className="w-12 h-12 rounded-xl bg-secondary flex items-center justify-center mb-3"><Icons.Search size={22} className="text-muted-foreground" /></div><h4 className="text-sm font-semibold text-muted-foreground mb-1">No invoices found for this tax head</h4><p className="text-xs text-muted-foreground max-w-xs">No invoices matched this tax head in the current period. Try a different period or tax head.</p></div>
          ) : (
            <table className="sb-col-rules w-full text-left text-sm" aria-label="Drill-down invoices">
              <thead className="sticky top-0 bg-card z-[var(--z-sticky)]">
                <tr><th scope="col" className="table-header border-none">Date</th><th scope="col" className="table-header border-none">Inv No.</th><th scope="col" className="table-header border-none">Party</th><th scope="col" className="table-header text-right border-none">Taxable</th><th scope="col" className="table-header text-right border-none">CGST</th><th scope="col" className="table-header text-right border-none">SGST</th><th scope="col" className="table-header text-right border-none">IGST</th></tr>
              </thead>
              <tbody>
                {drillDownInvoices.map(inv => { const t = inv._totals || getCachedTotals(inv); return (
                  <tr key={inv.id} className="border-b border-border hover:bg-muted/50">
                    <td className="px-3 py-2 font-mono text-muted-foreground whitespace-nowrap">{formatDate(inv.date)}</td>
                    <td className="px-3 py-2 font-mono text-muted-foreground">{inv.invoiceNumber || 'Draft'}</td>
                    <td className="px-3 py-2 text-muted-foreground truncate max-w-[200px]">{inv.buyerName || '—'}</td>
                    <td className="px-3 py-2 text-right font-mono text-muted-foreground">{formatCurrency(t.taxableAmount)}</td>
                    <td className="px-3 py-2 text-right font-mono text-muted-foreground">{formatCurrency(t.totalCgst)}</td>
                    <td className="px-3 py-2 text-right font-mono text-muted-foreground">{formatCurrency(t.totalSgst)}</td>
                    <td className="px-3 py-2 text-right font-mono text-muted-foreground">{formatCurrency(t.totalIgst)}</td>
                  </tr>
                ); })}
              </tbody>
            </table>
          )}
        </div>
        <div className="p-3 border-t border-border bg-muted/50 text-xs text-muted-foreground font-medium text-center">
          Showing {drillDownInvoices.length} invoice{drillDownInvoices.length === 1 ? '' : 's'} (capped at 100 for performance)
        </div>
      </div>
    </div>
  );
}
