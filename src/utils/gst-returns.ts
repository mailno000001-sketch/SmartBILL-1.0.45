import { safeNum, round2, getCachedTotals, MS_PER_DAY, formatDDMMYYYY, normalizeDate, isRcmInvoice, mixStringIntoHash } from './smartbill-utils';
import { isFreightTaxableInvoice } from './gst-engine';
import { GST_RATE_CONFIG, isInterState, getStateCodeFromPos, b2clThresholdFor } from './gst';
import type { Invoice, Company, InvoiceTotals } from '@/types';

type LedgerEntry = Invoice;

export function parseFy(fy: string | null | undefined): { sy: number; ey: number; syFull: number; eyFull: number } | null {
  if (!fy) return null;
  const str = String(fy).trim();
  const m = /^(\d{4})-(\d{2}|\d{4})$/.exec(str);
  if (!m) return null;
  const sy = parseInt(m[1], 10);
  const eyRaw = m[2];
  const ey = eyRaw.length === 4 ? parseInt(eyRaw, 10) : 2000 + parseInt(eyRaw, 10);
  if (isNaN(sy) || isNaN(ey) || ey !== sy + 1) return null;
  return { sy, ey, syFull: sy, eyFull: ey };
}

export interface Gstr9CachedResult {
  partI: { gstin: string; fy: string; legalName: string; tradeName: string };
  itcAvailable: TaxRow;
  itcReversed: TaxRow;
  itcNet: TaxRow;
  partIII: {
    outwardSupplies: { b2b: TaxRow; b2c: TaxRow; exports: TaxRow; creditNotes: TaxRow; debitNotes: TaxRow };
    inwardSupplies: { purchases: TaxRow; rcm: TaxRow };
  };
  outputTax: TaxRow;
  taxPaid: TaxRow;
  partV: {
    outputTaxLiability: TaxRow;
    itcUtilized: TaxRow;
    taxPaidCash: TaxRow;
    taxPaidItc: TaxRow;
    totalTaxPaid: TaxRow;
    rcmTaxPayable: TaxRow;
    closingItc: TaxRow;
  };
  partVI: { trans1Itc: number; trans2Itc: number };
  partVII: Array<{ hsn: string; qty: number; taxable: number; cgst: number; sgst: number; igst: number; cess: number }>;
}

const _gstr3bCache = new WeakMap<LedgerEntry[], Map<string, Gstr3bResult>>();
const _gstr9Cache = new WeakMap<LedgerEntry[], Map<string, Gstr9CachedResult>>();

function ledgerChecksum(ledger: LedgerEntry[]): string {
  if (!ledger || ledger.length === 0) return '0';
  let sum = 0;
  for (const inv of ledger) {
    const rt = inv as unknown as Record<string, unknown>;
    const rev = (rt._rev || rt.updatedAt || 0) as number;
    const t = inv?._totals;
    const total = t?.grandTotal || 0;
    const totalTax = (t?.totalCgst || 0) + (t?.totalSgst || 0) + (t?.totalIgst || 0) + (t?.totalCess || 0);
    const taxable = t?.taxableAmount || 0;
    let fieldHash = 0;
    const addStr = (s: string | number | undefined) => { fieldHash = mixStringIntoHash(fieldHash, s); };
    addStr(inv?.id);
    addStr(inv?.invoiceNumber);
    addStr(inv?.date);
    addStr(inv?.buyerName);
    addStr(inv?.buyerGst);
    addStr(inv?.sellerGst);
    addStr(inv?.placeOfSupply);
    addStr(inv?.transactionType);
    addStr(inv?.reverseCharge);
    addStr(inv?.items?.length);
    addStr(inv?.isExport === undefined ? undefined : String(inv.isExport));
    addStr(inv?.exportType);
    addStr(inv?.isSez === undefined ? undefined : String(inv.isSez));
    addStr(inv?.sezType);
    if (Array.isArray(inv?.items)) {
      for (const it of inv.items) {
        addStr(it?.hsn);
        addStr(it?.description);
      }
    }
    sum += fieldHash + rev + Math.round(total * 100) + Math.round(totalTax * 100) + Math.round(taxable * 100);
  }
  return `${ledger.length}:${sum}`;
}

export interface Gstr3bLateFee {
  daysLate: number;
  isNil: boolean;
  cgst: number;
  sgst: number;
  igst: number;
  total: number;
}
export interface Gstr3bResult {
  outward: {
    b2b: TaxRow; b2c: TaxRow; exports: TaxRow; debitNotes: TaxRow;
  };
  rcmInward: TaxRow;
  exemptOutward: TaxRow;
  exemptInward: TaxRow;
  itc: {
    available: TaxRow;
    reversed: TaxRow;
    net: TaxRow;
    closing: TaxRow;
  };
  itcRcm: TaxRow;
  taxPayable: {
    output: TaxRow;
    itcUsed: TaxRow;
    netPayable: TaxRow;
    rcmCash: TaxRow;
  };
  lateFee: Gstr3bLateFee;
}
export interface TaxRow { taxable: number; cgst: number; sgst: number; igst: number; cess: number; }
const zeroRow = (): TaxRow => ({ taxable: 0, cgst: 0, sgst: 0, igst: 0, cess: 0 });
const zeroLateFee = (): Gstr3bLateFee => ({ daysLate: 0, isNil: false, cgst: 0, sgst: 0, igst: 0, total: 0 });
const addRow = (a: TaxRow, t: InvoiceTotals) => { a.taxable += t.taxableAmount || 0; a.cgst += t.totalCgst || 0; a.sgst += t.totalSgst || 0; a.igst += t.totalIgst || 0; a.cess += t.totalCess || 0; };
const subRow = (a: TaxRow, t: InvoiceTotals) => { a.taxable -= t.taxableAmount || 0; a.cgst -= t.totalCgst || 0; a.sgst -= t.totalSgst || 0; a.igst -= t.totalIgst || 0; a.cess -= t.totalCess || 0; };
const roundRow = (a: TaxRow) => { a.taxable = round2(a.taxable); a.cgst = round2(a.cgst); a.sgst = round2(a.sgst); a.igst = round2(a.igst); a.cess = round2(a.cess); };

export interface Rule88aSetoffResult {
  itcUsed: TaxRow;
  netPayable: TaxRow;
  closingItc: TaxRow;
}
export const RULE_88A_OPTIMAL_FROM_PERIOD = '2026-11';

export interface Rule88aSetoffOptions {
  period?: string;
}

function applyRule88aLegacy(output: TaxRow, netItc: TaxRow): Rule88aSetoffResult {
  const outIgst = Math.max(0, output.igst);
  const outCgst = Math.max(0, output.cgst);
  const outSgst = Math.max(0, output.sgst);
  let igstCredit = Math.max(0, netItc.igst);
  let cgstCredit = Math.max(0, netItc.cgst);
  let sgstCredit = Math.max(0, netItc.sgst);
  const igstToIgst = Math.min(igstCredit, outIgst);
  igstCredit -= igstToIgst;
  const igstToCgst = Math.min(igstCredit, outCgst);
  igstCredit -= igstToCgst;
  const igstToSgst = Math.min(igstCredit, outSgst);
  igstCredit -= igstToSgst;
  const cgstToCgst = Math.min(cgstCredit, Math.max(0, outCgst - igstToCgst));
  cgstCredit -= cgstToCgst;
  const cgstToIgst = Math.min(cgstCredit, Math.max(0, outIgst - igstToIgst));
  cgstCredit -= cgstToIgst;
  const sgstToSgst = Math.min(sgstCredit, Math.max(0, outSgst - igstToSgst));
  sgstCredit -= sgstToSgst;
  const sgstToIgst = Math.min(sgstCredit, Math.max(0, outIgst - igstToIgst - cgstToIgst));
  sgstCredit -= sgstToIgst;
  const cessUsed = Math.min(Math.max(0, output.cess), Math.max(0, netItc.cess));
  const cessCredit = Math.max(0, netItc.cess) - cessUsed;
  const itcUsed: TaxRow = {
    taxable: 0,
    igst: round2(igstToIgst + cgstToIgst + sgstToIgst),
    cgst: round2(igstToCgst + cgstToCgst),
    sgst: round2(igstToSgst + sgstToSgst),
    cess: round2(cessUsed),
  };
  const netPayable: TaxRow = {
    taxable: 0,
    igst: round2(Math.max(0, outIgst - itcUsed.igst)),
    cgst: round2(Math.max(0, outCgst - itcUsed.cgst)),
    sgst: round2(Math.max(0, outSgst - itcUsed.sgst)),
    cess: round2(Math.max(0, output.cess - cessUsed)),
  };
  const closingItc: TaxRow = {
    taxable: 0,
    igst: round2(igstCredit),
    cgst: round2(cgstCredit),
    sgst: round2(sgstCredit),
    cess: round2(cessCredit),
  };
  return { itcUsed, netPayable, closingItc };
}

export function applyRule88aSetoff(output: TaxRow, netItc: TaxRow, options?: Rule88aSetoffOptions): Rule88aSetoffResult {
  if (options?.period && options.period < RULE_88A_OPTIMAL_FROM_PERIOD) {
    return applyRule88aLegacy(output, netItc);
  }

  const outIgst = Math.max(0, output.igst);
  const outCgst = Math.max(0, output.cgst);
  const outSgst = Math.max(0, output.sgst);
  let igstCredit = Math.max(0, netItc.igst);
  let cgstCredit = Math.max(0, netItc.cgst);
  let sgstCredit = Math.max(0, netItc.sgst);

  const igstToIgst = Math.min(igstCredit, outIgst);
  igstCredit -= igstToIgst;
  const gapCgst = Math.max(0, outCgst - cgstCredit);
  const totalIgstToCs = Math.min(igstCredit, outCgst + outSgst);
  const lo = Math.max(0, totalIgstToCs - outSgst);
  const hi = Math.min(totalIgstToCs, outCgst);
  const igstToCgst = Math.min(Math.max(gapCgst, lo), hi);
  const igstToSgst = totalIgstToCs - igstToCgst;
  igstCredit -= totalIgstToCs;
  const cgstToCgst = Math.min(cgstCredit, Math.max(0, outCgst - igstToCgst));
  cgstCredit -= cgstToCgst;
  const cgstToIgst = Math.min(cgstCredit, Math.max(0, outIgst - igstToIgst));
  cgstCredit -= cgstToIgst;
  const sgstToSgst = Math.min(sgstCredit, Math.max(0, outSgst - igstToSgst));
  sgstCredit -= sgstToSgst;
  const sgstToIgst = Math.min(sgstCredit, Math.max(0, outIgst - igstToIgst - cgstToIgst));
  sgstCredit -= sgstToIgst;
  const cessUsed = Math.min(Math.max(0, output.cess), Math.max(0, netItc.cess));
  const cessCredit = Math.max(0, netItc.cess) - cessUsed;
  const itcUsed: TaxRow = {
    taxable: 0,
    igst: round2(igstToIgst + cgstToIgst + sgstToIgst),
    cgst: round2(igstToCgst + cgstToCgst),
    sgst: round2(igstToSgst + sgstToSgst),
    cess: round2(cessUsed),
  };
  const netPayable: TaxRow = {
    taxable: 0,
    igst: round2(Math.max(0, outIgst - itcUsed.igst)),
    cgst: round2(Math.max(0, outCgst - itcUsed.cgst)),
    sgst: round2(Math.max(0, outSgst - itcUsed.sgst)),
    cess: round2(Math.max(0, output.cess - cessUsed)),
  };
  const closingItc: TaxRow = {
    taxable: 0,
    igst: round2(igstCredit),
    cgst: round2(cgstCredit),
    sgst: round2(sgstCredit),
    cess: round2(cessCredit),
  };
  return { itcUsed, netPayable, closingItc };
}

