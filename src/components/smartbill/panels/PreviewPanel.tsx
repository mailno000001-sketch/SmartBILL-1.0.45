'use client';
// separate Webpack chunk fetched only when the user visits the Preview tab.
import React from 'react';
import { Icons } from '@/components/Common';
import { uuid, generateNextInvoiceNumber, todayISO } from '@/utils';
import {
  renderSingleInvoicePageMarkup,
  renderAccountLedgerStatementMarkup,
  type AccountLedgerStatementData,
} from './PrintEnginePanel';
import type {
  Invoice,
  InvoiceItem,
  InvoiceTotals,
  Company,
} from '@/types';

export interface PreviewPanelProps {
  previewMode: string;
  invoice: Invoice;
  invoiceTotals: InvoiceTotals;
  paginatedItems: InvoiceItem[][];
  consolidatedInvoiceData: Partial<Invoice> | null;
  consolidatedTotals: InvoiceTotals | null;
  consolidatedPaginatedItems: InvoiceItem[][];
  partyStatementData: unknown;
  activeCompany: Company;
  companies: Record<string, Company>;
  handlePrint: () => void;
  exportToExcel: () => void;
  isExporting: boolean;
  saveToLedger: (_saveAsNew?: boolean, _forceSave?: boolean) => void;
  isSaving: boolean;
  navigateTo: (_tab: string, _opts?: { force?: boolean }) => void;
  setInvoice: React.Dispatch<React.SetStateAction<Invoice>>;
  confirmAction: (_msg: string, _onConfirm: () => void, _extraData?: unknown, _requireText?: string | null) => void;
  isDirty?: boolean;
  setIsDirty?: (_value: boolean) => void;
  showToast: (_msg: string, _type?: string, _opts?: { retryAction?: () => void; retryLabel?: string; persistent?: boolean; undoAction?: () => void; undoLabel?: string }) => void;
}

