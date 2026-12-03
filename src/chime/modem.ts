// The chime: a few bytes carried as a phrase of bell strikes, and heard back. Pure: no audio APIs.
//
// Each strike is a chord of `notes` notes chosen from 16 of a pentatonic scale on D (D5 to D8), so any
// strike is consonant, as wind chimes are; which notes sound is data (6 notes: one of 8,008 chords,
// 12 bits). With rhythm, the time before each strike is data too: 1, 2, 3 or 4 beats (an eighth, a
// quarter, a dotted quarter, a half), 2 bits, every strike on the pulse, so the phrase is metred,
// never random. Each note rings as a struck bar does, its fundamental and a partial at 2.76 times it,
// and the listener weighs both, so a dip in a speaker's or a room's response at one frequency cannot
// erase a note. The listener hears what is new at each strike (its energy over what was ringing just
// before), finds the phrase by its opening (D in four octaves over a low hum), and reads the rhythm of
// the whole phrase at once (the likeliest path through the pulse). The strikes are the symbols of a
// Reed–Solomon code: a strike heard doubtfully is an erasure, one heard wrong an error; `parity`
// strikes mend them, two always kept unspent as a check.
import { Field, rsDecode, rsEncode } from './rs.ts';

export interface Voice {
  /** notes in each strike */
  notes: number;
  /** strikes of parity */
  parity: number;
  /** seconds in a beat (an eighth note) */
  beat: number;
  /** a note's ring, the time constant of its decay, in seconds */
  ring: number;
  /** whether the time before each strike is data (1 to 4 beats); without, it is always 2 */
  rhythm: boolean;
}
export const VOICE: Voice = { notes: 6, parity: 4, beat: 0.13, ring: 0.25, rhythm: true };
export const PAYLOAD_BYTES = 7;

const SEMIS = [0, 2, 4, 7, 9];
const ROOT = 587.33; // D5
const NOTES = Array.from({ length: 16 }, (_, i) => ROOT * 2 ** ((12 * Math.floor(i / 5) + (SEMIS[i % 5] ?? 0)) / 12));
const PARTIAL = 2.76;
const OPENING = [0, 5, 10, 15];
/** beats before a strike, by its 2 bits of rhythm */
const GAPS = [1, 2, 3, 4];
const EVEN = 2;
const HOP_S = 0.002;
const WIN_S = 0.06;
const LEAD_S = 0.004;
/** how far a strike may sit from the pulse, in hops, and still be heard as on it */
const JITTER = 3;

function choose(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return Math.round(r);
}
/** bits a chord of k notes carries */
export const chordBits = (k: number): number => Math.floor(Math.log2(choose(16, k)));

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
  rhythmBits: number;
  data: number;
  strikes: number;
}
function planOf(v: Voice): Plan {
  const rhythmBits = v.rhythm ? 2 : 0;
  const bits = chordBits(v.notes) + rhythmBits;
  const data = Math.ceil((PAYLOAD_BYTES * 8) / bits);
  return { field: new Field(bits), bits, rhythmBits, data, strikes: data + v.parity };
}

function symbolsOf(payload: Uint8Array, p: Plan): number[] {
  let acc = 0n;
  for (const b of payload) acc = (acc << 8n) | BigInt(b);
  const total = p.data * p.bits;
  acc <<= BigInt(total - payload.length * 8); // the spare bits are zero, and are checked
  const mask = (1n << BigInt(p.bits)) - 1n;
  return Array.from({ length: p.data }, (_, i) => Number((acc >> BigInt(total - (i + 1) * p.bits)) & mask));
}
function payloadOf(syms: number[], p: Plan): Uint8Array | null {
  let acc = 0n;
  for (const s of syms) acc = (acc << BigInt(p.bits)) | BigInt(s);
  const spare = BigInt(p.data * p.bits - PAYLOAD_BYTES * 8);
  if ((acc & ((1n << spare) - 1n)) !== 0n) return null;
  acc >>= spare;
  return Uint8Array.from({ length: PAYLOAD_BYTES }, (_, i) =>
    Number((acc >> BigInt((PAYLOAD_BYTES - 1 - i) * 8)) & 255n),
  );
}

/** each strike's chord and the beats before it, for a payload */
function strikesOf(payload: Uint8Array, v: Voice): { chord: number[]; gap: number }[] {
  const p = planOf(v);
  return rsEncode(p.field, symbolsOf(payload, p), v.parity).map((s) => ({
    chord: chordOf(s >> p.rhythmBits, v.notes),
    gap: v.rhythm ? (GAPS[s & 3] ?? 1) : EVEN,
  }));
}

/** the strikes' symbols a payload makes (for testing) */
export function wordOf(payload: Uint8Array, v: Voice = VOICE): number[] {
  const p = planOf(v);
  return rsEncode(p.field, symbolsOf(payload, p), v.parity);
}

