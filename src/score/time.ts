// Time: lengths, ranges and layout. One algorithm for the editor and the player: every object is
// measured (lay), giving a tree of lengths and offsets relative to its parent; then the tree is
// placed on the timeline. DESIGN.md, v4, time.
import { Bug, Said } from '../errors.ts';
import { KIND } from './kinds.ts';
import { contents, kindOf, resolve } from './model.ts';
import type { Choice, Kind, Range, Repeat, Store } from './types.ts';

const MAX_DEPTH = 64;
/** Steps a layout may take; past it the score has too many repetitions to lay out, and says so. */
const MAX_LAYOUT_WORK = 1_000_000;
/**
 * How far an open whole (one with no end: a piece played alone) is laid out for play: a repeat with
 * no end runs this long, and is laid out again past it. The editor lays out its first run alone.
 */
const OPEN_HORIZON = 12 * 3600;
const OPEN = Number.POSITIVE_INFINITY;
const EPS = 1e-9;
const ZERO: Range = { min: 0, max: 0 };

/** A fill: something whose duration is the time that is left. */
function isFill(S: Store, id: string): boolean {
  const k = kindOf(S, id);
  // a score that fills is a piece, laid out by its contents, never a gap (see isPiece)
  return !!k && k !== 'score' && KIND[k].durations.includes('fill') && resolve(S, id, 'duration') === 'fill';
}
/**
 * A piece: a score meant to go inside others (its duration is fill); otherwise a score is a practice.
 * A score made from a practice stays a practice whatever its duration: set to ∞ it is still one.
 * One of yours (or a draft) made from nothing but the bare kind, which an import, a link, a sync or an
 * older build can give, is a practice too, so that it is on Home; a built-in such as this is a piece.
 */
export function isPiece(S: Store, id: string): boolean {
  if (kindOf(S, id) !== 'score' || resolve(S, id, 'duration') !== 'fill') return false;
  const mine = S.user[id];
  if ((mine?.catalog || mine?.draft) && mine.proto === 'score') return false;
  const from = mine?.proto ?? S.builtin[id]?.proto;
  // every score's chain ends at the bare kind; only what is made from something more can be from a practice
  const base = from ? (S.user[from] ?? S.builtin[from]) : undefined;
  return !(from && base?.proto && !isPiece(S, from));
}
export const repeatOf = (S: Store, id: string): Repeat => resolve(S, id, 'repeat') ?? null;
/** The number of runs a repeat allows; 'fill' is unbounded. */
const limitOf = (rep: Exclude<Repeat, null>): number => (rep === 'fill' ? Number.POSITIVE_INFINITY : rep);
/** An exact duration in seconds; null when the duration is a range, a fill, or there is none. */
export function exactOf(S: Store, id: string): number | null {
  const v = resolve(S, id, 'duration');
  return typeof v === 'object' && v.min === v.max ? v.min : null;
}

// ---------- strikes: a bell after a bell waits a second ----------
/** The least time between two strikes: ding, one Mississippi, ding. */
const STRIKE_GAP = 1;
/**
 * Whether it begins (or, `end`, ends) with a strike: true for a bell, false for anything that
 * takes time (a silence, a sound), null for what takes none and is passed over (a text, an image,
 * an empty score). A repeat that waits after each run, ending as it begins, ends with no strike.
 */
