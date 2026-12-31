// The app's version, from one source for every platform: the name people see is package.json's
// `version`; the build number is the count of commits, so it always rises and names one commit.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

export interface Version {
  /** what people see: 0.4.0 (iOS CFBundleShortVersionString, Android versionName) */
  name: string;
  /** what the stores order by: the commit count (iOS CFBundleVersion, Android versionCode) */
  build: number;
}

const git = (...args: string[]): string => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim();

/** What a build says of itself, on the About page and in the copied state. */
export interface Stamp extends Version {
  /** the build, whole, as semver writes it: 1.0.0+575.gbe92abf, with .dirty when what it is made from was not all committed */
  full: string;
  /** the commit it was made from, whole: its page on GitHub */
  commit: string;
  /** when it was made (ISO) */
  date: string;
}

/** What the page is made from: a change here not committed makes a build dirty, one elsewhere does not. */
const INPUTS = ['src', 'scripts', 'package.json', 'package-lock.json'];

export function stamp(): Stamp {
  const v = version();
  const commit = git('rev-parse', 'HEAD');
  const meta = [String(v.build), `g${commit.slice(0, 7)}`];
  if (git('status', '--porcelain', '--', ...INPUTS)) meta.push('dirty');
  return { ...v, full: `${v.name}+${meta.join('.')}`, commit, date: new Date().toISOString() };
}

export function version(): Version {
  const { version: name } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { version: string };
  // a shallow clone counts only the commits it has
  if (git('rev-parse', '--is-shallow-repository') === 'true')
    throw new Error('version: a shallow clone (git fetch --unshallow)');
  return { name, build: Number(git('rev-list', '--count', 'HEAD')) };
}
