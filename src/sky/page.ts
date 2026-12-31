// The sky page (sky/index.html): one drawn scene, the whole frame, at the clock's hour, for a phone's
// screen saver and wallpaper. The address: scene=<id>, fps=<frames a second>, shift (move a little against
// burn-in), stills (draw only what is asked for); thing=<name> (what a failure says could not be drawn); with at=<ms> it draws that one moment and stops, which is how a picture of it is compared or taken.
// A failure goes to the shell (window.SkyNative), which keeps it for the app's messages.
import '../errors.ts';
import { account, reason, setFailSink } from '../dom.ts';
import { hourAt, outsideScenes, outsideSignals } from '../studio/outside.ts';
import { drawScene, type SceneSpec, sceneOf } from '../studio/scene.ts';

interface SkyNative {
  problem(doing: string, error: string, trace: string): void;
  ready(): void;
}
const native = (window as { SkyNative?: SkyNative }).SkyNative;

const q = new URLSearchParams(location.search);
/** What is being drawn, by the name the shell gives it (screensaver, wallpaper). */
const DRAW = `draw the ${q.get('thing') ?? 'screensaver'}`;
let broken = false;
function problem(doing: string, error: string, trace: string): void {
  if (native) native.problem(doing, error, trace);
  // in a browser there is no shell: the page itself says it
  else document.body.append(`Could not ${doing}: ${error}`);
}
/** The page cannot draw: said once, and nothing more is drawn. */
function broke(err: unknown): void {
  if (broken) return;
  broken = true;
  problem(DRAW, reason(err), account(err));
}
window.addEventListener('error', (e) => broke(e.error ?? new Error(`${e.message} at ${e.filename}:${e.lineno}`)));
window.addEventListener('unhandledrejection', (e) => broke(e.reason));
// a scene's own failures (a nebula that will not build) keep their words; the scene draws its fallback
setFailSink((act, err) => problem(act, reason(err), account(err)));

const wanted = q.get('scene') ?? outsideScenes[0]?.id ?? 'hills';
let id = wanted;
if (!outsideScenes.some((s) => s.id === wanted)) {
  id = 'hills';
  problem('show the selected scene', `No scene called “${wanted}”; showing Hills`, '');
}
const spec: SceneSpec = sceneOf({ name: id, src: `scene:${id}` });

const canvas = document.querySelector('canvas');
const g = canvas?.getContext('2d');
if (!canvas || !g) throw new Error('the sky page has no canvas to draw on');

const moment = q.has('at') ? Number(q.get('at')) : null;
if (moment !== null && !Number.isFinite(moment)) throw new Error(`at=${q.get('at')} is not a time in ms`);
const fps = Number(q.get('fps') ?? 10);
if (!(fps > 0 && fps <= 30)) throw new Error(`fps=${q.get('fps')} is not between 0 and 30`);
/** How far the picture wanders against burn-in, in CSS pixels each way. */
const margin = q.has('shift') ? 16 : 0;
const px = Number(q.get('px') ?? 0);
const py = Number(q.get('py') ?? 0);
if (!(px >= 0 && py >= 0)) throw new Error(`px=${q.get('px')}, py=${q.get('py')} are not a size in pixels`);
const stillness = matchMedia('(prefers-reduced-motion: reduce)');

function draw(t: number, at: number, now: number): void {
  if (!canvas || !g) return;
  // a picture is asked for at its size in the screen's pixels; on screen, the view's CSS size is a whole
  // number, so one more covers the sliver its rounding can leave
  const W = px ? px / devicePixelRatio : innerWidth + 1 + 2 * margin;
  const H = py ? py / devicePixelRatio : innerHeight + 1 + 2 * margin;
  const w = Math.round(W * devicePixelRatio);
  const h = Math.round(H * devicePixelRatio);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
    canvas.style.width = `${W}px`;
    canvas.style.height = `${H}px`;
    canvas.style.left = canvas.style.top = `${-margin}px`;
  }
  // scenes read the app's colours (--accent), which follow the clock here
  const theme = hourAt(t).day ? 'day' : 'night';
  if (document.documentElement.dataset['theme'] !== theme) document.documentElement.dataset['theme'] = theme;
  g.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
  g.fillStyle = '#000';
  g.fillRect(0, 0, W, H);
  drawScene(
    g,
    spec,
    outsideSignals(t, { at, now, W, H, still: moment !== null || q.has('stills') || stillness.matches }),
  );
  if (margin) {
    // two slow periods that do not divide one another: it does not retrace one line
    const x = margin * Math.sin((at / 181) * 2 * Math.PI);
    const y = margin * Math.sin((at / 127) * 2 * Math.PI);
    canvas.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
  }
}

let first = true;
function frame(now: number): void {
  if (broken) return;
  try {
    draw(Date.now(), now / 1000, now);
  } catch (err) {
    broke(err);
    return;
  }
  if (first) {
    first = false;
    native?.ready();
  }
  // one frame is asked for at a time: a slow one delays the next, and none queue
  setTimeout(() => requestAnimationFrame(frame), 1000 / fps - 8);
}

// a wallpaper's web view is attached to no window, where no frame is ever asked for: the shell asks
// for one picture at a time, as a data URL (WebP, lossless at quality 1: lossy bands the dark skies)
if (q.has('stills')) {
  (window as { sky?: unknown }).sky = {
    still(t: number): string {
      try {
        draw(t, 0, 0);
        return canvas?.toDataURL('image/webp', 1) ?? '';
      } catch (err) {
        broke(err);
        return '';
      }
    },
  };
  native?.ready();
} else if (moment === null) requestAnimationFrame(frame);
else {
  draw(moment, 0, 0);
  native?.ready();
}
