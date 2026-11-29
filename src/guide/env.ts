// The stage's storage: in memory, so a staged app starts the same every time and never writes over
// the scores kept in this browser. Imported before the app, so the app's store reads this one.
const mem = new Map<string, string>();
const storage: Storage = {
  get length() {
    return mem.size;
  },
  clear: () => mem.clear(),
  getItem: (k) => mem.get(k) ?? null,
  key: (i) => [...mem.keys()][i] ?? null,
  removeItem: (k) => {
    mem.delete(k);
  },
  setItem: (k, v) => {
    mem.set(k, String(v));
  },
};
Object.defineProperty(window, 'localStorage', { value: storage, configurable: true });
