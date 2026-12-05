// The motion audit: every route between presets, at every flexibility, and every change of flexibility while holding a pose, stepped
// at 60 frames a second exactly as the page steps them and measured frame by frame (audit-page.js). Prints one scored row per run.
//   [CHROME=path] [TABS=4] node audit.mjs [--all] [--json out.json] [--check] [--baseline] [--quiet] [--top n] [--only from>to[@flex] [--ref ref.json]]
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

/** what a calm, skilled mover keeps to (the score and the 'over' column): no pop (6° in a frame), a held hand or foot slipping under
    25 mm, the skin under 3 mm into the floor, no part pressed 12 mm further into another than at either end, no joint 6° further past
    its range than at the start, no knee or elbow turning its bend 25° in a frame, no pause of 0.9 s within a move, the body's centre of
    mass no more than 40 mm outside what supports it for more than 0.25 s.
    And how a trained mover flows (routes only; FLOW, with the bounds below FLOOR as minimums): under 5% of the joints' (and the
    root's) motion above 3 Hz; the per-frame repairs after the solve moving the root under 2 mm and no limb joint 0.5°; at most two
    bursts of activity (a quarter of the peak) and, where one phase joins the next, at least 40% of the peak still moving; peak over
    mean activity at most 2.2 (one smooth bell is 1.9); the limbs' path at most 3 times their net turn; the head on the side of the
    trunk the way gives (going down it does not start before the trunk, coming up not after it, within 0.05 s: leadWrong); on a fold (the body turning 60° or more) the spine taking at least 30% of the trunk's turn; SPARC (the
    smoothness of the activity's profile) no lower than -2. maxVel is reported, not bounded: speed is not what makes a move calm. */
export const LIMITS = { pops: 0, slip: 25, floor: 3, penExcess: 12, footThrough: 0, handThrough: 0, limit: 6, flip: 25, still: 0.9, balanceT: 0.25 };
export const FLOW = { hf: 0.05, hfRoot: 0.05, repMm: 2, repDeg: 0.5, bursts: 2, peakMean: 2.2, pathNet: 3 };
export const FLOOR = { sparc: -2, joinAct: 0.4, spineShare: 0.3 };
const leadWrong = (r) => r.lead?.head != null && (r.way === 'up' ? r.lead.head > 0.05 : r.way === 'down' ? r.lead.head < -0.05 : false);
/** (a route whose head is on the wrong side when the baseline is written is recorded there, leadWrong: a known failure, by name, which
    the check does not fail again until the baseline is rewritten; a new one fails it) */
/** the standing check (--check) fails a run that is worse than baseline.json (the fixed state, written by --baseline) by more than
    these margins (for FLOOR's measures, lower by more than these), or that passes a hard bound */
const MARGIN = { pops: 0, slip: 5, floor: 1, penExcess: 5, limit: 1, flip: 5, still: 0.2, balanceT: 0.15, hf: 0.03, hfRoot: 0.05, repMm: 2, repDeg: 0.5, bursts: 1, peakMean: 0.4, pathNet: 0.5 };
const MARGIN_LOW = { sparc: 0.3, joinAct: 0.1, spineShare: 0.05 };
const HARD = { pops: 0, floor: 15, onset: 1.5 }; // (onset: the time from the tap to the move's onset, 15% rule: no route waits longer; the worst, triangle -> supine, 1.48) // and on the lotus's own routes no foot or hand passes through a leg (footThrough, handThrough under 1 mm)
const COLS = [['maxVel', '°/s', 0], ['pops', '', 0], ['slip', 'mm', 0], ['floor', 'mm', 1], ['penExcess', 'mm', 0], ['footThrough', 'mm', 0], ['handThrough', 'mm', 0], ['limit', '°', 1], ['flip', '°', 0], ['still', 's', 2], ['balanceT', 's', 2],
  ['sparc', '', 2], ['hf', '', 3], ['hfRoot', '', 3], ['repMm', 'mm', 1], ['repDeg', '°', 2], ['bursts', '', 0], ['joinAct', '', 2], ['peakMean', '', 2], ['pathNet', '', 2], ['peakAt', '', 2], ['onset', 's', 2], ['lead', 's', 2], ['spineShare', '', 2], ['time', 's', 1]];
