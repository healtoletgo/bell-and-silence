// Prototype: the grid listener. The bowl's strike finds the phrase; the opening fixes its phase once;
// then each strike is read once, at its known time, by two short spectra (before and after), and
// decoded softly: the most likely chord in the codebook, its margin as reliability, and RS with the
// least reliable strikes erased (GMD) plus a Chase flip to the runner-up chord.
import { rsDecode } from '/Users/svincent/projects/bellsynth/src/chime/rs.ts';
import { OPENS_AFTER_S, PARTIAL, type Plan, payloadOf, planOf, type Voice, veiled } from './modemx.ts';

export interface Opts {
  /** read window after a strike (s), and how long after the strike it starts */
  win?: number;
  lead?: number;
  /** reliability under which a strike is first to be erased */
  doubt?: number;
  eq?: boolean;
  snr?: boolean;
  both?: boolean;
}

function goertzel(x: Float32Array, from: number, len: number, w: Float32Array, c: number): number {
  let s1 = 0;
  let s2 = 0;
  for (let i = 0; i < len; i++) {
    const s = x[from + i]! * w[i]! + c * s1 - s2;
    s2 = s1;
    s1 = s;
  }
  return s1 * s1 + s2 * s2 - c * s1 * s2;
}
const hann = (n: number) => Float32Array.from({ length: n }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1)));

interface Ph { bowl: number; openAt: number | null; word: number[]; alt: number[]; rel: number[]; shares: number[][]; done: boolean }

export class GridListener {
  private readonly p: Plan;
  private readonly rate: number;
  private readonly v: Voice;
  private readonly ring: Float32Array;
  private n = 0; // samples heard
  // bowl detector
  private readonly bHop: number;
  private readonly bWin: number;
  private readonly bHann: Float32Array;
  private readonly bC: number[];
  private readonly nb: number;
  private bOn = 0;
  private bLo = 0;
  private bHi = 0;
  private bPast: number[] = [];
  private nextB: number;
  bowlNow = 0;
  bowlAt = -Infinity; // sample of the bowl's strike (estimated)
  // the phrase
  private phrases: Ph[] = [];
  readonly reads: { k: number; at: number; readAt: number; rel: number }[] = [];
  private readonly W: number;
  private readonly L: number;
  private readonly Wb: number;
  private readonly hA: Float32Array;
  private readonly hB: Float32Array;
  private readonly cF: number[];
  private readonly cP: number[];
  private readonly P: number;
  private readonly doubt: number;
  ops = 0;
  private readonly eq: boolean;
  private readonly snr: boolean;
  private readonly both: boolean;
  private readonly heard: (p: Uint8Array) => void;

  constructor(
    rate: number,
    heard: (p: Uint8Array) => void,
    v: Voice,
    o: Opts = {},
  ) {
    this.heard = heard;
    this.rate = rate;
    this.v = v;
    this.p = planOf(v);
    this.ring = new Float32Array(rate * 2);
    this.bHop = Math.round(rate * 0.01);
    this.bWin = Math.round(rate * 0.04);
    this.bHann = hann(this.bWin);
    const bowl = (v.bowl ?? []).filter((f, i, all) => all.findIndex((g) => Math.abs(g - f) < 5) === i);
    this.nb = bowl.length;
    this.bC = [...bowl, ...bowl.map((f) => f - 70), ...bowl.map((f) => f + 70)].map(
      (f) => 2 * Math.cos((2 * Math.PI * f) / rate),
    );
    this.nextB = this.bWin;
    this.W = Math.round(rate * (o.win ?? 0.06));
    this.L = Math.round(rate * (o.lead ?? 0.02));
    this.Wb = Math.round(rate * 0.04);
    this.hA = hann(this.W);
    this.hB = hann(this.Wb);
    this.cF = this.p.notes.map((f) => 2 * Math.cos((2 * Math.PI * f) / rate));
    this.cP = this.p.notes.map((f) => 2 * Math.cos((2 * Math.PI * Math.min(f * PARTIAL, rate * 0.45)) / rate));
    this.P = Math.round(rate * 0.002) * Math.round(v.period / 0.002);
    this.doubt = o.doubt ?? 0.5;
    this.eq = o.eq ?? false;
    this.snr = o.snr ?? false;
    this.both = o.both ?? false;
  }

