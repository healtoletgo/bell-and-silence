// Every distributable, made on a Mac, into dist:
//   desktop  the installers in dist/desktop: macOS (.dmg and .zip, Apple silicon), Windows (x64, an installer and a .zip)
//   ios      the App Store build, signed: dist/ios/export/App.ipa
//   android  the Play builds, signed: dist/android/app-release.aab, and the watch's, wear-release.aab
// `node scripts/package.ts` makes all three; `package ios` (or desktop, android) one. The store
// builds are signed with the keys in stores.ts and carry the version from version.ts.
// `npm run release` uploads what this makes.
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { electronBuild } from './electron.ts';
import { apple, uploadKey } from './stores.ts';
import { version } from './version.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const IPA = join(ROOT, 'dist/ios/export/App.ipa');
export const AAB = join(ROOT, 'dist/android/app-release.aab');
/** the Wear OS app's bundle: made here, not yet uploaded by `release` */
export const WEAR_AAB = join(ROOT, 'dist/android/wear-release.aab');
export const PLATFORMS = ['desktop', 'ios', 'android'] as const;
export type Platform = (typeof PLATFORMS)[number];

const wrap = (platform: 'ios' | 'android'): void => {
  execFileSync(process.execPath, [join(ROOT, 'scripts/wrap.ts'), platform], { stdio: 'inherit', cwd: ROOT });
};

/** The signed App Store build: an archive, exported for App Store Connect. Signing is Xcode's own
 * (automatic), with the API key standing in for a signed-in Xcode. */
function ios(): void {
  const a = apple(),
    v = version();
  wrap('ios');
  const out = join(ROOT, 'dist/ios'),
    archive = join(out, 'App.xcarchive');
  rmSync(archive, { recursive: true, force: true });
  rmSync(dirname(IPA), { recursive: true, force: true });
  const key = [
    '-allowProvisioningUpdates',
    '-authenticationKeyPath',
    a.keyFile,
    '-authenticationKeyID',
    a.keyId,
    '-authenticationKeyIssuerID',
    a.issuer,
  ];
  const xcode = (args: string[]): void => {
    execFileSync('xcodebuild', [...args, ...key, '-quiet'], { cwd: join(ROOT, 'ios/App'), stdio: 'inherit' });
  };
  xcode([
    'archive',
    '-project',
    'App.xcodeproj',
    '-scheme',
    'App',
    '-configuration',
    'Release',
    '-destination',
    'generic/platform=iOS',
    '-archivePath',
    archive,
    `DEVELOPMENT_TEAM=${a.team}`,
    `MARKETING_VERSION=${v.name}`,
    `CURRENT_PROJECT_VERSION=${v.build}`,
  ]);
  const options = join(out, 'ExportOptions.plist');
  writeFileSync(
    options,
    JSON.stringify({
      method: 'app-store-connect',
      destination: 'export',
      teamID: a.team,
      signingStyle: 'automatic',
      uploadSymbols: true,
      manageAppVersionAndBuildNumber: false,
    }),
  );
  execFileSync('plutil', ['-convert', 'xml1', options]);
  xcode(['-exportArchive', '-archivePath', archive, '-exportPath', dirname(IPA), '-exportOptionsPlist', options]);
  if (!existsSync(IPA)) throw new Error(`package: no ${IPA} after the export`);
}

/** The signed Play build: Gradle's release bundle, its keys given as Gradle properties through the
 * environment (so they are not on a command line), with Android Studio's Java when none is set. */
function android(): void {
  const key = uploadKey(),
    v = version();
  wrap('android');
  const studioJava = '/Applications/Android Studio.app/Contents/jbr/Contents/Home';
  const env: NodeJS.ProcessEnv = { ...process.env };
  if (!env['JAVA_HOME'] && existsSync(studioJava)) env['JAVA_HOME'] = studioJava;
  const props: Record<string, string> = { ...key, versionName: v.name, versionCode: String(v.build) };
  for (const [k, value] of Object.entries(props)) env[`ORG_GRADLE_PROJECT_${k}`] = value;
  execFileSync('./gradlew', ['-q', ':app:bundleRelease', ':wear:bundleRelease'], {
    cwd: join(ROOT, 'android'),
    stdio: 'inherit',
    env,
  });
  mkdirSync(dirname(AAB), { recursive: true });
  copyFileSync(join(ROOT, 'android/app/build/outputs/bundle/release/app-release.aab'), AAB);
  copyFileSync(join(ROOT, 'android/wear/build/outputs/bundle/release/wear-release.aab'), WEAR_AAB);
}

export async function packageFor(platform: Platform): Promise<void> {
  const t0 = performance.now();
  if (platform === 'desktop') await electronBuild(['--mac', '--win']);
  else if (platform === 'ios') ios();
  else android();
  process.stdout.write(`package: ${platform} in ${((performance.now() - t0) / 1000).toFixed(1)} s\n`);
}

/** the platforms an argument names: one, or none for all of them */
export function platformsOf(arg: string | undefined, of: readonly string[], verb: string): string[] {
  if (arg === undefined) return [...of];
  if (!of.includes(arg)) throw new Error(`${verb}: no platform ${arg} (${of.join(', ')}, or none for all)`);
  return [arg];
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  for (const p of platformsOf(process.argv[2], PLATFORMS, 'package')) await packageFor(p as Platform);
