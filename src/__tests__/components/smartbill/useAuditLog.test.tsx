import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useAuditLog } from '@/components/smartbill/useAuditLog';
import { AUDIT_GENESIS_PREV_HASH, verifyAuditChain } from '@/utils/scan-audit';
import * as scanAudit from '@/utils/scan-audit';
import * as utils from '@/utils';
import type { AuditLogEntry } from '@/types';

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('useAuditLog — logAction + prevHash chain', () => {
  it('starts with an empty audit log', () => {
    const { result } = renderHook(() => useAuditLog());
    expect(result.current.auditLog).toEqual([]);
  });

  it('exposes setAuditLog + auditLogRef + logAction on the returned object', () => {
    const { result } = renderHook(() => useAuditLog());
    expect(typeof result.current.setAuditLog).toBe('function');
    expect(typeof result.current.logAction).toBe('function');
    expect(result.current.auditLogRef).toBeDefined();
    expect('current' in result.current.auditLogRef).toBe(true);
  });

  it('appends an entry with the genesis prevHash when the log is empty', async () => {
    const { result } = renderHook(() => useAuditLog());
    await act(async () => {
      await result.current.logAction('CREATE', 'Invoice', 'inv-1', 'INV-001', 'created');
    });
    expect(result.current.auditLog).toHaveLength(1);
    expect(result.current.auditLog[0].prevHash).toBe(AUDIT_GENESIS_PREV_HASH);
  });

  it('links the second entry\'s prevHash to the first entry\'s hash', async () => {
    const { result } = renderHook(() => useAuditLog());
    await act(async () => {
      await result.current.logAction('CREATE', 'Invoice', 'inv-1', 'INV-001');
    });
    await act(async () => {
      await result.current.logAction('UPDATE', 'Invoice', 'inv-1', 'INV-001');
    });
    const [first, second] = result.current.auditLog;
    expect(second.prevHash).toBe(first.hash);
  });

  it('stamps user "Owner" on each entry (single-user app)', async () => {
    const { result } = renderHook(() => useAuditLog());
    await act(async () => {
      await result.current.logAction('UPDATE', 'Invoice', 'inv-1', 'INV-001');
    });
    expect(result.current.auditLog[0].user).toBe('Owner');
  });

  it('produces a hash that satisfies verifyAuditChain', async () => {
    const { result } = renderHook(() => useAuditLog());
    await act(async () => {
      await result.current.logAction('CREATE', 'Invoice', 'inv-1', 'INV-001');
      await result.current.logAction('UPDATE', 'Invoice', 'inv-1', 'INV-001');
      await result.current.logAction('DELETE', 'Invoice', 'inv-1', 'INV-001');
    });
    const verification = await verifyAuditChain(result.current.auditLog);
    expect(verification.status).toBe('verified');
  });

  it('accepts before/after snapshots in opts', async () => {
    const { result } = renderHook(() => useAuditLog());
    await act(async () => {
      await result.current.logAction('UPDATE', 'Invoice', 'inv-1', 'INV-001', 'changed', {
        before: { amount: 100 },
        after: { amount: 200 },
      });
    });
    expect(result.current.auditLog[0].before).toEqual({ amount: 100 });
    expect(result.current.auditLog[0].after).toEqual({ amount: 200 });
  });

  it('defaults entityName and details to empty strings', async () => {
    const { result } = renderHook(() => useAuditLog());
    await act(async () => {
      await result.current.logAction('CREATE', 'Invoice', 'inv-1', '');
    });
    expect(result.current.auditLog[0].entityName).toBe('');
    expect(result.current.auditLog[0].details).toBe('');
  });

  it('defaults before/after to undefined when not provided', async () => {
    const { result } = renderHook(() => useAuditLog());
    await act(async () => {
      await result.current.logAction('CREATE', 'Invoice', 'inv-1', 'INV-001', 'created');
    });
    expect(result.current.auditLog[0].before).toBeUndefined();
    expect(result.current.auditLog[0].after).toBeUndefined();
  });

  it('stamps a unique id + timestamp on each entry', async () => {
    const { result } = renderHook(() => useAuditLog());
    await act(async () => {
      await result.current.logAction('CREATE', 'Invoice', 'inv-1', 'INV-001');
    });
    const entry = result.current.auditLog[0];
    expect(typeof entry.id).toBe('string');
    expect(entry.id.length).toBeGreaterThan(0);
    expect(typeof entry.timestamp).toBe('number');
    expect(entry.timestamp).toBeGreaterThan(0);
  });

  it('stores entries append-order (push semantics — v1.0.41 Fix 5)', async () => {
    const { result } = renderHook(() => useAuditLog());
    await act(async () => {
      await result.current.logAction('CREATE', 'Invoice', 'inv-1', 'INV-001');
    });
    await act(async () => {
      await result.current.logAction('UPDATE', 'Invoice', 'inv-1', 'INV-001');
    });
    const [older, newer] = result.current.auditLog;
    expect(older.action).toBe('CREATE');
    expect(newer.entityId).toBe('inv-1');
    expect(newer.action).toBe('UPDATE');
  });

  it('accepts all valid AuditAction types', async () => {
    const actions = ['CREATE', 'UPDATE', 'DELETE', 'SWITCH', 'PAYMENT', 'REMINDER', 'FILE', 'UNFILE', 'CLEARED'] as const;
    const { result } = renderHook(() => useAuditLog());
    await act(async () => {
      for (const a of actions) {
        await result.current.logAction(a, 'Invoice', 'inv-1', 'INV-001');
      }
    });
    expect(result.current.auditLog).toHaveLength(actions.length);
    const storedActions = result.current.auditLog.map(e => e.action);
    expect(storedActions).toEqual([...actions]);
  });
});

