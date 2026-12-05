'use client';
import React from 'react';
import { Icons, AutoTextarea, NumberInput, Toggle } from '@/components/Common';
import { uuid, safeNum, deepClone, getCompanyTemplates, getNewInvoice, formatCurrency, getStateOptions, getStateCodeFromPos } from '@/utils';
import type { InvoiceTemplate, Invoice, InvoiceItem, Company, InvoiceFields } from '@/types';
import ThemedSelect from '@/components/Common/ThemedSelect';
import { flushPendingToIdb, mirrorPendingToLocalStorage, validateFileUpload, getBase64WithSmartCompression, prepareLogoForInvoice, extractDominantColor } from '@/services';

export interface TemplatesPanelProps {
  currentTemplate: InvoiceTemplate;
  companyTemplates: InvoiceTemplate[];
  activeTemplateId: string | null;
  setActiveTemplateId: React.Dispatch<React.SetStateAction<string | null>>;
  updateCurrentTemplate: (_updates: Partial<InvoiceTemplate>) => void;
  moveTemplateItem: (_index: number, _direction: 'up' | 'down') => void;
  handleTemplateColChange: (_col: string, _checked: boolean) => void;
  activeCompany: Company;
  showToast: (_msg: string, _type?: string, _opts?: { retryAction?: () => void; retryLabel?: string; persistent?: boolean; undoAction?: () => void; undoLabel?: string }) => void;
  confirmAction: (_msg: string, _onConfirm: () => void, _extraData?: unknown, _requireText?: string | null) => void;
  navigateTo: (_tab: string, _opts?: { force?: boolean }) => void;
  isDirty?: boolean;
  setIsDirty?: (_value: boolean) => void;
  setInvoice: React.Dispatch<React.SetStateAction<Invoice>>;
  updateActiveCompanyFn: (_fn: (_cur: Company) => Partial<Company> | null) => void;
  companies: Record<string, Company>;
  setCompanies: React.Dispatch<React.SetStateAction<Record<string, Company>>>;
  activeCompanyId: string;
}

function TemplatesPanel(props: TemplatesPanelProps) {
  const {
    currentTemplate, companyTemplates, setActiveTemplateId,
    updateCurrentTemplate, moveTemplateItem, handleTemplateColChange,
    activeCompany, showToast, confirmAction, navigateTo, isDirty, setIsDirty,
    setInvoice, updateActiveCompanyFn, companies, setCompanies, activeCompanyId,
  } = props;

  const [dragIndex, setDragIndex] = React.useState<number | null>(null);
  const dragIndexRef = React.useRef<number | null>(null);
  const lastDragTargetRef = React.useRef<number | null>(null);
  const handleRowDragStart = (index: number) => () => {
    setDragIndex(index);
    dragIndexRef.current = index;
    lastDragTargetRef.current = null;
  };
  const handleRowDragOver = (index: number) => (e: React.DragEvent) => {
    e.preventDefault();
    if (lastDragTargetRef.current === index) return;
    lastDragTargetRef.current = index;
    const fromIdx = dragIndexRef.current;
    if (fromIdx === null || fromIdx === undefined || fromIdx === index) return;
    const items = [...(currentTemplate.items || [])];
    if (fromIdx < 0 || fromIdx >= items.length) return;
    const moved = items.splice(fromIdx, 1)[0];
    if (!moved) return;
    const adjustedIndex = index > fromIdx ? index - 1 : index;
    items.splice(adjustedIndex, 0, moved);
    updateCurrentTemplate({ items });
    setDragIndex(index);
    dragIndexRef.current = index;
  };
  const handleRowDragEnd = () => { setDragIndex(null); dragIndexRef.current = null; };

  const patchDefaultItem = (index: number, patch: Partial<InvoiceItem>) => {
    const items = [...(currentTemplate.items || [])];
    if (index < 0 || index >= items.length) return;
    items[index] = { ...items[index], ...patch };
    updateCurrentTemplate({ items });
  };
  const duplicateDefaultItem = (index: number) => {
    const items = [...(currentTemplate.items || [])];
    if (index < 0 || index >= items.length) return;
    const src = items[index];
    items.splice(index + 1, 0, { ...deepClone(src), id: uuid() });
    updateCurrentTemplate({ items });
  };

  const templateLogoInputRef = React.useRef<HTMLInputElement | null>(null);
  const handleTemplateLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const validation = await validateFileUpload(file, ['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml'], 2 * 1024 * 1024);
      if (!validation.valid) { showToast(`Logo rejected: ${validation.error}`, 'error'); return; }
      const prepared = await prepareLogoForInvoice(file);
      const res = prepared ?? await getBase64WithSmartCompression(file, false);
      if (res && res.base64) {
        const dataUrl = `data:${res.mime};base64,${res.base64}`;
        const logoColor = await extractDominantColor(dataUrl);
        updateCurrentTemplate({ logo: dataUrl, logoMode: 'with', logoColor: logoColor ?? undefined });
        showToast(logoColor
          ? 'Logo saved. Invoice Preview and Print now use the logo\'s color theme.'
          : 'Logo saved to this template. New invoices will print it beside the company name.', 'success');
      } else {
        showToast('Logo compression failed.', 'error');
      }
    } catch {
      showToast('Logo upload failed.', 'error');
    } finally {
      e.target.value = '';
    }
  };

