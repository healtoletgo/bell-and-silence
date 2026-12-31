import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const res = (file: string): string => readFileSync(`android/app/src/main/${file}`, 'utf8');
const ground = (values: string): string | undefined =>
  /name="splash_ground">(#\w+)</.exec(res(`res/${values}/splash.xml`))?.[1];

test('an Android phone at night opens dark all the way to the page', () => {
  assert.match(
    res('java/com/healtoletgo/bellsilence/MainActivity.java'),
    /setBackgroundColor\(getColor\(R\.color\.splash_ground\)\)/,
  );
  const [day, night] = [ground('values'), ground('values-night')];
  assert.ok(day && night && day !== night, `day ${day}, night ${night}`);
});
