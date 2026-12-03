// The chime: a few bytes carried as a phrase of bell strikes, and heard back. Pure: no audio APIs.
//
// Each strike is a chord of `notes` notes from a pentatonic scale on D (D5 to D8), less any note on
// the bowl's loud overtones: of all such chords, the 2^bits least rough are used (each note with each
// and with the bowl), so every strike is consonant; which chord sounds is the data (6 of 15 notes: 4,096
// chords, 12 bits). Each note rings as a struck chime does, its fundamental and partials at 2.76 and
// 5.4 times it, and the listener weighs the first two, so a dip in a speaker's or a room's response at
// one frequency cannot erase a note. Each strike is damped just before the next; the listener hears
// what is new at each. A bowl is struck first; the phrase opens 0.7 s after it with a fixed strike (D
// in each octave), and only there is a phrase listened for; it is shown
// once one of its first strikes is heard clearly. Its strikes are the symbols of a
// Reed–Solomon code: a strike heard doubtfully is an erasure, one heard wrong an error, and `parity`
// strikes mend them, two always kept unspent as a check.
import { Field, rsDecode, rsEncode } from '/Users/svincent/projects/bellsynth/src/chime/rs.ts';

export interface Voice {
  /** notes in each strike */
  notes: number;
  /** strikes of parity */
  parity: number;
  /** seconds from strike to strike */
  period: number;
  /** a note's ring, the time constant of its decay, in seconds */
  ring: number;
  /** the bowl's loud overtones, Hz: the chimes keep clear of them (a note on one is not struck, a
   *  note's partial on one is not listened for), and phrases are heard only while they sound */
  bowl?: readonly number[];
}
export const VOICE: Voice = { notes: 6, parity: 4, period: 0.35, ring: 0.3 };
export const PAYLOAD_BYTES = 7;

const SEMIS = [0, 2, 4, 7, 9];
const ROOT = 587.33; // D5
const SCALE = Array.from({ length: 16 }, (_, i) => ROOT * 2 ** ((12 * Math.floor(i / 5) + (SEMIS[i % 5] ?? 0)) / 12));
const PARTIAL = 2.76;
/** the share of a note that rings on quietly after its strike, and how long it rings */
const TAIL = 0.12;
const TAIL_RING = 0.8;
/** seconds over which a strike is damped to silence before the next */
const DAMP_S = 0.08;
/** the opening: D in each octave there is, struck together */
const OPENING = [0, 5, 10, 15];
/** how near (Hz) to a frequency to keep clear of is on it: about a band's width */
const NEAR = 25;
/** a strike this sure (its k-th note over the next) is heard; less, it is doubtful (an erasure) */
export const SURE = 1.6;
/** the bowl is struck when it is heard and its overtones have risen this many times over in BOWL_RISE_S */
const BOWL_RISE = 4;
const BOWL_RISE_S = 0.15;
/** seconds after the bowl's strike that the chimes' opening comes (bell.ts places it so) */
export const OPENS_AFTER_S = 0.7;
/** how much later than it sounds the bowl's strike, and a phrase's opening, are stamped (measured) */
const BOWL_LATE_S = 0.05;
const OPEN_LATE_S = 0.02;
/** seconds a phrase's beat is kept after its last strike is due */
const BEAT_AFTER_S = 0.5;
/** seconds after the bowl is struck within which a phrase may open: about OPENS_AFTER_S, and only then,
 *  so neither the bowl's own strike nor its long ring opens a phrase */
const OPEN_FROM_S = 0.5;
const OPEN_UNTIL_S = 0.95;
/** how surely the bowl must sound to count as heard, 0..1 */
const BOWL_HEARD = 0.5;
/** seconds a phrase heard is still shown */
const HELD_S = 3;
/** Hz either side of each bowl overtone that the bowl is measured against */
const BOWL_SIDE_HZ = 70;
/** the bowl's measure (its overtones' share, with what is either side of them) that counts as none,
 *  and how far above that it counts as sure */
const BOWL_LOW = 0.6;
const BOWL_SPAN = 0.35;
/** openings heard at once, at most: past it, the least likely is let go */
const HEARINGS = 32;
/** a phrase is shown once this many of its strikes, and this share of them, are heard surely: before
 *  that it may be noise */
