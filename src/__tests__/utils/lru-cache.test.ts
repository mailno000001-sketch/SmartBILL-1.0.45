import { describe, it, expect } from 'vitest';
import { createLruCache } from '@/utils/lru-cache';

describe('createLruCache', () => {
  it('stores and retrieves values', () => {
    const cache = createLruCache<string, number>(3);
    cache.set('a', 1);
    cache.set('b', 2);
    expect(cache.get('a')).toBe(1);
    expect(cache.get('b')).toBe(2);
  });

  it('returns undefined for missing keys', () => {
    const cache = createLruCache<string, number>(3);
    expect(cache.get('missing')).toBeUndefined();
  });

  it('evicts least recently used when capacity exceeded', () => {
    const cache = createLruCache<string, number>(2);
    cache.set('a', 1);
    cache.set('b', 2);
    cache.set('c', 3); 
    expect(cache.get('a')).toBeUndefined();
    expect(cache.get('b')).toBe(2);
    expect(cache.get('c')).toBe(3);
  });

  it('promotes recently accessed items (LRU ordering)', () => {
    const cache = createLruCache<string, number>(2);
    cache.set('a', 1);
    cache.set('b', 2);
    cache.get('a'); 
    cache.set('c', 3); 
    expect(cache.get('a')).toBe(1);
    expect(cache.get('b')).toBeUndefined();
    expect(cache.get('c')).toBe(3);
  });

  it('updates existing keys without evicting', () => {
    const cache = createLruCache<string, number>(2);
    cache.set('a', 1);
    cache.set('b', 2);
    cache.set('a', 10); 
    expect(cache.size()).toBe(2);
    expect(cache.get('a')).toBe(10);
  });

  it('handles capacity 0 (stores nothing)', () => {
    const cache = createLruCache<string, number>(0);
    cache.set('a', 1);
    expect(cache.size()).toBe(0);
    expect(cache.get('a')).toBeUndefined();
  });

  it('supports has() check', () => {
    const cache = createLruCache<string, number>(3);
    cache.set('a', 1);
    expect(cache.has('a')).toBe(true);
    expect(cache.has('b')).toBe(false);
  });

  it('supports delete()', () => {
    const cache = createLruCache<string, number>(3);
    cache.set('a', 1);
    cache.delete('a');
    expect(cache.has('a')).toBe(false);
    expect(cache.size()).toBe(0);
  });

  it('supports clear()', () => {
    const cache = createLruCache<string, number>(3);
    cache.set('a', 1);
    cache.set('b', 2);
    cache.clear();
    expect(cache.size()).toBe(0);
  });

  it('caches falsy values (0, "", false, null)', () => {
    const cache = createLruCache<string, unknown>(5);
    cache.set('zero', 0);
    cache.set('empty', '');
    cache.set('false', false);
    cache.set('null', null);
    expect(cache.has('zero')).toBe(true);
    expect(cache.get('zero')).toBe(0);
    expect(cache.get('empty')).toBe('');
    expect(cache.get('false')).toBe(false);
    expect(cache.get('null')).toBeNull();
  });
});
