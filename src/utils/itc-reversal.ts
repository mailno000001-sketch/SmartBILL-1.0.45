import type { Invoice, InvoiceTotals } from '@/types';
import { safeNum, round2, getCachedTotals } from './smartbill-utils';
import { GST_RATE_CONFIG } from './gst';
import { logger } from '@/services/logger';
import { MS_PER_DAY } from './format';

export interface TaxHeadAmounts {
  cgst: number;
  sgst: number;
  igst: number;
  cess: number;
}

export interface Rule42ReversalResult extends TaxHeadAmounts {
  ratio: number;
}

export interface Rule43ReversalResult {
  totalItc: number;
  monthsUsed: number;
  remainingMonths: number;
  exemptRatio: number;
  reversal: number;
}

export interface ItcReversalResult {
  invoice: Invoice;
  daysOverdue: number;
  unpaidRatio: number;
  itcToReverse: TaxHeadAmounts;
  interest: number;
}

export interface ItcReversalEntry extends TaxHeadAmounts {
  type: 'claim' | 'reversal';
  _label?: string;
}

export interface ItcLedgerResult {
  opening: TaxHeadAmounts;
  claimed: TaxHeadAmounts;
  reversed: TaxHeadAmounts;
  closing: TaxHeadAmounts;
}

export function calculateRule42Reversal(commonInputs: TaxHeadAmounts, exemptTurnover: number, totalTurnover: number): Rule42ReversalResult {
  const rawRatio = totalTurnover > 0 ? exemptTurnover / totalTurnover : 0;
  const ratio = Math.min(1, Math.max(0, rawRatio));
  if (rawRatio > 1) {
    logger.warn('Rule 42: exemptTurnover > totalTurnover — clamped ratio to 1.0. Check turnover figures.', { module: 'itc-reversal', extra: { exemptTurnover, totalTurnover } });
  }
  const pos = (x: number) => Math.max(0, x);
  return { cgst: round2(pos(commonInputs.cgst) * ratio), sgst: round2(pos(commonInputs.sgst) * ratio), igst: round2(pos(commonInputs.igst) * ratio), cess: round2(pos(commonInputs.cess) * ratio), ratio: round2(ratio * 100) };
}

