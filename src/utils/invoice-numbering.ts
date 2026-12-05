
import type { Invoice, InvoiceItem } from '../types';

import { safeNum } from './validation';
import { normalizeForMatching } from './general';
import { getInvoiceTotals, getCachedTotals } from './gst-engine';

interface GenerateNextInvoiceNumberOptions {
  preferredPrefix?: string;
  fyAware?: boolean;
  fyTag?: string;
}

const _prefixMapCache = new WeakMap<Invoice[], { map: Map<string, number>; targetPrefix: string; highestNum: number }>();
const _buildPrefixMap = (ledger: Invoice[], opts?: GenerateNextInvoiceNumberOptions) => {
  const preferred = opts?.preferredPrefix || 'INV-';
  const preferredAlpha = preferred.replace(/[-/]$/, '');
  const fyAware = !!opts?.fyAware;
  const fyTag = opts?.fyTag || '';
  const prefixMap = new Map<string, number>();
  ledger.forEach(inv => {
    const raw = inv.invoiceNumber || '';
    if (fyAware && fyTag && !raw.includes(fyTag)) return;
    const match = raw.match(/^(.*?)(\d+)$/);
    if (match) {
      const prefix = match[1];
      const prefixAlpha = prefix.replace(/[-/]$/, '');
      const isExactFamily = prefixAlpha === preferredAlpha;
      const isNumericSubSeries =
        prefixAlpha.startsWith(preferredAlpha) &&
        /^[-/]\d/.test(prefixAlpha.slice(preferredAlpha.length));
      if (preferredAlpha && !isExactFamily && !isNumericSubSeries) return;
      const num = parseInt(match[2], 10);
      if (!prefixMap.has(prefix) || num > prefixMap.get(prefix)!) prefixMap.set(prefix, num);
    }
  });
  let targetPrefix = preferred;
  let highestNum = 0;
  for (const [prefix, num] of prefixMap.entries()) {
    if (num > highestNum) { highestNum = num; targetPrefix = prefix; }
  }
  return { map: prefixMap, targetPrefix, highestNum };
};
export const generateNextInvoiceNumber = (ledger: Invoice[], options?: GenerateNextInvoiceNumberOptions): string => {
  if (!ledger || ledger.length === 0) {
    if (options?.fyAware && options.fyTag) {
      const p = (options.preferredPrefix || 'INV/').replace(/-$/, '/');
      return `${p}${options.fyTag}/001`;
    }
    return (options?.preferredPrefix || 'INV-') + '1001';
  }
  let cached = _prefixMapCache.get(ledger);
  if (!cached || options) { cached = _buildPrefixMap(ledger, options); if (!options) _prefixMapCache.set(ledger, cached); }
  if (cached.map.size === 0) {
    if (options?.fyAware && options.fyTag) {
      const p = (options.preferredPrefix || cached.targetPrefix || 'INV/').replace(/-$/, '/');
      return `${p}${options.fyTag}/001`;
    }
    return (options?.preferredPrefix || cached.targetPrefix || 'INV-') + '1001';
  }
  const nextNum = cached.highestNum > 0 ? cached.highestNum + 1 : 1001;
  return cached.targetPrefix + String(nextNum).padStart(4, '0');
};
const PURCHASE_FAMILY_TYPES: ReadonlySet<string> = new Set(['purchase', 'purchase_debit_note']);

const fiscalYearKey = (date: string): string => {
  const m = /^(\d{4})-(\d{2})/.exec(date || '');
  if (!m) return 'unknown';
  const year = parseInt(m[1], 10);
  const month = parseInt(m[2], 10);
  if (!year || !month) return 'unknown';
  const start = month >= 4 ? year : year - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
};

const prefixFamilyOf = (raw: string): string => {
  const match = /^(.*?)(\d+)$/.exec(raw || '');
  return normalizeForMatching(match ? match[1] : (raw || ''));
};

const supplierKeyOf = (inv: Invoice): string =>
  normalizeForMatching(inv.sellerGst || '') || normalizeForMatching(inv.sellerName || '');