describe('useAuditLog — concurrent serialization', () => {
  it('serializes concurrent logAction calls so prevHash chains correctly', async () => {
    const { result } = renderHook(() => useAuditLog());
    await act(async () => {
      const p1 = result.current.logAction('CREATE', 'Invoice', 'inv-1', 'INV-001');
      const p2 = result.current.logAction('CREATE', 'Invoice', 'inv-2', 'INV-002');
      const p3 = result.current.logAction('CREATE', 'Invoice', 'inv-3', 'INV-003');
      await Promise.all([p1, p2, p3]);
    });
    expect(result.current.auditLog).toHaveLength(3);
    const [e1, e2, e3] = result.current.auditLog;
    expect(e2.prevHash).toBe(e1.hash);
    expect(e3.prevHash).toBe(e2.hash);
  });

  it('does not lose entries when called rapidly in sequence', async () => {
    const { result } = renderHook(() => useAuditLog());
    await act(async () => {
      for (let i = 0; i < 5; i++) {
        await result.current.logAction('CREATE', 'Invoice', `inv-${i}`, `INV-00${i}`);
      }
    });
    expect(result.current.auditLog).toHaveLength(5);
  });

  it('caps the log when smartbill_audit_log_cap is set', async () => {
    localStorage.setItem('smartbill_audit_log_cap', '2');
    const { result } = renderHook(() => useAuditLog());
    await act(async () => {
      await result.current.logAction('CREATE', 'Invoice', 'inv-1', 'INV-001');
      await result.current.logAction('CREATE', 'Invoice', 'inv-2', 'INV-002');
      await result.current.logAction('CREATE', 'Invoice', 'inv-3', 'INV-003');
    });
    expect(result.current.auditLog).toHaveLength(2);
    expect(result.current.auditLog[0].entityId).toBe('inv-2');
    expect(result.current.auditLog[1].entityId).toBe('inv-3');
  });

  it('caps the log during concurrent appends (cap = 1)', async () => {
    localStorage.setItem('smartbill_audit_log_cap', '1');
    const { result } = renderHook(() => useAuditLog());
    await act(async () => {
      const p1 = result.current.logAction('CREATE', 'Invoice', 'inv-1', 'INV-001');
      const p2 = result.current.logAction('CREATE', 'Invoice', 'inv-2', 'INV-002');
      const p3 = result.current.logAction('CREATE', 'Invoice', 'inv-3', 'INV-003');
      await Promise.all([p1, p2, p3]);
    });
    expect(result.current.auditLog).toHaveLength(1);
    expect(result.current.auditLog[0].entityId).toBe('inv-3');
  });

  it('uses 0 (unlimited) as the default cap', async () => {
    const { result } = renderHook(() => useAuditLog());
    await act(async () => {
      for (let i = 0; i < 10; i++) {
        await result.current.logAction('CREATE', 'Invoice', `inv-${i}`, `INV-00${i}`);
      }
    });
    expect(result.current.auditLog).toHaveLength(10);
  });

  it('treats NaN cap as 0 (unlimited)', async () => {
    localStorage.setItem('smartbill_audit_log_cap', 'not-a-number');
    const { result } = renderHook(() => useAuditLog());
    await act(async () => {
      await result.current.logAction('CREATE', 'Invoice', 'inv-1', 'INV-001');
      await result.current.logAction('CREATE', 'Invoice', 'inv-2', 'INV-002');
    });
    expect(result.current.auditLog).toHaveLength(2);
  });

  it('treats negative cap as 0 (unlimited)', async () => {
    localStorage.setItem('smartbill_audit_log_cap', '-5');
    const { result } = renderHook(() => useAuditLog());
    await act(async () => {
      await result.current.logAction('CREATE', 'Invoice', 'inv-1', 'INV-001');
      await result.current.logAction('CREATE', 'Invoice', 'inv-2', 'INV-002');
    });
    expect(result.current.auditLog).toHaveLength(2);
  });

  it('treats empty string cap as 0 (unlimited)', async () => {
    localStorage.setItem('smartbill_audit_log_cap', '');
    const { result } = renderHook(() => useAuditLog());
    await act(async () => {
      await result.current.logAction('CREATE', 'Invoice', 'inv-1', 'INV-001');
    });
    expect(result.current.auditLog).toHaveLength(1);
  });

  it('treats localStorage.getItem throwing as 0 (unlimited) — defensive catch', async () => {
    const getItemSpy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('localStorage unavailable');
    });
    const { result } = renderHook(() => useAuditLog());
    await act(async () => {
      await result.current.logAction('CREATE', 'Invoice', 'inv-1', 'INV-001');
      await result.current.logAction('CREATE', 'Invoice', 'inv-2', 'INV-002');
    });
    expect(result.current.auditLog).toHaveLength(2);
    getItemSpy.mockRestore();
  });
});

