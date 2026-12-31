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

// a Galaxy A14 says Android 15 and has not its new Do Not Disturb classes: Play ended the app
test('Do Not Disturb does without what a phone calling itself Android 15 may lack', () => {
  const quiet = res('java/com/healtoletgo/bellsilence/Quiet.java');
  for (const made of ['new AutomaticZenRule.Builder(', 'Condition.SOURCE_USER_ACTION'])
    assert.match(quiet.slice(quiet.indexOf(made)), /catch \(NoSuchMethodError/, made);
});
