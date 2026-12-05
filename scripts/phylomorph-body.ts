// Bakes docs/phylomorph/body.bin from the Human Form explorer: the default body at rest (skin and clothes, with their skin
// weights and parts), the rig, every labelled pose and every route between two of them, as the explorer itself plays them.
// It serves docs/human-form on a local port, opens the explorer in headless Chrome with scripts/phylomorph-body/bake.js after
// its own script, and packs what that sends. Run it when the explorer's body, poses or routes change:
//   node scripts/phylomorph-body.ts
// The file: a little-endian u32 header length, a JSON header (names, counts, labels, each block's offset), then the blocks.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const HF = join(ROOT, 'docs/human-form');
const CHROME = process.env['CHROME'] ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

interface Baked {
  fps: number;
  bones: string[];
  parents: number[];
  rest: number[][];
  tail: number[][];
  nbody: number;
  pos: number[];
  skin_i: number[];
  skin_w: number[];
  part: number[];
  parts: string[];
  tri: number[];
  cloth: { pos: number[]; skin_i: number[]; skin_w: number[]; part: number[]; N: number } | null;
  labels: Record<string, string>;
  poses: Record<string, number[]>;
  routes: Record<string, number[][]>;
}

// BAKE_CACHE names a file to keep the explorer's answer in (and to read it from, when it is there): packing again is then instant
const CACHE = process.env['BAKE_CACHE'];
const baked: Baked & { error?: string } =
  CACHE && existsSync(CACHE)
    ? (JSON.parse(readFileSync(CACHE, 'utf8')) as Baked)
    : await new Promise<Baked & { error?: string }>((resolve, reject) => {
        // the explorer's page ends with its script (no closing body tag): the bake runs after it
        const page = `${readFileSync(join(HF, 'explorer.html'), 'utf8')}\n<script>${readFileSync(join(ROOT, 'scripts/phylomorph-body/bake.js'), 'utf8')}</script>\n`;
        let chrome: ReturnType<typeof spawn> | null = null;
        const server = createServer((req, res) => {
          if (req.method === 'POST' && req.url === '/log') {
            const parts: Buffer[] = [];
            req.on('data', (c: Buffer) => parts.push(c));
            req.on('end', () => {
              res.end('ok');
              process.stdout.write(`  ${Buffer.concat(parts).toString('utf8')}\n`);
            });
            return;
          }
          if (req.method === 'POST') {
            const parts: Buffer[] = [];
            req.on('data', (c: Buffer) => parts.push(c));
            req.on('end', () => {
              res.end('ok');
              server.close();
              chrome?.kill();
              resolve(JSON.parse(Buffer.concat(parts).toString('utf8')) as Baked & { error?: string });
            });
            return;
          }
          const name = (req.url ?? '/').split('?')[0]?.slice(1) ?? '';
          if (name === 'bake.html') {
            res.setHeader('content-type', 'text/html');
            res.end(page);
            return;
          }
          if (!/^[\w.-]+$/.test(name)) {
            res.statusCode = 404;
            res.end();
            return;
          }
          try {
            res.end(readFileSync(join(HF, name)));
          } catch {
            res.statusCode = 404;
            res.end();
          }
        });
        server.listen(0, '127.0.0.1', () => {
          const addr = server.address();
          const port = typeof addr === 'object' && addr ? addr.port : 0;
          const profile = mkdtempSync(join(tmpdir(), 'bake-'));
          chrome = spawn(CHROME, [
            '--headless=new',
            '--mute-audio',
            '--use-angle=metal',
            `--user-data-dir=${profile}`,
            '--window-size=800,600',
            '--remote-debugging-port=0',
            `http://127.0.0.1:${port}/bake.html`,
          ]);
          chrome.on('error', reject);
        });
        setTimeout(
          () => {
            chrome?.kill();
            server.close();
            reject(new Error('the bake took too long'));
          },
          Number(process.env['BAKE_MS'] ?? 600_000),
        );
      });