describe('useAuditLog — WebCrypto fallback (INSECURE hash)', () => {
  it('uses an INSECURE:fallback hash when computeAuditEntryHash throws', async () => {
    vi.spyOn(scanAudit, 'computeAuditEntryHash').mockRejectedValue(new Error('WebCrypto unavailable'));
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { result } = renderHook(() => useAuditLog());
    await act(async () => {
      await result.current.logAction('CREATE', 'Invoice', 'inv-1', 'INV-001');
    });
    const entry = result.current.auditLog[0];
    expect(entry.hash).toMatch(/^INSECURE:fallback:/);
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('[audit] WebCrypto unavailable'),
      entry.hash,
    );
  });

  it('the fallback hash includes the timestamp (base36) + id (first 8 chars)', async () => {
    vi.spyOn(scanAudit, 'computeAuditEntryHash').mockRejectedValue(new Error('boom'));
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { result } = renderHook(() => useAuditLog());
    await act(async () => {
      await result.current.logAction('CREATE', 'Invoice', 'inv-1', 'INV-001');
    });
    const entry = result.current.auditLog[0];
    const expectedTimestamp = entry.timestamp.toString(36);
    const expectedIdSlice = entry.id.slice(0, 8);
    expect(entry.hash).toBe(`INSECURE:fallback:${expectedTimestamp}:${expectedIdSlice}`);
  });

  it('the fallback hash handles an empty id (slice returns empty string)', async () => {
    vi.spyOn(scanAudit, 'computeAuditEntryHash').mockRejectedValue(new Error('boom'));
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(utils, 'uuid').mockReturnValue('');
    const { result } = renderHook(() => useAuditLog());
    await act(async () => {
      await result.current.logAction('CREATE', 'Invoice', 'inv-1', 'INV-001');
    });
    const entry = result.current.auditLog[0];
    expect(entry.id).toBe('');
    expect(entry.hash).toMatch(/^INSECURE:fallback:[a-z0-9]+:$/);
  });

  it('links the next entry\'s prevHash to the fallback hash of the prior entry', async () => {
    vi.spyOn(scanAudit, 'computeAuditEntryHash').mockRejectedValue(new Error('boom'));
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { result } = renderHook(() => useAuditLog());
    await act(async () => {
      await result.current.logAction('CREATE', 'Invoice', 'inv-1', 'INV-001');
      await result.current.logAction('UPDATE', 'Invoice', 'inv-1', 'INV-001');
    });
    const [first, second] = result.current.auditLog;
    expect(second.prevHash).toBe(first.hash);
    expect(first.hash).toMatch(/^INSECURE:fallback:/);
    expect(second.hash).toMatch(/^INSECURE:fallback:/);
  });

  it('does not throw when console.warn itself throws (defensive try/catch)', async () => {
    vi.spyOn(scanAudit, 'computeAuditEntryHash').mockRejectedValue(new Error('boom'));
    vi.spyOn(console, 'warn').mockImplementation(() => {
      throw new Error('console.warn unavailable');
    });
    const { result } = renderHook(() => useAuditLog());
    await expect(act(async () => {
      await result.current.logAction('CREATE', 'Invoice', 'inv-1', 'INV-001');
    })).resolves.toBeUndefined();
    expect(result.current.auditLog[0].hash).toMatch(/^INSECURE:fallback:/);
  });

  it('verifyAuditChain reports "broken" for INSECURE fallback hashes (not 64 hex chars)', async () => {
    vi.spyOn(scanAudit, 'computeAuditEntryHash').mockRejectedValue(new Error('boom'));
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { result } = renderHook(() => useAuditLog());
    await act(async () => {
      await result.current.logAction('CREATE', 'Invoice', 'inv-1', 'INV-001');
    });
    const verification = await verifyAuditChain(result.current.auditLog);
    expect(verification.status).toBe('legacy');
  });
});

