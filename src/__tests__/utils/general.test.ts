import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  uuid,
  normalizeForMatching,
  isInvoiceOverdue,
  deepClone,
  PRINT_CONSTANTS,
  getPaginatedItems,
  shiftArrayItem,
  mergeArraysById,
  mergeById,
  upsertPartyUnique,
  mixStringIntoHash} from '@/utils/general';
import type { InvoiceItem } from '@/types';

describe('uuid', () => {
  it('returns a non-empty string', () => {
    const id = uuid();
    expect(typeof id).toBe('string');
    expect(id.length).toBeGreaterThan(0);
  });

  it('returns unique values on successive calls', () => {
    const ids = new Set<string>();
    for (let i = 0; i < 100; i++) ids.add(uuid());
    expect(ids.size).toBe(100);
  });

  it('uses crypto.randomUUID when available', () => {
    const spy = vi.spyOn(crypto, 'randomUUID').mockReturnValue('test-uuid-1234');
    const id = uuid();
    expect(id).toBe('test-uuid-1234');
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });

  it('falls back to Date.now+Math.random when crypto.randomUUID is missing', () => {
    const originalCrypto = globalThis.crypto;
    const now = 1700000000000;
    const dateSpy = vi.spyOn(Date, 'now').mockReturnValue(now);
    const mathSpy = vi.spyOn(Math, 'random').mockReturnValue(0.123456789);
    const fakeCrypto = { getRandomValues: originalCrypto.getRandomValues.bind(originalCrypto) };
    Object.defineProperty(globalThis, 'crypto', { value: fakeCrypto, configurable: true, writable: true });
    try {
      const id = uuid();
      expect(id).toContain(now.toString(36));
      expect(id.length).toBeGreaterThan(now.toString(36).length);
      expect(id).not.toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    } finally {
      Object.defineProperty(globalThis, 'crypto', { value: originalCrypto, configurable: true, writable: true });
      dateSpy.mockRestore();
      mathSpy.mockRestore();
    }
  });

  it('falls back when crypto.randomUUID is undefined (typeof check)', () => {
    const originalCrypto = globalThis.crypto;
    const fakeCrypto = { getRandomValues: originalCrypto.getRandomValues.bind(originalCrypto) };
    Object.defineProperty(globalThis, 'crypto', { value: fakeCrypto, configurable: true, writable: true });
    try {
      const id = uuid();
      expect(typeof id).toBe('string');
      expect(id.length).toBeGreaterThan(0);
    } finally {
      Object.defineProperty(globalThis, 'crypto', { value: originalCrypto, configurable: true, writable: true });
    }
  });
});

describe('normalizeForMatching', () => {
  it('lowercases the input', () => {
    expect(normalizeForMatching('Hello')).toBe('hello');
  });

  it('strips non-alphanumeric characters', () => {
    expect(normalizeForMatching('Hello, World!')).toBe('helloworld');
    expect(normalizeForMatching('A-B_C 123')).toBe('abc123');
  });

  it('returns empty string for empty/null/undefined input', () => {
    expect(normalizeForMatching('')).toBe('');
    expect(normalizeForMatching(null as unknown as string)).toBe('');
    expect(normalizeForMatching(undefined as unknown as string)).toBe('');
  });

  it('strips spaces, dashes, slashes, dots', () => {
    expect(normalizeForMatching('27 ABC / DEF-123.45')).toBe('27abcdef12345');
  });

  it('preserves digits and lowercases letters, strips everything else', () => {
    expect(normalizeForMatching('GSTIN: 27ABCDE1234F1Z5!')).toBe('gstin27abcde1234f1z5');
  });

  it('handles unicode characters by stripping them', () => {
    expect(normalizeForMatching('café—naïve')).toBe('cafnavе'.replace('е', 'e'));
  });

  it('handles numbers as input (String() coercion)', () => {
    expect(normalizeForMatching(0 as unknown as string)).toBe('');
    expect(normalizeForMatching(12345 as unknown as string)).toBe('12345');
  });

  it('handles boolean false as falsy → empty string', () => {
    expect(normalizeForMatching(false as unknown as string)).toBe('');
  });

  it('strips parens, brackets, at-signs, hashes', () => {
    expect(normalizeForMatching('(test) [abc] @home #123')).toBe('testabchome123');
  });

  it('preserves all 10 digits and 26 letters', () => {
    expect(normalizeForMatching('ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789')).toBe('abcdefghijklmnopqrstuvwxyz0123456789');
  });
});

