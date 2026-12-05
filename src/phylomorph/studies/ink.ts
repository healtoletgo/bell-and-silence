import {
  bloom,
  confirm,
  type Drop,
  type DropOptions,
  divide,
  drop,
  type Frame,
  gather,
  grey,
  hash01,
  hex,
  lay,
  lean,
  lock,
  type Material,
  noise,
  type Palette,
  type Point,
  palettes,
  type Scene,
  settle,
  soak,
  stroke,
  swell,
  TAU,
  turn,
  warm,
} from '../../ink/index.ts';
import { airAt, blade, grass, land, ridge } from '../nature.ts';
import { canvas, choice, demo, ground, phase, point, press, pulse, reduced, size, slider } from './study.ts';

const parent = (id: string) => document.getElementById(id) as HTMLElement;
const mat = { glow: 0.4 } satisfies Material;
const gold = { warmth: 0.85 };
type Drops = (f: Frame) => readonly Drop[];
type Source = (f: Frame) => { at: Point; radius: number; strength: number };

function light(s: Scene, source: Source, depth = 1, sign = 1): void {
  s.add({
    at: (f) => {
      const [x, y] = source(f).at;
      return { box: [x / f.w, y / f.h] };
    },
    depth,
    light: (f) => ({ ...source(f), sign }),
  });
}

function card(group: string, id: string, name: string, build: (s: Scene) => void, options = {}): Scene {
  canvas(parent(group), id, name);
  return demo(id, build, options);
}

function mark(f: Frame, x = 0.5, y = 0.5, r = 0.12, options: DropOptions = gold): Drop {
  return drop(f.w * x, f.h * y, (size(f) * r) ** 2, options);
}

function circle(f: Frame, at = point(f, 0.5, 0.5), r = size(f) * 0.26, count = 28): Point[] {
  return Array.from({ length: count }, (_, i) => {
    const a = TAU * (i / (count - 1));
    return [at[0] + Math.sin(a) * r, at[1] - Math.cos(a) * r];
  });
}

const spread = (f: Frame) => circle(f, undefined, size(f) * 0.27, 9).slice(0, -1);
const base = (f: Frame) => mark(f, 0.5, 0.5, 0.115);
const groupInk = (s: Scene, drops: Drops, material: Material = mat) => s.add({ depth: 0, material, drops });

function continuum(s: Scene, palette: Palette = palettes.gilded, night = true): void {
  s.set({ palette, night });
  groupInk(s, (f) => {
    ground(s, f);
    const k = f.still ? 0.6 : phase(f, 9500);
    const origin = point(f, 0.5, 0.49);
    const outline = stroke(
      circle(f, origin, size(f) * 0.3, 40).slice(1, -2),
      (j) => size(f) * (0.004 + 0.01 * Math.sin(Math.PI * j)),
    );
    const scatter = (amount: number) =>
      divide(warm(outline, 0.84), {
        amount,
        number: 142,
        radius: size(f) * 0.012,
        budget: 50,
        drift: (x, y) => [(x - origin[0]) * 0.7, (y - origin[1]) * 0.7],
        still: f.still,
      });
    if (k < 0.26) return gather(scatter(1), origin, k / 0.26, f);
    if (k < 0.64) {
      const time = (k - 0.26) / 0.38;
      const source = outline.map((d) => ({ ...d, x: origin[0], y: origin[1], warmth: 0.84 }));
      const places = outline.map((d): Point => [d.x, d.y]);
      return settle(source, places, time, f, 0.57);
    }
    return scatter((k - 0.64) / 0.36);
  });
}