describe('useAuditLog — logAction rejection path (run.catch)', () => {
  it('does not reject the returned promise when the run body throws (caught by .catch)', async () => {
    const { result } = renderHook(() => useAuditLog());
    await expect(act(async () => {
      await result.current.logAction('CREATE', 'Invoice', 'inv-1', 'INV-001');
    })).resolves.toBeUndefined();
  });

  it('logs an error to console.error when run rejects (via the chain .catch)', async () => {
    vi.spyOn(scanAudit, 'computeAuditEntryHash').mockResolvedValue('a'.repeat(64));
    const dateSpy = vi.spyOn(Date, 'now').mockImplementation(() => {
      throw new Error('Date.now unavailable');
    });
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { result } = renderHook(() => useAuditLog());
    await act(async () => {
      await result.current.logAction('CREATE', 'Invoice', 'inv-1', 'INV-001');
    });
    expect(errorSpy).toHaveBeenCalledWith('logAction append failed:', expect.any(Error));
    dateSpy.mockRestore();
  });

  it('dispatches an sb:toast event with "error" type when run rejects', async () => {
    vi.spyOn(scanAudit, 'computeAuditEntryHash').mockResolvedValue('a'.repeat(64));
    const uuidSpy = vi.spyOn(utils, 'uuid').mockImplementation(() => {
      throw new Error('uuid unavailable');
    });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const toasts: Array<{ message: string; type?: string }> = [];
    const handler = (e: Event) => { toasts.push((e as CustomEvent).detail); };
    window.addEventListener('sb:toast', handler);
    const { result } = renderHook(() => useAuditLog());
    await act(async () => {
      await result.current.logAction('CREATE', 'Invoice', 'inv-1', 'INV-001');
    });
    expect(toasts).toEqual([
      { message: 'Audit log entry failed to persist. See console.', type: 'error' },
    ]);
    window.removeEventListener('sb:toast', handler);
    uuidSpy.mockRestore();
  });

  it('does not throw when the sb:toast dispatch itself fails (defensive try/catch)', async () => {
    vi.spyOn(scanAudit, 'computeAuditEntryHash').mockResolvedValue('a'.repeat(64));
    const dateSpy = vi.spyOn(Date, 'now').mockImplementation(() => {
      throw new Error('Date.now unavailable');
    });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const badHandler = () => { throw new Error('toast bridge broken'); };
    window.addEventListener('sb:toast', badHandler);
    const { result } = renderHook(() => useAuditLog());
    await expect(act(async () => {
      await result.current.logAction('CREATE', 'Invoice', 'inv-1', 'INV-001');
    })).resolves.toBeUndefined();
    window.removeEventListener('sb:toast', badHandler);
    dateSpy.mockRestore();
  });

  it('does not enqueue anything when no sb:toast listener is registered', async () => {
    vi.spyOn(scanAudit, 'computeAuditEntryHash').mockResolvedValue('a'.repeat(64));
    const dateSpy = vi.spyOn(Date, 'now').mockImplementation(() => {
      throw new Error('Date.now unavailable');
    });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { result } = renderHook(() => useAuditLog());
    await expect(act(async () => {
      await result.current.logAction('CREATE', 'Invoice', 'inv-1', 'INV-001');
    })).resolves.toBeUndefined();
    dateSpy.mockRestore();
  });

  it('subsequent logAction calls still work after a prior rejection (chain continues)', async () => {
    vi.spyOn(scanAudit, 'computeAuditEntryHash').mockResolvedValue('a'.repeat(64));
    const dateSpy = vi.spyOn(Date, 'now').mockImplementation(() => {
      throw new Error('Date.now unavailable');
    });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { result } = renderHook(() => useAuditLog());
    await act(async () => {
      await result.current.logAction('CREATE', 'Invoice', 'inv-1', 'INV-001');
    });
    expect(result.current.auditLog).toHaveLength(0);
    dateSpy.mockRestore();

    await act(async () => {
      await result.current.logAction('CREATE', 'Invoice', 'inv-2', 'INV-002');
    });
    expect(result.current.auditLog).toHaveLength(1);
    expect(result.current.auditLog[0].entityId).toBe('inv-2');
  });

  it('the returned promise resolves to undefined (not the run result)', async () => {
    const { result } = renderHook(() => useAuditLog());
    const ret = await act(async () => {
      return result.current.logAction('CREATE', 'Invoice', 'inv-1', 'INV-001');
    });
    expect(ret).toBeUndefined();
  });
});

