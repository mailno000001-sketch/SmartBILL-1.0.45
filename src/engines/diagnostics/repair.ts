import { invoicesStore, idb, isDataEncryptionActive, getDataEncryptionKey } from '@/services/idb';
import { getInvoiceTotals } from '@/utils/gst-engine';
import { safeNum } from '@/utils/validation';
import { todayISO } from '@/utils/format';
import type {
  DiagnosticsIssue,
  DiagIssueCode,
  RepairOutcome,
  RepairSummary,
  ScanContext,
  Invoice,
} from './types';
import type { Company } from '@/types';
import { appendEvent, bumpDataVersion, setCrashMarker } from './store';

interface RepairHandler {
  code: DiagIssueCode;
  label: string;
  safe: boolean;
  apply: (_issue: DiagnosticsIssue, _ctx: ScanContext) => Promise<{ success: boolean; message: string }>;
}

function repairBlockedByLock(): boolean {
  return isDataEncryptionActive() && !getDataEncryptionKey();
}

function looksLikeEnvelope(v: unknown): boolean {
  if (!v || typeof v !== 'object') return false;
  const r = v as Record<string, unknown>;
  return r.__sbe === 1 || ('enc' in r && r.enc != null && typeof r.enc === 'object');
}

let _editorDirtyInvoiceId: string | null = null;

export function setEditorDirtyInvoiceId(id: string | null): void {
  _editorDirtyInvoiceId = id && id.length > 0 ? id : null;
}

export function __getEditorDirtyInvoiceIdForTests(): string | null {
  return _editorDirtyInvoiceId;
}

let _pendingRepairPublish: Array<{ companyId: string; invoice: Invoice }> = [];
let _collectForPublish = false;

function publishRepairedInvoices(items: Array<{ companyId: string; invoice: Invoice }>): void {
  if (items.length === 0) return;
  if (typeof window === 'undefined' || !('BroadcastChannel' in window)) return;
  let channel: BroadcastChannel | null = null;
  try {
    channel = new BroadcastChannel('smartbill_sync');
    for (const { companyId, invoice } of items) {
      const withRev = {
        ...invoice,
        _rev: (safeNum((invoice as Invoice & { _rev?: number })._rev) || 0) + 1,
        updatedAt: Date.now(),
      } as Invoice & { _rev?: number };
      try {
        channel.postMessage({ __schema: 1, type: 'INVOICE_UPDATE', companyId, invoice: withRev });
      } catch (postErr) {
        console.warn('[diagnostics] repaired-invoice broadcast failed:', postErr instanceof Error ? postErr.message : String(postErr));
      }
    }
  } catch (e) {
    console.warn('[diagnostics] repaired-invoice broadcast channel unavailable:', e instanceof Error ? e.message : String(e));
  } finally {
    try { channel?.close(); } catch {  }
  }
}

async function readCompaniesBlob(): Promise<Record<string, Company>> {
  const raw = await idb.get<unknown>('smartbill_companies');
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as Record<string, Company>;
  }
  return {};
}

function safeCompanyKey(companies: Record<string, Company>, companyId: string): Company | null {
  if (!companyId || ['__proto__', 'constructor', 'prototype'].includes(companyId)) return null;
  return companies[companyId] || null;
}

async function loadInvoice(issue: DiagnosticsIssue): Promise<Invoice | null> {
  if (repairBlockedByLock()) return null;
  const companyId = issue.entityRef?.companyId;
  const invoiceId = issue.entityRef?.id;
  if (!companyId || !invoiceId) return null;
  try {
    const invoices = await invoicesStore.loadByCompany(companyId);
    const found = invoices.find((i) => i && i.id === invoiceId);
    if (found) {
      if (looksLikeEnvelope(found)) return null;
      return found;
    }
  } catch {
  }
  try {
    const companies = await readCompaniesBlob();
    const company = safeCompanyKey(companies, companyId);
    const ledger = Array.isArray((company as { ledger?: unknown } | null)?.ledger)
      ? (company as { ledger: Invoice[] }).ledger
      : [];
    const found = ledger.find((i) => i && i.id === invoiceId) || null;
    if (found && looksLikeEnvelope(found)) return null;
    return found;
  } catch {
    return null;
  }
}

