
import type {
  Invoice,
  InvoiceItem,
  InvoiceTotals,
  InvoiceFields,
  TransactionType,
  SupplyType,
  DiscountType,
  TcsType,
} from '../types';

import { safeNum, round2 } from './validation';

import { isInterState as _isInterState, GST_RATE_CONFIG } from './gst';

type InvoiceForTotals = Partial<Omit<Invoice, 'fields' | 'transactionType' | 'supplyType' | 'discountType' | 'tcsType' | 'roundOffMode'>> & {
  fields?: InvoiceFields & { packingCharges?: boolean };
  transactionType?: TransactionType;
  supplyType?: SupplyType;
  discountType?: DiscountType;
  tcsType?: TcsType;
  roundOffMode?: 'nearest' | 'up' | 'down' | 'none';
  _company?: { isCompositionDealer?: boolean };
  packingCharges?: number | string;
  tdsRate?: number | string;
  _rev?: number | string;
};

export const FREIGHT_TAXABLE_CALC_VERSION = 2;

export function isFreightTaxableInvoice(inv: { _calcVersion?: number }): boolean {
  return inv._calcVersion !== undefined && inv._calcVersion >= FREIGHT_TAXABLE_CALC_VERSION;
}

type _PickAcc = Partial<InvoiceItem> & { _v?: number; _r?: number };

function _coerceItemTaxHeads(
  interState: boolean | null,
  cgRaw: number,
  sgRaw: number,
  igRaw: number,
): { cgst: number; sgst: number; igst: number } {
  let ig = igRaw, cg = cgRaw, sg = sgRaw;
  if (interState === true) {
    if (ig <= 0 && (cg > 0 || sg > 0)) ig = cg + sg;
    else if (ig > 0 && (cg > 0 || sg > 0)) ig = ig + cg + sg;
    cg = 0; sg = 0;
  } else if (interState === false) {
    if (ig > 0) { cg = ig / 2; sg = ig / 2; }
    ig = 0;
  }
  return { cgst: cg, sgst: sg, igst: ig };
}

export const coerceItemTaxHeads = _coerceItemTaxHeads;

const RCM_TRUTHY_VALUES: readonly string[] = ['yes', 'y', 'true', '1'];

export function isRcmInvoice(
  inv: { reverseCharge?: unknown; _totals?: { isRCM?: boolean | null } | null } | null | undefined,
): boolean {
  if (!inv) return false;
  const verdict = inv._totals?.isRCM;
  if (typeof verdict === 'boolean') return verdict;
  return RCM_TRUTHY_VALUES.includes(String(inv.reverseCharge).toLowerCase());
}