const hardDupKeyOf = (inv: Invoice): string => {
  const fy = fiscalYearKey(inv.date);
  const num = normalizeForMatching(inv.invoiceNumber);
  if (PURCHASE_FAMILY_TYPES.has(inv.transactionType)) {
    return `p|${fy}|${supplierKeyOf(inv)}|${num}`;
  }
  return `s|${fy}|${prefixFamilyOf(inv.invoiceNumber)}|${num}`;
};

interface _DupIndex {
  invNumIndex: Map<string, Invoice>;
  itemsSigIndex: Map<string, Invoice>;
}
const _dupIndexCache = new WeakMap<Invoice[], _DupIndex>();
const _buildItemSignature = (items: InvoiceItem[]): string =>
  items.map(i => `${normalizeForMatching(i.description)}|${safeNum(i.quantity)}|${Math.round(safeNum(i.price) * 10000) / 10000}`).sort().join('||');
const _buildDupIndex = (ledger: Invoice[]): _DupIndex => {
  const invNumIndex = new Map<string, Invoice>();
  const itemsSigIndex = new Map<string, Invoice>();
  ledger.forEach(inv => {
    if (normalizeForMatching(inv.invoiceNumber)) invNumIndex.set(hardDupKeyOf(inv), inv);
    const buyer = normalizeForMatching(inv.buyerName);
    const sig = _buildItemSignature(inv.items || []);
    if (buyer && sig) itemsSigIndex.set(`${buyer}|${sig}`, inv);
  });
  return { invNumIndex, itemsSigIndex };
};
export const checkDuplicateInvoice = (
  invoiceToCheck: Invoice,
  ledger: Invoice[],
  ignoreId: string | null = null
): { isDuplicate: boolean; reason?: string; match?: Invoice; hardBlock?: boolean } => {
  if (!ledger || ledger.length === 0) return { isDuplicate: false };
  const currentTotals = getInvoiceTotals(invoiceToCheck);
  const currentItems = invoiceToCheck.items || [];
  const currentInvNum = normalizeForMatching(invoiceToCheck.invoiceNumber);
  const currentBuyer = normalizeForMatching(invoiceToCheck.buyerName);
  const currentSeller = normalizeForMatching(invoiceToCheck.sellerName);
  const currentDate = invoiceToCheck.date || '';
  const currentItemsSig = _buildItemSignature(currentItems);
  let idx = _dupIndexCache.get(ledger);
  if (!idx) { idx = _buildDupIndex(ledger); _dupIndexCache.set(ledger, idx); }
  if (currentInvNum) {
    const match = idx.invNumIndex.get(hardDupKeyOf(invoiceToCheck));
    if (match && match.id !== invoiceToCheck.id && match.id !== ignoreId) {
      return { isDuplicate: true, reason: 'Invoice number already exists', match, hardBlock: true };
    }
  }
  if (currentBuyer && currentItemsSig) {
    const match = idx.itemsSigIndex.get(`${currentBuyer}|${currentItemsSig}`);
    if (match && match.id !== invoiceToCheck.id && match.id !== ignoreId) {
      const invTotals = match._totals || getCachedTotals(match);
      const tol = Math.min(100, Math.max(5, Math.abs(currentTotals.grandTotal) * 0.001));
      const matchAmount = Math.abs(invTotals.grandTotal - currentTotals.grandTotal) < tol;
      if (matchAmount) {
        const matchDate = (match.date || '') === currentDate;
        const matchSeller = normalizeForMatching(match.sellerName) === currentSeller;
        let reason = 'Same party, items & amount';
        if (matchDate) reason = 'Same party, date, amount & items';
        if (matchSeller) reason = 'Identical items, parties & amount';
        if (matchSeller && matchDate) reason = 'Identical items, parties, date & amount';
        return { isDuplicate: true, reason, match, hardBlock: false };
      }
    }
  }
  return { isDuplicate: false };
};
