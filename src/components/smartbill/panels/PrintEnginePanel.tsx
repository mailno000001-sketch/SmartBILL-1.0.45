'use client';
import React, { useMemo } from 'react';
import QRCode from 'qrcode';

import { formatCurrency, formatDate, safeNum, convertNumberToWords, todayISO, printPaletteVars } from '@/utils';
import type {
  Company,
  Invoice,
  InvoiceItem,
  InvoiceTotals,
} from '@/types';

export interface AccountLedgerStatementParty {
  name: string;
  address: string;
  gstNo?: string;
}

export interface AccountLedgerStatementTransaction {
  id: string;
  date: string;
  invoiceNumber: string;
  grandTotal: number;
  amountPaid: number;
  balance: number;
  status: string;
  currency?: string;
}

export interface AccountLedgerStatementData {
  party: AccountLedgerStatementParty;
  transactions: AccountLedgerStatementTransaction[];
  totals: { grandTotal: number; amountPaid: number; balance: number };
  currency?: string;
}

export interface PrintEngineCtx {
  companies: Record<string, Company>;
  activeCompany: Company;
  previewMode: string;
}

function qrSvgDataUrl(value: string, size: number): string {
  try {
    const qr = QRCode.create(value, { errorCorrectionLevel: 'M' });
    const count = qr.modules.size;
    const data = qr.modules.data as unknown as Uint8Array;
    let path = '';
    for (let y = 0; y < count; y++) {
      for (let x = 0; x < count; x++) {
        if (data[y * count + x]) path += `M${x} ${y}h1v1h-1z`;
      }
    }
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${count} ${count}" width="${size}" height="${size}" shape-rendering="crispEdges"><rect width="${count}" height="${count}" fill="#ffffff"/><path d="${path}" fill="#000000"/></svg>`;
    return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  } catch {
    return '';
  }
}
function RealQR({ value, size }: { value: string; size: number }) {
  const dataUrl = useMemo(() => qrSvgDataUrl(value, size), [value, size]);
  if (!dataUrl) {
    return <div style={{ width: size, height: size }} className="border border-border rounded bg-muted shrink-0" aria-label="QR code unavailable" />;
  }
  return (
    /* eslint-disable-next-line @next/next/no-img-element */
    <img
      src={dataUrl}
      width={size}
      height={size}
      alt={`QR code for IRN: ${value}`}
      className="border border-border rounded shrink-0"
      aria-label={`QR code encoding IRN ${value}`}
    />
  );
}

