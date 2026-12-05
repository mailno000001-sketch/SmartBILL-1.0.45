'use client';
 
import React, { useCallback } from 'react';
import {
  safeNum,
  formatDate,
  getCachedTotals,
  csvCell,
  downloadCsv,
} from '@/utils';
import { rateLimited, RATE_LIMITS, buildBackupPayload, collectBackupKv } from '@/services';
import type {
  Company,
  Invoice,
  InvoiceItem,
  InvoiceTotals,
} from '@/types';

export interface ExportModalState {
  open: boolean;
  ledger: boolean;
  parties: boolean;
  products: boolean;
  companySettings: boolean;
}

interface SaveFileHandleLike {
  createWritable: () => Promise<{
    write: (_data: string) => Promise<void>;
    close: () => Promise<void>;
  }>;
}

interface AbortableError {
  name?: string;
}

export interface ExportHandlerContext {
  activeCompany: Company;
  companies: Record<string, Company>;
  activeCompanyId: string;
  showToast: (_msg: string, _type?: string) => void;
  setIsExporting: React.Dispatch<React.SetStateAction<boolean>>;
  exportModalState: ExportModalState;
  setExportModalState: React.Dispatch<React.SetStateAction<ExportModalState>>;
  invoice: Invoice;
  invoiceTotals: InvoiceTotals;
}

