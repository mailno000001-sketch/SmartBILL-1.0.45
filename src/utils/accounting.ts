import type { Invoice, InvoiceTotals } from '@/types';
import { uuid, round2, getCachedTotals, safeNum, mixStringIntoHash } from './smartbill-utils';
import { isFreightTaxableInvoice } from './gst-engine';
import { todayISO, dateToLocalISO } from './format';
import { applyRule88aSetoff, type TaxRow } from './gst-returns';
import { logger } from '@/services/logger';

interface JournalLine {
  account: string;
  amount: number;
}

interface GstPayment {
  date: string;
  challanNo?: string;
  amount: number;
}

interface JournalEntriesWithSig extends Array<JournalEntry> {
  _sig?: string;
}

export interface TrialBalanceRow {
  account: string;
  balance: number;
  type: 'Debit' | 'Credit' | 'Nil';
}

interface GstLedgerResult {
  outputCgst: number;
  outputSgst: number;
  outputIgst: number;
  outputCess: number;
  inputCgst: number;
  inputSgst: number;
  inputIgst: number;
  inputCess: number;
  netCgst: number;
  netSgst: number;
  netIgst: number;
  netCess: number;
}

interface LedgerChecksumItem {
  id?: string;
  invoiceNumber?: string;
  _rev?: number;
  updatedAt?: number;
  date?: string;
  transactionType?: string;
  amountPaid?: number;
  paymentMode?: string;
  paymentDate?: string;
  challanNo?: string;
  amount?: number;
  reverseCharge?: string;
  isExport?: boolean;
  exportType?: string;
  isSez?: boolean;
  sezType?: string;
  taxableAmount?: number;
  _totals?: { grandTotal?: number; totalCgst?: number; totalSgst?: number; totalIgst?: number; totalCess?: number };
}

export const GST_ACCOUNTS = {
  outputCgst: { code: 'CGST-OUT', name: 'Output CGST', type: 'liability' },
  outputSgst: { code: 'SGST-OUT', name: 'Output SGST', type: 'liability' },
  outputIgst: { code: 'IGST-OUT', name: 'Output IGST', type: 'liability' },
  outputCess: { code: 'CESS-OUT', name: 'Output Cess', type: 'liability' },
  inputCgst: { code: 'CGST-IN', name: 'Input CGST (ITC)', type: 'asset' },
  inputSgst: { code: 'SGST-IN', name: 'Input SGST (ITC)', type: 'asset' },
  inputIgst: { code: 'IGST-IN', name: 'Input IGST (ITC)', type: 'asset' },
  inputCess: { code: 'CESS-IN', name: 'Input Cess (ITC)', type: 'asset' },
  gstPayable: { code: 'GST-PAY', name: 'GST Payable', type: 'liability' },
  sales: { code: 'SALES', name: 'Sales', type: 'income' },
  purchases: { code: 'PURCH', name: 'Purchases', type: 'expense' },
  bank: { code: 'BANK', name: 'Bank', type: 'asset' },
  cash: { code: 'CASH', name: 'Cash', type: 'asset' },
  suspense: { code: 'SUSP', name: 'Suspense', type: 'asset' },
  party: { code: 'PARTY', name: 'Party (Sundry)', type: 'asset' },
  tcsPayable: { code: 'TCS-PAY', name: 'TCS Payable', type: 'liability' },
  tcsReceivable: { code: 'TCS-REC', name: 'TCS Receivable', type: 'asset' },
  tdsReceivable: { code: 'TDS-REC', name: 'TDS Receivable', type: 'asset' },
  tdsPayable: { code: 'TDS-PAY', name: 'TDS Payable', type: 'liability' },
  roundOff: { code: 'ROFF', name: 'Round-off', type: 'income' },
  freightIncome: { code: 'FRT-OUT', name: 'Freight Income', type: 'income' },
  freightExpense: { code: 'FRT-IN', name: 'Freight Expense', type: 'expense' },
} as const;

const ACCOUNT_TYPE_ORDER: Record<string, number> = {
  asset: 0,
  liability: 1,
  income: 2,
  expense: 3,
};
const ACCOUNT_NAME_TO_TYPE: Record<string, string> = Object.values(GST_ACCOUNTS).reduce(
  (acc, a) => { acc[a.name] = a.type; return acc; },
  {} as Record<string, string>,
);

