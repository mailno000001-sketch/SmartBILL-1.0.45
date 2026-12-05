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
  validateVehicleNo,
  validateGstin,
  todayISO,
  getStateCodeFromPos,
  isFreightTaxableInvoice,
  dateToLocalISO, formatDDMMYYYY, downloadJson, defaultGstFilingPeriod } from '@/utils';
import type {
  Company,
  Invoice,
  InvoiceItem,
  InvoiceTotals,
  AuditAction,
} from '@/types';
import { idb } from '@/services';
import ThemedSelect from '@/components/Common/ThemedSelect';

type LogActionFn = (_action: AuditAction, _entity: string, _entityId: string, _entityName: string, _details?: string) => void;
type ShowToastFn = (_msg: string, _type?: string, _opts?: { undoAction?: () => void; undoLabel?: string }) => void;

interface EwayCompany extends Company {
  city?: string;
  pincode?: string | number;
}

interface EwayInvoice extends Invoice {
  ewayBillCancelled?: boolean;
  ewayBillCancelReason?: string;
  ewayBillCancelDate?: string;
  ewayBillExtended?: boolean;
  ewayBillExpiryDate?: string;
  ewayBillExtendReason?: string;
  ewayBillExtendDate?: string;
}

interface EwayPartB {
  supplyType?: string;
  subSupplyType?: string;
  docType?: string;
  transactionType?: string;
  fromGstin?: string;
  toGstin?: string;
  transporterId?: string;
  transporterName?: string;
  vehicleNo?: string;
  transportMode?: string;
  approxDistance?: number;
  transhipment?: string;
}

interface EwayOverride {
  ewayBillNo: string;
  partB: EwayPartB | null;
  savedAt?: number;
  generatedAt?: number;
}

interface EffectiveEway {
  ewayBillNo: string;
  partB: EwayPartB | null;
  savedAt: number | undefined;
  generatedAt: number | undefined;
}

interface GenerateModalState {
  invoiceId: string;
  invoice: EwayInvoice;
  ewayBillNo: string;
  generatedAt: string;
  supplyType: string;
  subSupplyType: string;
  docType: string;
  transactionType: string;
  fromGstin: string;
  toGstin: string;
  transporterId: string;
  transporterName: string;
  vehicleNo: string;
  transportMode: string;
  approxDistance: number;
  transhipment: string;
}

interface VehicleModalState {
  invoiceId: string;
  invoice: EwayInvoice;
  vehicleNo: string;
  transportMode: string;
}

interface ExtendModalState {
  invoiceId: string;
  invoice: EwayInvoice;
  ewayBillNo: string;
  newDate: string;
  reason: string;
}

interface CancelEwayModalState {
  invoiceId: string;
  invoice: EwayInvoice;
  ewayBillNo: string;
  reason: string;
}

type EwayTotals = Partial<InvoiceTotals>;

export interface EwayBillPanelProps {
  activeCompany: EwayCompany;
  showToast: ShowToastFn;
  logAction?: LogActionFn;
}

const EWAYBILL_THRESHOLD = 50000;
const TRANSPORT_MODES = ['Road', 'Rail', 'Air', 'Ship'] as const;
const SUPPLY_TYPES = ['Outward', 'Inward'] as const;
const SUB_TYPES = ['Regular', 'Bill of Entry', 'For Job Work', 'Recipient Not Known', 'For Exhibition or Fairs', 'Line Sales', 'Sales Return', 'Others'] as const;
const DOC_TYPES = ['Tax Invoice', 'Bill of Supply', 'Delivery Challan', 'Credit Note', 'Others'] as const;
const TRANSACTION_TYPES = ['Inter-State', 'Intra-State'] as const;

const SUB_SUPPLY_TYPE_CODES: Record<string, number> = {
  'Regular': 1, 'Bill of Entry': 2, 'For Job Work': 3, 'Recipient Not Known': 4,
  'For Exhibition or Fairs': 5, 'Line Sales': 6, 'Sales Return': 7, 'Others': 8,
};
const DOC_TYPE_CODES: Record<string, string> = {
  'Tax Invoice': 'INV', 'Bill of Supply': 'BOS', 'Delivery Challan': 'CHL',
  'Credit Note': 'DBN', 'Others': 'OTH',
};

const STATE_NAME_TO_CODE_EW: Record<string, string> = {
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
    if (STATE_NAME_TO_CODE_EW[line.toLowerCase()]) continue;
    return line.substring(0, 50);
  }
  return '';
}

function deriveIsInter(inv: EwayInvoice, sellerGst: string, t: EwayTotals): boolean {
  const sellerState = String(sellerGst || '').trim().substring(0, 2);
  const posState = getStateCodeFromPos(inv.placeOfSupply || '');
  if (posState && sellerState) return posState !== sellerState;
  return safeNum(t.totalIgst) > 0;
}

function buildEwayBillJson(inv: EwayInvoice, activeCompany: EwayCompany | null, partB: EwayPartB, ewayBillNo?: string) {
  const t: EwayTotals = inv._totals || getCachedTotals(inv);
  const sellerGst = (inv.sellerGst || activeCompany?.gstNo || '').trim();
  const buyerGst = (inv.buyerGst || '').trim();
  const sellerStateCode = String(sellerGst).substring(0, 2);
  const buyerStateCode = String(buyerGst).substring(0, 2);
  const isInter = deriveIsInter(inv, sellerGst, t);
  const subSupplyTypeCode = SUB_SUPPLY_TYPE_CODES[partB.subSupplyType || ''] || 1;
  const docTypeCode = DOC_TYPE_CODES[partB.docType || ''] || 'INV';
  const toPlace = parseCityFromAddress(inv.buyerAddress) || (activeCompany?.city || '');
  const sellerPin = (Number(activeCompany?.pincode) && String(activeCompany?.pincode).length === 6)
    ? Number(activeCompany?.pincode)
    : parsePinFromAddress(inv.sellerAddress || activeCompany?.address);
  if (!sellerPin) {
    throw new Error(`Cannot generate e-Way Bill: Party '${inv.sellerName || activeCompany?.name || 'Seller'}' is missing a valid 6-digit PIN code. Please update the party address.`);
  }
  const toPincode = parsePinFromAddress(inv.buyerAddress);
  if (!toPincode) {
    throw new Error(`Cannot generate e-Way Bill: Party '${inv.buyerName || 'Buyer'}' is missing a valid 6-digit PIN code. Please update the party address.`);
  }
  const totalInvoiceValue = round2(
    safeNum(t.taxableAmount) +
    safeNum(t.totalCgst) + safeNum(t.totalSgst) + safeNum(t.totalIgst) +
    safeNum(t.totalCess) +
    (isFreightTaxableInvoice(inv) ? 0 : safeNum(inv.insurance)) + safeNum(t.roundOff)
  );
  return {
    supplyType: partB.supplyType === 'Inward' ? 'I' : 'O',
    subSupplyType: subSupplyTypeCode,
    docType: docTypeCode,
    docNo: String(inv.invoiceNumber || ''),
    docDate: formatDDMMYYYY(inv.date),
    fromGstin: sellerGst,
    fromTrdName: String(inv.sellerName || activeCompany?.name || ''),
    fromAddr1: String(inv.sellerAddress || activeCompany?.address || '').substring(0, 100),
    fromPlace: String(activeCompany?.city || ''),
    fromPincode: sellerPin,
    fromStateCode: Number(sellerStateCode) || 0,
    toGstin: buyerGst || 'URP',
    toTrdName: String(inv.buyerName || ''),
    toAddr1: String(inv.buyerAddress || '').substring(0, 100),
    toPlace,
    toPincode,
    toStateCode: Number(buyerStateCode) || 0,
transType: partB.transactionType === 'Intra-State' ? 2 : 1,
    ...(isInter
      ? { igstValue: round2(safeNum(t.totalIgst)), cgstValue: 0, sgstValue: 0, cessValue: round2(safeNum(t.totalCess)) }
      : { igstValue: 0, cgstValue: round2(safeNum(t.totalCgst)), sgstValue: round2(safeNum(t.totalSgst)), cessValue: round2(safeNum(t.totalCess)) }),
    otherValue: round2((isFreightTaxableInvoice(inv) ? 0 : safeNum(inv.insurance)) + safeNum(t.roundOff)),
    totalInvoiceValue,
    itemList: (inv.items || []).map((it: InvoiceItem, idx: number) => ({
      itemNo: String(idx + 1),
      productName: String(it.description || '').substring(0, 100),
      productDesc: String(it.description || '').substring(0, 100),
      hsnCode: String(it.hsn || ''),
      quantity: safeNum(it.quantity),
      qtyUnit: String(it.unit || 'NOS'),
      taxableAmount: round2(safeNum(it.manualTotal) > 0 ? safeNum(it.manualTotal) : safeNum(it.quantity) * safeNum(it.price)),
      sgstRate: safeNum(it.sgst),
      cgstRate: safeNum(it.cgst),
      igstRate: safeNum(it.igst),
      cessRate: safeNum(it.cessRate),
    })),
    transporterId: String(partB.transporterId || '').trim(),
    transporterName: String(partB.transporterName || '').trim(),
    vehicleNo: String(partB.vehicleNo || '').trim().toUpperCase().replace(/\s+/g, ''),
    transportMode: partB.transportMode || 'Road',
    vehicleType: (partB.transportMode || 'Road') === 'Road' ? 'R' : 'O',
    approxDistance: Number(partB.approxDistance) || 0,
    transMode: partB.transportMode === 'Road' ? 1 : partB.transportMode === 'Rail' ? 2 : partB.transportMode === 'Air' ? 3 : 4,
    transhipment: partB.transhipment === 'Yes' ? 'Y' : 'N',
    ...(ewayBillNo ? { ewayBillNo: String(ewayBillNo) } : {}),
  };
}