export function useExportHandlers(ctx: ExportHandlerContext) {
  const {
    activeCompany,
    companies,
    activeCompanyId,
    showToast,
    setIsExporting,
    exportModalState,
    setExportModalState,
    invoice,
    invoiceTotals,
  } = ctx;

  const handleExportLedgerToCSV = useCallback(() => {
if (!rateLimited('export_csv', RATE_LIMITS.EXPORT.maxActions, RATE_LIMITS.EXPORT.windowMs, () => {}, () => {
  showToast('Too many exports. Please wait a minute and try again.', 'warning');
})) return;
setIsExporting(true);
showToast(`Exporting ${activeCompany.ledger?.length || 0} invoices to CSV...`, 'info');
try {
const ledger = activeCompany.ledger || []; if (!ledger.length) { showToast("Ledger is empty.", "error"); setIsExporting(false); return; }
const rows = ["Date,Invoice Number,Party Name,Subtotal,Discount,Total Amount,Amount Paid,Outstanding Balance,Status"];
const CHUNK = 2000;
const buildCsvAsync = async () => {
  for (let i = 0; i < ledger.length; i += CHUNK) {
    const end = Math.min(i + CHUNK, ledger.length);
    for (let j = i; j < end; j++) {
      const inv = ledger[j];
      const totals = inv._totals || getCachedTotals(inv);
      const row = [formatDate(inv.date), csvCell(inv.invoiceNumber), csvCell(inv.buyerName), totals.subTotal.toFixed(2), totals.discountAmount.toFixed(2), totals.grandTotal.toFixed(2), totals.amountPaid.toFixed(2), totals.balance.toFixed(2), totals.status].join(',');
      rows.push(row);
    }
    if (end < ledger.length) await new Promise(r => setTimeout(r, 0));
  }
  const safeName = (activeCompany.name || 'company').replace(/[^a-zA-Z0-9-]/g, '_').replace(/_+/g, '_');
  downloadCsv(`Ledger_Export_${safeName}_${new Date().toISOString().split('T')[0]}.csv`, rows);
  showToast(`Exported ${ledger.length} record${ledger.length === 1 ? '' : 's'} to CSV.`, "success");
};
buildCsvAsync().catch(() => showToast("Failed to export CSV.", "error")).finally(() => setIsExporting(false));
} catch(_e) { showToast("Failed to export CSV.", "error"); setIsExporting(false); }
}, [activeCompany, showToast, setIsExporting]);

  const exportToExcel = useCallback(async () => {
setIsExporting(true);
showToast('Exporting invoice to Excel...', 'info');
try {
const ExcelJS = (await import('exceljs')).default;
const thinBorder = { top: { style: 'thin' as const, color: { argb: 'FFCBD5E1' } }, left: { style: 'thin' as const, color: { argb: 'FFCBD5E1' } }, bottom: { style: 'thin' as const, color: { argb: 'FFCBD5E1' } }, right: { style: 'thin' as const, color: { argb: 'FFCBD5E1' } } };
const lightFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF3F4F6' } } as const;
const wb = new ExcelJS.Workbook(); wb.creator = 'SmartBILL'; wb.created = new Date();
const ws = wb.addWorksheet('Invoice', { views: [{ showGridLines: false }] });
const showHsn = invoice.columns?.hsn !== false, showUnit = invoice.columns?.unit !== false, showCgst = invoice.columns?.cgst !== false, showSgst = invoice.columns?.sgst !== false, showIgst = invoice.columns?.igst !== false;
const showCess = invoice.columns?.cess !== false && (invoice.items || []).some(it => safeNum(it.cessRate) > 0);
const activeCols: { header: string; width: number }[] = [];
activeCols.push({ header: 'No.', width: 5 }, { header: 'Description', width: 32 });
if(showHsn) activeCols.push({ header: 'HSN/SAC', width: 12 }); activeCols.push({ header: 'Qty', width: 8 });
if(showUnit) activeCols.push({ header: 'Unit', width: 8 }); activeCols.push({ header: 'Price', width: 12 });
if(showCgst) activeCols.push({ header: 'CGST%', width: 9 }); if(showSgst) activeCols.push({ header: 'SGST%', width: 9 }); if(showIgst) activeCols.push({ header: 'IGST%', width: 9 }); if(showCess) activeCols.push({ header: 'Cess%', width: 7 });
activeCols.push({ header: 'Amount', width: 14 });
ws.columns = activeCols.map(c => ({ width: c.width }));
const colLetter = (n: number): string => {
  let s = '';
  while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
  return s;
};
const totalCols = activeCols.length; const lastColLetter = colLetter(totalCols);
const halfColLetter = colLetter(Math.floor(totalCols / 2)); const nextHalfColLetter = colLetter(Math.floor(totalCols / 2) + 1);
let r = 1;
const mergeSet = (range: string, value: string | number, opts: { bold?: boolean; size?: number; align?: 'left' | 'right' | 'center'; wrap?: boolean; fill?: boolean } = {}) => { ws.mergeCells(range); const cell = ws.getCell(range.split(':')[0]); cell.value = value; cell.font = { bold: !!opts.bold, size: opts.size || 11 }; cell.alignment = { horizontal: opts.align || 'left', vertical: 'top', wrapText: !!opts.wrap }; if (opts.fill) cell.fill = lightFill; return cell; };
mergeSet(`A${r}:${halfColLetter}${r}`, 'INVOICE', { bold: true, size: 16 });
mergeSet(`${nextHalfColLetter}${r}:${lastColLetter}${r}`, invoice.sellerName || '', { bold: true, size: 12, align: 'right' }); r++;
mergeSet(`A${r}:${halfColLetter}${r}`, `Invoice No: ${invoice.invoiceNumber || ''}`);
mergeSet(`${nextHalfColLetter}${r}:${lastColLetter}${r}`, invoice.sellerAddress || '', { wrap: true, align: 'right' }); r++;
mergeSet(`A${r}:${halfColLetter}${r}`, `Date: ${formatDate(invoice.date)}`);
if (invoice.sellerGst) mergeSet(`${nextHalfColLetter}${r}:${lastColLetter}${r}`, `GSTIN: ${invoice.sellerGst}`, { align: 'right' }); r++;
if (invoice.dueDate) mergeSet(`A${r}:${halfColLetter}${r}`, `Due Date: ${formatDate(invoice.dueDate)}`); r++; r++;
mergeSet(`A${r}:${halfColLetter}${r}`, 'Billed To:', { bold: true, size: 10 });
if (invoice.vehicleNo || invoice.ewayBillNo || (invoice.fields?.modeOfTransport !== false && invoice.modeOfTransport)) mergeSet(`${nextHalfColLetter}${r}:${lastColLetter}${r}`, 'Shipping Info:', { bold: true, size: 10, align: 'right' }); r++;
mergeSet(`A${r}:${halfColLetter}${r}`, invoice.buyerName || '', { bold: true });
if (invoice.fields?.modeOfTransport !== false && invoice.modeOfTransport) mergeSet(`${nextHalfColLetter}${r}:${lastColLetter}${r}`, `Mode: ${invoice.modeOfTransport}`, { align: 'right' }); r++;
mergeSet(`A${r}:${halfColLetter}${r}`, invoice.buyerAddress || '', { wrap: true });
if (invoice.vehicleNo) mergeSet(`${nextHalfColLetter}${r}:${lastColLetter}${r}`, `Vehicle No: ${invoice.vehicleNo}`, { align: 'right' }); r++;
if (invoice.buyerGst) mergeSet(`A${r}:${halfColLetter}${r}`, `GSTIN: ${invoice.buyerGst}`);
if (invoice.ewayBillNo) mergeSet(`${nextHalfColLetter}${r}:${lastColLetter}${r}`, `E-Way Bill: ${invoice.ewayBillNo}`, { align: 'right' }); r++;
if (invoice.fields?.placeOfSupply !== false && invoice.placeOfSupply) mergeSet(`A${r}:${halfColLetter}${r}`, `Place of Supply: ${invoice.placeOfSupply}`); r++; r++;
const headerRow = ws.getRow(r); headerRow.values = activeCols.map(c => c.header);
headerRow.eachCell(cell => { cell.font = { bold: true }; cell.fill = lightFill; cell.border = thinBorder; cell.alignment = { horizontal: 'center', vertical: 'middle' }; });
headerRow.getCell(2).alignment = { horizontal: 'left', vertical: 'middle' }; r++;
(invoice.items || []).forEach((item, index) => {
const qty = safeNum(item.quantity), price = safeNum(item.price); const rowData = [index + 1, item.description || ''];
if(showHsn) rowData.push(item.hsn || ''); rowData.push(qty); if(showUnit) rowData.push(item.unit || ''); rowData.push(price);
if(showCgst) rowData.push(safeNum(item.cgst)); if(showSgst) rowData.push(safeNum(item.sgst)); if(showIgst) rowData.push(safeNum(item.igst)); if(showCess) rowData.push(safeNum(item.cessRate));
const itemRt = item as unknown as { manualTotal?: number };
const manualTotal = safeNum(itemRt.manualTotal);
rowData.push(manualTotal !== 0 ? manualTotal : qty * price);
const row = ws.getRow(r); row.values = rowData; row.getCell(2).alignment = { wrapText: true, vertical: 'top' };
const priceIdx = activeCols.findIndex(c => c.header === 'Price') + 1; if (priceIdx > 0) row.getCell(priceIdx).numFmt = '0.00';
row.getCell(totalCols).numFmt = '0.00'; row.eachCell(cell => { cell.border = thinBorder; if((cell.col as unknown as number) !== 2) cell.alignment = { horizontal: 'center', vertical: 'top' }; }); r++;
}); r++;
const addTotalRow = (label: string, value: number, bold = false) => { const preLastLetter = colLetter(totalCols - 1); mergeSet(`A${r}:${preLastLetter}${r}`, label, { bold: true, align: 'right' }); const cell = ws.getCell(`${lastColLetter}${r}`); cell.value = value; cell.numFmt = '0.00'; cell.font = { bold }; cell.alignment = { horizontal: 'right' }; if (bold) cell.fill = lightFill; r++; };
addTotalRow('Subtotal', invoiceTotals.subTotal);
if (invoice.fields?.discount !== false && invoiceTotals.discountAmount > 0) addTotalRow('Discount', -invoiceTotals.discountAmount);
if (invoiceTotals.totalCgst > 0) addTotalRow('Total CGST', invoiceTotals.totalCgst);
if (invoiceTotals.totalSgst > 0) addTotalRow('Total SGST', invoiceTotals.totalSgst);
if (invoiceTotals.totalIgst > 0) addTotalRow('Total IGST', invoiceTotals.totalIgst);
if (safeNum(invoiceTotals.totalCess) > 0) addTotalRow('Cess', safeNum(invoiceTotals.totalCess));
if (invoice.fields?.insurance !== false && invoiceTotals.insurance > 0) addTotalRow('Insurance', invoiceTotals.insurance);
if (invoice.fields?.tcs !== false && invoiceTotals.tcsAmount > 0) addTotalRow(`TCS Collection @ ${invoiceTotals.tcsRate}%`, invoiceTotals.tcsAmount);
if (invoiceTotals.tdsAmount > 0) addTotalRow(`TDS (${invoiceTotals.tdsRate}%) — Sec 51`, -invoiceTotals.tdsAmount);
if (invoiceTotals.roundOff !== 0) addTotalRow('Rounding Off', invoiceTotals.roundOff);
addTotalRow('Grand Total', invoiceTotals.grandTotal, true); r++;
mergeSet(`A${r}:${lastColLetter}${r}`, 'Notes & Terms:', { bold: true }); r++; mergeSet(`A${r}:${lastColLetter}${r}`, invoice.notes || '', { wrap: true });
const noteLines = (invoice.notes || '').split('\n').length; const estimatedWraps = Math.ceil((invoice.notes || '').length / 80);
ws.getRow(r).height = Math.max(15, Math.min(120, (noteLines + estimatedWraps) * 15)); r++;
const fileName = `Invoice_${(invoice.invoiceNumber || 'Draft').replace(/[^a-zA-Z0-9-]/g, '_')}_${(invoice.buyerName || '').substring(0, 15).replace(/[^a-zA-Z0-9]/g, '')}`;
const buffer = await wb.xlsx.writeBuffer(), blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
const url = URL.createObjectURL(blob), dlNode = document.createElement('a'); dlNode.setAttribute("href", url); dlNode.setAttribute("download", `${fileName}.xlsx`);
document.body.appendChild(dlNode); dlNode.click(); dlNode.remove(); URL.revokeObjectURL(url); showToast("Invoice exported to Excel (.xlsx)!");
} catch (err) { console.error("Excel export failed:", err); showToast("Failed to export Excel file.", "error"); } finally { setIsExporting(false); }
}, [invoice, invoiceTotals, showToast, setIsExporting]);

  const handleExportDatabase = useCallback(() => {
if (!rateLimited('export_db', RATE_LIMITS.BACKUP.maxActions, RATE_LIMITS.BACKUP.windowMs, () => {}, () => {
  showToast('Too many backups. Please wait a few minutes and try again.', 'warning');
})) return;
showToast('Preparing database backup...', 'info');
try {
const exportCompanies: Record<string, Partial<Company>> = {};
Object.keys(companies).forEach(cId => {
  const src = companies[cId];
  if (!src) return;
  exportCompanies[cId] = { ...src };
  if (!exportModalState.ledger) delete exportCompanies[cId].ledger;
  if (!exportModalState.parties) exportCompanies[cId].parties = [];
  if (!exportModalState.products) exportCompanies[cId].products = [];
  if (!exportModalState.companySettings) {
    exportCompanies[cId].address = ''; exportCompanies[cId].bankDetails = '';
    exportCompanies[cId].defaultNotes = ''; exportCompanies[cId].terms = '';
    exportCompanies[cId].gstNo = ''; exportCompanies[cId].panNo = '';
    exportCompanies[cId].udyogAadhaar = ''; exportCompanies[cId].logo = null;
  }
});

const buildAndSave = async () => {
  const extras = await collectBackupKv({ includeHeavy: true, includeAttachments: true });
  const exportPayload = await buildBackupPayload(exportCompanies, activeCompanyId, extras);
  const backupWithChecksum = JSON.stringify(exportPayload);
  const fileName = `SmartBILL_Backup_${new Date().toISOString().split('T')[0]}.json`;
  if (window.showSaveFilePicker) {
    window.showSaveFilePicker({ suggestedName: fileName, types: [{ description: 'JSON Backup', accept: { 'application/json': ['.json'] } }] })
      .then(async (handle: SaveFileHandleLike) => { const writable = await handle.createWritable(); await writable.write(backupWithChecksum); await writable.close(); showToast("Database backup saved with integrity checksum."); })
      .catch((err: AbortableError) => { if (err && err.name === 'AbortError') return; showToast("Failed to save backup file.", "error"); });
  } else {
    const blob = new Blob([backupWithChecksum], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const dlNode = document.createElement('a'); dlNode.setAttribute('href', url); dlNode.setAttribute('download', fileName);
    document.body.appendChild(dlNode); dlNode.click(); dlNode.remove(); setTimeout(() => URL.revokeObjectURL(url), 200);
    showToast("Database backup saved with integrity checksum.");
  }
  setExportModalState({ open: false, ledger: true, parties: true, products: true, companySettings: true });
};
buildAndSave().catch((err: unknown) => {
  if (err instanceof TypeError) showToast('Failed to serialize database (data too large or circular reference).', 'error');
  else showToast("Failed to compute backup checksum.", "error");
});
} catch(_err) { showToast("Failed to export database.", "error"); }
}, [activeCompanyId, companies, exportModalState, showToast, setExportModalState]);

  const exportBulkToExcel = useCallback(async (invoices: Invoice[]) => {
    if (!invoices || invoices.length === 0) { showToast('No invoices selected for bulk export.', 'error'); return; }
    setIsExporting(true);
    showToast(`Exporting ${invoices.length} invoices to Excel...`, 'info');
    try {
      const ExcelJS = (await import('exceljs')).default;
      const wb = new ExcelJS.Workbook(); wb.creator = 'SmartBILL'; wb.created = new Date();
      const summarySheet = wb.addWorksheet('Summary', { views: [{ showGridLines: false }] });
      summarySheet.columns = [
        { header: 'Invoice No.', width: 20 }, { header: 'Date', width: 14 },
        { header: 'Party', width: 30 }, { header: 'Amount', width: 15 }, { header: 'Status', width: 12 },
      ];
      summarySheet.getRow(1).font = { bold: true };
      const takenSheetNames = new Set<string>(['Summary']);
      invoices.slice(0, 30).forEach((inv, i) => {
        const t = inv._totals || getCachedTotals(inv);
        summarySheet.addRow([inv.invoiceNumber || 'Draft', formatDate(inv.date), inv.buyerName || '—', t.grandTotal, t.status]);
        let sheetName = Array.from(inv.invoiceNumber || 'Draft').slice(0, 28).join('').replace(/[[\]*?/\\:]/g, '_') || `Inv${i + 1}`;
        for (let n = 2; takenSheetNames.has(sheetName); n++) sheetName = `${sheetName}_${n}`;
        takenSheetNames.add(sheetName);
        const ws = wb.addWorksheet(sheetName, { views: [{ showGridLines: false }] });
        ws.columns = [
          { header: 'No.', width: 5 }, { header: 'Description', width: 32 }, { header: 'HSN', width: 12 },
          { header: 'Qty', width: 8 }, { header: 'Price', width: 12 }, { header: 'Amount', width: 14 },
        ];
        ws.getCell('A1').value = `Invoice: ${inv.invoiceNumber || 'Draft'}`;
        ws.getCell('A1').font = { bold: true, size: 14 };
        ws.getCell('A2').value = `Date: ${formatDate(inv.date)}`;
        ws.getCell('A3').value = `Party: ${inv.buyerName || '—'}`;
        (inv.items || []).forEach((item: InvoiceItem, idx: number) => {
          const row = ws.addRow([idx + 1, item.description || '', item.hsn || '', safeNum(item.quantity), safeNum(item.price), safeNum(item.quantity) * safeNum(item.price)]);
          row.getCell(6).numFmt = '0.00';
        });
        ws.addRow([]);
        const totalRow = ws.addRow(['', '', '', '', 'Grand Total:', t.grandTotal]);
        totalRow.getCell(6).numFmt = '0.00';
        totalRow.font = { bold: true };
      });
      const buffer = await wb.xlsx.writeBuffer();
      const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const url = URL.createObjectURL(blob);
      const dlNode = document.createElement('a');
      dlNode.setAttribute('href', url);
      dlNode.setAttribute('download', `SmartBILL_Bulk_Export_${new Date().toISOString().split('T')[0]}.xlsx`);
      document.body.appendChild(dlNode); dlNode.click(); dlNode.remove();
      URL.revokeObjectURL(url);
      showToast(`Exported ${Math.min(invoices.length, 30)} invoices to Excel.`, 'success');
      if (invoices.length > 30) {
        showToast(`Only 30 of ${invoices.length} selected invoices were exported — bulk export caps at 30. Export in smaller batches for the rest.`, 'warning');
      }
    } catch (err) {
      console.error('Bulk Excel export failed:', err);
      showToast('Failed to export bulk Excel.', 'error');
    } finally { setIsExporting(false); }
  }, [showToast, setIsExporting]);

  return { handleExportLedgerToCSV, exportToExcel, handleExportDatabase, exportBulkToExcel };
}
