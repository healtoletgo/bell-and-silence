// The sync folder (DESIGN.md, "Sync folder"): a folder the person chooses (in iCloud Drive, or any
// folder their devices share) that every device keeps in step with by merging. Each device writes
// only its own bundle there (d-….json), and the files people added beside it (files/<id>), once;
// each takes in every bundle there, as Import does (transfer.ts takeIn). One path: the File System
// Access API (Chrome, Edge, the desktop app); elsewhere there is no sync folder.
import { fail, toast } from '../dom.ts';
import { type Bundle, deviceFile, isBundleName, isFileId } from '../merge.ts';
import { everything } from '../time/db.ts';
import { keptFiles, keptIds } from './media.ts';
import { keptObjects, VERSION } from './store.ts';
import { bundleFrom, bundleOf, renamed, takeIn } from './transfer.ts';

// ---------- the File System Access API, as far as it is used here ----------
type Access = { mode: 'readwrite' };
interface Handle {
  kind: 'file' | 'directory';
  name: string;
}
interface FileHandle extends Handle {
  kind: 'file';
  getFile(): Promise<File>;
  createWritable(): Promise<{ write(data: Blob | string): Promise<void>; close(): Promise<void> }>;
}
interface Folder extends Handle {
  kind: 'directory';
  values(): AsyncIterable<FileHandle | Folder>;
  getFileHandle(name: string, o?: { create: boolean }): Promise<FileHandle>;
  getDirectoryHandle(name: string, o?: { create: boolean }): Promise<Folder>;
  queryPermission(o: Access): Promise<PermissionState>;
  requestPermission(o: Access): Promise<PermissionState>;
}
type Picker = (o: { id: string; mode: 'readwrite' }) => Promise<Folder>;
const picker = (): Picker | undefined => (window as unknown as { showDirectoryPicker?: Picker }).showDirectoryPicker;
/** Whether a folder can be chosen here. */
export const canSync = (): boolean => typeof picker() === 'function';
const RW: Access = { mode: 'readwrite' };

// ---------- the folder chosen, kept in this browser ----------
const DB = 'bellsilence-folder';
function store<T>(f: (s: IDBObjectStore) => IDBRequest<T> | undefined): Promise<T | undefined> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('folder');
    r.onerror = () => rej(r.error);
    r.onsuccess = () => {
      const t = r.result.transaction('folder', 'readwrite');
      const q = f(t.objectStore('folder'));
      t.oncomplete = () => {
        r.result.close();
        res(q?.result);
      };
      t.onerror = () => rej(t.error);
    };
  });
}
const keptFolder = (): Promise<Folder | undefined> => store((s) => s.get('folder') as IDBRequest<Folder | undefined>);
const keepFolder = (f: Folder | null): Promise<unknown> =>
  store<unknown>((s) => {
    if (f) s.put(f, 'folder');
    else s.delete('folder');
    return undefined;
  });

/** This device's own name in the folder, made once. */
const DEVICE = 'bellsilence.device';
function device(): string {
  let id = localStorage.getItem(DEVICE);
  if (!id) {
    id = `d-${Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => (b % 36).toString(36)).join('')}`;
    localStorage.setItem(DEVICE, id);
  }
  return id;
}

// ---------- sync ----------
/** The folder, once it may be read and written; null while it waits for a press (or none is chosen). */
let folder: Folder | null = null;
/** Of the folder now: each bundle as it was when last taken in (size and time), so only a changed one is read again. */
let seen = new Map<string, string>();
/** Of the folder now: what this device's file says, as last written or read (null: not known). */
let mine: string | null = null;
let newerSaid = false;
const stamp = (f: File): string => `${f.size}:${f.lastModified}`;

async function write(dir: Folder, name: string, data: Blob | string): Promise<void> {
  // the browser writes to a swap file and moves it into place on close: no file is read half-written
  const w = await (await dir.getFileHandle(name, { create: true })).createWritable();
  await w.write(data);
  await w.close();
}

