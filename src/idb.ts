// The one way an IndexedDB store is opened: once, and again at the next use when the opening failed or
// the browser closed the connection (Safari does, on a phone) or another build asks for it.

/** The connection to `name`, opened at its first use; `ready` runs once on each new one. */
export function opener(
  name: string,
  create: (d: IDBDatabase) => void,
  ready?: (d: IDBDatabase) => Promise<void>,
): () => Promise<IDBDatabase> {
  let dbp: Promise<IDBDatabase> | null = null;
  return () => {
    if (dbp) return dbp;
    const forget = (): void => {
      if (dbp === made) dbp = null;
    };
    const made: Promise<IDBDatabase> = new Promise<IDBDatabase>((res, rej) => {
      const r = indexedDB.open(name, 1);
      r.onupgradeneeded = () => create(r.result);
      r.onerror = () => rej(r.error);
      r.onsuccess = () => {
        const d = r.result;
        d.onclose = forget;
        d.onversionchange = () => {
          d.close();
          forget();
        };
        res(d);
      };
    }).then(async (d) => {
      await ready?.(d);
      return d;
    });
    dbp = made;
    // quiet: the caller hears the failure from the promise itself; here it is only forgotten, so the next use tries again
    made.catch(forget);
    return made;
  };
}
