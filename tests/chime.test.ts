import assert from 'node:assert/strict';
import { test } from 'node:test';
import { OVER_BOWL, withBell } from '../src/chime/bell.ts';
import { chime, Listener, PAYLOAD_BYTES, VOICE, type Voice } from '../src/chime/modem.ts';

function hear(x: Float32Array, rate: number, v: Voice): Uint8Array[] {
  const got: Uint8Array[] = [];
  const l = new Listener(rate, (p) => got.push(p), v);
  for (let i = 0; i < x.length; i += 128) l.push(x.subarray(i, i + 128));
  return got;
}

test('a chime is heard back whole, with noise, at 44.1 and 48 kHz, for 3 and 6 notes a strike', () => {
  for (const rate of [44100, 48000])
    for (const notes of [3, 6]) {
      const v: Voice = { ...VOICE, notes };
      const p = crypto.getRandomValues(new Uint8Array(PAYLOAD_BYTES));
      const c = chime(p, rate, v);
      const x = new Float32Array(c.length + rate);
      x.set(c, rate / 2);
      for (let i = 0; i < x.length; i++) x[i] = (x[i] ?? 0) * 0.5 + 0.02 * (Math.random() * 2 - 1);
      const got = hear(x, rate, v);
      assert.equal(got.length, 1, `rate ${rate}, ${notes} notes: heard ${got.length}`);
      assert.deepEqual([...(got[0] ?? [])], [...p]);
    }
});

test('a strike lost to silence is mended', () => {
  const rate = 48000;
  const p = crypto.getRandomValues(new Uint8Array(PAYLOAD_BYTES));
  const c = chime(p, rate);
  const x = new Float32Array(c.length + rate);
  x.set(c, rate / 2);
  // silence the third data strike's attack
  const at = rate / 2 + Math.round(rate * 0.1) + 3 * Math.round(rate * VOICE.period);
  for (let i = at - 200; i < at + Math.round(rate * 0.08); i++) x[i] = 0;
  assert.deepEqual([...(hear(x, rate, VOICE)[0] ?? [])], [...p]);
});

test('a chime over the bell is heard once, and the bell ringing on alone is not heard at all', () => {
  const rate = 48000;
  const p = crypto.getRandomValues(new Uint8Array(PAYLOAD_BYTES));
  const v = OVER_BOWL;
  const c = withBell(chime(p, rate, v), rate);
  const x = new Float32Array(c.length + rate);
  x.set(c, rate / 2);
  const got = hear(x, rate, v);
  assert.equal(got.length, 1);
  assert.deepEqual([...(got[0] ?? [])], [...p]);
  const alone = withBell(new Float32Array(rate), rate);
  assert.equal(hear(alone, rate, v).length, 0);
});

test('an opening heard falsely just before a phrase does not hide the phrase', () => {
  const rate = 48000;
  const v = OVER_BOWL;
  const p = crypto.getRandomValues(new Uint8Array(PAYLOAD_BYTES));
  const c = withBell(chime(p, rate, v), rate);
  // another chime's opening and first strike, cut short, 0.5 s before this one's opening
  const other = withBell(chime(crypto.getRandomValues(new Uint8Array(PAYLOAD_BYTES)), rate, v), rate);
  const opening = Math.round(rate * 0.8); // the chimes enter 0.8 s after the bowl
  const cut = other.subarray(opening - 200, opening + Math.round(rate * v.period * 1.5));
  const x = new Float32Array(c.length + rate);
  x.set(c, rate / 2);
  const at = rate / 2 + opening - Math.round(rate * 0.5);
  for (let i = 0; i < cut.length; i++) x[at + i] = (x[at + i] ?? 0) + (cut[i] ?? 0);
  const got = hear(x, rate, v);
  assert.equal(got.length, 1);
  assert.deepEqual([...(got[0] ?? [])], [...p]);
});
