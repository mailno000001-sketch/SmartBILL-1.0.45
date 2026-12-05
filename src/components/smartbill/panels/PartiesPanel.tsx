'use client';
import React, { useRef, useState, useEffect } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Icons, AutoTextarea, Modal, MaskedInput, Highlight, EmptyState, EmptyTableState } from '@/components/Common';
import { cn } from '@/lib/utils';
import { downloadCsv, csvCell, getNewInvoice, uuid, formatCurrency, safeNum, todayISO } from '@/utils';
import { validateGSTIN } from '@/utils/smartbill-utils';
import type { Company, Invoice, Party } from '@/types';
import ThemedSelect from '@/components/Common/ThemedSelect';

interface AddPartyForm {
  name: string;
  type: 'customer' | 'supplier' | 'both';
  gstNo: string;
  panNo: string;
  udyogAadhaar: string;
  phone: string;
  address: string;
  bankName: string;
  bankAccount: string;
  ifsc: string;
  creditLimit: string;
  paymentTerms: string;
  vendorCode: string;
}
const EMPTY_ADD_PARTY_FORM: AddPartyForm = {
  name: '',
  type: 'both',
  gstNo: '',
  panNo: '',
  udyogAadhaar: '',
  phone: '',
  address: '',
  bankName: '',
  bankAccount: '',
  ifsc: '',
  creditLimit: '',
  paymentTerms: '',
  vendorCode: '',
};

export interface PartiesPanelProps {
  filteredParties: Party[];
  selectedPartyIds: string[];
  setSelectedPartyIds: React.Dispatch<React.SetStateAction<string[]>>;
  editingPartyId: string | null;
  setEditingPartyId: React.Dispatch<React.SetStateAction<string | null>>;
  editingPartyData: Partial<Party>;
  setEditingPartyData: React.Dispatch<React.SetStateAction<Partial<Party>>>;
  partySearch: string;
  setPartySearch: React.Dispatch<React.SetStateAction<string>>;
  activeCompany: Company;
  updateActiveCompanyFn: (_fn: (_cur: Company) => Partial<Company> | null) => void;
  showToast: (_msg: string, _type?: string, _opts?: { retryAction?: () => void; retryLabel?: string; persistent?: boolean; undoAction?: () => void; undoLabel?: string }) => void;
  confirmAction: (_msg: string, _onConfirm: () => void, _extraData?: unknown, _requireText?: string | null) => void;
  navigateTo: (_tab: string, _opts?: { force?: boolean }) => void;
  isDirty?: boolean;
  setIsDirty?: (_value: boolean) => void;
  selectedStatementParty: string;
  setSelectedStatementParty: React.Dispatch<React.SetStateAction<string>>;
  setInvoice: React.Dispatch<React.SetStateAction<Invoice>>;
  setPreviewMode: React.Dispatch<React.SetStateAction<string>>;
}

