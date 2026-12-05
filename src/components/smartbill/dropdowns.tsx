import React from 'react';
import ReactDOM from 'react-dom';
import { formatCurrency, isInterState, safeNum, coerceItemTaxHeads, GST_RATE_CONFIG } from '@/utils';
import type { Invoice, Company } from '@/types';

export type DropdownPos = { top: number; left: number; bottom: number; width: number };

export interface PartyDropdownCtx {
  showPartyDropdown: string | null;
  dropdownPos: DropdownPos | null;
  invoice: Invoice;
  activeCompany: Company;
  setInvoice: (_updater: (_prev: Invoice) => Invoice) => void;
  setShowPartyDropdown: (_v: string | null) => void;
  markDirty: () => void;
  setDropdownPos: (_v: DropdownPos | null) => void;
}

export interface ProductDropdownCtx {
  showProductDropdown: { index: number; query: string } | null;
  dropdownPos: DropdownPos | null;
  activeCompany: Company;
  invoice?: Invoice;
  setInvoice: (_updater: (_prev: Invoice) => Invoice) => void;
  setShowProductDropdown: (_v: { index: number; query: string } | null) => void;
  markDirty: () => void;
  setDropdownPos: (_v: DropdownPos | null) => void;
}

function optionKeyDown(
  e: React.KeyboardEvent<HTMLDivElement>,
  close: () => void,
): void {
  if (e.key === 'Enter') {
    e.preventDefault();
    e.currentTarget.click();
  } else if (e.key === 'ArrowDown') {
    e.preventDefault();
    const next = e.currentTarget.nextElementSibling;
    if (next) (next as HTMLElement).focus();
    else if (e.currentTarget.parentElement) {
      const f = e.currentTarget.parentElement.firstElementChild as HTMLElement | null;
      if (f) f.focus();
    }
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    const prev = e.currentTarget.previousElementSibling;
    if (prev) (prev as HTMLElement).focus();
    else if (e.currentTarget.parentElement) {
      const l = e.currentTarget.parentElement.lastElementChild as HTMLElement | null;
      if (l) l.focus();
    }
  } else if (e.key === 'Escape') {
    e.preventDefault();
    close();
  } else if (e.key === 'Tab') {
    close();
  }
}

export function renderPartyDropdown(type: string, ctx: PartyDropdownCtx): React.ReactNode {
const { showPartyDropdown, dropdownPos, invoice, activeCompany, setInvoice, setShowPartyDropdown, setDropdownPos } = ctx;
if (showPartyDropdown !== type || !dropdownPos) return null;
const fieldName = type + 'Name', fieldAddr = type + 'Address', fieldGst = type + 'Gst', fieldPan = type + 'Pan', fieldUdyam = type + 'Udyam';
const query = String(invoice[fieldName as keyof Invoice] || '');
const filtered = (activeCompany.parties || []).filter(p => (p.name || '').toLowerCase().includes(query.toLowerCase()));
if (filtered.length === 0) return null;
const close = () => { setShowPartyDropdown(null); setDropdownPos(null); };
return ReactDOM.createPortal(
<div className="dropdown-anim fixed z-[var(--z-dropdown)] bg-popover text-popover-foreground border border-border rounded-xl shadow-xl max-h-48 overflow-y-auto scroll-area p-1" style={{ top: dropdownPos.bottom + 4, left: dropdownPos.left, width: dropdownPos.width }} role="listbox" id={`party-dropdown-${type}`} aria-label={`Select ${type} party`} tabIndex={-1}
onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); close(); } else if (e.key === 'Tab') { close(); } }}
ref={(el: HTMLDivElement | null) => { if (el && !el.dataset.autofocused) { el.dataset.autofocused = '1'; const first = el.querySelector('.dropdown-option') as HTMLElement | null; if (first) first.focus(); } }}>
{filtered.map((party, idx) => {
const selectParty = () => { setInvoice(prev => ({...prev, [fieldName]: party.name, [fieldAddr]: party.address, [fieldGst]: party.gstNo || '', [fieldPan]: party.panNo || '', [fieldUdyam]: party.udyogAadhaar || ''})); ctx.markDirty(); close(); };
return (
<div key={party.id} role="option" id={`party-dropdown-${type}-opt-${idx}`} aria-selected={party.name === invoice[fieldName as keyof Invoice]} tabIndex={-1} className="dropdown-option dd-option p-2.5 cursor-pointer rounded-lg outline-none transition-colors" style={{ ['--ts-i' as string]: Math.min(idx, 7) } as React.CSSProperties}
onKeyDown={(e) => optionKeyDown(e, close)}
onMouseDown={(e) => { e.preventDefault(); selectParty(); }}
onClick={selectParty}>
<div className="dd-option-name font-bold text-foreground text-sm">{party.name}</div>
{party.gstNo && <div className="dd-option-sub text-xs text-primary font-mono font-semibold truncate">GSTIN: {party.gstNo}</div>}
<div className="dd-option-sub text-xs text-muted-foreground truncate">{party.address || 'No address on file'}</div>
</div>
);
})}
</div>, document.body );
}

