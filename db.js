// Storage module: the only file that touches IndexedDB (easy to swap for a backend later).
const DB = (() => {
  const NAME = 'mymoney', VERSION = 2;
  const STORES = ['meta', 'members', 'accounts', 'categories', 'transactions', 'budgets', 'goals', 'loans', 'parties', 'khata'];
  let db;
  const key = s => s === 'meta' ? 'key' : s === 'budgets' ? 'monthKey' : 'id';
  const open = () => new Promise((res, rej) => {
    const r = indexedDB.open(NAME, VERSION);
    r.onupgradeneeded = () => { // add new `if (e.oldVersion < N)` blocks here for future migrations
      STORES.forEach(s => { if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s, { keyPath: key(s) }); });
    };
    r.onsuccess = () => { db = r.result; res(); };
    r.onerror = () => rej(r.error);
  });
  const run = (s, mode, fn) => new Promise((res, rej) => {
    const t = db.transaction(s, mode), q = fn(t.objectStore(s));
    t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
  });
  const all = s => run(s, 'readonly', st => st.getAll());
  return {
    open, all,
    put: (s, o) => run(s, 'readwrite', st => st.put(o)),
    del: (s, k) => run(s, 'readwrite', st => st.delete(k)),
    async exportAll() {
      const out = { app: 'my-money', version: VERSION, exportedAt: new Date().toISOString() };
      for (const s of STORES) out[s] = await all(s);
      return out;
    },
    // One transaction: if anything fails the whole restore aborts and old data stays untouched.
    replaceAll: data => new Promise((res, rej) => {
      const t = db.transaction(STORES, 'readwrite');
      STORES.forEach(s => { const st = t.objectStore(s); st.clear(); (data[s] || []).forEach(o => st.put(o)); });
      t.oncomplete = res; t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
    })
  };
})();
