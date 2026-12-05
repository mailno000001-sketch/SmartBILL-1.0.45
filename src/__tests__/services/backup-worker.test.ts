import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import '@/services/backup-worker';

interface CapturedMessage {
  backupData?: string;
  error?: string;
}

let captured: CapturedMessage[] = [];

function dispatch(data: unknown): Promise<void> {
  const handler = self.onmessage as (_e: MessageEvent) => Promise<void> | void;
  if (!handler) throw new Error('self.onmessage not assigned');
  const event = { data } as MessageEvent;
  return Promise.resolve(handler(event));
}

beforeEach(() => {
  captured = [];
  (self as unknown as { postMessage: (_msg: unknown) => void }).postMessage = (msg: unknown) => {
    captured.push(msg as CapturedMessage);
  };
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function sha256Hex(text: string): Promise<string> {
  const subtle = self.crypto?.subtle;
  if (!subtle) throw new Error('crypto.subtle unavailable in test');
  const enc = new TextEncoder();
  const hashBuf = await subtle.digest('SHA-256', enc.encode(text));
  return Array.from(new Uint8Array(hashBuf))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

describe('backup-worker', () => {
  it('produces a valid backup JSON with checksum for a single company', async () => {
    dispatch({ type: 'start', data: { timestamp: '2025-01-01T00:00:00.000Z' } });
    dispatch({ type: 'companyStart', data: { id: 'c1', company: { id: 'c1', name: 'Acme', ledger: [] } } });
    dispatch({ type: 'invoice', data: { invoice: { id: 'inv-1', invoiceNumber: 'INV-001' } } });
    dispatch({ type: 'companyEnd', data: {} });
    await dispatch({ type: 'end', data: {} });

    expect(captured).toHaveLength(1);
    expect(captured[0].backupData).toBeDefined();
    const parsed = JSON.parse(captured[0].backupData!);
    expect(parsed.checksum).toMatch(/^[0-9a-f]{64}$/);
    expect(parsed.version).toBe('2.1');
    expect(parsed.timestamp).toBe('2025-01-01T00:00:00.000Z');
    expect(parsed.companies.c1).toBeDefined();
    expect(parsed.companies.c1.name).toBe('Acme');
    expect(parsed.companies.c1.ledger).toHaveLength(1);
    expect(parsed.companies.c1.ledger[0].invoiceNumber).toBe('INV-001');
  });

  it('checksum is a valid SHA-256 (64 hex chars)', async () => {
    dispatch({ type: 'start', data: {} });
    dispatch({ type: 'company', data: { id: 'c1', company: { id: 'c1', name: 'Test' } } });
    await dispatch({ type: 'end', data: {} });

    const parsed = JSON.parse(captured[0].backupData!);
    expect(parsed.checksum).toMatch(/^[0-9a-f]{64}$/);
  });

  it('handles multiple companies with comma separation', async () => {
    dispatch({ type: 'start', data: {} });
    dispatch({ type: 'companyStart', data: { id: 'c1', company: { id: 'c1', name: 'A' } } });
    dispatch({ type: 'companyEnd', data: {} });
    dispatch({ type: 'companyStart', data: { id: 'c2', company: { id: 'c2', name: 'B' } } });
    dispatch({ type: 'companyEnd', data: {} });
    await dispatch({ type: 'end', data: {} });

    const parsed = JSON.parse(captured[0].backupData!);
    expect(Object.keys(parsed.companies)).toEqual(['c1', 'c2']);
    expect(parsed.companies.c1.name).toBe('A');
    expect(parsed.companies.c2.name).toBe('B');
  });

  it('handles "company" type (full company at once)', async () => {
    dispatch({ type: 'start', data: {} });
    dispatch({ type: 'company', data: { id: 'c1', company: { id: 'c1', name: 'Full', ledger: [{ id: 'inv-1' }] } } });
    await dispatch({ type: 'end', data: {} });

    const parsed = JSON.parse(captured[0].backupData!);
    expect(parsed.companies.c1.name).toBe('Full');
    expect(parsed.companies.c1.ledger).toHaveLength(1);
  });

  it('handles orphan invoices (no company)', async () => {
    dispatch({ type: 'start', data: {} });
    dispatch({ type: 'companyStart', data: { id: 'orphan-1', company: null } });
    dispatch({ type: 'invoice', data: { invoice: { id: 'inv-x' } } });
    dispatch({ type: 'companyEnd', data: {} });
    await dispatch({ type: 'end', data: {} });

    const parsed = JSON.parse(captured[0].backupData!);
    expect(parsed.companies.__orphan__).toBeDefined();
    expect(parsed.companies.__orphan__.name).toBe('Unassigned');
  });

  it('multiple invoices in a company are comma-separated', async () => {
    dispatch({ type: 'start', data: {} });
    dispatch({ type: 'companyStart', data: { id: 'c1', company: { id: 'c1', name: 'A' } } });
    dispatch({ type: 'invoice', data: { invoice: { id: 'inv-1' } } });
    dispatch({ type: 'invoice', data: { invoice: { id: 'inv-2' } } });
    dispatch({ type: 'invoice', data: { invoice: { id: 'inv-3' } } });
    dispatch({ type: 'companyEnd', data: {} });
    await dispatch({ type: 'end', data: {} });

    const parsed = JSON.parse(captured[0].backupData!);
    expect(parsed.companies.c1.ledger).toHaveLength(3);
  });

  it('version is "2.1" (HIGH-1, Task 5-a — payloads may carry kv/warnings)', async () => {
    dispatch({ type: 'start', data: {} });
    await dispatch({ type: 'end', data: {} });
    const parsed = JSON.parse(captured[0].backupData!);
    expect(parsed.version).toBe('2.1');
  });

  it('uses provided timestamp', async () => {
    dispatch({ type: 'start', data: { timestamp: '2024-12-25T10:30:00.000Z' } });
    await dispatch({ type: 'end', data: {} });
    const parsed = JSON.parse(captured[0].backupData!);
    expect(parsed.timestamp).toBe('2024-12-25T10:30:00.000Z');
  });

  it('generates timestamp when not provided', async () => {
    dispatch({ type: 'start', data: {} });
    await dispatch({ type: 'end', data: {} });
    const parsed = JSON.parse(captured[0].backupData!);
    expect(parsed.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
  });

  it('empty backup (no companies) produces valid JSON', async () => {
    dispatch({ type: 'start', data: {} });
    await dispatch({ type: 'end', data: {} });
    const parsed = JSON.parse(captured[0].backupData!);
    expect(parsed.companies).toEqual({});
    expect(parsed.checksum).toMatch(/^[0-9a-f]{64}$/);
  });

  it('checksum changes when content changes', async () => {
    dispatch({ type: 'start', data: {} });
    dispatch({ type: 'company', data: { id: 'c1', company: { id: 'c1', name: 'A' } } });
    await dispatch({ type: 'end', data: {} });
    const checksum1 = JSON.parse(captured[0].backupData!).checksum;

    captured = [];
    dispatch({ type: 'start', data: {} });
    dispatch({ type: 'company', data: { id: 'c1', company: { id: 'c1', name: 'B' } } });
    await dispatch({ type: 'end', data: {} });
    const checksum2 = JSON.parse(captured[0].backupData!).checksum;

    expect(checksum1).not.toBe(checksum2);
  });
});

describe('backup-worker: SHA-256 / WebCrypto error paths', () => {
  it('SHA-256 digest throws → error with "SHA-256 checksum computation failed" prefix', async () => {
    const digestSpy = vi.spyOn(self.crypto.subtle, 'digest').mockImplementation(() => {
      throw new Error('digest boom');
    });
    dispatch({ type: 'start', data: {} });
    dispatch({ type: 'company', data: { id: 'c1', company: { id: 'c1', name: 'A' } } });
    await dispatch({ type: 'end', data: {} });
    expect(captured).toHaveLength(1);
    expect(captured[0].error).toBe('SHA-256 checksum computation failed: digest boom');
    expect(captured[0].backupData).toBeUndefined();
    digestSpy.mockRestore();
  });

  it('SHA-256 digest returns a rejected Promise → error (async throw path)', async () => {
    const digestSpy = vi.spyOn(self.crypto.subtle, 'digest').mockImplementation(() => {
      return Promise.reject(new Error('async digest fail'));
    });
    dispatch({ type: 'start', data: {} });
    dispatch({ type: 'company', data: { id: 'c1', company: { id: 'c1', name: 'A' } } });
    await dispatch({ type: 'end', data: {} });
    expect(captured).toHaveLength(1);
    expect(captured[0].error).toBe('SHA-256 checksum computation failed: async digest fail');
    digestSpy.mockRestore();
  });

  it('crypto.subtle is undefined → "WebCrypto SHA-256 unavailable" error', async () => {
    vi.stubGlobal('crypto', { subtle: undefined });
    dispatch({ type: 'start', data: {} });
    dispatch({ type: 'company', data: { id: 'c1', company: { id: 'c1', name: 'A' } } });
    await dispatch({ type: 'end', data: {} });
    expect(captured).toHaveLength(1);
    expect(captured[0].error).toBe('WebCrypto SHA-256 unavailable — cannot produce a verifiable backup.');
    expect(captured[0].backupData).toBeUndefined();
  });

  it('crypto is entirely undefined → "WebCrypto SHA-256 unavailable" error', async () => {
    vi.stubGlobal('crypto', undefined);
    dispatch({ type: 'start', data: {} });
    dispatch({ type: 'company', data: { id: 'c1', company: { id: 'c1', name: 'A' } } });
    await dispatch({ type: 'end', data: {} });
    expect(captured).toHaveLength(1);
    expect(captured[0].error).toBe('WebCrypto SHA-256 unavailable — cannot produce a verifiable backup.');
  });

  it('state is reset after SHA-256 error → subsequent valid backup works', async () => {
    const digestSpy = vi.spyOn(self.crypto.subtle, 'digest').mockImplementation(() => {
      throw new Error('digest boom');
    });
    dispatch({ type: 'start', data: {} });
    dispatch({ type: 'company', data: { id: 'c1', company: { id: 'c1', name: 'A' } } });
    await dispatch({ type: 'end', data: {} });
    expect(captured[0].error).toBeDefined();
    digestSpy.mockRestore();

    captured = [];
    dispatch({ type: 'start', data: { timestamp: '2025-06-01T00:00:00.000Z' } });
    dispatch({ type: 'company', data: { id: 'c2', company: { id: 'c2', name: 'B' } } });
    await dispatch({ type: 'end', data: {} });
    expect(captured).toHaveLength(1);
    expect(captured[0].backupData).toBeDefined();
    const parsed = JSON.parse(captured[0].backupData!);
    expect(parsed.companies.c2.name).toBe('B');
    expect(parsed.companies.c1).toBeUndefined(); 
  });

  it('state is reset after "subtle undefined" error → subsequent valid backup works', async () => {
    vi.stubGlobal('crypto', { subtle: undefined });
    dispatch({ type: 'start', data: {} });
    dispatch({ type: 'company', data: { id: 'c1', company: { id: 'c1', name: 'A' } } });
    await dispatch({ type: 'end', data: {} });
    expect(captured[0].error).toBeDefined();
    vi.unstubAllGlobals();

    captured = [];
    dispatch({ type: 'start', data: {} });
    dispatch({ type: 'company', data: { id: 'c2', company: { id: 'c2', name: 'B' } } });
    await dispatch({ type: 'end', data: {} });
    expect(captured[0].backupData).toBeDefined();
    const parsed = JSON.parse(captured[0].backupData!);
    expect(parsed.companies.c2.name).toBe('B');
  });
});

describe('backup-worker: outer catch (synchronous errors)', () => {
  it('companyStart with no data field → outer catch fires', async () => {
    await dispatch({ type: 'companyStart' });
    expect(captured).toHaveLength(1);
    expect(captured[0].error).toBeDefined();
    expect(captured[0].error).not.toBe('');
    expect(captured[0].backupData).toBeUndefined();
  });

  it('start with no data field → outer catch fires', async () => {
    await dispatch({ type: 'start' });
    expect(captured).toHaveLength(1);
    expect(captured[0].error).toBeDefined();
    expect(captured[0].backupData).toBeUndefined();
  });

  it('companyStart with data but no company field → orphan path (no throw)', async () => {
    dispatch({ type: 'start', data: {} });
    dispatch({ type: 'companyStart', data: { id: 'c1' } }); 
    dispatch({ type: 'invoice', data: { invoice: { id: 'inv-1' } } });
    dispatch({ type: 'companyEnd', data: {} });
    await dispatch({ type: 'end', data: {} });
    const parsed = JSON.parse(captured[0].backupData!);
    expect(parsed.companies.__orphan__).toBeDefined();
    expect(parsed.companies.__orphan__.name).toBe('Unassigned');
    expect(parsed.companies.__orphan__.ledger).toHaveLength(1);
  });

  it('state is reset after outer catch → subsequent valid backup works', async () => {
    await dispatch({ type: 'companyStart' }); 
    expect(captured[0].error).toBeDefined();

    captured = [];
    dispatch({ type: 'start', data: { timestamp: '2025-06-01T00:00:00.000Z' } });
    dispatch({ type: 'company', data: { id: 'c2', company: { id: 'c2', name: 'B' } } });
    await dispatch({ type: 'end', data: {} });
    expect(captured[0].backupData).toBeDefined();
    const parsed = JSON.parse(captured[0].backupData!);
    expect(parsed.companies.c2.name).toBe('B');
  });

  it('outer catch resets inCompany and firstInvoiceInCompany flags', async () => {
    dispatch({ type: 'start', data: {} });
    dispatch({ type: 'companyStart', data: { id: 'c1', company: { id: 'c1', name: 'A' } } });
    await dispatch({ type: 'companyStart' }); 
    expect(captured[0].error).toBeDefined();

    captured = [];
    dispatch({ type: 'start', data: {} });
    dispatch({ type: 'invoice', data: { invoice: { id: 'inv-1' } } }); 
    await dispatch({ type: 'end', data: {} });
    const parsed = JSON.parse(captured[0].backupData!);
    expect(parsed.companies).toEqual({});
  });
});

describe('backup-worker: companyStart with non-object metaStr (else branch)', () => {
  it('company with toJSON returning a string → metaStr pushed as-is (no ledger wrapper)', async () => {
    dispatch({ type: 'start', data: {} });
    const company = { id: 'c1', name: 'A', toJSON: () => 'string-value' };
    dispatch({ type: 'companyStart', data: { id: 'c1', company } });
    await dispatch({ type: 'end', data: {} });
    expect(captured).toHaveLength(1);
    const parsed = JSON.parse(captured[0].backupData!);
    expect(parsed.companies.c1).toBe('string-value');
    expect(parsed.companies.c1).not.toBeInstanceOf(Object);
  });

  it('company with toJSON returning a number → metaStr pushed as-is', async () => {
    dispatch({ type: 'start', data: {} });
    const company = { id: 'c1', name: 'A', toJSON: () => 42 };
    dispatch({ type: 'companyStart', data: { id: 'c1', company } });
    await dispatch({ type: 'end', data: {} });
    const parsed = JSON.parse(captured[0].backupData!);
    expect(parsed.companies.c1).toBe(42);
  });

  it('company with toJSON returning an array → metaStr pushed as-is (array is not a plain object)', async () => {
    dispatch({ type: 'start', data: {} });
    const company = { id: 'c1', name: 'A', toJSON: () => [1, 2, 3] };
    dispatch({ type: 'companyStart', data: { id: 'c1', company } });
    await dispatch({ type: 'end', data: {} });
    const parsed = JSON.parse(captured[0].backupData!);
    expect(Array.isArray(parsed.companies.c1)).toBe(true);
    expect(parsed.companies.c1).toEqual([1, 2, 3]);
  });

  it('company with toJSON returning null → metaStr pushed as-is (null is not a plain object)', async () => {
    dispatch({ type: 'start', data: {} });
    const company = { id: 'c1', name: 'A', toJSON: () => null };
    dispatch({ type: 'companyStart', data: { id: 'c1', company } });
    await dispatch({ type: 'end', data: {} });
    const parsed = JSON.parse(captured[0].backupData!);
    expect(parsed.companies.c1).toBeNull();
  });

  it('JSON.parse on metaStr throws (mocked) → else branch fires', async () => {
    const parseSpy = vi.spyOn(JSON, 'parse').mockImplementationOnce(() => {
      throw new Error('parse boom');
    });
    dispatch({ type: 'start', data: {} });
    dispatch({ type: 'companyStart', data: { id: 'c1', company: { id: 'c1', name: 'A' } } });
    await dispatch({ type: 'end', data: {} });
    parseSpy.mockRestore();
    expect(captured).toHaveLength(1);
    expect(captured[0].backupData).toBeDefined();
    const parsed = JSON.parse(captured[0].backupData!);
    expect(parsed.companies.c1).toEqual({ id: 'c1', name: 'A' });
    expect(parsed.companies.c1.ledger).toBeUndefined();
  });

  it('invoice after non-object companyStart is ignored (inCompany is false)', async () => {
    dispatch({ type: 'start', data: {} });
    const company = { id: 'c1', name: 'A', toJSON: () => 'string-val' };
    dispatch({ type: 'companyStart', data: { id: 'c1', company } });
    dispatch({ type: 'invoice', data: { invoice: { id: 'inv-1' } } });
    dispatch({ type: 'companyEnd', data: {} }); 
    await dispatch({ type: 'end', data: {} });
    const parsed = JSON.parse(captured[0].backupData!);
    expect(parsed.companies.c1).toBe('string-val');
    expect(parsed.companies.c1.ledger).toBeUndefined();
  });

  it('companyEnd after non-object companyStart is ignored (inCompany is false)', async () => {
    dispatch({ type: 'start', data: {} });
    const company = { id: 'c1', name: 'A', toJSON: () => 42 };
    dispatch({ type: 'companyStart', data: { id: 'c1', company } });
    dispatch({ type: 'companyEnd', data: {} }); 
    await dispatch({ type: 'end', data: {} });
    const parsed = JSON.parse(captured[0].backupData!);
    expect(parsed.companies.c1).toBe(42);
  });
});

describe('backup-worker: orphan invoice variants', () => {
  it('company is a string → orphan (__orphan__)', async () => {
    dispatch({ type: 'start', data: {} });
    dispatch({ type: 'companyStart', data: { id: 'c1', company: 'not-an-object' } });
    dispatch({ type: 'invoice', data: { invoice: { id: 'inv-1' } } });
    dispatch({ type: 'companyEnd', data: {} });
    await dispatch({ type: 'end', data: {} });
    const parsed = JSON.parse(captured[0].backupData!);
    expect(parsed.companies.__orphan__).toBeDefined();
    expect(parsed.companies.__orphan__.name).toBe('Unassigned');
    expect(parsed.companies.c1).toBeUndefined();
  });

  it('company is a number → orphan', async () => {
    dispatch({ type: 'start', data: {} });
    dispatch({ type: 'companyStart', data: { id: 'c1', company: 42 } });
    dispatch({ type: 'companyEnd', data: {} });
    await dispatch({ type: 'end', data: {} });
    const parsed = JSON.parse(captured[0].backupData!);
    expect(parsed.companies.__orphan__).toBeDefined();
    expect(parsed.companies.c1).toBeUndefined();
  });

  it('company is a function → orphan (typeof "function" !== "object")', async () => {
    dispatch({ type: 'start', data: {} });
    dispatch({ type: 'companyStart', data: { id: 'c1', company: () => {} } });
    dispatch({ type: 'companyEnd', data: {} });
    await dispatch({ type: 'end', data: {} });
    const parsed = JSON.parse(captured[0].backupData!);
    expect(parsed.companies.__orphan__).toBeDefined();
    expect(parsed.companies.c1).toBeUndefined();
  });

  it('company is false → orphan (!false is true)', async () => {
    dispatch({ type: 'start', data: {} });
    dispatch({ type: 'companyStart', data: { id: 'c1', company: false } });
    dispatch({ type: 'companyEnd', data: {} });
    await dispatch({ type: 'end', data: {} });
    const parsed = JSON.parse(captured[0].backupData!);
    expect(parsed.companies.__orphan__).toBeDefined();
  });

  it('company is 0 → orphan (!0 is true)', async () => {
    dispatch({ type: 'start', data: {} });
    dispatch({ type: 'companyStart', data: { id: 'c1', company: 0 } });
    dispatch({ type: 'companyEnd', data: {} });
    await dispatch({ type: 'end', data: {} });
    const parsed = JSON.parse(captured[0].backupData!);
    expect(parsed.companies.__orphan__).toBeDefined();
  });

  it('company is empty string → orphan (!"" is true)', async () => {
    dispatch({ type: 'start', data: {} });
    dispatch({ type: 'companyStart', data: { id: 'c1', company: '' } });
    dispatch({ type: 'companyEnd', data: {} });
    await dispatch({ type: 'end', data: {} });
    const parsed = JSON.parse(captured[0].backupData!);
    expect(parsed.companies.__orphan__).toBeDefined();
  });

  it('company is undefined (no company field) → orphan', async () => {
    dispatch({ type: 'start', data: {} });
    dispatch({ type: 'companyStart', data: { id: 'c1' } }); 
    dispatch({ type: 'companyEnd', data: {} });
    await dispatch({ type: 'end', data: {} });
    const parsed = JSON.parse(captured[0].backupData!);
    expect(parsed.companies.__orphan__).toBeDefined();
    expect(parsed.companies.c1).toBeUndefined();
  });

  it('orphan: data.id is ignored (always __orphan__)', async () => {
    dispatch({ type: 'start', data: {} });
    dispatch({ type: 'companyStart', data: { id: 'custom-id', company: null } });
    dispatch({ type: 'companyEnd', data: {} });
    await dispatch({ type: 'end', data: {} });
    const parsed = JSON.parse(captured[0].backupData!);
    expect(parsed.companies.__orphan__).toBeDefined();
    expect(parsed.companies['custom-id']).toBeUndefined();
  });

  it('orphan company has id="__orphan__" and name="Unassigned" in its metadata', async () => {
    dispatch({ type: 'start', data: {} });
    dispatch({ type: 'companyStart', data: { id: 'x', company: null } });
    dispatch({ type: 'companyEnd', data: {} });
    await dispatch({ type: 'end', data: {} });
    const parsed = JSON.parse(captured[0].backupData!);
    expect(parsed.companies.__orphan__.id).toBe('__orphan__');
    expect(parsed.companies.__orphan__.name).toBe('Unassigned');
    expect(parsed.companies.__orphan__.ledger).toEqual([]);
  });

  it('multiple orphan companies merge under __orphan__', async () => {
    dispatch({ type: 'start', data: {} });
    dispatch({ type: 'companyStart', data: { id: 'x', company: null } });
    dispatch({ type: 'invoice', data: { invoice: { id: 'inv-1' } } });
    dispatch({ type: 'companyEnd', data: {} });
    dispatch({ type: 'companyStart', data: { id: 'y', company: undefined } });
    dispatch({ type: 'invoice', data: { invoice: { id: 'inv-2' } } });
    dispatch({ type: 'companyEnd', data: {} });
    await dispatch({ type: 'end', data: {} });
    const parsed = JSON.parse(captured[0].backupData!);
    expect(parsed.companies.__orphan__).toBeDefined();
  });
});

describe('backup-worker: "company" type comma separator', () => {
  it('multiple "company" messages → comma-separated (firstCompanyEmitted branch)', async () => {
    dispatch({ type: 'start', data: {} });
    dispatch({ type: 'company', data: { id: 'c1', company: { id: 'c1', name: 'A' } } });
    dispatch({ type: 'company', data: { id: 'c2', company: { id: 'c2', name: 'B' } } });
    dispatch({ type: 'company', data: { id: 'c3', company: { id: 'c3', name: 'C' } } });
    await dispatch({ type: 'end', data: {} });
    const parsed = JSON.parse(captured[0].backupData!);
    expect(Object.keys(parsed.companies)).toEqual(['c1', 'c2', 'c3']);
    expect(parsed.companies.c1.name).toBe('A');
    expect(parsed.companies.c2.name).toBe('B');
    expect(parsed.companies.c3.name).toBe('C');
  });

  it('"company" after "companyStart"/"companyEnd" sequence → comma separator', async () => {
    dispatch({ type: 'start', data: {} });
    dispatch({ type: 'companyStart', data: { id: 'c1', company: { id: 'c1', name: 'A' } } });
    dispatch({ type: 'companyEnd', data: {} });
    dispatch({ type: 'company', data: { id: 'c2', company: { id: 'c2', name: 'B' } } });
    await dispatch({ type: 'end', data: {} });
    const parsed = JSON.parse(captured[0].backupData!);
    expect(Object.keys(parsed.companies)).toEqual(['c1', 'c2']);
  });

  it('"companyStart" after "company" type → comma separator', async () => {
    dispatch({ type: 'start', data: {} });
    dispatch({ type: 'company', data: { id: 'c1', company: { id: 'c1', name: 'A' } } });
    dispatch({ type: 'companyStart', data: { id: 'c2', company: { id: 'c2', name: 'B' } } });
    dispatch({ type: 'companyEnd', data: {} });
    await dispatch({ type: 'end', data: {} });
    const parsed = JSON.parse(captured[0].backupData!);
    expect(Object.keys(parsed.companies)).toEqual(['c1', 'c2']);
  });

  it('first "company" message does NOT push a comma (firstCompanyEmitted is false)', async () => {
    dispatch({ type: 'start', data: {} });
    dispatch({ type: 'company', data: { id: 'c1', company: { id: 'c1', name: 'A' } } });
    await dispatch({ type: 'end', data: {} });
    const parsed = JSON.parse(captured[0].backupData!);
    expect(Object.keys(parsed.companies)).toEqual(['c1']);
  });
});

describe('backup-worker: ignored messages', () => {
  it('invoice when not inCompany (no companyStart sent) → ignored', async () => {
    dispatch({ type: 'start', data: {} });
    dispatch({ type: 'invoice', data: { invoice: { id: 'inv-1' } } }); 
    await dispatch({ type: 'end', data: {} });
    const parsed = JSON.parse(captured[0].backupData!);
    expect(parsed.companies).toEqual({});
  });

  it('companyEnd when not inCompany → ignored', async () => {
    dispatch({ type: 'start', data: {} });
    dispatch({ type: 'companyEnd', data: {} }); 
    await dispatch({ type: 'end', data: {} });
    const parsed = JSON.parse(captured[0].backupData!);
    expect(parsed.companies).toEqual({});
  });

  it('invoice before any companyStart → ignored', async () => {
    dispatch({ type: 'start', data: {} });
    dispatch({ type: 'invoice', data: { invoice: { id: 'inv-1' } } });
    dispatch({ type: 'invoice', data: { invoice: { id: 'inv-2' } } });
    dispatch({ type: 'companyStart', data: { id: 'c1', company: { id: 'c1', name: 'A' } } });
    dispatch({ type: 'invoice', data: { invoice: { id: 'inv-3' } } }); 
    dispatch({ type: 'companyEnd', data: {} });
    await dispatch({ type: 'end', data: {} });
    const parsed = JSON.parse(captured[0].backupData!);
    expect(parsed.companies.c1.ledger).toEqual([{ id: 'inv-3' }]);
  });

  it('unknown message type → ignored (no state change)', async () => {
    dispatch({ type: 'start', data: {} });
    dispatch({ type: 'unknownType', data: {} }); 
    dispatch({ type: 'company', data: { id: 'c1', company: { id: 'c1', name: 'A' } } });
    await dispatch({ type: 'end', data: {} });
    const parsed = JSON.parse(captured[0].backupData!);
    expect(parsed.companies.c1.name).toBe('A');
  });

  it('invoice with no data field → outer catch (data.invoice throws)', async () => {
    dispatch({ type: 'start', data: {} });
    dispatch({ type: 'companyStart', data: { id: 'c1', company: { id: 'c1', name: 'A' } } });
    await dispatch({ type: 'invoice' }); 
    expect(captured).toHaveLength(1);
    expect(captured[0].error).toBeDefined();
    expect(captured[0].backupData).toBeUndefined();
  });
});

describe('backup-worker: state management', () => {
  it('multiple start messages reset state (firstCompanyEmitted reset)', async () => {
    dispatch({ type: 'start', data: {} });
    dispatch({ type: 'company', data: { id: 'c1', company: { id: 'c1', name: 'First' } } });
    await dispatch({ type: 'end', data: {} });
    expect(captured[0].backupData).toBeDefined();

    captured = [];
    dispatch({ type: 'start', data: {} });
    dispatch({ type: 'company', data: { id: 'c2', company: { id: 'c2', name: 'Second' } } });
    await dispatch({ type: 'end', data: {} });
    const parsed = JSON.parse(captured[0].backupData!);
    expect(Object.keys(parsed.companies)).toEqual(['c2']);
  });

  it('AUDIT FIX (F4): start resets inCompany/firstInvoiceInCompany after an aborted run (no end)', async () => {
    dispatch({ type: 'start', data: {} });
    dispatch({ type: 'companyStart', data: { id: 'c1', company: { id: 'c1', name: 'A', ledger: [] } } });
    dispatch({ type: 'invoice', data: { invoice: { id: 'inv-aborted' } } });

    dispatch({ type: 'start', data: {} });
    dispatch({ type: 'invoice', data: { invoice: { id: 'stray-from-aborted-run' } } });
    dispatch({ type: 'companyStart', data: { id: 'c2', company: { id: 'c2', name: 'B', ledger: [] } } });
    dispatch({ type: 'invoice', data: { invoice: { id: 'inv-clean' } } });
    dispatch({ type: 'companyEnd', data: {} });
    await dispatch({ type: 'end', data: {} });
    const parsed = JSON.parse(captured[0].backupData!);
    expect(Object.keys(parsed.companies)).toEqual(['c2']);
    expect(parsed.companies.c2.ledger).toEqual([{ id: 'inv-clean' }]);
  });

  it('parts array is cleared after end (no leak into next backup)', async () => {
    dispatch({ type: 'start', data: { timestamp: '2025-01-01T00:00:00.000Z' } });
    dispatch({ type: 'company', data: { id: 'c1', company: { id: 'c1', name: 'A' } } });
    await dispatch({ type: 'end', data: {} });
    const first = JSON.parse(captured[0].backupData!);
    expect(first.companies.c1.name).toBe('A');

    captured = [];
    dispatch({ type: 'start', data: { timestamp: '2025-01-01T00:00:00.000Z' } });
    await dispatch({ type: 'end', data: {} });
    const second = JSON.parse(captured[0].backupData!);
    expect(second.companies).toEqual({});
    expect(second.version).toBe('2.1');
    expect(second.kv).toBeUndefined();
    expect(second.warnings).toBeUndefined();
  });

  it('original company.ledger field is stripped (not included in backup metadata)', async () => {
    dispatch({ type: 'start', data: {} });
    dispatch({
      type: 'companyStart',
      data: { id: 'c1', company: { id: 'c1', name: 'A', ledger: [{ id: 'original-inv' }] } },
    });
    dispatch({ type: 'invoice', data: { invoice: { id: 'added-inv' } } });
    dispatch({ type: 'companyEnd', data: {} });
    await dispatch({ type: 'end', data: {} });
    const parsed = JSON.parse(captured[0].backupData!);
    expect(parsed.companies.c1.ledger).toEqual([{ id: 'added-inv' }]);
    expect(parsed.companies.c1.ledger).not.toContainEqual({ id: 'original-inv' });
  });

  it('company with extra fields (besides ledger) preserves them in metadata', async () => {
    dispatch({ type: 'start', data: {} });
    dispatch({
      type: 'companyStart',
      data: {
        id: 'c1',
        company: { id: 'c1', name: 'A', gstin: '27ABCDE1234F1Z5', address: '123 St', ledger: [] },
      },
    });
    dispatch({ type: 'companyEnd', data: {} });
    await dispatch({ type: 'end', data: {} });
    const parsed = JSON.parse(captured[0].backupData!);
    expect(parsed.companies.c1.name).toBe('A');
    expect(parsed.companies.c1.gstin).toBe('27ABCDE1234F1Z5');
    expect(parsed.companies.c1.address).toBe('123 St');
    expect(parsed.companies.c1.ledger).toEqual([]);
  });

  it('"company" type preserves the ledger field from the original company object', async () => {
    dispatch({ type: 'start', data: {} });
    dispatch({
      type: 'company',
      data: { id: 'c1', company: { id: 'c1', name: 'A', ledger: [{ id: 'inv-1' }, { id: 'inv-2' }] } },
    });
    await dispatch({ type: 'end', data: {} });
    const parsed = JSON.parse(captured[0].backupData!);
    expect(parsed.companies.c1.ledger).toHaveLength(2);
    expect(parsed.companies.c1.ledger[0].id).toBe('inv-1');
    expect(parsed.companies.c1.ledger[1].id).toBe('inv-2');
  });
});

describe('backup-worker: checksum integrity', () => {
  it('checksum is computed over the payload WITHOUT the checksum field', async () => {
    dispatch({ type: 'start', data: { timestamp: '2025-01-01T00:00:00.000Z' } });
    dispatch({ type: 'company', data: { id: 'c1', company: { id: 'c1', name: 'A' } } });
    await dispatch({ type: 'end', data: {} });
    const finalJson = captured[0].backupData!;
    const parsed = JSON.parse(finalJson);
    const payloadJson = finalJson.replace(/^{"checksum":"[0-9a-f]+",/, '{');
    const expectedChecksum = await sha256Hex(payloadJson);
    expect(parsed.checksum).toBe(expectedChecksum);
  });

  it('checksum changes when timestamp changes', async () => {
    dispatch({ type: 'start', data: { timestamp: '2025-01-01T00:00:00.000Z' } });
    dispatch({ type: 'company', data: { id: 'c1', company: { id: 'c1', name: 'A' } } });
    await dispatch({ type: 'end', data: {} });
    const checksum1 = JSON.parse(captured[0].backupData!).checksum;

    captured = [];
    dispatch({ type: 'start', data: { timestamp: '2025-06-01T00:00:00.000Z' } });
    dispatch({ type: 'company', data: { id: 'c1', company: { id: 'c1', name: 'A' } } });
    await dispatch({ type: 'end', data: {} });
    const checksum2 = JSON.parse(captured[0].backupData!).checksum;

    expect(checksum1).not.toBe(checksum2);
  });

  it('checksum changes when invoice content changes', async () => {
    dispatch({ type: 'start', data: {} });
    dispatch({ type: 'companyStart', data: { id: 'c1', company: { id: 'c1', name: 'A' } } });
    dispatch({ type: 'invoice', data: { invoice: { id: 'inv-1', amount: 100 } } });
    dispatch({ type: 'companyEnd', data: {} });
    await dispatch({ type: 'end', data: {} });
    const checksum1 = JSON.parse(captured[0].backupData!).checksum;

    captured = [];
    dispatch({ type: 'start', data: {} });
    dispatch({ type: 'companyStart', data: { id: 'c1', company: { id: 'c1', name: 'A' } } });
    dispatch({ type: 'invoice', data: { invoice: { id: 'inv-1', amount: 200 } } });
    dispatch({ type: 'companyEnd', data: {} });
    await dispatch({ type: 'end', data: {} });
    const checksum2 = JSON.parse(captured[0].backupData!).checksum;

    expect(checksum1).not.toBe(checksum2);
  });

  it('checksum is consistent for identical content (deterministic)', async () => {
    const run = async () => {
      captured = [];
      dispatch({ type: 'start', data: { timestamp: '2025-01-01T00:00:00.000Z' } });
      dispatch({ type: 'company', data: { id: 'c1', company: { id: 'c1', name: 'A' } } });
      await dispatch({ type: 'end', data: {} });
      return JSON.parse(captured[0].backupData!).checksum;
    };
    const checksum1 = await run();
    const checksum2 = await run();
    expect(checksum1).toBe(checksum2);
  });

  it('empty backup (no companies) checksum matches manual SHA-256', async () => {
    dispatch({ type: 'start', data: { timestamp: '2025-01-01T00:00:00.000Z' } });
    await dispatch({ type: 'end', data: {} });
    const finalJson = captured[0].backupData!;
    const parsed = JSON.parse(finalJson);
    const payloadJson = finalJson.replace(/^{"checksum":"[0-9a-f]+",/, '{');
    const expected = await sha256Hex(payloadJson);
    expect(parsed.checksum).toBe(expected);
  });
});

describe('backup-worker: format / structure', () => {
  it('backup JSON key order: checksum, version, companies, timestamp', async () => {
    dispatch({ type: 'start', data: { timestamp: '2025-01-01T00:00:00.000Z' } });
    dispatch({ type: 'company', data: { id: 'c1', company: { id: 'c1', name: 'A' } } });
    await dispatch({ type: 'end', data: {} });
    const finalJson = captured[0].backupData!;
    expect(finalJson).toMatch(/^{"checksum":"[0-9a-f]{64}","version":"2\.1","companies":/);
    expect(finalJson).toMatch(/,"timestamp":"2025-01-01T00:00:00\.000Z"}$/);
  });

  it('timestamp fallback when data.timestamp is empty string', async () => {
    dispatch({ type: 'start', data: { timestamp: '' } });
    await dispatch({ type: 'end', data: {} });
    const parsed = JSON.parse(captured[0].backupData!);
    expect(parsed.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
  });

  it('timestamp fallback when data.timestamp is null', async () => {
    dispatch({ type: 'start', data: { timestamp: null } });
    await dispatch({ type: 'end', data: {} });
    const parsed = JSON.parse(captured[0].backupData!);
    expect(parsed.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
  });

  it('ledger field is always present for valid companies (with invoices)', async () => {
    dispatch({ type: 'start', data: {} });
    dispatch({ type: 'companyStart', data: { id: 'c1', company: { id: 'c1', name: 'A' } } });
    dispatch({ type: 'invoice', data: { invoice: { id: 'inv-1' } } });
    dispatch({ type: 'companyEnd', data: {} });
    await dispatch({ type: 'end', data: {} });
    const parsed = JSON.parse(captured[0].backupData!);
    expect(parsed.companies.c1.ledger).toBeDefined();
    expect(Array.isArray(parsed.companies.c1.ledger)).toBe(true);
    expect(parsed.companies.c1.ledger).toHaveLength(1);
  });

  it('ledger field is present and empty for valid companies (no invoices)', async () => {
    dispatch({ type: 'start', data: {} });
    dispatch({ type: 'companyStart', data: { id: 'c1', company: { id: 'c1', name: 'A' } } });
    dispatch({ type: 'companyEnd', data: {} });
    await dispatch({ type: 'end', data: {} });
    const parsed = JSON.parse(captured[0].backupData!);
    expect(parsed.companies.c1.ledger).toEqual([]);
  });

  it('company id with special characters is properly JSON-escaped', async () => {
    dispatch({ type: 'start', data: {} });
    dispatch({ type: 'company', data: { id: 'c"1', company: { id: 'c"1', name: 'A' } } });
    await dispatch({ type: 'end', data: {} });
    const parsed = JSON.parse(captured[0].backupData!);
    expect(parsed.companies['c"1']).toBeDefined();
    expect(parsed.companies['c"1'].name).toBe('A');
  });

  it('invoice with special characters in id is properly JSON-escaped', async () => {
    dispatch({ type: 'start', data: {} });
    dispatch({ type: 'companyStart', data: { id: 'c1', company: { id: 'c1', name: 'A' } } });
    dispatch({ type: 'invoice', data: { invoice: { id: 'inv"1', note: 'line\nbreak' } } });
    dispatch({ type: 'companyEnd', data: {} });
    await dispatch({ type: 'end', data: {} });
    const parsed = JSON.parse(captured[0].backupData!);
    expect(parsed.companies.c1.ledger[0].id).toBe('inv"1');
    expect(parsed.companies.c1.ledger[0].note).toBe('line\nbreak');
  });
});

describe('backup-worker: extras message (kv + warnings sections)', () => {
  it('folds kv + warnings extras into the payload after timestamp', async () => {
    dispatch({ type: 'start', data: { timestamp: '2025-01-01T00:00:00.000Z' } });
    dispatch({ type: 'company', data: { id: 'c1', company: { id: 'c1', name: 'A' } } });
    dispatch({ type: 'extras', data: { kv: { smartbill_expenses: [{ id: 'e1' }], smartbill_audit_log: [{ id: 'a1' }] }, warnings: ['collection warning'] } });
    await dispatch({ type: 'end', data: {} });

    const finalJson = captured[0].backupData!;
    const parsed = JSON.parse(finalJson);
    expect(parsed.kv).toEqual({ smartbill_expenses: [{ id: 'e1' }], smartbill_audit_log: [{ id: 'a1' }] });
    expect(parsed.warnings).toEqual(['collection warning']);
    expect(finalJson).toMatch(/,"timestamp":"2025-01-01T00:00:00\.000Z","kv":\{"smartbill_expenses"/);
    expect(finalJson).toMatch(/,"warnings":\["collection warning"\]}$/);
  });

  it('checksum covers the kv + warnings sections (re-stringify-and-rehash round trip)', async () => {
    dispatch({ type: 'start', data: { timestamp: '2025-01-01T00:00:00.000Z' } });
    dispatch({ type: 'company', data: { id: 'c1', company: { id: 'c1', name: 'A' } } });
    dispatch({ type: 'extras', data: { kv: { smartbill_expenses: [] }, warnings: ['w1'] } });
    await dispatch({ type: 'end', data: {} });

    const finalJson = captured[0].backupData!;
    const parsed = JSON.parse(finalJson);
    const { checksum, ...payloadWithoutChecksum } = parsed;
    const expected = await sha256Hex(JSON.stringify(payloadWithoutChecksum));
    expect(checksum).toBe(expected);
  });

  it('empty kv / warnings extras are omitted entirely (buildBackupPayload parity)', async () => {
    dispatch({ type: 'start', data: {} });
    dispatch({ type: 'company', data: { id: 'c1', company: { id: 'c1', name: 'A' } } });
    dispatch({ type: 'extras', data: { kv: {}, warnings: [] } });
    await dispatch({ type: 'end', data: {} });

    const parsed = JSON.parse(captured[0].backupData!);
    expect(parsed.kv).toBeUndefined();
    expect(parsed.warnings).toBeUndefined();
  });

  it('no extras message at all → no kv / warnings sections (backward-compatible shape)', async () => {
    dispatch({ type: 'start', data: {} });
    dispatch({ type: 'company', data: { id: 'c1', company: { id: 'c1', name: 'A' } } });
    await dispatch({ type: 'end', data: {} });

    const parsed = JSON.parse(captured[0].backupData!);
    expect(parsed.kv).toBeUndefined();
    expect(parsed.warnings).toBeUndefined();
  });

  it('malformed extras degrade to "no extras" instead of corrupting the payload', async () => {
    dispatch({ type: 'start', data: {} });
    dispatch({ type: 'company', data: { id: 'c1', company: { id: 'c1', name: 'A' } } });
    dispatch({ type: 'extras', data: { kv: 'not-an-object', warnings: ['ok', 42, null] } });
    await dispatch({ type: 'end', data: {} });

    const parsed = JSON.parse(captured[0].backupData!);
    expect(parsed.kv).toBeUndefined();
    expect(parsed.warnings).toEqual(['ok']);
  });

  it('extras sent AFTER end do not leak into the next run (state reset)', async () => {
    dispatch({ type: 'start', data: {} });
    dispatch({ type: 'company', data: { id: 'c1', company: { id: 'c1', name: 'A' } } });
    await dispatch({ type: 'end', data: {} });
    dispatch({ type: 'extras', data: { kv: { stale: true }, warnings: ['stale'] } });

    captured = [];
    dispatch({ type: 'start', data: {} });
    await dispatch({ type: 'end', data: {} });
    const parsed = JSON.parse(captured[0].backupData!);
    expect(parsed.kv).toBeUndefined();
    expect(parsed.warnings).toBeUndefined();
  });
});

describe('backup-worker: dropped-invoice warning (LOW-6)', () => {
  it('invoices of a company whose meta failed the object check are counted + surfaced as a warning', async () => {
    dispatch({ type: 'start', data: {} });
    const company = { id: 'c1', name: 'A', toJSON: () => 'string-value' };
    dispatch({ type: 'companyStart', data: { id: 'c1', company } });
    dispatch({ type: 'invoice', data: { invoice: { id: 'inv-1' } } });
    dispatch({ type: 'invoice', data: { invoice: { id: 'inv-2' } } });
    dispatch({ type: 'companyEnd', data: {} });
    await dispatch({ type: 'end', data: {} });

    const parsed = JSON.parse(captured[0].backupData!);
    expect(parsed.companies.c1).toBe('string-value');
    expect(Array.isArray(parsed.warnings)).toBe(true);
    expect(parsed.warnings).toHaveLength(1);
    expect(parsed.warnings[0]).toMatch(/^2 invoices dropped/);
    const { checksum, ...payloadWithoutChecksum } = parsed;
    const expected = await sha256Hex(JSON.stringify(payloadWithoutChecksum));
    expect(checksum).toBe(expected);
  });

  it('singular wording for exactly one dropped invoice', async () => {
    dispatch({ type: 'start', data: {} });
    const company = { id: 'c1', name: 'A', toJSON: () => 'string-value' };
    dispatch({ type: 'companyStart', data: { id: 'c1', company } });
    dispatch({ type: 'invoice', data: { invoice: { id: 'inv-1' } } });
    dispatch({ type: 'companyEnd', data: {} });
    await dispatch({ type: 'end', data: {} });

    const parsed = JSON.parse(captured[0].backupData!);
    expect(parsed.warnings).toHaveLength(1);
    expect(parsed.warnings[0]).toMatch(/^1 invoice dropped/);
  });

  it('stray invoices with no companyStart at all are NOT counted as dropped', async () => {
    dispatch({ type: 'start', data: {} });
    dispatch({ type: 'invoice', data: { invoice: { id: 'stray-1' } } });
    dispatch({ type: 'invoice', data: { invoice: { id: 'stray-2' } } });
    dispatch({ type: 'company', data: { id: 'c1', company: { id: 'c1', name: 'A' } } });
    await dispatch({ type: 'end', data: {} });

    const parsed = JSON.parse(captured[0].backupData!);
    expect(parsed.warnings).toBeUndefined();
  });

  it('dropped-invoice warning merges with extras warnings', async () => {
    dispatch({ type: 'start', data: {} });
    const company = { id: 'c1', name: 'A', toJSON: () => 'string-value' };
    dispatch({ type: 'companyStart', data: { id: 'c1', company } });
    dispatch({ type: 'invoice', data: { invoice: { id: 'inv-1' } } });
    dispatch({ type: 'companyEnd', data: {} });
    dispatch({ type: 'extras', data: { kv: { smartbill_expenses: [] }, warnings: ['collection warning'] } });
    await dispatch({ type: 'end', data: {} });

    const parsed = JSON.parse(captured[0].backupData!);
    expect(parsed.warnings).toEqual(['collection warning', expect.stringMatching(/^1 invoice dropped/)]);
  });

  it('dropped counter resets between runs (no cross-run accumulation)', async () => {
    dispatch({ type: 'start', data: {} });
    const bad = { id: 'c1', name: 'A', toJSON: () => 'string-value' };
    dispatch({ type: 'companyStart', data: { id: 'c1', company: bad } });
    dispatch({ type: 'invoice', data: { invoice: { id: 'inv-1' } } });
    dispatch({ type: 'companyEnd', data: {} });
    await dispatch({ type: 'end', data: {} });
    expect(JSON.parse(captured[0].backupData!).warnings).toHaveLength(1);

    captured = [];
    dispatch({ type: 'start', data: {} });
    dispatch({ type: 'company', data: { id: 'c2', company: { id: 'c2', name: 'B' } } });
    await dispatch({ type: 'end', data: {} });
    const parsed = JSON.parse(captured[0].backupData!);
    expect(parsed.warnings).toBeUndefined();
  });
});
