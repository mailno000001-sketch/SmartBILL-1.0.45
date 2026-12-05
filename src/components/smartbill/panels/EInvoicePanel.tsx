'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icons, DateInput, EmptyTableState } from '@/components/Common';
import { useFocusTrap } from '@/hooks';
import {
  safeNum,
  round2,
  formatCurrency,
  formatDate,
  getCachedTotals,
  isInterState,
  coerceItemTaxHeads,
  GST_RATE_CONFIG,
  isFreightTaxableInvoice,
  todayISO, formatDDMMYYYY, downloadJson, defaultGstFilingPeriod } from '@/utils';
import type { AuditAction, Company, Invoice, InvoiceItem, InvoiceTotals } from '@/types';
import { idb } from '@/services';
import ThemedSelect from '@/components/Common/ThemedSelect';

type LogActionFn = (_action: AuditAction, _entity: string, _entityId: string, _entityName: string, _details?: string) => void;
type ShowToastFn = (_msg: string, _type?: string, _opts?: { undoAction?: () => void; undoLabel?: string }) => void;

type EInvoiceEntry = Omit<Invoice, '_totals'> & {
  _totals?: InvoiceTotals;
  irnCancelled?: boolean;
  irnCancelReason?: string;
  irnCancelDate?: string;
};

type EInvoiceCompany = Company & {
  city?: string;
  pincode?: string | number;
};

interface EInvoiceModalState {
  invoiceId: string;
  invoice: EInvoiceEntry;
  irn: string;
  ackNo: string;
  ackDate: string;
}

interface EInvoiceCancelModalState {
  invoiceId: string;
  invoice: EInvoiceEntry;
  reason: string;
}

export interface EInvoicePanelProps {
  activeCompany: EInvoiceCompany | null;
  showToast: ShowToastFn;
  logAction?: LogActionFn;
}

const QR_PLACEHOLDER_SIZE = 21;

function qrHash(str: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
  }
  return h >>> 0;
}

function drawQrPlaceholder(canvas: HTMLCanvasElement, payload: string) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const size = canvas.width;
  const modules = QR_PLACEHOLDER_SIZE;
  const cell = Math.floor(size / modules);
  const pad = Math.floor((size - cell * modules) / 2);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#0f172a';
  let h = qrHash(payload || 'SMARTBILL-IRN');
  for (let y = 0; y < modules; y++) {
    for (let x = 0; x < modules; x++) {
      h = (h * 16777619) >>> 0;
      const inFinder =
        (x < 7 && y < 7) ||
        (x >= modules - 7 && y < 7) ||
        (x < 7 && y >= modules - 7);
      if (inFinder) continue;
      if ((h & 1) === 1) {
        ctx.fillRect(pad + x * cell, pad + y * cell, cell, cell);
      }
      h ^= (h >>> 3);
    }
  }
  const drawFinder = (ox: number, oy: number) => {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(pad + ox * cell, pad + oy * cell, 7 * cell, 7 * cell);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(pad + (ox + 1) * cell, pad + (oy + 1) * cell, 5 * cell, 5 * cell);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(pad + (ox + 2) * cell, pad + (oy + 2) * cell, 3 * cell, 3 * cell);
  };
  drawFinder(0, 0);
  drawFinder(modules - 7, 0);
  drawFinder(0, modules - 7);
}

const QrPlaceholder: React.FC<{ irn: string; size?: number }> = ({ irn, size = 128 }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    if (canvasRef.current) drawQrPlaceholder(canvasRef.current, irn);
  }, [irn, size]);
  return (
    <div className="flex flex-col items-center relative">
      <div className="relative" style={{ width: size, height: size }}>
        <canvas
          ref={canvasRef}
          width={size}
          height={size}
          className="border border-border rounded-lg bg-card shadow-sm"
          aria-label="e-Invoice QR placeholder"
        />

        <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden rounded-lg">
          <span className="block text-destructive font-extrabold text-xs uppercase tracking-widest bg-destructive/10 px-1.5 py-0.5 border border-destructive/30 rounded" style={{ transform: 'rotate(-30deg)' }} aria-hidden="true">PLACEHOLDER</span>
        </div>
      </div>
      <span className="mt-1 text-xs uppercase font-bold tracking-wider text-muted-foreground">
        QR Placeholder (not signed)
      </span>
    </div>
  );
};

const STATE_NAME_TO_CODE: Record<string, string> = {
  'andhra pradesh': '37', 'arunachal pradesh': '12', 'assam': '18', 'bihar': '10',
  'chhattisgarh': '22', 'goa': '30', 'gujarat': '24', 'haryana': '06',
  'himachal pradesh': '02', 'jharkhand': '20', 'karnataka': '29', 'kerala': '32',
  'madhya pradesh': '23', 'maharashtra': '27', 'manipur': '14', 'meghalaya': '17',
  'mizoram': '15', 'nagaland': '13', 'odisha': '21', 'punjab': '03',
  'rajasthan': '08', 'sikkim': '11', 'tamil nadu': '33', 'telangana': '36',
  'tripura': '16', 'uttar pradesh': '09', 'uttarakhand': '05', 'west bengal': '19',
  'andaman and nicobar islands': '35', 'chandigarh': '04', 'dadra and nagar haveli and daman and diu': '26',
  'delhi': '07', 'jammu and kashmir': '01', 'ladakh': '38', 'lakshadweep': '31',
  'puducherry': '34',
};

