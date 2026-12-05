'use client';
import { useState, useMemo } from 'react';
import { safeNum, calculateRefund, formatCurrency, getCachedTotals, round2 } from '@/utils';
import type { Invoice } from '@/types';
import type { ShowToast } from './gstReportsTypes';
import type { GstFilter } from './gstReportsTypes';
import { isInvoiceInGstPeriod } from './gstReportsHelpers';
import ThemedSelect from '@/components/Common/ThemedSelect';

interface RefundTabProps {
  showToast: ShowToast;
  gstPurchaseLedger?: Invoice[];
  gstSalesLedger?: Invoice[];
  gstFilter?: GstFilter;
}

const NO_PERIOD_FILTER: Pick<GstFilter, 'year' | 'quarter' | 'month'> = { year: '', quarter: '', month: '' };

interface TaxHeads { cgst: number; sgst: number; igst: number; cess: number; total: number }
const parseHeads = (h: { cgst: string; sgst: string; igst: string; cess: string }): TaxHeads => {
  const cgst = safeNum(h.cgst), sgst = safeNum(h.sgst), igst = safeNum(h.igst), cess = safeNum(h.cess);
  return { cgst, sgst, igst, cess, total: cgst + sgst + igst + cess };
};

export default function RefundTab(props: RefundTabProps) {
  const { showToast, gstPurchaseLedger, gstSalesLedger, gstFilter } = props;

  const [netItc, setNetItc] = useState('');
  const [invTurnover, setInvTurnover] = useState('');
  const [totTurnover, setTotTurnover] = useState('');
  const [taxPaid, setTaxPaid] = useState('');
  const [invertedResult, setInvertedResult] = useState<number | null>(null);

  const [exportType, setExportType] = useState<'export_lut' | 'export_igst'>('export_lut');
  const [exportAmount, setExportAmount] = useState('');
  const [exportTurnover, setExportTurnover] = useState('');
  const [exportTotal, setExportTotal] = useState('');
  const [exportResult, setExportResult] = useState<number | null>(null);

  const [manualItcHeads, setManualItcHeads] = useState({ cgst: '', sgst: '', igst: '', cess: '' });
  const [manualOutputHeads, setManualOutputHeads] = useState({ cgst: '', sgst: '', igst: '', cess: '' });

  const itcHeads = useMemo<TaxHeads>(() => {
    let cgst = 0, sgst = 0, igst = 0, cess = 0;
    (gstPurchaseLedger || []).forEach(inv => {
      if (!isInvoiceInGstPeriod(inv.date, gstFilter || NO_PERIOD_FILTER)) return;
      const t = inv._totals || getCachedTotals(inv);
      const sign = (inv.transactionType || 'purchase') === 'purchase_debit_note' ? -1 : 1;
      cgst += Math.abs(safeNum(t.totalCgst)) * sign;
      sgst += Math.abs(safeNum(t.totalSgst)) * sign;
      igst += Math.abs(safeNum(t.totalIgst)) * sign;
      cess += Math.abs(safeNum(t.totalCess)) * sign;
    });
    return { cgst, sgst, igst, cess, total: cgst + sgst + igst + cess };
  }, [gstPurchaseLedger, gstFilter]);
  const outputHeads = useMemo<TaxHeads>(() => {
    let cgst = 0, sgst = 0, igst = 0, cess = 0;
    (gstSalesLedger || []).forEach(inv => {
      if (!isInvoiceInGstPeriod(inv.date, gstFilter || NO_PERIOD_FILTER)) return;
      const t = inv._totals || getCachedTotals(inv);
      const tType = inv.transactionType || 'sale';
      const headsSign = tType === 'credit_note' ? -1 : 1;
      const qtySign = tType === 'credit_note' && (t.taxableAmount || 0) > 0 ? -1 : 1;
      const sign = headsSign === -1 ? qtySign : 1;
      cgst += Math.abs(safeNum(t.totalCgst)) * sign;
      sgst += Math.abs(safeNum(t.totalSgst)) * sign;
      igst += Math.abs(safeNum(t.totalIgst)) * sign;
      cess += Math.abs(safeNum(t.totalCess)) * sign;
    });
    return { cgst, sgst, igst, cess, total: cgst + sgst + igst + cess };
  }, [gstSalesLedger, gstFilter]);

  const manualItcTotals = useMemo(() => parseHeads(manualItcHeads), [manualItcHeads]);
  const manualOutputTotals = useMemo(() => parseHeads(manualOutputHeads), [manualOutputHeads]);
  const effectiveItcHeads: TaxHeads = itcHeads.total > 0 ? itcHeads : manualItcTotals;
  const effectiveOutputHeads: TaxHeads = outputHeads.total > 0 ? outputHeads : manualOutputTotals;

  const splitTotalAcrossHeads = (total: number, heads: TaxHeads): { cgst: number; sgst: number; igst: number; cess: number } | null => {
    if (heads.total > 0) {
      if (total === 0) {
        return { cgst: round2(heads.cgst), sgst: round2(heads.sgst), igst: round2(heads.igst), cess: round2(heads.cess) };
      }
      const ratio = total / heads.total;
      return {
        cgst: round2(heads.cgst * ratio),
        sgst: round2(heads.sgst * ratio),
        igst: round2(heads.igst * ratio),
        cess: round2(heads.cess * ratio),
      };
    }
    return null;
  };

  const calcInverted = () => {
    const ni = safeNum(netItc);
    const inv = safeNum(invTurnover);
    const tot = safeNum(totTurnover);
    const tp = safeNum(taxPaid);
    const itcSplit = splitTotalAcrossHeads(ni, effectiveItcHeads);
    const outputSplit = splitTotalAcrossHeads(tp, effectiveOutputHeads);
    if (!itcSplit || !outputSplit) {
      setInvertedResult(null);
      showToast('Cannot compute the head split — no purchase/sales ledger data for the selected period and no manual head figures entered. Fill the manual head-split grid below (from your electronic credit ledger), then calculate.', 'error');
      return;
    }
    const result = calculateRefund('inverted', { netItc: itcSplit, outputTax: outputSplit, invertedTurnover: inv, totalTurnover: tot });
    const amt = result.refundAmount || 0;
    setInvertedResult(amt);
    showToast(`Refund amount: ₹${amt.toLocaleString('en-IN')} (Rule 89(5))`, 'success');
  };

  const calcExport = () => {
    const amt = safeNum(exportAmount);
    const expT = safeNum(exportTurnover);
    const totT = safeNum(exportTotal);
    if (exportType === 'export_lut') {
      const split = splitTotalAcrossHeads(amt, effectiveItcHeads);
      if (!split) {
        setExportResult(null);
        showToast('Cannot compute the LUT head split — no purchase data for the selected period and no manual ITC head figures entered. Fill the manual head-split grid on the Inverted Duty card (or switch to the IGST path, which takes the single figure directly), then calculate.', 'error');
        return;
      }
      const result = calculateRefund('export_lut', { netItc: split, exportValue: expT, totalTurnover: totT });
      const a = result.refundAmount || 0;
      setExportResult(a);
      showToast(`Refund amount: ₹${a.toLocaleString('en-IN')}`, 'success');
      return;
    }
    const result = calculateRefund('export_igst', { igstPaidOnExport: amt });
    const a = result.refundAmount || 0;
    setExportResult(a);
    showToast(`Refund amount: ₹${a.toLocaleString('en-IN')}`, 'success');
  };

  return (
    <div className="space-y-4 animate-fade-in">
      <h3 className="section-title"><i className="fa-solid fa-money-bill-wave mr-2 text-primary" aria-hidden="true"></i>Refund Application (RFD-01)</h3>
      <p className="text-muted-foreground text-sm font-medium">Claim refunds for inverted duty structure (Rule 89(5)), export under LUT (Rule 89(4)), export with IGST, or excess accumulated credit. Legal basis: Section 54 CGST Act + Rule 89 CGST Rules.</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="card p-6 space-y-3">
          <h4 className="text-sm font-bold text-muted-foreground uppercase tracking-wider">Inverted Duty Refund (Rule 89(5))</h4>
          <p className="text-xs text-muted-foreground">For packaging mfr where input tax rate &gt; output tax rate (e.g. 18% film input vs 5% carton output).</p>
          <div className="space-y-2">
            <label className="block text-xs font-bold text-muted-foreground uppercase tracking-wider" htmlFor="refund-net-itc">Net ITC on inputs (CGST+SGST+IGST+CESS)</label>
            <input type="number" id="refund-net-itc" placeholder="e.g. 100000" value={netItc} onChange={(e) => setNetItc(e.target.value)} className="input-field font-mono" />
            <label className="block text-xs font-bold text-muted-foreground uppercase tracking-wider" htmlFor="refund-inverted-turnover">Inverted-rated Turnover</label>
            <input type="number" id="refund-inverted-turnover" placeholder="e.g. 500000" value={invTurnover} onChange={(e) => setInvTurnover(e.target.value)} className="input-field font-mono" />
            <label className="block text-xs font-bold text-muted-foreground uppercase tracking-wider" htmlFor="refund-total-turnover">Total Turnover</label>
            <input type="number" id="refund-total-turnover" placeholder="e.g. 1000000" value={totTurnover} onChange={(e) => setTotTurnover(e.target.value)} className="input-field font-mono" />
            <label className="block text-xs font-bold text-muted-foreground uppercase tracking-wider" htmlFor="refund-tax-paid">Tax Paid on Inverted Supply</label>
            <input type="number" id="refund-tax-paid" placeholder="e.g. 25000" value={taxPaid} onChange={(e) => setTaxPaid(e.target.value)} className="input-field font-mono" />

            {itcHeads.total > 0 && (
              <p className="text-xs text-primary font-bold leading-4" aria-label="Detected input ITC heads for the selected period">Detected ITC ({gstFilter?.year ? `period ${gstFilter.year}${gstFilter.month ? ` · ${gstFilter.month}` : ''}` : 'all records'}): CGST {formatCurrency(itcHeads.cgst)} · SGST {formatCurrency(itcHeads.sgst)} · IGST {formatCurrency(itcHeads.igst)}{itcHeads.cess > 0 ? ` · Cess ${formatCurrency(itcHeads.cess)}` : ''} — leave Net ITC empty to use these exact figures.</p>
            )}

            {itcHeads.total <= 0 && (
              <div className="p-3 bg-[var(--sb-warning-soft)] rounded-lg border border-[color-mix(in_oklch,var(--sb-warning)_30%,transparent)]" role="alert">
                <div className="flex items-start gap-2">
                  <i className="fa-solid fa-triangle-exclamation text-[var(--sb-warning-ink)] text-sm mt-0.5" aria-hidden="true"></i>
                  <p className="text-xs text-[var(--sb-warning-ink)] font-bold leading-4">No purchase data for the selected period — the head split cannot be auto-detected and the blind 50/50 fallback has been removed (Rule 89 compliance). Enter the CGST/SGST/IGST/Cess heads manually in the grid below (read them off your electronic credit ledger / GSTR-2B); the calculation refuses to run without a head basis.</p>
                </div>
              </div>
            )}
            {itcHeads.total <= 0 && (
              <div className="grid grid-cols-2 gap-2" role="group" aria-label="Manual ITC head split (required when no purchase data is available)">
                {([['cgst', 'Manual Input CGST', 'refund-manual-itc-cgst'], ['sgst', 'Manual Input SGST', 'refund-manual-itc-sgst'], ['igst', 'Manual Input IGST', 'refund-manual-itc-igst'], ['cess', 'Manual Input Cess', 'refund-manual-itc-cess']] as const).map(([head, label, id]) => (
                  <div key={head}>
                    <label className="block text-xs font-bold text-muted-foreground uppercase tracking-wider" htmlFor={id}>{label}</label>
                    <input type="number" id={id} placeholder="0" value={manualItcHeads[head]} onChange={(e) => setManualItcHeads(prev => ({ ...prev, [head]: e.target.value }))} className="input-field font-mono" />
                  </div>
                ))}
              </div>
            )}
            {outputHeads.total <= 0 && (
              <div className="grid grid-cols-2 gap-2" role="group" aria-label="Manual output-tax head split (required when no sales data is available)">
                {([['cgst', 'Manual Output CGST', 'refund-manual-out-cgst'], ['sgst', 'Manual Output SGST', 'refund-manual-out-sgst'], ['igst', 'Manual Output IGST', 'refund-manual-out-igst'], ['cess', 'Manual Output Cess', 'refund-manual-out-cess']] as const).map(([head, label, id]) => (
                  <div key={head}>
                    <label className="block text-xs font-bold text-muted-foreground uppercase tracking-wider" htmlFor={id}>{label}</label>
                    <input type="number" id={id} placeholder="0" value={manualOutputHeads[head]} onChange={(e) => setManualOutputHeads(prev => ({ ...prev, [head]: e.target.value }))} className="input-field font-mono" />
                  </div>
                ))}
              </div>
            )}
            <p className="text-xs text-muted-foreground font-medium leading-4">Per-head figures come from your purchase register's exact CGST/SGST/IGST/Cess for the selected period; a typed total is split in the same proportions. {itcHeads.total > 0 ? '' : 'No purchase data detected — enter the head figures manually in the grid above (the blind 50/50 split no longer applies). '}The refund total is always the entered (or detected) amount; verify against your electronic credit ledger before filing RFD-01.</p>
            <button type="button" onClick={calcInverted} className="btn-primary text-sm py-2 px-4 w-full"><i className="fa-solid fa-calculator mr-2" aria-hidden="true"></i>Calculate Refund</button>
            {invertedResult !== null && (
              <div className="mt-2 p-3 bg-primary/10 border border-primary/20 rounded-lg text-sm">
                <div className="text-xs font-bold text-primary uppercase tracking-wider">Refund Amount (Rule 89(5))</div>
                <div className="text-lg font-bold text-primary font-mono">{formatCurrency(invertedResult)}</div>
              </div>
            )}
          </div>
        </div>
        <div className="card p-6 space-y-3">
          <h4 className="text-sm font-bold text-muted-foreground uppercase tracking-wider">Export Refund (LUT / IGST)</h4>
          <p className="text-xs text-muted-foreground">Export under LUT → accumulated ITC refund. Export with IGST → full IGST refund.</p>
          <div className="space-y-2">
            <label className="block text-xs font-bold text-muted-foreground uppercase tracking-wider" htmlFor="refund-export-type">Export Type</label>
            <ThemedSelect id="refund-export-type" value={exportType} onChange={(e) => setExportType(e.target.value as 'export_lut' | 'export_igst')} className="input-field cursor-pointer"><option value="export_lut">Export under LUT (ITC refund)</option><option value="export_igst">Export with IGST (IGST refund)</option></ThemedSelect>
            <label className="block text-xs font-bold text-muted-foreground uppercase tracking-wider" htmlFor="refund-export-amount">Net ITC (for LUT) / IGST Paid (for IGST)</label>
            <input type="number" id="refund-export-amount" placeholder="e.g. 50000" value={exportAmount} onChange={(e) => setExportAmount(e.target.value)} className="input-field font-mono" />
            <label className="block text-xs font-bold text-muted-foreground uppercase tracking-wider" htmlFor="refund-export-turnover">Export Turnover (for LUT)</label>
            <input type="number" id="refund-export-turnover" placeholder="e.g. 200000" value={exportTurnover} onChange={(e) => setExportTurnover(e.target.value)} className="input-field font-mono" />
            <label className="block text-xs font-bold text-muted-foreground uppercase tracking-wider" htmlFor="refund-export-total">Total Turnover (for LUT)</label>
            <input type="number" id="refund-export-total" placeholder="e.g. 1000000" value={exportTotal} onChange={(e) => setExportTotal(e.target.value)} className="input-field font-mono" />

            <p className="text-xs text-muted-foreground font-medium leading-4">LUT path: the per-head split uses the detected exact ITC heads (or their proportions for a typed total){itcHeads.total > 0 ? '' : ' — no purchase data detected, so the manual ITC head figures on the Inverted Duty card are used (fill them there; the LUT calculation refuses without a head basis)'}. The refund total is unaffected.</p>
            <button type="button" onClick={calcExport} className="btn-primary text-sm py-2 px-4 w-full"><i className="fa-solid fa-calculator mr-2" aria-hidden="true"></i>Calculate Export Refund</button>
            {exportResult !== null && (
              <div className="mt-2 p-3 bg-primary/10 border border-primary/20 rounded-lg text-sm">
                <div className="text-xs font-bold text-primary uppercase tracking-wider">Refund Amount</div>
                <div className="text-lg font-bold text-primary font-mono">{formatCurrency(exportResult)}</div>
              </div>
            )}
          </div>
        </div>
      </div>
      <div className="mt-3 p-3 bg-[var(--sb-warning-soft)] rounded-lg border border-[color-mix(in_oklch,var(--sb-warning)_30%,transparent)] flex items-start gap-2">
        <i className="fa-solid fa-circle-info text-[var(--sb-warning-ink)] text-sm mt-0.5" aria-hidden="true"></i>
        <p className="text-xs text-[var(--sb-warning-ink)] font-medium leading-5">RFD-01 must be filed on the GST portal within 2 years from the relevant date. For inverted duty (Rule 89(5)), refund is restricted to the extent of tax paid on inputs (not input services); Net ITC counts INPUTS only. Packaging manufacturers with 18% plastic inputs + 5% paper outputs qualify for inverted duty refund under Rule 89(5).</p>
      </div>
    </div>
  );
}
