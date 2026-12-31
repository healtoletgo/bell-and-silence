// What the phone does beside a practice's sound: Vibration. Its item in Home's ⋯, and what each
// `playing` says of it. The choice is the page's; the shell only does what it is told.

import { feelFor, feelNow, setVibration, vibrationOn } from '../bells/motor.ts';
import { fail } from '../dom.ts';
import type { Patch } from '../engine/index.ts';
import { ICONS } from '../icons.ts';
import type { NowPlaying } from '../native.ts';
import { installSitNative, type Motor, motorKind } from '../native-sit.ts';
import type { Layout } from '../score/index.ts';
import * as K from '../score/index.ts';
import type { MenuItem } from './sheet.ts';
import { S } from './store.ts';

let motor: Motor = 'none';
/** Struck through the motor when Vibration is turned on, so the person knows at once what it does. */
const TRY = 'bell:earth';

/** Ask the phone what it has; `redraw` when the menu's items are known. */
export function installSit(redraw: () => void): void {
  installSitNative();
  motorKind()
    .then((m) => {
      motor = m;
      redraw();
    })
    .catch((err: unknown) => fail("ask about the phone's vibration", err));
}

export function sitItems(redraw: () => void): MenuItem[] {
  const items: MenuItem[] = [];
  if (motor !== 'none')
    items.push({
      label: 'Vibration',
      title: 'Feel each bell through the phone',
      can: true,
      checked: vibrationOn(),
      icon: ICONS.bell,
      run: () => {
        setVibration(!vibrationOn());
        feelNow(K.patchOf(S, TRY));
        redraw();
      },
    });
  return items;
}

/** What `playing` says as a practice plays or plays on: the bells to be felt, `lead` seconds before the sound. */
export function sitOf(p: { L: Layout; patches: Map<string, Patch> }, lead: number): Partial<NowPlaying> {
  const strikes: NonNullable<NowPlaying['strikes']> = [];
  if (vibrationOn())
    for (const ev of p.L.events) {
      if (ev.kind !== 'bell') continue;
      const patch = p.patches.get(ev.id);
      const f = patch ? feelFor(patch) : null;
      if (f) strikes.push({ t: ev.t, ...f });
    }
  return { lead, strikes };
}
