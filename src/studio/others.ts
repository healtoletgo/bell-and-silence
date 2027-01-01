// Other apps' sessions, read afresh from the phone's health store and held only while the app runs
// (DESIGN.md, "Health"): when Time opens or comes back to the front, the whole list is read again and
// takes the last one's place. Nothing here keeps, syncs or exports one.

import { fail, noteError } from '../dom.ts';
import { Said } from '../errors.ts';
import { type Health, healthName, healthState, mindfulOthers } from '../native-health.ts';
import { type OtherSession, othersOf } from '../time/other.ts';

let held: OtherSession[] = [];
/** As last read; none until then. */
export const others = (): readonly OtherSession[] => held;
/** Whether they have been read: until then, none is not a claim. */
let read_ = false;
export const othersRead = (): boolean => read_;
/** Whether a read has ended, well or not (refused, absent, failed): what there is of theirs is known. */
let settled_ = false;
export const othersSettled = (): boolean => settled_;
const hearing = new Set<() => void>();
export const onOthers = (f: () => void): void => {
  hearing.add(f);
};
const set = (next: OtherSession[]): void => {
  if (JSON.stringify(next) === JSON.stringify(held)) return;
  held = next;
  for (const f of hearing) f();
};

let reading: Promise<boolean> | null = null;
/** A bad entry is a card once, and after that a line in the log. */
let told = false;
async function readAll(known?: Health): Promise<boolean> {
  const { read } = known ?? (await healthState());
  // not allowed (any more): theirs leave the line
  if (read !== 'on' && read !== 'unknown') {
    set([]);
    return false;
  }
  const { sessions, bad } = othersOf(await mindfulOthers());
  read_ = true;
  set(sessions);
  if (bad.length) {
    const why = new TypeError(`${bad.length} unreadable (${bad.slice(0, 5).join('; ')})`);
    if (told) noteError('read some of the other apps’ sessions', why);
    else fail('read some of the other apps’ sessions', why);
    told = true;
  }
  return true;
}
/** Read them again (`known`: Health's state, just asked); whether it was read. A failure is said,
 * and what was read before stays. */
export function readOthers(known?: Health): Promise<boolean> {
  reading ??= readAll(known)
    .catch((err: unknown) => {
      fail(`read ${healthName()}`, new Said('The sessions shown are from before', { cause: err }));
      return false;
    })
    .finally(() => {
      reading = null;
      if (settled_) return;
      settled_ = true;
      // the first end of a read is news, whatever it found
      for (const f of hearing) f();
    });
  return reading;
}
