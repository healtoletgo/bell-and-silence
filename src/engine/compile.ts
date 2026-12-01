// Compile (spec 14.2): a patch becomes a plan, flat arrays the renderer reads. Fixed order;
// each step reads a target and the bell's measured baseline.
import { at, cxAdd, cxMag, cxScale, dbToLin, gammaFromT60, linToDb, rng } from './math.ts';
import { DEFAULT_SHAPING, depthToRatio, groupOf, groupsOf, measure, SHAPING_KEYS, seedOf } from './measure.ts';
import { renderResidual } from './residual.ts';
import type { Ablation, Audition, Complex, Mallet, Patch, Plan, Shaping } from './types.ts';
import { validateBell, validateMallet } from './validate.ts';

export const DEFAULT_AUDITION: Readonly<Audition> = Object.freeze({ muted: [], solo: [], ablate: [] });

/** The mallet's contact: sin^p(pi t / T), sample-centred, summing to its linear strength. */
export function malletPulse(mallet: Mallet, sampleRate: number): Float64Array {
  const strength = dbToLin(mallet.strengthDb);
  const n = Math.round(mallet.contactDurationSeconds * sampleRate);
  if (!(n > 1)) return Float64Array.of(strength);
  const p = mallet.shapeExponent || 1;
  const x = new Float64Array(n);
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const v = Math.sin((Math.PI * (i + 0.5)) / n) ** p;
    x[i] = v;
    sum += v;
  }
  for (let i = 0; i < n; i++) x[i] = ((x[i] ?? 0) / sum) * strength;
  return x;
}

/** The shaping with every key present: a value, or the default. */
export function fullShaping(shaping: Partial<Shaping> | undefined): Shaping {
  const s: Record<string, unknown> = {};
  for (const key of SHAPING_KEYS) s[key] = shaping?.[key] ?? DEFAULT_SHAPING[key];
  return s as unknown as Shaping;
}

interface Working {
  id: string;
  f: number;
  t60: number;
  c: Complex[];
  group: string;
  origin: string;
  label: string;
}

/** A patch struck at unit force: how a bell is rendered, its force applied as a gain when it is played. */
export const atUnitForce = (p: Patch): Patch => (p.mallet ? { ...p, mallet: { ...p.mallet, strengthDb: 0 } } : p);