export interface ComputeLateFeeOptions {
  prevTurnover?: number;
}
export function computeLateFee(
  filingDate: string | null | undefined,
  dueDate: string | null | undefined,
  isNil: boolean,
  options?: ComputeLateFeeOptions,
): Gstr3bLateFee {
  if (!filingDate || !dueDate) return zeroLateFee();
  const filedMs = new Date(filingDate).getTime();
  const dueMs = new Date(dueDate).getTime();
  if (isNaN(filedMs) || isNaN(dueMs)) return zeroLateFee();
  const daysLate = Math.max(0, Math.floor((filedMs - dueMs) / MS_PER_DAY));
  if (daysLate === 0) return { daysLate: 0, isNil, cgst: 0, sgst: 0, igst: 0, total: 0 };
  const cfg = GST_RATE_CONFIG.LATE_FEE;
  let perDayCgst: number;
  let capCgst: number;
  if (isNil) {
    perDayCgst = cfg.NIL_PER_DAY_CGST;
    capCgst = cfg.NIL_CAP_CGST;
  } else {
    perDayCgst = cfg.NON_NIL_PER_DAY_CGST;
    const prevTurnover = options?.prevTurnover;
    const tiers = cfg.NON_NIL_TIERS;
    if (prevTurnover === undefined || prevTurnover === null || isNaN(prevTurnover)) {
      capCgst = cfg.NON_NIL_CAP_CGST_DEFAULT;
    } else {
      const tier = tiers.find(t => prevTurnover <= t.maxPrevTurnover);
      capCgst = tier ? tier.capCgst : cfg.NON_NIL_CAP_CGST_DEFAULT;
    }
  }
  const rawCgst = perDayCgst * daysLate;
  const cgst = capCgst > 0 ? Math.min(rawCgst, capCgst) : rawCgst;
  const sgst = cgst;
  return { daysLate, isNil, cgst: round2(cgst), sgst: round2(sgst), igst: 0, total: round2(cgst + sgst) };
}

export interface CalculateGstr3bOptions {
  filingDate?: string;
  dueDate?: string;
  prevTurnover?: number;
  itcReversals?: ItcReversalAmounts;
}

export interface ItcReversalAmounts {
  cgst?: number;
  sgst?: number;
  igst?: number;
  cess?: number;
}

export function calculateGstr3b(
  salesLedger: LedgerEntry[],
  purchaseLedger: LedgerEntry[],
  period: { year: string; month: string },
  options?: CalculateGstr3bOptions,
): Gstr3bResult {
  const _ir = options?.itcReversals;
  const cacheKey = `${period.year}-${period.month}|s=${ledgerChecksum(salesLedger)}|p=${ledgerChecksum(purchaseLedger)}|fd=${options?.filingDate || ''}|dd=${options?.dueDate || ''}|pt=${options?.prevTurnover ?? ''}|ir=${_ir ? `${safeNum(_ir.cgst)}_${safeNum(_ir.sgst)}_${safeNum(_ir.igst)}_${safeNum(_ir.cess)}` : ''}`;
  let periodMap = _gstr3bCache.get(salesLedger);
  if (periodMap) {
    const cached = periodMap.get(cacheKey);
    if (cached) return cached;
    if (periodMap.size >= 10) {
      const firstKey = periodMap.keys().next().value;
      if (firstKey !== undefined) periodMap.delete(firstKey);
    }
  }
  const inPeriod = (date: string) => date && date.substring(0, 7) === `${period.year}-${String(period.month).padStart(2, '0')}`;
  const r: Gstr3bResult = {
    outward: { b2b: zeroRow(), b2c: zeroRow(), exports: zeroRow(), debitNotes: zeroRow() },
    rcmInward: zeroRow(),
    exemptOutward: zeroRow(),
    exemptInward: zeroRow(),
    itc: { available: zeroRow(), reversed: zeroRow(), net: zeroRow(), closing: zeroRow() },
    itcRcm: zeroRow(),
    taxPayable: { output: zeroRow(), itcUsed: zeroRow(), netPayable: zeroRow(), rcmCash: zeroRow() },
    lateFee: zeroLateFee(),
  };
  salesLedger.forEach(inv => {
    if (!inPeriod(inv.date)) return;
    const t = inv._totals || getCachedTotals(inv);
    const tType = inv.transactionType || 'sale';
    const isB2B = !!inv.buyerGst;
    const isExport = !!inv.isExport;
    const isZeroTax = (t.totalCgst + t.totalSgst + t.totalIgst + (t.totalCess || 0)) === 0;
    if (tType === 'sale') {
      const isRcmSale = isRcmInvoice(inv);
      if (isRcmSale) {
        const taxableOnly: InvoiceTotals = { ...t, totalCgst: 0, totalSgst: 0, totalIgst: 0, totalCess: 0 };
        if (isZeroTax && !isExport) addRow(r.exemptOutward, taxableOnly);
        else if (isExport) addRow(r.outward.exports, taxableOnly);
        else if (isB2B) addRow(r.outward.b2b, taxableOnly);
        else addRow(r.outward.b2c, taxableOnly);
      } else if (isZeroTax && !isExport) {
        addRow(r.exemptOutward, t);
      } else if (isExport) addRow(r.outward.exports, t);
      else if (isB2B) addRow(r.outward.b2b, t);
      else addRow(r.outward.b2c, t);
    } else if (tType === 'credit_note') {
      const absTotals: InvoiceTotals = {
        ...t,
        taxableAmount: Math.abs(t.taxableAmount || 0),
        totalCgst: Math.abs(t.totalCgst || 0),
        totalSgst: Math.abs(t.totalSgst || 0),
        totalIgst: Math.abs(t.totalIgst || 0),
        totalCess: Math.abs(t.totalCess || 0),
      };
      if (isRcmInvoice(inv)) {
        absTotals.totalCgst = 0; absTotals.totalSgst = 0; absTotals.totalIgst = 0; absTotals.totalCess = 0;
      }
      if (isZeroTax && !isExport) subRow(r.exemptOutward, absTotals);
      else if (isExport) subRow(r.outward.exports, absTotals);
      else if (isB2B) subRow(r.outward.b2b, absTotals);
      else subRow(r.outward.b2c, absTotals);
    } else if (tType === 'debit_note') {
      const isRcmDn = isRcmInvoice(inv);
      if (isZeroTax && !isExport) {
        addRow(r.exemptOutward, t);
      } else if (isRcmDn) {
        addRow(r.outward.debitNotes, { ...t, totalCgst: 0, totalSgst: 0, totalIgst: 0, totalCess: 0 });
      } else {
        addRow(r.outward.debitNotes, t);
      }
    }
  });
  purchaseLedger.forEach(inv => {
    if (!inPeriod(inv.date)) return;
    const t = inv._totals || getCachedTotals(inv);
    const tType = inv.transactionType || 'purchase';
    const isRCM = isRcmInvoice(inv);
    if (tType === 'purchase_debit_note') {
      const absTotals: InvoiceTotals = {
        ...t,
        taxableAmount: Math.abs(t.taxableAmount || 0),
        totalCgst: Math.abs(t.totalCgst || 0),
        totalSgst: Math.abs(t.totalSgst || 0),
        totalIgst: Math.abs(t.totalIgst || 0),
        totalCess: Math.abs(t.totalCess || 0),
      };
      if (isRCM) {
        if ((absTotals.totalCgst + absTotals.totalSgst + absTotals.totalIgst + (absTotals.totalCess || 0)) === 0) {
          r.exemptInward.taxable -= absTotals.taxableAmount;
        } else {
          subRow(r.rcmInward, absTotals);
          subRow(r.itcRcm, absTotals);
          subRow(r.taxPayable.output, absTotals);
        }
      } else {
        subRow(r.itc.available, absTotals);
      }
    } else if (isRCM) {
      if ((t.totalCgst + t.totalSgst + t.totalIgst + (t.totalCess || 0)) === 0) {
        r.exemptInward.taxable += t.taxableAmount || 0;
      } else {
        addRow(r.rcmInward, t); addRow(r.itcRcm, t); addRow(r.taxPayable.output, t);
      }
    }
    else if (tType === 'purchase') {
      addRow(r.itc.available, t);
    }
  });
  r.taxPayable.output.cgst += r.outward.b2b.cgst + r.outward.b2c.cgst + r.outward.debitNotes.cgst;
  r.taxPayable.output.sgst += r.outward.b2b.sgst + r.outward.b2c.sgst + r.outward.debitNotes.sgst;
  r.taxPayable.output.igst += r.outward.b2b.igst + r.outward.b2c.igst + r.outward.debitNotes.igst + r.outward.exports.igst;
  r.taxPayable.output.cgst += r.outward.exports.cgst;
  r.taxPayable.output.sgst += r.outward.exports.sgst;
  r.taxPayable.output.cess += r.outward.b2b.cess + r.outward.b2c.cess + r.outward.debitNotes.cess + r.outward.exports.cess;
  r.taxPayable.output.taxable += r.outward.b2b.taxable + r.outward.b2c.taxable + r.outward.debitNotes.taxable + r.outward.exports.taxable + r.exemptOutward.taxable;
  if (options?.itcReversals) {
    r.itc.reversed.cgst = round2(r.itc.reversed.cgst + safeNum(options.itcReversals.cgst));
    r.itc.reversed.sgst = round2(r.itc.reversed.sgst + safeNum(options.itcReversals.sgst));
    r.itc.reversed.igst = round2(r.itc.reversed.igst + safeNum(options.itcReversals.igst));
    r.itc.reversed.cess = round2(r.itc.reversed.cess + safeNum(options.itcReversals.cess));
  }
  const regularNet: TaxRow = {
    taxable: 0,
    cgst: round2(r.itc.available.cgst - r.itc.reversed.cgst),
    sgst: round2(r.itc.available.sgst - r.itc.reversed.sgst),
    igst: round2(r.itc.available.igst - r.itc.reversed.igst),
    cess: round2(r.itc.available.cess - r.itc.reversed.cess),
  };
  r.itc.net.cgst = round2(regularNet.cgst + r.itcRcm.cgst);
  r.itc.net.sgst = round2(regularNet.sgst + r.itcRcm.sgst);
  r.itc.net.igst = round2(regularNet.igst + r.itcRcm.igst);
  r.itc.net.cess = round2(regularNet.cess + r.itcRcm.cess);
  const nonRcmOutput: TaxRow = {
    taxable: 0,
    cgst: r.taxPayable.output.cgst - r.rcmInward.cgst,
    sgst: r.taxPayable.output.sgst - r.rcmInward.sgst,
    igst: r.taxPayable.output.igst - r.rcmInward.igst,
    cess: r.taxPayable.output.cess - r.rcmInward.cess,
  };
  const setoff = applyRule88aSetoff(nonRcmOutput, regularNet, {
    period: `${period.year}-${String(period.month).padStart(2, '0')}`,
  });
  r.taxPayable.itcUsed = setoff.itcUsed;
  r.taxPayable.rcmCash = {
    taxable: 0,
    cgst: round2(Math.max(0, r.rcmInward.cgst)),
    sgst: round2(Math.max(0, r.rcmInward.sgst)),
    igst: round2(Math.max(0, r.rcmInward.igst)),
    cess: round2(Math.max(0, r.rcmInward.cess)),
  };
  r.taxPayable.netPayable = {
    taxable: 0,
    cgst: round2(setoff.netPayable.cgst + r.taxPayable.rcmCash.cgst),
    sgst: round2(setoff.netPayable.sgst + r.taxPayable.rcmCash.sgst),
    igst: round2(setoff.netPayable.igst + r.taxPayable.rcmCash.igst),
    cess: round2(setoff.netPayable.cess + r.taxPayable.rcmCash.cess),
  };
  r.itc.closing = {
    taxable: 0,
    cgst: round2(setoff.closingItc.cgst + r.itcRcm.cgst),
    sgst: round2(setoff.closingItc.sgst + r.itcRcm.sgst),
    igst: round2(setoff.closingItc.igst + r.itcRcm.igst),
    cess: round2(setoff.closingItc.cess + r.itcRcm.cess),
  };
  const isNilReturn = (r.taxPayable.output.cgst + r.taxPayable.output.sgst + r.taxPayable.output.igst + r.taxPayable.output.cess) <= 0
    && (r.itc.available.cgst + r.itc.available.sgst + r.itc.available.igst + r.itc.available.cess
      + r.itcRcm.cgst + r.itcRcm.sgst + r.itcRcm.igst + r.itcRcm.cess) <= 0;
  r.lateFee = computeLateFee(options?.filingDate, options?.dueDate, isNilReturn, { prevTurnover: options?.prevTurnover });
  Object.values(r.outward).forEach(roundRow); roundRow(r.rcmInward);
  roundRow(r.exemptOutward); roundRow(r.exemptInward); roundRow(r.itcRcm);
  Object.values(r.itc).forEach(roundRow); Object.values(r.taxPayable).forEach(roundRow);
  if (!periodMap) { periodMap = new Map(); _gstr3bCache.set(salesLedger, periodMap); }
  periodMap.set(cacheKey, r);
  return r;
}