const flowOf = (r) => r.kind === 'route';
const overs = (r) => [...Object.keys(LIMITS).filter((k) => r[k] > LIMITS[k]), ...(flowOf(r) ? Object.keys(FLOW).filter((k) => r[k] > FLOW[k]) : []), ...(flowOf(r) ? Object.keys(FLOOR).filter((k) => r[k] != null && r[k] < FLOOR[k]) : []), ...(flowOf(r) && leadWrong(r) ? ['lead'] : [])];
const score = (r) => Object.keys(LIMITS).reduce((a, k) => a + (LIMITS[k] ? Math.max(0, r[k] / LIMITS[k]) : 0), 0) + overs(r).length;

const PRESETS = ['standing', 'seated', 'warrior', 'triangle', 'dog', 'reach', 'supine', 'lotus'];
const FLEXES = ['limited', 'typical', 'limber', 'veryflexible', 'hypermobile'];
function jobsOf() {
  const J = [];
  const only = val('--only'); // from>to[@flexibility]: that route at every flexibility (or the one named)
  if (only) { const [ft, fx] = only.split('@'), [f, t] = ft.split('>'), ref = val('--ref') && JSON.parse(readFileSync(val('--ref'), 'utf8'));
    for (const x of fx ? [fx] : FLEXES) J.push({ kind: 'route', from: f, to: t, flex: x, ...(ref ? { ref } : {}) }); return J; }
  if (flag('--all')) { for (const x of FLEXES) for (const f of PRESETS) for (const t of PRESETS) if (f !== t) J.push({ kind: 'route', from: f, to: t, flex: x }); }
  else {
    for (const f of PRESETS) for (const t of PRESETS) if (f !== t) J.push({ kind: 'route', from: f, to: t, flex: 'typical' });
    for (const x of ['limited', 'veryflexible']) for (const [f, t] of [['seated', 'lotus'], ['lotus', 'seated'], ['standing', 'seated'], ['seated', 'standing'], ['seated', 'supine'], ['supine', 'seated'], ['standing', 'dog'], ['dog', 'standing']]) J.push({ kind: 'route', from: f, to: t, flex: x });
  }
  for (const p of PRESETS) for (const [a, b] of [['veryflexible', 'limited'], ['limited', 'veryflexible'], ['hypermobile', 'typical'], ['typical', 'limber']]) J.push({ kind: 'flex', pose: p, from: a, to: b });
  for (const p of ['standing', 'seated', 'supine', 'dog']) J.push({ kind: 'pose', pose: p, flex: 'typical' }); // held, breathing (the living figure)
  for (const b of [{ depth: -1 }, { depth: 1 }, { depth: 1, timing: [4, 4, 4, 4] }, { timing: [0.5, 2, 0.5, 2] }]) J.push({ kind: 'pose', pose: 'standing', flex: 'typical', ...b }); // Subtle, Exaggerated, a box breath held at Exaggerated, the shortest In and Out
  J.unshift({ kind: 'live' }); // the pose the same with Breath and sway on and off (first: it is the longest run, so no tab waits on it at the end)
  return J;
}

