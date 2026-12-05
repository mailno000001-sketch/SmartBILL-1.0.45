'use client';
 
import React, { useCallback, useEffect } from 'react';
import {
  uuid,
  safeNum,
  shiftArrayItem,
  formatCurrency,
  getGstRateForHsn,
  isInterState,
  validateGSTIN,
  validatePAN,
  generateNextInvoiceNumber,
} from '@/utils';
import { getBase64WithSmartCompression, idb, prepareLogoForInvoice, extractDominantColor } from '@/services';
import { validateFileUpload } from '@/services';
import {
  MAX_ATTACHMENTS,
} from '@/constants';
import type {
  Attachment,
  Company,
  Invoice,
  InvoiceTemplate,
  Product,
} from '@/types';
import type { ThemedSelectChangeEvent } from '@/components/Common/ThemedSelect';

declare global {
  interface Window {
    showDirectoryPicker?: () => Promise<FileSystemDirectoryHandle>;
  }
}

export interface EditorHandlerContext {
  invoice: Omit<Invoice, 'attachments'> & {
    attachments: Array<Attachment & { blobKey?: string; isBlob?: boolean; dataUrl?: string }>;
  };
  activeCompany: Company;
  currentTemplate: InvoiceTemplate;
  setInvoice: React.Dispatch<React.SetStateAction<EditorHandlerContext['invoice']>>;
  setIsDirty: React.Dispatch<React.SetStateAction<boolean>>;
  setBackupDirHandle: React.Dispatch<React.SetStateAction<FileSystemDirectoryHandle | null>>;
  setNeedsBackupPermission: React.Dispatch<React.SetStateAction<boolean>>;
  partyBlurToastRef: React.MutableRefObject<ReturnType<typeof setTimeout> | null>;
  showToast: (_msg: string, _type?: string) => void;
  updateCurrentTemplate: (_updates: Partial<InvoiceTemplate>) => void;
}

export function useEditorHandlers(ctx: EditorHandlerContext) {
  const {
    invoice, setInvoice,
    setIsDirty,
    activeCompany,
    showToast,
    currentTemplate, updateCurrentTemplate,
    partyBlurToastRef,
    setBackupDirHandle, setNeedsBackupPermission,
  } = ctx;
  const isMountedRef = React.useRef(true);
  useEffect(() => () => { isMountedRef.current = false; }, []);

const copyToClipboard = useCallback(async (text: string) => { try { if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); } else { const textArea = document.createElement("textarea"); textArea.value = text; document.body.appendChild(textArea); textArea.select(); document.execCommand('copy'); document.body.removeChild(textArea); } showToast('Copied to clipboard!'); } catch { showToast('Failed to copy. Try selecting manually.', 'error'); } }, [showToast]);

type EditorChangeEvent =
  | React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>
  | ThemedSelectChangeEvent;

