// The page's controls for the scene: each sets one setting and asks for a frame.
import { bench } from '../ink/index.ts';
import { KINDS, page, type Settings } from './scene.ts';
import { SUN_AT } from './sky.ts';

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`missing #${id}`);
  return el as T;
};
const { scene: s, settings } = page;

const draw = (): void => s.draw();

const STYLES: [string, string][] = [
  ['ink', 'Ink'],
  ['translucent', 'Translucent'],
  ['glow', 'Glowing'],
  ['outline', 'Outline'],
  ['hidden', 'Hidden'],
];
for (const layer of ['skin', 'clothes', 'bones'] as const) {
  const sel = $<HTMLSelectElement>(layer);
  for (const [v, label] of STYLES) sel.add(new Option(label, v, false, settings[layer] === v));
  sel.addEventListener('change', () => {
    settings[layer] = sel.value as typeof settings.skin;
    page.restyle();
    draw();
  });
}

const play = $<HTMLButtonElement>('play');
const showPlay = (): void => {
  play.textContent = settings.playing ? 'Pause' : 'Play';
};
showPlay();
play.addEventListener('click', () => {
  page.setPlaying(!settings.playing);
  showPlay();
  draw();
});

// the sun's height decides the sky, the hills' colours and whether the ink is drawn for Day or for Night; Day, Dusk and
// Night are three heights of the sun
const skyCanvas = $<HTMLCanvasElement>('sky');
const ground = (): void => {
  page.relight(skyCanvas);
  const at = nearestTime(settings.sun[1]);
  for (const k of TIMES) $(k).setAttribute('aria-pressed', String(k === at));
};
const TIMES = ['day', 'dusk', 'night'] as const;
const nearestTime = (v: number): (typeof TIMES)[number] | null =>
  TIMES.find((k) => Math.abs(SUN_AT[k] - v) < 0.04) ?? null;
for (const k of TIMES)
  $(k).addEventListener('click', () => {
    settings.sun = [settings.sun[0], SUN_AT[k]];
    ground();
  });
const palette = $<HTMLSelectElement>('palette');
palette.addEventListener('change', () => {
  settings.palette = palette.value as typeof settings.palette;
  ground();
});
new ResizeObserver(() => ground()).observe(skyCanvas);
const sunwhere = $<HTMLSelectElement>('sunwhere');
sunwhere.addEventListener('change', () => {
  settings.sunBehindYou = sunwhere.value === 'you';
  draw();
});

const check = (id: 'breathing' | 'enso'): void => {
  const el = $<HTMLInputElement>(id);
  el.checked = settings[id];
  el.addEventListener('change', () => {
    settings[id] = el.checked;
    draw();
  });
};
check('breathing');
check('enso');

const range = (id: 'wind' | 'drops'): void => {
  const el = $<HTMLInputElement>(id);
  el.value = String(Math.round(settings[id] * 100));
  el.addEventListener('input', () => {
    settings[id] = Number(el.value) / 100;
    draw();
  });
};
range('wind');
range('drops');
// what divides, and onto what: two selects from one list of kinds
const fill = (el: HTMLSelectElement, first: readonly [string, string], value: string): void => {
  for (const [v, label] of [first, ...KINDS]) el.add(new Option(label, v, false, v === value));
};
const scope = $<HTMLSelectElement>('scope');
fill(scope, ['all', 'Everything'], settings.scope);
scope.addEventListener('change', () => {
  settings.scope = scope.value as typeof settings.scope;
  showOnto();
  draw();
});
const onto = $<HTMLSelectElement>('onto');
fill(onto, ['air', 'The air'], settings.onto);
const showOnto = (): void => {
  if (settings.scope === settings.onto) settings.onto = 'air';
  for (const option of onto.options) option.disabled = option.value === settings.scope;
  onto.value = settings.onto;
};
onto.addEventListener('change', () => {
  settings.onto = onto.value as typeof settings.onto;
  draw();
});

// drag the sun: a press near it moves it; elsewhere the page scrolls as usual
const canvas = s.canvas;
let dragging = false;
const toScene = (e: PointerEvent): [number, number] => {
  const r = canvas.getBoundingClientRect();
  return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
};
canvas.addEventListener('pointerdown', (e) => {
  const [u, v] = toScene(e);
  const r = canvas.getBoundingClientRect();
  const near =
    Math.hypot((u - settings.sun[0]) * r.width, (v - settings.sun[1]) * r.height) < Math.max(36, r.height * 0.09);
  if (!near || settings.sunBehindYou) return;
  dragging = true;
  canvas.setPointerCapture(e.pointerId);
  e.preventDefault();
});
canvas.addEventListener('pointermove', (e) => {
  const [u, v] = toScene(e);
  const r = canvas.getBoundingClientRect();
  const near =
    Math.hypot((u - settings.sun[0]) * r.width, (v - settings.sun[1]) * r.height) < Math.max(36, r.height * 0.09);
  canvas.style.cursor = dragging ? 'grabbing' : near && !settings.sunBehindYou ? 'grab' : '';
  if (!dragging) return;
  settings.sun = [Math.min(0.97, Math.max(0.03, u)), Math.min(0.8, Math.max(0.05, v))];
  ground();
});
const stop = (): void => {
  dragging = false;
};
canvas.addEventListener('pointerup', stop);
canvas.addEventListener('pointercancel', stop);

