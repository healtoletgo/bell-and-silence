// Light has no edge, on every path the core draws by (ink and light, Medium 5; docs/ink/core.html, section 6). One muted
// headless Chrome draws a fixed scene (one drop, one light, Day and Night) through the WebGL2 renderer at 1× and 2× and
// through the Canvas fallback, and reads back what the canvas holds. Two rules, on each path, and a third on WebGL2:
//   1. Every pixel is a valid premultiplied colour (no channel above its alpha). A compositor may clamp, add or drop an
//      invalid one, so a canvas that holds one looks different in each browser: that is how a soft glow became a hard
//      disc in one Chrome and not in another.
//   2. Composited over the page's ground (as a compositor that clamps would), the light seen along rays from it, and
//      around the drop past its edge, changes by no more than a small step from one pixel to the next.
//   3. Only a material with opacity below 1 shows what is behind it: every other style hides it fully mid-drop.
//   4. A glow's light along a thin stroke is the same all along it, so its taps leave no streaks.
//   5. A small scene reads only its own part of the shared ink buffer: ink crossing its left and right edges, drawn after a
//      larger scene, is drawn the same at both (the left is the texture's own edge, the right is where other ink lies).
//   6. A strip (the mesh path) has no seam: light along a lit, tapering, curving stroke, near its middle and near its edge,
//      changes by no more than a small step from one pixel to the next, Day and Night.
//   7. One context draws many views (docs/ink/core.html, section 10, stage 3): a page of 24 scenes all draw, all draw
//      again after their one context is lost, and all draw at their new size after a resize.
//   8. A scene resolves handles independently and releases its listeners and attachments when destroyed.
// Without Chrome it says so and passes, so a machine without it can still run the other checks. With INK_LIGHT_OUT set to
// a folder, it also writes what each path shows there, as .ppm images.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { inkBundle } from './ink-pages.ts';

const CHROME = [
  process.env['CHROME'],
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].find((p) => p && existsSync(p));
/** the largest change between neighbouring pixels allowed in light, out of 255 */
const STEP = 6;
/** how much a glow's light may change along a line beside a thin stroke, out of 255 (premultiplied, before compositing) */
const GLOW_SPREAD = 8;
/** how much a small scene's left and right edges may differ, out of 255 (its pixels and texels do not line up the same) */
const EDGE_SLACK = 12;
/** a channel may exceed its alpha by this much (rounding) */
const SLACK = 2;

