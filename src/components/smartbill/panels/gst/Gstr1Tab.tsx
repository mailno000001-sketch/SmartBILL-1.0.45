'use client';
import { useMemo } from 'react';
import { Icons } from '@/components/Common';
import { safeNum, formatDate, csvCell, downloadCsv, downloadJson, getCachedTotals, buildGstr1Json, buildNilReturnJson, todayISO, isFreightTaxableInvoice } from '@/utils';
import type { Invoice, Company } from '@/types';
import type { GstSummary, GstFilter, ShowToast } from './gstReportsTypes';
import { HsnSummaryPreview } from './HsnSummaryPreview';
import { isInvoiceInGstPeriod } from './gstReportsHelpers';

interface Gstr1TabProps {
  summary: GstSummary;
  gstFilter: GstFilter;
  activeCompany: Company;
  showToast: ShowToast;
}

export default function Gstr1Tab(props: Gstr1TabProps) {
  const { gstFilter, activeCompany, showToast } = props;

  const salesInvoices = useMemo(() => (activeCompany?.ledger || []).filter((inv: Invoice) => {
    const t = inv.transactionType || 'sale';
    if (t !== 'sale' && t !== 'credit_note' && t !== 'debit_note') return false;
    return isInvoiceInGstPeriod(inv.date, gstFilter);
  }), [activeCompany, gstFilter]);

  return (
    <>

      <div className="bg-card p-6 rounded-2xl border border-border shadow-sm">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-bold text-foreground flex items-center tracking-tight"><Icons.FileText size={18} className="mr-2 text-primary" /> GSTR-1 Export</h3>
        </div>
        <p className="text-xs text-muted-foreground font-medium mb-4">Export outward supplies (sales + credit notes) in GSTR-1 format for the GST portal.</p>

        <div className="flex flex-row gap-2">

          <button type="button" onClick={() => {
            const mo = gstFilter.month || '';
            if (!mo) return showToast('Pick a Month first to export GSTR-1 JSON (GSTR-1 is a monthly return).', 'error');
            const [yr, mo2] = mo.split('-');
            if (!salesInvoices.length) return showToast('No sales invoices for the selected period.', 'error');
            try {
              const payload = buildGstr1Json(salesInvoices, activeCompany.gstNo || '', { year: yr, month: mo2 });
              downloadJson(`GSTR-1_${activeCompany.gstNo || 'UNKNOWN'}_${yr}-${mo2}.json`, payload);
              showToast(`GSTR-1 JSON exported: ${salesInvoices.length} invoices.`);
            } catch (err) { console.error('buildGstr1Json failed:', err); showToast('Failed to build GSTR-1 JSON.', 'error'); }
          }} disabled={salesInvoices.length === 0} className="btn-primary text-sm py-2 px-4 flex-1 disabled:opacity-50 disabled:cursor-not-allowed"><Icons.FileCode size={16} className="mr-2" /> Export GSTR-1 JSON</button>
          <button type="button" onClick={() => {
            if (!salesInvoices.length) return showToast('No sales invoices for the selected period.', 'error');
            const rows = [['GSTIN/UIN of Recipient', 'Invoice Number', 'Invoice Date', 'Invoice Value', 'Rate (%)', 'Taxable Value', 'CGST', 'SGST', 'IGST', 'Cess', 'Invoice Type']];
            salesInvoices.forEach(inv => {
              const t = inv._totals || getCachedTotals(inv);
              const invType = inv.transactionType === 'credit_note' ? 'CR' : (inv.transactionType === 'debit_note' ? 'DB' : 'R');
              const invSub = safeNum(t.subTotal);
              const invDisc = safeNum(t.discountAmount);
              const factor = invSub !== 0 ? Math.max(0, Math.min(1, (invSub - invDisc) / invSub)) : 1;
              const invPacking = safeNum(t.packingCharges);
              const invFreight = isFreightTaxableInvoice(inv) ? safeNum(t.insurance) : 0;
              const packingPerItem = invSub !== 0 ? (invPacking + invFreight) / invSub : 0;
              const rateGroups: Record<string, { rate: number; taxable: number; cgst: number; sgst: number; igst: number; cess: number }> = (inv.items || []).reduce((acc, item) => {
                const rate = (safeNum(item.cgst) + safeNum(item.sgst)) || safeNum(item.igst) || 0;
                const key = String(rate);
                const itemValue = safeNum(item.manualTotal) !== 0 ? safeNum(item.manualTotal) : safeNum(item.quantity) * safeNum(item.price);
                const itemTaxable = itemValue * factor + (packingPerItem * itemValue);
                if (!acc[key]) acc[key] = { rate, taxable: 0, cgst: 0, sgst: 0, igst: 0, cess: 0 };
                acc[key].taxable += itemTaxable;
                acc[key].cgst += itemTaxable * safeNum(item.cgst) / 100;
                acc[key].sgst += itemTaxable * safeNum(item.sgst) / 100;
                acc[key].igst += itemTaxable * safeNum(item.igst) / 100;
                acc[key].cess += itemTaxable * safeNum(item.cessRate) / 100;
                return acc;
              }, {} as Record<string, { rate: number; taxable: number; cgst: number; sgst: number; igst: number; cess: number }>);
              const groups = Object.values(rateGroups);
              if (groups.length === 0) {
                rows.push([inv.buyerGst || '', inv.invoiceNumber || '', formatDate(inv.date), t.grandTotal.toFixed(2), '0', t.taxableAmount.toFixed(2), t.totalCgst.toFixed(2), t.totalSgst.toFixed(2), t.totalIgst.toFixed(2), (t.totalCess || 0).toFixed(2), invType]);
              } else {
                groups.forEach(g => {
                  rows.push([inv.buyerGst || '', inv.invoiceNumber || '', formatDate(inv.date), t.grandTotal.toFixed(2), String(g.rate), g.taxable.toFixed(2), g.cgst.toFixed(2), g.sgst.toFixed(2), g.igst.toFixed(2), g.cess.toFixed(2), invType]);
                });
              }
            });
            const csvRows = rows.map(r => r.map(c => csvCell(c)).join(','));
            downloadCsv(`GSTR-1_${gstFilter.year || 'all'}_${todayISO()}.csv`, csvRows);
            showToast(`GSTR-1 exported: ${salesInvoices.length} invoices.`);
          }} disabled={salesInvoices.length === 0} className="btn-primary text-sm py-2 px-4 flex-1 disabled:opacity-50 disabled:cursor-not-allowed"><Icons.FileCsv size={16} className="mr-2" /> Download GSTR-1 CSV</button>

          <button type="button" onClick={() => {
            const mo = gstFilter.month || '';
            if (!mo) return showToast('Pick a Month first to file a Nil Return.', 'error');
            const [yr, mo2] = mo.split('-');
            try {
              const payload = buildNilReturnJson(activeCompany.gstNo || '', { year: yr, month: mo2 });
              downloadJson(`GSTR-1_NIL_${activeCompany.gstNo || 'UNKNOWN'}_${yr}-${mo2}.json`, payload);
              showToast(`Nil Return JSON exported for ${yr}-${mo2}.`);
            } catch (err) { console.error('buildNilReturnJson failed:', err); showToast('Failed to build Nil Return JSON.', 'error'); }
          }} className="btn-secondary text-sm py-2 px-4 flex-1"><Icons.FileCode size={16} className="mr-2" /> Nil Return JSON</button>
        </div>
        <div className="mt-3 p-3 bg-primary/10 rounded-lg border border-primary/20 flex items-start gap-2">
          <i className="fa-solid fa-circle-info text-primary text-sm mt-0.5" aria-hidden="true"></i>
          <p className="text-xs text-primary font-medium leading-5">Contains B2B invoice-wise details (GSTIN, invoice no., date, value, taxable, CGST/SGST/IGST) for sales + credit notes. Upload this to the GST portal under GSTR-1 → B2B Invoices. <strong>Effective May 2025:</strong> the HSN summary (Table 12) is now reported separately for B2B and B2C supplies — the exported JSON includes <code className="font-mono">hsnB2b</code> and <code className="font-mono">hsnB2c</code> arrays alongside the legacy combined <code className="font-mono">hsn</code> array.</p>
        </div>

        <HsnSummaryPreview activeCompany={activeCompany} gstFilter={gstFilter} />
      </div>
    </>
  );
}