export interface Check180DayRuleOptions {
  interestRate?: number;
  asOfDate?: number;
}
export function check180DayRule(purchases: readonly Invoice[], options?: Check180DayRuleOptions): ItcReversalResult[] {
  const now = options?.asOfDate ?? Date.now();
  const interestRate = typeof options?.interestRate === 'number'
    ? Math.max(0, options.interestRate)
    : GST_RATE_CONFIG.INTEREST_RATE_LATE_ITC;
  return purchases.filter(p => {
    if (!p.date) return false;
    if (p.isImport && p.billOfEntryNo) return false;
    const t: Partial<InvoiceTotals> = p._totals || getCachedTotals(p as Parameters<typeof getCachedTotals>[0]);
    const grandTotal = safeNum(t.grandTotal);
    const amountPaid = safeNum(p.amountPaid);
    if (grandTotal <= 0) return false;
    if (amountPaid >= grandTotal) return false;
    const days = (now - new Date(p.date).getTime()) / MS_PER_DAY;
    return days > GST_RATE_CONFIG.RULE_37_DAYS;
  }).map(p => {
    const t: Partial<InvoiceTotals> = p._totals || getCachedTotals(p as Parameters<typeof getCachedTotals>[0]);
    const grandTotal = safeNum(t.grandTotal);
    const amountPaid = safeNum(p.amountPaid);
    const days = Math.floor((now - new Date(p.date).getTime()) / MS_PER_DAY);
    const unpaidRatio = grandTotal > 0 ? Math.max(0, (grandTotal - amountPaid) / grandTotal) : 1;
    const fullItc: TaxHeadAmounts = {
      cgst: safeNum(t.totalCgst),
      sgst: safeNum(t.totalSgst),
      igst: safeNum(t.totalIgst),
      cess: safeNum(t.totalCess),
    };
    const itcToReverse: TaxHeadAmounts = {
      cgst: round2(fullItc.cgst * unpaidRatio),
      sgst: round2(fullItc.sgst * unpaidRatio),
      igst: round2(fullItc.igst * unpaidRatio),
      cess: round2(fullItc.cess * unpaidRatio),
    };
    const paidInFullLate = amountPaid >= grandTotal - 0.01 && grandTotal > 0;
    const pd = p.paymentDate;
    let interest: number;
    if (pd && !paidInFullLate) {
      const paidMs = new Date(pd).getTime();
      const invMs = new Date(p.date).getTime();
      const nowMs = now;
      if (!isNaN(paidMs) && paidMs > invMs && paidMs < nowMs) {
        const days1 = Math.max(0, Math.floor((paidMs - invMs) / MS_PER_DAY));
        const prePaymentUnpaidRatio = unpaidRatio;
        const itcReversePeriod1: TaxHeadAmounts = {
          cgst: round2(fullItc.cgst * prePaymentUnpaidRatio),
          sgst: round2(fullItc.sgst * prePaymentUnpaidRatio),
          igst: round2(fullItc.igst * prePaymentUnpaidRatio),
          cess: round2(fullItc.cess * prePaymentUnpaidRatio),
        };
        const interest1 = round2((itcReversePeriod1.cgst + itcReversePeriod1.sgst + itcReversePeriod1.igst + itcReversePeriod1.cess) * interestRate * (Math.max(0, days1 - GST_RATE_CONFIG.RULE_37_DAYS) / 365));
        const days2 = Math.max(0, Math.floor((nowMs - paidMs) / MS_PER_DAY));
        const remainingGrace = Math.max(0, GST_RATE_CONFIG.RULE_37_DAYS - days1);
        const interest2 = round2((itcToReverse.cgst + itcToReverse.sgst + itcToReverse.igst + itcToReverse.cess) * interestRate * (Math.max(0, days2 - remainingGrace) / 365));
        interest = round2(interest1 + interest2);
      } else {
        const effectiveDays = days;
        interest = round2((itcToReverse.cgst + itcToReverse.sgst + itcToReverse.igst + itcToReverse.cess) * interestRate * (Math.max(0, effectiveDays - GST_RATE_CONFIG.RULE_37_DAYS) / 365));
      }
    } else if (paidInFullLate) {
      let effectiveDays = days;
      const paidMs2 = pd ? new Date(pd).getTime() : NaN;
      if (!isNaN(paidMs2) && paidMs2 < now) {
        effectiveDays = Math.max(0, Math.floor((paidMs2 - new Date(p.date).getTime()) / MS_PER_DAY));
      }
      interest = round2((itcToReverse.cgst + itcToReverse.sgst + itcToReverse.igst + itcToReverse.cess) * interestRate * (Math.max(0, effectiveDays - GST_RATE_CONFIG.RULE_37_DAYS) / 365));
    } else {
      interest = round2((itcToReverse.cgst + itcToReverse.sgst + itcToReverse.igst + itcToReverse.cess) * interestRate * (Math.max(0, days - GST_RATE_CONFIG.RULE_37_DAYS) / 365));
    }
    let effectiveDays = days;
    if (pd) {
      const paidMsRep = new Date(pd).getTime();
      if (!isNaN(paidMsRep)) {
        if (paidInFullLate) {
          effectiveDays = Math.max(0, Math.floor((paidMsRep - new Date(p.date).getTime()) / MS_PER_DAY));
        }
      }
    }
    return { invoice: p, daysOverdue: Math.max(0, effectiveDays - GST_RATE_CONFIG.RULE_37_DAYS), unpaidRatio: round2(unpaidRatio), itcToReverse, interest };
  });
}

