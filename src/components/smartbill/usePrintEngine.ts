'use client';
import { useRef, useCallback, useEffect } from 'react';
import type { Company, Invoice, InvoiceItem, InvoiceTotals } from '@/types';
import { renderSingleInvoicePageMarkup, renderAccountLedgerStatementMarkup } from './panels/PrintEnginePanel';

export function usePrintEngine(deps: {
  previewMode: string;
  consolidatedInvoiceData: Invoice | null;
  consolidatedTotals: InvoiceTotals | null;
  consolidatedPaginatedItems: InvoiceItem[][];
  partyStatementData: unknown;
  showToast: (_msg: string, _type?: string) => void;
  activeCompany: Company;
  invoice: Invoice;
  invoiceTotals: InvoiceTotals;
  paginatedItems: InvoiceItem[][];
  companies: Record<string, Company>;
}) {
  const { previewMode, consolidatedInvoiceData, consolidatedTotals, consolidatedPaginatedItems, partyStatementData, showToast, activeCompany, invoice, invoiceTotals, paginatedItems, companies } = deps;

  const invoiceRef = useRef(invoice);
  useEffect(() => { invoiceRef.current = invoice; });

  const printFrameRef = useRef<HTMLIFrameElement | null>(null);
  const printTimeoutsRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  useEffect(() => {
    const timeouts = printTimeoutsRef.current;
    const frame = printFrameRef.current;
    return () => {
      timeouts.forEach(t => clearTimeout(t));
      timeouts.clear();
      if (frame) {
        try { document.body.removeChild(frame); } catch {  }
      }
    };
  }, []);
  const handlePrint = useCallback(async () => {
  const { renderToStaticMarkup } = await import('react-dom/server');
  let pagesToRender: Array<{ invoiceSource: Invoice; totals: InvoiceTotals; pages: InvoiceItem[][] }> = [];
  let statementHtml: string | null = null;
  if (previewMode === 'consolidated') { if (consolidatedInvoiceData) pagesToRender = [{ invoiceSource: consolidatedInvoiceData as Invoice, totals: consolidatedTotals as InvoiceTotals, pages: consolidatedPaginatedItems }]; else pagesToRender = []; }
  else if (previewMode === 'statement') {
  if (!partyStatementData) { showToast('Nothing to print.', 'error'); return; }
  const stmtMarkup = renderAccountLedgerStatementMarkup(partyStatementData, activeCompany);
  if (!stmtMarkup) { showToast('Nothing to print.', 'error'); return; }
  statementHtml = (Array.isArray(stmtMarkup) ? stmtMarkup : [stmtMarkup]).filter(Boolean).map(el => renderToStaticMarkup(el)).join('\n');
  }
  else { pagesToRender = [{ invoiceSource: invoiceRef.current, totals: invoiceTotals, pages: paginatedItems }]; }
  if (pagesToRender.length === 0 && !statementHtml) { showToast('Nothing to print.', 'error'); return; }
  const html = statementHtml || pagesToRender.map((doc) => (
  doc.pages.map((pageItems, pageIdx) => renderSingleInvoicePageMarkup(doc.invoiceSource, doc.totals, pageItems, pageIdx, doc.pages.length, { companies, activeCompany, previewMode }))
  )).flat().filter(Boolean).map(el => renderToStaticMarkup(el)).join('\n');
  const stylesheets = Array.from(document.querySelectorAll('link[rel="stylesheet"], style')).map(el => el.outerHTML).join('\n');
  printTimeoutsRef.current.forEach(t => clearTimeout(t));
  printTimeoutsRef.current.clear();
  if (printFrameRef.current) { try { document.body.removeChild(printFrameRef.current); } catch {  } printFrameRef.current = null; }
  const printFrame = document.createElement('iframe');
  printFrame.style.position = 'fixed';
  printFrame.style.right = '0';
  printFrame.style.bottom = '0';
  printFrame.style.width = '1px';
  printFrame.style.height = '1px';
  printFrame.style.border = '0';
  document.body.appendChild(printFrame);
  printFrameRef.current = printFrame;
  const frameDoc = printFrame.contentWindow?.document;
  if (!frameDoc) { showToast('Failed to create print frame.', 'error'); document.body.removeChild(printFrame); printFrameRef.current = null; return; }
  frameDoc.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>SmartBILL — Print</title>
  ${stylesheets}
  <style>
  .a4-page {
  width: 210mm; max-width: 210mm;
  min-height: 297mm; height: max-content;
  margin: 0 auto; background: white;
  padding: 8mm 10mm;
  box-sizing: border-box; display: flex; flex-direction: column;
  position: relative; box-shadow: none; border: none;
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
  color-adjust: exact;
  }
  body { margin: 0; padding: 0; background: white; }
  .no-print { display: none; }
  .a4-page { page-break-after: always; }
  .a4-page:last-child { page-break-after: auto; }
  tr { break-inside: avoid; page-break-inside: avoid; }
  @page { size: A4; margin: 0; }
  </style>
  </head><body>${html}</body></html>`);
  frameDoc.close();
  let printTriggered = false;
  const triggerPrint = () => {
    if (printTriggered) return; printTriggered = true;
    try { printFrame.contentWindow?.focus(); printFrame.contentWindow?.print(); } catch(_e) {  }
    const removeT = setTimeout(() => {
      printTimeoutsRef.current.delete(removeT);
      try { document.body.removeChild(printFrame); } catch {  }
      if (printFrameRef.current === printFrame) printFrameRef.current = null;
    }, 1000);
    printTimeoutsRef.current.add(removeT);
  };
  try { printFrame.onload = triggerPrint; } catch(_e) {  }
  const triggerT = setTimeout(() => {
    printTimeoutsRef.current.delete(triggerT);
    triggerPrint();
  }, 2500);
  printTimeoutsRef.current.add(triggerT);
  }, [previewMode, consolidatedInvoiceData, consolidatedTotals, consolidatedPaginatedItems, partyStatementData, showToast, activeCompany, invoiceTotals, paginatedItems, companies]);

  return { handlePrint };
}