const UQC_MAP: Record<string, string> = {
  nos: 'NOS', no: 'NOS', number: 'NOS', numbers: 'NOS', pieces: 'NOS', piece: 'NOS', pcs: 'NOS',
  kg: 'KGS', kgs: 'KGS', kilogram: 'KGS', kilograms: 'KGS',
  gm: 'GMS', gms: 'GMS', gram: 'GMS', grams: 'GMS',
  mtr: 'MTR', mtrs: 'MTR', meter: 'MTR', meters: 'MTR',
  m: 'MTR', cm: 'CMS', mm: 'MMS',
  ltr: 'LTR', ltrs: 'LTR', litre: 'LTR', liters: 'LTR', l: 'LTR',
  ml: 'MLT',
  box: 'BOX', boxes: 'BOX',
  roll: 'RLS', rolls: 'RLS',
  set: 'SET', sets: 'SET',
  pair: 'PRS', pairs: 'PRS',
  ft: 'FEET', feet: 'FEET',
  sqft: 'SQF', sqm: 'SQM',
  ton: 'TON', tons: 'TON', tonne: 'TON', tonnes: 'TON',
  unit: 'UNT', units: 'UNT',
};
const uqcForUnit = (unit: string | undefined): string => {
  const u = (unit || '').trim().toLowerCase();
  if (!u) return 'OTH';
  return UQC_MAP[u] || 'OTH';
};
export interface HsnSummaryRow {
  num?: string;
  uqc?: string;
  qty?: number;
  txval?: number;
  camt?: number;
  samt?: number;
  iamt?: number;
  csmt?: number;
  hsn?: string;
  desc?: string;
  taxable?: number;
  cgst?: number;
  sgst?: number;
  igst?: number;
  cess?: number;
}

