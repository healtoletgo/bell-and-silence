// Export and Import: what is kept, carried out as one file and merged back in (merge.ts). Export
// everything (Home's ⋯), Export definition (any thing's ⋯: it, and what it uses), and Import (Home's
// ⋯: any such file, or a bell file of old). A bell exports its sound too (bells/files.ts).
import { parsePatchFile } from '../bells/files.ts';
import { base64Of, el, fail, saveFile, toast } from '../dom.ts';
import { type Bundle, FORMAT, isGone, type Kept, merge } from '../merge.ts';
import type { Obj } from '../score/index.ts';
import * as K from '../score/index.ts';
import { everything, mergeIn } from '../time/db.ts';
import type { Session } from '../time/session.ts';
import { assetsNamed, keepFileAs, keptFiles } from './media.ts';
import { keepBell, keptObjects, mutate, readObjects, S, takeMerged, VERSION } from './store.ts';
import { render } from './ui.ts';

// ---------- out ----------
const toBase64 = async (b: Blob): Promise<string> => base64Of(new Uint8Array(await b.arrayBuffer()));
async function bundleOf(objects: Kept<Obj>[], sessions: Kept<Session>[], files: Map<string, Blob>): Promise<Bundle> {
  const assets: Bundle['assets'] = {};
  for (const [id, b] of files) assets[id] = { type: b.type, data: await toBase64(b) };
  return { format: FORMAT, version: VERSION, objects, sessions, assets };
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
/** Import: a file chosen, merged in (a Bell & Silence file), or a bell file of old kept as a bell; then `after` (Home reads its sessions again). */
export function importFile(after: () => void = render): void {
  const f = el('input');
  f.type = 'file';
  f.accept = '.json,application/json';
  f.addEventListener('change', () => {
    const file = f.files?.[0];
    if (file)
      file
        .text()
        .then(importText)
        .then(after)
        .catch((err: unknown) => fail('import that file', err));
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
async function importText(text: string): Promise<void> {
  const x = JSON.parse(text) as Record<string, unknown>;
  if (x['format'] !== FORMAT) {
    // a bell file, as bells were exported before definitions
    const p = parsePatchFile(text);
    mutate(() => keepBell(p, K.freeName(S, 'bell', p.bell.name || 'Bell')), `Imported ${p.bell.name || 'the bell'}.`);
    return;
  }
  const version = x['version'];
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1)
    throw new Error('it does not say which version made it');
  if (version > VERSION) throw new Error('it was made by a newer Bell & Silence; update to open it');
  const list = Array.isArray(x['objects']) ? (x['objects'] as unknown[]) : [];
  const live = readObjects(
    list.filter((k) => !isTombstone(k)),
    version,
  );
  // a stamp that is not a time would break the order merge keeps: it is no stamp
  for (const o of Object.values(live)) if (!Number.isFinite(o.written)) delete o.written;
  const incoming: Bundle = {
    format: FORMAT,
    version,
    objects: [...Object.values(live), ...list.filter(isTombstone)],
    sessions: (Array.isArray(x['sessions']) ? (x['sessions'] as unknown[]) : []).filter(isSessionKept),
    assets: K.isObj(x['assets']) ? (x['assets'] as Bundle['assets']) : {},
  };
  // files first: what comes in names them
  let files = 0;
  for (const [id, a] of Object.entries(incoming.assets)) {
    if (!K.isObj(a) || typeof a.data !== 'string' || typeof a.type !== 'string') continue;
    const bytes = Uint8Array.from(atob(a.data), (c) => c.charCodeAt(0));
    if (await keepFileAs(id, new Blob([bytes], { type: a.type }))) files++;
  }
  // objects: the merge of yours and theirs, taken in through the one gate
  const mine = keptObjects();
  const merged = merge({ format: FORMAT, version: VERSION, objects: mine, sessions: [], assets: {} }, incoming);
  const before = new Map(mine.map((k) => [k.id, JSON.stringify(k)]));
  const changed = merged.objects.filter((k) => !isGone(k) && before.get(k.id) !== JSON.stringify(k)) as Obj[];
  const renames = takeMerged(merged.objects);
  // sessions: each by id against what is kept here, tombstones too: the later stays
  let sessions = 0;
  for (const s of incoming.sessions) if ((await mergeIn(s)) && !isGone(s)) sessions++;
  toast(said(changed, sessions, files, renames));
}
/** What an Import brought, in words: "Merged 12 sessions and 3 practices. Evening became Evening 2." */
function said(
  objs: readonly Obj[],
  sessions: number,
  files: number,
  renames: readonly { from: string; to: string }[],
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
    ? `Merged ${parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0]}.`
    : 'Nothing new in it.';
  return [what, ...renames.map((r) => `${r.from} became ${r.to}.`)].join(' ');
}