  /** a window of the last 2 s, as a contiguous copy (start is an absolute sample) */
  private take(start: number, len: number): Float32Array {
    const out = new Float32Array(len);
    const R = this.ring.length;
    for (let i = 0; i < len; i++) out[i] = this.ring[(start + i) % R]!;
    return out;
  }

  push(x: Float32Array): void {
    const R = this.ring.length;
    for (let i = 0; i < x.length; i++) {
      this.ring[this.n % R] = x[i]!;
      this.n++;
      if (this.n === this.nextB) {
        this.bowlStep();
        this.nextB += this.bHop;
      }
    }
    this.phraseStep();
  }

  private bowlStep(): void {
    if (!this.nb) return;
    const seg = this.take(this.n - this.bWin, this.bWin);
    const e = this.bC.map((c) => goertzel(seg, 0, this.bWin, this.bHann, c));
    this.ops += this.bC.length * this.bWin;
    const b = this.nb;
    let on = 0;
    let lo = 0;
    let hi = 0;
    for (let i = 0; i < b; i++) {
      on += e[i]!;
      lo += e[b + i]!;
      hi += e[2 * b + i]!;
    }
    const k = 0.1;
    this.bOn += (on - this.bOn) * k;
    this.bLo += (lo - this.bLo) * k;
    this.bHi += (hi - this.bHi) * k;
    const side = Math.min(this.bLo, this.bHi);
    const r = this.bOn < (this.bWin * 1e-4) ** 2 ? 0 : this.bOn / (this.bOn + 4 * side);
    this.bowlNow = Math.min(1, Math.max(0, (r - 0.6) / 0.35));
    this.bPast.push(this.bOn);
    const before = this.bPast.length > 15 ? this.bPast.shift()! : Infinity;
    if (this.bowlNow >= 0.5 && this.bOn > 4 * before && this.n - this.bowlAt > this.rate * 1.2) {
      // a new strike: a new phrase is due
      this.bowlAt = this.n - Math.round(this.rate * 0.02); // measured lateness of this detector
      this.phrases.push({ bowl: this.bowlAt, openAt: null, word: [], alt: [], rel: [], shares: [], done: false });
    }
  }

  /** each note's share of what rose at a strike at sample t (fundamental share + partial share) */
  private shares(t: number, W = this.W, hA = this.hA): number[] {
    const a = this.take(t + this.L, W);
    const b = this.take(t - this.Wb - Math.round(this.rate * 0.002), this.Wb);
    const scale = W / this.Wb; // energy grows as the window's length squared
    const n = this.p.notes.length;
    const nf = new Array<number>(n);
    const np = new Array<number>(n);
    let sf = 1e-15;
    let sp = 1e-15;
    if (this.snr) {
      // each band's rise over its own floor, in log terms, capped: an intruder in one band counts as one note at most
      const r = (c: number) => {
        const ea = goertzel(a, 0, W, hA, c);
        const eb = scale * scale * goertzel(b, 0, this.Wb, this.hB, c);
        return Math.min(3, Math.max(0, Math.log10((ea + 1e-9) / (eb + 1e-9 + 1e-4 * ea))));
      };
      this.ops += 2 * n * (W + this.Wb);
      return this.p.notes.map((_, i) => (this.p.heed[i] ? r(this.cF[i]!) + r(this.cP[i]!) : 2 * r(this.cF[i]!)));
    }
    for (let i = 0; i < n; i++) {
      nf[i] = Math.max(0, goertzel(a, 0, W, hA, this.cF[i]!) - scale * scale * goertzel(b, 0, this.Wb, this.hB, this.cF[i]!));
      sf += nf[i]!;
      if (this.p.heed[i]) {
        np[i] = Math.max(0, goertzel(a, 0, W, hA, this.cP[i]!) - scale * scale * goertzel(b, 0, this.Wb, this.hB, this.cP[i]!));
        sp += np[i]!;
      } else np[i] = 0;
    }
    this.ops += 2 * n * (W + this.Wb) + 3 * W;
    if (this.both) return nf.map((f, i) => (this.p.heed[i] ? 2 * Math.sqrt((f / sf) * (np[i]! / sp)) : (2 * f) / sf));
    return nf.map((f, i) => (this.p.heed[i] ? f / sf + np[i]! / sp : (2 * f) / sf));
  }

