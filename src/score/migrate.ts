// Saved objects from earlier versions, read as this one: done once, when they are loaded.
import { chain, get, instantiate, kindOf, set } from './model.ts';
import type { Range, Store } from './types.ts';
export type Loose = Record<string, unknown>;
export const isObj = (x: unknown): x is Loose => typeof x === 'object' && x !== null;
/** Version 1 to 2: lengths are ranges, the three lists are choices, the mallet is two values, the name is the object's. */
export function migrateOwn(own: Loose): Loose {
  const out: Loose = { ...own };
  if (typeof out['length'] === 'number') out['length'] = { min: out['length'], max: out['length'] };
  const media = (x: unknown): unknown =>
    typeof x === 'string'
      ? { name: '', src: x }
      : isObj(x) && typeof x['asset'] === 'string'
        ? {
            name: x['name'] ?? '',
            src: `asset:${x['asset']}`,
            ...(typeof x['length'] === 'number' ? { length: x['length'] } : {}),
          }
        : x;
  for (const key of ['texts', 'images', 'sounds']) {
    const list = out[key];
    delete out[key];
    if (Array.isArray(list)) out['choices'] = key === 'texts' ? list : list.map(media);
  }
  const m = out['mallet'];
  delete out['mallet'];
  if (isObj(m)) {
    out['contact'] = m['contactDurationSeconds'];
    out['shape'] = m['shapeExponent'];
  }
  const bell = out['bell'];
  if (isObj(bell)) {
    if (!out['name'] && typeof bell['name'] === 'string' && bell['name']) out['name'] = bell['name'];
    out['bell'] = { ...bell, name: '' };
  }
  return out;
}

/** Version 4 to 5: what was called length is the duration (an object's own, and a sound's in its choices). */
export function renameDuration(own: Loose): Loose {
  const out: Loose = { ...own };
  if ('length' in out) {
    out['duration'] = out['length'];
    delete out['length'];
  }
  const list = out['choices'];
  if (Array.isArray(list))
    out['choices'] = list.map((c: unknown) => {
      if (!isObj(c) || !('length' in c)) return c;
      const { length, ...rest } = c;
      return { ...rest, duration: length };
    });
  return out;
}

/** Version 6: a repeat as many as fit says it as a duration does, 'fill' (it was 'all'). */
export function fillRepeat(own: Loose): Loose {
  return own['repeat'] === 'all' ? { ...own, repeat: 'fill' } : own;
}

/** What texts and images lasted before version 3, where the built-ins said it. */
const OLD_DURATION: Readonly<Record<string, number>> = {
  text: 30,
  image: 60,
  'text:settling': 20,
  'text:instruction': 20,
};
/**
 * Version 2 to 3: a text or image takes no time; it shows until the next takes its place. The time
 * one took becomes a silence after it, so a score keeps its timing.
 */
export function untimeMedia(S: Store): void {
  const took = (id: string): Range | null => {
    for (const oid of chain(S, id)) {
      const o = get(S, oid);
      if (!o) continue;
      const l = o.own.duration;
      if (l && l !== 'fill') return l;
      const old = OLD_DURATION[o.id];
      if (old !== undefined && !S.user[o.id]) return { min: old, max: old };
    }
    return null;
  };
  const media = (id: string): boolean => {
    const k = kindOf(S, id);
    return k === 'text' || k === 'image';
  };
  for (const o of Object.values(S.user)) {
    const list = o.own.contents;
    if (!list) continue;
    o.own.contents = list.flatMap((c) => {
      const r = media(c) ? took(c) : null;
      if (!r || r.max <= 0) return [c];
      const sil = instantiate(S, 'silence');
      set(S, sil, 'duration', r);
      return [c, sil];
    });
  }
  for (const [id, o] of Object.entries(S.user)) if (media(id)) delete o.own.duration;
}
