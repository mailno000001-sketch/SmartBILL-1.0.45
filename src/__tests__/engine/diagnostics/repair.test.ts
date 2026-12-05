import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { invoicesStore } from '@/services/idb';
import {
  REPAIR_REGISTRY,
  repairIssues,
  __resetStoreForTests,
  __resetCaptureForTests,
  getState,
  setCrashMarker,
} from '@/engines/diagnostics';
import type { DiagnosticsIssue, ScanContext } from '@/engines/diagnostics/types';
import { makeInvoice, makeCompany } from './fixtures';
import { verifyInvoiceMath, verifyInvoiceShape, verifyInvoiceReferences } from '@/engines/diagnostics';
import { getInvoiceTotals } from '@/utils/gst-engine';
import type { Invoice } from '@/types';

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function emptyCtx(invoicesByCompany: Record<string, Invoice[]> = {}): ScanContext {
  return {
    companies: { 'comp-1': makeCompany() },
    invoicesByCompany,
    auditLog: [],
    fyArchives: [],
    stats: { companies: 1, invoices: 0, parties: 0, checksRun: 0 },
  };
}

function issueFrom(code: DiagnosticsIssue['code'], inv: Invoice, companyId = 'comp-1'): DiagnosticsIssue {
  const pool = [...verifyInvoiceShape(inv, companyId), ...verifyInvoiceMath(inv, companyId), ...verifyInvoiceReferences([inv], companyId, makeCompany())];
  const found = pool.find((i) => i.code === code);
  if (!found) throw new Error(`fixture did not produce issue ${code}`);
  return found;
}

beforeEach(async () => {
  __resetStoreForTests();
  __resetCaptureForTests();
  await invoicesStore.deleteByCompany('comp-1').catch(() => {  });
});

describe('REPAIR_REGISTRY structure', () => {
  it('has an entry (handler or null) for every issue code', () => {
    expect(Object.keys(REPAIR_REGISTRY).length).toBeGreaterThanOrEqual(22);
  });

  it('marks business-value rewrites as NOT safe (manual-only)', () => {
    expect(REPAIR_REGISTRY.MATH_LOCK_DRIFT?.safe).toBe(false);
    expect(REPAIR_REGISTRY.MATH_NEGATIVE_PAID?.safe).toBe(false);
    expect(REPAIR_REGISTRY.DUP_INVOICE_NUMBER?.safe).toBe(false);
  });

  it('marks pure normalizations as safe (auto-repairable)', () => {
    expect(REPAIR_REGISTRY.SHAPE_INVALID_ITEMS?.safe).toBe(true);
    expect(REPAIR_REGISTRY.SHAPE_INVALID_TX_TYPE?.safe).toBe(true);
    expect(REPAIR_REGISTRY.DATE_INVALID?.safe).toBe(true);
    expect(REPAIR_REGISTRY.DUE_BEFORE_DATE?.safe).toBe(true);
    expect(REPAIR_REGISTRY.ORPHAN_PARTY_REF?.safe).toBe(true);
    expect(REPAIR_REGISTRY.FY_COUNT_MISMATCH?.safe).toBe(true);
    expect(REPAIR_REGISTRY.PENDING_CRASH?.safe).toBe(true);
  });

  it('registers null handlers for non-repairable codes', () => {
    expect(REPAIR_REGISTRY.MATH_LINE_ANOMALY).toBeNull();
    expect(REPAIR_REGISTRY.MATH_TAX_SPLIT).toBeNull();
    expect(REPAIR_REGISTRY.COMPANY_GSTIN_INVALID).toBeNull();
    expect(REPAIR_REGISTRY.STORAGE_QUOTA_HIGH).toBeNull();
  });
});

