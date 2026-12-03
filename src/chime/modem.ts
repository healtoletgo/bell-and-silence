// The chime: a few bytes carried as a phrase of bell strikes, and heard back. Pure: no audio APIs.
//
// Each strike is a chord of `notes` notes chosen from 16 of a pentatonic scale on D (D5 to D8), so any
// strike is consonant, as wind chimes are; which notes sound is the data (a strike of 4 notes is one
// of 1,820 chords, 10 bits). Each note rings as a struck bar does, its fundamental and a partial at
// 2.76 times it, and the listener weighs both, so a dip in a speaker's or a room's response at one
// frequency cannot erase a note. Strikes ring on into the next; the listener hears what is new in
// each (its energy over what the last strike left). The phrase opens with a fixed strike (D in four
// octaves over a low hum), which the listener finds the phrase by, and its strikes are the symbols of
// a Reed–Solomon code: a strike heard doubtfully is an erasure, one heard wrong an error, and
// `parity` strikes mend 2 errors + erasures up to `parity`.
import { Field, rsDecode, rsEncode } from './rs.ts';

export interface Voice {
  /** notes in each strike */
  notes: number;
  /** strikes of parity */
  parity: number;
  /** seconds from strike to strike */
  period: number;
  /** a note's ring, the time constant of its decay, in seconds */
  ring: number;
  /** frequencies (Hz) the chimes keep clear of, such as a bowl's overtones ringing under them: a note
   *  on one is not struck, and a note's partial on one is not listened for */
  clear?: readonly number[];
}
export const VOICE: Voice = { notes: 6, parity: 4, period: 0.25, ring: 0.2 };
export const PAYLOAD_BYTES = 7;

