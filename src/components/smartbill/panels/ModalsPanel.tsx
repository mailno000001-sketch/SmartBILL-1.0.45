'use client';
import React from 'react';
import { Icons, AutoTextarea, DateInput, NumberInput } from '@/components/Common';
import Modal from '@/components/Common/Modal';
import {
  formatCurrency,
  formatDate,
  safeNum,
  round2,
  uuid,
  generateNextInvoiceNumber,
  deepClone,
  getInvoiceTotals,
  todayISO,
  dateToLocalISO,
  csvSanitize, formatDateTime, normalizeDate } from '@/utils';
import { validateFileUpload } from '@/services';
import type {
  Invoice,
  Company,
  ConfirmDialogState,
  PaymentModalState,
  ReminderModalState,
  Product,
  AuditAction,
} from '@/types';
import ThemedSelect from '@/components/Common/ThemedSelect';
import { useModalStore } from '../useModalStore';

interface ExportModalState {
  open: boolean;
  ledger: boolean;
  parties: boolean;
  products: boolean;
  companySettings: boolean;
}

interface CustomResetState {
  open: boolean;
  type: string;
  year: string;
  month: string;
  startDate: string;
  endDate: string;
}

interface CsvPreview {
  header: string[];
  rows: Record<string, string>[];
  total: number;
  all: Record<string, string>[];
}

interface CsvImportState {
  open: boolean;
  kind: string;
  preview: unknown;
  error: unknown;
}

interface RecurringModalState {
  open: boolean;
  invoice: Invoice | null;
  frequency: string;
  count: number;
  startDate: string;
}

interface BackupPromptState {
  open: boolean;
  onConfirm: (() => void) | null;
}

interface FyArchiveSnapshot {
  year: string;
  ledger: Invoice[];
  archivedAt?: number;
  activeCompanyId?: string;
  counts?: {
    companies?: number;
    invoices?: number;
    expenses?: number;
  };
  companies?: Record<string, { name?: string } | undefined>;
}

export interface ModalsPanelProps {
  confirmDialog?: ConfirmDialogState | null;
  setConfirmDialog?: React.Dispatch<React.SetStateAction<ConfirmDialogState | null>>;
  paymentModal?: PaymentModalState | null;
  setPaymentModal?: React.Dispatch<React.SetStateAction<PaymentModalState | null>>;
  reminderModal?: ReminderModalState | null;
  setReminderModal?: React.Dispatch<React.SetStateAction<ReminderModalState | null>>;
  exportModalState?: ExportModalState;
  setExportModalState?: React.Dispatch<React.SetStateAction<ExportModalState>>;
  customResetState?: CustomResetState;
  setCustomResetState?: React.Dispatch<React.SetStateAction<CustomResetState>>;
  fyViewArchive?: FyArchiveSnapshot | null;
  setFyViewArchive?: React.Dispatch<React.SetStateAction<FyArchiveSnapshot | null>>;
  csvImportState?: CsvImportState;
  setCsvImportState?: React.Dispatch<React.SetStateAction<CsvImportState>>;
  recurringModal?: RecurringModalState;
  setRecurringModal?: React.Dispatch<React.SetStateAction<RecurringModalState>>;
  backupPromptState?: BackupPromptState;
  setBackupPromptState?: React.Dispatch<React.SetStateAction<BackupPromptState>>;

  showToast: (_msg: string, _type?: string, _opts?: { retryAction?: () => void; retryLabel?: string; persistent?: boolean; undoAction?: () => void; undoLabel?: string }) => void;
  confirmAction: (_msg: string, _onConfirm: () => void, _extraData?: unknown, _requireText?: string | null) => void;
  handleExportDatabase: () => void;
  handleRestoreFyArchive: (_year: string) => void;
  handleSendReminder: () => void;
  executeCustomReset: () => void;
  logAction: (_action: AuditAction, _entity: string, _entityId: string, _entityName: string, _details: string) => void;
  updateActiveCompanyFn: (_fn: (_cur: Company) => Partial<Company> | null) => void;

  activeCompany: Company;
}

function ModalsPanel(props: ModalsPanelProps) {
  const {
    showToast, confirmAction,
    handleExportDatabase, handleRestoreFyArchive, handleSendReminder,
    executeCustomReset, logAction, updateActiveCompanyFn,
    activeCompany,
  } = props;

  const storeConfirmDialog = useModalStore((s) => s.confirmDialog);
  const confirmDialog = props.confirmDialog !== undefined ? props.confirmDialog : storeConfirmDialog;
  const storeSetConfirmDialog = useModalStore((s) => s.setConfirmDialog);
  const setConfirmDialog = props.setConfirmDialog ?? storeSetConfirmDialog;
  const storePaymentModal = useModalStore((s) => s.paymentModal);
  const paymentModal = props.paymentModal !== undefined ? props.paymentModal : storePaymentModal;
  const storeSetPaymentModal = useModalStore((s) => s.setPaymentModal);
  const setPaymentModal = props.setPaymentModal ?? storeSetPaymentModal;
  const storeReminderModal = useModalStore((s) => s.reminderModal);
  const reminderModal = props.reminderModal !== undefined ? props.reminderModal : storeReminderModal;
  const storeSetReminderModal = useModalStore((s) => s.setReminderModal);
  const setReminderModal = props.setReminderModal ?? storeSetReminderModal;
  const storeExportModalState = useModalStore((s) => s.exportModalState);
  const exportModalState = props.exportModalState !== undefined ? props.exportModalState : storeExportModalState;
  const storeSetExportModalState = useModalStore((s) => s.setExportModalState);
  const setExportModalState = props.setExportModalState ?? storeSetExportModalState;
  const storeCustomResetState = useModalStore((s) => s.customResetState);
  const customResetState = props.customResetState !== undefined ? props.customResetState : storeCustomResetState;
  const storeSetCustomResetState = useModalStore((s) => s.setCustomResetState);
  const setCustomResetState = props.setCustomResetState ?? storeSetCustomResetState;
  const storeFyViewArchive = useModalStore((s) => s.fyViewArchive);
  const fyViewArchive = props.fyViewArchive !== undefined ? props.fyViewArchive : storeFyViewArchive;
  const storeSetFyViewArchive = useModalStore((s) => s.setFyViewArchive);
  const setFyViewArchive = props.setFyViewArchive ?? storeSetFyViewArchive;
  const storeCsvImportState = useModalStore((s) => s.csvImportState);
  const csvImportState = props.csvImportState !== undefined ? props.csvImportState : storeCsvImportState;
  const storeSetCsvImportState = useModalStore((s) => s.setCsvImportState);
  const setCsvImportState = props.setCsvImportState ?? storeSetCsvImportState;
  const storeRecurringModal = useModalStore((s) => s.recurringModal);
  const recurringModal = props.recurringModal !== undefined ? props.recurringModal : storeRecurringModal;
  const storeSetRecurringModal = useModalStore((s) => s.setRecurringModal);
  const setRecurringModal = props.setRecurringModal ?? storeSetRecurringModal;
  const storeBackupPromptState = useModalStore((s) => s.backupPromptState);
  const backupPromptState = props.backupPromptState !== undefined ? props.backupPromptState : storeBackupPromptState;
  const storeSetBackupPromptState = useModalStore((s) => s.setBackupPromptState);
  const setBackupPromptState = props.setBackupPromptState ?? storeSetBackupPromptState;

  const [isExporting, setIsExporting] = React.useState(false);

  React.useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (csvImportState?.open) { setCsvImportState({ open: false, kind: csvImportState.kind, preview: null, error: null }); e.preventDefault(); return; }
      if (recurringModal?.open) { setRecurringModal({ open: false, invoice: null, frequency: 'monthly', count: 6, startDate: '' }); e.preventDefault(); return; }
      if (backupPromptState?.open) { setBackupPromptState({ open: false, onConfirm: null }); e.preventDefault(); return; }
      if (confirmDialog && !confirmDialog.requireText) { setConfirmDialog(null); e.preventDefault(); return; }
      if (reminderModal) { setReminderModal(null); e.preventDefault(); return; }
      if (fyViewArchive) { setFyViewArchive(null); e.preventDefault(); return; }
      if (exportModalState?.open) { setExportModalState(prev => ({ ...prev, open: false })); e.preventDefault(); return; }
      if (paymentModal) { setPaymentModal(null); e.preventDefault(); return; }
      if (customResetState?.open) { setCustomResetState(prev => ({ ...prev, open: false })); e.preventDefault(); return; }
    };
    document.addEventListener('keydown', handler, true);
    return () => document.removeEventListener('keydown', handler, true);
  }, [confirmDialog, paymentModal, reminderModal, exportModalState, customResetState, fyViewArchive, csvImportState, recurringModal, backupPromptState, setConfirmDialog, setPaymentModal, setReminderModal, setExportModalState, setCustomResetState, setFyViewArchive, setCsvImportState, setRecurringModal, setBackupPromptState]);

