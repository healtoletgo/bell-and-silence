// Volumes: the speaker, and behind it a slider for each thing a practice sounds and for how strongly its
// bells are felt. One part, on the practice page and in the player (DESIGN.md, "The player"). While nothing
// plays, a slider let go gives a short sample of what it sets.

import * as B from '../bells/index.ts';
import { setVibration, vibration } from '../bells/motor.ts';
import { closest, el, fail } from '../dom.ts';
import { deviceSilent, onDeviceVolume, readDeviceVolume } from '../native-sit.ts';
import { chooseOutput, onOutput, outputName, outputs, playThrough } from '../output.ts';
import { Body, bodySound } from '../physio/index.ts';
import { type Pill, pill } from '../pill.ts';
import type { Layout } from '../score/index.ts';
import * as K from '../score/index.ts';
import { volumeHint } from '../volume-hint.ts';
import { choices } from './breathing.ts';
import { type Choice, choice } from './choice.ts';
import { hereSaid } from './devices.ts';
import { canVibrate, onMotor, tryVibration, vibrationSaid } from './sit.ts';
import { S } from './store.ts';

/** What a practice sounds: the first of each thing that has a volume here, by its id, and whether it has sound files, which have none. */
export interface Sounds {
  bells: string | null;
  breath: string | null;
  heart: string | null;
  file: boolean;
}
export function soundsOf(events: Layout['events']): Sounds {
  const first = (kind: 'bell' | 'breath' | 'heart', counts: (id: string) => unknown): string | null =>
    events.find((e) => e.kind === kind && counts(e.id))?.id ?? null;
  return {
    bells: first('bell', () => true),
    breath: first('breath', (id) => K.breathOf(S, id)),
    heart: first('heart', (id) => K.heartOf(S, id)),
    file: events.some((e) => e.kind === 'sound'),
  };
}
const on = (c: B.Channel): boolean => B.volume(c) > B.VOLUME_MIN;
/** How loud the loudest of them is set, 0 to 1 (0: it sounds nothing, or all of it is off). */
const loudest = (s: Sounds): number =>
  Math.max(s.file ? 1 : 0, ...B.CHANNELS.filter((c) => s[c]).map((c) => 1 - B.volume(c) / B.VOLUME_MIN));
/** Whether all it sounds, of what is turned up, is felt instead: bells alone, and Vibration on. */
const allFelt = (s: Sounds): boolean =>
  !!s.bells && strength > 0 && canVibrate() && !s.file && !(s.breath && on('breath')) && !(s.heart && on('heart'));

/** Vibration, as it is kept: read once, as the speaker is drawn every frame. */
let strength = vibration();

// ---------- a sample ----------
/** How long a bell rings before it fades, and how long the breath and the heart are heard, seconds. */
const BELL_S = 1.5;
const BODY_S = 3;
/** Ends the sample now sounding; `fade`, seconds. */
let endSample: ((fade: number) => void) | null = null;
/** Quiet the sample, if one sounds or is on its way: something is about to play, or its place is left. */
export function hushSample(fade = 0.05): void {
  endSample?.(fade);
  endSample = null;
}
function bellSample(id: string): void {
  const patch = K.patchOf(S, id);
  let over = false;
  let timer = 0;
  let struck: ReturnType<typeof B.strikeAt> = null;
  const end = (fade: number): void => {
    over = true;
    clearTimeout(timer);
    // the sample alone: a bell struck by hand rings on
    if (struck) B.hush(fade, struck);
  };
  endSample = end;
  B.prepare(patch)
    .then(() => {
      if (over) return;
      struck = B.strikeAt(patch, B.now() + 0.02);
      if (!struck) throw new Error(`${patch.bell.name} was made ready, and then was not there to strike`);
      timer = window.setTimeout(() => {
        if (endSample === end) endSample = null;
        end(1.5);
      }, BELL_S * 1000);
    })
    .catch((err: unknown) => fail(['prepare the bell', patch.bell.name], err));
}
/** A few seconds of the body the practice guides, its breath or its heart alone. */
function bodySample(c: 'breath' | 'heart', id: string): void {
  B.ensureAudio();
  const body = new Body(1);
  const sound = bodySound(1);
  const heart = c === 'heart' ? K.heartOf(S, id) : null;
  if (heart) body.set({ meanRate: heart.rate, rmssd: heart.variability, coherence: heart.coherence });
  if (c === 'breath') {
    body.setPattern(K.breathOf(S, id));
    sound.voice(K.resolve(S, id, 'voice') ?? 'ocean');
  }
  // from where a breath is already heard, not from its still start
  const from = c === 'breath' ? 0.8 : 0;
  body.advanceTo(from);
  body.drain();
  const t0 = B.now() - from;
  const timer = window.setInterval(() => {
    const t = B.now() - t0;
    if (t - from >= BODY_S) return hushSample();
    sound.presence(c === 'breath' ? 1 : 0, c === 'heart' ? 1 : 0);
    body.advanceTo(t);
    sound.follow(body, body.drain(), t0);
  }, 40);
  endSample = () => {
    clearInterval(timer);
    sound.stop();
  };
}
/** What a volume set to this sounds like in the practice; off, nothing. */
function sample(c: B.Channel, s: Sounds): void {
  hushSample();
  const id = s[c];
  if (!id || !on(c)) return;
  try {
    if (c === 'bells') bellSample(id);
    else bodySample(c, id);
  } catch (err) {
    hushSample();
    fail('play a sample of this volume', err);
  }
}

