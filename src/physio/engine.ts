// A body: a breath of four phases and a heart coupled to it, simulated in fixed steps from a seed.
// The same seed and the same changes at the same times give the same body, however the time is
// cut into frames. No DOM and no Web Audio, so it runs in the page and under node.
import { at, clamp, type Random, rng } from '../engine/math.ts';

/** The simulation step, seconds. */
export const DT = 0.01;
/** The airflow (expansions a second) that counts as 1 in a frame. */
const FREF = 0.25;
const TAU = Math.PI * 2;
const SQ = Math.sqrt(DT);
/** The share of the way a value moves each step when it settles in `tau` seconds. */
const alpha = (tau: number): number => 1 - Math.exp(-DT / tau);

// ---------- flow shapes ----------
// How air moves within an inhale or an exhale: g integrates to one, G is its running integral.
export type Shape = 'balanced' | 'passive' | 'sustained' | 'double';
interface Table {
  g: Float64Array;
  G: Float64Array;
}
const smooth = (x: number): number => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * x * (x * (6 * x - 15) + 10));
const bump = (x: number): number => (x <= 0 || x >= 1 ? 0 : 16 * x * x * (1 - x) * (1 - x));
const N = 1024;
function table(f: (u: number) => number): Table {
  const g = new Float64Array(N + 1);
  const G = new Float64Array(N + 1);
  for (let i = 0; i <= N; i++) g[i] = f(i / N);
  for (let i = 1; i <= N; i++) G[i] = at(G, i - 1) + (at(g, i) + at(g, i - 1)) / (2 * N);
  const total = at(G, N);
  for (let i = 0; i <= N; i++) {
    g[i] = at(g, i) / total;
    G[i] = at(G, i) / total;
  }
  return { g, G };
}
const SHAPES: Record<Shape, Table> = {
  balanced: table((u) => u * u * (1 - u) * (1 - u)),
  passive: table((u) => u ** 1.5 * (1 - u) ** 4),
  sustained: table((u) => smooth(u / 0.22) * smooth((1 - u) / 0.22)),
  double: table((u) => 0.6 * bump(u / 0.56) + 0.45 * bump((u - 0.44) / 0.56)),
};
function look(a: Float64Array, u: number): number {
  const x = clamp(u, 0, 1) * N;
  const i = Math.min(N - 1, Math.floor(x));
  return at(a, i) + (at(a, i + 1) - at(a, i)) * (x - i);
}

// ---------- what a body is told ----------
/** The body's state, each 0..1. The engine glides these toward where they are set; the rest follow at once. */
const LEVELS = [
  'arousal',
  'respiratoryDrive',
  'cardiacActivation',
  'vagalModulation',
  'muscleTension',
  'restlessness',
] as const;
type Level = (typeof LEVELS)[number];
type Levels = Record<Level, number>;
/** Seconds each level takes to settle. */
const GLIDE: Levels = {
  arousal: 20,
  respiratoryDrive: 15,
  cardiacActivation: 15,
  vagalModulation: 15,
  muscleTension: 30,
  restlessness: 20,
};
const RESTING: Levels = {
  arousal: 0.25,
  respiratoryDrive: 0.25,
  cardiacActivation: 0.25,
  vagalModulation: 0.65,
  muscleTension: 0.2,
  restlessness: 0.15,
};

/** Seconds of inhale, hold full, exhale, hold empty. */
type Timing = readonly [number, number, number, number];
/** Everything a body can be told. What is not set, the body makes from its levels and who it is. */
export interface Settings extends Levels {
  timing: Timing;
  /** how far a breath fills, 0.15..1 */
  depth: number;
  inhaleShape: Shape;
  exhaleShape: Shape;
  /** 0 mouth .. 1 nose */
  nasalMix: number;
  /** beats a minute, 40..130 */
  meanRate: number;
  /** the heart's variability: the RMSSD to aim for, ms, 0..100 */
  rmssd: number;
  /** the share of the variability that follows the breath, 0..1 */
  coherence: number;
}
/** Values to set; null gives one back to the body. */
type Given = { [K in keyof Settings]?: Settings[K] | null };

