// The breath and the heart in the player: one simulated body (src/physio) that the practice's
// breaths guide, heard through the bells' own output and shown in the scene's signals. It runs
// beside the practice and is never reset by it: a bell, a text or a new scene leaves it be, and a
// new pattern is taken up from where the breath is.

import { type Eased, eased, toward } from '../ease.ts';
import { Body, type BodySound, type BreathPattern, type BreathVoice, bodySound } from '../physio/index.ts';

/** A heart as the practice places it (score/kinds.ts heartbeatOf): beats a minute, variability (ms), coherence (0..1). */
export interface Heart {
  rate: number;
  variability: number;
  coherence: number;
}
/** What the practice guides at a moment: the breath reached (null: none), its voice, the heart reached (null: none), and whether it is complete. */
export interface Guide {
  breath: BreathPattern | null;
  voice: BreathVoice;
  heart: Heart | null;
  complete: boolean;
}

import type { Signals } from './scene.ts';

/** What the person chose for this session only; never saved into the practice. */
interface Session {
  /** the guided breath, seen and heard (how loud is its channel's volume) */
  breath: boolean;
  /** a simulated heartbeat, heard (never shown) */
  heart: boolean;
}
/** Set from the player's volumes: a channel all the way down is off. */
export const session: Session = { breath: true, heart: true };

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
  /** seconds the body has lived; the body itself moves in whole steps, so what a frame leaves over is kept here */
  private time = 0;
  constructor(seed: number) {
    this.body = new Body(seed);
  }
  /** the practice is complete: the heart, like the breath, falls quiet */
  private complete = false;
  /** the practice's heart now; null before its first heart, and after No heartbeat */
  private hearted: Heart | null = null;
  private appliedHeart: Heart | null = null;
  /** What the practice has reached (see Guide). */
  guide({ breath: p, voice, heart, complete }: Guide): void {
    this.guided = p;
    this.complete = complete;
    this.hearted = heart;
    if (voice !== this.voice) {
      this.voice = voice;
      this.sound?.voice(voice);
    }
  }
  /**
   * One frame: `dt` seconds of the practice passed (0 while paused or preparing), `audioNow` the
   * audio clock (null: nothing is heard, as in the checks). Returns the scene's breath (the heart is only heard).
   */
  step(dt: number, audioNow: number | null, still: boolean): Pick<Signals, 'breath'> {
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
    const h = this.hearted;
    if (h !== this.appliedHeart && !(h && this.appliedHeart && sameHeart(h, this.appliedHeart))) {
      this.appliedHeart = h;
      // the one place the app's words meet the body's: rate is its meanRate, variability its rmssd
      this.body.set(
        h
          ? { meanRate: h.rate, rmssd: h.variability, coherence: h.coherence }
          : { meanRate: null, rmssd: null, coherence: null },
      );
    }
    ease(this.heart, h !== null && session.heart && !this.complete, 2);
    if (dt > 0) {
      this.time += Math.min(dt, 1);
      this.body.advanceTo(this.time);
    }
    const events = this.body.drain();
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
    };
  }
  /** Quiet the body's sound (it fades); the next step rebuilds it if anything is heard. */
  hush(): void {
    this.sound?.stop();
    this.sound = null;
  }
}

const sameHeart = (a: Heart, b: Heart): boolean =>
  a.rate === b.rate && a.variability === b.variability && a.coherence === b.coherence;
