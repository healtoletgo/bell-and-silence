// The audio context, the master gain and the level meter. On iOS every browser is WebKit, where
// Web Audio is silenced by the ring/silent switch and a context starts suspended until a touch.
import { fail } from '../dom.ts';
import { type Eased, eased, toward } from '../ease.ts';
import { DEFAULT_SHAPING, dbToLin, linToDb, type Patch, type RoomName, roomImpulse } from '../engine/index.ts';
import { clamp01 } from '../engine/math.ts';

/** What is heard, each with its own volume into the master: the bells, the breath, the heartbeat. */
export const CHANNELS = ['bells', 'breath', 'heart'] as const;
export type Channel = (typeof CHANNELS)[number];
interface Audio {
  ctx: AudioContext;
  master: GainNode;
  /** each channel's volume, into the master */
  channels: Record<Channel, GainNode>;
  analyser: AnalyserNode;
}
let audio: Audio | null = null;
/** A channel's volume in dB; at VOLUME_MIN it is silent. Kept between visits. */
export const VOLUME_MIN = -40;
const VOLUMES_KEY = 'bellsilence.volumes';
/** The kept volumes' shape: version 2 drops the heartbeat kept before hearts were placed (it was kept off). */
const VOLUMES_VERSION = 2;
/** A phone's speaker, by its screen: it hardly sounds the heart's low notes. */
export const smallSpeaker = (): boolean => globalThis.matchMedia?.('(max-width: 600px)').matches ?? false;
// the heartbeat is heard only where a practice places a heart, so it starts on, quieter than the breath
// (a phone's speaker takes much of it away, so there it starts higher)
const volumes: Record<Channel, number> = {
  bells: 0,
  breath: -6,
  heart: smallSpeaker() ? -4 : -12,
  ...readVolumes(),
};
function readVolumes(): Partial<Record<Channel, number>> {
  try {
    const v = JSON.parse(globalThis.localStorage?.getItem(VOLUMES_KEY) ?? '{}') as Record<string, unknown>;
    const out: Partial<Record<Channel, number>> = {};
    const old = v['version'] !== VOLUMES_VERSION;
    for (const c of CHANNELS) {
      if (old && c === 'heart') continue;
      const db = v[c];
      if (typeof db === 'number' && Number.isFinite(db)) out[c] = Math.min(0, Math.max(VOLUME_MIN, db));
    }
    return out;
  } catch (err) {
    fail('read your kept volumes', err);
    return {};
  }
}
const volumeGain = (db: number): number => (db <= VOLUME_MIN ? 0 : dbToLin(db));

interface NavigatorWithSession {
  audioSession?: { type: string };
}
declare global {
  interface Window {
    webkitAudioContext?: typeof AudioContext;
  }
}

/** The audio, made (and resumed) on first use; call it from a gesture. */
export function ensureAudio(): Audio {
  const session = (navigator as NavigatorWithSession).audioSession;
  if (session && session.type !== 'playback') {
    try {
      session.type = 'playback';
    } catch {
      // quiet: a probe; an older WebKit has no audio session to set, and the silent <audio> below does its job
    }
  }
  if (!audio) {
    const AC = window.AudioContext ?? window.webkitAudioContext;
    if (!AC) throw new Error('This browser has no Web Audio');
    const ctx = new AC({ latencyHint: 'interactive' });
    if (sink)
      (ctx as SinkContext).setSinkId(sink).catch((err: unknown) => fail('send the sound to the output you chose', err));
    const blip = ctx.createBufferSource();
    blip.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
    blip.connect(ctx.destination);
    blip.start(0);
    const master = ctx.createGain();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    master.connect(analyser);
    analyser.connect(ctx.destination);
    const channel = (c: Channel): GainNode => {
      const g = ctx.createGain();
      g.gain.value = volumeGain(volumes[c]);
      g.connect(master);
      return g;
    };
    audio = {
      ctx,
      master,
      channels: { bells: channel('bells'), breath: channel('breath'), heart: channel('heart') },
      analyser,
    };
    // a call, Siri or another app can interrupt the context: take it back as soon as it is allowed
    ctx.onstatechange = () => {
      // a context let go (restartAudio) is not taken back
      if (audio?.ctx === ctx && ctx.state !== 'running' && document.visibilityState === 'visible') resume(ctx);
    };
  }
  if (audio.ctx.state !== 'running') resume(audio.ctx);
  return audio;
}
/** Take the sound back. Before a touch it waits for one; it fails only when the sound is gone for good. */
function resume(ctx: AudioContext): void {
  ctx.resume().catch((err: unknown) => fail('start the sound', err));
}
/** Whether the sound can be sent to an output of the app's choosing. */
export const sinkable = (): boolean => typeof AudioContext !== 'undefined' && 'setSinkId' in AudioContext.prototype;
type SinkContext = AudioContext & { setSinkId(id: string): Promise<void> };
/** the output chosen (output.ts); empty: the system's. Every context made is sent to it. */
let sink = '';
/** Send the sound to an output, by its id; empty: the system's own. */
export async function setSink(id: string): Promise<void> {
  if (audio) await (audio.ctx as SinkContext).setSinkId(id);
  sink = id;
}
/** Whether the sound runs: its clock moves only then. iOS can leave it suspended or interrupted (another app's audio, a call) with no error, its resume never answering. */
export const sounding = (): boolean => audio?.ctx.state === 'running';
/** The sound's state, as the browser names it ('interrupted' on iOS), or null before it is made. */
export const soundState = (): string | null => audio?.ctx.state ?? null;
/**
 * The sound made again, from a gesture: a context the browser keeps from running is let go and a
 * new one takes its place (buffers carry over; volumes are kept). What was playing must be put on
 * the new clock again by whoever played it.
 */