if (baked.error) throw new Error(`the explorer said: ${baked.error}`);
if (CACHE && !existsSync(CACHE)) writeFileSync(CACHE, JSON.stringify(baked));
// ---- pack: positions as f32, weights and parts as u8, bone indices u8, triangles u16; poses and frames as f32 (place) and
// i16 quaternions (×32767)
const blocks: { name: string; type: string; data: ArrayBufferView }[] = [];
const block = (name: string, type: string, data: ArrayBufferView): void => {
  blocks.push({ name, type, data });
};
block('pos', 'f32', Float32Array.from(baked.pos));
block('skin_i', 'u8', Uint8Array.from(baked.skin_i));
block('skin_w', 'u8', Uint8Array.from(baked.skin_w));
// the body's regions, which only touch one another (docs/ink/human-form.html): the trunk with the neck and head, and each
// upper limb with its hand and each lower limb with its foot (anatomy's words). Each point's region is decided here, once,
// from the explorer's part of the body it lies on (a point's part is 1 + its index in parts).
const REGIONS = ['trunk', 'lower limb.L', 'lower limb.R', 'upper limb.L', 'upper limb.R'];
const regionOf = (part: number): number => {
  const name = baked.parts[part - 1] ?? 'torso';
  const side = name.endsWith('.L') ? 'L' : name.endsWith('.R') ? 'R' : '';
  if (!side) return 0;
  return REGIONS.indexOf(`${/^(thigh|shin|foot)/.test(name) ? 'lower' : 'upper'} limb.${side}`);
};
block('region', 'u8', Uint8Array.from(baked.part, regionOf));
block('tri', 'u16', Uint16Array.from(baked.tri));
block('rest', 'f32', Float32Array.from(baked.rest.flat()));
block('tail', 'f32', Float32Array.from(baked.tail.flat()));
if (baked.cloth) {
  block('cloth_pos', 'f32', Float32Array.from(baked.cloth.pos));
  block('cloth_i', 'u8', Uint8Array.from(baked.cloth.skin_i));
  block('cloth_w', 'u8', Uint8Array.from(baked.cloth.skin_w));
  block('cloth_region', 'u8', Uint8Array.from(baked.cloth.part, regionOf));
}
const NB = baked.bones.length;
// a bone that turns the same in every pose and every frame (the face's, most fingers' and toes') is kept once, in 'still'; a
// frame keeps only the bones that move ('moving' lists them)
const all = [...Object.values(baked.poses), ...Object.values(baked.routes).flat()];
const first = all[0] ?? [];
const moving: number[] = [];
for (let i = 0; i < NB; i++) {
  const o = 3 + i * 4;
  if (all.some((f) => [0, 1, 2, 3].some((k) => Math.abs((f[o + k] ?? 0) - (first[o + k] ?? 0)) > 2e-4))) moving.push(i);
}
const q16 = (x: number): number => Math.round(x * 32767);
block('still', 'i16', Int16Array.from(first.slice(3, 3 + NB * 4), q16));
/** a run of poses: places as f32 (3 each), the moving bones' turns as i16 (4 each) */
const posesBlock = (name: string, list: number[][]): void => {
  const P = new Float32Array(list.length * 3);
  const Q = new Int16Array(list.length * moving.length * 4);
  list.forEach((f, n) => {
    P.set(f.slice(0, 3), n * 3);
    moving.forEach((i, m) => {
      for (let k = 0; k < 4; k++) Q[(n * moving.length + m) * 4 + k] = q16(f[3 + i * 4 + k] ?? 0);
    });
  });
  block(`${name}:p`, 'f32', P);
  block(`${name}:q`, 'i16', Q);
};
const keys = Object.keys(baked.poses);
posesBlock(
  'poses',
  keys.map((k) => baked.poses[k] ?? []),
);
const routes: Record<string, number> = {};
for (const [k, frames] of Object.entries(baked.routes)) {
  posesBlock(`route:${k}`, frames);
  routes[k] = frames.length;
}
let off = 0;
const table = blocks.map((b) => {
  const pad = (4 - (off % 4)) % 4;
  off += pad;
  const e = { name: b.name, type: b.type, off, n: b.data.byteLength };
  off += b.data.byteLength;
  return e;
});
const header = Buffer.from(
  JSON.stringify({
    fps: baked.fps,
    bones: baked.bones,
    parents: baked.parents,
    regions: REGIONS,
    nbody: baked.nbody,
    ncloth: baked.cloth?.N ?? 0,
    labels: baked.labels,
    poses: keys,
    routes,
    moving,
    blocks: table,
  }),
);
const hl = header.length + ((4 - ((4 + header.length) % 4)) % 4);
const out = Buffer.alloc(4 + hl + off, 0);
out.writeUInt32LE(hl, 0);
header.copy(out, 4);
blocks.forEach((b, i) => {
  const t = table[i];
  if (t) Buffer.from(b.data.buffer, b.data.byteOffset, b.data.byteLength).copy(out, 4 + hl + t.off);
});
writeFileSync(join(ROOT, 'docs/phylomorph/body.bin'), out);
const frames = Object.values(routes).reduce((a, b) => a + b, 0);
process.stdout.write(
  `docs/phylomorph/body.bin ${(out.length / 1024).toFixed(0)} KB: ${baked.nbody} skin points, ${baked.cloth?.N ?? 0} cloth points, ${NB} bones (${moving.length} move), ${keys.length} poses (${keys.join(', ')}), ${Object.keys(routes).length} routes, ${frames} frames\n`,
);
process.exit(0);