demo('continuum', continuum);
for (const [key, palette] of Object.entries(palettes)) {
  for (const night of [false, true]) {
    const name = `${palette.name} · ${night ? 'Night' : 'Day'}`;
    card('palettes', `${key}-${night}`, name, (s) => continuum(s, palette, night));
  }
}
card('media', 'merging', 'Ink merges', (s) =>
  groupInk(s, (f) => {
    const x = 0.16 - pulse(f) * 0.12;
    return [mark(f, 0.5 - x, 0.5, 0.19), mark(f, 0.5 + x, 0.5, 0.15)];
  }),
);
card('media', 'depth-example', 'Ink at different depths', (s) => {
  s.add({ depth: -2, drops: (f) => [mark(f, 0.2 + pulse(f) * 0.6, 0.5, 0.19)] });
  groupInk(s, (f) => [mark(f, 0.43, 0.52, 0.17), mark(f, 0.56, 0.52, 0.14)]);
  light(s, (f) => ({ at: point(f, 0.78 - pulse(f) * 0.56, 0.38), radius: size(f) * 0.38, strength: 0.65 }), 2);
});
card('media', 'light-example', 'Light adds', (s) => {
  for (const i of [-1, 0, 1])
    light(s, (f) => ({
      at: point(f, 0.5 + i * (0.22 - 0.16 * pulse(f)), 0.44 + i * 0.07),
      radius: size(f) * 0.36,
      strength: 0.52,
    }));
});
card('media', 'shade-example', 'Shade subtracts', (s) => {
  groupInk(s, (f) => [base(f)], { glow: 1 });
  light(s, (f) => ({ at: point(f, 0.5 + 0.27 * (1 - pulse(f)), 0.5), radius: size(f) * 0.72, strength: 0.65 }), 2, -1);
});

type Drawing = (s: Scene) => void;
const ink =
  (draw: (f: Frame, k: number) => readonly Drop[]): Drawing =>
  (s) => {
    groupInk(s, (f) => draw(f, f.still ? 0.58 : pulse(f)));
  };
const arc = (f: Frame) => stroke(circle(f).slice(0, 20), () => size(f) * 0.009, gold);
const send: Drawing = (s) => {
  groupInk(s, (f) => [mark(f, 0.22, 0.5, 0.1), mark(f, 0.78, 0.5, 0.1)]);
  light(s, (f) => {
    const k = phase(f, 3000);
    return {
      at: point(f, f.still ? 0.78 : 0.22 + 0.56 * k, 0.5),
      radius: size(f) * (0.16 + 0.3 * k ** 4),
      strength: Math.sin(k * Math.PI) * 0.94,
    };
  });
};
const sparkle: Drawing = (s) => {
  groupInk(s, (f) => [base(f)]);
  for (let j = 0; j < 6; j++) {
    light(s, (f) => {
      const a = (j * TAU) / 6;
      return {
        at: point(f, 0.5 + Math.cos(a) * 0.13, 0.5 + Math.sin(a) * 0.27),
        radius: size(f) * 0.16,
        strength: f.still ? 0.2 : noise(381, j, f.t, 700) ** 2,
      };
    });
  }
};
const burst: Drawing = (s) => {
  groupInk(s, (f) => [base(f)]);
  light(s, (f) => ({ at: point(f, 0.5, 0.5), ...bloom(base(f), phase(f, 2200), f) }));
};
const verbs: Record<string, Drawing> = {
  Lay: ink((f, k) => lay(arc(f), k)),
  Confirm: ink((f, k) => confirm([mark(f, 0.5, 0.5, 0.13, { ...gold, weight: 0.26 })], k)),
  Warm: ink((f, k) => warm([mark(f, 0.5, 0.5, 0.16, { warmth: 0 })], k)),
  Bloom: burst,
  Gather: ink((f, k) => gather(divide(base(f), spread(f), 1, f), point(f, 0.5, 0.5), k, f)),
  Divide: ink((f, k) => divide(base(f), spread(f), k, f)),
  'Send and receive': send,
  Turn: ink((f) => turn(arc(f), point(f, 0.5, 0.5), phase(f), f)),
  Lean: ink((f, k) => lean(arc(f), [size(f) * 0.48, -size(f) * 0.14], k, (d) => Math.max(0, d.x / f.w - 0.3), f)),
  Swell: ink((f, k) => swell([base(f)], k, 0.24, point(f, 0.5, 0.5), f)),
  Entrain: ink((f, k) => [
    mark(f, 0.3, 0.5, 0.11 + 0.04 * Math.sin(TAU * phase(f, 2200))),
    mark(f, 0.7, 0.5, 0.11 + 0.04 * Math.sin(TAU * lock(phase(f, 2900), phase(f, 2200), k))),
  ]),
  Glint: sparkle,
  Settle: ink((f, k) => {
    const places = spread(f);
    return settle(
      places.map((_, i) => mark(f, 0.14 + 0.72 * hash01(i * 17 + 43), 0.65, 0.042)),
      places,
      k,
      f,
    );
  }),
  Soak: ink((f, k) => soak(arc(f), k)),
  Grey: ink((f, k) => grey([base(f)], k)),
};
for (const [i, [name, draw]] of Object.entries(verbs).entries()) card('verbs-grid', `verb-${i}`, name, draw);
const verbsFor = (name: string): Drawing => verbs[name] ?? send;
const states: [string, Drawing][] = [
  ['Idle', ink((f, k) => swell([mark(f, 0.5, 0.5, 0.11, { warmth: 0.18 })], k, 0.1, point(f, 0.5, 0.5), f))],
  ['Listening', verbsFor('Turn')],
  ['Sending', send],
  ['Waiting', ink((f, k) => lean(arc(f), [size(f) * 0.19, 0], k, () => 1, f))],
  [
    'Receiving',
    (s) => {
      groupInk(s, (f) => [base(f)]);
      for (const edge of [0, 1])
        light(s, (f) => {
          const k = phase(f, 3500);
          return {
            at: point(f, f.still ? 0.5 : edge + (0.5 - edge) * k, 0.5),
            radius: size(f) * 0.4,
            strength: k * 0.7,
          };
        });
    },
  ],
  [
    'Heard',
    (s) => {
      groupInk(s, (f) => {
        const k = f.still ? 1 : phase(f);
        const path = Array.from({ length: 32 }, (_, i): Point => {
          const a = i * 0.4;
          return [f.w / 2 + Math.cos(a) * i * size(f) * 0.008, f.h / 2 + Math.sin(a) * i * size(f) * 0.008];
        });
        return warm(
          lay(
            stroke(path, () => size(f) * 0.009),
            k,
          ),
          k,
        );
      });
    },
  ],
  ['Unheard', verbsFor('Soak')],
  ['Gathering', verbsFor('Gather')],
  ['Joined', sparkle],
  ['Syncing', send],
  ['Refused', ink((f, k) => soak(grey(divide(base(f), spread(f), k, f), 1), k * 0.8))],
  ['Error', ink((f, k) => soak(lay(arc(f), 1), k * 0.77))],
  ['Lost', ink((f, k) => grey(warm([base(f)], 1 - k), k))],
  [
    'Offline',
    (s) => {
      groupInk(s, (f) => [mark(f, 0.5, 0.5, 0.13, { warmth: 0.2 })]);
      for (const edge of [0, 1])
        light(s, (f) => ({ at: point(f, edge, 0.5), radius: size(f) * 0.88, strength: 0.8 }), 2, -1);
    },
  ],
];
for (const [i, [name, draw]] of states.entries()) card('states-grid', `state-${i}`, name, draw);

