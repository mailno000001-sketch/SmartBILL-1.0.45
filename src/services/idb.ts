
import type { Invoice } from '@/types';
import { markSyncDataDirtyIfTracked, noteInvoiceStoreWrite } from './syncCore';
import { aesGcmDecrypt, aesGcmEncrypt, type AesGcmEnvelope } from './crypto';

const DB_NAME = 'SmartBillDB';
const DB_VERSION = 3;

let dbInstance: IDBDatabase | null = null;

type DataEncryptionMode = 'off' | 'locked' | 'on';
let dataEncryptionMode: DataEncryptionMode = 'off';
let dataEncryptionKey: CryptoKey | null = null;

let _orphanedCiphertextGuard = false;

export function engageOrphanedCiphertextGuard(): void {
  _orphanedCiphertextGuard = true;
  console.warn('[idb] orphaned-ciphertext guard ENGAGED — writes to sensitive keys and the invoices store are refused until the lock settings or a backup are restored.');
}

export function isOrphanedCiphertextGuardEngaged(): boolean {
  return _orphanedCiphertextGuard;
}

export async function encryptedDataExistsAtRest(): Promise<boolean> {
  try {
    if (isKvEnvelope(await rawKvGet('smartbill_companies'))) return true;
  } catch {
  }
  try {
    const all = await getAllInvoiceRecords();
    if (all.some((r) => isEncryptedInvoiceRecord(r))) return true;
  } catch {
  }
  return false;
}

const SENSITIVE_KV_EXACT_KEYS: ReadonlySet<string> = new Set([
  'smartbill_companies',
  'smartbill_reminder_webhook',
  'smartbill_expenses',
  'smartbill_audit_log',
  'smartbill_2b_recon_state',
  'smartbill_prerestore_snapshot',
  'smartbill_backup_passphrase',
  'smartbill_api_keys_v2',
  'smartbill_api_keys',
  'smartbill_active_draft',
  'smartbill_scanned_drafts',
]);

const SENSITIVE_KV_KEY_PREFIXES: readonly string[] = [
  'smartbill_advance_receipts_',
  'smartbill_vouchers_',
  'smartbill_fy_archive_',
  'smartbill_gst_payments_',
  'smartbill_rcm_',
  'smartbill_itc_',
  'smartbill_irn_',
  'smartbill_eway_',
];

export const SENSITIVE_KV_KEYS: ReadonlySet<string> = SENSITIVE_KV_EXACT_KEYS;

export function isSensitiveKvKey(key: string): boolean {
  return SENSITIVE_KV_EXACT_KEYS.has(key) ||
    SENSITIVE_KV_KEY_PREFIXES.some(p => key.startsWith(p));
}

export function isDataEncryptionActive(): boolean {
  return dataEncryptionMode !== 'off';
}

export function getDataEncryptionKey(): CryptoKey | null {
  return dataEncryptionKey;
}

export function installDataEncryptionKey(key: CryptoKey): void {
  dataEncryptionKey = key;
  dataEncryptionMode = 'on';
  console.info('[idb] at-rest data encryption ACTIVE — companies + invoices stores + expenses/audit-log/2B-recon/advance-receipts/vouchers KV keys are now encrypted at rest.');
}

export function markDataEncryptionLocked(): void {
  dataEncryptionKey = null;
  dataEncryptionMode = 'locked';
}

export function resetDataEncryption(): void {
  dataEncryptionKey = null;
  dataEncryptionMode = 'off';
}

interface KvEnvelope {
  __sbe: 1;
  iv: Uint8Array;
  ct: Uint8Array;
}

function isKvEnvelope(v: unknown): v is KvEnvelope {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const e = v as Partial<KvEnvelope>;
  return e.__sbe === 1 &&
    ArrayBuffer.isView(e.iv) && (e.iv as Uint8Array).length > 0 &&
    ArrayBuffer.isView(e.ct) && (e.ct as Uint8Array).length > 0;
}

async function encryptKvValue(key: CryptoKey, value: unknown): Promise<KvEnvelope> {
  const json = JSON.stringify(value === undefined ? null : value);
  const { iv, ct } = await aesGcmEncrypt(key, new TextEncoder().encode(json));
  return { __sbe: 1, iv, ct };
}

async function decryptKvValue<T>(key: CryptoKey, envelope: KvEnvelope): Promise<T | null> {
  const bytes = await aesGcmDecrypt(key, envelope.iv, envelope.ct);
  const parsed = JSON.parse(new TextDecoder().decode(bytes));
  return parsed === undefined || parsed === null ? null : (parsed as T);
}

async function postProcessKvRead<T>(key: string, raw: unknown): Promise<T | null> {
  if (!isSensitiveKvKey(key)) {
    return (raw === undefined || raw === null ? null : raw) as T | null;
  }
  if (raw === undefined || raw === null) return null;
  if (!isKvEnvelope(raw)) return raw as T; 
  if (dataEncryptionMode === 'on' && dataEncryptionKey) {
    try {
      return await decryptKvValue<T>(dataEncryptionKey, raw);
    } catch (e) {
      console.warn(`[idb] get("${key}"): envelope decryption failed (tampered or wrong key) — returning null.`, e instanceof Error ? e.message : e);
      return null;
    }
  }
  console.warn(`[idb] get("${key}"): value is encrypted at rest and no session key is installed (locked).`);
  return null;
}

async function prepareKvWrite(key: string, value: unknown): Promise<{ ok: true; value: unknown } | { ok: false; reason: 'orphaned' | 'locked' }> {
  if (isSensitiveKvKey(key) && _orphanedCiphertextGuard) {
    console.warn(`[idb] set("${key}") REFUSED: encrypted data exists at rest but the App Lock settings are missing or damaged — restore the lock settings or a backup before writing.`);
    return { ok: false, reason: 'orphaned' };
  }
  if (!isSensitiveKvKey(key)) return { ok: true, value };
  if (dataEncryptionMode === 'off') return { ok: true, value };
  if (dataEncryptionMode !== 'on' || !dataEncryptionKey) {
    console.warn(`[idb] set("${key}") REFUSED: data encryption is active but no session key is installed (locked) — refusing to persist plaintext.`);
    return { ok: false, reason: 'locked' };
  }
  return { ok: true, value: await encryptKvValue(dataEncryptionKey, value) };
}

export interface EncryptedInvoiceRecord {
  id: string;
  companyId: string;
  enc: AesGcmEnvelope;
}

export type AnyInvoiceStoreRecord = InvoiceStoreRecord | EncryptedInvoiceRecord;

