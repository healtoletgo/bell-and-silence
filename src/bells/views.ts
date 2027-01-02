// A bell's pictures and tables (the folds of its sheet): facts, the partials (spectrum), the ring (decay and wave),
// the mode table, and the ablation buttons.

import { $, closest, cssVar, ctx2d, el, fieldError } from '../dom.ts';
import {
  type Ablation,
  at,
  cxMag,
  cxMul,
  cxPhase,
  cxPolar,
  dbToLin,
  gammaFromT60,
  groupOf,
  hashString,
  linToDb,
  type Mode,
  type Plan,
} from '../engine/index.ts';
import { clamp01 } from '../engine/math.ts';
import { started } from './audio.ts';
import { about, fmtHz, fmtS, minus, noteOnly } from './format.ts';
import { latestVoice, type Pcm } from './play.ts';
import { audition, changed, onChange, patch, type Sort, setBell, state } from './state.ts';

/** Whether a bell's pictures are on the screen, and so have a size to be drawn at: the sheet may still be
 * open on a page that has been left. */
export const picturesShown = (): boolean => $('decay').getClientRects().length > 0;

// ---------- facts ----------
function updateFacts(): void {
  const p = patch();
  const plan = state.plan;
  const f = $('numbers');
  f.textContent = '';
  if (!plan) return;
  const a = started();
  const longest = plan.modeCount ? Math.max(...plan.t60) : 0;
  const items: [string, string][] = [
    ['Anchor', fmtHz(plan.anchor)],
    ['Modes', String(plan.modeCount)],
    ['Longest T60', fmtS(longest)],
    ['Length', fmtS(plan.length / plan.sampleRate)],
    ['Response', p.bell.semantics.kind === 'impulse-response' ? 'Impulse' : 'Recorded strike'],
    ['Playback', a ? `${a.ctx.sampleRate} Hz` : 'not started'],
  ];
  for (const [k, v] of items) {
    const d = el('div');
    d.append(el('span', 'label', k), el('span', 'num', v));
    f.appendChild(d);
  }
  // the same facts, said plainly
  const ring = p.shaping.ring ?? state.measured.ring;
  const groups = new Set(plan.groups).size;
  // a family left empty is none
  const family = p.bell.metadata.family ?? '';
  const kind =
    p.bell.semantics.kind === 'impulse-response' ? (family === '' ? 'bell' : family).toLowerCase() : 'recorded strike';
  const len = plan.length / plan.sampleRate;
  $('facts').textContent =
    `${p.bell.name} is ${/^[aeiou]/.test(kind) ? 'an' : 'a'} ${kind} at ${noteOnly(plan.anchor)}, with ${groups} partial${groups === 1 ? '' : 's'}. Its main note rings for ${fmtS(ring).replace(' s', ' seconds')}, and the whole sound lasts ${about(len)}.`;
  const w = plan.warnings.slice();
  const env = p.bell.metadata.acousticEnvironment;
  if ((p.shaping.room ?? 'dry') !== 'dry' && (env === 'embedded' || env === 'unknown'))
    w.push('This bell may already contain its recording room; adding a room doubles it.');
  if (plan.anchor > 1000) w.push('High bells can sound louder than expected on headphones. Start quiet.');
  $('warnings').hidden = !w.length;
  $('warnings').textContent = w.join(' ');
}

// ---------- drawing ----------
interface Surface {
  g: CanvasRenderingContext2D;
  w: number;
  h: number;
}
function prep(cv: HTMLCanvasElement): Surface {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  if (!cv.dataset['h']) {
    cv.dataset['h'] = cv.getAttribute('height') ?? '120';
    cv.style.height = `${cv.dataset['h']}px`;
  }
  const w = cv.clientWidth;
  const h = Number(cv.dataset['h']);
  cv.width = Math.round(w * dpr);
  cv.height = Math.round(h * dpr);
  const g = ctx2d(cv);
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.font = `10.5px ${cssVar('--f-mono')}`;
  g.textBaseline = 'middle';
  return { g, w, h };
}
const indices = (plan: Plan): number[] => Array.from({ length: plan.modeCount }, (_, i) => i);
const strongestFirst = (plan: Plan): number[] => indices(plan).sort((a, b) => at(plan.effMag, b) - at(plan.effMag, a));

