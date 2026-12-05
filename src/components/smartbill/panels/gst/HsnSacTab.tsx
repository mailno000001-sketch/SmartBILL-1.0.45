'use client';
import { useMemo, useRef } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Icons, EmptyTableState } from '@/components/Common';
import { safeNum, round2, formatCurrency, getCachedTotals, isFreightTaxableInvoice } from '@/utils';
import type { Invoice, InvoiceItem } from '@/types';
import type { GstFilter } from './gstReportsTypes';
import { isInvoiceInGstPeriod } from './gstReportsHelpers';

interface HsnSacTabProps {
  ledger: Invoice[];
  gstFilter: GstFilter;
}

export default function HsnSacTab(props: HsnSacTabProps) {
  const { ledger, gstFilter } = props;

  const hsnArr = useMemo(() => {
    const hsnMap: Record<string, { hsn: string; uqc: string; qty: number; taxable: number; cgst: number; sgst: number; igst: number; cess: number }> = {};
    ledger.forEach(inv => {
      const t = inv.transactionType || 'sale';
      if (t !== 'sale' && t !== 'credit_note' && t !== 'debit_note') return;
      const sign = t === 'credit_note' ? -1 : 1;
      if (!isInvoiceInGstPeriod(inv.date, gstFilter)) return;
      const totals = inv._totals || getCachedTotals(inv);
      const invSub = safeNum(totals.subTotal);
      const invDisc = safeNum(totals.discountAmount);
      const factor = invSub !== 0 ? Math.max(0, Math.min(1, (invSub - invDisc) / invSub)) : 1;
      const invPacking = safeNum(totals.packingCharges);
      const invFreight = isFreightTaxableInvoice(inv) ? safeNum(totals.insurance) : 0;
      const packingPerItem = invSub !== 0 ? (invPacking + invFreight) / invSub : 0;
      (inv.items || []).forEach((item: InvoiceItem) => {
        const hsn = item.hsn || 'N/A';
        const uqc = (item.unit && String(item.unit).trim()) ? String(item.unit).trim() : 'OTH';
        const key = `${hsn}__${uqc}`;
        if (!hsnMap[key]) hsnMap[key] = { hsn, uqc, qty: 0, taxable: 0, cgst: 0, sgst: 0, igst: 0, cess: 0 };
        const itemValue = safeNum(item.manualTotal) !== 0 ? safeNum(item.manualTotal) : safeNum(item.quantity) * safeNum(item.price);
        const itemTaxable = itemValue * factor + (packingPerItem * itemValue);
        hsnMap[key].qty += safeNum(item.quantity) * sign;
        hsnMap[key].taxable += itemTaxable * sign;
        hsnMap[key].cgst += itemTaxable * safeNum(item.cgst) / 100 * sign;
        hsnMap[key].sgst += itemTaxable * safeNum(item.sgst) / 100 * sign;
        hsnMap[key].igst += itemTaxable * safeNum(item.igst) / 100 * sign;
        hsnMap[key].cess += itemTaxable * safeNum(item.cessRate) / 100 * sign;
      });
    });
    const arr = Object.values(hsnMap).sort((a,b) => a.hsn.localeCompare(b.hsn) || a.uqc.localeCompare(b.uqc));
    arr.forEach(r => { r.taxable = round2(r.taxable); r.cgst = round2(r.cgst); r.sgst = round2(r.sgst); r.igst = round2(r.igst); r.cess = round2(r.cess); });
    return arr;
  }, [ledger, gstFilter]);

  const hsnScrollRef = useRef<HTMLDivElement>(null);

  // eslint-disable-next-line react-hooks/incompatible-library -- advisory only: no React Compiler in this build
  const hsnVirtualizer = useVirtualizer({
    count: hsnArr.length,
    getScrollElement: () => hsnScrollRef.current,
    estimateSize: () => 36,
    overscan: 5,
    measureElement: (el) => el.getBoundingClientRect().height,
  });

  return (
    <>

      <div className="bg-card p-6 rounded-2xl border border-border shadow-sm">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-bold text-foreground flex items-center tracking-tight"><Icons.Tag size={18} className="mr-2 text-destructive" /> HSN/SAC Summary</h3>
        </div>

        <div ref={hsnScrollRef} className="overflow-auto scrollbar-thin max-h-96 -mx-2">

            <table className="sb-col-rules w-full text-left text-xs" aria-label="GstReports register">
              <thead><tr className="border-b border-border bg-card sticky top-0 z-[var(--z-sticky)]">
                <th scope="col" className="px-2 py-2 font-semibold text-muted-foreground uppercase tracking-wider">HSN/SAC</th>
                <th scope="col" className="px-2 py-2 font-semibold text-muted-foreground text-center uppercase tracking-wider">UQC</th>
                <th scope="col" className="px-2 py-2 font-semibold text-muted-foreground text-right uppercase tracking-wider">Qty</th>
                <th scope="col" className="px-2 py-2 font-semibold text-muted-foreground text-right uppercase tracking-wider">Taxable</th>
                <th scope="col" className="px-2 py-2 font-semibold text-muted-foreground text-right uppercase tracking-wider">CGST</th>
                <th scope="col" className="px-2 py-2 font-semibold text-muted-foreground text-right uppercase tracking-wider">SGST</th>
                <th scope="col" className="px-2 py-2 font-semibold text-muted-foreground text-right uppercase tracking-wider">IGST</th>
                <th scope="col" className="px-2 py-2 font-semibold text-muted-foreground text-right uppercase tracking-wider">Cess</th>
              </tr></thead>
              <tbody>
                {hsnArr.length === 0 ? (
                  <EmptyTableState cols={8}><div className="py-2 text-center text-muted-foreground text-sm font-medium">No HSN data for this period.</div></EmptyTableState>
                ) : (<>
                {hsnVirtualizer.getVirtualItems()[0]?.start > 0 && (
                  <tr aria-hidden="true" style={{ background: 'transparent', height: hsnVirtualizer.getVirtualItems()[0].start }}><td colSpan={8} style={{ height: hsnVirtualizer.getVirtualItems()[0].start, padding: 0, border: 0, background: 'transparent' }} /></tr>
                )}
                  {hsnVirtualizer.getVirtualItems().map((virtualRow) => {
                    const r = hsnArr[virtualRow.index];
                    return (
                      <tr key={`${r.hsn}-${r.uqc}`} data-index={virtualRow.index} ref={hsnVirtualizer.measureElement} className="border-b border-border">
                        <td className="px-2 py-2 font-mono font-bold text-muted-foreground">{r.hsn}</td>
                        <td className="px-2 py-2 text-center text-muted-foreground font-mono">{r.uqc}</td>
                        <td className="px-2 py-2 text-right text-muted-foreground tabular-nums">{r.qty}</td>
                        <td className="px-2 py-2 text-right text-muted-foreground font-medium tabular-nums">{formatCurrency(r.taxable)}</td>
                        <td className="px-2 py-2 text-right text-muted-foreground tabular-nums">{formatCurrency(r.cgst)}</td>
                        <td className="px-2 py-2 text-right text-muted-foreground tabular-nums">{formatCurrency(r.sgst)}</td>
                        <td className="px-2 py-2 text-right text-muted-foreground tabular-nums">{formatCurrency(r.igst)}</td>
                        <td className="px-2 py-2 text-right text-muted-foreground tabular-nums">{formatCurrency(r.cess)}</td>
                      </tr>
                    );
                  })}
                  {(() => { const vi = hsnVirtualizer.getVirtualItems(); const pad = vi.length ? hsnVirtualizer.getTotalSize() - vi[vi.length - 1].end : 0; return pad > 0 ? (<tr aria-hidden="true" style={{ background: 'transparent', height: pad }}><td colSpan={8} style={{ height: pad, padding: 0, border: 0, background: 'transparent' }} /></tr>) : null; })()}
                </>)}
              </tbody>
            </table>
        </div>
      </div>
    </>
  );
}
