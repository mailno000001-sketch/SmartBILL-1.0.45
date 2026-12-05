import { getInvoiceTotals } from '@/utils/gst-engine';
import { isInterState } from '@/utils/gst';
import { safeNum, validateGSTIN } from '@/utils/validation';
import {
  DIAG_MATH_TOLERANCE,
  DIAG_ROUNDOFF_TOLERANCE,
  ISSUE_CODE_META,
} from '../constants';
import type { DiagnosticsIssue, Invoice, Company } from '../types';

function makeIssue(
  code: keyof typeof ISSUE_CODE_META,
  title: string,
  detail: string,
  opts: {
    entityRef?: DiagnosticsIssue['entityRef'];
    expected?: string;
    actual?: string;
    severity?: DiagnosticsIssue['severity'];
    repairable?: boolean;
  } = {},
): DiagnosticsIssue {
  const meta = ISSUE_CODE_META[code];
  return {
    id: '',
    code,
    severity: opts.severity ?? meta.severity,
    category: meta.category,
    title,
    detail,
    entityRef: opts.entityRef,
    expected: opts.expected,
    actual: opts.actual,
    detectedAt: Date.now(),
    repairable: opts.repairable ?? true,
  };
}

function invoiceIssueId(code: string, invoice: Pick<Invoice, 'id'>, companyId: string): string {
  return `${code}:${invoice.id}:${companyId}`;
}

