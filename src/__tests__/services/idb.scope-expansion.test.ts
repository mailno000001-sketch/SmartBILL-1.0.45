import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  idb,
  installDataEncryptionKey,
  markDataEncryptionLocked,
  resetDataEncryption,
  isSensitiveKvKey,
  ensureAtRestScopeCurrent,
  getAtRestScopeVersion,
  AT_REST_SCOPE_VERSION,
  AT_REST_SCOPE_VERSION_KEY,
  __resetIdbForTests,
} from '@/services/idb';

async function rawGet(key: string): Promise<unknown> {
  return await new Promise<unknown>((resolve) => {
    const req = indexedDB.open('SmartBillDB');
    req.onupgradeneeded = () => {  };
    req.onsuccess = () => {
      const db = req.result;
      try {
        const tx = db.transaction('store', 'readonly');
        const get = tx.objectStore('store').get(key);
        get.onsuccess = () => { resolve(get.result ?? null); db.close(); };
        get.onerror = () => { resolve(null); db.close(); };
      } catch {
        resolve(null);
        db.close();
      }
    };
    req.onerror = () => resolve(null);
  });
}

function isEnvelope(v: unknown): boolean {
  return !!v && typeof v === 'object' && !Array.isArray(v) &&
    (v as { __sbe?: number }).__sbe === 1;
}

