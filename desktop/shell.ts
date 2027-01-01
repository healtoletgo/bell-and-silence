// The desktop app's half of the page's Shell (src/native.ts; DESIGN.md, "Devices"; the iPhone and
// iPad app's is ios/App/App/Devices.swift, its port, cap, waits, routes and CSP kept the same), in the main
// process: Node's http on one named port (8742; the next free one only if it is taken), serving
// /window and /sync and nothing else, each request handed to the page and its answer returned;
// Bonjour (`_bellsilence._tcp`, mdns.ts) to say this device is here and find the others; and a POST to
// another's /sync, which a page may not make. The page decides everything; this only carries.
import { execFileSync } from 'node:child_process';
import { createServer, type IncomingMessage, request } from 'node:http';
import { hostname, networkInterfaces } from 'node:os';
import { ipcMain, type WebContents } from 'electron';
import { mdns } from './mdns.ts';

/** The port a native listens on, so a browser's remembered addresses survive a restart. */
const PORT = 8742;
/** A body larger than this is refused before it is read whole. */
const CAP = 64 * 1024 * 1024;
/** How long a request waits for the page's answer, or another device's. */
const WAIT_MS = 30_000;
/** The window's own policy: its one inline script (inline, not hashed: the page hands it over, and only the official origin is written into it), a fetch to its own origin, nothing else. */
const CSP =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

/** How long another device has to take a connection: one asleep or gone is passed over quickly. */
const CONNECT_MS = 4000;

