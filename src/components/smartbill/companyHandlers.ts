'use client';
 
import React, { useCallback, useEffect, useRef } from 'react';
import {
  uuid,
  safeNum,
  formatCurrency,
  dateToLocalISO,
  getCachedTotals,
  getInvoiceTotals,
  FREIGHT_TAXABLE_CALC_VERSION,
  generateNextInvoiceNumber,
  getNewInvoice,
  validateGSTIN,
  validatePAN,
  checkDuplicateInvoice,
  todayISO,
  MS_PER_DAY,
  normalizeForMatching,
  mergeById,
} from '@/utils';
import { saveAutoBackup, idb, invoicesStore, buildBackupPayload, collectBackupKv, getBackupPassphrase } from '@/services';
import type { BackupDirHandle } from '@/services';
import { getReminderWebhookConfig, saveReminderWebhookConfig, dispatchReminderWebhook, isUsableWebhookUrl } from '@/services/reminders';
import { isInvoiceEditLockedElsewhere } from './useInvoiceEditLock';
import { uploadBackup, pruneDriveBackups } from './googleDriveService';
import type { Invoice, Company, InvoiceTotals, Product, ReminderModalState, GdriveState, LedgerFilter, PaymentModalState, ConfirmDialogState, DispatchStatus, AuditAction } from '@/types';
import { applyStockMovementForInvoice, applyStockMovementDeltaForInvoice } from './editorHandlers';
import { pluginRegistry } from '@/services';

export interface CompanyHandlerContext {
  activeCompanyId: string;
  companies: Record<string, Company>;
  activeCompany: Company | Record<string, never>;
  invoice: Invoice;
  invoiceTotals: InvoiceTotals;
  isDirty: boolean;
  isSaving: boolean;
  newCompanyName: string;
  editingCompanyData: Partial<Company>;
  reminderModal: ReminderModalState | null;
  gdriveState: GdriveState;
  backupDirHandle: unknown;
  setActiveCompanyId: React.Dispatch<React.SetStateAction<string>>;
  setCompanies: React.Dispatch<React.SetStateAction<Record<string, Company>>>;
  setInvoice: React.Dispatch<React.SetStateAction<Invoice>>;
  setIsDirty: React.Dispatch<React.SetStateAction<boolean>>;
  setIsSaving: React.Dispatch<React.SetStateAction<boolean>>;
  setNewCompanyName: React.Dispatch<React.SetStateAction<string>>;
  setEditingCompanyId: React.Dispatch<React.SetStateAction<string | null>>;
  setScannedDrafts: React.Dispatch<React.SetStateAction<Invoice[]>>;
  setReminderModal: React.Dispatch<React.SetStateAction<ReminderModalState | null>>;
  setGdriveState: React.Dispatch<React.SetStateAction<GdriveState>>;
  setPaymentModal: React.Dispatch<React.SetStateAction<PaymentModalState | null>>;
  setConfirmDialog: React.Dispatch<React.SetStateAction<ConfirmDialogState | null>>;
  setSelectedInvoiceIds: React.Dispatch<React.SetStateAction<string[]>>;
  setSelectedStatementParty: React.Dispatch<React.SetStateAction<string>>;
  setActiveTemplateId: React.Dispatch<React.SetStateAction<string | null>>;
  setLedgerFilter: React.Dispatch<React.SetStateAction<LedgerFilter>>;
  setPartySearch: React.Dispatch<React.SetStateAction<string>>;
  setProductSearch: React.Dispatch<React.SetStateAction<string>>;
  setEditingPartyId: React.Dispatch<React.SetStateAction<string | null>>;
  setEditingProductId: React.Dispatch<React.SetStateAction<string | null>>;
  setPreviewMode: React.Dispatch<React.SetStateAction<string>>;
   
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- see the comment block above
  setScanStatus: React.Dispatch<React.SetStateAction<any>>;
   
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- see the comment block above
  setMultiScanState: React.Dispatch<React.SetStateAction<any>>;
  setActiveTab: React.Dispatch<React.SetStateAction<string>>;
   
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- see the comment block above
  setShowPartyDropdown?: React.Dispatch<React.SetStateAction<any>>;
  setShowProductDropdown?: React.Dispatch<React.SetStateAction<{ index: number; query: string } | null>>;
  updateActiveCompanyFn: (_fn: (_cur: Company) => Partial<Company> | null) => void;
  syncChannelRef: React.MutableRefObject<BroadcastChannel | null>;
  showToast: (_msg: string, _type?: string, _opts?: { retryAction?: () => void; retryLabel?: string; persistent?: boolean; undoAction?: () => void; undoLabel?: string }) => void;
  confirmAction: (_msg: string, _onConfirm: () => void, _extraData?: unknown, _requireText?: string | null) => void;
  logAction: (_action: AuditAction, _entity: string, _entityId: string, _entityName: string, _details?: string) => void;
}

