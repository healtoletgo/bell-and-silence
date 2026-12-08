// A control confirmed by a second tap (src/studio/twice.ts), as Discard is.
import assert from 'node:assert/strict';
import test from 'node:test';
import { twice } from '../src/studio/twice.ts';

test('twice: one tap arms, and does nothing; the second does it', () => {
  let did = 0;
  const t = twice(() => did++, 60_000);
  t.tap();
  assert.equal(t.armed, true);
  assert.equal(did, 0, 'one tap does not discard');
  t.tap();
  assert.equal(did, 1, 'two taps do');
  assert.equal(t.armed, false);
});

test('twice: any other tap or key between the two puts it back', () => {
  let did = 0;
  const t = twice(() => did++, 60_000);
  t.tap();
  t.other();
  assert.equal(t.armed, false);
  t.tap();
  assert.equal(did, 0, 'the tap after the cancel only arms again');
  t.other();
});

test('twice: time passing puts it back', async () => {
  let did = 0;
  const t = twice(() => did++, 10);
  t.tap();
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(t.armed, false);
  t.tap();
  assert.equal(did, 0);
  t.other();
});