export interface JournalEntry {
  id: string; date: string; description: string; reference: string;
  debit: JournalLine[];
  credit: JournalLine[];
}

const _journalEntriesCache = new WeakMap<readonly Invoice[], JournalEntriesWithSig>();

function ledgerChecksum(ledger: readonly LedgerChecksumItem[]): string {
  if (!ledger || ledger.length === 0) return '0';
  let sum = 0;
  for (const inv of ledger) {
    const id = inv?.id || inv?.invoiceNumber || '';
    const rev = inv?._rev || inv?.updatedAt || 0;
    const t = inv?._totals;
    const total = t?.grandTotal || 0;
    let fieldHash = 0;
    const addStr = (s: string | undefined) => { fieldHash = mixStringIntoHash(fieldHash, s); };
    addStr(id);
    addStr(inv?.invoiceNumber);
    addStr(inv?.date);
    addStr(inv?.transactionType);
    addStr(inv?.paymentMode);
    addStr(inv?.paymentDate);
    addStr(inv?.challanNo);
    addStr(inv?.amountPaid === undefined ? undefined : String(inv.amountPaid));
    addStr(inv?.amount === undefined ? undefined : String(inv.amount));
    addStr(inv?.reverseCharge === undefined ? undefined : String(inv.reverseCharge));
    addStr(inv?.isExport === undefined ? undefined : String(inv.isExport));
    addStr(inv?.exportType);
    addStr(inv?.isSez === undefined ? undefined : String(inv.isSez));
    addStr(inv?.sezType);
    addStr(inv?.taxableAmount === undefined ? undefined : String(inv.taxableAmount));
    sum += fieldHash + rev
      + Math.round(total * 100)
      + Math.round(safeNum(t?.totalCgst) * 100)
      + Math.round(safeNum(t?.totalSgst) * 100)
      + Math.round(safeNum(t?.totalIgst) * 100)
      + Math.round(safeNum(t?.totalCess) * 100);
  }
  return `${ledger.length}:${sum}`;
}

