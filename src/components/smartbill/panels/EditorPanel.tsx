'use client';
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Icons, AutoTextarea, HelpIcon, DateInput, NumberInput } from '@/components/Common';
import {
  formatCurrency,
  safeNum,
  generateNextInvoiceNumber,
  getNewInvoice,
  convertNumberToWords,
  validateGSTIN,
  validatePAN,
  fieldError,
  uuid,
  isInterState,
  coerceItemTaxHeads,

  getStateOptions,
  getStateCodeFromPos,
} from '@/utils';
import {
  MAX_ATTACHMENTS,
  ACCEPTED_ATTACHMENT_TYPES,
} from '@/constants';
import { useAppShellStore } from '../useAppShellStore';
import { useInvoiceEditLock } from '../useInvoiceEditLock';
import {
  validateInvoiceForSave,
  getNextInvoiceNumberForTxn,
} from '../editorHandlers';
import ThemedSelect from '@/components/Common/ThemedSelect';
import type {
  Invoice,
  InvoiceItem,
  InvoiceColumns,
} from '@/types';
import AttachmentThumbnail from './editor/AttachmentThumbnail';
import { useInterStateAutoRebalance } from './editor/useInterStateAutoRebalance';
import {
  computeIsLargeTaxpayer,
  validateHsn as validateHsnPure,
  hsnKey,
  parseExcelPaste,
  autoFillPlaceOfSupply,
} from './editor/editorUtils';
import type { EditorPanelProps } from './editor/editorTypes';

interface ReactLineItemRowProps {
  item: InvoiceItem;
  index: number;
  isFirst: boolean;
  isLast: boolean;
  isDragging: boolean;
  columns: InvoiceColumns | undefined;
  cgstSgstDisabled: boolean;
  igstDisabled: boolean;
  hsnError: string | null;
  productDropdownExpanded: boolean;
  calcAmountPlaceholder: string;
  onItemChange: (_index: number, _field: string, _value: string | number) => void;
  onDescriptionChange: (_index: number, _value: string) => void;
  onDescriptionClick: (_index: number, _query: string, _target: HTMLElement) => void;
  onDescriptionKeyDown: (_e: React.KeyboardEvent<HTMLTextAreaElement>, _index: number, _item: InvoiceItem, _isLast: boolean) => void;
  onHsnBlur: (_index: number, _item: InvoiceItem) => void;
  onMoveUp: (_index: number) => void;
  onMoveDown: (_index: number) => void;
  onDuplicate: (_index: number) => void;
  onDelete: (_index: number) => void;
  onDragStart: (_index: number) => () => void;
  onDragOver: (_index: number) => (_e: React.DragEvent) => void;
  onDragEnd: () => void;
}

const ReactLineItemRow = React.memo(function ReactLineItemRow({
  item,
  index,
  isFirst,
  isLast,
  isDragging,
  columns,
  cgstSgstDisabled,
  igstDisabled,
  hsnError,
  productDropdownExpanded,
  calcAmountPlaceholder,
  onItemChange,
  onDescriptionChange,
  onDescriptionClick,
  onDescriptionKeyDown,
  onHsnBlur,
  onMoveUp,
  onMoveDown,
  onDuplicate,
  onDelete,
  onDragStart,
  onDragOver,
  onDragEnd,
}: ReactLineItemRowProps) {
  const hasManualTotal = item.manualTotal !== undefined && item.manualTotal !== null && item.manualTotal !== '' && safeNum(item.manualTotal) !== 0;
  return (
    <tr draggable onDragStart={onDragStart(index)} onDragOver={onDragOver(index)} onDragEnd={onDragEnd} className={`border-b border-border hover:bg-muted align-top transition-colors group ${isDragging ? 'opacity-40' : ''}`}>

      <td className="table-cell text-center text-muted-foreground font-semibold tabular-nums">
        <div className="flex items-center justify-center gap-1">
          <Icons.GripVertical size={12} className="text-muted-foreground hover:text-foreground cursor-grab active:cursor-grabbing" title="Drag to reorder" />
          {index + 1}
        </div>
      </td>
      <td className="table-cell">
        <div className="relative dropdown-container">

          <AutoTextarea tabIndex={0} aria-label={`Row ${index + 1} description`} role="combobox" aria-haspopup="listbox" aria-expanded={productDropdownExpanded} aria-controls={`product-dropdown-${index}`} aria-required="true" value={item.description || ''} onChange={(e) => onDescriptionChange(index, e.target.value)}
          onClick={(e) => onDescriptionClick(index, item.description || '', e.target as HTMLElement)}
          onKeyDown={(e) => onDescriptionKeyDown(e, index, item, isLast)}
          className="line-item-input resize-none whitespace-pre-wrap font-semibold min-h-[44px]" placeholder="Product details..." />
        </div>
      </td>
      {(columns?.hsn ?? true) && <td className="table-cell"><input type="text" tabIndex={0} aria-label={`Row ${index + 1} HSN code`} aria-invalid={!!hsnError} aria-describedby={hsnError ? `item-${index}-hsn-error` : undefined} value={item.hsn || ''} onChange={(e) => onItemChange(index, 'hsn', e.target.value)} onBlur={() => onHsnBlur(index, item)} className={`line-item-input text-center font-mono ${hsnError ? 'border-destructive' : ''}`} placeholder="Code" />
      {hsnError && <p id={`item-${index}-hsn-error`} className="text-xs text-destructive font-semibold mt-1 leading-tight">{hsnError}</p>}
      </td>}
      <td className="table-cell"><NumberInput min="0" tabIndex={0} aria-label={`Row ${index + 1} quantity`} aria-required="true" value={item.quantity || ''} onChange={(v) => onItemChange(index, 'quantity', v)} className="line-item-input text-center font-mono font-semibold" /></td>
      {(columns?.unit ?? true) && <td className="table-cell"><input type="text" tabIndex={0} aria-label={`Row ${index + 1} unit`} value={item.unit || ''} onChange={(e) => onItemChange(index, 'unit', e.target.value)} className="line-item-input text-center" placeholder="Nos" /></td>}
      <td className="table-cell"><NumberInput min="0" tabIndex={0} aria-label={`Row ${index + 1} price`} aria-required="true" value={item.price || ''} onChange={(v) => onItemChange(index, 'price', v)} className="line-item-input text-right font-mono font-semibold" /></td>
      {(columns?.cgst ?? true) && <td className="table-cell"><NumberInput min="0" max="100" tabIndex={0} aria-label={`Row ${index + 1} CGST percent`} value={item.cgst || ''} onChange={(v) => onItemChange(index, 'cgst', v)} disabled={cgstSgstDisabled} className={`line-item-input text-center font-mono ${cgstSgstDisabled ? 'opacity-50 cursor-not-allowed' : ''}`} /></td>}
      {(columns?.sgst ?? true) && <td className="table-cell"><NumberInput min="0" max="100" tabIndex={0} aria-label={`Row ${index + 1} SGST percent`} value={item.sgst || ''} onChange={(v) => onItemChange(index, 'sgst', v)} disabled={cgstSgstDisabled} className={`line-item-input text-center font-mono ${cgstSgstDisabled ? 'opacity-50 cursor-not-allowed' : ''}`} /></td>}
      {(columns?.igst ?? true) && <td className="table-cell"><NumberInput min="0" max="100" tabIndex={0} aria-label={`Row ${index + 1} IGST percent`} value={item.igst || ''} onChange={(v) => onItemChange(index, 'igst', v)} disabled={igstDisabled} className={`line-item-input text-center font-mono ${igstDisabled ? 'opacity-50 cursor-not-allowed' : ''}`} /></td>}

      {(columns?.cess ?? true) && <td className="table-cell"><NumberInput min="0" max="100" tabIndex={0} aria-label={`Row ${index + 1} Cess percent`} value={item.cessRate || ''} onChange={(v) => onItemChange(index, 'cessRate', v)} className="line-item-input text-center font-mono" /></td>}
      <td className="table-cell text-right text-foreground font-bold whitespace-nowrap">
        <div className="flex items-center justify-end gap-1">
          <NumberInput min="0" tabIndex={0} aria-label={`Row ${index + 1} total amount`} value={item.manualTotal || ''} placeholder={calcAmountPlaceholder} onChange={(v) => onItemChange(index, 'manualTotal', v)} className="line-item-input text-right font-mono font-bold text-primary min-w-0 placeholder:text-foreground/70 placeholder:font-bold" />

          {hasManualTotal && <span title="Manual total override — qty × price edits will not update this line until cleared" className="shrink-0 rounded border border-border bg-muted px-1 py-0.5 text-xs font-bold uppercase tracking-wide text-muted-foreground">manual</span>}
        </div>
      </td>

      {(columns?.actions ?? true) && <td className="table-cell align-top">
        <div className="grid grid-cols-2 gap-1 w-full opacity-40 group-hover:opacity-100 transition-opacity">
          <button type="button" onClick={() => onMoveUp(index)} disabled={isFirst} className="text-muted-foreground hover:text-foreground disabled:opacity-30 disabled:hover:text-muted-foreground p-1 bg-card border border-border rounded text-xs shadow-sm transition-colors min-h-[24px] flex items-center justify-center" aria-label="Move up"><Icons.ArrowUp size={12} /></button>
          <button type="button" onClick={() => onMoveDown(index)} disabled={isLast} className="text-muted-foreground hover:text-foreground disabled:opacity-30 disabled:hover:text-muted-foreground p-1 bg-card border border-border rounded text-xs shadow-sm transition-colors min-h-[24px] flex items-center justify-center" aria-label="Move down"><Icons.ArrowDown size={12} /></button>
          <button type="button" onClick={() => onDuplicate(index)} title="Duplicate Row" className="text-muted-foreground hover:text-primary p-1 bg-card border border-border rounded text-xs shadow-sm transition-colors min-h-[24px] flex items-center justify-center" aria-label="Duplicate row"><Icons.Clone size={12} /></button>
          <button type="button" onClick={() => onDelete(index)} title="Delete Row" className="text-destructive hover:text-destructive font-semibold p-1 rounded transition-colors border border-border hover:border-destructive/20 hover:bg-destructive/10 bg-card shadow-sm min-h-[24px] flex items-center justify-center" aria-label="Delete row"><Icons.Trash size={12} /></button>
        </div>
      </td>}
    </tr>
  );
});

