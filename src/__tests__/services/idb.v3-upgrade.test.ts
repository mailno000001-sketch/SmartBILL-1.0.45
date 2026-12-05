import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  getDB,
  invoicesStore,
  installDataEncryptionKey,
  resetDataEncryption,
  migrateStoresToPlaintext,
  __resetIdbForTests,
} from '@/services/idb';
import type { Invoice } from '@/types';

function makeInvoice(overrides: Partial<Invoice> = {}): Invoice {
  const base: Invoice = {
    id: 'inv-1',
    transactionType: 'sale',
    invoiceNumber: 'INV-001',
    currency: 'INR',
    date: '2025-06-10',
    dueDate: '',
    sellerName: 'Seller',
    sellerAddress: '',
    sellerGst: '',
    sellerPan: '',
    sellerUdyam: '',
    buyerName: 'Buyer',
    buyerAddress: '',
    buyerGst: '',
    buyerPan: '',
    buyerUdyam: '',
    poNumber: '',
    placeOfSupply: '27-Maharashtra',
    modeOfTransport: '',
    vehicleNo: '',
    ewayBillNo: '',
    reverseCharge: 'No',
    items: [],
    discount: 0,
    discountType: 'flat',
    insurance: 0,
    packingCharges: 0,
    tcsRate: 0,
    tcsType: 'percentage',
    tdsRate: 0,
    roundOffMode: 'nearest',
    lockTotal: false,
    lockedGrandTotal: '',
    amountPaid: 0,
    gstInclusive: false,
    supplyType: 'independent',
    isExport: false,
    isImport: false,
    notes: '',
    bankDetails: '',
    terms: '',
    logo: null,
    attachments: [],
    fields: { placeOfSupply: false, modeOfTransport: false, insurance: false, tcs: false, discount: false, pan: false, udyam: false, tds: false },
    columns: { hsn: false, cgst: false, sgst: false, igst: false, unit: false },
    templateId: null,
    sellerStateCode: '27',
    buyerStateCode: '27',
  } as unknown as Invoice;
  return { ...base, ...overrides } as Invoice;
}

async function dropDb(): Promise<void> {
  __resetIdbForTests();
  await new Promise<void>((resolve, reject) => {
    const req = indexedDB.deleteDatabase('SmartBillDB');
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
    req.onblocked = () => resolve();
  });
}

async function createV2Database(seed: Invoice[], companyId: string): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const req = indexedDB.open('SmartBillDB', 2);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('store')) db.createObjectStore('store');
      if (!db.objectStoreNames.contains('invoices')) {
        const s = db.createObjectStore('invoices', { keyPath: 'id' });
        s.createIndex('companyId', 'companyId', { unique: false });
        s.createIndex('invoiceNumber', 'invoiceNumber', { unique: false });
        s.createIndex('date', 'date', { unique: false });
        s.createIndex('buyerName', 'buyerName', { unique: false });
        s.createIndex('transactionType', 'transactionType', { unique: false });
        s.createIndex('companyId_date', ['companyId', 'date'], { unique: false });
        s.createIndex('companyId_invoiceNumber', ['companyId', 'invoiceNumber'], { unique: true });
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      if (seed.length === 0) { db.close(); resolve(); return; }
      const tx = db.transaction('invoices', 'readwrite');
      for (const inv of seed) {
        const { _totals, _v, ...persisted } = inv as Invoice & { _totals?: unknown; _v?: number };
        void _totals; void _v;
        tx.objectStore('invoices').put({ id: inv.id, companyId, invoice: persisted });
      }
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); reject(tx.error); };
      tx.onabort = () => { db.close(); reject(tx.error || new Error('seed tx aborted')); };
    };
    req.onerror = () => reject(req.error);
  });
}

async function putDirectV2(records: Array<{ id: string; companyId: string; invoiceNumber: string }>): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const req = indexedDB.open('SmartBillDB', 2);
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction('invoices', 'readwrite');
      for (const r of records) {
        tx.objectStore('invoices').put({
          id: r.id,
          companyId: r.companyId,
          invoiceNumber: r.invoiceNumber,
          invoice: makeInvoice({ id: r.id, invoiceNumber: r.invoiceNumber, transactionType: 'purchase' }),
        });
      }
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); reject(tx.error || new Error('put tx failed')); };
      tx.onabort = () => { db.close(); reject(tx.error || new Error('put tx aborted')); };
    };
    req.onerror = () => reject(req.error);
  });
}