// spectrum
const spec: { lo: number; hi: number } = { lo: 0, hi: 0 };
function specRange(plan: Plan | null): [number, number] {
  if (spec.lo) return [spec.lo, spec.hi];
  if (!plan?.modeCount) return [50, 20000];
  return [Math.max(10, Math.min(...plan.freq) / 1.6), Math.min(24000, Math.max(...plan.freq) * 1.6)];
}
function pulseResponseDb(pulse: Float64Array, f: number, fs: number): number {
  let re = 0;
  let im = 0;
  pulse.forEach((x, n) => {
    const a = (-2 * Math.PI * f * n) / fs;
    re += x * Math.cos(a);
    im += x * Math.sin(a);
  });
  return linToDb(Math.hypot(re, im));
}
function drawSpectrum(): void {
  syncAblate();
  if (!picturesShown()) return;
  const { g, w, h } = prep($('spectrum'));
  const plan = state.plan;
  const padL = 34;
  const padB = 18;
  const padT = 16;
  const W = w - padL - 8;
  const H = h - padB - padT;
  const [lo, hi] = specRange(plan);
  const X = (f: number): number => padL + (W * Math.log(f / lo)) / Math.log(hi / lo);
  const top = plan?.modeCount ? Math.max(...plan.effMag) : 1;
  const dbMin = -72;
  const Y = (db: number): number => padT + H * clamp01(db / dbMin);
  g.clearRect(0, 0, w, h);
  g.strokeStyle = cssVar('--line');
  g.fillStyle = cssVar('--muted');
  g.lineWidth = 1;
  for (let db = 0; db >= dbMin; db -= 12) {
    g.beginPath();
    g.moveTo(padL, Y(db) + 0.5);
    g.lineTo(w - 8, Y(db) + 0.5);
    g.stroke();
    g.textAlign = 'right';
    g.fillText(minus(db), padL - 5, Y(db));
  }
  g.textAlign = 'center';
  for (const d of [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000]) {
    if (d < lo || d > hi) continue;
    g.beginPath();
    g.moveTo(X(d) + 0.5, padT);
    g.lineTo(X(d) + 0.5, padT + H);
    g.stroke();
    g.fillText(d >= 1000 ? `${d / 1000}k` : String(d), X(d), h - 8);
  }
  if (!plan) return;
  // the mallet's response
  if (plan.pulse.length > 1) {
    const p0 = pulseResponseDb(plan.pulse, 0, plan.sampleRate);
    g.strokeStyle = cssVar('--muted');
    g.setLineDash([3, 3]);
    g.beginPath();
    for (let x = 0; x <= W; x += 2) {
      const f = lo * (hi / lo) ** (x / W);
      const y = Y(pulseResponseDb(plan.pulse, f, plan.sampleRate) - p0);
      g.lineTo(padL + x, y); // the first, after beginPath, starts the line
    }
    g.stroke();
    g.setLineDash([]);
  }
  const selIndex = state.selected != null ? plan.ids.indexOf(state.selected) : -1;
  const selGroup = selIndex >= 0 ? plan.groups[selIndex] : null;
  // label the strongest member of the strongest groups, one label per group
  const seenG = new Set<string>();
  const labelled = new Set<number>();
  for (const i of strongestFirst(plan)) {
    const grp = at(plan.groups, i);
    if (seenG.has(grp)) continue;
    seenG.add(grp);
    labelled.add(i);
    if (labelled.size >= 8) break;
  }
  for (const i of strongestFirst(plan).reverse()) {
    const f = at(plan.freq, i);
    if (f < lo || f > hi) continue;
    const db = linToDb(at(plan.effMag, i) / top);
    const x = Math.round(X(f)) + 0.5;
    const isSel = plan.ids[i] === state.selected;
    const inGroup = selGroup != null && plan.groups[i] === selGroup;
    g.strokeStyle = isSel
      ? cssVar('--ink')
      : plan.origins[i] === 'measured'
        ? cssVar('--verdigris')
        : cssVar('--accent');
    g.globalAlpha = isSel || inGroup || selGroup == null ? 1 : 0.45;
    g.lineWidth = isSel ? 2.5 : 1.5;
    g.beginPath();
    g.moveTo(x, padT + H);
    g.lineTo(x, Y(db));
    g.stroke();
    g.beginPath();
    g.arc(x, Y(db), isSel ? 3.5 : 2.2, 0, 7);
    g.fillStyle = g.strokeStyle;
    g.fill();
    if (labelled.has(i) || isSel) {
      g.fillStyle = cssVar('--ink');
      g.textAlign = 'left';
      g.fillText(fmtHz(f), Math.min(x + 4, w - 60), Y(db) - 6);
    }
  }
  g.globalAlpha = 1;
  g.lineWidth = 1;
}
function specPick(ev: PointerEvent): string | null {
  const plan = state.plan;
  if (!plan) return null;
  const cv = $('spectrum');
  const x = ev.clientX - cv.getBoundingClientRect().left;
  const [lo, hi] = specRange(plan);
  const padL = 34;
  const W = cv.clientWidth - padL - 8;
  let best = -1;
  let bd = 8;
  plan.freq.forEach((f, i) => {
    const d = Math.abs(padL + (W * Math.log(f / lo)) / Math.log(hi / lo) - x);
    if (d < bd) {
      bd = d;
      best = i;
    }
  });
  return best >= 0 ? (plan.ids[best] ?? null) : null;
}
function bindSpectrum(): void {
  const cv = $('spectrum');
  let drag: { x: number; moved: boolean; range: [number, number] } | null = null;
  cv.addEventListener(
    'wheel',
    (ev) => {
      if (!(ev.ctrlKey || ev.metaKey)) return; // plain scrolling scrolls the page
      ev.preventDefault();
      const [lo, hi] = specRange(state.plan);
      const padL = 34;
      const W = cv.clientWidth - padL - 8;
      const u = clamp01((ev.clientX - cv.getBoundingClientRect().left - padL) / W);
      const span = Math.log(hi / lo);
      const centre = Math.log(lo) + u * span;
      const ns = Math.max(Math.log(1.002), Math.min(Math.log(2400), span * Math.exp(ev.deltaY * 0.0015)));
      spec.lo = Math.exp(centre - u * ns);
      spec.hi = Math.exp(centre + (1 - u) * ns);
      drawSpectrum();
    },
    { passive: false },
  );
  cv.addEventListener('pointerdown', (ev) => {
    drag = { x: ev.clientX, moved: false, range: specRange(state.plan) };
    cv.setPointerCapture(ev.pointerId);
  });
  cv.addEventListener('pointermove', (ev) => {
    if (!drag) return;
    const dx = ev.clientX - drag.x;
    if (Math.abs(dx) > 3) drag.moved = true;
    if (!drag.moved) return;
    const [lo, hi] = drag.range;
    const sh = (-dx / (cv.clientWidth - 42)) * Math.log(hi / lo);
    spec.lo = lo * Math.exp(sh);
    spec.hi = hi * Math.exp(sh);
    drawSpectrum();
  });
  cv.addEventListener('pointerup', (ev) => {
    if (drag && !drag.moved) {
      const id = specPick(ev);
      state.selected = id;
      redrawModes();
      const row = id ? document.querySelector(`tr[data-id="${CSS.escape(id)}"]`) : null;
      row?.scrollIntoView({ block: 'nearest' });
    }
    drag = null;
  });
  cv.addEventListener('dblclick', () => {
    spec.lo = 0;
    spec.hi = 0;
    drawSpectrum();
  });
}

