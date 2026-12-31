// The one link (src/link.ts): read, and what it does while something is open.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { byPlayed, linkedId, linkOfHash, PLAY_LINK, tagRefusal, whileOpen } from '../src/link.ts';

test('a link names its practice', () => {
  assert.equal(linkedId(`${PLAY_LINK}score:three-chimes`), 'score:three-chimes');
  assert.equal(linkedId(`${PLAY_LINK}o%3Aab12`), 'o:ab12');
});

test('a link with no readable id names none', () => {
  for (const url of [PLAY_LINK, `${PLAY_LINK}a b`, `${PLAY_LINK}%`, `${PLAY_LINK}%zz`, `${PLAY_LINK}x&play`])
    assert.equal(linkedId(url), null, url);
  assert.equal(linkedId('https://bell.healtoletgo.com/#join=1'), null);
  assert.equal(linkedId('https://elsewhere.example/play/#score:x'), null);
});

test("the web app's #play is the same link", () => {
  assert.equal(linkOfHash('#play=score:x'), `${PLAY_LINK}score:x`);
  assert.equal(linkOfHash('#play='), PLAY_LINK);
  assert.equal(linkOfHash('#join=1'), null);
  assert.equal(linkOfHash(''), null);
});

test('what a link does with what is open', () => {
  assert.equal(whileOpen(null, 'a'), 'play');
  assert.equal(whileOpen({ id: 'a', state: 'paused' }, 'a'), 'resume');
  assert.equal(whileOpen({ id: 'a', state: 'playing' }, 'a'), 'nothing');
  assert.equal(whileOpen({ id: 'a', state: 'preparing' }, 'a'), 'nothing');
  assert.equal(whileOpen({ id: 'a', state: 'ended' }, 'a'), 'play');
  assert.equal(whileOpen({ id: 'a', state: 'ended' }, 'b'), 'play');
  assert.equal(whileOpen({ id: 'a', state: 'playing' }, 'b'), 'blocked');
  assert.equal(whileOpen({ id: 'a', state: 'paused' }, 'b'), 'blocked');
});

test('latest played first, the rest as listed', () => {
  const p = (id: string, played?: number) => ({ id, name: id, duration: '1m', ...(played ? { played } : {}) });
  assert.deepEqual(
    byPlayed([p('a'), p('b', 1), p('c'), p('d', 2)]).map((x) => x.id),
    ['d', 'b', 'a', 'c'],
  );
});

test('why a tag was not written, in words', () => {
  assert.match(tagRefusal('small', { holds: 48, needs: 60 }) ?? '', /holds 48 bytes; the link needs 60/);
  for (const code of ['off', 'locked', 'format', 'moved', 'many', 'none']) assert.ok(tagRefusal(code), code);
  assert.equal(tagRefusal(undefined), null);
  assert.equal(tagRefusal('internal'), null);
});
