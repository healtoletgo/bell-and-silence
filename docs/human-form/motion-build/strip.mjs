// A frame strip of one run, to watch it: n poses at even times, drawn by the page with the camera held, side by side in one PNG.
//   node strip.mjs out.png route:<from>:<to>:<flexibility> | flex:<pose>:<from flexibility>:<to flexibility>  [n=8] [yaw=60]
// (headless Chrome, muted; one run at a time. Needs python3 with Pillow to join the frames.)
import { writeFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { open } from './audit.mjs';
const [out, spec, n = '8', yaw = '60'] = process.argv.slice(2);
const [kind, a, b, c] = spec.split(':');
const job = kind === 'route' ? { kind, from: a, to: b, flex: c } : { kind: 'flex', pose: a, from: b, to: c };
const B = await open(1, { W: 560, H: 620 }, 'handles=0&theme=day&style=ink&ov=');
const t = B.tabs[0], N = +n;
const info = await t.ev(`(() => { const r = SAMPLE(${JSON.stringify(job)}, ${N}); state.handles = false; view.yaw = ${+yaw} * DEG; view.pitch = 6 * DEG; view.zoom = 1;
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const P of SAMPLED) { pose = P; fk(); updateDQ(); skinProxy(); const T = fitTarget(); x0 = Math.min(x0, T.cx); x1 = Math.max(x1, T.cx); z0 = Math.min(z0, T.cz); z1 = Math.max(z1, T.cz); }
  const T = fitTarget(); view.lockFit = true; view.s = T.s0 * 0.95; view.cx = (x0 + x1) / 2; view.cz = (z0 + z1) / 2; view.cy = 0.88; view.ox = view.W / 2; view.oy = view.H / 2;
  const r2 = document.getElementById('stage').getBoundingClientRect(); return Object.assign(r, { x: r2.left, y: r2.top + scrollY, w: r2.width, h: r2.height }); })()`);
const dir = mkdtempSync(join(tmpdir(), 'strip-')), files = [];
for (let k = 0; k < N; k++) {
  await t.ev(`(() => { pose = SAMPLED[${k}]; fk(); updateDQ(); skinProxy(); projectProxy(); view.ox = view.W / 2; view.oy = view.H / 2; render(); return 1; })()`);
  const shot = await t.send('Page.captureScreenshot', { format: 'png', clip: { x: info.x, y: info.y, width: info.w, height: Math.min(info.h, 700), scale: 1 } });
  const f = join(dir, `f${k}.png`); writeFileSync(f, Buffer.from(shot.data, 'base64')); files.push(f);
}
B.close();
const label = kind === 'route' ? `${a} → ${b} (${c})` : `${a}: ${b} → ${c}`;
execFileSync('python3', ['-I', '-c', `
import sys
from PIL import Image, ImageDraw
fs = sys.argv[3:]; ims = [Image.open(f).convert('RGB') for f in fs]
w, h = ims[0].size; cw = int(w * 0.62); x0 = (w - cw) // 2
S = Image.new('RGB', (cw * len(ims), h + 26), 'white'); d = ImageDraw.Draw(S)
for k, im in enumerate(ims): S.paste(im.crop((x0, 0, x0 + cw, h)), (k * cw, 26)); d.text((k * cw + 6, 6), f"{k / (len(ims) - 1) * float(sys.argv[2]):.1f} s", fill=(60, 60, 60))
d.text((S.size[0] - 8 * len(sys.argv[1]) - 10, 6), sys.argv[1], fill=(20, 20, 20))
S.save(fs[0].rsplit('/', 1)[0] + '/strip.png')
`, label, String(info.time), ...files]);
execFileSync('cp', [join(dir, 'strip.png'), out]);
console.log(`${label}: ${info.time.toFixed(1)} s, ${N} frames -> ${out}`);