function strikeEdge(S: Store, id: string, end: boolean, depth = 0): boolean | null {
  const k = kindOf(S, id);
  if (k === 'bell') return true;
  // what takes no time and strikes nothing is passed over: a text, an image, a breath, a heart
  if (k === 'text' || k === 'image' || k === 'breath' || k === 'heart') return null;
  if (k !== 'score') return false;
  if (depth > MAX_DEPTH) return false;
  if (end && repeatOf(S, id) != null && wraps(S, id, depth)) return false;
  const list = contents(S, id);
  for (const c of end ? [...list].reverse() : list) {
    const e = strikeEdge(S, c, end, depth + 1);
    if (e !== null) return e;
  }
  return null;
}
/** A score whose run ends with a strike and begins with one: each run waits STRIKE_GAP after it. */
function wraps(S: Store, id: string, depth = 0): boolean {
  const list = contents(S, id);
  let last: boolean | null = null;
  for (const c of [...list].reverse()) {
    last = strikeEdge(S, c, true, depth + 1);
    if (last !== null) break;
  }
  return last === true && strikeEdge(S, id, false, depth) === true;
}
/** The wait after each of a score's contents: STRIKE_GAP where a strike is next struck after a strike. */
function strikeGaps(S: Store, id: string, depth = 0): number[] {
  const list = contents(S, id);
  const gaps = list.map(() => 0);
  list.forEach((c, i) => {
    if (strikeEdge(S, c, true, depth + 1) !== true) return;
    for (let j = i + 1; j < list.length; j++) {
      const e = strikeEdge(S, list[j] ?? '', false, depth + 1);
      if (e === null) continue;
      if (e) gaps[i] = STRIKE_GAP;
      break;
    }
  });
  return gaps;
}
const sum = (xs: readonly number[]): number => xs.reduce((a, x) => a + x, 0);
/** The waits in one run of a score: between its contents, and after it when it repeats and wraps. */
const runGaps = (S: Store, id: string, depth = 0): number =>
  sum(strikeGaps(S, id, depth)) + (repeatOf(S, id) != null && wraps(S, id, depth) ? STRIKE_GAP : 0);

export function isElastic(S: Store, id: string): boolean {
  const k = kindOf(S, id);
  if (k && k !== 'score' && KIND[k].durations.includes('fill')) return isFill(S, id);
  if (k !== 'score') return false;
  if (repeatOf(S, id) != null) return true;
  return contents(S, id).some((c) => isElastic(S, c));
}

/**
 * How long something that is not a score lasts, from the kind table: its duration if the kind has
 * one (a fill is 0 to forever), else the duration of the choice it makes if its choices are timed,
 * else an instant (a strike).
 */
function leafRange(S: Store, id: string): Range {
  const k = kindOf(S, id);
  if (!k) return ZERO;
  const spec = KIND[k];
  if (spec.durations.length) {
    const len = resolve(S, id, 'duration');
    if (len === 'fill') return { min: 0, max: Number.POSITIVE_INFINITY };
    return len ? { min: len.min, max: len.max } : ZERO;
  }
  if (spec.timedChoices) {
    const ls = (resolve(S, id, 'choices') ?? []).map(choiceLength);
    return ls.length ? { min: Math.min(...ls), max: Math.max(...ls) } : ZERO;
  }
  return ZERO;
}
const choiceLength = (c: Choice): number => (typeof c === 'object' ? (c.duration ?? 0) : 0);

/** An iteration's fixed length: fills take nothing, bounded inner repeats run to their limit, unbounded once. */
function iterRange(S: Store, id: string, depth = 0): Range {
  if (depth > MAX_DEPTH) return ZERO;
  let min = 0;
  let max = 0;
  for (const c of contents(S, id)) {
    const r = kindOf(S, c) === 'score' ? fixedRange(S, c, depth + 1) : isFill(S, c) ? ZERO : leafRange(S, c);
    min += r.min;
    max += r.max;
  }
  const g = runGaps(S, id, depth);
  return { min: min + g, max: max + g };
}
function fixedRange(S: Store, id: string, depth: number): Range {
  const it = iterRange(S, id, depth);
  const rep = repeatOf(S, id);
  const n = rep == null || rep === 'fill' ? 1 : rep;
  return { min: it.min * n, max: it.max * n };
}
/** What a fill asks for when time is short, seconds: enough to read the line before it. */
const FILL_ASKS = 10;
/**
 * What it asks for, at the least that is still all of it: every repeat once (as many as it says, inside
 * another repeat), random lengths at their maximum. `hard` cannot give way (the waits between strikes, a
 * sound's file); `silence` and `fill` shorten together when the time is short (see `squeeze`).
 */
