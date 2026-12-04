// The motion audit: every route between presets, at every flexibility, and every change of flexibility while holding a pose, stepped
// at 60 frames a second exactly as the page steps them and measured frame by frame (audit-page.js). Prints one scored row per run.
//   [CHROME=path] [TABS=4] node audit.mjs [--all] [--json out.json] [--check] [--baseline] [--quiet] [--top n] [--only from>to]
//   default: the standing check's set (every route between presets at Typical, the floor routes at Limited and Very flexible, and
//   every change of flexibility while holding a pose); --all: every ordered pair of presets at every flexibility. --check: exit 1 when
//   a run is worse than baseline.json (see MARGIN, HARD) and say the time against the 30 s budget; --baseline: write baseline.json.
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2), flag = (k) => args.includes(k), val = (k) => (args.includes(k) ? args[args.indexOf(k) + 1] : null);
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const page = 'file://' + join(HERE, '..', process.env.PAGE || 'explorer.html');
const T0 = Date.now(), BUDGET = 30;

/** what a calm, skilled mover keeps to (the score and the 'over' column): no joint past 260°/s, no pop (6° in a frame), a held hand or
    foot slipping under 25 mm, the skin under 3 mm into the floor, no part pressed 12 mm further into another than at either end, no
    joint 6° further past its range than at the start, no knee or elbow turning its bend 25° in a frame, no pause of 0.9 s within a
    move, the body's centre of mass no more than 40 mm outside what supports it for more than 0.25 s */
export const LIMITS = { maxVel: 260, pops: 0, slip: 25, floor: 3, penExcess: 12, footThrough: 0, handThrough: 0, limit: 6, flip: 25, still: 0.9, balanceT: 0.25 };
/** the standing check (--check) fails a run that is worse than baseline.json (the fixed state, written by --baseline) by more than
    these margins, or that passes a hard bound */
const MARGIN = { maxVel: 10, maxJerk: [1.25], pops: 0, slip: 5, floor: 1, penExcess: 5, limit: 1, flip: 5, still: 0.2, balanceT: 0.15 };
const HARD = { maxVel: 260, pops: 0, floor: 15 }; // and on the lotus's own routes no foot or hand passes through a leg (footThrough, handThrough under 1 mm)
const COLS = [['maxVel', '°/s', 0], ['maxJerk', '°/s³', 0], ['pops', '', 0], ['slip', 'mm', 0], ['floor', 'mm', 1], ['penExcess', 'mm', 0], ['footThrough', 'mm', 0], ['handThrough', 'mm', 0], ['limit', '°', 1], ['flip', '°', 0], ['still', 's', 2], ['balanceT', 's', 2], ['time', 's', 1]];
const score = (r) => COLS.slice(0, -1).reduce((a, [k]) => a + (LIMITS[k] ? Math.max(0, r[k] / LIMITS[k]) : 0) + (r[k] > LIMITS[k] ? 1 : 0), 0);

const PRESETS = ['standing', 'seated', 'warrior', 'triangle', 'dog', 'reach', 'supine', 'lotus'];
const FLEXES = ['limited', 'typical', 'limber', 'veryflexible', 'hypermobile'];
function jobsOf() {
  const J = [];
  const only = val('--only'); // from>to: that route at every flexibility
  if (only) { const [f, t] = only.split('>'); for (const x of FLEXES) J.push({ kind: 'route', from: f, to: t, flex: x }); return J; }
  if (flag('--all')) { for (const x of FLEXES) for (const f of PRESETS) for (const t of PRESETS) if (f !== t) J.push({ kind: 'route', from: f, to: t, flex: x }); }
  else {
    for (const f of PRESETS) for (const t of PRESETS) if (f !== t) J.push({ kind: 'route', from: f, to: t, flex: 'typical' });
    for (const x of ['limited', 'veryflexible']) for (const [f, t] of [['seated', 'lotus'], ['lotus', 'seated'], ['standing', 'seated'], ['seated', 'standing'], ['seated', 'supine'], ['supine', 'seated'], ['standing', 'dog'], ['dog', 'standing']]) J.push({ kind: 'route', from: f, to: t, flex: x });
  }
  for (const p of PRESETS) for (const [a, b] of [['veryflexible', 'limited'], ['limited', 'veryflexible'], ['hypermobile', 'typical'], ['typical', 'limber']]) J.push({ kind: 'flex', pose: p, from: a, to: b });
  return J;
}

