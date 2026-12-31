// Bell files: patch files read (Import), and a bell's sound exported as WAV.

import { $, fail, reason, saveFile, toast } from '../dom.ts';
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
} from '../engine/index.ts';
import { Said } from '../errors.ts';
import { DEFAULT_MALLET } from '../presets.ts';
import { type Channels, peakOf, withRoom } from './audio.ts';
import { about, minus, slug } from './format.ts';
import { Cancelled, render } from './play.ts';
import { onChange, patch } from './state.ts';

/** The patch file format; files written under the app's old name (`bellsynth-patch`) still open. */
const FORMAT = 'bellsilence-patch';
const OLD_FORMAT = 'bellsynth-patch';
/** The last version of the patch file written (it is read still; a bell is exported as a definition now). */
const PATCH_VERSION = 2;

/** What an import says of a file that is not one of the app's, and of one from a later version: one wording each. */
export const NOT_OURS = 'it is not a file Bell & Silence wrote. Choose one made with Export';
export const NEWER = 'a newer Bell & Silence made it. Update, then import it again';

/** A patch from a patch file or a bare bell file. */
export function parsePatchFile(text: string): Patch {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    throw new Said(NOT_OURS, { cause: err });
  }
  if (typeof parsed !== 'object' || parsed === null) throw new Said(NOT_OURS);
  const doc = parsed as Record<string, unknown>;
  let bell: unknown;
  let shaping: Patch['shaping'] = {};
  let mallet: unknown = null;
  if (doc['format'] === FORMAT || doc['format'] === OLD_FORMAT) {
    // `formatVersion` is how version 2 files were first written
    const v = doc['version'] ?? doc['formatVersion'] ?? 1;
    if (typeof v !== 'number' || v > PATCH_VERSION) throw new Said(NEWER);
    bell = doc['bell'];
    shaping = cleanShaping(doc['shaping']);
    mallet = doc['mallet'] ?? null;
  } else if (doc['modes'] && doc['semantics']) {
    bell = doc;
    mallet = { ...DEFAULT_MALLET };
  } else throw new Said(NOT_OURS);
  const errs = validateBell(bell);
  if (errs.length) throw new Said(`the bell in it is damaged (${errs.slice(0, 3).join('; ')})`);
  const b = bell as Patch['bell'];
  if (b.semantics.kind === 'strike-response') return { bell: b, shaping, mallet: null };
  if (mallet == null) return { bell: b, shaping, mallet: { ...DEFAULT_MALLET } };
  const merrs = validateMallet(mallet);
  if (merrs.length) throw new Said(`the mallet in it is damaged (${merrs.join('; ')})`);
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

/** Export sound: the bell shown, one strike ringing out to silence, as a WAV file (its options in File). */
export async function exportSound(): Promise<void> {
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
    const blob = new Blob([buffer], { type: 'audio/wav' });
    const secs = (chans[0]?.length ?? 0) / rate;
    toast(
      `Recorded ${secs.toFixed(1)} s, peak ${minus(linToDb(peak * gain).toFixed(1))} dBFS${clipped ? `, ${clipped} samples clipped` : ''}.`,
    );
    await saveFile(`${name}.wav`, blob);
  } catch (e) {
    if (!(e instanceof Cancelled)) fail('make the recording', e);
  } finally {
    btn.disabled = false;
    btn.textContent = label;
  }
}

export function installFiles(): void {
  onChange(() => syncExport());
  $('exportWav').addEventListener('click', () => void exportSound());
  for (const id of ['exRate', 'exBits', 'exCh', 'exLevel', 'exMax', 'exRoom'] as const)
    $(id).addEventListener('change', syncExport);
}
