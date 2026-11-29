// Words over a scene: they pick the side that reads, do not flip on small changes, and take the
// smallest halo with which they read (none on a plain scene, a tight strong one on a busy one).
import assert from 'node:assert/strict';
import test from 'node:test';
import { DARK, judge, LIGHT, reads, sample, settle, type Under, type Words, words } from '../src/studio/legible.ts';
import { mix, rgb } from '../src/studio/sky.ts';

/** Words on an element that only records what is written to it. */
function stub(): { w: Words; vars: Map<string, string> } {
  const vars = new Map<string, string>();
  const el = { style: { setProperty: (k: string, v: string) => void vars.set(k, v) } };
  return { w: words(el as unknown as HTMLElement), vars };
}
const flat = (hex: string, busy = 0): Under => ({ dark: rgb(hex), light: rgb(hex), mean: rgb(hex), busy });
const FRAME = 1 / 60;
/** Run for some seconds: a reading every 250 ms, a frame every 1/60 s. `each` sees every frame. */
function run(w: Words, seconds: number, under: (t: number) => Under | null, each?: (t: number) => void, still = false) {
  const frames = Math.round(seconds * 60);
  for (let f = 0; f < frames; f++) {
    if (f % 15 === 0) judge(w, under(f * FRAME));
    settle(w, FRAME, still);
    each?.(f * FRAME);
  }
}
/** The two shadows of a written halo: [radius px, opacity] each. */
function shadows(halo: string): [number, number][] {
  return [...halo.matchAll(/drop-shadow\(0 0 ([\d.]+)px rgba\([^)]*, ([\d.]+)\)\)/g)].map((m) => [
    Number(m[1]),
    Number(m[2]),
  ]);
}
/** A canvas of w x h pixels, each coloured by `at`, as far as sample() needs one. */
function canvas(w: number, h: number, at: (x: number, y: number) => number): CanvasRenderingContext2D {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const v = at(x, y);
      data.set([v, v, v, 255], (y * w + x) * 4);
    }
  return { canvas: { width: w, height: h }, getImageData: () => ({ data }) } as unknown as CanvasRenderingContext2D;
}
const box = (w: number, h: number) => ({ left: 0, top: 0, width: w, height: h }) as DOMRect;

test('a box over the canvas edge reads only its part on the canvas', () => {
  // left half black, right half white; getImageData is recorded and honoured
  const W = 100;
  const H = 40;
  const asked: number[][] = [];
  const g = {
    canvas: { width: W, height: H },
    getImageData: (x: number, y: number, w: number, h: number) => {
      asked.push([x, y, w, h]);
      const data = new Uint8ClampedArray(w * h * 4);
      for (let j = 0; j < h; j++)
        for (let i = 0; i < w; i++) {
          const v = x + i < W / 2 ? 0 : 255;
          data.set([v, v, v, 255], (j * w + i) * 4);
        }
      return { data };
    },
  } as unknown as CanvasRenderingContext2D;
  const origin = { left: 0, top: 0 } as DOMRect;
  const rect = (left: number, top: number, width: number, height: number) => ({ left, top, width, height }) as DOMRect;
  // 60 wide, 40 of it off the left: only the 20 black columns on the canvas are read
  const over = sample(g, rect(-40, -10, 60, 30), origin, 1);
  assert.deepEqual(asked.pop(), [0, 0, 20, 20]);
  assert.deepEqual(over?.light, [0, 0, 0], 'the white half is not under the box');
  // at 2 device pixels per px the same holds
  sample(g, rect(-10, 5, 20, 10), origin, 2);
  assert.deepEqual(asked.pop(), [0, 10, 20, 20]);
  // over the right and bottom edges
  sample(g, rect(90, 30, 50, 50), origin, 1);
  assert.deepEqual(asked.pop(), [90, 30, 10, 10]);
  // wholly off the canvas: nothing to read
  assert.equal(sample(g, rect(-60, 0, 60, 30), origin, 1), null);
  assert.equal(sample(g, rect(0, -30, 60, 30), origin, 1), null);
  assert.equal(sample(g, rect(100, 0, 60, 30), origin, 1), null);
  assert.equal(asked.length, 0);
});

