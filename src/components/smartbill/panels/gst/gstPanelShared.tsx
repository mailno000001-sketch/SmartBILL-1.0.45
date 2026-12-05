'use client';
import React from 'react';
import { formatCurrency, round2 } from '@/utils';

let _gstWorkerSingleton: Worker | null | undefined;

export function getGstWorker(): Worker | null {
  if (typeof window === 'undefined') return null; 
  if (_gstWorkerSingleton !== undefined) return _gstWorkerSingleton;
  try {
    _gstWorkerSingleton = new Worker(new URL('../../../../services/gst-calc-worker.ts', import.meta.url));
  } catch (err) {
    console.warn('[gstPanelShared] gst-calc-worker instantiation failed, using sync fallback:', err);
    _gstWorkerSingleton = null;
  }
  return _gstWorkerSingleton;
}

export function buildFYList(): string[] {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  const startYear = m < 3 ? y - 1 : y;
  const list: string[] = [];
  const fyEnd = (yr: number) => String(yr).slice(-2).padStart(2, '0');
  for (let i = 4; i >= 0; i--) {
    const sy = startYear - i;
    const ey = sy + 1;
    list.push(`${sy}-${fyEnd(ey)}`);
  }
  return list;
}

export const rowTotal = (r: { cgst: number; sgst: number; igst: number; cess: number } | undefined) =>
  round2((r?.cgst || 0) + (r?.sgst || 0) + (r?.igst || 0) + (r?.cess || 0));

export const SectionTitle: React.FC<{ icon: React.ReactNode; title: string; subtitle?: string }> = ({ icon, title, subtitle }) => (
  <div className="flex items-start gap-3 mb-3">
    <span className="inline-flex items-center justify-center w-9 h-9 rounded-lg badge-success shrink-0">{icon}</span>
    <div>
      <h3 className="text-lg font-bold text-foreground tracking-tight">{title}</h3>
      {subtitle && <p className="text-xs text-muted-foreground font-medium mt-0.5">{subtitle}</p>}
    </div>
  </div>
);

export interface AnnualTableRow {
  label: string;
  row: { taxable: number; cgst: number; sgst: number; igst: number; cess: number };
}

export const AnnualTable: React.FC<{ rows: AnnualTableRow[]; totalLabel?: string; highlightLastRow?: boolean }> = ({ rows, totalLabel = 'TOTAL', highlightLastRow = false }) => {
  const total = rows.reduce(
    (acc, r) => {
      acc.taxable += r.row.taxable; acc.cgst += r.row.cgst; acc.sgst += r.row.sgst; acc.igst += r.row.igst; acc.cess += r.row.cess;
      return acc;
    },
    { taxable: 0, cgst: 0, sgst: 0, igst: 0, cess: 0 },
  );
  return (
    <div className="overflow-x-auto -mx-2">
      <table className="sb-col-rules w-full text-left text-xs" aria-label="Gstr9 register">
        <thead>
          <tr className="border-b border-border">
            <th scope="col" className="px-2 py-2 font-semibold text-muted-foreground uppercase tracking-wider">Description</th>
            <th scope="col" className="px-2 py-2 font-semibold text-muted-foreground text-right uppercase tracking-wider">Taxable</th>
            <th scope="col" className="px-2 py-2 font-semibold text-muted-foreground text-right uppercase tracking-wider">CGST</th>
            <th scope="col" className="px-2 py-2 font-semibold text-muted-foreground text-right uppercase tracking-wider">SGST</th>
            <th scope="col" className="px-2 py-2 font-semibold text-muted-foreground text-right uppercase tracking-wider">IGST</th>
            <th scope="col" className="px-2 py-2 font-semibold text-muted-foreground text-right uppercase tracking-wider">Cess</th>
            <th scope="col" className="px-2 py-2 font-semibold text-muted-foreground text-right uppercase tracking-wider">Total Tax</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, idx) => {
            const isLast = idx === rows.length - 1;
            const isHighlight = highlightLastRow && isLast;
            return (
              <tr key={r.label} className={`border-b border-border hover:bg-muted/50 transition-colors ${isHighlight ? 'bg-primary/10' : ''}`}>
                <td className={`px-2 py-2 font-medium ${isHighlight ? 'text-primary font-bold' : 'text-muted-foreground'}`}>{r.label}</td>
                <td className="px-2 py-2 text-right text-muted-foreground font-medium tabular-nums">{formatCurrency(r.row.taxable)}</td>
                <td className="px-2 py-2 text-right text-muted-foreground tabular-nums">{formatCurrency(r.row.cgst)}</td>
                <td className="px-2 py-2 text-right text-muted-foreground tabular-nums">{formatCurrency(r.row.sgst)}</td>
                <td className="px-2 py-2 text-right text-muted-foreground tabular-nums">{formatCurrency(r.row.igst)}</td>
                <td className="px-2 py-2 text-right text-muted-foreground tabular-nums">{formatCurrency(r.row.cess)}</td>
                <td className={`px-2 py-2 text-right font-bold tabular-nums ${isHighlight ? 'text-primary' : 'text-foreground'}`}>{formatCurrency(rowTotal(r.row))}</td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr className="border-t-2 border-border bg-muted/50">
            <td className="px-2 py-2.5 font-bold text-foreground">{totalLabel}</td>
            <td className="px-2 py-2.5 text-right font-bold text-foreground tabular-nums">{formatCurrency(total.taxable)}</td>
            <td className="px-2 py-2.5 text-right font-bold text-foreground tabular-nums">{formatCurrency(total.cgst)}</td>
            <td className="px-2 py-2.5 text-right font-bold text-foreground tabular-nums">{formatCurrency(total.sgst)}</td>
            <td className="px-2 py-2.5 text-right font-bold text-foreground tabular-nums">{formatCurrency(total.igst)}</td>
            <td className="px-2 py-2.5 text-right font-bold text-foreground tabular-nums">{formatCurrency(total.cess)}</td>
            <td className="px-2 py-2.5 text-right font-bold text-primary tabular-nums">{formatCurrency(rowTotal(total))}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
};