const CLEAR_STRIKES = 3;
const CLEAR_SHARE = 0.6;
/** with a bowl, its strike has found where the phrase is: it is shown if one of its first CLEAR_BY
 *  strikes is heard this surely */
const CLEAR_SURE = 2 * SURE;
export const CLEAR_BY = 2;
/** seconds a phrase lost is still shown */
const LOST_S = 1.5;
/** rows (of HOP_S) over which a band's floor is found */
const FLOOR = 250;
const HOP_S = 0.002;
const WIN_S = 0.06;
const LEAD_S = 0.004;

function choose(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return Math.round(r);
}
/** bits a strike of k notes of n carries */
export const bitsOf = (k: number, n = SCALE.length): number => Math.floor(Math.log2(choose(n, k)));

/** the chord of rank r: k notes, by the combinatorial number system */
function chordOf(r: number, k: number): number[] {
  const out: number[] = [];
  let rest = r;
  for (let i = k; i >= 1; i--) {
    let c = i - 1;
    while (choose(c + 1, i) <= rest) c++;
    out.push(c);
    rest -= choose(c, i);
  }
  return out;
}

/** a chime note's partials: ratio to the note, level, share of its ring, beat (Hz), bloom (s) */
const PARTIALS = [
  [1, 1, 1, 1.2, 0.006],
  [PARTIAL, 0.4, 0.55, 2.4, 0.002],
  [5.4, 0.08, 0.15, 3.7, 0.001],
] as const;
/** how rough two pure tones sound together (Plomp and Levelt, as Sethares models it) */
function toneRoughness(f1: number, f2: number, a1: number, a2: number): number {
  const s = 0.24 / (0.021 * Math.min(f1, f2) + 19);
  const d = Math.abs(f2 - f1);
  return Math.min(a1, a2) * (Math.exp(-3.5 * s * d) - Math.exp(-5.75 * s * d));
}
/** how rough two notes sound together, all their partials with all the other's */
function noteRoughness(f: number, g: number): number {
  let r = 0;
  for (const [x, a] of PARTIALS) for (const [y, b] of PARTIALS) r += toneRoughness(f * x, g * y, a, b);
  return r;
}

/** The chords a voice strikes: the 2^bits least rough of all its k-note chords (each note with each, and
 *  with the bowl's overtones), in combinatorial order. Roughness is rounded, ties go by rank, and the
 *  order is the rank's alone, so every device makes the same list from the same voice even if its
 *  floating point differs a little. A chord heard that is not on it is no symbol (an erasure). */
function chordsOf(notes: number[], k: number, bits: number, bowl: readonly number[]): number[][] {
  const n = notes.length;
  const pair = notes.map((f) => notes.map((g) => (f === g ? 0 : noteRoughness(f, g))));
  const own = notes.map((f) =>
    bowl.reduce((r, b) => r + PARTIALS.reduce((u, [x, a]) => u + toneRoughness(f * x, b, a, 1), 0), 0),
  );
  const all = Array.from({ length: choose(n, k) }, (_, r) => {
    const c = chordOf(r, k);
    // the chord's roughness
    let rough = 0;
    for (const [i, a] of c.entries()) {
      rough += own[a] ?? 0;
      for (const b of c.slice(i + 1)) rough += pair[a]?.[b] ?? 0;
    }
    return { c: [...c].sort((x, y) => x - y), rough: Math.round(rough * 1e4), r };
  });
  all.sort((x, y) => x.rough - y.rough || x.r - y.r);
  return all
    .slice(0, 2 ** bits)
    .sort((x, y) => x.r - y.r)
    .map((x) => x.c);
}
const keyOf = (chord: readonly number[]): string => [...chord].sort((a, b) => a - b).join(',');

