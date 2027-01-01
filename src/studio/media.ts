// Images and sounds people add, kept in this browser's IndexedDB. An entry in an object names its asset.
import type { Media } from '../score/index.ts';

const DB = 'bellsilence-assets';
/** Where an older build kept the files, under the app's old name: moved into DB when first opened. */
const OLD_DB = 'bellsynth-assets';
let dbp: Promise<IDBDatabase> | null = null;
function open(name: string): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(name, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('files');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
const done = (t: IDBTransaction): Promise<void> =>
  new Promise((res, rej) => {
    t.oncomplete = () => res();
    t.onerror = () => rej(t.error);
    // a full disk aborts without an error event
    t.onabort = () => rej(t.error ?? new Error('this browser has no room for the file'));
  });
/** Move the files an older build kept under the old name into `d`, then let the old store go. */
async function moveOld(d: IDBDatabase): Promise<void> {
  const names = await indexedDB.databases();
  if (!names.some((n) => n.name === OLD_DB)) return;
  const old = await open(OLD_DB);
  const kept = await new Promise<{ keys: IDBValidKey[]; values: unknown[] }>((res, rej) => {
    const s = old.transaction('files').objectStore('files');
    const keys = s.getAllKeys();
    const values = s.getAll();
    values.onsuccess = () => res({ keys: keys.result, values: values.result });
    values.onerror = () => rej(values.error);
  });
  old.close();
  const t = d.transaction('files', 'readwrite');
  for (const [i, k] of kept.keys.entries()) t.objectStore('files').put(kept.values[i], k);
  await done(t);
  // only once every file is safely in the new store is the old one deleted
  indexedDB.deleteDatabase(OLD_DB);
}
function db(): Promise<IDBDatabase> {
  dbp ??= open(DB).then(async (d) => {
    await moveOld(d);
    return d;
  });
  // quiet: the caller hears the failure from dbp itself; here it is only forgotten, so the next use tries again
  dbp.catch(() => {
    dbp = null;
  });
  return dbp;
}
async function putAsset(blob: Blob): Promise<string> {
  const id = `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  const d = await db();
  const t = d.transaction('files', 'readwrite');
  t.objectStore('files').put(blob, id);
  await done(t);
  return id;
}
/** A file to show or play: its URL, and whether it is a video (decided by the file, never by its choice). */
export interface Source {
  url: string;
  video: boolean;
}
const VIDEO_NAME = /\.(mp4|m4v|mov|webm|ogv)(?:[?#]|$)/i;
/** Is this a video? Its type says so; a file or URL with no type is judged by its name. */
export const isVideo = (type: string, name: string): boolean =>
  type ? type.startsWith('video/') : name.startsWith('data:video/') || VIDEO_NAME.test(name);
const sources = new Map<string, Source>();
const ASSET = 'asset:';
/** Media's file: its own URL, or an object URL for a kept file (it throws when that file is gone). */
export async function mediaSource(m: Media): Promise<Source> {
  if (!m.src.startsWith(ASSET)) return { url: m.src, video: isVideo('', m.src) };
  const id = m.src.slice(ASSET.length);
  const hit = sources.get(id);
  if (hit) return hit;
  const d = await db();
  const blob = await new Promise<Blob | null>((res, rej) => {
    const r = d.transaction('files').objectStore('files').get(id);
    r.onsuccess = () => res(r.result instanceof Blob ? r.result : null);
    r.onerror = () => rej(r.error);
  });
  if (!blob) throw new Error('its file is no longer kept in this browser');
  // the kept file's own type says what it is: the choice carries no second word for it
  const source = { url: URL.createObjectURL(blob), video: isVideo(blob.type, m.name) };
  sources.set(id, source);
  return source;
}
/** Let go of a kept file's object URL (it is made again when next asked for); other media have none. */
export function release(src: string): void {
  if (!src.startsWith(ASSET)) return;
  const id = src.slice(ASSET.length);
  const hit = sources.get(id);
  if (!hit) return;
  sources.delete(id);
  URL.revokeObjectURL(hit.url);
}
/** A URL to show or play media. */
export const mediaUrl = async (m: Media): Promise<string> => (await mediaSource(m)).url;
/** The largest video kept: it is stored as it is, so its size is the browser's to hold. */
const VIDEO_MAX_MB = 60;
/** Keep an image: a picture at most 1600 px on its long side, or a video as it is. */
export async function imageMedia(file: File): Promise<Media> {
  if (isVideo(file.type, file.name)) {
    if (file.size > VIDEO_MAX_MB * 1024 * 1024) {
      throw new Error(`it is ${Math.ceil(file.size / 1024 / 1024)} MB, and a video can be at most ${VIDEO_MAX_MB} MB`);
    }
    // a file that came without a type is given one, so it is still a video when it is read back
    const blob = file.type ? file : file.slice(0, file.size, 'video/mp4');
    return { name: file.name, src: ASSET + (await putAsset(blob)) };
  }
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const cv = document.createElement('canvas');
  cv.width = Math.round(bmp.width * k);
  cv.height = Math.round(bmp.height * k);
  cv.getContext('2d')?.drawImage(bmp, 0, 0, cv.width, cv.height);
  const blob = await new Promise<Blob | null>((res) => cv.toBlob(res, 'image/jpeg', 0.88));
  if (!blob) throw new Error('it could not be made into a picture');
  return { name: file.name, src: ASSET + (await putAsset(blob)) };
}
/** How long a video's first frame is waited for (s). */
const FRAME_WAIT_S = 10;
/** A video's first frame, as a picture's URL ('' when its pixels may not be read); it fails when the video cannot be. */
export function firstFrame(url: string): Promise<string> {
  return new Promise((res, rej) => {
    const v = document.createElement('video');
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    if (/^https?:/.test(url)) v.crossOrigin = 'anonymous';
    // one that never shows a frame (and never fails either) is not waited for without end
    const limit = setTimeout(() => {
      v.removeAttribute('src');
      v.load();
      rej(new Error(`the video showed no picture in ${FRAME_WAIT_S} seconds`));
    }, FRAME_WAIT_S * 1000);
    v.onloadeddata = () => {
      clearTimeout(limit);
      const k = Math.min(1, 480 / Math.max(v.videoWidth, v.videoHeight, 1));
      const cv = document.createElement('canvas');
      cv.width = Math.round(v.videoWidth * k);
      cv.height = Math.round(v.videoHeight * k);
      let out = '';
      try {
        cv.getContext('2d')?.drawImage(v, 0, 0, cv.width, cv.height);
        out = cv.toDataURL('image/jpeg', 0.8);
      } catch {
        // quiet: a video from elsewhere that does not allow its pixels to be read has no thumbnail
      }
      v.removeAttribute('src');
      v.load();
      res(out);
    };
    v.onerror = () => {
      clearTimeout(limit);
      rej(v.error ?? new Error('the video could not be read'));
    };
    v.src = url;
  });
}
/** Keep a sound, with its duration. */
export async function soundMedia(file: File): Promise<Media> {
  // the bells are loaded when a sound is first kept, so this file reads without them (the tests do)
  const { ensureAudio } = await import('../bells/index.ts');
  const buf = await ensureAudio().ctx.decodeAudioData(await file.arrayBuffer());
  return { name: file.name, src: ASSET + (await putAsset(file)), duration: buf.duration };
}

// ---------- kept files, carried in and out (Export, Import) ----------
/** The ids of the kept files a value names (`asset:<id>` anywhere in it). */
export function assetsNamed(x: unknown): string[] {
  const found = new Set<string>();
  for (const m of JSON.stringify(x).matchAll(/"asset:([A-Za-z0-9]+)"/g)) if (m[1]) found.add(m[1]);
  return [...found];
}
/** Kept files by id (all of them, or these): what Export carries. */
export async function keptFiles(ids?: readonly string[]): Promise<Map<string, Blob>> {
  const d = await db();
  const s = d.transaction('files').objectStore('files');
  const keys = await new Promise<IDBValidKey[]>((res, rej) => {
    const r = s.getAllKeys();
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  const want = ids ? new Set(ids) : null;
  const out = new Map<string, Blob>();
  for (const k of keys) {
    if (typeof k !== 'string' || (want && !want.has(k))) continue;
    const blob = await new Promise<unknown>((res, rej) => {
      const r = d.transaction('files').objectStore('files').get(k);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    if (blob instanceof Blob) out.set(k, blob);
  }
  return out;
}
/** Keep a file under its own id (one imported): a file is its id, so one already kept is left as it is. */
export async function keepFileAs(id: string, blob: Blob): Promise<boolean> {
  const d = await db();
  const t = d.transaction('files', 'readwrite');
  const s = t.objectStore('files');
  let added = false;
  const r = s.getKey(id);
  r.onsuccess = () => {
    if (r.result === undefined) {
      s.put(blob, id);
      added = true;
    }
  };
  await done(t);
  return added;
}