const SEMIS = [0, 2, 4, 7, 9];
const ROOT = 587.33; // D5
const SCALE = Array.from({ length: 16 }, (_, i) => ROOT * 2 ** ((12 * Math.floor(i / 5) + (SEMIS[i % 5] ?? 0)) / 12));
const PARTIAL = 2.76;
/** the share of a note that rings on quietly after its strike, and how long it rings */
const TAIL = 0.12;
const TAIL_RING = 0.8;
/** the opening: D in each octave there is, struck together */
const OPENING = [0, 5, 10, 15];
/** how near (Hz) to a frequency to keep clear of is on it: about a band's width */
const NEAR = 25;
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
function rankOf(chord: number[]): number {
  return [...chord].sort((a, b) => b - a).reduce((r, c, j) => r + choose(c, chord.length - j), 0);
}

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
}
function planOf(v: Voice): Plan {
  const on = (f: number): boolean => (v.clear ?? []).some((c) => Math.abs(c - f) < NEAR);
  const kept = SCALE.map((f, i) => [f, i] as const).filter(([f]) => !on(f));
  const notes = kept.map(([f]) => f);
  const heed = notes.map((f) => !on(f * PARTIAL));
  const opening = kept.flatMap(([, i], j) => (OPENING.includes(i) ? [j] : []));
  const bits = bitsOf(v.notes, notes.length);
  const data = Math.ceil((PAYLOAD_BYTES * 8) / bits);
  return { field: new Field(bits), bits, data, strikes: data + v.parity, notes, heed, opening };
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

/** seconds the chime lasts, its last ring included */
export const lengthOf = (v: Voice): number => (planOf(v).strikes + 1) * v.period + 4 * v.ring;

/** The chime carrying `payload` (PAYLOAD_BYTES), as samples at `rate`. */
export function chime(payload: Uint8Array, rate: number, v: Voice = VOICE): Float32Array<ArrayBuffer> {
  const p = planOf(v);
  const word = veiled(rsEncode(p.field, symbolsOf(payload, p), v.parity), p);
  const strikes = [p.opening, ...word.map((s) => chordOf(s, v.notes))];
  const step = Math.round(rate * HOP_S) * Math.round(v.period / HOP_S);
  const lead = Math.round(rate * 0.1);
  const out = new Float32Array(lead + strikes.length * step + Math.round(rate * (5 * v.ring + 4 * TAIL_RING)));
  // a struck bowl: the mallet's knock (a breath of noise, gone in a few hundredths of a second) and the
  // bright overtones sound at once and fade fast, while the body of the note blooms in after them;
  // each partial a pair a little apart, so it slowly beats (the warble of a singing bowl), and a share
  // of each rings on quietly long after
  const strike = (at: number, f: number, amp: number, ring: number): void => {
    const len = Math.min(out.length - at, Math.round(rate * Math.max(ring * 6, TAIL_RING * 4)));
    for (const [ratio, a, r, beat, bloom] of [
      [1, 1, 1, 1.2, 0.006],
      [PARTIAL, 0.4, 0.55, 2.4, 0.002],
      [5.4, 0.08, 0.15, 3.7, 0.001],
    ] as const) {
      const fr = f * ratio;
      if (fr > rate * 0.45) continue;
      const w1 = (2 * Math.PI * (fr - beat / 2)) / rate;
      const w2 = (2 * Math.PI * (fr + beat / 2)) / rate;
      const k = 1 / (rate * ring * r);
      const kt = 1 / (rate * TAIL_RING * r);
      const rise = rate * bloom;
      for (let j = 0; j < len; j++) {
        const up = j < rise ? Math.sin((Math.PI / 2) * (j / rise)) : 1;
        const env = (1 - TAIL) * Math.exp(-j * k) + TAIL * Math.exp(-j * kt);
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
    for (const [j, n] of [...chord].sort((x, y) => x - y).entries())
      strike(at + j * strum, p.notes[n] ?? 0, 1 / Math.sqrt(chord.length), ring);
  }
  let peak = 0;
  for (const x of out) peak = Math.max(peak, Math.abs(x));
  for (let i = 0; i < out.length; i++) out[i] = ((out[i] ?? 0) / peak) * 0.9;
  return out;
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
  private buf = new Float32Array(0);
  private base = 0;
  private next = 0;
  private rows: Float32Array[] = [];
  private rowBase = 0;
  private quietUntil = -1;
  level = 0;
  /** what the last attempt saw, for testing: erasures and whether it was mended */
  last: { erasures: number; mended: boolean; sure: number[]; word: number[] } | null = null;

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
    this.coeffs = [
      ...this.plan.notes,
      ...this.plan.notes.map((f) => (f * PARTIAL < rate * 0.45 ? f * PARTIAL : f)),
    ].map((f) => 2 * Math.cos((2 * Math.PI * f) / rate));
    this.period = Math.round(v.period / HOP_S);
    this.lead = Math.round(LEAD_S / HOP_S);
    // how much of a strike's energy is left one period later, in each band
    this.back = Math.ceil(WIN_S / HOP_S) + 1;
    const dt = (this.lead + this.back) * HOP_S;
    this.fade = [Math.exp((-2 * dt) / v.ring), Math.exp((-2 * dt) / (v.ring * 0.55))];
  }

  push(samples: Float32Array): void {
    let e = 0;
    for (const x of samples) e += x * x;
    this.level = Math.sqrt(e / Math.max(1, samples.length));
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
    const keep = (this.plan.strikes + 4) * this.period;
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

  private look(): void {
    const newest = this.rowBase + this.rows.length - 1;
    const SEARCH = 12;
    const s0 = newest - this.lead - this.plan.strikes * this.period - SEARCH;
    if (s0 <= this.quietUntil) return;
    // the opening: its four notes hold most of what is new; the phrase is read from where they hold most
    const openAt = (t: number): number => {
      const sc = this.scores(t);
      return sc ? this.plan.opening.reduce((u, o) => u + (sc[o] ?? 0), 0) : 0;
    };
    if (openAt(s0) < 1.2) return;
    let s = s0;
    for (let t = s0 + 1; t <= s0 + SEARCH; t++) if (openAt(t) > openAt(s)) s = t;
    const k = this.v.notes;
    const word: number[] = [];
    const erasures: number[] = [];
    const sures: number[] = [];
    for (let i = 0; i < this.plan.strikes; i++) {
      const sc = this.scores(s + (i + 1) * this.period);
      if (!sc) return;
      const order = sc.map((x, n) => [x, n] as const).sort((p, q) => q[0] - p[0]);
      const sure = (order[k - 1]?.[0] ?? 0) / Math.max(1e-9, order[k]?.[0] ?? 0);
      const r = rankOf(order.slice(0, k).map((o) => o[1]));
      sures.push(Math.round(sure * 10) / 10);
      if (sure < 1.6 || r >= this.plan.field.size) erasures.push(i);
      word.push(r < this.plan.field.size ? r : 0);
    }
    // keep two parity strikes' worth unspent, so that what is mended is checked too
    const data =
      erasures.length <= this.v.parity - 2
        ? rsDecode(this.plan.field, veiled(word, this.plan), this.v.parity, erasures)
        : null;
    const payload = data ? payloadOf(data, this.plan) : null;
    this.last = { erasures: erasures.length, mended: payload !== null, sure: sures, word };
    if (!payload) return;
    this.quietUntil = newest;
    this.heard(payload);
  }
}
