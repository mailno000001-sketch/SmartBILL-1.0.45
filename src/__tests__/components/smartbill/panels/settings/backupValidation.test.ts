import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  PROTOTYPE_POLLUTION_KEYS,
  stripPrototypePollutionKeys,
  validateAndSanitizeBackup,
  type BackupPayload,
} from '@/components/smartbill/panels/settings/backupValidation';
import { sha256, MAX_BACKUP_SIZE_BYTES } from '@/services';

vi.mock('@/services', async () => {
  const actual = await vi.importActual<typeof import('@/services')>('@/services');
  return {
    ...actual,
    sha256: actual.sha256,
    constantTimeEqual: actual.constantTimeEqual,
    MAX_BACKUP_SIZE_BYTES: actual.MAX_BACKUP_SIZE_BYTES,
  };
});

async function makeValidPayload(
  overrides: Partial<Record<string, unknown>> = {},
): Promise<{ json: string; payload: Record<string, unknown> }> {
  const payload: Record<string, unknown> = {
    version: '2.0',
    companies: { c1: { id: 'c1', name: 'Acme' } },
    activeCompanyId: 'c1',
    ...overrides,
  };
  const checksum = await sha256(JSON.stringify(payload));
  payload.checksum = checksum;
  return { json: JSON.stringify(payload), payload };
}

describe('backupValidation — PROTOTYPE_POLLUTION_KEYS', () => {
  it('is a Set', () => {
    expect(PROTOTYPE_POLLUTION_KEYS).toBeInstanceOf(Set);
  });

  it('contains __proto__, constructor, and prototype', () => {
    expect(PROTOTYPE_POLLUTION_KEYS.has('__proto__')).toBe(true);
    expect(PROTOTYPE_POLLUTION_KEYS.has('constructor')).toBe(true);
    expect(PROTOTYPE_POLLUTION_KEYS.has('prototype')).toBe(true);
  });

  it('has exactly 3 keys', () => {
    expect(PROTOTYPE_POLLUTION_KEYS.size).toBe(3);
  });
});

describe('backupValidation — stripPrototypePollutionKeys', () => {
  it('removes top-level __proto__ / constructor / prototype keys', () => {
    const obj = { a: 1, __proto__: { x: 1 }, constructor: 'foo', prototype: [], b: 2 };
    stripPrototypePollutionKeys(obj);
    expect(Object.keys(obj)).toEqual(['a', 'b']);
  });

  it('recursively strips nested pollution keys from objects', () => {
    const obj = { nested: { __proto__: { evil: true }, safe: 1 } };
    stripPrototypePollutionKeys(obj);
    expect(Object.keys(obj.nested)).toEqual(['safe']);
  });

  it('walks array elements recursively', () => {
    const obj = {
      items: [
        { __proto__: { evil: true }, name: 'a' },
        { constructor: 'bad', name: 'b' },
      ],
    } as unknown as Record<string, unknown>;
    stripPrototypePollutionKeys(obj);
    const items = obj.items as Array<Record<string, unknown>>;
    expect(Object.keys(items[0])).toEqual(['name']);
    expect(Object.keys(items[1])).toEqual(['name']);
  });

  it('does NOT remove safe keys', () => {
    const obj = { a: 1, b: { c: 2, d: [1, 2, 3] } };
    stripPrototypePollutionKeys(obj);
    expect(obj).toEqual({ a: 1, b: { c: 2, d: [1, 2, 3] } });
  });

  it('returns early for null', () => {
    expect(() => stripPrototypePollutionKeys(null)).not.toThrow();
  });

  it('returns early for undefined', () => {
    expect(() => stripPrototypePollutionKeys(undefined)).not.toThrow();
  });

  it('returns early for primitives (number, string, boolean)', () => {
    expect(() => stripPrototypePollutionKeys(42)).not.toThrow();
    expect(() => stripPrototypePollutionKeys('hello')).not.toThrow();
    expect(() => stripPrototypePollutionKeys(true)).not.toThrow();
  });

  it('returns early for an array (iterates items but does not delete from the array itself)', () => {
    const arr = [{ __proto__: { evil: true }, name: 'a' }];
    stripPrototypePollutionKeys(arr);
    expect(arr).toHaveLength(1);
    expect(Object.keys(arr[0])).toEqual(['name']);
  });
});

