// What the joining screens say, state by state: Add's devices, a join's question by code and by
// number, and what is asked before Apple Health is disconnected.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type { CodeView } from '../src/join.ts';
import type { View } from '../src/nearby.ts';
import { healthAsked, ONLY, onWifi, question } from '../src/studio/sync-state.ts';

const NONE: View = { attempt: null, said: null };
const NO_CODE: CodeView = { attempt: null, said: null };
const code = (role: 'scanned' | 'showing', stage: 'ask' | 'waiting' | 'joining'): CodeView => ({
  attempt: { role, stage, name: 'Robin’s iPad' },
  said: null,
});
const byNumber = (more: Partial<NonNullable<View['attempt']>> = {}): View => ({
  attempt: { role: 'b', name: 'Robin’s iPad', number: '042 917', yes: false, joining: false, ...more },
  said: null,
});

test('after a scan: Join X?, then the other’s Yes', () => {
  const ask = question(code('scanned', 'ask'), NONE, false);
  assert.equal(ask?.title, 'Join Robin’s iPad?');
  assert.equal(ask?.line, 'Each gets everything the other has.');
  assert.deepEqual(ask?.yes, { text: 'Join', label: 'Join Robin’s iPad' });
  assert.equal(ask?.no, 'No');
  assert.equal(ask?.foot, ONLY);
  assert.equal(question(code('scanned', 'ask'), NONE, true)?.foot, `${ONLY} A small window opens.`);
  const waiting = question(code('scanned', 'waiting'), NONE, false);
  assert.equal(waiting?.line, 'Now press Yes on Robin’s iPad.');
  assert.deepEqual([waiting?.yes, waiting?.no, waiting?.foot], [null, 'Cancel', '']);
});

test('the one that shows the code is asked Yes or No, and joining offers neither', () => {
  const ask = question(code('showing', 'ask'), NONE, false);
  assert.equal(ask?.line, 'Robin’s iPad wants to join. Each gets everything the other has.');
  assert.deepEqual([ask?.yes?.text, ask?.no, ask?.foot], ['Yes', 'No', ONLY]);
  const joining = question(code('showing', 'joining'), NONE, false);
  assert.deepEqual([joining?.line, joining?.yes, joining?.no], ['Joining…', null, null]);
});

test('by a number: nothing is shown to the one asked before the number, then Yes or No, then Cancel', () => {
  assert.equal(question(NO_CODE, byNumber({ number: null }), false), null);
  const asking = question(NO_CODE, byNumber({ role: 'a', number: null }), false);
  assert.deepEqual([asking?.line, asking?.no], ['Asking Robin’s iPad…', 'Cancel']);
  const asked = question(NO_CODE, byNumber(), false);
  assert.equal(asked?.line, 'Robin’s iPad wants to join. Does it show this number?');
  assert.deepEqual([asked?.number, asked?.yes?.text, asked?.no, asked?.foot], ['042 917', 'Yes', 'No', ONLY]);
  const said = question(NO_CODE, byNumber({ yes: true }), false);
  assert.deepEqual(
    [said?.line, said?.yes, said?.no, said?.mine],
    ['Now press Yes on Robin’s iPad.', null, 'Cancel', true],
  );
  assert.equal(question(NO_CODE, byNumber({ joining: true }), false)?.no, null);
  assert.equal(question(NO_CODE, NONE, false), null);
});

const wifi = {
  here: 'iPhone',
  wifi: true,
  asking: false,
  allowed: true,
  how: 'HOW',
  me: 'Robin’s iPhone',
  found: [] as string[],
  long: false,
};
test('On this Wi-Fi: looking, nothing yet, found, two of one name', () => {
  const look = onWifi(wifi);
  assert.ok(look.kind === 'look');
  assert.equal(look.looking, 'Looking for your other device…');
  assert.equal(
    look.hint,
    'On the other device open Bell & Silence, press ⋯, Sync, then +. Both must be on the same Wi-Fi.',
  );
  const long = onWifi({ ...wifi, long: true });
  assert.ok(long.kind === 'look');
  assert.equal(long.looking, 'Nothing found yet.');
  const found = onWifi({ ...wifi, found: ['Robin’s iPad'], long: true });
  assert.ok(found.kind === 'look');
  assert.deepEqual(
    [found.looking, found.hint, found.seen],
    ['', 'Press Join on one of them.', 'Others see this as Robin’s iPhone.'],
  );
  const twin = onWifi({ ...wifi, found: ['Robin’s iPhone'] });
  assert.ok(twin.kind === 'look');
  assert.deepEqual([twin.hint, twin.twin], ['Both are Robin’s iPhone.', true]);
});

test('On this Wi-Fi, where nothing can be found, says why and where the code will be', () => {
  const said = (x: Partial<typeof wifi>): string[] => {
    const w = onWifi({ ...wifi, ...x });
    assert.ok(w.kind === 'blocked');
    return [w.tell, w.more, w.foot];
  };
  assert.deepEqual(said({ asking: true }), [
    'Press Allow, to find your other device.',
    '',
    'Your QR code shows here once you press Allow.',
  ]);
  assert.deepEqual(said({ allowed: false }), [
    'This iPhone may not use your network, so it finds nothing.',
    'HOW',
    'Your QR code shows here once your network is allowed.',
  ]);
  assert.deepEqual(said({ wifi: false }), [
    'This iPhone is not on Wi-Fi.',
    'Join the one your other device is on.',
    'Your QR code shows here once you are on Wi-Fi.',
  ]);
});

test('a camera refused is said by Scan, with the way to allow it, and both phones name the refusal alike', () => {
  const read = (f: string): string => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  assert.match(read('src/native.ts'), /cameraRefused[^;]*'refused'/);
  for (const f of [
    'ios/App/App/NativePlugin.swift',
    'android/app/src/main/java/com/healtoletgo/bellsilence/NativePlugin.java',
  ])
    assert.match(read(f), /the camera is not allowed[^"]*",\s*"refused"/, f);
  assert.match(read('src/studio/join-page.ts'), /may not use the camera[\s\S]*settingsButton\(\)/);
});

test('before Health is disconnected, and on an iPhone where its permission is taken back', () => {
  assert.equal(
    healthAsked('Apple Health', true).ask,
    'Disconnect Apple Health? Your sessions stop going there, and other apps’ leave Time. What is already there stays.',
  );
  assert.match(healthAsked('Apple Health', true).also, /Settings › Health/);
  assert.equal(healthAsked('Health Connect', false).also, '');
});

test('the screens are wired: names only while Add shows, and leaving a page stops the camera', () => {
  const read = (f: string): string => readFileSync(new URL(`../src/studio/${f}`, import.meta.url), 'utf8');
  const sync = read('sync-page.ts');
  assert.match(sync, /shown: \(\) => ui\.view === 'sync'/);
  assert.match(sync, /adding: \(\) => ui\.view === 'sync' && part === 'add' && !asked\(\)/);
  assert.match(read('index.ts'), /if \(p\.view !== 'sync'\) leftSync\(\)/);
  // no device is called "removed" to a person any more
  for (const f of ['sync-page.ts', 'join-page.ts', 'sync-state.ts'])
    assert.doesNotMatch(read(f), /['`][^'`\n]*\bRemove\b/, f);
});
