// The checks run as work goes on, before each merge: types, lint, tests, the build and the ink's light, timed
// against the 2-minute budget. Says when it is over budget; fails when any check fails.
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';

const BUDGET_S = 120;
// the commands are package.json's own scripts, run by name: one place says what each check is
const scripts = (
  JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { scripts: Record<string, string> }
).scripts;
const checks: [string, string[]][] = ['typecheck', 'lint', 'test', 'build', 'ink-light'].map((name) => {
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
  return new Promise((resolve) => {
    const p = spawn(cmd ?? 'true', args, { shell: false });
    let out = '';
    p.stdout.on('data', (d: Buffer) => {
      out += d.toString();
    });
    p.stderr.on('data', (d: Buffer) => {
      out += d.toString();
    });
    p.on('close', (code) => resolve({ name, ok: code === 0, s: (performance.now() - t0) / 1000, out }));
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