const sleep = (m) => new Promise((r) => setTimeout(r, m));
async function open(n, size = { W: 800, H: 600 }, hash = 'handles=0&layers=&ov=') { // n tabs, each its own renderer
  // a free debugging port, tested before use (20000-29000: orphaned Chromes elsewhere could answer on an old one)
  let port = 0; for (let i = 0; i < 50 && !port; i++) { const p = 20000 + Math.floor(Math.random() * 9000); try { await fetch(`http://127.0.0.1:${p}/json/version`); } catch { port = p; } }
  const dir = mkdtempSync(join(tmpdir(), 'motion-'));
  const ch = spawn(CHROME, ['--headless=new', '--mute-audio', `--remote-debugging-port=${port}`, `--user-data-dir=${dir}`, '--allow-file-access-from-files', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--renderer-process-limit=8', '--hide-scrollbars', '--force-device-scale-factor=1', `--window-size=${size.W},${size.H}`, 'about:blank'], { stdio: 'ignore' });
  const kill = () => { try { ch.kill('SIGKILL'); } catch {} }; process.on('exit', kill); // (a plain kill leaves headless Chrome running)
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
  for (const t of tabs) await t.ev('loadSkeleton().then(() => SKEL.state)'); // (the breath's bones are measured against the skin)
  return { tabs, close: () => { for (const t of tabs) t.ws.close(); kill(); } };
}
export { open, jobsOf, PRESETS, FLEXES };

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const jobs = jobsOf(), N = Math.min(+(process.env.TABS || 4), jobs.length);
  const B = await open(N);
  const rows = []; let next = 0;
  await Promise.all(B.tabs.map(async (t) => { while (next < jobs.length) { const batch = jobs.slice(next, next + 1); next += 1; rows.push(...(await t.ev(`AUDIT(${JSON.stringify(batch)})`))); } /* (one at a time: the tabs finish together) */ }));
  B.close();
  const LR = rows.filter((r) => r.kind === 'pose' || r.kind === 'live'); for (const r of LR) rows.splice(rows.indexOf(r), 1); // the living figure's rows: their own bands, not the baseline
  for (const r of rows) r.score = +score(r).toFixed(2);
  rows.sort((a, b) => b.score - a.score);
  if (val('--json')) writeFileSync(val('--json'), JSON.stringify(rows, null, 1));
  const f = (r, [k, , d]) => { const v = k === 'lead' ? r.lead?.head : r[k]; return typeof v === 'number' ? v.toFixed(d) : ''; }; // (the lead: the head's)
  const over = overs;
  const show = flag('--quiet') ? rows.filter((r) => over(r).length) : rows.slice(0, +(val('--top') || 40));
  console.log(['score', 'run', ...COLS.map(([k, u]) => k + (u ? ` (${u})` : '')), 'over', 'where'].join('\t'));
  for (const r of show) console.log([r.score, r.label, ...COLS.map((c) => f(r, c)), over(r).join(','), [r.velAt && 'vel ' + r.velAt, r.penAt && 'pen ' + r.penAt, r.footThrough > 0 && 'foot through ' + r.footXAt, r.handThrough > 0 && 'hand through ' + r.handXAt, r.flipAt && 'flip ' + r.flipAt, r.balanceT > 0.1 ? 'balance @' + r.balanceAt : '', r.still > 0.3 ? 'still @' + r.stillAt : '', r.limitAt && 'limit ' + r.limitAt].filter(Boolean).join('; ')].join('\t'));
  for (const r of rows) if (r.ref) console.log(`${r.label} against the reference (ours, reference): ` + Object.entries(r.ref).map(([k, v]) => `${k} ${Array.isArray(v) ? v.join(', ') : v}`).join('; '));
  const bad = rows.filter((r) => over(r).length);
  const secs = (Date.now() - T0) / 1000;
  const med = (k, rs = rows) => { const v = rs.map((r) => r[k]).filter((x) => x != null).sort((a, b) => a - b); return v.length ? v[v.length >> 1] : NaN; };
  console.log(`\n${rows.length} runs; ${bad.length} over a limit. Medians: ` + COLS.slice(0, 11).map(([k, u, d]) => `${k} ${med(k).toFixed(d)}${u}`).join(', '));
  const rr = rows.filter(flowOf), cnt = (k) => rr.filter((r) => overs(r).includes(k)).length;
  console.log(`Flow, over ${rr.length} routes (median; runs past the bound): ` + [...Object.keys(FLOW), ...Object.keys(FLOOR)].map((k) => `${k} ${med(k, rr).toFixed(2)} (${cnt(k)})`).join(', ') + `, lead (${cnt('lead')})`);
  console.log(`motion audit: ${secs.toFixed(1)} s` + (secs > BUDGET ? ` (OVER the ${BUDGET} s budget)` : ` (budget ${BUDGET} s)`));
  for (const r of LR) console.log(r.kind === 'live' ? `${r.label}: ${r.same ? 'the same' : 'DIFFERENT'} (${r.time.toFixed(1)} s)` : `${r.label}: lower sternum ${r.sternum} mm, upper belly ${r.belly} mm, lower ribs out ${r.ribs} mm, shoulders ${r.shoulder} mm, fastest fill ${r.fill} of a part a second, moved in a hold ${r.hold}, bones nearer the skin ${r.boneThin} mm and ${r.boneOut} through it, cloth ${r.kept} mm off other skin where it was clear still, a contact deepened ${r.deepen} mm (least ${r.clear}, ${r.clear0} still), dots ${r.dotPx} px off the skin` + (r.over.length ? `; OUTSIDE its band: ${r.over.join(', ')}` : '') + ` (${r.time.toFixed(1)} s)`);
  const liveT = LR.filter((r) => r.kind === 'pose').reduce((a, r) => a + r.time, 0); if (LR.length) console.log(`held poses, breathing: ${liveT.toFixed(1)} s` + (liveT > 5 ? ' (OVER the 5 s budget)' : ' (budget 5 s)'));
  const BASE = join(HERE, 'baseline.json');
  if (flag('--baseline')) { writeFileSync(BASE, JSON.stringify(Object.fromEntries(rows.map((r) => [r.label, Object.fromEntries([...Object.keys(MARGIN), ...Object.keys(MARGIN_LOW)].filter((k) => r[k] != null).map((k) => [k, +r[k].toFixed(3)]).concat(flowOf(r) && leadWrong(r) ? [['leadWrong', 1]] : []))])), null, 0).replace(/},"/g, '},\n"')); console.log('baseline written: ' + rows.length + ' runs'); }
  if (flag('--check')) {
    const base = JSON.parse(readFileSync(BASE, 'utf8')), fails = [];
    for (const r of rows) { const b = base[r.label]; if (!b) { fails.push(`${r.label}: not in the baseline`); continue; }
      for (const [k, m] of Object.entries(MARGIN)) if (b[k] != null && r[k] > b[k] + m) fails.push(`${r.label}: ${k} ${r[k].toFixed(2)} (baseline ${b[k]})`);
      for (const [k, m] of Object.entries(MARGIN_LOW)) if (b[k] != null && r[k] != null && r[k] < b[k] - m) fails.push(`${r.label}: ${k} ${r[k].toFixed(2)} (baseline ${b[k]})`);
      for (const [k, h] of Object.entries(HARD)) if (r[k] > h) fails.push(`${r.label}: ${k} ${r[k].toFixed(2)} past ${h}`);
      if (flowOf(r) && leadWrong(r) && !b.leadWrong) fails.push(`${r.label}: the head starts ${r.lead.head} s from the trunk on a way ${r.way}`);
      for (const m of r.holdMiss || []) fails.push(`${r.label}: ${m} (a held contact the placement cannot keep)`);
      if (/^(seated → lotus|lotus → seated) /.test(r.label)) for (const k of ['footThrough', 'handThrough']) if (r[k] >= 1) fails.push(`${r.label}: ${k} ${r[k].toFixed(1)} (a foot or hand through a leg, into or out of the lotus)`); }
    for (const r of LR) if (r.kind === 'live' ? !r.same : r.over.length) fails.push(`${r.label}: ` + (r.kind === 'live' ? 'the pose differs with Breath and sway on' : 'outside its band: ' + r.over.join(', ')));
    if (liveT > 5) fails.push(`held poses, breathing: ${liveT.toFixed(1)} s, over 5 s`);
    console.log(fails.length ? `motion check FAILED, ${fails.length} regression(s):\n  ` + [...new Set(fails)].join('\n  ') : `motion check passed: ${rows.length} runs, none worse than the baseline`);
    console.log(`motion check: ${((Date.now() - T0) / 1000).toFixed(1)} s` + ((Date.now() - T0) / 1000 > BUDGET ? ` (OVER the ${BUDGET} s budget)` : ` (budget ${BUDGET} s)`));
    process.exit(fails.length ? 1 : 0);
  }
}
