// The built-in bells. Each is generated once from a template into an explicit bell.
// Templates are sound-design starting points, not measured spectra (spec 12.2, 13).
import { DEFAULT_SHAPING, generateBell, type Mallet, type Patch, type Template } from './engine/index.ts';

export interface NamedMallet {
  label: string;
  contactDurationSeconds: number;
  shapeExponent: number;
}

export const MALLETS: Readonly<Record<string, NamedMallet>> = {
  metal: { label: 'Metal', contactDurationSeconds: 0.0003, shapeExponent: 1 },
  hardwood: { label: 'Hard wood', contactDurationSeconds: 0.001, shapeExponent: 1.5 },
  softwood: { label: 'Soft wood', contactDurationSeconds: 0.0025, shapeExponent: 2 },
  leather: { label: 'Leather', contactDurationSeconds: 0.004, shapeExponent: 2 },
  felt: { label: 'Felt', contactDurationSeconds: 0.008, shapeExponent: 2 },
  padded: { label: 'Padded', contactDurationSeconds: 0.016, shapeExponent: 2.5 },
};
/** The named mallets, softest first. */
export const MALLET_LIST: readonly NamedMallet[] = Object.values(MALLETS).sort(
  (a, b) => b.contactDurationSeconds - a.contactDurationSeconds,
);
/** The named mallet nearest a contact time. */
export function nearestMallet(contact: number): NamedMallet {
  const d = (m: NamedMallet): number => Math.abs(Math.log(m.contactDurationSeconds / contact));
  return MALLET_LIST.reduce((a, m) => (d(m) < d(a) ? m : a));
}
export const malletName = (contact: number): string => nearestMallet(contact).label.toLowerCase();