export function restartAudio(): void {
  const old = audio;
  audio = null;
  if (old) old.ctx.onstatechange = null;
  // quiet: letting go of a context the browser holds stuck; its close may never answer either
  old?.ctx.close().catch(() => {});
  ensureAudio();
  holdPlaybackSession();
}
/** The audio if it has started; null before the first gesture. */
export const started = (): Audio | null => audio;
export const now = (): number => audio?.ctx.currentTime ?? 0;
export const sampleRate = (): number => audio?.ctx.sampleRate ?? 48000;

/** A channel's volume, dB (VOLUME_MIN is silent). */
export const volume = (c: Channel): number => volumes[c];
/** Set a channel's volume (dB); kept for the next visit. */
export function setVolume(c: Channel, db: number): void {
  volumes[c] = Math.min(0, Math.max(VOLUME_MIN, db));
  try {
    localStorage.setItem(VOLUMES_KEY, JSON.stringify({ ...volumes, version: VOLUMES_VERSION }));
  } catch (err) {
    fail('keep the volume for your next visit', err);
  }
  if (audio) audio.channels[c].gain.setTargetAtTime(volumeGain(volumes[c]), audio.ctx.currentTime, 0.05);
}

const levelBuf = new Float32Array(1024);
/** The output's RMS level now. */
export function level(): number {
  if (!audio) return 0;
  audio.analyser.getFloatTimeDomainData(levelBuf);
  let e = 0;
  for (const x of levelBuf) e += x * x;
  return Math.sqrt(e / levelBuf.length);
}

/** The output level as a glow: how far the sound has decayed from its loudest, eased. */
export interface Meter {
  /** the loudest level since the last strike (set it back to 1e-9 on a strike) */
  peak: number;
  glow: Eased;
}
export const meter = (): Meter => ({ peak: 1e-9, glow: eased(0) });
/** Seconds the glow takes to settle on a new level. */
const METER_S = 0.3;
/** Read the level and move the glow toward it over `dt` seconds: 0..1, 1 at the peak, 0 at 60 dB under it. */
export function meterStep(m: Meter, dt: number): number {
  const lvl = level();
  m.peak = Math.max(m.peak, lvl);
  const target = lvl > 1e-7 ? clamp01((linToDb(lvl / m.peak) + 60) / 60) : 0;
  return toward(m.glow, target, dt, METER_S);
}

const irCache = new Map<string, AudioBuffer>();
export function roomBuffer(ctx: BaseAudioContext, name: RoomName): AudioBuffer | null {
  const key = `${name}@${ctx.sampleRate}`;
  const hit = irCache.get(key);
  if (hit) return hit;
  const ir = roomImpulse(name, ctx.sampleRate);
  if (!ir) return null;
  const b = ctx.createBuffer(2, ir[0].length, ctx.sampleRate);
  b.copyToChannel(ir[0], 0);
  b.copyToChannel(ir[1], 1);
  irCache.set(key, b);
  return b;
}

