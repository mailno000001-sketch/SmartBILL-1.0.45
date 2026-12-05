import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { idb, invoicesStore } from '@/services/idb';
import {
  diagnosticsEngine,
  __resetEngineForTests,
  __resetCaptureForTests,
  getState,
  DIAG_STATE_KEY,
} from '@/engines/diagnostics';
import { makeInvoice, makeCompany } from './fixtures';
import type { Invoice, Company } from '@/types';

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

async function seed(companies: Record<string, Partial<Company>>, invoicesByCompany: Array<[string, Invoice[]]>): Promise<void> {
  await idb.set('smartbill_companies', companies);
  for (const [companyId, invoices] of invoicesByCompany) {
    await invoicesStore.deleteByCompany(companyId).catch(() => {  });
    await invoicesStore.saveBatch(invoices, companyId);
  }
}

beforeEach(async () => {
  __resetEngineForTests();
  __resetCaptureForTests();
  localStorage.clear();
  await idb.set('smartbill_companies', {});
  await idb.set('smartbill_audit_log', []);
  await idb.set('smartbill_fy_archive_index', []);
  await invoicesStore.deleteByCompany('comp-1').catch(() => {  });
});

describe('diagnosticsEngine.runScan', () => {
  it('produces a perfect report on clean data', async () => {
    await seed(
      { 'comp-1': makeCompany() },
      [['comp-1', [makeInvoice()]]],
    );
    const report = await diagnosticsEngine.runScan('manual');
    expect(report.score).toBe(100);
    expect(report.status).toBe('excellent');
    expect(report.issues).toEqual([]);
    expect(report.stats).toMatchObject({ companies: 1, invoices: 1 });
    expect(report.durationMs).toBeGreaterThanOrEqual(0);
  });

  it('detects a corrupted invoice end-to-end and scores it', async () => {
    await seed(
      { 'comp-1': makeCompany() },
      [['comp-1', [makeInvoice({ lockTotal: true, lockedGrandTotal: '250' })]]],
    );
    const report = await diagnosticsEngine.runScan('manual');
    expect(report.issues).toHaveLength(1);
    expect(report.issues[0].code).toBe('MATH_LOCK_DRIFT');
    expect(report.score).toBe(92); 
    expect(report.status).toBe('good');
    expect(getState().report?.score).toBe(92);
    expect(getState().events.some((e) => e.code === 'SCAN_MANUAL')).toBe(true);
  });

  it('deduplicates issues that appear via both the split store and legacy ledger', async () => {
    const invoice = makeInvoice({ amountPaid: -10 });
    const company = makeCompany({ ledger: [invoice] });
    await idb.set('smartbill_companies', { 'comp-1': company });
    await invoicesStore.save(invoice, 'comp-1');
    const report = await diagnosticsEngine.runScan('manual');
    const negativePaid = report.issues.filter((i) => i.code === 'MATH_NEGATIVE_PAID');
    expect(negativePaid).toHaveLength(1);
  });

  it('includes the pending crash as an issue', async () => {
    diagnosticsEngine.captureError('uncaught', 'Boom at boot');
    await seed({ 'comp-1': makeCompany() }, [['comp-1', [makeInvoice()]]]);
    const report = await diagnosticsEngine.runScan('manual');
    expect(report.issues.some((i) => i.code === 'PENDING_CRASH' && i.severity === 'error')).toBe(true);
    expect(report.score).toBe(92);
  });

  it('serializes overlapping scans (no double-report)', async () => {
    await seed({ 'comp-1': makeCompany() }, [['comp-1', [makeInvoice()]]]);
    const [a, b] = await Promise.all([
      diagnosticsEngine.runScan('manual'),
      diagnosticsEngine.runScan('startup'),
    ]);
    expect(a).toBe(b);
  });

  it('notifies subscribers when the report lands', async () => {
    const listener = vi.fn();
    const unsubscribe = diagnosticsEngine.subscribe(listener);
    try {
      await seed({ 'comp-1': makeCompany() }, [['comp-1', [makeInvoice()]]]);
      await diagnosticsEngine.runScan('manual');
      expect(listener).toHaveBeenCalled();
    } finally {
      unsubscribe();
    }
  });

  it('survives a broken companies blob (corrupt value, not an object)', async () => {
    await idb.set('smartbill_companies', 'corrupt-string' as unknown as Record<string, Partial<Company>>);
    const report = await diagnosticsEngine.runScan('manual');
    expect(report.stats.companies).toBe(0);
    expect(report.issues).toEqual([]);
  });
});

