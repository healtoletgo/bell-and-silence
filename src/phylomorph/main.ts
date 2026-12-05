// The page's controls for the scene: each sets one setting and asks for a frame.
import { coloursOf, palettes } from '../ink/index.ts';
import { KINDS, page } from './scene.ts';
import { SUN_AT } from './sky.ts';

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`missing #${id}`);
  return el as T;
};
const { scene: s, settings } = page;
/** Send light needs the strand, and the skin it grows from */
const sendEnabled = (): void => {
  $<HTMLButtonElement>('send').disabled = !settings.strand || settings.skin === 'hidden';
};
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
    sendEnabled();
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
  const c = coloursOf(palettes[settings.palette], settings.night).ground;
  document.documentElement.style.setProperty('--ground', `rgb(${c.join(',')})`);
  document.documentElement.dataset['day'] = String(!settings.night);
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

const check = (id: 'breathing' | 'enso' | 'strand'): void => {
  const el = $<HTMLInputElement>(id);
  el.checked = settings[id];
  el.addEventListener('change', () => {
    settings[id] = el.checked;
    sendEnabled();
    draw();
  });
};
check('breathing');
check('enso');
check('strand');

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
  draw();
});
const onto = $<HTMLSelectElement>('onto');
fill(onto, ['air', 'The air'], settings.onto);
onto.addEventListener('change', () => {
  settings.onto = onto.value as typeof settings.onto;
  draw();
});
$('send').addEventListener('click', () => page.send());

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

// the address can set the scene: ?day&palette=ember&drops=0.6&scope=person&skin=translucent&bones=ink&sun=0.7,0.3&t=9000
const q = new URLSearchParams(location.search);
// ?day, ?dusk, ?night: the sun at that time's height (?sun=u,v puts it anywhere)
for (const k of TIMES) if (q.has(k)) settings.sun = [settings.sun[0], SUN_AT[k]];
const pick = <K extends 'palette' | 'scope' | 'onto' | 'skin' | 'clothes' | 'bones'>(k: K): void => {
  const v = q.get(k);
  if (v) {
    (settings as Record<K, string>)[k] = v;
    const el = document.getElementById(k) as HTMLSelectElement | null;
    if (el) el.value = v;
  }
};
for (const k of ['palette', 'scope', 'onto', 'skin', 'clothes', 'bones'] as const) pick(k);
if (q.has('drops')) settings.drops = Number(q.get('drops'));
if (q.has('wind')) settings.wind = Number(q.get('wind'));
if (q.has('behind')) {
  settings.sunBehindYou = true;
  sunwhere.value = 'you';
}
const sunQ = q.get('sun')?.split(',').map(Number);
if (sunQ && sunQ.length === 2) settings.sun = [sunQ[0] ?? 0.3, sunQ[1] ?? 0.47];
if (q.has('t')) page.hold(Number(q.get('t')));
// ?pose=standing holds a pose; ?route=lotus>standing&frame=20 holds a frame of the way between two
const held = q.get('pose');
if (held) page.showPose({ kind: 'pose', key: held });
const [from, to] = (q.get('route') ?? '').split('>');
if (from && to) page.showPose({ kind: 'route', from, to }, Number(q.get('frame') ?? 0));
if (q.has('send')) page.sendAt(Number(q.get('send')));
page.restyle();
showPlay();
ground();
sendEnabled();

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