function EditorPanel(props: EditorPanelProps) {
  const {
    invoice, setInvoice, invoiceTotals,
    handleInputChange, handleItemChange,
    addItem, duplicateItem,
    activeCompany, showToast, confirmAction, navigateTo,
    saveToLedger, isSaving, setIsDirty: setIsDirtyProp,
    setPreviewMode,
    undoScanState, setUndoScanState,
    showPartyDropdown, setShowPartyDropdown,
    showProductDropdown, setShowProductDropdown,
    setDropdownPos,
    renderPartyDropdown, renderProductDropdown,
    handleLogoUpload, handleAttachmentUpload,
    moveItem, removeItem,
    handlePartyBlur, handleRemoveAttachment,
  } = props;

  const editLockStatus = useInvoiceEditLock(invoice?.id);
  const readOnlyLocked = editLockStatus === 'denied';

  const [localIsDirty, localSetIsDirty] = useState(false);
  const isDirty = props.isDirty ?? localIsDirty;
  const setIsDirty = setIsDirtyProp ?? localSetIsDirty;

  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const markTouched = (name: string) => () => setTouched(prev => (prev[name] ? prev : { ...prev, [name]: true }));
  const [prevInvoiceId, setPrevInvoiceId] = useState(invoice.id);
  if (prevInvoiceId !== invoice.id) {
    setPrevInvoiceId(invoice.id);
    setTouched({});
  }

  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (!isDirty) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [isDirty]);

  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const dragIndexRef = useRef<number | null>(null);
  const lastDragTargetRef = useRef<number | null>(null);
  const handleDragStart = useCallback((index: number) => () => { setDragIndex(index); dragIndexRef.current = index; lastDragTargetRef.current = null; }, []);
  const handleDragOver = useCallback((index: number) => (e: React.DragEvent) => {
    e.preventDefault();
    if (lastDragTargetRef.current === index) return;
    lastDragTargetRef.current = index;
    const fromIdx = dragIndexRef.current;
    if (fromIdx !== null && fromIdx !== undefined && fromIdx !== index) {
      setInvoice(prev => {
        const items = [...(prev.items || [])];
        if (fromIdx < 0 || fromIdx >= items.length) return prev;
        const moved = items.splice(fromIdx, 1)[0];
        if (!moved) return prev;
        const adjustedIndex = index > fromIdx ? index - 1 : index;
        items.splice(adjustedIndex, 0, moved);
        return { ...prev, items };
      });
      setDragIndex(index);
      dragIndexRef.current = index;
    }
  }, [setInvoice]);
  const handleDragEnd = useCallback(() => { setDragIndex(null); dragIndexRef.current = null; }, []);

  const showGstError = (field: 'sellerGst' | 'buyerGst') => touched[field] && (invoice[field] || '').length > 0 && fieldError(invoice[field], validateGSTIN) === 'invalid';
  const showGstChecksumError = (field: 'sellerGst' | 'buyerGst') => touched[field] && (invoice[field] || '').length > 0 && (() => { const r = validateGSTIN(invoice[field]); return r.format && !r.checksum; })();
  const showPanError = (field: 'sellerPan' | 'buyerPan') => touched[field] && (invoice[field] || '').length > 0 && fieldError(invoice[field], validatePAN) === 'invalid';
  const showDateError = touched['date'] && !invoice.date;

  const isLargeTaxpayer: boolean = computeIsLargeTaxpayer(activeCompany);

  const validateHsn = (hsn: string): { valid: boolean; error: string | null } => validateHsnPure(hsn, isLargeTaxpayer);

  const [hsnTouched, setHsnTouched] = useState<Record<string, boolean>>({});
  const handleHsnBlur = useCallback((index: number, item: InvoiceItem) => {
    setHsnTouched(prev => { const k = hsnKey(index, item); return prev[k] ? prev : { ...prev, [k]: true }; });
  }, []);
  const showHsnError = (index: number, item: InvoiceItem): string | null => {
    if (!hsnTouched[hsnKey(index, item)]) return null;
    return validateHsn(item.hsn).error;
  };

  const handleDescriptionChange = useCallback((index: number, value: string) => {
    handleItemChange(index, 'description', value);
    setShowProductDropdown({ index, query: value });
  }, [handleItemChange, setShowProductDropdown]);
  const handleDescriptionClick = useCallback((index: number, query: string, target: HTMLElement) => {
    setShowProductDropdown({ index, query });
    setDropdownPos(target.getBoundingClientRect());
  }, [setShowProductDropdown, setDropdownPos]);
  const handleDescriptionKeyDown = useCallback((e: React.KeyboardEvent<HTMLTextAreaElement>, index: number, item: InvoiceItem, isLast: boolean) => {
    if (e.key === 'Enter' && !e.shiftKey && isLast) { e.preventDefault(); addItem(); }
    if (e.key === 'ArrowDown') { e.preventDefault(); const firstOption = document.querySelector('.dropdown-option'); if (firstOption) (firstOption as HTMLElement).focus(); }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
      e.preventDefault();
      setInvoice(prev => {
        const items = [...(prev.items || [])];
        const dup = { ...item, id: uuid() };
        items.splice(index + 1, 0, dup);
        return { ...prev, items };
      });
      setIsDirty(true);
    }
  }, [addItem, setInvoice, setIsDirty]);
  const handleItemMoveUp = useCallback((index: number) => moveItem(index, 'up'), [moveItem]);
  const handleItemMoveDown = useCallback((index: number) => moveItem(index, 'down'), [moveItem]);
  const handleItemDuplicate = useCallback((index: number) => duplicateItem(index), [duplicateItem]);
  const handleItemDelete = useCallback((index: number) => removeItem(index), [removeItem]);

  const [metaExpanded, setMetaExpanded] = useState(true);
  const [shippingExpanded, setShippingExpanded] = useState(true);
  const [einvoiceExpanded, setEinvoiceExpanded] = useState(false);
  const shippingDeps = [invoice.isExport, invoice.isSez, invoice.placeOfSupply, invoice.ewayBillNo, invoice.vehicleNo, invoice.modeOfTransport] as const;
  const [prevShippingDeps, setPrevShippingDeps] = useState<readonly unknown[] | null>(null);
  if (prevShippingDeps === null || prevShippingDeps.some((v, i) => v !== shippingDeps[i])) {
    setPrevShippingDeps(shippingDeps);
    if (shippingDeps.some(Boolean)) setShippingExpanded(true);
  }
  const [prevIrn, setPrevIrn] = useState<string | null | undefined>(null);
  if (prevIrn !== invoice.irn) {
    setPrevIrn(invoice.irn);
    if (invoice.irn) setEinvoiceExpanded(true);
  }

  const interState: boolean | null = isInterState(invoice.sellerGst || '', invoice.placeOfSupply || '');
  const cgstSgstDisabled = interState === true;
  const igstDisabled = interState === false;

  useInterStateAutoRebalance(invoice, setInvoice);

  return (
    <>
<h1 className="sr-only">Invoice Editor</h1>

{readOnlyLocked && (
  <div
    className="bg-[var(--sb-warning-soft)] border border-[color-mix(in_oklch,var(--sb-warning)_30%,transparent)] rounded-xl p-3 flex items-start gap-3"
    role="alert"
  >
    <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-[var(--sb-warning-soft)] text-[var(--sb-warning-ink)] shrink-0"><Icons.TriangleExclamation size={16} /></span>
    <div>
      <p className="text-xs font-bold text-[var(--sb-warning-ink)] uppercase tracking-wider">Read-Only — invoice open in another tab</p>
      <p className="text-xs text-[var(--sb-warning-ink)] font-medium mt-0.5">This invoice is currently being edited in another tab or window, so SmartBILL has locked it here to prevent conflicting saves. Edits and saves are disabled on this tab until the other tab closes the invoice. All figures and the A4 preview below remain fully available.</p>
    </div>
  </div>
)}
<div className="space-y-4 animate-fade-in" inert={readOnlyLocked || undefined}>

{activeCompany?.isCompositionDealer && (
<div className="bg-[var(--sb-warning-soft)] border border-[color-mix(in_oklch,var(--sb-warning)_30%,transparent)] rounded-xl p-3 flex items-start gap-3">
<span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-[var(--sb-warning-soft)] text-[var(--sb-warning-ink)] shrink-0"><Icons.Percent size={16} /></span>
<div>
<p className="text-xs font-bold text-[var(--sb-warning-ink)] uppercase tracking-wider">Composition Dealer — {activeCompany.compositionRate || 1}% rate</p>
<p className="text-xs text-[var(--sb-warning-ink)] font-medium mt-0.5">{activeCompany.name} is registered under the Composition Scheme. Composition dealers cannot charge GST on sales invoices (tax is paid on turnover instead) and cannot claim Input Tax Credit. The A4 preview will display "Composition Tax Invoice" automatically.</p>
</div>
</div>
)}
<div className="flex flex-col xl:flex-row justify-between items-stretch xl:items-center card !p-4 bg-card gap-3 border border-border shadow-sm rounded-xl">

<div className="flex items-center space-x-3 shrink-0"><h2 className="section-title text-lg whitespace-nowrap"><Icons.FileText className="mr-3 text-primary" /> Invoice Editor{invoice.transactionType && invoice.transactionType !== 'sale' && (<span className={`text-xs font-bold uppercase tracking-wider px-2 py-1 rounded-md ml-2 ${invoice.transactionType === 'purchase' ? 'bg-[var(--sb-warning-soft)] text-[var(--sb-warning-ink)]' : invoice.transactionType === 'credit_note' ? 'bg-destructive/10 text-destructive' : invoice.transactionType === 'debit_note' ? 'bg-[var(--sb-warning-soft)] text-[var(--sb-warning-ink)]' : invoice.transactionType === 'quotation' ? 'bg-primary/10 text-primary' : invoice.transactionType === 'challan' ? 'bg-secondary text-muted-foreground' : 'bg-secondary text-muted-foreground'}`}>{invoice.transactionType.replace('_', ' ')}</span>)}</h2></div>
<div className="flex flex-wrap items-center gap-2 w-full xl:flex-1 min-w-0 xl:justify-end">

<div className="flex flex-wrap items-center gap-2 flex-auto min-w-[280px]">

<div className="relative flex-1 min-w-[172px]">
<ThemedSelect id="txn-type" value={invoice.transactionType || 'sale'} aria-label="Transaction type" onChange={(e) => { const txn = e.target.value as Invoice['transactionType']; setInvoice(prev => {  const ledger = activeCompany?.ledger || []; const alreadySaved = ledger.some(l => l.id === prev.id); return { ...prev, transactionType: txn, ...(alreadySaved ? {} : { invoiceNumber: getNextInvoiceNumberForTxn(ledger, txn) }) }; }); setIsDirty(true); }} className="input-field cursor-pointer text-sm font-semibold py-2 pr-8 w-full shadow-sm border-border appearance-none" title="Choose where to save this document">
<option value="sale">📋 Sales Register</option>
<option value="purchase">🛒 Purchase Register</option>
<option value="credit_note">↩️ Credit Note</option>
<option value="debit_note">↗️ Debit Note</option>
<option value="quotation">📝 Quotation</option>
<option value="challan">🚚 Delivery Challan</option>
<option value="bill_of_supply">📝 Bill of Supply (Composition)</option>
</ThemedSelect>
</div>

<div className="relative flex-1 min-w-[164px]">
<ThemedSelect id="supply-type" value={invoice.supplyType || 'independent'} aria-label="Supply type" onChange={(e) => { setInvoice(prev => ({ ...prev, supplyType: e.target.value as Invoice['supplyType'] })); setIsDirty(true); }} className="input-field cursor-pointer text-sm font-semibold py-2 pr-8 w-full shadow-sm border-border appearance-none" title="Supply type (Section 8 CGST Act)">
<option value="independent">Independent Supply</option>
<option value="composite">Composite (principal rate)</option>
<option value="mixed">Mixed (highest rate)</option>
</ThemedSelect>
</div>

<div className="relative flex-1 min-w-[172px]">
<ThemedSelect id="export-type" value={invoice.isExport ? (invoice.exportType || 'lut') : invoice.isSez ? (invoice.sezType === 'without_igst' ? 'sez_without' : 'sez_with') : 'domestic'} aria-label="Export or SEZ type" onChange={(e) => {
const v = e.target.value;
setInvoice(prev => ({ ...prev, isExport: v.startsWith('export'), exportType: v === 'export_lut' ? 'lut' : v === 'export_igst' ? 'igst' : undefined, isSez: v.startsWith('sez'), sezType: v === 'sez_with' ? 'with_igst' : v === 'sez_without' ? 'without_igst' : undefined }));
setIsDirty(true);
}} className="input-field cursor-pointer text-sm font-semibold py-2 pr-8 w-full shadow-sm border-border appearance-none" title="Export/SEZ type">
<option value="domestic">🏠 Domestic Sale</option>
<option value="export_lut">🌍 Export under LUT (0% GST)</option>
<option value="export_igst">🌍 Export with IGST</option>
<option value="sez_with">🏭 SEZ with IGST</option>
<option value="sez_without">🏭 SEZ without IGST (LUT)</option>
</ThemedSelect>
</div>
</div>

<div className="flex flex-wrap items-center gap-2 flex-auto min-w-[300px]">
<button type="button" onClick={() => { if (readOnlyLocked) { showToast('This invoice is being edited in another tab — it is read-only here.', 'warning'); return; } const v = validateInvoiceForSave(invoice, activeCompany); if (!v.valid) { showToast(v.errors.join('\n'), 'error'); return; } saveToLedger(false); }} disabled={isSaving || readOnlyLocked} aria-keyshortcuts="Control+S Meta+S Control+Enter" className="btn-primary px-4 py-2 rounded-lg font-medium transition-colors flex items-center justify-center shadow-sm whitespace-nowrap disabled:opacity-70 disabled:cursor-not-allowed">
{isSaving ? <Icons.Loader size={16} className="mr-2 animate-spin shrink-0" /> : <Icons.BookOpen size={16} className="mr-2 shrink-0" />} Save <kbd className="ml-2 text-xs font-mono border border-current px-1.5 py-0.5 rounded hidden lg:inline-flex">{typeof navigator !== 'undefined' && /Mac|iPod|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl'}S</kbd>
</button>

<button type="button" onClick={() => { if (readOnlyLocked) { showToast('This invoice is being edited in another tab — it is read-only here.', 'warning'); return; } const st = useAppShellStore.getState(); if (st.saveAndNewInvoice) st.saveAndNewInvoice(); else saveToLedger(false); }} disabled={isSaving || readOnlyLocked} className="btn-secondary px-4 py-2 rounded-lg font-medium transition-colors flex items-center justify-center whitespace-nowrap disabled:opacity-70 disabled:cursor-not-allowed" title="Save and start a new invoice"><Icons.Plus size={16} className="mr-2 shrink-0" /> Save &amp; New</button>

<button type="button" onClick={() => { setPreviewMode('single'); navigateTo('preview', { force: true }); }} className="btn-secondary px-4 py-2 rounded-lg font-medium transition-colors flex items-center justify-center whitespace-nowrap"><Icons.FileText size={16} className="mr-2 shrink-0" /> Preview</button>

<button type="button" onClick={() => { confirmAction("Clear current invoice and start a new one?", () => { setInvoice(getNewInvoice(activeCompany)); setIsDirty(false); showToast("New invoice started."); }); }} className="btn-secondary px-4 py-2 rounded-lg font-medium transition-colors flex items-center justify-center whitespace-nowrap" title="Clear the current invoice and start a fresh one"><Icons.ArrowsRotate size={16} className="mr-2 shrink-0" /> Reset Invoice</button>
<button type="button" onClick={() => { const start = () => { const inv = getNewInvoice(activeCompany); inv.transactionType = 'quotation'; setInvoice(inv); setPreviewMode('single'); setIsDirty(false); navigateTo('edit', { force: true }); showToast('New quotation started.'); };
if (isDirty) confirmAction("Discard unsaved changes and start a new quotation?", start); else start(); }} className="btn-secondary px-4 py-2 rounded-lg font-medium transition-colors flex items-center justify-center whitespace-nowrap text-primary border-primary/30 hover:border-primary/40 hover:bg-primary/10" title="Start a new quotation"><Icons.FileText size={16} className="mr-2 shrink-0" /> New Quotation</button>
<button type="button" onClick={() => { const start = () => { const inv = getNewInvoice(activeCompany); inv.transactionType = 'challan'; setInvoice(inv); setPreviewMode('single'); setIsDirty(false); navigateTo('edit', { force: true }); showToast('New delivery challan started.'); };
if (isDirty) confirmAction("Discard unsaved changes and start a new delivery challan?", start); else start(); }} className="btn-secondary px-4 py-2 rounded-lg font-medium transition-colors flex items-center justify-center whitespace-nowrap text-[var(--sb-info-ink,var(--foreground))]" title="Start a new delivery challan"><Icons.Receipt size={16} className="mr-2 shrink-0" /> New Delivery Challan</button>

{undoScanState && (
<button type="button" onClick={() => { setInvoice(undoScanState); setUndoScanState(null); showToast('Scan reverted.'); }} className="btn-secondary px-4 py-2 rounded-lg font-medium transition-colors flex items-center justify-center whitespace-nowrap text-[var(--sb-warning-ink,var(--foreground))] hover:bg-[var(--sb-warning-soft)]" title="Revert the editor to the invoice as it was before the AI scan"><Icons.ArrowsRotate size={16} className="mr-2 shrink-0" /> Undo Scan</button>
)}
{invoice.transactionType === 'quotation' && (
<button type="button" onClick={() => { setInvoice(prev => ({ ...prev, transactionType: 'sale', invoiceNumber: generateNextInvoiceNumber(activeCompany.ledger, { preferredPrefix: 'INV-' }) })); setIsDirty(true); showToast('Quotation converted to invoice!'); }} className="btn-secondary px-4 py-2 rounded-lg font-medium transition-colors flex items-center justify-center whitespace-nowrap text-primary border-primary/30 hover:border-primary/40 hover:bg-primary/10" title="Turn this quotation into a sales invoice (new INV- number)"><Icons.ArrowRightArrowLeft size={16} className="mr-2 shrink-0" /> Convert to Invoice</button>
)}
{(activeCompany.ledger || []).some(inv => inv.id === invoice.id) && (
<button type="button" aria-keyshortcuts="Control+Shift+S Meta+Shift+S" onClick={() => { if (readOnlyLocked) { showToast('This invoice is being edited in another tab — it is read-only here.', 'warning'); return; } saveToLedger(true); }} disabled={isSaving || readOnlyLocked} className="btn-secondary px-4 py-2 rounded-lg font-medium transition-colors flex items-center justify-center whitespace-nowrap text-[var(--sb-warning-ink,var(--foreground))] hover:bg-[var(--sb-warning-soft)] disabled:opacity-70 disabled:cursor-not-allowed" title="Save a copy of this invoice as a new ledger entry"><Icons.Clone size={16} className="mr-2 shrink-0" /> Save as New</button>
)}
</div>
</div>
</div>
<div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
<div className="card p-4">

<button type="button" onClick={() => setMetaExpanded(!metaExpanded)} className="w-full flex justify-between items-center border-b border-border pb-3 mb-4 text-foreground uppercase tracking-wider text-sm font-semibold hover:text-primary transition-colors group" aria-expanded={metaExpanded} aria-controls="document-meta-section">
<span className="flex items-center"><Icons.FileText size={14} className="text-muted-foreground mr-2" />Document Meta</span>
<Icons.ChevronDown size={12} className={`text-muted-foreground transition-transform ${metaExpanded ? 'rotate-180' : ''} group-hover:text-primary`} />
</button>
<div id="document-meta-section" className={`grid grid-cols-1 sm:grid-cols-2 gap-4 ${!metaExpanded ? 'hidden' : ''}`}>
<div><label htmlFor="invoice-invoiceNumber" className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider">Invoice Number <span className="text-destructive">*</span></label><input id="invoice-invoiceNumber" type="text" name="invoiceNumber" value={invoice.invoiceNumber || ''} onChange={handleInputChange} onBlur={markTouched('invoiceNumber')} maxLength={50} required aria-required="true" aria-invalid={touched['invoiceNumber'] && !invoice.invoiceNumber} className={`input-field font-semibold ${touched['invoiceNumber'] && !invoice.invoiceNumber ? 'border-destructive' : ''}`} /></div>
<div><label htmlFor="invoice-poNumber" className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider">PO Number</label><input id="invoice-poNumber" type="text" name="poNumber" value={invoice.poNumber || ''} onChange={handleInputChange} className="input-field" placeholder="Optional" /></div>
<div><label htmlFor="invoice-date" className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider">Date <span className="text-destructive">*</span></label><DateInput id="invoice-date" name="date" value={invoice.date || ''} onChange={(iso) => handleInputChange({ target: { name: 'date', value: iso, type: 'text' } } as unknown as React.ChangeEvent<HTMLInputElement>)} onBlur={markTouched('date')} required aria-required="true" aria-invalid={showDateError} aria-describedby={showDateError ? 'invoice-date-error' : undefined} className={!invoice.date ? 'border-destructive' : ''} />{showDateError && <p id="invoice-date-error" className="text-destructive text-xs mt-1">Date is required</p>}</div>
<div><label htmlFor="invoice-dueDate" className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider">Due Date</label><DateInput id="invoice-dueDate" name="dueDate" value={invoice.dueDate || ''} onChange={(iso) => handleInputChange({ target: { name: 'dueDate', value: iso, type: 'text' } } as unknown as React.ChangeEvent<HTMLInputElement>)} /></div>
<div><label htmlFor="invoice-reverseCharge" className="flex items-center gap-1.5 block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider">Reverse Charge <HelpIcon text="Reverse Charge Mechanism (RCM): the recipient pays GST directly to the government instead of the supplier. Applicable for specific services (GTA, legal, import) and unregistered supplier purchases." label="Help: Reverse Charge" /></label><ThemedSelect id="invoice-reverseCharge" name="reverseCharge" value={invoice.reverseCharge || 'No'} onChange={handleInputChange} className="input-field cursor-pointer font-medium"><option value="No">No</option><option value="Yes">Yes</option></ThemedSelect></div>

<div><label htmlFor="invoice-currency" className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider">Currency {invoice.currency && invoice.currency !== 'INR' && <span className="text-primary normal-case font-medium min-w-0 truncate">· converted at ₹{invoice.exchangeRate || '—'}</span>}</label>
<div className="eq-row-fill">
<ThemedSelect id="invoice-currency" value={invoice.currency || 'INR'} aria-label="Invoice currency" onChange={(e) => { setInvoice(prev => ({ ...prev, currency: e.target.value })); setIsDirty(true); }} className="input-field cursor-pointer w-full font-medium">
<option value="INR">₹ INR</option>
<option value="USD">$ USD</option>
<option value="EUR">€ EUR</option>
<option value="GBP">£ GBP</option>
<option value="AED">AED</option>
<option value="SGD">S$ SGD</option>
</ThemedSelect>
{invoice.currency && invoice.currency !== 'INR' && (
<input type="number" step="0.01" min="0" inputMode="decimal" aria-label="Exchange rate" value={invoice.exchangeRate || ''} onChange={(e) => { setInvoice(prev => ({ ...prev, exchangeRate: safeNum(e.target.value) })); setIsDirty(true); }} className="input-field w-full font-mono" placeholder="Exchange Rate" />
)}
</div>
</div>
</div>
</div>
<div className="card p-4 space-y-3">

<button type="button" onClick={() => setShippingExpanded(!shippingExpanded)} className="w-full flex justify-between items-center border-b border-border pb-3 mb-4 text-foreground uppercase tracking-wider text-sm font-semibold hover:text-primary transition-colors group" aria-expanded={shippingExpanded} aria-controls="shipping-section">
<span className="flex items-center"><Icons.Truck size={14} className="text-muted-foreground mr-2" />Shipping &amp; Logistics</span>
<Icons.ChevronDown size={12} className={`text-muted-foreground transition-transform ${shippingExpanded ? 'rotate-180' : ''} group-hover:text-primary`} />
</button>
<div id="shipping-section" className={`space-y-4 ${!shippingExpanded ? 'hidden' : ''}`}>
<div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
{invoice.fields?.placeOfSupply !== false ? <div><label htmlFor="invoice-placeOfSupply" className="flex items-center gap-1.5 block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider">Place of Supply <HelpIcon text="Place of Supply determines whether CGST+SGST (intra-state) or IGST (inter-state) applies. It's the location where goods/services are delivered. For goods, it's usually the buyer's location. For services, it depends on Section 12/13 of IGST Act." label="Help: Place of Supply" learnMoreUrl="https://www.gst.gov.in/" /></label><ThemedSelect id="invoice-placeOfSupply" aria-label="Place of Supply state" searchable value={(() => { const code = getStateCodeFromPos(invoice.placeOfSupply || ''); if (!code) return ''; const opt = getStateOptions().find(o => o.value.startsWith(`${code}-`)); return opt ? opt.value : ''; })()} onChange={(e) => { const v = e.target.value; const code = v ? v.substring(0, 2) : ''; setInvoice(prev => ({ ...prev, placeOfSupply: code })); setIsDirty(true); }} className="input-field cursor-pointer"><option value="">Select State</option>{getStateOptions().map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}</ThemedSelect></div> : <div className="block"></div>}
{invoice.fields?.modeOfTransport !== false ? <div><label htmlFor="invoice-modeOfTransport" className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider">Mode of Transport</label><input id="invoice-modeOfTransport" type="text" name="modeOfTransport" value={invoice.modeOfTransport || ''} onChange={handleInputChange} className="input-field" placeholder="e.g. Road" /></div> : <div className="block"></div>}
</div>
<div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
<div><label htmlFor="invoice-vehicleNo" className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider">Vehicle No.</label><input id="invoice-vehicleNo" type="text" name="vehicleNo" value={invoice.vehicleNo || ''} onChange={handleInputChange} className="input-field" placeholder="Optional" /></div>
<div><label htmlFor="invoice-ewayBillNo" className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider">E-way Bill No.</label><input id="invoice-ewayBillNo" type="text" name="ewayBillNo" value={invoice.ewayBillNo || ''} onChange={handleInputChange} className="input-field" placeholder="Optional" /></div>
</div>
<div><label htmlFor="invoice-batchNo" className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider">Batch/Lot No.</label><input id="invoice-batchNo" type="text" name="batchNo" value={invoice.batchNo || ''} onChange={handleInputChange} className="input-field" placeholder="Optional — for inventory batch tracking" /></div>

{(invoice.isExport && invoice.exportType === 'lut') || (invoice.isSez && invoice.sezType === 'without_igst') ? (
<div className="mt-2 border-t border-border pt-4 rounded-lg bg-primary/10 -mx-1 px-3 py-3">
<h4 className="text-xs font-bold text-primary uppercase tracking-wider mb-3 flex items-center"><Icons.Ship size={14} className="text-primary mr-2" />{invoice.isExport ? 'Export under LUT' : 'SEZ without IGST (LUT)'} — Documentation</h4>
<div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
<div><label htmlFor="invoice-lutNumber" className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider">LUT / Bond Number</label><input id="invoice-lutNumber" type="text" name="lutNumber" value={invoice.lutNumber || ''} onChange={handleInputChange} className="input-field font-mono text-sm" placeholder="e.g. AD270324000123X" /></div>
<div><label htmlFor="invoice-lutExpiryDate" className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider">LUT Expiry Date</label><DateInput id="invoice-lutExpiryDate" name="lutExpiryDate" value={invoice.lutExpiryDate || ''} onChange={(iso) => handleInputChange({ target: { name: 'lutExpiryDate', value: iso, type: 'text' } } as unknown as React.ChangeEvent<HTMLInputElement>)} /><p className="text-xs text-muted-foreground italic mt-1">LUT validity: 1 year from date of filing. Export under LUT is invalid after expiry.</p></div>
<div><label htmlFor="invoice-shippingBillNo" className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider">Shipping Bill No.</label><input id="invoice-shippingBillNo" type="text" name="shippingBillNo" value={invoice.shippingBillNo || ''} onChange={handleInputChange} className="input-field font-mono text-sm" placeholder="Port + Year + No." /></div>
<div><label htmlFor="invoice-shippingBillDate" className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider">Shipping Bill Date</label><DateInput id="invoice-shippingBillDate" name="shippingBillDate" value={invoice.shippingBillDate || ''} onChange={(iso) => handleInputChange({ target: { name: 'shippingBillDate', value: iso, type: 'text' } } as unknown as React.ChangeEvent<HTMLInputElement>)} /></div>
<div><label htmlFor="invoice-portOfLoading" className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider">Port of Loading</label><input id="invoice-portOfLoading" type="text" name="portOfLoading" value={invoice.portOfLoading || ''} onChange={handleInputChange} className="input-field" placeholder="e.g. INMUN1 (Mundra)" /></div>
<div><label htmlFor="invoice-portOfDischarge" className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider">Port of Discharge</label><input id="invoice-portOfDischarge" type="text" name="portOfDischarge" value={invoice.portOfDischarge || ''} onChange={handleInputChange} className="input-field" placeholder="e.g. USNYC (New York)" /></div>
<div><label htmlFor="invoice-countryOfDestination" className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider">Country of Destination</label><input id="invoice-countryOfDestination" type="text" name="countryOfDestination" value={invoice.countryOfDestination || ''} onChange={handleInputChange} className="input-field" placeholder="e.g. United States" /></div>
</div>

{invoice.isExport && invoice.exportType === 'lut' && invoice.lutExpiryDate && new Date(invoice.lutExpiryDate) < new Date(new Date().toDateString()) && (
<div className="mt-3 flex items-start gap-2 bg-[var(--sb-warning-soft)] border border-[color-mix(in_oklch,var(--sb-warning)_40%,transparent)] rounded-lg px-3 py-2.5">
<span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-[var(--sb-warning-soft)] text-[var(--sb-warning-ink)] shrink-0 mt-0.5"><Icons.TriangleExclamation size={12} /></span>
<div><p className="text-xs font-bold text-[var(--sb-warning-ink)]">LUT has expired</p><p className="text-xs text-[var(--sb-warning-ink)] font-medium mt-0.5 leading-snug">LUT has expired — export must be made under IGST or LUT must be renewed. Expiry date: {invoice.lutExpiryDate}.</p></div>
</div>
)}
</div>
) : null}

<div className="mt-2 border-t border-border pt-4">
<button type="button" onClick={() => setEinvoiceExpanded(!einvoiceExpanded)} className="w-full flex justify-between items-center text-muted-foreground uppercase tracking-wider text-xs font-bold mb-3 hover:text-primary transition-colors group" aria-expanded={einvoiceExpanded} aria-controls="einvoice-section">
<span className="flex items-center"><Icons.Qrcode size={14} className="text-muted-foreground mr-2" />E-Invoice Details (IRN / QR)</span>
<Icons.ChevronDown size={12} className={`text-muted-foreground transition-transform ${einvoiceExpanded ? 'rotate-180' : ''} group-hover:text-primary`} />
</button>
<div id="einvoice-section" className={`grid grid-cols-1 sm:grid-cols-2 gap-4 ${!einvoiceExpanded ? 'hidden' : ''}`}>
<div><label htmlFor="invoice-irn" className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider">IRN (Invoice Reference No.)</label><input id="invoice-irn" type="text" name="irn" value={invoice.irn || ''} onChange={handleInputChange} className={`input-field font-mono text-sm ${invoice.irn ? 'bg-muted' : ''}`} placeholder="Auto-generated via NIC API" readOnly={!!invoice.irn} /></div>
<div><label htmlFor="invoice-ackNo" className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider">ACK No.</label><input id="invoice-ackNo" type="text" name="ackNo" value={invoice.ackNo || ''} onChange={handleInputChange} className="input-field font-mono text-sm" placeholder="NIC acknowledgement no." /></div>
</div>
<div className={`grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4 ${!einvoiceExpanded ? 'hidden' : ''}`}>
<div><label htmlFor="invoice-ackDate" className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider">ACK Date</label><DateInput id="invoice-ackDate" name="ackDate" value={invoice.ackDate || ''} onChange={(iso) => handleInputChange({ target: { name: 'ackDate', value: iso, type: 'text' } } as unknown as React.ChangeEvent<HTMLInputElement>)} /></div>
<div className="flex items-end gap-2">
<button type="button" onClick={() => showToast('E-Invoice generation requires NIC API integration. Connect your NIC credentials in Settings → API Keys. This feature will be available once NIC API access is configured.', 'info')} className="flex-1 bg-card text-muted-foreground border border-border hover:bg-muted px-3 py-2 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center shadow-sm"><Icons.Bolt size={12} className="mr-1.5 text-[var(--sb-warning-ink)]" />Generate IRN</button>
{invoice.irn && <button type="button" onClick={() => showToast('QR code area is shown on the A4 preview when IRN is present. Actual QR generation requires a QR library + signed IRN payload from NIC.', 'info')} className="flex-1 bg-card text-muted-foreground border border-border hover:bg-muted px-3 py-2 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center shadow-sm"><Icons.Qrcode size={12} className="mr-1.5 text-muted-foreground" />View QR</button>}
</div>
</div>
</div>
</div>
</div>
</div>
<div className="card p-4 space-y-3">
<div className="flex flex-wrap justify-between items-center border-b border-border pb-2.5 mb-3 gap-3">
<h3 className="text-sm font-semibold text-foreground uppercase tracking-wider">Parties Involved</h3>
<div className="flex items-center gap-2 flex-wrap">

<label className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground bg-[color-mix(in_oklch,var(--sb-warning)_5%,transparent)] border border-[color-mix(in_oklch,var(--sb-warning)_30%,transparent)] hover:bg-[var(--sb-warning-soft)] px-3 py-1.5 rounded-md cursor-pointer transition-colors" title="Section 10(b) IGST Act — when billing party ≠ delivery party">
<input type="checkbox" checked={!!invoice.billToShipTo} onChange={(e) => {
const enabled = e.target.checked;
setInvoice(prev => {
const next = { ...prev, billToShipTo: enabled };
if (enabled && !next.shipToState && next.placeOfSupply) {
next.shipToState = next.placeOfSupply;
}
if (!enabled) {
next.shipToName = undefined;
next.shipToAddress = undefined;
next.shipToGst = undefined;
next.shipToState = undefined;
}
return next;
});
setIsDirty(true);
}} className="w-4 h-4 rounded border-border text-[var(--sb-warning-ink)] focus:ring-ring cursor-pointer" />
Bill-To / Ship-To
{invoice.billToShipTo && <span className="text-xs text-[var(--sb-warning-ink)] font-bold">§10(b)</span>}
</label>
</div>
</div>

<div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">

<div className="border border-border rounded-xl p-3 bg-muted/50 flex flex-col">
<div className="flex justify-between items-center mb-2 gap-2">
<h4 className="text-xs font-bold text-muted-foreground uppercase tracking-wider flex items-center"><Icons.Image size={12} className="text-muted-foreground mr-1.5" />Logo</h4>
<div className="flex items-center gap-2">
<label htmlFor="invoice-logo-upload" className="cursor-pointer text-xs flex items-center text-muted-foreground hover:text-primary bg-card hover:bg-primary/10 px-2.5 py-1.5 rounded-md font-semibold transition-colors border border-border hover:border-primary/20"><Icons.Image size={12} className="mr-1.5" /> {invoice.logo ? 'Change Logo' : 'Upload Logo'} <input id="invoice-logo-upload" type="file" accept="image/*" className="hidden" onChange={handleLogoUpload} /></label>
{invoice.logo && <button type="button" onClick={() => { setInvoice(prev => ({ ...prev, logo: '' })); setIsDirty(true); showToast('Logo removed from this invoice.', 'info'); }} className="cursor-pointer text-xs flex items-center text-destructive hover:text-destructive/80 bg-card px-2.5 py-1.5 rounded-md font-semibold transition-colors border border-border hover:border-destructive/30"><Icons.Times size={12} className="mr-1.5" /> Remove</button>}
</div>
</div>

<div className="flex-1 flex items-center justify-center rounded-lg border border-dashed border-border bg-card min-h-20 p-2">
{invoice.logo ? <img src={invoice.logo} alt="Company Logo" className="max-h-16 w-auto object-contain" /> /* eslint-disable-line @next/next/no-img-element */ : <span className="text-xs text-muted-foreground italic text-center px-2">No logo yet — it prints beside the company name on the A4 sheet.</span>}
</div>
</div>

<div className="border border-border rounded-xl p-3 bg-muted/50 flex flex-col">
<div className="flex justify-between items-center mb-2">
<h4 className="text-xs font-bold text-muted-foreground uppercase tracking-wider flex items-center"><Icons.Paperclip size={12} className="text-muted-foreground mr-1.5" />Attachments {(invoice.attachments || []).length > 0 && <span className="ml-1.5 px-1.5 py-0.5 rounded-full bg-secondary text-secondary-foreground text-xs font-bold tabular-nums">{(invoice.attachments || []).length}/{MAX_ATTACHMENTS}</span>}</h4>
<label htmlFor="invoice-attachments-upload" className={`cursor-pointer text-xs flex items-center text-muted-foreground hover:text-primary bg-card hover:bg-primary/10 px-2.5 py-1.5 rounded-md font-semibold transition-colors border border-border hover:border-primary/20 ${(invoice.attachments || []).length >= MAX_ATTACHMENTS ? 'opacity-50 pointer-events-none' : ''}`}><Icons.Upload size={12} className="mr-1.5" /> Upload Files <input id="invoice-attachments-upload" type="file" accept={ACCEPTED_ATTACHMENT_TYPES} multiple className="hidden" onChange={handleAttachmentUpload} /></label>
</div>
<p className="text-xs text-muted-foreground font-medium mb-2">PNG, JPG, PDF, AI, PSD · max 2MB each · internal reference only (not printed)</p>
{(invoice.attachments || []).length === 0 ? (
<p className="flex-1 flex items-center justify-center rounded-lg border border-dashed border-border bg-card text-xs text-muted-foreground italic min-h-20">No files attached.</p>
) : (
<div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,120px),1fr))] gap-2">
{(invoice.attachments || []).map(att => {
const isImage = /^image\//.test(att.type) || /\.(png|jpe?g)$/i.test(att.name);
return (
<div key={att.id} className="relative group border border-border rounded-lg bg-card p-2 shadow-sm">
{isImage ? (
<AttachmentThumbnail att={att} className="w-full h-16 object-cover rounded" />
) : (
<div className="w-full h-16 flex flex-col items-center justify-center bg-secondary rounded text-muted-foreground">{(function () { const FileIcon = /\.pdf$/i.test(att.name) ? Icons.FilePdf : (/\.ai$/i.test(att.name) || /\.psd$/i.test(att.name)) ? Icons.FileImage : Icons.File; return <FileIcon size={16} />; })()}<span className="text-xs uppercase font-bold mt-1">{(att.name.split('.').pop() || 'FILE')}</span></div>
)}
<p className="text-xs text-muted-foreground font-semibold mt-1 truncate" title={att.name}>{att.name}</p>
<button type="button" onClick={() => handleRemoveAttachment(att.id)} title="Remove attachment" className="absolute -top-1.5 -right-1.5 h-6 w-6 rounded-full bg-card border border-destructive/40 text-destructive hover:bg-destructive hover:text-destructive-foreground hover:border-destructive flex items-center justify-center shadow-sm opacity-60 group-hover:opacity-100 focus:opacity-100 transition-colors" aria-label="Remove attachment"><Icons.Times size={12} /></button>
</div>
);
})}
</div>
)}
</div>
</div>
<div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
<div>