describe('diagnosticsEngine.repairAll', () => {
  it('repairs persisted invoices end-to-end and bumps dataVersion', async () => {
    const broken = makeInvoice({ dueDate: '2024-12-01', amountPaid: -20 });
    await seed({ 'comp-1': makeCompany() }, [['comp-1', [broken]]]);
    const report = await diagnosticsEngine.runScan('manual');
    expect(report.issues.length).toBeGreaterThanOrEqual(2);
    const before = getState().dataVersion;
    const summary = await diagnosticsEngine.repairAll();
    expect(summary.repaired).toBeGreaterThanOrEqual(2);
    expect(getState().dataVersion).toBeGreaterThan(before);
    const reloaded = (await invoicesStore.loadByCompany('comp-1')).find((i) => i.id === 'inv-1');
    expect(reloaded?.dueDate).toBe('2025-01-01');   
    expect(reloaded?.amountPaid).toBe(0);           
    const after = await diagnosticsEngine.runScan('manual');
    expect(after.issues).toEqual([]);
    expect(after.score).toBe(100);
  });

  it('returns an empty summary when nothing is repairable', async () => {
    await seed({ 'comp-1': makeCompany() }, [['comp-1', [makeInvoice()]]]);
    await diagnosticsEngine.runScan('manual');
    const summary = await diagnosticsEngine.repairAll();
    expect(summary.repaired).toBe(0);
    expect(summary.skipped).toBe(0);
  });
});

describe('diagnosticsEngine settings', () => {
  it('persists setting updates in memory + IDB state', async () => {
    diagnosticsEngine.updateSettings({ autoRepair: false, scanIntervalMinutes: 30 });
    expect(diagnosticsEngine.getSettings()).toMatchObject({ autoRepair: false, scanIntervalMinutes: 30 });
    await new Promise((r) => setTimeout(r, 250));
    const persisted = await idb.get<{ settings?: { autoRepair: boolean; scanIntervalMinutes: number } }>(DIAG_STATE_KEY);
    expect(persisted?.settings?.autoRepair).toBe(false);
    expect(persisted?.settings?.scanIntervalMinutes).toBe(30);
  });

  it('AUDIT FIX (F4): updateSettings clamps scanIntervalMinutes to > 0 (no setInterval(...,0) spin loop)', async () => {
    for (const bad of [0, -5, NaN, 'x' as unknown as number]) {
      diagnosticsEngine.updateSettings({ scanIntervalMinutes: bad });
      expect(diagnosticsEngine.getSettings().scanIntervalMinutes).toBe(15);
    }
    diagnosticsEngine.updateSettings({ scanIntervalMinutes: 45 });
    expect(diagnosticsEngine.getSettings().scanIntervalMinutes).toBe(45);
  });

  it('clearEvents empties the event log', async () => {
    await diagnosticsEngine.runScan('manual');
    expect(getState().events.length).toBeGreaterThan(0);
    diagnosticsEngine.clearEvents();
    expect(getState().events).toEqual([]);
  });
});

describe('repairOne', () => {
  it('repairs exactly the targeted issue', async () => {
    const broken = makeInvoice({ dueDate: '2024-12-01', amountPaid: -20 });
    await seed({ 'comp-1': makeCompany() }, [['comp-1', [broken]]]);
    const report = await diagnosticsEngine.runScan('manual');
    const target = report.issues.find((i) => i.code === 'MATH_NEGATIVE_PAID')!;
    const summary = await diagnosticsEngine.repairOne(target.id);
    expect(summary.repaired).toBe(1);
    const reloaded = (await invoicesStore.loadByCompany('comp-1')).find((i) => i.id === 'inv-1');
    expect(reloaded?.amountPaid).toBe(0);
    expect(reloaded?.dueDate).toBe('2024-12-01'); 
  });

  it('returns an empty summary for an unknown issue id', async () => {
    const summary = await diagnosticsEngine.repairOne('no-such-issue');
    expect(summary).toMatchObject({ repaired: 0, failed: 0, skipped: 0 });
  });
});