export function generateJournalEntries(
  salesLedger: readonly Invoice[],
  purchaseLedger: readonly Invoice[],
  gstPayments: readonly GstPayment[],
  filingDate?: string,
): JournalEntriesWithSig {
  const sales = salesLedger || [];
  const purchases = purchaseLedger || [];
  const payments = gstPayments || [];
  if (sales === purchases && sales.length > 0) {
    logger.warn('generateJournalEntries: salesLedger and purchaseLedger are the same array — results will be incorrect (each invoice processed twice).', { module: 'accounting' });
  }
  const filingDateArg = typeof filingDate === 'string' ? filingDate : '';
  const cacheKey = sales; 
  const cached = _journalEntriesCache.get(cacheKey);
  const sig = `${ledgerChecksum(sales)}|${ledgerChecksum(purchases)}|${ledgerChecksum(payments as readonly LedgerChecksumItem[])}|fd=${filingDateArg}`;
  if (cached && cached._sig === sig) return cached;
  const entries: JournalEntriesWithSig = [];
  const outputTaxAccum = { cgst: 0, sgst: 0, igst: 0, cess: 0 };
  const inputTaxAccum = { cgst: 0, sgst: 0, igst: 0, cess: 0 };
  let latestLedgerDate = '';
  const trackLatestDate = (d: string) => { if (d && d > latestLedgerDate) latestLedgerDate = d; };
  sales.forEach(inv => {
    trackLatestDate(inv.date || '');
    const t: InvoiceTotals = inv._totals || getCachedTotals(inv);
    const isCreditNote = inv.transactionType === 'credit_note';
    const isRCMSale = !!t.isRCM;
    const debit: JournalLine[] = isCreditNote
      ? [{ account: 'Sales', amount: Math.abs(t.taxableAmount || 0) }]
      : [{ account: 'Party', amount: t.grandTotal || 0 }];
    const credit: JournalLine[] = isCreditNote
      ? [{ account: 'Party', amount: Math.abs(t.grandTotal || 0) }]
      : [{ account: 'Sales', amount: t.taxableAmount || 0 }];
    if (isCreditNote) {
      if (!isRCMSale && t.totalCgst !== 0) { debit.push({ account: 'Output CGST', amount: Math.abs(t.totalCgst) }); outputTaxAccum.cgst -= Math.abs(t.totalCgst); }
      if (!isRCMSale && t.totalSgst !== 0) { debit.push({ account: 'Output SGST', amount: Math.abs(t.totalSgst) }); outputTaxAccum.sgst -= Math.abs(t.totalSgst); }
      if (!isRCMSale && t.totalIgst !== 0) { debit.push({ account: 'Output IGST', amount: Math.abs(t.totalIgst) }); outputTaxAccum.igst -= Math.abs(t.totalIgst); }
      if (!isRCMSale && (t.totalCess || 0) !== 0) { debit.push({ account: 'Output Cess', amount: Math.abs(t.totalCess || 0) }); outputTaxAccum.cess -= Math.abs(t.totalCess || 0); }
      if ((t.tcsAmount || 0) !== 0) { debit.push({ account: 'TCS Payable', amount: Math.abs(t.tcsAmount || 0) }); }
      if ((t.tdsAmount || 0) !== 0) {
        credit.push({ account: 'TDS Receivable', amount: Math.abs(t.tdsAmount || 0) });
        debit.push({ account: 'Party', amount: Math.abs(t.tdsAmount || 0) });
      }
      if (t.roundOff !== 0) {
        const mirror = (t.grandTotal || 0) >= 0;
        const roOnDebit = mirror ? t.roundOff > 0 : t.roundOff < 0;
        if (roOnDebit) debit.push({ account: 'Round-off', amount: Math.abs(t.roundOff) });
        else credit.push({ account: 'Round-off', amount: Math.abs(t.roundOff) });
      }
    } else {
      if (!isRCMSale && t.totalCgst > 0) { credit.push({ account: 'Output CGST', amount: t.totalCgst }); outputTaxAccum.cgst += t.totalCgst; }
      if (!isRCMSale && t.totalSgst > 0) { credit.push({ account: 'Output SGST', amount: t.totalSgst }); outputTaxAccum.sgst += t.totalSgst; }
      if (!isRCMSale && t.totalIgst > 0) { credit.push({ account: 'Output IGST', amount: t.totalIgst }); outputTaxAccum.igst += t.totalIgst; }
      if (!isRCMSale && (t.totalCess || 0) > 0) { credit.push({ account: 'Output Cess', amount: t.totalCess || 0 }); outputTaxAccum.cess += t.totalCess || 0; }
      if ((t.tcsAmount || 0) > 0) { credit.push({ account: 'TCS Payable', amount: t.tcsAmount || 0 }); }
      if ((t.tdsAmount || 0) > 0) {
        debit.push({ account: 'TDS Receivable', amount: t.tdsAmount || 0 });
        credit.push({ account: 'Party', amount: t.tdsAmount || 0 });
      }
      if (t.roundOff !== 0) {
        if (t.roundOff < 0) debit.push({ account: 'Round-off', amount: Math.abs(t.roundOff) });
        else credit.push({ account: 'Round-off', amount: Math.abs(t.roundOff) });
      }
    }
    if ((t.insurance || 0) !== 0 && !isFreightTaxableInvoice(inv)) {
      if (isCreditNote) debit.push({ account: 'Freight Income', amount: Math.abs(t.insurance || 0) });
      else credit.push({ account: 'Freight Income', amount: t.insurance || 0 });
    }
    entries.push({ id: uuid(), date: inv.date, description: `${isCreditNote ? 'Credit Note' : 'Sale'}: ${inv.invoiceNumber}`, reference: inv.invoiceNumber, debit, credit });
  });
  purchases.forEach(inv => {
    trackLatestDate(inv.date || '');
    const t: InvoiceTotals = inv._totals || getCachedTotals(inv);
    const isRCM = !!t.isRCM;
    const isPurchDebitNote = inv.transactionType === 'purchase_debit_note';
    const debit: JournalLine[] = isPurchDebitNote
      ? [{ account: 'Party', amount: Math.abs(t.grandTotal || 0) }]
      : [{ account: 'Purchases', amount: t.taxableAmount || 0 }];
    const credit: JournalLine[] = isPurchDebitNote
      ? [{ account: 'Purchases', amount: Math.abs(t.taxableAmount || 0) }]
      : [{ account: 'Party', amount: t.grandTotal || 0 }];
    if (isPurchDebitNote) {
      if (t.totalCgst !== 0) { credit.push({ account: 'Input CGST', amount: Math.abs(t.totalCgst) }); inputTaxAccum.cgst -= Math.abs(t.totalCgst); }
      if (t.totalSgst !== 0) { credit.push({ account: 'Input SGST', amount: Math.abs(t.totalSgst) }); inputTaxAccum.sgst -= Math.abs(t.totalSgst); }
      if (t.totalIgst !== 0) { credit.push({ account: 'Input IGST', amount: Math.abs(t.totalIgst) }); inputTaxAccum.igst -= Math.abs(t.totalIgst); }
      if ((t.totalCess || 0) !== 0) { credit.push({ account: 'Input Cess', amount: Math.abs(t.totalCess || 0) }); inputTaxAccum.cess -= Math.abs(t.totalCess || 0); }
      if (isRCM) {
        if (t.totalCgst !== 0) { debit.push({ account: 'Output CGST', amount: Math.abs(t.totalCgst) }); outputTaxAccum.cgst -= Math.abs(t.totalCgst); }
        if (t.totalSgst !== 0) { debit.push({ account: 'Output SGST', amount: Math.abs(t.totalSgst) }); outputTaxAccum.sgst -= Math.abs(t.totalSgst); }
        if (t.totalIgst !== 0) { debit.push({ account: 'Output IGST', amount: Math.abs(t.totalIgst) }); outputTaxAccum.igst -= Math.abs(t.totalIgst); }
        if ((t.totalCess || 0) !== 0) { debit.push({ account: 'Output Cess', amount: Math.abs(t.totalCess || 0) }); outputTaxAccum.cess -= Math.abs(t.totalCess || 0); }
      }
      if ((t.tcsAmount || 0) !== 0) { credit.push({ account: 'TCS Receivable', amount: Math.abs(t.tcsAmount || 0) }); }
      if ((t.tdsAmount || 0) !== 0) {
        debit.push({ account: 'TDS Payable', amount: Math.abs(t.tdsAmount || 0) });
        credit.push({ account: 'Party', amount: Math.abs(t.tdsAmount || 0) });
      }
      if (t.roundOff !== 0) {
        const mirror = (t.grandTotal || 0) >= 0;
        const roOnDebit = mirror ? t.roundOff < 0 : t.roundOff > 0;
        if (roOnDebit) debit.push({ account: 'Round-off', amount: Math.abs(t.roundOff) });
        else credit.push({ account: 'Round-off', amount: Math.abs(t.roundOff) });
      }
    } else {
      if (t.totalCgst > 0) { debit.push({ account: 'Input CGST', amount: t.totalCgst }); inputTaxAccum.cgst += t.totalCgst; }
      if (t.totalSgst > 0) { debit.push({ account: 'Input SGST', amount: t.totalSgst }); inputTaxAccum.sgst += t.totalSgst; }
      if (t.totalIgst > 0) { debit.push({ account: 'Input IGST', amount: t.totalIgst }); inputTaxAccum.igst += t.totalIgst; }
      if ((t.totalCess || 0) > 0) { debit.push({ account: 'Input Cess', amount: t.totalCess || 0 }); inputTaxAccum.cess += t.totalCess || 0; }
      if ((t.tcsAmount || 0) > 0) { debit.push({ account: 'TCS Receivable', amount: t.tcsAmount || 0 }); }
      if ((t.tdsAmount || 0) > 0) {
        debit.push({ account: 'Party', amount: t.tdsAmount || 0 });
        credit.push({ account: 'TDS Payable', amount: t.tdsAmount || 0 });
      }
      if (isRCM) {
        if (t.totalCgst > 0) { credit.push({ account: 'Output CGST', amount: t.totalCgst }); outputTaxAccum.cgst += t.totalCgst; }
        if (t.totalSgst > 0) { credit.push({ account: 'Output SGST', amount: t.totalSgst }); outputTaxAccum.sgst += t.totalSgst; }
        if (t.totalIgst > 0) { credit.push({ account: 'Output IGST', amount: t.totalIgst }); outputTaxAccum.igst += t.totalIgst; }
        if ((t.totalCess || 0) > 0) { credit.push({ account: 'Output Cess', amount: t.totalCess || 0 }); outputTaxAccum.cess += t.totalCess || 0; }
      }
      if (t.roundOff !== 0) {
        if (t.roundOff > 0) debit.push({ account: 'Round-off', amount: Math.abs(t.roundOff) });
        else credit.push({ account: 'Round-off', amount: Math.abs(t.roundOff) });
      }
    }
    if ((t.insurance || 0) !== 0 && !isFreightTaxableInvoice(inv)) {
      if (isPurchDebitNote) credit.push({ account: 'Freight Expense', amount: Math.abs(t.insurance || 0) });
      else debit.push({ account: 'Freight Expense', amount: t.insurance || 0 });
    }
    entries.push({ id: uuid(), date: inv.date, description: `${isPurchDebitNote ? 'Purchase Debit Note' : 'Purchase'}: ${inv.invoiceNumber}`, reference: inv.invoiceNumber, debit, credit });
  });
  sales.forEach(inv => {
    const paid = safeNum(inv.amountPaid);
    if (paid <= 0) return;
    const pmtAccount = inv.paymentMode === 'Cash' ? 'Cash' : 'Bank';
    const pmtDate = inv.paymentDate || inv.date || todayISO();
    const isCreditNote = inv.transactionType === 'credit_note';
    entries.push({
      id: uuid(),
      date: pmtDate,
      description: `${isCreditNote ? 'Refund issued' : 'Payment received'}: ${inv.invoiceNumber || 'Draft'}`,
      reference: inv.invoiceNumber || '',
      debit: isCreditNote ? [{ account: 'Party', amount: paid }] : [{ account: pmtAccount, amount: paid }],
      credit: isCreditNote ? [{ account: pmtAccount, amount: paid }] : [{ account: 'Party', amount: paid }],
    });
  });
  purchases.forEach(inv => {
    const paid = safeNum(inv.amountPaid);
    if (paid <= 0) return;
    const pmtAccount = inv.paymentMode === 'Cash' ? 'Cash' : 'Bank';
    const pmtDate = inv.paymentDate || inv.date || todayISO();
    const isPurchDebitNote = inv.transactionType === 'purchase_debit_note';
    entries.push({
      id: uuid(),
      date: pmtDate,
      description: `${isPurchDebitNote ? 'Refund received' : 'Payment made'}: ${inv.invoiceNumber || 'Draft'}`,
      reference: inv.invoiceNumber || '',
      debit: isPurchDebitNote ? [{ account: pmtAccount, amount: paid }] : [{ account: 'Party', amount: paid }],
      credit: isPurchDebitNote ? [{ account: 'Party', amount: paid }] : [{ account: pmtAccount, amount: paid }],
    });
  });
  payments.forEach((p: GstPayment) => {
    entries.push({ id: uuid(), date: p.date, description: `GST Payment: ${p.challanNo || ''}`, reference: p.challanNo || '', debit: [{ account: 'GST Payable', amount: p.amount }], credit: [{ account: 'Bank', amount: p.amount }] });
  });
  const setoffPeriod =
    latestLedgerDate.length >= 7
      ? latestLedgerDate.substring(0, 7)
      : undefined;
  const setoff = applyRule88aSetoff(
    outputTaxAccum as TaxRow,
    inputTaxAccum as TaxRow,
    { period: setoffPeriod },
  );
  const clampedInput = {
    cgst: Math.max(0, inputTaxAccum.cgst),
    sgst: Math.max(0, inputTaxAccum.sgst),
    igst: Math.max(0, inputTaxAccum.igst),
    cess: Math.max(0, inputTaxAccum.cess),
  };
  const inputConsumed = {
    cgst: round2(clampedInput.cgst - setoff.closingItc.cgst),
    sgst: round2(clampedInput.sgst - setoff.closingItc.sgst),
    igst: round2(clampedInput.igst - setoff.closingItc.igst),
    cess: round2(clampedInput.cess - setoff.closingItc.cess),
  };
  const netCashPayable = round2(setoff.netPayable.cgst + setoff.netPayable.sgst + setoff.netPayable.igst + setoff.netPayable.cess);
  const closeDebit: JournalLine[] = [];
  const closeCredit: JournalLine[] = [];
  if (outputTaxAccum.cgst !== 0) {
    const amt = round2(Math.abs(outputTaxAccum.cgst));
    if (outputTaxAccum.cgst > 0) closeDebit.push({ account: 'Output CGST', amount: amt });
    else { closeCredit.push({ account: 'Output CGST', amount: amt }); closeDebit.push({ account: 'GST Payable', amount: amt }); }
  }
  if (outputTaxAccum.sgst !== 0) {
    const amt = round2(Math.abs(outputTaxAccum.sgst));
    if (outputTaxAccum.sgst > 0) closeDebit.push({ account: 'Output SGST', amount: amt });
    else { closeCredit.push({ account: 'Output SGST', amount: amt }); closeDebit.push({ account: 'GST Payable', amount: amt }); }
  }
  if (outputTaxAccum.igst !== 0) {
    const amt = round2(Math.abs(outputTaxAccum.igst));
    if (outputTaxAccum.igst > 0) closeDebit.push({ account: 'Output IGST', amount: amt });
    else { closeCredit.push({ account: 'Output IGST', amount: amt }); closeDebit.push({ account: 'GST Payable', amount: amt }); }
  }
  if (outputTaxAccum.cess !== 0) {
    const amt = round2(Math.abs(outputTaxAccum.cess));
    if (outputTaxAccum.cess > 0) closeDebit.push({ account: 'Output Cess', amount: amt });
    else { closeCredit.push({ account: 'Output Cess', amount: amt }); closeDebit.push({ account: 'GST Payable', amount: amt }); }
  }
  if (inputConsumed.cgst !== 0) closeCredit.push({ account: 'Input CGST', amount: round2(Math.abs(inputConsumed.cgst)) });
  if (inputConsumed.sgst !== 0) closeCredit.push({ account: 'Input SGST', amount: round2(Math.abs(inputConsumed.sgst)) });
  if (inputConsumed.igst !== 0) closeCredit.push({ account: 'Input IGST', amount: round2(Math.abs(inputConsumed.igst)) });
  if (inputConsumed.cess !== 0) closeCredit.push({ account: 'Input Cess', amount: round2(Math.abs(inputConsumed.cess)) });
  if (netCashPayable > 0) closeCredit.push({ account: 'GST Payable', amount: netCashPayable });
  if (closeDebit.length > 0 || closeCredit.length > 0) {
    const debitTotal = closeDebit.reduce((s, d) => s + d.amount, 0);
    const creditTotal = closeCredit.reduce((s, c) => s + c.amount, 0);
    const diff = round2(debitTotal - creditTotal);
    if (Math.abs(diff) > 0.01) {
      if (diff > 0) closeCredit.push({ account: 'Suspense', amount: diff });
      else closeDebit.push({ account: 'Suspense', amount: Math.abs(diff) });
      logger.warn('close entry imbalance pushed to Suspense:', { module: 'accounting', extra: { diff } });
    }
    let closeDate = filingDateArg;
    if (!closeDate) {
      if (latestLedgerDate) {
        const d = new Date(latestLedgerDate);
        if (!isNaN(d.getTime())) {
          const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0);
          closeDate = dateToLocalISO(lastDay);
        }
      }
      if (!closeDate) closeDate = todayISO();
    }
    if (latestLedgerDate) {
      const d = new Date(latestLedgerDate);
      if (!isNaN(d.getTime())) {
        let earliestDate = '';
        for (const arr of [sales, purchases]) {
          for (const inv of arr) {
            if (inv.date && (!earliestDate || inv.date < earliestDate)) earliestDate = inv.date;
          }
        }
        if (earliestDate) {
          const e = new Date(earliestDate);
          if (!isNaN(e.getTime())) {
            const fyOf = (dt: Date) => dt.getMonth() >= 3 ? dt.getFullYear() : dt.getFullYear() - 1;
            if (fyOf(e) !== fyOf(d)) {
              logger.warn('generateJournalEntries: ledger spans multiple FYs — a single close entry is generated for the latest FY only. Earlier FY balances will not be cleared. Call generateJournalEntries once per FY for correct trial-balance results.', { module: 'accounting' });
            }
          }
        }
      }
    }
    entries.push({
      id: uuid(),
      date: closeDate,
      description: 'Filing-time close: Output Tax → GST Payable + ITC utilized',
      reference: 'GST-CLOSE',
      debit: closeDebit,
      credit: closeCredit,
    });
  }
  entries._sig = sig;
  _journalEntriesCache.set(cacheKey, entries);
  return entries;
}

