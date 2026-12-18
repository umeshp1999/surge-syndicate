// IndexedDB behind the same tiny key-value interface as memoryKV (library-core.js). Stores: 'tracks' (analysis), 'meta' (folder handle).
export function idbKV(name = 'surge-dj-library') {
  const open = () => new Promise((res, rej) => {
    const r = indexedDB.open(name, 1);
    r.onupgradeneeded = () => { for (const s of ['tracks', 'meta']) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
  let db = null;
  const run = async (store, mode, fn) => {
    db ||= await open();
    return new Promise((res, rej) => {
      const tx = db.transaction(store, mode), req = fn(tx.objectStore(store));
      tx.oncomplete = () => res(req?.result); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error);
    });
  };
  return {
    get: (s, k) => run(s, 'readonly', (o) => o.get(k)),
    put: (s, k, v) => run(s, 'readwrite', (o) => o.put(v, k)),
    all: (s) => run(s, 'readonly', (o) => o.getAll()),
    delete: (s, k) => run(s, 'readwrite', (o) => o.delete(k)),
    clear: (s) => run(s, 'readwrite', (o) => o.clear()),
  };
}
