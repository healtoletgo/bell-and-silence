import {
  bloom,
  breath,
  type Drop,
  divide,
  drop,
  type Frame,
  hex,
  type Material,
  type Point,
  type Scene,
  stroke,
  styles,
  swell,
} from '../../ink/index.ts';
import {
  boneEnd,
  type Clip,
  fk,
  framesOf,
  hasClip,
  heartOf,
  inkOf,
  type Layer,
  poseOf,
  REGIONS,
  readBody,
  type Skeleton,
  seen,
  skinned,
  type View,
} from '../body.ts';
import { canvas, choice, demo, ground, point, press, size, slider } from './study.ts';

const el = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;
const labels = {
  ink: 'Ink',
  silhouette: 'Silhouette',
  outline: 'Outline',
  transparent: 'Transparent',
  glow: 'Glow',
  hidden: 'Hidden',
};
type Style = keyof typeof labels;
const looks: Record<Layer, Style> = { skin: 'ink', clothes: 'hidden', bones: 'hidden' };
const layers = ['bones', 'skin', 'clothes'] as const;
const pigments: Record<Layer, Material> = {
  bones: { colour: hex('#e1cfa0') },
  skin: {},
  clothes: { colour: hex('#b47549') },
};
const thickness: Record<Layer, number> = { bones: 0.76, clothes: 0.68, skin: 0.52 };
const B = breath({ inMs: 4000, outMs: 6000 });
const clockStart = performance.now();
const clock = (): number => performance.now() - clockStart;
let angle = Math.PI / 10;
let fingers = 0;
let face = true;
let breathing = true;
let amount = 0;
let touched = -Infinity;
let active = 'lotus';
let next: string | undefined;
let clip: Clip = { kind: 'pose', key: active };
let began = 0;

