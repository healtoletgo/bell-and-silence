// Kept bells, files (import, patch JSON) and the recording export (WAV in a zip with its patch).

import { $, el, toast } from '../dom.ts';
import {
  type Bits,
  cleanShaping,
  compile,
  DEFAULT_SHAPING,
  dbToLin,
  encodeWav,
  linToDb,
  type Mallet,
  type Patch,
  ROOMS,
  roomImpulse,
  validateBell,
  validateMallet,
  zip,
} from '../engine/index.ts';
import { BUILT_IN, DEFAULT_MALLET } from '../presets.ts';
import { about, minus, slug } from './format.ts';
import { render } from './play.ts';
import { onChange, patch, setPatch, state } from './state.ts';

/** Where kept bells live; the studio keeps them in its catalog. */
export interface Library {
  list(): Patch[];
  keep(p: Patch): boolean;
  remove(p: Patch): void;
}
let library: Library = { list: () => [], keep: () => false, remove: () => {} };
export function setLibrary(lib: Library): void {
  library = lib;
  syncLibrary();
}

export function syncLibrary(): void {
  const cur = patch().bell.id;
  const row = $('bells');
  row.textContent = '';
  const saved = library.list();
  const add = (p: Patch, kept: boolean): void => {
    const btn = el('button', kept ? 'kept' : null, p.bell.name);
    btn.title = (p.bell.metadata.family || '') + (kept ? ' · kept' : '');
    btn.setAttribute('aria-pressed', String(cur === p.bell.id));
    btn.addEventListener('click', () => setPatch(p));
    row.appendChild(btn);
  };
  for (const b of BUILT_IN) add(b, false);
  for (const p of saved) add(p, true);
  const sl = $('savedList');
  sl.textContent = '';
  if (!saved.length)
    sl.appendChild(el('li', 'empty', 'No kept bells yet. Keep saves this bell, with its shape, in this browser.'));
  for (const p of saved) {
    const li = el('li');
    const open = el('button', 'open', p.bell.name);
    open.addEventListener('click', () => setPatch(p));
    const del = el('button', 'del', '×');
    del.title = 'Remove from kept bells';
    del.setAttribute('aria-label', `Remove ${p.bell.name}`);
    del.addEventListener('click', () => {
      library.remove(p);
      syncLibrary();
      toast(`Removed ${p.bell.name}`);
    });
    li.append(open, del);
    sl.appendChild(li);
  }
}
function keep(): void {
  const p = structuredClone(patch());
  if (!p.bell.id.startsWith('user-')) {
    p.bell.id = `user-${Date.now().toString(36)}`;
    p.bell.metadata.source = { ...p.bell.metadata.source, kind: p.bell.metadata.source?.kind ?? 'procedural' };
    state.slots[state.active].bell = structuredClone(p.bell);
  }
  if (library.keep({ bell: p.bell, shaping: p.shaping, mallet: p.mallet })) toast(`Kept ${p.bell.name}`);
  syncLibrary();
}

// ---------- files ----------
interface Downloads {
  save(o: { filename: string; data: Blob }): Promise<void>;
}
declare global {
  interface Window {
    claude?: { use(name: string): Promise<unknown> };
  }
}
let downloads: Downloads | null = null;
window.claude
  ?.use('downloads')
  .then((d) => {
    downloads = (d as Downloads | null) ?? null;
  })
  .catch(() => {});