interface Plan {
  field: Field;
  bits: number;
  data: number;
  strikes: number;
  /** the notes struck, Hz: the scale, less any on a frequency kept clear of */
  notes: number[];
  /** whether each note's partial is listened for */
  heed: boolean[];
  /** the opening's notes, as indices into notes */
  opening: number[];
  /** each symbol's chord (as indices into notes), and each chord's symbol */
  chords: number[][];
  symbols: Map<string, number>;
}
const plans = new Map<string, Plan>();
function planOf(v: Voice): Plan {
  const key = JSON.stringify(v);
  const known = plans.get(key);
  if (known) return known;
  const on = (f: number): boolean => (v.bowl ?? []).some((c) => Math.abs(c - f) < NEAR);
  const kept = SCALE.map((f, i) => [f, i] as const).filter(([f]) => !on(f));
  const notes = kept.map(([f]) => f);
  const heed = notes.map((f) => !on(f * PARTIAL));
  const opening = kept.flatMap(([, i], j) => (OPENING.includes(i) ? [j] : []));
  const bits = bitsOf(v.notes, notes.length);
  const data = Math.ceil((PAYLOAD_BYTES * 8) / bits);
  const chords = chordsOf(notes, v.notes, bits, v.bowl ?? []);
  const symbols = new Map(chords.map((c, s) => [keyOf(c), s]));
  const plan = { field: new Field(bits), bits, data, strikes: data + v.parity, notes, heed, opening, chords, symbols };
  plans.set(key, plan);
  return plan;
}

function symbolsOf(payload: Uint8Array, p: Plan): number[] {
  let bitsLeft = 0;
  let acc = 0n;
  for (const b of payload) acc = (acc << 8n) | BigInt(b);
  bitsLeft = payload.length * 8;
  const total = p.data * p.bits;
  acc <<= BigInt(total - bitsLeft); // the spare bits are zero, and are checked
  return Array.from({ length: p.data }, (_, i) =>
    Number((acc >> BigInt(total - (i + 1) * p.bits)) & ((1n << BigInt(p.bits)) - 1n)),
  );
}
function payloadOf(syms: number[], p: Plan): Uint8Array | null {
  let acc = 0n;
  for (const s of syms) acc = (acc << BigInt(p.bits)) | BigInt(s);
  const spare = p.data * p.bits - PAYLOAD_BYTES * 8;
  if ((acc & ((1n << BigInt(spare)) - 1n)) !== 0n) return null;
  acc >>= BigInt(spare);
  return Uint8Array.from({ length: PAYLOAD_BYTES }, (_, i) =>
    Number((acc >> BigInt((PAYLOAD_BYTES - 1 - i) * 8)) & 255n),
  );
}

/** The word under a fixed veil (each symbol XORed with a fixed pattern, its own inverse), so that no
 *  steady sound, such as silence or a bell ringing on alone, makes a word: the all-zero payload would
 *  otherwise be the same chord struck again and again. */
function veiled(word: number[], p: Plan): number[] {
  let x = 0x9e3779b9;
  return word.map((s) => {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    return s ^ ((x >>> 7) % p.field.size);
  });
}

/** the strikes' symbols a payload makes (for testing) */
export function wordOf(payload: Uint8Array, v: Voice = VOICE): number[] {
  const p = planOf(v);
  return veiled(rsEncode(p.field, symbolsOf(payload, p), v.parity), p);
}

/** strikes in a phrase, after its opening */
export const strikesOf = (v: Voice): number => planOf(v).strikes;

/** seconds the chime lasts, its last ring included */
export const lengthOf = (v: Voice): number => (planOf(v).strikes + 1) * v.period + 4 * v.ring;