const UNIT = [0, 1] as const;
const RANGE: Record<Exclude<keyof Settings, 'timing' | 'inhaleShape' | 'exhaleShape'>, readonly [number, number]> = {
  arousal: UNIT,
  respiratoryDrive: UNIT,
  cardiacActivation: UNIT,
  vagalModulation: UNIT,
  muscleTension: UNIT,
  restlessness: UNIT,
  depth: [0.15, 1],
  nasalMix: UNIT,
  meanRate: [40, 130],
  rmssd: [0, 100],
  coherence: UNIT,
};
const TIMING_MIN: Timing = [0.5, 0, 0.5, 0];
const TIMING_MAX = 30;

function check(key: keyof Settings, v: Settings[keyof Settings]): void {
  const num = (x: unknown, lo: number, hi: number): boolean =>
    typeof x === 'number' && Number.isFinite(x) && x >= lo && x <= hi;
  let ok: boolean;
  if (key === 'timing')
    ok = Array.isArray(v) && v.length === 4 && v.every((x, i) => num(x, at(TIMING_MIN, i), TIMING_MAX));
  else if (key === 'inhaleShape' || key === 'exhaleShape') ok = typeof v === 'string' && Object.hasOwn(SHAPES, v);
  else ok = num(v, RANGE[key][0], RANGE[key][1]);
  if (!ok) throw new RangeError(`not a valid ${key}: ${JSON.stringify(v)}`);
}

/** Who a body is: what stays the same for a seed, whatever state it is in. */
interface Identity {
  restingHeartRate: number;
  restingBreathRate: number;
  restingDepth: number;
  baselineRmssd: number;
  couplingSensitivity: number;
  /** the size of the vocal tract: scales the breath's resonances */
  tractScale: number;
  /** scales the heart sounds' resonances */
  heartResonanceScale: number;
  nasalPreference: number;
}
export function identity(seed: number): Identity {
  const r = rng(seed, 'identity');
  const near = (mean: number, sd: number, digits: number): number =>
    +(mean + sd * clamp(r.normal(), -2, 2)).toFixed(digits);
  return {
    restingHeartRate: near(65, 3, 0),
    restingBreathRate: near(12, 0.8, 1),
    restingDepth: near(0.6, 0.04, 2),
    baselineRmssd: near(40, 5, 0),
    couplingSensitivity: near(1, 0.06, 2),
    tractScale: near(1, 0.04, 2),
    heartResonanceScale: near(1, 0.05, 2),
    nasalPreference: near(0.85, 0.05, 2),
  };
}

/** What the body does with what it is not told. */
const NATURAL: { [K in keyof Settings]: (b: Levels, id: Identity) => Settings[K] } = {
  arousal: () => RESTING.arousal,
  respiratoryDrive: () => RESTING.respiratoryDrive,
  cardiacActivation: () => RESTING.cardiacActivation,
  vagalModulation: () => RESTING.vagalModulation,
  muscleTension: () => RESTING.muscleTension,
  restlessness: () => RESTING.restlessness,
  timing: (b, id) => {
    const rate = clamp(id.restingBreathRate + 8 * (b.arousal - 0.25) + 10 * (b.respiratoryDrive - 0.25), 4, 24);
    const cycle = 60 / rate;
    const pause = 0.08 * cycle;
    const active = cycle - pause;
    return [active * 0.42, 0, active * 0.58, pause];
  },
  depth: (b, id) => clamp(id.restingDepth + 0.3 * (b.respiratoryDrive - 0.25), 0.15, 1),
  inhaleShape: () => 'balanced',
  exhaleShape: () => 'passive',
  nasalMix: (b, id) => clamp(id.nasalPreference - 0.6 * Math.max(0, b.respiratoryDrive - 0.5), 0, 1),
  meanRate: (b, id) => id.restingHeartRate + 24 * (b.arousal - 0.25) + 16 * (b.cardiacActivation - 0.25),
  rmssd: (b, id) => id.baselineRmssd * (0.25 + 1.15 * b.vagalModulation),
  coherence: (b, id) => clamp(b.vagalModulation * id.couplingSensitivity, 0, 1),
};