function PreviewPanel(props: PreviewPanelProps) {
  const {
    previewMode,
    invoice,
    invoiceTotals,
    paginatedItems,
    consolidatedInvoiceData,
    consolidatedTotals,
    consolidatedPaginatedItems,
    partyStatementData,
    activeCompany,
    companies,
    handlePrint,
    exportToExcel,
    isExporting,
    saveToLedger,
    isSaving,
    navigateTo,
    setInvoice,
    confirmAction,
    isDirty,
    setIsDirty,
    showToast,
  } = props;

  let pagesToRender: Array<{ invoiceSource: Invoice; totals: InvoiceTotals; pages: InvoiceItem[][] }> = [];
  if (previewMode === 'consolidated') { if (consolidatedInvoiceData) pagesToRender = [{ invoiceSource: consolidatedInvoiceData as Invoice, totals: consolidatedTotals as InvoiceTotals, pages: consolidatedPaginatedItems }]; else pagesToRender = []; }
  else if (previewMode !== 'statement') { pagesToRender = [{ invoiceSource: invoice, totals: invoiceTotals, pages: paginatedItems }]; }
  const [zoom, setZoom] = React.useState(1);
  return (
<div className="space-y-4 animate-fade-in">
<div className="no-print flex justify-between items-center card !p-4 overflow-x-auto gap-4 shadow-sm border border-border rounded-xl">
<div className="flex items-center space-x-3">
<div className="flex flex-col shrink-0">
<span className="text-xs text-muted-foreground font-bold uppercase tracking-widest whitespace-nowrap">Preview Engine</span>
<span className="text-sm font-semibold text-foreground capitalize whitespace-nowrap">Mode: {previewMode}</span>
</div>
<div className="flex items-center gap-1 ml-4 border-l border-border pl-3">
<button type="button" onClick={() => setZoom(z => Math.max(0.5, z - 0.1))} className="w-9 h-9 rounded-lg border border-border hover:bg-muted flex items-center justify-center text-muted-foreground" aria-label="Zoom out"><i className="fa-solid fa-minus text-xs" aria-hidden="true"></i></button>
<span className="text-xs font-mono font-semibold text-muted-foreground w-12 text-center">{Math.round(zoom * 100)}%</span>
<button type="button" onClick={() => setZoom(z => Math.min(2, z + 0.1))} className="w-9 h-9 rounded-lg border border-border hover:bg-muted flex items-center justify-center text-muted-foreground" aria-label="Zoom in"><i className="fa-solid fa-plus text-xs" aria-hidden="true"></i></button>
<button type="button" onClick={() => setZoom(1)} className="text-xs font-semibold text-muted-foreground hover:text-muted-foreground px-2" aria-label="Reset zoom">Reset</button>
</div>
</div>
<div className="flex space-x-3 shrink-0">
<button type="button" onClick={handlePrint} className="bg-card text-muted-foreground border border-border hover:bg-muted px-4 py-2 rounded-lg font-medium transition-colors flex items-center shadow-sm"><Icons.FileText size={16} className="mr-2" /> Print / PDF</button>
{previewMode === 'single' && <button type="button" onClick={exportToExcel} disabled={isExporting} className="bg-card text-primary px-4 py-2 rounded-lg font-medium transition-colors flex items-center border border-border hover:border-primary/20 hover:bg-primary/10 shadow-sm disabled:opacity-70">{isExporting ? <Icons.Loader size={16} className="mr-2 animate-spin" /> : <Icons.FileText size={16} className="mr-2" />} Save Excel</button>}
{previewMode === 'single' && <button type="button" onClick={() => {  const doDuplicate = () => { setInvoice({...invoice, id: uuid(), invoiceNumber: generateNextInvoiceNumber(activeCompany.ledger, { preferredPrefix: invoice.transactionType === 'credit_note' ? 'CR-' : invoice.transactionType === 'debit_note' ? 'DR-' : invoice.transactionType === 'purchase' ? 'PUR-' : invoice.transactionType === 'quotation' ? 'QUO-' : invoice.transactionType === 'challan' ? 'DC-' : 'INV-' }), date: todayISO(), dueDate: '', amountPaid: 0, irn: undefined, ewayBillNo: '', ackNo: undefined, ackDate: undefined}); setIsDirty?.(false); navigateTo('edit', { force: true }); showToast('Invoice duplicated! IRN and e-Way Bill number cleared for the new copy.'); }; if (isDirty) confirmAction('Duplicate this invoice into the editor? Unsaved changes will be lost.', doDuplicate); else doDuplicate(); }} className="bg-card text-[var(--sb-warning-ink)] px-4 py-2 rounded-lg font-medium transition-colors flex items-center border border-border hover:border-[color-mix(in_oklch,var(--sb-warning)_20%,transparent)] hover:bg-[var(--sb-warning-soft)] shadow-sm"><Icons.Clone size={16} className="mr-2" /> Duplicate</button>}
{previewMode === 'single' && <button type="button" onClick={() => saveToLedger(false)} disabled={isSaving} className="btn-secondary px-5 py-2 rounded-lg font-medium transition-colors flex items-center shadow-sm disabled:opacity-70 disabled:cursor-not-allowed">
{isSaving ? <Icons.Loader size={16} className="mr-2 animate-spin" /> : <Icons.BookOpen size={16} className="mr-2" />} Save <kbd className="ml-2 text-xs opacity-70 font-mono border border-current px-1.5 py-0.5 rounded">{typeof navigator !== 'undefined' && /Mac|iPod|iPhone|iPad/.test(navigator.userAgent) ? '⌘' : 'Ctrl'}S</kbd>
</button>}
</div>
</div>
<div className="flex flex-col items-center space-y-6">
{previewMode === 'statement' && partyStatementData ? ( renderAccountLedgerStatementMarkup(partyStatementData as AccountLedgerStatementData, activeCompany)
) : previewMode === 'consolidated' && !consolidatedInvoiceData ? ( <div className="card p-6 w-full max-w-2xl text-center p-10 text-muted-foreground font-medium">Please select invoices from the Ledger to generate a consolidated statement.</div>
) : pagesToRender.length > 0 ? (
pagesToRender.map((doc, docIdx) => (
<React.Fragment key={`doc_${docIdx}`}>
<div style={{ overflow: 'auto', width: '100%', display: 'flex', justifyContent: 'center' }}>
<div style={{ transform: `scale(${zoom})`, transformOrigin: 'top center', transition: 'transform 0.2s ease' }}>
{doc.pages.map((pageItems, pageIdx) => ( <React.Fragment key={`doc_${docIdx}_page_${pageIdx}`}>{renderSingleInvoicePageMarkup(doc.invoiceSource, doc.totals, pageItems, pageIdx, doc.pages.length, { companies, activeCompany, previewMode })}</React.Fragment> ))}
</div>
</div>
</React.Fragment>
))
) : ( <div className="card p-6 w-full max-w-2xl text-center p-10 text-muted-foreground font-medium">Please select a party from the Ledger to generate a statement.</div> )}
</div>
</div>
  );
}

export default React.memo(PreviewPanel);
