// Times the Phylomorph scene's frames in headless Chrome: serves docs/phylomorph, opens the scene with ?bench=WxHxDPR and an
// address (a chapter, a pose, a divide), and prints what the ink core's bench posts back. Development only:
//   node scripts/phylomorph-bench.ts 390x390x3 "chapter=1" "chapter=3" "night&drops=1&scope=all"
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DOCS = join(ROOT, 'docs/phylomorph');
const CHROME = process.env['CHROME'] ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const [size = '390x390x3', ...addresses] = process.argv.slice(2);

interface Timing {
  cpu: number;
  finished: number;
  drops: number;
  fields: number;
  lights: number;
}
const run = (address: string): Promise<{ frame: Timing } | null> =>
  new Promise((resolve) => {
    let chrome: ReturnType<typeof spawn> | null = null;
    const done = (r: { frame: Timing } | null): void => {
      chrome?.kill();
      server.close();
      resolve(r);
    };
    const server = createServer((req, res) => {
      if (req.method === 'POST' && req.url === '/bench') {
        const parts: Buffer[] = [];
        req.on('data', (c: Buffer) => parts.push(c));
        req.on('end', () => {
          res.end('ok');
          done(JSON.parse(Buffer.concat(parts).toString('utf8')) as { frame: Timing });
        });
        return;
      }
      const name = (req.url ?? '/').split('?')[0]?.slice(1) || 'scene.html';
      if (!/^[\w.-]+$/.test(name)) {
        res.statusCode = 404;
        res.end();
        return;
      }
      try {
        if (name.endsWith('.html')) res.setHeader('content-type', 'text/html');
        res.end(readFileSync(join(DOCS, name)));
      } catch {
        res.statusCode = 404;
        res.end();
      }
    });
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      chrome = spawn(CHROME, [
        '--headless=new',
        '--mute-audio',
        '--use-angle=metal',
        `--user-data-dir=${mkdtempSync(join(tmpdir(), 'bench-'))}`,
        '--window-size=900,900',
        `http://127.0.0.1:${port}/scene.html?bench=${size}&${address}`,
      ]);
    });
    setTimeout(() => done(null), 60_000);
  });

for (const a of addresses.length ? addresses : ['chapter=1']) {
  const r = await run(a);
  const f = r?.frame;
  process.stdout.write(
    f
      ? `${a.padEnd(36)} cpu ${f.cpu.toFixed(1)} ms  finished ${f.finished.toFixed(1)} ms  ${f.drops} drops  ${f.fields} fields  ${f.lights} lights\n`
      : `${a.padEnd(36)} no answer\n`,
  );
}
process.exit(0);