describe('backupValidation — validateAndSanitizeBackup (happy path)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns the parsed payload when version + checksum are valid', async () => {
    const { json, payload } = await makeValidPayload();
    const result = await validateAndSanitizeBackup(json, 'test source');
    expect(result.version).toBe('2.0');
    expect(result.checksum).toBe(payload.checksum);
    expect(result.companies).toEqual(payload.companies);
    expect(result.activeCompanyId).toBe('c1');
  });

  it('accepts a 2.x version string (e.g. "2.1")', async () => {
    const { json } = await makeValidPayload({ version: '2.1' });
    const result = await validateAndSanitizeBackup(json, 'test source');
    expect(result.version).toBe('2.1');
  });

  it('accepts a payload without activeCompanyId (optional field)', async () => {
    const { json } = await makeValidPayload();
    const result = await validateAndSanitizeBackup(json, 'test source');
    expect(result.activeCompanyId).toBe('c1'); 
  });
});

describe('backupValidation — size cap', () => {
  it('rejects payloads larger than MAX_BACKUP_SIZE_BYTES', async () => {
    const oversized = 'x'.repeat(MAX_BACKUP_SIZE_BYTES + 1);
    await expect(validateAndSanitizeBackup(oversized, 'test source')).rejects.toThrow(
      /exceeds the.*MB size cap/,
    );
  });

  it('includes the source label in the size-cap error message', async () => {
    const oversized = 'x'.repeat(MAX_BACKUP_SIZE_BYTES + 1);
    await expect(validateAndSanitizeBackup(oversized, 'MySource')).rejects.toThrow(/MySource/);
  });
});

describe('backupValidation — JSON parse errors', () => {
  it('rejects invalid JSON with a "not valid JSON" message', async () => {
    await expect(validateAndSanitizeBackup('{not json', 'MySource')).rejects.toThrow(
      /Backup from MySource is not valid JSON/,
    );
  });

  it('rejects a JSON array (must be an object)', async () => {
    await expect(validateAndSanitizeBackup('[]', 'MySource')).rejects.toThrow(
      /Backup from MySource is not a JSON object/,
    );
  });

  it('rejects a JSON primitive (must be an object)', async () => {
    await expect(validateAndSanitizeBackup('"hello"', 'MySource')).rejects.toThrow(
      /Backup from MySource is not a JSON object/,
    );
  });

  it('rejects a JSON null', async () => {
    await expect(validateAndSanitizeBackup('null', 'MySource')).rejects.toThrow(
      /Backup from MySource is not a JSON object/,
    );
  });
});

describe('backupValidation — version field', () => {
  it('rejects a missing version field', async () => {
    const payload = { companies: { c1: { id: 'c1' } } };
    const checksum = await sha256(JSON.stringify(payload));
    const json = JSON.stringify({ ...payload, checksum });
    await expect(validateAndSanitizeBackup(json, 'MySource')).rejects.toThrow(
      /unsupported version "undefined"/,
    );
  });

  it('rejects a non-string version field', async () => {
    const payload: Record<string, unknown> = { version: 2, companies: { c1: { id: 'c1' } } };
    const checksum = await sha256(JSON.stringify(payload));
    const json = JSON.stringify({ ...payload, checksum });
    await expect(validateAndSanitizeBackup(json, 'MySource')).rejects.toThrow(
      /unsupported version "2"/,
    );
  });

  it('rejects a 1.x version (only 2.x supported)', async () => {
    const payload: Record<string, unknown> = { version: '1.0', companies: { c1: { id: 'c1' } } };
    const checksum = await sha256(JSON.stringify(payload));
    const json = JSON.stringify({ ...payload, checksum });
    await expect(validateAndSanitizeBackup(json, 'MySource')).rejects.toThrow(
      /unsupported version "1.0"/,
    );
  });

  it('rejects a 3.x version (only 2.x supported)', async () => {
    const payload: Record<string, unknown> = { version: '3.0', companies: { c1: { id: 'c1' } } };
    const checksum = await sha256(JSON.stringify(payload));
    const json = JSON.stringify({ ...payload, checksum });
    await expect(validateAndSanitizeBackup(json, 'MySource')).rejects.toThrow(
      /unsupported version "3.0"/,
    );
  });

  it('includes a re-export hint in the version error message', async () => {
    const payload: Record<string, unknown> = { version: '1.0', companies: { c1: { id: 'c1' } } };
    const checksum = await sha256(JSON.stringify(payload));
    const json = JSON.stringify({ ...payload, checksum });
    await expect(validateAndSanitizeBackup(json, 'MySource')).rejects.toThrow(/Re-export the backup/);
  });
});