const handleInputChange = useCallback((e: EditorChangeEvent) => { const target = e.target as HTMLInputElement & { value: string; name: string; type: string; checked: boolean }; const { name, value, type, checked } = target; 
const val = type === 'checkbox' ? checked : (type === 'number' ? safeNum(value) : value);
const finalVal = (name && (name.endsWith('Gst') || name.endsWith('Pan') || name === 'sellerGst' || name === 'buyerGst')) ? String(val).toUpperCase().trim() : val;
setInvoice(prev => ({ ...prev, [name]: finalVal })); setIsDirty(true); }, [setInvoice, setIsDirty]);
const handlePartyBlur = useCallback((e: React.FocusEvent<HTMLInputElement>) => { const name = e.target.name; const value = e.target.value; if (!value) return; const prefix = name.replace('Name', ''); const exactMatch = (activeCompany.parties || []).find(p => p.name.toLowerCase() === value.toLowerCase()); if (exactMatch) { setInvoice(prev => ({ ...prev, [`${prefix}Address`]: exactMatch.address, [`${prefix}Gst`]: exactMatch.gstNo || '', [`${prefix}Pan`]: exactMatch.panNo || '', [`${prefix}Udyam`]: exactMatch.udyogAadhaar || '' })); showToast(`Auto-filled details for ${exactMatch.name}`, 'success'); }
if (exactMatch && Array.isArray(exactMatch.customPricing) && exactMatch.customPricing.length > 0 && (invoice.items || []).some(it => { const desc = (it.description || '').toLowerCase().trim(); return exactMatch.customPricing!.some(cp => (cp.productName || '').toLowerCase().trim() === desc); })) { const matching = exactMatch.customPricing.filter(cp => (invoice.items || []).some(it => (it.description || '').toLowerCase().trim() === (cp.productName || '').toLowerCase().trim())); if (matching.length > 0) { const first = matching[0];  if (partyBlurToastRef.current) clearTimeout(partyBlurToastRef.current); partyBlurToastRef.current = setTimeout(() => showToast(`Custom rate available: ${formatCurrency(first.customRate)} for ${first.productName} (Party: ${exactMatch.name}). Update the line price manually to apply.`, 'success'), 600); } } }, [activeCompany, invoice, showToast, partyBlurToastRef, setInvoice]);
const handleItemChange = useCallback((index: number, field: string, value: string | number) => { setIsDirty(true); 
const hsnInfo = field === 'hsn' && value ? getGstRateForHsn(String(value)) : null; setInvoice(prev => ({ ...prev, items: (prev.items || []).map((item, i) => { if (i === index) { 
const NUMERIC_ITEM_FIELDS = ['quantity', 'price', 'cgst', 'sgst', 'igst', 'cessRate', 'manualTotal'];
const storedValue = NUMERIC_ITEM_FIELDS.includes(field) ? safeNum(value) : value;
const updatedItem = { ...item, [field]: storedValue }; const valNum = safeNum(value); if (field === 'igst' && valNum > 0) { updatedItem.cgst = 0; updatedItem.sgst = 0; } else if ((field === 'cgst' || field === 'sgst') && valNum > 0) { updatedItem.igst = 0; }
const autoSync = prev.cgstSgstSync !== false;
if (autoSync && (field === 'cgst' || field === 'sgst')) { updatedItem[field === 'cgst' ? 'sgst' : 'cgst'] = valNum; }
if (hsnInfo) { const inter = isInterState(prev.sellerGst, prev.placeOfSupply || ''); if (inter === true) { updatedItem.igst = hsnInfo.rate; updatedItem.cgst = 0; updatedItem.sgst = 0; } else { const half = hsnInfo.rate / 2; updatedItem.cgst = half; updatedItem.sgst = half; updatedItem.igst = 0; } } return updatedItem; } return item; }) })); if (hsnInfo) showToast(`HSN ${value}: ${hsnInfo.desc} → ${hsnInfo.rate}% GST applied.`); }, [setInvoice, setIsDirty, showToast]);
const moveItem = useCallback((index: number, direction: "up" | "down") => { setIsDirty(true); setInvoice(prev => ({ ...prev, items: shiftArrayItem(prev.items, index, direction) })); }, [setInvoice, setIsDirty]);
const duplicateItem = useCallback((index: number) => { setIsDirty(true); setInvoice(prev => { const items = [...(prev.items || [])]; const itemToCopy = { ...items[index], id: uuid() }; items.splice(index + 1, 0, itemToCopy); return { ...prev, items }; }); }, [setInvoice, setIsDirty]);
const moveTemplateItem = useCallback((index: number, direction: "up" | "down") => updateCurrentTemplate({ items: shiftArrayItem(currentTemplate.items, index, direction) }), [updateCurrentTemplate, currentTemplate]);
const handleLogoUpload = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
  const file = e.target.files![0];
  if (!file) return;
  try {
    const validation = await validateFileUpload(file, ['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml'], 2 * 1024 * 1024);
    if (!validation.valid) { showToast(`Logo rejected: ${validation.error}`, 'error'); return; }
    const prepared = await prepareLogoForInvoice(file);
    const res = prepared ?? await getBase64WithSmartCompression(file, false);
    if (res && res.base64) {
      const dataUrl = `data:${res.mime};base64,${res.base64}`;
      const logoColor = await extractDominantColor(dataUrl);
      setIsDirty(true);
      setInvoice(prev => ({ ...prev, logo: dataUrl, logoColor: logoColor ?? undefined }));
    }
    else { showToast("Logo compression failed.", "error"); }
  } catch {
    showToast("Logo upload failed.", "error");
  } finally {
    e.target.value = '';
  }
}, [showToast, setInvoice, setIsDirty]);

