// The render worker: compiles a patch and streams its samples back in chunks. Every job in hand
// advances one chunk in turn, so a new strike starts sounding while earlier ones still render, and
// no job is ever dropped for another. A cancel stops a job between chunks; a job that has sent its
// last chunk always ends with done.
import '../errors.ts';
import { compile, createRenderer } from '../engine/index.ts';
import type { Reply, Request } from './protocol.ts';

interface WorkerScope {
  onmessage: ((e: MessageEvent<Request>) => void) | null;
  postMessage(message: Reply, transfer?: Transferable[]): void;
}
type RenderRequest = Extract<Request, { type: 'render' }>;
interface Active {
  job: number;
  channels: 1 | 2;
  renderer: ReturnType<typeof createRenderer>;
  size: number;
  chunk: number;
}
const scope = globalThis as unknown as WorkerScope;
const waiting: RenderRequest[] = [];
const active: Active[] = [];
const cancelled = new Set<number>();
let running = false;

/** A job's failure, whole: only words cross to the page, so its name and stack go as words too. */
const fail = (job: number, err: unknown): void => {
  const e = err instanceof Error ? err : new Error(String(err));
  scope.postMessage({ type: 'error', job, name: e.name, message: e.message, stack: e.stack ?? '' });
};

function begin(m: RenderRequest): void {
  try {
    const plan = compile(m.patch, m.sampleRate, m.audition);
    scope.postMessage({
      type: 'begin',
      job: m.job,
      length: plan.length,
      channels: plan.channels,
    });
    active.push({
      job: m.job,
      channels: plan.channels,
      renderer: createRenderer(plan),
      size: m.firstChunk,
      chunk: m.chunk,
    });
  } catch (err) {
    fail(m.job, err);
  }
}
/** One chunk of a job; true while it has more. */
function step(a: Active): boolean {
  const r = a.renderer;
  const L = new Float32Array(a.size);
  const R = a.channels === 2 ? new Float32Array(a.size) : null;
  const offset = r.position;
  const n = r.next(L, R);
  const l = n < a.size ? L.slice(0, n) : L;
  const rr = R && n < a.size ? R.slice(0, n) : R;
  scope.postMessage({ type: 'chunk', job: a.job, offset, L: l, R: rr }, rr ? [l.buffer, rr.buffer] : [l.buffer]);
  a.size = a.chunk;
  if (!r.done) return true;
  scope.postMessage({ type: 'done', job: a.job });
  return false;
}

async function loop(): Promise<void> {
  if (running) return;
  running = true;
  while (waiting.length || active.length) {
    for (let m = waiting.shift(); m; m = waiting.shift()) {
      if (cancelled.delete(m.job)) scope.postMessage({ type: 'cancelled', job: m.job });
      else begin(m);
    }
    const a = active.shift();
    if (a) {
      if (cancelled.delete(a.job)) scope.postMessage({ type: 'cancelled', job: a.job });
      else {
        let more = false;
        try {
          more = step(a);
        } catch (err) {
          fail(a.job, err);
        }
        if (more) active.push(a);
      }
    }
    // let new jobs and cancels arrive between chunks
    await new Promise((res) => setTimeout(res, 0));
  }
  cancelled.clear();
  running = false;
}

scope.onmessage = (e) => {
  const m = e.data;
  if (m.type === 'cancel') cancelled.add(m.job);
  else waiting.push(m);
  void loop();
};