export function renderProductDropdown(index: number, ctx: ProductDropdownCtx): React.ReactNode {
const { showProductDropdown, dropdownPos, activeCompany, invoice, setInvoice, setShowProductDropdown, setDropdownPos } = ctx;
if (!showProductDropdown || showProductDropdown.index !== index || !dropdownPos) return null;
const query = showProductDropdown.query || '';
const filtered = (activeCompany.products || []).filter(p => (p.description || '').toLowerCase().includes(query.toLowerCase()));
if (filtered.length === 0) return null;
const close = () => { setShowProductDropdown(null); setDropdownPos(null); };
return ReactDOM.createPortal(
<div className="dropdown-anim fixed z-[var(--z-dropdown)] bg-popover text-popover-foreground border border-border rounded-xl shadow-xl max-h-48 overflow-y-auto scroll-area p-1" style={{ top: dropdownPos.bottom + 4, left: dropdownPos.left, width: dropdownPos.width }} role="listbox" id={`product-dropdown-${index}`} aria-label="Select product" tabIndex={-1}
onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); close(); } else if (e.key === 'Tab') { close(); } }}
ref={(el: HTMLDivElement | null) => { if (el && !el.dataset.autofocused) { el.dataset.autofocused = '1'; const first = el.querySelector('.dropdown-option') as HTMLElement | null; if (first) first.focus(); } }}>
{filtered.map((prod, idx) => {
const selectProduct = () => { setInvoice(prev => { if (index < 0 || index >= prev.items.length) { close(); return prev; } const items = [...prev.items];  const clampRate = (r: number | undefined) => Math.max(0, Math.min(GST_RATE_CONFIG.GST_RATE_MAX, safeNum(r))); const inter = isInterState(prev.sellerGst || '', prev.placeOfSupply || ''); const mergedCgst = clampRate(prod.cgst) || clampRate(items[index].cgst); const mergedSgst = clampRate(prod.sgst) || clampRate(items[index].sgst); const mergedIgst = clampRate(prod.igst) || clampRate(items[index].igst); const coerced = inter === null ? { cgst: mergedCgst, sgst: mergedSgst, igst: mergedIgst } : coerceItemTaxHeads(inter, mergedCgst, mergedSgst, mergedIgst); items[index] = { ...items[index], description: prod.description, hsn: prod.hsn || items[index].hsn, price: prod.price || items[index].price, cgst: coerced.cgst, sgst: coerced.sgst, igst: coerced.igst }; return { ...prev, items }; }); ctx.markDirty(); close(); };
return (
<div key={prod.id} role="option" id={`product-dropdown-${index}-opt-${idx}`} aria-selected={!!invoice && prod.description === invoice.items[index]?.description} tabIndex={-1} className="dropdown-option dd-option p-2.5 cursor-pointer rounded-lg outline-none transition-colors" style={{ ['--ts-i' as string]: Math.min(idx, 7) } as React.CSSProperties}
onKeyDown={(e) => optionKeyDown(e, close)}
onMouseDown={(e) => { e.preventDefault(); selectProduct(); }}
onClick={selectProduct}>
<div className="dd-option-name font-bold text-foreground text-sm">{prod.description}</div>
<div className="dd-option-sub text-xs text-muted-foreground flex justify-between"><span className="tabular-nums">Rate: {formatCurrency(prod.price)}</span>{prod.hsn && <span>HSN: {prod.hsn}</span>}</div>
</div>
);
})}
</div>, document.body );
}