/** What the system calls this computer (its name in Sharing, on a Mac), read once. */
let named: string | null = null;
function computerName(): string {
  named ??= nameNow();
  return named;
}
function nameNow(): string {
  try {
    if (process.platform === 'darwin') return execFileSync('scutil', ['--get', 'ComputerName']).toString().trim();
  } catch {
    // quiet: the host's name stands in for it
  }
  return process.env['COMPUTERNAME'] ?? hostname().replace(/\.local$/, '');
}
/** This computer's IPv4 addresses on its networks. */
const ipv4s = (): string[] =>
  Object.values(networkInterfaces())
    .flat()
    .filter((a) => a && a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.'))
    .map((a) => a?.address ?? '');

/** A request's body, refused past the cap (by its length if it says it, else as it comes). */
function bodyOf(rq: IncomingMessage): Promise<Uint8Array> {
  return new Promise((res, rej) => {
    if (Number(rq.headers['content-length'] ?? 0) > CAP) return rej(new Error('too large'));
    const parts: Buffer[] = [];
    let size = 0;
    rq.on('data', (c: Buffer) => {
      size += c.length;
      if (size > CAP) {
        rq.destroy();
        rej(new Error('too large'));
      } else parts.push(c);
    });
    rq.on('end', () => res(new Uint8Array(Buffer.concat(parts))));
    rq.on('error', rej);
  });
}

/** A call of the page's: answered with its value, or with its failure and stack (native.ts raises it there). */
function handle<A extends unknown[]>(name: string, run: (...args: A) => unknown): void {
  ipcMain.handle(name, async (_e, ...args) => {
    try {
      return { value: await run(...(args as A)) };
    } catch (err) {
      const e = err instanceof Error ? err : new Error(String(err));
      return { failed: { message: e.message, stack: e.stack ?? '' } };
    }
  });
}

/** Hand the page's Shell its main-process half: `page` is the window whose page answers. Returns how to stop saying it is here. */
export function installShell(page: () => WebContents | null): () => void {
  let asked = 0;
  const waiting = new Map<number, (a: { body?: Uint8Array }) => void>();
  ipcMain.on('answer', (_e, a: { n: number; body?: Uint8Array }) => {
    waiting.get(a.n)?.(a);
    waiting.delete(a.n);
  });
  /** A request handed to the page, and its answer. */
  const ask = (path: '/window' | '/sync', body: Uint8Array): Promise<Uint8Array> =>
    new Promise((res, rej) => {
      const wc = page();
      if (!wc) return rej(new Error('no page'));
      const n = ++asked;
      waiting.set(n, (a) => (a.body ? res(a.body) : rej(new Error('refused'))));
      wc.send('request', { n, path, body });
      setTimeout(() => {
        if (waiting.delete(n)) rej(new Error('the page did not answer'));
      }, WAIT_MS);
    });

  const server = createServer((rq, rs) => {
    const path = rq.url?.split('?')[0];
    if (rq.method === 'GET' && path === '/window')
      ask('/window', new Uint8Array())
        .then((html) =>
          rs
            .writeHead(200, {
              'content-type': 'text/html; charset=utf-8',
              'content-security-policy': CSP,
              'cache-control': 'no-store',
              'x-content-type-options': 'nosniff',
            })
            .end(html),
        )
        // quiet: no page to give, or it did not answer; the one asking is told by the 404
        .catch(() => rs.writeHead(404).end());
    // only a body sent as bytes: any other web page's POST would need a preflight, which no CORS answers
    else if (rq.method === 'POST' && path === '/sync' && rq.headers['content-type'] === 'application/octet-stream')
      bodyOf(rq)
        .then((b) => ask('/sync', b))
        .then((out) => rs.writeHead(200, { 'content-type': 'application/octet-stream' }).end(out))
        // quiet: a body that does not open, or is too large, is refused with no word of why
        .catch(() => rs.writeHead(400).end());
    else rs.writeHead(404).end();
  });
  /** Listening on the named port, or the next free one. */
  let port = 0;
  const listening = new Promise<void>((res, rej) => {
    const at = (p: number): void => {
      const taken = (err: NodeJS.ErrnoException): void => {
        if (err.code === 'EADDRINUSE' && p < PORT + 20) at(p + 1);
        else rej(err);
      };
      server.once('error', taken);
      server.listen(p, '0.0.0.0', () => {
        server.off('error', taken);
        port = p;
        res();
      });
    };
    at(PORT);
  });
  handle('serve', () => listening);

  let bonjour = mdns();
  let said: string | null = null;
  handle('say', async (o: { id: string; v: number }) => {
    await listening;
    const now = `${o.id}:${o.v}:${port}`;
    if (said !== now) {
      bonjour.say(o.id, o.v, port);
      said = now;
    }
    return { name: computerName(), kind: 'computer', addresses: ipv4s().map((a) => `${a}:${port}`) };
  });
  /** The devices found, by id: their addresses (a page loaded again is told of each). */
  const found = new Map<string, string[]>();
  let finding = false;
  /** A device found (found again; gone: no address, absent until it says it is here again). */
  function heard(id: string, addresses: string[]): void {
    if (addresses.length) found.set(id, addresses);
    else found.delete(id);
    page()?.send('found', { id, addresses });
  }
  handle('find', () => {
    if (finding) {
      for (const [id, addresses] of found) page()?.send('found', { id, addresses });
      return;
    }
    finding = true;
    bonjour.find(heard);
  });
  handle('rest', () => {
    bonjour.stop();
    bonjour = mdns();
    said = null;
    finding = false;
    found.clear();
  });
  handle(
    'post',
    (address: string, body: Uint8Array) =>
      new Promise<Uint8Array>((res, rej) => {
        const m = /^(\d+\.\d+\.\d+\.\d+):(\d+)$/.exec(address);
        if (!m) return rej(new Error('not an address'));
        const rq = request(
          {
            host: m[1],
            port: Number(m[2]),
            path: '/sync',
            method: 'POST',
            headers: { 'content-type': 'application/octet-stream', 'content-length': body.length },
            timeout: WAIT_MS,
          },
          (rs) => {
            if (rs.statusCode !== 200) {
              rs.resume();
              return rej(new Error(`it answered ${rs.statusCode ?? 'nothing'}`));
            }
            bodyOf(rs).then(res, rej);
          },
        );
        rq.on('timeout', () => rq.destroy(new Error('it did not answer')));
        rq.on('error', rej);
        // asleep or gone: passed over after a few seconds, not the whole wait for an answer
        const connecting = setTimeout(() => rq.destroy(new Error('it is not there')), CONNECT_MS);
        rq.on('socket', (sock) => sock.once('connect', () => clearTimeout(connecting)));
        rq.on('close', () => clearTimeout(connecting));
        rq.end(body);
      }),
  );
  return () => bonjour.stop();
}
