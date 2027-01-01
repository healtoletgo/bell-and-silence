// Export and Import: what is kept, carried out as one file and merged back in (merge.ts). Export
// everything and Import (the Sync page; any such file, or a bell file of old), and Export definition
// (any thing's ⋯: it, and what it uses). A bell exports its sound too (bells/files.ts). Taking a
// bundle in (takeIn) is shared with sync (devices.ts).

import { NEWER, NOT_OURS, parsePatchFile } from '../bells/files.ts';
import { el, fail, noteError, saveFile } from '../dom.ts';
import { Said } from '../errors.ts';
import {
  type Bundle,
  base64Of,
  blobOf,
  canonical,
  FORMAT,
  isGone,
  type Kept,
  merge,
  mergeKept,
  type Rename,
  written,
} from '../merge.ts';
import type { Obj } from '../score/index.ts';
import * as K from '../score/index.ts';
import { everything, mergeIn } from '../time/db.ts';
import { ratingOf, type Session } from '../time/session.ts';
import { assetsNamed, keepFileAs, keptFiles } from './media.ts';
import { keepBell, keptObjects, mutate, readObjects, S, takeMerged, VERSION } from './store.ts';
import { render } from './ui.ts';

// ---------- out ----------
const toBase64 = async (b: Blob): Promise<string> => base64Of(new Uint8Array(await b.arrayBuffer()));
/** A bundle of these things, in id order (the same things are the same text), and these files inside it (base64). */
export async function bundleOf(
  objects: Kept<Obj>[],
  sessions: Kept<Session>[],
  files: Map<string, Blob>,
): Promise<Bundle> {
  const assets: Bundle['assets'] = {};
  for (const [id, b] of [...files].sort(([x], [y]) => (x < y ? -1 : 1)))
    assets[id] = { type: b.type, data: await toBase64(b) };
  return {
    format: FORMAT,
    version: VERSION,
    objects: mergeKept(objects, [], written),
    sessions: mergeKept(sessions, [], written),
    assets,
  };
}
const save = (name: string, b: Bundle): Promise<void> =>
  saveFile(`${name}.json`, new Blob([JSON.stringify(b)], { type: 'application/json' }));
const today = (): string => new Date().toISOString().slice(0, 10);

/** Export everything: your things, what was deleted, the sessions, and the files they use. */
export function exportEverything(): void {
  (async () => {
    const b = await bundleOf(keptObjects(), await everything(), await keptFiles());
    await save(`Bell & Silence ${today()}`, b);
  })().catch((err: unknown) => fail('export everything', err));
}
/** What a thing reaches: itself, what it is based on, what it holds, all the way down (yours only: a built-in is everywhere). */
function reach(id: string, out = new Map<string, Obj>()): Map<string, Obj> {
  const o = S.user[id];
  if (!o || out.has(id)) return out;
  out.set(id, structuredClone(o));
  if (o.proto) reach(o.proto, out);
  for (const c of o.own.contents ?? []) reach(c, out);
  return out;
}
/** Export definition: a thing, and what it uses, as a file Import takes in anywhere. */
export function exportDefinition(id: string): void {
  (async () => {
    const objects = [...reach(id).values()];
    const b = await bundleOf(objects, [], await keptFiles(assetsNamed(objects)));
    await save(K.displayName(S, id), b);
  })().catch((err: unknown) => fail('export it', err));
}
/** Export definition, of a session: what played, as a file. */
export function exportSession(s: Session): void {
  bundleOf([], [s], new Map())
    .then((b) => save(`${s.name} ${new Date(s.stretches[0]?.wall ?? s.written).toISOString().slice(0, 10)}`, b))
    .catch((err: unknown) => fail('export the session', err));
}

// ---------- in ----------
/** How an Import stands, for the page to say under its word. */
export interface Imported {
  words: string;
  bad?: boolean;
  /** still reading it */
  busy?: boolean;
}
/** Import: a file chosen, merged in (a Bell & Silence file), or a bell file of old kept as a bell.
 * `told` hears what came of it, as it goes; `after` draws what came in. */
