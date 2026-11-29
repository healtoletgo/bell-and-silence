// Names: lengths said plainly, and an object's display name ("Name · word" for one change).
import { KIND } from './kinds.ts';
import { changedKeys, kindOf, obj, resolve } from './model.ts';
import type { PropKey, Range, Store } from './types.ts';

export function fmtLen(sec: number): string {
  if (sec === Number.POSITIVE_INFINITY) return '';
  if (sec < 60) return `${Math.round(sec)} s`;
  // an hour or more reads in hours and minutes: 2 h, 1 h 30 min
  if (sec >= 3600) {
    const all = Math.round(sec / 60);
    const h = Math.floor(all / 60);
    const mm = all - h * 60;
    return mm ? `${h} h ${mm} min` : `${h} h`;
  }
  const m = Math.floor(sec / 60);
  const s = Math.round(sec - m * 60);
  if (!s) return `${m} min`;
  return s === 60 ? `${m + 1} min` : `${m} min ${s} s`;
}
/** A time on the clock: 4:05, or 1:05:00 past an hour. */
export function fmtClock(t: number): string {
  const s = Math.round(t);
  const ss = String(s % 60).padStart(2, '0');
  // past an hour: 1:05:00
  if (s >= 3600) return `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${ss}`;
  return `${Math.floor(s / 60)}:${ss}`;
}
export function fmtRange(r: Range): string {
  if (r.min === r.max) return fmtLen(r.min);
  if (r.min >= 60 && r.max >= 60 && r.min % 60 === 0 && r.max % 60 === 0) return `${r.min / 60}–${r.max / 60} min`;
  return `${fmtLen(r.min)}–${fmtLen(r.max)}`;
}

/** A word for one change; null when there is no short word. */
function changeWord(S: Store, id: string, key: PropKey): string | null {
  const o = obj(S, id);
  const inherited = <K extends PropKey>(k: K) => (o.proto ? resolve(S, o.proto, k) : undefined);
  switch (key) {
    case 'length': {
      const v = resolve(S, id, 'length');
      return v === 'fill' ? 'fill' : v ? fmtRange(v) : null;
    }
    case 'repeat': {
      const v = resolve(S, id, 'repeat');
      return v == null ? 'once' : v === 'all' ? 'as many as fit' : `${v}×`;
    }
    case 'force': {
      const v = resolve(S, id, 'force');
      const inh = inherited('force');
      return typeof v === 'number' && typeof inh === 'number' ? (v < inh ? 'soft' : 'firm') : null;
    }
    case 'pitch': {
      const v = resolve(S, id, 'pitch');
      const inh = inherited('pitch');
      if (typeof v !== 'number') return null;
      return typeof inh === 'number' ? (v < inh ? 'deep' : 'high') : 'retuned';
    }
    case 'ring': {
      const v = resolve(S, id, 'ring');
      const inh = inherited('ring');
      return typeof v === 'number' && typeof inh === 'number' ? (v < inh ? 'short' : 'long') : null;
    }
    case 'choices': {
      const k = kindOf(S, id);
      return k ? `own ${KIND[k].plural.toLowerCase()}` : null;
    }
    default:
      return null;
  }
}

/** The name it is shown by: its own, or the one derived from its prototype and its changes. */
export function displayName(S: Store, id: string): string {
  return obj(S, id).own.name || derivedName(S, id);
}
/** The name it would have without a name of its own: "Base", or "Base · word" for one change. */
export function derivedName(S: Store, id: string): string {
  const o = obj(S, id);
  const base = o.proto ? displayName(S, o.proto) : o.id.charAt(0).toUpperCase() + o.id.slice(1);
  const ch = changedKeys(S, id).filter((k) => k !== 'name');
  const first = ch[0];
  if (first === undefined) return base;
  // the mallet is two values that change together
  const w = ch.every((k) => k === 'contact' || k === 'shape')
    ? 'new mallet'
    : ch.length === 1
      ? changeWord(S, id, first)
      : null;
  // with no short word for the change, the name stays plain: the dot beside it says it changed
  return w ? `${base} · ${w}` : base;
}