// decay
let envCache: { r: Pcm; px: number; env: Float32Array } | null = null;
function envelopeOf(r: Pcm, px: number): Float32Array {
  if (envCache && envCache.r === r && envCache.px === px) return envCache.env;
  const N = r.L.length;
  const env = new Float32Array(px);
  for (let x = 0; x < px; x++) {
    const a = Math.floor((x * N) / px);
    const b = Math.max(a + 1, Math.floor(((x + 1) * N) / px));
    let m = 0;
    for (let i = a; i < b; i++) {
      const v = Math.max(Math.abs(r.L[i] ?? 0), Math.abs(r.R?.[i] ?? 0));
      if (v > m) m = v;
    }
    env[x] = m;
  }
  envCache = { r, px, env };
  return env;
}
export function drawDecay(): void {
  if (!picturesShown()) return;
  const { g, w, h } = prep($('decay'));
  const plan = state.plan;
  const padL = 34;
  const padB = 18;
  const padT = 8;
  const W = w - padL - 8;
  const H = h - padB - padT;
  g.clearRect(0, 0, w, h);
  if (!plan) return;
  const dur = plan.length / plan.sampleRate;
  const ref = plan.peakBound || 1;
  const dbMin = -96;
  const Y = (a: number): number => padT + H * clamp01(linToDb(a / ref) / dbMin);
  const X = (t: number): number => padL + (W * t) / dur;
  g.strokeStyle = cssVar('--line');
  g.fillStyle = cssVar('--muted');
  g.lineWidth = 1;
  for (let db = 0; db >= dbMin; db -= 24) {
    const y = Y(ref * dbToLin(db));
    g.beginPath();
    g.moveTo(padL, y + 0.5);
    g.lineTo(w - 8, y + 0.5);
    g.stroke();
    g.textAlign = 'right';
    g.fillText(minus(db), padL - 5, y);
  }
  const step = dur > 60 ? 15 : dur > 20 ? 5 : dur > 6 ? 2 : dur > 2 ? 0.5 : 0.1;
  g.textAlign = 'center';
  for (let t = 0; t <= dur + 1e-9; t += step) g.fillText(`${t.toFixed(step < 1 ? 1 : 0)}s`, X(t), h - 8);
  // the rendered envelope
  const pcm = state.pcm;
  if (pcm && pcm.rate === plan.sampleRate) {
    const env = envelopeOf(pcm, Math.round(W));
    g.beginPath();
    g.moveTo(padL, padT + H);
    env.forEach((v, x) => {
      g.lineTo(padL + x, Y(Math.max(v, 1e-9)));
    });
    g.lineTo(padL + env.length, padT + H);
    g.closePath();
    g.fillStyle = cssVar('--accent');
    g.globalAlpha = 0.28;
    g.fill();
    g.globalAlpha = 1;
  } else {
    g.fillStyle = cssVar('--muted');
    g.textAlign = 'left';
    g.fillText('rendering…', padL + 8, padT + 10);
  }
  // per-mode decay lines: a e^-γt
  const idx = strongestFirst(plan).slice(0, 12);
  const sel = state.selected != null ? plan.ids.indexOf(state.selected) : -1;
  if (sel >= 0 && !idx.includes(sel)) idx.push(sel);
  for (const i of idx) {
    const gm = gammaFromT60(at(plan.t60, i));
    const mag = at(plan.effMag, i);
    g.strokeStyle = i === sel ? cssVar('--ink') : cssVar('--accent');
    g.lineWidth = i === sel ? 2 : 1;
    g.globalAlpha = i === sel ? 1 : 0.6;
    g.beginPath();
    for (let x = 0; x <= W; x += 3) {
      const y = Y(mag * Math.exp(-gm * ((x / W) * dur)));
      g.lineTo(padL + x, y); // the first, after beginPath, starts the line
    }
    g.stroke();
  }
  g.globalAlpha = 1;
  // the floor, -90 dB, where a partial is gone
  g.setLineDash([2, 3]);
  g.strokeStyle = cssVar('--muted');
  const floor = Y(ref * dbToLin(-90));
  g.beginPath();
  g.moveTo(padL, floor);
  g.lineTo(w - 8, floor);
  g.stroke();
  g.setLineDash([]);
  drawCursor(g, X, padT, H);
}

