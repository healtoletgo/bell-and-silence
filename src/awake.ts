// The screen kept awake while a practice plays (the Screen Wake Lock API: browsers, the desktop app,
// Android's web view); the iOS shell also keeps its own screen awake (NativePlugin). The browser lets
// the lock go whenever the page is hidden: it is taken again when the page comes back, if still wanted.
import { fail, noteError } from './dom.ts';

let wanted = false;
let lock: WakeLockSentinel | null = null;
/** One is being asked for: a second would be held for ever. */
let asking = false;

/** Asked again on the next tap: a browser may refuse until somebody has touched the page. */
const again = (): void => void take();

async function take(): Promise<void> {
  if (!wanted || lock || asking || document.visibilityState !== 'visible' || !('wakeLock' in navigator)) return;
  asking = true;
  try {
    const l = await navigator.wakeLock.request('screen');
    // let go while it was being asked for
    if (!wanted) {
      await l.release();
      return;
    }
    lock = l;
    l.addEventListener('release', () => {
      if (lock === l) lock = null;
    });
  } catch (err) {
    // refused (low battery, a policy, nobody has tapped yet): nobody can act on it, and the
    // practice plays on; a note, and asked again on the next tap
    noteError('keep the screen awake', err);
    addEventListener('pointerdown', again, { once: true });
  } finally {
    asking = false;
  }
}

/** Keep the screen awake (true) while a practice plays; let it sleep again (false). */
export function stayAwake(on: boolean): void {
  wanted = on;
  if (on) void take();
  else if (lock) {
    const l = lock;
    lock = null;
    l.release().catch((err: unknown) => fail('let the screen sleep again', err));
  }
}

document.addEventListener('visibilitychange', () => void take());