const sleep = (m) => new Promise((r) => setTimeout(r, m));
async function open(n, size = { W: 800, H: 600 }, hash = 'handles=0&layers=&ov=') { // n tabs, each its own renderer
  const port = 9600 + Math.floor(Math.random() * 300), dir = mkdtempSync(join(tmpdir(), 'motion-'));
  const ch = spawn(CHROME, ['--headless=new', '--mute-audio', `--remote-debugging-port=${port}`, `--user-data-dir=${dir}`, '--allow-file-access-from-files', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--renderer-process-limit=8', '--hide-scrollbars', '--force-device-scale-factor=1', `--window-size=${size.W},${size.H}`, 'about:blank'], { stdio: 'ignore' });
  let ok = false; for (let i = 0; i < 60 && !ok; i++) { try { await fetch(`http://127.0.0.1:${port}/json/version`); ok = true; } catch { await sleep(200); } }
  const tabs = [];
  for (let k = 0; k < n; k++) {
    const t = await (await fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(page + '#' + hash)}`, { method: 'PUT' })).json();
    const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => ws.addEventListener('open', r));
    let id = 0; const pend = new Map(); ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); } });
    const send = (method, params) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); }).then((d) => d.result);
    const ev = (expr) => send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }).then((r) => { if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 600)); return r.result.value; });
    tabs.push({ ws, ev, send });
  }
  for (const t of tabs) for (let k = 0; k < 4; k++) { // (a page still loading can drop the first evaluation)
    try { if (await t.ev(`(async () => { for (let i = 0; i < 600 && !(typeof ready !== "undefined" && ready); i++) await new Promise((r) => setTimeout(r, 50)); return ready; })()`)) break; } catch { await sleep(250); } if (k === 3) throw new Error('the page did not load (a script error?)'); }
  const src = readFileSync(join(HERE, 'audit-page.js'), 'utf8');
  for (const t of tabs) await t.ev(src + ';1');
  return { tabs, close: () => { for (const t of tabs) t.ws.close(); ch.kill(); } };
}
export { open, jobsOf, PRESETS, FLEXES };

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const jobs = jobsOf(), N = Math.min(+(process.env.TABS || 4), jobs.length);
  const B = await open(N);
  const rows = []; let next = 0;
  await Promise.all(B.tabs.map(async (t) => { while (next < jobs.length) { const batch = jobs.slice(next, next + 6); next += 6; rows.push(...(await t.ev(`AUDIT(${JSON.stringify(batch)})`))); } }));
  B.close();
  for (const r of rows) r.score = +score(r).toFixed(2);
  rows.sort((a, b) => b.score - a.score);
  if (val('--json')) writeFileSync(val('--json'), JSON.stringify(rows, null, 1));
  const f = (r, [k, , d]) => (typeof r[k] === 'number' ? r[k].toFixed(d) : '');
  const over = (r) => COLS.filter(([k]) => LIMITS[k] != null && r[k] > LIMITS[k]).map(([k]) => k);
  const show = flag('--quiet') ? rows.filter((r) => over(r).length) : rows.slice(0, +(val('--top') || 40));
  console.log(['score', 'run', ...COLS.map(([k, u]) => k + (u ? ` (${u})` : '')), 'over', 'where'].join('\t'));
  for (const r of show) console.log([r.score, r.label, ...COLS.map((c) => f(r, c)), over(r).join(','), [r.velAt && 'vel ' + r.velAt, r.penAt && 'pen ' + r.penAt, r.footThrough > 0 && 'foot through ' + r.footXAt, r.handThrough > 0 && 'hand through ' + r.handXAt, r.flipAt && 'flip ' + r.flipAt, r.balanceT > 0.1 ? 'balance @' + r.balanceAt : '', r.still > 0.3 ? 'still @' + r.stillAt : '', r.limitAt && 'limit ' + r.limitAt].filter(Boolean).join('; ')].join('\t'));
  const bad = rows.filter((r) => over(r).length);
  const secs = (Date.now() - T0) / 1000;
  const med = (k) => { const v = rows.map((r) => r[k]).sort((a, b) => a - b); return v[v.length >> 1]; };
  console.log(`\n${rows.length} runs; ${bad.length} over a limit. Medians: ` + COLS.map(([k, u, d]) => `${k} ${med(k).toFixed(d)}${u}`).join(', '));
  console.log(`motion audit: ${secs.toFixed(1)} s` + (secs > BUDGET ? ` (OVER the ${BUDGET} s budget)` : ` (budget ${BUDGET} s)`));
  const BASE = join(HERE, 'baseline.json');
  if (flag('--baseline')) { writeFileSync(BASE, JSON.stringify(Object.fromEntries(rows.map((r) => [r.label, Object.fromEntries(Object.keys(MARGIN).map((k) => [k, +r[k].toFixed(3)]))])), null, 0).replace(/},"/g, '},\n"')); console.log('baseline written: ' + rows.length + ' runs'); }
  if (flag('--check')) {
    const base = JSON.parse(readFileSync(BASE, 'utf8')), fails = [];
    for (const r of rows) { const b = base[r.label]; if (!b) { fails.push(`${r.label}: not in the baseline`); continue; }
      for (const [k, m] of Object.entries(MARGIN)) { const lim = Array.isArray(m) ? b[k] * m[0] + 1 : b[k] + m; if (r[k] > lim) fails.push(`${r.label}: ${k} ${r[k].toFixed(2)} (baseline ${b[k]})`); }
      for (const [k, h] of Object.entries(HARD)) if (r[k] > h) fails.push(`${r.label}: ${k} ${r[k].toFixed(2)} past ${h}`);
      for (const m of r.holdMiss || []) fails.push(`${r.label}: ${m} (a held contact the placement cannot keep)`);
      if (/^(seated → lotus|lotus → seated) /.test(r.label)) for (const k of ['footThrough', 'handThrough']) if (r[k] >= 1) fails.push(`${r.label}: ${k} ${r[k].toFixed(1)} (a foot or hand through a leg, into or out of the lotus)`); }
    console.log(fails.length ? `motion check FAILED, ${fails.length} regression(s):\n  ` + [...new Set(fails)].join('\n  ') : `motion check passed: ${rows.length} runs, none worse than the baseline`);
    console.log(`motion check: ${((Date.now() - T0) / 1000).toFixed(1)} s` + ((Date.now() - T0) / 1000 > BUDGET ? ` (OVER the ${BUDGET} s budget)` : ` (budget ${BUDGET} s)`));
    process.exit(fails.length ? 1 : 0);
  }
}