export const BLOCKED_ITC_CATEGORIES = [
  { id: 'mv_le_4000', label: 'Motor vehicles ≤4000cc not used in business (17(5)(a))', section: '17(5)(a)' },
  { id: 'mv_gt_4000', label: 'Motor vehicles >4000cc (17(5)(a))', section: '17(5)(a)' },
  { id: 'food_outdoor', label: 'Food & beverages / outdoor catering (17(5)(ab))', section: '17(5)(ab)' },
  { id: 'club_membership', label: 'Club membership fees (17(5)(ba))', section: '17(5)(ba)' },
  { id: 'health_insurance', label: 'Health insurance / life insurance (17(5)(ba))', section: '17(5)(ba)' },
  { id: 'works_contract', label: 'Works contract — construction (17(5)(c))', section: '17(5)(c)' },
  { id: 'works_contract_services', label: 'Works contract services (immovable property other than P&M) — 17(5)(f)', section: '17(5)(f)' },
  { id: 'personal', label: 'Personal consumption (17(5)(d))', section: '17(5)(d)' },
  { id: 'non_registered', label: 'Purchase from non-registered (17(5)(e))', section: '17(5)(e)' },
  { id: 'travel_benefits', label: 'Travel benefits to employees (17(5)(g))', section: '17(5)(g)' },
  { id: 'lost_stolen', label: 'Lost / stolen / destroyed goods (17(5)(h))', section: '17(5)(h)' },
  { id: 'free_samples', label: 'Free samples / promotional (17(5)(h))', section: '17(5)(h)' },
];

export function calculateRule43Reversal(
  capitalGood: { value: number; gstRate: number; dateOfPurchase: string },
  exemptTurnover: number,
  totalTurnover: number,
): Rule43ReversalResult {
  const totalItc = round2((safeNum(capitalGood.value) * safeNum(capitalGood.gstRate)) / 100);
  const usefulLifeMonths = GST_RATE_CONFIG.CAPITAL_GOODS_USEFUL_LIFE_MONTHS;
  const purchaseDate = new Date(capitalGood.dateOfPurchase);
  const now = new Date();
  if (!isNaN(purchaseDate.getTime()) && purchaseDate.getTime() > now.getTime()) {
    return { totalItc, monthsUsed: 0, remainingMonths: usefulLifeMonths, exemptRatio: 0, reversal: 0 };
  }
  const monthsUsed = isNaN(purchaseDate.getTime())
    ? 0
    : Math.max(0, Math.min(usefulLifeMonths,
        (now.getFullYear() - purchaseDate.getFullYear()) * 12 + (now.getMonth() - purchaseDate.getMonth()),
      ));
  const remainingMonths = Math.max(0, usefulLifeMonths - monthsUsed);
  const rawExemptRatio = totalTurnover > 0 ? exemptTurnover / totalTurnover : 0;
  const exemptRatio = Math.min(1, Math.max(0, rawExemptRatio));
  const reversal = round2(totalItc * (remainingMonths / usefulLifeMonths) * exemptRatio);
  return { totalItc, monthsUsed, remainingMonths, exemptRatio: round2(exemptRatio * 100), reversal };
}

export function buildItcLedger(entries: readonly ItcReversalEntry[], opening: TaxHeadAmounts): ItcLedgerResult {
  const claimed: TaxHeadAmounts = { cgst: 0, sgst: 0, igst: 0, cess: 0 };
  const reversed: TaxHeadAmounts = { cgst: 0, sgst: 0, igst: 0, cess: 0 };
  entries.forEach(e => {
    if (e.type === 'claim') { claimed.cgst += e.cgst; claimed.sgst += e.sgst; claimed.igst += e.igst; claimed.cess += e.cess; }
    if (e.type === 'reversal') { reversed.cgst += e.cgst; reversed.sgst += e.sgst; reversed.igst += e.igst; reversed.cess += e.cess; }
  });
  return { opening, claimed, reversed, closing: { cgst: Math.max(0, round2(opening.cgst + claimed.cgst - reversed.cgst)), sgst: Math.max(0, round2(opening.sgst + claimed.sgst - reversed.sgst)), igst: Math.max(0, round2(opening.igst + claimed.igst - reversed.igst)), cess: Math.max(0, round2(opening.cess + claimed.cess - reversed.cess)) } };
}
