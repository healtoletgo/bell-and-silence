// A scene on a canvas (ink and light, One space). The page holds the scene; the scene lends places. A thing sits at a place
// on its whole (the scene is the root whole) and goes wherever its whole goes; its drops are in its own frame. Drops run
// together only within a thing and the parts grown from it. Depth is a thing's: nearer larger, any real number.
// Page elements sit on things by one call; a button sitting on a thing is its press and its text its name.

import type { Drop } from './drops.ts';
import type { Frame } from './frame.ts';
import { type Field, type Item, type PageDrop, renderer } from './gl.ts';
import { onInk, pick, type Target } from './hit.ts';
import type { Light } from './light.ts';
import {
  coloursOf,
  drawnOf,
  dropColour,
  type Material,
  type Palette,
  palettes,
  saysDrawn,
  surfaceOf,
} from './material.ts';
import { fitName } from './name.ts';
import { boxOf, inFrame, measure, PAGE, type Place, partFrame, type Xf } from './places.ts';
import { cue, liftScale, NO_ZOOM, project, scaleAt, type Zoom } from './space.ts';
import { approach, effectOf, type Interaction, REST, type States } from './states.ts';

type OrFrame<T> = T | ((f: Frame) => T);
export interface ThingSpec {
  /** the thing it sits on; the scene when left out */
  whole?: Thing;
  /** where on its whole its own frame begins (on the scene: { box: [u, v] }, a share of its width and height) */
  at?: OrFrame<Place>;
  /** nearer larger; a grown part takes its whole's */
  depth?: OrFrame<number>;
  /** grown from its whole: then it runs into it */
  grown?: boolean;
  /** its material: its colour and how it is drawn (plain ink when left out); a grown part may carry only a colour */
  material?: OrFrame<Material>;
  /** its drops, in its own frame */
  drops?: OrFrame<readonly Drop[]>;
  /** a light: its radius (in its own frame), its strength, and −1 for shade */
  light?: OrFrame<{ radius: number; strength: number; sign?: number }>;
  /** for places { tri, weights }: three of its drops to a triangle */
  tris?: number[];
}
export interface Thing {
  readonly spec: ThingSpec;
}

export interface Inputs {
  palette?: Palette;
  night?: boolean;
  still?: boolean;
  text?: number;
}
export interface Scene {
  add(spec: ThingSpec): Thing;
  remove(thing: Thing): void;
  /** Release this scene's observers and listeners. The canvas and its last picture remain with the caller. */
  destroy(): void;
  set(inputs: Inputs): void;
  /** set a page element at a place on a thing; a button is the thing's press and its text the thing's name */
  sit(element: HTMLElement, thing: Thing, place: Place): void;
  /** the camera's one move: toward a thing, by k from 0 (none) to 1 (it fills the view); null to come back */
  zoom(thing: Thing | null, k: number): void;
  /** where a place on a thing is this frame, on the page (CSS px of the canvas), with its depth and the thing's size */
  where(thing: Thing, place: Place): { x: number; y: number; depth: number; size: number } | null;
  /** the nearest thing whose drawn ink is under a point of the canvas (CSS px) */
  hit(x: number, y: number, tol?: number): Thing | null;
  /** ask for a frame (a scene whose clock is still draws only when asked or when something eases) */
  draw(): void;
  readonly canvas: HTMLCanvasElement;
}

interface Live {
  spec: ThingSpec;
  handle: Thing;
  order: number;
  local: readonly Drop[];
  xf: Xf;
  depth: number;
  /** its material this frame */
  mat: Material;
  page: Drop[];
  root: Live;
  whole: Live | undefined;
  width: number;
  size: number;
  /** its interaction states now, eased, and what they ease toward */
  now: States;
  want: States;
}
interface Sat {
  el: HTMLElement;
  th: Live;
  place: Place;
  button: boolean;
  perPx: number;
  named: boolean;
  shown: number;
  detach: () => void;
}