describe('invoice repairs (real invoices store round-trip)', () => {
  it('RECALC_LOCK syncs the locked total to the computed value', async () => {
    const broken = makeInvoice({ lockTotal: true, lockedGrandTotal: '250' });
    await invoicesStore.save(broken, 'comp-1');
    const summary = await repairIssues([issueFrom('MATH_LOCK_DRIFT', broken)], emptyCtx(), false);
    expect(summary.repaired).toBe(1);
    const reloaded = (await invoicesStore.loadByCompany('comp-1')).find((i) => i.id === 'inv-1');
    expect(reloaded?.lockTotal).toBe(true);
    expect(reloaded?.lockedGrandTotal).toBe('236.00');
  });

  it('CLAMP_PAID resets a negative payment to zero', async () => {
    const broken = makeInvoice({ amountPaid: -50 });
    await invoicesStore.save(broken, 'comp-1');
    const summary = await repairIssues([issueFrom('MATH_NEGATIVE_PAID', broken)], emptyCtx(), false);
    expect(summary.repaired).toBe(1);
    const reloaded = (await invoicesStore.loadByCompany('comp-1')).find((i) => i.id === 'inv-1');
    expect(reloaded?.amountPaid).toBe(0);
  });

  it('NORMALIZE_SHAPE resets a non-array items field', async () => {
    const broken = makeInvoice({ items: 'oops' as unknown as Invoice['items'] });
    await invoicesStore.save(broken, 'comp-1');
    const summary = await repairIssues([issueFrom('SHAPE_INVALID_ITEMS', broken)], emptyCtx(), false);
    expect(summary.repaired).toBe(1);
    const reloaded = (await invoicesStore.loadByCompany('comp-1')).find((i) => i.id === 'inv-1');
    expect(Array.isArray(reloaded?.items)).toBe(true);
    expect(reloaded?.items).toHaveLength(0);
  });

  it('FIX_DUE_DATE sets dueDate = date when the due date precedes it', async () => {
    const broken = makeInvoice({ dueDate: '2024-12-01' });
    await invoicesStore.save(broken, 'comp-1');
    const summary = await repairIssues([issueFrom('DUE_BEFORE_DATE', broken)], emptyCtx(), false);
    expect(summary.repaired).toBe(1);
    const reloaded = (await invoicesStore.loadByCompany('comp-1')).find((i) => i.id === 'inv-1');
    expect(reloaded?.dueDate).toBe('2025-01-01');
  });

  it('DEDUPE_INVOICE_NO renumbers away from a taken number', async () => {
    const first = makeInvoice({ id: 'inv-1', invoiceNumber: 'INV-001' });
    const second = makeInvoice({ id: 'inv-2', invoiceNumber: 'INV-001' });
    await invoicesStore.saveBatch([first, second], 'comp-1');
    const ctx = emptyCtx({ 'comp-1': [first, second] });
    const issues = verifyInvoiceReferences([first, second], 'comp-1', makeCompany());
    const secondIssue = issues.find((i) => i.entityRef?.id === 'inv-2');
    expect(secondIssue).toBeDefined();
    const summary = await repairIssues([secondIssue!], ctx, false);
    expect(summary.repaired).toBe(1);
    const reloaded = (await invoicesStore.loadByCompany('comp-1')).find((i) => i.id === 'inv-2');
    expect(reloaded?.invoiceNumber).not.toBe('INV-001');
    expect(reloaded?.invoiceNumber).toMatch(/^INV-001-D\d+$/);
  });

  it('AUDIT FIX (F4): DEDUPE_INVOICE_NO never exceeds the 16-char NIC invoice-number limit', async () => {
    const first = makeInvoice({ id: 'inv-1', invoiceNumber: 'INV-2024-000001' });
    const second = makeInvoice({ id: 'inv-2', invoiceNumber: 'INV-2024-000001' });
    await invoicesStore.saveBatch([first, second], 'comp-1');
    const ctx = emptyCtx({ 'comp-1': [first, second] });
    const issues = verifyInvoiceReferences([first, second], 'comp-1', makeCompany());
    const secondIssue = issues.find((i) => i.entityRef?.id === 'inv-2');
    expect(secondIssue).toBeDefined();
    await repairIssues([secondIssue!], ctx, false);
    const reloaded = (await invoicesStore.loadByCompany('comp-1')).find((i) => i.id === 'inv-2');
    expect((reloaded?.invoiceNumber || '').length).toBeLessThanOrEqual(16);
    expect(reloaded?.invoiceNumber).toBe('INV-2024-0000-D1');
  });

  it('repair passes leave clean invoices math-verified', async () => {
    const broken = makeInvoice({ lockTotal: true, lockedGrandTotal: '999' });
    await invoicesStore.save(broken, 'comp-1');
    await repairIssues([issueFrom('MATH_LOCK_DRIFT', broken)], emptyCtx(), false);
    const reloaded = (await invoicesStore.loadByCompany('comp-1')).find((i) => i.id === 'inv-1')!;
    expect(verifyInvoiceMath(reloaded, 'comp-1')).toEqual([]);
    const unlocked = getInvoiceTotals({ ...reloaded, lockTotal: false });
    expect(Number(reloaded.lockedGrandTotal)).toBeCloseTo(unlocked.grandTotal, 2);
  });
});