// ------------------------------------------------------------------ the address: one reader for the page's address and
// for each chapter. ?day&palette=ember&drops=0.6&scope=person&onto=plants&skin=translucent&sun=0.7,0.3&pose=reach
/** where the sun stands across the view for Day, Dusk and Night */
const SUN_ACROSS = 0.7;
const SELECTS = ['palette', 'scope', 'onto', 'skin', 'clothes', 'bones'] as const;
const WORDS = new Map(
  SELECTS.map((key) => [key, new Set(Array.from($<HTMLSelectElement>(key).options, (o) => o.value))]),
);
const numberIn = (raw: string | null, low: number, high: number): number | undefined => {
  if (!raw?.trim()) return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? Math.max(low, Math.min(high, n)) : undefined;
};
const read = (address: URLSearchParams): Partial<Settings> => {
  const w: Partial<Settings> = {};
  // ?day, ?dusk, ?night: the sun at that time's height (?sun=u,v puts it anywhere)
  for (const k of TIMES) if (address.has(k)) w.sun = [SUN_ACROSS, SUN_AT[k]];
  const sunQ = address.get('sun')?.split(',');
  if (sunQ?.length === 2) {
    const x = numberIn(sunQ[0] ?? null, 0, 1);
    const y = numberIn(sunQ[1] ?? null, 0, 1);
    if (x !== undefined && y !== undefined) w.sun = [x, y];
  }
  for (const k of SELECTS) {
    const v = address.get(k);
    if (v && WORDS.get(k)?.has(v)) (w as Record<string, string>)[k] = v;
  }
  for (const k of ['drops', 'wind'] as const) {
    const v = numberIn(address.get(k), 0, 1);
    if (v !== undefined) w[k] = v;
  }
  if (address.has('behind')) w.sunBehindYou = true;
  const pose = address.get('pose');
  if (pose) w.pose = pose;
  return w;
};
/** every control shows its setting */
const showAll = (): void => {
  showOnto();
  for (const k of SELECTS) $<HTMLSelectElement>(k).value = settings[k];
  $<HTMLInputElement>('drops').value = String(Math.round(settings.drops * 100));
  $<HTMLInputElement>('wind').value = String(Math.round(settings.wind * 100));
  sunwhere.value = settings.sunBehindYou ? 'you' : 'sky';
  page.restyle();
  ground();
  showPose();
};
/** the scene toward a wish: what can ease (the sun's place, the amount divided, the wind) eases by k from where it was;
    the rest is set at once, and a pose is walked to by its route */
const toward = (w: Partial<Settings>, was: Settings, k: number): void => {
  const e = k * k * (3 - 2 * k);
  const mix = (a: number, b: number): number => a + (b - a) * e;
  if (w.sun) settings.sun = [mix(was.sun[0], w.sun[0]), mix(was.sun[1], w.sun[1])];
  if (w.drops !== undefined) settings.drops = mix(was.drops, w.drops);
  if (w.wind !== undefined) settings.wind = mix(was.wind, w.wind);
  for (const key of SELECTS) if (w[key]) Object.assign(settings, { [key]: w[key] });
  if (w.sunBehindYou !== undefined) settings.sunBehindYou = w.sunBehindYou;
};

