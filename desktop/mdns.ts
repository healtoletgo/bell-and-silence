// Bonjour for the desktop app (`_bellsilence._tcp`, DESIGN.md "Devices"): saying this device is here
// (the instance name its id, the TXT record only {v}) and finding the others, each by its id and its
// IPv4 addresses. On a Mac, through the system's own responder (mDNSResponder, by `dns-sd`): a
// second responder in the app would answer for the computer's own name beside the system's, which
// the system takes for another computer of that name and renames this one ("aetherbox-2.local").
// Elsewhere, bonjour-service, its host named by the device's id (never the computer's name), so it
// answers for nothing the system answers for.
import { spawn } from 'node:child_process';
import { lookup } from 'node:dns/promises';
import { Bonjour } from 'bonjour-service';

const TYPE = '_bellsilence._tcp';
/** How long a device found has to be resolved to its addresses. */
const RESOLVE_MS = 5000;

export interface Mdns {
  /** say this device is here, at this port (again: said anew) */
  say(id: string, v: number, port: number): void;
  /** hear each device found (and found again), by its id and IPv4 addresses; gone, none (asked once: the shell tells a page loaded again) */
  find(heard: (id: string, addresses: string[]) => void): void;
  /** stop saying it and finding them */
  stop(): void;
}

const isIpv4 = (a: string): boolean => /^\d+\.\d+\.\d+\.\d+$/.test(a);

/**
 * `dns-sd` with these arguments, living only as long as the app: run under a shell that kills it
 * when its stdin closes, which it does when the app quits or dies (killed alone, a `dns-sd -R` would
 * go on saying a device is here, and the app launched again would be renamed "<id> (2)").
 */
function dnsSd(args: string[], out?: (text: string) => void): { stop: () => void; exited: Promise<void> } {
  const p = spawn('/bin/sh', ['-c', 'dns-sd "$@" & read _; kill $!', 'sh', ...args], {
    stdio: ['pipe', out ? 'pipe' : 'ignore', 'ignore'],
  });
  const exited = new Promise<void>((res) => {
    p.on('exit', () => res());
    // quiet: a dns-sd that cannot start says and finds nothing; the app goes on without it
    p.on('error', () => res());
  });
  p.stdin?.on('error', () => undefined);
  if (out) p.stdout?.on('data', (c: Buffer) => out(c.toString()));
  return { stop: () => p.stdin?.end(), exited };
}

/** Bonjour through the system's responder (`dns-sd`): a Mac. */
function systemMdns(): Mdns {
  let saying: ReturnType<typeof dnsSd> | null = null;
  let browsing: ReturnType<typeof dnsSd> | null = null;
  let refresh: NodeJS.Timeout | undefined;
  const resolving = new Set<() => void>();
  /** A device found, resolved: where it is (`dns-sd -L`: its host and port), then its host's IPv4 addresses. */
  const resolve = (name: string): Promise<string[]> =>
    new Promise((res) => {
      let text = '';
      /** answered (a host found, or none in time); and a host found, being looked up */
      let settled = false;
      let reached = false;
      const done = (addresses: string[]): void => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        l.stop();
        resolving.delete(l.stop);
        res(addresses);
      };
      const l = dnsSd(['-L', name, TYPE, 'local'], (c) => {
        if (settled || reached) return;
        text += c;
        const m = /can be reached at (\S+?)\.?:(\d+)/.exec(text);
        if (!m?.[1]) return;
        const port = m[2];
        reached = true;
        lookup(m[1], { all: true, family: 4 })
          .then((as) =>
            as
              .map((a) => a.address)
              .filter(isIpv4)
              .map((a) => `${a}:${port}`),
          )
          // quiet: a host that does not resolve is not there to be called
          .catch(() => [])
          .then(done);
      });
      resolving.add(l.stop);
      const timer = setTimeout(() => done([]), RESOLVE_MS);
      void l.exited.then(() => {
        if (!reached) done([]);
      });
    });
  return {
    say(id, v, port) {
      const before = saying;
      before?.stop();
      // said anew once the old saying is gone, so the two are never said at once (the new one renamed)
      const next = (before?.exited ?? Promise.resolve()).then(() =>
        dnsSd(['-R', id, TYPE, 'local', String(port), `v=${v}`]),
      );
      saying = { stop: () => void next.then((d) => d.stop()), exited: next.then((d) => d.exited) };
    },
    find(heard) {
      // each name is said once per network it is on: found when it is first on one, gone when it is on none
      const on = new Map<string, number>();
      const resolved = (name: string): void => {
        void resolve(name).then((addresses) => {
          if (addresses.length && (on.get(name) ?? 0) > 0) heard(name, addresses);
        });
      };
      let rest = '';
      browsing = dnsSd(['-B', TYPE, 'local'], (c) => {
        const lines = (rest + c).split('\n');
        rest = lines.pop() ?? '';
        for (const line of lines) {
          const m = /\s(Add|Rmv)\s+\d+\s+\d+\s+\S+\s+_bellsilence\._tcp\.\s+(\S.*)$/.exec(line);
          if (!m?.[2]) continue;
          const name = m[2].trim();
          const was = on.get(name) ?? 0;
          const n = Math.max(0, was + (m[1] === 'Add' ? 1 : -1));
          on.set(name, n);
          if (was === 0 && n > 0) resolved(name);
          else if (was > 0 && n === 0) heard(name, []);
        }
      });
      // resolved again each minute: a device come back on a new address is heard
      refresh = setInterval(() => {
        for (const [name, n] of on) if (n > 0) resolved(name);
      }, 60_000);
    },
    stop() {
      clearInterval(refresh);
      saying?.stop();
      browsing?.stop();
      for (const stop of resolving) stop();
    },
  };
}

/** Bonjour in the app (bonjour-service), its host named by the device's id: Windows and Linux. */
function appMdns(): Mdns {
  const bonjour = new Bonjour();
  let refresh: NodeJS.Timeout | undefined;
  return {
    say(id, v, port) {
      bonjour.unpublishAll();
      bonjour.publish({
        name: id,
        host: `${id}.local`,
        type: 'bellsilence',
        protocol: 'tcp',
        port,
        txt: { v: String(v) },
      });
    },
    find(heard) {
      const found = (s: { name: string; port: number; addresses?: string[] }): void =>
        heard(
          s.name,
          (s.addresses ?? []).filter(isIpv4).map((a) => `${a}:${s.port}`),
        );
      const b = bonjour.find({ type: 'bellsilence', protocol: 'tcp' });
      b.on('up', found);
      b.on('srv-update', found);
      b.on('txt-update', found);
      b.on('down', (s: { name: string }) => heard(s.name, []));
      // asked again each minute: a device come back on a new address is heard
      refresh = setInterval(() => b.update(), 60_000);
    },
    stop() {
      clearInterval(refresh);
      bonjour.unpublishAll();
      bonjour.destroy();
    },
  };
}

/** This platform's Bonjour: the system's on a Mac, the app's elsewhere. */
export const mdns = (): Mdns => (process.platform === 'darwin' ? systemMdns() : appMdns());
