// Health (DESIGN.md, "Health"): other apps' sessions on Time, and that they stay on the phone that
// read them: not kept, exported, synced, or put in Copy or Report.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { besideOurs, covered, type OtherSession, othersOf, spans } from '../src/time/other.ts';
import { type Owed, onSessionKept, oweInto } from '../src/time/owed.ts';
import type { Session } from '../src/time/session.ts';

const T0 = Date.UTC(2026, 0, 1, 12);
const min = 60_000;
/** One of ours: stretches as [start minute, end minute]. */
const ours = (...x: [number, number][]): Session =>
  ({
    stretches: x.map(([a, b]) => ({ wall: T0 + a * min, at: a * 60, to: b * 60 })),
  }) as unknown as Session;
const theirs = (a: number, b: number, app = 'com.example.calm'): OtherSession => ({
  id: `other:${a}`,
  source: { id: app, name: 'Secret App Name' },
  start: T0 + a * min,
  end: T0 + b * min,
});

test('time covered counts overlaps once', () => {
  assert.equal(covered([...spans(ours([0, 10])), ...spans(theirs(5, 15))]), 15 * 60);
  assert.equal(covered([...spans(theirs(0, 10)), ...spans(theirs(2, 3)), ...spans(theirs(20, 21))]), 11 * 60);
  assert.equal(covered([]), 0);
});

test('theirs is hidden only when both ends are within a minute of one of ours', () => {
  const mine = [ours([0, 10], [12, 20])];
  const hidden = (o: OtherSession): boolean => besideOurs([o], mine).length === 0;
  assert.equal(hidden(theirs(0.9, 9.1)), true, 'a stretch of ours');
  assert.equal(hidden(theirs(0, 20)), true, 'our whole session (a watch logging the same sit)');
  assert.equal(hidden(theirs(0, 15)), false, 'one end only');
  assert.equal(hidden(theirs(2, 8)), false, 'within ours, but shorter');
  assert.equal(hidden(theirs(30, 40)), false);
});

test('the quick way of hiding copies answers as comparing each with each did', () => {
  let r = 7;
  const rnd = (n: number): number => {
    r = (r * 16807) % 2147483647;
    return r % n;
  };
  for (let round = 0; round < 50; round++) {
    // halves of a minute, so ends fall on and around the limit
    const mine = Array.from({ length: 40 }, () => {
      const a = rnd(400) / 2;
      const b = a + 1 + rnd(20) / 2;
      const c = b + rnd(4) / 2;
      return rnd(2) ? ours([a, b]) : ours([a, b], [c, c + 1 + rnd(8) / 2]);
    });
    const list = Array.from({ length: 80 }, () => {
      const a = rnd(400) / 2;
      return theirs(a, a + 1 + rnd(30) / 2);
    });
    const each = mine.flatMap((s) => {
      const x = spans(s);
      return [...x, { from: x[0]?.from ?? 0, to: x.at(-1)?.to ?? 0 }];
    });
    assert.deepEqual(
      besideOurs(list, mine),
      list.filter((o) => !each.some((m) => Math.abs(m.from - o.start) <= min && Math.abs(m.to - o.end) <= min)),
    );
  }
});

test('a bad entry is told, by its place and field, never by an app, a title or a time', () => {
  const good = { id: 'a', app: 'com.example.calm', appName: 'Secret App Name', start: 1000, end: 2000 };
  const { sessions, bad } = othersOf({
    sessions: [good, { ...good, end: 1000 }, { ...good, start: Number.NaN, appName: '' }, null],
  });
  assert.equal(sessions.length, 1);
  assert.deepEqual(sessions[0]?.source, { id: 'com.example.calm', name: 'Secret App Name' });
  assert.deepEqual(bad, [
    'session 1: end',
    'session 2: appName, start, end',
    'session 3: id, app, appName, start, end',
  ]);
  assert.throws(() => othersOf({ nope: 1 }), /no list of sessions/);
});

// Export, sync, delete, Copy and Report take what is kept, and these are never kept. Held by the
// source: only what shows them may name them, and what reads them writes nowhere.
const SRC = new URL('../src/', import.meta.url);
const sources = (readdirSync(SRC, { recursive: true }) as string[]).filter((f) => f.endsWith('.ts'));
const text = (f: string): string => readFileSync(new URL(f, SRC), 'utf8');
const SHOWS = new Set([
  'studio/others.ts',
  'studio/time.ts',
  'studio/timeline.ts',
  'studio/health.ts',
  // Sync draws and counts them: a line's strokes and a number, taken from their start times alone
  'studio/sync-page.ts',
  'time/other.ts',
  'time/line.ts',
]);

