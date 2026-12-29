// Whether a clock moves. iOS can call its sound running while the sound's clock stands still (after
// another app's audio, or an interruption), with no error and no event: only the clock itself tells.

/** The longest between two looks that still counts as watching: a page hidden and back looks afresh. */
const LOOK_MS = 500;

/** Watches a clock, looked at every frame: how long it has stood still (ms). */
export class ClockWatch {
  #time = Number.NaN;
  #moved = 0;
  #looked = Number.NEGATIVE_INFINITY;
  /** Look: the clock says `time`, at `now` (ms, a clock known to run). How long it has stood still. */
  still(time: number, now: number): number {
    if (time !== this.#time || now - this.#looked > LOOK_MS) this.#moved = now;
    this.#time = time;
    this.#looked = now;
    return now - this.#moved;
  }
}