/** Take in every bundle in the folder that changed, copy the files out, and write this device's bundle if it is not what is kept. */
async function syncNow(dir: Folder, after: () => void): Promise<void> {
  const files = await dir.getDirectoryHandle('files', { create: true });
  const there = new Set<string>();
  for await (const h of files.values()) if (h.kind === 'file') there.add(h.name);
  const own = deviceFile(device());
  let changed = false;
  let ownThere = false;
  for await (const h of dir.values()) {
    if (h.kind !== 'file' || !isBundleName(h.name)) continue;
    if (h.name === own) ownThere = true;
    const file = await h.getFile();
    const at = stamp(file);
    if (seen.get(h.name) === at) continue;
    const t = await file.text();
    let b: Bundle;
    try {
      const x = JSON.parse(t) as Record<string, unknown>;
      const v = x['version'];
      if (typeof v === 'number' && v > VERSION && !newerSaid) {
        newerSaid = true;
        toast('Another of your devices has a newer Bell & Silence; update this one to sync with it.');
      }
      b = bundleFrom(x);
    } catch {
      // quiet: a file that is not a bundle (or is newer) is left alone
      seen.set(h.name, at);
      continue;
    }
    // a file beside the bundle, not in it: read from files/ (only one not kept here), as its bundle types it
    const have = await keptIds();
    const beside = async (id: string): Promise<Blob | null> =>
      !have.has(id) && there.has(id) ? (await (await files.getFileHandle(id)).getFile()).slice() : null;
    const taken = await takeIn(b, beside);
    if (h.name === own) mine = t;
    if (taken.changed) changed = true;
    if (taken.renames.length) toast(renamed(taken.renames));
    // a file it names that has not reached the folder yet (it may come after its bundle): read it again next time
    const now = await keptIds();
    if (Object.keys(b.assets).every((id) => now.has(id) || !isFileId(id))) seen.set(h.name, at);
  }
  if (!ownThere) mine = null;
  // out: the files kept here that the folder has not, once; then this device's bundle, when it is not what is kept
  const kept = new Map([...(await keptFiles())].filter(([id]) => isFileId(id)));
  for (const [id, blob] of kept) if (!there.has(id)) await write(files, id, blob);
  const text = JSON.stringify(await bundleOf(keptObjects(), await everything(), kept, true));
  if (text !== mine) {
    await write(dir, own, text);
    mine = text;
    seen.set(own, stamp(await (await dir.getFileHandle(own)).getFile()));
  }
  if (changed) after();
}

let running: Promise<void> | null = null;
let again = false;
let redraw: () => void = () => undefined;
let menu: () => void = () => undefined;
/** Sync now; asked while a sync runs, one more runs after it (and no more). One tab at a time (they share a device). */
export function sync(): void {
  if (!folder) return;
  if (running) {
    again = true;
    return;
  }
  const dir = folder;
  const locks = (navigator as Navigator & { locks?: LockManager }).locks;
  const run = (): Promise<void> => syncNow(dir, redraw);
  running = (locks ? locks.request('bellsilence-sync', run) : run())
    .catch((err: unknown) => {
      // a folder moved, deleted or no longer allowed fails every time: it is let go, and said once
      if (err instanceof DOMException && (err.name === 'NotFoundError' || err.name === 'NotAllowedError')) {
        if (folder === dir) {
          fail('sync with the folder; it was let go (choose it again in ⋯)', err);
          void letGo();
        }
      } else fail('sync with the folder', err);
    })
    .finally(() => {
      running = null;
      if (again) {
        again = false;
        sync();
      }
    });
}

/** Whether a folder is chosen (it may still wait for a press, after a restart, to be allowed again). */
let chosen = false;
export const folderChosen = (): boolean => chosen;
/** Which choosing is current: a press that asks for a folder let go of since asks nothing. */
let choosing = 0;

/** Use a folder kept or just chosen: allowed now, sync; else wait for a press, ask then, and let it go if refused. */
async function use(dir: Folder): Promise<void> {
  const turn = ++choosing;
  chosen = true;
  seen = new Map();
  mine = null;
  menu();
  if ((await dir.queryPermission(RW)) === 'granted') {
    if (turn !== choosing) return;
    folder = dir;
    sync();
    return;
  }
  // a click or a key is what lets a page ask (a touch's pointerdown is not)
  const ask = (): void => {
    removeEventListener('click', ask, true);
    removeEventListener('keydown', ask, true);
    if (turn !== choosing) return;
    dir
      .requestPermission(RW)
      .then(async (p) => {
        if (turn !== choosing) return;
        if (p === 'granted') {
          folder = dir;
          sync();
        } else await letGo();
      })
      .catch(() => {
        // quiet: not taken as a press that may ask; the next one asks again
        if (turn !== choosing) return;
        addEventListener('click', ask, true);
        addEventListener('keydown', ask, true);
      });
  };
  addEventListener('click', ask, true);
  addEventListener('keydown', ask, true);
}
async function letGo(): Promise<void> {
  choosing++;
  folder = null;
  chosen = false;
  seen = new Map();
  mine = null;
  await keepFolder(null);
  menu();
}

/** Sync folder, from Home's ⋯: off, a folder is chosen and synced with at once; on, it is let go (nothing in it is touched). */
export function syncChosen(): void {
  (async () => {
    if (chosen) return letGo();
    const pick = picker();
    if (!pick) return;
    let dir: Folder;
    try {
      dir = await pick({ id: 'bellsilence', mode: 'readwrite' });
    } catch (err) {
      // quiet: the picker closed without a folder
      if (err instanceof DOMException && err.name === 'AbortError') return;
      throw err;
    }
    await keepFolder(dir);
    await use(dir);
  })().catch((err: unknown) => fail('choose the sync folder', err));
}

/** At launch: a folder kept is used again; then it syncs when the app comes back, when it is put away, and each minute while in front. */
export function installSync(changed: () => void, after: () => void): void {
  if (!canSync()) return;
  menu = changed;
  redraw = after;
  keptFolder()
    .then((dir) => (dir ? use(dir) : undefined))
    .catch((err: unknown) => fail('open the sync folder', err));
  document.addEventListener('visibilitychange', sync);
  setInterval(() => {
    if (document.visibilityState === 'visible') sync();
  }, 60_000);
}