// the scene, and a reader that returns its pixels premultiplied, whichever path drew them
const page = (core: string, noGl: boolean): string => `<!doctype html><meta charset="utf-8">
<style>html,body{margin:0;background:#000}canvas{display:block;width:400px;height:300px}</style>
<canvas id="c"></canvas>
<script>${noGl ? "{const g=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(k,...a){return k==='webgl2'?null:g.call(this,k,...a)};}" : ''}</script>
<script>${core}</script>
<script>
const cv = document.getElementById('c');
const s = Ink.scene(cv, { clock: () => 0, number: 1 });
const ink = s.add({ at: { box: [0.7, 0.5] }, depth: 1, drops: [Ink.drop(0, 0, 900)] });
s.add({ at: { box: [0.3, 0.5] }, depth: 3, light: { radius: 220, strength: 0.8 } });
s.add({ whole: ink, at: { box: [0.5, 0.5] }, depth: 1.5, light: { radius: 120, strength: 0.7 } });
window.read = (night) => {
  s.set({ night, palette: Ink.palettes.gilded });
  // as the renderer drew it, premultiplied, whichever path drew it
  const { kind, width: W, height: H, data: px } = Ink.pixels(s, 0);
  const g = Ink.coloursOf(Ink.palettes.gilded, night).ground;
  return { kind, W, H, ground: g, px: Array.from(px) };
};
window.lifecycle = () => {
  const view = document.createElement('canvas');
  view.style.cssText = 'width:200px;height:120px';
  const button = document.createElement('button');
  button.textContent = 'Ink';
  button.setAttribute('tabindex', '2');
  document.body.append(view, button);
  const scene = Ink.scene(view, { live: false });
  const spec = { at: { box: [0.3, 0.4] }, drops: [Ink.drop(0, 0, 100)] };
  const a = scene.add(spec);
  const b = scene.add(spec);
  const c = scene.add({ whole: b, at: { box: [1, 0.5] }, drops: [Ink.drop(0, 0, 64)] });
  scene.sit(button, c, { box: [0.5, 0.5] });
  scene.remove(a);
  const at = { box: [0.5, 0.5] };
  Ink.drawAt(scene, 0);
  if (Math.abs(scene.where(c, at).x - 70) > 1) return 'lost the remaining parent';
  scene.zoom(b, 1);
  Ink.drawAt(scene, 0);
  const first = scene.where(c, at);
  Ink.drawAt(scene, 0);
  const second = scene.where(c, at);
  if (first.x !== second.x || first.size !== second.size) return 'zoom changed with the same inputs';
  scene.destroy();
  scene.destroy();
  const rebuilt = Ink.scene(view, { live: false });
  rebuilt.destroy();
  view.remove();
  button.remove();
  if (scene.where(c, at) !== null) return 'retained handle';
  if (button.tabIndex !== 2 || button.style.length) return button.outerHTML;
  return 'ok';
};
// a glow's light along a thin glowing stroke: the same all along it (no streaks), read on lines beside it
window.glowRing = (night) => {
  const c3 = document.createElement('canvas');
  c3.style.cssText = "width:120px;height:120px";
  document.body.appendChild(c3);
  const q = Ink.scene(c3, { clock: () => 0, number: 3 });
  // a thin stroke, as a stem is: thinner than the glow's taps are apart
  q.add({ at: { box: [0.5, 0.5] }, depth: 1, material: { colour: [63, 122, 52], glow: 1 }, drops: Ink.stroke([[-40, 0], [40, 0]], () => 0.8) });
  q.set({ night, palette: Ink.palettes.gilded });
  const r = Ink.pixels(q, 0);
  if (r.kind !== 'webgl2') return null;
  const W = r.width, k = W / 120, rings = [];
  // lines along the stroke, a little way off it, over its middle: the stroke is the same all along, so must its light be
  for (const off of [-12, -7, 7, 12]) {
    const ring = [];
    for (let x = 35; x <= 85; x += 0.5) {
      const i = (Math.round((60 - off) * k) * W + Math.round(x * k)) * 4;
      ring.push(0.3 * r.data[i] + 0.59 * r.data[i + 1] + 0.11 * r.data[i + 2]);
    }
    rings.push(ring);
  }
  c3.remove();
  return rings;
};
// ink crossing both side edges of a small scene, drawn after the larger one: the two edges must mirror each other
window.edges = () => {
  read(false);
  const c4 = document.createElement('canvas');
  c4.style.cssText = 'width:120px;height:80px';
  document.body.appendChild(c4);
  const q = Ink.scene(c4, { clock: () => 0, number: 4 });
  for (const u of [0, 1]) q.add({ at: { box: [u, 0.5] }, depth: 1, drops: [Ink.drop(0, 0, 400)] });
  q.set({ night: false, palette: Ink.palettes.gilded });
  const r = Ink.pixels(q, 0);
  if (r.kind !== 'webgl2') return null;
  let worst = 0;
  for (let y = 0; y < r.height; y++) for (let x = 0; x < 30; x++) for (let k = 0; k < 4; k++) {
    const a = r.data[(y * r.width + x) * 4 + k], b = r.data[(y * r.width + r.width - 1 - x) * 4 + k];
    worst = Math.max(worst, Math.abs(a - b));
  }
  c4.remove();
  return worst;
};
// light along a strip: a tapering, gently curving stroke, lit from in front and behind, read along its line and beside it
window.strip = (night) => {
  const c5 = document.createElement('canvas');
  c5.style.cssText = 'width:360px;height:120px';
  document.body.appendChild(c5);
  const q = Ink.scene(c5, { clock: () => 0, number: 5 });
  const y = (x) => 60 + 12 * Math.sin((x - 20) / 320 * Math.PI);
  const path = []; for (let x = 20; x <= 340; x += 8) path.push([x, y(x)]);
  q.add({ at: { box: [0, 0] }, depth: 1, material: { colour: [63, 122, 52], translucency: 0.6 }, drops: Ink.stroke(path, (t) => 2.2 - 1.2 * t) });
  q.add({ at: { box: [0.3, 0.1] }, depth: 3, light: { radius: 300, strength: 0.7 } });
  q.add({ at: { box: [0.7, 0.6] }, depth: 0.3, light: { radius: 200, strength: 0.8 } });
  q.set({ night, palette: Ink.palettes.gilded });
  const r = Ink.pixels(q, 0);
  c5.remove();
  if (r.kind !== 'webgl2') return null;
  const k = r.width / 360;
  // bilinear luminance, premultiplied, at a CSS px point
  const L = (x, yy) => { const X = x * k - 0.5, Y = yy * k - 0.5, i = Math.floor(X), j = Math.floor(Y), fx = X - i, fy = Y - j;
    const p = (a, b) => { const o = (b * r.width + a) * 4; return 0.3 * r.data[o] + 0.59 * r.data[o + 1] + 0.11 * r.data[o + 2]; };
    return (p(i, j) * (1 - fx) + p(i + 1, j) * fx) * (1 - fy) + (p(i, j + 1) * (1 - fx) + p(i + 1, j + 1) * fx) * fy; };
  let worst = 0;
  for (const off of [0, 3]) { let prev = NaN;
    for (let x = 40; x <= 320; x += 0.5) { const v = L(x, y(x) + off); if (!Number.isNaN(prev)) worst = Math.max(worst, Math.abs(v - prev)); prev = v; } }
  return worst;
};
// only a material with opacity below 1 shows what is behind it: each style's alpha at the middle of a drop
window.opaque = () => {
  const c2 = document.createElement('canvas');
  c2.style.cssText = 'width:400px;height:80px';
  document.body.appendChild(c2);
  const q = Ink.scene(c2, { clock: () => 0, number: 2 });
  const names = Object.keys(Ink.styles);
  names.forEach((k, i) => q.add({ at: { box: [(i + 0.5) / names.length, 0.5] }, depth: 1, material: { colour: [63, 122, 52], ...Ink.styles[k] }, drops: [Ink.drop(0, 0, 400)] }));
  q.set({ night: true, palette: Ink.palettes.gilded });
  const r = Ink.pixels(q, 0);
  if (r.kind !== 'webgl2') return null;
  const o = {};
  names.forEach((k, i) => { const j = (Math.round(r.height / 2) * r.width + Math.round(((i + 0.5) / names.length) * r.width)) * 4; o[k] = [r.data[j + 3], (Ink.styles[k].opacity ?? 1) >= 1]; });
  return o;
};
</script>`;