function isEncryptedInvoiceRecord(r: unknown): r is EncryptedInvoiceRecord {
  if (!r || typeof r !== 'object') return false;
  const e = (r as Partial<EncryptedInvoiceRecord>).enc;
  return !!e && typeof e === 'object' &&
    ArrayBuffer.isView((e as Partial<AesGcmEnvelope>).iv) && (e as Partial<AesGcmEnvelope>).iv!.length > 0 &&
    ArrayBuffer.isView((e as Partial<AesGcmEnvelope>).ct);
}

async function buildInvoiceRecord(
  invoice: Invoice,
  id: string,
  companyId: string,
): Promise<AnyInvoiceStoreRecord> {
  if (_orphanedCiphertextGuard) {
    throw new Error(`invoicesStore write refused: encrypted data exists at rest but the App Lock settings are missing or damaged (invoice ${id}).`);
  }
  if (dataEncryptionMode === 'on' && dataEncryptionKey) {
    const { iv, ct } = await aesGcmEncrypt(dataEncryptionKey, new TextEncoder().encode(JSON.stringify(invoice)));
    return { id, companyId, enc: { iv, ct } };
  }
  if (dataEncryptionMode === 'locked') {
    throw new Error(`invoicesStore write refused: data encryption is active but the session is locked (invoice ${id}).`);
  }
  return { id, companyId, invoice } as InvoiceStoreRecord;
}

async function decryptInvoiceRecords(records: AnyInvoiceStoreRecord[]): Promise<Invoice[]> {
  const out: Invoice[] = [];
  for (const r of records) {
    if (!r || typeof r !== 'object') continue;
    if (isEncryptedInvoiceRecord(r)) {
      if (dataEncryptionMode === 'on' && dataEncryptionKey) {
        try {
          out.push(JSON.parse(new TextDecoder().decode(await aesGcmDecrypt(dataEncryptionKey, r.enc.iv, r.enc.ct))) as Invoice);
        } catch (e) {
          console.warn(`[idb] invoicesStore: skipping record ${r.id} — envelope decryption failed (tampered or wrong key).`, e instanceof Error ? e.message : e);
        }
      } else {
        console.warn(`[idb] invoicesStore: skipping encrypted record ${r.id} — no session key installed (locked).`);
      }
    } else {
      const legacy = r as InvoiceStoreRecord;
      if (legacy.invoice) out.push(legacy.invoice);
    }
  }
  return out;
}

let staleDbCleaned = false;

type PendingWrite = {
  key: string;
  value: unknown;
  registeredAt: number;
  flushAction?: (_value: unknown) => Promise<void> | void;
};
const pendingWrites = new Map<string, PendingWrite>();
const CRASH_STASH_KEY = 'smartbill_crash_stash';
const CRASH_STASH_MAX_KEYS = 32; 

let _lastRegisteredAt = 0;
export function registerPendingWrite(key: string, value: unknown, flushAction?: (_value: unknown) => Promise<void> | void): number {
  const registeredAt = Math.max(Date.now(), _lastRegisteredAt + 1);
  _lastRegisteredAt = registeredAt;
  pendingWrites.set(key, { key, value, registeredAt, flushAction });
  return registeredAt;
}

const CRASH_STASH_EXCLUDED_KEYS: ReadonlySet<string> = new Set([
  'smartbill_api_keys_v2',
  'smartbill_api_keys',
]);
export function markFlushed(key: string, registeredAt?: number) {
  if (registeredAt !== undefined) {
    const current = pendingWrites.get(key);
    if (current && current.registeredAt === registeredAt) {
      clearCrashStashEntry(key, current.value);
      pendingWrites.delete(key);
    }
  } else {
    const current = pendingWrites.get(key);
    if (current) clearCrashStashEntry(key, current.value);
    pendingWrites.delete(key);
  }
}

function clearCrashStashEntry(key: string, flushedValue: unknown) {
  if (typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(CRASH_STASH_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!(key in parsed)) return;
    if (JSON.stringify(parsed[key]) !== JSON.stringify(flushedValue)) return;
    delete parsed[key];
    if (Object.keys(parsed).length === 0) {
      window.localStorage.removeItem(CRASH_STASH_KEY);
    } else {
      window.localStorage.setItem(CRASH_STASH_KEY, JSON.stringify(parsed));
    }
  } catch {  }
}

export function flushPendingToIdb(): Promise<void[]> {
  const entries = Array.from(pendingWrites.values());
  if (entries.length === 0) return Promise.resolve([]);
  return Promise.all(
    entries.map((entry) => {
      const write = entry.flushAction
        ? Promise.resolve().then(() => entry.flushAction!(entry.value))
        : idb.set(entry.key, entry.value);
      return write.then(() => markFlushed(entry.key, entry.registeredAt));
    }),
  ).catch(() => []);
}

export function mirrorPendingToLocalStorage() {
  if (typeof window === 'undefined') return;
  if (pendingWrites.size === 0) return;
  try {
    const stash: Record<string, unknown> = {};
    let count = 0;
    for (const entry of Array.from(pendingWrites.values()).reverse()) {
      if (CRASH_STASH_EXCLUDED_KEYS.has(entry.key)) continue;
      if (isSensitiveKvKey(entry.key) && dataEncryptionMode !== 'off') continue;
      if (entry.flushAction) continue;
      stash[entry.key] = entry.value;
      if (++count >= CRASH_STASH_MAX_KEYS) break;
    }
    let merged = stash;
    try {
      const existing = window.localStorage.getItem(CRASH_STASH_KEY);
      if (existing) {
        const parsed = JSON.parse(existing) as Record<string, unknown>;
        merged = { ...parsed, ...stash };
      }
    } catch {  }
    window.localStorage.setItem(CRASH_STASH_KEY, JSON.stringify(merged));
  } catch (e) {
    console.warn('[idb] crash-stash mirror failed:', e);
  }
}

export async function reconcileCrashStash() {
  if (typeof window === 'undefined') return;
  let raw: string | null = null;
  try { raw = window.localStorage.getItem(CRASH_STASH_KEY); } catch { return; }
  if (!raw) return;
  try {
    const stash = JSON.parse(raw) as Record<string, unknown>;
    const safeKeys = Object.keys(stash).filter(k => !['__proto__', 'constructor', 'prototype'].includes(k));
    if (safeKeys.length === 0) {
      window.localStorage.removeItem(CRASH_STASH_KEY);
      return;
    }
    const safeStash: Record<string, unknown> = {};
    safeKeys.forEach(k => { safeStash[k] = stash[k]; });
    await idb.setBatch(safeStash);
    window.localStorage.removeItem(CRASH_STASH_KEY);
    console.info(`[idb] reconciled ${safeKeys.length} crash-stashed writes into IDB.`);
  } catch (e) {
    console.warn('[idb] crash-stash reconcile failed:', e);
    try {
      window.localStorage.setItem('smartbill_crash_stash_failed', raw);
      window.localStorage.removeItem(CRASH_STASH_KEY);
    } catch {  }
  }
}