let grammar = 0.42;
function device(s: Scene, sendsFirst: boolean, sync = false): void {
  groupInk(s, (f) => {
    const k = sync ? pulse(f, 2800) : grammar;
    const radius = 0.1 + 0.035 * (sync ? k : Math.max(0, k - 0.6) * 2.5);
    const pieces = k > 0.62 ? lay(arc(f), (k - 0.62) / 0.3) : [];
    return [mark(f, 0.5, 0.5, radius), ...pieces];
  });
  light(s, (f) => {
    const k = sync ? phase(f, 2800) : grammar;
    const at =
      f.still || sync
        ? 0.5
        : sendsFirst
          ? Math.max(0.5, Math.min(1, k * 2))
          : Math.min(0.5, Math.max(0, (k - 0.48) * 2.7));
    const strength = sync ? 0.35 + pulse(f, 2800) * 0.4 : Math.max(0, 1 - Math.abs(k - 0.49) / 0.33);
    return { at: point(f, at, 0.5), radius: size(f) * 0.4, strength };
  });
}
const leader = card('devices', 'leader', 'Leader', (s) => device(s, true), { live: false });
const follower = card('devices', 'follower', 'Follower', (s) => device(s, false), { live: false });
const lanes = demo(
  'grammar-lanes',
  (s) => {
    s.add({
      material: { lit: 0 },
      drops: (f) => {
        const rows = [
          [0.06, 0.48, 0.72],
          [0.48, 0.65, 0.72, 0.94],
        ];
        return rows.flatMap((events, i) => {
          const y = 0.33 + i * 0.34;
          return [
            ...stroke([point(f, 0.04, y), point(f, 0.96, y)], () => 0.78, { weight: 0.64 }),
            ...events.map((x) => drop(f.w * x, f.h * y, 13, { warmth: x < grammar ? 0.9 : 0 })),
          ];
        });
      },
    });
    s.add({
      depth: 0.2,
      material: { lit: 0, glow: 0.35 },
      drops: (f) => stroke([point(f, grammar, 0.14), point(f, grammar, 0.86)], () => 0.6, { warmth: 0.9 }),
    });
  },
  { live: false },
);
card('sync', 'sync-a', 'Device A', (s) => device(s, true, true));
card('sync', 'sync-b', 'Device B', (s) => device(s, false, true));
const setGrammar = (v: number): void => {
  grammar = v;
  (parent('grammar-time') as HTMLInputElement).valueAsNumber = v;
  parent('grammar-stage').textContent =
    v < 0.27 ? 'Lay' : v < 0.52 ? 'Send' : v < 0.66 ? 'Receive' : v < 0.9 ? 'Settle' : 'Together';
  leader.draw();
  follower.draw();
  lanes.draw();
};
let grammarRun = 0;
const playButton = parent('grammar-play');
function stopGrammar(): void {
  cancelAnimationFrame(grammarRun);
  grammarRun = 0;
  playButton.textContent = 'Play';
  playButton.setAttribute('aria-pressed', 'false');
}
slider('grammar-time', (v) => {
  stopGrammar();
  setGrammar(v);
});
press('grammar-play', () => {
  if (grammarRun) {
    stopGrammar();
    return;
  }
  const start = performance.now() - (grammar < 1 ? grammar : 0) * 9000;
  const step = (now: number): void => {
    const raw = Math.min(1, (now - start) / 9000);
    const k = reduced.matches ? Math.floor(raw * 5) / 5 : raw;
    setGrammar(k);
    if (k < 1) grammarRun = requestAnimationFrame(step);
    else stopGrammar();
  };
  playButton.textContent = 'Pause';
  playButton.setAttribute('aria-pressed', 'true');
  grammarRun = requestAnimationFrame(step);
});

