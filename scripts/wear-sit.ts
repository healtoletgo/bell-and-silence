// A real sit on a watch (or a Wear emulator), measured: a debug build of the Wear OS app plays a
// built-in practice with the display off and the watch forced into doze, and each bell's lateness is
// read back. It takes the practice's own length.
//   node scripts/wear-sit.ts <adb serial> [practice id | hour | five]
// `hour` plays an hour with a bell every five minutes, `five` five minutes with one every half minute,
// each put where the phone's catalog goes.
// The APK: android/wear/build/outputs/apk/debug/wear-debug.apk (./gradlew :wear:assembleDebug).
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const APP = 'com.healtoletgo.bellsilence.cable';
const ACTIVITY = `${APP}/com.healtoletgo.bellsilence.wear.MainActivity`;
/** a bell this late or later fails the run */
const LATE_MS = 1000;

const [serial, asked = 'score:turning-words'] = process.argv.slice(2);
/** made practices: their length, and the time from bell to bell (s) */
const MADE: Record<string, [number, number]> = { hour: [3600, 300], five: [300, 30] };
const made = MADE[asked];
const practice = made ? `test:${asked}` : asked;
if (!serial) throw new Error('wear-sit: give the adb serial of the watch (adb devices)');
const ADB = join(process.env['ANDROID_HOME'] ?? join(homedir(), 'Library/Android/sdk'), 'platform-tools/adb');
const adb = (...args: string[]): string => execFileSync(ADB, ['-s', serial, ...args], { encoding: 'utf8' }).trim();
const sh = (command: string): string => adb('shell', command);
const say = (line: string): void => {
  process.stdout.write(`wear-sit: ${line}\n`);
};

const catalog = JSON.parse(readFileSync(join(ROOT, 'android/wear/src/main/assets/catalog.json'), 'utf8')) as {
  practices: { id: string; name: string; notes: string; drawn: number; length: number; events: object[] }[];
  bells: { bell: string; force: number }[];
};
if (made) {
  const [length, every] = made;
  const bell = catalog.bells[0];
  if (!bell) throw new Error('wear-sit: the built-in catalog has no bell');
  const events = Array.from({ length: length / every + 1 }, (_, i) => ({
    t: i * every,
    kind: 'bell',
    bell: bell.bell,
    force: bell.force,
  }));
  catalog.practices = [{ id: practice, name: asked, notes: '', drawn: 1, length, events }];
}
const first = catalog.practices.find((p) => p.id === practice);
if (!first) throw new Error(`wear-sit: no practice ${practice} in the built-in catalog`);

adb('install', '-r', join(ROOT, 'android/wear/build/outputs/apk/debug/wear-debug.apk'));
// as it was before any run that was cut off
sh('dumpsys deviceidle unforce');
sh('dumpsys battery reset');
sh('input keyevent KEYCODE_WAKEUP');
sh(`pm clear ${APP}`);
if (made) {
  const file = join(tmpdir(), 'wear-sit-catalog.json');
  writeFileSync(file, JSON.stringify(catalog));
  adb('push', file, '/data/local/tmp/wear-sit-catalog.json');
  sh(`run-as ${APP} mkdir -p files`);
  sh(`cat /data/local/tmp/wear-sit-catalog.json | run-as ${APP} sh -c 'cat > files/catalog.json'`);
}
sh(`pm grant ${APP} android.permission.POST_NOTIFICATIONS`);
sh(`am start -W -n ${ACTIVITY} --es sit ${practice}`);
say(`${practice} started, ${first.length} s`);
try {
  await sleep(5000);
  sh('dumpsys battery unplug');
  sh('input keyevent KEYCODE_SLEEP');
  await sleep(3000);
  say(`forced doze: ${sh('dumpsys deviceidle force-idle deep')}`);
  const end = Date.now() + (first.length + 30) * 1000;
  while (Date.now() < end) {
    await sleep(Math.min(60_000, end - Date.now()));
    const state = sh('dumpsys deviceidle get deep');
    const screen = /mWakefulness=(\w+)/.exec(sh('dumpsys power'))?.[1];
    say(`${Math.max(0, Math.round((end - Date.now()) / 1000))} s to go: doze ${state}, screen ${screen}`);
  }
} finally {
  sh('dumpsys deviceidle unforce');
  sh('dumpsys battery reset');
}

const read = (path: string): string => sh(`run-as ${APP} sh -c 'if [ -e ${path} ]; then cat ${path}; fi'`);
const strikes = read('files/strikes.jsonl')
  .split('\n')
  .filter(Boolean)
  .map((l) => JSON.parse(l) as { t: number; due: number; struck: number | null; lateMs: number });
const records = read('files/ended/*')
  .split(/(?<=})(?={)/)
  .filter(Boolean)
  .map((r) => JSON.parse(r) as { of: string; drawn: number; how: string });
const problems = read('files/problems.txt');
const record = records.at(-1);
const draw = catalog.practices.find((p) => p.id === practice && p.drawn === record?.drawn);
const bells = (draw?.events as { kind: string }[] | undefined)?.filter((e) => e.kind === 'bell').length;
for (const s of strikes) say(`bell at ${s.t} s: ${s.struck === null ? 'NOT struck' : 'struck'}, ${s.lateMs} ms late`);
const late = strikes.map((s) => s.lateMs).sort((a, b) => a - b);
say(`${strikes.length} of ${bells} bells; late: median ${late[late.length >> 1]} ms, worst ${late.at(-1)} ms`);
say(`record: ${record ? `${record.how}, draw ${record.drawn}` : 'none'}`);
if (problems) say(`problems:\n${problems}`);
const failed =
  strikes.length !== bells ||
  strikes.some((s) => s.struck === null || s.lateMs >= LATE_MS) ||
  record?.how !== 'complete' ||
  problems !== '';
say(failed ? 'FAILED' : 'passed');
process.exit(failed ? 1 : 0);