describe('repairIssues autoOnly gating + outcomes', () => {
  it('autoOnly=true skips unsafe repairs but applies safe ones', async () => {
    const lockedBad = makeInvoice({ id: 'inv-1', lockTotal: true, lockedGrandTotal: '250' });
    const shapeBad = makeInvoice({ id: 'inv-2', invoiceNumber: 'INV-002', items: 'oops' as unknown as Invoice['items'] });
    await invoicesStore.saveBatch([lockedBad, shapeBad], 'comp-1');
    const issues = [
      issueFrom('MATH_LOCK_DRIFT', lockedBad),
      issueFrom('SHAPE_INVALID_ITEMS', shapeBad),
    ];
    const summary = await repairIssues(issues, emptyCtx(), true);
    expect(summary.repaired).toBe(1);
    expect(summary.skipped).toBe(1);
    const reloaded = await invoicesStore.loadByCompany('comp-1');
    expect(reloaded.find((i) => i.id === 'inv-2')?.items).toEqual([]);
    expect(reloaded.find((i) => i.id === 'inv-1')?.lockedGrandTotal).toBe('250');
  });

  it('autoOnly=false repairs everything repairable', async () => {
    const lockedBad = makeInvoice({ id: 'inv-1', lockTotal: true, lockedGrandTotal: '250' });
    await invoicesStore.save(lockedBad, 'comp-1');
    const summary = await repairIssues([issueFrom('MATH_LOCK_DRIFT', lockedBad)], emptyCtx(), false);
    expect(summary.repaired).toBe(1);
    expect(summary.dataVersion).toBeGreaterThan(0);
  });

  it('ACK_CRASH clears the pending crash marker', async () => {
    setCrashMarker({ kind: 'uncaught', message: 'boom', crashedAt: 12345 });
    const issue: DiagnosticsIssue = {
      id: 'PENDING_CRASH:12345',
      code: 'PENDING_CRASH',
      severity: 'error',
      category: 'crash',
      title: 'A crash was captured',
      detail: 'd',
      entityRef: { kind: 'session', id: 'crash' },
      detectedAt: Date.now(),
      repairable: true,
    };
    const summary = await repairIssues([issue], emptyCtx(), false);
    expect(summary.repaired).toBe(1);
    expect(getState().lastCrashMarker).toBeNull();
  });

  it('skips non-repairable issues and reports them as skipped', async () => {
    const issue: DiagnosticsIssue = {
      id: 'MATH_LINE_ANOMALY:inv-1:comp-1',
      code: 'MATH_LINE_ANOMALY',
      severity: 'warning',
      category: 'math',
      title: 't',
      detail: 'd',
      detectedAt: Date.now(),
      repairable: false,
    };
    const summary = await repairIssues([issue], emptyCtx(), false);
    expect(summary.repaired).toBe(0);
    expect(summary.skipped).toBe(1);
  });

  it('bumps dataVersion only when persisted data was written', async () => {
    const before = getState().dataVersion;
    const crashIssue: DiagnosticsIssue = {
      id: 'PENDING_CRASH:1',
      code: 'PENDING_CRASH',
      severity: 'error',
      category: 'crash',
      title: 't',
      detail: 'd',
      detectedAt: Date.now(),
      repairable: true,
    };
    await repairIssues([crashIssue], emptyCtx(), false);
    expect(getState().dataVersion).toBe(before);
  });
});