export function buildTrialBalance(entries: readonly JournalEntry[]): TrialBalanceRow[] {
  const balances: Record<string, number> = {};
  entries.forEach(e => {
    e.debit.forEach(d => { balances[d.account] = (balances[d.account] || 0) + round2(d.amount); });
    e.credit.forEach(c => { balances[c.account] = (balances[c.account] || 0) - round2(c.amount); });
  });
  return Object.entries(balances)
    .map(([account, amount]) => {
      const a = round2(amount as number);
      const type: 'Debit' | 'Credit' | 'Nil' = a > 0 ? 'Debit' : a < 0 ? 'Credit' : 'Nil';
      return { account, balance: a, type } as TrialBalanceRow;
    })
    .sort((a, b) => {
      const ta = ACCOUNT_NAME_TO_TYPE[a.account] || 'expense';
      const tb = ACCOUNT_NAME_TO_TYPE[b.account] || 'expense';
      const orderDiff = (ACCOUNT_TYPE_ORDER[ta] ?? 99) - (ACCOUNT_TYPE_ORDER[tb] ?? 99);
      if (orderDiff !== 0) return orderDiff;
      return a.account.localeCompare(b.account);
    });
}

export function buildGstLedger(entries: readonly JournalEntry[]): GstLedgerResult {
  const l = { outputCgst: 0, outputSgst: 0, outputIgst: 0, outputCess: 0, inputCgst: 0, inputSgst: 0, inputIgst: 0, inputCess: 0 };
  entries.forEach(e => {
    e.debit.forEach(d => {
      const amt = round2(d.amount);
      if (d.account === 'Input CGST') l.inputCgst += amt;
      if (d.account === 'Input SGST') l.inputSgst += amt;
      if (d.account === 'Input IGST') l.inputIgst += amt;
      if (d.account === 'Input Cess') l.inputCess += amt;
      if (d.account === 'Output CGST') l.outputCgst -= amt;
      if (d.account === 'Output SGST') l.outputSgst -= amt;
      if (d.account === 'Output IGST') l.outputIgst -= amt;
      if (d.account === 'Output Cess') l.outputCess -= amt;
    });
    e.credit.forEach(c => {
      const amt = round2(c.amount);
      if (c.account === 'Output CGST') l.outputCgst += amt;
      if (c.account === 'Output SGST') l.outputSgst += amt;
      if (c.account === 'Output IGST') l.outputIgst += amt;
      if (c.account === 'Input CGST') l.inputCgst -= amt;
      if (c.account === 'Input SGST') l.inputSgst -= amt;
      if (c.account === 'Input IGST') l.inputIgst -= amt;
      if (c.account === 'Input Cess') l.inputCess -= amt;
      if (c.account === 'Output Cess') l.outputCess += amt;
    });
  });
  return {
    outputCgst: round2(l.outputCgst),
    outputSgst: round2(l.outputSgst),
    outputIgst: round2(l.outputIgst),
    outputCess: round2(l.outputCess),
    inputCgst: round2(l.inputCgst),
    inputSgst: round2(l.inputSgst),
    inputIgst: round2(l.inputIgst),
    inputCess: round2(l.inputCess),
    netCgst: round2(l.outputCgst - l.inputCgst),
    netSgst: round2(l.outputSgst - l.inputSgst),
    netIgst: round2(l.outputIgst - l.inputIgst),
    netCess: round2(l.outputCess - l.inputCess),
  };
}