export function useCompanyHandlers(ctx: CompanyHandlerContext) {
  const {
    activeCompanyId, setActiveCompanyId,
    companies, setCompanies,
    activeCompany, updateActiveCompanyFn,
    invoice, setInvoice, invoiceTotals,
    isDirty, setIsDirty,
    isSaving, setIsSaving,
    newCompanyName, setNewCompanyName,
    editingCompanyData, setEditingCompanyId,
    setScannedDrafts,
    reminderModal, setReminderModal,
    backupDirHandle,
    gdriveState, setGdriveState,
    syncChannelRef,
    setPaymentModal, setConfirmDialog,
    setSelectedInvoiceIds, setSelectedStatementParty, setActiveTemplateId,
    setLedgerFilter, setPartySearch, setProductSearch,
    setEditingPartyId, setEditingProductId,
    setPreviewMode, setScanStatus, setMultiScanState,
    setActiveTab,
    setShowPartyDropdown, setShowProductDropdown,
    showToast, confirmAction, logAction,
  } = ctx;

const handleToggleItcVerified = useCallback((invId: string, current: boolean) => {
const inv = (activeCompany.ledger || []).find(i => i.id === invId);
const invNumber = inv?.invoiceNumber || '';
updateActiveCompanyFn(cur => {
const updatedLedger = (cur.ledger || []).map(inv =>
  inv.id === invId ? { ...inv, itcVerified: !current, _rev: (safeNum((inv as Invoice & { _rev?: number })._rev) || 0) + 1, updatedAt: Date.now() } as Invoice : inv
);
return { ledger: updatedLedger };
});
showToast(!current ? 'Marked as GSTR-2B verified.' : 'Removed GSTR-2B verification.');
logAction('UPDATE', 'Invoice', invId, invNumber, `ITC verification ${!current ? 'enabled' : 'disabled'}`);
}, [activeCompany, updateActiveCompanyFn, showToast, logAction]);

const checkDuplicateInvoiceLocal = useCallback((invoiceToCheck = invoice, ignoreId = null) => checkDuplicateInvoice(invoiceToCheck, activeCompany.ledger || [], ignoreId), [invoice, activeCompany]);

const saveAutoBackupLocal = useCallback(async (currentCompanies: Record<string, Company>) => {
  const passphrase = await getBackupPassphrase();
  return saveAutoBackup(backupDirHandle as BackupDirHandle | null, currentCompanies, passphrase);
}, [backupDirHandle]);

const saveToLedgerRef = useRef<((_saveAsNew?: boolean, _forceSave?: boolean) => Promise<boolean>) | null>(null);
const performSaveReentryRef = useRef(false);

const saveToLedger = useCallback(async (saveAsNew = false, forceSave = false): Promise<boolean> => {
ctx.showToast('Saving invoice...', 'info');
const errors: string[] = [];
if (invoice.date) {
  if (typeof invoice.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(invoice.date)) {
    errors.push('Invoice date must be in YYYY-MM-DD format');
  } else if (isNaN(new Date(invoice.date + 'T00:00:00').getTime())) {
    errors.push('Invoice date is invalid (e.g. month 13 or day 45)');
  }
}
const isSalesTxn = invoice.transactionType === 'sale' || invoice.transactionType === 'debit_note';
if (isSalesTxn && !invoice.buyerName?.trim()) errors.push('Party Name is required for sales invoices');
if (!invoice.invoiceNumber?.trim()) errors.push('Invoice number is required');
if (!invoice.items || invoice.items.length === 0) errors.push('Add at least one item');
if (invoice.items && invoice.items.length > 0) {
  const hasValidItem = invoice.items.some(i => (i.description && i.description.trim()) || safeNum(i.price) > 0 || safeNum(i.quantity) > 0);
  if (!hasValidItem) errors.push('Add at least one item with a description, quantity, or price');
}
const gstinReason = (r: { valid: boolean; format: boolean; checksum: boolean }) =>
  !r.format ? 'format is invalid (should be 15 chars: 2 state + 10 PAN + 1 entity + 1 Z + 1 checksum)'
  : !r.checksum ? 'checksum digit is wrong — verify the GSTIN'
  : 'invalid';
if (invoice.sellerGst) {
  const r = validateGSTIN(invoice.sellerGst);
  if (!r.valid) errors.push(`Seller GSTIN: ${gstinReason(r)}`);
}
if (invoice.buyerGst) {
  const r = validateGSTIN(invoice.buyerGst);
  if (!r.valid) errors.push(`Party GSTIN: ${gstinReason(r)}`);
}
if (invoice.sellerPan && !validatePAN(invoice.sellerPan)) errors.push('Seller PAN format is invalid');
if (invoice.buyerPan && !validatePAN(invoice.buyerPan)) errors.push('Party PAN format is invalid');
if (invoiceTotals.discountAmount > invoiceTotals.subTotal) errors.push('Discount cannot be greater than the subtotal');
if (invoice.items) { for (const item of invoice.items) { if (safeNum(item.quantity) < 0) errors.push(`Quantity cannot be negative for "${(item.description||'item').substring(0,30)}"`); if (safeNum(item.price) < 0) errors.push(`Price cannot be negative for "${(item.description||'item').substring(0,30)}"`); } }
const MAX_TEXT = 2000; const MAX_NAME = 200;
if ((invoice.sellerName||'').length > MAX_NAME) errors.push(`Seller name too long (max ${MAX_NAME} chars)`);
if ((invoice.buyerName||'').length > MAX_NAME) errors.push(`Party name too long (max ${MAX_NAME} chars)`);
if (invoice.items) { for (const item of invoice.items) { if ((item.description||'').length > MAX_TEXT) errors.push(`Item description too long (max ${MAX_TEXT} chars)`); } }
if (invoice.sellerGst && invoice.buyerGst && String(invoice.sellerGst).toUpperCase() === String(invoice.buyerGst).toUpperCase()) errors.push('Seller and Buyer GSTIN cannot be the same (Section 25(4))');
if (invoice.buyerGst && invoice.transactionType === 'sale') { for (const item of invoice.items) { if (!item.hsn || !String(item.hsn).trim()) errors.push(`HSN mandatory for B2B (item: "${(item.description||'').substring(0,30)}")`); } }
if (invoice.buyerGst && invoice.transactionType === 'sale') { const hsnGroups: Record<string, number> = {}; invoice.items.forEach(item => { const hsn = String(item.hsn || '').trim(); if (!hsnGroups[hsn]) hsnGroups[hsn] = 0; hsnGroups[hsn] += safeNum(item.quantity) * safeNum(item.price); }); for (const [hsn, value] of Object.entries(hsnGroups)) { if (value > 500000 && hsn.length < 6) errors.push(`HSN ${hsn} must be 6 digits for B2B > ₹5L`); } }
const hasIgst = invoice.items.some(i => safeNum(i.igst) > 0); const hasCgstSgst = invoice.items.some(i => safeNum(i.cgst) > 0 || safeNum(i.sgst) > 0); if (hasIgst && hasCgstSgst) errors.push('Cannot mix IGST with CGST+SGST on same invoice');
if (!invoice.placeOfSupply && invoice.transactionType === 'sale') errors.push('Place of Supply is mandatory for sales invoices');
if (errors.length > 0) {
  const summary = errors.length === 1 ? errors[0] : `Please fix ${errors.length} errors before saving:\n• ${errors.join('\n• ')}`;
  ctx.showToast(summary, 'error', { persistent: true });
  return false;
}
const sanitize = (s: string): string => { if (!s || typeof s !== 'string') return s; return s.replace(/<[^>]*>/g, '').substring(0, MAX_TEXT); };
const invoiceToSave = { ...invoice }; invoiceToSave.currency = 'INR';
invoiceToSave.sellerName = sanitize(invoiceToSave.sellerName); invoiceToSave.buyerName = sanitize(invoiceToSave.buyerName);
invoiceToSave.sellerAddress = sanitize(invoiceToSave.sellerAddress); invoiceToSave.buyerAddress = sanitize(invoiceToSave.buyerAddress);
invoiceToSave.notes = sanitize(invoiceToSave.notes); invoiceToSave.bankDetails = sanitize(invoiceToSave.bankDetails); invoiceToSave.terms = sanitize(invoiceToSave.terms);
invoiceToSave.items = invoiceToSave.items.map(i => ({ ...i, description: sanitize(i.description) }));
invoiceToSave.sellerIsComposition = !!(activeCompany?.isCompositionDealer);
delete (invoiceToSave as Invoice & { pendingApproval?: boolean }).pendingApproval;
if (saveAsNew) {
  invoiceToSave.id = uuid();
  const _txn = invoiceToSave.transactionType || 'sale';
  const _pref = _txn === 'credit_note' ? 'CR-'
    : _txn === 'debit_note' ? 'DR-'
    : _txn === 'purchase' ? 'PUR-'
    : _txn === 'quotation' ? 'QUO-'
    : _txn === 'challan' ? 'DC-'
    : _txn === 'purchase_debit_note' ? 'PDR-'
    : 'INV-';
  invoiceToSave.invoiceNumber = generateNextInvoiceNumber(activeCompany.ledger, { preferredPrefix: _pref });
  if (invoiceToSave._draftId) invoiceToSave._draftId = null;
}
if (!forceSave) { const dupCheck = checkDuplicateInvoiceLocal(invoiceToSave, null); if (dupCheck.isDuplicate) { if (dupCheck.hardBlock) { showToast(`Cannot save: ${dupCheck.reason}.`, 'error'); return false; } else { confirmAction(`Possible duplicate found (${dupCheck.reason}). Do you want to save anyway?`, () => { void saveToLedgerRef.current?.(saveAsNew, true); }); return false; } } }
const existingIndex = (activeCompany.ledger || []).findIndex(inv => inv.id === invoiceToSave.id);
const performSave = async (): Promise<boolean> => {
if (isSaving) return false;
if (performSaveReentryRef.current) return false;
if (isInvoiceEditLockedElsewhere(invoice)) {
  showToast('This invoice is being edited in another tab — it is read-only here.', 'warning');
  return false;
}
performSaveReentryRef.current = true;
setIsSaving(true);
let savedOk = false;
try {
await new Promise<void>(resolve => { setTimeout(resolve, 0); });
const draftIdToRemove = invoice._draftId; const cleanInvoiceToSave = { ...invoiceToSave };
delete cleanInvoiceToSave._draftId; delete cleanInvoiceToSave._draftFlags; delete cleanInvoiceToSave._totals;
delete (cleanInvoiceToSave as Record<string, unknown>)._auditWarnings;
(cleanInvoiceToSave as Invoice & { _calcVersion?: number })._calcVersion = FREIGHT_TAXABLE_CALC_VERSION;
cleanInvoiceToSave._totals = getInvoiceTotals(cleanInvoiceToSave);
cleanInvoiceToSave.roundOff = cleanInvoiceToSave._totals.roundOff ?? 0;
(cleanInvoiceToSave as Invoice & { _rev?: number })._rev = ((invoice as Invoice & { _rev?: number })._rev || 0) + 1;
const preSaveLedgerIds = new Set((activeCompany.ledger || []).map(inv => inv.id));
const preSaveInvoice = (activeCompany.ledger || []).find(inv => inv.id === cleanInvoiceToSave.id);
let preSaveItems: Invoice['items'] | null = null;
if (preSaveInvoice) {
  try {
    preSaveItems = (structuredClone(preSaveInvoice.items) as Invoice['items']) || [];
  } catch {
    preSaveItems = JSON.parse(JSON.stringify(preSaveInvoice.items || [])) as Invoice['items'];
  }
}
let newCompanies: Record<string, Company> | null = null;
setCompanies((prev: Record<string, Company>) => {
const cur = prev[activeCompanyId] || { ledger: [] };
const updatedLedger = [...(cur.ledger || [])];
const idx = updatedLedger.findIndex(inv => inv.id === cleanInvoiceToSave.id);
if (idx >= 0) updatedLedger[idx] = cleanInvoiceToSave; else updatedLedger.unshift(cleanInvoiceToSave);
newCompanies = { ...prev, [activeCompanyId]: { ...cur, ledger: updatedLedger, _updatedAt: Date.now() } };
return newCompanies;
});
if (!newCompanies) {
const updatedLedger = [...(activeCompany.ledger || [])];
if (existingIndex >= 0) updatedLedger[existingIndex] = cleanInvoiceToSave; else updatedLedger.unshift(cleanInvoiceToSave);
newCompanies = { ...companies, [activeCompanyId]: { ...(activeCompany as Company), ledger: updatedLedger, _updatedAt: Date.now() } };
}
try {
  const { _totals: _strippedTotals, ...syncInvoice } = cleanInvoiceToSave as Invoice & { _totals?: unknown };
  syncChannelRef.current?.postMessage({ __schema: 1, type: 'INVOICE_UPDATE', companyId: activeCompanyId, invoice: syncInvoice, activeCompanyId });
} catch (channelErr) {
  console.warn('[saveToLedger] cross-tab sync postMessage failed (channel likely closed):', channelErr instanceof Error ? channelErr.message : String(channelErr));
}
if (draftIdToRemove) setScannedDrafts(prev => prev.filter(d => d._draftId !== draftIdToRemove));
setInvoice(cleanInvoiceToSave); setIsDirty(false);
{
  const stockProducts = ((activeCompany as Company & { products?: Product[] }).products) || [];
  if (!preSaveLedgerIds.has(cleanInvoiceToSave.id)) {
    applyStockMovementForInvoice(
      cleanInvoiceToSave,
      stockProducts,
      updateActiveCompanyFn as unknown as (_fn: (_cur: { products: Product[] }) => Partial<{ products: Product[] }> | null) => void,
      showToast,
    );
  } else {
    applyStockMovementDeltaForInvoice(
      cleanInvoiceToSave,
      preSaveItems || [],
      stockProducts,
      updateActiveCompanyFn as unknown as (_fn: (_cur: { products: Product[] }) => Partial<{ products: Product[] }> | null) => void,
      showToast,
    );
  }
}
if (!preSaveLedgerIds.has(cleanInvoiceToSave.id)) {
  const isPurchaseDoc = cleanInvoiceToSave.transactionType === 'purchase' || cleanInvoiceToSave.transactionType === 'purchase_debit_note';
  const pNameRaw = isPurchaseDoc ? cleanInvoiceToSave.sellerName : cleanInvoiceToSave.buyerName;
  const pAddr = (isPurchaseDoc ? cleanInvoiceToSave.sellerAddress : cleanInvoiceToSave.buyerAddress) || '';
  const pGst = (isPurchaseDoc ? cleanInvoiceToSave.sellerGst : cleanInvoiceToSave.buyerGst) || '';
  const pPan = (isPurchaseDoc ? cleanInvoiceToSave.sellerPan : cleanInvoiceToSave.buyerPan) || '';
  const pUdyam = (isPurchaseDoc ? cleanInvoiceToSave.sellerUdyam : cleanInvoiceToSave.buyerUdyam) || '';
  const cleanNameStr = (str: string) => String(str || '').replace(/(\s*\([^)]*\)\s*)+$/, '').trim();
  const pName = cleanNameStr(String(pNameRaw || ''));
  const currentParties = [...(activeCompany.parties || [])];
  const currentProducts = [...(activeCompany.products || [])];
  let registryChanged = false;
  if (pName) {
    const normName = normalizeForMatching(pName);
    const normGst = normalizeForMatching(pGst);
    const normPan = normalizeForMatching(pPan);
    const normUdyam = normalizeForMatching(pUdyam);
    const existingIndex = currentParties.findIndex(p => {
      if (normGst && p.gstNo && normalizeForMatching(p.gstNo) === normGst) return true;
      if (normPan && p.panNo && normalizeForMatching(p.panNo) === normPan) return true;
      if (normUdyam && p.udyogAadhaar && normalizeForMatching(p.udyogAadhaar) === normUdyam) return true;
      if (normalizeForMatching(cleanNameStr(p.name)) === normName) return true;
      return false;
    });
    if (existingIndex === -1) {
      currentParties.push({ id: uuid(), name: pName, address: pAddr.trim(), gstNo: pGst.trim(), bankDetails: '', panNo: pPan.trim(), udyogAadhaar: pUdyam.trim() });
      registryChanged = true;
    } else {
      const existing = { ...currentParties[existingIndex] };
      let updated = false;
      if (pAddr.trim() && !existing.address) { existing.address = pAddr.trim(); updated = true; }
      if (pGst.trim() && !existing.gstNo) { existing.gstNo = pGst.trim(); updated = true; }
      if (pPan.trim() && !existing.panNo) { existing.panNo = pPan.trim(); updated = true; }
      if (pUdyam.trim() && !existing.udyogAadhaar) { existing.udyogAadhaar = pUdyam.trim(); updated = true; }
      if (updated) { currentParties[existingIndex] = existing; registryChanged = true; }
    }
  }
  (cleanInvoiceToSave.items || []).forEach(item => {
    const desc = String(item.description || '').trim();
    const normDesc = normalizeForMatching(desc);
    if (!normDesc) return;
    const existingIndex = currentProducts.findIndex(p => normalizeForMatching(p.description) === normDesc);
    if (existingIndex === -1) {
      currentProducts.push({
        id: uuid(),
        description: desc,
        hsn: String(item.hsn || ''),
        price: safeNum(item.price),
        cgst: safeNum(item.cgst),
        sgst: safeNum(item.sgst),
        igst: safeNum(item.igst),
        openingStock: 0,
        category: 'finished',
        wastagePercent: 0,
        baseUnit: String(item.unit || 'Nos'),
        conversionFactor: 1,
      });
      registryChanged = true;
    } else {
      const existing = { ...currentProducts[existingIndex] };
      let updated = false;
      if (!existing.hsn && item.hsn) { existing.hsn = String(item.hsn); updated = true; }
      if (!existing.price && safeNum(item.price) > 0) { existing.price = safeNum(item.price); updated = true; }
      if (!existing.cgst && safeNum(item.cgst) > 0) { existing.cgst = safeNum(item.cgst); updated = true; }
      if (!existing.sgst && safeNum(item.sgst) > 0) { existing.sgst = safeNum(item.sgst); updated = true; }
      if (!existing.igst && safeNum(item.igst) > 0) { existing.igst = safeNum(item.igst); updated = true; }
      if (updated) { currentProducts[existingIndex] = existing; registryChanged = true; }
    }
  });
  if (registryChanged) {
    updateActiveCompanyFn(cur => {
      const mergedParties = mergeById(cur.parties, currentParties);
      const mergedProducts = mergeById(cur.products, currentProducts);
      return { parties: mergedParties, products: mergedProducts };
    });
    logAction('CREATE', 'Registry', cleanInvoiceToSave.id, cleanInvoiceToSave.invoiceNumber, 'Party/products auto-registered from invoice');
    showToast('New party/product details auto-saved to Saved Party & Product Registry.');
  }
}
pluginRegistry.invokeHooks('afterSave', { invoice: cleanInvoiceToSave, companyId: activeCompanyId }).catch((err: unknown) => {
  console.warn('[plugin:afterSave] hook failed:', err);
  showToast('A plugin failed during save. See console for details.', 'warning');
});
invoicesStore.save(cleanInvoiceToSave, activeCompanyId).catch((invErr: unknown) => {
  console.warn('[saveToLedger] immediate invoicesStore.save failed (debounce will retry):', invErr);
  showToast('Invoice saved, but the immediate IDB write failed — it will retry automatically.', 'warning');
});
saveAutoBackupLocal(newCompanies as Record<string, Company>).catch((backupErr: unknown) => {
  const msg = backupErr instanceof Error ? backupErr.message : String(backupErr);
  console.warn('Auto-backup failed (save itself succeeded):', msg);
  showToast(`Invoice saved, but auto-backup to disk failed: ${msg.substring(0, 120)}`, 'warning');
});
showToast(saveAsNew ? `New invoice copy saved successfully!` : `Invoice saved! Auto-backup updated.`);
logAction(existingIndex >= 0 && !saveAsNew ? 'UPDATE' : 'CREATE', 'Invoice', cleanInvoiceToSave.id, cleanInvoiceToSave.invoiceNumber, 'Invoice saved');
savedOk = true;
if (gdriveState.autoBackup && gdriveState.signedIn) {
  (async () => {
    try {
      const extras = await collectBackupKv().catch(() => undefined);
      const exportData = await buildBackupPayload(newCompanies as Record<string, Company>, activeCompanyId, extras);
      await uploadBackup(JSON.stringify(exportData));
      const now = Date.now();
      setGdriveState((prev: GdriveState) => ({ ...prev, lastBackup: now }));
      await idb.set('smartbill_gdrive_config', { clientId: gdriveState.clientId, autoBackup: true, lastBackup: now, syncEnabled: gdriveState.syncEnabled, lastSyncAt: gdriveState.lastSyncAt });
      await pruneDriveBackups().catch((pruneErr: unknown) => {
        console.warn('[gdrive] auto-backup retention prune failed:', pruneErr instanceof Error ? pruneErr.message : String(pruneErr));
      });
    } catch (e) {
      const errMsg = e instanceof Error ? e.message : String(e);
      console.warn('Google Drive auto-backup failed:', errMsg);
      showToast(`Google Drive auto-backup failed: ${errMsg.substring(0, 140)}`, 'error');
    }
  })();
}
} catch (err) { if (err instanceof Error && err.name === 'QuotaExceededError') showToast("Storage limit reached! Save failed. Please export and clear old data.", "error"); else showToast("An error occurred while saving.", "error"); savedOk = false; }
finally { setIsSaving(false); performSaveReentryRef.current = false; }
return savedOk;
};
const existingInv = existingIndex >= 0 ? (activeCompany.ledger || [])[existingIndex] : null;
const hasExternalChanges = existingInv && existingInv._lastModified && invoice._lastModified && existingInv._lastModified !== invoice._lastModified;
if (existingIndex >= 0 && !saveAsNew && hasExternalChanges) {
  confirmAction("This invoice was modified elsewhere. Overwrite with your changes?", () => { void performSave(); });
  return false;
}
return await performSave();
}, [invoice, invoiceTotals, activeCompany, showToast, confirmAction, isSaving, activeCompanyId, companies, syncChannelRef, gdriveState, logAction, checkDuplicateInvoiceLocal, ctx, saveAutoBackupLocal, setCompanies, setGdriveState, setInvoice, setIsDirty, setIsSaving, setScannedDrafts, updateActiveCompanyFn]);

