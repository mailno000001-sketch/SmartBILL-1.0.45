interface LruCache<K, V> {
  get: (_key: K) => V | undefined;
  set: (_key: K, _value: V) => void;
  has: (_key: K) => boolean;
  delete: (_key: K) => void;
  clear: () => void;
  size: () => number;
}

export function createLruCache<K, V>(capacity: number): LruCache<K, V> {
  const _map = new Map<K, V>();
  const get = (key: K): V | undefined => {
    if (!_map.has(key)) return undefined;
    const value = _map.get(key)!;
    _map.delete(key); _map.set(key, value);
    return value;
  };
  const set = (key: K, value: V): void => {
    if (capacity <= 0) return;
    if (_map.has(key)) { _map.delete(key); }
    else if (_map.size >= capacity) { const oldest = _map.keys().next().value; if (oldest !== undefined) _map.delete(oldest); }
    _map.set(key, value);
  };
  return { get, set, has: (k) => _map.has(k), delete: (k) => { _map.delete(k); }, clear: () => _map.clear(), size: () => _map.size };
}