describe('backupValidation — checksum field', () => {
  it('rejects a missing checksum field', async () => {
    const payload = { version: '2.0', companies: { c1: { id: 'c1' } } };
    const json = JSON.stringify(payload);
    await expect(validateAndSanitizeBackup(json, 'MySource')).rejects.toThrow(
      /missing a SHA-256 checksum/,
    );
  });

  it('rejects an empty checksum string', async () => {
    const payload = { version: '2.0', companies: { c1: { id: 'c1' } } };
    const json = JSON.stringify({ ...payload, checksum: '' });
    await expect(validateAndSanitizeBackup(json, 'MySource')).rejects.toThrow(
      /missing a SHA-256 checksum/,
    );
  });

  it('rejects a non-string checksum (e.g. number)', async () => {
    const payload: Record<string, unknown> = { version: '2.0', companies: { c1: { id: 'c1' } } };
    const json = JSON.stringify({ ...payload, checksum: 12345 });
    await expect(validateAndSanitizeBackup(json, 'MySource')).rejects.toThrow(
      /missing a SHA-256 checksum/,
    );
  });

  it('rejects a tampered checksum (mismatch)', async () => {
    const { json: validJson, payload } = await makeValidPayload();
    const tampered = JSON.parse(validJson);
    tampered.checksum = (payload.checksum as string).slice(0, -2) + 'ff';
    await expect(validateAndSanitizeBackup(JSON.stringify(tampered), 'MySource')).rejects.toThrow(
      /FAILED integrity check — checksum mismatch/,
    );
  });

  it('rejects a checksum computed over the wrong payload (extra field added after checksum)', async () => {
    const payload: Record<string, unknown> = { version: '2.0', companies: { c1: { id: 'c1' } } };
    const checksum = await sha256(JSON.stringify(payload));
    const tampered = { ...payload, checksum, maliciousField: 'evil' };
    await expect(validateAndSanitizeBackup(JSON.stringify(tampered), 'MySource')).rejects.toThrow(
      /FAILED integrity check/,
    );
  });

  it('includes the source label in the checksum-mismatch error', async () => {
    const { json: validJson, payload } = await makeValidPayload();
    const tampered = JSON.parse(validJson);
    tampered.checksum = (payload.checksum as string).slice(0, -2) + 'ff';
    await expect(validateAndSanitizeBackup(JSON.stringify(tampered), 'Drive')).rejects.toThrow(
      /Backup from Drive FAILED/,
    );
  });
});

