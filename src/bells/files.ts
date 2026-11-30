// Bell files: patch files in and out, WAV export, and saving through the viewer or a download.

import { $, el, fail, reason, toast } from '../dom.ts';
import {
  type Bits,
  cleanShaping,
  compile,
  dbToLin,
  encodeWav,
  linToDb,
  type Mallet,
  type Patch,
  ROOMS,
  validateBell,
  validateMallet,
  zip,
} from '../engine/index.ts';
import { DEFAULT_MALLET } from '../presets.ts';
import { type Channels, peakOf, withRoom } from './audio.ts';
import { about, minus, slug } from './format.ts';
import { Cancelled, render } from './play.ts';
import { onChange, patch } from './state.ts';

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
  // quiet: outside the artifact viewer there is no downloads tool, and a download link does the job
  .catch(() => {});
async function saveFile(filename: string, blob: Blob): Promise<void> {
  if (downloads) {
    try {
      await downloads.save({ filename, data: blob });
      toast(`Saved ${filename}.`);
    } catch (e) {
      // quiet when the person said no: declining is not a failure
      const code = typeof e === 'object' && e && 'code' in e ? e.code : null;
      if (code !== 'declined') fail('save the file', e);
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
/** The patch file format; files written under the app's old name (`bellsynth-patch`) still open. */
const FORMAT = 'bellsilence-patch';
const OLD_FORMAT = 'bellsynth-patch';
const PATCH_VERSION = 2;
const patchJson = (p: Patch): string =>
  JSON.stringify(
    { format: FORMAT, version: PATCH_VERSION, bell: p.bell, shaping: p.shaping, mallet: p.mallet },
    null,
    2,
  );

/** A patch from a patch file or a bare bell file. */
export function parsePatchFile(text: string): Patch {
  const doc = JSON.parse(text) as Record<string, unknown>;
  let bell: unknown;
  let shaping: Patch['shaping'] = {};
  let mallet: unknown = null;
  if (doc['format'] === FORMAT || doc['format'] === OLD_FORMAT) {
    // `formatVersion` is how version 2 files were first written
    const v = doc['version'] ?? doc['formatVersion'] ?? 1;
    if (typeof v !== 'number' || v > PATCH_VERSION)
      throw new Error('This file was made by a newer Bell & Silence; update to open it');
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

// ---------- export ----------
const bitsOf = (v: string): Bits => (v === '24' ? 24 : v === '32' ? 32 : 16);
function syncExport(): void {
  const p = patch();
  $('exGainWrap').hidden = $('exLevel').value !== 'fixed';
  const rate = Number($('exRate').value);
  const bits = bitsOf($('exBits').value);
  const ch = Number($('exCh').value);
  let plan: ReturnType<typeof compile>;
  try {
    plan = compile({ ...p, render: { maxSeconds: Number($('exMax').value) || 120 } }, rate);
  } catch (err) {
    // said where the size would be: a recording of this bell cannot be made
    $('exInfo').textContent = `Cannot be recorded: ${reason(err)}.`;
    $('exInfo').title = '';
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
    const name = slug(p.bell.name);
    const blob = zip([
      { name: `${name}.wav`, data: new Uint8Array(buffer) },
      { name: `${name}.json`, data: new TextEncoder().encode(patchJson(p)) as Uint8Array<ArrayBuffer> },
    ]);
    const secs = (chans[0]?.length ?? 0) / rate;
    toast(
      `Recorded ${secs.toFixed(1)} s, peak ${minus(linToDb(peak * gain).toFixed(1))} dBFS${clipped ? `, ${clipped} samples clipped` : ''}.`,
    );
    await saveFile(`${name}.zip`, blob);
  } catch (e) {
    if (!(e instanceof Cancelled)) fail('make the recording', e);
  } finally {
    btn.disabled = false;
    btn.textContent = label;
  }
}

export function installFiles(): void {
  onChange(() => syncExport());
  $('exportWav').addEventListener('click', () => void exportWav());
  $('exportJson').addEventListener('click', () => {
    const p = patch();
    void saveFile(`${slug(p.bell.name)}.json`, new Blob([patchJson(p)], { type: 'application/json' }));
  });
  for (const id of ['exRate', 'exBits', 'exCh', 'exLevel', 'exMax', 'exRoom'] as const)
    $(id).addEventListener('change', syncExport);
}