export function importFile(told: (i: Imported) => void, after: () => void = render): void {
  const f = el('input');
  f.type = 'file';
  f.accept = '.json,application/json';
  f.addEventListener('change', () => {
    const file = f.files?.[0];
    if (!file) return;
    told({ words: `Importing ${file.name}…`, busy: true });
    file
      .text()
      .then(importText)
      .then((words) => {
        told({ words });
        after();
      })
      .catch((err: unknown) => {
        // a wrong or a newer file, refused before anything was taken in: said where it was chosen
        const wrong = err instanceof Said && (err.message === NOT_OURS || err.message === NEWER);
        if (wrong) noteError(`import ${file.name}`, err);
        else fail(['import', file.name], err);
        const why = err instanceof Error ? err.message : String(err);
        told({
          words: `Could not import ${file.name}: ${why.replace(/\.$/, '')}.${wrong ? ' Nothing here was changed.' : ''}`,
          bad: true,
        });
      });
  });
  f.click();
}
const isTombstone = (k: unknown): k is { id: string; deleted: number } =>
  K.isObj(k) && typeof k['id'] === 'string' && Number.isFinite(k['deleted']);
/** A session, or a session's tombstone, as far as merging it needs: its id, and a stamp that is a time. */
const isSessionKept = (k: unknown): k is Kept<Session> =>
  isTombstone(k) ||
  (K.isObj(k) &&
    typeof k['id'] === 'string' &&
    typeof k['of'] === 'string' &&
    Array.isArray(k['stretches']) &&
    K.isObj(k['played']) &&
    Number.isFinite(k['written']));
/** A session read from a file keeps a rating only when it is one (1 to RATING_MAX): any other is none. */
function ratedRight(k: Kept<Session>): Kept<Session> {
  if (isTombstone(k) || !('rating' in k) || ratingOf(k.rating) !== undefined) return k;
  const { rating: _not, ...rest } = k;
  return rest;
}
export async function importText(text: string): Promise<string> {
  let x: Record<string, unknown>;
  try {
    x = JSON.parse(text) as Record<string, unknown>;
  } catch (err) {
    throw new Said(NOT_OURS, { cause: err });
  }
  if (!K.isObj(x)) throw new Said(NOT_OURS);
  if (x['format'] !== FORMAT) {
    // a bell file, as bells were exported before definitions
    const p = parsePatchFile(text);
    mutate(() => keepBell(p, K.freeName(S, 'bell', p.bell.name || 'Bell')), `Imported ${p.bell.name || 'the bell'}.`);
    return `Imported ${p.bell.name || 'the bell'}.`;
  }
  const t = await takeIn(bundleFrom(x));
  // a copied state (state.ts) names the files it could not carry
  const app = x['app'];
  const left = K.isObj(app) && Array.isArray(app['files']) ? app['files'].length : 0;
  const without = left
    ? ` ${left === 1 ? 'One sound or picture was' : `${left} sounds and pictures were`} not in it.`
    : '';
  const lost = t.unread ? ` ${t.unread} in the file could not be read.` : '';
  return said(t.objects, t.sessions, t.files, t.renames, t.changed) + lost + without;
}
/** A bundle as a file has it (parsed), read as this version keeps one: it throws when it is not one, or is newer. */
export function bundleFrom(x: Record<string, unknown>): Read {
  if (x['format'] !== FORMAT) throw new Error('it is not a Bell & Silence file');
  const version = x['version'];
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1)
    throw new Error('it does not say which version made it');
  if (version > VERSION) throw new Said(NEWER);
  const listOf = (key: string): unknown[] => {
    const v = x[key] ?? [];
    if (!Array.isArray(v)) throw new Error(`its ${key} are not a list`);
    return v;
  };
  const list = listOf('objects');
  const rest = list.filter((k) => !isTombstone(k));
  const live = readObjects(rest, version);
  const listed = listOf('sessions');
  const readable = listed.filter(isSessionKept);
  const sessions = readable.map(ratedRight);
  if (x['assets'] !== undefined && !K.isObj(x['assets'])) throw new Error('its files are not a list by id');
  // a stamp that is not a time would break the order merge keeps: it is no stamp
  for (const o of Object.values(live)) if (!Number.isFinite(o.written)) delete o.written;
  return {
    format: FORMAT,
    version,
    objects: [...Object.values(live), ...list.filter(isTombstone)],
    sessions,
    lost: {
      thing: rest.length - Object.keys(live).length,
      session: listed.length - readable.length,
      rating: sessions.filter((k, i) => k !== readable[i]).length,
    },
    assets: K.isObj(x['assets']) ? (x['assets'] as Bundle['assets']) : {},
  };
}
/** A bundle as read, and how many of each kind of thing in it could not be. */
type Read = Bundle & { lost: { thing: number; session: number; rating: number } };
/** What taking a bundle in brought: your things it changed, the sessions and files new here, and the names given way. */
export interface TakenIn {
  objects: Obj[];
  sessions: number;
  files: number;
  renames: Rename[];
  /** whether anything kept here changed (a deleting too, which the counts leave out) */
  changed: boolean;
  /** what could not be read of it, counted in words ("2 sessions"); '' when all was */
  unread: string;
}
/**
 * Take a bundle in (Import, and a sync): its files kept by id, its objects merged
 * with yours through the one gate, its sessions merged one by one against what is kept here.
 */
