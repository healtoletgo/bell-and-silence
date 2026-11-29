// Images and sounds people add, kept in this browser's IndexedDB. An entry in an object names its asset.
import { ensureAudio } from '../bells/index.ts';
import type { Asset, Choice, SoundAsset } from '../score/index.ts';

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
/** A URL to show or play an entry: the URL itself, or an object URL for its asset ('' if it is gone). */
export async function assetUrl(entry: Choice): Promise<string> {
  if (typeof entry === 'string') return entry;
  const hit = urls.get(entry.asset);
  if (hit) return hit;
  const d = await db();
  const blob = await new Promise<Blob | null>((res) => {
    const r = d.transaction('files').objectStore('files').get(entry.asset);
    r.onsuccess = () => res(r.result instanceof Blob ? r.result : null);
    r.onerror = () => res(null);
  });
  if (!blob) return '';
  const u = URL.createObjectURL(blob);
  urls.set(entry.asset, u);
  return u;
}
/** Keep an image, at most 1600 px on its long side. */
export async function imageEntry(file: File): Promise<Asset> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const cv = document.createElement('canvas');
  cv.width = Math.round(bmp.width * k);
  cv.height = Math.round(bmp.height * k);
  cv.getContext('2d')?.drawImage(bmp, 0, 0, cv.width, cv.height);
  const blob = await new Promise<Blob | null>((res) => cv.toBlob(res, 'image/jpeg', 0.88));
  if (!blob) throw new Error(`Could not read ${file.name}`);
  return { asset: await putAsset(blob), name: file.name };
}
/** Keep a sound, with its length. */
export async function soundEntry(file: File): Promise<SoundAsset> {
  const buf = await ensureAudio().ctx.decodeAudioData(await file.arrayBuffer());
  return { asset: await putAsset(file), name: file.name, length: buf.duration };
}