card('parts-grid', 'parts', 'Bud, veins, eye and moon', (s) => {
  const whole = groupInk(s, (f) => [base(f)]);
  s.add({
    whole,
    grown: true,
    at: { drop: 0, angle: -0.65, share: 0.85 },
    drops: (f) => [drop(size(f) * 0.06, -size(f) * 0.06, (size(f) * 0.09) ** 2, { warmth: 1 })],
  });
  for (let i = 0; i < 3; i++) {
    s.add({
      whole,
      depth: 0.2,
      at: { drop: 0, angle: 2 + i * 0.65, share: 0.66 },
      drops: (f) => [drop(0, 0, (size(f) * 0.016) ** 2, { warmth: 1 })],
    });
  }
  s.add({
    whole,
    depth: 2,
    at: { drop: 0, angle: 0, share: 0 },
    light: (f) => ({ radius: size(f) * 0.18, strength: 0.6 }),
  });
  s.add({
    whole,
    at: (f) => ({ drop: 0, angle: f.still ? 0.8 : phase(f, 7000) * TAU, share: 2.35 }),
    depth: -1,
    drops: (f) => [drop(0, 0, (size(f) * 0.045) ** 2)],
  });
});
let profile = 'plain';
let far = false;
let ended = false;
let sent = -Infinity;
const linePath = (f: Frame): Point[] => [
  point(f, far ? 0.13 : 0.25, 0.42),
  point(f, 0.5, profile === 'vine' ? 0.81 : 0.55),
  point(f, far ? 0.87 : 0.75, 0.42),
];
const lineScene = card('parts-grid', 'strand', 'A strand with two ends', (s) => {
  groupInk(s, (f) => {
    const path = linePath(f);
    const ends = [path[0], path[2]].map((p) => drop(p?.[0] ?? 0, p?.[1] ?? 0, (size(f) * 0.079) ** 2, gold));
    const width = (u: number): number =>
      size(f) * (profile === 'vine' ? 0.012 * Math.sin(Math.PI * u) : profile === 'cord' ? 0.014 : 0.006);
    return ended ? ends : [...ends, ...stroke(path, width, gold)];
  });
  light(s, (f) => {
    const path = linePath(f);
    const k = Math.max(0, Math.min(1, (performance.now() - sent) / 1100));
    const i = k < 0.5 ? 0 : 1;
    const a = path[i] ?? [0, 0];
    const b = path[i + 1] ?? a;
    const u = k * 2 - i;
    return {
      at: f.still ? (path[2] ?? b) : [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u],
      radius: size(f) * 0.24,
      strength: Math.sin(k * Math.PI),
    };
  });
});
choice('profile', (v) => {
  profile = v;
  lineScene.draw();
});
press('distance', () => {
  far = !far;
  parent('distance').setAttribute('aria-pressed', String(far));
});
press('send', () => {
  sent = performance.now();
});
press('end-line', () => {
  ended = !ended;
  parent('end-line').setAttribute('aria-pressed', String(ended));
});
const zoomScene = card(
  'parts-grid',
  'zoom-example',
  'A practice and its parts',
  (s) => {
    const whole = groupInk(s, (f) => [mark(f, 0.5, 0.5, 0.11)]);
    const part = s.add({
      whole,
      at: { drop: 0, angle: -0.3, share: 1.6 },
      drops: (f) => [drop(0, 0, (size(f) * 0.06) ** 2, gold)],
    });
    s.add({ whole: part, at: { drop: 0, angle: 1.1, share: 1.35 }, drops: (f) => [drop(0, 0, (size(f) * 0.04) ** 2)] });
    press('zoom', () => {
      const button = parent('zoom');
      const zoomed = button.getAttribute('aria-pressed') !== 'true';
      button.textContent = zoomed ? 'Go back' : 'Go in';
      button.setAttribute('aria-pressed', String(zoomed));
      s.zoom(zoomed ? part : null, zoomed ? 1 : 0);
    });
  },
  { live: false },
);
zoomScene.draw();