let getDBPromise: Promise<IDBDatabase> | null = null;
export const getDB = (): Promise<IDBDatabase> => {
  if (dbInstance) return Promise.resolve(dbInstance);
  if (getDBPromise) return getDBPromise;
  getDBPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = (e: IDBVersionChangeEvent) => {
      const db = (e.target as IDBOpenDBRequest).result;
      const oldVersion = e.oldVersion || 0;
      if (oldVersion < 1) {
        if (!db.objectStoreNames.contains('store')) db.createObjectStore('store');
      }
      if (oldVersion < 2) {
        if (!db.objectStoreNames.contains('invoices')) {
          const s = db.createObjectStore('invoices', { keyPath: 'id' });
          s.createIndex('companyId', 'companyId', { unique: false });
          s.createIndex('invoiceNumber', 'invoiceNumber', { unique: false });
          s.createIndex('date', 'date', { unique: false });
          s.createIndex('buyerName', 'buyerName', { unique: false });
          s.createIndex('transactionType', 'transactionType', { unique: false });
          s.createIndex('companyId_date', ['companyId', 'date'], { unique: false });
          s.createIndex('companyId_invoiceNumber', ['companyId', 'invoiceNumber'], { unique: false });
        }
        if (!db.objectStoreNames.contains('parties')) {
          const s = db.createObjectStore('parties', { keyPath: 'id' });
          s.createIndex('companyId', 'companyId', { unique: false });
          s.createIndex('name', 'name', { unique: false });
          s.createIndex('gstNo', 'gstNo', { unique: false });
        }
        if (!db.objectStoreNames.contains('products')) {
          const s = db.createObjectStore('products', { keyPath: 'id' });
          s.createIndex('companyId', 'companyId', { unique: false });
          s.createIndex('description', 'description', { unique: false });
          s.createIndex('hsn', 'hsn', { unique: false });
        }
        if (!db.objectStoreNames.contains('companies')) db.createObjectStore('companies', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('templates')) {
          const s = db.createObjectStore('templates', { keyPath: 'id' });
          s.createIndex('companyId', 'companyId', { unique: false });
        }
        if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
      }
      if (oldVersion < 3) {
        const upgradeTx = request.transaction;
        const store = upgradeTx?.objectStore('invoices');
        if (store && store.indexNames.contains('companyId_invoiceNumber')) {
          const existing = store.index('companyId_invoiceNumber');
          if (existing.unique) {
            store.deleteIndex('companyId_invoiceNumber');
            store.createIndex('companyId_invoiceNumber', ['companyId', 'invoiceNumber'], { unique: false });
          }
        }
      }
    };
    request.onsuccess = (e) => {
      dbInstance = (e.target as IDBOpenDBRequest).result;
      dbInstance.onversionchange = () => {
        dbInstance?.close();
        dbInstance = null;
      };

      if (!staleDbCleaned) {
        staleDbCleaned = true;
        try {
          const databases = (indexedDB as unknown as {
            databases?: () => Promise<{ name: string }[]>;
          }).databases;
          if (typeof databases === 'function') {
            databases
              .call(indexedDB)
              .then((list) => {
                if (Array.isArray(list) && list.some((d) => d && d.name === 'smartbill-db')) {
                  try {
                    indexedDB.deleteDatabase('smartbill-db');
                    console.info('[idb] deleted stale leftover database "smartbill-db" (v1 migration artifact).');
                  } catch {
                  }
                }
              })
              .catch(() => {
              });
          }
        } catch {
        }
      }

      resolve(dbInstance);
    };
    request.onerror = (e) => { getDBPromise = null; reject((e.target as IDBOpenDBRequest).error); };
    request.onblocked = () => {
      getDBPromise = null;
      reject(new Error('Database upgrade blocked. Please close other SmartBILL tabs and try again.'));
    };
  });
  getDBPromise = getDBPromise.then(db => { getDBPromise = null; return db; }).catch(err => { getDBPromise = null; throw err; });
  return getDBPromise;
};