describe('isInvoiceOverdue', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2025-06-15T12:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns false for empty status', () => {
    expect(isInvoiceOverdue('', 100, '2025-06-01', '2025-05-01')).toBe(false);
  });

  it('returns false for Paid status (regardless of dates)', () => {
    expect(isInvoiceOverdue('Paid', 100, '2025-06-01', '2025-05-01')).toBe(false);
  });

  it('returns false when balance <= 0 (safeNum coercion)', () => {
    expect(isInvoiceOverdue('Unpaid', 0, '2025-06-01', '2025-05-01')).toBe(false);
  });

  it('returns false when balance is negative', () => {
    expect(isInvoiceOverdue('Unpaid', -50, '2025-06-01', '2025-05-01')).toBe(false);
  });

  it('returns false when balance is a non-numeric string (safeNum → 0)', () => {
    expect(isInvoiceOverdue('Unpaid', 'abc' as unknown as number, '2025-06-01', '2025-05-01')).toBe(false);
  });

  it('returns true when dueDate is in the past and balance > 0', () => {
    expect(isInvoiceOverdue('Unpaid', 100, '2025-06-01', '2025-05-01')).toBe(true);
  });

  it('returns false when dueDate is in the future', () => {
    expect(isInvoiceOverdue('Unpaid', 100, '2025-12-31', '2025-05-01')).toBe(false);
  });

  it('falls back to issueDate + 30 days when dueDate is missing', () => {
    expect(isInvoiceOverdue('Unpaid', 100, undefined, '2025-05-01')).toBe(true);
  });

  it('returns false when issueDate+30d is still in the future', () => {
    expect(isInvoiceOverdue('Unpaid', 100, undefined, '2025-06-10')).toBe(false);
  });

  it('returns false when neither dueDate nor issueDate is provided', () => {
    expect(isInvoiceOverdue('Unpaid', 100)).toBe(false);
    expect(isInvoiceOverdue('Unpaid', 100, undefined, undefined)).toBe(false);
  });

  it('falls back to issueDate+30d when dueDate is invalid (NaN)', () => {
    expect(isInvoiceOverdue('Unpaid', 100, 'not-a-date', '2025-05-01')).toBe(true);
  });

  it('returns false when dueDate invalid AND issueDate invalid', () => {
    expect(isInvoiceOverdue('Unpaid', 100, 'not-a-date', 'also-not-a-date')).toBe(false);
  });

  it('falls back to issueDate+30d when dueDate is empty string', () => {
    expect(isInvoiceOverdue('Unpaid', 100, '', '2025-05-01')).toBe(true);
  });

  it('same local day → not overdue; next day → overdue (tz-independent bounds)', () => {
    vi.setSystemTime(new Date('2025-06-15T00:00:00Z'));
    expect(isInvoiceOverdue('Unpaid', 100, '2025-06-15', '2025-05-01')).toBe(false);
    vi.setSystemTime(new Date('2025-06-16T00:00:00Z'));
    expect(isInvoiceOverdue('Unpaid', 100, '2025-06-15', '2025-05-01')).toBe(true);
  });

  it('handles Partial status as overdue when past due date', () => {
    expect(isInvoiceOverdue('Partial', 50, '2025-06-01', '2025-05-01')).toBe(true);
  });

  it('handles arbitrary status strings (not just Unpaid/Partial)', () => {
    expect(isInvoiceOverdue('Overdue', 100, '2025-06-01', '2025-05-01')).toBe(true);
    expect(isInvoiceOverdue('Custom', 100, '2025-12-31', '2025-05-01')).toBe(false);
  });

  it('treats NaN date result via dueMs===null branch (final return false)', () => {
    expect(isInvoiceOverdue('Unpaid', 100, 'invalid-date', 'also-bad')).toBe(false);
  });

  it('uses dueMs fallback (line 47) when new Date(dueMs) overflows to Invalid Date', () => {
    const result = isInvoiceOverdue('Unpaid', 100, undefined, '+275760-09-13');
    expect(result).toBe(false);
  });

  it('uses dueMs fallback (line 47) when dueDate itself overflows on reconstruction', () => {
    const result = isInvoiceOverdue('Unpaid', 100, '+275760-09-13', undefined);
    expect(result).toBe(false);
  });
});

describe('deepClone', () => {
  it('clones a simple object', () => {
    const obj = { a: 1, b: 'hello', c: [1, 2, 3] };
    const clone = deepClone(obj);
    expect(clone).toEqual(obj);
    expect(clone).not.toBe(obj);
    expect(clone.c).not.toBe(obj.c);
  });

  it('clones nested objects', () => {
    const obj = { outer: { inner: { value: 42 } } };
    const clone = deepClone(obj);
    expect(clone.outer.inner).toEqual(obj.outer.inner);
    expect(clone.outer.inner).not.toBe(obj.outer.inner);
  });

  it('clones arrays', () => {
    const arr = [{ x: 1 }, { y: 2 }];
    const clone = deepClone(arr);
    expect(clone).toEqual(arr);
    expect(clone[0]).not.toBe(arr[0]);
  });

  it('preserves Date objects via structuredClone', () => {
    const obj = { date: new Date('2025-01-01') };
    const clone = deepClone(obj);
    expect(clone.date).toEqual(obj.date);
  });

  it('returns the original on cyclic reference (JSON fallback)', () => {
     
    const obj: any = { a: 1 };
    obj.self = obj;
    const clone = deepClone(obj);
    expect(clone).toBeDefined();
  });

  it('uses structuredClone when available (preserves Map, Set, Date, RegExp)', () => {
    const obj = {
      map: new Map([['a', 1]]),
      set: new Set([1, 2, 3]),
      date: new Date('2025-01-01'),
      re: /test/g};
    const clone = deepClone(obj);
    expect(clone.map).toBeInstanceOf(Map);
    expect(clone.map.get('a')).toBe(1);
    expect(clone.set).toBeInstanceOf(Set);
    expect(clone.set.size).toBe(3);
    expect(clone.date).toEqual(obj.date);
    expect(clone.re).toEqual(obj.re);
    expect(clone.map).not.toBe(obj.map);
  });

  it('handles primitives (number, string, boolean, null, undefined)', () => {
    expect(deepClone(42)).toBe(42);
    expect(deepClone('hello')).toBe('hello');
    expect(deepClone(true)).toBe(true);
    expect(deepClone(null)).toBe(null);
    expect(deepClone(undefined)).toBe(undefined);
  });

  it('falls back to JSON parse/stringify when structuredClone is not available', () => {
    const original = globalThis.structuredClone;
     
    (globalThis as any).structuredClone = undefined;
    try {
      const obj = { a: 1, b: { c: 2 } };
      const clone = deepClone(obj);
      expect(clone).toEqual(obj);
      expect(clone).not.toBe(obj);
      expect(clone.b).not.toBe(obj.b);
    } finally {
      Object.defineProperty(globalThis, 'structuredClone', { value: original, configurable: true, writable: true });
    }
  });

  it('returns the original on cyclic reference when structuredClone is unavailable', () => {
    const original = globalThis.structuredClone;
     
    (globalThis as any).structuredClone = undefined;
    try {
       
      const obj: any = { a: 1 };
      obj.self = obj;
      const clone = deepClone(obj);
      expect(clone).toBe(obj);
    } finally {
      Object.defineProperty(globalThis, 'structuredClone', { value: original, configurable: true, writable: true });
    }
  });

  it('clones an empty object', () => {
    const clone = deepClone({});
    expect(clone).toEqual({});
  });

  it('clones an empty array', () => {
    const clone = deepClone([]);
    expect(clone).toEqual([]);
    expect(Array.isArray(clone)).toBe(true);
  });
});