async function makeAesKey(): Promise<CryptoKey> {
  return crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

async function dropDb(): Promise<void> {
  __resetIdbForTests();
  await new Promise<void>((resolve) => {
    const req = indexedDB.deleteDatabase('SmartBillDB');
    req.onsuccess = () => resolve();
    req.onerror = () => resolve();
    req.onblocked = () => resolve();
  });
}

const NEW_EXACT_KEYS = [
  'smartbill_prerestore_snapshot',
  'smartbill_backup_passphrase',
  'smartbill_api_keys_v2',
  'smartbill_api_keys',
  'smartbill_active_draft',
  'smartbill_scanned_drafts',
];
const NEW_PREFIX_KEYS = [
  'smartbill_fy_archive_index',
  'smartbill_fy_archive_2024-25',
  'smartbill_gst_payments_c1',
  'smartbill_rcm_c1',
  'smartbill_rcm_si_counter_c1',
  'smartbill_itc_c1',
  'smartbill_irn_c1',
  'smartbill_eway_c1',
];

beforeEach(async () => {
  vi.restoreAllMocks();
  await dropDb();
  resetDataEncryption();
});

afterEach(async () => {
  resetDataEncryption();
  vi.restoreAllMocks();
});

describe('isSensitiveKvKey — the v1.0.42 scope expansion', () => {
  it('matches every newly scoped exact key', () => {
    for (const key of NEW_EXACT_KEYS) {
      expect(isSensitiveKvKey(key)).toBe(true);
    }
  });

  it('matches the new prefixes (FY archive incl. index, gst payments, rcm, itc, irn, eway)', () => {
    for (const key of NEW_PREFIX_KEYS) {
      expect(isSensitiveKvKey(key)).toBe(true);
    }
    expect(isSensitiveKvKey('smartbill_advance_receipts_c1')).toBe(true);
    expect(isSensitiveKvKey('smartbill_vouchers_c1')).toBe(true);
  });

  it('leaves NON-sensitive keys (and the Blob-valued attachments) out of scope', () => {
    expect(isSensitiveKvKey('smartbill_animations')).toBe(false);
    expect(isSensitiveKvKey('smartbill_active_company')).toBe(false);
    expect(isSensitiveKvKey('smartbill_atrest_scope_version')).toBe(false);
    expect(isSensitiveKvKey('smartbill_attachment_abc123')).toBe(false);
  });
});

describe('envelope at rest + transparent reads for the new keys', () => {
  it('stores every newly scoped key as an envelope and reads it back transparently', async () => {
    const key = await makeAesKey();
    installDataEncryptionKey(key);
    const samples: Array<[string, unknown]> = [
      ['smartbill_prerestore_snapshot', { savedAt: 1, json: '{"companies":{}}' }],
      ['smartbill_backup_passphrase', 'correct horse battery staple'],
      ['smartbill_api_keys_v2', { gemini: ['AIza-example'], mistral: [] }],
      ['smartbill_api_keys', { gemini: ['legacy-key'] }],
      ['smartbill_active_draft', { id: 'draft-1', items: [] }],
      ['smartbill_scanned_drafts', [{ id: 'scan-1' }, { id: 'scan-2' }]],
      ['smartbill_fy_archive_index', [{ year: '2024-25' }]],
      ['smartbill_fy_archive_2024-25', { year: '2024-25', ledger: [] }],
      ['smartbill_gst_payments_c1', { challans: [] }],
      ['smartbill_rcm_c1', { entries: [] }],
      ['smartbill_rcm_si_counter_c1', 42],
      ['smartbill_itc_c1', { worksheet: true }],
      ['smartbill_irn_c1', { irn: 'abc' }],
      ['smartbill_eway_c1', { ewayBillNo: 'E1' }],
      ['smartbill_advance_receipts_c1', { receipts: [] }],
      ['smartbill_vouchers_c1', { vouchers: [] }],
    ];
    for (const [k, v] of samples) {
      await idb.set(k, v);
    }
    for (const [k, v] of samples) {
      const raw = await rawGet(k);
      expect(isEnvelope(raw)).toBe(true);
      const back = await idb.get(k);
      expect(back).toEqual(v);
    }
  });

  it('locked reads return null for the newly scoped keys (no key installed)', async () => {
    const key = await makeAesKey();
    installDataEncryptionKey(key);
    await idb.set('smartbill_backup_passphrase', 'secret-pass');
    await idb.set('smartbill_itc_c1', { worksheet: true });
    markDataEncryptionLocked();
    expect(await idb.get('smartbill_backup_passphrase')).toBeNull();
    expect(await idb.get('smartbill_itc_c1')).toBeNull();
  });
});

describe('ensureAtRestScopeCurrent — one-time scope migration', () => {
  it('migrates plaintext legacy keys once and stamps the marker (idempotent)', async () => {
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});
    await idb.set('smartbill_backup_passphrase', 'legacy-pass');
    await idb.set('smartbill_itc_c1', { legacy: true });
    await idb.set('smartbill_api_keys_v2', { gemini: ['k1'] });
    await idb.set('smartbill_animations', true); 
    expect(await getAtRestScopeVersion()).toBe(0);

    const key = await makeAesKey();
    installDataEncryptionKey(key);
    await ensureAtRestScopeCurrent(key);
    expect(
      infoSpy.mock.calls.some(args => String(args[0]).includes('at-rest scope 0 → ')),
    ).toBe(true);
    expect(
      infoSpy.mock.calls.some(args => String(args[0]).includes('at-rest migration → encrypted')),
    ).toBe(true);

    expect(isEnvelope(await rawGet('smartbill_backup_passphrase'))).toBe(true);
    expect(isEnvelope(await rawGet('smartbill_itc_c1'))).toBe(true);
    expect(isEnvelope(await rawGet('smartbill_api_keys_v2'))).toBe(true);
    expect(await rawGet('smartbill_animations')).toBe(true);

    expect(await idb.get('smartbill_backup_passphrase')).toBe('legacy-pass');
    expect(await idb.get('smartbill_itc_c1')).toEqual({ legacy: true });

    expect(await getAtRestScopeVersion()).toBe(AT_REST_SCOPE_VERSION);
    expect(await idb.get(AT_REST_SCOPE_VERSION_KEY)).toBe(AT_REST_SCOPE_VERSION);
    const infoCallsAfterFirst = infoSpy.mock.calls.length;
    await ensureAtRestScopeCurrent(key);
    expect(infoSpy.mock.calls.length).toBe(infoCallsAfterFirst);
    expect(isEnvelope(await rawGet(AT_REST_SCOPE_VERSION_KEY))).toBe(false);
    infoSpy.mockRestore();
  });

  it('is a no-op when the marker is already current (fresh unlock)', async () => {
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});
    const key = await makeAesKey();
    installDataEncryptionKey(key);
    await idb.set(AT_REST_SCOPE_VERSION_KEY, AT_REST_SCOPE_VERSION);
    await ensureAtRestScopeCurrent(key);
    expect(
      infoSpy.mock.calls.some(args => String(args[0]).includes('at-rest scope')),
    ).toBe(false);
    infoSpy.mockRestore();
  });
});