// ---------- what a body says ----------
export interface BreathPattern {
  /** seconds; holds may be 0 */
  inhale: number;
  holdIn: number;
  exhale: number;
  holdOut: number;
}
type BreathPhase = 'inhale' | 'holdFull' | 'exhale' | 'holdEmpty';
export interface PhysioFrame {
  breath: {
    /** 0 empty .. 1 full */
    expansion: number;
    /** in is positive, out negative; about 1 at an easy breath's fastest */
    airflow: number;
    phase: BreathPhase;
    holding: boolean;
  };
  heart: {
    /** the pulse arriving after each beat, 0..1 */
    pulse: number;
    /** beats a minute, now */
    rate: number;
  };
}
export interface PhysioEvent {
  type: 'inhaleStart' | 'holdFullStart' | 'exhaleStart' | 'holdEmptyStart' | 'heartS1' | 'heartS2';
  /** simulation time, seconds */
  t: number;
  /** a heart sound's, 0..1 */
  strength?: number;
}

/** One interval between beats, ending at t. */
interface Interval {
  t: number;
  ms: number;
}
/** Root mean square of successive differences: the usual measure of beat-to-beat variability. Exported for the checks. */
export function rmssd(a: readonly number[]): number {
  if (a.length < 2) return 0;
  let s = 0;
  for (let i = 1; i < a.length; i++) s += (at(a, i) - at(a, i - 1)) ** 2;
  return Math.sqrt(s / (a.length - 1));
}

interface Phase {
  name: BreathPhase;
  /** seconds */
  T: number;
  from: number;
  to: number;
  /** none for a hold */
  shape?: Table;
}
interface Beat {
  t: number;
  /** seconds from the first heart sound to the second */
  systole: number;
  strength: number;
}
/** How a body starts, other than at rest: for its calibration, which runs a second body, and the checks. */
interface Init {
  given?: Partial<Settings>;
  levels?: Levels;
  /** a fixed scale of interval variation, in place of calibration */
  scale?: number;
}

const A_RATE = alpha(5);
const A_RSA = alpha(0.8);
const A_SCALE = alpha(8);
const A_DRIFT = alpha(30);
/** The shortest and longest interval between beats, ms. */
const INTERVAL_MIN = 430;
const INTERVAL_MAX = 1580;

export class Body {
  private readonly seed: number;
  private readonly identity: Identity;
  private readonly given: Partial<Settings> = {};
  private readonly fixedScale: number | undefined;
  // one random stream per aspect, so using or skipping one never shifts another
  private readonly rTiming: Random;
  private readonly rDepth: Random;
  private readonly rHeart: Random;
  private readonly rStrength: Random;
  private readonly rDrift: Random;
  private n = 0;
  private time = 0;
  private events: PhysioEvent[] = [];
  // breath
  private readonly z = { dur: 0, depth: 0, ratio: 0, pause: 0 };
  private driftBreath = 0;
  private phases: Phase[] = [];
  private pi = 0;
  private phaseStart = 0;
  private x = 0;
  private flow = 0;
  private phaseNow: BreathPhase = 'inhale';
  /** no breathing: each breath planned is a rest */
  private still = false as boolean;
  // heart
  private driftRate = 0;
  private rate0: number;
  private interval: number;
  private phi: number;
  private rsa = 0;
  private lf: number;
  private slow = 0;
  private jitter = 0;
  private lastBeat: number | null = null;
  private cur: Beat | null = null;
  private prev: Beat | null = null;
  private readonly pendingS2: Beat[] = [];
  private scale = 0;
  private scaleTarget = 0;
  private unitRmssd = 0;
  private calibrated = '';