async function saveInvoice(inv: Invoice, companyId: string): Promise<void> {
  if (repairBlockedByLock()) {
    throw new Error('repair refused: the data encryption layer is active but the session is locked (no key installed)');
  }
  try {
    const invoices = await invoicesStore.loadByCompany(companyId);
    if (invoices.some((i) => i && i.id === inv.id)) {
      await invoicesStore.save(inv, companyId);
      noteRepairedInvoice(companyId, inv);
      return;
    }
  } catch {
  }
  const companies = await readCompaniesBlob();
  const company = safeCompanyKey(companies, companyId);
  const ledger = Array.isArray((company as { ledger?: unknown } | null)?.ledger)
    ? (company as { ledger: Invoice[] }).ledger
    : null;
  if (!company || !ledger) {
    throw new Error('the invoice no longer exists in the split store or the legacy inline ledger');
  }
  const nextLedger = ledger.some((i) => i && i.id === inv.id)
    ? ledger.map((i) => (i && i.id === inv.id ? inv : i))
    : [...ledger, inv];
  companies[companyId] = { ...company, ledger: nextLedger };
  await idb.set('smartbill_companies', companies);
  noteRepairedInvoice(companyId, inv);
}

function noteRepairedInvoice(companyId: string, invoice: Invoice): void {
  if (_collectForPublish) _pendingRepairPublish.push({ companyId, invoice });
}

const RECALC_LOCK: RepairHandler = {
  code: 'MATH_LOCK_DRIFT',
  label: 'Sync the locked total to the computed value',
  safe: false,
  async apply(issue) {
    const inv = await loadInvoice(issue);
    if (!inv) return { success: false, message: 'Invoice no longer exists — nothing to repair.' };
    const totals = getInvoiceTotals({ ...inv, lockTotal: false });
    inv.lockedGrandTotal = totals.grandTotal.toFixed(2);
    await saveInvoice(inv, issue.entityRef!.companyId!);
    return { success: true, message: `Locked total updated to ₹${totals.grandTotal.toFixed(2)}.` };
  },
};

const CLAMP_PAID: RepairHandler = {
  code: 'MATH_NEGATIVE_PAID',
  label: 'Clamp the amount paid to ₹0.00',
  safe: false,
  async apply(issue) {
    const inv = await loadInvoice(issue);
    if (!inv) return { success: false, message: 'Invoice no longer exists — nothing to repair.' };
    if (safeNum(inv.amountPaid) >= 0) return { success: true, message: 'Already fixed.' };
    inv.amountPaid = 0;
    await saveInvoice(inv, issue.entityRef!.companyId!);
    return { success: true, message: 'Amount paid reset to ₹0.00.' };
  },
};

const NORMALIZE_SHAPE: RepairHandler = {
  code: 'SHAPE_INVALID_ITEMS',
  label: 'Normalize the items field to an empty list',
  safe: true,
  async apply(issue) {
    const inv = await loadInvoice(issue);
    if (!inv) return { success: false, message: 'Invoice no longer exists — nothing to repair.' };
    if (Array.isArray(inv.items)) return { success: true, message: 'Already fixed.' };
    (inv as { items: unknown }).items = [];
    await saveInvoice(inv, issue.entityRef!.companyId!);
    return { success: true, message: 'Items field normalized to an empty list.' };
  },
};

const FIX_TX_TYPE: RepairHandler = {
  code: 'SHAPE_INVALID_TX_TYPE',
  label: 'Reset the transaction type to "sale"',
  safe: true,
  async apply(issue) {
    const inv = await loadInvoice(issue);
    if (!inv) return { success: false, message: 'Invoice no longer exists — nothing to repair.' };
    (inv as { transactionType: string }).transactionType = 'sale';
    await saveInvoice(inv, issue.entityRef!.companyId!);
    return { success: true, message: 'Transaction type reset to "sale".' };
  },
};

