// Names: lengths said plainly, and an object's display name ("Name · word" for one change).
import { KIND } from './kinds.ts';
import { changedKeys, kindOf, obj, resolve } from './model.ts';
import type { PropKey, Range, Store } from './types.ts';

export function fmtLen(sec: number): string {
  if (sec === Number.POSITIVE_INFINITY) return '';
  const all = Math.round(sec);
  if (all < 60) return `${all} s`;
  // hours, minutes and seconds, each said only when it is not zero: 2 h, 1 h 30 min, 2 min 5 s
  const h = Math.floor(all / 3600);
  const m = Math.floor(all / 60) % 60;
  const s = all % 60;
  return [h ? `${h} h` : '', m ? `${m} min` : '', s ? `${s} s` : ''].filter(Boolean).join(' ');
}
/**
 * A length as people type it, in seconds; null when it is not one. Any of hours, minutes and
 * seconds ("1 h 30 min", "1h30m", "90 min", "45 s", "1.5 h"), or a clock ("1:30:00", "2:30");
 * a bare number is minutes.
 */
export function parseLen(text: string): number | null {
  const t = text.trim().toLowerCase();
  if (!t) return null;
  const clock = t.match(/^(\d+):(\d{1,2})(?::(\d{1,2}))?$/);
  if (clock) {
    const [a, b, c] = [Number(clock[1]), Number(clock[2]), clock[3] === undefined ? null : Number(clock[3])];
    return c === null ? a * 60 + b : a * 3600 + b * 60 + c;
  }
  if (/^\d+(\.\d+)?$/.test(t)) return Number(t) * 60;
  const unit: Record<string, number> = { h: 3600, m: 60, s: 1 };
  const re = /(\d+(?:\.\d+)?)\s*(hours?|hrs|hr|h|minutes?|mins|min|m|seconds?|secs|sec|s)(?![a-z])\s*/y;
  let total = 0;
  let at = 0;
  while (at < t.length) {
    re.lastIndex = at;
    const m = re.exec(t);
    if (!m) return null;
    total += Number(m[1]) * (unit[(m[2] ?? 's')[0] ?? 's'] ?? 1);
    at = re.lastIndex;
  }
  return total;
}
export function fmtClock(t: number): string {
  const s = Math.round(t);
  const ss = String(s % 60).padStart(2, '0');
  // past an hour: 1:05:00
  if (s >= 3600) return `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${ss}`;
  return `${Math.floor(s / 60)}:${ss}`;
}
export function fmtRange(r: Range): string {
  if (r.min === r.max) return fmtLen(r.min);
  if (r.min >= 60 && r.max < 3600 && r.min % 60 === 0 && r.max % 60 === 0) return `${r.min / 60}–${r.max / 60} min`;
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