  constructor(seed: number, init: Init = {}) {
    this.seed = seed;
    this.identity = identity(seed);
    this.set(init.given ?? {});
    this.levels = init.levels ? { ...init.levels } : { ...RESTING };
    if (!init.levels) for (const k of LEVELS) this.levels[k] = this.resolve(k);
    this.fixedScale = init.scale;
    this.rTiming = rng(this.seed, 'breathTiming');
    this.rDepth = rng(this.seed, 'breathDepth');
    this.rHeart = rng(this.seed, 'cardiacTiming');
    this.rStrength = rng(this.seed, 'cardiacStrength');
    this.rDrift = rng(this.seed, 'drift');
    this.planBreath(0);
    this.rate0 = this.resolve('meanRate');
    this.interval = 60000 / this.rate0;
    this.phi = this.rHeart();
    this.lf = this.rHeart() * TAU;
    this.updateScale(true);
  }

  /** simulation time, seconds */
  get t(): number {
    return this.time;
  }
  /** how hard the breath is worked, 0..1 */
  get effort(): number {
    return clamp(0.2 + 0.25 * this.levels.muscleTension + 0.2 * this.levels.respiratoryDrive, 0, 1);
  }
  /** 0 mouth .. 1 nose */
  get nasalMix(): number {
    return this.resolve('nasalMix');
  }

  /**
   * A guided pattern, or null for the body's own natural breathing. It takes over at the next
   * breath, which starts from wherever the chest is, so the expansion never jumps. Lengths are
   * held to what a body can do: half a second to 30 s in and out, holds up to 30 s. A pattern with
   * no inhale and no exhale is no breathing: from the next breath the chest rests empty and no air moves.
   */
  setPattern(p: BreathPattern | null): void {
    const still = p !== null && !(p.inhale > 0) && !(p.exhale > 0);
    this.still = still;
    if (still) return;
    const held = (x: number, i: number): number => clamp(Number.isFinite(x) ? x : 0, at(TIMING_MIN, i), TIMING_MAX);
    this.set({ timing: p && [held(p.inhale, 0), held(p.holdIn, 1), held(p.exhale, 2), held(p.holdOut, 3)] });
  }

  private resolve<K extends keyof Settings>(key: K): Settings[K] {
    return this.given[key] ?? NATURAL[key](this.levels, this.identity);
  }
  private emit(type: PhysioEvent['type'], t: number, strength?: number): void {
    this.events.push(strength === undefined ? { type, t } : { type, t, strength });
  }

  // A breath is planned whole when it starts, from where the chest is. Unguided, each breath's
  // length, balance, pause and depth wander a little, each breath like the one before it.
  private planBreath(t0: number): void {
    const b = this.levels;
    const z = this.z;
    const rho = 0.7;
    const q = Math.sqrt(1 - rho * rho);
    z.dur = rho * z.dur + q * this.rTiming.normal();
    z.ratio = rho * z.ratio + q * this.rTiming.normal();
    z.pause = rho * z.pause + q * this.rTiming.normal();
    z.depth = rho * z.depth + q * this.rDepth.normal();
    if (this.still) {
      this.phases = [{ name: 'holdEmpty', T: 1, from: this.x, to: this.x }];
      this.pi = 0;
      this.phaseStart = t0;
      if (this.phaseNow !== 'holdEmpty') this.emit('holdEmptyStart', t0);
      return;
    }
    let [ti, hf, te, he] = this.resolve('timing');
    if (this.given.timing == null) {
      const cv = 0.03 + 0.14 * b.restlessness;
      const k =
        Math.exp(cv * z.dur - (cv * cv) / 2) / clamp(1 + this.driftBreath * (0.02 + 0.1 * b.restlessness), 0.7, 1.4);
      const fi = ti / (ti + te);
      const f2 = 1 / (1 + Math.exp(-(Math.log(fi / (1 - fi)) + 0.2 * z.ratio)));
      const active = (ti + te) * k;
      ti = active * f2;
      te = active * (1 - f2);
      hf *= k;
      he *= k * Math.exp(0.4 * z.pause);
    }
    ti = Math.max(0.3, ti);
    te = Math.max(0.3, te);
    hf = Math.max(0, hf);
    he = Math.max(0, he);
    let depth = this.resolve('depth');
    if (this.given.depth == null) depth *= Math.exp((0.05 + 0.12 * b.restlessness) * z.depth);
    depth = clamp(depth, 0.05, 1);
    const all: Phase[] = [
      { name: 'inhale', T: ti, from: this.x, to: depth, shape: SHAPES[this.resolve('inhaleShape')] },
      { name: 'holdFull', T: hf, from: depth, to: depth },
      { name: 'exhale', T: te, from: depth, to: 0, shape: SHAPES[this.resolve('exhaleShape')] },
      { name: 'holdEmpty', T: he, from: 0, to: 0 },
    ];
    this.phases = all.filter((p) => p.T > 0);
    this.pi = 0;
    this.phaseStart = t0;
    this.emit('inhaleStart', t0);
  }
  private stepBreath(t: number): void {
    let p = at(this.phases, this.pi);
    while (t - this.phaseStart >= p.T) {
      this.phaseStart += p.T;
      this.x = p.to;
      if (++this.pi >= this.phases.length) this.planBreath(this.phaseStart);
      else this.emit(`${at(this.phases, this.pi).name}Start`, this.phaseStart);
      p = at(this.phases, this.pi);
    }
    const u = (t - this.phaseStart) / p.T;
    if (p.shape) {
      this.x = p.from + (p.to - p.from) * look(p.shape.G, u);
      this.flow = ((p.to - p.from) / p.T) * look(p.shape.g, u);
    } else {
      this.x = p.to;
      this.flow = 0;
    }
    this.phaseNow = p.name;
  }

