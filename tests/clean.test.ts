// What a report says is public: it has the practice's shape and the error, and none of a person's words.
import assert from 'node:assert/strict';
import test from 'node:test';
import { builtins } from '../src/catalog.ts';
import { failureText, issueUrl, withoutNames, withoutPlaces } from '../src/clean.ts';
import * as K from '../src/score/index.ts';

/** A practice of one's own, with something private in every place a person can write. */
function mine(): { S: K.Store; id: string } {
  const S = K.createStore(builtins, {});
  const add = (one: string, proto: string, own: K.Own): string => {
    S.user[one] = { id: one, proto, own };
    return one;
  };
  const bell = add('o:bell', 'bell:earth', { name: 'SECRET bell', notes: 'SECRET', force: -7.5 });
  const quiet = add('o:quiet', 'silence', { name: 'SECRET quiet', duration: 'fill' });
  const words = add('o:words', 'text', {
    choices: ['SECRET line', 'another SECRET'],
    duration: { min: 20, max: 40 },
    notes: 'SECRET',
  });
  const scene = add('o:scene', 'image:hills', { icon: 'SECRET' });
  const photo = add('o:photo', 'image', { choices: [{ name: 'SECRET.jpg', src: 'asset:SECRET' }] });
  const id = add('o:root', 'score:sit', {
    name: 'SECRET sit',
    notes: 'SECRET',
    duration: { min: 600, max: 600 },
    contents: [scene, photo, bell, words, quiet, bell],
  });
  return { S, id };
}

test('the outline has the bells, lengths and scenes, and no word a person wrote', () => {
  const { S, id } = mine();
  const L = K.layout(S, id, { min: 600, max: 600 }, K.BY_CHANCE);
  const said = K.outline(S, id, L);
  assert.doesNotMatch(said, /SECRET/);
  for (const part of [
    /^score:sit duration=600 at 0s for 600s/,
    /bell:earth force=-7\.5/,
    /image:hills/,
    /a file/,
    /2 texts, the longest 14 characters/,
    /duration=20–40/,
    /silence duration=fill/,
  ])
    assert.match(said, part);
});

test('a practice that cannot be laid out, or that holds itself, still has an outline', () => {
  const { S, id } = mine();
  S.user[id]?.own.contents?.push(id);
  assert.match(K.outline(S, id, null), /itself again/);
});

test('every built-in practice has an outline, its parts by names the app lists', () => {
  const S = K.createStore(builtins, {});
  for (const o of builtins)
    if (o.catalog && K.kindOf(S, o.id) === 'score') {
      const said = K.outline(S, o.id, null);
      assert.ok(said.split('\n').length > K.contents(S, o.id).length, o.id);
      assert.doesNotMatch(said, /^ *(c:|nothing)/m, o.id);
    }
});

test('names, quotes, addresses and folders are taken out', () => {
  assert.equal(
    withoutNames('Could not strike Mum’s bell: 192.168.1.4:80 said "hello Mum"', ['Mum', 'Mum’s bell']),
    'Could not strike ‹name›: ‹address› said "…"',
  );
  // a quote may hold lines and quotes of its own (JSON.parse quotes the file it was given)
  assert.equal(
    withoutNames('Unexpected token \'D\', "Dear "Anna"\nhello"... is not JSON', []),
    'Unexpected token \'D\', "…"... is not JSON',
  );
  assert.equal(withoutNames('fe80::1c2:3ff and anna-mac.local at 12:30', []), '‹address› and ‹address› at 12:30');
  assert.equal(withoutPlaces('/Users/Jane Doe/x and C:\\Users\\Jane Doe\\x'), '/Users/…/x and C:\\Users\\…\\x');
  assert.equal(
    withoutPlaces('at f (file:///Users/someone/Applications/site/index.html#join=1/token:12:5) /Users/someone/x'),
    'at f (index.html:12:5) /Users/…/x',
  );
});

test('an issue fits an address whatever it holds, and says when it was cut', () => {
  const f = { words: `Could not play this: ${'💮'.repeat(4000)}`, at: 'now', build: '1.0.0+1.gabc', on: 'a test' };
  const long = Array.from({ length: 900 }, (_, i) => `    at f${i} (index.html:${i}:1)`).join('\n');
  const url = issueUrl({ ...f, practice: long, error: long });
  assert.ok(url.length < 8000, String(url.length));
  const body = new URL(url).searchParams.get('body') ?? '';
  assert.match(body, /What were you doing/);
  assert.equal(body.match(/cut here to fit/g)?.length, 3);
  assert.equal(body.match(/^~~~$/gm)?.length, 6);
  assert.doesNotMatch(failureText({ ...f, error: long }), /cut here/);
});
