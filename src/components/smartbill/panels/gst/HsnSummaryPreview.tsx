'use client';
import { useMemo } from 'react';
import { buildGstr1Json, type HsnSummaryRow } from '@/utils/gst-returns';
import type { Company, Invoice } from '@/types';

interface HsnSummaryPreviewProps {
  activeCompany: Company;
  gstFilter: { year: string; month: string; quarter: string };
}

function getSalesInvoicesForPeriod(
  ledger: Invoice[],
  year: string,
  month: string,
): Invoice[] {
  return ledger.filter((inv) => {
    const t = inv.transactionType || 'sale';
    if (t !== 'sale' && t !== 'credit_note' && t !== 'debit_note') return false;
    const invDt = inv.date || '';
    return invDt.substring(0, 7) === `${year}-${month}`;
  });
}

function HsnTable({ rows, title }: { rows: HsnSummaryRow[]; title: string }) {
  return (
    <div className="flex-1 min-w-0">
      <h4 className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-2">
        {title}{' '}
        <span className="text-muted-foreground/70 font-normal">
          ({rows.length} HSN{rows.length === 1 ? '' : 's'})
        </span>
      </h4>
      {rows.length === 0 ? (
        <p className="text-xs text-muted-foreground italic">No HSN rows.</p>
      ) : (
        <div className="overflow-x-auto scrollbar-thin">
          <table className="sb-col-rules w-full text-left text-xs" aria-label={`HSN summary ${title}`}>
            <thead>
              <tr className="border-b border-border">
                <th scope="col" className="px-1.5 py-1 font-semibold text-muted-foreground uppercase tracking-wider">HSN</th>
                <th scope="col" className="px-1.5 py-1 font-semibold text-muted-foreground text-right uppercase tracking-wider">Qty</th>
                <th scope="col" className="px-1.5 py-1 font-semibold text-muted-foreground text-right uppercase tracking-wider">Taxable</th>
                <th scope="col" className="px-1.5 py-1 font-semibold text-muted-foreground text-right uppercase tracking-wider">CGST</th>
                <th scope="col" className="px-1.5 py-1 font-semibold text-muted-foreground text-right uppercase tracking-wider">SGST</th>
                <th scope="col" className="px-1.5 py-1 font-semibold text-muted-foreground text-right uppercase tracking-wider">IGST</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.num != null ? String(r.num) : `row-${i}`} className="border-b border-border/50">
                  <td className="px-1.5 py-1 font-mono text-foreground">{String(r.num ?? '—')}</td>
                  <td className="px-1.5 py-1 text-right font-mono text-muted-foreground">{String(r.qty ?? 0)}</td>
                  <td className="px-1.5 py-1 text-right font-mono text-muted-foreground">{Number(r.txval ?? 0).toFixed(2)}</td>
                  <td className="px-1.5 py-1 text-right font-mono text-muted-foreground">{Number(r.camt ?? 0).toFixed(2)}</td>
                  <td className="px-1.5 py-1 text-right font-mono text-muted-foreground">{Number(r.samt ?? 0).toFixed(2)}</td>
                  <td className="px-1.5 py-1 text-right font-mono text-muted-foreground">{Number(r.iamt ?? 0).toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function HsnSummaryPreview({ activeCompany, gstFilter }: HsnSummaryPreviewProps) {
  const { hsnB2bRows, hsnB2cRows, year } = useMemo(() => {
    const dt = gstFilter.month || '';
    if (!dt) return { hsnB2bRows: [] as HsnSummaryRow[], hsnB2cRows: [] as HsnSummaryRow[], year: '' };
    const [yr, mo] = dt.split('-');
    const salesInvoices = getSalesInvoicesForPeriod(activeCompany.ledger || [], yr, mo);
    if (salesInvoices.length === 0) {
      return { hsnB2bRows: [] as HsnSummaryRow[], hsnB2cRows: [] as HsnSummaryRow[], year: yr };
    }
    try {
      const payload = buildGstr1Json(salesInvoices, activeCompany.gstNo || '', { year: yr, month: mo });
      return {
        hsnB2bRows: payload.hsnB2b.data,
        hsnB2cRows: payload.hsnB2c.data,
        year: yr,
      };
    } catch {
      return { hsnB2bRows: [] as HsnSummaryRow[], hsnB2cRows: [] as HsnSummaryRow[], year: yr };
    }
  }, [activeCompany.ledger, activeCompany.gstNo, gstFilter.month]);

  if (!year || (hsnB2bRows.length === 0 && hsnB2cRows.length === 0)) return null;

  return (
    <div className="mt-4 p-4 bg-muted/30 rounded-lg border border-border">
      <h4 className="text-sm font-bold text-foreground mb-3 flex items-center gap-1.5">
        <i className="fa-solid fa-table-list text-primary text-xs" aria-hidden="true"></i>
        HSN Summary Preview — Table 12 (B2B / B2C split, mandatory May 2025)
      </h4>
      <div className="flex flex-col md:flex-row gap-4">
        <HsnTable rows={hsnB2bRows} title="B2B (registered)" />
        <HsnTable rows={hsnB2cRows} title="B2C (unregistered)" />
      </div>
    </div>
  );
}
