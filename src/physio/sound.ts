// The body's sound: breath (two noise sources through the resonances of mouth and nose, as loud as
// the air moves) and heart (a few damped modes for each heart sound, heard through the chest). It
// plays into the bells' master on the bells' audio clock.
import { ensureAudio } from '../bells/audio.ts';
import { clamp, rng } from '../engine/math.ts';
import { type Body, DT, identity, type PhysioEvent } from './engine.ts';

export interface BodySound {
  /** schedule from the body's state; t0 = audio-clock time of body time 0 */
  follow(body: Body, events: readonly PhysioEvent[], t0: number): void;
  /** 0..1 each, eased (never jumps) */
  presence(breath: number, heart: number): void;
  stop(): void;
}

/** Seconds a level takes to ease (presence, and the fade when it stops). */
const EASE = 0.12;
/** Ramps end at least this far ahead of the audio clock, so a body that is only at the present still moves smoothly. */
const AHEAD = 0.03;
/** A heart sound later than this is not played: after a stall, the beats missed do not all arrive at once. */
const STALE = 0.5;
/** Steps between changes to the breath's colour (its loudness changes at every call). */
const COLOUR_STEPS = 4;
/**
 * How the breath's loudness follows the air: turbulence grows much faster than the flow, so a breath
 * is heard as a swell around its fastest moment and quiet at its turns. `full` is the flow heard at
 * the reference loudness and `top` the most that counts, `law` the power of the flow the amplitude follows, `grain` the time (s) and
 * `grainDepth` the depth of the turbulence's slow wander, `inhale` the inhale's loudness against the
 * exhale's. A body is never silent: at the turns the air still stirs, at `rest` of the recent
 * breaths' peak (remembered for `restTime` s), wandering as slowly. `hiss` is the level of the air's highest hiss, from `hissFrom` (Hz).
 */
const AIR = {
  full: 2,
  top: 2.6,
  law: 2,
  grain: 0.12,
  grainDepth: 0.2,
  inhale: 1.15,
  rest: 0.13,
  restTime: 20,
  hiss: 0.05,
  hissFrom: 5000,
};
/** Vocal tract resonances of the mouth: frequency, bandwidth (Hz), gain (dB). */
const ORAL: readonly (readonly [number, number, number])[] = [
  [550, 300, 2],
  [900, 350, 2],
  [1400, 400, 2],
  [1750, 450, 4],
  [2250, 500, 2],
  [2650, 550, 1],
  [3650, 700, 1],
];
/** Resonances and anti-resonances of the nose: frequency (Hz), Q, gain (dB). */
const NASAL: readonly (readonly [number, number, number])[] = [
  [300, 1.2, 5],
  [650, 2, -8],
  [1000, 2.5, 3],
  [1900, 2.5, -6],
  [2500, 3, 2],
  [3800, 3, -5],
];
/**
 * A heart sound's modes: frequency (Hz), decay (s), level, delay (s). S1 is two closures a little
 * apart (mitral, then tricuspid); S2 is shorter, higher and quieter.
 */
type Modes = readonly (readonly [number, number, number, number])[];
const S1: Modes = [
  [46, 0.038, 1, 0],
  [74, 0.03, 0.75, 0],
  [135, 0.016, 0.45, 0],
  [60, 0.03, 0.55, 0.022],
  [105, 0.02, 0.4, 0.022],
];
const S2: Modes = [
  [62, 0.028, 0.5, 0],
  [100, 0.022, 0.5, 0],
  [165, 0.014, 0.35, 0],
];
/**
 * The heart as heard with an ear against the chest: the body's low-pass (Hz), each sound's attack
 * (s), and its noise: the valves' snap, as loud as `noise`, in a band up to `noiseTop` (Hz).
 */
const CHEST = { lowpass: 300, attack: 0.009, noise: 0.3, noiseTop: 420 };
/** Small speakers cannot sound the heart's own pitch: raise it, and lean on the modes above `lean` (Hz). */
const SMALL = { pitch: 2.3, lowpass: 2.6, lean: 70 };