export const getInvoiceTotals = (inv: InvoiceForTotals): InvoiceTotals & { packingCharges: number } => {
  const items = inv.items || [];
  let sub = 0;
  items.forEach((i: InvoiceItem) => { sub += (i.manualTotal && safeNum(i.manualTotal) !== 0 ? safeNum(i.manualTotal) : (safeNum(i.quantity) * safeNum(i.price))); });
  sub = round2(sub);
  const hasDiscount = inv.fields?.discount !== false;
  const discVal = hasDiscount ? Math.max(0, safeNum(inv.discount)) : 0;
  const rawDiscAmt = hasDiscount && inv.discountType === 'percentage' ? sub * (discVal / 100) : discVal;
  const discAmt = sub >= 0
    ? round2(Math.min(Math.max(0, rawDiscAmt), sub))
    : round2(Math.max(sub, Math.min(0, rawDiscAmt)));
  const insurance = round2(inv.fields?.insurance !== false ? safeNum(inv.insurance) : 0);
  const packingCharges = round2(inv.fields?.packingCharges !== false ? safeNum(inv.packingCharges) : 0);
  const freightTaxable = isFreightTaxableInvoice(inv);
  const addOns = freightTaxable ? round2(packingCharges + insurance) : packingCharges;
  const txType0 = inv.transactionType || 'sale';
  const allowNegativeTaxable = txType0 === 'credit_note' || txType0 === 'purchase_debit_note';
  let taxable = allowNegativeTaxable
    ? (sub - discAmt + addOns)
    : Math.max(0, sub - discAmt + addOns);
  const factor = sub !== 0 ? Math.max(0, Math.min(1, (sub - discAmt) / sub)) : 1;
  const txType = inv.transactionType || 'sale';
  const compositionFlag = inv.sellerIsComposition === undefined
    ? !!(inv._company?.isCompositionDealer)
    : !!inv.sellerIsComposition;
  const isCompositionSale = compositionFlag && (txType === 'sale' || txType === 'quotation' || txType === 'credit_note' || txType === 'debit_note');
  const isExportSupply = !!inv.isExport && (inv.exportType ?? 'lut') !== 'deemed';
  const isSezSupply = !!inv.isSez;
  const interState: boolean | null =
    isExportSupply || isSezSupply
      ? true
      : inv.placeOfSupply && inv.sellerGst
        ? _isInterState(inv.sellerGst, inv.placeOfSupply)
        : null;
  let cg = 0, sg = 0, ig = 0, cess = 0;
  const addOnTotal = addOns;
  if (!isCompositionSale && items.length > 0) {
    const totalItemValue = sub;
    const packingPerItem = totalItemValue !== 0 ? addOns / totalItemValue : 0;
    let highestItemRate = 0;
    let highestItemCgst = 0, highestItemSgst = 0, highestItemIgst = 0, highestItemCess = 0;
    (inv.items || []).forEach((i: InvoiceItem) => {
      const _itemCgstRaw = Math.max(0, Math.min(GST_RATE_CONFIG.GST_RATE_MAX, safeNum(i.cgst)));
      const _itemSgstRaw = Math.max(0, Math.min(GST_RATE_CONFIG.GST_RATE_MAX, safeNum(i.sgst)));
      const _itemIgstRaw = Math.max(0, Math.min(GST_RATE_CONFIG.GST_RATE_MAX, safeNum(i.igst)));
      const itemValue = safeNum(i.manualTotal) !== 0 ? safeNum(i.manualTotal) : (safeNum(i.quantity) * safeNum(i.price));
      const itemTaxable = itemValue * factor;
      const itemWithAddOns = itemTaxable + (packingPerItem * itemValue);
      const _coerced = _coerceItemTaxHeads(interState, _itemCgstRaw, _itemSgstRaw, _itemIgstRaw);
      const itemIgst = _coerced.igst;
      const itemCgst = _coerced.cgst;
      const itemSgst = _coerced.sgst;
      const itemCess = Math.max(0, safeNum(i.cessRate));
      const totalRate = itemIgst + itemCgst + itemSgst;
      if (totalRate > highestItemRate) {
        highestItemRate = totalRate;
        highestItemCgst = itemCgst; highestItemSgst = itemSgst; highestItemIgst = itemIgst; highestItemCess = itemCess;
      }
      if (itemIgst > 0) { ig += itemWithAddOns * (itemIgst / 100); }
      else if (itemCgst > 0 || itemSgst > 0) {
        cg += itemWithAddOns * (itemCgst / 100);
        sg += itemWithAddOns * (itemSgst / 100);
      }
      if (itemCess > 0) cess += itemWithAddOns * (itemCess / 100);
    });
    if (Math.abs(totalItemValue) < 0.01 && addOnTotal > 0 && highestItemRate > 0) {
      if (highestItemIgst > 0) ig += addOnTotal * (highestItemIgst / 100);
      else if (highestItemCgst > 0 || highestItemSgst > 0) {
        cg += addOnTotal * (highestItemCgst / 100);
        sg += addOnTotal * (highestItemSgst / 100);
      }
      if (highestItemCess > 0) cess += addOnTotal * (highestItemCess / 100);
    }
  }
  cg = round2(cg); sg = round2(sg); ig = round2(ig); cess = round2(cess);
  const supplyType = inv.supplyType || 'independent';
  let compositeRate: { cgst: number; sgst: number; igst: number; cess: number } | null = null;
  if ((supplyType === 'composite' || supplyType === 'mixed') && (inv.items || []).length > 0 && !isCompositionSale) {
    const pickItem = supplyType === 'composite'
      ? (inv.items || []).reduce((mx: _PickAcc, i: InvoiceItem) => { const v = Math.abs(safeNum(i.manualTotal) !== 0 ? safeNum(i.manualTotal) : safeNum(i.quantity) * safeNum(i.price)); return v > (mx._v ?? -Infinity) ? { ...i, _v: v } : mx; }, { _v: -Infinity })
      : (inv.items || []).reduce((mx: _PickAcc, i: InvoiceItem) => { const r = Math.abs(safeNum(i.igst) || (safeNum(i.cgst) + safeNum(i.sgst))); return r > (mx._r ?? -Infinity) ? { ...i, _r: r } : mx; }, { _r: -Infinity });
    const _pickCgRaw = Math.max(0, Math.min(GST_RATE_CONFIG.GST_RATE_MAX, safeNum(pickItem.cgst)));
    const _pickSgRaw = Math.max(0, Math.min(GST_RATE_CONFIG.GST_RATE_MAX, safeNum(pickItem.sgst)));
    const _pickIgRaw = Math.max(0, Math.min(GST_RATE_CONFIG.GST_RATE_MAX, safeNum(pickItem.igst)));
    const pickCess = Math.max(0, safeNum(pickItem.cessRate));
    const _pickCoerced = _coerceItemTaxHeads(interState, _pickCgRaw, _pickSgRaw, _pickIgRaw);
    compositeRate = { cgst: _pickCoerced.cgst, sgst: _pickCoerced.sgst, igst: _pickCoerced.igst, cess: pickCess };
    cg = 0; sg = 0; ig = 0;
    if (compositeRate.igst > 0) ig = round2(taxable * (compositeRate.igst / 100));
    else { cg = round2(taxable * (compositeRate.cgst / 100)); sg = round2(taxable * (compositeRate.sgst / 100)); }
    cess = round2(taxable * (compositeRate.cess / 100));
  }
  const isRCM = RCM_TRUTHY_VALUES.includes(String(inv.reverseCharge).toLowerCase());
  if (inv.gstInclusive && !isCompositionSale) {
    const netBase = sub - discAmt; 
    const grossSub = netBase + addOns;
    if (netBase !== 0 && grossSub !== 0 && Math.abs(cg + sg + ig + cess) > 0) {
      if (compositeRate) {
        const rIg = compositeRate.igst / 100;
        const rCg = compositeRate.cgst / 100;
        const rSg = compositeRate.sgst / 100;
        const rCs = compositeRate.cess / 100;
        const r = rIg + rCg + rSg + rCs;
        if (r > 0) {
          const netTaxable = grossSub / (1 + r);
          const taxPortion = grossSub - netTaxable;
          if (rIg > 0) ig = round2(taxPortion * (rIg / r));
          if (rCg > 0) cg = round2(taxPortion * (rCg / r));
          if (rSg > 0) sg = round2(taxPortion * (rSg / r));
          if (rCs > 0) cess = round2(taxPortion * (rCs / r));
          taxable = round2(netTaxable);
        }
      } else {
        const totalItemValue = sub;
        const packingPerItem = totalItemValue !== 0 ? addOns / totalItemValue : 0;
        let incCg = 0, incSg = 0, incIg = 0, incCess = 0;
        (inv.items || []).forEach((i: InvoiceItem) => {
          const itemValue = safeNum(i.manualTotal) !== 0 ? safeNum(i.manualTotal) : (safeNum(i.quantity) * safeNum(i.price));
          const itemTaxable = itemValue * factor;
          const itemWithAddOns = itemTaxable + (packingPerItem * itemValue);
          if (itemWithAddOns === 0) return;
          const lineSign = itemWithAddOns < 0 ? -1 : 1;
          const grossAbs = Math.abs(itemWithAddOns);
          const _coerced = _coerceItemTaxHeads(
            interState,
            Math.max(0, Math.min(GST_RATE_CONFIG.GST_RATE_MAX, safeNum(i.cgst))),
            Math.max(0, Math.min(GST_RATE_CONFIG.GST_RATE_MAX, safeNum(i.sgst))),
            Math.max(0, Math.min(GST_RATE_CONFIG.GST_RATE_MAX, safeNum(i.igst))),
          );
          const itemIgst = _coerced.igst;
          const itemCgst = _coerced.cgst;
          const itemSgst = _coerced.sgst;
          const itemCess = Math.max(0, safeNum(i.cessRate));
          if (itemIgst > 0) {
            const rIg = itemIgst / 100;
            const rCs = itemCess / 100;
            const r = rIg + rCs;
            if (r > 0) {
              const t = grossAbs / (1 + r);
              const taxPortion = grossAbs - t;
              incIg += lineSign * taxPortion * (rIg / r);
              if (rCs > 0) incCess += lineSign * taxPortion * (rCs / r);
            }
          } else if (itemCgst > 0 || itemSgst > 0) {
            const rCgst = itemCgst / 100;
            const rSgst = itemSgst / 100;
            const rCs = itemCess / 100;
            const r = rCgst + rSgst + rCs;
            if (r > 0) {
              const t = grossAbs / (1 + r);
              const taxPortion = grossAbs - t;
              if (rCgst > 0) incCg += lineSign * taxPortion * (rCgst / r);
              if (rSgst > 0) incSg += lineSign * taxPortion * (rSgst / r);
              if (rCs > 0) incCess += lineSign * taxPortion * (rCs / r);
            }
          } else if (itemCess > 0) {
            const rCs = itemCess / 100;
            const t = grossAbs / (1 + rCs);
            incCess += lineSign * (grossAbs - t);
          }
        });
        cg = round2(incCg); sg = round2(incSg); ig = round2(incIg); cess = round2(incCess);
        taxable = round2(grossSub - cg - sg - ig - cess);
      }
    }
  }
  const isZeroRatedExportSupply =
    (isExportSupply && (inv.exportType ?? 'lut') === 'lut') ||
    (isSezSupply && inv.sezType === 'without_igst');
  if (isZeroRatedExportSupply) {
    cg = 0; sg = 0; ig = 0; cess = 0;
  }
  const tcsVal = round2(inv.fields?.tcs !== false
    ? (inv.tcsType === 'flat'
      ? Math.max(0, safeNum(inv.tcsRate))
      : Math.max(0, Math.min(GST_RATE_CONFIG.TCS_RATE_MAX, safeNum(inv.tcsRate))))
    : 0);
  const tcsAmount = round2(inv.tcsType === 'flat' ? tcsVal : taxable * (tcsVal / 100));
  const tdsVal = round2(inv.fields?.tds !== false ? Math.max(0, Math.min(GST_RATE_CONFIG.TDS_RATE_MAX, safeNum(inv.tdsRate))) : 0);
  const tdsBase = isRCM
    ? (taxable + (freightTaxable ? 0 : insurance))
    : (taxable + cg + sg + ig + cess + (freightTaxable ? 0 : insurance));
  const tdsAmount = round2(tdsBase * (tdsVal / 100));
  const rawGrandTotal = taxable + (freightTaxable ? 0 : insurance) + (isRCM ? 0 : (cg + sg + ig + cess)) + tcsAmount;
  let grandTotal, roundOff;
  if (inv.lockTotal && inv.lockedGrandTotal !== '' && inv.lockedGrandTotal !== null && safeNum(inv.lockedGrandTotal) !== 0) { grandTotal = safeNum(inv.lockedGrandTotal); roundOff = round2(grandTotal - rawGrandTotal); }
  else {
    const mode = inv.roundOffMode || 'nearest';
    if (mode === 'up') grandTotal = Math.sign(rawGrandTotal) * Math.ceil(Math.abs(rawGrandTotal));
    else if (mode === 'down') grandTotal = Math.sign(rawGrandTotal) * Math.floor(Math.abs(rawGrandTotal));
    else if (mode === 'none') grandTotal = round2(rawGrandTotal);
    else grandTotal = Math.sign(rawGrandTotal) * Math.round(Math.abs(rawGrandTotal) + 1e-9);
    roundOff = round2(grandTotal - rawGrandTotal);
  }
  const amountPaid = Math.max(0, safeNum(inv.amountPaid));
  const effectivePaidForBalance = amountPaid + tdsAmount;
  const balance = round2(Math.max(0, grandTotal - effectivePaidForBalance));
  const effectiveAmountPaid = txType === 'credit_note' ? Math.min(amountPaid, grandTotal) : amountPaid;
  const creditAdvance = round2(Math.max(0, effectiveAmountPaid - grandTotal));
  let status: InvoiceTotals['status'] = 'Unpaid';
  if (effectivePaidForBalance >= Math.abs(grandTotal) - 0.01 && Math.abs(grandTotal) >= 0.01) status = 'Paid';
  else if (amountPaid > 0) status = 'Partial';
  if (grandTotal === 0 && (inv.items || []).length > 0) {
    const allItemsGenuinelyZero = (inv.items || []).every(i => {
      const itemValue = safeNum(i.manualTotal) !== 0
        ? safeNum(i.manualTotal)
        : safeNum(i.quantity) * safeNum(i.price);
      return itemValue === 0;
    });
    if (allItemsGenuinelyZero) status = 'Paid';
  }
  return { subTotal: sub, discountAmount: discAmt, taxableAmount: taxable, totalCgst: cg, totalSgst: sg, totalIgst: ig, totalCess: cess, insurance, packingCharges, tcsRate: tcsVal, tcsAmount, tdsRate: tdsVal, tdsAmount, roundOff, grandTotal, amountPaid, balance, status, isRCM, isCompositionSale, rcmAmount: isRCM ? round2(cg + sg + ig + cess) : 0, creditAdvance };
};

