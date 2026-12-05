// Dump the explorer's own posed skin (as drawn, with the shoulder's correctives), its placed bones and joints, per case, for poses.py (the bones' clearance in poses and at slider ends).
// usage: node poses.mjs <out dir> [chrome path]     (headless Chrome; reads explorer.html beside this folder, changes nothing)
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const [out, chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const page = 'file://' + join(dirname(fileURLToPath(import.meta.url)), '..', 'explorer.html');
export const CASES = {
  rest: '', standing: 'pose=standing', seated: 'pose=seated', fold: 'pose=fold', kneel: 'pose=kneel', warrior: 'pose=warrior',
  triangle: 'pose=triangle', dog: 'pose=dog', reach: 'pose=reach', supine: 'pose=supine', lotus: 'pose=lotus&flexibility=veryflexible',
  fist: 'pose=standing&fingers=fist', mouth_open: 'pose=standing&mouth=open', mouth_closed: 'pose=standing&mouth=closed',
  height0: 'pose=standing&height=0', height1: 'pose=standing&height=1', limbs0: 'pose=standing&limbs=-1', limbs1: 'pose=standing&limbs=1',
  fat0: 'pose=standing&fat=0', fat1: 'pose=standing&fat=1', muscle0: 'pose=standing&muscle=0', muscle1: 'pose=standing&muscle=1',
  shoulders0: 'pose=standing&shoulders=-1', shoulders1: 'pose=standing&shoulders=1', sex0: 'pose=standing&sex=0', sex1: 'pose=standing&sex=1',
  age80: 'pose=standing&age=80',
};
const EXPR = (rest) => `(async () => {
  for (let i = 0; i < 200 && !ready; i++) await new Promise((r) => setTimeout(r, 50));
  for (let i = 0; i < 100 && (route || viewTween); i++) await new Promise((r) => setTimeout(r, 50)); await new Promise((r) => setTimeout(r, 500)); // let the link's pose settle
  await loadAtlas();
  await loadSkeleton();
  ${rest ? 'pose = restPose();' : ''} fk(); updateDQ();
  corrKey = ''; applyCorrectives(); // the drawn skin: with the shoulder's correctives
  const S = new Float32Array(BODY.NV * 3); for (let v = 0; v < BODY.NV; v++) skinVert(v, S, v * 3, null, POSC || POS);
  SKEL.ver = -1; skelPlace(); const bp = new Float32Array(SKEL.NV * 3); // the bones as the page places them (its size rule), posed
  for (let v = 0; v < SKEL.NV; v++) { const j = SKEL.joint[v], w = worldOf(j, sub([SKEL.pos[v * 3], SKEL.pos[v * 3 + 1], SKEL.pos[v * 3 + 2]], REST[j])); bp.set(w, v * 3); }
  return { skn: Array.from(S), bp: Array.from(bp), wp: WP, wq: WQ, rest: REST, bones: BONES.map((b) => b.name), tip: tipOf(BI['lowerarm01.L']), tail: TAIL[BI['lowerarm01.L']], tails: TAIL,
           places: Object.keys(PTI), zooms: Object.keys(ZOOMS), meridians: Object.keys(MERI), atlas: ATLAS.state, flex: state.flex, mouth: state.mouth };
})()`;
const sleep = (m) => new Promise((r) => setTimeout(r, m));
const ONLY = process.env.CASES ? process.env.CASES.split(',') : null;
for (const [name, hash] of Object.entries(CASES)) {
  if (ONLY && !ONLY.includes(name)) continue;
  let port = 0; // a free port (a port another Chrome holds would give that Chrome's page)
  for (let i = 0; i < 50 && !port; i++) { const p = 20000 + Math.floor(Math.random() * 9000); try { await fetch(`http://127.0.0.1:${p}/json`); } catch { port = p; } }
  const ch = spawn(chrome, ['--headless=new', '--mute-audio', `--remote-debugging-port=${port}`, `--user-data-dir=${out}/chrome-${port}`, '--allow-file-access-from-files', page + '#' + hash + (hash ? '&' : '') + 'handles=0'], { stdio: 'ignore' });
  let t;
  for (let i = 0; i < 60 && !t; i++) { try { t = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((x) => x.type === 'page' && x.url.includes('explorer')); } catch {} if (!t) await sleep(200); }
  await sleep(1500);
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => ws.addEventListener('open', r));
  const res = await new Promise((r) => { ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (d.id === 1) r(d.result); }); ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: EXPR(name === 'rest'), returnByValue: true, awaitPromise: true } })); });
  ws.close(); ch.kill('SIGKILL');
  if (!res.result || res.exceptionDetails) { console.log(name, 'failed', JSON.stringify(res.exceptionDetails || res).slice(0, 300)); continue; }
  writeFileSync(join(out, name + '.json'), JSON.stringify(res.result.value));
  console.log(name, res.result.value.atlas, res.result.value.flex, res.result.value.mouth);
}