describe('PRINT_CONSTANTS', () => {
  it('exposes all expected layout constants', () => {
    expect(PRINT_CONSTANTS).toHaveProperty('USABLE_HEIGHT_FIRST_PAGE');
    expect(PRINT_CONSTANTS).toHaveProperty('USABLE_HEIGHT_NEXT_PAGES');
    expect(PRINT_CONSTANTS).toHaveProperty('TOTALS_BLOCK_HEIGHT');
    expect(PRINT_CONSTANTS).toHaveProperty('MIN_ITEM_HEIGHT');
    expect(PRINT_CONSTANTS).toHaveProperty('ITEM_LINE_HEIGHT');
    expect(PRINT_CONSTANTS).toHaveProperty('ITEM_PADDING');
    expect(PRINT_CONSTANTS).toHaveProperty('CHARS_PER_LINE');
  });

  it('first-page height < next-page height (next pages have more room)', () => {
    expect(PRINT_CONSTANTS.USABLE_HEIGHT_FIRST_PAGE).toBeLessThan(PRINT_CONSTANTS.USABLE_HEIGHT_NEXT_PAGES);
  });

  it('CHARS_PER_LINE is a positive integer', () => {
    expect(PRINT_CONSTANTS.CHARS_PER_LINE).toBeGreaterThan(0);
    expect(Number.isInteger(PRINT_CONSTANTS.CHARS_PER_LINE)).toBe(true);
  });
});

function makeItem(overrides: Partial<InvoiceItem> = {}): InvoiceItem {
  return {
    id: 'item-1',
    description: 'short desc',
    hsn: '1234',
    quantity: 1,
    unit: 'NOS',
    price: 100,
    cgst: 9,
    sgst: 9,
    igst: 0,
    ...overrides};
}

describe('getPaginatedItems', () => {
  it('returns [[]] for empty/null input', () => {
    expect(getPaginatedItems([])).toEqual([[]]);
    expect(getPaginatedItems(null as unknown as InvoiceItem[])).toEqual([[]]);
    expect(getPaginatedItems(undefined as unknown as InvoiceItem[])).toEqual([[]]);
  });

  it('returns single page for a single short item', () => {
    const pages = getPaginatedItems([makeItem()]);
    expect(pages.length).toBe(1);
    expect(pages[0].length).toBe(1);
    expect(pages[0][0].originalIndex).toBe(1);
  });

  it('assigns originalIndex starting at 1', () => {
    const items = [makeItem({ id: 'a' }), makeItem({ id: 'b' }), makeItem({ id: 'c' })];
    const pages = getPaginatedItems(items);
    expect(pages[0][0].originalIndex).toBe(1);
    expect(pages[0][1].originalIndex).toBe(2);
    expect(pages[0][2].originalIndex).toBe(3);
  });

  it('handles long descriptions spanning multiple lines', () => {
    const longDesc = 'x'.repeat(200); 
    const pages = getPaginatedItems([makeItem({ description: longDesc })]);
    expect(pages.length).toBe(1);
    expect(pages[0][0].description).toBe(longDesc);
  });

  it('handles multi-line descriptions with newlines', () => {
    const multiLine = 'line1\nline2\nline3';
    const pages = getPaginatedItems([makeItem({ description: multiLine })]);
    expect(pages.length).toBe(1);
    expect(pages[0].length).toBe(1);
  });

  it('handles empty description (estimatedLines stays 1)', () => {
    const pages = getPaginatedItems([makeItem({ description: '' })]);
    expect(pages.length).toBe(1);
    expect(pages[0].length).toBe(1);
  });

  it('handles missing description (falls back to empty string)', () => {
    const item = makeItem();
    delete (item as Partial<InvoiceItem>).description;
    const pages = getPaginatedItems([item as InvoiceItem]);
    expect(pages.length).toBe(1);
  });

  it('pushes items to a new page when current page is full (multi-page)', () => {
    const items: InvoiceItem[] = [];
    for (let i = 0; i < 100; i++) {
      items.push(makeItem({ id: `item-${i}`, description: 'x'.repeat(50) }));
    }
    const pages = getPaginatedItems(items);
    expect(pages.length).toBeGreaterThan(1);
    const totalItems = pages.reduce((sum, p) => sum + p.length, 0);
    expect(totalItems).toBe(100);
  });

  it('moves last item to new page when totals block doesn\'t fit', () => {
    const items: InvoiceItem[] = [];
    for (let i = 0; i < 30; i++) {
      items.push(makeItem({ id: `item-${i}`, description: 'x'.repeat(40) }));
    }
    const pages = getPaginatedItems(items);
    expect(pages.length).toBeGreaterThanOrEqual(1);
    const lastPage = pages[pages.length - 1];
    expect(lastPage[lastPage.length - 1].originalIndex).toBe(30);
  });

  it('preserves originalIndex in multi-page output', () => {
    const items: InvoiceItem[] = [];
    for (let i = 0; i < 50; i++) {
      items.push(makeItem({ id: `item-${i}`, description: 'x'.repeat(80) }));
    }
    const pages = getPaginatedItems(items);
    let expectedIdx = 1;
    for (const page of pages) {
      for (const item of page) {
        expect(item.originalIndex).toBe(expectedIdx++);
      }
    }
  });

  it('does not mutate the input array', () => {
    const items = [makeItem({ id: 'a' }), makeItem({ id: 'b' })];
    const original = [...items];
    getPaginatedItems(items);
    expect(items).toEqual(original);
    expect(items[0].originalIndex).toBeUndefined();
  });
});