export function isValidISODate(d: unknown): d is string {
  if (typeof d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  const parsed = new Date(`${d}T00:00:00`);
  return !Number.isNaN(parsed.getTime());
}

export function verifyInvoiceMath(inv: Invoice, companyId: string, company?: Partial<Company>): DiagnosticsIssue[] {
  const issues: DiagnosticsIssue[] = [];
  if (!inv || typeof inv !== 'object') return issues;
  if (inv.items !== undefined && !Array.isArray(inv.items)) return issues;
  const label = inv.invoiceNumber || inv.id || '(unnamed)';
  const entityRef = { kind: 'invoice' as const, id: inv.id, companyId, label };

  const invForTotals = { ...inv, _company: company as { isCompositionDealer?: boolean } | undefined };

  if (inv.lockTotal && inv.lockedGrandTotal !== '' && inv.lockedGrandTotal !== null && inv.lockedGrandTotal !== undefined) {
    const unlocked = getInvoiceTotals({ ...invForTotals, lockTotal: false });
    const lockedValue = safeNum(inv.lockedGrandTotal);
    if (Math.abs(unlocked.grandTotal - lockedValue) > DIAG_MATH_TOLERANCE) {
      issues.push({
        ...makeIssue(
          'MATH_LOCK_DRIFT',
          'Locked total does not match the line items',
          `Invoice ${label} has a locked grand total of ₹${lockedValue.toFixed(2)} but the line items compute to ₹${unlocked.grandTotal.toFixed(2)}. The stored lock is stale (items changed after locking) or was mistyped.`,
          { entityRef, expected: unlocked.grandTotal.toFixed(2), actual: lockedValue.toFixed(2) },
        ),
        id: invoiceIssueId('MATH_LOCK_DRIFT', inv, companyId),
      });
    }
  }

  const totals = getInvoiceTotals(invForTotals);

  if (typeof inv.amountPaid === 'number' && inv.amountPaid < 0) {
    issues.push({
      ...makeIssue(
        'MATH_NEGATIVE_PAID',
        'Negative amount paid',
        `Invoice ${label} has a negative amount paid (₹${inv.amountPaid.toFixed(2)}). Payments cannot be negative — the runtime clamps it to ₹0.00, but the stored record is wrong.`,
        { entityRef, expected: '0.00', actual: inv.amountPaid.toFixed(2) },
      ),
      id: invoiceIssueId('MATH_NEGATIVE_PAID', inv, companyId),
    });
  }

  const effectivePaid = safeNum(inv.amountPaid) + (totals.tdsAmount || 0);
  if (
    totals.grandTotal > 0.01 &&
    effectivePaid > totals.grandTotal + DIAG_MATH_TOLERANCE &&
    inv.transactionType !== 'credit_note'
  ) {
    issues.push({
      ...makeIssue(
        'MATH_OVERPAID',
        'Paid more than the invoice total',
        `Invoice ${label}: ₹${effectivePaid.toFixed(2)} received vs ₹${totals.grandTotal.toFixed(2)} payable (₹${(effectivePaid - totals.grandTotal).toFixed(2)} excess, tracked as advance credit). Verify this is intentional.`,
        { entityRef, expected: totals.grandTotal.toFixed(2), actual: effectivePaid.toFixed(2), severity: 'info' },
      ),
      id: invoiceIssueId('MATH_OVERPAID', inv, companyId),
    });
  }

  const hasActiveLock = !!(inv.lockTotal && inv.lockedGrandTotal !== '' && inv.lockedGrandTotal !== null && inv.lockedGrandTotal !== undefined);
  if (!hasActiveLock && typeof inv.roundOff === 'number' && Math.abs((totals.roundOff || 0) - inv.roundOff) > DIAG_ROUNDOFF_TOLERANCE) {
    issues.push({
      ...makeIssue(
        'MATH_ROUNDOFF_DRIFT',
        'Stored round-off no longer matches the computed value',
        `Invoice ${label} stores a round-off of ₹${inv.roundOff.toFixed(2)} but the current arithmetic yields ₹${(totals.roundOff || 0).toFixed(2)}. The record was edited after its totals were stored.`,
        { entityRef, expected: (totals.roundOff || 0).toFixed(2), actual: inv.roundOff.toFixed(2) },
      ),
      id: invoiceIssueId('MATH_ROUNDOFF_DRIFT', inv, companyId),
    });
  }

  const allowNegativeLines = inv.transactionType === 'credit_note' || inv.transactionType === 'purchase_debit_note' || inv.transactionType === 'debit_note';
  const anomalies: string[] = [];
  (Array.isArray(inv.items) ? inv.items : []).forEach((item, idx) => {
    if (!item || typeof item !== 'object') { anomalies.push(`line ${idx + 1}: not an object`); return; }
    const qty = safeNum(item.quantity);
    const price = safeNum(item.price);
    if (!allowNegativeLines && qty < 0) anomalies.push(`line ${idx + 1}: negative quantity (${qty})`);
    if (price < 0) anomalies.push(`line ${idx + 1}: negative price (₹${price.toFixed(2)})`);
    if (item.manualTotal !== undefined && item.manualTotal !== null && safeNum(item.manualTotal) !== 0) {
      const computed = qty * price;
      if (Math.abs(safeNum(item.manualTotal) - computed) > 1) {
        anomalies.push(`line ${idx + 1}: manual total ₹${safeNum(item.manualTotal).toFixed(2)} ≠ qty×price ₹${computed.toFixed(2)}`);
      }
    }
  });
  if (anomalies.length > 0) {
    issues.push({
      ...makeIssue(
        'MATH_LINE_ANOMALY',
        'Suspicious line-item values',
        `Invoice ${label}: ${anomalies.slice(0, 4).join('; ')}${anomalies.length > 4 ? ` (+${anomalies.length - 4} more)` : ''}. Review these lines — they affect every downstream total, ledger, and GST return.`,
        { entityRef, repairable: false },
      ),
      id: invoiceIssueId('MATH_LINE_ANOMALY', inv, companyId),
    });
  }

  if (inv.placeOfSupply && inv.sellerGst) {
    let interState: boolean | null = null;
    try { interState = isInterState(inv.sellerGst, inv.placeOfSupply); } catch { interState = null; }
    if (interState !== null) {
      const wrong = (Array.isArray(inv.items) ? inv.items : []).some((item, idx) => {
        if (!item) return false;
        const cg = safeNum(item.cgst); const sg = safeNum(item.sgst); const ig = safeNum(item.igst);
        const hasCgstSgst = Math.abs(cg) + Math.abs(sg) > 0;
        const hasIgst = Math.abs(ig) > 0;
        void idx;
        return interState === true ? hasCgstSgst : hasIgst;
      });
      if (wrong) {
        issues.push({
          ...makeIssue(
            'MATH_TAX_SPLIT',
            interState ? 'Inter-state invoice carries CGST/SGST rates' : 'Intra-state invoice carries IGST rates',
            `Invoice ${label} (${inv.placeOfSupply}): the tax-type on its line items contradicts the place of supply. The totals engine coerces the split at compute time, so stored item rates are misleading — update the item rates to match.`,
            { entityRef, repairable: false },
          ),
          id: invoiceIssueId('MATH_TAX_SPLIT', inv, companyId),
        });
      }
    }
  }

  return issues;
}

export function verifyCompanyProfile(company: Partial<Company>, companyId: string): DiagnosticsIssue[] {
  const issues: DiagnosticsIssue[] = [];
  const gst = (company.gstNo || '').trim();
  if (gst) {
    const result = validateGSTIN(gst);
    if (!result.valid) {
      issues.push({
        ...makeIssue(
          'COMPANY_GSTIN_INVALID',
          'Company GSTIN failed checksum validation',
          `"${company.name || companyId}" has GSTIN ${gst} which ${result.format ? 'fails the checksum digit' : 'is not in the valid GSTIN format'}. Invoices issued with an invalid GSTIN are rejected by the e-invoice portal — fix the company profile.`,
          { entityRef: { kind: 'company' as const, id: companyId, label: company.name || companyId }, repairable: false },
        ),
        id: `COMPANY_GSTIN_INVALID:${companyId}`,
      });
    }
  }
  return issues;
}
