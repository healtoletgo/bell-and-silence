import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chime, Listener, PAYLOAD_BYTES, VOICE, type Voice, wordOf } from '../src/chime/modem.ts';

function hear(x: Float32Array, rate: number, v: Voice): Uint8Array[] {
  const got: Uint8Array[] = [];
  const l = new Listener(rate, (p) => got.push(p), v);
  for (let i = 0; i < x.length; i += 128) l.push(x.subarray(i, i + 128));
  return got;
}

test('a chime is heard back whole, with noise, at 44.1 and 48 kHz, for 3 and 6 notes, with rhythm and without', () => {
  for (const rate of [44100, 48000])
    for (const [notes, rhythm] of [
      [3, true],
      [6, true],
      [6, false],
    ] as const) {
      const v: Voice = { ...VOICE, notes, rhythm };
      const p = crypto.getRandomValues(new Uint8Array(PAYLOAD_BYTES));
      const c = chime(p, rate, v);
      const x = new Float32Array(c.length + rate);
      x.set(c, rate / 2);
      for (let i = 0; i < x.length; i++) x[i] = (x[i] ?? 0) * 0.5 + 0.02 * (Math.random() * 2 - 1);
      const got = hear(x, rate, v);
      assert.equal(got.length, 1, `rate ${rate}, ${notes} notes, rhythm ${rhythm}: heard ${got.length}`);
      assert.deepEqual([...(got[0] ?? [])], [...p]);
    }
});

test('a strike lost to silence is mended', () => {
  const rate = 48000;
  const p = crypto.getRandomValues(new Uint8Array(PAYLOAD_BYTES));
  const c = chime(p, rate);
  const x = new Float32Array(c.length + rate);
  x.set(c, rate / 2);
  // silence the first strike's attack, wherever its rhythm puts it
  const beat = Math.round(rate * 0.002) * Math.round(VOICE.beat / 0.002);
  const first = rate / 2 + Math.round(rate * 0.1) + (((wordOf(p)[0] ?? 0) & 3) + 1) * beat;
  for (let i = first - 100; i < first + rate * 0.03; i++) x[i] = 0;
  assert.deepEqual([...(hear(x, rate, VOICE)[0] ?? [])], [...p]);
});
