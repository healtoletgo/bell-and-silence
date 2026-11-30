// The Workshop's controls: the bell's characteristics and the mallet. Each control shows the bell's
// actual value: its target, or what the bell measures as built. Also the slots and the mallet row.

import { $, el } from '../dom.ts';
import { DEFAULT_SHAPING, type Mallet, measure, type Patch, type ShapingKey } from '../engine/index.ts';
import { brightWord, dynamic, fmtMs, fmtS, MALLET_LIST, malletName, minus, noteName, noteOnly, pct } from './format.ts';
import { changed, liveChanged, measured, onChange, origin, patch, SLOTS, setActive, state } from './state.ts';

type Section = 'Bell' | 'Shimmer' | 'Strike' | 'Space' | 'Expert';
type MalletKey = Exclude<keyof Mallet, 'strengthDb'> | 'strengthDb';
interface Base {
  sec: Section;
  label: string;
  hint?: string;
}
interface ShapeRange extends Base {
  kind: 'shaping';
  key: Exclude<ShapingKey, 'room'>;
  min: number;
  max: number;
  step?: number;
  log?: boolean;
  /** the value when unset: a number, or 'semitones' for pitch */
  rel?: number | 'semitones';
  fmt: (v: number) => string;
}
interface RoomChoice extends Base {
  kind: 'room';
  key: 'room';
  options: readonly (readonly [string, string])[];
}
interface MalletRange extends Base {
  kind: 'mallet';
  key: MalletKey;
  min: number;
  max: number;
  step: number;
  hardness?: boolean;
  fmt: (v: number) => string;
}
type Control = ShapeRange | RoomChoice | MalletRange;

// hardness slider: 0 = very soft (25 ms contact) … 1000 = metal (0.1 ms)
const SOFT = 0.025;
const HARD = 0.0001;
const hardnessToContact = (x: number): number => SOFT * (HARD / SOFT) ** (x / 1000);
const contactToHardness = (c: number): number => (1000 * Math.log(c / SOFT)) / Math.log(HARD / SOFT);

