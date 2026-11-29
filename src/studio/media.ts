// Images and sounds people add, kept in this browser's IndexedDB. An entry in an object names its asset.
import { ensureAudio } from '../bells/index.ts';
import type { Media } from '../score/index.ts';

let dbp: Promise<IDBDatabase> | null = null;
function db(): Promise<IDBDatabase> {
  dbp ??= new Promise((res, rej) => {
    const r = indexedDB.open('bellsynth-assets', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('files');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  // a failed open is not remembered: the next use tries again
  dbp.catch(() => {
    dbp = null;
  });
  return dbp;
}
async function putAsset(blob: Blob): Promise<string> {
  const id = `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  const d = await db();
  await new Promise<void>((res, rej) => {
    const t = d.transaction('files', 'readwrite');
    t.objectStore('files').put(blob, id);
    t.oncomplete = () => res();
    t.onerror = () => rej(t.error);
    // a full disk aborts without an error event
    t.onabort = () => rej(t.error ?? new Error('this browser has no room for the file'));
  });
  return id;
}
const urls = new Map<string, string>();
const ASSET = 'asset:';
/** A URL to show or play media: its own URL, or an object URL for a kept file ('' if it is gone). */
export async function mediaUrl(m: Media): Promise<string> {
  if (!m.src.startsWith(ASSET)) return m.src;
  const id = m.src.slice(ASSET.length);
  const hit = urls.get(id);
  if (hit) return hit;
  const d = await db();
  const blob = await new Promise<Blob | null>((res) => {
    const r = d.transaction('files').objectStore('files').get(id);
    r.onsuccess = () => res(r.result instanceof Blob ? r.result : null);
    r.onerror = () => res(null);
  });
  if (!blob) return '';
  const u = URL.createObjectURL(blob);
  urls.set(id, u);
  return u;
}
/** Keep an image, at most 1600 px on its long side. */
export async function imageMedia(file: File): Promise<Media> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const cv = document.createElement('canvas');
  cv.width = Math.round(bmp.width * k);
  cv.height = Math.round(bmp.height * k);
  cv.getContext('2d')?.drawImage(bmp, 0, 0, cv.width, cv.height);
  const blob = await new Promise<Blob | null>((res) => cv.toBlob(res, 'image/jpeg', 0.88));
  if (!blob) throw new Error(`Could not read ${file.name}`);
  return { name: file.name, src: ASSET + (await putAsset(blob)) };
}
/** Keep a sound, with its length. */
export async function soundMedia(file: File): Promise<Media> {
  const buf = await ensureAudio().ctx.decodeAudioData(await file.arrayBuffer());
  return { name: file.name, src: ASSET + (await putAsset(file)), length: buf.duration };
}