export async function takeIn(incoming: Read): Promise<TakenIn> {
  // files first: what comes in names them
  let files = 0;
  let badFiles = 0;
  for (const [id, a] of Object.entries(incoming.assets)) {
    let blob: Blob | null = null;
    try {
      blob = blobOf(a);
    } catch (err) {
      noteError('read a file that came in', err);
    }
    if (!blob) badFiles++;
    else if (await keepFileAs(id, blob)) files++;
  }
  // objects: the merge of yours and theirs, taken in through the one gate (only when it changes them)
  const mine = keptObjects();
  const merged = merge({ format: FORMAT, version: VERSION, objects: mine, sessions: [], assets: {} }, incoming);
  const before = new Map(mine.map((k) => [k.id, canonical(k)]));
  const objects = merged.objects.filter((k) => !isGone(k) && before.get(k.id) !== canonical(k)) as Obj[];
  const same = merged.objects.length === mine.length && merged.objects.every((k) => before.get(k.id) === canonical(k));
  const { renames, dropped } = same ? { renames: [], dropped: 0 } : takeMerged(merged.objects);
  // sessions: each by id against what is kept here, tombstones too: the later stays (only those that differ are tried)
  const kept = new Map((await everything()).map((k) => [k.id, canonical(k)]));
  let sessions = 0;
  let changed = !same || files > 0;
  for (const s of incoming.sessions)
    if (kept.get(s.id) !== canonical(s) && (await mergeIn(s))) {
      changed = true;
      if (!isGone(s)) sessions++;
    }
  const { thing, session, rating } = incoming.lost;
  const counts = { thing: thing + dropped, session, rating, file: badFiles };
  const parts = Object.entries(counts)
    .filter(([, n]) => n)
    .map(([w, n]) => `${n} ${w}${n === 1 ? '' : 's'}`);
  const unread = listed(parts);
  // from another device, this is the only word on it: it stays there as it was
  if (unread) noteError('read everything that came in', new Error(`${unread} could not be read`));
  return { objects, sessions, files, renames, changed, unread };
}
/** The names a merge gave way, in words: "Evening became Evening 2." (Import says them, and a sync). */
export const renamed = (renames: readonly { from: string; to: string }[]): string =>
  renames.map((r) => `You had two called “${r.from}”; one is now “${r.to}”.`).join(' ');
const listed = (parts: readonly string[]): string =>
  parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : (parts[0] ?? '');
/** What an Import brought, in words: "Added 12 sessions and 3 practices. Evening became Evening 2." */
function said(
  objs: readonly Obj[],
  sessions: number,
  files: number,
  renames: readonly { from: string; to: string }[],
  changed: boolean,
): string {
  const count = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;
  const kinds = new Map<string, number>();
  for (const o of objs) {
    if (!o.catalog && !o.draft) continue;
    const k = K.kindOf(S, o.id);
    if (!k) continue;
    const word = k === 'score' ? (K.isPiece(S, o.id) ? 'piece' : 'practice') : k;
    kinds.set(word, (kinds.get(word) ?? 0) + 1);
  }
  const parts = [
    ...(sessions ? [count(sessions, 'session', 'sessions')] : []),
    ...[...kinds].map(([w, n]) => count(n, w, `${w === 'practice' ? 'practices' : `${w}s`}`)),
    ...(files ? [count(files, 'file', 'files')] : []),
  ];
  const what = parts.length
    ? `Added ${listed(parts)}.`
    : changed
      ? 'Deletions in it were applied.'
      : 'Nothing new in it.';
  return renames.length ? `${what} ${renamed(renames)}` : what;
}
