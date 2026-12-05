import { body } from './body.ts';
import { garden } from './garden.ts';
import {
  airAt,
  type Colour,
  clamp,
  type Drop,
  type Frame,
  inkField,
  lamp,
  lerp,
  mix,
  type Piece,
  plus,
  quadratic,
  random,
  Scene,
  smooth,
  stretchDrop,
  type Thing,
  type Vec,
} from './ink.ts';
import { landscape, skyInk, terrain } from './landscape.ts';
import { camera, type Lighting, renderer } from './render.ts';

function element<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing the ${id} control.`);
  return node as T;
}

const stage = element<HTMLElement>('stage');
const canvas = element<HTMLCanvasElement>('ink');
const sky = element<HTMLCanvasElement>('sky');
const status = element<HTMLElement>('phase');
const motion = element<HTMLButtonElement>('motion');
const pulse = element<HTMLButtonElement>('pulse');
const split = element<HTMLButtonElement>('split');
const reset = element<HTMLButtonElement>('reset');
const motionPreference = matchMedia('(prefers-reduced-motion: reduce)');

const defaults = {
  breath: 64,
  wind: 38,
  light: 78,
  sunY: 1.78,
  behind: true,
  cohesion: 74,
  scope: 'all',
  transmission: 60,
  skin: 76,
  dissolve: 0,
  turn: 13,
  growth: 100,
  clothes: true,
  bones: false,
  tether: true,
  night: true,
  emitter: 'both',
};
const settings = { ...defaults };
const ranges = ['breath', 'wind', 'light', 'transmission', 'skin', 'dissolve', 'turn', 'growth', 'cohesion'] as const;
const switches = ['clothes', 'bones', 'tether', 'night', 'behind'] as const;
const source = element<HTMLSelectElement>('emitter');
const scope = element<HTMLSelectElement>('scope');
const plot = element<HTMLElement>('readings');
const sliderText = (key: (typeof ranges)[number], setting: number): string =>
  key === 'turn' ? `${setting}°` : `${setting}%`;

const amount = (id: string): number =>
  settings.scope === 'all' || settings.scope === id ? settings.dissolve / 100 : 0;
const wetness = (): number => settings.cohesion / 100;

function sync(): void {
  for (const key of ranges) {
    const input = element<HTMLInputElement>(key);
    const output = element<HTMLOutputElement>(`${key}-value`);
    input.value = String(settings[key]);
    output.value = sliderText(key, settings[key]);
    input.style.setProperty(
      '--fill',
      `${((settings[key] - Number(input.min)) / (Number(input.max) - Number(input.min))) * 100}%`,
    );
    input.setAttribute('aria-valuetext', output.value);
  }
  for (const key of switches) element<HTMLInputElement>(key).checked = settings[key];
  source.value = settings.emitter;
  scope.value = settings.scope;
  pulse.disabled = !settings.tether;
  split.disabled = settings.emitter === 'none';
  stage.dataset['night'] = String(settings.night);
}

let running = !motionPreference.matches;
let time = motionPreference.matches ? 1_550 : 0;
let pulseAt = Number.NEGATIVE_INFINITY;
let splitAt = Number.NEGATIVE_INFINITY;
let current: number | undefined;
let pending = 0;
let seen = true;
let paint: ReturnType<typeof renderer>;
const paintSky = landscape(sky);

const figure = body();
const plants = garden();
const scene = new Scene();
scene.add('body', (frame) =>
  figure(frame, {
    turn: (settings.turn * Math.PI) / 180,
    opacity: settings.skin / 100,
    bones: settings.bones,
    clothes: settings.clothes,
    transmission: settings.transmission / 100,
    dissolve: amount('body'),
    cohesion: wetness(),
    night: settings.night,
  }),
);
scene.add('garden', (frame) =>
  plants(frame, {
    transmission: settings.transmission / 100,
    amount: settings.growth / 100,
    dissolve: amount('plants'),
    cohesion: wetness(),
  }),
);
const hills = terrain();
const skyScene = skyInk();
scene.add('hills', (frame) => hills(frame, settings.night, amount('hills'), wetness()));
scene.add('sky', (frame) => skyScene(frame, sun().position, settings.night, amount('sun'), wetness()));

const warm: Colour = [0.93, 0.78, 0.52];
const randomInk = random(21137);
const flight = Array.from({ length: 9 }, () => ({
  x: randomInk() - 0.5,
  y: randomInk(),
  size: randomInk(),
  phase: randomInk(),
}));

function shed(frame: Frame, from: Vec, age: number, side: number, colour: Colour, opacity: number): Drop[] {
  const wind = airAt(frame, from);
  return flight.flatMap(({ x, y, size, phase }) => {
    const u = (age - phase * 0.24) * (0.8 + 0.23 * y);
    if (u <= 0 || u >= 1) return [];
    const launch = smooth(0, 0.66, u);
    const p = plus(from, [
      side * (0.06 + y * 0.21) * launch + (x * 0.42 + wind[0] * 0.36) * u * u,
      (0.19 + y * 0.35) * launch + wind[1] * u * 0.7,
      0,
    ]);
    const radius = (0.013 + size * 0.014) * (1 - u * 0.47);
    const weight = smooth(-0.015, 0.095, u) * (1 - smooth(0.65, 1, u));
    const neck = (0.29 + wetness() * 0.22) * (1 - smooth(0.1, 0.38, u));
    return stretchDrop({ point: p, radius, weight, colour, opacity }, from, neck);
  });
}

scene.add('ink', (frame, place, ink): Thing => {
  const hand = place('body', 'hand');
  const flower = place('garden', 'flowerEdge');
  if (!hand || !flower) return { pieces: [] };
  const flesh = ink('body', 'hand');
  const petal = ink('garden', 'flowerEdge');
  const skinColour = flesh?.colour ?? warm;
  const flowerColour = petal?.colour ?? warm;
  const pieces: Piece[] = [];
  const drops: Drop[] = [];
  const air = airAt(frame, [0.12, 1, 0]);
  const path = (u: number): Vec => quadratic(hand, [0.25 + air[0] * 0.16, 0.69 + frame.breath * 0.17, 0.62], flower, u);
  if (settings.tether) {
    const breakup = smooth(0.04, 1, amount('ink'));
    const n = 60;
    const points = Array.from({ length: n }, (_, i) => path(i / (n - 1)));
    for (const [i, p] of points.entries()) {
      const u = i / (n - 1);
      const next = points[i === n - 1 ? i - 1 : i + 1] ?? p;
      const spacing = Math.hypot(next[0] - p[0], next[1] - p[1]);
      const bend = (0.16 + 0.14 * Math.sin(i * 1.7)) * breakup;
      drops.push({
        point: plus(p, [
          air[0] * bend + Math.sin(i * 2.8) * breakup * 0.13,
          bend * (0.8 + Math.cos(i * 5.5) * 0.78),
          0,
        ]),
        radius:
          spacing * 0.7 * (0.95 + 0.12 * Math.sin(u * Math.PI)) + breakup * (0.004 + 0.007 * Math.sin(i * 2.1) ** 2),
        weight: 0.92,
        colour: lerp(skinColour, flowerColour, smooth(0, 1, u)),
        opacity: mix(flesh?.opacity ?? 1, petal?.opacity ?? 1, u),
      });
    }

    // A send contributes light only. Neither the strand nor the emitted drop field changes.
    const travel = (frame.time - pulseAt) / 1270;
    if (travel >= 0 && travel < 1.34) {
      const addLight = (p: Vec, radius: number, strength: number): void => {
        if (strength > 0.002)
          pieces.push({ shape: lamp(plus(p, [0, 0, 0.18]), radius, strength), material: { colour: warm } });
      };
      if (motionPreference.matches) {
        const envelope = Math.sin(Math.PI * clamp(travel));
        addLight(hand, 0.24, envelope * (1 - travel) * 0.5);
        addLight(flower, 0.29, envelope * travel * 0.58);
      } else {
        const leading = smooth(0, 1, travel);
        const tail = smooth(0, 1, travel - 0.12);
        const visible = smooth(0, 0.12, travel) * (1 - smooth(0.7, 1.02, travel));
        addLight(path(leading), 0.19, visible * 0.46);
        addLight(path(tail), 0.24, visible * 0.24);
        const arrival = smooth(0.81, 0.98, travel) * (1 - smooth(0.98, 1.34, travel));
        addLight(flower, 0.18 + 0.18 * smooth(0.85, 1.34, travel), arrival * 0.45);
      }
    }
  }
  const manual = (frame.time - splitAt) / 1580;
  const natural = settings.breath > 0 ? ((frame.time % 7500) - 3500) / 1580 : -1;
  const release = manual >= 0 && manual < 1.52 ? manual : natural;
  if (settings.emitter === 'hand' || settings.emitter === 'both') {
    drops.push(...shed(frame, hand, release, 1, skinColour, flesh?.opacity ?? 1));
  }
  if (settings.emitter === 'flower' || settings.emitter === 'both') {
    drops.push(...shed(frame, flower, release - 0.13, -0.66, flowerColour, petal?.opacity ?? 1));
  }
  pieces.push({
    shape: inkField(drops, 0.53, wetness()),
    material: {
      colour: skinColour,
      glow: 0.29,
      opacity: 0.88,
      transmission: settings.transmission / 100,
      tint: [0.81, 0.89, 0.73],
    },
  });
  return { pieces };
});

function sun(): Lighting {
  const angle = settings.light / 100;
  return {
    position: [-1.49 + 2.98 * angle, settings.sunY, settings.behind ? -0.92 : 0.88],
    colour: settings.night ? [1, 0.75, 0.43] : [1, 0.83, 0.57],
    ambient: settings.night ? 0.49 : 0.55,
    intensity: (settings.night ? 0.77 : 0.86) * (1 - 0.26 * amount('sun')),
    behind: settings.behind ? 0.95 : 0.05,
  };
}

function draw(): void {
  const bounds = stage.getBoundingClientRect();
  if (!bounds.width || !bounds.height) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 1.65);
  const width = Math.round(bounds.width * dpr);
  const height = Math.round(bounds.height * dpr);
  if (canvas.width !== width || canvas.height !== height) {
    sky.width = canvas.width = width;
    sky.height = canvas.height = height;
  }
  const view = camera(width, height);
  const lighting = sun();
  const t = (time / 1000) % 7.5;
  const inBreath = smooth(0, 3, t);
  const out = smooth(3.5, 7.0, t);
  const breathDepth = settings.breath / 100;
  const fill = inBreath * (1 - out);
  const lightActive = time - pulseAt < 1700;
  const air = settings.wind / 100;
  const frame = {
    time,
    breath: breathDepth * fill,
    out: breathDepth > 0 ? out : 0,
    wind: air * (0.82 + fill * 0.18),
  };
  paintSky(view, lighting, settings.night, amount('sun'));
  paint(scene.sample(frame), view, lighting);
  const phase = breathDepth === 0 ? 'Breath off' : t < 3 ? 'Inhale' : t < 3.5 || t > 7 ? 'Rest' : 'Exhale';
  if (status.textContent !== phase) status.textContent = phase;
  plot.style.setProperty('--breath', String(breathDepth * fill));
  plot.style.setProperty('--air', String(frame.wind));
  pulse.dataset['active'] = String(lightActive);
}

function wake(): void {
  if (pending === 0 && seen && !document.hidden) pending = requestAnimationFrame(tick);
}

function tick(now: number): void {
  pending = 0;
  if (running && current !== undefined) time += Math.min(now - current, 65);
  current = now;
  draw();
  if (running) wake();
}

function setRunning(value: boolean): void {
  running = value;
  current = undefined;
  motion.textContent = value ? 'Pause' : 'Play';
  wake();
}

function redraw(): void {
  if (running && !document.hidden) wake();
  else draw();
}

function bind(): void {
  for (const key of ranges) {
    element<HTMLInputElement>(key).addEventListener('input', (event) => {
      settings[key] = Number((event.currentTarget as HTMLInputElement).value);
      sync();
      redraw();
    });
  }
  for (const key of switches) {
    element<HTMLInputElement>(key).addEventListener('change', (event) => {
      settings[key] = (event.currentTarget as HTMLInputElement).checked;
      sync();
      redraw();
    });
  }
  source.addEventListener('change', () => {
    settings.emitter = source.value;
    sync();
    redraw();
  });
  scope.addEventListener('change', () => {
    settings.scope = scope.value;
    redraw();
  });
  motion.addEventListener('click', () => setRunning(!running));
  reset.addEventListener('click', () => {
    Object.assign(settings, defaults);
    pulseAt = Number.NEGATIVE_INFINITY;
    splitAt = Number.NEGATIVE_INFINITY;
    time = motionPreference.matches ? 1_550 : 0;
    sync();
    setRunning(!motionPreference.matches);
    redraw();
  });
  pulse.addEventListener('click', () => {
    // While paused, preview a still frame partway through the send.
    pulseAt = time - (running ? 0 : 550);
    redraw();
  });
  split.addEventListener('click', () => {
    splitAt = time - (running ? 0 : 490);
    redraw();
  });
  motionPreference.addEventListener('change', (event) => setRunning(!event.matches));
  let drag: { kind: 'sun' | 'turn'; x: number; turn: number } | undefined;
  const pointInScene = (event: PointerEvent): Vec => {
    const r = canvas.getBoundingClientRect();
    const view = camera(r.width, r.height);
    return [
      view.cx + view.x * ((2 * (event.clientX - r.left)) / r.width - 1),
      view.cy + view.y * (1 - (2 * (event.clientY - r.top)) / r.height),
      0,
    ];
  };
  const overSun = (p: Vec): boolean => {
    const at = sun().position;
    return Math.hypot(p[0] - at[0], p[1] - at[1]) < 0.21;
  };
  canvas.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    drag = { kind: overSun(pointInScene(event)) ? 'sun' : 'turn', x: event.clientX, turn: settings.turn };
    canvas.setPointerCapture(event.pointerId);
    stage.dataset['dragging'] = 'true';
  });
  canvas.addEventListener('pointermove', (event) => {
    const p = pointInScene(event);
    stage.dataset['sunHover'] = String(overSun(p));
    if (!drag) return;
    if (drag.kind === 'sun') {
      settings.light = Math.round(clamp((p[0] + 1.49) / 2.98) * 100);
      settings.sunY = clamp(p[1], 0.67, 2.0);
    } else {
      settings.turn = Math.round(clamp(drag.turn + (event.clientX - drag.x) * 0.54, -180, 180));
    }
    sync();
    redraw();
  });
  const release = (): void => {
    drag = undefined;
    stage.dataset['dragging'] = 'false';
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  document.addEventListener('visibilitychange', () => {
    current = undefined;
    wake();
  });
  const resize = new ResizeObserver(redraw);
  resize.observe(stage);
  const intersection = new IntersectionObserver(([entry]) => {
    seen = Boolean(entry?.isIntersecting);
    current = undefined;
    wake();
  });
  intersection.observe(stage);
}

function report(error: unknown): void {
  const message = element<HTMLElement>('message');
  message.hidden = false;
  message.textContent = error instanceof Error ? error.message : 'Could not draw this scene.';
  stage.dataset['ready'] = 'false';
}

try {
  paint = renderer(canvas);
  bind();
  sync();
  draw();
  setRunning(running);
  stage.dataset['ready'] = 'true';
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    setRunning(false);
    report(new Error('The graphics context was interrupted. The scene will return when it is available.'));
  });
  canvas.addEventListener('webglcontextrestored', () => {
    try {
      paint = renderer(canvas);
      element<HTMLElement>('message').hidden = true;
      stage.dataset['ready'] = 'true';
      wake();
    } catch (error) {
      report(error);
    }
  });
} catch (error) {
  report(error);
}