// Partials: [ratio to the strike note, level dB, beat Hz or [offsets], label].
// mallet.strengthDb is how hard the built-in mallet strikes, dB (0 = forte).
export const TEMPLATES: readonly (Template & { mallet: Mallet; blurb: string })[] = [
  {
    id: 'earth',
    name: 'Earth',
    family: 'Metal bowl',
    seed: 'earth-1',
    blurb: 'Deep metal bowl with a long, warm tail.',
    pitch: 150,
    ring: 34,
    highsRing: 9.8,
    shimmerDepth: 0.91,
    width: 0.8,
    partials: [
      [1, 0, 0.35],
      [2.7, -5, 0.9],
      [5.2, -11, 1.6],
      [8.3, -17, 2.4],
      [11.8, -24, 3.1],
    ],
    mallet: { strengthDb: 0, contactDurationSeconds: 0.0028, shapeExponent: 2 },
    clack: {
      durationSeconds: 0.09,
      gain: 0.05,
      filter: { type: 'bandpass', frequencyHz: 260, q: 0.8 },
      envelope: { attackSeconds: 0.002, decayT60Seconds: 0.06 },
    },
  },
  {
    id: 'presence',
    name: 'Presence',
    family: 'Metal bowl',
    seed: 'presence-1',
    blurb: 'Medium meditation bell, clear gentle attack, moderate beating.',
    pitch: 250,
    ring: 19,
    highsRing: 6.3,
    shimmerDepth: 0.91,
    width: 1,
    partials: [
      [1, 0, 0.5],
      [2.68, -3, 1.1],
      [5.15, -8, 1.8],
      [8.25, -13, 2.9],
      [11.9, -19, 3.6],
      [16.1, -26, 4.4],
    ],
    mallet: { strengthDb: 0, contactDurationSeconds: 0.0012, shapeExponent: 2 },
    clack: {
      durationSeconds: 0.05,
      gain: 0.04,
      filter: { type: 'bandpass', frequencyHz: 900, q: 0.9 },
      envelope: { attackSeconds: 0.001, decayT60Seconds: 0.03 },
    },
  },
  {
    id: 'stillness',
    name: 'Stillness',
    family: 'Crystal-like bowl',
    seed: 'stillness-1',
    blurb: 'Crystal-inspired bowl: one dominant tone, very slow beating.',
    pitch: 320,
    ring: 46,
    highsRing: 8.7,
    shimmerDepth: 0.97,
    width: 0.48,
    partials: [
      [1, 0, 0.12],
      [2.75, -15, 0.3],
      [5.1, -25, 0],
      [8.5, -33, 0],
    ],
    mallet: { strengthDb: 0, contactDurationSeconds: 0.002, shapeExponent: 2 },
  },
  {
    id: 'mountain',
    name: 'Mountain',
    family: 'Temple bell-like',
    seed: 'mountain-1',
    blurb: 'Large temple-inspired bell, soft wooden striker, long decay.',
    pitch: 100,
    ring: 42,
    highsRing: 16,
    shimmerDepth: 0.91,
    width: 1.2,
    partials: [
      [1, 0, 0.25],
      [1.48, -2, 0.4],
      [2.12, -4, 0.55],
      [2.76, -8, 0.7],
      [3.9, -13, 1.1],
      [5.2, -18, 1.5],
      [6.7, -25, 2.0],
    ],
    mallet: { strengthDb: 0, contactDurationSeconds: 0.006, shapeExponent: 1.5 },
    clack: {
      durationSeconds: 0.16,
      gain: 0.08,
      filter: { type: 'bandpass', frequencyHz: 140, q: 0.7 },
      envelope: { attackSeconds: 0.004, decayT60Seconds: 0.12 },
    },
  },
  {
    id: 'awakening',
    name: 'Awakening',
    family: 'Tingsha-like',
    seed: 'awakening-1',
    blurb: 'Tingsha-inspired: high, metallic and clear, short persistence.',
    pitch: 1480,
    ring: 7,
    highsRing: 2.0,
    shimmerDepth: 0.95,
    width: 1.4,
    partials: [
      [1, 0, 6.5],
      [2.71, -7, 9],
      [5.23, -15, 13],
      [8.4, -23, 17],
    ],
    mallet: { strengthDb: -5.1, contactDurationSeconds: 0.00015, shapeExponent: 1 },
    clack: {
      durationSeconds: 0.02,
      gain: 0.043,
      filter: { type: 'bandpass', frequencyHz: 6000, q: 1.2 },
      envelope: { attackSeconds: 0.0003, decayT60Seconds: 0.012 },
    },
  },
  {
    id: 'breath',
    name: 'Breath',
    family: 'Small chime',
    seed: 'breath-1',
    blurb: 'Delicate chime with a gentle onset and short tail, for frequent prompts.',
    pitch: 660,
    ring: 4.5,
    highsRing: 1.1,
    shimmerDepth: 0.91,
    width: 0.6,
    partials: [
      [1, 0, 0.6],
      [2.76, -13, 0],
      [5.4, -23, 0],
    ],
    mallet: { strengthDb: -2.9, contactDurationSeconds: 0.0016, shapeExponent: 2.5 },
  },
  {
    id: 'sanctuary',
    name: 'Sanctuary',
    family: 'Tuned bronze bell',
    seed: 'sanctuary-1',
    blurb: 'Tuned bronze bell: hum, prime, minor tierce, quint, nominal.',
    pitch: 220,
    ring: 20,
    highsRing: 8.7,
    shimmerDepth: 0.91,
    width: 0.88,
    partials: [
      [0.5, -4, 0.2, 'hum'],
      [1, 0, 0.3, 'prime'],
      [1.2, -3, 0.35, 'tierce'],
      [1.5, -9, 0.5, 'quint'],
      [2, -2, 0.6, 'nominal'],
      [2.5, -10, 0.9, 'superquint'],
      [3, -14, 1.2, 'octave nominal'],
    ],
    mallet: { strengthDb: 0, contactDurationSeconds: 0.003, shapeExponent: 2 },
    clack: {
      durationSeconds: 0.06,
      gain: 0.04,
      filter: { type: 'bandpass', frequencyHz: 500, q: 0.8 },
      envelope: { attackSeconds: 0.0015, decayT60Seconds: 0.04 },
    },
  },
  {
    id: 'moonwater',
    name: 'Moonwater',
    family: 'Imaginary hybrid',
    seed: 'moonwater-1',
    blurb: 'Metal-bowl spectrum with crystal purity; four groups beating at their own rates.',
    pitch: 196,
    ring: 38,
    highsRing: 8.3,
    shimmerDepth: 0.96,
    width: 1.6,
    partials: [
      [1, 0, [-0.18, 0, 0.27]],
      [2.7, -9, 0.71],
      [5.2, -18, 1.33],
      [8.3, -26, 2.1],
    ],
    mallet: { strengthDb: 0, contactDurationSeconds: 0.0022, shapeExponent: 2 },
  },
];

export const BUILT_IN: readonly Patch[] = TEMPLATES.map((t) => ({
  bell: generateBell({ notes: t.blurb, ...t }),
  shaping: { ...DEFAULT_SHAPING },
  mallet: { ...t.mallet },
}));

/** The mallet an imported impulse-response bell starts with. */
export const DEFAULT_MALLET: Readonly<Mallet> = { strengthDb: 0, contactDurationSeconds: 0.003, shapeExponent: 2 };