const _totalsCache = new WeakMap<InvoiceForTotals, { value: InvoiceTotals & { packingCharges: number }; _rev: string | number }>();

function _fnv1aHash(str: string): string {
  let hash = 0x811c9dc5; 
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

export const getCachedTotals = (inv: InvoiceForTotals): InvoiceTotals & { packingCharges: number } => {
  if (!inv || typeof inv !== 'object') {
    return {
      subTotal: 0, discountAmount: 0, taxableAmount: 0,
      totalCgst: 0, totalSgst: 0, totalIgst: 0, totalCess: 0,
      insurance: 0, packingCharges: 0,
      tcsRate: 0, tcsAmount: 0, tdsRate: 0, tdsAmount: 0,
      roundOff: 0, grandTotal: 0, amountPaid: 0, balance: 0,
      status: 'Unpaid', isRCM: false, isCompositionSale: false,
      rcmAmount: 0, creditAdvance: 0,
    } as InvoiceTotals & { packingCharges: number };
  }
  const f = inv.fields || ({} as InvoiceFields & { packingCharges?: boolean });
  const companyKey = inv._company ? `c${inv._company.isCompositionDealer ? 1 : 0}` : 'cU';
  const contentStr = `${inv.transactionType || 'sale'}:${inv.items?.length || 0}:${inv.discount}:${inv.discountType}:${inv.insurance}:${inv.packingCharges}:${inv._calcVersion ?? 0}:${inv.tcsRate}:${inv.tcsType}:${inv.tdsRate}:${inv.reverseCharge}:${inv.gstInclusive}:${inv.supplyType}:${inv.roundOffMode}:${inv.lockTotal}:${inv.lockedGrandTotal}:${inv.placeOfSupply}:${inv.sellerGst}:${inv.sellerIsComposition === undefined ? 'U' : (inv.sellerIsComposition ? 1 : 0)}:${companyKey}:${inv.amountPaid}:${inv.isExport ? 1 : 0}:${inv.exportType || ''}:${inv.isSez ? 1 : 0}:${inv.sezType || ''}:${inv.isImport ? 1 : 0}:${f.discount === false ? 0 : 1}:${f.insurance === false ? 0 : 1}:${f.packingCharges === false ? 0 : 1}:${f.tcs === false ? 0 : 1}:${f.tds === false ? 0 : 1}:${(inv.items || []).map(i => `${i.quantity}|${i.price}|${i.manualTotal || ''}|${i.hsn || ''}|${i.cgst || 0}|${i.sgst || 0}|${i.igst || 0}|${i.cessRate || 0}|${i.unit || ''}`).join(';;')}`;
  const rev: string | number = inv._rev ? `${inv._rev}:${_fnv1aHash(contentStr)}` : ('h' + _fnv1aHash(contentStr));
  const cached = _totalsCache.get(inv);
  if (cached && cached._rev === rev) return cached.value;
  const value = getInvoiceTotals(inv);
  _totalsCache.set(inv, { value, _rev: rev });
  return value;
};
