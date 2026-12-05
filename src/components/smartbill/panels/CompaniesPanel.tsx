'use client';
import React from 'react';
import { Icons, AutoTextarea, Toggle } from '@/components/Common';
import { safeNum } from '@/utils';
import { validateGSTIN, validatePAN } from '@/utils/smartbill-utils';
import type { AuditAction, Company } from '@/types';
import ThemedSelect from '@/components/Common/ThemedSelect';

function validateCompanyFormats(c: { gstNo?: string; panNo?: string }): string | null {
  if (c.gstNo && c.gstNo.trim()) {
    const r = validateGSTIN(c.gstNo.trim());
    if (!r.valid) return `GSTIN ${!r.format ? 'format is invalid (should be 15 chars)' : !r.checksum ? 'checksum digit is wrong' : 'invalid'}`;
  }
  if (c.panNo && c.panNo.trim() && !validatePAN(c.panNo.trim())) {
    return 'PAN format is invalid (5 letters + 4 digits + 1 letter)';
  }
  return null;
}

function resolveIdentityLogo(c: Company): string | null {
  if (c.logo) return c.logo;
  const tpls = c.templates || [];
  const withLogo = tpls.find(t => t.isDefault && t.logo) || tpls.find(t => t.logo);
  return withLogo?.logo || null;
}

export interface CompaniesPanelProps {
  companies: Record<string, Company>;
  setCompanies: React.Dispatch<React.SetStateAction<Record<string, Company>>>;
  activeCompanyId: string;
  setActiveCompanyId: React.Dispatch<React.SetStateAction<string>>;
  editingCompanyId: string | null;
  setEditingCompanyId: React.Dispatch<React.SetStateAction<string | null>>;
  editingCompanyData: Partial<Company>;
  setEditingCompanyData: React.Dispatch<React.SetStateAction<Partial<Company>>>;
  newCompanyName: string;
  setNewCompanyName: React.Dispatch<React.SetStateAction<string>>;
  handleSaveCompanyEdit: (_cId: string) => void;
  handleAddCompany: () => void;
  handleDeleteCompany: (_id: string, _name: string) => void;
  handleLogoUpload: (_e: React.ChangeEvent<HTMLInputElement>) => void;
  showToast: (_msg: string, _type?: string, _opts?: { retryAction?: () => void; retryLabel?: string; persistent?: boolean; undoAction?: () => void; undoLabel?: string }) => void;
  confirmAction: (_msg: string, _onConfirm: () => void, _extraData?: unknown, _requireText?: string | null) => void;
  navigateTo: (_tab: string) => void;
  logAction: (_action: AuditAction, _entity: string, _entityId: string, _entityName: string, _details?: string) => void;
  activeCompany: Company | Record<string, never>;
  handleCompanySwitch: (_id: string) => void;
}

function CompaniesPanel(props: CompaniesPanelProps) {
  const {
    companies, activeCompanyId,
    editingCompanyId, setEditingCompanyId,
    editingCompanyData, setEditingCompanyData,
    newCompanyName, setNewCompanyName,
    handleSaveCompanyEdit, handleAddCompany, handleDeleteCompany,
    handleLogoUpload,
    showToast,
    confirmAction,
    handleCompanySwitch,
  } = props as CompaniesPanelProps;

  const [touched, setTouched] = React.useState<Record<string, boolean>>({});
  const gstErr = touched.gstNo && editingCompanyData.gstNo && (() => { const r = validateGSTIN(editingCompanyData.gstNo!); return !r.valid ? (!r.format ? 'Invalid GSTIN format (should be 15 chars)' : !r.checksum ? 'Wrong GSTIN checksum' : 'Invalid GSTIN') : null; })();
  const panErr = touched.panNo && editingCompanyData.panNo && !validatePAN(editingCompanyData.panNo!) ? 'Invalid PAN format' : null;

  const wrappedSaveCompanyEdit = (cId: string) => {
    const fmtErr = validateCompanyFormats({ gstNo: editingCompanyData.gstNo, panNo: editingCompanyData.panNo });
    if (fmtErr) { showToast(`Company ${fmtErr}.`, 'error'); return; }
    handleSaveCompanyEdit(cId);
  };

  const companyList = React.useMemo(() => {
    const list = Object.values(companies);
    return list.sort((a, b) => {
      const aActive = a.id === activeCompanyId ? 0 : 1;
      const bActive = b.id === activeCompanyId ? 0 : 1;
      return aActive !== bActive ? aActive - bActive : (a.name || '').localeCompare(b.name || '');
    });
  }, [companies, activeCompanyId]);
  const totalCount = companyList.length;
  const activeCount = companyList.some(c => c.id === activeCompanyId) ? 1 : 0;

  const nameInputRef = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => {
    if (editingCompanyId) {
      nameInputRef.current?.focus();
      nameInputRef.current?.select();
    }
  }, [editingCompanyId]);

  const closeEditForm = () => { setEditingCompanyId(null); setTouched({}); };