<label id="invoice-sellerName-label" className="block text-xs font-bold text-muted-foreground mb-1.5 uppercase tracking-widest" htmlFor="invoice-sellerName">{invoice.transactionType === 'purchase' ? 'Vendor Name (Supplier)' : 'Seller Name'}</label>
<div className="relative dropdown-container">
<input id="invoice-sellerName" type="text" name="sellerName" role="combobox" aria-haspopup="listbox" aria-expanded={showPartyDropdown === 'seller'} aria-controls="party-dropdown-seller" aria-labelledby="invoice-sellerName-label" value={invoice.sellerName || ''} onChange={handleInputChange}
onClick={(e) => { setShowPartyDropdown('seller'); setDropdownPos((e.target as HTMLElement).getBoundingClientRect()); }}
onFocus={(e) => { setShowPartyDropdown('seller'); setDropdownPos((e.target as HTMLElement).getBoundingClientRect()); }}
onBlur={handlePartyBlur} autoComplete="off" className="input-field mb-3 font-semibold text-sm leading-5" placeholder="Company Name"
onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); const firstOption = document.querySelector('.dropdown-option'); if (firstOption) (firstOption as HTMLElement).focus(); } }} />
{renderPartyDropdown('seller')}
</div>
<AutoTextarea id="invoice-sellerAddress" name="sellerAddress" aria-label="Seller Address" value={invoice.sellerAddress || ''} onChange={handleInputChange} className="input-field mb-3 resize-none" placeholder="Seller Address" />
<input id="invoice-sellerGst" type="text" name="sellerGst" aria-label="Seller GSTIN" aria-invalid={showGstError('sellerGst')} aria-describedby={showGstError('sellerGst') ? 'sellerGst-error' : undefined} value={invoice.sellerGst || ''} onChange={handleInputChange} onBlur={markTouched('sellerGst')} className={`input-field font-mono mb-3 ${fieldError(invoice.sellerGst, validateGSTIN) === 'invalid' ? 'border-destructive ring-2 ring-destructive/10' : fieldError(invoice.sellerGst, validateGSTIN) === 'valid' ? 'border-primary' : ''}`} placeholder="GSTIN (Optional)" />

