import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  invoicesStore,
  markDataEncryptionLocked,
  resetDataEncryption,
  installDataEncryptionKey,
  __resetIdbForTests,
} from '@/services/idb';
import {
  diagnosticsEngine,
  __resetEngineForTests,
  __resetStoreForTests,
  __resetCaptureForTests,
  getState,
  setEditorDirtyInvoiceId,
  repairIssues,
  verifyInvoiceShape,
} from '@/engines/diagnostics';
import type { DiagnosticsIssue, ScanContext } from '@/engines/diagnostics/types';
import { makeInvoice, makeCompany } from './fixtures';
import type { Invoice } from '@/types';

class CaptureBroadcastChannel {
  static posts: Array<{ name: string; data: unknown }> = [];
  name: string;
  constructor(name: string) { this.name = name; }
  postMessage(data: unknown) { CaptureBroadcastChannel.posts.push({ name: this.name, data }); }
  close() {  }
}

function makeAesKey(): Promise<CryptoKey> {
  return crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

function brokenTxInvoice(): Invoice {
  return makeInvoice({ transactionType: 'garbage' as unknown as Invoice['transactionType'] });
}

function txIssue(inv: Invoice, companyId = 'comp-1'): DiagnosticsIssue {
  const pool = verifyInvoiceShape(inv, companyId);
  const found = pool.find((i) => i.code === 'SHAPE_INVALID_TX_TYPE');
  if (!found) throw new Error('fixture did not produce SHAPE_INVALID_TX_TYPE');
  return found;
}

function ctxWith(inv: Invoice, companyId = 'comp-1'): ScanContext {
  return {
    companies: { [companyId]: makeCompany() },
    invoicesByCompany: { [companyId]: [inv] },
    auditLog: [],
    fyArchives: [],
    stats: { companies: 1, invoices: 1, parties: 0, checksRun: 0 },
  };
}

beforeEach(async () => {
  CaptureBroadcastChannel.posts = [];
  vi.stubGlobal('BroadcastChannel', CaptureBroadcastChannel);
  __resetEngineForTests();
  __resetStoreForTests();
  __resetCaptureForTests();
  resetDataEncryption();
  setEditorDirtyInvoiceId(null);
  await invoicesStore.deleteByCompany('comp-1').catch(() => {  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  resetDataEncryption();
  setEditorDirtyInvoiceId(null);
  __resetIdbForTests();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('engine gate — no scan or repair while locked (item 1.3)', () => {
  it('runScan skips while locked: no report is written, the skip is logged', async () => {
    markDataEncryptionLocked();
    const report = await diagnosticsEngine.runScan('manual');
    expect(getState().report).toBeNull();
    expect(report.stats.checksRun).toBe(0);
    expect(getState().events.some((e) => e.code === 'SCAN_SKIPPED_LOCKED')).toBe(true);
  });

  it('runScan runs the real scan once a session key is installed (unlock path)', async () => {
    const key = await makeAesKey();
    markDataEncryptionLocked();
    installDataEncryptionKey(key);
    const report = await diagnosticsEngine.runScan('manual');
    expect(report.stats.checksRun).toBeGreaterThan(0);
    expect(getState().events.some((e) => e.code === 'SCAN_SKIPPED_LOCKED')).toBe(false);
  });
});

describe('repair hard guard — locked / envelope records (item 1.3)', () => {
  it('repairIssues while locked fails the repair and writes NOTHING', async () => {
    const inv = brokenTxInvoice();
    await invoicesStore.save(inv, 'comp-1');
    markDataEncryptionLocked();

    const summary = await repairIssues([txIssue(inv)], ctxWith(inv), true);
    expect(summary.repaired).toBe(0);
    expect(summary.failed).toBe(1);
    expect(summary.outcomes[0].message).toContain('no longer exists');
    expect(CaptureBroadcastChannel.posts).toHaveLength(0);
  });

  it('an ENVELOPE record while locked is never repaired (guard rejects it)', async () => {
    const key = await makeAesKey();
    installDataEncryptionKey(key);
    const inv = brokenTxInvoice();
    await invoicesStore.save(inv, 'comp-1');
    resetDataEncryption();
    markDataEncryptionLocked();

    const summary = await repairIssues([txIssue(inv)], ctxWith(inv), true);
    expect(summary.repaired).toBe(0);
    expect(summary.failed).toBe(1);
    expect(CaptureBroadcastChannel.posts).toHaveLength(0);
  });
});

describe('auto-repair publishes repaired invoices on smartbill_sync (item 1.3)', () => {
  it('auto pass: repaired invoice is broadcast as INVOICE_UPDATE with _rev bumped', async () => {
    const inv = brokenTxInvoice();
    (inv as Invoice & { _rev?: number })._rev = 7;
    await invoicesStore.save(inv, 'comp-1');

    const summary = await repairIssues([txIssue(inv)], ctxWith(inv), true);
    expect(summary.repaired).toBe(1);

    expect(CaptureBroadcastChannel.posts).toHaveLength(1);
    const post = CaptureBroadcastChannel.posts[0];
    expect(post.name).toBe('smartbill_sync');
    const data = post.data as { __schema: number; type: string; companyId: string; invoice: Invoice & { _rev?: number } };
    expect(data.__schema).toBe(1);
    expect(data.type).toBe('INVOICE_UPDATE');
    expect(data.companyId).toBe('comp-1');
    expect(data.invoice.transactionType).toBe('sale');
    expect(data.invoice._rev).toBe(8);
    const stored = await invoicesStore.loadByCompany('comp-1');
    expect(stored[0].transactionType).toBe('sale');
  });

  it('manual pass (panel Repair All) does NOT broadcast — only the auto pass does', async () => {
    const inv = brokenTxInvoice();
    await invoicesStore.save(inv, 'comp-1');

    const summary = await repairIssues([txIssue(inv)], ctxWith(inv), false);
    expect(summary.repaired).toBe(1);
    expect(CaptureBroadcastChannel.posts).toHaveLength(0);
  });
});

describe('auto-repair skips the invoice open+dirty in the editor (item 1.3)', () => {
  it('the dirty invoice is skipped; other invoices are still repaired', async () => {
    const dirtyInv = brokenTxInvoice();
    const otherInv = makeInvoice({ id: 'inv-2', invoiceNumber: 'INV-002', transactionType: 'garbage' as unknown as Invoice['transactionType'] });
    await invoicesStore.save(dirtyInv, 'comp-1');
    await invoicesStore.save(otherInv, 'comp-1');

    setEditorDirtyInvoiceId('inv-1'); 

    const ctx = ctxWith(dirtyInv);
    ctx.invoicesByCompany['comp-1'] = [dirtyInv, otherInv];
    const issues = [txIssue(dirtyInv), txIssue(otherInv, 'comp-1')];
    const summary = await repairIssues(issues, ctx, true);

    expect(summary.skipped).toBe(1);
    expect(summary.repaired).toBe(1);
    expect(CaptureBroadcastChannel.posts).toHaveLength(1);
    const stored = await invoicesStore.loadByCompany('comp-1');
    const stillBroken = stored.find((i) => i.id === 'inv-1');
    const fixed = stored.find((i) => i.id === 'inv-2');
    expect((stillBroken as { transactionType?: string }).transactionType).toBe('garbage');
    expect((fixed as { transactionType?: string }).transactionType).toBe('sale');
    expect(getState().events.some((e) => e.code === 'REPAIR_DEFERRED_SHAPE_INVALID_TX_TYPE')).toBe(true);
  });
});
