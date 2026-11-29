// The player's sky through a day
import assert from 'node:assert/strict';
import test from 'node:test';
import { contrast, type DayColours, mix, rgb, skyAt } from '../src/studio/sky.ts';

const dark: DayColours = {
  sky1: rgb('#2a2533'),
  sky2: rgb('#1d241b'),
  hills: [rgb('#2c3828'), rgb('#34432f'), rgb('#3f533a')],
  sun: rgb('#d6a64b'),
};
const light: DayColours = {
  sky1: rgb('#f6efe2'),
  sky2: rgb('#fbf9f4'),
  hills: [rgb('#dfe5cc'), rgb('#c9d4ad'), rgb('#b5c391')],
  sun: rgb('#d6a64b'),
};

test('midday is the theme; set, the stars are out; rising, the horizon is warm', () => {
  const noon = skyAt(1, light);
  assert.deepEqual(noon.top, light.sky1);
  assert.equal(noon.stars, 0);
  const night = skyAt(-0.4, light);
  assert.equal(night.stars, 1);
  const dawn = skyAt(0, dark);
  assert.ok(dawn.glow > 0.5, 'the golden hour glows');
  assert.ok(dawn.horizon[0] > dawn.horizon[2], 'a warm horizon');
});

test('the words read on the sky behind them, day or night, in either theme', () => {
  for (const day of [dark, light])
    for (const h of [-0.4, -0.1, 0, 0.2, 0.5, 1]) {
      const s = skyAt(h, day);
      const c = contrast(s.ink, mix(s.top, s.horizon, 0.45));
      assert.ok(c > 3, `contrast ${c.toFixed(1)} at ${h}`);
    }
});