{showGstError('sellerGst') && !showGstChecksumError('sellerGst') && <p id="sellerGst-error" className="text-xs text-destructive font-semibold -mt-2 mb-3"><Icons.CircleExclamation size={12} className="mr-1" />Invalid GSTIN format</p>}
{showGstChecksumError('sellerGst') && <p id="sellerGst-error" className="text-xs text-[var(--sb-warning-ink)] font-semibold -mt-2 mb-3"><Icons.TriangleExclamation size={12} className="mr-1" />GSTIN format is correct but checksum is invalid — please verify</p>}
{invoice.fields?.pan !== false && (<>
<input id="invoice-sellerPan" type="text" name="sellerPan" aria-label="Seller PAN" aria-invalid={showPanError('sellerPan')} aria-describedby={showPanError('sellerPan') ? 'sellerPan-error' : undefined} value={invoice.sellerPan || ''} onChange={handleInputChange} onBlur={markTouched('sellerPan')} className={`input-field font-mono mb-3 ${fieldError(invoice.sellerPan, validatePAN) === 'invalid' ? 'border-destructive ring-2 ring-destructive/10' : fieldError(invoice.sellerPan, validatePAN) === 'valid' ? 'border-primary' : ''}`} placeholder="PAN No (Optional)" />
{showPanError('sellerPan') && <p id="sellerPan-error" className="text-xs text-destructive font-semibold -mt-2 mb-3"><Icons.CircleExclamation size={12} className="mr-1" />Invalid PAN format</p>}
</>)}
{invoice.fields?.udyam !== false && <input id="invoice-sellerUdyam" type="text" name="sellerUdyam" aria-label="Seller Udyam Aadhaar" value={invoice.sellerUdyam || ''} onChange={handleInputChange} className="input-field font-mono" placeholder="Udyam Aadhar (Optional)" />}
</div>
<div>
<label id="invoice-buyerName-label" className="block text-xs font-bold text-muted-foreground mb-1.5 uppercase tracking-widest" htmlFor="invoice-buyerName">{invoice.transactionType === 'purchase' ? 'Our Company (Buyer)' : 'Party Name (Buyer)'} <span className="text-destructive">*</span></label>
<div className="relative dropdown-container">
<input id="invoice-buyerName" type="text" name="buyerName" role="combobox" aria-haspopup="listbox" aria-expanded={showPartyDropdown === 'buyer'} aria-controls="party-dropdown-buyer" aria-labelledby="invoice-buyerName-label" value={invoice.buyerName || ''} onChange={handleInputChange} onBlur={(e) => { markTouched('buyerName')(); handlePartyBlur(e); }} required aria-required="true" aria-invalid={touched['buyerName'] && !invoice.buyerName}
onClick={(e) => { setShowPartyDropdown('buyer'); setDropdownPos((e.target as HTMLElement).getBoundingClientRect()); }}
onFocus={(e) => { setShowPartyDropdown('buyer'); setDropdownPos((e.target as HTMLElement).getBoundingClientRect()); }}
autoComplete="off" className={`input-field mb-3 font-semibold text-sm leading-5 ${touched['buyerName'] && !invoice.buyerName ? 'border-destructive' : ''}`} placeholder="Party Name"
onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); const firstOption = document.querySelector('.dropdown-option'); if (firstOption) (firstOption as HTMLElement).focus(); } }} />
{renderPartyDropdown('buyer')}
</div>
<AutoTextarea id="invoice-buyerAddress" name="buyerAddress" aria-label="Party Address" value={invoice.buyerAddress || ''} onChange={handleInputChange} className="input-field mb-3 resize-none" placeholder="Party Address" />
<input id="invoice-buyerGst" type="text" name="buyerGst" aria-label="Buyer GSTIN" aria-invalid={showGstError('buyerGst')} aria-describedby={showGstError('buyerGst') ? 'buyerGst-error' : undefined} value={invoice.buyerGst || ''} onChange={handleInputChange} onBlur={(e) => { markTouched('buyerGst')();  const stateCode = autoFillPlaceOfSupply(e.target.value); if (stateCode && !invoice.placeOfSupply) { setInvoice(prev => prev.placeOfSupply ? prev : ({ ...prev, placeOfSupply: stateCode })); setIsDirty(true); } }} className={`input-field font-mono mb-3 ${fieldError(invoice.buyerGst, validateGSTIN) === 'invalid' ? 'border-destructive ring-2 ring-destructive/10' : fieldError(invoice.buyerGst, validateGSTIN) === 'valid' ? 'border-primary' : ''}`} placeholder="GSTIN (Optional)" />