const all = new Set<{ step: (dt: number) => boolean; visible: boolean }>();
let raf = 0;
let last = -1;
function wake(): void {
  if (!raf && typeof requestAnimationFrame === 'function') raf = requestAnimationFrame(loop);
}
function loop(now: number): void {
  raf = 0;
  const dt = last < 0 ? 0 : Math.min(0.1, (now - last) / 1000);
  last = now;
  let busy = false;
  for (const s of all) if (s.visible && s.step(dt)) busy = true;
  if (busy) wake();
  else last = -1;
}

/** Internals the bench uses; not on the scene's face. */
export interface Dev {
  frame(t: number, states?: ReadonlyMap<Thing, Partial<Interaction>>): void;
  finish(): void;
  size(w: number, h: number, dpr: number): void;
  restore(): void;
  /** what the last frame drew, premultiplied RGBA, top row first */
  pixels(): { width: number; height: number; data: Uint8Array };
  /** its size on the page now, in CSS px, and its DPR */
  pageSize(): { w: number; h: number; dpr: number };
  kind(): string;
  counts(): { drops: number; fields: number; lights: number; pieces: number };
}
const devs = new WeakMap<Scene, Dev>();
export const devOf = (s: Scene): Dev | undefined => devs.get(s);

/**
 * A scene on a canvas. clock: the time in ms (two joined devices share one; a check gives one that stands still); number:
 * the shared number; live: whether its clock moves things (then it draws every frame while on screen).
 */