const handleAttachmentUpload = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
const files = Array.from(e.target.files! || []);
if (!files.length) return;
const current = invoice.attachments || [];
if (current.length + files.length > MAX_ATTACHMENTS) { showToast(`Max ${MAX_ATTACHMENTS} attachments per invoice.`, 'error'); e.target.value = ''; return; }
const allowedMimes = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'application/pdf'];
const allowedExt = /\.(png|jpe?g|gif|webp|pdf)$/i;
const ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;
const candidateFiles = files.filter(f => (allowedMimes.includes(f.type) || allowedExt.test(f.name)) && f.size <= ATTACHMENT_MAX_BYTES);
if (candidateFiles.length !== files.length) showToast(`${files.length - candidateFiles.length} file(s) skipped: must be PNG/JPG/GIF/WEBP/PDF ≤ 10MB.`, 'error');
if (!candidateFiles.length) { e.target.value = ''; return; }
Promise.all(candidateFiles.map(async f => {
  const validation = await validateFileUpload(f, ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'application/pdf'], ATTACHMENT_MAX_BYTES);
  if (!validation.valid) { showToast(`"${f.name}" rejected: ${validation.error}`, 'error'); return null; }
  return f;
})).then(validated => {
  if (!isMountedRef.current) return;
  const validFiles = validated.filter((f): f is File => f !== null);
  if (!validFiles.length) { e.target.value = ''; return; }
  Promise.all(validFiles.map(async f => {
    const attId = uuid();
    const blobKey = `smartbill_attachment_${invoice.id || 'draft'}_${attId}`;
    await idb.setBlob(blobKey, f);
    return { id: attId, name: f.name, type: f.type || 'application/octet-stream', size: f.size, blobKey, isBlob: true };
  })).then(loaded => {
    if (!isMountedRef.current) return;
    setIsDirty(true);
    setInvoice((prev: typeof invoice) => ({ ...prev, attachments: [...(prev.attachments || []), ...loaded] }) as typeof invoice);
    showToast(`${loaded.length} file(s) attached.`);
  }).catch(() => showToast('Failed to read attachment files.', 'error'));
}).catch(err => showToast('Failed to validate attachment files: ' + (err instanceof Error ? err.message : String(err)), 'error'));
e.target.value = '';
}, [invoice, showToast, setInvoice, setIsDirty]);
const handleRemoveAttachment = useCallback((attId: string) => {
setIsDirty(true);
const att = (invoice.attachments || []).find(a => a.id === attId);
if (att?.blobKey) idb.delete(att.blobKey).catch(() => {});
setInvoice(prev => ({ ...prev, attachments: (prev.attachments || []).filter(a => a.id !== attId) }));
}, [invoice, setInvoice, setIsDirty]);

const handleTemplateColChange = useCallback((col: string, checked: boolean) => { const newCols = { ...(currentTemplate.columns || {}) }; if (col === 'cgst_sgst') { newCols.cgst = checked; newCols.sgst = checked; if (checked) newCols.igst = false; } else if (col === 'igst') { newCols.igst = checked; if (checked) { newCols.cgst = false; newCols.sgst = false; } } else { newCols[col as keyof typeof newCols] = checked; } updateCurrentTemplate({ columns: newCols }); }, [currentTemplate, updateCurrentTemplate]);

const handleSelectBackupDir = useCallback(async () => {
if (!window.showDirectoryPicker) return showToast("Your browser does not support folder selection. Use Chrome/Edge.", "error");
try {
  const handle = await window.showDirectoryPicker();
  const h = handle as FileSystemDirectoryHandle & { queryPermission?: (_opts: { mode: 'read' | 'readwrite' }) => Promise<PermissionState>; requestPermission?: (_opts: { mode: 'read' | 'readwrite' }) => Promise<PermissionState> };
  let perm: PermissionState = h.queryPermission ? await h.queryPermission({ mode: 'readwrite' }) : 'granted';
  if (perm !== 'granted' && h.requestPermission) {
    perm = await h.requestPermission({ mode: 'readwrite' });
  }
  if (perm !== 'granted') {
    showToast('Permission denied — backups will not work. Re-select the folder and grant access.', 'error');
    setNeedsBackupPermission(true);
    return;
  }
  await idb.set('smartbill_backup_dir', handle);
  setBackupDirHandle(handle);
  setNeedsBackupPermission(false);
  showToast("Auto-backup folder selected successfully!");
} catch (e: unknown) {
  const err = e as { name?: string; message?: string } | null | undefined;
  if (err && err.name === 'AbortError') return; 
  console.error('Backup dir selection failed:', e);
  showToast('Failed to select backup folder: ' + (err?.message || 'Unknown error'), 'error');
}
}, [showToast, setBackupDirHandle, setNeedsBackupPermission]);

  return {
    handleInputChange,
    handleItemChange,
    handlePartyBlur,
    moveItem,
    duplicateItem,
    handleLogoUpload,
    handleAttachmentUpload,
    handleRemoveAttachment,
    moveTemplateItem,
    handleTemplateColChange,
    copyToClipboard,
    handleSelectBackupDir,
  };
}