function coerceStateCode(pos: string, sellerGst?: string): string {
  const fallback = (sellerGst && sellerGst.length >= 2) ? sellerGst.substring(0, 2) : '27';
  const trimmed = String(pos || '').trim();
  if (!trimmed) return fallback;
  if (/^\d{2}$/.test(trimmed)) return trimmed;
  const code = STATE_NAME_TO_CODE[trimmed.toLowerCase()];
  if (code) return code;
  return trimmed.substring(0, 2).padStart(2, '0');
}

function parsePinFromAddress(address: string | undefined): number {
  if (!address) return 0;
  const match = String(address).match(/\b(\d{6})\b/);
  return match ? Number(match[1]) : 0;
}

function parseCityFromAddress(address: string | undefined): string {
  if (!address) return '';
  const lines = String(address).split(/[\n,]/).map(l => l.trim()).filter(Boolean);
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i];
    if (/\b\d{6}\b/.test(line)) continue;
    if (STATE_NAME_TO_CODE[line.toLowerCase()]) continue;
    return line.substring(0, 50);
  }
  return '';
}

export function buildEInvoiceJson(inv: EInvoiceEntry, activeCompany: EInvoiceCompany | null, irnMeta: { irn?: string; ackNo?: string; ackDate?: string }) {
  const t: InvoiceTotals = inv._totals || getCachedTotals(inv);
  const sellerGst = (inv.sellerGst || activeCompany?.gstNo || '').trim();
  const buyerGst = (inv.buyerGst || '').trim();
  const isRcm = ['yes', 'y', 'true', '1'].includes(String(inv.reverseCharge).toLowerCase());
  const interState: boolean | null = inv.placeOfSupply && inv.sellerGst ? isInterState(inv.sellerGst, inv.placeOfSupply) : null;
  const itemsGross = (inv.items || []).reduce((sum, it) => { sum += safeNum(it.manualTotal) !== 0 ? safeNum(it.manualTotal) : (safeNum(it.quantity) * safeNum(it.price)); return sum; }, 0);
  const factor = round2(itemsGross) !== 0 ? safeNum(t.taxableAmount) / round2(itemsGross) : 1;
  const clampRate = (r: number | undefined) => Math.max(0, Math.min(GST_RATE_CONFIG.GST_RATE_MAX, safeNum(r)));
  const items = (inv.items || []).map((it: InvoiceItem, idx: number) => {
    const qty = safeNum(it.quantity);
    const price = safeNum(it.price);
    const gross = safeNum(it.manualTotal) !== 0 ? safeNum(it.manualTotal) : (qty * price);
    const assAmt = round2(gross * factor);
    const c = coerceItemTaxHeads(interState, clampRate(it.cgst), clampRate(it.sgst), clampRate(it.igst));
    const cessRate = Math.max(0, safeNum(it.cessRate));
    const igstAmt = isRcm ? 0 : round2(assAmt * c.igst / 100);
    const cgstAmt = isRcm ? 0 : round2(assAmt * c.cgst / 100);
    const sgstAmt = isRcm ? 0 : round2(assAmt * c.sgst / 100);
    const cessAmt = isRcm ? 0 : round2(assAmt * cessRate / 100);
    return {
      SlNo: String(idx + 1),
      PrdDesc: String(it.description || '').substring(0, 300),
      HsnCd: String(it.hsn || ''),
      Qty: qty,
      Unit: String(it.unit || 'NOS'),
      UnitPrice: round2(price),
      TotAmt: round2(gross),
      Discount: 0,
      AssAmt: assAmt,
      GstRt: c.igst > 0 ? c.igst : (c.cgst + c.sgst),
      IgstAmt: igstAmt,
      CgstAmt: cgstAmt,
      SgstAmt: sgstAmt,
      CesRt: cessRate,
      CesAmt: cessAmt,
      CesNonAdvlAmt: 0,
      TotItemVal: round2(assAmt + igstAmt + cgstAmt + sgstAmt + cessAmt),
    };
  });

  const assVal = round2(safeNum(t.taxableAmount));
  const cgstVal = isRcm ? 0 : round2(safeNum(t.totalCgst));
  const sgstVal = isRcm ? 0 : round2(safeNum(t.totalSgst));
  const igstVal = isRcm ? 0 : round2(safeNum(t.totalIgst));
  const cesVal = isRcm ? 0 : round2(safeNum(t.totalCess));
  if (items.length > 0) {
    const itemAssSum = round2(items.reduce((s, it) => s + it.AssAmt, 0));
    if (Math.abs(itemAssSum - assVal) > 0.5) {
      console.warn(`[e-Invoice] Σ item AssAmt (${itemAssSum}) differs from ValDtls.AssVal (${assVal}) by more than ₹0.50 — absorbing the difference into the largest line so the payload ties.`);
      const diff = round2(assVal - itemAssSum);
      let maxI = 0;
      items.forEach((it, i) => { if (it.AssAmt > items[maxI].AssAmt) maxI = i; });
      items[maxI] = { ...items[maxI], AssAmt: round2(items[maxI].AssAmt + diff) };
    }
    const headerTax = round2(cgstVal + sgstVal + igstVal + cesVal);
    const itemTaxSum = round2(items.reduce((s, it) => s + it.IgstAmt + it.CgstAmt + it.SgstAmt + it.CesAmt, 0));
    if (Math.abs(itemTaxSum - headerTax) > 0.5) {
      console.warn(`[e-Invoice] Σ item tax (${itemTaxSum}) differs from ValDtls tax (${headerTax}) by more than ₹0.50 — absorbing the difference into the largest line's dominant tax head so the payload ties.`);
      const diff = round2(headerTax - itemTaxSum);
      let maxI = 0;
      items.forEach((it, i) => { const tt = it.IgstAmt + it.CgstAmt + it.SgstAmt + it.CesAmt; const mt = items[maxI].IgstAmt + items[maxI].CgstAmt + items[maxI].SgstAmt + items[maxI].CesAmt; if (tt > mt) maxI = i; });
      const lg = items[maxI];
      if (lg.IgstAmt >= lg.CgstAmt && lg.IgstAmt >= lg.SgstAmt && lg.IgstAmt >= lg.CesAmt) items[maxI] = { ...lg, IgstAmt: round2(lg.IgstAmt + diff) };
      else if (lg.CgstAmt >= lg.SgstAmt && lg.CgstAmt >= lg.CesAmt) items[maxI] = { ...lg, CgstAmt: round2(lg.CgstAmt + diff) };
      else if (lg.SgstAmt >= lg.CesAmt) items[maxI] = { ...lg, SgstAmt: round2(lg.SgstAmt + diff) };
      else items[maxI] = { ...lg, CesAmt: round2(lg.CesAmt + diff) };
    }
  }
  const itemList = items.map(it => ({ ...it, TotItemVal: round2(it.AssAmt + it.IgstAmt + it.CgstAmt + it.SgstAmt + it.CesAmt) }));

  const sellerPin = (Number(activeCompany?.pincode) && String(activeCompany?.pincode).length === 6)
    ? Number(activeCompany?.pincode)
    : parsePinFromAddress(inv.sellerAddress || activeCompany?.address);
  if (!sellerPin) {
    throw new Error(`Cannot generate e-Invoice: Party '${inv.sellerName || activeCompany?.name || 'Seller'}' is missing a valid 6-digit PIN code. Please update the party address.`);
  }
  const buyerPin = parsePinFromAddress(inv.buyerAddress);
  if (!buyerPin) {
    throw new Error(`Cannot generate e-Invoice: Party '${inv.buyerName || 'Buyer'}' is missing a valid 6-digit PIN code. Please update the party address.`);
  }

  return {
    Version: '1.1',
    TranDtls: {
      TaxSch: 'GST',
      SupTyp: 'B2B',
      RegRev: isRcm ? 'Y' : 'N',
      EcmGstin: '',
    },
    DocDtls: {
      Typ: inv.transactionType === 'credit_note' ? 'CRN' : (inv.transactionType === 'debit_note' ? 'DBN' : 'INV'),
      No: String(inv.invoiceNumber || ''),
      Dt: formatDDMMYYYY(inv.date),
    },
    SellerDtls: {
      Gstin: sellerGst,
      LglNm: String(inv.sellerName || activeCompany?.name || ''),
      Addr1: String(inv.sellerAddress || activeCompany?.address || '').substring(0, 100),
      Loc: String(activeCompany?.city || parseCityFromAddress(inv.sellerAddress || activeCompany?.address) || 'N/A').substring(0, 50),
      Pin: sellerPin,
      Stcd: String(sellerGst.substring(0, 2) || '27'),
    },
    BuyerDtls: {
      Gstin: buyerGst,
      LglNm: String(inv.buyerName || ''),
      Addr1: String(inv.buyerAddress || '').substring(0, 100),
      Loc: String(inv.buyerCity || parseCityFromAddress(inv.buyerAddress) || 'N/A').substring(0, 50),
      Pin: buyerPin,
      Stcd: String(buyerGst.substring(0, 2) || (inv.placeOfSupply || '').substring(0, 2) || '27'),
      Pos: coerceStateCode(inv.placeOfSupply || buyerGst.substring(0, 2), sellerGst),
    },
    ItemList: itemList,
    ValDtls: {
      AssVal: assVal,
      CgstVal: cgstVal,
      SgstVal: sgstVal,
      IgstVal: igstVal,
      CesVal: cesVal,
      Discount: 0,
      OthChrg: round2((isFreightTaxableInvoice(inv) ? 0 : safeNum(t.insurance)) + safeNum(t.tcsAmount)),
      RndOff: round2(safeNum(t.roundOff)),
      TotInvVal: round2(safeNum(t.grandTotal)),
    },
    ...(irnMeta.irn ? {
      Irn: irnMeta.irn,
      AckNo: irnMeta.ackNo || '',
      AckDt: irnMeta.ackDate || '',
    } : {}),
  };
}