export const idb = {
  get: async <T = unknown>(key: string): Promise<T | null> => {
    try {
      const db = await getDB();
      const raw = await new Promise<unknown>((resolve) => {
        if (!db.objectStoreNames.contains('store')) return resolve(null);
        const tx = db.transaction('store', 'readonly');
        const req = tx.objectStore('store').get(key);
        req.onsuccess = () => resolve(req.result === undefined ? null : req.result);
        req.onerror = () => {
          console.warn(`[idb] get("${key}") failed:`, req.error?.message || req.error);
          resolve(null);
        };
        tx.onabort = () => {
          console.warn(`[idb] get("${key}") aborted:`, tx.error?.message || tx.error);
          resolve(null);
        };
      });
      return await postProcessKvRead<T>(key, raw);
    } catch (e) {
      console.warn(`[idb] get("${key}") threw:`, e instanceof Error ? e.message : e);
      return null;
    }
  },
  set: async (key: string, value: unknown): Promise<void> => {
    try {
      const prepared = await prepareKvWrite(key, value);
      if (!prepared.ok) {
        throw new Error(
          prepared.reason === 'orphaned'
            ? `Write to "${key}" refused — encrypted data exists at rest but the App Lock settings are missing or damaged. Restore the lock settings or a backup before writing.`
            : `Write to "${key}" refused — data encryption is active and this session is locked.`,
        );
      }
      const db = await getDB();
      return new Promise((resolve, reject) => {
        if (!db.objectStoreNames.contains('store')) return reject(new Error('Store missing'));
        const tx = db.transaction('store', 'readwrite');
        tx.objectStore('store').put(prepared.value, key);
        tx.oncomplete = () => {
          resolve();
          markSyncDataDirtyIfTracked(key);
        };
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error || new Error('Transaction aborted'));
      });
    } catch (e) {
      console.error(`[idb] set("${key}") failed:`, e instanceof Error ? e.message : e);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('smartbill-idb-write-failed', {
          detail: { key, error: e instanceof Error ? e.message : String(e) }
        }));
      }
      throw e;
    }
  },
  getBatch: async <T = unknown>(keys: string[]): Promise<Record<string, T | null>> => {
    if (!keys.length) return {};
    const db = await getDB();
    const raw = await new Promise<Record<string, unknown>>((resolve, reject) => {
      if (!db.objectStoreNames.contains('store')) return reject(new Error('Store missing'));
      const tx = db.transaction('store', 'readonly');
      const store = tx.objectStore('store');
      const result: Record<string, unknown> = {};
      let completed = 0;
      const checkComplete = () => { if (++completed === keys.length) resolve(result); };
      keys.forEach(key => {
        const req = store.get(key);
        req.onsuccess = () => { result[key] = req.result === undefined ? null : req.result; checkComplete(); };
        req.onerror = () => { result[key] = null; checkComplete(); };
      });
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('Transaction aborted'));
    });
    const out: Record<string, T | null> = {};
    for (const key of keys) {
      out[key] = await postProcessKvRead<T>(key, raw[key] === undefined ? null : raw[key]);
    }
    return out;
  },
  getAllKeys: async (prefix?: string): Promise<string[]> => {
    const db = await getDB();
    return new Promise((resolve, reject) => {
      if (!db.objectStoreNames.contains('store')) return reject(new Error('Store missing'));
      const tx = db.transaction('store', 'readonly');
      const req = tx.objectStore('store').getAllKeys();
      req.onsuccess = () => {
        const keys = (req.result as IDBValidKey[]).map(k => String(k));
        resolve(prefix ? keys.filter(k => k.startsWith(prefix)) : keys);
      };
      req.onerror = () => reject(req.error);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('Transaction aborted'));
    });
  },
  delete: async (key: string): Promise<void> => {
    const db = await getDB();
    return new Promise((resolve, reject) => {
      if (!db.objectStoreNames.contains('store')) return reject(new Error('Store missing'));
      const tx = db.transaction('store', 'readwrite');
      tx.objectStore('store').delete(key);
      tx.oncomplete = () => {
        resolve();
        markSyncDataDirtyIfTracked(key);
      };
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('Transaction aborted'));
    });
  },
  setBatch: async (entries: Record<string, unknown>): Promise<void> => {
    const keys = Object.keys(entries);
    if (!keys.length) return;
    const toPut: Record<string, unknown> = {};
    for (const key of keys) {
      const prepared = await prepareKvWrite(key, entries[key]);
      if (prepared.ok) toPut[key] = prepared.value;
    }
    const putKeys = Object.keys(toPut);
    if (!putKeys.length) return;
    const db = await getDB();
    return new Promise((resolve, reject) => {
      if (!db.objectStoreNames.contains('store')) return reject(new Error('Store missing'));
      const tx = db.transaction('store', 'readwrite');
      putKeys.forEach(key => tx.objectStore('store').put(toPut[key], key));
      tx.oncomplete = () => {
        resolve();
        for (const key of putKeys) markSyncDataDirtyIfTracked(key);
      };
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('Transaction aborted'));
    });
  },
  clear: async (): Promise<void> => {
    const db = await getDB();
    return new Promise((resolve, reject) => {
      if (!db.objectStoreNames.contains('store')) return reject(new Error('Store missing'));
      const tx = db.transaction('store', 'readwrite');
      tx.objectStore('store').clear();
      tx.oncomplete = () => {
        resolve();
        for (const key of ['smartbill_companies', 'smartbill_expenses', 'smartbill_audit_log']) {
          markSyncDataDirtyIfTracked(key);
        }
      };
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('Transaction aborted'));
    });
  },
  base64ToBlob: (base64: string, mime: string): Blob => {
    const byteChars = atob(base64);
    const byteNumbers = new Array(byteChars.length);
    for (let i = 0; i < byteChars.length; i++) byteNumbers[i] = byteChars.charCodeAt(i);
    return new Blob([new Uint8Array(byteNumbers)], { type: mime });
  },
  setBlob: async (key: string, blob: Blob): Promise<void> => {
    const db = await getDB();
    return new Promise((resolve, reject) => {
      if (!db.objectStoreNames.contains('store')) return reject(new Error('Store missing'));
      const tx = db.transaction('store', 'readwrite');
      tx.objectStore('store').put(blob, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('Transaction aborted'));
    });
  },
  getBlob: async (key: string): Promise<Blob | null> => {
    try {
      const db = await getDB();
      return new Promise((resolve) => {
        if (!db.objectStoreNames.contains('store')) return resolve(null);
        const tx = db.transaction('store', 'readonly');
        const req = tx.objectStore('store').get(key);
        req.onsuccess = () => resolve(req.result instanceof Blob ? req.result : null);
        req.onerror = () => resolve(null);
        tx.onabort = () => resolve(null);
      });
    } catch {
      return null;
    }
  },
};

export const fallbackMainCompression = (
  file: File,
  isForThumbnail: boolean
): Promise<{ base64: string; mime: string }> => {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timeoutId = setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error('Main thread image compression timed out.'));
      }
    }, 15000);
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        if (settled) return;
        try {
          const canvas = document.createElement('canvas');
          let { width, height } = img;
          const maxWidth = isForThumbnail ? 400 : 2200;
          if (width > maxWidth || height > maxWidth) {
            if (width > height) {
              height = (height / width) * maxWidth;
              width = maxWidth;
            } else {
              width = (width / height) * maxWidth;
              height = maxWidth;
            }
          }
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            settled = true;
            clearTimeout(timeoutId);
            return reject(new Error('Failed to get canvas context'));
          }
          ctx.drawImage(img, 0, 0, width, height);
          const dataUrl = canvas.toDataURL('image/jpeg', isForThumbnail ? 0.7 : 0.9);
          settled = true;
          clearTimeout(timeoutId);
          resolve({ base64: dataUrl.split(',')[1], mime: 'image/jpeg' });
        } catch (err: unknown) {
          settled = true;
          clearTimeout(timeoutId);
          const e = err as { message?: string } | null | undefined;
          reject(new Error('Image processing failed on main thread: ' + (e?.message || String(err))));
        }
      };
      img.onerror = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timeoutId);
        reject(new Error('Main thread image load failed'));
      };
      img.src = e.target?.result as string;
    };
    reader.onerror = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutId);
      reject(new Error('Main thread file read failed'));
    };
    reader.readAsDataURL(file);
  });
};

export const getBase64WithSmartCompression = async (
  file: File,
  isForThumbnail = false
): Promise<{ base64: string; mime: string }> => {
  const mime = file.type || (file.name.endsWith('.pdf') ? 'application/pdf' : 'application/octet-stream');
  if (!mime.startsWith('image/')) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () =>
        resolve({ base64: (reader.result as string).split(',')[1], mime });
      reader.onerror = () => reject(new Error('File reading failed'));
      reader.readAsDataURL(file);
    });
  }
  if (typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined') {
    try {
      return await compressWithWorker(file, isForThumbnail);
    } catch (err) {
      console.warn('[image-compression] Worker failed, falling back to main thread:', err);
      return fallbackMainCompression(file, isForThumbnail);
    }
  }
  return fallbackMainCompression(file, isForThumbnail);
};

export const LOGO_FIT_MAX_WIDTH = 500;
export const LOGO_FIT_MAX_HEIGHT = 200;

