import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Field, rsDecode, rsEncode } from '../src/chime/rs.ts';

const rand = (n: number): number => Math.floor(Math.random() * n);
function pick(n: number, k: number): number[] {
  const s = new Set<number>();
  while (s.size < k) s.add(rand(n));
  return [...s];
}

test('Reed–Solomon mends any errors and erasures within 2e + f <= nsym', () => {
  for (const m of [4, 8, 9, 10, 12, 13, 14]) {
    const gf = new Field(m);
    for (let trial = 0; trial < 200; trial++) {
      const nsym = 2 + rand(5);
      const data = Array.from({ length: 1 + rand(8) }, () => rand(gf.size));
      const word = rsEncode(gf, data, nsym);
      const f = rand(nsym + 1);
      const e = rand(Math.floor((nsym - f) / 2) + 1);
      const at = pick(word.length, Math.min(word.length, e + f));
      const erasures = at.slice(0, f);
      const bad = [...word];
      for (const i of at) bad[i] = (bad[i] ?? 0) ^ (1 + rand(gf.size - 1));
      assert.deepEqual(
        rsDecode(
          gf,
          bad,
          nsym,
          erasures.filter((i) => i < bad.length),
        ),
        data,
        `m=${m} e=${e} f=${f}`,
      );
    }
  }
});

test('Reed–Solomon says so when there are too many errors (mostly)', () => {
  const gf = new Field(10);
  let wrong = 0;
  for (let trial = 0; trial < 300; trial++) {
    const data = Array.from({ length: 6 }, () => rand(gf.size));
    const bad = rsEncode(gf, data, 4).map((c) => c ^ (1 + rand(gf.size - 1)));
    const got = rsDecode(gf, bad, 4);
    if (got !== null && got.join() !== data.join()) wrong++;
  }
  assert.ok(wrong < 30, `${wrong} of 300 garbled words decoded to wrong data`);
});