useEffect(() => { saveToLedgerRef.current = saveToLedger; }, [saveToLedger]);

const handleCompanySwitch = useCallback((id: string, opts?: { force?: boolean }) => {
if (!companies[id]) { showToast('Company not found', 'error'); return; }
const switchLogic = () => { setIsDirty(false); setActiveCompanyId(id); setInvoice(getNewInvoice(companies[id])); setEditingCompanyId(null); setSelectedInvoiceIds([]); setSelectedStatementParty(''); setActiveTemplateId(null); setLedgerFilter({ query: '', year: '', month: '', status: '' }); setPartySearch(''); setProductSearch(''); setEditingPartyId(null); setEditingProductId(null); setPreviewMode('single'); setPaymentModal(null); setConfirmDialog(null); setScanStatus({ loading: false, error: null, success: false, rawText: null }); setMultiScanState({ isScanning: false, current: 0, total: 0, currentFileName: '', currentPreview: null, fileType: null }); setActiveTab('dashboard'); setScannedDrafts([]);  setShowPartyDropdown?.(null); setShowProductDropdown?.(null); showToast(`Switched context to ${(companies[id] || {}).name}`); logAction('SWITCH', 'Company', id, (companies[id] || {}).name, 'Switched active company'); };
if (isDirty && !opts?.force) return setConfirmDialog({ message: "Switch company? Unsaved changes will be lost.", onConfirm: switchLogic }); switchLogic();
}, [companies, showToast, logAction, isDirty, setScannedDrafts, setShowPartyDropdown, setShowProductDropdown, setActiveCompanyId, setActiveTab, setActiveTemplateId, setConfirmDialog, setEditingCompanyId, setEditingPartyId, setEditingProductId, setInvoice, setIsDirty, setLedgerFilter, setMultiScanState, setPartySearch, setPaymentModal, setPreviewMode, setProductSearch, setScanStatus, setSelectedInvoiceIds, setSelectedStatementParty]);

