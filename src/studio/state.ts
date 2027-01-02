// The state of the app, as text for the clipboard (About's Copy): what Export everything carries, less the files' bytes,
// which are too big for a clipboard, and `app`: the build, where it runs, its settings, the files it keeps and the
// messages it has shown. Import takes it (it reads no `app`), so a failure can be opened on another machine.
// Never in it: your devices' key (it has its own store), your devices' names and addresses, and the address's #
// (a join link carries a token).
import build from 'virtual:build';
import { messages, reason } from '../dom.ts';
import { theme } from '../theme.ts';
import { everything } from '../time/db.ts';
import { healthSaid } from './health.ts';
import { keptFiles } from './media.ts';
import { doc, keptObjects, S } from './store.ts';
import { bundleOf } from './transfer.ts';

/** What is taken from localStorage by name: a new key is not copied until it is named here. */
const KEPT = [
  'bellsilence.device',
  'bellsilence.health.owed',
  'bellsilence.health.writing',
  'bellsilence.library.v1',
  'bellsilence.objects.v1',
  'bellsilence.output',
  'bellsilence.quiet',
  'bellsilence.removed',
  'bellsilence.renamed.v7',
  'bellsilence.vibration',
  'bellsilence.volumes',
  'bellsilence.warmup',
  'bellsilence.watch.bells',
  'bellsilence.watch.draws',
  'bellsilence.watch.unread',
] as const;

/** Your devices, as far as a failure needs them: which, what kind, when last met. */
const devices = (): unknown[] =>
  (JSON.parse(localStorage.getItem('bellsilence.devices') ?? '[]') as Record<string, unknown>[]).map(
    ({ id, kind, met, deleted }) => ({ id, kind, met, deleted }),
  );

/** Every name a person has given here (to things, their files and texts, and devices): kept out of a report. */
export function namesGiven(): string[] {
  const out: string[] = [];
  for (const o of Object.values(S.user)) {
    if (o.own.name) out.push(o.own.name);
    if (o.own.bell?.name) out.push(o.own.bell.name);
    for (const c of o.own.choices ?? []) out.push(typeof c === 'string' ? c : c.name);
  }
  for (const d of JSON.parse(localStorage.getItem('bellsilence.devices') ?? '[]') as { name?: string }[])
    if (d.name) out.push(d.name);
  return out;
}

export async function stateText(): Promise<string> {
  // what cannot be read is said in the state itself, and the rest is still copied
  const unread: Record<string, string> = {};
  const read = async <T>(what: string, f: () => T | Promise<T>, none: T): Promise<T> => {
    try {
      return await f();
    } catch (err) {
      unread[what] = reason(err);
      return none;
    }
  };
  const [sessions, files] = await Promise.all([
    read('sessions', everything, []),
    read('files', () => keptFiles(), new Map<string, Blob>()),
  ]);
  const { format, version, ...things } = await bundleOf(keptObjects(), sessions, new Map());
  const app = {
    ...build,
    copied: new Date().toISOString(),
    on: navigator.userAgent,
    from: location.protocol,
    language: navigator.language,
    zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    window: [innerWidth, innerHeight, devicePixelRatio],
    theme: theme(),
    // states and counts only: never another app's name, title or time (health.ts)
    health: healthSaid(),
    open: doc.root,
    settings: await read(
      'settings',
      () =>
        Object.fromEntries(
          // each copy of what could not be read is under a name of its own (store.ts)
          [...KEPT, ...Object.keys(localStorage).filter((k) => k.startsWith('bellsilence.objects.v2.damaged'))]
            .map((k) => [k, localStorage.getItem(k)])
            .filter(([, v]) => v !== null),
        ),
      {},
    ),
    devices: await read('devices', devices, []),
    files: [...files].map(([id, b]) => ({ id, type: b.type, bytes: b.size })),
    messages: messages.map(({ at, text, error, failure }) => ({
      at: new Date(at).toISOString(),
      text,
      error,
      practice: failure?.practice,
    })),
    unread,
  };
  return JSON.stringify({ format, version, app, ...things });
}
