// The website's reading of a code: the small reader on pictures of our own code (drawn by qr.ts,
// kept as grey pixels), straight, tilted and dim; and the camera's states, with none.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { joinOf } from '../src/join.ts';
import read from '../src/reader.ts';
import { type Camera, looking, type Scan } from '../src/scanning.ts';

const W = 640;
/** The fixture (u16 width, u16 height, grey pixels) seen by a camera: turned by `turn` degrees, held
 * at `slant` degrees from square (a true perspective, the camera two frame widths away), its light
 * between `dark` and `light`. */
function seen(file: string, turn = 0, slant = 0, dark = 0, light = 255): Uint8ClampedArray {
  const raw = gunzipSync(readFileSync(new URL(`./fixtures/${file}.gray.gz`, import.meta.url)));
  const n = raw.readUInt16BE(0);
  const out = new Uint8ClampedArray(W * W * 4);
  const cos = Math.cos((turn * Math.PI) / 180);
  const sin = Math.sin((turn * Math.PI) / 180);
  const lean = (slant * Math.PI) / 180;
  const far = 2 * W;
  for (let y = 0; y < W; y++)
    for (let x = 0; x < W; x++) {
      const dy = ((y - W / 2) * far) / (far * Math.cos(lean) - (y - W / 2) * Math.sin(lean));
      const dx = ((x - W / 2) * (far + dy * Math.sin(lean))) / far;
      const u = Math.round(dx * cos + dy * sin + n / 2);
      const v = Math.round(-dx * sin + dy * cos + n / 2);
      const g = u >= 0 && v >= 0 && u < n && v < n ? (raw[4 + v * n + u] ?? 255) : 235;
      out.set(
        [g, g, g].map((c) => dark + (c / 255) * (light - dark)),
        (y * W + x) * 4,
      );
      out[(y * W + x) * 4 + 3] = 255;
    }
  return out;
}
const reads = (file: string, turn: number, slant: number, dark = 0, light = 255): boolean => {
  const text = read(seen(file, turn, slant, dark, light), W, W);
  return !!text && !!joinOf(text);
};

for (const file of ['code-short', 'code-long'])
  test(`the small reader reads our own code: ${file}, straight, turned, slanted, dim`, () => {
    for (const [turn, slant, dark, light] of [
      [0, 0, 0, 255],
      [17, 0, 0, 255],
      [0, 30, 0, 255],
      [0, 30, 20, 90],
      [0, 0, 10, 70],
      [-9, 30, 20, 90],
    ] as const)
      assert.ok(reads(file, turn, slant, dark, light), `turn ${turn}, slant ${slant}, light ${dark}-${light}`);
  });

/** A camera that reads these, one a frame. */
function camera(texts: (string | null)[], open?: () => Promise<never>) {
  const c = { stopped: 0, hidden: 0, said: [] as Scan[], notes: 0 };
  const waiting: (() => void)[] = [];
  const stream = {
    getTracks: () => [
      {
        stop: () => {
          c.stopped++;
        },
      },
    ],
  };
  const it: Camera<typeof stream> = {
    open: open ?? (() => Promise.resolve(stream)),
    show: () => Promise.resolve(() => Promise.resolve(texts.shift() ?? null)),
    hide: () => {
      c.hidden++;
    },
    take: (t) => t === 'ours',
    wait: (f) => {
      waiting.push(f);
      return () => undefined;
    },
    note: () => {
      c.notes++;
    },
  };
  const stop = looking(it, (s) => c.said.push(s));
  const run = async (): Promise<void> => {
    for (let i = 0; i < 10; i++) {
      await new Promise((r) => setImmediate(r));
      waiting.shift()?.();
    }
  };
  return { c, stop, run };
}

test('looking, not ours and still looking, read: and the camera let go', async () => {
  const { c, run } = camera([null, 'hello', 'hello', 'ours']);
  await run();
  assert.deepEqual(c.said, ['looking', 'not-ours', 'read']);
  assert.equal(c.stopped, 1);
});

test('refused, no camera and failed are each a state; Cancel lets the camera go', async () => {
  for (const [name, state] of [
    ['NotAllowedError', 'refused'],
    ['NotFoundError', 'no-camera'],
    ['AbortError', 'failed'],
  ] as const) {
    const { c, run } = camera([], () => Promise.reject(Object.assign(new Error(name), { name })));
    await run();
    assert.deepEqual(c.said, ['looking', state]);
    assert.equal(c.notes, 1);
  }
  const { c, run, stop } = camera([]);
  await run();
  stop();
  assert.equal(c.stopped, 1);
  const early = camera([]);
  early.stop();
  await early.run();
  assert.equal(early.c.stopped, 1, 'stopped while being asked: let go as it opens');
});
