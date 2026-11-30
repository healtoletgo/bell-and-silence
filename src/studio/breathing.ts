// The breath and the heart in the player: one simulated body (src/physio) that the practice's
// breaths guide, heard through the bells' own output and shown in the scene's signals. It runs
// beside the practice and is never reset by it: a bell, a text or a new scene leaves it be, and a
// new pattern is taken up from where the breath is.

import { type Eased, eased, toward } from '../ease.ts';
import { Body, type BodySound, type BreathPattern, type BreathVoice, bodySound } from '../physio/index.ts';
import type { Signals } from './scene.ts';

/** What the person chose for this session only; never saved into the practice. */
export interface Session {
  /** the guided breath, seen and heard (how loud is its channel's volume) */
  breath: boolean;
  /** a simulated heartbeat, seen and heard */
  heart: boolean;
}
/** Set from the player's volumes: a channel all the way down is off. */
export const session: Session = { breath: true, heart: false };

/** How long a beat stays in the signals: scenes fade each one over less than this. */
const BEAT_MS = 2500;

export class Breathing {
  private body: Body;
  private sound: BodySound | null = null;
  /** the practice's pattern now; null before its first breath, and after No breathing */
  private guided: BreathPattern | null = null;
  /** how the breath is heard (the breath object's voice) */
  private voice: BreathVoice = 'ocean';
  private applied: BreathPattern | null = null;
  /** how present each is, easing in and out (about a breath for the breath) */
  private shown: Eased = eased(0);
  private heard: Eased = eased(0);
  private heart: Eased = eased(0);
  private beats: number[] = [];
  /** seconds the body has lived; the body itself moves in whole steps, so what a frame leaves over is kept here */
  private time = 0;
  constructor(seed: number) {
    this.body = new Body(seed);
  }
  /** The breath the practice has reached: its pattern (null for no breathing) and its voice. */
  guide(p: BreathPattern | null, voice: BreathVoice = 'ocean'): void {
    this.guided = p;
    if (voice !== this.voice) {
      this.voice = voice;
      this.sound?.voice(voice);
    }
  }
  /**
   * One frame: `dt` seconds of the practice passed (0 while paused or preparing), `audioNow` the
   * audio clock (null: nothing is heard, as in the checks), `nowMs` the frame's. Returns the scene's breath and heart.
   */
  step(dt: number, audioNow: number | null, nowMs: number, still: boolean): Pick<Signals, 'breath' | 'heart'> {
    const p = this.guided;
    const same = (a: BreathPattern | null, b: BreathPattern | null): boolean =>
      a === b ||
      (a !== null &&
        b !== null &&
        a.inhale === b.inhale &&
        a.holdIn === b.holdIn &&
        a.exhale === b.exhale &&
        a.holdOut === b.holdOut);
    if (!same(p, this.applied)) {
      this.applied = p;
      // with no pattern the body breathes on its own; it is then neither shown nor heard
      this.body.setPattern(p);
    }
    const cycle = p ? p.inhale + p.holdIn + p.exhale + p.holdOut : 8;
    const ease = (e: Eased, on: boolean, seconds: number): number =>
      toward(e, on ? 1 : 0, dt || 1 / 60, still ? Math.min(seconds, 1) : seconds);
    ease(this.shown, p !== null && session.breath, cycle);
    ease(this.heard, p !== null && session.breath, cycle);
    ease(this.heart, session.heart, 2);
    if (dt > 0) {
      this.time += Math.min(dt, 1);
      this.body.advanceTo(this.time);
    }
    const events = this.body.drain();
    for (const ev of events) if (ev.type === 'heartS1') this.beats.push(nowMs + (ev.t - this.time) * 1000);
    this.beats = this.beats.filter((t) => nowMs - t < BEAT_MS);
    // the sound is there only while something is heard and the body moves: silent, its graph is let go
    if (audioNow === null || (this.heard.value <= 0.001 && this.heart.value <= 0.001)) this.hush();
    else if (dt > 0) {
      if (!this.sound) {
        this.sound = bodySound(1);
        this.sound.voice(this.voice);
      }
      this.sound.presence(this.heard.value, this.heart.value);
      this.sound.follow(this.body, events, audioNow - this.time);
    }
    const f = this.body.frame();
    const shown = this.shown.value;
    return {
      breath: { expansion: f.breath.expansion * shown, holding: f.breath.holding, presence: shown },
      heart: { pulse: f.heart.pulse * this.heart.value, beats: this.heart.value > 0.05 ? this.beats : [] },
    };
  }
  /** Quiet the body's sound (it fades); the next step rebuilds it if anything is heard. */
  hush(): void {
    this.sound?.stop();
    this.sound = null;
  }
}
