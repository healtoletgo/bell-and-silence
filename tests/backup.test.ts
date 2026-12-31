// What Android backs up stops at 25 MB, and past it the person's own history goes unsaved: nothing
// large or remade lies there. The app's files are backed up unless a rule leaves them out; the cache and
// getNoBackupFilesDir never are.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const MAIN = new URL('../android/app/src/main/', import.meta.url).pathname;
const read = (f: string): string => readFileSync(join(MAIN, f), 'utf8');
const code = readdirSync(join(MAIN, 'java'), { recursive: true, encoding: 'utf8' })
  .filter((f) => /\.(java|kt)$/.test(f))
  .map((f) => read(join('java', f)))
  .join('\n');

/** Each set of rules that must leave a file out: before Android 12, then its cloud backup and its transfer. */
function ruleSets(): string[] {
  const newer = read('res/xml/data_extraction_rules.xml');
  const section = (tag: string): string => newer.split(`<${tag}>`)[1]?.split(`</${tag}>`)[0] ?? '';
  return [read('res/xml/backup_rules.xml'), section('cloud-backup'), section('device-transfer')];
}

test('the manifest names both sets of backup rules', () => {
  const manifest = read('AndroidManifest.xml');
  assert.match(manifest, /android:fullBackupContent="@xml\/backup_rules"/);
  assert.match(manifest, /android:dataExtractionRules="@xml\/data_extraction_rules"/);
});

test('whatever the app keeps in its backed-up files is left out of every backup', () => {
  const uses = code.match(/getFilesDir\(\)[^;\n]*/g) ?? [];
  assert.ok(uses.length, 'the pattern finds the uses');
  for (const use of uses) {
    const name = /^getFilesDir\(\), "([^"]+)"/.exec(use)?.[1];
    assert.ok(name, `a file in getFilesDir() is named where it is made, so its rule can be checked: ${use}`);
    const path = name.endsWith('/') ? name : name.replace(/\/.*$/, '/');
    for (const rules of ruleSets())
      assert.ok(rules.includes(`<exclude domain="file" path="${path}"`), `${path} is backed up`);
  }
  // other ways into backed-up places
  assert.doesNotMatch(code, /openFileOutput|getExternalFilesDir|getDataDir|getDir\(/);
});

test("the wallpaper's stills are kept where nothing is backed up", () => {
  assert.match(read('java/com/healtoletgo/bellsilence/SkyStills.java'), /getNoBackupFilesDir\(\), "sky\//);
});