export function scene(
  canvas: HTMLCanvasElement,
  o: { clock?: () => number; number?: number; live?: boolean; maxDpr?: number } = {},
): Scene {
  // the page's own canvas, always: every scene draws through the one context and is copied here (gl.ts)
  const cv = canvas;
  const clock = o.clock ?? (() => performance.now());
  const inputs: Required<Inputs> = { palette: palettes.gilded, night: false, still: false, text: 1 };
  const things: Live[] = [];
  const sat: Sat[] = [];
  const handles = new Map<Thing, Live>();
  const events = new AbortController();
  let order = 0;
  let zoomTo: { th: Live | null; k: number } = { th: null, k: 0 };
  let drawnZoom = NO_ZOOM;
  let fixed: { w: number; h: number; dpr: number } | null = null;
  let dirty = true;
  let counts = { drops: 0, fields: 0, lights: 0 };
  let downOn: Live | null = null;
  let hovered: Live | null = null;
  const warned = new WeakSet<Live>();
  const live = o.live ?? true;

  const onBack = (): void => {
    dirty = true;
    wake();
  };
  const R = renderer(cv, onBack);

  const frameOf = (t: number): Frame => {
    const w = fixed?.w ?? cv.clientWidth;
    const h = fixed?.h ?? cv.clientHeight;
    return {
      t,
      w,
      h,
      night: inputs.night,
      still: inputs.still,
      text: inputs.text,
      number: o.number ?? 0,
      palette: inputs.palette,
    };
  };
  const zoomOf = (f: Frame): Zoom => {
    const z = zoomTo.th;
    if (!z || zoomTo.k <= 0) return NO_ZOOM;
    const Z = Math.max(1, (Math.min(f.w, f.h) * 0.6) / Math.max(1, z.width));
    return {
      target: [z.xf.x, z.xf.y],
      depth: z.depth,
      centre: [f.w / 2, f.h / 2],
      Z,
      k: f.still ? (zoomTo.k >= 0.5 ? 1 : 0) : zoomTo.k,
    };
  };
  const value = <T>(v: OrFrame<T> | undefined, f: Frame): T | undefined =>
    typeof v === 'function' ? (v as (f: Frame) => T)(f) : v;

  /** Lay out every thing this frame: its drops, its frame on its whole, its depth, and its drops on the page. */
  function layout(f: Frame): Item[] {
    for (const th of things) {
      const s = th.spec;
      th.local = value(s.drops, f) ?? [];
      th.mat = value(s.material, f) ?? {};
      const at = value(s.at, f);
      const depth = value(s.depth, f);
      const whole = th.whole;
      // its lift: a depth offset, drawn at rest a little larger (the lift's own cue)
      const { lift } = effectOf(th.now);
      if (whole) {
        th.xf = partFrame(whole.xf, at ? measure(whole.local, at, whole.spec.tris) : [0, 0], liftScale(lift));
        th.depth = s.grown ? whole.depth : (depth ?? whole.depth) + lift;
        th.root = s.grown ? whole.root : th;
      } else {
        const box = at && 'box' in at ? at.box : [0, 0];
        th.xf = partFrame(PAGE, [box[0] * f.w, box[1] * f.h], liftScale(lift));
        th.depth = (depth ?? 0) + lift;
        th.root = th;
      }
      if (th === zoomTo.th) {
        const [x0, y0, x1, y1] = boxOf(th.local);
        th.width = Math.max(x1 - x0, y1 - y0) * th.xf.s;
      }
    }
    const zm = zoomOf(f);
    drawnZoom = zm;
    for (const th of things) {
      const k = scaleAt(zm, th.depth);
      const m2 = (th.xf.s * k) ** 2;
      th.page = th.local.map((d) => {
        const p = project(zm, inFrame(th.xf, [d.x, d.y]), th.depth);
        return { x: p[0], y: p[1], mass: d.mass * m2, weight: d.weight, warmth: d.warmth, grey: d.grey };
      });
      const b = boxOf(th.page);
      th.size = Math.max(b[2] - b[0], b[3] - b[1]);
    }
    // fields: each thing's root gathers the parts grown from it
    const fields = new Map<Live, Field>();
    const items: Item[] = [];
    const pal = coloursOf(f.palette, f.night);
    for (const th of things) {
      if (!th.page.length) continue;
      const mat = th.mat;
      const surface = surfaceOf(mat, pal);
      const mixed = (mat.colour === undefined) !== (th.root.mat.colour === undefined);
      if (th.root !== th && (saysDrawn(mat) || mixed) && !warned.has(th)) {
        warned.add(th);
        // biome-ignore lint/suspicious/noConsole: the one place a page is told it said something the core will not draw
        console.warn(
          'ink: a grown part is drawn as its whole is (and glows as its whole does); only its colour is its own',
        );
      }
      let fl = fields.get(th.root);
      if (!fl) {
        const c = cue(th.root.depth, zm.k > 0 ? zm.depth : 0);
        fl = {
          key: th.root,
          drops: [],
          depth: th.root.depth,
          lift: effectOf(th.root.now).lift,
          drawn: drawnOf(th.root.mat),
          coloured: th.root.mat.colour !== undefined,
          ink: pal.ink,
          fade: c.fade,
          soft: c.soft,
        };
        fields.set(th.root, fl);
        items.push({ field: fl });
      }
      const { bright, halo } = effectOf(th.now);
      // a thing's drops mostly share their warmth and grey: one colour for each run of the same
      let cw = Number.NaN;
      let cg = Number.NaN;
      let rgb = surface;
      for (const d of th.page) {
        if (d.warmth !== cw || d.grey !== cg) {
          cw = d.warmth;
          cg = d.grey;
          rgb = dropColour(surface, pal, cw, cg);
        }
        fl.drops.push({
          x: d.x,
          y: d.y,
          mass: d.mass,
          rgb,
          weight: d.weight,
          warmth: d.warmth,
          grey: d.grey,
          of: th.order,
          bright,
          halo,
        } satisfies PageDrop);
      }
    }
    for (const th of things) {
      const l = value(th.spec.light, f);
      if (!l) continue;
      const k = scaleAt(zm, th.depth);
      const p = project(zm, [th.xf.x, th.xf.y], th.depth);
      items.push({
        light: {
          x: p[0],
          y: p[1],
          depth: th.depth,
          radius: l.radius * th.xf.s * k,
          strength: l.strength,
          sign: l.sign ?? 1,
        } satisfies Light,
      });
    }
    // far to near; at one depth a light goes under the ink, and things keep the order they were added in
    const depthOf = (it: Item): number => ('light' in it ? it.light.depth - 1e-6 : it.field.depth);
    items.sort((a, b) => depthOf(a) - depthOf(b));
    counts = {
      drops: items.reduce((a, it) => a + ('field' in it ? it.field.drops.length : 0), 0),
      fields: fields.size,
      lights: items.length - fields.size,
    };
    return items;
  }

  function placeAll(f: Frame, dt: number): boolean {
    let busy = false;
    for (const s of sat) {
      const th = s.th;
      const p = th.local.length ? measure(th.local, s.place, th.spec.tris) : [0, 0];
      const q = project(drawnZoom, inFrame(th.xf, [p[0], p[1]]), th.depth);
      // one rule for every element on ink: it fits its thing down to the floor, and below it fades out
      const fit = fitName({ perPx: s.perPx, room: th.size * 0.72, text: f.text, most: 17, named: s.named });
      s.named = fit.named;
      s.el.style.fontSize = `${fit.px.toFixed(2)}px`;
      const want = fit.named ? 1 : 0;
      if (s.button) s.el.tabIndex = fit.named ? 0 : -1;
      s.el.setAttribute('aria-hidden', String(!fit.named));
      const step = f.still ? 1 : Math.min(1, dt * 8);
      s.shown += (want - s.shown) * (dt <= 0 ? 1 : step);
      if (Math.abs(want - s.shown) < 0.01) s.shown = want;
      else busy = true;
      s.el.style.opacity = s.shown.toFixed(3);
      s.el.style.visibility = s.shown > 0 ? 'visible' : 'hidden';
      const x = cv.offsetLeft + q[0] - s.el.offsetWidth / 2;
      const y = cv.offsetTop + q[1] - s.el.offsetHeight / 2;
      s.el.style.transform = `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px)`;
    }
    return busy;
  }

  function ease(dt: number): boolean {
    let busy = false;
    for (const th of things)
      for (const k of ['hover', 'focus', 'press', 'selected'] as const) {
        th.now[k] = approach(th.now[k], th.want[k], dt, inputs.still);
        if (th.now[k] !== th.want[k]) busy = true;
      }
    return busy;
  }

  const pageDpr = (): number => Math.min(o.maxDpr ?? 3, window.devicePixelRatio || 1);
  function render(t: number, dt: number): boolean {
    const f = frameOf(t);
    if (!f.w || !f.h) return false;
    const busy = ease(dt);
    const items = layout(f);
    const dpr = fixed?.dpr ?? pageDpr();
    R.draw(items, f.w, f.h, dpr, coloursOf(f.palette, f.night), f.night);
    return placeAll(f, dt) || busy;
  }

  const me = {
    visible: false,
    step(dt: number): boolean {
      if (!(live || dirty)) return false;
      dirty = false;
      if (render(clock(), dt)) dirty = true;
      return dirty || live;
    },
  };
  all.add(me);
  const io = new IntersectionObserver(
    (es) => {
      for (const e of es) me.visible = e.isIntersecting;
      dirty = true;
      wake();
    },
    { rootMargin: '80px' },
  );
  io.observe(cv);
  const ro = new ResizeObserver(() => {
    dirty = true;
    wake();
  });
  ro.observe(cv);

  const targets = (): Target<Live>[] =>
    things
      .filter((th) => sat.some((x) => x.th === th && x.button && x.named))
      .map((th) => ({ item: th, depth: th.depth, order: th.order, under: (x, y) => onInk(th.page, x, y) }));
  const buttonOf = (th: Live): HTMLElement | undefined => sat.find((x) => x.th === th && x.button)?.el;
  function listen(c: HTMLCanvasElement): void {
    const options = { signal: events.signal };
    const at = (e: PointerEvent): [number, number] => {
      const r = c.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top];
    };
    // hover: a pointer that can hover (not touch) over a thing's drawn ink
    const hoverOn = (th: Live | null): void => {
      if (th === hovered) return;
      if (hovered) hovered.want.hover = 0;
      if (th) th.want.hover = 1;
      hovered = th;
      c.style.cursor = th ? 'pointer' : '';
      wake();
    };
    c.addEventListener(
      'pointermove',
      (e) => {
        const [x, y] = at(e);
        hoverOn(e.pointerType === 'touch' ? null : pick(targets(), x, y, 6));
      },
      options,
    );
    c.addEventListener('pointerleave', () => hoverOn(null), options);
    c.addEventListener('pointercancel', () => hoverOn(null), options);
    c.addEventListener(
      'pointerdown',
      (e) => {
        const [x, y] = at(e);
        downOn = pick(targets(), x, y, 6);
        if (downOn) {
          downOn.want.press = 1;
          wake();
        }
      },
      options,
    );
    const up = (e: PointerEvent): void => {
      const th = downOn;
      downOn = null;
      if (!th) return;
      th.want.press = 0;
      wake();
      const [x, y] = at(e);
      if (e.type === 'pointerup' && pick(targets(), x, y, 6) === th) buttonOf(th)?.click();
    };
    c.addEventListener('pointerup', up, options);
    c.addEventListener('pointercancel', up, options);
    c.addEventListener('pointerleave', up, options);
  }
  listen(cv);

  const find = (t: Thing): Live | undefined => handles.get(t);
  const s: Scene = {
    get canvas() {
      return cv;
    },
    add(spec) {
      if (events.signal.aborted) throw new Error('ink: this scene has been destroyed');
      const whole = spec.whole && find(spec.whole);
      if (spec.whole && !whole) throw new Error('ink: a whole must be in the same scene');
      const th: Live = {
        spec,
        handle: { spec },
        order: order++,
        local: [],
        xf: PAGE,
        depth: 0,
        mat: {},
        page: [],
        root: undefined as unknown as Live,
        whole,
        width: 0,
        size: 0,
        now: { ...REST },
        want: { ...REST },
      };
      th.root = th;
      things.push(th);
      handles.set(th.handle, th);
      dirty = true;
      wake();
      return th.handle;
    },
    remove(t) {
      const th = find(t);
      if (!th) return;
      things.splice(things.indexOf(th), 1);
      handles.delete(t);
      // A part of a removed thing returns to the scene, as a root.
      for (const part of things) if (part.whole === th) part.whole = undefined;
      for (let j = sat.length - 1; j >= 0; j--) {
        const attachment = sat[j];
        if (attachment?.th !== th) continue;
        attachment.detach();
        sat.splice(j, 1);
      }
      if (zoomTo.th === th) zoomTo = { th: null, k: 0 };
      if (downOn === th) downOn = null;
      if (hovered === th) {
        hovered = null;
        cv.style.cursor = '';
      }
      dirty = true;
      wake();
    },
    destroy() {
      events.abort();
      all.delete(me);
      io.disconnect();
      ro.disconnect();
      R.destroy();
      for (const attachment of sat) attachment.detach();
      sat.length = things.length = 0;
      handles.clear();
      devs.delete(s);
      if (hovered) cv.style.cursor = '';
      downOn = hovered = null;
      zoomTo = { th: null, k: 0 };
    },
    set(inp) {
      Object.assign(inputs, Object.fromEntries(Object.entries(inp).filter(([, v]) => v !== undefined)));
      dirty = true;
      wake();
    },
    sit(el, t, place) {
      const th = find(t);
      if (!th) throw new Error('sit: that thing is not in this scene');
      const earlier = sat.findIndex((a) => a.el === el);
      if (earlier >= 0) sat.splice(earlier, 1)[0]?.detach();
      const oldStyle = el.getAttribute('style');
      const oldHidden = el.getAttribute('aria-hidden');
      const oldTab = el.getAttribute('tabindex');
      const attached = new AbortController();
      const options = { signal: attached.signal };
      let observer: MutationObserver | undefined;
      const button = el instanceof HTMLButtonElement;
      el.style.position = 'absolute';
      el.style.left = '0';
      el.style.top = '0';
      el.style.whiteSpace = 'nowrap';
      const keep = el.style.fontSize;
      el.style.fontSize = '100px';
      const perPx = Math.max(0.01, el.scrollWidth / 100);
      el.style.fontSize = keep;
      if (button) {
        el.style.pointerEvents = 'none'; // the press comes through the drawn ink, or the keyboard
        // focus as :focus-visible shows it, so a pointer's press does not leave the thing answering
        el.addEventListener(
          'focus',
          () => {
            th.want.focus = el.matches(':focus-visible') ? 1 : 0;
            wake();
          },
          options,
        );
        // selected is the button's own ARIA state, which the page keeps for screen readers: ARIA says it with one word
        // per role (aria-pressed on a toggle button, aria-selected on a tab or option, aria-checked on a radio or switch)
        const ARIA = ['aria-pressed', 'aria-selected', 'aria-checked'];
        const readSelected = (): void => {
          th.want.selected = ARIA.some((k) => el.getAttribute(k) === 'true') ? 1 : 0;
          wake();
        };
        readSelected();
        observer = new MutationObserver(readSelected);
        observer.observe(el, {
          attributes: true,
          attributeFilter: ARIA,
        });
        el.addEventListener(
          'blur',
          () => {
            th.want.focus = 0;
            th.want.press = 0;
            wake();
          },
          options,
        );
        el.addEventListener(
          'keydown',
          (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              th.want.press = 1;
              wake();
            }
          },
          options,
        );
        el.addEventListener(
          'keyup',
          () => {
            th.want.press = 0;
            wake();
          },
          options,
        );
      }
      const detach = (): void => {
        attached.abort();
        observer?.disconnect();
        th.want.focus = th.want.press = th.want.selected = 0;
        for (const [name, previous] of [
          ['style', oldStyle],
          ['aria-hidden', oldHidden],
          ['tabindex', oldTab],
        ] as const) {
          if (previous === null) el.removeAttribute(name);
          else el.setAttribute(name, previous);
        }
      };
      sat.push({ el, th, place, button, perPx, named: false, shown: 0, detach });
      dirty = true;
      wake();
    },
    zoom(t, k) {
      zoomTo = { th: t ? (find(t) ?? null) : null, k };
      dirty = true;
      wake();
    },
    where(t, place) {
      const th = find(t);
      if (!th) return null;
      const p = measure(th.local, place, th.spec.tris);
      const q = project(drawnZoom, inFrame(th.xf, [p[0], p[1]]), th.depth);
      return { x: q[0], y: q[1], depth: th.depth, size: th.size };
    },
    hit(x, y, tol = 6) {
      const th = pick(
        things.map((t) => ({
          item: t,
          depth: t.depth,
          order: t.order,
          under: (px: number, py: number) => onInk(t.page, px, py),
        })),
        x,
        y,
        tol,
      );
      return th ? th.handle : null;
    },
    draw() {
      dirty = true;
      wake();
    },
  };
  devs.set(s, {
    frame: (t, states) => {
      for (const [thing, a] of states ?? []) {
        const th = find(thing);
        if (th) Object.assign(th.want, a);
      }
      render(t, 0);
    },
    finish: () => R.finish(),
    size: (w, h, dpr) => {
      fixed = { w, h, dpr };
    },
    restore: () => {
      fixed = null;
      dirty = true;
      wake();
    },
    pixels: () => R.pixels(),
    pageSize: () => ({ w: cv.clientWidth, h: cv.clientHeight, dpr: pageDpr() }),
    kind: () => R.kind,
    counts: () => ({ ...counts, pieces: R.counts.pieces }),
  });
  return s;
}
