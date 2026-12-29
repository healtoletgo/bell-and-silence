// The body's sound: breath and heart, into the bells' master on the bells' audio clock. The breath
// is heard in one of two voices, both silent between breaths and swelling softly with the air: the
// ocean (no person, the sea heard in a shell: dark noise that swells and brightens breathing in and
// settles breathing out) or a person (a breath without the nose's or mouth's resonances, dulled and
// set back in a soft room). The heart is a few damped modes for each heart sound, heard through the chest.
import { ensureAudio, smallSpeaker } from '../bells/audio.ts';
import { roomImpulse } from '../engine/index.ts';
import { clamp, rng } from '../engine/math.ts';
import { type Body, DT, identity, type PhysioEvent } from './engine.ts';

/** How the breath is heard. */
export type BreathVoice = 'ocean' | 'person';

export interface BodySound {
  /** schedule from the body's state; t0 = audio-clock time of body time 0 */
  follow(body: Body, events: readonly PhysioEvent[], t0: number): void;
  /** 0..1 each, eased (never jumps) */
  presence(breath: number, heart: number): void;
  /** the breath's voice; a change crossfades over `CROSSFADE` s */
  voice(v: BreathVoice): void;
  stop(): void;
}

/** Seconds a level takes to ease (presence, and the fade when it stops). */
const EASE = 0.12;
/** Seconds one voice takes to give way to the other. */
const CROSSFADE = 2;
/** Ramps end at least this far ahead of the audio clock, so a body that is only at the present still moves smoothly. */
const AHEAD = 0.03;
/** A heart sound later than this is not played: after a stall, the beats missed do not all arrive at once. */
const STALE = 0.5;
/** Steps between changes to the breath's colour (its loudness changes at every call). */
const COLOUR_STEPS = 4;
/**
 * How the breath's loudness follows the air. `full` is the flow heard at the reference loudness and
 * `top` the most that counts; `grain` is the time (s) of the turbulence's slow wander. Loudness is a
 * power of the flow, so it rises from nothing like a raised cosine and is silent (below -60 dB) at
 * the turns and holds, where no air moves; there is no floor between breaths.
 */
const AIR = { full: 2, top: 2.6, grain: 0.12 };
/**
 * Each voice: its `level`, the power `law` of the flow it follows, the inhale's loudness against the
 * exhale's, the depth of the grain's wander, and how much of it is heard through the room.
 */
const VOICES: Readonly<
  Record<BreathVoice, { level: number; law: number; inhale: number; grain: number; dry: number; wet: number }>
> = {
  ocean: { level: 0.85, law: 1.6, inhale: 1.1, grain: 0.06, dry: 0.85, wet: 0.25 },
  person: { level: 0.55, law: 2, inhale: 1.15, grain: 0.18, dry: 0.8, wet: 0.28 },
};
/** The ocean's low-pass (Hz) from an empty chest to a full one, and its stereo width (side against middle). */
const SEA = { dark: 400, bright: 1500, width: 0.35 };
/** A person's breath, set back: broad low bands of the mouth (Hz, Q, dB), the 1-2 kHz cut (Hz, Q, dB), the low-pass (Hz). */
const ORAL: readonly (readonly [number, number, number])[] = [
  [550, 0.8, 1.5],
  [900, 0.8, 1],
  [2250, 0.8, 1],
];
const PERSON = { cut: [1450, 0.9, -4.5] as const, lowpass: 3000 };
/** The room both voices are heard in: the hall's impulse made to die in `t60` s, after `pre` s. */
const ROOM = { from: 'hall' as const, hallT60: 2.6, t60: 1.2, pre: 0.03 };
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
/** Small speakers cannot sound the heart's own pitch: raise it, lean on the modes above `lean` (Hz), and sound it louder (`level`: as loud as leaves room for the bells at full). */
const SMALL = { pitch: 2.3, lowpass: 2.6, lean: 70, level: 1.5 };

interface Graph {
  ctx: BaseAudioContext;
  /** the breath's fade, into its channel */
  out: GainNode;
  /** the heart's fade, into its channel */
  outHeart: GainNode;
  loops: AudioBufferSourceNode[];
  /** each voice's loudness, from the airflow */
  amp: Record<BreathVoice, AudioParam>;
  /** each voice's share, crossfading */
  share: Record<BreathVoice, AudioParam>;
  /** the ocean's brightness: its two low-passes */
  sea: readonly AudioParam[];
  /** a person's breath, brighter in than out */
  tilt: AudioParam;
  breath: AudioParam;
  heart: AudioParam;
  heartBus: GainNode;
  heartNoise: AudioBuffer;
  heartNoiseIn: AudioNode;
  small: boolean;
}