// waveform
let waveCache: { r: Pcm; w: number; mm: Float32Array } | null = null;
export function drawWave(): void {
  if (!picturesShown()) return;
  for (const which of ['onset', 'wave'] as const) {
    const { g, w, h } = prep($(which));
    g.clearRect(0, 0, w, h);
    // the plot's box, with its time scale under it; the first 40 ms starts where the charts below do
    const padL = which === 'onset' ? 34 : 8;
    const padB = 18;
    const padT = 6;
    const W = w - padL - 8;
    const H = h - padB - padT;
    const mid = padT + H / 2;
    const r = state.pcm;
    // seconds shown: the first 40 ms, or the whole sound
    const span = which === 'onset' ? 0.04 : r ? r.L.length / r.rate : 1;
    const X = (t: number): number => padL + (W * t) / span;
    g.strokeStyle = cssVar('--line');
    g.fillStyle = cssVar('--muted');
    g.lineWidth = 1;
    const step = which === 'onset' ? 0.01 : ([1, 2, 5, 10, 15, 30, 60].find((d) => span / d <= 5) ?? 120);
    g.textAlign = 'center';
    // every line is drawn; a label only where it clears the last one drawn (the first 40 ms is narrow)
    let clear = Number.NEGATIVE_INFINITY;
    for (let t = 0; t <= span + 1e-9; t += step) {
      g.beginPath();
      g.moveTo(X(t) + 0.5, padT);
      g.lineTo(X(t) + 0.5, padT + H);
      g.stroke();
      const label = which === 'onset' ? `${Math.round(t * 1000)}ms` : `${Math.round(t)}s`;
      const half = g.measureText(label).width / 2;
      if (X(t) - half < clear + 6) continue;
      g.fillText(label, X(t), h - 6);
      clear = X(t) + half;
    }
    g.beginPath();
    g.moveTo(padL, mid + 0.5);
    g.lineTo(padL + W, mid + 0.5);
    g.stroke();
    if (!r) {
      g.textAlign = 'left';
      g.fillText('rendering…', padL + 4, padT + 10);
      continue;
    }
    const N = Math.min(r.L.length, Math.round(span * r.rate));
    let peak = 1e-9;
    for (let i = 0; i < r.L.length; i += 7) peak = Math.max(peak, Math.abs(r.L[i] ?? 0));
    const k = (H / 2 - 2) / peak;
    g.fillStyle = cssVar('--accent');
    g.strokeStyle = cssVar('--accent');
    if (which === 'wave') {
      // each pixel's least and most, kept until the sound or the width changes
      if (!waveCache || waveCache.r !== r || waveCache.w !== W) {
        const mm = new Float32Array(W * 2);
        for (let x = 0; x < W; x++) {
          const a = Math.floor((x * N) / W);
          const b = Math.max(a + 1, Math.floor(((x + 1) * N) / W));
          let lo = 0;
          let hi = 0;
          for (let i = a; i < b; i++) {
            const v = r.L[i] ?? 0;
            if (v < lo) lo = v;
            if (v > hi) hi = v;
          }
          mm[2 * x] = lo;
          mm[2 * x + 1] = hi;
        }
        waveCache = { r, w: W, mm };
      }
      const mm = waveCache.mm;
      for (let x = 0; x < W; x++) {
        const lo = mm[2 * x] ?? 0;
        const hi = mm[2 * x + 1] ?? 0;
        g.fillRect(padL + x, mid - hi * k, 1, Math.max(1, (hi - lo) * k));
      }
    } else {
      g.beginPath();
      for (let x = 0; x < W; x++) g.lineTo(padL + x, mid - (r.L[Math.floor((x * N) / W)] ?? 0) * k); // the first starts the line
      g.lineWidth = 1.2;
      g.stroke();
    }
    drawCursor(g, X, padT, H);
  }
}
function drawCursor(g: CanvasRenderingContext2D, X: (t: number) => number, top: number, H: number): void {
  const a = started();
  const v = latestVoice();
  if (!a || !v || v.stopped || v.slot !== state.active) return;
  const t = a.ctx.currentTime - v.t0;
  if (t < 0 || t > v.length) return;
  // where the sound is now: the selection's colour (sage), as a play position is a place chosen in time
  g.strokeStyle = cssVar('--sage');
  g.lineWidth = 1.5;
  g.beginPath();
  g.moveTo(X(t) + 0.5, top);
  g.lineTo(X(t) + 0.5, top + H);
  g.stroke();
}
export function redrawPictures(): void {
  // not on the screen (its page left, its fold closed): no width to draw at; drawn as it is shown again
  if (!$('pictures').offsetParent) return;
  drawSpectrum();
  drawDecay();
  drawWave();
}
function redrawModes(): void {
  renderTable();
  drawSpectrum();
  drawDecay();
}