// ---------- the speaker and its sliders ----------
const NAME: Record<B.Channel, string> = { bells: 'Bells', breath: 'Breathing', heart: 'Heartbeat' };
/** The breath and the heartbeat are on while their volume is: off, they are neither heard nor seen. */
function follow(c: B.Channel): void {
  if (c === 'breath') choices.breath = on(c);
  if (c === 'heart') choices.heart = on(c);
}
for (const c of B.CHANNELS) follow(c);

export interface Volumes {
  sign: HTMLButtonElement;
  panel: HTMLFieldSetElement;
  /** the swell beside the phone's own button, while the practice would be missed for its volume */
  hint: HTMLElement;
  /** draw it as things stand; true: the device's own volume is off, and this practice would be missed for it */
  draw(): boolean;
  /** as it opens on a practice: its sliders are those the practice has something for, at what is kept */
  open(): void;
  /** put the sliders away */
  close(): void;
}
/** Under the volumes, where the sound goes: a line of its own while there is anywhere to choose. */
function outputIn(panel: HTMLElement): void {
  let line: Choice | null = null;
  const draw = (): void => {
    line?.el.remove();
    line = null;
    const name = outputName();
    if (!name) return;
    const all = outputs();
    const title = 'Where the sound goes, on this device: its speaker, headphones, hearing aids';
    line = all.length
      ? choice({
          label: 'Output',
          title,
          change: (id) => {
            playThrough(id).catch((err: unknown) => {
              fail('send the sound there', err);
              draw();
            });
          },
        })
      : choice({ label: 'Output', title, tap: chooseOutput });
    const now = all.find((s) => s.name === name)?.id ?? '';
    line.set(
      all.length ? now : name,
      all.map((s) => [s.id, s.name] as const),
    );
    panel.append(line.el);
  };
  onOutput(draw);
  draw();
}
/** The speaker for `place`, which carries `sounding` while the sliders are up. They go by the speaker, a tap outside them, or Escape. */
export function volumesFor(o: {
  place: HTMLElement;
  /** the panel's id: each place has its own */
  id: string;
  /** what the practice here sounds; null: none is here */
  sounds(): Sounds | null;
  /** a practice plays: it is its own sample */
  plays(): boolean;
  /** Vibration was let go at another strength */
  felt?(): void;
}): Volumes {
  const panel = el('fieldset', 'psession');
  panel.id = o.id;
  panel.setAttribute('aria-label', 'Volumes');
  const off = el('p', 'pdevice');
  off.id = `${o.id}Device`;
  off.hidden = true;
  panel.append(off);

  const pills = new Map<B.Channel, Pill>();
  for (const c of B.CHANNELS) {
    const p = pill({
      label: NAME[c],
      range: [B.VOLUME_MIN, 0, 1],
      value: B.volume(c),
      // the fill says how loud; only off is a word
      text: (x) => (x <= B.VOLUME_MIN ? 'off' : ''),
      input: (x) => {
        B.setVolume(c, x);
        follow(c);
        draw();
      },
      change: () => {
        const s = o.sounds();
        if (s && !o.plays()) sample(c, s);
      },
    });
    p.el.title = `${NAME[c]} volume. Slide it; all the way left is off.`;
    pills.set(c, p);
    panel.append(p.el);
  }
  const felt = pill({
    label: 'Vibration',
    range: [0, 1, 0.01],
    value: strength,
    text: (x) => (x <= 0 ? 'off' : ''),
    input: (x) => {
      strength = x;
      setVibration(x);
      draw();
    },
    change: () => {
      if (o.plays()) o.felt?.();
      else tryVibration();
    },
  });
  panel.append(felt.el);
  outputIn(panel);

  const sign = el('button', 'iconbtn psound');
  sign.type = 'button';
  sign.title = 'Volumes';
  sign.setAttribute('aria-label', sign.title);
  sign.setAttribute('aria-controls', panel.id);
  const { hint, show: showHint } = volumeHint();
  let drawn = '';
  const draw = (): boolean => {
    const s = o.sounds();
    const x = s ? loudest(s) : 0;
    const unheard = x > 0 && deviceSilent();
    const missed = unheard && !(s && allFelt(s));
    const waves = x <= 0 || unheard ? 0 : x > 0.5 ? 2 : 1;
    // every frame in the player: written only as it changes
    const now = `${waves} ${unheard} ${missed}`;
    if (now === drawn) return missed;
    drawn = now;
    const d = waves
      ? ['M15.2 9.3a3.8 3.8 0 0 1 0 5.4', 'M17.8 6.9a7.2 7.2 0 0 1 0 10.2'].slice(0, waves)
      : ['M16 9.5l5 5M21 9.5l-5 5'];
    sign.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 9.8v4.4h3L11 18V6L6.5 9.8z" fill="currentColor"/>${d.map((w) => `<path d="${w}"/>`).join('')}</svg>`;
    sign.classList.toggle('unheard', missed);
    showHint(missed);
    off.textContent = unheard ? `This ${hereSaid()}’s volume is off. Turn it up with the volume buttons.` : '';
    off.hidden = !unheard;
    // beside its label, which stays one of those a report may name (failure.ts)
    if (unheard) sign.setAttribute('aria-describedby', off.id);
    else sign.removeAttribute('aria-describedby');
    return missed;
  };
  const show = (up: boolean): void => {
    panel.toggleAttribute('data-up', up);
    o.place.classList.toggle('sounding', up);
    sign.setAttribute('aria-expanded', String(up));
  };
  const isUp = (): boolean => panel.hasAttribute('data-up');
  sign.addEventListener('click', () => {
    show(!isUp());
    // by the keyboard, the first volume next
    if (isUp() && sign.matches(':focus-visible'))
      panel.querySelector<HTMLInputElement>('.pill:not([hidden]) input')?.focus();
  });
  o.place.addEventListener('pointerdown', (e) => {
    if (isUp() && !closest(e.target, '.psession .pill, .psession .choice, button')) show(false);
  });
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'Escape' || !isUp()) return;
      e.stopPropagation();
      show(false);
      sign.focus();
    },
    { capture: true },
  );
  // turned up or down here, or while the app was behind another
  onDeviceVolume(() => showHint(draw()));
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && o.sounds()) readDeviceVolume();
  });
  const open = (): void => {
    const s = o.sounds();
    for (const [c, p] of pills) {
      p.set(B.volume(c));
      // the bells' is always there: the one a practice with nothing to sound still shows
      p.el.hidden = c !== 'bells' && !s?.[c];
    }
    felt.set(strength);
    // only bells are felt
    felt.el.hidden = !canVibrate() || !s?.bells;
    felt.el.title = vibrationSaid();
    draw();
  };
  // the page can stand before the phone has said what its motor can do
  onMotor(open);
  show(false);
  draw();
  return { sign, panel, hint, draw, open, close: () => show(false) };
}
