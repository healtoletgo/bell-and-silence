import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BRIGHT_STARS } from '../src/studio/scenes/bright-stars.ts';
import { type Place, place, placeOf, siderealDeg, skyTime } from '../src/studio/scenes/stars.ts';

/** A star by its Bright Star Catalogue number. */
const hr = (n: number): { ra: number; dec: number } => {
  const s = BRIGHT_STARS.find((x) => x[0] === n);
  if (!s) throw new Error(`no HR ${n}`);
  return { ra: s[1], dec: s[2] };
};
const BETELGEUSE = hr(2061);
const RIGEL = hr(1713);
const SIRIUS = hr(2491);
const ALDEBARAN = hr(1457);
const ALNITAK = hr(1948);
const MINTAKA = hr(1852);
const NORTH: Place = { lat: 40, lon: -75 };
/** A winter evening and a summer evening at 22:00 local (UTC−5). */
const WINTER = new Date('2026-01-15T03:00:00Z');
const SUMMER = new Date('2026-07-15T03:00:00Z');
const at = (s: { ra: number; dec: number }, t: Date, view: 'ground' | 'space' = 'ground') =>
  place(s.ra, s.dec, view, t, NORTH);

test('the sidereal clock: at J2000 noon UT, Greenwich is at 280.46°', () => {
  assert.ok(Math.abs(siderealDeg(new Date('2000-01-01T12:00:00Z'), 0) - 280.46) < 0.01);
});

test('winter evenings show Orion; summer evenings do not', () => {
  assert.ok(at(BETELGEUSE, WINTER) && at(RIGEL, WINTER) && at(SIRIUS, WINTER));
  assert.equal(at(BETELGEUSE, SUMMER), null);
  assert.equal(at(SIRIUS, SUMMER), null);
});

test('Orion as seen from the ground, looking south: Betelgeuse above and left of Rigel, the belt down to the left', () => {
  const [b, r, al, mi] = [BETELGEUSE, RIGEL, ALNITAK, MINTAKA].map((s) => at(s, WINTER));
  assert.ok(b && r && al && mi);
  assert.ok(b.y > r.y && b.x < r.x);
  assert.ok(al.x < mi.x && al.y < mi.y);
  // Sirius to the lower left of the belt, Aldebaran to the upper right
  const si = at(SIRIUS, WINTER);
  const ald = at(ALDEBARAN, WINTER);
  assert.ok(si && ald && si.x < al.x && si.y < al.y && ald.x > mi.x && ald.y > mi.y);
});

test('from space the same shapes hold: Betelgeuse above and left of Rigel', () => {
  const b = at(BETELGEUSE, WINTER, 'space');
  const r = at(RIGEL, WINTER, 'space');
  assert.ok(b && r && b.y > r.y && b.x < r.x);
});

test('the place from the time zone, and the sky by night or tonight at ten', () => {
  assert.deepEqual(placeOf('America/New_York', -300), { lat: 40, lon: -75 });
  assert.equal(placeOf('Australia/Sydney', 660).lat, -35);
  const noon = new Date(2026, 0, 15, 12, 0);
  assert.equal(skyTime(noon).getHours(), 22);
  const late = new Date(2026, 0, 15, 23, 30);
  assert.equal(skyTime(late), late);
});

test('the catalogue: every star to magnitude 4.5, each with a distance', () => {
  assert.ok(BRIGHT_STARS.length > 850);
  for (const [n, ra, dec, mag, , ly] of BRIGHT_STARS) {
    assert.ok(mag <= 4.5 && ly > 0 && ra >= 0 && ra < 360 && Math.abs(dec) <= 90, `HR ${n}`);
  }
});

test('the view looks toward the brightest part of the sky: on a winter evening, Orion is in it', () => {
  // 22:00 local on 1 December (the sky shown by day): Orion is in the east, not the south the view
  // used to face, and the view turns to it
  const early = new Date('2026-12-02T03:00:00Z');
  for (const s of [BETELGEUSE, RIGEL, SIRIUS]) {
    const p = at(s, early);
    assert.ok(p && Math.abs(p.x) < 0.6, JSON.stringify(p));
  }
});