export interface BuildGstr1JsonResult {
  gstin: string;
  fp: string;
  b2b: Record<string, unknown>[];
  b2cl: Record<string, unknown>[];
  b2cs: Record<string, unknown>[];
  cdnr: Record<string, unknown>[];
  cdnur: Record<string, unknown>[];
  exp: Record<string, unknown>[];
  nil: { inv: { unreg: number; reg: number } };
  hsn: { data: HsnSummaryRow[] };
  hsnB2b: { data: HsnSummaryRow[] };
  hsnB2c: { data: HsnSummaryRow[] };
  warnings: Array<{ invoiceNumber: string; itemDescription: string; reason: string }>;
}
export function buildGstr1Json(ledger: LedgerEntry[], gstin: string, period: { year: string; month: string }): BuildGstr1JsonResult {
  const inPeriod = (date: string) => date && date.substring(0, 7) === `${period.year}-${String(period.month).padStart(2, '0')}`;
  type Gstr1Row = Record<string, unknown>;
  const b2b: Gstr1Row[] = [], b2cl: Gstr1Row[] = [], cdnr: Gstr1Row[] = [], cdnur: Gstr1Row[] = [], exp: Gstr1Row[] = [];
  type B2csAcc = { pos: string; rt: number; txval: number; iamt: number; camt: number; samt: number; csmt: number };
  const b2csMap: Record<string, B2csAcc> = {};
  const b2csRateFor = (t: InvoiceTotals): number => {
    const taxTotal = Math.abs(safeNum(t.totalCgst)) + Math.abs(safeNum(t.totalSgst)) + Math.abs(safeNum(t.totalIgst));
    const taxableAbs = Math.abs(safeNum(t.taxableAmount));
    if (taxableAbs > 0 && taxTotal > 0) return Math.round((taxTotal / taxableAbs) * 100 * 100) / 100;
    return 0;
  };
  const addB2cs = (pos: string, t: InvoiceTotals, sign: 1 | -1) => {
    const rt = b2csRateFor(t);
    const key = `${pos}_${rt}`;
    if (!b2csMap[key]) b2csMap[key] = { pos, rt, txval: 0, iamt: 0, camt: 0, samt: 0, csmt: 0 };
    b2csMap[key].txval += sign * Math.abs(safeNum(t.taxableAmount));
    b2csMap[key].iamt += sign * Math.abs(safeNum(t.totalIgst));
    b2csMap[key].camt += sign * Math.abs(safeNum(t.totalCgst));
    b2csMap[key].samt += sign * Math.abs(safeNum(t.totalSgst));
    b2csMap[key].csmt += sign * Math.abs(safeNum(t.totalCess));
  };
  const warnings: BuildGstr1JsonResult['warnings'] = [];
  type HsnMapEntry = { hsn: string; desc: string; uqc: string; qty: number; taxable: number; cgst: number; sgst: number; igst: number; cess: number; txval: number; iamt: number; camt: number; samt: number; csmt: number };
  const hsnMap: Record<string, HsnMapEntry> = {};
  const hsnB2bMap: Record<string, HsnMapEntry> = {};
  const hsnB2cMap: Record<string, HsnMapEntry> = {};
  ledger.forEach(inv => {
    if (!inPeriod(inv.date)) return;
    const t = inv._totals || getCachedTotals(inv);
    const tType = inv.transactionType || 'sale';
    const pos = getStateCodeFromPos(inv.placeOfSupply || '') || (inv.sellerGst || '').substring(0, 2) || '';
    if (!pos) {
      warnings.push({ invoiceNumber: inv.invoiceNumber || '', itemDescription: '', reason: 'Missing place of supply and seller GSTIN — POS cannot be derived (GSTN requires a valid state code; "00" is not one). Set the place of supply or seller GSTIN and re-export.' });
    }
    const isInterStateForB2cl = inv.sellerGst && inv.placeOfSupply
      ? isInterState(inv.sellerGst, inv.placeOfSupply) === true
      : false;
    const isZeroTax = (t.totalCgst + t.totalSgst + t.totalIgst + (t.totalCess || 0)) === 0;
    if (tType === 'sale' && inv.isExport) {
      exp.push({ typ: inv.exportType === 'igst' ? 'EXPWP' : 'EXPWOP', inum: inv.invoiceNumber || '', idt: formatDDMMYYYY(inv.date) || '', val: round2(t.taxableAmount + (t.isRCM ? 0 : (t.totalCgst + t.totalSgst + t.totalIgst)) + (t.totalCess || 0)), txval: round2(t.taxableAmount), iamt: round2(t.totalIgst), csmt: round2(t.totalCess || 0) });
    } else if (tType === 'sale' && isZeroTax) {
    } else if (tType === 'sale' && inv.buyerGst) {
      b2b.push({ ctin: inv.buyerGst, inv: [{ inum: inv.invoiceNumber || '', idt: formatDDMMYYYY(inv.date) || '', val: round2(t.taxableAmount + (t.isRCM ? 0 : (t.totalCgst + t.totalSgst + t.totalIgst)) + (t.totalCess || 0)), pos, rchrg: isRcmInvoice(inv) ? 'Y' : 'N', txval: round2(t.taxableAmount), camt: round2(t.totalCgst), samt: round2(t.totalSgst), iamt: round2(t.totalIgst), csamt: round2(t.totalCess || 0) }] });
    } else if (tType === 'sale' && !inv.buyerGst) {
      const invoiceValue = round2(Math.abs(t.taxableAmount) + Math.abs(t.totalCgst) + Math.abs(t.totalSgst) + Math.abs(t.totalIgst) + Math.abs(t.totalCess || 0));
      if (isInterStateForB2cl && invoiceValue > b2clThresholdFor(inv.date)) b2cl.push({ pos, inum: inv.invoiceNumber || '', idt: formatDDMMYYYY(inv.date) || '', val: round2(t.taxableAmount + (t.isRCM ? 0 : (t.totalCgst + t.totalSgst + t.totalIgst)) + (t.totalCess || 0)), txval: round2(t.taxableAmount), iamt: round2(t.totalIgst), camt: round2(t.totalCgst), samt: round2(t.totalSgst), csmt: round2(t.totalCess || 0) });
      else addB2cs(pos, t, 1);
    } else if (tType === 'credit_note' && isZeroTax && !inv.isExport) {
    } else if (tType === 'credit_note' && inv.buyerGst) {
      cdnr.push({ nt_num: inv.invoiceNumber || '', nt_dt: formatDDMMYYYY(inv.date) || '', typ: 'C', val: round2(Math.abs(t.taxableAmount + (t.isRCM ? 0 : (t.totalCgst + t.totalSgst + t.totalIgst)) + (t.totalCess || 0))), txval: round2(Math.abs(t.taxableAmount)), camt: round2(Math.abs(t.totalCgst)), samt: round2(Math.abs(t.totalSgst)), iamt: round2(Math.abs(t.totalIgst)), csmt: round2(Math.abs(t.totalCess || 0)) });
    } else if (tType === 'credit_note' && !inv.buyerGst) {
      const invoiceValue = round2(Math.abs(t.taxableAmount) + Math.abs(t.totalCgst) + Math.abs(t.totalSgst) + Math.abs(t.totalIgst) + Math.abs(t.totalCess || 0));
      if (isInterStateForB2cl && invoiceValue > b2clThresholdFor(inv.date)) {
        cdnur.push({ nt_num: inv.invoiceNumber || '', nt_dt: formatDDMMYYYY(inv.date) || '', typ: 'C', pos, val: round2(Math.abs(t.taxableAmount + (t.isRCM ? 0 : (t.totalCgst + t.totalSgst + t.totalIgst)) + (t.totalCess || 0))), txval: round2(Math.abs(t.taxableAmount)), iamt: round2(Math.abs(t.totalIgst)), camt: round2(Math.abs(t.totalCgst)), samt: round2(Math.abs(t.totalSgst)), csmt: round2(Math.abs(t.totalCess || 0)) });
      } else {
        addB2cs(pos, t, -1);
      }
    } else if (tType === 'debit_note' && isZeroTax && !inv.isExport) {
    } else if (tType === 'debit_note' && inv.buyerGst) {
      cdnr.push({ nt_num: inv.invoiceNumber || '', nt_dt: formatDDMMYYYY(inv.date) || '', typ: 'D', val: round2(Math.abs(t.taxableAmount + (t.isRCM ? 0 : (t.totalCgst + t.totalSgst + t.totalIgst)) + (t.totalCess || 0))), txval: round2(Math.abs(t.taxableAmount)), camt: round2(Math.abs(t.totalCgst)), samt: round2(Math.abs(t.totalSgst)), iamt: round2(Math.abs(t.totalIgst)), csmt: round2(Math.abs(t.totalCess || 0)) });
    } else if (tType === 'debit_note' && !inv.buyerGst) {
      const invoiceValue = round2(Math.abs(t.taxableAmount) + Math.abs(t.totalCgst) + Math.abs(t.totalSgst) + Math.abs(t.totalIgst) + Math.abs(t.totalCess || 0));
      if (isInterStateForB2cl && invoiceValue > b2clThresholdFor(inv.date)) {
        cdnur.push({ nt_num: inv.invoiceNumber || '', nt_dt: formatDDMMYYYY(inv.date) || '', typ: 'D', pos, val: round2(Math.abs(t.taxableAmount + (t.isRCM ? 0 : (t.totalCgst + t.totalSgst + t.totalIgst)) + (t.totalCess || 0))), txval: round2(Math.abs(t.taxableAmount)), iamt: round2(Math.abs(t.totalIgst)), camt: round2(Math.abs(t.totalCgst)), samt: round2(Math.abs(t.totalSgst)), csmt: round2(Math.abs(t.totalCess || 0)) });
      } else {
        addB2cs(pos, t, 1);
      }
    }
    if (tType === 'sale' || tType === 'credit_note' || tType === 'debit_note') {
      const isExportForHsn = tType === 'sale' && !!inv.isExport;
      const isB2bForHsn = !isExportForHsn && !!inv.buyerGst;
      const isB2cForHsn = !isExportForHsn && !inv.buyerGst;
      const totalTaxableBase = safeNum(t.taxableAmount) || 0;
      let totalItemValue = 0;
      (inv.items || []).forEach(item => {
        const itemRt0 = item as unknown as Record<string, unknown>;
        const manualTotal0 = itemRt0.manualTotal as number | undefined;
        totalItemValue += safeNum(manualTotal0) !== 0 ? safeNum(manualTotal0) : (safeNum(item.quantity) * safeNum(item.price));
      });
      const discountRatio = totalItemValue > 0 ? totalTaxableBase / totalItemValue : 1;
      const isInclusive = !!inv.gstInclusive;
      let incFactor = 1;
      let incPackingPerItem = 0;
      if (isInclusive) {
        const sub = round2(totalItemValue);
        const hasDiscount = inv.fields?.discount !== false;
        const discVal = hasDiscount ? Math.max(0, safeNum(inv.discount)) : 0;
        const rawDiscAmt = hasDiscount && inv.discountType === 'percentage' ? sub * (discVal / 100) : discVal;
        const discAmt = sub >= 0
          ? round2(Math.min(Math.max(0, rawDiscAmt), sub))
          : round2(Math.max(sub, Math.min(0, rawDiscAmt)));
        incFactor = sub !== 0 ? Math.max(0, Math.min(1, (sub - discAmt) / sub)) : 1;
        const invFieldsRt = inv.fields as unknown as { packingCharges?: boolean } | undefined;
        const incPacking = round2(invFieldsRt?.packingCharges !== false ? safeNum(inv.packingCharges) : 0);
        const incInsurance = inv.fields?.insurance !== false ? safeNum(inv.insurance) : 0;
        const incAddOns = isFreightTaxableInvoice(inv) ? round2(incPacking + incInsurance) : incPacking;
        incPackingPerItem = sub !== 0 ? incAddOns / sub : 0;
      }
      (inv.items || []).forEach(item => {
        const rawHsn = (item.hsn || '').trim();
        if (!rawHsn) {
          warnings.push({ invoiceNumber: inv.invoiceNumber || '', itemDescription: item.description || '', reason: 'Missing HSN — NIC requires HSN for all outward supplies (CBIC Notification 78/2020 makes HSN mandatory for taxpayers with turnover ≥ ₹5cr)' });
        }
        const hsn = rawHsn || '';
        const uqc = uqcForUnit(item.unit);
        const hsnKey = `${hsn}_${uqc}`;
        if (!hsnMap[hsnKey]) hsnMap[hsnKey] = { hsn, desc: item.description || '', uqc, qty: 0, taxable: 0, cgst: 0, sgst: 0, igst: 0, cess: 0, txval: 0, camt: 0, samt: 0, iamt: 0, csmt: 0 };
        if (isB2bForHsn && !hsnB2bMap[hsnKey]) hsnB2bMap[hsnKey] = { hsn, desc: item.description || '', uqc, qty: 0, taxable: 0, cgst: 0, sgst: 0, igst: 0, cess: 0, txval: 0, camt: 0, samt: 0, iamt: 0, csmt: 0 };
        if (isB2cForHsn && !hsnB2cMap[hsnKey]) hsnB2cMap[hsnKey] = { hsn, desc: item.description || '', uqc, qty: 0, taxable: 0, cgst: 0, sgst: 0, igst: 0, cess: 0, txval: 0, camt: 0, samt: 0, iamt: 0, csmt: 0 };
        const itemRt = item as unknown as Record<string, unknown>;
        const manualTotal = itemRt.manualTotal as number | undefined;
        const itemValue = safeNum(manualTotal) !== 0 ? safeNum(manualTotal) : (safeNum(item.quantity) * safeNum(item.price));
        let itemRateCgst = safeNum(item.cgst);
        let itemRateSgst = safeNum(item.sgst);
        let itemRateIgst = safeNum(item.igst);
        const isExportSupplyHsn = !!inv.isExport && (inv.exportType ?? 'lut') !== 'deemed';
        const isSezSupplyHsn = !!inv.isSez;
        let inter: boolean | null;
        if (isExportSupplyHsn || isSezSupplyHsn) {
          inter = true;
        } else if (inv.sellerGst && inv.placeOfSupply) {
          inter = isInterState(inv.sellerGst, inv.placeOfSupply);
        } else {
          inter = null;
        }
        if (inter) {
          if (itemRateIgst <= 0 && (itemRateCgst > 0 || itemRateSgst > 0)) itemRateIgst = itemRateCgst + itemRateSgst;
          else if (itemRateIgst > 0 && (itemRateCgst > 0 || itemRateSgst > 0)) {
            itemRateIgst = itemRateIgst + itemRateCgst + itemRateSgst;
            itemRateCgst = 0;
            itemRateSgst = 0;
          }
          itemRateCgst = 0; itemRateSgst = 0;
        } else if (inter === false) {
          if (itemRateIgst > 0) { itemRateCgst = itemRateIgst / 2; itemRateSgst = itemRateIgst / 2; }
          itemRateIgst = 0;
        }
        const isZeroRatedHsn = (isExportSupplyHsn && (inv.exportType ?? 'lut') === 'lut') || (isSezSupplyHsn && inv.sezType === 'without_igst');
        if (isZeroRatedHsn) {
          itemRateCgst = 0; itemRateSgst = 0; itemRateIgst = 0;
        }
        let itemTaxable: number;
        if (isInclusive) {
          const itemWithAddOns = itemValue * incFactor + (incPackingPerItem * itemValue);
          if (itemWithAddOns === 0) return;
          const lineSign = itemWithAddOns < 0 ? -1 : 1;
          const rTotal = (itemRateCgst + itemRateSgst + itemRateIgst + safeNum(item.cessRate)) / 100;
          itemTaxable = rTotal > 0 ? lineSign * (Math.abs(itemWithAddOns) / (1 + rTotal)) : itemWithAddOns;
        } else {
          itemTaxable = itemValue * discountRatio;
        }
        const itemCgst = itemTaxable * itemRateCgst / 100;
        const itemSgst = itemTaxable * itemRateSgst / 100;
        const itemIgst = itemTaxable * itemRateIgst / 100;
        const itemCess = isZeroRatedHsn ? 0 : itemTaxable * safeNum(item.cessRate) / 100;
        const sign = tType === 'credit_note' && itemValue > 0 ? -1 : 1;
        const applyToMap = (entry: HsnMapEntry) => {
          entry.qty += safeNum(item.quantity) * sign;
          entry.txval! += itemTaxable * sign;
          entry.iamt! += itemIgst * sign;
          entry.camt! += itemCgst * sign;
          entry.samt! += itemSgst * sign;
          entry.csmt! += itemCess * sign;
        };
        applyToMap(hsnMap[hsnKey]!);
        if (isB2bForHsn) applyToMap(hsnB2bMap[hsnKey]!);
        if (isB2cForHsn) applyToMap(hsnB2cMap[hsnKey]!);
      });
    }
  });
  let nilUnreg = 0, nilReg = 0;
  ledger.forEach(inv => {
    if (!inPeriod(inv.date)) return;
    const tType = inv.transactionType || 'sale';
    if (tType === 'quotation') return;
    if (inv.isExport) return;
    const t = inv._totals || getCachedTotals(inv);
    if ((t.totalCgst + t.totalSgst + t.totalIgst + (t.totalCess || 0)) === 0) {
      const taxable = Math.abs(t.taxableAmount || 0) * (tType === 'credit_note' ? -1 : 1);
      if (inv.buyerGst) nilReg += taxable; else nilUnreg += taxable;
    }
  });
  const hsnRows = (m: Record<string, HsnMapEntry>): HsnSummaryRow[] =>
    Object.entries(m).map(([, d]) => ({ num: d.hsn, uqc: d.uqc, qty: round2(d.qty), txval: round2(d.txval || 0), camt: round2(d.camt || 0), samt: round2(d.samt || 0), iamt: round2(d.iamt || 0), csmt: round2(d.csmt || 0) }));
  return {
    gstin,
    fp: `${String(period.month).padStart(2, '0')}${period.year}`,
    b2cs: Object.values(b2csMap).map(d => ({ pos: d.pos, rt: d.rt, txval: round2(d.txval), iamt: round2(d.iamt), camt: round2(d.camt), samt: round2(d.samt), csmt: round2(d.csmt) })),
    b2b, b2cl, cdnr, cdnur, exp,
    nil: { inv: { unreg: round2(nilUnreg), reg: round2(nilReg) } },
    hsn: { data: hsnRows(hsnMap) },
    hsnB2b: { data: hsnRows(hsnB2bMap) },
    hsnB2c: { data: hsnRows(hsnB2cMap) },
    warnings,
  };
}

