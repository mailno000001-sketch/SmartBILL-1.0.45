'use client';
import React, { useMemo, useState, useRef } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Icons, AutoTextarea, Modal, Highlight, EmptyState, EmptyTableState, DateInput, NumberInput } from '@/components/Common';
import { cn } from '@/lib/utils';
import { formatCurrency, downloadCsv, csvCell, safeNum, uuid, todayISO, formatDate } from '@/utils';
import { computeIsLargeTaxpayer, validateHsn as validateHsnShared } from '@/components/smartbill/panels/editor/editorUtils';
import type { AuditAction, Product, Company, NewProductData, Invoice, ProductCategory } from '@/types';
import ThemedSelect from '@/components/Common/ThemedSelect';

function validateProductForSave(
  p: { description?: string; hsn?: string; cgst?: number; sgst?: number; igst?: number },
  existingProducts: Product[],
  ignoreId: string | null,
  isLargeTaxpayer: boolean,
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const desc = (p.description || '').trim();
  if (!desc) errors.push('Description cannot be empty');
  else {
    const dup = existingProducts.find(x => x.id !== ignoreId && (x.description || '').toLowerCase() === desc.toLowerCase());
    if (dup) errors.push(`A product named "${dup.description}" already exists`);
  }
  const hsn = (p.hsn || '').trim();
  if (hsn) {
    const isNumeric = /^\d+$/.test(hsn);
    const hasLetters = /[A-Za-z]/.test(hsn);
    if (hasLetters) {
      if (hsn.length < 4) errors.push('SAC must be 4 digits minimum');
    } else if (!isNumeric) {
      errors.push('HSN must be numeric');
    } else {
      const minDigits = isLargeTaxpayer ? 6 : 4;
      if (hsn.length < minDigits) errors.push(`HSN must be ${minDigits} digits${isLargeTaxpayer ? ' (turnover ≥ ₹5cr)' : ' minimum'}`);
    }
  }
  for (const [field, val] of [['cgst', p.cgst], ['sgst', p.sgst], ['igst', p.igst]] as const) {
    const n = safeNum(val);
    if (n < 0) errors.push(`${field.toUpperCase()} cannot be negative`);
    if (n > 28) errors.push(`${field.toUpperCase()} ${n}% exceeds the 28% GST cap (Indian GST slabs are 0/0.25/3/5/7.5/12/18/28)`);
  }
  return { valid: errors.length === 0, errors };
}

function countProductReferences(desc: string, ledger: Invoice[] | undefined): number {
  if (!desc || !ledger) return 0;
  const target = desc.toLowerCase().trim();
  let n = 0;
  for (const inv of ledger) {
    for (const it of (inv.items || [])) {
      if ((it.description || '').toLowerCase().trim() === target) { n++; break; }
    }
  }
  return n;
}

type RegistryProduct = Product & { serialNo?: string; bom?: unknown[] };

type EditingProduct = Partial<Product> & { serialNo?: string };

type NewProductFormData = NewProductData & { serialNo?: string; expiryDate?: string };

interface StockSummarySlice {
  batchesMap?: Record<string, { size?: number } | Set<string>>;
}

type PanelCompany = Company & { isLargeTaxpayer?: boolean; approxTurnover?: number };

export interface ProductsPanelProps {
  filteredProducts: RegistryProduct[];
  selectedProductIds: string[];
  setSelectedProductIds: React.Dispatch<React.SetStateAction<string[]>>;
  editingProductId: string | null;
  setEditingProductId: React.Dispatch<React.SetStateAction<string | null>>;
  editingProductData: EditingProduct;
  setEditingProductData: React.Dispatch<React.SetStateAction<EditingProduct>>;
  productSearch: string;
  setProductSearch: React.Dispatch<React.SetStateAction<string>>;
  activeCompany: PanelCompany;
  updateActiveCompanyFn: (_fn: (_cur: Company) => Partial<Company> | null) => void;
  showToast: (_msg: string, _type?: string, _opts?: { retryAction?: () => void; retryLabel?: string; persistent?: boolean; undoAction?: () => void; undoLabel?: string }) => void;
  confirmAction: (_msg: string, _onConfirm: () => void, _extraData?: unknown, _requireText?: string | null) => void;
  navigateTo: (_tab: string) => void;
  setInvoice: React.Dispatch<React.SetStateAction<Invoice>>;
  setPreviewMode: React.Dispatch<React.SetStateAction<string>>;
  newProductData: NewProductFormData;
  setNewProductData: React.Dispatch<React.SetStateAction<NewProductFormData>>;
  logAction: (_action: AuditAction, _entity: string, _entityId: string, _entityName: string, _details: string) => void;
  stockSummary: unknown;
}

