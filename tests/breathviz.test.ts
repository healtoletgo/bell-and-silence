// The breath's own pictures: continuous in the breath, still when motion is reduced, nothing at
// no prominence. Drawn on a canvas that only writes down what it is asked.
import assert from 'node:assert/strict';
import test from 'node:test';
import { BREATH_VIZ, drawBreathViz } from '../src/studio/breathviz.ts';
import { QUIET, type Signals } from '../src/studio/scene.ts';

/** A canvas that records every call and every value set, in order. */
function recorder(): { g: CanvasRenderingContext2D; log: unknown[] } {
  const log: unknown[] = [];
  const gradient = { addColorStop: (...a: unknown[]) => log.push(['stop', ...a]) };
  const state: Record<string, unknown> = { globalAlpha: 1 };
  const g = new Proxy(state, {
    get: (o, k: string) => {
      if (k in o) return o[k];
      return (...a: unknown[]) => {
        log.push([k, ...a]);
        return k.startsWith('create') ? gradient : undefined;
      };
    },
    set: (o, k: string, v) => {
      o[k] = v;
      log.push([k, v === gradient ? 'gradient' : v]);
      return true;
    },
  });
  return { g: g as unknown as CanvasRenderingContext2D, log };
}
const frame = (expansion: number, over: Partial<Signals> = {}): Signals => ({
  ...QUIET,
  W: 1280,
  H: 720,
  still: false,
  now: 5000,
  ...over,
  breath: { expansion, holding: false, presence: 1 },
});
const drawn = (id: (typeof BREATH_VIZ)[number]['id'], s: Signals, prominence = 1): unknown[] => {
  const { g, log } = recorder();
  drawBreathViz(g, id, s, prominence, [239, 127, 69]);
  return log;
};
/** Every number in a drawing, in order (those inside colours too). */
const numbers = (log: unknown[]): number[] => (JSON.stringify(log).match(/-?\d+(\.\d+)?(e-?\d+)?/g) ?? []).map(Number);

test('five pictures, each named once', () => {
  assert.equal(new Set(BREATH_VIZ.map((v) => v.id)).size, 5);
  assert.equal(new Set(BREATH_VIZ.map((v) => v.name)).size, 5);
});

for (const { id } of BREATH_VIZ) {
  test(`${id}: nothing at no prominence, something otherwise`, () => {
    assert.equal(drawn(id, frame(0.5), 0).length, 0);
    assert.ok(drawn(id, frame(0.5)).length > 0);
    assert.ok(drawn(id, frame(0)).length > 0, 'it rests, visible, while the breath is empty');
  });

  test(`${id}: a small change of breath is a small change of picture, all the way`, () => {
    const step = 0.002;
    for (let e = 0; e < 1; e += step) {
      const a = numbers(drawn(id, frame(e)));
      const b = numbers(drawn(id, frame(e + step)));
      assert.equal(a.length, b.length, `same drawing at ${e}`);
      // sizes are in pixels on a 720-high frame, colours 0..255, alphas 0..1: 2 is a small step for all
      const jump = Math.max(...a.map((x, i) => Math.abs(x - (b[i] ?? 0))));
      assert.ok(jump < 2, `jump of ${jump} at ${e}`);
    }
  });

  test(`${id}: the same breath is the same picture when motion is reduced; it stays in its place`, () => {
    const at = (now: number): unknown[] => drawn(id, frame(0.6, { still: true, now }));
    assert.deepEqual(at(1000), at(90000));
    const { g, log } = recorder();
    drawBreathViz(g, id, frame(1), 1, null);
    assert.ok(log.some((c) => Array.isArray(c) && c[0] === 'save'));
    assert.equal((log.at(-1) as unknown[])[0], 'restore');
  });
}
