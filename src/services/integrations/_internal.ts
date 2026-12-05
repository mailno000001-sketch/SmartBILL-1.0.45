
export async function _appendIdbArray<T>(key: string, item: T, maxItems?: number): Promise<void> {
  const { getDB } = await import('../idb');
  const db = await getDB();
  if (!db.objectStoreNames.contains('store')) {
    throw new Error('IDB store missing');
  }
  return new Promise((resolve, reject) => {
    const tx = db.transaction('store', 'readwrite');
    const store = tx.objectStore('store');
    const getReq = store.get(key);
    getReq.onsuccess = () => {
      const arr = (getReq.result as T[] | undefined) || [];
      arr.push(item);
      if (typeof maxItems === 'number' && maxItems > 0 && arr.length > maxItems) {
        arr.splice(0, arr.length - maxItems);
      }
      store.put(arr, key);
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Transaction aborted'));
  });
}
