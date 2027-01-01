// Time's hands (DESIGN.md, "Time"): two fingers, or a trackpad's pinch, go nearer and further; one
// finger slid on All names the month under it, and letting go goes there. What they do to the page is
// time.ts's; this only says where the fingers are, in pixels down the list.
import { pinched } from '../time/layout.ts';

export interface Hands {
  /** Two fingers down at `y`, on `on` (what must stay in the page while they are). False: nothing to do. */
  begin(y: number, on: EventTarget[]): boolean;
  /** So much nearer (or further, below 0) than when they came down, and where they are now. */
  pinch(by: number, y: number): void;
  /** They have lifted. */
  settle(): void;
  /** Whether a finger slid names a place (All), and whether a mouse over it does (All and Year). */
  far(): boolean;
  near(): boolean;
  name(y: number): void;
  unname(): void;
  /** Go to what is at `y`. */
  go(y: number): void;
}
/** How long after a gesture a click is its own, not a press. */
const AFTER = 400;
/** One notch of a wheel is no more than this of a pinch. */
const NOTCH = 50;

/** `page`: Time's whole page, which is never zoomed; `list`: the scrolled list. */
export function installHands(page: HTMLElement, list: HTMLElement, h: Hands): void {
  const y = (clientY: number): number => clientY - list.getBoundingClientRect().top;
  let until = 0;
  const ate = (): void => {
    until = performance.now() + AFTER;
  };
  /** The two fingers' distance when they came down; 0: no pinch by touch. */
  let gap = 0;
  let sliding = false;
  const drop = (): void => {
    sliding = false;
    h.unname();
  };
  const two = (e: TouchEvent): { gap: number; y: number } | null => {
    const [a, b] = [e.touches[0], e.touches[1]];
    if (!a || !b) return null;
    return { gap: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), y: y((a.clientY + b.clientY) / 2) };
  };
  /** Only what can still be stopped: a scroll already under way cannot, and is written over. */
  const stop = (e: Event): void => {
    if (e.cancelable) e.preventDefault();
  };

  list.addEventListener(
    'touchstart',
    (e) => {
      const at = two(e);
      if (!at || e.touches.length !== 2) return;
      stop(e);
      drop();
      const on = [...e.touches].map((t) => t.target);
      gap = h.begin(at.y, on) ? Math.max(1, at.gap) : 0;
    },
    { passive: false },
  );
  list.addEventListener(
    'touchmove',
    (e) => {
      const at = two(e);
      if (!at) return;
      stop(e);
      if (gap) h.pinch(pinched(Math.max(1, at.gap) / gap), at.y);
    },
    { passive: false },
  );
  const lifted = (e: TouchEvent): void => {
    if (!gap || e.touches.length >= 2) return;
    gap = 0;
    ate();
    h.settle();
  };
  list.addEventListener('touchend', lifted);
  list.addEventListener('touchcancel', lifted);

  // a trackpad's pinch is a wheel with Control held (Chrome, Firefox): never the page's zoom
  let sum = 0;
  let idle = 0;
  page.addEventListener(
    'wheel',
    (e) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      if (!(e.target instanceof Node) || !list.contains(e.target)) return;
      if (!idle) {
        drop();
        sum = 0;
        if (!h.begin(y(e.clientY), [e.target])) return;
      }
      sum -= Math.max(-NOTCH, Math.min(NOTCH, e.deltaY)) * 0.012;
      h.pinch(sum, y(e.clientY));
      clearTimeout(idle);
      idle = window.setTimeout(() => {
        idle = 0;
        h.settle();
      }, 140);
    },
    { passive: false },
  );
  // Safari's own: a trackpad's pinch on a Mac; on a phone they come beside the touches, which are used
  let safari = false;
  const gesture = (e: Event): void => {
    stop(e);
    const g = e as Event & { scale?: number; clientY?: number };
    const at = y(g.clientY ?? list.getBoundingClientRect().top + list.clientHeight / 2);
    if (e.type === 'gesturestart') {
      safari = !gap && e.target instanceof Node && list.contains(e.target) && h.begin(at, [e.target]);
    } else if (safari && e.type === 'gesturechange' && g.scale) h.pinch(pinched(g.scale), at);
    else if (safari && e.type === 'gestureend') {
      safari = false;
      ate();
      h.settle();
    }
  };
  for (const type of ['gesturestart', 'gesturechange', 'gestureend']) page.addEventListener(type, gesture);

  // one finger on All (which is never longer than the screen, so no scroll is taken from it)
  list.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary) {
      drop();
      return;
    }
    if (e.button !== 0 || !h.far()) return;
    sliding = true;
    list.setPointerCapture(e.pointerId);
    h.name(y(e.clientY));
  });
  list.addEventListener('pointermove', (e) => {
    if (sliding || (e.pointerType === 'mouse' && h.near())) h.name(y(e.clientY));
  });
  list.addEventListener('pointerup', (e) => {
    if (!sliding || !e.isPrimary) return;
    const at = Math.max(0, Math.min(list.clientHeight - 1, y(e.clientY)));
    drop();
    ate();
    h.go(at);
  });
  list.addEventListener('pointercancel', drop);
  list.addEventListener('pointerleave', () => {
    if (!sliding) h.unname();
  });
  // a pointer's click that ends a gesture is no press (a key's or a screen reader's still is)
  list.addEventListener(
    'click',
    (e) => {
      if (e.detail === 0 || performance.now() > until) return;
      until = 0;
      e.stopPropagation();
      e.preventDefault();
    },
    { capture: true },
  );
}
