'use client';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Icons } from '@/components/Common';
import { idb } from '@/services';
import { persistIdbQuiet } from '@/services/persist';
import {
  formatCurrency,
  formatDate,
  round2,
  csvCell,
  downloadCsv,
  todayISO,
  parseGstr2bJson,
  reconcileWithPurchases,
} from '@/utils';
import type { Invoice, InvoiceTotals } from '@/types';

export interface Gstr2bReconPanelProps {
  purchaseLedger: Invoice[];
  companyId?: string;
  showToast: (_msg: string, _type?: string, _opts?: { retryAction?: () => void; retryLabel?: string; persistent?: boolean; undoAction?: () => void; undoLabel?: string }) => void;
}

interface ReconItem {
  supplierGstin?: string;
  supplierName?: string;
  invoiceNumber?: string;
  invoiceDate?: string;
  taxableValue?: number;
  igst?: number;
  cgst?: number;
  sgst?: number;
  cess?: number;
  sellerGst?: string;
  sellerName?: string;
  date?: string;
  _totals?: InvoiceTotals;
  entry?: ReconItem;
  purchase?: ReconItem;
}

interface ReconState {
  matched: ReconItem[];
  mismatched: ReconItem[];
  missingIn2B: ReconItem[];
  missingInBooks: ReconItem[];
  summary: { total2B: number; totalBooks: number; matched: number; mismatched: number; missingIn2B: number; missingInBooks: number };
}

function VirtualizedBucketTable({ items, scrollRef }: { items: ReconItem[]; scrollRef: React.RefObject<HTMLDivElement | null> }) {
  const parentRef = scrollRef;
  // eslint-disable-next-line react-hooks/incompatible-library -- advisory only: no React Compiler in this build
  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 36,
    overscan: 10,
  });
  return (
    <div ref={parentRef} className="overflow-auto max-h-[65vh] scrollbar-thin -mx-2" style={{ contain: 'strict' }}>
      <table className="sb-col-rules w-full text-left text-xs" aria-label="GSTR-2B reconciliation entries">
        <thead className="sticky top-0 z-[var(--z-sticky)] bg-card">
          <tr className="border-b border-border">
            <th scope="col" className="px-2 py-2 font-semibold text-muted-foreground uppercase tracking-wider">Supplier GSTIN</th>
            <th scope="col" className="px-2 py-2 font-semibold text-muted-foreground uppercase tracking-wider">Supplier Name</th>
            <th scope="col" className="px-2 py-2 font-semibold text-muted-foreground uppercase tracking-wider">Invoice No</th>
            <th scope="col" className="px-2 py-2 font-semibold text-muted-foreground uppercase tracking-wider">Date</th>
            <th scope="col" className="px-2 py-2 font-semibold text-muted-foreground text-right uppercase tracking-wider">Taxable (2B)</th>
            <th scope="col" className="px-2 py-2 font-semibold text-muted-foreground text-right uppercase tracking-wider">Taxable (Books)</th>
            <th scope="col" className="px-2 py-2 font-semibold text-muted-foreground text-right uppercase tracking-wider">Tax Diff</th>
            <th scope="col" className="px-2 py-2 font-semibold text-muted-foreground text-right uppercase tracking-wider">IGST (2B)</th>
            <th scope="col" className="px-2 py-2 font-semibold text-muted-foreground text-right uppercase tracking-wider">IGST (Books)</th>
          </tr>
        </thead>
        <tbody>

          {virtualizer.getVirtualItems()[0]?.start > 0 && (
            <tr aria-hidden="true" style={{ background: 'transparent', height: virtualizer.getVirtualItems()[0].start }}><td colSpan={9} style={{ height: virtualizer.getVirtualItems()[0].start, padding: 0, border: 0, background: 'transparent' }} /></tr>
          )}
          {virtualizer.getVirtualItems().map((virtualRow) => {
            const item = items[virtualRow.index];
            const entry = item.entry || item;
            const purchase = item.purchase || item;
            const t: Partial<InvoiceTotals> = purchase._totals || {};
            const taxable2B = entry.taxableValue ?? 0;
            const taxableBooks = t.taxableAmount ?? 0;
            const igst2B = entry.igst ?? 0;
            const igstBooks = t.totalIgst ?? 0;
            const diff = round2(taxable2B - taxableBooks);
            const isMismatched = Math.abs(diff) > 1 || Math.abs(igst2B - igstBooks) > 1;
            return (
              <tr key={`${entry.supplierGstin}_${entry.invoiceNumber}_${virtualRow.index}`} className="border-b border-border hover:bg-muted/50 transition-colors" style={{ height: `${virtualRow.size}px` }}>
                <td className="px-2 py-2 font-mono text-muted-foreground">{entry.supplierGstin || purchase.sellerGst || '—'}</td>
                <td className="px-2 py-2 text-muted-foreground font-medium truncate max-w-[160px]">{entry.supplierName || purchase.sellerName || '—'}</td>
                <td className="px-2 py-2 font-mono text-muted-foreground">{entry.invoiceNumber || purchase.invoiceNumber || '—'}</td>
                <td className="px-2 py-2 font-mono text-muted-foreground whitespace-nowrap">{formatDate(entry.invoiceDate || purchase.date || '') || '—'}</td>
                <td className="px-2 py-2 text-right text-muted-foreground font-medium tabular-nums">{taxable2B ? formatCurrency(taxable2B) : '—'}</td>
                <td className="px-2 py-2 text-right text-muted-foreground font-medium tabular-nums">{taxableBooks ? formatCurrency(taxableBooks) : '—'}</td>
                <td className={`px-2 py-2 text-right font-bold tabular-nums ${isMismatched ? 'text-[var(--sb-warning-ink)]' : 'text-muted-foreground'}`}>{diff ? formatCurrency(diff) : '—'}</td>
                <td className="px-2 py-2 text-right text-muted-foreground tabular-nums">{igst2B ? formatCurrency(igst2B) : '—'}</td>
                <td className="px-2 py-2 text-right text-muted-foreground tabular-nums">{igstBooks ? formatCurrency(igstBooks) : '—'}</td>
              </tr>
            );
          })}
          {(() => { const vi = virtualizer.getVirtualItems(); const pad = vi.length ? virtualizer.getTotalSize() - vi[vi.length - 1].end : 0; return pad > 0 ? (<tr aria-hidden="true" style={{ background: 'transparent', height: pad }}><td colSpan={9} style={{ height: pad, padding: 0, border: 0, background: 'transparent' }} /></tr>) : null; })()}
        </tbody>
      </table>
    </div>
  );
}