  // The scale of interval variation that gives the RMSSD aimed for: measured on a second body run
  // at unit scale, again only when what it depends on has changed. The heart's own realised
  // variability is never fed back.
  private updateScale(first: boolean): void {
    if (this.fixedScale !== undefined) {
      this.scale = this.scaleTarget = this.fixedScale;
      return;
    }
    const target = Math.max(0, this.resolve('rmssd'));
    if (target > 0) {
      const key = [
        Math.round(this.rate0 / 4),
        Math.round(this.resolve('coherence') * 20),
        this.resolve('timing')
          .map((x) => Math.round(x * 4))
          .join('/'),
        Math.round(this.resolve('depth') * 20),
        this.resolve('inhaleShape'),
        this.resolve('exhaleShape'),
        Math.round(this.levels.restlessness * 10),
      ].join(',');
      if (key !== this.calibrated) {
        this.calibrated = key;
        const levels = { ...this.levels };
        for (const k of LEVELS) levels[k] = clamp(levels[k], 0, 1);
        const twin = new Body((this.seed ^ 0x9e3779b9) >>> 0, {
          given: { ...this.given, ...levels, meanRate: clamp(this.rate0, 40, 130) },
          scale: 1,
        });
        twin.advanceTo(70);
        this.unitRmssd = rmssd(twin.intervals.filter((x) => x.t > 8).map((x) => x.ms));
      }
      this.scaleTarget = this.unitRmssd > 1e-6 ? target / this.unitRmssd : 0;
    } else this.scaleTarget = 0;
    if (first) this.scale = this.scaleTarget;
  }
  // The interval between beats: the mean, shortened by breathing in and lengthened by breathing
  // out (the coherent share), and for the rest a slow wave, a wander and a jitter per beat.
  private stepHeart(t0: number): void {
    const b = this.levels;
    const wander = this.given.meanRate != null ? 0 : (0.8 + 4 * b.restlessness) * this.driftRate;
    this.rate0 += (this.resolve('meanRate') + wander - this.rate0) * A_RATE;
    this.rsa += (Math.tanh(this.flow / FREF) - this.rsa) * A_RSA;
    this.lf += TAU * 0.1 * DT + 0.12 * SQ * this.rHeart.normal();
    this.slow += (-this.slow / 3) * DT + Math.sqrt((2 * DT) / 3) * this.rHeart.normal();
    if (this.n % 300 === 0) this.updateScale(false);
    this.scale += (this.scaleTarget - this.scale) * A_SCALE;
    const coherence = clamp(this.resolve('coherence'), 0, 1);
    const v =
      -coherence * this.rsa + (1 - coherence) * (0.45 * Math.sin(this.lf) + 0.4 * this.slow + 0.15 * this.jitter);
    const I = clamp(60000 / this.rate0 + this.scale * v, INTERVAL_MIN, INTERVAL_MAX);
    this.interval = I;
    const p0 = this.phi;
    const p1 = p0 + (DT * 1000) / I;
    if (p1 >= 1) {
      this.phi = p1 - 1;
      this.beat(t0 + (DT * (1 - p0)) / (p1 - p0), I);
    } else this.phi = p1;
    for (let s = this.pendingS2[0]; s && s.t <= t0 + DT; s = this.pendingS2[0]) {
      this.pendingS2.shift();
      this.emit('heartS2', s.t, s.strength);
    }
  }
  private beat(t: number, I: number): void {
    if (this.lastBeat != null) {
      this.intervals.push({ t, ms: (t - this.lastBeat) * 1000 });
      while (at(this.intervals, 0).t < t - 320) this.intervals.shift();
    }
    this.lastBeat = t;
    this.jitter = clamp(this.rHeart.normal(), -2.5, 2.5);
    const strength = clamp(0.5 + 0.4 * this.levels.cardiacActivation + 0.04 * this.rStrength.normal(), 0.1, 1);
    const systole = clamp(0.3 * Math.sqrt(I / 1000), 0.18, (0.45 * I) / 1000);
    this.prev = this.cur;
    this.cur = { t, systole, strength };
    this.emit('heartS1', t, strength);
    this.pendingS2.push({ t: t + systole, systole, strength });
  }