for (const leaves of [false, true])
  card(
    'plant-forms',
    leaves ? 'ink-leaf' : 'ink-stem',
    leaves ? 'Leaves grow from a node' : 'A stem laid from the base',
    (s) => {
      groupInk(
        s,
        (f) => {
          const r = point(f, 0.5, 0.88);
          const h = size(f) * 0.65;
          const stem = blade(r, h, size(f) * 0.12, 0);
          if (!leaves)
            return lay(
              stroke(stem, () => size(f) * 0.01),
              f.still ? 1 : pulse(f),
            );
          const node = stem[5] ?? r;
          return [
            ...stroke(stem, () => size(f) * 0.008),
            ...[-1, 1].flatMap((sign) =>
              lay(
                stroke(
                  [node, [node[0] + sign * h * 0.45, node[1] - h * 0.28]],
                  (k) => h * Math.sin(k * Math.PI) * 0.055,
                ),
                f.still ? 1 : pulse(f),
              ),
            ),
          ];
        },
        { colour: hex('#91ac71'), translucency: 0.8 },
      );
    },
  );

let pausedAt: number | undefined;
let begin = performance.now();
let spreadDepth = false;
const spaceClock = () => pausedAt ?? performance.now() - begin;
const space = demo(
  'space-ink',
  (s) => {
    for (let i = 0; i < 3; i++) {
      s.add({
        depth: () => -i * (spreadDepth ? 2.4 : 0.65) - 0.5,
        material: { colour: hex(['#395145', '#638178', '#82969b'][i] ?? '#395145') },
        drops: (f) =>
          land(ridge(541, i, f.w, f.h * (0.78 - i * 0.145), f.h * (0.11 + pulse(f, 8000) * 0.014)), f.w, f.h),
      });
    }
    for (const x of [0.18, 0.83])
      groupInk(
        s,
        (f) =>
          grass(421, String(x), point(f, x, 0.99), size(f) * 0.39, 8, (lag) =>
            airAt({ wind: 0.4, out: pulse(f) * 0.5, t: f.t }, x * f.w, f.w, lag),
          ),
        { colour: hex('#789d64') },
      );
    light(s, (f) => ({ at: point(f, 0.69, 0.37), radius: size(f) * 0.63, strength: 0.56 }), -2);
    s.add({
      depth: 3,
      material: mat,
      drops: (f) => {
        const remain = Math.max(0, Math.ceil((120000 - f.t) / 1000));
        const saying = `Breathe with the hills · ${Math.floor(remain / 60)}:${String(remain % 60).padStart(2, '0')} left`;
        const status = parent('space-status');
        if (status.textContent !== saying) status.textContent = saying;
        return lay(
          stroke(circle(f, point(f, 0.5, 0.4), size(f) * 0.19), () => size(f) * 0.006, gold),
          remain / 120,
        );
      },
    });
  },
  { clock: spaceClock },
);
press('space-pause', () => {
  if (pausedAt === undefined) pausedAt = spaceClock();
  else {
    begin = performance.now() - pausedAt;
    pausedAt = undefined;
  }
  parent('space-pause').textContent = pausedAt === undefined ? 'Pause' : 'Resume';
  space.draw();
});
press('space-reset', () => {
  begin = performance.now();
  pausedAt = undefined;
  parent('space-pause').textContent = 'Pause';
  space.draw();
});
press('space-depth', () => {
  spreadDepth = !spreadDepth;
  parent('space-depth').setAttribute('aria-pressed', String(spreadDepth));
  space.draw();
});