function Gstr2bReconPanel(props: Gstr2bReconPanelProps) {
  const { purchaseLedger, companyId, showToast } = props;
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [recon, setRecon] = useState<ReconState | null>(null);
  const [fileName, setFileName] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [activeBucket, setActiveBucket] = useState<'matched' | 'mismatched' | 'missingIn2B' | 'missingInBooks' | null>(null);

  const reconKey = `smartbill_2b_recon_state_${companyId || 'default'}`;
  useEffect(() => {
    if (!recon) return;
    persistIdbQuiet(reconKey, { recon, fileName, activeBucket }, showToast, 'GSTR-2B reconciliation state');
  }, [recon, fileName, activeBucket, reconKey, showToast]);
  useEffect(() => {
    idb.get<{ recon: ReconState; fileName: string; activeBucket: string | null }>(reconKey).then(saved => {
      if (saved) { setRecon(saved.recon); setFileName(saved.fileName); setActiveBucket(saved.activeBucket as typeof activeBucket); }
    }).catch(() => {  });
    return () => { setRecon(null); setFileName(''); setActiveBucket(null); };
  }, [reconKey]);

  const purchases = useMemo(() => purchaseLedger || [], [purchaseLedger]);

  const handleFile = useCallback(
    (file: File) => {
      if (!file) return;
      if (!file.name.toLowerCase().endsWith('.json')) {
        showToast('Please select a .json file exported from the GST portal.', 'error');
        return;
      }
      setLoading(true);
      setFileName(file.name);
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const text = String(reader.result || '');
          const entries = parseGstr2bJson(text);
          if (!entries.length) {
            showToast('No B2B invoices found inside the uploaded 2B JSON.', 'error');
            setRecon(null);
            setLoading(false);
            return;
          }
          const result = reconcileWithPurchases(entries, purchases);
          setRecon(result as ReconState);
          setActiveBucket(null);
          showToast(`Reconciliation done — ${result.summary.matched} matched, ${result.summary.mismatched} mismatched, ${result.summary.missingIn2B} missing in 2B, ${result.summary.missingInBooks} missing in books.`);
        } catch (err) {
          console.error('2B parse error:', err);
          showToast('Failed to parse 2B JSON — make sure it is the official portal export.', 'error');
          setRecon(null);
        } finally {
          setLoading(false);
        }
      };
      reader.onerror = () => {
        showToast('Could not read the selected file.', 'error');
        setLoading(false);
      };
      reader.readAsText(file);
    },
    [purchases, showToast],
  );

  const onInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) handleFile(f);
    e.target.value = '';
  };

  const exportCsv = () => {
    if (!recon) {
      showToast('Run a reconciliation first.', 'error');
      return;
    }
    const rows: string[][] = [];
    rows.push(['Bucket', 'Supplier GSTIN', 'Supplier Name', 'Invoice No', 'Invoice Date', 'Taxable (2B)', 'IGST (2B)', 'CGST (2B)', 'SGST (2B)', 'Taxable (Books)', 'IGST (Books)', 'CGST (Books)', 'SGST (Books)']);
    const pushBucket = (bucket: string, items: ReconItem[]) => {
      items.forEach((item) => {
        const entry = item.entry || item;
        const purchase = item.purchase || item;
        const t: Partial<InvoiceTotals> = purchase._totals || {};
        rows.push([
          bucket,
          entry.supplierGstin || purchase.sellerGst || '',
          entry.supplierName || purchase.sellerName || '',
          entry.invoiceNumber || purchase.invoiceNumber || '',
          formatDate(entry.invoiceDate || purchase.date || '') || '',
          String(entry.taxableValue ?? ''),
          String(entry.igst ?? ''),
          String(entry.cgst ?? ''),
          String(entry.sgst ?? ''),
          String(t.taxableAmount ?? ''),
          String(t.totalIgst ?? ''),
          String(t.totalCgst ?? ''),
          String(t.totalSgst ?? ''),
        ]);
      });
    };
    pushBucket('Matched', recon.matched);
    pushBucket('Mismatched', recon.mismatched);
    pushBucket('MissingIn2B', recon.missingIn2B);
    pushBucket('MissingInBooks', recon.missingInBooks);
    downloadCsv(`GSTR-2B_Recon_${todayISO()}.csv`, rows.map((r) => r.map((c) => csvCell(c)).join(',')));
    showToast('2B reconciliation exported to CSV.');
  };

  const cards = recon
    ? [
        { key: 'matched' as const, label: 'Matched', value: recon.summary.matched, color: 'emerald', icon: 'circle-check', desc: 'Taxable + tax match within ₹1' },
        { key: 'mismatched' as const, label: 'Mismatched', value: recon.summary.mismatched, color: 'amber', icon: 'triangle-exclamation', desc: 'GSTIN+Inv matches but amount differs' },
        { key: 'missingIn2B' as const, label: 'Missing in 2B', value: recon.summary.missingIn2B, color: 'rose', icon: 'circle-xmark', desc: 'In books but supplier has not filed' },
        { key: 'missingInBooks' as const, label: 'Missing in Books', value: recon.summary.missingInBooks, color: 'sky', icon: 'circle-question', desc: 'In 2B but not recorded in books' },
      ]
    : [];

  const bucketScrollRef = useRef<HTMLDivElement>(null);
  const renderBucketRows = () => {
    if (!recon || !activeBucket) return null;
    const items = recon[activeBucket];
    if (!items.length) {
      return <div className="py-8 text-center text-muted-foreground text-sm font-medium">No entries in this bucket.</div>;
    }
    return <VirtualizedBucketTable items={items} scrollRef={bucketScrollRef} />;
  };

  return (
    <div className="space-y-4 animate-fade-in">

      <div className="flex items-center justify-between pb-2 border-b border-border">
        <h2 className="section-title">
          <i className="fa-solid fa-file-circle-check mr-3 text-primary" aria-hidden="true" /> GSTR-2B Reconciliation
        </h2>

        <div className="eq-row">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="btn-primary text-sm py-2 px-4"
            title="Upload GSTR-2B JSON downloaded from the GST portal"
          >
            <Icons.UploadFile size={16} className="mr-2" /> Upload 2B JSON
          </button>
          <button
            type="button"
            onClick={exportCsv}
            disabled={!recon}
            className="btn-secondary text-sm py-2 px-4 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Icons.FileCsv size={16} className="mr-2" /> Export CSV
          </button>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          onChange={onInputChange}
          className="hidden"
        />
      </div>
      <p className="text-muted-foreground text-sm font-medium">
        Reconcile your purchase register against the auto-populated GSTR-2B. ITC can only be claimed for invoices that appear in 2B — buckets 1 + 2 are claimable, bucket 3 is blocked until the supplier files.
      </p>

      <div className="card p-6">
        <div className="flex items-start gap-3">
          <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl badge-success shrink-0">
            <Icons.UploadFile size={18} />
          </span>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Step 1 — Download GSTR-2B JSON from the GST portal</p>
            <p className="text-sm font-semibold text-muted-foreground mt-0.5">
              {fileName ? `Loaded: ${fileName}` : 'No file uploaded yet'}
            </p>
            <p className="text-xs text-muted-foreground font-medium mt-1 leading-5">
              On the portal go to <strong>Services → Returns → GSTR-2B</strong>, pick the month, then click <strong>Download → JSON</strong>. Re-upload that file here.
            </p>
          </div>
          {loading && <Icons.Loader size={18} className="text-primary animate-spin" />}
        </div>
      </div>

      {!recon ? (
        <div className="card p-6 text-center text-muted-foreground text-sm font-medium">
          {loading ? 'Reconciling…' : 'Upload a GSTR-2B JSON to start reconciliation.'}
        </div>
      ) : (
        <>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {cards.map((c) => {
              const isActive = activeBucket === c.key;
              const palette: Record<string, { bg: string; text: string; border: string; chip: string }> = {
                emerald: { bg: 'from-primary/10 to-card', text: 'text-primary', border: 'border-primary/20', chip: 'bg-primary' },
                amber: { bg: 'from-[var(--sb-warning-soft)] to-card', text: 'text-[var(--sb-warning-ink)]', border: 'border-[color-mix(in_oklch,var(--sb-warning)_20%,transparent)]', chip: 'bg-[var(--sb-warning)]' },
                rose: { bg: 'from-destructive/10 to-card', text: 'text-destructive', border: 'border-destructive/20', chip: 'bg-destructive' },
                sky: { bg: 'from-[var(--sb-info-soft)] to-card', text: 'text-[var(--sb-info-ink)]', border: 'border-[color-mix(in_oklch,var(--sb-info)_20%,transparent)]', chip: 'bg-[var(--sb-info)]' },
              };
              const p = palette[c.color];
              return (
                <button
                  key={c.key}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => setActiveBucket(isActive ? null : c.key)}
                  className={`relative overflow-hidden bg-gradient-to-br ${p.bg} p-5 rounded-2xl border ${isActive ? 'border-primary ring-2 ring-primary/30' : p.border} shadow-sm text-left transition-all`}
                >
                  <div className="flex items-start justify-between mb-3">
                    <span className={`text-xs font-bold uppercase tracking-wider ${p.text}`}>{c.label}</span>
                    <span className={`inline-flex items-center justify-center w-8 h-8 rounded-lg text-primary-foreground shadow-sm ${p.chip}`}>
                      <i className={`fa-solid fa-${c.icon} text-xs`} aria-hidden="true"></i>
                    </span>
                  </div>
                  <span className="text-2xl font-extrabold text-foreground tracking-tight leading-none tabular-nums">{c.value}</span>
                  <span className="block text-xs text-muted-foreground mt-2 font-medium leading-snug">{c.desc}</span>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="card p-4">
              <span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Invoices in 2B</span>
              <span className="text-xl font-bold text-foreground font-mono">{recon.summary.total2B}</span>
            </div>
            <div className="card p-4">
              <span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Invoices in Books</span>
              <span className="text-xl font-bold text-foreground font-mono">{recon.summary.totalBooks}</span>
            </div>
            <div className="card p-4">
              <span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Match Rate</span>
              <span className="text-xl font-bold text-primary font-mono">
                {recon.summary.total2B > 0 ? Math.round((recon.summary.matched / recon.summary.total2B) * 100) : 0}%
              </span>
            </div>
          </div>

          <div className="card p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-foreground flex items-center tracking-tight">
                <Icons.ListCheck size={18} className="mr-2 text-primary" />
                {activeBucket ? `${cards.find((c) => c.key === activeBucket)?.label} — Invoice-level detail` : 'Click a card above to inspect entries'}
              </h3>
              {activeBucket && (
                <button
                  type="button"
                  onClick={() => setActiveBucket(null)}
                  className="text-xs font-bold text-muted-foreground hover:text-muted-foreground bg-secondary hover:bg-accent rounded-md px-2.5 py-1 transition-colors"
                >
                  Clear selection
                </button>
              )}
            </div>
            {renderBucketRows()}
          </div>

          <div className="p-3 bg-[var(--sb-warning-soft)] rounded-lg border border-[color-mix(in_oklch,var(--sb-warning)_20%,transparent)] flex items-start gap-2">
            <i className="fa-solid fa-triangle-exclamation text-[var(--sb-warning-ink)] text-sm mt-0.5" aria-hidden="true"></i>
            <p className="text-xs text-[var(--sb-warning-ink)] font-medium leading-5">
              ITC advisory: only <strong>Matched</strong> invoices are unconditionally claimable. <strong>Mismatched</strong> entries need a reconciliation statement before claiming; <strong>Missing in 2B</strong> invoices cannot be claimed this period — they will roll over once the supplier files GSTR-1.
            </p>
          </div>
        </>
      )}
    </div>
  );
}

export default React.memo(Gstr2bReconPanel);
