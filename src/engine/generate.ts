// Generation (spec 12) and variation (spec 23.11). A template is written in the same words as
// shaping, plus the partial table: ratios to the strike note, levels in dB, and beats.
import { at, cxMag, cxPolar, cxScale, dbToLin, linToDb, rng } from './math.ts';
import { depthToRatio, groupOf, groupsOf } from './measure.ts';
import type { Bell, Mode, Residual } from './types.ts';
import { SCHEMA_VERSION } from './validate.ts';

/** [ratio to the strike note, level dB, beat Hz | [offsets Hz] | 0, label?] */
export type Partial = readonly [number, number, number | readonly number[], string?];

export interface Template {
  id: string;
  name: string;
  family: string;
  seed: string;
  notes?: string;
  /** strike note, Hz */
  pitch: number;
  /** T60 of the strike note, s */
  ring: number;
  /** T60 two octaves up, s */
  highsRing: number;
  /** how deep each group beats, 0..1 */
  shimmerDepth?: number;
  /** detune of each group, cents (3 sigma) */
  imperfection?: number;
  /** stereo spread, 1 = moderate */
  width?: number;
  partials: readonly Partial[];
  clack?: Omit<Residual, 'kind' | 'seed'>;
}

export function generateBell(t: Template): Bell {
  const rnd = rng(t.seed);
  const modes: Mode[] = [];
  const spread = 0.25 * (t.width ?? 1);
  const alpha = Math.log(t.ring / t.highsRing) / Math.log(4);
  const memberDropDb = -linToDb(depthToRatio(t.shimmerDepth ?? 0.914));
  const sigma = (t.imperfection ?? 6) / 3;
  t.partials.forEach(([ratio, levelDb, beat, label], k) => {
    const groupId = `g${k + 1}`;
    const centre = t.pitch * ratio * 2 ** ((rnd.normal() * sigma) / 1200);
    const t60 = t.ring * ratio ** -alpha;
    const offsets: readonly number[] = typeof beat !== 'number' ? beat : beat ? [-beat / 2, beat / 2] : [0];
    const pan = rnd.signed() * spread; // the group radiates slightly to one side
    offsets.forEach((off, j) => {
      const memberDb = levelDb + (j === 0 ? 0 : -memberDropDb + rnd.signed());
      const mag = dbToLin(memberDb);
      // doublet members are near-orthogonal spatial modes: they lean to opposite sides
      const lean = offsets.length > 1 ? (j % 2 ? -1 : 1) * spread * 0.6 : 0;
      const p = Math.max(-0.95, Math.min(0.95, pan + lean));
      const phase = -Math.PI / 2 + rnd.signed() * 0.15; // sine-like onset, coherent
      const dphi = rnd.signed() * 0.25 * spread;
      modes.push({
        id: `m${k + 1}${offsets.length > 1 ? String.fromCharCode(97 + j) : ''}`,
        frequencyHz: centre + off,
        decayT60Seconds: t60 * (1 + rnd.signed() * 0.08),
        channelCoefficients: [
          cxPolar(mag * Math.sqrt(1 - p), phase + dphi),
          cxPolar(mag * Math.sqrt(1 + p), phase - dphi),
        ],
        metadata: label === undefined ? { groupId, origin: 'generated' } : { groupId, origin: 'generated', label },
      });
    });
  });
  // fixed level: every bell sums to 0.5 at the strike; loudness lives in the mallet's force
  const sum = modes.reduce(
    (a, m) => a + (cxMag(at(m.channelCoefficients, 0)) + cxMag(at(m.channelCoefficients, 1))) / 2,
    0,
  );
  for (const m of modes) m.channelCoefficients = m.channelCoefficients.map((c) => cxScale(c, 0.5 / sum));
  const bell: Bell = {
    schemaVersion: SCHEMA_VERSION,
    id: t.id,
    name: t.name,
    semantics: { kind: 'impulse-response', excitationConvention: 'unit-discrete-impulse' },
    channelCount: 2,
    modes,
    metadata: {
      family: t.family,
      anchorFrequencyHz: t.pitch,
      instrumentSeed: t.seed,
      source: { kind: 'procedural', author: 'Bell & Silence', license: 'Peer Production License' },
      acousticEnvironment: 'dry',
      ...(t.notes === undefined ? {} : { notes: t.notes }),
    },
  };
  if (t.clack) bell.residual = { kind: 'filtered-noise', seed: `${t.seed}/residual`, ...t.clack };
  return bell;
}

interface Shift {
  cents: number;
  db: number;
  t60: number;
  split: number;
}

/** A related bell: a seeded perturbation of an existing one. */
export function varyBell(bell: Bell, seed: number, amount = 1): Bell {
  const rnd = rng(`${bell.id}/vary/${seed}`);
  const byGroup = new Map<string, Shift>();
  const groupShift = (g: string): Shift => {
    let v = byGroup.get(g);
    if (!v) {
      v = {
        cents: rnd.normal() * 6 * amount,
        db: rnd.normal() * 1.5 * amount,
        t60: Math.exp(rnd.normal() * 0.12 * amount),
        split: Math.exp(rnd.normal() * 0.2 * amount),
      };
      byGroup.set(g, v);
    }
    return v;
  };
  const centres = new Map<string, number>();
  for (const [g, idx] of groupsOf(bell.modes))
    centres.set(g, idx.reduce((a, i) => a + at(bell.modes, i).frequencyHz, 0) / idx.length);
  const modes = bell.modes.map((m): Mode => {
    const g = groupOf(m);
    const v = groupShift(g);
    const c = centres.get(g) ?? m.frequencyHz;
    const f = (c + (m.frequencyHz - c) * v.split) * 2 ** (v.cents / 1200);
    const gain = dbToLin(v.db + rnd.signed() * 0.5 * amount);
    return {
      ...m,
      frequencyHz: f,
      decayT60Seconds: m.decayT60Seconds * v.t60,
      channelCoefficients: m.channelCoefficients.map((cc) => cxScale(cc, gain)),
    };
  });
  const baseName = bell.name.replace(/ · v\d+$/, '');
  return {
    ...bell,
    id: `${bell.id}~${seed}`,
    name: `${baseName} · v${seed}`,
    modes,
    metadata: {
      ...bell.metadata,
      instrumentSeed: `${bell.metadata.instrumentSeed || bell.id}~${seed}`,
      notes: `Variation ${seed} of ${baseName}.`,
    },
  };
}
