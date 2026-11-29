// Names: lengths said plainly, and an object's display name ("Name · word" for one change).
import { changedKeys, obj, resolve } from './model.ts';
import type { PropKey, Range, Store } from './types.ts';

export function fmtLen(sec: number): string {
  if (sec === Number.POSITIVE_INFINITY) return '';
  if (sec < 60) return `${Math.round(sec)} s`;
  const m = Math.floor(sec / 60);
  const s = Math.round(sec - m * 60);
  if (!s) return `${m} min`;
  return s === 60 ? `${m + 1} min` : `${m} min ${s} s`;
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
      if (v === 'fill') return 'fill';
      return typeof v === 'object' ? fmtRange(v) : fmtLen(Number(v));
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
    case 'texts':
    case 'images':
    case 'sounds':
      return `own ${key}`;
    default:
      return null;
  }
}

/** The name it is shown by; `derived` ignores its own name (what it would be called without one). */
export function displayName(S: Store, id: string, derived = false): string {
  const o = obj(S, id);
  if (o.own.name && !derived) return o.own.name;
  const base = o.proto ? displayName(S, o.proto) : o.id.charAt(0).toUpperCase() + o.id.slice(1);
  const ch = changedKeys(S, id);
  const first = ch[0];
  if (first === undefined) return base;
  const w = ch.length === 1 ? changeWord(S, id, first) : null;
  return `${base} · ${w || 'changed'}`;
}