/** The chime carrying `payload` (PAYLOAD_BYTES), as samples at `rate`. */
export function chime(payload: Uint8Array, rate: number, v: Voice = VOICE): Float32Array<ArrayBuffer> {
  const p = planOf(v);
  const word = veiled(rsEncode(p.field, symbolsOf(payload, p), v.parity), p);
  const strikes = [p.opening, ...word.map((s) => p.chords[s] ?? [])];
  const step = Math.round(rate * HOP_S) * Math.round(v.period / HOP_S);
  const lead = Math.round(rate * 0.1);
  const out = new Float32Array(lead + strikes.length * step + Math.round(rate * (5 * v.ring + 4 * TAIL_RING)));
  // a struck bowl: the mallet's knock (a breath of noise, gone in a few hundredths of a second) and the
  // bright overtones sound at once and fade fast, while the body of the note blooms in after them;
  // each partial a pair a little apart, so it slowly beats (the warble of a singing bowl), and a share
  // of each rings on quietly long after
  // a strike sounds until `until` (the next strike), damped to silence just before it, so that no strike
  // rings on into the next; the last rings out
  const damp = Math.round(rate * DAMP_S);
  const strike = (at: number, f: number, amp: number, ring: number, until: number): void => {
    const len = Math.min(out.length - at, until - at, Math.round(rate * Math.max(ring * 6, TAIL_RING * 4)));
    const fadeFrom = until - at - damp;
    for (const [ratio, a, r, beat, bloom] of PARTIALS) {
      const fr = f * ratio;
      if (fr > rate * 0.45) continue;
      const w1 = (2 * Math.PI * (fr - beat / 2)) / rate;
      const w2 = (2 * Math.PI * (fr + beat / 2)) / rate;
      const k = 1 / (rate * ring * r);
      const kt = 1 / (rate * TAIL_RING * r);
      const rise = rate * bloom;
      for (let j = 0; j < len; j++) {
        const up = j < rise ? Math.sin((Math.PI / 2) * (j / rise)) : 1;
        const off = j > fadeFrom ? 0.5 + 0.5 * Math.cos((Math.PI * (j - fadeFrom)) / damp) : 1;
        const env = ((1 - TAIL) * Math.exp(-j * k) + TAIL * Math.exp(-j * kt)) * off;
        out[at + j] = (out[at + j] ?? 0) + amp * a * 0.5 * up * env * (Math.sin(w1 * j) + Math.sin(w2 * j));
      }
    }
  };
  // the knock: noise through a resonator near 2.5 kHz, a few milliseconds long
  let seed = 1;
  const knock = (at: number, amp: number): void => {
    const len = Math.min(out.length - at, Math.round(rate * 0.06));
    const w = (2 * Math.PI * 2500) / rate;
    const rr = 0.97;
    let y1 = 0;
    let y2 = 0;
    for (let j = 0; j < len; j++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const x = (seed / 2 ** 32) * 2 - 1;
      const y = x + 2 * rr * Math.cos(w) * y1 - rr * rr * y2;
      y2 = y1;
      y1 = y;
      out[at + j] = (out[at + j] ?? 0) + amp * 0.03 * y * Math.exp(-j / (rate * 0.008));
    }
  };
  // a hand meets several bowls a few milliseconds apart, low to high
  const strum = Math.round(rate * 0.004);
  for (const [i, chord] of strikes.entries()) {
    const at = lead + i * step;
    const last = i === strikes.length - 1;
    const ring = last ? v.ring * 3 : v.ring;
    knock(at, 1);
    const until = last ? Infinity : lead + (i + 1) * step;
    for (const [j, n] of [...chord].sort((x, y) => x - y).entries())
      strike(at + j * strum, p.notes[n] ?? 0, 1 / Math.sqrt(chord.length), ring, until);
  }
  let peak = 0;
  for (const x of out) peak = Math.max(peak, Math.abs(x));
  for (let i = 0; i < out.length; i++) out[i] = ((out[i] ?? 0) / peak) * 0.9;
  return out;
}

/** a phrase being heard: each strike's sureness as it comes, and how it ended */
export interface Phrase {
  /** where its opening was heard, in the listener's own count of time: which phrase it is */
  at: number;
  sure: number[];
  end: 'heard' | 'lost' | null;
}
interface Hearing extends Phrase {
  /** how surely its opening was heard (its notes' share of what was new) */
  open: number;
  word: number[];
  erasures: number[];
}

/** Hears chimes in a stream of samples: push them as they come; `heard` is called with each payload. */
export class Listener {
  private readonly v: Voice;
  private readonly plan: Plan;
  private readonly heard: (payload: Uint8Array) => void;
  private readonly hop: number;
  private readonly win: number;
  private readonly hann: Float32Array;
  private readonly coeffs: number[];
  private readonly period: number;
  private readonly lead: number;
  private readonly fade: [number, number];
  private readonly back: number;
  /** notes in the voice's scale */
  private readonly n: number;
  /** the bowl's overtones, and either side of each, as bands after the notes' */
  private readonly bowlBands: number;
  private buf = new Float32Array(0);
  private base = 0;
  private next = 0;
  private rows: Float32Array[] = [];
  private rowBase = 0;
  private quietUntil = -1;
  /** the row the bowl was last struck at, and its overtones' energy over the last BOWL_RISE_S */
  private bowlStruck = -Infinity;
  private bowlPast: number[] = [];
  /** every opening heard, each scored strike by strike as it comes; a false one does not hide a true */
  private hearings: Hearing[] = [];
  /** the phrase shown, and the row it is shown until once it has ended */
  private shown: Hearing | null = null;
  private shownUntil = Infinity;
  private levelNow = 0;
  private bowlNow = 0;
  private bowlOn = 0;
  private bowlLo = 0;
  private bowlHi = 0;

