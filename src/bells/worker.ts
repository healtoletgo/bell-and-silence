// The render worker: compiles a patch and streams its samples back in chunks. A newer job, or a
// cancel, stops the current one between chunks.
import { compile, createRenderer } from '../engine/index.ts';
import type { Reply, Request } from './protocol.ts';

interface WorkerScope {
  onmessage: ((e: MessageEvent<Request>) => void) | null;
  postMessage(message: Reply, transfer?: Transferable[]): void;
}
const scope = globalThis as unknown as WorkerScope;
let current = 0;

async function run(m: Extract<Request, { type: 'render' }>): Promise<void> {
  const job = m.job;
  current = job;
  let plan: ReturnType<typeof compile>;
  try {
    plan = compile(m.patch, m.sampleRate, m.audition);
  } catch (err) {
    scope.postMessage({ type: 'error', job, message: err instanceof Error ? err.message : String(err) });
    return;
  }
  scope.postMessage({ type: 'begin', job, length: plan.length, channels: plan.channels, sampleRate: plan.sampleRate });
  const r = createRenderer(plan);
  let size = m.firstChunk;
  while (!r.done) {
    const L = new Float32Array(size);
    const R = plan.channels === 2 ? new Float32Array(size) : null;
    const offset = r.position;
    const n = r.next(L, R);
    const l = n < size ? L.slice(0, n) : L;
    const rr = R && n < size ? R.slice(0, n) : R;
    scope.postMessage({ type: 'chunk', job, offset, L: l, R: rr }, rr ? [l.buffer, rr.buffer] : [l.buffer]);
    size = m.chunk;
    await new Promise((res) => setTimeout(res, 0));
    if (current !== job) {
      scope.postMessage({ type: 'cancelled', job });
      return;
    }
  }
  scope.postMessage({ type: 'done', job });
}

scope.onmessage = (e) => {
  const m = e.data;
  if (m.type === 'cancel') {
    if (current === m.job) current = 0;
    return;
  }
  void run(m);
};