test('nothing that exports, syncs, keeps or reports can take another app’s session', () => {
  for (const f of sources.filter((x) => !SHOWS.has(x)))
    assert.doesNotMatch(text(f), /from '[^']*\/others?\.ts'/, `src/${f} reads other apps’ sessions`);
});
test('Sync takes only when each of theirs began, and how many apps they are from', () => {
  const uses = text('studio/sync-page.ts').match(/\bbesideMine\(\)\.[^\n]*/g);
  assert.deepEqual(uses, ['besideMine().map((o) => o.start);', 'besideMine().map((o) => o.source.id)).size;']);
});
test('what reads and shows other apps’ sessions keeps none of them', () => {
  for (const f of ['studio/others.ts', 'time/other.ts'])
    assert.doesNotMatch(
      text(f),
      /localStorage|sessionStorage|indexedDB|time\/db\.ts|\bkeep\(/,
      `src/${f} keeps something`,
    );
});
test('the report’s line about health says states and counts only', () => {
  const said = /export function healthSaid\(\): string \{[\s\S]*?\n\}/.exec(text('studio/health.ts'))?.[0];
  assert.ok(said);
  assert.doesNotMatch(said, /\.name\b|\.start\b|\.end\b/);
});

test('both phones’ bridges take the same calls', () => {
  const root = new URL('../', import.meta.url);
  const read = (f: string): string => readFileSync(new URL(f, root), 'utf8');
  const kotlin = read('android/app/src/main/java/com/healtoletgo/bellsilence/HealthPlugin.kt');
  const swift = read('ios/App/App/NativePlugin.swift');
  for (const call of ['health', 'connectHealth', 'mindful', 'mindfulAbout', 'mindfulOthers']) {
    assert.match(kotlin, new RegExp(`fun ${call}\\(call: PluginCall\\)`), `Android lacks ${call}`);
    assert.match(swift, new RegExp(`CAPPluginMethod\\(name: "${call}"`), `the iPhone lacks ${call}`);
  }
});

test('a session not written is owed; the whole set, once owed, stays owed', () => {
  const m = new Map<string, Owed>();
  oweInto(m, 'a', 'about');
  oweInto(m, 'a', 'set');
  oweInto(m, 'a', 'about');
  assert.deepEqual([...m], [['a', 'set']]);
  assert.equal(onSessionKept('update'), 'owe');
  assert.equal(onSessionKept('off'), 'send');
  assert.equal(onSessionKept('ask'), 'nothing');
});

const source = (path: string): string => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('a checked menu item shows its mark in every menu', () => {
  assert.match(source('src/styles.css'), /^\.menu button\[aria-checked="true"\]::after/m);
});

test('what Health Connect was asked is in no backup or device transfer', () => {
  const xml = 'android/app/src/main/res/xml';
  assert.equal(source(`${xml}/backup_rules.xml`).match(/<exclude [^>]*health\.xml/g)?.length, 1);
  assert.equal(source(`${xml}/data_extraction_rules.xml`).match(/<exclude [^>]*health\.xml/g)?.length, 2);
});

test('both phones’ bridges answer the same calls', () => {
  const swift = source('ios/App/App/Health.swift');
  const kotlin = source('android/app/src/main/java/com/healtoletgo/bellsilence/HealthPlugin.kt');
  for (const call of ['health', 'connectHealth', 'mindful', 'mindfulAbout', 'mindfulOthers']) {
    assert.match(swift, new RegExp(`@objc func ${call}\\(`));
    assert.match(kotlin, new RegExp(`fun ${call}\\(call: PluginCall\\)`));
  }
  // Android alone: Apple documents no address for its Health app, and the page never asks it to open
  assert.match(kotlin, /fun openHealth\(call: PluginCall\)/);
});

test('a redraw of Time puts back the moment that was noted: one middle for both', () => {
  // theirs arriving redraws Time just after it opens: with two middles the line jumped past Now
  const time = source('src/studio/time.ts');
  assert.match(time, /const centre = .*roomAlong\(c, drawnAcross\) \/ 2;/);
  assert.match(time, /const room = roomAlong\(c, across\);/);
});

test('an app with health data and no launcher icon is still named, not shown by its package', () => {
  const manifest = readFileSync(new URL('../android/app/src/main/AndroidManifest.xml', import.meta.url), 'utf8');
  const queries = manifest.slice(manifest.indexOf('<queries>'), manifest.indexOf('</queries>'));
  // what every app with health permissions declares on Android 14 on
  assert.match(queries, /android\.intent\.action\.VIEW_PERMISSION_USAGE/);
  assert.match(queries, /android\.intent\.category\.HEALTH_PERMISSIONS/);
});

test('with no Health, or a Health Connect too old, a kept session owes nothing', () => {
  assert.equal(onSessionKept('unavailable'), 'nothing');
  assert.equal(onSessionKept('unsupported'), 'nothing');
});