return (
<div className="space-y-4 animate-fade-in">
<div className="flex flex-col sm:flex-row justify-between items-start sm:items-center card !p-4 bg-card shadow-sm border border-border gap-4 rounded-xl">
<div className="flex items-center space-x-3"><h2 className="section-title text-lg"><Icons.FileCode className="mr-3 text-primary" /> Invoice Templates</h2></div>
<button type="button" onClick={() => {  const doApply = () => { setInvoice(getNewInvoice(activeCompany, currentTemplate.id)); setIsDirty?.(false); navigateTo('edit', { force: true }); showToast("Template applied to new invoice!"); }; if (isDirty) confirmAction("Apply this template to a new invoice? Unsaved changes will be lost.", doApply); else doApply(); }} className="btn-primary py-2.5 w-full sm:w-auto text-sm shadow-none"><Icons.Plus size={16} className="mr-2" /> Apply Template to New Bill</button>
</div>

<div className="card">
<div className="flex flex-row gap-4 mb-6">
<div className="flex-1 flex items-center space-x-3 w-full">
<ThemedSelect aria-label="Select template" value={currentTemplate?.id || ''} onChange={(e) => setActiveTemplateId(e.target.value)} className="flex-1 border border-border rounded-lg p-2.5 outline-none focus:border-[var(--input-focus-border)] bg-muted font-semibold text-foreground cursor-pointer hover:border-ring transition-colors">
{(companyTemplates || []).map(t => (<option key={t.id} value={t.id}>{t.name} {t.isDefault ? ' (DEFAULT)' : ''}</option>))}
</ThemedSelect>
<button type="button" onClick={() => { const newId = 'tpl_' + uuid(); updateActiveCompanyFn(cur => ({ templates: [...getCompanyTemplates(cur), { id: newId, name: 'New Template', isDefault: false, currency: 'INR', notes: '', dueDateDays: 0, defaultInsurance: 0, defaultTcsRate: 0, defaultRoundOff: 0, defaultModeOfTransport: '', defaultVehicleNo: '', showDeclaration: true, items: [], defaultHsn: '', defaultUnit: 'Nos', defaultCgst: 0, defaultSgst: 0, defaultIgst: 0, columns: { hsn: true, cgst: true, sgst: true, igst: false, unit: true, cess: true, actions: true }, fields: { placeOfSupply: true, modeOfTransport: true, insurance: true, tcs: true, discount: true, pan: true, udyam: true } } as unknown as InvoiceTemplate] })); setActiveTemplateId(newId); showToast("New template created!");  setTimeout(() => { const el = document.getElementById('tmpl-renameTemplate') as HTMLInputElement | null; if (el) { el.focus(); el.select(); } }, 0); }} className="bg-card text-primary px-4 py-2.5 rounded-lg hover:bg-primary/10 font-semibold transition-colors border border-border hover:border-primary/20 flex items-center whitespace-nowrap shadow-sm"><Icons.Plus size={14} className="mr-1.5" /> New</button>
</div>
<div className="flex items-center flex-wrap gap-2 w-auto">

{currentTemplate && <button type="button" onClick={async () => { try { await flushPendingToIdb(); mirrorPendingToLocalStorage(); showToast(`Template "${currentTemplate.name}" saved.`, 'success'); } catch { showToast('Could not save the template. Please try again.', 'error'); } }} className="text-sm btn-primary px-4 py-2.5 rounded-lg font-medium transition-colors shadow-sm flex items-center whitespace-nowrap" title="Save this template and all its settings"><Icons.Check size={16} className="mr-1.5" /> Save</button>}
{currentTemplate && !currentTemplate.isDefault && <button type="button" onClick={() => { const tplId = currentTemplate.id; updateActiveCompanyFn(cur => ({ templates: getCompanyTemplates(cur).map(t => ({ ...t, isDefault: t.id === tplId })) })); showToast("Template set as default"); }} className="text-sm btn-secondary px-4 py-2.5 rounded-lg hover:bg-foreground font-medium transition-colors shadow-sm">Set as Default</button>}
{Object.keys(companies).length > 1 && currentTemplate && <button type="button" onClick={() => confirmAction("Copy this template to ALL other companies? It will be added WITHOUT changing their existing defaults — you can promote it to default per company manually.", () => { setCompanies(prev => { const updated = { ...prev }; Object.keys(updated).forEach(compId => { if (compId !== activeCompanyId) {  const compTemplates = getCompanyTemplates(updated[compId]); const clonedTemplate = { ...deepClone(currentTemplate), id: 'tpl_' + uuid(), isDefault: false }; updated[compId] = { ...updated[compId], templates: [...compTemplates, clonedTemplate] }; } }); return updated; }); showToast("Template copied to all companies (not set as default — promote per company as needed)."); })} className="text-sm bg-card text-primary px-4 py-2.5 rounded-lg hover:bg-primary/10 font-medium transition-colors border border-border hover:border-primary/20 shadow-sm">Copy to All</button>}
{companyTemplates.length > 1 && <button type="button" onClick={() => {
  const tplId = currentTemplate.id;
  const ledger = (activeCompany?.ledger as Array<Invoice & { templateId?: string }>) || [];
  const refCount = ledger.filter(inv => inv.templateId === tplId).length;
  const doDelete = () => {
    const newTemplates = (companyTemplates || []).filter(t => t.id !== tplId);
    const promoteId = currentTemplate.isDefault ? newTemplates[0]?.id : undefined;
    updateActiveCompanyFn(cur => {
      const kept = getCompanyTemplates(cur).filter(t => t.id !== tplId);
      const promoted = promoteId ? kept.map(t => t.id === promoteId ? { ...t, isDefault: true } : t) : kept;
      return { templates: promoted };
    });
    setActiveTemplateId(newTemplates[0]?.id || null);
    showToast("Template deleted.");
  };
  if (refCount > 0) {
    confirmAction(`${refCount} invoice${refCount === 1 ? '' : 's'} created from this template may render with default settings after deletion. Delete anyway?`, doDelete);
  } else {
    confirmAction("Delete this template?", doDelete);
  }
}} className="text-sm bg-card text-destructive px-4 py-2.5 rounded-lg hover:bg-destructive/10 hover:text-destructive font-medium transition-colors border border-border hover:border-destructive/20 shadow-sm" aria-label="Delete template"><Icons.Trash size={16} /></button>}
</div>
</div>
{currentTemplate && <div><label className="block text-xs font-semibold text-muted-foreground uppercase tracking-widest mb-1.5" htmlFor="tmpl-renameTemplate">Rename Template</label><input id="tmpl-renameTemplate" type="text" value={currentTemplate.name || ''} onChange={e => updateCurrentTemplate({name: e.target.value})} className="input-field font-semibold text-base text-foreground shadow-none" placeholder="e.g., Export Services" /></div>}
</div>
{currentTemplate && (
<div className="space-y-4">
<div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
<div className="card p-4">
<h3 className="text-sm font-semibold border-b border-border pb-2.5 mb-3 text-foreground uppercase tracking-wider">General Template Details</h3>
<div className="space-y-4">

<div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="tmpl-dueDateTermDays">Due Date Term (Days)</label><NumberInput id="tmpl-dueDateTermDays" min="0" value={currentTemplate.dueDateDays || ''} onChange={(v) => updateCurrentTemplate({ dueDateDays: safeNum(v) })} className="input-field font-mono" placeholder="e.g. 30" /></div>

<div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="tmpl-defaultBankDetails">Default Bank Details</label><AutoTextarea id="tmpl-defaultBankDetails" value={currentTemplate.bankDetails || ''} onChange={(e) => updateCurrentTemplate({ bankDetails: e.target.value })} className="input-field resize-none font-medium" placeholder="Account name, bank, A/C no., IFSC…" /></div>
<div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="tmpl-defaultTerms">Default Terms & Conditions</label><AutoTextarea id="tmpl-defaultTerms" value={currentTemplate.terms || ''} onChange={(e) => updateCurrentTemplate({ terms: e.target.value })} className="input-field resize-none font-medium" placeholder="Standard terms & conditions…" /></div>
<div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="tmpl-defaultNotesPaymentTerms">Default Notes & Payment Terms</label><AutoTextarea id="tmpl-defaultNotesPaymentTerms" value={currentTemplate.notes || ''} onChange={(e) => updateCurrentTemplate({ notes: e.target.value })} className="input-field resize-none font-medium" placeholder="Standard terms..." /></div>
</div>
</div>
<div className="card p-4 flex flex-col">
<h3 className="text-sm font-semibold border-b border-border pb-2.5 mb-3 text-foreground uppercase tracking-wider">Invoice Field Visibility Toggles</h3>

<div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1 sm:auto-rows-fr">
{[{key: 'placeOfSupply', label: 'Place of Supply Input'}, {key: 'modeOfTransport', label: 'Transport Mode Input'}, {key: 'insurance', label: 'Freight Charges Input'}, {key: 'tcs', label: 'TCS Collection Input'}, {key: 'discount', label: 'Discount Input'}, {key: 'pan', label: 'PAN Number Input'}, {key: 'udyam', label: 'Udyam Aadhar Input'}, {key: 'showDeclaration', label: 'Delivery Goods Declaration Footer'}].map(field => (
<label key={field.key} className="flex items-center space-x-3 bg-muted p-3 rounded-xl border border-border cursor-pointer hover:bg-secondary transition-colors">
<input type="checkbox" checked={field.key === 'showDeclaration' ? (currentTemplate.showDeclaration ?? true) : (currentTemplate.fields?.[field.key as keyof InvoiceFields] ?? true)} onChange={(e) => field.key === 'showDeclaration' ? updateCurrentTemplate({ showDeclaration: e.target.checked }) : updateCurrentTemplate({ fields: { ...(currentTemplate.fields || {}), [field.key]: e.target.checked } })} className="w-4 h-4 rounded border-border text-primary focus:ring-ring cursor-pointer" />
<span className="font-medium text-sm text-muted-foreground select-none">{field.label}</span>
</label>
))}
</div>
</div>
</div>

<div className="card p-4">
<h3 className="text-sm font-semibold border-b border-border pb-2.5 mb-3 text-foreground uppercase tracking-wider">Invoice Logo</h3>
<div className="flex flex-col lg:flex-row gap-6 items-stretch">
<div className="flex-1 min-w-0 space-y-4">
<input ref={templateLogoInputRef} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={handleTemplateLogoUpload} className="hidden" aria-hidden="true" tabIndex={-1} />
<div className="flex items-start gap-3">
<button type="button" onClick={() => templateLogoInputRef.current?.click()} className="bg-card text-primary px-4 py-2.5 rounded-lg hover:bg-primary/10 font-semibold text-sm transition-colors border border-border hover:border-primary/20 flex items-center whitespace-nowrap shadow-sm" aria-label="Upload logo for this template"><Icons.Upload size={16} className="mr-1.5" /> Upload Logo</button>
{currentTemplate.logo && <button type="button" onClick={() => { updateCurrentTemplate({ logo: '', logoColor: undefined }); showToast('Logo removed from this template.'); }} className="bg-card text-destructive px-3 py-2.5 rounded-lg hover:bg-destructive/10 font-semibold text-sm transition-colors border border-border hover:border-destructive/20 shadow-sm" aria-label="Remove logo">Remove</button>}
</div>

<div className="flex items-center justify-center min-h-20 rounded-lg border border-dashed border-border bg-muted p-3">
{currentTemplate.logo ? (<img src={currentTemplate.logo} alt="Template logo preview" className="max-h-16 w-auto object-contain" /* eslint-disable-line @next/next/no-img-element -- data: URL preview */ />) : (<span className="text-xs text-muted-foreground font-medium text-center">No logo uploaded yet — the invoice header shows the document title only.</span>)}
</div>
<p className="text-xs text-muted-foreground font-medium">PNG / JPG / WEBP / SVG up to 2 MB — any resolution; the app auto-fits it to the invoice. The logo's color is picked up automatically and becomes the single color theme of Preview and Print.</p>

<div>
<span className="block text-xs font-semibold text-muted-foreground mb-2 uppercase tracking-wider">Logo on Invoices</span>
<div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
<button type="button" aria-pressed={(currentTemplate.logoMode || 'with') === 'with'} onClick={() => updateCurrentTemplate({ logoMode: 'with' })} className={`text-left p-4 rounded-xl border-2 transition-colors min-h-24 ${ (currentTemplate.logoMode || 'with') === 'with' ? 'border-primary bg-primary/5' : 'border-border bg-card hover:border-ring' }`}>
<span className="flex items-center gap-2 font-semibold text-sm text-foreground">{(currentTemplate.logoMode || 'with') === 'with' ? <Icons.ClipboardCheck size={16} className="text-primary shrink-0" /> : <Icons.Circle size={16} className="text-muted-foreground shrink-0" />} 1. Invoice with Logo</span>
<span className="block text-xs text-muted-foreground mt-1.5 font-medium">The logo prints beside the company name on the right side of the invoice header in Preview and Print.</span>
</button>
<button type="button" aria-pressed={currentTemplate.logoMode === 'without'} onClick={() => updateCurrentTemplate({ logoMode: 'without' })} className={`text-left p-4 rounded-xl border-2 transition-colors min-h-24 ${ currentTemplate.logoMode === 'without' ? 'border-primary bg-primary/5' : 'border-border bg-card hover:border-ring' }`}>
<span className="flex items-center gap-2 font-semibold text-sm text-foreground">{currentTemplate.logoMode === 'without' ? <Icons.ClipboardCheck size={16} className="text-primary shrink-0" /> : <Icons.Circle size={16} className="text-muted-foreground shrink-0" />} 2. Invoice without Logo</span>
<span className="block text-xs text-muted-foreground mt-1.5 font-medium">The logo is omitted and the header auto-arranges — no empty space is left behind, the invoice stays clean.</span>
</button>
</div>
<p className="text-xs text-muted-foreground mt-2 font-medium">The layout in Preview and Print adjusts automatically based on this choice.</p>
</div>

<div>
<div className="flex items-center justify-between gap-3 mb-2">
<label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider" htmlFor="tmpl-watermarkOpacity">Print Watermark Opacity</label>
<span className="text-xs font-bold text-foreground tabular-nums px-2 py-0.5 rounded-md bg-muted border border-border" aria-live="polite">{Math.round(Math.min(20, Math.max(0, safeNum(currentTemplate.watermarkOpacity))))}%</span>
</div>
<input
  id="tmpl-watermarkOpacity"
  type="range"
  min={0}
  max={20}
  step={1}
  value={Math.round(Math.min(20, Math.max(0, safeNum(currentTemplate.watermarkOpacity))))}
  onChange={(e) => { const v = Math.round(safeNum(e.target.value)); updateCurrentTemplate({ watermarkOpacity: Math.min(20, Math.max(0, v)) }); }}
  disabled={!currentTemplate.logo}
  className="w-full accent-[var(--input-focus-border)] disabled:opacity-50 disabled:cursor-not-allowed"
  aria-describedby="tmpl-watermarkOpacityHint"
/>
<p id="tmpl-watermarkOpacityHint" className="text-xs text-muted-foreground mt-2 font-medium">{currentTemplate.logo ? 'The uploaded logo is printed large + centered on every Preview and Print page at this opacity. 0% disables the watermark.' : 'Upload a logo above to enable the print watermark — it uses the same uploaded file.'}</p>
</div>
</div>

<div className="shrink-0 flex flex-col items-center gap-2 self-center">
<div className="w-44 lg:w-52 aspect-[210/297] rounded-md border border-border bg-card shadow-sm relative overflow-hidden" aria-hidden="true">

<div className="absolute inset-0 p-3 flex flex-col gap-1.5">
<div className="h-1.5 rounded-sm bg-muted" />
<div className="h-1 w-1/2 rounded-sm bg-muted/80 mt-0.5" />
<div className="mt-1 space-y-1">
{[0, 1, 2, 3, 4, 5].map(i => <div key={i} className="h-1 rounded-sm bg-muted/70" style={{ width: `${88 - (i % 3) * 9}%` }} />)}
</div>
<div className="mt-auto space-y-1">
<div className="h-1 w-2/3 rounded-sm bg-muted/70 ml-auto" />
<div className="h-2.5 w-1/2 rounded-sm bg-muted ml-auto" />
</div>
</div>

{currentTemplate.logo && (currentTemplate.logoMode || 'with') === 'with' && (
<img src={currentTemplate.logo} alt="" className="absolute top-2.5 right-3 h-4 w-auto object-contain" /* eslint-disable-line @next/next/no-img-element -- data: URL live preview */ />
)}

{currentTemplate.logo && safeNum(currentTemplate.watermarkOpacity) > 0 && (
<img src={currentTemplate.logo} alt="" className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[58%] max-h-[55%] object-contain" style={{ opacity: Math.min(20, Math.max(0, safeNum(currentTemplate.watermarkOpacity))) / 100 }} /* eslint-disable-line @next/next/no-img-element -- data: URL live preview */ />
)}
</div>
<span className="text-xs font-semibold text-muted-foreground uppercase tracking-widest">Live preview</span>
</div>
</div>
</div>
<div className="card p-4">
<h3 className="text-sm font-semibold border-b border-border pb-2.5 mb-3 text-foreground uppercase tracking-wider">Logistics & Financial Defaults</h3>
<div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
<div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="tmpl-modeOfTransport">Mode of Transport</label><input id="tmpl-modeOfTransport" type="text" value={currentTemplate.defaultModeOfTransport || ''} onChange={(e) => updateCurrentTemplate({ defaultModeOfTransport: e.target.value })} className="input-field" placeholder="e.g. Road" /></div>
<div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="tmpl-vehicleNo">Vehicle No.</label><input id="tmpl-vehicleNo" type="text" value={currentTemplate.defaultVehicleNo || ''} onChange={(e) => updateCurrentTemplate({ defaultVehicleNo: e.target.value })} className="input-field" placeholder="Optional" /></div>
<div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="tmpl-insuranceAmount" title="Default freight charges (non-taxable — no GST applied)">Freight Amount</label><NumberInput id="tmpl-insuranceAmount" min="0" value={currentTemplate.defaultInsurance || ''} onChange={(v) => updateCurrentTemplate({ defaultInsurance: safeNum(v) })} className="input-field font-mono" placeholder="0.00" /></div>
<div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="tmpl-tcsCollectionRate">TCS Collection Rate (%)</label><NumberInput id="tmpl-tcsCollectionRate" min="0" max="100" value={currentTemplate.defaultTcsRate || ''} onChange={(v) => updateCurrentTemplate({ defaultTcsRate: safeNum(v) })} className="input-field font-mono text-primary font-semibold bg-primary/5 border-primary/20" placeholder="e.g. 0.1" /></div>
</div>

<div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-4 pt-4 border-t border-border">

<div className="sm:col-span-2"><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="tmpl-defaultPlaceOfSupply">Default Place of Supply</label><ThemedSelect id="tmpl-defaultPlaceOfSupply" aria-label="Default Place of Supply state" searchable value={(() => { const code = getStateCodeFromPos(currentTemplate.defaultPlaceOfSupply || ''); if (!code) return ''; const opt = getStateOptions().find(o => o.value.startsWith(`${code}-`)); return opt ? opt.value : ''; })()} onChange={(e) => { const v = e.target.value; const code = v ? v.substring(0, 2) : ''; updateCurrentTemplate({ defaultPlaceOfSupply: code }); }} className="input-field cursor-pointer"><option value="">No default (use my GSTIN state)</option>{getStateOptions().map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}</ThemedSelect><p className="text-xs text-muted-foreground mt-1.5 font-medium">Pre-fills Place of Supply on every new invoice. Type a state name or code in the dropdown to search.</p></div>
<div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="tmpl-defaultHSN">Default HSN</label><input id="tmpl-defaultHSN" type="text" value={currentTemplate.defaultHsn || ''} onChange={(e) => updateCurrentTemplate({ defaultHsn: e.target.value })} className="input-field font-mono" placeholder="e.g. 4819" /></div>
<div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="tmpl-defaultUnit">Default Unit</label><input id="tmpl-defaultUnit" type="text" value={currentTemplate.defaultUnit || 'Nos'} onChange={(e) => updateCurrentTemplate({ defaultUnit: e.target.value })} className="input-field" placeholder="Nos" /></div>
</div>
<div className="grid grid-cols-1 sm:grid-cols-4 gap-4 mt-4">
<div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="tmpl-defaultCGST">Default CGST %</label><NumberInput id="tmpl-defaultCGST" min="0" max="28" step="0.5" value={currentTemplate.defaultCgst || ''} onChange={(v) => {  const val = safeNum(v); if (val > 28) { showToast('GST rate cannot exceed 28%.', 'error'); return; } updateCurrentTemplate({ defaultCgst: val }); }} className="input-field font-mono" /></div>
<div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="tmpl-defaultSGST">Default SGST %</label><NumberInput id="tmpl-defaultSGST" min="0" max="28" step="0.5" value={currentTemplate.defaultSgst || ''} onChange={(v) => { const val = safeNum(v); if (val > 28) { showToast('GST rate cannot exceed 28%.', 'error'); return; } updateCurrentTemplate({ defaultSgst: val }); }} className="input-field font-mono" /></div>
<div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="tmpl-defaultIGST">Default IGST %</label><NumberInput id="tmpl-defaultIGST" min="0" max="28" step="0.5" value={currentTemplate.defaultIgst || ''} onChange={(v) => { const val = safeNum(v); if (val > 28) { showToast('GST rate cannot exceed 28%.', 'error'); return; } updateCurrentTemplate({ defaultIgst: val }); }} className="input-field font-mono" /></div>
<div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="tmpl-defaultDiscount">Default Discount %</label><NumberInput id="tmpl-defaultDiscount" min="0" max="100" step="0.5" value={currentTemplate.defaultDiscount || ''} onChange={(v) => updateCurrentTemplate({ defaultDiscount: safeNum(v) })} className="input-field font-mono" /></div>
</div>

<div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-4 pt-4 border-t border-border">
<div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="tmpl-defaultTdsRate" title="Pre-fills the TDS rate on new invoices (Section 51 GST cap 10%)">Default TDS Rate (%)</label><NumberInput id="tmpl-defaultTdsRate" min="0" max="10" step="0.01" value={currentTemplate.defaultTdsRate || ''} onChange={(v) => { const val = safeNum(v); if (val > 10) { showToast('TDS rate cannot exceed 10%.', 'error'); return; } updateCurrentTemplate({ defaultTdsRate: val }); }} className="input-field font-mono" placeholder="e.g. 0.1" /></div>
<div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="tmpl-defaultReverseCharge">Default Reverse Charge</label><ThemedSelect id="tmpl-defaultReverseCharge" aria-label="Default reverse charge" value={currentTemplate.defaultReverseCharge || 'No'} onChange={(e) => updateCurrentTemplate({ defaultReverseCharge: e.target.value })} className="input-field cursor-pointer"><option value="No">No</option><option value="Yes">Yes (Sec 9(3)/9(4))</option></ThemedSelect></div>
<div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="tmpl-defaultDiscountType">Default Discount Type</label><ThemedSelect id="tmpl-defaultDiscountType" aria-label="Default discount type" value={currentTemplate.defaultDiscountType || 'percentage'} onChange={(e) => updateCurrentTemplate({ defaultDiscountType: e.target.value as 'flat' | 'percentage' })} className="input-field cursor-pointer"><option value="percentage">Percentage (%)</option><option value="flat">Flat (₹)</option></ThemedSelect></div>
</div>
<p className="text-xs text-muted-foreground mt-3 font-medium">These defaults pre-fill new invoices created from this template. If the template has no line items, a blank item row is created with the HSN, tax rates, and unit above.</p>
</div>
<div className="card p-4">
<h3 className="text-sm font-semibold border-b border-border pb-2.5 mb-3 text-foreground uppercase tracking-wider">Taxes & Columns Visibility</h3>

<div className="p-4 bg-muted border border-border rounded-2xl">
<h4 className="text-xs font-semibold text-muted-foreground mb-3 uppercase tracking-wider">Line Item Column Visibility</h4>

<div className="flex flex-wrap gap-4 items-center">

{([['hsn', 'HSN/SAC'], ['unit', 'Unit'], ['cess', 'Cess %'], ['actions', 'Actions']] as const).map(([col, label]) => (
<label key={col} className="flex items-center space-x-2.5 cursor-pointer bg-card px-4 py-2.5 rounded-xl border border-border shadow-sm hover:border-ring transition-colors">
<Toggle checked={currentTemplate.columns?.[col] ?? true} onChange={(v) => handleTemplateColChange(col, v)} />
<span className="text-sm font-semibold text-muted-foreground uppercase select-none">{label}</span>
</label>
))}
<label className="flex items-center space-x-2.5 cursor-pointer bg-card px-4 py-2.5 rounded-xl border border-border shadow-sm hover:border-ring transition-colors">
<Toggle checked={(currentTemplate.columns?.cgst ?? true) && (currentTemplate.columns?.sgst ?? true)} onChange={(v) => handleTemplateColChange('cgst_sgst', v)} />
<span className="text-sm font-semibold text-muted-foreground uppercase select-none">CGST & SGST</span>
</label>
<label className="flex items-center space-x-2.5 cursor-pointer bg-card px-4 py-2.5 rounded-xl border border-border shadow-sm hover:border-ring transition-colors">

<Toggle checked={currentTemplate.columns?.igst ?? true} onChange={(v) => handleTemplateColChange('igst', v)} />
<span className="text-sm font-semibold text-muted-foreground uppercase select-none">IGST</span>
</label>
</div>
</div>

<div className="mt-4 p-4 bg-muted border border-border rounded-2xl">
<h4 className="text-xs font-semibold text-muted-foreground mb-3 uppercase tracking-wider">CGST / SGST Rate Entry</h4>
<div className="flex flex-wrap items-center gap-4">
<div className="inline-flex rounded-xl border border-border bg-card p-1 shadow-sm" role="group" aria-label="CGST SGST rate entry mode">
<button type="button" id="tmpl-cgstSgst-auto" aria-pressed={currentTemplate.cgstSgstSync !== false} onClick={() => updateCurrentTemplate({ cgstSgstSync: true })} className={`px-5 py-2 rounded-lg text-sm font-semibold transition-colors ${ currentTemplate.cgstSgstSync !== false ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:bg-secondary' }`}>Auto</button>
<button type="button" id="tmpl-cgstSgst-custom" aria-pressed={currentTemplate.cgstSgstSync === false} onClick={() => updateCurrentTemplate({ cgstSgstSync: false })} className={`px-5 py-2 rounded-lg text-sm font-semibold transition-colors ${ currentTemplate.cgstSgstSync === false ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:bg-secondary' }`}>Custom</button>
</div>
<p className="flex-1 min-w-48 text-xs text-muted-foreground font-medium">
{currentTemplate.cgstSgstSync !== false
? 'Auto: typing a CGST % instantly fills the same SGST % (and vice-versa) in New Invoice — the two rates are always equal, so you only enter one.'
: 'Custom: CGST % and SGST % are entered separately in New Invoice (no automatic mirroring).'}
</p>
</div>
</div>
</div>
<div className="card overflow-hidden p-0">
<h3 className="text-sm font-semibold border-b border-border p-4 mb-0 flex justify-between items-center text-foreground uppercase tracking-wider bg-card">
Default Line Items
<button type="button" onClick={() => updateCurrentTemplate({ items: [...(currentTemplate.items || []), { id: uuid(), description: '', hsn: currentTemplate.defaultHsn || '', quantity: 1, unit: currentTemplate.defaultUnit || 'Nos', price: 0, cgst: currentTemplate.defaultCgst || 0, sgst: currentTemplate.defaultSgst || 0, igst: currentTemplate.defaultIgst || 0, cessRate: 0, manualTotal: '' }] })} className="text-xs bg-card text-primary px-3 py-1.5 rounded-md flex items-center transition-colors font-semibold shadow-sm border border-border hover:border-primary/20 hover:text-primary"><Icons.Plus size={14} className="mr-1.5" /> Add Default Item</button>
</h3>

<div className="overflow-x-auto bg-card scrollbar-thin">
<table className="line-items-table w-full text-left border-separate border-spacing-0 min-w-[640px]" aria-label="Invoice templates">
<colgroup>
  <col style={{ width: '3.5%' }} />
  <col />
  {(currentTemplate.columns?.hsn ?? true) && <col style={{ width: '8%' }} />}
  <col style={{ width: '5.5%' }} />
  {(currentTemplate.columns?.unit ?? true) && <col style={{ width: '5.5%' }} />}
  <col style={{ width: '9%' }} />
  {(currentTemplate.columns?.cgst ?? true) && <col style={{ width: '5%' }} />}
  {(currentTemplate.columns?.sgst ?? true) && <col style={{ width: '5%' }} />}
  {(currentTemplate.columns?.igst ?? true) && <col style={{ width: '5%' }} />}
  {(currentTemplate.columns?.cess ?? true) && <col style={{ width: '5%' }} />}
  <col style={{ width: '10.5%' }} />
  {(currentTemplate.columns?.actions ?? true) && <col style={{ width: '7.5%' }} />}
</colgroup>
<thead className="sticky top-0 z-[var(--z-sticky)]">
<tr>
<th scope="col" className="table-header text-center">No.</th>
<th scope="col" className="table-header">Description <span className="text-destructive">*</span></th>
{(currentTemplate.columns?.hsn ?? true) && <th scope="col" className="table-header text-center">HSN/SAC</th>}
<th scope="col" className="table-header text-center">Qty <span className="text-destructive">*</span></th>
{(currentTemplate.columns?.unit ?? true) && <th scope="col" className="table-header text-center">Unit</th>}
<th scope="col" className="table-header text-right">Price <span className="text-destructive">*</span></th>
{(currentTemplate.columns?.cgst ?? true) && <th scope="col" className="table-header text-center">CGST%</th>}
{(currentTemplate.columns?.sgst ?? true) && <th scope="col" className="table-header text-center">SGST%</th>}
{(currentTemplate.columns?.igst ?? true) && <th scope="col" className="table-header text-center">IGST%</th>}
{(currentTemplate.columns?.cess ?? true) && <th scope="col" className="table-header text-center">Cess%</th>}
<th scope="col" className="table-header text-right">Total (incl. GST)</th>
{(currentTemplate.columns?.actions ?? true) && <th scope="col" className="table-header text-center">Actions</th>}
</tr>
</thead>
<tbody>
{(!currentTemplate.items || currentTemplate.items.length === 0) && (<tr><td colSpan={(currentTemplate.columns?.hsn !== false ? 1 : 0) + (currentTemplate.columns?.unit !== false ? 1 : 0) + (currentTemplate.columns?.cgst !== false ? 1 : 0) + (currentTemplate.columns?.sgst !== false ? 1 : 0) + (currentTemplate.columns?.igst !== false ? 1 : 0) + (currentTemplate.columns?.cess !== false ? 1 : 0) + (currentTemplate.columns?.actions !== false ? 1 : 0) + 5} className="p-8 text-center text-muted-foreground font-medium italic border-b border-border">No default items. Click Add to set standard items.</td></tr>)}
{(currentTemplate.items || []).map((item, index) => {
const itemBase = safeNum(item.manualTotal) !== 0 ? safeNum(item.manualTotal) : safeNum(item.quantity) * safeNum(item.price);
const itemRate = Math.max(0, safeNum(item.cgst)) + Math.max(0, safeNum(item.sgst)) + Math.max(0, safeNum(item.igst)) + Math.max(0, safeNum(item.cessRate));
const lineTotalInclGst = itemBase * (1 + itemRate / 100);
const hasManualTotal = item.manualTotal !== undefined && item.manualTotal !== null && item.manualTotal !== '' && safeNum(item.manualTotal) !== 0;
return (
<tr key={item.id || index} draggable onDragStart={handleRowDragStart(index)} onDragOver={handleRowDragOver(index)} onDragEnd={handleRowDragEnd} className={`border-b border-border hover:bg-muted align-top transition-colors group ${dragIndex === index ? 'opacity-40' : ''}`}>
<td className="table-cell text-center text-muted-foreground font-semibold tabular-nums">
  <div className="flex items-center justify-center gap-1">
    <Icons.GripVertical size={12} className="text-muted-foreground hover:text-foreground cursor-grab active:cursor-grabbing" title="Drag to reorder" />
    {index + 1}
  </div>
</td>
<td className="table-cell"><AutoTextarea value={item.description || ''} onChange={(e) => patchDefaultItem(index, { description: e.target.value })} className="line-item-input resize-none whitespace-pre-wrap font-semibold min-h-[44px]" aria-label={`Description for row ${index + 1}`} placeholder="Product details..." /></td>
{(currentTemplate.columns?.hsn ?? true) && <td className="table-cell"><input type="text" aria-label={`HSN for row ${index + 1}`} value={item.hsn || ''} onChange={(e) => patchDefaultItem(index, { hsn: e.target.value })} className="line-item-input text-center font-mono" placeholder="Code" /></td>}
<td className="table-cell"><NumberInput min="0" aria-label={`Quantity for row ${index + 1}`} value={item.quantity || ''} onChange={(v) => patchDefaultItem(index, { quantity: Number(v) })} className="line-item-input text-center px-2 font-mono font-semibold" /></td>
{(currentTemplate.columns?.unit ?? true) && <td className="table-cell"><input type="text" aria-label={`Unit for row ${index + 1}`} value={item.unit || ''} onChange={(e) => patchDefaultItem(index, { unit: e.target.value })} className="line-item-input text-center" placeholder="Nos" /></td>}
<td className="table-cell"><NumberInput min="0" aria-label={`Price for row ${index + 1}`} value={item.price || ''} onChange={(v) => patchDefaultItem(index, { price: Number(v) })} className="line-item-input text-right px-2 font-mono font-semibold" /></td>
{(currentTemplate.columns?.cgst ?? true) && <td className="table-cell"><NumberInput min="0" max="100" aria-label={`CGST percent for row ${index + 1}`} value={item.cgst || ''} onChange={(v) => patchDefaultItem(index, { cgst: Number(v) })} className="line-item-input text-center px-2 font-mono" /></td>}
{(currentTemplate.columns?.sgst ?? true) && <td className="table-cell"><NumberInput min="0" max="100" aria-label={`SGST percent for row ${index + 1}`} value={item.sgst || ''} onChange={(v) => patchDefaultItem(index, { sgst: Number(v) })} className="line-item-input text-center px-2 font-mono" /></td>}
{(currentTemplate.columns?.igst ?? true) && <td className="table-cell"><NumberInput min="0" max="100" aria-label={`IGST percent for row ${index + 1}`} value={item.igst || ''} onChange={(v) => patchDefaultItem(index, { igst: Number(v) })} className="line-item-input text-center px-2 font-mono" /></td>}
{(currentTemplate.columns?.cess ?? true) && <td className="table-cell"><NumberInput min="0" max="100" aria-label={`Cess percent for row ${index + 1}`} value={item.cessRate || ''} onChange={(v) => patchDefaultItem(index, { cessRate: Number(v) })} className="line-item-input text-center px-2 font-mono" /></td>}
<td className="table-cell text-right text-foreground font-bold whitespace-nowrap">
  <div className="flex items-center justify-end gap-1">
    <NumberInput min="0" aria-label={`Total amount for row ${index + 1}`} value={item.manualTotal || ''} placeholder={formatCurrency(lineTotalInclGst)} onChange={(v) => patchDefaultItem(index, { manualTotal: v })} className="line-item-input text-right px-2 font-mono font-bold text-primary min-w-0 placeholder:text-foreground/70 placeholder:font-bold" />
    {hasManualTotal && <span title="Manual total override — qty × price edits will not update this line until cleared" className="shrink-0 rounded border border-border bg-muted px-1 py-0.5 text-xs font-bold uppercase tracking-wide text-muted-foreground">manual</span>}
  </div>
</td>
{(currentTemplate.columns?.actions ?? true) && <td className="table-cell align-top">
  <div className="grid grid-cols-2 gap-1 w-full opacity-40 group-hover:opacity-100 transition-opacity">
    <button type="button" onClick={() => moveTemplateItem(index, 'up')} disabled={index === 0} className="text-muted-foreground hover:text-foreground disabled:opacity-30 disabled:hover:text-muted-foreground p-1 bg-card border border-border rounded text-xs shadow-sm transition-colors min-h-[24px] flex items-center justify-center" aria-label="Move up"><Icons.ArrowUp size={12} /></button>
    <button type="button" onClick={() => moveTemplateItem(index, 'down')} disabled={index === (currentTemplate.items || []).length - 1} className="text-muted-foreground hover:text-foreground disabled:opacity-30 disabled:hover:text-muted-foreground p-1 bg-card border border-border rounded text-xs shadow-sm transition-colors min-h-[24px] flex items-center justify-center" aria-label="Move down"><Icons.ArrowDown size={12} /></button>
    <button type="button" onClick={() => duplicateDefaultItem(index)} title="Duplicate Row" className="text-muted-foreground hover:text-primary p-1 bg-card border border-border rounded text-xs shadow-sm transition-colors min-h-[24px] flex items-center justify-center" aria-label="Duplicate row"><Icons.Clone size={12} /></button>
    <button type="button" onClick={() => { const newItems = [...(currentTemplate.items || [])]; newItems.splice(index, 1); updateCurrentTemplate({ items: newItems }); }} title="Delete Row" className="text-destructive hover:text-destructive font-semibold p-1 rounded transition-colors border border-border hover:border-destructive/20 hover:bg-destructive/10 bg-card shadow-sm min-h-[24px] flex items-center justify-center" aria-label="Delete row"><Icons.Trash size={12} /></button>
  </div>
</td>}
</tr>
);
})}
</tbody>
</table>
</div>
</div>
</div>
)}
</div>
);
}

export default React.memo(TemplatesPanel);
