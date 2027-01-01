// Time's line over years of sessions: set out once, the same as setting out every session against every other.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { planOf } from '../src/time/line.ts';
import type { OtherSession } from '../src/time/other.ts';

const MIN = 60_000;
/** Sessions by a fixed chance, some of them begun together (two apps, one sit). */
function some(n: number, over: number): OtherSession[] {
  let r = 7;
  const chance = (): number => {
    r = (r * 16_807) % 2_147_483_647;
    return r / 2_147_483_647;
  };
  return Array.from({ length: n }, (_, i) => {
    const start = Math.floor(chance() * over);
    return { id: `s${i}`, source: { id: 'a', name: 'A' }, start, end: start + (1 + Math.floor(chance() * 40)) * MIN };
  });
}

test('each session is on the nearest track where it overlaps nothing, longest first', () => {
  const all = some(300, 300 * 30 * MIN);
  const plan = planOf(all, 60 * MIN);
  const tracks: OtherSession[][] = [];
  const want = new Map<string, number>();
  const byStart = [...all].sort((a, b) => a.start - b.start);
  for (const s of byStart.sort((a, b) => b.end - b.start - (a.end - a.start))) {
    let k = tracks.findIndex((t) => !t.some((x) => s.start < x.end && x.start < s.end));
    if (k < 0) k = tracks.push([]) - 1;
    tracks[k]?.push(s);
    want.set(s.id, k);
  }
  assert.ok(tracks.length > 1, 'some overlap, or this shows nothing');
  assert.equal(plan.tracks, tracks.length);
  for (const m of plan.marks) assert.equal(m.track, want.get(m.s.id), m.s.id);
});

test('labels begin a room apart, and every session is under one', () => {
  const all = some(300, 300 * 60 * MIN);
  const { groups } = planOf(all, 60 * MIN);
  assert.equal(groups.flat().length, all.length);
  const heads = groups.map((g) => g[0]?.from ?? 0);
  for (let i = 1; i < heads.length; i++) assert.ok((heads[i] ?? 0) - (heads[i - 1] ?? 0) >= 60 * MIN);
  assert.ok(
    planOf(all, 0).groups.every((g) => g.length === 1),
    'with no room asked, each has its own',
  );
});

test('twenty thousand sessions are set out in well under a second, and once for one list', () => {
  const all = some(20_000, 10 * 365 * 24 * 60 * MIN);
  const t = performance.now();
  const plan = planOf(all, 60 * MIN);
  assert.ok(performance.now() - t < 800, `${Math.round(performance.now() - t)} ms`);
  assert.equal(planOf(all, 60 * MIN), plan);
});