export function renderSingleInvoicePageMarkup(
  activeInvoice: Invoice,
  totalsData: InvoiceTotals,
  pageItemsArray: InvoiceItem[],
  pageIndex: number,
  totalPagesCount: number,
  ctx: PrintEngineCtx,
) {
  const { companies, activeCompany, previewMode } = ctx;
if (!activeInvoice || !totalsData) return null;
const sellerCompany = Object.values(companies).find((c: Company) => c.name === activeInvoice.sellerName) || activeCompany;
const isCompositionInvoice = !!(sellerCompany?.isCompositionDealer && activeInvoice.transactionType !== 'purchase' && activeInvoice.transactionType !== 'debit_note' && activeInvoice.transactionType !== 'quotation' && activeInvoice.transactionType !== 'challan' && previewMode !== 'consolidated' && previewMode !== 'statement');
const showCessCol = (activeInvoice.columns?.cess ?? true) && (activeInvoice.items || []).some((it: InvoiceItem) => safeNum(it.cessRate) > 0);
const showLogo = activeInvoice.logoMode !== 'without' && !!activeInvoice.logo;
const watermarkOpacity = Math.min(20, Math.max(0, safeNum(activeInvoice.watermarkOpacity)));
const showWatermark = !!activeInvoice.logo && watermarkOpacity > 0;
const hasSellerIdentity = !!(activeInvoice.sellerName || activeInvoice.sellerAddress || activeInvoice.sellerGst || (activeInvoice.fields?.pan !== false && activeInvoice.sellerPan) || (activeInvoice.fields?.udyam !== false && activeInvoice.sellerUdyam));
const paletteStyle = printPaletteVars(activeInvoice.logoColor) as React.CSSProperties;
const headingFor = (cont = false) => {
if (previewMode === 'consolidated') return cont ? 'STATEMENT (Cont.)' : 'STATEMENT';
const tt = activeInvoice.transactionType;
if (tt === 'purchase') return cont ? 'PURCHASE BILL (Cont.)' : 'PURCHASE BILL';
if (tt === 'credit_note') return cont ? 'CREDIT NOTE (Cont.)' : 'CREDIT NOTE';
if (tt === 'debit_note') return cont ? 'DEBIT NOTE (Cont.)' : 'DEBIT NOTE';
if (tt === 'quotation') return cont ? 'QUOTATION (Cont.)' : 'QUOTATION';
if (tt === 'challan') return cont ? 'DELIVERY CHALLAN (Cont.)' : 'DELIVERY CHALLAN';
return cont ? (isCompositionInvoice ? 'COMPOSITION TAX INVOICE (Cont.)' : 'INVOICE (Cont.)') : (isCompositionInvoice ? 'COMPOSITION TAX INVOICE' : 'INVOICE');
};
return (
<div className="a4-page relative flex flex-col bg-card text-foreground break-inside-avoid" style={paletteStyle}>

{showWatermark && (
  <div className="a4-watermark" aria-hidden="true" style={{ opacity: watermarkOpacity / 100 }}>

    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src={activeInvoice.logo!} alt="" />
  </div>
)}

{pageIndex === 0 ? (
<>
<div className="flex justify-between items-start pb-3 shrink-0">
<div className="max-w-[55%]">

<h1 className="a4-doc-title text-2xl font-bold uppercase tracking-wider mb-0.5">{headingFor(false)}</h1>
<div className="flex items-center gap-3 text-xs">

<span className="text-muted-foreground">No: <span className="font-bold text-foreground">{activeInvoice.invoiceNumber || 'Draft'}</span></span>
{activeInvoice.date && <><span className="text-muted-foreground">|</span><span className="text-muted-foreground">Date: <span className="font-semibold text-foreground tabular-nums">{formatDate(activeInvoice.date)}</span></span></>}
{activeInvoice.dueDate && <><span className="text-muted-foreground">|</span><span className="text-muted-foreground">Due: <span className="font-semibold text-foreground tabular-nums">{formatDate(activeInvoice.dueDate)}</span></span></>}
</div>
{activeInvoice.poNumber && <p className="text-muted-foreground text-xs mt-0.5 font-medium">PO Ref: <span className="font-semibold text-muted-foreground">{activeInvoice.poNumber}</span></p>}
{String(activeInvoice.reverseCharge).toLowerCase() === 'yes' && <p className="text-muted-foreground text-xs font-bold mt-1 uppercase tracking-wider border border-border inline-block px-1.5 py-0.5 rounded">Reverse Charge: YES</p>}
{isCompositionInvoice && <p className="a4-comp-badge text-xs font-bold mt-1 uppercase tracking-wider inline-block px-1.5 py-0.5 rounded">Composition Dealer — Not eligible to collect Tax</p>}
</div>
<div className="mt-0 max-w-[45%]">

{(showLogo || hasSellerIdentity) && (
<div className="flex items-center justify-end gap-3">
{hasSellerIdentity && (
<div className="text-right break-words min-w-0 flex-1">

{activeInvoice.sellerName && <h2 className="text-base font-bold text-foreground mb-0.5">{activeInvoice.sellerName}</h2>}
{activeInvoice.sellerAddress && <p className="text-muted-foreground whitespace-normal break-words text-xs leading-snug font-medium">{activeInvoice.sellerAddress}</p>}
{activeInvoice.sellerGst && <p className="text-muted-foreground font-semibold text-xs mt-0.5">GSTIN: {activeInvoice.sellerGst}</p>}
{(activeInvoice.fields?.pan !== false && activeInvoice.sellerPan) || (activeInvoice.fields?.udyam !== false && activeInvoice.sellerUdyam) ? (
<div className="flex items-center justify-end gap-2 text-xs mt-0.5">
{activeInvoice.fields?.pan !== false && activeInvoice.sellerPan && <span className="text-muted-foreground">PAN: <span className="font-semibold text-muted-foreground">{activeInvoice.sellerPan}</span></span>}
{activeInvoice.fields?.udyam !== false && activeInvoice.sellerUdyam && <span className="text-muted-foreground">Udyam: <span className="font-semibold text-muted-foreground">{activeInvoice.sellerUdyam}</span></span>}
</div>
) : null}
</div>
)}
{showLogo && <img src={activeInvoice.logo!} alt="Logo" className="h-16 w-auto max-w-[168px] object-contain shrink-0" /* eslint-disable-line @next/next/no-img-element -- data: URL logo in print sheet */ />}
</div>
)}
{activeInvoice.irn && (
<div className="mt-1.5 flex items-start justify-end gap-1.5 border-t border-border pt-1">
<div className="text-right">
<p className="text-xs font-bold text-muted-foreground uppercase tracking-widest mb-0">E-Invoice IRN</p>
<p className="font-mono text-xs text-foreground font-semibold break-all max-w-[160px]">{activeInvoice.irn}</p>
</div>

<RealQR value={(activeInvoice as Invoice & { signedQrCode?: string }).signedQrCode || activeInvoice.irn} size={80} />
</div>
)}
</div>
</div>

</>
) : (
<div className="flex justify-between items-end border-b border-border pb-1.5 mb-2 shrink-0">
<div>
<h2 className="text-base font-bold text-foreground uppercase tracking-wider">{headingFor(true)}</h2>
<p className="text-muted-foreground text-xs font-semibold">No: <span className="font-bold text-foreground">{activeInvoice.invoiceNumber || 'Draft'}</span></p>
</div>
<div className="text-right">{activeInvoice.sellerName && <p className="text-xs font-bold text-muted-foreground">{activeInvoice.sellerName}</p>}</div>
</div>
)}
{pageIndex === 0 && (
<div className="mb-3 flex justify-between items-start shrink-0">
<div className="max-w-[55%] a4-party-card">
<h3 className="text-xs font-bold text-muted-foreground uppercase tracking-widest mb-0.5">Billed To</h3>

{activeInvoice.buyerName && <h2 className="text-sm font-bold text-foreground">{activeInvoice.buyerName}</h2>}
{activeInvoice.buyerAddress && <p className="text-muted-foreground whitespace-normal mt-0.5 max-w-[260px] break-words text-xs leading-snug font-medium">{activeInvoice.buyerAddress}</p>}
{activeInvoice.buyerGst && <p className="text-muted-foreground font-semibold text-xs mt-0.5">GSTIN: {activeInvoice.buyerGst}</p>}
{(activeInvoice.fields?.pan !== false && activeInvoice.buyerPan) || (activeInvoice.fields?.udyam !== false && activeInvoice.buyerUdyam) ? (
<div className="flex items-center gap-2 text-xs mt-0.5">
{activeInvoice.fields?.pan !== false && activeInvoice.buyerPan && <span className="text-muted-foreground">PAN: <span className="font-semibold text-muted-foreground">{activeInvoice.buyerPan}</span></span>}
{activeInvoice.fields?.udyam !== false && activeInvoice.buyerUdyam && <span className="text-muted-foreground">Udyam: <span className="font-semibold text-muted-foreground">{activeInvoice.buyerUdyam}</span></span>}
</div>
) : null}
{activeInvoice.fields?.placeOfSupply !== false && activeInvoice.placeOfSupply && <p className="text-muted-foreground font-medium text-xs mt-0.5">Place of Supply: {activeInvoice.placeOfSupply}</p>}
</div>
<div className="text-right text-xs text-muted-foreground max-w-[45%] break-words space-y-0.5">
{activeInvoice.fields?.modeOfTransport !== false && activeInvoice.modeOfTransport && <p>Mode: <span className="font-semibold text-foreground">{activeInvoice.modeOfTransport}</span></p>}
{activeInvoice.vehicleNo && <p>Vehicle: <span className="font-semibold text-foreground">{activeInvoice.vehicleNo}</span></p>}
{activeInvoice.ewayBillNo && <p>E-Way: <span className="font-semibold text-foreground">{activeInvoice.ewayBillNo}</span></p>}
{activeInvoice.batchNo && <p>Batch: <span className="font-semibold text-foreground font-mono">{activeInvoice.batchNo}</span></p>}
</div>
</div>
)}
<div className="flex-1 w-full flex flex-col mb-1 overflow-hidden">
<table className="w-full text-left border-collapse text-xs border-x border-border" aria-label="Invoice line items">
<thead className="table-header-group">
<tr className="a4-table-head border-y border-border">
<th scope="col" className="px-1.5 py-1.5 border-r border-border font-bold text-center w-[4%] whitespace-nowrap">#</th>
<th scope="col" className="px-1.5 py-1.5 border-r border-border font-bold w-auto">Description</th>
{(activeInvoice.columns?.hsn ?? true) && <th scope="col" className="px-1.5 py-1.5 border-r border-border font-bold text-center w-[9%] whitespace-nowrap">HSN/SAC</th>}
<th scope="col" className="px-1.5 py-1.5 border-r border-border font-bold text-center w-[5%] whitespace-nowrap">Qty</th>
{(activeInvoice.columns?.unit ?? true) && <th scope="col" className="px-1.5 py-1.5 border-r border-border font-bold text-center w-[5%] whitespace-nowrap">Unit</th>}
<th scope="col" className="px-1.5 py-1.5 border-r border-border font-bold text-right w-[9%] whitespace-nowrap">Price</th>
{(activeInvoice.columns?.cgst ?? true) && <th scope="col" className="px-1.5 py-1.5 border-r border-border font-bold text-center w-[5%] whitespace-nowrap">CGST%</th>}
{(activeInvoice.columns?.sgst ?? true) && <th scope="col" className="px-1.5 py-1.5 border-r border-border font-bold text-center w-[5%] whitespace-nowrap">SGST%</th>}
{(activeInvoice.columns?.igst ?? true) && <th scope="col" className="px-1.5 py-1.5 border-r border-border font-bold text-center w-[5%] whitespace-nowrap">IGST%</th>}
{showCessCol && <th scope="col" className="px-1.5 py-1.5 border-r border-border font-bold text-center w-[4%] whitespace-nowrap">Cess%</th>}
<th scope="col" className="px-1.5 py-1.5 font-bold text-right w-[10%] whitespace-nowrap">Amount</th>
</tr>
</thead>
<tbody className="text-foreground">
{pageItemsArray.length === 0 ? (
<tr><td colSpan={(activeInvoice.columns?.hsn !== false ? 1 : 0) + (activeInvoice.columns?.unit !== false ? 1 : 0) + (activeInvoice.columns?.cgst !== false ? 1 : 0) + (activeInvoice.columns?.sgst !== false ? 1 : 0) + (activeInvoice.columns?.igst !== false ? 1 : 0) + (showCessCol ? 1 : 0) + 5} className="w-full py-3 border-b border-border text-center text-muted-foreground italic font-medium">No items added.</td></tr>
) : (
pageItemsArray.map((item) => (
<tr key={item.originalIndex} className={`border-b border-border break-inside-avoid ${(item.originalIndex ?? 1) % 2 === 0 ? 'a4-row-alt' : ''}`}>
<td className="px-1.5 py-1 border-r border-border text-center text-muted-foreground font-medium align-top whitespace-nowrap tabular-nums">{item.originalIndex}</td>
<td className="px-1.5 py-1 border-r border-border font-medium align-top break-words whitespace-normal">{(item.description || '')}</td>
{(activeInvoice.columns?.hsn ?? true) && <td className="px-1.5 py-1 border-r border-border text-center font-medium align-top whitespace-nowrap tabular-nums">{item.hsn}</td>}
<td className="px-1.5 py-1 border-r border-border text-center font-medium align-top whitespace-nowrap tabular-nums">{item.quantity}</td>
{(activeInvoice.columns?.unit ?? true) && <td className="px-1.5 py-1 border-r border-border text-center text-muted-foreground font-medium align-top whitespace-nowrap tabular-nums">{item.unit || ''}</td>}
<td className="px-1.5 py-1 border-r border-border text-right font-medium align-top whitespace-nowrap tabular-nums">{formatCurrency(safeNum(item.price))}</td>

{(activeInvoice.columns?.cgst ?? true) && <td className="px-1.5 py-1 border-r border-border text-center text-muted-foreground font-medium align-top whitespace-nowrap tabular-nums">{item.cgst || ''}</td>}
{(activeInvoice.columns?.sgst ?? true) && <td className="px-1.5 py-1 border-r border-border text-center text-muted-foreground font-medium align-top whitespace-nowrap tabular-nums">{item.sgst || ''}</td>}
{(activeInvoice.columns?.igst ?? true) && <td className="px-1.5 py-1 border-r border-border text-center text-muted-foreground font-medium align-top whitespace-nowrap tabular-nums">{item.igst || ''}</td>}

{showCessCol && <td className="px-1.5 py-1 border-r border-border text-center text-muted-foreground font-medium align-top whitespace-nowrap tabular-nums">{safeNum(item.cessRate) > 0 ? safeNum(item.cessRate) : ''}</td>}
<td className="px-1.5 py-1 text-right font-semibold align-top whitespace-nowrap tabular-nums">{formatCurrency(item.manualTotal && safeNum(item.manualTotal) !== 0 && safeNum(item.manualTotal) > 0 ? safeNum(item.manualTotal) : safeNum(item.quantity) * safeNum(item.price))}</td>
</tr>
))
)}
</tbody>
</table>
</div>
{pageIndex === totalPagesCount - 1 && (
<div className="shrink-0 flex flex-row justify-between border-t-2 border-foreground pt-2 gap-4 break-inside-avoid">
<div className="w-1/2 pr-2 space-y-1.5">
{activeInvoice.notes && (<div><h4 className="text-xs font-bold text-muted-foreground uppercase tracking-widest mb-0.5">Notes</h4><p className="text-muted-foreground text-xs whitespace-normal break-words leading-snug font-medium">{activeInvoice.notes}</p></div>)}
{activeInvoice.bankDetails && (<div><h4 className="text-xs font-bold text-muted-foreground uppercase tracking-widest mb-0.5">Bank Details</h4><p className="text-muted-foreground text-xs whitespace-normal break-words leading-snug font-medium">{activeInvoice.bankDetails}</p></div>)}
{activeInvoice.terms && (<div><h4 className="text-xs font-bold text-muted-foreground uppercase tracking-widest mb-0.5">Terms & Conditions</h4><p className="text-muted-foreground text-xs whitespace-normal break-words leading-snug font-medium">{activeInvoice.terms}</p></div>)}
</div>
<div className="w-1/2 pl-2 text-xs text-muted-foreground">
<div className="flex justify-between py-0.5 font-medium"><span>Subtotal</span><span className="text-foreground font-semibold tabular-nums">{formatCurrency(totalsData.subTotal)}</span></div>
{activeInvoice.fields?.discount !== false && totalsData.discountAmount > 0 && <div className="flex justify-between py-0.5 font-medium"><span>Discount {activeInvoice.discountType === 'percentage' ? `(${activeInvoice.discount}%)` : ''}</span><span className="text-foreground font-semibold tabular-nums">-{formatCurrency(totalsData.discountAmount)}</span></div>}

{(activeInvoice.fields as { packingCharges?: boolean } | undefined)?.packingCharges !== false && safeNum(totalsData.packingCharges) > 0 && <div className="flex justify-between py-0.5 font-medium"><span>Packing Charges (Taxable)</span><span className="text-foreground font-semibold tabular-nums">+{formatCurrency(safeNum(totalsData.packingCharges))}</span></div>}
{totalsData.totalCgst > 0 && <div className="flex justify-between py-0.5 font-medium"><span>Total CGST</span><span className="text-foreground font-semibold tabular-nums">{formatCurrency(totalsData.totalCgst)}</span></div>}
{totalsData.totalSgst > 0 && <div className="flex justify-between py-0.5 font-medium"><span>Total SGST</span><span className="text-foreground font-semibold tabular-nums">{formatCurrency(totalsData.totalSgst)}</span></div>}
{totalsData.totalIgst > 0 && <div className="flex justify-between py-0.5 font-medium"><span>Total IGST</span><span className="text-foreground font-semibold tabular-nums">{formatCurrency(totalsData.totalIgst)}</span></div>}

{safeNum(totalsData.totalCess) > 0 && <div className="flex justify-between py-0.5 font-medium"><span>Cess</span><span className="text-foreground font-semibold tabular-nums">+{formatCurrency(safeNum(totalsData.totalCess))}</span></div>}
{activeInvoice.fields?.insurance !== false && totalsData.insurance > 0 && <div className="flex justify-between py-0.5 font-medium"><span>Freight Charges (Non-Taxable)</span><span className="text-foreground font-semibold tabular-nums">{formatCurrency(totalsData.insurance)}</span></div>}
{activeInvoice.fields?.tcs !== false && totalsData.tcsAmount > 0 && <div className="flex justify-between py-0.5 font-medium"><span>TCS {activeInvoice.tcsType === 'percentage' ? `@ ${totalsData.tcsRate}%` : ''}</span><span className="text-foreground font-semibold tabular-nums">{formatCurrency(totalsData.tcsAmount)}</span></div>}

{totalsData.tdsAmount > 0 && <div className="flex justify-between py-0.5 font-medium text-destructive"><span>TDS u/s 51 ({totalsData.tdsRate}%) — to be deducted by buyer from payment (not in Grand Total)</span><span className="font-semibold tabular-nums">{formatCurrency(totalsData.tdsAmount)}</span></div>}
{totalsData.roundOff !== 0 && <div className="flex justify-between py-0.5 font-medium"><span>Rounding Off</span><span className="text-foreground font-semibold tabular-nums">{totalsData.roundOff > 0 ? '+' : ''}{formatCurrency(totalsData.roundOff)}</span></div>}
<div className="a4-total-row flex justify-between items-center py-1.5 px-2.5 rounded-md mt-1.5"><span className="text-xs font-bold">Grand Total</span><span className="text-xs font-bold tabular-nums">{formatCurrency(totalsData.grandTotal)}</span></div>
{totalsData.isRCM && totalsData.rcmAmount > 0 && <div className="flex justify-between py-0.5 text-[var(--sb-warning-ink)] font-semibold border-t border-[color-mix(in_oklch,var(--sb-warning)_20%,transparent)]"><span>Tax Payable by Recipient (RCM)</span><span className="tabular-nums">{formatCurrency(totalsData.rcmAmount)}</span></div>}
{totalsData.amountPaid > 0 && <div className="flex justify-between py-0.5 font-medium"><span>Amount Paid</span><span className="text-foreground font-semibold tabular-nums">{formatCurrency(totalsData.amountPaid)}</span></div>}
<div className="mt-1 text-xs text-muted-foreground italic border-t border-border pt-1 text-right break-words whitespace-normal">Amount in Words: <span className="font-medium text-muted-foreground not-italic">{(() => {  const words = convertNumberToWords(totalsData.grandTotal); const cur = (activeInvoice as Invoice & { currency?: string }).currency; if (!cur || cur === 'INR') return words; return words.replace(/\bRupees\b/g, cur).replace(/\bPaise\b/g, 'Paise'); })()}</span></div>
</div>
</div>
)}
<div className="shrink-0 mt-auto pt-3 flex flex-col w-full break-inside-avoid">
{pageIndex === totalPagesCount - 1 && (
<div className="flex justify-between items-end mb-1.5">
<div className="w-2/3 pr-3">
{activeInvoice.showDeclaration && <p className="text-xs text-muted-foreground font-medium italic border-t border-border pt-1 break-words">Declaration: Received the above goods in good condition & order along with transporter's copy of invoice.</p>}
</div>
<div className="text-center w-40 shrink-0">
<div className="border-b border-border h-8 mb-1"></div>
<p className="text-xs font-bold text-foreground">Authorized Signatory</p>
{activeInvoice.sellerName && <p className="text-xs text-muted-foreground font-medium break-words">For {activeInvoice.sellerName}</p>}
</div>
</div>
)}
<div className="flex justify-between items-center text-muted-foreground text-xs border-t border-border pt-1 font-medium">
<span>{activeInvoice.dispatchStatus && activeInvoice.dispatchStatus !== 'Not Dispatched' ? <span>Dispatch: <span className="font-bold text-muted-foreground">{activeInvoice.dispatchStatus}</span>{activeInvoice.dispatchedOn && <span> on {formatDate(activeInvoice.dispatchedOn)}</span>}{activeInvoice.deliveredOn && <span> · Delivered {formatDate(activeInvoice.deliveredOn)}</span>}</span> : <span>Computer-generated document.</span>}{activeInvoice.irn && <span className="ml-1.5 text-muted-foreground">· Ack: <span className="font-semibold text-muted-foreground">{activeInvoice.ackNo || '—'}</span>{activeInvoice.ackDate && <span> | {formatDate(activeInvoice.ackDate)}</span>}</span>}</span>
<span className="font-semibold text-muted-foreground tabular-nums">Page {pageIndex + 1} of {totalPagesCount}</span>
</div>
</div>
</div>
);
}

export function renderAccountLedgerStatementMarkup(statementData: unknown, activeCompany: Company) {
if(!statementData) return null;
const { party, transactions, totals } = statementData as AccountLedgerStatementData;
const ITEMS_PER_PAGE = 20; const pages: AccountLedgerStatementTransaction[][] = [];
for (let i = 0; i < transactions.length; i += ITEMS_PER_PAGE) pages.push(transactions.slice(i, i + ITEMS_PER_PAGE));
if (pages.length === 0) pages.push([]);
return pages.map((txPage, pageIndex) => (
<div key={pageIndex} className="a4-page relative flex flex-col bg-card text-foreground break-inside-avoid">
{pageIndex === 0 && (
<div className="shrink-0">
<div className="flex justify-between items-start pb-4 mb-2">
<div className="max-w-[50%]">

{activeCompany.logo && <img src={activeCompany.logo} alt="Logo" className="h-16 object-contain mb-2" /> /* eslint-disable-line @next/next/no-img-element -- data: URL logo in print sheet */}
<h1 className="a4-doc-title text-2xl font-bold uppercase tracking-widest mb-1">STATEMENT OF ACCOUNT</h1>
<p className="text-muted-foreground text-sm font-medium tabular-nums">Statement Date: {formatDate(todayISO())}</p>
<p className="text-[var(--sb-info-ink)] text-xs font-bold mt-1 uppercase tracking-wider">Running Account Ledger</p>
</div>
<div className="text-right mt-1 max-w-[50%] break-words">
<h2 className="text-lg font-bold text-foreground mb-1">{activeCompany.name}</h2>
<p className="text-muted-foreground whitespace-normal break-words text-xs leading-5 font-medium">{activeCompany.address}</p>
{activeCompany.gstNo && <p className="text-muted-foreground font-semibold text-xs mt-1.5">GSTIN: {activeCompany.gstNo}</p>}
{activeCompany.panNo && <p className="text-muted-foreground font-medium text-xs mt-1">PAN: {activeCompany.panNo}</p>}
</div>
</div>

<div className="mb-6 flex justify-between items-start">
<div className="max-w-[50%]">
<h3 className="text-xs font-bold text-muted-foreground uppercase tracking-widest mb-1">Account Holder / Party:</h3>
<h2 className="text-base font-bold text-foreground">{party.name}</h2>
<p className="text-muted-foreground whitespace-normal mt-1 max-w-[280px] text-xs leading-5 font-medium break-words">{party.address}</p>
{party.gstNo && <p className="text-muted-foreground font-semibold text-xs mt-1.5">GSTIN: {party.gstNo}</p>}
</div>
<div className="text-right a4-warn-card border border-border p-3.5 rounded-xl max-w-xs">
<span className="text-xs font-bold text-muted-foreground uppercase tracking-widest block mb-1">Total Outstanding Due</span>
<span className="text-xl font-bold text-destructive tabular-nums">{formatCurrency(totals.balance)}</span>
</div>
</div>
</div>
)}
{pageIndex > 0 && (
<div className="shrink-0 flex justify-between items-end border-b border-border pb-2 mb-4">
<div>
<h2 className="text-xl font-bold text-foreground uppercase tracking-widest">STATEMENT (Cont.)</h2>
<p className="text-muted-foreground text-xs font-semibold">Account: <span className="font-bold text-foreground">{party.name}</span></p>
</div>
<div className="text-right"><p className="text-xs font-bold text-muted-foreground">{activeCompany.name}</p></div>
</div>
)}
<div className="flex-1 w-full flex flex-col mb-4 overflow-hidden">
<table className="w-full text-left border-collapse text-xs border-x border-border" aria-label="Payment history">
<thead className="table-header-group">
<tr className="a4-table-head border-y border-border">
<th scope="col" className="px-2 py-2 border-r border-border font-semibold text-center w-[10%] whitespace-nowrap">Date</th>
<th scope="col" className="px-2 py-2 border-r border-border font-semibold w-auto">Doc/Invoice No.</th>
<th scope="col" className="px-2 py-2 border-r border-border font-semibold text-right w-[15%] whitespace-nowrap">Billed Amt</th>
<th scope="col" className="px-2 py-2 border-r border-border font-semibold text-right w-[15%] whitespace-nowrap">Received Amt</th>
<th scope="col" className="px-2 py-2 border-r border-border font-semibold text-right w-[15%] whitespace-nowrap">Balance Due</th>
<th scope="col" className="px-2 py-2 font-semibold text-center w-[10%] whitespace-nowrap">Status</th>
</tr>
</thead>
<tbody>
{txPage.length === 0 ? (
<tr><td colSpan={6} className="py-6 border-b border-border w-full text-center text-muted-foreground italic font-medium align-top">No historical billing found for this party.</td></tr>
) : (
<React.Fragment>
{txPage.map((tx, idx) => (
<tr key={tx.id || idx} className={`border-b border-border break-inside-avoid ${idx % 2 === 1 ? 'a4-row-alt' : ''}`}>
<td className="px-2 py-2 border-r border-border text-muted-foreground font-medium text-center align-top whitespace-nowrap tabular-nums">{formatDate(tx.date)}</td>
<td className="px-2 py-2 border-r border-border font-semibold text-foreground align-top break-words whitespace-normal">{tx.invoiceNumber}</td>
<td className="px-2 py-2 border-r border-border text-right text-foreground font-medium align-top whitespace-nowrap tabular-nums">{formatCurrency(tx.grandTotal)}</td>
<td className="px-2 py-2 border-r border-border text-right text-primary font-semibold align-top whitespace-nowrap tabular-nums">{formatCurrency(tx.amountPaid)}</td>
<td className="px-2 py-2 border-r border-border text-right text-destructive font-semibold align-top whitespace-nowrap tabular-nums">{formatCurrency(tx.balance)}</td>
<td className="px-2 py-2 text-center align-top whitespace-nowrap">
<span className={`px-2 py-1 rounded text-xs font-bold uppercase tracking-wider inline-block border ${tx.status === 'Paid' ? 'badge-success-strong border-primary/20' : tx.status === 'Partial' ? 'badge-warning-strong border-[color-mix(in_oklch,var(--sb-warning)_20%,transparent)]' : 'badge-danger-strong'}`}>{tx.status}</span>
</td>
</tr>
))}
</React.Fragment>
)}
</tbody>
</table>
</div>
{pageIndex === pages.length - 1 && (
<div className="shrink-0 mt-4 flex flex-row justify-between border-t border-border pt-3 gap-6 break-inside-avoid">
<div className="w-1/2 pr-4">
<h4 className="text-xs font-bold text-muted-foreground uppercase tracking-widest mb-1.5">Statement Terms & Disclaimers</h4>
<p className="text-muted-foreground text-xs leading-5 font-medium whitespace-normal break-words">Please review this statement running ledger closely. If there are any discrepancies in payments recorded or missing transaction claims, kindly report them to us within 10 days of receipt.</p>
{activeCompany.bankDetails && (
<div className="mt-3 bg-muted border border-border p-2.5 rounded-lg">
<span className="text-xs font-bold text-muted-foreground uppercase tracking-widest block mb-1">Bank Payment Routing Details</span>
<p className="text-xs text-muted-foreground whitespace-normal font-medium break-words">{activeCompany.bankDetails}</p>
</div>
)}
</div>
<div className="w-1/2 pl-4 text-xs text-muted-foreground">
<div className="flex justify-between py-1 font-medium"><span>Cumulative Billing</span><span className="text-foreground font-semibold tabular-nums">{formatCurrency(totals.grandTotal)}</span></div>
<div className="flex justify-between py-1 font-medium"><span>Total Receipts</span><span className="text-primary font-semibold tabular-nums">{formatCurrency(totals.amountPaid)}</span></div>
<div className="flex justify-between items-center py-2 mt-1.5 px-2.5 rounded-md text-sm a4-total-row">
<span className="font-bold">Total Outstanding</span>
<span className="font-bold text-destructive tabular-nums">{formatCurrency(totals.balance)}</span>
</div>
<div className="mt-2 text-xs text-muted-foreground italic border-t border-border pt-1.5 text-right break-words whitespace-normal">Balance in Words: <span className="font-medium text-muted-foreground not-italic">{convertNumberToWords(totals.balance)}</span></div>
</div>
</div>
)}
<div className="shrink-0 mt-auto pt-4 flex flex-col w-full break-inside-avoid">
{pageIndex === pages.length - 1 && (
<div className="flex justify-end mb-1">
<div className="text-center w-48 shrink-0">
<div className="border-b-2 border-border h-16 mb-2"></div>
<p className="text-xs font-bold text-foreground">{activeCompany.signatureTitle || 'Authorized Signatory'}</p>
<p className="text-xs text-muted-foreground font-bold break-words">For {activeCompany.name}</p>
</div>
</div>
)}
<div className="flex justify-between items-center text-muted-foreground text-xs border-t border-border pt-2 font-medium">
<span>Account Ledger Statement is computer-generated. No signature required.</span>
<span className="font-bold text-muted-foreground tabular-nums">Statement Page {pageIndex + 1} of {pages.length}</span>
</div>
</div>
</div>
));
}