const roomCache = new Map<number, [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>]>();
/** The breath's room at a sample rate: the hall's impulse, dying faster, in unit energy. */
function room(rate: number): [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>] {
  const hit = roomCache.get(rate);
  if (hit) return hit;
  const hall = roomImpulse(ROOM.from, rate);
  const n = Math.round(ROOM.t60 * 1.2 * rate);
  const k = Math.log(1000) * (1 / ROOM.t60 - 1 / ROOM.hallT60);
  const ir: [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>] = [new Float32Array(n), new Float32Array(n)];
  ir.forEach((ch, c) => {
    const h = hall?.[c];
    let e = 0;
    for (let i = 0; i < n; i++) {
      const v = (h?.[i] ?? 0) * Math.exp((-k * i) / rate);
      ch[i] = v;
      e += v * v;
    }
    const g = e > 0 ? 1 / Math.sqrt(e) : 0;
    for (let i = 0; i < n; i++) ch[i] = (ch[i] ?? 0) * g;
  });
  roomCache.set(rate, ir);
  return ir;
}

function defaultOut(): BodyOut {
  const { ctx, channels } = ensureAudio();
  return { ctx, breath: channels.breath, heart: channels.heart, small: smallSpeaker() };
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
interface BodyOut {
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
  const want: { breath: number; heart: number; voice: BreathVoice } = { breath: 0.5, heart: 0.5, voice: 'ocean' };
  let graph: Graph | null = null;
  /** what was last followed: the body, its t0, its step, and the step the colour last changed at */
  let last: { body: Body; t0: number; n: number; colour: number } | null = null;
  let texture = 0;
  /** the recent breaths' fullest expansion */
  let fullest = 0;
  let direction = 0;

  function build(): Graph {
    const o: BodyOut = out ?? defaultOut();
    const { ctx } = o;
    const rate = ctx.sampleRate;
    /**
     * Stereo noise, `width` of side against middle, white or pink; its end is crossfaded into its
     * start so it loops with no seam.
     */
    const noise = (seconds: number, width: number, pink: boolean): AudioBuffer => {
      const n = Math.floor(seconds * rate);
      const f = Math.floor(0.5 * rate);
      const make = (): Float32Array => {
        const d = new Float32Array(n + f);
        let b0 = 0;
        let b1 = 0;
        let b2 = 0;
        for (let i = 0; i < d.length; i++) {
          const w = rBreath.signed();
          if (!pink) {
            d[i] = w;
            continue;
          }
          b0 = 0.99765 * b0 + w * 0.099;
          b1 = 0.963 * b1 + w * 0.2965;
          b2 = 0.57 * b2 + w * 1.0526;
          d[i] = 0.25 * (b0 + b1 + b2 + w * 0.1848);
        }
        for (let i = 0; i < f; i++) {
          const u = (Math.PI / 2) * (i / f);
          d[i] = (d[i] ?? 0) * Math.sin(u) + (d[n + i] ?? 0) * Math.cos(u);
        }
        return d;
      };
      const mid = make();
      const side = make();
      const b = ctx.createBuffer(2, n, rate);
      // left is mid plus side, right mid minus side
      for (const [c, sign] of [width, -width].entries()) {
        const d = b.getChannelData(c);
        for (let i = 0; i < n; i++) d[i] = ((mid[i] ?? 0) + sign * (side[i] ?? 0)) / Math.sqrt(1 + width * width);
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
    outHeart.gain.setTargetAtTime(0.9 * (small ? SMALL.level : 1), ctx.currentTime, EASE);
    fade.connect(o.breath);
    outHeart.connect(o.heart);

    // breath: each voice, as loud as the air moves, into the breath's level dry and through the room
    const breath = gain(0);
    breath.connect(fade);
    const ir = room(rate);
    const irBuffer = ctx.createBuffer(2, ir[0].length, rate);
    irBuffer.copyToChannel(ir[0], 0);
    irBuffer.copyToChannel(ir[1], 1);
    const convolver = ctx.createConvolver();
    convolver.normalize = false;
    convolver.buffer = irBuffer;
    const pre = ctx.createDelay(0.1);
    pre.delayTime.value = ROOM.pre;
    chain(pre, convolver, breath);
    const voice = (v: BreathVoice, ...filters: AudioNode[]): { amp: AudioParam; share: AudioParam } => {
      const amp = gain(0);
      const share = gain(v === want.voice ? 1 : 0);
      chain(...filters, amp, share);
      chain(share, gain(VOICES[v].dry), breath);
      chain(share, gain(VOICES[v].wet), pre);
      return { amp: amp.gain, share: share.gain };
    };
    // the ocean: pink noise, a little wide, darkened by two low-passes that open as the chest fills
    const seaLow = [filter('lowpass', SEA.dark, 0.6), filter('lowpass', SEA.dark, 0.5)];
    const ocean = voice('ocean', loop(noise(11, SEA.width, true)), filter('highpass', 60, 0.6), ...seaLow);
    // a person: white noise through broad low bands of the mouth, the presence cut, dull above 3 kHz
    const ts = id.tractScale;
    const tilt = filter('highshelf', 2000, undefined, 0);
    const person = voice(
      'person',
      loop(noise(7.3, SEA.width, false)),
      filter('highpass', 150, 0.6),
      ...ORAL.map(([f, q, db]) => filter('peaking', f * ts, q, db)),
      filter('peaking', PERSON.cut[0], PERSON.cut[1], PERSON.cut[2]),
      filter('lowpass', PERSON.lowpass, 0.6),
      filter('lowpass', PERSON.lowpass, 0.6),
      tilt,
    );

    // heart: each sound's modes and a little noise, through the body
    const heartBus = gain(1);
    const heart = gain(0);
    const heartNoiseIn = filter('lowpass', CHEST.noiseTop, 0.7);
    chain(heartBus, filter('lowpass', CHEST.lowpass * (small ? SMALL.lowpass : 1), 0.6), heart, outHeart);
    heartNoiseIn.connect(heartBus);
    breath.gain.setTargetAtTime(want.breath, ctx.currentTime, EASE);
    heart.gain.setTargetAtTime(want.heart, ctx.currentTime, EASE);
    const heartNoise = ctx.createBuffer(1, Math.floor(2 * rate), rate);
    const hn = heartNoise.getChannelData(0);
    for (let i = 0; i < hn.length; i++) hn[i] = rBreath.signed();
    return {
      ctx,
      out: fade,
      outHeart,
      loops,
      amp: { ocean: ocean.amp, person: person.amp },
      share: { ocean: ocean.share, person: person.share },
      sea: seaLow.map((f) => f.frequency),
      tilt: tilt.gain,
      breath: breath.gain,
      heart: heart.gain,
      heartBus,
      heartNoise,
      heartNoiseIn,
      small,
    };
  }

  /** Drop what was scheduled for another body or another time, holding each value where it is. */
  function unschedule(g: Graph): void {
    const now = g.ctx.currentTime;
    for (const p of [g.amp.ocean, g.amp.person, g.tilt, ...g.sea]) {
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
      const frame = body.frame().breath;
      const flow = frame.airflow;
      const mag = Math.min(AIR.top, Math.abs(flow));
      const effort = body.effort;
      // the breath's grain: a slow wander of its loudness, stepped as the body is (a long gap needs no more than a second of it)
      for (let i = Math.min(steps, 100); i > 0; i--)
        texture += (-texture * DT) / AIR.grain + Math.sqrt((2 * DT) / AIR.grain) * rBreath.normal();
      for (const v of ['ocean', 'person'] as const) {
        const c = VOICES[v];
        const loud = (mag / AIR.full) ** c.law * (flow > 0 ? c.inhale : 1);
        g.amp[v].linearRampToValueAtTime(
          c.level * (0.6 + 0.6 * effort) * loud * (1 + c.grain * clamp(texture, -2, 2)),
          t,
        );
      }
      const since = n - last.colour;
      if (since < COLOUR_STEPS) return;
      last.colour = n;
      // the sea brightens as the chest fills and darkens as it empties
      fullest = Math.max(frame.expansion, fullest * Math.exp((-since * DT) / 20), 0.05);
      const fill = clamp(frame.expansion / fullest, 0, 1);
      for (const p of g.sea) p.linearRampToValueAtTime(SEA.dark * (SEA.bright / SEA.dark) ** fill, t);
      direction += (Math.tanh(flow * 3) - direction) * (1 - 0.88 ** (since / COLOUR_STEPS));
      g.tilt.linearRampToValueAtTime(direction > 0 ? 1.5 * direction : 2.5 * direction, t);
    },
    presence(breath, heart) {
      want.breath = clamp(breath, 0, 1);
      want.heart = clamp(heart, 0, 1);
      if (!graph) return;
      const now = graph.ctx.currentTime;
      graph.breath.setTargetAtTime(want.breath, now, EASE);
      graph.heart.setTargetAtTime(want.heart, now, EASE);
    },
    voice(v) {
      want.voice = v;
      if (!graph) return;
      const now = graph.ctx.currentTime;
      for (const w of ['ocean', 'person'] as const) {
        const p = graph.share[w];
        p.cancelScheduledValues(now);
        p.setValueAtTime(p.value, now);
        p.linearRampToValueAtTime(w === v ? 1 : 0, now + CROSSFADE);
      }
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