export function buildNilReturnJson(gstin: string, period: { year: string; month: string }) {
  return { gstin, fp: `${String(period.month).padStart(2, '0')}${period.year}`, b2b: [], b2cl: [], b2cs: [], cdnr: [], exp: [], nil: { inv: { unreg: 0, reg: 0 } }, hsn: { data: [] }, hsnB2b: { data: [] }, hsnB2c: { data: [] }, flag: 'N' };
}

export function calculateGstr9(salesLedger: LedgerEntry[], purchaseLedger: LedgerEntry[], fy: string, activeCompany?: Company, itcReversals?: ItcReversalAmounts): Gstr9CachedResult {
  const _ir9 = itcReversals;
  const cacheKey = `${fy}|s=${ledgerChecksum(salesLedger || [])}|p=${ledgerChecksum(purchaseLedger || [])}|ir=${_ir9 ? `${safeNum(_ir9.cgst)}_${safeNum(_ir9.sgst)}_${safeNum(_ir9.igst)}_${safeNum(_ir9.cess)}` : ''}`;
  let periodMap = _gstr9Cache.get(salesLedger || []);
  if (periodMap) {
    const cached = periodMap.get(cacheKey);
    if (cached) return cached;
    if (periodMap.size >= 10) {
      const firstKey = periodMap.keys().next().value;
      if (firstKey !== undefined) periodMap.delete(firstKey);
    }
  }
  const _fy = parseFy(fy);
  if (!_fy) {
    const _zeroRow: TaxRow = { taxable: 0, cgst: 0, sgst: 0, igst: 0, cess: 0 };
    return {
      partI: { gstin: activeCompany?.gstNo || '', fy, legalName: activeCompany?.name || '', tradeName: activeCompany?.name || '' },
      itcAvailable: { ..._zeroRow },
      itcReversed: { ..._zeroRow },
      itcNet: { ..._zeroRow },
      partIII: {
        outwardSupplies: { b2b: { ..._zeroRow }, b2c: { ..._zeroRow }, exports: { ..._zeroRow }, creditNotes: { ..._zeroRow }, debitNotes: { ..._zeroRow } },
        inwardSupplies: { purchases: { ..._zeroRow }, rcm: { ..._zeroRow } },
      },
      outputTax: { ..._zeroRow },
      taxPaid: { ..._zeroRow },
      partV: {
        outputTaxLiability: { ..._zeroRow },
        itcUtilized: { ..._zeroRow },
        taxPaidCash: { ..._zeroRow },
        taxPaidItc: { ..._zeroRow },
        totalTaxPaid: { ..._zeroRow },
        rcmTaxPayable: { ..._zeroRow },
        closingItc: { ..._zeroRow },
      },
      partVI: { trans1Itc: 0, trans2Itc: 0 },
      partVII: [],
    } as Gstr9CachedResult;
  }
  const { sy, eyFull } = _fy;
  const inFY = (date: string) => { if (!date) return false; const y = parseInt(date.substring(0, 4), 10); const m = parseInt(date.substring(5, 7), 10); return (y === sy && m >= 4) || (y === eyFull && m <= 3); };
  const salesByMonth: Record<string, LedgerEntry[]> = {};
  const purchasesByMonth: Record<string, LedgerEntry[]> = {};
  const fySales: LedgerEntry[] = [];
  const fyPurchases: LedgerEntry[] = [];
  (salesLedger || []).forEach(inv => { if (!inFY(inv.date)) return; fySales.push(inv); const ym = inv.date.substring(0, 7); (salesByMonth[ym] || (salesByMonth[ym] = [])).push(inv); });
  (purchaseLedger || []).forEach(inv => { if (!inFY(inv.date)) return; fyPurchases.push(inv); const ym = inv.date.substring(0, 7); (purchasesByMonth[ym] || (purchasesByMonth[ym] = [])).push(inv); });
  const monthly: Gstr3bResult[] = [];
  const EMPTY_LEDGER: LedgerEntry[] = [];
  for (let m = 4; m <= 15; m++) { const yr = m > 12 ? eyFull : sy; const mo = m > 12 ? m - 12 : m; const ym = `${yr}-${String(mo).padStart(2, '0')}`; monthly.push(calculateGstr3b(salesByMonth[ym] || EMPTY_LEDGER, purchasesByMonth[ym] || EMPTY_LEDGER, { year: String(yr), month: String(mo).padStart(2, '0') })); }
  const sum = (sel: (_r: Gstr3bResult) => TaxRow) => { const r = zeroRow(); monthly.forEach(m => { const s = sel(m); r.taxable += s.taxable; r.cgst += s.cgst; r.sgst += s.sgst; r.igst += s.igst; r.cess += s.cess; }); roundRow(r); return r; };

  const outwardSupplies = {
    b2b: zeroRow(),
    b2c: zeroRow(),
    exports: zeroRow(),
    creditNotes: zeroRow(),
    debitNotes: zeroRow(),
  };
  (fySales).forEach(inv => {
    if (!inFY(inv.date)) return;
    const t = inv._totals || getCachedTotals(inv);
    const tType = inv.transactionType || 'sale';
    const isB2B = !!inv.buyerGst;
    const isExport = !!inv.isExport;
    if (tType === 'sale') {
      const taxableOnly: InvoiceTotals = isRcmInvoice(inv)
        ? { ...t, totalCgst: 0, totalSgst: 0, totalIgst: 0, totalCess: 0 }
        : t;
      if (isExport) addRow(outwardSupplies.exports, taxableOnly);
      else if (isB2B) addRow(outwardSupplies.b2b, taxableOnly);
      else addRow(outwardSupplies.b2c, taxableOnly);
    } else if (tType === 'credit_note') {
      addRow(outwardSupplies.creditNotes, t);
    }
    else if (tType === 'debit_note') {
      addRow(outwardSupplies.debitNotes, t);
    }
  });
  Object.values(outwardSupplies).forEach(roundRow);

  const inwardSupplies = {
    purchases: zeroRow(),
    rcm: zeroRow(),
  };
  (fyPurchases).forEach(inv => {
    if (!inFY(inv.date)) return;
    const t = inv._totals || getCachedTotals(inv);
    const tType = inv.transactionType || 'purchase';
    const isRCM = isRcmInvoice(inv);
    if (tType === 'purchase_debit_note') {
      const absTotals = { ...t, taxableAmount: Math.abs(t.taxableAmount || 0), totalCgst: Math.abs(t.totalCgst || 0), totalSgst: Math.abs(t.totalSgst || 0), totalIgst: Math.abs(t.totalIgst || 0), totalCess: Math.abs(t.totalCess || 0) };
      if (isRCM) subRow(inwardSupplies.rcm, absTotals);
      else subRow(inwardSupplies.purchases, absTotals);
    } else if (isRCM) addRow(inwardSupplies.rcm, t);
    else addRow(inwardSupplies.purchases, t);
  });
  Object.values(inwardSupplies).forEach(roundRow);

  const itcAvailable = sum(r => r.itc.available);
  const itcRcmAvailed = sum(r => r.itcRcm);
  itcAvailable.cgst = round2(itcAvailable.cgst + itcRcmAvailed.cgst);
  itcAvailable.sgst = round2(itcAvailable.sgst + itcRcmAvailed.sgst);
  itcAvailable.igst = round2(itcAvailable.igst + itcRcmAvailed.igst);
  itcAvailable.cess = round2(itcAvailable.cess + itcRcmAvailed.cess);
  itcAvailable.taxable = round2(itcAvailable.taxable + itcRcmAvailed.taxable);
  const _seededReversals = itcReversals
    ? { cgst: safeNum(itcReversals.cgst), sgst: safeNum(itcReversals.sgst), igst: safeNum(itcReversals.igst), cess: safeNum(itcReversals.cess) }
    : { cgst: 0, sgst: 0, igst: 0, cess: 0 };
  const itcReversed = sum(r => r.itc.reversed);
  itcReversed.cgst = round2(itcReversed.cgst + _seededReversals.cgst);
  itcReversed.sgst = round2(itcReversed.sgst + _seededReversals.sgst);
  itcReversed.igst = round2(itcReversed.igst + _seededReversals.igst);
  itcReversed.cess = round2(itcReversed.cess + _seededReversals.cess);
  const itcNet = sum(r => r.itc.net);
  itcNet.cgst = round2(itcNet.cgst - _seededReversals.cgst);
  itcNet.sgst = round2(itcNet.sgst - _seededReversals.sgst);
  itcNet.igst = round2(itcNet.igst - _seededReversals.igst);
  itcNet.cess = round2(itcNet.cess - _seededReversals.cess);
  const outputTaxGross = sum(r => r.taxPayable.output);
  const rcmOutputTax = sum(r => r.rcmInward);
  const outputTax: TaxRow = {
    taxable: round2(outputTaxGross.taxable - rcmOutputTax.taxable),
    cgst: round2(outputTaxGross.cgst - rcmOutputTax.cgst),
    sgst: round2(outputTaxGross.sgst - rcmOutputTax.sgst),
    igst: round2(outputTaxGross.igst - rcmOutputTax.igst),
    cess: round2(outputTaxGross.cess - rcmOutputTax.cess),
  };
  const fyEndPeriod = `${_fy?.eyFull ?? ''}-03`;
  const fySetoff = applyRule88aSetoff(outputTax, itcNet, { period: fyEndPeriod });
  const itcUtilized = fySetoff.itcUsed;
  const itcClosing = fySetoff.closingItc;
  const taxPaid = fySetoff.netPayable;
  const taxPaidCash: TaxRow = sum(m => m.taxPayable.netPayable);
  const taxPaidItc: TaxRow = sum(m => m.taxPayable.itcUsed);
  const totalTaxPaid: TaxRow = {
    taxable: round2(taxPaidCash.taxable + taxPaidItc.taxable),
    cgst: round2(taxPaidCash.cgst + taxPaidItc.cgst),
    sgst: round2(taxPaidCash.sgst + taxPaidItc.sgst),
    igst: round2(taxPaidCash.igst + taxPaidItc.igst),
    cess: round2(taxPaidCash.cess + taxPaidItc.cess),
  };
  const partV = {
    outputTaxLiability: outputTax,
    itcUtilized,
    taxPaidCash,
    taxPaidItc,
    totalTaxPaid,
    rcmTaxPayable: rcmOutputTax,
    closingItc: itcClosing,
  };

  const hsnMap: Record<string, { hsn: string; desc: string; uqc: string; qty: number; taxable: number; cgst: number; sgst: number; igst: number; cess: number }> = {};
  (fySales).forEach(inv => {
    if (!inFY(inv.date)) return;
    const tType = inv.transactionType || 'sale';
    if (tType !== 'sale' && tType !== 'credit_note' && tType !== 'debit_note') return;
    const t = inv._totals || getCachedTotals(inv);
    const totalTaxableBase = safeNum(t.taxableAmount) || 0;
    let totalItemValue = 0;
    (inv.items || []).forEach(item => {
      const itemRt0 = item as unknown as Record<string, unknown>;
      const manualTotal0 = itemRt0.manualTotal as number | undefined;
      totalItemValue += safeNum(manualTotal0) !== 0 ? safeNum(manualTotal0) : (safeNum(item.quantity) * safeNum(item.price));
    });
    const discountRatio = totalItemValue > 0 ? totalTaxableBase / totalItemValue : 1;
    const isInclusive = !!inv.gstInclusive;
    let incFactor = 1;
    let incPackingPerItem = 0;
    if (isInclusive) {
      const sub = round2(totalItemValue);
      const hasDiscount = inv.fields?.discount !== false;
      const discVal = hasDiscount ? Math.max(0, safeNum(inv.discount)) : 0;
      const rawDiscAmt = hasDiscount && inv.discountType === 'percentage' ? sub * (discVal / 100) : discVal;
      const discAmt = sub >= 0
        ? round2(Math.min(Math.max(0, rawDiscAmt), sub))
        : round2(Math.max(sub, Math.min(0, rawDiscAmt)));
      incFactor = sub !== 0 ? Math.max(0, Math.min(1, (sub - discAmt) / sub)) : 1;
      const invFieldsRt9 = inv.fields as unknown as { packingCharges?: boolean } | undefined;
      const incPacking = round2(invFieldsRt9?.packingCharges !== false ? safeNum(inv.packingCharges) : 0);
      const incInsurance9 = inv.fields?.insurance !== false ? safeNum(inv.insurance) : 0;
      const incAddOns9 = isFreightTaxableInvoice(inv) ? round2(incPacking + incInsurance9) : incPacking;
      incPackingPerItem = sub !== 0 ? incAddOns9 / sub : 0;
    }
    (inv.items || []).forEach(item => {
      const hsn = (item.hsn || '').trim();
      const uqc = uqcForUnit(item.unit);
      const hsnKey = `${hsn}_${uqc}`;
      if (!hsnMap[hsnKey]) hsnMap[hsnKey] = { hsn, desc: item.description || '', uqc, qty: 0, taxable: 0, cgst: 0, sgst: 0, igst: 0, cess: 0 };
      const itemRt3 = item as unknown as Record<string, unknown>;
      const manualTotal3 = itemRt3.manualTotal as number | undefined;
      const itemValue = safeNum(manualTotal3) !== 0 ? safeNum(manualTotal3) : (safeNum(item.quantity) * safeNum(item.price));
      const hsnSign = tType === 'credit_note' && itemValue > 0 ? -1 : 1; 
      let itemRateCgst = safeNum(item.cgst);
      let itemRateSgst = safeNum(item.sgst);
      let itemRateIgst = safeNum(item.igst);
      const isExportSupplyHsn9 = !!inv.isExport && (inv.exportType ?? 'lut') !== 'deemed';
      const isSezSupplyHsn9 = !!inv.isSez;
      let inter9: boolean | null;
      if (isExportSupplyHsn9 || isSezSupplyHsn9) {
        inter9 = true;
      } else if (inv.sellerGst && inv.placeOfSupply) {
        inter9 = isInterState(inv.sellerGst, inv.placeOfSupply);
      } else {
        inter9 = null;
      }
      if (inter9) {
        if (itemRateIgst <= 0 && (itemRateCgst > 0 || itemRateSgst > 0)) itemRateIgst = itemRateCgst + itemRateSgst;
        else if (itemRateIgst > 0 && (itemRateCgst > 0 || itemRateSgst > 0)) {
          itemRateIgst = itemRateIgst + itemRateCgst + itemRateSgst;
          itemRateCgst = 0;
          itemRateSgst = 0;
        }
        itemRateCgst = 0; itemRateSgst = 0;
      } else if (inter9 === false) {
        if (itemRateIgst > 0) { itemRateCgst = itemRateIgst / 2; itemRateSgst = itemRateIgst / 2; }
        itemRateIgst = 0;
      }
      const isZeroRatedHsn9 = (isExportSupplyHsn9 && (inv.exportType ?? 'lut') === 'lut') || (isSezSupplyHsn9 && inv.sezType === 'without_igst');
      if (isZeroRatedHsn9) {
        itemRateCgst = 0; itemRateSgst = 0; itemRateIgst = 0;
      }
      let itemTaxable: number;
      if (isInclusive) {
        const itemWithAddOns = itemValue * incFactor + (incPackingPerItem * itemValue);
        if (itemWithAddOns === 0) return;
        const lineSign = itemWithAddOns < 0 ? -1 : 1;
        const rTotal = (itemRateCgst + itemRateSgst + itemRateIgst + safeNum(item.cessRate)) / 100;
        itemTaxable = rTotal > 0 ? lineSign * (Math.abs(itemWithAddOns) / (1 + rTotal)) : itemWithAddOns;
      } else {
        itemTaxable = itemValue * discountRatio;
      }
      hsnMap[hsnKey].qty += safeNum(item.quantity) * hsnSign;
      hsnMap[hsnKey].taxable += itemTaxable * hsnSign;
      hsnMap[hsnKey].cgst += itemTaxable * itemRateCgst / 100 * hsnSign;
      hsnMap[hsnKey].sgst += itemTaxable * itemRateSgst / 100 * hsnSign;
      hsnMap[hsnKey].igst += itemTaxable * itemRateIgst / 100 * hsnSign;
      hsnMap[hsnKey].cess += (isZeroRatedHsn9 ? 0 : itemTaxable * safeNum(item.cessRate) / 100) * hsnSign;
    });
  });
  const hsnSummary = Object.values(hsnMap).map((d: { hsn: string; desc: string; uqc: string; qty: number; taxable: number; cgst: number; sgst: number; igst: number; cess: number; txval?: number; iamt?: number; camt?: number; samt?: number; csmt?: number }) => ({
    hsn: d.hsn,
    qty: round2(d.qty),
    taxable: round2(d.taxable),
    cgst: round2(d.cgst),
    sgst: round2(d.sgst),
    igst: round2(d.igst),
    cess: round2(d.cess),
  }));

  const partI = {
    gstin: activeCompany?.gstNo || '',
    fy,
    legalName: activeCompany?.name || '',
    tradeName: (activeCompany as Record<string, unknown> | undefined)?.tradeName as string | undefined || activeCompany?.name || '',
  };

  const partVI = { trans1Itc: 0, trans2Itc: 0 };

  const result = {
    partI,
    itcAvailable, itcReversed, itcNet,
    partIII: { outwardSupplies, inwardSupplies },
    outputTax, taxPaid,
    partV,
    partVI,
    partVII: hsnSummary,
  };
  if (!periodMap) { periodMap = new Map(); _gstr9Cache.set(salesLedger || [], periodMap); }
  periodMap.set(cacheKey, result);
  return result;
}