  constructor(rate: number, heard: (payload: Uint8Array) => void, v: Voice = VOICE) {
    this.v = v;
    this.plan = planOf(v);
    this.heard = heard;
    this.hop = Math.round(rate * HOP_S);
    this.win = Math.round(rate * WIN_S);
    this.hann = Float32Array.from(
      { length: this.win },
      (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (this.win - 1)),
    );
    this.n = this.plan.notes.length;
    const bowl = (v.bowl ?? []).filter(
      (f, i, all) => f < rate * 0.4 && all.findIndex((g) => Math.abs(g - f) < 5) === i,
    );
    this.bowlBands = bowl.length;
    this.coeffs = [
      ...this.plan.notes,
      ...this.plan.notes.map((f) => (f * PARTIAL < rate * 0.45 ? f * PARTIAL : f)),
      ...bowl,
      ...bowl.map((f) => f - BOWL_SIDE_HZ),
      ...bowl.map((f) => f + BOWL_SIDE_HZ),
    ].map((f) => 2 * Math.cos((2 * Math.PI * f) / rate));
    this.period = Math.round(v.period / HOP_S);
    this.lead = Math.round(LEAD_S / HOP_S);
    this.back = Math.ceil(WIN_S / HOP_S) + 1;
    // how much of a strike's energy is left from the window before it to the window after, in each band
    const dt = (this.lead + this.back) * HOP_S;
    this.fade = [Math.exp((-2 * dt) / v.ring), Math.exp((-2 * dt) / (v.ring * 0.55))];
  }

  /** the phrase being heard: shown once it is clearly one (CLEAR_SURE), and kept until a while after it ends */
  /** the microphone's level (RMS) */
  get level(): number {
    return this.levelNow;
  }
  /** how surely the bowl sounds now, 0..1: its overtones standing over what is either side of them */
  get bowl(): number {
    return this.bowlNow;
  }

  /** how much sound it has heard, in seconds: the clock beat is on */
  get clock(): number {
    return (this.rowBase + this.rows.length - 1) * HOP_S + WIN_S;
  }
  /** when the phrase it is listening for opens (its first strike), on its clock: foretold from the
   *  bowl's strike before the opening is heard, then from the opening; null if none is due or sounding.
   *  Its strikes follow a period apart, so each can be shown as it sounds, before it can be read */
  get beat(): number | null {
    const fixed =
      this.hearings.find((h) => h.sure.length > 0 && h.at > this.bowlStruck) ??
      (this.shown && !this.shown.end ? this.shown : null);
    const beat = fixed
      ? fixed.at * HOP_S - OPEN_LATE_S
      : this.v.bowl?.length && this.bowlStruck > -Infinity
        ? this.bowlStruck * HOP_S - BOWL_LATE_S + OPENS_AFTER_S
        : null;
    const over = beat === null || this.clock > beat + (this.plan.strikes + 1) * this.period * HOP_S + BEAT_AFTER_S;
    return over ? null : beat;
  }

  get phrase(): Phrase | null {
    const p = this.shown;
    return p ? { at: p.at, sure: p.sure, end: p.end } : null;
  }

  push(samples: Float32Array): void {
    let e = 0;
    for (const x of samples) e += x * x;
    this.levelNow = Math.sqrt(e / Math.max(1, samples.length));
    const joined = new Float32Array(this.buf.length + samples.length);
    joined.set(this.buf);
    joined.set(samples, this.buf.length);
    this.buf = joined;
    while (this.next + this.win <= this.base + this.buf.length) {
      this.rows.push(this.row(this.next - this.base));
      this.next += this.hop;
      this.look();
    }
    const drop = this.next - this.base;
    if (drop > 0) {
      this.buf = this.buf.slice(drop);
      this.base += drop;
    }
    const keep = FLOOR + 4 * this.period;
    if (this.rows.length > keep) {
      this.rowBase += this.rows.length - keep;
      this.rows = this.rows.slice(this.rows.length - keep);
    }
  }