const handleAddCompany = useCallback(() => {
  if (!newCompanyName.trim()) return;
  const trimmedName = newCompanyName.trim();
  if (trimmedName.length > 100) { showToast('Company name too long (max 100 chars).', 'error'); return; }
  if (Object.values(companies).some(c => (c.name || '').toLowerCase() === trimmedName.toLowerCase())) {
    showToast('A company with this name already exists.', 'error'); return;
  }
  const id = uuid();
  setCompanies((prev: Record<string, Company>) => ({ ...prev, [id]: { id, name: trimmedName, gstNo: '', panNo: '', udyogAadhaar: '', address: '', bankDetails: '', defaultNotes: '', terms: '', logo: null, ledger: [], parties: [], products: [], templates: [] } }));
  setNewCompanyName(''); showToast("New company created successfully!"); logAction('CREATE', 'Company', id, trimmedName, 'New company created');
}, [newCompanyName, companies, showToast, logAction, setCompanies, setNewCompanyName]);
const handleSaveCompanyEdit = useCallback((cId: string) => {
  if (!editingCompanyData.name?.trim()) { showToast('Company name is required.', 'error'); return; }
  if (editingCompanyData.gstNo) {
    const r = validateGSTIN(editingCompanyData.gstNo);
    if (!r.valid) {
      const reason = !r.format ? 'format is invalid (15 chars: 2 state + 10 PAN + 1 entity + 1 Z + 1 checksum)'
        : !r.checksum ? 'checksum digit is wrong' : 'invalid';
      showToast(`Company GSTIN ${reason}.`, 'error');
      return;
    }
  }
  if (editingCompanyData.panNo && !validatePAN(editingCompanyData.panNo)) {
    showToast('Company PAN format is invalid (should be 5 letters + 4 digits + 1 letter).', 'error');
    return;
  }
  if (editingCompanyData.gstNo) {
    const dupGst = Object.entries(companies).find(([k, c]) => k !== cId && (c.gstNo || '').toUpperCase() === String(editingCompanyData.gstNo).toUpperCase());
    if (dupGst) {
      showToast(`GSTIN already used by company "${dupGst[1].name}".`, 'error');
      return;
    }
  }
  if (!companies[cId]) {
    showToast('This company no longer exists.', 'error');
    return;
  }
  setCompanies((prev: Record<string, Company>) => {
    if (!prev[cId]) return prev; 
    return { ...prev, [cId]: { ...prev[cId], ...editingCompanyData } };
  });
  setEditingCompanyId(null);
  showToast("Company details updated!");
  logAction('UPDATE', 'Company', cId, editingCompanyData.name ?? '', 'Company details updated');
}, [editingCompanyData, companies, showToast, logAction, setCompanies, setEditingCompanyId]);
const handleDeleteCompany = useCallback((cId: string, name: string) => {
const remainingKeys = Object.keys(companies).filter(k => k !== cId);
const fallbackId = remainingKeys.length > 0 ? remainingKeys[0] : 'default';
setCompanies((prev: Record<string, Company>) => {
  const newCompanies = { ...prev };
  delete newCompanies[cId];
  if (Object.keys(newCompanies).length === 0) {
    newCompanies['default'] = { id: 'default', name: 'My Business', ledger: [], parties: [], products: [], templates: [] } as unknown as Company;
  }
  return newCompanies;
});
logAction('DELETE', 'Company', cId, name, 'Company deleted');
if (cId === activeCompanyId) {
  if (companies[fallbackId]) {
    handleCompanySwitch(fallbackId, { force: true });
  } else {
    const fallbackCompany = { id: 'default', name: 'My Business', ledger: [], parties: [], products: [], templates: [] } as unknown as Company;
    ctx.setIsDirty(false);
    setActiveCompanyId(fallbackId);
    ctx.setInvoice(getNewInvoice(fallbackCompany));
    ctx.setEditingCompanyId(null);
    ctx.setSelectedInvoiceIds([]);
    ctx.setActiveTab('dashboard');
    showToast('Company deleted. Switched to the default company.');
    logAction('SWITCH', 'Company', fallbackId, fallbackCompany.name, 'Switched to default company after deleting the last one');
  }
} else { showToast("Company deleted."); }
}, [activeCompanyId, companies, logAction, handleCompanySwitch, ctx, setCompanies, showToast, setActiveCompanyId]);
const handleUpdateDispatchStatus = useCallback((invId: string, newStatus: DispatchStatus) => {
const today = todayISO();
const inv = (activeCompany.ledger || []).find(i => i.id === invId);
const invNumber = inv?.invoiceNumber || '';
updateActiveCompanyFn(cur => {
const updatedLedger = (cur.ledger || []).map(inv => {
if (inv.id !== invId) return inv;
const patch: Partial<Invoice> = { dispatchStatus: newStatus };
if (newStatus === 'Dispatched') patch.dispatchedOn = today;
if (newStatus === 'Delivered') patch.deliveredOn = today;
const newInv = { ...inv, ...patch, _rev: (safeNum((inv as Invoice & { _rev?: number })._rev) || 0) + 1, updatedAt: Date.now() } as Invoice;
newInv._totals = inv._totals || getInvoiceTotals(newInv);
return newInv;
});
return { ledger: updatedLedger };
});
showToast(`Marked as ${newStatus}.`);
logAction('UPDATE', 'Invoice', invId, invNumber, `Dispatch status → ${newStatus}`);
}, [activeCompany, updateActiveCompanyFn, showToast, logAction]);