interface Graph {
  ctx: BaseAudioContext;
  /** the breath's fade, into its channel */
  out: GainNode;
  /** the heart's fade, into its channel */
  outHeart: GainNode;
  loops: AudioBufferSourceNode[];
  /** the breath's loudness, from the airflow */
  amp: AudioParam;
  /** brighter breathing in, duller out */
  tilt: AudioParam;
  bright: AudioParam;
  oral: AudioParam;
  nasal: AudioParam;
  outlet: AudioParam;
  breath: AudioParam;
  heart: AudioParam;
  heartBus: GainNode;
  heartNoise: AudioBuffer;
  heartNoiseIn: AudioNode;
  small: boolean;
}

function defaultOut(): BodyOut {
  const { ctx, channels } = ensureAudio();
  const small = window.matchMedia?.('(max-width: 600px)').matches ?? false;
  return { ctx, breath: channels.breath, heart: channels.heart, small };
}

/** A heart sound's envelope: a rise over `attack`, a decay of `tau`, and a soft end. */
function envelope(dur: number, attack: number, tau: number, level: number): Float32Array<ArrayBuffer> {
  const c = new Float32Array(64);
  for (let i = 0; i < 63; i++) {
    const s = (i / 63) * dur;
    let v = s < attack ? Math.sin(((Math.PI / 2) * s) / attack) ** 2 : Math.exp(-(s - attack) / tau);
    const tail = (s / dur - 0.75) / 0.25;
    if (tail > 0) v *= 0.5 + 0.5 * Math.cos(Math.PI * tail);
    c[i] = v * level;
  }
  return c;
}

/** Where a body's sound plays: a context, and a node each for the breath and the heart. */
export interface BodyOut {
  ctx: BaseAudioContext;
  breath: AudioNode;
  heart: AudioNode;
  /** a small speaker: the heart raised in pitch */
  small?: boolean;
}