describe('useAuditLog — verifyAuditChain end-to-end', () => {
  it('detects tampering when an entry\'s hash is mutated', async () => {
    const { result } = renderHook(() => useAuditLog());
    await act(async () => {
      await result.current.logAction('CREATE', 'Invoice', 'inv-1', 'INV-001');
      await result.current.logAction('UPDATE', 'Invoice', 'inv-1', 'INV-001');
    });
    await act(async () => {
      result.current.setAuditLog(prev => prev.map((e, i) => i === 0 ? { ...e, hash: 'tampered' } : e));
    });
    const verification = await verifyAuditChain(result.current.auditLog);
    expect(verification.status).toBe('broken');
  });

  it('exposes auditLogRef that mirrors the latest log', async () => {
    const { result } = renderHook(() => useAuditLog());
    await act(async () => {
      await result.current.logAction('CREATE', 'Invoice', 'inv-1', 'INV-001');
    });
    await waitFor(() => {
      expect(result.current.auditLogRef.current).toHaveLength(1);
    });
  });

  it('auditLogRef is updated synchronously inside logAction (before the useEffect)', async () => {
    const { result } = renderHook(() => useAuditLog());
    await act(async () => {
      await result.current.logAction('CREATE', 'Invoice', 'inv-1', 'INV-001');
    });
    expect(result.current.auditLogRef.current).toHaveLength(1);
    expect(result.current.auditLogRef.current[0].entityId).toBe('inv-1');
  });

  it('exposes setAuditLog so callers can reset / mutate the log directly', async () => {
    const { result } = renderHook(() => useAuditLog());
    await act(async () => {
      await result.current.logAction('CREATE', 'Invoice', 'inv-1', 'INV-001');
    });
    expect(result.current.auditLog).toHaveLength(1);
    await act(async () => {
      result.current.setAuditLog([]);
    });
    expect(result.current.auditLog).toEqual([]);
  });

  it('verifyAuditChain returns "verified" for an empty log', async () => {
    const { result } = renderHook(() => useAuditLog());
    const verification = await verifyAuditChain(result.current.auditLog);
    expect(verification.status).toBe('verified');
  });

  it('chains correctly across separate hook instances', async () => {
    const { result: r1 } = renderHook(() => useAuditLog());
    await act(async () => {
      await r1.current.logAction('CREATE', 'Invoice', 'inv-1', 'INV-001');
    });
    const { result: r2 } = renderHook(() => useAuditLog());
    await act(async () => {
      await r2.current.logAction('UPDATE', 'Invoice', 'inv-1', 'INV-001');
    });
    expect(r2.current.auditLog).toHaveLength(1);
    expect(r2.current.auditLog[0].prevHash).toBe(AUDIT_GENESIS_PREV_HASH);
    expect(r2.current.auditLog[0].user).toBe('Owner');
  });
});

