// What the phone does beside a practice's sound: Vibration, Do Not Disturb and the lock screen's
// picture. Do Not Disturb's item in Home's ⋯, and what each `playing` says of them. The choice is the page's; the shell only does what it is told.

import { feelFor, feelNow, vibration } from '../bells/motor.ts';
import { fail, toast } from '../dom.ts';
import type { Patch } from '../engine/index.ts';
import { ICONS } from '../icons.ts';
import type { NowPlaying } from '../native.ts';
import { type Access, doNotDisturb, installSitNative, isAndroid, type Motor, motorKind } from '../native-sit.ts';
import type { Layout } from '../score/index.ts';
import * as K from '../score/index.ts';
import { circleAt, type Theme } from '../theme.ts';
import { lockScene } from './lock-scene.ts';
import { DEFAULT_SCENE, drawScene, QUIET } from './scene.ts';
import type { MenuItem } from './sheet.ts';
import { S } from './store.ts';

let motor: Motor = 'none';
let access: Access = 'unavailable';
/** Home's menu, drawn again when what the phone allows is found to have changed. */
let menu = (): void => {};
function found(a: Access): void {
  access = a;
  menu();
}
/** Do Not Disturb during practice: kept on this phone, not synced. */
const QUIET_KEY = 'bellsilence.quiet';
const quietChosen = (): boolean => localStorage.getItem(QUIET_KEY) === 'on';
const chooseQuiet = (on: boolean): void => localStorage.setItem(QUIET_KEY, on ? 'on' : 'off');
const motorTold: (() => void)[] = [];
/** Told once the phone has said what its motor can do. */
export const onMotor = (f: () => void): number => motorTold.push(f);
/** Whether this phone can let a bell be felt. */
export const canVibrate = (): boolean => motor !== 'none';
/** What its slider says of itself: a motor that is only on or off is turned up by a longer pulse. */
export const vibrationSaid = (): string =>
  motor === 'pulse'
    ? 'How long each bell is felt: this phone’s motor has one strength. Slide it; all the way left is off.'
    : 'How strongly you feel the bells. Slide it; all the way left is off.';
/** One strike through the motor as Vibration is set, so the person knows at once what it does. */
export const tryVibration = (): void => feelNow(K.patchOf(S, 'bell:earth'));

/** Ask the phone what it has; `redraw` when the menu's items are known. */
export function installSit(redraw: () => void): void {
  installSitNative();
  menu = redraw;
  motorKind()
    .then((m) => {
      motor = m;
      for (const f of motorTold) f();
    })
    .catch((err: unknown) => fail('ask about the phone’s vibration', err));
  const look = (): void => {
    doNotDisturb(false)
      .then(found)
      .catch((err: unknown) => fail('ask about Do Not Disturb', err));
  };
  look();
  // it may have been changed in the phone's settings
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') look();
  });
}

/** Ask to be allowed (Android says what it does first); chosen once allowed. */
function allowQuiet(redraw: () => void): void {
  doNotDisturb(true)
    .then((a) => {
      access = a;
      if (a === 'on') chooseQuiet(true);
      // 'ask': Not now, and nothing to say
      else if (a === 'off') toast('Do Not Disturb stays off, so calls can come through. It wasn’t allowed.');
      else if (a === 'unavailable') toast('This phone doesn’t let apps use Do Not Disturb, so calls can come through.');
      redraw();
    })
    .catch((err: unknown) => fail('turn on Do Not Disturb', err));
}

/** As a practice starts with it chosen: said when it is no longer allowed. */
function checkQuiet(): void {
  doNotDisturb(false)
    .then((a) => {
      found(a);
      if (a !== 'on')
        toast('Do Not Disturb isn’t allowed any more, so calls can come through.', {
          label: 'Allow',
          run: () => allowQuiet(() => {}),
        });
    })
    .catch((err: unknown) => fail('ask about Do Not Disturb', err));
}

export function sitItems(redraw: () => void): MenuItem[] {
  const items: MenuItem[] = [];
  if (access !== 'unavailable')
    items.push({
      label: 'Do Not Disturb during practice',
      title: 'Alarms still ring, and anyone you already let through',
      can: true,
      checked: quietChosen() && access === 'on',
      icon: ICONS.quiet,
      run: () => {
        if (quietChosen() && access === 'on') chooseQuiet(false);
        else if (access === 'on') chooseQuiet(true);
        else return allowQuiet(redraw);
        redraw();
      },
    });
  return items;
}

const SIDE = 512;
/** It, drawn once as a small JPEG (base64), in the theme the sit began in; null when it cannot be, said. */
function lockPicture(p: Played): string | null {
  try {
    const c = document.createElement('canvas');
    c.width = c.height = SIDE;
    const g = c.getContext('2d');
    if (!g) throw new Error('This browser has no 2D canvas');
    const circle = circleAt(p.theme, 0.2);
    const before = (K.resolve(S, DEFAULT_SCENE, 'choices') ?? [])[0];
    drawScene(g, lockScene(p.L, before), { ...QUIET, W: SIDE, H: SIDE, circle, moon: p.moon, seed: p.seed });
    return c.toDataURL('image/jpeg', 0.85).split(',')[1] ?? null;
  } catch (err) {
    fail('draw the lock screen picture', err);
    return null;
  }
}

/** A play, as far as this asks of it. */
interface Played {
  L: Layout;
  patches: Map<string, Patch>;
  theme: Theme;
  moon: number;
  seed: number;
  /** false: a preview, which hushes nothing */
  remember: boolean;
  /** its picture has gone to the shell */
  pictured?: boolean;
  /** a bell that cannot be felt was said for this play */
  unfelt?: boolean;
}

/** What `playing` says as a practice plays or plays on: the bells to be felt, `lead` seconds before the sound. */
export function sitOf(p: Played, lead: number): Partial<NowPlaying> {
  const strikes: NonNullable<NowPlaying['strikes']> = [];
  if (vibration()) {
    // once a bell for this list; one card a play for those that cannot be made
    const felt = new Map<string, ReturnType<typeof feelFor>>();
    for (const ev of p.L.events) {
      if (ev.kind !== 'bell') continue;
      const patch = p.patches.get(ev.id);
      if (patch && !felt.has(ev.id)) {
        const made = feelFor(patch, p.unfelt);
        if (!made) p.unfelt = true;
        felt.set(ev.id, made);
      }
      const f = felt.get(ev.id);
      if (f) strikes.push({ t: ev.t, ...f });
    }
  }
  const said: Partial<NowPlaying> = { lead, strikes, quiet: quietChosen() && p.remember };
  // the picture changes only with the practice: sent once
  if (isAndroid && !p.pictured) {
    p.pictured = true;
    said.picture = lockPicture(p);
  }
  // at every start: access may have been withdrawn during a pause
  if (said.quiet) checkQuiet();
  return said;
}