export interface CalculateGstr9cOptions {
  refundsFiled?: number;
  blockedItc?: number;
  itcReversals?: ItcReversalAmounts;
}
export function calculateGstr9c(
  salesLedger: LedgerEntry[],
  purchaseLedger: LedgerEntry[],
  fy: string,
  activeCompany?: Company,
  options?: CalculateGstr9cOptions,
) {
  const _fy9c = parseFy(fy);
  if (!_fy9c) {
    const _zeroRow = { books: 0, returns: 0, diff: 0 };
    return {
      partA: {
        turnover: { ..._zeroRow },
        itc: { ..._zeroRow },
        taxPayable: { ..._zeroRow },
        taxPaid: { ..._zeroRow },
        refundClaimed: { ..._zeroRow },
      },
      partB: {},
    };
  }
  const syN = _fy9c.sy;
  const eyN = _fy9c.eyFull;
  const inFY = (dateStr: string) => {
    if (!dateStr) return false;
    const y = parseInt(dateStr.substring(0, 4), 10);
    const m = parseInt(dateStr.substring(5, 7), 10);
    return (y === syN && m >= 4) || (y === eyN && m <= 3);
  };

  let turnoverBooks = 0;
  let itcBooks = 0;
  let taxPayableBooks = 0;
  let taxPaidCashBooks = 0;
  const refundClaimedBooks = 0;
  const outBooksHeads = { cgst: 0, sgst: 0, igst: 0, cess: 0 };

  (salesLedger || []).forEach((inv) => {
    if (!inFY(inv.date)) return;
    const tType9c = inv.transactionType || 'sale';
    if (tType9c === 'quotation') return;
    const t = inv._totals || getCachedTotals(inv);
    if (tType9c === 'credit_note') {
      turnoverBooks -= Math.abs(safeNum(t.taxableAmount));
      taxPayableBooks -= (Math.abs(safeNum(t.totalCgst)) + Math.abs(safeNum(t.totalSgst)) + Math.abs(safeNum(t.totalIgst)) + Math.abs(safeNum(t.totalCess || 0)));
      outBooksHeads.cgst -= Math.abs(safeNum(t.totalCgst));
      outBooksHeads.sgst -= Math.abs(safeNum(t.totalSgst));
      outBooksHeads.igst -= Math.abs(safeNum(t.totalIgst));
      outBooksHeads.cess -= Math.abs(safeNum(t.totalCess || 0));
    } else {
      turnoverBooks += safeNum(t.taxableAmount);
      const isRcmSale9c = isRcmInvoice(inv);
      if (!isRcmSale9c) {
        taxPayableBooks += (safeNum(t.totalCgst) + safeNum(t.totalSgst) + safeNum(t.totalIgst) + safeNum(t.totalCess || 0));
        outBooksHeads.cgst += safeNum(t.totalCgst);
        outBooksHeads.sgst += safeNum(t.totalSgst);
        outBooksHeads.igst += safeNum(t.totalIgst);
        outBooksHeads.cess += safeNum(t.totalCess || 0);
      }
    }
  });
  const itcBooksHeads = { cgst: 0, sgst: 0, igst: 0, cess: 0 };
  (purchaseLedger || []).forEach((inv) => {
    if (!inFY(inv.date)) return;
    const t = inv._totals || getCachedTotals(inv);
    itcBooksHeads.cgst += safeNum(t.totalCgst);
    itcBooksHeads.sgst += safeNum(t.totalSgst);
    itcBooksHeads.igst += safeNum(t.totalIgst);
    itcBooksHeads.cess += safeNum(t.totalCess || 0);
    itcBooks += (safeNum(t.totalCgst) + safeNum(t.totalSgst) + safeNum(t.totalIgst) + safeNum(t.totalCess || 0));
  });
  const blockedItcTotal = Math.max(0, safeNum(options?.blockedItc));
  itcBooks = round2(Math.max(0, itcBooks - blockedItcTotal));
  const outBooksTaxRow: TaxRow = {
    taxable: 0,
    cgst: Math.max(0, outBooksHeads.cgst),
    sgst: Math.max(0, outBooksHeads.sgst),
    igst: Math.max(0, outBooksHeads.igst),
    cess: Math.max(0, outBooksHeads.cess),
  };
  const itcBooksTaxRow: TaxRow = {
    taxable: 0,
    cgst: Math.max(0, itcBooksHeads.cgst),
    sgst: Math.max(0, itcBooksHeads.sgst),
    igst: Math.max(0, itcBooksHeads.igst),
    cess: Math.max(0, itcBooksHeads.cess),
  };
  const itcBooksGross = itcBooksTaxRow.cgst + itcBooksTaxRow.sgst + itcBooksTaxRow.igst + itcBooksTaxRow.cess;
  if (itcBooksGross > 0 && blockedItcTotal > 0) {
    const blockedRatio = Math.min(1, blockedItcTotal / itcBooksGross);
    itcBooksTaxRow.cgst = round2(itcBooksTaxRow.cgst * (1 - blockedRatio));
    itcBooksTaxRow.sgst = round2(itcBooksTaxRow.sgst * (1 - blockedRatio));
    itcBooksTaxRow.igst = round2(itcBooksTaxRow.igst * (1 - blockedRatio));
    itcBooksTaxRow.cess = round2(itcBooksTaxRow.cess * (1 - blockedRatio));
  }
  const fyEndPeriod9c = `${_fy9c.eyFull}-03`;
  const booksSetoff = applyRule88aSetoff(outBooksTaxRow, itcBooksTaxRow, { period: fyEndPeriod9c });
  taxPaidCashBooks = round2(
    booksSetoff.netPayable.cgst +
    booksSetoff.netPayable.sgst +
    booksSetoff.netPayable.igst +
    booksSetoff.netPayable.cess,
  );

  const gstr9 = calculateGstr9(salesLedger || [], purchaseLedger || [], fy, activeCompany, options?.itcReversals);
  const turnoverReturns = round2(gstr9.outputTax.taxable);
  const itcReturns = round2(gstr9.itcNet.cgst + gstr9.itcNet.sgst + gstr9.itcNet.igst + gstr9.itcNet.cess);
  const taxPayableReturns = round2(gstr9.outputTax.cgst + gstr9.outputTax.sgst + gstr9.outputTax.igst + gstr9.outputTax.cess);
  const taxPaidCashReturns = round2(
    (gstr9.partV?.taxPaidCash?.cgst || 0) +
    (gstr9.partV?.taxPaidCash?.sgst || 0) +
    (gstr9.partV?.taxPaidCash?.igst || 0) +
    (gstr9.partV?.taxPaidCash?.cess || 0),
  );
  const refundClaimedReturns = round2(Math.max(0, safeNum(options?.refundsFiled)));

  turnoverBooks = round2(turnoverBooks);
  itcBooks = round2(itcBooks);
  taxPayableBooks = round2(taxPayableBooks);
  taxPaidCashBooks = round2(taxPaidCashBooks);

  return {
    partA: {
      turnover: { books: turnoverBooks, returns: turnoverReturns, diff: round2(turnoverBooks - turnoverReturns) },
      itc: { books: itcBooks, returns: itcReturns, diff: round2(itcBooks - itcReturns) },
      taxPayable: { books: taxPayableBooks, returns: taxPayableReturns, diff: round2(taxPayableBooks - taxPayableReturns) },
      taxPaid: { books: taxPaidCashBooks, returns: taxPaidCashReturns, diff: round2(taxPaidCashBooks - taxPaidCashReturns) },
      refundClaimed: { books: refundClaimedBooks, returns: refundClaimedReturns, diff: round2(refundClaimedBooks - refundClaimedReturns) },
    },
    partB: {  },
  };
}