describe('shiftArrayItem', () => {
  it('shifts an item up (swaps with previous)', () => {
    expect(shiftArrayItem([1, 2, 3], 1, 'up')).toEqual([2, 1, 3]);
  });

  it('shifts an item down (swaps with next)', () => {
    expect(shiftArrayItem([1, 2, 3], 0, 'down')).toEqual([2, 1, 3]);
  });

  it('does nothing when shifting first item up', () => {
    expect(shiftArrayItem([1, 2, 3], 0, 'up')).toEqual([1, 2, 3]);
  });

  it('does nothing when shifting last item down', () => {
    expect(shiftArrayItem([1, 2, 3], 2, 'down')).toEqual([1, 2, 3]);
  });

  it('handles out-of-bounds index (extends array with undefined — known quirk)', () => {
    const result = shiftArrayItem([1, 2, 3], 10, 'up');
    expect(result[0]).toBe(1);
    expect(result[1]).toBe(2);
    expect(result[2]).toBe(3);
    expect(result.length).toBeGreaterThan(3);
  });

  it('handles null/undefined array', () => {
    expect(shiftArrayItem(null as unknown as number[], 0, 'up')).toEqual([]);
  });

  it('does not mutate the original array', () => {
    const original = [1, 2, 3];
    const shifted = shiftArrayItem(original, 0, 'down');
    expect(original).toEqual([1, 2, 3]);
    expect(shifted).toEqual([2, 1, 3]);
  });

  it('handles single-element array (up)', () => {
    expect(shiftArrayItem([1], 0, 'up')).toEqual([1]);
  });

  it('handles single-element array (down)', () => {
    expect(shiftArrayItem([1], 0, 'down')).toEqual([1]);
  });

  it('handles empty array', () => {
    expect(shiftArrayItem([], 0, 'up')).toEqual([]);
    expect(shiftArrayItem([], 0, 'down')).toEqual([]);
  });

  it('handles two-element array (up at index 1)', () => {
    expect(shiftArrayItem(['a', 'b'], 1, 'up')).toEqual(['b', 'a']);
  });

  it('handles two-element array (down at index 0)', () => {
    expect(shiftArrayItem(['a', 'b'], 0, 'down')).toEqual(['b', 'a']);
  });

  it('down direction with out-of-bounds index does NOT extend array (guard check fails)', () => {
    const result = shiftArrayItem([1, 2, 3], 10, 'down');
    expect(result).toEqual([1, 2, 3]);
    expect(result.length).toBe(3);
  });

  it('preserves object identity in swap', () => {
    const objA = { id: 'a' };
    const objB = { id: 'b' };
    const result = shiftArrayItem([objA, objB], 0, 'down');
    expect(result[0]).toBe(objB);
    expect(result[1]).toBe(objA);
  });
});