const CONTROLS: readonly Control[] = [
  {
    kind: 'shaping',
    sec: 'Bell',
    key: 'pitch',
    label: 'Pitch',
    min: -24,
    max: 24,
    step: 0.1,
    rel: 'semitones',
    fmt: noteName,
  },
  {
    kind: 'shaping',
    sec: 'Bell',
    key: 'ring',
    label: 'Ring',
    min: 0.3,
    max: 120,
    log: true,
    fmt: fmtS,
    hint: 'How long the strike note sounds (to −60 dB)',
  },
  {
    kind: 'shaping',
    sec: 'Bell',
    key: 'highsRing',
    label: 'Highs ring',
    min: 0.1,
    max: 60,
    log: true,
    fmt: fmtS,
    hint: 'How long the partials two octaves up last. Left alone, it follows Ring.',
  },
  {
    kind: 'shaping',
    sec: 'Bell',
    key: 'brightness',
    label: 'Brightness',
    min: -24,
    max: 6,
    step: 0.25,
    fmt: brightWord,
    hint: 'Dark to brilliant: how strong the upper partials are, before the mallet',
  },
  {
    kind: 'shaping',
    sec: 'Bell',
    key: 'fullness',
    label: 'Fullness',
    min: -1,
    max: 0.9,
    step: 0.05,
    rel: 0,
    fmt: (v) => (v === 0 ? 'as built' : `${v > 0 ? 'fuller ' : 'purer '}${pct(Math.abs(v))}`),
    hint: 'Brings the weak partials forward, or lets the strongest stand alone',
  },
  {
    kind: 'shaping',
    sec: 'Bell',
    key: 'imperfection',
    label: 'Imperfection',
    min: 0,
    max: 60,
    step: 1,
    rel: 0,
    fmt: (v) => (v ? `${v.toFixed(0)} cents` : 'as built'),
    hint: 'Detunes each partial a little, as casting would',
  },
  {
    kind: 'shaping',
    sec: 'Shimmer',
    key: 'shimmer',
    label: 'Shimmer',
    min: 0.02,
    max: 20,
    log: true,
    fmt: (v) => `${v < 1 ? v.toFixed(2) : v.toFixed(1)} Hz · beats every ${fmtS(1 / v)}`,
    hint: 'Beat rate of the lowest beating partial; the others keep their proportions',
  },
  {
    kind: 'shaping',
    sec: 'Shimmer',
    key: 'shimmerDepth',
    label: 'Shimmer depth',
    min: 0,
    max: 1,
    step: 0.01,
    fmt: pct,
    hint: 'How deeply the beats swell and fade',
  },
  {
    kind: 'mallet',
    sec: 'Strike',
    key: 'strengthDb',
    label: 'Force',
    min: -30,
    max: 6,
    step: 0.5,
    fmt: dynamic,
    hint: 'How hard the bell is struck',
  },
  {
    kind: 'mallet',
    sec: 'Strike',
    key: 'contactDurationSeconds',
    label: 'Hardness',
    min: 0,
    max: 1000,
    step: 1,
    hardness: true,
    fmt: (v) => `${malletName(v)} · ${fmtMs(v)}`,
    hint: 'Soft mallets touch longer and quiet the highs',
  },
  {
    kind: 'shaping',
    sec: 'Space',
    key: 'clack',
    label: 'Clack',
    min: -60,
    max: 12,
    step: 1,
    rel: 0,
    fmt: (v) => (v <= -60 ? 'off' : v === 0 ? 'as built' : `${v > 0 ? '+' : ''}${v.toFixed(0)} dB`),
    hint: 'The noise of the strike itself',
  },
  {
    kind: 'shaping',
    sec: 'Space',
    key: 'width',
    label: 'Width',
    min: 0,
    max: 2.5,
    step: 0.05,
    rel: 1,
    fmt: (v) => (v === 1 ? 'as built' : pct(v)),
  },
  {
    kind: 'room',
    sec: 'Space',
    key: 'room',
    label: 'Room',
    options: [
      ['dry', 'Dry'],
      ['small', 'Small room'],
      ['hall', 'Meditation hall'],
      ['temple', 'Temple'],
    ],
  },
  { kind: 'shaping', sec: 'Space', key: 'roomAmount', label: 'Room amount', min: 0, max: 1, step: 0.01, fmt: pct },
  {
    kind: 'mallet',
    sec: 'Expert',
    key: 'shapeExponent',
    label: 'Pulse shape (sinᵖ)',
    min: 1,
    max: 4,
    step: 0.1,
    fmt: (v) => `p = ${v.toFixed(1)}`,
    hint: 'p = 1 half-sine, p = 2 raised cosine',
  },
];
const SEC_OPEN: Record<Section, boolean> = { Bell: true, Shimmer: true, Strike: true, Space: false, Expert: false };
const SEC_TITLE: Record<Section, string> = {
  Bell: 'The bell',
  Shimmer: 'Shimmer',
  Strike: 'The strike',
  Space: 'The space around it',
  Expert: 'Fine points',
};

/** A numeric control's actual value, in its own units; null when the bell has none. */
function currentValue(c: ShapeRange | MalletRange, p: Patch): number | null {
  if (c.kind === 'mallet') return p.mallet ? p.mallet[c.key] : null;
  const v = p.shaping[c.key];
  if (v != null) return v;
  if (typeof c.rel === 'number') return c.rel;
  const m = measured();
  if (c.key === 'pitch') return m.anchor;
  if (c.key === 'roomAmount') return DEFAULT_SHAPING.roomAmount;
  // left alone, highs ring follows ring
  if (c.key === 'highsRing' && m.highsRing != null && p.shaping.ring != null)
    return (m.highsRing * p.shaping.ring) / m.ring;
  switch (c.key) {
    case 'ring':
      return m.ring;
    case 'highsRing':
      return m.highsRing;
    case 'brightness':
      return m.brightness;
    case 'shimmer':
      return m.shimmer;
    case 'shimmerDepth':
      return m.shimmerDepth;
    default:
      return null;
  }
}
/** A control's value in a patch, or in its base; "as built" (null) and absent are the same. */
function valueIn(c: Control, p: Patch): number | string | null {
  if (c.kind === 'mallet') return p.mallet ? p.mallet[c.key] : null;
  return p.shaping[c.key] ?? DEFAULT_SHAPING[c.key];
}
/** Marked (•) when it differs from what the bell is based on. */
function isSet(c: Control, p: Patch): boolean {
  const a = valueIn(c, p);
  const b = valueIn(c, origin().base);
  return typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) > 1e-12 : a !== b;
}
function toSlider(c: ShapeRange | MalletRange, v: number): number {
  if (c.kind === 'mallet') return c.hardness ? contactToHardness(v) : v;
  if (c.rel === 'semitones') return 12 * Math.log2(v / measured().anchor);
  return c.log ? (1000 * Math.log(v / c.min)) / Math.log(c.max / c.min) : v;
}
function fromSlider(c: ShapeRange | MalletRange, x: number): number {
  if (c.kind === 'mallet') return c.hardness ? hardnessToContact(x) : x;
  if (c.rel === 'semitones') return measured().anchor * 2 ** (x / 12);
  return c.log ? c.min * (c.max / c.min) ** (x / 1000) : x;
}