export async function saveFile(filename: string, blob: Blob): Promise<void> {
  if (downloads) {
    try {
      await downloads.save({ filename, data: blob });
      toast(`Saved ${filename}`);
    } catch (e) {
      const err = e as { code?: string; message?: string };
      if (err.code !== 'declined') toast(`Could not save: ${err.message ?? err.code ?? 'unknown'}`);
    }
    return;
  }
  const a = el('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
/** The patch file format. The name stays `bellsynth-patch` so older files keep opening. */
const patchJson = (p: Patch): string =>
  JSON.stringify(
    { format: 'bellsynth-patch', formatVersion: 2, bell: p.bell, shaping: p.shaping, mallet: p.mallet },
    null,
    2,
  );

/** A patch from a patch file or a bare bell file. */
export function parsePatchFile(text: string): Patch {
  const doc = JSON.parse(text) as Record<string, unknown>;
  let bell: unknown;
  let shaping: Patch['shaping'] = {};
  let mallet: unknown = null;
  if (doc['format'] === 'bellsynth-patch') {
    bell = doc['bell'];
    shaping = cleanShaping(doc['shaping']);
    mallet = doc['mallet'] ?? null;
  } else if (doc['modes'] && doc['semantics']) {
    bell = doc;
    mallet = { ...DEFAULT_MALLET };
  } else throw new Error('Not a bell or a patch file');
  const errs = validateBell(bell);
  if (errs.length) throw new Error(errs.slice(0, 3).join('; '));
  const b = bell as Patch['bell'];
  if (b.semantics.kind === 'strike-response') return { bell: b, shaping, mallet: null };
  if (mallet == null) return { bell: b, shaping, mallet: { ...DEFAULT_MALLET } };
  const merrs = validateMallet(mallet);
  if (merrs.length) throw new Error(merrs.join('; '));
  return { bell: b, shaping, mallet: mallet as Mallet };
}
async function importFile(file: File): Promise<void> {
  try {
    const p = parsePatchFile(await file.text());
    setPatch(p);
    toast(`Imported ${p.bell.name}`);
  } catch (e) {
    toast(`Import failed: ${e instanceof Error ? e.message : String(e)}`);
  }
}

// ---------- export ----------
const bitsOf = (v: string): Bits => (v === '24' ? 24 : v === '32' ? 32 : 16);
function syncExport(): void {
  const p = patch();
  const n = $('exName');
  if (document.activeElement !== n) n.value = slug(p.bell.name);
  $('exGainWrap').hidden = $('exLevel').value !== 'fixed';
  const rate = Number($('exRate').value);
  const bits = bitsOf($('exBits').value);
  const ch = Number($('exCh').value);
  let plan: ReturnType<typeof compile>;
  try {
    plan = compile({ ...p, render: { maxSeconds: Number($('exMax').value) || 120 } }, rate);
  } catch {
    return;
  }
  const room = p.shaping.room ?? 'dry';
  const tail = $('exRoom').checked && room !== 'dry' ? ROOMS[room].t60 * 1.1 : 0;
  const secs = plan.length / rate + tail;
  const mb = (secs * rate * ch * bits) / 8 / 1e6;
  $('exInfo').textContent =
    `${about(secs)}, ${mb < 1 ? 'under 1 MB' : `about ${Math.round(mb)} MB`}${plan.truncated ? ', the very end cut short' : ''}`;
  $('exInfo').title = `${secs.toFixed(1)} s · ${mb.toFixed(1)} MB`;
}

type Channels = Float32Array<ArrayBuffer>[];
const peakOf = (chans: Channels): number => {
  let peak = 0;
  for (const c of chans) for (const v of c) peak = Math.max(peak, Math.abs(v));
  return peak;
};
async function withRoom(chans: Channels, length: number, p: Patch, rate: number): Promise<Channels> {
  const room = p.shaping.room ?? 'dry';
  const ir = roomImpulse(room, rate);
  if (!ir) return chans;
  const len = length + ir[0].length;
  const oc = new OfflineAudioContext(2, len, rate);
  const src = oc.createBufferSource();
  const buf = oc.createBuffer(chans.length, length, rate);
  chans.forEach((c, i) => {
    buf.copyToChannel(c, i);
  });
  src.buffer = buf;
  const conv = oc.createConvolver();
  conv.normalize = false;
  const irb = oc.createBuffer(2, ir[0].length, rate);
  irb.copyToChannel(ir[0], 0);
  irb.copyToChannel(ir[1], 1);
  conv.buffer = irb;
  const wet = oc.createGain();
  wet.gain.value = p.shaping.roomAmount ?? DEFAULT_SHAPING.roomAmount;
  src.connect(oc.destination);
  src.connect(conv);
  conv.connect(wet);
  wet.connect(oc.destination);
  src.start();
  const out = await oc.startRendering();
  let res: Channels = [out.getChannelData(0), out.getChannelData(1)];
  // trim the room tail once it is below -90 dB of the peak
  const floor = peakOf(res) * 10 ** -4.5;
  const [l, r] = [out.getChannelData(0), out.getChannelData(1)];
  let end = len;
  while (end > length && Math.abs(l[end - 1] ?? 0) < floor && Math.abs(r[end - 1] ?? 0) < floor) end--;
  res = res.map((c) => c.slice(0, end));
  const fl = Math.min(end, Math.round(0.05 * rate));
  for (const c of res)
    for (let i = 0; i < fl; i++) c[end - fl + i] = (c[end - fl + i] ?? 0) * (0.5 + 0.5 * Math.cos((Math.PI * i) / fl));
  return res;
}
async function exportWav(): Promise<void> {
  const p = structuredClone(patch());
  const rate = Number($('exRate').value);
  const bits = bitsOf($('exBits').value);
  const ch = Number($('exCh').value);
  p.render = { maxSeconds: Number($('exMax').value) || 120 };
  const btn = $('exportWav');
  btn.disabled = true;
  const label = btn.textContent;
  try {
    // export ignores audition; leaving out the residual is an export choice
    const aud = { muted: [], solo: [], ablate: $('exRes').checked ? [] : (['residual'] as const).slice() };
    const job = render(p, rate, aud, {
      firstChunk: 1 << 18,
      chunk: 1 << 18,
      onProgress: (f) => {
        btn.textContent = `Rendering ${(f * 100).toFixed(0)} %`;
      },
    });
    const pcm = await job.promise;
    let chans: Channels = pcm.R ? [pcm.L, pcm.R] : [pcm.L];
    if ($('exRoom').checked && (p.shaping.room ?? 'dry') !== 'dry') {
      btn.textContent = 'Adding room';
      chans = await withRoom(chans, pcm.L.length, p, rate);
    }
    const [l, r] = chans;
    if (ch === 1 && l && r) {
      const m = new Float32Array(l.length);
      for (let i = 0; i < m.length; i++) m[i] = 0.5 * ((l[i] ?? 0) + (r[i] ?? 0));
      chans = [m];
    }
    const peak = peakOf(chans);
    const policy = $('exLevel').value;
    const gain =
      policy === 'peak'
        ? dbToLin(-3) / Math.max(peak, 1e-9)
        : policy === 'fixed'
          ? dbToLin(Number($('exGain').value) || 0)
          : 1;
    if (gain !== 1) chans = chans.map((c) => c.map((v) => v * gain));
    btn.textContent = 'Encoding';
    const { buffer, clipped } = encodeWav(chans, rate, bits);
    const name = slug($('exName').value || p.bell.name);
    const blob = zip([
      { name: `${name}.wav`, data: new Uint8Array(buffer) },
      { name: `${name}.json`, data: new TextEncoder().encode(patchJson(p)) as Uint8Array<ArrayBuffer> },
    ]);
    const secs = (chans[0]?.length ?? 0) / rate;
    toast(
      `${secs.toFixed(1)} s, peak ${minus(linToDb(peak * gain).toFixed(1))} dBFS${clipped ? `, ${clipped} samples clipped` : ''}`,
    );
    await saveFile(`${name}.zip`, blob);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (msg !== 'cancelled') toast(`Export failed: ${msg}`);
  } finally {
    btn.disabled = false;
    btn.textContent = label;
  }
}

export function installLibrary(): void {
  onChange(() => {
    syncLibrary();
    syncExport();
  });
  $('keep').addEventListener('click', keep);
  const file = $('importFile');
  file.addEventListener('change', () => {
    const f = file.files?.[0];
    if (f) void importFile(f);
    file.value = '';
  });
  $('exportWav').addEventListener('click', () => void exportWav());
  $('exportJson').addEventListener('click', () => {
    const p = patch();
    void saveFile(`${slug(p.bell.name)}.json`, new Blob([patchJson(p)], { type: 'application/json' }));
  });
  for (const id of ['exRate', 'exBits', 'exCh', 'exLevel', 'exMax', 'exRoom'] as const)
    $(id).addEventListener('change', syncExport);
}