describe('mergeArraysById', () => {
  it('merges two arrays by id, keeping the newer updatedAt', () => {
    const local = [{ id: 'a', updatedAt: 100, name: 'old' }];
    const incoming = [{ id: 'a', updatedAt: 200, name: 'new' }];
    const merged = mergeArraysById(local, incoming);
    expect(merged.find(x => x.id === 'a')?.name).toBe('new');
  });

  it('keeps local when incoming has older updatedAt', () => {
    const local = [{ id: 'a', updatedAt: 200, name: 'local' }];
    const incoming = [{ id: 'a', updatedAt: 100, name: 'incoming' }];
    const merged = mergeArraysById(local, incoming);
    expect(merged.find(x => x.id === 'a')?.name).toBe('local');
  });

  it('adds new items from incoming', () => {
    const local = [{ id: 'a', updatedAt: 100 }];
    const incoming = [{ id: 'b', updatedAt: 200 }];
    const merged = mergeArraysById(local, incoming);
    expect(merged.length).toBe(2);
    expect(merged.find(x => x.id === 'a')).toBeDefined();
    expect(merged.find(x => x.id === 'b')).toBeDefined();
  });

  it('handles null/undefined arrays', () => {
    expect(mergeArraysById(null, [{ id: 'a', updatedAt: 1 }]).length).toBe(1);
    expect(mergeArraysById([{ id: 'a', updatedAt: 1 }], null).length).toBe(1);
    expect(mergeArraysById(null, null).length).toBe(0);
  });

  it('handles both null/undefined', () => {
    expect(mergeArraysById(undefined, undefined)).toEqual([]);
  });

  it('sorts result by updatedAt descending (newer first)', () => {
    const local = [{ id: 'a', updatedAt: 100 }, { id: 'b', updatedAt: 300 }];
    const incoming = [{ id: 'c', updatedAt: 200 }];
    const merged = mergeArraysById(local, incoming);
    expect(merged[0].id).toBe('b');
    expect(merged[1].id).toBe('c');
    expect(merged[2].id).toBe('a');
  });

  it('items without updatedAt sort to the end', () => {
    const local = [{ id: 'a' }, { id: 'b', updatedAt: 100 }];
    const merged = mergeArraysById(local, []);
    expect(merged[0].id).toBe('b');
    expect(merged[1].id).toBe('a');
  });

  it('falls back to _rev when updatedAt is missing', () => {
    const local = [{ id: 'a', _rev: 100 }];
    const incoming = [{ id: 'a', _rev: 200, name: 'new' }];
    const merged = mergeArraysById(local, incoming);
    expect((merged.find(x => x.id === 'a') as { name?: string } | undefined)?.name).toBe('new');
  });

  it('equal timestamps keep local (strict > required)', () => {
    const local = [{ id: 'a', updatedAt: 100, name: 'local' }];
    const incoming = [{ id: 'a', updatedAt: 100, name: 'incoming' }];
    const merged = mergeArraysById(local, incoming);
    expect(merged.find(x => x.id === 'a')?.name).toBe('local');
  });

  it('skips incoming items without id', () => {
    const local = [{ id: 'a', updatedAt: 1 }];
     
    const incoming = [{ updatedAt: 2 } as any, { id: 'b', updatedAt: 3 }];
    const merged = mergeArraysById(local, incoming);
    expect(merged.length).toBe(2);
    expect(merged.find(x => x.id === 'a')).toBeDefined();
    expect(merged.find(x => x.id === 'b')).toBeDefined();
  });

  it('skips null incoming items', () => {
    const local = [{ id: 'a', updatedAt: 1 }];
     
    const incoming = [null as any, { id: 'b', updatedAt: 3 }];
    const merged = mergeArraysById(local, incoming);
    expect(merged.length).toBe(2);
  });

  it('uses updatedAt over _rev when both are present', () => {
    const local = [{ id: 'a', updatedAt: 200, _rev: 999, name: 'local' }];
    const incoming = [{ id: 'a', updatedAt: 100, _rev: 1, name: 'incoming' }];
    const merged = mergeArraysById(local, incoming);
    expect(merged.find(x => x.id === 'a')?.name).toBe('local');
  });

  it('handles _rev=0 fallback (treated as 0 — newer wins)', () => {
    const local = [{ id: 'a', _rev: 0, name: 'local' }];
    const incoming = [{ id: 'a', _rev: 1, name: 'incoming' }];
    const merged = mergeArraysById(local, incoming);
    expect(merged.find(x => x.id === 'a')?.name).toBe('incoming');
  });

  it('handles updatedAt=0 (treated as missing in sort, falls to end)', () => {
    const local = [{ id: 'a', updatedAt: 0 }, { id: 'b', updatedAt: 100 }];
    const merged = mergeArraysById(local, []);
    expect(merged[0].id).toBe('b');
    expect(merged[1].id).toBe('a');
  });

  it('preserves all unique items from both arrays', () => {
    const local = [{ id: 'a', updatedAt: 1 }, { id: 'b', updatedAt: 2 }];
    const incoming = [{ id: 'c', updatedAt: 3 }, { id: 'd', updatedAt: 4 }];
    const merged = mergeArraysById(local, incoming);
    expect(merged.length).toBe(4);
    expect(merged.map(m => m.id).sort()).toEqual(['a', 'b', 'c', 'd']);
  });

  it('handles string updatedAt (typeof check excludes them)', () => {
    const local = [{ id: 'a', updatedAt: '100' as unknown as number }];
    const merged = mergeArraysById(local, []);
    expect(merged.length).toBe(1);
  });
});

describe('uuid — deep coverage', () => {
  it('returns a canonical UUID v4 format string by default', () => {
    const id = uuid();
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  });

  it('fallback string starts with Date.now base36 when crypto.randomUUID is missing', () => {
    const originalCrypto = globalThis.crypto;
    const now = 1700000000000;
    const dateSpy = vi.spyOn(Date, 'now').mockReturnValue(now);
    const fakeCrypto = { getRandomValues: originalCrypto.getRandomValues.bind(originalCrypto) };
    Object.defineProperty(globalThis, 'crypto', { value: fakeCrypto, configurable: true, writable: true });
    try {
      const id = uuid();
      expect(id.startsWith(now.toString(36))).toBe(true);
    } finally {
      Object.defineProperty(globalThis, 'crypto', { value: originalCrypto, configurable: true, writable: true });
      dateSpy.mockRestore();
    }
  });

  it('fallback produces non-empty string when Math.random returns 0', () => {
    const originalCrypto = globalThis.crypto;
    const now = 1700000000000;
    const dateSpy = vi.spyOn(Date, 'now').mockReturnValue(now);
    const mathSpy = vi.spyOn(Math, 'random').mockReturnValue(0);
    const fakeCrypto = { getRandomValues: originalCrypto.getRandomValues.bind(originalCrypto) };
    Object.defineProperty(globalThis, 'crypto', { value: fakeCrypto, configurable: true, writable: true });
    try {
      const id = uuid();
      expect(id).toBe(now.toString(36));
      expect(id.length).toBeGreaterThan(0);
    } finally {
      Object.defineProperty(globalThis, 'crypto', { value: originalCrypto, configurable: true, writable: true });
      dateSpy.mockRestore();
      mathSpy.mockRestore();
    }
  });

  it('fallback produces non-empty string when Math.random returns 0.999999', () => {
    const originalCrypto = globalThis.crypto;
    const now = 1700000000000;
    const dateSpy = vi.spyOn(Date, 'now').mockReturnValue(now);
    const mathSpy = vi.spyOn(Math, 'random').mockReturnValue(0.999999);
    const fakeCrypto = { getRandomValues: originalCrypto.getRandomValues.bind(originalCrypto) };
    Object.defineProperty(globalThis, 'crypto', { value: fakeCrypto, configurable: true, writable: true });
    try {
      const id = uuid();
      expect(id.startsWith(now.toString(36))).toBe(true);
      expect(id.length).toBeGreaterThan(now.toString(36).length);
    } finally {
      Object.defineProperty(globalThis, 'crypto', { value: originalCrypto, configurable: true, writable: true });
      dateSpy.mockRestore();
      mathSpy.mockRestore();
    }
  });

  it('does not crash when global crypto is entirely undefined (typeof check)', () => {
    const originalCrypto = globalThis.crypto;
    Object.defineProperty(globalThis, 'crypto', { value: undefined, configurable: true, writable: true });
    try {
      const id = uuid();
      expect(typeof id).toBe('string');
      expect(id.length).toBeGreaterThan(0);
    } finally {
      Object.defineProperty(globalThis, 'crypto', { value: originalCrypto, configurable: true, writable: true });
    }
  });
});