const openReminderModal = useCallback((inv: Invoice) => {
const t = inv._totals || getCachedTotals(inv);
const startOfToday = new Date(); startOfToday.setHours(0, 0, 0, 0);
const dueDayMs = (() => {
  const dd = inv.dueDate || (inv.date ? dateToLocalISO(new Date(new Date(inv.date).getTime() + 30 * MS_PER_DAY)) : '');
  if (!dd) return NaN;
  const ms = new Date(dd + 'T00:00:00').getTime();
  return isNaN(ms) ? NaN : ms;
})();
const daysOverdue = isNaN(dueDayMs) ? 0 : Math.max(0, Math.floor((startOfToday.getTime() - dueDayMs) / MS_PER_DAY));
const company = (companies[activeCompanyId] || {}).name || 'SmartBILL';
const template = `Dear ${inv.buyerName || 'Customer'}, this is a gentle reminder that invoice ${inv.invoiceNumber || ''} for ${formatCurrency(t.grandTotal)} is ${daysOverdue > 0 ? `${daysOverdue} day${daysOverdue === 1 ? '' : 's'} overdue` : 'due for payment'}. Kindly arrange payment at your earliest convenience. - ${company}`;
const savedWebhook = getReminderWebhookConfig();
setReminderModal({ invoice: inv, method: 'Email', message: template, daysOverdue, amountDue: t.balance, webhookUrl: savedWebhook.url, webhookToken: savedWebhook.token });
}, [companies, activeCompanyId, setReminderModal]);
const handleSendReminder = useCallback(() => {
if (!reminderModal) return;
const { invoice, method, message, webhookUrl, webhookToken } = reminderModal;
if (!invoice) return;
setReminderModal(null);
if (!message || !message.trim()) { showToast('Reminder message cannot be empty.', 'error'); return; }
const activeCompanyName = (companies[activeCompanyId] || {}).name || 'SmartBILL';
const t = invoice._totals || getCachedTotals(invoice);
saveReminderWebhookConfig({ url: (webhookUrl || '').trim(), token: (webhookToken || '').trim() });
const dispatch = (async () => {
  const payload = {
    event: 'smartbill.payment_reminder' as const,
    method,
    to: '',
    subject: `Payment reminder: ${invoice.invoiceNumber || 'invoice'} — ${(companies[activeCompanyId] || {}).name || 'SmartBILL'}`,
    message,
    invoice: {
      number: invoice.invoiceNumber || '',
      date: invoice.date || '',
      dueDate: invoice.dueDate || '',
      currency: invoice.currency || 'INR',
      grandTotal: safeNum(t.grandTotal),
      balance: safeNum(t.balance),
      daysOverdue: safeNum(reminderModal.daysOverdue),
      seller: activeCompanyName,
      buyer: invoice.buyerName || '',
      buyerGst: invoice.buyerGst || '',
    },
    sentAt: new Date().toISOString(),
  };
  if (method === 'Manual' || !isUsableWebhookUrl((webhookUrl || '').trim())) {
    return { status: 'skipped' as const, detail: method === 'Manual'
      ? 'Manual reminder — logged locally only (no webhook dispatch for the Manual method).'
      : 'No reminder webhook URL configured — logged locally only. Enter a webhook URL in the Send Reminder dialog to deliver via Email/SMS/WhatsApp.' };
  }
  return dispatchReminderWebhook(payload, { url: (webhookUrl || '').trim(), token: (webhookToken || '').trim() });
})();
void (async () => {
  const outcome = await dispatch;
  const entry = { date: todayISO(), method, sentBy: 'Default User', ts: Date.now(), delivery: outcome.status, detail: outcome.detail };
  const reminderLog = Array.isArray(invoice.reminderLog) ? [...invoice.reminderLog, entry] : [entry];
  const updatedInv = { ...invoice, reminderLog, _rev: (safeNum((invoice as Invoice & { _rev?: number })._rev) || 0) + 1, updatedAt: Date.now() } as Invoice;
  updatedInv._totals = invoice._totals || getInvoiceTotals(updatedInv);
  updateActiveCompanyFn(cur => ({ ledger: (cur.ledger || []).map(inv => inv.id === invoice.id ? updatedInv : inv) }));
  if (outcome.status === 'sent') {
    showToast(`Reminder ${method} DELIVERED via the webhook for ${invoice.buyerName || invoice.invoiceNumber}. ${outcome.detail}`);
  } else if (outcome.status === 'failed') {
    showToast(`Reminder ${method} FAILED for ${invoice.buyerName || invoice.invoiceNumber} — ${outcome.detail} The reminder was logged with the failure.`, 'warning');
  } else {
    showToast(`Reminder ${method} logged locally for ${invoice.buyerName || invoice.invoiceNumber}. ${outcome.detail}`, 'info');
  }
  logAction('REMINDER', 'Invoice', invoice.id, invoice.invoiceNumber, `Payment reminder via ${method} — delivery: ${outcome.status}${outcome.httpStatus ? ` (HTTP ${outcome.httpStatus})` : ''}${outcome.detail ? ` — ${outcome.detail}` : ''}`);
})();
}, [reminderModal, companies, activeCompanyId, updateActiveCompanyFn, showToast, logAction, setReminderModal]);

  return {
    handleToggleItcVerified,
    saveToLedger,
    handleCompanySwitch,
    handleAddCompany,
    handleSaveCompanyEdit,
    handleDeleteCompany,
    handleUpdateDispatchStatus,
    openReminderModal,
    handleSendReminder,
  };
}
