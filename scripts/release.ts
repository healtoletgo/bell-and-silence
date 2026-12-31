// Send the app to the stores' testers: `package` (signed, versioned), then the upload. iOS goes to
// TestFlight (with asc, the App Store Connect CLI), Android to Play's internal testing track (with
// Google's Play Developer API). Nothing goes to review or to the public: that is done in the
// stores. `node scripts/release.ts` releases both; `release ios` or `release android` one. It
// refuses uncommitted changes, so a build number names one commit. Timed against the ten-minute
// budget for everything before a release.
import { execFileSync } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { androidpublisher, auth } from '@googleapis/androidpublisher';
import { AAB, IPA, packageFor, platformsOf } from './package.ts';
import { apple, google } from './stores.ts';
import { version } from './version.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const APP = 'com.healtoletgo.bellsilence';
const BUDGET_S = 600;
const t0 = performance.now();

if (execFileSync('git', ['status', '--porcelain'], { cwd: ROOT, encoding: 'utf8' }).trim())
  throw new Error('release: uncommitted changes (a build number names one commit)');
// About links to the commit on GitHub: one that is not there yet would lead nowhere
if (!execFileSync('git', ['branch', '-r', '--contains', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim())
  throw new Error('release: this commit is not on GitHub yet (git push first)');
const v = version();

/** Play's internal testing tracks, the phone's and Wear OS's. The watch's is not uploaded to yet
 *  (docs/design/wear.md, "Before release"). */
export const TRACKS = { phone: 'internal', watch: 'wear:qa' } as const;

async function ios(): Promise<void> {
  const a = apple();
  await packageFor('ios');
  const env = { ...process.env, ASC_KEY_ID: a.keyId, ASC_ISSUER_ID: a.issuer, ASC_PRIVATE_KEY_PATH: a.keyFile };
  execFileSync(
    'asc',
    ['builds', 'upload', '--app', APP, '--ipa', IPA, '--if-exists', 'skip', '--verify-timeout', '2m'],
    {
      stdio: 'inherit',
      env,
    },
  );
}

async function android(): Promise<void> {
  const g = google();
  await packageFor('android');
  const play = androidpublisher({
    version: 'v3',
    auth: new auth.GoogleAuth({
      keyFile: g.serviceAccountFile,
      scopes: ['https://www.googleapis.com/auth/androidpublisher'],
    }),
  });
  const editId = (await play.edits.insert({ packageName: APP })).data.id;
  if (!editId) throw new Error('release: Play opened no edit');
  // a rerun sends nothing new, as asc's --if-exists skip does on iOS
  const have = (await play.edits.bundles.list({ packageName: APP, editId })).data.bundles ?? [];
  if (!have.some((b) => b.versionCode === v.build))
    await play.edits.bundles.upload({
      packageName: APP,
      editId,
      media: { mimeType: 'application/octet-stream', body: createReadStream(AAB) },
    });
  // Play takes only drafts until the app has been published once; then the release goes straight to testers
  const track = async (status: 'completed' | 'draft'): Promise<void> => {
    await play.edits.tracks.update({
      packageName: APP,
      editId,
      track: TRACKS.phone,
      requestBody: {
        track: TRACKS.phone,
        releases: [{ name: `${v.name} (${v.build})`, versionCodes: [String(v.build)], status }],
      },
    });
  };
  try {
    await track('completed');
  } catch (e) {
    if (!/draft/i.test((e as Error).message)) throw e;
    await track('draft');
    process.stdout.write(
      'release: android is a draft until the app is first published (roll it out in Play Console)\n',
    );
  }
  await play.edits.commit({ packageName: APP, editId });
}

for (const p of platformsOf(process.argv[2], ['ios', 'android'], 'release')) {
  await (p === 'ios' ? ios() : android());
  process.stdout.write(`release: ${p} ${v.name} (${v.build}) sent to its testers\n`);
}
const s = (performance.now() - t0) / 1000;
process.stdout.write(
  `release: done in ${s.toFixed(1)} s of a ${BUDGET_S} s budget${s > BUDGET_S ? ' (OVER BUDGET)' : ''}\n`,
);