function setControl(c: Control, v: number | string, live: boolean): void {
  const p = patch();
  if (c.kind === 'mallet') {
    if (!p.mallet || typeof v !== 'number') return;
    p.mallet = { ...p.mallet, [c.key]: v };
  } else if (c.kind === 'room') {
    if (v === 'dry' || v === 'small' || v === 'hall' || v === 'temple') p.shaping = { ...p.shaping, room: v };
  } else if (typeof v === 'number') p.shaping = { ...p.shaping, [c.key]: v };
  if (live) {
    syncControls();
    liveChanged();
  } else changed();
}
/** Restore: back to what the bell is based on. */
function resetControl(c: Control): void {
  const p = patch();
  const base = origin().base;
  if (c.kind === 'mallet') {
    if (base.mallet && p.mallet) p.mallet = { ...p.mallet, [c.key]: base.mallet[c.key] };
  } else p.shaping = { ...p.shaping, [c.key]: base.shaping[c.key] ?? DEFAULT_SHAPING[c.key] };
  changed();
}
/** Larger / Smaller: a verb on the patch. Lower pitch, longer ring, softer strike. */
function resize(k: number): void {
  const p = patch();
  const m = measure(p.bell);
  const s = { ...p.shaping };
  s.pitch = (s.pitch || m.anchor) / k;
  s.ring = (s.ring || m.ring) * k;
  if (s.highsRing != null) s.highsRing *= k;
  p.shaping = s;
  if (p.mallet) p.mallet = { ...p.mallet, contactDurationSeconds: p.mallet.contactDurationSeconds * k };
  changed();
}

interface Built {
  c: Control;
  row: HTMLDivElement;
  input: HTMLInputElement | HTMLSelectElement;
  out: HTMLOutputElement;
}
const built: Built[] = [];
let malletNote: HTMLParagraphElement | null = null;

export function buildControls(): void {
  const root = $('controls');
  root.textContent = '';
  const secs = new Map<Section, HTMLDetailsElement>();
  for (const c of CONTROLS) {
    let d = secs.get(c.sec);
    if (!d) {
      d = el('details', 'panel sec');
      d.open = SEC_OPEN[c.sec];
      const sum = el('summary');
      sum.appendChild(el('span', 'label', SEC_TITLE[c.sec]));
      d.appendChild(sum);
      if (c.sec === 'Bell') {
        const row = el('div', 'row size');
        const smaller = el('button', 'btn small', 'Smaller');
        smaller.title = 'A smaller bell: higher, shorter ring, harder strike';
        smaller.addEventListener('click', () => resize(1 / 1.06));
        const larger = el('button', 'btn small', 'Larger');
        larger.title = 'A larger bell: lower, longer ring, softer strike';
        larger.addEventListener('click', () => resize(1.06));
        row.append(smaller, larger);
        d.appendChild(row);
      }
      if (c.sec === 'Strike') {
        malletNote = el(
          'p',
          'disabled-note',
          'This bell is a recorded strike: its mallet is already in the sound, so force and hardness are off.',
        );
        malletNote.hidden = true;
        d.appendChild(malletNote);
      }
      root.appendChild(d);
      secs.set(c.sec, d);
    }
    const row = el('div', 'ctl');
    row.dataset['key'] = c.key;
    if (c.hint) row.title = c.hint;
    const id = `c_${c.key}`;
    const label = el('label', null, c.label);
    label.htmlFor = id;
    const out = el('output');
    let input: HTMLInputElement | HTMLSelectElement;
    if (c.kind === 'room') {
      const sel = el('select');
      for (const [v, l] of c.options) {
        const o = el('option', null, l);
        o.value = v;
        sel.appendChild(o);
      }
      sel.addEventListener('change', () => setControl(c, sel.value, false));
      input = sel;
    } else {
      const inp = el('input');
      inp.type = 'range';
      const logLike = (c.kind === 'shaping' && c.log) || (c.kind === 'mallet' && c.hardness);
      inp.min = String(logLike ? 0 : c.min);
      inp.max = String(logLike ? 1000 : c.max);
      inp.step = String(logLike ? 1 : (c.step ?? 1));
      inp.addEventListener('input', () => {
        row.style.setProperty(
          '--p',
          String((Number(inp.value) - Number(inp.min)) / (Number(inp.max) - Number(inp.min) || 1)),
        );
        setControl(c, fromSlider(c, Number(inp.value)), true);
      });
      inp.addEventListener('change', () => changed());
      inp.addEventListener('dblclick', () => resetControl(c));
      input = inp;
    }
    input.id = id;
    row.append(label, out, input);
    d.appendChild(row);
    built.push({ c, row, input, out });
  }
}