{showGstError('buyerGst') && !showGstChecksumError('buyerGst') && <p id="buyerGst-error" className="text-xs text-destructive font-semibold -mt-2 mb-3"><Icons.CircleExclamation size={12} className="mr-1" />Invalid GSTIN format</p>}
{showGstChecksumError('buyerGst') && <p id="buyerGst-error" className="text-xs text-[var(--sb-warning-ink)] font-semibold -mt-2 mb-3"><Icons.TriangleExclamation size={12} className="mr-1" />GSTIN format is correct but checksum is invalid — please verify</p>}
{invoice.fields?.pan !== false && (<>
<input id="invoice-buyerPan" type="text" name="buyerPan" aria-label="Buyer PAN" aria-invalid={showPanError('buyerPan')} aria-describedby={showPanError('buyerPan') ? 'buyerPan-error' : undefined} value={invoice.buyerPan || ''} onChange={handleInputChange} onBlur={markTouched('buyerPan')} className={`input-field font-mono mb-3 ${fieldError(invoice.buyerPan, validatePAN) === 'invalid' ? 'border-destructive ring-2 ring-destructive/10' : fieldError(invoice.buyerPan, validatePAN) === 'valid' ? 'border-primary' : ''}`} placeholder="PAN No (Optional)" />
{showPanError('buyerPan') && <p id="buyerPan-error" className="text-xs text-destructive font-semibold -mt-2 mb-3"><Icons.CircleExclamation size={12} className="mr-1" />Invalid PAN format</p>}
</>)}
{invoice.fields?.udyam !== false && <input id="invoice-buyerUdyam" type="text" name="buyerUdyam" aria-label="Buyer Udyam Aadhaar" value={invoice.buyerUdyam || ''} onChange={handleInputChange} className="input-field font-mono" placeholder="Udyam Aadhar (Optional)" />}
</div>