// ---------- the mode table ----------
const modeDb = (m: Mode): number =>
  linToDb(m.channelCoefficients.reduce((a, c) => a + cxMag(c), 0) / m.channelCoefficients.length);
const modePhase = (m: Mode): number => cxPhase(at(m.channelCoefficients, 0));
function uniqueId(modes: readonly Mode[], base: string): string {
  const ids = new Set(modes.map((m) => m.id));
  if (!ids.has(base)) return base;
  for (let i = 2; ; i++) if (!ids.has(`${base}-${i}`)) return `${base}-${i}`;
}
type ModeEdit = (m: Mode, modes: readonly Mode[]) => Mode[] | 'delete' | undefined;
function editMode(id: string, fn: ModeEdit): void {
  const bell = structuredClone(patch().bell);
  const i = bell.modes.findIndex((mode) => mode.id === id);
  const m = bell.modes[i];
  if (!m) return;
  const r = fn(m, bell.modes);
  if (r === 'delete') {
    if (bell.modes.length === 1) {
      fieldError($('modeTable'), 'A bell needs at least one partial.');
      return;
    }
    bell.modes.splice(i, 1);
  } else if (r) bell.modes.splice(i, 1, ...r);
  setBell(bell);
}
const rotateScale = (m: Mode, k: number, dphi: number): void => {
  m.channelCoefficients = m.channelCoefficients.map((c) => cxMul(c, cxPolar(k, dphi)));
};

