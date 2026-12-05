'use client';
import { Icons } from '@/components/Common';
import { exportGstCsv } from './gstReportsHelpers';
import type { GstSummary, GstFilter, ShowToast } from './gstReportsTypes';

interface FilingChecklistTabProps {
  summary: GstSummary;
  gstFilter: GstFilter;
  showToast: ShowToast;
  navigateTo: (_tab: string) => void;
}

export default function FilingChecklistTab(props: FilingChecklistTabProps) {
  const { summary, gstFilter, showToast, navigateTo } = props;
  const handleExportGstCsv = () => exportGstCsv(summary, gstFilter, showToast);

  return (
    <>

      <div className="bg-card p-5 md:p-6 rounded-2xl border border-border shadow-sm">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-bold text-foreground flex items-center tracking-tight"><Icons.ListCheck size={18} className="mr-2 text-primary" /> GST Filing Checklist</h3>
          <span className="text-xs text-muted-foreground font-semibold uppercase tracking-wider">{summary.invoiceCount > 0 ? 'Ready to file' : 'No filings yet'}</span>
        </div>
        <div className="space-y-2.5">
          {[
            { label: 'Verify tax liability', desc: 'Review CGST/SGST/IGST totals above', done: summary.invoiceCount > 0, icon: 'circle-check' },
            { label: 'Export GST CSV report', desc: 'Download the period breakdown for your records', done: false, icon: 'file-csv', action: summary.invoiceCount > 0 ? handleExportGstCsv : null, actionLabel: 'Export' },
            { label: 'Reconcile with ledger', desc: 'Cross-check invoice count + amounts in the Ledger', done: false, icon: 'book-open', navTarget: 'ledger', actionLabel: 'Open Ledger' },
            { label: 'Upload to GST portal', desc: 'File your return at gst.gov.in using the exported data', done: false, icon: 'cloud-arrow-up', external: 'https://www.gst.gov.in', actionLabel: 'Visit Portal' },
            { label: 'Mark returns as filed', desc: 'Record payments for all invoices in this period', done: false, icon: 'stamp', navTarget: 'ledger', actionLabel: 'Record Payments' },
          ].map((step, _i) => (
            <div key={step.label} className={`flex items-center gap-3 p-3 rounded-xl border transition-colors ${step.done ? 'bg-primary/10 border-primary/20' : 'bg-muted/50 border-border hover:border-border'}`}>
              <span className={`inline-flex items-center justify-center w-8 h-8 rounded-lg shrink-0 ${step.done ? 'btn-primary' : 'bg-card text-muted-foreground border border-border'}`}>
                <i className={`fa-solid fa-${step.done ? 'check' : step.icon} text-xs`} aria-hidden="true"></i>
              </span>
              <div className="flex-1 min-w-0">
                <p className={`text-sm font-semibold ${step.done ? 'text-primary' : 'text-muted-foreground'}`}>{step.label}</p>
                <p className="text-xs text-muted-foreground font-medium truncate">{step.desc}</p>
              </div>
              {step.action && (
                <button type="button" onClick={step.action} className="text-xs font-bold text-primary hover:text-primary bg-primary/10 hover:bg-primary/20 border border-primary/20 rounded-md px-2.5 py-1 transition-colors shrink-0">{step.actionLabel}</button>
              )}
              {step.navTarget && (
                <button type="button" onClick={() => navigateTo(step.navTarget!)} className="text-xs font-bold text-primary hover:text-primary bg-primary/10 hover:bg-primary/20 border border-primary/20 rounded-md px-2.5 py-1 transition-colors shrink-0">{step.actionLabel}</button>
              )}
              {step.external && (
                <a href={step.external} target="_blank" rel="noopener noreferrer" className="text-xs font-bold text-[var(--sb-info-ink)] hover:text-[var(--sb-info-ink)] bg-[var(--sb-info-soft)] hover:bg-[var(--sb-info-soft)] border border-[color-mix(in_oklch,var(--sb-info)_20%,transparent)] rounded-md px-2.5 py-1 transition-colors shrink-0 flex items-center gap-1">{step.actionLabel} <i className="fa-solid fa-arrow-up-right-from-square text-xs" aria-hidden="true"></i></a>
              )}
              {step.done && !step.action && !step.navTarget && !step.external && (
                <span className="text-xs font-bold uppercase tracking-wider text-primary shrink-0">Done</span>
              )}
            </div>
          ))}
        </div>
        <div className="mt-3 p-3 bg-primary/10 rounded-lg border border-primary/20 flex items-start gap-2">
          <i className="fa-solid fa-lightbulb text-primary text-sm mt-0.5" aria-hidden="true"></i>
          <p className="text-xs text-primary font-medium leading-5">Tip: GST returns are due on the 20th of the following month. Use the period filters above to isolate a month or quarter before exporting.</p>
        </div>
      </div>
    </>
  );
}