export interface Gstr2bEntry { supplierGstin: string; supplierName: string; invoiceNumber: string; invoiceDate: string; taxableValue: number; igst: number; cgst: number; sgst: number; cess: number; }
export function parseGstr2bJson(jsonString: string): Gstr2bEntry[] {
  const data = JSON.parse(jsonString); const entries: Gstr2bEntry[] = [];
  interface Gstr2bInv { inum: string; idt?: string; val?: string | number; txval?: string | number; iamt?: string | number; camt?: string | number; samt?: string | number; csamt?: string | number }
  interface Gstr2bSupplier { ctin?: string; gstin?: string; tdNm?: string; inv?: Gstr2bInv[] }
  interface Gstr2bFlatEntry { igstin?: string; gstin?: string; txval?: string | number; iamt?: string | number; camt?: string | number; samt?: string | number; csamt?: string | number; idt?: string; inum?: string }
  const parseNum = (v: string | number | undefined): number => {
    if (v === undefined || v === null) return 0;
    if (typeof v === 'number') return isNaN(v) ? 0 : v;
    return parseFloat(String(v).replace(/,/g, '')) || 0;
  };
  const consumeSupplier = (supplier: Gstr2bSupplier) => {
    (supplier.inv || []).forEach((inv: Gstr2bInv) => {
      entries.push({
        supplierGstin: supplier.ctin || supplier.gstin || '',
        supplierName: supplier.tdNm || '',
        invoiceNumber: inv.inum || '',
        invoiceDate: inv.idt || '',
        taxableValue: parseNum(inv.txval),
        igst: parseNum(inv.iamt),
        cgst: parseNum(inv.camt),
        sgst: parseNum(inv.samt),
        cess: parseNum(inv.csamt),
      });
    });
  };
  const consumeFlatEntry = (entry: Gstr2bFlatEntry) => {
    entries.push({
      supplierGstin: entry.igstin || entry.gstin || '',
      supplierName: '',
      invoiceNumber: entry.inum || '',
      invoiceDate: entry.idt || '',
      taxableValue: parseNum(entry.txval),
      igst: parseNum(entry.iamt),
      cgst: parseNum(entry.camt),
      sgst: parseNum(entry.samt),
      cess: parseNum(entry.csamt),
    });
  };
  (data.b2b || data.gstr2b?.b2b || []).forEach((supplier: Gstr2bSupplier) => consumeSupplier(supplier));
  (data.b2ba || data.gstr2b?.b2ba || []).forEach((supplier: Gstr2bSupplier) => consumeSupplier(supplier));
  (data.cdnr || data.gstr2b?.cdnr || []).forEach((supplier: Gstr2bSupplier) => consumeSupplier(supplier));
  (data.cdnra || data.gstr2b?.cdnra || []).forEach((supplier: Gstr2bSupplier) => consumeSupplier(supplier));
  (data.imp_g || data.gstr2b?.imp_g || []).forEach((e: Gstr2bFlatEntry) => consumeFlatEntry(e));
  (data.imp_s || data.gstr2b?.imp_s || []).forEach((e: Gstr2bFlatEntry) => consumeFlatEntry(e));
  return entries;
}
export interface ReconcileWithPurchasesOptions {
  tolerance?: number;
  dateToleranceDays?: number;
}
export function reconcileWithPurchases(
  gstr2b: Gstr2bEntry[],
  purchases: LedgerEntry[],
  options?: ReconcileWithPurchasesOptions,
) {
  interface ReconMismatched { entry: Gstr2bEntry; purchase: LedgerEntry }
  const matched: Gstr2bEntry[] = [];
  const mismatched: ReconMismatched[] = [];
  const missingIn2B: LedgerEntry[] = [];
  const missingInBooks: Gstr2bEntry[] = [];
  const dateToleranceDays = options?.dateToleranceDays ?? 7;
  const purchaseMap = new Map<string, LedgerEntry>();
  const keyFor = (gstin: string, num: string) =>
    `${(gstin || '').toUpperCase()}_${(num || '').toUpperCase()}`;
  purchases.forEach(p => purchaseMap.set(keyFor(p.sellerGst, p.invoiceNumber), p));
  const matchedPurchaseKeys = new Set<string>();
  const dateMismatches: Array<{ entry: Gstr2bEntry; purchase: LedgerEntry; booksDate: string; twoBDate: string; daysDiff: number }> = [];
  gstr2b.forEach(entry => {
    const key = keyFor(entry.supplierGstin, entry.invoiceNumber);
    const match = purchaseMap.get(key);
    if (match) {
      matchedPurchaseKeys.add(key);
      const t: Partial<InvoiceTotals> = match._totals || getCachedTotals(match);
      const booksTaxable = Math.abs(safeNum(t.taxableAmount));
      const booksIgst = Math.abs(safeNum(t.totalIgst));
      const booksCgst = Math.abs(safeNum(t.totalCgst));
      const booksSgst = Math.abs(safeNum(t.totalSgst));
      const booksCess = Math.abs(safeNum(t.totalCess));
      const cfg = GST_RATE_CONFIG.RECON_TOLERANCE;
      const base = booksTaxable;
      const igstBase = booksIgst;
      const cgstBase = booksCgst;
      const sgstBase = booksSgst;
      const cessBase = booksCess;
      const defaultTaxableTol = Math.min(cfg.CEIL, Math.max(cfg.FLOOR, base * cfg.RATE));
      const defaultIgstTol = Math.min(cfg.CEIL, Math.max(cfg.FLOOR, igstBase * cfg.RATE));
      const defaultCgstTol = Math.min(cfg.CEIL, Math.max(cfg.FLOOR, cgstBase * cfg.RATE));
      const defaultSgstTol = Math.min(cfg.CEIL, Math.max(cfg.FLOOR, sgstBase * cfg.RATE));
      const defaultCessTol = Math.min(cfg.CEIL, Math.max(cfg.FLOOR, cessBase * cfg.RATE));
      const tolOverride = options?.tolerance;
      const taxableTol = tolOverride ?? defaultTaxableTol;
      const igstTol = tolOverride ?? defaultIgstTol;
      const cgstTol = tolOverride ?? defaultCgstTol;
      const sgstTol = tolOverride ?? defaultSgstTol;
      const cessTol = tolOverride ?? defaultCessTol;
      const valueMismatch =
        Math.abs(entry.taxableValue - booksTaxable) > taxableTol ||
        Math.abs(entry.igst - booksIgst) > igstTol ||
        Math.abs(entry.cgst - booksCgst) > cgstTol ||
        Math.abs(entry.sgst - booksSgst) > sgstTol ||
        Math.abs(entry.cess - booksCess) > cessTol;
      const booksMs = match.date ? new Date(match.date).getTime() : NaN;
      const twoBMs = entry.invoiceDate ? new Date(normalizeDate(entry.invoiceDate)).getTime() : NaN;
      if (!isNaN(booksMs) && !isNaN(twoBMs)) {
        const daysDiff = Math.abs(Math.floor((booksMs - twoBMs) / MS_PER_DAY));
        if (daysDiff > dateToleranceDays) {
          dateMismatches.push({
            entry, purchase: match,
            booksDate: match.date || '',
            twoBDate: entry.invoiceDate || '',
            daysDiff,
          });
        }
      }
      if (valueMismatch) {
        mismatched.push({ entry, purchase: match });
      } else {
        matched.push(entry);
      }
    }
    else missingInBooks.push(entry);
  });
  purchaseMap.forEach((p, k) => { if (!matchedPurchaseKeys.has(k)) missingIn2B.push(p); });
  return {
    matched,
    mismatched,
    missingIn2B,
    missingInBooks,
    dateMismatches,
    summary: {
      total2B: gstr2b.length,
      totalBooks: purchases.length,
      matched: matched.length,
      mismatched: mismatched.length,
      missingIn2B: missingIn2B.length,
      missingInBooks: missingInBooks.length,
      dateMismatches: dateMismatches.length,
    },
  };
}