/** The body's sound for a seed, into `out` (by default the app's audio, the breath and heart channels). */
export function bodySound(seed: number, out?: BodyOut): BodySound {
  const id = identity(seed);
  const rBreath = rng(seed, 'breathAcoustic');
  const rHeart = rng(seed, 'cardiacAcoustic');
  const want = { breath: 0.5, heart: 0.5 };
  let graph: Graph | null = null;
  /** what was last followed: the body, its t0, its step, and the step the colour last changed at */
  let last: { body: Body; t0: number; n: number; colour: number } | null = null;
  let texture = 0;
  let rest = 0;
  /** the recent breaths' peak loudness */
  let peak = 0;
  let direction = 0;

  function build(): Graph {
    const o: BodyOut = out ?? defaultOut();
    const { ctx } = o;
    const rate = ctx.sampleRate;
    const noise = (seconds: number, channels: number): AudioBuffer => {
      const b = ctx.createBuffer(channels, Math.floor(seconds * rate), rate);
      for (let c = 0; c < channels; c++) {
        const d = b.getChannelData(c);
        for (let i = 0; i < d.length; i++) d[i] = rBreath.signed();
      }
      return b;
    };
    const loops: AudioBufferSourceNode[] = [];
    const loop = (buffer: AudioBuffer): AudioBufferSourceNode => {
      const s = ctx.createBufferSource();
      s.buffer = buffer;
      s.loop = true;
      s.start();
      loops.push(s);
      return s;
    };
    const gain = (v: number): GainNode => {
      const g = ctx.createGain();
      g.gain.value = v;
      return g;
    };
    const filter = (type: BiquadFilterType, f: number, q?: number, db?: number): BiquadFilterNode => {
      const n = ctx.createBiquadFilter();
      n.type = type;
      n.frequency.value = f;
      if (q !== undefined) n.Q.value = q;
      if (db !== undefined) n.gain.value = db;
      return n;
    };
    const chain = (...nodes: AudioNode[]): void => {
      nodes.forEach((n, i) => {
        const next = nodes[i + 1];
        if (next) n.connect(next);
      });
    };
    const small = o.small ?? false;
    // the fade in and out of the whole body; the breath and the heart each go to their own channel
    const fade = gain(0);
    fade.gain.setTargetAtTime(0.9, ctx.currentTime, EASE);
    const outHeart = gain(0);
    outHeart.gain.setTargetAtTime(0.9, ctx.currentTime, EASE);
    fade.connect(o.breath);
    outHeart.connect(o.heart);

    // breath: the turbulence of the tract and of the outlet, always running, through mouth and nose
    const source = gain(1);
    const outlet = gain(0.4);
    const ts = id.tractScale;
    chain(loop(noise(13, 2)), filter('highpass', 90, 0.6), filter('lowpass', 2600, 0.4), source);
    const air = loop(noise(9.1, 2));
    chain(air, filter('highpass', 500, 0.7), filter('lowpass', 6000, 0.7), outlet, source);
    const oral = gain(0.4);
    const nasal = gain(0.9);
    const mix = gain(1);
    chain(source, ...ORAL.map(([f, bw, db]) => filter('peaking', f * ts, f / bw, db)), oral, mix);
    chain(
      source,
      ...NASAL.map(([f, q, db]) => filter('peaking', f * ts, q, db)),
      filter('lowpass', 3400, 0.5),
      nasal,
      mix,
    );
    const tilt = filter('highshelf', 2200, undefined, 0);
    const bright = filter('lowpass', 2500, 0.5);
    const amp = gain(0);
    const breath = gain(0);
    chain(mix, tilt, bright, amp, breath, fade);
    // the hiss above the tract's resonances, past the breath's dulling
    chain(air, filter('highpass', AIR.hissFrom, 0.6), filter('lowpass', 12000, 0.5), gain(AIR.hiss), amp);

    // heart: each sound's modes and a little noise, through the body
    const heartBus = gain(1);
    const heart = gain(0);
    const heartNoiseIn = filter('lowpass', CHEST.noiseTop, 0.7);
    chain(heartBus, filter('lowpass', CHEST.lowpass * (small ? SMALL.lowpass : 1), 0.6), heart, outHeart);
    heartNoiseIn.connect(heartBus);
    breath.gain.setTargetAtTime(want.breath, ctx.currentTime, EASE);
    heart.gain.setTargetAtTime(want.heart, ctx.currentTime, EASE);
    return {
      ctx,
      out: fade,
      outHeart,
      loops,
      amp: amp.gain,
      tilt: tilt.gain,
      bright: bright.frequency,
      oral: oral.gain,
      nasal: nasal.gain,
      outlet: outlet.gain,
      breath: breath.gain,
      heart: heart.gain,
      heartBus,
      heartNoise: noise(2, 1),
      heartNoiseIn,
      small,
    };
  }

  /** Drop what was scheduled for another body or another time, holding each value where it is. */
  function unschedule(g: Graph): void {
    const now = g.ctx.currentTime;
    for (const p of [g.amp, g.tilt, g.bright, g.oral, g.nasal, g.outlet]) {
      p.cancelScheduledValues(now);
      p.setValueAtTime(p.value, now);
    }
  }

  function heartSound(g: Graph, ev: PhysioEvent, t0: number): void {
    const { ctx } = g;
    if (t0 + ev.t < ctx.currentTime - STALE) return;
    const t = Math.max(ctx.currentTime + 0.005, t0 + ev.t);
    const first = ev.type === 'heartS1';
    const strength = ev.strength ?? 0.5;
    const pitch = id.heartResonanceScale * (g.small ? SMALL.pitch : 1) * (1 + 0.02 * clamp(rHeart.normal(), -2, 2));
    for (const [f, tau, level, delay] of first ? S1 : S2) {
      const dur = CHEST.attack + 6 * tau;
      const at = t + delay;
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.frequency.value = f * pitch;
      env.gain.value = 0;
      const a = level * (g.small ? clamp(f / SMALL.lean, 0.6, 1.3) : 1) * strength * 0.42;
      env.gain.setValueCurveAtTime(envelope(dur, CHEST.attack, tau, a), at, dur);
      osc.connect(env);
      env.connect(g.heartBus);
      osc.onended = () => env.disconnect();
      osc.start(at);
      osc.stop(at + dur + 0.02);
    }
    const src = ctx.createBufferSource();
    const env = ctx.createGain();
    src.buffer = g.heartNoise;
    env.gain.value = 0;
    env.gain.setValueCurveAtTime(envelope(0.07, 0.012, 0.012, CHEST.noise * strength), t, 0.07);
    src.connect(env);
    env.connect(g.heartNoiseIn);
    src.onended = () => env.disconnect();
    src.start(t, rHeart() * 1.8, 0.09);
  }

  return {
    follow(body, events, t0) {
      graph ??= build();
      const g = graph;
      const n = Math.round(body.t / DT);
      if (!last || last.body !== body || Math.abs(last.t0 - t0) > 0.05 || n < last.n) {
        unschedule(g);
        last = { body, t0, n, colour: n - COLOUR_STEPS };
      }
      // a heart that is not heard makes no sounds
      if (want.heart > 0)
        for (const ev of events) if (ev.type === 'heartS1' || ev.type === 'heartS2') heartSound(g, ev, t0);
      const steps = n - last.n;
      if (steps <= 0) return;
      last.n = n;
      const t = Math.max(g.ctx.currentTime + AHEAD, t0 + body.t);
      const flow = body.frame().breath.airflow;
      const mag = Math.min(AIR.top, Math.abs(flow));
      const effort = body.effort;
      // the breath's grain: a slow wander of its loudness, stepped as the body is (a long gap needs no more than a second of it)
      for (let i = Math.min(steps, 100); i > 0; i--) {
        texture += (-texture * DT) / AIR.grain + Math.sqrt((2 * DT) / AIR.grain) * rBreath.normal();
        rest += (-rest * DT) / AIR.restTime + Math.sqrt((2 * DT) / AIR.restTime) * rBreath.normal();
      }
      const loud = (mag / AIR.full) ** AIR.law * (flow > 0 ? AIR.inhale : 1);
      peak = Math.max(loud, peak * Math.exp((-steps * DT) / AIR.restTime));
      g.amp.linearRampToValueAtTime(
        0.96 *
          (0.45 + 0.9 * effort) *
          (AIR.rest * peak * (1 + 0.15 * clamp(rest, -2, 2)) + loud * (1 + AIR.grainDepth * clamp(texture, -2, 2))),
        t,
      );
      const since = n - last.colour;
      if (since < COLOUR_STEPS) return;
      last.colour = n;
      direction += (Math.tanh(flow * 3) - direction) * (1 - 0.88 ** (since / COLOUR_STEPS));
      g.tilt.linearRampToValueAtTime(direction > 0 ? -4.5 * direction : -1.5 * direction, t);
      g.bright.linearRampToValueAtTime((1500 + 3000 * Math.sqrt(mag) - 700 * direction) * (0.7 + 0.3 * effort), t);
      const nose = (body.nasalMix * Math.PI) / 2;
      g.oral.linearRampToValueAtTime(0.45 * Math.cos(nose), t);
      g.nasal.linearRampToValueAtTime(0.95 * Math.sin(nose), t);
      g.outlet.linearRampToValueAtTime(0.3 + 0.5 * effort, t);
    },
    presence(breath, heart) {
      want.breath = clamp(breath, 0, 1);
      want.heart = clamp(heart, 0, 1);
      if (!graph) return;
      const now = graph.ctx.currentTime;
      graph.breath.setTargetAtTime(want.breath, now, EASE);
      graph.heart.setTargetAtTime(want.heart, now, EASE);
    },
    stop() {
      const g = graph;
      if (!g) return;
      graph = null;
      last = null;
      const now = g.ctx.currentTime;
      g.out.gain.setTargetAtTime(0, now, EASE);
      g.outHeart.gain.setTargetAtTime(0, now, EASE);
      for (const s of g.loops) s.stop(now + 8 * EASE);
      setTimeout(
        () => {
          g.out.disconnect();
          g.outHeart.disconnect();
        },
        (8 * EASE + 0.1) * 1000,
      );
    },
  };
}