function ProductsPanel(props: ProductsPanelProps) {
  const {
    filteredProducts,
    selectedProductIds, setSelectedProductIds,
    editingProductId, setEditingProductId,
    editingProductData, setEditingProductData,
    productSearch, setProductSearch,
    activeCompany, updateActiveCompanyFn,
    showToast, confirmAction, navigateTo,
    newProductData, setNewProductData,
    logAction, stockSummary,
  } = props;

const isAllProductsSelected = filteredProducts.length > 0 && filteredProducts.every(p => selectedProductIds.includes(p.id));
const productScrollRef = useRef<HTMLDivElement>(null);
// eslint-disable-next-line react-hooks/incompatible-library -- advisory only: no React Compiler in this build
const productVirtualizer = useVirtualizer({
  count: filteredProducts.length,
  getScrollElement: () => productScrollRef.current,
  estimateSize: () => 70,
  overscan: 8,
  measureElement: (el) => el.getBoundingClientRect().height,
});

const isLargeTaxpayer: boolean = useMemo(() => computeIsLargeTaxpayer(activeCompany), [activeCompany]);
const validateHsn = (hsn: string | number | null | undefined): { valid: boolean; error: string | null } =>
  validateHsnShared(hsn == null ? '' : String(hsn), isLargeTaxpayer);
const [hsnTouched, setHsnTouched] = useState(false);
const hsnErrorMsg: string | null = hsnTouched ? validateHsn(newProductData?.hsn).error : null;

const [addProductOpen, setAddProductOpen] = useState(false);
const openAddProductModal = () => {
  setNewProductData({ description: '', hsn: '', price: '', cgst: 0, sgst: 0, igst: 0, openingStock: 0, category: 'finished', wastagePercent: 0, conversionFactor: 1, baseUnit: 'Nos', serialNo: '', expiryDate: '' });
  setHsnTouched(false);
  setAddProductOpen(true);
};
const closeAddProductModal = () => setAddProductOpen(false);
const persistNewProduct = (keepOpen: boolean) => {
  if (!newProductData.description.trim()) return showToast("Description cannot be empty.", "error");
  const newDesc = newProductData.description.trim();
  const existingProducts = activeCompany.products || [];
  if (existingProducts.some(p => p.description.toLowerCase() === newDesc.toLowerCase())) {
    return showToast("Product description already exists.", "error");
  }
  const newProdId = uuid();
  updateActiveCompanyFn(cur => {
    const currentProducts = [...(cur.products || [])];
    if (currentProducts.some(p => p.description.toLowerCase() === newDesc.toLowerCase())) return null;
    const newProd = {
      id: newProdId,
      description: newDesc,
      hsn: newProductData.hsn.trim(),
      price: safeNum(newProductData.price),
      cgst: newProductData.cgst,
      sgst: newProductData.sgst,
      igst: newProductData.igst,
      openingStock: safeNum(newProductData.openingStock),
      category: newProductData.category || 'finished',
      wastagePercent: safeNum(newProductData.wastagePercent),
      baseUnit: newProductData.baseUnit || 'Nos',
      conversionFactor: safeNum(newProductData.conversionFactor) || 1,
      serialNo: (newProductData.serialNo || '').trim(),
      customFields: newProductData.expiryDate ? { expiryDate: newProductData.expiryDate } : undefined,
    } as RegistryProduct;
    currentProducts.push(newProd);
    return { products: currentProducts };
  });
  logAction('CREATE', 'Product', newProdId, newDesc, 'Product registered');
  if (keepOpen) {
    setNewProductData({ description: '', hsn: '', price: '', cgst: 0, sgst: 0, igst: 0, openingStock: 0, category: 'finished', wastagePercent: 0, conversionFactor: 1, baseUnit: 'Nos', serialNo: '', expiryDate: '' });
    setHsnTouched(false);
    showToast(`Product "${newDesc}" registered. Add another.`);
  } else {
    setNewProductData({ description: '', hsn: '', price: '', cgst: 0, sgst: 0, igst: 0, openingStock: 0, category: 'finished', wastagePercent: 0, conversionFactor: 1, baseUnit: 'Nos', serialNo: '', expiryDate: '' });
    setAddProductOpen(false);
    showToast(`Product "${newDesc}" registered.`);
  }
};
return (
<div className="space-y-4 animate-fade-in">
<h1 className="sr-only">Products</h1>
<div className="flex items-center justify-between pb-2 border-b border-border"><h2 className="section-title"><Icons.Tag className="mr-3 text-primary" /> Products Registry</h2><div className="eq-row"><button type="button" onClick={openAddProductModal} className="btn-primary text-sm py-2 px-4 shadow-sm flex items-center h-10" aria-label="Add a new product"><Icons.Plus size={16} className="mr-2" /> Add Product</button><button type="button" onClick={() => { const products = activeCompany.products || []; if (!products.length) return showToast("No products to export.", "error");  const rows = ["description,hsn,price,cgst,sgst,igst,openingStock,category,wastagePercent,baseUnit,conversionFactor,serialNo,expiryDate", ...products.map(p => [csvCell(p.description),csvCell(p.hsn),csvCell(p.price),csvCell(p.cgst),csvCell(p.sgst),csvCell(p.igst),csvCell((p as Product & { openingStock?: string | number }).openingStock),csvCell((p as Product & { category?: string }).category),csvCell((p as Product & { wastagePercent?: string | number }).wastagePercent),csvCell((p as Product & { baseUnit?: string }).baseUnit),csvCell((p as Product & { conversionFactor?: string | number }).conversionFactor),csvCell((p as Product & { serialNo?: string }).serialNo),csvCell(formatDate((p as Product & { expiryDate?: string }).expiryDate || ''))].join(','))]; downloadCsv(`products_export_${todayISO()}.csv`, rows); showToast("Products exported to CSV."); }} className="btn-secondary text-sm py-2 px-4 shadow-sm flex items-center h-10"><Icons.FileCsv size={16} className="mr-2 text-primary" /> Export CSV</button></div></div>
<div className="card p-6 flex flex-row gap-4 items-center bg-muted border border-border">
<div className="flex-1 relative w-full">
<span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"><Icons.Search size={16} /></span>
<input type="text" aria-label="Search products by description or HSN code" placeholder="Search products by description or HSN..." value={productSearch} onChange={(e) => { setProductSearch(e.target.value); }} className="input-field pl-10 shadow-none border-border h-10" />
</div>
</div>
{selectedProductIds.length > 0 && (
<div className="bg-primary/10 border border-primary/20 p-4 rounded-xl flex flex-row justify-between items-center gap-4 animate-fade-in">
<div className="flex items-center space-x-3 text-primary font-semibold text-sm">
<span className="bg-primary text-primary-foreground rounded-full w-6 h-6 flex items-center justify-center text-xs font-bold shadow-sm tabular-nums">{selectedProductIds.length}</span>
<span className="tracking-tight">Products Selected</span>
</div>
<div className="flex items-center gap-3 flex-wrap">
<button type="button" onClick={() => setSelectedProductIds(filteredProducts.map(p => p.id))} className="btn-secondary text-xs flex items-center">Select All Filtered</button>
<button type="button" onClick={() => setSelectedProductIds([])} className="btn-secondary text-xs flex items-center">Select None</button>
<button type="button" onClick={() => confirmAction(`Delete ${selectedProductIds.length} selected products?`, () => { const ids = [...selectedProductIds]; const deletedProducts = (activeCompany.products || []).filter(p => ids.includes(p.id)); updateActiveCompanyFn(cur => ({ products: (cur.products || []).filter(p => !ids.includes(p.id)) })); setSelectedProductIds([]); showToast(`${deletedProducts.length} product${deletedProducts.length === 1 ? '' : 's'} deleted.`, 'success', { undoLabel: 'Undo', undoAction: () => { updateActiveCompanyFn(cur => ({ products: [...deletedProducts, ...(cur.products || [])] })); showToast('Products restored.', 'success'); } }); })} className="btn-danger text-xs flex items-center"><Icons.Trash size={12} className="mr-1.5" /> Delete Selected</button>
</div>
</div>
)}
<div className="card p-0 overflow-hidden border border-border">
<div ref={productScrollRef} className="overflow-auto scrollbar-thin max-h-[65vh]">

<table className="sb-col-rules w-full text-left virtualized-table" aria-label="Products registry" aria-rowcount={filteredProducts.length + 1} aria-colcount={10}>
<caption className="sr-only">Products Registry — {filteredProducts.length} product{filteredProducts.length === 1 ? '' : 's'}{productSearch ? ' (filtered)' : ''}</caption>
<thead className="bg-muted sticky top-0 z-[var(--z-sticky)]">
<tr>
<th scope="col" className="table-header w-12 border-none pl-5"><input type="checkbox" aria-label="Select all products" checked={isAllProductsSelected} onChange={(e) => setSelectedProductIds(e.target.checked ? filteredProducts.map(p => p.id) : [])} className="w-4 h-4 text-primary border-border rounded focus:ring-ring cursor-pointer" /></th>
<th scope="col" className="table-header border-none">Product / Service</th><th scope="col" className="table-header text-center border-none">HSN/SAC</th><th scope="col" className="table-header text-right border-none">Standard Rate</th><th scope="col" className="table-header text-center border-none">Taxes (C/S/I)</th><th scope="col" className="table-header text-center border-none">Opening Stock</th><th scope="col" className="table-header text-center border-none">Serials</th><th scope="col" className="table-header text-center border-none">Batches</th><th scope="col" className="table-header text-center border-none">BOM</th><th scope="col" className="table-header text-center w-56 border-none">Actions</th>
</tr>
</thead>
<tbody>
{filteredProducts.length === 0 ? (<EmptyTableState cols={10}><EmptyState
  className="!p-0"
  icon={<div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-destructive/10 to-card flex items-center justify-center mb-4 ring-1 ring-destructive/20"><Icons.Tag size={28} className="text-destructive" /></div>}
  title={productSearch ? 'No products match your search' : 'No products registered yet'}
  description={productSearch ? 'Try a different description or HSN code.' : 'Register a new product above, or scan invoices with AI to auto-populate the registry.'}
  action={!productSearch && <button type="button" onClick={() => navigateTo('scan')} className="btn-secondary text-sm py-2 px-4"><Icons.Upload size={14} className="mr-2" /> Scan Invoice to Auto-Add</button>}
/></EmptyTableState>) : (
<>
{productVirtualizer.getVirtualItems()[0]?.start > 0 && (
  <tr aria-hidden="true" style={{ background: 'transparent', height: productVirtualizer.getVirtualItems()[0].start }}><td colSpan={10} style={{ height: productVirtualizer.getVirtualItems()[0].start, padding: 0, border: 0, background: 'transparent' }} /></tr>
)}
{productVirtualizer.getVirtualItems().map((virtualRow) => {
const prod = filteredProducts[virtualRow.index];
return (
<tr key={prod.id} data-index={virtualRow.index} ref={productVirtualizer.measureElement} aria-rowindex={virtualRow.index + 2} className="border-b border-border hover:bg-muted/50 transition-colors align-top">
<td className="table-cell pl-5"><input type="checkbox" aria-label={`Select product ${prod.description}`} checked={selectedProductIds.includes(prod.id)} onChange={() => setSelectedProductIds(prev => prev.includes(prod.id) ? prev.filter(x => x !== prod.id) : [...prev, prod.id])} className="w-4 h-4 text-primary border-border rounded focus:ring-ring cursor-pointer mt-0.5" /></td>
{editingProductId === prod.id ? (
<React.Fragment>
<td className="table-cell"><AutoTextarea aria-label={`Edit description for ${prod.description}`} value={editingProductData.description || ''} onChange={e => setEditingProductData(prev => ({...prev, description: e.target.value}))} className="input-field text-sm font-semibold" placeholder="Description" /></td>
<td className="table-cell"><input type="text" aria-label={`Edit HSN for ${prod.description}`} value={editingProductData.hsn || ''} onChange={e => setEditingProductData(prev => ({...prev, hsn: e.target.value}))} className="input-field text-sm text-center font-mono" placeholder="HSN" /></td>
<td className="table-cell"><NumberInput min="0" aria-label={`Edit price for ${prod.description}`} value={editingProductData.price || ''} onChange={v => setEditingProductData(prev => ({...prev, price: safeNum(v)}))} className="input-field text-sm text-right font-mono font-semibold" placeholder="0.00" /></td>
<td className="table-cell"><div className="grid grid-cols-3 gap-2">
<NumberInput min="0" max="28" step="0.5" aria-label={`Edit CGST for ${prod.description}`} value={editingProductData.cgst || ''} onChange={v => { const val = safeNum(v); setEditingProductData(prev => val > 0 ? ({...prev, cgst: val, igst: 0}) : ({...prev, cgst: val})); }} className="input-field text-xs text-center p-1.5 font-mono" placeholder="C" />
<NumberInput min="0" max="28" step="0.5" aria-label={`Edit SGST for ${prod.description}`} value={editingProductData.sgst || ''} onChange={v => { const val = safeNum(v); setEditingProductData(prev => val > 0 ? ({...prev, sgst: val, igst: 0}) : ({...prev, sgst: val})); }} className="input-field text-xs text-center p-1.5 font-mono" placeholder="S" />
<NumberInput min="0" max="28" step="0.5" aria-label={`Edit IGST for ${prod.description}`} value={editingProductData.igst || ''} onChange={v => { const val = safeNum(v); setEditingProductData(prev => val > 0 ? ({...prev, igst: val, cgst: 0, sgst: 0}) : ({...prev, igst: val})); }} className="input-field text-xs text-center p-1.5 font-mono" placeholder="I" />
</div></td>
<td className="table-cell"><NumberInput min="0" aria-label={`Edit opening stock for ${prod.description}`} value={editingProductData.openingStock || ''} onChange={v => setEditingProductData(prev => ({...prev, openingStock: safeNum(v)}))} className="input-field text-sm text-center font-mono font-semibold" placeholder="0" /></td>

<td className="table-cell"><input type="text" aria-label={`Edit serial numbers for ${prod.description}`} value={editingProductData.serialNo || ''} onChange={e => setEditingProductData(prev => ({...prev, serialNo: e.target.value}))} className="input-field text-xs text-center font-mono p-1.5" placeholder="SN-001, SN-002" title="Comma-separated serial numbers (optional)" /></td>
<td className="table-cell text-center text-muted-foreground">—</td>
<td className="table-cell text-center text-muted-foreground">—</td>
<td className="table-cell text-center">
<div className="flex items-center justify-center space-x-2 pt-1">
<button type="button" onClick={() => {
  if (!editingProductData.description?.trim()) return;
  const v = validateProductForSave(editingProductData, (activeCompany.products || []), prod.id, isLargeTaxpayer);
  if (!v.valid) { showToast(v.errors.join('; '), 'error'); return; }
  const patch = { ...editingProductData, price: safeNum(editingProductData.price), openingStock: safeNum(editingProductData.openingStock) };
  const prodId = prod.id;
  const prevDesc = prod.description;
  const newDesc = (editingProductData.description || '').trim();
  updateActiveCompanyFn(cur => ({ products: (cur.products || []).map(p => p.id === prodId ? { ...p, ...patch } : p) }));
  setEditingProductId(null);
  showToast("Product updated!");
  logAction('UPDATE', 'Product', prodId, newDesc, `Product updated${prevDesc !== newDesc ? ` (renamed from "${prevDesc}")` : ''}`);
}} className="btn-primary text-xs px-3 py-2 shadow-sm">Save</button>
<button type="button" onClick={() => setEditingProductId(null)} className="btn-secondary text-xs px-3 py-2 shadow-sm">Cancel</button>
</div>
</td>
</React.Fragment>
) : (
<React.Fragment>
<td className="table-cell font-semibold text-foreground whitespace-pre-wrap"><Highlight text={prod.description} query={productSearch} /></td>
<td className="table-cell text-muted-foreground text-center font-medium font-mono">{prod.hsn || '-'}</td>
<td className="table-cell text-foreground font-semibold text-right font-mono">{formatCurrency(prod.price)}</td>
<td className="table-cell text-muted-foreground text-center text-xs font-semibold font-mono tracking-widest">C:{prod.cgst || 0} S:{prod.sgst || 0} I:{prod.igst || 0}</td>
<td className="table-cell text-center font-mono font-semibold text-muted-foreground">{prod.openingStock ?? 0}</td>

<td className="table-cell text-center tabular-nums">{(() => { const cnt = (prod.serialNo || '').split(',').map((s: string) => s.trim()).filter(Boolean).length; return cnt > 0 ? <span className="px-2 py-0.5 rounded text-xs font-bold uppercase tracking-wider badge-info" title={(prod.serialNo || '').trim()}>{cnt} SN</span> : <span className="text-muted-foreground font-mono">—</span>; })()}</td>
<td className="table-cell text-center tabular-nums">{(() => { const key = (prod.description || '').toLowerCase().trim(); const ss = stockSummary as StockSummarySlice | null | undefined; const cnt = ss?.batchesMap?.[key]?.size || 0; return cnt > 0 ? <span className="px-2 py-0.5 rounded text-xs font-bold uppercase tracking-wider badge-success" title={`${cnt} unique batch(es) across invoices`}>{cnt}</span> : <span className="text-muted-foreground font-mono">—</span>; })()}</td>
<td className="table-cell text-center tabular-nums">{(prod.bom && prod.bom.length > 0) ? <span className="px-2 py-0.5 rounded text-xs font-bold uppercase tracking-wider badge-success" title={`${prod.bom.length} BOM line(s)`}>✓ {prod.bom.length}</span> : <span className="text-muted-foreground font-mono">—</span>}</td>
<td className="table-cell text-center">
<div className="flex justify-center items-center space-x-1.5 mt-1 flex-wrap gap-1">
<button type="button" onClick={() => showToast('Bill of Materials editor is not yet available. Existing BOM data on this product is preserved and shown as a count badge in the BOM column.', 'info')} title="Edit Bill of Materials (not yet available)" aria-label={`Edit Bill of Materials for ${prod.description}`} className="text-xs uppercase tracking-wider bg-card text-destructive px-2.5 py-1.5 rounded hover:bg-destructive/10 font-bold transition-colors border border-destructive/20 shadow-sm min-h-[32px]"><i className="fa-solid fa-list-ul" aria-hidden="true"></i> BOM</button>
<button type="button" onClick={() => { setEditingProductId(prod.id); setEditingProductData(prod); }} title="Edit Product" aria-label={`Edit product ${prod.description}`} className="text-xs uppercase tracking-wider bg-card text-muted-foreground px-3 py-1.5 rounded hover:bg-muted hover:text-foreground font-bold transition-colors border border-border shadow-sm min-h-[32px]">Edit</button>
<button type="button" onClick={() => {
  const refs = countProductReferences(prod.description, activeCompany.ledger as Invoice[] | undefined);
  const doDelete = () => {
    const prodId = prod.id;
    const deletedProd = prod;
    updateActiveCompanyFn(cur => ({ products: (cur.products || []).filter(p => p.id !== prodId) }));
    showToast("Product deleted.", 'success', { undoLabel: 'Undo', undoAction: () => { updateActiveCompanyFn(cur => ({ products: [...(cur.products || []), deletedProd] })); showToast('Product restored.', 'success'); } });
  };
  if (refs > 0) {
    confirmAction(
      `"${prod.description}" is referenced by ${refs} invoice${refs === 1 ? '' : 's'} line item${refs === 1 ? '' : 's'}. Deleting will keep the line-item descriptions but lose the master link (stock reports won't include this product). Delete anyway?`,
      doDelete,
    );
  } else {
    confirmAction(`Delete ${prod.description}?`, doDelete);
  }
}} title="Delete Product" aria-label={`Delete product ${prod.description}`} className="text-xs uppercase tracking-wider bg-transparent text-destructive hover:text-destructive/80 font-semibold px-2 py-1.5 rounded font-bold transition-colors min-h-[32px]">Delete</button>
</div>
</td>
</React.Fragment>
)}
</tr>
);
})
}
{(() => { const vi = productVirtualizer.getVirtualItems(); const pad = vi.length ? productVirtualizer.getTotalSize() - vi[vi.length - 1].end : 0; return pad > 0 ? (<tr aria-hidden="true" style={{ background: 'transparent', height: pad }}><td colSpan={10} style={{ height: pad, padding: 0, border: 0, background: 'transparent' }} /></tr>) : null; })()}
</>
)}
</tbody>
</table>
</div>
</div>

<Modal open={addProductOpen} onClose={closeAddProductModal} title="Add Product" maxWidth="3xl">
  <div className="p-5 space-y-5">
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
      <div className="sm:col-span-2">
        <label htmlFor="new-product-description" className="block text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1.5">Product Description</label>
        <input id="new-product-description" type="text" placeholder="Product name or description..." value={newProductData.description} onChange={(e) => setNewProductData(prev => ({...prev, description: e.target.value}))} onKeyDown={(e) => e.key === 'Enter' && persistNewProduct(false)} className="input-field font-medium shadow-none" aria-required="true" />
      </div>
      <div>
        <label htmlFor="new-product-hsn" className="block text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1.5">HSN/SAC Code</label>
        <input id="new-product-hsn" type="text" aria-invalid={!!hsnErrorMsg} aria-describedby={hsnErrorMsg ? 'new-product-hsn-error' : undefined} placeholder="e.g. 9983" value={newProductData.hsn} onChange={(e) => setNewProductData(prev => ({...prev, hsn: e.target.value}))} onBlur={() => setHsnTouched(true)} className={cn('input-field font-mono shadow-none', hsnErrorMsg && 'border-destructive ring-2 ring-destructive/10')} />
        {hsnErrorMsg && <p id="new-product-hsn-error" className="text-xs text-destructive font-semibold mt-1"><i className="fa-solid fa-circle-exclamation mr-1" aria-hidden="true"></i>{hsnErrorMsg}</p>}
      </div>
      <div>
        <label htmlFor="new-product-price" className="block text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1.5">Standard Rate</label>
        <NumberInput id="new-product-price" min="0" placeholder="0.00" value={newProductData.price || ''} onChange={(v) => setNewProductData(prev => ({...prev, price: safeNum(v)}))} className="input-field font-mono font-semibold text-right shadow-none" />
      </div>
      <div>
        <label htmlFor="new-product-opening-stock" className="block text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1.5">Opening Stock</label>
        <NumberInput id="new-product-opening-stock" min="0" placeholder="0" value={newProductData.openingStock || ''} onChange={(v) => setNewProductData(prev => ({...prev, openingStock: safeNum(v)}))} className="input-field font-mono font-semibold text-center shadow-none" />
      </div>
      <div className="grid grid-cols-3 gap-4 sm:col-span-3">
        <div><label htmlFor="new-product-cgst" className="block text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1.5">CGST %</label><NumberInput id="new-product-cgst" min="0" max="28" step="0.5" placeholder="0" value={newProductData.cgst || ''} onChange={(v) => { const val = safeNum(v); if (val > 0) setNewProductData(prev => ({...prev, cgst: val, igst: 0})); else setNewProductData(prev => ({...prev, cgst: val})); }} className="input-field text-sm font-mono text-center shadow-none" /></div>
        <div><label htmlFor="new-product-sgst" className="block text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1.5">SGST %</label><NumberInput id="new-product-sgst" min="0" max="28" step="0.5" placeholder="0" value={newProductData.sgst || ''} onChange={(v) => { const val = safeNum(v); if (val > 0) setNewProductData(prev => ({...prev, sgst: val, igst: 0})); else setNewProductData(prev => ({...prev, sgst: val})); }} className="input-field text-sm font-mono text-center shadow-none" /></div>
        <div><label htmlFor="new-product-igst" className="block text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1.5">IGST %</label><NumberInput id="new-product-igst" min="0" max="28" step="0.5" placeholder="0" value={newProductData.igst || ''} onChange={(v) => { const val = safeNum(v); if (val > 0) setNewProductData(prev => ({...prev, igst: val, cgst: 0, sgst: 0})); else setNewProductData(prev => ({...prev, igst: val})); }} className="input-field text-sm font-mono text-center shadow-none" /></div>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 sm:col-span-3 mt-2">
        <div>
          <label htmlFor="new-product-category" className="block text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1.5">Category</label>
          <ThemedSelect id="new-product-category" value={newProductData.category} onChange={(e) => setNewProductData(prev => ({...prev, category: e.target.value as ProductCategory}))} className="input-field text-sm shadow-none cursor-pointer">
            <option value="finished">Finished Good</option>
            <option value="raw">Raw Material</option>
            <option value="wip">Work-in-Progress</option>
            <option value="service">Service</option>
          </ThemedSelect>
        </div>
        <div>
          <label htmlFor="new-product-wastage" className="block text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1.5">Wastage %</label>
          <NumberInput id="new-product-wastage" min="0" max="100" step="0.5" placeholder="0" value={newProductData.wastagePercent || ''} onChange={(v) => setNewProductData(prev => ({...prev, wastagePercent: safeNum(v)}))} className="input-field text-sm font-mono text-center shadow-none" title="Expected wastage during production" />
        </div>
        <div>
          <label htmlFor="new-product-base-unit" className="block text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1.5">Base Unit</label>
          <input id="new-product-base-unit" type="text" placeholder="Nos" value={newProductData.baseUnit} onChange={(e) => setNewProductData(prev => ({...prev, baseUnit: e.target.value}))} className="input-field text-sm font-mono text-center shadow-none" />
        </div>
        <div>
          <label htmlFor="new-product-conversion-factor" className="block text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1.5">Conversion Factor</label>
          <NumberInput id="new-product-conversion-factor" min="1" step="0.01" placeholder="1" value={newProductData.conversionFactor || ''} onChange={(v) => setNewProductData(prev => ({...prev, conversionFactor: safeNum(v)}))} className="input-field text-sm font-mono text-center shadow-none" title="e.g. 1 roll = 500 sheets → factor = 500" />
        </div>
      </div>

      <div className="sm:col-span-3 grid grid-cols-1 sm:grid-cols-2 gap-4 mt-2">
        <div>
          <label htmlFor="new-product-serial-no" className="block text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1.5">Serial Numbers <span className="text-muted-foreground font-normal normal-case tracking-normal">(optional · comma-separated for batch)</span></label>
          <input id="new-product-serial-no" type="text" placeholder="e.g. SN-001, SN-002, SN-003" value={newProductData.serialNo || ''} onChange={(e) => setNewProductData(prev => ({...prev, serialNo: e.target.value}))} className="input-field font-mono text-sm shadow-none" title="Optional. Enter serials separated by commas for batch registration." />
          {newProductData.serialNo && newProductData.serialNo.trim() && (() => { const cnt = newProductData.serialNo.split(',').map(s => s.trim()).filter(Boolean).length; return <p className="text-xs text-muted-foreground mt-1.5 font-medium">{cnt} serial{cnt === 1 ? '' : 's'} will be registered with this product.</p>; })()}
        </div>
        <div>
          <label htmlFor="new-product-expiry-date" className="block text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1.5">Expiry Date <span className="text-muted-foreground font-normal normal-case tracking-normal">(batch · optional)</span></label>
          <DateInput id="new-product-expiry-date" min={todayISO()} value={newProductData.expiryDate || ''} onChange={(iso) => setNewProductData(prev => ({...prev, expiryDate: iso}))} className="text-sm shadow-none" title="Batch expiry date — critical for pharma/food packaging (FIFO/FEFO stock issuance)" />
          {newProductData.expiryDate && <p className="text-xs text-muted-foreground mt-1.5 font-medium">Expires {formatDate(newProductData.expiryDate)}.</p>}
        </div>
      </div>
    </div>
    <div className="flex items-center justify-end gap-2 pt-4 border-t border-border">
      <button type="button" onClick={closeAddProductModal} className="btn-secondary text-sm px-4 py-2 shadow-sm">Cancel</button>
      <button type="button" onClick={() => persistNewProduct(true)} disabled={!newProductData.description.trim()} className={cn('btn-secondary text-sm px-4 py-2 shadow-sm flex items-center', !newProductData.description.trim() && 'opacity-50 cursor-not-allowed')}><Icons.Clone size={14} className="mr-2" /> Save & Add Another</button>
      <button type="button" id="add-prod-btn" onClick={() => persistNewProduct(false)} disabled={!newProductData.description.trim()} className={cn('btn-primary text-sm px-5 py-2 shadow-sm flex items-center', !newProductData.description.trim() && 'opacity-50 cursor-not-allowed')}><Icons.Plus size={14} className="mr-2" /> Save Product</button>
    </div>
  </div>
</Modal>
</div>
);
}

export default React.memo(ProductsPanel);
