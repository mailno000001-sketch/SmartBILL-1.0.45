import { describe, it, expect } from 'vitest';
import { isSyncTrackedKey, mergeKvForSync, mergeAuditLogForSync } from '@/services/syncCore';
import { computeAuditEntryHash, AUDIT_GENESIS_PREV_HASH, verifyAuditChain, type AuditChainEntry } from '@/utils/scan-audit';
import type { AuditLogEntry } from '@/types';

describe('sync coverage — new tracked prefixes (v1.0.42 item 1.5)', () => {
  it('tracks the ITC worksheet keys', () => {
    expect(isSyncTrackedKey('smartbill_itc_rule42_c1')).toBe(true);
    expect(isSyncTrackedKey('smartbill_itc_blocked_c1')).toBe(true);
    expect(isSyncTrackedKey('smartbill_itc_rule43_c1')).toBe(true);
    expect(isSyncTrackedKey('smartbill_itc_opening_c1_25-26')).toBe(true);
  });

  it('tracks advance receipts, FY archive contents, IRN and e-way keys', () => {
    expect(isSyncTrackedKey('smartbill_advance_receipts_c1')).toBe(true);
    expect(isSyncTrackedKey('smartbill_fy_archive_25-26_company_c1')).toBe(true);
    expect(isSyncTrackedKey('smartbill_fy_archive_25-26_expenses')).toBe(true);
    expect(isSyncTrackedKey('smartbill_irn_overrides_c1')).toBe(true);
    expect(isSyncTrackedKey('smartbill_irn_cancellations_c1')).toBe(true);
    expect(isSyncTrackedKey('smartbill_eway_overrides_c1')).toBe(true);
    expect(isSyncTrackedKey('smartbill_eway_extensions_c1')).toBe(true);
  });

  it('still leaves the reminder webhook device-local', () => {
    expect(isSyncTrackedKey('smartbill_reminder_webhook')).toBe(false);
  });

  it('Record-shaped values (IRN / e-way overrides) shallow-merge without dropping entries', () => {
    const local = { smartbill_irn_overrides_c1: { inv1: { irn: 'a'.repeat(64), ackNo: '112010014464044', ackDate: '2026-01-01' } } };
    const remote = { smartbill_irn_overrides_c1: { inv2: { irn: 'b'.repeat(64), ackNo: '112010014464045', ackDate: '2026-01-02' } } };
    const merged = mergeKvForSync(local, remote) as { smartbill_irn_overrides_c1: Record<string, unknown> };
    expect(merged.smartbill_irn_overrides_c1.inv1).toBeDefined();
    expect(merged.smartbill_irn_overrides_c1.inv2).toBeDefined();
    const conflict = mergeKvForSync(
      { smartbill_eway_overrides_c1: { inv1: { local: true } } },
      { smartbill_eway_overrides_c1: { inv1: { remote: true } } },
    ) as { smartbill_eway_overrides_c1: Record<string, unknown> };
    expect((conflict.smartbill_eway_overrides_c1.inv1 as Record<string, unknown>).local).toBe(true);
  });
});

describe('sync coverage — RCM self-invoice counter (v1.0.42 item 1.5)', () => {
  it('merges as max(local, remote)', () => {
    expect(mergeKvForSync(
      { smartbill_rcm_si_counter_c1: 5 },
      { smartbill_rcm_si_counter_c1: 9 },
    )).toEqual({ smartbill_rcm_si_counter_c1: 9 });
    expect(mergeKvForSync(
      { smartbill_rcm_si_counter_c1: 12 },
      { smartbill_rcm_si_counter_c1: 7 },
    )).toEqual({ smartbill_rcm_si_counter_c1: 12 });
  });

  it('takes the remote counter when local lacks one, and vice versa', () => {
    expect(mergeKvForSync({}, { smartbill_rcm_si_counter_c1: 4 })).toEqual({ smartbill_rcm_si_counter_c1: 4 });
    expect(mergeKvForSync({ smartbill_rcm_si_counter_c1: 4 }, {})).toEqual({ smartbill_rcm_si_counter_c1: 4 });
  });

  it('after a merge the counter is raised to at least the highest sequence in the merged self-invoices', () => {
    const local = {
      smartbill_rcm_si_counter_c1: 3,
      smartbill_rcm_self_invoices_c1: [
        { id: 'si1', selfInvoiceNumber: 'SI-PO1001-003' },
      ],
    };
    const remote = {
      smartbill_rcm_si_counter_c1: 2,
      smartbill_rcm_self_invoices_c1: [
        { id: 'si2', selfInvoiceNumber: 'SI-PO2002-009' },
        { id: 'si3', selfInvoiceNumber: 'SI-PO2002-010' },
      ],
    };
    const merged = mergeKvForSync(local, remote) as {
      smartbill_rcm_si_counter_c1: number;
      smartbill_rcm_self_invoices_c1: Array<{ id: string; selfInvoiceNumber: string }>;
    };
    expect(merged.smartbill_rcm_si_counter_c1).toBe(10);
    expect(merged.smartbill_rcm_self_invoices_c1.map((si) => si.id).sort()).toEqual(['si1', 'si2', 'si3']);
  });

  it('a counter lower than the max sequence but with no self-invoice array is untouched', () => {
    expect(mergeKvForSync(
      { smartbill_rcm_si_counter_c1: 3 },
      { smartbill_rcm_si_counter_c1: 4 },
    )).toEqual({ smartbill_rcm_si_counter_c1: 4 });
  });
});