function EwayBillPanel(props: EwayBillPanelProps) {
  const { activeCompany, showToast, logAction } = props;

  const now = new Date();
  const defaultPeriod = defaultGstFilingPeriod(now);
  const [periodYear, setPeriodYear] = useState<string>(defaultPeriod.year);
  const [periodMonth, setPeriodMonth] = useState<string>(defaultPeriod.month);
  const periodKey = `${periodYear}-${periodMonth}`;

  const allLedger: EwayInvoice[] = useMemo(() => (Array.isArray(activeCompany?.ledger) ? activeCompany.ledger : []), [activeCompany]);
  const consignmentInvoices = useMemo(() => {
    return allLedger
      .filter(inv => {
        if ((inv.date || '').substring(0, 7) !== periodKey) return false;
        const t = String(inv.transactionType || 'sale');
        if (t !== 'sale' && t !== 'credit_note' && t !== 'debit_note') return false;
        const totals: EwayTotals = inv._totals || getCachedTotals(inv);
        const value = safeNum(totals.taxableAmount)
          + safeNum(totals.totalCgst)
          + safeNum(totals.totalSgst)
          + safeNum(totals.totalIgst)
          + safeNum(totals.totalCess)
          + (isFreightTaxableInvoice(inv) ? 0 : safeNum(inv.insurance))
          + safeNum(totals.roundOff)
          + safeNum(totals.tcsAmount);
        return Math.abs(value) > EWAYBILL_THRESHOLD;
      })
      .map(inv => ({ ...inv, _totals: inv._totals || getCachedTotals(inv) }))
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  }, [periodKey, allLedger]);

  const [ewayOverrides, setEwayOverrides] = useState<Record<string, EwayOverride>>({});
  const [modal, setModal] = useState<GenerateModalState | null>(null);
  const [ewayCancellations, setEwayCancellations] = useState<Record<string, { reason: string; date: string }>>({});
  const [ewayExtensions, setEwayExtensions] = useState<Record<string, { newDate: string; reason: string; date: string }>>({});
  const [vehicleModal, setVehicleModal] = useState<VehicleModalState | null>(null);
  const [extendModal, setExtendModal] = useState<ExtendModalState | null>(null);
  const [cancelEwayModal, setCancelEwayModal] = useState<CancelEwayModalState | null>(null);

  const generateModalRef = useRef<HTMLDivElement>(null);
  const vehicleModalRef = useRef<HTMLDivElement>(null);
  const extendModalRef = useRef<HTMLDivElement>(null);
  const cancelEwayModalRef = useRef<HTMLDivElement>(null);
  useFocusTrap(generateModalRef, !!modal);
  useFocusTrap(vehicleModalRef, !!vehicleModal);
  useFocusTrap(extendModalRef, !!extendModal);
  useFocusTrap(cancelEwayModalRef, !!cancelEwayModal);

  const [loadedCompanyId, setLoadedCompanyId] = useState<string | null>(null);
  const seenCompanyIdRef = useRef<string | null>(null);
  const eCid = activeCompany?.id || 'default';
  if (seenCompanyIdRef.current !== eCid) {
    seenCompanyIdRef.current = eCid;
    setEwayOverrides({});
    setEwayCancellations({});
    setEwayExtensions({});
    setLoadedCompanyId(null);
  }
  useEffect(() => {
    const cid = eCid;
    let cancelled = false;
    Promise.all([
      idb.get<Record<string, EwayOverride>>(`smartbill_eway_overrides_${cid}`).catch(() => undefined),
      idb.get<Record<string, { reason: string; date: string }>>(`smartbill_eway_cancellations_${cid}`).catch(() => undefined),
      idb.get<Record<string, { newDate: string; reason: string; date: string }>>(`smartbill_eway_extensions_${cid}`).catch(() => undefined),
    ]).then(([ov, cn, ex]) => {
      if (cancelled) return;
      if (ov && typeof ov === 'object') setEwayOverrides(ov);
      if (cn && typeof cn === 'object') setEwayCancellations(cn);
      if (ex && typeof ex === 'object') setEwayExtensions(ex);
      setLoadedCompanyId(cid);
    }).catch(() => { if (!cancelled) setLoadedCompanyId(cid); });
    return () => { cancelled = true; };
  }, [eCid]);

  useEffect(() => {
    if (loadedCompanyId !== (activeCompany?.id || 'default')) return;
    const key = `smartbill_eway_overrides_${activeCompany?.id || 'default'}`;
    const t = setTimeout(() => {
      idb.set(key, ewayOverrides).catch((e) => { if (e && e.name === 'QuotaExceededError') console.warn('[idb] Quota exceeded writing eway overrides'); else console.warn('[idb] eway overrides write failed:', e); });
    }, 400);
    return () => clearTimeout(t);
  }, [ewayOverrides, activeCompany?.id, loadedCompanyId]);

  useEffect(() => {
    if (loadedCompanyId !== (activeCompany?.id || 'default')) return;
    const key = `smartbill_eway_cancellations_${activeCompany?.id || 'default'}`;
    const t = setTimeout(() => {
      idb.set(key, ewayCancellations).catch((e) => { if (e && e.name === 'QuotaExceededError') console.warn('[idb] Quota exceeded writing eway cancellations'); else console.warn('[idb] eway cancellations write failed:', e); });
    }, 400);
    return () => clearTimeout(t);
  }, [ewayCancellations, activeCompany?.id, loadedCompanyId]);

  useEffect(() => {
    if (loadedCompanyId !== (activeCompany?.id || 'default')) return;
    const key = `smartbill_eway_extensions_${activeCompany?.id || 'default'}`;
    const t = setTimeout(() => {
      idb.set(key, ewayExtensions).catch((e) => { if (e && e.name === 'QuotaExceededError') console.warn('[idb] Quota exceeded writing eway extensions'); else console.warn('[idb] eway extensions write failed:', e); });
    }, 400);
    return () => clearTimeout(t);
  }, [ewayExtensions, activeCompany?.id, loadedCompanyId]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (cancelEwayModal) { setCancelEwayModal(null); e.preventDefault(); return; }
      if (extendModal) { setExtendModal(null); e.preventDefault(); return; }
      if (vehicleModal) { setVehicleModal(null); e.preventDefault(); return; }
      if (modal) { setModal(null); e.preventDefault(); }
    };
    document.addEventListener('keydown', handler, true);
    return () => document.removeEventListener('keydown', handler, true);
  }, [modal, vehicleModal, extendModal, cancelEwayModal]);

  const effectiveEway = useCallback((inv: EwayInvoice): EffectiveEway => {
    const ov = ewayOverrides[inv.id];
    if (ov) return { ewayBillNo: ov.ewayBillNo, partB: ov.partB, savedAt: ov.savedAt, generatedAt: ov.generatedAt };
    return {
      ewayBillNo: inv.ewayBillNo || '',
      partB: null,
      savedAt: undefined,
      generatedAt: undefined,
    };
  }, [ewayOverrides]);

  const effectiveCancellation = (inv: EwayInvoice): { cancelled: boolean; reason: string; date: string } => {
    const ov = ewayCancellations[inv.id];
    if (ov) return { cancelled: true, reason: ov.reason, date: ov.date };
    if (inv.ewayBillCancelled) return { cancelled: true, reason: inv.ewayBillCancelReason || '', date: inv.ewayBillCancelDate || '' };
    return { cancelled: false, reason: '', date: '' };
  };

  const effectiveExtension = (inv: EwayInvoice): { extended: boolean; newDate: string; reason: string; date: string } => {
    const ov = ewayExtensions[inv.id];
    if (ov) return { extended: true, newDate: ov.newDate, reason: ov.reason, date: ov.date };
    if (inv.ewayBillExtended) return { extended: true, newDate: inv.ewayBillExpiryDate || '', reason: inv.ewayBillExtendReason || '', date: inv.ewayBillExtendDate || '' };
    return { extended: false, newDate: '', reason: '', date: '' };
  };

  const within24h = (savedAt: number | undefined, generatedAt?: number): boolean => {
    const ts = generatedAt ?? savedAt;
    if (!ts || isNaN(ts)) return false;
    const hoursElapsed = (Date.now() - ts) / (1000 * 60 * 60);
    return hoursElapsed <= 24;
  };

  const summary = useMemo(() => {
    let withEway = 0;
    let withoutEway = 0;
    let totalValue = 0;
    consignmentInvoices.forEach(inv => {
      const e = effectiveEway(inv);
      if (e.ewayBillNo) withEway++; else withoutEway++;
      const t: EwayTotals = inv._totals || {};
      totalValue += safeNum(t.taxableAmount)
        + safeNum(t.totalCgst) + safeNum(t.totalSgst) + safeNum(t.totalIgst) + safeNum(t.totalCess)
        + (isFreightTaxableInvoice(inv) ? 0 : safeNum(inv.insurance))
        + safeNum(t.roundOff)
        + safeNum(t.tcsAmount);
    });
    return { total: consignmentInvoices.length, withEway, withoutEway, totalValue: round2(totalValue) };

  }, [consignmentInvoices, effectiveEway]);

  const openGenerateModal = (inv: EwayInvoice) => {
    const sellerGst = String(inv.sellerGst || activeCompany?.gstNo || '').trim();
    const buyerGst = String(inv.buyerGst || '').trim();
    const isInter = deriveIsInter(inv, sellerGst, inv._totals || getCachedTotals(inv));
    const existing = effectiveEway(inv);
    setModal({
      invoiceId: inv.id,
      generatedAt: (typeof existing.generatedAt === 'number'
        ? new Date(existing.generatedAt - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16)
        : existing.generatedAt
          ?? (() => { const n = new Date(); n.setSeconds(0, 0); const off = n.getTimezoneOffset(); return new Date(n.getTime() - off * 60000).toISOString().slice(0, 16); })()),
      invoice: inv,
      ewayBillNo: existing.ewayBillNo,
      supplyType: 'Outward',
      subSupplyType: 'Regular',
      docType: 'Tax Invoice',
      transactionType: isInter ? 'Inter-State' : 'Intra-State',
      fromGstin: sellerGst,
      toGstin: buyerGst,
      transporterId: existing.partB?.transporterId || '',
      transporterName: existing.partB?.transporterName || '',
      vehicleNo: existing.partB?.vehicleNo || inv.vehicleNo || '',
      transportMode: existing.partB?.transportMode || inv.modeOfTransport || 'Road',
      approxDistance: existing.partB?.approxDistance || 0,
      transhipment: existing.partB?.transhipment || 'No',
    });
  };

  const saveEwayBill = () => {
    if (!modal) return;
    if (!/^\d{12}$/.test(String(modal.ewayBillNo || '').trim())) {
      showToast('Please enter a valid 12-digit e-Way Bill number from NIC.', 'error');
      return;
    }
    if (modal.transportMode === 'Road' && !String(modal.vehicleNo || '').trim()) {
      showToast('Vehicle number is required for Road transport (Part-B).', 'error');
      return;
    }
    if (modal.transportMode === 'Road' && modal.vehicleNo && !validateVehicleNo(modal.vehicleNo)) {
      showToast('Invalid vehicle number format. Expected format: 2 letters + 2 digits + 1-3 letters + 4 digits (e.g. KA01AB1234).', 'error');
      return;
    }
    if (modal.transporterId && !validateGstin(modal.transporterId)) {
      showToast('Invalid transporter GSTIN format. Must be 15 characters with valid checksum.', 'error');
      return;
    }
    const partB = {
      supplyType: modal.supplyType,
      subSupplyType: modal.subSupplyType,
      docType: modal.docType,
      transactionType: modal.transactionType,
      fromGstin: modal.fromGstin,
      toGstin: modal.toGstin,
      transporterId: String(modal.transporterId || '').trim(),
      transporterName: String(modal.transporterName || '').trim(),
      vehicleNo: String(modal.vehicleNo || '').trim().toUpperCase().replace(/\s+/g, ''),
      transportMode: modal.transportMode,
      approxDistance: safeNum(modal.approxDistance),
      transhipment: modal.transhipment,
    };
    setEwayOverrides(prev => ({
      ...prev,
      [modal.invoiceId]: { ewayBillNo: String(modal.ewayBillNo).trim(), partB, savedAt: Date.now(), generatedAt: (() => { const t = new Date(modal.generatedAt).getTime(); return !modal.generatedAt || isNaN(t) ? Date.now() : t; })() },
    }));
    if (logAction) logAction('SAVE', 'E-WAY BILL', modal.invoiceId, `e-Way Bill saved for ${modal.invoice.invoiceNumber || ''}`, `ewayBillNo=${String(modal.ewayBillNo).trim()}; vehicle=${partB.vehicleNo || '—'}; mode=${partB.transportMode}`);
    showToast('e-Way Bill number saved. (Local override — re-save the invoice in the editor to persist ewayBillNo to ledger.)', 'success');
    setModal(null);
  };

  const openVehicleModal = (inv: EwayInvoice) => {
    const e = effectiveEway(inv);
    setVehicleModal({
      invoiceId: inv.id,
      invoice: inv,
      vehicleNo: e.partB?.vehicleNo || inv.vehicleNo || '',
      transportMode: e.partB?.transportMode || inv.modeOfTransport || 'Road',
    });
  };

  const confirmUpdateVehicle = () => {
    if (!vehicleModal) return;
    if (vehicleModal.transportMode === 'Road' && !String(vehicleModal.vehicleNo || '').trim()) {
      showToast('Vehicle number is required for Road transport.', 'error');
      return;
    }
    const inv = vehicleModal.invoice;
    const e = effectiveEway(inv);
    const partB = { ...(e.partB || {}), vehicleNo: String(vehicleModal.vehicleNo || '').trim().toUpperCase().replace(/\s+/g, ''), transportMode: vehicleModal.transportMode };
    setEwayOverrides(prev => ({ ...prev, [vehicleModal.invoiceId]: { ewayBillNo: e.ewayBillNo, partB, savedAt: e.savedAt || Date.now(), generatedAt: e.generatedAt } }));
    if (logAction) logAction('UPDATE', 'E-WAY BILL', vehicleModal.invoiceId, `Vehicle updated for e-Way Bill ${e.ewayBillNo}`, `vehicle=${partB.vehicleNo || '—'}; mode=${partB.transportMode}`);
    showToast(`Vehicle updated for e-Way Bill ${e.ewayBillNo}. New vehicle: ${partB.vehicleNo || '—'} (${partB.transportMode}).`, 'success');
    setVehicleModal(null);
  };

  const openExtendModal = (inv: EwayInvoice) => {
    const e = effectiveEway(inv);
    const ext = effectiveExtension(inv);
    const defaultDate = dateToLocalISO(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000));
    setExtendModal({
      invoiceId: inv.id,
      invoice: inv,
      ewayBillNo: e.ewayBillNo,
      newDate: ext.extended ? ext.newDate : defaultDate,
      reason: ext.extended ? ext.reason : 'Consignee Not Available',
    });
  };

  const confirmExtend = () => {
    if (!extendModal) return;
    if (!extendModal.newDate) {
      showToast('Please select a new validity date.', 'error');
      return;
    }
    const today = todayISO();
    if (extendModal.newDate <= today) {
      showToast('New validity date must be in the future.', 'error');
      return;
    }
    if (!extendModal.reason) {
      showToast('Please select an extension reason.', 'error');
      return;
    }
    setEwayExtensions(prev => ({ ...prev, [extendModal.invoiceId]: { newDate: extendModal.newDate, reason: extendModal.reason, date: today } }));
    if (logAction) logAction('UPDATE', 'E-WAY BILL', extendModal.invoiceId, `e-Way Bill ${extendModal.ewayBillNo} extended to ${formatDate(extendModal.newDate)}`, `reason=${extendModal.reason}; newValidity=${extendModal.newDate}`);
    showToast(`e-Way Bill ${extendModal.ewayBillNo} extended to ${formatDate(extendModal.newDate)}. Reason: ${extendModal.reason}.`, 'success');
    setExtendModal(null);
  };

  const openCancelEwayModal = (inv: EwayInvoice) => {
    const e = effectiveEway(inv);
    if (!within24h(e.savedAt, e.generatedAt)) {
      showToast('24-hour e-Way Bill cancellation window has expired. e-Way Bill can no longer be cancelled.', 'error');
      return;
    }
    setCancelEwayModal({
      invoiceId: inv.id,
      invoice: inv,
      ewayBillNo: e.ewayBillNo,
      reason: 'Duplicate',
    });
  };

  const confirmCancelEway = () => {
    if (!cancelEwayModal) return;
    if (!cancelEwayModal.reason) {
      showToast('Please select a cancellation reason.', 'error');
      return;
    }
    const today = todayISO();
    setEwayCancellations(prev => ({ ...prev, [cancelEwayModal.invoiceId]: { reason: cancelEwayModal.reason, date: today } }));
    if (logAction) logAction('CANCEL', 'E-WAY BILL', cancelEwayModal.invoiceId, `e-Way Bill ${cancelEwayModal.ewayBillNo} cancelled`, `reason=${cancelEwayModal.reason}; date=${today}`);
    showToast(`e-Way Bill ${cancelEwayModal.ewayBillNo} cancelled. Reason: ${cancelEwayModal.reason}. (Local override — re-save the invoice to persist.)`, 'success');
    setCancelEwayModal(null);
  };

  const downloadEwayBillJson = (inv: EwayInvoice) => {
    const e = effectiveEway(inv);
    if (!e.ewayBillNo) {
      showToast('Generate the e-Way Bill first (enter the NIC-issued number) before downloading JSON.', 'error');
      return;
    }
    const partB = e.partB || {
      supplyType: 'Outward', subSupplyType: 'Regular', docType: 'Tax Invoice',
      transactionType: deriveIsInter(inv, String(inv.sellerGst || activeCompany?.gstNo || '').trim(), inv._totals || getCachedTotals(inv)) ? 'Inter-State' : 'Intra-State',
      transporterId: '', transporterName: '', vehicleNo: inv.vehicleNo || '',
      transportMode: inv.modeOfTransport || 'Road', approxDistance: 0, transhipment: 'No',
    };
    let payload;
    try {
      payload = buildEwayBillJson(inv, activeCompany, partB, e.ewayBillNo);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to build e-Way Bill JSON.', 'error');
      return;
    }
    const safeNo = String(inv.invoiceNumber || 'inv').replace(/[^a-zA-Z0-9-]/g, '_');
    downloadJson(`eWayBill_${safeNo}_${e.ewayBillNo}.json`, payload);
    if (logAction) logAction('EXPORT', 'E-WAY BILL', inv.id, `e-Way Bill JSON exported for ${inv.invoiceNumber || ''}`, `ewayBillNo=${e.ewayBillNo}`);
    showToast('e-Way Bill JSON downloaded (NIC format).', 'success');
  };

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="flex items-center justify-between pb-2 border-b border-border">
        <h2 className="section-title"><Icons.Upload className="mr-3 text-primary" /> E-Way Bill</h2>
      </div>

      <div className="card p-4">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1" htmlFor="eway-periodYear">Period — Year</label>
            <ThemedSelect id="eway-periodYear" value={periodYear} onChange={e => setPeriodYear(e.target.value)} className="input-field cursor-pointer text-sm py-2">
              {Array.from({ length: 7 }, (_, i) => String(now.getFullYear() - i)).map(y => <option key={y} value={y}>{y}</option>)}
            </ThemedSelect>
          </div>
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1" htmlFor="eway-periodMonth">Month</label>
            <ThemedSelect id="eway-periodMonth" value={periodMonth} onChange={e => setPeriodMonth(e.target.value)} className="input-field cursor-pointer text-sm py-2">
              {['01','02','03','04','05','06','07','08','09','10','11','12'].map(m => <option key={m} value={m}>{new Date(2000, parseInt(m, 10) - 1, 1).toLocaleString('en-IN', { month: 'long' })}</option>)}
            </ThemedSelect>
          </div>
        </div>
        <div className="text-right">
          <span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Consignment Period</span>
          <span className="text-lg font-bold text-foreground font-mono">{periodKey}</span>
        </div>
      </div>

      <div className="bg-primary/10 border border-primary/20 rounded-2xl p-4 flex items-start gap-3">
        <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-primary/20 text-primary shrink-0"><Icons.Shield size={18} /></span>
        <div className="text-sm text-primary leading-6">
          <p className="font-bold mb-0.5">e-Way Bill is mandatory for consignments &gt; ₹50,000 (Rule 138 CGST Rules).</p>
          <p className="text-primary">Generate on the NIC portal (<a href="https://ewaybill.nic.in" target="_blank" rel="noopener noreferrer" className="font-semibold underline">ewaybill.nic.in</a>) and enter the number here. SmartBILL auto-fills Part-A from your invoice and lets you complete Part-B (transporter + vehicle details) for JSON export.</p>
        </div>
      </div>

      <div className="stat-grid">
        <div className="card p-5 flex items-center gap-4">
          <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl badge-success shrink-0"><Icons.Upload /></span>
          <div><span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Consignments &gt; ₹50K</span><span className="text-lg font-bold text-foreground tabular-nums">{summary.total}</span></div>
        </div>
        <div className="card p-5 flex items-center gap-4">
          <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl badge-success shrink-0"><Icons.ListCheck /></span>
          <div><span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">e-Way Bills Generated</span><span className="text-lg font-bold text-primary tabular-nums">{summary.withEway}</span></div>
        </div>
        <div className="card p-5 flex items-center gap-4">
          <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl badge-warning shrink-0"><Icons.AlertCircle /></span>
          <div><span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Pending</span><span className="text-lg font-bold text-[var(--sb-warning-ink)] tabular-nums">{summary.withoutEway}</span></div>
        </div>
        <div className="card p-5 flex items-center gap-4">
          <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-muted text-muted-foreground shrink-0"><Icons.MoneyBill /></span>
          <div><span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Total Consignment Value</span><span className="text-lg font-bold text-foreground tabular-nums">{formatCurrency(summary.totalValue)}</span></div>
        </div>
      </div>

      <div className="card p-0 overflow-hidden">
        <div className="p-4 border-b border-border bg-card flex items-center justify-between">
          <h3 className="text-xs font-bold text-muted-foreground uppercase tracking-widest">Sales Invoices &gt; ₹50,000</h3>
          <span className="text-xs font-semibold text-muted-foreground">{summary.total} invoices</span>
        </div>
        <div className="overflow-x-auto scrollbar-thin">
          <table className="sb-col-rules w-full text-left" aria-label="e-Way Bill register">
            <thead className="bg-muted">
              <tr>
                <th scope="col" className="table-header border-none pl-5">Date</th>
                <th scope="col" className="table-header border-none">Invoice No</th>
                <th scope="col" className="table-header border-none">Buyer (GSTIN)</th>
                <th scope="col" className="table-header text-right border-none">Goods Value</th>
                <th scope="col" className="table-header text-right border-none">Total Tax</th>
                <th scope="col" className="table-header text-right border-none">Consignment</th>
                <th scope="col" className="table-header text-center border-none">e-Way Status</th>
                <th scope="col" className="table-header text-center border-none pr-5">Actions</th>
              </tr>
            </thead>
            <tbody>
              {consignmentInvoices.length === 0 ? (
                <EmptyTableState cols={8}>
                  <div className="flex flex-col items-center">
                    <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-primary/10 to-card flex items-center justify-center mb-4 ring-1 ring-primary/20"><Icons.Upload size={26} className="text-primary" /></div>
                    <p className="text-base font-bold text-muted-foreground mb-1">No consignments above ₹50,000</p>
                    <p className="text-sm text-muted-foreground font-medium mb-4 max-w-sm">e-Way Bill is required only when consignment value exceeds ₹50,000 (Rule 138). Create higher-value sales invoices to see them listed here.</p>
                  </div>
                </EmptyTableState>
              ) : (
                consignmentInvoices.map(inv => {
                  const e = effectiveEway(inv);
                  const hasEway = !!e.ewayBillNo;
                  const cancellation = effectiveCancellation(inv);
                  const extension = effectiveExtension(inv);
                  const canCancel = hasEway && !cancellation.cancelled && within24h(e.savedAt, e.generatedAt);
                  const t: EwayTotals = inv._totals || {};
                  const goodsValue = safeNum(t.taxableAmount);
                  const totalTax = safeNum(t.totalCgst) + safeNum(t.totalSgst) + safeNum(t.totalIgst) + safeNum(t.totalCess);
                  return (
                    <tr key={inv.id} className="border-b border-border hover:bg-primary/5 transition-colors">
                      <td className="table-cell pl-5 text-muted-foreground whitespace-nowrap font-mono text-sm">{formatDate(inv.date)}</td>
                      <td className="table-cell font-semibold text-foreground font-mono">{inv.invoiceNumber || 'Draft'}</td>
                      <td className="table-cell text-muted-foreground">
                        <div className="font-medium text-foreground">{inv.buyerName || '—'}</div>
                        <div className="text-xs font-mono text-muted-foreground mt-0.5">{inv.buyerGst}</div>
                      </td>
                      <td className="table-cell text-right font-mono text-muted-foreground">{formatCurrency(goodsValue)}</td>
                      <td className="table-cell text-right font-mono text-muted-foreground">{formatCurrency(totalTax)}</td>
                      <td className="table-cell text-right font-mono font-bold text-foreground">{formatCurrency(goodsValue + totalTax)}</td>
                      <td className="table-cell text-center">
                        {cancellation.cancelled ? (
                          <span className="px-2 py-1 rounded text-xs font-bold uppercase tracking-wider bg-destructive/10 text-destructive border border-destructive/20" title={`Cancelled on ${formatDate(cancellation.date)} — Reason: ${cancellation.reason}`}>
                            <i className="fa-solid fa-ban mr-1" aria-hidden="true"></i>Cancelled
                          </span>
                        ) : extension.extended ? (
                          <div className="flex flex-col gap-1 items-center">
                            <span className="px-2 py-1 rounded text-xs font-bold uppercase tracking-wider badge-success" title={`e-Way Bill No: ${e.ewayBillNo}`}>EWB ✓</span>
                            <span className="px-2 py-0.5 rounded text-xs font-bold uppercase tracking-wider badge-success-strong border border-primary/20" title={`Extended to ${formatDate(extension.newDate)} — Reason: ${extension.reason}`}>
                              <i className="fa-solid fa-clock-rotate-left mr-0.5" aria-hidden="true"></i>Extended
                            </span>
                          </div>
                        ) : hasEway ? (
                          <span className="px-2 py-1 rounded text-xs font-bold uppercase tracking-wider badge-success" title={`e-Way Bill No: ${e.ewayBillNo}`}>EWB ✓</span>
                        ) : (
                          <span className="px-2 py-1 rounded text-xs font-bold uppercase tracking-wider badge-warning">Pending</span>
                        )}
                      </td>
                      <td className="table-cell text-center pr-5">
                        <div className="flex justify-center flex-wrap gap-1.5">
                          <button type="button" onClick={() => openGenerateModal(inv)} title="Generate e-Way Bill" className="text-xs uppercase tracking-wider btn-primary px-3 py-1.5 rounded hover:bg-primary/90 font-bold transition-colors shadow-sm">
                            {hasEway ? 'View / Edit' : 'Generate EWB'}
                          </button>

                          {hasEway && !cancellation.cancelled && (
                            <>
                              <button type="button" onClick={() => openVehicleModal(inv)} title="Update vehicle number + transport mode" className="text-xs uppercase tracking-wider bg-card text-muted-foreground px-3 py-1.5 rounded hover:bg-muted font-bold transition-colors border border-border shadow-sm">
                                <i className="fa-solid fa-truck mr-1" aria-hidden="true"></i>Vehicle
                              </button>
                              <button type="button" onClick={() => openExtendModal(inv)} title="Extend validity before expiry" className="text-xs uppercase tracking-wider bg-card text-primary px-3 py-1.5 rounded hover:bg-primary/10 font-bold transition-colors border border-primary/20 shadow-sm">
                                <i className="fa-solid fa-clock-rotate-left mr-1" aria-hidden="true"></i>Extend
                              </button>
                              {canCancel ? (
                                <button type="button" onClick={() => openCancelEwayModal(inv)} title="Cancel e-Way Bill within 24-hour window" className="text-xs uppercase tracking-wider bg-card text-destructive px-3 py-1.5 rounded hover:bg-destructive/10 font-bold transition-colors border border-destructive/20 shadow-sm">
                                  <i className="fa-solid fa-ban mr-1" aria-hidden="true"></i>Cancel
                                </button>
                              ) : (
                                <button type="button" disabled title="24-hour cancellation window has expired." className="text-xs uppercase tracking-wider bg-secondary text-muted-foreground px-3 py-1.5 rounded font-bold border border-border cursor-not-allowed">
                                  <i className="fa-solid fa-ban mr-1" aria-hidden="true"></i>Cancel
                                </button>
                              )}
                            </>
                          )}
                          <button type="button" onClick={() => downloadEwayBillJson(inv)} title="Download e-Way Bill JSON" disabled={!hasEway || cancellation.cancelled} className="text-xs uppercase tracking-wider bg-card text-muted-foreground px-3 py-1.5 rounded hover:bg-muted font-bold transition-colors border border-border shadow-sm disabled:opacity-40 disabled:cursor-not-allowed">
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
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-[var(--z-modal)] p-4 modal-backdrop animate-fade-in" role="dialog" aria-modal="true" aria-labelledby="eway-generate-modal-title" onClick={() => setModal(null)}>
          <div ref={generateModalRef} className="bg-card rounded-2xl shadow-xl w-full max-w-4xl min-[1920px]:max-w-5xl min-[2560px]:max-w-6xl overflow-hidden max-h-[90vh] flex flex-col" onClick={e => e.stopPropagation()}>
            <div className="p-5 border-b border-border flex justify-between items-center bg-muted/50">
              <h3 id="eway-generate-modal-title" className="font-bold text-foreground text-lg flex items-center"><Icons.Upload className="mr-2 text-primary" /> {modal.ewayBillNo ? 'e-Way Bill Details' : 'Generate e-Way Bill'}</h3>
              <button type="button" onClick={() => setModal(null)} className="text-muted-foreground hover:text-muted-foreground transition-colors inline-flex items-center justify-center min-w-[44px] min-h-[44px]" aria-label="Close"><Icons.Times size={20} /></button>
            </div>
            <div className="p-6 space-y-6 overflow-y-auto scrollbar-thin">

              <div className="bg-muted rounded-xl p-4 border border-border">
                <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-3">Invoice Summary (auto-filled)</p>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                  <div><span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Invoice No</span><span className="text-sm font-semibold text-foreground font-mono">{modal.invoice.invoiceNumber || 'Draft'}</span></div>
                  <div><span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Date</span><span className="text-sm font-semibold text-foreground font-mono">{formatDate(modal.invoice.date)}</span></div>
                  <div><span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Buyer</span><span className="text-sm font-semibold text-foreground truncate">{modal.invoice.buyerName || '—'}</span></div>
                  <div><span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">Goods Value</span><span className="text-sm font-semibold text-foreground font-mono">{formatCurrency(safeNum((modal.invoice._totals as EwayTotals | undefined)?.taxableAmount))}</span></div>
                </div>
              </div>

              <div>
                <div className="flex items-center gap-2 mb-3">
                  <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-primary/20 text-primary text-xs font-bold">A</span>
                  <h4 className="text-sm font-bold text-foreground uppercase tracking-wider">Part-A · Supply Details (auto-filled)</h4>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="eway-supplyType">Supply Type</label>
                    <ThemedSelect id="eway-supplyType" value={modal.supplyType} onChange={e => setModal(prev => prev ? ({ ...prev, supplyType: e.target.value }) : prev)} className="input-field cursor-pointer">
                      {SUPPLY_TYPES.map(s => <option key={s} value={s}>{s}</option>)}
                    </ThemedSelect>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="eway-subType">Sub-Type</label>
                    <ThemedSelect id="eway-subType" value={modal.subSupplyType} onChange={e => setModal(prev => prev ? ({ ...prev, subSupplyType: e.target.value }) : prev)} className="input-field cursor-pointer">
                      {SUB_TYPES.map(s => <option key={s} value={s}>{s}</option>)}
                    </ThemedSelect>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="eway-documentType">Document Type</label>
                    <ThemedSelect id="eway-documentType" value={modal.docType} onChange={e => setModal(prev => prev ? ({ ...prev, docType: e.target.value }) : prev)} className="input-field cursor-pointer">
                      {DOC_TYPES.map(d => <option key={d} value={d}>{d}</option>)}
                    </ThemedSelect>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="eway-docNumber">Doc Number</label>
                    <input id="eway-docNumber" type="text" value={modal.invoice.invoiceNumber || ''} readOnly className="input-field font-mono text-sm bg-muted" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="eway-docDate">Doc Date</label>
                    <input id="eway-docDate" type="text" value={formatDate(modal.invoice.date)} readOnly className="input-field font-mono text-sm bg-muted" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="eway-transactionType">Transaction Type</label>
                    <ThemedSelect id="eway-transactionType" value={modal.transactionType} onChange={e => setModal(prev => prev ? ({ ...prev, transactionType: e.target.value }) : prev)} className="input-field cursor-pointer">
                      {TRANSACTION_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                    </ThemedSelect>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="eway-fromGSTINSeller">From GSTIN (Seller)</label>
                    <input id="eway-fromGSTINSeller" type="text" value={modal.fromGstin} readOnly className="input-field font-mono text-sm bg-muted" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="eway-toGSTINBuyer">To GSTIN (Buyer)</label>
                    <input id="eway-toGSTINBuyer" type="text" value={modal.toGstin} readOnly className="input-field font-mono text-sm bg-muted" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="eway-goodsValue">Goods Value (₹)</label>
                    <input id="eway-goodsValue" type="text" value={formatCurrency(safeNum((modal.invoice._totals as EwayTotals | undefined)?.taxableAmount))} readOnly className="input-field font-mono text-sm bg-muted text-right" />
                  </div>
                </div>
              </div>

              <div>
                <div className="flex items-center gap-2 mb-3">
                  <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-[color-mix(in_oklch,var(--sb-warning)_20%,transparent)] text-[var(--sb-warning-ink)] text-xs font-bold">B</span>
                  <h4 className="text-sm font-bold text-foreground uppercase tracking-wider">Part-B · Transporter Details (manual entry)</h4>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="eway-transporterID">Transporter ID</label>
                    <input id="eway-transporterID" type="text" value={modal.transporterId || ''} onChange={e => setModal(prev => prev ? ({ ...prev, transporterId: e.target.value.toUpperCase() }) : prev)} className={`input-field font-mono text-sm ${modal.transporterId && !validateGstin(modal.transporterId) ? 'border-destructive focus:border-destructive' : ''}`} placeholder="15-digit GSTIN of transporter" maxLength={15} aria-invalid={!!modal.transporterId && !validateGstin(modal.transporterId)} />

                    {modal.transporterId && !validateGstin(modal.transporterId) && <p className="text-xs text-destructive mt-1 font-medium" role="alert">Invalid GSTIN format (15 chars, state code + PAN + entity + checksum)</p>}
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="eway-transporterName">Transporter Name</label>
                    <input id="eway-transporterName" type="text" value={modal.transporterName || ''} onChange={e => setModal(prev => prev ? ({ ...prev, transporterName: e.target.value }) : prev)} className="input-field text-sm" placeholder="Registered transporter name" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="eway-vehicleNumber">Vehicle Number</label>
                    <input id="eway-vehicleNumber" type="text" value={modal.vehicleNo || ''} onChange={e => setModal(prev => prev ? ({ ...prev, vehicleNo: e.target.value.toUpperCase() }) : prev)} className={`input-field font-mono text-sm uppercase ${modal.vehicleNo && !validateVehicleNo(modal.vehicleNo) ? 'border-destructive focus:border-destructive' : ''}`} placeholder="e.g. MH12AB1234" aria-invalid={!!modal.vehicleNo && !validateVehicleNo(modal.vehicleNo)} />

                    {modal.vehicleNo && !validateVehicleNo(modal.vehicleNo) && <p className="text-xs text-destructive mt-1 font-medium" role="alert">Invalid vehicle number (format: 2 letters + 2 digits + 1-3 letters + 4 digits, e.g. KA01AB1234)</p>}
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="eway-transportMode">Transport Mode</label>
                    <ThemedSelect id="eway-transportMode" value={modal.transportMode} onChange={e => setModal(prev => prev ? ({ ...prev, transportMode: e.target.value }) : prev)} className="input-field cursor-pointer">
                      {TRANSPORT_MODES.map(m => <option key={m} value={m}>{m}</option>)}
                    </ThemedSelect>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="eway-approxDistanceKm">Approx Distance (km)</label>
                    <input id="eway-approxDistanceKm" type="number" min="0" step="1" value={modal.approxDistance ?? ''} onChange={e => setModal(prev => prev ? ({ ...prev, approxDistance: safeNum(e.target.value) }) : prev)} className="input-field text-right font-mono text-sm" placeholder="0" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="eway-transhipment">Transhipment</label>
                    <ThemedSelect id="eway-transhipment" value={modal.transhipment} onChange={e => setModal(prev => prev ? ({ ...prev, transhipment: e.target.value }) : prev)} className="input-field cursor-pointer">
                      <option value="No">No</option>
                      <option value="Yes">Yes</option>
                    </ThemedSelect>
                  </div>
                </div>
              </div>

              <div className="bg-primary/5 rounded-xl p-4 border border-primary/20">
                <label className="block text-xs font-semibold text-primary mb-1.5 uppercase tracking-wider" htmlFor="eway-eWayBillNumberFrom">e-Way Bill Number (from NIC portal)</label>
                <input id="eway-eWayBillNumberFrom"
                  type="text"
                  value={modal.ewayBillNo || ''}
                  onChange={e => setModal(prev => prev ? ({ ...prev, ewayBillNo: e.target.value }) : prev)}
                  className="input-field font-mono text-lg tracking-wider"
                  placeholder="12-digit e-Way Bill number from ewaybill.nic.in"
                  maxLength={12}
                />
                <p className="mt-1.5 text-xs text-primary">Generate the e-Way Bill on <span className="font-mono">ewaybill.nic.in</span> using the Part-A + Part-B details above, then paste the 12-digit number here to record it.</p>

                <label className="block text-xs font-semibold text-primary mt-3 mb-1.5 uppercase tracking-wider" htmlFor="eway-generatedAt">Generated at (NIC portal)</label>
                <input id="eway-generatedAt"
                  type="datetime-local"
                  value={modal.generatedAt || ''}
                  onChange={e => setModal(prev => prev ? ({ ...prev, generatedAt: e.target.value }) : prev)}
                  className="input-field text-sm"
                />
              </div>
            </div>
            <div className="p-4 border-t border-border bg-muted/50 flex space-x-3 justify-between">
              <button
                type="button"
                onClick={() => downloadEwayBillJson(modal.invoice)}
                disabled={!modal.ewayBillNo}
                className="btn-secondary px-5 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Icons.Download size={16} className="mr-2" /> Download JSON
              </button>

              <div className="eq-row">
                <button type="button" onClick={() => setModal(null)} className="btn-secondary px-6">Cancel</button>
                <button type="button" onClick={saveEwayBill} className="btn-primary px-6"><Icons.ListCheck size={16} className="mr-2" /> Save e-Way Bill</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {vehicleModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-[var(--z-modal)] p-4 modal-backdrop animate-fade-in" role="dialog" aria-modal="true" aria-labelledby="eway-vehicle-modal-title" onClick={() => setVehicleModal(null)}>

          <div ref={vehicleModalRef} className="bg-card rounded-2xl shadow-xl w-full max-w-md overflow-hidden max-h-[85vh] flex flex-col" onClick={e => e.stopPropagation()}>
            <div className="p-5 border-b border-border flex justify-between items-center bg-muted/50">
              <h3 id="eway-vehicle-modal-title" className="font-bold text-foreground text-lg flex items-center"><i className="fa-solid fa-truck text-muted-foreground mr-2" aria-hidden="true"></i>Update Vehicle</h3>
              <button type="button" onClick={() => setVehicleModal(null)} className="text-muted-foreground hover:text-muted-foreground transition-colors inline-flex items-center justify-center min-w-[44px] min-h-[44px]" aria-label="Close"><Icons.Times size={20} /></button>
            </div>
            <div className="p-6 space-y-4 overflow-y-auto scrollbar-thin">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">e-Way Bill</p>
                <p className="text-sm font-mono font-semibold text-foreground">{vehicleModal.invoice.invoiceNumber || 'Draft'} — <span className="font-mono">{effectiveEway(vehicleModal.invoice).ewayBillNo}</span></p>
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="eway-vehicleNumber-2">Vehicle Number <span className="text-destructive">*</span></label>
                <input id="eway-vehicleNumber-2" type="text" value={vehicleModal.vehicleNo || ''} onChange={e => setVehicleModal(prev => prev ? ({ ...prev, vehicleNo: e.target.value.toUpperCase() }) : prev)} className="input-field font-mono text-sm uppercase" placeholder="e.g. MH12AB1234" />
                <p className="text-xs text-muted-foreground italic mt-1">Vehicle number can be updated anytime (Rule 138 CGST Rules).</p>
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="eway-transportMode-2">Transport Mode</label>
                <ThemedSelect id="eway-transportMode-2" value={vehicleModal.transportMode} onChange={e => setVehicleModal(prev => prev ? ({ ...prev, transportMode: e.target.value }) : prev)} className="input-field cursor-pointer">
                  {TRANSPORT_MODES.map(m => <option key={m} value={m}>{m}</option>)}
                </ThemedSelect>
              </div>
            </div>

            <div className="p-4 border-t border-border bg-muted/50 flex space-x-3 justify-end">
              <div className="eq-row">
                <button type="button" onClick={() => setVehicleModal(null)} className="btn-secondary px-6">Close</button>
                <button type="button" onClick={confirmUpdateVehicle} className="btn-primary px-6 py-2 rounded-lg text-sm font-semibold transition-colors flex items-center shadow-sm"><i className="fa-solid fa-check mr-2" aria-hidden="true"></i>Update Vehicle</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {extendModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-[var(--z-modal)] p-4 modal-backdrop animate-fade-in" role="dialog" aria-modal="true" aria-labelledby="eway-extend-modal-title" onClick={() => setExtendModal(null)}>

          <div ref={extendModalRef} className="bg-card rounded-2xl shadow-xl w-full max-w-md overflow-hidden max-h-[85vh] flex flex-col" onClick={e => e.stopPropagation()}>
            <div className="p-5 border-b border-border flex justify-between items-center bg-primary/5">
              <h3 id="eway-extend-modal-title" className="font-bold text-primary text-lg flex items-center"><i className="fa-solid fa-clock-rotate-left text-primary mr-2" aria-hidden="true"></i>Extend e-Way Bill</h3>
              <button type="button" onClick={() => setExtendModal(null)} className="text-muted-foreground hover:text-muted-foreground transition-colors inline-flex items-center justify-center min-w-[44px] min-h-[44px]" aria-label="Close"><Icons.Times size={20} /></button>
            </div>
            <div className="p-6 space-y-4 overflow-y-auto scrollbar-thin">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">e-Way Bill</p>
                <p className="text-sm font-mono font-semibold text-foreground">{extendModal.invoice.invoiceNumber || 'Draft'} — <span className="font-mono">{extendModal.ewayBillNo}</span></p>
              </div>
              <div className="flex items-start gap-3 bg-primary/10 border border-primary/20 rounded-lg p-3">
                <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-primary/20 text-primary shrink-0"><i className="fa-solid fa-circle-info" aria-hidden="true"></i></span>
                <div><p className="text-xs font-bold text-primary">Extension must be requested before expiry</p><p className="text-xs text-primary font-medium mt-0.5">e-Way Bill validity can be extended on the NIC portal before the current validity expires (Rule 138 CGST Rules).</p></div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="eway-newValidityDate">New Validity Date <span className="text-destructive">*</span></label>
                <DateInput id="eway-newValidityDate" value={extendModal.newDate || ''} onChange={(iso) => setExtendModal(prev => prev ? ({ ...prev, newDate: iso }) : prev)} className="text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="eway-extensionReason">Extension Reason <span className="text-destructive">*</span></label>
                <ThemedSelect id="eway-extensionReason" value={extendModal.reason} onChange={e => setExtendModal(prev => prev ? ({ ...prev, reason: e.target.value }) : prev)} className="input-field cursor-pointer">
                  <option value="Consignee Not Available">Consignee Not Available</option>
                  <option value="Natural Calamity">Natural Calamity</option>
                  <option value="Law &amp; Order Issue">Law &amp; Order Issue</option>
                  <option value="Transit Accident">Transit Accident</option>
                  <option value="Vehicle Breakdown">Vehicle Breakdown</option>
                  <option value="Others">Others</option>
                </ThemedSelect>
              </div>
            </div>

            <div className="p-4 border-t border-border bg-muted/50 flex space-x-3 justify-end">
              <div className="eq-row">
                <button type="button" onClick={() => setExtendModal(null)} className="btn-secondary px-6">Close</button>
                <button type="button" onClick={confirmExtend} className="btn-primary px-6 py-2 rounded-lg text-sm font-semibold transition-colors flex items-center shadow-sm"><i className="fa-solid fa-clock-rotate-left mr-2" aria-hidden="true"></i>Confirm Extend</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {cancelEwayModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-[var(--z-modal)] p-4 modal-backdrop animate-fade-in" role="dialog" aria-modal="true" aria-labelledby="eway-cancel-modal-title" onClick={() => setCancelEwayModal(null)}>

          <div ref={cancelEwayModalRef} className="bg-card rounded-2xl shadow-xl w-full max-w-md overflow-hidden max-h-[85vh] flex flex-col" onClick={e => e.stopPropagation()}>
            <div className="p-5 border-b border-border flex justify-between items-center bg-destructive/5">
              <h3 id="eway-cancel-modal-title" className="font-bold text-destructive text-lg flex items-center"><i className="fa-solid fa-ban text-destructive mr-2" aria-hidden="true"></i>Cancel e-Way Bill</h3>
              <button type="button" onClick={() => setCancelEwayModal(null)} className="text-muted-foreground hover:text-muted-foreground transition-colors inline-flex items-center justify-center min-w-[44px] min-h-[44px]" aria-label="Close"><Icons.Times size={20} /></button>
            </div>
            <div className="p-6 space-y-4 overflow-y-auto scrollbar-thin">
              <div className="flex items-start gap-3 bg-[var(--sb-warning-soft)] border border-[color-mix(in_oklch,var(--sb-warning)_30%,transparent)] rounded-lg p-3">
                <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-[color-mix(in_oklch,var(--sb-warning)_20%,transparent)] text-[var(--sb-warning-ink)] shrink-0"><i className="fa-solid fa-triangle-exclamation" aria-hidden="true"></i></span>
                <div><p className="text-sm font-bold text-[var(--sb-warning-ink)]">Cancel e-Way Bill within 24-hour window?</p><p className="text-xs text-[var(--sb-warning-ink)] font-medium mt-0.5">This action cannot be undone. Reason required.</p></div>
              </div>
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">e-Way Bill</p>
                <p className="text-sm font-mono font-semibold text-foreground">{cancelEwayModal.invoice.invoiceNumber || 'Draft'} — <span className="font-mono">{cancelEwayModal.ewayBillNo}</span></p>
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wider" htmlFor="eway-cancellationReason">Cancellation Reason <span className="text-destructive">*</span></label>
                <ThemedSelect id="eway-cancellationReason" value={cancelEwayModal.reason} onChange={e => setCancelEwayModal(prev => prev ? ({ ...prev, reason: e.target.value }) : prev)} className="input-field cursor-pointer">
                  <option value="Duplicate">Duplicate</option>
                  <option value="Data Entry Mistake">Data Entry Mistake</option>
                  <option value="Order Cancelled">Order Cancelled</option>
                  <option value="Others">Others</option>
                </ThemedSelect>
                <p className="text-xs text-muted-foreground italic mt-1">Reason is sent to NIC as part of the Cancel e-Way Bill API call.</p>
              </div>
            </div>

            <div className="p-4 border-t border-border bg-muted/50 flex space-x-3 justify-end">
              <div className="eq-row">
                <button type="button" onClick={() => setCancelEwayModal(null)} className="btn-secondary px-6">Close</button>
                <button type="button" onClick={confirmCancelEway} className="btn-danger px-6 py-2 rounded-lg text-sm font-semibold transition-colors flex items-center shadow-sm"><i className="fa-solid fa-ban mr-2" aria-hidden="true"></i>Confirm Cancel</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default React.memo(EwayBillPanel);
