'use client';

import React, { useState } from 'react';
import { Icons, EmptyState, EmptyTableState } from '@/components/Common';
import { uuid, safeNum, todayISO, formatDate } from '@/utils';
import type { Company, PurchaseOrder, Invoice } from '@/types';

interface PurchaseOrdersPanelProps {
  activeCompany: Company;
  updateActiveCompanyFn: (_fn: (_cur: Company) => Partial<Company> | null) => void;
  showToast: (_msg: string, _type?: string, _opts?: { retryAction?: () => void; retryLabel?: string; persistent?: boolean; undoAction?: () => void; undoLabel?: string }) => void;
  confirmAction: (_msg: string, _onConfirm: () => void, _extraData?: unknown, _requireText?: string | null) => void;
}

export function PurchaseOrdersPanel({ activeCompany, updateActiveCompanyFn, showToast }: PurchaseOrdersPanelProps) {
  const [showPoForm, setShowPoForm] = useState(false);
  const [poForm, setPoForm] = useState({ vendor: '', poNumber: '', vendorInvoiceNo: '', grnNumber: '' });

  const purchaseOrders: PurchaseOrder[] = activeCompany?.purchaseOrders || [];

  const handleCreatePO = () => {
    if (!poForm.vendor.trim()) { showToast('Vendor name is required.', 'error'); return; }
    const newPO: PurchaseOrder = {
      id: uuid(),
      poNumber: poForm.poNumber || `PO-${String(purchaseOrders.length + 1).padStart(4, '0')}`,
      date: todayISO(),
      vendor: poForm.vendor.trim(),
      items: [],
      status: 'draft',
    };
    updateActiveCompanyFn(cur => ({ purchaseOrders: [...(cur.purchaseOrders || []), newPO] }));
    showToast(`Purchase Order ${newPO.poNumber} created.`, 'success');
    setPoForm({ vendor: '', poNumber: '', vendorInvoiceNo: '', grnNumber: '' });
    setShowPoForm(false);
  };

  const handleUpdatePOStatus = (poId: string, status: PurchaseOrder['status'], extra?: Partial<PurchaseOrder>) => {
    updateActiveCompanyFn(cur => ({
      purchaseOrders: (cur.purchaseOrders || []).map((po: PurchaseOrder) =>
        po.id === poId ? { ...po, status, ...extra } : po
      ),
    }));
    showToast(`PO status updated to: ${status}.`);
  };

  const handleMatchInvoice = (po: PurchaseOrder) => {
    const ledger = (activeCompany?.ledger || []) as Invoice[];
    const matchingInvoices = ledger.filter(inv =>
      (inv.transactionType || 'sale') === 'purchase' &&
      inv.sellerName === po.vendor
    );
    if (matchingInvoices.length === 0) {
      showToast(`No purchase invoice found for vendor "${po.vendor}". Record a vendor bill first.`, 'error');
      return;
    }
    const latest = matchingInvoices[0];
    handleUpdatePOStatus(po.id, 'invoiced', { vendorInvoiceNo: latest.invoiceNumber });
    showToast(`PO ${po.poNumber} matched to invoice ${latest.invoiceNumber || '(no #)'}.`, 'success');
  };

  return (
    <div className="space-y-4 animate-fade-in">

      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 pb-2 border-b border-border">
        <h2 className="section-title text-lg"><Icons.FileText className="mr-3 text-primary" /> Purchase Orders &amp; GRN</h2>
        <button type="button" onClick={() => setShowPoForm(!showPoForm)} className="btn-primary text-sm">
          <Icons.Plus size={16} className="mr-2" /> New Purchase Order
        </button>
      </div>

      <div id="po-panel-grn" role="tabpanel" aria-label="Purchase orders and GRN" tabIndex={0} className="focus:outline-none">
        {showPoForm && (
          <div className="card p-6 animate-fade-in">
            <h3 className="text-sm font-semibold border-b border-border pb-3 mb-4 text-foreground uppercase tracking-wider">New Purchase Order</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="po-vendor">Vendor *</label>
                <input id="po-vendor" type="text" value={poForm.vendor} onChange={e => setPoForm(f => ({ ...f, vendor: e.target.value }))} className="input-field" placeholder="Vendor name" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="po-number">PO Number (optional)</label>
                <input id="po-number" type="text" value={poForm.poNumber} onChange={e => setPoForm(f => ({ ...f, poNumber: e.target.value }))} className="input-field font-mono" placeholder="Auto-generated if blank" />
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 mt-4">
              <button type="button" onClick={() => setShowPoForm(false)} className="btn-secondary">Cancel</button>
              <button type="button" onClick={handleCreatePO} className="btn-primary"><Icons.Check size={16} className="mr-2" /> Create PO</button>
            </div>
          </div>
        )}

        <div className="card p-0 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="sb-col-rules w-full text-sm">
                <thead>
                  <tr className="bg-muted border-b border-border">
                    <th scope="col" className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">PO #</th>
                    <th scope="col" className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Date</th>
                    <th scope="col" className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Vendor</th>
                    <th scope="col" className="text-center px-4 py-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Status</th>
                    <th scope="col" className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">GRN #</th>
                    <th scope="col" className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Vendor Inv #</th>

                    <th scope="col" className="text-right px-4 py-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Amount</th>
                    <th scope="col" className="text-right px-4 py-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {purchaseOrders.length === 0 ? (
                    <EmptyTableState cols={8}>
                      <EmptyState
                        icon={<Icons.FileText size={48} />}
                        title="No purchase orders yet"
                        description="Create POs → receive goods (GRN) → match vendor invoice. 3-way match prevents overbilling."
                        action={<button type="button" onClick={() => setShowPoForm(true)} className="btn-primary text-sm">New Purchase Order</button>}
                      />
                    </EmptyTableState>
                  ) : purchaseOrders.map((po, idx) => (
                    <tr key={po.id} className={`border-b border-border ${idx % 2 === 1 ? 'bg-muted/30' : ''}`}>
                      <td className="px-4 py-3 font-mono font-semibold text-foreground">{po.poNumber}</td>
                      <td className="px-4 py-3 font-mono text-xs text-muted-foreground">{formatDate(po.date)}</td>
                      <td className="px-4 py-3 text-foreground">{po.vendor}</td>
                      <td className="px-4 py-3 text-center"><span className={`text-xs font-bold uppercase tracking-wider px-2 py-0.5 rounded ${po.status === 'draft' ? 'badge-neutral' : po.status === 'sent' ? 'badge-info' : po.status === 'received' ? 'badge-warning' : 'badge-success'}`}>{po.status}</span></td>
                      <td className="px-4 py-3 font-mono text-xs text-muted-foreground">{po.grnNumber || '—'}</td>
                      <td className="px-4 py-3 font-mono text-xs text-muted-foreground">{po.vendorInvoiceNo || '—'}</td>

                      <td className="px-4 py-3 text-right font-mono text-xs">{(() => { const items = po.items || []; const amt = items.reduce((s, it) => s + safeNum(it.qty) * safeNum(it.price), 0); return amt > 0 ? `₹${amt.toLocaleString('en-IN')}` : '—'; })()}</td>
                      <td className="px-4 py-3 text-right">
                        {po.status === 'draft' && <button type="button" onClick={() => handleUpdatePOStatus(po.id, 'sent')} className="text-xs font-semibold text-primary hover:text-primary/80 px-2 py-1 rounded hover:bg-muted transition-colors min-h-[28px]">Mark Sent</button>}
                        {po.status === 'sent' && <button type="button" onClick={() => handleUpdatePOStatus(po.id, 'received', {  grnNumber: `GRN-${String(purchaseOrders.findIndex(p => p.id === po.id) + 1).padStart(6, '0')}-${Date.now().toString(36).slice(-4)}`, grnDate: todayISO() })} className="text-xs font-semibold text-[var(--sb-warning-ink)] hover:text-[var(--sb-warning-ink)] px-2 py-1 rounded hover:bg-[var(--sb-warning-soft)] transition-colors min-h-[28px]">Record GRN</button>}
                        {po.status === 'received' && <button type="button" onClick={() => handleMatchInvoice(po)} className="text-xs font-semibold text-primary hover:text-primary px-2 py-1 rounded hover:bg-primary/10 transition-colors min-h-[28px]">Match Invoice</button>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
        </div>
      </div>
    </div>
  );
}