export function compile(patch: Patch, sampleRate: number, audition: Audition = DEFAULT_AUDITION): Plan {
  const bell = patch.bell;
  const errors = validateBell(bell);
  if (errors.length) throw new Error(`Invalid bell: ${errors.join('; ')}`);
  const malletErrors = patch.mallet ? validateMallet(patch.mallet) : [];
  if (malletErrors.length) throw new Error(`Invalid mallet: ${malletErrors.join('; ')}`);
  const s = fullShaping(patch.shaping);
  const ablate = new Set<Ablation>(audition.ablate);
  const base = measure(bell);
  const seed = seedOf(bell);
  const warnings: string[] = [];

  let modes: Working[] = bell.modes.map((m) => ({
    id: m.id,
    f: m.frequencyHz,
    t60: m.decayT60Seconds,
    c: m.channelCoefficients.map((c) => ({ re: c.re, im: c.im })),
    group: groupOf(m),
    origin: m.metadata?.origin ?? 'generated',
    label: m.metadata?.label ?? '',
  }));
  const mode = (i: number): Working => at(modes, i);

  // 1. imperfection: seeded detune, one offset per group (keeps beating intact)
  if (s.imperfection) {
    const byGroup = new Map<string, number>();
    for (const m of modes) {
      let off = byGroup.get(m.group);
      if (off === undefined) {
        off = rng(`${seed}/irregularity/${m.group}`).normal() / 3;
        byGroup.set(m.group, off);
      }
      m.f *= 2 ** ((off * s.imperfection) / 1200);
    }
  }

  // 2. pitch: retune only; decay is a separate characteristic
  const k = s.pitch ? s.pitch / base.anchor : 1;
  const anchor = base.anchor * k;
  for (const m of modes) m.f *= k;

  // 3. shimmer: scale the offsets inside every group about its centre
  const rate = ablate.has('splitting')
    ? 0
    : s.shimmer != null && base.shimmer != null && base.shimmer > 0
      ? // the offsets already carry the pitch factor: the target is in Hz after retuning
        s.shimmer / (base.shimmer * k)
      : 1;
  const groups = groupsOf(modes);
  for (const idx of groups.values()) {
    if (idx.length < 2) continue;
    const centre = idx.reduce((a, i) => a + mode(i).f, 0) / idx.length;
    for (const i of idx) mode(i).f = centre + (mode(i).f - centre) * rate;
  }
  if (ablate.has('splitting')) {
    // members collapse onto one frequency: keep one per group carrying the summed coefficients
    const merged: Working[] = [];
    for (const idx of groups.values()) {
      const first = mode(at(idx, 0));
      for (const i of idx.slice(1)) first.c = first.c.map((c, ch) => cxAdd(c, at(mode(i).c, ch)));
      merged.push(first);
    }
    modes = merged;
  }

  // 4. levels: fullness, then brightness, then shimmer depth (all in dB on the coefficient)
  const magDb = modes.map((m) => linToDb(m.c.reduce((a, c) => a + cxMag(c), 0) / m.c.length));
  const gainDb = modes.map(() => 0);
  const addDb = (i: number, db: number): void => {
    gainDb[i] = at(gainDb, i) + db;
  };
  if (s.fullness) {
    const top = Math.max(...magDb);
    const fullness = s.fullness;
    modes.forEach((_, i) => {
      addDb(i, (top - at(magDb, i)) * fullness);
    });
  }
  if (s.brightness != null && base.brightness != null) {
    // fullness has already flattened the slope by (1 - fullness): aim from where it left it
    const tilt = s.brightness - base.brightness * (1 - (s.fullness ?? 0));
    modes.forEach((m, i) => {
      addDb(i, tilt * Math.log2(m.f / anchor));
    });
  }
  if (s.shimmerDepth != null && base.shimmerDepth != null && base.shimmerDepth > 0) {
    const g = linToDb(depthToRatio(s.shimmerDepth) / depthToRatio(base.shimmerDepth));
    for (const idx of groupsOf(modes).values()) {
      if (idx.length < 2) continue;
      const primary = idx.reduce((b, i) => (at(magDb, i) > at(magDb, b) ? i : b), at(idx, 0));
      const cap = at(magDb, primary) + at(gainDb, primary);
      for (const i of idx) if (i !== primary) gainDb[i] = Math.min(cap - at(magDb, i), at(gainDb, i) + g);
    }
  }
  modes.forEach((m, i) => {
    const g = dbToLin(at(gainDb, i));
    m.c = m.c.map((c) => cxScale(c, g));
  });

  // 5. ring and highs ring
  const ringK = s.ring ? s.ring / base.ring : 1;
  const ringNow = base.ring * ringK;
  let dAlpha = 0;
  if (s.highsRing && base.highsRing != null) dAlpha = Math.log(ringNow / s.highsRing) / Math.log(4) - base.alpha;
  for (const m of modes) m.t60 *= ringK * (m.f / anchor) ** -dAlpha;

  // 6. mallet: impulse-response bells take the pulse; strike-response bells already carry
  // their strike, so they reproduce directly (s0 = 1) and a mallet is never applied twice.
  const impulse = bell.semantics.kind === 'impulse-response';
  const mallet = patch.mallet;
  let pulse: Float64Array;
  if (impulse) {
    if (!mallet) throw new Error('An impulse-response bell needs a mallet');
    pulse = ablate.has('excitation') ? Float64Array.of(dbToLin(mallet.strengthDb)) : malletPulse(mallet, sampleRate);
  } else {
    if (mallet) warnings.push('This bell is a recorded strike; the mallet is ignored');
    pulse = Float64Array.of(1);
  }

  // 7. stereo width (mid/side on the coefficients)
  const channels = bell.channelCount;
  if (channels === 2) {
    const w = ablate.has('stereo') ? 0 : (s.width ?? 1);
    for (const m of modes) {
      const l = at(m.c, 0);
      const r = at(m.c, 1);
      const mid = { re: (l.re + r.re) / 2, im: (l.im + r.im) / 2 };
      const side = { re: ((l.re - r.re) / 2) * w, im: ((l.im - r.im) / 2) * w };
      m.c = [
        { re: mid.re + side.re, im: mid.im + side.im },
        { re: mid.re - side.re, im: mid.im - side.im },
      ];
    }
  }

  // audition: mute, solo, upper-mode ablation
  const muted = new Set(audition.muted);
  const solo = new Set(audition.solo);
  modes = modes.filter((m) => !muted.has(m.id) && (solo.size === 0 || solo.has(m.id)));
  if (ablate.has('upper')) modes = modes.filter((m) => m.f <= anchor * 2.2);

  // 8. bandwidth
  const limit = 0.475 * sampleRate;
  const dropped = modes.filter((m) => m.f >= limit);
  if (dropped.length)
    warnings.push(
      `${dropped.length} mode${dropped.length > 1 ? 's' : ''} above ${Math.round(limit)} Hz left out at ${sampleRate} Hz`,
    );
  modes = modes.filter((m) => m.f < limit && m.t60 > 0 && Number.isFinite(m.t60));

  // 9. arrays
  const count = modes.length;
  const f64 = (): Float64Array => new Float64Array(count);
  const freq = f64();
  const t60 = f64();
  const poleRe = f64();
  const poleIm = f64();
  const radius = f64();
  const gain: Plan['gain'] = [f64(), f64(), f64(), f64()];
  const effMag = f64();
  let peakBound = 0;
  modes.forEach((m, i) => {
    const r = Math.exp(-gammaFromT60(m.t60) / sampleRate);
    const th = (2 * Math.PI * m.f) / sampleRate;
    freq[i] = m.f;
    t60[i] = m.t60;
    radius[i] = r;
    poleRe[i] = r * Math.cos(th);
    poleIm[i] = r * Math.sin(th);
    const l = at(m.c, 0);
    const rc = at(m.c, channels === 2 ? 1 : 0);
    gain[0][i] = l.re;
    gain[1][i] = l.im;
    gain[2][i] = rc.re;
    gain[3][i] = rc.im;
    // effective initial state E = sum x_k p^-k, so s_n = p^n E once the pulse is over
    let er = 0;
    let ei = 0;
    const inv = 1 / r;
    for (let n = 0; n < pulse.length; n++) {
      const mag = inv ** n;
      const a = -th * n;
      const x = pulse[n] ?? 0;
      er += x * mag * Math.cos(a);
      ei += x * mag * Math.sin(a);
    }
    const e = Math.max(cxMag(l), cxMag(rc)) * Math.hypot(er, ei);
    effMag[i] = e;
    peakBound += e;
  });

  // residual (spec 16): seeded filtered noise
  const clack = s.clack ?? 0;
  let residual: Float32Array[] | null = null;
  if (bell.residual && !ablate.has('residual') && clack > -60) {
    const level = impulse && mallet ? dbToLin(mallet.strengthDb) : 1;
    residual = renderResidual(bell.residual, sampleRate, channels, dbToLin(clack) * level, 1);
  }

  // duration (spec 18): conservative per-mode bound, threshold relative to peak bound
  const thresholdDb = patch.render?.tailThresholdDb ?? -90;
  const perMode = (peakBound * dbToLin(thresholdDb)) / Math.max(1, count);
  const endSample = f64();
  let end = pulse.length + (residual ? at(residual, 0).length : 0);
  for (let i = 0; i < count; i++) {
    const a = at(effMag, i);
    const n = a > perMode ? pulse.length + Math.log(perMode / a) / Math.log(at(radius, i)) : pulse.length;
    const e = Math.ceil(n);
    endSample[i] = e;
    end = Math.max(end, e);
  }
  const maxSeconds = patch.render?.maxSeconds ?? 180;
  const maxSamples = Math.round(maxSeconds * sampleRate);
  const truncated = end > maxSamples;
  if (truncated) warnings.push(`Tail cut at the ${maxSeconds} s limit before reaching ${thresholdDb} dB`);
  return {
    sampleRate,
    channels,
    modeCount: count,
    ids: modes.map((m) => m.id),
    groups: modes.map((m) => m.group),
    origins: modes.map((m) => m.origin),
    freq,
    t60,
    poleRe,
    poleIm,
    radius,
    gain,
    effMag,
    endSample,
    pulse,
    anchor,
    residual,
    warnings,
    semantics: bell.semantics.kind,
    truncated,
    length: Math.min(end, maxSamples) + Math.round(0.02 * sampleRate),
    peakBound,
    // rms estimate at t = 0 for loudness matching: sqrt(sum a^2 / 2)
    rmsEstimate: Math.sqrt(effMag.reduce((a, x) => a + x * x, 0) / 2),
  };
}