function EInvoicePanel(props: EInvoicePanelProps) {
  const { activeCompany, showToast, logAction } = props;

  const now = new Date();
  const defaultPeriod = defaultGstFilingPeriod(now);
  const [periodYear, setPeriodYear] = useState<string>(defaultPeriod.year);
  const [periodMonth, setPeriodMonth] = useState<string>(defaultPeriod.month);
  const periodKey = `${periodYear}-${periodMonth}`;

  const allLedger: EInvoiceEntry[] = useMemo(() => (Array.isArray(activeCompany?.ledger) ? activeCompany.ledger : []), [activeCompany]);
  const b2bInvoices = useMemo(() => {
    return allLedger
      .filter(inv => {
        if ((inv.date || '').substring(0, 7) !== periodKey) return false;
        const t = String(inv.transactionType || 'sale');
        const hasBuyerGst = !!(inv.buyerGst && String(inv.buyerGst).trim());
        if (t !== 'sale' && t !== 'credit_note' && t !== 'debit_note') return false;
        return hasBuyerGst;
      })
      .map((inv): EInvoiceEntry => ({ ...inv, _totals: inv._totals || getCachedTotals(inv) }))
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  }, [periodKey, allLedger]);

  const [irnOverrides, setIrnOverrides] = useState<Record<string, { irn: string; ackNo: string; ackDate: string }>>({});
  const [modal, setModal] = useState<EInvoiceModalState | null>(null);
  const [irnCancellations, setIrnCancellations] = useState<Record<string, { reason: string; date: string }>>({});
  const [cancelModal, setCancelModal] = useState<EInvoiceCancelModalState | null>(null);

  const generateModalRef = useRef<HTMLDivElement>(null);
  const cancelModalRef = useRef<HTMLDivElement>(null);
  useFocusTrap(generateModalRef, !!modal);
  useFocusTrap(cancelModalRef, !!cancelModal);

  const [loadedCompanyId, setLoadedCompanyId] = useState<string | null>(null);
  const seenCompanyIdRef = useRef<string | null>(null);
  const eCid = activeCompany?.id || 'default';
  if (seenCompanyIdRef.current !== eCid) {
    seenCompanyIdRef.current = eCid;
    setIrnOverrides({});
    setIrnCancellations({});
    setLoadedCompanyId(null);
  }
  useEffect(() => {
    const cid = eCid;
    let cancelled = false;
    Promise.all([
      idb.get<Record<string, { irn: string; ackNo: string; ackDate: string }>>(`smartbill_irn_overrides_${cid}`).catch(() => undefined),
      idb.get<Record<string, { reason: string; date: string }>>(`smartbill_irn_cancellations_${cid}`).catch(() => undefined),
    ]).then(([ov, cn]) => {
      if (cancelled) return;
      if (ov && typeof ov === 'object') setIrnOverrides(ov);
      if (cn && typeof cn === 'object') setIrnCancellations(cn);
      setLoadedCompanyId(cid);
    }).catch(() => { if (!cancelled) setLoadedCompanyId(cid); });
    return () => { cancelled = true; };
  }, [eCid]);

  useEffect(() => {
    if (loadedCompanyId !== (activeCompany?.id || 'default')) return;
    const key = `smartbill_irn_overrides_${activeCompany?.id || 'default'}`;
    const t = setTimeout(() => {
      idb.set(key, irnOverrides).catch((e) => { if (e && e.name === 'QuotaExceededError') console.warn('[idb] Quota exceeded writing IRN overrides'); else console.warn('[idb] IRN overrides write failed:', e); });
    }, 400);
    return () => clearTimeout(t);
  }, [irnOverrides, activeCompany?.id, loadedCompanyId]);

  useEffect(() => {
    if (loadedCompanyId !== (activeCompany?.id || 'default')) return;
    const key = `smartbill_irn_cancellations_${activeCompany?.id || 'default'}`;
    const t = setTimeout(() => {
      idb.set(key, irnCancellations).catch((e) => { if (e && e.name === 'QuotaExceededError') console.warn('[idb] Quota exceeded writing IRN cancellations'); else console.warn('[idb] IRN cancellations write failed:', e); });
    }, 400);
    return () => clearTimeout(t);
  }, [irnCancellations, activeCompany?.id, loadedCompanyId]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (cancelModal) { setCancelModal(null); e.preventDefault(); return; }
      if (modal) { setModal(null); e.preventDefault(); }
    };
    document.addEventListener('keydown', handler, true);
    return () => document.removeEventListener('keydown', handler, true);
  }, [modal, cancelModal]);

  const effectiveIrn = useCallback((inv: EInvoiceEntry) => {
    const ov = irnOverrides[inv.id];
    if (ov) return ov;
    return {
      irn: inv.irn || '',
      ackNo: inv.ackNo || '',
      ackDate: inv.ackDate || '',
    };
  }, [irnOverrides]);

  const effectiveCancellation = (inv: EInvoiceEntry): { cancelled: boolean; reason: string; date: string } => {
    const ov = irnCancellations[inv.id];
    if (ov) return { cancelled: true, reason: ov.reason, date: ov.date };
    if (inv.irnCancelled) return { cancelled: true, reason: inv.irnCancelReason || '', date: inv.irnCancelDate || '' };
    return { cancelled: false, reason: '', date: '' };
  };

  const within24h = (ackDate: string): boolean => {
    if (!ackDate) return false;
    const ack = new Date(ackDate);
    if (isNaN(ack.getTime())) return false;
    const hoursElapsed = (Date.now() - ack.getTime()) / (1000 * 60 * 60);
    return hoursElapsed <= 24;
  };

  const summary = useMemo(() => {
    let withIrn = 0;
    let withoutIrn = 0;
    let taxableTotal = 0;
    b2bInvoices.forEach(inv => {
      const meta = effectiveIrn(inv);
      if (meta.irn) withIrn++; else withoutIrn++;
      taxableTotal += safeNum(inv._totals?.taxableAmount);
    });
    return { total: b2bInvoices.length, withIrn, withoutIrn, taxableTotal: round2(taxableTotal) };

  }, [b2bInvoices, effectiveIrn]);

  const openGenerateModal = (inv: EInvoiceEntry) => {
    const existing = effectiveIrn(inv);
    setModal({
      invoiceId: inv.id,
      invoice: inv,
      irn: existing.irn,
      ackNo: existing.ackNo,
      ackDate: existing.ackDate || todayISO(),
    });
  };

  const saveIrn = () => {
    if (!modal) return;
    const irn = String(modal.irn || '').trim();
    if (!irn) {
      showToast('IRN is required.', 'error');
      return;
    }
    if (!/^[a-f0-9]{64}$/i.test(irn)) {
      showToast('Invalid IRN format. IRN must be a 64-character hexadecimal string from the NIC portal.', 'error');
      return;
    }
    if (!modal.ackNo) {
      showToast('Acknowledgement No is required (issued by NIC on IRN generation).', 'error');
      return;
    }
    if (!/^\d{15}$/.test(String(modal.ackNo).trim())) {
      showToast('Ack No must be a 15-digit numeric string from the IRP (e.g. 112010014464044).', 'error');
      return;
    }
    if (!modal.ackDate) {
      showToast('Acknowledgement Date is required.', 'error');
      return;
    }
    const today = todayISO();
    if (modal.ackDate > today) { showToast('Ack Date cannot be in the future.', 'error'); return; }
    if (modal.invoice.date && modal.ackDate < modal.invoice.date) { showToast(`Ack Date cannot be before the invoice date (${formatDate(modal.invoice.date)}).`, 'error'); return; }
    setIrnOverrides(prev => ({
      ...prev,
      [modal.invoiceId]: {
        irn: String(modal.irn).trim(),
        ackNo: String(modal.ackNo).trim(),
        ackDate: String(modal.ackDate).trim(),
      },
    }));
    if (logAction) logAction('SAVE', 'IRN', modal.invoiceId, `IRN saved for ${modal.invoice.invoiceNumber || ''}`, `irn=${irn.substring(0, 8)}…; ackNo=${modal.ackNo}; ackDate=${formatDate(modal.ackDate)}`);
    showToast('IRN saved for this invoice. (Local override — re-save the invoice in the editor to persist to ledger.)', 'success');
    setModal(null);
  };

  const downloadEInvoiceJson = (inv: EInvoiceEntry) => {
    const meta = effectiveIrn(inv);
    if (!meta.irn) {
      showToast('Generate IRN first before downloading the e-Invoice JSON.', 'error');
      return;
    }
    const missing: string[] = [];
    if (!activeCompany?.city && !parseCityFromAddress(inv.sellerAddress || activeCompany?.address)) missing.push('city');
    const pinOk = (Number(activeCompany?.pincode) && String(activeCompany?.pincode).length === 6) || !!parsePinFromAddress(inv.sellerAddress || activeCompany?.address);
    if (!pinOk) missing.push('pincode');
    if (missing.length > 0) {
      showToast(`Cannot export e-Invoice JSON — company profile is missing ${missing.join(' and ')}. Complete the company master first (Manage Companies → Edit).`, 'error');
      return;
    }
    let payload;
    try {
      payload = buildEInvoiceJson(inv, activeCompany, meta);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to build e-Invoice JSON.', 'error');
      return;
    }
    const safeNo = String(inv.invoiceNumber || 'inv').replace(/[^a-zA-Z0-9-]/g, '_');
    downloadJson(`eInvoice_${safeNo}_${meta.irn.substring(0, 8)}.json`, payload);
    if (logAction) logAction('EXPORT', 'E-INVOICE', inv.id, `e-Invoice JSON exported for ${inv.invoiceNumber || ''}`, `irn=${meta.irn.substring(0, 8)}…`);
    showToast('e-Invoice JSON downloaded (NIC v1.1 schema).', 'success');
  };

  const openCancelModal = (inv: EInvoiceEntry) => {
    const meta = effectiveIrn(inv);
    if (!within24h(meta.ackDate)) {
      showToast('24-hour IRN cancellation window has expired. IRN can no longer be cancelled.', 'error');
      return;
    }
    setCancelModal({
      invoiceId: inv.id,
      invoice: inv,
      reason: 'Duplicate',
    });
  };

  const confirmCancelIrn = () => {
    if (!cancelModal) return;
    if (!cancelModal.reason) {
      showToast('Please select a cancellation reason.', 'error');
      return;
    }
    const today = todayISO();
    setIrnCancellations(prev => ({ ...prev, [cancelModal.invoiceId]: { reason: cancelModal.reason, date: today } }));
    if (logAction) logAction('CANCEL', 'IRN', cancelModal.invoiceId, `IRN cancelled for ${cancelModal.invoice.invoiceNumber || ''}`, `reason=${cancelModal.reason}; date=${today}`);
    showToast(`IRN cancelled for invoice ${cancelModal.invoice.invoiceNumber || ''}. Reason: ${cancelModal.reason}. (Local override — re-save the invoice to persist.)`, 'success');
    setCancelModal(null);
  };

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="flex items-center justify-between pb-2 border-b border-border">
        <h2 className="section-title"><Icons.FileText className="mr-3 text-primary" /> E-Invoice (IRN)</h2>
      </div>

      <div className="bg-primary/10 border border-primary/20 rounded-2xl p-4 flex items-start gap-3">
        <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-primary/20 text-primary shrink-0"><Icons.Shield size={18} /></span>
        <div className="text-sm text-primary leading-6">
          <p className="font-bold mb-0.5">e-Invoice is mandatory for businesses with turnover &gt; ₹5cr (Notification 13/2020-CT).</p>
          <p className="text-primary">Generate IRN on the NIC portal (<a href="https://einvoice1.gst.gov.in" target="_blank" rel="noopener noreferrer" className="font-semibold underline">einvoice1.gst.gov.in</a>) and enter it here. SmartBILL stores the IRN + Ack details locally and exports the e-Invoice JSON in NIC v1.1 format.</p>
        </div>
      </div>

      <div className="card p-4">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1" htmlFor="einv-periodYear">Period — Year</label>
            <ThemedSelect id="einv-periodYear" value={periodYear} onChange={e => setPeriodYear(e.target.value)} className="input-field cursor-pointer text-sm py-2">
              {Array.from({ length: 7 }, (_, i) => String(now.getFullYear() - i)).map(y => <option key={y} value={y}>{y}</option>)}
            </ThemedSelect>
          </div>
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1" htmlFor="einv-periodMonth">Month</label>
            <ThemedSelect id="einv-periodMonth" value={periodMonth} onChange={e => setPeriodMonth(e.target.value)} className="input-field cursor-pointer text-sm py-2">
              {['01','02','03','04','05','06','07','08','09','10','11','12'].map(m => <option key={m} value={m}>{new Date(2000, parseInt(m, 10) - 1, 1).toLocaleString('en-IN', { month: 'long' })}</option>)}
            </ThemedSelect>
          </div>
        </div>
        <div className="text-right">
          <span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Filing Period</span>
          <span className="text-lg font-bold text-foreground font-mono">{periodKey}</span>
        </div>
      </div>

      <div className="p-3 bg-[var(--sb-warning-soft)] rounded-lg border border-[color-mix(in_oklch,var(--sb-warning)_30%,transparent)] flex items-start gap-2">
        <i className="fa-solid fa-clock text-[var(--sb-warning-ink)] text-sm mt-0.5" aria-hidden="true"></i>
        <p className="text-xs text-[var(--sb-warning-ink)] font-medium leading-5">
          <strong>System clock advisory:</strong> the 24-hour IRN / e-Way Bill cancellation window is computed from your device clock. If your system clock is skewed, the window check may be wrong. Always verify the actual cancellation window on the NIC portal before relying on the in-app check.
        </p>
      </div>

      <div className="stat-grid">
        <div className="card p-5 flex items-center gap-4">
          <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl badge-success shrink-0"><Icons.FileText /></span>
          <div><span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">B2B Invoices</span><span className="text-lg font-bold text-foreground tabular-nums">{summary.total}</span></div>
        </div>
        <div className="card p-5 flex items-center gap-4">
          <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl badge-success shrink-0"><Icons.ListCheck /></span>
          <div><span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">IRN Generated</span><span className="text-lg font-bold text-primary tabular-nums">{summary.withIrn}</span></div>
        </div>
        <div className="card p-5 flex items-center gap-4">
          <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl badge-warning shrink-0"><Icons.AlertCircle /></span>
          <div><span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Pending</span><span className="text-lg font-bold text-[var(--sb-warning-ink)] tabular-nums">{summary.withoutIrn}</span></div>
        </div>
        <div className="card p-5 flex items-center gap-4">
          <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-muted text-muted-foreground shrink-0"><Icons.MoneyBill /></span>
          <div><span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Total Taxable</span><span className="text-lg font-bold text-foreground tabular-nums">{formatCurrency(summary.taxableTotal)}</span></div>
        </div>
      </div>

      <div className="card p-0 overflow-hidden">
        <div className="p-4 border-b border-border bg-card flex items-center justify-between">
          <h3 className="text-xs font-bold text-muted-foreground uppercase tracking-widest">B2B Sales Invoices</h3>
          <span className="text-xs font-semibold text-muted-foreground">{summary.total} invoices</span>
        </div>
        <div className="overflow-x-auto scrollbar-thin">
          <table className="sb-col-rules w-full text-left" aria-label="e-Invoice register">
            <thead className="bg-muted">
              <tr>
                <th scope="col" className="table-header border-none pl-5">Date</th>
                <th scope="col" className="table-header border-none">Invoice No</th>
                <th scope="col" className="table-header border-none">Buyer (GSTIN)</th>
                <th scope="col" className="table-header text-right border-none">Taxable</th>
                <th scope="col" className="table-header text-right border-none">Grand Total</th>
                <th scope="col" className="table-header text-center border-none">IRN Status</th>
                <th scope="col" className="table-header text-center border-none pr-5">Actions</th>
              </tr>
            </thead>
            <tbody>
              {b2bInvoices.length === 0 ? (
                <EmptyTableState cols={7}>
                  <div className="flex flex-col items-center">
                    <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-primary/10 to-card flex items-center justify-center mb-4 ring-1 ring-primary/20"><Icons.FileText size={26} className="text-primary" /></div>
                    <p className="text-base font-bold text-muted-foreground mb-1">No B2B sales invoices found</p>
                    <p className="text-sm text-muted-foreground font-medium mb-4 max-w-sm">e-Invoice applies only to B2B sales (where the buyer's GSTIN is present). Create a B2B sales invoice in the editor to begin.</p>
                  </div>
                </EmptyTableState>
              ) : (
                b2bInvoices.map(inv => {
                  const meta = effectiveIrn(inv);
                  const hasIrn = !!meta.irn;
                  const cancellation = effectiveCancellation(inv);
                  const canCancel = hasIrn && !cancellation.cancelled && within24h(meta.ackDate);
                  return (
                    <tr key={inv.id} className="border-b border-border hover:bg-primary/5 transition-colors">
                      <td className="table-cell pl-5 text-muted-foreground whitespace-nowrap font-mono text-sm">{formatDate(inv.date)}</td>
                      <td className="table-cell font-semibold text-foreground font-mono">{inv.invoiceNumber || 'Draft'}</td>
                      <td className="table-cell text-muted-foreground">
                        <div className="font-medium text-foreground">{inv.buyerName || '—'}</div>
                        <div className="text-xs font-mono text-muted-foreground mt-0.5">{inv.buyerGst}</div>
                      </td>
                      <td className="table-cell text-right font-mono text-muted-foreground">{formatCurrency(inv._totals?.taxableAmount ?? 0)}</td>
                      <td className="table-cell text-right font-mono font-bold text-foreground">{formatCurrency(inv._totals?.grandTotal ?? 0)}</td>
                      <td className="table-cell text-center">
                        {cancellation.cancelled ? (
                          <span className="px-2 py-1 rounded text-xs font-bold uppercase tracking-wider bg-destructive/10 text-destructive border border-destructive/20" title={`Cancelled on ${formatDate(cancellation.date)} — Reason: ${cancellation.reason}`}>
                            <i className="fa-solid fa-ban mr-1" aria-hidden="true"></i>Cancelled
                          </span>
                        ) : hasIrn ? (
                          <span className="inline-flex items-center gap-1.5">
                            <span className="px-2 py-1 rounded text-xs font-bold uppercase tracking-wider badge-success" title={`IRN: ${meta.irn}`}>IRN ✓</span>

                            <button type="button" onClick={() => { navigator.clipboard?.writeText(meta.irn).then(() => showToast('IRN copied to clipboard!', 'success')).catch(() => showToast('Copy failed — select manually.', 'error')); }} title="Copy IRN" className="inline-flex items-center justify-center min-w-[36px] min-h-[36px] text-muted-foreground hover:text-primary hover:bg-primary/10 rounded transition-colors" aria-label="Copy IRN to clipboard">
                              <i className="fa-solid fa-copy text-xs" aria-hidden="true"></i>
                            </button>
                          </span>
                        ) : (
                          <span className="px-2 py-1 rounded text-xs font-bold uppercase tracking-wider badge-warning">Pending</span>
                        )}
                      </td>
                      <td className="table-cell text-center pr-5">
                        <div className="flex items-center justify-center space-x-1.5">
                          <button type="button" onClick={() => openGenerateModal(inv)} title="Generate IRN" className="text-xs uppercase tracking-wider btn-primary px-3 py-1.5 rounded hover:bg-primary/90 font-bold transition-colors shadow-sm">
                            {hasIrn ? 'View / Edit' : 'Generate IRN'}
                          </button>

                          {hasIrn && !cancellation.cancelled && (
                            canCancel ? (
                              <button type="button" onClick={() => openCancelModal(inv)} title="Cancel IRN within 24-hour window" className="text-xs uppercase tracking-wider bg-card text-destructive px-3 py-1.5 rounded hover:bg-destructive/10 font-bold transition-colors border border-destructive/20 shadow-sm">
                                Cancel IRN
                              </button>
                            ) : (
                              <button type="button" disabled title="24-hour cancellation window has expired." className="text-xs uppercase tracking-wider bg-secondary text-muted-foreground px-3 py-1.5 rounded font-bold border border-border cursor-not-allowed">
                                Cancel IRN
                              </button>
                            )
                          )}
                          <button type="button" onClick={() => downloadEInvoiceJson(inv)} title="Download e-Invoice JSON" disabled={!hasIrn || cancellation.cancelled} className="text-xs uppercase tracking-wider bg-card text-muted-foreground px-3 py-1.5 rounded hover:bg-muted font-bold transition-colors border border-border shadow-sm disabled:opacity-40 disabled:cursor-not-allowed">
                            JSON
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {modal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-[var(--z-modal)] p-4 modal-backdrop animate-fade-in" role="dialog" aria-modal="true" aria-labelledby="einvoice-generate-modal-title" onClick={() => setModal(null)}>
          <div ref={generateModalRef} className="bg-card rounded-2xl shadow-xl w-full max-w-3xl min-[1920px]:max-w-4xl min-[2560px]:max-w-5xl overflow-hidden max-h-[90vh] flex flex-col" onClick={e => e.stopPropagation()}>
            <div className="p-5 border-b border-border flex justify-between items-center bg-muted/50">
              <h3 id="einvoice-generate-modal-title" className="font-bold text-foreground text-lg flex items-center"><Icons.FileText className="mr-2 text-primary" /> {modal.irn ? 'E-Invoice IRN Details' : 'Generate IRN'}</h3>
              <button type="button" onClick={() => setModal(null)} className="text-muted-foreground hover:text-muted-foreground transition-colors inline-flex items-center justify-center min-w-[44px] min-h-[44px]" aria-label="Close"><Icons.Times size={20} /></button>
            </div>
            <div className="p-6 space-y-6 overflow-y-auto scrollbar-thin">

              <div className="bg-muted rounded-xl p-4 border border-border">
                <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-3">Invoice Summary</p>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                  <div><span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Invoice No</span><span className="text-sm font-semibold text-foreground font-mono">{modal.invoice.invoiceNumber || 'Draft'}</span></div>
                  <div><span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Date</span><span className="text-sm font-semibold text-foreground font-mono">{formatDate(modal.invoice.date)}</span></div>
                  <div><span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Buyer</span><span className="text-sm font-semibold text-foreground truncate">{modal.invoice.buyerName || '—'}</span></div>
                  <div><span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Buyer GSTIN</span><span className="text-sm font-semibold text-foreground font-mono">{modal.invoice.buyerGst || '—'}</span></div>
                  <div><span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Seller GSTIN</span><span className="text-sm font-semibold text-foreground font-mono">{modal.invoice.sellerGst || activeCompany?.gstNo || '—'}</span></div>
                  <div><span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Taxable Value</span><span className="text-sm font-semibold text-foreground font-mono">{formatCurrency(modal.invoice._totals?.taxableAmount ?? 0)}</span></div>
                  <div><span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Total Tax</span><span className="text-sm font-semibold text-foreground font-mono">{formatCurrency(safeNum(modal.invoice._totals?.totalCgst) + safeNum(modal.invoice._totals?.totalSgst) + safeNum(modal.invoice._totals?.totalIgst) + safeNum(modal.invoice._totals?.totalCess))}</span></div>
                  <div><span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Grand Total</span><span className="text-sm font-semibold text-primary font-mono">{formatCurrency(modal.invoice._totals?.grandTotal ?? 0)}</span></div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-5 items-start">
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="einv-irnInvoiceReferenceNumber">IRN (Invoice Reference Number)</label>
                    <input id="einv-irnInvoiceReferenceNumber"
                      type="text"
                      value={modal.irn || ''}
                      onChange={e => setModal(prev => prev ? ({ ...prev, irn: e.target.value }) : prev)}
                      className="input-field font-mono text-sm"
                      placeholder="64-character IRN hash from NIC portal"
                      maxLength={64}
                    />
                    <p className="mt-1 text-xs text-muted-foreground">Paste the IRN returned by <span className="font-mono">einvoice1.gst.gov.in</span> after a successful Generate IRN call.</p>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="einv-ackNo">Ack No</label>
                      <input id="einv-ackNo"
                        type="text"
                        value={modal.ackNo || ''}
                        onChange={e => setModal(prev => prev ? ({ ...prev, ackNo: e.target.value }) : prev)}
                        className="input-field font-mono text-sm"
                        placeholder="e.g. 112010014464044"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="einv-ackDate">Ack Date</label>
                      <DateInput id="einv-ackDate"
                        value={modal.ackDate || ''}
                        onChange={(iso) => setModal(prev => prev ? ({ ...prev, ackDate: iso }) : prev)}
                        className="text-sm"
                      />
                    </div>
                  </div>
                </div>
                <div className="flex flex-col items-center bg-muted rounded-xl p-3 border border-border">
                  <QrPlaceholder irn={modal.irn || modal.invoice.id} size={128} />
                  <p className="mt-2 text-xs text-muted-foreground text-center max-w-[152px] leading-tight">Signed QR is issued by NIC. This is a visual placeholder for record-keeping only.</p>
                </div>
              </div>
            </div>
            <div className="p-4 border-t border-border bg-muted/50 flex space-x-3 justify-between">
              <button
                type="button"
                onClick={() => downloadEInvoiceJson(modal.invoice)}
                disabled={!modal.irn}
                className="btn-secondary px-5 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Icons.Download size={16} className="mr-2" /> Download JSON
              </button>

              <div className="eq-row">
                <button type="button" onClick={() => setModal(null)} className="btn-secondary px-6">Cancel</button>
                <button type="button" onClick={saveIrn} className="btn-primary px-6"><Icons.ListCheck size={16} className="mr-2" /> Save IRN</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {cancelModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-[var(--z-modal)] p-4 modal-backdrop animate-fade-in" role="dialog" aria-modal="true" aria-labelledby="einvoice-cancel-modal-title" onClick={() => setCancelModal(null)}>

          <div ref={cancelModalRef} className="bg-card rounded-2xl shadow-xl w-full max-w-md overflow-hidden max-h-[85vh] flex flex-col" onClick={e => e.stopPropagation()}>
            <div className="p-5 border-b border-border flex justify-between items-center bg-destructive/5">
              <h3 id="einvoice-cancel-modal-title" className="font-bold text-destructive text-lg flex items-center"><i className="fa-solid fa-ban text-destructive mr-2" aria-hidden="true"></i>Cancel IRN</h3>
              <button type="button" onClick={() => setCancelModal(null)} className="text-muted-foreground hover:text-muted-foreground transition-colors inline-flex items-center justify-center min-w-[44px] min-h-[44px]" aria-label="Close"><Icons.Times size={20} /></button>
            </div>
            <div className="p-6 space-y-4 overflow-y-auto scrollbar-thin">
              <div className="flex items-start gap-3 bg-[var(--sb-warning-soft)] border border-[color-mix(in_oklch,var(--sb-warning)_30%,transparent)] rounded-lg p-3">
                <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-[color-mix(in_oklch,var(--sb-warning)_20%,transparent)] text-[var(--sb-warning-ink)] shrink-0"><i className="fa-solid fa-triangle-exclamation" aria-hidden="true"></i></span>
                <div><p className="text-sm font-bold text-[var(--sb-warning-ink)]">Cancel IRN within 24-hour window?</p><p className="text-xs text-[var(--sb-warning-ink)] font-medium mt-0.5">This action cannot be undone. Reason required.</p></div>
              </div>
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2">Invoice</p>
                <p className="text-sm font-semibold text-foreground font-mono">{cancelModal.invoice.invoiceNumber || 'Draft'} <span className="text-muted-foreground font-normal">— {cancelModal.invoice.buyerName || '—'}</span></p>
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="einv-cancellationReason">Cancellation Reason <span className="text-destructive">*</span></label>
                <ThemedSelect id="einv-cancellationReason" value={cancelModal.reason} onChange={e => setCancelModal(prev => prev ? ({ ...prev, reason: e.target.value }) : prev)} className="input-field cursor-pointer">
                  <option value="Duplicate">Duplicate</option>
                  <option value="Data Entry Mistake">Data Entry Mistake</option>
                  <option value="Order Cancelled">Order Cancelled</option>
                  <option value="Others">Others</option>
                </ThemedSelect>
                <p className="text-xs text-muted-foreground italic mt-1">Reason is sent to NIC as part of the Cancel IRN API call.</p>
              </div>
            </div>

            <div className="p-4 border-t border-border bg-muted/50 flex space-x-3 justify-end">
              <div className="eq-row">
                <button type="button" onClick={() => setCancelModal(null)} className="btn-secondary px-6">Close</button>
                <button type="button" onClick={confirmCancelIrn} className="btn-danger px-6 py-2 rounded-lg text-sm font-semibold transition-colors flex items-center shadow-sm"><i className="fa-solid fa-ban mr-2" aria-hidden="true"></i>Confirm Cancel</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default React.memo(EInvoicePanel);
