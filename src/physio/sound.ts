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
/** A heart sound's modes: frequency (Hz), decay (s), level. */
type Modes = readonly (readonly [number, number, number])[];
const S1: Modes = [
  [45, 0.045, 1],
  [70, 0.032, 0.7],
  [110, 0.022, 0.45],
];
const S2: Modes = [
  [60, 0.032, 0.85],
  [95, 0.024, 0.7],
  [145, 0.016, 0.5],
];
/** The heart as heard with an ear against the chest: the body's low-pass (Hz), each sound's attack (s), its noise. */
const CHEST = { lowpass: 170, attack: 0.011, noise: 0.05 };
/** Small speakers cannot sound the heart's own pitch: raise it, and lean on the upper modes. */
const SMALL = { pitch: 2.3, lowpass: 2.6, modes: [0.6, 1, 1.3] };

interface Graph {
  ctx: AudioContext;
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

export function bodySound(seed: number): BodySound {
  const id = identity(seed);
  const rBreath = rng(seed, 'breathAcoustic');
  const rHeart = rng(seed, 'cardiacAcoustic');
  const want = { breath: 0.5, heart: 0.5 };
  let graph: Graph | null = null;
  /** what was last followed: the body, its t0, its step, and the step the colour last changed at */
  let last: { body: Body; t0: number; n: number; colour: number } | null = null;
  let texture = 0;
  let direction = 0;

  function build(): Graph {
    const { ctx, channels } = ensureAudio();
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
    const small = window.matchMedia?.('(max-width: 600px)').matches ?? false;
    // the fade in and out of the whole body; the breath and the heart each go to their own channel
    const out = gain(0);
    out.gain.setTargetAtTime(0.9, ctx.currentTime, EASE);
    const outHeart = gain(0);
    outHeart.gain.setTargetAtTime(0.9, ctx.currentTime, EASE);
    out.connect(channels.breath);
    outHeart.connect(channels.heart);

    // breath: the turbulence of the tract and of the outlet, always running, through mouth and nose
    const source = gain(1);
    const outlet = gain(0.4);
    const ts = id.tractScale;
    chain(loop(noise(13, 2)), filter('highpass', 100, 0.7), filter('lowpass', 2600, 0.4), source);
    chain(loop(noise(9.1, 2)), filter('highpass', 500, 0.7), filter('lowpass', 6000, 0.7), outlet, source);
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
    chain(mix, tilt, bright, amp, breath, out);

    // heart: each sound's modes and a little noise, through the body
    const heartBus = gain(1);
    const heart = gain(0);
    const heartNoiseIn = filter('lowpass', 240, 0.7);
    chain(heartBus, filter('lowpass', CHEST.lowpass * (small ? SMALL.lowpass : 1), 0.6), heart, outHeart);
    heartNoiseIn.connect(heartBus);
    breath.gain.setTargetAtTime(want.breath, ctx.currentTime, EASE);
    heart.gain.setTargetAtTime(want.heart, ctx.currentTime, EASE);
    return {
      ctx,
      out,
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
    (first ? S1 : S2).forEach(([f, tau, level], k) => {
      const dur = CHEST.attack + 6 * tau;
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.frequency.value = f * pitch;
      env.gain.value = 0;
      const a = level * (g.small ? (SMALL.modes[k] ?? 1) : 1) * strength * 0.42 * (first ? 1 : 0.8);
      env.gain.setValueCurveAtTime(envelope(dur, CHEST.attack, tau, a), t, dur);
      osc.connect(env);
      env.connect(g.heartBus);
      osc.onended = () => env.disconnect();
      osc.start(t);
      osc.stop(t + dur + 0.02);
    });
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
      const mag = Math.min(2.2, Math.abs(flow));
      const effort = body.effort;
      // the breath's grain: a slow wander of its loudness, stepped as the body is (a long gap needs no more than a second of it)
      for (let i = Math.min(steps, 100); i > 0; i--)
        texture += (-texture * DT) / 0.25 + Math.sqrt((2 * DT) / 0.25) * rBreath.normal();
      g.amp.linearRampToValueAtTime(0.5 * mag ** 0.83 * (0.45 + 0.9 * effort) * (1 + 0.16 * clamp(texture, -2, 2)), t);
      const since = n - last.colour;
      if (since < COLOUR_STEPS) return;
      last.colour = n;
      direction += (Math.tanh(flow * 3) - direction) * (1 - 0.88 ** (since / COLOUR_STEPS));
      g.tilt.linearRampToValueAtTime(direction > 0 ? 4 * direction : 3 * direction, t);
      g.bright.linearRampToValueAtTime((1500 + 3000 * Math.sqrt(mag) + 700 * direction) * (0.7 + 0.3 * effort), t);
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