export function validateInvoiceForSave(
  invoice: Invoice,
  _activeCompany?: Company,
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const txn = invoice.transactionType;
  const isSalesTxn = txn === 'sale' || txn === 'debit_note';
  if (isSalesTxn && !(invoice.buyerName || '').trim()) {
    errors.push('Party Name is required for sales invoices');
  }
  if (txn === 'purchase' && !(invoice.sellerName || '').trim()) {
    errors.push('Vendor name is required for purchase invoices');
  }
  if (txn === 'credit_note' && !(invoice.buyerName || '').trim()) {
    errors.push('Party name is required for credit notes');
  }
  if (!invoice.items || invoice.items.length === 0) {
    errors.push('Add at least one item');
  }
  if (invoice.items && invoice.items.length > 0) {
    const hasValidItem = invoice.items.some(
      i => (i.description && i.description.trim()) || safeNum(i.price) > 0 || safeNum(i.quantity) > 0,
    );
    if (!hasValidItem) errors.push('Add at least one item with a description, quantity, or price');
  }
  if (invoice.sellerGst) {
    const r = validateGSTIN(invoice.sellerGst);
    if (!r.valid) {
      errors.push(`Seller GSTIN: ${!r.format ? 'format is invalid' : !r.checksum ? 'checksum digit is wrong' : 'invalid'}`);
    }
  }
  if (invoice.buyerGst) {
    const r = validateGSTIN(invoice.buyerGst);
    if (!r.valid) {
      errors.push(`Party GSTIN: ${!r.format ? 'format is invalid' : !r.checksum ? 'checksum digit is wrong' : 'invalid'}`);
    }
  }
  if (invoice.sellerPan && !validatePAN(invoice.sellerPan)) errors.push('Seller PAN format is invalid');
  if (invoice.buyerPan && !validatePAN(invoice.buyerPan)) errors.push('Party PAN format is invalid');
  if (invoice.items) {
    for (let li = 0; li < invoice.items.length; li++) {
      const item = invoice.items[li];
      if (safeNum(item.quantity) < 0) errors.push(`Quantity cannot be negative for "${(item.description || 'item').substring(0, 30)}"`);
      if (safeNum(item.price) < 0) errors.push(`Price cannot be negative for "${(item.description || 'item').substring(0, 30)}"`);
      if (safeNum(item.manualTotal) < 0) errors.push(`Line ${li + 1}: manual total cannot be negative`);
    }
  }
  if (invoice.sellerGst && invoice.buyerGst && String(invoice.sellerGst).toUpperCase() === String(invoice.buyerGst).toUpperCase()) {
    errors.push('Seller and Buyer GSTIN cannot be the same (Section 25(4))');
  }
  if (invoice.buyerGst && txn === 'sale') {
    for (const item of (invoice.items || [])) {
      if (!item.hsn || !String(item.hsn).trim()) errors.push(`HSN mandatory for B2B (item: "${(item.description || '').substring(0, 30)}")`);
    }
  }
  const hasIgst = (invoice.items || []).some(i => safeNum(i.igst) > 0);
  const hasCgstSgst = (invoice.items || []).some(i => safeNum(i.cgst) > 0 || safeNum(i.sgst) > 0);
  if (hasIgst && hasCgstSgst) errors.push('Cannot mix IGST with CGST+SGST on same invoice');
  if (!invoice.placeOfSupply && txn === 'sale') errors.push('Place of Supply is mandatory for sales invoices');
  return { valid: errors.length === 0, errors };
}

export function getCurrentFyTag(date: Date = new Date()): string {
  const m = date.getMonth();
  const y = date.getFullYear();
  const startYear = m >= 3 ? y : y - 1;
  const startTag = String(startYear).slice(-2);
  const endTag = String((startYear + 1) % 100).padStart(2, '0');
  return `${startTag}-${endTag}`;
}

