// The checks run as work goes on, before each merge: types, lint, tests, the build and the ink's light, timed
// against the 2-minute budget. Says when it is over budget; fails when any check fails.
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';

const BUDGET_S = 120;
// the commands are package.json's own scripts, run by name: one place says what each check is
const scripts = (
  JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { scripts: Record<string, string> }
).scripts;
const checks: [string, string[]][] = ['typecheck', 'lint', 'test', 'build'].map((name) => {
  const cmd = scripts[name];
  if (!cmd) throw new Error(`package.json has no "${name}" script`);
  return [name, ['sh', '-c', cmd]];
});

interface Result {
  name: string;
  ok: boolean;
  s: number;
  out: string;
}
function run(name: string, [cmd, ...args]: string[]): Promise<Result> {
  const t0 = performance.now();
  if (!cmd) throw new Error(`${name} has no command`);
  return new Promise((resolve) => {
    // its own group, so that what it started ends with it
    const p = spawn(cmd, args, { shell: false, detached: true });
    let out = '';
    const late = setTimeout(() => {
      out += `\n${name} did not end in ${2 * BUDGET_S} s: stopped.\n`;
      if (p.pid) process.kill(-p.pid);
    }, 2000 * BUDGET_S);
    p.stdout.on('data', (d: Buffer) => {
      out += d.toString();
    });
    p.stderr.on('data', (d: Buffer) => {
      out += d.toString();
    });
    p.on('error', (err) => {
      out += `${err.message}\n`;
    });
    p.on('close', (code) => {
      clearTimeout(late);
      resolve({ name, ok: code === 0, s: (performance.now() - t0) / 1000, out });
    });
  });
}

const t0 = performance.now();
// they are independent; two at a time keeps each one fast on a laptop
const results: Result[] = [];
for (let i = 0; i < checks.length; i += 2) {
  const pair = checks.slice(i, i + 2).map(([n, c]) => run(n, c));
  results.push(...(await Promise.all(pair)));
}
const total = (performance.now() - t0) / 1000;
for (const r of results) {
  process.stdout.write(`${r.ok ? 'ok  ' : 'FAIL'} ${r.name.padEnd(9)} ${r.s.toFixed(1)} s\n`);
  if (!r.ok) process.stdout.write(`${r.out}\n`);
}
if (total > BUDGET_S)
  process.stdout.write(
    `OVER BUDGET by ${(total - BUDGET_S).toFixed(1)} s: making the checks fast again is the next task.\n`,
  );
// the verdict is the last line, so a shortened view of the output still shows it
const failed = results.filter((r) => !r.ok).map((r) => r.name);
process.stdout.write(
  `check: ${failed.length ? `FAILED (${failed.join(', ')})` : 'passed'} in ${total.toFixed(1)} s of a ${BUDGET_S} s budget\n`,
);
process.exit(failed.length ? 1 : 0);