export const computeLogoFitDimensions = (
  width: number,
  height: number,
  maxWidth: number = LOGO_FIT_MAX_WIDTH,
  maxHeight: number = LOGO_FIT_MAX_HEIGHT,
): { width: number; height: number } => {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return { width: 0, height: 0 };
  }
  const scale = Math.min(1, maxWidth / width, maxHeight / height);
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
};

export const prepareLogoForInvoice = async (
  file: File,
): Promise<{ base64: string; mime: string } | null> => {
  if (file.type === 'image/svg+xml') return null;
  let objUrl: string | null = null;
  try {
    const img = await new Promise<HTMLImageElement | null>((resolve) => {
      const image = new Image();
      objUrl = URL.createObjectURL(file);
      image.onload = () => resolve(image);
      image.onerror = () => resolve(null);
      image.src = objUrl;
    });
    if (!img) return null;
    const { width: fitW, height: fitH } = computeLogoFitDimensions(
      img.naturalWidth || img.width,
      img.naturalHeight || img.height,
    );
    if (!fitW || !fitH) return null;
    const canvas = document.createElement('canvas');
    canvas.width = fitW;
    canvas.height = fitH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, fitW, fitH);
    const alphaCapable = file.type === 'image/png' || file.type === 'image/webp' || file.type === 'image/gif';
    const mime = alphaCapable ? 'image/png' : 'image/jpeg';
    const dataUrl = canvas.toDataURL(mime, 0.92);
    const base64 = dataUrl.split(',')[1];
    if (!base64) return null;
    return { base64, mime };
  } catch {
    return null;
  } finally {
    if (objUrl) URL.revokeObjectURL(objUrl);
  }
};

export const extractDominantColor = async (
  dataUrl: string,
): Promise<string | null> => {
  if (!dataUrl.startsWith('data:image/')) return null;
  try {
    const img = await new Promise<HTMLImageElement | null>((resolve) => {
      const image = new Image();
      const timer = setTimeout(() => resolve(null), 2500);
      image.onload = () => { clearTimeout(timer); resolve(image); };
      image.onerror = () => { clearTimeout(timer); resolve(null); };
      image.src = dataUrl;
    });
    if (!img) return null;
    const W = 48, H = 48;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, W, H);
    const { data } = ctx.getImageData(0, 0, W, H);
    const BUCKETS = 24;
    const weights = new Array<number>(BUCKETS).fill(0);
    const rSums = new Array<number>(BUCKETS).fill(0);
    const gSums = new Array<number>(BUCKETS).fill(0);
    const bSums = new Array<number>(BUCKETS).fill(0);
    let colorfulPixels = 0;
    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3];
      if (a < 128) continue;
      const r = data[i], g = data[i + 1], b = data[i + 2];
      const max = Math.max(r, g, b), min = Math.min(r, g, b);
      if (min > 235) continue; 
      const sat = max === 0 ? 0 : (max - min) / max;
      if (sat < 0.12) continue; 
      colorfulPixels++;
      let hue: number;
      if (max === r) hue = 60 * (((g - b) / (max - min)) % 6);
      else if (max === g) hue = 60 * ((b - r) / (max - min) + 2);
      else hue = 60 * ((r - g) / (max - min) + 4);
      if (hue < 0) hue += 360;
      const bucket = Math.min(BUCKETS - 1, Math.floor(hue / (360 / BUCKETS)));
      const weight = sat * (a / 255);
      weights[bucket] += weight;
      rSums[bucket] += r * weight;
      gSums[bucket] += g * weight;
      bSums[bucket] += b * weight;
    }
    if (colorfulPixels === 0) return null; 
    let best = 0;
    for (let i = 1; i < BUCKETS; i++) if (weights[i] > weights[best]) best = i;
    if (weights[best] <= 0) return null;
    const w = weights[best];
    const r = Math.round(rSums[best] / w);
    const g = Math.round(gSums[best] / w);
    const b = Math.round(bSums[best] / w);
    const part = (v: number) => v.toString(16).padStart(2, '0');
    return `#${part(r)}${part(g)}${part(b)}`;
  } catch {
    return null;
  }
};

function compressWithWorker(file: File, isForThumbnail: boolean): Promise<{ base64: string; mime: string }> {
  const worker = getPooledImageWorker();
  if (!worker) return Promise.reject(new Error('Worker unavailable'));
  const reqId = ++_imageWorkerReqId;
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      const entry = _imageWorkerPending.get(reqId);
      if (entry) {
        _imageWorkerPending.delete(reqId);
        reject(new Error('Worker compression timed out (15s)'));
      }
    }, 15000);
    _imageWorkerPending.set(reqId, { resolve, reject, timeout });
    try {
      worker.postMessage({ file, isForThumbnail, reqId });
    } catch (err) {
      clearTimeout(timeout);
      _imageWorkerPending.delete(reqId);
      reject(err);
    }
  });
}

let _pooledImageWorker: Worker | null = null;
let _pooledImageWorkerIdleTimer: ReturnType<typeof setTimeout> | null = null;
let _imageWorkerReqId = 0;
const _imageWorkerPending = new Map<number, { resolve: (_v: { base64: string; mime: string }) => void; reject: (_e: unknown) => void; timeout: ReturnType<typeof setTimeout> }>();

function getPooledImageWorker(): Worker | null {
  if (typeof Worker === 'undefined') return null;
  if (!_pooledImageWorker) {
    try {
      _pooledImageWorker = new Worker(new URL('./image-compression-worker.ts', import.meta.url));
      _pooledImageWorker.onmessage = (e: MessageEvent) => {
        const reqId = e.data?.reqId as number | undefined;
        if (reqId === undefined) {
          const firstKey = _imageWorkerPending.keys().next().value;
          const first = firstKey !== undefined ? _imageWorkerPending.get(firstKey) : undefined;
          if (first) {
            clearTimeout(first.timeout);
            _imageWorkerPending.delete(firstKey!);
            if (e.data.error) first.reject(new Error(e.data.error));
            else first.resolve({ base64: e.data.base64, mime: e.data.mime });
          }
          return;
        }
        const entry = _imageWorkerPending.get(reqId);
        if (!entry) return; 
        clearTimeout(entry.timeout);
        _imageWorkerPending.delete(reqId);
        if (e.data.error) entry.reject(new Error(e.data.error));
        else entry.resolve({ base64: e.data.base64, mime: e.data.mime });
      };
      _pooledImageWorker.onerror = (err) => {
        for (const [reqId, entry] of _imageWorkerPending) {
          clearTimeout(entry.timeout);
          entry.reject(err instanceof Error ? err : new Error('Image worker crashed'));
          _imageWorkerPending.delete(reqId);
        }
        try { _pooledImageWorker?.terminate(); } catch {  }
        _pooledImageWorker = null;
      };
    } catch {
      _pooledImageWorker = null;
      return null;
    }
  }
  if (_pooledImageWorkerIdleTimer) { clearTimeout(_pooledImageWorkerIdleTimer); _pooledImageWorkerIdleTimer = null; }
  _pooledImageWorkerIdleTimer = setTimeout(() => {
    for (const [, entry] of _imageWorkerPending) {
      clearTimeout(entry.timeout);
      try { entry.reject(new Error('Image worker terminated (idle)')); } catch {  }
    }
    _imageWorkerPending.clear();
    try { _pooledImageWorker?.terminate(); } catch {  }
    _pooledImageWorker = null;
    _pooledImageWorkerIdleTimer = null;
  }, 30_000);
  return _pooledImageWorker;
}