export function calculateGstr4(salesLedger: LedgerEntry[], purchaseLedger: LedgerEntry[], fy: string, compositionRate: number, activeCompany?: Company) {
  const _fy = parseFy(fy);
  if (!_fy) {
    return {
      partI: { gstin: activeCompany?.gstNo || '', fy, legalName: activeCompany?.name || '', compositionRate },
      partII: { outwardSupplies: { turnover: 0, taxable: 0, compositionRate, taxPayable: 0, details: [] } },
      partIII: { inwardSuppliesRcm: { taxable: 0, tax: 0 } },
      partIV: { taxPayable: { compositionTax: 0, rcmTax: 0, total: 0 } },
      partV: { interest: 0, lateFee: 0 },
      summary: { totalTurnover: 0, compositionTaxPayable: 0, rcmTaxPayable: 0, totalTaxPayable: 0 },
    };
  }
  const { sy, eyFull } = _fy;
  const inFY = (date: string) => { if (!date) return false; const y = parseInt(date.substring(0, 4), 10); const m = parseInt(date.substring(5, 7), 10); return (y === sy && m >= 4) || (y === eyFull && m <= 3); };

  let totalTurnover = 0;
  let outwardTaxable = 0;
  interface Gstr4OutwardDetail { inum: string; idt: string; txval: number; rate?: number; taxable: number; tax: number; total: number; note?: 'C' | 'D' }
  const outwardDetails: Gstr4OutwardDetail[] = [];
  (salesLedger || []).forEach(inv => {
    if (!inFY(inv.date)) return;
    const tType = inv.transactionType || 'sale';
    const isSale = tType === 'sale' || (tType as string) === 'bill_of_supply';
    const isCreditNote = tType === 'credit_note';
    const isDebitNote = tType === 'debit_note';
    if (!isSale && !isCreditNote && !isDebitNote) return;
    const t = inv._totals || getCachedTotals(inv);
    const sign = isCreditNote && (t.taxableAmount || 0) > 0 ? -1 : 1;
    const effectiveTaxable = (t.taxableAmount || 0) * sign;
    totalTurnover += effectiveTaxable;
    outwardTaxable += effectiveTaxable;
    outwardDetails.push({
      inum: inv.invoiceNumber || '',
      idt: formatDDMMYYYY(inv.date) || '',
      txval: round2(effectiveTaxable),
      rate: compositionRate,
      taxable: round2(effectiveTaxable),
      tax: round2(effectiveTaxable * compositionRate / 100),
      total: round2(effectiveTaxable + effectiveTaxable * compositionRate / 100),
      ...(isCreditNote ? { note: 'C' as const } : isDebitNote ? { note: 'D' as const } : {}),
    });
  });

  let rcmTaxable = 0;
  let rcmTax = 0;
  (purchaseLedger || []).forEach(inv => {
    if (!inFY(inv.date)) return;
    if (!isRcmInvoice(inv)) return;
    const t = inv._totals || getCachedTotals(inv);
    const sign = inv.transactionType === 'purchase_debit_note' ? -1 : 1;
    rcmTaxable += Math.abs(t.taxableAmount) * sign;
    rcmTax += round2((Math.abs(t.totalCgst) + Math.abs(t.totalSgst) + Math.abs(t.totalIgst) + Math.abs(t.totalCess || 0)) * sign);
  });

  const compositionTaxPayable = round2(outwardTaxable * compositionRate / 100);
  const totalTaxPayable = round2(compositionTaxPayable + rcmTax);

  return {
    partI: { gstin: activeCompany?.gstNo || '', fy, legalName: activeCompany?.name || '', compositionRate },
    partII: {
      outwardSupplies: {
        turnover: round2(totalTurnover),
        taxable: round2(outwardTaxable),
        compositionRate,
        taxPayable: compositionTaxPayable,
        details: outwardDetails,
      },
    },
    partIII: {
      inwardSuppliesRcm: {
        taxable: round2(rcmTaxable),
        tax: round2(rcmTax),
      },
    },
    partIV: {
      taxPayable: {
        compositionTax: compositionTaxPayable,
        rcmTax: round2(rcmTax),
        total: totalTaxPayable,
      },
    },
    partV: {
      interest: 0,
      lateFee: 0,
    },
    summary: {
      totalTurnover: round2(totalTurnover),
      compositionTaxPayable,
      rcmTaxPayable: round2(rcmTax),
      totalTaxPayable,
    },
  };
}

export function calculateRefund(
  type: 'inverted' | 'export_lut' | 'export_igst' | 'excess',
  data: {
    netItc?: { cgst: number; sgst: number; igst: number; cess: number };
    outputTax?: { cgst: number; sgst: number; igst: number; cess: number };
    turnover?: number;
    invertedTurnover?: number;
    totalTurnover?: number;
    exportValue?: number;
    igstPaidOnExport?: number;
    excessCredit?: { cgst: number; sgst: number; igst: number; cess: number };
  }
) {
  if (type === 'inverted') {
    const netItc = data.netItc || { cgst: 0, sgst: 0, igst: 0, cess: 0 };
    const invertedTurnover = safeNum(data.invertedTurnover);
    const totalTurnover = safeNum(data.totalTurnover);
    const outputTax = data.outputTax || { cgst: 0, sgst: 0, igst: 0, cess: 0 };
    if (totalTurnover <= 0) return { refundAmount: 0, formula: 'Rule 89(5)', error: 'Total turnover must be > 0' };
    const ratio = Math.min(1, Math.max(0, invertedTurnover / totalTurnover));
    const refundableItc = {
      cgst: round2(netItc.cgst * ratio),
      sgst: round2(netItc.sgst * ratio),
      igst: round2(netItc.igst * ratio),
      cess: round2(netItc.cess * ratio),
    };
    const taxPaidOnInverted = {
      cgst: round2(outputTax.cgst),
      sgst: round2(outputTax.sgst),
      igst: round2(outputTax.igst),
      cess: round2(outputTax.cess),
    };
    const refund = {
      cgst: Math.max(0, round2(refundableItc.cgst - taxPaidOnInverted.cgst)),
      sgst: Math.max(0, round2(refundableItc.sgst - taxPaidOnInverted.sgst)),
      igst: Math.max(0, round2(refundableItc.igst - taxPaidOnInverted.igst)),
      cess: Math.max(0, round2(refundableItc.cess - taxPaidOnInverted.cess)),
    };
    const total = round2(refund.cgst + refund.sgst + refund.igst + refund.cess);
    return {
      type,
      refundableItc,
      taxPaidOnInverted,
      refund,
      refundAmount: total,
      formula: 'Rule 89(5): (Inverted-rated Turnover × Net ITC ÷ Adjusted Total Turnover) − Tax payable on inverted-rated supply',
      ratio: round2(ratio * 100),
      note: 'Net ITC here is the ITC on INPUTS ONLY (input services and capital goods are excluded per the amended Rule 89(5)). The “Net ITC ÷ ITC availed on inputs” ratio is treated as 1 because the app cannot split inputs-only ITC from the Net ITC figure — enter Net ITC on inputs when they differ.',
    };
  }
  if (type === 'export_lut') {
    const netItc = data.netItc || { cgst: 0, sgst: 0, igst: 0, cess: 0 };
    const exportValue = safeNum(data.exportValue);
    const totalTurnover = safeNum(data.totalTurnover);
    if (totalTurnover <= 0) return { refundAmount: 0, formula: 'Section 54(3)', error: 'Total turnover must be > 0' };
    const ratio = Math.min(1, Math.max(0, exportValue / totalTurnover));
    const refund = {
      cgst: round2(netItc.cgst * ratio),
      sgst: round2(netItc.sgst * ratio),
      igst: round2(netItc.igst * ratio),
      cess: round2(netItc.cess * ratio),
    };
    const total = round2(refund.cgst + refund.sgst + refund.igst + refund.cess);
    return { type, refund, refundAmount: total, formula: 'Rule 89(4) (Section 54(3)): Net ITC × (Export Turnover ÷ Adjusted Total Turnover)', ratio: round2(ratio * 100) };
  }
  if (type === 'export_igst') {
    const igstPaid = safeNum(data.igstPaidOnExport);
    return { type, refund: { igst: round2(igstPaid) }, refundAmount: round2(igstPaid), formula: 'Section 54(1): Full IGST paid on export is refundable' };
  }
  if (type === 'excess') {
    const excess = data.excessCredit || { cgst: 0, sgst: 0, igst: 0, cess: 0 };
    const total = round2(excess.cgst + excess.sgst + excess.igst + excess.cess);
    return { type, refund: excess, refundAmount: total, formula: 'Section 54(1): Excess credit accumulated in electronic credit ledger' };
  }
  return { refundAmount: 0, error: 'Unknown refund type' };
}

export type Gstr9Result = ReturnType<typeof calculateGstr9>;
export type Gstr9cResult = ReturnType<typeof calculateGstr9c>;
export type Gstr4Result = ReturnType<typeof calculateGstr4>;
