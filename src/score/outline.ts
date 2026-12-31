// A practice with no words in it, for a failure's report, which is public: what it is made of, how long each part lasts and how
// each bell is struck, as lines of text. A field is written only when it is named here, so what a person writes (names, notes,
// lines of text, what a file is called) stays out, and so does any field added later until it is named.
import { SHAPING_KEYS } from '../engine/index.ts';
import { contents, get, kindOf, resolve } from './model.ts';
import type { Item, Layout } from './time.ts';
import type { Choice, PropKey, Range, Store } from './types.ts';

/** What is written as it is, when it was changed: numbers, 'fill', a voice. */
const PLAIN = [
  'duration',
  'repeat',
  'force',
  'contact',
  'shape',
  'inhale',
  'holdIn',
  'exhale',
  'holdOut',
  'voice',
  'rate',
  'variability',
  'coherence',
  ...SHAPING_KEYS,
] as const satisfies readonly PropKey[];

const num = (n: number): string => (Number.isFinite(n) ? String(Math.round(n * 1000) / 1000) : '∞');
const isRange = (v: unknown): v is Range => typeof v === 'object' && v !== null && 'min' in v && 'max' in v;
function plain(v: unknown): string | null {
  if (v === null) return 'none';
  if (typeof v === 'number') return num(v);
  if (isRange(v)) return v.min === v.max ? num(v.min) : `${num(v.min)}–${num(v.max)}`;
  // the words the app itself has for a value; never a string a person typed
  return v === 'fill' || v === 'ocean' || v === 'person' ? v : null;
}

/** What a thing is made from, by the app's own word for it (the nearest built-in it lists, else its kind), and what was changed from that. */
function madeFrom(S: Store, id: string): { base: string; own: Set<string> } {
  const own = new Set<string>();
  for (let o = get(S, id), n = 0; o && n < 1000; o = get(S, o.proto), n++) {
    if (!S.user[o.id] && (o.catalog || o.proto === null)) return { base: o.id, own };
    for (const k of Object.keys(o.own)) own.add(k);
  }
  return { base: 'nothing', own };
}
/** What a list chooses from, by sort: `3 texts`, `scene:hills`, `a picture`. */
function sorts(choices: readonly Choice[]): string {
  const texts = choices.filter((c) => typeof c === 'string');
  const media = choices.flatMap((c) => (typeof c === 'string' ? [] : [c]));
  return [
    ...(texts.length
      ? [
          `${texts.length} text${texts.length === 1 ? '' : 's'}, the longest ${Math.max(...texts.map((t) => t.length))} characters`,
        ]
      : []),
    ...media.map((m) =>
      /^scene:[a-z0-9:#]+$/i.test(m.src) ? m.src : `a file${m.duration === undefined ? '' : ` of ${num(m.duration)}s`}`,
    ),
  ].join(', ');
}

/** The practice `id` as lines, each part indented under what holds it; with its layout, when each starts and how long it lasts. */
export function outline(S: Store, id: string, L: Layout | null): string {
  const laid = new Map<string, Item>();
  const note = (it: Item): void => {
    const at = it.path.join('.');
    if (!laid.has(at)) laid.set(at, it);
    for (const c of [...(it.children ?? []), ...(it.runs ?? [])]) note(c);
  };
  if (L) note(L.item);
  const lines: string[] = [];
  const write = (one: string, path: readonly number[], holders: readonly string[]): void => {
    const { base, own } = madeFrom(S, one);
    const parts = [base];
    // the build says what a built-in is: only what was changed from it is written
    for (const key of PLAIN) {
      const said = own.has(key) ? plain(resolve(S, one, key)) : null;
      if (said !== null) parts.push(`${key}=${said}`);
    }
    if (own.has('choices')) parts.push(`(${sorts(resolve(S, one, 'choices') ?? []) || 'an empty list'})`);
    const bell = own.has('bell') ? resolve(S, one, 'bell') : null;
    if (bell) parts.push(`(its own bell, ${bell.modes.length} modes from ${num(bell.modes[0]?.frequencyHz ?? 0)} Hz)`);
    const it = laid.get(path.join('.'));
    if (it) {
      if (it.t !== null) parts.push(`at ${num(it.t)}s`);
      parts.push(`for ${num(it.len)}s`);
      if (it.iterations !== undefined) parts.push(`×${num(it.iterations)}`);
    }
    lines.push(`${'  '.repeat(path.length)}${parts.join(' ')}`);
    if (kindOf(S, one) !== 'score') return;
    if (holders.includes(one)) {
      lines.push(`${'  '.repeat(path.length + 1)}(itself again)`);
      return;
    }
    for (const [i, c] of contents(S, one).entries()) write(c, [...path, i], [...holders, one]);
  };
  write(id, [], []);
  return lines.join('\n');
}