export interface InvoiceStoreRecord {
  id: string;
  companyId: string;
  invoice: Invoice;
}

async function _withInvoicesStore<T>(
  mode: 'readonly' | 'readwrite',
  fn: (_store: IDBObjectStore) => IDBRequest<T> | Promise<T> | void,
): Promise<T> {
  const db = await getDB();
  if (!db.objectStoreNames.contains('invoices')) {
    throw new Error('invoices object store missing — DB upgrade required');
  }
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction('invoices', mode);
    const store = tx.objectStore('invoices');
    let result: T;
    Promise.resolve(fn(store)).then(r => { if (r !== undefined) result = r as T; }).catch(reject);
    tx.oncomplete = () => resolve(result!);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Transaction aborted'));
  });
}

export const invoicesStore = {
  save: async (inv: Invoice & { _v?: number }, companyId: string): Promise<void> => {
    if (!inv?.id) throw new Error('invoicesStore.save: inv.id required');
    const { _totals, _v, ...persisted } = inv as Invoice & { _totals?: unknown; _v?: number };
    void _totals; void _v;
    const record = await buildInvoiceRecord(persisted as Invoice, inv.id, companyId);
    await _withInvoicesStore('readwrite', store => { store.put(record); });
    noteInvoiceStoreWrite();
  },

  saveBatch: async (invoices: Array<Invoice & { _v?: number }>, companyId: string): Promise<void> => {
    const ids = new Set<string>();
    const records: AnyInvoiceStoreRecord[] = [];
    for (const inv of invoices) {
      if (!inv?.id) continue;
      ids.add(inv.id);
      const { _totals, _v, ...persisted } = inv as Invoice & { _totals?: unknown; _v?: number };
      void _totals; void _v;
      records.push(await buildInvoiceRecord(persisted as Invoice, inv.id, companyId));
    }
    try {
      await _withInvoicesStore<void>('readwrite', store => {
        for (const rec of records) store.put(rec);
        const staleIds: IDBValidKey[] = [];
        const cursorReq = store.index('companyId').openKeyCursor(IDBKeyRange.only(companyId));
        cursorReq.onsuccess = () => {
          const cursor = cursorReq.result;
          if (cursor) {
            if (!ids.has(cursor.primaryKey as string)) staleIds.push(cursor.primaryKey);
            cursor.continue();
          } else {
            for (const k of staleIds) store.delete(k);
          }
        };
      });
    } catch (err) {
      const errName = (err as { name?: string } | null)?.name;
      if (errName !== 'ConstraintError' && errName !== 'InvalidStateError' && errName !== 'DataError') throw err;
      for (const rec of records) {
        try {
          await _withInvoicesStore('readwrite', store => {
            store.put(rec);
          });
        } catch (invErr) {
          console.warn(`[idb] invoicesStore.saveBatch fallback: skipping record ${rec.id} — unique-index or record error:`, invErr);
        }
      }
      await _withInvoicesStore<void>('readwrite', store => {
        const staleIds: IDBValidKey[] = [];
        const cursorReq = store.index('companyId').openKeyCursor(IDBKeyRange.only(companyId));
        cursorReq.onsuccess = () => {
          const cursor = cursorReq.result;
          if (cursor) {
            if (!ids.has(cursor.primaryKey as string)) staleIds.push(cursor.primaryKey);
            cursor.continue();
          } else {
            for (const k of staleIds) store.delete(k);
          }
        };
      });
      console.warn('[idb] invoicesStore.saveBatch: transaction failed (' + errName + ') — recovered via per-invoice writes; any skipped records were warned above.');
    }
    noteInvoiceStoreWrite();
  },

  loadByCompany: async (companyId: string): Promise<Invoice[]> => {
    const db = await getDB();
    if (!db.objectStoreNames.contains('invoices')) return [];
    const rawRecords = await new Promise<AnyInvoiceStoreRecord[]>((resolve, reject) => {
      const tx = db.transaction('invoices', 'readonly');
      const idx = tx.objectStore('invoices').index('companyId');
      const req = idx.getAll(companyId);
      req.onsuccess = () => resolve((req.result || []) as AnyInvoiceStoreRecord[]);
      req.onerror = () => reject(req.error);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('Transaction aborted'));
    });
    const invoices = await decryptInvoiceRecords(rawRecords);
    invoices.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    return invoices;
  },

  countByCompany: async (companyId: string): Promise<number> => {
    const db = await getDB();
    if (!db.objectStoreNames.contains('invoices')) return 0;
    return new Promise<number>((resolve, reject) => {
      const tx = db.transaction('invoices', 'readonly');
      const idx = tx.objectStore('invoices').index('companyId');
      const req = idx.count(companyId);
      req.onsuccess = () => resolve(req.result || 0);
      req.onerror = () => reject(req.error);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('Transaction aborted'));
    });
  },

  delete: async (id: string): Promise<void> => {
    await _withInvoicesStore('readwrite', store => { store.delete(id); });
    noteInvoiceStoreWrite();
  },

  deleteByCompany: async (companyId: string): Promise<void> => {
    const db = await getDB();
    if (!db.objectStoreNames.contains('invoices')) return;
    const attachmentIdsToDelete = new Set<string>();
    try {
      const rawRecords = await new Promise<AnyInvoiceStoreRecord[]>((resolve, reject) => {
        const tx = db.transaction('invoices', 'readonly');
        const idx = tx.objectStore('invoices').index('companyId');
        const req = idx.getAll(companyId);
        req.onsuccess = () => resolve((req.result || []) as AnyInvoiceStoreRecord[]);
        req.onerror = () => reject(req.error);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error || new Error('Transaction aborted'));
      });
      const invoices = await decryptInvoiceRecords(rawRecords);
      for (const inv of invoices) {
        if (Array.isArray(inv.attachments)) {
          for (const att of inv.attachments) {
            if (att && typeof att.id === 'string') attachmentIdsToDelete.add(att.id);
          }
        }
      }
    } catch (e) {
      console.warn(`[idb] deleteByCompany("${companyId}"): attachment pre-pass failed — attachment blobs may orphan:`, e instanceof Error ? e.message : e);
    }
    return new Promise<void>((resolve, reject) => {
      const storeNames = db.objectStoreNames.contains('store') ? ['invoices', 'store'] : ['invoices'];
      const tx = db.transaction(storeNames, 'readwrite');
      const idx = tx.objectStore('invoices').index('companyId');
      const cursorReq = idx.openKeyCursor(IDBKeyRange.only(companyId));
      const toDelete: IDBValidKey[] = [];
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (cursor) {
          toDelete.push(cursor.primaryKey);
          cursor.continue();
        } else {
          for (const k of toDelete) tx.objectStore('invoices').delete(k);
          if (db.objectStoreNames.contains('store')) {
            for (const attId of attachmentIdsToDelete) {
              tx.objectStore('store').delete(`smartbill_attachment_${attId}`);
            }
          }
        }
      };
      tx.oncomplete = () => {
        resolve();
        noteInvoiceStoreWrite();
      };
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('Transaction aborted'));
    });
  },
};