// 24 scenes on one page, more than a browser keeps contexts for; each reports whether its canvas shows ink
const views = (core: string): string => `<!doctype html><meta charset="utf-8">
<style>html,body{margin:0;background:#f1ead8}#g{display:grid;grid-template-columns:repeat(6,1fr);gap:4px;width:960px}canvas{display:block;width:100%;aspect-ratio:3/2}</style>
<div id="g"></div>
<script>${core}</script>
<script>
const g = document.getElementById('g'), STY = Object.keys(Ink.styles), scenes = [];
for (let i = 0; i < 24; i++) {
  const cv = document.createElement('canvas'); g.appendChild(cv);
  const s = Ink.scene(cv, { clock: () => 0, number: 100 + i });
  s.set({ palette: Ink.palettes.gilded, night: i % 2 === 1 });
  const U = (f) => Math.min(f.w, f.h) * 0.3;
  s.add({ at: { box: [0.3, 0.2] }, depth: 3, light: (f) => ({ radius: U(f) * 4, strength: 0.7 }) });
  s.add({ at: { box: [0.5, 0.55] }, depth: 1, material: { ...(i % 3 ? { colour: Ink.hex(['#3f7a34', '#c08a1e', '#5b7fa6'][i % 3]) } : {}), ...Ink.styles[STY[i % STY.length]] },
    drops: (f) => [Ink.drop(-0.6 * U(f), 0, (0.5 * U(f)) ** 2), ...Ink.stroke([[-0.6 * U(f), 0], [0.2 * U(f), -0.5 * U(f)], [0.9 * U(f), 0.2 * U(f)]], (t) => U(f) * (0.05 + 0.08 * Math.sin(Math.PI * t)))] });
  scenes.push(s);
}
// how many canvases show ink at their own size (CSS size × DPR)
window.drawn = () => scenes.filter((s) => {
  const c = s.canvas, W = Math.round(c.clientWidth * devicePixelRatio), H = Math.round(c.clientHeight * devicePixelRatio);
  if (c.width !== W || c.height !== H) return false;
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  for (let i = 3; i < d.length; i += 16) if (d[i] > 0) return true;
  return false;
}).length;
window.loseAndClear = () => { const ok = Ink.loseContext(); for (const s of scenes) s.canvas.getContext('2d').clearRect(0, 0, 1e5, 1e5); return ok && drawn() === 0; };
window.kind = () => Ink.bench([scenes[0]], { page: true, frames: 1 }).frame.kind;
</script>`;