test('on a pale scene the words go dark; on a dark one they stay light', () => {
  const a = stub().w;
  judge(a, flat('#f4efe4'));
  assert.equal(a.side, 1);
  const b = stub().w;
  judge(b, flat('#101820'));
  assert.equal(b.side, 0);
});

test('a middling scene does not flip the words back and forth', () => {
  const a = stub().w;
  judge(a, flat('#777777'));
  const first = a.side;
  for (const hex of ['#7a7a7a', '#747474', '#797979', '#757575']) judge(a, flat(hex));
  assert.equal(a.side, first);
});

test('a reading tells a busy pattern from a plain scene of the same average', () => {
  const stripes = sample(
    canvas(96, 32, (x) => (Math.floor(x / 2) % 2 ? 255 : 0)),
    box(96, 32),
    box(96, 32),
    1,
  );
  const grey = sample(
    canvas(96, 32, () => 128),
    box(96, 32),
    box(96, 32),
    1,
  );
  const gradient = sample(
    canvas(96, 32, (_x, y) => 40 + y * 5),
    box(96, 32),
    box(96, 32),
    1,
  );
  assert.ok(stripes && grey && gradient);
  assert.ok(Math.abs((stripes.mean[0] ?? 0) - 128) < 8, 'the stripes average mid-grey');
  assert.ok(stripes.busy > 0.9, `stripes busy ${stripes.busy}`);
  assert.equal(grey.busy, 0);
  assert.ok(gradient.busy < 0.1, `a smooth gradient is not busy (${gradient.busy})`);
  assert.deepEqual([stripes.dark[0], stripes.light[0]], [0, 255]);
});

test('a busy pattern gets a tighter, more opaque halo than a plain scene that needs one', () => {
  const plain = stub();
  run(plain.w, 12, () => flat('#777777'));
  const busy = stub();
  const pattern: Under = { dark: rgb('#000000'), light: rgb('#ffffff'), mean: rgb('#808080'), busy: 1 };
  run(busy.w, 12, () => pattern);
  assert.ok(busy.w.halo.value > 0.8, `strong protection (${busy.w.halo.value})`);
  assert.ok(plain.w.halo.value < busy.w.halo.value);
  const p = shadows(plain.vars.get('--w-halo') ?? '');
  const b = shadows(busy.vars.get('--w-halo') ?? '');
  assert.equal(p.length, 2);
  assert.equal(b.length, 2);
  const pIn: [number, number] = p[0] ?? [0, 0];
  const bIn: [number, number] = b[0] ?? [0, 0];
  assert.ok(bIn[1] > 0.8 && bIn[1] > pIn[1], `inner opacity ${bIn[1]} over ${pIn[1]}`);
  // tighter than the same strength would be on a plain scene: (1 + 2h) px
  assert.ok(bIn[0] < 1 + 2 * busy.w.halo.value - 0.5, `inner radius ${bIn[0]}`);
  // (shadows() only matches shadows with no offset: the halo keeps the letters' shape)
});

test('the halo is the smallest with which the ink is estimated to read at 4.5:1', () => {
  const { w } = stub();
  const u = flat('#777777');
  run(w, 14, () => u);
  const ink = mix(LIGHT, DARK, w.ink.value);
  const halo = mix(DARK, LIGHT, w.ink.value);
  const h = w.halo.value;
  assert.ok(h > 0.02 && h < 0.6, `a partial halo (${h})`);
  assert.ok(reads(ink, halo, u, 0, 0) < 4.5, 'the ink alone falls short');
  assert.ok(reads(ink, halo, u, h, 0) >= 4.5, 'with the halo it reads');
  assert.ok(reads(ink, halo, u, h - 0.06, 0) < 4.5, 'a weaker halo would not do');
  // the halo counts: light ink on white reads only because of the dark around the letters
  const white = flat('#ffffff');
  assert.ok(reads(LIGHT, DARK, white, 0, 0) < 1.5);
  assert.ok(reads(LIGHT, DARK, white, 1, 0) >= 4.5);
});