  private row(at: number): Float32Array {
    return Float32Array.from(this.coeffs, (c) => {
      let s1 = 0;
      let s2 = 0;
      for (let i = 0; i < this.win; i++) {
        const s = (this.buf[at + i] ?? 0) * (this.hann[i] ?? 0) + c * s1 - s2;
        s2 = s1;
        s1 = s;
      }
      return s1 * s1 + s2 * s2 - c * s1 * s2;
    });
  }

  /** take a row's measure of the bowl: its overtones' energy, and what is either side of them (the
   *  lesser side, so a chime beside an overtone is not counted), each averaged over about 0.1 s */
  private measureBowl(row: Float32Array): void {
    const b = this.bowlBands;
    if (!b) return;
    const o = 2 * this.n;
    let on = 0;
    let lo = 0;
    let hi = 0;
    for (let i = 0; i < b; i++) {
      on += row[o + i] ?? 0;
      lo += row[o + b + i] ?? 0;
      hi += row[o + 2 * b + i] ?? 0;
    }
    const k = 0.02;
    this.bowlOn += (on - this.bowlOn) * k;
    this.bowlLo += (lo - this.bowlLo) * k;
    this.bowlHi += (hi - this.bowlHi) * k;
    const side = Math.min(this.bowlLo, this.bowlHi);
    // too faint to be anything (a full-scale tone is about (win/4)^2)
    const r = this.bowlOn < (this.win * 1e-4) ** 2 ? 0 : this.bowlOn / (this.bowlOn + 4 * side);
    this.bowlNow = Math.min(1, Math.max(0, (r - BOWL_LOW) / BOWL_SPAN));
  }

  /** each note's share of what is new at the strike starting at row s: its fundamental's and its partial's */
  private scores(s: number): number[] | null {
    const now = this.rows[s + this.lead - this.rowBase];
    // just before the strike: the window that ends as it begins. A chime rises in a few ms; a bowl under
    // it, even on the same note, barely changes in so short a time, so what rises is the chime alone
    const before = this.rows[s + this.lead - this.back - this.rowBase];
    if (!now || !before) return null;
    // and what rings on for far longer than a chime (the bowl) is the floor: the least each band held
    // over the last half second. Of what was over the floor, only a chime's share fades by the strike
    const floor = Float32Array.from(before);
    for (let r = s + this.lead - FLOOR; r < s + this.lead - this.back; r++) {
      const row = this.rows[r - this.rowBase];
      if (row) for (let i = 0; i < 2 * this.n; i++) floor[i] = Math.min(floor[i] ?? 0, row[i] ?? 0);
    }
    const n = this.n;
    const nov = Array.from({ length: 2 * n }, (_, i) => {
      const f = floor[i] ?? 0;
      return Math.max(0, (now[i] ?? 0) - f - ((before[i] ?? 0) - f) * (this.fade[i < n ? 0 : 1] ?? 0));
    });
    let a = 1e-15;
    let b = 1e-15;
    const heed = this.plan.heed;
    for (let i = 0; i < n; i++) {
      a += nov[i] ?? 0;
      if (heed[i]) b += nov[i + n] ?? 0;
    }
    // a note whose partial is not listened for is judged by its fundamental alone, counted twice
    return Array.from({ length: n }, (_, i) =>
      heed[i] ? (nov[i] ?? 0) / a + (nov[i + n] ?? 0) / b : (2 * (nov[i] ?? 0)) / a,
    );
  }

  private openAt(t: number): number {
    const sc = this.scores(t);
    return sc ? this.plan.opening.reduce((u, o) => u + (sc[o] ?? 0), 0) : 0;
  }

