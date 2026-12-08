// A control confirmed by a second tap, in place: the first tap arms it, the second does it; any other
// tap or key, or `ms` passing, puts it back. No dialog, no extra button.

export interface Twice {
  /** Whether the next tap does it. */
  readonly armed: boolean;
  /** A tap on the control. */
  tap(): void;
  /** Anything else happened: it is put back. */
  other(): void;
}
/** `act` runs on the second tap; `changed` hears each arming and disarming. */
export function twice(act: () => void, ms: number, changed: () => void = () => {}): Twice {
  let armed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const set = (v: boolean): void => {
    clearTimeout(timer);
    if (armed === v) return;
    armed = v;
    changed();
  };
  return {
    get armed() {
      return armed;
    },
    tap() {
      if (armed) {
        set(false);
        act();
      } else {
        set(true);
        timer = setTimeout(() => set(false), ms);
      }
    },
    other: () => set(false),
  };
}