return (
<div className="space-y-6 animate-fade-in">

<div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 pb-2 border-b border-border">
<h2 className="section-title"><Icons.Building className="mr-3 text-primary" /> Company Management</h2>
<p className="text-sm text-muted-foreground whitespace-nowrap tabular-nums">{totalCount} {totalCount === 1 ? 'company' : 'companies'} · {activeCount} active</p>
</div>

<div className="flex flex-col sm:flex-row gap-4 items-stretch sm:items-start">
<div className="flex-1 min-w-0">
<input type="text" aria-label="New company name" placeholder="New Company Name..." value={newCompanyName || ''} onChange={(e) => setNewCompanyName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && handleAddCompany()} maxLength={100} className="input-field text-base w-full h-10" />
<p className="text-xs text-muted-foreground mt-1.5">Press Enter to add — GSTIN &amp; bank details can be filled after</p>
</div>
<button type="button" onClick={handleAddCompany} className="btn-primary whitespace-nowrap px-8 h-10"><Icons.Plus size={16} className="mr-2" /> Add Company</button>
</div>

<div className="grid grid-cols-1 xl:grid-cols-2 2xl:grid-cols-3 gap-6" role="list">
{companyList.map(c => {
  const isEditing = editingCompanyId === c.id;
  const isActive = activeCompanyId === c.id;
  const invoiceCount = (c.ledger || []).length;
  const partiesCount = (c.parties || []).length;
  const productCount = (c.products || []).length;

  const identityZone = (
  <div className="flex items-start space-x-4 sm:space-x-5 min-w-0">

  {(() => { const initials = (c.name || '?').trim().charAt(0).toUpperCase();  const tileHues = ['linear-gradient(135deg, var(--chart-1), var(--chart-2))', 'linear-gradient(135deg, var(--chart-3), color-mix(in oklch, var(--chart-3) 60%, var(--chart-5)))', 'linear-gradient(135deg, var(--chart-4), color-mix(in oklch, var(--chart-4) 60%, var(--chart-5)))', 'linear-gradient(135deg, var(--chart-5), color-mix(in oklch, var(--chart-5) 60%, var(--chart-3)))']; const hueIdx = Math.abs((c.id || '').split('').reduce((a, ch) => a + ch.charCodeAt(0), 0)) % tileHues.length; const identityLogo = resolveIdentityLogo(c); return (
  <div className={`sb-company-tile ${identityLogo ? 'sb-company-tile--logo h-20 w-20' : 'h-14 w-14 rounded-xl text-card shadow-md'} flex items-center justify-center overflow-hidden shrink-0 ${!identityLogo && (isActive ? 'sb-brand-tile' : '')}`} style={!identityLogo ? { background: isActive ? undefined : tileHues[hueIdx] } : undefined}>

  {identityLogo ? <img src={identityLogo} alt={`${c.name} logo`} className="max-h-full max-w-full object-contain" /> /* eslint-disable-line @next/next/no-img-element -- data: URL logo */ : <span className="text-xl font-extrabold leading-none" aria-hidden="true">{initials}</span>}
  </div>
  ); })()}
  <div className="min-w-0 flex-1">
  <h3 className="font-bold text-foreground text-lg flex items-center justify-start mb-1.5 flex-wrap gap-2">{c.name}{isActive && <span className="text-xs badge-success px-2.5 py-1 rounded-md font-bold uppercase tracking-widest border border-primary/20">Active</span>}{c.isCompositionDealer && <span className="text-xs badge-warning-strong px-2.5 py-1 rounded-md font-bold uppercase tracking-widest border border-[color-mix(in_oklch,var(--sb-warning)_20%,transparent)]" title={`Composition Rate: ${c.compositionRate || 1}%`}><i className="fa-solid fa-percent text-xs mr-1" aria-hidden="true"></i>Composition Dealer</span>}{!c.gstNo && !c.address && <span className="text-xs badge-warning px-2.5 py-1 rounded-md font-bold uppercase tracking-widest" title="No GSTIN or address on file — use Edit Details to complete the profile.">Setup incomplete</span>}</h3>
  {c.address && <p className="text-sm text-muted-foreground whitespace-pre-wrap">{c.address}</p>}
  <p className="text-xs text-muted-foreground mt-1.5 tabular-nums">· {invoiceCount} invoice{invoiceCount === 1 ? '' : 's'} · {partiesCount} {partiesCount === 1 ? 'party' : 'parties'} · {productCount} product{productCount === 1 ? '' : 's'}</p>
  </div>
  </div>
  );

  return (
  <div key={c.id} role="listitem" className={`@container min-w-0${isEditing || companyList.length === 1 ? ' xl:col-span-full' : ''}`}>
  <div className={`sb-elevate p-5 bg-card border rounded-xl transition-all overflow-hidden ${isEditing ? 'flex flex-col' : (c.gstNo || c.panNo || c.udyogAadhaar) ? 'flex flex-col gap-5 xl:grid xl:grid-cols-[minmax(0,1fr)_minmax(210px,0.7fr)_auto] @max-[699px]:flex!' : 'flex flex-col gap-5 xl:grid xl:grid-cols-[minmax(0,1fr)_auto] @max-[699px]:flex!'} ${isActive ? 'sb-tint-emerald border-primary/40 ring-2 ring-primary/25' : 'border-border hover:border-primary/30 hover:-translate-y-0.5'}`}>
  {isEditing ? (
  <div className="w-full space-y-4 animate-fade-in" onKeyDown={(e) => { if (e.key === 'Escape') { closeEditForm(); } }}>

  <p className="text-sm font-medium text-foreground">Editing — {c.name}</p>
  <div className="flex items-center space-x-4 mb-4 border-b border-border pb-4">

  <div className="h-20 w-20 border border-dashed border-border rounded-xl flex items-center justify-center overflow-hidden shrink-0">

  {editingCompanyData.logo ? <img src={editingCompanyData.logo} alt="Logo" className="max-h-full max-w-full object-contain" /> /* eslint-disable-line @next/next/no-img-element -- data: URL logo preview */ : <Icons.Image className="text-muted-foreground" size={24} />}
  </div>
  <div>
  <label className="cursor-pointer text-sm bg-card border border-border text-muted-foreground hover:bg-muted px-4 py-2 rounded-lg font-medium transition-colors shadow-sm inline-flex items-center">
  <Icons.Upload size={14} className="mr-2 text-muted-foreground" /> Upload Logo
  <input type="file" accept="image/*" className="hidden" onChange={handleLogoUpload} />
  </label>
  {editingCompanyData.logo && <button type="button" onClick={() => setEditingCompanyData(prev => ({...prev, logo: null}))} className="ml-4 text-sm text-destructive hover:text-destructive/80 font-medium">Remove</button>}
  </div>
  </div>
  <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
  <div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="company-companyName">Company Name</label><input id="company-companyName" ref={nameInputRef} type="text" value={editingCompanyData.name || ''} onChange={e => setEditingCompanyData(prev => ({...prev, name: e.target.value}))} className="input-field" /></div>
  <div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="company-gstNoOptional">GSTIN (Optional)</label><input id="company-gstNoOptional" type="text" aria-invalid={!!gstErr} aria-describedby={gstErr ? 'company-gst-error' : undefined} value={editingCompanyData.gstNo || ''} onChange={e => setEditingCompanyData(prev => ({...prev, gstNo: e.target.value.toUpperCase()}))} onBlur={() => setTouched(prev => ({...prev, gstNo: true}))} className={`input-field font-mono ${gstErr ? 'border-destructive ring-2 ring-destructive/10' : ''}`} />{gstErr && <p id="company-gst-error" className="text-xs text-destructive font-semibold mt-1">{gstErr}</p>}</div>
  <div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="company-panNoOptional">PAN No. (Optional)</label><input id="company-panNoOptional" type="text" aria-invalid={!!panErr} aria-describedby={panErr ? 'company-pan-error' : undefined} value={editingCompanyData.panNo || ''} onChange={e => setEditingCompanyData(prev => ({...prev, panNo: e.target.value.toUpperCase()}))} onBlur={() => setTouched(prev => ({...prev, panNo: true}))} className={`input-field font-mono ${panErr ? 'border-destructive ring-2 ring-destructive/10' : ''}`} />{panErr && <p id="company-pan-error" className="text-xs text-destructive font-semibold mt-1">{panErr}</p>}</div>
  <div><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="company-udyogAadhaarNoOptional">Udyog Aadhaar No. (Optional)</label><input id="company-udyogAadhaarNoOptional" type="text" value={editingCompanyData.udyogAadhaar || ''} onChange={e => setEditingCompanyData(prev => ({...prev, udyogAadhaar: e.target.value}))} className="input-field" /></div>

  <div className="lg:col-span-2"><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="company-address">Address</label><AutoTextarea id="company-address" value={editingCompanyData.address || ''} onChange={e => setEditingCompanyData(prev => ({...prev, address: e.target.value}))} className="input-field resize-y" /></div>
  <div className="lg:col-span-2"><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="company-bankDetails">Bank Details</label><AutoTextarea id="company-bankDetails" value={editingCompanyData.bankDetails || ''} onChange={e => setEditingCompanyData(prev => ({...prev, bankDetails: e.target.value}))} className="input-field resize-y" /></div>
  <div className="lg:col-span-2"><label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="company-defaultNotesTerms">Default Notes/Terms</label><AutoTextarea id="company-defaultNotesTerms" value={editingCompanyData.defaultNotes || ''} onChange={e => setEditingCompanyData(prev => ({...prev, defaultNotes: e.target.value}))} className="input-field resize-y" /></div>
  </div>

  <div className="mt-5 p-4 rounded-xl border border-[color-mix(in_oklch,var(--sb-warning)_20%,transparent)] bg-[color-mix(in_oklch,var(--sb-warning)_10%,transparent)]">
  <label className="flex items-center justify-between cursor-pointer">
  <div>
  <span className="block text-xs font-bold text-muted-foreground uppercase tracking-wider">Composition Scheme Dealer</span>
  <span className="block text-xs text-muted-foreground font-medium mt-0.5">Opted in under Section 10 of CGST Act. Composition dealers cannot claim ITC and must pay tax at the composition rate on total turnover.</span>
  </div>
  <Toggle checked={!!editingCompanyData.isCompositionDealer} onChange={(v) => setEditingCompanyData(prev => ({...prev, isCompositionDealer: v}))} />
  </label>
  {editingCompanyData.isCompositionDealer && (
  <div className="mt-3">
  <label className="block text-xs font-bold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="company-compositionRate">Composition Rate</label>
  <ThemedSelect id="company-compositionRate" value={editingCompanyData.compositionRate ?? 1} onChange={e => setEditingCompanyData(prev => ({...prev, compositionRate: safeNum(e.target.value)}))} className="input-field cursor-pointer text-sm">
  <option value={1}>1% — Manufacturer</option>
  <option value={0.5}>0.5% — Special Category (small businesses)</option>
  <option value={5}>5% — Restaurant / catering services</option>
  </ThemedSelect>
  <p className="text-xs text-[var(--sb-warning-ink)] font-medium mt-1.5">When this is enabled, invoices for this company will display "Composition Tax Invoice" heading and ITC fields will be hidden from GST reports.</p>
  </div>
  )}
  </div>

  <div className="eq-row pt-4 border-t border-border">
  <button type="button" onClick={() => wrappedSaveCompanyEdit(c.id)} className="btn-primary px-8">Save Changes</button>
  <button type="button" onClick={closeEditForm} className="btn-secondary px-8">Cancel</button>
  </div>
  </div>
  ) : (
  <>
  {isActive ? (
  <div className="w-full text-left min-w-0">{identityZone}</div>
  ) : (
  <button type="button" onClick={() => handleCompanySwitch(c.id)} aria-label={`Switch to ${c.name}`} className="w-full text-left min-w-0 rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">{identityZone}</button>
  )}

  {(c.gstNo || c.panNo || c.udyogAadhaar) && (
  <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-sm">
  {c.gstNo && <p className="text-muted-foreground whitespace-nowrap"><span className="font-semibold text-foreground/80">GSTIN:</span> <span className="font-mono">{c.gstNo}</span></p>}
  {c.panNo && <p className="text-muted-foreground whitespace-nowrap"><span className="font-semibold text-foreground/80">PAN:</span> <span className="font-mono">{c.panNo}</span></p>}
  {c.udyogAadhaar && <p className="text-muted-foreground whitespace-nowrap"><span className="font-semibold text-foreground/80">Udyam Aadhaar:</span> <span className="font-mono">{c.udyogAadhaar}</span></p>}
  </div>
  )}

  <div className="flex items-start xl:justify-end">

  <div className="eq-row">
  {!isActive && <button type="button" onClick={() => handleCompanySwitch(c.id)} className="btn-secondary justify-center py-2 text-sm border-border inline-flex items-center gap-1.5"><i className="fa-solid fa-right-left text-xs" aria-hidden="true"></i> Switch Context</button>}
  <button type="button" onClick={() => { setEditingCompanyId(c.id); setEditingCompanyData({ name: c.name, address: c.address || '', gstNo: c.gstNo || '', panNo: c.panNo || '', udyogAadhaar: c.udyogAadhaar || '', bankDetails: c.bankDetails || '', defaultNotes: c.defaultNotes || '', logo: c.logo || null, isCompositionDealer: !!c.isCompositionDealer, compositionRate: c.compositionRate || 1 }); }} className="bg-card border border-border text-foreground px-4 py-2 rounded-lg font-medium text-sm hover:bg-muted hover:text-primary transition-colors shadow-sm inline-flex items-center justify-center gap-1.5"><i className="fa-solid fa-pen-to-square text-xs" aria-hidden="true"></i> Edit Details</button>
  <button type="button" onClick={() => {
    const comp = c;
    const invCount = (comp.ledger || []).length;
    const partyCount = (comp.parties || []).length;
    const prodCount = (comp.products || []).length;
    const tplCount = (comp.templates || []).length;
    const summary = `Delete "${comp.name}"? This will permanently remove ALL data for this company: ${invCount} invoice${invCount === 1 ? '' : 's'}, ${partyCount} part${partyCount === 1 ? 'y' : 'ies'}, ${prodCount} product${prodCount === 1 ? '' : 's'}, and ${tplCount} template${tplCount === 1 ? '' : 's'}. This cannot be undone.`;
    confirmAction(summary, () => handleDeleteCompany(c.id, c.name), null, 'DELETE');
  }} className="bg-card border border-border text-destructive px-4 py-2 rounded-lg font-medium text-sm hover:bg-destructive/10 hover:text-destructive hover:border-destructive/20 transition-colors shadow-sm inline-flex items-center justify-center gap-1.5"><i className="fa-solid fa-trash-can text-xs" aria-hidden="true"></i> Delete</button>
  </div>
  </div>

  {c.bankDetails && <p className="xl:col-span-full text-xs text-muted-foreground bg-muted p-4 rounded-lg border border-border"><span className="font-semibold block mb-1 text-muted-foreground">Bank Details:</span><span className="font-medium leading-6 whitespace-pre-wrap line-clamp-2">{c.bankDetails}</span></p>}
  {c.defaultNotes && <p className="xl:col-span-full text-xs text-muted-foreground bg-muted p-4 rounded-lg border border-border"><span className="font-semibold block mb-1 text-muted-foreground">Default Notes/Terms:</span><span className="font-medium leading-6 whitespace-pre-wrap line-clamp-2">{c.defaultNotes}</span></p>}
  </>
  )}
  </div>
  </div>
  );
})}
</div>
</div>
);
}

export default React.memo(CompaniesPanel);
