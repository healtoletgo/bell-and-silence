// The screen kept awake while a practice plays (the Screen Wake Lock API: browsers, the desktop app,
// Android's web view); the iOS shell also keeps its own screen awake (NativePlugin). The browser lets
// the lock go whenever the page is hidden: it is taken again when the page comes back, if still wanted.
import { fail } from './dom.ts';

let wanted = false;
let lock: WakeLockSentinel | null = null;

async function take(): Promise<void> {
  if (!wanted || lock || document.visibilityState !== 'visible' || !('wakeLock' in navigator)) return;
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
    // refused (low battery, a policy, no permission): the practice plays on; the screen may sleep
    fail('keep the screen awake', err);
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