const FIX_DATE: RepairHandler = {
  code: 'DATE_INVALID',
  label: 'Set a valid invoice date',
  safe: true,
  async apply(issue) {
    const inv = await loadInvoice(issue);
    if (!inv) return { success: false, message: 'Invoice no longer exists — nothing to repair.' };
    (inv as { date: string }).date = /^\d{4}-\d{2}-\d{2}$/.test(String(inv.dueDate)) ? String(inv.dueDate) : todayISO();
    await saveInvoice(inv, issue.entityRef!.companyId!);
    return { success: true, message: `Invoice date set to ${(inv as { date: string }).date}.` };
  },
};

const FIX_DUE_DATE: RepairHandler = {
  code: 'DUE_BEFORE_DATE',
  label: 'Set the due date equal to the invoice date',
  safe: true,
  async apply(issue) {
    const inv = await loadInvoice(issue);
    if (!inv) return { success: false, message: 'Invoice no longer exists — nothing to repair.' };
    (inv as { dueDate: string }).dueDate = String(inv.date);
    await saveInvoice(inv, issue.entityRef!.companyId!);
    return { success: true, message: `Due date set to ${String(inv.date)}.` };
  },
};

const CLEAR_PARTY_REF: RepairHandler = {
  code: 'ORPHAN_PARTY_REF',
  label: 'Clear the stale party reference',
  safe: true,
  async apply(issue) {
    const inv = await loadInvoice(issue);
    if (!inv) return { success: false, message: 'Invoice no longer exists — nothing to repair.' };
    delete (inv as { partyId?: string }).partyId;
    await saveInvoice(inv, issue.entityRef!.companyId!);
    return { success: true, message: 'Stale partyId removed — buyer name on the invoice is untouched.' };
  },
};

const DEDUPE_INVOICE_NO: RepairHandler = {
  code: 'DUP_INVOICE_NUMBER',
  label: 'Renumber this duplicate invoice',
  safe: false,
  async apply(issue, ctx) {
    const inv = await loadInvoice(issue);
    const companyId = issue.entityRef?.companyId;
    if (!inv || !companyId) return { success: false, message: 'Invoice no longer exists — nothing to repair.' };
    const peers = ctx.invoicesByCompany[companyId] || [];
    const base = String(inv.invoiceNumber || 'INV');
    const buildCandidate = (n: number): string => {
      const s = `-D${n}`;
      return `${base.slice(0, 16 - s.length)}${s}`;
    };
    let suffix = 1;
    let candidate = buildCandidate(suffix);
    const taken = new Set(peers.map((p) => p && p.id !== inv.id ? p.invoiceNumber : null).filter(Boolean));
    while (taken.has(candidate)) {
      suffix += 1;
      candidate = buildCandidate(suffix);
    }
    (inv as { invoiceNumber: string }).invoiceNumber = candidate;
    await saveInvoice(inv, companyId);
    return { success: true, message: `Renumbered to "${candidate}".` };
  },
};

const FY_RECOUNT: RepairHandler = {
  code: 'FY_COUNT_MISMATCH',
  label: 'Recount the archive entries',
  safe: true,
  async apply(issue) {
    const year = issue.entityRef?.id;
    if (!year) return { success: false, message: 'Archive year unknown — nothing to repair.' };
    try {
      const archives = (await idb.get<Array<{ year: string; ledger?: Invoice[]; counts?: { invoices: number; expenses: number } }>>('smartbill_fy_archive_index')) || [];
      const archive = archives.find((a) => a && a.year === year);
      if (!archive) return { success: false, message: 'Archive no longer exists.' };
      const actual = Array.isArray(archive.ledger) ? archive.ledger.length : 0;
      archive.counts = { ...(archive.counts || { expenses: 0 }), invoices: actual };
      await idb.set('smartbill_fy_archive_index', archives);
      return { success: true, message: `Count corrected to ${actual}.` };
    } catch (e) {
      return { success: false, message: `Recount failed: ${e instanceof Error ? e.message : String(e)}` };
    }
  },
};