for (const still of [false, true])
  card('motion-grid', `motion-${still}`, still ? 'Reduced motion' : 'Full motion', (s) =>
    groupInk(s, (f) => {
      const input = divide(base(f), spread(f), 1, { still: false });
      return gather(input, point(f, 0.5, 0.5), pulse(f), { still: still || f.still });
    }),
  );

const contrast = ['Expected', 'Confirmed', 'Joined', 'Grey', 'Soaking', 'Unreachable'];
for (const greyScale of [false, true]) {
  contrast.forEach((name, i) => {
    card(
      'contrast-grid',
      `contrast-${i}-${greyScale}`,
      `${name}${greyScale ? ' · Grey scale' : ''}`,
      (s) => {
        if (greyScale) s.canvas.style.filter = 'grayscale(1)';
        groupInk(
          s,
          (f) => [
            drop(f.w / 2, f.h / 2, (size(f) * 0.21) ** 2, {
              warmth: i === 5 ? 0.4 : 1,
              weight: i === 0 ? 0.38 : i === 4 ? 0.16 : 1,
              grey: i === 3 ? 1 : 0,
            }),
          ],
          { glow: i === 1 || i === 2 ? 0.7 : 0 },
        );
        if (i === 5) light(s, (f) => ({ at: point(f, 0.5, 0.5), radius: size(f) * 0.45, strength: 0.64 }), 2, -1);
      },
      { live: false },
    );
  });
}
card('across-grid', 'bell', 'A bell in the sky', (s) => {
  groupInk(s, (f) => [mark(f, 0.5, 0.55, 0.078)]);
  light(s, (f) => ({ at: point(f, 0.5, 0.55), ...bloom(base(f), phase(f, 2700), f) }));
});
card('across-grid', 'stars', 'Stars at depth', (s) => {
  for (let i = 0; i < 28; i++) {
    const seed = 18 + i * 8;
    light(
      s,
      (f) => ({
        at: point(f, hash01(seed), hash01(seed + 3)),
        radius: size(f) * (0.018 + 0.041 * hash01(seed + 5)),
        strength: f.still ? 0.38 : 0.2 + 0.65 * noise(seed, i, f.t, 2200),
      }),
      (i % 3) - 2,
    );
  }
});
card('across-grid', 'earth', 'The breathing earth', verbsFor('Swell'));
card('across-grid', 'timeline', 'A timeline', (s) => {
  groupInk(s, (f) => [
    ...stroke([point(f, 0.07, 0.5), point(f, 0.93, 0.5)], () => size(f) * 0.006, { weight: 0.52 }),
    ...[0.14, 0.22, 0.38, 0.54, 0.66, 0.82].map((x, i) =>
      drop(f.w * x, f.h * 0.5, (size(f) * (i === 3 ? 0.061 : 0.04)) ** 2, { warmth: 1, weight: i > 3 ? 0.28 : 1 }),
    ),
  ]);
  light(s, (f) => ({ at: point(f, 0.54, 0.5), radius: size(f) * 0.34, strength: 0.46 }));
});
