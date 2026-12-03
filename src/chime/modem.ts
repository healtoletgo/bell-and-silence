// The chime: a few bytes carried as a phrase of tones, and heard back. Each symbol is one of 16
// tones (a nibble), sounded with its octave above so that a dip in a speaker's or a room's response
// at one frequency cannot erase it; the listener weighs both bands. A preamble marks the start and a
// CRC-16 the end, so a phrase is either heard whole or not at all. Pure: no audio APIs here.
// (A spike, 2026-12-03: tested speaker to microphone on a Mac, 37 of 37; spike/chime tests phone to laptop.)

export const CHIME = { base: 1600, tone: 0.05, gap: 0.008 } as const;
/** the hop the listener steps by, and the symbol's period in hops (58 ms = 29 hops of 2 ms) */
const HOP_S = 0.002;
const PERIOD = Math.round((CHIME.tone + CHIME.gap) / HOP_S);
const PRE = [0, 15, 0, 15, 7];
const FREQS = Array.from({ length: 16 }, (_, k) => CHIME.base * 2 ** (k / 12));

export function crc16(b: Uint8Array): number {
  let c = 0xffff;
  for (const x of b) {
    c ^= x << 8;
    for (let i = 0; i < 8; i++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xffff : (c << 1) & 0xffff;
  }
  return c;
}

const symbolsOf = (payload: Uint8Array): number[] => {
  const c = crc16(payload);
  const all = [...payload, c >> 8, c & 255];
  return [...PRE, ...all.flatMap((x) => [x >> 4, x & 15])];
};

/** The chime carrying `payload`, as samples at `rate`, with a little silence either side. */
export function chime(payload: Uint8Array, rate: number): Float32Array<ArrayBuffer> {
  const syms = symbolsOf(payload);
  const n = Math.round(rate * HOP_S) * PERIOD;
  const len = Math.round(rate * CHIME.tone);
  const lead = Math.round(rate * 0.15);
  const out = new Float32Array(lead * 2 + syms.length * n);
  for (const [i, s] of syms.entries()) {
    const f = FREQS[s] ?? 0;
    const t0 = lead + i * n;
    for (let j = 0; j < len; j++) {
      const t = j / rate;
      const env = Math.min(1, t / 0.004) * Math.exp(-t / (CHIME.tone * 0.9)) * Math.min(1, (len - j) / 96);
      out[t0 + j] = 0.4 * env * (Math.sin(2 * Math.PI * f * t) + Math.sin(2 * Math.PI * 2 * f * t + 1));
    }
  }
  return out;
}

/**
 * Hears chimes in a stream of samples: push samples as they come; `heard` is called with each
 * payload of `bytes` bytes whose CRC holds.
 */
export class Listener {
  private readonly hop: number;
  private readonly win: number;
  private readonly hann: Float32Array;
  private readonly coeffs: number[];
  private buf = new Float32Array(0);
  /** the start of buf, in samples since the first push */
  private base = 0;
  /** the next window's start, in samples */
  private next = 0;
  /** each hop's 16 scores: the tone's share of its band plus its octave's share of its band */
  private rows: Float32Array[] = [];
  private rowBase = 0;
  private quietUntil = -1;
  private readonly count: number;
  level = 0;

  private readonly bytes: number;
  private readonly heard: (payload: Uint8Array) => void;

  constructor(rate: number, bytes: number, heard: (payload: Uint8Array) => void) {
    this.bytes = bytes;
    this.heard = heard;
    this.hop = Math.round(rate * HOP_S);
    this.win = Math.round(rate * CHIME.tone * 0.8);
    this.hann = Float32Array.from(
      { length: this.win },
      (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (this.win - 1)),
    );
    this.coeffs = [...FREQS, ...FREQS.map((f) => 2 * f)].map((f) => 2 * Math.cos((2 * Math.PI * f) / rate));
    this.count = PRE.length + (bytes + 2) * 2;
  }

  push(samples: Float32Array): void {
    let e = 0;
    for (const v of samples) e += v * v;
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
    // keep what the next window needs, and rows enough for a phrase and a little more
    const drop = this.next - this.base;
    if (drop > 0) {
      this.buf = this.buf.slice(drop);
      this.base += drop;
    }
    const keep = this.count * PERIOD + 4 * PERIOD;
    if (this.rows.length > keep) {
      this.rowBase += this.rows.length - keep;
      this.rows = this.rows.slice(this.rows.length - keep);
    }
  }

  private row(at: number): Float32Array {
    const m = this.coeffs.map((c) => {
      let s1 = 0;
      let s2 = 0;
      for (let i = 0; i < this.win; i++) {
        const s = (this.buf[at + i] ?? 0) * (this.hann[i] ?? 0) + c * s1 - s2;
        s2 = s1;
        s1 = s;
      }
      return s1 * s1 + s2 * s2 - c * s1 * s2;
    });
    let sa = 1e-12;
    let sb = 1e-12;
    for (let k = 0; k < 16; k++) {
      sa += m[k] ?? 0;
      sb += m[k + 16] ?? 0;
    }
    return Float32Array.from({ length: 16 }, (_, k) => (m[k] ?? 0) / sa + (m[k + 16] ?? 0) / sb);
  }

  /** whether a phrase ends at the newest row: its preamble scores well and its CRC holds */
  private look(): void {
    const last = this.rowBase + this.rows.length - 1;
    const start = last - (this.count - 1) * PERIOD;
    if (start < this.rowBase || start <= this.quietUntil) return;
    const at = (i: number): Float32Array | undefined => this.rows[start - this.rowBase + i * PERIOD];
    let score = 0;
    for (const [i, s] of PRE.entries()) score += at(i)?.[s] ?? 0;
    if (score < 0.5 * 2 * PRE.length) return;
    const syms: number[] = [];
    for (let i = PRE.length; i < this.count; i++) {
      const r = at(i);
      let best = 0;
      for (let k = 1; k < 16; k++) if ((r?.[k] ?? 0) > (r?.[best] ?? 0)) best = k;
      syms.push(best);
    }
    const all = Uint8Array.from(
      { length: this.bytes + 2 },
      (_, i) => ((syms[2 * i] ?? 0) << 4) | (syms[2 * i + 1] ?? 0),
    );
    const payload = all.slice(0, this.bytes);
    if (crc16(payload) !== (((all[this.bytes] ?? 0) << 8) | (all[this.bytes + 1] ?? 0))) return;
    this.quietUntil = last;
    this.heard(payload);
  }
}