export function prefixForTxnType(txnType: string | undefined): string {
  switch (txnType) {
    case 'sale': return 'INV/';
    case 'purchase': return 'PUR/';
    case 'credit_note': return 'CR/';
    case 'debit_note': return 'DR/';
    case 'quotation': return 'QUO/';
    case 'challan': return 'DC/';
    default: return 'INV/';
  }
}

export function getNextInvoiceNumberForTxn(
  ledger: Invoice[],
  txnType: string | undefined,
): string {
  const prefix = prefixForTxnType(txnType);
  const fyTag = getCurrentFyTag();
  return generateNextInvoiceNumber(ledger, { fyAware: true, fyTag, preferredPrefix: prefix });
}

export function applyStockMovementForInvoice(
  savedInvoice: Invoice,
  products: Product[],
  updateFn: (_fn: (_cur: { products: Product[] }) => Partial<{ products: Product[] }> | null) => void,
  showToast: (_msg: string, _type?: string) => void,
): void {
  const txnType = savedInvoice.transactionType;
  if (!txnType || !['sale', 'purchase', 'credit_note', 'debit_note', 'purchase_debit_note'].includes(txnType)) return;
  const sign = (txnType === 'sale' || txnType === 'debit_note' || txnType === 'purchase_debit_note') ? -1 : 1;
  const items = savedInvoice.items || [];
  if (items.length === 0 || !products || products.length === 0) return;

  const lowStockWarnings: string[] = [];
  let anyChange = false;

  for (const p of products) {
    const descKey = (p.description || '').toLowerCase().trim();
    if (!descKey) continue;
    const matchedItems = items.filter(it => (it.description || '').toLowerCase().trim() === descKey);
    if (matchedItems.length === 0) continue;
    const totalQty = matchedItems.reduce((s, it) => s + safeNum(it.quantity), 0);
    if (totalQty === 0) continue;
    const currentStock = safeNum((p as Product & { currentStock?: number }).currentStock ?? p.openingStock);
    const newStock = currentStock + sign * totalQty;
    if (sign < 0 && newStock < 0) {
      lowStockWarnings.push(`${p.description}: ${currentStock} − ${totalQty} = ${newStock}`);
    }
  }

  updateFn(cur => {
    const currentProducts = cur.products || [];
    const newProducts = currentProducts.map(p => {
      const descKey = (p.description || '').toLowerCase().trim();
      if (!descKey) return p;
      const matchedItems = items.filter(it => (it.description || '').toLowerCase().trim() === descKey);
      if (matchedItems.length === 0) return p;
      const totalQty = matchedItems.reduce((s, it) => s + safeNum(it.quantity), 0);
      if (totalQty === 0) return p;
      const currentStock = safeNum((p as Product & { currentStock?: number }).currentStock ?? p.openingStock);
      const newStock = currentStock + sign * totalQty;
      anyChange = true;
      return { ...p, currentStock: newStock } as Product;
    });
    if (!anyChange) return null;
    return { products: newProducts };
  });

  if (lowStockWarnings.length > 0) {
    showToast(
      `Stock warning: ${lowStockWarnings.join('; ')}. Invoice saved — please review stock levels.`,
      'warning',
    );
  }
}