interface Ask {
  hard: number;
  silence: number;
  fill: number;
}
function ask(S: Store, id: string, iter = false, depth = 0): Ask {
  const kind = kindOf(S, id);
  if (kind !== 'score') {
    if (isFill(S, id)) return { hard: 0, silence: 0, fill: iter ? 0 : FILL_ASKS };
    const { max } = leafRange(S, id);
    return kind === 'silence' ? { hard: 0, silence: max, fill: 0 } : { hard: max, silence: 0, fill: 0 };
  }
  const all: Ask = { hard: 0, silence: 0, fill: 0 };
  if (depth > MAX_DEPTH) return all;
  const rep = repeatOf(S, id);
  const list = contents(S, id);
  // beside a repeat, a fill only takes what the runs leave: it asks for no more than keeps two strikes apart
  const beside = list.some((c) => kindOf(S, c) === 'score' && repeatOf(S, c) != null);
  const edge = (cs: readonly string[], end: boolean): boolean =>
    cs.map((c) => strikeEdge(S, c, end, depth + 1)).find((e) => e !== null) === true;
  list.forEach((c, i) => {
    const a = ask(S, c, iter || rep != null, depth + 1);
    all.hard += a.hard;
    all.silence += a.silence;
    if (!beside || !isFill(S, c)) all.fill += a.fill;
    else if (edge(list.slice(0, i).reverse(), true) && edge(list.slice(i + 1), false)) all.fill += STRIKE_GAP;
  });
  all.hard += runGaps(S, id, depth);
  const n = iter && typeof rep === 'number' ? rep : 1;
  return { hard: all.hard * n, silence: all.silence * n, fill: all.fill * n };
}
/** How much of its length each silence keeps in this time: 1 when there is room for all that is asked. */
function squeeze(a: Ask, given: number): number {
  const gives = a.silence + a.fill;
  return gives <= EPS || given + EPS >= a.hard + gives ? 1 : Math.max(0, (given - a.hard) / gives);
}
export function range(S: Store, id: string): Range {
  if (kindOf(S, id) !== 'score') return leafRange(S, id);
  const rep = repeatOf(S, id);
  if (rep != null) {
    const it = iterRange(S, id);
    return { min: 0, max: rep === 'fill' ? (it.max > 0 ? Number.POSITIVE_INFINITY : 0) : it.max * rep };
  }
  let min = 0;
  let max = 0;
  for (const c of contents(S, id)) {
    const r = range(S, c);
    min += r.min;
    max += r.max;
  }
  const g = sum(strikeGaps(S, id));
  return { min: min + g, max: max + g };
}

// ---------- layout ----------
type ItemKind = Kind | 'fill';
export interface Item {
  path: number[];
  id: string;
  kind: ItemKind;
  /** seconds */
  len: number;
  /** false when the length is a random draw not made yet (the editor) */
  known: boolean;
  lenRange?: Range;
  /** offset from the parent's start */
  at: number;
  atKnown: boolean;
  /** absolute time; null when undetermined */
  t: number | null;
  repeat?: Repeat;
  iterations?: number;
  /** before random lengths are drawn: the fewest and most runs that can fit (iterations is the fewest) */
  runRange?: Range;
  runs?: Item[];
  children?: Item[];
  /**
   * What was chosen for it from its list, laid out to play (a line of text, a picture, a sound):
   * kept with what played, so a session shows what it showed. A sound's is chosen first (its length
   * is the file's); the rest as they are placed.
   */
  choice?: Choice;
}
interface PlayEvent {
  t: number;
  kind: Kind;
  id: string;
  len: number;
  choice?: Choice;
}
export interface Layout {
  item: Item;
  events: PlayEvent[];
  length: number;
  fits: boolean;
  /** the least time it can be played in: what cannot shorten (for a score of a fixed length, all of it) */
  required: number;
  elastic: boolean;
  /**
   * Where the closing begins: the root's end-anchored tail (its contiguous fixed content at the
   * end) when something elastic comes before it; null when there is none. A closing bell alone
   * begins at the length itself (a strike takes no time).
   */
  closingAt: number | null;
}
export interface LayoutOptions {
  /** given only when playing: random lengths are drawn; without it the maximum is used and marked unknown */
  draw?: (id: string, r: Range) => number;
  /** a random choice from a text/image/sound list (play) */
  pick?: (id: string, n: number) => number;
}

