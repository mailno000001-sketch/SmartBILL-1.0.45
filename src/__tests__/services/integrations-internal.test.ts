import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { _appendIdbArray } from '@/services/integrations/_internal';
import * as idbModule from '@/services/idb';
import { idb } from '@/services/idb';

const KEY = 'sb_test_append_internal';

beforeEach(async () => {
  await idb.delete(KEY);
});

afterEach(async () => {
  await idb.delete(KEY);
  vi.restoreAllMocks();
});

describe('_appendIdbArray (integrations/_internal.ts)', () => {
  it('creates the array when the key does not exist yet (get → undefined → [])', async () => {
    await _appendIdbArray(KEY, { n: 1 });
    const stored = await idb.get<Array<{ n: number }>>(KEY);
    expect(stored).toEqual([{ n: 1 }]);
  });

  it('appends to an existing array and preserves order', async () => {
    await idb.set(KEY, [{ n: 1 }, { n: 2 }]);
    await _appendIdbArray(KEY, { n: 3 });
    const stored = await idb.get<Array<{ n: number }>>(KEY);
    expect(stored).toEqual([{ n: 1 }, { n: 2 }, { n: 3 }]);
  });

  it('trims OLDEST-first (splice) when the result exceeds maxItems', async () => {
    await idb.set(KEY, [{ n: 1 }, { n: 2 }, { n: 3 }]);
    await _appendIdbArray(KEY, { n: 4 }, 3);
    const stored = await idb.get<Array<{ n: number }>>(KEY);
    expect(stored).toEqual([{ n: 2 }, { n: 3 }, { n: 4 }]);
  });

  it('does NOT trim when the result lands exactly at maxItems (length === cap)', async () => {
    await idb.set(KEY, [{ n: 1 }, { n: 2 }]);
    await _appendIdbArray(KEY, { n: 3 }, 3);
    const stored = await idb.get<Array<{ n: number }>>(KEY);
    expect(stored).toEqual([{ n: 1 }, { n: 2 }, { n: 3 }]);
  });

  it('does NOT trim when maxItems is 0 (maxItems > 0 false branch)', async () => {
    await idb.set(KEY, [{ n: 1 }, { n: 2 }]);
    await _appendIdbArray(KEY, { n: 3 }, 0);
    const stored = await idb.get<Array<{ n: number }>>(KEY);
    expect(stored).toEqual([{ n: 1 }, { n: 2 }, { n: 3 }]);
  });

  it('does NOT trim when maxItems is negative', async () => {
    await idb.set(KEY, [{ n: 1 }]);
    await _appendIdbArray(KEY, { n: 2 }, -5);
    const stored = await idb.get<Array<{ n: number }>>(KEY);
    expect(stored).toEqual([{ n: 1 }, { n: 2 }]);
  });

  it('rejects with "IDB store missing" when the DB has no "store" object store', async () => {
    const fakeDb = {
      objectStoreNames: { contains: vi.fn(() => false) },
    };
    const getDBSpy = vi.spyOn(idbModule, 'getDB').mockResolvedValue(fakeDb as never);
    try {
      await expect(_appendIdbArray(KEY, { n: 1 })).rejects.toThrow('IDB store missing');
      expect(fakeDb.objectStoreNames.contains).toHaveBeenCalledWith('store');
    } finally {
      getDBSpy.mockRestore();
    }
  });

  it('runs the get → push → put INSIDE one readwrite transaction (atomicity)', async () => {
    await idb.set(KEY, [{ n: 1 }]);
    const db = await idbModule.getDB();
    const txSpy = vi.spyOn(db, 'transaction');
    try {
      await _appendIdbArray(KEY, { n: 2 });
      expect(txSpy).toHaveBeenCalledTimes(1);
      expect(txSpy).toHaveBeenCalledWith('store', 'readwrite');
      const stored = await idb.get<Array<{ n: number }>>(KEY);
      expect(stored).toEqual([{ n: 1 }, { n: 2 }]);
    } finally {
      txSpy.mockRestore();
    }
  });

  it('resolves once the transaction completes (tx.oncomplete)', async () => {
    let resolved = false;
    const p = _appendIdbArray(KEY, { n: 1 }).then(() => { resolved = true; });
    expect(resolved).toBe(false);
    await p;
    const stored = await idb.get<Array<{ n: number }>>(KEY);
    expect(stored).toEqual([{ n: 1 }]);
  });
});