// The silent switch mutes Web Audio ("ambient") but not media elements ("playback"). A silent
// <audio> looping from the first touch moves the whole page to the playback session, so bells
// sound with the switch on silent. It pauses while the page is hidden, unless something plays.
let keepAlive: HTMLAudioElement | null = null;
function silentWav(): string {
  const rate = 8000;
  const n = rate / 2;
  const b = new ArrayBuffer(44 + n * 2);
  const v = new DataView(b);
  const w = (o: number, s: string): void => {
    for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i));
  };
  w(0, 'RIFF');
  v.setUint32(4, 36 + n * 2, true);
  w(8, 'WAVEfmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  w(36, 'data');
  v.setUint32(40, n * 2, true);
  return URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
}
function holdPlaybackSession(): void {
  if (!keepAlive) {
    keepAlive = document.createElement('audio');
    keepAlive.src = silentWav();
    keepAlive.loop = true;
    keepAlive.preload = 'auto';
    keepAlive.setAttribute('playsinline', '');
    keepAlive.setAttribute('x-webkit-airplay', 'deny');
    keepAlive.hidden = true;
    document.body.appendChild(keepAlive);
  }
  // quiet: refused before a touch the browser counts, it is tried again on the next one
  if (keepAlive.paused && document.visibilityState === 'visible') keepAlive.play().catch(() => {});
}

/** Unlock audio on the first touch, and keep the session while `busy()` says something plays. */
export function installUnlock(busy: () => boolean): void {
  const unlock = (): void => {
    ensureAudio();
    holdPlaybackSession();
  };
  for (const t of ['pointerdown', 'touchend', 'click', 'keydown'])
    window.addEventListener(t, unlock, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      if (keepAlive && !busy()) keepAlive.pause();
      return;
    }
    // back in view: resume what an interruption suspended
    if (audio && audio.ctx.state !== 'running') resume(audio.ctx);
    // quiet: refused before a touch the browser counts, it is tried again on the next one
    if (keepAlive?.paused && audio) keepAlive.play().catch(() => {});
  });
}

// ---------- the room, rendered offline (export) ----------
export type Channels = Float32Array<ArrayBuffer>[];
export const peakOf = (chans: Channels): number => {
  let peak = 0;
  for (const c of chans) for (const v of c) peak = Math.max(peak, Math.abs(v));
  return peak;
};
/** A render with its room added, the room's tail trimmed below -90 dB of the peak. */
export async function withRoom(chans: Channels, length: number, p: Patch, rate: number): Promise<Channels> {
  const room = p.shaping.room ?? 'dry';
  const ir = roomImpulse(room, rate);
  if (!ir) return chans;
  const len = length + ir[0].length;
  const oc = new OfflineAudioContext(2, len, rate);
  const src = oc.createBufferSource();
  const buf = oc.createBuffer(chans.length, length, rate);
  chans.forEach((c, i) => {
    buf.copyToChannel(c, i);
  });
  src.buffer = buf;
  const conv = oc.createConvolver();
  conv.normalize = false;
  const irb = oc.createBuffer(2, ir[0].length, rate);
  irb.copyToChannel(ir[0], 0);
  irb.copyToChannel(ir[1], 1);
  conv.buffer = irb;
  const wet = oc.createGain();
  wet.gain.value = p.shaping.roomAmount ?? DEFAULT_SHAPING.roomAmount;
  src.connect(oc.destination);
  src.connect(conv);
  conv.connect(wet);
  wet.connect(oc.destination);
  src.start();
  const out = await oc.startRendering();
  let res: Channels = [out.getChannelData(0), out.getChannelData(1)];
  // trim the room tail once it is below -90 dB of the peak
  const floor = peakOf(res) * 10 ** -4.5;
  const [l, r] = [out.getChannelData(0), out.getChannelData(1)];
  let end = len;
  while (end > length && Math.abs(l[end - 1] ?? 0) < floor && Math.abs(r[end - 1] ?? 0) < floor) end--;
  res = res.map((c) => c.slice(0, end));
  const fl = Math.min(end, Math.round(0.05 * rate));
  for (const c of res)
    for (let i = 0; i < fl; i++) c[end - fl + i] = (c[end - fl + i] ?? 0) * (0.5 + 0.5 * Math.cos((Math.PI * i) / fl));
  return res;
}