/** The chime carrying `payload` (PAYLOAD_BYTES), as samples at `rate`. */
export function chime(payload: Uint8Array, rate: number, v: Voice = VOICE): Float32Array<ArrayBuffer> {
  const strikes = strikesOf(payload, v);
  const beat = Math.round(rate * HOP_S) * Math.round(v.beat / HOP_S);
  const lead = Math.round(rate * 0.1);
  const beats = strikes.reduce((t, s) => t + s.gap, 0);
  const out = new Float32Array(lead + beats * beat + Math.round(rate * 5 * v.ring * 3));
  const strike = (from: number, f: number, amp: number, ring: number): void => {
    const len = Math.min(out.length - from, Math.round(rate * ring * 6));
    for (const [ratio, a, r] of [
      [1, 1, 1],
      [PARTIAL, 0.5, 0.55],
      [5.4, 0.12, 0.3],
    ] as const) {
      const fr = f * ratio;
      if (fr > rate * 0.45) continue;
      const w = (2 * Math.PI * fr) / rate;
      const k = 1 / (rate * ring * r);
      for (let j = 0; j < len; j++)
        out[from + j] =
          (out[from + j] ?? 0) + amp * a * Math.min(1, j / (rate * 0.003)) * Math.exp(-j * k) * Math.sin(w * j);
    }
  };
  for (const n of OPENING) strike(lead, NOTES[n] ?? 0, 0.5, v.ring);
  strike(lead, ROOT / 2, 0.5, v.ring * 4); // the low hum under the opening
  let at = lead;
  for (const [i, s] of strikes.entries()) {
    at += s.gap * beat;
    const ring = i === strikes.length - 1 ? v.ring * 3 : v.ring;
    for (const n of s.chord) strike(at, NOTES[n] ?? 0, 1 / Math.sqrt(s.chord.length), ring);
  }
  let peak = 0;
  for (const x of out) peak = Math.max(peak, Math.abs(x));
  for (let i = 0; i < out.length; i++) out[i] = ((out[i] ?? 0) / peak) * 0.9;
  return out;
}

/** seconds the chime lasts at most, its last ring included */
export const lengthOf = (v: Voice): number => 0.1 + planOf(v).strikes * (v.rhythm ? 4 : EVEN) * v.beat + 15 * v.ring;

/** Hears chimes in a stream of samples: push them as they come; `heard` is called with each payload. */
export class Listener {
  private readonly v: Voice;
  private readonly plan: Plan;
  private readonly heard: (payload: Uint8Array) => void;
  private readonly hop: number;
  private readonly win: number;
  private readonly hann: Float32Array;
  private readonly coeffs: number[];
  private readonly beat: number;
  private readonly lead: number;
  private readonly back: number;
  private readonly fade: [number, number];
  private readonly span: number;
  private buf = new Float32Array(0);
  private base = 0;
  private next = 0;
  private rows: Float32Array[] = [];
  private rowBase = 0;
  private pending: number[] = [];
  private quietUntil = -1;
  level = 0;
  /** what the last attempt saw, for testing */
  last: { erasures: number; mended: boolean; word: number[]; path: number[] } | null = null;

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
    this.coeffs = [...NOTES, ...NOTES.map((f) => (f * PARTIAL < rate * 0.45 ? f * PARTIAL : f))].map(
      (f) => 2 * Math.cos((2 * Math.PI * f) / rate),
    );
    this.beat = Math.round(v.beat / HOP_S);
    this.lead = Math.round(LEAD_S / HOP_S);
    // what was ringing just before a strike: the window that ends as it begins
    this.back = Math.round(WIN_S / HOP_S) + 1;
    const dt = (this.lead + this.back) * HOP_S;
    this.fade = [Math.exp((-2 * dt) / v.ring), Math.exp((-2 * dt) / (v.ring * 0.55))];
    this.span = this.plan.strikes * (v.rhythm ? 4 : EVEN) * this.beat + JITTER + this.lead + 1;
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
    const keep = this.span + this.back + 64;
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