export function syncControls(): void {
  const p = patch();
  const m = measured();
  for (const { c, row, input, out } of built) {
    if (c.kind === 'room') {
      input.disabled = false;
      input.value = p.shaping.room ?? 'dry';
      row.classList.toggle('changed', isSet(c, p));
      continue;
    }
    const v = c.kind === 'mallet' ? (p.mallet ? p.mallet[c.key] : null) : currentValue(c, p);
    const ok =
      c.kind === 'mallet'
        ? !!p.mallet
        : typeof c.rel === 'number' ||
          c.rel === 'semitones' ||
          c.key === 'roomAmount' ||
          v != null ||
          (c.key === 'highsRing' && m.highsRing != null);
    input.disabled = !ok || v == null;
    if (ok && v != null) {
      input.value = String(toSlider(c, v));
      // how full its pill is, in a sheet
      const r = input as HTMLInputElement;
      row.style.setProperty('--p', String((Number(r.value) - Number(r.min)) / (Number(r.max) - Number(r.min) || 1)));
      out.textContent = minus(c.fmt(v));
    } else out.textContent = c.key.startsWith('shimmer') ? 'no beating partials' : '—';
    row.classList.toggle('changed', ok && isSet(c, p));
  }
  if (malletNote) malletNote.hidden = !!p.mallet;
}

// ---------- the slots (A and B) and the mallet row ----------
export function syncSlots(): void {
  for (const s of SLOTS) {
    const p = state.slots[s];
    $(s === 'A' ? 'slotA' : 'slotB').classList.toggle('active', s === state.active);
    const name = $(s === 'A' ? 'nameA' : 'nameB');
    if (document.activeElement !== name) name.value = p.bell.name;
    const mm = measure(p.bell);
    $(s === 'A' ? 'metaA' : 'metaB').textContent =
      `${p.bell.metadata.family || 'Bell'} · ${noteOnly(p.shaping.pitch || mm.anchor)} · rings ${fmtS(p.shaping.ring || mm.ring)}`;
  }
  const p = patch();
  const m = measured();
  $('bellName').textContent = p.bell.name;
  $('bellNote').textContent = `${noteName(p.shaping.pitch || m.anchor)} · rings ${fmtS(p.shaping.ring || m.ring)}`;
  syncMallets();
}
export function buildMallets(): void {
  const row = $('mallets');
  for (const m of MALLET_LIST) {
    const b = el('button', null, m.label.toLowerCase());
    b.title = `${m.label} mallet (${fmtMs(m.contactDurationSeconds)} contact)`;
    b.addEventListener('click', () => {
      const p = patch();
      if (!p.mallet) return;
      p.mallet = { ...p.mallet, contactDurationSeconds: m.contactDurationSeconds, shapeExponent: m.shapeExponent };
      changed();
    });
    row.appendChild(b);
  }
}
function syncMallets(): void {
  const p = patch();
  const near = p.mallet ? malletName(p.mallet.contactDurationSeconds) : null;
  for (const b of $('mallets').querySelectorAll('button')) {
    b.disabled = !p.mallet;
    b.setAttribute('aria-pressed', String(near === b.textContent));
  }
}

export function installControls(): void {
  buildControls();
  buildMallets();
  onChange((o) => {
    if (o.controls) syncControls();
    syncSlots();
  });
  for (const s of SLOTS) {
    const name = $(s === 'A' ? 'nameA' : 'nameB');
    name.addEventListener('focus', () => {
      if (state.active !== s) setActive(s);
    });
    name.addEventListener('change', () => {
      const p = state.slots[s];
      p.bell = { ...p.bell, name: name.value.trim() || p.bell.name };
      changed();
    });
  }
}