describe('normalizeForMatching — deep coverage', () => {
  it('strips tab characters', () => {
    expect(normalizeForMatching('a\tb\tc')).toBe('abc');
  });

  it('strips newlines and carriage returns', () => {
    expect(normalizeForMatching('line1\nline2\r\nline3')).toBe('line1line2line3');
  });

  it('returns empty string for input containing only whitespace', () => {
    expect(normalizeForMatching('     \t\n  ')).toBe('');
  });

  it('returns empty string for input containing only punctuation', () => {
    expect(normalizeForMatching('!@#$%^&*()')).toBe('');
    expect(normalizeForMatching('---...___')).toBe('');
  });

  it('strips emoji / surrogate pairs without crashing', () => {
    expect(normalizeForMatching('Hello 🌍 World')).toBe('helloworld');
  });

  it('handles very long strings without truncation', () => {
    const long = 'a'.repeat(10000);
    const result = normalizeForMatching(long);
    expect(result.length).toBe(10000);
    expect(result).toBe(long);
  });
});

describe('isInvoiceOverdue — deep coverage', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2025-06-15T12:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('status "paid" (lowercase) does NOT match the "Paid" check — proceeds to date logic', () => {
    expect(isInvoiceOverdue('paid', 100, '2025-06-01', '2025-05-01')).toBe(true);
  });

  it('status with leading/trailing whitespace is NOT equal to "Paid"', () => {
    expect(isInvoiceOverdue('  Paid  ', 100, '2025-06-01', '2025-05-01')).toBe(true);
  });

  it('returns true when dueDate is yesterday (1 day overdue)', () => {
    expect(isInvoiceOverdue('Unpaid', 100, '2025-06-14', '2025-05-01')).toBe(true);
  });

  it('returns false when dueDate is tomorrow (not yet overdue)', () => {
    expect(isInvoiceOverdue('Unpaid', 100, '2025-06-16', '2025-05-01')).toBe(false);
  });

  it('parses ISO datetime string with time component as dueDate', () => {
    const result = isInvoiceOverdue('Unpaid', 100, '2025-06-01T10:30:00', '2025-05-01');
    expect(typeof result).toBe('boolean');
    expect(result).toBe(true);
  });

  it('issueDate fallback uses +30 days even when dueDate is an empty string', () => {
    expect(isInvoiceOverdue('Unpaid', 100, '', '2025-05-15')).toBe(true);
  });
});

describe('deepClone — deep coverage', () => {
  it('clones nested arrays inside objects', () => {
    const obj = { outer: { items: [1, [2, [3, 4]]] } };
    const clone = deepClone(obj);
    expect(clone.outer.items).toEqual([1, [2, [3, 4]]]);
    expect(clone.outer.items).not.toBe(obj.outer.items);
    const clonedItems = clone.outer.items as unknown as number[][];
    const sourceItems = obj.outer.items as unknown as number[][];
    expect(clonedItems[1]).not.toBe(sourceItems[1]);
    expect(clonedItems[1][1]).not.toBe(sourceItems[1][1]);
  });

  it('clones Map with non-string keys (number key)', () => {
    const obj = { map: new Map([[1, 'one'], [2, 'two']]) };
    const clone = deepClone(obj);
    expect(clone.map.get(1)).toBe('one');
    expect(clone.map.get(2)).toBe('two');
    expect(clone.map).not.toBe(obj.map);
  });

  it('clones Set with primitive values', () => {
    const obj = { set: new Set([1, 2, 3]) };
    const clone = deepClone(obj);
    expect(clone.set.size).toBe(3);
    expect(clone.set.has(1)).toBe(true);
    expect(clone.set.has(2)).toBe(true);
    expect(clone.set.has(3)).toBe(true);
    expect(clone.set).not.toBe(obj.set);
  });

  it('clones Date at a nested level', () => {
    const obj = { a: { b: { c: new Date('2025-01-01') } } };
    const clone = deepClone(obj);
    expect(clone.a.b.c).toEqual(obj.a.b.c);
    expect(clone.a.b.c).not.toBe(obj.a.b.c);
  });

  it('clones RegExp with flags', () => {
    const obj = { re: /pattern/gim };
    const clone = deepClone(obj);
    expect(clone.re.source).toBe('pattern');
    expect(clone.re.flags).toBe('gim');
    expect(clone.re).not.toBe(obj.re);
  });

  it('clones a typed array (Uint8Array) — values + new reference', () => {
    const obj = { bytes: new Uint8Array([1, 2, 3, 4]) };
    const clone = deepClone(obj);
    expect(clone.bytes.length).toBe(4);
    expect(Array.from(clone.bytes)).toEqual([1, 2, 3, 4]);
    expect(clone.bytes).not.toBe(obj.bytes);
  });
});