{invoice.billToShipTo && (
<div className="mt-2 border-t-2 border-[color-mix(in_oklch,var(--sb-warning)_30%,transparent)] pt-4 rounded-lg bg-[color-mix(in_oklch,var(--sb-warning)_10%,transparent)] -mx-1 px-3 py-3">
<h4 className="text-xs font-bold text-[var(--sb-warning-ink)] uppercase tracking-wider mb-3 flex items-center"><Icons.Truck size={14} className="text-[var(--sb-warning-ink)] mr-2" />Ship-To (Delivery Recipient) — Section 10(b) IGST Act</h4>
<div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
<div><label htmlFor="invoice-shipToName" className="block text-xs font-bold text-muted-foreground mb-1.5 uppercase tracking-wider">Ship-To Name</label><input id="invoice-shipToName" type="text" name="shipToName" aria-label="Ship-To Name" value={invoice.shipToName || ''} onChange={handleInputChange} className="input-field font-semibold" placeholder="Delivery party name" /></div>
<div><label htmlFor="invoice-shipToState" className="block text-xs font-bold text-muted-foreground mb-1.5 uppercase tracking-wider">Ship-To State Code <span className="text-[var(--sb-warning-ink)]">(drives POS)</span></label><input id="invoice-shipToState" type="text" name="shipToState" aria-label="Ship-To State Code" value={invoice.shipToState || ''} onChange={(e) => {
const v = e.target.value;
setInvoice(prev => ({ ...prev, shipToState: v, placeOfSupply: v || prev.placeOfSupply }));
setIsDirty(true);
}} className="input-field font-mono" placeholder="e.g. 27 (Maharashtra)" /></div>

<div className="sm:col-span-2"><label htmlFor="invoice-shipToAddress" className="block text-xs font-bold text-muted-foreground mb-1.5 uppercase tracking-wider">Ship-To Address</label><AutoTextarea id="invoice-shipToAddress" name="shipToAddress" aria-label="Ship-To Address" value={invoice.shipToAddress || ''} onChange={handleInputChange} className="input-field resize-none" placeholder="Delivery address" /></div>
<div className="sm:col-span-2"><label htmlFor="invoice-shipToGst" className="block text-xs font-bold text-muted-foreground mb-1.5 uppercase tracking-wider">Ship-To GSTIN (Optional)</label><input id="invoice-shipToGst" type="text" name="shipToGst" aria-label="Ship-To GSTIN" value={invoice.shipToGst || ''} onChange={handleInputChange} className={`input-field font-mono ${fieldError(invoice.shipToGst, validateGSTIN) === 'invalid' ? 'border-destructive ring-2 ring-destructive/10' : fieldError(invoice.shipToGst, validateGSTIN) === 'valid' ? 'border-primary' : ''}`} placeholder="GSTIN of delivery recipient" /></div>
</div>
<p className="text-xs text-[var(--sb-warning-ink)] font-medium mt-3 leading-5"><Icons.CircleInfo size={12} className="mr-1" />GST will be charged based on the Ship-To state. Place of Supply auto-set to <strong>{invoice.shipToState || '—'}</strong> per Section 10(b) of the IGST Act.</p>
</div>
)}
</div>
</div>
<div className="card overflow-hidden p-0">
<h3 className="text-sm font-semibold border-b border-border p-4 mb-0 flex justify-between items-center text-foreground uppercase tracking-wider bg-card">
Detailed Line Items
<button type="button" onClick={addItem} className="text-xs bg-card text-muted-foreground px-3 py-1.5 rounded-md flex items-center transition-colors font-semibold shadow-sm border border-border hover:border-ring hover:text-primary"><Icons.Plus size={14} className="mr-1.5" /> Add Item <kbd className="ml-2 text-xs bg-secondary text-muted-foreground px-1.5 py-0.5 rounded border border-border font-sans">Alt+I</kbd></button>
</h3>