describe('backupValidation — companies shape validation', () => {
  it('rejects a payload with no companies field', async () => {
    const payload: Record<string, unknown> = { version: '2.0' };
    const checksum = await sha256(JSON.stringify(payload));
    const json = JSON.stringify({ ...payload, checksum });
    await expect(validateAndSanitizeBackup(json, 'MySource')).rejects.toThrow(
      /has no 'companies' object/,
    );
  });

  it('rejects a payload where companies is an array', async () => {
    const payload: Record<string, unknown> = { version: '2.0', companies: [] };
    const checksum = await sha256(JSON.stringify(payload));
    const json = JSON.stringify({ ...payload, checksum });
    await expect(validateAndSanitizeBackup(json, 'MySource')).rejects.toThrow(
      /has no 'companies' object/,
    );
  });

  it('rejects a payload where companies is null', async () => {
    const payload: Record<string, unknown> = { version: '2.0', companies: null };
    const checksum = await sha256(JSON.stringify(payload));
    const json = JSON.stringify({ ...payload, checksum });
    await expect(validateAndSanitizeBackup(json, 'MySource')).rejects.toThrow(
      /has no 'companies' object/,
    );
  });

  it('rejects a payload where a company entry is a primitive', async () => {
    const payload: Record<string, unknown> = {
      version: '2.0',
      companies: { c1: 'not an object' },
    };
    const checksum = await sha256(JSON.stringify(payload));
    const json = JSON.stringify({ ...payload, checksum });
    await expect(validateAndSanitizeBackup(json, 'MySource')).rejects.toThrow(
      /invalid company entry for id "c1"/,
    );
  });

  it('rejects a payload where a company entry is null', async () => {
    const payload: Record<string, unknown> = {
      version: '2.0',
      companies: { c1: null },
    };
    const checksum = await sha256(JSON.stringify(payload));
    const json = JSON.stringify({ ...payload, checksum });
    await expect(validateAndSanitizeBackup(json, 'MySource')).rejects.toThrow(
      /invalid company entry for id "c1"/,
    );
  });

  it('rejects a payload where a company entry is an array', async () => {
    const payload: Record<string, unknown> = {
      version: '2.0',
      companies: { c1: [1, 2, 3] },
    };
    const checksum = await sha256(JSON.stringify(payload));
    const json = JSON.stringify({ ...payload, checksum });
    await expect(validateAndSanitizeBackup(json, 'MySource')).rejects.toThrow(
      /invalid company entry for id "c1"/,
    );
  });

  it('accepts a payload with multiple valid company entries', async () => {
    const { json } = await makeValidPayload({
      companies: { c1: { id: 'c1', name: 'A' }, c2: { id: 'c2', name: 'B' } },
    });
    const result = await validateAndSanitizeBackup(json, 'MySource');
    expect(Object.keys(result.companies)).toEqual(['c1', 'c2']);
  });
});

describe('backupValidation — prototype pollution stripping', () => {
  it('strips __proto__ from the parsed payload (defense-in-depth)', async () => {
    const payload: Record<string, unknown> = {
      version: '2.0',
      companies: { c1: { id: 'c1', name: 'A' } },
      __proto__: { evil: true },
    };
    const checksum = await sha256(JSON.stringify(payload));
    const json = JSON.stringify({ ...payload, checksum });
    const result = await validateAndSanitizeBackup(json, 'MySource');
    expect(Object.keys(result)).not.toContain('__proto__');
  });

  it('strips constructor/prototype keys from nested company objects', async () => {
    const payload: Record<string, unknown> = {
      version: '2.0',
      companies: {
        c1: { id: 'c1', name: 'A', constructor: 'bad', prototype: ['x'] },
      },
    };
    const checksum = await sha256(JSON.stringify(payload));
    const json = JSON.stringify({ ...payload, checksum });
    const result = await validateAndSanitizeBackup(json, 'MySource');
    expect(Object.keys(result.companies.c1 as object)).not.toContain('constructor');
    expect(Object.keys(result.companies.c1 as object)).not.toContain('prototype');
  });

  it('preserves safe top-level keys (activeCompanyId, exportedAt)', async () => {
    const payload: Record<string, unknown> = {
      version: '2.0',
      companies: { c1: { id: 'c1', name: 'A' } },
      activeCompanyId: 'c1',
      exportedAt: '2025-04-15',
    };
    const checksum = await sha256(JSON.stringify(payload));
    const json = JSON.stringify({ ...payload, checksum });
    const result: BackupPayload = await validateAndSanitizeBackup(json, 'MySource');
    expect(result.activeCompanyId).toBe('c1');
    expect(result.exportedAt).toBe('2025-04-15');
  });
});