async function buildChain(entries: Array<Partial<AuditLogEntry>>): Promise<AuditChainEntry[]> {
  const out: AuditChainEntry[] = [];
  let prev = AUDIT_GENESIS_PREV_HASH;
  for (const e of entries) {
    const entry: AuditChainEntry = {
      id: e.id || `e-${out.length + 1}`,
      timestamp: e.timestamp ?? (out.length + 1) * 1000,
      action: e.action || 'SAVE',
      entity: e.entity || 'Invoice',
      entityId: e.entityId || 'inv-1',
      entityName: e.entityName || 'Invoice',
      details: e.details || '',
      user: 'Owner',
      prevHash: prev,
    };
    entry.hash = await computeAuditEntryHash(prev, entry);
    prev = entry.hash;
    out.push(entry);
  }
  return out;
}

describe('sync coverage — audit-log chain-safe merge (v1.0.42 item 1.5)', () => {
  it('keeps ALL entries (shared + local-only + remote-only) and passes full verification', async () => {
    const shared = await buildChain([
      { id: 'e1', details: 'first' },
      { id: 'e2', details: 'second' },
    ]);
    const local = await buildChain([
      { id: 'e1', details: 'first' },
      { id: 'e2', details: 'second' },
      { id: 'e3', details: 'local-only' },
    ]);
    const remote = await buildChain([
      { id: 'e1', details: 'first' },
      { id: 'e2', details: 'second' },
      { id: 'e4', details: 'remote-only 1' },
      { id: 'e5', details: 'remote-only 2' },
    ]);
    void shared;

    const merged = await mergeAuditLogForSync(local, remote);
    const ids = merged.map((e) => e.id);
    expect(ids).toContain('e1');
    expect(ids).toContain('e2');
    expect(ids).toContain('e3');
    expect(ids).toContain('e4');
    expect(ids).toContain('e5');
    const markerIdx = merged.findIndex((e) => e.action === 'SYNC_MERGE');
    expect(markerIdx).toBe(3);
    expect(merged[markerIdx].details).toContain('2 audit');
    expect(merged[markerIdx + 1].id).toBe('e4');
    expect(merged[markerIdx + 2].id).toBe('e5');
    const verdict = await verifyAuditChain(merged as AuditChainEntry[]);
    expect(verdict.status).toBe('verified');
  });

  it('preserves each appended entry\'s ORIGINAL hash/prevHash in extra fields', async () => {
    const local = await buildChain([{ id: 'l1', details: 'local' }]);
    const remote = await buildChain([{ id: 'r1', details: 'remote', timestamp: 500 }]);
    const originalR1 = remote[0];
    const merged = await mergeAuditLogForSync(local, remote);
    const appended = merged.find((e) => e.id === 'r1') as AuditChainEntry;
    expect(appended.originalHash).toBe(originalR1.hash);
    expect(appended.originalPrevHash).toBe(originalR1.prevHash);
    expect(appended.prevHash).not.toBe(originalR1.prevHash);
  });

  it('is idempotent: re-merging the same remote log changes nothing', async () => {
    const local = await buildChain([{ id: 'l1', details: 'local' }]);
    const remote = await buildChain([{ id: 'r1', details: 'remote', timestamp: 500 }]);
    const first = await mergeAuditLogForSync(local, remote);
    const second = await mergeAuditLogForSync(first, remote);
    expect(second).toEqual(first);
  });

  it('an empty or fully-known remote log returns the local log unchanged', async () => {
    const local = await buildChain([{ id: 'l1' }]);
    expect(await mergeAuditLogForSync(local, [])).toEqual(local);
    expect(await mergeAuditLogForSync(local, null)).toEqual(local);
    expect(await mergeAuditLogForSync(local, local)).toEqual(local);
  });

  it('merging into an EMPTY local log starts the chain at genesis (verified)', async () => {
    const remote = await buildChain([{ id: 'r1' }, { id: 'r2' }]);
    const merged = await mergeAuditLogForSync([], remote);
    expect(merged).toHaveLength(3);
    const verdict = await verifyAuditChain(merged as AuditChainEntry[]);
    expect(verdict.status).toBe('verified');
  });

  it('legacy (unhashed) local entries do not break the merge', async () => {
    const local: AuditChainEntry[] = [
      { id: 'legacy1', timestamp: 1, action: 'SAVE', entity: 'Invoice', entityId: 'i', entityName: 'i', details: 'old', user: 'Owner' },
    ];
    const remote = await buildChain([{ id: 'r1', timestamp: 900 }]);
    const merged = await mergeAuditLogForSync(local, remote);
    expect(merged.map((e) => e.id)).toContain('legacy1');
    expect(merged.map((e) => e.id)).toContain('r1');
    const verdict = await verifyAuditChain(merged as AuditChainEntry[]);
    expect(verdict.status).not.toBe('broken');
  });
});