  /** what is new at a strike at row t, in each band: its energy over what was ringing just before */
  private novelty(t: number): number[] | null {
    const now = this.rows[t + this.lead - this.rowBase];
    const before = this.rows[t - this.back - this.rowBase];
    if (!now || !before) return null;
    return Array.from({ length: 32 }, (_, i) =>
      Math.max(0, (now[i] ?? 0) - (before[i] ?? 0) * (this.fade[i < 16 ? 0 : 1] ?? 0)),
    );
  }
  /** each note's share of what is new at t: its fundamental's share and its partial's */
  private scores(t: number): number[] | null {
    const nov = this.novelty(t);
    if (!nov) return null;
    let a = 1e-15;
    let b = 1e-15;
    for (let i = 0; i < 16; i++) {
      a += nov[i] ?? 0;
      b += nov[i + 16] ?? 0;
    }
    return Array.from({ length: 16 }, (_, i) => (nov[i] ?? 0) / a + (nov[i + 16] ?? 0) / b);
  }
  /** how much is new at t, in all: loud at a strike, little while a strike rings or noise hisses */
  private strength(t: number): number {
    const nov = this.novelty(t);
    if (!nov) return 0;
    let n = 0;
    for (const x of nov) n += x;
    return n;
  }
  /** the strongest onset within JITTER of t: [where, how strong] */
  private onset(t: number): [number, number] {
    let best: [number, number] = [t, -1];
    for (let d = -JITTER; d <= JITTER; d++) {
      const s = this.strength(t + d);
      if (s > best[1]) best = [t + d, s];
    }
    return best;
  }
  private openAt(t: number): number {
    const sc = this.scores(t);
    return sc ? OPENING.reduce((u, n) => u + (sc[n] ?? 0), 0) : 0;
  }

  private look(): void {
    const newest = this.rowBase + this.rows.length - 1;
    // an opening: its four notes hold most of what is new, here more than just after
    const SEARCH = 12;
    const t = newest - this.lead - SEARCH;
    const last = this.pending[this.pending.length - 1];
    if (t > this.quietUntil && (last === undefined || t > last + SEARCH) && this.openAt(t) >= 1.2) {
      let s = t;
      for (let u = t + 1; u <= t + SEARCH; u++) if (this.openAt(u) > this.openAt(s)) s = u;
      this.pending.push(s);
    }
    while (this.pending.length && (this.pending[0] ?? 0) + this.span <= newest) {
      const s = this.pending.shift() ?? 0;
      if (s > this.quietUntil) this.read(s, newest);
    }
  }

  /** read the phrase that opens at row s */
  private read(s: number, newest: number): void {
    const n = this.plan.strikes;
    const gaps = this.v.rhythm ? GAPS : [EVEN];
    // the likeliest rhythm: the path through the pulse whose strikes are strongest
    const at = new Map<number, [number, number]>();
    const onsetAt = (beats: number): [number, number] => {
      let o = at.get(beats);
      if (!o) {
        o = this.onset(s + beats * this.beat);
        at.set(beats, o);
      }
      return o;
    };
    let layer = new Map<number, { score: number; path: number[] }>([[0, { score: 0, path: [] }]]);
    for (let j = 0; j < n; j++) {
      const nextLayer = new Map<number, { score: number; path: number[] }>();
      for (const [b, st] of layer)
        for (const [gi, g] of gaps.entries()) {
          const score = st.score + onsetAt(b + g)[1];
          const cur = nextLayer.get(b + g);
          if (!cur || score > cur.score) nextLayer.set(b + g, { score, path: [...st.path, gi] });
        }
      layer = nextLayer;
    }
    let best = { score: -1, path: [] as number[] };
    for (const st of layer.values()) if (st.score > best.score) best = st;
    const word: number[] = [];
    const erasures: number[] = [];
    const beatsOf: number[] = [];
    for (const gi of best.path) beatsOf.push((beatsOf[beatsOf.length - 1] ?? 0) + (gaps[gi] ?? 0));
    let b = 0;
    for (const [j, gi] of best.path.entries()) {
      const prev = b;
      b += gaps[gi] ?? 0;
      const [t, strong] = onsetAt(b);
      // how sure the gap is: this strike's onset against those the other gaps would have put it at,
      // where no other strike of the phrase is
      const rival = Math.max(
        1e-9,
        ...gaps.filter((g, gk) => gk !== gi && !beatsOf.includes(prev + g)).map((g) => onsetAt(prev + g)[1]),
      );
      const sc = this.scores(t);
      if (!sc) return;
      const order = sc.map((x, note) => [x, note] as const).sort((p, q) => q[0] - p[0]);
      const k = this.v.notes;
      const sure = (order[k - 1]?.[0] ?? 0) / Math.max(1e-9, order[k]?.[0] ?? 0);
      const r = rankOf(order.slice(0, k).map((o) => o[1]));
      const sym = (r << this.plan.rhythmBits) | (this.v.rhythm ? gi : 0);
      if (sure < 1.6 || (this.v.rhythm && strong / rival < 1.5) || sym >= this.plan.field.size) erasures.push(j);
      word.push(sym < this.plan.field.size ? sym : 0);
    }
    const data = erasures.length <= this.v.parity - 2 ? rsDecode(this.plan.field, word, this.v.parity, erasures) : null;
    const payload = data ? payloadOf(data, this.plan) : null;
    this.last = {
      erasures: erasures.length,
      mended: payload !== null,
      word,
      path: best.path,
    };
    if (!payload) return;
    this.quietUntil = newest;
    this.pending = [];
    this.heard(payload);
  }
}
