// Full stacks in a report, none of a person's words in them, and a bug told apart from an expected failure.
import assert from 'node:assert/strict';
import test from 'node:test';
import { failureText, issueUrl, withoutNames, withoutPlaces } from '../src/clean.ts';
import { account } from '../src/dom.ts';
import { Bug, isInside, Said } from '../src/errors.ts';

test('a bug is told by what it is, never by its words', () => {
  for (const e of [new Bug('x'), new TypeError('x'), Object.assign(new Error('x'), { code: 'internal' })])
    assert.ok(isInside(e), e.name);
  for (const e of [new Said('x'), new Error('x'), new DOMException('x', 'QuotaExceededError'), 'x'])
    assert.ok(!isInside(e), String(e));
});

test('an account has the whole stack, every cause and the native stack, with the person’s words taken out', () => {
  assert.ok(((Error as { stackTraceLimit?: number }).stackTraceLimit ?? 0) >= 50);
  const trace = [
    'java.io.IOException: /data/user/0/com.x/cache/files/My Secret Sit.json: could not open "Secret',
    '\tat com.healtoletgo.bellsilence.NativePlugin.file(NativePlugin.java:120)',
    'NSCocoaErrorDomain 4: /var/mobile/Containers/Data/Application/AB/tmp/files/Secret.wav',
    'Caused by: Mum at someone@example.com, 192.168.1.4',
  ].join('\n');
  let cause: Error = Object.assign(new Error('Mum'), { data: { trace } });
  for (let i = 0; i < 12; i++) cause = new Error(`level ${i}`, { cause });
  const said = account(cause, (s) => withoutNames(withoutPlaces(s), ['Mum']));
  assert.equal(said.match(/caused by /g)?.length, 12);
  assert.match(said, /NativePlugin\.java:120/);
  assert.doesNotMatch(said, /Secret|Mum|example\.com|192\.168|\/data\/|\/var\//);
});

test('an issue keeps the error ahead of the practice, and says where the whole of it is', () => {
  const f = { words: 'Could not play', at: 'now', build: 'b', on: 'a test', app: 'web', screen: 'home', did: 'Play' };
  const error = Array.from({ length: 40 }, (_, i) => `    at f${i} (index.html:${i}:1)`).join('\n');
  const practice = 'score:sit\n'.repeat(900);
  const body = new URL(issueUrl({ ...f, view: '390×844', error, practice })).searchParams.get('body') ?? '';
  assert.match(body, /at f39 /);
  assert.ok(body.indexOf('The error:') < body.indexOf('The practice playing'));
  assert.match(body, /Copy the details has the whole/);
  for (const line of ['App: web', 'Screen: home', 'Last action: Play', 'Viewport: 390×844'])
    assert.ok(body.includes(line), line);
  assert.ok(failureText({ ...f, error, practice }).includes(practice.trim()));
});