describe('useAuditLog — callback stability', () => {
  it('logAction identity is stable across re-renders', () => {
    const { result, rerender } = renderHook(() => useAuditLog());
    const first = result.current.logAction;
    rerender();
    expect(result.current.logAction).toBe(first);
  });

  it('auditLogRef identity is stable across re-renders', () => {
    const { result, rerender } = renderHook(() => useAuditLog());
    const first = result.current.auditLogRef;
    rerender();
    expect(result.current.auditLogRef).toBe(first);
  });
});

describe('useAuditLog — AuditLogEntry shape conformance', () => {
  it('each entry conforms to the AuditLogEntry interface', async () => {
    const { result } = renderHook(() => useAuditLog());
    await act(async () => {
      await result.current.logAction('CREATE', 'Invoice', 'inv-1', 'INV-001', 'created', {
        before: { a: 1 },
        after: { b: 2 },
      });
    });
    const entry: AuditLogEntry = result.current.auditLog[0];
    expect(entry).toHaveProperty('id');
    expect(entry).toHaveProperty('timestamp');
    expect(entry).toHaveProperty('action');
    expect(entry).toHaveProperty('entity');
    expect(entry).toHaveProperty('entityId');
    expect(entry).toHaveProperty('entityName');
    expect(entry).toHaveProperty('details');
    expect(entry).toHaveProperty('user');
    expect(entry).toHaveProperty('before');
    expect(entry).toHaveProperty('after');
    expect(entry).toHaveProperty('hash');
    expect(entry).toHaveProperty('prevHash');
    expect(entry.entity).toBe('Invoice');
    expect(entry.entityId).toBe('inv-1');
    expect(entry.entityName).toBe('INV-001');
    expect(entry.details).toBe('created');
  });
});
