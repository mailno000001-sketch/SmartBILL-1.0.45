import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  idb,
  invoicesStore,
  installDataEncryptionKey,
  resetDataEncryption,
  __resetIdbForTests,
  engageOrphanedCiphertextGuard,
  isOrphanedCiphertextGuardEngaged,
  encryptedDataExistsAtRest,
} from '@/services/idb';
import { APP_LOCK_STORAGE_KEY } from '@/services/appLock';
import type { Invoice } from '@/types';

function makeInvoice(id: string): Invoice {
  return {
    id,
    transactionType: 'sale',
    invoiceNumber: `INV-${id}`,
    currency: 'INR',
    date: '2025-06-10',
    items: [],
  } as unknown as Invoice;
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

beforeEach(async () => {
  localStorage.removeItem(APP_LOCK_STORAGE_KEY); 
  await dropDb();
});

afterEach(async () => {
  await dropDb();
});

describe('orphaned-ciphertext guard (v1.0.42 item 1.4)', () => {
  it('detects envelope companies values + encrypted invoice records at rest', async () => {
    expect(await encryptedDataExistsAtRest()).toBe(false); 

    const key = await makeAesKey();
    installDataEncryptionKey(key);
    await idb.set('smartbill_companies', { c1: { id: 'c1', name: 'Encrypted Co' } });
    await invoicesStore.save(makeInvoice('i1'), 'c1');
    resetDataEncryption();

    expect(await encryptedDataExistsAtRest()).toBe(true);
  });

  it('envelopes + missing config: ZERO writes to smartbill_companies and invoices', async () => {
    const key = await makeAesKey();
    installDataEncryptionKey(key);
    await idb.set('smartbill_companies', { c1: { id: 'c1', name: 'Encrypted Co' } });
    await invoicesStore.save(makeInvoice('i1'), 'c1');
    resetDataEncryption();

    expect(await encryptedDataExistsAtRest()).toBe(true);
    engageOrphanedCiphertextGuard();
    expect(isOrphanedCiphertextGuardEngaged()).toBe(true);

    await expect(idb.set('smartbill_companies', { default: { id: 'default', name: 'My Business' } })).rejects.toThrow(/missing or damaged/i);
    await expect(invoicesStore.save(makeInvoice('i2'), 'c1')).rejects.toThrow(/missing or damaged/i);
    await expect(invoicesStore.saveBatch([makeInvoice('i2')], 'c1')).rejects.toThrow(/missing or damaged/i);

    installDataEncryptionKey(key);
    const companies = await idb.get<{ c1?: { id: string; name: string } }>('smartbill_companies');
    expect(companies?.c1?.name).toBe('Encrypted Co');
    const loaded = await invoicesStore.loadByCompany('c1');
    expect(loaded.map((i) => i.id)).toEqual(['i1']);
  });

  it('plain data + missing config: the app works as before (fail-open only without ciphertext)', async () => {
    await idb.set('smartbill_companies', { c1: { id: 'c1', name: 'Plain Co' } });
    await invoicesStore.save(makeInvoice('i1'), 'c1');

    expect(await encryptedDataExistsAtRest()).toBe(false);
    expect(isOrphanedCiphertextGuardEngaged()).toBe(false);

    await expect(idb.set('smartbill_companies', { c1: { id: 'c1', name: 'Plain Co v2' } })).resolves.toBeUndefined();
    await expect(invoicesStore.save(makeInvoice('i2'), 'c1')).resolves.toBeUndefined();
    const companies = await idb.get<{ c1?: { id: string; name: string } }>('smartbill_companies');
    expect(companies?.c1?.name).toBe('Plain Co v2');
    const loaded = await invoicesStore.loadByCompany('c1');
    expect(loaded.map((i) => i.id).sort()).toEqual(['i1', 'i2']);
  });
});