const renderReminderModal = () => {
if (!reminderModal) return null;
const { invoice, method, message, daysOverdue, amountDue } = reminderModal;
const methods = ['Email', 'SMS', 'WhatsApp', 'Manual'];
return (
<Modal
  open
  onClose={() => setReminderModal(null)}
  title={<><i className="fa-solid fa-bell mr-2 text-[var(--sb-warning-ink)]" aria-hidden="true"></i> Send Payment Reminder</>}
  titleId="reminder-modal-title"
  disableEscape
  zIndexClass="z-[var(--z-modal)]"
  maxWidth="lg"
  footer={
    <div className="p-4 bg-muted/50 flex space-x-3 justify-end">
      <div className="eq-row">
        <button type="button" onClick={() => setReminderModal(null)} className="btn-secondary px-6">Cancel</button>
        <button type="button" onClick={() => {  if (!reminderModal.message?.trim()) { showToast('Reminder message cannot be empty.', 'error'); return; } handleSendReminder(); }} className="btn-primary px-6 py-2 rounded-lg font-semibold text-sm flex items-center shadow-sm"><i className="fa-solid fa-paper-plane mr-2" aria-hidden="true"></i> Send Reminder</button>
      </div>
    </div>
  }
>
<div className="p-6 space-y-4">

<div className="bg-muted p-4 rounded-xl border border-border grid grid-cols-2 gap-3">
<div><p className="text-xs font-bold text-muted-foreground uppercase tracking-widest">Invoice No.</p><p className="font-bold text-foreground">{invoice.invoiceNumber || 'Draft'}</p></div>
<div><p className="text-xs font-bold text-muted-foreground uppercase tracking-widest">Party</p><p className="font-bold text-foreground truncate">{invoice.buyerName || '—'}</p></div>
<div><p className="text-xs font-bold text-muted-foreground uppercase tracking-widest">Amount Due</p><p className="font-bold text-destructive tabular-nums">{formatCurrency(amountDue)}</p></div>
<div><p className="text-xs font-bold text-muted-foreground uppercase tracking-widest">Days Overdue</p><p className="font-bold text-[var(--sb-warning-ink)] tabular-nums">{daysOverdue} day{daysOverdue === 1 ? '' : 's'}</p></div>
</div>

<div>
<label className="block text-xs font-semibold text-muted-foreground mb-2 uppercase tracking-wider">Reminder Method</label>
<div className="grid grid-cols-4 gap-2">
{methods.map(mth => (
<label key={mth} className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-bold cursor-pointer transition-colors focus-within:ring-2 focus-within:ring-ring ${method === mth ? 'btn-primary border-primary' : 'bg-card text-muted-foreground border-border hover:bg-muted'}`}>
<input type="radio" name="reminder-method" value={mth} checked={method === mth} onChange={() => setReminderModal({ ...reminderModal, method: mth })} className="sr-only" />
<i className={`fa-solid ${mth === 'Email' ? 'fa-envelope' : mth === 'SMS' ? 'fa-comment-sms' : mth === 'WhatsApp' ? 'fa-brands fa-whatsapp' : 'fa-hand'} text-xs`} aria-hidden="true"></i>
{mth}
</label>
))}
</div>
</div>

<div>
<label className="block text-xs font-semibold text-muted-foreground mb-2 uppercase tracking-wider" htmlFor="modal-reminderMessage">Reminder Message</label>
<AutoTextarea id="modal-reminderMessage" value={message || ''} onChange={e => setReminderModal({ ...reminderModal, message: e.target.value })} className="input-field resize-y" placeholder="Type your reminder message..." />
</div>

<div className="bg-muted/60 border border-border rounded-xl p-4 space-y-3">
<div className="flex items-center gap-2">
<i className="fa-solid fa-bolt text-muted-foreground text-xs" aria-hidden="true"></i>
<p className="text-xs font-bold text-muted-foreground uppercase tracking-widest">Delivery Webhook (optional)</p>
</div>
<div>
<label className="block text-xs font-semibold text-muted-foreground mb-1.5" htmlFor="modal-reminderWebhookUrl">Webhook URL (http/https)</label>
<input id="modal-reminderWebhookUrl" type="url" inputMode="url" autoComplete="off" spellCheck={false} value={reminderModal.webhookUrl || ''} onChange={e => setReminderModal({ ...reminderModal, webhookUrl: e.target.value })} className="input-field text-xs" placeholder="https://your-gateway.example.com/smartbill-reminder (or http://localhost:PORT)" />
</div>
<div>
<label className="block text-xs font-semibold text-muted-foreground mb-1.5" htmlFor="modal-reminderWebhookToken">Authorization token (optional)</label>
<input id="modal-reminderWebhookToken" type="password" autoComplete="off" value={reminderModal.webhookToken || ''} onChange={e => setReminderModal({ ...reminderModal, webhookToken: e.target.value })} className="input-field text-xs" placeholder="Sent as: Authorization: Bearer <token>" />
</div>
<p className="text-[11px] text-muted-foreground leading-5">Your gateway receives a JSON payload (method, subject, message, invoice totals) — it performs the actual Email/SMS/WhatsApp delivery. Leave blank to log reminders locally. Empty tokens never overwrite a saved URL.</p>
</div>

{Array.isArray(invoice.reminderLog) && invoice.reminderLog.length > 0 && (
<div className="bg-[var(--sb-warning-soft)] border border-[color-mix(in_oklch,var(--sb-warning)_20%,transparent)] rounded-lg p-3">
<p className="text-xs font-bold text-[var(--sb-warning-ink)] uppercase tracking-widest mb-2">Previous Reminders ({invoice.reminderLog.length})</p>
<div className="space-y-1.5 max-h-32 overflow-y-auto scrollbar-thin">
{[...invoice.reminderLog].reverse().map((r, i) => (
<div key={i} className="flex items-center justify-between text-xs">
<span className="font-semibold text-[var(--sb-warning-ink)]">
{formatDate(r.date)} · {r.method}

{r.delivery === 'sent' && <span className="ml-1.5 px-1 py-0.5 rounded text-[10px] font-extrabold bg-emerald-500/10 text-emerald-600" title={r.detail || ''}>DELIVERED</span>}
{r.delivery === 'failed' && <span className="ml-1.5 px-1 py-0.5 rounded text-[10px] font-extrabold bg-destructive/10 text-destructive" title={r.detail || ''}>FAILED</span>}
{r.delivery === 'skipped' && <span className="ml-1.5 px-1 py-0.5 rounded text-[10px] font-extrabold bg-muted text-muted-foreground" title={r.detail || ''}>LOCAL</span>}
</span>
<span className="text-[var(--sb-warning-ink)]">by {r.sentBy}</span>
</div>
))}
</div>
</div>
)}
</div>
</Modal>
);
};

const renderFyViewArchiveModal = () => {
if (!fyViewArchive) return null;
const a = fyViewArchive;
return (
<Modal
  open
  onClose={() => setFyViewArchive(null)}
  title={<><i className="fa-solid fa-box-archive mr-2 text-[var(--sb-info-ink)]" aria-hidden="true"></i> Archive: FY {a.year}</>}
  titleId="fy-archive-modal-title"
  disableEscape
  zIndexClass="z-[var(--z-modal)]"
  maxWidth="md"
  footer={
    <div className="p-4 bg-muted/50 flex space-x-3 justify-end">
      <div className="eq-row">
        <button type="button" onClick={() => setFyViewArchive(null)} className="btn-secondary px-6">Close</button>
        <button type="button" onClick={() => { handleRestoreFyArchive(a.year); setFyViewArchive(null); }} className="btn-primary px-6"><i className="fa-solid fa-rotate-left mr-2" aria-hidden="true"></i> Restore</button>
      </div>
    </div>
  }
>
<div className="p-6 space-y-3">
<div className="text-xs text-muted-foreground font-medium">Archived on {formatDateTime(a.archivedAt ?? 0)}</div>
<div className="grid grid-cols-2 gap-3">
<div className="bg-muted p-3 rounded-lg border border-border"><span className="block text-xs font-bold text-muted-foreground uppercase tracking-widest">Companies</span><span className="text-lg font-bold text-foreground tabular-nums">{a.counts?.companies || Object.keys(a.companies || {}).length}</span></div>
<div className="bg-muted p-3 rounded-lg border border-border"><span className="block text-xs font-bold text-muted-foreground uppercase tracking-widest">Invoices</span><span className="text-lg font-bold text-foreground tabular-nums">{a.counts?.invoices || 0}</span></div>
<div className="bg-muted p-3 rounded-lg border border-border"><span className="block text-xs font-bold text-muted-foreground uppercase tracking-widest">Expenses</span><span className="text-lg font-bold text-foreground tabular-nums">{a.counts?.expenses || 0}</span></div>
<div className="bg-muted p-3 rounded-lg border border-border"><span className="block text-xs font-bold text-muted-foreground uppercase tracking-widest">Active Company</span><span className="text-sm font-bold text-foreground truncate">{a.companies?.[a.activeCompanyId ?? '']?.name || '—'}</span></div>
</div>
<p className="text-xs text-muted-foreground font-medium bg-[var(--sb-warning-soft)] border border-[color-mix(in_oklch,var(--sb-warning)_20%,transparent)] rounded-lg p-3">This is a read-only snapshot. Click "Restore" from the Settings list to overwrite live data with this archive.</p>
</div>
</Modal>
);
};

const renderExportModal = () => {
if (!exportModalState.open) return null;
return (
<Modal
  open
  onClose={() => setExportModalState(prev => ({...prev, open: false}))}
  title={<><Icons.Download className="mr-2 text-muted-foreground" /> Export Database</>}
  titleId="export-modal-title"
  disableEscape
  zIndexClass="z-[var(--z-modal)]"
  maxWidth="md"
  footer={
    <div className="p-4 bg-muted/50 flex space-x-3 justify-end">
      <button type="button" onClick={() => setExportModalState(prev => ({...prev, open: false}))} className="btn-secondary flex-1">Cancel</button>
      <button type="button" disabled={isExporting} onClick={() => {  if (isExporting) return; setIsExporting(true); Promise.resolve(handleExportDatabase()).then(() => setIsExporting(false)).catch(() => setIsExporting(false)); }} className="btn-primary flex-1 disabled:opacity-70 disabled:cursor-not-allowed">{isExporting ? <><Icons.Loader size={16} className="mr-2 animate-spin" /> Exporting…</> : <><Icons.Download size={16} className="mr-2" /> Export Now</>}</button>
    </div>
  }
>
<div className="p-6 space-y-4">
<p className="text-sm text-muted-foreground font-medium">Select what you want to include in your backup file:</p>
<div className="space-y-3">
<label className="flex items-center space-x-3 p-3 rounded-xl border border-border cursor-pointer hover:bg-muted transition-colors"><input type="checkbox" checked={exportModalState.ledger} onChange={(e) => setExportModalState(prev => ({...prev, ledger: e.target.checked}))} className="w-4 h-4 rounded border-border text-primary focus:ring-ring cursor-pointer" /><span className="font-medium text-sm text-muted-foreground">Ledger History</span></label>
<label className="flex items-center space-x-3 p-3 rounded-xl border border-border cursor-pointer hover:bg-muted transition-colors"><input type="checkbox" checked={exportModalState.parties} onChange={(e) => setExportModalState(prev => ({...prev, parties: e.target.checked}))} className="w-4 h-4 rounded border-border text-primary focus:ring-ring cursor-pointer" /><span className="font-medium text-sm text-muted-foreground">Saved Parties</span></label>
<label className="flex items-center space-x-3 p-3 rounded-xl border border-border cursor-pointer hover:bg-muted transition-colors"><input type="checkbox" checked={exportModalState.products} onChange={(e) => setExportModalState(prev => ({...prev, products: e.target.checked}))} className="w-4 h-4 rounded border-border text-primary focus:ring-ring cursor-pointer" /><span className="font-medium text-sm text-muted-foreground">Product Registry</span></label>
<label className="flex items-center space-x-3 p-3 rounded-xl border border-border cursor-pointer hover:bg-muted transition-colors"><input type="checkbox" checked={exportModalState.companySettings} onChange={(e) => setExportModalState(prev => ({...prev, companySettings: e.target.checked}))} className="w-4 h-4 rounded border-border text-primary focus:ring-ring cursor-pointer" /><span className="font-medium text-sm text-muted-foreground">Company Settings & Profiles</span></label>
</div>
</div>
</Modal>
);
};

const renderPaymentModal = () => {
if (!paymentModal) return null;
const pmPrevPaid = safeNum((paymentModal as PaymentModalState).prevAmountPaid ?? 0);
const activeTotals = getInvoiceTotals({ ...paymentModal, amountPaid: pmPrevPaid });
const pmTType = paymentModal.transactionType || 'sale';
const isPurchaseFlow = pmTType === 'purchase';
const modalTitle = isPurchaseFlow ? 'Pay Vendor' : 'Record Payment';
const amountLabel = isPurchaseFlow ? 'Payment Amount Paid' : 'Payment Amount Received';
const fullPayLabel = isPurchaseFlow ? 'Mark Fully Paid' : 'Mark Full Payment';
const pmPaymentDate = (paymentModal as Invoice & { paymentDate?: string }).paymentDate || todayISO();
const pmPaymentMode = (paymentModal as Invoice & { paymentMode?: string }).paymentMode || 'Bank';
const setPmPaymentDate = (d: string) => setPaymentModal({ ...paymentModal, paymentDate: d } as PaymentModalState);
const setPmPaymentMode = (m: string) => setPaymentModal({ ...paymentModal, paymentMode: m } as PaymentModalState);
const buildUpdatedInvWithPayment = () => {
  const newPaymentAmt = safeNum(paymentModal.amountPaid);
  const existingAmountPaid = pmPrevPaid;
  const totalPaid = round2(existingAmountPaid + newPaymentAmt);
  const { prevAmountPaid: _pmPrevPaidStrip, ...invFields } = paymentModal as PaymentModalState;
  const prevRev = safeNum((paymentModal as Invoice & { _rev?: number })._rev);
  const updatedInv = { ...invFields, amountPaid: totalPaid, _rev: prevRev + 1, updatedAt: Date.now() } as Invoice & { paymentDate?: string; paymentMode?: string; payments?: Array<{ date: string; amount: number; mode?: string }> };
  updatedInv.paymentDate = pmPaymentDate;
  updatedInv.paymentMode = pmPaymentMode;
  updatedInv._totals = getInvoiceTotals(updatedInv);
  const existingPayments = Array.isArray(updatedInv.payments) ? updatedInv.payments : [];
  updatedInv.payments = [...existingPayments, { date: pmPaymentDate, amount: newPaymentAmt, mode: pmPaymentMode }];
  return updatedInv;
};
const doSave = () => {
  const newPaymentAmt = safeNum(paymentModal.amountPaid);
  if (newPaymentAmt <= 0) { showToast('Please enter a payment amount greater than zero.', 'error'); return; }
  const updatedInv = buildUpdatedInvWithPayment();
  const amtPaid = safeNum(updatedInv.amountPaid);
  const grandTotal = updatedInv._totals?.grandTotal ?? 0;
  if (amtPaid > grandTotal + 0.01) { showToast('Payment cannot exceed the due amount.', 'error'); return; }
  updateActiveCompanyFn(cur => ({ ledger: (cur.ledger || []).map(inv => inv.id === paymentModal.id ? updatedInv : inv) }));
  setPaymentModal(null);
  showToast(isPurchaseFlow ? 'Vendor payment recorded!' : 'Payment recorded successfully!');
  logAction('PAYMENT', 'Invoice', updatedInv.id, updatedInv.invoiceNumber, `Payment of ₹${newPaymentAmt} via ${pmPaymentMode} on ${pmPaymentDate} recorded`);
};
return (
<Modal
  open
  onClose={() => setPaymentModal(null)}
  title={<><Icons.MoneyBill className="mr-2 text-primary" /> {modalTitle}</>}
  titleId="payment-modal-title"
  disableEscape
  zIndexClass="z-[var(--z-modal)]"
  maxWidth="md"
  footer={
    <div className="p-5 bg-muted/50 flex space-x-3 justify-end">
      <div className="eq-row">
        <button type="button" onClick={() => setPaymentModal(null)} className="btn-secondary px-6">Cancel</button>
        <button type="button" onClick={doSave} disabled={safeNum(paymentModal.amountPaid ?? 0) <= 0 || safeNum(paymentModal.amountPaid ?? 0) > activeTotals.balance + 0.01} className="btn-primary px-6 disabled:opacity-50 disabled:cursor-not-allowed">Save Record</button>
      </div>
    </div>
  }
>
<div className="p-6 space-y-5">
<div className="bg-muted p-4 rounded-xl border border-border flex justify-between items-center">
<div><p className="text-xs text-muted-foreground font-semibold uppercase tracking-wider mb-1">{isPurchaseFlow ? 'Bill' : 'Invoice'}</p><p className="font-bold text-foreground">{paymentModal.invoiceNumber || 'Draft'}</p></div>
<div className="text-right"><p className="text-xs text-muted-foreground font-semibold uppercase tracking-wider mb-1">Due Amount</p><p className="font-bold text-destructive text-lg tabular-nums">{formatCurrency(activeTotals.balance)}</p></div>
</div>
<div>
<label htmlFor="payment-amount-input" className="block text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">{amountLabel}</label>
<div className="relative">
<span className="absolute left-4 top-2.5 font-bold text-muted-foreground" aria-hidden="true">₹</span>
<NumberInput id="payment-amount-input" min="0" step="0.01" aria-label={amountLabel} value={paymentModal.amountPaid ?? ''} onChange={(v) => setPaymentModal({...paymentModal, amountPaid: safeNum(v)})} onKeyDown={(e) => { if (e.key === 'Enter') { doSave(); } }} className={`input-field pl-8 font-mono text-lg font-bold shadow-none ${safeNum(paymentModal.amountPaid ?? 0) > activeTotals.balance + 0.01 ? 'border-destructive ring-2 ring-destructive/10' : ''}`} placeholder="0.00" />
</div>

{safeNum(paymentModal.amountPaid ?? 0) > activeTotals.balance + 0.01 && <p className="text-xs text-destructive font-semibold mt-1.5" role="alert">Amount exceeds the due amount of {formatCurrency(activeTotals.balance)}</p>}
</div>

<div className="grid grid-cols-2 gap-3">
<div>
<label htmlFor="payment-date-input" className="block text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1.5">Payment Date</label>
<DateInput id="payment-date-input" value={pmPaymentDate} onChange={(iso) => setPmPaymentDate(iso)} className="text-sm py-2" />
</div>
<div>
<label htmlFor="payment-mode-input" className="block text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1.5">Payment Mode</label>
<ThemedSelect id="payment-mode-input" value={pmPaymentMode} onChange={(e) => setPmPaymentMode(e.target.value)} className="input-field cursor-pointer text-sm py-2">
<option value="Cash">Cash</option>
<option value="UPI">UPI</option>
<option value="Bank Transfer">Bank Transfer</option>
<option value="Cheque">Cheque</option>
<option value="Card">Card</option>
</ThemedSelect>
</div>
</div>
<div className="flex items-center gap-3">

<button type="button" onClick={() => setPaymentModal({...paymentModal, amountPaid: round2(activeTotals.balance)})} className="flex-1 badge-success-strong hover:bg-primary/20 font-semibold text-xs py-2 rounded-lg transition-colors border border-primary/20">{fullPayLabel}</button>
<button type="button" onClick={() => setPaymentModal({...paymentModal, amountPaid: round2(activeTotals.balance / 2)})} className="flex-1 bg-muted text-muted-foreground hover:bg-secondary font-semibold text-xs py-2 rounded-lg transition-colors border border-border">Half</button>
</div>
</div>
</Modal>
);
};

const renderConfirmDialog = () => {
if (!confirmDialog) return null;
return (
<Modal
  open
  role="alertdialog"
  onClose={() => { if (!confirmDialog.requireText) setConfirmDialog(null); }}
  closeOnBackdrop={!confirmDialog.requireText}
  title="Please Confirm"
  titleId="confirm-modal-title"
  describedById="confirm-modal-desc"
  disableEscape
  zIndexClass="z-[var(--z-overlay)]"
  maxWidth="sm"
  footer={
    <div className="p-4 bg-muted/50 eq-row-fill">
      <button type="button" onClick={() => setConfirmDialog(null)} className="btn-secondary">Cancel</button>
      <button type="button" onClick={() => { if (confirmDialog.requireText && confirmDialog.inputText !== confirmDialog.requireText) { return showToast(`Please type ${confirmDialog.requireText} to confirm.`, "error"); }  setConfirmDialog(null); confirmDialog.onConfirm(); }} className={`${confirmDialog.requireText ? 'btn-danger' : 'btn-primary'} shadow-sm rounded-lg font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed`} disabled={!!(confirmDialog.requireText && confirmDialog.inputText !== confirmDialog.requireText)}>Confirm Action</button>
    </div>
  }
>
<div className="p-6">
<div className="w-12 h-12 rounded-full bg-destructive/10 flex items-center justify-center mb-4 mx-auto"><Icons.AlertCircle className="text-destructive" size={24} /></div>
<p id="confirm-modal-desc" className="text-muted-foreground text-center font-medium text-sm mb-4">{confirmDialog.message}</p>
{confirmDialog.requireText && ( <input id="confirm-action-input" type="text" aria-label={`Type ${confirmDialog.requireText} to confirm`} value={confirmDialog.inputText || ''} onChange={(e) => setConfirmDialog(prev => prev ? ({...prev, inputText: e.target.value.toUpperCase()}) : prev)} className="input-field text-center font-bold uppercase tracking-widest" placeholder={`Type ${confirmDialog.requireText}...`} /> )}
</div>
</Modal>
);
};

const renderCustomResetModal = () => {
if (!customResetState.open) return null;
const currentYear = new Date().getFullYear(); const years = [currentYear - 2, currentYear - 1, currentYear, currentYear + 1, currentYear + 2];
return (
<Modal
  open
  onClose={() => setCustomResetState(prev => ({...prev, open: false}))}
  title={<><Icons.Trash className="mr-2 text-[var(--sb-warning-ink)]" /> Custom Date Reset</>}
  titleId="custom-reset-modal-title"
  disableEscape
  zIndexClass="z-[var(--z-modal)]"
  maxWidth="md"
  footer={
    <div className="p-5 bg-muted/50 flex space-x-3 justify-end">
      <div className="eq-row">
        <button type="button" onClick={() => setCustomResetState(prev => ({...prev, open: false}))} className="btn-secondary px-6">Cancel</button>
        <button type="button" onClick={() => { const { type, year, month, startDate, endDate } = customResetState; if (type === 'year' && !year) return showToast("Please select a year.", "error"); if (type === 'month' && !month) return showToast("Please select a month.", "error"); if (type === 'range' && (!startDate || !endDate)) return showToast("Please select both start and end dates.", "error"); confirmAction(`Are you absolutely sure you want to delete all invoices for this ${type}? This cannot be undone.`, () => executeCustomReset(), null, "DELETE"); }} className="btn-danger px-6">Delete Records</button>
      </div>
    </div>
  }
>
<div className="p-6 space-y-5">
<p className="text-sm text-muted-foreground font-medium">Select a timeframe to permanently delete all invoices within that range. This action cannot be undone.</p>
<div className="flex flex-col gap-2">
<label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider" htmlFor="modal-resetType">Reset Type</label>
<ThemedSelect id="modal-resetType" value={customResetState.type} onChange={(e) => setCustomResetState(prev => ({...prev, type: e.target.value}))} className="input-field cursor-pointer">
<option value="range">Custom Date Range</option><option value="month">Specific Month</option><option value="year">Specific Year</option>
</ThemedSelect>
</div>
{customResetState.type === 'range' && (
<div className="grid grid-cols-2 gap-4">
<div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="modal-startDate">Start Date</label><DateInput id="modal-startDate" value={customResetState.startDate} onChange={(iso) => setCustomResetState(prev => ({...prev, startDate: iso}))} /></div>
<div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="modal-endDate">End Date</label><DateInput id="modal-endDate" value={customResetState.endDate} onChange={(iso) => setCustomResetState(prev => ({...prev, endDate: iso}))} /></div>
</div>
)}
{customResetState.type === 'year' && (
<div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="modal-selectYear">Select Year</label><ThemedSelect id="modal-selectYear" value={customResetState.year} onChange={(e) => setCustomResetState(prev => ({...prev, year: e.target.value}))} className="input-field cursor-pointer"><option value="">Select Year...</option>{years.map(y => <option key={y} value={y}>{y}</option>)}</ThemedSelect></div>
)}
{customResetState.type === 'month' && (
<div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="modal-selectMonth">Select Month</label><input id="modal-selectMonth" type="month" value={customResetState.month} onChange={(e) => setCustomResetState(prev => ({...prev, month: e.target.value}))} className="input-field font-mono" /></div>
)}
</div>

{(() => {
  const { type, year, month, startDate, endDate } = customResetState;
  const ledger = activeCompany?.ledger || [];
  const willDelete = ledger.filter(inv => {
    const invDate = inv.date || '';
    if (!invDate) return false;
    if (type === 'year') return year && invDate.substring(0, 4) === year;
    if (type === 'month') { const [y, m] = (month || '').split('-'); return month && invDate.substring(0, 4) === y && invDate.substring(5, 7) === m; }
    if (type === 'range') return startDate && endDate && invDate >= startDate && invDate <= endDate;
    return false;
  });
  if (willDelete.length === 0) return null;
  return (
    <div className="p-4 bg-[var(--sb-warning-soft)] border border-[color-mix(in_oklch,var(--sb-warning)_30%,transparent)] rounded-lg">
      <p className="text-sm font-semibold text-[var(--sb-warning-ink)]">
        <i className="fa-solid fa-triangle-exclamation mr-2" aria-hidden="true"></i>
        {willDelete.length} invoice{willDelete.length === 1 ? '' : 's'} will be permanently deleted.
      </p>
      <p className="text-xs text-[var(--sb-warning-ink)] mt-1">Review carefully — this action cannot be undone.</p>

      <details className="mt-2">
        <summary className="text-xs font-bold text-[var(--sb-warning-ink)] cursor-pointer uppercase tracking-wider">Show first {Math.min(50, willDelete.length)} of {willDelete.length} invoices</summary>
        <ul className="mt-2 max-h-48 overflow-y-auto text-xs text-[var(--sb-warning-ink)] font-mono space-y-0.5">
          {willDelete.slice(0, 50).map(inv => (
            <li key={inv.id} className="flex justify-between gap-3">
              <span className="truncate">{inv.invoiceNumber || 'Draft'} · {formatDate(inv.date) || '—'} · {inv.buyerName || '—'}</span>
              <span className="font-semibold whitespace-nowrap tabular-nums">₹{safeNum(inv._totals?.grandTotal).toFixed(2)}</span>
            </li>
          ))}
          {willDelete.length > 50 && <li className="italic">+ {willDelete.length - 50} more…</li>}
        </ul>
      </details>
    </div>
  );
})()}
</Modal>
);
};

const renderCsvImportModal = () => {
if (!csvImportState.open) return null;
const { kind, preview } = csvImportState; const error = csvImportState.error as string | null | undefined;

const templates = {
parties: 'name,address,gstNo,panNo,udyogAadhaar,bankDetails\nAcme Corp Pvt Ltd,"123 Business Rd, Mumbai, MH",27AAACA1234A1Z5,AAACA1234A,UDYAM-MH-12-3456789,"HDFC Bank, A/C: 1234567890, IFSC: HDFC0001234"',
products: 'description,hsn,price,cgst,sgst,igst\nWeb Hosting Services,998314,2000,9,9,0\nConsulting Services,9983,5000,0,0,18',
invoices: 'invoiceNumber,date,buyerName,buyerGst,grandTotal,amountPaid,gstRate\nINV-1001,2026-07-16,Acme Corp,27AAACA1234A1Z5,11800,0,18',
};
const expectedCols = {
parties: ['name', 'address', 'gstNo', 'panNo', 'udyogAadhaar', 'bankDetails'],
products: ['description', 'hsn', 'price', 'cgst', 'sgst', 'igst'],
invoices: ['invoiceNumber', 'date', 'buyerName', 'buyerGst', 'grandTotal', 'amountPaid'],
};

const downloadTemplate = () => {
const csv = templates[kind as keyof typeof templates];
const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
const url = URL.createObjectURL(blob);
const a = document.createElement('a'); a.href = url; a.download = `smartbill_${kind}_template.csv`;
document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
showToast('Template downloaded.');
};

const parseCsv = (text: string) => {
  const stripped = text.replace(/^\uFEFF/, '');
  const normalized = stripped.replace(/\r\n?/g, '\n');
  text = normalized;
  const rows: string[][] = []; let row: string[] = []; let field = ''; let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) { if (ch === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else inQuotes = false; } else field += ch; }
    else { if (ch === '"') inQuotes = true; else if (ch === ',') { row.push(field); field = ''; } else if (ch === '\n') { row.push(field); rows.push(row); row = []; field = ''; } else if (ch === '\r') {  } else field += ch; }
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows.filter(r => r.length && r.some(c => c.trim() !== ''));
};

const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
const file = e.target.files?.[0]; if (!file) { e.target.value = ''; return; }
let validation;
try {
validation = await validateFileUpload(file, ['text/csv', 'application/vnd.ms-excel'], 5 * 1024 * 1024);
} catch {
setCsvImportState({ ...csvImportState, preview: null, error: 'Failed to validate CSV file.' });
e.target.value = '';
return;
}
if (!validation.valid) { setCsvImportState({ ...csvImportState, preview: null, error: `CSV rejected: ${validation.error}` }); e.target.value = ''; return; }
const reader = new FileReader();
reader.onload = (event) => {
try {
const rawRows = parseCsv(String(event.target?.result ?? ''));
const rows = rawRows.map(row => row.map(csvSanitize));
if (rows.length < 2) { setCsvImportState({ ...csvImportState, preview: null, error: 'CSV must have a header row + at least 1 data row.' }); return; }
const headerLower = rows[0].map(h => h.trim().toLowerCase());
const expected = expectedCols[kind as keyof typeof expectedCols];
const missing = expected.filter((c: string) => !headerLower.includes(c.toLowerCase()));
if (missing.length) { setCsvImportState({ ...csvImportState, preview: null, error: `Missing required columns: ${missing.join(', ')}. Download the template for the correct format.` }); return; }
const dataRows = rows.slice(1).map(r => {
const obj: Record<string, string> = {}; headerLower.forEach((h, i) => { obj[h] = (r[i] || '').trim(); }); return obj;
});
setCsvImportState({ ...csvImportState, preview: { header: headerLower, rows: dataRows.slice(0, 5), total: dataRows.length, all: dataRows }, error: null });
} catch { setCsvImportState({ ...csvImportState, preview: null, error: 'Failed to parse CSV file.' }); }
};
reader.readAsText(file); e.target.value = '';
};

const confirmImport = () => {
if (!preview) return;
const records = (preview as CsvPreview).all;
const g = (r: Record<string, string>, key: string) => { const lk = key.toLowerCase(); return r[lk] !== undefined ? r[lk] : r[key]; };
if (kind === 'parties') {
const newParties = records.map(r => ({ id: uuid(), name: g(r,'name') || '', address: g(r,'address') || '', gstNo: g(r,'gstNo') || '', panNo: g(r,'panNo') || '', udyogAadhaar: g(r,'udyogAadhaar') || '', bankDetails: g(r,'bankDetails') || '' })).filter(p => p.name);
const _existing = (activeCompany.parties || []);
const _existingNames = new Set(_existing.map(p => p.name.toLowerCase()));
const _existingGstins = new Set(_existing.map(p => (p.gstNo || '').toUpperCase()).filter(Boolean));
const deduped = newParties.filter(np => {
  if (_existingNames.has(np.name.toLowerCase())) return false;
  if (np.gstNo && _existingGstins.has(np.gstNo.toUpperCase())) return false;
  _existingNames.add(np.name.toLowerCase());
  if (np.gstNo) _existingGstins.add(np.gstNo.toUpperCase());
  return true;
});
const skipped = newParties.length - deduped.length;
updateActiveCompanyFn(cur => {
  const curExisting = (cur.parties || []);
  const curNames = new Set(curExisting.map(p => p.name.toLowerCase()));
  const curGstins = new Set(curExisting.map(p => (p.gstNo || '').toUpperCase()).filter(Boolean));
  const finalDeduped = deduped.filter(np => {
    if (curNames.has(np.name.toLowerCase())) return false;
    if (np.gstNo && curGstins.has(np.gstNo.toUpperCase())) return false;
    curNames.add(np.name.toLowerCase());
    if (np.gstNo) curGstins.add(np.gstNo.toUpperCase());
    return true;
  });
  return { parties: [...curExisting, ...finalDeduped] };
});
logAction('CREATE', 'Parties', 'csv-import', `${deduped.length} parties`, `CSV import${skipped > 0 ? ` (${skipped} duplicates skipped)` : ''}`);
showToast(`Imported ${deduped.length} parties${skipped > 0 ? `, skipped ${skipped} duplicates.` : '.'}`);
} else if (kind === 'products') {
const newProducts = records.map(r => ({ id: uuid(), description: g(r,'description') || '', hsn: g(r,'hsn') || '', price: safeNum(g(r,'price')), cgst: safeNum(g(r,'cgst')), sgst: safeNum(g(r,'sgst')), igst: safeNum(g(r,'igst')) })).filter(p => p.description) as Product[];
const _existing = (activeCompany.products || []);
const _existingDescs = new Set(_existing.map(p => (p.description || '').toLowerCase()));
const deduped = newProducts.filter(np => {
  if (_existingDescs.has((np.description || '').toLowerCase())) return false;
  _existingDescs.add((np.description || '').toLowerCase());
  return true;
});
const skipped = newProducts.length - deduped.length;
updateActiveCompanyFn(cur => {
  const curExisting = (cur.products || []);
  const curDescs = new Set(curExisting.map(p => (p.description || '').toLowerCase()));
  const finalDeduped = deduped.filter(np => {
    if (curDescs.has((np.description || '').toLowerCase())) return false;
    curDescs.add((np.description || '').toLowerCase());
    return true;
  });
  return { products: [...curExisting, ...finalDeduped] };
});
logAction('CREATE', 'Products', 'csv-import', `${deduped.length} products`, `CSV import${skipped > 0 ? ` (${skipped} duplicates skipped)` : ''}`);
showToast(`Imported ${deduped.length} products${skipped > 0 ? `, skipped ${skipped} duplicates.` : '.'}`);
} else if (kind === 'invoices') {
const sellerSnapshot = { name: activeCompany?.name || '', address: activeCompany?.address || '', gstNo: activeCompany?.gstNo || '', panNo: activeCompany?.panNo || '', udyogAadhaar: activeCompany?.udyogAadhaar || '', bankDetails: activeCompany?.bankDetails || '', logo: activeCompany?.logo || null };
const existingInvoiceNumbers = new Set((activeCompany.ledger || []).map(inv => inv.invoiceNumber).filter(n => n && String(n).trim()));
const newInvoices: Invoice[] = records.map(r => {
const inv: Invoice = { id: uuid(), invoiceNumber: g(r,'invoiceNumber') || '', date: normalizeDate(g(r,'date')) || todayISO(), buyerName: g(r,'buyerName') || '', buyerAddress: '', buyerGst: g(r,'buyerGst') || '', buyerPan: '', buyerUdyam: '', sellerName: sellerSnapshot.name, sellerAddress: sellerSnapshot.address, sellerGst: sellerSnapshot.gstNo, sellerPan: sellerSnapshot.panNo, sellerUdyam: sellerSnapshot.udyogAadhaar, items: [{ id: uuid(), description: 'Imported invoice total', hsn: '', quantity: 1, unit: 'Nos', price: safeNum(g(r,'grandTotal')), cgst: 0, sgst: 0, igst: 0 }], transactionType: 'sale', discountType: 'flat', discount: 0, amountPaid: safeNum(g(r,'amountPaid')), notes: 'Imported via CSV.', bankDetails: sellerSnapshot.bankDetails, terms: '', logo: sellerSnapshot.logo, columns: { hsn: true, cgst: false, sgst: false, igst: false, unit: true }, fields: { placeOfSupply: false, modeOfTransport: false, insurance: false, tcs: false, discount: false, pan: true, udyam: true }, insurance: 0, tcsRate: 0, tcsType: 'percentage', showDeclaration: true, lockTotal: false, lockedGrandTotal: '', currency: 'INR', poNumber: '', placeOfSupply: '', modeOfTransport: '', vehicleNo: '', ewayBillNo: '', dueDate: '', reverseCharge: 'No', tdsAmount: 0, roundOff: 0, itcVerified: false, attachments: [] };
          const gstRateCol = g(r,'gstRate');
          if (gstRateCol) {
            const rate = safeNum(gstRateCol);
            const grandTotal = safeNum(g(r,'grandTotal'));
            if (rate > 0 && grandTotal > 0) {
              const taxable = grandTotal / (1 + rate / 100);
              const taxAmount = grandTotal - taxable;
              const isInter = inv.sellerGst && inv.buyerGst && inv.sellerGst.substring(0, 2) !== inv.buyerGst.substring(0, 2);
              if (isInter) {
                inv.items[0].price = taxable;
                inv.items[0].igst = rate;
                inv.items[0].cgst = 0;
                inv.items[0].sgst = 0;
              } else {
                inv.items[0].price = taxable;
                inv.items[0].cgst = rate / 2;
                inv.items[0].sgst = rate / 2;
                inv.items[0].igst = 0;
              }
              inv.notes = `Imported via CSV. GST ${rate}% (${isInter ? 'IGST' : 'CGST+SGST'}) back-calculated from grand total: taxable ₹${taxable.toFixed(2)}, tax ₹${taxAmount.toFixed(2)}.`;
            }
          } else {
            inv.notes = `Imported via CSV. WARNING: GST not computed — grand total was used as the line-item price. Add a 'gstRate' column to the CSV to back-calculate taxable value + GST split. Review before filing GST returns.`;
          }
inv._totals = getInvoiceTotals(inv); return inv;
}).filter(i => (i.invoiceNumber || i.buyerName) && !existingInvoiceNumbers.has(i.invoiceNumber));
updateActiveCompanyFn(cur => {
  const curExistingNums = new Set((cur.ledger || []).map(inv => inv.invoiceNumber).filter(n => n && String(n).trim()));
  const finalInvoices = newInvoices.filter(i => !curExistingNums.has(i.invoiceNumber));
  return { ledger: [...finalInvoices, ...(cur.ledger || [])] };
});
const skippedCount = records.length - newInvoices.length;
logAction('CREATE', 'Invoices', 'csv-import', `${newInvoices.length} invoices`, `CSV import${skippedCount > 0 ? ` (${skippedCount} duplicates skipped)` : ''}`);
showToast(`Imported ${newInvoices.length} invoices${skippedCount > 0 ? `, skipped ${skippedCount} duplicates.` : '.'}`);
}
setCsvImportState({ open: false, kind, preview: null, error: null });
};

return (
<Modal
  open
  onClose={() => setCsvImportState({ open: false, kind, preview: null, error: null })}
  title={<><Icons.FileCsv className="mr-2 text-primary" /> Import from CSV</>}
  titleId="csv-import-modal-title"
  disableEscape
  zIndexClass="z-[var(--z-overlay)]"
  maxWidth="2xl"
  footer={
    <div className="p-4 bg-muted/50 flex space-x-3 justify-end">
      <div className="eq-row">
        <button type="button" onClick={() => setCsvImportState({ open: false, kind, preview: null, error: null })} className="btn-secondary">Cancel</button>
        <button type="button" onClick={confirmImport} disabled={!preview} className="btn-primary disabled:opacity-50 disabled:cursor-not-allowed"><Icons.Sparkles size={16} className="mr-2" /> Import {preview ? (preview as CsvPreview).total + ' ' + kind : ''}</button>
      </div>
    </div>
  }
>
<div className="p-6 space-y-5">

<div>
<label className="block text-xs font-semibold text-muted-foreground mb-2 uppercase tracking-wider">Import Type</label>
<div className="grid grid-cols-3 gap-2">
{['parties', 'products', 'invoices'].map(k => (
<button key={k} type="button" onClick={() => setCsvImportState({ open: true, kind: k, preview: null, error: null })} className={`px-3 py-2.5 rounded-lg text-sm font-semibold capitalize transition-all border ${kind === k ? 'btn-primary border-primary shadow-sm' : 'bg-card text-muted-foreground border-border hover:border-primary/40 hover:bg-primary/10'}`}>
<i className={`fa-solid fa-${k === 'parties' ? 'users' : k === 'products' ? 'tag' : 'file-invoice'} mr-1.5 text-xs`} aria-hidden="true"></i>{k}
</button>
))}
</div>
</div>
<p className="text-xs text-muted-foreground font-medium">Expected columns: <span className="font-mono text-foreground">{expectedCols[kind as keyof typeof expectedCols].join(', ')}</span></p>
<div className="flex flex-row gap-3">
<label className="cursor-pointer btn-secondary flex-1 justify-center">
<Icons.UploadFile size={16} className="mr-2 text-primary" /> Choose CSV file
<input type="file" accept=".csv,text/csv,application/vnd.ms-excel" className="hidden" onChange={handleFile} />
</label>
<button type="button" onClick={downloadTemplate} className="btn-secondary flex-1 justify-center">
<Icons.Download size={16} className="mr-2 text-muted-foreground" /> Download template
</button>
</div>
{Boolean(error) ? <div className="p-3 bg-[var(--sb-danger-soft)] text-[var(--sb-danger-ink)] rounded-lg flex items-center space-x-2 border border-destructive/20 text-sm font-medium"><Icons.AlertCircle size={16} /> {String(error)}</div> : null}
{Boolean(preview) && (
<div className="space-y-3">
<div className="p-3 badge-success-strong rounded-lg flex items-center justify-between border border-primary/20">
<span className="text-sm font-semibold flex items-center"><Icons.Sparkles size={16} className="mr-2" /> Ready to import {(preview as CsvPreview).total} {kind}</span>
<span className="text-xs font-bold tabular-nums">{(preview as CsvPreview).total} rows</span>
</div>
<div className="border border-border rounded-lg overflow-hidden">
<div className="overflow-x-auto max-h-48">
<table className="sb-col-rules w-full text-left text-xs" aria-label="CSV import preview"><caption className="sr-only">Preview of imported {kind} records from the selected CSV file</caption>
<thead className="bg-muted"><tr>{(preview as CsvPreview).header.map(h => <th scope="col" key={h} className="px-3 py-2 font-semibold text-muted-foreground uppercase tracking-wider whitespace-nowrap">{h}</th>)}</tr></thead>
<tbody>
{(preview as CsvPreview).rows.map((r, i) => (<tr key={i} className="border-t border-border">{(preview as CsvPreview).header.map(h => <td key={h} className="px-3 py-2 text-muted-foreground whitespace-nowrap">{r[h]}</td>)}</tr>))}
{(preview as CsvPreview).total > 5 && <tr><td colSpan={(preview as CsvPreview).header.length} className="px-3 py-2 text-muted-foreground italic text-center">+ {(preview as CsvPreview).total - 5} more rows</td></tr>}
</tbody>
</table>
</div>
</div>
</div>
)}
</div>
</Modal>
);
};

const renderRecurringModal = () => {
if (!recurringModal.open || !recurringModal.invoice) return null;
const { invoice: srcInv, frequency, count, startDate } = recurringModal;

const generateRecurring = () => {
if (!srcInv || !startDate) { showToast('Pick a start date.', 'error'); return; }
const today = todayISO();
if (startDate < today) {
  showToast('Warning: start date is in the past. Back-dated recurring invoices may violate GST Rule 46(b) (sequential numbering). Proceed only if intentional.', 'warning', { persistent: true });
}
const rawCount = safeNum(count);
if (!Number.isInteger(rawCount) || rawCount < 1) {
  showToast('Number of invoices must be a whole number ≥ 1.', 'error'); return;
}
const n = Math.min(36, rawCount);
const newInvoices: Invoice[] = [];
const baseDate = new Date(startDate);
const nextNum = () => generateNextInvoiceNumber([...(activeCompany.ledger || []), ...newInvoices], { preferredPrefix: 'INV-' });
for (let i = 0; i < n; i++) {
const d = new Date(baseDate);
if (frequency === 'weekly') d.setDate(d.getDate() + 7 * i);
else if (frequency === 'monthly') d.setMonth(d.getMonth() + i);
else if (frequency === 'quarterly') d.setMonth(d.getMonth() + 3 * i);
else if (frequency === 'yearly') d.setFullYear(d.getFullYear() + i);
const inv: Invoice & { irn?: string; ackNo?: string; ackDate?: string } = { ...deepClone(srcInv), id: uuid(), invoiceNumber: nextNum(), date: dateToLocalISO(d), dueDate: '', amountPaid: 0, irn: undefined, ewayBillNo: '', ackNo: undefined, ackDate: undefined, dispatchStatus: 'Not Dispatched' };
delete inv._totals; inv._totals = getInvoiceTotals(inv);
newInvoices.push(inv);
}
updateActiveCompanyFn(cur => ({ ledger: [...newInvoices, ...(cur.ledger || [])] }));
showToast(`Generated ${n} recurring invoice${n === 1 ? '' : 's'} (${frequency}).`);
setRecurringModal({ open: false, invoice: null, frequency: 'monthly', count: 6, startDate: '' });
};

const freqLabel = { weekly: 'weekly (every 7 days)', monthly: 'monthly (same day each month)', quarterly: 'quarterly (every 3 months)', yearly: 'yearly (same date each year)' };

const previewCount = Math.max(1, Math.min(36, safeNum(count)));
const previewRows: Array<{ idx: number; date: string; number: string }> = [];
if (srcInv && startDate) {
const baseDate = new Date(startDate);
const existingLedger = (activeCompany.ledger || []);
const firstNum = generateNextInvoiceNumber(existingLedger, { preferredPrefix: 'INV-' });
const match = firstNum.match(/^(.*?)(\d+)$/);
const prefix = match ? match[1] : 'INV-';
const startNum = match ? parseInt(match[2], 10) : 1001;
const tabTag = (typeof window !== 'undefined' && window.sessionStorage) ? (() => { try { return '-' + (window.sessionStorage.getItem('smartbill_tab_tag') || ''); } catch { return ''; } })() : '';
for (let i = 0; i < previewCount; i++) {
const d = new Date(baseDate);
if (frequency === 'weekly') d.setDate(d.getDate() + 7 * i);
else if (frequency === 'monthly') d.setMonth(d.getMonth() + i);
else if (frequency === 'quarterly') d.setMonth(d.getMonth() + 3 * i);
else if (frequency === 'yearly') d.setFullYear(d.getFullYear() + i);
previewRows.push({ idx: i + 1, date: dateToLocalISO(d), number: prefix + String(startNum + i).padStart(4, '0') + tabTag });
}
}

return (
<Modal
  open
  onClose={() => setRecurringModal({ open: false, invoice: null, frequency: 'monthly', count: 6, startDate: '' })}
  title={<><i className="fa-solid fa-arrows-rotate mr-2 text-[var(--sb-info-ink)]" aria-hidden="true"></i> Schedule Recurring Invoice</>}
  titleId="recurring-modal-title"
  disableEscape
  zIndexClass="z-[var(--z-overlay)]"
  maxWidth="md"
  footer={
    <div className="p-4 bg-muted/50 flex space-x-3 justify-end">
      <div className="eq-row">
        <button type="button" onClick={() => setRecurringModal({ open: false, invoice: null, frequency: 'monthly', count: 6, startDate: '' })} className="btn-secondary">Cancel</button>
        <button type="button" onClick={generateRecurring} className="btn-primary"><i className="fa-solid fa-arrows-rotate mr-2 text-xs" aria-hidden="true"></i> Generate</button>
      </div>
    </div>
  }
>
<div className="p-6 space-y-4">
<p className="text-xs text-muted-foreground font-medium">Auto-generate dated copies of this invoice on a schedule.</p>
<div className="p-3 bg-muted rounded-lg border border-border">
<p className="text-xs text-muted-foreground font-semibold uppercase tracking-wider mb-1">Source Invoice</p>
<p className="text-sm font-bold text-foreground">{srcInv.invoiceNumber || 'Draft'} · {srcInv.buyerName || '—'}</p>
<p className="text-xs text-muted-foreground font-medium mt-0.5">{formatCurrency((srcInv._totals || getInvoiceTotals(srcInv)).grandTotal)}</p>
</div>
<div>
<label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="modal-frequency">Frequency</label>
<ThemedSelect id="modal-frequency" value={frequency} onChange={(e) => setRecurringModal(prev => ({...prev, frequency: e.target.value}))} className="input-field cursor-pointer text-sm py-2">
<option value="weekly">Weekly</option>
<option value="monthly">Monthly</option>
<option value="quarterly">Quarterly</option>
<option value="yearly">Yearly</option>
</ThemedSelect>
<p className="text-xs text-muted-foreground mt-1 font-medium">{freqLabel[frequency as keyof typeof freqLabel]}</p>
</div>
<div className="grid grid-cols-2 gap-3">
<div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="modal-startDate-2">Start Date</label><DateInput id="modal-startDate-2" value={startDate} onChange={(iso) => setRecurringModal(prev => ({...prev, startDate: iso}))} className="text-sm py-2" /></div>
<div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="modal-numberOfInvoices">Number of Invoices</label><input id="modal-numberOfInvoices" type="number" min="1" max="36" value={count} onChange={(e) => setRecurringModal(prev => ({...prev, count: safeNum(e.target.value)}))} className="input-field font-mono text-sm py-2" /></div>
</div>
<div className="p-3 bg-[var(--sb-info-soft)] rounded-lg border border-[color-mix(in_oklch,var(--sb-info)_20%,transparent)] flex items-start gap-2">
<i className="fa-solid fa-circle-info text-[var(--sb-info-ink)] text-sm mt-0.5" aria-hidden="true"></i>
<p className="text-xs text-[var(--sb-info-ink)] font-medium leading-5">This will create <span className="font-bold">{previewCount}</span> new invoice{previewCount === 1 ? '' : 's'} with sequential dates + auto-incremented invoice numbers. Each starts unpaid (₹0 received). The source invoice is not modified.</p>
</div>

{previewRows.length > 0 && (
<div className="border border-border rounded-lg overflow-hidden">
<div className="px-3 py-2 bg-muted border-b border-border flex items-center justify-between">
<span className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Preview — {previewRows.length} invoice{previewRows.length === 1 ? '' : 's'} to be created</span>
<span className="text-xs font-bold text-[var(--sb-info-ink)] tabular-nums">{formatCurrency((srcInv._totals || getInvoiceTotals(srcInv)).grandTotal * previewRows.length)} total</span>
</div>
<div className="max-h-36 overflow-y-auto">
<table className="sb-col-rules w-full text-left text-xs" aria-label="Recurring invoice schedule preview"><caption className="sr-only">Preview of dated invoice copies that will be created by the recurring schedule</caption>
<thead className="bg-muted sticky top-0 z-[var(--z-sticky)]"><tr>
<th scope="col" className="px-3 py-1.5 font-semibold text-muted-foreground uppercase tracking-wider w-8">#</th>
<th scope="col" className="px-3 py-1.5 font-semibold text-muted-foreground uppercase tracking-wider">Date</th>
<th scope="col" className="px-3 py-1.5 font-semibold text-muted-foreground uppercase tracking-wider">Invoice Number</th>
<th scope="col" className="px-3 py-1.5 font-semibold text-muted-foreground text-right uppercase tracking-wider">Amount</th>
</tr></thead>
<tbody>
{previewRows.slice(0, 12).map(r => (
<tr key={r.idx} className="border-t border-border">
<td className="px-3 py-1.5 text-muted-foreground font-mono">{r.idx}</td>
<td className="px-3 py-1.5 font-mono text-muted-foreground">{formatDate(r.date)}</td>
<td className="px-3 py-1.5 font-mono font-bold text-foreground">{r.number}</td>
<td className="px-3 py-1.5 text-right font-semibold text-muted-foreground tabular-nums">{formatCurrency((srcInv._totals || getInvoiceTotals(srcInv)).grandTotal)}</td>
</tr>
))}
{previewRows.length > 12 && <tr><td colSpan={4} className="px-3 py-1.5 text-center text-muted-foreground italic">+ {previewRows.length - 12} more</td></tr>}
</tbody>
</table>
</div>
</div>
)}
</div>
</Modal>
);
};

const renderBackupPromptModal = () => {
if (!backupPromptState.open) return null;
return (
<Modal
  open
  onClose={() => setBackupPromptState({ open: false, onConfirm: null })}
  title={<><Icons.Database className="mr-2 text-primary" /> Backup Recommended</>}
  titleId="backup-prompt-modal-title"
  disableEscape
  zIndexClass="z-[var(--z-overlay)]"
  maxWidth="md"
>
<div className="p-6 space-y-4">
<p className="text-sm text-muted-foreground font-medium">You are about to perform a reset. It is highly recommended to download a full JSON backup before proceeding.</p>
<div className="flex flex-col gap-3">
<button type="button" onClick={() => { try {  const cb = backupPromptState.onConfirm; Promise.resolve().then(() => handleExportDatabase()).then(() => { setBackupPromptState({ open: false, onConfirm: null }); if (cb) cb(); }).catch(() => { showToast('Backup failed. Please export manually before proceeding.', 'error'); }); } catch { showToast('Backup failed. Please export manually before proceeding.', 'error'); } }} className="btn-primary w-full"><Icons.Download size={16} className="mr-2"/> Download Backup & Proceed</button>
<button type="button" onClick={() => { const cb = backupPromptState.onConfirm; setBackupPromptState({ open: false, onConfirm: null }); if(cb) cb(); }} className="btn-secondary w-full">Proceed Without Backup</button>
<button type="button" onClick={() => setBackupPromptState({ open: false, onConfirm: null })} className="text-muted-foreground hover:text-muted-foreground text-sm font-semibold py-2">Cancel</button>
</div>
</div>
</Modal>
);
};

return (
<>

{confirmDialog && renderConfirmDialog()}
{exportModalState.open && renderExportModal()}
{paymentModal && renderPaymentModal()}
{customResetState.open && renderCustomResetModal()}
{backupPromptState.open && renderBackupPromptModal()}
{csvImportState.open && renderCsvImportModal()}
{recurringModal.open && recurringModal.invoice && renderRecurringModal()}
{reminderModal && renderReminderModal()}
{fyViewArchive && renderFyViewArchiveModal()}
</>
);
}

export default React.memo(ModalsPanel);