async function open(): Promise<void> {
  const response = await fetch('body.bin');
  if (!response.ok) throw new Error(`Body file returned ${response.status}`);
  const body = readBody(await response.arrayBuffer());
  const scratch = new Float32Array(Math.max(body.skin.pos.length, body.clothes.pos.length));
  const views: Scene[] = [];
  const refresh = (): void => {
    for (const s of views) s.draw();
  };
  const source = el('pose') as HTMLSelectElement;
  for (const key of body.h.poses) source.add(new Option(body.h.labels[key] ?? key, key, false, key === active));

  function go(key: string, now: number): void {
    const from = clip.kind === 'pose' ? clip.key : clip.to;
    const route: Clip = { kind: 'route', from, to: key };
    clip = key !== from && hasClip(body, route) ? route : { kind: 'pose', key };
    active = key;
    began = now;
  }
  choice('pose', (v) => {
    if (clip.kind === 'route') next = v;
    else go(v, clock());
    refresh();
  });
  for (const layer of layers) {
    const select = el(`${layer}-style`) as HTMLSelectElement;
    for (const [key, label] of Object.entries(labels)) select.add(new Option(label, key, false, key === looks[layer]));
    choice<Style>(select.id, (v) => {
      looks[layer] = v;
      refresh();
    });
  }
  slider('turn-body', (v) => {
    angle = (v / 180) * Math.PI;
    refresh();
  });
  slider('body-divide', (v) => {
    amount = v;
    refresh();
  });
  slider('fingers', (v) => {
    fingers = v;
    refresh();
  });
  choice('face', (v) => {
    face = v === 'features';
    refresh();
  });
  choice<'night' | 'day'>('body-light', (v) => {
    for (const s of views) s.set({ night: v === 'night' });
  });
  el('breathe-body').addEventListener('change', (event) => {
    breathing = (event.target as HTMLInputElement).checked;
    refresh();
  });
  press('body-touch', () => {
    touched = clock();
    refresh();
  });

  type LayerInk = ReturnType<typeof inkOf>;
  const current = (f: Frame): { pose: Clip; at: number } => {
    const at = Math.max(0, ((f.t - began) / 1000) * body.h.fps);
    if (clip.kind === 'route' && (f.still || at >= framesOf(body, clip) - 1)) {
      clip = { kind: 'pose', key: active };
      if (next) {
        go(next, f.t);
        next = undefined;
        return { pose: clip, at: 0 };
      }
    }
    return { pose: clip, at: clip.kind === 'pose' ? 0 : at };
  };
  const figure = (s: Scene, whole: boolean): void => {
    let cache: { key: string; sk: Skeleton; view: View; inks: Partial<Record<Layer, LayerInk>> } | undefined;
    const geometry = (f: Frame) => {
      const state = whole ? current(f) : { pose: { kind: 'pose', key: 'seated' } as Clip, at: 0 };
      const yaw = whole ? angle : 0.28;
      const key = [active, began, state.pose.kind, state.at, yaw, f.w, f.h].join('|');
      if (cache?.key !== key) {
        const sk = fk(body, poseOf(body, state.pose, state.at), yaw);
        const xs = sk.wp.map(([x]) => x);
        const ys = sk.wp.map(([, y]) => y);
        const left = Math.min(...xs);
        const right = Math.max(...xs);
        const top = Math.max(...ys);
        const bottom = Math.min(...ys);
        const pxPerMetre = Math.min((f.h * 0.72) / (top - bottom + 0.14), (f.w * 0.77) / (right - left + 0.14));
        const view: View = {
          at: [f.w * 0.5 - ((left + right) * pxPerMetre) / 2, f.h * 0.52 + ((top + bottom) * pxPerMetre) / 2],
          unit: pxPerMetre * body.height,
          yaw: 0,
        };
        cache = { key, sk, view, inks: {} };
      }
      return cache;
    };
    const selectInk = (f: Frame, layer: Layer): LayerInk => {
      const g = geometry(f);
      const ink = g.inks[layer] ?? inkOf(body, layer, g.sk, g.view, scratch, thickness[layer]);
      g.inks[layer] = ink;
      return ink;
    };
    const heart = (f: Frame): Point => {
      const g = geometry(f);
      return heartOf(body, g.sk, g.view);
    };
    for (const [region, name] of REGIONS.entries()) {
      layers.forEach((layer, rank) => {
        s.add({
          depth: (f) =>
            (whole ? looks[layer] === 'hidden' : layer !== 'skin')
              ? 0
              : ((selectInk(f, layer).near[region] ?? 0) / size(f)) * 0.28 + (rank - 1) * 0.002,
          material: () => ({
            ...pigments[layer],
            ...styles[whole && looks[layer] !== 'hidden' ? looks[layer] : 'ink'],
          }),
          drops: (f) => {
            if ((whole && looks[layer] === 'hidden') || (!whole && layer !== 'skin')) return [];
            if (layer === 'skin' && name === 'trunk') ground(s, f);
            const raw = selectInk(f, layer).drops[region] ?? [];
            const moving = name === 'trunk' && breathing ? swell(raw, B.expansion(f.t), 0.026, heart(f), f) : raw;
            return !whole || amount <= 0
              ? moving
              : divide(moving, {
                  amount,
                  number: 178 + region * 31 + rank,
                  radius: size(f) * 0.006,
                  budget: 135,
                  drift: (x, y) => [(f.w * 0.64 - x) * 0.17, -f.h * (0.12 + (y / f.h) * 0.12)],
                  still: f.still,
                });
          },
        });
      });
    }
    if (!whole) return;
    s.add({
      at: (f) => {
        const p = heart(f);
        return { box: [p[0] / f.w, p[1] / f.h] };
      },
      depth: 0.7,
      light: (f) => ({ radius: size(f) * 0.17, strength: breathing ? 0.25 + B.expansion(f.t) * 0.35 : 0.27 }),
    });
  };

  views.push(demo('body-view', (s) => figure(s, true), { clock }));

  const wrist = body.h.bones.indexOf('wrist.R');
  if (wrist < 0) throw new Error('Missing wrist landmark');
  const wx = body.rest[wrist * 3] ?? 0;
  const wy = body.rest[wrist * 3 + 1] ?? 0;
  const wz = body.rest[wrist * 3 + 2] ?? 0;
  let skinTriangle = 0;
  let nearest = Infinity;
  const { triangles, skin } = body;
  for (let i = 0; i + 2 < triangles.length; i += 3) {
    const a = (triangles[i] ?? 0) * 3;
    const b = (triangles[i + 1] ?? 0) * 3;
    const c = (triangles[i + 2] ?? 0) * 3;
    const n = (j: number): number => ((skin.pos[a + j] ?? 0) + (skin.pos[b + j] ?? 0) + (skin.pos[c + j] ?? 0)) / 3;
    const d = Math.hypot(n(0) - wx, n(1) - wy, n(2) - wz);
    if (d < nearest) {
      nearest = d;
      skinTriangle = i;
    }
  }
  const tri = Array.from(triangles.slice(skinTriangle, skinTriangle + 3));
  type Detail = 'hand' | 'face' | 'wrist' | 'path' | 'attention';
  function detail(s: Scene, kind: Detail): void {
    let cacheKey = '';
    let frame: Frame | undefined;
    let result: { ink: Drop[]; sk: Skeleton; view: View; triangle: Drop[] };
    const form = (f: Frame) => {
      if (frame === f) return result;
      frame = f;
      ground(s, f);
      const magnification = { face: 4.2, hand: 4.9, wrist: 4.9, path: 0.87, attention: 0.87 }[kind];
      const zoom = magnification > 1;
      const yaw = kind === 'face' ? 0.07 : kind === 'hand' ? -0.46 - angle * 0.38 : angle;
      const bend = kind === 'hand' || kind === 'wrist' ? fingers : 0;
      const fresh = [f.w, f.h, yaw, bend].join('|');
      if (fresh === cacheKey) return result;
      const p = poseOf(body, { kind: 'pose', key: 'standing' }, 0);
      if (bend) {
        for (let i = 2; i <= 5; i++) {
          for (let j = 1; j <= 3; j++) {
            const joint = body.bone[`finger${i}-${j}.R`];
            if (joint === undefined) continue;
            const turn = bend * (0.29 + j * 0.045);
            p.q.set([0, Math.sin(turn), 0, Math.cos(turn)], joint * 4);
          }
        }
      }
      const sk = fk(body, p, 0);
      const view: View = {
        at: zoom ? [0, 0] : point(f, 0.5, 0.93),
        unit: size(f) * magnification,
        yaw,
      };
      if (zoom) {
        const p0 = boneEnd(body, sk, view, kind === 'face' ? 'head' : 'wrist.R', 'head');
        const p1 = boneEnd(body, sk, view, kind === 'face' ? 'head' : 'finger3-2.R', 'tail');
        const target = point(f, 0.5, kind === 'wrist' ? 0.6 : 0.51);
        const w = kind === 'face' ? 0.52 : kind === 'wrist' ? 0.24 : 0.56;
        view.at = [target[0] - p0[0] * (1 - w) - p1[0] * w, target[1] - p0[1] * (1 - w) - p1[1] * w];
      }
      skinned(skin, sk, scratch);
      const project = (i: number): Point => {
        const [x, y] = seen(body, view, scratch[i * 3] ?? 0, scratch[i * 3 + 1] ?? 0, scratch[i * 3 + 2] ?? 0);
        return [x, y];
      };
      const triangle = tri.map((i) => {
        const p2 = project(i);
        return drop(p2[0], p2[1], 0);
      });
      const surface: Drop[] = [];
      for (let i = 0; i < skin.size.length; i++) {
        const p2 = project(i);
        const r = (((skin.size[i] ?? 0) * view.unit) / body.height) * (zoom ? 0.41 : 0.52);
        if (r > 0 && p2[0] + 3 * r >= 0 && p2[0] - 3 * r <= f.w && p2[1] + 3 * r >= 0 && p2[1] - 3 * r <= f.h)
          surface.push(drop(p2[0], p2[1], r * r));
      }
      cacheKey = fresh;
      result = { ink: surface, sk, view, triangle };
      return result;
    };
    s.add({ material: { colour: hex('#c4ac8f') }, drops: (f) => form(f).ink });
    if (kind === 'face') {
      s.add({
        depth: 0.15,
        material: { colour: hex('#675344'), opacity: 0.75 },
        drops: (f) => {
          if (!face) return [];
          const { sk, view } = form(f);
          const pts = ['eye.L', 'eye.R', 'oris05'].map((key) => boneEnd(body, sk, view, key, 'head'));
          return pts.flatMap(([x, y], i) =>
            stroke(
              [
                [x - size(f) * 0.026, y],
                [x, y + (i === 2 ? size(f) * 0.009 : 0)],
                [x + size(f) * 0.026, y],
              ],
              () => size(f) * 0.005,
            ),
          );
        },
      });
    }
    if (kind === 'hand') {
      s.add({
        depth: 0.4,
        material: { colour: hex('#9a6744'), opacity: 0.68 },
        drops: (f) => {
          const { sk, view } = form(f);
          const names = Array.from({ length: 5 }, (_, i) => `finger${i + 1}-2.R`);
          return names.map((name) => {
            const [x, y] = boneEnd(body, sk, view, name, 'head');
            return drop(x, y, (size(f) * 0.014) ** 2, { warmth: 0.4 });
          });
        },
      });
    }
    if (kind === 'wrist') {
      const sample = s.add({ drops: (f) => form(f).triangle, tris: [0, 1, 2] });
      s.add({
        whole: sample,
        at: { tri: 0, weights: [0.26, 0.34, 0.4] },
        depth: 0.95,
        light: (f) => ({
          radius: size(f) * (0.1 + 0.19 * Math.max(0, 1 - (f.t - touched) / 1300)),
          strength: 0.52 + 0.34 * Math.max(0, 1 - (f.t - touched) / 1300),
        }),
      });
    }
    if (kind === 'path') {
      s.add({
        depth: 0.6,
        material: { colour: hex('#a66a37'), glow: 0.7 },
        drops: (f) => {
          const { sk, view } = form(f);
          const places = ['wrist.L', 'lowerarm01.L', 'upperarm01.L', 'shoulder01.L', 'clavicle.L', 'spine02'].map(
            (key) => boneEnd(body, sk, view, key, 'head'),
          );
          return stroke(places, () => Math.max(0.45, size(f) * 0.009), { warmth: 0.75 });
        },
      });
    }
    if (kind === 'attention') {
      s.add({
        depth: 1,
        at: (f) => {
          const { sk, view } = form(f);
          const p2 = heartOf(body, sk, view);
          return { box: [p2[0] / f.w, p2[1] / f.h] };
        },
        light: (f) => {
          const k = (f.t - touched) / 1300;
          return k >= 0 && k < 1
            ? bloom(drop(0, 0, (size(f) * 0.07) ** 2), k, f)
            : { radius: size(f) * 0.23, strength: 0.64 };
        },
      });
    }
  }

  for (const [id, label] of [
    ['hand', 'Hand and fingers'],
    ['face', 'Face and outline'],
    ['whole', 'The body at a distance'],
  ] as const) {
    const name = `detail-${id}`;
    canvas(el('detail-grid'), name, label);
    views.push(demo(name, (s) => (id === 'whole' ? figure(s, false) : detail(s, id)), { clock, live: id === 'whole' }));
  }
  for (const [id, label] of [
    ['wrist', 'A place on the wrist'],
    ['path', 'A path over the body'],
    ['attention', 'Light held at a place'],
  ] as const) {
    const name = `body-${id}`;
    canvas(el('places-grid'), name, label);
    views.push(demo(name, (s) => detail(s, id), { clock, live: id !== 'path' }));
  }
  el('body-status').hidden = true;
}

open().catch((error: unknown) => {
  el('body-status').textContent = `The body could not load. ${error instanceof Error ? error.message : String(error)}`;
});