interface Read {
  kind: string;
  W: number;
  H: number;
  ground: [number, number, number];
  px: number[];
}
/** What a frame shows (RGB 0..255), composited over the ground the way a compositor that clamps does. */
function composite(r: Read): Uint8Array {
  const out = new Uint8Array(r.W * r.H * 3);
  for (let i = 0; i < r.W * r.H; i++) {
    const a = (r.px[i * 4 + 3] ?? 0) / 255;
    r.ground.forEach((g, k) => {
      out[i * 3 + k] = Math.min(r.px[i * 4 + k] ?? 0, a * 255) + g * (1 - a);
    });
  }
  return out;
}
/** Its luminance at each pixel. */
function shown(r: Read): Float32Array {
  const c = composite(r);
  const L = new Float32Array(r.W * r.H);
  for (let i = 0; i < L.length; i++)
    L[i] = 0.3 * (c[i * 3] ?? 0) + 0.59 * (c[i * 3 + 1] ?? 0) + 0.11 * (c[i * 3 + 2] ?? 0);
  return L;
}
function judge(r: Read, dpr: number): string[] {
  const bad: string[] = [];
  let worst = 0;
  let where = -1;
  for (let i = 0; i < r.W * r.H; i++) {
    const a = r.px[i * 4 + 3] ?? 0;
    const over = Math.max(r.px[i * 4] ?? 0, r.px[i * 4 + 1] ?? 0, r.px[i * 4 + 2] ?? 0) - a;
    if (over > worst) {
      worst = over;
      where = i;
    }
  }
  if (worst > SLACK)
    bad.push(`a colour above its alpha by ${worst} at (${where % r.W}, ${Math.floor(where / r.W)}): not premultiplied`);
  const L = shown(r);
  const at = (x: number, y: number): number => L[Math.round(y) * r.W + Math.round(x)] ?? 0;
  // rays out from the light (away from the drop), and out from the drop past its edge (radius 30 px), in CSS px
  const rays: [number, number, number, number][] = [];
  for (const deg of [90, 135, 180, 225, 270]) rays.push([120, 150, deg, 10]);
  for (let deg = 0; deg < 360; deg += 30) rays.push([280, 150, deg, 36]);
  for (const [cx, cy, deg, from] of rays) {
    const dx = Math.cos((deg * Math.PI) / 180);
    const dy = Math.sin((deg * Math.PI) / 180);
    let prev = Number.NaN;
    for (let d = from * dpr; ; d++) {
      const x = cx * dpr + dx * d;
      const y = cy * dpr + dy * d;
      if (x < 0 || y < 0 || x > r.W - 1 || y > r.H - 1) break;
      const v = at(x, y);
      if (Math.abs(v - prev) > STEP * Math.max(1, 1 / dpr)) {
        bad.push(
          `a step of ${Math.abs(v - prev).toFixed(1)} in light at (${(x / dpr).toFixed(0)}, ${(y / dpr).toFixed(0)}) px`,
        );
        break;
      }
      prev = v;
    }
  }
  return bad;
}