export const factoryReset = async (): Promise<void> => {
  try {
    const db = await getDB();
    await new Promise<void>((resolve, reject) => {
      const storeNames = Array.from(db.objectStoreNames);
      if (storeNames.length === 0) { resolve(); return; }
      const tx = db.transaction(storeNames, 'readwrite');
      for (const name of storeNames) {
        tx.objectStore(name).clear();
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('Transaction aborted'));
    });

    if (typeof window !== 'undefined' && window.localStorage) {
      const keysToRemove: string[] = [];
      for (let i = 0; i < window.localStorage.length; i++) {
        const key = window.localStorage.key(i);
        if (key && key.startsWith('smartbill_')) keysToRemove.push(key);
      }
      keysToRemove.forEach(k => { try { window.localStorage.removeItem(k); } catch {  } });
    }

    try { localStorage.removeItem(CRASH_STASH_KEY); } catch {  }

    if (dbInstance) {
      try { dbInstance.close(); } catch {  }
      dbInstance = null;
    }
    window.location.reload();
  } catch (err) {
    console.error('Factory reset failed', err);
    throw err;
  }
};

export interface StorageEstimateResult {
  supported: boolean;
  quota: number;
  usage: number;
  ratio: number;
}
export async function estimateStorage(): Promise<StorageEstimateResult> {
  if (typeof navigator === 'undefined' || !navigator.storage?.estimate) {
    return { supported: false, quota: 0, usage: 0, ratio: 0 };
  }
  try {
    const { quota = 0, usage = 0 } = await navigator.storage.estimate();
    return { supported: true, quota, usage, ratio: quota > 0 ? usage / quota : 0 };
  } catch {
    return { supported: false, quota: 0, usage: 0, ratio: 0 };
  }
}

export async function requestPersistentStorage(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) {
    return false;
  }
  try {
    if (await navigator.storage.persisted()) return true;
    const granted = await navigator.storage.persist();
    if (granted) {
      console.info('[idb] persistent storage granted — SmartBILL data is protected from browser eviction.');
    } else {
      console.info('[idb] persistent storage not granted (browser policy). Data remains best-effort — exports are recommended.');
    }
    return granted;
  } catch (e) {
    console.warn('[idb] persistent storage request failed:', e instanceof Error ? e.message : e);
    return false;
  }
}

export interface AtRestMigrationResult {
  kv: number;
  records: number;
  skipped: number;
}

function rawKvGetAllKeys(): Promise<string[]> {
  return new Promise<string[]>((resolve, reject) => {
    getDB().then((db) => {
      if (!db.objectStoreNames.contains('store')) return resolve([]);
      const tx = db.transaction('store', 'readonly');
      const req = tx.objectStore('store').getAllKeys();
      req.onsuccess = () => resolve((req.result as IDBValidKey[]).map(k => String(k)));
      req.onerror = () => reject(req.error);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('Transaction aborted'));
    }).catch(reject);
  });
}

async function collectSensitiveKvKeysOnDisk(): Promise<string[]> {
  try {
    const all = await rawKvGetAllKeys();
    return all.filter(isSensitiveKvKey);
  } catch {
    return [];
  }
}

function rawKvGet(key: string): Promise<unknown> {
  return new Promise<unknown>((resolve, reject) => {
    getDB().then((db) => {
      if (!db.objectStoreNames.contains('store')) return resolve(null);
      const tx = db.transaction('store', 'readonly');
      const req = tx.objectStore('store').get(key);
      req.onsuccess = () => resolve(req.result === undefined ? null : req.result);
      req.onerror = () => reject(req.error);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('Transaction aborted'));
    }).catch(reject);
  });
}

function rawKvPut(key: string, value: unknown): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    getDB().then((db) => {
      if (!db.objectStoreNames.contains('store')) return reject(new Error('Store missing'));
      const tx = db.transaction('store', 'readwrite');
      tx.objectStore('store').put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('Transaction aborted'));
    }).catch(reject);
  });
}

async function getAllInvoiceRecords(): Promise<AnyInvoiceStoreRecord[]> {
  const db = await getDB();
  if (!db.objectStoreNames.contains('invoices')) return [];
  return new Promise<AnyInvoiceStoreRecord[]>((resolve, reject) => {
    const tx = db.transaction('invoices', 'readonly');
    const req = tx.objectStore('invoices').getAll();
    req.onsuccess = () => resolve((req.result || []) as AnyInvoiceStoreRecord[]);
    req.onerror = () => reject(req.error);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Transaction aborted'));
  });
}

async function putInvoiceRecords(records: AnyInvoiceStoreRecord[]): Promise<void> {
  if (!records.length) return;
  await _withInvoicesStore<void>('readwrite', store => {
    for (const rec of records) store.put(rec);
  });
}

async function decryptRecordToPlain(r: AnyInvoiceStoreRecord, key: CryptoKey): Promise<InvoiceStoreRecord | null> {
  if (!isEncryptedInvoiceRecord(r)) return r as InvoiceStoreRecord;
  try {
    const json = new TextDecoder().decode(await aesGcmDecrypt(key, r.enc.iv, r.enc.ct));
    return { id: r.id, companyId: r.companyId, invoice: JSON.parse(json) as Invoice };
  } catch {
    return null;
  }
}