async function makeAesKey(): Promise<CryptoKey> {
  return crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

beforeEach(dropDb);
afterEach(dropDb);

describe('DB v3 upgrade — non-unique companyId_invoiceNumber (v1.0.42 item 1.2)', () => {
  it('v2→v3 upgrade keeps every record and rebuilds the index non-unique', async () => {
    const seed = [
      makeInvoice({ id: 'r1', invoiceNumber: 'INV-001' }),
      makeInvoice({ id: 'r2', invoiceNumber: 'INV-002' }),
      makeInvoice({ id: 'r3', transactionType: 'purchase', invoiceNumber: 'PO-001', sellerName: 'Alpha Traders' }),
    ];
    await createV2Database(seed, 'c1');

    const db = await getDB(); 
    expect(db.version).toBe(3);

    const tx = db.transaction('invoices', 'readonly');
    const store = tx.objectStore('invoices');
    expect(store.indexNames.contains('companyId_invoiceNumber')).toBe(true);
    expect(store.index('companyId_invoiceNumber').unique).toBe(false);

    const loaded = await invoicesStore.loadByCompany('c1');
    expect(loaded.map(i => i.id).sort()).toEqual(['r1', 'r2', 'r3']);
    expect(loaded.map(i => i.invoiceNumber).sort()).toEqual(['INV-001', 'INV-002', 'PO-001']);
  });

  it('the OLD v2 unique index rejected duplicate numbers; v3 accepts them (regression proof)', async () => {
    await createV2Database([], 'c1');
    await putDirectV2([{ id: 'r1', companyId: 'c1', invoiceNumber: 'PO-001' }]);
    await expect(
      putDirectV2([{ id: 'r2', companyId: 'c1', invoiceNumber: 'PO-001' }]),
    ).rejects.toThrow();

    const db = await getDB();
    expect(db.version).toBe(3);
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('invoices', 'readwrite');
      tx.objectStore('invoices').put({
        id: 'r3',
        companyId: 'c1',
        invoiceNumber: 'PO-001',
        invoice: makeInvoice({ id: 'r3', invoiceNumber: 'PO-001', transactionType: 'purchase' }),
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('put tx failed'));
      tx.onabort = () => reject(tx.error || new Error('put tx aborted'));
    });
  });

  it('two suppliers with the same number both save after the v3 upgrade', async () => {
    await createV2Database([], 'c1');
    await getDB(); 

    await invoicesStore.save(
      makeInvoice({ id: 'p1', transactionType: 'purchase', invoiceNumber: 'SUP/001', sellerName: 'Alpha Traders', sellerGst: '27AAAAA0000A1Z5' }),
      'c1',
    );
    await invoicesStore.save(
      makeInvoice({ id: 'p2', transactionType: 'purchase', invoiceNumber: 'SUP/001', sellerName: 'Beta Industries', sellerGst: '29BBBBB0000B1Z2' }),
      'c1',
    );

    const loaded = await invoicesStore.loadByCompany('c1');
    expect(loaded.map(i => i.id).sort()).toEqual(['p1', 'p2']);
    expect(loaded.every(i => i.invoiceNumber === 'SUP/001')).toBe(true);
  });

  it('lock on → duplicate numbers stored → lock off: the decrypt-in-place migration completes', async () => {
    await getDB(); 
    const key = await makeAesKey();

    installDataEncryptionKey(key);
    await invoicesStore.save(makeInvoice({ id: 'e1', invoiceNumber: 'INV-001' }), 'c1');
    await invoicesStore.save(makeInvoice({ id: 'e2', invoiceNumber: 'INV-001' }), 'c1');

    resetDataEncryption();
    const result = await migrateStoresToPlaintext(key);
    expect(result.records).toBe(2);

    const loaded = await invoicesStore.loadByCompany('c1');
    expect(loaded.map(i => i.id).sort()).toEqual(['e1', 'e2']);
    expect(loaded.every(i => i.invoiceNumber === 'INV-001')).toBe(true);
  });
});
