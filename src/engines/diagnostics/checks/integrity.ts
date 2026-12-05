import {
  ISSUE_CODE_META,
  VALID_TRANSACTION_TYPES,
} from '../constants';
import type { DiagnosticsIssue, Invoice, Company, DiagEntityRef } from '../types';
import { isValidISODate } from './math';
import { formatDate } from '@/utils';

function makeIssue(
  code: keyof typeof ISSUE_CODE_META,
  title: string,
  detail: string,
  entityRef: DiagEntityRef,
  opts: { repairable?: boolean; severity?: DiagnosticsIssue['severity'] } = {},
): DiagnosticsIssue {
  const meta = ISSUE_CODE_META[code];
  const suffix = entityRef.id ?? entityRef.label ?? 'global';
  return {
    id: `${code}:${suffix}:${entityRef.companyId ?? ''}`,
    code,
    severity: opts.severity ?? meta.severity,
    category: meta.category,
    title,
    detail,
    entityRef,
    detectedAt: Date.now(),
    repairable: opts.repairable ?? true,
  };
}

export function verifyInvoiceShape(inv: Invoice, companyId: string): DiagnosticsIssue[] {
  const issues: DiagnosticsIssue[] = [];
  if (!inv || typeof inv !== 'object') {
    issues.push(makeIssue(
      'SHAPE_MISSING_ID',
      'Corrupt invoice record (not an object)',
      'A record in the invoices store is not an object — it cannot be loaded, printed, or included in any report. The safe repair removes it.',
      { kind: 'invoice', id: 'unknown', companyId },
      { repairable: false },
    ));
    return issues;
  }
  const label = inv.invoiceNumber || inv.id || '(unnamed)';
  const entityRef: DiagEntityRef = { kind: 'invoice', id: inv.id, companyId, label };

  if (!inv.id || typeof inv.id !== 'string') {
    issues.push(makeIssue(
      'SHAPE_MISSING_ID',
      'Invoice record is missing its id',
      `Invoice ${label} has no id — it cannot be addressed for updates, and the per-invoice key is unstable. The record survives only by luck of the key it was stored under.`,
      entityRef,
      { repairable: false },
    ));
  }
  if (inv.items !== undefined && !Array.isArray(inv.items)) {
    issues.push(makeIssue(
      'SHAPE_INVALID_ITEMS',
      'Invoice items field is not an array',
      `Invoice ${label} has a non-array \`items\` value (${typeof inv.items}). Every totals computation guards it to an empty list — the invoice currently bills ₹0. The repair normalizes it to an empty line-item list.`,
      entityRef,
    ));
  }
  if (inv.transactionType !== undefined && !VALID_TRANSACTION_TYPES.includes(inv.transactionType as (typeof VALID_TRANSACTION_TYPES)[number])) {
    issues.push(makeIssue(
      'SHAPE_INVALID_TX_TYPE',
      'Unknown transaction type',
      `Invoice ${label} has transactionType "${String(inv.transactionType)}" — not one of the known document types. Filters, GSTR classification, and print templates key off this value; the record is invisible in half the app. The repair resets it to "sale".`,
      entityRef,
    ));
  }
  if (inv.date !== undefined && !isValidISODate(inv.date)) {
    issues.push(makeIssue(
      'DATE_INVALID',
      'Invalid invoice date',
      `Invoice ${label} has date "${String(inv.date)}" — not a valid YYYY-MM-DD calendar date. Sorting, FY bucketing, and due-date math misbehave. The repair sets the date to the invoice's dueDate (or today).`,
      entityRef,
    ));
  }
  if (isValidISODate(inv.date) && isValidISODate(inv.dueDate) && inv.dueDate < inv.date) {
    issues.push(makeIssue(
      'DUE_BEFORE_DATE',
      'Due date is before the invoice date',
      `Invoice ${label} is due ${formatDate(inv.dueDate)} but dated ${formatDate(inv.date)} — impossible chronology that breaks overdue ageing and payment reminders. The repair sets the due date equal to the invoice date.`,
      entityRef,
    ));
  }
  return issues;
}