for (const still of [false, true]) {
  test(`a side change: the halo is up before the ink crosses, holds, and lets go after${still ? ' (reduced motion)' : ''}`, () => {
    const { w, vars } = stub();
    run(w, 6, () => flat('#101820'), undefined, still);
    assert.equal(w.halo.value, 0);
    let left = -1;
    let crossed = -1;
    let atLeaving = 0;
    let atCrossing = 0;
    let lowest = 1;
    let last = 0;
    run(
      w,
      30,
      () => flat('#f4efe4'),
      (t) => {
        const x = w.ink.value;
        assert.ok(Math.abs(w.halo.value - last) < 0.08, 'the halo never jumps');
        last = w.halo.value;
        if (left < 0 && x > 0.02) {
          left = t;
          atLeaving = w.halo.value;
        }
        if (crossed < 0 && x >= 0.5) {
          crossed = t;
          atCrossing = w.halo.value;
        }
        // through the crossing (ink between a quarter and three quarters) the halo holds
        if (x > 0.25 && x < 0.75) lowest = Math.min(lowest, w.halo.value);
      },
      still,
    );
    assert.ok(left >= 0 && crossed > left);
    assert.ok(atLeaving >= 0.8, `the halo is up before the ink leaves its side (${atLeaving})`);
    assert.ok(atCrossing >= 0.8, `and stronger still as it crosses mid-grey (${atCrossing})`);
    assert.ok(lowest >= 0.8, `it holds through the crossing (${lowest})`);
    assert.equal(w.side, 1);
    assert.ok(w.ink.value > 0.999);
    assert.equal(w.halo.value, 0, 'and lets go after');
    assert.equal(vars.get('--w-halo'), 'none');
  });
}

test('something bright passing under light words does not flicker them', () => {
  const { w } = stub();
  const night = flat('#101820');
  const passing: Under = { dark: rgb('#101820'), light: rgb('#fff6d8'), mean: rgb('#3a3c38'), busy: 0.2 };
  run(w, 4, () => night);
  const sides = new Set<number>();
  const trace: number[] = [];
  let last = w.halo.value;
  // it passes for half a second, three times, a second apart
  run(
    w,
    4,
    (t) => (t % 1.5 < 0.5 ? passing : night),
    () => {
      sides.add(w.side);
      assert.ok(Math.abs(w.halo.value - last) < 0.05, 'gradual');
      last = w.halo.value;
      trace.push(w.halo.value);
    },
  );
  assert.deepEqual([...sides], [0], 'the ink keeps its side');
  assert.ok(w.ink.value < 0.001);
  const peak = Math.max(...trace);
  assert.ok(peak > 0.5, `the halo comes (${peak})`);
  // once up it stays up between passes: no pumping
  const from = trace.findIndex((h) => h > 0.5);
  assert.ok(Math.min(...trace.slice(from)) > 0.45, 'held between passes');
  // promptly: well up within a second of the first pass; slowly: still there a second after the last
  assert.ok((trace[60] ?? 0) > 0.4, `prompt (${trace[60]})`);
  run(w, 1, () => night);
  assert.ok(w.halo.value > 0.3 * peak, `released slowly (${w.halo.value})`);
  run(w, 30, () => night);
  assert.equal(w.halo.value, 0, 'and in the end fully');
});

test('a plain scene where the ink already reads gets no halo at all', () => {
  for (const hex of ['#101820', '#000000', '#f4efe4', '#ffffff', '#2a4a7a']) {
    const { w, vars } = stub();
    run(w, 20, () => flat(hex));
    assert.equal(w.halo.value, 0, hex);
    assert.equal(vars.get('--w-halo'), 'none', hex);
    assert.ok((vars.get('--w-ink') ?? '').startsWith('rgba('));
  }
});

test('a scene that cannot be read is treated as the worst case', () => {
  const { w, vars } = stub();
  run(w, 8, () => null);
  assert.ok(w.halo.value > 0.99);
  assert.equal(shadows(vars.get('--w-halo') ?? '').length, 2);
});