interface Col {
  key: string;
  label: string;
  sort?: (m: Mode) => number;
}
const COLS: readonly Col[] = [
  { key: 'solo', label: 'S' },
  { key: 'mute', label: 'M' },
  { key: 'id', label: 'Mode' },
  { key: 'group', label: 'Group' },
  { key: 'frequency', label: 'Frequency Hz', sort: (m) => m.frequencyHz },
  { key: 'ratio', label: 'Ratio' },
  { key: 'strength', label: 'Level dB', sort: (m) => -modeDb(m) },
  { key: 'phase', label: 'Phase °' },
  { key: 'decay', label: 'T60 s', sort: (m) => -m.decayT60Seconds },
  { key: 'heard', label: 'Heard' },
  { key: 'origin', label: 'Origin' },
  { key: 'acts', label: '' },
];
const groupColor = (g: string): string => `hsl(${hashString(g) % 360} 45% 52%)`;
const isSort = (k: string | undefined): k is Sort => k === 'frequency' || k === 'strength' || k === 'decay';

function td(child?: Node | string, cls?: string): HTMLTableCellElement {
  const c = el('td', cls);
  if (child !== undefined) c.append(child);
  return c;
}
function button(label: string, action: string, title: string, pressed?: boolean): HTMLButtonElement {
  const b = el('button', 'btn small', label);
  b.dataset['a'] = action;
  b.title = title;
  if (pressed !== undefined) b.setAttribute('aria-pressed', String(pressed));
  return b;
}
function numberInput(field: string, step: string, value: string, label: string, min?: string): HTMLInputElement {
  const i = el('input', 'num');
  i.type = 'number';
  i.step = step;
  i.value = value;
  i.dataset['f'] = field;
  i.setAttribute('aria-label', label);
  if (min) i.min = min;
  return i;
}