const ACK_CRASH: RepairHandler = {
  code: 'PENDING_CRASH',
  label: 'Acknowledge the crash',
  safe: true,
  async apply() {
    setCrashMarker(null);
    return { success: true, message: 'Crash acknowledged — it stays in the event log for the exported report.' };
  },
};

export const REPAIR_REGISTRY: Record<DiagIssueCode, RepairHandler | null> = {
  MATH_LOCK_DRIFT: RECALC_LOCK,
  MATH_NEGATIVE_PAID: CLAMP_PAID,
  MATH_OVERPAID: null,            
  MATH_ROUNDOFF_DRIFT: null,      
  MATH_LINE_ANOMALY: null,        
  MATH_TAX_SPLIT: null,           
  SHAPE_INVALID_ITEMS: NORMALIZE_SHAPE,
  SHAPE_MISSING_ID: null,         
  SHAPE_INVALID_TX_TYPE: FIX_TX_TYPE,
  DUP_INVOICE_NUMBER: DEDUPE_INVOICE_NO,
  ORPHAN_PARTY_REF: CLEAR_PARTY_REF,
  DATE_INVALID: FIX_DATE,
  DUE_BEFORE_DATE: FIX_DUE_DATE,
  FY_COUNT_MISMATCH: FY_RECOUNT,
  AUDIT_LEGACY_ENTRIES: null,     
  COMPANY_GSTIN_INVALID: null,    
  STORAGE_QUOTA_HIGH: null,       
  STORAGE_UNAVAILABLE: null,      
  WEBCRYPTO_MISSING: null,        
  LOGGER_BUFFER_NEAR_CAP: null,   
  PENDING_CRASH: ACK_CRASH,
  CRASH_ABNORMAL_EXIT: null,      
};

export async function repairIssues(
  issues: DiagnosticsIssue[],
  ctx: ScanContext,
  autoOnly: boolean,
): Promise<RepairSummary> {
  const outcomes: RepairOutcome[] = [];
  let repaired = 0;
  let failed = 0;
  let skipped = 0;
  let wroteData = false;

  const publishing = autoOnly;
  _collectForPublish = publishing;
  _pendingRepairPublish = [];

  try {
  for (const issue of issues) {
    const handler = REPAIR_REGISTRY[issue.code];
    if (!handler || !issue.repairable) {
      skipped += 1;
      continue;
    }
    if (autoOnly && !handler.safe) {
      skipped += 1;
      continue;
    }
    if (autoOnly && _editorDirtyInvoiceId && issue.entityRef?.id === _editorDirtyInvoiceId) {
      skipped += 1;
      appendEvent(
        'info',
        'repair',
        `REPAIR_DEFERRED_${issue.code}`,
        `Skipped — invoice ${issue.entityRef?.label || issue.entityRef?.id || 'n/a'} is open and unsaved in the editor; it will be repaired after the edit is saved.`,
      );
      continue;
    }
    try {
      const result = await handler.apply(issue, ctx);
      outcomes.push({ issueId: issue.id, code: issue.code, success: result.success, message: result.message });
      if (result.success) {
        repaired += 1;
        if (issue.code !== 'PENDING_CRASH') wroteData = true;
        appendEvent(
          'info',
          'repair',
          `REPAIRED_${issue.code}`,
          `${handler.label}: ${result.message} (invoice ${issue.entityRef?.label || issue.entityRef?.id || 'n/a'})`,
        );
      } else {
        failed += 1;
        appendEvent('warn', 'repair', `REPAIR_FAILED_${issue.code}`, result.message);
      }
    } catch (e) {
      failed += 1;
      const message = e instanceof Error ? e.message : String(e);
      outcomes.push({ issueId: issue.id, code: issue.code, success: false, message });
      appendEvent('error', 'repair', `REPAIR_FAILED_${issue.code}`, message);
    }
  }
  } finally {
    _collectForPublish = false;
    const toPublish = _pendingRepairPublish;
    _pendingRepairPublish = [];
    if (toPublish.length > 0) publishRepairedInvoices(toPublish);
  }

  const dataVersion = wroteData ? bumpDataVersion() : -1;
  return { outcomes, repaired, failed, skipped, dataVersion };
}