export function reverseStockMovementForInvoice(
  invoice: Invoice,
  products: Product[],
  updateFn: (_fn: (_cur: { products: Product[] }) => Partial<{ products: Product[] }> | null) => void,
  showToast: (_msg: string, _type?: string) => void,
): void {
  const txnType = invoice.transactionType;
  if (!txnType || !['sale', 'purchase', 'credit_note', 'debit_note', 'purchase_debit_note'].includes(txnType)) return;
  const applySign = (txnType === 'sale' || txnType === 'debit_note' || txnType === 'purchase_debit_note') ? -1 : 1;
  const reverseSign = -applySign;
  const items = invoice.items || [];
  if (items.length === 0 || !products || products.length === 0) return;

  const lowStockWarnings: string[] = [];
  let anyChange = false;

  for (const p of products) {
    const descKey = (p.description || '').toLowerCase().trim();
    if (!descKey) continue;
    const matchedItems = items.filter(it => (it.description || '').toLowerCase().trim() === descKey);
    if (matchedItems.length === 0) continue;
    const totalQty = matchedItems.reduce((s, it) => s + safeNum(it.quantity), 0);
    if (totalQty === 0) continue;
    const currentStock = safeNum((p as Product & { currentStock?: number }).currentStock ?? p.openingStock);
    const newStock = currentStock + reverseSign * totalQty;
    if (reverseSign < 0 && newStock < 0) {
      lowStockWarnings.push(`${p.description}: ${currentStock} − ${totalQty} = ${newStock}`);
    }
  }

  updateFn(cur => {
    const currentProducts = cur.products || [];
    const newProducts = currentProducts.map(p => {
      const descKey = (p.description || '').toLowerCase().trim();
      if (!descKey) return p;
      const matchedItems = items.filter(it => (it.description || '').toLowerCase().trim() === descKey);
      if (matchedItems.length === 0) return p;
      const totalQty = matchedItems.reduce((s, it) => s + safeNum(it.quantity), 0);
      if (totalQty === 0) return p;
      const currentStock = safeNum((p as Product & { currentStock?: number }).currentStock ?? p.openingStock);
      const newStock = currentStock + reverseSign * totalQty;
      anyChange = true;
      return { ...p, currentStock: newStock } as Product;
    });
    if (!anyChange) return null;
    return { products: newProducts };
  });

  if (lowStockWarnings.length > 0) {
    showToast(
      `Stock warning during reversal: ${lowStockWarnings.join('; ')}. Invoice deleted — please review stock levels.`,
      'warning',
    );
  }
}

export function applyStockMovementDeltaForInvoice(
  savedInvoice: Invoice,
  oldItems: Invoice['items'],
  products: Product[],
  updateFn: (_fn: (_cur: { products: Product[] }) => Partial<{ products: Product[] }> | null) => void,
  showToast: (_msg: string, _type?: string) => void,
): void {
  const txnType = savedInvoice.transactionType;
  if (!txnType || !['sale', 'purchase', 'credit_note', 'debit_note', 'purchase_debit_note'].includes(txnType)) return;
  const sign = (txnType === 'sale' || txnType === 'debit_note' || txnType === 'purchase_debit_note') ? -1 : 1;
  const newItems = savedInvoice.items || [];
  const oldItemsArr = oldItems || [];
  if (newItems.length === 0 && oldItemsArr.length === 0) return;
  if (!products || products.length === 0) return;

  const aggregateByDesc = (items: Invoice['items']): Map<string, number> => {
    const m = new Map<string, number>();
    for (const it of items || []) {
      const key = (it.description || '').toLowerCase().trim();
      if (!key) continue;
      m.set(key, (m.get(key) || 0) + safeNum(it.quantity));
    }
    return m;
  };
  const oldMap = aggregateByDesc(oldItemsArr);
  const newMap = aggregateByDesc(newItems);

  const lowStockWarnings: string[] = [];
  let anyChange = false;

  for (const p of products) {
    const descKey = (p.description || '').toLowerCase().trim();
    if (!descKey) continue;
    const oldQty = oldMap.get(descKey) || 0;
    const newQty = newMap.get(descKey) || 0;
    const delta = newQty - oldQty;
    if (delta === 0) continue;
    const currentStock = safeNum((p as Product & { currentStock?: number }).currentStock ?? p.openingStock);
    const newStock = currentStock + sign * delta;
    if (sign < 0 && newStock < 0) {
      lowStockWarnings.push(`${p.description}: ${currentStock} − ${delta} = ${newStock}`);
    }
  }

  updateFn(cur => {
    const currentProducts = cur.products || [];
    const newProducts = currentProducts.map(p => {
      const descKey = (p.description || '').toLowerCase().trim();
      if (!descKey) return p;
      const oldQty = oldMap.get(descKey) || 0;
      const newQty = newMap.get(descKey) || 0;
      const delta = newQty - oldQty;
      if (delta === 0) return p;
      const currentStock = safeNum((p as Product & { currentStock?: number }).currentStock ?? p.openingStock);
      const newStock = currentStock + sign * delta;
      anyChange = true;
      return { ...p, currentStock: newStock } as Product;
    });
    if (!anyChange) return null;
    return { products: newProducts };
  });

  if (lowStockWarnings.length > 0) {
    showToast(
      `Stock warning: ${lowStockWarnings.join('; ')}. Invoice updated — please review stock levels.`,
      'warning',
    );
  }
}
