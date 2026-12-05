// Publishes study pages to healtoletgo.com (the healtoletgo.github.io repository, branch main) without a clone: each file
// is one PUT to GitHub's contents API, so a page is live once Pages deploys (usually under a minute).
//   node scripts/publish-site.ts <local file> <path on the site> [<local file> <path on the site> ...]
// Needs gh, signed in. Refuses a file holding a local path (a home folder or a temp folder): the site is public.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const REPO = 'healtoletgo/healtoletgo.github.io';
const args = process.argv.slice(2);
if (args.length === 0 || args.length % 2) {
  process.stderr.write('usage: node scripts/publish-site.ts <local file> <path on the site> ...\n');
  process.exit(2);
}
const gh = (a: string[]): string => execFileSync('gh', a, { encoding: 'utf8', maxBuffer: 64 << 20 });
for (let i = 0; i < args.length; i += 2) {
  const [local, remote] = [args[i] as string, args[i + 1] as string];
  const bytes = readFileSync(local);
  if (/\/Users\/|\/home\/|\/private\/tmp|\/var\/folders/.test(bytes.toString('utf8')))
    throw new Error(`${local} holds a local path; not publishing it`);
  let sha: string | undefined;
  try {
    sha = gh(['api', `repos/${REPO}/contents/${remote}`, '--jq', '.sha']).trim() || undefined;
  } catch {
    sha = undefined; // a new file
  }
  const body = join(tmpdir(), `publish-${process.pid}-${i}.json`);
  writeFileSync(
    body,
    JSON.stringify({ message: `Phylomorph: ${remote}`, branch: 'main', content: bytes.toString('base64'), sha }),
  );
  const commit = gh([
    'api',
    '--method',
    'PUT',
    `repos/${REPO}/contents/${remote}`,
    '--input',
    body,
    '--jq',
    '.commit.sha',
  ]).trim();
  process.stdout.write(
    `https://healtoletgo.com/${remote}  (${(bytes.length / 1024).toFixed(0)} KB, ${commit.slice(0, 8)})\n`,
  );
}