<div className="overflow-x-auto bg-card scrollbar-thin">
<table className="line-items-table w-full text-left border-separate border-spacing-0 min-w-[640px]" aria-label="Invoice line items">
<colgroup>
  <col style={{ width: '3.5%' }} />
  <col />
  {(invoice.columns?.hsn ?? true) && <col style={{ width: '8%' }} />}
  <col style={{ width: '5.5%' }} />
  {(invoice.columns?.unit ?? true) && <col style={{ width: '5.5%' }} />}
  <col style={{ width: '9%' }} />
  {(invoice.columns?.cgst ?? true) && <col style={{ width: '5%' }} />}
  {(invoice.columns?.sgst ?? true) && <col style={{ width: '5%' }} />}
  {(invoice.columns?.igst ?? true) && <col style={{ width: '5%' }} />}
  {(invoice.columns?.cess ?? true) && <col style={{ width: '5%' }} />}
  <col style={{ width: '10.5%' }} />
  {(invoice.columns?.actions ?? true) && <col style={{ width: '7.5%' }} />}
</colgroup>

<thead className="sticky top-0 z-[var(--z-sticky)]">
<tr>
<th scope="col" className="table-header text-center">No.</th>
<th scope="col" className="table-header">Description <span className="text-destructive">*</span></th>
{(invoice.columns?.hsn ?? true) && <th scope="col" className="table-header text-center">HSN/SAC</th>}
<th scope="col" className="table-header text-center">Qty <span className="text-destructive">*</span></th>
{(invoice.columns?.unit ?? true) && <th scope="col" className="table-header text-center">Unit</th>}
<th scope="col" className="table-header text-right">Price <span className="text-destructive">*</span></th>
{(invoice.columns?.cgst ?? true) && <th scope="col" className="table-header text-center">CGST%</th>}
{(invoice.columns?.sgst ?? true) && <th scope="col" className="table-header text-center">SGST%</th>}
{(invoice.columns?.igst ?? true) && <th scope="col" className="table-header text-center">IGST%</th>}

{(invoice.columns?.cess ?? true) && <th scope="col" className="table-header text-center">Cess%</th>}

<th scope="col" className="table-header text-right">Total (incl. GST)</th>
{(invoice.columns?.actions ?? true) && <th scope="col" className="table-header text-center">Actions</th>}
</tr>
</thead>
<tbody onPaste={(e) => {
  const pastedText = e.clipboardData.getData('text');
  const newItems = parseExcelPaste(pastedText) as InvoiceItem[];
  if (newItems.length === 0) return;
  e.preventDefault();
  setInvoice(prev => {
    const inter = isInterState(prev.sellerGst || '', prev.placeOfSupply || '');
    const coerced = inter === null
      ? newItems
      : newItems.map(it => ({ ...it, ...coerceItemTaxHeads(inter, it.cgst || 0, it.sgst || 0, it.igst || 0) }));
    return { ...prev, items: [...(prev.items || []), ...coerced] };
  });
  setIsDirty(true);
  showToast(`Pasted ${newItems.length} item${newItems.length === 1 ? '' : 's'} from clipboard.`, 'success');
}}>
{(invoice.items || []).length === 0 && (<tr><td colSpan={(invoice.columns?.hsn !== false ? 1 : 0) + (invoice.columns?.unit !== false ? 1 : 0) + (invoice.columns?.cgst !== false ? 1 : 0) + (invoice.columns?.sgst !== false ? 1 : 0) + (invoice.columns?.igst !== false ? 1 : 0) + (invoice.columns?.cess !== false ? 1 : 0) + (invoice.columns?.actions !== false ? 1 : 0) + 5} className="p-8 text-center text-muted-foreground font-medium italic border-b border-border">No items. Click Add Item to begin. <span className="text-xs text-muted-foreground">(Tip: you can paste an Excel range here)</span></td></tr>)}

{(invoice.items || []).map((item, index) => {
const itemBase = safeNum(item.manualTotal) !== 0 ? safeNum(item.manualTotal) : safeNum(item.quantity) * safeNum(item.price);
const itemRate = Math.max(0, safeNum(item.cgst)) + Math.max(0, safeNum(item.sgst)) + Math.max(0, safeNum(item.igst)) + Math.max(0, safeNum(item.cessRate));
const lineTotalInclGst = invoice.gstInclusive ? itemBase : itemBase * (1 + itemRate / 100);
const hsnError = showHsnError(index, item);
const isLast = index === (invoice.items || []).length - 1;
return (
<React.Fragment key={item.id || index}>
<ReactLineItemRow
  item={item}
  index={index}
  isFirst={index === 0}
  isLast={isLast}
  isDragging={dragIndex === index}
  columns={invoice.columns}
  cgstSgstDisabled={cgstSgstDisabled}
  igstDisabled={igstDisabled}
  hsnError={hsnError}
  productDropdownExpanded={!!showProductDropdown && showProductDropdown.index === index}
  calcAmountPlaceholder={formatCurrency(lineTotalInclGst)}
  onItemChange={handleItemChange}
  onDescriptionChange={handleDescriptionChange}
  onDescriptionClick={handleDescriptionClick}
  onDescriptionKeyDown={handleDescriptionKeyDown}
  onHsnBlur={handleHsnBlur}
  onMoveUp={handleItemMoveUp}
  onMoveDown={handleItemMoveDown}
  onDuplicate={handleItemDuplicate}
  onDelete={handleItemDelete}
  onDragStart={handleDragStart}
  onDragOver={handleDragOver}
  onDragEnd={handleDragEnd}
/>
{renderProductDropdown(index)}
</React.Fragment>
);
})}
</tbody>
</table>
</div>

{interState === true && (
<div className="mt-3 px-4 py-2 rounded-lg bg-[var(--sb-warning-soft)] border border-[color-mix(in_oklch,var(--sb-warning)_30%,transparent)] text-xs text-[var(--sb-warning-ink)] font-medium flex items-center gap-2">
<Icons.ArrowRightArrowLeft size={12} className="text-[var(--sb-warning-ink)]" />Inter-state sale → IGST applicable (CGST/SGST disabled per Section 5 IGST Act)
</div>
)}
{interState === false && (
<div className="mt-3 px-4 py-2 rounded-lg bg-primary/10 border border-primary/20 text-xs text-primary font-medium flex items-center gap-2">
<Icons.Equals size={12} className="text-primary" />Intra-state sale → CGST+SGST applicable (IGST disabled per Section 9 CGST Act)
</div>
)}
{interState === null && (invoice.sellerGst || invoice.placeOfSupply) && (
<div className="mt-3 px-4 py-2 rounded-lg bg-muted border border-border text-xs text-muted-foreground font-medium flex items-center gap-2">
<Icons.CircleInfo size={12} className="text-muted-foreground" />Cannot determine inter/intra-state — set both Seller GSTIN and Place of Supply to enforce the correct tax split.
</div>
)}
<div className="flex flex-col lg:flex-row justify-start lg:items-start mt-2 p-4 gap-6 bg-muted/30">

<div className="flex-1 min-w-0 space-y-3">

<div><label htmlFor="invoice-notes" className="text-xs font-bold text-muted-foreground mb-1 uppercase tracking-widest block">Notes</label><AutoTextarea id="invoice-notes" name="notes" value={invoice.notes || ''} onChange={handleInputChange} className="input-field resize-none whitespace-pre-wrap font-medium min-h-40" placeholder="General notes..." /></div>
<div><label htmlFor="invoice-bankDetails" className="text-xs font-bold text-muted-foreground mb-1 uppercase tracking-widest block">Bank Details</label><AutoTextarea id="invoice-bankDetails" name="bankDetails" value={invoice.bankDetails || ''} onChange={handleInputChange} className="input-field resize-none whitespace-pre-wrap font-medium min-h-40" placeholder="Bank A/C, IFSC, Branch..." /></div>
<div><label htmlFor="invoice-terms" className="text-xs font-bold text-muted-foreground mb-1 uppercase tracking-widest block">Terms & Conditions</label><AutoTextarea id="invoice-terms" name="terms" value={invoice.terms || ''} onChange={handleInputChange} className="input-field resize-none whitespace-pre-wrap font-medium min-h-40" placeholder="Terms of service..." /></div>

</div>
<div className="w-full lg:w-96 shrink-0 space-y-3 card !p-4">

<label className="flex items-center gap-2 text-xs font-semibold text-muted-foreground bg-primary/5 border border-primary/20 rounded-lg px-3 py-2 cursor-pointer hover:bg-primary/10 transition-colors">
<input type="checkbox" checked={invoice.gstInclusive || false} onChange={(e) => { setInvoice(prev => ({ ...prev, gstInclusive: e.target.checked })); setIsDirty(true); }} className="w-4 h-4 rounded border-border text-primary focus:ring-ring cursor-pointer" />
GST Inclusive Pricing
{invoice.gstInclusive && <span className="ml-auto text-xs text-primary normal-case font-bold">TAX-INC</span>}
</label>

<label className="flex items-center gap-2 text-xs font-semibold text-muted-foreground bg-destructive/5 border border-destructive/20 rounded-lg px-3 py-2 cursor-pointer hover:bg-destructive/10 transition-colors" title="Section 17(5)(h) — ITC on free samples must be reversed">
<input type="checkbox" checked={!!invoice.isFreeSample} onChange={(e) => { setInvoice(prev => ({ ...prev, isFreeSample: e.target.checked })); setIsDirty(true); }} className="w-4 h-4 rounded border-border text-destructive focus:ring-destructive cursor-pointer" />
Free Sample Issue
{invoice.isFreeSample && <span className="ml-auto text-xs text-destructive normal-case font-bold">§17(5)(h)</span>}
</label>
{invoice.isFreeSample && (
<p className="text-xs text-destructive font-medium leading-5 bg-destructive/5 border border-destructive/20 rounded-md px-2 py-1.5"><Icons.CircleInfo size={12} className="mr-1" />Free samples trigger mandatory ITC reversal under Section 17(5)(h). When this invoice is saved, a reversal entry will be auto-added to the ITC reversal worksheet.</p>
)}
<div className="flex justify-between text-muted-foreground items-center font-medium"><span>Subtotal:</span><span className="font-semibold text-foreground tabular-nums" aria-live="polite">{formatCurrency(invoiceTotals.subTotal)}</span></div>
{invoice.fields?.discount !== false && (
<div className="flex justify-between text-muted-foreground items-center font-medium">
<span className="flex items-center">Discount:<ThemedSelect name="discountType" aria-label="Discount type" value={invoice.discountType || 'percentage'} onChange={handleInputChange} className="ml-2 h-8 min-h-8 px-1.5 text-xs border border-border rounded-md bg-muted font-medium cursor-pointer hover:border-ring focus:border-[var(--input-focus-border)] transition-colors outline-none"><option value="percentage">%</option><option value="flat">₹</option></ThemedSelect></span>
<NumberInput min="0" aria-label="Discount amount" value={invoice.discount || ''} onChange={(v) => {  const val = safeNum(v); const max = (invoice.discountType || 'percentage') === 'percentage' ? 100 : safeNum(invoiceTotals.subTotal); if (val > max) { showToast(`Discount cannot exceed ${max}.`, 'error'); return; } handleInputChange({ target: { name: 'discount', value: v, type: 'number' } } as unknown as React.ChangeEvent<HTMLInputElement>); }} className="h-8 min-h-8 w-24 px-2 border border-border rounded-md bg-card text-sm font-mono font-medium text-right shadow-sm outline-none focus:border-[var(--input-focus-border)] transition-colors" />
</div>
)}