function renderTable(): void {
  const p = patch();
  const bell = p.bell;
  const aud = audition();
  const plan = state.plan;
  const table = $('modeTable');
  const thead = table.tHead ?? table.createTHead();
  const tbody = table.tBodies[0] ?? table.createTBody();
  thead.textContent = '';
  const hr = el('tr');
  for (const c of COLS) {
    const th = el('th', c.sort && state.sort === c.key ? 'sorted' : null, c.label);
    th.dataset['k'] = c.key;
    if (c.sort) th.title = 'Sort';
    hr.appendChild(th);
  }
  thead.appendChild(hr);
  const by = COLS.find((c) => c.key === state.sort)?.sort ?? ((m: Mode) => m.frequencyHz);
  const modes = bell.modes.slice().sort((a, b) => by(a) - by(b));
  // a pitch of 0 is none: every frequency is said as a ratio to the anchor
  const given = bell.metadata.anchorFrequencyHz ?? 0;
  const anchor = given > 0 ? given : (modes[0]?.frequencyHz ?? 1);
  const planIdx = new Map(plan ? plan.ids.map((id, i) => [id, i]) : []);
  const topEff = plan?.modeCount ? Math.max(...plan.effMag) : 1;
  $('modeCount').textContent = `${bell.modes.length} modes · ${new Set(bell.modes.map(groupOf)).size} groups`;
  tbody.textContent = '';
  for (const m of modes) {
    const tr = el('tr');
    tr.dataset['id'] = m.id;
    const muted = aud.muted.includes(m.id);
    const solo = aud.solo.includes(m.id);
    tr.className = `${state.selected === m.id ? 'sel ' : ''}${muted || (aud.solo.length && !solo) ? 'off' : ''}`;
    const g = groupOf(m);
    const pi = planIdx.get(m.id);
    const heard = plan && pi != null ? `${minus(linToDb(at(plan.effMag, pi) / topEff).toFixed(1))} dB` : '—';
    const origin = m.metadata?.origin || 'generated';
    const swatch = el('span', 'grp');
    swatch.style.background = groupColor(g);
    const grp = td(undefined, 'num');
    grp.append(swatch, el('span', null, g));
    const acts = td(undefined, 'acts');
    acts.append(
      button('Duplicate', 'dup', 'Duplicate as a new mode 1% higher'),
      button('Split', 'split', 'Split into a beating doublet'),
      button('Delete', 'del', 'Delete'),
    );
    tr.append(
      td(button('S', 'solo', 'Solo', solo)),
      td(button('M', 'mute', 'Mute', muted)),
      td(m.id + (m.metadata?.label ? ` · ${m.metadata.label}` : ''), 'num'),
      grp,
      td(numberInput('frequency', '0.01', m.frequencyHz.toFixed(3), `Frequency of ${m.id}`)),
      td((m.frequencyHz / anchor).toFixed(3), 'num'),
      td(numberInput('strength', '0.5', modeDb(m).toFixed(1), `Level of ${m.id}`)),
      td(numberInput('phase', '5', ((modePhase(m) * 180) / Math.PI).toFixed(0), `Phase of ${m.id}`)),
      td(numberInput('decay', '0.1', m.decayT60Seconds.toFixed(2), `T60 of ${m.id}`, '0.01')),
      td(heard, 'num'),
      td(el('span', `origin ${origin}`, origin)),
      acts,
    );
    tbody.appendChild(tr);
  }
}
function onTable(e: MouseEvent): void {
  const th = closest(e.target, 'th');
  if (th) {
    const k = th.dataset['k'];
    if (isSort(k)) {
      state.sort = k;
      renderTable();
    }
    return;
  }
  const tr = closest(e.target, 'tr[data-id]');
  const id = tr?.dataset['id'];
  if (!id) return;
  const a = closest(e.target, 'button')?.dataset['a'];
  const aud = audition();
  if (a === 'solo') {
    aud.solo = aud.solo.includes(id) ? aud.solo.filter((x) => x !== id) : aud.solo.concat(id);
    changed();
  } else if (a === 'mute') {
    aud.muted = aud.muted.includes(id) ? aud.muted.filter((x) => x !== id) : aud.muted.concat(id);
    changed();
  } else if (a === 'del') editMode(id, () => 'delete');
  else if (a === 'dup')
    editMode(id, (m, modes) => {
      const c = structuredClone(m);
      c.id = uniqueId(modes, `${m.id}c`);
      c.frequencyHz *= 1.01;
      c.metadata = { ...m.metadata, groupId: c.id, origin: 'generated' };
      return [m, c];
    });
  else if (a === 'split')
    editMode(id, (m, modes) => {
      const g = groupOf(m);
      const a1 = structuredClone(m);
      const b1 = structuredClone(m);
      a1.id = uniqueId(modes, `${m.id}a`);
      b1.id = uniqueId(modes.concat(a1), `${m.id}b`);
      a1.frequencyHz -= 0.2;
      b1.frequencyHz += 0.2;
      rotateScale(a1, Math.SQRT1_2, 0);
      rotateScale(b1, Math.SQRT1_2, 0);
      a1.metadata = { ...m.metadata, groupId: g };
      b1.metadata = { ...m.metadata, groupId: g, origin: 'generated' };
      return [a1, b1];
    });
  else if (!closest(e.target, 'input')) {
    state.selected = state.selected === id ? null : id;
    redrawModes();
  }
}
function onTableEdit(e: Event): void {
  const inp = e.target;
  if (!(inp instanceof HTMLInputElement) || !inp.dataset['f']) return;
  const id = closest(inp, 'tr')?.dataset['id'];
  const v = Number(inp.value);
  const f = inp.dataset['f'];
  // an emptied cell is not zero: put the value back
  if (!id || inp.value.trim() === '' || !Number.isFinite(v)) {
    redrawModes();
    return;
  }
  editMode(id, (m) => {
    if (f === 'frequency' && v > 0) m.frequencyHz = v;
    if (f === 'decay' && v > 0) m.decayT60Seconds = v;
    if (f === 'strength') rotateScale(m, dbToLin(v - modeDb(m)), 0);
    if (f === 'phase') rotateScale(m, 1, (v * Math.PI) / 180 - modePhase(m));
    return undefined;
  });
  state.selected = id;
}
function addMode(): void {
  const bell = structuredClone(patch().bell);
  const first = bell.modes[0];
  const top = bell.modes.reduce((a, m) => Math.max(a, m.frequencyHz), 0);
  const ref = first ? bell.modes.reduce((a, m) => (modeDb(m) > modeDb(a) ? m : a), first) : null;
  const id = uniqueId(bell.modes, 'u1');
  const mag = dbToLin((ref ? modeDb(ref) : -20) - 18);
  bell.modes.push({
    id,
    frequencyHz: Math.min((top || 400) * 1.3, 18000),
    decayT60Seconds: 3,
    channelCoefficients: Array.from({ length: bell.channelCount }, () => cxPolar(mag, -Math.PI / 2)),
    metadata: { groupId: id, origin: 'generated' },
  });
  state.selected = id;
  setBell(bell);
}

