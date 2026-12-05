'use client';
import { useMemo } from 'react';
import { safeNum, round2, formatCurrency, getCachedTotals, buildGstr1Json, calculateGstr3b } from '@/utils';
import type { Invoice, InvoiceTotals } from '@/types';
import type { GstFilter } from './gstReportsTypes';
import { isInvoiceInGstPeriod } from './gstReportsHelpers';

interface ReconciliationTabProps {
  gstSalesLedger: Invoice[];
  gstPurchaseLedger?: Invoice[];
  gstFilter?: GstFilter;
  gstin?: string;
}

const NO_PERIOD_FILTER: Pick<GstFilter, 'year' | 'quarter' | 'month'> = { year: '', quarter: '', month: '' };

export default function ReconciliationTab(props: ReconciliationTabProps) {
  const { gstSalesLedger, gstPurchaseLedger, gstFilter, gstin } = props;

  const periodFilter = useMemo(() => gstFilter || NO_PERIOD_FILTER, [gstFilter]);

  const books = useMemo(() => {
    const sales = gstSalesLedger || [];
    const reduce = (pick: (_t: InvoiceTotals) => number) =>
      sales.reduce((s, inv) => {
        const t = inv._totals || getCachedTotals(inv);
        const tt = inv.transactionType || 'sale';
        if (tt !== 'sale' && tt !== 'credit_note' && tt !== 'debit_note') return s;
        if (!isInvoiceInGstPeriod(inv.date, periodFilter)) return s;
        return s + safeNum(pick(t)) * (tt === 'credit_note' ? -1 : 1);
      }, 0);
    const taxable = reduce(t => t.taxableAmount);
    const cgst = reduce(t => t.totalCgst);
    const sgst = reduce(t => t.totalSgst);
    const igst = reduce(t => t.totalIgst);
    return {
      taxable,
      cgst,
      sgst,
      igst,
      grand: taxable + cgst + sgst + igst,
    };
  }, [gstSalesLedger, periodFilter]);

  const periodMonth = (gstFilter?.month || '').split('-')[1] || '';
  const periodYear = (gstFilter?.month || '').split('-')[0] || '';
  const hasMonthlyPeriod = !!(periodYear && periodMonth);

  const gstr1 = useMemo(() => {
    const sales = gstSalesLedger || [];
    if (hasMonthlyPeriod && gstin) {
      try {
        const j = buildGstr1Json(sales, gstin, { year: periodYear, month: periodMonth });
        type Row = Record<string, unknown>;
        const flatSum = (rows: Row[], field: string) =>
          rows.reduce((s, r) => s + safeNum(r[field] as number), 0);
        const b2bSum = (field: string) =>
          (j.b2b as Row[]).reduce((s, row) => {
            const invs = (row.inv as Row[]) || [];
            return s + invs.reduce((is, inv) => is + safeNum(inv[field] as number), 0);
          }, 0);
        const taxable =
          b2bSum('txval') +
          flatSum(j.b2cl as Row[], 'txval') +
          flatSum(j.b2cs as Row[], 'txval') +
          flatSum(j.cdnr as Row[], 'txval') +
          flatSum(j.cdnur as Row[], 'txval') +
          flatSum(j.exp as Row[], 'txval') +
          safeNum(j.nil?.inv?.unreg) +
          safeNum(j.nil?.inv?.reg);
        const cgst =
          b2bSum('camt') +
          flatSum(j.b2cl as Row[], 'camt') +
          flatSum(j.b2cs as Row[], 'camt') +
          flatSum(j.cdnr as Row[], 'camt') +
          flatSum(j.cdnur as Row[], 'camt') +
          flatSum(j.exp as Row[], 'camt');
        const sgst =
          b2bSum('samt') +
          flatSum(j.b2cl as Row[], 'samt') +
          flatSum(j.b2cs as Row[], 'samt') +
          flatSum(j.cdnr as Row[], 'samt') +
          flatSum(j.cdnur as Row[], 'samt') +
          flatSum(j.exp as Row[], 'samt');
        const igst =
          b2bSum('iamt') +
          flatSum(j.b2cl as Row[], 'iamt') +
          flatSum(j.b2cs as Row[], 'iamt') +
          flatSum(j.cdnr as Row[], 'iamt') +
          flatSum(j.cdnur as Row[], 'iamt') +
          flatSum(j.exp as Row[], 'iamt');
        return {
          taxable: round2(taxable),
          cgst:    round2(cgst),
          sgst:    round2(sgst),
          igst:    round2(igst),
          grand:   round2(taxable + cgst + sgst + igst),
        };
      } catch {
      }
    }
    const reduce = (pick: (_t: InvoiceTotals) => number) =>
      sales.reduce((s, inv) => {
        const t = inv._totals || getCachedTotals(inv);
        const tt = inv.transactionType || 'sale';
        if (tt !== 'sale' && tt !== 'credit_note' && tt !== 'debit_note') return s;
        if (!isInvoiceInGstPeriod(inv.date, periodFilter)) return s;
        const sign = tt === 'credit_note' ? -1 : 1;
        return s + safeNum(pick(t)) * sign;
      }, 0);
    const taxable = reduce(t => t.taxableAmount);
    const cgst = reduce(t => t.totalCgst);
    const sgst = reduce(t => t.totalSgst);
    const igst = reduce(t => t.totalIgst);
    return {
      taxable,
      cgst,
      sgst,
      igst,
      grand: taxable + cgst + sgst + igst,
    };
  }, [gstSalesLedger, gstin, periodYear, periodMonth, hasMonthlyPeriod, periodFilter]);

  const gstr3b = useMemo(() => {
    const sales = gstSalesLedger || [];
    if (hasMonthlyPeriod) {
      try {
        const r = calculateGstr3b(sales, gstPurchaseLedger || [], { year: periodYear, month: periodMonth });
        const taxable = r.outward.b2b.taxable + r.outward.b2c.taxable + r.outward.exports.taxable + r.outward.debitNotes.taxable;
        const cgst    = r.outward.b2b.cgst    + r.outward.b2c.cgst    + r.outward.exports.cgst    + r.outward.debitNotes.cgst;
        const sgst    = r.outward.b2b.sgst    + r.outward.b2c.sgst    + r.outward.exports.sgst    + r.outward.debitNotes.sgst;
        const igst    = r.outward.b2b.igst    + r.outward.b2c.igst    + r.outward.exports.igst    + r.outward.debitNotes.igst;
        return {
          taxable: round2(taxable),
          cgst:    round2(cgst),
          sgst:    round2(sgst),
          igst:    round2(igst),
          grand:   round2(taxable + cgst + sgst + igst),
        };
      } catch {
      }
    }
    const reduce = (pick: (_t: InvoiceTotals) => number) =>
      sales.reduce((s, inv) => {
        const t = inv._totals || getCachedTotals(inv);
        const tt = inv.transactionType || 'sale';
        if (tt !== 'sale' && tt !== 'credit_note' && tt !== 'debit_note') return s;
        if (!isInvoiceInGstPeriod(inv.date, periodFilter)) return s;
        const sign = tt === 'credit_note' ? -1 : 1;
        return s + Math.abs(safeNum(pick(t))) * sign;
      }, 0);
    const taxable = reduce(t => t.taxableAmount);
    const cgst = reduce(t => t.totalCgst);
    const sgst = reduce(t => t.totalSgst);
    const igst = reduce(t => t.totalIgst);
    return {
      taxable,
      cgst,
      sgst,
      igst,
      grand: taxable + cgst + sgst + igst,
    };
  }, [gstSalesLedger, gstPurchaseLedger, periodYear, periodMonth, hasMonthlyPeriod, periodFilter]);

  const reconRows = [
    { label: 'Total Taxable Value', gstr1: gstr1.taxable, gstr3b: gstr3b.taxable, books: books.taxable },
    { label: 'Total CGST',          gstr1: gstr1.cgst,    gstr3b: gstr3b.cgst,    books: books.cgst },
    { label: 'Total SGST',          gstr1: gstr1.sgst,    gstr3b: gstr3b.sgst,    books: books.sgst },
    { label: 'Total IGST',          gstr1: gstr1.igst,    gstr3b: gstr3b.igst,    books: books.igst },
    { label: 'Grand Total',         gstr1: gstr1.grand,   gstr3b: gstr3b.grand,   books: books.grand },
  ];
  return (
    <div className="space-y-4">
      <div className="card p-6">
        <h3 className="section-title mb-2"><i className="fa-solid fa-arrows-rotate mr-2 text-primary" aria-hidden="true"></i>GSTR-1 ↔ GSTR-3B ↔ Books Reconciliation</h3>
        <p className="text-sm text-muted-foreground font-medium mb-4">Cross-check your GSTR-1, GSTR-3B, and books totals. Mismatches between these three are the #1 cause of GST notices. All three should match.</p>
        <div className="overflow-x-auto">
          <table className="sb-col-rules w-full text-left" aria-label="GST reconciliation comparison">
            <thead>
              <tr>
                <th scope="col" className="table-header">Particulars</th>
                <th scope="col" className="table-header text-right">GSTR-1</th>
                <th scope="col" className="table-header text-right">GSTR-3B</th>
                <th scope="col" className="table-header text-right">Books</th>
                <th scope="col" className="table-header text-right">Variance (1 vs 3B)</th>
                <th scope="col" className="table-header text-right">Variance (3B vs Books)</th>
              </tr>
            </thead>
            <tbody>
              {reconRows.map((r, _i) => {
                const v1v3b = round2(r.gstr1 - r.gstr3b);
                const v3vb = round2(r.gstr3b - r.books);
                const hasVariance = Math.abs(v1v3b) > 0.01 || Math.abs(v3vb) > 0.01;
                return (
                  <tr key={r.label} className={`border-b border-border ${hasVariance ? 'bg-[color-mix(in_oklch,var(--sb-warning-soft)_50%,transparent)]' : ''}`}>
                    <td className="table-cell font-semibold text-muted-foreground">{r.label}</td>
                    <td className="table-cell text-right font-mono text-muted-foreground">{formatCurrency(r.gstr1)}</td>
                    <td className="table-cell text-right font-mono text-muted-foreground">{formatCurrency(r.gstr3b)}</td>
                    <td className="table-cell text-right font-mono text-muted-foreground">{formatCurrency(r.books)}</td>
                    <td className={`table-cell text-right font-mono font-bold ${Math.abs(v1v3b) > 0.01 ? 'text-destructive' : 'text-primary'}`}>{v1v3b !== 0 ? (v1v3b < 0 ? `(${formatCurrency(Math.abs(v1v3b))})` : formatCurrency(v1v3b)) : '✓'}</td>
                    <td className={`table-cell text-right font-mono font-bold ${Math.abs(v3vb) > 0.01 ? 'text-destructive' : 'text-primary'}`}>{v3vb !== 0 ? (v3vb < 0 ? `(${formatCurrency(Math.abs(v3vb))})` : formatCurrency(v3vb)) : '✓'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="mt-4 p-3 bg-[var(--sb-info-soft)] border border-[color-mix(in_oklch,var(--sb-info)_20%,transparent)] rounded-lg text-xs text-[var(--sb-info-ink)] font-medium">
          <i className="fa-solid fa-circle-info mr-1.5" aria-hidden="true"></i>
          <strong>How to read this:</strong> ✓ = matched (no variance). Numbers in red/parentheses = mismatch that needs investigation. Common causes: credit notes not in GSTR-1, export invoices in GSTR-1 but not 3B, or RCM invoices in books but not filed.
        </div>
      </div>
    </div>
  );
}