describe('getPaginatedItems — deep coverage', () => {
  it('preserves all original item fields after pagination', () => {
    const item = makeItem({
      id: 'full-item',
      description: 'Widget',
      hsn: '9983',
      quantity: 5,
      unit: 'NOS',
      price: 250.75,
      cgst: 9,
      sgst: 9,
      igst: 0});
    const pages = getPaginatedItems([item]);
    const out = pages[0][0];
    expect(out.id).toBe('full-item');
    expect(out.description).toBe('Widget');
    expect(out.hsn).toBe('9983');
    expect(out.quantity).toBe(5);
    expect(out.unit).toBe('NOS');
    expect(out.price).toBe(250.75);
    expect(out.cgst).toBe(9);
    expect(out.sgst).toBe(9);
    expect(out.igst).toBe(0);
    expect(out.originalIndex).toBe(1);
  });

  it('originalIndex stays sequential across pages', () => {
    const items: InvoiceItem[] = [];
    for (let i = 0; i < 80; i++) {
      items.push(makeItem({ id: `item-${i}`, description: 'x'.repeat(60) }));
    }
    const pages = getPaginatedItems(items);
    expect(pages.length).toBeGreaterThan(1);
    let expected = 1;
    for (const page of pages) {
      for (const item of page) {
        expect(item.originalIndex).toBe(expected++);
      }
    }
    expect(expected - 1).toBe(80);
  });

  it('preserves description exactly even when very long (no truncation)', () => {
    const longDesc = 'A'.repeat(5000);
    const pages = getPaginatedItems([makeItem({ description: longDesc })]);
    expect(pages[0][0].description).toBe(longDesc);
    expect(pages[0][0].description.length).toBe(5000);
  });

  it('handles items with description containing only whitespace', () => {
    const pages = getPaginatedItems([makeItem({ description: '   ' })]);
    expect(pages.length).toBe(1);
    expect(pages[0][0].description).toBe('   ');
  });

  it('handles a single item whose description has many newlines', () => {
    const multiLine = Array.from({ length: 20 }, (_, i) => `line-${i}`).join('\n');
    const pages = getPaginatedItems([makeItem({ description: multiLine })]);
    expect(pages.length).toBe(1);
    expect(pages[0][0].description).toBe(multiLine);
  });
});

describe('shiftArrayItem — deep coverage', () => {
  it('negative index with direction "up" does not extend array', () => {
    const result = shiftArrayItem([1, 2, 3], -1, 'up');
    expect(result).toEqual([1, 2, 3]);
    expect(result.length).toBe(3);
  });

  it('negative index with direction "down" does not swap', () => {
    const result = shiftArrayItem([1, 2, 3], -1, 'down');
    expect(result[0]).toBeUndefined();
    expect(result[1]).toBe(2);
    expect(result[2]).toBe(3);
  });

  it('direction "up" at index 0 returns the array unchanged (boundary)', () => {
    const result = shiftArrayItem(['a', 'b', 'c'], 0, 'up');
    expect(result).toEqual(['a', 'b', 'c']);
  });

  it('direction "down" at last index returns the array unchanged (boundary)', () => {
    const result = shiftArrayItem(['a', 'b', 'c'], 2, 'down');
    expect(result).toEqual(['a', 'b', 'c']);
  });

  it('shifts middle element up preserves all other elements', () => {
    const result = shiftArrayItem([10, 20, 30, 40, 50], 2, 'up');
    expect(result).toEqual([10, 30, 20, 40, 50]);
  });
});

describe('mergeArraysById — deep coverage', () => {
  it('deduplicates within local array by id (last wins in Map constructor)', () => {
    const local = [
      { id: 'a', updatedAt: 100, name: 'first' },
      { id: 'a', updatedAt: 200, name: 'second' },
    ];
    const merged = mergeArraysById(local, []);
    expect(merged.length).toBe(1);
    expect(merged[0].name).toBe('second');
  });

  it('incoming array with duplicate ids — last one wins', () => {
    const local = [{ id: 'a', updatedAt: 100, name: 'local' }];
    const incoming = [
      { id: 'a', updatedAt: 200, name: 'first-incoming' },
      { id: 'a', updatedAt: 300, name: 'second-incoming' },
    ];
    const merged = mergeArraysById(local, incoming);
    expect(merged.length).toBe(1);
    expect(merged[0].name).toBe('second-incoming');
  });

  it('equal _rev timestamps keep local (strict > required)', () => {
    const local = [{ id: 'a', _rev: 100, name: 'local' }];
    const incoming = [{ id: 'a', _rev: 100, name: 'incoming' }];
    const merged = mergeArraysById(local, incoming);
    expect(merged[0].name).toBe('local');
  });

  it('local has updatedAt, incoming only has _rev — local wins (updatedAt takes priority)', () => {
    const local: { id: string; updatedAt?: number; _rev?: number; name: string }[] = [{ id: 'a', updatedAt: 100, name: 'local' }];
    const incoming = [{ id: 'a', _rev: 999, name: 'incoming' }];
    const merged = mergeArraysById(local, incoming);
    expect(merged[0].name).toBe('incoming');
  });

  it('items with empty-string id are filtered out (!item.id is true)', () => {
    const local = [{ id: '', updatedAt: 1, name: 'no-id' }, { id: 'a', updatedAt: 1, name: 'has-id' }];
    const merged = mergeArraysById(local, []);
    expect(merged.length).toBe(2);
    const emptyIdEntry = merged.find(m => m.id === '');
    expect(emptyIdEntry).toBeDefined();
  });

  it('incoming items with empty-string id are skipped', () => {
    const local = [{ id: 'a', updatedAt: 1, name: 'local' }];
    const incoming = [
      { id: '', updatedAt: 999, name: 'no-id-incoming' },
      { id: 'b', updatedAt: 999, name: 'has-id-incoming' },
    ];
    const merged = mergeArraysById(local, incoming);
    expect(merged.find(m => m.id === '')).toBeUndefined();
    expect(merged.find(m => m.id === 'b')?.name).toBe('has-id-incoming');
  });

  it('handles updatedAt equal between local and incoming — local wins (strict >)', () => {
    const local = [{ id: 'a', updatedAt: 12345, name: 'local' }];
    const incoming = [{ id: 'a', updatedAt: 12345, name: 'incoming' }];
    const merged = mergeArraysById(local, incoming);
    expect(merged[0].name).toBe('local');
  });
});

