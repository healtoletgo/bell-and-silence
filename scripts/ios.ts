// Open it on the iPhone and the Apple Watch: readies the iOS project (wrap.ts ios), builds it for
// the Simulator (signed ad hoc, so its entitlements apply: the watch's mindfulness session needs
// them), installs the app on a paired iPhone simulator and the watch app on its watch, and launches
// both, and brings the Simulator forward. The pair: the first whose two are booted, else the first
// with either booted, else the first (booted here, and waited for). Timed.
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { version } from './version.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
/** A warm run's budget, as the loop's: a minute. */
const BUDGET_S = 60;
const APP = 'com.healtoletgo.bellsilence';
const t0 = performance.now();
const v = version();
const run = (cmd: string, args: string[]): string =>
  execFileSync(cmd, args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 1 << 28 });

execFileSync(process.execPath, [join(ROOT, 'scripts/wrap.ts'), 'ios'], { stdio: 'inherit', cwd: ROOT });

// the pair
interface Device {
  udid: string;
  state: string;
  name: string;
}
interface Pairs {
  pairs: Record<string, { watch: Device; phone: Device }>;
}
const pairs = Object.values((JSON.parse(run('xcrun', ['simctl', 'list', 'pairs', '--json'])) as Pairs).pairs);
const booted = (d: Device): boolean => d.state === 'Booted';
const pair =
  pairs.find((p) => booted(p.phone) && booted(p.watch)) ??
  pairs.find((p) => booted(p.phone) || booted(p.watch)) ??
  pairs[0];
if (!pair) throw new Error('ios: no paired iPhone and Apple Watch simulators (make a pair in Xcode’s Devices)');
// boots either if it is not up, and waits until it is (a device still booting is waited for too)
for (const d of [pair.phone, pair.watch]) run('xcrun', ['simctl', 'bootstatus', d.udid, '-b']);

// the build: into dist, where the products are found again
const derived = join(ROOT, 'dist/ios');
process.stdout.write(`ios: building for ${pair.phone.name} and ${pair.watch.name}\n`);
execFileSync(
  'xcodebuild',
  [
    '-project',
    'App.xcodeproj',
    '-scheme',
    'App',
    '-configuration',
    'Debug',
    '-destination',
    'generic/platform=iOS Simulator',
    '-derivedDataPath',
    derived,
    '-quiet',
    'CODE_SIGN_IDENTITY=-',
    'CODE_SIGNING_REQUIRED=YES',
    'CODE_SIGNING_ALLOWED=YES',
    `MARKETING_VERSION=${v.name}`,
    `CURRENT_PROJECT_VERSION=${v.build}`,
    'build',
  ],
  { cwd: join(ROOT, 'ios/App'), stdio: 'inherit' },
);
const app = join(derived, 'Build/Products/Debug-iphonesimulator/App.app');
run('xcrun', ['simctl', 'install', pair.phone.udid, app]);
run('xcrun', ['simctl', 'install', pair.watch.udid, join(app, 'Watch/Watch.app')]);
run('xcrun', ['simctl', 'launch', '--terminate-running-process', pair.phone.udid, APP]);
run('xcrun', ['simctl', 'launch', '--terminate-running-process', pair.watch.udid, `${APP}.watchkitapp`]);
run('open', ['-a', 'Simulator']);
const s = (performance.now() - t0) / 1000;
process.stdout.write(
  `ios: open on ${pair.phone.name} and ${pair.watch.name} in ${s.toFixed(1)} s of a ${BUDGET_S} s budget${s > BUDGET_S ? ' (OVER BUDGET)' : ''}\n`,
);