export async function migrateStoresToEncrypted(key: CryptoKey): Promise<AtRestMigrationResult> {
  const result: AtRestMigrationResult = { kv: 0, records: 0, skipped: 0 };
  try {
    const keys = await collectSensitiveKvKeysOnDisk();
    for (const kvKey of keys) {
      try {
        const raw = await rawKvGet(kvKey);
        if (raw === null || raw === undefined) { result.skipped++; continue; }
        if (isKvEnvelope(raw)) { result.skipped++; continue; } 
        await rawKvPut(kvKey, await encryptKvValue(key, raw));
        result.kv++;
      } catch (e) {
        console.warn(`[idb] migrateStoresToEncrypted: KV pass failed for "${kvKey}" (already-rewritten keys stay encrypted; next run finishes):`, e instanceof Error ? e.message : e);
      }
    }
  } catch (e) {
    console.warn('[idb] migrateStoresToEncrypted: KV keys pass failed (will not retry this session):', e instanceof Error ? e.message : e);
  }
  try {
    const all = await getAllInvoiceRecords();
    const toPut: AnyInvoiceStoreRecord[] = [];
    for (const r of all) {
      if (!r || typeof r !== 'object' || !r.id) continue;
      if (isEncryptedInvoiceRecord(r)) { result.skipped++; continue; }
      const legacy = r as InvoiceStoreRecord;
      if (!legacy.invoice) { result.skipped++; continue; }
      const { iv, ct } = await aesGcmEncrypt(key, new TextEncoder().encode(JSON.stringify(legacy.invoice)));
      toPut.push({ id: r.id, companyId: r.companyId, enc: { iv, ct } });
      result.records++;
    }
    await putInvoiceRecords(toPut);
  } catch (e) {
    console.warn('[idb] migrateStoresToEncrypted: invoice records pass failed (records already rewritten stay encrypted; next run finishes):', e instanceof Error ? e.message : e);
  }
  console.info(`[idb] at-rest migration → encrypted: kv=${result.kv} records=${result.records} skipped=${result.skipped}.`);
  return result;
}

export async function migrateStoresToPlaintext(key: CryptoKey): Promise<AtRestMigrationResult> {
  const result: AtRestMigrationResult = { kv: 0, records: 0, skipped: 0 };
  try {
    const keys = await collectSensitiveKvKeysOnDisk();
    for (const kvKey of keys) {
      try {
        const raw = await rawKvGet(kvKey);
        if (!isKvEnvelope(raw)) { if (raw !== null && raw !== undefined) result.skipped++; continue; }
        const plain = await decryptKvValue<unknown>(key, raw);
        await rawKvPut(kvKey, plain === null ? null : plain);
        result.kv++;
      } catch (e) {
        console.warn(`[idb] migrateStoresToPlaintext: KV pass failed for "${kvKey}" (envelope keys stay ciphertext — the transparent read path will surface null for them):`, e instanceof Error ? e.message : e);
      }
    }
  } catch (e) {
    console.warn('[idb] migrateStoresToPlaintext: KV keys pass failed:', e instanceof Error ? e.message : e);
  }
  try {
    const all = await getAllInvoiceRecords();
    const toPut: AnyInvoiceStoreRecord[] = [];
    for (const r of all) {
      if (!r || typeof r !== 'object' || !r.id) continue;
      if (!isEncryptedInvoiceRecord(r)) { result.skipped++; continue; }
      const plain = await decryptRecordToPlain(r, key);
      if (plain) { toPut.push(plain); result.records++; }
      else result.skipped++;
    }
    await putInvoiceRecords(toPut);
  } catch (e) {
    console.warn('[idb] migrateStoresToPlaintext: invoice records pass failed:', e instanceof Error ? e.message : e);
  }
  console.info(`[idb] at-rest migration → plaintext: kv=${result.kv} records=${result.records} skipped=${result.skipped}.`);
  return result;
}

export const AT_REST_SCOPE_VERSION_KEY = 'smartbill_atrest_scope_version';
export const AT_REST_SCOPE_VERSION = 2;

export async function getAtRestScopeVersion(): Promise<number> {
  const v = await idb.get<number>(AT_REST_SCOPE_VERSION_KEY);
  return typeof v === 'number' && v > 0 ? v : 0;
}

export async function ensureAtRestScopeCurrent(key: CryptoKey): Promise<void> {
  const current = await getAtRestScopeVersion();
  if (current >= AT_REST_SCOPE_VERSION) return;
  console.info(`[idb] at-rest scope ${current} → ${AT_REST_SCOPE_VERSION}: running the encrypt-in-place migration over the newly scoped keys.`);
  await migrateStoresToEncrypted(key);
  await idb.set(AT_REST_SCOPE_VERSION_KEY, AT_REST_SCOPE_VERSION);
  console.info(`[idb] at-rest scope migration complete (marker: ${AT_REST_SCOPE_VERSION}).`);
}

export async function rekeyEncryptedStores(oldKey: CryptoKey, newKey: CryptoKey): Promise<AtRestMigrationResult> {
  const result: AtRestMigrationResult = { kv: 0, records: 0, skipped: 0 };
  try {
    const keys = await collectSensitiveKvKeysOnDisk();
    for (const kvKey of keys) {
      try {
        const raw = await rawKvGet(kvKey);
        if (!isKvEnvelope(raw)) { if (raw !== null && raw !== undefined) result.skipped++; continue; }
        const plain = await decryptKvValue<unknown>(oldKey, raw);
        await rawKvPut(kvKey, await encryptKvValue(newKey, plain === null ? null : plain));
        result.kv++;
      } catch (e) {
        console.warn(`[idb] rekeyEncryptedStores: KV pass failed for "${kvKey}" (value left untouched):`, e instanceof Error ? e.message : e);
        result.skipped++;
      }
    }
  } catch (e) {
    console.warn('[idb] rekeyEncryptedStores: KV keys pass failed:', e instanceof Error ? e.message : e);
  }
  try {
    const all = await getAllInvoiceRecords();
    const toPut: AnyInvoiceStoreRecord[] = [];
    for (const r of all) {
      if (!r || typeof r !== 'object' || !r.id) continue;
      if (!isEncryptedInvoiceRecord(r)) { result.skipped++; continue; }
      const plain = await decryptRecordToPlain(r, oldKey);
      if (plain) {
        const { iv, ct } = await aesGcmEncrypt(newKey, new TextEncoder().encode(JSON.stringify(plain.invoice)));
        toPut.push({ id: r.id, companyId: r.companyId, enc: { iv, ct } });
        result.records++;
      } else {
        result.skipped++;
      }
    }
    await putInvoiceRecords(toPut);
  } catch (e) {
    console.warn('[idb] rekeyEncryptedStores: invoice records pass failed:', e instanceof Error ? e.message : e);
  }
  console.info(`[idb] at-rest rekey: kv=${result.kv} records=${result.records} skipped=${result.skipped}.`);
  return result;
}

export function __resetIdbForTests(): void {
  if (dbInstance) {
    try { dbInstance.close(); } catch {  }
    dbInstance = null;
  }
  getDBPromise = null;
  pendingWrites.clear();
  _orphanedCiphertextGuard = false;
  resetDataEncryption();
}