function PartiesPanel(props: PartiesPanelProps) {
  const {
    filteredParties,
    selectedPartyIds, setSelectedPartyIds,
    editingPartyId, setEditingPartyId,
    editingPartyData, setEditingPartyData,
    partySearch, setPartySearch,
    activeCompany, updateActiveCompanyFn,
    showToast, confirmAction, navigateTo, isDirty, setIsDirty,
    setSelectedStatementParty,
    setInvoice, setPreviewMode,
  } = props;

  const [debouncedPartySearch, setDebouncedPartySearch] = useState(partySearch);
  useEffect(() => {
    const t = setTimeout(() => {
      if (debouncedPartySearch !== partySearch) setPartySearch(debouncedPartySearch);
    }, 200);
    return () => clearTimeout(t);
  }, [debouncedPartySearch, partySearch, setPartySearch]);

const [addPartyOpen, setAddPartyOpen] = useState(false);
const [addPartyForm, setAddPartyForm] = useState<AddPartyForm>(EMPTY_ADD_PARTY_FORM);
const updateAddPartyField = <K extends keyof AddPartyForm>(key: K, value: AddPartyForm[K]) =>
  setAddPartyForm(prev => ({ ...prev, [key]: value }));
const openAddPartyModal = () => { setAddPartyForm(EMPTY_ADD_PARTY_FORM); setAddPartyOpen(true); };
const handleSaveNewParty = () => {
  const name = addPartyForm.name.trim();
  if (!name) { showToast('Party name is required.', 'error'); return; }
  const existing = (activeCompany.parties || []).find(p => p.name.toLowerCase() === name.toLowerCase());
  if (existing) {
    showToast(`A party named "${existing.name}" already exists. Use a different name or edit the existing party.`, 'error');
    return;
  }
  if (addPartyForm.gstNo.trim()) {
    const r = validateGSTIN(addPartyForm.gstNo.trim());
    if (!r.valid) {
      const reason = !r.format ? 'format is invalid (15 chars)' : !r.checksum ? 'checksum digit is wrong' : 'invalid';
      showToast(`Party GSTIN ${reason}.`, 'error');
      return;
    }
  }
  const bankParts = [addPartyForm.bankName, addPartyForm.bankAccount, addPartyForm.ifsc].filter(Boolean);
  const newParty: Party = {
    id: uuid(),
    name,
    address: addPartyForm.address.trim(),
    gstNo: addPartyForm.gstNo.trim().toUpperCase(),
    panNo: addPartyForm.panNo.trim().toUpperCase(),
    udyogAadhaar: addPartyForm.udyogAadhaar.trim().toUpperCase(),
    bankDetails: bankParts.join(' · '),
    customFields: {
      type: addPartyForm.type,
      phone: addPartyForm.phone.trim(),
      bankName: addPartyForm.bankName.trim(),
      bankAccount: addPartyForm.bankAccount.trim(),
      ifsc: addPartyForm.ifsc.trim().toUpperCase(),
      creditLimit: addPartyForm.creditLimit.trim(),
      paymentTerms: addPartyForm.paymentTerms.trim(),
      vendorCode: addPartyForm.vendorCode.trim(),
    },
  };
  updateActiveCompanyFn(cur => ({ parties: [...(cur.parties || []), newParty] }));
  setAddPartyOpen(false);
  setAddPartyForm(EMPTY_ADD_PARTY_FORM);
  showToast(`Party "${name}" added.`);
};

const isAllPartiesSelected = filteredParties.length > 0 && filteredParties.every(p => selectedPartyIds.includes(p.id));
const partyScrollRef = useRef<HTMLDivElement>(null);
// eslint-disable-next-line react-hooks/incompatible-library -- advisory only: no React Compiler in this build
const partyVirtualizer = useVirtualizer({
  count: filteredParties.length,
  getScrollElement: () => partyScrollRef.current,
  estimateSize: () => 80,
  overscan: 8,
  measureElement: (el) => el.getBoundingClientRect().height,
});
return (
<div className="space-y-4 animate-fade-in">
<h1 className="sr-only">Parties</h1>
<div className="flex items-center justify-between pb-2 border-b border-border"><h2 className="section-title"><Icons.Users className="mr-3 text-primary" /> Saved Parties</h2><div className="eq-row"><button type="button" onClick={openAddPartyModal} className="btn-primary text-sm py-2 px-4 shadow-sm flex items-center h-10" aria-label="Add a new party"><Icons.Plus size={16} className="mr-2" /> Add Party</button><button type="button" onClick={() => { const parties = activeCompany.parties || []; if (!parties.length) return showToast("No parties to export.", "error"); const rows = ["name,address,gstNo,panNo,udyogAadhaar,bankDetails", ...parties.map(p => [csvCell(p.name),csvCell(p.address),csvCell(p.gstNo),csvCell(p.panNo),csvCell(p.udyogAadhaar),csvCell(p.bankDetails)].join(','))]; downloadCsv(`parties_export_${todayISO()}.csv`, rows); showToast("Parties exported to CSV."); }} className="btn-secondary text-sm py-2 px-4 shadow-sm flex items-center h-10"><Icons.FileCsv size={16} className="mr-2 text-primary" /> Export CSV</button></div></div>
<div className="card p-6 flex flex-row gap-4 items-center bg-muted border border-border">
<div className="flex-1 relative w-full">
<span className="absolute left-3 top-3 text-muted-foreground"><Icons.Search size={16} /></span>
<input type="text" aria-label="Search parties by name, GSTIN, or PAN" placeholder="Search parties by name, GSTIN, or PAN..." value={debouncedPartySearch} onChange={(e) => { setDebouncedPartySearch(e.target.value); }} className="input-field pl-10 shadow-none border-border h-10" />
</div>
</div>
{selectedPartyIds.length > 0 && (
<div className="bg-primary/10 border border-primary/20 p-4 rounded-xl flex flex-row justify-between items-center gap-4 animate-fade-in">
<div className="flex items-center space-x-3 text-primary font-semibold text-sm">
<span className="bg-primary text-primary-foreground rounded-full w-6 h-6 flex items-center justify-center text-xs font-bold shadow-sm tabular-nums">{selectedPartyIds.length}</span>
<span className="tracking-tight">Parties Selected</span>
</div>
<div className="flex items-center gap-3 flex-wrap">
<button type="button" onClick={() => setSelectedPartyIds(filteredParties.map(p => p.id))} className="btn-secondary text-xs flex items-center">Select All Filtered</button>
<button type="button" onClick={() => setSelectedPartyIds([])} className="btn-secondary text-xs flex items-center">Select None</button>
<button type="button" onClick={() => confirmAction(`Delete ${selectedPartyIds.length} selected parties?`, () => { const ids = [...selectedPartyIds]; const deletedParties = (activeCompany.parties || []).filter(p => ids.includes(p.id)); updateActiveCompanyFn(cur => ({ parties: (cur.parties || []).filter(p => !ids.includes(p.id)) })); setSelectedPartyIds([]); showToast(`${deletedParties.length} part${deletedParties.length === 1 ? 'y' : 'ies'} deleted.`, 'success', { undoLabel: 'Undo', undoAction: () => { updateActiveCompanyFn(cur => ({ parties: [...deletedParties, ...(cur.parties || [])] })); showToast('Parties restored.', 'success'); } }); })} className="btn-danger text-xs flex items-center"><Icons.Trash size={12} className="mr-1.5" /> Delete Selected</button>
</div>
</div>
)}
<div className="card p-0 overflow-hidden">
<div ref={partyScrollRef} className="overflow-auto scrollbar-thin max-h-[65vh]">
<div style={{ height: filteredParties.length === 0 ? 'auto' : partyVirtualizer.getTotalSize(), position: 'relative' }}>
<table className="sb-col-rules w-full text-left virtualized-table" aria-label="Parties register" aria-rowcount={filteredParties.length + 1} aria-colcount={5}>
<caption className="sr-only">Saved Parties — {filteredParties.length} {filteredParties.length === 1 ? 'party' : 'parties'}{partySearch ? ' (filtered)' : ''}</caption>
<thead className="bg-muted sticky top-0 z-[var(--z-sticky)]">
<tr>
<th scope="col" className="table-header w-12 border-none pl-5"><input type="checkbox" aria-label="Select all parties" checked={isAllPartiesSelected} onChange={(e) => setSelectedPartyIds(e.target.checked ? filteredParties.map(p => p.id) : [])} className="w-4 h-4 text-primary border-border rounded focus:ring-ring cursor-pointer" /></th>
<th scope="col" className="table-header border-none">Name</th><th scope="col" className="table-header border-none">Address</th><th scope="col" className="table-header border-none">Type / Credit</th><th scope="col" className="table-header border-none">Compliance (GST/PAN/Udyam)</th><th scope="col" className="table-header text-center w-64 border-none">Actions</th>
</tr>
</thead>
<tbody>
{filteredParties.length === 0 ? (<EmptyTableState cols={6}><EmptyState
  className="!p-0"
  icon={<div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-muted to-card flex items-center justify-center mb-4 ring-1 ring-border"><Icons.Users size={26} className="text-muted-foreground" /></div>}
  title={partySearch ? 'No parties match your search' : 'No saved parties yet'}
  description={partySearch ? 'Try a different name, GSTIN, or PAN.' : 'Parties are added automatically when you scan an invoice with AI, or manually via the Add Party button. For bulk import, use Settings → Data Management → Import CSV.'}
  action={!partySearch && <div className="eq-row"><button type="button" onClick={openAddPartyModal} className="btn-primary text-sm py-2 px-4 h-10 flex items-center"><Icons.Plus size={14} className="mr-2" /> Add Party</button><button type="button" onClick={() => {  const doNew = () => { setInvoice(getNewInvoice(activeCompany)); setIsDirty?.(false); setPreviewMode('single'); navigateTo('edit', { force: true }); }; if (isDirty) confirmAction('Create a new invoice? Unsaved changes to the current invoice will be lost.', doNew); else doNew(); }} className="btn-secondary text-sm py-2 px-4 h-10 flex items-center"><Icons.FileText size={14} className="mr-2" /> Create Invoice</button><button type="button" onClick={() => navigateTo('scan')} className="btn-secondary text-sm py-2 px-4 h-10 flex items-center"><Icons.Upload size={14} className="mr-2" /> Scan Invoice</button></div>}
/></EmptyTableState>) : (
partyVirtualizer.getVirtualItems().map((virtualRow) => {
const party = filteredParties[virtualRow.index];
return (
<tr key={party.id} data-index={virtualRow.index} ref={partyVirtualizer.measureElement} aria-rowindex={virtualRow.index + 2} className="border-b border-border hover:bg-muted/50 transition-colors absolute" style={{ transform: `translateY(${virtualRow.start}px)`, width: '100%' }}>
<td className="table-cell pl-5"><input type="checkbox" aria-label={`Select party ${party.name}`} checked={selectedPartyIds.includes(party.id)} onChange={() => setSelectedPartyIds(prev => prev.includes(party.id) ? prev.filter(x => x !== party.id) : [...prev, party.id])} className="w-4 h-4 text-primary border-border rounded focus:ring-ring cursor-pointer mt-0.5" /></td>
{editingPartyId === party.id ? (
<React.Fragment>
<td className="table-cell"><input type="text" aria-label={`Edit name for ${party.name}`} value={editingPartyData.name || ''} onChange={e => setEditingPartyData(prev => ({...prev, name: e.target.value}))} className="input-field mb-2 font-semibold text-sm" placeholder="Party Name" /><input type="text" aria-label={`Edit GSTIN for ${party.name}`} value={editingPartyData.gstNo || ''} onChange={e => setEditingPartyData(prev => ({...prev, gstNo: e.target.value}))} className="input-field text-xs font-mono mb-2" placeholder="GSTIN (Optional)" /><input type="text" aria-label={`Edit PAN for ${party.name}`} value={editingPartyData.panNo || ''} onChange={e => setEditingPartyData(prev => ({...prev, panNo: e.target.value}))} className="input-field text-xs font-mono mb-2" placeholder="PAN No" /><input type="text" aria-label={`Edit Udyam Aadhaar for ${party.name}`} value={editingPartyData.udyogAadhaar || ''} onChange={e => setEditingPartyData(prev => ({...prev, udyogAadhaar: e.target.value}))} className="input-field text-xs font-mono" placeholder="Udyam Aadhaar" /></td>
<td className="table-cell"><AutoTextarea aria-label={`Edit address for ${party.name}`} value={editingPartyData.address || ''} onChange={e => setEditingPartyData(prev => ({...prev, address: e.target.value}))} className="input-field resize-y h-full min-h-[80px] text-sm mb-2" placeholder="Address" /><AutoTextarea aria-label={`Edit bank details for ${party.name}`} value={editingPartyData.bankDetails || ''} onChange={e => setEditingPartyData(prev => ({...prev, bankDetails: e.target.value}))} className="input-field resize-y h-full min-h-[60px] text-xs font-mono" placeholder="Bank Details (A/C, IFSC)" /></td>
<td className="table-cell"></td>
<td className="table-cell text-center"><div className="flex justify-center space-x-2 pt-1"><button type="button" onClick={() => {  if (!editingPartyData.name?.trim()) { showToast('Party name is required.', 'error'); return; }
 const dupGstin = editingPartyData.gstNo?.trim() && (activeCompany.parties || []).find(p => p.id !== party.id && p.gstNo && p.gstNo.toUpperCase() === editingPartyData.gstNo!.toUpperCase()); if (dupGstin) { showToast(`Warning: GSTIN "${editingPartyData.gstNo}" already used by "${dupGstin.name}". Saved anyway — duplicate GSTINs are legal for multi-branch entities.`, 'warning'); } const patch = { ...editingPartyData }; const partyId = party.id; updateActiveCompanyFn(cur => ({ parties: (cur.parties || []).map(p => p.id === partyId ? { ...p, ...patch } : p) })); setEditingPartyId(null); if (!dupGstin) showToast("Party updated!"); }} className="btn-primary text-xs px-4 py-2 shadow-sm">Save</button><button type="button" onClick={() => setEditingPartyId(null)} className="btn-secondary text-xs px-4 py-2 shadow-sm">Cancel</button></div></td>
</React.Fragment>
) : (
<React.Fragment>
<td className="table-cell font-semibold text-foreground text-base"><Highlight text={party.name} query={partySearch} />{party.bankDetails && <div className="text-xs text-muted-foreground mt-1 font-medium font-mono">Bank: {party.bankDetails}</div>}</td>
<td className="table-cell text-muted-foreground whitespace-pre-wrap font-medium">{party.address}</td>

<td className="table-cell text-muted-foreground text-xs font-medium">
{(() => { const t = (party as Party & { customFields?: { type?: string; creditLimit?: string } }).customFields?.type; const cl = (party as Party & { customFields?: { type?: string; creditLimit?: string } }).customFields?.creditLimit; return (
<>
{t && <div className="inline-flex items-center gap-1"><span className="px-1.5 py-0.5 rounded text-xs font-bold uppercase tracking-wider bg-secondary text-muted-foreground border border-border">{t}</span></div>}
{cl && <div className="mt-1 font-mono">Credit: {formatCurrency(safeNum(cl))}</div>}
{!t && !cl && <span className="text-muted-foreground">—</span>}
</>
); })()}
</td>
<td className="table-cell text-muted-foreground text-xs space-y-1 font-medium font-mono">
{party.gstNo && <div>GST: {party.gstNo}</div>}
{party.panNo && <div>PAN: {party.panNo}</div>}
{party.udyogAadhaar && <div>Udyam: {party.udyogAadhaar}</div>}
</td>
<td className="table-cell text-center">
<div className="flex justify-center items-center gap-1.5 mt-1 flex-wrap">
<button type="button" onClick={() => { const invCount = (activeCompany.ledger || []).filter(inv => inv.buyerName === party.name || inv.sellerName === party.name).length; if (invCount === 0) { showToast(`No invoices found for "${party.name}".`, 'info'); return; } setSelectedStatementParty(party.name); setPreviewMode('statement'); navigateTo('preview'); }} title="View Statement" aria-label={`View statement for ${party.name}`} className="text-xs uppercase tracking-wider bg-card text-muted-foreground px-3 py-1.5 rounded hover:bg-muted hover:text-foreground font-bold transition-colors border border-border shadow-sm min-h-[32px]">Statement</button>
<button type="button" onClick={() => showToast('Customer-specific pricing is coming soon. Custom pricing data is preserved on the party.', 'info')} title="Customer-specific pricing (coming soon)" aria-label={`Customer-specific pricing for ${party.name}`} className="text-xs uppercase tracking-wider bg-card text-muted-foreground px-2.5 py-1.5 rounded hover:bg-muted hover:text-foreground font-bold transition-colors border border-border shadow-sm min-h-[32px]"><Icons.Tag size={12} className="inline mr-1" />Pricing{(party.customPricing && party.customPricing.length > 0) && <span className="ml-1 text-xs bg-muted text-muted-foreground rounded-full px-1.5 py-0.5 tabular-nums">{party.customPricing.length}</span>}</button>
<button type="button" onClick={() => { setEditingPartyId(party.id); setEditingPartyData(party); }} title="Edit Party" aria-label={`Edit party ${party.name}`} className="text-xs uppercase tracking-wider bg-card text-muted-foreground px-3 py-1.5 rounded hover:bg-muted hover:text-foreground font-bold transition-colors border border-border shadow-sm min-h-[32px]">Edit</button>
<button type="button" onClick={() => confirmAction(`Are you sure you want to delete ${party.name}?`, () => { const partyId = party.id; const deletedParty = party; updateActiveCompanyFn(cur => ({ parties: (cur.parties || []).filter(p => p.id !== partyId) })); showToast("Party deleted.", 'success', { undoLabel: 'Undo', undoAction: () => { updateActiveCompanyFn(cur => ({ parties: [...(cur.parties || []), deletedParty] })); showToast('Party restored.', 'success'); } }); })} title="Delete Party" aria-label={`Delete party ${party.name}`} className="text-xs uppercase tracking-wider bg-card text-muted-foreground px-3 py-1.5 rounded hover:bg-muted hover:text-foreground font-bold transition-colors border border-border shadow-sm min-h-[32px]">Delete</button>
</div>
</td>
</React.Fragment>
)}
</tr>
);
})
)}
</tbody>
</table>
</div>
</div>
</div>

<Modal open={addPartyOpen} onClose={() => setAddPartyOpen(false)} title="Add Party" maxWidth="2xl">
  <div className="p-5 space-y-5">
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      <div className="sm:col-span-2">
        <label htmlFor="add-party-name" className="block text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1.5">Name <span className="text-destructive">*</span></label>
        <input id="add-party-name" type="text" required value={addPartyForm.name} onChange={(e) => updateAddPartyField('name', e.target.value)} className="input-field font-medium shadow-none" placeholder="Party name" aria-required="true" />
      </div>
      <div>
        <label htmlFor="add-party-type" className="block text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1.5">Type</label>
        <ThemedSelect id="add-party-type" value={addPartyForm.type} onChange={(e) => updateAddPartyField('type', e.target.value as AddPartyForm['type'])} className="input-field text-sm shadow-none cursor-pointer">
          <option value="both">Both (Customer + Supplier)</option>
          <option value="customer">Customer</option>
          <option value="supplier">Supplier</option>
        </ThemedSelect>
      </div>
      <div>
        <label htmlFor="add-party-vendor-code" className="block text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1.5">Vendor Code</label>
        <input id="add-party-vendor-code" type="text" value={addPartyForm.vendorCode} onChange={(e) => updateAddPartyField('vendorCode', e.target.value)} className="input-field font-mono text-sm shadow-none" placeholder="e.g. V-001" />
      </div>
      <div>
        <label htmlFor="add-party-gstin" className="block text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1.5">GSTIN</label>
        <MaskedInput mask="gstin" value={addPartyForm.gstNo} onChange={(v) => updateAddPartyField('gstNo', v)} ariaLabel="GSTIN" className="w-full" />
      </div>
      <div>
        <label htmlFor="add-party-pan" className="block text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1.5">PAN</label>
        <MaskedInput mask="pan" value={addPartyForm.panNo} onChange={(v) => updateAddPartyField('panNo', v)} ariaLabel="PAN" className="w-full" />
      </div>
      <div>
        <label htmlFor="add-party-udyam" className="block text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1.5">Udyam</label>
        <MaskedInput mask="udyam" value={addPartyForm.udyogAadhaar} onChange={(v) => updateAddPartyField('udyogAadhaar', v)} ariaLabel="Udyam Aadhaar" className="w-full" />
      </div>
      <div>
        <label htmlFor="add-party-phone" className="block text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1.5">Phone</label>
        <MaskedInput mask="phone" value={addPartyForm.phone} onChange={(v) => updateAddPartyField('phone', v)} ariaLabel="Phone" className="w-full" />
      </div>
      <div className="sm:col-span-2">
        <label htmlFor="add-party-address" className="block text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1.5">Address</label>
        <textarea id="add-party-address" value={addPartyForm.address} onChange={(e) => updateAddPartyField('address', e.target.value)} className="input-field text-sm shadow-none min-h-[72px] resize-y" placeholder="Full address" />
      </div>
    </div>

    <fieldset className="border border-border rounded-xl p-4">
      <legend className="text-xs font-semibold text-muted-foreground uppercase tracking-wider px-2">Banking & Credit</legend>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-2">
        <div>
          <label htmlFor="add-party-bank-name" className="block text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1.5">Bank Name</label>
          <input id="add-party-bank-name" type="text" value={addPartyForm.bankName} onChange={(e) => updateAddPartyField('bankName', e.target.value)} className="input-field text-sm shadow-none" placeholder="e.g. HDFC Bank" />
        </div>
        <div>
          <label htmlFor="add-party-bank-account" className="block text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1.5">Bank Account</label>
          <MaskedInput mask="bank-account" value={addPartyForm.bankAccount} onChange={(v) => updateAddPartyField('bankAccount', v)} ariaLabel="Bank Account" className="w-full" />
        </div>
        <div>
          <label htmlFor="add-party-ifsc" className="block text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1.5">IFSC</label>
          <input id="add-party-ifsc" type="text" value={addPartyForm.ifsc} onChange={(e) => updateAddPartyField('ifsc', e.target.value.toUpperCase())} className="input-field font-mono text-sm shadow-none uppercase" placeholder="HDFC0001234" style={{ textTransform: 'uppercase' }} />
        </div>
        <div>
          <label htmlFor="add-party-credit-limit" className="block text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1.5">Credit Limit (₹)</label>
          <input id="add-party-credit-limit" type="number" min="0" inputMode="decimal" value={addPartyForm.creditLimit} onChange={(e) => updateAddPartyField('creditLimit', e.target.value)} className="input-field font-mono text-sm text-right shadow-none" placeholder="0" />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="add-party-payment-terms" className="block text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1.5">Payment Terms</label>
          <input id="add-party-payment-terms" type="text" value={addPartyForm.paymentTerms} onChange={(e) => updateAddPartyField('paymentTerms', e.target.value)} className="input-field text-sm shadow-none" placeholder="e.g. Net 30 / 50% advance" />
        </div>
      </div>
    </fieldset>
    <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
      <button type="button" onClick={() => setAddPartyOpen(false)} className="btn-secondary text-sm px-4 py-2 shadow-sm">Cancel</button>
      <button type="button" onClick={handleSaveNewParty} className={cn('btn-primary text-sm px-5 py-2 shadow-sm flex items-center', !addPartyForm.name.trim() && 'opacity-50 cursor-not-allowed')} disabled={!addPartyForm.name.trim()}><Icons.Plus size={14} className="mr-2" /> Save Party</button>
    </div>
  </div>
</Modal>
</div>
);
}

export default React.memo(PartiesPanel);