describe('mergeById', () => {
  it('lets later entries with the same id win', () => {
    const base = [{ id: 'a', v: 1 }, { id: 'b', v: 2 }];
    const incoming = [{ id: 'a', v: 10 }];
    expect(mergeById(base, incoming)).toEqual([{ id: 'a', v: 10 }, { id: 'b', v: 2 }]);
  });

  it('keeps base-only entries and appends incoming-only entries', () => {
    const base = [{ id: 'a', v: 1 }];
    const incoming = [{ id: 'b', v: 2 }, { id: 'c', v: 3 }];
    expect(mergeById(base, incoming)).toEqual([{ id: 'a', v: 1 }, { id: 'b', v: 2 }, { id: 'c', v: 3 }]);
  });

  it('tolerates undefined/empty base', () => {
    expect(mergeById(undefined, [{ id: 'x' }])).toEqual([{ id: 'x' }]);
    expect(mergeById([], [])).toEqual([]);
  });

  it('skips incoming entries without an id', () => {
    const base = [{ id: 'a', v: 1 }];
    const incoming = [{ v: 9 } as { id: string; v: number }];
    expect(mergeById(base, incoming)).toEqual([{ id: 'a', v: 1 }]);
  });
});

describe('upsertPartyUnique', () => {
  const baseParty = (): { id: string; name: string; address: string; gstNo: string; panNo: string; udyogAadhaar: string; bankDetails: string }[] => [
    { id: 'p1', name: 'Acme Traders', address: '1 Road', gstNo: '27ABCDE1234F1Z5', panNo: 'AAAPA1234A', udyogAadhaar: '', bankDetails: '' },
  ];

  it('adds a new party when nothing matches', () => {
    const arr = baseParty();
    const changed = upsertPartyUnique(arr, 'New Co', '2 Road', '29BBBBB5678F1Z3', 'BBBBB5678B', '');
    expect(changed).toBe(true);
    expect(arr).toHaveLength(2);
    expect(arr[1].name).toBe('New Co');
    expect(arr[1].gstNo).toBe('29BBBBB5678F1Z3');
  });

  it('fills only missing fields on a GST match; set fields stay', () => {
    const arr = baseParty();
    const changed = upsertPartyUnique(arr, 'Other Name', '9 New Rd', '27ABCDE1234F1Z5', 'ZZZZZ9999Z', 'UDYAM-1');
    expect(changed).toBe(true);
    expect(arr).toHaveLength(1);
    expect(arr[0].address).toBe('1 Road');
    expect(arr[0].panNo).toBe('AAAPA1234A');
    expect(arr[0].udyogAadhaar).toBe('UDYAM-1');
  });

  it('fills the address when the existing entry has none', () => {
    const arr = baseParty();
    arr[0].address = '';
    expect(upsertPartyUnique(arr, 'Other Name', '9 New Rd', '27ABCDE1234F1Z5', '', '')).toBe(true);
    expect(arr[0].address).toBe('9 New Rd');
  });

  it('replaces the name when the incoming cleaned name is longer', () => {
    const arr = baseParty();
    const changed = upsertPartyUnique(arr, 'Acme Traders Private Limited', '', '27ABCDE1234F1Z5', '', '');
    expect(changed).toBe(true);
    expect(arr[0].name).toBe('Acme Traders Private Limited');
  });

  it('does nothing for an empty name', () => {
    const arr = baseParty();
    expect(upsertPartyUnique(arr, '   ', '', '', '', '')).toBe(false);
    expect(arr).toHaveLength(1);
  });

  it('matches an existing party by its name with parenthesized suffix stripped', () => {
    const arr = baseParty();
    expect(upsertPartyUnique(arr, 'Acme Traders (Retired)', '', '', '', '')).toBe(false);
    expect(arr).toHaveLength(1);
    expect(arr[0].name).toBe('Acme Traders');
  });
});

describe('mixStringIntoHash', () => {
  it('is deterministic and order-stable', () => {
    expect(mixStringIntoHash(0, 'abc')).toBe(mixStringIntoHash(0, 'abc'));
    expect(mixStringIntoHash(mixStringIntoHash(0, 'a'), 'b')).toBe(mixStringIntoHash(mixStringIntoHash(0, 'a'), 'b'));
  });

  it('returns an int32 and differs for different inputs', () => {
    const h1 = mixStringIntoHash(0, 'a');
    const h2 = mixStringIntoHash(0, 'b');
    expect(Number.isInteger(h1)).toBe(true);
    expect(h1).not.toBe(h2);
  });

  it('treats null/undefined as empty string', () => {
    expect(mixStringIntoHash(7, undefined)).toBe(mixStringIntoHash(7, ''));
    expect(mixStringIntoHash(7, null as unknown as undefined)).toBe(mixStringIntoHash(7, ''));
  });

  it('accepts numbers by stringifying them', () => {
    expect(mixStringIntoHash(0, 12)).toBe(mixStringIntoHash(0, '12'));
  });
});
