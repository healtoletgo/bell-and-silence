// Publishes study pages to healtoletgo.com (the healtoletgo.github.io repository, branch main) without a clone: every file
// goes up in ONE commit (blobs, a tree on top of main's, a commit, the branch moved), so Pages runs one build. One commit
// per file started a build per file, and builds that overlap fail.
//   node scripts/publish-site.ts <local file> <path on the site> [<local file> <path on the site> ...]
// Needs gh, signed in. Refuses a file holding a local path (a home folder or a temp folder): the site is public.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const REPO = 'repos/healtoletgo/healtoletgo.github.io';
const args = process.argv.slice(2);
if (args.length === 0 || args.length % 2) {
  process.stderr.write('usage: node scripts/publish-site.ts <local file> <path on the site> ...\n');
  process.exit(2);
}
let n = 0;
/** One GitHub API call; a body goes through a file, since a page is too large for an argument. */
function api(method: string, path: string, body?: unknown): Record<string, unknown> {
  const a = ['api', '--method', method, `${REPO}/${path}`];
  if (body !== undefined) {
    const file = join(tmpdir(), `publish-${process.pid}-${n++}.json`);
    writeFileSync(file, JSON.stringify(body));
    a.push('--input', file);
  }
  return JSON.parse(execFileSync('gh', a, { encoding: 'utf8', maxBuffer: 64 << 20 })) as Record<string, unknown>;
}

const files: { path: string; bytes: Buffer }[] = [];
for (let i = 0; i < args.length; i += 2) {
  const bytes = readFileSync(args[i] as string);
  if (/\/Users\/|\/home\/|\/private\/tmp|\/var\/folders/.test(bytes.toString('utf8')))
    throw new Error(`${args[i]} holds a local path; not publishing it`);
  files.push({ path: args[i + 1] as string, bytes });
}
const head = (api('GET', 'git/ref/heads/main')['object'] as { sha: string }).sha;
const baseTree = (api('GET', `git/commits/${head}`)['tree'] as { sha: string }).sha;
const tree = files.map((f) => ({
  path: f.path,
  mode: '100644',
  type: 'blob',
  sha: api('POST', 'git/blobs', { content: f.bytes.toString('base64'), encoding: 'base64' })['sha'] as string,
}));
const treeSha = api('POST', 'git/trees', { base_tree: baseTree, tree })['sha'] as string;
const names = files.map((f) => f.path).join(', ');
const commit = api('POST', 'git/commits', { message: `Phylomorph: ${names}`, tree: treeSha, parents: [head] })[
  'sha'
] as string;
api('PATCH', 'git/refs/heads/main', { sha: commit });
for (const f of files)
  process.stdout.write(`https://healtoletgo.com/${f.path}  (${(f.bytes.length / 1024).toFixed(0)} KB)\n`);
process.stdout.write(`one commit, ${commit.slice(0, 8)}\n`);
