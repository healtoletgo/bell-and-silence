// Continuity: values ease toward their targets and retargeting never jumps.
import assert from 'node:assert/strict';
import test from 'node:test';
import { cosEase, eased, textFades, toward } from '../src/ease.ts';

const run = (seconds: number, target: number, e = eased(0), fps = 60, settle = 1): number[] => {
  const out: number[] = [];
  for (let i = 0; i < Math.round(fps * seconds * settle); i++) out.push(toward(e, target, 1 / fps, seconds));
  return out;
};

test('a value settles on its target in about the time given, without overshoot', () => {
  const xs = run(2, 1);
  assert.ok(Math.abs((xs.at(-1) ?? 0) - 1) < 0.02, `ends near 1, got ${xs.at(-1)}`);
  assert.ok(
    xs.every((x) => x <= 1 + 1e-9),
    'no overshoot',
  );
  assert.ok(
    xs.every((x, i) => i === 0 || x >= (xs[i - 1] ?? 0)),
    'monotonic',
  );
});

test('a new target takes over from where it is: no jump between frames', () => {
  const e = eased(0);
  run(2, 1, e, 60, 0.4);
  const before = e.value;
  const next = toward(e, 0, 1 / 60, 2);
  assert.ok(Math.abs(next - before) < 0.05, `step ${next - before}`);
});

test('0 seconds jumps (reduced motion); the cosine ease runs 0 to 1', () => {
  assert.equal(toward(eased(0), 5, 1 / 60, 0), 5);
  assert.equal(cosEase(0), 0);
  assert.equal(cosEase(1), 1);
  assert.ok(Math.abs(cosEase(0.5) - 0.5) < 1e-9);
});

test('words come slowly where they stay long, and are mostly there to read where they are brief', () => {
  assert.deepEqual(textFades(Infinity), { dissolve: 3.5, emerge: 2.5 });
  assert.deepEqual(textFades(60), { dissolve: 3.5, emerge: 2.5 });
  for (const stay of [1, 4, 8, 15]) {
    const { dissolve, emerge } = textFades(stay);
    assert.ok(dissolve + emerge <= stay * 0.36, `${stay} s: ${dissolve} + ${emerge}`);
  }
});