/** How Play lays a score out: each range drawn by chance, each list's choice picked by chance. */
export const BY_CHANCE: Required<LayoutOptions> = {
  draw: (_, r) => r.min + Math.random() * (r.max - r.min),
  pick: (_, n) => Math.floor(Math.random() * n),
};
/** A string's own number (FNV-1a): the same string, the same number every time. */
export function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * Lay out a score played as the whole, for the duration it is given: a number, or a range (a practice
 * of 20–30m; exactly 20m is 20–20m). Playing, a range is drawn (as a random silence's length is); otherwise the score is laid
 * out at its longest and what follows from that is marked unknown: the fills show their range, the
 * times after them are left out, and the whole shows the range. It fits when it fits at its shortest.
 */
export function layout(S: Store, rootId: string, want: Range, opts: LayoutOptions = {}): Layout {
  const draw = opts.draw;
  // open (want is forever): no end; its fills take forever, and what follows them never comes
  const spread = want.max === want.min ? 0 : want.max - want.min;
  const vague = !draw && spread > EPS;
  const given = draw && spread > EPS ? draw(rootId, want) : want.max;
  const stretches = isElastic(S, rootId);
  const asked = ask(S, rootId);
  const req = stretches ? asked.hard : asked.hard + asked.silence;
  const keeps = stretches && kindOf(S, rootId) === 'score' ? squeeze(asked, given) : 1;
  let work = 0;
  let closingAt: number | null = null;
  const tick = (): void => {
    if (++work > MAX_LAYOUT_WORK) throw new Said('it repeats too many times. Use fewer repeats');
  };
  const leaf = (path: number[], id: string, kind: ItemKind, len: number, known: boolean): Item => ({
    path,
    id,
    kind,
    len,
    known,
    at: 0,
    atKnown: true,
    t: null,
  });

  function lay(id: string, path: number[], alloc: number | null, iter: boolean, depth: number): Item {
    tick();
    if (depth > MAX_DEPTH) throw new Said('its parts are nested too deeply. Put fewer inside one another');
    const kind = kindOf(S, id);
    if (kind === 'score') {
      const rep = repeatOf(S, id);
      if (rep == null) return seq(id, path, iter ? null : alloc, iter, depth);
      // inside an iteration, or without an allocation: bounded repeats run to their limit, unbounded once
      if (iter || alloc == null) return runs(id, path, rep === 'fill' ? 1 : rep, Number.POSITIVE_INFINITY, depth);
      return runs(id, path, limitOf(rep), alloc, depth);
    }
    if (isFill(S, id)) return leaf(path, id, 'fill', iter || alloc == null ? 0 : alloc, true);
    if (kind === null) throw new Bug(`${id} is not a kind of anything`);
    const r = leafRange(S, id);
    // timed choices: the length is the chosen one's, so choose first
    if (KIND[kind].timedChoices && draw) {
      const c = choose(id);
      const it: Item = { ...leaf(path, id, kind, c ? choiceLength(c) : 0, true), lenRange: r };
      if (c !== undefined) it.choice = c;
      return it;
    }
    const fixed = r.min === r.max;
    // short of time, every silence keeps the same part of its length
    const k = kind === 'silence' ? keeps : 1;
    const len = k * (fixed ? r.min : draw ? draw(id, r) : r.max);
    return { ...leaf(path, id, kind, len, !!draw || fixed), lenRange: { min: k * r.min, max: k * r.max } };
  }

  // a repeat: one run, then whole ones while they fit the pool, up to lim; an iteration has a fixed length
  function runs(id: string, path: number[], lim: number, pool: number, depth: number): Item {
    const out: Item[] = [];
    let used = 0;
    let known = true;
    // a repeat with no end and no end to its room: playing, laid out to the horizon; editing, one run
    const open = pool === OPEN && lim === OPEN;
    while (out.length < lim) {
      if (open && (draw ? used >= OPEN_HORIZON : out.length >= 1)) break;
      const it = seq(id, path, null, true, depth + 1);
      if (out.length && it.len > EPS && used + it.len > pool + EPS) break;
      out.push(it);
      used += it.len;
      if (!it.known) known = false;
      if (it.len <= EPS && lim === Number.POSITIVE_INFINITY) break; // an empty iteration runs once
    }
    const shape = out[0] ?? seq(id, path, null, true, depth + 1);
    // open, and not empty: it runs forever
    const forever = open && used > EPS;
    const item: Item = {
      ...leaf(path, id, 'score', forever ? OPEN : used, known),
      repeat: repeatOf(S, id),
      iterations: forever ? OPEN : out.length,
      runs: out,
    };
    // laid out at their longest, the runs are the fewest; at their shortest, the most that fit
    if (!known && pool < Number.POSITIVE_INFINITY) {
      const shortest = iterRange(S, id, depth).min;
      const most = shortest > EPS ? Math.min(lim, Math.floor((pool + EPS) / shortest)) : out.length;
      item.runRange = { min: out.length, max: Math.max(out.length, most) };
    }
    if (shape.children) item.children = shape.children;
    return item;
  }

  /** The time kept for something elastic before the slack is shared: all it asks but its fills. */
  const least = (id: string, depth: number): number => {
    const a = ask(S, id, false, depth);
    return a.hard + a.silence * keeps;
  };
  // a sequence: mandatory content first, then repeats greedily, then fills share, and the rest before the tail
  function seq(id: string, path: number[], alloc: number | null, iter: boolean, depth: number): Item {
    const kids = contents(S, id);
    const elastic = kids.map((c) => !iter && alloc != null && isElastic(S, c));
    const out: (Item | undefined)[] = new Array(kids.length);
    // a bell struck after a bell waits; a run that ends and begins with one waits after it too
    const waits = strikeGaps(S, id, depth);
    const wrap = iter && repeatOf(S, id) != null && wraps(S, id, depth) ? STRIKE_GAP : 0;
    const repeats = (c: string): boolean => kindOf(S, c) === 'score' && repeatOf(S, c) != null;
    let need = sum(waits) + wrap;
    let needKnown = true;
    kids.forEach((c, i) => {
      if (elastic[i]) {
        // a repeat's first run is kept for it as its turn comes (below)
        if (!repeats(c)) need += least(c, depth + 1);
        return;
      }
      const it = lay(c, path.concat([i]), null, iter, depth + 1);
      out[i] = it;
      need += it.len;
      if (!it.known) needKnown = false;
    });
    let slack = alloc != null ? Math.max(0, alloc - need) : 0;
    // the first runs of the repeats still to come: an earlier repeat leaves room for them
    let later = sum(kids.map((c, i) => (elastic[i] && repeats(c) ? least(c, depth + 1) : 0)));
    kids.forEach((c, i) => {
      if (!elastic[i] || !repeats(c)) return;
      later -= least(c, depth + 1);
      const it = lay(c, path.concat([i]), slack - later, false, depth + 1);
      if (vague) it.known = false;
      out[i] = it;
      // a repeat that runs forever leaves nothing for the fills (they come after forever)
      slack = it.len === OPEN ? 0 : Math.max(0, slack - it.len);
    });
    const fills = kids.map((_, i) => !!elastic[i] && !out[i]);
    const nFill = fills.filter(Boolean).length;
    const repKnown = out.every((o, i) => !o || !elastic[i] || o.known);
    kids.forEach((c, i) => {
      if (!fills[i]) return;
      const it = lay(c, path.concat([i]), slack / nFill + least(c, depth + 1), false, depth + 1);
      if (!(needKnown && repKnown)) it.known = false;
      // a duration not known yet (a range, laid out at its longest): each fill gives up its share of it
      if (vague) {
        it.known = false;
        it.lenRange = { min: Math.max(0, it.len - spread / nFill), max: it.len };
      }
      out[i] = it;
    });
    const items = out.filter((o): o is Item => o !== undefined);
    const anyElastic = elastic.some(Boolean);
    let tail = kids.length;
    while (tail > 0 && !elastic[tail - 1]) tail--;
    const gap = alloc != null && anyElastic && !nFill ? slack : 0;
    // offsets: known until something unknown; the tail is anchored back from the end
    let offset = 0;
    let ok = true;
    items.forEach((o, i) => {
      if (i === tail) {
        offset += gap;
        if (vague && gap > EPS) ok = false;
      }
      o.at = offset;
      o.atKnown = ok;
      offset += o.len + (waits[i] ?? 0);
      if (!o.known) ok = false;
    });
    offset += wrap;
    if (alloc != null && anyElastic && !vague) {
      let back = alloc;
      for (let i = items.length - 1; i >= tail; i--) {
        const o = items[i];
        if (!o?.known) break;
        back -= o.len + (waits[i] ?? 0);
        o.at = back;
        o.atKnown = true;
      }
    }
    const first = items[tail];
    if (!path.length && !iter && alloc != null && anyElastic && first?.atKnown) closingAt = first.at;
    const len = alloc != null && anyElastic ? Math.max(alloc, offset) : offset;
    const known = alloc != null && anyElastic ? !vague : items.every((o) => o.known);
    const whole = { ...leaf(path, id, 'score', len, known), repeat: null, children: items };
    return vague && !path.length && !iter
      ? { ...whole, lenRange: { min: Math.max(len - spread, 0), max: len } }
      : whole;
  }

  /** One entry of a thing's list, laid out to play: by chance, or its first (a list of one, or no chance given). */
  function choose(id: string): Choice | undefined {
    const list: readonly Choice[] = resolve(S, id, 'choices') ?? [];
    return list[list.length > 1 && opts.pick ? opts.pick(id, list.length) : 0];
  }
  // place: absolute times, and the events the player needs
  const events: PlayEvent[] = [];
  function place(item: Item, t: number | null): void {
    item.t = t;
    // what comes after forever is never played
    if (draw && t != null && t < OPEN && item.kind !== 'score' && item.kind !== 'fill') {
      const ev: PlayEvent = { t, kind: item.kind, id: item.id, len: item.len };
      if (KIND[item.kind].choice) {
        // a sound arrives chosen (its length is its file's); the rest are chosen as they are placed
        if (item.choice === undefined) {
          const c = choose(item.id);
          if (c !== undefined) item.choice = c;
        }
        if (item.choice !== undefined) ev.choice = item.choice;
      }
      events.push(ev);
    }
    if (item.runs) {
      let off = t;
      item.runs.forEach((run, k) => {
        for (const c of run.children ?? []) place(c, off != null && c.atKnown ? off + c.at : null);
        if (k === 0 && run.children) item.children = run.children;
        off = off != null && run.known ? off + run.len : null;
      });
      if (!item.runs.length) for (const c of item.children ?? []) place(c, null);
    } else for (const c of item.children ?? []) place(c, t != null && c.atKnown ? t + c.at : null);
  }

  const fits = !stretches || want.min + EPS >= req;
  let rootAlloc: number | null;
  if (!stretches) rootAlloc = null;
  else if (kindOf(S, rootId) === 'score') rootAlloc = Math.max(given, req);
  else {
    const r = range(S, rootId);
    rootAlloc = r.max < Number.POSITIVE_INFINITY ? r.max : r.min;
  }
  const rootItem = lay(rootId, [], rootAlloc, false, 0);
  place(rootItem, 0);
  events.sort((a, b) => a.t - b.t);
  return {
    item: rootItem,
    events,
    length: rootItem.len,
    fits,
    required: req,
    elastic: stretches,
    closingAt,
  };
}