  private step(): void {
    const t0 = this.time;
    this.n++;
    const t = this.n * DT;
    for (const k of LEVELS) this.levels[k] += (this.resolve(k) - this.levels[k]) * alpha(GLIDE[k]);
    this.driftRate += -this.driftRate * A_DRIFT + Math.sqrt((2 * DT) / 30) * this.rDrift.normal();
    this.driftBreath += -this.driftBreath * A_DRIFT + Math.sqrt((2 * DT) / 30) * this.rDrift.normal();
    this.stepBreath(t);
    this.stepHeart(t0);
    this.time = t;
  }
  /** Simulate up to t, in whole steps; `each` is called after every step. */
  advanceTo(t: number, each?: (b: Body) => void): void {
    while ((this.n + 1) * DT <= t + 1e-9) {
      this.step();
      each?.(this);
    }
  }

  frame(): PhysioFrame {
    const t = this.time;
    // the pulse reaches the body's edge 90 ms after the beat, rises in 70 ms and falls away
    const wave = (b: Beat | null): number => {
      const y = b ? t - b.t - 0.09 : 0;
      return b && y > 0 ? b.strength * (y / 0.07) * Math.exp(1 - y / 0.07) : 0;
    };
    return {
      breath: {
        expansion: this.x,
        airflow: this.flow / FREF,
        phase: this.phaseNow,
        holding: this.phaseNow === 'holdFull' || this.phaseNow === 'holdEmpty',
      },
      heart: { pulse: Math.min(1, wave(this.cur) + wave(this.prev)), rate: 60000 / this.interval },
    };
  }
  /** events since the last drain, in time order */
  drain(): PhysioEvent[] {
    const out = this.events;
    this.events = [];
    // a second heart sound is said in the step it falls in, which may be after a later beat's first
    return out.sort((a, b) => a.t - b.t);
  }

  // ---------- for the checks: the app reads a body only through frame() and drain() ----------
  /** for the checks: where each level is now, on its way to where it is set */
  readonly levels: Levels;
  /** for the checks: the intervals between beats of the last 320 s */
  readonly intervals: Interval[] = [];
  /**
   * Set values, or give them back to the body with null. Throws on a value outside its range,
   * setting none. The app guides the pattern (setPattern) and sets the heart (meanRate, rmssd,
   * coherence, from a placed heart); the checks set anything.
   */
  set(values: Given): void {
    const keys = Object.keys(values) as (keyof Settings)[];
    for (const k of keys) {
      const v = values[k];
      if (v != null) check(k, v);
    }
    for (const k of keys) {
      const v = values[k];
      if (v == null) delete this.given[k];
      else Object.assign(this.given, { [k]: Array.isArray(v) ? [...v] : v });
    }
  }
}