// ------------------------------------------------------------------ chapters: the evening plays by itself, as a video's
// chapters do. Each is an address and how long it lasts; pressing one goes there and the evening carries on from it.
// Pause pauses it (it runs on the scene's clock); touching any other control leaves it, keeping the scene as it is.
const CHAPTERS: readonly { name: string; at: string; s: number }[] = [
  { name: 'Dusk', at: 'dusk&pose=lotus&drops=0&scope=all&onto=air', s: 16 },
  { name: 'Night', at: 'night', s: 10 },
  { name: 'Onto plants', at: 'night&scope=person&onto=plants&drops=1', s: 10 },
  { name: 'The person returns', at: 'night&scope=person&onto=plants&drops=0', s: 8 },
  { name: 'Day', at: 'day&scope=all&onto=air', s: 9 },
  { name: 'Reaching up', at: 'day&pose=reach', s: 10 },
];
const EASE = 3500;
let tour: { i: number; t0: number; from: Settings } | null = null;
const chapters = $('chapters');
const showChapter = (): void => {
  chapters.querySelectorAll('a').forEach((a, i) => {
    if (tour?.i === i) a.setAttribute('aria-current', 'step');
    else a.removeAttribute('aria-current');
  });
};
const enter = (i: number, at: number, eased = true): void => {
  const c = CHAPTERS[i];
  if (!c) return;
  const w = read(new URLSearchParams(c.at));
  tour = { i, t0: at, from: { ...settings, sun: [...settings.sun] as Settings['sun'] } };
  if (!eased) {
    toward(w, tour.from, 1);
    tour.from = { ...settings, sun: [...settings.sun] as Settings['sun'] };
  }
  if (w.pose && w.pose !== settings.pose) page.setPose(w.pose);
  showChapter();
};
const leave = (): void => {
  if (!tour) return;
  tour = null;
  showChapter();
};
CHAPTERS.forEach((c, i) => {
  const a = document.createElement('a');
  a.href = `?chapter=${i + 1}`;
  a.textContent = c.name;
  a.addEventListener('click', (e) => {
    e.preventDefault();
    if (!settings.playing) {
      page.setPlaying(true);
      showPlay();
    }
    enter(i, page.now());
  });
  chapters.append(a);
});
const step = (): void => {
  if (tour) {
    const c = CHAPTERS[tour.i];
    const t = page.now() - tour.t0;
    if (c && t >= c.s * 1000) enter((tour.i + 1) % CHAPTERS.length, page.now());
    else if (c && settings.playing && t < EASE + 100) {
      // only while it eases: then the scene and the controls are where the chapter put them
      toward(read(new URLSearchParams(c.at)), tour.from, Math.min(1, t / EASE));
      showAll();
    }
  }
  requestAnimationFrame(step);
};
// a touch on any control but Play, a pose or the sun leaves the evening where it is
for (const el of [document.querySelector('.controls'), $('poses')])
  el?.addEventListener(
    'pointerdown',
    (e) => {
      if ((e.target as HTMLElement).closest('#play')) return;
      leave();
    },
    true,
  );
// by keyboard as by pointer: a key that changes a setting (not Tab moving on, and not Play)
for (const el of [document.querySelector('.controls'), $('poses')])
  el?.addEventListener(
    'keydown',
    (e) => {
      const k = e as KeyboardEvent;
      if (k.key === 'Tab' || k.key === 'Shift' || (k.target as HTMLElement).closest('#play')) return;
      leave();
    },
    true,
  );
canvas.addEventListener('pointerdown', () => {
  if (dragging) leave();
});

// the page's own address: a still (?t=), a chapter (?chapter=3), or any settings; with none, the evening plays from Dusk
const q = new URLSearchParams(location.search);
const asked = read(q);
toward(asked, settings, 1);
const time = numberIn(q.get('t'), 0, Number.MAX_SAFE_INTEGER);
if (time !== undefined) page.hold(time);
// ?pose=standing holds a pose; ?route=lotus>standing&frame=20 holds a frame of the way between two
if (asked.pose) page.showPose({ kind: 'pose', key: asked.pose });
const [from, to] = (q.get('route') ?? '').split('>');
if (from && to) page.showPose({ kind: 'route', from, to }, numberIn(q.get('frame'), 0, Number.MAX_SAFE_INTEGER) ?? 0);
const chapterQ = Math.floor(numberIn(q.get('chapter'), 1, CHAPTERS.length) ?? 0);
const plain = [...q.keys()].every((k) => k === 'chapter');
if (chapterQ || plain) {
  const i = Math.max(0, Math.min(CHAPTERS.length - 1, (chapterQ || 1) - 1));
  page.whenBody(() => {
    enter(i, page.now(), false);
    const w = read(new URLSearchParams(CHAPTERS[i]?.at ?? ''));
    if (w.pose) page.showPose({ kind: 'pose', key: w.pose });
  });
}
page.restyle();
showPlay();
ground();
requestAnimationFrame(step);

// development only: ?bench=390x390x3 times the scene's frames at that size (the ink core's bench, until the GPU has
// finished) once the body is here, and posts them to the serving machine (scripts/phylomorph-bench.ts)
const benchQ = q.get('bench')?.split('x').map(Number);
if (benchQ && benchQ.length === 3)
  page.whenBody(() =>
    setTimeout(() => {
      const [w = 390, h = 390, dpr = 3] = benchQ;
      const r = bench([s], { w, h, dpr, frames: 40, from: page.now() });
      void fetch('/bench', { method: 'POST', body: JSON.stringify(r) });
    }, 1500),
  );

// the poses, as buttons under the view, once the body is here (after the address, so the pose it holds is the one pressed)
const poses = $('poses');
const showPose = (): void => {
  for (const b of poses.querySelectorAll('button'))
    b.setAttribute('aria-pressed', String(b.dataset['pose'] === settings.pose));
};
page.whenBody((list) => {
  poses.replaceChildren();
  for (const [k, label] of list) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.dataset['pose'] = k;
    b.addEventListener('click', () => {
      page.setPose(k);
      showPose();
    });
    poses.append(b);
  }
  showPose();
});
page.whenMissing((why) => {
  poses.replaceChildren(
    Object.assign(document.createElement('span'), { textContent: 'The body could not be loaded', title: why }),
  );
});