  private phraseStep(): void {
    for (const ph of this.phrases) this.step(ph);
    this.phrases = this.phrases.filter((ph) => !ph.done);
  }

  private step(ph: Ph): void {
    const due = ph.bowl + Math.round(this.rate * OPENS_AFTER_S);
    const span = Math.round(this.rate * 0.06);
    // the opening: once, search +-60 ms (2 ms steps) for where its notes rose most
    if (ph.openAt === null) {
      if (this.n < due + span + this.L + this.W) return;
      const step = Math.round(this.rate * 0.002);
      let best = -1;
      let at = due;
      const Wo = Math.round(this.rate * 0.03);
      const ho = hann(Wo);
      for (let t = due - span; t <= due + span; t += step) {
        const s = this.shares(t, Wo, ho);
        const o = this.p.opening.reduce((u, i) => u + s[i]!, 0);
        if (o > best) {
          best = o;
          at = t;
        }
      }
      // the opening's notes must hold most of what rose (2 per note: fundamental and partial shares)
      if (best < 0.6 * 2) {
        ph.done = true;
        return;
      }
      ph.openAt = at;
    }
    const strikes = this.p.strikes;
    while (ph.word.length < strikes) {
      const k = ph.word.length + 1;
      const t = ph.openAt + k * this.P;
      if (this.n < t + this.L + this.W) return;
      const s = this.shares(t);
      const [best, second, margin] = this.ml(s);
      ph.shares.push(s);
      ph.word.push(best);
      ph.alt.push(second);
      ph.rel.push(margin);
      this.reads.push({ k, at: t, readAt: this.n, rel: margin });
    }
    this.decode(ph);
    ph.done = true;
  }

  /** the most likely chord in the codebook, the runner-up, and the margin between (in shares of a note) */
  private ml(s: number[]): [number, number, number] {
    let b1 = -1;
    let b2 = -1;
    let v1 = -Infinity;
    let v2 = -Infinity;
    for (const [sym, c] of this.p.chords.entries()) {
      let v = 0;
      for (const i of c) v += s[i]!;
      if (v > v1) {
        v2 = v1;
        b2 = b1;
        v1 = v;
        b1 = sym;
      } else if (v > v2) {
        v2 = v;
        b2 = sym;
      }
    }
    this.ops += this.p.chords.length * this.v.notes;
    return [b1, b2, (v1 - v2) / (v1 / this.v.notes)];
  }

  private decode(ph: Ph): void {
    if (this.tryDecode(ph)) return;
    if (!this.eq) return;
    // second pass: each note's level through this channel, from the strikes where it was heard in the chord
    const n = this.p.notes.length;
    const g = new Array<number>(n).fill(0);
    const c = new Array<number>(n).fill(0);
    ph.word.forEach((sym, k) => { for (const i of this.p.chords[sym]!) { g[i]! += ph.shares[k]![i]!; c[i]!++; } });
    const mean = g.reduce((a, b) => a + b, 0) / Math.max(1, c.reduce((a, b) => a + b, 0));
    const gain = g.map((x, i) => Math.max(0.15 * mean, c[i]! ? x / c[i]! : mean));
    ph.word = []; ph.alt = []; ph.rel = [];
    for (const s of ph.shares) {
      const [b, a, m] = this.ml(s.map((v, i) => v / gain[i]!));
      ph.word.push(b); ph.alt.push(a); ph.rel.push(m);
    }
    this.tryDecode(ph);
  }

  private tryDecode(ph: Ph): boolean {
    const order = ph.rel.map((r, i) => [r, i] as const).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
    const tries: number[][] = [];
    // GMD: erase 0, 1, 2 of the least reliable (keeping 2 parity unspent once erasures are used);
    for (let e = 0; e <= this.v.parity - 2; e++) tries.push(order.slice(0, e));
    for (const erase of tries) {
      for (const flip of [-1, ...order.slice(erase.length, erase.length + 2)]) {
        const w = [...ph.word];
        if (flip >= 0) w[flip] = ph.alt[flip]!;
        const d = rsDecode(this.p.field, veiled(w, this.p), this.v.parity, erase);
        const pay = d ? payloadOf(d, this.p) : null;
        if (pay) {
          this.heard(pay);
          return true;
        }
      }
    }
    return false;
  }
}
