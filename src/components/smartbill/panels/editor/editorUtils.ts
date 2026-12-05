
import type { Invoice, InvoiceItem } from '@/types';
import { safeNum } from '@/utils';
import type { EditorCompany } from './editorTypes';

export const LARGE_TAXPAYER_TURNOVER_THRESHOLD = 50_000_000;

export function computeIsLargeTaxpayer(activeCompany: EditorCompany | undefined): boolean {
  if (activeCompany?.isLargeTaxpayer) return true;
  if (typeof activeCompany?.approxTurnover === 'number') return activeCompany.approxTurnover >= LARGE_TAXPAYER_TURNOVER_THRESHOLD;
  const ledger = activeCompany?.ledger || [];
  if (ledger.length === 0) return false;
  const total = ledger.reduce((s: number, inv: Invoice) => s + safeNum(inv?._totals?.grandTotal), 0);
  return total >= LARGE_TAXPAYER_TURNOVER_THRESHOLD;
}

export function validateHsn(hsn: string, isLargeTaxpayer: boolean): { valid: boolean; error: string | null } {
  const s = !hsn ? '' : String(hsn).trim();
  if (!s) return { valid: true, error: null };
  const isNumeric = /^\d+$/.test(s);
  const hasLetters = /[A-Za-z]/.test(s);
  if (hasLetters) {
    if (s.length < 4) return { valid: false, error: 'SAC must be 4 digits minimum' };
    return { valid: true, error: null };
  }
  if (!isNumeric) return { valid: false, error: 'HSN must be numeric' };
  const minDigits = isLargeTaxpayer ? 6 : 4;
  if (s.length < minDigits) {
    return {
      valid: false,
      error: isLargeTaxpayer ? 'HSN must be 6 digits (turnover ≥ ₹5cr)' : 'HSN must be 4 digits minimum',
    };
  }
  return { valid: true, error: null };
}

export function hsnKey(index: number, item: InvoiceItem): string {
  return item.id ? `hsn-${item.id}` : `hsn-${index}`;
}

export function parseExcelPaste(pastedText: string): Partial<InvoiceItem>[] {
  if (!pastedText || !pastedText.includes('\t') || !pastedText.includes('\n')) return [];
  const rows = pastedText.trim().split(/\r?\n/).filter(r => r.trim());
  if (rows.length === 0) return [];
  return rows.map((row, idx) => {
    const cols = row.split('\t');
    return {
      id: `item_${Date.now()}_${idx}`,
      description: cols[0] || '',
      hsn: cols[1] || '',
      quantity: safeNum(cols[2]) || 1,
      unit: cols[3] || 'Nos',
      price: safeNum(cols[4]) || 0,
      cgst: safeNum(cols[5]) || 0,
      sgst: safeNum(cols[6]) || 0,
      igst: safeNum(cols[7]) || 0,
    } as InvoiceItem;
  });
}

export function autoFillPlaceOfSupply(gstValue: string): string | null {
  const gst = (gstValue || '').trim().toUpperCase();
  if (gst.length >= 2 && /^\d{2}$/.test(gst.substring(0, 2))) {
    return gst.substring(0, 2);
  }
  return null;
}