async function main(): Promise<number> {
  if (!CHROME) {
    process.stdout.write('ink light: skipped (no Chrome; set CHROME to its path)\n');
    return 0;
  }
  const core = await inkBundle();
  const dir = mkdtempSync(join(tmpdir(), 'ink-light-'));
  writeFileSync(join(dir, 'gl.html'), page(core, false));
  writeFileSync(join(dir, 'canvas.html'), page(core, true));
  writeFileSync(join(dir, 'views.html'), views(core));
  const port = 9800 + Math.floor(Math.random() * 150);
  const chrome = spawn(
    CHROME,
    [
      '--headless=new',
      '--mute-audio',
      '--enable-unsafe-swiftshader',
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${join(dir, 'profile')}`,
      'about:blank',
    ],
    { stdio: 'ignore' },
  );
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  try {
    let url = '';
    for (let i = 0; i < 100 && !url; i++) {
      try {
        const tabs = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()) as {
          type: string;
          webSocketDebuggerUrl: string;
        }[];
        url = tabs.find((t) => t.type === 'page')?.webSocketDebuggerUrl ?? '';
      } catch {}
      if (!url) await sleep(100);
    }
    const ws = new WebSocket(url);
    await new Promise((r) => ws.addEventListener('open', r));
    let id = 0;
    const pend = new Map<
      number,
      (v: { result?: { result?: { value?: unknown }; exceptionDetails?: unknown } }) => void
    >();
    ws.addEventListener('message', (m) => {
      const d = JSON.parse(String(m.data));
      if (d.id) pend.get(d.id)?.(d);
    });
    const send = (method: string, params = {}) =>
      new Promise<{ result?: { result?: { value?: unknown }; exceptionDetails?: unknown } }>((r) => {
        const i = ++id;
        pend.set(i, r);
        ws.send(JSON.stringify({ id: i, method, params }));
      });
    await send('Page.enable');
    const failed: string[] = [];
    for (const [file, dpr] of [
      ['gl.html', 1],
      ['gl.html', 2],
      ['canvas.html', 1],
    ] as const) {
      await send('Emulation.setDeviceMetricsOverride', {
        width: 400,
        height: 300,
        deviceScaleFactor: dpr,
        mobile: false,
      });
      await send('Page.navigate', { url: pathToFileURL(join(dir, file)).href });
      await sleep(400);
      for (const night of [false, true]) {
        const res = await send('Runtime.evaluate', { expression: `read(${night})`, returnByValue: true });
        const r = res.result?.result?.value as Read | undefined;
        const name = `${file === 'gl.html' ? 'WebGL2' : 'Canvas'} ${dpr}x ${night ? 'Night' : 'Day'}`;
        if (!r) {
          failed.push(name);
          process.stdout.write(`FAIL ${name}: no pixels (${JSON.stringify(res.result?.exceptionDetails)})\n`);
          continue;
        }
        const outDir = process.env['INK_LIGHT_OUT'];
        if (outDir)
          writeFileSync(
            join(outDir, `${name.replaceAll(' ', '-')}.ppm`),
            Buffer.concat([Buffer.from(`P6 ${r.W} ${r.H} 255\n`), composite(r)]),
          );
        const bad = judge(r, dpr);
        const expected = file === 'gl.html' ? 'webgl2' : 'canvas';
        if (r.kind !== expected) bad.push(`expected ${expected}, got ${r.kind}`);
        if (bad.length) failed.push(name);
        process.stdout.write(
          `${bad.length ? 'FAIL' : 'ok  '} ${name} (drawn by ${r.kind})${bad.length ? `: ${bad.slice(0, 3).join('; ')}` : ''}\n`,
        );
      }
    }
    // a glow's light is the same all along a thin stroke, by Day and by Night: no streaks from its taps
    await send('Page.navigate', { url: pathToFileURL(join(dir, 'gl.html')).href });
    await sleep(400);
    const lifecycle = (await send('Runtime.evaluate', { expression: 'lifecycle()', returnByValue: true })).result
      ?.result?.value;
    if (lifecycle !== 'ok') failed.push('scene lifecycle');
    process.stdout.write(`${lifecycle === 'ok' ? 'ok  ' : 'FAIL'} scene lifecycle (${String(lifecycle)})\n`);
    for (const night of [false, true]) {
      const rings = (await send('Runtime.evaluate', { expression: `glowRing(${night})`, returnByValue: true })).result
        ?.result?.value as number[][] | null | undefined;
      if (!rings) continue;
      const spread = Math.max(...rings.map((r) => Math.max(...r) - Math.min(...r)));
      const ok = spread <= GLOW_SPREAD;
      if (!ok) failed.push('glow');
      process.stdout.write(
        `${ok ? 'ok  ' : 'FAIL'} a glow is smooth along a thin stroke, ${night ? 'Night' : 'Day'} (largest change along a line ${spread.toFixed(1)} of ${GLOW_SPREAD})\n`,
      );
    }
    // a strip has no seam
    for (const night of [false, true]) {
      const w = (await send('Runtime.evaluate', { expression: `strip(${night})`, returnByValue: true })).result?.result
        ?.value as number | null | undefined;
      if (typeof w !== 'number') continue;
      const ok = w <= STEP;
      if (!ok) failed.push('strip');
      process.stdout.write(
        `${ok ? 'ok  ' : 'FAIL'} a strip has no seam, ${night ? 'Night' : 'Day'} (largest step along it ${w.toFixed(1)} of ${STEP})\n`,
      );
    }
    // a small scene's edges, drawn after a larger scene, mirror each other
    const edge = (await send('Runtime.evaluate', { expression: 'edges()', returnByValue: true })).result?.result
      ?.value as number | null | undefined;
    if (typeof edge === 'number') {
      const ok = edge <= EDGE_SLACK;
      if (!ok) failed.push('edges');
      process.stdout.write(
        `${ok ? 'ok  ' : 'FAIL'} a small scene reads only its own part of the ink buffer (its edges differ by ${edge} of ${EDGE_SLACK})\n`,
      );
    }
    // the opacity invariant (docs/ink/core.html, section 13), on the WebGL2 path
    await send('Page.navigate', { url: pathToFileURL(join(dir, 'gl.html')).href });
    await sleep(400);
    const op = (await send('Runtime.evaluate', { expression: 'opaque()', returnByValue: true })).result?.result
      ?.value as Record<string, [number, boolean]> | null | undefined;
    if (op) {
      // each style's alpha mid-drop, and whether its opacity is 1, from Ink.styles itself
      const wrong = Object.entries(op).filter(([, v]) => v[0] >= 254 !== v[1]);
      if (wrong.length) failed.push('opacity');
      process.stdout.write(
        `${wrong.length ? 'FAIL' : 'ok  '} only opacity below 1 shows what is behind${wrong.length ? `: ${wrong.map(([k, v]) => `${k} alpha ${v[0]}`).join(', ')}` : ''}\n`,
      );
    }
    // one context for many views: all draw, again after a lost context, and at a new size
    await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 800, deviceScaleFactor: 2, mobile: false });
    await send('Page.navigate', { url: pathToFileURL(join(dir, 'views.html')).href });
    await sleep(600);
    const ev = async (e: string): Promise<unknown> =>
      (await send('Runtime.evaluate', { expression: e, returnByValue: true })).result?.result?.value;
    const first = await ev('drawn()');
    const cleared = await ev('loseAndClear()');
    await sleep(1200);
    const again = await ev('drawn()');
    const kindAfter = await ev('kind()');
    await ev("document.getElementById('g').style.width = '600px'");
    await sleep(500);
    const resized = await ev('drawn()');
    const okViews = first === 24 && cleared === true && again === 24 && kindAfter === 'webgl2' && resized === 24;
    if (!okViews) failed.push('views');
    process.stdout.write(
      `${okViews ? 'ok  ' : 'FAIL'} one context draws 24 views (${first} drawn; after a lost context ${again}, by ${kindAfter}; after a resize ${resized})\n`,
    );
    ws.close();
    return failed.length ? 1 : 0;
  } finally {
    chrome.kill();
  }
}
process.exit(await main());