  private look(): void {
    const newest = this.rowBase + this.rows.length - 1;
    const latest = this.rows[this.rows.length - 1];
    if (latest) this.measureBowl(latest);
    // the bowl struck: heard, and risen sharply; it marks where a phrase may open
    const rise = Math.round(BOWL_RISE_S / HOP_S);
    this.bowlPast.push(this.bowlOn);
    const before = this.bowlPast.length > rise ? (this.bowlPast.shift() ?? 0) : Infinity;
    if (
      this.bowlNow >= BOWL_HEARD &&
      this.bowlOn > BOWL_RISE * before &&
      newest - this.bowlStruck > OPEN_UNTIL_S / HOP_S
    )
      this.bowlStruck = newest;
    // an opening: its notes hold most of what is new; the phrase is read from where they hold most.
    // With a bowl, only just after it is struck, and only one
    const SEARCH = 12;
    const t = newest - this.lead - SEARCH;
    const since = (t - this.bowlStruck) * HOP_S;
    const listening = !this.v.bowl?.length || (since >= OPEN_FROM_S && since <= OPEN_UNTIL_S);
    if (listening && t > this.quietUntil && this.openAt(t) >= 1.2) {
      let at = t;
      for (let u = t + 1; u <= t + SEARCH; u++) if (this.openAt(u) > this.openAt(at)) at = u;
      const open = this.openAt(at);
      // with a bowl, one phrase a strike of it: the opening heard most surely, until its first strike
      const mine = this.v.bowl?.length ? this.hearings.find((h) => h.at > this.bowlStruck) : undefined;
      if (mine) {
        if (!mine.sure.length && open > mine.open) {
          mine.at = at;
          mine.open = open;
        }
      } else if (!this.hearings.some((h) => Math.abs(h.at - at) <= 3))
        this.hearings.push({ at, open, sure: [], end: null, word: [], erasures: [] });
      // too many at once: let go of the least likely (fewest strikes heard surely)
      if (this.hearings.length > HEARINGS) {
        const sureOf = (h: Hearing): number => h.sure.filter((x) => x >= SURE).length;
        const least = this.hearings.reduce((a, h) => (sureOf(h) <= sureOf(a) ? h : a));
        this.hearings = this.hearings.filter((h) => h !== least);
      }
    }
    for (const h of [...this.hearings]) this.hear(h, newest);
    this.show(newest);
  }

  /** keep the phrase shown until a while after it ends; then show the next that is clearly a phrase */
  private show(newest: number): void {
    if (this.shown && newest < this.shownUntil) return;
    const clear = (h: Hearing): number => {
      const sure = h.sure.filter((x) => x >= SURE).length;
      if (this.v.bowl?.length) return h.sure.slice(0, CLEAR_BY).some((x) => x >= CLEAR_SURE) ? sure : -1;
      return sure >= CLEAR_STRIKES && sure >= CLEAR_SHARE * h.sure.length ? sure : -1;
    };
    let best: Hearing | null = null;
    for (const h of this.hearings) if (clear(h) > (best ? clear(best) : -1)) best = h;
    this.shown = best;
    this.shownUntil = Infinity;
  }

  /** score each of a hearing's strikes whose window has come; at its last, decode it */
  private hear(h: Hearing, newest: number): void {
    const k = this.v.notes;
    while (h.sure.length < this.plan.strikes) {
      const s = h.at + (h.sure.length + 1) * this.period;
      if (s + this.lead > newest) return;
      const sc = this.scores(s);
      if (!sc) return;
      const order = sc.map((x, n) => [x, n] as const).sort((p, q) => q[0] - p[0]);
      const sure = (order[k - 1]?.[0] ?? 0) / Math.max(1e-9, order[k]?.[0] ?? 0);
      const sym = this.plan.symbols.get(keyOf(order.slice(0, k).map((o) => o[1])));
      if (sure < SURE || sym === undefined) h.erasures.push(h.sure.length);
      h.word.push(sym ?? 0);
      h.sure.push(Math.round(sure * 10) / 10);
    }
    // keep two parity strikes' worth unspent, so that what is mended is checked too
    const data =
      h.erasures.length <= this.v.parity - 2
        ? rsDecode(this.plan.field, veiled(h.word, this.plan), this.v.parity, h.erasures)
        : null;
    const payload = data ? payloadOf(data, this.plan) : null;
    this.hearings = this.hearings.filter((x) => x !== h);
    h.end = payload ? 'heard' : 'lost';
    if (h === this.shown) this.shownUntil = newest + (payload ? HELD_S : LOST_S) / HOP_S;
    if (!payload) return;
    // heard: shown, even if it had not yet looked clearly like one
    this.shown = h;
    this.shownUntil = newest + HELD_S / HOP_S;
    this.quietUntil = newest;
    this.hearings = [];
    this.heard(payload);
  }
}
export { planOf, veiled, payloadOf, keyOf, PARTIAL, HOP_S };
export type { Plan };