// ---------- ablation: hear the bell without one mechanism (not saved) ----------
const ABLATIONS: readonly (readonly [Ablation, string])[] = [
  ['splitting', 'Splitting'],
  ['upper', 'Upper modes'],
  ['excitation', 'Mallet → impulse'],
  ['residual', 'Residual'],
  ['stereo', 'Stereo'],
  ['room', 'Room'],
];
const ablateButtons: [Ablation, HTMLButtonElement][] = [];
function buildAblate(): void {
  const root = $('ablate');
  for (const [k, l] of ABLATIONS) {
    const b = el('button', 'btn small', l);
    b.title = 'Hear the bell without this mechanism (not saved)';
    b.addEventListener('click', () => {
      const a = audition();
      a.ablate = a.ablate.includes(k) ? a.ablate.filter((x) => x !== k) : a.ablate.concat(k);
      changed();
    });
    root.appendChild(b);
    ablateButtons.push([k, b]);
  }
}
function syncAblate(): void {
  for (const [k, b] of ablateButtons) b.setAttribute('aria-pressed', String(audition().ablate.includes(k)));
}

export function installViews(): void {
  buildAblate();
  bindSpectrum();
  onChange(() => {
    updateFacts();
    renderTable();
    redrawPictures();
  });
  $('modeTable').addEventListener('click', onTable);
  $('modeTable').addEventListener('change', onTableEdit);
  $('addMode').addEventListener('click', addMode);
  // drawn at the size they have: as their fold opens, and as the phone is turned (its `resize` comes too early on an iPhone)
  new ResizeObserver(redrawPictures).observe($('pictures'));
  new MutationObserver(redrawPictures).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme'],
  });
}
