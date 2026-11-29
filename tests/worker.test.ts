// The render worker, run in node with a stand-in for the worker scope: jobs in hand all finish,
// and a cancel stops only the job it names.
import assert from 'node:assert/strict';
import test from 'node:test';
import type { Reply, Request } from '../src/bells/protocol.ts';
import { BUILT_IN } from '../src/presets.ts';

const replies: Reply[] = [];
const scope = globalThis as unknown as {
  postMessage: (m: Reply) => void;
  onmessage: ((e: { data: Request }) => void) | null;
};
scope.postMessage = (m) => replies.push(m);
await import('../src/bells/worker.ts');

const send = (data: Request): void => scope.onmessage?.({ data });
const settle = (jobs: number[]): Promise<void> =>
  new Promise((res) => {
    const t = setInterval(() => {
      if (jobs.every((j) => replies.some((r) => r.job === j && r.type !== 'begin' && r.type !== 'chunk'))) {
        clearInterval(t);
        res();
      }
    }, 5);
  });
const render = (job: number, i: number): Request => {
  const p = BUILT_IN[i];
  assert.ok(p);
  return {
    type: 'render',
    job,
    patch: { ...p, render: { maxSeconds: 2 } },
    sampleRate: 8000,
    audition: { muted: [], solo: [], ablate: [] },
    firstChunk: 1000,
    chunk: 2000,
  };
};
const endOf = (job: number): string | undefined =>
  replies.find((r) => r.job === job && (r.type === 'done' || r.type === 'cancelled' || r.type === 'error'))?.type;

test('two jobs sent together both finish (a score with two bells plays both)', async () => {
  send(render(1, 0));
  send(render(2, 1));
  await settle([1, 2]);
  assert.equal(endOf(1), 'done');
  assert.equal(endOf(2), 'done');
  const samples = (job: number): number =>
    replies.reduce((n, r) => n + (r.job === job && r.type === 'chunk' ? r.L.length : 0), 0);
  for (const job of [1, 2]) {
    const begin = replies.find((r): r is Extract<Reply, { type: 'begin' }> => r.job === job && r.type === 'begin');
    assert.equal(samples(job), begin?.length, `job ${job} sent every sample`);
  }
});

test('a cancel stops the job it names, and only that one', async () => {
  send(render(3, 0));
  send(render(4, 1));
  send({ type: 'cancel', job: 3 });
  await settle([3, 4]);
  assert.equal(endOf(3), 'cancelled');
  assert.equal(endOf(4), 'done');
});

test('a bell that cannot compile is an error for its job alone', async () => {
  const bad = render(5, 0);
  if (bad.type === 'render') bad.patch = { ...bad.patch, bell: { ...bad.patch.bell, modes: [] } };
  send(bad);
  send(render(6, 1));
  await settle([5, 6]);
  assert.equal(endOf(5), 'error');
  assert.equal(endOf(6), 'done');
});