export function verifyInvoiceReferences(
  invoices: Invoice[],
  companyId: string,
  company: Partial<Company>,
): DiagnosticsIssue[] {
  const issues: DiagnosticsIssue[] = [];
  const partyIds = new Set<string>((company.parties || []).map((p) => p.id).filter(Boolean));

  const seen = new Map<string, Invoice>();
  for (const inv of invoices) {
    if (!inv || typeof inv !== 'object' || !inv.invoiceNumber) continue;
    const key = `${inv.transactionType || 'sale'}|${inv.invoiceNumber}`;
    const first = seen.get(key);
    if (first) {
      for (const dup of [first, inv]) {
        issues.push(makeIssue(
          'DUP_INVOICE_NUMBER',
          'Duplicate invoice number',
          `Invoice number "${dup.invoiceNumber}" (${dup.transactionType || 'sale'}) is used by more than one record in this company ("${first.invoiceNumber || first.id}" and "${inv.invoiceNumber || inv.id}"). GST filing requires unique document numbers — the repair renumbers the later record.`,
          { kind: 'invoice', id: dup.id, companyId, label: dup.invoiceNumber },
        ));
      }
    } else {
      seen.set(key, inv);
    }
  }

  for (const inv of invoices) {
    if (!inv || typeof inv !== 'object') continue;
    if (inv.partyId && partyIds.size > 0 && !partyIds.has(inv.partyId)) {
      issues.push(makeIssue(
        'ORPHAN_PARTY_REF',
        'Invoice references a party that no longer exists',
        `Invoice ${inv.invoiceNumber || inv.id} references party id "${inv.partyId}" which is not in the company's saved parties. Ledger party-wise views skip this invoice. The repair clears the stale reference (the buyer name on the invoice is preserved).`,
        { kind: 'invoice', id: inv.id, companyId, label: inv.invoiceNumber },
      ));
    }
  }
  return issues;
}

export function verifyFyArchives(
  fyArchives: Array<{ year: string; ledger?: Invoice[]; counts?: { invoices: number; expenses: number } }>,
): DiagnosticsIssue[] {
  const issues: DiagnosticsIssue[] = [];
  for (const archive of fyArchives || []) {
    if (!archive || typeof archive !== 'object' || !archive.year) continue;
    const actual = Array.isArray(archive.ledger) ? archive.ledger.length : 0;
    const recorded = typeof archive.counts?.invoices === 'number' ? archive.counts.invoices : null;
    if (recorded !== null && recorded !== actual) {
      issues.push(makeIssue(
        'FY_COUNT_MISMATCH',
        'FY archive count mismatch',
        `Financial-year archive ${archive.year} records ${recorded} invoice(s) but the archived ledger holds ${actual}. Restore and reporting flows read the counts — the repair recounts them.`,
        { kind: 'fy-archive', id: archive.year, label: `FY ${archive.year}` },
      ));
    }
  }
  return issues;
}

export function verifyAuditLog(auditLog: unknown[]): DiagnosticsIssue[] {
  const issues: DiagnosticsIssue[] = [];
  const legacyCount = (auditLog || []).filter(
    (e) => e && typeof e === 'object' && (!(e as { hash?: string }).hash || !(e as { prevHash?: string }).prevHash),
  ).length;
  if (legacyCount > 0) {
    issues.push({
      ...makeIssue(
        'AUDIT_LEGACY_ENTRIES',
        'Audit log contains pre-chain entries',
        `${legacyCount} audit-log entr${legacyCount === 1 ? 'y is' : 'ies are'} from before the tamper-evident hash chain was introduced. They are marked INSECURE_LEGACY and excluded from chain verification — nothing is wrong, this is informational.`,
        { kind: 'audit', id: 'audit-log', label: 'Audit Log' },
        { repairable: false, severity: 'info' },
      ),
    });
  }
  return issues;
}