{invoice.fields?.packingCharges !== false && (
<div className="flex justify-between text-muted-foreground items-center font-medium">
<span title="Packing charges are taxable per Section 15(1)(c) CGST Act">Packing Charges <span className="text-xs font-bold text-muted-foreground/80">(Taxable)</span>:</span>
<NumberInput min="0" aria-label="Packing charges amount" value={invoice.packingCharges || ''} onChange={(v) => handleInputChange({ target: { name: 'packingCharges', value: v, type: 'number' } } as unknown as React.ChangeEvent<HTMLInputElement>)} className="h-8 min-h-8 w-24 px-2 border border-border rounded-md bg-card text-sm font-mono font-medium text-right shadow-sm outline-none focus:border-[var(--input-focus-border)] transition-colors" />
</div>
)}
{invoice.fields?.packingCharges !== false && (
<p className="text-xs text-muted-foreground italic font-medium -mt-1">Packing charges are taxable per Section 15(1)(c)</p>
)}

{invoiceTotals.totalCgst > 0 && <div className="flex justify-between text-muted-foreground border-t border-border pt-2 font-medium"><span>{invoiceTotals.isRCM ? 'CGST (RCM — payable by recipient, not in total)' : 'Total CGST'}:</span><span className="font-semibold text-muted-foreground tabular-nums">{formatCurrency(invoiceTotals.totalCgst)}</span></div>}
{invoiceTotals.totalSgst > 0 && <div className="flex justify-between text-muted-foreground font-medium"><span>{invoiceTotals.isRCM ? 'SGST (RCM — payable by recipient, not in total)' : 'Total SGST'}:</span><span className="font-semibold text-muted-foreground tabular-nums">{formatCurrency(invoiceTotals.totalSgst)}</span></div>}
{invoiceTotals.totalIgst > 0 && <div className="flex justify-between text-muted-foreground border-t border-border pt-2 font-medium"><span>{invoiceTotals.isRCM ? 'IGST (RCM — payable by recipient, not in total)' : 'Total IGST'}:</span><span className="font-semibold text-muted-foreground tabular-nums">{formatCurrency(invoiceTotals.totalIgst)}</span></div>}

{safeNum(invoiceTotals.totalCess) > 0 && <div className="flex justify-between text-muted-foreground font-medium"><span>Total Cess:</span><span className="font-semibold text-muted-foreground tabular-nums">+{formatCurrency(safeNum(invoiceTotals.totalCess))}</span></div>}
{invoice.fields?.insurance !== false && (
<div className="flex justify-between text-muted-foreground items-center border-t border-border pt-2 font-medium">
<span title="Freight charges are non-taxable — no GST is applied to this amount. It is added directly to the grand total.">Freight Charges <span className="text-xs font-bold text-muted-foreground/80">(No GST)</span>:</span>
<NumberInput min="0" aria-label="Freight charges amount (non-taxable)" value={invoice.insurance || ''} onChange={(v) => handleInputChange({ target: { name: 'insurance', value: v, type: 'number' } } as unknown as React.ChangeEvent<HTMLInputElement>)} className="h-8 min-h-8 w-24 px-2 border border-border rounded-md bg-card text-sm font-mono font-medium text-right shadow-sm outline-none focus:border-[var(--input-focus-border)] transition-colors" />
</div>
)}

{invoice.fields?.tcs !== false && (
<div className="flex justify-between text-muted-foreground items-center gap-2 font-medium">
<span className="min-w-0 flex-1 flex items-center" title="Tax Collected at Source — Section 52">TCS (Section 52):</span>
<span className="flex items-center gap-1.5 shrink-0">
<ThemedSelect name="tcsType" aria-label="TCS type" value={invoice.tcsType || 'percentage'} onChange={handleInputChange} className="h-8 min-h-8 w-12 px-1.5 text-xs border border-border rounded-md bg-muted font-medium cursor-pointer hover:border-ring focus:border-[var(--input-focus-border)] transition-colors outline-none">
<option value="percentage">%</option><option value="flat">₹</option>
</ThemedSelect>
<NumberInput min="0" aria-label="TCS rate" value={invoice.tcsRate || ''} onChange={(v) => handleInputChange({ target: { name: 'tcsRate', value: v, type: 'number' } } as unknown as React.ChangeEvent<HTMLInputElement>)} className="h-8 min-h-8 w-16 px-1.5 border border-border rounded-md bg-card text-xs font-semibold font-mono text-center shadow-sm outline-none focus:border-[var(--input-focus-border)] transition-colors" />
</span>
<span className="font-semibold text-muted-foreground shrink-0 tabular-nums">{formatCurrency(invoiceTotals.tcsAmount)}</span>
</div>
)}

{safeNum(invoice.tcsRate) > 0 && invoiceTotals.tcsAmount > 0 && interState !== null && (
<p className="text-xs text-muted-foreground italic font-medium">
TCS split (Section 52): {interState
? <span className="font-semibold text-muted-foreground">{safeNum(invoice.tcsRate)}% IGST = {formatCurrency(invoiceTotals.tcsAmount)}</span>
: <span className="font-semibold text-muted-foreground">{(safeNum(invoice.tcsRate) / 2)}% CGST + {(safeNum(invoice.tcsRate) / 2)}% SGST = {formatCurrency(invoiceTotals.tcsAmount / 2)} + {formatCurrency(invoiceTotals.tcsAmount / 2)}</span>}
</p>
)}

<div className="flex justify-between text-muted-foreground items-center gap-2 font-medium">
<span className="min-w-0 flex-1 flex items-center" title="Applicable when buyer is a government entity or specific notified persons">TDS u/s 51:</span>
<span className="flex items-center gap-1.5 shrink-0">
<span aria-hidden="true" className="h-8 min-h-8 w-12 px-1.5 rounded-md bg-muted border border-border text-xs font-bold text-muted-foreground flex items-center justify-center select-none">%</span>
<NumberInput min="0" max="10" step="0.01" aria-label="TDS rate" value={invoice.tdsRate || ''} onChange={(v) => {  const val = safeNum(v); if (val > 10) { showToast('TDS rate cannot exceed 10%.', 'error'); return; } handleInputChange({ target: { name: 'tdsRate', value: v, type: 'number' } } as unknown as React.ChangeEvent<HTMLInputElement>); }} className="h-8 min-h-8 w-16 px-1.5 border border-border rounded-md bg-card text-xs font-semibold font-mono text-center shadow-sm outline-none focus:border-destructive transition-colors" />
</span>
<span className="font-semibold text-destructive shrink-0 tabular-nums">{formatCurrency(invoiceTotals.tdsAmount)}</span>
</div>
{safeNum(invoice.tdsRate) > 0 && <p className="text-xs leading-snug text-muted-foreground italic font-medium">TDS is deducted by the buyer at source from the payment; it is not part of the grand total. Applicable when buyer is a government entity or specific notified persons.</p>}

{safeNum(invoice.tdsRate) > 0 && invoiceTotals.tdsAmount > 0 && interState !== null && (
<p className="text-xs text-muted-foreground italic font-medium">
TDS split (Section 51): {interState
? <span className="font-semibold text-muted-foreground">{safeNum(invoice.tdsRate)}% IGST = {formatCurrency(invoiceTotals.tdsAmount)}</span>
: <span className="font-semibold text-muted-foreground">{(safeNum(invoice.tdsRate) / 2)}% CGST + {(safeNum(invoice.tdsRate) / 2)}% SGST = {formatCurrency(invoiceTotals.tdsAmount / 2)} + {formatCurrency(invoiceTotals.tdsAmount / 2)}</span>}
</p>
)}
<div className="flex justify-between text-muted-foreground items-center font-medium">
<span>Rounding Off (Auto):</span>
<span className="font-semibold text-muted-foreground font-mono text-right">{invoiceTotals.roundOff > 0 ? '+' : ''}{invoiceTotals.roundOff.toFixed(2)}</span>
</div>
<div className="flex justify-between text-xl font-bold text-foreground pt-3 border-t-2 border-border mt-1">
<span>Grand Total:</span>
<span className="tracking-tight tabular-nums" aria-live="polite" aria-atomic="true">{formatCurrency(invoiceTotals.grandTotal)}</span>
</div>
<div className="text-xs text-muted-foreground italic text-right mt-2 border-t border-border pt-2 font-medium" aria-live="polite" aria-atomic="true">
<span className="font-semibold text-muted-foreground block mb-0.5 not-italic">Amount in Words:</span>
{convertNumberToWords(invoiceTotals.grandTotal)}
</div>
<div className="mt-3 pt-3 border-t border-border">
<label className="flex items-center justify-between text-sm font-semibold text-muted-foreground cursor-pointer hover:bg-muted p-2 rounded-lg transition-colors">
<span>Lock Final Total</span>
<input type="checkbox" name="lockTotal" aria-label="Lock final total" checked={invoice.lockTotal || false} onChange={handleInputChange} className="w-4 h-4 rounded border-border text-primary focus:ring-ring cursor-pointer" />
</label>
{invoice.lockTotal && (
<NumberInput min="0" aria-label="Locked grand total" value={invoice.lockedGrandTotal || ''} onChange={(raw) => {   if (raw === '') { setInvoice(prev => ({ ...prev, lockedGrandTotal: '' })); return; } const v = safeNum(raw); if (v <= 0) { showToast('Locked total must be greater than zero.', 'error'); return; } handleInputChange({ target: { name: 'lockedGrandTotal', value: raw, type: 'number' } } as unknown as React.ChangeEvent<HTMLInputElement>); }} placeholder="Enter exact Grand Total from paper bill" className="input-field mt-2 font-mono font-bold text-right text-primary" />
)}
</div>
</div>
</div>
</div>
</div>
    </>
  );
}

export default React.memo(EditorPanel);
